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
  assert.match(page,/function loadDataToForm\(data\) \{\s*writePptxOptions\(data\.pptxOptions,data\.proposalMode\)/);
  assert.match(page,/pptxOptions:normalizePptxOptions\(data\.pptxOptions,data\.proposalMode\)/);
  assert.match(page,/batterySub:data\.batterySub \?\?/);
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

test('confirmed amounts are isolated by mode and survive a cloud history reload',()=>{
  fields['pptx-subsidy-selected-status']={textContent:''};
  ctx.writePptxOptions({subsidyStatus:'confirmed',programLabel:'創蓄のみ対象'},'pv_battery');
  assert.equal(ctx.confirmedSubsidyFor('pv_battery',30,200),30);
  ctx.switchPptxProposalMode('pv_only');
  assert.equal(ctx.readPptxOptions().subsidyStatus,'pending');
  assert.equal(ctx.readPptxOptions().programLabel,'');
  assert.equal(ctx.confirmedSubsidyFor('pv_only',30,200),0);
  fields['pptx-subsidy-label'].value='太陽光のみ申請予定';
  const saved=ctx.readPptxOptions();
  ctx.writePptxOptions();
  const record=ctx._cloudRowToEntry({id:'50',json_data:JSON.stringify({proposalMode:'pv_only',pptxOptions:saved})});
  ctx.writePptxOptions(record.pptxOptions,record.proposalMode);
  assert.equal(ctx.readPptxOptions().programLabel,'太陽光のみ申請予定');
  ctx.switchPptxProposalMode('pv_battery');
  assert.equal(ctx.readPptxOptions().programLabel,'創蓄のみ対象');
  assert.equal(ctx.confirmedSubsidyFor('pv_battery',30,200),30);
  ctx.switchPptxProposalMode('battery_only');
  assert.equal(ctx.confirmedSubsidyFor('battery_only',30,200),0);
});

test('legacy confirmed state applies only to the saved proposal and excludes over-cost amounts',()=>{
  ctx.writePptxOptions({subsidyStatus:'confirmed',programLabel:'旧案件'},'pv_only');
  assert.equal(ctx.confirmedSubsidyFor('pv_only',30,200),30);
  assert.equal(ctx.confirmedSubsidyFor('pv_only',201,200),0);
  ctx.switchPptxProposalMode('pv_battery');
  assert.equal(ctx.readPptxOptions().subsidyStatus,'pending');
});

test('individual subsidy switches default off and preserve values when turned off',()=>{
  fields['pptx-subsidy-enabled']={value:''};
  fields['sub']={value:'0'}; fields['sub-so']={value:'0'}; fields['sub-battery']={value:'0'};
  ctx.writePptxOptions();
  assert.equal(ctx.subsidyUseFor('pv_battery'),false);
  assert.equal(ctx.subsidyUseFor('pv_only'),false);
  ctx.setProposalSubsidyUse('pv_battery',true);
  fields['sub'].value='30';
  fields['pptx-subsidy-mode'].value='confirmed';
  ctx.setProposalSubsidyUse('pv_only',true);
  fields['sub-so'].value='20';
  assert.equal(ctx.confirmedSubsidyFor('pv_battery',30,200),30);
  assert.equal(ctx.confirmedSubsidyFor('pv_only',20,200),0);
  ctx.setProposalSubsidyUse('pv_battery',false);
  assert.equal(ctx.confirmedSubsidyFor('pv_battery',30,200),0);
  assert.equal(ctx.readPptxOptions().subsidyStatus,'confirmed');
  assert.equal(fields['sub'].value,'30');
  const saved=ctx.readPptxOptions();
  ctx.writePptxOptions();ctx.writePptxOptions(saved,'pv_battery');
  assert.equal(ctx.subsidyUseFor('pv_battery'),false);
  assert.equal(ctx.subsidyUseFor('pv_only'),true);
  ctx.setProposalSubsidyUse('pv_battery',true);
  assert.equal(ctx.confirmedSubsidyFor('pv_battery',30,200),30);
});
test('legacy records with existing subsidy retain it; a saved no-subsidy proposal stays off',()=>{
  fields['sub-so']={value:'30'};
  ctx.writePptxOptions({subsidyStatus:'confirmed'},'pv_only');
  assert.equal(ctx.subsidyUseFor('pv_only'),true);
  ctx.writePptxOptions({subsidyStatus:'none'},'pv_only');
  assert.equal(ctx.subsidyUseFor('pv_only'),false);
  assert.match(page,/if\(!subsidyUseFor\(proposalMode\)\) exportOptions\.subsidyStatus='none'/);
});

test('database reload retains disabled amounts, confirmed values, and each proposal’s settings',()=>{
  fields['pptx-subsidy-enabled']={value:''};
  fields['sub']={value:'38'};
  fields['sub-so']={value:'27.5'};
  fields['sub-battery']={value:'12'};
  const entry={
    id:601, proposalMode:'pv_only', sub:38, batterySub:12, systemDesignSolarOnly:{sub:27.5},
    pptxOptions:{
      layout:'tokyo',estimatePcsCombined:'6',estimateExpenseCombined:'115',estimatePcsPv:'5',estimateExpensePv:'96',
      byMode:{
        pv_battery:{subsidyEnabled:'off',subsidyStatus:'confirmed',programLabel:'創蓄の登録済み制度',solarSubsidy:'38'},
        pv_only:{subsidyEnabled:'on',subsidyStatus:'pending',programLabel:'太陽光のみ申請予定',solarSubsidy:'27.5'},
        battery_only:{subsidyEnabled:'off',subsidyStatus:'pending',programLabel:'蓄電池のみ',storageSubsidy:'12'}
      }
    }
  };
  const decoded=ctx._cloudRowToEntry({id:'601',json_data:JSON.stringify(entry)});
  assert.equal(decoded.sub,38);
  assert.equal(decoded.batterySub,12);
  assert.equal(decoded.systemDesignSolarOnly.sub,27.5);
  ctx.writePptxOptions(decoded.pptxOptions,decoded.proposalMode);
  assert.equal(ctx.readPptxOptions().layout,'tokyo');
  assert.equal(ctx.readPptxOptions().estimatePcsPv,'5');
  assert.equal(ctx.readPptxOptions().estimateExpenseCombined,'115');
  assert.equal(ctx.readPptxOptions().programLabel,'太陽光のみ申請予定');
  assert.equal(ctx.readPptxOptions().solarSubsidy,'27.5');
  assert.equal(ctx.subsidyUseFor('pv_only'),true);
  assert.equal(ctx.confirmedSubsidyFor('pv_only',27.5,200),0);
  ctx.switchPptxProposalMode('pv_battery');
  assert.equal(ctx.readPptxOptions().programLabel,'創蓄の登録済み制度');
  assert.equal(ctx.readPptxOptions().subsidyStatus,'confirmed');
  assert.equal(ctx.confirmedSubsidyFor('pv_battery',38,200),0);
  ctx.setProposalSubsidyUse('pv_battery',true);
  assert.equal(ctx.confirmedSubsidyFor('pv_battery',38,200),38);
  ctx.switchPptxProposalMode('battery_only');
  assert.equal(ctx.readPptxOptions().storageSubsidy,'12');
  assert.equal(ctx.subsidyUseFor('battery_only'),false);
});
