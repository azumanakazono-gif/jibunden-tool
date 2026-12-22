import {bridgeAdmission} from './bridge-admission.js';
import {createHmac,randomInt} from 'node:crypto';
import {hearingDatabaseEnabled,trustedRequest} from '../prototypes/appliance-interview/db/config.mjs';
import {readCookieHeader,readSession} from '../prototypes/appliance-interview/db/staff-session.mjs';
import {getInterviewPool} from '../prototypes/appliance-interview/db/pool.mjs';
import {projectCalculationRecord} from '../privacy-staging/proposal-calculation.mjs';
const requestPattern=/^[1-9][0-9]{12}$/;
const idPattern=/^7[0-9]{15}$/;
const usagePattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function keepsShape(input,output){
 if(object(input))return object(output)&&Object.keys(input).every(k=>Object.hasOwn(output,k)&&keepsShape(input[k],output[k]));
 if(Array.isArray(input))return Array.isArray(output)&&input.length===output.length&&input.every((v,i)=>keepsShape(v,output[i]));
 return output!==undefined&&(input===null?output===null:output!==null);
}
export function makePrivateCreateHandler({env=process.env,pool=getInterviewPool,fetcher=fetch,now=Date.now,
  newId=()=>randomInt(7000000000000000,7100000000000000),
  session=req=>readSession(readCookieHeader(req.headers.cookie),env.JIBUNDEN_HEARING_SESSION_SECRET)}={}){
 return async(req,res)=>{
  const reply=(status,body={})=>{
   res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
   return res.status(status).json(body);
  };
  if(!hearingDatabaseEnabled(env)||env.JIBUNDEN_PRIVATE_CREATION!=='enforce')return reply(404);
  if(req.method!=='POST')return reply(405);
  if(!trustedRequest(req,env)||['cross-site','same-site'].includes(req.headers['sec-fetch-site'])||
     req.headers['x-jibunden-action']!=='proposal-create'||
     !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))return reply(403);
  const sub=session(req);
  if(!sub)return reply(401);
  let input=req.body;
  if(typeof input==='string'){
   if(input.length>16000)return reply(413);
   try{input=JSON.parse(input);}catch{return reply(400);}
  }
  if(!object(input)||Object.keys(input).length!==2||typeof input.requestId!=='string'||
     !requestPattern.test(input.requestId)||!object(input.calculation))return reply(400);
  const projected=projectCalculationRecord(input.calculation,input.requestId);
  if(!projected)return reply(422);
  const {id:local,cn,paymentPlan,paymentOptions,...calculation}=projected;
  if(!Object.keys(calculation).length||!keepsShape(input.calculation,calculation))return reply(422);
  let db;
  try{
   const endpoint=new URL(env.JIBUNDEN_HEARING_PROPOSAL_SHEET_URL),secret=env.JIBUNDEN_HEARING_LOG_SECRET;
   if(endpoint.origin!=='https://script.google.com'||endpoint.search||endpoint.hash||endpoint.username||endpoint.password||
     !/^\/macros\/s\/[\w-]+\/exec$/.test(endpoint.pathname)||typeof secret!=='string'||secret.length<32)return reply(503);
   db=await pool();
   const requestId=input.requestId;
   const hold=await db.query('SELECT proposal_id::text AS id,usage_id FROM jibunden_hearing.reserve_new_proposal($1,$2,$3)',[sub,requestId,String(newId())]);
   const id=hold.rows[0]?.id,usageId=hold.rows[0]?.usage_id;
   if(!idPattern.test(id??'')||!usagePattern.test(usageId??''))return reply(403);
   const record=JSON.stringify({...calculation,id:Number(id)});
   if(record.length>12000)return reply(413);
   const time=String(now());
   const signature=createHmac('sha256',secret).update(JSON.stringify(['verified-private-proposal-create-v1',id,usageId,time,record])).digest('hex');
   const remote=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},redirect:'follow',
      signal:AbortSignal.timeout(12000),body:JSON.stringify({action:'verifiedPrivateProposalCreate',id,usageId,time,record,signature,bridgeProof:bridgeAdmission(secret,'verifiedPrivateProposalCreate',time)})});
   if(!remote.ok)return reply(502,{status:'unverified'});
   const saved=await remote.json();
   if(saved?.error==='conflict')return reply(409,{status:'conflict'});
   if(saved?.ok!==true||saved.id!==id||saved.usageIdLogged!==true)return reply(502,{status:'unverified'});
   const confirm=await db.query('SELECT jibunden_customer.confirm_private_proposal($1,$2,$3) AS ready',[sub,requestId,id]);
   if(confirm.rows[0]?.ready!==true)return reply(409,{status:'unverified'});
   return reply(200,{ok:true,id});
  }catch{return reply(503,{status:'unverified'});}
 };
}
export default makePrivateCreateHandler();
