import assert from 'node:assert/strict';
import test from 'node:test';
import {makeRuntimeConfigHandler} from '../server/proposal-runtime.js';
const scope='https://test.invalid', host='test.invalid';
const env={VERCEL_ENV:'production',JIBUNDEN_HEARING_ORIGIN:scope,JIBUNDEN_HEARING_PROPOSAL_SHEET_URL:'https://script.google.com/macros/s/synthetic-test/exec',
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
