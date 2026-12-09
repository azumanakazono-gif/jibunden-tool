import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import '../data/tepco-rates.js';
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
const names=['_calcBeforeGrand','_calcPostMonthlyBill','calcMetrics'];
function makeContext(source) {
  const dom={};
  let c=vm.createContext({
    hasTepco:globalThis.JibundenTepco.has, JibundenTepco:globalThis.JibundenTepco,
    document:{getElementById:id=>dom[id]??={value:'',hidden:false}},
    SAIENE_LEVY:3.98,FUEL_ADJUST:2.03,JUURYO_B_KOZA_DISCOUNT:55,
    _juuryoBasicCharge:()=>900,numericPlanUp:parseFloat,
    _juuryoGrandTotal:(k,q)=>987+q,
    calcJuuryoSteps:q=>({s1:Math.min(q,120),s2:Math.max(0,Math.min(300,q)-120),s3:Math.max(0,q-300)}),
    getEffectiveRatios:()=>null,calcBeforeEffectiveUnitPrice:()=>30,
    KYUSHU_OHISAMA:{tariff:{ohisama:12,peak:34,ngt:23}},
    KYUSHU_DENKA_NIGHT:{tariff:{weekdaySummerWinter:30,weekdaySpringFall:25,weekendSummerWinter:29,weekendSpringFall:24,night:18}},
    KYUSHU_KIJI:{tariff:{daytimeSummer:29,daytimeOther:30,living:23,night:18}}
  });
  for(const n of [...names,...(source===html?['tepcoQuote','syncTepcoSelection','updateTepcoPanels','tepcoDescription','getOfficialPlanName']:[])])vm.runInContext(extract(source,n),c);
  if(source===html)Object.assign(c.document.getElementById('tepco-pre-amp'),{value:'30'}),Object.assign(c.document.getElementById('tepco-post-amp'),{value:'30'});
  return c;
}
test('both existing entry points share the Tokyo rate, including zero post-purchase',()=>{
  const c=makeContext(html);
  assert.equal(c._calcBeforeGrand(b,300),11319);
  assert.equal(c._calcPostMonthlyBill(b,99,3600),11319);
  assert.equal(c._calcPostMonthlyBill(b,99,0),588);
  const m=c.calcMetrics({monthlyElectricBill:11319,currentUnitPrice:30,postPlan:b,postUnitPrice:30,annualConsumptionKWh:3600,
    totalConstructionCost:2000000,annualGenerationKWh:5000,warrantyYears:20,directConsumptionKWh:1200,batteryConsumptionKWh:600});
  assert.equal(m.remainBill,5851);
  assert.equal(m.costPerKWh,20);
});
test('existing Kyushu and numeric branches match the unmodified main',()=>{
  const old=makeContext(prev), now=makeContext(html);
  for(const plan of ['kyushu_juuryo_b','kyushu_juuryo_c','kyushu_ohisama','kyushu_denka_night','kyushu_kiji','32','30','']) {
    for(const kwh of [0,120,121,300,350,667]) {
      assert.equal(now._calcBeforeGrand(plan,kwh),old._calcBeforeGrand(plan,kwh));
      assert.equal(now._calcPostMonthlyBill(plan,30,kwh*12),old._calcPostMonthlyBill(plan,30,kwh*12));
    }
  }
});
test('six options are in both selectors and Tokyo selection has the matching default',()=>{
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
  assert.equal(c._calcPostMonthlyBill(smart,999,1200),3379);
  assert.equal(c.getOfficialPlanName(b,'九州電力'),'東京電力EP・関東「従量電灯B」');
});
test('classic browser scripts parse under Node',()=>{
  for(const [,script] of html.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)) new vm.Script(script);
});
