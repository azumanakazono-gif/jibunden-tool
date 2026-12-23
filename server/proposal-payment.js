import {bridgeAdmission} from './bridge-admission.js';
import {createHmac} from 'node:crypto';
import {hearingDatabaseEnabled,trustedRequest} from '../prototypes/appliance-interview/db/config.mjs';
import {readCookieHeader,readSession} from '../prototypes/appliance-interview/db/staff-session.mjs';
import {getInterviewPool} from '../prototypes/appliance-interview/db/pool.mjs';
import {projectPaymentPlan} from '../privacy-staging/proposal-calculation.mjs';

const hex=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const validId=id=>typeof id==='string'&&/^[1-9][0-9]{0,15}$/.test(id)&&Number.isSafeInteger(Number(id));
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
// Refuse silent loss of any fields the current application cannot safely represent.
function keepsShape(original,projected){
 if(object(original))return object(projected)&&Object.keys(original).every(k=>Object.hasOwn(projected,k)&&keepsShape(original[k],projected[k]));
 return !Array.isArray(original)&&projected!==undefined&&(original===null?projected===null:projected!==null);
}
export function makePaymentHandler({
 env=process.env,pool=getInterviewPool,fetcher=fetch,now=Date.now,
 session=req=>readSession(readCookieHeader(req.headers.cookie),env.JIBUNDEN_HEARING_SESSION_SECRET)
}={}){
 return async(req,res)=>{
  const reply=(status,data={})=>{
   res.setHeader('Cache-Control','private, no-store');
   res.setHeader('X-Content-Type-Options','nosniff');
   return res.status(status).json(data);
  };
  if(!hearingDatabaseEnabled(env)||env.JIBUNDEN_PROPOSAL_PAYMENT_WRITE!=='enforce')return reply(404);
  if(req.method!=='POST')return reply(405);
  if(!trustedRequest(req,env)||['cross-site','same-site'].includes(req.headers['sec-fetch-site'])||
    req.headers['x-jibunden-action']!=='payment-save'||
    !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))return reply(403);
  const sub=session(req);
  if(!sub)return reply(401);
  let body=req.body;
  if(typeof body==='string'){
   if(body.length>16000)return reply(413);
   try{body=JSON.parse(body);}catch{return reply(400);}
  }
  if(!object(body)||Object.keys(body).length!==3||!validId(body.id)||!hex(body.revision)||!object(body.paymentPlan))return reply(400);
  const {id,revision,paymentPlan}=body;
  const plan=projectPaymentPlan(paymentPlan);
  if(!plan||!plan.selectedPayment||!plan.mode||!object(plan.inputs)||!keepsShape(paymentPlan,plan))return reply(422);
  try{
   const db=await pool();
   const allowed=await db.query(`SELECT 1 FROM jibunden_hearing.proposals p
      JOIN public.staff_registry s ON s.google_sub=$1 AND s.status='approved'
      WHERE p.proposal_id=$2::bigint AND (s.role='admin' OR p.owner_sub=s.google_sub)`,[sub,id]);
   if(allowed.rowCount!==1)return reply(404);
   const endpoint=new URL(env.JIBUNDEN_HEARING_PROPOSAL_SHEET_URL),secret=env.JIBUNDEN_HEARING_LOG_SECRET;
   if(endpoint.origin!=='https://script.google.com'||endpoint.search||endpoint.hash||endpoint.username||endpoint.password||
    !/^\/macros\/s\/[\w-]+\/exec$/.test(endpoint.pathname)||typeof secret!=='string'||secret.length<32)return reply(503);
   const time=String(now()),paymentJson=JSON.stringify(plan);
   const signature=createHmac('sha256',secret).update(JSON.stringify(['verified-payment-plan-update-v1',id,time,revision,paymentJson])).digest('hex');
   const result=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},
     body:JSON.stringify({action:'verifiedPaymentPlanUpdate',id,time,revision,paymentJson,signature,bridgeProof:bridgeAdmission(secret,'verifiedPaymentPlanUpdate',time)}),
     redirect:'follow',signal:AbortSignal.timeout(12000)});
   if(!result.ok)return reply(502,{status:'unverified'});
   const answer=await result.json();
   if(answer?.error==='conflict')return reply(409,{status:'conflict'});
   if(answer?.ok!==true||answer.id!==id||!hex(answer.revision))return reply(502,{status:'unverified'});
   return reply(200,{ok:true,revision:answer.revision});
  }catch{return reply(503,{status:'unverified'});}
 };
}
export default makePaymentHandler();
