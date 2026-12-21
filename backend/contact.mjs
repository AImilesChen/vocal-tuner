const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
export async function contact(req,env){
 if(req.method!=='POST')return json({error:'method_not_allowed'},405);
 if(req.headers.get('origin')!==new URL(req.url).origin)return json({error:'origin_denied'},403);
 if(!req.body || !req.headers.get('content-type')?.includes('application/json'))return json({error:'invalid_request'},400);
 const reader=req.body.getReader(),decoder=new TextDecoder();let size=0,text='';while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32000){await reader.cancel();return json({error:'invalid_request'},413)}text+=decoder.decode(value,{stream:true})}let data;try{data=JSON.parse(text+decoder.decode())}catch{return json({error:'invalid_request'},400)}
 const email=typeof data?.email==='string'?data.email.trim():'',message=typeof data?.message==='string'?data.message.trim():'';if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!message||message.length>4000||(data.request_id&&!uuid.test(data.request_id)))return json({error:'invalid_request'},400);
 const topic=data.topic??'practice',name=typeof data.name==='string'?data.name.trim():'';
 if(!['practice','billing','privacy','delete','withdrawal'].includes(topic)||name.length>120||
   /[\r\n]/.test(name)||(topic==='withdrawal'&&!name))return json({error:'invalid_request'},400);
 const db=env.DB;
 const receipt=async()=>{
   if(!data.request_id)return null;
   const entry=await db.prepare(`SELECT m.id,m.created_at AS received FROM contact_requests r
     JOIN shipsite_contact_messages m ON m.id=r.message_id WHERE r.request_id=?`).bind(data.request_id).first();
   return entry?json({ok:true,...entry}):null;
 };
 try{
   if(!ready.has(db)){
     await db.batch(schema.split(';').map(x=>x.trim()).filter(Boolean).map(s=>db.prepare(s)));
     ready.add(db);
   }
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
   await db.batch(stmts);
   return json({ok:true,id,received});
 }catch{
   return await receipt().catch(()=>null)??json({error:'store_unavailable'},503);
 }
}

const ready=new WeakSet();
const schema=`CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contact_requests (request_id TEXT PRIMARY KEY, message_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contact_throttle (client TEXT PRIMARY KEY, bucket INTEGER NOT NULL, count INTEGER NOT NULL);`;
