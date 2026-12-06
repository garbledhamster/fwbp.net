(() => {
  const cart=[{offerId:'owner-sweatshirt-charcoal-l-v1',quantity:1}];
  const status=document.getElementById('owner-status');
  const quoteButton=document.getElementById('owner-quote');
  const startButton=document.getElementById('owner-start');
  const form=document.getElementById('pilot-address');
  const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
  async function send(path,extra={}) {
    const response=await fetch('/api/checkout/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cart,...extra})});
    const data=await response.json();if (!response.ok) throw Error(data.error || 'Checkout unavailable');return data;
  }
  quoteButton.addEventListener('click',async()=>{
    quoteButton.disabled=true;status.textContent='Checking the price…';
    try {const q=await send('quote');for (const [id,value] of Object.entries({item:q.unitCents,shipping:q.shippingCents,tax:q.taxCents,total:q.amount})) document.getElementById('owner-'+id).textContent=money(value);document.getElementById('owner-details').hidden=false;status.textContent='';}
    catch(error){status.textContent=error.message;} finally {quoteButton.disabled=false;}
  });
  startButton.addEventListener('click',async()=>{
    if (!form.reportValidity()) return;
    startButton.disabled=true;status.textContent='Opening secure checkout…';
    try {const shipping=Object.fromEntries(new FormData(form));const result=await send('start',{shipping});location.assign(result.checkoutUrl);}
    catch(error){status.textContent=error.message;startButton.disabled=false;}
  });
})();
