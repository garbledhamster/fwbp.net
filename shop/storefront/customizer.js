TackleArtworkCatalog.initialize(artwork);
// This internal marker is not listed in the artwork catalog; the editable
// text and its source references live in the layer record.
artwork["designer-text-v1"] = {name:"Text",src:"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E"};
const $ = id => document.getElementById(id);
const artName = key => artwork[key]?.name ?? (key?.startsWith("upload:") ? "Artwork unavailable" : "None");
const productPicker = $("product-picker");
productPicker.onchange = () => run({type:"product",value:productPicker.value});
const productButtons = Object.entries(products).map(([key,product]) => {
  const button = document.createElement("button");
  productPicker.append(new Option(product.name,key));
  button.textContent = product.name;
  button.onclick = () => run({type:"product",value:key});
  $("products").append(button);
  return [key,button];
});
function setInk(mark,art,color) {
  mark.classList.add("logo-print");
  mark.style.setProperty("--decal-image",'url("'+art.src+'")');
  mark.style.setProperty("--ink-color",color);
}
function decal(key,ink="Black",color=inkColors[ink]) {
  const art = artwork[key];
  if (canTint(art)) {
    const mark = document.createElement("span");
    mark.className = "decal";
    mark.setAttribute("aria-hidden","true");
    setInk(mark,art,color);
    const tile = document.createElement("span");
    tile.className = "decal-tile";
    if (["White","Cream","Grey","Gold"].includes(ink)) tile.classList.add("light-decal");
    tile.setAttribute("aria-hidden","true");
    tile.append(mark);
    return tile;
  }
  const icon = art ? new Image() : document.createElement("span");
  icon.className = art ? "decal" : "decal empty";
  icon.setAttribute("aria-hidden", "true");
  if (art) {
    icon.src = art.src;
    if (art.lightInk) icon.classList.add("light-ink");
    icon.alt = "";
  } else {
    icon.append(ShopIcons.create("image-off"));
  }
  return icon;
}
const artworkFields = ["front", "back"].map((side, index) => {
  const menu = $(side);
  const trigger = menu.querySelector("summary");
  trigger.append(ShopIcons.create("chevron-down"));
  const label = $(side + "-label");
  const name = $(side + "-choice");
  const currentSlot = () => printLocations(state)[index].slot;
  const list = menu.querySelector("ul");
  const inkField = document.createElement("label");
  inkField.className = "ink-field";
  const inkLabel = document.createElement("span");
  const inkSelect = document.createElement("select");
  const chip = document.createElement("span");
  chip.className = "ink-chip";
  chip.setAttribute("aria-hidden","true");
  const colorLabel = document.createTextNode("");
  inkLabel.append(chip, colorLabel);
  inkField.append(inkLabel, inkSelect);
  inkSelect.onchange = () => run({type:"ink",slot:currentSlot(),value:inkSelect.value});
  menu.after(inkField);
  const options = ["", ...Object.keys(artwork)].map(key => {
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.append(decal(key), document.createTextNode(artName(key)));
    button.onclick = () => {
      if (key && !TackleArtworkCatalog.list({product:state.product,technique:isEmbroidery(state) ? "embroidery" : "print"}).some(entry => entry.id === key)) return;
      menu.open = false;
      run({type:"art",slot:currentSlot(),value:key});
      $("picker-status").textContent = label.textContent + ": " + artName(key) + " selected.";
      trigger.focus();
    };
    row.append(button);
    list.append(row);
    return {key,button};
  });
  menu.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.open) {
      menu.open = false;
      trigger.focus();
      event.preventDefault();
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const visible = options.filter(({button}) => !button.parentElement.hidden);
    const current = visible.findIndex(({button}) => button === document.activeElement);
    const delta = event.key === "ArrowDown" ? 1 : -1;
    const next = current < 0 ? visible.findIndex(({key}) => key === activeArtwork(state, currentSlot()))
      : (current + delta + visible.length) % visible.length;
    menu.open = true;
    visible[next].button.focus();
  });
  return {menu,trigger,label,name,options,inkField,inkSelect,chip,colorLabel};
});
document.addEventListener("click", event => {
  for (const {menu} of artworkFields) if (!menu.contains(event.target)) menu.open = false;
});
let state=initial();
let cartEdit;
let persistEditor, persistCart;
function run(action) {
  const previous = state;
  state=change(state,action);
  render();
  if (state !== previous) persistEditor?.();
  if (action.type === "swap") $("picker-status").textContent = state === previous
    ? "These layouts do not both fit on the opposite side. Your artwork stayed in place."
    : "Front and back artwork swapped.";
}

function percentLabel(value) {
  return Math.round(value * 10) / 10 + "%";
}

function makeCartButton(label,action,description) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.dataset.cartAction = action;
  button.setAttribute("aria-label",description);
  return button;
}

function cartArtworkProof(item, print) {
  const figure = document.createElement("figure");
  const pane = document.createElement("div");
  pane.className = "cart-proof-area";
  const location = printLocations(item.editor.draft).find(location=>location.label === print.label);
  const context = layerContext(item,print.label,location.slot);
  const color = catalog[item.model].colors[item.color];
  pane.style.aspectRatio = 1 + " / " + context.ratio;
  pane.style.background = color.hex;
  const view = item.editor.canvas.layouts.get(layoutKey(item) + ":" + print.label);
  for (const fill of print.gridSettings?.backgrounds ?? []) {
    const mark = document.createElement("span");
    mark.className = "cart-proof-fill";
    for (const [key,value] of Object.entries({left:fill.x,top:fill.y,width:fill.width,height:fill.height})) {
      mark.style[key] = value + "%";
    }
    mark.style.background = fill.color;
    if (fill.shape === 'circle') mark.style.borderRadius = '50%';
    if (fill.shape === 'diamond') mark.style.clipPath = 'polygon(50% 0%,100% 50%,50% 100%,0% 50%)';
    pane.append(mark);
  }
  for (const layer of renderedLayers(print)) {
    if (!artwork[layer.art]) continue;
    const {x,y,size} = layer.geometry;
    const mark = artworkMark(layer,x,y,size);
    mark.style.height = size / context.ratio + "%";
    mark.style.clipPath = TacklePlacement.clipPath(layer.geometry,context.ratio,TackleCanvas.clipInView(print.label,view,layer.geometry));
    pane.append(mark);
  }
  const caption = document.createElement("figcaption");
  caption.textContent = print.label + " · Approximate placement";
  figure.append(pane,caption);
  return figure;
}

