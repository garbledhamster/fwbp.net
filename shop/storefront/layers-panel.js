/* Resizable Layers popout. Other editor panels keep their existing behavior. */
(function () {
  function mount({ workspace, panel, scroller, dock, figures, dismiss }) {
    const grip = document.createElement('button');
    grip.type = 'button';
    grip.className = 'layers-height-toggle';
    grip.setAttribute('aria-controls', panel.id);
    panel.prepend(grip);

    let expanded = false;
    let drag = null;
    let suppressClick = false;
    let outside = null;
    const active = () => workspace.dataset.panel === 'layers' && !panel.hidden;

    function bounds() {
      const bottom = scroller.getBoundingClientRect().bottom;
      const top = Math.max(10, workspace.getBoundingClientRect().top);
      const tall = Math.max(120, Math.min(window.innerHeight - 20, bottom - top - 8));
      return { half: Math.min(tall, Math.max(120, Math.min(260, tall * .5))), tall };
    }
    function setHeight(height) {
      scroller.style.setProperty('--layers-panel-height', Math.round(height) + 'px');
    }
    function updateLabel() {
      workspace.toggleAttribute("data-layers-expanded",expanded);
      grip.textContent = expanded ? 'Reduce panel' : 'Expand panel';
      grip.setAttribute('aria-label', expanded ? 'Reduce Layers panel' : 'Expand Layers panel');
      grip.setAttribute('aria-expanded', String(expanded));
    }
    function resize() {
      if (!active()) return;
      const size = bounds();
      setHeight(expanded ? size.tall : size.half);
      updateLabel();
    }
    grip.addEventListener('click', () => {
      if (suppressClick) { suppressClick = false; return; }
      expanded = !expanded;
      resize();
    });
    grip.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      drag = { id: event.pointerId, y: event.clientY, height: scroller.getBoundingClientRect().height, moved: false };
      grip.setPointerCapture(event.pointerId);
    });
    grip.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      const delta = drag.y - event.clientY;
      if (Math.abs(delta) > 5) drag.moved = true;
      if (!drag.moved) return;
      const size = bounds();
      setHeight(Math.max(size.half, Math.min(size.tall, drag.height + delta)));
    });
    function finishDrag(event) {
      if (!drag || drag.id !== event.pointerId) return;
      if (drag.moved) {
        const size = bounds();
        const current = scroller.getBoundingClientRect().height;
        expanded = current > (size.half + size.tall) / 2;
        suppressClick = event.type === 'pointerup';
        if (suppressClick) setTimeout(() => { suppressClick = false; }, 0);
        resize();
      }
      drag = null;
    }
    grip.addEventListener('pointerup', finishDrag);
    grip.addEventListener('pointercancel', finishDrag);

    function safeTarget(target) {
      return panel.contains(target) || dock.contains(target) || figures.contains(target)
        || Boolean(target.closest('button, a, input, select, textarea, summary, dialog, [role="button"], [contenteditable="true"]'));
    }
    document.addEventListener('pointerdown', event => {
      outside = active() && event.button === 0 && !safeTarget(event.target)
        ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
    });
    document.addEventListener('pointerup', event => {
      if (outside && active() && outside.id === event.pointerId && !safeTarget(event.target)
          && Math.hypot(event.clientX - outside.x, event.clientY - outside.y) < 8) dismiss();
      outside = null;
    });
    let wasActive = active();
    new MutationObserver(() => {
      const isActive = active();
      if (isActive && !wasActive) { expanded = false; resize(); }
      wasActive = isActive;
    }).observe(workspace, { attributes: true, attributeFilter: ['data-panel'] });
    window.addEventListener('resize', resize);
    updateLabel();
    if (active()) resize();
  }
  window.TackleLayersPanel = { mount };
}());
