(() => {
  const shippingForm=document.getElementById('pilot-address');
  const selectionKey=shippingForm?'tackle-counter-owner-cart':'tackle-counter-sandbox-cart';
  const pack=(_key,value)=>value instanceof Map ? {merchMap:[...value]} : value;
  const unpack=(_key,value)=>Array.isArray(value?.merchMap) ? new Map(value.merchMap) : value;
  const cartList=document.getElementById('cart');
  const reviewButton=document.getElementById('rehearsal-review');
  const startButton=document.getElementById('rehearsal-start');
  const details=document.getElementById('rehearsal-review-details');
  const notice=document.getElementById('rehearsal-notice');
  const field=name=>document.getElementById('rehearsal-'+name);
  const price = cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
  let approvedCart=null;
  const cartPayload=()=>JSON.stringify({cart:state.cart.map(({product,model,color,size,variantId,quantity,prints})=>
    ({product,model,color,size,variantId,quantity,prints}))});
  function resetReview() {
    approvedCart=null;
    details.hidden=true;
    notice.textContent='';
    reviewButton.disabled=state.cart.length===0;
  }
  async function send(action,body) {
    const response=await fetch('/api/checkout/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body});
    if (response.status===400) {
      const result=shippingForm ? await response.json() : null;
      const selection=state.cart[0];
      if (shippingForm && (state.cart.length !== 1 || selection?.product !== 'tee' || selection?.model !== 108 || selection?.color !== 'White' || selection?.size !== 'M' || selection?.variantId !== 4874)) throw new Error('This item is not available for checkout yet. Open it in the editor, then save and submit it for review.');
      throw new Error(result?.error || 'This design is not eligible for the rehearsal. Check the shirt, front placement and image size.');
    }
    if (response.status===409) {
      const result=await response.json();
      throw new Error(result.error || 'This design is unavailable. Review your artwork and try again.');
    }
    if (!response.ok) throw new Error(shippingForm?'Checkout is unavailable. Your selection is still in the cart.':'Test checkout is unavailable. Your selection is still in the cart.');
    return response.json();
  }
  if (new URLSearchParams(location.search).get('checkout')==='return') {
    const before=state;
    try {
      const saved=JSON.parse(sessionStorage.getItem(selectionKey),unpack);
      if (Array.isArray(saved?.cart) && Number.isSafeInteger(saved.nextCartId)) {
        state={...state,cart:saved.cart,nextCartId:saved.nextCartId};
        renderCart();
        sessionStorage.removeItem(selectionKey);
      }
    } catch {
      state=before;
      renderCart();
    }
  }
  new MutationObserver(resetReview).observe(cartList,{childList:true});
  resetReview();
  shippingForm?.addEventListener('submit',event=>{
    event.preventDefault();
    startButton.click();
  });
  reviewButton.addEventListener('click',async()=>{
    resetReview();
    reviewButton.disabled=true;
    try {
      const pending=cartPayload();
      const quote=await send('quote',pending);
      if (pending!==cartPayload()) return;
      approvedCart=pending;
      field('item').textContent=quote.name+' · '+quote.style+' · '+quote.color+' '+quote.size+' · '+quote.artwork;
      field('items').textContent=quote.quantity+' × '+price(quote.unitCents);
      field('shipping').textContent=price(quote.shippingCents);
      field('tax').textContent=price(quote.taxCents);
      field('total').textContent=price(quote.amount);
      details.hidden=false;
      if (quote.checkoutDeadline) notice.textContent='Christmas Bryan checkout closes '+
        new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Chicago'}).format(quote.checkoutDeadline)+' Central time.';
      (shippingForm?.elements.namedItem('name') || startButton).focus();
    } catch (error) { notice.textContent=error.message; }
    finally { reviewButton.disabled=!state.cart.length; }
  });
  startButton.addEventListener('click',async()=>{
    if (!approvedCart || approvedCart!==cartPayload()) { resetReview(); return; }
    if (shippingForm && !shippingForm.reportValidity()) return;
    startButton.disabled=true;
    try {
      sessionStorage.setItem(selectionKey,JSON.stringify({cart:state.cart,nextCartId:state.nextCartId},pack));
      const payload=shippingForm ? JSON.stringify({...JSON.parse(approvedCart),shipping:Object.fromEntries(new FormData(shippingForm))}) : approvedCart;
      const result=await send('start',payload);
      const destination=new URL(result.checkoutUrl);
      if (destination.origin!=='https://checkout.stripe.com') throw new Error('Checkout destination could not be verified.');
      location.assign(destination.href);
    } catch (error) {
      notice.textContent=error.message;
      startButton.disabled=false;
    }
  });
})();
