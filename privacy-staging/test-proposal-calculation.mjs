import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectCalculationRecord,projectPaymentPlan} from './proposal-calculation.mjs';
test('numeric records survive; all free text, nested arbitrary keys and hearing data are excluded',()=>{
 const marker='PRIVATE-NOT-FOR-SHARING';
 const row=projectCalculationRecord({id:123,cn:marker,customer_name:marker,address:marker,author:marker,
   monthly:[{bill:'20000',kwh:'667',address:marker}],ls:marker,fmCustom:marker,aiClosingComment:marker,
   pkgSelect:'7+9',pkgExtraNote:marker,mkwh:667,pvKw:'7.02', ck:'300',
   systemDesignSolarAndBattery:{sk:7.02,bk:7.7,sysName:marker},
   tariffCards:{version:1,before:{plan:'kyushu_juuryo_b',ratios:{day:.4,ngt:.6,comment:marker}}},
   tepcoSettings:{'pre-night':'25',adjustmentReviews:{memo:marker}},
   applianceInterview:{memo:marker}, paymentPlan:{version:1,inputs:{'po-cost':'300','po-lender':'jaccs_fixed',memo:marker},memo:marker}},'123');
 assert.equal(row.cn,'提案 123');
 assert.deepEqual(row.systemDesignSolarAndBattery,{sk:7.02,bk:7.7});
 assert.deepEqual(row.monthly,[{bill:20000,kwh:667}]);
 assert.equal(row.tariffCards.before.ratios.ngt,.6);
 assert.equal(row.paymentPlan.inputs['po-cost'],300);
 assert.equal(JSON.stringify(row).includes(marker),false);
});
test('unknown plans and non-numeric values are dropped and mismatched IDs fail closed',()=>{
 assert.equal(projectCalculationRecord({id:1},'2'),null);
 assert.equal(projectCalculationRecord({},'9999999999999999'),null);
 const malicious=JSON.parse('{"__proto__":{"day":2},"cn":"contact","monthly":[{"bill":"1 e-mail","kwh":"123\uFF1A456"}],"kyudenPlan":"example","tariffCards":{"version":1,"before":{"ratios":{"__proto__":{"day":2},"ngt":0}}}}');
 assert.deepEqual(projectCalculationRecord(malicious,'2'),{tariffCards:{version:1,before:{ratios:{ngt:0}}},monthly:[{}],id:2,cn:'提案 2'});
 assert.equal(projectPaymentPlan({version:2}),undefined);
});
