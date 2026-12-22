import assert from 'node:assert/strict';
import test from 'node:test';
import '../prototypes/appliance-interview/interview-tou.js';
const {checked,quote}=globalThis.JibundenInterviewTou;
const plan='kyushu_denka_night';
const months={summer:[6,7,8,9],winter:[12,1,2,3],mid:[4,5,10,11]};
const profile=(energy={})=>Object.fromEntries(Object.keys(months).map(k=>[k,Array.from({length:24},(_,h)=>energy[k]?.[h]??0)]));
const approx=(actual,wanted)=>assert.ok(Math.abs(actual-wanted)<1e-8,actual+' vs '+wanted);
const amounts=q=>Object.fromEntries(q.zones.map(z=>[z.key,z.kwh]));

test('night 22 and weekday boundaries; weekdays count substitute and company holidays once',()=>{
  const q=quote(plan,profile({winter:{7:1,8:1,9:1,10:1,16:1,17:1,21:1,22:1}}));
  // Calendar 2027: January 12/31 (weekends, Jan 1 & 11; Jan 2 & 3 already fall on weekend);
  // February 10/28; March 9/31 (includes the March 22 substitute); December 10/31, incl Dec 30 and 31.
  const holidays=12/31+10/28+9/31+10/31, weekdays=4-holidays;
  assert.equal(q.calendarYear,2027);
  const a=amounts(q);
  approx(a.day,2*weekdays);approx(a.hol,6*holidays);approx(a.living,4*weekdays);approx(a.ngt,8);
  approx(q.kwh,32);
  assert.equal(q.zones.reduce((sum,z)=>sum+z.pct,0),100);
});

test('holiday and weekday retain separate seasonal rates; weekday morning/evening uses same daytime rate',()=>{
  // The sample has equal 1 kWh in the 10:00 and 17:00 slots of each representative month.
  const q=quote(plan,profile(Object.fromEntries(Object.keys(months).map(s=>[s,{10:1,17:1}]))));
  const calendar={
    1:[31,12],2:[28,10],3:[31,9],4:[30,10],5:[31,13],6:[30,8],
    7:[31,10],8:[31,10],9:[30,10],10:[31,11],11:[30,10],12:[31,10]
  };
  let want=0;
  for(const [month,[days,holidays]] of Object.entries(calendar)){
    const high=[1,2,7,8,9,12].includes(Number(month));
    want+=2*((1-holidays/days)*(high?27.59:24.70)+(holidays/days)*(high?21.97:18.57));
  }
  approx(q.kwh,24);
  approx(q.yen,want);
  assert.equal(q.zones.find(z=>z.key==='day').kwh,q.zones.find(z=>z.key==='living').kwh);
});

test('partial, sparse, invalid and zero profiles do not become a manual estimate',()=>{
  assert.equal(quote(plan,null),null);
  assert.equal(quote(plan,{winter:Array(24).fill(1)}),null);
  assert.equal(quote(plan,{...profile(),summer:Array(24)}),null);
  assert.equal(checked(profile({mid:{4:1}}),3),null);
  const q=quote(plan,profile());
  assert.equal(q.kwh,0);assert.equal(q.yen,0);
  assert.deepEqual(q.zones.map(z=>z.pct),[null,null,null,null]);
});

test('existing 3-band plans preserve original rounding, rates and billing boundaries',()=>{
  const p=profile({summer:{7:1,8:1,10:1,16:1,17:1,18:1,21:1,22:1}});
  for(const [old,wanted] of [['kyushu_kiji',{day:8,living:16,ngt:8}],['kyushu_ohisama',{ohisama:4,peak:12,ngt:16}]]){
    const q=quote(old,p);
    assert.deepEqual(amounts(q),wanted);
    assert.equal(q.kwh,32);assert.equal(q.zones.reduce((sum,z)=>sum+z.pct,0),100);
    assert.equal(q.calendarYear,undefined);
  }
});
