import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerProposal, makeHandler} from '../prototypes/appliance-interview/db/register-proposal.mjs';
import {hearingOperation} from '../prototypes/appliance-interview/db/store.mjs';
const folder=new URL('../prototypes/appliance-interview/db/',import.meta.url);
const regSql=readFileSync(new URL('migration.proposal-registration.sql',folder),'utf8');
const original=readFileSync(new URL('migration.sql',folder),'utf8');
const subject='123456789', viewer='223456789', stranger='323456789', admin='423456789', old='1920261200013';
const id='7654321000004321';
const pending='1797960000000';
const base={id:pending,author:'担当者（画面表示用）',operation:'提案保存',json_data:JSON.stringify({id:Number(pending),cn:'架空',applianceInterview:{hidden:'private'}}),proposal_name:'架空',customer_name:'架空',category:'pv',aiClosingComment:'',monthly_bill:100,monthly_usage:5};

test('disabled, cross-origin and anonymous requests never touch the sheet or DB',async()=>{
 const env={VERCEL_ENV:'production',JIBUNDEN_HEARING_DATABASE:'enforce',JIBUNDEN_HEARING_ORIGIN:'https://example.test'};
 const bad=()=>assert.fail('unauthorized I/O');
 const call=async(env,origin)=>{let result; const res={setHeader(){},status(status){result=status;return this;},json(){}}; await makeHandler({env,pool:bad,fetcher:bad})({method:'POST',headers:{host:'example.test',origin}},res);return result;};
 assert.equal(await call(env,'https://example.test'),404);
 env.JIBUNDEN_HEARING_NEW_PROPOSAL='enforce';
 assert.equal(await call(env,'https://elsewhere.test'),403);
 assert.equal(await call(env,'https://example.test'),401);
});

test('confirmed shared save activates only the assigned account; safe retry and read-only staff',async(t)=>{
 if(!process.env.PGLITE_MODULE)return t.skip('set PGLITE_MODULE to run isolated PostgreSQL verification');
 const {PGlite}=await import(process.env.PGLITE_MODULE);
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec("CREATE ROLE jibunden_hearing_runtime; ");
 // PGlite has a fixed database name: replace just the explicit production guard in this isolated test.
 await db.exec(original.replace("current_database()<>'jibunden_interview'","false"));
 await db.exec(regSql.replace("current_database()<>'jibunden_interview'","false"));
 await db.query("INSERT INTO public.staff_registry(google_sub,status,role,can_read_all_proposals) VALUES ($1,'approved','staff',false),($2,'approved','staff',true),($3,'suspended','staff',true),($4,'approved','admin',false)",[subject,viewer,stranger,admin]);
 await db.query('INSERT INTO jibunden_hearing.proposals VALUES($1,$2)',[old,admin]);
 await db.exec("GRANT USAGE ON SCHEMA jibunden_hearing TO jibunden_hearing_runtime; GRANT SELECT ON jibunden_hearing.proposals,jibunden_hearing.settings,jibunden_hearing.access_grants TO jibunden_hearing_runtime; GRANT SELECT(google_sub,status,role) ON public.staff_registry TO jibunden_hearing_runtime; GRANT INSERT,UPDATE ON jibunden_hearing.settings TO jibunden_hearing_runtime; SET ROLE jibunden_hearing_runtime");
 const query=db.query.bind(db);
 const read=(id,sub)=>hearingOperation(query,{method:'GET',id,sub,workspaceRead:true});
 let calls=0;
 const run=(sub,payload=base,send=async data=>{
   calls++;assert.equal(data.id,id);
   assert.equal(JSON.parse(data.json_data).applianceInterview,undefined);
   assert.equal(JSON.parse(data.json_data).id,Number(id));
   assert.ok(!('usage_id' in data));
   return {ok:true,id:data.id,action:calls>1?'updated':'inserted'};
 },newId=()=>Number(id))=>registerProposal({query,send,sub,payload,newId});
 assert.deepEqual(await run(stranger),{status:403});
 assert.equal(calls,0);
 const master=actor=>query('SELECT * FROM jibunden_hearing.staff_identity_master($1)',[actor]);
 assert.equal((await master(admin)).rows.length,4);
 assert.equal((await master(viewer)).rows.length,1);
 assert.equal((await master(stranger)).rows.length,0);
 assert.ok(!Object.hasOwn((await master(admin)).rows[0],'google_sub'));
 assert.deepEqual(await run(subject,{...base,id:old}),{status:400});
 assert.deepEqual(await run(subject,base,async()=>({ok:true,id:old,action:'forked'})),{status:502});
 assert.deepEqual(await read(id,subject),{status:404});
 assert.deepEqual(await run(subject),{status:200,id});
 assert.deepEqual(await run(subject,base,undefined,()=>Number('7654321000004999')),{status:200,id});
 assert.deepEqual(await read(id,subject),{status:200,settings:null,revision:0,canWrite:true});
 assert.deepEqual(await read(id,viewer),{status:200,settings:null,revision:0,canWrite:false});
 assert.deepEqual(await read(id,stranger),{status:404});
 assert.equal((await read(old,subject)).status,404);
 assert.equal((await read(old,admin)).canWrite,true);
 assert.equal((await read(id,admin)).canWrite,true);
 assert.equal((await query('SELECT jibunden_hearing.confirm_new_proposal($1,$2,$3) AS r',[viewer,pending,id])).rows[0].r,false);
 await assert.rejects(query('UPDATE jibunden_hearing.proposals SET owner_sub=$1 WHERE proposal_id=$2',[viewer,id]));
});

test('sheet accepts attribution only for the signed proposal ID in its validity window',async()=>{
 const vm=await import('node:vm');
 const {createHmac}=await import('node:crypto');
 const {signedUsageAudit}=await import('../prototypes/appliance-interview/db/register-proposal.mjs');
 const key='test-only-test-only-test-only-test-only';
 const usageId='12345678-abcd-4aaa-8aaa-000000000000';
 const time=1797960000000;
 const script=readFileSync(new URL('../gas/Code.gs',import.meta.url),'utf8');
 const verify=vm.runInNewContext(script+'\n_verifiedUsageId',{
   Date:{now:()=>time},
   PropertiesService:{getScriptProperties:()=>({getProperty:()=>key})},
   Utilities:{Charset:{UTF_8:'utf-8'},computeHmacSha256Signature:(text,key)=>Array.from(createHmac('sha256',key).update(text).digest())}
 });
 const usageAudit=signedUsageAudit(key,id,usageId,time);
 assert.equal(verify({id,usageAudit}),usageId);
 assert.equal(verify({id:'7654321000004322',usageAudit}),'');
 assert.equal(verify({id,usageAudit:{...usageAudit,usageId:'12345678-abcd-4aaa-8aaa-000000000001'}}),'');
 assert.equal(verify({id,usageAudit:signedUsageAudit(key,id,usageId,time-120001)}),'');
 assert.equal(verify({id,usageId}),'');
});

test('default server-generated proposal ID stays in the safe and reserved numeric range',async()=>{
 const result=await registerProposal({sub:subject,payload:base,query:async(sql,params)=>{
  assert.equal(params[0],subject);
  if(sql.includes('reserve_new_proposal')){
    assert.match(params[2],/^7\d{15}$/);
    assert.ok(Number.isSafeInteger(Number(params[2])));
    return {rows:[{id:params[2],usage_id:'12345678-abcd-4aaa-8aaa-000000000000'}]};
  }
  return {rows:[{ready:true}]};
 },send:async data=>({ok:true,id:data.id,action:'inserted'})});
 assert.equal(result.status,200);
});
