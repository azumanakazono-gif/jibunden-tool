import {newProposalEnabled} from '../prototypes/appliance-interview/db/register-proposal.mjs';
import {trustedRequest} from '../prototypes/appliance-interview/db/config.mjs';
import {readCookieHeader,readSession} from '../prototypes/appliance-interview/db/staff-session.mjs';
import {getInterviewPool} from '../prototypes/appliance-interview/db/pool.mjs';
export default async function handler(req,res){
 const reply=(status,body={})=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
  return res.status(status).json(body);
 };
 if(!newProposalEnabled(process.env))return reply(404);
 if(req.method!=='GET')return reply(405);
 if(!trustedRequest(req)||req.headers['sec-fetch-site']==='cross-site')return reply(403);
 const sub=readSession(readCookieHeader(req.headers.cookie),process.env.JIBUNDEN_HEARING_SESSION_SECRET);
 if(!sub)return reply(401);
 try{
  const db=await getInterviewPool();
  const {rows}=await db.query('SELECT * FROM jibunden_hearing.staff_identity_master($1)',[sub]);
  const self=rows.find(x=>x.is_self===true);
  if(!self)return reply(403);
  const clean=rows.map(({usage_id,display_name,status,role,can_read_all})=>({usage_id,display_name,status,role,can_read_all}));
  if(self.role!=='admin')return reply(200,{usageId:self.usage_id});
  const pendingReview=process.env.JIBUNDEN_HEARING_ENROLLMENT_REVIEW==='enforce'
   ?(await db.query('SELECT * FROM jibunden_hearing.staff_pending_review($1)',[sub])).rows:[];
  return reply(200,{usageId:self.usage_id,master:clean,pendingReview});
 }catch{return reply(503);}
}
