import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import vm from 'node:vm';
import {createServer,request as httpRequest} from 'node:http';
import {once} from 'node:events';
import {makePrivateLedgerWorker} from '../owner-bridge-staging/private-ledger-worker.mjs';
import {makePaymentHandler} from '../server/proposal-payment.js';
import {PGlite} from '@electric-sql/pglite';
import {makePrivateCreateHandler} from '../server/proposal-create.js';
import {makeCalculationHandler} from '../server/proposal-calculation.js';
import {makeProposalUpdateHandler} from '../server/proposal-update.js';
import {makeCustomerMasterHandler} from '../server/customer-master.js';
import {COOKIE_NAME,issueSession} from '../prototypes/appliance-interview/db/staff-session.mjs';
const secret='synthetic-only-bridge-credential-12345678';
const env={VERCEL_ENV:'production',JIBUNDEN_HEARING_DATABASE:'enforce',JIBUNDEN_PRIVATE_CREATION:'enforce',
 JIBUNDEN_CUSTOMER_MASTER:'enforce',JIBUNDEN_PROPOSAL_CALCULATION:'enforce',JIBUNDEN_PROPOSAL_UPDATE:'enforce',JIBUNDEN_PROPOSAL_PAYMENT_WRITE:'enforce',
 JIBUNDEN_HEARING_ORIGIN:'https://fixture.example',JIBUNDEN_HEARING_PROPOSAL_SHEET_URL:'https://script.google.com/macros/s/FIXTURE/exec',
 JIBUNDEN_HEARING_LOG_SECRET:secret,JIBUNDEN_HEARING_SESSION_SECRET:'synthetic-only-cookie-credential-123456'};
