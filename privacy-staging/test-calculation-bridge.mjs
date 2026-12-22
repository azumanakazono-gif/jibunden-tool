import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import vm from 'node:vm';
import {makeCalculationHandler} from '../server/proposal-calculation.js';

const secret='synthetic-test-signing-key-is-longer-than-32';
const env={
 VERCEL_ENV:'production',JIBUNDEN_HEARING_DATABASE:'enforce',JIBUNDEN_PROPOSAL_CALCULATION:'enforce',
 JIBUNDEN_HEARING_ORIGIN:'https://fixture.example',JIBUNDEN_HEARING_PROPOSAL_SHEET_URL:'https://script.google.com/macros/s/FIXTURE/exec',
 JIBUNDEN_HEARING_LOG_SECRET:secret
};
const makeRes=()=>({head:{},setHeader(k,v){this.head[k]=v;},status(n){this.code=n;return this;},json(body){this.body=body;}});
const req=(id='123')=>({method:'GET',query:{id},headers:{host:'fixture.example','sec-fetch-site':'same-origin'}});
const source=readFileSync(new URL(process.env.GAS_FIXTURE||'../gas/Code.gs',import.meta.url),'utf8');
function gas(rows){
 const reads=[];
 const cell=(r,c)=>rows[r-1]?.[c-1];
 const sheet={getLastRow:()=>rows.length,getLastColumn:()=>rows[0].length,getRange(r,c,h,w){
   reads.push([r,c,h,w]);
   return {getValue:()=>cell(r,c),getDisplayValue:()=>String(cell(r,c)),
    getDisplayValues:()=>Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>String(cell(r+i,c+j))))};
 }};
 const state=vm.createContext({
  secret,
  PropertiesService:{getScriptProperties:()=>({getProperty:name=>name==='JIBUNDEN_HEARING_LOG_SECRET'?secret:null})},
  Utilities:{computeHmacSha256Signature:(m,s)=>Array.from(createHmac('sha256',s).update(m).digest()),Charset:{UTF_8:'UTF_8'}},
  ContentService:{createTextOutput(text){return {text,setMimeType(){return this;}};},MimeType:{JSON:'JSON'}}
 });
 vm.runInContext(source,state);
 state._sheet=()=>sheet;
 return {reads,call:data=>JSON.parse(state._proposalCalculationForTool(data).text)};
}
test('server restores authorized fixture through signed Apps Script bridge and only returns projected data',async()=>{
 const db=gas([['提案ID','顧客名','json_data'],['123','Synthetic name',JSON.stringify({id:123,cn:'Sensitive Name',ck:300,monthly:[{kwh:600,notes:'Sensitive address'}]})],['456','Other',JSON.stringify({id:456})]]);
 const handler=makeCalculationHandler({env,session:()=> 'approved-subject',
  pool:async()=>({query:async(q,args)=>{assert.deepEqual(args,['approved-subject','123']);assert.match(q,/can_read_proposal/);return {rowCount:1,rows:[{allowed:true}]};}}),
  fetcher:async(u,data)=>({ok:true,json:async()=>db.call(JSON.parse(data.body))})});
 const r=makeRes();await handler(req(),r);
 assert.equal(r.code,200);
 assert.equal(r.head['Cache-Control'],'private, no-store');
 assert.deepEqual(Object.keys(r.body).sort(),['calculation','revision']);
 assert.deepEqual(r.body.calculation,{ck:300,monthly:[{kwh:600}],id:123,cn:'提案 123'});
 assert.match(r.body.revision,/^[a-f0-9]{64}$/);
 assert.deepEqual(db.reads,[[1,1,1,3],[2,1,2,1],[2,3,1,1],[2,1,1,1]]);
});
test('anonymous, unapproved and cross-site callers do not reach Apps Script',async()=>{
 for(const [session,makeReq,status] of [[()=>null,req,401],[()=> 'other',req,404],[()=> 'other',()=>({...req(),headers:{...req().headers,'sec-fetch-site':'same-site'}}),403]]){
  const r=makeRes();
  await makeCalculationHandler({env,session,pool:async()=>({query:async()=>({rowCount:0,rows:[]})}),
   fetcher:async()=>assert.fail('upstream called')})(makeReq(),r);
  assert.equal(r.code,status);
 }
});
test('Apps Script rejects unsigned requests before read, duplicate IDs before reading details',()=>{
 const db=gas([['id','json_data'],['123','{}'],['123','{}']]); const time=String(Date.now());
 assert.equal(db.call({id:'123',time,signature:'0'.repeat(64)}).ok,false);
 assert.deepEqual(db.reads,[]);
 const signature=createHmac('sha256',secret).update(['jibunden-proposal-calculation-v1','123',time].join('\n')).digest('hex');
 assert.equal(db.call({id:'123',time,signature}).ok,false);
 assert.deepEqual(db.reads,[[1,1,1,2],[2,1,2,1]]);
});
