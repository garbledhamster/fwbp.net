(() => {
  const action = document.createElement('button');
  action.type = 'button';
  action.textContent = 'Download print proof';
  const status = document.createElement('p');
  status.setAttribute('role','status');
  status.hidden = true;
  const panel = document.createElement('div');
  panel.className = 'designer-print-proof';
  panel.append(action,status);
  document.querySelector('.designer-private-actions').prepend(panel);

  async function getImage(key) {
    const asset = artwork[key];
    if (!asset?.src) throw Error('An artwork source is missing. Reopen the draft or replace the missing art.');
    const image = new Image();
    image.src = asset.src;
    await image.decode();
    return image;
  }

  async function exportLayer(layer, clip) {
    if (layer.kind === 'text') {
      const artRanges = layer.artRanges ?? [];
      const keys = new Set(artRanges.map(range => range.art));
      const artImages = Object.fromEntries(await Promise.all([...keys].map(async key => [key,await getImage(key)])));
      return {kind:'text', geometry:layer.geometry, clip, text:layer.text,
        style:{...layer.style,...(layer.tint ? {color:layer.tint} : {})}, artRanges, artImages};
    }
    return {
      kind:'image',
      image:await getImage(layer.art),
      geometry:layer.geometry,
      clip,
      tint:layer.tint ?? inkColors[layer.ink],
      source:qualitySource(layer.art)
    };
  }

  const describe = message => {
    status.hidden = false;
    status.textContent = message;
  };

  action.addEventListener('click',async () => {
    action.disabled = true;
    status.hidden = true;
    try {
      const productVariant = variant(state);
      const {side,layouts} = canvasEditor.getDraft();
      const productKey = layoutKey(state);
      const print = formattedPrints().find(placement => placement.label === side);
      if (!print || !TacklePrintExport.supports(productVariant,side)) {
        throw Error('This placement has no verified print template. You can still save the design.');
      }
      const backgrounds = (print.gridSettings?.backgrounds ?? []).map(fill => ({kind:'fill', bounds:fill, color:fill.color}));
      const layers = renderedLayers(print);
      if (!layers.length && !backgrounds.length) throw Error('Add something to this side before downloading a proof.');
      const view = layouts.get(productKey + ':' + side);
      if (layers.some(layer => layer.kind === 'text')) await document.fonts.load('900 16px TacklePrintFont');
      const resolved = await Promise.all(layers.map(layer => exportLayer(layer,TackleCanvas.clipInView(side,view,layer.geometry))));
      const composition = {variant:productVariant,placement:side,layers:[...backgrounds,...resolved]};
      const canvas = TacklePrintExport.render(composition);
      const png = await TacklePrintExport.png(canvas);
      const url = URL.createObjectURL(png);
      const download = document.createElement('a');
      download.href = url;
      download.download = 'fwbp-' + side.toLowerCase() + '-print-proof.png';
      download.click();
      setTimeout(() => URL.revokeObjectURL(url),60_000);
      const lowImage = resolved.filter(layer => layer.kind === 'image').some(layer => TacklePrintQuality.assess({
        variant:productVariant,placement:side,source:layer.source?.vector ? layer.source : {
          width:layer.image.naturalWidth,height:layer.image.naturalHeight
        },geometry:layer.geometry
      }).status === 'low');
      const lowLetters = TacklePrintExport.letterSourceDpi(composition)
        .some(letter => !qualitySource(letter.art)?.vector && letter.dpi < TacklePrintQuality.minDpi);
      describe(lowImage || lowLetters ? 'Proof downloaded. Some source artwork is below 200 DPI at this size.' : '200 DPI print proof downloaded.');
    } catch (error) {
      describe(error.message);
    } finally {
      action.disabled = false;
    }
  });
})();
