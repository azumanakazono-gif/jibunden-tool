import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import handler from '../api/interview-settings-preview.js';
import { COOKIE_NAME, issueSession } from '../prototypes/appliance-interview/db/staff-session.mjs';
if (process.env.HEARING_DB_SMOKE_ONCE !== '1' || process.env.VERCEL_ENV !== 'preview' ||
    process.env.VERCEL_GIT_COMMIT_REF !== 'prototype/appliance-interview-20261221') process.exit(0);
const origin=process.env.JIBUNDEN_HEARING_PREVIEW_ORIGIN;
const uri=new URL(process.env.JIBUNDEN_HEARING_DATABASE_URL);
assert.equal(uri.pathname,'/jibunden_interview_preview');
assert.equal(uri.username,'jibunden_hearing_preview_runtime');
assert.equal(uri.hostname,'ep-patient-water-b3blt2q3-pooler.c-4.ap-southeast-1.aws.neon.tech');
process.env.JIBUNDEN_STAFF_SESSION_SECRET=randomBytes(48).toString('hex');
const state={version:1,active:'winter',
 monthly:{summer:{value:400,unknown:false},winter:{value:500,unknown:false},mid:{value:300,unknown:false}},
 devices:[],trial:null,battery:{enabled:true,a2:true,capacity:6.8,power:5.5,eff:90,from:'17'}};
const owner='999999990001',viewer='999999990002',outsider='999999990003',pending='999999990004';
async function call(method,subject,body,id='990001'){
  const headers={host:new URL(origin).host,origin,'content-type':'application/json'};
  if(subject) headers.cookie=COOKIE_NAME+'='+issueSession(subject, process.env.JIBUNDEN_STAFF_SESSION_SECRET);
  let status,data;
  const res={setHeader(){}, status(code){status=code;return this;}, json(json){data=json;return this;}};
  await handler({method,headers,body,query:{id}},res);
  return {status,data};
}
try {
  assert.equal((await call('GET',null)).status,401);
  const first=await call('GET',owner);
  assert.equal(first.status,200); assert.equal(first.data.revision,0);
  const saved=await call('PUT',owner,{settings:state,revision:0});
  assert.equal(saved.status,200); assert.equal(saved.data.revision,1);
  const reopened=await call('GET',owner);
  assert.equal(reopened.status,200); assert.equal(reopened.data.revision,1);
  assert.deepEqual(reopened.data.settings,state);
  const openedBySharedStaff=await call('GET',viewer);
  assert.equal(openedBySharedStaff.status,200); assert.deepEqual(openedBySharedStaff.data.settings,state);
  assert.equal((await call('PUT',viewer,{settings:state,revision:1})).status,404);
  assert.equal((await call('GET',outsider)).status,404);
  assert.equal((await call('PUT',pending,{settings:state,revision:1})).status,404);
  assert.equal((await call('PUT',owner,{settings:state,revision:0})).status,409);
  const after=await call('GET',owner);
  assert.equal(after.status,200); assert.equal(after.data.revision,1); assert.deepEqual(after.data.settings,state);
  console.log('HEARING_DB_SMOKE PASS: live round-trip, shared read, unauthorized rejection, stale revision protection');
  process.exit(0);
} catch (err) {
  console.error('HEARING_DB_SMOKE FAIL',err?.code??'unexpected',err?.actual??'',err?.expected??'');
  process.exit(1);
}
