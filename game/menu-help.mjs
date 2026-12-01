// Native buttons retain activation. Touch hold reads the description instead.
export function addMenuHelp(dialog, selector, description) {
  const tip = document.createElement('span');
  tip.className = 'fishing-art-help';
  tip.hidden = true;
  tip.setAttribute('aria-hidden', 'true');
  dialog.append(tip);
  let source;
  let press;
  let holdTimer;
  let dismissTimer;
  let suppressClick;
  const hide = () => { tip.hidden = true; source = undefined; };
  const stopHold = () => {
    clearTimeout(holdTimer);
    press?.button.removeAttribute('data-plate-held');
    press = undefined;
  };
  function show(button, touch = false) {
    if (!button?.isConnected) return;
    const text = description(button);
    if (!text) return;
    clearTimeout(dismissTimer);
    source = button;
    tip.textContent = text;
    tip.toggleAttribute('data-touch', touch);
    tip.hidden = false;
    const box = button.getBoundingClientRect();
    const maxX = document.documentElement.clientWidth - tip.offsetWidth - 8;
    const maxY = document.documentElement.clientHeight - tip.offsetHeight - 8;
    const top = box.top > tip.offsetHeight + 12 ? box.top - tip.offsetHeight - 5 : box.bottom + 5;
    tip.style.left = `${Math.max(8, Math.min(maxX, box.left + (box.width - tip.offsetWidth) / 2))}px`;
    tip.style.top = `${Math.max(8, Math.min(maxY, top))}px`;
  }
  // Opening a menu can move a card under a stationary pointer. Show help when
  // the player moves onto the card, keeping the opening view to its captions.
  dialog.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
    const button = event.target.closest(selector);
    if (button && button !== source) show(button);
  });
  dialog.addEventListener('pointerout', event => {
    if (event.pointerType !== 'mouse' || !source?.contains(event.target) ||
        source.contains(event.relatedTarget) || tip.contains(event.relatedTarget)) return;
    dismissTimer = setTimeout(hide, 180);
  });
  tip.addEventListener('pointerenter', () => clearTimeout(dismissTimer));
  tip.addEventListener('pointerleave', hide);
  dialog.addEventListener('focusin', event => {
    if (event.target.matches(':focus-visible')) show(event.target.closest(selector));
  });
  dialog.addEventListener('focusout', event => { if (event.target === source) hide(); });
  dialog.addEventListener('pointerdown', event => {
    hide();
    suppressClick = undefined;
    const button = event.target.closest(selector);
    if (!button || event.pointerType !== 'touch' || !event.isPrimary) return;
    press = { button, x: event.clientX, y: event.clientY };
    button.setAttribute('data-plate-held', '');
    holdTimer = setTimeout(() => {
      suppressClick = button;
      show(button, true);
    }, 470);
  });
  dialog.addEventListener('pointermove', event => {
    if (press && Math.hypot(press.x - event.clientX, press.y - event.clientY) > 12) stopHold();
  });
  dialog.addEventListener('pointerup', stopHold);
  dialog.addEventListener('pointercancel', stopHold);
  dialog.addEventListener('contextmenu', event => {
    if (press || event.target.closest(selector)) event.preventDefault();
  });
  dialog.addEventListener('click', event => {
    if (event.detail && suppressClick?.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClick = undefined;
    } else hide();
  }, { capture: true });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !tip.hidden) { event.preventDefault(); event.stopPropagation(); hide(); }
  });
  dialog.addEventListener('scroll', hide, { capture: true, passive: true });
  dialog.addEventListener('close', () => { hide(); stopHold(); });
}
