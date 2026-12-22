import test from 'node:test';
import assert from 'node:assert/strict';
import { usageHours,overlaps,validDate,bogotaDate } from '../lib/usage-domain.ts';
const at=new Date('2026-12-11T01:00:00Z');
const base={id:'id',machine_id:'machine',kind:'usage',mode:'manual',date:'2026-12-10',
 started_at:'2026-12-10T12:00:00.000Z',ended_at:'2026-12-10T21:00:00.000Z',
 pause_minutes:120,meter_start:null,meter_end:null,meter_segment:0,declared_hours:null,location:'Obra',notes:'Trabajo diario',severity:'normal',client_created_at:at.toISOString()};
test('manual usage subtracts pauses without confusing shift length with usage',()=>assert.equal(usageHours(base,at),7));
test('meter difference is measured usage, not shift duration',()=>assert.equal(usageHours({...base,mode:'meter',meter_start:1000,meter_end:1006},at),6));
test('rejects reversed and excessive meter differences',()=>{
 assert.throws(()=>usageHours({...base,mode:'meter',meter_start:1000,meter_end:999},at));
 assert.throws(()=>usageHours({...base,mode:'meter',meter_start:1000,meter_end:1010},at));
});
test('direct declaration requires a justification',()=>{
 assert.equal(usageHours({...base,started_at:null,ended_at:null,pause_minutes:0,declared_hours:5},at),5);
 assert.throws(()=>usageHours({...base,started_at:null,ended_at:null,pause_minutes:0,declared_hours:5,notes:''},at));
});
test('rejects invalid dates, future dates, non-finite usage and excessive pauses',()=>{
 assert.equal(validDate('2026-02-30'),false);
 for(const changed of [{date:'2026-02-30'},{date:'2026-12-12'},{pause_minutes:540},{started_at:null},{pause_minutes:-1}])
  assert.throws(()=>usageHours({...base,...changed},at));
 assert.throws(()=>usageHours({...base,started_at:null,ended_at:null,pause_minutes:0,declared_hours:Infinity},at));
});
test('supports overnight shifts using their Colombian start date',()=>{
 assert.equal(usageHours({...base,started_at:'2026-12-10T23:00:00.000Z',ended_at:'2026-12-11T01:00:00.000Z',pause_minutes:0},at),2);
 assert.equal(bogotaDate('2026-12-11T02:00:00Z'),'2026-12-10');
});
test('detects overlap but permits adjacent shifts',()=>{
 assert.equal(overlaps(base,{...base,started_at:'2026-12-10T20:00:00.000Z',ended_at:'2026-12-10T22:00:00.000Z'}),true);
 assert.equal(overlaps(base,{...base,started_at:base.ended_at,ended_at:'2026-12-10T23:00:00.000Z'}),false);
 assert.equal(overlaps(base,{...base,started_at:null,ended_at:null}),true);
});
test('faults record zero hours and require a description',()=>{
 assert.equal(usageHours({...base,kind:'fault',mode:'fault'},at),0);
 assert.throws(()=>usageHours({...base,kind:'fault',mode:'fault',notes:'x'},at));
});
