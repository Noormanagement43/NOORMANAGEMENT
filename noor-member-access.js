/* Current membership controls: Principal manages staff/students; homeroom teacher manages their students. */
(()=>{'use strict';
const A=()=>window.NOOR_AI_APP||{},E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const principal=()=>['owner','principal','manager'].includes(A().profile?.role);
const controlsWindow=()=>A().profile?.role==='principal';
const eligible=()=>window.NOOR_ACCOUNT_CONTEXT?.enabled()&&A().profile?.status==='active'&&(principal()||A().profile?.role==='teacher');
const identity=()=>[A().user?.id,A().schoolId].join('|');
async function rpc(name,args){const key=identity(),r=await A().db.rpc(name,args);if(key!==identity())throw Error('Account changed. Reopen this page.');if(r.error)throw r.error;return r.data;}
let building=false;
async function search(root){const note=root.querySelector('[data-member-status]'),list=root.querySelector('[data-members]'),query=root.querySelector('input[type=search]').value,version=String(Number(root.dataset.search||0)+1);root.dataset.search=version;note.textContent='Loading school members…';try{const people=await rpc('noor_manageable_members',{p_institution:A().schoolId,p_search:query});if(!root.isConnected||root.dataset.search!==version)return;list.innerHTML=people.length?people.map(p=>'<article class="nym-person"><div><strong>'+E(p.full_name)+'</strong><small>'+E(p.role)+' · '+E(p.class_label||'No class assigned')+'</small></div><span class="nym-chip">'+(p.status==='active'?'Active':'Paused')+'</span><button type="button" class="btn '+(p.status==='active'?'light':'')+'" data-member="'+E(p.membership_id)+'" data-name="'+E(p.full_name)+'" data-next="'+(p.status==='active'?'suspended':'active')+'">'+(p.status==='active'?'Pause access':'Reactivate')+'</button>'+(['student','university_student'].includes(p.role)?'<button type="button" class="btn light" data-records="'+E(p.membership_id)+'">Previous reports</button>':'')+'</article>').join(''):'<p>No matching members. Class teachers see only their own class students.</p>';note.textContent=people.length===40?'Showing 40 results. Search a name to narrow the list.':'';}catch(e){note.textContent=e.message;}}
async function loadWindow(root){const note=root.querySelector('[data-year-status]');try{const p=await rpc('noor_class_update_status',{p_institution:A().schoolId});if(!root.isConnected)return;root.querySelector('[name=start_year]').value=p.start_year;root.querySelector('[name=updates_open]').checked=p.is_open;note.textContent='Current session: '+p.start_year+'–'+(p.start_year+1)+' · Student updates '+(p.is_open?'ON':'OFF');root.querySelector('[data-year-save]').disabled=false;}catch(e){note.textContent=e.message;}}
async function mountBulk(root){
 const prior=root.querySelector('[data-bulk-group]');
 prior?.remove();
 const a=A(),key=identity();
 if(!controlsWindow()&&a.profile.role!=='teacher')return;
 const panel=document.createElement('section');
 panel.dataset.bulkGroup='';
 panel.innerHTML='<h2>Bulk Class &amp; Section Update</h2><p role="status">Checking class update access…</p>';
 root.append(panel);
 const note=panel.querySelector('p');
 try{
  const status=await rpc('noor_class_update_status',{p_institution:a.schoolId});
  if(!panel.isConnected)return;
  if(!status.is_open){note.textContent='Class and section updates are locked by the principal.';return;}
  const groups=(await window.NOOR_SCHOOL_STRUCTURE.fetchGroups(a.db,a.schoolId)).filter(g=>g.is_active);
  if(key!==identity()||!panel.isConnected)return;
  const classes=groups.filter(g=>g.group_type==='class');
  const options=rows=>rows.map(g=>'<option value="'+E(g.id)+'">'+E(g.group_type==='section'?(classes.find(c=>c.id===g.parent_group_id)?.name||'')+' / '+g.name:g.name)+'</option>').join('');
  let sources=groups.filter(g=>g.group_type==='class'||g.group_type==='section');
  if(!controlsWindow()){
   const assigned=await a.db.from('academic_groups').select('id').eq('institution_id',a.schoolId).eq('homeroom_teacher_membership_id',a.profile.membership_id).eq('is_active',true);
   if(assigned.error)throw assigned.error;
   if(key!==identity()||!panel.isConnected)return;
   const allowed=new Set((assigned.data||[]).map(g=>g.id));
   sources=sources.filter(g=>allowed.has(g.id));
  }
  if(!sources.length){panel.remove();return;}
  note.textContent='';
  const form=document.createElement('form');
  form.innerHTML='<label>Move students from<select name="source" required><option value="">Choose a group</option>'+options(sources)+'</select></label><label>New class<select name="class_id" required><option value="">Choose a class</option>'+options(classes)+'</select></label><label>New section<select name="section_id" disabled><option value="">Choose a section</option></select></label><button class="btn" type="submit">Update all students</button>';
  panel.insertBefore(form,note);
  const {source,class_id,section_id}=form.elements;
  class_id.onchange=()=>{
   const sections=groups.filter(g=>g.group_type==='section'&&g.parent_group_id===class_id.value);
   section_id.innerHTML='<option value="">'+(sections.length?'Choose a section':'No sections')+'</option>'+options(sections);
   section_id.disabled=!sections.length;
   section_id.required=sections.length>0;
  };
  form.onsubmit=async e=>{
   e.preventDefault();
   const button=form.querySelector('button');
   if(button.disabled||key!==identity())return;
   const from=source.selectedOptions[0].text,to=(section_id.value?section_id:class_id).selectedOptions[0].text;
   if(!confirm('Move all eligible students from '+from+' to '+to+'?'))return;
   button.disabled=true;
   note.textContent='Updating student class and section…';
   try{
    const count=await rpc('noor_move_student_group',{p_institution:a.schoolId,p_source:source.value,p_class:class_id.value,p_section:section_id.value||null});
    note.textContent=count?count+' student(s) updated.':'No students needed an update.';
    await search(root);
   }catch(error){note.textContent=error.message;}
   finally{button.disabled=false;}
  };
 }catch(error){note.textContent=error.message;}
}
function mount(){if(building||!eligible()||!A().db||!A().schoolId)return;const view=document.querySelector(principal()?'#view-feature-controls.active':'#view-teacher-classroom.active, #view-students.active');if(!view)return;const old=view.querySelector('#noorMemberControl');if(old?.dataset.account===identity())return;building=true;try{old?.remove();const root=document.createElement('section');root.id='noorMemberControl';root.className='panel nym-controls';root.dataset.account=identity();root.innerHTML=(controlsWindow()?'<section><div class="nym-head"><h2>Academic year · Class & section</h2><span class="nym-chip">Principal control</span></div><p>Open updates for the new session. Students select class and section once in Edit Profile. New signups save their placement during registration.</p><form data-year-form><label>Session starting June<input name="start_year" type="number" min="2000" max="2200" required></label><label class="nym-switch"><input name="updates_open" type="checkbox"> Allow student class / section updates</label><button class="btn" data-year-save disabled>Save session settings</button></form><p class="small-note">Starting the next session archives annual marks and attendance first. Old class access closes until each student saves their new placement. Switching OFF does not reset a saved selection.</p><p data-year-status role="status">Loading session settings…</p></section><hr>':'')+'<section><div class="nym-head"><h2>'+ (principal()?'Student & Staff Access':'My Class · Student Access')+'</h2><button type="button" class="btn light" data-refresh>Refresh</button></div><p>Pause access when a member leaves. Their school reports remain saved. Reactivate the same account when needed.</p><label>Find a member<input type="search" autocomplete="off" maxlength="100" placeholder="Search by name"></label><div data-members aria-live="polite"></div><p data-member-status role="status"></p></section>';view.append(root);let timer;root.querySelector('input[type=search]').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>search(root),300);};root.querySelector('[data-refresh]').onclick=()=>search(root);root.addEventListener('click',async e=>{const report=e.target.closest('[data-records]');if(report){window.NOOR_YEAR_RECORDS?.open(report.dataset.records);return;}const b=e.target.closest('[data-member]');if(!b||b.disabled)return;const paused=b.dataset.next==='suspended';if(!confirm((paused?'Pause access for ':'Reactivate ')+b.dataset.name+'? '+(paused?'School data access will stop, including existing sessions. Reports stay saved.':'')))return;b.disabled=true;const note=root.querySelector('[data-member-status]');note.textContent='Saving access…';try{await rpc('noor_set_member_status',{p_institution:A().schoolId,p_membership:b.dataset.member,p_status:b.dataset.next});await search(root);A().toast?.('Member access updated.','success');}catch(err){note.textContent=err.message;}finally{b.disabled=false;}});
if(controlsWindow()){loadWindow(root);root.querySelector('[data-year-form]').onsubmit=async e=>{e.preventDefault();const f=e.target,b=f.querySelector('button'),year=Number(f.elements.start_year.value),open=f.elements.updates_open.checked;if(!confirm('Save session '+year+'–'+(year+1)+' with student updates '+(open?'ON':'OFF')+'? A new session archives old reports before changing class access.'))return;b.disabled=true;const note=root.querySelector('[data-year-status]');note.textContent='Saving session and protecting previous records…';try{await rpc('noor_set_class_update_window',{p_institution:A().schoolId,p_start_year:year,p_open:open});await loadWindow(root);await mountBulk(root);A().toast?.('Academic session settings saved.','success');}catch(err){note.textContent=err.message;}finally{b.disabled=false;}};}search(root);
}finally{building=false;}}
const css=document.createElement('style');css.textContent='.nym-controls{margin:18px 0;background:var(--paper,var(--bg-card,#fff));color:var(--ink,var(--text,#3b2835))}.nym-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.nym-controls h2{font-size:19px;margin:8px 0}.nym-controls p{font-size:13px;line-height:1.6}.nym-controls label{display:grid;gap:7px;font-size:13px;margin:12px 0}.nym-controls select,.nym-controls input[type=number],.nym-controls input[type=search]{width:100%;min-height:46px;border:1px solid var(--line,#ddcbd4);border-radius:12px;padding:11px;background:var(--paper,var(--bg-card,#fff));color:inherit;font:inherit}.nym-controls input[type=number]{max-width:200px}.nym-controls .nym-switch{display:flex;align-items:center;gap:12px}.nym-switch input{width:22px;height:22px;accent-color:var(--berry,#712e4a)}.nym-person{display:flex;align-items:center;gap:12px;border-top:1px solid var(--line,#ecdee5);padding:12px 0}.nym-person>div{flex:1;min-width:0;overflow-wrap:anywhere}.nym-person small{display:block;margin-top:4px;opacity:.8}.nym-chip{padding:5px 10px;border-radius:20px;background:var(--rose-soft,#f6eaf0);font-size:12px}.nym-person button{min-height:44px}.nym-controls form{display:flex;align-items:end;gap:15px;flex-wrap:wrap}.nym-controls form>button{margin-bottom:12px}@media(max-width:560px){.nym-person{flex-wrap:wrap}.nym-person>div{min-width:65%}.nym-person button{width:100%}.nym-controls form{display:block}.nym-controls form>button{width:100%}}';document.head.append(css);
new MutationObserver(mount).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});mount();
// Server policies deny data immediately after suspension. Hide existing screens on the next focus/check.
let checking=false,locked=false;async function checkAccess(){const a=A();if(locked||checking||!a.db||!a.user||!a.schoolId||!['student','teacher'].includes(a.profile?.role)||document.getElementById('workspace')?.classList.contains('hidden'))return;checking=true;const key=identity();try{const r=await a.db.from('institution_memberships').select('status').eq('institution_id',a.schoolId).eq('user_id',a.user.id).maybeSingle();if(r.error||key!==identity())return;if(r.data?.status==='active')return;locked=true;document.getElementById('workspace')?.classList.add('hidden');await a.db.auth.signOut();location.reload();}finally{checking=false;}}setInterval(()=>checkAccess().catch(()=>{}),10000);addEventListener('focus',()=>checkAccess().catch(()=>{}));document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkAccess().catch(()=>{});});
})();
