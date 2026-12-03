(() => {
  const grids = {"1x1":[1,1], "1x3":[1,3], "2x2":[2,2], "3x3":[3,3], "4x4":[4,4]};
  function gridDimensions(side, grid) {
    const [rows,columns] = grids[grid];
    const width = 100 / columns;
    const height = side === "Front" && grid === "1x3" ? 100 / 3 : 100 / rows;
    return {rows,columns,width,height};
  }

  const gapFor = (view, grid) => view.gaps.get(grid) ?? 0;

  function ruleAt(view, y) {
    return view?.rowRules.findLast(rule => y >= rule.top && y < rule.bottom);
  }

  function rowRange(side, grid, row) {
    const {height} = gridDimensions(side,grid);
    return {top:row * height,bottom:(row + 1) * height};
  }

  function cellBox(side, grid, row, column, gap = 0) {
    const {rows,columns,width,height} = gridDimensions(side,grid);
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
      const rowRules = clippedRows.map(row=>({clip:true,grid,row,...rowRange(side,grid,row)}));
      return {grid,row:0,column:0,anchor:[100 / 6,50],gaps:new Map([[grid,gap]]),
        fills:new Map(),rowRules,zoomed:false};
    }
    const front = side === "Front";
    return {grid:front ? "3x3" : "1x1",row:0,column:front ? 2 : 0,anchor:front ? [83,17] : [50,50],
      gaps:new Map(),fills:new Map(),rowRules:[],zoomed:false};
  }

  function layoutClip(side, view, geometry) {
    const rule = ruleAt(view,geometry.y);
    if (!rule?.clip) return null;
    const {columns,width} = gridDimensions(side,rule.grid);
    return cellBox(side,rule.grid,rule.row,Math.min(columns - 1,Math.floor(geometry.x / width)),gapFor(view,rule.grid));
  }

  function create({name, layers, renderIdeas, layoutChanged}) {
    const element = id => document.getElementById(id);
    const figures = element("figures");
    const sideGroup = element("canvas-sides");
    const rail = document.querySelector(".canvas-rail");
    const layerStrip = document.querySelector(".canvas-layers");
    const editPanel = element("canvas-edit-panel");
    const editScroll = element("canvas-editor-scroll");
    const editorBar = element("canvas-editor-bar");
    const viewTabs = [...editorBar.querySelectorAll('[role="tab"]')];
    const canvasMain = document.querySelector(".canvas-main");
    const zoom = element("canvas-zoom");
    const narrow = matchMedia("(max-width: 700px), (max-width: 950px) and (max-height: 550px) and (pointer: coarse)");
    const layerItems = element("canvas-layer-items");
    const productButton = element("canvas-product");
    const addArtwork = element("canvas-add-art");
    const removeLayer = element("canvas-remove-slot");
    const gridSettings = element("canvas-grid-settings");
    const gridPicker = element("canvas-grid");
    const cellPicker = element("canvas-grid-cell");
    const bleed = element("canvas-grid-bleed");
    const gap = element("canvas-grid-gap");
    const gapValue = element("canvas-grid-gap-value");
    const color = element("canvas-grid-color");
    const useColor = element("canvas-grid-use-color");
    const clearColor = element("canvas-grid-clear-color");
    const defaultColor = color.value;
    const undo = element("canvas-undo");
    const layerLimit = element("canvas-layer-limit");
    const tools = element("canvas-tools");
    const actionBar = element("canvas-tool-bar");
    const toolButtons = [...actionBar.querySelectorAll("[data-canvas-tool]")];
    const controls = element("canvas-controls");
    const secondaryActions = document.createElement("div");
    secondaryActions.className = "canvas-secondary-actions";
    const feedback = element("canvas-layer-feedback");
    const productDialog = element("canvas-product-dialog");
    const ideaDialog = element("canvas-ideas-dialog");
    const ideaButton = element("canvas-ideas");
    const artDialog = element("canvas-art-dialog");
    const cartDialog = element("canvas-cart-dialog");
    const cartLink = document.querySelector(".cart-toggle");
    const cartHash = "#preview-cart";
    const linkedAddButtons = new WeakSet();
    const dialogReturns = new WeakMap();
    const gridViews = new Map();
    const productIcons = {mug:"coffee", tumbler:"cup-soda", bottle:"droplet", sticker:"sticker", hat:"tag", beanie:"tag"};
    let productKey;
    let activeSide;
    let editor;
    let activeView = "artwork";
    let activeTool = "size";
    let toolsOpen = true;
    let gridView;

    function rowStatus(side, view, row) {
      const {top,bottom} = rowRange(side,view.grid,row);
      const edges = [top,bottom];
      for (const rule of view.rowRules) {
        for (const edge of [rule.top,rule.bottom]) if (edge > top && edge < bottom) edges.push(edge);
      }
      edges.sort((a,b)=>a - b);
      const flags = edges.slice(1).map((end,index)=>Boolean(ruleAt(view,(end + edges[index]) / 2)?.clip));
      return {clipped:flags.some(Boolean), mixed:flags.some(Boolean) && flags.some(value=>!value)};
    }

    function getCell(side = activeSide) {
      if (side !== activeSide || !gridView || gridView.grid === "1x1") return null;
      const {grid,row,column} = gridView;
      const {columns} = gridDimensions(side,grid);
      return {...cellBox(side,grid,row,column), label:cellName(side,row,column,columns),
        inset:cellBox(side,grid,row,column,gapFor(gridView,grid))};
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

    function fillsFor(side, view) {
      return [...view.fills.values()].sort((a,b)=>Number(b.grid === "1x1") - Number(a.grid === "1x1"))
        .map(fill=>({...fill,...cellBox(side,fill.grid,fill.row,fill.column,gapFor(view,fill.grid))}));
    }

    function selectedFill(side, view) {
      const {grid,row,column} = view;
      const exact = view.fills.get(grid + ":" + row + ":" + column);
      if (exact || grid === "1x1") return exact;
      const {x,y,width,height} = cellBox(side,grid,row,column,gapFor(view,grid));
      const centerX = x + width / 2, centerY = y + height / 2;
      return fillsFor(side,view).findLast(fill=>fill.grid !== "1x1" && centerX >= fill.x && centerX < fill.x + fill.width
        && centerY >= fill.y && centerY < fill.y + fill.height);
    }

    function getFormatting(key, side) {
      const view = gridViews.get(key + ":" + side);
      if (!view) return null;
      const {grid,rowRules} = view;
      const gap = gapFor(view,grid);
      const clipping = rowRules.filter(rule=>rule.clip || rowRules.some(other=>other.clip
        && rule.top < other.bottom && rule.bottom > other.top)).map(rule=>({...rule,gap:gapFor(view,rule.grid)}));
      const backgrounds = fillsFor(side,view).map(({grid,row,column,color,x,y,width,height})=>({
        cell:grid === "1x1" ? "Full area" : cellName(side,row,column,gridDimensions(side,grid).columns),
        color,x,y,width,height
      }));
      return gap || clipping.length || backgrounds.length ? {grid,gap,clipping,backgrounds} : null;
    }

    function cellName(side, row, column, columns) {
      if (side === "Front" && row === 0 && columns === 3) return ["Right chest","Center chest","Left chest"][column];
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
      gridSettings.hidden = !figure || activeView !== "grid";
      if (!figure) return;
      const {grid,row,column} = gridView;
      const {rows,columns} = gridDimensions(activeSide,grid);
      const spacing = gapFor(gridView,grid);
      const optionsKey = activeSide + grid;
      if (cellPicker.dataset.grid !== optionsKey) {
        cellPicker.replaceChildren();
        cellPicker.dataset.grid = optionsKey;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < columns; c++) cellPicker.add(new Option(cellName(activeSide,r,c,columns), r + ":" + c));
        }
      }
      const cellId = row + ":" + column;
      const fill = selectedFill(activeSide,gridView);
      const rowClips = rowStatus(activeSide,gridView,row);
      const embroidery = figure.hasAttribute("data-embroidery");
      element("canvas-grid-label").textContent = activeSide + " grid";
      gridPicker.options[0].textContent = "1 × 1 · " + fullAreaName();
      gridPicker.options[1].textContent = activeSide === "Front" ? "1 × 3 · Chest row" : "1 × 3";
      gridPicker.value = grid;
      cellPicker.value = cellId;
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
      for (const fill of fillsFor(activeSide,gridView)) {
        tileAt(fill,"grid-cell-fill").style.backgroundColor = fill.color;
      }
      if (grid !== "1x1") {
        for (let r = 0; r < rows; r++) {
          const clipped = rowStatus(activeSide,gridView,r).clipped;
          for (let c = 0; c < columns; c++) {
            const tile = tileAt(cellBox(activeSide,grid,r,c,spacing),"grid-cell-guide");
            tile.classList.toggle("grid-cell-clipped",clipped);
            tile.classList.toggle("grid-cell-selected",r === row && c === column);
          }
        }
      }
      overlay.replaceChildren(cells);
      figure.editorControls.updateScope();
    }

    gridPicker.addEventListener("change", () => {
      if (!Object.hasOwn(grids,gridPicker.value)) return;
      gridView.grid = gridPicker.value;
      const {rows,columns,width,height} = gridDimensions(activeSide,gridView.grid);
      const [x,y] = gridView.anchor;
      setCell(Math.min(rows - 1,Math.floor(y / height)),Math.min(columns - 1,Math.floor(x / width)),false);
      layoutChanged();
    });
    cellPicker.addEventListener("change", () => setCell(...cellPicker.value.split(":").map(Number)));
    bleed.addEventListener("change", () => {
      const {grid,row,rowRules} = gridView;
      const range = rowRange(activeSide,grid,row);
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
        const fill = selectedFill(activeSide,gridView);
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
      const {rows,columns,width,height} = gridDimensions(activeSide,gridView.grid);
      const row = Math.floor((event.clientY - box.top) * 100 / (box.height * height));
      const column = Math.floor((event.clientX - box.left) * 100 / (box.width * width));
      if (row >= 0 && row < rows && column >= 0 && column < columns) {
        setView("grid");
        setCell(row,column);
      }
    });

    function setView(view) {
      if (view === activeView) return;
      activeView = view;
      for (const tab of viewTabs) {
        const active = tab.id === "canvas-view-" + view;
        tab.tabIndex = active ? 0 : -1;
        tab.setAttribute("aria-selected",String(active));
      }
      layerStrip.hidden = view !== "artwork";
      gridSettings.hidden = view !== "grid" || !editor;
      editScroll.scrollTop = 0;
      if (view === "artwork") revealSelectedLayer();
    }

    for (const [index,tab] of viewTabs.entries()) {
      const view = tab.id.replace("canvas-view-","");
      tab.addEventListener("click",()=>{
        if (view === activeView) editScroll.scrollTop = 0;
        else setView(view);
      });
      tab.addEventListener("keydown",event=>{
        const target = {ArrowRight:1 - index,ArrowLeft:1 - index,Home:0,End:1}[event.key];
        if (target === undefined) return;
        event.preventDefault();
        viewTabs[target].click();
        viewTabs[target].focus();
      });
    }

    function placeLayers() {
      const moving = [editorBar,gridSettings,layerStrip,tools,actionBar];
      const focused = moving.some(el=>el.contains(document.activeElement)) ? document.activeElement : null;
      editPanel.hidden = !narrow.matches;
      if (narrow.matches) {
        editPanel.prepend(editorBar);
        editScroll.append(gridSettings,layerStrip,tools);
        editPanel.append(actionBar);
      } else {
        rail.append(editorBar,gridSettings,layerStrip);
        canvasMain.insertBefore(tools,editPanel);
        tools.prepend(actionBar);
      }
      focused?.focus({preventScroll:true});
    }
    narrow.addEventListener("change", () => {
      placeLayers();
      updateSelection();
    });
    placeLayers();

    function selectedButton() {
      return editor?.list.querySelector('button[aria-pressed="true"]');
    }

    function revealSelectedLayer() {
      if (activeView !== "artwork") return;
      const selected = selectedButton();
      if (!selected?.isConnected) return;
      const viewport = layerItems.getBoundingClientRect();
      const row = selected.getBoundingClientRect();
      if (narrow.matches) {
        if (row.right > viewport.right) layerItems.scrollLeft += row.right - viewport.right + 4;
        else if (row.left < viewport.left) layerItems.scrollLeft += row.left - viewport.left - 4;
      } else {
        if (row.bottom > viewport.bottom) layerItems.scrollTop += row.bottom - viewport.bottom + 4;
        else if (row.top < viewport.top) layerItems.scrollTop += row.top - viewport.top - 4;
      }
    }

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
      layerLimit.hidden = !atLimit;
      layerLimit.textContent = atLimit ? count + " of " + editor.limit + " pieces. Remove one to add artwork." : "";
      addArtwork.disabled = !editor || atLimit;
      undo.disabled = !editor || editor.undo.disabled;
      undo.setAttribute("aria-label", activeSide ? "Undo · " + activeSide : "Undo");
      const activeButton = [...sideGroup.children].find(button => button.dataset.side === activeSide);
      if (activeButton) describeSide(activeButton, count);
      element("canvas-tool-name").textContent = selected ? name(selected.art) : "";
      tools.hidden = !selected || !toolsOpen;
      actionBar.hidden = !selected || (!narrow.matches && !toolsOpen);
      actionBar.toggleAttribute("data-collapsed",!toolsOpen);
      for (const button of toolButtons) {
        button.setAttribute("aria-pressed", String(toolsOpen && button.dataset.canvasTool === activeTool));
      }
      if (!editor) return;
      editor.directions.hidden = activeTool !== "move";
      editor.scale.hidden = activeTool !== "size";
      editor.arrangement.hidden = activeTool !== "align";
      secondaryActions.hidden = activeTool !== "move";
      revealSelectedLayer();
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
      const gridKey = productKey + ":" + activeSide;
      if (!gridViews.has(gridKey)) gridViews.set(gridKey,makeView(activeSide));
      gridView = gridViews.get(gridKey);
      paintGrid(visible);
      if (!editor) {
        layerItems.replaceChildren();
        removeLayer.replaceChildren();
        controls.replaceChildren();
        updateSelection();
        return;
      }
      layerItems.replaceChildren(editor.list);
      removeLayer.replaceChildren(editor.remove);
      secondaryActions.replaceChildren(editor.reset);
      controls.replaceChildren(editor.directions, editor.scale, editor.arrangement, secondaryActions);
      element("canvas-art-controls").replaceChildren(editor.addControls);
      if (!linkedAddButtons.has(editor.add)) {
        editor.add.addEventListener("click", () => {
          if (artDialog.open) {
            toolsOpen = true;
            updateSelection();
            dialogReturns.set(artDialog, artworkFocus());
            artDialog.close();
          }
        });
        linkedAddButtons.add(editor.add);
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

    function artworkFocus() {
      return (activeView === "artwork" && selectedButton()) || addArtwork;
    }

    function openDialog(dialog, trigger, target) {
      if (dialog.open) return;
      dialogReturns.set(dialog, trigger);
      dialog.showModal();
      target?.focus({preventScroll:true});
    }

    for (const dialog of [productDialog, artDialog, ideaDialog, cartDialog]) {
      dialog.querySelector("[data-close-dialog]").addEventListener("click", () => dialog.close());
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

    cartLink.addEventListener("click", event => {
      event.preventDefault();
      if (location.hash !== cartHash) history.pushState({canvasCart:true}, "", cartHash);
      syncCart();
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
      setView("artwork");
      toolsOpen = true;
      activeSide = side ?? activeSide;
      ideaDialog.close();
    }
    addArtwork.addEventListener("click", () => {
      if (editor) openDialog(artDialog, addArtwork, editor.picker);
    });
    undo.addEventListener("click", () => {
      editor?.undo.click();
      if (undo.disabled) artworkFocus().focus({preventScroll:true});
    });
    sideGroup.addEventListener("click", event => {
      const button = event.target.closest("button[data-side]");
      if (!button || activeSide === button.dataset.side) return;
      activeSide = button.dataset.side;
      attachSide();
    });
    layerItems.addEventListener("click", event => {
      if (!event.target.closest("button")) return;
      toolsOpen = true;
      updateSelection();
    });
    figures.addEventListener("pointerdown", event => {
      if (!event.target.closest(".print")) return;
      toolsOpen = true;
      updateSelection();
    });
    figures.addEventListener("tackle-layer-change", event => {
      if (event.target.dataset.placement === activeSide) updateSelection();
    });
    for (const button of toolButtons) button.addEventListener("click", () => {
      activeTool = button.dataset.canvasTool;
      toolsOpen = true;
      updateSelection();
      if (narrow.matches) {
        const top = tools.getBoundingClientRect().top - editScroll.getBoundingClientRect().top;
        editScroll.scrollTop += top;
      }
    });
    function closeTools() {
      toolsOpen = false;
      updateSelection();
      const target = narrow.matches ? toolButtons.find(button=>button.dataset.canvasTool === activeTool) : artworkFocus();
      target?.focus({preventScroll:true});
    }
    element("canvas-close-tools").addEventListener("click", closeTools);
    for (const region of [tools,actionBar]) {
      region.addEventListener("keydown", event => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        closeTools();
      });
    }

    function render({productKey: nextKey, title, variantLabel, prints}) {
      element("canvas-product-name").textContent = title;
      element("canvas-product-variant").textContent = variantLabel;
      if (productKey !== nextKey) productButton.querySelector("svg").replaceWith(ShopIcons.create(productIcons[nextKey] ?? "shirt"));
      if (productKey !== nextKey || !prints.some(print => print.label === activeSide)) {
        activeSide = prints.find(print => layers(print).length)?.label ?? prints[0]?.label;
      }
      productKey = nextKey;
      const buttons = new Map([...sideGroup.children].map(button => [button.dataset.side, button]));
      for (const [label, button] of buttons) {
        if (!prints.some(print => print.label === label)) button.remove();
      }
      for (const print of prints) {
        const button = buttons.get(print.label) ?? document.createElement("button");
        button.type = "button";
        button.dataset.side = print.label;
        button.textContent = print.label;
        describeSide(button, layers(print).length);
        if (!button.isConnected) sideGroup.append(button);
      }
      sideGroup.hidden = prints.length < 2;
      attachSide();
    }

    syncCart();
    return {render, getCell, getClip, getFormatting, finishIdea, captureLayouts, applyIdeaLayouts, restoreLayouts};
  }

  function ideaClip(side, preset) {
    const view = preset ? makeView(side,preset) : null;
    return geometry => layoutClip(side,view,geometry);
  }

  globalThis.TackleCanvas = {create, ideaClip};
})();
