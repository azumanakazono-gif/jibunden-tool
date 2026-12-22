/* Protected history transport. No legacy fallback, query strings with names, or disk cache. */
(function(root){
 'use strict';
 const idOk=id=>typeof id==='string'&&/^[1-9][0-9]{0,15}$/.test(id)&&Number.isSafeInteger(Number(id));
 const validJob=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
 const pause=(ms,signal)=>new Promise(resolve=>{
  if(signal.aborted)return resolve();
  const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',done);resolve();};
  const timer=setTimeout(done,ms);
  signal.addEventListener('abort',done,{once:true});
 });
 function createPrivateHistoryClient({fetcher, onClear=()=>{}, wait=pause}){
  let epoch=0, current=null;const pending=new Set();
  function invalidate(){
   epoch++;current=null;
   for(const controller of pending)controller.abort();
   pending.clear();
   onClear();
  }
  async function request(path, currentRequest=()=>true){
   const generation=epoch,controller=new AbortController();
   pending.add(controller);
   try{
    let next=path,job=null;
    for(let i=0;i<29;i++){
     const r=await fetcher(next,{method:'GET',credentials:'same-origin',cache:'no-store',
       redirect:'error',mode:'same-origin',referrerPolicy:'no-referrer',signal:controller.signal});
     if(!r.ok||generation!==epoch||!currentRequest())return null;
     const value=await r.json();
     if(generation!==epoch||!currentRequest())return null;
     if(r.status!==202)return value;
     // Only the index currently supports owner-pull. Accept no URL from the response.
     if(path!=='/api/proposal-history-index'||value?.pending!==true||!validJob(value.job)||(job!==null&&job!==value.job))return null;
     job=value.job;next=path+'?job='+encodeURIComponent(job);
     if(i===28)return null;
     await wait(3000,controller.signal);
     if(generation!==epoch||!currentRequest())return null;
    }
   }catch{return null;}finally{pending.delete(controller);}
  }
  async function index(){
   const data=await request('/api/proposal-history-index');
   if(!Array.isArray(data?.rows)||data.rows.length>5000)return null;
   const seen=new Set();
   const allowed=new Set(['pv','pv_battery','solar_only','battery','repower']);
   return data.rows.flatMap(row=>{
    if(!idOk(row?.id)||seen.has(row.id))return [];
    seen.add(row.id);
    const category=allowed.has(row.category)?row.category:null;
    const display=category==='pv_battery'?'太陽光＋蓄電池':category==='pv'||category==='solar_only'?'太陽光':
      category==='battery'?'蓄電池':category==='repower'?'リパワリング':'提案';
    const date=typeof row.updatedAt==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(row.updatedAt)?row.updatedAt:null;
    return [{id:row.id,label:display+' '+row.id.slice(-6),category,updatedAt:date}];
   });
  }
  async function openSnapshot(id){
   if(!idOk(id))return null;
   const scope={id};current=scope;
   const data=await request('/api/proposal-calculation?id='+encodeURIComponent(id),()=>current===scope);
   const calc=data?.calculation;
   if(!calc||typeof calc!=='object'||Array.isArray(calc)||typeof calc.id!=='number'||String(calc.id)!==id)return null;
   const revision=typeof data.revision==='string'&&/^[0-9a-f]{64}$/.test(data.revision)?data.revision:null;
   return {calculation:calc,revision};
  }
  async function open(id){return (await openSnapshot(id))?.calculation??null;}
  return Object.freeze({index,open,openSnapshot,invalidate});
 }
 root.JibundenPrivateHistory=Object.freeze({createPrivateHistoryClient});
})(typeof window!=='undefined'?window:globalThis);
