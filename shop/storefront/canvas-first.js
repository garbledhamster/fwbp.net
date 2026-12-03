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
    let productKey;
    let activeSide;
    let editor;
    let activeTool = "size";
    let toolsOpen = true;

    function placeLayers() {
      const focused = layerStrip.contains(document.activeElement) ? document.activeElement : null;
      if (narrow.matches) element("placement-guide").after(layerStrip);
      else rail.append(layerStrip);
      focused?.focus({preventScroll:true});
    }
    narrow.addEventListener("change", placeLayers);
    placeLayers();

    function selectedButton() {
      return editor?.list.querySelector('button[aria-pressed="true"]');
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
      layerLimit.hidden = count < 3;
      layerLimit.textContent = count >= 3 ? "3 of 3 pieces. Remove one to add artwork." : "";
      addArtwork.disabled = !editor || count >= 3;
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
      if (!editor) {
        layerItems.replaceChildren();
        controls.replaceChildren();
        updateSelection();
        return;
      }
      layerItems.replaceChildren(editor.list);
      secondaryActions.replaceChildren(editor.reset, editor.remove);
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

    function render({productKey: nextKey, title, variantLabel, prints, availability}) {
      element("canvas-product-name").textContent = title;
      element("canvas-product-variant").textContent = variantLabel;
      for (const id of ["canvas-state-note", "canvas-variant-warning"]) {
        const warning = element(id);
        warning.hidden = !availability;
        warning.textContent = availability;
      }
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
    return {render};
  }

  globalThis.TackleCanvas = {create};
})();
