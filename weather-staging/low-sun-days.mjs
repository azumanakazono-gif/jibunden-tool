// Low irradiation is a model threshold, not a weather agency's definition
// of a rainy day. Normalize by month to avoid classifying winter itself as poor weather.
export const LOW_SUN_FRACTION=0.5;
export function summarizeLowSunDays(days,fraction=LOW_SUN_FRACTION){
 if(!Array.isArray(days)||days.length===0||!Number.isFinite(fraction)||fraction<=0||fraction>=1||
  Array.from(days).some(d=>!d||!Number.isInteger(d.month)||d.month<1||d.month>12||!Number.isFinite(d.total)||d.total<0))throw Error('invalid-daily-irradiation');
 const totals=Array(12).fill(0),counts=Array(12).fill(0);
 for(const d of days){totals[d.month-1]+=d.total;counts[d.month-1]++;}
 const indexes=[];
 for(let i=0;i<days.length;i++){
  const d=days[i],month=d.month-1;
  if(totals[month]>0&&d.total<totals[month]/counts[month]*fraction)indexes.push(i);
 }
 return {days:days.length,lowDays:indexes.length,percent:indexes.length/days.length*100,fraction,indexes};
}
