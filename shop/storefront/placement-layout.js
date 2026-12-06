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
    const width = geometry.size, height = geometry.height ?? width;
    return {
      width:width * Math.abs(cos) + height * Math.abs(sin),
      height:width * Math.abs(sin) + height * Math.abs(cos)
    };
  }

  function bound(geometry, ratio = 1, minimum = 20, overflow = false) {
    ratio = aspect(ratio);
    const separate = Number.isFinite(geometry.height);
    const maxWidth = (separate ? 100 : Math.min(100, 100 * ratio)) * (overflow ? 2 : 1);
    const maxHeight = Math.min(300,100 * ratio) * (overflow ? 2 : 1);
    const size = rounded(clamp(number(geometry.size, 50), Math.min(minimum, maxWidth * .22), maxWidth));
    const height = separate ? rounded(clamp(geometry.height,Math.min(minimum,maxHeight * .22),maxHeight)) : size;
    const rotation = rotationOf(geometry.rotation);
    const opacity = Math.round(clamp(number(geometry.opacity,100),0,100));
    // Let the center travel past the guide while keeping the piece near a printable edge.
    const extent = footprint({size,height,rotation});
    const xInset = Math.min(50,overflow ? -size * .35 : extent.width / 2);
    const yInset = Math.min(50,overflow ? Math.max(-35,-height * .35 / ratio) : extent.height / (2 * ratio));
    return {
      x:rounded(clamp(number(geometry.x, 50), xInset, 100 - xInset)),
      y:rounded(clamp(number(geometry.y, 50), yInset, 100 - yInset)),
      size, ...(separate ? {height} : {}), ...(rotation ? {rotation} : {}), ...(opacity === 100 ? {} : {opacity}),
      ...(geometry.parentCell === 'area' || /^r[1-9]\d*c[1-9]\d*$/.test(geometry.parentCell ?? '') ? {parentCell:geometry.parentCell} : {})
    };
  }

  function arrange(layers, mode, ratio = 1) {
    ratio = aspect(ratio);
    if (mode === "row" || mode === "column") {
      const row = mode === "row";
      const boxes = layers.map(layer => footprint(layer.geometry));
      const extents = boxes.map(box => row ? box.width : box.height / ratio);
      const occupied = extents.reduce((sum, size) => sum + size, 0);
      if (occupied > 100.0001 || boxes.some(box => (row ? box.height / ratio : box.width) > 100.0001)) return null;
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
      const extent = footprint(geometry);
      const halfWidth = Math.min(50,extent.width / 2);
      const halfHeight = Math.min(50,extent.height / (2 * ratio));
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
      size:layer.geometry.size * 100 / width,
      ...(layer.geometry.height === undefined ? {} : {height:layer.geometry.height * 100 / width})
    }}));
    const arranged = arrange(localLayers, mode, cellRatio);
    return arranged?.map(layer => ({...layer, geometry:{
      ...layer.geometry,
      x:rounded(x + layer.geometry.x * width / 100),
      y:rounded(y + layer.geometry.y * height / 100),
      size:rounded(layer.geometry.size * width / 100),
      ...(layer.geometry.height === undefined ? {} : {height:rounded(layer.geometry.height * width / 100)})
    }})) ?? null;
  }

  function fillCell(geometry, ratio, cell, fraction) {
    const turnExtent = footprint(geometry);
    // Keep a sub-pixel inset after rounding each size and the artwork center.
    const edge = .001;
    const factor = Math.min((cell.width - 2 * edge) / turnExtent.width, (cell.height - 2 * edge) * ratio / turnExtent.height) * fraction;
    const size = Math.floor(geometry.size * factor * 1000) / 1000;
    const xInset = turnExtent.width * factor / 2 + edge;
    const yInset = turnExtent.height * factor / (2 * ratio) + edge;
    return {...geometry, size,...(geometry.height === undefined ? {} : {height:Math.floor(geometry.height * factor * 1000) / 1000}),
      x:rounded(clamp(geometry.x,cell.x + xInset,cell.x + cell.width - xInset)),
      y:rounded(clamp(geometry.y,cell.y + yInset,cell.y + cell.height - yInset))
    };
  }

  function clipPath({x,y,size,height:layerHeight = size,rotation = 0}, ratio, cell = printArea, outside = false) {
    const {x:clipX,y:clipY,width,height:clipHeight} = cell ?? printArea;
    if (cell?.shape === 'circle' || cell?.shape === 'diamond') {
      const {cos,sin} = turn(rotation);
      const count = cell.shape === 'circle' ? 96 : 4;
      const points = Array.from({length:count},(_,i) => {
        const angle = -Math.PI / 2 + i * Math.PI * 2 / count;
        const dx = clipX + width * (1 + Math.cos(angle)) / 2 - x;
        const dy = (clipY + clipHeight * (1 + Math.sin(angle)) / 2 - y) * ratio;
        return rounded(50 + (dx * cos + dy * sin) * 100 / size) + '% '
          + rounded(50 + (dy * cos - dx * sin) * 100 / layerHeight) + '%';
      });
      if (outside) return 'polygon(evenodd,0% 0%,100% 0%,100% 100%,0% 100%,0% 0%,' + [...points,points[0]].join(',') + ')';
      return 'polygon(' + points.join(',') + ')';
    }
    if (rotation || outside) {
      const extent = footprint({size,height:layerHeight,rotation});
      const halfWidth = extent.width / 2, halfHeight = extent.height / (2 * ratio);
      if (x - halfWidth >= clipX && x + halfWidth <= clipX + width
          && y - halfHeight >= clipY && y + halfHeight <= clipY + clipHeight) return "";
      const {cos,sin} = turn(rotation);
      // Map the stationary guide into the artwork before its CSS transform.
      const vertices = [[clipX,clipY],[clipX + width,clipY],[clipX + width,clipY + clipHeight],[clipX,clipY + clipHeight]];
      const points = vertices.map(([pointX,pointY]) => {
        const dx = pointX - x, dy = (pointY - y) * ratio;
        return rounded(50 + (dx * cos + dy * sin) * 100 / size) + "% "
          + rounded(50 + (dy * cos - dx * sin) * 100 / layerHeight) + "%";
      });
      if (outside) return "polygon(evenodd,0% 0%,100% 0%,100% 100%,0% 100%,0% 0%," + [...points,points[0]].join(",") + ")";
      return "polygon(" + points.join(",") + ")";
    }
    const height = layerHeight / ratio, left = x - size / 2, top = y - height / 2;
    const inset = [
      (clipY - top) / height, (left + size - clipX - width) / size,
      (top + height - clipY - clipHeight) / height, (clipX - left) / size
    ].map(value=>rounded(clamp(value,0,1) * 100));
    return inset.some(Boolean) ? "inset(" + inset.map(value=>value + "%").join(" ") + ")" : "";
  }

  globalThis.TacklePlacement = {bound, arrange, arrangeInCell, fillCell, clipPath};
})();

