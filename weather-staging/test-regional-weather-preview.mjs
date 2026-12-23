import test from 'node:test';
import assert from 'node:assert/strict';
import {stationFromInstallationAddress,regionalEstimate} from './regional-weather-preview.mjs';
test('authorized local address resolves only explicitly supported site regions',()=>{
 assert.equal(stationFromInstallationAddress('〒834-1201 福岡県八女市黒木町 架空1'),'82317');
 assert.equal(stationFromInstallationAddress('福岡県久留米市架空町'),'82306');
 assert.equal(stationFromInstallationAddress('福岡県八女市その他'),'');
 assert.equal(stationFromInstallationAddress('長崎県架空市'),'');
 assert.equal(stationFromInstallationAddress(null),'');
});
test('reference output conserves energy and includes positive daytime imports on dim days',()=>{
 const irradiance=Array.from({length:8760},(_,i)=>i%24>=10&&i%24<17&&Math.floor(i/24)%3!==0?1:0);
 const result=regionalEstimate({year:2027,irradiance},{monthlyUsage:Array(12).fill(450),annualPvKwh:7722,
 loadProfiles:Array.from({length:12},()=>Array(24).fill(1)),battery:{capacityKwh:6.8,maxKw:3,roundTrip:.9,dischargeFrom:17}});
 for(const s of [result.pv,result.storage]){
  assert.ok(s.zones.day>0);
  assert.ok(Math.abs(Object.values(s.zones).reduce((a,b)=>a+b,0)-s.totals.bought)<1e-7);
  assert.ok(Math.abs(s.totals.load-5400)<1e-7);
 }
 assert.equal(result.pv.gridByHour[24+2],result.storage.gridByHour[24+2]);
 assert.ok(result.storage.totals.bought<result.pv.totals.bought);
});
