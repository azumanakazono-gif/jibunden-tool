import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {projectCalculationRecord} from '../privacy-staging/proposal-calculation.mjs';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('const _MONTHLY_TOU_ZONES'),html.indexOf('function _updateMbLock'))+
 html.slice(html.indexOf('function _readMonthlyGrid'),html.indexOf('// ── Googleスプレッドシート連携'));
const dom=()=>new JSDOM(`<select id="kyuden-plan"><option value="kyushu_denka_night">電化でナイト</option><option value="kyushu_kiji">季時別</option></select><select id="post-kyuden-plan"><option value="kyushu_kiji">季時別</option><option value="kyushu_denka_night">電化でナイト</option></select><div id="monthly-grid"></div>`,{runScripts:'outside-only'});
const setup=()=>{
 const d=dom(), w=d.window, get=id=>w.document.getElementById(id);
 Object.assign(w,{MONTH_LABELS:Array.from({length:12},(_,i)=>i+1),onMonthlyInput(){},updateBeforeRatioPanel(){},updateBeforeRatioStyleStatus(){},updateRatioPanel(){},updateRatioStyleStatus(){},monthlyDetailOpen:true,isAfterSlidersDirty:false});
 w.eval(source);w._buildMonthlyGrid();return {w,get,d};
};
const record={kwh:300,tou0:120,tou1:90,tou2:90,touPlan:'kyushu_denka_night'};
function apply(w,record){return new Promise(r=>w._applyMonthlyData([record],r));}
test('a saved monthly bill is never relabelled on tariff change and becomes eligible again when switched back',async()=>{
 const {w,get,d}=setup();
 try{
  await apply(w,record);
  const read=()=>JSON.parse(JSON.stringify(w._readMonthlyGrid()[0]));
  assert.equal(read().touPlan,record.touPlan);
  assert.equal(get('m-tou0-label-0').textContent,'平日（昼間）');
  w._applyMonthlyTouRatios();
  assert.equal(w.beforeCustomRatios.day,.4);
  assert.equal(w.customRatios,undefined);
  get('kyuden-plan').value='kyushu_kiji';
  w._updateMonthlyTouLabels();
  assert.equal(get('m-tou0-label-0').textContent,'平日（昼間）');
  assert.equal(get('m-tou0-0').readOnly,true);
  assert.equal(w._readConfirmedMonthlyTou(0,'kyushu_kiji'),null);
  w._applyMonthlyTouRatios();
  assert.equal(get('m-kwh-0').value,'300');
  assert.equal(read().touPlan,'kyushu_denka_night');
  get('kyuden-plan').value='kyushu_denka_night';
  w._updateMonthlyTouLabels();
  assert.equal(get('m-tou0-0').readOnly,false);
  assert.equal(w._readConfirmedMonthlyTou(0,'kyushu_denka_night')[0],120);
 }finally{d.window.close();}
});
test('legacy monthly readings preserve quantities but do not count as confirmed until explicit matching plan review',async()=>{
 const {w,get,d}=setup();
 try{
  await apply(w,{...record,touPlan:undefined,kwh:310});
  assert.equal(get('m-kwh-0').value,'310');
  assert.equal(get('m-tou0-label-0').textContent,'区分1');
  assert.equal(w._readConfirmedMonthlyTou(0,'kyushu_denka_night'),null);
  w._confirmMonthlyTouPlan(0);
  assert.equal(w._readConfirmedMonthlyTou(0,'kyushu_denka_night'),null);
  get('m-kwh-0').value='300';
  w._confirmMonthlyTouPlan(0);
  assert.equal(w._readConfirmedMonthlyTou(0,'kyushu_denka_night')[2],90);
  await apply(w,{...record,touPlan:undefined});
  assert.equal(w._readMonthlyGrid()[0].touPlan,'');
  w._applyMonthlyData([],()=>{});
  assert.equal(w._readMonthlyGrid()[0].tou0,'');
 }finally{d.window.close();}
});

test('only recognized tariff IDs can enter the shared calculation projection',()=>{
 const row=projectCalculationRecord({monthly:[{tou0:'10',kwh:'18',touPlan:'kyushu_kiji',name:'秘密'},{tou1:9,touPlan:'架空住所'}]},'123');
 assert.deepEqual(row.monthly,[{kwh:18,tou0:10,touPlan:'kyushu_kiji'},{tou1:9}]);
});
