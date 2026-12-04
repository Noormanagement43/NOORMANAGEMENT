import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const source=fs.readFileSync(new URL('../principal-live.js',import.meta.url),'utf8'),window={addEventListener(){}};vm.runInNewContext(source,{window});const {activePeriods}=window.NOOR_PRINCIPAL_LIVE;
const now={weekday:3,time:'10:00'},period=(id,start_time='09:45',end_time='10:45',extra={})=>({id,weekday:3,start_time,end_time,...extra});
test('dashboard only lists current periods; staff retains the complete input schedule',()=>{const all=[period('finished','09:00','09:45'),period('current'),period('future','10:45','11:30'),period('other-day','09:45','10:45',{weekday:4})];assert.deepEqual(Array.from(activePeriods(all,new Map(),now),x=>x.id),['current']);assert.equal(all.length,4);});
test('current periods include start, exclude end, completed lessons and stale ongoing flags',()=>{const all=[period('start','10:00','10:45'),period('end','09:00','10:00'),period('completed','09:45','10:45',{completed:true}),period('run-done'),period('stale-ongoing','08:00','08:45')];const runs=new Map([['run-done',{status:'done'}],['stale-ongoing',{status:'ongoing'}]]);assert.deepEqual(Array.from(activePeriods(all,runs,now),x=>x.id),['start']);});
test('multiple teachers appear when current; breaks, invalid times and after-school periods stay out',()=>{const all=[period('teacher-one'),period('teacher-two'),period('break','09:45','10:45',{block_type:'break'}),period('missing',null,null)];assert.equal(activePeriods(all,new Map(),now).length,2);assert.equal(activePeriods(all,new Map(),{weekday:3,time:'17:12'}).length,0);});
test('dashboard routes complete timetable browsing through Staff',()=>{assert.match(source,/onclick=\(\)=>a\(\)\.openView\('staff-management'\)/);assert.match(fs.readFileSync(new URL('../noor-principal-reference-ui.js',import.meta.url),'utf8'),/No periods are running right now/);assert.match(source,/runningPeriods\.slice/);assert.match(source,/NOOR_PRINCIPAL_REFERENCE\.running/);});
test('principal shows a teacher’s manual start outside the planned slot',()=>{
 const schoolClock={...now,day:'2026-12-02'};
 const started=period('started','08:00','08:45',{teacher_id:'teacher',lesson_date:schoolClock.day,progress_status:'ongoing'});
 const scheduled=period('scheduled','09:45','10:45',{teacher_id:'teacher'});
 assert.deepEqual(Array.from(activePeriods([started,scheduled],new Map(),schoolClock),p=>p.id),['started']);
});
