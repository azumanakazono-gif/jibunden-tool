/*
 * Staged owner-pull transport. No public Apps Script deployment is used.
 * The Google owner's time-triggered script calls the backend; the bound project
 * keeps the same ScriptLock as the existing legacy deployment.
 */
import {projectCalculationRecord} from '../privacy-staging/proposal-calculation.mjs';
import {timingSafeEqual} from 'node:crypto';
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function configuredToken(env){
  return env.VERCEL_ENV==='production'&&env.JIBUNDEN_LEDGER_TRANSPORT==='owner-pull'&&
    /^[a-z0-9_-]{43,128}$/i.test(env.JIBUNDEN_LEDGER_WORKER_TOKEN||'')?env.JIBUNDEN_LEDGER_WORKER_TOKEN:null;
}
const matches=(secret,value)=>{
 const m=typeof value==='string'?/^Bearer ([a-z0-9_-]{43,128})$/i.exec(value):null;
 return !!m&&m[1].length===secret.length&&timingSafeEqual(Buffer.from(m[1]),Buffer.from(secret));
};
export function sanitizeIndexResult(value){
 if(value?.ok!==true||!Array.isArray(value.rows)||value.rows.length>5000)return {ok:false};
 const validCategories=new Set(['pv','pv_battery','solar_only','battery','repower']);
 return {ok:true,rows:value.rows.flatMap(row=>typeof row?.id==='string'&&/^[1-9][0-9]{0,15}$/.test(row.id)&&Number.isSafeInteger(Number(row.id))?
  [{id:row.id,category:validCategories.has(row.category)?row.category:null,
    updatedAt:typeof row.updatedAt==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(row.updatedAt)?row.updatedAt:null}]:[])};
}
function sanitizeTrialResult(result,env){
 if(!env.JIBUNDEN_OWNER_PROPOSAL_TRIAL||env.JIBUNDEN_OWNER_PROPOSAL_TRIAL!=='enforce')return sanitizeIndexResult(result);
 if(result?.ok!==true)return {ok:false,...(result?.error==='conflict'?{error:'conflict'}:{})};
 if(Array.isArray(result.rows))return sanitizeIndexResult(result);
 if(typeof result.id!=='string'||!/^991[0-9]{12}$/.test(result.id)||!/^[0-9a-f]{64}$/.test(result.revision||''))return {ok:false};
 if(result.json_data===undefined)return {ok:true,id:result.id,revision:result.revision};
 try{
  const calculation=projectCalculationRecord(JSON.parse(result.json_data),result.id);
  if(calculation)return {ok:true,id:result.id,revision:result.revision,json_data:JSON.stringify(calculation)};
 }catch{}
 return {ok:false};
}
export function makePrivateLedgerWorker({env=process.env,pool}={}){
 return async(req,res)=>{
  const reply=(status,body)=>{res.setHeader('Cache-Control','private, no-store');return res.status(status).json(body);};
  const token=configuredToken(env);
  if(!token||!matches(token,req.headers?.authorization))return reply(404,{ok:false});
  if(req.method!=='POST')return reply(405,{ok:false});
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers?.['content-type']||''))return reply(415,{ok:false});
  let body;try{body=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{return reply(400,{ok:false});}
  if(!body||typeof body!=='object'||Array.isArray(body))return reply(400,{ok:false});
  try{
   if(body.operation==='claim'&&Object.keys(body).length===1){
    const db=await pool();
    if(env.JIBUNDEN_OWNER_INDEX_TRIAL==='enforce')await db.query('SELECT jibunden_hearing.clean_ledger_transport_jobs()');
    const r=await db.query('SELECT * FROM jibunden_hearing.claim_ledger_transport_job()');
    return reply(200,{ok:true,job:r.rows[0]||null});
   }
   if(body.operation==='complete'&&Object.keys(body).length===4&&uuid.test(body.id||'')&&uuid.test(body.lease||'')&&
      body.result&&typeof body.result==='object'&&!Array.isArray(body.result)&&JSON.stringify(body.result).length<=100000){
    const db=await pool();const r=await db.query('SELECT jibunden_hearing.complete_ledger_transport_job($1::uuid,$2::uuid,$3::jsonb) AS completed',
     [body.id,body.lease,JSON.stringify(env.JIBUNDEN_OWNER_INDEX_TRIAL==='enforce'?sanitizeTrialResult(body.result,env):body.result)]);
    return r.rows[0]?.completed===true?reply(200,{ok:true}):reply(409,{ok:false});
   }
   return reply(400,{ok:false});
  }catch{return reply(503,{ok:false});}
 };
}
