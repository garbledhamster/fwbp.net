// Optional information stays over its owner. A native dialog keeps the view
// underneath inert and leaves its layout and scroll position alone.
export function bindInfoCard(button, card, chart) {
  button.setAttribute('aria-controls', card.id);
  button.setAttribute('aria-haspopup', 'dialog');
  card.classList.add('info-card');
  const header = document.createElement('div');
  header.className = 'info-card-heading';
  header.innerHTML = '<h3></h3><button type="button" data-info-close autofocus>×</button>';
  const title = card.getAttribute('aria-label');
  header.firstElementChild.textContent = title;
  const close = header.lastElementChild;
  close.setAttribute('aria-label', 'Close ' + title);
  card.prepend(header);

  function place() {
    if (!chart || !card.open) return;
    const bounds = chart.getBoundingClientRect();
    const selected = chart.querySelector('[aria-pressed="true"]')?.getBoundingClientRect();
    const right = !selected || selected.left + selected.width / 2 < bounds.left + bounds.width / 2;
    // Let the card straddle the far edge, keeping the lake visible on wide screens.
    const x = right ? bounds.right - 32 : bounds.left + 32 - card.offsetWidth;
    const left = Math.max(8, Math.min(x, innerWidth - card.offsetWidth - 8));
    const stacked = selected && left < selected.right + 6 && left + card.offsetWidth > selected.left - 6;
    // Leave a gap by the selected hole. Long notes scroll inside the card.
    const above = selected?.top ?? 0;
    const below = innerHeight - (selected?.bottom ?? innerHeight);
    card.style.maxHeight = stacked ? Math.min(innerHeight - 16, Math.max(150, Math.max(above, below) - 18)) + 'px' : '';
    let y = bounds.top + (bounds.height - card.offsetHeight) / 2;
    if (stacked) {
      y = above >= below ? selected.top - card.offsetHeight - 10 : selected.bottom + 10;
    }
    card.style.left = left + 'px';
    card.style.top = Math.max(8, Math.min(y, innerHeight - card.offsetHeight - 8)) + 'px';
  }
  const observer = chart && new ResizeObserver(place);
  button.addEventListener('click', () => {
    card.showModal();
    card.scrollTop = 0;
    if (chart) {
      observer.observe(card);
      observer.observe(chart);
      window.addEventListener('resize', place);
      place();
    }
  });
  function dismiss() {
    card.close();
    button.focus({ preventScroll: true });
  }
  close.onclick = dismiss;
  card.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss();
  });
  card.addEventListener('close', () => {
    if (card.open) return;
    observer?.disconnect();
    window.removeEventListener('resize', place);
  });
  // Only dismiss an actual backdrop click, never clicks on padding or a scrollbar.
  card.addEventListener('click', event => {
    if (event.target !== card) return;
    const { left, top, right, bottom } = card.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dismiss();
  });
}
