import assert from 'node:assert/strict';
import {test} from 'node:test';
await import('../prototypes/appliance-interview/private-history-client.js');
const {createPrivateHistoryClient:client}=globalThis.JibundenPrivateHistory;
const ok=data=>({ok:true,json:async()=>data});
test('metadata display rejects unstructured responses and never trusts a legacy name label',async()=>{
 const requests=[];
 const c=client({fetcher:async (...args)=>{requests.push(args);return ok({rows:[
  {id:'123',label:'contains customer name',category:'pv',updatedAt:'2026-12-23 01:30:00',address:'not expected'},
  {id:'123',label:'duplicate'}, {id:'1?<bad'}, {id:'456',updatedAt:'unexpected'}]});}});
 assert.deepEqual(await c.index(),[
  {id:'123',label:'太陽光 123',category:'pv',updatedAt:'2026-12-23 01:30:00'},
  {id:'456',label:'提案 456',category:null,updatedAt:null}]);
 assert.equal(requests.length,1);
 assert.equal(requests[0][0],'/api/proposal-history-index');
 assert.equal(requests[0][1].cache,'no-store');
});
test('no legacy fallback; stale responses are ignored after case/identity changes',async()=>{
 const q=[];let cleared=0;
 const c=client({fetcher:(url,opts)=>new Promise(done=>q.push({done,url,opts})),onClear:()=>cleared++});
 const p1=c.open('123'); const p2=c.open('456');
 q[1].done(ok({calculation:{id:456,ck:300}})); q[0].done(ok({calculation:{id:123,ck:200}}));
 assert.deepEqual(await p2,{id:456,ck:300}); assert.equal(await p1,null);
 const p3=c.open('123'); c.invalidate(); assert.equal(q[2].opts.signal.aborted,true);
 q[2].done(ok({calculation:{id:123}})); assert.equal(await p3,null); assert.equal(cleared,1);
 const p4=c.open('123');q[3].done({ok:false,status:401});assert.equal(await p4,null);
 assert.equal(q.length,4);
 assert.ok(q.every(x=>/^\/api\/proposal-calculation\?id=\d+$/.test(x.url)));
});
