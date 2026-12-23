(() => {
  function makeButton(label, name, handler, icon) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    if (icon) button.prepend(ShopIcons.create(icon));
    button.setAttribute("aria-label", name);
    button.title = name;
    button.addEventListener("click", handler);
    return button;
  }

  function updatePosition(element, geometry, ratio) {
    const {x,y,size,rotation = 0,opacity = 100} = geometry;
    for (const [key, value] of Object.entries({x,y,size})) element.style.setProperty("--" + key, value + "%");
    element.style.setProperty("--rotation", rotation + "deg");
    element.style.setProperty("--opacity", opacity / 100);
    element.style.setProperty("--art-stretch", (geometry.height ?? size) / size);
    element.style.height = size / ratio + "%";
  }

  const square = {left:0,top:0,width:1,height:1};
  const artworkBounds = new Map();

  function measureArtwork(image) {
    const scale = Math.min(1, 256 / Math.max(image.naturalWidth,image.naturalHeight));
    const canvas = document.createElement("canvas");
    const width = canvas.width = Math.max(1,Math.round(image.naturalWidth * scale));
    const height = canvas.height = Math.max(1,Math.round(image.naturalHeight * scale));
    const extent = Math.max(width,height);
    const rectangle = (x,y,right,bottom) => ({
      left:(extent - width + 2 * x) / (2 * extent),
      top:(extent - height + 2 * y) / (2 * extent),
      width:(right - x) / extent,
      height:(bottom - y) / extent
    });
    try {
      const ctx = canvas.getContext("2d",{willReadFrequently:true});
      ctx.drawImage(image,0,0,width,height);
      const {data} = ctx.getImageData(0,0,width,height);
      let left = width, top = height, right = 0, bottom = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[4 * (y * width + x) + 3] < 12) continue;
          left = Math.min(left,x);
          top = Math.min(top,y);
          right = Math.max(right,x + 1);
          bottom = Math.max(bottom,y + 1);
        }
      }
      if (right > left && bottom > top) return rectangle(left,top,right,bottom);
    } catch {
      // Use the image's aspect ratio if its pixels are unavailable.
    }
    return rectangle(0,0,width,height);
  }

  function artworkBox(source, refresh) {
    if (!source) return square;
    let entry = artworkBounds.get(source);
    if (!entry) {
      const waiting = new Set();
      entry = {box:square,waiting};
      artworkBounds.set(source,entry);
      const image = new Image();
      const finish = box => {
        entry.box = box;
        entry.waiting = null;
        for (const update of waiting) update();
      };
      image.onload = () => finish(measureArtwork(image));
      image.onerror = () => finish(square);
      image.src = source;
    }
    if (refresh) entry.waiting?.add(refresh);
    return entry.box;
  }

  function frameGeometry(geometry, box, ratio) {
    const {x,y,size,height = size,rotation = 0} = geometry;
    const radians = rotation * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    const offsetX = (box.left + box.width / 2 - .5) * size;
    const offsetY = (box.top + box.height / 2 - .5) * height;
    return {
      x:x + offsetX * cos - offsetY * sin,
      y:y + (offsetX * sin + offsetY * cos) / ratio,
      size:size * box.width,
      height:height * box.height / ratio,
      rotation,
      halfWidth:(size * box.width * Math.abs(cos) + height * box.height * Math.abs(sin)) / 2,
      halfHeight:(size * box.width * Math.abs(sin) + height * box.height * Math.abs(cos)) / (2 * ratio)
    };
  }

  function mount({figure, area, context, read, commit, createMark, updateMarkInk, createThumbnail, artSource, name, choices, defaults, getCell, getArtworkCell, getClip, getPalette, crop, getLayout, setLayout, parentCells, selectParentCell}) {
    const {label, ratio, minimum, limit} = context;
    const bound = geometry => TacklePlacement.bound(geometry, ratio, minimum, true);
    const details = document.createElement("details");
    details.className = "layer-editor";
    details.open = read().record.open;
    const summary = document.createElement("summary");
    summary.textContent = "Edit layers";
    const list = document.createElement("ol");
    list.className = "layer-list";
    list.setAttribute("role", "list");
    list.setAttribute("aria-label", label + " artwork layers");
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
    const cellSize = document.createElement("div");
    cellSize.className = "placement-cell-size";
    const fillPicker = document.createElement("select");
    fillPicker.setAttribute("aria-label","Fill cell");
    fillPicker.setAttribute("aria-description","Sizes every layer in the selected artwork’s cell.");
    const fillPrompt = new Option("Fill cell", "", true, true);
    fillPrompt.disabled = true;
    fillPicker.append(fillPrompt,...[["Full",1],["¾",.75],["½",.5],["¼",.25]]
      .map(([text,value])=>new Option(text,value)));
    cellSize.append(fillPicker,ShopIcons.create("chevron-down"));
    const parentLabel = document.createElement('label');
    parentLabel.textContent = 'Parent cell';
    const parentSelect = document.createElement('select');
    parentSelect.setAttribute('aria-label','Parent cell');
    parentLabel.append(parentSelect);
    cellSize.append(parentLabel);
    parentSelect.addEventListener('change',() => {
      const selected = current().selected;
      if (selected) {
        selectParentCell?.(parentSelect.value);
        setGeometry([{id:selected.id,geometry:bound({...selected.geometry,parentCell:parentSelect.value})}]);
      }
    });
    const directions = document.createElement("div");
    directions.className = "placement-directions";
    const scale = document.createElement("div");
    scale.className = "placement-scale";
    function sizeControl(label,minimum,maximum) {
      const row = document.createElement("div");
      row.className = "placement-dimension";
      const control = document.createElement("input");
      control.type = "range";
      control.step = "any";
      control.min = minimum;
      control.max = maximum;
      control.setAttribute("aria-label", "Artwork " + label.toLowerCase());
      const number = document.createElement("span");
      number.className = "canvas-size-value";
      const readout = document.createElement("label");
      readout.className = "canvas-transform-readout";
      control.id = "size-" + context.key + "-" + label.toLowerCase();
      readout.htmlFor = control.id;
      readout.append(label,number);
      row.append(readout,control);
      scale.append(row);
      return {row,control,number};
    }
    const smallest = bound({size:0,height:0});
    const largest = bound({size:1000,height:1000});
    const width = sizeControl("Width",smallest.size,largest.size);
    const height = sizeControl("Height",smallest.height,largest.height);
    const rotationControls = document.createElement("div");
    rotationControls.className = "placement-rotation";
    const angle = document.createElement("input");
    angle.type = "range";
    angle.min = -180;
    angle.max = 179;
    angle.step = 1;
    angle.setAttribute("aria-label", "Artwork rotation");
    const opacityControls = document.createElement("div");
    opacityControls.className = "placement-opacity";
    const opacity = document.createElement("input");
    opacity.type = "range";
    opacity.min = 0;
    opacity.max = 100;
    opacity.setAttribute("aria-label", "Artwork opacity");
    const inkControls = document.createElement("div");
    inkControls.className = "placement-ink";
    const inkLabel = document.createElement("label");
    const inkName = document.createElement("span");
    const inkSelect = document.createElement("select");
    inkLabel.append(inkName,inkSelect);
    inkControls.append(inkLabel);
    const tintLabel = document.createElement("label");
    tintLabel.textContent = "Object color";
    const tintInput = document.createElement("input");
    tintInput.type = "color";
    tintInput.setAttribute("aria-label", "Object color");
    tintLabel.append(tintInput);
    const original = document.createElement("button");
    original.type = "button";
    original.textContent = "Original";
    inkControls.append(tintLabel, original);
    const textControls = document.createElement("div");
    textControls.className = "placement-text";
    const textLabel = document.createElement("label");
    textLabel.textContent = "Text on design";
    const textInput = document.createElement("textarea");
    textInput.setAttribute("aria-label", "Text on design");
    textInput.maxLength = 200;
    textLabel.append(textInput);
    const rangeArt = document.createElement("select");
    rangeArt.setAttribute("aria-label", "Artwork for selected letters");
    rangeArt.append(new Option("Choose artwork", ""), ...choices.map(({label,value}) => new Option(label,value)));
    const applyRange = document.createElement("button");
    applyRange.type = "button";
    applyRange.textContent = "Fill selected letters";
    const editOnCanvas = document.createElement("button");
    editOnCanvas.type = "button";
    editOnCanvas.textContent = "Edit on canvas";
    textControls.append(editOnCanvas,textLabel,rangeArt,applyRange);
    controls.append(directions, cellSize, scale, rotationControls, opacityControls, inkControls);

    const marks = new Map();
    let ghost;
    let ghostSource;
    const rows = new Map();
    const frame = document.createElement("span");
    frame.className = "layer-selection";
    frame.setAttribute("aria-hidden", "true");
    const grips = ["width","height","both"].map(axis => {
      const grip = document.createElement("span");
      grip.className = "layer-grip";
      grip.dataset.axis = axis;
      grip.setAttribute("aria-hidden", "true");
      return grip;
    });

    const current = () => {
      const {layers, record} = read();
      const selected = layers.find(layer => layer.id === record.selected) ?? layers[0];
      return {layers, record, selected};
    };

    function positionSelectionFrame(selected) {
      const box = artworkBox(artSource(selected.art),updateSelectionFrame);
      const visible = frameGeometry(selected.geometry,box,ratio);
      for (const [key,value] of Object.entries({x:visible.x,y:visible.y,size:visible.size})) {
        frame.style.setProperty("--"+key,value+"%");
      }
      frame.style.setProperty("--rotation",visible.rotation+"deg");
      frame.style.height = visible.height+"%";
    }

    function updateSelectionFrame() {
      const {selected} = current();
      if (!selected || !figure.isConnected) return;
      positionSelectionFrame(selected);
      updateScope();
    }

    inkSelect.addEventListener("change", () => {
      const {selected} = current();
      if (!selected) return;
      const value = inkSelect.value;
      const palette = getPalette(selected.art);
      if (!palette || !palette.options.includes(value) || value === (selected.thread ?? selected.ink)) return;
      commit(record => ({...record,colors:{...record.colors,[selected.id]:value}}));
      paint();
      status.textContent = name(selected.art) + ": " + value + ".";
    });

    function setTint(value) {
      const {selected} = current();
      if (!selected) return;
      commit(record => ({...record,tints:{...record.tints,[selected.id]:value}}), true);
      paint();
      status.textContent = name(selected.art) + (value ? ": color updated." : ": original restored.");
    }
    tintInput.addEventListener("input", () => setTint(tintInput.value));
    original.addEventListener("click", () => setTint(null));

    function updateText(update) {
      const {selected} = current();
      if (selected?.kind !== "text") return;
      commit(record => ({...record,extras:record.extras.map(layer => layer.id === selected.id ? update(layer) : layer)}), true);
      paint();
    }
    function withEditedText(layer,value) {
      const old = layer.text;
      let start=0, endOld=old.length, endNew=value.length;
      while (start < endOld && start < endNew && old[start] === value[start]) start++;
      while (endOld > start && endNew > start && old[endOld-1] === value[endNew-1]) { endOld--; endNew--; }
      const delta=endNew-endOld;
      const artRanges=(layer.artRanges ?? []).flatMap(range => range.end <= start ? [range]
        : range.start >= endOld ? [{...range,start:range.start+delta,end:range.end+delta}] : []);
      return {...layer,text:value,artRanges};
    }
    textInput.addEventListener("input", () => updateText(layer => withEditedText(layer,textInput.value)));
    let letterSelection = [0,0];
    const captureSelection = () => { letterSelection = [textInput.selectionStart,textInput.selectionEnd]; };
    textInput.addEventListener("select",captureSelection);
    textInput.addEventListener("keyup",captureSelection);
    editOnCanvas.addEventListener("click", () => {
      const {selected} = current();
      if (selected?.kind !== "text") return;
      const overlay = document.createElement("textarea");
      overlay.className = "canvas-direct-text";
      overlay.setAttribute("aria-label","Edit text on canvas");
      overlay.value = selected.text;
      const {x,y,size,height = size,rotation = 0} = selected.geometry;
      Object.assign(overlay.style,{left:x+"%",top:y+"%",width:size+"%",height:(height/ratio)+"%",transform:`translate(-50%,-50%) rotate(${rotation}deg)`});
      overlay.addEventListener("input", () => { textInput.value=overlay.value; updateText(layer=>withEditedText(layer,overlay.value)); });
      overlay.addEventListener("keydown",event => { if (event.key === "Escape") { event.stopPropagation(); overlay.blur(); } });
      overlay.addEventListener("blur", () => { overlay.remove(); editOnCanvas.focus({preventScroll:true}); });
      area.append(overlay);
      overlay.focus();
      overlay.select();
    });
    applyRange.addEventListener("click", () => {
      const [start,end] = letterSelection;
      if (start === end || !rangeArt.value) { status.textContent = "Select letters and choose artwork first."; return; }
      const text = current().selected.text;
      const boundaries = new Set([0]);
      let offset = 0;
      for (const character of text) { offset += character.length; boundaries.add(offset); }
      if (!boundaries.has(start) || !boundaries.has(end)) { status.textContent = "Select whole characters."; return; }
      updateText(layer => ({...layer,artRanges:[...(layer.artRanges ?? []).filter(item => item.end <= start || item.start >= end),{start,end,art:rangeArt.value}]}));
      status.textContent = "Artwork applied to selected letters.";
    });

    function setGeometry(changes, retainHistory = true) {
      const layers = current().layers;
      const changed = changes.some(({id, geometry}) => {
        const previous = layers.find(layer => layer.id === id)?.geometry;
        return previous && ["x", "y", "size", "height", "rotation", "opacity", "parentCell"].some(key => previous[key] !== geometry[key]);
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
      const {x, y, size, height = size, rotation = 0, opacity = 100} = layer.geometry;
      status.textContent = name(layer.art) + ": " + x + "% from left, " + y + "% from top, width " + size
        + "% and height " + height + "% of guide width, rotation " + rotation + " degrees, opacity " + opacity + "%.";
    }

    function withDimension(geometry, property, value) {
      return {height:geometry.height ?? geometry.size,...geometry,[property]:value};
    }

    function changeSelected(delta) {
      const {selected} = current();
      if (!selected) return;
      const geometry = selected.geometry;
      let next = delta
        ? {...geometry,x:geometry.x + (delta.x ?? 0), y:geometry.y + (delta.y ?? 0), size:geometry.size,
          ...(geometry.height === undefined ? {} : {height:geometry.height}),
          rotation:(geometry.rotation ?? 0) + (delta.rotation ?? 0),
          opacity:(geometry.opacity ?? 100) + (delta.opacity ?? 0)}
        : defaults(selected.id);
      if (delta?.proportional) {
        next.size += delta.proportional;
        if (next.height !== undefined) next.height *= next.size / geometry.size;
      }
      if (delta?.size) next = withDimension(next,"size",geometry.size + delta.size);
      if (delta?.height) next = withDimension(next,"height",(geometry.height ?? geometry.size) + delta.height);
      setGeometry([{id:selected.id, geometry:bound(next)}]);
      announce(current().selected);
    }

    function bindRange(range, property) {
      let editing = false;
      range.addEventListener("input", () => {
        const {selected} = current();
        if (!selected) return;
        const value = Number(range.value);
        const next = property === "size" || property === "height"
          ? withDimension(selected.geometry,property,value)
          : {...selected.geometry,[property]:value};
        const geometry = bound(next);
        if (setGeometry([{id:selected.id,geometry}], !editing)) editing = true;
      });
      for (const event of ["change","pointercancel","blur"]) {
        range.addEventListener(event, () => {
          if (editing && current().selected) announce(current().selected);
          editing = false;
        });
      }
      range.addEventListener("keydown", event => {
        const steps = {ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:5,PageDown:-5};
        const delta = steps[event.key];
        if (delta === undefined) return;
        event.preventDefault();
        changeSelected({[property]:delta});
      });
    }
    bindRange(width.control,"size");
    bindRange(height.control,"height");
    bindRange(angle,"rotation");
    bindRange(opacity,"opacity");

    function arrangementLayers(layers, cell) {
      if (!cell) return layers;
      const {x, y, width, height} = cell;
      return layers.filter(({geometry}) => geometry.x >= x && geometry.x < x + width
        && geometry.y >= y && geometry.y < y + height);
    }

    fillPicker.addEventListener("change", () => {
      const fraction = Number(fillPicker.value);
      if (!fraction) return;
      const sizeLabel = fillPicker.selectedOptions[0].text;
      fillPicker.value = "";
      const {layers,selected} = current();
      const cell = selected && getArtworkCell(selected.geometry);
      if (!cell) return;
      const fitted = layers.flatMap(({id,geometry}) => {
        const origin = getArtworkCell(geometry);
        return origin?.row === cell.row && origin.column === cell.column
          ? [{id,geometry:bound(TacklePlacement.fillCell(geometry,ratio,cell.inset,fraction))}]
          : [];
      });
      if (setGeometry(fitted)) {
        const count = fitted.length;
        status.textContent = sizeLabel + " cell size applied to " + count + (count === 1 ? " layer." : " layers.");
      }
    });

    function arrange(mode, useAll) {
      const {layers, selected} = current();
      if (!selected) return;
      const cell = getCell?.();
      // Pick the centered anchor when aligning artwork from another cell.
      const withinCell = cell && !arrangementLayers([selected], cell).length;
      const selection = useAll ? arrangementLayers(layers, cell) : withinCell
        ? [{...selected, geometry:{...selected.geometry, x:cell.x + cell.width / 2, y:cell.y + cell.height / 2}}]
        : [selected];
      if (!selection.length || useAll && selection.length < 2) return;
      const laidOut = cell ? TacklePlacement.arrangeInCell(selection, mode, ratio, cell.inset)
        : TacklePlacement.arrange(selection, mode, ratio);
      if (!laidOut) {
        status.textContent = "These pieces are too large to fit. Shrink a piece and try again.";
        return;
      }
      setGeometry(laidOut);
      if (useAll) status.textContent = mode === "row" ? "Artwork arranged in a row." : "Artwork arranged in a column.";
      else announce(current().selected);
    }

    function addArtwork(art) {
      const {layers} = current();
      if (!choices.some(({value}) => value === art) || layers.length >= limit) return false;
      commit(record => {
        const cell = getCell?.();
        const existing = arrangementLayers(layers, cell).length;
        const x = existing === 0 ? 50 : existing % 2 ? 32 : 68;
        const y = existing === 0 ? 50 : existing % 2 ? 36 : 63;
        const box = cell?.inset;
        const geometry = bound(box ? {
          x:box.x + box.width * x / 100, y:box.y + box.height * y / 100, size:Math.min(box.width, box.height * ratio) * .48
        } : {x, y, size:Math.min(25, 100 * ratio * .28)});
        if (!layers.some(layer => layer.id === "base")) {
          return {...record, baseArt:art, baseGeometry:geometry, selected:"base", order:[...layers.map(layer => layer.id), "base"]};
        }
        const id = "added-" + record.next;
        return {...record, next:record.next + 1, selected:id, extras:[...record.extras, {id, art, geometry}], order:[...layers.map(layer => layer.id),id]};
      });
      paint();
      status.textContent = "Added " + name(art) + "." + (current().layers.length === limit ? " This side is full." : "");
      return true;
    }

    function addText() {
      const {layers} = current();
      if (layers.length >= limit) return false;
      commit(record => {
        const id = "added-" + record.next;
        const geometry = bound({x:50,y:50,size:45,height:20});
        return {...record,next:record.next + 1,selected:id,extras:[...record.extras,{id,kind:"text",art:"designer-text-v1",text:"Text",style:{fontFamily:"sans-serif",color:"#ffffff"},artRanges:[],geometry}],order:[...layers.map(layer => layer.id),id]};
      });
      paint();
      return true;
    }

    function replaceArtwork(art) {
      const {selected} = current();
      if (!selected || !choices.some(({value}) => value === art)) return false;
      commit(record => ({...record,
        baseArt:selected.id === "base" ? art : record.baseArt,
        extras:record.extras.map(layer => layer.id === selected.id ? {...layer,art} : layer),
        colors:{...record.colors, [selected.id]:undefined},
        tints:{...record.tints, [selected.id]:undefined}
      }));
      paint();
      status.textContent = "Replaced artwork with " + name(art) + ".";
      return true;
    }

    function traverseHistory(undoing) {
      const from = undoing ? "history" : "future";
      const to = undoing ? "future" : "history";
      const record = current().record;
      if (!record[from].length) return;
      const entry = record[from].at(-1);
      const inverse = {...layerSnapshot(record),...(entry.layout ? {layout:getLayout()} : {})};
      if (entry.layout) setLayout(entry.layout);
      const {layout, ...snapshot} = entry;
      commit(value => ({...value, ...snapshot,
        [from]:value[from].slice(0,-1), [to]:[...value[to],inverse]}),false);
      paint();
      status.textContent = (undoing ? "Undid " : "Redid ") + "the last " + label.toLowerCase() + " artwork change.";
    }
    const undo = makeButton("Undo", "Undo", () => traverseHistory(true));
    const redo = makeButton("Redo", "Redo", () => traverseHistory(false));

    function resetPlacement(previousLayout) {
      commit(record => ({...record,selected:null,baseArt:'',baseGeometry:null,extras:[],order:[],colors:{},tints:{},thread:undefined,
        history:[...record.history.slice(-24),{...layerSnapshot(record),layout:previousLayout}],future:[]}),false);
      paint();
    }
    function rememberLayout(previousLayout) {
      commit(record => ({...record,history:[...record.history.slice(-24),{...layerSnapshot(record),layout:previousLayout}],future:[]}),false);
    }

    const remove = makeButton("", "Remove selected layer", () => {
      const {selected} = current();
      if (!selected) return;
      commit(record => {
        const colors = {...record.colors};
        const tints = {...record.tints};
        delete colors[selected.id];
        delete tints[selected.id];
        return selected.id === "base" ? {...record,colors,tints,selected:null,baseArt:"",baseGeometry:null}
          : {...record,colors,tints,selected:null,extras:record.extras.filter(layer=>layer.id !== selected.id)};
      });
      paint();
      status.textContent = "Removed " + name(selected.art) + ".";
    }, "trash-2");

    const reset = makeButton("Reset", "Reset " + label + " artwork", () => changeSelected(null), "rotate-ccw");
    for (const [icon, description, delta] of [
      ["arrow-left", "Move " + label + " artwork left", {x:-5}],
      ["arrow-up", "Move " + label + " artwork up", {y:-5}],
      ["arrow-down", "Move " + label + " artwork down", {y:5}],
      ["arrow-right", "Move " + label + " artwork right", {x:5}]
    ]) {
      directions.append(makeButton("", description, () => changeSelected(delta), icon));
    }
    const sizeButtons = document.createElement("span");
    sizeButtons.className = "placement-size-buttons";
    for (const [icon,labelText,proportional] of [["minus","Shrink",-5],["plus","Enlarge",5]]) {
      sizeButtons.append(makeButton("",labelText + " " + label + " artwork",() => changeSelected({proportional}),icon));
    }
    width.row.append(sizeButtons);
    const angleValue = document.createElement("span");
    const straighten = makeButton("", "Reset rotation", () => {
      const selected = current().selected;
      if (selected) changeSelected({rotation:-(selected.geometry.rotation ?? 0)});
    });
    straighten.className = "canvas-transform-readout";
    straighten.append("Angle ",angleValue);
    rotationControls.setAttribute("role","group");
    rotationControls.setAttribute("aria-label","Rotate artwork");
    rotationControls.append(
      makeButton("", "Rotate counterclockwise 15 degrees", () => changeSelected({rotation:-15}), "rotate-ccw"),
      angle,
      makeButton("", "Rotate clockwise 15 degrees", () => changeSelected({rotation:15}), "rotate-cw"),
      straighten
    );
    const opacityValue = document.createElement("span");
    const opacityReadout = document.createElement("span");
    opacityReadout.className = "canvas-transform-readout";
    opacityReadout.append("Opacity",opacityValue);
    opacityControls.append(
      makeButton("", "Decrease opacity 10 percent", () => changeSelected({opacity:-10}), "minus"),
      opacity,
      makeButton("", "Increase opacity 10 percent", () => changeSelected({opacity:10}), "plus"),
      opacityReadout
    );
    arrangement.setAttribute("aria-label", "Align selected artwork or arrange all artwork");
    const alignCaption = document.createElement("strong");
    alignCaption.className = "canvas-align-caption";
    alignCaption.textContent = "Selected artwork";
    arrangement.append(alignCaption);
    const layoutButtons = [];
    const groupCaption = document.createElement("strong");
    groupCaption.className = "canvas-align-caption";
    for (const [text, mode, icon, all] of [
      ["Left", "left", "align-left"], ["Center", "center", "align-center"], ["Right", "right", "align-right"],
      ["Top", "top", "align-start-horizontal"], ["Middle", "middle", "align-center-horizontal"], ["Bottom", "bottom", "align-end-horizontal"],
      ["Row", "row", "rows-2", true], ["Column", "column", "columns-2", true]
    ]) {
      if (all && mode === "row") arrangement.append(groupCaption);
      const button = makeButton(text, text, () => arrange(mode, all), icon);
      layoutButtons.push({button, all});
      arrangement.append(button);
    }

    const orderControls = document.createElement("div");
    orderControls.className = "layer-order-controls";
    orderControls.setAttribute("role","group");
    orderControls.setAttribute("aria-label","Layer order");
    const orderButtons = [
      ["Top", "arrow-up-to-line", () => 0],
      ["Up", "arrow-up", index => index - 1],
      ["Down", "arrow-down", index => index + 1],
      ["Bottom", "arrow-down-to-line", (_, count) => count - 1]
    ].map(([label,icon,destination]) => {
      const button = makeButton(label,label, () => {
        const {layers,selected} = current();
        if (!selected) return;
        const from = layers.findLastIndex(layer => layer.id === selected.id);
        reorder(selected.id,destination(layers.length - 1 - from,layers.length));
        if (button.disabled) rows.get(selected.id)?.focus({preventScroll:true});
      },icon);
      orderControls.append(button);
      return {button,destination};
    });

    function reorder(id, to) {
      const topFirst = current().layers.map(layer => layer.id).reverse();
      const from = topFirst.indexOf(id);
      if (from < 0 || to < 0 || to >= topFirst.length || from === to) return;
      topFirst.splice(from,1);
      topFirst.splice(to,0,id);
      commit(record => ({...record, selected:id, order:topFirst.reverse()}));
      paint();
      const row = rows.get(id);
      const viewport = list.parentElement;
      const rowBox = row.getBoundingClientRect();
      const visible = viewport.getBoundingClientRect();
      if (rowBox.top < visible.top) viewport.scrollTop += rowBox.top - visible.top - 3;
      if (rowBox.bottom > visible.bottom) viewport.scrollTop += rowBox.bottom - visible.bottom + 3;
      status.textContent = name(current().selected.art) + " moved to layer " + (to + 1) + " of " + topFirst.length + ".";
    }

    function registerOrderDrag(handle, row, id) {
      let pointer;
      let target;
      let startY;
      handle.addEventListener("pointerdown", event => {
        if (!event.isPrimary || event.button !== 0 || list.children.length < 2) return;
        pointer = event.pointerId;
        startY = event.clientY;
        handle.setPointerCapture(pointer);
      });
      handle.addEventListener("pointermove", event => {
        if (event.pointerId !== pointer || Math.abs(startY - event.clientY) < 5 && !target) return;
        const viewport = list.parentElement.getBoundingClientRect();
        if (event.clientY < viewport.top + 22) list.parentElement.scrollTop -= 18;
        if (event.clientY > viewport.bottom - 22) list.parentElement.scrollTop += 18;
        const candidate = [...list.children].find(item => event.clientY < item.getBoundingClientRect().bottom) ?? list.lastElementChild;
        target?.removeAttribute("data-drop-target");
        target = candidate;
        if (target !== row) target.setAttribute("data-drop-target","");
      });
      for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
        handle.addEventListener(type, event => {
          if (event.pointerId !== pointer) return;
          const to = [...list.children].indexOf(target);
          target?.removeAttribute("data-drop-target");
          target = pointer = undefined;
          if (type === "pointerup" && to >= 0) reorder(id,to);
        });
      }
    }

    function registerDrag(element, id, axis) {
      let drag;
      element.addEventListener("pointerdown", event => {
        if (!event.isPrimary || event.button !== 0) return;
        const active = id ?? current().selected?.id;
        if (!active) return;
        select(active);
        const {selected} = current();
        const {width, height} = area.getBoundingClientRect();
        if (!width || !height) return;
        const box = artworkBox(artSource(selected.art));
        const cornerX = Math.max(.06,box.left + box.width - .5);
        const cornerY = Math.max(.06,box.top + box.height - .5);
        drag = {id:event.pointerId, layer:active, x:event.clientX, y:event.clientY, width, height, origin:selected.geometry,
          cornerX, cornerY, recorded:false};
        element.setPointerCapture(event.pointerId);
      });
      element.addEventListener("pointermove", event => {
        if (drag?.id !== event.pointerId) return;
        const dx = (event.clientX - drag.x) * 100 / drag.width;
        const dy = (event.clientY - drag.y) * 100 / drag.height;
        if (!drag.recorded && Math.abs(dx) + Math.abs(dy) < .3) return;
        const radians = (drag.origin.rotation ?? 0) * Math.PI / 180;
        const localX = dx * Math.cos(radians) + dy * ratio * Math.sin(radians);
        const localY = dy * ratio * Math.cos(radians) - dx * Math.sin(radians);
        const next = {...drag.origin};
        if (axis) {
          const originalHeight = drag.origin.height ?? drag.origin.size;
          next.size += axis === "height" ? 0 : localX / drag.cornerX;
          next.height = originalHeight + (axis === "width" ? 0 : localY / drag.cornerY);
        } else {
          next.x += dx;
          next.y += dy;
        }
        if (setGeometry([{id:drag.layer, geometry:bound(next)}], !drag.recorded)) drag.recorded = true;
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
      area.querySelector('.layer-contrast-halo')?.remove();
      const ids = new Set(layers.map(layer => layer.id));
      for (const [id, mark] of marks) if (!ids.has(id)) { mark.remove(); marks.delete(id); }
      for (const [id, row] of rows) if (!ids.has(id)) { row.parentElement.remove(); rows.delete(id); }
      let previousMark;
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
        const sibling = previousMark ? previousMark.nextElementSibling : area.firstElementChild;
        const nextMark = sibling && sibling === ghost ? ghost.nextElementSibling : sibling;
        if (nextMark !== mark) area.insertBefore(mark, nextMark);
        previousMark = mark;
        updateMarkInk(mark,layer);
        updatePosition(mark, layer.geometry, ratio);
        if (!rows.has(layer.id)) {
          const row = document.createElement("li");
          const button = makeButton(name(layer.art), "", () => select(layer.id));
          rows.set(layer.id, button);
          const handle = ShopIcons.create("grip-vertical");
          handle.classList.add("layer-order-handle");
          registerOrderDrag(handle,row,layer.id);
          row.append(handle,button);
          list.append(row);
        }
        const button = rows.get(layer.id);
        if (button.dataset.art !== layer.art) {
          button.dataset.art = layer.art;
          const text = document.createElement("span");
          text.textContent = name(layer.art);
          const check = ShopIcons.create("check");
          check.classList.add("layer-check");
          button.replaceChildren(createThumbnail(layer.art),text,check);
        }
        button.setAttribute("aria-label", "Select " + name(layer.art) + ", layer " + (layers.length - index));
        button.title = button.getAttribute("aria-label");
        button.setAttribute("aria-pressed", String(active));
      }
      const focusedRow = list.contains(document.activeElement) ? document.activeElement : null;
      for (const [index,layer] of [...layers].reverse().entries()) {
        const row = rows.get(layer.id).parentElement;
        if (list.children[index] !== row) list.insertBefore(row,list.children[index] ?? null);
      }
      focusedRow?.focus({preventScroll:true});
      const position = layers.length - 1 - layers.findIndex(layer => layer.id === selected?.id);
      for (const {button,destination} of orderButtons) {
        const to = destination(position,layers.length);
        button.disabled = !selected || to < 0 || to >= layers.length || to === position;
      }
      frame.hidden = !selected;
      if (selected) {
        parentSelect.replaceChildren(new Option('Legacy position',''),new Option('Whole print area','area'),
          ...(parentCells?.() ?? []).map(cell => new Option(cell.label,cell.value)));
        parentSelect.value = selected.geometry.parentCell ?? '';
        const {size,height:vertical = size,rotation = 0,opacity:alpha = 100} = selected.geometry;
        for (const [field, value] of [[width,size],[height,vertical]]) {
          field.control.value = value;
          const spoken = Math.round(value * 10) / 10 + "%";
          field.number.textContent = spoken;
          field.control.setAttribute("aria-valuetext",spoken + " of guide width");
        }
        angle.value = rotation;
        angleValue.textContent = rotation + "°";
        straighten.setAttribute("aria-label","Angle " + rotation + "°, Reset rotation");
        angle.setAttribute("aria-valuetext", rotation + " degrees");
        opacity.value = alpha;
        opacityValue.textContent = alpha + "%";
        opacity.setAttribute("aria-valuetext", alpha + "% opaque");
        positionSelectionFrame(selected);
      }
      controls.hidden = !selected;
      list.hidden = !selected;
      remove.disabled = !selected;
      undo.disabled = !record.history.length;
      redo.disabled = !record.future.length;
      updateScope();
      figure.dispatchEvent(new CustomEvent("tackle-layer-change", {bubbles:true}));
    }

    function updateScope() {
      const {layers, selected} = current();
      area.querySelector('.layer-contrast-halo')?.remove();
      const cell = getCell?.();
      fillPicker.disabled = !selected || !getArtworkCell(selected.geometry);
      const palette = selected && getPalette(selected.art);
      textControls.hidden = selected?.kind !== "text";
      if (selected?.kind === "text" && document.activeElement !== textInput) textInput.value = selected.text;
      inkControls.dataset.available = String(Boolean(selected));
      inkLabel.hidden = !palette;
      tintInput.value = selected?.tint ?? "#000000";
      if (palette) {
        inkName.textContent = palette.label;
        if (inkSelect.dataset.palette !== palette.label) {
          inkSelect.dataset.palette = palette.label;
          inkSelect.replaceChildren(...palette.options.map(value=>new Option(value,value)));
        }
        inkSelect.value = selected.thread ?? selected.ink;
      }
      let clippedSelection;
      let clippedCell = null;
      for (const {id,geometry} of layers) {
        const mark = marks.get(id);
        const clip = getClip(geometry);
        mark.style.clipPath = TacklePlacement.clipPath(geometry,ratio,clip);
        if (id === selected?.id && mark.style.clipPath) {
          const visible = frameGeometry(geometry,artworkBox(artSource(selected.art)),ratio);
          const limits = clip ?? {x:0,y:0,width:100,height:100};
          if (visible.x - visible.halfWidth < limits.x || visible.x + visible.halfWidth > limits.x + limits.width
              || visible.y - visible.halfHeight < limits.y || visible.y + visible.halfHeight > limits.y + limits.height) {
            clippedSelection = mark;
            clippedCell = clip;
          }
        }
      }
      if (clippedSelection && ghostSource !== clippedSelection) {
        ghost?.remove();
        ghostSource = clippedSelection;
        ghost = clippedSelection.cloneNode(false);
        ghost.classList.replace("print","layer-ghost");
        ghost.removeAttribute("aria-label");
        ghost.setAttribute("aria-hidden","true");
        registerDrag(ghost,selected.id);
      }
      if (ghost) {
        ghost.hidden = !clippedSelection;
        if (clippedSelection) {
          if (ghost.nextElementSibling !== clippedSelection) area.insertBefore(ghost,clippedSelection);
          ghost.style.setProperty("--ink-color",clippedSelection.style.getPropertyValue("--ink-color"));
          ghost.style.clipPath = TacklePlacement.clipPath(selected.geometry,ratio,clippedCell,true);
          updatePosition(ghost,selected.geometry,ratio);
        }
      }
      // This extra silhouette is only an editor locator. It is never serialized
      // or sent to the print renderer, and cannot intercept drag gestures.
      const selectedMark = selected && marks.get(selected.id);
      if (selectedMark && document.body.classList.contains('canvas-first')) {
        const halo = selectedMark.cloneNode(false);
        halo.classList.replace('print','layer-contrast-halo');
        halo.removeAttribute('role');
        halo.removeAttribute('aria-label');
        halo.removeAttribute('data-art');
        halo.setAttribute('aria-hidden','true');
        area.insertBefore(halo, selectedMark);
      }
      crop.hidden = !clippedSelection;
      crop.textContent = clippedCell ? "Cropped to cell" : "Cropped to print area";
      frame.classList.toggle("layer-selection-cropped",Boolean(clippedSelection));
      alignCaption.textContent = cell ? "Align selected artwork to " + cell.label.toLowerCase() : "Align selected artwork";
      groupCaption.textContent = cell ? "Artwork in this cell" : "All artwork on this side";
      for (const {button, all} of layoutButtons) {
        button.disabled = all ? arrangementLayers(layers, cell).length < 2 : !selected;
      }
    }

    details.addEventListener("toggle", () => {
      if (!details.isConnected) return;
      if (read().record.open !== details.open) {
        commit(record => ({...record, open:details.open}), false);
      }
      paint();
    });
    for (const grip of grips) registerDrag(grip,null,grip.dataset.axis);
    frame.append(...grips);
    area.append(frame);
    const rowActions = document.createElement("div");
    rowActions.className = "layer-row-actions";
    rowActions.append(undo, remove);
    details.append(summary, list, arrangement, rowActions);
    figure.append(controls, details, status);
    figure.editorControls = {list, choices, addArtwork, addText, textControls, textInput, replaceArtwork, createThumbnail, orderControls, directions, cellSize, scale, rotationControls,
      opacityControls, inkControls, arrangement, undo, redo, reset, remove, status, current, limit, updateScope, resetPlacement, rememberLayout, paint};
    paint();
  }

  globalThis.TackleLayerEditor = {mount};
})();

