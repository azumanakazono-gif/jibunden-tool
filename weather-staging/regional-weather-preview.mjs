import {parseMetpv20Year} from './parse-metpv20-average.mjs';
import {annualGridPurchase} from './hourly-grid-purchase.mjs';

import {stations} from './weather-stations.mjs';
import {summarizeLowSunDays} from './low-sun-days.mjs';
export {stationFromInstallationAddress} from './weather-stations.mjs';

const zoneAt=({hour})=>hour<6||hour>=22?'night':hour<10?'morning':hour<17?'day':'evening';
export function regionalEstimate(weather,{annualPvKwh,monthlyUsage,loadProfiles,battery}){
 const config={year:weather.year,irradiance:weather.irradiance,annualPvKwh,monthlyUsage,loadProfiles,zoneAt};
 const pv=annualGridPurchase(config),storage=battery?annualGridPurchase({...config,battery:{...battery,dischargeThroughDawn:false}}):null;
 return {pv,storage};
}
export function mountRegionalWeather({onChange,getInputs,onStationHint}){
 const pick=document.getElementById('regionalWeatherStation'),file=document.getElementById('regionalWeatherFile');
 const out=document.getElementById('regionalWeatherResult'),status=document.getElementById('regionalWeatherStatus');
 let generation=0,weather=null;
 const fmt=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:1});
 function refresh(){
  out.replaceChildren();
  if(!weather)return;
  const inputs=getInputs();
  if(!inputs){status.textContent='全季節の使用量・家電と、年間発電量を確認してください。';return;}
  let result;
  try{result=regionalEstimate(weather,inputs);}catch{status.textContent='使用量・発電量・蓄電池の条件を確認してください。';return;}
  status.textContent='出典：NEDO METPV-20／'+(stations[weather.stationId]||weather.stationName)+'（読み込んだ代表年・水平面日射）';
  const metrics=summarizeLowSunDays(weather.days);
  const detail=document.createElement('p');
  const summary=document.createElement('strong');
  summary.textContent='日射が少ない日：'+fmt.format(metrics.percent)+'%（'+metrics.lowDays+'日／'+metrics.days+'日）';
  detail.append(summary,document.createElement('br'),
   '基準：その月の1日平均日射量の50%未満。読み込んだ代表年の集計で、雨天日数や将来の確率ではありません。');
  out.append(detail);
  const card=document.createElement('table'),caption=card.createCaption();
  caption.textContent='天候を反映した年間買電量（kWh・参考）';
  const labels=[['','時間帯'],['pv','太陽光のみ'],...(result.storage?[['storage','太陽光＋蓄電池']]:[])];
  const header=card.createTHead().insertRow();
  for(const [,label] of labels){const th=document.createElement('th');th.scope='col';th.textContent=label;header.append(th);}
  const body=card.createTBody();
  for(const [key,label] of [['morning','朝 6〜10時'],['day','昼 10〜17時'],['evening','夕方〜夜 17〜22時'],['night','深夜 22〜翌6時'],['total','年間合計']]){
   const row=body.insertRow(),th=document.createElement('th');th.scope='row';th.textContent=label;row.append(th);
   for(const [side] of labels.slice(1)){
    const n=key==='total'?result[side].totals.bought:result[side].zones[key];
    row.insertCell().textContent=n===0?'試算上 0':n<.1?'0.1未満':fmt.format(n);
   }
  }
  out.append(card);
 }
 pick.addEventListener('change',()=>{generation++;weather=null;file.value='';status.textContent='選んだ地点の「平均年」CSVを読み込んでください。';refresh();});
 file.addEventListener('change',async()=>{
  const tag=++generation,chosen=file.files[0],station=pick.value;
  weather=null;out.replaceChildren();
  if(!chosen){status.textContent='CSVは未選択です。';return;}
  if(!/^\d{5}$/.test(station)||chosen.size>1200000){status.textContent='参照地点と1年分のCSVを確認してください。';return;}
  try{
   const data=parseMetpv20Year(await chosen.text(),station);
   if(tag!==generation)return;
   weather=data;refresh();
  }catch{
   if(tag!==generation)return;
   status.textContent='地点が一致するNEDOの時刻別CSV（平均年・12か月分）を選んでください。';
  }
 });
 onStationHint(code=>{
  if(code===null){generation++;weather=null;file.value='';pick.value='';status.textContent='案件を開き直して参照地点を確認してください。';refresh();return;}
  if(!Object.hasOwn(stations,code)||pick.value||weather||file.files.length)return;
  pick.value=code;
  status.textContent='確認済みの設置先から「'+stations[code]+'」を選びました。地点を確認し、平均年CSVを読み込んでください。';
 });
 onChange(refresh);
}
