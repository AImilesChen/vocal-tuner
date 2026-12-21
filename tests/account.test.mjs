import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {account,ensureAccountTables} from '../backend/account.mjs';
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
