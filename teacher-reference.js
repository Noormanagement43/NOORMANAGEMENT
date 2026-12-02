/* NOOR Teacher Dashboard — approved burgundy reference layout.
   Real profile, editable periods, teacher check-in, tasks, school notices and actual daily progress. */
(()=>{'use strict';
const get=()=>window.NOOR_AI_APP||{},esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const fmt=t=>t?String(t).slice(0,5):'—';
const prettyTime=t=>{if(!t)return'—';const [h,m]=fmt(t).split(':').map(Number);return ((h+11)%12+1)+':'+String(m).padStart(2,'0')+' '+(h<12?'AM':'PM')};
const formatDate=s=>s?new Date(s).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'Not added';
let selectedWeekday=null,rerender=false,rendering=false,renderId=0,channel=null,sessionKey='',live=false,current=null;
const root=()=>document.getElementById('view-overview');
const $=s=>root()?.querySelector(s);
const subjectVisual=value=>{
 const match=window.NOOR_SUBJECT_ICONS?.display(value);
 if(match)return {icon:match.icon,title:match.label,tone:match.tone,initials:match.initials,hue:match.hue,matched:match.matched};
 return {icon:'📚',title:String(value||'Subject'),tone:'general',initials:String(value||'?').slice(0,2),hue:230,matched:false};
};
const subjectIcon=s=>subjectVisual(s).icon;
const isTeacher=()=>get().profile?.role==='teacher'&&get().profile?.status==='active'&&get().user&&get().schoolId;
const notify=(message,type='success')=>get().toast?.(message,type);
const openView=id=>get().openView?.(id);
const dateTime=s=>s?new Date(s).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}):'—';
function det(label,value){return '<div class="nt-detail"><span class="nt-detail-label">'+esc(label.replace(/:$/, ''))+'</span><span class="nt-detail-value">'+esc(value||'Not added')+'</span></div>'}
function logActivity(runs,periods,checkin,notices){
 const messages=[];
 const lookup=new Map(periods.map(x=>[x.id,x]));
 for(const x of runs){
 const p=lookup.get(x.period_id);if(!p)continue;
 messages.push({timestamp:x.finished_at||x.started_at,title:(x.status==='done'?'Completed: ':'Started: ')+p.subject_name,sub:p.class_label+' · Period '+p.period_number,icon:x.status==='done'?'✓':'◷'});
 }
 if(checkin?.checked_in_at)messages.push({timestamp:checkin.checked_in_at,title:'Staff check-in',sub:checkin.status,icon:'✓'});
 for(const n of notices)messages.push({timestamp:n.created_at,title:n.title,sub:'School notice',icon:'▤'});
 messages.sort((a,b)=>(new Date(b.timestamp).getTime()||0)-(new Date(a.timestamp).getTime()||0));
 return messages.slice(0,5);
}
function checkinHTML(checkin,error){
 const saved=['present','late'].includes(checkin?.status),blocked=!!checkin&&!saved;
 return '<section class="nt-checkin-first" aria-label="Teacher check-in"><span class="nt-checkin-symbol" aria-hidden="true">'+(saved?'✓':'○')+'</span><div><h2>Teacher Check-in</h2><p>'+esc(error?'Check-in status could not load. Refresh before trying again.':saved?(checkin.status==='late'?'Late · Checked in':'Present · Checked in'):blocked?'Attendance marked '+checkin.status+'. Contact your principal for a correction.':'Start your day by marking your own attendance.')+'</p>'+(saved&&checkin.checked_in_at?'<small>'+esc(dateTime(checkin.checked_in_at))+'</small>':'')+'</div>'+(!saved&&!blocked?'<button type="button" class="nt-btn primary" id="ntCheckIn" '+(error?'disabled':'')+'>Check in ✓</button>':saved?'<span class="nt-checkin-saved">Saved ✓</span>':'')+'</section>';
}
function periodBadge(p,run){
 if(window.NOOR_DASHBOARD_EXPERIENCE?.periodState){const label=window.NOOR_DASHBOARD_EXPERIENCE.teacherPeriodState(p,new Map(run?[[p.id,run]]:[]),get().school?.timezone);return{label,tone:label==='Complete'?'complete':label==='Live'?'current':'pending'};}
 if(run?.status==='done'||p.completed||p.progress_status==='completed')return{label:'Complete',tone:'complete'};
 if(run?.status==='ongoing'||p.progress_status==='ongoing'||p.schedule_status==='Scheduled now')return{label:'Live',tone:'current'};
 return{label:p.schedule_status==='Finished'?'Complete':'Pending',tone:p.schedule_status==='Finished'?'complete':'pending'};
}
function statusHTML(p,run){
 const badge=periodBadge(p,run),complete=badge.tone==='complete',active=badge.tone==='current';
 const controls='nt-period-actions-'+p.id;
 const topic=[p.lesson,p.topic].filter(Boolean).join(' · ');
 const icon=window.NOOR_UI_POLISH?.subjectGlyph(p.subject_name)||subjectIcon(p.subject_name);
 return '<article class="nt-period '+(complete?'complete':active?'ongoing':'pending')+'"><div class="nt-period-summary">'+
 '<div class="nt-period-num"><b>Period '+esc(p.period_number)+'</b><small>'+esc(prettyTime(p.start_time))+' – '+esc(prettyTime(p.end_time))+'</small></div>'+
 '<span class="nt-subject-icon subject-'+subjectVisual(p.subject_name).tone+'" aria-hidden="true">'+icon+'</span>'+
 '<div class="nt-subject"><b>'+esc(p.subject_name)+'</b><small>'+(window.NOOR_CLASS_VISUALS?.label(p.class_label)||esc(p.class_label))+(p.room_label?' · '+esc(p.room_label):'')+'</small>'+
 (topic?'<span class="nt-period-topic">'+esc(topic)+'</span>':'')+'</div>'+
 '<span class="nt-period-badge '+badge.tone+'">'+badge.label+'</span>'+
 '<button type="button" class="nt-period-expand" data-toggle-period="'+esc(p.id)+'" aria-expanded="false" aria-controls="'+esc(controls)+'" aria-label="Actions for Period '+esc(p.period_number)+'">'+(window.NOOR_UI_POLISH?.icon('chevron')||'⌄')+'</button></div>'+
 '<div class="nt-period-actions" id="'+esc(controls)+'" hidden>'+
 (!complete?'<button type="button" class="nt-btn small np-progress-button" '+(active?'':'hidden ')+((run?.status==='ongoing'||p.progress_status==='ongoing')?'data-complete-period':'data-start-period')+'="'+esc(p.id)+'">'+((run?.status==='ongoing'||p.progress_status==='ongoing')?'Mark Complete':'Start period')+'</button>':'')+
 '<button type="button" class="nt-btn small" data-edit-period="'+esc(p.id)+'">Edit period</button>'+
 (p.schedule_status?'<button type="button" class="nt-btn small" data-daily-period="'+esc(p.id)+'">Chapter / Topic</button>':'')+'</div></article>';
}
function periodSlotsHTML(periods,runs,defaults=[]){
 const max=Math.max(8,...defaults.map(p=>Number(p.period_number)||0),...periods.map(p=>Number(p.period_number)||0));
 const slots=Array.from({length:max},(_,i)=>{const p=periods.find(p=>Number(p.period_number)===i+1);return p?{...p,completed:periodBadge(p,runs.get(p.id)).tone==='complete',progress_status:p.progress_status}:{period_number:i+1};});
 const list=slots.map(p=>{if(p.id)return statusHTML(p,runs.get(p.id));const slot=defaults.find(d=>Number(d.period_number)===p.period_number);return '<article class="nt-period pending"><div class="nt-period-summary nt-period-unset"><div class="nt-period-num"><b>Period '+p.period_number+'</b>'+(slot?'<small>'+esc(prettyTime(slot.start_time))+' – '+esc(prettyTime(slot.end_time))+'</small>':'')+'</div><div class="nt-subject"><small>Not set</small></div><button class="nt-btn small" type="button" data-add-period="'+p.period_number+'">+ Set Period</button></div></article>';}).join('');
 const progress=window.NOOR_UI_POLISH?.rail(slots,max)??100*slots.filter(p=>p.completed).length/max;
 return '<div class="np-period-flow" style="--np-progress:'+progress.toFixed(1)+'%">'+list+'</div>';
}
function weeklyTimetableHTML(periods){
 const sorted=[...periods].filter(p=>p.approval_status==='approved').sort((a,b)=>a.weekday-b.weekday||String(a.start_time).localeCompare(String(b.start_time)));
 const content=sorted.map(p=>'<div class="nt-weekly-item"><span class="nt-weekly-day">'+esc(days[p.weekday]?.slice(0,3)||'Day')+'</span><span class="nt-weekly-subject-icon subject-'+subjectVisual(p.subject_name).tone+'">'+subjectIcon(p.subject_name)+'</span><span class="nt-weekly-name"><b>'+esc(p.subject_name)+'</b><small>'+esc(p.class_label||'Class')+' · '+esc(prettyTime(p.start_time))+'–'+esc(prettyTime(p.end_time))+'</small></span><button type="button" class="nt-btn small" data-edit-period="'+esc(p.id)+'">Edit</button></div>').join('')||'<p class="nt-muted">No periods saved yet. Create a period above.</p>';
 return '<details class="nt-weekly"><summary>▦ My full weekly timetable <span class="nt-pill">'+sorted.length+' periods</span><span class="nt-weekly-chevron">⌄</span></summary><div class="nt-weekly-content">'+content+'</div></details>';
}
function activityHtml(items){
 if(!items.length)return '<p class="nt-empty">No recent activity has been recorded yet.</p>';
 return items.map(x=>'<div class="nt-activity-row"><span class="nt-round" style="height:35px;width:35px;font-size:15px">'+esc(x.icon)+'</span><div><strong>'+esc(x.title)+'</strong><small>'+esc(x.sub)+'</small></div><span class="nt-time">'+esc(dateTime(x.timestamp))+'</span></div>').join('');
}
async function render(){
 const app=get(),wrapper=root();
 if(!isTeacher()||!wrapper)return;if(rendering){rerender=true;return;}
 window.NOOR_SHARED_TIMETABLE?.subscribe();
 const version=++renderId;
 const workspace=document.getElementById('workspace');
 if(workspace?.classList.contains('hidden'))return;
 rendering=true;workspace.classList.add('noor-teacher-activated');workspace.classList.toggle('noor-teacher-handset',Boolean((navigator.maxTouchPoints>0||'ontouchstart' in window)&&Math.min(screen.width,screen.height)<=650));
 wrapper.innerHTML='<div class="noor-t4"><div class="nt-head"><div><h1>'+esc(app.school?.name||'School')+' · Teacher Dashboard</h1></div></div><div class="nt-card"><p class="nt-muted">Loading your school data securely…</p></div></div>';
 try{
 const school=app.schoolId,uid=app.user.id,db=app.db,weekday=window.NOOR_SHARED_TIMETABLE?.current()?window.NOOR_SHARED_TIMETABLE.weekday():new Date().getDay();
 const result=window.NOOR_TEACHER_DATA?.current()?await window.NOOR_TEACHER_DATA.load():Object.fromEntries((await Promise.all([
 db.from('noor_teacher_profile_details').select('*').eq('school_id',school).eq('teacher_id',uid).maybeSingle(),
 window.NOOR_SHARED_TIMETABLE?.current()?window.NOOR_SHARED_TIMETABLE.load():db.from('noor_teacher_periods').select('id,period_number,weekday,start_time,end_time,subject_name,class_label,approval_status,block_type,class_id,section_id').eq('school_id',school).eq('teacher_id',uid).order('weekday').order('start_time').limit(200),
 db.from('noor_teacher_period_runs').select('id,period_id,status,started_at,finished_at').eq('school_id',school).eq('teacher_id',uid).eq('class_date',today()),
 db.from('noor_staff_attendance').select('id,status,checked_in_at').eq('school_id',school).eq('teacher_id',uid).eq('attendance_date',today()).maybeSingle(),
 db.from('task_assignees').select('task_id,status').eq('school_id',school).eq('assignee_id',uid).limit(40),
 db.from('noor_teacher_tasks').select('id,title,status,due_date').eq('school_id',school).eq('teacher_id',uid).order('due_date').limit(12),
 db.from('school_notices').select('id,title,created_at,body,target_roles').eq('school_id',school).eq('is_active',true).order('created_at',{ascending:false}).limit(15),
 db.from('calendar_events').select('id,title,starts_at,teacher_id,target_roles,event_type').eq('school_id',school).gte('starts_at',new Date().toISOString()).order('starts_at').limit(15),
 db.from('teacher_assignments').select('class_id,section_id,subject_id').eq('school_id',school).eq('teacher_id',uid).eq('is_active',true),
 db.from('school_memberships').select('employee_id,joined_at').eq('school_id',school).eq('user_id',uid).eq('status','active').maybeSingle()
 ])).map((value,i)=>[['extra','periods','runs','checkin','assignees','personal','notices','calendar','assignment','membership'][i],value]));
 const {extra,periods,runs,checkin,assignees,personal,notices,calendar,assignment,membership}=result;
 if(version!==renderId)return;
 if([extra.error,periods.error,runs.error,checkin.error,assignees.error,personal.error,notices.error,calendar.error,assignment.error].some(Boolean)){
 console.warn('Teacher dashboard partial data read denied:',[extra.error,periods.error,runs.error,checkin.error,assignees.error,personal.error,notices.error,calendar.error,assignment.error].filter(Boolean));
 }
 let tasks=[];
 if(assignees.data?.length){
 const ids=[...new Set(assignees.data.map(x=>x.task_id))];
 const r=await db.from('school_tasks').select('id,title,due_at,priority,status').eq('school_id',school).in('id',ids).limit(40);
 tasks=r.data||[];
 }
 if(version!==renderId)return;
 let avatar=app.profile.avatar_url||'';
 if(!avatar&&app.profile.avatar_path){const r=await db.storage.from('student-photos').createSignedUrl(app.profile.avatar_path,900);avatar=r.data?.signedUrl||''}
 const ownPeriods=periods.data||[];if(window.NOOR_SHARED_TIMETABLE?.current())selectedWeekday=weekday;if(selectedWeekday===null)selectedWeekday=ownPeriods.some(p=>p.weekday===weekday)?weekday:(ownPeriods[0]?.weekday??weekday);
 const details={...(extra.data||{}),employee_code:extra.data?.employee_code||membership.data?.employee_id||'',joined_on:extra.data?.joined_on||membership.data?.joined_at?.slice(0,10)||''},allPeriods=periods.data||[],allRuns=runs.data||[],approved=allPeriods.filter(x=>x.weekday===selectedWeekday&&x.approval_status==='approved'),runByPeriod=new Map(allRuns.map(x=>[x.period_id,x])),complete=approved.filter(x=>runByPeriod.get(x.id)?.status==='done').length;
 const validNotices=(notices.data||[]).filter(x=>!x.target_roles?.length||x.target_roles.includes('teacher')||x.target_roles.includes('all'));
 const events=(calendar.data||[]).filter(x=>!x.teacher_id||x.teacher_id===uid).filter(x=>!x.target_roles?.length||x.target_roles.includes('teacher')||x.target_roles.includes('all'));
 const now=window.NOOR_DASHBOARD_EXPERIENCE.clock(app.school?.timezone).time;
 const todayPeriods=allPeriods.filter(x=>x.weekday===weekday&&x.approval_status==='approved');
 const currentPeriod=window.NOOR_DASHBOARD_EXPERIENCE.runningPeriods(todayPeriods,runByPeriod,app.school?.timezone)[0];
 const name=app.profile.full_name||'Teacher',initials=name.split(/\s+/).slice(0,2).map(v=>v[0]||'').join('').toUpperCase();
 current={day:window.NOOR_SHARED_TIMETABLE.schoolDay(app.school?.timezone),details,periods:allPeriods,runs:allRuns,checkin:checkin.data,assignments:assignment.data||[],notices:validNotices,events,avatar};
 const rejectedToday=allPeriods.filter(x=>x.weekday===weekday&&x.approval_status==='rejected');
 const staff=['present','late'].includes(checkin.data?.status);
 const taskStatus=new Map((assignees.data||[]).map(x=>[x.task_id,x.status]));
 const activities=logActivity(allRuns,approved,checkin.data,validNotices);
 const assignedTasks=tasks.filter(x=>taskStatus.get(x.id)!=='completed'&&taskStatus.get(x.id)!=='done');
 wrapper.innerHTML='<div class="noor-t4">'+checkinHTML(checkin.data,checkin.error)+
 '<div class="nt-head"><div><h1>'+esc(app.school?.name||app.profile.school_name_submitted||'School')+' · Teacher Dashboard</h1><p class="nt-greeting">'+window.NOOR_DASHBOARD_EXPERIENCE.greeting(name)+'</p><time class="nt-dashboard-date" datetime="'+esc(window.NOOR_SHARED_TIMETABLE?.schoolDay(app.school?.timezone)||today())+'">'+esc(new Date().toLocaleDateString('en-IN',{timeZone:app.school?.timezone||'Asia/Kolkata',weekday:'long',day:'numeric',month:'long',year:'numeric'}))+'</time></div></div>'+
 '<section class="nt-card nt-profile nt-identity-compact" id="ntTeacherIdentity"><div class="nt-photo-column"><div class="nt-photo">'+(avatar?'<img src="'+esc(avatar)+'" alt="Teacher profile photograph">':esc(initials))+'</div></div>'+
 '<div class="nt-identity-body"><div class="nt-person-head">'+window.NOOR_DASHBOARD_EXPERIENCE.brand()+'<h2>'+esc(name)+'</h2><div class="nt-row" style="gap:6px"><span class="nt-pill">Teacher</span></div></div>'+
 '<div class="nt-profile-grid">'+det('Qualification:',details.qualification||app.profile.education)+
 det('Class teacher:',app.profile.requested_class_name||app.profile.class_label||'Not assigned')+
 det('Section:',app.profile.requested_section_name||'Not assigned')+'</div></div>'+
 (window.NOOR_DAILY_QUOTES?.header('teacher')||'')+'</section>'+
 '<section class="nt-class-summary" id="ntClassSummary" aria-label="Today’s class attendance" aria-live="polite"><p>Loading attendance…</p></section>'+
 window.NOOR_DASHBOARD_EXPERIENCE.teacherFocus(todayPeriods,runByPeriod,app.school?.timezone)+
 '<div class="nt-columns"><div><section class="nt-card"><div class="nt-card-head"><div><span class="nt-icon">▣</span><h2>My Period Schedule</h2><time class="nt-schedule-day">'+esc(new Date().toLocaleDateString('en-IN',{weekday:'long',timeZone:app.school?.timezone||'Asia/Kolkata'}))+'</time></div><button class="nt-btn" data-link="schedules">Manage periods</button></div>'+
 '<div class="nt-timeline">'+periodSlotsHTML(approved,runByPeriod,result.slots||[])+'</div>'+
 '<div class="nt-review-requests">'+
 (rejectedToday.length?'<p class="nt-muted">Review unavailable periods: '+rejectedToday.map(x=>esc(x.subject_name)).join(' · ')+'</p>':'')+
 '</div>'+
 '</section></div>'+
 '<div><section class="nt-card"><div class="nt-card-head"><div><span class="nt-icon">▣</span><h2>Today\'s Status</h2></div><span class="nt-pill done"><span class="nt-pulse"></span> School data</span></div>'+
 '<div class="nt-status-list"><div class="nt-status-box '+(staff?'good':'')+'"><span class="nt-round">'+(staff?'✓':'○')+'</span><div><b>'+ (staff?(checkin.data.status==='late'?'Late · Checked in':'Present · Checked in'):'Not checked in')+'</b><small>'+ (staff?esc(dateTime(checkin.data.checked_in_at)):'Mark your attendance for today')+'</small></div>'+
 ''+'</div>'+
 '<div class="nt-status-box" id="ntCurrentPeriodStatus"><span class="nt-round">▦</span><div><b>'+(currentPeriod?'Period '+esc(currentPeriod.period_number)+' · '+esc(currentPeriod.subject_name):'No current period')+'</b><small>'+(currentPeriod?esc(currentPeriod.class_label)+' · '+esc(prettyTime(currentPeriod.start_time)):'Your approved schedule is shown on the left')+'</small></div></div>'+
 '<div class="nt-status-box"><span class="nt-round">◉</span><div><b>Principal activity view</b><small id="ntLiveStatus">Today\'s class activity and check-in are saved to the school database.</small></div></div></div></section>'+'<section class="nt-card"><div class="nt-card-head"><div><h2>Quick Actions</h2></div></div><div class="nt-3d-quick-grid nt-refined-actions"><button type="button" class="nt-3d-quick-btn" data-action="learning-hub"><span class="nt-quick-icon notes" aria-hidden="true">'+(window.NOOR_UI_POLISH?.icon('notes')||'')+'</span><span class="nt-quick-text"><b>Assignments &amp; Smart Notes</b><small>Choose what to publish</small></span></button><button type="button" class="nt-3d-quick-btn" data-link="weekly-plan"><span class="nt-quick-icon calendar" aria-hidden="true">'+(window.NOOR_UI_POLISH?.icon('calendar')||'')+'</span><span class="nt-quick-text"><b>Weekly Planner</b><small>Prepare your week</small></span></button><button type="button" class="nt-3d-quick-btn" data-link="today-note"><span class="nt-quick-icon notes" aria-hidden="true">'+(window.NOOR_UI_POLISH?.icon('notes')||'')+'</span><span class="nt-quick-text"><b>Today Notes</b><small>Share today’s classwork</small></span></button></div></section>'+
 '<section class="nt-card"><div class="nt-card-head"><div><span class="nt-icon">✦</span><h2>Notices & Messages</h2></div><button class="nt-btn small" data-link="notices">View all</button></div>'+
 (validNotices.slice(0,3).map(x=>'<button type="button" class="nt-event" style="width:100%;text-align:left;background:none;border:0" data-link="notices"><span class="nt-round">▤</span><span><b>'+esc(x.title)+'</b><small>'+esc(formatDate(x.created_at))+'</small></span><span class="nt-arrow">›</span></button>').join('')||'<p class="nt-muted">No school notices for teachers yet.</p>')+
 '<button type="button" class="nt-event" style="width:100%;text-align:left;background:none;border:0" data-link="notifications"><span class="nt-round">✧</span><span><b>School messages</b><small>View tasks and communication</small></span><span class="nt-arrow">›</span></button></section>'+
 '<section class="nt-card"><div class="nt-card-head"><div><span class="nt-icon">✓</span><h2>Principal Tasks</h2></div><button class="nt-btn small" data-link="weekly-plan">Weekly plan</button></div>'+
 (assignedTasks.slice(0,3).map(x=>'<div class="nt-event"><span class="nt-round">▤</span><span><b>'+esc(x.title)+'</b><small>'+esc(x.due_at?formatDate(x.due_at):'No due date')+' · '+esc(taskStatus.get(x.id)||x.status||'assigned')+'</small></span></div>').join('')||'<p class="nt-muted">No pending Principal tasks.</p>')+'</section></div></div>'+
 '<section class="nt-card nt-attendance"><div class="nt-card-head"><div><span class="nt-icon">♟</span><h2>Student Attendance</h2></div><button class="nt-btn" data-link="attendance">View Full Attendance →</button></div><div id="ntAttendanceEmbed" class="nt-attendance-register-preview"><div class="nt-attendance-symbol">✓</div><div><b>Open your attendance register</b><p>Choose a real class and section; save marks to the school database. Offline entries require syncing.</p></div><button class="nt-btn primary" data-action="take-attendance">Open Register ↗</button></div></section>'+
 '<section class="nt-card"><div class="nt-card-head"><div><span class="nt-icon">◷</span><h2>Recent Activity</h2></div><button class="nt-btn small" data-link="calendar">School Calendar</button></div><div class="nt-activity">'+activityHtml(activities)+'</div></section>'+
 '<input id="ntHiddenPhoto" type="file" accept="image/jpeg,image/png,image/webp" hidden></div>';
 const readErrors=[extra.error,periods.error,runs.error,checkin.error,assignees.error,personal.error,notices.error,calendar.error,assignment.error,membership.error].filter(Boolean);
 if(readErrors.length){const warning=document.createElement('p');warning.className='nt-followup';warning.textContent='Some school records could not be loaded. Check your account permissions or connection and try again.';wrapper.querySelector('.nt-checkin-first')?.insertAdjacentElement('afterend',warning);}
 const dash=wrapper.querySelector('.noor-t4'),profileNode=dash?.querySelector('.nt-profile');

 // Reference layout: timetable on the left, status and compact actions on the right.
 const timetable=dash?.querySelector('.nt-timeline')?.closest('.nt-card');
 const statusCard=dash?.querySelector('.nt-status-list')?.closest('.nt-card');
 const quickCard=dash?.querySelector('.nt-refined-actions')?.closest('.nt-card');
 const workspaceGrid=document.createElement('section');workspaceGrid.className='nt-reference-workspace';workspaceGrid.setAttribute('aria-label','Daily teaching workspace');
 const rail=document.createElement('aside');rail.className='nt-reference-rail';
 if(timetable)workspaceGrid.append(timetable);workspaceGrid.append(rail);
 if(statusCard)rail.append(statusCard);
 if(quickCard)rail.append(quickCard);
 const classSummary=dash?.querySelector('#ntClassSummary');
 (dash?.querySelector('.noor-current-card')||classSummary||profileNode)?.insertAdjacentElement('afterend',workspaceGrid);
 const oldColumns=dash?.querySelector('.nt-columns');if(oldColumns){for(const col of [...oldColumns.children])if(!col.children.length)col.remove();oldColumns.classList.add('nt-secondary-grid');}
 current.assignedTasks=assignedTasks;
 wrapper.onclick=onClick; // Replace handler on each render; avoid duplicate clicks/period submissions.
 $('#ntHiddenPhoto').onchange=uploadPhoto;
 if($('#ntPeriodDay'))$('#ntPeriodDay').onchange=e=>{selectedWeekday=Number(e.target.value);render();};
 if(window.NOOR_TEACHER_ATTENDANCE_VIEW&&window.NOOR_ACCOUNT_CONTEXT?.enabled())window.NOOR_TEACHER_ATTENDANCE_VIEW.summary(dash.querySelector('#ntClassSummary')).catch(()=>{});
 window.NOOR_UI_POLISH?.decorateContent(wrapper);

 window.NOOR_TEACHER_DATA?.syncHeader();
 setLive();
 initTeacherQuotes();
 window.NOOR_LIVE_ANALYTICS?.decorate();
 }catch(err){console.error('NOOR Teacher Dashboard:',err);if(root())root().innerHTML='<div class="noor-t4"><div class="nt-card"><h2>Teacher workspace unavailable</h2><p>'+esc(err?.message||'Please try again.')+'</p><button class="nt-btn primary" id="ntReload">Retry</button></div></div>';const retry=$('#ntReload');if(retry)retry.onclick=render}
 finally{rendering=false;if(rerender){rerender=false;queueMicrotask(render);}}
}
function onClick(e){
 const b=e.target.closest('button');if(!b||!b.closest('.noor-t4'))return;
 if(b.dataset.togglePeriod){const panel=document.getElementById(b.getAttribute('aria-controls'));if(panel){panel.hidden=!panel.hidden;b.setAttribute('aria-expanded',String(!panel.hidden));}return;}
  if(b.dataset.addPeriod){window.NOOR_SHARED_TIMETABLE.openEditor(null,{period_number:Number(b.dataset.addPeriod)});return;}
 if(b.dataset.dailyPeriod){window.NOOR_SHARED_TIMETABLE.openDaily(current.periods.find(p=>p.id===b.dataset.dailyPeriod));return;}
 if(b.dataset.action==='learning-hub'){
  document.getElementById('ntLearningChoice')?.remove();
  const dlg=document.createElement('dialog');dlg.id='ntLearningChoice';dlg.className='nt-learning-choice';
  dlg.innerHTML='<div class="nt-choice-head"><h2>Assignments &amp; Smart Notes</h2><button type="button" data-close aria-label="Close">×</button></div><p>What would you like to prepare for your class?</p><div class="nt-choice-grid"><button type="button" data-target="teaching"><span>▤</span><b>Smart Notes</b><small>Publish notes to my class</small></button><button type="button" data-target="paper-generator"><span>☑</span><b>Assignments</b><small>Create &amp; publish assignments</small></button></div>';
  document.body.append(dlg);dlg.addEventListener('close',()=>dlg.remove());dlg.querySelector('[data-close]').onclick=()=>dlg.close();dlg.querySelectorAll('[data-target]').forEach(x=>x.onclick=()=>{const view=x.dataset.target;dlg.close();openView(view);});dlg.showModal();return;
 }
 if(b.dataset.action==='create-assignment'){openPaper();setTimeout(()=>{const form=document.getElementById('ppForm');if(!form)return;const t=document.getElementById('ppType');if(t)t.value='assignment';document.getElementById('ppQuestions')?.focus();},0);return;} if(b.dataset.action==='take-attendance'){openView('attendance');return;} if(b.dataset.action==='upload-resource'){openView('teaching');return;} if(b.dataset.link){if(b.dataset.link==='paper-generator')openPaper();else if(b.dataset.link==='edit-timetable')showPeriodEditor(null);else if(b.dataset.link==='calendar'||b.dataset.link==='school-calendar')openCalendar();else openView(b.dataset.link);return;}
 if(b.dataset.action==='open-teaching-diary'){const advanced=$('.nt-advanced-details');if(advanced)advanced.open=true;const first=$('#ntiPeriods [data-nti-log]');if(first)first.click();else openView('daily-report');return;}
 if(b.dataset.action==='open-learning-gaps'){const advanced=$('.nt-advanced-details');if(advanced){advanced.open=true;requestAnimationFrame(()=>{($('#ntiGaps')||advanced).scrollIntoView({behavior:'smooth',block:'start'})});}return;}
 if(b.id==='ntEditProfile'){showProfileEditor();return;}
 if(b.id==='ntChangePhoto'){$('#ntHiddenPhoto')?.click();return}
 if(b.id==='ntEditTimetable'){showPeriodEditor(null);return}
 if(b.dataset.editPeriod){const ownPeriod=current?.periods.find(x=>x.id===b.dataset.editPeriod);if(ownPeriod)showPeriodEditor(ownPeriod);return}
 if(b.dataset.startPeriod){updateRun(b.dataset.startPeriod,'ongoing',b);return}
 if(b.dataset.completePeriod){updateRun(b.dataset.completePeriod,'done',b);return}
 if(b.id==='ntCheckIn'){checkIn(b);return}
 if(b.id==='ntTogglePlanner'){const p=document.getElementById('ntTeacherPlanners');if(p)p.style.display=p.style.display==='none'?'block':'none';return}
 if(b.id==='ntNewTaskBtn'){showNewTaskModal();return}
 if(b.dataset.toggleTask){toggleTaskStatus(b.dataset.toggleTask,b);return}
}
async function updateRun(periodId,status,b){
 const app=get(),p=current?.periods.find(x=>x.id===periodId&&Number(x.weekday)===window.NOOR_DASHBOARD_EXPERIENCE.clock(app.school?.timezone).weekday);
 if(!p||p.approval_status!=='approved')return notify('Only today’s approved timetable periods can be marked.','error');
 const state=window.NOOR_DASHBOARD_EXPERIENCE.teacherPeriodState(p,new Map((current.runs||[]).map(r=>[r.period_id,r])),app.school?.timezone);if(state!=='Live')return notify('This period is not available for a progress update.','error');
 b.disabled=true;
 try{
 if(window.NOOR_SHARED_TIMETABLE?.current()){await window.NOOR_SHARED_TIMETABLE.setProgress(p,status==='done'?'completed':'ongoing');notify(status==='done'?'Period finished for today.':'Period in progress.');await render();return;}
 const record=current.runs.find(x=>x.period_id===periodId);
 if(record?.status==='done')return;
 const now=new Date().toISOString();
 const row={school_id:app.schoolId,teacher_id:app.user.id,period_id:periodId,class_date:today(),status,started_at:now,finished_at:status==='done'?now:null};
 const r=record?await app.db.from('noor_teacher_period_runs').update({status,finished_at:status==='done'?now:null}).eq('school_id',app.schoolId).eq('teacher_id',app.user.id).eq('id',record.id):
 await app.db.from('noor_teacher_period_runs').insert(row);
 if(r.error)throw r.error;notify(status==='done'?'✓ Period completed for today.':'Class started for today.');
 await render();
 }catch(err){notify(err.message||'Could not record class.','error')}finally{b.disabled=false}
}
async function checkIn(b){
 const a=get();b.disabled=true;
 try{
 if(window.NOOR_TEACHER_DATA?.current()){const saved=await window.NOOR_TEACHER_DATA.checkIn();notify(['present','late'].includes(saved.status)?(saved.status==='late'?'Late — check-in saved.':'Present — check-in saved.'):'Your attendance was already marked '+saved.status+'. Contact your principal.');await render();return;}
 const row={school_id:a.schoolId,teacher_id:a.user.id,attendance_date:today(),status:'present',checked_in_at:new Date().toISOString()};
 const r=await a.db.from('noor_staff_attendance').insert(row);
 if(r.error?.code==='23505'){notify('Already checked in today.');}else if(r.error)throw r.error;else notify('Staff check-in recorded.');await render();
 }catch(e){notify('Check-in failed: '+e.message,'error')}finally{b.disabled=false}
}
function modal(title,body,onSubmit){
 const wrap=document.createElement('div');wrap.className='nt4-overlay';wrap.setAttribute('role','presentation');
 wrap.innerHTML='<div class="nt4-dialog" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="nt-row" style="justify-content:space-between"><div><h2>'+esc(title)+'</h2><p>Changes are saved securely to your school account.</p></div><button type="button" class="secondary" data-close aria-label="Close">✕</button></div><form>'+body+'<p class="nt4-feedback" role="status" id="ntDialogFeedback"></p><div class="nt4-actions"><button type="button" class="secondary" data-close>Cancel</button><button type="submit">Save Changes</button></div></form></div>';
 document.body.append(wrap);
 const close=()=>wrap.remove();
 wrap.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);
 wrap.addEventListener('click',e=>{if(e.target===wrap)close()});
 const form=wrap.querySelector('form');form.onsubmit=async ev=>{ev.preventDefault();const button=form.querySelector('[type=submit]');button.disabled=true;try{await onSubmit(form);close();await render()}catch(err){wrap.querySelector('#ntDialogFeedback').textContent=err?.message||'Could not save changes.';button.disabled=false}};
 setTimeout(()=>form.querySelector('input,select,textarea')?.focus(),10);
 return wrap;
}
function field(label,name,value,type='text',extra=''){
 return '<label>'+esc(label)+'<input name="'+esc(name)+'" type="'+esc(type)+'" '+extra+' value="'+esc(value??'')+'"></label>';
}
function showProfileEditor(){
 const p=get().profile,d=current?.details||{};
 const inputs=field('Full Name','full_name',p.full_name,'text','required maxlength="130"')+
 field('Email','email',p.email||get().user.email,'email','required')+
 field('Location','city_or_area',p.city_or_area||get().user?.user_metadata?.noor_contact?.location,'text','maxlength="200"')+
 field('Mobile Number','mobile_number',p.mobile_number,'tel','maxlength="25"')+
 field('Joining date','joined_on',d.joined_on,'date')+
 field('Date of birth','date_of_birth',d.date_of_birth,'date')+
 field('Qualification','qualification',d.qualification,'text','maxlength="240"')+
 '<label class="nt4-span">Address<textarea name="address" maxlength="500">'+esc(d.address||'')+'</textarea></label>'+
 (window.NOOR_PROFILE_GROUPS?.markup()||'')+
 '<p class="nt4-span">Change your photo in the Profile photo section of Settings.</p>';
 const editor=modal('Edit Teacher Profile',inputs,async f=>{
 const a=get(),val=name=>String(f.elements[name]?.value||'').trim();
 if(!val('full_name'))throw Error('Full name cannot be empty.');
 if(window.NOOR_TEACHER_DATA?.current()){const message=await window.NOOR_TEACHER_DATA.saveProfile(Object.fromEntries(new FormData(f)));notify(message||'Teacher profile saved.');return;}
 const first=await a.db.from('profiles').update({full_name:val('full_name'),mobile_number:val('mobile_number')||null}).eq('id',a.user.id).eq('school_id',a.schoolId).select('id,full_name,mobile_number').single();
 if(first.error)throw first.error;
 a.profile.full_name=first.data.full_name;a.profile.mobile_number=first.data.mobile_number;
 const row={school_id:a.schoolId,teacher_id:a.user.id,employee_code:val('employee_code')||null,joined_on:val('joined_on')||null,date_of_birth:val('date_of_birth')||null,qualification:val('qualification')||null,address:val('address')||null,updated_at:new Date().toISOString()};
 const r=await a.db.from('noor_teacher_profile_details').upsert(row,{onConflict:'school_id,teacher_id'});
 if(r.error)throw r.error;const top=document.getElementById('topName');if(top)top.textContent=a.profile.full_name;notify('Teacher profile updated.');
 });
 window.NOOR_PROFILE_GROUPS?.load(editor.querySelector('form'));
}
async function uploadPhoto(e){
 const file=e.target.files?.[0],a=get();if(!file)return;
 try{
  const accountId=a.user?.id;
  const saved=await window.NOOR_AVATAR_SAFE.uploadOwn({client:a.db,userId:accountId,profile:a.profile,schoolId:a.schoolId,file,backend:window.NOOR_SHARED_TIMETABLE?.current()?'v2':'legacy'});
  a.profile.avatar_url=saved.avatar_url;if(window.NOOR_SHARED_TIMETABLE?.current())a.profile.avatar_reference=saved.stored_reference;
  window.NOOR_TEACHER_DATA?.syncHeader();
  notify('Your own profile photo has been updated.','success');
  await render();
 }catch(err){notify('Photo could not be updated: '+err.message,'error')}
 finally{e.target.value=''}
}

