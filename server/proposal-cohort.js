import {readCookieHeader,readSession} from '../prototypes/appliance-interview/db/staff-session.mjs';
import {trustedRequest} from '../prototypes/appliance-interview/db/config.mjs';
export function privateProposalCohortAllows(req,env=process.env){
 if(env.VERCEL_ENV!=='production'||env.JIBUNDEN_PRIVATE_PROPOSALS!=='enforce'||!trustedRequest(req,env))return false;
 if(env.JIBUNDEN_PRIVATE_ROLLOUT==='all')return true;
 if(env.JIBUNDEN_PRIVATE_ROLLOUT!=='single-account')return false;
 const allowed=env.JIBUNDEN_PRIVATE_PILOT_SUB;
 if(typeof allowed!=='string'||!/^\d{6,255}$/.test(allowed))return false;
 return readSession(readCookieHeader(req.headers.cookie),env.JIBUNDEN_HEARING_SESSION_SECRET)===allowed;
}
