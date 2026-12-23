import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../ochapan-export.js';

const ocha=globalThis.JibundenOcha;
const c={warrantyYears:20,totalConstructionCost:2400000,solarCapacityKW:5.85,batteryCapacityKWh:7.7,
  directConsumptionKWh:2000,batteryConsumptionKWh:1250,monthlyElectricBill:13500,currentUnitPrice:36};
const m={remainBill:4500,annualBill:162000};
const f={gross:2400000,net:2400000,subsidy:0,generation:6500,usage:4500,self:3250,useShare:72,generationShare:50,unitWithout:18.4615,
  baseline:3240000,electricityAfter:1080000,sellRevenue:650000,electricitySavings:2160000,totalWithout:2830000,totalWith:2830000,savingsWithout:410000,savingsWith:410000};
const mock=()=>({ShapeType:{rect:'rect'},slides:[],addSlide(){const lines=[];const slide={lines,addText(runs,opts){lines.push(runs.map(r=>r.text).join(''));for(const prop of ['x','y','w','h'])assert(Number.isFinite(opts[prop]));},addShape(){},addImage(){}};this.slides.push(slide);return slide;}});
const render=(patch={})=>ocha.render(mock(),{c,m,f,model:true,name:'この顧客名は非掲載',...patch},{});
const line=(p,i)=>p.slides[i-1].lines.join('\n');

test('9 pages when subsidy is zero; model label, no real customer, distinct monthly and total savings',()=>{
  const p=render();
  assert.equal(p.slides.length,9);
  assert(p.slides.every(s=>s.lines.some(l=>l.includes('モデルケース'))));
  assert(!p.slides.some(s=>s.lines.some(l=>l.includes('この顧客名'))));
  assert.match(line(p,4),/機器の保証期間\n20年保証（例）/);
  assert.match(line(p,6),/月約9,000円の削減です。/);
  assert.match(line(p,6),/約216万円/);
  assert.match(line(p,7),/約41万円/);
  assert.match(line(p,9),/約41万円/);
});
test('positive subsidy adds pages 9 and 10 as conditional; pending verification does not use it',()=>{
  const sub={...f,net:1400000,subsidy:1000000,unitWith:10.7,totalWith:1830000,savingsWith:1410000};
  const p=render({f:sub,model:false,name:'確認用様邸',note:'昼間の電気を自宅で使うご提案です。'});
  assert.equal(p.slides.length,11);
  assert.match(line(p,4),/機器の保証期間\n20年保証\n※ 適用機器・保証条件は契約前に確認/);
  assert.doesNotMatch(line(p,8),/20年保証/);
  assert.match(line(p,9),/受け取れた場合/);
  assert.match(line(p,11),/約141万円/);
  assert.match(line(p,11),/昼間の電気を自宅で使うご提案です。/);
  assert.equal(render({f:sub,subsidyStatus:'確認中'}).slides.length,9);
});
test('cost increase and no difference do not claim savings',()=>{
  const p=render({m:{...m,remainBill:15000},f:{...f,savingsWithout:-200000,electricitySavings:-450000}});
  assert.match(line(p,6),/月約1,500円の増加です。/);
  assert.match(line(p,9),/約20万円の増加/);
  assert.match(line(render({m:{...m,remainBill:13500}}),6),/同額です。/);
});
test('existing specialized output remains for a loan or single equipment',()=>{
  assert(ocha.canUse('pv_battery',c,m));
  assert(!ocha.canUse('pv_only',c,m));
  assert(!ocha.canUse('battery_only',c,m));
  assert(!ocha.canUse('pv_battery',{...c,monthlyLoanPayment:11000},m));
  assert(!ocha.canUse('pv_battery',{...c,batteryCapacityKWh:0},m));
  assert.match(fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),/await pres\.writeFile\(\{fileName:safeName\(outModel\?'モデルケース'/);
});

test('a long customer comment remains in the visible final slide, not notes',()=>{
  const note='日中は屋根でつくった電気をそのまま使います。夕方以降は蓄電池から使い、足りない分だけ買います。使い方を確認してからご提案します。';
  const p=render({model:false,note});
  const text=p.slides.at(-1).lines.join('');
  assert(text.includes(note));
  assert(!text.includes('…'));
  assert(!line(render({note}),9).includes('日中は屋根'));
  for(const len of [121,150,200,240]){
    const long='長'.repeat(len-2)+'末尾';
    const expanded=render({model:false,note:long});
    assert.equal(expanded.slides.length,9);
    assert(line(expanded,9).replaceAll('\n','').includes(long));
  }
  const oversized='長'.repeat(300)+'ここが末尾です。';
  const continuation=render({model:false,note:oversized});
  assert.equal(continuation.slides.length,10);
  const first=line(continuation,9).match(/長+/g).join('');
  const rest=line(continuation,10).split('ご提案コメント（続き）')[1].replaceAll('\n','');
  assert.equal(first+rest,oversized);
});

test('equipment warranty display is independent of the scenario calculation horizon',()=>{
  for(const model of [true,false]){
    for(const warrantyYears of [10,15,25]){
      const p=render({c:{...c,warrantyYears},model});
      assert.match(line(p,4),model?/機器の保証期間\n20年保証（例）/:/機器の保証期間\n20年保証\n/);
      assert.match(line(p,4),/適用機器・保証条件は契約前に確認/);
      assert.match(line(p,3),new RegExp(warrantyYears+'年間'));
    }
  }
});
test('private recipient, if supplied, appears only on the customer cover',()=>{
 const named=render({model:false,name:'',coverRecipient:'架空の宛名 様'});
 assert.match(line(named,1),/架空の宛名/);
 assert.doesNotMatch(named.slides.slice(1).flatMap(s=>s.lines).join('\n'),/架空の宛名/);
 assert.doesNotMatch(render({model:true,coverRecipient:'架空の宛名 様'}).slides.flatMap(s=>s.lines).join('\n'),/架空の宛名/);
});
