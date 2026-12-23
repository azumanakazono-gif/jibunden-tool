import {summarizeLowSunDays} from './low-sun-days.mjs';
import {parseMetpv20Year} from './parse-metpv20-average.mjs';
import {annualGridPurchase} from './hourly-grid-purchase.mjs';

export const stations=Object.freeze({'82182':'福岡','82306':'久留米','82317':'黒木'});
// Use only the installation address already authorized for this operator;
// keep this local. Unlisted municipalities and incomplete addresses stay unset.
export function stationFromInstallationAddress(value){
 if(typeof value!=='string'||value.length>300)return '';
 const address=value.normalize('NFKC').replace(/^\s*(?:〒?\s*\d{3}-?\d{4}\s*)?/u,'');
 return /^福岡県\s*福岡市/u.test(address)?'82182':
  /^福岡県\s*久留米市/u.test(address)?'82306':
  /^福岡県\s*八女市\s*黒木町/u.test(address)?'82317':'';
}
const zoneAt=({hour})=>hour<6||hour>=22?'night':hour<10?'morning':hour<17?'day':'evening';
export function regionalEstimate(weather,{annualPvKwh,monthlyUsage,loadProfiles,battery}){
 const config={year:weather.year,irradiance:weather.irradiance,annualPvKwh,monthlyUsage,loadProfiles,zoneAt};
 const pv=annualGridPurchase(config),storage=battery?annualGridPurchase({...config,battery:{...battery,dischargeThroughDawn:false}}):null;
 return {pv,storage};
}
export function mountRegionalWeather({onChange,getInputs}){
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
 onChange(refresh);
}
