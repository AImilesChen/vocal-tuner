import {billingEmail} from './billing-email.mjs';
import {yearlyNoticeLead} from './mail-jobs.mjs';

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
    )`)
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
  if(event.type==='invoice.upcoming'){
    // Upcoming invoices have no invoice ID. Deduplicate by subscription and renewal date.
    const sub=id(obj.parent?.subscription_details?.subscription);
    if(!sub||!obj.livemode||id(obj.customer)!==customer||obj.currency!=='usd'||
        obj.collection_method!=='charge_automatically')return;
    const line=obj.lines?.data?.find(item=>item.quantity===1&&!item.parent?.subscription_item_details?.proration&&
      offers.some(p=>p.price===id(item.pricing?.price_details?.price)));
    const entry=offers.find(p=>p.price===id(line?.pricing?.price_details?.price));
    const renewal=line?.period?.start??obj.period_end;
    if(!entry||!Number.isSafeInteger(renewal)||renewal<=now()||obj.amount_due!==entry.amount)return;
    return enqueue(db,account,sub,entry,'renewal',sub+':'+renewal,renewal);
  }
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
      const prior=await db.prepare(`SELECT notice FROM billing_outbox WHERE subscription=? AND kind='cancellation'
        AND period_end=? AND state IN ('pending','accepted')`).bind(obj.id,end).first();
      if(prior)return prior.notice;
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

function canRenew(sub,item,offer){
  return sub.livemode&&sub.status==='active'&&!sub.cancel_at_period_end&&!sub.cancel_at&&
    !sub.pause_collection&&sub.collection_method==='charge_automatically'&&sub.items.data.length===1&&
    item?.quantity===1&&id(item.price)===offer.price&&item.price.unit_amount===offer.amount&&item.price.currency==='usd';
}

export async function sendYearlyNotice(stripe,env,subscription,end,offers){
  const until=end-now();
  if(until<=0)return true;
  if(until>yearlyNoticeLead+60)return false;
  const offer=offers.find(entry=>entry.interval==='year');
  const row=await env.DB.prepare(`SELECT p.account_id,c.customer_id FROM plans p
    JOIN stripe_customers c ON c.account_id=p.account_id AND c.customer_id=p.customer
    WHERE p.subscription=? AND p.paid_until=? AND p.status='active' AND p.tier=?`)
    .bind(subscription,end,offer.tier).first();
  if(!row)return true;
  const sub=await stripe.subscriptions.retrieve(subscription);
  const item=sub.items?.data?.[0];
  if(id(sub.customer)!==row.customer_id||item?.current_period_end!==end||!canRenew(sub,item,offer))return true;

  // Stripe previews the next invoice, including applicable credits, without creating a charge.
  const upcoming=await stripe.invoices.createPreview({customer:row.customer_id,subscription});
  const matchingLine=upcoming.lines?.data?.some(line=>line.quantity===1&&line.period?.start===end&&
    id(line.pricing?.price_details?.price)===offer.price&&!line.parent?.subscription_item_details?.proration);
  if(id(upcoming.customer)!==row.customer_id||upcoming.currency!=='usd'||!matchingLine||
      !Number.isSafeInteger(upcoming.amount_due)||upcoming.amount_due<0)throw Error('Yearly invoice preview unavailable');
  const notice=await enqueue(env.DB,row.account_id,subscription,offer,'renewal',subscription+':'+end,end,upcoming.amount_due);
  // If a cancellation raced delivery and has now been reversed, recheck before sending.
  await env.DB.prepare("UPDATE billing_outbox SET state='pending',attempts=0,next_try=0 WHERE notice=? AND state='skipped'")
    .bind(notice).run();
  return await deliverNotice(stripe,env,notice,offers);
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
  return row.status==='active'&&canRenew(sub,item,plan);
}

export async function deliverNotice(stripe,env,notice,offers){
  const db=env.DB,time=now();
  const claim=await db.prepare(`UPDATE billing_outbox SET attempts=attempts+1,next_try=?
    WHERE notice=? AND state='pending' AND attempts<? AND next_try<=? RETURNING attempts`)
    .bind(time+300,notice,maxAttempts,time).first();
  if(!claim){
    const prior=await db.prepare('SELECT state,attempts FROM billing_outbox WHERE notice=?').bind(notice).first();
    return prior?.state!=='pending'||prior.attempts>=maxAttempts;
  }
  const row=await db.prepare(`SELECT b.notice,b.kind,b.amount,b.tier,b.partial,b.period_end AS end,b.subscription,
      a.email,c.customer_id,p.subscription AS current_sub,p.paid_until,p.status
    FROM billing_outbox b JOIN accounts a ON a.id=b.account_id JOIN stripe_customers c ON c.account_id=a.id
    LEFT JOIN plans p ON p.account_id=a.id AND p.customer=c.customer_id WHERE b.notice=?`).bind(notice).first();
  let result;
  try{
    if(!row||!await currentNotice(stripe,row,offers)){
      await db.prepare("UPDATE billing_outbox SET state='skipped',processed=? WHERE notice=?").bind(now(),notice).run();
      return true;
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
    return claim.attempts>=maxAttempts;
  }
  await db.prepare("UPDATE billing_outbox SET state='accepted',processed=?,provider_id=?,failure=NULL WHERE notice=?")
    .bind(now(),result.messageId,notice).run();
  return true;
}
