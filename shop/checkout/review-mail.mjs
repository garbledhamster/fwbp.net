// Resend retains idempotency keys for 24 hours. Stop an hour early.
const retryWindow=23*60*60;
export function createConfiguredReviewMail(env,{fetcher=globalThis.fetch}={}){
 const {RESEND_API_KEY:key,REVIEW_MAIL_FROM:from,REVIEW_MAIL_TEST_RECIPIENT:recipient}=env;
 if(typeof key!=='string'||!key||typeof from!=='string'||!from||typeof recipient!=='string'||!recipient) return null;
 const prepare=message=>{
  if(message.to!==recipient) throw Error('Recipient is not the configured stage test recipient');
  const subject=message.kind==='reply'?'A reply to your review':'An update to your review';
  return JSON.stringify({from,to:[recipient],subject,text:`There is an update to your Fishing with Bryan review.\n\nOpen your review: ${message.threadUrl}\n\nYou can change your reply email preference in your review.`});
 };
 const send=async(message,body,startedAt)=>{
  if(Math.floor(Date.now()/1000)>=startedAt+retryWindow) throw Error('Retry window expired');
  const response=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{'Authorization':`Bearer ${key}`,'Content-Type':'application/json','Idempotency-Key':message.idempotencyKey},body,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw Error('Email provider rejected request');
  const data=await response.json();if(typeof data?.id!=='string'||!data.id) throw Error('Email provider response invalid');
 };
 send.prepare=prepare;
 return send;
}