const basedir=new URL('../prototypes/appliance-interview/db/',import.meta.url);
const user='1000001',other='1000002',suspended='1000003';
function syntheticSheet(header){
 const rows=[header];
 const store=(i,j,v)=>{rows[i]??=[];rows[i][j]=typeof v==='string'&&v.startsWith("'")?v.slice(1):v;};
 const read=(i,j)=>rows[i]?.[j]??'';
 return {rows,getLastRow:()=>rows.length,getLastColumn:()=>header.length,appendRow:x=>rows.push(x.map(v=>typeof v==='string'&&v.startsWith("'")?v.slice(1):v)),
  getRange(row,col,h=1,w=1){
   const vals=()=>Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>read(row+i-1,col+j-1)));
   return {getValues:vals,getDisplayValues:()=>vals().map(r=>r.map(String)),getFormula:()=>'',
    getValue:()=>read(row-1,col-1),getDisplayValue:()=>String(read(row-1,col-1)),
    setValue:v=>store(row-1,col-1,v),setValues:x=>x.forEach((r,i)=>r.forEach((v,j)=>store(row+i-1,col+j-1,v)))};
  }};
}
function fakeLedger(settings=env){
 const sheet=syntheticSheet(['提案ID','updated_at','author','proposal_name','customer_name','category','monthly_bill','monthly_usage','json_data','aiClosingComment']);
 const log=syntheticSheet(['タイムスタンプ','使用者ID','使用者','取得元','操作内容','提案名','顧客名','区分','提案ID','行番号']);
 const vmState=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:n=>settings[n]})},
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},SpreadsheetApp:{flush(){}},console,
  Utilities:{Charset:{UTF_8:'UTF_8'},formatDate:()=> '2026-12-23 07:10:00',
   computeHmacSha256Signature:(m,s)=>Array.from(createHmac('sha256',s).update(m).digest())},
  ContentService:{createTextOutput(text){return {text,getContent:()=>text,setMimeType(){return this;}};},MimeType:{JSON:'JSON'}}});
 vm.runInContext(readFileSync(new URL('../gas/Code.gs',import.meta.url),'utf8'),vmState);
 vmState._sheet=()=>sheet;vmState._logSheet=()=>log;
 return {sheet,log,vmState,fetcher:async(url,opts)=>({ok:true,json:async()=>JSON.parse(vmState.doPost({postData:{contents:opts.body}}).text)})};
}
function httpCalls(routes){
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1');
   const fn=routes.get(url.pathname);
   if(!fn){res.writeHead(404).end();return;}
   const pieces=[];for await (const chunk of req)pieces.push(chunk);
   const input={headers:req.headers,method:req.method,query:Object.fromEntries(url.searchParams),
    body:pieces.length?Buffer.concat(pieces).toString('utf8'):undefined};
   const output={setHeader:(k,v)=>res.setHeader(k,v),status(code){res.statusCode=code;return this;},
    json(body){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));}};
   await fn(input,output);
  }catch{res.statusCode=500;res.end('{}');}
 });
 server.listen(0,'127.0.0.1');
 const ready=once(server,'listening');
 return {close:()=>new Promise((ok,reject)=>server.close(e=>e?reject(e):ok())),
  async call(handler,{sub=user,method='GET',query={},body,action,extra={}}={}){
   await ready;
   const path=[...routes.entries()].find(([,fn])=>fn===handler)?.[0];
   const suffix=new URLSearchParams(query).toString();
   const headers={host:'fixture.example',origin:env.JIBUNDEN_HEARING_ORIGIN,'sec-fetch-site':'same-origin','content-type':'application/json',...extra};
   if(sub)headers.cookie=COOKIE_NAME+'='+issueSession(sub,env.JIBUNDEN_HEARING_SESSION_SECRET);
   if(action)headers['x-jibunden-action']=action;
   return new Promise((resolve,reject)=>{
    const sent=httpRequest({hostname:'127.0.0.1',port:server.address().port,path:path+(suffix?'?'+suffix:''),method,headers},response=>{
     const received=[];response.on('data',part=>received.push(part));response.on('error',reject);
     response.on('end',()=>{try{
      assert.match(response.headers['cache-control']??'',/no-store/);
      const resultHeaders={...response.headers,'X-Customer-Write-Context':response.headers['x-customer-write-context']};
      resolve({code:response.statusCode,body:JSON.parse(Buffer.concat(received)),headers:resultHeaders});
     }catch(e){reject(e);}});
    });
    sent.on('error',reject);if(body!==undefined)sent.write(JSON.stringify(body));sent.end();
   });
  }};
}
test('isolated HTTP create/read/update/payment and assigned-only customer profile',async()=>{
 const empty=new PGlite();let clone;
 try{await empty.exec('CREATE DATABASE jibunden_interview');clone=await empty.dumpDataDir();}finally{await empty.close();}
 let transport;
 const db=new PGlite({database:'jibunden_interview',loadDataDir:clone});
 try{
  await db.exec('CREATE ROLE jibunden_hearing_runtime NOINHERIT');
  for(const migration of ['migration.sql','migration.proposal-registration.sql','migration.customer-master.sql']){
   await db.exec(readFileSync(new URL(migration,basedir),'utf8'));
  }
  await db.exec(`GRANT USAGE ON SCHEMA jibunden_hearing TO jibunden_hearing_runtime;
   GRANT SELECT ON jibunden_hearing.proposals,jibunden_hearing.access_grants TO jibunden_hearing_runtime;
   GRANT SELECT(google_sub,status,role) ON public.staff_registry TO jibunden_hearing_runtime;`);
  for(const [sub,status,readAll] of [[user,'approved',false],[other,'approved',true],[suspended,'suspended',false]]){
   await db.query('INSERT INTO public.staff_registry(google_sub,status,can_read_all_proposals) VALUES ($1,$2,$3)',[sub,status,readAll]);
  }
  await db.exec('SET ROLE jibunden_hearing_runtime');
  const {sheet,log,fetcher}=fakeLedger(),pool=async()=>({query:async(...args)=>{const result=await db.query(...args);return {...result,rowCount:result.rows.length};}});
  let seeded=7000000000000000;
  const create=makePrivateCreateHandler({env,pool,fetcher,newId:()=>++seeded});
  const read=makeCalculationHandler({env,pool,fetcher});
  const update=makeProposalUpdateHandler({env,pool,fetcher});
  const profile=makeCustomerMasterHandler({env,pool});
  const pay=makePaymentHandler({env,pool,fetcher});
  transport=httpCalls(new Map([['/api/proposal-create',create],['/api/proposal-update',update],
    ['/api/proposal-calculation',read],['/api/customer-master',profile],['/api/proposal-payment',pay]]));
  const {call}=transport;
  const data={method:'POST',action:'proposal-create',body:{requestId:'1000000000001',calculation:{sk:7.2,ck:280}}};
  assert.equal((await call(create,{...data,sub:suspended})).code,403);
  assert.equal(sheet.rows.length,1);
  const made=await call(create,data);
  assert.equal(made.code,200,JSON.stringify(made.body));const id=made.body.id;
  assert.deepEqual((await call(create,data)).body,{ok:true,id});
  const change={...data,body:{...data.body,calculation:{sk:7.2,ck:999}}};
  assert.equal((await call(create,change)).code,409);
  assert.equal(sheet.rows.length,2);assert.equal(log.rows.length,2);
  assert.match(log.rows[1][1],/^[a-f0-9-]{36}$/);
  assert.equal(sheet.rows[1][4],'');
  const before=await call(read,{query:{id}});
  assert.equal(before.code,200,JSON.stringify(before.body));assert.equal(before.body.calculation.ck,280);
  assert.equal((await call(read,{sub:other,query:{id}})).code,200);
  // Historical row: even an approved shared-viewer with an old grant cannot open it.
  const older='900000000000123';
  await db.exec('RESET ROLE');
  await db.query('INSERT INTO jibunden_hearing.proposals VALUES ($1,$2)',[older,user]);
  await db.query('INSERT INTO jibunden_hearing.access_grants VALUES ($1,$2,false)',[older,other]);
  await db.exec('SET ROLE jibunden_hearing_runtime');
  sheet.appendRow([older,'2026-12-01 12:00:00','架空担当','旧架空提案','','','','',JSON.stringify({id:Number(older),ck:267,sk:7.272,salePrice:0,proposalMode:'pv_only',saleMode:'post_fit'}),'']);
  assert.equal((await call(read,{sub:other,query:{id:older}})).code,404);
  const ownOlder=await call(read,{query:{id:older}});
  assert.equal(ownOlder.code,200);
  assert.equal(ownOlder.body.calculation.ck,267);
  assert.equal(ownOlder.body.calculation.salePrice,0);
  assert.equal(ownOlder.body.calculation.proposalMode,'pv_only');
  const oldEdit={method:'POST',action:'proposal-update',body:{id:older,revision:ownOlder.body.revision,calculation:{sub:10}}};
  assert.equal((await call(update,{...oldEdit,sub:other})).code,404);
  assert.equal((await call(update,oldEdit)).code,200);
  const oldRestored=(await call(read,{query:{id:older}})).body.calculation;
  assert.equal(oldRestored.ck,267);
  assert.equal(oldRestored.salePrice,0);
  assert.equal(oldRestored.sub,10);
  assert.equal((await db.query('SELECT jibunden_customer.can_read_proposal($1,$2) AS ok',[older,other])).rows[0].ok,false);

  const edit={method:'POST',action:'proposal-update',body:{id,revision:before.body.revision,calculation:{ck:290}}};
  assert.equal((await call(update,{...edit,sub:other})).code,404);
  const saved=await call(update,edit);
  assert.equal(saved.code,200,JSON.stringify(saved.body));
  assert.equal((await call(update,edit)).code,409);
  const afterEdit=(await call(read,{query:{id}})).body;
  assert.equal(afterEdit.calculation.ck,290);
  const payment={method:'POST',action:'payment-save',body:{id,revision:afterEdit.revision,
    paymentPlan:{version:1,selectedPayment:'cash',mode:'manual',lender:'manual',inputs:{'po-cost':'290','po-lender':'manual'}}}};
  assert.equal((await call(pay,{...payment,sub:other})).code,404);
  assert.equal((await call(pay,payment)).code,200);
  assert.equal((await call(read,{query:{id}})).body.calculation.paymentPlan.inputs['po-cost'],290);
  const scope=(await call(profile,{query:{id}})).headers['X-Customer-Write-Context'];
  assert.match(scope,/^[a-zA-Z0-9_-]{43}$/);
  const customer={query:{id},method:'PUT',body:{revision:0,recipientName:'架空 試験',address:'架空県見本町'},extra:{'x-customer-write-context':scope}};
  assert.equal((await call(profile,customer)).code,200);
  assert.equal((await call(profile,{query:{id}})).body.address,'架空県見本町');
  assert.deepEqual((await call(profile,{sub:other,query:{id,view:'access'}})).body,{ok:true,canView:false,canWrite:false});
  assert.equal((await call(profile,{sub:other,query:{id}})).code,404);
  assert.deepEqual((await call(profile,{query:{id,view:'recipient-slide'}})).body,{ok:true,recipientName:'架空 試験'});
  assert.doesNotMatch(JSON.stringify(sheet.rows),/架空 試験|架空県見本町/);
 }finally{if(transport)await transport.close();await db.close();}
});

