import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {enrollmentEnabled,enrollmentCodeHash,requestStaffEnrollment} from '../prototypes/appliance-interview/db/enrollment.mjs';
import login from '../api/interview-login.js';

const code='a'.repeat(32); // deterministic test fixture, never a real invitation
const identity={verified:true,email_verified:true,sub:'1234567',email:'STAFF@EXAMPLE.TEST'};

test('default-off and production-only selection',()=>{
 assert.equal(enrollmentEnabled({VERCEL_ENV:'production'}),false);
 assert.equal(enrollmentEnabled({VERCEL_ENV:'preview',JIBUNDEN_HEARING_ENROLLMENT:'enforce'}),false);
 assert.equal(enrollmentEnabled({VERCEL_ENV:'production',JIBUNDEN_HEARING_ENROLLMENT:'enforce'}),true);
});
test('provider-verified immutable subject and email, never browser-supplied email; code is hashed',async()=>{
 const calls=[];
 const q=async (...a)=>{calls.push(a);return {rows:[{pending:true}]};};
 assert.equal(await requestStaffEnrollment(q,{...identity,verified:false},code),false);
 assert.equal(await requestStaffEnrollment(q,{...identity,email_verified:false},code),false);
 assert.equal(await requestStaffEnrollment(q,{...identity,sub:'garbage'},code),false);
 assert.equal(await requestStaffEnrollment(q,{...identity,email:'none'},code),false);
 assert.equal(calls.length,0);
 assert.equal(await requestStaffEnrollment(q,identity,code.toUpperCase()),true);
 const [sql,args]=calls[0];
 assert.match(sql,/request_staff_enrollment\(\$1,\$2,\$3\)/);
 assert.deepEqual(args.slice(0,2),['1234567','staff@example.test']);
 assert.equal(args[2].length,32);
 assert.equal(args[2].includes(Buffer.from(code)),false);
 assert.deepEqual(args[2],enrollmentCodeHash(code));
 assert.equal(enrollmentCodeHash('x'),null);
});
test('approval endpoint off by default; isolated database migration and no public role grants',async()=>{
 const response={headers:{},setHeader(k,v){this.headers[k]=v;},status(status){this.code=status;return this;},json(body){this.body=body;return this;}};
 await login({method:'GET',headers:{}},response);
 assert.equal(response.code,404);
 const dir=new URL('../prototypes/appliance-interview/',import.meta.url);
 const sql=readFileSync(new URL('db/migration.enrollment.sql',dir),'utf8');
 assert.match(sql,/current_database\(\) <> 'jibunden_interview'/);
 assert.match(sql,/SECURITY DEFINER SET search_path=pg_catalog,pg_temp/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION .* TO jibunden_hearing_runtime/);
 assert.doesNotMatch(sql,/INSERT INTO public\.staff_registry|INSERT INTO jibunden_hearing\.(proposals|access_grants)/);
 const pilot=readFileSync(new URL('staff-pilot.js',dir),'utf8')+readFileSync(new URL('staff-pilot.html',dir),'utf8');
 assert.match(pilot,/991000000000000/);
 assert.doesNotMatch(pilot,/GAS|localStorage|google\.com\/macros|fetch\(/);
});
