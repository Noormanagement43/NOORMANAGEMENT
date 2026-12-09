/* Targeted practice from released, school-scoped weekly test results. */
(()=>{'use strict';

const app=()=>window.NOOR_AI_APP||{};
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const legacySkills={subtraction_borrowing:'Subtraction with borrowing',addition_carrying:'Addition with carrying'};
const evidenceLabels={practice:'Practice signal',missed:'Test missed',blank:'Blank answer',missing:'Question data unavailable',unreleased:'Result awaiting release'};

async function rpc(c,name,args={}){
 const current=()=>app().user?.id===c.userId&&app().schoolId===c.school.id;
 if(!current())throw Error('Your account changed. Reopen this page.');
 const {data,error}=await c.db.rpc(name,{p_institution:c.school.id,...args});
 if(!current())throw Error('Your account changed. Reopen this page.');
 if(error)throw Error(error.message);
 return data;
}

const tests=c=>rpc(c,'noor_catch_up_tests');

function template(title,stage){
 return '<fieldset><legend>'+title+'</legend>'+Array.from({length:3},(_,i)=>
  '<div class="nq-grid"><label>Question '+(i+1)+'<input required maxlength="300" name="'+stage+'_prompt_'+i+'"></label>'+
  '<label>Accepted answer<input required maxlength="300" name="'+stage+'_answer_'+i+'"></label></div>'
 ).join('')+'</fieldset>';
}

function comparison(data){
 const {students,question,target}=data;
 const submitted=students.filter(s=>s.followup!=null);
 const signals=students.filter(s=>s.status==='practice');
 const summary=data.assigned
  ? students.length+' assigned · '+submitted.length+' follow-up submitted · '+submitted.filter(s=>s.followup>=target).length+
    ' met mastery target ('+target+'/3) · '+(students.length-submitted.length)+' pending'
  : signals.length+' students with an incorrect or partially correct answer';
 const recorded=s=>question?.type==='short'?s.answer:(question?.options?.[Number(s.answer)]??s.answer);
 return '<p aria-live="polite">'+escape(summary)+'</p><h4>Why flagged?</h4>'+
  '<p><strong>Original question</strong> '+escape(question?.prompt||'Question data unavailable')+'</p>'+
  (data.skill?'<p><strong>Topic or skill</strong> '+escape(data.skill)+'</p>':'<p>Confirm the topic or skill before assigning practice.</p>')+
  (data.misconception?'<p><strong>Teacher-confirmed misconception</strong> '+escape(data.misconception)+'</p>':'')+
  (students.length?'<ul>'+students.map(s=>{
   const response=s.status==='practice'?' · Original answer: '+escape(recorded(s))+' ('+escape(s.marks)+'/'+escape(question?.marks??'—')+')':'';
   const progress=!data.assigned?'':' · '+(s.followup==null?(s.practice_done?'Practice complete · Follow-up pending':'Practice pending'):
    'Follow-up '+s.followup+'/3'+(s.followup>=target?' · Mastery met':''));
   return '<li><strong>'+escape(s.name)+'</strong> · '+escape(evidenceLabels[s.status])+response+progress+'</li>';
  }).join('')+'</ul>':'');
}

function teacher(c,quiz,host){
 host.innerHTML='<section class="nq-card"><h3>Smart Catch-Up · '+escape(quiz.subject_name)+'</h3>'+
  '<label>Original question or existing assignment<select data-question><option value="">Choose a question</option>'+
  (quiz.can_assign?(quiz.questions||[]).map((q,i)=>'<option value="'+i+'">'+(i+1)+'. '+escape(q?.prompt||'Question data unavailable')+'</option>').join(''):'')+
  quiz.legacy_batches.map(b=>'<option value="legacy:'+escape(b.id)+'">Existing assignment · '+escape(b.skill)+' · Q'+(b.question+1)+'</option>').join('')+
  '</select></label><button type="button" class="soft" data-refresh>Refresh results</button><p data-status role="status"></p><div data-results></div></section>';
 const question=host.querySelector('[data-question]'),refresh=host.querySelector('[data-refresh]');
 const output=host.querySelector('[data-results]'),status=host.querySelector('[data-status]');
 let version=0;
 const review=async()=>{
  const request=++version;
  output.replaceChildren();
  if(question.value===''){status.textContent='Choose the weekly-test question you want to review.';return;}
  status.textContent='Checking released answers…';
  const selection=question.value;
  const parameters={p_quiz:quiz.id,...(selection.startsWith('legacy:')?{p_legacy:selection.slice(7)}:{p_question:Number(selection)})};
  try{
   const data=await rpc(c,'noor_catch_up_review',parameters);
   data.skill=data.skill||quiz.questions?.[parameters.p_question]?.configured_skill;
   if(request!==version||!host.isConnected)return;
   status.textContent='';
   output.innerHTML=comparison(data);
   if(data.evidence?.length)output.insertAdjacentHTML('beforeend',comparison({...data,assigned:false,students:data.evidence}));
   const candidates=(data.assigned?data.evidence:data.students)?.filter(s=>s.status==='practice')||[];
   if(!candidates.length)return;
   output.insertAdjacentHTML('beforeend','<form><fieldset><legend>Students to assign</legend>'+candidates.map(s=>
    '<label><input type="checkbox" name="student" value="'+escape(s.id)+'"> '+escape(s.name)+'</label>').join('')+'</fieldset>'+
    (data.assigned?'<p>These students will receive the saved practice and follow-up.</p>':
    '<label>Confirm topic or skill<input name="skill" required maxlength="140" value="'+escape(data.skill)+'"></label>'+
    '<label>Misconception you confirmed (optional)<input name="misconception" maxlength="300"></label>'+
    '<label>Mastery target<select name="target" required><option value="">Set before assigning</option><option value="1">1 of 3 correct</option><option value="2">2 of 3 correct</option><option value="3">3 of 3 correct</option></select></label>'+
    template('Practice questions','practice')+template('New follow-up questions','followup'))+
    '<button type="submit">Assign practice and follow-up</button><p role="status"></p></form>');
   const form=output.querySelector('form');
   form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button'),note=form.querySelector('[role=status]');
    if(button.disabled)return;
    const fields=new FormData(form),students=fields.getAll('student');
    if(!students.length){note.textContent='Select at least one student.';return;}
    button.disabled=question.disabled=refresh.disabled=true;
    const questions=stage=>Array.from({length:3},(_,i)=>({
     prompt:fields.get(stage+'_prompt_'+i).trim(),answer:fields.get(stage+'_answer_'+i).trim()
    }));
    try{
     const settings=data.assigned?{}:{p_skill:fields.get('skill').trim(),
      p_misconception:fields.get('misconception').trim(),p_target:Number(fields.get('target')),
      p_practice:questions('practice'),p_followup:questions('followup')};
     await rpc(c,'noor_catch_up_review',{...parameters,...settings,p_students:students});
     await review();
    }catch(error){note.textContent=error.message;}
    finally{button.disabled=question.disabled=refresh.disabled=false;}
   };
  }catch(error){if(request===version)status.textContent=error.message;}
 };
 question.onchange=review;
 refresh.onclick=review;
 if(!quiz.can_assign&&quiz.legacy_batches.length===1)question.selectedIndex=1;
 return review();
}

async function student(c,host){
 const section=document.createElement('section');
 section.className='nq';
 host.append(section);
 try{
  const initial=await rpc(c,'noor_catch_up_student');
  if(!section.isConnected||!initial.length){section.remove();return;}
  function render(rows){
   section.innerHTML='<h2>Smart Catch-Up</h2>'+rows.map(row=>{
    const stage=row.practice_done?'followup':'practice';
    return '<article class="nq-card"><h3>'+escape(row.skill||legacySkills[row.concept])+'</h3><p>'+escape(row.title)+(row.subject?' · '+escape(row.subject):'')+
     ' · Mastery target '+escape(row.target)+'/3</p>'+
     (row.score!=null?'<p>Follow-up submitted · '+row.score+'/3 · '+(row.score>=row.target?'Mastery target met':'Keep practising')+'</p>':
      '<details><summary>'+ (row.practice_done?'Open follow-up check':'Open practice')+'</summary><form data-batch="'+escape(row.id)+'" data-stage="'+stage+'">'+
      row.questions.map((q,i)=>'<label>'+(i+1)+'. '+escape(q)+'<input '+(row.skill?'maxlength="300"':'inputmode="numeric" pattern="[0-9]{1,6}" maxlength="6"')+' required name="answer_'+i+'"></label>').join('')+
      '<button type="submit">Submit '+(row.practice_done?'follow-up':'practice')+'</button><p role="status"></p></form></details>')+'</article>';
   }).join('')+'<p data-catch-up-status role="status"></p>';
   section.querySelectorAll('form').forEach(form=>form.onsubmit=async event=>{
    event.preventDefault();
    const buttons=[...section.querySelectorAll('form button')];
    if(buttons.some(button=>button.disabled))return;
    buttons.forEach(button=>button.disabled=true);
    try{
     const fields=new FormData(form);
     const updated=await rpc(c,'noor_catch_up_student',{p_batch:form.dataset.batch,p_stage:form.dataset.stage,
      p_answers:Array.from({length:3},(_,i)=>fields.get('answer_'+i))});
     render(updated);
     const note=section.querySelector('[data-catch-up-status]');
     note.textContent=form.dataset.stage==='practice'?'Practice saved. Your follow-up is ready.':'Follow-up saved.';
    }catch(error){form.querySelector('[role=status]').textContent=error.message;}
    finally{buttons.forEach(button=>button.disabled=false);}
   });
  }
  render(initial);
 }catch(error){section.textContent='Smart Catch-Up unavailable: '+error.message;}
}

window.NOOR_SMART_CATCH_UP=Object.freeze({tests,teacher,student});
})();
