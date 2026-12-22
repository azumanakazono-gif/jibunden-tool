/* Server-only DB actions; caller must pass a verified Google subject, never request body identity. */
import '../interview-data.js';
const approved=(write,workspaceRead=false)=>`
 SELECT p.proposal_id
 FROM jibunden_hearing.proposals p
 JOIN public.staff_registry u ON u.google_sub=$2 AND u.status='approved'
 WHERE p.proposal_id=$1 AND (u.role='admin' OR (u.role='staff' AND
   (p.owner_sub=u.google_sub ${!write&&workspaceRead?'OR jibunden_hearing.can_read_all_proposals(u.google_sub)':''} OR EXISTS (SELECT 1 FROM jibunden_hearing.access_grants g
    WHERE g.proposal_id=p.proposal_id AND g.google_sub=u.google_sub ${write?'AND g.can_write':''}))))
`;
const acceptedId=x=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/.test(x)&&Number.isSafeInteger(Number(x));
const acceptedSubject=x=>typeof x==='string'&&/^\d{6,255}$/.test(x);
export async function hearingOperation(query,{method,id,sub,revision,settings,workspaceRead=false}){
 if(!acceptedId(id)||!acceptedSubject(sub))return {status:400};
 if(method==='GET'){
  const r=await query(`WITH allowed AS (${approved(false,workspaceRead)}), writable AS (${approved(true)})
   SELECT s.settings,s.revision,EXISTS (SELECT 1 FROM writable) AS can_write FROM allowed a LEFT JOIN jibunden_hearing.settings s USING (proposal_id)`,[id,sub]);
  if(!r.rowCount)return {status:404};
  const row=r.rows[0],clean=row.settings==null?null:globalThis.JibundenInterviewData.clean(row.settings);
  return row.settings!=null&&!clean?{status:409}:{status:200,settings:clean,revision:row.revision??0,canWrite:row.can_write===true};
 }
 if(method!=='PUT')return {status:405};
 if(!Number.isSafeInteger(revision)||revision<0||revision>=2147483647)return {status:400};
 const clean=globalThis.JibundenInterviewData.clean(settings);
 if(!clean)return {status:400};
 const payload=JSON.stringify(clean);
 if(Buffer.byteLength(payload)>40000)return {status:413};
 const r=await query(`WITH allowed AS (${approved(true)}), changed AS (
    INSERT INTO jibunden_hearing.settings AS s (proposal_id,settings,revision,updated_at,updated_by)
    SELECT a.proposal_id,$3::jsonb,1,now(),$2 FROM allowed a
    WHERE $4::int=0 OR EXISTS (SELECT 1 FROM jibunden_hearing.settings b WHERE b.proposal_id=a.proposal_id AND b.revision=$4)
    ON CONFLICT(proposal_id) DO UPDATE SET settings=EXCLUDED.settings,revision=s.revision+1,updated_at=now(),updated_by=$2
      WHERE s.revision=$4
    RETURNING revision
 ) SELECT EXISTS(SELECT 1 FROM allowed) AS allowed,(SELECT revision FROM changed) AS revision`,[id,sub,payload,revision]);
 const row=r.rows[0];
 if(!row?.allowed)return {status:404};
 return row.revision==null?{status:409}:{status:200,revision:row.revision};
}
