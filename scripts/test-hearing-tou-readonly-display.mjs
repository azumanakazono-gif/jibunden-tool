import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
const fromRepo=new URL('../prototypes/appliance-interview/main-bridge.js',import.meta.url);
const source=readFileSync(process.env.JIBUNDEN_TEST_MAIN_BRIDGE||fromRepo,'utf8');
const start=source.indexOf("  const autoTou=document.createElement");
const end=source.indexOf('  function clear(message)',start);
assert.ok(start>=0&&end>start);
function setup(quote){
 const dom=new JSDOM('<div id="ratio-panel"><fieldset id="interview-manual-ratios"><input type="range"></fieldset><button id="btn-auto-night"></button><button id="btn-reset-ratio"></button></div><div id="price-breakdown"></div><div id="before-ratio-panel"><input type="range"></div><select id="kyuden-plan"><option value="kyushu_denka_night">電化でナイト</option><option value="unsupported">その他</option></select><select id="post-kyuden-plan"><option value="kyushu_denka_night">電化でナイト</option><option value="unsupported">その他</option></select>');
 const document=dom.window.document, byId=id=>document.getElementById(id);
 const init=new Function('document','byId','JibundenInterviewTou','nf','recheck',source.slice(start,end)+'\nreturn {autoTou,renderTou,resetTou,beforeAutoTou,renderBeforeTou,resetBeforeTou};');
 return {document,byId,...init(document,byId,{quote},new Intl.NumberFormat('ja-JP'),()=>{})};
}
const model={config:{preferredDesign:'pv'},profiles:{pv:[[]],pack:[[]]},sample:false};
test('applied hearing displays read-only numbers, never a slider, and unlocks the manual controls on reset',()=>{
 const ui=setup(()=>({zones:[{label:'夜間',pct:65,kwh:1300}],kwh:2000,yen:10000,source:'https://example.test'}));
 assert.equal(ui.renderTou(model),'');
 assert.equal(ui.byId('ratio-panel').hasAttribute('data-interview-auto'),true);
 assert.equal(ui.byId('interview-manual-ratios').disabled,true);
 assert.match(ui.autoTou.textContent,/ヒアリング反映中.*夜間65%・1,300 kWh\/年/s);
 assert.equal(ui.autoTou.querySelectorAll('input,[role=slider]').length,0);
 assert.equal(ui.autoTou.querySelector('dt').textContent,'夜間');
 ui.resetTou();
 assert.equal(ui.byId('interview-manual-ratios').disabled,false);
 assert.equal(ui.autoTou.hidden,true);
});
test('missing calculation does not show a fake zero slider or an editable manual value',()=>{
 const ui=setup(()=>null);
 assert.match(ui.renderTou(model),/時間帯別の買電量を確定できません/);
 assert.equal(ui.autoTou.querySelectorAll('input,[role=slider]').length,0);
 assert.equal(ui.byId('interview-manual-ratios').disabled,true);
 ui.byId('post-kyuden-plan').value='unsupported';ui.renderTou(model);
 assert.equal(ui.autoTou.hidden,true);
 assert.equal(ui.byId('interview-manual-ratios').disabled,false);
});


test('before card prefers complete measured bands for their actual months and removes all sliders',()=>{
 const ui=setup(()=>{throw new Error('measured data must win');});
 ui.renderBeforeTou(model,[[120,90,90],null]);
 assert.equal(ui.byId('before-ratio-panel').hasAttribute('data-interview-auto'),true);
 assert.match(ui.beforeAutoTou.textContent,/明細の実績を優先.*40%・120 kWh（対象月の合計）.*1／12か月/s);
 assert.equal(ui.beforeAutoTou.querySelectorAll('input,[role=slider]').length,0);
 ui.resetBeforeTou();assert.equal(ui.beforeAutoTou.hidden,true);assert.equal(ui.byId('before-ratio-panel').hasAttribute('data-interview-auto'),false);
});
test('before uses demand, not post-install purchase profile, and stays manual if no profile can be displayed',()=>{
 const before={summer:[3]},post={summer:[1]};let calls=0;
 const ui=setup((_plan,profile)=>{assert.equal(profile,before);calls++;return {zones:[{label:'夜間',pct:100,kwh:360}]};});
 const hearing={profiles:{demand:before,pv:[post]}};
 ui.renderBeforeTou(hearing,[]);
 assert.equal(calls,1);assert.match(ui.beforeAutoTou.textContent,/ヒアリング反映中.*360 kWh\/年/s);
 assert.equal(ui.beforeAutoTou.querySelectorAll('input,[role=slider]').length,0);
 ui.byId('kyuden-plan').value='unsupported';ui.renderBeforeTou(hearing,[]);
 assert.equal(ui.beforeAutoTou.hidden,true);assert.equal(ui.byId('before-ratio-panel').hasAttribute('data-interview-auto'),false);
});

test('both entry points disable legacy ledger before network use on every preview origin',()=>{
 const main=readFileSync(process.env.JIBUNDEN_TEST_MAIN_HTML||new URL('../index.html',import.meta.url),'utf8');
 const pay=readFileSync(process.env.JIBUNDEN_TEST_PAYMENT_HTML||new URL('../payment-options.html',import.meta.url),'utf8');
 for(const [entry,identifier] of [[main,'GAS_SHEET_ENDPOINT'],[pay,'PAYMENT_CUSTOMER_DB_URL']]){
  const def=entry.split('\n').find(line=>line.startsWith('const '+identifier));
  const get=new Function('location','window',def+'return '+identifier);
  for(const origin of ['https://candidate.vercel.app','https://other.example','null','http://jibunden-tool.vercel.app'])
   assert.equal(get({origin},{JIBUNDEN_GAS_URL:'https://do-not-use.invalid'}),'');
  assert.match(get({origin:'https://jibunden-tool.vercel.app'},{}),/^https:\/\/script\.google\.com\//);
 }
 assert.match(main,/if \(!GAS_SHEET_ENDPOINT\).*return Promise.resolve\(\);/);
 assert.equal(pay.match(/if\(!PAYMENT_CUSTOMER_DB_URL\)throw/g)?.length,2);
});

test('only the representative-day purchase card uses zero warning and never rounds tiny positive purchases to zero',()=>{
 const ui=setup(()=>({zones:[{label:'昼',pct:0,kwh:0},{label:'朝',pct:0,kwh:0.02}],kwh:.02,yen:0,source:'https://example.test'}));
 ui.renderTou(model);
 assert.match(ui.autoTou.textContent,/電力会社から買う電気の内訳/);
 assert.match(ui.autoTou.textContent,/日ごとの天候のばらつきは未反映/);
 assert.match(ui.autoTou.textContent,/曇りや雨の日は買電が発生/);
 assert.match(ui.autoTou.textContent,/昼試算上 0 kWh\/年/);
 assert.match(ui.autoTou.textContent,/朝1%未満・0.1 未満 kWh\/年/);
});
