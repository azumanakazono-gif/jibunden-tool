/* Kyushu Electric published energy rates, 2026-11-01. Separate from existing quote calculations. */
(() => {
  'use strict';
  const months={summer:[6,7,8,9],winter:[12,1,2,3],mid:[4,5,10,11]};
  // Use a fixed, published calendar for reproducible indicative annual allocation.
  // Cabinet Office 2027 dates include the 3/22 substitute holiday.
  const denkaYear=2027;
  const holidaySource='https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html';
  const denkaHolidays=new Set([
    '1/1','1/11','2/11','2/23','3/21','3/22','4/29','5/3','5/4','5/5',
    '7/19','8/11','9/20','9/23','10/11','11/3','11/23',
    '1/2','1/3','4/30','5/1','5/2','12/30','12/31'
  ]);
  const holidayShare=Object.fromEntries(Array.from({length:12},(_,i)=>{
    const days=new Date(Date.UTC(denkaYear,i+1,0)).getUTCDate();
    let holidays=0;
    for(let d=1;d<=days;d++){
      const weekday=new Date(Date.UTC(denkaYear,i,d)).getUTCDay();
      if(weekday===0||weekday===6||denkaHolidays.has((i+1)+'/'+d))holidays++;
    }
    return [i+1,holidays/days];
  }));
  const summerWinter=month=>[1,2,7,8,9,12].includes(month);
  const plans={
    kyushu_denka_night:{
      labels:{day:'平日昼（10〜17時）',hol:'休日昼（8〜22時）',living:'平日朝夕（8〜10時・17〜22時）',ngt:'夜間（22〜翌8時）'},
      // The main screen assumes Select 22. The two weekday bands are for display;
      // both use the same official weekday daytime energy rate.
      split:(hour,month)=>hour<8||hour>=22?[['ngt',1]]:
        [[hour>=10&&hour<17?'day':'living',1-holidayShare[month]],['hol',holidayShare[month]]],
      rate:(zone,month)=>zone==='ngt'?14.57:zone==='hol'?(summerWinter(month)?21.97:18.57):(summerWinter(month)?27.59:24.70),
      source:'https://www.kyuden.co.jp/var/rev0/0958/1010/alldenka_2611.pdf#page=5',
      calendarYear:denkaYear,holidaySource
    },
    kyushu_ohisama:{
      labels:{ohisama:'おひさま（10〜16時）',peak:'シフト（8〜10時・16〜18時）',ngt:'だんらん（18〜翌8時）'},
      zone:h=>h<8||h>=18?'ngt':h<10||h>=16?'peak':'ohisama',
      rate:(zone,month)=>zone==='ngt'?18.33:(summerWinter(month)?{ohisama:13.43,peak:34.98}:{ohisama:12.33,peak:31.80})[zone],
      source:'https://customer.kyuden.co.jp/ja/electricity/home-plan/ohisama.html'
    },
    kyushu_kiji:{
      labels:{day:'デイ（10〜17時）',living:'リビング（8〜10時・17〜22時）',ngt:'ナイト（22〜翌8時）'},
      zone:h=>h<8||h>=22?'ngt':h<10||h>=17?'living':'day',
      rate:(zone,month)=>zone==='ngt'?14.57:zone==='living'?25.99:[7,8,9].includes(month)?33.53:27.67,
      source:'https://customer.kyuden.co.jp/ja/electricity/home-plan/kijibetsu.html'
    }
  };
  const validProfile=profile=>Object.keys(months).every(k=>Array.isArray(profile?.[k])&&profile[k].length===24&&
    Array.from(profile[k]).every(n=>Number.isFinite(n)&&n>=0&&n<=5000));
  function checked(profile,expected){
    if(typeof expected!=='number'||!Number.isFinite(expected)||expected<0||!validProfile(profile))return null;
    const total=Object.entries(months).reduce((sum,[k,mm])=>sum+profile[k].reduce((a,b)=>a+b,0)*mm.length,0);
    return Math.abs(total-expected)<1e-5?profile:null;
  }
  function quote(plan,profile){
    if(!Object.hasOwn(plans,plan)||!validProfile(profile))return null;
    const t=plans[plan],zones=Object.entries(t.labels).map(([key,label])=>({key,label,kwh:0,yen:0}));
    for(const [s,mm] of Object.entries(months))for(const m of mm)for(let h=0;h<24;h++){
      const bins=t.split?t.split(h,m):[[t.zone(h),1]];
      for(const [key,weight] of bins){
        const z=zones.find(x=>x.key===key),kwh=profile[s][h]*weight;
        z.kwh+=kwh;z.yen+=kwh*t.rate(key,m);
      }
    }
    const kwh=zones.reduce((a,z)=>a+z.kwh,0),yen=zones.reduce((a,z)=>a+z.yen,0);
    const metadata={source:t.source,calendarYear:t.calendarYear,holidaySource:t.holidaySource};
    if(kwh<=1e-8)return {zones:zones.map(z=>({...z,pct:null})),kwh:0,yen:0,...metadata};
    // Largest-remainder round to 100 for display only; calculation uses unrounded kWh.
    const fractions=zones.map((z,i)=>({i,pct:z.kwh/kwh*100}));
    const values=fractions.map(x=>Math.floor(x.pct));
    fractions.sort((a,b)=>(b.pct%1)-(a.pct%1)||a.i-b.i).slice(0,100-values.reduce((a,b)=>a+b,0)).forEach(x=>values[x.i]++);
    zones.forEach((z,i)=>{z.pct=values[i];});
    return {zones,kwh,yen,...metadata};
  }
  globalThis.JibundenInterviewTou=Object.freeze({checked,quote});
})();
