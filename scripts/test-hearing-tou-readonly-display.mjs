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
 const dom=new JSDOM('<div id="ratio-panel"><fieldset id="interview-manual-ratios"><input type="range"></fieldset><button id="btn-auto-night"></button><button id="btn-reset-ratio"></button></div><div id="price-breakdown"></div><select id="post-kyuden-plan"><option value="kyushu_denka_night">電化でナイト</option><option value="unsupported">その他</option></select>');
 const document=dom.window.document, byId=id=>document.getElementById(id);
 const init=new Function('document','byId','JibundenInterviewTou','nf','recheck',source.slice(start,end)+'\nreturn {autoTou,renderTou,resetTou};');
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
