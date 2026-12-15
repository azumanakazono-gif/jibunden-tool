import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const page=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=page.indexOf('function pptxSubsidyScenario');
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

test('pending subsidy amount stays on its page; stacked main comparison still follows',()=>{
  const pres=fakePres();
  ctx.renderPptxSubsidyComparison(pres,c,make(c,{...m,totalCost:c.totalConstructionCost}));
  assert.equal(pres.slides.length,0);
  ctx.renderPptxSubsidyComparison(pres,c,make());
  assert.equal(pres.slides.length,2);
  assert.match(pres.slides[0].lines.join(' '),/124.5万円/);
  const chart=pres.slides[1].charts[0];
  assert.deepEqual(JSON.parse(JSON.stringify(chart.series.map(s=>s.values))),[[840,0],[0,255],[0,534]]);
  assert.match(pres.slides[1].lines.join(' '),/補助金なし：約51万円の負担減/);
  assert.doesNotMatch(pres.slides[1].lines.join(' '),/124\.5万円|130\.5万円|補助金適用時/);
  const confirmed=fakePres();
  ctx.renderPptxSubsidyComparison(confirmed,c,make(),'confirmed');
  assert.deepEqual(JSON.parse(JSON.stringify(confirmed.slides[1].charts[0].series.map(v=>v.values))),[[840,0,0],[0,255,130.5],[0,534,534]]);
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

test('old inputs default to pending; none ignores the amount, confirmed needs a valid positive amount',()=>{
  const cfg={...c,subsidyAmount:137.9};
  assert.equal(ctx.pptxSubsidyScenario(undefined,cfg).status,'pending');
  assert.equal(ctx.pptxSubsidyScenario('pending',cfg).amount,137.9);
  assert.equal(ctx.pptxSubsidyScenario('none',cfg).amount,0);
  assert.equal(ctx.pptxSubsidyScenario('pending',{...cfg,subsidyAmount:0}).include,false);
  assert.throws(()=>ctx.pptxSubsidyScenario('confirmed',{...cfg,subsidyAmount:0}),/交付確定/);
  assert.throws(()=>ctx.pptxSubsidyScenario('confirmed',{...cfg,subsidyAmount:256}),/工事費以下/);
  assert.equal(ctx.pptxSubsidyScenario('confirmed',cfg).include,true);
});

test('pending keeps net unit cost out of the main comparison; confirmed labels the approved amount',()=>{
  const info={label:'FIT',value:'',sub:''};
  const p=fakePres(), a=fakePres(), n=fakePres();
  ctx.renderPptxPerKwh(p,c,make(),'試算',info,false);
  assert.doesNotMatch(p.slides[0].lines.join(' '),/130.5万円/);
  ctx.renderPptxPerKwh(a,c,make(),'試算',info,true);
  assert.match(a.slides[0].lines.join(' '),/交付確定額を控除.*130.5万円/);
  ctx.renderPptxSubsidyComparison(n,c,make(),'none');
  assert.equal(n.slides.length,0);
  ctx.renderPptxSubsidyComparison(n,c,make(),'confirmed');
  assert.match(n.slides[0].lines.join(' '),/交付確定額を差し引いた設備費/);
  assert.doesNotMatch(n.slides[1].lines.join(' '),/未確定|参考試算/);
});

test('Tokyo layout leads with 54% of household demand and moves equipment after the two unit and usage slides',()=>{
  const sample={...c,annualConsumptionKWh:12026,annualGenerationKWh:6625,directConsumptionKWh:4689,batteryConsumptionKWh:1800};
  const sm={...m,selfKWh:6489};
  const p=fakePres();
  ctx.renderPptxHouseholdUsage(p,sample,sm,make(sample,sm),'試算',true);
  assert.match(p.slides[0].lines.join(' '),/家で使う電気のうち 約54％.*年間使用量 12,026 kWh.*太陽光でつくる電気のうち 約98％.*年間発電量 6,625 kWh/);
  const tokyoStart=page.indexOf('tokyoUnitSlide(presR');
  const usage=page.indexOf('tokyoUsageSlide(presR');
  const expense=page.indexOf('tokyoExpenseSlide(presR');
  assert(tokyoStart>=0&&tokyoStart<usage&&usage<expense);
});

test('restricted subsidies reject FIT, manual and zero/unknown non-FIT; preserve no subsidy and no sale options',()=>{
  const error=ctx.pptxSubsidySaleError;
  assert.equal(error('none','prohibited','fit',24),'');
  assert.match(error('pending','prohibited','fit',24),/FIT・FIPでの売電と併用できません/);
  assert.match(error('confirmed','prohibited','manual',8.5),/非FIT/);
  assert.match(error('pending','prohibited','post_fit',0),/売電しない/);
  assert.equal(error('pending','prohibited','post_fit',8.5),'');
  assert.equal(error('confirmed','prohibited','none',0),'');
  assert.match(error('pending','unverified','post_fit',8.5),/未確認/);
  assert.equal(error('pending','allowed','fit',24),'');
});

vm.runInContext(fs.readFileSync(new URL('../data/tokyo-proposal-pptx.js',import.meta.url),'utf8'),ctx);
test('Tokyo itemization is optional and rejects discordant totals',()=>{
  assert.equal(ctx.tokyoMoneyPart(['','',''],1379000),null);
  assert.deepEqual(Array.from(ctx.tokyoMoneyPart(['60.9','77',''],1379000)),[609000,770000,0]);
  assert.throws(()=>ctx.tokyoMoneyPart(['60.8','77',''],1379000),/内訳合計/);
  assert.throws(()=>ctx.tokyoMoneyPart(['-1','138.9',''],1379000),/内訳合計/);
});

test('Tokyo board labels the subsidy reference and keeps the main close without provisional funds',()=>{
  const f=make(), p=fakePres();
  ctx.tokyoSubsidySlide(p,c,f,'pending',[600000,645000,0],'検証制度');
  ctx.tokyoExpenseSlide(p,c,{...f,subsidy:0,net:f.gross},'none');
  ctx.tokyoSummarySlide(p,c,m,f,false,'検証',null);
  assert.match(p.slides[0].lines.join(' '),/参考：補助金.*太陽光 60万円.*蓄電池 64.5万円/);
  assert.equal(p.slides.length,3);
  assert.doesNotMatch(p.slides[1].lines.join(' '),/未確定|約665万円/);
  assert.match(p.slides[2].lines.join(' '),/買い続けると 約840万円.*導入すると 約789万円.*補助金なし.*約51万円の負担減/);
  assert.doesNotMatch(p.slides[2].lines.join(' '),/未確定|約665万円/);
  assert.match(page,/tokyoExpenseSlide\(presR,cfg,isConfirmed\?subsidyFigs:figs,isConfirmed\?"confirmed":"none"\)/);
  assert.match(page,/tokyoSummarySlide\(presR,cfg,m,figs,isConfirmed,proposalName,null\)/);
});

test('Tokyo closing uses confirmed totals and keeps the comment on its own final slide',()=>{
  const f=make(), p=fakePres();
  ctx.tokyoSummarySlide(p,c,m,f,true,'検証',null);
  ctx.tokyoClosingSlide(p,'検証','ご相談をお待ちしております。','試算の注意書き');
  assert.match(p.slides[0].lines.join(' '),/買い続けると 約840万円.*導入すると 約665万円.*交付確定額を反映.*約176万円の負担減/);
  assert.doesNotMatch(p.slides[0].lines.join(' '),/参考|ご相談/);
  assert.match(p.slides[1].lines.join(' '),/ご提案コメント.*ご相談をお待ちしております。.*試算の注意書き/);
});

test('proposal and subsidy choices appear before the closing comment and export button',()=>{
  const settings=page.indexOf('id="pptx-layout-style"');
  const official=page.indexOf('id="pptx-subsidy-reference"');
  const comment=page.indexOf('id="ai-comment-text"');
  const button=page.indexOf('id="real-pptx-btn"');
  assert(official>=0 && official<settings && settings<comment && comment<button);
  assert.equal(page.split('id="pptx-layout-style"').length,2);
});


test('subsidy layout labels are regional-neutral and retain stored option values',()=>{
  const select=page.match(/<select id="pptx-layout-style"[^>]*>([\s\S]*?)<\/select>/)?.[1]||'';
  assert.match(select,/<option value="standard">標準版<\/option>/);
  assert.match(select,/<option value="tokyo">補助金活用版<\/option>/);
  assert.match(page,/補助金の有無・確認状況は「補助金の扱い」で選びます/);
  assert.doesNotMatch(page,/東京都版の補助金ページ/);
});

test('a switched program cannot export retained subsidy amounts before reviewing that specific proposal mode',()=>{
  assert.equal(ctx.pptxSubsidyReviewRequired({reviewPv:'required'},'pv_only',true),true);
  assert.equal(ctx.pptxSubsidyReviewRequired({reviewPv:'required'},'pv_only',false),false);
  assert.equal(ctx.pptxSubsidyReviewRequired({reviewPv:'required'},'pv_battery',true),false);
  assert.equal(ctx.pptxSubsidyReviewRequired({reviewCombined:'required'},'battery_only',true),true);
  assert.equal(ctx.pptxSubsidyReviewRequired({},'pv_only',true),false);
  assert.match(page,/if\(outReal && pptxSubsidyReviewRequired\(exportOptions,proposalMode,subsidyScenario.include\)\)/);
});
