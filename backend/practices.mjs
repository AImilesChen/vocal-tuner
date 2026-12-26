import {normalizeScore,validReport} from './scores.mjs';
import {digest,error,identity,json,rate} from './account.mjs';
import {plan} from './billing.mjs';

const ready=new WeakSet();
const fields='id,name,created,seconds,preview';
const maxBytes=1024*1024;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const title=s=>typeof s==='string' && s.length<=80 && !/[\u0000-\u001f\u007f]/.test(s) && s.trim();
const target=/^(nearest|(?:[A-G]|[ACDFG]♯)[2-5]|C6)$/;
async function prepare(db,schema){
  if(ready.has(db))return;
  if(!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='practice_sessions'").first()){
    await db.batch(schema.split(';').map(s=>s.trim()).filter(Boolean).map(q=>db.prepare(q)));
  }
  ready.add(db);
}

// Save only time (milliseconds) and pitch (hundredths of a MIDI note), never audio.
function traceOk(t){
  if(!t||typeof t.target!=='string'||!target.test(t.target)||!Array.isArray(t.points)||
      t.points.length<2||t.points.length>16000||t.points[0]?.[0]!==0)return false;
  let last=-1, voiced=0;
  for(const point of t.points){
    if(!Array.isArray(point)||point.length!==2)return false;
    const [ms,m]=point;
    if(!Number.isInteger(ms)||ms<last||ms>300000)return false;
    if(m!==null){
      if(!Number.isInteger(m)||m<3200||m>9200)return false;
      voiced++;
    }
    last=ms;
  }
  return last>0 && voiced>0;
}
function summary({points,target}){
  const skip=Math.ceil(points.length/90);
  return {target,points:points.filter((_,i)=>i%skip===0||i===points.length-1)};
}
function dto({preview,traces,...row}){
  const payload=JSON.parse(traces??preview);
  return Array.isArray(payload)?{...row,takes:payload}:{...row,takes:[],score:payload};
}
async function readBody(req){
  if(!req.body || Number(req.headers.get('Content-Length'))>maxBytes)return null;
  const reader=req.body.getReader(), decoder=new TextDecoder();
  let bytes=0, text='';
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    bytes+=value.byteLength;
    if(bytes>maxBytes){await reader.cancel();return null}
    text+=decoder.decode(value,{stream:true});
  }
  try{return JSON.parse(text+decoder.decode())}catch{return null}
}


// Only a usage receipt is stored. Re-downloading the same two takes within
// the same allowance window is free, even on retries or another device.
async function exportReceipt(env,owner,access,body){
  const db=env.DB;
  const pair=body?.pair, report=body?.report;
  const invalid=()=>error('invalid_comparison',400);
  if(typeof body?.zone!=='string'||!body.zone||body.zone.length>100)return invalid();
  let day;
  try{day=new Intl.DateTimeFormat('en-US',{timeZone:body.zone})}catch{return invalid()}
  if(report){
    if(!Array.isArray(report.ids)||!report.ids.length||report.ids.length>60||
       report.ids.some(id=>typeof id!=='string'||!uuid.test(id)))return invalid();
  }else if(!Array.isArray(pair)||pair.length!==2||
    pair.some(p=>typeof p?.id!=='string'||!uuid.test(p.id)||![0,1].includes(p.take)))return invalid();
  const ids=report?report.ids:pair.map(p=>p.id);
  if(new Set(ids).size!==ids.length)return invalid();
  const where='account_id=? AND id IN ('+ids.map(()=>'?').join(',')+')';
  const {results}=await db.prepare('SELECT id,created,preview FROM practice_sessions WHERE '+where)
    .bind(owner,...ids).all();
  if(results.length!==ids.length)return error('not_found',404);
  let key;
  if(report){
    if(!validReport(report,results,day))return invalid();
    key=[report.kind,...(report.kind==='progress'?[report.days,report.metric]:[]),...ids.slice().sort()];
  }else{
    const notes=pair.map(p=>JSON.parse(results.find(row=>row.id===p.id).preview)[p.take]?.target);
    if(!notes[0]||notes[0]==='nearest'||notes[0]!==notes[1]||day.format(results[0].created)===day.format(results[1].created))
      return invalid();
    key=pair.map(p=>p.id+':'+p.take).sort();
  }
  const start=access.window_start;
  const receipt='pdf_'+await digest(JSON.stringify([owner,start,...key]));
  // The monthly check and insertion are atomic. deleted=1 means no stored file.
  const [,found]=await db.batch([
    db.prepare(`INSERT OR IGNORE INTO review_items(account_id,id,kind,window_start,deleted)
      SELECT ?,?,'export',?,1 WHERE
      (SELECT COUNT(*) FROM review_items WHERE account_id=? AND kind='export' AND window_start=?) < ?
      AND (SELECT COUNT(*) FROM practice_sessions WHERE ${where})=?`)
      .bind(owner,receipt,start,owner,start,access.limits.reports_per_month,owner,...ids,ids.length),
    db.prepare(`SELECT id FROM review_items WHERE account_id=? AND id=? AND kind='export'`).bind(owner,receipt)
  ]);
  const {remaining}=await plan(owner,env);
  if(!found.results.length)return remaining.exports?error('not_found',404):error('export_limit',409);
  return json({remaining:remaining.exports});
}

