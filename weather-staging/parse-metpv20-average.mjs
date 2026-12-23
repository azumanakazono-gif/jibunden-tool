// NEDO METPV-20 "one year", CSV, available from its viewer. Read the browser
// selected local file; do not bundle or retransmit original NEDO data.
// Element 1 is horizontal global irradiation in 0.01 MJ/m². Hour columns
// end at 01:00…24:00 JST; our array labels the START of each same interval.
const refYear=2027;
const monthlyDays=[31,28,31,30,31,30,31,31,30,31,30,31];
export function parseMetpv20Year(csv,expectedStation){
 if(typeof csv!=='string'||csv.length>1200000||typeof expectedStation!=='string'||!/^\d{5}$/.test(expectedStation))
  throw new Error('invalid-metpv-input');
 const lines=csv.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/),head=lines.shift()?.split(',');
 if(head?.length!==7||head[0]!==expectedStation||!/^[A-Z][A-Z0-9 -]{1,40}$/i.test(head[1]))throw new Error('wrong-station');
 const days=[];
 for(const line of lines){
  const cols=line.split(',');
  if(cols[0]!=='1')continue;
  if(cols.length!==33||!/^20(?:1[0-8])(?:\.0)?$/.test(cols[3]))throw new Error('invalid-metpv-record');
  const [month,day]=cols.slice(1,3).map(Number);
  if(!Number.isInteger(month)||!Number.isInteger(day)||month<1||month>12||day<1||day>monthlyDays[month-1])throw new Error('invalid-metpv-day');
  const dayIndex=monthlyDays.slice(0,month-1).reduce((a,x)=>a+x,0)+day-1;
  const raw=cols.slice(4,28).map(token=>{
   if(!/^\d{1,3}$/.test(token)||Number(token)>500)throw new Error('invalid-metpv-hour');
   return Number(token);
  });
  const total=raw.reduce((x,y)=>x+y,0);
  if(dayIndex!==days.length||Number(cols[32])!==dayIndex+1||!/^\d{1,5}$/.test(cols[30])||
     Math.abs(Number(cols[30])-total)>12)throw new Error('metpv-count-or-daily-sum-mismatch');
  days.push({month,day,sourceYear:Number(cols[3]),total,irradiance:raw.map(x=>x*.01)});
 }
 if(days.length!==365||!days.some(d=>d.total>0))throw new Error('incomplete-metpv-year');
 return {year:refYear,stationId:head[0],stationName:head[1],days,irradiance:days.flatMap(x=>x.irradiance)};
}
