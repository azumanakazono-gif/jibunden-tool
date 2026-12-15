const statuses = {
  open: '受付中（公表時点）',
  upcoming: '受付開始前',
  closed: '受付終了・既存案件の参照用',
  verify: '受付状況を要確認',
};

export function verifiedSubsidyPrograms(data, today) {
  if (data?.schemaVersion !== 1 || !Array.isArray(data.programs)) return [];
  const rows = data.programs.filter(record => {
    if (!record || !['open', 'closed', 'upcoming', 'verify'].includes(record.status)) return false;
    if (!['id','title','jurisdiction','fiscalYear','equipment','amountRule'].every(k=>typeof record[k]==='string' && record[k].trim())) return false;
    if (!['allowed','prohibited','unverified'].includes(record.fitPolicy)) return false;
    if (!day(record.verifiedOn) || record.verifiedOn > today || (record.applicationDeadline!=null && !day(record.applicationDeadline))) return false;
    if (record.reportDeadline != null && !day(record.reportDeadline)) return false;
    if (!Array.isArray(record.conditions) || record.conditions.length===0 || record.conditions.some(x=>typeof x!=='string'||!x.trim())) return false;
    try {
      const url = new URL(record.sourceUrl);
      return url.protocol==='https:' && !url.username && !url.password;
    } catch { return false; }
  });
  const counts = new Map();
  for (const record of rows) counts.set(record.id, (counts.get(record.id)||0)+1);
  return rows.filter(r=>counts.get(r.id)===1).map(r => {
    const stale = (Date.parse(today)-Date.parse(r.verifiedOn))/86400000>30;
    const status = r.status==='closed' || (r.applicationDeadline && r.applicationDeadline<today) ? 'closed' : stale ? 'verify' : r.status;
    return {...r, status, displayStatus:statuses[status]};
  });
}

function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value);
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0,10)===value;
}

