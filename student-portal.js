/* NOOR Student Learning Centre — real, RLS-controlled school data only. */
(()=>{'use strict';
const app=()=>window.NOOR_AI_APP||{},db=()=>app().db,p=()=>app().profile,u=()=>app().user,sid=()=>app().schoolId,root=()=>document.getElementById('view-overview');
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const N=v=>Number.isFinite(Number(v))?Number(v):0;
const money=v=>v==null?'—':N(v).toLocaleString('en-IN',{maximumFractionDigits:1});
const date=v=>v?new Date(v).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'—';
const isoDay=d=>{const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');return y+'-'+m+'-'+day};
const dayTime=v=>v?new Date(v).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}):'—';
const empty=v=>'<div class="sp-empty">'+E(v)+'</div>';
const badge=v=>'<span class="sp-chip">'+E(v)+'</span>';
const btn=(title,target)=>'<button type="button" class="sp-action secondary" data-sp-nav="'+E(target)+'">'+E(title)+' →</button>';
const box=(title,description,content,action='')=>'<section class="sp-card"><div class="sp-card-head"><div><h2>'+E(title)+'</h2><p class="sp-muted">'+E(description||'')+'</p></div>'+action+'</div>'+content+'</section>';
const item=(title,small,extra='')=>'<div class="sp-item sp-row sp-between"><div><div class="sp-item-title">'+E(title)+'</div><div class="sp-muted">'+E(small)+'</div></div>'+extra+'</div>';
const status=(el,msg,err=false)=>{const x=document.querySelector(el);if(x){x.className='sp-status'+(err?' error':'');x.textContent=msg;x.hidden=false;}};
let periodClockDay='',data={},errors=[],calMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),mode='month',dateFocus=isoDay(new Date()),period='90',focusSubject='all',noteQuery='',noteTab='notes',loading=false,activeStudent='',channel=null;
const mine=()=>p()?.role==='student'&&sid()&&u()&&db();
function view(id){let v=document.getElementById('view-'+id);if(!v){v=document.createElement('section');v.className='view';v.id='view-'+id;document.querySelector('#workspace .content')?.append(v)}return v}
function renderShell(id,title,subtitle,content){view(id).innerHTML='<div class="sp-root"><header class="sp-head"><div><span class="sp-kicker">'+E(app().school?.name||'My school')+' · MY LEARNING CENTRE</span><h1>'+E(title)+'</h1><p class="sp-muted">'+E(subtitle||'')+'</p></div><button type="button" class="sp-action secondary" data-sp-refresh>↻ Refresh</button></header>'+content+'</div>'}
function attendanceSchoolDay(value){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:app().school?.timezone||'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));
 const get=type=>parts.find(x=>x.type===type)?.value;return get('year')+'-'+get('month')+'-'+get('day');
}
function todayAttendance(rows,today,unavailable=false){
 if(unavailable)return 'Unavailable';
 const marks=rows.filter(x=>x.day===today).map(x=>x.status);
 if(!marks.length)return 'Not marked';
 const labels={present:'Present',absent:'Absent',late:'Late',leave:'On leave',excused:'On leave'};
 const values=[...new Set(marks.map(x=>labels[x]||'Unavailable'))];
 return values.length===1?values[0]:'Mixed attendance';
}
async function saveCanonicalForm(f,v){
 const uid=u().id,school=sid(),member=p().membership_id;const same=()=>{if(u()?.id!==uid||sid()!==school||p()?.membership_id!==member)throw Error('Account changed. Refresh your profile.');};await window.NOOR_AVATAR_SAFE.ownUser(db(),uid);
 if(f.id==='spProfileForm'){
 same();const roll=v('roll_number');if(roll.length>30)throw Error('Roll number must be within 30 characters.');
 const name=v('full_name');if(!name||name.length>160)throw Error('Enter your full name.');
 const auth=await db().auth.getUser();if(auth.error||auth.data.user.id!==uid)throw Error('Account changed.');
 window.NOOR_PROFILE_EDITOR.validate({full_name:name,email:v('email'),mobile_number:v('phone'),city_or_area:v('city'),date_of_birth:v('date_of_birth')});
 if(v('parentphone')&&!/^\+?[0-9 ()-]{7,30}$/.test(v('parentphone')))throw Error('Enter a valid parent phone number.');
 await window.NOOR_PROFILE_GROUPS?.save(Object.fromEntries(new FormData(f)));
 const updated=await db().from('profiles').update({full_name:name}).eq('id',uid).select('id,full_name').single();if(updated.error)throw updated.error;
 same();const rr=await db().from('noor_student_display_preferences').upsert({institution_id:school,membership_id:member,roll_number:roll||null},{onConflict:'membership_id'}).select('roll_number').single();if(rr.error)throw rr.error;same();
 if(f.elements.admission_number){
 const details=Object.fromEntries(['admission_number','father_name','mother_name'].map(key=>[key,v(key)||null]));
 const saved=await db().from('noor_student_report_details').upsert({institution_id:school,student_membership_id:member,...details},{onConflict:'institution_id,student_membership_id'});if(saved.error)throw saved.error;same();
 }
 const contact={...auth.data.user.user_metadata?.noor_contact,phone:v('phone'),location:v('city'),date_of_birth:v('date_of_birth'),parent_name:v('parent'),parent_phone:v('parentphone'),address:v('address')};
 const r=await db().auth.updateUser({data:{noor_contact:contact}});if(r.error)throw r.error;
 if(u().id!==uid||sid()!==school)throw Error('Account changed. Refresh your profile.');
 const photo=f.elements.photo?.files?.[0];if(photo){const result=await window.NOOR_AVATAR_SAFE.uploadOwn({client:db(),userId:uid,profile:p(),schoolId:school,file:photo,backend:'v2'});p().avatar_reference=result.stored_reference;p().avatar_url=result.avatar_url;}
 if(u().id!==uid||sid()!==school)throw Error('Account changed. Refresh your profile.');
 Object.assign(p(),{roll_number:roll,full_name:name,mobile_number:contact.phone,city_or_area:contact.location,date_of_birth:contact.date_of_birth,parent_name:contact.parent_name,parent_phone:contact.parent_phone,residential_address:contact.address});
 for(const id of ['topName','sideUserName']){const el=document.getElementById(id);if(el)el.textContent=name;}
 const avatar=document.getElementById('topAvatar');if(avatar&&p().avatar_url)avatar.innerHTML='<img alt="My profile" src="'+E(p().avatar_url)+'">';
 if(v('email').toLowerCase()!==auth.data.user.email.toLowerCase()){const changed=await db().auth.updateUser({email:v('email')});if(changed.error)throw Error('Profile saved; email change failed: '+changed.error.message);return 'Profile saved. Confirm the email change using the links in your inboxes.';}
 return 'Student profile saved.';
 }
 if(f.hasAttribute('data-sp-submit')){const a=data.assignments.find(x=>x.id===f.dataset.spSubmit);if(!a)throw Error('Assignment no longer available.');if(f.elements.attachment?.files?.length)throw Error('Submit your written answer here. Attachment upload is not available yet.');if(!v('answer'))throw Error('Write your answer first.');const r=await db().from('noor_assignment_submissions').upsert({institution_id:school,student_membership_id:p().membership_id,learning_item_id:a.id,answer:v('answer'),submitted_at:new Date().toISOString()},{onConflict:'learning_item_id,student_membership_id'}).select('id').single();if(r.error)throw r.error;return 'Assignment submitted.';}
 if(f.id==='spQuestionForm'){const group=p().section_id||p().class_id;if(!group)throw Error('Your class has not been linked yet.');const r=await db().from('noor_class_questions').insert({institution_id:school,academic_group_id:group,student_membership_id:p().membership_id,question:v('question')}).select('id').single();if(r.error)throw r.error;return 'Question sent to your class teacher.';}
 const plan=f.id==='spGoalForm';if(!v(plan?'goal':'title'))throw Error('Enter a title.');if(!plan&&v('url')&&!/^https:\/\//i.test(v('url')))throw Error('Evidence link must use HTTPS.');
 const r=await db().from('noor_student_personal_items').insert({institution_id:school,student_id:uid,kind:plan?'plan':'achievement',title:v(plan?'goal':'title'),planned_for:plan?v('date'):null,description:plan?'':v('description'),evidence_url:plan?null:v('url')||null}).select('id').single();if(r.error)throw r.error;return plan?'Study goal saved.':'Achievement saved.';
}
function ownClassPeriods(rows,me,school){
 if(!school||!me?.class_id)return [];
 return (rows||[]).filter(row=>{
  if(row.institution_id||row.academic_group_id)return row.institution_id===school&&!!row.academic_group_id&&(row.academic_group_id===me.class_id||!!me.section_id&&row.academic_group_id===me.section_id);
  return row.school_id===school&&row.class_id===me.class_id&&(!row.section_id||!!me.section_id&&row.section_id===me.section_id);
 });
}
function studentPeriodState(row){
 if(window.NOOR_DASHBOARD_EXPERIENCE?.teacherPeriodState){const label=window.NOOR_DASHBOARD_EXPERIENCE.teacherPeriodState(row,new Map(),app().school?.timezone);return{label:label==='Live'?'LIVE':label==='Pending'?'Upcoming':label,tone:label==='Complete'?'np-finished':label==='Live'?'np-ongoing':''};}
 if(row.completed||row.progress_status==='completed')return{label:'Completed',tone:'np-finished'};
 if(row.progress_status==='ongoing')return{label:'In Progress',tone:'np-ongoing'};
 if(row.schedule_status==='Scheduled now')return{label:'Scheduled now',tone:'np-scheduled'};
 if(row.schedule_status==='Finished')return{label:'Awaiting update',tone:'np-waiting'};
 return{label:'Upcoming',tone:''};
}
function studentDayPeriods(rows,me,school,weekday){
 return ownClassPeriods(rows,me,school).filter(row=>Number(row.weekday)===Number(weekday)).sort((a,b)=>Number(a.period_number)-Number(b.period_number)||String(a.start_time).localeCompare(String(b.start_time))||String(a.id).localeCompare(String(b.id)));
}
function studentPeriodCards(rows,linked=true){
 if(!rows.length)return empty('No teacher periods saved for your class and section today.');
 return '<div class="sp-ref-schedule">'+rows.map((x,i)=>{
  const status=studentPeriodState(x),teacher=x.teacher_name||'Teacher',initials=teacher.trim().split(/\s+/).slice(0,2).map(n=>n[0]||'').join('');
  const tag=linked?'button':'article',attrs=linked?' type="button" data-sp-nav="student-schedule"':'';
  return '<'+tag+attrs+' class="sp-ref-period '+status.tone+'"><span class="sp-ref-period-time"><small>Period '+E(x.period_number||i+1)+'</small><b>'+E((x.start_time||'').slice(0,5))+' – '+E((x.end_time||'').slice(0,5))+'</b></span><span class="sp-ref-period-icon p'+i%5+'" aria-hidden="true">'+(window.NOOR_UI_POLISH?.subjectGlyph(x.subject_name)||'▤')+'</span><span class="sp-ref-period-name"><strong>'+E(x.subject_name||'Class subject')+'</strong><small>'+E([x.lesson,x.topic].filter(Boolean).join(' · ')||'Lesson / topic not added yet')+'</small><span class="sp-ref-class-label">'+E(classText()+' · '+sectionText())+'</span><span class="sp-ref-teacher-name"><span class="sp-ref-teacher-initials" aria-hidden="true">'+E(initials)+'</span>'+E(teacher)+'</span></span><span class="sp-ref-period-badge '+status.tone+'">'+status.label+'</span></'+tag+'>';
 }).join('')+'</div>';
}
async function studentPeriods(school){
 const result=await window.NOOR_SHARED_TIMETABLE.load();if(result.error||!result.data?.length)return result;
 const names=await db().rpc('noor_period_teacher_names',{p_institution:school});if(names.error)return {...result,data:ownClassPeriods(result.data,p(),school)};
 return {...result,data:ownClassPeriods(result.data,p(),school).map(x=>({...x,teacher_name:(names.data||[]).find(p=>p.period_id===x.id)?.teacher_name||'Teacher'}))};
}
async function canonicalJobs(school,me){
 const ok=data=>({data:data||[],error:null}),map=async(q,fn)=>{const r=await q;return r.error?r:ok(fn(r.data||[]));};
 const identity=await window.NOOR_ACCOUNT_CONTEXT.profile(db(),u().id);if(identity.error)throw identity.error;Object.assign(me,identity.data);if(me.avatar_url?.startsWith('noor-profile-photos/')){me.avatar_reference=me.avatar_url;me.avatar_url=await window.NOOR_AVATAR_SAFE.signedUrl({client:db(),storedReference:me.avatar_reference,userId:me.id})||'';}
 const groups=await window.NOOR_SCHOOL_STRUCTURE.fetchGroups(db(),school),auth=await db().auth.getUser();if(auth.error)throw auth.error;
 const metadata=auth.data.user.user_metadata||{},contact=metadata.noor_contact||{};Object.assign(me,{parent_name:contact.parent_name??metadata.parent_name??'',parent_phone:contact.parent_phone??metadata.mobile_number??'',residential_address:contact.address||''});
 const prefs=await db().from('noor_student_display_preferences').select('roll_number').eq('institution_id',school).eq('membership_id',me.membership_id).maybeSingle();if(prefs.error)throw prefs.error;me.roll_number=prefs.data?.roll_number??metadata.roll_number??'';
 const details=await db().from('noor_student_report_details').select('admission_number,father_name,mother_name').eq('institution_id',school).eq('student_membership_id',me.membership_id).maybeSingle();
 for(const key of ['admission_number','father_name','mother_name'])me[key]=details.data?.[key]||'';
 me.reportDetailsError=details.error?.message||'';
 const session=await db().rpc('noor_class_update_status',{p_institution:school});if(session.error)throw session.error;const startYear=session.data.start_year,sessionStart=startYear+'-06-01',sessionEnd=(startYear+1)+'-06-01';
 const learning=db().from('noor_learning_items').select('*').eq('institution_id',school).eq('status','published').in('academic_group_id',[me.class_id,me.section_id].filter(Boolean)).order('created_at',{ascending:false}).limit(250);
 const lr=await learning;if(lr.error)throw lr.error;
 const items=(lr.data||[]).filter(x=>[me.class_id,me.section_id].includes(x.academic_group_id)),subjects=[...new Set(items.map(x=>x.subject_name).filter(Boolean))].map(name=>({id:name,name}));
 const results=await db().from('noor_assessment_results').select('*').eq('institution_id',school).eq('student_membership_id',me.membership_id).gte('assessed_on',sessionStart).lt('assessed_on',sessionEnd).order('assessed_on').limit(400);if(results.error)throw results.error;for(const x of results.data||[])if(!subjects.some(s=>s.name===x.subject_name))subjects.push({id:x.subject_name,name:x.subject_name});
 const eventQuery=()=>db().from('noor_calendar_events').select('*').eq('institution_id',school).order('starts_at').limit(500);
 const personal=()=>db().from('noor_student_personal_items').select('*').eq('institution_id',school).eq('student_id',me.id).order('created_at').limit(250);
 return {
 classes:ok(groups.filter(x=>x.group_type==='class')),sections:ok(groups.filter(x=>x.group_type==='section'&&x.parent_group_id===me.class_id)),
 periods:studentPeriods(school),subjects:ok(subjects),
 notes:ok(items.filter(x=>x.kind!=='assignment').map(x=>({...x,content:x.body,subject_id:x.subject_name,updated_at:x.updated_at||x.created_at}))),
 assignments:ok(items.filter(x=>x.kind==='assignment').map(x=>({...x,instructions:x.body,subject_id:x.subject_name,assignment_type:'Class assignment'}))),
 submissions:map(db().from('noor_assignment_submissions').select('*').eq('institution_id',school).eq('student_membership_id',me.membership_id),rows=>rows.map(x=>({...x,assignment_id:x.learning_item_id,answer_text:x.answer,status:'submitted'}))),
 assessments:ok((results.data||[]).map(x=>({id:x.id,title:x.assessment_title,assessment_date:x.assessed_on,source_quiz_attempt_id:x.source_quiz_attempt_id,max_marks:x.max_marks,subject_id:x.subject_name,status:'marked',assessment_type:x.assessment_kind||'test'}))),
 results:ok((results.data||[]).map(x=>({id:x.id,assessment_id:x.id,marks_obtained:x.marks,teacher_feedback:x.feedback}))),
 attendance:db().from('attendance_records').select('id,session_id,status:attendance_status,marked_at,class_sessions!inner(starts_at)').eq('institution_id',school).eq('student_membership_id',me.membership_id).gte('class_sessions.starts_at',sessionStart+'T00:00:00+05:30').lt('class_sessions.starts_at',sessionEnd+'T00:00:00+05:30').order('marked_at',{ascending:false}).limit(420),
 events:map(eventQuery(),rows=>rows.filter(x=>x.kind!=='notice').map(x=>({...x,event_type:x.kind}))),
 notices:map(eventQuery(),rows=>rows.filter(x=>['notice','meeting'].includes(x.kind)).map(x=>({...x,body:x.description}))),
 homework:window.NOOR_CLASSROOM_CONNECT.signedHomework(items).then(ok),notifications:ok([]),questions:db().from('noor_class_questions').select('id,question,reply,replied_at,created_at').eq('institution_id',school).eq('student_membership_id',me.membership_id).order('created_at',{ascending:false}).limit(80),
 plans:map(personal(),rows=>rows.filter(x=>x.kind==='plan')),portfolio:map(personal(),rows=>rows.filter(x=>x.kind==='achievement'))
 };
}
async function readAll(){
 if(!mine())return;window.NOOR_SHARED_TIMETABLE?.subscribe();const school=sid(),me=p(),id=u().id;const canonical=!!window.NOOR_ACCOUNT_CONTEXT?.enabled();
 const jobs=canonical?await canonicalJobs(school,me):{
  classes:db().from('classes').select('id,name').eq('school_id',school).eq('is_active',true),
  sections:db().from('sections').select('id,name,class_id').eq('class_id',me.class_id||'00000000-0000-0000-0000-000000000000'),
  periods:window.NOOR_SHARED_TIMETABLE?.current()?window.NOOR_SHARED_TIMETABLE.load():db().from('noor_teacher_periods').select('id,school_id,class_id,weekday,period_number,start_time,end_time,subject_name,class_label,block_type,section_id,approval_status').eq('school_id',school).eq('class_id',me.class_id||'00000000-0000-0000-0000-000000000000').eq('approval_status','approved').order('weekday').order('start_time'),
  subjects:db().from('subjects').select('id,name,class_id').eq('school_id',school),
  notes:db().from('smart_notes').select('id,title,content,subject_id,updated_at,teacher_id').eq('school_id',school).eq('class_id',me.class_id||'00000000-0000-0000-0000-000000000000').eq('status','published').eq('published_to_students',true).order('updated_at',{ascending:false}).limit(150),
  notices:db().from('school_notices').select('id,title,body,starts_at,ends_at,created_at').eq('school_id',school).eq('is_active',true).contains('target_roles',['student']).order('starts_at',{ascending:false}).limit(100),
  events:db().from('calendar_events').select('id,title,description,event_type,starts_at,ends_at,location').eq('school_id',school).gte('starts_at',new Date(Date.now()-90*86400000).toISOString()).order('starts_at').limit(500),
  assessments:db().from('school_assessments').select('id,title,assessment_date,max_marks,subject_id,assessment_type,status,section_id').eq('school_id',school).eq('class_id',me.class_id||'00000000-0000-0000-0000-000000000000').in('status',['planned','conducted','marked']).order('assessment_date',{ascending:false}).limit(250),
  results:db().from('assessment_results').select('id,assessment_id,marks_obtained,grade_label,teacher_feedback,marked_at').eq('school_id',school).eq('student_id',id).order('marked_at',{ascending:false}).limit(400),
  attendance:canonical?db().from('attendance_records').select('id,session_id,status:attendance_status,marked_at,class_sessions!inner(starts_at)').eq('institution_id',school).eq('student_membership_id',me.membership_id).gte('class_sessions.starts_at',sessionStart+'T00:00:00+05:30').lt('class_sessions.starts_at',sessionEnd+'T00:00:00+05:30').order('marked_at',{ascending:false}).limit(420):db().from('attendance_records').select('id,session_id,status,marked_at').eq('school_id',school).eq('student_id',id).order('marked_at',{ascending:false}).limit(420),
  assignments:db().from('noor_student_assignments').select('id,title,instructions,paper_text,assignment_type,max_marks,due_at,published_at,subject_id,section_id').eq('school_id',school).eq('class_id',me.class_id||'00000000-0000-0000-0000-000000000000').eq('is_active',true).lte('published_at',new Date().toISOString()).order('published_at',{ascending:false}).limit(250),
  submissions:db().from('noor_student_submissions').select('id,assignment_id,answer_text,file_path,status,marks_obtained,teacher_feedback,reviewed_at,submitted_at').eq('school_id',school).eq('student_id',id).order('submitted_at',{ascending:false}).limit(250),
  plans:db().from('noor_student_study_plans').select('id,title,planned_for,is_done').eq('school_id',school).eq('student_id',id).order('planned_for').limit(250),
  questions:db().from('noor_student_questions').select('id,question,reply,replied_at,created_at').eq('school_id',school).eq('student_id',id).order('created_at',{ascending:false}).limit(80),
  portfolio:db().from('noor_student_portfolio').select('id,title,description,evidence_url,created_at').eq('school_id',school).eq('student_id',id).order('created_at',{ascending:false}).limit(100),
  notifications:db().from('notification_events').select('id,event_type,subject,status,created_at').eq('school_id',school).eq('recipient_profile_id',id).order('created_at',{ascending:false}).limit(100)
 };
 const entries=Object.entries(jobs);const ans=await Promise.all(entries.map(async([k,v])=>{try{return [k,await v]}catch(e){return[k,{error:e,data:[]}]}}));
 if(u()?.id!==id||sid()!==school)throw Error('Account changed. Refresh your dashboard.');
 errors=[];data={};ans.forEach(([k,r])=>{data[k]=r.data||[];if(r.error)errors.push(k+': '+(r.error.message||String(r.error)))});
 const sessionIds=[...new Set(data.attendance.map(x=>x.session_id).filter(Boolean))];
 data.sessions=[];
 if(sessionIds.length){const z=canonical?await db().from('class_sessions').select('id,starts_at,session_status').eq('institution_id',school).in('id',sessionIds):await db().from('attendance_sessions').select('id,attendance_date,status').eq('school_id',school).in('id',sessionIds).in('status',['submitted','corrected']);if(z.error)errors.push('attendance sessions: '+z.error.message);else data.sessions=canonical?(z.data||[]).filter(x=>x.session_status!=='cancelled').map(x=>({...x,attendance_date:attendanceSchoolDay(x.starts_at)})):z.data||[];}
 const sectionId=me.section_id;
 data.assignments=data.assignments.filter(x=>!x.section_id||x.section_id===sectionId);
 data.assessments=data.assessments.filter(x=>!x.section_id||x.section_id===sectionId);
 data.marks=data.results.map(r=>{const a=data.assessments.find(x=>x.id===r.assessment_id && x.status!=='planned');return a?{...r,assessment:a,pct:N(a.max_marks)>0?100*N(r.marks_obtained)/N(a.max_marks):null}:null}).filter(Boolean).sort((a,b)=>new Date(a.assessment.assessment_date)-new Date(b.assessment.assessment_date));
 periodClockDay=window.NOOR_SHARED_TIMETABLE?.schoolDay(app().school?.timezone)||'';data.periods=ownClassPeriods(data.periods,me,school);data.exams=data.assessments.filter(x=>x.status==='planned'&&x.assessment_date>=isoDay(new Date()));const reviewedHomework=data.submissions.filter(x=>x.status==='reviewed'&&x.marks_obtained!=null).map(x=>{const asg=data.assignments.find(a=>a.id===x.assignment_id);if(!asg||!N(asg.max_marks))return null;return {marks_obtained:x.marks_obtained,teacher_feedback:x.teacher_feedback,assessment:{id:asg.id,title:asg.title,subject_id:asg.subject_id,assessment_type:'homework',assessment_date:(x.reviewed_at||x.submitted_at).slice(0,10),max_marks:asg.max_marks},pct:100*N(x.marks_obtained)/N(asg.max_marks)};}).filter(Boolean);data.marks=data.marks.concat(reviewedHomework).sort((a,b)=>new Date(a.assessment.assessment_date)-new Date(b.assessment.assessment_date));data.recordDays=data.attendance.map(r=>{const s=data.sessions.find(s=>s.id===r.session_id);return s?{day:s.attendance_date,status:r.status}:null}).filter(Boolean);
}
const subject=id=>data.subjects?.find(s=>s.id===id)?.name||'General subject';
const eligible=()=>data.marks||[];
const visibleMarks=()=>eligible().filter(m=>period==='all'||new Date(m.assessment.assessment_date)>=new Date(Date.now()-Number(period)*86400000)).filter(m=>focusSubject==='all'||m.assessment.subject_id===focusSubject);
const average=arr=>arr.length?Math.round(arr.reduce((sum,x)=>sum+x,0)/arr.length):null;
const attendanceRate=()=>{const r=data.recordDays||[];return r.length?Math.round(r.filter(x=>x.status==='present'||x.status==='late').length*100/r.length):null;};
const latestMark=()=>eligible().slice(-1)[0];
const pending=()=>data.assignments?.filter(a=>!(data.submissions||[]).some(s=>s.assignment_id===a.id))||[];
const classText=()=>data.classes?.find(x=>x.id===p().class_id)?.name||p().requested_class_name||'Class not assigned';
const sectionText=()=>data.sections?.find(x=>x.id===p().section_id)?.name||p().requested_section_name||'No section';
const notices=()=>data.notices?.filter(x=>(!x.starts_at||Date.parse(x.starts_at)<=Date.now())&&(!x.ends_at||Date.parse(x.ends_at)>Date.now()))||[];
const greeting=()=>{let n=p().full_name||'Student';return n;};
const alertErrors=()=>errors.length?'<div class="sp-status error">Some records could not load: '+E(errors.slice(0,3).join('; '))+'. Review database access and refresh.</div>':'';
function dayEvents(d){return [...(data.events||[]).filter(x=>x.starts_at?.slice(0,10)===d).map(x=>({text:x.title,type:'event'})),...(data.assignments||[]).filter(x=>x.due_at?.slice(0,10)===d).map(x=>({text:'Due: '+x.title,type:'due'})),...(data.exams||[]).filter(x=>x.assessment_date===d).map(x=>({text:'Exam: '+x.title,type:'event'}))]}
function calGrid(year,month,attendance=false){
 const first=new Date(year,month,1),start=first.getDay(),end=new Date(year,month+1,0).getDate(),cells=[];
 for(let i=0;i<start;i++)cells.push('<div class="sp-day empty"></div>');
 for(let d=1;d<=end;d++){
  const value=year+'-'+String(month+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
  const rec=(data.recordDays||[]).filter(x=>x.day===value).slice(-1)[0];
  const ev=attendance?(rec?[{text:rec.status,type:rec.status}]:[]):dayEvents(value);
  cells.push('<button type="button" class="sp-day'+(value===isoDay(new Date())?' today':'')+'" data-sp-day="'+value+'"><b>'+d+'</b>'+ev.slice(0,2).map(x=>'<span class="sp-dot '+E(x.type==='absent'?'sick':x.type)+'">'+E(x.text)+'</span>').join('')+(ev.length>2?'<small>+'+(ev.length-2)+' more</small>':'')+'</button>')
 }
 return '<div class="sp-calendar">'+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=>'<div class="sp-weekday">'+x+'</div>').join('')+cells.join('')+'</div>';
}
function miniCalendar(){const now=new Date(),mn=now.getMonth(),y=now.getFullYear();return box('My Calendar','School events, assessments and deadlines',calGrid(y,mn),btn('Full calendar','student-calendar'))}

async function uploadStudentPhoto(e){
 const file=e.target.files?.[0],a=app();if(!file)return;
 try{
  const result=await window.NOOR_AVATAR_SAFE.uploadOwn({client:a.db,userId:a.user?.id,profile:a.profile,schoolId:a.schoolId,file});
  a.profile.avatar_url=result.avatar_url;
  a.toast?.('Your own profile photo has been saved.','success');
  overview();
 }catch(err){a.toast?.('Photo update failed: '+err.message,'error')}
 finally{e.target.value=''}
}

function studentIdCard(me,school){
 const name=school.name||'Your school';
 const logo=/^https:\/\//i.test(school.logo_url||'')?'<img src="'+E(school.logo_url)+'" alt="">':'<span aria-hidden="true">'+E(name[0])+'</span>';
 const photo=me.avatar_url?'<img src="'+E(me.avatar_url)+'" alt="Student profile photo">':E((me.full_name||'S')[0]);
 const fields=entries=>entries.map(([label,value])=>'<div><dt>'+E(label)+'</dt><dd>'+E(value||'—')+'</dd></div>').join('');
 return '<section class="sp-student-id" aria-label="Student profile"><header>'+logo+'<strong>'+E(name)+'</strong></header><div class="sp-id-body"><div class="sp-id-photo">'+photo+'</div><h1>'+E(me.full_name||'Student')+'</h1><dl class="sp-id-class">'+fields([['Class',classText()],['Section',sectionText()],['Roll No.',me.roll_number],['Admission No.',me.admission_number]])+'</dl><dl class="sp-id-contact">'+fields([['Father’s Name',me.father_name],['Mother’s Name',me.mother_name],['Phone Number',me.mobile_number],['Email ID',me.email||u().email]])+'</dl></div></section>';
}
function overview(){
 if(!mine())return;
 const me=p(),school=app().school||{},markList=visibleMarks(),attendanceRows=data.recordDays||[],rate=attendanceRate();
 const latest=latestMark(),due=pending().slice().sort((a,b)=>String(a.due_at||'').localeCompare(String(b.due_at||''))).slice(0,4);

 const totalPresent=attendanceRows.filter(x=>x.status==='present').length;
 const totalAbsent=attendanceRows.filter(x=>x.status==='absent').length;
 const totalLate=attendanceRows.filter(x=>x.status==='late').length;
 const totalLeave=attendanceRows.filter(x=>x.status==='leave'||x.status==='excused').length;
 const dayRecords=[...new Map(attendanceRows.map(x=>[x.day,x])).values()].sort((a,b)=>b.day.localeCompare(a.day)).slice(0,5).reverse();
 const refAction=(icon,label,route,tone)=>'<button type="button" class="sp-ref-action '+E(tone)+'" data-sp-nav="'+E(route)+'"><span class="sp-ref-action-icon" aria-hidden="true">'+icon+'</span><strong>'+E(label)+'</strong></button>';
 const records=dayRecords.length?dayRecords.map(x=>'<span class="sp-ref-day '+E(x.status)+'" title="'+E(date(x.day)+' · '+x.status)+'"><small>'+E(new Date(x.day+'T12:00:00').toLocaleDateString('en-IN',{weekday:'short'}))+'</small><b>'+(x.status==='present'?'✓':x.status==='absent'?'×':x.status==='late'?'◷':'•')+'</b></span>').join(''):empty('No recorded school attendance yet.');
 const pct=rate===null?null:Math.max(0,Math.min(100,rate));
 const todayStatus=todayAttendance(attendanceRows,attendanceSchoolDay(new Date()),errors.some(x=>/^attendance(?: sessions)?:/.test(x)));
 const attendanceHTML='<div class="sp-status'+(todayStatus==='Absent'?' error':'')+'" role="status"><strong>Today: '+E(todayStatus)+'</strong></div><div class="sp-ref-att-visual"><div class="sp-ref-att-ring" style="--attendance:'+(pct===null?0:pct)+'"><div><strong>'+(pct===null?'—':pct+'%')+'</strong><small>Attendance</small></div></div><div class="sp-ref-att-details"><div class="sp-ref-days">'+records+'</div><div class="sp-ref-att-counts"><span><b>'+totalPresent+'</b> Present</span><span><b>'+totalAbsent+'</b> Absent</span><span><b>'+totalLate+'</b> Late</span>'+(totalLeave?'<span><b>'+totalLeave+'</b> Leave</span>':'')+'</div></div></div>';
 const attendanceCard=box('Today’s Attendance','Recorded school sessions · '+E(new Date().toLocaleDateString('en-IN',{month:'short',year:'numeric'})),attendanceHTML,btn('Details','student-attendance'));
 const performanceCard=box('Subject-Wise Performance','Actual teacher-marked results',barsMarkup(markList),btn('This term','student-progress'));
 const actionsCard=box('Quick Actions','Your classroom tools','<div class="sp-ref-action-grid">'+[
  refAction(window.NOOR_UI_POLISH?.icon('calendar')||'▦','View Timetable','student-schedule','blue'),refAction(window.NOOR_UI_POLISH?.icon('notes')||'▤','Smart Notes','student-learning','mint'),
  refAction(window.NOOR_UI_POLISH?.icon('upload')||'↑','Submit Assignment','student-homework','rose'),refAction(window.NOOR_UI_POLISH?.icon('assignments')||'☑','Study Planner','student-planner','peach'),
  refAction(window.NOOR_UI_POLISH?.icon('progress')||'▥','View Results','student-progress','sky'),refAction(window.NOOR_UI_POLISH?.icon('assignments')||'☑','Weekly Test','student-homework','violet')
 ].join('')+'</div>');
 const currentDay=window.NOOR_SHARED_TIMETABLE?.current()?window.NOOR_SHARED_TIMETABLE.weekday():new Date().getDay();
 const todays=studentDayPeriods(data.periods,me,sid(),currentDay);
 const scheduleHTML=studentPeriodCards(todays);
 const scheduleDay=new Date().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'short',timeZone:school.timezone||'Asia/Kolkata'});
 const scheduleCard=box('Today’s Schedule',classText()+' · '+sectionText()+' · '+scheduleDay,'<p class="sp-schedule-explainer">Your class timetable · updated by your teachers</p>'+scheduleHTML,btn('View Full Timetable','student-schedule'));
 const dueHTML=due.length?'<div class="sp-ref-list">'+due.map(x=>'<button type="button" class="sp-ref-list-row" data-sp-nav="student-homework"><span class="sp-ref-list-icon">▤</span><span><strong>'+E(x.title)+'</strong><small>'+E(subject(x.subject_id)+(x.due_at?' · Due '+dayTime(x.due_at):' · No deadline'))+'</small></span><em>'+(x.due_at&&new Date(x.due_at)<new Date()?'Overdue':'Pending')+'</em></button>').join('')+'</div>':empty('No pending assignments.');
 const resultRows=(data.marks||[]).slice().reverse().slice(0,3);
 const resultsHTML=resultRows.length?'<div class="sp-ref-list">'+resultRows.map(x=>'<button type="button" class="sp-ref-list-row" data-sp-nav="student-progress"><span class="sp-ref-list-icon violet">▥</span><span><strong>'+E(x.assessment.title)+'</strong><small>'+E(subject(x.assessment.subject_id)+' · '+date(x.assessment.assessment_date))+'</small></span><em class="score">'+E(money(x.marks_obtained)+' / '+money(x.assessment.max_marks))+'</em></button>').join('')+'</div>':empty('No teacher-marked results have been published.');
 const noticeRows=notices().slice(0,3);
 const noticeHTML=noticeRows.length?'<div class="sp-ref-list">'+noticeRows.map(x=>'<button type="button" class="sp-ref-list-row" data-sp-nav="notices"><span class="sp-ref-list-icon rose">◈</span><span><strong>'+E(x.title)+'</strong><small>'+E((x.body||'').slice(0,70)||date(x.starts_at||x.created_at))+'</small></span><b>›</b></button>').join('')+'</div>':empty('No active school notices.');
 const profile=studentIdCard(me,school);
 const myCalendar='<div class="sp-ref-compact-calendar">'+calGrid(new Date().getFullYear(),new Date().getMonth())+'</div>';
 root().innerHTML='<div class="sp-root sp-reference-dashboard">'+profile+
 '<div id="spCurrentPeriods">'+window.NOOR_DASHBOARD_EXPERIENCE.readerFocus(todays)+'</div>'+'<section class="noor-current-card sp-today-focus"><div><span class="noor-section-label">Today’s focus</span><h2>'+(due.length?E(due.length+' pending assignment'+(due.length===1?'':'s')):'Your classroom, ready for today')+'</h2><p>'+E(due[0]?.title||'Open your class notes, assignments and published tests.')+'</p></div><div class="noor-current-actions"><button type="button" class="noor-primary-action" data-sp-nav="student-homework">Tests &amp; Assignments</button><button type="button" class="noor-secondary-action" data-sp-nav="student-learning">Smart Notes</button></div></section>'+window.NOOR_CLASSROOM_CONNECT.homeworkCard(data.homework||[])+alertErrors()+
 '<div class="sp-ref-grid sp-ref-grid-top">'+attendanceCard+performanceCard+actionsCard+'</div>'+
 '<div class="sp-ref-grid sp-ref-grid-middle">'+scheduleCard+'<div class="sp-ref-stack">'+box('Upcoming Assignments','School-published homework',dueHTML,btn('View all','student-homework'))+box('Recent Test Results','Graded assessments only',resultsHTML,btn('View all','student-progress'))+'</div></div>'+
 '<div class="sp-ref-grid sp-ref-grid-bottom">'+box('My Learning Hub','Your class learning tools','<div class="sp-ref-learning-grid">'+refAction(window.NOOR_UI_POLISH?.icon('book')||'▤','Smart Notes','student-learning','rose')+refAction(window.NOOR_UI_POLISH?.icon('assignments')||'☑','Assignments','student-homework','mint')+refAction(window.NOOR_UI_POLISH?.icon('calendar')||'▦','Study Planner','student-planner','peach')+'<button type="button" class="sp-ref-action violet" data-sp-ai><span class="sp-ref-action-icon" aria-hidden="true">'+(window.NOOR_UI_POLISH?.icon('sparkles')||'✧')+'</span><strong>AI Doubt Solver</strong></button></div>')+box('School Calendar','Academic events and due dates',myCalendar,btn('View all','school-calendar'))+box('Notices & Meetings','Official school updates',noticeHTML,btn('View all','notices'))+'</div>'+
 '<div class="sp-ref-status">◆ Your school workspace</div></div>';
 document.body.classList.add('noor-student-mode');