async function showPeriodEditor(p){
 if(window.NOOR_SHARED_TIMETABLE?.current()){return p?window.NOOR_SHARED_TIMETABLE.openEditor(p):window.NOOR_SHARED_TIMETABLE.open();}
 const app=get(),db=app.db,accountId=app.user?.id,schoolId=app.schoolId;
 try{
  if(!isTeacher())throw Error('Sign in as an active teacher to edit your timetable.');
  if(p && !current?.periods?.some(row=>row.id===p.id))throw Error('This period is no longer available. Refresh your timetable.');
  // Teachers can plan their own periods using REAL school classes and sections.
  // Never fabricate a Class 1–10 list: the principal's school structure is authoritative.
  const cs=await db.from('classes').select('id,name').eq('school_id',app.schoolId).eq('is_active',true).order('sort_order').limit(200);
  if(cs.error)throw cs.error;
  const allClasses=cs.data||[];
  if(!allClasses.length)return notify('No school classes exist yet. Create a real class first in School Management.','error');
  const ids=allClasses.map(c=>c.id);
  const ss=await db.from('sections').select('id,class_id,name').in('class_id',ids).eq('is_active',true);
  if(ss.error)throw ss.error;
  const sections=ss.data||[],options=[];
  for(const c of allClasses){
    const selected=sections.filter(x=>x.class_id===c.id);
    for(const sec of selected.length?selected:[null]){
      options.push({class_id:c.id,section_id:sec?.id||null,subject_name:'',class_label:c.name+(sec?' · Section '+sec.name:'')});
    }
  }
  const needsClass=p && !options.some(x=>x.class_id===p.class_id && x.section_id===(p.section_id||null));
  const daysHTML=days.map((d,i)=>'<option value="'+i+'" '+(Number(p?.weekday??new Date().getDay())===i?'selected':'')+'>'+d+'</option>').join('');
  const kinds=['class','break','lunch'].map(x=>'<option value="'+x+'" '+((p?.block_type||'class')===x?'selected':'')+'>'+x+'</option>').join('');
  let selected=options.findIndex(x=>x.class_id===p?.class_id&&x.section_id===(p?.section_id||null));
  if(selected<0)selected=0;
  const choices=(needsClass?'<option value="" selected disabled>Choose an active class and section</option>':'')+options.map((x,i)=>'<option value="'+i+'" '+(!needsClass&&i===selected?'selected':'')+'>'+esc(x.class_label)+(x.subject_name?' - '+esc(x.subject_name):'')+'</option>').join('');
  const body='<label>Day of week<select name="weekday">'+daysHTML+'</select></label>'+
    field('Period number','period_number',p?.period_number||1,'number','min="1" max="15" required')+
    field('Start time','start_time',fmt(p?.start_time||'09:00'),'time','required')+
    field('End time','end_time',fmt(p?.end_time||'09:45'),'time','required')+
    '<label>Block type<select name="block_type">'+kinds+'</select></label>'+
    '<label>School Class & Section<select name="context_index" required>'+choices+'</select></label>'+
    '<label class="nt4-subject-label">Subject<div class="nt4-subject-entry"><span class="nt4-subject-badge" id="ntSubjectIcon" role="img" aria-label="Subject icon">📖</span><input name="subject_name" type="text" required maxlength="80" value="'+esc(p?.subject_name||options[selected]?.subject_name||'')+'" autocomplete="off" spellcheck="true" placeholder="Subject name"></div></label>'+
    '<p class="nt4-span nt-muted">You can edit your own timetable. It uses existing school classes and sections. Student attendance remains subject to school access permissions.</p>';
  const modalNode=modal(p?'Edit my period':'Add my period',body,async form=>{
    const val=k=>String(form.elements[k]?.value||'').trim(),context=val('context_index')===''?null:options[Number(val('context_index'))];
    if(get().user?.id!==accountId||get().schoolId!==schoolId)throw Error('Your account changed. Reopen the timetable.');
    await window.NOOR_AVATAR_SAFE.ownUser(db,accountId);
    if(!context?.class_id)throw Error('Choose an existing class and section.');
    const periodNumber=Number(val('period_number'));
    if(!Number.isInteger(periodNumber)||periodNumber<1||periodNumber>15)throw Error('Period number must be a whole number from 1 to 15.');
    if(!val('subject_name'))throw Error('Subject is required.');
    if(val('start_time')>=val('end_time'))throw Error('End time must be later than start time.');
    const values={
      weekday:Number(val('weekday')),
      period_number:Number(val('period_number')),
      start_time:val('start_time'),
      end_time:val('end_time'),
      block_type:val('block_type'),
      class_id:context.class_id,
      section_id:context.section_id,
      class_label:context.class_label,
      subject_name:val('subject_name')||context.subject_name||'General',
      approval_status:'approved'
    };
    const result=p?await db.from('noor_teacher_periods').update(values).eq('id',p.id).eq('school_id',app.schoolId).eq('teacher_id',app.user.id).select('id,approval_status'):
      await db.from('noor_teacher_periods').insert({...values,school_id:app.schoolId,teacher_id:app.user.id,status:'upcoming'}).select('id,approval_status');
    if(result.error)throw new Error('Period not saved: '+result.error.message);
    if(get().user?.id!==accountId||get().schoolId!==schoolId)throw Error('Your account changed. Reopen the timetable to see its saved state.');
    if(!result.data?.length)throw new Error('No period was saved: your school database may still need the teacher self-timetable policy.');
    notify(p?'Your own period was updated.':'Your period was added to the school timetable.','success');
  });
  const subjectInput=modalNode.querySelector('[name="subject_name"]'),icon=modalNode.querySelector('#ntSubjectIcon');
  const updateIcon=()=>{const visual=subjectVisual(subjectInput.value);icon.textContent=visual.icon+(visual.matched?'':' '+(visual.initials||''));icon.className='nt4-subject-badge subject-'+visual.tone;icon.style.setProperty('--subject-hue',String(visual.hue));icon.setAttribute('aria-label',visual.title);};
  subjectInput.addEventListener('input',updateIcon);
  updateIcon();
 }catch(err){notify('Timetable request failed: '+(err?.message||'Try again.'),'error')}
}
function openPaper(){
 // Create the view before routing so openView can activate it normally.
 if(!document.getElementById('view-paper-generator')){const v=document.createElement('section');v.id='view-paper-generator';v.className='view';document.querySelector('#workspace .content')?.append(v);}
 openView('paper-generator');
}
async function openCalendar(){openView('school-calendar');}
async function renderCalendar(){
 if(!isTeacher())return;let v=document.getElementById('view-teacher-calendar');if(!v)return;
 v.innerHTML='<div class="noor-t4"><div class="nt-head"><div><span class="nt-kicker">NOOR SCHOOL</span><h1>School Calendar</h1></div><button class="nt-btn" id="ntCalBack">← Dashboard</button></div><div class="nt-card"><h2>Upcoming school events</h2><div id="ntCalItems"><p class="nt-muted">Loading school events…</p></div></div></div>';
 v.querySelector('#ntCalBack').onclick=()=>openView('overview');
 const r=await get().db.from('calendar_events').select('title,starts_at,description,event_type,teacher_id,target_roles').eq('school_id',get().schoolId).gte('starts_at',new Date().toISOString()).order('starts_at').limit(100);
 if(r.error){v.querySelector('#ntCalItems').textContent=r.error.message;return}
 const rows=(r.data||[]).filter(x=>!x.teacher_id||x.teacher_id===get().user.id).filter(x=>!x.target_roles?.length||x.target_roles.includes('teacher')||x.target_roles.includes('all'));
 v.querySelector('#ntCalItems').innerHTML=rows.length?rows.map(x=>'<div class="nt-event"><span class="nt-round">▣</span><div><b>'+esc(x.title)+'</b><small>'+esc(dateTime(x.starts_at))+' · '+esc(x.event_type||'School event')+'</small><p class="nt-muted">'+esc(x.description||'')+'</p></div></div>').join(''):'<p class="nt-empty">No upcoming school calendar events.</p>';
}
window.addEventListener('noor:period-clock',()=>{
 if(document.hidden||!root()?.classList.contains('active')||!current)return;if(current.day!==window.NOOR_SHARED_TIMETABLE.schoolDay(get().school?.timezone)){render();return;}
 const focus=root().querySelector('.noor-current-card'),runs=new Map((current.runs||[]).map(r=>[r.period_id,r]));
 if(focus)focus.outerHTML=window.NOOR_DASHBOARD_EXPERIENCE.teacherFocus(current.periods||[],runs,get().school?.timezone);
 const livePeriod=window.NOOR_DASHBOARD_EXPERIENCE.runningPeriods(current.periods||[],runs,get().school?.timezone)[0],status=root().querySelector('#ntCurrentPeriodStatus');if(status){status.querySelector('b').textContent=livePeriod?'Period '+livePeriod.period_number+' · '+livePeriod.subject_name:'No current period';status.querySelector('small').textContent=livePeriod?livePeriod.class_label+' · '+prettyTime(livePeriod.start_time):'Open your timetable to review the full schedule.';}
 root().querySelectorAll('[data-toggle-period]').forEach(button=>{const period=current.periods?.find(p=>p.id===button.dataset.togglePeriod&&Number(p.weekday)===window.NOOR_DASHBOARD_EXPERIENCE.clock(get().school?.timezone).weekday);if(!period)return;const badge=periodBadge(period,runs.get(period.id)),article=button.closest('.nt-period'),label=article?.querySelector('.nt-period-badge');if(label){label.textContent=badge.label;label.className='nt-period-badge '+badge.tone;}if(article){article.className='nt-period '+(badge.tone==='complete'?'complete':badge.tone==='current'?'ongoing':'pending');const action=article.querySelector('.np-progress-button');if(action){if(badge.tone==='complete')action.remove();else{action.hidden=badge.tone!=='current';delete action.dataset.startPeriod;delete action.dataset.completePeriod;const finish=period.progress_status==='ongoing'||runs.get(period.id)?.status==='ongoing';action.dataset[finish?'completePeriod':'startPeriod']=period.id;action.textContent=finish?'Mark Complete':'Start period';}}}});
});
function setLive(){
 const a=get(),identity=a.user?.id+':'+a.schoolId;
 if(channel&&sessionKey!==identity){a.db.removeChannel(channel);channel=null}
 if(channel){const msg=$('#ntLiveStatus');if(msg&&live)msg.textContent='Live sync connected — Principal can view saved class progress.';return;}
 sessionKey=identity;live=false;
 if(window.NOOR_TEACHER_DATA?.current()){channel=a.db.channel('noor-teacher-canonical-'+identity);for(const table of ['noor_staff_checkins','academic_group_memberships'])channel.on('postgres_changes',{event:'*',schema:'public',table,filter:'institution_id=eq.'+a.schoolId},()=>{if(root()?.classList.contains('active'))render();});channel.subscribe();return;}
 channel=a.db.channel('noor-teacher-ui-'+identity).on('postgres_changes',{event:'*',schema:'public',table:'noor_teacher_period_runs',filter:'teacher_id=eq.'+a.user.id},()=>{if(root()?.querySelector('.noor-t4'))render()})
 .on('postgres_changes',{event:'*',schema:'public',table:'noor_teacher_periods',filter:'teacher_id=eq.'+a.user.id},()=>{if(root()?.querySelector('.noor-t4'))render()})
 .on('postgres_changes',{event:'*',schema:'public',table:'noor_staff_attendance',filter:'teacher_id=eq.'+a.user.id},()=>{if(root()?.querySelector('.noor-t4'))render()})
 .subscribe(status=>{live=status==='SUBSCRIBED';const x=$('#ntLiveStatus');if(x)x.textContent=live?'Live sync connected — Principal can view saved class progress.':'School data securely saved. Live connection may be unavailable.'});
}

