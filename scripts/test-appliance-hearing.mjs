import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {DB_NAME,DB_ROLE,hearingDatabaseEnabled,trustedRequest} from '../prototypes/appliance-interview/db/config.mjs';
import {hearingOperation} from '../prototypes/appliance-interview/db/store.mjs';
import {issueSession,setSessionCookie,readSession,readCookieHeader,COOKIE_NAME} from '../prototypes/appliance-interview/db/staff-session.mjs';
import settingsHandler from '../api/interview-settings.js';
import loginHandler from '../api/interview-login.js';

const read=rel=>readFileSync(new URL('../'+rel,import.meta.url),'utf8');
const main=read('index.html');
const dir='prototypes/appliance-interview/';
const ui=read(dir+'index.html');
const slots=['summer','winter','mid'];
const blank={value:null,unknown:false};
const data={version:1,active:'winter',monthly:Object.fromEntries(slots.map(k=>[k,{...blank}])),trial:null,devices:[],
 battery:{enabled:true,a2:true,capacity:null,power:3,eff:90,from:'17'}};
const secret='test-only-session-fixture-not-a-live-secret';
const sub='1234567890';
const bodyResponse=()=>{
 const response={headers:{},setHeader(k,v){this.headers[k]=v;},status(status){this.code=status;return this;},json(body){this.body=body;return this;}};
 return response;
};

