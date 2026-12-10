import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import '../data/tepco-rates.js';
import {parseTepcoFuel,parseNationalLevy} from './update-electricity-rates.mjs';
const {quote,night,plans}=globalThis.JibundenTepco;
const b='tepco_juuryo_b', smart='tepco_smartlife_s';
test('official tier cuts, 15A, date version and minimum',()=>{
  assert.equal(quote(b,120,{amp:15}).total,4170);
  assert.equal(quote(b,121,{amp:15}).total,4206);
  assert.equal(quote(b,300,{amp:15}).total,10731);
  assert.equal(quote(b,301,{amp:15}).total,10771);
  assert.equal(quote(b,120,{amp:15,version:'oct2026'}).total,4043);
  assert.equal(quote(b,0,{amp:15}).total,368);
  assert.equal(quote(b,0,{amp:60}).total,1176);
  assert.equal(quote(b,300,{amp:16}),null);
  assert.equal(quote('tepco_juuryo_c',0,{kva:6}).total,1176);
  assert.equal(quote('tepco_standard_l',300,{kva:5}),null);
});
test('smartlife uses the separate 1–6am bucket and signed adjustment',()=>{
  assert.deepEqual([59,60,359,360].map(night),[false,true,true,false]);
  assert.equal(quote(smart,100,{nightShare:0,amp:15}).total,4169);
  assert.equal(quote(smart,100,{nightShare:1,amp:15}).total,3379);
  assert.equal(quote(smart,100,{nightShare:1,amp:15,fuel:-5,levy:4}).total,3279);
  assert.equal(quote(smart,100,{nightShare:1.2}),null);
});
const html = readFileSync(new URL('../index.html',import.meta.url),'utf8');
const prev = execFileSync('git',['show','fd158743028c2fa34c306b6ed4abc64eb0ab893d:index.html'],{encoding:'utf8'});
function extract(s,name) {
  const start=s.indexOf('function '+name+'(');
  assert.ok(start>=0,name);
  return s.slice(start,s.indexOf('\n}',start)+2);
}
const master=JSON.parse(readFileSync(new URL('../data/electricity-rates.json',import.meta.url),'utf8'));
const snapshot=JSON.parse(html.match(/const RATE_DEFAULTS = (.+);/)[1]);
const names=['_calcBeforeGrand','_calcPostMonthlyBill','calcMetrics'];
function makeContext(source) {
  const dom={};
  let c=vm.createContext({
    hasTepco:globalThis.JibundenTepco.has, JibundenTepco:globalThis.JibundenTepco,
    proposalMode:'pv_battery',monthlyInputActive:true,OFFICIAL_PLAN_NAMES:{},
    document:{
      getElementById:id=>dom[id]??={value:'',hidden:false,validity:{valid:true},dataset:{},
        classList:{toggle(){}},setAttribute(){},removeAttribute(){},
        replaceChildren(...kids){this.textContent=kids.map(x=>x.textContent).join(' ');}},
      createElement:()=>({textContent:''}),createTextNode:textContent=>({textContent})
    },
    SAIENE_LEVY:master.kyushu.saieneLevy,FUEL_ADJUST:master.kyushu.fuelAdjust,KYUSHU_FREE_FUEL:master.kyushu.fuel.denka.adjust,RATE_DEFAULTS:snapshot,JUURYO_B_KOZA_DISCOUNT:55,
    _juuryoBasicCharge:()=>900,numericPlanUp:parseFloat,
    _juuryoGrandTotal:(k,q)=>987+q,
    calcJuuryoSteps:q=>({s1:Math.min(q,120),s2:Math.max(0,Math.min(300,q)-120),s3:Math.max(0,q-300)}),
    getEffectiveRatios:()=>null,calcBeforeEffectiveUnitPrice:()=>30,
    KYUSHU_OHISAMA:{tariff:{ohisama:12,peak:34,ngt:23}},
    KYUSHU_DENKA_NIGHT:{tariff:{weekdaySummerWinter:30,weekdaySpringFall:25,weekendSummerWinter:29,weekendSpringFall:24,night:18}},
    KYUSHU_KIJI:{tariff:{daytimeSummer:29,daytimeOther:30,living:23,night:18}}
  });
  if(source===html) vm.runInContext(html.slice(html.indexOf('let tepcoAdjustmentReviews'),html.indexOf('function updateTepcoPanels')),c);
  if(source===html) vm.runInContext(html.match(/const C = \{[\s\S]*?\n\};/)[0],c);
  for(const n of [...names,...(source===html?['tepcoQuote','syncTepcoSelection','updateTepcoPanels','tepcoDescription','getOfficialPlanName','fuelForPlan','tepcoDefaultFuel','beforeBillBasis','buildCfg','pptxPlanCardData','validTepcoForExport','renderPptxPlanCards']:[])])vm.runInContext(extract(source,n),c);
  if(source===html)Object.assign(c.document.getElementById('tepco-pre-amp'),{value:'30'}),Object.assign(c.document.getElementById('tepco-post-amp'),{value:'30'});
  return c;
}
test('both existing entry points share the Tokyo rate, including zero post-purchase',()=>{
  const c=makeContext(html);
  const opts={amp:30,fuel:snapshot.tepcoRegulated,levy:master.kyushu.saieneLevy};
  const current=quote(b,300,opts).total;
  assert.equal(c._calcBeforeGrand(b,300),current);
  assert.equal(c._calcPostMonthlyBill(b,99,3600),current);
  assert.equal(c._calcPostMonthlyBill(b,99,0),588);
  const m=c.calcMetrics({monthlyElectricBill:11319,currentUnitPrice:30,postPlan:b,postUnitPrice:30,annualConsumptionKWh:3600,
    totalConstructionCost:2000000,annualGenerationKWh:5000,warrantyYears:20,directConsumptionKWh:1200,batteryConsumptionKWh:600});
  assert.equal(m.remainBill,quote(b,150,opts).total);
  assert.equal(m.costPerKWh,20);
});
test('existing Kyushu regulated calculations are unchanged and average/numeric avoid a second adjustment',()=>{
  const old=makeContext(prev), now=makeContext(html);
  for(const plan of ['kyushu_juuryo_b','kyushu_juuryo_c','']) {
    for(const kwh of [0,120,121,300,350,667]) {
      assert.equal(now._calcBeforeGrand(plan,kwh),old._calcBeforeGrand(plan,kwh));
      assert.equal(now._calcPostMonthlyBill(plan,30,kwh*12),old._calcPostMonthlyBill(plan,30,kwh*12));
    }
  }
  for(const code of ['kyushu_ohisama','kyushu_denka_night','kyushu_kiji']) {
    assert.equal(now.fuelForPlan(code),master.kyushu.fuel.denka.adjust);
    assert.equal(now._calcPostMonthlyBill(code,30,3600)-old._calcPostMonthlyBill(code,30,3600),Math.round(300*master.kyushu.fuel.denka.adjust)-Math.round(300*master.kyushu.fuelAdjust));
  }
  assert.equal(now._calcPostMonthlyBill('32',32,3600),9600);
  assert.equal(now._calcPostMonthlyBill('avg:denka',34.08,3600),10224);
});
test('all Tokyo options are in both selectors and Tokyo selection has the matching default',()=>{
  for(const id of ['kyuden-plan','post-kyuden-plan']) {
    const select=html.split('<select id="'+id+'"')[1].split('</select>')[0];
    for(const code of Object.keys(plans)) assert.ok(select.includes('value="'+code+'"'),code);
  }
  const c=makeContext(html);const g=c.document.getElementById;
  g('kyuden-plan').value=b;g('post-kyuden-plan').value='kyushu_denka_night';
  c.syncTepcoSelection('pre');
  assert.equal(g('post-kyuden-plan').value,b);
  assert.equal(g('tepco-pre-amp-label').hidden,false);
  assert.equal(g('tepco-post-night-label').hidden,true);
  g('post-kyuden-plan').value=smart;c.syncTepcoSelection('post');
  assert.equal(g('kyuden-plan').value,b);
  assert.equal(g('tepco-post-night-label').hidden,false);
  g('tepco-post-amp').value='15';g('tepco-post-night').value='100';
  const fuel=master.tepco.fuel.free, levy=master.kyushu.saieneLevy;
  assert.equal(c._calcPostMonthlyBill(smart,999,1200),quote(smart,100,{nightShare:1,amp:15,fuel,levy}).total);
  assert.equal(g('tepco-post-fuel').placeholder,fuel.toFixed(2));
  g('tepco-post-fuel').value='0';g('tepco-post-levy').value='0';
  assert.equal(c._calcPostMonthlyBill(smart,999,1200),3379);
  assert.equal(c.getOfficialPlanName(b,'九州電力'),'東京電力EP・関東「従量電灯B」');
});
test('classic browser scripts parse under Node',()=>{
  for(const [,script] of html.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)) new vm.Script(script);
});

