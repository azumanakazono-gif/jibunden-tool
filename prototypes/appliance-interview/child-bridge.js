/* The proposal label and interview data cross only the current same-origin tab channel. */
(() => {
  'use strict';
  const match=location.hash.match(/^#trial=([a-f0-9-]{36})$/i);
  if (!match || !('BroadcastChannel' in window)) return;
  const el=id=>document.getElementById(id);
  const box=el('trialBridge'), send=el('trialSend'), status=el('trialStatus');
  const stage=el('trialStage'),stageStatus=el('trialStageStatus');
  const readNum=f=>!f||f.value===''?null:Number(f.value);
  const getSlot=(base,move)=>[readNum(base.querySelector('.hour')),readNum(base.querySelector('.hours')),readNum(base.querySelector('.freq')),move.checked];
  const readBlock=(first,move,extra)=>({first:getSlot(first,move),extra:[...extra.querySelectorAll('.extraRow')].map(row=>getSlot(row,row.querySelector('.move')))});
  function capture(){
    saveVisibleDesign();
    return JibundenInterviewData.clean({version:1,active,monthly:Object.fromEntries(Object.entries(monthly).map(([k,v])=>[k,{unknown:v.unknown,value:v.value===''?null:Number(v.value)}])),
      devices:[...els.values()].map(d=>{
        const q=s=>d.querySelector(s);
        return {id:d.dataset.id,count:readNum(q('.counts')),unit:q('.unit').value,power:readNum(q('.override')),tatami:q('.tatami')?.value??'',ecoNormal:readNum(q('.ecoSpecNormal')),ecoWinter:readNum(q('.ecoSpecWinter')),
          ...readBlock(q('.grid'),q('.cardtop .move'),q('.commonExtra')),
          season:Object.fromEntries(Object.keys(seasons).map(k=>{const p=q('.seasonPanel[data-season="'+k+'"]');
            return [k,{mode:p.querySelector('.mode').value,power:readNum(p.querySelector('.seasonOverride')),...readBlock(p.querySelector('.seasonFields'),p.querySelector('.seasonalMove .move'),p.querySelector('.seasonExtra'))}];}))};
      }),trial:el('editTrialDesign').checked?Object.fromEntries(['pv','pack'].map(k=>[k,editingDesign?.[k]??null])):null,
      battery:{enabled:el('batteryOn').checked,a2:usesA2(),capacity:el('editTrialDesign').checked&&!usesA2()?readNum(el('batteryCap')):null,power:readNum(el('batteryPower')),eff:readNum(el('batteryEff')),from:el('batteryFrom').value}});
  }
  function restore(saved){
    const data=JibundenInterviewData.clean(saved);
    if(!data)return false;
    for(const key of [...els.keys()])remove(key);
    showSampleBadge=false;
    el('sampleNote').hidden=true;
    for(const [k,v] of Object.entries(data.monthly))monthly[k]={value:v.value??'',unknown:v.unknown};
    const fields=(base,move,s)=>{for(const [i,key] of ['hour','hours','freq'].entries())base.querySelector('.'+key).value=s[i]??'';move.checked=s[3];};
    for(const saved of data.devices){
      const d=add(saved.id,undefined,saved.id==='ac'&&!device('ac')?'リビング':'');
      const q=s=>d.querySelector(s);
      q('.counts').value=saved.count??'';
      q('.unit').value=saved.unit;q('.override').value=saved.power??'';
      if(q('.tatami'))q('.tatami').value=saved.tatami;
      if(saved.id==='water'){q('.ecoSpecNormal').value=saved.ecoNormal??'';q('.ecoSpecWinter').value=saved.ecoWinter??'';}
      fields(q('.grid'),q('.cardtop .move'),saved.first);
      for(const slot of saved.extra)addSlot(q('.commonExtra .slotControls'),slot.map(v=>v??''));
      for(const [k,v] of Object.entries(saved.season)){
        const p=q('.seasonPanel[data-season="'+k+'"]');
        p.querySelector('.mode').value=v.mode;p.querySelector('.seasonOverride').value=v.power??'';
        fields(p.querySelector('.seasonFields'),p.querySelector('.seasonalMove .move'),v.first);
        for(const slot of v.extra)addSlot(p.querySelector('.seasonExtra .slotControls'),slot.map(x=>x??''));
      }
    }
    if(!el('batteryModelField').hidden&&data.battery.a2!==null){el('batteryModel').value=data.battery.a2?'a2':'base';chooseBatteryModel(true);}
    if(data.trial&&linkedDesign){
      el('editTrialDesign').checked=true;
      editingDesign=Object.fromEntries(Object.entries(data.trial).filter(([k,v])=>v&&linkedDesign[k]).map(([k,v])=>[k,{...linkedDesign[k],...v}]));
      el('editTrialDesign').onchange();
      if(!usesA2()&&data.battery.capacity!==null)el('batteryCap').value=data.battery.capacity;
    }
    el('batteryOn').checked=data.battery.enabled;
    for(const [id,v] of [['batteryPower',data.battery.power],['batteryEff',data.battery.eff],['batteryFrom',data.battery.from]])el(id).value=v??'';
    showSeason(data.active);return true;
  }
  const channel=new BroadcastChannel('jibunden-interview-v1:'+match[1]);
  let cfg=null, ack=null, stale=false, returning=null, stagedSnapshot=null, baseline=null;
  const back=el('backMain'), backNotice=el('backNotice'), backMessage=el('backMessage');
  const showBackNotice=message=>{backMessage.textContent=message;backNotice.hidden=false;};
  back.addEventListener('click',event=>{
    event.preventDefault();
    if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||returning!==null)return;
    if(stale||!cfg){
      showBackNotice('元の本編タブに切り替えてください。閉じている場合は本編を新しく開けます。');
      return;
    }
    const dirty=baseline!==JSON.stringify(capture())||el('csvFile').files.length>0;
    if(dirty&&!window.confirm('本編に渡していない入力は、このタブを閉じると残りません。このまま本編に戻りますか？'))return;
    returning=setTimeout(()=>{
      returning=null;
      showBackNotice('元の本編タブを確認できませんでした。タブ一覧から切り替えるか、本編を新しく開いてください。');
    },850);
    channel.postMessage({kind:'return-to-main'});
  });
  const heading=el('hearingProposalName');
  let linkedName='';
  function summarizeLifestyle(inputs){
    const stats=new Map();
    for(const entry of Object.values(inputs))for(const slot of entry.rows){
      if(!Object.hasOwn(presets,slot.device))continue;
      const band=slot.hour>=6&&slot.hour<10?0:slot.hour>=10&&slot.hour<17?1:slot.hour>=17&&slot.hour<21?2:3;
      const [mask,move]=stats.get(slot.device)||[0,false];
      stats.set(slot.device,[mask|(1<<band),move||slot.move]);
    }
    return [...stats].map(([id,[mask,move]])=>[id,mask,move]);
  }
  const out=(direct,discharge)=>({direct:Math.max(0,direct),discharge:Math.max(0,discharge)});
  box.hidden=false;
  channel.onmessage=e=>{
    const p=e.data;
    if(p?.kind==='context-invalidated'){
      window.jibundenRegionalWeather?.invalidateStationHint();
      stale=true; send.disabled=true;stage.disabled=true;
      if(heading){
        heading.textContent=linkedName ? '前の提案：'+linkedName+'（本体から開き直してください）' : '案件が切り替わりました。本体から開き直してください。';
        heading.parentElement.dataset.stale='true';
      }
      status.textContent='本体の案件が切り替わりました。この画面の入力は本体へ反映できません。';
      stageStatus.textContent='本体から該当案件のヒアリングを開き直してください。';
      return;
    }
    if(stale)return;
    if(p?.kind==='main-ready'&&returning!==null){
      clearTimeout(returning);
      returning=null;
      showBackNotice('このタブが自動で閉じない場合は、元の本編タブに切り替えてください。');
      window.close();
      return;
    }
    if (p?.kind==='context'&&p.config&&!cfg) {
      linkedName=typeof p.proposalName==='string'?p.proposalName.trim().slice(0,200):'';
      if(heading)heading.textContent=linkedName||'未入力（本体の「ご提案名」に入力）';
      cfg=p.config; send.disabled=!p.canCompare;
      if(showSampleBadge)el('blankSample').click();
      setMainBill(p.seasonalBill);
      window.jibundenRegionalWeather?.setStationHint(p.weatherStationHint);
      setMainDesign(cfg);
      if (p.canCompare) {
        chooseBatteryModel();
        el('batteryOn').checked=true;
      }
      stage.disabled=false;
      if(restore(p.saved))stageStatus.textContent='この案件のヒアリングを復元しました。変更した場合は本体に渡してから保存してください。';
      status.textContent=(p.canCompare?'本体へ戻す比較は、各案の設計値（年間発電量と蓄電池の実効容量）で計算します。充放電出力・効率・放電時間はこの画面で設定できます。':'本体に比較を戻すには、2案の年間発電量と蓄電池容量を設定して開き直してください。この画面だけの試算は使えます。')+
        (hasMainBill()?' 月別kWhが登録された季節は本体の電気明細を使います。':'');
      render();
      baseline=JSON.stringify(capture());
    } else if(p?.kind==='staged'||p?.kind==='stage-rejected'){
      if(p.kind==='staged'&&stagedSnapshot!==null)baseline=stagedSnapshot;
      stagedSnapshot=null;
      stageStatus.textContent=p.kind==='staged'?'本体に渡しました。元の画面でこの端末か社内DBへ保存してください。':'本体に渡せませんでした。案件のタブから開き直してください。';
    } else if (p?.kind==='accepted'||p?.kind==='rejected') {
      clearTimeout(ack);
      if (p.kind==='rejected') send.disabled=true;
      status.textContent=p.kind==='accepted'?'本体の比較に反映しました。元のタブへ戻ってください。':'反映できませんでした。本体側からヒアリングを開き直してください。';
    }
  };
  stage.addEventListener('click',()=>{
    if(showSampleBadge){stageStatus.textContent='架空サンプルは保存できません。「空欄のヒアリングに戻す」から入力してください。';return;}
    const settings=capture();
    if(!settings){stageStatus.textContent='入力値を確認してください。家電24台枠・追加使用枠は各12件まで保存できます。';return;}
    stagedSnapshot=JSON.stringify(settings);
    channel.postMessage({kind:'stage',settings});
  });
  send.addEventListener('click',()=>{
    if (!cfg || send.disabled) return;
    if (el('csvMode').value!=='interview') {status.textContent='今回の本体連携は家電ヒアリングのみです。30分値CSVはこの画面で確認してください。';return;}
    const b=batteryConfig();
    if (b.error||!b.b||b.b.cap<=0||(!el('editTrialDesign').checked&&!usesA2()&&b.b.cap!==cfg.capacity)) {status.textContent='本体の比較に送るには「蓄電池ありも比較する」を選び、出力と効率を確認してください。';return;}
    const inputs=Object.fromEntries(Object.keys(seasons).map(k=>[k,{...monthly[k],...collectSlots(k)}]));
    const selected=readTrialDesign();
    if(!selected) {status.textContent='変更した設計の太陽光容量・年間発電量を確認してください。';return;}
    const design={pvKw:selected.pv.kw,pvGeneration:selected.pv.annual,packKw:selected.pack.kw,packGeneration:selected.pack.annual,capacity:b.b.cap};
    const only=yearly(inputs,null,design.pvGeneration),pack=yearly(inputs,b.b,design.packGeneration);
    if (!only.ready||!pack.ready||only.without<=0) {status.textContent='夏・冬・春秋の使用量と家電入力をそろえてください。不足は補わず、反映しません。';return;}
    const clean=(load,g,home,withBat)=>{
      const direct=Math.max(0,Math.min(load,g,load-home));
      return out(direct,Math.min(Math.max(0,Math.min(load,g)-direct),Math.max(0,home-withBat)));
    };
    const load=only.without;
    status.textContent='本体へ送っています。';
    clearTimeout(ack);ack=setTimeout(()=>{if(status.textContent==='本体へ送っています。')status.textContent='本体のタブが開いているか確認してください。';},2200);
    channel.postMessage({kind:'result',config:cfg,design,load,profiles:{pv:only.gridBySeason,pack:pack.gridBySeason,demand:only.demandBySeason},lifestyle:summarizeLifestyle(inputs),sample:showSampleBadge,battery:{power:b.b.power,eff:b.b.eff,from:b.b.from},
      pv:[clean(load,design.pvGeneration,only.before,only.before),clean(load,design.pvGeneration,only.after,only.after)],
      pack:[clean(load,design.packGeneration,pack.before,pack.storage),clean(load,design.packGeneration,pack.after,pack.both)]});
  });
  const markEdited=()=>{
    if(status.textContent.startsWith('本体の比較に反映しました。'))status.textContent='変更した内容はまだ本体に反映されていません。必要ならもう一度「本体の比較に反映」を押してください。';
  };
  document.addEventListener('input',markEdited);
  document.addEventListener('change',markEdited);
  channel.postMessage({kind:'hello'});
})();

