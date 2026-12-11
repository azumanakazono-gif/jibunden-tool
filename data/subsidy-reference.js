const statuses = {
  open: '受付中（公表時点）',
  upcoming: '受付開始前',
  closed: '受付終了・既存案件の参照用',
  verify: '受付状況を要確認',
};

export function verifiedSubsidyPrograms(data, today) {
  if (data?.schemaVersion !== 1 || !Array.isArray(data.programs)) return [];
  const rows = data.programs.filter(record => {
    if (!record || !['open', 'closed', 'upcoming'].includes(record.status)) return false;
    if (!['id','title','jurisdiction','fiscalYear','equipment','amountRule'].every(k=>typeof record[k]==='string' && record[k].trim())) return false;
    if (!['allowed','prohibited','unverified'].includes(record.fitPolicy)) return false;
    if (!day(record.verifiedOn) || record.verifiedOn > today || !day(record.applicationDeadline)) return false;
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
    const status = r.status==='closed' || r.applicationDeadline<today ? 'closed' : stale ? 'verify' : r.status;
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

function setupSubsidyReference() {
  const panel=document.getElementById('pptx-subsidy-reference');
  if (!panel) return;
  const area=panel.querySelector('[data-subsidy-content]');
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
      for(const r of records){
        const card=add(area,'details');
        add(card,'summary',r.jurisdiction+'｜'+r.fiscalYear+'｜'+r.displayStatus);
        add(card,'p',r.title+'：'+r.equipment);
        add(card,'p','申請期限：'+r.applicationDeadline+(r.reportDeadline?' ／ 実績報告：'+r.reportDeadline:''));
        add(card,'p','補助額の考え方：'+r.amountRule);
        const items=add(card,'ul');
        r.conditions.forEach(c=>add(items,'li',c));
        const link=add(card,'a','公式資料（確認日：'+r.verifiedOn+'）');
        link.href=r.sourceUrl;
        link.target='_blank';
        link.rel='noopener noreferrer';
        const apply=add(card,'button','この制度のFIT・FIP条件を出力に使う');
        apply.type='button';
        apply.addEventListener('click',()=>{
          if(r.status==='closed' && !window.confirm('新規受付は終了しています。申請済み案件の出力条件としてだけ使用しますか？')) return;
          const field=document.getElementById('pptx-subsidy-fit-policy');
          if (!field) return;
          field.value=r.fitPolicy;
          addNote.textContent=r.title+'（'+r.fiscalYear+'）の条件を選びました。補助金額・売電方式は書き換えていません。';
        });
        const addNote=add(card,'p','');
        addNote.setAttribute('role','status');
      }
      loaded=true;
    } catch {
      area.textContent='制度一覧を確認できません。ページを開き直すか、自治体の公式情報をご確認ください。補助金額や試算結果は変更されていません。';
    } finally { loading=false; }
  });
}
if (typeof document !== 'undefined') setupSubsidyReference();
