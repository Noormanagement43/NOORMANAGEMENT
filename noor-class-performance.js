/* Dedicated role-scoped class page. Backend decides which identified students may be returned. */
(()=>{'use strict';
const A=()=>window.NOOR_AI_APP||{},E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function title(role=A().profile?.role){return role==='teacher'?'Reports':role==='student'?'All Over Class Result':role==='parent'?"My Child’s Class Result":'Reports';}
function grade(v){return v==null?'—':v>=90?'A+':v>=80?'A':v>=70?'B':v>=60?'C':v>=50?'D':'Needs support';}
function colour(v,attendance=false){const bands=attendance?[95,93,90,85]:[90,86,80,70];return v>=bands[0]?'#49b872':v>=bands[1]?'#32a6b4':v>=bands[2]?'#428fb5':v>=bands[3]?'#e4c74b':'#edb03c';}
function meter(v,type='marks'){if(v==null)return '<span class="ncp-missing">Not recorded</span>';if(type==='attendance')return ring(v);return '<div class="ncp-mark-cell"><strong>'+E(v)+'%</strong><span class="ncp-meter"><i style="width:'+Math.max(0,Math.min(100,v))+'%;background:'+colour(v)+'"></i></span></div>';}
function ring(v){if(v==null)return '<span class="ncp-missing">Not recorded</span>';const pct=Math.max(0,Math.min(100,Number(v))),c=2*Math.PI*17;return '<div class="ncp-attendance"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="17" fill="none" stroke="var(--ncp-track,#e3e7e9)" stroke-width="4"/><circle cx="22" cy="22" r="17" fill="none" stroke="'+colour(pct,true)+'" stroke-width="4" stroke-linecap="round" stroke-dasharray="'+(pct/100*c)+' '+c+'" transform="rotate(-90 22 22)"/></svg><strong>'+E(v)+'%</strong></div>';}
function badge(rank){return rank==null?'—':rank<=3?'<span class="ncp-medal ncp-medal-'+rank+'" aria-label="Rank '+rank+'">'+['','🥇','🥈','🥉'][rank]+'<b>'+rank+'</b></span>':String(rank);}
function state(v){return v==null?'Not graded':v>=90?'Excellent':v>=75?'On Track':'Needs Focus';}
async function report(group,from,to){const a=A(),uid=a.user?.id,sid=a.schoolId;const r=await a.db.rpc('noor_class_performance',{p_institution:sid,p_group:group,p_from:from,p_to:to});if(r.error)throw r.error;if(A().user?.id!==uid||A().schoolId!==sid)throw Error('Account changed.');return r.data;}
function portrait(s){return s.photo?'<img src="'+E(s.photo)+'" alt="'+E(s.name||'Student')+'">':'<span class="ncp-avatar" aria-label="No profile photo">'+E((s.name||'S').slice(0,1))+'</span>';}
function subjectDialog(s,label,range,leadership){const a=A(),uid=a.user?.id,sid=a.schoolId;document.getElementById('noor-subject-marks-dialog')?.remove();const d=document.createElement('dialog');d.id='noor-subject-marks-dialog';d.setAttribute('aria-label',(s.name||'Student')+' subject-wise marks');const subjects=s.subjects||[];
 d.innerHTML='<header class="ncp-subject-title"><h2>'+E(s.name||'Student')+' — Subject-wise Marks</h2><button class="btn light" type="button" data-close aria-label="Close subject marks">✕</button></header><div class="ncp-subject-profile">'+portrait(s)+'<div><h3>'+E(s.name||'Student')+'</h3><p>Roll No. '+E(s.roll_number||'Not assigned')+' · '+E(label)+'</p></div><div>'+ring(s.attendance_pct)+'<b>'+E(grade(s.marks_pct))+'</b></div></div><div class="ncp-subject-total"><h3>Subject-wise Marks</h3><span>Total: '+(s.total_max_marks==null?'Not recorded':E(s.total_marks)+' / '+E(s.total_max_marks))+'</span></div><p class="ncp-note">'+E(range)+' · recorded assessment totals</p><div class="ncp-subjects">'+subjects.map(x=>'<div class="ncp-subject-row"><b>'+E(x.subject_name)+'</b>'+meter(x.percentage)+'<strong>'+E(x.marks)+' / '+E(x.max_marks)+'</strong><small>'+E(x.assessments)+' assessment(s)</small></div>').join('')+'</div>'+(!subjects.length?'<p>No graded subject or lab results are recorded in this date range.</p>':'')+'<p class="ncp-note">Only subjects actually graded by your school appear here. Lab work appears when a Lab/Practical subject has a recorded assessment.</p>'+(leadership?'<details><summary>Edit student display details</summary><form data-profile-fields><label>Roll number<input name="roll_number" maxlength="30" value="'+E(s.roll_number||'')+'"></label><label>Recorded profile colour<select name="gender">'+[['unspecified','Neutral / not specified'],['male','Male · subtle blue'],['female','Female · subtle pink'],['other','Other · neutral']].map(([v,t])=>'<option value="'+v+'" '+((s.gender||'unspecified')===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label><button class="btn" type="submit">Save display details</button><p role="status"></p></form></details>':'');document.body.append(d);d.querySelector('[data-close]').onclick=()=>d.close();d.addEventListener('close',()=>d.remove());d.showModal();d.querySelector('form')?.addEventListener('submit',async e=>{e.preventDefault();const f=e.target,b=f.querySelector('button'),msg=f.querySelector('[role="status"]');b.disabled=true;try{if(A().user?.id!==uid||A().schoolId!==sid)throw Error('Account changed.');const r=await a.db.from('noor_student_display_preferences').upsert({institution_id:sid,membership_id:s.membership_id,gender:f.elements.gender.value,roll_number:f.elements.roll_number.value.trim()||null},{onConflict:'membership_id'}).select('membership_id').single();if(r.error||!r.data)throw r.error||Error('Not saved.');s.roll_number=f.elements.roll_number.value.trim();s.gender=f.elements.gender.value;msg.textContent='Saved. Reload progress to update the table.';}catch(e){msg.textContent=e.message;}finally{b.disabled=false;}});
}
function reportList(host,a,allowed,leadership,assignedGroups){
 const uid=a.user.id,sid=a.schoolId,classes=allowed.filter(g=>g.group_type==='class');
 const current=()=>A().user?.id===uid&&A().schoolId===sid&&host.isConnected;
 let type='marks',students=[],group=null,request=0;
 host.innerHTML='<section class="nar-list-page"><h1>Annual Reports</h1><nav class="nar-list-tabs" aria-label="Report type"><button type="button" data-report-type="marks" aria-pressed="true">Annual Marks</button><button type="button" data-report-type="attendance" aria-pressed="false">Annual Attendance</button></nav><div class="nar-list-filters"><label>Class<select data-class><option value="">Choose class</option>'+classes.map(g=>'<option value="'+E(g.id)+'">'+E(g.name)+'</option>').join('')+'</select></label><label>Section<select data-section></select></label><label>Find student<input type="search" data-report-search placeholder="Search name or roll number"></label></div><div class="nar-list-filters"><button type="button" class="btn" data-download-all disabled>Download All Excel</button><span role="status" data-download-status></span></div><div data-report-rows aria-live="polite"></div></section>';
 const cls=host.querySelector('[data-class]'),section=host.querySelector('[data-section]'),search=host.querySelector('[data-report-search]'),list=host.querySelector('[data-report-rows]');
 const live=()=>current()&&list.isConnected;
 const download=host.querySelector('[data-download-all]'),downloadStatus=host.querySelector('[data-download-status]');
 download.onclick=async()=>{
  if(!live()||!group||!students.length)return;
  const selected=group,roster=students.slice();
  download.disabled=cls.disabled=section.disabled=true;
  downloadStatus.textContent='Preparing reports…';
  try{
   await window.NOOR_ANNUAL_REPORTS.downloadAll(roster.map(person=>({...person,class_label:selected.label})),selected.id,count=>{
    if(!live())throw Error('Report page closed.');
    downloadStatus.textContent=count+' of '+roster.length+' reports ready';
   });
   downloadStatus.textContent='Excel downloaded.';
  }catch(error){if(live())downloadStatus.textContent=error.message;}
  finally{if(live()){download.disabled=!students.length;cls.disabled=false;section.disabled=section.options.length===0;}}
 };
 function draw(){
  if(!live()||!group)return;
  const query=search.value.trim().toLowerCase();
  const visible=students.filter(person=>[person.name,person.roll_number].some(value=>String(value??'').toLowerCase().includes(query)));
  list.innerHTML=visible.length?'<ul class="nar-list-students">'+visible.map((person,i)=>'<li><div><strong>'+E(person.name||'Student')+'</strong><small>Roll No. '+E(person.roll_number||'—')+'</small></div><button class="btn light" type="button" data-open-report="'+i+'">Open report</button></li>').join('')+'</ul>':'<p>'+(query?'No students match your search.':'No students are enrolled in this selection.')+'</p>';
  list.querySelectorAll('[data-open-report]').forEach(button=>button.onclick=async()=>{
   if(!live())return;
   const person=visible[Number(button.dataset.openReport)];
   button.disabled=true;
   try{await window.NOOR_ANNUAL_REPORTS.open({...person,class_label:group.label},group.id,type);}
   catch(error){if(live())a.toast?.(error.message,'error');}
   finally{button.disabled=false;}
  });
 }
 async function load(){
  const token=++request,klass=classes.find(item=>item.id===cls.value);
  const child=allowed.find(item=>item.id===section.value&&item.parent_group_id===klass?.id);
  group=null;students=[];download.disabled=true;downloadStatus.textContent='';
  if(!klass||!child&&!leadership&&!assignedGroups.has(klass.id)){list.textContent='Choose your class and section.';return;}
  const id=child?.id||klass.id,label=klass.name+(child?' · '+child.name:'');
  list.textContent='Loading students…';
  try{
   const today=window.NOOR_SHARED_TIMETABLE.schoolDay(a.school?.timezone),data=await report(id,today,today);
   if(!live()||token!==request)return;
   group={id,label};students=(data.students||[]).slice().sort((x,y)=>String(x.roll_number??'').localeCompare(String(y.roll_number??''),'en',{numeric:true})||String(x.name??'').localeCompare(String(y.name??'')));download.disabled=!students.length;draw();
  }catch(error){if(live()&&token===request)list.textContent=error.message;}
 }
 function sections(){
  const children=allowed.filter(item=>item.group_type==='section'&&item.parent_group_id===cls.value);
  section.innerHTML=(leadership||assignedGroups.has(cls.value)?'<option value="">Entire class</option>':'')+children.map(item=>'<option value="'+E(item.id)+'">'+E(item.name)+'</option>').join('');
  if(!leadership&&children.length)section.value=children.find(item=>item.id===a.profile.section_id)?.id||children[0].id;
  section.disabled=!children.length;
  load();
 }
 cls.onchange=sections;section.onchange=load;search.oninput=draw;
 host.querySelectorAll('[data-report-type]').forEach(button=>button.onclick=()=>{
  type=button.dataset.reportType;
  host.querySelectorAll('[data-report-type]').forEach(tab=>tab.setAttribute('aria-pressed',String(tab===button)));
 });
 if(classes.length)cls.value=classes.find(item=>item.id===a.profile.class_id)?.id||classes[0].id;
 sections();
}
async function mount(host){const a=A(),uid=a.user?.id,sid=a.schoolId;if(!host||!uid||!sid)return;host.innerHTML='<p>Loading your permitted classes…</p>';try{
 const auth=await a.db.auth.getUser();if(auth.error||auth.data?.user?.id!==uid)throw Error('Sign in again.');const m=await a.db.from('institution_memberships').select('id,role,status').eq('institution_id',sid).eq('user_id',uid).eq('status','active').single();if(m.error||!m.data||m.data.status!=='active')throw m.error||Error('Active school membership required.');const leadership=['principal','school_admin','university_admin','academic_admin'].includes(m.data.role),teacher=['teacher','faculty'].includes(m.data.role),groups=(await window.NOOR_SCHOOL_STRUCTURE.fetchGroups(a.db,sid)).filter(g=>g.is_active);let allowed=groups;const assignedGroups=new Set();
 if(!leadership){const r=m.data.role==='parent'?await a.db.rpc('noor_guardian_group_ids',{p_institution:sid}):await a.db.from('academic_group_memberships').select('group_id,group_role').eq('institution_id',sid).eq('membership_id',m.data.id).eq('status','active');if(r.error)throw r.error;const ids=(r.data||[]).filter(g=>teacher?['teacher','faculty'].includes(g.group_role):g.group_role==='student').map(g=>g.group_id);ids.forEach(id=>assignedGroups.add(id));allowed=groups.filter(g=>ids.includes(g.id)||g.group_type==='class'&&groups.some(s=>ids.includes(s.id)&&s.parent_group_id===g.id)||teacher&&ids.includes(g.parent_group_id));}
 if(A().user?.id!==uid||A().schoolId!==sid)return;if(host.id==='view-class-performance'&&(leadership||teacher)){reportList(host,a,allowed,leadership,assignedGroups);return;}await window.NOOR_DASHBOARD_CHARTS?.load(a.db,sid);const classes=allowed.filter(g=>g.group_type==='class'),today=window.NOOR_SHARED_TIMETABLE.schoolDay(a.school?.timezone);host.innerHTML='<section class="ncp ncp-reference"><header class="ncp-page-title"><div><h1>'+E(title())+'</h1><p>'+E(a.school?.name||'School')+' · '+(leadership?'Select any school class and section':teacher?'Your assigned classes and sections only':'Your own class comparison; individual classmates’ records remain private')+'</p></div>'+(leadership&&classes.length?'<button type="button" class="btn ncp-annual-config" data-report-settings>Annual Report Settings</button>':'')+'</header><form class="ncp-filters"><label>Class<select name="class_id" required><option value="">Select class</option>'+classes.map(g=>'<option value="'+E(g.id)+'">'+E(g.name)+'</option>').join('')+'</select></label><label>Section<select name="section_id"><option value="">Select class first</option></select></label><label>From<input type="date" name="from" value="'+today.slice(0,4)+'-01-01" required></label><label>To<input type="date" name="to" value="'+today+'" required></label><button class="btn" type="submit">View results</button></form><div data-performance-result role="status"><div class="ncp-reference-layout"><aside class="ncp-reference-stats">'+[['Total Students','—'],['Class Average','—'],['Average Attendance','—']].map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</aside><section class="ncp-tracker"><h2>Student performance & attendance</h2><p>Select a class and section to load saved school records.</p></section></div></div></section>';const form=host.querySelector('form'),result=host.querySelector('[data-performance-result]');host.querySelector('[data-report-settings]')?.addEventListener('click',()=>{const g=form.elements.class_id.value||classes[0]?.id;if(g)window.NOOR_ANNUAL_REPORTS?.principalSettings(g).catch(err=>a.toast?.(err.message,'error'));});let version=0;const initial=result.innerHTML;const reset=()=>{version++;result.innerHTML=initial;};for(const key of ['from','to'])form.elements[key].onchange=reset;
 form.elements.class_id.onchange=()=>{reset();form.elements.section_id.innerHTML=(leadership||teacher&&assignedGroups.has(form.elements.class_id.value)?'<option value="">Entire class</option>':'<option value="">Select your section</option>')+allowed.filter(g=>g.group_type==='section'&&g.parent_group_id===form.elements.class_id.value).map(g=>'<option value="'+E(g.id)+'">'+E(g.name)+'</option>').join('');if((teacher||['student','university_student'].includes(m.data.role))&&form.elements.section_id.options.length>1)form.elements.section_id.selectedIndex=1;};form.elements.section_id.onchange=reset;
 form.onsubmit=async ev=>{ev.preventDefault();const v=++version,b=form.querySelector('button');b.disabled=true;result.textContent='Loading recorded marks and attendance…';try{const cl=classes.find(g=>g.id===form.elements.class_id.value),sec=allowed.find(g=>g.id===form.elements.section_id.value),label=(cl?.name||'Class')+(sec?' · '+sec.name:' · All permitted sections'),range=form.elements.from.value+' — '+form.elements.to.value,group=sec?.id||cl?.id;if(!group||teacher&&!sec&&!assignedGroups.has(group))throw Error('Select your assigned section.');const data=await report(group,form.elements.from.value,form.elements.to.value);if(v!==version||A().user?.id!==uid||A().schoolId!==sid)return;const students=data.students||[];
 await Promise.all(students.map(async s=>{if(s.avatar_url?.startsWith('noor-profile-photos/'))s.photo=await window.NOOR_AVATAR_SAFE?.signedUrl({client:a.db,storedReference:s.avatar_url,userId:s.membership_id});}));if(v!==version||A().user?.id!==uid||A().schoolId!==sid)return;
 result.innerHTML='<h2 class="ncp-cohort-heading">'+E(label)+'</h2><div class="ncp-reference-layout"><aside class="ncp-reference-stats">'+[['Total Students',data.total_students],['Class Average',data.class_average==null?'—':data.class_average+'%'],['Average Attendance',data.average_attendance==null?'—':data.average_attendance+'%']].map(([k,val])=>'<div><small>'+k+'</small><strong>'+E(val)+'</strong></div>').join('')+'</aside><section class="ncp-tracker"><h2>Student performance & attendance</h2>'+(!data.detailed?'<p class="ncp-note">Your own or linked children’s result and class rank are shown. Class statistics include the permitted cohort.</p>':'')+(leadership||teacher?'<label>Find student<input type="search" data-report-search placeholder="Search name or roll number"></label><p data-report-count role="status"></p>':'')+'<div class="ncp-table-wrap"><table><thead><tr><th>Rank</th><th>Student</th><th>Average Marks</th><th>Attendance Rate</th><th>Status</th><th>Subject-wise</th></tr></thead><tbody>'+students.map((s,i)=>'<tr><td>'+badge(s.rank)+'</td><td><div class="ncp-student"><span class="ncp-profile-photo '+(s.gender==='male'?'ncp-male':s.gender==='female'?'ncp-female':'')+'">'+portrait(s)+'</span><div><b>'+E(s.name||'Student')+'</b><small>Roll No. '+E(s.roll_number||'Not assigned')+'</small></div></div></td><td>'+meter(s.marks_pct)+'<small>'+E(s.assessments)+' assessment(s)</small></td><td>'+ring(s.attendance_pct)+'</td><td><span class="ncp-status '+(s.marks_pct==null?'ncp-ungraded':s.marks_pct>=75?'ncp-on-track':'ncp-needs-focus')+'">'+state(s.marks_pct)+'</span></td><td><button class="ncp-subject-button" type="button" data-subject-student="'+i+'" aria-label="Subject Marks for '+E(s.name)+'">▥ Subject Marks</button>'+(leadership||teacher?'<button class="ncp-subject-button ncp-annual-button" type="button" data-annual-student="marks">Annual Marks</button><button class="ncp-subject-button" type="button" data-annual-student="attendance">Annual Attendance</button>':'')+'</td></tr>').join('')+'</tbody></table></div>'+(!students.length?'<p>No enrolled student records are available for this selection.</p>':'')+(window.NOOR_DASHBOARD_CHARTS?.type==='ogive'&&data.detailed?window.NOOR_DASHBOARD_CHARTS.ogive(students.map(s=>s.marks_pct)):'')+'</section></div>';
 const search=result.querySelector('[data-report-search]');
 if(search)search.oninput=()=>{
  const term=search.value.trim().toLowerCase();let count=0;
  result.querySelectorAll('tbody tr').forEach((row,i)=>{
   row.hidden=!!term&&![students[i]?.name,students[i]?.roll_number].some(value=>String(value??'').toLowerCase().includes(term));
   row.style.display=row.hidden?'none':'';
   if(!row.hidden)count++;
  });
  result.querySelector('[data-report-count]').textContent=term?count+' matching students':'';
 };
 result.querySelectorAll('tbody tr').forEach(row=>{['Rank','Student','Average marks','Attendance','Status','Reports'].forEach((label,i)=>{row.children[i]?.setAttribute('data-label',label);});});
 result.querySelectorAll('[data-subject-student]').forEach(button=>button.onclick=()=>{if(A().user?.id===uid&&A().schoolId===sid)subjectDialog(students[Number(button.dataset.subjectStudent)],label,range,leadership);});
 if(leadership||teacher){result.querySelectorAll('[data-subject-student]').forEach((button,index)=>{
  const row=button.closest('tr'),profile=row?.querySelector('.ncp-student'),annual=row?.querySelectorAll('[data-annual-student]');
  const openAnnual=(type='attendance')=>{if(A().user?.id!==uid||A().schoolId!==sid)return;const person=students[index];if(!person)return;
   if(!window.NOOR_ANNUAL_REPORTS?.open){a.toast?.('Annual reports are unavailable. Refresh NOOR.','error');return;}
   window.NOOR_ANNUAL_REPORTS.open({...person,class_label:label},group,type).catch(error=>{a.toast?.(error.message,'error');const warn=document.createElement('p');warn.className='ncp-note';warn.setAttribute('role','alert');warn.textContent=error.message;result.prepend(warn);});
  };
  if(profile){profile.classList.add('ncp-student-clickable');profile.setAttribute('role','button');profile.setAttribute('tabindex','0');profile.setAttribute('aria-label','Open annual reports for '+students[index].name);profile.addEventListener('click',()=>openAnnual());profile.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openAnnual();}});}
  annual?.forEach(action=>action.addEventListener('click',()=>openAnnual(action.dataset.annualStudent)));
 });}

 }catch(e){if(v===version)result.textContent='Could not load results: '+e.message;}finally{b.disabled=false;}};
 if((teacher||['student','parent'].includes(m.data.role))&&classes.length){const selected=classes.find(g=>g.id===A().profile?.class_id)||classes[0];form.elements.class_id.value=selected.id;form.elements.class_id.onchange();if(A().profile?.section_id&&allowed.some(g=>g.id===A().profile.section_id&&g.parent_group_id===selected.id))form.elements.section_id.value=A().profile.section_id;await form.onsubmit({preventDefault(){}});}
 }catch(e){host.textContent='Class performance unavailable: '+e.message;}}
function open(){A().openView?.('class-performance');}
function addLauncher(){const nav=document.getElementById('mainNav');if(!nav||nav.querySelector('[data-class-progress-launch]')||!A().schoolId||['teacher','principal','manager','owner'].includes(A().profile?.role))return;const b=document.createElement('button');b.type='button';b.dataset.classProgressLaunch='';b.dataset.view='class-performance';b.textContent='▥ '+title();b.onclick=open;nav.append(b);}
window.addEventListener?.('load',addLauncher);window.addEventListener?.('noor:workspace-ready',addLauncher);window.NOOR_CLASS_PERFORMANCE={mount,open,report,grade,meter,ring,badge,title,subjectDialog,addLauncher};})();