function todayJst() {
  const fields = Object.fromEntries(new Intl.DateTimeFormat('en',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts().map(p=>[p.type,p.value]));
  return [fields.year,fields.month,fields.day].join('-');
}

export function subsidyProposalSelection(record) {
  if (!record || !['open','closed','upcoming'].includes(record.status)) return null;
  if (!['allowed','prohibited','unverified'].includes(record.fitPolicy)) return null;
  const label=[record.jurisdiction,record.fiscalYear,record.title].join('｜');
  return {label:label.length<=60?label:label.slice(0,59)+'…',fitPolicy:record.fitPolicy};
}

export function subsidyEstimate(record, pv, pcs, costYen) {
  if (!subsidyProposalSelection(record) || record.estimateRule!=='yame-residential-pv-r8') return null;
  if (!Number.isFinite(pv)||!Number.isFinite(pcs)||pv<=0||pcs<=0||!Number.isSafeInteger(costYen)||costYen<=0) return null;
  const lower=Math.min(pv,pcs), kw=Math.floor(lower);
  if (lower>=10||kw<1) return {error:'この算定式は、低い方の出力が1kW以上10kW未満の場合に使えます。'};
  const tier=Math.min(kw,4)*80000+Math.max(kw-4,0)*60000;
  const capped=costYen<80000*kw;
  return {kw,yen:capped?Math.min(tier,Math.floor(costYen/2)):tier,capped};
}

function setupSubsidyReference() {
  const panel=document.getElementById('pptx-subsidy-reference');
  if (!panel) return;
  const area=panel.querySelector('[data-subsidy-content]');
  const el=id=>document.getElementById(id);
  const programField=el('pptx-subsidy-program-id');
  const pvFlag=el('pptx-subsidy-review-pv');
  const combinedFlag=el('pptx-subsidy-review-combined');
  const warning=el('pptx-subsidy-review-warning');
  const programLabel=el('pptx-subsidy-label');
  const active=()=>typeof proposalMode!=='undefined'&&proposalMode==='pv_only'
    ? {flag:pvFlag,amount:el('sub-so')} : {flag:combinedFlag,amount:el(typeof proposalMode!=='undefined'&&proposalMode==='battery_only'?'sub-battery':'sub')};
  const reviewButtons=[['combined',combinedFlag],['pv',pvFlag]].map(([id,flag])=>[el('pptx-subsidy-review-confirm-'+id),flag]);
  const showReview=()=>{
    if(warning) warning.hidden=reviewButtons.every(([,flag])=>flag?.value!=='required');
    reviewButtons.forEach(([btn,flag])=>{if(btn) btn.hidden=flag?.value!=='required';});
  };
  const flagCarryover=()=>{
    const {flag,amount}=active();
    if(flag&&Number(amount?.value)>0) flag.value='required';
    showReview();
  };
  programLabel?.addEventListener('change',()=>{
    if (programField) programField.value='';
    flagCarryover();
  });
  panel.addEventListener('proposal-restored',showReview);
  panel.addEventListener('proposal-settings-changed',showReview);
  reviewButtons.forEach(([btn,flag],i)=>btn?.addEventListener('click',()=>{
    if(!flag||flag.value!=='required') return;
    const amount=active().amount;
    const man=Number(amount?.value)||0;
    if(!window.confirm('補助金額 '+man.toLocaleString('ja-JP')+'万円 と記載内訳が、変更後の制度に合っていることを確認しましたか？')) return;
    flag.value='';
    showReview();
  }));
  showReview();
  let loaded=false;
  let loading=false;
  const add=(parent,tag,label)=>{
    const el=document.createElement(tag);
    if (label) el.textContent=label;
    parent.append(el);
    return el;
  };
  panel.addEventListener('toggle', async ()=>{
    if (!panel.open || loaded || loading) return;
    loading=true;
    area.textContent='補助制度を読み込み中…';
    try {
      const res=await fetch(new URL('./subsidy-programs.json',import.meta.url),{cache:'no-cache'});
      if(!res.ok) throw Error('subsidy source unavailable');
      const records=verifiedSubsidyPrograms(await res.json(),todayJst());
      area.textContent='';
      if(!records.length) add(area,'p','確認済みの制度は未登録です。自治体の公式情報をご確認ください。');
      const search=add(area,'input');
      search.type='search';
      search.placeholder='市町村名・制度名で検索';
      search.setAttribute('aria-label','市町村名・制度名で検索');
      const message=add(area,'p','');
      const listing=add(area,'div');
      const cards=[];
      const priorities={open:0,upcoming:1,verify:2,closed:3};
      records.sort((a,b)=>priorities[a.status]-priorities[b.status] || a.jurisdiction.localeCompare(b.jurisdiction,'ja'));
      for(const r of records){
        const card=add(listing,'details');
        cards.push({card,text:r.jurisdiction+' '+r.title+' '+r.fiscalYear});
        add(card,'summary',r.jurisdiction+'｜'+r.fiscalYear+'｜'+r.displayStatus);
        add(card,'p',r.title+'：'+r.equipment);
        add(card,'p','申請期限：'+(r.applicationDeadline||'公式案内で要確認')+(r.reportDeadline?' ／ 実績報告・完了期限：'+r.reportDeadline:''));
        add(card,'p','補助額の考え方：'+r.amountRule);
        add(card,'p','FIT・FIPとの併用：'+({allowed:'可（公式要領で確認済み）',prohibited:'不可',unverified:'要確認'}[r.fitPolicy]));
        const items=add(card,'ul');
        r.conditions.forEach(c=>add(items,'li',c));
        const link=add(card,'a','公式資料（確認日：'+r.verifiedOn+'）');
        link.href=r.sourceUrl;
        link.target='_blank';
        link.rel='noopener noreferrer';
        const selection=subsidyProposalSelection(r);
        if(!selection) { add(card,'p','受付状況と公式要領を再確認するまで、設定には反映できません。'); continue; }
        const apply=add(card,'button','この制度を選ぶ');
        apply.type='button';
        const note=add(card,'p','');
        note.setAttribute('role','status');
        const status=document.getElementById('pptx-subsidy-selected-status');
        const label=document.getElementById('pptx-subsidy-label');
        const fit=document.getElementById('pptx-subsidy-fit-policy');
        const mode=document.getElementById('pptx-subsidy-mode');
        const describe=()=>label?.value===selection.label && fit?.value===selection.fitPolicy && (!programField || programField.value===r.id);
        function programChecks(){
          if(describe()) return [];
          const checks=[];
          if(r.status==='closed') checks.push('この制度の新規受付は終了しています。申請済み案件の参照に限ります。');
          if((label.value.trim()&&label.value!==selection.label)||
             (fit.value!=='unspecified'&&fit.value!==selection.fitPolicy)||
             (programField?.value&&programField.value!==r.id)) {
            checks.push('入力済みの制度名・FIT・FIP条件を、この制度の内容に置き換えます。');
          }
          return checks;
        }
        function selectProgram(){
          const changed=!describe();
          label.value=selection.label;
          fit.value=selection.fitPolicy;
          if(programField) programField.value=r.id;
          return changed;
        }
        apply.addEventListener('click',()=>{
          if(!label||!fit||!mode) return;
          if(describe()) { note.textContent='この制度は「提案書の設定」に反映済みです。'; return; }
          if(mode.value==='confirmed') {
            note.textContent='交付確定を選択中です。別の制度へ変更する場合は、先に「提案書の設定」の「補助金の扱い」を確認してください。';
            return;
          }
          const checks=programChecks();
          if(checks.length && !window.confirm(checks.join('\n')+' 続けますか？')) return;
          if(selectProgram()) flagCarryover();
          const message='「提案書の設定」に制度名とFIT・FIP条件を反映しました。補助金額・交付状況・売電方式は変えていません。';
          note.textContent=message;
          if(status) status.textContent=message;
          if(typeof autoSaveToCurrent==='function' && typeof activeTab!=='undefined' && activeTab==='customer') autoSaveToCurrent();
        });
        if(r.estimateRule!=='yame-residential-pv-r8') continue;
        const box=add(card,'fieldset');
        add(box,'legend','補助金の目安を計算');
        add(box,'p',r.status==='closed'?'受付終了済み。申請済み案件の確認用で、交付額ではありません。':'公式要領に基づく参考試算です。交付額ではありません。');
        const number=(title)=>{
          const caption=add(box,'label',title+' ');
          const field=add(caption,'input');
          field.type='number'; field.min='0'; field.step='any'; field.inputMode='decimal';
          box.append(document.createElement('br'));
          return field;
        };
        const pvInput=number('太陽光パネル容量（kW・提案から反映）');
        pvInput.readOnly=true;
        const grossInput=number('税込総工事費（万円・提案から反映）');
        grossInput.readOnly=true;
        add(box,'p','上の2項目は現在の提案から表示します。PCSの定格出力と補助対象経費は別の値なので、仕様書と見積明細で確認して入力してください。');
        const pcs=number('PCSの定格出力合計（kW）');
        const expense=number('補助対象経費（税抜・万円）');
        const result=add(box,'p','');
        result.setAttribute('role','status');
        const use=add(box,'button','この概算を補助金額に入れる');
        use.type='button';
        const useStatus=add(box,'p','');
        useStatus.setAttribute('role','status');
        const context=()=>{
          if(typeof proposalMode==='undefined'||proposalMode==='battery_only') return null;
          const suffix=proposalMode==='pv_only'?'-so':'';
          return {pv:document.getElementById('sk'+suffix),amount:document.getElementById('sub'+suffix),gross:document.getElementById('ck'+suffix)};
        };
        // Store only the manual calculation inputs. Proposal totals and estimates are derived.
        const persisted=variant=>{
          if(!variant) return {};
          const kind=variant==='sk-so'?'pv':'combined';
          return {pcs:el('subsidy-estimate-pcs-'+kind),expense:el('subsidy-estimate-expense-'+kind)};
        };
        const saveDraft=()=>{
          if(typeof autoSaveToCurrent==='function' && typeof activeTab!=='undefined' && activeTab==='customer') autoSaveToCurrent();
        };
        let activeVariant;
        const refresh=()=>{
          const ctx=context();
          const variant=ctx?.pv?.id;
          if(variant!==activeVariant){
            activeVariant=variant;
            const values=persisted(variant);
            pcs.value=values.pcs?.value??'';
            expense.value=values.expense?.value??'';
          }
          pvInput.value=ctx?.pv?.value??'';
          grossInput.value=ctx?.gross?.value??'';
          pcs.disabled=expense.disabled=!ctx;
          const pv=Number(pvInput.value), costYen=Math.round(Number(expense.value)*10000);
          const estimate=subsidyEstimate(r,pv,Number(pcs.value),costYen);
          const invalidCost=!!(ctx?.gross && Number(ctx.gross.value)>0 && costYen>Number(ctx.gross.value)*10000);
          use.disabled=!estimate?.yen||invalidCost;
          const money=estimate?.yen?(estimate.yen/10000).toLocaleString('ja-JP',{maximumFractionDigits:4}):'';
          result.textContent=!ctx?'太陽光を含む提案を選んでください。':invalidCost?'対象経費が税込総工事費を超えています。入力を確認してください。':
            estimate?.error??(money?'参考額：'+money+'万円（算定出力 '+estimate.kw+'kW'+(estimate.capped?'、対象経費の1/2を上限に適用':'')+'）':'PCS出力と補助対象経費を入力すると計算します。');
          return use.disabled?null:{ctx,estimate};
        };
        [pcs,expense].forEach(field=>field.addEventListener('input',()=>{
          const values=persisted(activeVariant);
          if(values.pcs) values.pcs.value=pcs.value;
          if(values.expense) values.expense.value=expense.value;
          saveDraft();
          refresh();
        }));
        ['sk','sk-so','ck','ck-so','pkg-extra','pkg-extra-pv','pkg-extra-so'].forEach(id=>el(id)?.addEventListener('input',refresh));
        ['pkg-select','pkg-select-pv','pkg-select-so'].forEach(id=>el(id)?.addEventListener('change',()=>{
          const variant=context()?.pv?.id;
          if(variant){
            const values=persisted(variant);
            if(values.pcs) values.pcs.value='';
            if(values.expense) values.expense.value='';
            activeVariant=undefined;
            saveDraft();
          }
          refresh();
        }));
        ['pv_battery','pv_only','battery_only'].forEach(mode=>el('pm-btn-'+mode)?.addEventListener('click',()=>queueMicrotask(refresh)));
        card.addEventListener('toggle',refresh);
        panel.addEventListener('toggle',refresh);
        panel.addEventListener('proposal-restored',()=>{ activeVariant=undefined; note.textContent=''; if(status) status.textContent=''; queueMicrotask(refresh); });
        panel.addEventListener('proposal-restored',()=>{ useStatus.textContent=''; });
        panel.addEventListener('proposal-settings-changed',()=>{ useStatus.textContent=''; queueMicrotask(refresh); });
        use.addEventListener('click',()=>{
          const current=refresh();
          if(!current||!label||!fit||!mode) { useStatus.textContent='必要な試算条件を確認してください。'; return; }
          if(mode.value==='confirmed') {
            useStatus.textContent='交付確定額は概算で上書きしません。見込み額として反映する場合は、先に「補助金の扱い」を交付申請予定・審査中に変更してください。';
            return;
          }
          const next=String(current.estimate.yen/10000);
          const amount=current.ctx.amount;
          const parts=['pv','storage','other'].map(key=>el('pptx-subsidy-'+key));
          const partTotal=parts.reduce((sum,el)=>sum+Math.round(Number(el?.value||0)*10000),0);
          if(parts.some(el=>el && el.value!=='') && partTotal!==current.estimate.yen) {
            useStatus.textContent='入力済みの内訳と概算額が一致しません。「提案書の設定」の内訳を見直すか空欄にしてください。';
            return;
          }
          const checks=programChecks();
          if(Number(amount.value)>0 && Number(amount.value)!==Number(next)) checks.push('入力済みの補助金額を参考額 '+next+'万円 に置き換えます。');
          if(checks.length && !window.confirm(checks.join('\n')+' 続けますか？')){
            useStatus.textContent='反映しませんでした。入力済みの内容はそのままです。';
            return;
          }
          // The estimate button deliberately selects its own program as well as the amount.
          selectProgram();
          amount.value=next;
          mode.value='pending';
          const {flag}=active();
          if(flag) flag.value='';
          showReview();
          amount.dispatchEvent(new Event('input',{bubbles:true}));
          mode.dispatchEvent(new Event('change',{bubbles:true}));
          saveDraft();
          const destination=amount.id==='sub-so'?'太陽光のみ':'太陽光＋蓄電池';
          const message=destination+'の補助金額に参考額 '+next+'万円を入力しました（交付申請予定・審査中）。';
          useStatus.textContent=message;
          if(status) status.textContent=message;
        });
        refresh();
      }
      const filter=()=>{
        const query=search.value.trim().normalize('NFKC').toLowerCase().split(/\s+/);
        let count=0;
        cards.forEach(({card,text})=>{
          const visible=query.every(term=>text.normalize('NFKC').toLowerCase().includes(term));
          card.hidden=!visible;
          if(visible) count++;
        });
        message.textContent=count?count+'件の制度情報。受付・対象の最新状況は公式資料をご確認ください。':
          '条件に合う掲載はありません。制度がないという意味ではありません。自治体の公式情報をご確認ください。';
      };
      search.addEventListener('input',filter);
      filter();
      loaded=true;
    } catch {
      area.textContent='制度一覧を確認できません。ページを開き直すか、自治体の公式情報をご確認ください。補助金額や試算結果は変更されていません。';
    } finally { loading=false; }
  });
}
if (typeof document !== 'undefined') setupSubsidyReference();