window.NOOR_LIVE_ANALYTICS?.decorate();
}
function barsMarkup(marks){const groups={};marks.forEach(x=>{const k=subject(x.assessment.subject_id);(groups[k]??=[]).push(x.pct)});
 const vals=Object.entries(groups).map(([k,x])=>[k,average(x.filter(z=>z!=null))]).filter(x=>x[1]!=null);
 if(!vals.length)return empty('No teacher-marked assessment results available yet.');
 return '<div class="sp-ref-subject-bars">'+vals.slice(0,6).map(([k,value],i)=>'<button type="button" class="sp-ref-subject-column" data-sp-nav="student-progress" title="'+E(k+' · '+Math.round(value)+'%')+'"><b>'+Math.round(value)+'%</b><div class="sp-ref-subject-track"><span class="sp-ref-subject-fill c'+i%5+'" style="height:'+Math.max(0,Math.min(100,value))+'%"></span></div><small>'+E(k)+'</small></button>').join('')+'</div>';}
function lineMarkup(m){
 if(!m.length)return empty('No dated results for this range.');
 const w=640,h=205;const pts=m.map((x,i)=>[30+(m.length===1?300:i*570/(m.length-1)),190-Math.max(0,Math.min(100,x.pct))*1.6]).filter(x=>x.every(Number.isFinite));
 return '<svg class="sp-linechart" viewBox="0 0 640 205" role="img" aria-label="Test score trend in percent"><path d="M30 30H610 M30 110H610 M30 190H610" stroke="#eee5f0" fill="none"/><polyline points="'+pts.map(x=>x.join(',')).join(' ')+'" fill="none" stroke="#9c77b1" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>'+pts.map((x,i)=>'<circle cx="'+x[0]+'" cy="'+x[1]+'" r="5" fill="#6e4d80"><title>'+E(m[i].assessment.title)+' · '+Math.round(m[i].pct)+'% · '+E(date(m[i].assessment.assessment_date))+'</title></circle>').join('')+'<text x="5" y="34" fill="#856f87" font-size="11">100%</text><text x="12" y="194" fill="#856f87" font-size="11">0%</text></svg>';
}