test('official table parser excludes future billing months, separates contract types and removes temporary support',()=>{
 const fixture=`<div id="anker01"><table><tr><td>適用年月</td><td>特定小売供給約款</td><td>電気需給約款</td></tr>
 <tr><td>2027年</td><td>2月分</td><td>▲8.00</td><td>▲7.50</td></tr>
 <tr><td>1月分</td><td>▲5.32</td><td>▲5.20</td></tr>
 <tr><td>2026年</td><td>12月分</td><td>▲4.65</td><td>▲4.60</td></tr></table>
 <p>国の支援による値引き単価（2027年1月分は1.00円／kWh、2027年2月分から3月分までは4.50円／kWh）を含みます。</p><div id="anker02">`;
 const values=m=>{const {month,regulated,free}=parseTepcoFuel(fixture,m);return [month,regulated,free];};
 assert.deepEqual(values('202612'),['202612',-4.65,-4.60]);
 assert.deepEqual(values('202701'),['202701',-4.32,-4.20]);
 assert.deepEqual(values('202702'),['202702',-3.50,-3.00]);
 assert.throws(()=>parseTepcoFuel('別の表','202612'));
});

test('national levy only uses an applicable fiscal-year row',()=>{
 const html='<tr><td>2026年5月分から2027年4月分まで</td><td>4.18円/kWh</td></tr>';
 assert.deepEqual(parseNationalLevy(html,'202704'),{saieneFiscalYear:2026,saieneLevy:4.18});
 assert.throws(()=>parseNationalLevy(html,'202705'));
});

