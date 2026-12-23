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
     // Only the index and the calculation read support owner-pull. Accept no URL from the response.
     if((path!=='/api/proposal-history-index'&&!path.startsWith('/api/proposal-calculation?id='))||value?.pending!==true||!validJob(value.job)||(job!==null&&job!==value.job))return null;
     job=value.job;next=path+(path.includes('?')?'&':'?')+'job='+encodeURIComponent(job);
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
  async function saveCalculation({id,revision,calculation,onPending=()=>{}}={}){
   const unverified={ok:false,status:'unverified'};
   if(!idOk(id)||!/^[0-9a-f]{64}$/.test(revision||'')||!calculation||typeof calculation!=='object'||Array.isArray(calculation))return unverified;
   const generation=epoch,currentCase=current;
   if(!currentCase||currentCase.id!==id)return unverified;
   const active=()=>generation===epoch&&current===currentCase;
   const controller=new AbortController();
   pending.add(controller);
   try{
    const path='/api/proposal-update',body=JSON.stringify({id,revision,calculation});let job=null;
    for(let i=0;i<29&&active();i++){
     const r=await fetcher(job===null?path:path+'?job='+encodeURIComponent(job),{
      method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',mode:'same-origin',
      referrerPolicy:'no-referrer',signal:controller.signal,body,
      headers:{'Content-Type':'application/json','X-Jibunden-Action':'proposal-update'}
     });
     if(!active())return unverified;
     if(r.status===409)return {ok:false,status:'conflict'};
     if(!r.ok)return unverified;
     const result=await r.json();
     if(!active())return unverified;
     if(r.status!==202)return r.status===200&&result?.ok===true&&/^[0-9a-f]{64}$/.test(result.revision||'')?
      {ok:true,revision:result.revision}:unverified;
     if(result?.pending!==true||!validJob(result.job)||(job!==null&&job!==result.job))return unverified;
     if(job===null){job=result.job;onPending();}
     if(i<28)await wait(3000,controller.signal);
    }
    return unverified;
   }catch{return unverified;}finally{pending.delete(controller);}
  }
  return Object.freeze({index,open,openSnapshot,saveCalculation,invalidate});
 }
 root.JibundenPrivateHistory=Object.freeze({createPrivateHistoryClient});
})(typeof window!=='undefined'?window:globalThis);
