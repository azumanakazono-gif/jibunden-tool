import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseMetpv20Year} from './parse-metpv20-average.mjs';
import {annualGridPurchase} from './hourly-grid-purchase.mjs';
const input=readFileSync(process.argv[2],'utf8');
const file=parseMetpv20Year(input,'82317');
assert.equal(file.stationName,'KUROGI');
assert.equal(file.irradiance.length,8760);
assert.ok(Math.abs(file.days.reduce((a,d)=>a+d.total,0)/100-4941.55)<1e-5);
const daily=Array.from({length:24},(_,h)=>h>=2&&h<5?1.20:h>=17&&h<22?0.85:0.42);
const zoneAt=({hour})=>hour>=22||hour<8?'night':hour>=10&&hour<17?'day':'shoulder';
const settings={year:file.year,monthlyUsage:[680,650,520,400,370,410,480,550,460,390,450,610],
  annualPvKwh:7722,loadProfiles:Array.from({length:12},()=>daily),zoneAt};
const smooth=file.irradiance.map((x,i)=>{
 const d=file.days[Math.floor(i/24)],h=i%24;
 const group=file.days.filter(y=>y.month===d.month);
 return group.reduce((s,y)=>s+y.irradiance[h],0)/group.length;
});
const battery={capacityKwh:6.8,maxKw:3,roundTrip:.9,dischargeFrom:17};
const calc=(d,b)=>annualGridPurchase({...settings,irradiance:d,battery:b});
const measured=calc(file.irradiance,battery),averaged=calc(smooth,battery),pvOnly=calc(file.irradiance,null);
assert.ok(Math.abs(measured.totals.pv-averaged.totals.pv)<1e-6&&Math.abs(measured.totals.load-averaged.totals.load)<1e-6);
assert.ok(measured.zones.day>averaged.zones.day);
assert.ok(measured.zones.night<pvOnly.zones.night);
const v=x=>Object.fromEntries(Object.entries(x).map(([k,n])=>[k,Math.round(n*10)/10]));
console.log(JSON.stringify({station:file.stationName,days:file.days.length,hours:file.irradiance.length,
  monthlyAverage:v(averaged.zones),hourly:v(measured.zones),pvOnly:v(pvOnly.zones),
  inputGenerationKwh:settings.annualPvKwh,annualConsumptionKwh:v(measured.totals).load}));
