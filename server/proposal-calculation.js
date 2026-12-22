import {createHmac} from 'node:crypto';
import {hearingDatabaseEnabled,trustedRequest} from '../prototypes/appliance-interview/db/config.mjs';
import {readCookieHeader,readSession} from '../prototypes/appliance-interview/db/staff-session.mjs';
import {getInterviewPool} from '../prototypes/appliance-interview/db/pool.mjs';
import {projectCalculationRecord} from '../privacy-staging/proposal-calculation.mjs';

const valid = id => typeof id === 'string' && /^[1-9][0-9]{0,15}$/.test(id) && Number.isSafeInteger(Number(id));

export function makeCalculationHandler({
 env=process.env,pool=getInterviewPool,fetcher=fetch,now=Date.now,
 session=req=>readSession(readCookieHeader(req.headers.cookie),env.JIBUNDEN_HEARING_SESSION_SECRET)
}={}){
 return async (req,res)=>{
  const reply=(status,data={})=>{
   res.setHeader('Cache-Control','private, no-store');
   res.setHeader('X-Content-Type-Options','nosniff');
   return res.status(status).json(data);
  };
  if(!hearingDatabaseEnabled(env)||env.JIBUNDEN_PROPOSAL_CALCULATION!=='enforce')return reply(404);
  if(req.method!=='GET')return reply(405);
  if(!trustedRequest(req,env)||['cross-site','same-site'].includes(req.headers['sec-fetch-site']))return reply(403);
  const sub=session(req);
  if(!sub)return reply(401);
  const id=req.query?.id;
  if(!valid(id))return reply(400);
  try{
   const db=await pool();
   const allowed=await db.query(`SELECT 1 FROM jibunden_hearing.proposals p JOIN public.staff_registry s
      ON s.google_sub=$1 AND s.status='approved'
      WHERE p.proposal_id=$2::bigint AND (
        s.role='admin' OR jibunden_hearing.can_read_all_proposals(s.google_sub)
        OR p.owner_sub=s.google_sub OR EXISTS(SELECT FROM jibunden_hearing.access_grants g
            WHERE g.proposal_id=p.proposal_id AND g.google_sub=s.google_sub)
      )`,[sub,id]);
   if(allowed.rowCount!==1)return reply(404);
   const endpoint=new URL(env.JIBUNDEN_HEARING_PROPOSAL_SHEET_URL);
   const secret=env.JIBUNDEN_HEARING_LOG_SECRET;
   if(endpoint.origin!=='https://script.google.com'||endpoint.search||endpoint.hash||endpoint.username||endpoint.password||
    !/^\/macros\/s\/[\w-]+\/exec$/.test(endpoint.pathname)||typeof secret!=='string'||secret.length<32)return reply(503);
   const time=String(now());
   const signature=createHmac('sha256',secret).update(['jibunden-proposal-calculation-v1',id,time].join('\n')).digest('hex');
   const result=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},
      body:JSON.stringify({action:'verifiedProposalCalculation',id,time,signature}),redirect:'follow',signal:AbortSignal.timeout(12000)});
   if(!result.ok)return reply(502);
   const data=await result.json();
   if(data?.ok!==true||data.id!==id||typeof data.json_data!=='string'||data.json_data.length>100000)return reply(502);
   const calculation=projectCalculationRecord(JSON.parse(data.json_data),id);
   if(!calculation)return reply(502);
   const revision=typeof data.revision==='string'&&/^[0-9a-f]{64}$/.test(data.revision)?data.revision:null;
   return reply(200,{calculation,revision});
  }catch{return reply(503);}
 };
}
export default makeCalculationHandler();
