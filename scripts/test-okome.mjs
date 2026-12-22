import test from 'node:test';
import assert from 'node:assert/strict';
import '../ochapan-export.js';
import '../okome-export.js';
const o=globalThis.JibundenOkome;
const c={warrantyYears:20,totalConstructionCost:2620000,solarCapacityKW:5.85,batteryCapacityKWh:7.7,monthlyElectricBill:13125,currentUnitPrice:28.1,directConsumptionKWh:1501,batteryConsumptionKWh:2028};
const m={annualBill:157500,remainBill:4965,remainKWh:1166};
const f={gross:2620000,subsidy:0,net:2620000,generation:7227,usage:4695,self:3529,useShare:75.2,generationShare:48.8,baseline:3150090,electricityAfter:1285577,sellRevenue:733266,totalWithout:3172311,savingsWithout:-22221,unitWithout:18.1};
function render(extra={}){const p={ShapeType:{rect:'rect'},slides:[],addSlide(){const a=[];this.slides.push(a);return {addText(t,opts){assert(opts.fontSize>0);a.push(t);},addShape(){},addImage(){}};}};o.render(p,{c,m,f,...extra},{});return p.slides;}
test('keeps roof generation, self-sufficiency and self-consumption separate; verifies opposite signs and no unsupported warranty',()=>{
 const s=render(); assert.equal(s.length,13);const p6=s[5].join(' '),p7=s[6].join(' '),p8=s[7].join(' ');
 for(const v of ['約153.9％','約75.2％','約48.8％','月約8,160円の削減'])assert(p6.includes(v));
 assert(p7.includes('約2.2万円の負担増')); assert(p8.includes('契約前に確認')); assert(!p8.includes('20年間'));
 assert.match(s.flat().join(' '),/30分別の需給再計算は未反映/);
});
test('qualifying subsidy only, long real comments and no cross-case identifiers in model',()=>{
 const note='晴'.repeat(295)+'末尾です';
 const s=render({note,f:{...f,subsidy:100000,net:2520000,savingsWith:77779,totalWith:3072311}});
 assert.equal(s.length,15); assert(s.at(-1).join('').includes('末尾です')); assert.equal(s.flat().join('').match(/晴/g).length,295);
 assert.equal(render({f:{...f,subsidy:100000},subsidyStatus:'確認中'}).length,13);
 const model=render({model:true,note,name:'顧客名禁止'});
 assert(model.every(x=>x.some(l=>l.includes('モデルケース')))); assert(!/顧客名禁止|晴/.test(model.flat().join('')));
 assert(!o.canUse('pv_only',c,m));assert(!o.canUse('pv_battery',{...c,monthlyLoanPayment:1},m));
});
