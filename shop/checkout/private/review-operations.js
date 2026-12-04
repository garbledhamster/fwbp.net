'use strict';

let key='';
const status=document.querySelector('#status');
const work=document.querySelector('#work');
const queue=document.querySelector('#queue');
const notifications=document.querySelector('#notifications');

function node(tag, content){
 const element=document.createElement(tag);
 element.textContent=content;
 return element;
}

function labelControl(label, control, id){
 const wrapper=document.createElement('div');
 wrapper.className='review-field';
 const caption=node('label',label);
 caption.htmlFor=control.id=id;
 wrapper.append(caption,control);
 return wrapper;
}

async function api(path, method='GET', data){
 const response=await fetch('/private/reviews'+path,{
  method,
  headers:{authorization:'Bearer '+key,...(data?{'content-type':'application/json'}:{})},
  ...(data?{body:JSON.stringify(data)}:{})
 });
 const result=await response.json();
 if(!response.ok) throw Error(result.error||'Request failed');
 return result;
}

function moderation(reviewId, targetId, body, currentState){
 const entryId=targetId||reviewId;
 const article=node('article','');
 article.append(node('p',body));
 const form=document.createElement('form');
 const reason=document.createElement('input');
 reason.required=true;
 reason.maxLength=500;
 const select=document.createElement('select');
 select.required=true;
 const states=['approved','held','hidden'];
 if(!states.includes(currentState)){
  const pending=node('option','Pending · choose a decision');
  pending.value='';
  pending.disabled=true;
  select.append(pending);
 }
 for(const state of states){
  const option=node('option',state);
  option.value=state;
  option.defaultSelected=state===currentState;
  select.append(option);
 }
 select.value=states.includes(currentState)?currentState:'';
 const save=node('button','Save moderation');
 save.id='save-'+entryId;
 form.append(labelControl('Moderation reason',reason,'reason-'+entryId),labelControl('Moderation state',select,'state-'+entryId),save);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  try{
   await api('/'+reviewId+'/moderate','POST',{state:select.value,reason:reason.value,...(targetId?{replyId:targetId}:{})});
   await refresh(form);
   status.textContent='Moderation saved.';
  }catch(error){status.textContent=error.message;}
 });
 article.append(form);
 return article;
}

async function refresh(completedForm){
 const data=await api('/queue');
 const active=document.activeElement;
 const focusedRegion=[queue,notifications].find(region=>region.contains(active));
 const drafts=new Map();
 for(const field of queue.querySelectorAll('.review-field :is(input,textarea,select)')){
  const defaultValue=field.tagName==='SELECT'
   ? (Array.from(field.options).find(option=>option.defaultSelected)?.value??'')
   : field.defaultValue;
  if(field.form!==completedForm && field.value!==defaultValue) drafts.set(field.id,field.value);
 }
 queue.replaceChildren();
 notifications.replaceChildren();
 for(const review of data.reviews){
  const card=moderation(review.id,null,`${review.rating} / 5 · ${review.display_name} · ${review.state}\n${review.body}`,review.state);
  for(const reply of data.replies.filter(item=>item.review_id===review.id)){
   card.append(moderation(review.id,reply.id,`${reply.author} · ${reply.state}\n${reply.body}`,reply.state));
  }
  if(review.state==='approved'){
   const form=document.createElement('form');
   const input=document.createElement('textarea');
   const button=node('button','Reply');
   button.id='reply-'+review.id;
   input.required=true;
   input.maxLength=5000;
   form.append(labelControl('Shop reply',input,'body-'+review.id),button);
   form.addEventListener('submit',async event=>{
    event.preventDefault();
    try{
     await api('/'+review.id+'/reply','POST',{body:input.value});
     await refresh(form);
     status.textContent='Reply saved.';
    }catch(error){status.textContent=error.message;}
   });
   card.append(form);
  }
  const auditButton=node('button','Show audit');
  auditButton.type='button';
  auditButton.id='show-audit-'+review.id;
  const auditView=document.createElement('div');
  auditView.setAttribute('role','status');
  auditButton.addEventListener('click',async()=>{
   try{
    const result=await api('/audit?review='+encodeURIComponent(review.id));
    auditView.replaceChildren(...result.audit.map(event=>node('p',`${new Date(event.at*1000).toLocaleString()} · ${event.action} · ${event.reason}`)));
    if(!result.audit.length) auditView.append(node('p','No audit entries.'));
   }catch(error){status.textContent=error.message;}
  });
  card.append(auditButton,auditView);
  queue.append(card);
 }
 if(!data.reviews.length) queue.append(node('p','No reviews yet.'));
 for(const notice of data.notifications){
  const card=node('article',`${notice.state} · ${notice.attempts} attempts`);
  if(['pending','failed','sending'].includes(notice.state)){
   const button=node('button','Retry');
   button.id='retry-'+notice.id;
   button.addEventListener('click',async()=>{
    try{
     await api('/notifications/'+notice.id+'/retry','POST',{});
     await refresh();
     status.textContent='Notification sent.';
    }catch(error){status.textContent=error.message;}
   });
   card.append(button);
  }
  notifications.append(card);
 }
 if(!data.notifications.length) notifications.append(node('p','No pending notifications.'));
 for(const [fieldId,value] of drafts){
  const field=document.getElementById(fieldId);
  if(field) field.value=value;
 }
 if(focusedRegion){
  const destination=document.getElementById(active.id)||focusedRegion.previousElementSibling;
  destination.focus();
 }
}

document.querySelector('#login').addEventListener('submit',async event=>{
 event.preventDefault();
 const login=event.currentTarget;
 key=login.elements.key.value;
 try{
  await refresh();
  work.hidden=false;
  login.reset();
  document.querySelector('#delivery-heading').focus();
  status.textContent='Queue open.';
 }catch(error){key='';work.hidden=true;status.textContent=error.message;}
});

document.querySelector('#delivery').addEventListener('submit',async event=>{
 event.preventDefault();
 try{
  await api('/delivery','POST',Object.fromEntries(new FormData(event.currentTarget)));
  status.textContent='Delivery saved.';
 }catch(error){status.textContent=error.message;}
});

document.querySelector('#issue').addEventListener('submit',async event=>{
 event.preventDefault();
 try{
  const data=Object.fromEntries(new FormData(event.currentTarget));
  data.lineKey='0';
  const result=await api('/capabilities','POST',data);
  const link=new URL('reviews.html?product='+encodeURIComponent(data.product),location.href);
  link.hash='token='+result.token;
  const output=document.querySelector('#link');
  const anchor=node('a','Open review');
  anchor.href=link.href;
  const copy=node('button','Copy review link');
  copy.type='button';
  copy.addEventListener('click',async()=>{
   try{
    await navigator.clipboard.writeText(link.href);
    status.textContent='Review link copied.';
   }catch{status.textContent='Copy failed. Open the link and copy its address.';}
  });
  output.replaceChildren(node('span','Review link (share only with the verified buyer): '),anchor,' ',copy);
  status.textContent='Link created.';
 }catch(error){status.textContent=error.message;}
});
