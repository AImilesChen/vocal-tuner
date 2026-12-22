import Stripe from 'stripe';
import {deliverNotice,queueEvent,sendYearlyNotice} from './billing-notices.mjs';
import {createMailJob,yearlyNoticeLead} from './mail-jobs.mjs';
import offer from '../lib/review-offer-contract.json' with {type:'json'};
import {ensureAccountTables, error, identity, json, rate, redirect} from './account.mjs';

const clock=()=>Math.floor(Date.now()/1000);
const idOf=value=>typeof value==='string'?value:value?.id;
const ready=new WeakSet();
const events=new Set([
  'checkout.session.completed','invoice.paid','invoice.upcoming','invoice.payment_failed',
  'customer.subscription.updated','customer.subscription.deleted','charge.refunded',
  'charge.dispute.created','charge.dispute.closed','refund.created','refund.updated'
]);
const eligible=new Set(['active','past_due']);
const openSubscription=new Set(['incomplete','trialing','active','past_due','unpaid','paused']);

export function stripeMode(env){
  const live=env.SHIPSITE_ENVIRONMENT==='production' && env.STRIPE_LIVE_ENABLED==='true' &&
    env.OAUTH_ORIGIN==='https://vocaltuner.net' && /^(?:sk|rk)_live_/.test(env.STRIPE_SECRET_KEY??'') &&
    /^pmc_/.test(env.STRIPE_PAYMENT_CONFIG??'');
  const test=env.SHIPSITE_ENVIRONMENT==='preview' && env.STRIPE_SANDBOX_ENABLED==='true' &&
    /^(?:sk|rk)_test_/.test(env.STRIPE_SECRET_KEY??'');
  if((!live&&!test)||!env.DB||!/^whsec_/.test(env.STRIPE_WEBHOOK_SECRET??'')||
    !/^price_/.test(env.STRIPE_MONTHLY_PRICE??'')||!/^price_/.test(env.STRIPE_YEARLY_PRICE??'')||
    env.STRIPE_MONTHLY_PRICE===env.STRIPE_YEARLY_PRICE||!/^bpc_/.test(env.STRIPE_PORTAL_CONFIG??''))return null;
  return live?'live':'test';
}

function offers(env){
  return Object.entries(offer.tiers).map(([tier,entry])=>({
    tier,interval:entry.period,amount:Math.round(entry.priceUsd*100),
    price:tier==='review'?env.STRIPE_MONTHLY_PRICE:env.STRIPE_YEARLY_PRICE
  }));
}

function matchesPrice(price,entry,live){
  return price?.id===entry.price && price.livemode===live && price.currency==='usd' &&
    price.unit_amount===entry.amount && price.recurring?.interval===entry.interval &&
    price.recurring.interval_count===1;
}

async function prepare(db,authSchema,schema){
  if(ready.has(db))return;
  await ensureAccountTables(db,authSchema);
  const {results}=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('stripe_customers','stripe_events')").all();
  if(results.length!==2)await db.batch(schema.split(';').map(sql=>sql.trim()).filter(Boolean).map(sql=>db.prepare(sql)));
  ready.add(db);
}

async function customerFor(stripe,db,user,mode){
  const existing=await db.prepare('SELECT customer_id FROM stripe_customers WHERE account_id=?').bind(user.id).first();
  if(existing)return existing.customer_id;
  // Keep the payload stable between retries, including when the account email changes.
  const customer=await stripe.customers.create({metadata:{vocal_tuner_account:user.id}},
    {idempotencyKey:'vocal-tuner-'+mode+'-customer-'+user.id});
  if(customer.livemode!==(mode==='live'))throw Error('Stripe mode mismatch');
  await db.prepare('INSERT OR IGNORE INTO stripe_customers(account_id,customer_id) VALUES(?,?)').bind(user.id,customer.id).run();
  return (await db.prepare('SELECT customer_id FROM stripe_customers WHERE account_id=?').bind(user.id).first()).customer_id;
}

