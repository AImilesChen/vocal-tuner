import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import Stripe from 'stripe';
import {deliverYearlyReminder,stripeSubscriptions} from '../backend/stripe-subscriptions.mjs';

const sql=name=>readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8');
const auth=sql('0004_auth_ready'),billing=sql('0006_stripe_subscriptions');
const origin='https://vocaltuner.net',day=86400;

function fixture(t,year=false,days=year?30:3){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(auth+billing);
  db.exec("INSERT INTO accounts(id,google_sub,email) VALUES('user','google','subscriber@example.invalid');"+
    "INSERT INTO stripe_customers(account_id,customer_id) VALUES('user','cus_site')");
  function prepare(q,values=[]){
    const stmt=()=>db.prepare(q);
    return {bind:(...args)=>prepare(q,args),run:async()=>stmt().run(...values),
      first:async()=>stmt().get(...values),all:async()=>({results:stmt().all(...values)})};
  }
  const sent=[],now=Math.floor(Date.now()/1000),amount=year?4990:799;
  const env={SHIPSITE_ENVIRONMENT:'production',STRIPE_LIVE_ENABLED:'true',STRIPE_CHECKOUT_ENABLED:'true',
    STRIPE_SECRET_KEY:'sk_live_fixture',STRIPE_WEBHOOK_SECRET:'whsec_local_mock',
    STRIPE_MONTHLY_PRICE:'price_month',STRIPE_YEARLY_PRICE:'price_year',
    STRIPE_PAYMENT_CONFIG:'pmc_fixture',STRIPE_PORTAL_CONFIG:'bpc_fixture',OAUTH_ORIGIN:origin,
    SUPPORT_EMAIL:{send:async mail=>{sent.push(mail);return {messageId:'mid'}}},
    DB:{prepare,batch:async statements=>Promise.all(statements.map(s=>s.all()))}};
  const price={livemode:true,id:year?'price_year':'price_month',currency:'usd',unit_amount:amount,
    recurring:{interval:year?'year':'month',interval_count:1}};
  const item={price,quantity:1,current_period_end:now+days*day};
  const sub={id:'sub_site',customer:'cus_site',start_date:now-day,status:'active',cancel_at_period_end:false,
    collection_method:'charge_automatically',livemode:true,items:{data:[item]}};
  const invoice={id:'in_site',livemode:true,customer:sub.customer,currency:'usd',status:'paid',
    parent:{subscription_details:{subscription:sub.id}},billing_reason:'subscription_create',amount_paid:amount,
    lines:{data:[{pricing:{price_details:{price:price.id}},quantity:1,period:{end:item.current_period_end}}]}};
  const charge={id:'ch_site',paid:true,amount_captured:amount,amount_refunded:0,currency:'usd',customer:sub.customer};
  const refund={id:'re_site',amount:amount,currency:'usd',charge:charge.id,payment_intent:'pi_site',status:'succeeded',customer:sub.customer};
  t.mock.method(globalThis,'fetch',async url=>{
    const u=new URL(url);
    switch(u.pathname){
      case '/v1/subscriptions':return Response.json({data:[sub]});
      case '/v1/subscriptions/sub_site':return Response.json(sub);
      case '/v1/invoices':return Response.json({data:[invoice]});
      case '/v1/invoices/create_preview':
        return Response.json({customer:sub.customer,currency:'usd',amount_due:amount-99,lines:{data:[
          {...invoice.lines.data[0],period:{start:item.current_period_end}}
        ]}});
      case '/v1/charges/ch_site':return Response.json(charge);
      case '/v1/refunds/re_site':return Response.json(refund);
      case '/v1/invoice_payments':
        if(u.searchParams.has('payment[payment_intent]')){
          assert.equal(u.searchParams.get('payment[payment_intent]'),'pi_site');
          return Response.json({data:[{invoice}]});
        }
        return Response.json({data:[{payment:{payment_intent:{latest_charge:charge}}}]});
      default:throw Error('Unexpected network call');
    }
  });
  const event=async(type,obj,id=crypto.randomUUID(),live=true)=>{
    const payload=JSON.stringify({id,livemode:live,type,data:{object:obj}});
    const signature=Stripe.webhooks.generateTestHeaderString({payload,secret:env.STRIPE_WEBHOOK_SECRET});
    const request=new Request(origin+'/api/pay/webhook',{method:'POST',body:payload,headers:{'Stripe-Signature':signature}});
    return stripeSubscriptions(request,env,auth,billing);
  };
  const upcoming=(override={})=>event('invoice.upcoming',{
    ...invoice,id:undefined,status:'draft',amount_paid:0,amount_due:amount,billing_reason:'subscription_cycle',
    collection_method:'charge_automatically',period_end:item.current_period_end,
    lines:{data:[{...invoice.lines.data[0],period:{start:item.current_period_end,end:item.current_period_end+30*day}}]},
    ...override
  });
  return {sent,event,upcoming,env,db,sub,item,price,invoice,refund,charge,now};
}

