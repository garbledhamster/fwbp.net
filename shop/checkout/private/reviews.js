'use strict';
const params=new URLSearchParams(location.search), product=params.get('product');
const linkParams=()=>new URLSearchParams(location.hash.slice(1));
const initialLink=linkParams();
let token=initialLink.get('token');
if(token) history.replaceState(null,'',location.pathname+location.search);
const message=document.querySelector('#message'),list=document.querySelector('#reviews'),buyer=document.querySelector('#buyer'),form=document.querySelector('#review-form'),reply=document.querySelector('#reply-form'),emails=document.querySelector('#emails');
let current=null;
const element=(tag,content)=>{const node=document.createElement(tag);node.textContent=content;return node;};
async function api(path,options={}){const res=await fetch(path,{...options,headers:{...(options.body?{'content-type':'application/json'}:{}),...(token?{'x-review-capability':token}:{}),...options.headers}});const data=await res.json();if(!res.ok)throw Error(data.error||'Could not load reviews');return data;}
function draw(review, own=false){
 const card=element('article','');
 if(!own) card.id='review-'+review.id;
 card.append(element('h3',`${review.rating} / 5 · ${review.displayName}`));
 if(!own) card.append(element('p','Verified purchase'));
 card.append(element('p',review.body));
 for(const item of review.replies||[]){
  const line=element('p',`${item.author==='staff'?'Shop':'Buyer'}: ${item.body}`);
  line.className='reply';
  card.append(line);
 }
 return card;
}
async function load(requestedReview){
 const activeToken=token;
 const thread=document.querySelector('#own-thread');
 buyer.hidden=true;
 current=null;
 form.reset();
 reply.reset();
 reply.hidden=true;
 thread.replaceChildren();
 try{
  if(product){
   const data=await api('/api/reviews?product='+encodeURIComponent(product));
   if(token!==activeToken) return;
   list.replaceChildren(...data.reviews.map(review=>draw(review)));
   message.textContent=data.reviews.length?'':'No reviews yet.';
  }else{
   message.textContent='Open a product to see its reviews.';
  }
 }catch(e){
  if(token!==activeToken) return;
  message.textContent=e.message;
 }
 if(!activeToken) return;
 try{
  const data=await api('/api/reviews/mine');
  if(token!==activeToken) return;
  current=data.review;
  emails.checked=data.emailEnabled;
  document.querySelector('#delivery').textContent=data.deliveryConfirmed?'Your purchase is verified.':'Delivery needs review before you can post.';
  form.querySelector('button').disabled=!data.deliveryConfirmed;
  if(current){
   form.elements.displayName.value=current.displayName;
   form.elements.rating.value=current.rating;
   form.elements.body.value=current.body;
   reply.hidden=!data.deliveryConfirmed;
   thread.append(draw(current,true));
  }
  buyer.hidden=false;
  if(current?.id===requestedReview) document.querySelector('#buyer-heading').focus();
 }catch(e){
  if(token===activeToken) message.textContent=e.message;
 }
}
form.addEventListener('submit',async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(form));data.rating=Number(data.rating);try{const result=await api(current?'/api/reviews/'+current.id:'/api/reviews',{method:current?'PATCH':'POST',body:JSON.stringify(data)});message.textContent='Saved for review.';if(!current)current={id:result.id};reply.hidden=false;}catch(err){message.textContent=err.message;}});
reply.addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/reviews/'+current.id+'/reply',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(reply)))});reply.reset();message.textContent='Follow-up saved for review.';}catch(err){message.textContent=err.message;}});
emails.addEventListener('change',async()=>{try{await api('/api/reviews/preferences',{method:'POST',body:JSON.stringify({emailEnabled:emails.checked})});message.textContent='Email preference saved.';}catch(err){emails.checked=!emails.checked;message.textContent=err.message;}});
window.addEventListener('hashchange',()=>{
 const link=linkParams();
 const next=link.get('token');
 if(!next) return;
 token=next;
 history.replaceState(null,'',location.pathname+location.search);
 load(link.get('review'));
});
load(initialLink.get('review'));