async function checkout(stripe,env,user,entry,origin,mode){
  const db=env.DB,live=mode==='live';
  const price=await stripe.prices.retrieve(entry.price);
  if(!price.active||!matchesPrice(price,entry,live))return error('invalid_price',503);
  // Published USD totals include any applicable tax. Never add tax on top.
  if(live&&env.STRIPE_AUTOMATIC_TAX==='true'&&price.tax_behavior!=='inclusive')return error('invalid_price',503);
  const customer=await customerFor(stripe,db,user,mode);
  const list=await stripe.subscriptions.list({customer,status:'all',limit:100});
  if(list.data.some(sub=>openSubscription.has(sub.status)))return error('subscription_exists',409);

  const now=clock();
  const selectSlot=()=>db.prepare(`SELECT checkout_id,checkout_tier,checkout_expires,checkout_session
    FROM stripe_customers WHERE account_id=?`).bind(user.id).first();
  let slot=await selectSlot();
  if(slot.checkout_expires>now && slot.checkout_tier!==entry.tier){
    if(!slot.checkout_session)return error('checkout_in_progress',409);
    const previous=await stripe.checkout.sessions.retrieve(slot.checkout_session);
    if(previous.status==='complete')return error('subscription_exists',409);
    if(previous.status==='open')await stripe.checkout.sessions.expire(previous.id);
    await db.prepare('UPDATE stripe_customers SET checkout_expires=0 WHERE account_id=? AND checkout_id=?')
      .bind(user.id,slot.checkout_id).run();
    slot=await selectSlot();
  }
  if(slot.checkout_expires<=now){
    const reserved=await db.prepare(`UPDATE stripe_customers SET checkout_id=?,checkout_tier=?,checkout_expires=?,checkout_session=NULL
      WHERE account_id=? AND checkout_expires<=? RETURNING checkout_id,checkout_tier,checkout_expires,checkout_session`)
      .bind(crypto.randomUUID(),entry.tier,now+2700,user.id,now).first();
    slot=reserved??await selectSlot();
  }
  if(slot.checkout_tier!==entry.tier)return error('checkout_in_progress',409);
  const session=slot.checkout_session?await stripe.checkout.sessions.retrieve(slot.checkout_session):
    await stripe.checkout.sessions.create({
      mode:'subscription',customer,client_reference_id:user.id,line_items:[{price:entry.price,quantity:1}],
      expires_at:slot.checkout_expires,
      success_url:origin+'/api/pay/return',cancel_url:origin+'/pricing/?checkout=canceled',
      adaptive_pricing:{enabled:false},
      ...(live?{payment_method_configuration:env.STRIPE_PAYMENT_CONFIG}:{}),
      ...(live&&env.STRIPE_AUTOMATIC_TAX==='true'?{automatic_tax:{enabled:true},customer_update:{address:'auto'}}:{}),
      subscription_data:{metadata:{app:'vocal_tuner'}}
    },{idempotencyKey:'vocal-tuner-'+mode+'-checkout-'+slot.checkout_id});
  if(session.livemode!==live||session.status!=='open'||!session.url)return error('checkout_unavailable',409);
  if(live&&(session.currency!=='usd'||session.amount_total!==entry.amount))return error('invalid_price',503);
  const {hostname,protocol}=new URL(session.url);
  if(protocol!=='https:'||hostname!=='checkout.stripe.com')return error('checkout_unavailable',503);
  await db.prepare('UPDATE stripe_customers SET checkout_session=? WHERE account_id=? AND checkout_id=?')
    .bind(session.id,user.id,slot.checkout_id).run();
  return json({url:session.url});
}

async function paidThrough(stripe,sub,entry,live){
  // An unpaid renewal never extends the last paid service period.
  const {data:[invoice]}=await stripe.invoices.list({subscription:sub.id,status:'paid',limit:1});
  if(!invoice||invoice.livemode!==live||invoice.currency!=='usd'||invoice.amount_paid<entry.amount)return 0;
  const match=invoice.lines.data.find(line=>line.pricing?.price_details?.price===entry.price && line.quantity===1);
  if(!match)return 0;
  const {data:payments}=await stripe.invoicePayments.list({
    invoice:invoice.id,status:'paid',limit:10,expand:['data.payment.payment_intent.latest_charge']
  });
  const captured=payments.reduce((amount,payment)=>{
    const charge=payment.payment.payment_intent?.latest_charge;
    if(charge?.disputed)return amount;
    if(!charge?.paid||charge.currency!=='usd')return amount;
    return amount+Math.max(0,charge.amount_captured-charge.amount_refunded);
  },0);
  // Partial refunds keep access for the current period. A full refund revokes it.
  return captured>0?Math.min(match.period.end,sub.items.data[0].current_period_end):0;
}

