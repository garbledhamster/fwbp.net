(() => {
  const mount=document.getElementById('canvas-upload-mount');
  if (!mount) return;
  const form=document.createElement('form');
  form.innerHTML='<label>PNG or JPEG, up to 20 MB <input name="file" type="file" accept="image/png,image/jpeg" required></label><label><input name="permission" type="checkbox" required> I have permission to print this design.</label><button type="submit">Add my design</button><p role="status" aria-live="polite"></p>';
  const details=document.createElement('details');
  const label=document.createElement('summary');
  label.textContent='Upload my design';
  details.append(label,form);
  mount.append(details);
  const status=form.querySelector('[role=status]'), button=form.querySelector('button'), urls=[];
  window.addEventListener('pagehide',event=>{if (!event.persisted) urls.forEach(URL.revokeObjectURL);});
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const file=form.elements.file.files[0];
    if (!file || !form.elements.permission.checked) return;
    if (file.size>20*1024*1024 || !['image/png','image/jpeg'].includes(file.type)) {status.textContent='Choose a PNG or JPEG under 20 MB.';return;}
    button.disabled=true; status.textContent='Adding your design…';
    try {
      let result=await fetch('/api/customer-art/session',{method:'POST'});
      if (!result.ok) throw Error('Uploads are unavailable.');
      result=await fetch('/api/customer-art/uploads',{method:'POST',headers:{'Content-Type':file.type,'X-Print-Permission':'yes'},body:file});
      if (!result.ok) {const detail=await result.json().catch(()=>({}));throw Error(detail.error || 'Could not add this design.');}
      const data=await result.json();
      const image=await fetch('/api/customer-art/uploads/'+encodeURIComponent(data.id));
      if (!image.ok) throw Error('Could not open this design.');
      const blob=await image.blob();
      const id='upload:'+data.id;
      const asset={blob,label:'My design',width:data.width,height:data.height};
      const savedLocally=await window.TackleLocalArtwork?.save(id,asset);
      const src=URL.createObjectURL(blob);
      if (!window.TacklePrivateArtwork?.add(id,{...asset,src})) {
        URL.revokeObjectURL(src); throw Error('Choose the tee front and make room for another design.');
      }
      urls.push(src);
      status.textContent=savedLocally === false
        ? 'Artwork added. Browser storage is unavailable, so the image may be lost if you refresh.'
        : 'Your design was added privately.';
      form.reset();
    } catch(error) { status.textContent=error.message || 'Could not add this design.'; }
    finally {button.disabled=false;}
  });
})();
