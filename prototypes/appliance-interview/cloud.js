/* Same-origin access only. Household data never enters the old shared spreadsheet. */
(() => {
 const route='/api/interview-settings', auth='/api/interview-login';
 const link=document.querySelector('.appliance-interview-card');if(!link||location.protocol!=='https:')return;
 const wrap=document.createElement('section');wrap.className='section-card';wrap.hidden=true;wrap.setAttribute('aria-label','社内DBのヒアリング保存');
 const msg=document.createElement('p');msg.setAttribute('role','status');
 const load=document.createElement('button');load.type='button';load.textContent='社内DBから読み直す';
 const save=document.createElement('button');save.type='button';save.textContent='ヒアリングを社内DBに保存';
 const google=document.createElement('div');
 const enrollment=document.createElement('details');enrollment.hidden=true;
 const summary=document.createElement('summary');summary.textContent='初めて使う方：利用を申請する';
 const explain=document.createElement('p');explain.textContent='管理者から個別に受け取った一度限りのコードを入力し、登録対象のGoogleアカウントでログインしてください。承認されるまで案件は開けません。';
 const label=document.createElement('label');label.textContent='利用申請コード ';
 const enrollmentCode=document.createElement('input');
 enrollmentCode.type='password';enrollmentCode.autocomplete='off';enrollmentCode.maxLength=32;
 enrollmentCode.placeholder='管理者から受け取ったコード';
 label.append(enrollmentCode);enrollment.append(summary,explain,label);
 const logout=document.createElement('button');logout.type='button';logout.textContent='社内DBからログアウト';logout.hidden=true;
 const staffId=document.createElement('p');staffId.hidden=true;
 const master=document.createElement('details');master.hidden=true;
 const masterTitle=document.createElement('summary');masterTitle.textContent='使用者IDマスター（管理者）';
 const staffRows=document.createElement('ul');master.append(masterTitle,staffRows);
 wrap.append(msg,enrollment,google,load,save,logout,staffId,master);link.insertAdjacentElement('afterend',wrap);
 let ready=false,authorized=false,canEnroll=false,canWrite=false,revision=null,generation=0;
 wrap.hidden=false;
 const ctx=()=>window.JibundenInterviewCase?.current()??null;
 const loadedId=()=>ctx()?.id??null;
 const show=t=>{msg.textContent=t;load.disabled=!authorized||!loadedId();save.disabled=load.disabled||!canWrite||revision===null||!window.JibundenInterviewCase?.get();google.hidden=!ready||authorized;enrollment.hidden=!canEnroll||authorized;logout.hidden=!authorized;};
 show('この端末の履歴にのみ保存できます。社内DBの利用状態を確認しています。');
 async function request(path,options={}){
  const res=await fetch(path,{...options,credentials:'same-origin',cache:'no-store'});
  return {status:res.status,body:await res.json().catch(()=>null)};
 }
 let staffGeneration=0;
 function clearStaff(){staffGeneration++;staffId.hidden=true;master.hidden=true;master.open=false;staffId.textContent='';staffRows.replaceChildren();}
 async function showStaff(){
  clearStaff();const seq=staffGeneration;
  if(!authorized)return;
  try{
   const z=await request('/api/interview-staff-master');
   if(seq!==staffGeneration||!authorized||z.status!==200||typeof z.body?.usageId!=='string')return;
   staffId.textContent='あなたの使用者ID：'+z.body.usageId;staffId.hidden=false;
   if(!Array.isArray(z.body.master))return;
   for(const row of z.body.master){
    const item=document.createElement('li');
    const role=row.role==='admin'?'全案件を閲覧・保存':row.can_read_all?'全案件を閲覧／担当案件のみ保存':'担当・付与された案件のみ';
    item.textContent=[row.display_name||'表示名未設定',row.usage_id,row.status==='approved'?'利用可':'停止中',role].join(' ｜ ');
    staffRows.append(item);
   }
   master.hidden=false;
  }catch{}
 }
 async function read(force=false){
  const id=loadedId(),seq=++generation;revision=null;canWrite=false;
  window.JibundenInterviewCase?.access?.(false,false);
  if(!authorized||!id){show(authorized?'保存済みの案件を履歴から開いてください。':'営業アカウントでログインしてください。');return;}
  show('案件のヒアリングを確認しています。');
  try{
   const z=await request(route+'?id='+encodeURIComponent(id));
   if(seq!==generation||id!==loadedId())return;
   if(z.status!==200||!z.body?.ok){if(z.status===401){authorized=false;clearStaff();google.hidden=false;}show(z.status===404?'この案件は閲覧権限がないか、社内DBの対象外です。':'社内DBを読み込めませんでした。端末内設定は変更していません。');return;}
   const server=z.body.settings,local=window.JibundenInterviewCase.get();
   if(!Number.isInteger(z.body.revision)||z.body.revision<0||(server&&!JibundenInterviewData.clean(server))){show('保存データの形式を確認してください。');return;}
   revision=z.body.revision;canWrite=z.body.canWrite===true;
   window.JibundenInterviewCase?.access?.(true,canWrite);
   if(!force&&local&&JSON.stringify(local)!==JSON.stringify(server)&&server){
    revision=null;show('端末とDBの内容が異なります。端末を自動で上書きしていません。DBの内容に切り替える場合は「読み直す」を押してください。');return;
   }
   if((server||force||typeof window.JibundenInterviewCase?.access==='function')&&!window.JibundenInterviewCase.restore(id,server)){
    revision=null;window.JibundenInterviewCase?.access?.(false,false);show('この案件のデータを画面に復元できません。編集せず管理者へ確認してください。');return;
   }
   show((server?'社内DBから読み込みました。ヒアリングを開き直すと反映されます。':'この案件の社内DB保存はまだありません。')+(canWrite?'':' 閲覧権限のみです。'));
  }catch{if(seq===generation)show('社内DBの通信に失敗しました。');}
 }
 load.onclick=()=>{if(window.JibundenInterviewCase?.get()&&!confirm('端末にあるヒアリング設定を、社内DBの内容に切り替えますか？'))return;read(true);};
 save.onclick=async()=>{
  const id=loadedId(),data=window.JibundenInterviewCase?.get(),base=revision,seq=++generation;
  if(!authorized||!canWrite||!id||base===null||!data)return;
  save.disabled=true;load.disabled=true;msg.textContent='社内DBに保存しています。';
  try{
   const z=await request(route+'?id='+encodeURIComponent(id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:base,settings:data})});
   if(seq!==generation||id!==loadedId())return;
   if(z.status===409){revision=null;show('別の端末で更新済みです。上書きせず、DBから読み直してください。');return;}
   if(z.status!==200||!z.body?.ok){
    if(z.status===401||z.status===404){revision=null;canWrite=false;window.JibundenInterviewCase?.access?.(false,false);}
    if(z.status===401){authorized=false;clearStaff();show('再度Googleでログインしてください。');return;}
    show(z.status===404?'この案件の保存権限がありません。':'社内DBに保存できませんでした。');return;
   }
   const v=await request(route+'?id='+encodeURIComponent(id));
   if(seq!==generation||id!==loadedId())return;
   if(v.status!==200||v.body?.revision!==z.body.revision||JSON.stringify(JibundenInterviewData.clean(v.body.settings))!==JSON.stringify(data)){
    revision=null;show('保存の読み戻しを確認できませんでした。再送せずDBから読み直してください。');return;
   }
   if(typeof window.JibundenInterviewCase?.access==='function')window.JibundenInterviewCase.restore(id,JibundenInterviewData.clean(v.body.settings));
   revision=v.body.revision;show('社内DBへ保存し、同じ案件で読み戻しを確認しました。');
  }catch{if(seq===generation){revision=null;show('保存結果を確認できません。再送せずDBから読み直してください。');}}
 };
 logout.onclick=async()=>{
  document.dispatchEvent(new Event('jibunden:staff-session-clearing'));
  try{
   const z=await request(auth,{method:'DELETE'});
   if(z.status!==200||!z.body?.ok)throw Error();
   generation++;authorized=false;clearStaff();canWrite=false;revision=null;
   window.JibundenInterviewCase?.access?.(false,false);
   // Remove the loaded copy from in-memory working data. Existing local histories are independent.
   const id=loadedId();if(id)window.JibundenInterviewCase.restore(id,null);
   document.dispatchEvent(new Event('jibunden:context-changed'));
   show('社内DBからログアウトしました。');
  }catch{show('ログアウトを確認できません。画面を閉じて、再度確認してください。');}
  finally{document.dispatchEvent(new Event('jibunden:staff-session-changed'));}
 };
 document.addEventListener('jibunden:interview-case',()=>{if(ready)read();});
 document.addEventListener('jibunden:interview-staged',()=>{if(ready&&authorized)show(window.JibundenInterviewCase?.get()?'端末側の変更を受け取りました。社内DBに保存するには保存ボタンを押してください。':'保存する入力を確認してください。');});
 request(auth).then(({status,body})=>{
  if(status!==200||!body?.clientId){show('社内DBは利用できません。この端末の履歴にのみ保存できます。');return;}
  ready=true;authorized=body.approved===true;canEnroll=body.enrollment===true;wrap.hidden=false;
  if(authorized){google.hidden=true;read();showStaff();}
  else show('承認済みの営業アカウントでログインしてください。');
  const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;
  s.onload=()=>{
   window.google?.accounts.id.initialize({client_id:body.clientId,callback:async (g)=>{
    if(!g?.credential)return;
    const code=canEnroll?enrollmentCode.value.trim():'';
    enrollmentCode.value='';
    document.dispatchEvent(new Event('jibunden:staff-session-clearing'));
    try{const z=await request(auth,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential:g.credential,...(code?{enrollmentCode:code}:{})})});
     authorized=z.status===200&&z.body?.approved===true;google.hidden=authorized;
     if(authorized){read();showStaff();}
     else if(z.status===202&&z.body?.pending){enrollment.open=false;show('利用申請を受け付けました。管理者の承認後、同じGoogleアカウントでログインし直してください。');}
     else show(z.status===403?'このGoogleアカウントは利用承認されていません。利用申請は指定アカウントと有効な申請コードが必要です。':'ログインできませんでした。');
    }catch{show('ログインの通信に失敗しました。');}
    finally{document.dispatchEvent(new Event('jibunden:staff-session-changed'));}
   }});
   window.google?.accounts.id.renderButton(google,{theme:'outline',text:'signin_with'});
  };
  document.head.append(s);
 }).catch(()=>{show('社内DBは利用できません。この端末の履歴にのみ保存できます。');});
})();