test('Yorutoku 8/12 use distinct overnight windows, kW and minimum charges',()=>{
 const y8='tepco_yorutoku_8', y12='tepco_yorutoku_12';
 assert.deepEqual([419,420,1379,1380,0].map(m=>night(m,y8)),[true,false,false,true,true]);
 assert.deepEqual([539,540,1259,1260,0].map(m=>night(m,y12)),[true,false,false,true,true]);
 assert.equal(quote(y8,300,{kw:3,nightShare:0.4}).total,12611);
 assert.equal(quote(y12,300,{kw:3,nightShare:0.4}).total,13095);
 assert.equal(quote(y12,0,{kw:0.5}).total,368);
 assert.equal(quote(y8,300,{kva:6}),null);
 assert.equal(quote(y12,300,{kw:0}),null);
 const c=makeContext(html), g=c.document.getElementById;
 g('kyuden-plan').value=y8;g('post-kyuden-plan').value=y12;
 g('tepco-pre-kw').value='3';g('tepco-post-kw').value='5';
 g('tepco-pre-night').value='40';g('tepco-post-night').value='60';
 c.updateTepcoPanels();
 assert.equal(g('tepco-pre-night-hours').textContent,'夜間（23:00〜翌7:00）');
 assert.equal(g('tepco-post-night-hours').textContent,'夜間（21:00〜翌9:00）');
 assert.equal(g('tepco-pre-kw-label').hidden,false);
 assert.equal(g('tepco-post-kva-label').hidden,true);
 assert.equal(g('tepco-pre-time-guide').hidden,false);
 assert.equal(g('tepco-post-time-guide').hidden,false);
 assert.equal(g('tepco-pre-time-day').textContent,'昼間 7:00〜23:00　42.65 円/kWh');
 assert.equal(g('tepco-pre-time-night').textContent,'夜間 23:00〜翌7:00　31.69 円/kWh');
 assert.equal(g('tepco-post-time-day').textContent,'昼間 9:00〜21:00　44.21 円/kWh');
 assert.equal(g('tepco-post-time-night').textContent,'夜間 21:00〜翌9:00　33.38 円/kWh');
 const adjustment={fuel:master.tepco.fuel.free,levy:master.kyushu.saieneLevy};
 assert.equal(c._calcBeforeGrand(y8,300),quote(y8,300,{kw:3,nightShare:0.4,...adjustment}).total);
 assert.equal(c._calcPostMonthlyBill(y12,0,3600),quote(y12,300,{kw:5,nightShare:0.6,...adjustment}).total);
});

