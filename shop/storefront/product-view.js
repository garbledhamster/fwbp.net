(() => {
  const TAU = Math.PI * 2;
  const angleOf = angle => ((angle + Math.PI) % TAU + TAU) % TAU - Math.PI;
  const ellipse = (ctx,x,y,rx,ry) => { ctx.beginPath(); ctx.ellipse(x,y,rx,ry,0,0,TAU); };
  function glaze(ctx, x, width, colors) {
    const color = ctx.createLinearGradient(x,0,x + width,0);
    const stops = [0,.18,.43,.77,1];
    stops.forEach((stop,i) => color.addColorStop(stop,colors[i]));
    return color;
  }

  function drawMug(canvas, texture, spec, black, angle) {
    const ctx = canvas.getContext('2d');
    const scale = Math.min(280 / spec.body, 262 / spec.diameter);
    const radius = spec.diameter * scale / 2;
    const height = spec.body * scale;
    const x = 310, y = 225 - height / 2, rim = radius * .17;
    const yaw = angle * Math.PI / 180;
    const wrap = spec.width / spec.diameter;
    const printableHeight = spec.height * scale;
    const ceramic = black ? ['#151b20','#42494d','#333a3e','#252a2d','#101618']
      : ['#a8afb0','#e5e8e7','#fefdfb','#e7e8e2','#aeb5b4'];
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const shadow = ctx.createRadialGradient(328,y + height + rim + 16,4,328,y + height + rim + 16,radius * 1.75);
    shadow.addColorStop(0,'#24322e52');
    shadow.addColorStop(.6,'#24322e23');
    shadow.addColorStop(1,'#24322e00');
    ctx.save();
    ctx.translate(0,(y + height + rim + 16) * .76);
    ctx.scale(1,.24);
    ctx.fillStyle = shadow;
    ctx.fillRect(0,0,canvas.width,canvas.height * 5);
    ctx.restore();

    const handleAngle = Math.PI - yaw;
    const sin = Math.sin(handleAngle);
    const handleInFront = Math.cos(handleAngle) > 0;
    function handle() {
      const reach = radius * sin;
      const near = x + reach * .87;
      const outer = x + reach * 1.72;
      const top = y + height * .22, bottom = y + height * .82;
      ctx.beginPath();
      ctx.moveTo(near,top);
      ctx.bezierCurveTo(outer,top - height * .18,outer,bottom - height * .08,near,bottom);
      ctx.lineWidth = radius * .21;
      ctx.lineCap = 'round';
      ctx.strokeStyle = ceramic[4];
      ctx.stroke();
      ctx.lineWidth = radius * .17;
      ctx.strokeStyle = glaze(ctx,Math.min(near,outer),Math.max(1,Math.abs(outer - near)),ceramic);
      ctx.stroke();
    }
    if (!handleInFront) handle();

    ctx.beginPath();
    ctx.ellipse(x,y,radius,rim,0,Math.PI,TAU);
    ctx.ellipse(x,y + height,radius,rim,0,0,Math.PI);
    ctx.closePath();
    ctx.fillStyle = glaze(ctx,x - radius,radius * 2,ceramic);
    ctx.fill();

    const left = Math.ceil(x - radius), right = Math.floor(x + radius);
    for (let pixel = left; pixel < right; pixel++) {
      const theta = Math.asin((pixel + .5 - x) / radius);
      const surface = angleOf(yaw + theta);
      if (Math.abs(surface) >= wrap) continue;
      const textureX = (.5 + surface / (2 * wrap)) * (texture.width - 1);
      // A pitched view reveals the rim and makes a horizontal wrap follow the curve.
      const printTop = y + (height - printableHeight) / 2 + rim * Math.cos(theta);
      ctx.drawImage(texture,textureX,0,1,texture.height,pixel,printTop,1,printableHeight);
    }
    if (handleInFront) handle();

    ellipse(ctx,x,y,radius,rim);
    ctx.fillStyle = glaze(ctx,x - radius,radius * 2,ceramic);
    ctx.fill();
    ellipse(ctx,x,y + 1,radius * .93,rim * .78);
    const inside = ctx.createLinearGradient(0,y - rim,0,y + rim);
    inside.addColorStop(0,black ? '#080b0d' : '#818d8c');
    inside.addColorStop(1,black ? '#44494b' : '#eeeee9');
    ctx.fillStyle = inside;
    ctx.fill();
  }

  function drawHatPanel(canvas, panel, color) {
    const ctx = canvas.getContext('2d');
    const back = panel === 'back';
    ctx.clearRect(0,0,500,500);
    ctx.save();
    if (panel === 'right') { ctx.translate(500,0); ctx.scale(-1,1); }
    ellipse(ctx,250,366,back ? 163 : 195,22);
    ctx.fillStyle = '#1b302b1a';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(back ? 89 : 114,319);
    ctx.bezierCurveTo(back ? 87 : 107,170,177,136,250,140);
    ctx.bezierCurveTo(337,140,403,203,411,320);
    ctx.quadraticCurveTo(261,365,back ? 89 : 114,319);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#12272254';
    ctx.lineWidth = 2.5;
    ctx.fill(); ctx.stroke();
    ctx.save(); ctx.clip();
    const shade = ctx.createLinearGradient(95,135,367,350);
    shade.addColorStop(0,'#ffffff36'); shade.addColorStop(.4,'#ffffff12'); shade.addColorStop(1,'#17282243');
    ctx.fillStyle = shade; ctx.fillRect(75,135,350,220);
    ctx.restore();
    ctx.beginPath();
    if (back) {
      ctx.moveTo(202,340); ctx.quadraticCurveTo(250,279,298,340);
      ctx.quadraticCurveTo(252,354,202,340);
      ctx.fillStyle = '#f7f3ed'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(252,146); ctx.quadraticCurveTo(252,205,250,250); ctx.stroke();
    } else {
      ctx.moveTo(118,316); ctx.quadraticCurveTo(137,340,239,340);
      ctx.quadraticCurveTo(139,380,43,353); ctx.quadraticCurveTo(38,345,118,316);
      ctx.fillStyle = color; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(226,145); ctx.quadraticCurveTo(184,171,164,322); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(273,146); ctx.quadraticCurveTo(329,165,349,326); ctx.stroke();
    }
    ctx.restore();
  }

  function createMug(canvas, slider) {
    const texture = document.createElement('canvas');
    const tint = document.createElement('canvas');
    const ctx = texture.getContext('2d');
    const tintCtx = tint.getContext('2d');
    const images = new Map();
    let spec, black, request = 0;
    let drag;
    const paint = () => { if (spec) drawMug(canvas,texture,spec,black,Number(slider.value)); };
    slider.addEventListener('input',paint);
    canvas.addEventListener('pointerdown',event => {
      if (!event.isPrimary || event.button !== 0) return;
      drag = {id:event.pointerId,x:event.clientX, angle:Number(slider.value)};
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove',event => {
      if (drag?.id !== event.pointerId) return;
      const amount = 360 * (event.clientX - drag.x) / canvas.clientWidth;
      slider.value = (Math.round(drag.angle + amount) % 360 + 360) % 360;
      paint();
    });
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      canvas.addEventListener(type,event => { if (drag?.id === event.pointerId) drag = null; });
    }

    function loadImage(src) {
      if (!images.has(src)) {
        const image = new Image();
        image.src = src;
        images.set(src,image.decode().then(() => image,() => null));
      }
      return images.get(src);
    }

    function traceCell(cell,width,height) {
      const x=cell.x*width/100,y=cell.y*height/100,w=cell.width*width/100,h=cell.height*height/100;
      ctx.beginPath();
      if(cell.shape==='circle') ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);
      else if(cell.shape==='diamond') {
        ctx.moveTo(x+w/2,y);
        ctx.lineTo(x+w,y+h/2);
        ctx.lineTo(x+w/2,y+h);
        ctx.lineTo(x,y+h/2);
        ctx.closePath();
      } else ctx.rect(x,y,w,h);
    }

    async function refresh(options) {
      const id = ++request;
      const {area,color,layers,backgrounds} = options;
      spec = area;
      black = color === 'Black';
      canvas.dataset.ready = 'false';
      const artwork = await Promise.all(layers.map(layer => loadImage(layer.src)));
      if (id !== request) return;
      const width = texture.width = 1200;
      const height = texture.height = Math.round(width * area.height / area.width);
      for (const fill of backgrounds) {
        ctx.fillStyle = fill.color;
        traceCell(fill,width,height);
        ctx.fill();
      }
      layers.forEach(({geometry,clip,ink,preSized},index) => {
        const image = artwork[index];
        if (!image) return;
        const size = width * geometry.size / 100;
        const scale = size / Math.max(image.naturalWidth,image.naturalHeight);
        const w = preSized ? size : image.naturalWidth * scale;
        const h = (preSized ? size : image.naturalHeight * scale) * (geometry.height ?? geometry.size) / geometry.size;
        let mark = image;
        if (ink) {
          tint.width = Math.ceil(w); tint.height = Math.ceil(h);
          tintCtx.drawImage(image,0,0,w,h);
          tintCtx.globalCompositeOperation = 'source-in';
          tintCtx.fillStyle = ink;
          tintCtx.fillRect(0,0,w,h);
          mark = tint;
        }
        ctx.save();
        if (clip) {
          traceCell(clip,width,height);
          ctx.clip();
        }
        ctx.translate(geometry.x * width / 100,geometry.y * height / 100);
        ctx.rotate((geometry.rotation ?? 0) * Math.PI / 180);
        ctx.globalAlpha = (geometry.opacity ?? 100) / 100;
        ctx.drawImage(mark,-w / 2,-h / 2,w,h);
        ctx.restore();
      });
      paint();
      canvas.dataset.ready = 'true';
    }
    return {refresh};
  }

  globalThis.TackleProductView = {createMug,drawHatPanel};
})();
