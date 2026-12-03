(() => {
  const number = (value, fallback) => Number.isFinite(value) ? value : fallback;
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const rounded = value => Math.round(value * 1000) / 1000;
  const aspect = value => value > 0 && Number.isFinite(value) ? value : 1;

  function bound(geometry, ratio = 1) {
    ratio = aspect(ratio);
    const maxWidth = Math.min(100, 100 * ratio);
    const size = rounded(clamp(number(geometry.size, 50), Math.min(20, maxWidth * .22), maxWidth));
    const halfWidth = size / 2;
    const halfHeight = Math.min(50, size / (2 * ratio));
    return {
      x:rounded(clamp(number(geometry.x, 50), halfWidth, 100 - halfWidth)),
      y:rounded(clamp(number(geometry.y, 50), halfHeight, 100 - halfHeight)),
      size
    };
  }

  function arrange(layers, mode, ratio = 1) {
    ratio = aspect(ratio);
    const arranged = layers.map(layer => ({...layer, geometry:bound(layer.geometry, ratio)}));
    if (mode === "row" || mode === "column") {
      const row = mode === "row";
      const extents = arranged.map(layer => row ? layer.geometry.size : layer.geometry.size / ratio);
      const occupied = extents.reduce((sum, size) => sum + size, 0);
      if (occupied > 100.0001) return null;
      const gaps = Math.max(1, arranged.length - 1);
      const gap = Math.max(0, Math.min(8, (100 - occupied) / gaps));
      let next = (100 - occupied - gap * (arranged.length - 1)) / 2;
      return arranged.map((layer, index) => {
        const center = next + extents[index] / 2;
        next += extents[index] + gap;
        return {...layer, geometry:bound({...layer.geometry, x:row ? center : 50, y:row ? 50 : center}, ratio)};
      });
    }
    return arranged.map(layer => {
      const {geometry} = layer;
      const horizontal = {left:0, center:50, right:100};
      const vertical = {top:0, middle:50, bottom:100};
      return {...layer, geometry:bound({...geometry, x:horizontal[mode] ?? geometry.x, y:vertical[mode] ?? geometry.y}, ratio)};
    });
  }

  globalThis.TacklePlacement = {bound, arrange};
})();

