(() => {
  const number = (value, fallback) => Number.isFinite(value) ? value : fallback;
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const rounded = value => Math.round(value * 1000) / 1000;
  const aspect = value => value > 0 && Number.isFinite(value) ? value : 1;

  function bound(geometry, ratio = 1, minimum = 20) {
    ratio = aspect(ratio);
    const maxWidth = Math.min(100, 100 * ratio);
    const size = rounded(clamp(number(geometry.size, 50), Math.min(minimum, maxWidth * .22), maxWidth));
    const halfWidth = size / 2;
    const halfHeight = Math.min(50, size / (2 * ratio));
    return {
      x:rounded(clamp(number(geometry.x, 50), halfWidth, 100 - halfWidth)),
      y:rounded(clamp(number(geometry.y, 50), halfHeight, 100 - halfHeight)),
      size
    };
  }

  function arrange(layers, mode, ratio = 1, minimum = 20) {
    ratio = aspect(ratio);
    const arranged = layers.map(layer => ({...layer, geometry:bound(layer.geometry, ratio, minimum)}));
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
        return {...layer, geometry:bound({...layer.geometry, x:row ? center : 50, y:row ? 50 : center}, ratio, minimum)};
      });
    }
    return arranged.map(layer => {
      const {geometry} = layer;
      const horizontal = {left:0, center:50, right:100};
      const vertical = {top:0, middle:50, bottom:100};
      return {...layer, geometry:bound({...geometry, x:horizontal[mode] ?? geometry.x, y:vertical[mode] ?? geometry.y}, ratio, minimum)};
    });
  }

  function arrangeInCell(layers, mode, ratio, minimum, cell) {
    const {x, y, width, height} = cell;
    const cellRatio = ratio * height / width;
    const localLayers = layers.map(layer => ({...layer, geometry:{
      x:(layer.geometry.x - x) * 100 / width,
      y:(layer.geometry.y - y) * 100 / height,
      size:layer.geometry.size * 100 / width
    }}));
    const group = mode === "row" || mode === "column";
    if (group && localLayers.some(({geometry}) => geometry.size > 100 * Math.min(1, cellRatio) + .005)) return null;
    const arranged = arrange(localLayers, mode, cellRatio, minimum * 100 / width);
    return arranged?.map(layer => ({...layer, geometry:{
      x:rounded(x + layer.geometry.x * width / 100),
      y:rounded(y + layer.geometry.y * height / 100),
      size:rounded(layer.geometry.size * width / 100)
    }})) ?? null;
  }

  function clipPath({x,y,size}, ratio, cell) {
    if (!cell) return "";
    const height = size / ratio, left = x - size / 2, top = y - height / 2;
    const inset = [
      (cell.y - top) / height, (left + size - cell.x - cell.width) / size,
      (top + height - cell.y - cell.height) / height, (cell.x - left) / size
    ].map(value=>rounded(clamp(value,0,1) * 100));
    return inset.some(Boolean) ? "inset(" + inset.map(value=>value + "%").join(" ") + ")" : "";
  }

  globalThis.TacklePlacement = {bound, arrange, arrangeInCell, clipPath};
})();

