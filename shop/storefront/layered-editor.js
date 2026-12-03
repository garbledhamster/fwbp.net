(() => {
  function makeButton(label, name, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.setAttribute("aria-label", name);
    button.title = name;
    button.addEventListener("click", handler);
    return button;
  }

  function updatePosition(element, geometry, ratio) {
    for (const [key, value] of Object.entries(geometry)) element.style.setProperty("--" + key, value + "%");
    element.style.height = geometry.size / ratio + "%";
  }

  function mount({figure, area, context, read, commit, createMark, createThumbnail, name, choices, defaults}) {
    const {label, ratio} = context;
    const details = document.createElement("details");
    details.className = "layer-editor";
    details.open = read().record.open;
    const summary = document.createElement("summary");
    summary.textContent = "Edit layers";
    const list = document.createElement("ol");
    list.className = "layer-list";
    list.setAttribute("role", "list");
    list.setAttribute("aria-label", label + " artwork layers");
    const addControls = document.createElement("div");
    addControls.className = "layer-add";
    const picker = document.createElement("select");
    picker.setAttribute("aria-label", "Artwork to add");
    picker.append(...choices.map(({value, label}) => new Option(label, value)));
    const arrangement = document.createElement("div");
    arrangement.className = "layer-arrange";
    arrangement.setAttribute("role", "group");
    arrangement.setAttribute("aria-label", "Arrange " + label.toLowerCase() + " artwork");
    const status = document.createElement("span");
    status.className = "layer-status";
    status.setAttribute("role", "status");

    const controls = document.createElement("div");
    controls.className = "placement-actions";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", label + " artwork placement");
    const directions = document.createElement("div");
    directions.className = "placement-directions";
    const scale = document.createElement("div");
    scale.className = "placement-scale";
    const width = document.createElement("input");
    width.type = "range";
    width.step = "any";
    width.setAttribute("aria-label", "Artwork width");
    const maxWidth = TacklePlacement.bound({size:1000}, ratio).size;
    width.min = TacklePlacement.bound({size:0}, ratio).size;
    width.max = maxWidth;
    const sizeValue = document.createElement("span");
    sizeValue.className = "canvas-size-value";
    controls.append(directions, scale);

    const marks = new Map();
    const rows = new Map();
    const frame = document.createElement("span");
    frame.className = "layer-selection";
    frame.setAttribute("aria-hidden", "true");
    const grip = document.createElement("span");
    grip.className = "layer-grip";
    grip.setAttribute("aria-hidden", "true");

    const current = () => {
      const {layers, record} = read();
      const selected = layers.find(layer => layer.id === record.selected) ?? layers[0];
      return {layers, record, selected};
    };

    function setGeometry(changes, retainHistory = true) {
      const layers = current().layers;
      const changed = changes.some(({id, geometry}) => {
        const previous = layers.find(layer => layer.id === id)?.geometry;
        return previous && ["x", "y", "size"].some(key => previous[key] !== geometry[key]);
      });
      if (!changed) return false;
      commit(record => {
        const geom = new Map(changes.map(layer => [layer.id, layer.geometry]));
        return {
          ...record,
          baseGeometry: geom.get("base") ?? record.baseGeometry,
          extras: record.extras.map(layer => geom.has(layer.id) ? {...layer, geometry: geom.get(layer.id)} : layer)
        };
      }, retainHistory);
      paint();
      return true;
    }

    function select(id) {
      if (current().selected?.id !== id) {
        commit(record => ({...record, selected: id}), false);
        paint();
      }
    }

    function announce(layer) {
      const {x, y, size} = layer.geometry;
      status.textContent = name(layer.art) + ": " + x + "% from left, " + y + "% from top, width " + size + "% of box.";
    }

    function changeSelected(delta) {
      const {selected} = current();
      if (!selected) return;
      const geometry = delta
        ? {x:selected.geometry.x + (delta.x ?? 0), y:selected.geometry.y + (delta.y ?? 0), size:selected.geometry.size + (delta.size ?? 0)}
        : defaults(selected.id);
      setGeometry([{id:selected.id, geometry:TacklePlacement.bound(geometry, ratio)}]);
      announce(current().selected);
    }

    let resizing = false;
    const finishResize = () => {
      if (resizing && current().selected) announce(current().selected);
      resizing = false;
    };
    width.addEventListener("input", () => {
      const {selected} = current();
      if (!selected) return;
      const geometry = TacklePlacement.bound({...selected.geometry, size:Number(width.value)}, ratio);
      setGeometry([{id:selected.id,geometry}], !resizing);
      resizing = true;
    });
    width.addEventListener("change", finishResize);
    width.addEventListener("pointercancel", finishResize);
    width.addEventListener("blur", finishResize);
    width.addEventListener("keydown", event => {
      const steps = {ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:5,PageDown:-5};
      const delta = steps[event.key];
      if (delta === undefined) return;
      event.preventDefault();
      changeSelected({size:delta});
    });

    function arrange(mode, useAll) {
      const {layers, selected} = current();
      if (!selected) return;
      const laidOut = TacklePlacement.arrange(useAll ? layers : [selected], mode, ratio);
      if (!laidOut) {
        status.textContent = "These pieces are too large to fit. Shrink a piece and try again.";
        return;
      }
      setGeometry(laidOut);
      if (useAll) status.textContent = mode === "row" ? "Artwork arranged in a row." : "Artwork arranged in a column.";
      else announce(current().selected);
    }

    const add = makeButton("Add artwork", "Add artwork", () => {
      const {layers} = current();
      if (!picker.value || layers.length >= 3) return;
      const art = picker.value;
      commit(record => {
        const geometry = TacklePlacement.bound({
          x:layers.length === 0 ? 50 : layers.length === 1 ? 32 : 68,
          y:layers.length === 0 ? 50 : layers.length === 1 ? 36 : 63,
          size: Math.min(25, 100 * ratio * .28)
        }, ratio);
        if (!layers.some(layer => layer.id === "base")) {
          return {...record, baseArt:art, baseGeometry:geometry, selected:"base"};
        }
        const id = "added-" + record.next;
        return {...record, next:record.next + 1, selected:id, extras:[...record.extras, {id, art, geometry}]};
      });
      paint();
      status.textContent = "Added " + name(art) + "." + (current().layers.length === 3 ? " This area has three pieces." : "");
      if (add.disabled) rows.get(current().selected.id)?.focus();
    });

    const undo = makeButton("Undo", "Undo", () => {
      if (!current().record.history.length) return;
      commit(record => ({...record, ...record.history.at(-1), history:record.history.slice(0, -1)}), false);
      paint();
      status.textContent = "Last " + label.toLowerCase() + " placement change undone.";
      if (undo.disabled) summary.focus();
    });

    const remove = makeButton("Remove", "Remove selected layer", () => {
      const {selected} = current();
      if (!selected) return;
      commit(record => selected.id === "base"
        ? {...record, selected:null, baseArt:"", baseGeometry:null}
        : {...record, selected:null, extras:record.extras.filter(layer => layer.id !== selected.id)});
      paint();
      status.textContent = "Removed " + name(selected.art) + ".";
      if (current().selected) rows.get(current().selected.id)?.focus();
      else picker.focus();
    });

    const reset = makeButton("Reset", "Reset " + label + " artwork", () => changeSelected(null));
    for (const [text, description, delta] of [
      ["←", "Move " + label + " artwork left", {x:-5}],
      ["↑", "Move " + label + " artwork up", {y:-5}],
      ["↓", "Move " + label + " artwork down", {y:5}],
      ["→", "Move " + label + " artwork right", {x:5}],
      ["−", "Shrink " + label + " artwork", {size:-5}],
      ["+", "Enlarge " + label + " artwork", {size:5}]
    ]) {
      const group = delta?.x || delta?.y ? directions : scale;
      group.append(makeButton(text, description, () => changeSelected(delta)));
    }
    scale.insertBefore(width, scale.children[1]);
    scale.append(sizeValue);
    arrangement.setAttribute("aria-label", "Align selected artwork or arrange all artwork");
    const alignCaption = document.createElement("strong");
    alignCaption.className = "canvas-align-caption";
    alignCaption.textContent = "Selected artwork";
    arrangement.append(alignCaption);
    const layoutButtons = [];
    for (const [text, mode, all] of [
      ["Left", "left", false], ["Center", "center", false], ["Right", "right", false],
      ["Top", "top", false], ["Middle", "middle", false], ["Bottom", "bottom", false],
      ["Row", "row", true], ["Column", "column", true]
    ]) {
      if (all && mode === "row") {
        const caption = document.createElement("strong");
        caption.className = "canvas-align-caption";
        caption.textContent = "All artwork on this side";
        arrangement.append(caption);
      }
      const button = makeButton(text, text, () => arrange(mode, all));
      layoutButtons.push({button, all});
      arrangement.append(button);
    }

    function registerDrag(element, id, resize = false) {
      let drag;
      element.addEventListener("pointerdown", event => {
        if (!event.isPrimary || event.button !== 0) return;
        const active = id ?? current().selected?.id;
        if (!active) return;
        select(active);
        const {selected} = current();
        const {width, height} = area.getBoundingClientRect();
        if (!width || !height) return;
        drag = {id:event.pointerId, layer:active, x:event.clientX, y:event.clientY, width, height, origin:selected.geometry, recorded:false};
        element.setPointerCapture(event.pointerId);
      });
      element.addEventListener("pointermove", event => {
        if (drag?.id !== event.pointerId) return;
        const dx = (event.clientX - drag.x) * 100 / drag.width;
        const dy = (event.clientY - drag.y) * 100 / drag.height;
        if (!drag.recorded && Math.abs(dx) + Math.abs(dy) < .3) return;
        const resizeDelta = Math.abs(dx) >= Math.abs(dy * ratio) ? dx : dy * ratio;
        const next = resize
          ? {...drag.origin, size:drag.origin.size + resizeDelta * 2}
          : {...drag.origin, x:drag.origin.x + dx, y:drag.origin.y + dy};
        if (setGeometry([{id:drag.layer, geometry:TacklePlacement.bound(next, ratio)}], !drag.recorded)) drag.recorded = true;
      });
      for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
        element.addEventListener(type, event => {
          if (drag?.id !== event.pointerId) return;
          if (drag.recorded && current().selected) announce(current().selected);
          drag = null;
        });
      }
    }

    function paint() {
      const {layers, record, selected} = current();
      const ids = new Set(layers.map(layer => layer.id));
      for (const [id, mark] of marks) if (!ids.has(id)) { mark.remove(); marks.delete(id); }
      for (const [id, row] of rows) if (!ids.has(id)) { row.parentElement.remove(); rows.delete(id); }
      for (const [index, layer] of layers.entries()) {
        const active = selected?.id === layer.id;
        let mark = marks.get(layer.id);
        if (mark?.dataset.art !== layer.art) {
          mark?.remove();
          mark = createMark(layer, layer.geometry.x, layer.geometry.y, layer.geometry.size);
          mark.dataset.art = layer.art;
          mark.draggable = false;
          registerDrag(mark, layer.id);
          marks.set(layer.id, mark);
        }
        if (area.children[index] !== mark) area.insertBefore(mark, area.children[index]);
        updatePosition(mark, layer.geometry, ratio);
        if (!rows.has(layer.id)) {
          const row = document.createElement("li");
          const button = makeButton(name(layer.art), "", () => select(layer.id));
          rows.set(layer.id, button);
          row.append(button);
          list.append(row);
        }
        const button = rows.get(layer.id);
        const row = button.parentElement;
        if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null);
        if (button.dataset.art !== layer.art) {
          button.dataset.art = layer.art;
          const text = document.createElement("span");
          text.textContent = name(layer.art);
          button.replaceChildren(...(createThumbnail ? [createThumbnail(layer.art)] : []),text);
        }
        button.setAttribute("aria-label", "Select " + name(layer.art) + ", layer " + (index + 1));
        button.title = button.getAttribute("aria-label");
        button.setAttribute("aria-pressed", String(active));
      }
      frame.hidden = grip.hidden = !selected;
      if (selected) {
        const {x,y,size} = selected.geometry;
        width.value = size;
        const value = Math.round(size * 10) / 10 + "% of guide width";
        sizeValue.textContent = value;
        width.setAttribute("aria-valuetext", value);
        updatePosition(frame, selected.geometry, ratio);
        grip.style.left = x + size / 2 + "%";
        grip.style.top = y + size / (2 * ratio) + "%";
      }
      controls.hidden = !selected;
      list.hidden = !selected;
      remove.hidden = !selected;
      picker.disabled = add.disabled = layers.length >= 3;
      add.title = add.disabled ? "Up to three pieces in this area" : "Add artwork";
      undo.disabled = !record.history.length;
      for (const {button, all} of layoutButtons) button.disabled = all ? layers.length < 2 : !selected;
      figure.dispatchEvent(new CustomEvent("tackle-layer-change", {bubbles:true}));
    }

    details.addEventListener("toggle", () => {
      if (!details.isConnected) return;
      if (read().record.open !== details.open) {
        commit(record => ({...record, open:details.open}), false);
      }
      paint();
    });
    registerDrag(grip, null, true);
    area.append(frame, grip);
    addControls.append(picker, add);
    const rowActions = document.createElement("div");
    rowActions.className = "layer-row-actions";
    rowActions.append(undo, remove);
    details.append(summary, list, addControls, arrangement, rowActions);
    figure.append(controls, details, status);
    figure.editorControls = {list, addControls, picker, add, directions, scale, arrangement, undo, reset, remove, status, current};
    paint();
  }

  globalThis.TackleLayerEditor = {mount};
})();

