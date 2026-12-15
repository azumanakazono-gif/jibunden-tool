import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const page=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const gas=fs.readFileSync(new URL('../gas/Code.gs',import.meta.url),'utf8');
const fields={
  'pptx-layout-style':{value:'tokyo'}, 'pptx-subsidy-mode':{value:'confirmed'},
  'pptx-subsidy-fit-policy':{value:'prohibited'}, 'pptx-subsidy-label':{value:'年度試験'},
  'pptx-subsidy-pv':{value:'60.9'}, 'pptx-subsidy-storage':{value:'0'}, 'pptx-subsidy-other':{value:''},
};
const ctx=vm.createContext({document:{getElementById:id=>fields[id]??null},_parseJst:()=>0,_toNum:v=>Number(v)||0});
const part=(a,b)=>{const from=page.indexOf(a);const to=page.indexOf(b,from);assert(from>=0&&to>from);return page.slice(from,to);};
vm.runInContext(part('const PPTX_OPTION_FIELDS','function saveFormToData')+part('function _cloudRowToEntry','// ローカル履歴＋クラウド履歴'),ctx);

test('cloud json_data roundtrip restores every proposal setting, including explicit zero',()=>{
  const values=ctx.readPptxOptions();
  const row={id:'42',json_data:JSON.stringify({id:42,cn:'検証用',pptxOptions:values})};
  ctx.writePptxOptions();
  assert.equal(fields['pptx-subsidy-mode'].value,'pending');
  const record=ctx._cloudRowToEntry(row);
  ctx.writePptxOptions(record.pptxOptions);
  assert.equal(fields['pptx-layout-style'].value,'tokyo');
  assert.equal(fields['pptx-subsidy-mode'].value,'confirmed');
  assert.equal(fields['pptx-subsidy-fit-policy'].value,'prohibited');
  assert.equal(fields['pptx-subsidy-label'].value,'年度試験');
  assert.equal(fields['pptx-subsidy-pv'].value,'60.9');
  assert.equal(fields['pptx-subsidy-storage'].value,'0');
  assert.equal(fields['pptx-subsidy-other'].value,'');
});

test('old and malformed records cannot inherit another customer’s values',()=>{
  const old=ctx._cloudRowToEntry({id:'43',json_data:'{"cn":"旧案件"}'});
  ctx.writePptxOptions(old.pptxOptions);
  assert.equal(fields['pptx-layout-style'].value,'standard');
  assert.equal(fields['pptx-subsidy-mode'].value,'pending');
  assert.equal(fields['pptx-subsidy-fit-policy'].value,'unspecified');
  assert.equal(fields['pptx-subsidy-pv'].value,'');
  assert.equal(ctx.normalizePptxOptions({solarSubsidy:'-4',subsidyStatus:'other'}).solarSubsidy,'');
  assert.equal(ctx.normalizePptxOptions({solarSubsidy:'-4',subsidyStatus:'other'}).subsidyStatus,'pending');
});

test('form and sheet share the settings, while every confirmed output still prompts',()=>{
  assert.match(page,/function saveFormToData\(data\) \{\s*data\.pptxOptions=readPptxOptions\(\)/);
  assert.match(page,/function loadDataToForm\(data\) \{\s*writePptxOptions\(data\.pptxOptions\)/);
  assert.match(page,/Object\.assign\(custData,data,tariff,\{\s*sub:data\.sub \?\? data\.subsidy \?\? 0,\s*systemDesignSolarOnly:data\.systemDesignSolarOnly \?\? \{\},\s*pptxOptions:normalizePptxOptions\(data\.pptxOptions\),\s*\}\)/);
  assert.match(page,/json_data: JSON\.stringify\(entry\)/);
  assert.match(gas,/'json_data'/);
  assert.match(page,/if \(isConfirmed && !window\.confirm/);
});

test('selected program ID and per-mode amount review survive history and reset for old records',()=>{
  fields['pptx-subsidy-program-id']={value:''};
  fields['pptx-subsidy-review-pv']={value:''};
  fields['pptx-subsidy-review-combined']={value:''};
  const saved={programId:'yame-2026-residential-pv',reviewPv:'required',reviewCombined:''};
  const entry=ctx._cloudRowToEntry({id:'44',json_data:JSON.stringify({pptxOptions:saved})});
  ctx.writePptxOptions(entry.pptxOptions);
  assert.equal(ctx.readPptxOptions().programId,saved.programId);
  assert.equal(ctx.readPptxOptions().reviewPv,'required');
  assert.equal(ctx.readPptxOptions().reviewCombined,'');
  ctx.writePptxOptions();
  assert.equal(ctx.readPptxOptions().programId,'');
  assert.equal(ctx.readPptxOptions().reviewPv,'');
});

test('estimate inputs are restored separately for solar and combined proposals',()=>{
  const pairs=[
    ['estimatePcsCombined','subsidy-estimate-pcs-combined','6.2'],
    ['estimateExpenseCombined','subsidy-estimate-expense-combined','194.25'],
    ['estimatePcsPv','subsidy-estimate-pcs-pv','5.5'],
    ['estimateExpensePv','subsidy-estimate-expense-pv','115.5'],
  ];
  for(const [,id,value] of pairs) fields[id]={value};
  const saved=ctx.readPptxOptions();
  ctx.writePptxOptions();
  for(const [,id] of pairs) assert.equal(fields[id].value,'');
  const row=ctx._cloudRowToEntry({id:'45',json_data:JSON.stringify({pptxOptions:saved})});
  ctx.writePptxOptions(row.pptxOptions);
  for(const [key,id,value] of pairs) {
    assert.equal(row.pptxOptions[key],value);
    assert.equal(fields[id].value,value);
  }
  ctx.writePptxOptions(ctx._cloudRowToEntry({id:'46',json_data:'{}'}).pptxOptions);
  for(const [,id] of pairs) assert.equal(fields[id].value,'');
});
