const $ = id => document.getElementById(id);
const artName = key => artwork[key]?.name ?? "None";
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
  if (art?.logo) {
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
const examples = {
  two:{copy:"Put Walleye Catch on the back and FWBP on the chest. Swap them and see where each ends up.",steps:[
    ["Choose Walleye Catch",{type:"art",slot:"primary",value:"walleye-catch"}],
    ["Choose FWBP",{type:"art",slot:"secondary",value:"fwbp"}],
    ["Swap locations",{type:"swap"}]]},
  chest:{copy:"Leave the back blank and add a small BP chest print.",steps:[
    ["Choose BP for the chest",{type:"art",slot:"secondary",value:"bp"}],
    ["Add the item",{type:"add"}]]},
  blank:{copy:"Try an empty garment, then add one design and watch the cart button become available.",steps:[
    ["Clear both designs",{type:"clear"}],
    ["Choose BP for the back",{type:"art",slot:"primary",value:"bp"}],
    ["Add the item",{type:"add"}]]}
};
let state=initial();
function run(action) {
  const previous = state;
  const previousCount = state.cart.length;
  state=action.type==="clear"?{...state,primary:"",secondary:"",embroideryArt:null,layerRecords:{}}:change(state,action);
  render();
  if (state.cart.length > previousCount) appendCartReceipt(state.cart.at(-1));
  if (action.type === "swap") $("picker-status").textContent = state === previous
    ? "These layouts do not both fit on the opposite side. Your artwork stayed in place."
    : "Front and back artwork swapped.";
}

function percentLabel(value) {
  return Math.round(value * 10) / 10 + "%";
}

function appendCartReceipt(item) {
  const productName = products[item.product].name;
  const receipt = document.createElement("li");
  receipt.className = "cart-receipt";

  const heading = document.createElement("h3");
  heading.textContent = productName;
  const details = document.createElement("p");
  details.className = "receipt-details muted";
  const variantDetails = [catalog[item.model].name, item.color, item.size];
  if (item.mugScale) variantDetails.push(item.mugScale + " artwork");
  details.textContent = variantDetails.filter(Boolean).join(" · ");

  const placements = document.createElement("dl");
  for (const print of item.prints) {
    const location = document.createElement("dt");
    location.textContent = receiptLocation(print);
    const art = document.createElement("dd");
    const layers = renderedLayers(print);
    if (!layers.length) art.textContent = ["None", print.technique].filter(Boolean).join(" · ");
    for (const layer of layers) {
      const design = document.createElement("div");
      design.textContent = [printName(layer), print.technique].filter(Boolean).join(" · ");
      const { x, y, size } = layer.geometry;
      const dimensions = document.createElement("small");
      dimensions.className = "receipt-geometry muted";
      dimensions.textContent = "Center " + percentLabel(x) + " from left, " + percentLabel(y)
        + " from top · Size " + percentLabel(size) + " of box";
      design.append(dimensions);
      art.append(design);
    }
    placements.append(location, art);
  }

  receipt.append(heading, details, placements);
  $("cart").append(receipt);
  $("cart-empty").hidden = true;
  $("cart-count").textContent = state.cart.length;

  const designNames = item.prints.flatMap(print => renderedLayers(print).map(layer => artName(layer.art)));
  const designs = [...new Set(designNames)].join(" and ");
  const countLabel = state.cart.length === 1 ? "1 item" : state.cart.length + " items";
  $("notice").textContent = "Added to the preview cart. " + designs
    + " on " + productName + ". " + countLabel + " in the cart.";
}
// Coordinates for the labeled placement guides. Printful photos are kept separate
// when their camera angle or the missing reverse view would misrepresent placement.
$("model").onchange = event => run({type:"model",value:Number(event.target.value)});
$("mug-scale").onchange = event => run({type:"mug-scale",value:event.target.value});
$("product-color").onchange = event => run({type:"color",value:event.target.value});
$("size").onchange = event => run({type:"size",value:event.target.value});
const frontGuides = {
  100:[50,47,29], 206:[50,44,26], 252:[50,44,27], 99:[50,45,27],
  266:[50,68,21], 81:[50,66,22], 637:[50,69,20],
  1320:[57,54,29], 4830:[55,38,24], 16586:[55,52,29],
  9323:[55,49,28], 9324:[55,50,28],
  15004:[50,56,21], 15005:[50,56,21], 20175:[50,59,23]
};
function artworkMark(print, x, y, size) {
  if (!print.art) return null;
  const art = artwork[print.art];
  const color = print.thread ? threadColors[print.thread][1] : inkColors[print.ink];
  const mark = color ? document.createElement("span") : new Image();
  mark.className = "print";
  if (color) {
    setInk(mark,art,color);
    mark.setAttribute("role","img");
    mark.setAttribute("aria-label",(print.thread || print.ink)+" "+art.name);
  } else {
    mark.src = art.src;
    mark.alt = art.name;
  }
  for (const [key,value] of Object.entries({x,y,size})) mark.style.setProperty("--"+key,value+"%");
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
  const slot = printLocations(state)[index].slot;
  const context = layerContext(state,print.label,slot);
  const photoGuide = !garment && (frontGuides[variant(state)] ?? frontGuides[state.model]);
  const [x,y,size] = garment
    ? front ? [50,hasLargeBellaFront(state) ? 52 : 49,hasLargeBellaFront(state) ? 47 : state.model === 71 ? 36 : 40] : [50,45,45]
    : photoGuide || [50,50,62];
  const wideSticker = state.product === "sticker" && state.size.startsWith("15");
  const figure = document.createElement("figure");
  figure.dataset.placement = print.label;
  const scene = guideScene(state.product === "sticker" ? "sticker-guide" : "",x,y,wideSticker ? 80 : size,wideSticker ? 20 : size * context.ratio);
  if (garment) {
    const {hex} = catalog[state.model].colors[state.color];
    const [red, green, blue] = hex.slice(1).match(/../g).map(value => parseInt(value,16));
    scene.toggleAttribute("data-dark-shirt", .2126 * red + .7152 * green + .0722 * blue < 120);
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
      caption.textContent += " · photo unavailable";
    });
    photo.src = color.sizeImages?.[state.size] ?? color.image;
    scene.prepend(photo);
  }
  const caption = document.createElement("figcaption");
  if (context.front) {
    const mode = document.createElement("span");
    mode.className = "canvas-guide-mode";
    caption.append(mode, hasLargeBellaFront(state) ? " · 15 × 18 in · Approximate placement"
      : state.model === 71 ? " · 11.5 × 13.8 in · Approximate placement" : " · Approximate placement");
  } else {
    caption.textContent = (garment ? "Back print area" : print.label) + " · Approximate placement";
  }
  figure.append(scene,caption);
  const choices = Object.entries(artwork)
    .filter(([,asset]) => !isEmbroidery(state) || asset.logo)
    .map(([value,asset]) => ({value,label:asset.name}));
  TackleLayerEditor.mount({
    figure, area:scene.querySelector(".guide-area"), context, choices, createMark:artworkMark, name:artName,
    createThumbnail:key => {
      const image = new Image();
      image.src = artwork[key].src;
      image.alt = "";
      return image;
    },
    read:() => ({layers:renderedLayers(printAt(state,context.label,slot)), record:layerRecord(state,context)}),
    defaults:id => layerGeometry(state,context,id),
    getCell:context.front ? () => canvasEditor.getCell() : undefined,
    commit:(edit, remember = true) => {
      const oldBase = layerRecord(state,context).baseArt;
      state = editLayerRecord(state,context,edit,remember);
      if (!garment) refreshPhotoArtwork();
      const prints = positions(state);
      if (!garment) updateLayerPhotoCaption(prints[0]);
      if (oldBase !== layerRecord(state,context).baseArt) renderArtworkOptions(printLocations(state),prints,garment);
      renderPreviewLocations(prints);
      renderSummary(products[state.product],prints);
    }
  });
  return figure;
}
function refreshPhotoArtwork() {
  const scene = $("product-photo").querySelector(".scene");
  const image = scene?.querySelector("img.catalog-photo");
  if (!image || image.hidden) return;
  const print = positions(state)[0];
  scene.querySelectorAll(".print").forEach(mark => mark.remove());
  const box = frontGuides[variant(state)] ?? frontGuides[state.model];
  if (!box) return;
  const [x,y,extent] = box;
  const ratio = layerContext(state,print.label,"primary")?.ratio ?? 1;
  for (const layer of renderedLayers(print)) {
    const {geometry} = layer;
    const mark = artworkMark(layer,x+(geometry.x-50)*extent/100,
      y+(geometry.y-50)*extent*ratio/100,extent*geometry.size/100);
    mark.hidden = !image.complete || !image.naturalWidth;
    scene.append(mark);
  }
}
const receiptLocation = print => print.label;
function updateLayerPhotoCaption(print) {
  const containsArt = renderedLayers(print).length > 0;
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
        scene.querySelectorAll(".print").forEach(mark => { mark.hidden = false; });
      });
      image.addEventListener("error", () => {
        image.hidden = true;
        status.textContent = "Photo unavailable for this variant.";
        scene.querySelectorAll(".print").forEach(mark => { mark.hidden = true; });
      });
      image.src = src;
      selectedPhoto.replaceChildren(scene);
    }
    image.alt = model.title + " in " + state.color + ", " + state.size;
    if (!garment) refreshPhotoArtwork();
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
      chip.style.background = color.hex2 ? `linear-gradient(135deg,${color.hex} 50%,${color.hex2} 50%)` : color.hex;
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
  $("back-field").hidden = !apparel;
  if (!apparel) $("back").open = false;
  renderArtworkOptions(locations,prints,apparel);
  $("swap").hidden=!apparel;
  renderPhotos(product, prints);
  renderSummary(product,prints);
  canvasEditor.render({
    productKey: state.product,
    title: catalog[state.model].title.split(" | ").at(-1),
    variantLabel: state.color + " · " + state.size,
    prints,
  });
}
function renderArtworkOptions(locations, prints, apparel) {
  locations.forEach(({label: location, slot}, index) => {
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
    for (const option of options) {
      option.button.parentElement.hidden = Boolean(embroidery && option.key && !artwork[option.key]?.logo);
      option.button.setAttribute("aria-pressed", String(option.key === key));
    }
  });
}
function renderSummary(product, prints) {
  $("summary").replaceChildren(...[["Product",product.name],...(models[state.product].length>1?[["Style",catalog[state.model].name]]:[]),["Color",state.color],["Size",state.size],...(state.product==="mug"?[["Artwork size",state.mugScale]]:[]),...prints.map(p=>[receiptLocation(p),printSummary(p)])].flatMap(([label,value])=>{
    const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=label;dd.textContent=value;return [dt,dd];
  }));
  $("add").disabled=!canAdd(state);
  $("notice").textContent = canAdd(state) ? "" : "Choose at least one design to add this item.";
}
const tabs=[...document.querySelectorAll("[data-example]")];
function chooseExample(tab,reset=true){
  for(const t of tabs){t.setAttribute("aria-selected",String(t===tab));t.tabIndex=t===tab?0:-1;}
  $("example-panel").setAttribute("aria-labelledby",tab.id);
  const example=examples[tab.dataset.example];
  $("example-copy").textContent=example.copy;
  $("steps").replaceChildren(...example.steps.map(([label,action],index)=>{
    const button=document.createElement("button");button.textContent=label;
    button.onclick=()=>{
      if(index===0)run({type:"reset"});
      run(action);
    };
    return button;
  }));
  if(reset)run({type:"reset"});
}
for(const tab of tabs){
  tab.onclick=()=>chooseExample(tab);
  tab.onkeydown=event=>{
    const index=tabs.indexOf(tab);
    const next={ArrowLeft:(index+tabs.length-1)%tabs.length,ArrowRight:(index+1)%tabs.length,Home:0,End:tabs.length-1}[event.key];
    if(next!==undefined){event.preventDefault();tabs[next].focus();chooseExample(tabs[next]);}
  };
}
$("swap").onclick=()=>run({type:"swap"});
$("add").onclick=()=>run({type:"add"});
chooseExample(tabs[0],false);
const design = new URLSearchParams(location.search).get("design");
if (Object.hasOwn(artwork, design)) state = change(state,{type:"art",slot:"primary",value:design});
const canvasEditor = TackleCanvas.create({name:artName, layers:renderedLayers});
render();
