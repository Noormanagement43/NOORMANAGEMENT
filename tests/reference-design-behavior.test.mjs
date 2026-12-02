import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
function teacher(){
 const panel={hidden:true},calls=[],window={addEventListener(){},NOOR_SECURE_AI:{open:()=>calls.push('ai')},NOOR_DASHBOARD_EXPERIENCE:{clock:()=>({weekday:3})}};
 const document={body:{},getElementById:()=>panel};
 const context=vm.createContext({window,document,MutationObserver:class{observe(){}},console});
 vm.runInContext(read('noor-ui-polish.js'),context);
 vm.runInContext(read('teacher-reference.js').replace('window.NOOR_TEACHER_REFERENCE=','window.testPeriod={statusHTML,periodSlotsHTML,onClick};window.NOOR_TEACHER_REFERENCE='),context);
 return{...window.testPeriod,panel,calls};
}
const period={id:'one',weekday:3,period_number:1,subject_name:'English',class_label:'Class 8 · Section B',start_time:'08:00',end_time:'08:45',topic:'Verb tenses',schedule_status:'Upcoming'};
test('period timeline displays one through eight, uses school default times and never invents lessons',()=>{
 const api=teacher(),html=api.periodSlotsHTML([period],new Map(),[{period_number:2,start_time:'08:50',end_time:'09:35'}]);
 assert.equal((html.match(/class="nt-period /g)||[]).length,8);
 for(let n=1;n<=8;n++)assert.ok(html.includes('Period '+n));
 assert.match(html,/8:50 AM/);assert.match(html,/Not set/);assert.equal((html.match(/Verb tenses/g)||[]).length,1);
});
test('teacher rows show a book and right-side status, with Start period as the sole row action',()=>{
 const api=teacher(),upcoming=api.statusHTML(period,null);
 assert.match(upcoming,/nt-period-status.*Upcoming/);
 assert.match(upcoming,/data-start-period="one">Start period/);
 assert.match(upcoming,/nt-subject-icon[^>]*><svg/);
 assert.doesNotMatch(upcoming,/Edit period|Chapter \/ Topic|data-toggle-period/);
 assert.doesNotMatch(api.statusHTML({...period,weekday:4},null),/data-start-period/);
 const ongoing=api.statusHTML(period,{status:'ongoing'});
 assert.match(ongoing,/nt-period-badge current">Ongoing/);
 assert.doesNotMatch(ongoing,/data-start-period/);
 const complete=api.statusHTML(period,{status:'done'});
 assert.match(complete,/>Complete</);
 assert.doesNotMatch(complete,/data-start-period/);
});
test('untrusted period text cannot inject markup through subject or topic',()=>{
 const html=teacher().statusHTML({...period,subject_name:'<img onerror=bad()>',topic:'<script>bad()</script>'},null);
 assert.doesNotMatch(html,/<img|<script>/);assert.match(html,/&lt;script&gt;/);
});
test('retired role AI actions make no calls while timetable navigation remains available',async()=>{
 const api=teacher();api.onClick({target:{closest:()=>({dataset:{action:'open-ai'},closest:()=>true})}});assert.deepEqual(api.calls,[]);
 const listeners={},calls=[],window={addEventListener(){},NOOR_AI_APP:{profile:{role:'student',status:'active'},user:{id:'me'},schoolId:'school',db:{},openView:view=>calls.push(view)},NOOR_SECURE_AI:{open:()=>calls.push('ai')},NOOR_DASHBOARD_EXPERIENCE:{clock:()=>({weekday:3})}};
 const document={addEventListener:(name,fn)=>listeners[name]=fn};
 vm.runInNewContext(read('student-portal.js'),{window,document,console});
 await listeners.click({target:{closest:()=>({hasAttribute:name=>name==='data-sp-ai'})}});assert.deepEqual(calls,[]);
 calls.length=0;await listeners.click({target:{closest:()=>({dataset:{spNav:'student-schedule'},hasAttribute:name=>name==='data-sp-nav',textContent:'View Timetable'})}});assert.deepEqual(calls,['student-schedule']);
});
