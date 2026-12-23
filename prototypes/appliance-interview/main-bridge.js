/* Comparison and explicit proposal-history staging via the private tab channel. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const link = document.querySelector('.appliance-interview-card');
  const panel = byId('interview-main-result');
  const state = byId('interview-main-status');
  const output = byId('interview-main-values');
  const erase = byId('interview-main-clear');
  const currentInterview=byId('htgl-hasBill-y')?.closest('.section-card');
  const customerCard=byId('cn')?.closest('.section-card');
  if(link&&currentInterview&&customerCard&&currentInterview.parentElement===link.parentElement&&
     customerCard.parentElement===link.parentElement&&customerCard.nextElementSibling===link){
    link.insertAdjacentElement('beforebegin',currentInterview);
  }
  const lifestyleField=byId('ls-preset')?.closest('.field');
  if(link&&lifestyleField&&link.parentElement&&lifestyleField.parentElement?.parentElement===link.parentElement){
    const section=document.createElement('section');
    section.id='lifestyle-interview-followup';
    section.className='section-card';
    section.setAttribute('aria-label','生活スタイル・備考');
    link.insertAdjacentElement('afterend',section);
    section.append(lifestyleField);
  }
  if (!link || !panel || !state || !output || !erase || !('BroadcastChannel' in window)) return;
  function addTariffOutput(parentId) {
    const parent=byId(parentId);
    if(!parent)return null;
    const box=document.createElement('div');
    box.className='interview-main-note';
    box.hidden=true;
    box.setAttribute('role','status');
    parent.append(box);
    return box;
  }
  const beforeResult=addTariffOutput('before-plan-card'),afterResult=addTariffOutput('post-plan-breakdown');
  const notes=byId('ls');
  const lifestyleResult=notes?document.createElement('p'):null;
  if (lifestyleResult){
    lifestyleResult.hidden=true;
    lifestyleResult.className='interview-main-note';
    lifestyleResult.setAttribute('role','status');
    notes.insertAdjacentElement('afterend',lifestyleResult);
  }
  const applianceLabels={ac:'エアコン',water:'エコキュート',dry:'洗濯乾燥機',dish:'食器洗い乾燥機',ev:'EV充電',other:'その他の家電'};
  const timeLabels=['朝','昼','夕方','夜・深夜'];
  function cleanLifestyle(summary) {
    if(!Array.isArray(summary)||summary.length>6)return [];
    const clean=[],seen=new Set();
    for(const row of summary){
      if(!Array.isArray(row)||row.length!==3||typeof row[0]!=='string'||!Object.hasOwn(applianceLabels,row[0])||seen.has(row[0])||
        !Number.isInteger(row[1])||row[1]<1||row[1]>15||typeof row[2]!=='boolean')return [];
      seen.add(row[0]);clean.push(row);
    }
    return clean;
  }
  const page = new URL(link.getAttribute('href'), location.href);
  const nf = new Intl.NumberFormat('ja-JP', {maximumFractionDigits:1});
  const val = id => Number(byId(id)?.value || 0);
  const rounded = x => Math.round(x*1000)/1000;
  let channel = null, context = null, accepted = null, epoch = 0, queued = false, scope = null, billContext = null;
  // Calendar months match the main bill grid. Do not infer a season from an undated monthly value.
  const seasonMonths={summer:[6,7,8,9],winter:[12,1,2,3],mid:[4,5,10,11]};
  function mainBill() {
    const grid=typeof _readMonthlyGrid==='function' ? _readMonthlyGrid() : [];
    const values=Array.from({length:12},(_,i)=>{
      const raw=grid[i]?.kwh;
      if (raw==null || String(raw).trim()==='') return null;
      const n=Number(raw);
      return number(n,5000) ? n : null;
    });
    const seasonal={};
    for (const [key,months] of Object.entries(seasonMonths)) {
      const found=months.filter(m=>values[m-1]!==null);
      if(found.length) seasonal[key]={kwh:found.reduce((sum,m)=>sum+values[m-1],0)/found.length,months:found};
    }
    const count=values.filter(n=>n!==null).length;
    const activePlan=byId('kyuden-plan')?.value;
    const timeBands=Array.from({length:12},(_,i)=>{
      if(!/^(?:kyushu_denka_night|kyushu_kiji|kyushu_ohisama)$/.test(activePlan)||grid[i]?.touPlan!==activePlan)return null;
      const fields=['tou0','tou1','tou2'].map(k=>grid[i]?.[k]);
      if(fields.some(v=>v==null||String(v).trim()==='')||values[i]===null)return null;
      const amounts=fields.map(Number),sum=amounts.reduce((x,y)=>x+y,0);
      return amounts.every(x=>number(x,5000))&&sum>0&&Math.abs(sum-values[i])<=1?amounts:null;
    });
    return {seasonal,count,timeBands,total:count===12?values.reduce((sum,n)=>sum+n,0):null,stamp:JSON.stringify([values,timeBands])};
  }
  const customerScope = () => [typeof activeTab==='string'?activeTab:'',byId('cn')?.value || ''].join('\u001f');

  function mainConfig() {
    const packGeneration = val('ag'), pvGeneration = val('ag-so');
    const nominal = val('bk');
    const equipment=String(byId('sys-name')?.value??'').normalize('NFKC').replace(/\s/g,'');
    const identifiedA2=/CB-H55T77A2|スマートPVプラスA2/i.test(equipment);
    const otherBattery=/ハンファ|Qcells|QREADY|スマートPVマルチ|スマートPVプラスA1|オムロン|OMRON|シャープ|SHARP|POWERDEPO|ニチコン|テスラ|京セラ|パナソニック|Panasonic|ELIIY/i.test(equipment);
    const a2Confirmed=[7.7,15.4].includes(rounded(nominal))&&identifiedA2&&!otherBattery;
    const a2=a2Confirmed||(rounded(nominal)===7.7&&!identifiedA2&&!otherBattery);
    let capacity = nominal > 0 && typeof effectiveBatteryKwh === 'function' ? Number(effectiveBatteryKwh(nominal)) : nominal;
    if (!Number.isFinite(capacity) || capacity < 0) capacity = 0;
    return {packGeneration:rounded(packGeneration),pvGeneration:rounded(pvGeneration),capacity:rounded(capacity),nominal:rounded(nominal),a2,a2Confirmed,
      packKw:rounded(val('sk')),pvKw:rounded(val('sk-so')),
      preferredDesign:typeof proposalMode!=='undefined'&&proposalMode==='pv_only'?'pv':'pack'};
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
    // Without time-band purchase kWh from the interview, only estimate the stable, non-TOU plans here.
    const flatPair=/^kyushu_juuryo_[bc]$/.test(current)&&/^kyushu_juuryo_[bc]$/.test(post);
    if(!flatPair)return /^請求実績/.test(demand.label||'') || /^kyushu_juuryo_[bc]$/.test(current) ? {monthlyElectricBill:demand.bill,preOnly:true} : null;
    let unit = demand.unit;
    if (/^kyushu_juuryo_[bc]$/.test(post)) unit = calcJuuryoSteps(demand.usage).eff || unit;
    else if (['kyushu_ohisama','kyushu_denka_night','kyushu_kiji'].includes(post)) unit = calcEffectiveUnitPrice(post) || unit;
    else if (Number(post)>0) unit=Number(post);
    if (!number(unit,1000) || unit<=0) return null;
    const basic = /^kyushu_(juuryo_[bc]|ohisama|denka_night|kiji)$/.test(post) ? Math.round(_juuryoBasicCharge(post)) : 0;
    return {monthlyElectricBill:demand.bill,currentUnitPrice:demand.unit,postUnitPrice:unit,postPlan:post,postBasicCharge:basic};
  }
  const autoTou=document.createElement('div');
  autoTou.id='interview-auto-tou';autoTou.hidden=true;autoTou.setAttribute('aria-label','ヒアリング反映中の買電割合');
  const ratioPanel=byId('ratio-panel');
  const manualRatios=byId('interview-manual-ratios');
  (manualRatios||byId('ratio-zones'))?.insertAdjacentElement('afterend',autoTou);
  const beforeRatioPanel=byId('before-ratio-panel');
  const beforeAutoTou=document.createElement('div');
  beforeAutoTou.id='interview-before-auto-tou';beforeAutoTou.hidden=true;
  beforeAutoTou.setAttribute('aria-label','導入前の時間帯別使用量');
  beforeRatioPanel?.insertAdjacentElement('afterend',beforeAutoTou);
  function renderTouValues(target,entries,unit,{representative=false}={}){
    const zones=document.createElement('dl');
    zones.className='interview-tou-values';
    zones.setAttribute('aria-label','時間帯ごとの割合と使用量');
    for(const z of entries){
      const line=document.createElement('div');line.className='interview-tou-zone';
      const period=document.createElement('dt');period.textContent=z.label;
      const summary=document.createElement('dd');
      const share=z.pct===null?'割合なし':z.pct===0&&z.kwh>0?'1%未満':z.pct+'%';
      const quantity=z.kwh>1e-8&&z.kwh<0.05?'0.1 未満':nf.format(z.kwh);
      summary.textContent=(representative&&z.kwh<=1e-8?'試算上 0 kWh/年':share+'・'+quantity+' '+unit);
      line.append(period,summary);zones.append(line);
    }
    target.append(zones);
  }
  const measuredLabels={
    kyushu_denka_night:['平日（昼間）','休日（昼間）','夜間'],
    kyushu_kiji:['デイ','リビング','ナイト'],
    kyushu_ohisama:['おひさま','シフト','だんらん']
  };
  function resetBeforeTou(){
    beforeRatioPanel?.removeAttribute('data-interview-auto');
    beforeAutoTou.hidden=true;beforeAutoTou.replaceChildren();
  }
  function renderBeforeTou(result,timeBands){
    resetBeforeTou();
    if(!beforeRatioPanel)return;
    const plan=byId('kyuden-plan')?.value||'';
    if(!Object.hasOwn(measuredLabels,plan))return;
    const months=(timeBands||[]).filter(Boolean);
    let entries,note,title,unit;
    if(months.length){
      const sums=[0,0,0];
      for(const m of months)for(let i=0;i<3;i++)sums[i]+=m[i];
      const sum=sums.reduce((x,y)=>x+y,0);
      if(sum<=0)return;
      const raw=sums.map(x=>x/sum*100),pct=raw.map(Math.floor);
      raw.map((v,i)=>i).sort((a,b)=>(raw[b]-pct[b])-(raw[a]-pct[a])).slice(0,100-pct.reduce((x,y)=>x+y,0)).forEach(i=>pct[i]++);
      entries=sums.map((kwh,i)=>({label:measuredLabels[plan][i],pct:pct[i],kwh}));
      title='明細の実績を優先｜時間帯別の使用割合（編集不可）';
      note='時間帯別の明細 '+months.length+'／12か月。未登録分は補っていません。';
      unit=months.length===12?'kWh/年':'kWh（対象月の合計）';
    }else{
      const q=result&&JibundenInterviewTou.quote(plan,result.profiles?.demand);
      if(!q)return;
      entries=q.zones;
      title='ヒアリング反映中｜時間帯別の使用割合（編集不可）';
      note=(result.sample?'架空サンプル。':'')+'発電や蓄電池を差し引く前の家全体の使用量。ヒアリングの季節別代表日による概算です。';
      unit='kWh/年';
    }
    beforeRatioPanel.setAttribute('data-interview-auto','');
    beforeAutoTou.hidden=false;
    const heading=document.createElement('p');heading.textContent=title;beforeAutoTou.append(heading);
    renderTouValues(beforeAutoTou,entries,unit);
    const details=document.createElement('p');details.className='interview-main-note';details.textContent=note;
    beforeAutoTou.append(details);
  }
  function setTouLock(locked){
    ratioPanel?.toggleAttribute('data-interview-auto',locked);
    byId('price-breakdown')?.toggleAttribute('data-interview-legacy-breakdown',locked);
    if(manualRatios)manualRatios.disabled=locked;
    for(const id of ['btn-auto-night','btn-reset-ratio']){
      const button=byId(id);if(button)button.disabled=locked;
    }
  }
  let touScenario=0;
  function resetTou(){
    setTouLock(false);
    autoTou.hidden=true;autoTou.replaceChildren();
  }
  function renderTou(result){
    resetTou();
    if(!ratioPanel)return '';
    const plan=byId('post-kyuden-plan')?.value||'';
    if(!['kyushu_denka_night','kyushu_kiji','kyushu_ohisama'].includes(plan))return '';
    const key=result.config.preferredDesign==='pv'?'pv':'pack';
    const profile=result.profiles?.[key]?.[touScenario];
    const q=JibundenInterviewTou.quote(plan,profile);
    setTouLock(true);
    autoTou.hidden=false;
    const title=document.createElement('p');
    title.textContent='ヒアリング反映中｜電力会社から買う電気の内訳（編集不可）';
    const label=document.createElement('label');label.textContent='表示する比較条件 ';
    const select=document.createElement('select');
    for(const [i,n] of ['今の使い方','選んだ家電を昼へ'].entries()){
      const o=document.createElement('option');o.value=String(i);o.textContent=n;select.add(o);
    }
    select.value=String(touScenario);
    select.onchange=()=>{touScenario=Number(select.value);recheck();autoTou.querySelector('select')?.focus();};
    label.append(select);autoTou.append(title,label);
    if(!q){
      const note=document.createElement('p');note.className='interview-main-note';
      note.textContent='時間帯別の買電量を確定できません。このヒアリング比較には手動割合を使いません。ヒアリングを確認して再反映するか、「反映を解除」で手動に戻してください。既存の見積計算は変更しません。';
      autoTou.append(note);
      return note.textContent;
    }
    const caution=document.createElement('p');caution.className='interview-main-note';
    caution.textContent='季節別の代表日による概算です。日ごとの天候のばらつきは未反映。「試算上 0」でも、曇りや雨の日は買電が発生します。割合は家全体の使用量ではなく、導入後の買電量を分母としています。';
    autoTou.append(caution);
    renderTouValues(autoTou,q.zones,'kWh/年',{representative:true});
    const note=document.createElement('p');note.className='interview-main-note';
    note.textContent=(result.sample?'架空サンプル｜':'')+'買電 '+nf.format(q.kwh)+' kWh/年。'
      +(q.kwh?'時間帯別の電力量料金 約'+Math.round(q.yen/12).toLocaleString('ja-JP')+' 円/月。':'買電量がゼロのため、割合は算出しません。')
      +(q.calendarYear?' セレクト22想定。平日・休日も同じ季節別代表日を使い、'+q.calendarYear+'年の実際の平日・休日の日数で配分した概算です。':' 季節別代表日の概算。')
      +'基本料・燃料費調整・再エネ賦課金は含みません。既存の見積計算には反映しません。';
    const source=document.createElement('a');source.href=q.source;source.target='_blank';source.rel='noopener noreferrer';source.textContent='九電の料金表（2026年11月改定）';note.append(' ',source);
    if(q.holidaySource){const calendar=document.createElement('a');calendar.href=q.holidaySource;calendar.target='_blank';calendar.rel='noopener noreferrer';calendar.textContent='内閣府の祝日表';note.append(' ／ ',calendar);}
    autoTou.append(note);
    return '';
  }
  function clear(message) {
    resetTou();resetBeforeTou();touScenario=0;
    accepted=null; output.replaceChildren(); erase.hidden=true;
    for(const box of [beforeResult,afterResult,lifestyleResult])if(box){box.hidden=true;box.replaceChildren();}
    state.textContent=message;
  }
  function rows(result) {
    const specs=[['太陽光のみ','pv',result.config.pvGeneration],['太陽光＋蓄電池','pack',result.config.packGeneration]];
    const labels = ['今の使い方','選んだ家電を昼へ'];
    const load=result.load;
    const cfg=result.config, original=result.baseConfig;
    const changed=['pvKw','pvGeneration','packKw','packGeneration','capacity'].some(k=>cfg[k]!==original[k]);
    let previewRate=null;
    try { if (!result.sample && (result.billCount===0 || result.billCount===12)) previewRate=readPlan(load); } catch {}
    const ratePlan=previewRate&&!previewRate.preOnly?previewRate:null;
    const projected={pv:[],pack:[]};
    const tb=document.createElement('tbody');
    for (const [label,key,generation] of specs) for (let i=0;i<2;i++) {
      const p=result[key][i], used=Math.min(load,generation,p.direct+p.discharge);
      const row=tb.insertRow();
      const inputs={monthlyElectricBill:0,currentUnitPrice:1,postUnitPrice:1,postPlan:'',postBasicCharge:0,
        ...ratePlan,totalConstructionCost:0,subsidyAmount:0,warrantyYears:1,annualGenerationKWh:generation,
        annualConsumptionKWh:load,directConsumptionKWh:Math.min(used,p.direct),batteryConsumptionKWh:Math.max(0,used-p.direct)};
      const model=calcMetrics(inputs);
      projected[key].push({bought:model.remainKWh,yearlyBill:ratePlan?model.remainBill*12:null});
      const values=[label+'｜'+labels[i],nf.format(used),nf.format(100*used/generation)+'%',
        nf.format(100*used/load)+'%',nf.format(model.remainKWh),ratePlan?nf.format(model.annualSaving)+' 円':'—'];
      for(const v of values) row.insertCell().textContent=v;
    }
    const title=document.createElement('p');
    title.textContent=(result.sample?'架空サンプル':result.billCount===12?'電気明細12か月＋家電ヒアリング':result.billCount>0?'電気明細 '+result.billCount+'/12か月＋家電ヒアリング（年間は概算）':'家電ヒアリング・季節別概算')+'｜年間使用量 '+nf.format(load)+' kWh。発電量：太陽光のみ '+nf.format(result.config.pvGeneration)+' kWh、創蓄 '+nf.format(result.config.packGeneration)+' kWh。';
    const design=document.createElement('p');
    const fmtKw=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:3});
    design.className='interview-main-note';
    design.textContent=(changed?'ヒアリングで変更した試算条件（元の設計は変更していません）':'本体の設計条件')+'：太陽光のみ '+fmtKw.format(cfg.pvKw)+' kW、太陽光＋蓄電池 '+fmtKw.format(cfg.packKw)+' kW。';
    const table=document.createElement('table');
    const head=table.createTHead().insertRow();
    for(const name of ['条件','自家消費 kWh/年','自家消費率','家の電気を賄う割合','買電 kWh/年','買電額の削減/年']) {
      const cell=document.createElement('th'); cell.scope='col'; cell.textContent=name; head.append(cell);
    }
    table.append(tb);
    const scroll=document.createElement('div');scroll.style.overflowX='auto';scroll.append(table);
    const note=document.createElement('p');note.className='interview-main-note';
    note.textContent=(ratePlan?'円表示は従量電灯B/Cの年平均月による概算。時間帯別の料金精算・売電収入は含めません。':result.billCount>0&&result.billCount<12?'未登録月を含むため年間は概算です。円表示は行いません。':'円表示は架空例では出しません。従量電灯B/Cで、本体とヒアリングの年間使用量が月平均1 kWh以内で一致するときのみ、導入後の円表示を行います。')
      +' 蓄電池：実効 '+nf.format(result.config.capacity)+' kWh、'+nf.format(result.battery.power)+' kW、往復効率 '+nf.format(result.battery.eff*100)+'%、放電開始 '+nf.format(result.battery.from)+'時。';
    output.replaceChildren(title,design,scroll,note);
    renderBeforeTou(result,billContext?.timeBands);
    const touFallback=renderTou(result);
    const amount=n=>nf.format(n)+' kWh/年';
    const money=n=>nf.format(Math.round(n))+' 円/年';
    if(lifestyleResult){lifestyleResult.hidden=true;lifestyleResult.replaceChildren();}
    if(lifestyleResult&&result.lifestyle.length){
      lifestyleResult.hidden=false;
      const uses=result.lifestyle.map(([id,mask])=>applianceLabels[id]+'（'+timeLabels.filter((_,i)=>mask&(1<<i)).join('・')+'）');
      const moved=result.lifestyle.filter(([, ,move])=>move).map(([id])=>applianceLabels[id]);
      lifestyleResult.textContent=(result.sample?'架空サンプル｜':'')+'家電ヒアリングの要約：'+uses.join('、')+'。'+(moved.length?'昼12時へ移す候補：'+moved.join('、')+'。':'昼へ移す家電の指定なし。')+' 時間帯は使い始めの目安です。';
    }
    if(beforeResult){
      beforeResult.hidden=false;
      beforeResult.textContent='ヒアリング反映（試算）｜導入前の年間使用量：'+amount(load)
        +(previewRate?' ／ 電気代 '+money(previewRate.monthlyElectricBill*12)+'（本体の導入前条件）':'');
    }
    if(afterResult){
      afterResult.hidden=false;
      const key=cfg.preferredDesign==='pv'?'pv':'pack';
      const [asIs,moved]=projected[key];
      const option=key==='pv'?'太陽光のみ':'太陽光＋蓄電池';
      const entry=x=>amount(x.bought)+(x.yearlyBill==null?'':'（概算 '+money(x.yearlyBill)+'）');
      afterResult.textContent='ヒアリング反映（'+option+'の試算）｜買電量：今の使い方 '+entry(asIs)+' ／ 選んだ家電を昼へ '+entry(moved)
        +(ratePlan?'。年平均月による概算。':'。金額は試算条件がそろう場合のみ。')+(touFallback?' '+touFallback:'');
    }
  }
  function recheck() {
    queued=false;
    if (!accepted) return;
    if (scope!==customerScope() || !equal(accepted.baseConfig,mainConfig()) || billContext?.stamp!==mainBill().stamp) { clear('システム設計または月別の電気明細が変わりました。ヒアリングを開き直して再反映してください。');return;}
    rows(accepted);
  }
  function closeInterviewChannel(message) {
    if(!channel)return;
    epoch++;
    channel.postMessage({kind:'context-invalidated'});
    channel.close();channel=null;
    if(message)clear(message);
  }
  function displayProposalName() {
    const el=byId('cn');
    const text=(el?.value||'').trim();
    return text && text!==el?.defaultValue?.trim() ? text.slice(0,200) : '';
  }
  const onInput=e=>{
    if(autoTou.contains(e.target))return;
    if(channel&&scope!==customerScope()){
      closeInterviewChannel('提案が切り替わりました。ヒアリングを開き直してください。');
      return;
    }
    if(!queued&&accepted){queued=true;setTimeout(recheck,0);}
  };
  document.addEventListener('jibunden:context-changed',()=>closeInterviewChannel('案件・入力タブを切り替えたため、ヒアリングの反映を解除しました。'));
  document.addEventListener('input',onInput);
  document.addEventListener('change',onInput);
  document.addEventListener('click',onInput);
  erase.addEventListener('click',()=>{closeInterviewChannel(); clear('反映を解除しました。既存の試算は変更されていません。');});
  link.addEventListener('click',event=>{
    if (!window.crypto?.randomUUID) {link.href=page.href;return;}
    const cfg=mainConfig();
    const weatherCaseId=window.JibundenInterviewCase?.current()?.id;
    const weatherStationHint=window.jibundenGetConfirmedWeatherStation?.();
    const canCompare=cfg.pvGeneration>0 && cfg.packGeneration>0 && cfg.pvKw>0 && cfg.packKw>0 && cfg.capacity>0;
    const params=new URL(page); const token=crypto.randomUUID(); params.hash='trial='+token;
    link.href=params.href; panel.hidden=false;
    closeInterviewChannel(); const n=++epoch; const proposalName=displayProposalName(); channel=new BroadcastChannel('jibunden-interview-v1:'+token); context=cfg; scope=customerScope(); billContext=mainBill();
    clear('');erase.hidden=false;
    state.textContent=canCompare?'ヒアリング画面で「本体の比較に反映」を押してください。':'電気明細は引き継ぎます。本体に比較を戻すには、2案の年間発電量と蓄電池容量を設定して開き直してください。';
    channel.onmessage=event=>{
      if (n!==epoch) return;
      const p=event.data;
      if(p?.kind==='return-to-main'){
        if(scope===customerScope()){
          channel.postMessage({kind:'main-ready'});
          window.focus();
        }
        return;
      }
      if (p?.kind==='hello') {
        if(scope!==customerScope() || billContext.stamp!==mainBill().stamp || !equal(context,mainConfig())) {
          channel.postMessage({kind:'rejected'});return;
        }
        channel.postMessage({kind:'context',config:context,seasonalBill:billContext.seasonal,canCompare,saved:readApplianceInterview(),proposalName,weatherStationHint:weatherCaseId&&weatherCaseId===window.JibundenInterviewCase?.current()?.id&&/^(?:82182|82306|82317)$/.test(weatherStationHint)?weatherStationHint:null});return;
      }
      if(p?.kind==='stage'){
        const valid=scope===customerScope()&&equal(context,mainConfig())&&billContext.stamp===mainBill().stamp;
        if(!valid||!stageApplianceInterview(p.settings)){channel.postMessage({kind:'stage-rejected'});return;}
        state.textContent='ヒアリング入力を受け取りました。「データ保存」でこの端末の履歴に残せます。別端末から開く場合は社内DBに保存してください。';
        document.dispatchEvent(new Event('jibunden:interview-staged'));
        channel.postMessage({kind:'staged'});return;
      }
      if (p?.kind!=='result') return;
      if (!canCompare) {channel.postMessage({kind:'rejected'});return;}
      if (scope!==customerScope() || !equal(context,mainConfig()) || !equal(context,p.config) || billContext.stamp!==mainBill().stamp) {state.textContent='システム設計または月別の電気明細が変わりました。ヒアリングを開き直してください。';channel.postMessage({kind:'rejected'});return;}
      const battery=p.battery, design=p.design;
      if(!design || !['packGeneration','pvGeneration','packKw','pvKw','capacity'].every(k=>
        number(design[k],k.endsWith('Generation')?300000:100) && design[k]>0)) {channel.postMessage({kind:'rejected'});return;}
      const comparison={...context,...Object.fromEntries(['packGeneration','pvGeneration','packKw','pvKw','capacity'].map(k=>[k,design[k]]))};
      if (!number(p.load,60000)||p.load<=0||typeof p.sample!=='boolean'||(billContext.count>0 && p.sample)||
          (billContext.total!==null && Math.abs(billContext.total-p.load)>1e-6)||!battery||!number(battery.power,30)||battery.power<=0||
          !number(battery.eff,1)||battery.eff<=0||![16,17,18,19,20,21].includes(battery.from)||
          !Array.isArray(p.pv)||!Array.isArray(p.pack)||p.pv.length!==2||p.pack.length!==2||
          !p.pv.every(x=>validParts(x,comparison.pvGeneration,p.load)&&x.discharge===0)||
          !p.pack.every(x=>validParts(x,comparison.packGeneration,p.load))) {channel.postMessage({kind:'rejected'});return;}
      const profiles={};
      for(const [key,g] of [['pv',comparison.pvGeneration],['pack',comparison.packGeneration]]){
        profiles[key]=p[key].map((row,i)=>JibundenInterviewTou.checked(p.profiles?.[key]?.[i],Math.max(0,p.load-Math.min(p.load,g,row.direct+row.discharge))));
      }
      profiles.demand=JibundenInterviewTou.checked(p.profiles?.demand,p.load);
      touScenario=0;
      accepted={profiles,config:comparison,baseConfig:context,load:p.load,sample:p.sample,billCount:billContext.count,lifestyle:cleanLifestyle(p.lifestyle),battery,pv:p.pv,pack:p.pack};
      rows(accepted); erase.hidden=false;
      state.textContent='本体のヒアリング比較に反映しました。見積・帳票には保存されません。';
      channel.postMessage({kind:'accepted'});
    };
  });
})();

