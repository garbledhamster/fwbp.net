// Advisory only: checkout must independently verify immutable sources and templates.
(() => {
  const minDpi = 200;
  const templates = Object.freeze({
    '4874:Front': {width:12,height:16},
    '16884:Front': {width:12,height:16},
    '16884:Back': {width:12,height:16}
  });
  function assess({variant, placement, source, geometry, embroidery}) {
    if (embroidery) return {status:'unverified'};
    const plane = templates[`${variant}:${placement}`];
    if (!plane || !source || !geometry) return {status:'unverified'};
    if (source.vector === true) return {status:'vector'};
    const {width,height} = source;
    const {size,height:vertical = size} = geometry;
    if (![width,height,size,vertical].every(n => Number.isFinite(n) && n > 0)) return {status:'unverified'};
    // The editor fits the whole source into a square of `size` percent of
    // the plane width, then scales that square vertically. Cropping cannot
    // create detail, so use the full layer even when it extends past a cell.
    const square = plane.width * size / 100;
    const squareHeight = plane.width * vertical / 100;
    const dpi = Math.min(Math.max(width,height) / square, Math.max(width,height) / squareHeight);
    return {status:dpi >= minDpi ? 'adequate' : 'low', dpi, maxSquareInches:Math.max(width,height) / minDpi};
  }
  const template = (variant,placement) => templates[`${variant}:${placement}`];
  globalThis.TacklePrintQuality = {assess,minDpi,template};
})();
