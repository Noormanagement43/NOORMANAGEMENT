import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
function visual(){
 const window={NOOR_UI_POLISH:{icon:()=>''}};
 runInNewContext(read('noor-principal-reference-ui.js'),{window,Intl,Date});
 return window.NOOR_PRINCIPAL_REFERENCE;
}
const periods=[
 {id:'period1',teacher_id:'teacher1',class_id:'class6',section_id:'sectionA',class_label:'Class 6 · A',subject_name:'Mathematics',period_number:1,start_time:'10:15:00',end_time:'11:15:00'},
 {id:'period2',teacher_id:'teacher2',class_id:'class7',section_id:'sectionB',class_label:'Class 7 · B',subject_name:'Science',period_number:3,start_time:'10:15:00',end_time:'11:15:00'}
];
const teachers=[{id:'teacher1',full_name:'Teacher Alpha'},{id:'teacher2',full_name:'Teacher Beta'}];
const classes=[{id:'class6',name:'Class 6'},{id:'class7',name:'Class 7'}];
const sections=[{id:'sectionA',name:'A',class_id:'class6'},{id:'sectionB',name:'B',class_id:'class7'}];
test('approved Running now card renders real teachers, large portraits, sections, subjects, periods and times',()=>{
 const actual=visual().running(periods,teachers,classes,sections,new Map(),{
  teacher1:'https://abc.supabase.co/storage/v1/object/sign/noor-profile-photos/a.jpg?token=secure'
 });
 assert.match(actual,/Teacher Alpha/);
 assert.match(actual,/Teacher Beta/);
 assert.match(actual,/Mathematics/);
 assert.match(actual,/Science/);
 assert.match(actual,/Class 6 A/);
 assert.match(actual,/Class 7 B/);
 assert.match(actual,/Period 1/);
 assert.match(actual,/Period 3/);
 assert.match(actual,/10:15 AM – 11:15 AM/);
 assert.match(actual,/class="pd-running-photo"/);
 assert.match(actual,/src="https:\/\/abc\.supabase\.co\/storage\/v1\/object\/sign\//);
 assert.match(actual,/data-view-teacher="teacher1"/);
 assert.match(actual,/data-pd-period="period1"/);
 assert.match(actual,/Scheduled now/);
 assert.doesNotMatch(actual,/Priya Sharma|Neha Reddy|Rahul Mehta/);
});
test('teacher photo must be a signed storage URL, otherwise show escaped initials without fake images',()=>{
 const value=visual().running([{...periods[0],subject_name:'<svg onload=alert(1)>'}],teachers,classes,sections,new Map(),{
  teacher1:'javascript:alert(1)'
 });
 assert.doesNotMatch(value,/<svg onload|javascript:alert|<img /);
 assert.match(value,/&lt;svg onload=alert\(1\)&gt;/);
 assert.match(value,/pd-running-initials/);
 assert.equal(visual().running([],teachers,classes,sections,new Map()),'<p class="pd-empty pd-running-empty">No periods are running right now. Only current school-time periods appear here.</p>');
});
test('ongoing status is shown only when the saved period run says ongoing',()=>{
 const html=visual().running(periods,teachers,classes,sections,new Map([['period1',{status:'ongoing'}]]));
 assert.match(html,/In progress/);
 assert.match(html,/Scheduled now/);
});
test('secondary attendance uses true A/B labels, actual submitted records and theme variables',()=>{
 const html=visual().secondary(
  classes,sections,
  [{id:'student1',class_id:'class6',section_id:'sectionA'},{id:'student2',class_id:'class7',section_id:'sectionB'}],
  [{id:'session1',attendance_date:'2026-11-18',status:'submitted'}],
  [{session_id:'session1',student_id:'student1',status:'present'}],
  '2026-11-18'
 );
 assert.match(html,/>A<\/text>/);
 assert.match(html,/>B<\/text>/);
 assert.match(html,/>Class 6<\/text>/);assert.match(html,/>Class 7<\/text>/);
 assert.match(html,/Present: 1 \/ 2/);
 assert.match(html,/Attendance: 50%/);
 assert.match(html,/1 marked · 1 unmarked/);
 assert.match(html,/var\(--pd-ref-accent/);
 assert.match(html,/var\(--pd-ref-gold/);
 assert.doesNotMatch(html,/234 \/ 250|93\.6%/);
});
test('principal focus uses actual live data, all colours follow selected NOOR theme and mobile stacks cards',()=>{
 const source=read('principal-live.js'),css=read('noor-principal-focus.css'),index=read('index.html');
 assert.match(source,/NOOR_PRINCIPAL_REFERENCE\.secondary/);
 assert.match(source,/NOOR_PRINCIPAL_REFERENCE\.running/);
 assert.match(source,/NOOR_AVATAR_SAFE\?\.signedUrl/);
 assert.match(source,/runningPeriods\.slice\(0,6\)/);
 assert.match(source,/periodPortraits\(displayed,teachers,db,canonical,sid,uid\)/);
 assert.match(source,/pd-running-live/);
 assert.match(source,/id="pd-trend"/);
 assert.match(source,/id="pd-periods"/);
 assert.match(css,/grid-template-columns:minmax\(0,1\.55fr\) minmax\(335px,\.95fr\)/);
 assert.match(css,/@media\(max-width:1080px\)/);
 assert.match(css,/var\(--action-fill/);
 assert.match(css,/var\(--pd-ref-soft/);
 assert.match(index,/noor-principal-focus\.css/);
});

test('secondary attendance includes all configured classes 6–10 and scales for full sections',()=>{
 const classes=Array.from({length:5},(_,i)=>({id:'c'+i,name:'Class '+(i+6)}));
 const sections=classes.flatMap(c=>['a','b'].map(letter=>({id:c.id+letter,class_id:c.id,name:'Section '+letter})));
 const students=Array.from({length:29},(_,i)=>({id:'s'+i,class_id:'c0',section_id:'c0a'}));
 const sessions=[{id:'submitted',attendance_date:'2026-12-02',status:'submitted'}];
 const records=students.map(s=>({session_id:'submitted',student_id:s.id,status:'present'}));
 const html=visual().secondary(classes,sections,students,sessions,records,'2026-12-02');
 for(const c of classes)assert.ok(html.includes('>'+c.name+'</text>'));
 assert.equal((html.match(/>A<\/text>/g)||[]).length,5);
 assert.equal((html.match(/>B<\/text>/g)||[]).length,5);
 assert.match(html,/height="110\.2"/);
 assert.match(html,/Present: 29 \/ 29/);
});

test('principal refresh accepts an unset secondary class preference and renders one school logo',async()=>{
 const nodes=new Map();
 const root={classList:{contains:()=>true},querySelector(selector){
  if(!nodes.has(selector))nodes.set(selector,{dataset:{},setAttribute(){}});
  return nodes.get(selector);
 },querySelectorAll:()=>[]};
 const window={
  addEventListener(){},
  NOOR_AI_APP:{
   user:{id:'u'},schoolId:'s',
   profile:{role:'principal',status:'active',school_id:'s'},
   school:{verification_status:'verified',account_status:'active',is_active:true,logo_url:'https://example.test/logo.png'},
   db:{from:()=>({select(){return this;},eq(){return this;},order(){return this;},limit:async()=>({data:[]})})}
  },
  NOOR_PRINCIPAL_DATA:{current:()=>true,load:async()=>{
   const keys=['students','teachers','staff','periods','runs','sessions','classes','sections','records','events','notices','tasks','lessons'];
   return {...Object.fromEntries(keys.map(key=>[key,{data:[],error:null}])),secondaryClassIds:null};
  }},
  NOOR_PRINCIPAL_REFERENCE:visual(),
  NOOR_DASHBOARD_EXPERIENCE:{brand:()=>'<img src="https://example.test/logo.png">',dateLine:()=>''}
 };
 runInNewContext(read('principal-live.js'),{window,document:{getElementById:()=>root},Intl,Date,console:{error(){}}});
 await window.NOOR_PRINCIPAL_LIVE.refresh();
 assert.match(nodes.get('#pd-status').textContent,/^Last updated:/);
 assert.equal(nodes.get('#pd-errors').innerHTML,'');
 assert.equal((nodes.get('#pd-profile').innerHTML.match(/logo\.png/g)||[]).length,1);
});

test('secondary chart shows grades 6–10 with a saved Class 6 filter and missing groups',()=>{
 const html=visual().secondary(
  [...classes,{id:'class8',name:'Class 8'}],
  [sections[0],{id:'b',name:'Section B',class_id:'class8'}],
  [],[],[],'2026-12-02',['class6']
 );
 for(let grade=6;grade<=10;grade++)assert.ok(html.includes('>Class '+grade+'</text>'));
 assert.match(html,/>B<\/text>/);
 assert.match(html,/No sections configured/);
 assert.match(html,/pd-secondary-compact/);
 assert.match(html,/Attendance not submitted today/);
});
