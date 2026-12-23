import {randomUUID} from 'node:crypto';
import {ownerIndexEnabled,ownerIndexUuid} from './owner-index.mjs';
export function ownerProposalEnabled(env){
 return ownerIndexEnabled(env)&&env.JIBUNDEN_OWNER_PROPOSAL_TRIAL==='enforce'&&env.JIBUNDEN_PRIVATE_ROLLOUT==='single-account';
}
export async function requestOwnerProposal({db,sub,job,payload}){
 if(job!==undefined&&(typeof job!=='string'||!ownerIndexUuid.test(job)))return {status:400};
 const exact=JSON.stringify(payload);
 if(job!==undefined){
  const r=await db.query('SELECT * FROM jibunden_hearing.read_owner_proposal_trial($1,$2::uuid,$3::jsonb)',[sub,job,exact]);
  const item=r.rows[0];
  return !item?{status:404}:item.finished?{status:200,data:item.result}:{status:202,job};
 }
 const r=await db.query('SELECT jibunden_hearing.queue_owner_proposal_trial($1,$2::uuid,$3::jsonb) AS id',[sub,randomUUID(),exact]);
 const id=r.rows[0]?.id;
 return id&&ownerIndexUuid.test(id)?{status:202,job:id}:{status:409};
}
