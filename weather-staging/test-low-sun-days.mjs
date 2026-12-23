import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeLowSunDays} from './low-sun-days.mjs';
test('threshold is month-relative; darker winter alone is not flagged',()=>{
 const m=(month,values)=>values.map(total=>({month,total}));
 const r=summarizeLowSunDays([...m(1,[3,3,3]),...m(7,[1,10,10])]);
 assert.equal(r.lowDays,1);
 assert.deepEqual(r.indexes,[3]);
 assert.equal(Math.round(r.percent*10),167);
});
test('equality is excluded and malformed data is never treated as sunny',()=>{
 const m=values=>values.map(total=>({month:2,total}));
 assert.equal(summarizeLowSunDays(m([3,9])).lowDays,0);
 assert.equal(summarizeLowSunDays(m([0,6])).lowDays,1);
 assert.throws(()=>summarizeLowSunDays(m([0,NaN])),/invalid/);
});