function weekTrend(){
 const r=data.recordDays||[];if(!r.length)return empty('Teacher attendance sessions have not been recorded.');
 const now=new Date();const bins=[];
 for(let i=5;i>=0;i--){const end=new Date(now.getFullYear(),now.getMonth(),now.getDate()-i*7),start=new Date(end);start.setDate(start.getDate()-6);
 const grouped=r.filter(x=>x.day>=isoDay(start)&&x.day<=isoDay(end)),pct=grouped.length?Math.round(100*grouped.filter(x=>x.status==='present'||x.status==='late').length/grouped.length):null;
 bins.push({label:date(isoDay(start)),pct,days:grouped.length});}
 return bins.some(x=>x.pct!=null)?bins.map((x,i)=>'<div class="sp-bar-row"><b>'+E(x.label)+'</b><div class="sp-bar-track"><div class="sp-bar-fill '+['pink','blue','mint','lilac','peach'][i%5]+'" style="width:'+(x.pct??0)+'%"></div></div><strong>'+(x.pct==null?'—':x.pct+'%')+'</strong></div>').join(''):empty('No attendance data in the last six weeks.');
}
function topicBars(m){
 if(!m.length)return empty('No marked assessments available.');
 return m.slice(-12).reverse().map((x,i)=>'<div class="sp-bar-row"><b title="'+E(x.assessment.title)+'">'+E(x.assessment.title.slice(0,29))+'</b><div class="sp-bar-track"><div class="sp-bar-fill '+['pink','blue','mint','lilac','peach'][i%5]+'" style="width:'+Math.max(0,Math.min(100,x.pct||0))+'%"></div></div><strong>'+Math.round(x.pct||0)+'%</strong></div>').join('');
}

