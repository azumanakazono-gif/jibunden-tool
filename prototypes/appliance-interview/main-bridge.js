/* Session-only bridge for the appliance interview preview. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const link = document.querySelector('.appliance-interview-card');
  const panel = byId('interview-main-result');
  const state = byId('interview-main-status');
  const output = byId('interview-main-values');
  const erase = byId('interview-main-clear');
  if (!link || !panel || !state || !output || !erase || !('BroadcastChannel' in window)) return;
  const page = new URL(link.getAttribute('href'), location.href);
  const nf = new Intl.NumberFormat('ja-JP', {maximumFractionDigits:1});
  const val = id => Number(byId(id)?.value || 0);
  const rounded = x => Math.round(x*1000)/1000;
  let channel = null, context = null, accepted = null, epoch = 0, queued = false, scope = null;
  const customerScope = () => [typeof activeTab==='string'?activeTab:'',byId('cn')?.value || ''].join('\u001f');

  function mainConfig() {
    const packGeneration = val('ag'), pvGeneration = val('ag-so');
    const nominal = val('bk');
    let capacity = nominal > 0 && typeof effectiveBatteryKwh === 'function' ? Number(effectiveBatteryKwh(nominal)) : nominal;
    if (!Number.isFinite(capacity) || capacity < 0) capacity = 0;
    return {packGeneration:rounded(packGeneration),pvGeneration:rounded(pvGeneration),capacity:rounded(capacity),nominal:rounded(nominal)};
  }
  function equal(a,b) { return !!a && !!b && Object.keys(a).every(k => a[k] === b[k]); }
  function number(v,max) { return typeof v==='number' && Number.isFinite(v) && v>=0 && v<=max; }
  function validParts(p,g,load) {
    if (!p || !number(p.direct,Math.min(g,load)+.05) || !number(p.discharge,Math.min(g,load)+.05)) return false;
    return p.direct+p.discharge<=Math.min(g,load)+.05;
  }
  function readPlan(load) {
    const current = byId('kyuden-plan')?.value || '', post = byId('post-kyuden-plan')?.value || '';
    const data = typeof activeTab !== 'undefined' && activeTab==='hypothesis' ? hypData : custData;
    if (typeof beforeBillBasis !== 'function' || typeof calcMetrics !== 'function' || !current) return null;
    const demand = beforeBillBasis({mb:val('mb'),mkwh:val('mkwh'),monthly:_readMonthlyGrid(),
      actualEntry:!!data?.hasBill && billManuallyEntered && mkwhManualEdited,plan:current,
      savedTariff:hasTepco(current)?Object.fromEntries(tepcoFields.map(k=>[k,byId('tepco-'+k)?.value])):null});
    if (!number(demand?.bill,1000000) || demand.bill<=0 || !Number.isFinite(demand.usage) || demand.usage<=0 ||
        Math.abs(demand.usage*12-load)>12 || /blocked/.test(document.body.className)) return null;
    let unit = demand.unit;
    if (/^kyushu_juuryo_[bc]$/.test(post)) unit = calcJuuryoSteps(demand.usage).eff || unit;
    else if (['kyushu_ohisama','kyushu_denka_night','kyushu_kiji'].includes(post)) unit = calcEffectiveUnitPrice(post) || unit;
    else if (Number(post)>0) unit=Number(post);
    if (!number(unit,1000) || unit<=0) return null;
    const basic = /^kyushu_(juuryo_[bc]|ohisama|denka_night|kiji)$/.test(post) ? Math.round(_juuryoBasicCharge(post)) : 0;
    return {monthlyElectricBill:demand.bill,currentUnitPrice:demand.unit,postUnitPrice:unit,postPlan:post,postBasicCharge:basic};
  }
  function clear(message) {
    accepted=null; output.replaceChildren(); erase.hidden=true;
    state.textContent=message;
  }
  function rows(result) {
    const specs=[['太陽光のみ','pv',result.config.pvGeneration],['太陽光＋蓄電池','pack',result.config.packGeneration]];
    const labels = ['今の使い方','選んだ家電を昼へ'];
    const load=result.load;
    let ratePlan=null;
    try { if (!result.sample) ratePlan=readPlan(load); } catch {}
    const tb=document.createElement('tbody');
    for (const [label,key,generation] of specs) for (let i=0;i<2;i++) {
      const p=result[key][i], used=Math.min(load,generation,p.direct+p.discharge);
      const row=tb.insertRow();
      const inputs={monthlyElectricBill:0,currentUnitPrice:1,postUnitPrice:1,postPlan:'',postBasicCharge:0,
        ...ratePlan,totalConstructionCost:0,subsidyAmount:0,warrantyYears:1,annualGenerationKWh:generation,
        annualConsumptionKWh:load,directConsumptionKWh:Math.min(used,p.direct),batteryConsumptionKWh:Math.max(0,used-p.direct)};
      const model=calcMetrics(inputs);
      const values=[label+'｜'+labels[i],nf.format(used),nf.format(100*used/generation)+'%',
        nf.format(100*used/load)+'%',nf.format(model.remainKWh),ratePlan?nf.format(model.annualSaving)+' 円':'—'];
      for(const v of values) row.insertCell().textContent=v;
    }
    const title=document.createElement('p');
    title.textContent=(result.sample?'架空サンプル':'家電ヒアリング・季節別概算')+'｜年間使用量 '+nf.format(load)+' kWh。発電量：太陽光のみ '+nf.format(result.config.pvGeneration)+' kWh、創蓄 '+nf.format(result.config.packGeneration)+' kWh。';
    const table=document.createElement('table');
    const head=table.createTHead().insertRow();
    for(const name of ['条件','自家消費 kWh/年','自家消費率','家の電気を賄う割合','買電 kWh/年','買電額の削減/年']) {
      const cell=document.createElement('th'); cell.scope='col'; cell.textContent=name; head.append(cell);
    }
    table.append(tb);
    const scroll=document.createElement('div');scroll.style.overflowX='auto';scroll.append(table);
    const note=document.createElement('p');note.className='interview-main-note';
    note.textContent=(ratePlan?'円表示は本体の料金設定による概算。時間帯別の料金精算・売電収入は含めません。':'円表示は架空例では出しません。実データでも、本体の年間使用量とヒアリングの年間使用量が月平均1 kWh以内で一致し、料金条件があるときのみ表示します。')
      +' 蓄電池：実効 '+nf.format(result.config.capacity)+' kWh、'+nf.format(result.battery.power)+' kW、往復効率 '+nf.format(result.battery.eff*100)+'%、放電開始 '+nf.format(result.battery.from)+'時。';
    output.replaceChildren(title,scroll,note);
  }
  function recheck() {
    queued=false;
    if (!accepted) return;
    if (scope!==customerScope() || !equal(accepted.config,mainConfig())) { clear('設備条件が変わりました。ヒアリングを開き直して再反映してください。');return;}
    rows(accepted);
  }
  const onInput=()=>{if(!queued&&accepted){queued=true;setTimeout(recheck,0);}};
  document.addEventListener('jibunden:context-changed',()=>{if(!channel) return; epoch++; channel.close(); channel=null; clear('案件・入力タブを切り替えたため、ヒアリングの反映を解除しました。');});
  document.addEventListener('input',onInput);
  document.addEventListener('change',onInput);
  document.addEventListener('click',onInput);
  erase.addEventListener('click',()=>{epoch++; channel?.close(); channel=null; clear('反映を解除しました。既存の試算は変更されていません。');});
  link.addEventListener('click',event=>{
    if (!window.crypto?.randomUUID) return;
    const cfg=mainConfig();
    if (!(cfg.pvGeneration>0 && cfg.packGeneration>0 && cfg.capacity>0)) {
      link.href=page.href; state.textContent='比較する2案の年間発電量と蓄電池容量を先に設定してください。単体ヒアリングは開けます。'; panel.hidden=false; return;
    }
    const params=new URL(page); const token=crypto.randomUUID(); params.hash='trial='+token;
    link.href=params.href; panel.hidden=false;
    const n=++epoch; channel?.close(); channel=new BroadcastChannel('jibunden-interview-v1:'+token); context=cfg; scope=customerScope();
    accepted=null; output.replaceChildren();erase.hidden=false;
    state.textContent='ヒアリング画面で「本体の比較に反映」を押してください。';
    channel.onmessage=event=>{
      if (n!==epoch) return;
      const p=event.data;
      if (p?.kind==='hello') {channel.postMessage({kind:'context',config:context});return;}
      if (p?.kind!=='result') return;
      if (scope!==customerScope() || !equal(context,mainConfig()) || !equal(context,p.config)) {state.textContent='設備条件が変わりました。ヒアリングを開き直してください。';channel.postMessage({kind:'rejected'});return;}
      const battery=p.battery;
      if (!number(p.load,60000)||p.load<=0||typeof p.sample!=='boolean'||!battery||!number(battery.power,30)||battery.power<=0||
          !number(battery.eff,1)||battery.eff<=0||![16,17,18,19,20,21].includes(battery.from)||
          !Array.isArray(p.pv)||!Array.isArray(p.pack)||p.pv.length!==2||p.pack.length!==2||
          !p.pv.every(x=>validParts(x,context.pvGeneration,p.load)&&x.discharge===0)||
          !p.pack.every(x=>validParts(x,context.packGeneration,p.load))) {channel.postMessage({kind:'rejected'});return;}
      accepted={config:context,load:p.load,sample:p.sample,battery,pv:p.pv,pack:p.pack};
      rows(accepted); erase.hidden=false;
      state.textContent='本体のヒアリング比較に反映しました。見積・帳票には保存されません。';
      channel.postMessage({kind:'accepted'});
    };
  });
})();
