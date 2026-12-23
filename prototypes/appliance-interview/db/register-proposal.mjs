import {randomInt,createHmac} from 'node:crypto';
import {hearingDatabaseEnabled,trustedRequest} from './config.mjs';
import {readCookieHeader,readSession} from './staff-session.mjs';
import {getInterviewPool} from './pool.mjs';

const REQUEST_ID=/^[1-9]\d{12}$/;
const USAGE_ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const REGISTERED_ID=/^7\d{15}$/;
export const newProposalEnabled=env=>hearingDatabaseEnabled(env)&&env.JIBUNDEN_HEARING_NEW_PROPOSAL==='enforce';

function validatedPayload(raw) {
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||!REQUEST_ID.test(raw.id)||raw.operation!=='提案保存')return null;
 if(typeof raw.author!=='string'||!raw.author.trim()||raw.author.length>120)return null;
 if(typeof raw.json_data!=='string'||typeof raw.proposal_name!=='string'||!raw.proposal_name.trim())return null;
 try{
  const form=JSON.parse(raw.json_data);
  if(!form||typeof form!=='object'||Array.isArray(form)||String(form.id)!==String(raw.id))return null;
  // The shared proposal mirror must never receive private household schedules or registration state.
  delete form.applianceInterview;
  delete form._hearingRegistrationPending;
  const sheet={json_data:form,author:raw.author.trim(),operation:'提案保存'};
  for(const key of ['proposal_name','customer_name','category','aiClosingComment']){
    if(typeof raw[key]!=='string')return null;
    sheet[key]=raw[key];
  }
  for(const key of ['monthly_bill','monthly_usage']){
    if(typeof raw[key]!=='number'||!Number.isFinite(raw[key]))return null;
    sheet[key]=raw[key];
  }
  return sheet;
 }catch{return null;}
}

export async function registerProposal({query,send,sub,payload,newId=()=>randomInt(7000000000000000,7100000000000000)}){
 const sheet=validatedPayload(payload);
 if(!sheet)return {status:400};
 const requestId=String(payload.id);
 const reserved=await query('SELECT proposal_id AS id,usage_id FROM jibunden_hearing.reserve_new_proposal($1,$2,$3)',[sub,requestId,String(newId())]);
 const id=String(reserved.rows[0]?.id??'');
 if(!REGISTERED_ID.test(id))return {status:403};
 const usageId=reserved.rows[0]?.usage_id;
 if(!USAGE_ID.test(usageId??''))return {status:503};
 const mirror=await send({...sheet,id,json_data:JSON.stringify({...sheet.json_data,id:Number(id)})},usageId);
 if(mirror?.ok!==true||String(mirror.id)!==id||!['inserted','updated'].includes(mirror.action))
   return {status:502};
 const confirmed=await query('SELECT jibunden_hearing.confirm_new_proposal($1,$2,$3) AS ready',[sub,requestId,id]);
 if(confirmed.rows[0]?.ready!==true)return {status:409};
 return {status:200,id};
}

export function signedUsageAudit(secret,id,usageId,at=Date.now()){
 const time=String(at);
 const message=['jibunden-staff-v1',id,usageId,time].join('\n');
 return {usageId,time,signature:createHmac('sha256',secret).update(message).digest('hex')};
}

export function makeHandler({env=process.env,pool=getInterviewPool,fetcher=fetch}={}){
 return async function handler(req,res){
  const reply=(status,body={})=>{
   res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
   return res.status(status).json(body);
  };
  if(!newProposalEnabled(env))return reply(404,{fallback:'disabled'});
  if(req.method!=='POST')return reply(405);
  if(!trustedRequest(req,env))return reply(403);
  const sub=readSession(readCookieHeader(req.headers.cookie),env.JIBUNDEN_HEARING_SESSION_SECRET);
  if(!sub)return reply(401,{fallback:'not_signed_in'});
  try{
   const endpoint=new URL(env.JIBUNDEN_HEARING_PROPOSAL_SHEET_URL);
   const auditSecret=env.JIBUNDEN_HEARING_LOG_SECRET;
   if(typeof auditSecret!=='string'||auditSecret.length<32)return reply(503);
   if(endpoint.origin!=='https://script.google.com'||endpoint.search||endpoint.hash||endpoint.username||endpoint.password||
       !/^\/macros\/s\/[\w-]+\/exec$/.test(endpoint.pathname))return reply(503);
   if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')||
      Number(req.headers['content-length'])>150000)return reply(400);
   const payload=typeof req.body==='string'?JSON.parse(req.body):req.body;
   if(Buffer.byteLength(JSON.stringify(payload??null))>150000)return reply(413);
   const db=await pool();
   const {status,id}=await registerProposal({query:db.query.bind(db),sub,payload,send:async (data,usageId)=>{
    const response=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},
      body:JSON.stringify({...data,usageAudit:signedUsageAudit(auditSecret,data.id,usageId)}),redirect:'follow',signal:AbortSignal.timeout(12000)});
    if(!response.ok)return null;
    const mirror=await response.json();
    return mirror?.usageIdLogged===true?mirror:null;
   }});
   return reply(status,id?{ok:true,id}:{ok:false});
  }catch{return reply(503,{ok:false});}
 };
}