function scheduleRows(weekday){
 const rows=studentDayPeriods(data.periods,p(),sid(),weekday);
 return '<div class="sp-reference-dashboard sp-schedule-detail">'+studentPeriodCards(rows,false)+'</div>';
}
function schedule(){
 const weekday=window.NOOR_SHARED_TIMETABLE?.weekday()??new Date().getDay();
 const dayLabel=new Date().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:app().school?.timezone||'Asia/Kolkata'});
 renderShell('student-schedule','My Period Schedule','Teacher-published periods for your class / section.',
 box('Today’s Periods',classText()+' · '+sectionText()+' · '+dayLabel,'<p class="sp-schedule-explainer">Your class timetable · updated by your teachers. Completion is confirmed by your teacher.</p>'+scheduleRows(weekday)));
}
function studentNotices(){
 const list=notices();renderShell('notices','Notices & Meetings','Published notices for your authorised school, class and section.',
 box('Latest Notices','Filtered by school access and publication dates',list.length?'<div class="sp-list">'+list.map(x=>'<article class="sp-item"><h3>'+E(x.title)+'</h3><p class="sp-muted">'+E(dayTime(x.starts_at||x.created_at))+'</p><p style="white-space:pre-wrap;margin-top:9px">'+E(x.body)+'</p></article>').join('')+'</div>':empty('No active classroom or school notices at the moment.')));
}
function studentNotifications(){
 const personal=data.notifications||[],published=notices();
 const noticesHtml=published.length?published.map(x=>'<article class="sp-item"><h3>▤ '+E(x.title||'School notice')+'</h3><p class="sp-muted">'+E(dayTime(x.starts_at||x.created_at))+' · Published for students</p><p style="white-space:pre-wrap;margin-top:7px">'+E(x.body||'')+'</p></article>').join(''):'';
 const personalHtml=personal.map(x=>item(x.subject||x.event_type||'School update',dayTime(x.created_at)+' · '+(x.status||'queued'))).join('');
 renderShell('notifications','My Notifications','Published school notices and your personal notifications.',
  box('Messages & School Notices','In-app delivery is separate from optional email delivery.',
   (noticesHtml||personalHtml)?'<div class="sp-list">'+noticesHtml+personalHtml+'</div>':empty('No notifications or school notices yet.')));
}
function marksTable(m){return m.length?'<div class="sp-table-scroll"><table><thead><tr><th>Date</th><th>Test</th><th>Subject</th><th>Marks</th><th>Feedback</th></tr></thead><tbody>'+m.slice().reverse().map(x=>'<tr><td>'+E(date(x.assessment.assessment_date))+'</td><td>'+E(x.assessment.title)+'</td><td>'+E(subject(x.assessment.subject_id))+'</td><td><strong>'+E(money(x.marks_obtained))+' / '+E(money(x.assessment.max_marks))+'</strong></td><td>'+E(x.teacher_feedback||'Awaiting feedback')+
 (x.assessment.assessment_type==='weekly_quiz'&&x.assessment.source_quiz_attempt_id?
 '<br><button type="button" class="sp-action ghost" data-sp-recovery="'+E(x.assessment.source_quiz_attempt_id)+'">Smart Catch-Up</button>':'')+'</td></tr>').join('')+'</tbody></table></div>':empty('No teacher-marked results available.');
}
function progress(){
 const list=visibleMarks(),all=eligible();
 const options='<label>Time period<select id="spPeriod"><option value="30"'+(period==='30'?' selected':'')+'>Last 30 days</option><option value="90"'+(period==='90'?' selected':'')+'>Last 90 days</option><option value="365"'+(period==='365'?' selected':'')+'>Last year</option><option value="all"'+(period==='all'?' selected':'')+'>All recorded dates</option></select></label><label>Subject<select id="spSubject"><option value="all">All subjects</option>'+(data.subjects||[]).map(x=>'<option value="'+E(x.id)+'"'+(focusSubject===x.id?' selected':'')+'>'+E(x.name)+'</option>').join('')+'</select></label>';
 const filters='<div class="sp-form two">'+options+'</div>';
 const at=attendanceRate(),score=average(list.map(x=>x.pct).filter(x=>x!=null));
 renderShell('student-progress','My Academic Progress','Subject-wise results, test dates, marks and teacher feedback.',box('Filters','Choose date range and subject',filters)+
 '<div class="sp-kpis"><div class="sp-kpi"><div class="sp-label">Recorded tests</div><div class="sp-value">'+list.length+'</div></div><div class="sp-kpi"><div class="sp-label">Average marks</div><div class="sp-value">'+(score==null?'—':score+'%')+'</div></div><div class="sp-kpi"><div class="sp-label">Attendance trend</div><div class="sp-value">'+(at==null?'—':at+'%')+'</div></div><div class="sp-kpi"><div class="sp-label">All-time tests</div><div class="sp-value">'+all.length+'</div></div></div>'+
 '<div class="sp-grid">'+box('Subject-wise Marks','Average of recorded scored tests',barsMarkup(list))+box('Test Improvement','Chronological score trend; hover points for original test',lineMarkup(list.filter(x=>x.pct!=null)))+'</div>'+
 box('Assessment-wise Performance','Assessment title is used as the topic label until chapter metadata is available',topicBars(list.filter(x=>x.pct!=null)))+box('Attendance Trend','Weekly rates calculated only from teacher-submitted sessions',weekTrend())+
 box('Weekly Subject Quiz Marks','Saturday dates · teacher-approved results only',marksTable(list.filter(x=>x.assessment.assessment_type==='weekly_quiz')))+box('Recent Results & Teacher Feedback','Original marks / maximum marks',marksTable(list)));
 document.querySelectorAll('#view-student-progress [data-sp-recovery]').forEach(button=>button.onclick=async()=>{
  if(!window.NOOR_RECOVERY)return;
  const dialog=document.createElement('dialog');
  dialog.className='nq nq-dialog';
  dialog.setAttribute('aria-label','Smart Catch-Up');
  dialog.innerHTML='<h3>Smart Catch-Up</h3><button type="button" class="soft">Close</button><div>Loading your result…</div>';
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  const panel=dialog.querySelector('div');
  try{
   const c=await window.NOOR_SHARED_TIMETABLE.context();
   const {data,error}=await c.db.from('noor_quiz_attempts').select('quiz_id').eq('institution_id',c.school.id)
    .eq('student_membership_id',c.membership.id).eq('id',button.dataset.spRecovery).single();
   if(error)throw error;
   if(dialog.open)await window.NOOR_RECOVERY.student(c,{id:data.quiz_id},panel);
  }catch(error){panel.textContent=error.message;}
 });

}
function attendance(){
 const ar=data.recordDays||[],cnt=ar.length,a=ar.filter(x=>x.status==='present').length,b=ar.filter(x=>x.status==='absent').length,l=ar.filter(x=>x.status==='late').length;
 const rate=attendanceRate(),statusRow='<div class="sp-kpis">'+[['Attendance',rate==null?'—':rate+'%'],['Present',a],['Absent',b],['Late',l]].map(x=>'<div class="sp-kpi"><div class="sp-label">'+x[0]+'</div><div class="sp-value">'+x[1]+'</div><small>'+cnt+' total recorded sessions</small></div>').join('')+'</div>';
 const k=calMonth,control='<div class="sp-month-head"><button type="button" class="sp-action ghost" data-sp-month="-1">←</button><h2>'+E(k.toLocaleDateString('en-IN',{month:'long',year:'numeric'}))+'</h2><button type="button" class="sp-action ghost" data-sp-month="1">→</button></div>';
 renderShell('student-attendance','My Attendance','Teacher-submitted real attendance, not guessed totals.',statusRow+box('Attendance Calendar','Green: present · Pink: absent · Amber: late',control+calGrid(k.getFullYear(),k.getMonth(),true))+
 box('Attendance History','Date-wise approved sessions',ar.length?'<div class="sp-list">'+ar.slice().sort((x,y)=>y.day.localeCompare(x.day)).slice(0,70).map(x=>item(date(x.day),x.status)).join('')+'</div>':empty('No teacher-submitted attendance is available yet.')));
}
function eventRows(events){return events.length?'<div class="sp-list">'+events.map(x=>item(x.title,dayTime(x.starts_at)+(x.event_type?' · '+x.event_type:'')+(x.location?' · '+x.location:''),x.description?badge(x.description.slice(0,60)):'')).join('')+'</div>':empty('No school events recorded for this time.')}
function calendar(){
 if(window.NOOR_ACCOUNT_CONTEXT?.enabled())return app().openView('school-calendar');
 const k=calMonth,control='<div class="sp-month-head"><button type="button" class="sp-action ghost" data-sp-month="-1">← Previous</button><h2>'+E(k.toLocaleDateString('en-IN',{month:'long',year:'numeric'}))+'</h2><button type="button" class="sp-action ghost" data-sp-month="1">Next →</button></div>';
 const tabs='<div class="sp-tabs">'+['month','week','day'].map(x=>'<button class="sp-tab'+(mode===x?' active':'')+'" type="button" data-sp-cal-mode="'+x+'">'+x.toUpperCase()+'</button>').join('')+'</div>';
 let content='';
 if(mode==='month')content=control+calGrid(k.getFullYear(),k.getMonth());
 else{const target=new Date(dateFocus+'T12:00:00'),start=new Date(target);if(mode==='week')start.setDate(start.getDate()-start.getDay());
 const stop=new Date(start);stop.setDate(stop.getDate()+(mode==='week'?7:1));
 const ev=[...(data.events||[])].filter(x=>x.starts_at&&new Date(x.starts_at)>=start&&new Date(x.starts_at)<stop);
 const deadlines=(data.assignments||[]).filter(x=>x.due_at&&new Date(x.due_at)>=start&&new Date(x.due_at)<stop).map(x=>({title:'Homework due: '+x.title,starts_at:x.due_at,event_type:'Deadline'}));
 content='<label>Selected day<input type="date" id="spFocusDate" value="'+E(dateFocus)+'"></label><div style="margin-top:14px">'+eventRows([...ev,...deadlines].sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at)))+'</div>';
 }
 const selected=dayEvents(dateFocus);
 renderShell('student-calendar','Smart School Calendar','Monthly, weekly and daily class-related events. School-added holidays are shown when published.',box('Academic Calendar','Exams, school holidays, homework and events',tabs+content+'<div class="sp-row" style="margin-top:14px"><button class="sp-action secondary" type="button" data-sp-nav="school-calendar">Indian festival & holiday reference →</button></div>')+box('Selected date: '+date(dateFocus),'Events and assignment deadlines',selected.length?'<div class="sp-list">'+selected.map(x=>item(x.text,x.type)).join('')+'</div>':empty('No events on this date.')));
}
function learning(){
 const list=(data.notes||[]).filter(x=>(focusSubject==='all'||x.subject_id===focusSubject)&&(!noteQuery||[x.title,subject(x.subject_id)].join(' ').toLowerCase().includes(noteQuery.toLowerCase())));
 const filters='<div class="sp-form two"><label>Search published notes<input id="spNoteSearch" value="'+E(noteQuery)+'" placeholder="Find chapter or subject"></label><label>Subject<select id="spLearningSubject"><option value="all">All subjects</option>'+(data.subjects||[]).map(x=>'<option value="'+E(x.id)+'"'+(focusSubject===x.id?' selected':'')+'>'+E(x.name)+'</option>').join('')+'</select></label></div>';
 const content=list.length?list.map(x=>'<details class="sp-item"><summary><b>'+E(x.title)+'</b> · <span class="sp-muted">'+E(subject(x.subject_id))+' · '+E(date(x.updated_at))+'</span></summary><div style="white-space:pre-wrap;margin-top:12px">'+E(typeof x.content==='string'?x.content:(x.content?.notes_text||x.content?.summary||JSON.stringify(x.content||{})))+'</div>'+(x.attachment_path?'<button class="sp-action" type="button" data-np-photo="'+E(x.attachment_path)+'">Open notes photo</button>':'')+'</details>').join(''):empty('Your teacher has not published class notes for this subject yet.');
 renderShell('student-learning','Class Notes','Only notes published by teachers to your class. Browse subject-wise.',box('Teacher-Published Notes','Read-only classroom learning materials',filters+'<div class="sp-list">'+content+'</div>'));
}
async function uploadAnswer(file,assignment){if(!file)return null;const allowed=['application/pdf','image/jpeg','image/png','image/webp'];if(!allowed.includes(file.type))throw Error('Only PDF, JPG, PNG or WebP files are allowed.');if(file.size>10*1024*1024)throw Error('File exceeds the 10 MB limit.');
 const ext={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];
 const path=[sid(),u().id,assignment.id,crypto.randomUUID()+'.'+ext].join('/');
 const r=await db().storage.from('noor-student-work').upload(path,file,{upsert:false,contentType:file.type});if(r.error)throw r.error;return path;}
