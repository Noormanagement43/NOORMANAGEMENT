/* School-wide substitute attendance/marks, with server-authored manager history. */
(()=>{'use strict';
const A=()=>window.NOOR_AI_APP||{},E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const roles=['principal','school_admin','university_admin','academic_admin'];
const same=c=>A().user?.id===c.user&&A().schoolId===c.school;
let version=0,channel=null,channelKey='',poll=null,activityVersion=0;
async function context(){
 const a=A(),user=a.user?.id,school=a.schoolId;if(!user||!school||!a.db)throw Error('Sign in to your school.');
 const auth=await a.db.auth.getUser();if(auth.error||auth.data?.user?.id!==user)throw Error('Sign in again.');
 const r=await a.db.from('institution_memberships').select('id,role').eq('institution_id',school).eq('user_id',user).eq('status','active').single();
 if(r.error||!roles.includes(r.data?.role))throw Error('Active school leadership required.');
 const c={db:a.db,user,school,member:r.data.id,role:r.data.role};if(!same(c))throw Error('Account changed.');return c;
}
async function rpc(c,name,args){if(!same(c))throw Error('Account changed.');const r=await c.db.rpc(name,args);if(r.error)throw r.error;if(!same(c))throw Error('Account changed.');return r.data;}
async function paged(build){const all=[];for(let i=0;;i+=500){const r=await build().range(i,i+499);if(r.error)throw r.error;all.push(...r.data||[]);if((r.data||[]).length<500)return all;}}
function collectMarks(form,students){return students.filter(s=>form.elements['mark_'+s.id].value!=='').map(s=>{const marks=Number(form.elements['mark_'+s.id].value);if(!Number.isFinite(marks)||marks<0||marks>Number(form.elements.maximum.value))throw Error('Enter marks between zero and the maximum.');return{student_membership_id:s.id,marks,feedback:form.elements['feedback_'+s.id].value.trim()};});}
function attendanceRecords(form,students){return students.map(s=>{const value=form.querySelector('input[name="att_'+s.id+'"]:checked')?.value;if(!['present','absent','late','leave'].includes(value))throw Error('Mark attendance for every student before saving.');return{student_membership_id:s.id,status:value};});}
const names={attendance_records:'Attendance',noor_assessment_results:'Marks',noor_learning_items:'Learning material',noor_calendar_events:'Notice / meeting',noor_principal_tasks:'School task',academic_groups:'Class / section',institution_memberships:'Member access',noor_school_appearance:'Theme settings',noor_report_settings:'Report settings',noor_group_report_settings:'Class report settings',teacher_timetable_periods:'Timetable'};
const fields={attendance_status:'Attendance',marks:'Marks',max_marks:'Maximum marks',subject_name:'Subject',assessment_title:'Assessment',assessed_on:'Assessment date',assessment_kind:'Assessment category',feedback:'Feedback',notes:'Notes',title:'Title',body:'Content',description:'Description',status:'Status',name:'Name',kind:'Type',due_at:'Deadline',starts_at:'Starts',ends_at:'Ends',start_time:'Start time',end_time:'End time',period_number:'Period',room_label:'Room',theme_key:'Theme',color_mode:'Display mode',font_scale:'Text size',subject_names:'Subjects',exam_labels:'Exam labels',is_active:'Active',group_type:'Class / section type',non_working_weekdays:'Non-working weekdays',region_code:'Region',include_official_holidays:'Include holidays',reduced_motion:'Reduce motion'};
const readable=v=>v===undefined||v===null?'—':typeof v==='object'?JSON.stringify(v,null,2):String(v);
function activityHTML(events){return events.length?events.map(e=>{const before=e.before_data||{},after=e.after_data||{},diff=Object.entries(fields).filter(([k])=>JSON.stringify(before[k])!==JSON.stringify(after[k]));return '<article class="nm-event"><header><strong>'+E(e.actor_name)+'</strong><span>'+E(new Date(e.created_at).toLocaleString('en-IN',{timeZone:A().school?.timezone||'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}))+'</span></header><h3>'+E(names[e.entity_table]||'School record')+' · '+E(e.action==='INSERT'?'Added':e.action==='DELETE'?'Removed':'Updated')+'</h3><p>'+E([e.class_label,e.student_name].filter(Boolean).join(' · '))+'</p><details><summary>View change details</summary>'+(diff.length?'<div class="nm-scroll"><table><thead><tr><th>Information</th><th>Before</th><th>After</th></tr></thead><tbody>'+diff.map(([key,label])=>'<tr><th>'+E(label)+'</th><td>'+E(readable(before[key]))+'</td><td>'+E(readable(after[key]))+'</td></tr>').join('')+'</tbody></table></div>':'<p>Record '+E(e.action.toLowerCase())+' recorded.</p>')+'</details></article>';}).join(''):'<p>No manager changes recorded for this selection yet. New changes will appear automatically.</p>';}
async function activity(c,root,append=false){
 const area=root.querySelector('[data-manager-events]');if(!area||!same(c)||(!append&&area.dataset.expanded==='yes'))return;
 const token=++activityVersion,actor=root.querySelector('[data-manager-filter]')?.value||null,before=append?area.dataset.before||null:null;
 try{const data=await rpc(c,'noor_manager_overview',{p_institution:c.school,p_before:before,p_actor:actor});if(token!==activityVersion||!root.isConnected)return;
 const events=data.activities||[];if(append)area.dataset.expanded='yes';if(append)area.insertAdjacentHTML('beforeend',activityHTML(events));else area.innerHTML=activityHTML(events);
 area.dataset.before=String(events.at(-1)?.id||'');root.querySelector('[data-older]').hidden=events.length<50;
 root.querySelector('[data-manager-sync]').textContent='Updated '+new Date().toLocaleTimeString('en-IN',{timeZone:A().school?.timezone||'Asia/Kolkata',hour:'numeric',minute:'2-digit'});
 const roster=root.querySelector('[data-manager-roster]');if(!append)roster.innerHTML=(data.managers||[]).map(m=>'<article class="nm-manager"><strong>'+E(m.name||'Manager')+'</strong><span>'+E(m.status)+'</span></article>').join('')||'<p>No manager accounts have joined this school yet.</p>';
 const filter=root.querySelector('[data-manager-filter]');if(!append&&document.activeElement!==filter){filter.innerHTML='<option value="">All permitted managers</option>'+(data.managers||[]).map(m=>'<option value="'+E(m.user_id)+'">'+E(m.name||'Manager')+'</option>').join('');filter.value=actor||'';}
 }catch(e){if(token===activityVersion&&same(c))root.querySelector('[data-manager-sync]').textContent='History could not refresh: '+e.message;}
}
function connect(c,root){
 const key=c.user+':'+c.school;{if(channel)A().db.removeChannel(channel);channel=c.db.channel('noor-manager-activity-'+key).on('postgres_changes',{event:'INSERT',schema:'public',table:'noor_manager_activity',filter:'institution_id=eq.'+c.school},()=>{if(root.isConnected){const area=root.querySelector('[data-manager-events]');if(area?.dataset.expanded==='yes')root.querySelector('[data-manager-sync]').textContent='New activity available. Refresh to load latest.';else activity(c,root);}window.NOOR_PRINCIPAL_LIVE?.refresh();}).subscribe();channelKey=key;}
 clearInterval(poll);poll=setInterval(()=>{if(!document.hidden&&root.isConnected&&root.closest('.view')?.classList.contains('active')&&same(c))activity(c,root);},20000);
}
async function roster(c,group){
 const enrolled=await paged(()=>c.db.from('academic_group_memberships').select('membership_id').eq('institution_id',c.school).eq('group_id',group).eq('group_role','student').eq('status','active').order('id'));
 if(!enrolled.length)return[];if(enrolled.length>500)throw Error('Choose a section with up to 500 students.');
 const ids=enrolled.map(m=>m.membership_id),members=await c.db.from('institution_memberships').select('id,user_id').eq('institution_id',c.school).eq('status','active').in('role',['student','university_student']).in('id',ids);if(members.error)throw members.error;
 if(!members.data?.length)return[];
 const people=await c.db.from('profiles').select('id,full_name').in('id',(members.data||[]).map(m=>m.user_id));if(people.error)throw people.error;
 const pref=await c.db.from('noor_student_display_preferences').select('membership_id,roll_number').eq('institution_id',c.school).in('membership_id',ids);if(pref.error)throw pref.error;
 return (members.data||[]).map(m=>({...m,name:people.data?.find(p=>p.id===m.user_id)?.full_name||'Student',roll:pref.data?.find(p=>p.membership_id===m.id)?.roll_number||'—'})).sort((a,b)=>String(a.roll).localeCompare(String(b.roll),undefined,{numeric:true})||a.name.localeCompare(b.name));
}
function offset(date){const value=new Intl.DateTimeFormat('en',{timeZone:A().school?.timezone||'Asia/Kolkata',timeZoneName:'longOffset'}).formatToParts(new Date(date+'T12:00:00Z')).find(p=>p.type==='timeZoneName')?.value;return value==='GMT'?'+00:00':value?.replace('GMT','')||'+05:30';}
async function entry(c,host,mode,groups,initialGroup=null){
 const today=window.NOOR_SHARED_TIMETABLE.schoolDay(A().school?.timezone),classes=groups.filter(g=>g.group_type==='class');let students=[],request=0,dirty=false,saving=false;
 host.innerHTML='<form class="nm-entry"><div class="nm-fields"><label>Class<select name="class" aria-label="Class" required><option value="">Choose class</option>'+classes.map(g=>'<option value="'+E(g.id)+'">'+E(g.name)+'</option>').join('')+'</select></label><label>Section<select name="group" aria-label="Section" required><option value="">Choose class first</option></select></label><label>Date<input name="date" type="date" max="'+today+'" value="'+today+'" required></label>'+(mode==='marks'?'<label>Subject<input name="subject" required maxlength="140"></label><label>Assessment name<input name="title" required maxlength="180" placeholder="For example: Monthly test 1"></label><label>Category<select name="kind" aria-label="Category">'+['weekly','monthly','term1','term2','term3','exam'].map(k=>'<option value="'+k+'">'+({weekly:'Weekly Test',monthly:'Monthly Test',term1:'Term 1',term2:'Term 2',term3:'Term 3',exam:'Exam'}[k])+'</option>').join('')+'</select></label><label>Maximum marks<input name="maximum" required type="number" min="0.01" max="999999" step="0.01" value="100"></label>':'')+'</div><div class="nm-toolbar"><button type="button" class="btn light" data-load>Load students & saved entries</button><label>Find student<input name="find" type="search" placeholder="Name or roll number"></label></div><p class="nm-hint">'+(mode==='marks'?'Only rows with marks are saved. Zero is a valid mark. Blank rows remain unchanged. Matching manual assessments are updated; published digital test results stay separate.':'Every enrolled student needs one status. Review existing marks before saving.')+'</p><div data-register></div><div class="nm-savebar"><p role="status" data-entry-status>Choose a class and section.</p><button class="btn" type="submit" disabled>Save '+(mode==='marks'?'Marks':'Attendance')+'</button></div></form>';
 const form=host.querySelector('form'),f=form.elements,area=host.querySelector('[data-register]'),msg=host.querySelector('[data-entry-status]'),save=form.querySelector('[type=submit]');let loadedKey='';
 const selection=()=>[f.group.value,f.date.value,...(mode==='marks'?[f.subject.value.trim(),f.title.value.trim(),f.kind.value,f.maximum.value]:[])].join('|');
 const invalid=()=>{request++;loadedKey='';save.disabled=true;students=[];area.replaceChildren();form.classList.remove('nm-loaded');msg.textContent='Selection changed. Load students to continue.';dirty=false;};
 f.class.onchange=()=>{invalid();const sections=groups.filter(g=>g.group_type==='section'&&g.parent_group_id===f.class.value);f.group.innerHTML=sections.length?'<option value="">Choose section</option>'+sections.map(g=>'<option value="'+E(g.id)+'">'+E(g.name)+'</option>').join(''):f.class.value?'<option value="'+E(f.class.value)+'">Entire class</option>':'<option value="">Choose class first</option>';};
 ['group','date',...(mode==='marks'?['subject','title','kind','maximum']:[])].forEach(k=>f[k].addEventListener('change',invalid));
 f.find.oninput=()=>area.querySelectorAll('tbody tr').forEach(tr=>tr.hidden=!tr.textContent.toLowerCase().includes(f.find.value.trim().toLowerCase()));
 host.querySelector('[data-load]').onclick=async()=>{if(!form.reportValidity())return;const token=++request;let key=selection();save.disabled=true;msg.textContent='Loading enrolled students and saved entries…';
 try{await window.NOOR_PLATFORM_ACCESS?.requireFeature(mode==='marks'?'marks':'attendance');students=await roster(c,f.group.value);if(!same(c)||token!==request)return;
 let existing=[];
 if(mode==='attendance'){const sessions=await c.db.from('class_sessions').select('id').eq('institution_id',c.school).eq('academic_group_id',f.group.value).eq('title','Daily class attendance').gte('starts_at',f.date.value+'T00:00:00'+offset(f.date.value)).lte('starts_at',f.date.value+'T23:59:59'+offset(f.date.value)).order('created_at').limit(1);if(sessions.error)throw sessions.error;if(sessions.data?.length){const r=await c.db.from('attendance_records').select('student_membership_id,attendance_status').eq('institution_id',c.school).eq('session_id',sessions.data[0].id);if(r.error)throw r.error;existing=r.data||[];}}
 else{const r=await c.db.from('noor_assessment_results').select('student_membership_id,marks,max_marks,feedback').eq('institution_id',c.school).eq('academic_group_id',f.group.value).eq('subject_name',f.subject.value.trim()).eq('assessment_title',f.title.value.trim()).eq('assessment_kind',f.kind.value).eq('assessed_on',f.date.value).is('source_quiz_attempt_id',null);if(r.error)throw r.error;existing=r.data||[];if(token!==request||!same(c))return;if(existing.length){const maxima=[...new Set(existing.map(x=>Number(x.max_marks)))];if(maxima.length!==1)throw Error('Existing results have different maximum marks. Review the assessment first.');f.maximum.value=String(maxima[0]);key=selection();}}
 if(!same(c)||token!==request||key!==selection())return;
 area.innerHTML=students.length?'<div class="nm-scroll"><table><thead><tr><th>Student</th><th>Roll</th>'+(mode==='marks'?'<th>Marks</th><th>Feedback</th>':['present','absent','late','leave'].map(s=>'<th>'+s[0].toUpperCase()+s.slice(1)+'</th>').join(''))+'</tr></thead><tbody>'+students.map(s=>{const old=existing.filter(x=>x.student_membership_id===s.id);if(old.length>1)throw Error('Duplicate existing assessments found. Review the student’s results first.');const prev=old[0];return'<tr><th>'+E(s.name)+'</th><td>'+E(s.roll)+'</td>'+(mode==='marks'?'<td><input aria-label="Marks for '+E(s.name)+'" name="mark_'+s.id+'" type="number" step="0.01" min="0" max="'+E(f.maximum.value)+'" value="'+E(prev?.marks??'')+'"></td><td><input aria-label="Feedback for '+E(s.name)+'" name="feedback_'+s.id+'" maxlength="4000" value="'+E(prev?.feedback||'')+'"></td>':['present','absent','late','leave'].map(status=>'<td><label class="nm-att '+status+'"><input aria-label="'+E(status+' for '+s.name)+'" type="radio" name="att_'+s.id+'" value="'+status+'" '+(prev?.attendance_status===status?'checked':'')+'><span>'+(status==='leave'?'LV':status[0].toUpperCase())+'</span></label></td>').join(''))+'</tr>';}).join('')+'</tbody></table></div>':'<p>No active students enrolled in this selection.</p>';
 loadedKey=key;form.classList.toggle('nm-loaded',students.length>0);save.disabled=!students.length;dirty=false;msg.textContent=students.length+' enrolled student'+(students.length===1?'':'s')+' loaded. Existing entries are shown.';
 }catch(e){msg.textContent='Could not load: '+e.message;}};
 area.addEventListener('input',()=>{dirty=true;msg.textContent='Unsaved changes. Review and save.';});
 form.onsubmit=async event=>{event.preventDefault();if(saving||!same(c)||!loadedKey||loadedKey!==selection())return;saving=true;save.disabled=true;
 try{const records=mode==='marks'?collectMarks(form,students):attendanceRecords(form,students);if(!records.length)throw Error('Enter at least one student’s marks.');form.querySelectorAll('input,select,button').forEach(el=>el.disabled=true);msg.textContent='Saving '+records.length+' students…';const args={p_institution:c.school,p_group:f.group.value,p_date:f.date.value,p_records:records};if(mode==='marks')Object.assign(args,{p_subject:f.subject.value.trim(),p_title:f.title.value.trim(),p_kind:f.kind.value,p_max:Number(f.maximum.value)});
 const saved=await rpc(c,mode==='marks'?'noor_manager_save_marks':'noor_save_class_register',args);if(Number(mode==='marks'?saved:saved?.count)!==records.length)throw Error('Save count mismatch. Reload to verify records.');dirty=false;msg.textContent='Saved '+records.length+' student'+(records.length===1?'':'s')+'. Principal activity history is synced.';window.dispatchEvent(new CustomEvent(mode==='marks'?'noor:marks-saved':'noor:attendance-saved'));window.NOOR_PRINCIPAL_LIVE?.refresh();const root=host.closest('.nm-root');if(root)activity(c,root);
 }catch(e){msg.textContent='Not saved: '+e.message;}finally{saving=false;form.querySelectorAll('input,select,button').forEach(el=>el.disabled=false);}};
 host._hasUnsaved=()=>dirty;
 if(initialGroup){const chosen=groups.find(g=>g.id===initialGroup);if(!chosen)throw Error('Class/section is unavailable.');f.class.value=chosen.parent_group_id||chosen.id;f.class.onchange();f.group.value=chosen.id;if(f.group.value!==chosen.id)throw Error('Choose an available section.');await host.querySelector('[data-load]').onclick();}
}
function schoolSetup(c,groups){
  const setup=document.createElement('section');
  setup.className='nm-panel';
  const eligible=groups.filter(g=>['class','section'].includes(g.group_type));
  setup.innerHTML='<h2>School setup</h2><div class="nm-fields"><button type="button" class="btn light" data-setup-classes>Create Class / Section</button><button type="button" class="btn light" data-setup-timings>Period Timings</button><button type="button" class="btn light" data-setup-open-reports>Annual Reports</button></div><div class="nm-fields"><label>Class / section<select data-setup-group><option value="">Choose class or section</option>'+eligible.map(g=>{
   const parent=eligible.find(x=>x.id===g.parent_group_id);
   return '<option value="'+E(g.id)+'">'+E(parent?parent.name+' · '+g.name:g.name)+'</option>';
  }).join('')+'</select></label><button type="button" class="btn light" data-setup-reports disabled>Subjects &amp; Exam Names</button><button type="button" class="btn light" data-setup-calendar>Upload School Calendar</button><button type="button" class="btn" data-school-export>Download All School Reports</button></div><p role="status" data-setup-status></p>';
  const picker=setup.querySelector('[data-setup-group]'),reports=setup.querySelector('[data-setup-reports]'),status=setup.querySelector('[data-setup-status]');
  picker.onchange=()=>{reports.disabled=!picker.value;status.textContent='';};
  reports.onclick=async()=>{
   if(!same(c)||!picker.value)return;
   reports.disabled=true;
   try{await window.NOOR_ANNUAL_REPORTS.principalSettings(picker.value);}
   catch(error){status.textContent=error.message;}
   finally{reports.disabled=!picker.value;}
  };
  setup.querySelector('[data-setup-classes]').onclick=()=>{if(same(c))A().openView('classes');};
  setup.querySelector('[data-setup-open-reports]').onclick=()=>{if(same(c))A().openView('class-performance');};
  setup.querySelector('[data-setup-timings]').onclick=()=>{if(same(c))window.NOOR_SHARED_TIMETABLE.openSlots();};
  const exportButton=setup.querySelector('[data-school-export]');
  exportButton.onclick=async()=>{
   if(!same(c))return;
   exportButton.disabled=true;status.textContent='Preparing school reports…';
   try{
    await window.NOOR_ANNUAL_REPORTS.downloadSchool(count=>{if(status.isConnected)status.textContent=count+' student reports ready.';});
    status.textContent='Excel workbook downloaded.';
   }catch(error){status.textContent=error.message;}
   finally{exportButton.disabled=false;}
  };
  setup.querySelector('[data-setup-calendar]').onclick=()=>{if(same(c))window.NOOR_CALENDAR_IMPORT.open();};
 return setup;
}
function setupDraft(c,groups){
 const panel=document.createElement('section');panel.className='nm-panel';
 const selected=(items)=>items.map(group=>'<option value="'+E(group.id)+'">'+E([groups.find(p=>p.id===group.parent_group_id)?.name,group.name].filter(Boolean).join(' · '))+'</option>').join('');
 const classes=groups.filter(group=>group.group_type==='class'),reportGroups=groups.filter(group=>['class','section'].includes(group.group_type));
 panel.innerHTML='<form><h2>Set up your school</h2>'+
  '<fieldset><legend>Class and sections</legend><div class="nm-fields"><label>Existing class<select name="class_id"><option value="">Choose class</option>'+selected(classes)+'</select></label><label>Or new class<input name="class_name" maxlength="160"></label><label>New class type<select name="education_path"><option value="school">School</option><option value="university">College</option></select></label><label>New sections<textarea name="sections" rows="2" placeholder="One section per line"></textarea></label></div></fieldset>'+
  '<fieldset><legend>Subjects and exam names</legend><div class="nm-fields"><label>Apply to<select name="report_group"><option value="">Class selected above</option>'+selected(reportGroups)+'</select></label><label>Subjects<textarea name="subjects" rows="3" placeholder="One subject per line"></textarea></label><label>Term 1 name<input name="term1" maxlength="90"></label><label>Term 2 name<input name="term2" maxlength="90"></label><label>Final exam name<input name="term3" maxlength="90"></label></div></fieldset>'+
  '<fieldset><legend>Period timings</legend><div data-slot-rows></div><button type="button" class="btn light" data-add-slot>Add period</button></fieldset>'+
  '<fieldset><legend>School calendar and stamp</legend><button type="button" class="btn light" data-stage-calendar>Upload and review calendar</button><p data-calendar-draft></p><label>School stamp image<input name="stamp" type="file" accept="image/png,image/jpeg,image/webp"></label></fieldset>'+
  '<div class="nm-fields"><button class="btn" type="submit">Save All</button></div><p data-draft-status role="status"></p></form>';
 const form=panel.querySelector('form'),f=form.elements,status=panel.querySelector('[data-draft-status]'),slotRows=panel.querySelector('[data-slot-rows]');
 let calendar=[];
 panel.querySelector('[data-add-slot]').onclick=()=>{
  if(slotRows.children.length>=20)return;
  const row=document.createElement('div');row.className='nm-fields';
  row.innerHTML='<label>Period number<input data-period-number type="number" min="1" max="20" required></label><label>Start<input data-start-time type="time" required></label><label>End<input data-end-time type="time" required></label><button type="button" class="btn light">Remove period</button>';
  row.querySelector('button').onclick=()=>row.remove();slotRows.append(row);
 };
 panel.querySelector('[data-stage-calendar]').onclick=()=>{if(same(c))window.NOOR_CALENDAR_IMPORT.open({stage:rows=>{
  if(!same(c)||!panel.isConnected)return;
  calendar=rows;panel.querySelector('[data-calendar-draft]').textContent=rows.length+' reviewed dates ready to save.';
 }});};
 const lines=value=>[...new Set(value.split(/\r?\n/).map(item=>item.trim()).filter(Boolean))];
 form.onsubmit=async event=>{
  event.preventDefault();if(!same(c))return;
  const button=form.querySelector('[type=submit]');if(button.disabled)return;
  button.disabled=true;status.textContent='Saving school setup…';
  try{
   const sections=lines(f.sections.value),subjects=lines(f.subjects.value);
   const exams=Object.fromEntries(['term1','term2','term3'].map(key=>[key,f[key].value.trim()]).filter(([,value])=>value));
   const slots=[...slotRows.children].map(row=>({period_number:Number(row.querySelector('[data-period-number]').value),start_time:row.querySelector('[data-start-time]').value,end_time:row.querySelector('[data-end-time]').value}));
   if(new Set(slots.map(slot=>slot.period_number)).size!==slots.length)throw Error('Enter each period number once.');
   const file=f.stamp.files?.[0],className=f.class_name.value.trim();
   if(!className&&!sections.length&&!subjects.length&&!Object.keys(exams).length&&!slots.length&&!calendar.length&&!file)throw Error('Enter at least one change to save.');
   const payload={class_name:className,class_id:f.class_id.value,education_path:f.education_path.value,sections,report_group:f.report_group.value,slots,calendar};
   if(subjects.length)payload.subjects=subjects;
   if(Object.keys(exams).length)payload.exams=exams;
   if(file){const image=await window.NOOR_ANNUAL_REPORTS.approvalImage(file,'School stamp');payload.stamp={jpeg_base64:image.url.split(',')[1],width:image.width,height:image.height};}
   if(!same(c))throw Error('Account changed.');
   await rpc(c,'noor_save_school_setup',{p_institution:c.school,p_setup:payload});
   window.dispatchEvent(new CustomEvent('noor:timetable-saved'));
   if(panel.isConnected){
    await tasks(document.getElementById('view-manager-tasks'),'School setup saved.');
   }
  }catch(error){if(status.isConnected)status.textContent=error.message;}
  finally{button.disabled=false;}
 };
 return panel;
}
async function overview(view){
 const request=++version;
 view.textContent='Loading your dashboard…';
 try{
  const c=await context();
  if(request!==version||!same(c)||!view.isConnected)return;
  const root=document.createElement('section');
  root.className='nm-root';
  root.innerHTML='<header><div><h1>Manager Dashboard</h1><p>'+E(A().school?.name||'School')+'</p></div><button type="button" class="btn light" data-operations>Manager Operations</button></header><section class="nm-panel"><h2>School setup</h2><p>Set up classes, exams, period timings, calendar and reports.</p><button type="button" class="btn" data-school-tasks>Open Tasks</button></section>';
  root.querySelector('[data-operations]').onclick=()=>A().openView('manager');
  root.querySelector('[data-school-tasks]').onclick=()=>A().openView('manager-tasks');
  view.replaceChildren(root);
 }catch(error){if(request===version&&view.isConnected)view.textContent='Dashboard unavailable: '+error.message;}
}
async function tasks(view,savedMessage=""){
 const request=++version;
 view.textContent='Loading your school tasks…';
 try{
  const c=await context();
  const groups=(await window.NOOR_SCHOOL_STRUCTURE.fetchGroups(c.db,c.school)).filter(g=>g.is_active);
  if(request!==version||!same(c)||!view.isConnected)return;
  const root=document.createElement('section');
  root.className='nm-root';
  root.innerHTML='<header><div><h1>Tasks</h1><p>'+E(A().school?.name||'School')+'</p></div></header><p role="status" data-setup-complete></p><div data-task-setup></div><section class="nm-panel"><h2>Reports</h2><div class="nm-fields" data-task-reports></div></section><details data-task-tools><summary>Open existing tools and reports</summary></details>';
  root.querySelector('[data-setup-complete]').textContent=savedMessage;
  root.querySelector('[data-task-setup]').append(setupDraft(c,groups));
  const tools=schoolSetup(c,groups);
  root.querySelector('[data-task-reports]').append(tools.querySelector('[data-setup-open-reports]'),tools.querySelector('[data-school-export]'),tools.querySelector('[data-setup-status]'));
  root.querySelector('[data-task-tools]').append(tools);
  view.replaceChildren(root);
 }catch(error){if(request===version&&view.isConnected)view.textContent='School tasks unavailable: '+error.message;}
}
async function open(options={}){
 const activityOnly=options.activityOnly===true;
 const view=document.getElementById(activityOnly?'view-manager-activities':'view-manager');if(!view)return;const own=++version;view.innerHTML='<section class="panel">Loading your school manager workspace…</section>';
 try{const c=await context(),groups=activityOnly?[]:(await window.NOOR_SCHOOL_STRUCTURE.fetchGroups(c.db,c.school)).filter(g=>g.is_active);if(own!==version||!same(c))return;
 view.innerHTML='<section class="nm-root"><header><div><h1>Manager</h1><p>'+E(A().school?.name||'School')+' · Class attendance, marks and accountable activity</p></div><button type="button" class="btn light" data-refresh>Refresh activity</button></header><details class="nm-panel nm-accounts"><summary>Manager accounts &amp; joining</summary><p>Each person uses their own email and password. Additional managers join this school using its Management join code. Every manager keeps a separate activity history.</p><div class="nm-roster" data-manager-roster></div></details><div class="nm-tabs" role="group" aria-label="Manager tools"><button class="btn" data-mode="attendance" aria-pressed="true">Attendance</button><button class="btn light" data-mode="marks" aria-pressed="false">Enter Marks</button><button class="btn light" data-mode="activity" aria-pressed="false">Activity History</button></div><section class="nm-panel" data-editor></section><section class="nm-panel" data-history><header><h2>Manager activity</h2><span data-manager-sync role="status">Syncing…</span></header><label>Manager<select data-manager-filter aria-label="Manager"><option value="">All permitted managers</option></select></label><div data-manager-events></div><button type="button" class="btn light" data-older hidden>Older activity</button></section></section>';
 const root=view.querySelector('.nm-root'),editor=root.querySelector('[data-editor]');if(activityOnly){root.querySelector('h1').textContent='Manager Activities';root.querySelector('header p').textContent='Read-only attendance, marks and manager audit history';root.querySelector('.nm-tabs').remove();editor.remove();}else root.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{if(editor._hasUnsaved?.()&&!confirm('Discard unsaved entries and switch tools?'))return;root.querySelectorAll('[data-mode]').forEach(x=>{x.classList.toggle('light',x!==b);x.setAttribute('aria-pressed',String(x===b));});editor.hidden=b.dataset.mode==='activity';if(!editor.hidden)entry(c,editor,b.dataset.mode,groups);else root.querySelector('[data-history]').scrollIntoView({block:'start'});});
 const latest=()=>{root.querySelector('[data-manager-events]').dataset.expanded='';activity(c,root);};root.querySelector('[data-refresh]').onclick=latest;root.querySelector('[data-manager-filter]').onchange=latest;root.querySelector('[data-older]').onclick=()=>activity(c,root,true);if(!activityOnly)await entry(c,editor,'attendance',groups);await activity(c,root);connect(c,root);
 }catch(e){if(own===version)view.textContent='Manager workspace unavailable: '+e.message;}
}
async function openAttendance(group){
 await window.NOOR_PLATFORM_ACCESS?.requireFeature?.('attendance');const c=await context(),groups=(await window.NOOR_SCHOOL_STRUCTURE.fetchGroups(c.db,c.school)).filter(g=>g.is_active);if(!same(c))throw Error('Account changed.');const g=groups.find(x=>x.id===group);if(!g)throw Error('Class/section is unavailable in your school.');
 document.getElementById('noorDirectAttendance')?.close();const d=document.createElement('dialog');d.id='noorDirectAttendance';d.className='nh-record-dialog nm-root';const parent=groups.find(x=>x.id===g.parent_group_id);d.innerHTML='<header><div><h2>Attendance · '+E([parent?.name,g.name].filter(Boolean).join(' · '))+'</h2><small>'+E(A().school?.name||'School')+'</small></div><button type="button" data-close aria-label="Close">×</button></header><section class="nm-panel" data-direct-register></section>';document.querySelector('#workspace .content').append(d);d.showModal();const tick=setInterval(()=>{if(!same(c))d.close();},400);d.addEventListener('close',()=>{clearInterval(tick);d.remove();});d.querySelector('[data-close]').onclick=()=>{if(d.querySelector('[data-direct-register]')._hasUnsaved?.()&&!confirm('Discard unsaved attendance and close?'))return;d.close();};d.addEventListener('cancel',e=>{if(d.querySelector('[data-direct-register]')._hasUnsaved?.()&&!confirm('Discard unsaved attendance and close?'))e.preventDefault();});
 try{await entry(c,d.querySelector('[data-direct-register]'),'attendance',groups,group);}catch(error){if(same(c)&&d.isConnected)d.querySelector('[data-direct-register]').textContent=error.message;}
}
window.NOOR_MANAGER_WORKSPACE=Object.freeze({open,overview,tasks,openAttendance,context,collectMarks,attendanceRecords,activityHTML});
})();
