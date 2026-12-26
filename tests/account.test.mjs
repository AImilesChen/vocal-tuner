import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {stripeSubscriptions} from '../backend/stripe-subscriptions.mjs';
import {contact,retrySupportMail} from '../backend/contact.mjs';
import {practices} from '../backend/practices.mjs';
import {account,digest,ensureAccountTables} from '../backend/account.mjs';
import {billing,plan} from '../backend/billing.mjs';

const migration=name=>readFileSync(new URL('../migrations/'+name+'.sql', import.meta.url),'utf8');
const schema=migration('0004_auth_ready');
const host='https://example.invalid';
function fixture(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  function prepare(sql,vals=[]){
    const st=()=>db.prepare(sql);
    return {bind:(...args)=>prepare(sql,args),first:async()=>st().get(...vals),
      all:async()=>({results:st().all(...vals)}),run:async()=>({meta:st().run(...vals)})};
  }
  const env={DB:{prepare,batch:async list=>Promise.all(list.map(item=>item.all()))},
    GOOGLE_CLIENT_ID:'fixture',GOOGLE_CLIENT_SECRET:'fake',OAUTH_ORIGIN:host};
  const call=(path,cookie='',post=false,origin=host)=>account(new Request(host+'/api/auth/'+path,{
    method:post?'POST':'GET',headers:{cookie,origin,'X-Requested-With':'fetch'}}),env,plan,schema);
  return {db,env,call};
}
const cookie=(r,key)=>r.headers.getSetCookie().find(v=>v.startsWith(key+'=')).split(';')[0];
async function begin(call,next='/pricing/'){
  const res=await call('google/start?next='+encodeURIComponent(next));
  assert.equal(res.status,302);
  const redirect=new URL(res.headers.get('Location'));
  assert.equal(redirect.origin,'https://accounts.google.com');
  assert.equal(redirect.searchParams.get('redirect_uri'),host+'/api/auth/google/callback');
  assert.equal(redirect.searchParams.get('code_challenge_method'),'S256');
  return {path:'google/callback?state='+redirect.searchParams.get('state'),token:cookie(res,'vocal_oauth')};
}
test('existing D1 migrations and new schema preserve accounts',async t=>{
  const {db,env}=fixture(t);
  db.exec(migration('0002_accounts'));
  db.exec("INSERT INTO accounts(id,google_sub,email) VALUES('1','a','test@example.invalid')");
  await ensureAccountTables(env.DB,schema);
  db.exec(schema);
  assert.equal(db.prepare('SELECT count(*) n FROM accounts').get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM rate_windows').get().n,0);
});
test('OAuth requires matching browser, one-time state, verified email and internal destination',async t=>{
  const {call,env,db}=fixture(t);
  const cancel=await begin(call);
  const finish=cancel.path+'&error=access_denied';
  assert.match((await call(finish)).headers.get('Location'),/invalid_state/);
  assert.match((await call(finish,cancel.token)).headers.get('Location'),/cancelled/);
  assert.match((await call(finish,cancel.token)).headers.get('Location'),/invalid_state/);
  let verified=false;
  t.mock.method(globalThis,'fetch',async url=>url==='https://oauth2.googleapis.com/token'?
    Response.json({access_token:'fixture'}):Response.json({email_verified:verified,sub:'subject',email:'test@example.invalid'}));
  const login=async next=>{const {path,token}=await begin(call,next);return call(path+'&code=fixture',token)};
  assert.match((await login('/')).headers.get('Location'),/exchange_failed/);
  verified=true;
  assert.equal((await login('https://other.invalid/')).headers.get('Location'),'/');
  assert.equal((await login('/pricing/?plan=yearly')).headers.get('Location'),'/pricing/?plan=yearly');
  assert.equal((await login('/pricing/?plan=monthly')).headers.get('Location'),'/pricing/?plan=monthly');
  assert.equal((await login('/pricing/?plan=yearly&next=https://other.invalid')).headers.get('Location'),'/');
  const session=await login('/vocal-range-test/');
  assert.equal(session.headers.get('Location'),'/vocal-range-test/');
  assert.match(session.headers.getSetCookie()[0],/Secure; SameSite=Lax; Max-Age=2592000; HttpOnly/);
  const c=cookie(session,'shipsite_session');
  const me=async()=>await (await call('me',c)).json();
  const u=await me();
  assert.equal(u.plan,'free');
  assert.equal(db.prepare('SELECT count(*) n FROM accounts').get().n,1);
  const now=Math.floor(Date.now()/1000);
  const grant=(start,end)=>{env.PRO_BETA_GRANTS=JSON.stringify({[u.user.id]:{start,end}})};
  grant(now-1,now+3600);
  const beta=await me();
  assert.equal(beta.plan,'pro-beta');
  assert.equal(beta.subscription,false);
  assert.equal(beta.remaining.saves,30);
  assert.equal((await plan('other',env)).tier,'free');
  const res=await billing(new Request(host+'/api/pay/plan',{headers:{cookie:c}}),env);
  assert.equal((await res.json()).tier,'pro-beta');
  for(const args of [[now-10,now-1],[now+60,now+600],[now-1,now+91*86400]]){
    grant(...args);assert.equal((await me()).plan,'free');
  }
  delete env.PRO_BETA_GRANTS;
  assert.equal((await me()).plan,'free');
  assert.equal((await call('logout',c,true,'https://other.invalid')).status,403);
  assert.equal((await call('logout',c,true)).status,200);
  assert.equal((await me()).user,null);
  assert.equal((await billing(new Request(host+'/api/pay/checkout?tier=review'),env)).status,503);
});
test('unconfigured sign-in, rate limit and expiry',async t=>{
  t.mock.method(Date,'now',()=>1800000021000);
  const {call,env,db}=fixture(t);
  const {path,token}=await begin(call);
  db.exec('UPDATE oauth_states SET expires=1');
  assert.match((await call(path+'&code=test',token)).headers.get('Location'),/invalid_state/);
  for(let i=0;i<9;i++)await begin(call);
  assert.equal((await call('google/start')).status,429);
  delete env.GOOGLE_CLIENT_SECRET;
  assert.equal((await call('google/start')).status,409);
});

test('checkout rejects an unexpected total and prevents additive taxes on the displayed price',async t=>{
  const {env}=await libraryFixture(t);
  const origin='https://vocaltuner.net';
  Object.assign(env,{OAUTH_ORIGIN:origin,SHIPSITE_ENVIRONMENT:'production',
    STRIPE_SECRET_KEY:'sk_live_fixture',STRIPE_LIVE_ENABLED:'true',STRIPE_PAYMENT_CONFIG:'pmc_fixture',
    STRIPE_CHECKOUT_ENABLED:'true',STRIPE_MONTHLY_PRICE:'price_month',STRIPE_YEARLY_PRICE:'price_year',
    STRIPE_PORTAL_CONFIG:'bpc_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture',STRIPE_AUTOMATIC_TAX:'true'});
  const send=()=>stripeSubscriptions(new Request(origin+'/api/pay/checkout',{
    method:'POST',headers:{Origin:origin,'X-Requested-With':'fetch',Cookie:'shipsite_session='+'F'.repeat(43)},
    body:JSON.stringify({tier:'review'})
  }),env,schema,migration('0006_stripe_subscriptions'));
  let total=899;
  t.mock.method(globalThis,'fetch',async url=>{
    const path=new URL(url).pathname;
    if(path==='/v1/prices/price_month')return Response.json({id:'price_month',active:true,livemode:true,
      currency:'usd',unit_amount:799,tax_behavior:'exclusive',recurring:{interval:'month',interval_count:1}});
    if(path==='/v1/customers')return Response.json({id:'cus_mock',livemode:true});
    if(path==='/v1/subscriptions')return Response.json({data:[]});
    if(path==='/v1/checkout/sessions')return Response.json({id:'cs_mock',livemode:true,status:'open',
      currency:'usd',amount_total:total,url:'https://checkout.stripe.com/mock'});
    throw Error('Unexpected Stripe request');
  });
  assert.equal((await (await send()).json()).error,'invalid_price');
  env.STRIPE_AUTOMATIC_TAX='false';
  assert.equal((await (await send()).json()).error,'invalid_price');
  total=799;
  assert.equal((await (await send()).json()).url,'https://checkout.stripe.com/mock');
});

async function libraryFixture(t){
  const {db,env}=fixture(t);
  db.exec(schema);
  const now=Math.floor(Date.now()/1000),grant={start:now-600,end:now+86400};
  env.PRO_BETA_GRANTS=JSON.stringify({A:grant,B:grant});
  for(const id of ['A','B','F']){
    db.prepare('INSERT INTO accounts(id,google_sub,email) VALUES(?,?,?)').run(id,id,id+'@example.invalid');
    db.prepare("INSERT INTO sessions VALUES(?,?,'session',?)").run(await digest(id.repeat(43)),id,now+3600);
  }
  const practiceSchema=migration('0005_practices');
  const api=(method='GET',path='',body=undefined,id='A',extra={})=>practices(
    new Request(host+'/api/practices'+path,{method,headers:{
      Cookie:'shipsite_session='+id.repeat(43),Origin:host,'X-Practice-Account':id,
      'Content-Type':'application/json','X-Requested-With':'fetch',...extra
    },body:JSON.stringify(body)}),env,practiceSchema);
  const sample=()=>({name:'A4 warm-up',id:crypto.randomUUID(),takes:['A4','G♯4'].map(target=>({
    target,points:Array.from({length:201},(_,i)=>[i*20,i===100?null:6850+i%12])
  }))});
  return {db,env,api,sample};
}

test('practice requests require matching session, access and same-origin writes',async t=>{
  const {api,sample,db,env}=await libraryFixture(t);
  assert.equal((await api('GET','',undefined,'')).status,401);
  assert.equal((await api('GET','',undefined,'F')).status,403);
  assert.equal((await api('POST','',sample(),'F')).status,403);
  assert.equal((await api('POST','',sample(),'B',{'X-Practice-Account':'A'})).status,409);
  assert.equal((await api('POST','',sample(),'A',{Origin:'https://other.invalid'})).status,403);
  const rec=sample(),path='/'+rec.id;
  assert.equal((await api('POST','',rec)).status,201);
  assert.equal((await api('POST','',rec)).status,200);
  const list=await api();
  assert.equal(list.headers.get('Cache-Control'),'no-store');
  const items=(await list.json()).items;
  assert.equal(items.length,1);
  assert.ok(items[0].takes[0].points.length<100);
  assert.deepEqual((await (await api('GET',path)).json()).takes,rec.takes);
  assert.deepEqual((await (await api('GET','',undefined,'B')).json()).items,[]);
  for(const method of ['GET','PATCH','DELETE']){
    assert.equal((await api(method,path,method==='PATCH'?{name:'renamed'}:undefined,'B')).status,404);
  }
  assert.equal((await api('PATCH',path,{name:'   '})).status,400);
  assert.equal((await api('PATCH',path,{name:' New name '})).status,200);
  assert.equal((await (await api('GET',path)).json()).name,'New name');
  const grants=env.PRO_BETA_GRANTS;
  delete env.PRO_BETA_GRANTS;
  assert.equal((await api('GET',path)).status,403);
  assert.equal((await api('DELETE',path)).status,200);
  env.PRO_BETA_GRANTS=grants;
  assert.equal((await api('POST','',rec)).status,409);
  assert.equal(db.prepare('SELECT count(*) n FROM practice_sessions').get().n,0);
  assert.equal((await plan('A',env)).remaining.saves,29);
  assert.equal((await plan('A',env)).remaining.trace_slots,120);
});

test('only valid pairs are stored, with no extra audio or arbitrary metadata',async t=>{
  const {api,sample,db}=await libraryFixture(t);
  for(const change of [
    {points:[[0,6900],[300001,6900]]},{points:[[0,null],[10,null]]},
    {points:[[0,6900],[40,6900],[20,6900]]},{points:[[0,99999],[20,6900]]},
    {target:'B♯5'},{target:'A6'}
  ]){
    const rec=sample();Object.assign(rec.takes[0],change);
    assert.equal((await api('POST','',rec)).status,400);
  }
  const rec=sample();
  assert.equal((await api('POST','',{...rec,takes:rec.takes.slice(0,1)})).status,400);
  rec.takes[0].audio='unwanted';
  assert.equal((await api('POST','',{...rec,extra:'unwanted'})).status,201);
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM practice_sessions').all()),/unwanted/);
});

test('30 saves each month and 60 stored pairs are independent limits',async t=>{
  const {api,sample,db,env}=await libraryFixture(t);
  const save=()=>api('POST','',sample());
  for(let month=0;month<2;month++){
    for(let i=0;i<30;i++)assert.equal((await save()).status,201);
    if(!month)assert.equal((await (await save()).json()).error,'monthly_limit');
    db.exec('UPDATE review_items SET window_start=0');
  }
  assert.equal((await (await save()).json()).error,'storage_full');
  const id=(await (await api()).json()).items[0].id;
  assert.equal((await api('DELETE','/'+id)).status,200);
  assert.equal((await plan('A',env)).remaining.trace_slots,2);
  assert.equal((await save()).status,201);
  assert.equal((await plan('A',env)).remaining.trace_slots,0);
});

test('PDF receipts require two owned days and the same fixed note',async t=>{
  const {db,api,env,sample}=await libraryFixture(t);
  const a=sample(),b=sample();
  for(const record of [a,b]){
    record.takes[1].target='nearest';
    assert.equal((await api('POST','',record)).status,201);
  }
  const pair=[{id:a.id,take:0},{id:b.id,take:0}];
  const send=(data,id='A')=>api('POST','/export',{pair,zone:'UTC',...data},id);
  assert.equal((await send({},'')).status,401);
  assert.equal((await send({},'F')).status,403);
  assert.equal((await send({},'B')).status,404);
  assert.equal((await api('GET','/export')).status,405);
  assert.equal((await send({pair:[pair[0],pair[0]]})).status,400);
  assert.equal((await send({zone:'incorrect'})).status,400);
  db.prepare('UPDATE practice_sessions SET created=?').run(Date.UTC(2026,11,21,1));
  assert.equal((await send()).status,400);
  db.prepare('UPDATE practice_sessions SET created=? WHERE id=?').run(Date.UTC(2026,11,20,23),a.id);
  assert.equal((await send({zone:'Asia/Shanghai'})).status,400);
  for(const indexes of [[0,1],[1,1],[0,-1],[0,2]]){
    assert.equal((await send({pair:pair.map((p,i)=>({...p,take:indexes[i]}))})).status,400);
  }
  assert.equal((await plan('A',env)).remaining.exports,10);
  assert.equal((await (await send()).json()).remaining,9);
  assert.equal((await (await send({pair:pair.slice().reverse()})).json()).remaining,9);
  assert.equal((await plan('A',env)).remaining.saves,28);
  assert.equal((await plan('A',env)).remaining.report_slots,10);
  await api('DELETE','/'+a.id);
  assert.equal((await send()).status,404);
  assert.equal((await plan('A',env)).remaining.exports,9);
});

test('ten different reports per month, repeat downloads do not double charge',async t=>{
  const {db,api,env,sample}=await libraryFixture(t);
  const all=Array.from({length:12},sample);
  for(const [i,item] of all.entries()){
    assert.equal((await api('POST','',item)).status,201);
    db.prepare('UPDATE practice_sessions SET created=? WHERE id=?').run(Date.UTC(2026,11,i+1),item.id);
  }
  const send=i=>api('POST','/export',{pair:[0,i].map(j=>({id:all[j].id,take:0})),zone:'UTC'});
  for(let i=1;i<=10;i++)assert.equal((await send(i)).status,200);
  assert.equal((await send(10)).status,200);
  assert.equal((await (await send(11)).json()).error,'export_limit');
  assert.equal((await plan('A',env)).remaining.exports,0);
  db.exec("UPDATE review_items SET window_start=0 WHERE kind='export'");
  assert.equal((await (await send(11)).json()).remaining,9);
});

test('support receipts are durable and repeated requests do not create another message',async t=>{
  const {env,db}=fixture(t);
  const body={name:'Example',email:'test@example.invalid',topic:'withdrawal',
    message:'I withdraw from my Pro contract.',request_id:crypto.randomUUID()};
  const send=async (input,origin=host)=>contact(new Request(host+'/api/_site/contact',{
    method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(input)
  }),env);
  assert.equal((await send(body,'https://elsewhere.invalid')).status,403);
  assert.equal((await send({...body,name:''})).status,400);
  const receipt=await (await send(body)).json();
  assert.match(receipt.id,/^msg_[a-f0-9]{16}$/);
  assert.ok(Date.parse(receipt.received));
  assert.deepEqual(await (await send(body)).json(),receipt);
  const [row]=db.prepare('SELECT * FROM shipsite_contact_messages').all();
  assert.equal(row.id,receipt.id);
  assert.equal(JSON.parse(row.payload).topic,'withdrawal');
  for(const topic of ['delete','privacy','practice','billing'])
    assert.equal((await send({...body,topic,request_id:crypto.randomUUID()})).status,200);
  assert.equal((await send({...body,request_id:crypto.randomUUID()})).status,429);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM shipsite_contact_messages').get().n,5);
});

test('production contact mail is fixed to the support inbox and retried without duplicate receipts',async t=>{
  const {env,db}=fixture(t),sent=[];
  const send=async data=>contact(new Request(host+'/api/_site/contact',{
    method:'POST',headers:{origin:host,'Content-Type':'application/json'},body:JSON.stringify(data)
  }),env);
  const data={topic:'billing',email:'example+test@example.invalid',message:'Test',
    request_id:crypto.randomUUID(),to:'untrusted@example.invalid'};
  env.SHIPSITE_ENVIRONMENT='production';
  env.SUPPORT_EMAIL={send:async mail=>{
    sent.push(mail);
    if(sent.length===1)throw Object.assign(Error('private error'),{code:'E_RATE_LIMITED'});
    return {messageId:'accepted-id'};
  }};
  for(const email of ['a@b.com,b@c.com','a@b.com\r\nBcc: a@example.org','user@other.com;'])
    assert.equal((await send({...data,email})).status,400);
  const saved=await (await send(data)).json();
  assert.equal(saved.notification,'queued');
  assert.equal((await (await send(data)).json()).id,saved.id);
  await retrySupportMail(env);
  assert.equal(sent.length,1);
  assert.equal(sent[0].from.email,'support@vocaltuner.net');
  assert.equal(sent[0].to,'support@vocaltuner.net');
  assert.equal(sent[0].replyTo,data.email);
  assert.match(sent[0].subject,/Billing/);
  assert.ok(sent[0].subject.includes(saved.id));
  db.exec('UPDATE support_outbox SET next_try=0');
  await Promise.all([retrySupportMail(env),retrySupportMail(env)]);
  await retrySupportMail(env);
  assert.equal(sent.length,2);
  const row=db.prepare('SELECT * FROM support_outbox').get();
  assert.equal(row.provider_id,'accepted-id');
  assert.equal(row.failure,null);
  assert.ok(row.accepted_at);
  const ok=await (await send({...data,topic:'delete',request_id:crypto.randomUUID()})).json();
  assert.equal(ok.notification,'accepted');
  assert.equal(sent.length,3);
  env.SHIPSITE_ENVIRONMENT='preview';
  await send({...data,request_id:crypto.randomUUID()});
  assert.equal(sent.length,3);
});

test('a withdrawal stores a guest receipt and sends a deduplicated acknowledgement without form details',async t=>{
  const {env,db}=fixture(t),sent=[];
  env.SHIPSITE_ENVIRONMENT='production';
  env.SUPPORT_EMAIL={send:async mail=>{
    sent.push(mail);
    return {messageId:'accepted-'+sent.length};
  }};
  const customer='withdrawal@example.invalid';
  const data={topic:'withdrawal',name:'Private Name',email:customer,message:'Private contract reference',
    request_id:crypto.randomUUID()};
  const send=body=>contact(new Request(host+'/api/_site/contact',{
    method:'POST',headers:{origin:host,'Content-Type':'application/json'},body:JSON.stringify(body)
  }),env);

  const first=await (await send(data)).json();
  assert.equal(first.acknowledgement,'sent');
  const replay=await (await send(data)).json();
  assert.equal(replay.acknowledgement,'sent');
  assert.equal(first.id,replay.id);
  assert.equal(sent.length,2);
  const acknowledgement=sent.find(mail=>mail.to===customer);
  assert.ok(acknowledgement);
  assert.equal(acknowledgement.from.email,'support@vocaltuner.net');
  assert.equal(acknowledgement.replyTo,'support@vocaltuner.net');
  assert.ok(acknowledgement.text.includes(first.id));
  assert.ok(acknowledgement.text.includes(first.received));
  assert.doesNotMatch(acknowledgement.text,/Private Name|Private contract reference/);
  assert.match(sent.find(mail=>mail.to==='support@vocaltuner.net').text,/Private contract reference/);

  for(let attempt=0;attempt<3;attempt++){
    const result=await (await send({...data,email:customer.toUpperCase(),request_id:crypto.randomUUID()})).json();
    assert.equal(result.acknowledgement,attempt===2?'unavailable':'sent');
  }
  assert.equal(sent.filter(mail=>mail.to.toLowerCase()===customer).length,3);
  assert.equal(db.prepare("SELECT count(*) AS n FROM shipsite_contact_messages").get().n,4);
});

test('a failed withdrawal acknowledgement creates one durable job and can retry the original receipt',async t=>{
  const {env,db}=fixture(t),sent=[],jobs=new Map();
  env.MAIL_WORKFLOW={create:async task=>{
    if(jobs.has(task.id))throw Error('(instance.already_exists)');
    jobs.set(task.id,task.params);
  }};
  env.SHIPSITE_ENVIRONMENT='production';
  let available=false;
  env.SUPPORT_EMAIL={send:async mail=>{
    if(mail.to==='guest@example.invalid'&&!available)throw Error('unavailable');
    sent.push(mail);
    return {messageId:'accepted-'+sent.length};
  }};
  const body=JSON.stringify({topic:'withdrawal',name:'Test Guest',email:'guest@example.invalid',
    message:'Test withdrawal statement',request_id:crypto.randomUUID()});
  const send=(patch={})=>contact(new Request(host+'/api/_site/contact',{
    method:'POST',headers:{origin:host,'Content-Type':'application/json'},
    body:JSON.stringify({...JSON.parse(body),...patch})
  }),env);
  const first=await (await send()).json();
  assert.equal(first.acknowledgement,'pending');
  assert.ok(first.retryAfter>0);
  assert.equal(first.notification,'accepted');
  assert.equal(db.prepare('SELECT failure FROM withdrawal_outbox').get().failure,'UNCONFIRMED');
  assert.deepEqual([...jobs.values()],[{kind:'withdrawal-receipt',messageId:first.id}]);
  assert.equal((await send({retry_acknowledgement:true,email:'different@example.invalid'})).status,404);
  assert.equal((await send({retry_acknowledgement:true,request_id:crypto.randomUUID()})).status,404);
  assert.equal((await (await send({retry_acknowledgement:true})).json()).acknowledgement,'pending');
  available=true;
  db.exec('UPDATE withdrawal_outbox SET next_try=0');
  await Promise.all([send({retry_acknowledgement:true}),retrySupportMail(env)]);
  assert.equal(sent.length,2);
  assert.equal((await (await send()).json()).acknowledgement,'sent');
  assert.equal(db.prepare('SELECT count(*) AS n FROM shipsite_contact_messages').get().n,1);
  assert.equal(jobs.size,1);
});

test('Pro score history preserves tuner takes, validates pitches and shares save quota',async t=>{
  const {db,env,api,sample}=await libraryFixture(t);
  const score={v:1,notes:[55,57,59],range:'Mid',pitches:[55.04,56.76,59.06],audio:'ignore'};
  const rec={id:crypto.randomUUID(),score,name:'Warm up',seconds:2};
  assert.equal((await api('POST','',rec,'F')).status,403);
  assert.equal((await api('POST','',rec,'')).status,401);
  for(const patch of [{notes:[55,58,59]},{pitches:[55,null,59]},{pitches:[55]},{first:score.pitches},{range:'Other'},{v:2}]){
    assert.equal((await api('POST','',{...rec,score:{...score,...patch}})).status,400);
  }
  assert.equal((await api('POST','',rec)).status,201);
  assert.equal((await api('POST','',rec)).status,200);
  assert.equal((await api('POST','',sample())).status,201);
  assert.equal((await plan('A',env)).remaining.saves,28);
  assert.equal((await api('GET','/'+rec.id,undefined,'B')).status,404);
  const {items}=await (await api()).json();
  assert.equal(items.length,2);
  assert.ok(items.some(r=>r.takes.length===2));
  const saved=items.find(r=>r.score);
  assert.deepEqual(saved.score.answers.map(a=>a.cents),[4,-24,6]);
  assert.equal(saved.score.audio,undefined);
  assert.deepEqual(saved.score,(await (await api('GET','/'+rec.id)).json()).score);
  assert.equal((await api('PATCH','/'+rec.id,{name:'Scale'})).status,200);
  assert.equal((await api('DELETE','/'+rec.id)).status,200);
  assert.equal((await plan('A',env)).remaining.saves,28);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM practice_sessions').get().n,1);
});

test('score reports require matching exercises, ownership and valid date windows',async t=>{
  const {db,api,sample}=await libraryFixture(t);
  const make=async(notes,age=0)=>{
    const id=crypto.randomUUID(),score={v:1,notes,range:'Mid',pitches:notes};
    if(notes.length===5)score.first=notes.map(n=>n+.2);
    assert.equal((await api('POST','',{id,score,name:'Test',seconds:3})).status,201);
    db.prepare('UPDATE practice_sessions SET created=? WHERE id=?').run(Date.now()-age*86400000,id);
    return id;
  };
  const a=await make([55,57,59,60,62]),b=await make([59,57,55,62,60],8);
  const c=await make([55,57]),d=await make([55,57]),e=await make([57]),old=sample();
  assert.equal((await api('POST','',old)).status,201);
  const send=(ids,kind='comparison',days=30,metric='pitch',account='A')=>api('POST','/export',{zone:'UTC',report:{kind,ids,days,metric}},account);
  assert.equal((await send([a,b],'comparison',30,'pitch','B')).status,404);
  for(const ids of [[a,a],[a,c],[c,d],[old.id,c],[a,e]])assert.equal((await send(ids)).status,400);
  assert.equal((await send([a,b],'progress',7)).status,400);
  assert.equal((await send([a,b],'progress',30,'interval')).status,400);
  assert.equal((await (await send([a,b])).json()).remaining,9);
  assert.equal((await (await send([b,a])).json()).remaining,9);
  assert.equal((await (await send([a,b],'progress')).json()).remaining,8);
  assert.equal((await (await send([c,d],'progress',7,'interval')).json()).remaining,7);
  assert.equal((await (await send([e],'single')).json()).remaining,6);
  await api('DELETE','/'+b);
  assert.equal((await send([a,b])).status,404);
});