async function homework(){
 const list=data.assignments||[];let content=list.length?list.map(x=>{
 const existing=(data.submissions||[]).find(s=>s.assignment_id===x.id),done=existing?.status==='reviewed',late=x.due_at&&new Date(x.due_at)<new Date();
 const form=done?'<div class="sp-status">Reviewed · '+(existing.marks_obtained!=null?money(existing.marks_obtained)+' / '+money(x.max_marks):'Teacher review recorded')+'<p>'+E(existing.teacher_feedback||'')+'</p></div>':
 '<form class="sp-form" data-sp-submit="'+E(x.id)+'"><label>My answer<textarea name="answer" rows="4" maxlength="10000" placeholder="Write your answer here">'+E(existing?.answer_text||'')+'</textarea></label>'+(window.NOOR_ACCOUNT_CONTEXT?.enabled()?'':'<label>Attach work (optional, 10 MB max)<input name="attachment" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp"></label>')+'<button class="sp-action" type="submit">'+(existing?'Update submission':'Submit homework')+'</button><p class="sp-muted">Only the assigned teacher can review your answer. Teacher answer keys are private.</p></form>';
 return '<details class="sp-card sp-focus"><summary><strong>'+E(x.title)+'</strong> · '+badge(subject(x.subject_id))+' '+badge(existing?.status||'Not submitted')+(late?' '+badge('Past deadline'):'')+'</summary><p class="sp-muted">'+E(x.assignment_type)+' · '+(x.due_at?'Due '+dayTime(x.due_at):'No due date')+' · '+(x.max_marks==null?'Marks not set':money(x.max_marks)+' marks')+'</p><p style="white-space:pre-wrap;margin:12px 0">'+E(x.instructions||'')+'</p>'+(x.paper_text?'<pre style="white-space:pre-wrap;overflow-wrap:anywhere;background:#faf6fc;border-radius:12px;padding:12px">'+E(x.paper_text)+'</pre>':'')+form+'<div class="sp-status" id="spSubmitMsg-'+E(x.id)+'" hidden></div></details>';
 }).join(''):empty('Your teachers have not published any assignments yet.');
 renderShell('student-homework','Assignments','Submit written answers or secure attachments. Teacher feedback updates after review.',box('Assigned Work','Open an assignment to submit', '<div class="sp-list">'+content+'</div>'));
 if(window.NOOR_ACCOUNT_CONTEXT?.enabled()&&window.NOOR_WEEKLY_QUIZ)await window.NOOR_WEEKLY_QUIZ.student(view('student-homework').querySelector('.sp-root'));
}
function planner(){
 const list=data.plans||[],today=isoDay(new Date());
 const form='<form class="sp-form two" id="spGoalForm"><label>Study goal<input name="goal" required maxlength="180" placeholder="Revise chapter 2"></label><label>Target date<input type="date" name="date" required value="'+today+'"></label><button class="sp-action" type="submit">Add goal</button></form><div id="spGoalMsg" hidden></div>';
 const rows=list.map(x=>item(x.title,date(x.planned_for)+' · '+(x.is_done?'Completed':'To do'),'<div class="sp-row"><button type="button" class="sp-action secondary" data-sp-goal="'+E(x.id)+'">'+(x.is_done?'↺ Reopen':'✓ Complete')+'</button><button type="button" class="sp-action ghost" data-sp-delete-goal="'+E(x.id)+'">Remove</button></div>')).join('')||empty('No study goals yet.');
 renderShell('student-planner','My Smart Study Planner','Create and complete your personal revision goals.',box('Add a Study Goal','Your own private schedule',form)+box('My Goals','Saved to your account','<div class="sp-list">'+rows+'</div>'));
}
function questions(){if(window.NOOR_CLASSROOM_CONNECT)return window.NOOR_CLASSROOM_CONNECT.studentQuestions(view('student-questions'));

 const form='<form id="spQuestionForm" class="sp-form"><label>Ask a study question<textarea name="question" required minlength="5" maxlength="2000" placeholder="Which part of today’s lesson should I revise?"></textarea></label><button class="sp-action">Send to assigned teachers</button></form><div id="spQuestionMsg" hidden></div>';
 const rows=(data.questions||[]).map(x=>'<div class="sp-item"><b>'+E(x.question)+'</b><p class="sp-muted">'+E(dayTime(x.created_at))+'</p><div class="sp-status'+(x.reply?'':' error')+'">'+(x.reply?'Teacher reply: '+E(x.reply):'Waiting for an assigned teacher reply')+'</div></div>').join('')||empty('No study questions sent yet.');
 renderShell('student-questions','Ask My Teacher','Private classroom questions that authorised assigned teachers can answer.',box('New Question','Connect with your class teachers',form)+box('My Questions','Teacher responses saved to NOOR','<div class="sp-list">'+rows+'</div>'));
}
function portfolio(){
 const form='<form id="spPortfolioForm" class="sp-form"><label>Project or achievement name<input name="title" maxlength="180" required></label><label>About this work<textarea name="description" maxlength="3000"></textarea></label><label>Optional evidence URL (HTTPS)<input name="url" type="url" placeholder="https://..."></label><button class="sp-action">Add to portfolio</button></form><div id="spPortfolioMsg" hidden></div>';
 const rows=(data.portfolio||[]).map(x=>item(x.title,(x.description||'')+' · '+date(x.created_at),'<div class="sp-row">'+(x.evidence_url&&/^https:\/\//.test(x.evidence_url)?'<a class="sp-link" target="_blank" rel="noopener noreferrer" href="'+E(x.evidence_url)+'">View evidence</a>':'')+'<button class="sp-action ghost" data-sp-delete-portfolio="'+E(x.id)+'">Remove</button></div>')).join('')||empty('Your learning portfolio is empty.');
 renderShell('student-portfolio','My Student Portfolio','Track your real school projects and academic achievements.',box('Add Work','Your own private achievements',form)+box('Portfolio History','Projects and achievements','<div class="sp-list">'+rows+'</div>'));
}
function studentProfileForm(q){
 const identityFields=window.NOOR_ACCOUNT_CONTEXT?.enabled()?(q.reportDetailsError?'<p role="status">Admission and parent details are currently unavailable.</p>':[['admission_number','Admission No.',80],['father_name','Father’s Name',160],['mother_name','Mother’s Name',160]].map(([key,label,max])=>'<label>'+label+'<input name="'+key+'" maxlength="'+max+'" value="'+E(q[key])+'"></label>').join('')):'';
 return '<form id="spProfileForm" class="sp-form two"><label class="wide">Student photo<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label><label>Full name<input name="full_name" required maxlength="160" autocomplete="name" value="'+E(q.full_name||'')+'"></label><label>Roll number<input name="roll_number" maxlength="30" value="'+E(q.roll_number||'')+'"></label>'+identityFields+'<label>Contact phone<input name="phone" type="tel" maxlength="30" autocomplete="tel" value="'+E(q.mobile_number||'')+'"></label><label>Email<input name="email" type="email" autocomplete="email" required value="'+E(q.email||u().email||'')+'"></label><details class="sp-profile-extra wide"><summary>More personal details</summary><div class="sp-form two"><label>Date of birth<input name="date_of_birth" type="date" min="1900-01-01" max="'+isoDay(new Date())+'" value="'+E(q.date_of_birth||'')+'"></label><label>Parent / guardian<input name="parent" maxlength="120" value="'+E(q.parent_name||'')+'"></label><label>Parent phone<input type="tel" name="parentphone" maxlength="30" value="'+E(q.parent_phone||'')+'"></label><label>City / area<input name="city" maxlength="120" value="'+E(q.city_or_area||'')+'"></label><label class="wide">Residential address<textarea name="address" maxlength="500">'+E(q.residential_address||'')+'</textarea></label></div></details>'+(window.NOOR_PROFILE_GROUPS?.markup()||'')+'<button class="sp-action" type="submit">Save Changes</button></form><div id="spProfileMsg" role="status" hidden></div>';
}
async function profile(){
 const q=p(),avatar=q.avatar_url?'<img src="'+E(q.avatar_url)+'" alt="Student profile photo">':E((q.full_name||'S')[0]),fields=[['School',app().school?.name],['Student full name',q.full_name],['Roll number',q.roll_number],['Class / section',classText()+' / '+sectionText()],['Email address',q.email||u().email],['Date of birth',q.date_of_birth],['Parent / Guardian',q.parent_name],['Parent mobile number',q.parent_phone],['Contact phone',q.mobile_number],['City / area',q.city_or_area],['Residential address',q.residential_address]];
 const details='<div class="sp-profile-grid">'+fields.map(([label,value])=>'<div class="sp-detail"><small>'+E(label)+'</small><strong>'+E(value||'Not provided')+'</strong></div>').join('')+'</div>';
 renderShell('profile','Profile Details','Your profile, school and class details.','<div class="sp-intro"><div><span class="sp-kicker">STUDENT IDENTITY</span><h1>'+E(q.full_name)+'</h1><p class="sp-muted">'+E(classText())+' · '+E(sectionText())+'</p>'+badge('Roll '+(q.roll_number||'Unassigned'))+'</div><div class="sp-avatar">'+avatar+'</div></div><div class="sp-grid">'+box('Edit My Profile','Your name, roll number and parent contact details',studentProfileForm(q))+box('School Details','Class and section are linked to your school',details)+'</div>');
}
async function run(id){
 if(!mine())return;const routes={'student-learning':learning,'student-calendar':calendar,'student-progress':progress,'student-attendance':attendance,'student-homework':homework,'student-planner':planner,'student-questions':questions,'student-portfolio':portfolio,'student-schedule':schedule,'profile':profile,'notices':studentNotices,'notifications':studentNotifications};if(routes[id])await routes[id]();
}

function connectLive(){
 if(!mine())return;
 const current=u().id+':'+sid();if(channel&&activeStudent===current)return;
 if(channel){db().removeChannel(channel);channel=null;}
 activeStudent=current;
 const tables=window.NOOR_ACCOUNT_CONTEXT?.enabled()?['noor_learning_items','noor_assignment_submissions','noor_assessment_results','noor_calendar_events','noor_student_personal_items','attendance_records','academic_group_memberships','noor_class_questions']:['noor_student_assignments','noor_student_submissions','school_notices','calendar_events','smart_notes','assessment_results','attendance_records'];
 const c=db().channel('noor-student-live-'+u().id);
 tables.forEach(table=>c.on('postgres_changes',{event:'*',schema:'public',table,filter:(window.NOOR_ACCOUNT_CONTEXT?.enabled()?'institution_id':'school_id')+'=eq.'+sid()},()=>{
   if(document.visibilityState==='visible')refresh(true);
 }));
 channel=c.subscribe();
}
async function render(){if(!mine())return;document.body.classList.add('noor-student-mode');root().innerHTML='<div class="sp-root">'+empty('Loading your private school records…')+'</div>';loading=true;try{await readAll();overview();connectLive()}catch(e){root().innerHTML='<div class="sp-root">'+empty('Student portal could not load: '+(e.message||e))+'</div>'}finally{finishStudentRead()}}
async function refresh(silent=false){if(loading||!mine())return;loading=true;try{await readAll();const id=document.querySelector('#workspace .view.active')?.id?.replace('view-','');if(id==='overview')overview();else if(id==='school-calendar')window.NOOR_SCHOOL_CALENDAR?.open();else await run(id);if(!silent)app().toast?.('Student data refreshed.','success')}catch(e){app().toast?.(e.message||'Refresh failed','error')}finally{finishStudentRead()}}
let lastPeriodRefresh=0,periodRead=false,periodQueued=false;
function finishStudentRead(){
 loading=false;
 if(periodQueued){periodQueued=false;void refreshCurrentPeriods();}
}
function paintCurrentPeriods(){
 const day=window.NOOR_SHARED_TIMETABLE.weekday(),rows=studentDayPeriods(data.periods||[],p(),sid(),day);
 const host=root()?.querySelector('#spCurrentPeriods');
 if(host)host.innerHTML=window.NOOR_DASHBOARD_EXPERIENCE.readerFocus(rows);
 const active=document.querySelector('#workspace .view.active');
 if(active?.id==='view-student-schedule'){schedule();return;}
 const scheduleHost=host&&root().querySelector('.sp-ref-schedule');
 if(scheduleHost)scheduleHost.outerHTML=studentPeriodCards(rows,scheduleHost.querySelector('button')!==null);
}
async function refreshCurrentPeriods(){
 if(!mine()||document.hidden||!window.NOOR_ACCOUNT_CONTEXT?.enabled())return;
 if(loading||periodRead){periodQueued=true;return;}
 periodRead=true;
 const uid=u().id,school=sid(),group=p().section_id||p().class_id,readData=data;
 try{
  const result=await studentPeriods(school);
  if(result.error||u()?.id!==uid||sid()!==school||(p().section_id||p().class_id)!==group)return;
  if(loading||data!==readData){periodQueued=true;return;}
  lastPeriodRefresh=Date.now();
  periodClockDay=window.NOOR_SHARED_TIMETABLE.schoolDay(app().school?.timezone);
  data.periods=result.data;
  if(!loading)paintCurrentPeriods();
 }catch{/* Realtime and the next clock tick can retry. */}
 finally{
  periodRead=false;
  if(periodQueued&&!loading){periodQueued=false;void refreshCurrentPeriods();}
 }
}
window.addEventListener('noor:period-clock',()=>{
 if(!mine()||document.hidden||loading)return;
 const active=document.querySelector('#workspace .view.active');
 if(active!==root()&&active?.id!=='view-student-schedule')return;
 if(window.NOOR_ACCOUNT_CONTEXT?.enabled()){
  if(periodClockDay!==window.NOOR_SHARED_TIMETABLE.schoolDay(app().school?.timezone)||Date.now()-lastPeriodRefresh>=30000)
   void refreshCurrentPeriods();
 }else paintCurrentPeriods();
});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&mine())refresh(true);});
const eventArea=()=>document.getElementById('workspace');
document.addEventListener('click',async ev=>{
 if(!mine())return;const t=ev.target.closest('[data-sp-ai],[data-sp-nav],[data-sp-month],[data-sp-cal-mode],[data-sp-day],[data-sp-note-tab],[data-sp-goal],[data-sp-delete-goal],[data-sp-delete-portfolio],[data-sp-refresh],[data-nc-homework]');if(!t)return;
 try{
 if(t.hasAttribute('data-nc-homework')){const item=(data.homework||[]).find(x=>x.id===t.dataset.ncHomework);if(item)window.NOOR_CLASSROOM_CONNECT.showHomework(item);return;}
 if(t.hasAttribute('data-sp-nav')){if(t.dataset.spNav==='student-learning'&&/Practice/.test(t.textContent))noteTab='papers';return app().openView(t.dataset.spNav);}
 if(t.hasAttribute('data-sp-refresh'))return await refresh();
 if(t.hasAttribute('data-sp-month')){calMonth=new Date(calMonth.getFullYear(),calMonth.getMonth()+Number(t.dataset.spMonth),1);const id=document.querySelector('.view.active')?.id;return id==='view-student-attendance'?attendance():calendar();}
 if(t.hasAttribute('data-sp-cal-mode')){mode=t.dataset.spCalMode;return calendar();}
 if(t.hasAttribute('data-sp-day')){dateFocus=t.dataset.spDay;mode='day';if(document.querySelector('.view.active')?.id!=='view-student-calendar')return app().openView('student-calendar');return calendar();}
 if(t.hasAttribute('data-sp-note-tab')){noteTab=t.dataset.spNoteTab;return learning();}
 if(t.hasAttribute('data-sp-goal')){const v=data.plans.find(x=>x.id===t.dataset.spGoal);if(!v)return;const r=await db().from(window.NOOR_ACCOUNT_CONTEXT?.enabled()?'noor_student_personal_items':'noor_student_study_plans').update({is_done:!v.is_done}).eq('id',v.id).eq('student_id',u().id);if(r.error)throw r.error;await refresh();return;}
 if(t.hasAttribute('data-sp-delete-goal')){if(!confirm('Remove this study goal?'))return;const r=await db().from(window.NOOR_ACCOUNT_CONTEXT?.enabled()?'noor_student_personal_items':'noor_student_study_plans').delete().eq('id',t.dataset.spDeleteGoal).eq('student_id',u().id);if(r.error)throw r.error;return await refresh();}
 if(t.hasAttribute('data-sp-delete-portfolio')){if(!confirm('Remove this portfolio entry?'))return;const r=await db().from(window.NOOR_ACCOUNT_CONTEXT?.enabled()?'noor_student_personal_items':'noor_student_portfolio').delete().eq('id',t.dataset.spDeletePortfolio).eq('student_id',u().id);if(r.error)throw r.error;return await refresh();}
 }catch(e){app().toast?.(e.message||String(e),'error')}
});
document.addEventListener('change',e=>{if(!mine())return;const t=e.target;if(t.id==='spPeriod'){period=t.value;progress();}if(t.id==='spSubject'){focusSubject=t.value;progress();}if(t.id==='spLearningSubject'){focusSubject=t.value;learning();}if(t.id==='spFocusDate'){dateFocus=t.value;calendar();}});
document.addEventListener('input',e=>{if(mine()&&e.target.id==='spNoteSearch')noteQuery=e.target.value;});
document.addEventListener('submit',async e=>{
 if(!mine())return;const f=e.target;if(!(f.matches('[data-sp-submit]')||['spGoalForm','spQuestionForm','spPortfolioForm','spProfileForm'].includes(f.id)))return;
 e.preventDefault();const button=f.querySelector('[type=submit]');if(button)button.disabled=true;
 try{
 const v=k=>String(f.elements[k]?.value||'').trim();let output='';
 if(window.NOOR_ACCOUNT_CONTEXT?.enabled()){
  output=await saveCanonicalForm(f,v);
 }else if(f.hasAttribute('data-sp-submit')){
  const assignment=data.assignments.find(x=>x.id===f.dataset.spSubmit);if(!assignment)throw Error('Assignment no longer available.');
  const answer=v('answer'),file=f.elements.attachment?.files?.[0];if(!answer&&!file)throw Error('Write an answer or choose a file first.');
  const prev=data.submissions.find(x=>x.assignment_id===assignment.id);if(prev?.status==='reviewed')throw Error('Teacher-reviewed submissions cannot be modified.');
  const record={school_id:sid(),assignment_id:assignment.id,student_id:u().id,answer_text:answer};
  const r=prev?await db().from('noor_student_submissions').update({answer_text:answer}).eq('id',prev.id).eq('student_id',u().id).select('id').single():
   await db().from('noor_student_submissions').insert(record).select('id').single();
  if(r.error)throw r.error;
  const id=prev?.id||r.data.id;
  if(file){const path=await uploadAnswer(file,assignment);const upd=await db().from('noor_student_submissions').update({file_path:path}).eq('id',id).eq('student_id',u().id).select('id').single();if(upd.error)throw upd.error;}
  output='Submitted successfully to your school database.';
 }else if(f.id==='spGoalForm'){
  if(v('goal').length<2||!v('date'))throw Error('Enter goal and date.');
  const r=await db().from('noor_student_study_plans').insert({school_id:sid(),student_id:u().id,title:v('goal'),planned_for:v('date')});if(r.error)throw r.error;output='Study goal saved.';
 }else if(f.id==='spQuestionForm'){
  const r=await db().from('noor_student_questions').insert({school_id:sid(),student_id:u().id,class_id:p().class_id,section_id:p().section_id||null,question:v('question')});if(r.error)throw r.error;output='Your question has been sent to authorised class teachers.';
 }else if(f.id==='spPortfolioForm'){
  if(v('url')&&!/^https:\/\//i.test(v('url')))throw Error('Evidence link must use https.');
  const r=await db().from('noor_student_portfolio').insert({school_id:sid(),student_id:u().id,title:v('title'),description:v('description'),evidence_url:v('url')||null});if(r.error)throw r.error;output='Portfolio item saved.';
 }else if(f.id==='spProfileForm'){
  const currentId=u()?.id;
  if(!currentId||p()?.id!==currentId)throw Error('You cannot edit another account’s profile.');
  await window.NOOR_AVATAR_SAFE.ownUser(db(),currentId);
  const file=f.elements.photo?.files?.[0];
  const changes={mobile_number:v('phone')||null,parent_name:v('parent')||null,parent_phone:v('parentphone')||null,city_or_area:v('city')||null,residential_address:v('address')||null};
  if(file){
   const saved=await window.NOOR_AVATAR_SAFE.uploadOwn({client:db(),userId:currentId,profile:p(),schoolId:app().schoolId,file});
   p().avatar_url=saved.avatar_url;
  }
  await window.NOOR_AVATAR_SAFE.ownUser(db(),currentId);
  const r=await db().from('profiles').update(changes).eq('id',currentId).eq('school_id',app().schoolId).select('*').single();
  if(r.error||r.data?.id!==currentId)throw r.error||Error('Profile identity changed during save.');
  Object.assign(p(),r.data);
  if(r.data.avatar_path){const signed=await db().storage.from('student-photos').createSignedUrl(r.data.avatar_path,900);p().avatar_url=signed.data?.signedUrl||'';}
  output='Student profile updated.';
 }
 await readAll();const route=f.closest('.view')?.id?.replace('view-','');if(route==='overview')overview();else if(route==='settings')await mountSettings(document.getElementById('noorProfileSettings'));else await run(route);app().toast?.(output,'success');
 }catch(ex){app().toast?.(ex.message||'Unable to save','error');const target=f.closest('.sp-card')?.querySelector('[id$="Msg"],[id^="spSubmitMsg"]');if(target){target.hidden=false;target.className='sp-status error';target.textContent=ex.message||String(ex);}}
 finally{if(button)button.disabled=false}
});
window.addEventListener('noor:timetable-saved',()=>{
 if(!mine())return;
 if(window.NOOR_ACCOUNT_CONTEXT?.enabled())void refreshCurrentPeriods();
 else void refresh(true);
});
async function mountSettings(host){
 if(!host||!mine())return;
 host.innerHTML='<div class="sp-root sp-profile-settings"><section class="sp-card"><h1>Edit Profile</h1>'+studentProfileForm(p())+'</section></div>';
 const form=host.querySelector('#spProfileForm');
 await window.NOOR_PROFILE_GROUPS?.load(form);
 const groups=form.querySelector('.noor-profile-groups');
 if(groups?.dataset.loading==='no'&&form.elements.profile_class.disabled)groups.hidden=true;
}
window.NOOR_STUDENT_PORTAL={render,open:run,refresh,mountSettings};
})();
