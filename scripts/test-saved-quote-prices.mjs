import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');

function run(html,assert) {
  for(const item of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/src=|type=["']application/.test(item[1])) new Function(item[2]);
  }
  const visible = {};
  const el = id => visible[id] ??= {value:'',options:[],style:{},classList:{toggle(){}},
    add(option){this.options.push(option);},appendChild(child){this.child=child;},addEventListener(type,func){this[type]=func;},closest(){return this;}};
  const state = {document:{getElementById:el,createElement:()=>el('button')},Option:class {constructor(a,b){this.text=a;this.value=b;}},
    RETAILER_TRIAL:false,proposalMode:'pv_battery',bcManualEdited:false,dcManualEdited:false,dcSoManualEdited:false,
    PACKAGES:{'7+7':{cost:311,sk:7.02,bk:7.7,ag:7722,bc:1967}},
    PACKAGES_PV:{pv5:{cost:128,sk:5.46,ag:6006},pv7:{cost:145,sk:7.02,ag:7722}},
    TAB_FIELDS:['sk','bk','ag','ck','bc','sub','wy'],tepcoFields:[],POST_FIT_PURCHASERS:{},
    tariffFieldsForRestore:()=>({}), confirm:()=>state.confirmValue, confirmValue:true,
    setProposalMode:v => state.proposalMode=v,
    calc:()=>{},alert:()=>{}, autoSaveToCurrent:()=>{}, pkgDisplayName:key=>key
  };
  const scope=new Proxy(state,{has:(s,k)=>!(k in globalThis),get:(s,k)=>k===Symbol.unscopables?undefined:(k in s?s[k]:()=>{}),set:(s,k,v)=>(s[k]=v,true)});
  const f = n => {const match=html.match(new RegExp('^function '+n+'\\([^\\n]*\\) \\{[\\s\\S]*?^\\}', 'm'));assert.ok(match,n);return match[0];};
  const names=['loadDataToForm','_refreshSelectedPackages','_rebuildPkgOptions','onPkgChange','onPkgChangePv','onPkgChangeSo','onPkgExtraChange','updatePkgSummary','updatePkgSummaryPv','updatePkgSummarySo'];
  const a=html.indexOf('let packagePricesCurrent = false;'), b=html.indexOf('let loanAmountEdited = false;',a);
  const q=new Function('scope','with(scope){'+html.slice(a,b)+'\n'+names.map(f).join('\n')+
    '\nreturn {restore:loadDataToForm, refresh:_refreshSelectedPackages, rebuild:_rebuildPkgOptions, reprice:repriceQuotePackage, missing:hasMissingLockedQuotePrice, change:onPkgChange, extra:onPkgExtraChange, ready:()=>{packagePricesCurrent=true}}}')(scope);
  const so={pkgSelectSo:'pv5',ck:126,sk:5.46,ag:6006,pkgExtraSo:2};
  const saved={pkgSelect:'7+7',proposalMode:'pv_battery',ck:300,sk:7.02,bk:7.7,ag:7722,bc:1967,pkgExtra:3,systemDesignSolarOnly:so};
  const old={'7+7':{...state.PACKAGES['7+7'],cost:297}};
  const oldPV={pv5:{...state.PACKAGES_PV.pv5,cost:124}};
  const value=id=>el(id).value;
  q.restore(saved,true); assert.equal(value('ck'),300); assert.equal(value('ck-so'),126);
  q.refresh(old,oldPV); assert.equal(value('ck'),300); assert.equal(value('ck-so'),126);
  assert.equal(el('pkg-extra').disabled,true);
  el('pkg-extra').value=5;q.extra();assert.equal(value('ck'),300);el('pkg-extra').value=3;
  assert.equal(q.reprice('pb'),false);q.ready();state.confirmValue=false;
  assert.equal(q.reprice('pb'),false);assert.equal(value('ck'),300);
  el('pkg-select').value='';q.change();assert.equal(value('pkg-select'),'7+7');
  state.confirmValue=true;assert.equal(q.reprice('pb'),true);assert.equal(value('ck'),314);assert.equal(value('ck-so'),126);assert.equal(el('pkg-extra').disabled,false);
  q.restore({...saved,proposalMode:'pv_only',pkgSelectPv:'pv5',pkgExtraPv:2,ck:126},true);
  q.refresh(old,oldPV);assert.equal(value('ck'),126);assert.equal(value('ck-so'),126);
  assert.equal(q.reprice('pv'),true);assert.equal(value('ck'),130);
  assert.equal(q.reprice('so'),true);assert.equal(value('ck-so'),130);
  q.restore({...saved,pkgSelect:'retired',ck:280},true);assert.equal(value('ck'),280);
  q.rebuild('pkg-select',state.PACKAGES,key=>key);assert.equal(value('pkg-select'),'retired');
  assert.equal(q.reprice('pb'),false);
  q.restore({...saved,ck:null},true);assert.equal(value('ck'),'');assert.ok(q.missing());
  q.restore({pkgSelect:'',ck:0,systemDesignSolarOnly:{pkgSelectSo:'',ck:0}},true);assert.equal(value('ck'),0);assert.equal(value('ck-so'),0);assert.equal(q.missing(),false);
  q.restore({ck:300},false);assert.equal(value('ck'),311);
  state.PACKAGES['7+7'].cost=315;q.refresh({'7+7':{...state.PACKAGES['7+7'],cost:311}},oldPV);assert.equal(value('ck'),315);
  assert.match(html,/generatePPTX\(mode, theme=[\s\S]{0,160}hasMissingLockedQuotePrice/);
  return 'PASS: new/restore, late CSV, compare, cancellation, reprice, retired package, missing amounts and manual zero';
}
console.log(run(html,assert));
