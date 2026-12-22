import {randomUUID} from 'node:crypto';

export const ownerIndexUuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function ownerIndexEnabled(env) {
 return env.VERCEL_ENV==='production' &&
   env.JIBUNDEN_LEDGER_TRANSPORT==='owner-pull' &&
   env.JIBUNDEN_OWNER_INDEX_TRIAL==='enforce' &&
   /^[a-z0-9_-]{43,128}$/i.test(env.JIBUNDEN_LEDGER_WORKER_TOKEN||'');
}

export async function readOwnerIndex({db,sub,job,payload}) {
 if(job!==undefined){
  if(typeof job!=='string'||!ownerIndexUuid.test(job))return {status:400};
  const r=await db.query('SELECT * FROM jibunden_hearing.read_ledger_transport_index($1,$2::uuid)',[sub,job]);
  const item=r.rows[0];
  if(!item)return {status:404};
  return item.finished ? {status:200,data:item.result} : {status:202,job};
 }
 const r=await db.query('SELECT jibunden_hearing.queue_ledger_transport_index($1,$2::uuid,$3::jsonb) AS id',
  [sub,randomUUID(),JSON.stringify(payload)]);
 const id=r.rows[0]?.id;
 return id&&ownerIndexUuid.test(id)?{status:202,job:id}:{status:403};
}
