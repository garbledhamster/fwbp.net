(() => {
  function create({name, layers}) {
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
    const frontSettings = element("canvas-front-settings");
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
    const artDialog = element("canvas-art-dialog");
    const cartDialog = element("canvas-cart-dialog");
    const cartLink = document.querySelector(".cart-toggle");
    const cartHash = "#preview-cart";
    const linkedAddButtons = new WeakSet();
    const dialogReturns = new WeakMap();
    const frontViews = new Map();
    const grids = {"1x1":[1,1], "1x3":[1,3], "2x2":[2,2], "3x3":[3,3], "4x4":[4,4]};
    let productKey;
    let activeSide;
    let editor;
    let activeTool = "size";
    let toolsOpen = true;
    let frontView;

    function getCell() {
      if (!frontView || frontView.grid === "1x1") return null;
      const {grid, row, column} = frontView;
      const [,columns] = grids[grid];
      const extent = 100 / columns;
      return {x:column * extent, y:row * extent, extent, label:cellName(row, column, columns)};
    }

    function cellName(row, column, columns) {
      if (row === 0 && columns === 3) return ["Right chest","Center chest","Left chest"][column];
      return "Row " + (row + 1) + ", column " + (column + 1);
    }

    function setCell(row, column, remember = true) {
      Object.assign(frontView, {row, column});
      const cell = getCell();
      if (remember && cell) frontView.anchor = [cell.x + cell.extent / 2,cell.y + cell.extent / 2];
      paintFrontGrid();
    }

    function paintFrontGrid() {
      const front = figures.querySelector('[data-placement="Front"]');
      frontSettings.hidden = activeSide !== "Front" || !front;
      if (!front) return;
      const {grid, row, column} = frontView;
      const [rows,columns] = grids[grid];
      if (cellPicker.dataset.grid !== grid) {
        cellPicker.replaceChildren();
        cellPicker.dataset.grid = grid;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < columns; c++) cellPicker.add(new Option(cellName(r,c,columns), r + ":" + c));
        }
      }
      gridPicker.value = grid;
      cellPicker.value = row + ":" + column;
      cellPicker.parentElement.hidden = grid === "1x1";
      front.querySelector(".canvas-guide-mode").textContent = grid === "1x1" ? "Full front" : "Front grid";
      const guide = front.querySelector(".guide-area");
      guide.dataset.grid = grid;
      guide.style.setProperty("--cell-extent", 100 / columns + "%");
      guide.style.setProperty("--grid-row", 100 / rows + "%");
      guide.style.setProperty("--grid-height", rows * 100 / columns + "%");
      guide.style.setProperty("--cell-x", column * 100 / columns + "%");
      guide.style.setProperty("--cell-y", row * 100 / columns + "%");
      front.editorControls.updateScope();
    }

    gridPicker.addEventListener("change", () => {
      if (!Object.hasOwn(grids,gridPicker.value)) return;
      frontView.grid = gridPicker.value;
      const [rows,columns] = grids[frontView.grid];
      const [x,y] = frontView.anchor;
      setCell(Math.min(rows - 1,Math.floor(y * columns / 100)), Math.min(columns - 1,Math.floor(x * columns / 100)), false);
    });
    cellPicker.addEventListener("change", () => setCell(...cellPicker.value.split(":").map(Number)));
    figures.addEventListener("click", event => {
      const area = event.target.closest('[data-placement="Front"] .guide-area');
      if (!area || event.target !== area || !getCell()) return;
      const {left,top,width,height} = area.getBoundingClientRect();
      const [rows,columns] = grids[frontView.grid];
      const row = Math.floor((event.clientY - top) * columns / height);
      const column = Math.floor((event.clientX - left) * columns / width);
      if (row >= 0 && row < rows && column >= 0 && column < columns) setCell(row,column);
    });

    function placeLayers() {
      const focused = [frontSettings, layerStrip].some(el => el.contains(document.activeElement)) ? document.activeElement : null;
      if (narrow.matches) element("placement-guide").after(frontSettings, layerStrip);
      else rail.append(frontSettings, layerStrip);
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
      paintFrontGrid();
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

    for (const dialog of [productDialog, artDialog, cartDialog]) {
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
      if (productKey !== nextKey || !prints.some(print => print.label === activeSide)) {
        activeSide = prints.find(print => layers(print).length)?.label ?? prints[0]?.label;
      }
      productKey = nextKey;
      if (!frontViews.has(nextKey)) frontViews.set(nextKey,{grid:"3x3",row:0,column:2,anchor:[83,17]});
      frontView = frontViews.get(nextKey);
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
    return {render, getCell};
  }

  globalThis.TackleCanvas = {create};
})();
