(() => {
  const status=document.getElementById('payment-status');
  const ref=document.getElementById('payment-ref');
  const total=document.getElementById('payment-total');
  const back=document.getElementById('payment-return');
  const params=new URLSearchParams(location.search);
  const id=params.get('order') || '';
  const canceled=params.get('return')==='cancel';
  const labels={
    awaiting_payment:'Awaiting a signed Stripe Sandbox payment update.',
    expired:'The test session expired. You can start again from your cart.',
    review_seasonal_cutoff:'Payment arrived after the Christmas cutoff. The shop is reconciling your refund.',
    payment_failed:'The test payment did not finish. You can start again from your cart.',
    paid_pending_draft:'Test payment verified. Preparing the Printful draft.',
    draft:'Test payment verified. The Printful draft is unconfirmed.',
    fulfillment_exception:'Test payment verified. The shop operator needs to review fulfillment.',
    review_refund:'The shop operator is reviewing the test refund.',
    review_dispute:'The shop operator is reviewing the test dispute.'
  };
  async function read(attempt) {
    try {
      const response=await fetch('/api/checkout/orders/'+id,{cache:'no-store'});
      if (!response.ok) throw new Error('Order status unavailable');
      const order=await response.json();
      total.textContent=new Intl.NumberFormat('en-US',{style:'currency',currency:order.currency}).format(order.totalCents/100)+' test total';
      total.hidden=false;
      ref.textContent='Order '+id;
      ref.hidden=false;
      const paid=['paid_pending_draft','draft','fulfillment_exception','review_refund','review_dispute'].includes(order.status);
      if (paid) {
        try {sessionStorage.removeItem('tackle-counter-sandbox-cart');} catch {}
        back.href='index.html#merch';
        back.textContent='Back to Merch';
      }
      status.textContent=canceled && order.status==='awaiting_payment'?'You left test checkout. Your cart is ready when you return.':labels[order.status] || 'Check with the shop operator for the latest status.';
      if (!canceled && attempt<20 && ['awaiting_payment','paid_pending_draft'].includes(order.status)) setTimeout(()=>read(attempt+1),1600);
    } catch {
      status.textContent='The test order status is unavailable. Try refreshing this page.';
    }
  }
  if (/^[a-f0-9]{32}$/.test(id)) read(1);
  else status.textContent='Open payment status from an existing test order.';
})();
