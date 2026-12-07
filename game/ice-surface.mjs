const vertexSource = `#version 300 es
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

const fragmentSource = `#version 300 es
precision highp float;
uniform sampler2D ice;
uniform vec4 view;
uniform vec4 ground;
uniform float softness;
out vec4 color;

void main() {
  float y = 1.0 - gl_FragCoord.y / view.y;
  float perspective = max(0.01, (y - ground.x) / (ground.y - ground.x));
  float across = (gl_FragCoord.x - view.x * 0.5) / (ground.z * perspective) + ground.w * 0.23;
  float ahead = 8.0 / perspective - 8.0;
  vec2 position = vec2(across / 4.2, (view.z + ahead) / 20.0);
  vec3 atlas = texture(ice, position).rgb;
  vec3 grain = texture(ice, position.yx * 2.3 + vec2(0.29, 0.71)).rgb;
  vec3 surface = mix(atlas, grain, 0.32);
  surface = mix(surface, vec3(0.66, 0.72, 0.80), (1.0 - smoothstep(0.38, 0.82, y)) * 0.39);
  // Start the moving ground at the lake horizon, so the visible ice is one
  // plane rather than a stationary plate joined to a moving foreground.
  float blend = smoothstep(ground.x, ground.x + 0.035, y) * softness;
  color = vec4(surface, blend);
}`;

let surface;
function makeSurface() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {
    alpha: true, premultipliedAlpha: false, antialias: false,
    depth: false, stencil: false, powerPreference: 'low-power',
  });
  if (!gl) return null;
  const shaders = [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]].map(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  });
  const program = gl.createProgram();
  for (const shader of shaders) gl.attachShader(program, shader);
  gl.linkProgram(program);
  for (const shader of shaders) gl.deleteShader(shader);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
  if (anisotropy) {
    const maximum = gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
    gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maximum));
  }
  return { canvas, gl, texture, source: null,
    view: gl.getUniformLocation(program, 'view'), ground: gl.getUniformLocation(program, 'ground'),
    softness: gl.getUniformLocation(program, 'softness') };
}

// The shore remains a backdrop; all visible ice shares the projected plane.
export function paintIceSurface(ctx, image, { w, h, horizon, feet, spread, distance, lane, reduced }) {
  if (surface === undefined) surface = makeSurface();
  if (!surface || surface.gl.isContextLost()) return false;
  const { canvas, gl } = surface;
  const scale = Math.min(1.35, 1300 / w, 1000 / h);
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
  if (surface.source !== image) {
    surface.source = image;
    gl.bindTexture(gl.TEXTURE_2D, surface.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  gl.uniform4f(surface.view, width, height, reduced ? 0 : distance, 0);
  gl.uniform4f(surface.ground, horizon / h, feet / h, spread * scale, lane);
  gl.uniform1f(surface.softness, 1);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.drawImage(canvas, 0, 0, w, h);
  return true;
}
