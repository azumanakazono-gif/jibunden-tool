import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {ownerIndexEnabled,readOwnerIndex} from './owner-index.mjs';
import {sanitizeIndexResult} from './private-ledger-worker.mjs';
const job='00000000-0000-4000-8000-000000000001';
test('index is gated, scoped to the originating identity, and polls an opaque queue handle',async()=>{
 const env={VERCEL_ENV:'production',JIBUNDEN_LEDGER_TRANSPORT:'owner-pull',JIBUNDEN_OWNER_INDEX_TRIAL:'enforce',JIBUNDEN_LEDGER_WORKER_TOKEN:'t'.repeat(43)};
 assert.equal(ownerIndexEnabled(env),true);
 assert.equal(ownerIndexEnabled({...env,VERCEL_ENV:'preview'}),false);
 const db={query:async(sql,args)=>({rows:sql.includes('queue')?[{id:job}]:(args[0]==='owner'?[{finished:true,result:{rows:[]}}]:[])})};
 assert.deepEqual(await readOwnerIndex({db,sub:'owner',payload:{}}),{status:202,job});
 assert.deepEqual(await readOwnerIndex({db,sub:'owner',job}),{status:200,data:{rows:[]}});
 assert.deepEqual(await readOwnerIndex({db,sub:'outsider',job}),{status:404});
 assert.deepEqual(await readOwnerIndex({db,sub:'owner',job:[job]}),{status:400});
 assert.deepEqual(sanitizeIndexResult({ok:true,rows:[{id:'123456',category:'pv',customerName:'非公開名',updatedAt:'2026-12-23 08:00:00'}]}),{ok:true,rows:[{id:'123456',category:'pv',updatedAt:'2026-12-23 08:00:00'}]});
});
test('pending index stays on the authenticated origin and becomes available once',async()=>{
 const code=await readFile(new URL('../prototypes/appliance-interview/private-history-client.js',import.meta.url),'utf8');
 const scope={window:{}, AbortController}; vm.runInNewContext(code,scope);
 const seen=[];
 const client=scope.window.JibundenPrivateHistory.createPrivateHistoryClient({wait:async()=>{},fetcher:async(path,init)=>{
  seen.push(path);assert.equal(init.credentials,'same-origin');
  return seen.length===1?{status:202,ok:true,json:async()=>({pending:true,job,redirect:'https://not-used.invalid'})}:
   {status:200,ok:true,json:async()=>({rows:[{id:'123456',category:'pv'}]})};
 }});
 assert.equal((await client.index()).length,1);
 assert.deepEqual(seen,['/api/proposal-history-index','/api/proposal-history-index?job='+job]);
});
test('bound worker will not run in the wrong workbook or handle a raw calculation',async()=>{
 const code=await readFile(new URL('./OwnerLedgerPull.gs',import.meta.url),'utf8');
 let workbook='wrong',fetches=0,handled=0,action='verifiedProposalCalculation';
 const ctx={JSON,console,PropertiesService:{getScriptProperties:()=>({getProperty:(k)=>({JIBUNDEN_OWNER_PULL_ENABLED:'enforce',JIBUNDEN_LEDGER_WORKER_TOKEN:'a'.repeat(43),JIBUNDEN_OWNER_TRIAL_WORKBOOK_ID:'synthetic-book'}[k])})},
  SpreadsheetApp:{getActiveSpreadsheet:()=>({getId:()=>workbook})},
  UrlFetchApp:{fetch:()=>{fetches++;return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({ok:true,job:{id:job,lease:job,payload:{action}}})};}},
  doPost:()=>{handled++;return {getContent:()=>JSON.stringify({ok:true,rows:[]})};}};
 vm.runInNewContext(code,ctx);ctx.runOwnerLedgerWorker_();
 assert.equal(fetches,0);
 workbook='synthetic-book';ctx.runOwnerLedgerWorker_();assert.equal(fetches,1);assert.equal(handled,0);
 action='verifiedProposalIndex';ctx.runOwnerLedgerWorker_();assert.equal(fetches,3);assert.equal(handled,1);
});
