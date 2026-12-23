/* Loaded for explicit, named customer output only. No local/global customer state. */
(() => {
 const recipientPattern=/^[\p{L}\p{M}\p{Zs}・·.'’‐-]+$/u;
 const validId=id=>typeof id==='string'&&/^[1-9][0-9]{0,15}$/.test(id)&&Number.isSafeInteger(Number(id));
 let generation=0;
 let sessionChanging=false;
 const updateSession=changing=>{sessionChanging=changing;generation++;};
 const bus=typeof window.BroadcastChannel==='function'?new window.BroadcastChannel('jibunden-customer-session-v1'):null;
 bus?.addEventListener('message',event=>{if(event.data==='clear')updateSession(true);if(event.data==='reload')updateSession(false);});
 for(const name of ['jibunden:interview-case','jibunden:context-changed','visibilitychange']){
  document.addEventListener(name,()=>{generation++;});
 }
 document.addEventListener('jibunden:staff-session-clearing',()=>updateSession(true));
 document.addEventListener('jibunden:staff-session-changed',()=>updateSession(false));
 const active=()=>window.JibundenInterviewCase?.current()?.id;
 async function forCustomerSlide() {
  const id=active(), epoch=generation;
  const stillCurrent=()=>!sessionChanging&&!document.hidden&&active()===id&&epoch===generation;
  if(!validId(id)||!stillCurrent())return null;
  try{
   const res=await fetch('/api/customer-master?view=recipient-slide&id='+encodeURIComponent(id),
     {method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',mode:'same-origin',referrerPolicy:'no-referrer'});
   if(!res.ok||!stillCurrent())return null;
   const body=await res.json();
   // Never accept an entire customer object in this path.
   if(!body||Object.keys(body).sort().join(',')!=='ok,recipientName'||body.ok!==true||typeof body.recipientName!=='string')return null;
   const name=body.recipientName.trim();
   if(!name||[...name].length>100||!recipientPattern.test(name))return null;
   const honorific=name.endsWith('様')?name:name+' 様';
   if(!stillCurrent()||!window.confirm('表紙の宛名は「'+honorific+'」で出力しますか？')||!stillCurrent())return null;
   return Object.freeze({coverRecipient:honorific,stillCurrent});
  }catch{return null;}
 }
 window.JibundenExportRecipient=Object.freeze({forCustomerSlide});
})();
