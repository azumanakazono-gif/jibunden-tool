import {createHmac,timingSafeEqual} from 'node:crypto';
import {hearingDatabaseEnabled,trustedRequest} from '../prototypes/appliance-interview/db/config.mjs';
import {readCookieHeader,readSession} from '../prototypes/appliance-interview/db/staff-session.mjs';
import {getInterviewPool} from '../prototypes/appliance-interview/db/pool.mjs';
import {customerOperation} from '../prototypes/appliance-interview/db/customer-master.mjs';
function reply(res,status,data){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','private, no-store, max-age=0');
 res.setHeader('Vary','Cookie');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Robots-Tag','noindex, nofollow');
 return res.status(status).json({ok:status===200,...data});
}
function writeContext(token,id,secret){
 return createHmac('sha256',secret).update(JSON.stringify(['private-customer-write-v1',token,id])).digest('base64url');
}
function matchesContext(given,expected){
 return typeof given==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(given)&&
  timingSafeEqual(Buffer.from(given,'ascii'),Buffer.from(expected,'ascii'));
}
export function makeCustomerMasterHandler({env=process.env,pool=getInterviewPool}={}){
 return async (req,res)=>{
  if(!hearingDatabaseEnabled(env)||env.JIBUNDEN_CUSTOMER_MASTER!=='enforce')return reply(res,404,{});
  if(!['GET','PUT'].includes(req.method))return reply(res,405,{});
  if(!trustedRequest(req,env)||req.headers['sec-fetch-site']==='cross-site')return reply(res,403,{});
  const token=readCookieHeader(req.headers.cookie);
  const secret=env.JIBUNDEN_HEARING_SESSION_SECRET;
  const sub=readSession(token,secret);
  if(!sub)return reply(res,401,{});
  const id=req.query?.id;
  if(typeof id!=='string'||!/^[1-9][0-9]{0,15}$/.test(id)||!Number.isSafeInteger(Number(id)))return reply(res,400,{});
  const scope=writeContext(token,id,secret);
  let body;
  if(req.method==='PUT'){
   if(!matchesContext(req.headers['x-customer-write-context'],scope))return reply(res,403,{});
   if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return reply(res,400,{});
   try{
    const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
    if(typeof raw!=='string')return reply(res,400,{});
    if(Buffer.byteLength(raw)>4096)return reply(res,413,{});
    body=JSON.parse(raw);
   }catch{return reply(res,400,{});}
  }
  try{
   const db=await pool();
   const {status,...data}=await customerOperation(db.query.bind(db),{method:req.method,id:req.query?.id,view:req.query?.view,sub,body});
   if(req.method==='GET'&&status===200&&req.query?.view===undefined&&data.canWrite===true)res.setHeader('X-Customer-Write-Context',scope);
   return reply(res,status,data);
  }catch{
   // Do not log the request or SQL values/errors with customer data.
   return reply(res,503,{});
  }
 };
}
export default makeCustomerMasterHandler();
