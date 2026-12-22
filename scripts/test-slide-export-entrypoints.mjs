import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import '../ochapan-export.js';
import '../okome-export.js';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const getFunction=name=>{
  const m=html.match(new RegExp('^(?:async )?function '+name+'\\([^\\n]*\\) \\{[\\s\\S]*?^\\}', 'm'));
  assert.ok(m,name);
  return m[0];
};
function entrypoint(overrides={}) {
  const cfg={warrantyYears:20,totalConstructionCost:2400000,solarCapacityKW:5.85,batteryCapacityKWh:7.7,
    directConsumptionKWh:2000,batteryConsumptionKWh:1250,monthlyElectricBill:13500,currentUnitPrice:36,
    annualGenerationKWh:6500,subsidyAmount:0,...overrides};
  const metrics={remainBill:4500,annualBill:162000,remainKWh:1250};
  const figs={gross:2400000,net:2400000,subsidy:0,generation:6500,usage:4500,self:3250,useShare:72,generationShare:50,
    unitWithout:18.46,baseline:3240000,electricityAfter:1080000,sellRevenue:650000,electricitySavings:2160000,
    totalWithout:2830000,totalWith:2830000,savingsWithout:410000,savingsWith:410000};
  const out=[],alerts=[],statuses=[];
  const elements={
    'ai-comment-text':{value:''},'ai-comment-status':{textContent:''},'real-pptx-btn':{},'okome-real-pptx-btn':{},
    'real-pptx-hint':{style:{}},'sk':{value:cfg.solarCapacityKW},'bk':{value:cfg.batteryCapacityKWh},
    'wy':{value:cfg.warrantyYears},'le':{checked:!!cfg.monthlyLoanPayment},'lp':{value:cfg.monthlyLoanPayment||0},
    'sale-price':{value:0},'progress':{classList:{add(){},remove(){}}},
  };
  class PptxGenJS {
    ShapeType={rect:'rect'};
    slides=[];
    addSlide() {
      const texts=[]; this.slides.push(texts);
      return {addText(runs){ texts.push(Array.isArray(runs)?runs.map(r=>r.text).join(''):runs); },addShape(){},addImage(){}};
    }
    async writeFile({fileName}) { out.push({fileName,slides:this.slides}); }
  }
  const ctx=vm.createContext({
    window:{
      JibundenOcha:{...globalThis.JibundenOcha,assetData:async()=>({})},
      JibundenOkome:{...globalThis.JibundenOkome,assetData:async()=>({})},
    },
    RETAILER_TRIAL:false, hasMissingLockedQuotePrice:()=>false, saveFormToData(){},
    activeTab:'customer',custData:{cn:'テスト案件',kyudenPlan:'mock',postKyudenPlan:'mock'},
    hypData:{kyudenPlan:'mock',postKyudenPlan:'mock'},buildCfg:()=>cfg, buyerPlanApproved:()=>true,
    validKyushuRegulatedForOutput:()=>true,validTepcoForExport:()=>true,calcMetrics:()=>metrics,
    proposalMode:'pv_battery',pptxHouseholdFigures:()=>figs, fitPeriodSaleCard:()=>({}),getOfficialPlanName:()=> 'テストプラン',
    calcSellRevenueTotal:()=>0, alert:m=>alerts.push(m),toast:m=>statuses.push(m), setProgress(){},
    document:{getElementById:id=>elements[id],querySelectorAll:()=>[elements['okome-real-pptx-btn']]},
    setTimeout:fn=>fn(),PptxGenJS,saveCustomer(){},renderSidebarHistory(){},console,
  });
  const functions=['realPptxCommentIssue','updateRealPptxBtnState','generatePPTX'].map(getFunction).join('\n');
  vm.runInContext('let pptxExportBusy=false;\n'+functions,ctx);
  return {ctx,elements,out,alerts,statuses};
}
test('both real slide buttons allow a typed/pasted 300-character note and carry the ending into the actual entrypoint',async()=>{
  assert.doesNotMatch(html.match(/<textarea\b[^>]*\bid="ai-comment-text"[^>]*>/)?.[0]||'', /\bmaxlength=/);
  const {ctx,elements,out,alerts}=entrypoint();
  elements['ai-comment-text'].value='兎'.repeat(295)+'末尾の確認。';
  ctx.updateRealPptxBtnState();
  assert.equal(elements['real-pptx-btn'].disabled,false);
  assert.equal(elements['okome-real-pptx-btn'].disabled,false);
  await ctx.generatePPTX('real');
  await ctx.generatePPTX('real','okome');
  assert.deepEqual(out.map(d=>d.slides.length),[10,14]);
  assert.match(out[0].fileName,/お茶篇/); assert.match(out[1].fileName,/お米篇/);
  for(const d of out) {
    const full=d.slides.flat().join('');
    assert.equal((full.match(/兎/g)||[]).length,295);
    assert.match(full,/末尾の確認。/);
  }
  assert.deepEqual(alerts,[]);
});
test('both real exports preserve the comment safety checks; model export never includes real notes',async()=>{
  const {ctx,elements,out,alerts}=entrypoint();
  for(const v of ['', '⚠ 注意（社内確認用）','❌ 添削失敗']){
    elements['ai-comment-text'].value=v;
    ctx.updateRealPptxBtnState();
    assert.equal(elements['real-pptx-btn'].disabled,true);
    assert.equal(elements['okome-real-pptx-btn'].disabled,true);
    await ctx.generatePPTX('real','okome');
  }
  assert.equal(alerts.length,3);
  assert.equal(out.length,0);
  elements['ai-comment-text'].value='テスト案件のメモ';
  await ctx.generatePPTX('model','okome');
  assert.doesNotMatch(out[0].slides.flat().join(''),/テスト案件/);
});
test('legacy loan output still keeps its 200-character guard without truncating the input',async()=>{
  const {ctx,elements,out,alerts}=entrypoint({monthlyLoanPayment:9000});
  elements['ai-comment-text'].value='長'.repeat(201);
  ctx.updateRealPptxBtnState();
  assert.equal(elements['real-pptx-btn'].disabled,true);
  assert.equal(elements['okome-real-pptx-btn'].disabled,true);
  assert.equal(elements['ai-comment-text'].value.length,201);
  await ctx.generatePPTX('real');
  assert.match(alerts[0],/従来帳票.*200文字/);
  assert.equal(out.length,0);
});
test('the hypothesis tab cannot put model inputs/comments into a real customer deck',async()=>{
  const {ctx,elements,out,alerts}=entrypoint();
  ctx.activeTab='hypothesis';
  elements['ai-comment-text'].value='仮説だけのコメント';
  ctx.updateRealPptxBtnState();
  assert.equal(elements['real-pptx-btn'].disabled,true);
  assert.equal(elements['okome-real-pptx-btn'].disabled,true);
  await ctx.generatePPTX('real');
  await ctx.generatePPTX('real','okome');
  assert.equal(out.length,0);
  assert(alerts.every(text=>text.includes('お客様ヒアリング入力')));
});
