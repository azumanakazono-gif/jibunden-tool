import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {verifiedSubsidyPrograms,subsidyProposalSelection,subsidyEstimate} from '../data/subsidy-reference.js';
const data=JSON.parse(fs.readFileSync(new URL('../data/subsidy-programs.json',import.meta.url),'utf8'));
const record=data.programs[0];
const check=(arr,today='2026-12-11')=>verifiedSubsidyPrograms({schemaVersion:1,programs:arr},today);

test('Yame is a closed historical program and is never an automatic amount',()=>{
  const [p]=check(data.programs);
  assert.equal(p.id,'yame-2026-residential-pv');
  assert.equal(p.status,'closed');
  assert.equal(p.fitPolicy,'prohibited');
  assert.equal(p.reportDeadline,'2027-02-12');
  assert(!('subsidyAmount' in p));
  assert.match(p.conditions.join(' '),/非FIT/);
});
test('expired openings and stale sources cannot display as confirmed open',()=>{
  assert.equal(check([{...record,status:'open'}])[0].status,'closed');
  assert.equal(check([{...record,status:'open',verifiedOn:'2026-10-01',applicationDeadline:'2026-12-30'}])[0].status,'verify');
});
test('unverified, duplicate and future verification rows are not exposed',()=>{
  for(const r of [{...record,status:'draft'},{...record,verifiedOn:'2027-02-30'},{...record,verifiedOn:'2026-12-12'},{...record,sourceUrl:'javascript:alert(1)'},{...record,title:undefined}])
    assert.equal(check([r]).length,0);
  assert.equal(check([record,{...record}]).length,0);
});

test('official selection carries only the program label and FIT/FIP policy',()=>{
  const [p]=check(data.programs);
  const picked=subsidyProposalSelection(p);
  assert.match(picked.label,/八女市.*令和8年度.*太陽光/);
  assert.deepEqual(Object.keys(picked),['label','fitPolicy']);
  assert.equal(picked.fitPolicy,'prohibited');
  assert.equal(subsidyProposalSelection({...p,status:'verify'}),null);
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/<summary>補助制度の公式情報<\/summary>/);
  assert(html.indexOf('id="pptx-subsidy-label"')<html.indexOf('id="pptx-subsidy-reference"'));
});

test('Yame R8 estimate matches the three examples in the official handbook',()=>{
  const [p]=check(data.programs);
  assert.deepEqual(subsidyEstimate(p,8,5.9,1800000),{kw:5,yen:380000,capped:false});
  assert.deepEqual(subsidyEstimate(p,5.34,8,1400000),{kw:5,yen:380000,capped:false});
  assert.deepEqual(subsidyEstimate(p,4.5,5,300000),{kw:4,yen:150000,capped:true});
  assert.deepEqual(subsidyEstimate(p,7.02,5.5,400000),{kw:5,yen:380000,capped:false});
  assert.equal(subsidyEstimate(p,10,10,1000000).error.startsWith('この算定式'),true);
  assert.equal(subsidyEstimate(p,8,0,1000000),null);
  assert.equal(subsidyEstimate(p,8,5,0),null);
  assert.equal(subsidyEstimate({...p,estimateRule:'other'},8,5,1000000),null);
});

test('Fukuoka catalog includes vetted official entries and never enables unconfirmed availability',()=>{
  const entries=check(data.programs);
  assert.equal(entries.length,24);
  assert.equal(new Set(entries.map(p=>p.id)).size,24);
  assert(entries.every(p=>p.sourceUrl.startsWith('https://') && p.verifiedOn==='2026-12-11'));
  assert(entries.some(p=>p.jurisdiction==='福岡県福岡市' && p.status==='open'));
  assert(entries.some(p=>p.jurisdiction==='福岡県筑前町' && p.applicationDeadline===null && p.status==='verify'));
  assert(entries.filter(p=>p.status==='verify').every(p=>subsidyProposalSelection(p)===null));
  assert.equal(check([{...record,applicationDeadline:'未公表'}]).length,0);
});
