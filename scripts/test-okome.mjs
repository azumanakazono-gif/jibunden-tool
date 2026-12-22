import test from 'node:test';
import assert from 'node:assert/strict';
import '../ochapan-export.js';
import '../okome-export.js';
const o=globalThis.JibundenOkome;
const c={warrantyYears:20,totalConstructionCost:2620000,solarCapacityKW:5.85,batteryCapacityKWh:7.7,monthlyElectricBill:13125,currentUnitPrice:28.1,directConsumptionKWh:1501,batteryConsumptionKWh:2028};
const m={annualBill:157500,remainBill:4965,remainKWh:1166};
const f={gross:2620000,subsidy:0,net:2620000,generation:7227,usage:4695,self:3529,useShare:75.2,generationShare:48.8,baseline:3150090,electricityAfter:1285577,sellRevenue:733266,totalWithout:3172311,savingsWithout:-22221,unitWithout:18.1};
const drawing={};
function render(extra={},assets={}){const p={ShapeType:{rect:'rect'},slides:[],addSlide(){const a=[];this.slides.push(a);return {addText(t,opts){assert(opts.fontSize>0);a.push(Array.isArray(t)?t.map(r=>r.text).join(''):t); (drawing[t]??=[]).push(opts);},addShape(){},addImage(opts){(drawing.image??=[]).push(opts.data); }};}};o.render(p,{c,m,f,...extra},assets);return p.slides;}
test('keeps roof generation, self-sufficiency and self-consumption separate; verifies opposite signs and no unsupported warranty',()=>{
 const s=render(); assert.equal(s.length,13);const p6=s[5].join(' '),p7=s[6].join(' '),p8=s[7].join(' ');
 for(const v of ['約153.9％','約75.2％','約48.8％','月平均で約8,160円下がる'])assert(p6.includes(v));
 assert(p7.includes('約2.2万円の負担増')); assert(p8.includes('20年保証')); assert(p8.includes('契約前に確認')); assert(!p8.includes('20年間'));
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

test('reference page 5 uses exact shown typography, degraded generation and correct purchase comparison',()=>{
 const proof={...c,monthlyElectricBill:120000/12,beforeBillLabel:'請求実績（12か月）'};
 const sample={...f,gross:2400000,usage:4800,generation:7500};
 const s=render({c:proof,f:sample,tariff:{lowest:22,lowestLabel:'最も安い夜間の購入単価'}},{stamp:'discount-art'});
 for(const v of ['初年度の発電量 7,500 kWh','20年間の予測発電量 約143,084 kWh','平均 約25.0円/kWh','約16.8円/kWh','120,000円 ÷ 4,800 kWh','22.00円を下回ります。'])assert(s[4].join(' ').includes(v),v);
 const amount=drawing['約16.8円/kWh'].at(-1);
 assert.equal(amount.fontFace,'Noto Serif CJK JP');assert.equal(amount.fontSize,33.5);assert.equal(amount.color,'007A52');
 assert(drawing.image.includes('discount-art'));
 const before=drawing.image.length;
 const expensive=render({c:proof,tariff:{lowest:22},f:{...sample,gross:5000000}},{stamp:'discount-art'});
 assert(expensive[4].join(' ').includes('上回ります。'));
 assert.equal(drawing.image.length,before);
 assert(expensive[4].join(' ').includes('過去12か月の実績'));
 assert(!render()[4].join(' ').includes('過去12か月の実績'));
});
test('private recipient is confined to the customer cover and omitted from model',()=>{
 const p=render({name:'',coverRecipient:'架空の宛名 様'});
 assert.match(p[0].join(' '),/架空の宛名/);
 assert.doesNotMatch(p.slice(1).flat().join(' '),/架空の宛名/);
 assert.doesNotMatch(render({model:true,coverRecipient:'架空の宛名 様'}).flat().join(' '),/架空の宛名/);
});
