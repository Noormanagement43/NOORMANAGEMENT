/* Annual reports from actual school records. Never synthesize student marks or attendance. */
(()=>{'use strict';
const A=()=>window.NOOR_AI_APP||{};
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id=v=>/^[0-9a-f-]{36}$/i.test(String(v||''));
const date=(value,tz)=>{const a=new Intl.DateTimeFormat('en-GB',{timeZone:tz||'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value)),f=k=>a.find(x=>x.type===k)?.value;return f('year')+'-'+f('month')+'-'+f('day');};
const plus=(d,n)=>{let x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
const per=(x,y)=>y>0?Math.round(x/y*1000)/10:null;
const grade=v=>v==null?'—':v>=90?'A+':v>=80?'A':v>=70?'B':v>=60?'C':v>=50?'D':'Needs support';
const defaults={subject_names:[],exam_labels:{weekly:'Weekly Tests',monthly:'Monthly Tests',term1:'Term 1 Exam',term2:'Term 2 Exam',term3:'Term 3 (Final)'},exam_aliases:{weekly:['weekly','quiz'],monthly:['monthly'],term1:['term 1','first term'],term2:['term 2','second term'],term3:['term 3','third term','final exam']},non_working_weekdays:[0],region_code:'UNSET',include_official_holidays:true};
const examKeys=cfg=>[...['weekly','monthly','term1','term2','term3'].filter(k=>Object.hasOwn(cfg.exam_labels,k)),...Object.keys(cfg.exam_labels).filter(k=>!['weekly','monthly','term1','term2','term3'].includes(k))];
const finalKey=cfg=>Object.hasOwn(cfg.exam_labels,'term3')?'term3':examKeys(cfg).at(-1);
const active=c=>A().user?.id===c.user&&A().schoolId===c.school;
async function access(group,ownStudent=null){
 await window.NOOR_PLATFORM_ACCESS?.requireFeature?.("annual_cards");
 const a=A(),user=a.user?.id,school=a.schoolId;if(!user||!school||!id(group))throw Error('Select a class or section.');
 const auth=await a.db.auth.getUser();if(auth.error||auth.data?.user?.id!==user)throw Error('Sign in again.');
 const r=await a.db.from('institution_memberships').select('id,role').eq('institution_id',school).eq('user_id',user).eq('status','active').single();
 if(r.error||!r.data)throw Error('An active school membership is required.');
 const principal=['principal','school_admin','university_admin','academic_admin'].includes(r.data.role),teacher=['teacher','faculty'].includes(r.data.role);
 const student=['student','university_student'].includes(r.data.role);
 if(!principal&&!teacher&&(!student||ownStudent!==r.data.id))throw Error('You can only open your own report.');
 const g=await a.db.from('academic_groups').select('id,name,group_type,parent_group_id,homeroom_teacher_membership_id').eq('institution_id',school).eq('is_active',true).eq('id',group).single();
 if(g.error)throw Error('Class or section not found in your school.');
 if(teacher){const x=await a.db.from('academic_group_memberships').select('id').eq('institution_id',school).eq('membership_id',r.data.id).eq('group_id',group).eq('status','active').in('group_role',['teacher','faculty']).limit(1);if(x.error||!x.data?.length)throw Error('Choose your assigned class/section to open the annual report.');if(g.data.homeroom_teacher_membership_id&&g.data.homeroom_teacher_membership_id!==r.data.id)throw Error('Only the designated class teacher may open this report.');}
 const c={db:a.db,user,school,principal,teacher,student:student?r.data.id:null,group:g.data,schoolInfo:a.school||{}};
 if(!active(c))throw Error('Account changed.');return c;
}
async function paged(build){const all=[];for(let start=0;start<15000;start+=450){const q=await build().range(start,start+449);if(q.error)throw q.error;all.push(...(q.data||[]));if((q.data||[]).length<450)break;}return all;}
async function groupSettings(c){const ids=[c.group.id,...(c.group.parent_group_id?[c.group.parent_group_id]:[])];const r=await c.db.from('noor_group_report_settings').select('academic_group_id,subject_names,exam_labels,exam_aliases').eq('institution_id',c.school).in('academic_group_id',ids);if(r.error)throw r.error;return r.data?.find(x=>x.academic_group_id===c.group.id)||r.data?.find(x=>x.academic_group_id===c.group.parent_group_id)||null;}
async function load(c,s){
 if(c.student&&s.membership_id!==c.student)throw Error('You can only open your own report.');
 if(!id(s.membership_id))throw Error('Choose a valid student from the school performance table.');
 const tz=c.schoolInfo.timezone||'Asia/Kolkata',today=window.NOOR_SHARED_TIMETABLE?.schoolDay(tz)||date(new Date(),tz);
 const [yearRes,settingsRes,memberRes,groupsRes,detailsRes]=await Promise.all([
  c.db.from('academic_years').select('label,start_date,end_date,is_current').eq('institution_id',c.school).order('is_current',{ascending:false}).order('start_date',{ascending:false}).limit(1),
  c.db.from('noor_report_settings').select('subject_names,exam_labels,exam_aliases,non_working_weekdays,region_code,include_official_holidays').eq('institution_id',c.school).maybeSingle(),
  c.db.from('academic_group_memberships').select('group_id').eq('institution_id',c.school).eq('membership_id',s.membership_id).eq('group_role','student').eq('status','active'),
  c.db.from('academic_groups').select('id,parent_group_id,group_type').eq('institution_id',c.school).eq('is_active',true),
  c.db.from('noor_student_report_details').select('admission_number,father_name,mother_name').eq('institution_id',c.school).eq('student_membership_id',s.membership_id).maybeSingle()]);
 s={...s,...(detailsRes.data||{})};
 for(const x of [yearRes,settingsRes,memberRes,groupsRes,detailsRes])if(x.error)throw x.error;
 const groupCfg=await groupSettings(c);if(groupCfg)settingsRes.data={...(settingsRes.data||{}),...groupCfg};
 const yr=Number(today.slice(0,4))-(Number(today.slice(5,7))<6?1:0);
 const year=yearRes.data?.[0]||{label:yr+'-'+String((yr+1)%100).padStart(2,'0'),start_date:yr+'-06-01',end_date:(yr+1)+'-05-31',provisional:true};
 const cfg={...defaults,...(settingsRes.data||{}),exam_labels:settingsRes.data?.exam_labels&&Object.keys(settingsRes.data.exam_labels).length?settingsRes.data.exam_labels:defaults.exam_labels,exam_aliases:{...defaults.exam_aliases,...(settingsRes.data?.exam_aliases||{})}};
 const to=year.end_date<today?year.end_date:today;
 if(to<year.start_date)throw Error('This academic year has not started yet.');
 const enrolled=new Set((memberRes.data||[]).map(x=>x.group_id)),classId=c.group.group_type==='section'?c.group.parent_group_id:c.group.id;
 const sections=(groupsRes.data||[]).filter(g=>g.parent_group_id===classId&&enrolled.has(g.id)).map(g=>g.id);
 if(!enrolled.has(classId)&&!sections.length)throw Error('This student is not enrolled in the chosen class.');
 if(c.group.group_type==='section'&&!enrolled.has(c.group.id))throw Error('This student is not enrolled in the selected section.');
 const ids=[...new Set([classId,...(c.group.group_type==='section'?[c.group.id]:sections)])];
 const [holidays,sessions,marks,overrides]=await Promise.all([
  paged(()=>c.db.from('noor_calendar_events').select('academic_group_id,starts_at,ends_at').eq('institution_id',c.school).eq('kind','holiday').gte('starts_at',plus(year.start_date,-31)+'T00:00:00Z').lte('starts_at',plus(to,1)+'T23:59:59Z').order('starts_at')),
  paged(()=>c.db.from('class_sessions').select('id,starts_at,academic_group_id').eq('institution_id',c.school).in('academic_group_id',ids).eq('title','Daily class attendance').neq('session_status','cancelled').gte('starts_at',year.start_date+'T00:00:00Z').lte('starts_at',plus(to,1)+'T23:59:59Z').order('starts_at')),
  paged(()=>c.db.from('noor_assessment_results').select('assessment_title,subject_name,assessed_on,marks,max_marks,feedback,assessment_kind').eq('institution_id',c.school).eq('student_membership_id',s.membership_id).in('academic_group_id',ids).gte('assessed_on',year.start_date).lte('assessed_on',to).order('assessed_on')),
  paged(()=>c.db.from('noor_calendar_day_overrides').select('day,is_working').eq('institution_id',c.school).gte('day',year.start_date).lte('day',to).order('day'))]);
 if(!active(c))throw Error('Account changed.');
 const firstYear=Number(year.start_date.slice(0,4)),lastYear=Number(to.slice(0,4));
 const official=[];for(let y=firstYear;y<=lastYear;y++)official.push(...(window.NOOR_HOLIDAY_ENGINE?.holidays(cfg.region_code,y,cfg.include_official_holidays)||[]));
 const off=new Set(official.map(x=>x.date).filter(x=>x>=year.start_date&&x<=to));
 for(const h of holidays){if(h.academic_group_id&&!ids.includes(h.academic_group_id))continue;const first=date(h.starts_at,tz),last=date(h.ends_at||h.starts_at,tz);for(let d=first;d<=last&&off.size<600;d=plus(d,1)){if(d>=year.start_date&&d<=to)off.add(d);}}
 const workingOverrides=new Set();
 for(const x of overrides){if(x.is_working){off.delete(x.day);workingOverrides.add(x.day);}else off.add(x.day);}
 const calculated=window.NOOR_HOLIDAY_ENGINE?.workingDates(year.start_date,to,cfg.non_working_weekdays||[0],[...off]);
 if(!calculated)throw Error('School holiday calendar is unavailable. Refresh NOOR.');
 const schoolDays=[...new Set([...calculated,...workingOverrides])].sort();
 const days=new Map(schoolDays.map(d=>[d,[]]));
 for(const x of sessions){const d=date(x.starts_at,tz);if(days.has(d))days.get(d).push(x.id);}
 const allIDs=[...new Set([...days.values()].flat())],records=[];
 for(let i=0;i<allIDs.length;i+=70){const batch=await paged(()=>c.db.from('attendance_records').select('session_id,attendance_status,marked_at').eq('institution_id',c.school).eq('student_membership_id',s.membership_id).in('session_id',allIDs.slice(i,i+70)).order('marked_at',{ascending:false}));records.push(...batch);}
 if(!active(c))throw Error('Account changed.');
 const saved=new Map();for(const rec of records){const old=saved.get(rec.session_id);if(!old||String(rec.marked_at)>String(old.marked_at))saved.set(rec.session_id,rec);}
 const months=new Map();
 for(const [d,list] of [...days.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){const key=d.slice(0,7),row=months.get(key)||{key,working:0,present:0,absent:0,late:0,leave:0,unmarked:0};row.working++;
 const record=list.map(x=>saved.get(x)).filter(Boolean).sort((a,b)=>String(b.marked_at).localeCompare(String(a.marked_at)))[0],status=record?.attendance_status;
 if(status==='present'||status==='late'){row.present++;if(status==='late')row.late++;}else if(status==='absent')row.absent++;else if(status==='leave')row.leave++;else row.unmarked++;months.set(key,row);}
 const monthly=[...months.values()],working=monthly.reduce((n,x)=>n+x.working,0),present=monthly.reduce((n,x)=>n+x.present,0),unmarked=monthly.reduce((n,x)=>n+x.unmarked,0),absent=monthly.reduce((n,x)=>n+x.absent,0),late=monthly.reduce((n,x)=>n+x.late,0);
 const subjectMap=new Map(),kinds=examKeys(cfg).reverse();
 for(const m of marks){const key=String(m.subject_name||'').trim();if(!key)continue;if(!subjectMap.has(key))subjectMap.set(key,{name:key,...Object.fromEntries([...kinds,'other'].map(k=>[k,[]]))});const title=String(m.assessment_title||'').toLowerCase();const kind=m.assessment_kind==='weekly_quiz'&&kinds.includes('weekly')?'weekly':m.assessment_kind==='monthly_test'&&kinds.includes('monthly')?'monthly':kinds.includes(m.assessment_kind)?m.assessment_kind:kinds.find(k=>title===String(cfg.exam_labels[k]).toLowerCase())||kinds.find(k=>(cfg.exam_aliases?.[k]||[]).some(word=>word&&title.includes(String(word).toLowerCase())))||'other';subjectMap.get(key)[kind].push(m);}
 for(const n of cfg.subject_names||[]){const key=String(n).trim();if(key&&!subjectMap.has(key))subjectMap.set(key,{name:key,...Object.fromEntries([...kinds,'other'].map(k=>[k,[]]))});}
 const score=arr=>{const got=arr.reduce((n,x)=>n+Number(x.marks||0),0),max=arr.reduce((n,x)=>n+Number(x.max_marks||0),0);return max?{got,max,pct:per(got,max)}:null;};
 const subjects=[...subjectMap.values()].map(row=>({name:row.name,...Object.fromEntries([...kinds,'other'].map(k=>[k,score(row[k])]))}));
 const finalExam=finalKey(cfg),got=subjects.reduce((n,x)=>n+(x[finalExam]?.got||0),0),max=subjects.reduce((n,x)=>n+(x[finalExam]?.max||0),0);
 const ranking=await c.db.rpc('noor_class_performance',{p_institution:c.school,p_group:c.group.id,p_from:year.start_date,p_to:to});
 if(ranking.error)throw ranking.error;
 const annualRank=(ranking.data?.students||[]).find(x=>x.membership_id===s.membership_id)?.rank??null;
 if(!active(c))throw Error('Account changed.');
 return {c,s,year,cfg,monthly,holidays:off.size,officialHolidayCoverage:cfg.region_code==='TS'?'Telangana official 2026':'Principal calendar only',summary:{working,present,absent,late,unmarked,pct:per(present,working-unmarked)},subjects,final:{got,max,pct:per(got,max)},annualRank,remarks:marks.filter(x=>x.feedback).at(-1)?.feedback||'',marksCount:marks.length};
}
function monthRows(d){const out=[],start=Number(d.year.start_date.slice(0,4)),m=Number(d.year.start_date.slice(5,7))-1;for(let i=0;i<12;i++){const x=new Date(Date.UTC(start,m+i,1)),key=x.toISOString().slice(0,7);if(key>d.year.end_date.slice(0,7))break;out.push({name:x.toLocaleString('en-IN',{month:'long',timeZone:'UTC'}),...(d.monthly.find(q=>q.key===key)||{working:0,present:0,absent:0,late:0,leave:0,unmarked:0})});}return out;}
const value=x=>x==null?'—':E(x);
function reportHTML(d,type){
 const attendance=type==='attendance',logo=d.c.schoolInfo.logo_url||'',avatar=d.s.photo||'',school=d.c.schoolInfo.name||'School',className=d.s.class_label||d.c.group.name||'Class';
 const picture=avatar.startsWith('https://')?'<img src="'+E(avatar)+'" alt="Student photograph">':'<span>'+E((d.s.name||'S')[0])+'</span>';
 const title=attendance?'ANNUAL ATTENDANCE REPORT':'ANNUAL MARKS REPORT CARD';
 const header='<div class="nar-brand"><span>'+(logo.startsWith('https://')?'<img src="'+E(logo)+'" alt="School logo">':'◆')+' '+E(school)+'</span><b>PRIMARY SCHOOL REPORT</b></div><div class="nar-head"><div class="nar-student">'+picture+'<div><small>STUDENT:</small><h2>'+E(d.s.name||'Student')+'</h2><small>CLASS & SEC:</small><strong>'+E(className)+'</strong><small>ROLL: '+E(d.s.roll_number||'—')+'</small></div></div><div><h1>'+E(title)+'</h1><p>Academic Year: '+E(d.year.label)+(d.year.provisional?' · Provisional':'')+'</p></div></div>';
 const columns=attendance?['Month','Working Days','Days Present','Attendance']:['Subjects',...examKeys(d.cfg).map(k=>d.cfg.exam_labels[k]||k),'Grade'];
 const rows=attendance?monthRows(d).map(x=>[x.name,x.working||'—',x.working?x.present:'—',x.working!==x.unmarked?per(x.present,x.working-x.unmarked)+'%'+(x.unmarked?' *':''):'—']):d.subjects.map(x=>[x.name,...examKeys(d.cfg).map(k=>x[k]?(k==='weekly'||k==='monthly'?x[k].pct+'%':x[k].got+'/'+x[k].max):'—'),grade(x[finalKey(d.cfg)]?.pct??null)]);
 const totals=!attendance&&rows.length&&window.NOOR_REPORT_FILES?.marksTotals(d.subjects,examKeys(d.cfg));
 const footer=totals?'<tfoot><tr><th scope="row">Total</th>'+totals.slice(1).map(value=>'<td>'+E(value)+'</td>').join('')+'</tr></tfoot>':'';
 const table='<table class="nar-table"><thead><tr>'+columns.map(x=>'<th>'+E(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(x=>'<tr>'+x.map(y=>'<td>'+E(y)+'</td>').join('')+'</tr>').join('')+'</tbody>'+footer+'</table>';
 const stats=attendance?[
  ['Working days',d.summary.working],['Present',d.summary.present],['Absent',d.summary.absent],
  ['Late',d.summary.late],['Unmarked',d.summary.unmarked],['Recorded attendance',d.summary.pct==null?'—':d.summary.pct+'%']
 ]:d.final.max?[
  ['Final marks',d.final.got+'/'+d.final.max],['Final percentage',d.final.pct+'%'],...(d.annualRank==null?[]:[['Class rank',d.annualRank]])
 ]:[];
 const summary=stats.length?'<dl class="nar-compact-summary">'+stats.map(([label,value])=>'<div><dt>'+E(label)+'</dt><dd>'+E(value)+'</dd></div>').join('')+'</dl>':'';
 const identity='<dl class="nar-compact-summary nar-identity">'+[['Admission Number',d.s.admission_number],['Father’s Name',d.s.father_name],['Mother’s Name',d.s.mother_name]].map(([label,val])=>'<div><dt>'+E(label)+'</dt><dd>'+E(val||'Not recorded')+'</dd></div>').join('')+'</dl>';
 const approvals=(d.approvals||[]).filter(Boolean).map(image=>'<figure><img src="'+E(image.url)+'" alt="'+E(image.label)+'"><figcaption>'+E(image.label)+'</figcaption></figure>').join('');
 return '<article class="nar-paper'+(attendance?' nar-attendance-paper':'')+'"><div class="nar-report-content">'+header+identity+
  '<div class="nar-layout"><main>'+table+(!rows.length?'<p>No marks have been recorded yet.</p>':'')+'</main></div>'+summary+
  (attendance&&d.summary.unmarked?'<p class="nar-coverage">Attendance % uses marked days.</p>':'')+
  (!attendance&&d.remarks?'<p class="nar-coverage"><strong>Teacher’s remark</strong> '+E(d.remarks)+'</p>':'')+
  (approvals?'<footer class="nar-approvals">'+approvals+'</footer>':'')+'</div></article>';
}
async function approvalImage(file,label){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('Choose a PNG, JPG or WebP image up to 5 MB.');
 const source=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=source;await image.decode();
  const scale=Math.min(1,720/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const url=canvas.toDataURL('image/jpeg',.92);
  return {label,url,width:canvas.width,height:canvas.height,bytes:Uint8Array.from(atob(url.split(',')[1]),ch=>ch.charCodeAt(0))};
 }finally{URL.revokeObjectURL(source);}
}

function signatureKey(c){return 'noor-report-signature:'+c.school+':'+c.user;}
function savedSignature(c){
 try{
  const data=JSON.parse(localStorage.getItem(signatureKey(c))||'null');
  if(!data||!/^data:image\/jpeg;base64,/.test(data.url)||!(data.width>0&&data.height>0))return null;
  return {...data,label:'Teacher signature',bytes:Uint8Array.from(atob(data.url.split(',')[1]),ch=>ch.charCodeAt(0))};
 }catch{return null;}
}
async function signaturePdf(file){
 if(file.type!=='application/pdf'||file.size>5*1024*1024)throw Error('Choose a signature PDF up to 5 MB.');
 const url='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/';
 const lib=await import(url+'pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc=url+'pdf.worker.min.mjs';
 const task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false});
 try{
  const pdf=await task.promise;
  if(pdf.numPages!==1)throw Error('Upload a one-page PDF containing just your signature.');
  const page=await pdf.getPage(1),base=page.getViewport({scale:1});
  const viewport=page.getViewport({scale:Math.min(3,1400/Math.max(base.width,base.height))});
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  await page.render({canvasContext:ctx,viewport,background:'#fff'}).promise;
  const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
  let left=canvas.width,top=canvas.height,right=-1,bottom=-1;
  for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
   const i=(y*canvas.width+x)*4;
   if(Math.min(data[i],data[i+1],data[i+2])<225){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
  }
  if(right<left)throw Error('The PDF appears blank.');
  const out=document.createElement('canvas');out.width=right-left+17;out.height=bottom-top+17;
  const painted=out.getContext('2d');painted.fillStyle='#fff';painted.fillRect(0,0,out.width,out.height);
  painted.drawImage(canvas,left,top,right-left+1,bottom-top+1,8,8,right-left+1,bottom-top+1);
  return {url:out.toDataURL('image/jpeg',.92),width:out.width,height:out.height};
 }finally{await task.destroy();}
}
function signatureSettings(host){
 const a=A();if(!host||a.profile?.role!=='teacher'||a.profile.status!=='active'||!a.user?.id||!a.schoolId)return;
 const c={user:a.user.id,school:a.schoolId};
 host.innerHTML='<section class="panel"><h3>Report signature</h3><label>Upload signature PDF<input type="file" accept="application/pdf,.pdf"></label><div data-sign-preview></div><button type="button" class="btn light" data-remove-signature hidden>Remove signature</button><p data-sign-status role="status"></p></section>';
 const input=host.querySelector('input'),preview=host.querySelector('[data-sign-preview]'),remove=host.querySelector('[data-remove-signature]'),msg=host.querySelector('[data-sign-status]');
 function draw(){const saved=savedSignature(c);preview.innerHTML=saved?'<img src="'+E(saved.url)+'" alt="Saved teacher signature" style="max-width:160px;max-height:65px;background:white;object-fit:contain">':'';remove.hidden=!saved;}
 input.onchange=async()=>{
  const file=input.files?.[0];if(!file||!active(c))return;
  input.disabled=true;msg.textContent='Preparing signature…';
  try{const image=await signaturePdf(file);if(active(c)){localStorage.setItem(signatureKey(c),JSON.stringify(image));draw();msg.textContent='Signature saved on this device.';}}
  catch(error){msg.textContent='Could not save signature: '+error.message;}
  finally{input.disabled=false;input.value='';}
 };
 remove.onclick=()=>{if(active(c)){try{localStorage.removeItem(signatureKey(c));draw();msg.textContent='Signature removed.';}catch(error){msg.textContent=error.message;}}};draw();
}
async function openOwn(host){
 const a=A(),user=a.user?.id,school=a.schoolId;if(!host||a.profile?.role!=='student'||!user||!school)return;
 host.innerHTML='<section class="panel"><h1>My Reports</h1><p data-own-report-status>Loading your report…</p></section>';
 const status=host.querySelector('[data-own-report-status]');
 try{
  const auth=await a.db.auth.getUser();if(auth.error||auth.data?.user?.id!==user)throw Error('Sign in again.');
  const m=await a.db.from('institution_memberships').select('id,role').eq('institution_id',school).eq('user_id',user).eq('status','active').single();
  if(m.error||!['student','university_student'].includes(m.data?.role))throw Error('Active student membership required.');
  const memberships=await a.db.from('academic_group_memberships').select('group_id').eq('institution_id',school).eq('membership_id',m.data.id).eq('group_role','student').eq('status','active');
  if(memberships.error)throw memberships.error;
  const groups=await window.NOOR_SCHOOL_STRUCTURE.fetchGroups(a.db,school),ids=new Set((memberships.data||[]).map(row=>row.group_id));
  const available=groups.filter(g=>g.is_active&&ids.has(g.id));
  const group=available.find(g=>g.group_type==='section'&&g.id===a.profile.section_id)||available.find(g=>g.group_type==='section')||available.find(g=>g.group_type==='class');
  if(!group)throw Error('Your school has not assigned a class yet.');
  if(!active({user,school})||!status.isConnected||!host.classList.contains('active'))return;
  const show=()=>open({membership_id:m.data.id},group.id,'marks').catch(error=>{if(status.isConnected)status.textContent=error.message;});
  status.innerHTML='<button type="button" class="btn">Open my report</button>';
  status.querySelector('button').onclick=show;await show();
 }catch(error){if(status.isConnected)status.textContent=error.message;}
}
function stampImage(row){
 if(!row||!/^\/9j\/[A-Za-z0-9+/=]+$/.test(row.jpeg_base64))return null;
 return {label:'School stamp',url:'data:image/jpeg;base64,'+row.jpeg_base64,width:row.width,height:row.height,
  bytes:Uint8Array.from(atob(row.jpeg_base64),ch=>ch.charCodeAt(0))};
}
async function schoolStamp(c){
 const {data,error}=await c.db.from('noor_school_report_stamps').select('jpeg_base64,width,height').eq('institution_id',c.school).maybeSingle();
 if(error)throw error;
 return stampImage(data);
}
async function stampSettings(host){
 const a=A();if(!host||!['manager','principal','owner'].includes(a.profile?.role)||a.profile.status!=='active')return;
 const c={db:a.db,user:a.user?.id,school:a.schoolId};if(!c.user||!c.school)return;
 host.innerHTML='<section class="panel"><h3>School report stamp</h3><label>Upload stamp image<input type="file" accept="image/png,image/jpeg,image/webp" disabled></label><div data-stamp-preview></div><p role="status"></p></section>';
 const status=host.querySelector('[role=status]'),input=host.querySelector('input'),preview=host.querySelector('[data-stamp-preview]');
 const draw=image=>{preview.innerHTML=image?'<img src="'+E(image.url)+'" alt="School stamp" style="width:130px;height:65px;object-fit:contain;background:white">':'';};
 try{const stamp=await schoolStamp(c);if(!active(c)||!input.isConnected)return;draw(stamp);input.disabled=false;}
 catch(error){status.textContent=error.message;return;}
 input.onchange=async()=>{
  const file=input.files?.[0];if(!file||!active(c))return;
  input.disabled=true;
  try{
   const image=await approvalImage(file,'School stamp');
   if(!active(c)||!input.isConnected)return;
   const result=await c.db.from('noor_school_report_stamps').upsert({institution_id:c.school,jpeg_base64:image.url.split(',')[1],width:image.width,height:image.height,updated_at:new Date().toISOString()},{onConflict:'institution_id'});
   if(result.error)throw result.error;
   if(active(c)&&input.isConnected){draw(image);status.textContent='Saved. The school stamp will appear on new teacher reports.';}
  }catch(error){status.textContent=error.message;}
  finally{input.disabled=false;input.value='';}
 };
}
function studentDetails(d){
 const dialog=document.createElement('dialog');dialog.className='nar-config-dialog';
 const fields=[['admission_number','Admission Number',80],['father_name','Father’s Name',160],['mother_name','Mother’s Name',160]];
 dialog.innerHTML='<form><h2>Student report details</h2>'+fields.map(([key,label,max])=>'<label>'+label+'<input name="'+key+'" maxlength="'+max+'" value="'+E(d.s[key]||'')+'"></label>').join('')+'<button type="submit">Save details</button><button type="button" data-close>Cancel</button><p role="status"></p></form>';
 document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.showModal();
 const form=dialog.querySelector('form');
 form.onsubmit=async event=>{
  event.preventDefault();if(!active(d.c)||!d.c.principal)return;
  const button=form.querySelector('[type=submit]');button.disabled=true;
  try{
   const values=Object.fromEntries(fields.map(([k])=>[k,form.elements[k].value.trim()||null]));
   const result=await d.c.db.from('noor_student_report_details').upsert({institution_id:d.c.school,student_membership_id:d.s.membership_id,...values},{onConflict:'institution_id,student_membership_id'});
   if(result.error)throw result.error;if(!active(d.c))return;
   dialog.close();await open(d.s,d.c.group.id,'marks');
  }catch(error){form.querySelector('[role=status]').textContent=error.message;}
  finally{button.disabled=false;}
 };
}
async function downloadSchool(progress){
 const a=A(),school=a.schoolId,user=a.user?.id;
 if(!['manager','principal','owner'].includes(a.profile?.role))throw Error('School leadership access required.');
 const groups=(await window.NOOR_SCHOOL_STRUCTURE.fetchGroups(a.db,school)).filter(g=>g.is_active);
 const classes=groups.filter(g=>g.group_type==='class');
 if(!classes.length)throw Error('Create a class before exporting reports.');
 const ordered=classes.flatMap(klass=>[...groups.filter(g=>g.group_type==='section'&&g.parent_group_id===klass.id),klass]);
 const today=window.NOOR_SHARED_TIMETABLE.schoolDay(a.school?.timezone),seen=new Set(),reports=[];
 for(const group of ordered){
  if(!active({user,school}))throw Error('Account changed.');
  const c=await access(group.id);if(!c.principal)throw Error('School leadership access required.');
  const data=await window.NOOR_CLASS_PERFORMANCE.report(group.id,today,today);
  const students=(data.students||[]).filter(s=>!seen.has(s.membership_id)).sort((x,y)=>String(x.roll_number??'').localeCompare(String(y.roll_number??''),'en',{numeric:true}));
  const parent=classes.find(g=>g.id===group.parent_group_id);
  for(let i=0;i<students.length;i+=3){
   const items=students.slice(i,i+3);
   const batch=await Promise.all(items.map(s=>load(c,{...s,class_label:parent?parent.name+' · '+group.name:group.name})));
   if(!active(c))throw Error('Account changed.');
   items.forEach(s=>seen.add(s.membership_id));reports.push(...batch);progress(reports.length);
  }
 }
 if(!reports.length)throw Error('No enrolled students to export.');
 const year=reports[0].year;
 if(reports.some(d=>d.year.start_date!==year.start_date||d.year.end_date!==year.end_date))throw Error('The academic year changed. Try downloading again.');
 const files=window.NOOR_REPORT_FILES,name=String(a.school?.name||'School').replace(/[^a-z0-9-]+/gi,'-');
 files.download(files.bulkXlsx(reports),'NOOR-'+name+'-Annual-Reports.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
async function downloadAll(students,group,progress){
 const c=await access(group);
 if(c.student)throw Error('Only school staff may download class reports.');
 const reports=[];
 for(let offset=0;offset<students.length;offset+=3){
  const batch=await Promise.all(students.slice(offset,offset+3).map(student=>load(c,student)));
  if(!active(c))throw Error('Account changed.');
  reports.push(...batch);progress(reports.length);
 }
 if(!reports.length)throw Error('No students in this selection.');
 const files=window.NOOR_REPORT_FILES,year=reports[0].year;
 if(reports.some(d=>d.year.start_date!==year.start_date||d.year.end_date!==year.end_date))throw Error('The academic year changed. Try downloading again.');
 const name=String(c.group.name+'-'+year.label).replace(/[^a-z0-9-]+/gi,'-');
 files.download(files.bulkXlsx(reports),'NOOR-'+name+'-Annual-Reports.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
function exportReport(d,type,format){
 if(window.NOOR_PLATFORM_ACCESS&&!window.NOOR_PLATFORM_ACCESS.allowed('annual_cards'))throw Error('Annual reports are disabled.');
 if(!active(d.c))throw Error('Account changed. Sign in again.');
 if(!window.NOOR_REPORT_FILES)throw Error('Report file service is unavailable. Refresh the page.');
 return window.NOOR_REPORT_FILES.exportFile(d,type,format);
}
async function open(s,group,initialType='attendance',openEditor=false){
 const c=await access(group,s?.membership_id);
 if(c.student){const profile=A().profile;s={membership_id:c.student,name:profile.full_name,roll_number:profile.roll_number,class_label:profile.class_label};}
 document.getElementById('noor-annual-report-dialog')?.remove();
 const dlg=document.createElement('dialog');dlg.id='noor-annual-report-dialog';dlg.className='nar-dialog';dlg.innerHTML='<header class="nar-modal-top"><b>Annual Student Reports</b><button type="button" data-close aria-label="Close">✕</button></header><div data-report role="status">Loading saved attendance and marks…</div>';
 document.body.append(dlg);dlg.querySelector('[data-close]').onclick=()=>dlg.close();dlg.addEventListener('close',()=>dlg.remove());dlg.showModal();
 try{const d=await load(c,s);if(!active(c)||!dlg.isConnected)return;let type=initialType==='marks'?'marks':'attendance';d.approvals=[];
 if(!c.student){const stamp=await schoolStamp(c);if(!active(c)||!dlg.isConnected)return;if(stamp)d.approvals[1]=stamp;}
 const published=new Set();
 if(c.student){
  const result=await c.db.from('noor_signed_annual_reports').select('report_type').eq('institution_id',c.school).eq('student_membership_id',c.student).eq('year_start',d.year.start_date).eq('year_end',d.year.end_date);
  if(result.error)throw result.error;
  if(!active(c)||!dlg.isConnected)return;
  for(const row of result.data||[])published.add(row.report_type);
 }
 const render=()=>{
 const target=dlg.querySelector('[data-report]');
 target.innerHTML='<nav class="nar-tabs"><button data-type="attendance" aria-pressed="'+(type==='attendance')+'">Annual Attendance Report</button><button data-type="marks" aria-pressed="'+(type==='marks')+'">Annual Marks Report</button></nav>'+reportHTML(d,type)+
 '<div class="nar-actions"><button data-export="pdf">↓ PDF</button><button type="button" data-export="word" aria-label="Download Word" title="Download Word" style="min-width:44px;min-height:44px">'+window.NOOR_REPORT_FILES.formatIcon('word')+'</button><button type="button" data-export="excel" aria-label="Download Excel" title="Download Excel" style="min-width:44px;min-height:44px">'+window.NOOR_REPORT_FILES.formatIcon('excel')+'</button>'+(type==='marks'&&!c.student?'<button data-add-marks>Add / Upload Marks</button>':'')+(c.principal?'<button data-settings>Subjects &amp; Exams</button><button data-student-details>Edit student details</button>':'')+'</div>'+(c.teacher?'<div class="nar-upload-actions"><button type="button" class="btn light" data-sign-report>'+(d.approvals[0]?'Remove report signature':'Sign report')+'</button></div>':'')+'<p role="status" data-status></p>';
 const actions=target.querySelector('.nar-actions');
 if(c.teacher&&d.approvals[0]||c.student&&published.has(type)){
  const action=document.createElement('button');
  action.type='button';action.className='btn light';action.textContent=c.student?'Download signed PDF':'Publish signed PDF to student';
  actions.append(action);
  action.onclick=async()=>{
   if(!active(c))return;
   const reportType=type;
   const status=target.querySelector('[data-status]');
   action.disabled=true;
   try{
    if(c.student){
     const result=await c.db.from('noor_signed_annual_reports').select('pdf_base64').eq('institution_id',c.school)
      .eq('student_membership_id',c.student).eq('report_type',reportType)
      .eq('year_start',d.year.start_date).eq('year_end',d.year.end_date).single();
     if(result.error)throw result.error;
     if(!active(c)||!dlg.isConnected)return;
     const bytes=Uint8Array.from(atob(result.data.pdf_base64),ch=>ch.charCodeAt(0));
     window.NOOR_REPORT_FILES.download(bytes,'NOOR-signed-'+reportType+'.pdf','application/pdf');
     status.textContent='Signed report downloaded.';
    }else{
     const bytes=window.NOOR_REPORT_FILES.pdf(d,reportType),parts=[];
     for(let offset=0;offset<bytes.length;offset+=8192)parts.push(String.fromCharCode(...bytes.subarray(offset,offset+8192)));
     const result=await c.db.rpc('noor_publish_signed_annual_report',{p_institution:c.school,p_group:c.group.id,p_student:d.s.membership_id,p_type:reportType,p_start:d.year.start_date,p_end:d.year.end_date,p_pdf:btoa(parts.join(''))});
     if(result.error)throw result.error;
     status.textContent='Signed PDF published to this student’s My Reports.';
    }
   }catch(error){status.textContent=error.message;}
   finally{action.disabled=false;}
  };
 }
 target.querySelector('[data-sign-report]')?.addEventListener('click',()=>{
  if(!active(c)||!c.teacher)return;
  if(d.approvals[0]){delete d.approvals[0];render();return;}
  const image=savedSignature(c);
  if(!image){target.querySelector('[data-status]').textContent='Upload your signature PDF in Settings first.';return;}
  d.approvals[0]=image;render();
 });
 target.querySelector('[data-student-details]')?.addEventListener('click',()=>studentDetails(d));
 target.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{type=b.dataset.type;render();});
 target.querySelectorAll('[data-export]').forEach(b=>b.onclick=()=>{try{exportReport(d,type,b.dataset.export);target.querySelector('[data-status]').textContent='Report downloaded.';}catch(e){target.querySelector('[data-status]').textContent=e.message;}});
 target.querySelector('[data-settings]')?.addEventListener('click',()=>editSettings(c));target.querySelector('[data-add-marks]')?.addEventListener('click',()=>markEntry(d));};render();if(openEditor&&!c.student&&active(c)&&dlg.isConnected)markEntry(d);
 }catch(err){if(dlg.isConnected)dlg.querySelector('[data-report]').textContent='Report unavailable: '+err.message;}
}
async function markEntry(d){
 const c=d.c;if(!active(c)||(!c.principal&&!c.teacher))throw Error('Class teacher or principal access required.');
 document.getElementById('nar-marks-editor')?.remove();
 const dlg=document.createElement('dialog');dlg.id='nar-marks-editor';dlg.className='nar-config-dialog';
 const subjects=[...new Set((d.cfg.subject_names?.length?d.cfg.subject_names:d.subjects.map(x=>x.name)).filter(Boolean))];
 const today=window.NOOR_SHARED_TIMETABLE?.schoolDay(c.schoolInfo.timezone)||date(new Date(),c.schoolInfo.timezone);
 dlg.innerHTML='<form><h2>Upload Student Marks</h2><p>Student: '+E(d.s.name)+' · '+E(d.s.class_label||c.group.name)+' · '+E(d.year.label)+'</p>'+
 '<label>Subject'+(subjects.length?'<select name="subject" required>'+subjects.map(x=>'<option value="'+E(x)+'">'+E(x)+'</option>').join('')+'</select>':'<input name="subject" required maxlength="140" placeholder="Subject name">')+'</label>'+
 '<label>Assessment category<select name="kind">'+examKeys(d.cfg).map(k=>'<option value="'+k+'">'+E(d.cfg.exam_labels[k]||k)+'</option>').join('')+'</select></label>'+
 '<label>Assessment date<input name="date" type="date" required min="'+E(d.year.start_date)+'" max="'+E(today<d.year.end_date?today:d.year.end_date)+'" value="'+E(today)+'"></label>'+
 '<label>Marks obtained<input name="marks" type="number" step="0.01" min="0" required></label><label>Maximum marks<input name="max" type="number" step="0.01" min="0.01" required></label>'+
 '<label>Teacher feedback (optional)<textarea name="feedback" rows="3" maxlength="1000"></textarea></label>'+
 '<button type="submit">Save Marks</button><button type="button" data-close>Cancel</button><p role="status"></p></form>';
 document.body.append(dlg);dlg.querySelector('[data-close]').onclick=()=>dlg.close();dlg.addEventListener('close',()=>dlg.remove());dlg.showModal();
 const form=dlg.querySelector('form');form.onsubmit=async event=>{event.preventDefault();const submit=form.querySelector('[type=submit]'),msg=form.querySelector('[role=status]');submit.disabled=true;
 try{
  if(!active(c))throw Error('Account changed.');
  const subject=form.elements.subject.value.trim(),kind=form.elements.kind.value,marks=Number(form.elements.marks.value),max=Number(form.elements.max.value),assessed_on=form.elements.date.value;
  if(!subject||(d.cfg.subject_names?.length&&!d.cfg.subject_names.includes(subject))||!examKeys(d.cfg).includes(kind)||!(max>0)||marks<0||marks>max||!Number.isFinite(marks)||!Number.isFinite(max)||assessed_on<d.year.start_date||assessed_on>d.year.end_date||assessed_on>today)throw Error('Enter valid subject, date and marks (0 to maximum).');
  const payload={institution_id:c.school,academic_group_id:c.group.id,student_membership_id:d.s.membership_id,assessment_title:d.cfg.exam_labels[kind]||kind,subject_name:subject,assessed_on,marks,max_marks:max,feedback:form.elements.feedback.value.trim()||'',graded_by:c.user};
  const saved=await c.db.from('noor_assessment_results').insert(payload).select('id').single();if(saved.error)throw saved.error;
  window.dispatchEvent(new CustomEvent('noor:marks-saved'));msg.textContent='Saved to the school database.';dlg.close();await open(d.s,c.group.id);
 }catch(err){msg.textContent='Not saved: '+err.message;}finally{submit.disabled=false;}};
}
async function editSettings(c){
 if(!c.principal)throw Error('Principal permission required.');
 const row=await c.db.from('noor_report_settings').select('*').eq('institution_id',c.school).maybeSingle();if(row.error)throw row.error;
 const academic=await c.db.from('academic_years').select('id,label,start_date,end_date,is_current').eq('institution_id',c.school).order('is_current',{ascending:false}).order('start_date',{ascending:false}).limit(1);if(academic.error)throw academic.error;
 const custom=await groupSettings(c);if(custom)row.data={...(row.data||{}),...custom};
 const prior=academic.data?.[0]||null,now=window.NOOR_SHARED_TIMETABLE?.schoolDay(c.schoolInfo.timezone)||date(new Date(),c.schoolInfo.timezone),y=Number(now.slice(0,4))-(Number(now.slice(5,7))<6?1:0),year=prior||{label:y+'-'+String((y+1)%100).padStart(2,'0'),start_date:y+'-06-01',end_date:(y+1)+'-05-31'};
 const cfg={...defaults,...(row.data||{}),exam_labels:row.data?.exam_labels&&Object.keys(row.data.exam_labels).length?row.data.exam_labels:defaults.exam_labels,exam_aliases:{...defaults.exam_aliases,...(row.data?.exam_aliases||{})}};
 const old=document.getElementById('nar-config-dialog');if(old)old.remove();const dlg=document.createElement('dialog');dlg.id='nar-config-dialog';dlg.className='nar-config-dialog';
 dlg.innerHTML='<form><h2>Subjects & Exams · '+E(c.group.name)+'</h2><fieldset><legend>Academic Year</legend><label>Year label<input name="year_label" required maxlength="50" value="'+E(year.label)+'"></label><label>Start date<input name="year_start" type="date" required value="'+E(year.start_date)+'"></label><label>End date<input name="year_end" type="date" required value="'+E(year.end_date)+'"></label></fieldset><label>Subjects (one per line)<textarea name="subjects" rows="7">'+E((cfg.subject_names||[]).join('\n'))+'</textarea></label>'+
 examKeys(cfg).map(k=>'<label>'+E(k)+' display name<input name="label_'+k+'" value="'+E(cfg.exam_labels[k])+'" maxlength="90"></label><label>'+E(k)+' title keywords (comma separated)<input name="alias_'+k+'" value="'+E((cfg.exam_aliases?.[k]||[]).join(', '))+'"></label>').join('')+
 '<label>Additional exams (one name per line)<textarea name="extra_exams" rows="3" placeholder="Unit Test 1&#10;Pre-final"></textarea></label><fieldset><legend>Regional school holidays</legend><label>School state / region<select name="region_code"><option value="UNSET"'+(cfg.region_code==='UNSET'?' selected':'')+'>Choose your state</option><option value="TS"'+(cfg.region_code==='TS'?' selected':'')+'>Telangana · verified 2026 holidays</option><option value="OTHER"'+(cfg.region_code==='OTHER'?' selected':'')+'>Other state · use school calendar</option></select></label><label><input type="checkbox" name="regional_holidays" '+(cfg.include_official_holidays?'checked':'')+'> Deduct available verified regional general holidays automatically</label><p>Only Telangana general holidays for 2026 are published in this build. Other states and future years need approved school calendar events. Religious observances are not assumed to close a school.</p></fieldset><fieldset><legend>Non-working days</legend><label><input type="checkbox" name="sunday" '+((cfg.non_working_weekdays||[]).includes(0)?'checked':'')+'> Sunday</label><label><input type="checkbox" name="saturday" '+((cfg.non_working_weekdays||[]).includes(6)?'checked':'')+'> Saturday</label></fieldset><label>School logo (up to 3 MB)<input type="file" name="logo" accept="image/png,image/jpeg,image/webp"></label><button type="submit">Save Settings</button><button type="button" data-close>Cancel</button><p role="status"></p></form>';
 document.body.append(dlg);dlg.querySelector('[data-close]').onclick=()=>dlg.close();dlg.addEventListener('close',()=>dlg.remove());dlg.showModal();const testButton=document.createElement('button');testButton.type='button';testButton.className='btn light';testButton.textContent='Online Test · Marks, Questions & Formats';testButton.onclick=()=>window.NOOR_WEEKLY_QUIZ.settings(c.group.id).catch(e=>A().toast?.(e.message,'error'));dlg.querySelector('form').prepend(testButton);
 dlg.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=e.target,b=f.querySelector('[type=submit]'),status=f.querySelector('[role=status]');b.disabled=true;try{
  if(!active(c))throw Error('Account changed.');
  const start=f.elements.year_start.value,end=f.elements.year_end.value,yearLabel=f.elements.year_label.value.trim();
  if(!start||!end||start>=end||!yearLabel||yearLabel.length>50)throw Error('Enter a valid academic year and label.');
  const names=f.elements.subjects.value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).slice(0,30);
  const labels={},aliases={};for(const k of examKeys(cfg)){labels[k]=f.elements['label_'+k].value.trim().slice(0,90)||cfg.exam_labels[k];aliases[k]=[...new Set([...f.elements['alias_'+k].value.split(',').map(s=>s.trim()).filter(Boolean),cfg.exam_labels[k]])].slice(0,30);}
  for(const name of (f.elements.extra_exams?.value||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean)){if(Object.keys(labels).length>=15)throw Error('Use at most 15 exam categories.');const key='exam_'+crypto.randomUUID().replaceAll('-','');labels[key]=name.slice(0,90);aliases[key]=[name.slice(0,90)];}
  const days=[...(f.elements.sunday.checked?[0]:[]),...(f.elements.saturday.checked?[6]:[])];
  const region_code=f.elements.region_code.value,include_official_holidays=f.elements.regional_holidays.checked;if(!['UNSET','TS','OTHER'].includes(region_code))throw Error('Select a valid school region.');
  const r=await c.db.from('noor_report_settings').upsert({institution_id:c.school,non_working_weekdays:days,region_code,include_official_holidays,updated_at:new Date().toISOString()},{onConflict:'institution_id'}).select('institution_id').single();if(r.error)throw r.error;
  const groupSave=await c.db.from('noor_group_report_settings').upsert({institution_id:c.school,academic_group_id:c.group.id,subject_names:names,exam_labels:labels,exam_aliases:aliases},{onConflict:'institution_id,academic_group_id'}).select('academic_group_id').single();if(groupSave.error)throw groupSave.error;
  const savedYear=prior?
   await c.db.from('academic_years').update({label:yearLabel,start_date:start,end_date:end,is_current:true}).eq('id',prior.id).eq('institution_id',c.school).select('id').single():
   await c.db.from('academic_years').insert({institution_id:c.school,label:yearLabel,start_date:start,end_date:end,is_current:true}).select('id').single();
  if(savedYear.error)throw savedYear.error;
  if(f.elements.logo.files.length){if(!window.NOOR_SCHOOL_BRANDING?.upload)throw Error('Logo upload is unavailable.');await window.NOOR_SCHOOL_BRANDING.upload(f.elements.logo.files[0]);}
  status.textContent='Settings saved. Reopen report to reload updated labels.';b.disabled=false;
 }catch(error){status.textContent='Not saved: '+error.message;b.disabled=false;}};
}
window.NOOR_ANNUAL_REPORTS=Object.freeze({open,openOwn,signatureSettings,approvalImage,load,monthRows,downloadAll,downloadSchool,stampSettings,reportHTML,openMarks:(student,group)=>open(student,group,'marks',true),principalSettings:async group=>{const c=await access(group);if(!c.principal)throw Error('Principal access required.');return editSettings(c);}});
})();