test('private owner workbook trial performs verified HTTP read, save, and fresh readback',async()=>{
 const empty=new PGlite();let clone;
 try{await empty.exec('CREATE DATABASE jibunden_interview');clone=await empty.dumpDataDir();}finally{await empty.close();}
 const db=new PGlite({database:'jibunden_interview',loadDataDir:clone});
 let transport;
 try{
  await db.exec('CREATE ROLE jibunden_hearing_runtime NOINHERIT');
  for(const migration of ['migration.sql','migration.proposal-registration.sql','migration.customer-master.sql'])
   await db.exec(readFileSync(new URL(migration,basedir),'utf8'));
  await db.exec(readFileSync(new URL('../owner-bridge-staging/ledger-transport.sql',import.meta.url),'utf8'));
  await db.exec(`GRANT USAGE ON SCHEMA jibunden_hearing TO jibunden_hearing_runtime;
   GRANT SELECT ON jibunden_hearing.proposals,jibunden_hearing.access_grants TO jibunden_hearing_runtime;
   GRANT SELECT(google_sub,status,role) ON public.staff_registry TO jibunden_hearing_runtime;`);
  await db.query("INSERT INTO public.staff_registry(google_sub,status,role) VALUES ($1,'approved','admin'),($2,'approved','staff')",[user,other]);
  const id='991000000000001';
  await db.query('INSERT INTO jibunden_hearing.proposals VALUES ($1,$2)',[id,user]);
  await db.exec('SET ROLE jibunden_hearing_runtime');
  const token='s'.repeat(43);
  const settings={...env,JIBUNDEN_HEARING_PROPOSAL_SHEET_URL:undefined,JIBUNDEN_LEDGER_TRANSPORT:'owner-pull',
   JIBUNDEN_PRIVATE_ROLLOUT:'single-account',JIBUNDEN_OWNER_INDEX_TRIAL:'enforce',JIBUNDEN_OWNER_PROPOSAL_TRIAL:'enforce',
   JIBUNDEN_OWNER_TRIAL_PROPOSAL_ID:id,JIBUNDEN_OWNER_TRIAL_WORKBOOK_ID:'synthetic-workbook',JIBUNDEN_OWNER_PULL_ENABLED:'enforce',
   JIBUNDEN_LEDGER_WORKER_TOKEN:token};
  const {sheet,vmState}=fakeLedger(settings);
  sheet.appendRow([id,'2026-12-01 12:00:00','架空担当','架空提案','','','','',JSON.stringify({id:Number(id),ck:267,sk:7.272,salePrice:0,cn:'試験秘密',address:'試験住所'}),'']);
  vmState.SpreadsheetApp.getActiveSpreadsheet=()=>({getId:()=> 'synthetic-workbook'});
  for(const asset of ['OwnerCalculationProjection.gs','OwnerLedgerPull.gs'])
   vm.runInContext(readFileSync(new URL('../owner-bridge-staging/'+asset,import.meta.url),'utf8'),vmState);
  const pool=async()=>({query:async(...args)=>{const result=await db.query(...args);return {...result,rowCount:result.rows.length};}});
  const refuseLegacy=()=>{assert.fail('must not call a public Google endpoint');};
  const read=makeCalculationHandler({env:settings,pool,fetcher:refuseLegacy});
  const update=makeProposalUpdateHandler({env:settings,pool,fetcher:refuseLegacy});
  const worker=makePrivateLedgerWorker({env:settings,pool});
  transport=httpCalls(new Map([['/api/proposal-calculation',read],['/api/proposal-update',update],['/api/private-ledger-worker',worker]]));
  const {call}=transport;
  const workerCall=(body)=>call(worker,{sub:null,method:'POST',body,extra:{authorization:'Bearer '+token}});
  async function work(){
   const claim=await workerCall({operation:'claim'});assert.ok(claim.body.job,JSON.stringify(claim.body));
   let completion;
   vmState.UrlFetchApp={fetch(_url,opts){
    const req=JSON.parse(opts.payload);
    if(req.operation==='complete')completion=req;
    return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(claim.body)};
   }};
   vmState.runOwnerLedgerWorker_();
   assert.ok(completion);
   assert.doesNotMatch(JSON.stringify(completion),/試験秘密|試験住所/);
   assert.equal((await workerCall(completion)).code,200);
   assert.equal((await workerCall(completion)).code,409);
  }
  const waiting=await call(read,{query:{id}});assert.equal(waiting.code,202);
  const job=waiting.body.job;assert.equal((await call(read,{sub:other,query:{id,job}})).code,404);
  assert.equal((await call(read,{query:{id,job}})).code,202);
  await work();
  const before=await call(read,{query:{id,job}});assert.equal(before.code,200);assert.equal(before.body.calculation.ck,267);
  const save={method:'POST',action:'proposal-update',body:{id,revision:before.body.revision,calculation:{ck:278}}};
  const pending=await call(update,save);assert.equal(pending.code,202);const saveJob=pending.body.job;
  assert.notEqual(saveJob,job);
  assert.equal(JSON.parse(sheet.rows[1][8]).ck,267);
  assert.equal((await call(update,{...save,query:{job:saveJob},body:{...save.body,calculation:{ck:999}}})).code,404);
  await work();
  assert.equal((await call(update,{...save,query:{job:saveJob}})).code,200);
  assert.equal((await call(update,save)).body.job,saveJob);
  const fresh=await call(read,{query:{id}});assert.notEqual(fresh.body.job,job);await work();
  const after=await call(read,{query:{id,job:fresh.body.job}});
  assert.equal(after.body.calculation.ck,278);assert.equal(after.body.calculation.salePrice,0);
  assert.equal(after.body.calculation.sk,7.272);assert.equal(JSON.parse(sheet.rows[1][8]).address,'試験住所');
 }finally{if(transport)await transport.close();await db.close();}
});
