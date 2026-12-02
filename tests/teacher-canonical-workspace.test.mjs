import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const awaitProfileValidator=await fs.readFile(new URL('../noor-profile-editor.js',import.meta.url),'utf8');
const source=await fs.readFile(new URL('../noor-teacher-data.js',import.meta.url),'utf8');
function setup({mismatch=false}={}){
 const writes=[],user={id:mismatch?'other':'own',email:'teacher@example.invalid',user_metadata:{noor_contact:{phone:'9876543210',joined_on:'2026-01-02',qualification:'B.Ed'}}};
 const membership={id:'teacher-member',user_id:'own',institution_id:'school',role:'teacher',status:'active',joined_at:'2026-01-02T00:00:00Z'};
 const groups=[{id:'class',name:'Class 4',group_type:'class',is_active:true},{id:'section',name:'Section B',group_type:'section',parent_group_id:'class',is_active:true}];
 const tables={academic_group_memberships:[{group_id:'section',group_role:'teacher'}],noor_staff_checkins:{status:'present',marked_at:'2026-11-06T00:00:00Z'},noor_calendar_events:[]};
 const app={user:{id:'own'},schoolId:'school',school:{timezone:'Asia/Kolkata'},profile:{role:'teacher',full_name:'Teacher'},db:null};
 const db={auth:{getUser:async()=>({data:{user}}),updateUser:async value=>{writes.push(value);Object.assign(user.user_metadata,value.data);return{data:{user}};}},from(table){if(!(table in tables)&&table!=='profiles')throw Error('Legacy table used: '+table);let patch;const q={select(){return q;},eq(){return q;},order(){return q;},gte(){return q;},limit(){return q;},range(){return q;},update(v){writes.push({table,...v});patch=v;return q;},single:async()=>({data:patch}),maybeSingle:async()=>({data:tables[table]}),then(resolve){resolve({data:tables[table]});}};return q;},rpc:async(name,args)=>{writes.push({name,args});return{data:{status:'present'}};}};
 app.db=db;
 const w={NOOR_AI_APP:app,NOOR_ACCOUNT_CONTEXT:{enabled:()=>true},NOOR_SCHOOL_STRUCTURE:{fetchGroups:async()=>groups},NOOR_SHARED_TIMETABLE:{schoolDay:()=> '2026-11-06',context:async()=>({db,userId:'own',membership,school:{id:'school',timezone:'Asia/Kolkata'}}),load:async()=>({data:[{id:'one',teacher_membership_id:'teacher-member',completed:true},{id:'two',teacher_membership_id:'teacher-member'},{id:'other',teacher_membership_id:'other-member'}]})},dispatchEvent(){}};
 vm.runInNewContext(awaitProfileValidator,{window:w});
 vm.runInNewContext(source,{window:w,Intl,Date,document:{getElementById:()=>null},CustomEvent:class{},console});return{api:w.NOOR_TEACHER_DATA,app,writes,user};
}
test('canonical teacher data uses signup group, only own periods and actual staff attendance',async()=>{const x=setup(),r=await x.api.load();assert.equal(r.assignment.data[0].class_label,'Class 4 · Section B');assert.equal(x.app.profile.class_id,'class');assert.equal(x.app.profile.section_id,'section');assert.equal(r.periods.data.length,2);assert.equal(r.runs.data.length,1);assert.equal(r.checkin.data.status,'present');assert.equal(r.extra.data.joined_on,'2026-01-02');});
test('teacher saves dates and qualification to own contact data without legacy profile columns or role grants',async()=>{const x=setup();await x.api.saveProfile({full_name:'New Name',mobile_number:'9876543210',joined_on:'2026-02-03',date_of_birth:'1998-04-05',qualification:'M.Ed',address:'Hyderabad'});assert.equal(x.writes[0].table,'profiles');assert.deepEqual(Object.keys(x.writes[0]),['table','full_name']);assert.equal(x.user.user_metadata.noor_contact.joined_on,'2026-02-03');assert.equal(x.user.user_metadata.noor_contact.date_of_birth,'1998-04-05');assert.equal(x.app.profile.full_name,'New Name');});
test('invalid dates and switched identity are rejected before profile writes',async()=>{for(const values of[{joined_on:'2026-02-30'},{date_of_birth:'2030-01-01'}]){const x=setup();await assert.rejects(()=>x.api.saveProfile({full_name:'Teacher',...values}),/valid/);assert.equal(x.writes.length,0);}const x=setup({mismatch:true});await assert.rejects(()=>x.api.saveProfile({full_name:'Teacher'}),/account changed/);assert.equal(x.writes.length,0);});
test('check-in uses membership-derived backend RPC, never a caller-supplied user or status',async()=>{const x=setup();await x.api.checkIn();assert.equal(x.writes[0].name,'noor_teacher_check_in');assert.deepEqual(Object.keys(x.writes[0].args),['p_institution']);});
test('dashboard combines notes and assignments and removes duplicate shortcuts',async()=>{const code=await fs.readFile(new URL('../teacher-reference.js',import.meta.url),'utf8');const quick=code.slice(code.indexOf('<div class="nt-3d-quick-grid'),code.indexOf("'<section class=\"nt-card\"><div class=\"nt-card-head\"><div><span class=\"nt-icon\">✦</span><h2>Notices"));assert.equal((quick.match(/nt-3d-quick-btn/g)||[]).length,3);assert(!quick.includes('Take Attendance'));for(const label of['Assignments &amp; Smart Notes','Weekly Planner','Today Notes'])assert(quick.includes(label));assert(!code.includes("det('Employee ID:"));assert(!code.includes("dash.append(toolkit)"));assert(!code.includes('Daily School Report'));assert(!code.includes('id="ntPeriodDay"'));});