test('living room and EcoCute defaults, other rooms are not pre-filled',()=>{
 const match=ui.match(/const (?:acDefaultTatami|primarySchedules|livingDefaultTatami)[^;]*;/g);
 assert.ok(match?.length);
 assert.match(ui,/['"]12['"]/);
 const decl=ui.match(/const primarySchedules=([^;]+);/);
 assert.ok(decl);
 const d=JSON.parse(JSON.stringify(vm.runInNewContext('('+decl[1]+')')));
 assert.deepEqual(d.water,[2,3,7,false]);
 assert.deepEqual(d.living,[17,5,7,false]);
 assert.match(ui,/リビング/);
 assert.match(read(dir+'child-bridge.js'),/\.tatami'\)\.value=saved\.tatami/);
 assert.match(read(dir+'child-bridge.js'),/fields\(q\('\.grid'\),q\('\.cardtop \.move'\),saved\.first\)/);
});

test('only a verified enabled production host can use protected DB routes',async()=>{
 const stage={VERCEL_ENV:'preview',JIBUNDEN_HEARING_DATABASE:'enforce',JIBUNDEN_HEARING_ORIGIN:'https://tool.example.test'};
 assert.equal(hearingDatabaseEnabled(stage),false);
 assert.equal(hearingDatabaseEnabled({...stage,VERCEL_ENV:'production',JIBUNDEN_HEARING_DATABASE:''}),false);
 assert.equal(hearingDatabaseEnabled({...stage,VERCEL_ENV:'production'}),true);
 const req={method:'PUT',headers:{host:'tool.example.test',origin:stage.JIBUNDEN_HEARING_ORIGIN}};
 assert.equal(trustedRequest(req,stage),true);
 assert.equal(trustedRequest({...req,headers:{...req.headers,origin:'https://elsewhere.example.test'}},stage),false);
 assert.equal(trustedRequest({...req,headers:{...req.headers,host:'elsewhere.example.test'}},stage),false);
 const keys=['VERCEL_ENV','JIBUNDEN_HEARING_DATABASE','JIBUNDEN_HEARING_ORIGIN','JIBUNDEN_HEARING_SESSION_SECRET'];
 const original=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try{
  Object.assign(process.env,stage);
  let response=bodyResponse();
  await settingsHandler(req,response);
  assert.equal(response.code,404);
  response=bodyResponse();
  await loginHandler({method:'GET',headers:req.headers},response);
  assert.equal(response.code,404);
  Object.assign(process.env,{VERCEL_ENV:'production',JIBUNDEN_HEARING_SESSION_SECRET:secret});
  response=bodyResponse();
  await settingsHandler(req,response);
  assert.equal(response.code,401);
  response=bodyResponse();
  await settingsHandler({...req,headers:{...req.headers,origin:'https://elsewhere.example.test'}},response);
  assert.equal(response.code,403);
 }finally{for(const [k,v] of Object.entries(original)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});

test('production sessions use a dedicated host-only secure cookie and expire',()=>{
 const now=Date.now();
 const token=issueSession(sub,secret,now);
 assert.equal(readSession(token,secret,now),sub);
 assert.equal(readSession(token,secret,now+86400000),null);
 assert.equal(readSession(token,secret.replace('fixture','changed'),now),null);
 const res=bodyResponse();
 setSessionCookie(res,token);
 assert.match(COOKIE_NAME,/^__Host-/);
 assert.match(res.headers['Set-Cookie'],/Path=\/; Max-Age=86400; HttpOnly; Secure; SameSite=Lax$/);
 assert.doesNotMatch(res.headers['Set-Cookie'],/Domain=/i);
 assert.equal(readCookieHeader('some=x; '+res.headers['Set-Cookie']),token);
});

test('only structured hearing fields travel to protected DB; requests carry identity and compare revision',async()=>{
 const calls=[];
 const dirty={...data,proposalName:'架空',csvRaw:'not-stored',notes:'not-stored'};
 let response=await hearingOperation(async (...args)=>{
  calls.push(args);
  return {rows:[{allowed:true,revision:4}]};
 },{method:'PUT',id:'12',sub,revision:3,settings:dirty});
 assert.deepEqual(response,{status:200,revision:4});
 const [write,parameters]=calls[0];
 assert.match(write,/JOIN public\.staff_registry/);
 assert.match(write,/g\.can_write/);
 assert.match(write,/WHERE s\.revision=\$4/);
 const stored=JSON.parse(parameters[2]);
 assert.equal(parameters[1],sub);
 assert.equal(parameters[3],3);
 assert.deepEqual(stored,data);
 const stub=(r)=>async ()=>r;
 assert.equal((await hearingOperation(stub({rows:[{allowed:false,revision:null}]}),{method:'PUT',id:'12',sub,revision:3,settings:data})).status,404);
 assert.equal((await hearingOperation(stub({rows:[{allowed:true,revision:null}]}),{method:'PUT',id:'12',sub,revision:3,settings:data})).status,409);
 response=await hearingOperation(stub({rowCount:1,rows:[{settings:data,revision:3,can_write:false}]}),{method:'GET',id:'12',sub});
 assert.deepEqual(response,{status:200,settings:data,revision:3,canWrite:false});
});

test('legacy proposal save remains active while explicitly stripping appliance schedules',async()=>{
 const decl=main.match(/^function syncCustomerToSheet\(entry,registration=null\) \{[\s\S]*?^\}/m);
 assert.ok(decl);
 let body;
 const scope={RETAILER_TRIAL:false,GAS_SHEET_ENDPOINT:'https://sheet.example.test',navigator:{onLine:true},
  _nowJst:()=>'',_toNum:Number,localStorage:{getItem:()=>''},fetch:async(_url,options)=>{body=JSON.parse(options.body);return {ok:true,json:async()=>({ok:true})};},
  Blob,console};
 const sync=vm.runInNewContext(decl[0]+';syncCustomerToSheet',scope);
 assert.equal(await sync({id:12,cn:'架空',proposalMode:'pv',mb:300,applianceInterview:data}),true);
 assert.deepEqual(JSON.parse(body.json_data),{id:12,cn:'架空',proposalMode:'pv',mb:300});
});

test('production patch does not carry preview endpoints and SQL refuses other databases',()=>{
 assert.doesNotMatch(main,/cloud-preview\.js/);
 const login=read('api/interview-login.js'),sql=read(dir+'db/migration.sql'),pool=read(dir+'db/pool.mjs');
 assert.doesNotMatch(login,/request_preview_staff|PILOT_EMAIL/);
 assert.ok(sql.includes("current_database()<>'"+DB_NAME+"'"));
 assert.match(pool,/JIBUNDEN_HEARING_DATABASE_HOST/);
 assert.match(pool,/decodeURIComponent\(endpoint.username\)!==DB_ROLE/);
 assert.match(DB_ROLE,/^jibunden_hearing_runtime$/);
});
