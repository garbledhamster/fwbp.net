(() => {
  const key = 'fwbp-design-drafts-v2';
  const legacyKey = 'fwbp-design-drafts-v1';
  const cartKey = 'fwbp-preview-cart-v2';
  const legacyCartKey = 'fwbp-preview-cart-v1';
  const editorKey = 'fwbp-current-editor-v2';
  const legacyEditorKey = 'fwbp-current-editor-v1';
  const recoveryKey = 'fwbp-customizer-recovery-v1';
  const recoveryMarker = 'fwbp-design-drafts-imported-recovery-v1';
  const draftVersion = 2;
  const pack = value => JSON.stringify(value, (_key, item) => item instanceof Map ? {merchMap: [...item]} : item);
  const unpack = value => JSON.parse(value, (_key, item) => item && typeof item === 'object' && Object.keys(item).length === 1 && Array.isArray(item.merchMap) ? new Map(item.merchMap) : item);
  const read = () => {
    const raw = localStorage.getItem(key) ?? localStorage.getItem(legacyKey);
    if (!raw) return [];
    const result = unpack(raw);
    if (!Array.isArray(result)) throw Error('Saved designs could not be read.');
    return result;
  };
  const write = drafts => {
    const raw = pack(drafts);
    localStorage.setItem(key, raw);
    if (localStorage.getItem(key) !== raw) throw Error('The browser could not verify the save.');
  };
  const uploadIds = value => [...new Set((pack(value).match(/upload:[a-f0-9]{32}/g) || []))];
  const urls = new Map();
  window.addEventListener('pagehide', event => {
    if (!event.persisted) for (const url of urls.values()) URL.revokeObjectURL(url);
  });
  const database = () => new Promise((resolve,reject) => {
    const request=indexedDB.open('fwbp-private-draft-art',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('art');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error || Error('Browser storage is unavailable.'));
    request.onblocked=()=>reject(Error('Browser storage is blocked.'));
  });
  async function storedArt(id, record) {
    const db=await database();
    try {
      return await new Promise((resolve,reject) => {
        const transaction=db.transaction('art',record ? 'readwrite' : 'readonly');
        const request=record ? transaction.objectStore('art').put(record,id) : transaction.objectStore('art').get(id);
        let value;
        request.onsuccess=()=>{value=request.result;};
        transaction.oncomplete=()=>resolve(record || value);
        transaction.onerror=()=>reject(transaction.error || Error('Browser storage failed.'));
        transaction.onabort=()=>reject(transaction.error || Error('Browser storage failed.'));
      });
    } finally { db.close(); }
  }
  window.TackleLocalArtwork = {
    async save(id, asset) {
      try {
        if (!['image/png','image/jpeg'].includes(asset.blob.type) || !asset.blob.size) return false;
        await storedArt(id,asset);
        return true;
      } catch {
        return false;
      }
    }
  };
  async function saveUploads(editor) {
    for (const id of uploadIds(editor)) {
      if (await storedArt(id)) continue;
      const asset=artwork[id];
      if (!asset?.width || !asset?.height) throw Error('Re-upload the missing artwork before saving.');
      const response=await fetch('/api/customer-art/uploads/'+encodeURIComponent(id.slice(7)));
      if (!response.ok) throw Error('The private upload is no longer available. Re-upload it before saving.');
      const blob=await response.blob();
      if (!await window.TackleLocalArtwork.save(id,{blob,width:asset.width,height:asset.height,label:asset.name || 'My design'})) {
        throw Error('Could not save the sanitized artwork in this browser.');
      }
    }
  }
  async function restoreUploads(editor) {
    for (const id of uploadIds(editor)) {
      const saved=await storedArt(id);
      if (!(saved?.blob instanceof Blob) || !saved.width || !saved.height) throw Error('The local image is missing. Re-upload your artwork.');
      let src=urls.get(id);
      if (!src) { src=URL.createObjectURL(saved.blob); urls.set(id,src); }
      if (!window.TacklePrivateArtwork?.register(id,{src,width:saved.width,height:saved.height,label:saved.label})) throw Error('Could not restore uploaded artwork.');
    }
  }
  async function verifyUploads(editor) {
    for (const id of uploadIds(editor)) {
      const response=await fetch('/api/customer-art/uploads/'+encodeURIComponent(id.slice(7)),{method:'GET'});
      if (!response.ok) throw Error('The private upload or session has expired. Re-upload the artwork and save a new design before submitting.');
    }
  }
  const validEditor = editor => {
    const draft=editor?.draft;
    return Boolean(draft?.layerRecords && products[draft.product] && catalog[draft.model]?.colors[draft.color]
      && editor.canvas?.layouts instanceof Map);
  };
  const validDraft = draft => (draft.version === undefined || draft.version === draftVersion) && validEditor(draft.editor);
  const line = () => ({product:state.product, model:state.model, color:state.color, size:state.size, variantId:variant(state), prints:structuredClone(formattedPrints())});
  const panel = document.createElement('details');
  panel.className = 'design-drafts';
  panel.innerHTML = '<summary>Saved designs</summary><div class="design-drafts-body"><button type="button" class="design-drafts-close">Close saved designs</button><div class="design-drafts-scroll"><p>Keep a named copy of your design in this browser. Submit it separately for review.</p><form><label>Design name <input name="name" maxlength="80" required></label><button type="submit">Save current design</button></form><p class="design-drafts-note">Uploaded artwork is saved in this browser. Submitting requires the original private upload to remain available.</p><ul></ul><p role="status" aria-live="polite"></p></div></div>';
  const privateActions = document.createElement('div');
  privateActions.className = 'designer-private-actions';
  privateActions.append(panel);
  document.querySelector('.canvas-footer').before(privateActions);
  const closePanel = () => { panel.open = false; panel.querySelector('summary').focus(); };
  panel.querySelector('.design-drafts-close').addEventListener('click',closePanel);
  panel.addEventListener('keydown',event => { if (event.key === 'Escape' && panel.open) { event.preventDefault(); closePanel(); } });
  const form = panel.querySelector('form'), list = panel.querySelector('ul'), status = panel.querySelector('[role=status]');
  const backupStatus = document.createElement('p');
  backupStatus.setAttribute('role','status');
  backupStatus.hidden = true;
  panel.after(backupStatus);
  const reportBackup = message => {
    backupStatus.textContent = message;
    backupStatus.hidden = false;
  };

  let editorTimer;
  let editorRevision = 0;
  let openSequence = 0;
  function saveCurrentEditor() {
    clearTimeout(editorTimer);
    try {
      sessionStorage.setItem(editorKey,pack({editor:cartEditorSnapshot(),cartEdit,seed:design}));
    } catch {
      reportBackup('Could not keep the current design after refresh. Try saving a named copy.');
    }
  }
  persistEditor = () => {
    editorRevision++;
    clearTimeout(editorTimer);
    editorTimer = setTimeout(saveCurrentEditor,150);
  };
  persistCart = () => {
    try {
      localStorage.setItem(cartKey,pack({cart:state.cart,nextCartId:state.nextCartId}));
    } catch {
      reportBackup('Could not keep this cart after refresh. Your items are still here for now.');
    }
  };
  window.addEventListener('pagehide', () => {
    if (editorRevision) saveCurrentEditor();
  });
  function validStoredCart(saved) {
    return Array.isArray(saved?.cart) && Number.isSafeInteger(saved.nextCartId)
      && saved.cart.every(item => Number.isSafeInteger(item.id) && saved.nextCartId > item.id
        && Number.isInteger(item.quantity) && item.quantity > 0 && Array.isArray(item.prints) && validEditor(item.editor));
  }
  const storedCart = () => localStorage.getItem(cartKey) ?? localStorage.getItem(legacyCartKey);
  async function recoverCart() {
    const raw = storedCart();
    if (!raw) {
      if (state.cart.length) persistCart();
      return;
    }
    const saved = unpack(raw);
    if (!validStoredCart(saved)) throw Error('Invalid saved cart.');
    const uploads = uploadIds(saved.cart);
    if (uploads.length) {
      const restored = await Promise.allSettled(uploads.map(id=>restoreUploads(id)));
      if (restored.some(result=>result.status === 'rejected')) {
        reportBackup('Your cart was kept. Some uploaded images are missing from this browser.');
      }
    }
    if (storedCart() !== raw) return;
    state = {...state,cart:saved.cart,nextCartId:saved.nextCartId};
    renderCart();
  }
  async function recoverEditor() {
    if (editorRevision) return;
    const raw = sessionStorage.getItem(editorKey) ?? sessionStorage.getItem(legacyEditorKey);
    if (!raw) return;
    const saved = unpack(raw);
    if (design && saved?.seed !== design) return;
    if (!validEditor(saved.editor)) throw Error('Invalid current design.');
    if (uploadIds(saved).length) await restoreUploads(saved);
    if (editorRevision) return;
    if (validEditor(saved.cartEdit?.previous) && state.cart.some(item => item.id === saved.cartEdit.id)) cartEdit = saved.cartEdit;
    restoreCartEditor(saved.editor);
  }
  async function recoverWorkspace() {
    try {
      await recoverCart();
    } catch {
      reportBackup('Could not restore the last cart from this browser.');
    }
    try {
      await recoverEditor();
    } catch {
      reportBackup('Could not restore the current design. Check Saved designs for a named copy.');
    }
  }
  window.addEventListener('storage', event => {
    if (event.key !== cartKey && (event.key !== legacyCartKey || localStorage.getItem(cartKey) !== null)) return;
    if (storedCart() === null) {
      state = {...state,cart:[],nextCartId:1};
      if (cartEdit) finishCartEdit();
      renderCart();
    } else {
      recoverCart().catch(() => reportBackup('Could not read the latest cart from this browser.'));
    }
  });
  void recoverWorkspace();

  let drafts;
  try {
    drafts = read();
    const raw = localStorage.getItem(recoveryKey);
    if (raw) {
      const recovery = unpack(raw);
      if (recovery.version === 1 && validEditor(recovery.editor) && localStorage.getItem(recoveryMarker) !== raw && !drafts.some(d => d.recoverySource === raw)) {
        const next = [...drafts, {id:crypto.randomUUID(),name:String(recovery.name || 'Recovered design').slice(0,80),editor:recovery.editor,recoverySource:raw}];
        write(next);
        drafts = next;
        localStorage.setItem(recoveryMarker, raw);
      }
    }
  } catch (error) {
    status.textContent = 'Saved designs are unavailable: ' + error.message;
    form.querySelector('button').disabled = true;
    return;
  }
  function renderList() {
    list.replaceChildren();
    for (const draft of drafts) {
      const row = document.createElement('li');
      const name = document.createElement('strong'); name.textContent = draft.name;
      const open = document.createElement('button'); open.type='button'; open.textContent='Open';
      const submit = document.createElement('button'); submit.type='button'; submit.textContent='Submit for review';
      const remove = document.createElement('button'); remove.type='button'; remove.textContent='Delete';
      open.setAttribute('aria-label','Open ' + draft.name);
      submit.setAttribute('aria-label','Submit ' + draft.name + ' for review');
      remove.setAttribute('aria-label','Delete ' + draft.name);
      open.onclick = async () => {
        const opening = ++openSequence;
        const revisionAtOpen = editorRevision;
        try {
          open.disabled=true;
          if (!validDraft(draft)) throw Error('This saved design needs a compatible editor.');
          await restoreUploads(draft.editor);
          if (opening !== openSequence) return;
          if (revisionAtOpen !== editorRevision) throw Error('Your current design changed. Open the saved design again when you are ready.');
          restoreCartEditor(draft.editor);
          persistEditor();
          form.elements.name.value = draft.name;
          status.textContent = draft.name + ' opened. Save it again after making changes.';
        } catch (error) { status.textContent = 'Could not open design: ' + error.message; }
        finally { open.disabled=false; }
      };
      submit.onclick = async () => {
        let previous;
        try {
          if (!validDraft(draft)) throw Error('This saved design needs a compatible editor.');
          submit.disabled=true;
          await restoreUploads(draft.editor);
          await verifyUploads(draft.editor);
          // Calculate the line from the exact saved editor, then restore the current workspace.
          previous = cartEditorSnapshot();
          restoreCartEditor(draft.editor);
          const savedLine = line();
          restoreCartEditor(previous); previous = null;
          if (!canAdd(draft.editor.draft,savedLine.prints) || !savedLine.prints.some(print => renderedLayers(print).length)) throw Error('Add artwork before submitting. Background-only designs are not supported for review yet.');
          status.textContent = 'Submitting ' + draft.name + ' for review…';
          const response = await fetch('/api/design-reviews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:draft.id,name:draft.name,line:savedLine})});
          const result = await response.json().catch(()=>({}));
          if (!response.ok || result.id !== draft.id || result.status !== 'submitted') throw Error(result.error || 'Review submission was not confirmed.');
          status.textContent = draft.name + ' was submitted for review.';
        } catch (error) { if (previous) restoreCartEditor(previous); status.textContent = 'Could not submit: ' + error.message; }
        finally { submit.disabled=false; }
      };
      remove.onclick = () => {
        if (!confirm('Delete the saved design “' + draft.name + '” from this browser?')) return;
        try { const next = read().filter(item=>item.id !== draft.id); write(next); drafts=next; renderList(); status.textContent='Saved design deleted.'; }
        catch (error) { status.textContent='Could not delete design: ' + error.message; }
      };
      row.append(name,open,submit,remove); list.append(row);
    }
    if (!drafts.length) { const item=document.createElement('li'); item.textContent='No saved designs yet.'; list.append(item); }
  }
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled) return;
    try {
      const name = form.elements.name.value.trim();
      const editor = cartEditorSnapshot();
      if (!name || name.length > 80) throw Error('Enter a name of up to 80 characters.');
      button.disabled=true;
      await saveUploads(editor);
      const latest = read();
      const existing = latest.find(item => item.name === name);
      if (existing && !validDraft(existing)) throw Error('This name is already used by an incompatible saved design.');
      const next = [...latest.filter(item => item !== existing), {id:crypto.randomUUID(),version:draftVersion,name,editor,...(existing?.recoverySource ? {recoverySource:existing.recoverySource} : {})}];
      write(next); drafts=next; renderList(); status.textContent=name + ' saved in this browser.';
    } catch (error) { status.textContent='Could not save: ' + error.message; }
    finally { button.disabled=false; }
  };
  window.addEventListener('storage', event => {
    if (event.storageArea !== localStorage || (event.key !== key && (event.key !== legacyKey || localStorage.getItem(key) !== null))) return;
    try { drafts = read(); renderList(); }
    catch { status.textContent='Could not read the latest saved designs.'; }
  });
  renderList();
})();