test('Yorutoku time guide follows the selected tariff revision and hides for non-Yorutoku plans',()=>{
 const c=makeContext(html),g=c.document.getElementById;
 g('kyuden-plan').value='tepco_yorutoku_8';g('post-kyuden-plan').value=smart;
 g('tepco-version').value='oct2026';c.updateTepcoPanels();
 assert.equal(g('tepco-pre-time-day').textContent,'昼間 7:00〜23:00　42.60 円/kWh');
 assert.equal(g('tepco-pre-time-night').textContent,'夜間 23:00〜翌7:00　31.64 円/kWh');
 assert.equal(g('tepco-post-time-guide').hidden,true);
 g('tepco-version').value='nov2026';c.updateTepcoPanels();
 assert.equal(g('tepco-pre-time-night').textContent,'夜間 23:00〜翌7:00　31.69 円/kWh');
});

test('PPTX shows saved Yorutoku periods on both cards, independent of the visible tab',()=>{
 const c=makeContext(html),g=c.document.getElementById;
 g('kyuden-plan').value='kyushu_juuryo_b'; g('post-kyuden-plan').value='kyushu_denka_night';
 const data={mkwh:300,mb:9900,ag:4500,dc:0,bc:0,kyudenPlan:'tepco_yorutoku_8',postKyudenPlan:'tepco_yorutoku_12',
   tepcoSettings:{version:'nov2026','pre-kw':'3','pre-night':'40','post-kw':'4','post-night':'60'}};
 const cfg=c.buildCfg(data,0,20,true), m=c.calcMetrics(cfg);
 assert.equal(cfg.monthlyElectricBill,quote(data.kyudenPlan,300,{kw:3,nightShare:0.4,fuel:snapshot.tepcoFree,levy:master.kyushu.saieneLevy}).total);
 assert.equal(m.remainBill,quote(data.postKyudenPlan,300,{kw:4,nightShare:0.6,fuel:snapshot.tepcoFree,levy:master.kyushu.saieneLevy}).total);
 const contents=[];
 const slide={addShape:()=>{},addText:t=>contents.push(String(t))},pres={ShapeType:{rect:'rect'}};
 assert.equal(c.renderPptxPlanCards(slide,pres,data,[]),true);
 for (const t of ['導入前','導入後','昼間','夜間','7:00〜23:00','23:00〜翌7:00','9:00〜21:00','21:00〜翌9:00','42.65 円/kWh','33.38 円/kWh','契約電力 3 kW ／ 夜間買電割合 40%（試算条件）']) assert.ok(contents.includes(t),t);
 assert.ok(contents.some(t=>t.includes('直近12か月')));
 assert.equal(c.validTepcoForExport(data),true);
 assert.equal(c.validTepcoForExport({...data,tepcoSettings:{...data.tepcoSettings,'pre-kw':''}}),false);
 assert.equal(c.validTepcoForExport({...data,tepcoSettings:{...data.tepcoSettings,'post-night':'101'}}),false);
 const mixed=c.pptxPlanCardData({...data,postKyudenPlan:'tepco_standard_s'});
 assert.equal(mixed[1].period.length,0);
 assert.equal(c.pptxPlanCardData({...data,kyudenPlan:'tepco_standard_s',postKyudenPlan:'tepco_standard_s'}),null);
});


