import {hearingDatabaseEnabled,trustedRequest} from '../prototypes/appliance-interview/db/config.mjs';
import {getInterviewPool} from '../prototypes/appliance-interview/db/pool.mjs';
import {issueSession,readSession,readCookieHeader,setSessionCookie,clearSessionCookie,validSessionSecret} from '../prototypes/appliance-interview/db/staff-session.mjs';
import {enrollmentEnabled,requestStaffEnrollment} from '../prototypes/appliance-interview/db/enrollment.mjs';
import {verifyStaffGoogleIdentity} from '../prototypes/appliance-interview/db/verify-google.mjs';
function reply(res,status,json){res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.status(status).json(json);}
async function approved(pool,sub){if(!sub)return false;const r=await pool.query("SELECT 1 FROM public.staff_registry WHERE google_sub=$1 AND status='approved' AND role IN ('staff','admin')",[sub]);return r.rowCount===1;}
export default async function handler(req,res){
 const env=process.env,clientId=env.JIBUNDEN_HEARING_GOOGLE_CLIENT_ID,secret=env.JIBUNDEN_HEARING_SESSION_SECRET;
 if(!hearingDatabaseEnabled(env))return reply(res,404,{ok:false});
 if(!['GET','POST','DELETE'].includes(req.method))return reply(res,405,{ok:false});
 try{
  if(!trustedRequest(req,env))return reply(res,403,{ok:false});
  if(req.method==='DELETE'){clearSessionCookie(res);return reply(res,200,{ok:true,approved:false});}
  if(!validSessionSecret(secret)||!/^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$/.test(clientId||''))return reply(res,503,{ok:false});
  if(req.method==='GET'){
   const pool=await getInterviewPool();
   return reply(res,200,{ok:true,clientId,enrollment:enrollmentEnabled(env),approved:await approved(pool,readSession(readCookieHeader(req.headers.cookie),secret))});
  }
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')||Number(req.headers['content-length'])>14000)return reply(res,400,{ok:false});
  let body;try{body=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{return reply(res,400,{ok:false});}
  const token=body?.credential;
  if(typeof token!=='string'||token.length>12000)return reply(res,400,{ok:false});
  const {OAuth2Client}=await import('google-auth-library');
  let who;try{who=await verifyStaffGoogleIdentity({idToken:token,clientId,oauthClient:new OAuth2Client(clientId)});}catch{return reply(res,401,{ok:false});}
  const pool=await getInterviewPool();
  if(!who?.sub||!who.email_verified)return reply(res,403,{ok:false});
  if(!await approved(pool,who.sub)){
   if(enrollmentEnabled(env)&&await requestStaffEnrollment(pool.query.bind(pool),who,body?.enrollmentCode,{reviewNames:env.JIBUNDEN_HEARING_ENROLLMENT_REVIEW==='enforce'})){
    return reply(res,202,{ok:false,pending:true});
   }
   return reply(res,403,{ok:false});
  }
  setSessionCookie(res,issueSession(who.sub,secret));
  return reply(res,200,{ok:true,approved:true});
 }catch{return reply(res,503,{ok:false});}
}
