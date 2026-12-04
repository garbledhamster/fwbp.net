/* Product and style browsing supplements the native selects. */
window.TackleProductPicker = (() => {
  const validHex = value => typeof value === 'string' && /^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(value);

  function applySwatch(node, color) {
    // Printful 6006 lists these named X/White/X variants with white as
    // color_code and X as color_code2; preserve all three named sections.
    const repeatedTruckerVariants = [4813, 4815, 4818, 4819, 4820];
    const repeated = repeatedTruckerVariants.includes(color?.sizes?.['One size']);
    const supplied = Array.isArray(color?.components) ? color.components
      : repeated ? [color.hex2, color.hex, color.hex2]
      : [color?.hex, color?.hex2, color?.hex3, color?.hex4];
    const colors = supplied.filter(validHex).slice(0, 4);
    node.style.background = '';
    if (colors.length === 1) node.style.background = colors[0];
    if (colors.length === 2) node.style.background = `linear-gradient(135deg, ${colors[0]} 50%, ${colors[1]} 50%)`;
    if (colors.length === 3) node.style.background = `linear-gradient(90deg, ${colors[0]} 0 33.333%, ${colors[1]} 33.333% 66.666%, ${colors[2]} 66.666% 100%)`;
    if (colors.length === 4) node.style.background = `conic-gradient(${colors[0]} 0 90deg, ${colors[1]} 90deg 180deg, ${colors[2]} 180deg 270deg, ${colors[3]} 270deg 360deg)`;
  }

  function mount({productSelect, modelSelect, catalog, models}) {
    const cleanup = [];
    const photoFor = (model, preferredColor) => {
      const colors = catalog[model]?.colors || {};
      return (colors[preferredColor] || Object.values(colors)[0])?.image || '';
    };
    function picker(select, title) {
      const label = select.closest('label');
      const wrapper = document.createElement('div');
      wrapper.className = 'tackle-choice';
      label.before(wrapper);
      wrapper.append(label);
      const row = document.createElement('span');
      row.className = 'tackle-choice-current';
      const image = document.createElement('img');
      image.className = 'tackle-choice-photo';
      image.alt = '';
      image.setAttribute('aria-hidden', 'true');
      select.before(row);
      row.append(image, select);
      const details = document.createElement('details');
      details.className = 'tackle-choice-browse';
      const summary = document.createElement('summary');
      summary.append(ShopIcons.create("chevron-down"),`Browse ${title.toLowerCase()}s`);
      const list = document.createElement('div');
      list.className = 'tackle-choice-options';
      details.append(summary, list);
      wrapper.append(details);
      cleanup.push(() => { row.before(select); row.remove(); wrapper.before(label); wrapper.remove(); });
      return {select, label, wrapper, image, details, list};
    }
    const product = picker(productSelect, 'product');
    const model = picker(modelSelect, 'style');
    function setImage(image, src) {
      if (src) { image.src = src; image.hidden = false; }
      else { image.removeAttribute('src'); image.hidden = true; }
    }
    function renderOptions(picker, selected, imageFor) {
      picker.list.replaceChildren(...Array.from(picker.select.options, option => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tackle-choice-option';
        button.disabled = option.disabled;
        button.setAttribute('aria-pressed', String(option.value === String(selected)));
        const img = document.createElement('img');
        img.className = 'tackle-choice-photo';
        img.alt = '';
        img.loading = 'lazy';
        img.setAttribute('aria-hidden', 'true');
        setImage(img, imageFor(option.value));
        const name = document.createElement('span');
        name.textContent = option.textContent;
        button.append(img, name);
        button.addEventListener('click', () => {
          picker.select.value = option.value;
          picker.details.open = false;
          picker.select.dispatchEvent(new Event('change', {bubbles:true}));
          picker.select.focus({preventScroll:true});
        });
        return button;
      }));
    }
    function update(state) {
      const currentProduct = state.product;
      const currentModel = state.model;
      const color = state.color;
      setImage(product.image, photoFor(models[currentProduct]?.[0],color));
      setImage(model.image, photoFor(currentModel, color));
      model.wrapper.hidden = model.label.hidden;
      const productKey = Array.from(product.select.options, option => option.value).join('|');
      const modelKey = Array.from(model.select.options, option => option.value).join('|');
      if (product.list.dataset.options !== productKey) {
        product.list.dataset.options = productKey;
        renderOptions(product, currentProduct, value => photoFor(models[value]?.[0]));
      }
      if (model.list.dataset.options !== modelKey) {
        model.list.dataset.options = modelKey;
        renderOptions(model, currentModel, value => photoFor(value));
      }
      for (const [picker, value] of [[product, currentProduct], [model, currentModel]]) {
        Array.from(picker.list.children).forEach((button, index) => {
          button.setAttribute('aria-pressed', String(picker.select.options[index]?.value === String(value)));
        });
      }
    }
    return {update, destroy: () => cleanup.forEach(fn => fn())};
  }
  return {mount, applySwatch};
})();
