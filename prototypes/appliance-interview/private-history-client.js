/* Protected history transport. No legacy fallback, query strings with names, or disk cache. */
(function(root){
 'use strict';
 const idOk=id=>typeof id==='string'&&/^[1-9][0-9]{0,15}$/.test(id)&&Number.isSafeInteger(Number(id));
 function createPrivateHistoryClient({fetcher, onClear=()=>{}}){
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
    const r=await fetcher(path,{method:'GET',credentials:'same-origin',cache:'no-store',
      redirect:'error',mode:'same-origin',referrerPolicy:'no-referrer',signal:controller.signal});
    if(!r.ok||generation!==epoch||!currentRequest())return null;
    const value=await r.json();
    return generation===epoch&&currentRequest()?value:null;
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
  async function open(id){
   if(!idOk(id))return null;
   const scope={id};current=scope;
   const data=await request('/api/proposal-calculation?id='+encodeURIComponent(id),()=>current===scope);
   const calc=data?.calculation;
   return calc&&typeof calc==='object'&&!Array.isArray(calc)&&typeof calc.id==='number'&&String(calc.id)===id?calc:null;
  }
  return Object.freeze({index,open,invalidate});
 }
 root.JibundenPrivateHistory=Object.freeze({createPrivateHistoryClient});
})(typeof window!=='undefined'?window:globalThis);