test('unchecked defaults stand out; manual and confirmed values only clear the applicable side',()=>{
 const c=makeContext(html), g=c.document.getElementById;
 g('kyuden-plan').value='tepco_yorutoku_8';g('post-kyuden-plan').value='tepco_yorutoku_12';
 c.updateTepcoPanels();
 assert.equal(g('tepco-pre-review').hidden,false);
 assert.equal(g('tepco-post-review').hidden,false);
 assert.match(g('tepco-pre-review-status').textContent,/燃料費調整・再エネ賦課金/);
 g('tepco-pre-fuel').value='0';c.onTepcoAdjustmentInput('pre','fuel');
 assert.doesNotMatch(g('tepco-pre-review-status').textContent,/燃料費調整/);
 c.confirmTepcoAdjustments('pre');
 assert.equal(g('tepco-pre-levy').value,'');
 assert.equal(g('tepco-pre-review').hidden,true);
 assert.equal(g('tepco-pre-review-done').hidden,false);
 assert.equal(g('tepco-post-review').hidden,false);
 g('kyuden-plan').value='tepco_smartlife_s';c.updateTepcoPanels();
 assert.equal(g('tepco-pre-review').hidden,false);
 c.confirmTepcoAdjustments('pre');c.RATE_DEFAULTS={...snapshot,levyYear:snapshot.levyYear+1};c.updateTepcoPanels();
 assert.equal(g('tepco-pre-review').hidden,false);
 g('tepco-pre-levy').validity.valid=false;c.onTepcoAdjustmentInput('pre','levy');
 c.confirmTepcoAdjustments('pre');
 assert.match(g('tepco-pre-review-status').textContent,/入力値を確認/);
 g('kyuden-plan').value='avg:complex';c.updateTepcoPanels();
 assert.equal(g('tepco-pre-review').hidden,true);
});


test('slide 5 shows the contract-period average and separates the graduated FIT assumption',()=>{
 const c=vm.createContext({document:{getElementById:id=>({value:id==='post-fit-provider'?'kyushu':id==='sale-price'?'6.5':''})}});
 vm.runInContext(html.slice(html.indexOf('const FIT_MASTER ='),html.indexOf('function fitAutoNote')),c);
 for (const f of ['fitSlideSaleInfo','fitPeriodSaleCard']) vm.runInContext(extract(html,f),c);
 const card=(mode,period,capacity,years)=>vm.runInContext(
   `saleMode='${mode}';fitPeriodId='${period}';fitCapacity='${capacity}';fitPeriodSaleCard(${years})`,c);
 const under10=card('fit','fy2026','under10',20);
 assert.equal(under10.label,'FIT買取10年間の平均');
 assert.equal(under10.value,'約14.6円/kWh');
 assert.equal(under10.sub,'1〜4年目：24円/kWh\n5〜10年目：8.3円/kWh');
 assert.match(under10.note,/11年目以降 7円\/kWh（九州電力・試算条件）/);
 assert.doesNotMatch(card('fit','fy2026','under10',10).note,/卒FIT後/);
 assert.equal(card('fit','fy2025_h2','over10_roof',20).value,'約11.0円/kWh');
 assert.equal(card('fit','fy2026','over10_roof',20).value,'9.9円/kWh');
 assert.equal(card('fit','fy2025_h2','mid10_50',20).value,'---');
 assert.equal(card('manual','fy2026','under10',20).sub,'/kWh（手動設定）');
 assert.equal(card('post_fit','fy2026','under10',20).sub,'/kWh（非FIT）');
});


test('post-FIT purchase looks up the regional purchaser, allows a contract override, and leaves the FIT average intact',()=>{
 const vals={'post-fit-provider':'auto','kyuden-plan':'tepco_yorutoku_8','post-kyuden-plan':'tepco_yorutoku_12'};
 const c=vm.createContext({document:{getElementById:id=>({value:vals[id]??''})}});
 vm.runInContext(html.slice(html.indexOf('const FIT_MASTER ='),html.indexOf('function fitAutoNote')),c);
 vm.runInContext("saleMode='fit'",c);
 assert.equal(c.getSellPriceForYear(10),8.3);
 assert.equal(c.getSellPriceForYear(11),8.5);
 assert.equal(c.calcSellRevenueTotal(1000,20),230800);
 vals['post-fit-provider']='kyushu';
 assert.equal(c.getSellPriceForYear(11),7);
 assert.equal(c.calcSellRevenueTotal(1000,20),215800);
 vals['post-fit-provider']='manual'; vals['post-fit-unit']='6.25';
 assert.equal(c.getSellPriceForYear(11),6.25);
 vals['post-fit-unit']='0'; assert.equal(c.postFitPurchase().unit,0);
 vals['post-fit-unit']=''; assert.equal(c.postFitPurchase(),null);
 vals['post-fit-provider']='auto'; vals['utility-company']='関西電力';
 assert.equal(c.getSellPriceForYear(11),0);
 assert.match(c.postFitSuffix(),/未設定/);
});

