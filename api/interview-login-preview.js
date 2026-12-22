import {getInterviewPool} from '../prototypes/appliance-interview/db/pool.mjs';
import {issueSession,readSession,readCookieHeader,setSessionCookie,validSessionSecret} from '../prototypes/appliance-interview/db/staff-session.mjs';
import {verifyStaffGoogleIdentity} from '../prototypes/appliance-interview/db/verify-google.mjs';
function reply(res,status,json){res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.status(status).json(json);}
async function approved(pool,sub){if(!sub)return false;const r=await pool.query("SELECT 1 FROM public.staff_registry WHERE google_sub=$1 AND status='approved' AND role IN ('staff','admin')",[sub]);return r.rowCount===1;}
export default async function handler(req,res){
 const env=process.env,origin=env.JIBUNDEN_HEARING_PREVIEW_ORIGIN,clientId=env.JIBUNDEN_STAFF_GOOGLE_CLIENT_ID,secret=env.JIBUNDEN_STAFF_SESSION_SECRET;
 if(env.VERCEL_ENV!=='preview'||env.JIBUNDEN_HEARING_PREVIEW!=='enforce')return reply(res,404,{ok:false});
 if(!['GET','POST'].includes(req.method))return reply(res,405,{ok:false});
 try{
  const o=new URL(origin);
  if(o.protocol!=='https:'||o.origin!==origin||o.host!==req.headers.host||(req.method==='POST'&&req.headers.origin!==origin))return reply(res,403,{ok:false});
  if(!validSessionSecret(secret)||!/^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$/.test(clientId||''))return reply(res,503,{ok:false});
  if(req.method==='GET'){
   const pool=await getInterviewPool();
   return reply(res,200,{ok:true,clientId,approved:await approved(pool,readSession(readCookieHeader(req.headers.cookie),secret))});
  }
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')||Number(req.headers['content-length'])>14000)return reply(res,400,{ok:false});
  let token;try{token=(typeof req.body==='string'?JSON.parse(req.body):req.body)?.credential;}catch{return reply(res,400,{ok:false});}
  if(typeof token!=='string'||token.length>12000)return reply(res,400,{ok:false});
  const {OAuth2Client}=await import('google-auth-library');
  let who;try{who=await verifyStaffGoogleIdentity({idToken:token,clientId,oauthClient:new OAuth2Client(clientId)});}catch{return reply(res,401,{ok:false});}
  const pool=await getInterviewPool();
  if(!who?.sub)return reply(res,403,{ok:false});
  if(!await approved(pool,who.sub)){
   // This only stages an owner pilot request. No session or access is granted.
   const pilot=(env.JIBUNDEN_HEARING_PILOT_EMAIL||'').toLowerCase();
   if(pilot&&who.email_verified&&who.email.toLowerCase()===pilot){
    const state=await pool.query('SELECT jibunden_hearing.request_preview_staff($1) AS pending',[who.sub]);
    if(state.rows[0]?.pending===true)return reply(res,202,{ok:false,pending:true});
   }
   return reply(res,403,{ok:false});
  }
  setSessionCookie(res,issueSession(who.sub,secret));
  return reply(res,200,{ok:true,approved:true});
 }catch{return reply(res,503,{ok:false});}
}
