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
   banner:()=>doc.querySelector('.customer-master-banner'),save:()=>doc.querySelector('section button'),status:()=>doc.querySelector('[role=status]'),
   close:()=>w.close()};
}
const access=(canView,canWrite)=>response({ok:true,canView,canWrite});
test('private banner stays disabled for other cases without requesting customer data',async()=>{
 const absent=isolated({anchor:false});await turn();assert.equal(absent.calls.length,0);absent.close();
 const t=isolated();
 try{
  await turn();
  assert.match(t.calls[0].path,/view=access$/);
  t.calls[0].resolve(access(false,false));await turn();
  assert.equal(t.banner().hidden,false);assert.equal(t.banner().disabled,true);
  assert.match(t.banner().textContent,/担当外/);t.banner().click();assert.equal(t.calls.length,1);
  assert.equal(t.panel().hidden,true);assert.equal(t.name().value,'');
  t.select(B);assert.equal(t.calls[0].options.signal.aborted,true);
  t.calls[1].resolve(access(true,false));await turn();
  assert.equal(t.banner().disabled,false);assert.match(t.banner().textContent,/閲覧のみ/);
  t.banner().click();assert.doesNotMatch(t.calls[2].path,/view=/);
  t.calls[2].resolve(profile('架空読取','架空住所',false));await turn();
  assert.equal(t.panel().hidden,false);assert.equal(t.name().readOnly,true);assert.equal(t.save().hidden,true);
  t.select(null);assert.equal(t.panel().hidden,true);assert.equal(t.address().value,'');
 }finally{t.close();}
});
test('assigned agent opens, saves, and reads back address; session change clears panel',async()=>{
 const t=isolated();
 try{
  await turn();t.calls[0].resolve(access(true,true));await turn();
  assert.equal(t.panel().hidden,true);assert.equal(t.name().value,'');
  t.banner().click();
  t.calls[1].resolve(profile('架空編集','架空市弐'));await turn();
  t.name().value='架空更新';t.address().value='架空市参';t.save().click();
  const save=t.calls[2];
  assert.equal(save.path,'/api/customer-master?id='+A);
  assert.equal(save.options.headers['X-Customer-Write-Context'],token);
  assert.deepEqual(JSON.parse(save.options.body),{revision:1,recipientName:'架空更新',address:'架空市参'});
  save.resolve(response({ok:true,revision:2}));await turn();
  t.calls[3].resolve(profile('架空更新','架空市参',true,2));await turn();
  assert.match(t.status().textContent,/読み直せる/);
  t.event('jibunden:staff-session-clearing');
  assert.equal(t.panel().hidden,true);assert.equal(t.name().value,'');assert.equal(t.address().value,'');
  assert.equal(t.banner().hidden,true);
  t.event('jibunden:staff-session-changed');
  assert.match(t.calls[4].path,/view=access$/);
  t.calls[4].resolve(response(null,401));await turn();assert.equal(t.banner().hidden,true);
 }finally{t.close();}
});