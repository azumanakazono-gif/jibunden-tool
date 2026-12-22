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
  const saves=[];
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
    async writeFile({fileName}) { out.push({fileName,slides:this.slides,metadata:{title:this.title,subject:this.subject,company:this.company,author:this.author}}); }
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
    setTimeout:fn=>fn(),PptxGenJS,saveCustomer(){saves.push(true);},renderSidebarHistory(){},console,
  });
  const functions=['realPptxCommentIssue','updateRealPptxBtnState','generatePPTX'].map(getFunction).join('\n');
  vm.runInContext('let pptxExportBusy=false;\n'+functions,ctx);
  return {ctx,elements,out,alerts,statuses,saves};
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

test('private actual Ocha/Okome use only an approved name on cover and preserve financial figures',async()=>{
 const {ctx,elements,out,alerts,saves}=entrypoint({
  customerName:'旧顧客固有',address:'旧住所固有',familyComposition:'家族備考固有',lifestyleNote:'生活メモ固有',beforeBillLabel:'請求備考固有'
 });
 ctx.window.JibundenPrivateOutput=true;
 ctx.custData.cn='旧提案名固有';
 ctx.hypData.cn='仮説名固有';
 ctx.getOfficialPlanName=()=> '料金自由入力固有';
 ctx.fitPeriodSaleCard=()=>({note:'売電自由入力固有'});
 elements['ai-comment-text'].value='顧客内部メモ固有';
 let access=0;
 ctx.window.JibundenExportRecipient={forCustomerSlide:async()=>{access++;return {coverRecipient:'認証済架空名 様',stillCurrent:()=>true};}};
 ctx.updateRealPptxBtnState();
 assert.equal(elements['real-pptx-btn'].disabled,false);
 assert.equal(elements['okome-real-pptx-btn'].disabled,false);
 await ctx.generatePPTX('real');
 await ctx.generatePPTX('real','okome');
 await ctx.generatePPTX('model');
 await ctx.generatePPTX('model','okome');
 assert.equal(access,2);
 assert.deepEqual(saves,[]);
 assert.deepEqual(alerts,[]);
 assert.deepEqual(out.map(x=>x.slides.length),[9,13,9,13]);
 for(const [i,d] of out.entries()) {
  assert.doesNotMatch(JSON.stringify(d),/固有/);
  assert.doesNotMatch(JSON.stringify(d.metadata)+d.fileName,/認証済架空名/);
  assert.match(d.slides.flat().join(''),/240万円/);
  assert.match(d.slides.flat().join(''),/6,500/);
  if(i<2){
   assert.match(d.slides[0].join(''),/認証済架空名 様/);
   assert.doesNotMatch(d.slides.slice(1).flat().join(''),/認証済架空名/);
  }else{
   assert.doesNotMatch(JSON.stringify(d),/認証済架空名/);
   assert.match(d.fileName,/^モデルケース/);
  }
 }
});

test('private actual rejects missing ACL/name, authorization invalidated while loading assets, and unsafe legacy fallback',async()=>{
 const {ctx,out,alerts,saves}=entrypoint();
 ctx.window.JibundenPrivateOutput=true;
 ctx.window.JibundenExportRecipient={forCustomerSlide:async()=>null};
 await ctx.generatePPTX('real');await ctx.generatePPTX('real','okome');
 let current=true;
 ctx.window.JibundenExportRecipient={forCustomerSlide:async()=>({coverRecipient:'架空 様',stillCurrent:()=>current})};
 ctx.window.JibundenOcha.assetData=async()=>{current=false;return {};};
 await ctx.generatePPTX('real');
 current=true;
 ctx.window.JibundenOkome.assetData=async()=>{current=false;return {};};
 await ctx.generatePPTX('real','okome');
 const loan=entrypoint({monthlyLoanPayment:9000});loan.ctx.window.JibundenPrivateOutput=true;
 await loan.ctx.generatePPTX('real');await loan.ctx.generatePPTX('model');
 assert.equal(loan.out.length,0);
 assert.deepEqual(out,[]);
 assert.deepEqual(saves,[]);
 assert.equal(alerts.length,4);
});
