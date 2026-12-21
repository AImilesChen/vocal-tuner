import { error, identity, json, redirect, sameOrigin } from './account.mjs';

const free = {live_uses:null,traces_per_comparison:2,saved_comparisons_per_month:0,stored_traces:0,reports_per_month:0,stored_reports:0};
const review = {...free,saved_comparisons_per_month:30,stored_traces:120,reports_per_month:10,stored_reports:10};
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const tiers = new Set(['review','review-year']);

function monthFrom(anchor, offset) {
  const d = new Date(anchor * 1000);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth()+offset);
  const end = new Date(d);
  end.setUTCMonth(end.getUTCMonth()+1,0);
  d.setUTCDate(Math.min(day,end.getUTCDate()));
  return d.getTime()/1000;
}

// PRO_BETA_GRANTS is an optional Worker secret, keyed by verified account ID.
function betaFor(id, env, now) {
  if (!id || !env.PRO_BETA_GRANTS) return null;
  try {
    const grants = JSON.parse(env.PRO_BETA_GRANTS);
    if (!Object.hasOwn(grants,id)) return null;
    const {start,end} = grants[id];
    if (Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
        start > 0 && start <= now && now < end && end - start <= 90*86400) {
      return {tier:'pro-beta',anchor:start,paid_until:end};
    }
  } catch { /* No access from malformed configuration. */ }
  return null;
}

export async function plan(id,env) {
  const now = Math.floor(Date.now()/1000);
  const paid = id && env.DB ? await env.DB.prepare('SELECT tier,anchor,paid_until FROM plans WHERE account_id=? AND paid_until>? AND status IN (\'active\',\'trialing\',\'canceled\')').bind(id,now).first() : null;
  const row = paid && tiers.has(paid.tier) ? paid : betaFor(id,env,now);
  if (!row) return {tier:'free',limits:free,remaining:{saves:0,exports:0,trace_slots:0,report_slots:0},reset_at:null};
  const date = new Date(now*1000), anchor = new Date(row.anchor*1000);
  let offset = Math.max(0,(date.getUTCFullYear()-anchor.getUTCFullYear())*12+date.getUTCMonth()-anchor.getUTCMonth());
  if (offset && monthFrom(row.anchor,offset)>now) offset--;
  const windowStart = monthFrom(row.anchor,offset);
  const result = await env.DB.prepare(`SELECT COUNT(CASE WHEN kind='save' AND window_start=? THEN 1 END) AS saves,
    COUNT(CASE WHEN kind='export' AND window_start=? THEN 1 END) AS exports,
    COUNT(CASE WHEN kind='save' AND deleted=0 THEN 1 END) AS groups_kept,
    COUNT(CASE WHEN kind='export' AND deleted=0 THEN 1 END) AS reports_kept
    FROM review_items WHERE account_id=?`).bind(windowStart,windowStart,id).first();
  return {tier:row.tier,beta_until:row.tier==='pro-beta'?row.paid_until:undefined,limits:review,remaining:{saves:Math.max(0,30-result.saves),exports:Math.max(0,10-result.exports),trace_slots:Math.max(0,120-result.groups_kept*2),report_slots:Math.max(0,10-result.reports_kept)},reset_at:Math.min(row.paid_until,monthFrom(row.anchor,offset+1))};
}

// Free-first launch: do not initiate new orders. Existing accounts retain their
// recorded access through the end of their paid period.
export async function billing(request,env) {
  const url=new URL(request.url), method=request.method;
  const html=(request.headers.get('Accept')||'').includes('text/html');
  const user=()=>identity(request,env,true);
  const unavailable=()=>html?redirect('/pricing/'):error('payment_not_connected',503);
  if(method==='GET' && url.pathname==='/api/pay/status') return json({keysBound:false,mode:env.SHIPSITE_ENVIRONMENT==='preview'?'test':'live',project:env.SHIPSITE_PROJECT_ID||null,products:[]});
  if(method==='GET' && url.pathname==='/api/pay/plan') return json(await plan((await user())?.id,env));
  if(method==='GET' && url.pathname==='/api/pay/checkout') {
    if(!tiers.has(url.searchParams.get('tier')||url.searchParams.get('plan'))) return error('invalid_tier',400);
    return unavailable();
  }
  if(method==='GET' && url.pathname==='/api/pay/return') return redirect('/?checkout=unverified');
  if(method==='GET' && url.pathname==='/api/pay/portal') return unavailable();
  if(method==='POST' && url.pathname==='/api/pay/webhook') return request.headers.has('Stripe-Signature')?unavailable():error('invalid_signature',400);
  if(method==='POST' && url.pathname==='/api/review/access') {
    if(!sameOrigin(request)) return error('origin_denied',403);
    const owner=await identity(request,env);
    if(!owner) return error('sign_in_required',401);
    let body;
    try { body=await request.json(); } catch { return error('invalid_request',400); }
    if(typeof body?.id!=='string'||!uuid.test(body.id)||!['open','delete','save','export'].includes(body.action)) return error('invalid_request',400);
    if(body.action==='delete') {
      const result=await env.DB.prepare('UPDATE review_items SET deleted=1 WHERE account_id=? AND id=?').bind(owner.id,body.id).run();
      return result.meta.changes ? json({ok:true}) : error('not_owned',404);
    }
    if((await plan(owner.id,env)).tier==='free') return error('review_required',403);
    if(body.action==='open') {
      const item=await env.DB.prepare('SELECT id FROM review_items WHERE account_id=? AND id=? AND deleted=0').bind(owner.id,body.id).first();
      return item ? json({ok:true}) : error('not_owned',404);
    }
    return error('review_not_available',503);
  }
  return null;
}
