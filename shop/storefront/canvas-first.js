(() => {
  const grids = {"1x1":[1,1], "1x3":[1,3], "2x2":[2,2], "3x3":[3,3], "4x4":[4,4]};
  function gridDimensions(grid) {
    const [rows,columns] = grids[grid];
    const width = 100 / columns;
    const height = 100 / rows;
    return {rows,columns,width,height};
  }

  const gapFor = (view, grid) => view.gaps.get(grid) ?? 0;

  function ruleAt(view, y) {
    return view?.rowRules.findLast(rule => y >= rule.top && y < rule.bottom);
  }

  function rowRange(grid, row) {
    const {height} = gridDimensions(grid);
    return {top:row * height,bottom:(row + 1) * height};
  }

  function cellBox(grid, row, column, gap = 0) {
    const {rows,columns,width,height} = gridDimensions(grid);
    const halfX = width * gap / 200, halfY = height * gap / 200;
    const left = column ? halfX : 0, top = row ? halfY : 0;
    return {
      x:column * width + left, y:row * height + top,
      width:width - left - (column < columns - 1 ? halfX : 0),
      height:height - top - (row < rows - 1 ? halfY : 0)
    };
  }

  function makeView(side, preset) {
    if (preset) {
      const {grid,gap,clippedRows} = preset;
      const rowRules = clippedRows.map(row=>({clip:true,grid,row,...rowRange(grid,row)}));
      return {grid,row:0,column:0,anchor:[100 / 6,50],gaps:new Map([[grid,gap]]),
        fills:new Map(),rowRules,zoomed:false};
    }
    const front = side === "Front";
    return {grid:front ? "3x3" : "1x1",row:0,column:front ? 2 : 0,anchor:front ? [83,17] : [50,50],
      gaps:new Map(),fills:new Map(),rowRules:[],zoomed:false};
  }

  function layoutClip(_side, view, geometry) {
    if (geometry.parentCell === 'area') return null;
    const parent = /^r([1-9]\d*)c([1-9]\d*)$/.exec(geometry.parentCell ?? '');
    if (parent && view && grids[view.grid]) {
      const row = Number(parent[1]) - 1, column = Number(parent[2]) - 1;
      const {rows,columns} = gridDimensions(view.grid);
      if (row < rows && column < columns) {
        const shape = view.shapes?.get(view.grid + ':' + row + ':' + column) ?? 'box';
        return {...cellBox(view.grid,row,column,gapFor(view,view.grid)),shape};
      }
      return null;
    }
    const rule = ruleAt(view,Math.max(0,Math.min(99.999,geometry.y)));
    if (!rule?.clip) return null;
    const {columns,width} = gridDimensions(rule.grid);
    const column = Math.max(0,Math.min(columns - 1,Math.floor(geometry.x / width)));
    return cellBox(rule.grid,rule.row,column,gapFor(view,rule.grid));
  }

  function create({name, layers, renderIdeas, layoutChanged, sideThread, sideChanged}) {
    const element = id => document.getElementById(id);
    const figures = element("figures");
    const sideGroup = element("canvas-sides");
    const workspace = element("customizer");
    for (const surface of workspace.querySelectorAll("[data-direct-manipulation]")) {
      const preventNativeAction = event => event.preventDefault();
      surface.addEventListener("contextmenu",preventNativeAction);
      surface.addEventListener("dragstart",preventNativeAction);
    }
    const layerStrip = element("canvas-artwork-settings");
    const editPanel = element("canvas-edit-panel");
    const editorBar = element("canvas-editor-bar");
    const panelButtons = [...editorBar.querySelectorAll("[data-panel]")];
    const zoom = element("canvas-zoom");
    const contrast = element("canvas-contrast");
    contrast.addEventListener("click", () => {
      const enabled = contrast.getAttribute("aria-pressed") !== "true";
      contrast.setAttribute("aria-pressed", String(enabled));
      contrast.setAttribute("aria-label", enabled ? "Show black workspace" : "Show contrast view");
      workspace.toggleAttribute("data-contrast-view", enabled);
    });
    const layerItems = element("canvas-layer-items");
    const productButton = element("canvas-product");
    const addArtwork = element("canvas-add-art");
    const addText = element("canvas-add-text");
    const removeLayer = element("canvas-remove-slot");
    const gridSettings = element("canvas-grid-settings");
    const gridPicker = element("canvas-grid");
    const cellPicker = element("canvas-grid-cell");
    const shapeLabel = document.createElement('label');
    shapeLabel.textContent = 'Cell shape';
    const shapePicker = document.createElement('select');
    shapePicker.setAttribute('aria-label','Cell shape');
    for (const value of ['box','circle','diamond']) shapePicker.add(new Option(value[0].toUpperCase() + value.slice(1),value));
    shapeLabel.append(shapePicker);
    cellPicker.parentElement.after(shapeLabel);
    const bleed = element("canvas-grid-bleed");
    const gap = element("canvas-grid-gap");
    const gapValue = element("canvas-grid-gap-value");
    const color = element("canvas-grid-color");
    const useColor = element("canvas-grid-use-color");
    const clearColor = element("canvas-grid-clear-color");
    const defaultColor = color.value;
    const undo = element("canvas-undo");
    const redo = element("canvas-redo");
    const layerLimit = element("canvas-layer-limit");
    const tools = element("canvas-tools");
    const toolButtons = [...tools.querySelectorAll("[data-canvas-tool]")];
    const editArtwork = element("canvas-edit-art");
    const editRemove = element("canvas-edit-remove");
    const editReplace = element("canvas-edit-replace");
    const controls = element("canvas-controls");
    const secondaryActions = document.createElement("div");
    secondaryActions.className = "canvas-secondary-actions";
    const feedback = element("canvas-layer-feedback");
    const productDialog = element("canvas-product-dialog");
    const ideaDialog = element("canvas-ideas-dialog");
    const ideaButton = element("canvas-ideas");
    const artPanel = element("canvas-art-dialog");
    const artSearch = element("canvas-art-search");
    const artGallery = element("canvas-art-gallery");
    const artFilters = element("canvas-art-filters");
    const artFeedback = element("canvas-art-feedback");
    const artConfirm = document.createElement("button");
    artConfirm.type = "button";
    artConfirm.append(ShopIcons.create("plus"),"Add artwork");
    const switchToReplace = document.createElement("button");
    switchToReplace.type = "button";
    switchToReplace.textContent = "Replace selected artwork";
    switchToReplace.hidden = true;
    const threadLabel = document.createElement("label");
    threadLabel.textContent = "Thread";
    threadLabel.hidden = true;
    const threadSelect = document.createElement("select");
    threadSelect.setAttribute("aria-label","Panel thread color");
    threadSelect.addEventListener("change",() => sideThread(activeSide)?.set(threadSelect.value));
    threadLabel.append(threadSelect);
    element("canvas-art-controls").append(threadLabel,artConfirm,switchToReplace);
    const panels = {artwork:artPanel, grid:gridSettings, layers:layerStrip, move:tools, size:tools, align:tools};
    const cartDialog = element("canvas-cart-dialog");
    const cartLink = document.querySelector(".cart-toggle");
    const cartHash = "#preview-cart";
    const dialogReturns = new WeakMap();
    const gridViews = new Map();
    const productIcons = {mug:"coffee", tumbler:"cup-soda", bottle:"droplet", sticker:"sticker", hat:"tag", beanie:"tag"};
    let productKey;
    let layoutProduct;
    let activeSide;
    let editor;
    let activePanel = null;
    let artReturnPanel;
    let artMode = "add";
    let artOpener = addArtwork;
    let candidate = "";
    let artCategory = "All";
    let gridView;

    function rowStatus(view, row) {
      const {top,bottom} = rowRange(view.grid,row);
      const edges = [top,bottom];
      for (const rule of view.rowRules) {
        for (const edge of [rule.top,rule.bottom]) if (edge > top && edge < bottom) edges.push(edge);
      }
      edges.sort((a,b)=>a - b);
      const flags = edges.slice(1).map((end,index)=>Boolean(ruleAt(view,(end + edges[index]) / 2)?.clip));
      return {clipped:flags.some(Boolean), mixed:flags.some(Boolean) && flags.some(value=>!value)};
    }

    function describeCell(side, row, column) {
      const {grid} = gridView;
      return {...cellBox(grid,row,column), row, column, label:cellName(side,grid,row,column),
        inset:cellBox(grid,row,column,gapFor(gridView,grid))};
    }

    function getCell(side = activeSide) {
      if (side !== activeSide || !gridView || gridView.grid === "1x1") return null;
      return describeCell(side,gridView.row,gridView.column);
    }

    function getArtworkCell(side, {x,y}) {
      if (side !== activeSide || !gridView) return null;
      const {rows,columns,width,height} = gridDimensions(gridView.grid);
      if (x < 0 || x > 100 || y < 0 || y > rows * height) return null;
      return describeCell(side,Math.min(rows - 1,Math.floor(y / height)),Math.min(columns - 1,Math.floor(x / width)));
    }

    function getClip(key, side, geometry) {
      return layoutClip(side,gridViews.get(key + ":" + side),geometry);
    }

    function captureLayouts(key, sides) {
      return Object.fromEntries(sides.map(side=>[side,structuredClone(gridViews.get(key + ":" + side))]));
    }

    function applyIdeaLayouts(key, sides, layouts) {
      for (const side of sides) {
        const id = key + ":" + side;
        const view = makeView(side,layouts?.[side] ?? layouts?.main);
        view.zoomed = gridViews.get(id)?.zoomed ?? false;
        gridViews.set(id,view);
      }
    }

    function restoreLayouts(key, layouts) {
      for (const [side,view] of Object.entries(layouts)) {
        const id = key + ":" + side;
        if (view) gridViews.set(id,view);
        else gridViews.delete(id);
      }
    }

    function fillsFor(view) {
      return [...view.fills.values()].sort((a,b)=>Number(b.grid === "1x1") - Number(a.grid === "1x1"))
        .map(fill=>({...fill,...cellBox(fill.grid,fill.row,fill.column,gapFor(view,fill.grid)),
          shape:view.shapes?.get(fill.grid + ':' + fill.row + ':' + fill.column) ?? 'box'}));
    }

    function selectedFill(view) {
      const {grid,row,column} = view;
      const exact = view.fills.get(grid + ":" + row + ":" + column);
      if (exact || grid === "1x1") return exact;
      const {x,y,width,height} = cellBox(grid,row,column,gapFor(view,grid));
      const centerX = x + width / 2, centerY = y + height / 2;
      return fillsFor(view).findLast(fill=>fill.grid !== "1x1" && centerX >= fill.x && centerX < fill.x + fill.width
        && centerY >= fill.y && centerY < fill.y + fill.height);
    }

    function getFormatting(key, side) {
      const view = gridViews.get(key + ":" + side);
      if (!view) return null;
      const {grid,rowRules} = view;
      const gap = gapFor(view,grid);
      const clipping = rowRules.filter(rule=>rule.clip || rowRules.some(other=>other.clip
        && rule.top < other.bottom && rule.bottom > other.top)).map(rule=>({...rule,gap:gapFor(view,rule.grid)}));
      const backgrounds = fillsFor(view).map(({grid,row,column,color,x,y,width,height,shape})=>({
        cell:grid === "1x1" ? "Full area" : cellName(side,grid,row,column),
        color,x,y,width,height,...(shape === 'box' ? {} : {shape})
      }));
      return gap || clipping.length || backgrounds.length ? {grid,gap,clipping,backgrounds} : null;
    }

    function cellName(side, grid, row, column) {
      if (side === "Front" && grid === "3x3" && row === 0) return ["Right chest","Center chest","Left chest"][column];
      return "Row " + (row + 1) + ", column " + (column + 1);
    }

    function setCell(row, column, remember = true) {
      Object.assign(gridView, {row, column});
      const cell = getCell();
      if (remember && cell) gridView.anchor = [cell.x + cell.width / 2,cell.y + cell.height / 2];
      paintGrid();
    }

    function fullAreaName() {
      if (activeSide === "Front") return "Full front";
      if (activeSide === "Back") return "Full back";
      return "Full area";
    }

    function paintGrid(figure = figures.querySelector("figure:not([hidden])")) {
      if (!figure) return;
      const {grid,row,column} = gridView;
      const {rows,columns} = gridDimensions(grid);
      const spacing = gapFor(gridView,grid);
      const optionsKey = activeSide + grid;
      if (cellPicker.dataset.grid !== optionsKey) {
        cellPicker.replaceChildren();
        cellPicker.dataset.grid = optionsKey;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < columns; c++) cellPicker.add(new Option(cellName(activeSide,grid,r,c), r + ":" + c));
        }
      }
      const cellId = row + ":" + column;
      const fill = selectedFill(gridView);
      const rowClips = rowStatus(gridView,row);
      const embroidery = figure.hasAttribute("data-embroidery");
      element("canvas-grid-label").textContent = activeSide + " grid";
      for (const preset of gridPicker.children) {
        preset.setAttribute("aria-pressed",String(preset.dataset.grid === grid));
        if (preset.dataset.grid === "1x1") preset.title = fullAreaName();
        if (preset.dataset.grid === "1x3") preset.title = "Three columns";
      }
      cellPicker.value = cellId;
      shapePicker.value = gridView.shapes?.get(grid + ':' + row + ':' + column) ?? 'box';
      cellPicker.parentElement.hidden = grid === "1x1";
      element("canvas-grid-spacing").hidden = grid === "1x1";
      element("canvas-grid-row-name").textContent = "Row " + (row + 1) + (rowClips.mixed ? " · mixed" : "");
      element("canvas-grid-color-controls").hidden = embroidery;
      element("canvas-grid-embroidery").hidden = !embroidery;
      bleed.checked = !rowClips.clipped;
      bleed.indeterminate = rowClips.mixed;
      gap.value = spacing;
      gapValue.textContent = spacing + "%";
      gap.setAttribute("aria-valuetext", spacing + "% of a cell");
      color.value = fill?.color ?? defaultColor;
      const colorStatus = element("canvas-grid-color-status");
      colorStatus.textContent = fill?.grid === grid ? "" : fill ? "From " + fill.grid.replace("x"," × ") + " grid" : "Transparent";
      colorStatus.hidden = !colorStatus.textContent;
      zoom.hidden = !embroidery;
      zoom.setAttribute("aria-pressed",String(gridView.zoomed));
      figure.toggleAttribute("data-zoomed",gridView.zoomed);
      useColor.hidden = Boolean(fill);
      clearColor.hidden = !fill;
      figure.querySelector(".canvas-guide-mode").textContent = activeSide === "Front"
        ? grid === "1x1" ? fullAreaName() : "Front grid"
        : activeSide === "Back" ? grid === "1x1" ? "Back print area" : "Back grid" : activeSide;

      const guide = figure.querySelector(".guide-area");
      guide.dataset.grid = grid;
      let overlay = guide.querySelector(".grid-cells");
      if (!overlay) {
        overlay = document.createElement("span");
        overlay.className = "grid-cells";
        overlay.setAttribute("aria-hidden","true");
        guide.append(overlay);
      }
      const cells = document.createDocumentFragment();
      function tileAt(box, className) {
        const tile = document.createElement("span");
        tile.className = className;
        for (const [property,value] of Object.entries({left:box.x,top:box.y,width:box.width,height:box.height})) {
          tile.style[property] = value + "%";
        }
        cells.append(tile);
        return tile;
      }
      for (const fill of fillsFor(gridView)) {
        const tile = tileAt(fill,"grid-cell-fill");
        tile.style.backgroundColor = fill.color;
        if (fill.shape === 'circle') tile.style.borderRadius = '50%';
        if (fill.shape === 'diamond') tile.style.clipPath = 'polygon(50% 0%,100% 50%,50% 100%,0% 50%)';
      }
      if (grid !== "1x1") {
        for (let r = 0; r < rows; r++) {
          const clipped = rowStatus(gridView,r).clipped;
          for (let c = 0; c < columns; c++) {
            const tile = tileAt(cellBox(grid,r,c,spacing),"grid-cell-guide");
            tile.classList.toggle("grid-cell-clipped",clipped);
            tile.classList.toggle("grid-cell-selected",r === row && c === column);
          }
        }
      }
      overlay.replaceChildren(cells);
      figure.editorControls.updateScope();
    }

    for (const [grid,[rows,columns]] of Object.entries(grids)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.grid = grid;
      const diagram = document.createElement("span");
      diagram.className = "canvas-grid-icon";
      diagram.setAttribute("aria-hidden","true");
      diagram.style.gridTemplateColumns = "repeat(" + columns + ",1fr)";
      for (let i = 0; i < rows * columns; i++) diagram.append(document.createElement("i"));
      button.append(diagram,grid.replace("x"," × "));
      button.addEventListener("click",() => {
        if (!gridView || gridView.grid === grid) return;
        const previous = structuredClone(gridView);
        gridView = makeView(activeSide);
        gridView.grid = grid;
        gridView.row = 0;
        gridView.column = 0;
        gridView.anchor = [50 / gridDimensions(grid).columns,50 / gridDimensions(grid).rows];
        gridViews.set(layoutProduct + ':' + activeSide,gridView);
        editor?.resetPlacement(previous);
        paintGrid();
        layoutChanged();
      });
      gridPicker.append(button);
    }
    cellPicker.addEventListener("change", () => setCell(...cellPicker.value.split(":").map(Number)));
    shapePicker.addEventListener('change',() => {
      const previous = structuredClone(gridView);
      gridView.shapes ??= new Map();
      gridView.shapes.set(gridView.grid + ':' + gridView.row + ':' + gridView.column,shapePicker.value);
      editor?.rememberLayout(previous);
      paintGrid();
      editor?.paint();
      layoutChanged();
    });
    bleed.addEventListener("change", () => {
      const {grid,row,rowRules} = gridView;
      const range = rowRange(grid,row);
      gridView.rowRules = rowRules.filter(rule=>rule.top < range.top || rule.bottom > range.bottom);
      if (!bleed.checked || gridView.rowRules.some(rule=>rule.clip && rule.top < range.bottom && rule.bottom > range.top)) {
        gridView.rowRules.push({grid,row,...range,clip:!bleed.checked});
      }
      paintGrid();
      layoutChanged();
    });
    gap.addEventListener("input", () => {
      gridView.gaps.set(gridView.grid,Math.max(0,Math.min(40,Number(gap.value))));
      paintGrid();
      layoutChanged();
    });
    function applyColor(value) {
      const {grid,row,column,fills} = gridView;
      if (value) fills.set(grid + ":" + row + ":" + column,{grid,row,column,color:value});
      else {
        const fill = selectedFill(gridView);
        if (fill) fills.delete(fill.grid + ":" + fill.row + ":" + fill.column);
      }
      paintGrid();
      layoutChanged();
    }
    color.addEventListener("input", () => applyColor(color.value));
    useColor.addEventListener("click", () => {
      applyColor(color.value);
      clearColor.focus({preventScroll:true});
    });
    clearColor.addEventListener("click", () => {
      applyColor(null);
      (clearColor.hidden ? useColor : clearColor).focus({preventScroll:true});
    });
    zoom.addEventListener("click", () => {
      gridView.zoomed = !gridView.zoomed;
      paintGrid();
    });
    figures.addEventListener("click", event => {
      const area = event.target.closest('figure:not([hidden]) .guide-area');
      if (!area || event.target !== area || !getCell()) return;
      const box = area.getBoundingClientRect();
      const {rows,columns,width,height} = gridDimensions(gridView.grid);
      const row = Math.floor((event.clientY - box.top) * 100 / (box.height * height));
      const column = Math.floor((event.clientX - box.left) * 100 / (box.width * width));
      if (row >= 0 && row < rows && column >= 0 && column < columns) {
        setCell(row,column);
      }
    });

    function changePanel(panel, returnFocus = false) {
      const currentPanel = panel ?? activePanel;
      const opener = panels[currentPanel] === tools ? editArtwork : panelButtons.find(button => button.dataset.panel === currentPanel);
      activePanel = panel;
      updateSelection();
      element("canvas-editor-scroll").scrollTop = 0;
      if (returnFocus) (currentPanel === "artwork" ? artOpener : opener)?.focus({preventScroll:true});
    }

    addText.addEventListener("click", () => {
      if (!editor?.addText()) return;
      changePanel("size");
      editor.textInput.focus({preventScroll:true});
      editor.textInput.select();
    });

    TackleLayersPanel.mount({workspace,panel:layerStrip,scroller:element("canvas-editor-scroll"),dock:editorBar,figures,dismiss:() => changePanel(null)});

    const focusPanel = {
      artwork: () => artSearch,
      grid: () => gridPicker.querySelector('[aria-pressed="true"]'),
      layers: () => layerItems.querySelector('[aria-pressed="true"]') ?? layerStrip.querySelector("button"),
      move: () => editor?.directions.querySelector("button"),
      size: () => editor?.scale.querySelector("input"),
      align: () => editor?.arrangement.querySelector("button")
    };

    for (const button of panelButtons) {
      button.addEventListener("click",event => {
        const panel = button.dataset.panel;
        if (panels[activePanel] && panels[activePanel] === panels[panel]) {
          changePanel(null,true);
          return;
        }
        if (panel === "artwork") {
          artMode = "add";
          artOpener = addArtwork;
          artConfirm.textContent = "Add artwork";
          artReturnPanel = activePanel;
          candidate = "";
          artCategory = "All";
          artSearch.value = "";
          renderGallery();
        }
        changePanel(panel);
        if (event.detail === 0) focusPanel[panel]()?.focus();
      });
    }

    for (const button of toolButtons) {
      button.addEventListener("click",event => {
        const tool = button.dataset.canvasTool;
        changePanel(tool);
        button.focus({preventScroll:true});
      });
    }

    editPanel.addEventListener("click",event => {
      if (event.target.closest("[data-close-panel]")) changePanel(null,true);
    });
    workspace.addEventListener("keydown",event => {
      if (event.key !== "Escape" || !activePanel || event.defaultPrevented) return;
      if (event.target === artSearch && artSearch.value) {
        event.preventDefault();
        artSearch.value = "";
        renderGallery();
        return;
      }
      event.preventDefault();
      changePanel(null,true);
    });

    function openReplacement() {
      artMode = "replace";
      artOpener = editReplace;
      artReturnPanel = activePanel === "artwork" ? "size" : activePanel;
      artConfirm.textContent = "Replace artwork";
      candidate = "";
      artCategory = "All";
      artSearch.value = "";
      renderGallery();
      changePanel("artwork");
      artSearch.focus({preventScroll:true});
    }
    editReplace.addEventListener("click", openReplacement);
    switchToReplace.addEventListener("click", openReplacement);

    for (const category of ["All","Logos","Bryan","Fish","Fishing","Shapes","Christmas Bryan"]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = category;
      button.addEventListener("click",() => {
        artCategory = category;
        renderGallery();
      });
      artFilters.append(button);
    }

    function renderGallery() {
      const entries = TackleArtworkCatalog.list({product:productKey,technique:["hat","beanie"].includes(productKey) ? "embroidery" : "print"});
      const available = new Set(entries.map(entry => entry.id));
      const seasonStatus = element("canvas-season-status");
      const christmas = entries.find(entry => entry.category === "Christmas Bryan");
      seasonStatus.hidden = !christmas;
      if (christmas) seasonStatus.textContent = "Christmas Bryan artwork is available December 1–25, Central time.";
      const choices = (editor?.choices ?? []).filter(choice => available.has(choice.value));
      const query = artSearch.value.trim().toLowerCase();
      const matching = choices.filter(({category,label}) =>
        (artCategory === "All" || category === artCategory) && label.toLowerCase().includes(query));
      if (!matching.some(({value}) => value === candidate)) candidate = "";
      for (const button of artFilters.children) {
        button.hidden = button.textContent !== "All" && !choices.some(choice => choice.category === button.textContent);
        button.setAttribute("aria-pressed",String(button.textContent === artCategory));
      }
      artGallery.replaceChildren(...matching.map(({value,label}) => {
        const tile = document.createElement("button");
        tile.type = "button";
        tile.dataset.artwork = value;
        tile.setAttribute("aria-pressed",String(candidate === value));
        const image = editor.createThumbnail(value);
        image.loading = "lazy";
        image.draggable = false;
        const name = document.createElement("span");
        name.textContent = label;
        const check = ShopIcons.create("check");
        check.classList.add("canvas-art-check");
        tile.append(image,name,check);
        tile.addEventListener("click",() => {
          candidate = value;
          for (const other of artGallery.children) other.setAttribute("aria-pressed",String(other === tile));
          syncGallery();
        });
        return tile;
      }));
      syncGallery();
    }

    function syncGallery() {
      const full = editor && editor.current().layers.length >= editor.limit;
      artConfirm.disabled = !candidate || (full && artMode === "add");
      switchToReplace.hidden = !(full && artMode === "add" && editor?.current().selected);
      const thread = sideThread(activeSide);
      threadLabel.hidden = !thread;
      if (thread) {
        if (!threadSelect.options.length) threadSelect.replaceChildren(...thread.options.map(value => new Option(value,value)));
        threadSelect.value = thread.current;
      }
      artFeedback.textContent = full && artMode === "add"
        ? "This side is full. Replace the selected piece to change it."
        : artGallery.childElementCount ? (productKey === "hat" || productKey === "beanie" ? "Only artwork suitable for embroidery is shown." : "") : "No matching artwork for this product. Try another search or filter.";
      artFeedback.hidden = !artFeedback.textContent;
    }

    artSearch.addEventListener("input",renderGallery);
    artConfirm.addEventListener("click",() => {
      if (!TackleArtworkCatalog.list().some(entry => entry.id === candidate)) { renderGallery(); return; }
      if (artMode === "replace" ? editor?.replaceArtwork(candidate) : editor?.addArtwork(candidate)) {
        changePanel(artReturnPanel ?? "size");
        artOpener.focus({preventScroll:true});
      }
    });

    function describeSide(button, count) {
      const label = button.dataset.side;
      const content = count ? count + (count === 1 ? " piece" : " pieces") : "empty";
      button.setAttribute("aria-label", label + ", " + content);
      button.classList.toggle("has-artwork", count > 0);
    }

    function updateSelection() {
      const selection = editor?.current();
      const count = selection?.layers.length ?? 0;
      const selected = selection?.selected;
      const atLimit = Boolean(editor && count >= editor.limit);
      element("canvas-layer-empty").hidden = count > 0;
      layerLimit.hidden = !atLimit;
      layerLimit.textContent = atLimit ? count + " of " + editor.limit + " pieces. Remove one to add artwork." : "";
      addArtwork.disabled = !editor;
      addText.disabled = !editor;
      element("canvas-view-grid").disabled = !editor;
      element("canvas-view-layers").disabled = !editor;
      undo.disabled = !editor || editor.undo.disabled;
      undo.setAttribute("aria-label", activeSide ? "Undo · " + activeSide : "Undo");
      redo.disabled = !editor || editor.redo.disabled;
      redo.setAttribute("aria-label", activeSide ? "Redo · " + activeSide : "Redo");
      const activeButton = [...sideGroup.children].find(button => button.dataset.side === activeSide);
      if (activeButton) describeSide(activeButton, count);
      if (!selected && panels[activePanel] === tools) activePanel = null;
      const panel = panels[activePanel];
      for (const section of new Set(Object.values(panels))) section.hidden = section !== panel;
      editPanel.hidden = !panel;
      workspace.dataset.panel = activePanel ?? "";
      for (const button of panelButtons) {
        button.setAttribute("aria-expanded",String(Boolean(panel && panels[button.dataset.panel] === panel)));
      }
      editArtwork.disabled = !selected;
      for (const button of toolButtons) {
        button.disabled = !selected;
        button.setAttribute("aria-pressed",String(button.dataset.canvasTool === activePanel));
      }
      if (!editor) return;
      editor.directions.hidden = activePanel !== "move";
      editor.scale.hidden = activePanel !== "size";
      editor.cellSize.hidden = activePanel !== "size";
      editor.rotationControls.hidden = activePanel !== "size";
      editor.opacityControls.hidden = activePanel !== "size";
      editor.inkControls.hidden = activePanel !== "size" || editor.inkControls.dataset.available !== "true";
      editor.textControls.hidden = activePanel !== "size" || editor.current().selected?.kind !== "text";
      editor.arrangement.hidden = activePanel !== "align";
      secondaryActions.hidden = activePanel !== "move";
      if (activePanel === "artwork") syncGallery();
    }

    function attachSide() {
      for (const button of sideGroup.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", String(button.dataset.side === activeSide));
      }
      let visible;
      for (const figure of figures.children) {
        figure.hidden = figure.dataset.placement !== activeSide;
        if (!figure.hidden) visible = figure;
      }
      editor = visible?.editorControls;
      const gridKey = layoutProduct + ":" + activeSide;
      if (!gridViews.has(gridKey)) gridViews.set(gridKey,makeView(activeSide));
      gridView = gridViews.get(gridKey);
      paintGrid(visible);
      if (!editor) {
        layerItems.replaceChildren();
        removeLayer.replaceChildren();
        element("canvas-layer-order").replaceChildren();
        controls.replaceChildren();
        updateSelection();
        return;
      }
      layerItems.replaceChildren(editor.list);
      removeLayer.replaceChildren(editor.remove);
      secondaryActions.replaceChildren(editor.reset);
      controls.replaceChildren(editor.textControls, editor.directions, editor.cellSize, editor.scale, editor.rotationControls, editor.opacityControls, editor.inkControls, editor.arrangement, secondaryActions);
      element("canvas-layer-order").replaceChildren(editor.orderControls);
      if (activePanel === "artwork") {
        artCategory = "All";
        renderGallery();
      }
      monitor.disconnect();
      feedback.textContent = "";
      monitor.observe(editor.status, {childList:true, characterData:true, subtree:true});
      updateSelection();
    }

    const monitor = new MutationObserver(() => {
      const message = editor?.status.textContent ?? "";
      feedback.textContent = message;
      feedback.classList.toggle("visually-hidden", !message.startsWith("These pieces"));
    });

    function openDialog(dialog, trigger, target) {
      if (dialog.open) return;
      dialogReturns.set(dialog, trigger);
      dialog.showModal();
      target?.focus({preventScroll:true});
    }

    for (const dialog of [productDialog, ideaDialog, cartDialog]) {
      dialog.querySelector("[data-close-dialog]").addEventListener("click", () => {
        if (dialog === cartDialog) closeCart(); else dialog.close();
      });
      dialog.addEventListener("close", () => {
        const trigger = dialogReturns.get(dialog);
        if (trigger?.isConnected && !trigger.disabled) trigger.focus({preventScroll:true});
      });
    }

    function syncCart() {
      if (location.hash === cartHash) {
        openDialog(cartDialog, cartLink, element("preview-cart"));
      } else if (cartDialog.open) {
        cartDialog.close();
      }
    }

    function openCart(returnToEntry = null) {
      if (location.hash !== cartHash) {
        if (history.state?.shopEditor) history.replaceState({...history.state,canvasCart:false}, "", cartHash);
        else if (returnToEntry === null) history.pushState({canvasCart:true}, "", cartHash);
        else history.replaceState({canvasCart:returnToEntry}, "", cartHash);
      }
      syncCart();
    }
    function closeCart() {
      if (location.hash === cartHash && history.state?.shopEditor) {
        const {canvasCart, ...editorState} = history.state;
        history.replaceState(editorState, "", location.pathname + location.search);
      }
      cartDialog.close();
    }
    cartDialog.addEventListener("cancel", event => { event.preventDefault(); closeCart(); });
    function leaveCart() {
      dialogReturns.delete(cartDialog);
      const hadHistory = Boolean(history.state?.canvasCart);
      if (location.hash === cartHash) {
        const {canvasCart, ...editorState} = history.state ?? {};
        history.replaceState(editorState.shopEditor ? editorState : null, "", location.pathname + location.search);
      }
      cartDialog.close();
      return hadHistory;
    }
    cartLink.addEventListener("click", event => {
      event.preventDefault();
      if (cartLink.getAttribute("aria-disabled") !== "true") openCart();
    });
    window.addEventListener("popstate", syncCart);
    cartDialog.addEventListener("close", () => {
      if (location.hash !== cartHash) return;
      if (history.state?.canvasCart) history.back();
      else history.replaceState(history.state, "", location.pathname + location.search);
    });

    productButton.addEventListener("click", () => openDialog(productDialog, productButton, element("product-picker")));
    ideaButton.addEventListener("click", () => {
      renderIdeas();
      openDialog(ideaDialog,ideaButton,ideaDialog.querySelector("[data-close-dialog]"));
    });
    function finishIdea(side) {
      activePanel = "layers";
      activeSide = side ?? activeSide;
      ideaDialog.close();
    }
    undo.addEventListener("click", () => {
      editor?.undo.click();
      if (undo.disabled) element("canvas-view-layers").focus({preventScroll:true});
    });
    redo.addEventListener("click", () => {
      editor?.redo.click();
      if (redo.disabled) element("canvas-view-layers").focus({preventScroll:true});
    });
    document.addEventListener("keydown",event => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented
        || document.querySelector("dialog[open]") || event.target.closest?.("textarea, [contenteditable]:not([contenteditable=false]), select, input:not([type=range]):not([type=checkbox])")) return;
      const key=event.key.toLowerCase();
      const isUndo=key === "z" && !event.shiftKey;
      const isRedo=key === "y" || key === "z" && event.shiftKey;
      if (!isUndo && !isRedo) return;
      const action = isUndo ? editor?.undo : editor?.redo;
      if (!action || action.disabled || element("figures").hidden) return;
      event.preventDefault();
      action.click();
    });
    removeLayer.addEventListener("click", () => {
      if (editor?.remove.disabled && activePanel === "layers") element("canvas-view-layers").focus({preventScroll:true});
    });
    editRemove.addEventListener("click", () => {
      editor?.remove.click();
      if (editor?.remove.disabled) addArtwork.focus({preventScroll:true});
    });
    sideGroup.addEventListener("click", event => {
      const button = event.target.closest("button[data-side]");
      if (!button || activeSide === button.dataset.side) return;
      activeSide = button.dataset.side;
      attachSide();
      sideChanged?.();
    });
    figures.addEventListener("tackle-layer-change", event => {
      if (event.target.dataset.placement === activeSide) updateSelection();
    });

    function render({productKey: nextKey, layoutProduct: nextLayout, title, variantLabel, prints}) {
      element("canvas-product-name").textContent = title;
      element("canvas-product-variant").textContent = variantLabel;
      if (productKey !== nextKey) productButton.querySelector("svg").replaceWith(ShopIcons.create(productIcons[nextKey] ?? "shirt"));
      if (productKey !== nextKey || !prints.some(print => print.label === activeSide)) {
        activeSide = prints.find(print => layers(print).length)?.label ?? prints[0]?.label;
      }
      productKey = nextKey;
      layoutProduct = nextLayout;
      const buttons = new Map([...sideGroup.children].map(button => [button.dataset.side, button]));
      for (const [label, button] of buttons) {
        if (!prints.some(print => print.label === label)) button.remove();
      }
      for (const print of prints) {
        const button = buttons.get(print.label) ?? document.createElement("button");
        button.type = "button";
        button.dataset.side = print.label;
        const figure = [...figures.children].find(figure => figure.dataset.placement === print.label);
        button.textContent = figure?.dataset.panelName ?? print.label;
        describeSide(button, layers(print).length);
        if (!button.isConnected) sideGroup.append(button);
      }
      sideGroup.hidden = prints.length < 2;
      sideGroup.toggleAttribute("data-hat-panels", nextKey === "hat" && prints.length > 1);
      attachSide();
      productButton.disabled = false;
      ideaButton.disabled = false;
    }

    syncCart();
    function registerPrivateArtwork(id, asset) {
      if (!editor || !/^upload:[a-f0-9]{32}$/.test(id) || !asset?.src || !asset?.label) return false;
      artwork[id] = {name:asset.label,src:asset.src,logo:false,privateUpload:true,width:asset.width,height:asset.height};
      if (!editor.choices.some(choice => choice.value === id)) editor.choices.push({value:id,label:asset.label,category:"Private"});
      return true;
    }
    function addPrivateArtwork(id, asset) {
      if (productKey !== "tee" || activeSide !== "Front" || !registerPrivateArtwork(id,asset)) return false;
      return editor.addArtwork(id);
    }
    return {render, openCart, leaveCart, addPrivateArtwork, registerPrivateArtwork,
      getLayout:() => structuredClone(gridView),
      parentCells:() => {
        if (!gridView) return [];
        const {rows,columns} = gridDimensions(gridView.grid);
        return Array.from({length:rows * columns},(_,i) => {
          const row = Math.floor(i / columns), column = i % columns;
          return {value:`r${row + 1}c${column + 1}`,label:cellName(activeSide,gridView.grid,row,column)};
        });
      },
      selectParentCell:value => {
        const cell = /^r([1-9]\d*)c([1-9]\d*)$/.exec(value);
        if (cell) setCell(Number(cell[1]) - 1,Number(cell[2]) - 1);
      },
      setLayout:view => { gridView = structuredClone(view); gridViews.set(layoutProduct + ':' + activeSide,gridView); paintGrid(); layoutChanged(); },
      getDraft:() => ({layouts:structuredClone(gridViews),side:activeSide,productKey}),
      setDraft:draft => {
        gridViews.clear();
        for (const [key,view] of structuredClone(draft.layouts)) gridViews.set(key,view);
        activeSide = draft.side;
        productKey = draft.productKey;
        activePanel = null;
      },
      closePanel:() => changePanel(null), getCell, getArtworkCell, getClip, getFormatting, finishIdea, captureLayouts, applyIdeaLayouts, restoreLayouts};
  }

  function ideaClip(side, preset) {
    const view = preset ? makeView(side,preset) : null;
    return geometry => layoutClip(side,view,geometry);
  }

  globalThis.TackleCanvas = {create, ideaClip, clipInView:layoutClip};
})();