async function showNewTaskModal(){
 const app=get(),db=app.db;
 const nowD=new Date(Date.now()+86400000);nowD.setMinutes(nowD.getMinutes()-nowD.getTimezoneOffset());
 const body='<label>Task Title *<input name="title" required maxlength="180" placeholder="e.g. Prepare Unit Test Papers"></label>'+
   '<label>Task Description<textarea name="description" placeholder="Details or checklist for this task..."></textarea></label>'+
   '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'+
   '<label>Priority<select name="priority"><option value="low">Low</option><option value="normal" selected>Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>'+
   '<label>Task Type<select name="task_type"><option value="academic" selected>Academic</option><option value="assignment">Assignment</option><option value="administrative">Administrative</option><option value="meeting">Meeting</option></select></label>'+
   '</div>'+
   '<label>Due Date & Time *<input name="due_at" type="datetime-local" value="'+nowD.toISOString().slice(0,16)+'" required></label>';
 modal('Set Task & Deadline',body,async form=>{
   const title=String(form.elements.title?.value||'').trim();
   const desc=String(form.elements.description?.value||'').trim();
   const priority=String(form.elements.priority?.value||'normal');
   const task_type=String(form.elements.task_type?.value||'academic');
   const due_at=form.elements.due_at?.value?new Date(form.elements.due_at.value).toISOString():null;
   if(!title)throw Error('Task title is required.');
   const ins=await db.from('school_tasks').insert({
     school_id:app.schoolId,
     created_by:app.user.id,
     title,
     description:desc,
     priority,
     task_type,
     due_at,
     status:'pending'
   }).select('id').single();
   if(ins.error)throw ins.error;
   await db.from('task_assignees').insert({
     school_id:app.schoolId,
     task_id:ins.data.id,
     assignee_id:app.user.id,
     status:'pending'
   });
   notify('Task & deadline saved to school database.','success');
   render();
 });
}