export async function practices(req,env,schema){
  try{
    const {pathname,origin}=new URL(req.url);
    const key=pathname.slice('/api/practices'.length);
    const method=req.method, db=env.DB;
    const id=key.slice(1);
    const exporting=key==='/export';
    if(key && !exporting && !(key.startsWith('/')&&uuid.test(id)))return error('not_found',404);
    if(exporting?method!=='POST':!((key?['GET','PATCH','DELETE']:['GET','POST']).includes(method)))return error('method_not_allowed',405);
    if(method!=='GET' && (req.headers.get('Origin')!==origin || req.headers.get('X-Requested-With')!=='fetch'))
      return error('origin_denied',403);
    const user=await identity(req,env);
    if(!user)return error('sign_in_required',401);
    const owner=user.id;
    if(req.headers.get('X-Practice-Account')!==owner)return error('account_changed',409);
    const access=await plan(owner,env);
    if(access.tier==='free'&&method!=='DELETE')return error('pro_required',403);
    await prepare(db,schema);
    if(method==='GET'){
      if(id){
        const row=await db.prepare('SELECT '+fields+',traces FROM practice_sessions WHERE account_id=? AND id=?').bind(owner,id).first();
        return row?json(dto(row)):error('not_found',404);
      }
      // Bounded to 60 summaries by the storage quota. Never return full traces here.
      const {results}=await db.prepare('SELECT '+fields+' FROM practice_sessions WHERE account_id=? ORDER BY created DESC,id DESC LIMIT 60').bind(owner).all();
      return json({items:results.map(dto)});
    }
    const limited=await rate(req,env,'practice_write',90);
    if(limited)return limited;
    if(method==='DELETE'){
      const [removed]=await db.batch([
        db.prepare('DELETE FROM practice_sessions WHERE account_id=? AND id=? RETURNING id').bind(owner,id),
        db.prepare("UPDATE review_items SET deleted=1 WHERE account_id=? AND id=? AND kind='save'").bind(owner,id)
      ]);
      return removed.results.length?json({ok:true}):error('not_found',404);
    }
    if(!req.headers.get('content-type')?.startsWith('application/json'))return error('json_required',415);
    const body=await readBody(req);
    if(exporting)return await exportReceipt(env,owner,access,body);
    const name=title(body?.name);
    if(!name)return error('invalid_name',400);
    if(method==='PATCH'){
      const updated=await db.prepare('UPDATE practice_sessions SET name=? WHERE account_id=? AND id=? RETURNING id').bind(name,owner,id).first();
      return updated?json({name}):error('not_found',404);
    }
    if(typeof body.id!=='string'||!uuid.test(body.id))return error('invalid_practice',400);
    let seconds,preview,data;
    if(body.score!==undefined){
      const score=normalizeScore(body.score);
      if(!score||body.takes!==undefined||!Number.isFinite(body.seconds)||body.seconds<=0||body.seconds>3600)
        return error('invalid_score',400);
      seconds=body.seconds;
      preview=data=JSON.stringify(score);
    }else{
      if(!Array.isArray(body.takes)||body.takes.length!==2||!body.takes.every(traceOk))return error('invalid_practice',400);
      const takes=body.takes.map(({target,points})=>({target,points}));
      seconds=takes.reduce((n,t)=>n+t.points.at(-1)[0]/1000,0);
      preview=JSON.stringify(takes.map(summary));data=JSON.stringify(takes);
    }
    // D1 executes this batch as one transaction. Quota checks happen inside the insert.
    // Tombstones retain usage and block a lost response from resurrecting a deleted save.
    const [insert,,found]=await db.batch([
      db.prepare(`INSERT INTO practice_sessions(account_id,id,name,created,seconds,preview,traces)
        SELECT ?,?,?,?,?,?,?
        WHERE NOT EXISTS(SELECT 1 FROM review_items WHERE account_id=? AND id=?)
        AND (SELECT COUNT(*) FROM review_items WHERE account_id=? AND kind='save' AND window_start=?) < ?
        AND (SELECT COUNT(*) FROM review_items WHERE account_id=? AND kind='save' AND deleted=0) < ?
        ON CONFLICT(account_id,id) DO NOTHING RETURNING id`)
        .bind(owner,body.id,name,Date.now(),seconds,preview,data,
              owner,body.id,owner,access.window_start,access.limits.saved_comparisons_per_month,owner,access.limits.stored_traces/2),
      db.prepare(`INSERT OR IGNORE INTO review_items(account_id,id,kind,window_start)
        SELECT account_id,id,'save',? FROM practice_sessions WHERE account_id=? AND id=?`).bind(access.window_start,owner,body.id),
      db.prepare('SELECT id FROM practice_sessions WHERE account_id=? AND id=?').bind(owner,body.id)
    ]);
    if(found.results.length)return json({id:body.id},insert.results.length?201:200);
    const updated=await plan(owner,env);
    return error(!updated.remaining.trace_slots?'storage_full':!updated.remaining.saves?'monthly_limit':'deleted',409);
  }catch{return error('practice_unavailable',503)}
}