test('attendance table shows portraits and roll numbers with four direct choices per student',()=>{const x=setup(),html=x.api.attendanceTable([{membership_id:'s1',name:'Ayesha Khan',roll_number:'801',photo:'https://example.invalid/photo.jpg'},{membership_id:'s2',name:'Arjun Mehta',roll_number:'802'}],[{student_membership_id:'s1',attendance_status:'late'}]);assert.match(html,/<table class="ta-register"/);assert.equal((html.match(/type="radio"/g)||[]).length,8);assert.equal((html.match(/name="attendance-s1"/g)||[]).length,4);assert.equal((html.match(/ checked/g)||[]).length,1);assert.match(html,/value="late"[^>]*checked/);assert.match(html,/801/);assert.match(html,/<img src="https:\/\/example.invalid\/photo.jpg"/);assert.doesNotMatch(html,/<select/);});
test('attendance blocks incomplete marks and submits only roster identities',()=>{const x=setup(),students=[{membership_id:'s1'},{membership_id:'s2'}],form={querySelectorAll:()=>[{dataset:{student:'s1'},value:'present'}]};assert.throws(()=>x.api.attendanceRecords(form,students),/every student/);form.querySelectorAll=()=>[{dataset:{student:'s1'},value:'absent'},{dataset:{student:'s2'},value:'late'},{dataset:{student:'outside'},value:'present'}];const records=x.api.attendanceRecords(form,students);assert.deepEqual(JSON.parse(JSON.stringify(records)),[{student_membership_id:'s1',status:'absent'},{student_membership_id:'s2',status:'late'}]);});
test('attendance names and image URLs cannot insert markup or executable photo URLs',()=>{const html=setup().api.attendanceTable([{membership_id:'s1',name:'<script>alert(1)</script>',roll_number:'<b>1</b>',photo:'javascript:alert(1)'}]);assert.doesNotMatch(html,/<script>|javascript:|<b>1<\/b>/);assert.match(html,/&lt;script&gt;/);});
test('period badges only show finished periods as complete if teaching started or completion was saved',async()=>{const window={addEventListener(){}},document={body:{}};vm.runInNewContext(await fs.readFile(new URL('../teacher-reference.js',import.meta.url),'utf8'),{window,document,MutationObserver:class{observe(){}}});const badge=window.NOOR_TEACHER_REFERENCE.periodBadge;assert.equal(badge({schedule_status:'Finished'},null).label,'Pending');assert.equal(badge({schedule_status:'Finished',progress_status:'ongoing'},null).label,'Complete');assert.equal(badge({schedule_status:'Finished',completed:true},null).label,'Complete');assert.equal(badge({schedule_status:'Scheduled now'},null).label,'Live');assert.equal(badge({schedule_status:'Upcoming'},null).label,'Pending');});

test('teacher rows keep distinct states when the next period starts',async()=>{
 const window={addEventListener(){}},document={addEventListener(){},body:{}};
 const ctx={window,document,Intl,Date,setInterval(){},MutationObserver:class{observe(){}}};
 for(const file of ['noor-dashboard-experience.js','teacher-reference.js']){
  vm.runInNewContext(await fs.readFile(new URL('../'+file,import.meta.url),'utf8'),ctx);
 }
 const {periodBadge}=window.NOOR_TEACHER_REFERENCE;
 const at=new Date('2026-12-02T04:15:00Z');
 const first={id:'first',weekday:3,start_time:'09:00',end_time:'09:45'};
 const second={...first,id:'second',start_time:'09:45',end_time:'10:30'};
 const third={...first,id:'third',start_time:'10:30',end_time:'11:15'};
 assert.equal(periodBadge(first,{status:'ongoing'},at).label,'Complete');
 assert.equal(periodBadge(first,null,at).label,'Pending');
 assert.equal(periodBadge(second,null,at).label,'Live');
 assert.equal(periodBadge(third,null,at).label,'Pending');
});

test('teacher location persists and email changes stay pending confirmation',async()=>{
 const x=setup();const result=await x.api.saveProfile({full_name:'Teacher',email:'new@example.invalid',mobile_number:'9876543210',city_or_area:'Sangareddy',date_of_birth:'1998-04-05'});
 assert.equal(x.user.user_metadata.noor_contact.location,'Sangareddy');assert.equal(x.app.profile.city_or_area,'Sangareddy');assert.equal(x.writes.at(-1).email,'new@example.invalid');assert.match(result,/Confirm/);assert.notEqual(x.app.profile.email,'new@example.invalid');
});
test('invalid teacher email is rejected before any write',async()=>{
 const x=setup();await assert.rejects(()=>x.api.saveProfile({full_name:'Teacher',email:'invalid'}),/valid email/);assert.equal(x.writes.length,0);
});
