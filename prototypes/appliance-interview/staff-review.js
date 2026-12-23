const status=document.getElementById('review-status');
const list=document.getElementById('review-list');
const labels={same_name_review:'同じ氏名の登録・申請があります。本人を確認してください。',name_unavailable:'氏名の確認が必要です。',pending:'確認待ち'};
async function render(){
 try{
  const res=await fetch('/api/interview-staff-master',{credentials:'same-origin',cache:'no-store'});
  const data=res.ok?await res.json():null;
  if(!Array.isArray(data?.pendingReview)){status.textContent='管理者としてログインしてください。';return;}
  status.textContent=data.pendingReview.length?'本人が確認できるまで、新しい使用者IDや権限を付けないでください。':'確認待ちの申請はありません。';
  for(const row of data.pendingReview){
   const item=document.createElement('li'),name=document.createElement('strong'),warning=document.createElement('p');
   name.textContent=(row.display_name||'氏名未確認')+'（'+row.request_email+'）';
   warning.textContent=labels[row.warning]||'確認待ち';
   if(row.warning!=='pending')warning.className='warning';
   item.append(name,warning);list.append(item);
  }
 }catch{status.textContent='申請一覧を取得できませんでした。';}
}
void render();