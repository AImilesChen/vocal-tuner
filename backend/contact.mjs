import {createMailJob} from './mail-jobs.mjs';

const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const inbox='support@vocaltuner.net';
const topics={
  practice:'Practice and technical help',billing:'Billing',privacy:'Privacy',
  delete:'Account or data deletion',withdrawal:'Contract withdrawal'
};
const enabled=env=>env.SHIPSITE_ENVIRONMENT==='production' && !!env.SUPPORT_EMAIL;
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const supportQueue='support_outbox',withdrawalQueue='withdrawal_outbox';
const hash=async value=>{
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
};
export async function contact(req,env){
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 if(req.headers.get('origin')!==new URL(req.url).origin)return json({error:'origin_denied'},403);
 if(!req.body || !req.headers.get('content-type')?.includes('application/json'))return json({error:'invalid_request'},400);
 const reader=req.body.getReader(),decoder=new TextDecoder();let size=0,text='';while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32000){await reader.cancel();return json({error:'invalid_request'},413)}text+=decoder.decode(value,{stream:true})}let data;try{data=JSON.parse(text+decoder.decode())}catch{return json({error:'invalid_request'},400)}
 const email=typeof data?.email==='string'?data.email.trim():'',message=typeof data?.message==='string'?data.message.trim():'';if(!/^[^\s@,;<>:"\\()\[\]\x00-\x1f\x7f]+@(?:[a-z0-9-]+\.)+[a-z0-9-]+$/i.test(email)||email.length>254||!message||message.length>4000||(data.request_id&&!uuid.test(data.request_id)))return json({error:'invalid_request'},400);
 const topic=data.topic??'practice',name=typeof data.name==='string'?data.name.trim():'';
 if(typeof topic!=='string'||!Object.hasOwn(topics,topic)||name.length>120||
   /[\r\n]/.test(name)||(topic==='withdrawal'&&!name))return json({error:'invalid_request'},400);
 const db=env.DB,payload=JSON.stringify({name,email,topic,message});
 const receipt=async(retry=false)=>{
   if(!data.request_id)return null;
   const entry=await db.prepare(`SELECT m.id,m.created_at AS received,m.payload
     FROM contact_requests r JOIN shipsite_contact_messages m ON m.id=r.message_id
     WHERE r.request_id=?`).bind(data.request_id).first();
   if(!entry)return null;
   if(entry.payload!==payload)return json({error:'receipt_not_found'},404);
   const resend=retry&&topic==='withdrawal'&&enabled(env);
   if(resend)await retryWithdrawalMail(env,entry.id);
   const status=topic==='withdrawal'?await withdrawalStatus(env,entry.id):null;
   return json({ok:true,id:entry.id,received:entry.received,...status});
 };
 try{
   await prepare(db);
   const saved=await receipt(data.retry_acknowledgement===true);
   if(saved)return saved;
   if(data.retry_acknowledgement===true)return json({error:'receipt_not_found'},404);
   const bucket=Math.floor(Date.now()/3600000);
   const key=await hash(bucket+':'+(req.headers.get('cf-connecting-ip')||'local'));
   await db.prepare('DELETE FROM contact_throttle WHERE bucket < ?').bind(bucket).run();
   const limit=await db.prepare('INSERT INTO contact_throttle VALUES (?,?,1) ON CONFLICT(client) DO UPDATE SET count=count+1 WHERE count<5 RETURNING count').bind(key,bucket).first();
   if(!limit)return json({error:'rate_limited'},429);
   const id='msg_'+crypto.randomUUID().replaceAll('-','').slice(0,16),received=new Date().toISOString();
   const stmts=[db.prepare('INSERT INTO shipsite_contact_messages (id,path,payload,created_at) VALUES (?,?,?,?)')
     .bind(id,'/contact/',payload,received)];
   if(data.request_id)stmts.push(db.prepare('INSERT INTO contact_requests VALUES (?,?)').bind(data.request_id,id));
   if(enabled(env)){
     stmts.push(db.prepare('INSERT INTO support_outbox (message_id) VALUES (?)').bind(id));
     if(topic==='withdrawal'){
       // Limit third-party acknowledgement traffic without rejecting the withdrawal itself.
       const recipientDay=await hash('withdrawal:'+received.slice(0,10)+':'+email.toLowerCase());
       stmts.push(db.prepare(`INSERT INTO withdrawal_outbox (message_id,recipient_day)
         SELECT ?,? WHERE (SELECT count(*) FROM withdrawal_outbox WHERE recipient_day=?)<3`)
         .bind(id,recipientDay,recipientDay));
     }
   }
   await db.batch(stmts);
   // The receipt confirms storage. A mail outage must not lose a support request.
   if(enabled(env)){
     const [accepted]=await Promise.all([
       deliver(env,id,supportQueue).catch(()=>false),
       topic==='withdrawal'?retryWithdrawalMail(env,id):false
     ]);
     const status=topic==='withdrawal'?await withdrawalStatus(env,id):null;
     return json({ok:true,id,received,notification:accepted?'accepted':'queued',...status});
   }
   return json({ok:true,id,received,...(topic==='withdrawal'&&{acknowledgement:'unavailable'})});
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
CREATE INDEX IF NOT EXISTS support_due ON support_outbox(next_try) WHERE accepted_at IS NULL;
CREATE TABLE IF NOT EXISTS withdrawal_outbox (
  message_id TEXT PRIMARY KEY REFERENCES shipsite_contact_messages(id) ON DELETE CASCADE,
  recipient_day TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_try INTEGER NOT NULL DEFAULT 0,
  accepted_at INTEGER, provider_id TEXT, failure TEXT
);
CREATE INDEX IF NOT EXISTS withdrawal_due ON withdrawal_outbox(next_try) WHERE accepted_at IS NULL;
CREATE INDEX IF NOT EXISTS withdrawal_recipient ON withdrawal_outbox(recipient_day);`;

async function prepare(db){
  if(ready.has(db))return;
  await db.batch(schema.split(';').map(x=>x.trim()).filter(Boolean).map(s=>db.prepare(s)));
  ready.add(db);
}

const maxAttempts=6;
async function deliver(env,id,queue){
  const db=env.DB,now=Date.now();
  // Claim before sending. Concurrent form submissions must not send this ticket twice.
  const claim=await db.prepare(`UPDATE ${queue} SET attempts=attempts+1,next_try=?
    WHERE message_id=? AND accepted_at IS NULL AND attempts<? AND next_try<=? RETURNING attempts`)
    .bind(now+300000,id,maxAttempts,now).first();
  if(!claim)return false;
  const row=await db.prepare('SELECT payload,created_at FROM shipsite_contact_messages WHERE id=?').bind(id).first();
  if(!row)return false;
  const {topic,name,email,message}=JSON.parse(row.payload);
  let result;
  try{
    const from={email:inbox,name:'Vocal Tuner Support'};
    const confirmation={
      from,to:email,replyTo:inbox,subject:'Vocal Tuner withdrawal request received',
      text:['Vocal Tuner received a request to withdraw from a Pro subscription.',
        'Reference: '+id,'Received: '+row.created_at+' (UTC)',
        'We will review the request and follow up. This email confirms receipt. Any refund or change to your subscription will be confirmed separately.',
        'If you did not submit this request or need help, reply to '+inbox+'.'].join('\n\n')
    };
    result=await env.SUPPORT_EMAIL.send(queue===withdrawalQueue?confirmation:{
      from,to:inbox,replyTo:email,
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
    await db.prepare(`UPDATE ${queue} SET failure=?, next_try=? WHERE message_id=? AND attempts=?`)
      .bind(failure,now+delay,id,claim.attempts).run();
    console.warn('support-email',id,claim.attempts,failure);
    return false;
  }
  await db.prepare(`UPDATE ${queue} SET provider_id=?,accepted_at=?,failure=NULL WHERE message_id=?`)
    .bind(result.messageId,Date.now(),id).run();
  console.log('support-email',id,'accepted');
  return true;
}

export async function getWithdrawalMailState(db,id){
  const row=await db.prepare('SELECT accepted_at,attempts,next_try FROM withdrawal_outbox WHERE message_id=?').bind(id).first();
  if(row?.accepted_at)return {acknowledgement:'sent'};
  if(!row||row.attempts>=maxAttempts)return {acknowledgement:'unavailable'};
  return {acknowledgement:'pending',nextTry:row.next_try};
}

export async function retryWithdrawalMail(env,id){
  if(enabled(env))await deliver(env,id,withdrawalQueue);
}

async function withdrawalStatus(env,id){
  const status=await getWithdrawalMailState(env.DB,id);
  if(status.acknowledgement!=='pending')return status;
  if(env.MAIL_WORKFLOW){
    try{
      await createMailJob(env.MAIL_WORKFLOW,'receipt-'+id,{kind:'withdrawal-receipt',messageId:id});
    }catch{
      // The submission is already durable. The original request can still retry the email.
      console.warn('withdrawal-receipt job unavailable',id);
    }
  }
  return {acknowledgement:'pending',retryAfter:Math.max(0,Math.ceil((status.nextTry-Date.now())/1000))};
}

export async function retrySupportMail(env){
  if(!enabled(env))return;
  await prepare(env.DB);
  for(const queue of [supportQueue,withdrawalQueue]){
    const {results}=await env.DB.prepare(`SELECT message_id FROM ${queue}
      WHERE accepted_at IS NULL AND attempts<? AND next_try<=? ORDER BY next_try LIMIT 5`)
      .bind(maxAttempts,Date.now()).all();
    for(const row of results)await deliver(env,row.message_id,queue);
  }
}