async function refreshPlan(stripe,env,customer,live){
  const db=env.DB;
  // A newer observation must win even if an earlier API request finishes later.
  const row=await db.prepare('UPDATE stripe_customers SET revision=revision+1 WHERE customer_id=? RETURNING account_id,revision').bind(customer).first();
  if(!row)return;
  const {data}=await stripe.subscriptions.list({customer,status:'all',limit:100});
  const candidates=offers(env);
  let active;
  for(const sub of data){
    if(sub.livemode!==live||!eligible.has(sub.status)||sub.items.data.length!==1||sub.items.data[0].quantity!==1)continue;
    const entry=candidates.find(tier=>matchesPrice(sub.items.data[0].price,tier,live));
    if(!entry)continue;
    const expiry=await paidThrough(stripe,sub,entry,live);
    if(expiry>clock()&&(!active||expiry>active.expiry))active={sub,entry,expiry};
  }
  if(active){
    const {sub,entry,expiry}=active;
    await db.prepare(`INSERT INTO plans(account_id,customer,subscription,tier,anchor,paid_until,status)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM stripe_customers WHERE customer_id=? AND revision=?)
      ON CONFLICT(account_id) DO UPDATE SET subscription=excluded.subscription,tier=excluded.tier,anchor=excluded.anchor,
        paid_until=excluded.paid_until,status=excluded.status
      WHERE plans.customer=excluded.customer`)
      .bind(row.account_id,customer,sub.id,entry.tier,sub.start_date,expiry,sub.cancel_at_period_end?'canceled':'active',customer,row.revision).run();
    return active;
  }else{
    await db.prepare(`UPDATE plans SET status='expired',paid_until=0 WHERE account_id=? AND customer=?
      AND EXISTS(SELECT 1 FROM stripe_customers WHERE customer_id=? AND revision=?)`)
      .bind(row.account_id,customer,customer,row.revision).run();
  }
}

async function scheduleYearlyNotice(env,plan,event){
  if(!env.MAIL_WORKFLOW||!env.SUPPORT_EMAIL||plan?.entry.interval!=='year')return;
  const {sub,expiry}=plan;
  if(sub.status!=='active'||sub.cancel_at_period_end||sub.cancel_at||sub.pause_collection||
      sub.collection_method!=='charge_automatically'||sub.items.data[0].current_period_end!==expiry)return;
  const previous=event.data.previous_attributes;
  const resumed=expiry-clock()<=yearlyNoticeLead&&event.type==='customer.subscription.updated'&&
    (previous?.cancel_at_period_end||previous?.cancel_at||previous?.pause_collection);
  const jobId='year-'+sub.id+'-'+expiry+(resumed?'-'+event.id:'');
  await createMailJob(env.MAIL_WORKFLOW,jobId,{kind:'yearly-renewal',subscription:sub.id,end:expiry});
}

export async function deliverYearlyReminder(env,subscription,end){
  if(stripeMode(env)!=='live'||!env.SUPPORT_EMAIL)return true;
  const stripe=new Stripe(env.STRIPE_SECRET_KEY,{httpClient:Stripe.createFetchHttpClient(),timeout:10000,maxNetworkRetries:1});
  return await sendYearlyNotice(stripe,env,subscription,end,offers(env));
}

async function webhook(request,stripe,env,authSchema,schema,live){
  const signature=request.headers.get('Stripe-Signature');
  if(!signature)return error('invalid_signature',400);
  const reader=request.body?.getReader();
  if(!reader)return error('invalid_signature',400);
  const decoder=new TextDecoder();
  let size=0,raw='';
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>524288){await reader.cancel();return error('payload_too_large',413)}
    raw+=decoder.decode(value,{stream:true});
  }
  raw+=decoder.decode();
  let event;
  try{
    event=await stripe.webhooks.constructEventAsync(raw,signature,env.STRIPE_WEBHOOK_SECRET,undefined,Stripe.createSubtleCryptoProvider());
  }catch{return error('invalid_signature',400)}
  if(event.livemode!==live)return error('stripe_mode_mismatch',400);
  await prepare(env.DB,authSchema,schema);
  if(!events.has(event.type))return json({ok:true});
  const object=event.data.object;
  let customer=idOf(object.customer);
  if(!customer&&(event.type.startsWith('charge.dispute.')||event.type.startsWith('refund.'))&&idOf(object.charge)){
    const charge=await stripe.charges.retrieve(idOf(object.charge));
    customer=idOf(charge.customer);
  }
  if(!customer)return json({ok:true});
  if(await env.DB.prepare('SELECT id FROM stripe_events WHERE id=?').bind(event.id).first())return json({ok:true});
  const paidPlan=event.type==='invoice.upcoming'?null:await refreshPlan(stripe,env,customer,live);
  const notice=live&&env.SUPPORT_EMAIL?await queueEvent(stripe,env,customer,event,offers(env)):null;
  // A transient delivery failure asks Stripe to retry this signed event. No polling is needed.
  if(notice&&!await deliverNotice(stripe,env,notice,offers(env)))return error('mail_retry',503);
  if(live)await scheduleYearlyNotice(env,paidPlan,event);
  await env.DB.prepare('INSERT OR IGNORE INTO stripe_events(id,processed) VALUES(?,?)').bind(event.id,clock()).run();
  return json({ok:true});
}

