// Private customer master. Caller must pass the subject verified by our Google staff session.
const idPattern=/^[1-9][0-9]{0,15}$/;
const subPattern=/^[0-9]{6,255}$/;
const namePattern=/^[\p{L}\p{M}\p{Zs}・·.'’‐-]+$/u;
const keys=new Set(['revision','recipientName']);
export async function customerOperation(query,{method,id,sub,view,body}){
 if(typeof id!=='string'||!idPattern.test(id)||!Number.isSafeInteger(Number(id))||
    typeof sub!=='string'||!subPattern.test(sub)) return {status:400};
 if(method==='GET'){
  const mode=view??'private';
  if(!['private','recipient-slide'].includes(mode))return {status:400};
  const r=await query('SELECT * FROM jibunden_customer.read_customer($1::bigint,$2::varchar,$3::text)',[id,sub,mode]);
  const row=r.rows[0];
  if(!row)return {status:404};
  if(mode==='recipient-slide')return {status:200,recipientName:row.recipient_name??null};
  return {status:200,recipientName:row.recipient_name??null,revision:row.revision,canWrite:row.can_write===true};
 }
 if(method!=='PUT')return {status:405};
 if(view!==undefined||!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!keys.has(k))||
    !Number.isSafeInteger(body.revision)||body.revision<0||body.revision>=2147483647||
    typeof body.recipientName!=='string')return {status:400};
 const recipientName=body.recipientName.trim().normalize('NFC');
 if(!namePattern.test(recipientName)||!/[\p{L}]/u.test(recipientName)||[...recipientName].length>100)return {status:400};
 const r=await query('SELECT * FROM jibunden_customer.write_customer($1::bigint,$2::varchar,$3::int,$4::text,$5::text)',[
  id,sub,body.revision,recipientName,null
 ]);
 const row=r.rows[0];
 if(!row?.allowed)return {status:404};
 return row.new_revision==null?{status:409}:{status:200,revision:row.new_revision};
}
