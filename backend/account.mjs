const enc = new TextEncoder();
export const digest = async value => base64(await crypto.subtle.digest('SHA-256', enc.encode(value)));
const base64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const token = () => base64(crypto.getRandomValues(new Uint8Array(32)));
const clock = () => Math.floor(Date.now()/1000);
export const json = (data,status=200,headers={}) => Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
export const error = (code,status) => json({error:code},status);
export const redirect = (location,cookies=[]) => {const headers=new Headers({Location:location,'Cache-Control':'no-store'}); for(const item of cookies) headers.append('Set-Cookie',item); return new Response(null,{status:302,headers});};
const cookie = (key,value,age,httpOnly=true) => `${key}=${value}; Path=/; Secure; SameSite=Lax; Max-Age=${age}${httpOnly?'; HttpOnly':''}`;
const readCookie = (req,key) => (req.headers.get('Cookie')||'').split(/;\s*/).find(x=>x.startsWith(key+'='))?.slice(key.length+1);
const sessionCookie='shipsite_session', buyerCookie='vocal_buyer', oauthCookie='vocal_oauth';
const active = env => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.DB);
export const sameOrigin = request => request.headers.get('Origin')===new URL(request.url).origin || (!request.headers.has('Origin') && !request.headers.has('Sec-Fetch-Site'));
const failure = code => redirect('/?sign_in='+code,[cookie(oauthCookie,'',0)]);
const safeNext = value => /^\/pricing\/\?plan=(monthly|yearly)$/.test(value||'') ? value : /^\/(?:pricing\/|history\/(?:[a-f0-9-]{36}\/)?|account\/|pitch-matching-test\/|vocal-range-test\/|about\/|privacy\/|contact\/|terms\/|cookies\/|refund\/|\?sign_in=complete)?$/.test(value||'') ? value : '/';