function cartReceipt(item) {
  const productName = products[item.product].name;
  const receipt = document.createElement("li");
  receipt.className = "cart-receipt";
  receipt.dataset.cartItem = item.id;
  const media = document.createElement("div");
  media.className = "cart-item-media";
  const photo = document.createElement("figure");
  photo.className = "cart-item-photo";
  const variantColor = catalog[item.model].colors[item.color];
  const image = new Image();
  image.src = variantColor.sizeImages?.[item.size] ?? variantColor.image;
  image.alt = catalog[item.model].title + " in " + item.color + ", " + item.size;
  const photoCaption = document.createElement("figcaption");
  photoCaption.textContent = "Printful catalog photo";
  image.addEventListener("error",() => {
    image.hidden = true;
    photoCaption.textContent = "Catalog photo unavailable";
  });
  photo.append(image,photoCaption);
  media.append(photo);
  const editing = item.prints.filter(print => renderedLayers(print).length || print.gridSettings?.backgrounds.length);
  const proof = document.createElement("div");
  proof.className = "cart-proof-grid";
  if (item.editor) proof.append(...editing.map(print=>cartArtworkProof(item,print)));
  const copy = document.createElement("div");
  copy.className = "cart-item-copy";

  const heading = document.createElement("h3");
  heading.textContent = productName + " · " + catalog[item.model].name;
  const details = document.createElement("p");
  details.className = "receipt-details muted";
  const variantDetails = [item.color, item.size];
  if (item.mugScale) variantDetails.push(item.mugScale + " artwork");
  details.textContent = variantDetails.filter(Boolean).join(" · ");

  const artSummary = document.createElement("p");
  artSummary.className = "cart-art-summary";
  artSummary.textContent = editing.map(print => print.label + " · " + (printSummary(print) === "None" ? "Cell background" : printSummary(print))).join(" / ");
  const actions = document.createElement("div");
  actions.className = "cart-item-actions";
  const lineLabel = productName + " in " + item.color + ", " + item.size + ", item " + item.id;
  const quantity = document.createElement("div");
  quantity.className = "cart-quantity";
  quantity.setAttribute("role","group");
  quantity.setAttribute("aria-label","Quantity for " + lineLabel);
  const decrement = makeCartButton("−","decrease","Decrease quantity for " + lineLabel);
  decrement.disabled = item.quantity <= 1;
  const increment = makeCartButton("+","increase","Increase quantity for " + lineLabel);
  increment.disabled = item.quantity >= 99;
  const value = document.createElement("span");
  value.textContent = item.quantity;
  quantity.append(decrement,value,increment);
  const edit = makeCartButton("Edit","edit","Edit design for " + lineLabel);
  edit.prepend(ShopIcons.create("pencil"));
  const remove = makeCartButton("Remove","remove","Remove " + lineLabel);
  remove.prepend(ShopIcons.create("trash-2"));
  actions.append(quantity,edit,remove);
  const breakdown = document.createElement("details");
  breakdown.className = "cart-item-details";
  const summary = document.createElement("summary");
  summary.textContent = "Placement details";
  const placements = document.createElement("dl");
  for (const print of item.prints) {
    const location = document.createElement("dt");
    location.textContent = receiptLocation(print);
    const art = document.createElement("dd");
    const layers = renderedLayers(print);
    if (!layers.length && !print.gridSettings?.backgrounds.length) art.textContent = ["None", print.technique].filter(Boolean).join(" · ");
    for (const layer of layers) {
      const design = document.createElement("div");
      design.textContent = [printName(layer), print.technique].filter(Boolean).join(" · ");
      const { x, y, size, height, rotation, opacity } = layer.geometry;
      const dimensions = document.createElement("small");
      dimensions.className = "receipt-geometry muted";
      dimensions.textContent = "Center " + percentLabel(x) + " from left, " + percentLabel(y)
        + " from top · " + (height === undefined ? "Size " + percentLabel(size) + " of box" : "Width " + percentLabel(size)
          + " · Height " + percentLabel(height) + " of guide width") + (rotation ? " · Rotation " + rotation + "°" : "")
        + (opacity === undefined ? "" : " · Opacity " + opacity + "%");
      design.append(dimensions);
      art.append(design);
    }
    const formatting = print.gridSettings;
    if (formatting) {
      const grid = document.createElement("small");
      grid.className = "receipt-geometry muted";
      grid.textContent = [
        formatting.grid.replace("x"," × ") + " grid",
        formatting.gap ? formatting.gap + "% cell gap" : "",
        ...formatting.clipping.map(rule=>(rule.clip ? "Clip artwork in row " : "Allow bleed in row ") + (rule.row + 1)
          + (rule.grid === formatting.grid ? "" : " of " + rule.grid.replace("x"," × ")))
      ].filter(Boolean).join(" · ");
      art.append(grid);
      for (const fill of formatting.backgrounds) {
        const entry = document.createElement("small");
        entry.className = "receipt-geometry muted";
        const swatch = document.createElement("span");
        swatch.className = "ink-chip";
        swatch.style.backgroundColor = fill.color;
        swatch.setAttribute("aria-hidden","true");
        entry.append(swatch, fill.cell + " background " + fill.color.toUpperCase());
        art.append(entry);
      }
    }
    placements.append(location, art);
  }

  breakdown.append(summary,placements);
  copy.append(heading, details, artSummary, actions, breakdown);
  if (proof.childNodes.length) media.append(proof);
  receipt.append(media,copy);
  return receipt;
}
function cartCount() { return state.cart.reduce((total,item)=>total + item.quantity,0); }
function renderCart() {
  const expanded = new Set([...$("cart").querySelectorAll("details[open]")].map(details=>details.closest("li").dataset.cartItem));
  const count = cartCount();
  $("cart").replaceChildren(...state.cart.map(cartReceipt));
  for (const receipt of $("cart").children) receipt.querySelector("details").open = expanded.has(receipt.dataset.cartItem);
  $("cart-empty").hidden = count > 0;
  $("cart-count").textContent = count;
  $("cart-summary").textContent = count ? count + (count === 1 ? " item" : " items") : "";
}
function cartEditorSnapshot() {
  const {cart, nextCartId, ...draft} = state;
  return {draft:structuredClone(draft),canvas:canvasEditor.getDraft()};
}
function restoreCartEditor(snapshot) {
  state = {...structuredClone(snapshot.draft),cart:state.cart,nextCartId:state.nextCartId};
  spinningMug = false;
  canvasEditor.setDraft(snapshot.canvas);
  render();
}
function focusCartLine(id, action = "edit") {
  const line = [...$("cart").children].find(receipt=>Number(receipt.dataset.cartItem) === id);
  const next = line?.querySelector('[data-cart-action="' + action + '"]:not(:disabled)')
    ?? line?.querySelector('[data-cart-action="edit"]') ?? document.querySelector("#canvas-cart-dialog [data-close-dialog]");
  next?.focus({preventScroll:true});
}
function startCartEdit(item) {
  if (!item.editor) return;
  if (item.prints.some(print=>renderedLayers(print).some(layer=>layer.art?.startsWith("upload:") && !artwork[layer.art]))) {
    const status = document.createElement("p");
    status.setAttribute("role","status");
    status.textContent = "A saved image for this item is missing. Upload the artwork again to create a new copy.";
    const row = $("cart").querySelector('[data-cart-item="' + item.id + '"]');
    if (!row?.querySelector('[role="status"]')) row?.append(status);
    return;
  }
  if (!cartEdit) cartEdit = {previous:cartEditorSnapshot()};
  cartEdit.id = item.id;
  cartEdit.returnToEntry = canvasEditor.leaveCart();
  restoreCartEditor(item.editor);
  persistEditor?.();
  $("customizer").focus({preventScroll:true});
}
function finishCartEdit() {
  const {id,previous,returnToEntry} = cartEdit;
  cartEdit = null;
  restoreCartEditor(previous);
  persistEditor?.();
  renderCart();
  canvasEditor.openCart(returnToEntry);
  focusCartLine(id);
}
$("cart").addEventListener("click",event => {
  const button = event.target.closest("[data-cart-action]");
  if (!button) return;
  const id = Number(button.closest("li").dataset.cartItem);
  const index = state.cart.findIndex(item=>item.id === id);
  const item = state.cart[index];
  if (!item) return;
  const action = button.dataset.cartAction;
  if (action === "edit") { startCartEdit(item); return; }
  state = change(state, action === "remove" ? {type:"cart-remove",id}
    : {type:"cart-quantity",id,delta:action === "increase" ? 1 : -1});
  renderCart();
  persistCart?.();
  if (action === "remove") focusCartLine(state.cart[index]?.id ?? state.cart.at(-1)?.id);
  else focusCartLine(id,action);
});
$("cancel-cart-edit").addEventListener("click",finishCartEdit);

