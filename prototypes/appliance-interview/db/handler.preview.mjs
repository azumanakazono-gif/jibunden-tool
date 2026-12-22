/* Disabled by default. The existing approved-staff login must run on the same preview origin. */
import {readCookieHeader,readSession} from './staff-session.mjs';
import {hearingOperation} from './store.mjs';
import {getInterviewPool} from './pool.mjs';
function reply(res,status,json){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.status(status).json(json);
}
export default async function handler(req,res){
 if(process.env.VERCEL_ENV!=='preview'||process.env.JIBUNDEN_HEARING_PREVIEW!=='enforce')return reply(res,404,{ok:false});
 if(!['GET','PUT'].includes(req.method))return reply(res,405,{ok:false});
 const origin=process.env.JIBUNDEN_HEARING_PREVIEW_ORIGIN||'';
 try{
  const o=new URL(origin);
  if(o.protocol!=='https:'||o.origin!==origin||o.host!==req.headers.host||(req.method==='PUT'&&req.headers.origin!==origin))
    return reply(res,403,{ok:false});
 }catch{return reply(res,503,{ok:false});}
 const sub=readSession(readCookieHeader(req.headers.cookie),process.env.JIBUNDEN_STAFF_SESSION_SECRET);
 if(!sub)return reply(res,401,{ok:false});
 try{
  let data={};
  if(req.method==='PUT'){
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return reply(res,400,{ok:false});
    if(Number(req.headers['content-length'])>45000)return reply(res,413,{ok:false});
    try {data=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{return reply(res,400,{ok:false});}
    if(!data||typeof data!=='object'||Array.isArray(data))return reply(res,400,{ok:false});
  }
  const db=await getInterviewPool();
  const {status,...result}=await hearingOperation(db.query.bind(db),{method:req.method,id:req.query?.id,sub,revision:data.revision,settings:data.settings});
  return reply(res,status,{ok:status===200,...result});
 }catch{return reply(res,503,{ok:false});}
}
