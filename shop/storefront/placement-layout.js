(() => {
  const number = (value, fallback) => Number.isFinite(value) ? value : fallback;
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const rounded = value => Math.round(value * 1000) / 1000;
  const aspect = value => value > 0 && Number.isFinite(value) ? value : 1;
  const printArea = {x:0,y:0,width:100,height:100};

  function rotationOf(value) {
    return ((Math.round(number(value,0)) + 180) % 360 + 360) % 360 - 180;
  }

  function turn(rotation) {
    const radians = rotation * Math.PI / 180;
    return {cos:Math.cos(radians),sin:Math.sin(radians)};
  }

  function footprint(geometry) {
    const {cos,sin} = turn(geometry.rotation ?? 0);
    return geometry.size * (Math.abs(cos) + Math.abs(sin));
  }

  function bound(geometry, ratio = 1, minimum = 20, overflow = false) {
    ratio = aspect(ratio);
    const maxWidth = Math.min(100, 100 * ratio);
    const size = rounded(clamp(number(geometry.size, 50), Math.min(minimum, maxWidth * .22), maxWidth));
    const rotation = rotationOf(geometry.rotation);
    const opacity = Math.round(clamp(number(geometry.opacity,100),0,100));
    // Let the center travel past the guide while keeping the piece near a printable edge.
    const inset = (overflow ? -size * .35 : footprint({size,rotation}) / 2);
    const xInset = Math.min(50,inset), yInset = Math.min(50,inset / ratio);
    return {
      x:rounded(clamp(number(geometry.x, 50), xInset, 100 - xInset)),
      y:rounded(clamp(number(geometry.y, 50), yInset, 100 - yInset)),
      size, ...(rotation ? {rotation} : {}), ...(opacity === 100 ? {} : {opacity})
    };
  }

  function arrange(layers, mode, ratio = 1) {
    ratio = aspect(ratio);
    if (mode === "row" || mode === "column") {
      const row = mode === "row";
      const extents = layers.map(layer => footprint(layer.geometry) / (row ? 1 : ratio));
      const occupied = extents.reduce((sum, size) => sum + size, 0);
      if (occupied > 100.0001 || layers.some(layer => footprint(layer.geometry) > (row ? 100 * ratio : 100) + .0001)) return null;
      const gaps = Math.max(1, layers.length - 1);
      const gap = Math.max(0, Math.min(8, (100 - occupied) / gaps));
      let next = (100 - occupied - gap * (layers.length - 1)) / 2;
      return layers.map((layer, index) => {
        const center = next + extents[index] / 2;
        next += extents[index] + gap;
        return {...layer, geometry:{...layer.geometry, x:row ? rounded(center) : 50, y:row ? 50 : rounded(center)}};
      });
    }
    return layers.map(layer => {
      const {geometry} = layer;
      const halfWidth = Math.min(50,footprint(geometry) / 2);
      const halfHeight = Math.min(50,footprint(geometry) / (2 * ratio));
      const horizontal = {left:halfWidth, center:50, right:100 - halfWidth};
      const vertical = {top:halfHeight, middle:50, bottom:100 - halfHeight};
      return {...layer, geometry:{...geometry, x:rounded(horizontal[mode] ?? geometry.x), y:rounded(vertical[mode] ?? geometry.y)}};
    });
  }

  function arrangeInCell(layers, mode, ratio, cell) {
    const {x, y, width, height} = cell;
    const cellRatio = ratio * height / width;
    const localLayers = layers.map(layer => ({...layer, geometry:{
      ...layer.geometry,
      x:(layer.geometry.x - x) * 100 / width,
      y:(layer.geometry.y - y) * 100 / height,
      size:layer.geometry.size * 100 / width
    }}));
    const arranged = arrange(localLayers, mode, cellRatio);
    return arranged?.map(layer => ({...layer, geometry:{
      ...layer.geometry,
      x:rounded(x + layer.geometry.x * width / 100),
      y:rounded(y + layer.geometry.y * height / 100),
      size:rounded(layer.geometry.size * width / 100)
    }})) ?? null;
  }

  function fillCell(geometry, ratio, cell, fraction) {
    const turnExtent = footprint({size:1,rotation:geometry.rotation});
    // Keep a sub-pixel inset after rounding the artwork center and width.
    const edge = .001;
    const width = Math.min(cell.width - 2 * edge, (cell.height - 2 * edge) * ratio);
    const size = Math.floor(width * fraction / turnExtent * 1000) / 1000;
    const xInset = size * turnExtent / 2 + edge;
    const yInset = size * turnExtent / (2 * ratio) + edge;
    return {...geometry, size,
      x:rounded(clamp(geometry.x,cell.x + xInset,cell.x + cell.width - xInset)),
      y:rounded(clamp(geometry.y,cell.y + yInset,cell.y + cell.height - yInset))
    };
  }

  function clipPath({x,y,size,rotation = 0}, ratio, cell = printArea, outside = false) {
    const {x:clipX,y:clipY,width,height:clipHeight} = cell ?? printArea;
    if (rotation || outside) {
      const halfWidth = footprint({size,rotation}) / 2, halfHeight = halfWidth / ratio;
      if (x - halfWidth >= clipX && x + halfWidth <= clipX + width
          && y - halfHeight >= clipY && y + halfHeight <= clipY + clipHeight) return "";
      const {cos,sin} = turn(rotation);
      // The clip stays in guide coordinates as the square artwork rotates underneath it.
      const vertices = [[clipX,clipY],[clipX + width,clipY],[clipX + width,clipY + clipHeight],[clipX,clipY + clipHeight]];
      const points = vertices.map(([pointX,pointY]) => {
        const dx = pointX - x, dy = (pointY - y) * ratio;
        return rounded(50 + (dx * cos + dy * sin) * 100 / size) + "% "
          + rounded(50 + (dy * cos - dx * sin) * 100 / size) + "%";
      });
      if (outside) return "polygon(evenodd,0% 0%,100% 0%,100% 100%,0% 100%,0% 0%," + [...points,points[0]].join(",") + ")";
      return "polygon(" + points.join(",") + ")";
    }
    const height = size / ratio, left = x - size / 2, top = y - height / 2;
    const inset = [
      (clipY - top) / height, (left + size - clipX - width) / size,
      (top + height - clipY - clipHeight) / height, (clipX - left) / size
    ].map(value=>rounded(clamp(value,0,1) * 100));
    return inset.some(Boolean) ? "inset(" + inset.map(value=>value + "%").join(" ") + ")" : "";
  }

  globalThis.TacklePlacement = {bound, arrange, arrangeInCell, fillCell, clipPath};
})();

