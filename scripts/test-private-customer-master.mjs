import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {makeCustomerMasterHandler} from '../server/customer-master.js';
import {COOKIE_NAME,issueSession} from '../prototypes/appliance-interview/db/staff-session.mjs';
const sql=name=>readFile(new URL('../prototypes/appliance-interview/db/'+name,import.meta.url),'utf8');
const base=await sql('migration.sql');
const migration=await sql('migration.customer-master.sql');
const fake='991000000000000',other='991000000000001',owner='1000001',editor='1000002',viewer='1000003',
  otherUser='1000004',suspended='1000005',admin='1000006';
const fixture={recipientName:'架空テスト',address:'架空市サンプル町1',revision:0};
const env={VERCEL_ENV:'production',JIBUNDEN_HEARING_DATABASE:'enforce',JIBUNDEN_CUSTOMER_MASTER:'enforce',
 JIBUNDEN_HEARING_ORIGIN:'https://synthetic.example.invalid',JIBUNDEN_HEARING_SESSION_SECRET:'synthetic-test-not-an-actual-session-secret'};
function requestWith(handler,{id=fake,sub,method='GET',body,view,headers={}}={}){
 let response;
 const allHeaders={'host':'synthetic.example.invalid',origin:env.JIBUNDEN_HEARING_ORIGIN,'content-type':'application/json',...headers};
 if(sub)allHeaders.cookie=COOKIE_NAME+'='+issueSession(sub,env.JIBUNDEN_HEARING_SESSION_SECRET);
 const h={};
 return handler({method,headers:allHeaders,query:{id,...(view?{view}:{})},body},{
  setHeader:(key,value)=>h[key]=value,
  status:status=>({json:data=>response={status,data,headers:h}})
 }).then(()=>response);
}
test('private master is isolated, preserves 50 hearing grants, and allows only independently assigned approved subjects',async()=>{
 const init=new PGlite();
 let data;
 try{await init.exec('CREATE DATABASE jibunden_interview');data=await init.dumpDataDir();}
 finally{await init.close();}
 const db=new PGlite({database:'jibunden_interview',loadDataDir:data});
 try{
  await db.exec(base);
  await db.exec('CREATE ROLE jibunden_hearing_runtime NOINHERIT');
  for(const [sub,status,role] of [[owner,'approved','staff'],[editor,'approved','staff'],[viewer,'approved','staff'],
    [otherUser,'approved','staff'],[suspended,'suspended','staff'],[admin,'approved','admin']]){
   await db.query('INSERT INTO public.staff_registry VALUES ($1,$2,$3)',[sub,status,role]);
  }
  await db.query('INSERT INTO jibunden_hearing.proposals VALUES ($1,$3),($2,$3)',[fake,other,owner]);
  await db.exec(`INSERT INTO public.staff_registry SELECT i::text,'approved','staff' FROM generate_series(2000001,2000050) i;
   INSERT INTO jibunden_hearing.access_grants SELECT ${fake},i::text,true FROM generate_series(2000001,2000050) i;`);
  const before=(await db.query('SELECT * FROM jibunden_hearing.access_grants ORDER BY google_sub')).rows;
  await db.exec(migration);
  await db.exec(migration);
  assert.deepEqual((await db.query('SELECT * FROM jibunden_hearing.access_grants ORDER BY google_sub')).rows,before);
  assert.equal(before.length,50);
  await db.query(`INSERT INTO jibunden_customer.access_grants VALUES ($1,$3,true),($1,$4,false),($2,$5,true),($1,$6,true)`,
   [fake,other,editor,viewer,otherUser,suspended]);
  await db.exec('SET ROLE jibunden_hearing_runtime');
  const handler=makeCustomerMasterHandler({env,pool:async()=>db});
  const call=opts=>requestWith(handler,opts);
  assert.deepEqual((await call({sub:editor,view:'access'})).data,{ok:true,canView:true,canWrite:true});
  assert.deepEqual((await call({sub:viewer,view:'access'})).data,{ok:true,canView:true,canWrite:false});
  const outsider=await call({sub:otherUser,view:'access'});
  assert.deepEqual(outsider.data,{ok:true,canView:false,canWrite:false});
  assert.equal(outsider.headers['X-Customer-Write-Context'],undefined);
  assert.equal((await call({sub:suspended,view:'access'})).status,403);
  const scoped=await call({sub:editor});
  const scope=scoped.headers['X-Customer-Write-Context'];
  assert.match(scope,/^[a-zA-Z0-9_-]{43}$/);
  const put=(body,overrides={})=>call({sub:editor,method:'PUT',body,headers:{'x-customer-write-context':scope},...overrides});
  assert.equal((await call()).status,401);
  assert.equal((await call({sub:editor,headers:{'sec-fetch-site':'cross-site'}})).status,403);
  for(const sub of [admin,owner,otherUser,suspended,'2000001','1000088']){
   for(const view of ['private','recipient-slide'])assert.equal((await call({sub,view})).status,404);
   assert.equal((await call({sub,method:'PUT',body:fixture})).status,403);
  }
  assert.equal((await call({sub:viewer,method:'PUT',body:fixture})).status,403);
  assert.equal((await put(fixture,{sub:otherUser})).status,403);
  assert.equal((await put(fixture,{id:other})).status,403);
  assert.deepEqual((await call({sub:editor})).data,{ok:true,recipientName:null,address:null,revision:0,canWrite:true});
  assert.equal((await put({...fixture,notes:'should not save'})).status,400);
  assert.equal((await put({...fixture,recipientName:'架空町1'})).status,400);
  assert.deepEqual((await put(fixture)).data,{ok:true,revision:1});
  assert.equal((await put(fixture)).status,409);
  assert.equal((await put({...fixture,revision:1,address:'架空委任先'},{id:other})).status,403);
  const read=await call({sub:viewer});
  assert.deepEqual(read.data,{ok:true,recipientName:fixture.recipientName,address:fixture.address,revision:1,canWrite:false});
  assert.match(read.headers['Cache-Control'],/no-store/);
  assert.deepEqual((await call({sub:viewer,view:'recipient-slide'})).data,{ok:true,recipientName:fixture.recipientName});
  assert.equal((await call({sub:editor,view:'recipient-slide'})).headers['X-Customer-Write-Context'],undefined);
  assert.equal((await call({sub:viewer,id:other,view:'recipient-slide'})).status,404);
  assert.deepEqual((await call({sub:otherUser,id:other,view:'recipient-slide'})).data,{ok:true,recipientName:null});
  for(const query of ['SELECT * FROM jibunden_customer.master','SELECT * FROM jibunden_customer.access_grants',
   'DELETE FROM jibunden_customer.master','INSERT INTO jibunden_customer.access_grants VALUES (991000000000000,\'1000006\',true)']){
   await assert.rejects(db.query(query),/permission denied/i);
  }
  const corrected={recipientName:'架空訂正',address:'架空市訂正先',revision:1};
  assert.deepEqual((await put(corrected)).data,{ok:true,revision:2});
  assert.deepEqual((await call({sub:editor})).data,{ok:true,recipientName:corrected.recipientName,address:corrected.address,revision:2,canWrite:true});
  assert.deepEqual((await call({sub:editor,view:'recipient-slide'})).data,{ok:true,recipientName:corrected.recipientName});
  assert.equal((await call({sub:otherUser})).status,404);
  await db.exec('RESET ROLE');
  await db.query('UPDATE public.staff_registry SET status=\'suspended\' WHERE google_sub=$1',[editor]);
  await db.exec('SET ROLE jibunden_hearing_runtime');
  assert.equal((await call({sub:editor})).status,404);
  assert.equal((await call({sub:viewer})).status,200);
  const off=makeCustomerMasterHandler({env:{...env,JIBUNDEN_CUSTOMER_MASTER:undefined},pool:()=>assert.fail('should not connect')});
  assert.equal((await requestWith(off,{sub:viewer})).status,404);
 }finally{await db.close();}
});
test('rejects migration in the wrong database before creating storage',async()=>{
 const db=new PGlite();
 try{
  await assert.rejects(db.exec(migration),/Wrong database/);
  await db.exec('ROLLBACK');
  assert.equal((await db.query("select count(*)::int c from pg_namespace where nspname='jibunden_customer'")).rows[0].c,0);
 }finally{await db.close();}
});
