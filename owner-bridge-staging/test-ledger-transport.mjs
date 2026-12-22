import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('owner job stays private, conflicting retries do not overwrite it, only a lease may complete it',async()=>{
 const boot=new PGlite();let data;
 try{await boot.exec('CREATE DATABASE jibunden_interview');data=await boot.dumpDataDir();}finally{await boot.close();}
 const db=new PGlite({database:'jibunden_interview',loadDataDir:data});
 try{
  await db.exec('CREATE ROLE jibunden_hearing_runtime NOINHERIT');
  await db.exec(await readFile(new URL('../prototypes/appliance-interview/db/migration.sql',import.meta.url),'utf8'));
  await db.exec('GRANT USAGE ON SCHEMA jibunden_hearing TO jibunden_hearing_runtime');
  await db.exec(await readFile(new URL('./ledger-transport.sql',import.meta.url),'utf8'));
  await db.query("INSERT INTO public.staff_registry(google_sub,status,role) VALUES ('1000001','approved','admin'),('1000002','approved','staff'),('1000003','approved','admin')");
  await db.exec('SET ROLE jibunden_hearing_runtime');
  const key='00000000-0000-4000-8000-000000000001', wrong='00000000-0000-4000-8000-000000000002';
  const payload={action:'verifiedProposalIndex',time:'1797979000000',signature:'a'.repeat(64),bridgeProof:'b'.repeat(64)};
  const queue=async(sub,body=payload)=>(await db.query('SELECT jibunden_hearing.queue_ledger_transport_job($1,$2,$3) AS id',[sub,key,JSON.stringify(body)])).rows[0].id;
  assert.equal(await queue('1000002'),null);
  const id=await queue('1000001');assert.ok(id);assert.equal(await queue('1000001'),id);
  assert.equal(await queue('1000001',{...payload,time:'1797979000001'}),null);
  await assert.rejects(()=>db.query('SELECT * FROM jibunden_hearing.ledger_transport_jobs'),/permission denied/);
  const job=(await db.query('SELECT * FROM jibunden_hearing.claim_ledger_transport_job()')).rows[0];
  assert.equal(job.id,id); assert.deepEqual(job.payload,payload);
  assert.equal((await db.query('SELECT * FROM jibunden_hearing.claim_ledger_transport_job()')).rows.length,0);
  const complete=async lease=>(await db.query('SELECT jibunden_hearing.complete_ledger_transport_job($1,$2,$3) AS done',[id,lease,'{"ok":true}'])).rows[0].done;
  assert.equal(await complete(wrong),false);assert.equal(await complete(job.lease),true);assert.equal(await complete(job.lease),false);
  const read=async sub=>(await db.query('SELECT * FROM jibunden_hearing.read_ledger_transport_job($1,$2)',[sub,id])).rows;
  assert.deepEqual(await read('1000003'),[]);assert.deepEqual(await read('1000001'),[{finished:true,result:{ok:true}}]);
  const index=async(sub,key,body=payload)=>(await db.query('SELECT jibunden_hearing.queue_ledger_transport_index($1,$2,$3) AS id',[sub,key,JSON.stringify(body)])).rows[0].id;
  assert.equal(await index('1000002',wrong),null);
  assert.equal(await index('1000001',wrong,{...payload,customerName:'must be refused'}),null);
  assert.equal(await index('1000001',wrong,{...payload,action:'verifiedProposalCalculation'}),null);
  const indexId=await index('1000001',wrong);
  assert.ok(indexId);assert.notEqual(indexId,id);
  assert.equal(await index('1000001','00000000-0000-4000-8000-000000000003',{...payload,time:'1797979000001'}),indexId);
  const readIndex=async(sub)=>(await db.query('SELECT * FROM jibunden_hearing.read_ledger_transport_index($1,$2)',[sub,indexId])).rows;
  assert.deepEqual(await readIndex('1000001'),[{finished:false,result:null}]);
  assert.deepEqual(await readIndex('1000003'),[]);
 }finally{await db.close();}
});
