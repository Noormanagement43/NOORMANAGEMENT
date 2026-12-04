import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const file=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('targeted teacher and student module changes remain parseable',()=>{
 for(const name of ['noor-communications.js','noor-class-visuals.js','noor-teacher-data.js','teacher-reference.js','noor-learning-studio.js','noor-shared-timetable.js','student-portal.js']){
  assert.doesNotThrow(()=>new vm.Script(file(name),{filename:name}),name);
 }
});
test('school notices offer multiple groups and separate In-app/Email delivery, never claim inbox receipt',()=>{
 const s=file('noor-communications.js');
 for(const role of ['student','staff','manager','parent'])assert.match(s,new RegExp("'"+role+"'"));
 assert.match(s,/name="audience"/);
 assert.match(s,/name="channels" value="in_app"/);
 assert.match(s,/name="channels" value="email"/);
 assert.match(s,/noor-communications-api/);
 assert.match(s,/queued for Brevo \(not yet delivered\)/);
 assert.match(s,/Check Brevo email status/);
});
test('teacher attendance keeps one main register without duplicate calendars',()=>{
 const s=file('noor-teacher-data.js');
 assert.doesNotMatch(s,/data-attendance-history/);
 assert.match(s,/input data-date type="date"/);
 assert.match(s,/input type="radio" name="attendance-/);
 assert.doesNotMatch(s,/NOOR_TEACHER_ATTENDANCE_VIEW\.mount\(register\)/);
});
test('weekly planner connects dated plan subject to owned periods and preserves completed classes',()=>{
 const planner=file('noor-learning-studio.js');
 assert.match(planner,/syncPlanPeriods/);
 assert.match(planner,/planned_subject_name/);
 assert.match(planner,/if\(previous\.data\?\.completed\)\{completed\+\+;continue;\}/);
 assert.match(planner,/institution_period_slots/);
 const timetable=file('noor-shared-timetable.js');
 assert.match(timetable,/planned_subject_name/);
});
test('class section labels no longer load fruit photographs',()=>{
 const s=file('noor-class-visuals.js');
 assert.doesNotMatch(s,/sections\/mango\.jpg|sections\/apple\.jpg|<img class="noor-section-photo"/);
});
test('student schedule is one direct daily period list and retired notes are absent',()=>{
 const s=file('student-portal.js');
 const start=s.indexOf('function schedule(){'),end=s.indexOf('function studentNotices()',start);
 assert.ok(start>=0&&end>start);
 assert.doesNotMatch(s.slice(start,end),/days\.map|Repeating period schedule/);
 assert.doesNotMatch(s,/Teacher-Published Notes|spLearningSubject/);
 assert.match(s,/const profile=studentIdCard\(me,school\)/);
});
