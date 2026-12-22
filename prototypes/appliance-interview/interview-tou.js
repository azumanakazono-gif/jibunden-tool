/* Kyushu Electric published energy rates, 2026-11-01. Separate from existing quote calculations. */
(() => {
  'use strict';
  const months={summer:[6,7,8,9],winter:[12,1,2,3],mid:[4,5,10,11]};
  const plans={
    kyushu_ohisama:{
      labels:{ohisama:'おひさま（10〜16時）',peak:'シフト（8〜10時・16〜18時）',ngt:'だんらん（18〜翌8時）'},
      zone:h=>h<8||h>=18?'ngt':h<10||h>=16?'peak':'ohisama',
      rate:(zone,month)=>zone==='ngt'?18.33:([7,8,9,12,1,2].includes(month)?{ohisama:13.43,peak:34.98}:{ohisama:12.33,peak:31.80})[zone],
      source:'https://customer.kyuden.co.jp/ja/electricity/home-plan/ohisama.html'
    },
    kyushu_kiji:{
      labels:{day:'デイ（10〜17時）',living:'リビング（8〜10時・17〜22時）',ngt:'ナイト（22〜翌8時）'},
      zone:h=>h<8||h>=22?'ngt':h<10||h>=17?'living':'day',
      rate:(zone,month)=>zone==='ngt'?14.57:zone==='living'?25.99:[7,8,9].includes(month)?33.53:27.67,
      source:'https://customer.kyuden.co.jp/ja/electricity/home-plan/kijibetsu.html'
    }
  };
  function checked(profile,expected){
    if(typeof expected!=='number'||!Number.isFinite(expected)||expected<0||
       !Object.keys(months).every(k=>Array.isArray(profile?.[k])&&profile[k].length===24&&profile[k].every(n=>Number.isFinite(n)&&n>=0&&n<=5000)))return null;
    const total=Object.entries(months).reduce((sum,[k,mm])=>sum+profile[k].reduce((a,b)=>a+b,0)*mm.length,0);
    return Math.abs(total-expected)<1e-5?profile:null;
  }
  function quote(plan,profile){
    if(!Object.hasOwn(plans,plan))return null;
    const t=plans[plan],zones=Object.entries(t.labels).map(([key,label])=>({key,label,kwh:0,yen:0}));
    for(const [s,mm] of Object.entries(months))for(const m of mm)for(let h=0;h<24;h++){
      const z=zones.find(x=>x.key===t.zone(h)),kwh=profile[s][h];z.kwh+=kwh;z.yen+=kwh*t.rate(z.key,m);
    }
    const kwh=zones.reduce((a,z)=>a+z.kwh,0),yen=zones.reduce((a,z)=>a+z.yen,0);
    if(kwh<=1e-8)return null;
    // Largest-remainder round to 100 for display only; calculation uses unrounded kWh.
    const fractions=zones.map((z,i)=>({i,pct:z.kwh/kwh*100}));
    const values=fractions.map(x=>Math.floor(x.pct));
    fractions.sort((a,b)=>(b.pct%1)-(a.pct%1)||a.i-b.i).slice(0,100-values.reduce((a,b)=>a+b,0)).forEach(x=>values[x.i]++);
    zones.forEach((z,i)=>{z.pct=values[i];});
    return {zones,kwh,yen,source:t.source};
  }
  globalThis.JibundenInterviewTou=Object.freeze({checked,quote});
})();
