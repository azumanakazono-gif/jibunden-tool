import {createHash} from 'node:crypto';

export function enrollmentEnabled(env=process.env){
 return env.VERCEL_ENV==='production'&&env.JIBUNDEN_HEARING_ENROLLMENT==='enforce';
}
export function enrollmentCodeHash(value){
 // The administrator privately shares a one-use 128-bit code, not an account password.
 const code=typeof value==='string'?value.trim().toLowerCase():'';
 return /^[0-9a-f]{32}$/.test(code)?createHash('sha256').update(code,'utf8').digest():null;
}
export async function requestStaffEnrollment(query,identity,code,{reviewNames=false}={}){
 const email=String(identity?.email||'').trim().toLowerCase();
 if(identity?.verified!==true||identity.email_verified!==true||!/^\d{6,255}$/.test(identity.sub||'')||
   !/^[^\s@]+@[^\s@]+$/.test(email)||email.length>254)return false;
 if(reviewNames){
  const result=await query('SELECT jibunden_hearing.request_staff_enrollment_for_review($1,$2,$3,$4) AS pending',
   [identity.sub,email,enrollmentCodeHash(code),identity.displayName??null]);
  return result.rows[0]?.pending===true;
 }
 const result=await query('SELECT jibunden_hearing.request_staff_enrollment($1,$2,$3) AS pending',[identity.sub,email,enrollmentCodeHash(code)]);
 return result.rows[0]?.pending===true;
}