for(const year of [false,true])test('paid '+(year?'yearly':'monthly')+' subscription and renewal reminder are scoped and idempotent',async t=>{
  const {sent,event,upcoming,invoice}=fixture(t,year);
  assert.equal((await event('invoice.paid',invoice,'evt1',false)).status,400);
  await event('checkout.session.completed',{customer:invoice.customer});
  assert.equal(sent.length,0);
  for(const id of ['evt1','evt1','evt2'])assert.equal((await event('invoice.paid',invoice,id)).status,200);
  await event('invoice.paid',{...invoice,billing_reason:'subscription_cycle'});
  assert.equal(sent.length,1);
  await upcoming();await upcoming();
  assert.equal(sent.length,2);
  assert.match(sent[0].subject,/active/);
  assert.match(sent[1].subject,/renews/);
  for(const mail of sent){
    assert.equal(mail.to,'subscriber@example.invalid');
    assert.equal(mail.from.email,'support@vocaltuner.net');
    assert.equal(mail.replyTo,mail.from.email);
    assert.ok(mail.text.includes(year?'49.90':'7.99'));
    assert.match(mail.html,/https:\/\/vocaltuner.net\/account\//);
    assert.doesNotMatch(mail.text,/cus_site|sub_site|sk_live|pi_site/);
  }
});

test('scheduled cancellation keeps access and suppresses renewal and final duplicate',async t=>{
  const {sent,event,sub,item,upcoming,now,db}=fixture(t);
  sub.cancel_at_period_end=true;sub.canceled_at=now;
  await event('customer.subscription.updated',sub);
  await event('customer.subscription.updated',sub);
  await upcoming();
  assert.equal(sent.length,1);
  assert.match(sent[0].text,/continues until/);
  assert.equal(db.prepare('SELECT status FROM plans').get().status,'canceled');
  sub.status='canceled';sub.ended_at=item.current_period_end;
  await event('customer.subscription.deleted',sub);
  assert.equal(sent.length,1);
});

test('first immediate cancellation sends once and stale scheduled cancellation is skipped',async t=>{
  const {sent,event,sub,now}=fixture(t);
  await event('customer.subscription.updated',{...sub,cancel_at_period_end:true,canceled_at:now-1});
  assert.equal(sent.length,0);
  sub.status='canceled';sub.ended_at=now;sub.canceled_at=now;
  await event('customer.subscription.deleted',sub);
  await event('customer.subscription.deleted',sub);
  assert.equal(sent.length,1);
  assert.match(sent[0].text,/has ended/);
});

test('an abandoned checkout never receives a cancellation notice',async t=>{
  const {sent,event,sub,now}=fixture(t);
  sub.status='canceled';sub.ended_at=now;sub.canceled_at=now;
  await event('customer.subscription.deleted',sub);
  assert.equal(sent.length,0);
});

test('welcome waits for the concurrent checkout to commit paid access',async t=>{
  const {sent,event,sub,invoice,db,charge}=fixture(t,false,14);
  charge.paid=false;
  assert.equal((await event('invoice.paid',invoice,'evt_wait')).status,503);
  assert.equal(sent.length,0);
  assert.equal(db.prepare('SELECT state FROM billing_outbox').get().state,'pending');
  charge.paid=true;
  await event('checkout.session.completed',{customer:sub.customer});
  db.exec('UPDATE billing_outbox SET next_try=0');
  assert.equal((await event('invoice.paid',invoice,'evt_wait')).status,200);
  assert.equal(sent.length,1);
  assert.match(sent[0].subject,/active/);
});

test('refund status, duplicate events, actual partial amount, full refund and unrelated prices',async t=>{
  const {sent,event,refund,invoice,charge,db}=fixture(t);
  await event('refund.created',{...refund,status:'pending'});
  await event('refund.updated',{...refund,status:'failed'});
  assert.equal(sent.length,0);
  refund.amount=250;charge.amount_refunded=250;
  await event('refund.updated',{...refund,customer:null});
  await event('refund.created',refund);
  assert.equal(sent.length,1);
  assert.match(sent[0].subject,/partial refund issued · US\$2.50/);
  assert.equal(db.prepare('SELECT status FROM plans').get().status,'active');
  invoice.lines.data[0].pricing.price_details.price='price_unrelated';
  await event('refund.created',{...refund,id:'re_other'});
  assert.equal(sent.length,1);
});

test('a full refund confirms the amount, ends paid access and stops reminders',async t=>{
  const {sent,event,refund,charge,db,upcoming}=fixture(t,true);
  await event('checkout.session.completed',{customer:refund.customer});
  assert.equal(db.prepare('SELECT status FROM plans').get().status,'active');
  charge.amount_refunded=refund.amount;
  await event('charge.refunded',charge);
  await event('refund.created',refund);
  await upcoming();
  assert.equal(sent.length,1);
  assert.match(sent[0].subject,/refund issued · US\$49.90/);
  assert.equal(db.prepare('SELECT status FROM plans').get().status,'expired');
});

test('only current auto-charge invoices from Stripe trigger a renewal notice',async t=>{
  const {sent,event,sub,upcoming,invoice,now}=fixture(t,false,4);
  await event('invoice.paid',{...invoice,billing_reason:'subscription_cycle'});
  assert.equal(sent.length,0);
  await upcoming({amount_due:100});
  await upcoming({collection_method:'send_invoice'});
  await upcoming({currency:'eur'});
  await upcoming({parent:null});
  await upcoming({lines:{data:[{...invoice.lines.data[0],period:{start:now-100}}]}});
  assert.equal(sent.length,0);
  sub.cancel_at_period_end=true;
  await upcoming();
  assert.equal(sent.length,0);
});

test('production has no recurring Worker triggers',()=>{
  const config=readFileSync(new URL('../wrangler.toml',import.meta.url),'utf8');
  assert.match(config,/\[env\.production\.triggers\]\s*crons = \[\]/);
  assert.doesNotMatch(readFileSync(new URL('../worker.mjs',import.meta.url),'utf8'),/\bscheduled\s*\(/);
  assert.doesNotMatch(config,/^schedules\s*=/m);
});

test('failed delivery is retried on signed Stripe redelivery and concurrent duplicates are suppressed',async t=>{
  const {sent,event,env,db,invoice}=fixture(t,false,14);
  const transport=env.SUPPORT_EMAIL;
  env.SUPPORT_EMAIL={send:async()=>{throw Error('unavailable')}};
  assert.equal((await event('invoice.paid',invoice,'evt_retry')).status,503);
  assert.equal(db.prepare('SELECT state FROM billing_outbox').get().state,'pending');
  env.SUPPORT_EMAIL=transport;
  db.exec('UPDATE billing_outbox SET next_try=0');
  await Promise.all([event('invoice.paid',invoice,'evt_retry'),event('invoice.paid',invoice,'evt_retry')]);
  assert.equal((await event('invoice.paid',invoice,'evt_retry')).status,200);
  assert.equal(sent.length,1);
  assert.equal(db.prepare('SELECT state FROM billing_outbox').get().state,'accepted');
});

test('annual paid cycles create a single one-time job and the preview notice deduplicates the Stripe reminder',async t=>{
  const {env,sub,item,invoice,event,now,upcoming,sent,db}=fixture(t,true,365);
  const jobs=new Map();
  env.MAIL_WORKFLOW={create:async task=>{
    if(jobs.has(task.id))throw Error('(instance.already_exists)');
    jobs.set(task.id,task.params);
  }};
  assert.equal((await event('invoice.paid',invoice)).status,200);
  assert.equal((await event('customer.subscription.updated',sub)).status,200);
  assert.equal(jobs.size,1);
  const task=[...jobs.values()][0];
  assert.deepEqual(task,{kind:'yearly-renewal',subscription:sub.id,end:item.current_period_end});
  assert.equal(await deliverYearlyReminder(env,task.subscription,task.end),false);
  assert.equal(sent.length,1);
  t.mock.method(Date,'now',()=>(now+335*day)*1000);
  assert.equal(await deliverYearlyReminder(env,task.subscription,task.end),true);
  await upcoming();
  assert.equal(await deliverYearlyReminder(env,task.subscription,task.end),true);
  assert.equal(sent.length,2);
  assert.match(sent[1].text,/US\$48.91 on/);
  assert.match(sent[1].text,/US\$49.90 per year/);
  assert.equal(db.prepare("SELECT count(*) AS n FROM billing_outbox WHERE kind='renewal'").get().n,1);
});

test('an early annual job rechecks Stripe and skips a cancellation, and monthly payments do not create jobs',async t=>{
  const {env,sub,item,invoice,event,sent,price}=fixture(t,true,21);
  let count=0;
  env.MAIL_WORKFLOW={create:async()=>{count++}};
  await event('invoice.paid',invoice);
  sub.cancel_at_period_end=true;
  assert.equal(await deliverYearlyReminder(env,sub.id,item.current_period_end),true);
  assert.equal(sent.length,1);
  assert.equal(count,1);
  sub.cancel_at_period_end=false;
  price.id='price_month';price.recurring.interval='month';price.unit_amount=799;
  invoice.amount_paid=799;invoice.lines.data[0].pricing.price_details.price='price_month';
  await event('invoice.paid',invoice);
  assert.equal(count,1);
});
