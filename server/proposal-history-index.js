import {ownerIndexEnabled,readOwnerIndex} from '../owner-bridge-staging/owner-index.mjs';
import {bridgeAdmission} from './bridge-admission.js';
import {createHmac} from 'node:crypto';
import {hearingDatabaseEnabled,trustedRequest} from '../prototypes/appliance-interview/db/config.mjs';
import {readCookieHeader,readSession} from '../prototypes/appliance-interview/db/staff-session.mjs';
import {getInterviewPool} from '../prototypes/appliance-interview/db/pool.mjs';

const CATEGORIES=new Map([['pv','太陽光'],['pv_battery','太陽光＋蓄電池'],['solar_only','太陽光'],['battery','蓄電池'],['repower','リパワリング']]);
export function projectIndex(rows,visible){
 const ids=new Set();
 return rows.flatMap(row=>{
  const id=typeof row?.id==='string'?row.id:'';
  if(!/^[1-9][0-9]{0,15}$/.test(id)||!Number.isSafeInteger(Number(id))||ids.has(id)||!visible.has(id))return [];
  ids.add(id);
  const category=CATEGORIES.has(row.category)?row.category:null;
  const updatedAt=typeof row.updatedAt==='string'&&/^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/.test(row.updatedAt)?row.updatedAt:null;
  return [{id,label:(CATEGORIES.get(category)??'提案')+' '+id.slice(-6),category,updatedAt}];
 });
}
export function makeIndexHandler({env=process.env,pool=getInterviewPool,fetcher=fetch,now=Date.now}={}){
 return async (req,res)=>{
  const reply=(status,data={})=>{
   res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
   return res.status(status).json(data);
  };
  if(!hearingDatabaseEnabled(env)||env.JIBUNDEN_PROPOSAL_HISTORY_INDEX!=='enforce')return reply(404);
  if(req.method!=='GET')return reply(405);
  if(!trustedRequest(req,env)||req.headers['sec-fetch-site']==='cross-site')return reply(403);
  const sub=readSession(readCookieHeader(req.headers.cookie),env.JIBUNDEN_HEARING_SESSION_SECRET);
  if(!sub)return reply(401);
  try{
   const secret=env.JIBUNDEN_HEARING_LOG_SECRET;
   if(typeof secret!=='string'||secret.length<32)return reply(503);
   const db=await pool();
   const gate=await db.query("SELECT 1 FROM public.staff_registry WHERE google_sub=$1 AND status='approved'",[sub]);
   if(gate.rowCount!==1)return reply(403);
   const time=String(now());
   const signature=createHmac('sha256',secret).update('jibunden-proposal-index-v1\n'+time).digest('hex');
   const payload={action:'verifiedProposalIndex',time,signature,bridgeProof:bridgeAdmission(secret,'verifiedProposalIndex',time)};
   let data;
   if(ownerIndexEnabled(env)){
    const result=await readOwnerIndex({db,sub,job:req.query?.job,payload});
    if(result.status!==200)return reply(result.status,result.status===202?{pending:true,job:result.job}:{});
    data=result.data;
   }else{
    if(env.JIBUNDEN_LEDGER_TRANSPORT==='owner-pull'||req.query?.job!==undefined)return reply(404);
    const endpoint=new URL(env.JIBUNDEN_HEARING_PROPOSAL_SHEET_URL);
    if(endpoint.origin!=='https://script.google.com'||endpoint.search||endpoint.hash||endpoint.username||endpoint.password||
       !/^\/macros\/s\/[\w-]+\/exec$/.test(endpoint.pathname))return reply(503);
    const r=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload),redirect:'follow',signal:AbortSignal.timeout(12000)});
    if(!r.ok)return reply(502);
    data=await r.json();
   }
   if(data?.ok!==true||!Array.isArray(data.rows)||data.rows.length>5000)return reply(502);
   const result=await db.query(`SELECT p.proposal_id::text AS id
    FROM jibunden_hearing.proposals p WHERE jibunden_customer.can_read_proposal(p.proposal_id,$1::varchar)`,[sub]);
   return reply(200,{rows:projectIndex(data.rows,new Set(result.rows.map(row=>row.id)))});
  }catch{return reply(503);}
 };
}
export default makeIndexHandler();
