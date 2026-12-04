// Lucide icons from Iconbuddy (https://iconbuddy.com/lucide). See assets/lucide-LICENSE.txt.
(() => {
  const shapes = {
    'arrow-left': '<path d="m12 19l-7-7l7-7m7 7H5"/>',
    'arrow-right': '<path d="M5 12h14m-7-7l7 7l-7 7"/>',
    'arrow-up': '<path d="m5 12l7-7l7 7m-7 7V5"/>',
    'arrow-down': '<path d="M12 5v14m7-7l-7 7l-7-7"/>',
    'chevron-right': '<path d="m9 18l6-6l-6-6"/>',
    'chevron-down': '<path d="m6 9l6 6l6-6"/>',
    'check': '<path d="M20 6L9 17l-5-5"/>',
    'x': '<path d="M18 6L6 18M6 6l12 12"/>',
    'redo-2': '<g><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></g>',
    'info': '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4m0-4h.01"/>',
    'pencil': '<path d="m16 3 5 5M4 20l4-1 13-13a2.8 2.8 0 0 0-4-4L4 15z"/>',
    'shopping-cart': '<g><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></g>',
    'coffee': '<path d="M17 8h1a4 4 0 1 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Zm3-6v2m4-2v2m4-2v2"/>',
    'cup-soda': '<g><path d="m6 8l1.75 12.28a2 2 0 0 0 2 1.72h4.54a2 2 0 0 0 2-1.72L18 8M5 8h14"/><path d="M7 15a6.47 6.47 0 0 1 5 0a6.47 6.47 0 0 0 5 0m-5-7l1-6h2"/></g>',
    'droplet': '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
    'sticker': '<g><path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z"/><path d="M15 3v6h6m-11 7s.8 1 2 1c1.3 0 2-1 2-1m-6-3h0m8 0h0"/></g>',
    'tag': '<path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2ZM7 7h.01"/>',
    'shirt': '<path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>',
    'plus': '<path d="M5 12h14m-7-7v14"/>',
    'minus': '<path d="M5 12h14"/>',
    'undo-2': '<g><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11"/></g>',
    'move': '<path d="m5 9l-3 3l3 3M9 5l3-3l3 3m0 14l-3 3l-3-3M19 9l3 3l-3 3M2 12h20M12 2v20"/>',
    'sliders-horizontal': '<path d="M21 4h-7m-4 0H3m18 8h-9m-4 0H3m18 8h-5m-4 0H3M14 2v4m-6 4v4m8 4v4"/>',
    'maximize-2': '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    'align-left': '<path d="M21 6H3m12 6H3m14 6H3"/>',
    'align-center': '<path d="M21 6H3m14 6H7m12 6H5"/>',
    'align-right': '<path d="M21 6H3m18 6H9m12 6H7"/>',
    'align-start-horizontal': '<g><rect width="6" height="16" x="4" y="6" rx="2"/><rect width="6" height="9" x="14" y="6" rx="2"/><path d="M22 2H2"/></g>',
    'align-center-horizontal': '<path d="M2 12h20m-12 4v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4m6-8V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v4m16 8v1a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-1m0-8V7c0-1.1.9-2 2-2h2a2 2 0 0 1 2 2v1"/>',
    'align-end-horizontal': '<g><rect width="6" height="16" x="4" y="2" rx="2"/><rect width="6" height="9" x="14" y="9" rx="2"/><path d="M22 22H2"/></g>',
    'columns-2': '<g><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M12 3v18"/></g>',
    'rows-2': '<g><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 12h18"/></g>',
    'rotate-ccw': '<g><path d="M3 12a9 9 0 1 0 9-9a9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></g>',
    'rotate-cw': '<g><path d="M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></g>',
    'trash-2': '<path d="M3 6h18m-2 0v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6m3 0V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2m-6 5v6m4-6v6"/>',
    'grid-2x2': '<path d="M12 3v18M3 12h18"/><rect x="3" y="3" width="18" height="18" rx="2"/>',
    'layers': '<path d="m12 2 10 5-10 5L2 7l10-5Zm10 10-10 5-10-5m20 5-10 5-10-5"/>',
    'search': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
    'grip-vertical': '<circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/>',
    'arrow-up-to-line': '<path d="M5 3h14m-7 18V7m-5 5 5-5 5 5"/>',
    'arrow-down-to-line': '<path d="M5 21h14m-7-18v14m-5-5 5 5 5-5"/>',
    'image': '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15l-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    'image-off': '<g><path d="m2 2l20 20M10.41 10.41a2 2 0 1 1-2.83-2.83m5.92 5.92L6 21m12-9l3 3"/><path d="M3.59 3.59A1.99 1.99 0 0 0 3 5v14a2 2 0 0 0 2 2h14c.55 0 1.052-.22 1.41-.59M21 15V5a2 2 0 0 0-2-2H9"/></g>',
    'arrow-left-right': '<path d="M8 3L4 7l4 4M4 7h16m-4 14l4-4l-4-4m4 4H4"/>',
  };

  function markup(name) {
    if (!Object.hasOwn(shapes, name)) throw new Error("Unknown shop icon: " + name);
    return '<svg class="shop-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"'
      + ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
      + shapes[name] + '</svg>';
  }

  function create(name) {
    const template = document.createElement("template");
    template.innerHTML = markup(name);
    return template.content.firstElementChild;
  }

  for (const target of document.querySelectorAll("[data-shop-icon]")) target.replaceWith(create(target.dataset.shopIcon));
  globalThis.ShopIcons = {create, markup};
})();