async function toggleTaskStatus(taskId, btn){
 const app=get(),db=app.db;
 btn.disabled=true;
 try{
   const currentRecord=await db.from('school_tasks').select('status').eq('school_id',app.schoolId).eq('id',taskId).single();
   if(currentRecord.error)throw currentRecord.error;
   const nextStatus=currentRecord.data.status==='completed'?'pending':'completed';
   const up=await db.from('school_tasks').update({
     status:nextStatus,
     completed_at:nextStatus==='completed'?new Date().toISOString():null
   }).eq('school_id',app.schoolId).eq('id',taskId);
   if(up.error)throw up.error;
   notify('Task marked as '+nextStatus+'.','success');
   render();
 }catch(e){notify('Could not update task: '+e.message,'error')}
 finally{btn.disabled=false}
}

function initTeacherQuotes(){
 setTimeout(async()=>{
   if(window.NOOR_DAILY_QUOTES?.getDailyQuote){
     try{
       const q=await window.NOOR_DAILY_QUOTES.getDailyQuote('teacher');
       const el=document.getElementById('ntTeacherQuoteText');
       if(el&&q)el.textContent='“'+q.quote+'” — '+q.author;
     }catch(e){console.warn('Teacher quote load',e);}
   }
 },150);
}

window.addEventListener('noor:attendance-saved',()=>{if(isTeacher()&&root()?.classList.contains('active'))render();});
window.addEventListener('noor:timetable-saved',()=>{if(isTeacher()&&root()?.classList.contains('active'))render();});
window.NOOR_TEACHER_REFERENCE={editProfile:showProfileEditor,render,renderCalendar,openPaper,openCalendar,showPeriodEditor,periodBadge,editTimetable:()=>showPeriodEditor(null),getCurrent:()=>current};
const watcher=new MutationObserver(()=>{
 const w=document.getElementById('workspace');
 if(!w||w.classList.contains('hidden')||!isTeacher()){w?.classList.remove('noor-teacher-activated','noor-teacher-handset');if(channel&&get().db){get().db.removeChannel(channel);channel=null;}return;}
 if(root()?.classList.contains('active')&&!root()?.querySelector('.noor-t4')&&!rendering)render();
 const c=document.getElementById('view-teacher-calendar');
 if(c?.classList.contains('active')&&!c.querySelector('.noor-t4'))renderCalendar();
});
watcher.observe(document.body,{subtree:true,childList:true});
})();