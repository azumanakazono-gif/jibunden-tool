// An annual weather-dispersion trial only; no weather observation data is bundled.
// Given a real hourly irradiance series and documented normalized tariff classifier,
// keep battery state across consecutive days and conserve energy at every interval.
const HOUR_MS=3600000;
const sum=rows=>rows.reduce((a,x)=>a+x,0);
const nonNegative=(x,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=max;

export function parseHourlyIrradiance(csv,year){
 if(!Number.isInteger(year)||year<2000||year>2100||typeof csv!=='string'||csv.length>500000)
  throw new Error('invalid-weather-file');
 const lines=csv.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
 if(lines.shift()!=='date,hour,irradiance')throw new Error('invalid-weather-header');
 const start=Date.UTC(year,0,1),days=(Date.UTC(year+1,0,1)-start)/(24*HOUR_MS);
 if(lines.length!==days*24)throw new Error('incomplete-year');
 const values=lines.map((line,index)=>{
  const m=/^(\d{4}-\d{2}-\d{2}),(\d{1,2}),(\d+(?:\.\d+)?)$/.exec(line);
  const expected=new Date(start+index*HOUR_MS);
  if(!m||m[1]!==expected.toISOString().slice(0,10)||Number(m[2])!==expected.getUTCHours())throw new Error('invalid-or-duplicated-hour');
  const n=Number(m[3]);
  if(!nonNegative(n,10000))throw new Error('invalid-irradiance');
  return n;
 });
 if(!values.some(x=>x>0))throw new Error('invalid-empty-sunlight');
 return values;
}

export function annualGridPurchase({year,irradiance,monthlyUsage,annualPvKwh,loadProfiles,zoneAt,battery=null}){
 if(!Number.isInteger(year)||year<2000||year>2100||typeof zoneAt!=='function')throw new Error('invalid-model');
 const start=Date.UTC(year,0,1),finish=Date.UTC(year+1,0,1),hours=(finish-start)/HOUR_MS;
 if(!Array.isArray(irradiance)||irradiance.length!==hours||Array.from(irradiance).some(n=>!nonNegative(n,10000))||
    !Array.isArray(monthlyUsage)||monthlyUsage.length!==12||Array.from(monthlyUsage).some(n=>!nonNegative(n,5000))||
    !Array.isArray(loadProfiles)||loadProfiles.length!==12||Array.from(loadProfiles).some(p=>!Array.isArray(p)||p.length!==24||Array.from(p).some(n=>!nonNegative(n,5000))||sum(p)<=0)||
    !nonNegative(annualPvKwh,300000))throw new Error('invalid-model');
 if(battery&&(!nonNegative(battery.capacityKwh,100)||!nonNegative(battery.maxKw,30)||!nonNegative(battery.roundTrip,1)||battery.roundTrip<=0||!Number.isInteger(battery.dischargeFrom)||battery.dischargeFrom<0||battery.dischargeFrom>23))
   throw new Error('invalid-battery');
 const light=sum(irradiance);if(light<=0)throw new Error('invalid-empty-sunlight');
 const ratio=annualPvKwh/light;
 const profiles=loadProfiles.map((p,i)=>{const d=new Date(Date.UTC(year,i+1,0)).getUTCDate(),weight=monthlyUsage[i]/d/sum(p);return p.map(x=>x*weight);});
 const scale=battery?Math.sqrt(battery.roundTrip):1;let soc=0;
 const totals={load:0,pv:0,bought:0,exported:0,charged:0,delivered:0,losses:0};
 const zones=new Map();const gridByHour=[];
 for(let i=0;i<hours;i++){
  const date=new Date(start+i*HOUR_MS),hour=date.getUTCHours(),month=date.getUTCMonth();
  const load=profiles[month][hour],pv=irradiance[i]*ratio;
  let grid=Math.max(0,load-pv),surplus=Math.max(0,pv-load);
  if(battery){
   // Dispatch is allowed from the configured start until 05:00;
   // SOC carries through midnight and consecutive low-output days.
   const charge=Math.max(0,Math.min(surplus,battery.maxKw,(battery.capacityKwh-soc)/scale));
   soc+=charge*scale;surplus-=charge;totals.charged+=charge;totals.losses+=charge*(1-scale);
   if(hour>=battery.dischargeFrom||(battery.dischargeThroughDawn!==false&&hour<5)){
    const release=Math.max(0,Math.min(grid,battery.maxKw,soc*scale));
    soc-=release/scale;grid-=release;totals.delivered+=release;totals.losses+=release/scale-release;
   }
  }
  totals.load+=load;totals.pv+=pv;totals.bought+=grid;totals.exported+=surplus;
  const zone=zoneAt({month:month+1,day:date.getUTCDate(),weekday:date.getUTCDay(),hour});
  if(typeof zone!=='string'||!/^[a-z0-9_-]{1,20}$/i.test(zone))throw new Error('invalid-zone');
  zones.set(zone,(zones.get(zone)||0)+grid);gridByHour.push(grid);
 }
 const balance=totals.pv+totals.bought-totals.load-totals.exported-totals.losses-soc;
 if(Math.abs(balance)>1e-5)throw new Error('energy-balance-failed');
 return {totals:{...totals,endingSoc:soc},zones:Object.fromEntries(zones),gridByHour};
}
