/* A single explicitly provisioned fictional case; no parameter or customer lookup. */
(() => {
 'use strict';
 const id='991000000000000';
 const winter=document.getElementById('pilot-winter'),battery=document.getElementById('pilot-battery');
 const box=document.getElementById('pilot-fields'),state=document.getElementById('pilot-state');
 const fields=[winter,battery];
 let access=false,edited=false;
 const fill=(w,b)=>{winter.value=String(w);battery.value=String(b);edited=false;};
 function get(){
  if(!access||!edited||fields.some(x=>!x.validity.valid||x.value===''))return null;
  return window.JibundenInterviewData.clean({version:1,active:'winter',devices:[],trial:null,
   monthly:{summer:{value:400,unknown:false},winter:{value:Number(winter.value),unknown:false},mid:{value:360,unknown:false}},
   battery:{enabled:true,a2:false,capacity:Number(battery.value),power:3,eff:90,from:'17'}});
 }
 window.JibundenInterviewCase=Object.freeze({
  get,current:()=>({id}),
  access:(mayRead,mayWrite)=>{
   access=mayRead;box.hidden=!mayRead;
   fields.forEach(x=>{x.disabled=!mayWrite;});
   if(!mayRead){fill(460,6.8);state.textContent='';}
  },
  restore:(target,data)=>{
   if(target!==id||!access)return false;
   if(data===null){fill(460,6.8);state.textContent='初期サンプル（未保存）';return true;}
   const w=data.monthly?.winter?.value,b=data.battery?.capacity;
   if(!Number.isInteger(w)||w<100||w>900||!Number.isFinite(b)||b<1||b>20)return false;
   fill(w,b);state.textContent='社内DBで読み戻した架空データ';return true;
  }
 });
 for(const f of fields)f.addEventListener('input',()=>{
  edited=true;
  state.textContent=get()?'入力済み。社内DBに保存できます。':'入力範囲を確認してください。';
  document.dispatchEvent(new Event('jibunden:interview-staged'));
 });
})();
