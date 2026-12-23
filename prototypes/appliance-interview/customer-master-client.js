/* Dormant, same-origin assigned-case profile. Never use legacy proposal or storage. */
(() => {
 'use strict';
 const stationModule=new URL('../../weather-staging/weather-stations.mjs',document.currentScript.src);
 function mount(){
  const anchor=document.querySelector('[data-jibunden-customer-master]');
  if(!anchor||location.protocol!=='https:')return;
  const element=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};
  const panel=element('section');
  panel.hidden=true;panel.className='section-card';
  panel.setAttribute('aria-label','顧客情報（権限のある担当者のみ）');
  const title=element('h3','顧客情報（担当案件のみ）');
  const explain=element('p','この画面の情報は共有台帳に送信されません。お客様向け提案資料に使用する個人情報は宛名のみです。');
  const status=element('p');status.setAttribute('role','status');
  const fields=element('fieldset');
  const recipientName=element('input'), address=element('textarea');
  recipientName.type='text';recipientName.maxLength=100;address.maxLength=240;address.rows=2;
  for(const input of [recipientName,address]){
   input.autocomplete='off';input.spellcheck=false;
   input.addEventListener('keydown',e=>{if(input===recipientName&&e.key==='Enter')e.preventDefault();});
  }
  const label=(text,input)=>{const el=element('label',text);el.append(input);return el;};
  fields.append(label('宛名',recipientName),label('住所（任意・提案資料には出ません）',address));
  const confirmSite=element('input');confirmSite.type='checkbox';confirmSite.disabled=true;confirmSite.autocomplete='off';
  fields.append(label('この登録住所を太陽光の設置先として日射の地点選びに使う',confirmSite));
  let checkedAddressStation='', resolveSite=null;
  import(stationModule.href).then(module=>{
   resolveSite=module.stationFromInstallationAddress;
   confirmSite.disabled=!snapshot?.savedStationSource;
  }).catch(()=>{});

  const save=element('button','顧客情報を保存');save.type='button';save.hidden=true;
  const reload=element('button','最新の顧客情報を読み直す');reload.type='button';
  panel.append(title,explain,status,fields,save,reload);
  const banner=element('button');
  banner.type='button';banner.className='customer-master-banner';
  banner.setAttribute('aria-controls','private-customer-profile');
  banner.setAttribute('aria-expanded','false');
  banner.hidden=true;banner.disabled=true;
  const bannerText=element('strong','顧客情報を開く'), bannerStatus=element('span');
  bannerStatus.setAttribute('aria-live','polite');banner.append(bannerText,bannerStatus);
  panel.id='private-customer-profile';
  anchor.append(banner,panel);
  let generation=0, controller=null, snapshot=null, eligibleCase=null, active=true, staffChanging=false;
  const notify=typeof window.BroadcastChannel==='function'?new window.BroadcastChannel('jibunden-customer-session-v1'):null;
  const id=()=>{
   const value=window.JibundenInterviewCase?.current()?.id;
   return typeof value==='string'&&/^[1-9][0-9]{0,15}$/.test(value)&&Number.isSafeInteger(Number(value))?value:null;
  };
  const clear=()=>{
   ++generation;controller?.abort();controller=null;snapshot=null;eligibleCase=null;
   banner.hidden=true;banner.disabled=true;bannerStatus.textContent='';banner.setAttribute('aria-expanded','false');
   recipientName.value='';address.value='';status.textContent='';confirmSite.checked=false;confirmSite.disabled=true;checkedAddressStation='';
   fields.hidden=true;fields.disabled=true;save.hidden=true;save.disabled=true;reload.disabled=true;panel.hidden=true;
  };
  clear();
  window.jibundenGetConfirmedWeatherStation=()=>{
   if(!active||staffChanging||document.hidden||!snapshot||snapshot.caseId!==id()||panel.hidden||!confirmSite.checked)return '';
   return checkedAddressStation;
  };
  confirmSite.addEventListener('change',()=>{
   checkedAddressStation=confirmSite.checked&&resolveSite?resolveSite(address.value):'';
   if(confirmSite.checked&&!checkedAddressStation)status.textContent='この設置先は自動選択の対象外です。ヒアリング画面で地点を選んでください。';
  });
  address.addEventListener('input',()=>{confirmSite.checked=false;confirmSite.disabled=true;checkedAddressStation='';});
  const current=(seq,caseId)=>active&&!staffChanging&&!document.hidden&&seq===generation&&caseId===id();
  async function request(caseId,signal,options={},accessOnly=false){
   const res=await window.fetch('/api/customer-master?id='+encodeURIComponent(caseId)+(accessOnly?'&view=access':''),{
    ...options,signal,mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'
   });
   return {status:res.status,body:res.ok?await res.json():null,scope:res.headers.get('X-Customer-Write-Context')};
  }
  const populate=(caseId,r)=>{
   const value=r.body;
   if(r.status!==200||value?.ok!==true||!Number.isSafeInteger(value.revision)||value.revision<0||
      (value.recipientName!==null&&typeof value.recipientName!=='string')||
      (value.address!==null&&typeof value.address!=='string')||typeof value.canWrite!=='boolean'||
      (value.canWrite&&!/^[a-zA-Z0-9_-]{43}$/.test(r.scope??'')))return false;
   snapshot={caseId,revision:value.revision,scope:value.canWrite?r.scope:null,savedStationSource:typeof value.address==='string'&&!!value.address};
   confirmSite.disabled=!snapshot.savedStationSource||!resolveSite;confirmSite.checked=false;checkedAddressStation='';
   recipientName.value=value.recipientName??'';address.value=value.address??'';
   recipientName.readOnly=!value.canWrite;address.readOnly=!value.canWrite;
   fields.disabled=false;fields.hidden=false;save.hidden=!value.canWrite;save.disabled=!value.canWrite;
   reload.disabled=false;panel.hidden=false;
   banner.setAttribute('aria-expanded','true');bannerText.textContent='顧客情報を閉じる';
   return true;
  };
  async function load(){
   clear();bannerText.textContent='顧客情報を開く';
   const caseId=id(),seq=generation;
   if(!caseId||!current(seq,caseId))return;
   controller=new AbortController();
   try{
    const r=await request(caseId,controller.signal,{},true);
    if(!current(seq,caseId)||r.status!==200||r.body?.ok!==true||
      typeof r.body.canView!=='boolean'||typeof r.body.canWrite!=='boolean')return;
    eligibleCase=r.body.canView?caseId:null;
    banner.hidden=false;banner.disabled=!eligibleCase;
    bannerStatus.textContent=!eligibleCase?'担当外':r.body.canWrite?'担当案件・編集可':'閲覧のみ';
   }catch{}
  }
  async function openProfile(){
   const caseId=id();
   if(!eligibleCase||caseId!==eligibleCase||staffChanging||document.hidden||!active)return;
   ++generation;controller?.abort();controller=new AbortController();
   const seq=generation;
   banner.disabled=true;
   try{
    const r=await request(caseId,controller.signal);
    if(!current(seq,caseId))return;
    if(!populate(caseId,r)){await load();return;}
    banner.disabled=false;recipientName.focus();
   }catch{if(current(seq,caseId))await load();}
  }
  banner.addEventListener('click',()=>{
   if(!panel.hidden){load();return;}
   openProfile();
  });
  async function reloadProfile(){
   await load();
   if(eligibleCase)await openProfile();
  }
  const refreshNotice=(text,caseId,seq)=>{
   if(!current(seq,caseId))return;
   clear();panel.hidden=false;reload.disabled=false;status.textContent=text;
  };
  reload.addEventListener('click',reloadProfile);
  save.addEventListener('click',async()=>{
   const base=snapshot,caseId=id();
   if(!base||!base.scope||caseId!==base.caseId||!active||staffChanging||document.hidden){clear();return;}
   const name=recipientName.value.trim(),privateAddress=address.value.trim()||null;
   if(!name){status.textContent='宛名を入力してください。';recipientName.focus();return;}
   ++generation;controller?.abort();controller=new AbortController();
   const seq=generation,signal=controller.signal;
   snapshot=null;fields.disabled=true;save.disabled=true;reload.disabled=true;status.textContent='保存しています。';
   try{
    const r=await request(caseId,signal,{method:'PUT',headers:{'Content-Type':'application/json','X-Customer-Write-Context':base.scope},
     body:JSON.stringify({revision:base.revision,recipientName:name,address:privateAddress})});
    if(!current(seq,caseId))return;
    if([401,403,404].includes(r.status)){clear();return;}
    if(r.status===409){refreshNotice('別の画面で更新されました。上書きせず最新情報を読み直してください。',caseId,seq);return;}
    if(r.status===400){status.textContent='宛名と住所の入力内容を確認してください。';snapshot=base;fields.disabled=false;save.disabled=false;reload.disabled=false;return;}
    if(r.status!==200||r.body?.ok!==true||r.body.revision!==base.revision+1)throw Error();
    const observed=await request(caseId,signal);
    if(!current(seq,caseId))return;
    if([401,403,404].includes(observed.status)||observed.scope!==base.scope){clear();return;}
    if(observed.body?.revision!==r.body.revision||observed.body?.recipientName!==name.normalize('NFC')||
       observed.body?.address!==(privateAddress?.normalize('NFC')??null)||!populate(caseId,observed))throw Error();
    status.textContent='保存し、同じ案件で読み直せることを確認しました。';
   }catch{refreshNotice('保存結果を確認できません。再送せず最新情報を読み直してください。',caseId,seq);}
  });
  for(const event of ['jibunden:interview-case','jibunden:context-changed']){
   document.addEventListener(event,load);
  }
  // The parent emits this synchronously before a logout or account-switch request.
  // Broadcast only lifecycle words, never an identity, case, token or customer value.
  const setSessionChanging=changing=>{staffChanging=changing;if(changing)clear();else load();};
  document.addEventListener('jibunden:staff-session-clearing',()=>{setSessionChanging(true);notify?.postMessage('clear');});
  document.addEventListener('jibunden:staff-session-changed',()=>{setSessionChanging(false);notify?.postMessage('reload');});
  notify?.addEventListener('message',event=>{if(event.data==='clear')setSessionChanging(true);if(event.data==='reload')setSessionChanging(false);});
  document.addEventListener('input',event=>{if(event.target?.id==='cn'&&id()!==eligibleCase)load();},true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else load();});
  window.addEventListener('blur',()=>{active=false;clear();});
  window.addEventListener('pagehide',()=>{active=false;clear();});
  window.addEventListener('focus',()=>{active=true;load();});
  window.addEventListener('pageshow',()=>{active=true;load();});
  // Parent changes the case or mount point by full navigation; no stale record is retained.
  load();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});
 else mount();
})();

