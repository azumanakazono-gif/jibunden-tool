/* Versioned, allow-listed appliance settings. No names, free text, bills, CSV or computed results. */
(() => {
  'use strict';
  const keys=['summer','winter','mid'], devices=['ac','water','dry','dish','ev','other'];
  const nm=(v,lo,hi,step=false)=>v===null?null:(typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi&&(!step||Number.isInteger(v))?v:undefined);
  function reject(){throw new Error('invalid interview');}
  const check=(v,lo,hi,step)=>{const x=nm(v,lo,hi,step);return x===undefined?reject():x;};
  const yes=v=>typeof v==='boolean'?v:reject();
  const one=(v,a)=>a.includes(v)?v:reject();
  const arr=(v,max)=>Array.isArray(v)&&v.length<=max?v:reject();
  const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:reject();
  const slot=v=>{if(arr(v,4).length!==4)reject();return [check(v[0],0,23,true),check(v[1],.25,24),check(v[2],.1,168),yes(v[3])];};
  const block=v=>{obj(v);return {first:slot(v.first),extra:arr(v.extra,12).map(slot)};};
  function clean(data){
    if(!data||data.version!==1)return null;
    try {
      const battery=obj(data.battery), monthly=obj(data.monthly), trial=data.trial===null?null:obj(data.trial);
      const m=Object.fromEntries(keys.map(k=>{const x=obj(monthly[k]);return [k,{value:check(x.value,0,5000),unknown:yes(x.unknown)}];}));
      const list=arr(data.devices,24).map(x=>{
        obj(x);const id=one(x.id,devices);
        const season=Object.fromEntries(keys.map(k=>{const y=obj(obj(x.season)[k]);return [k,{mode:one(y.mode,['base','own','off']),power:check(y.power,.01,40000),...block(y)}];}));
        return {id,count:check(x.count,1,99,true),unit:one(x.unit,['w','k']),power:check(x.power,.01,40000),
          tatami:id==='ac'?one(x.tatami,['','6','8','10','12','14','18']):'',
          ecoNormal:id==='water'?check(x.ecoNormal,.01,40000):null,ecoWinter:id==='water'?check(x.ecoWinter,.01,40000):null,season,...block(x)};
      });
      const t=trial===null?null:Object.fromEntries(['pv','pack'].map(k=>{const x=trial[k]===null?null:obj(trial[k]);return [k,x?{kw:check(x.kw,.001,100),annual:check(x.annual,.001,300000)}:null];}));
      return {version:1,active:one(data.active,keys),monthly:m,devices:list,trial:t,
        battery:{enabled:yes(battery.enabled),a2:battery.a2===undefined?false:yes(battery.a2),capacity:check(battery.capacity,0,100),power:check(battery.power,.1,30),eff:check(battery.eff,1,100),from:one(battery.from,['16','17','18','19','20','21'])}};
    }catch{return null;}
  }
  globalThis.JibundenInterviewData=Object.freeze({clean});
})();
