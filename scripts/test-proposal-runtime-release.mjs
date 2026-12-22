import {issueSession,COOKIE_NAME} from '../prototypes/appliance-interview/db/staff-session.mjs';
import {privateProposalCohortAllows} from '../server/proposal-cohort.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {makeRuntimeConfigHandler} from '../server/proposal-runtime.js';
const scope='https://test.invalid', host='test.invalid';
const env={VERCEL_ENV:'production',JIBUNDEN_PRIVATE_ROLLOUT:'all',JIBUNDEN_HEARING_ORIGIN:scope,JIBUNDEN_HEARING_PROPOSAL_SHEET_URL:'https://script.google.com/macros/s/synthetic-test/exec',
 JIBUNDEN_HEARING_DATABASE_URL:'postgresql://jibunden_hearing_runtime:synthetic@sample.aws.neon.tech/jibunden_interview',
 JIBUNDEN_HEARING_DATABASE_HOST:'sample.aws.neon.tech',JIBUNDEN_HEARING_LOG_SECRET:'L'.repeat(32),JIBUNDEN_HEARING_SESSION_SECRET:'S'.repeat(32)};
for(const name of ['PRIVATE_PROPOSALS','HEARING_DATABASE','PROPOSAL_HISTORY_INDEX','PROPOSAL_CALCULATION','PROPOSAL_UPDATE','PRIVATE_CREATION','PROPOSAL_PAYMENT_WRITE','CUSTOMER_MASTER'])env['JIBUNDEN_'+name]='enforce';
function read(overrides={}){
 let body;
 const res={setHeader(){},status(n){assert.equal(n,200);return this},send(s){body=s}};
 makeRuntimeConfigHandler({...env,...overrides})({method:'GET',headers:{host}},res);
 assert.doesNotMatch(body,/sample|synthetic|LLLL|SSSS/);
 return body;
}
test('protected route requires configured and separately scoped connections',()=>{
 assert.match(read(),/RoutingReady=true/);
 for(const changes of [{JIBUNDEN_HEARING_PROPOSAL_SHEET_URL:undefined},{JIBUNDEN_HEARING_LOG_SECRET:'short'},{JIBUNDEN_HEARING_SESSION_SECRET:undefined},{JIBUNDEN_HEARING_DATABASE_HOST:'wrong.aws.neon.tech'},{JIBUNDEN_HEARING_DATABASE_URL:env.JIBUNDEN_HEARING_DATABASE_URL.replace('jibunden_hearing_runtime','owner')}]){
  const body=read(changes);
  assert.match(body,/Index=true/);
  assert.match(body,/RoutingReady=false/);
 }
 assert.match(read({VERCEL_ENV:'preview'}),/Index=false/);
});

test('single-account deployment keeps the old mode for other sessions and denies mutations',()=>{
 const pilot='876543210123',other='876543210124';
 const settings={...env,JIBUNDEN_PRIVATE_ROLLOUT:'single-account',JIBUNDEN_PRIVATE_PILOT_SUB:pilot};
 const req=(sub,origin=scope)=>({method:'POST',headers:{host,origin,cookie:sub?COOKIE_NAME+'='+issueSession(sub,env.JIBUNDEN_HEARING_SESSION_SECRET):''}});
 assert.equal(privateProposalCohortAllows(req(pilot),settings),true);
 for(const r of [req(other),req(),req(pilot,'https://untrusted.invalid'),{method:'POST',headers:{host,origin:scope,cookie:COOKIE_NAME+'='+pilot}}])assert.equal(privateProposalCohortAllows(r,settings),false);
 assert.equal(privateProposalCohortAllows(req(pilot),{...settings,JIBUNDEN_PRIVATE_PILOT_SUB:undefined}),false);
 assert.match(read(settings),/Index=false/);
});