// Coordinates for the labeled placement guides. Printful photos are kept separate
// when their camera angle or the missing reverse view would misrepresent placement.
$("model").onchange = event => run({type:"model",value:Number(event.target.value)});
$("mug-scale").onchange = event => run({type:"mug-scale",value:event.target.value});
$("product-color").onchange = event => run({type:"color",value:event.target.value});
$("size").onchange = event => run({type:"size",value:event.target.value});
const frontGuides = {
  100:[50,47,42], 206:[50,44,36], 252:[50,44,39], 99:[50,45,42],
  266:[50,68,21], 81:[50,66,22], 637:[50,69,20],
  15004:[50,56,21], 15005:[50,56,21], 20175:[50,59,23]
};
const textImages = new Map();
let printFontLoaded = false;
const printFontReady = document.fonts.load("900 16px TacklePrintFont").then(() => { printFontLoaded = true; });
function sizeLettering(canvas,{size,height = size}) {
  const scale = 1000 / Math.max(size,height);
  const width = Math.max(1,Math.round(size * scale));
  const pixels = Math.max(1,Math.round(height * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== pixels) canvas.height = pixels;
}
function updateArtworkInk(mark,print) {
  if (print.kind === "text") {
    mark.currentTextLayer = print;
    if (!printFontLoaded) {
      printFontReady.then(() => updateArtworkInk(mark,mark.currentTextLayer));
      return;
    }
    sizeLettering(mark,print.geometry);
    mark.style.objectFit = "fill";
    const ctx = mark.getContext("2d");
    const images = {};
    for (const range of print.artRanges ?? []) {
      const source = artwork[range.art]?.src;
      if (!source) continue;
      if (!textImages.has(source)) {
        const image = new Image();
        image.src = source;
        textImages.set(source,image);
      }
      const image = textImages.get(source);
      if (image.complete && image.naturalWidth) images[range.art] = image;
      else image.addEventListener("load", () => updateArtworkInk(mark,mark.currentTextLayer), {once:true});
    }
    ctx.clearRect(0,0,mark.width,mark.height);
    const style = {...print.style,color:print.tint ?? print.style?.color ?? "#ffffff"};
    const readyRanges = (print.artRanges ?? []).filter(range => images[range.art]);
    if (globalThis.TacklePrintText) TacklePrintText.draw(ctx,{text:print.text,style,artRanges:readyRanges,artImages:images},mark.width,mark.height);
    else { ctx.fillStyle = style.color; ctx.font = "bold 80px sans-serif"; ctx.textAlign = "center"; ctx.fillText(print.text,mark.width/2,mark.height/2,mark.width); }
    mark.setAttribute("role","img");
    mark.setAttribute("aria-label",print.text || "Text");
    return;
  }
  const art = artwork[print.art];
  if (!art) return;
  const color = print.tint || (print.thread ? threadColors[print.thread][1] : inkColors[print.ink]);
  if (color) {
    mark.style.background = "";
    setInk(mark,art,color);
  } else {
    mark.classList.remove("logo-print");
    mark.style.mask = "none";
    mark.style.background = 'url("' + art.src + '") center / contain no-repeat';
  }
  if (color) mark.style.mask = "";
  mark.setAttribute("role","img");
  mark.setAttribute("aria-label",(print.tint || print.thread || print.ink || "Original") + " " + art.name);
}
function artworkMark(print, x, y, size) {
  if (!print.art) return null;
  const mark = document.createElement(print.kind === "text" ? "canvas" : "span");
  mark.className = "print";
  updateArtworkInk(mark,print);
  for (const [key,value] of Object.entries({x,y,size})) mark.style.setProperty("--"+key,value+"%");
  if (print.geometry?.height) mark.style.setProperty("--art-stretch",print.geometry.height / print.geometry.size);
  mark.style.setProperty("--rotation",(print.geometry?.rotation ?? 0) + "deg");
  mark.style.setProperty("--opacity",(print.geometry?.opacity ?? 100) / 100);
  return mark;
}
function guideScene(className, x, y, width, height) {
  const scene = document.createElement("div");
  scene.className = "scene guide-scene " + className;
  const area = document.createElement("div");
  area.className = "guide-area";
  for (const [key,value] of Object.entries({x,y,"guide-width":width,"guide-height":height})) {
    area.style.setProperty("--"+key,value+"%");
  }
  scene.append(area);
  return scene;
}
function placementFigure(print, index, garment) {
  const front = index === 0;
  const {slot, name} = printLocations(state)[index];
  const context = layerContext(state,print.label,slot);
  const mugWrap = state.product === "mug";
  const hatPanel = state.product === "hat" && slot !== "primary";
  const photoGuide = !garment && !mugWrap && !hatPanel && (frontGuides[variant(state)] ?? frontGuides[state.model]);
  const [x,y,size] = garment
    ? front ? [50,hasLargeBellaFront(state) ? 52 : 49,hasLargeBellaFront(state) ? 47 : state.model === 71 ? 36 : 40] : [50,45,45]
    : mugWrap ? [50,50,100] : hatPanel ? [50,55,26] : photoGuide || [50,50,62];
  const wideSticker = state.product === "sticker" && state.size.startsWith("15");
  const figure = document.createElement("figure");
  figure.dataset.placement = print.label;
  if (name) figure.dataset.panelName = name;
  figure.toggleAttribute("data-mug-wrap",mugWrap);
  figure.toggleAttribute("data-embroidery",isEmbroidery(state));
  const scene = guideScene(state.product === "sticker" ? "sticker-guide" : "",x,y,wideSticker ? 80 : size,wideSticker ? 20 : size * context.ratio);
  const {hex} = catalog[state.model].colors[state.color];
  scene.toggleAttribute("data-dark-product", darkGarment(hex));
  scene.style.transformOrigin = x + "% " + y + "%";
  if (mugWrap) {
    scene.style.setProperty("--wrap-ratio",context.ratio);
    scene.style.setProperty("--wrap-color",hex);
    const edges = document.createElement("div");
    edges.className = "wrap-edges";
    for (const endpoint of ["Start of wrap","End of wrap"]) {
      const edge = document.createElement("span");
      edge.textContent = endpoint;
      edges.append(edge);
    }
    scene.append(edges);
  }
  if (hatPanel) {
    const profile = document.createElement("canvas");
    profile.className = "canvas-blank hat-panel-profile";
    profile.width = profile.height = 500;
    profile.setAttribute("aria-hidden","true");
    TackleProductView.drawHatPanel(profile,slot,hex);
    scene.prepend(profile);
  }
  if (garment) {
    const silhouette = document.createElement("span");
    silhouette.className = "garment-guide";
    silhouette.style.backgroundColor = hex;
    if (state.product !== "tee") silhouette.classList.add("long-sleeve");
    if (front && state.product === "hoodie") silhouette.classList.add("zip");
    scene.prepend(silhouette);
    if (state.product === "tee") {
      const blank = new Image();
      blank.className = "canvas-blank";
      blank.alt = "";
      const file = front ? "assets/blanks/canvas-tee-front.webp" : "assets/blanks/canvas-tee-back.webp";
      const tint = document.createElement("span");
      tint.className = "canvas-blank-tint";
      tint.style.setProperty("--shirt-mask", 'url("' + file + '")');
      tint.style.setProperty("--shirt-color", hex);
      tint.hidden = true;
      blank.addEventListener("load", () => {
        silhouette.hidden = true;
        tint.hidden = state.color === "White";
      });
      blank.addEventListener("error", () => { blank.remove(); tint.remove(); });
      blank.src = file;
      scene.querySelector(".guide-area").before(blank,tint);
    }
  } else if (photoGuide) {
    const color = catalog[state.model].colors[state.color];
    const photo = new Image();
    photo.className = "canvas-blank canvas-placement-photo";
    photo.alt = "";
    photo.addEventListener("error", () => {
      photo.remove();
      caption.append(" · photo unavailable");
    });
    photo.src = color.sizeImages?.[state.size] ?? color.image;
    scene.prepend(photo);
  }
  const caption = document.createElement("figcaption");
  const mode = document.createElement("span");
  mode.className = "canvas-guide-mode";
  mode.textContent = print.label;
  let dimensions = context.front && state.model === 71
    ? hasLargeBellaFront(state) ? " · 15 × 18 in" : " · 11.5 × 13.8 in" : "";
  if (state.product === "hat") {
    const fronts = {100:"6.3 × 2.56",206:"5.5 × 2",252:"5.9 × 2",99:"6.3 × 2.56"};
    dimensions = " · " + (hatPanel ? "2 × 1" : fronts[state.model]) + " in";
  }
  const crop = document.createElement("span");
  crop.className = "canvas-clip-status";
  crop.hidden = true;
  const detail = mugWrap ? "Approximate wrap · Handle stays blank" : dimensions + " · Approximate placement";
  caption.append(mode, mugWrap ? " · " + detail : detail);
  const backgroundNote = document.createElement('span');
  backgroundNote.className = 'canvas-background-note';
  backgroundNote.textContent = 'Editor background · does not print';
  caption.append(backgroundNote);
  const sceneWindow = document.createElement("div");
  sceneWindow.className = "canvas-scene-window";
  sceneWindow.append(scene,crop);
  figure.append(sceneWindow,caption);
  const choices = TackleArtworkCatalog.list({product:state.product,technique:isEmbroidery(state) ? "embroidery" : "print"})
    .map(entry => ({value:entry.id,label:entry.name,category:entry.category}));
  TackleLayerEditor.mount({
    figure, area:scene.querySelector(".guide-area"), context, choices, createMark:artworkMark, updateMarkInk:updateArtworkInk, artSource:key => artwork[key]?.src, name:artName, crop,
    createThumbnail:key => {
      const image = new Image();
      image.src = artwork[key].src;
      image.alt = "";
      return image;
    },
    read:() => ({layers:renderedLayers(printAt(state,context.label,slot)), record:layerRecord(state,context)}),
    defaults:id => layerGeometry(state,context,id),
    getCell:() => canvasEditor.getCell(context.label),
    getArtworkCell:geometry => canvasEditor.getArtworkCell(context.label,geometry),
    getPalette:key => canTint(artwork[key]) ? isEmbroidery(state)
      ? {label:"Thread color",options:Object.keys(threadColors)}
      : {label:artwork[key].shape ? "Shape color" : "Logo color",options:Object.keys(inkColors)} : null,
    getClip:geometry => canvasEditor.getClip(layoutKey(state),context.label,geometry),
    getLayout:() => canvasEditor.getLayout(),
    setLayout:view => canvasEditor.setLayout(view),
    parentCells:() => canvasEditor.parentCells(),
    selectParentCell:value => canvasEditor.selectParentCell(value),
    commit:(edit, remember = true) => {
      const oldBase = layerRecord(state,context).baseArt;
      state = editLayerRecord(state,context,edit,remember);
      if (!garment) refreshPhotoArtwork();
      const prints = positions(state);
      if (!garment) updateLayerPhotoCaption(prints[0]);
      if (oldBase !== layerRecord(state,context).baseArt) renderArtworkOptions(printLocations(state),prints,garment);
      renderPreviewLocations(prints);
      renderSummary(products[state.product],prints);
      persistEditor?.();
    }
  });
  return figure;
}
function refreshPhotoArtwork() {
  const scene = $("product-photo").querySelector(".scene");
  const image = scene?.querySelector("img.catalog-photo");
  if (!image || image.hidden || state.product === "mug") return;
  const print = positions(state)[0];
  scene.querySelectorAll(".print, .grid-photo-fill").forEach(mark => mark.remove());
  const box = frontGuides[variant(state)] ?? frontGuides[state.model];
  if (!box) return;
  const [x,y,extent] = box;
  const ratio = layerContext(state,print.label,"primary")?.ratio ?? 1;
  const {backgrounds = []} = canvasEditor.getFormatting(layoutKey(state),print.label) ?? {};
  for (const fill of backgrounds) {
    const tile = document.createElement("span");
    tile.className = "grid-photo-fill";
    tile.hidden = !image.complete || !image.naturalWidth;
    tile.setAttribute("aria-hidden","true");
    tile.style.backgroundColor = fill.color;
    if (fill.shape === 'circle') tile.style.borderRadius = '50%';
    if (fill.shape === 'diamond') tile.style.clipPath = 'polygon(50% 0%,100% 50%,50% 100%,0% 50%)';
    tile.style.left = x + (fill.x - 50) * extent / 100 + "%";
    tile.style.top = y + (fill.y - 50) * extent * ratio / 100 + "%";
    tile.style.width = fill.width * extent / 100 + "%";
    tile.style.height = fill.height * extent * ratio / 100 + "%";
    scene.append(tile);
  }
  for (const layer of renderedLayers(print)) {
    const {geometry} = layer;
    const mark = artworkMark(layer,x+(geometry.x-50)*extent/100,
      y+(geometry.y-50)*extent*ratio/100,extent*geometry.size/100);
    mark.style.clipPath = TacklePlacement.clipPath(geometry,ratio,canvasEditor.getClip(layoutKey(state),print.label,geometry));
    mark.hidden = !image.complete || !image.naturalWidth;
    scene.append(mark);
  }
}
const receiptLocation = print => print.label;
function updateLayerPhotoCaption(print) {
  const containsArt = state.product !== "mug" && (renderedLayers(print).length > 0
    || canvasEditor.getFormatting(layoutKey(state),print.label)?.backgrounds.length > 0);
  $("photo-note").hidden = !containsArt;
  $("product-photo-caption").textContent = state.color + " · " + state.size
    + (containsArt ? " · placement preview" : " · Printful catalog photo");
}
function renderPreviewLocations(prints) {
  $("preview-locations").replaceChildren(...prints.map(print => {
    const entry = document.createElement("div");
    entry.className = "preview-location";
    const heading = document.createElement("span");
    heading.className = "preview-location-label";
    heading.textContent = receiptLocation(print);
    const value = document.createElement("span");
    value.className = "preview-location-value";
    const first = renderedLayers(print)[0];
    if (first) value.append(decal(first.art, first.thread || first.ink, first.thread ? threadColors[first.thread][1] : inkColors[first.ink]));
    value.append(document.createTextNode(printSummary(print)));
    entry.append(heading,value);
    return entry;
  }));
}
function renderPhotos(product, prints) {
  const model = catalog[state.model];
  const color = model.colors[state.color];
  const variantId = variant(state);
  const selectedPhoto = $("product-photo");
  const caption = $("product-photo-caption");
  const garment = Boolean(product.back);
  const sticker = state.product === "sticker";
  $("placement-guide").hidden = false;
  $("catalog-photo-note").hidden = !garment;
  renderPreviewLocations(prints);
  $("photo-note").hidden = garment || sticker || !renderedLayers(prints[0]).length;
  selectedPhoto.classList.toggle("catalog-only", garment);
  caption.textContent = sticker ? "Kiss-cut sticker · " + state.size
    : state.color + " · " + state.size + (garment || !renderedLayers(prints[0]).length ? " · Printful catalog photo" : " · placement preview");
  if (sticker) {
    const wide = state.size.startsWith("15");
    const scene = guideScene("sticker-guide",50,50,80,wide ? 20 : 80);
    // The drawing shows the base sticker shape. Its adjustable artwork is below.
    selectedPhoto.replaceChildren(scene);
    caption.textContent += " · artwork area guide";
  } else {
    const src = color.sizeImages?.[state.size] ?? color.image;
    let scene = selectedPhoto.querySelector(".scene");
    let image = scene?.querySelector("img.catalog-photo");
    if (!image || image.getAttribute("src") !== src) {
      scene = document.createElement("div");
      scene.className = "scene";
      image = new Image();
      image.className = "catalog-photo";
      const status = document.createElement("p");
      status.className = "photo-status";
      status.textContent = "Loading product photo…";
      status.setAttribute("role","status");
      scene.append(image,status);
      image.addEventListener("load", () => {
        status.hidden = true;
        scene.querySelectorAll(".print, .grid-photo-fill").forEach(mark => { mark.hidden = false; });
      });
      image.addEventListener("error", () => {
        image.hidden = true;
        status.textContent = "Photo unavailable for this variant.";
        scene.querySelectorAll(".print, .grid-photo-fill").forEach(mark => { mark.hidden = true; });
      });
      image.src = src;
      selectedPhoto.replaceChildren(scene);
    }
    image.alt = model.title + " in " + state.color + ", " + state.size;
    if (!garment) {
      refreshPhotoArtwork();
      updateLayerPhotoCaption(prints[0]);
    }
  }
  $("figures").replaceChildren(...prints.map((print,index)=>placementFigure(print,index,garment)));
}
const printName = print => artName(print.art)
  + (print.thread ? " (" + print.thread + " thread)" : print.ink ? " (" + print.ink + ")" : "");
const printSummary = print => print.layers ? print.layers.map(printName).join(", ") : printName(print);
function renderVariants() {
  const product = catalog[state.model];
  const model = $("model");
  $("model-field").hidden = models[state.product].length < 2;
  if (model.dataset.product !== state.product) {
    model.dataset.product = state.product;
    model.replaceChildren(...models[state.product].map(id=>new Option(catalog[id].name,id)));
  }
  model.value = state.model;
  $("mug-scale-field").hidden = state.product !== "mug";
  $("mug-scale").value = state.mugScale;
  const swatches = $("swatches");
  if (swatches.dataset.model !== String(state.model)) {
    swatches.dataset.model = state.model;
    $("product-color").replaceChildren(...Object.keys(product.colors).map(name=>new Option(name,name)));
    swatches.replaceChildren(...Object.entries(product.colors).map(([name,color]) => {
      const button = document.createElement("span");
      button.className = "swatch";
      button.dataset.color = name;
      button.title = name;
      const chip = document.createElement("span");
      TackleProductPicker.applySwatch(chip,color,name);
      button.append(chip);
      button.onclick = () => run({type:"color",value:name});
      return button;
    }));
  }
  for (const button of swatches.children) button.setAttribute("aria-pressed",String(button.dataset.color===state.color));
  $("product-color").value = state.color;
  $("size").replaceChildren(...sizesFor(state.model,state.color).map(size=>new Option(size,size)));
  $("size").value = state.size;
  const technique = isEmbroidery(state) ? " · Standard flat embroidery" : "";
  const panel = state.product === "hat"
    ? state.model === 100 ? " · Single front panel" : " · Center seam"
    : "";
  $("catalog-note").textContent = product.title + technique + panel;
  const artworkNote = $("artwork-note");
  artworkNote.hidden = !isEmbroidery(state);
  artworkNote.textContent = state.product === "hat" && state.model !== 100
    ? "Choose a logo for flat embroidery. Check the center seam on a Printful proof."
    : "Choose a logo for flat embroidery. Check stitch detail on a Printful proof.";
}
function render() {
  const product=products[state.product], apparel=product.back;
  const locations = printLocations(state);
  const prints = positions(state, locations);
  renderVariants();
  for(const [key,button] of productButtons)button.setAttribute("aria-pressed",String(key===state.product));
  productPicker.value = state.product;
  $("customizer-layout").dataset.single = String(!apparel);
  $("artwork-fields").dataset.single = String(!apparel);
  productSelector.update(state);
  $("back-field").hidden = !apparel;
  if (!apparel) $("back").open = false;
  renderArtworkOptions(locations,prints,apparel);
  $("swap").hidden=!apparel;
  renderPhotos(product, prints);
  renderSummary(product,prints);
  updateMugView();
  canvasEditor.render({
    productKey: state.product,
    layoutProduct: layoutKey(state),
    title: state.product === "hat" ? catalog[state.model].name : catalog[state.model].title.split(" | ").at(-1),
    variantLabel: state.color + " · " + state.size,
    prints,
  });
}
function renderArtworkOptions(locations, prints, apparel) {
  locations.slice(0,apparel ? 2 : 1).forEach(({label: location, slot}, index) => {
    const {label,trigger,name,options,inkField,inkSelect,chip,colorLabel} = artworkFields[index];
    const embroidery = isEmbroidery(state);
    label.textContent = apparel ? location : "Primary · " + location;
    const colorTitle = embroidery ? "Thread color" : "Logo color";
    colorLabel.data = " " + colorTitle + (renderedLayers(prints[index]).length > 1 ? " · all logos here" : "");
    inkSelect.setAttribute("aria-label", (apparel ? location : "Primary") + " " + colorTitle.toLowerCase());
    const palette = embroidery ? threadColors : inkColors;
    if (inkSelect.dataset.palette !== colorTitle) {
      inkSelect.replaceChildren(...Object.keys(palette).map(color => new Option(color,color)));
      inkSelect.dataset.palette = colorTitle;
    }
    const key = prints[index].art;
    const ink = embroidery ? state.thread : state[slot+"Ink"];
    const color = embroidery ? threadColors[ink][1] : inkColors[ink];
    name.textContent = artName(key);
    trigger.querySelector(".decal-tile, .decal")?.remove();
    trigger.prepend(decal(key,ink,color));
    inkField.hidden = !renderedLayers(prints[index]).some(layer=>artwork[layer.art]?.logo);
    inkSelect.value = ink;
    chip.style.background = color;
    const available = new Set(TackleArtworkCatalog.list({product:state.product,technique:embroidery ? "embroidery" : "print"}).map(entry => entry.id));
    for (const option of options) {
      option.button.parentElement.hidden = Boolean(option.key && !available.has(option.key));
      option.button.setAttribute("aria-pressed", String(option.key === key));
    }
  });
}
// Stock SVGs are shipped as vector artwork; customer uploads are always measured as rasters.
const qualitySources = new Map();
function qualitySource(key) {
  const art = artwork[key];
  if (!art?.src) return null;
  if (!art.privateUpload && (art.src.startsWith("data:image/svg+xml") || /\.svg(?:[?#]|$)/i.test(art.src))) return {vector:true};
  let item = qualitySources.get(art.src);
  if (!item) {
    item = {};
    qualitySources.set(art.src,item);
    const image = new Image();
    image.onload = () => { item.width = image.naturalWidth; item.height = image.naturalHeight; renderSummary(products[state.product],positions(state)); };
    image.onerror = () => { item.failed = true; renderSummary(products[state.product],positions(state)); };
    image.src = art.src;
  }
  return item;
}
let printFontLoad;
function assessLetterArt(productVariant,print,layer) {
  const plane = TacklePrintQuality.template(productVariant,print.label);
  const textResult = {label:print.label,name:"Lettering",status:plane ? "vector" : "unverified"};
  if (!plane || !layer.artRanges?.length) return [textResult];
  const raster = layer.artRanges.map(range=>({range,source:qualitySource(range.art)})).filter(item=>!item.source?.vector);
  if (!raster.length) return [textResult];
  if (![...document.fonts].some(font=>font.family==="TacklePrintFont" && font.status==="loaded")) {
    printFontLoad ??= printFontReady.then(()=>renderSummary(products[state.product],positions(state))).catch(()=>{});
    return [{...textResult,status:"unverified"}];
  }
  const ready = raster.filter(item=>item.source?.width && item.source?.height);
  const missing = raster.length - ready.length;
  const pixels = plane.width * TacklePrintQuality.minDpi / 100;
  const {size,height = size} = layer.geometry;
  const ctx = document.createElement("canvas").getContext("2d");
  try {
    const measured = TacklePrintText.sourceDpi(ctx,{
      text:layer.text, style:layer.style, artRanges:ready.map(item=>item.range),
      artImages:Object.fromEntries(ready.map(item=>[item.range.art,item.source]))
    },size * pixels,height * pixels,TacklePrintQuality.minDpi);
    return [
      ...(missing ? [{...textResult,status:"unverified"}] : []),
      ...measured.map(r=>({label:print.label,name:artName(r.art)+" inside letters",
        status:r.dpi < TacklePrintQuality.minDpi ? "low" : "adequate",dpi:r.dpi}))
    ];
  } catch {
    return [{...textResult,status:"unverified"}];
  }
}
function renderPrintQuality(prints) {
  const layers = prints.flatMap(print => renderedLayers(print).map(layer => ({print,layer})));
  const note = $("print-quality");
  note.hidden = !layers.length;
  if (!layers.length) return;
  const productVariant = variant(state);
  const results = layers.flatMap(({print,layer}) => layer.kind === "text" ? assessLetterArt(productVariant,print,layer) : [{
    label:print.label,name:artName(layer.art),
    ...TacklePrintQuality.assess({variant:productVariant,placement:print.label,source:qualitySource(layer.art),geometry:layer.geometry,embroidery:isEmbroidery(state)})
  }]);
  const low = results.filter(result => result.status === "low");
  const unknown = results.some(result => result.status === "unverified");
  note.parentElement.querySelector("summary").textContent = low.length ? "Low resolution" : unknown ? "Review print" : "Print quality ✓";
  if (low.length) {
    note.textContent = "Print resolution may be below 200 dpi: " + low.map(result => result.label + " · " + result.name + " (about " + Math.floor(result.dpi) + " dpi)").join(", ") + ". Shrink the artwork or use a larger original. You can still preview or request review." + (unknown ? " Other placements still need a production template check." : "") + " The editor is a guide; final print size must be verified.";
  } else if (unknown) {
    note.textContent = "Print resolution cannot yet be verified for every placement. You can preview or request review; a production template and source check are needed before printing.";
  } else {
    note.textContent = "Artwork meets the 200 dpi guide at this size, or is vector. The editor is approximate; final print size and files must be verified before printing.";
  }
}
function renderSummary(product, prints) {
  renderPrintQuality(prints);
  $("summary").replaceChildren(...[["Product",product.name],...(models[state.product].length>1?[["Style",catalog[state.model].name]]:[]),["Color",state.color],["Size",state.size],...(state.product==="mug"?[["Artwork size",state.mugScale]]:[]),...prints.map(p=>[receiptLocation(p),printSummary(p)])].flatMap(([label,value])=>{
    const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=label;dd.textContent=value;return [dt,dd];
  }));
  const enabled = canAdd(state,formattedPrints(prints));
  $("add").disabled = !enabled;
  $("cart-edit-bar").hidden = !cartEdit;
  document.querySelector(".cart-toggle").setAttribute("aria-disabled",String(Boolean(cartEdit)));
  $("cart-add-label").textContent = cartEdit ? "Save to preview cart" : "Add to preview cart";
  $("notice").textContent = enabled ? "" : "Add artwork or a background to preview this item.";
}
$("swap").onclick=()=>run({type:"swap"});
function formattedPrints(prints = positions(state)) {
  return prints.map(print => {
    const gridSettings = canvasEditor.getFormatting(layoutKey(state),print.label);
    const copyVersion = layer => {
      const artworkVersion = TackleArtworkCatalog.versionFor(layer.art);
      return artworkVersion == null ? layer : {...layer,artworkVersion};
    };
    return {...copyVersion(print),...(print.layers ? {layers:print.layers.map(copyVersion)} : {}),...(gridSettings ? {gridSettings} : {})};
  });
}
function layoutChanged() {
  updateMugView();
  const product = products[state.product];
  const prints = positions(state);
  if (!product.back && state.product !== "sticker") {
    refreshPhotoArtwork();
    updateLayerPhotoCaption(prints[0]);
  }
  renderSummary(product,prints);
  persistEditor?.();
}
$("add").onclick = () => {
  const previous = state;
  state = change(state,{type:cartEdit ? "update-cart-item" : "add",id:cartEdit?.id,prints:formattedPrints(),editor:cartEditorSnapshot()});
  if (state === previous) return;
  ensureBrowsingHistory();
  persistCart?.();
  if (cartEdit) { finishCartEdit(); return; }
  renderCart();
  const item = state.cart.at(-1);
  const designNames = item.prints.flatMap(print=>renderedLayers(print).map(layer=>artName(layer.art)));
  const designs = [...new Set(designNames)].join(" and ") || "Cell background";
  const count = cartCount();
  $("notice").textContent = "Added to the preview cart. " + designs + " on " + products[item.product].name
    + ". " + count + (count === 1 ? " item" : " items") + " in the cart.";
};
const design = new URLSearchParams(location.search).get("design");
if (TackleArtworkCatalog.list({product:state.product,technique:"print"}).some(entry => entry.id === design)) {
  state = change(state,{type:"art",slot:"primary",value:design});
} else if (design?.startsWith("bryan-christmas-")) {
  $("season-link-notice").hidden = false;
  $("season-link-notice").textContent = "Christmas Bryan artwork is unavailable. Open Add Artwork to choose a different design.";
}
const previousIdeaDrafts = new Map();
const ideaKey = () => state.product + ":" + state.model;
const ideaFields = ["primarySide","primaryInk","secondaryInk","thread"];
const ideaKeys = () => printLocations(state).map(({label,slot}) => layerContext(state,label,slot).key);

function useIdea(idea) {
  const fields = Object.fromEntries(ideaFields.map(field => [field,state[field]]));
  const records = Object.fromEntries(ideaKeys().map(key => [key,state.layerRecords[key]]));
  const sides = printLocations(state).map(({label})=>label);
  const layouts = canvasEditor.captureLayouts(layoutKey(state),sides);
  previousIdeaDrafts.set(ideaKey(),{fields,records,layouts});
  canvasEditor.applyIdeaLayouts(layoutKey(state),sides,ideaLayoutsFor(state,idea));
  state = ideaState(state,idea);
  spinningMug = false;
  canvasEditor.finishIdea(positions(state).find(print => renderedLayers(print).length)?.label);
  render();
  persistEditor?.();
  $("canvas-layer-feedback").textContent = idea.name + " applied.";
}

$("canvas-restore-design").addEventListener("click", () => {
  const key = ideaKey();
  const draft = previousIdeaDrafts.get(key);
  if (!draft) return;
  const records = {...state.layerRecords};
  for (const [id,previous] of Object.entries(draft.records)) {
    if (previous) records[id] = previous;
    else delete records[id];
  }
  previousIdeaDrafts.delete(key);
  state = {...state,...draft.fields,layerRecords:records};
  spinningMug = false;
  canvasEditor.restoreLayouts(layoutKey(state),draft.layouts);
  canvasEditor.finishIdea(positions(state).find(print => renderedLayers(print).length)?.label);
  render();
  persistEditor?.();
  $("canvas-layer-feedback").textContent = "Previous design restored.";
});

function ideaPreview(idea) {
  const next = ideaState(state,idea);
  const layouts = ideaLayoutsFor(next,idea);
  const group = document.createElement("span");
  group.className = "design-idea-preview";
  group.setAttribute("aria-hidden","true");
  group.style.setProperty("--idea-color",catalog[state.model].colors[state.color].hex);
  for (const {label,slot} of printLocations(next)) {
    const context = layerContext(next,label,slot);
    const art = renderedLayers(printAt(next,label,slot));
    if (!art.length) continue;
    const panel = document.createElement("span");
    panel.className = "design-idea-panel";
    const stage = document.createElement("span");
    stage.className = "design-idea-stage";
    stage.style.setProperty("--idea-ratio",context.ratio);
    const getClip = TackleCanvas.ideaClip(label,layouts[label]);
    for (const layer of art) {
      const {x,y,size} = layer.geometry;
      const mark = artworkMark(layer,x,y,size);
      mark.style.height = size / context.ratio + "%";
      mark.style.clipPath = TacklePlacement.clipPath(layer.geometry,context.ratio,getClip(layer.geometry));
      stage.append(mark);
    }
    const side = document.createElement("span");
    side.className = "design-idea-side";
    side.textContent = label;
    panel.append(stage,side);
    group.append(panel);
  }
  return group;
}

function renderIdeas() {
  $("canvas-ideas-product").textContent = products[state.product].name + " · Select a design to edit";
  $("canvas-restore-design").hidden = !previousIdeaDrafts.has(ideaKey());
  const cards = designIdeas[state.product].map(idea => {
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label","Use " + idea.name);
    const title = document.createElement("strong");
    title.textContent = idea.name;
    const detail = document.createElement("small");
    const graphics = [...new Set(Object.values(idea.panels).flat().map(([art]) => artName(art)))];
    detail.textContent = (idea.layouts ? ["Three columns", ...graphics] : graphics).join(" · ");
    const action = document.createElement("span");
    action.className = "design-idea-action";
    action.textContent = "Use design";
    button.append(ideaPreview(idea),title,detail,action);
    button.addEventListener("click",() => useIdea(idea));
    row.append(button);
    return row;
  });
  $("canvas-idea-list").replaceChildren(...cards);
}
let spinningMug = false;
const mugView = $("mug-view");
const mugPreview = TackleProductView.createMug($("mug-spin-canvas"),$("mug-rotation"));
let mugViewRequest = 0;
async function updateMugView() {
  const request = ++mugViewRequest;
  const mug = state.product === "mug";
  if (!mug) spinningMug = false;
  $("mug-view-switch").hidden = !mug;
  $("mug-spin").hidden = !spinningMug;
  $("figures").hidden = spinningMug;
  $("canvas-editor-bar").hidden = spinningMug;
  mugView.setAttribute("aria-expanded",String(spinningMug));
  $("mug-view-label").textContent = spinningMug ? "Edit wrap" : "Spin mug";
  if (!spinningMug) return;
  const print = positions(state)[0];
  const grid = canvasEditor.getFormatting(layoutKey(state),print.label);
  const layers = await Promise.all(renderedLayers(print).map(async layer => {
    let src = artwork[layer.art]?.src;
    if (layer.kind === "text") {
      await printFontReady;
      const artImages = {};
      for (const range of layer.artRanges ?? []) {
        const source = artwork[range.art]?.src;
        if (!source) throw Error("Letter artwork is unavailable.");
        const image = new Image(); image.src = source;
        await image.decode(); artImages[range.art] = image;
      }
      const canvas = document.createElement("canvas");
      sizeLettering(canvas,layer.geometry);
      TacklePrintText.draw(canvas.getContext("2d"),{...layer,style:{...layer.style,color:layer.tint ?? layer.style?.color ?? "#ffffff"},artImages},canvas.width,canvas.height);
      src = canvas.toDataURL();
    }
    return {src,geometry:layer.geometry,preSized:layer.kind === "text",
      ink:layer.kind === "text" ? null : (layer.tint ?? inkColors[layer.ink]),clip:canvasEditor.getClip(layoutKey(state),print.label,layer.geometry)};
  })).catch(() => null);
  if (request !== mugViewRequest || !spinningMug) return;
  if (!layers) { $("mug-view-label").textContent = "Preview unavailable · Edit wrap"; return; }
  mugPreview.refresh({
    area:mugSizes[variant(state)],color:state.color,backgrounds:grid?.backgrounds ?? [],
    layers
  });
}
mugView.addEventListener("click",() => {
  spinningMug = !spinningMug;
  if (spinningMug) canvasEditor.closePanel();
  updateMugView();
});

function sideThread(label) {
  const location = printLocations(state).find(location => location.label === label);
  if (!location || !extraHatPanels[location.slot]) return null;
  return {
    current:threadFor(state,location.slot),
    options:Object.keys(threadColors),
    set:value => run({type:"ink",slot:location.slot,value})
  };
}

const canvasEditor = TackleCanvas.create({name:artName, layers:renderedLayers, renderIdeas, layoutChanged, sideThread, sideChanged:()=>persistEditor?.()});
window.TacklePrivateArtwork = {add: (id,asset) => canvasEditor.addPrivateArtwork(id,asset), register: (id,asset) => canvasEditor.registerPrivateArtwork(id,asset)};
const productSelector = TackleProductPicker.mount({productSelect:productPicker,modelSelect:$("model"),catalog,models});
render();
renderCart();

// Keep a shopping trip in this document's memory. Reloading or leaving the
// shop still clears the public preview; private artwork never enters storage.
const freshEditor = cartEditorSnapshot();
const browsingDrafts = new Map();
const browsingUrls = new Map();
const editorUrl = new URL(location.href);
const shelfUrl = new URL('index.html#merch', editorUrl);
let browsingStarted = false, browsingId = 0, browsingShelf;
const shelfInert = new Map();

function setShelfVisible(visible) {
  if (!browsingShelf) return;
  if (visible && !browsingShelf.open) browsingShelf.showModal();
  if (!visible && browsingShelf.open) browsingShelf.close();
  for (const child of document.body.children) {
    if (child === browsingShelf) continue;
    if (visible) {
      if (!shelfInert.has(child)) shelfInert.set(child, child.inert);
      child.inert = true;
    } else if (shelfInert.has(child)) child.inert = shelfInert.get(child);
  }
  if (!visible) shelfInert.clear();
}

function ensureBrowsingHistory() {
  if (browsingStarted) return;
  // The private editor owns its own saved cart and reload lifecycle.
  if (persistCart) return;
  // Browsers reject cross-file history URLs for opaque file: origins. Keep
  // direct local-file previews functional; the shop runs on HTTPS.
  if (location.protocol === 'file:') return;
  browsingStarted = true;
  history.replaceState({shopShelf:true}, '', shelfUrl);
  history.pushState({shopEditor:++browsingId}, '', editorUrl);
  browsingUrls.set(browsingId, editorUrl.href);
}
function saveBrowsingDraft() {
  if (browsingId) browsingDrafts.set(browsingId, cartEditorSnapshot());
}
function returnToBrowsingEditor() {
  setShelfVisible(false);
  history.pushState({shopEditor:browsingId}, '', browsingUrls.get(browsingId));
  $('customizer').focus({preventScroll:true});
}
function showBrowsingShelf() {
  saveBrowsingDraft();
  if (!browsingShelf) {
    browsingShelf = document.createElement('dialog');
    browsingShelf.id = 'session-shelf';
    browsingShelf.setAttribute('aria-labelledby','session-shelf-title');
    const heading = document.createElement('h2');
    heading.id = 'session-shelf-title';
    heading.textContent = 'Choose a design';
    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = 'Return to editor';
    back.addEventListener('click',returnToBrowsingEditor);
    const intro = document.createElement('p');
    intro.textContent = 'Choose another design. Your preview cart stays with you.';
    const grid = document.createElement('div');
    grid.className = 'session-shelf-grid';
    // Match the public shelf, using the same catalog entries and assets.
    const ids = ['bp','fwbp','fwbp-classic','bryan-thumbs-up','walleye-catch','northern-pike',
      'kayak-bryan','underwater-camera','keep-on-jigging','over-the-shoulder','on-the-jig',
      'walleye-portrait','bryan-portrait','face-to-face','leaning-in','welcome-bryan',
      'sunburst-spoon-v1','river-stripe-spoon-v1'];
    const entries = TackleArtworkCatalog.list({product:'tee',technique:'print'});
    for (const id of ids) {
      const entry = entries.find(item => item.id === id);
      if (!entry) continue;
      const link = document.createElement('a');
      link.className = 'design-card';
      const destination = new URL('customizer.html',editorUrl);
      destination.searchParams.set('design',id);
      link.href = destination.href;
      const picture = document.createElement('span');
      picture.className = 'design-art';
      const image = document.createElement('img');
      image.alt = '';
      image.src = entry.thumbnail;
      picture.append(image);
      const label = document.createElement('strong');
      label.textContent = entry.name;
      link.append(picture,label);
      grid.append(link);
    }
    browsingShelf.append(back,heading,intro,grid);
    browsingShelf.addEventListener('cancel',event => { event.preventDefault(); returnToBrowsingEditor(); });
    browsingShelf.addEventListener('click', event => {
      const link = event.target.closest('a.design-card');
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const destination = new URL(link.href);
      const chosen = destination.searchParams.get('design');
      setShelfVisible(false);
      cartEdit = null;
      restoreCartEditor(freshEditor);
      if (TackleArtworkCatalog.list({product:state.product,technique:'print'}).some(entry => entry.id === chosen)) {
        state = change(state,{type:'art',slot:'primary',value:chosen});
      }
      render();
      history.pushState({shopEditor:++browsingId}, '', destination);
      browsingUrls.set(browsingId, destination.href);
      $('customizer').focus({preventScroll:true});
    });
    document.body.append(browsingShelf);
  }
  setShelfVisible(true);
  browsingShelf.querySelector('button').focus();
}
document.querySelector('.canvas-brand').addEventListener('click', event => {
  if (!browsingStarted || !cartCount() || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  history.pushState({shopShelf:true}, '', shelfUrl);
  showBrowsingShelf();
});
window.addEventListener('popstate', event => {
  // A reload clears the cart and the in-memory navigation state. Resolve any
  // older virtual entry as a real page if the shopper subsequently goes Back.
  if (!browsingStarted) {
    if (event.state?.shopShelf || event.state?.shopEditor) location.reload();
    return;
  }
  if (event.state?.shopShelf) showBrowsingShelf();
  else if (event.state?.shopEditor) {
    setShelfVisible(false);
    if (event.state.shopEditor !== browsingId) {
      saveBrowsingDraft();
      browsingId = event.state.shopEditor;
      const draft = browsingDrafts.get(browsingId);
      if (draft) restoreCartEditor(draft);
    }
  }
});
const departments = document.querySelector('.canvas-shop-links');
departments.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (!link || !browsingStarted || !cartCount() || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const destination = new URL(link.href);
  if (destination.hash === '#merch') {
    event.preventDefault();
    document.getElementById('canvas-product-dialog').close();
    history.pushState({shopShelf:true}, '', shelfUrl);
    showBrowsingShelf();
  } else if (destination.hash === '#faq') {
    event.preventDefault();
    const product = document.getElementById('canvas-product-dialog');
    product.close();
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-labelledby','leave-shop-title');
    dialog.innerHTML = '<h2 id="leave-shop-title">Leave the preview cart?</h2><p>Going to FAQ will clear your preview cart.</p><button type="button">Stay</button> <a>Leave for FAQ</a>';
    const stay = dialog.querySelector('button');
    const leave = dialog.querySelector('a');
    leave.href = destination.href;
    function returnToOptions() { dialog.close(); dialog.remove(); product.showModal(); link.focus(); }
    stay.addEventListener('click',returnToOptions);
    dialog.addEventListener('cancel',event => { event.preventDefault(); returnToOptions(); });
    document.body.append(dialog);
    dialog.showModal();
    stay.focus();
  }
});
