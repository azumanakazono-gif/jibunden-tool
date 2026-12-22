import test from 'node:test';
import assert from 'node:assert/strict';
import {makePrivateLedgerWorker} from './private-ledger-worker.mjs';
const token='synthetic_owner_worker_token_not_a_live_key_1234';
const env={VERCEL_ENV:'production',JIBUNDEN_LEDGER_TRANSPORT:'owner-pull',JIBUNDEN_LEDGER_WORKER_TOKEN:token};
const id='00000000-0000-4000-8000-000000000001',lease='00000000-0000-4000-8000-000000000002';
let calls=[];
const pool=async()=>({query:async(sql,args)=>{calls.push([sql,args]);return {rows:sql.includes('claim')?[{id,lease,action:'verifiedProposalIndex'}]:[{completed:false}]};}});
async function call({headers={},body={operation:'claim'},method='POST',envs=env}={}){
 let response;
 const f=makePrivateLedgerWorker({env:envs,pool});
 await f({method,headers:{'content-type':'application/json',...headers},body},{setHeader(){},status(s){return {json(d){response={s,d};}};}});
 return response;
}
test('disabled transport and untrusted callers cannot see or mutate jobs',async()=>{
 calls=[];
 assert.equal((await call()).s,404);
 assert.equal((await call({headers:{authorization:'Bearer '+'z'.repeat(token.length)}})).s,404);
 assert.equal((await call({headers:{authorization:'Bearer '+token},envs:{...env,VERCEL_ENV:'preview'}})).s,404);
 assert.equal(calls.length,0);
});
test('worker gets only claim and lease-constrained completion, never an admin export',async()=>{
 calls=[];const headers={authorization:'Bearer '+token};
 assert.deepEqual((await call({headers})).d,{ok:true,job:{id,lease,action:'verifiedProposalIndex'}});
 assert.equal((await call({headers,body:{operation:'list'}})).s,400);
 assert.equal((await call({headers,body:{operation:'complete',id,lease:'wrong',result:{ok:true}}})).s,400);
 assert.equal((await call({headers,body:{operation:'complete',id,lease,result:{ok:true}}})).s,409);
 assert.equal(calls.length,2);
});