// Only run the additive migration once per DB binding per isolate, before OAuth writes.
// Do not cache in-flight D1 promises across Worker request contexts.
const ready = new WeakSet();
export async function ensureAccountTables(db, schema) {
  if (ready.has(db)) return;
  const required = ['rate_windows','oauth_states','accounts','sessions','plans','review_items'];
  const {results} = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN (?,?,?,?,?,?)")
    .bind(...required).all();
  if (results.length !== required.length) {
    await db.batch(schema.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  ready.add(db);
}
export async function identity(request,env,allowBuyer=false){
  if(!env.DB) return null;
  for(const [key,kind] of allowBuyer?[[sessionCookie,'session'],[buyerCookie,'buyer']]:[[sessionCookie,'session']]){
    const raw=readCookie(request,key); if(!raw||raw.length!==43) continue;
    const result=await env.DB.prepare('SELECT a.id, a.email FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.digest=? AND s.kind=? AND s.expires>?').bind(await digest(raw),kind,clock()).first();
    if(result) return {...result,kind};
  }
  return null;
}
export async function rate(request,env,scope,limit){
  if(!env.DB) return null;
  const now=clock(); const bucket=Math.floor(now/60);
  const key=await digest(scope+':'+(request.headers.get('CF-Connecting-IP')||'local'));
  const [ , change ] = await env.DB.batch([
    env.DB.prepare('DELETE FROM rate_windows WHERE expires<=?').bind(now),
    env.DB.prepare('INSERT INTO rate_windows(scope,key_hash,bucket,count,expires) VALUES(?,?,?,1,?) ON CONFLICT(scope,key_hash,bucket) DO UPDATE SET count=count+1 RETURNING count').bind(scope,key,bucket,(bucket+1)*60)
  ]);
  return change.results[0]?.count>limit ? json({error:'rate_limited'},429,{'Retry-After':String(60-now%60)}) : null;
}
async function revoke(request,env,key){const raw=readCookie(request,key); if(env.DB&&raw?.length===43) await env.DB.prepare('DELETE FROM sessions WHERE digest=?').bind(await digest(raw)).run();}
export async function account(request,env,plan,schema) {
  try {
    return await handleAccount(request,env,plan,schema);
  } catch {
    return new URL(request.url).pathname.startsWith('/api/auth/google/')
      ? failure('temporarily_unavailable') : error('account_unavailable',503);
  }
}
async function handleAccount(request,env,plan,schema){
  const url=new URL(request.url), path=url.pathname, method=request.method;
  if(method==='GET'&&path==='/api/auth/config') return json({sign_in_ready:active(env)});
  if(method==='GET'&&path==='/api/auth/me'){
    const user=await identity(request,env);
    if(!user) return json({user:null,sign_in_ready:active(env)});
    const {tier,remaining,reset_at,beta_until,limits,paid_until,cancel_at_period_end}=await plan(user.id,env);
    return json({user:{id:user.id,email:user.email},plan:tier,remaining,reset_at,beta_until,limits,paid_until,cancel_at_period_end,
      subscription:tier==='review'||tier==='review-year'});
  }
  if(method==='POST'&&path==='/api/auth/logout'){
    if(!sameOrigin(request) || request.headers.get("X-Requested-With")!=="fetch") return error('origin_denied',403);
    await ensureAccountTables(env.DB,schema);
    const limited=await rate(request,env,'logout',30); if(limited) return limited;
    await Promise.all([revoke(request,env,sessionCookie),revoke(request,env,buyerCookie)]);
    const response=json({ok:true}); for(const key of [sessionCookie,buyerCookie, 'shipsite_session_hint',oauthCookie]) response.headers.append('Set-Cookie',cookie(key,'',0)); return response;
  }
  if(path.startsWith('/api/auth/google/') && env.OAUTH_ORIGIN && url.origin!==env.OAUTH_ORIGIN)
    return error('invalid_sign_in_origin',400);
  const browser=(request.headers.get('Accept')||'').includes('text/html');
  if(method==='GET'&&path==='/api/auth/google/start'){
    if(!active(env)) return browser?failure('google_auth_not_configured'):error('google_auth_not_configured',409);
    await ensureAccountTables(env.DB,schema);
    const limited=await rate(request,env,'google_start',10); if(limited) return limited;
    const state=token(), verifier=token(), browserToken=token();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM oauth_states WHERE expires<=?').bind(clock()),
      env.DB.prepare('INSERT INTO oauth_states(digest,browser_digest,verifier,next,expires) VALUES(?,?,?,?,?)').bind(await digest(state),await digest(browserToken),verifier,safeNext(url.searchParams.get('next') ?? url.searchParams.get('returnTo')),clock()+600)
    ]);
    const query=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:url.origin+'/api/auth/google/callback',response_type:'code',scope:'openid email',state,code_challenge:await digest(verifier),code_challenge_method:'S256'});
    return redirect('https://accounts.google.com/o/oauth2/v2/auth?'+query,[cookie(oauthCookie,browserToken,600)]);
  }
  if(method==='GET'&&path==='/api/auth/google/callback'){
    if(!active(env)) return failure('google_auth_not_configured');
    const state=url.searchParams.get('state'), browserToken=readCookie(request,oauthCookie);
    if(state?.length!==43||browserToken?.length!==43) return failure('invalid_state');
    const limited=await rate(request,env,'google_callback',30); if(limited) return browser?failure('rate_limited'):limited;
    const saved=await env.DB.prepare('DELETE FROM oauth_states WHERE digest=? AND browser_digest=? AND expires>? RETURNING verifier,next').bind(await digest(state),await digest(browserToken),clock()).first();
    if(!saved) return failure('invalid_state');
    const code=url.searchParams.get('code'); if(!code||url.searchParams.has('error')) return failure('cancelled');
    try{
      const exchange=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:url.origin+'/api/auth/google/callback',grant_type:'authorization_code',code_verifier:saved.verifier})});
      if(!exchange.ok) return failure('exchange_failed');
      const {access_token}=await exchange.json(); if(typeof access_token!=='string') return failure('exchange_failed');
      const userinfo=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+access_token}}); if(!userinfo.ok) return failure('exchange_failed');
      const user=await userinfo.json(); if(user.email_verified!==true||typeof user.email!=='string'||typeof user.sub!=='string') return failure('exchange_failed');
      const row=await env.DB.prepare('INSERT INTO accounts(id,google_sub,email) VALUES(?,?,?) ON CONFLICT(google_sub) DO UPDATE SET email=excluded.email RETURNING id').bind(crypto.randomUUID(),user.sub,user.email).first();
      const raw=token(), expiry=3600*24*30;
      await Promise.all([revoke(request,env,sessionCookie),revoke(request,env,buyerCookie)]);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM sessions WHERE expires<=?').bind(clock()),
        env.DB.prepare("INSERT INTO sessions(digest,account_id,kind,expires) VALUES(?,?,'session',?)").bind(await digest(raw),row.id,clock()+expiry)
      ]);
      return redirect(safeNext(saved.next),[cookie(sessionCookie,raw,expiry),cookie(buyerCookie,'',0),cookie(oauthCookie,'',0)]);
    }catch{return failure('exchange_failed');}
  }
  return error('not_found',404);
}
