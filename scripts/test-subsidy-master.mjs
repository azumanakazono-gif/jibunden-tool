import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {verifiedSubsidyPrograms} from '../data/subsidy-reference.js';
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
