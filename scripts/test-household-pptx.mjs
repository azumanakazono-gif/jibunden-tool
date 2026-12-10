import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const page=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=page.indexOf('function pptxHouseholdFigures');
const end=page.indexOf('async function generatePPTX',start);
assert(start>=0&&end>start);
const ctx=vm.createContext({
  C:new Proxy({}, {get:(_,key)=>String(key)}),
  addBrand:()=>{}, fmt:n=>Math.round(n).toLocaleString('ja-JP'),
});
vm.runInContext(page.slice(start,end),ctx);
const c={warrantyYears:20,totalConstructionCost:2550000,annualGenerationKWh:6000,
  annualConsumptionKWh:10000,monthlyElectricBill:35000,currentUnitPrice:42,
  directConsumptionKWh:4200,batteryConsumptionKWh:1500,batteryCapacityKWh:7.7};
const m={totalCost:1305000,selfKWh:5700,bill20Y_rise:8400000,remainBill:22500,remain20Y_rise:5400000};
const make=(config=c,metrics=m,revenue=60000)=>ctx.pptxHouseholdFigures(config,metrics,revenue);
const fakePres=()=>({
  slides:[],ShapeType:{rect:'rect'},charts:{BAR:'bar'},
  addSlide(){const slide={lines:[],charts:[],addText(text){this.lines.push(text);},
    addShape(){},addChart(type,series){this.charts.push({type,series});}};this.slides.push(slide);return slide;},
});

test('generated share and household share use different denominators',()=>{
  const f=make();
  assert.equal(f.useShare,57);
  assert.equal(f.generationShare,95);
  assert.equal(make({...c,annualConsumptionKWh:0}).useShare,null);
  assert.equal(make(c,{...m,selfKWh:7000}).generationShare,null);
});

test('bill savings exclude installation and sales; household totals include both once',()=>{
  const f=make();
  assert.equal(f.electricitySavings,3000000);
  assert.equal(f.subsidy,1245000);
  assert.equal(f.totalWithout,7890000);
  assert.equal(f.totalWith,6645000);
  assert.equal(f.savingsWithout,510000);
  assert.equal(f.savingsWith,1755000);
  assert.equal(f.unitWithout,21.25);
  assert.equal(f.unitWith,10.875);
  assert.equal(ctx.pptxHouseholdDifference(-365000),'約37万円の負担増');
  assert.equal(ctx.pptxHouseholdDifference(0),'同額');
});

test('subsidy slide precedes a stacked, editable comparison; omitted at zero',()=>{
  const pres=fakePres();
  ctx.renderPptxSubsidyComparison(pres,c,make(c,{...m,totalCost:c.totalConstructionCost}));
  assert.equal(pres.slides.length,0);
  ctx.renderPptxSubsidyComparison(pres,c,make());
  assert.equal(pres.slides.length,2);
  assert.match(pres.slides[0].lines.join(' '),/124.5万円/);
  const chart=pres.slides[1].charts[0];
  assert.deepEqual(JSON.parse(JSON.stringify(chart.series.map(s=>s.values))),[[840,0,0],[0,255,130.5],[0,534,534]]);
  assert.match(pres.slides[1].lines.join(' '),/補助金なし：約51万円の負担減.*補助金あり：約176万円の負担減/);
});

test('usage slide labels each share and keeps purchases apart from household total',()=>{
  const pres=fakePres();
  ctx.renderPptxHouseholdUsage(pres,c,m,make(),'試算');
  assert.match(pres.slides[0].lines.join(' '),/家で使う電気のうち 約57％ 自宅の発電でまかなう割合/);
  assert.match(pres.slides[0].lines.join(' '),/太陽光でつくる電気のうち 約95％ ご家庭で使う割合/);
  assert.match(pres.slides[0].lines.join(' '),/上記は電気代だけの差です/);
});

test('FIT average and post-FIT assumption remain on the unit price slide',()=>{
  const pres=fakePres();
  ctx.renderPptxPerKwh(pres,c,make(),'試算',{label:'FIT買取10年間の平均',value:'約14.6円/kWh',sub:'1〜4年目：24円/kWh\n5〜10年目：8.3円/kWh',note:'卒FIT後：8.5円/kWh'});
  assert.match(pres.slides[0].lines.join(' '),/FIT買取10年間の平均 約14.6円\/kWh/);
  assert.match(pres.slides[0].lines.join(' '),/卒FIT後：8.5円\/kWh/);
});
