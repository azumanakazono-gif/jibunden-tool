import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {requestStaffEnrollment,enrollmentCodeHash} from '../prototypes/appliance-interview/db/enrollment.mjs';
const sql=name=>readFile(new URL('../prototypes/appliance-interview/db/'+name,import.meta.url),'utf8');
test('same-name applicants remain pending; only the approved administrator sees a warning',async()=>{
 const init=new PGlite();let data;
 try{await init.exec('CREATE DATABASE jibunden_interview');data=await init.dumpDataDir();}finally{await init.close();}
 const db=new PGlite({database:'jibunden_interview',loadDataDir:data});
 try{
  await db.exec('CREATE ROLE jibunden_hearing_runtime NOINHERIT');
  for(const m of ['migration.sql','migration.enrollment.sql','migration.proposal-registration.sql','migration.enrollment-review.sql','migration.enrollment-review.sql'])await db.exec(await sql(m));
  await db.query("INSERT INTO public.staff_registry(google_sub,status,role,display_name) VALUES ('1000001','approved','admin','管理者'),('1000002','approved','staff','架空 太郎')");
  const original=(await db.query("SELECT usage_id FROM public.staff_registry WHERE google_sub='1000002'")).rows[0].usage_id;
  const codes=['1'.repeat(32),'2'.repeat(32),'3'.repeat(32)];
  const applicant=(n,displayName)=>({verified:true,email_verified:true,sub:String(1000010+n),email:'test'+n+'@example.invalid',displayName});
  for(const n of [0,1,2])await db.query("INSERT INTO jibunden_hearing.staff_enrollment_invites (recipient_email,code_hash,expires_at) VALUES ($1,$2,now()+interval '1 hour')",[applicant(n).email,enrollmentCodeHash(codes[n])]);
  const call=(n,name)=>requestStaffEnrollment(db.query.bind(db),applicant(n,name),codes[n],{reviewNames:true});
  assert.equal(await call(0,'架空　太郎'),true);
  assert.equal(await call(0,'different display name'),true);
  assert.equal(await call(1,'別名'),true);
  assert.equal(await requestStaffEnrollment(db.query.bind(db),applicant(2),codes[2]),true);
  const records=(await db.query("SELECT google_sub,usage_id FROM public.staff_registry ORDER BY google_sub")).rows;
  assert.equal(records.length,2);assert.equal(records[1].usage_id,original);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM jibunden_hearing.staff_enrollment_requests')).rows[0].n,3);
  await db.exec('SET ROLE jibunden_hearing_runtime');
  assert.deepEqual((await db.query("SELECT * FROM jibunden_hearing.staff_pending_review('1000002')")).rows,[]);
  assert.deepEqual((await db.query("SELECT * FROM jibunden_hearing.staff_pending_review('1000010')")).rows,[]);
  const rows=(await db.query("SELECT * FROM jibunden_hearing.staff_pending_review('1000001')")).rows;
  assert.deepEqual(Object.fromEntries(rows.map(r=>[r.request_email,r.warning])),{'test0@example.invalid':'same_name_review','test1@example.invalid':'pending','test2@example.invalid':'name_unavailable'});
  assert.equal(rows.find(r=>r.request_email==='test0@example.invalid').display_name,'架空　太郎');
 }finally{await db.close();}
});
