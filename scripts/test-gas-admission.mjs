import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {bridgeAdmission} from '../server/bridge-admission.js';
const src=await readFile(new URL('../gas/Code.gs',import.meta.url),'utf8');
test('protected ledger rejects unsigned traffic before touching the shared lock',()=>{
 const secret='synthetic-test-bridge-key-long-enough-not-real';let locks=0;
 const ctx={PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='JIBUNDEN_HEARING_LOG_SECRET'?secret:k==='JIBUNDEN_CANONICAL_PROTECTED_ONLY'?'enforce':null})},
 ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
 Utilities:{Charset:{UTF_8:'utf8'},computeHmacSha256Signature:(s,k)=>[...createHmac('sha256',k).update(s).digest()]},
 LockService:{getScriptLock:()=>{locks++;return {waitLock(){},releaseLock(){}}}}};
 vm.createContext(ctx);vm.runInContext(src,ctx);
 const send=d=>ctx.doPost({postData:{contents:JSON.stringify(d)}});
 const action='verifiedProposalCalculation',time=String(Date.now());
 for(const data of [{action,time},{action,time,bridgeProof:'a'.repeat(64)},{action:'wrong',time,bridgeProof:bridgeAdmission(secret,action,time)},null])assert.equal(send(data).ok,false);
 assert.equal(ctx.doGet({parameter:{action:'ping'}}).ok,false);
 assert.equal(locks,0);
 assert.equal(send({action,time,bridgeProof:bridgeAdmission(secret,action,time)}).ok,false);
 assert.equal(locks,1);
});
