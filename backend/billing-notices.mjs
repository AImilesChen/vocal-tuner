import {billingEmail} from './billing-email.mjs';

const now=()=>Math.floor(Date.now()/1000);
const id=value=>typeof value==='string'?value:value?.id;
const prepared=new WeakSet();
const maxAttempts=6;

async function prepare(db){
  if(prepared.has(db))return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS billing_outbox(
      notice TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      subscription TEXT NOT NULL, tier TEXT NOT NULL, kind TEXT NOT NULL,
      amount INTEGER NOT NULL, period_end INTEGER NOT NULL, partial INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0, next_try INTEGER NOT NULL DEFAULT 0,
      state TEXT NOT NULL DEFAULT 'pending', provider_id TEXT, failure TEXT, processed INTEGER
    )`),
    db.prepare("CREATE INDEX IF NOT EXISTS billing_due ON billing_outbox(next_try) WHERE state='pending'"),
    db.prepare('CREATE INDEX IF NOT EXISTS plans_renewal ON plans(status,tier,paid_until)')
  ]);
  prepared.add(db);
}

async function enqueue(db,account,subscription,entry,kind,key,end,amount=entry.amount,partial=false){
  await prepare(db);
  const notice=kind+':'+key;
  await db.prepare(`INSERT OR IGNORE INTO billing_outbox
    (notice,account_id,subscription,tier,kind,amount,period_end,partial) VALUES(?,?,?,?,?,?,?,?)`)
    .bind(notice,account,subscription,entry.tier,kind,amount,end,Number(partial)).run();
  return notice;
}

function invoicePlan(invoice,customer,offers){
  const sub=id(invoice.parent?.subscription_details?.subscription);
  if(!sub||!invoice.livemode||id(invoice.customer)!==customer||invoice.currency!=='usd'||invoice.status!=='paid')return;
  const line=invoice.lines?.data?.find(item=>item.quantity===1&&offers.some(p=>p.price===id(item.pricing?.price_details?.price)));
  if(!line)return;
  const entry=offers.find(p=>p.price===id(line.pricing.price_details.price));
  return {sub,entry,end:line.period.end};
}

export async function queueEvent(stripe,env,customer,event,offers){
  const db=env.DB,obj=event.data.object;
  const owner=await db.prepare('SELECT account_id FROM stripe_customers WHERE customer_id=?').bind(customer).first();
  if(!owner)return;
  const account=owner.account_id;
  if(event.type==='invoice.paid'&&obj.billing_reason==='subscription_create'){
    const match=invoicePlan(obj,customer,offers);
    if(!match||obj.amount_paid<match.entry.amount||match.end<=now())return;
    return enqueue(db,account,match.sub,match.entry,'welcome',match.sub,match.end,obj.amount_paid);
  }
  if(event.type==='customer.subscription.updated'||event.type==='customer.subscription.deleted'){
    const stopped=event.type==='customer.subscription.deleted';
    if(!stopped&&!obj.cancel_at_period_end&&!obj.cancel_at)return;
    const item=obj.items?.data?.[0],entry=offers.find(p=>p.price===id(item?.price));
    if(!entry||!obj.livemode||!obj.id||!obj.start_date)return;
    const end=obj.ended_at||obj.cancel_at||item.current_period_end;
    if(!end)return;
    // Do not send a second cancellation notice when a scheduled cancellation takes effect.
    if(stopped){
      await prepare(db);
      const prior=await db.prepare(`SELECT 1 FROM billing_outbox WHERE subscription=? AND kind='cancellation'
        AND period_end=? AND state IN ('pending','accepted')`).bind(obj.id,end).first();
      if(prior)return;
    }
    return enqueue(db,account,obj.id,entry,'cancellation',obj.id+':'+(obj.canceled_at||end),end);
  }
  if(!['refund.created','refund.updated'].includes(event.type)||obj.status!=='succeeded'||
      obj.currency!=='usd'||!obj.amount||!id(obj.payment_intent)||!obj.id)return;
  // The Stripe account may also serve other sites. Link the exact refunded payment to this site's invoice.
  const {data}=await stripe.invoicePayments.list({payment:{type:'payment_intent',payment_intent:id(obj.payment_intent)},
    status:'paid',limit:10,expand:['data.invoice']});
  for(const payment of data){
    const invoice=payment.invoice;
    const match=invoicePlan(invoice,customer,offers);
    if(!match||obj.amount>invoice.amount_paid)continue;
    return enqueue(db,account,match.sub,match.entry,'refund',obj.id,match.end,obj.amount,obj.amount<invoice.amount_paid);
  }
}

async function currentNotice(stripe,row,offers){
  if(row.kind==='refund'){
    const refund=await stripe.refunds.retrieve(row.notice.slice('refund:'.length));
    return refund.status==='succeeded'&&refund.amount===row.amount&&refund.currency==='usd'&&
      (!refund.customer||id(refund.customer)===row.customer_id);
  }
  const sub=await stripe.subscriptions.retrieve(row.subscription);
  const item=sub.items?.data?.[0];
  const plan=offers.find(p=>p.tier===row.tier);
  if(!sub.livemode||id(sub.customer)!==row.customer_id||!plan||id(item?.price)!==plan.price)return false;
  row.scheduled=!!(sub.cancel_at_period_end||sub.cancel_at);
  if(row.kind==='cancellation'){
    // A checkout that never activated Pro must not produce a cancellation email.
    if(row.current_sub!==row.subscription||(!row.scheduled&&sub.status!=='canceled'))return false;
    const end=sub.ended_at||sub.cancel_at||item.current_period_end;
    row.end=sub.status==='active'?Math.min(end,row.paid_until):Math.min(end,now());
    return true;
  }
  if(row.end<=now()||sub.status!=='active'||item.current_period_end!==row.end)return false;
  if(row.current_sub!==row.subscription||row.paid_until!==row.end||!['active','canceled'].includes(row.status)){
    // A concurrent checkout webhook may still be committing the newer entitlement.
    if(row.kind==='welcome')throw Error('Awaiting paid access');
    return false;
  }
  if(row.kind==='welcome')return true;
  return !row.scheduled&&row.status==='active'&&!sub.pause_collection&&sub.collection_method==='charge_automatically'&&
    item.quantity===1&&item.price.unit_amount===row.amount&&item.price.currency==='usd';
}

export async function deliverNotice(stripe,env,notice,offers){
  const db=env.DB,time=now();
  const claim=await db.prepare(`UPDATE billing_outbox SET attempts=attempts+1,next_try=?
    WHERE notice=? AND state='pending' AND attempts<? AND next_try<=? RETURNING attempts`)
    .bind(time+300,notice,maxAttempts,time).first();
  if(!claim)return;
  const row=await db.prepare(`SELECT b.notice,b.kind,b.amount,b.tier,b.partial,b.period_end AS end,b.subscription,
      a.email,c.customer_id,p.subscription AS current_sub,p.paid_until,p.status
    FROM billing_outbox b JOIN accounts a ON a.id=b.account_id JOIN stripe_customers c ON c.account_id=a.id
    LEFT JOIN plans p ON p.account_id=a.id AND p.customer=c.customer_id WHERE b.notice=?`).bind(notice).first();
  let result;
  try{
    if(!row||!await currentNotice(stripe,row,offers)){
      await db.prepare("UPDATE billing_outbox SET state='skipped',processed=? WHERE notice=?").bind(now(),notice).run();
      return;
    }
    if(!/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(row.email))throw Error('Invalid recipient');
    result=await env.SUPPORT_EMAIL.send(billingEmail(row.email,row,now()));
    if(!result?.messageId)throw Error('Unconfirmed');
  }catch(err){
    const code=/^E_[A-Z_]{1,64}$/.test(err?.code)?err.code:'UNCONFIRMED';
    const delay=[10,30,90,240,720,1440][claim.attempts-1]*60;
    await db.prepare(`UPDATE billing_outbox SET failure=?,next_try=?,state=? WHERE notice=? AND attempts=?`)
      .bind(code,now()+delay,claim.attempts>=maxAttempts?'failed':'pending',notice,claim.attempts).run();
    console.warn('billing-mail',row?.kind,claim.attempts,code);
    return;
  }
  await db.prepare("UPDATE billing_outbox SET state='accepted',processed=?,provider_id=?,failure=NULL WHERE notice=?")
    .bind(now(),result.messageId,notice).run();
}

export async function runBillingMail(stripe,env,offers){
  const db=env.DB,time=now();
  await prepare(db);
  // Select only due paid periods, including subscriptions started before this release.
  for(const entry of offers){
    const deadline=time+(entry.interval==='year'?30:3)*86400;
    await db.prepare(`INSERT OR IGNORE INTO billing_outbox
      (notice,account_id,subscription,tier,kind,amount,period_end)
      SELECT 'renewal:'||subscription||':'||paid_until,account_id,subscription,tier,'renewal',?,paid_until
      FROM plans WHERE status='active' AND tier=? AND paid_until>? AND paid_until<=?
      AND NOT EXISTS (SELECT 1 FROM billing_outbox WHERE notice='renewal:'||plans.subscription||':'||plans.paid_until)
      ORDER BY paid_until LIMIT 50`).bind(entry.amount,entry.tier,time,deadline).run();
  }
  const {results}=await db.prepare(`SELECT notice FROM billing_outbox WHERE state='pending'
    AND next_try<=? AND attempts<? ORDER BY next_try,period_end LIMIT 12`).bind(time,maxAttempts).all();
  for(const row of results)await deliverNotice(stripe,env,row.notice,offers);
}
