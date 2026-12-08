/* Shared presentation helpers. No demo records, persistence or access grants. */
(()=>{'use strict';
 const app=()=>window.NOOR_AI_APP||{};
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function clock(timeZone=app().school?.timezone||'Asia/Kolkata',at=new Date()){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',weekday:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(at);
  const value=key=>parts.find(p=>p.type===key)?.value;
  const hour=Number(value('hour'));
  return {day:[value('year'),value('month'),value('day')].join('-'),hour,time:value('hour')+':'+value('minute'),weekday:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].indexOf(value('weekday')),greeting:hour<12?'Good morning':hour<17?'Good afternoon':'Good evening'};
 }
 function greeting(name){return '<span data-noor-greeting>'+escape(clock().greeting)+'</span>, '+escape(name);}
 function dateLine(){return '<time class="noor-identity-time" data-noor-clock>'+escape(new Date().toLocaleString('en-IN',{timeZone:app().school?.timezone||'Asia/Kolkata',weekday:'long',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'}))+'</time>';}
 function brand(){const school=app().school||{},name=school.name||app().profile?.school_name_submitted||'Your school';return '<span class="noor-identity-school">'+(/^https:\/\//.test(school.logo_url||'')?'<img src="'+escape(school.logo_url)+'" alt="'+escape(name)+' logo">':'<span class="noor-school-initial" aria-hidden="true">'+escape(name.slice(0,1))+'</span>')+'<strong>'+escape(name)+'</strong></span>';}
 function startedToday(row,now){
  return Boolean(now.day&&row.lesson_date===now.day&&row.progress_status==='ongoing');
 }
 function periodState(row,runs=new Map(),timeZone,at){
  const now=clock(timeZone,at),start=String(row.start_time||'').slice(0,5),end=String(row.end_time||'').slice(0,5),run=runs.get(row.id);
  const valid=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(start)&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(end)&&start<end;
  if(row.completed||row.progress_status==='completed'||['done','completed'].includes(run?.status))return 'Completed';
  if(!valid||Number(row.weekday)!==now.weekday||row.approval_status&&row.approval_status!=='approved'||row.block_type&&row.block_type!=='class')return 'Scheduled';
  if(startedToday(row,now))return 'In progress';
  if(row.institution_id&&app().profile?.role!=='parent')return 'Upcoming';
  if(now.time<start)return 'Upcoming';
  if(now.time>=end)return 'Awaiting update';
  return row.progress_status==='ongoing'||run?.status==='ongoing'?'In progress':'Scheduled now';
 }
 function teacherPeriodState(row,runs=new Map(),timeZone,at){
  const now=clock(timeZone,at),start=String(row.start_time||'').slice(0,5),end=String(row.end_time||'').slice(0,5);
  if(Number(row.weekday)!==now.weekday||row.approval_status&&row.approval_status!=='approved'||row.block_type&&row.block_type!=='class'||!(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(start)&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(end)&&start<end))return 'Scheduled';
  const state=periodState(row,runs,timeZone,at);
  if(state==='In progress'||state==='Scheduled now')return 'Live';
  if(state==='Awaiting update'||state==='Completed')return 'Complete';
  return state==='Upcoming'&&!row.institution_id?'Pending':state;
 }
 function runningPeriods(rows=[],runs=new Map(),timeZone,at){
  const now=clock(timeZone,at);
  const live=rows.filter(p=>['In progress','Scheduled now'].includes(periodState(p,runs,timeZone,at)));
  const manualTeachers=new Set(live.filter(p=>startedToday(p,now)).map(p=>p.teacher_id).filter(Boolean));
  return live.filter(p=>startedToday(p,now)||!manualTeachers.has(p.teacher_id)).sort((a,b)=>String(a.start_time).localeCompare(String(b.start_time)));
 }
 function readerFocus(rows=[],options={}){
  const tz=options.timeZone||app().school?.timezone,live=runningPeriods(rows,new Map(),tz,options.at);
  return '<section class="noor-live-periods" aria-label="Current active periods"><header><div><span class="noor-section-label">Current periods</span><h2>Running now</h2></div><span class="noor-live-indicator">'+(live.length?'● '+live.length+' live':'No current period')+'</span></header>'+ (live.length?live.map(p=>'<article><div><strong>'+escape(p.subject_name||'Class period')+'</strong><p>'+escape(p.class_label||'Class timetable')+' · '+escape(String(p.start_time).slice(0,5)+'–'+String(p.end_time).slice(0,5))+'</p><small>'+escape(p.teacher_name||'Teacher')+([p.lesson,p.topic].filter(Boolean).length?' · '+escape([p.lesson,p.topic].filter(Boolean).join(' · ')):'')+'</small></div><span class="noor-live-badge">'+(p.institution_id&&startedToday(p,clock(tz,options.at))?'LIVE':'Live')+'</span></article>').join(''):'<p class="noor-period-empty">No periods are running right now. Open today’s timetable to see the full schedule.</p>')+'<button type="button" class="noor-secondary-action" data-noor-day-schedule>View today’s timetable</button></section>';
 }
 function currentPeriod(rows=[],runs=new Map(),timeZone,at){
  const now=clock(timeZone,at),today=rows.filter(p=>Number(p.weekday)===now.weekday&&(!p.approval_status||p.approval_status==='approved')).sort((a,b)=>String(a.start_time).localeCompare(String(b.start_time)));
  const completed=p=>p.completed||p.progress_status==='completed'||['done','completed'].includes(runs.get(p.id)?.status);
  const running=runningPeriods(today,runs,timeZone,at)[0];
  return {period:running||today.find(p=>!completed(p)&&String(p.start_time).slice(0,5)>now.time)||null,live:!!running,total:today.length};
 }
 function teacherFocus(rows,runs,timeZone,at){
  const p=runningPeriods(rows,runs,timeZone,at)[0];
  if(!p)return '<section class="noor-current-card noor-teacher-live-card" hidden aria-hidden="true"></section>';
  const topic=[p.lesson,p.topic].filter(Boolean).join(' · ');
  const format=t=>{const [h,m]=String(t).slice(0,5).split(':').map(Number);return ((h+11)%12+1)+':'+String(m).padStart(2,'0')+' '+(h<12?'AM':'PM');};
  return '<section class="noor-current-card noor-teacher-live-card" aria-label="Current teaching period"><div><span class="noor-section-label">Current Period</span><h2>Period '+escape(p.period_number)+' · '+escape(p.subject_name||'Class period')+'</h2><p>'+escape([p.class_label,format(p.start_time)+' – '+format(p.end_time)].filter(Boolean).join(' · '))+'</p>'+(topic?'<p class="noor-current-topic">'+escape(topic)+'</p>':'')+'</div><span class="noor-teacher-live-tag"><span aria-hidden="true">●</span> Live</span></section>';
 }
 document.addEventListener('click',event=>{if(event.target.closest('[data-noor-day-schedule]'))window.NOOR_SHARED_TIMETABLE?.openDay();});
 function tick(){if(document.hidden)return;const a=app();if(!a.user||!a.schoolId)return;document.querySelectorAll('[data-noor-greeting]').forEach(el=>el.textContent=clock().greeting);document.querySelectorAll('[data-noor-clock]').forEach(el=>el.textContent=new Date().toLocaleString('en-IN',{timeZone:a.school?.timezone||'Asia/Kolkata',weekday:'long',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'}));}
 window.NOOR_DASHBOARD_EXPERIENCE=Object.freeze({clock,startedToday,greeting,dateLine,brand,currentPeriod,teacherFocus,teacherPeriodState,periodState,runningPeriods,readerFocus});
 setInterval(()=>{tick();if(!document.hidden&&app().user&&app().schoolId)window.dispatchEvent(new CustomEvent('noor:period-clock'));},15000);
 document.addEventListener('visibilitychange',()=>{tick();if(!document.hidden&&app().user&&app().schoolId)window.dispatchEvent(new CustomEvent('noor:period-clock'));});
})();
