/* No household details are stored or uploaded. Only seasonal aggregates and trial results cross tabs. */
(() => {
  'use strict';
  const match=location.hash.match(/^#trial=([a-f0-9-]{36})$/i);
  if (!match || !('BroadcastChannel' in window)) return;
  const el=id=>document.getElementById(id);
  const box=el('trialBridge'), send=el('trialSend'), status=el('trialStatus');
  const channel=new BroadcastChannel('jibunden-interview-v1:'+match[1]);
  let cfg=null, ack=null;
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
    if (p?.kind==='context'&&p.config&&!cfg) {
      cfg=p.config; send.disabled=!p.canCompare;
      setMainBill(p.seasonalBill);
      setMainDesign(cfg);
      if (p.canCompare) {
        el('batteryCap').value=cfg.capacity;
        el('batteryCap').readOnly=true;
        el('batteryOn').checked=true;
      }
      status.textContent=(p.canCompare?'本体へ戻す比較は、各案の設計値（年間発電量と蓄電池の実効容量）で計算します。充放電出力・効率・放電時間はこの画面で設定できます。':'本体に比較を戻すには、2案の年間発電量と蓄電池容量を設定して開き直してください。この画面だけの試算は使えます。')+
        (hasMainBill()?' 月別kWhが登録された季節は本体の電気明細を使います。':'');
      render();
    } else if (p?.kind==='accepted'||p?.kind==='rejected') {
      clearTimeout(ack);
      if (p.kind==='rejected') send.disabled=true;
      status.textContent=p.kind==='accepted'?'本体の比較に反映しました。元のタブへ戻ってください。':'反映できませんでした。本体側からヒアリングを開き直してください。';
    }
  };
  send.addEventListener('click',()=>{
    if (!cfg || send.disabled) return;
    if (el('csvMode').value!=='interview') {status.textContent='今回の本体連携は家電ヒアリングのみです。30分値CSVはこの画面で確認してください。';return;}
    const b=batteryConfig();
    if (b.error||!b.b||b.b.cap<=0||(!el('editTrialDesign').checked&&b.b.cap!==cfg.capacity)) {status.textContent='本体の比較に送るには「蓄電池ありも比較する」を選び、出力と効率を確認してください。';return;}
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
    channel.postMessage({kind:'result',config:cfg,design,load,lifestyle:summarizeLifestyle(inputs),sample:showSampleBadge,battery:{power:b.b.power,eff:b.b.eff,from:b.b.from},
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
