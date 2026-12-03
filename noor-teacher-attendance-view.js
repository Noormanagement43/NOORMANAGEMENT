/* Date-wise attendance is derived only from saved daily class registers. */
(()=>{'use strict';const A=()=>window.NOOR_AI_APP||{},E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statuses=['present','absent','late','leave'];
const key=(date,tz)=>{const parts=new Intl.DateTimeFormat('en-GB',{timeZone:tz||'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(date)),get=k=>parts.find(x=>x.type===k)?.value;return get('year')+'-'+get('month')+'-'+get('day');};
function dayMarks(date,sessions,records,tz){const ids=new Set(sessions.filter(s=>key(s.starts_at,tz)===date).map(s=>s.id));return records.filter(r=>ids.has(r.session_id));}
function counts(marks){return Object.fromEntries(statuses.map(s=>[s,marks.filter(r=>r.attendance_status===s).length]));}
async function mount(host){
 const c=await window.NOOR_TEACHER_DATA.context(),tz=c.school.timezone||'Asia/Kolkata',today=window.NOOR_SHARED_TIMETABLE.schoolDay(tz),assigned=await window.NOOR_TEACHER_DATA.assignments(c);let selected=today,month=new Date(today+'T12:00:00'),sessions=[],records=[],students=[],version=0,loadedGroup='';
 const groups=assigned.filter(g=>g.section_id||!assigned.some(s=>s.class_id===g.class_id&&s.section_id));
 host.innerHTML='<div class="nc-page"><section class="nc-card"><h2>My Class Attendance</h2><div class="nc-att-controls"><label>Class / Section<select data-group>'+groups.map(g=>'<option value="'+E(g.group_id)+'">'+E(g.class_label)+'</option>').join('')+'</select></label><label>View Date<input data-date type="date" max="'+today+'" value="'+today+'"></label><div class="row" style="gap:7px;align-items:end;flex-wrap:wrap"><button type="button" class="nt-btn small" data-export-register="excel" aria-label="Download Excel" title="Download Excel" style="min-width:44px;min-height:44px">'+window.NOOR_REPORT_FILES.formatIcon('excel')+'</button><button type="button" class="nt-btn small" data-export-register="word" aria-label="Download Word" title="Download Word" style="min-width:44px;min-height:44px">'+window.NOOR_REPORT_FILES.formatIcon('word')+'</button><button type="button" class="nt-btn small" data-export-register="pdf">↓ PDF</button></div></div><div class="nc-att-month"><button type="button" data-month="-1" aria-label="Previous month">‹</button><h3 data-month-title></h3><button type="button" data-month="1" aria-label="Next month">›</button></div><div data-calendar></div><h3 data-date-title></h3><div class="nc-att-summary" data-summary></div><div style="overflow-x:auto" data-roster></div><p role="status" data-status></p></section></div>';
 const group=host.querySelector('[data-group]'),date=host.querySelector('[data-date]'),msg=host.querySelector('[data-status]');
 const exports=[...host.querySelectorAll('[data-export-register]')];
 const same=()=>A().user?.id===c.userId&&A().schoolId===c.school.id&&host.isConnected;
 function draw(){if(!same())return;const y=month.getFullYear(),m=month.getMonth(),pad=n=>String(n).padStart(2,'0');host.querySelector('[data-month="1"]').disabled=y>Number(today.slice(0,4))||y===Number(today.slice(0,4))&&m>=Number(today.slice(5,7))-1;host.querySelector('[data-month-title]').textContent=month.toLocaleDateString('en-IN',{month:'long',year:'numeric'});const cells=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=>'<small>'+x+'</small>');for(let i=0;i<new Date(y,m,1).getDay();i++)cells.push('<span></span>');for(let d=1;d<=new Date(y,m+1,0).getDate();d++){const value=y+'-'+pad(m+1)+'-'+pad(d),totals=counts(dayMarks(value,sessions,records,tz)),recorded=Object.values(totals).reduce((a,b)=>a+b,0);cells.push('<button type="button" data-att-day="'+value+'" aria-pressed="'+String(value===selected)+'" '+(value>today?'disabled':'')+'><b>'+d+'</b><small>'+(recorded?'P '+totals.present+' · A '+totals.absent+'<br>L '+totals.late+' · Leave '+totals.leave:'—')+'</small></button>');}host.querySelector('[data-calendar]').innerHTML='<div class="nc-att-calendar">'+cells.join('')+'</div>';const marks=dayMarks(selected,sessions,records,tz),summary=counts(marks);host.querySelector('[data-date-title]').textContent=new Date(selected+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'});host.querySelector('[data-summary]').innerHTML=statuses.map(s=>'<span>'+summary[s]+' '+s[0].toUpperCase()+s.slice(1)+'</span>').join('')+'<span>'+Math.max(0,students.length-marks.length)+' Not marked</span>';host.querySelector('[data-roster]').innerHTML='<table class="nc-att-table"><thead><tr><th>Student</th><th>Roll No.</th><th>Attendance</th></tr></thead><tbody>'+students.map(s=>{const status=marks.find(r=>r.student_membership_id===s.membership_id)?.attendance_status||'Not marked';return '<tr><td><div class="nc-person"><span class="nc-teacher-photo">'+(s.photo?'<img src="'+E(s.photo)+'" alt="" loading="lazy">':E((s.name||'S')[0]))+'</span><b>'+E(s.name)+'</b></div></td><td>'+E(s.roll_number||'—')+'</td><td><span class="nc-status '+E(status)+'">'+E(status)+'</span></td></tr>';}).join('')+'</tbody></table>'+(!students.length?'<p>No students enrolled in this selection.</p>':'');host.querySelectorAll('[data-att-day]').forEach(b=>b.onclick=()=>{selected=b.dataset.attDay;date.value=selected;draw();});}
 async function load(){const n=++version;loadedGroup='';exports.forEach(button=>button.disabled=true);msg.textContent='Loading saved attendance…';try{if(!group.value){msg.textContent='Your assigned class is not available yet.';return;}const y=month.getFullYear(),m=month.getMonth(),first=y+'-'+String(m+1).padStart(2,'0')+'-01',next=new Date(y,m+1,1),end=next.getFullYear()+'-'+String(next.getMonth()+1).padStart(2,'0')+'-01';const report=await c.db.rpc('noor_class_performance',{p_institution:c.school.id,p_group:group.value,p_from:selected,p_to:selected});if(report.error)throw report.error;const r=await c.db.from('class_sessions').select('id,starts_at').eq('institution_id',c.school.id).eq('academic_group_id',group.value).eq('title','Daily class attendance').neq('session_status','cancelled').gte('starts_at',first+'T00:00:00'+window.NOOR_TEACHER_DATA.offset(tz,first)).lt('starts_at',end+'T00:00:00'+window.NOOR_TEACHER_DATA.offset(tz,end)).order('starts_at').limit(100);if(r.error)throw r.error;const ids=(r.data||[]).map(s=>s.id);let marks=[];for(let i=0;i<ids.length;i+=20){const batch=ids.slice(i,i+20);for(let start=0;;start+=500){const rows=await c.db.from('attendance_records').select('session_id,student_membership_id,attendance_status,marked_at').eq('institution_id',c.school.id).in('session_id',batch).order('id').range(start,start+499);if(rows.error)throw rows.error;marks.push(...rows.data||[]);if((rows.data||[]).length<500)break;}}
 const photos=await window.NOOR_TEACHER_DATA.rosterPhotos(c.db,report.data?.students||[]);if(n!==version||!same())return;sessions=r.data||[];records=marks;students=photos;loadedGroup=group.value;exports.forEach(button=>button.disabled=false);msg.textContent='Tap a date to view that day’s saved attendance.';draw();}catch(e){if(n===version&&same())msg.textContent='Could not load attendance: '+e.message;}}
 exports.forEach(button=>button.onclick=()=>{
  try{
   if(!same()||loadedGroup!==group.value)throw Error('Wait for the selected class attendance to load.');
   if(!group.value||!students.length)throw Error('Select a class containing students.');
   const marks=dayMarks(selected,sessions,records,tz);
   if(!marks.length)throw Error('No saved attendance for this day. Submit attendance first.');
   const groupName=group.selectedOptions?.[0]?.textContent||'Class';
   const report=window.NOOR_REPORT_FILES?.exportRegister({school:A().school?.name||c.school.name,group:groupName,date:selected,students,marks});
   if(!report)throw Error('Report service unavailable. Refresh NOOR.');
   window.NOOR_REPORT_FILES.exportFile(report,'register',button.dataset.exportRegister);
   msg.textContent='Saved attendance register downloaded as '+button.dataset.exportRegister.toUpperCase()+'.';
  }catch(error){msg.textContent=error.message;}
 });
 group.onchange=load;date.onchange=()=>{if(!date.value||date.value>today)return;selected=date.value;month=new Date(selected+'T12:00:00');load();};host.querySelectorAll('[data-month]').forEach(b=>b.onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()+Number(b.dataset.month),1);const first=month.getFullYear()+'-'+String(month.getMonth()+1).padStart(2,'0')+'-01';selected=first>today?today:first;date.value=selected;load();});await load();
}
async function summary(host){
 if(!host)return;
 const c=await window.NOOR_TEACHER_DATA.context(),tz=c.school.timezone||'Asia/Kolkata',date=window.NOOR_SHARED_TIMETABLE.schoolDay(tz);
 const same=()=>host.isConnected&&A().user?.id===c.userId&&A().schoolId===c.school.id;
 try{
 const assigned=await window.NOOR_TEACHER_DATA.assignments(c),roster=new Map(),saved=new Map(),classCards=[];
 const groups=assigned.filter(g=>g.section_id||!assigned.some(s=>s.class_id===g.class_id&&s.section_id));
 for(const group of groups){
  const groupRoster=new Set(),groupSaved=new Map();
  const report=await c.db.rpc('noor_class_performance',{p_institution:c.school.id,p_group:group.group_id,p_from:date,p_to:date});
  if(report.error)throw report.error;
  for(const student of report.data?.students||[]){
   if(student.membership_id)groupRoster.add(student.membership_id);
   if(student.membership_id&&!roster.has(student.membership_id))roster.set(student.membership_id,{...student,class_label:group.class_label});
  }
  const sessions=await c.db.from('class_sessions').select('id,starts_at').eq('institution_id',c.school.id).eq('academic_group_id',group.group_id).eq('title','Daily class attendance').neq('session_status','cancelled').gte('starts_at',date+'T00:00:00'+window.NOOR_TEACHER_DATA.offset(tz,date)).lte('starts_at',date+'T23:59:59'+window.NOOR_TEACHER_DATA.offset(tz,date));
  if(sessions.error)throw sessions.error;
  for(const session of sessions.data||[]){
   for(let start=0;;start+=500){
    const marks=await c.db.from('attendance_records').select('student_membership_id,attendance_status,marked_at').eq('institution_id',c.school.id).eq('session_id',session.id).order('id').range(start,start+499);
    if(marks.error)throw marks.error;
    for(const mark of marks.data||[]){const old=saved.get(mark.student_membership_id);if(!old||String(mark.marked_at||'')>=String(old.marked_at||''))saved.set(mark.student_membership_id,mark);if(groupRoster.has(mark.student_membership_id)){const prior=groupSaved.get(mark.student_membership_id);if(!prior||String(mark.marked_at||'')>=String(prior.marked_at||''))groupSaved.set(mark.student_membership_id,mark);}}
    if((marks.data||[]).length<500)break;
   }
  }
  classCards.push({groupId:group.group_id,label:group.class_label||group.class_name||'Assigned class',total:groupRoster.size,totals:counts([...groupSaved.values()]),unmarked:Math.max(0,groupRoster.size-groupSaved.size)});
 }
 if(!same())return;
 const total=roster.size;
 const action=(groupId='')=>'<button type="button" class="nt-btn primary nt-att-take" data-action="take-attendance" data-attendance-group="'+E(groupId)+'">Take Attendance</button>';
 const cards=classCards.map(card=>'<div class="nt-att-class-box"><div class="nt-att-class-info"><span class="nt-att-book" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 5v15M3 4c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2z"/></svg></span><div><b>'+E(card.label)+'</b><small>Students in class: '+card.total+'</small></div></div>'+action(card.groupId)+'<div class="nt-att-counts"><span class="nt-att-count present"><span aria-hidden="true">✓</span> Present: <b>'+card.totals.present+'</b></span><span class="nt-att-count absent"><span aria-hidden="true">×</span> Absent: <b>'+card.totals.absent+'</b></span></div>'+((card.totals.late||card.totals.leave||card.unmarked)?'<small class="nt-att-extra">'+[card.totals.late?'Late: '+card.totals.late:'',card.totals.leave?'Leave: '+card.totals.leave:'',card.unmarked?'Not marked: '+card.unmarked:''].filter(Boolean).join(' · ')+'</small>':'')+'</div>').join('');
 host.innerHTML='<div class="nt-att-overview nt-att-reference"><div class="nt-att-intro"><span class="nt-att-highlight">Attendance</span><b>Today’s class attendance</b><small>Quick view of today’s attendance.</small></div><div class="nt-att-class-list">'+(cards||'<div class="nt-att-class-box"><p>No assigned classes yet.</p>'+action()+'</div>')+'</div></div>';
 const preview=typeof document==='undefined'?null:document.getElementById('ntAttendanceEmbed');
 if(preview&&preview.closest('.noor-t4')){
  const students=[...roster.values()].sort((x,y)=>String(x.name||'').localeCompare(String(y.name||''),'en',{numeric:true})).slice(0,12);
  const indicator=(selected,name)=>'<span class="nt-att-indicator '+name+(selected===name?' selected':'')+'" aria-label="'+(selected===name?name:'Not '+name)+'">'+(selected===name?'●':'○')+'</span>';
  preview.className='nt-attendance-register-preview';
  preview.innerHTML='<div class="nt-att-preview-scroll"><table class="nt-att-preview-table"><thead><tr><th>Student</th><th>Roll No.</th><th>Class / Section</th><th>Present</th><th>Absent</th><th>Late</th></tr></thead><tbody>'+
   students.map(student=>{const status=saved.get(student.membership_id)?.attendance_status||'',initial=String(student.name||'S').slice(0,1).toUpperCase();return '<tr><td><span class="nt-att-student"><span class="nt-att-avatar">'+E(initial)+'</span><b>'+E(student.name||'Student')+'</b></span>'+(status==='leave'?'<small class="nt-att-leave">Leave</small>':'')+'</td><td>'+E(student.roll_number||'—')+'</td><td>'+E(student.class_label||'—')+'</td><td>'+indicator(status,'present')+'</td><td>'+indicator(status,'absent')+'</td><td>'+indicator(status,'late')+'</td></tr>';}).join('')+
   '</tbody></table></div>'+(students.length?'':'<p class="nt-muted">No students enrolled in your assigned classes yet.</p>')+
   '<div class="nt-att-preview-footer"><small>Showing '+students.length+' of '+total+' students · '+E(date)+'</small><button type="button" class="nt-btn primary" data-link="attendance">View register</button></div>';
 }
 }catch(e){if(same()){host.innerHTML='<p>Attendance unavailable. Open Take Attendance to retry.</p>';const preview=typeof document==='undefined'?null:document.getElementById('ntAttendanceEmbed');if(preview)preview.innerHTML='<p>Attendance records could not be loaded. Open Take Attendance to retry.</p>';}}
}
window.NOOR_TEACHER_ATTENDANCE_VIEW=Object.freeze({mount,counts,dayMarks,summary});})();
