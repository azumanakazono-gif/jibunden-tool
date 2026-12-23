import assert from 'node:assert/strict';
import test from 'node:test';
import {annualGridPurchase,parseHourlyIrradiance} from './hourly-grid-purchase.mjs';
const year=2027, hours=365*24;
const dailyProfile=Array.from({length:24},(_,h)=>h===12?1:0);
const zoneAt=({hour})=>hour>=8&&hour<22?'day':'night';
const base={year,annualPvKwh:365,monthlyUsage:[31,28,31,30,31,30,31,31,30,31,30,31],
 loadProfiles:Array.from({length:12},()=>dailyProfile),zoneAt};
test('same annual PV but cloudy days create daytime purchases that the representative day misses',()=>{
 const smooth=Array.from({length:hours},(_,i)=>i%24===12?1:0);
 const varying=smooth.map((n,i)=>i<24*2?i<24?0:n*2:n);
 let a=annualGridPurchase({...base,irradiance:smooth});
 let b=annualGridPurchase({...base,irradiance:varying});
 assert.equal(a.totals.pv,b.totals.pv);
 assert.equal(a.zones.day,0);
 assert.ok(b.zones.day>0);
 assert.equal(b.zones.day,1);
});
test('battery stays continuous across midnight without creating energy or grid charging',()=>{
 const afterMidnight=Array.from({length:24},(_,h)=>h===1?1:0);
 const pv=Array(hours).fill(0);pv[12]=5;
 const demand={...base,irradiance:pv,loadProfiles:Array.from({length:12},()=>afterMidnight),
  annualPvKwh:5,battery:{capacityKwh:3,maxKw:3,roundTrip:.9,dischargeFrom:17}};
 const result=annualGridPurchase(demand);
 const noBattery=annualGridPurchase({...demand,battery:null});
 assert.equal(result.gridByHour[1],1);
 assert.equal(result.gridByHour[25],0);
 assert.ok(result.gridByHour[97]>0);
 assert.ok(result.totals.bought<noBattery.totals.bought);
 assert.ok(result.totals.losses>0);
});
test('hourly validation rejects gaps, duplicates and blank irradiance',()=>{
 const source='date,hour,irradiance\n'+Array.from({length:hours},(_,i)=>{
  const dt=new Date(Date.UTC(year,0,1)+i*3600000);
  return dt.toISOString().slice(0,10)+','+dt.getUTCHours()+','+(i%24===12?1:0);
 }).join('\n');
 assert.equal(parseHourlyIrradiance(source,year).length,hours);
 assert.throws(()=>parseHourlyIrradiance(source.replace('2027-01-01,1,0','2027-01-01,0,0'),year),/duplicated/);
 assert.throws(()=>parseHourlyIrradiance(source.replace('2027-01-01,1,0','2027-01-01,1,'),year),/invalid/);
});
