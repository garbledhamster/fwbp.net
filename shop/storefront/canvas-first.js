(() => {
  function create({name, layers, renderIdeas}) {
    const element = id => document.getElementById(id);
    const figures = element("figures");
    const sideGroup = element("canvas-sides");
    const rail = document.querySelector(".canvas-rail");
    const layerStrip = document.querySelector(".canvas-layers");
    const narrow = matchMedia("(max-width: 700px)");
    const layerItems = element("canvas-layer-items");
    const productButton = element("canvas-product");
    const addArtwork = element("canvas-add-art");
    const removeLayer = element("canvas-remove-slot");
    const gridSettings = element("canvas-grid-settings");
    const gridPicker = element("canvas-grid");
    const cellPicker = element("canvas-grid-cell");
    const undo = element("canvas-undo");
    const layerLimit = element("canvas-layer-limit");
    const tools = element("canvas-tools");
    const toolButtons = [...tools.querySelectorAll("[data-canvas-tool]")];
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
    const grids = {"1x1":[1,1], "1x3":[1,3], "2x2":[2,2], "3x3":[3,3], "4x4":[4,4]};
    let productKey;
    let activeSide;
    let editor;
    let activeTool = "size";
    let toolsOpen = true;
    let gridView;

    function gridDimensions() {
      const [rows,columns] = grids[gridView.grid];
      const width = 100 / columns;
      const height = activeSide === "Front" && gridView.grid === "1x3" ? 100 / 3 : 100 / rows;
      return {rows,columns,width,height};
    }

    function getCell(side = activeSide) {
      if (side !== activeSide || !gridView || gridView.grid === "1x1") return null;
      const {row,column} = gridView;
      const {width,height,columns} = gridDimensions();
      return {x:column * width, y:row * height, width, height, label:cellName(row,column,columns)};
    }

    function cellName(row, column, columns) {
      if (activeSide === "Front" && row === 0 && columns === 3) return ["Right chest","Center chest","Left chest"][column];
      return "Row " + (row + 1) + ", column " + (column + 1);
    }

    function setCell(row, column, remember = true) {
      Object.assign(gridView, {row, column});
      const cell = getCell();
      if (remember && cell) gridView.anchor = [cell.x + cell.width / 2,cell.y + cell.height / 2];
      paintGrid(figures.querySelector("figure:not([hidden])"));
    }

    function fullAreaName() {
      if (activeSide === "Front") return "Full front";
      if (activeSide === "Back") return "Full back";
      return "Full area";
    }

    function paintGrid(figure) {
      gridSettings.hidden = !figure;
      if (!figure) return;
      const {grid,row,column} = gridView;
      const {rows,columns,width,height} = gridDimensions();
      const optionsKey = activeSide + grid;
      if (cellPicker.dataset.grid !== optionsKey) {
        cellPicker.replaceChildren();
        cellPicker.dataset.grid = optionsKey;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < columns; c++) cellPicker.add(new Option(cellName(r,c,columns), r + ":" + c));
        }
      }
      element("canvas-grid-label").textContent = activeSide + " grid";
      gridPicker.options[0].textContent = "1 × 1 · " + fullAreaName();
      gridPicker.options[1].textContent = activeSide === "Front" ? "1 × 3 · Chest row" : "1 × 3";
      gridPicker.value = grid;
      cellPicker.value = row + ":" + column;
      cellPicker.parentElement.hidden = grid === "1x1";
      figure.querySelector(".canvas-guide-mode").textContent = activeSide === "Front"
        ? grid === "1x1" ? fullAreaName() : "Front grid"
        : activeSide === "Back" ? grid === "1x1" ? "Back print area" : "Back grid" : activeSide;
      const guide = figure.querySelector(".guide-area");
      guide.dataset.grid = grid;
      guide.style.setProperty("--cell-width", width + "%");
      guide.style.setProperty("--cell-height", height + "%");
      guide.style.setProperty("--grid-row", 100 / rows + "%");
      guide.style.setProperty("--grid-height", rows * height + "%");
      guide.style.setProperty("--cell-x", column * width + "%");
      guide.style.setProperty("--cell-y", row * height + "%");
      figure.editorControls.updateScope();
    }

    gridPicker.addEventListener("change", () => {
      if (!Object.hasOwn(grids,gridPicker.value)) return;
      gridView.grid = gridPicker.value;
      const {rows,columns,width,height} = gridDimensions();
      const [x,y] = gridView.anchor;
      setCell(Math.min(rows - 1,Math.floor(y / height)),Math.min(columns - 1,Math.floor(x / width)),false);
    });
    cellPicker.addEventListener("change", () => setCell(...cellPicker.value.split(":").map(Number)));
    figures.addEventListener("click", event => {
      const area = event.target.closest('figure:not([hidden]) .guide-area');
      if (!area || event.target !== area || !getCell()) return;
      const box = area.getBoundingClientRect();
      const {rows,columns,width,height} = gridDimensions();
      const row = Math.floor((event.clientY - box.top) * 100 / (box.height * height));
      const column = Math.floor((event.clientX - box.left) * 100 / (box.width * width));
      if (row >= 0 && row < rows && column >= 0 && column < columns) setCell(row,column);
    });

    function placeLayers() {
      const focused = [gridSettings, layerStrip].some(el => el.contains(document.activeElement)) ? document.activeElement : null;
      if (narrow.matches) element("placement-guide").after(gridSettings, layerStrip);
      else rail.append(gridSettings, layerStrip);
      focused?.focus({preventScroll:true});
    }
    narrow.addEventListener("change", placeLayers);
    placeLayers();

    function selectedButton() {
      return editor?.list.querySelector('button[aria-pressed="true"]');
    }

    function revealSelectedLayer() {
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
      for (const button of toolButtons) {
        button.setAttribute("aria-pressed", String(button.dataset.canvasTool === activeTool));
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
      if (!gridViews.has(gridKey)) gridViews.set(gridKey,activeSide === "Front"
        ? {grid:"3x3",row:0,column:2,anchor:[83,17]}
        : {grid:"1x1",row:0,column:0,anchor:[50,50]});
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
            dialogReturns.set(artDialog, selectedButton() ?? addArtwork);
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
      toolsOpen = true;
      activeSide = side ?? activeSide;
      ideaDialog.close();
    }
    addArtwork.addEventListener("click", () => {
      if (editor) openDialog(artDialog, addArtwork, editor.picker);
    });
    undo.addEventListener("click", () => {
      editor?.undo.click();
      if (undo.disabled) (selectedButton() ?? addArtwork).focus({preventScroll:true});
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
      updateSelection();
    });
    function closeTools() {
      toolsOpen = false;
      updateSelection();
      selectedButton()?.focus({preventScroll:true});
    }
    element("canvas-close-tools").addEventListener("click", closeTools);
    tools.addEventListener("keydown", event => {
      if (event.key === "Escape" && !event.defaultPrevented) closeTools();
    });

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
    return {render, getCell, finishIdea};
  }

  globalThis.TackleCanvas = {create};
})();
