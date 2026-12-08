/* Class 3 Maths practice stays on the school's existing assessment path. */
(()=>{'use strict';

const app=()=>window.NOOR_AI_APP||{};
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const classThree=/^(?:(?:class|grade)\s*)?0?3$/i;
const concepts={
 subtraction_borrowing:{
  label:'Subtraction with borrowing',
  practice:[['42 − 17','25'],['63 − 28','35'],['81 − 46','35']],
  followup:[['54 − 29','25'],['72 − 38','34'],['95 − 57','38']]
 },
 addition_carrying:{
  label:'Addition with carrying',
  practice:[['27 + 15','42'],['36 + 28','64'],['48 + 19','67']],
  followup:[['34 + 28','62'],['46 + 37','83'],['57 + 29','86']]
 }
};
const eligible=(quiz,group,groups)=>quiz.assessment_kind==='weekly'&&
 /^(math|maths|mathematics)$/i.test(quiz.subject_name.trim())&&
 classThree.test(group?.class_name?.trim()||'')&&
 (group.section_id||!groups.some(g=>g.parent_group_id===group.group_id));
async function rpc(c,name,args={}){
 const current=()=>app().user?.id===c.userId&&app().schoolId===c.school.id;
 if(!current())throw Error('Your account changed. Reopen this page.');
 const {data,error}=await c.db.rpc(name,{p_institution:c.school.id,...args});
 if(!current())throw Error('Your account changed. Reopen this page.');
 if(error)throw Error(error.message);
 return data;
}

function template(title,stage,questions){
 return '<fieldset><legend>'+title+'</legend>'+questions.map(([prompt,answer],i)=>
  '<div class="nq-grid"><label>Question '+(i+1)+'<input required maxlength="300" name="'+stage+'_prompt_'+i+'" value="'+escape(prompt)+'"></label>'+
  '<label>Answer<input required inputmode="numeric" pattern="[0-9]{1,6}" maxlength="6" name="'+stage+'_answer_'+i+'" value="'+escape(answer)+'"></label></div>'
 ).join('')+'</fieldset>';
}

function comparison(data){
 const {students,question,target}=data;
 const submitted=students.filter(s=>s.followup!==null&&s.followup!==undefined);
 const summary=data.assigned
  ? students.length+' assigned · '+submitted.length+' follow-up submitted · '+submitted.filter(s=>s.followup>=target).length+
    ' met mastery target ('+target+'/3) · '+(students.length-submitted.length)+' pending'
  : students.length+' students with an incorrect or partially correct answer';
 const recorded=s=>question?.type==='short'?s.answer:(question?.options?.[Number(s.answer)]??s.answer);
 return '<p aria-live="polite">'+escape(summary)+'</p>'+(question?'<p><strong>Original question</strong> '+escape(question.prompt)+'</p>':'')+
  (students.length?'<ul>'+students.map(s=>'<li><strong>'+escape(s.name)+'</strong> · Original answer: '+escape(recorded(s))+
   ' ('+escape(s.marks)+'/'+escape(question?.marks)+')'+(data.assigned?' · Follow-up: '+
    (s.followup==null?(s.practice_done?'Pending follow-up':'Pending practice'):s.followup+'/3'+(s.followup>=target?' · Mastery met':'')):'')+'</li>').join('')+'</ul>':'');
}

function teacher(c,quiz,host){
 host.innerHTML='<section class="nq-card"><h3>Smart Catch-Up · Class 3 Maths</h3>'+
  '<label>Concept<select data-concept>'+Object.entries(concepts).map(([id,x])=>'<option value="'+id+'">'+x.label+'</option>').join('')+'</select></label>'+
  '<label data-source>Original test question<select data-question><option value="">Choose a question on this concept</option>'+
  quiz.questions.map((q,i)=>'<option value="'+i+'">'+(i+1)+'. '+escape(q.prompt)+'</option>').join('')+'</select></label>'+
  '<button type="button" class="soft" data-refresh>Refresh results</button><p data-status role="status"></p><div data-results></div></section>';
 const concept=host.querySelector('[data-concept]'),question=host.querySelector('[data-question]');
 const output=host.querySelector('[data-results]'),status=host.querySelector('[data-status]');
 let version=0;
 const review=async()=>{
  const request=++version,id=concept.value;
  output.replaceChildren();
  host.querySelector('[data-source]').hidden=false;
  status.textContent='Checking submitted answers…';
  try{
   const parameters={p_quiz:quiz.id,p_concept:id,p_question:question.value===''?null:Number(question.value)};
   const data=await rpc(c,'noor_catch_up_teacher',parameters);
   if(request!==version||!host.isConnected)return;
   host.querySelector('[data-source]').hidden=data.assigned;
   status.textContent=data.assigned||data.question?'':'Choose the weekly-test question that assessed this concept.';
   if(!data.question)return;
   output.innerHTML=comparison(data);
   if(data.assigned||!data.students.length)return;
   const defaults=concepts[id];
   output.insertAdjacentHTML('beforeend','<form><label>Mastery target<select name="target" required><option value="">Set before assigning</option><option value="1">1 of 3 correct</option><option value="2">2 of 3 correct</option><option value="3">3 of 3 correct</option></select></label>'+
    template('Review practice questions','practice',defaults.practice)+template('Review new follow-up questions','followup',defaults.followup)+
    '<button type="submit">Assign practice and follow-up</button><p role="status"></p></form>');
   const form=output.querySelector('form');
   form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button'),note=form.querySelector('[role=status]');
    if(button.disabled)return;
    button.disabled=true;
    concept.disabled=question.disabled=host.querySelector('[data-refresh]').disabled=true;
    const fields=new FormData(form);
    const questions=stage=>Array.from({length:3},(_,i)=>({
     prompt:fields.get(stage+'_prompt_'+i).trim(),answer:fields.get(stage+'_answer_'+i)
    }));
    try{
     await rpc(c,'noor_catch_up_teacher',{...parameters,p_target:Number(fields.get('target')),
      p_practice:questions('practice'),p_followup:questions('followup')});
     await review();
    }catch(error){note.textContent=error.message;}
    finally{button.disabled=false;concept.disabled=question.disabled=host.querySelector('[data-refresh]').disabled=false;}
   };
  }catch(error){if(request===version)status.textContent=error.message;}
 };
 concept.onchange=()=>{question.value='';review();};
 question.onchange=review;
 host.querySelector('[data-refresh]').onclick=review;
 return review();
}

async function student(c,host){
 const section=document.createElement('section');
 section.className='nq';
 host.append(section);
 try{
  const initial=await rpc(c,'noor_catch_up_student');
  if(!initial.length){section.remove();return;}
  function render(rows){
   section.innerHTML='<h2>Smart Catch-Up</h2>'+rows.map(row=>{
    const stage=row.practice_done?'followup':'practice';
    return '<article class="nq-card"><h3>'+escape(concepts[row.concept]?.label)+'</h3><p>'+escape(row.title)+
     ' · Mastery target '+escape(row.target)+'/3</p>'+
     (row.score!=null?'<p>Follow-up submitted · '+row.score+'/3 · '+(row.score>=row.target?'Mastery target met':'Keep practising')+'</p>':
      '<details><summary>'+ (row.practice_done?'Open follow-up check':'Open practice')+'</summary><form data-batch="'+escape(row.id)+'" data-stage="'+stage+'">'+
      row.questions.map((q,i)=>'<label>'+(i+1)+'. '+escape(q)+'<input inputmode="numeric" pattern="[0-9]{1,6}" maxlength="6" required name="answer_'+i+'"></label>').join('')+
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

window.NOOR_SMART_CATCH_UP=Object.freeze({eligible,teacher,student});
})();
