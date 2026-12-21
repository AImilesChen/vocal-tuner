const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const inbox='support@vocaltuner.net';
const topics={
  practice:'Practice and technical help',billing:'Billing',privacy:'Privacy',
  delete:'Account or data deletion',withdrawal:'Contract withdrawal'
};
const enabled=env=>env.SHIPSITE_ENVIRONMENT==='production' && !!env.SUPPORT_EMAIL;
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
export async function contact(req,env){
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 if(req.headers.get('origin')!==new URL(req.url).origin)return json({error:'origin_denied'},403);
 if(!req.body || !req.headers.get('content-type')?.includes('application/json'))return json({error:'invalid_request'},400);
 const reader=req.body.getReader(),decoder=new TextDecoder();let size=0,text='';while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32000){await reader.cancel();return json({error:'invalid_request'},413)}text+=decoder.decode(value,{stream:true})}let data;try{data=JSON.parse(text+decoder.decode())}catch{return json({error:'invalid_request'},400)}
 const email=typeof data?.email==='string'?data.email.trim():'',message=typeof data?.message==='string'?data.message.trim():'';if(!/^[^\s@,;<>:"\\()\[\]\x00-\x1f\x7f]+@(?:[a-z0-9-]+\.)+[a-z0-9-]+$/i.test(email)||email.length>254||!message||message.length>4000||(data.request_id&&!uuid.test(data.request_id)))return json({error:'invalid_request'},400);
 const topic=data.topic??'practice',name=typeof data.name==='string'?data.name.trim():'';
 if(typeof topic!=='string'||!Object.hasOwn(topics,topic)||name.length>120||
   /[\r\n]/.test(name)||(topic==='withdrawal'&&!name))return json({error:'invalid_request'},400);
 const db=env.DB;
 const receipt=async()=>{
   if(!data.request_id)return null;
   const entry=await db.prepare(`SELECT m.id,m.created_at AS received FROM contact_requests r
     JOIN shipsite_contact_messages m ON m.id=r.message_id WHERE r.request_id=?`).bind(data.request_id).first();
   return entry?json({ok:true,...entry}):null;
 };
 try{
   await prepare(db);
   const saved=await receipt();
   if(saved)return saved;
   const bucket=Math.floor(Date.now()/3600000);
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(bucket+':'+(req.headers.get('cf-connecting-ip')||'local')));
   const key=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
   await db.prepare('DELETE FROM contact_throttle WHERE bucket < ?').bind(bucket).run();
   const limit=await db.prepare('INSERT INTO contact_throttle VALUES (?,?,1) ON CONFLICT(client) DO UPDATE SET count=count+1 WHERE count<5 RETURNING count').bind(key,bucket).first();
   if(!limit)return json({error:'rate_limited'},429);
   const id='msg_'+crypto.randomUUID().replaceAll('-','').slice(0,16),received=new Date().toISOString();
   const stmts=[db.prepare('INSERT INTO shipsite_contact_messages (id,path,payload,created_at) VALUES (?,?,?,?)')
     .bind(id,'/contact/',JSON.stringify({name,email,topic,message}),received)];
   if(data.request_id)stmts.push(db.prepare('INSERT INTO contact_requests VALUES (?,?)').bind(data.request_id,id));
   if(enabled(env))stmts.push(db.prepare('INSERT INTO support_outbox (message_id) VALUES (?)').bind(id));
   await db.batch(stmts);
   // The receipt confirms storage. A mail outage must not lose a support request.
   if(enabled(env)){
     const accepted=await deliver(env,id).catch(()=>false);
     return json({ok:true,id,received,notification:accepted?'accepted':'queued'});
   }
   return json({ok:true,id,received});
 }catch{
   return await receipt().catch(()=>null)??json({error:'store_unavailable'},503);
 }
}

const ready=new WeakSet();
const schema=`CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contact_requests (request_id TEXT PRIMARY KEY, message_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contact_throttle (client TEXT PRIMARY KEY, bucket INTEGER NOT NULL, count INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS support_outbox (
  message_id TEXT PRIMARY KEY REFERENCES shipsite_contact_messages(id) ON DELETE CASCADE,
  attempts INTEGER NOT NULL DEFAULT 0, next_try INTEGER NOT NULL DEFAULT 0,
  accepted_at INTEGER, provider_id TEXT, failure TEXT
);
CREATE INDEX IF NOT EXISTS support_due ON support_outbox(next_try) WHERE accepted_at IS NULL;`;

async function prepare(db){
  if(ready.has(db))return;
  await db.batch(schema.split(';').map(x=>x.trim()).filter(Boolean).map(s=>db.prepare(s)));
  ready.add(db);
}

const maxAttempts=6;
async function deliver(env,id){
  const db=env.DB,now=Date.now();
  // Claim before sending. A simultaneous retry or scheduled job cannot send this ticket twice.
  const claim=await db.prepare(`UPDATE support_outbox SET attempts=attempts+1,next_try=?
    WHERE message_id=? AND accepted_at IS NULL AND attempts<? AND next_try<=? RETURNING attempts`)
    .bind(now+300000,id,maxAttempts,now).first();
  if(!claim)return false;
  const row=await db.prepare('SELECT payload,created_at FROM shipsite_contact_messages WHERE id=?').bind(id).first();
  if(!row)return false;
  const {topic,name,email,message}=JSON.parse(row.payload);
  let result;
  try{
    result=await env.SUPPORT_EMAIL.send({
      from:{email:inbox,name:'Vocal Tuner Support'},to:inbox,replyTo:email,
      subject:'[Vocal Tuner] '+topics[topic]+' · '+id,
      text:['Vocal Tuner · Contact form',topics[topic],id,row.created_at,'',
        'Reply address (unverified): '+email,name?'Name: '+name:'',
        '----- Visitor message -----',message,'----- End of message -----','',
        'Verify account ownership before changing any account or subscription.'].join('\n')
    });
    if(!result?.messageId)throw Error('unconfirmed');
  }catch(err){
    const failure=/^E_[A-Z_]{1,64}$/.test(err?.code)?err.code:'UNCONFIRMED';
    const delay=[10,30,90,240,720,1440][claim.attempts-1]*60000;
    await db.prepare('UPDATE support_outbox SET failure=?, next_try=? WHERE message_id=? AND attempts=?')
      .bind(failure,now+delay,id,claim.attempts).run();
    console.warn('support-email',id,claim.attempts,failure);
    return false;
  }
  await db.prepare('UPDATE support_outbox SET provider_id=?,accepted_at=?,failure=NULL WHERE message_id=?')
    .bind(result.messageId,Date.now(),id).run();
  console.log('support-email',id,'accepted');
  return true;
}

export async function retrySupportMail(env){
  if(!enabled(env))return;
  await prepare(env.DB);
  const {results}=await env.DB.prepare(`SELECT message_id FROM support_outbox
    WHERE accepted_at IS NULL AND attempts<? AND next_try<=? ORDER BY next_try LIMIT 10`)
    .bind(maxAttempts,Date.now()).all();
  for(const row of results)await deliver(env,row.message_id);
}
