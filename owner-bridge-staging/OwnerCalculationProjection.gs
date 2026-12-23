// Generated from the audited proposal calculation projection; do not edit by hand.
function _projectOwnerProposalCalculation_(input, id) {
// Explicit projection for a non-identifying calculation record. Never return legacy JSON verbatim.
const own = (input, key) => input !== null && typeof input === 'object' &&
  !Array.isArray(input) && Object.hasOwn(input, key) ? input[key] : undefined;
const num = value => {
  if (value === '') return '';
  if (typeof value !== 'number' && (typeof value !== 'string' ||
      value.length > 22 || !/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value))) return;
  const parsed = Number(value);
  return Number.isFinite(parsed) && Math.abs(parsed) <= 1e10 ? parsed : undefined;
};
const bool = value => typeof value === 'boolean' ? value : undefined;
const oneOf = (...allowed) => value => allowed.includes(value) ? value : undefined;
const object = shape => value => {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const result = {};
  for (const [key, projector] of Object.entries(shape)) {
    const projected = projector(own(value, key));
    if (projected !== undefined) result[key] = projected;
  }
  return result;
};
const numbers = keys => Object.fromEntries(keys.split(' ').map(key => [key, num]));
const booleans = keys => Object.fromEntries(keys.split(' ').map(key => [key, bool]));
const regions = ['', 'hokkaido', 'tohoku', 'tepco', 'chubu', 'hokuriku', 'kansai', 'chugoku', 'shikoku', 'kyushu', 'okinawa', 'other'];
const tariff = oneOf('', 'kyushu_denka_night','kyushu_juuryo_b','kyushu_juuryo_c','kyushu_kiji','kyushu_ohisama',
  'tepco_juuryo_b','tepco_juuryo_c','tepco_smartlife_l','tepco_smartlife_s','tepco_standard_l',
  'tepco_standard_s','tepco_yorutoku_12','tepco_yorutoku_8');
const pvPackage = oneOf('', 'pv5','pv6','pv7','pv8','pv9','pv10','pv12','pv14','pv16');
const packageCode = oneOf('', '5+7','6+7','6+9','7+7','7+9','7+15','8+7','8+15','9+7','9+15','10+7','10+15','12+23','14+7','14+15');
const loanMethod = oneOf('zansai','kinri','gankin');
const ratios = object({...numbers('day hol living ngt ohisama peak'),label:oneOf('カスタム','月次実績','導入前と同期中')});
const legacyBefore = object(numbers('day hol living ngt ohisama peak bdn-day bdn-hol bdn-living bdn-ngt boh-ohisama boh-peak boh-ngt bkj-day bkj-living bkj-ngt'));
const tariffCard = object({plan:tariff, ratios, ...booleans('changed manual')});
const row = object({...numbers('bill kwh tou0 tou1 tou2'),touPlan:oneOf('kyushu_denka_night','kyushu_kiji','kyushu_ohisama')});
const lender = oneOf('manual','orico_reform','orico_solar_variable','orico_general_variable','jaccs_fixed','jaccs_variable');
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) ? value : undefined;
const payment = object({
  version:oneOf(1), selectedPayment:oneOf('cash','loan'), mode:oneOf('manual','preset'), lender, method:loanMethod,
  inputs:object({...numbers('po-mb po-cost po-dp po-lr po-lc po-official-monthly po-official-first po-la-m po-lr-m po-lc-m po-monthly-m'), 'po-lender':lender}),
  officialResult:object(numbers('monthly first last')),
  ...numbers('calculatedMonthlyPayment calculatedLoanCount calculatedPrincipal'), updatedAt:date
});
const projectPaymentPlan = value => own(value,'version') === 1 ? payment(value) : undefined;
const pkFields = numbers('sk bk ck ag sub wy dc bc pkgExtra pkgExtraSo');
const project = object({
  ...numbers('mb mkwh ag sk bk ck dc bc sub wy er la2 lr lc lp ly lpManual pkgExtra pkgExtraPv salePrice postFitManualUnit afterRatioDay afterRatioHol afterRatioLiving afterRatioNgt pvKw totalCost annualGen subsidy warranty monthlyElectricBill monthlyUsage'),
  ...booleans('le hasBill hasPV hasBattery isAllElectric juuryoBankDiscount salePriceEdited bcManualEdited dcManualEdited dcSoManualEdited'),
  lsPreset:oneOf('living_time','even','away','home','allelectric','night','custom'),
  selectedPlan:oneOf('cash','loan'), loanMethod, loanInputMode:oneOf('auto','manual','preset'),
  kyudenPlan:tariff, postKyudenPlan:tariff, gridRegion:oneOf(...regions), postFitProvider:oneOf('auto','manual',...regions),
  utilityCompany:oneOf('','九州電力','東京電力エナジーパートナー','北海道電力','東北電力','中部電力ミライズ','北陸電力','関西電力','中国電力','四国電力','沖縄電力','Looopでんき','ENEOSでんき','楽天でんき','オクトパスエナジー','auでんき','ドコモでんき','おうちでんき（ソフトバンク）','東京ガスの電気','大阪ガスの電気','西部ガスの電気'),
  juuryoAmp:num, juuryoKva:num, beforeRatios:legacyBefore, saleMode:oneOf('fit','post_fit','postfit','manual'),
  fitPeriodId:oneOf('fy2024','fy2025_h1','fy2025_h2','fy2026'), fitCapacity:oneOf('under10','over10','over10_roof','mid10_50'), pkgSelect:packageCode, pkgSelectPv:pvPackage,
  tariffCards:object({version:oneOf(1), ...booleans('usageManual billManual'), before:tariffCard, after:tariffCard}),
  tepcoSettings:object({version:oneOf('nov2026'), ...numbers('pre-amp pre-kva pre-kw pre-night pre-fuel pre-levy post-amp post-kva post-kw post-night post-fuel post-levy')}),
  systemDesignSolarAndBattery:object({...pkFields,pkgSelect:packageCode}),
  systemDesignSolarOnly:object({...pkFields,pkgSelectSo:pvPackage}),
  proposalMode:oneOf('pv','pv_only','pv_battery','battery_only','compare'),
  paymentOptions:object({selectedPlan:oneOf('cash','loan'), ...numbers('interestRate loanCount downPayment loanAmount lpManual'), loanMethod, loanInputMode:oneOf('auto','manual','preset')}),
  paymentPlan:projectPaymentPlan, monthly:value=>Array.isArray(value)?Array.from({length:Math.min(value.length,12)},(_,i)=>row(value[i])??{}):undefined
});
function projectCalculationRecord(value, proposalId) {
  if (!/^\d{1,16}$/.test(proposalId) || !Number.isSafeInteger(Number(proposalId)) || Number(proposalId)<=0) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const embedded = own(value,'id');
  if (embedded !== undefined && String(embedded)!==String(proposalId)) return null;
  return {...project(value),id:Number(proposalId),cn:'提案 '+proposalId};
}

return projectCalculationRecord(input, id);
}
