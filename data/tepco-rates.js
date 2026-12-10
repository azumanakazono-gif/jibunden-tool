/* Tokyo Electric Power Energy Partner (Kanto). Tax-inclusive JPY.
 * Rate sheets: /ep/private/plan/old01.html, /standard/kanto/index-j.html,
 * /smartlife/, /yorutoku/ and /teiatsu_minaoshi_2026 on https://www.tepco.co.jp.
 * Reference rates only; billing-cycle proration and bill-specific items are not simulated.
 */
(function (root) {
  const plans = Object.freeze({
    tepco_juuryo_b: ['従量電灯B', 'A', false],
    tepco_juuryo_c: ['従量電灯C', 'kVA', false],
    tepco_standard_s: ['スタンダードS', 'A', false],
    tepco_standard_l: ['スタンダードL', 'kVA', false],
    tepco_smartlife_s: ['スマートライフS', 'A', true],
    tepco_smartlife_l: ['スマートライフL', 'kVA', true],
    tepco_yorutoku_8: ['夜トク8', 'kW', true],
    tepco_yorutoku_12: ['夜トク12', 'kW', true]
  });
  const old = { amp:[311.75,467.63,623.50,935.25,1247,1558.75,1870.50], kva:311.75,
    floor:328.08, tiers:[29.80,36.40,40.49], tou:[35.76,27.86], kw:255.69, night8:[42.60,31.64], night12:[44.16,33.33] };
  const current = { amp:[392.06,588.10,784.12,1176.18,1568.24,1960.30,2352.36], kva:392.06,
    floor:368.64, tiers:[29.85,36.45,40.54], tou:[35.81,27.91], kw:377.36, night8:[42.65,31.69], night12:[44.21,33.38] };
  const amps = [10,15,20,30,40,50,60];
  const has = plan => Object.hasOwn(plans, plan);
  const windows = Object.freeze({
    tepco_yorutoku_8:[23,7],
    tepco_yorutoku_12:[21,9]
  });
  const nightWindow = plan => windows[plan] || [1,6];
  const night = (minutes,plan) => {
    const [start,end]=nightWindow(plan).map(h=>60*h);
    return minutes>=0 && minutes<1440 && (start<end ? minutes>=start && minutes<end : minutes>=start || minutes<end);
  };
  function energyRates(plan, version) {
    if (!has(plan)) return null;
    const r = version === 'oct2026' ? old : current;
    const [, unit, timed] = plans[plan];
    const rates = unit==='kW' ? (plan==='tepco_yorutoku_8'?r.night8:r.night12) : timed ? r.tou : r.tiers;
    return [...rates];
  }
  function quote(plan, kwh, settings={}) {
    if (!has(plan) || !Number.isFinite(kwh) || kwh < 0) return null;
    const [, unit, timed] = plans[plan];
    const r = settings.version === 'oct2026' ? old : current;
    const contract = Number(unit === 'A' ? (settings.amp ?? 30) : unit==='kW' ? settings.kw : (settings.kva ?? 6));
    if (unit === 'A' ? !amps.includes(contract) : !Number.isFinite(contract) || contract < (unit==='kW'?0.5:6)) return null;
    const share = Number(settings.nightShare ?? 0.25);
    if (timed && (!Number.isFinite(share) || share < 0 || share > 1)) return null;
    const kwhs = timed ? [kwh * (1-share), kwh*share] :
      [Math.min(kwh,120), Math.max(0,Math.min(kwh,300)-120), Math.max(0,kwh-300)];
    const rates = energyRates(plan, settings.version);
    const basic = (unit === 'A' ? r.amp[amps.indexOf(contract)] : (unit==='kW'?r.kw:r.kva)*contract) * (kwh===0?0.5:1);
    const energy = kwhs.reduce((sum, val, i) => sum + val*rates[i], 0);
    const base = Math.max(unit!=='kVA'?r.floor:0, basic+energy);
    const fuel = Number(settings.fuel ?? 0), levy = Number(settings.levy ?? 0);
    if (!Number.isFinite(fuel)||!Number.isFinite(levy)||levy<0) return null;
    return {basic, energy, kwhs, rates, share, contract, unit, timed, floorApplied:base>basic+energy,
            fuel:kwh*fuel, levy:kwh*levy, total:Math.max(0, Math.floor(base+kwh*(fuel+levy)+1e-8))};
  }
  root.JibundenTepco = Object.freeze({plans,has,quote,night,nightWindow,energyRates});
})(globalThis);
