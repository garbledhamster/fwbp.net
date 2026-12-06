(() => {
  const status=document.getElementById('payment-status');
  const ref=document.getElementById('payment-ref');
  const total=document.getElementById('payment-total');
  const back=document.getElementById('payment-return');
  const params=new URLSearchParams(location.search);
  const ownerPilot=document.body.hasAttribute('data-owner-pilot');
  const id=params.get('order') || '';
  const sweatshirt=params.get('offer')==='sweatshirt';
  if (sweatshirt) {back.href='owner-sweatshirt.html';back.textContent='Return to sweatshirt';}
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
  if (ownerPilot) Object.assign(labels,{
    awaiting_payment:'Waiting for Stripe to confirm your payment.',
    expired:'The checkout session expired. You can start again from your cart.',
    payment_failed:'The payment did not go through. Contact the shop before trying again.',
    paid_pending_draft:'Payment received. Preparing your order for print review.',
    draft:'Payment received. Your order is awaiting print approval.',
    fulfillment_exception:'Payment received. The shop needs to review your order.',
    review_refund:'The shop is reviewing the refund.',
    review_dispute:'The shop is reviewing the payment dispute.'
  });
  if (sweatshirt) labels.expired='This checkout expired. Contact the shop to reopen your sweatshirt order.';
  async function read(attempt) {
    try {
      const response=await fetch('/api/checkout/orders/'+id,{cache:'no-store'});
      if (!response.ok) throw new Error('Order status unavailable');
      const order=await response.json();
      total.textContent=new Intl.NumberFormat('en-US',{style:'currency',currency:order.currency}).format(order.totalCents/100)+(ownerPilot?' total':' test total');
      total.hidden=false;
      ref.textContent='Order '+id;
      ref.hidden=false;
      const paid=['paid_pending_draft','draft','fulfillment_exception','review_refund','review_dispute'].includes(order.status);
      if (paid) {
        try {
          const selectionKey=ownerPilot?'tackle-counter-owner-cart':'tackle-counter-sandbox-cart';
          const paidSelection=sessionStorage.getItem(selectionKey);
          if (ownerPilot && !sweatshirt && paidSelection && localStorage.getItem('fwbp-preview-cart-v1')===paidSelection) {
            localStorage.removeItem('fwbp-preview-cart-v1');
          }
          sessionStorage.removeItem(selectionKey);
        } catch {}
        back.href='index.html#merch';
        back.textContent='Back to Merch';
      }
      status.textContent=canceled && order.status==='awaiting_payment'?(sweatshirt?'You left Stripe before paying. Return to the sweatshirt and enter the same shipping address to resume.':ownerPilot?'You left Stripe before paying. Contact the shop if you need to reopen checkout.':'You left test checkout. Your cart is ready when you return.'):labels[order.status] || 'Check with the shop operator for the latest status.';
      if (!canceled && attempt<20 && ['awaiting_payment','paid_pending_draft'].includes(order.status)) setTimeout(()=>read(attempt+1),1600);
    } catch {
      status.textContent='Order status is unavailable. Try refreshing this page.';
    }
  }
  if (/^[a-f0-9]{32}$/.test(id)) read(1);
  else status.textContent='Open payment status from an existing order.';
})();