export async function stripeSubscriptions(request,env,authSchema,schema){
  const mode=stripeMode(env);
  if(!mode)return null;
  const live=mode==='live',checkoutEnabled=!live||env.STRIPE_CHECKOUT_ENABLED==='true';
  const {pathname,origin}=new URL(request.url);
  if(!['/api/pay/status','/api/pay/checkout','/api/pay/portal','/api/pay/customer','/api/pay/webhook','/api/pay/refresh','/api/pay/return'].includes(pathname))return null;
  if(origin!==env.OAUTH_ORIGIN)return error('origin_denied',403);
  const method=request.method;
  if(method==='GET'&&pathname==='/api/pay/status')return json({keysBound:true,mode,checkoutEnabled,products:offers(env).map(({tier,amount,interval})=>({tier,amount,interval}))});
  if(method==='GET'&&pathname==='/api/pay/return')return redirect('/account/?checkout=returned');
  if(method==='GET'&&pathname==='/api/pay/customer'){
    try{
      const user=await identity(request,env);
      if(!user)return error('sign_in_required',401);
      await prepare(env.DB,authSchema,schema);
      const match=await env.DB.prepare('SELECT 1 FROM stripe_customers WHERE account_id=?').bind(user.id).first();
      return json({hasCustomer:Boolean(match)});
    }catch{return error('stripe_unavailable',503)}
  }
  if(method!=='POST')return error('method_not_allowed',405);
  const stripe=new Stripe(env.STRIPE_SECRET_KEY,{httpClient:Stripe.createFetchHttpClient(),timeout:10000,maxNetworkRetries:1});
  try{
    if(pathname==='/api/pay/webhook')return await webhook(request,stripe,env,authSchema,schema,live);
    if(request.headers.get('Origin')!==origin||request.headers.get('X-Requested-With')!=='fetch')return error('origin_denied',403);
    const user=await identity(request,env);
    if(!user)return error('sign_in_required',401);
    await prepare(env.DB,authSchema,schema);
    const limited=await rate(request,env,'stripe_billing',30);
    if(limited)return limited;
    if(pathname==='/api/pay/checkout'){
      if(!checkoutEnabled)return error('checkout_closed',503);
      const body=await request.json().catch(()=>null);
      const entry=offers(env).find(item=>item.tier===body?.tier);
      return entry?await checkout(stripe,env,user,entry,origin,mode):error('invalid_tier',400);
    }
    const row=await env.DB.prepare('SELECT customer_id FROM stripe_customers WHERE account_id=?').bind(user.id).first();
    if(!row)return error('no_subscription',404);
    if(pathname==='/api/pay/refresh'){
      await refreshPlan(stripe,env,row.customer_id,live);
      return json({ok:true});
    }
    if(pathname!=='/api/pay/portal')return error('method_not_allowed',405);
    const portal=await stripe.billingPortal.sessions.create({
      customer:row.customer_id,configuration:env.STRIPE_PORTAL_CONFIG,return_url:origin+'/account/'
    });
    const portalURL=new URL(portal.url);
    if(portalURL.protocol!=='https:'||portalURL.hostname!=='billing.stripe.com')return error('stripe_unavailable',503);
    return json({url:portal.url});
  }catch(err){
    // Avoid logging Stripe payloads, credentials, or customer data.
    console.warn('Stripe request failed:',err.type??err.name,err.code??'',err.param??'',err.statusCode??'');
    return error('stripe_unavailable',503);
  }
}
