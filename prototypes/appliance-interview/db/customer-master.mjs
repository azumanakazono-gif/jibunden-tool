// Private customer master. Caller must pass the subject verified by our Google staff session.
const idPattern=/^[1-9][0-9]{0,15}$/;
const subPattern=/^[0-9]{6,255}$/;
const namePattern=/^[\p{L}\p{M}\p{Zs}・·.'’‐-]+$/u;
const blockedText=/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const keys=new Set(['revision','recipientName','address']);
export async function customerOperation(query,{method,id,sub,view,body}){
 if(typeof id!=='string'||!idPattern.test(id)||!Number.isSafeInteger(Number(id))||
    typeof sub!=='string'||!subPattern.test(sub)) return {status:400};
 if(method==='GET'){
  const mode=view??'private';
  if(mode==='access'){
   // Only carry a decision to the banner. Names and addresses are fetched on explicit open.
   const r=await query(`SELECT (g.can_write IS NOT NULL) AS can_view, coalesce(g.can_write,false) AS can_write
     FROM public.staff_registry s
     LEFT JOIN LATERAL jibunden_customer.read_customer($1::bigint,s.google_sub,'private') g ON true
     WHERE s.google_sub=$2::varchar AND s.status='approved'`,[id,sub]);
   const row=r.rows[0];
   return row?{status:200,canView:row.can_view===true,canWrite:row.can_write===true}:{status:403};
  }
  if(!['private','recipient-slide'].includes(mode))return {status:400};
  const r=await query('SELECT * FROM jibunden_customer.read_customer($1::bigint,$2::varchar,$3::text)',[id,sub,mode]);
  const row=r.rows[0];
  if(!row)return {status:404};
  if(mode==='recipient-slide')return {status:200,recipientName:row.recipient_name??null};
  return {status:200,recipientName:row.recipient_name??null,address:row.address??null,revision:row.revision,canWrite:row.can_write===true};
 }
 if(method!=='PUT')return {status:405};
 if(view!==undefined||!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!keys.has(k))||
    !Number.isSafeInteger(body.revision)||body.revision<0||body.revision>=2147483647||
    typeof body.recipientName!=='string'||!Object.hasOwn(body,'address')||
    (body.address!==null&&typeof body.address!=='string'))return {status:400};
 const recipientName=body.recipientName.trim().normalize('NFC');
 const address=body.address?.trim().normalize('NFC')||null;
 if(!namePattern.test(recipientName)||!/[\p{L}]/u.test(recipientName)||[...recipientName].length>100||
    (address&&([...address].length>240||blockedText.test(address))))return {status:400};
 const r=await query('SELECT * FROM jibunden_customer.write_customer($1::bigint,$2::varchar,$3::int,$4::text,$5::text)',[
  id,sub,body.revision,recipientName,address
 ]);
 const row=r.rows[0];
 if(!row?.allowed)return {status:404};
 return row.new_revision==null?{status:409}:{status:200,revision:row.new_revision};
}
