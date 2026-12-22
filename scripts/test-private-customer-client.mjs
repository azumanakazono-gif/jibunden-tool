import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const source=await readFile(new URL('../prototypes/appliance-interview/customer-master-client.js',import.meta.url),'utf8');
const A='991000000000000', B='991000000000001', token='q'.repeat(43);
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function response(body,status=200,scope=null){
 return {status,ok:status===200,headers:{get:k=>k==='X-Customer-Write-Context'?scope:null},json:async()=>body};
}
function profile(recipientName,address,canWrite=true,revision=1){
 return response({ok:true,recipientName,address,canWrite,revision},200,canWrite?token:null);
}
function isolated({anchor=true}={}){
 const dom=new JSDOM(anchor?'<div data-jibunden-customer-master></div>':'<body></body>',{
  url:'https://synthetic.example.invalid',runScripts:'outside-only',pretendToBeVisual:true
 });
 const w=dom.window,doc=w.document,calls=[];
 let id=A;
 w.JibundenInterviewCase={current:()=>id?{id}:null}; 
 w.fetch=(path,options)=>new Promise(resolve=>calls.push({path,options,resolve}));
 Object.defineProperty(w,'custData',{get:()=>assert.fail('legacy customer state accessed')});
 for(const key of ['localStorage','sessionStorage'])Object.defineProperty(w,key,{get:()=>assert.fail('browser storage accessed')});
 w.eval(source);
 return {w,doc,calls,select:(newId)=>{id=newId;doc.dispatchEvent(new w.Event('jibunden:interview-case'));},
   event:name=>doc.dispatchEvent(new w.Event(name)),
   panel:()=>doc.querySelector('section'),name:()=>doc.querySelector('input'),address:()=>doc.querySelector('textarea'),
   save:()=>doc.querySelector('button'),status:()=>doc.querySelector('[role=status]'),
   close:()=>w.close()};
}
test('dormant off mount; denies guests/unassigned and clears stale case responses',async()=>{
 const absent=isolated({anchor:false});
 await turn();assert.equal(absent.calls.length,0);absent.close();
 const t=isolated();
 try{
  await turn();assert.equal(t.calls.length,1);assert.equal(t.panel().hidden,true);
  t.select(B);
  assert.equal(t.calls[0].options.signal.aborted,true);
  t.calls[1].resolve(response(null,404));
  t.calls[0].resolve(profile('架空甲','架空町壱番'));
  await turn();assert.equal(t.panel().hidden,true);assert.equal(t.name().value,'');assert.equal(t.address().value,'');
  t.select(A);t.calls[2].resolve(profile('架空読取','架空町参',false));
  await turn();assert.equal(t.panel().hidden,false);assert.equal(t.name().readOnly,true);assert.equal(t.save().hidden,true);
  t.select(null);assert.equal(t.panel().hidden,true);assert.equal(t.address().value,'');
 }finally{t.close();}
});
test('verified save retains no PII on account switch, reload requires same mutation context',async()=>{
 const t=isolated();
 try{
  await turn();t.calls[0].resolve(profile('架空編集','架空市弐'));await turn();
  t.name().value='架空更新';t.address().value='架空市参';t.save().click();
  const save=t.calls[1];
  assert.equal(save.path,'/api/customer-master?id='+A);
  assert.doesNotMatch(save.path,/架空/);
  assert.equal(save.options.headers['X-Customer-Write-Context'],token);
  assert.deepEqual(JSON.parse(save.options.body),{revision:1,recipientName:'架空更新',address:'架空市参'});
  save.resolve(response({ok:true,revision:2}));await turn();
  t.calls[2].resolve(profile('架空更新','架空市参',true,2));await turn();
  assert.match(t.status().textContent,/読み直せる/);
  t.name().value='破棄される架空値';t.save().click();
  const race=t.calls[3];
  t.event('jibunden:staff-session-clearing');
  assert.equal(race.options.signal.aborted,true);assert.equal(t.panel().hidden,true);assert.equal(t.name().value,'');
  t.w.dispatchEvent(new t.w.Event('focus'));assert.equal(t.calls.length,4);
  t.event('jibunden:staff-session-changed');
  t.calls[4].resolve(response(null,401));race.resolve(response({ok:true,revision:3}));
  await turn();assert.equal(t.calls.length,5);assert.equal(t.panel().hidden,true);assert.equal(t.address().value,'');
 }finally{t.close();}
});
