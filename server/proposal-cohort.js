import {readCookieHeader,readSession} from '../prototypes/appliance-interview/db/staff-session.mjs';
import {getInterviewPool} from '../prototypes/appliance-interview/db/pool.mjs';
import {trustedRequest} from '../prototypes/appliance-interview/db/config.mjs';
export function privateProposalCohortAllows(req,env=process.env){
 if(env.VERCEL_ENV!=='production'||env.JIBUNDEN_PRIVATE_PROPOSALS!=='enforce'||!trustedRequest(req,env))return false;
 if(env.JIBUNDEN_PRIVATE_ROLLOUT==='all')return true;
 if(env.JIBUNDEN_PRIVATE_ROLLOUT!=='single-account')return false;
 const allowed=env.JIBUNDEN_PRIVATE_PILOT_SUB;
 if(typeof allowed!=='string'||!/^\d{6,255}$/.test(allowed))return false;
 return readSession(readCookieHeader(req.headers.cookie),env.JIBUNDEN_HEARING_SESSION_SECRET)===allowed;
}

export async function confirmedPrivateProposalCohort(req,env=process.env,pool=getInterviewPool){
 if(env.JIBUNDEN_PRIVATE_ROLLOUT!=='approved-staff')return privateProposalCohortAllows(req,env);
 if(env.VERCEL_ENV!=='production'||env.JIBUNDEN_PRIVATE_PROPOSALS!=='enforce'||!trustedRequest(req,env))return false;
 const sub=readSession(readCookieHeader(req.headers.cookie),env.JIBUNDEN_HEARING_SESSION_SECRET);
 if(!sub||!/^[0-9]{6,255}$/.test(sub))return false;
 try{
  const db=await pool();
  const result=await db.query("SELECT EXISTS (SELECT 1 FROM public.staff_registry WHERE google_sub=$1 AND status='approved' AND role IN ('staff','admin')) AS current_approval",[sub]);
  return result.rows[0]?.current_approval===true;
 }catch{return false;}
}