test('payment-options uses the proposal post-FIT assumption and does not reinterpret a manual sale price as FIT',()=>{
 const po=readFileSync(new URL('../payment-options.html',import.meta.url),'utf8');
 const c=vm.createContext({ _urlParams:new URLSearchParams('postFitUnit=8.5&startingSaleUnit=24'),_fitPeriodId:'fy2026',_fitCapacity:'under10',_saleMode:'fit',_surplusKwhYear:1000,_urlSaleIncome:'2000'});
 vm.runInContext(po.slice(po.indexOf('const FIT_MASTER ='),po.indexOf('function setMode(')),c);
 assert.equal(c.getSellPriceForYear(11),8.5);
 assert.equal(c.getCumulativeSaleIncomeYen(20),230800);
 c._saleMode='manual';
 assert.equal(c.getCumulativeSaleIncomeYen(20),480000);
});


test('DB tariff history preserves both plans, zero adjustments, manual ratios, and does not inherit another record',()=>{
 const vals={'grid-region':'tepco','utility-company':'検証用 新電力','kyuden-plan':'tepco_yorutoku_8','post-kyuden-plan':'tepco_yorutoku_12',
   'tepco-version':'oct2026','tepco-pre-fuel':'0','tepco-post-fuel':'-3.15','tepco-post-night':'71'};
 const c=vm.createContext({document:{getElementById:id=>({value:vals[id]??''})},
   VALID_GRID_REGIONS:['tepco','other'],mkwhManualEdited:true,billManuallyEntered:true,isBeforeCustomRatio:false,beforeCustomRatios:null,isCustomRatio:true,customRatios:{day:.15,living:.30,ngt:.55},
   _prePlanUserChanged:true,_postPlanUserChanged:true,isAfterSlidersDirty:true,
   tepcoAdjustmentReviews:{},tepcoFields:['version','pre-fuel','post-fuel','post-night']});
 for(const n of ['saveTariffInputs','tariffFieldsForRestore'])vm.runInContext(extract(html,n),c);
 const data={}; c.saveTariffInputs(data);
 const dbRow=JSON.stringify(data);
 const restored=c.tariffFieldsForRestore(JSON.parse(dbRow));
 assert.equal(restored.kyudenPlan,'tepco_yorutoku_8');
 assert.equal(restored.postKyudenPlan,'tepco_yorutoku_12');
 assert.equal(restored.tepcoSettings['pre-fuel'],'0');
 assert.equal(restored.tepcoSettings['post-fuel'],'-3.15');
 assert.equal(restored.tepcoSettings['post-night'],'71');
 assert.equal(restored.tariffCards.after.ratios.ngt,.55);
 assert.equal(restored.tariffCards.usageManual,true);
 assert.equal(restored.tariffCards.billManual,true);
 assert.equal(restored.gridRegion,'tepco');
 assert.equal(restored.utilityCompany,'検証用 新電力');
 assert.equal(restored.tariffCards.after.manual,true);
 const old=c.tariffFieldsForRestore({kyudenPlan:'kyushu_juuryo_c',juuryoKva:'12'});
 assert.equal(old.postKyudenPlan,'');
 assert.equal(old.tepcoSettings['pre-fuel'],undefined);
 assert.equal(old.juuryoKva,'12');
 assert.equal(old.gridRegion,'');
 assert.equal(c.tariffFieldsForRestore({gridRegion:'unknown'}).gridRegion,'');
 const saveCustomer=extract(html,'saveCustomer');
 assert.match(saveCustomer,/const entry = \{\s*\.\.\.base,/);
 assert.doesNotMatch(saveCustomer,/postKyudenPlan:\s*data\.postKyudenPlan|tepcoSettings:\s*data\.tepcoSettings/);
});

test('same before-installation basis prefers matched actual bills and falls back to the tariff estimate',()=>{
  const c=makeContext(html);
  const data={mb:15000,mkwh:400,hasBill:true,kyudenPlan:b,postKyudenPlan:b,
    tepcoSettings:{version:'nov2026','pre-amp':'30','post-amp':'30'},
    monthly:[{bill:'10000',kwh:'200'},{bill:'20000',kwh:'600'},{bill:'95000',kwh:''},{kwh:'2000'}]};
  const cfg=c.buildCfg(data,0,20,true), m=c.calcMetrics(cfg);
  assert.equal(cfg.currentUnitPrice,37.5);
  assert.equal(cfg.monthlyElectricBill,15000);
  assert.equal(cfg.annualConsumptionKWh,4800);
  assert.equal(cfg.beforeBillLabel,'請求実績（2か月）');
  assert.equal(m.annualBill,180000);
  assert.equal(m.bill10Y,1800000);
  assert.equal(m.bill20Y,3600000);
  const flags=(billManual,usageManual)=>({billManual,usageManual});
  const manual=c.buildCfg({...data,monthly:[],tariffCards:flags(true,true)},0,20,true);
  assert.equal(manual.currentUnitPrice,37.5);
  assert.equal(manual.beforeBillLabel,'請求実績');
  for(const input of [
    {...data,monthly:[],tariffCards:flags(false,true)},
    {...data,monthly:[{bill:'15000'},{kwh:'400'}],tariffCards:flags(true,true)},
    {...data,monthly:[],hasBill:false,tariffCards:flags(true,true)}
  ]) {
    const estimated=c.buildCfg(input,0,20,true);
    assert.equal(estimated.monthlyElectricBill,quote(b,400,{amp:30,fuel:snapshot.tepcoRegulated,levy:master.kyushu.saieneLevy}).total);
    assert.equal(estimated.currentUnitPrice,estimated.monthlyElectricBill/400);
    assert.equal(estimated.beforeBillLabel,'プラン試算');
  }
});

test('the transmission area drives the regional reference independently of the contracted retailer',()=>{
 const fields={'post-fit-provider':'auto','utility-company':'検証用 新電力','kyuden-plan':'tepco_yorutoku_8'};
 const c=vm.createContext({document:{getElementById:id=>({value:fields[id]??''})}});
 vm.runInContext(html.slice(html.indexOf('const FIT_MASTER ='),html.indexOf('function fitAutoNote')),c);
 vm.runInContext("saleMode='fit'",c);
 const expected={hokkaido:8,tohoku:9,tepco:8.5,chubu:7,hokuriku:8,kansai:8,chugoku:7.15,shikoku:7,kyushu:7,okinawa:7.7};
 for(const [area,price] of Object.entries(expected)) {
   fields['grid-region']=area;
   assert.equal(c.postFitPurchase().basis,'供給エリア');
   assert.equal(c.getSellPriceForYear(11),price,area);
   assert.equal(c.getSellPriceForYear(10),8.3);
   assert.match(c.postFitPurchase().source,/^https:\/\//);
 }
 fields['grid-region']='other';
 assert.equal(c.postFitPurchase(),null);
 fields['grid-region']='';
 assert.equal(c.postFitPurchase().basis,'エリア推定');
 fields['grid-region']='tepco'; fields['post-fit-provider']='kyushu';
 assert.equal(c.postFitPurchase().unit,7);
 fields['post-fit-provider']='manual';fields['post-fit-unit']='0';
 assert.equal(c.postFitPurchase().unit,0);
 fields['post-fit-unit']='';assert.equal(c.postFitPurchase(),null);
});

test('buying retailer search matches brand fragments and phonetic aliases',()=>{
 const c=vm.createContext({});
 vm.runInContext(html.slice(html.indexOf('const RETAILER_SUGGESTIONS ='),html.indexOf('let activeRetailerSuggestion')),c);
 assert.equal(c.matchingRetailers('ＬＯＯＯ')[0],'Looopでんき');
 assert.equal(c.matchingRetailers('エネオス')[0],'ENEOSでんき');
 assert.equal(c.matchingRetailers('らくてん')[0],'楽天でんき');
 assert.equal(c.matchingRetailers('さいぶ')[0],'西部ガスの電気');
 assert.equal(c.matchingRetailers('架空地域電力テスト').length,0);
 assert.equal(c.matchingRetailers('').length,0);
 assert.match(html,/id="utility-company" role="combobox"/);
 assert.match(html,/data\.utilityCompany=read\('utility-company'\)/);
});

test('the public retailer roster is separate from the verified buy-plan IDs',()=>{
 const c=vm.createContext({});
 for(const file of ['retailer-master.js','buy-plan-master.js']) {
   vm.runInContext(readFileSync(new URL('../data/'+file,import.meta.url),'utf8'),c);
 }
 const {asOf,rows}=c.JibundenRetailerMaster;
 assert.equal(asOf,'2026-11-09');
 assert.equal(rows.length,826);
 assert.equal(new Set(rows.map(([id])=>id)).size,826);
 assert.ok(rows.every(([id,name])=>/^K[0-9]{3,4}$/.test(id)&&name&&name!=='欠番'&&name!=='10万kW以下事業者'));
 assert.equal(rows.find(([id])=>id==='K003')[1],'東京電力エナジーパートナー株式会社');
 for(const [id,p] of Object.entries(c.JibundenBuyPlanMaster.providers)) {
   assert.ok(rows.some(([retailerCode])=>id===retailerCode));
   p.engineIds.forEach(code=>assert.ok(html.includes('value="'+code+'"'),code));
 }
 vm.runInContext(html.slice(html.indexOf('const RETAILER_SUGGESTIONS ='),html.indexOf('let activeRetailerSuggestion')),c);
 assert.ok(c.matchingRetailers('Ｋ００９').includes('九州電力株式会社'));
 assert.equal(c.matchingRetailers('株式会社Ｌｏｏｏｐ')[0],'株式会社Ｌｏｏｏｐ');
});

test('real PPTX hearing slide separates the named retailer from the supplied network area',()=>{
 const entries=[];
 const select={options:[{value:'tepco',textContent:'関東｜東京電力パワーグリッド'},{value:'kyushu',textContent:'九州｜九州電力送配電'}]};
 const c=vm.createContext({document:{getElementById:()=>select},C:{midGreen:'15803D',charcoal:'111827'}});
 vm.runInContext(extract(html,'renderPptxUtilityIdentity'),c);
 const sl={addText:spans=>entries.push(spans.map(i=>i.text).join(''))};
 c.renderPptxUtilityIdentity(sl,{gridRegion:'tepco',utilityCompany:'架空新電力'});
 assert.deepEqual(entries,['送配電事業者：関東｜東京電力パワーグリッド','契約電力会社：架空新電力']);
 entries.length=0;
 c.renderPptxUtilityIdentity(sl,{});
 assert.deepEqual(entries,['送配電事業者：未設定','契約電力会社：未入力']);
});

test('a plan unchecked in the published master cannot be picked for a new proposal',()=>{
 const c=vm.createContext({JibundenBuyPlanMaster:{providers:{K003:{engineIds:['tepco_juuryo_b']}}}});
 vm.runInContext(extract(html,'buyerPlanApproved'),c);
 assert.equal(c.buyerPlanApproved('tepco_juuryo_b'),true);
 assert.equal(c.buyerPlanApproved('tepco_yorutoku_12'),false);
 assert.equal(c.buyerPlanApproved('avg:other'),true);
 assert.equal(c.buyerPlanApproved(''),true);
});

test('approved flat and tier profiles use the same monthly equation before and after',()=>{
 const profile={retailer:'K899',name:'架空検算専用',region:'tepco',start:'2000-01-01',end:'2099-12-31',
   base:1000,breaks:[120,300],rates:[24,29,36],fuel:-2,levy:4};
 const c=makeContext(html);
 c.JibundenBuyPlanMaster={flatAndTier:{'master:sample':profile}};
 for(const n of ['masterBuyPlan','masterBuyQuote'])vm.runInContext(extract(html,n),c);
 assert.equal(c.masterBuyQuote('master:sample',0),1000);
 assert.equal(c._calcBeforeGrand('master:sample',120),4120);
 assert.equal(c._calcBeforeGrand('master:sample',300),9700);
 assert.equal(c._calcPostMonthlyBill('master:sample',99,301*12),9738);
 profile.end='2000-01-02';
 assert.equal(c.masterBuyQuote('master:sample',300),null);
 assert.equal(c.masterBuyQuote('master:missing',300),null);
});
