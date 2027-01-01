export class GLError extends Error {}
export function createContext(canvas, { capture = false, antialias = false } = {}) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: !!capture,
    powerPreference: 'high-performance',
    desynchronized: false,
  });
  if (!gl) throw new GLError('WebGL2 is not available in this browser.');
  return gl;
}
export function getCaps(gl) {
  const ext = (n) => gl.getExtension(n);
  const caps = {
    colorBufferFloat: !!ext('EXT_color_buffer_float'),
    colorBufferHalfFloat: !!ext('EXT_color_buffer_half_float'),
    floatBlend: !!ext('EXT_float_blend'),
    floatLinear: !!ext('OES_texture_float_linear'),
    aniso: ext('EXT_texture_filter_anisotropic'),
    timer: ext('EXT_disjoint_timer_query_webgl2'),
    parallelCompile: ext('KHR_parallel_shader_compile'),
    clipControl: ext('EXT_clip_control'),
    maxAniso: 1,
    maxSamples: gl.getParameter(gl.MAX_SAMPLES),
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    renderer: 'unknown',
  };
  if (!caps.colorBufferFloat) throw new GLError('EXT_color_buffer_float is required (HDR render targets).');
  if (caps.aniso) caps.maxAniso = gl.getParameter(caps.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
  const dbg = ext('WEBGL_debug_renderer_info');
  if (dbg) caps.renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
  caps.samplesFor = (fmt) => Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES) || []);
  return caps;
}
export function formats(gl) {
  return {
    rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
    srgb8: [gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE],
    rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT],
    rgba32f: [gl.RGBA32F, gl.RGBA, gl.FLOAT],
    rg16f: [gl.RG16F, gl.RG, gl.HALF_FLOAT],
    rg32f: [gl.RG32F, gl.RG, gl.FLOAT],
    r16f: [gl.R16F, gl.RED, gl.HALF_FLOAT],
    r32f: [gl.R32F, gl.RED, gl.FLOAT],
    r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE],
    rg8: [gl.RG8, gl.RG, gl.UNSIGNED_BYTE],
    r11g11b10f: [gl.R11F_G11F_B10F, gl.RGB, gl.UNSIGNED_INT_10F_11F_11F_REV],
    rgb10a2: [gl.RGB10_A2, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV],
    r32ui: [gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT],
    depth24: [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT],
    depth32f: [gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT],
    depth24s8: [gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL, gl.UNSIGNED_INT_24_8],
  };
}
export class Texture {
  constructor(gl, desc) {
    this.gl = gl;
    this.desc = desc;
    this.target = desc.target || gl.TEXTURE_2D;
    this.width = desc.width;
    this.height = desc.height || 1;
    this.depth = desc.depth || 1;
    this.format = desc.format || 'rgba8';
    this.levels = this._alloc = desc.levels || 1;
    this.handle = gl.createTexture();
    this.name = desc.name || '';
    allocate(this, desc);
    if (desc.data instanceof Uint8Array || desc.data instanceof Uint8ClampedArray) this.desc = { ...desc, data: null };
  }
  get isDepth() {
    return this.format.startsWith('depth');
  }
  dispose() {
    freeMips(this);
    this._mipFbo = null;
    if (this.handle) this.gl.deleteTexture(this.handle);
    this.handle = null;
  }
}
export function blitMips(gl, state, tex) {
  if (
    tex.target !== gl.TEXTURE_2D ||
    !tex.handle ||
    tex._alloc < 2 ||
    state.fbo === undefined ||
    tex.format !== 'rgba16f'
  )
    return false;
  const keep = state.fbo,
    dim = (v, i) => Math.max(1, v >> i);
  if (!tex._mipFbo) {
    const F = (tex._mipFbo = []);
    for (let i = 0; i < tex._alloc; i++) {
      const f = gl.createFramebuffer();
      F.push(f);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex.handle, i);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        freeMips(tex);
        F.length = 0;
        gl.bindFramebuffer(gl.FRAMEBUFFER, keep);
        break;
      }
    }
  }
  const F = tex._mipFbo;
  if (!F.length) return false;
  for (let i = 1; i < F.length; i++) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F[i - 1]);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F[i]);
    gl.blitFramebuffer(
      0,
      0,
      dim(tex.width, i - 1),
      dim(tex.height, i - 1),
      0,
      0,
      dim(tex.width, i),
      dim(tex.height, i),
      gl.COLOR_BUFFER_BIT,
      gl.LINEAR,
    );
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, keep);
  return true;
}
function freeMips(tex) {
  for (const f of tex._mipFbo || []) tex.gl.deleteFramebuffer(f);
}
function allocate(tex, d) {
  const gl = tex.gl,
    F = formats(gl)[tex.format];
  if (!F) throw new GLError('Unknown texture format ' + tex.format);
  const [ifmt, fmt, type] = F;
  gl.bindTexture(tex.target, tex.handle);
  if (tex.target === gl.TEXTURE_2D || tex.target === gl.TEXTURE_CUBE_MAP) {
    gl.texStorage2D(tex.target, tex.levels, ifmt, tex.width, tex.height);
  } else {
    gl.texStorage3D(tex.target, tex.levels, ifmt, tex.width, tex.height, tex.depth);
  }
  if (d.data) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const srcType = d.dataType || (d.data instanceof Float32Array ? gl.FLOAT : type);
    if (tex.target === gl.TEXTURE_2D)
      gl.texSubImage2D(tex.target, 0, 0, 0, tex.width, tex.height, fmt, srcType, d.data);
    else if (tex.target === gl.TEXTURE_3D || tex.target === gl.TEXTURE_2D_ARRAY)
      gl.texSubImage3D(tex.target, 0, 0, 0, 0, tex.width, tex.height, tex.depth, fmt, srcType, d.data);
  }
  setSampler(gl, tex.target, d);
  if (d.mipmap && d.data) gl.generateMipmap(tex.target);
  gl.bindTexture(tex.target, null);
}
export function setSampler(gl, target, d) {
  const filter = d.filter || 'linear';
  const mip = d.mipmap || (d.levels > 1 && d.mipFilter !== false);
  const nearest = filter === 'nearest';
  let minF = nearest ? gl.NEAREST : gl.LINEAR;
  if (mip)
    minF = nearest
      ? gl.NEAREST_MIPMAP_NEAREST
      : d.mipFilter === 'nearest'
        ? gl.LINEAR_MIPMAP_NEAREST
        : gl.LINEAR_MIPMAP_LINEAR;
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, minF);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
  const wrapOf = (w) => (w === 'repeat' ? gl.REPEAT : w === 'mirror' ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE);
  const wrap = d.wrap || 'clamp';
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrapOf(Array.isArray(wrap) ? wrap[0] : wrap));
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrapOf(Array.isArray(wrap) ? wrap[1] : wrap));
  if (target === gl.TEXTURE_3D || target === gl.TEXTURE_2D_ARRAY)
    gl.texParameteri(target, gl.TEXTURE_WRAP_R, wrapOf(Array.isArray(wrap) ? wrap[2] || 'clamp' : wrap));
  if (d.compare) {
    gl.texParameteri(target, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(target, gl.TEXTURE_COMPARE_FUNC, d.compare === 'greater' ? gl.GREATER : gl.LEQUAL);
  }
  if (d.anisotropy && d.anisoExt) gl.texParameterf(target, d.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, d.anisotropy);
}
export function mipCount(w, h) {
  return Math.floor(Math.log2(Math.max(w, h))) + 1;
}
export class RenderTarget {
  constructor(gl, desc) {
    this.gl = gl;
    this.desc = desc;
    this.name = desc.name || 'rt';
    this.width = desc.width;
    this.height = desc.height;
    this.samples = desc.samples || 0;
    this.colors = [];
    this.colorRBs = [];
    this.depth = null;
    this.depthRB = null;
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    const F = formats(gl);
    const drawBufs = [];
    (desc.colors || []).forEach((c, i) => {
      const cd = typeof c === 'string' ? { format: c } : c;
      if (this.samples > 0) {
        const rb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorageMultisample(
          gl.RENDERBUFFER,
          this.samples,
          F[cd.format || 'rgba16f'][0],
          this.width,
          this.height,
        );
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, rb);
        this.colorRBs.push(rb);
      } else {
        const tex =
          cd.texture ||
          new Texture(gl, {
            ...cd,
            width: this.width,
            height: this.height,
            format: cd.format || 'rgba16f',
            levels: cd.mipmap ? mipCount(this.width, this.height) : cd.levels || 1,
          });
        if (cd.layer !== undefined)
          gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, tex.handle, cd.level || 0, cd.layer);
        else
          gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0 + i,
            cd.face !== undefined ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + cd.face : gl.TEXTURE_2D,
            tex.handle,
            cd.level || 0,
          );
        this.colors.push(tex);
      }
      drawBufs.push(gl.COLOR_ATTACHMENT0 + i);
    });
    if (desc.depth) {
      const dfmt = desc.depth === true ? 'depth24' : desc.depth;
      const attach = dfmt === 'depth24s8' ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT;
      if (this.samples > 0 || desc.depthTexture === false) {
        const rb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        if (this.samples > 0)
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, F[dfmt][0], this.width, this.height);
        else gl.renderbufferStorage(gl.RENDERBUFFER, F[dfmt][0], this.width, this.height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attach, gl.RENDERBUFFER, rb);
        this.depthRB = rb;
      } else {
        const tex =
          desc.depthTex ||
          new Texture(gl, {
            width: this.width,
            height: this.height,
            format: dfmt,
            filter: desc.depthFilter || 'nearest',
            compare: desc.depthCompare,
            wrap: 'clamp',
          });
        gl.framebufferTexture2D(gl.FRAMEBUFFER, attach, gl.TEXTURE_2D, tex.handle, 0);
        this.depth = tex;
      }
    }
    gl.drawBuffers(drawBufs.length ? drawBufs : [gl.NONE]);
    if (!drawBufs.length) gl.readBuffer(gl.NONE);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE)
      throw new GLError(`Framebuffer '${this.name}' incomplete: 0x${status.toString(16)}`);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  bind() {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.fbo);
    this.gl.viewport(0, 0, this.width, this.height);
  }
  get texture() {
    return this.colors[0];
  }
  dispose() {
    const gl = this.gl;
    for (const c of this.colors) if (!c.shared) c.dispose();
    for (const rb of this.colorRBs) gl.deleteRenderbuffer(rb);
    if (this.depth && !this.depth.shared) this.depth.dispose();
    if (this.depthRB) gl.deleteRenderbuffer(this.depthRB);
    gl.deleteFramebuffer(this.fbo);
    this.colors = [];
    this.colorRBs = [];
  }
}
const LATER = Symbol('later');
export function laterTarget(T, key, gl, make) {
  const wait = T[LATER] || Object.defineProperty(T, LATER, { value: {} })[LATER];
  const put = (v) => {
    delete wait[key];
    Object.defineProperty(T, key, { value: v, writable: true, enumerable: true, configurable: true });
  };
  wait[key] = true;
  const build = () => {
    const d = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),
      r = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),
      t = gl.getParameter(gl.TEXTURE_BINDING_2D);
    let v;
    try {
      v = make();
    } finally {
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, d);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, r);
      gl.bindTexture(gl.TEXTURE_2D, t);
    }
    put(v);
    return v;
  };
  Object.defineProperty(T, key, { enumerable: true, configurable: true, set: put, get: () => build() });
}
export const hasTarget = (T, key) => !!(T && ((T[LATER] && T[LATER][key]) || T[key]));
export function dropLater(T) {
  if (T && T[LATER]) for (const k of Object.keys(T[LATER])) T[k] = null;
}
export function resolveTarget(gl, src, dst, { color = true, depth = false } = {}) {
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fbo);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fbo);
  if (color) {
    const n = src.colorRBs.length || src.colors.length;
    for (let i = 0; i < n; i++) {
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
      const bufs = [];
      for (let j = 0; j < n; j++) bufs.push(j === i ? gl.COLOR_ATTACHMENT0 + j : gl.NONE);
      gl.drawBuffers(bufs);
      gl.blitFramebuffer(0, 0, src.width, src.height, 0, 0, dst.width, dst.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    gl.drawBuffers(dst.colors.map((_, j) => gl.COLOR_ATTACHMENT0 + j));
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
  }
  if (depth)
    gl.blitFramebuffer(0, 0, src.width, src.height, 0, 0, dst.width, dst.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
}
export class GLState {
  constructor(gl) {
    this.gl = gl;
    this.reset();
  }
  reset() {
    this.prog = null;
    this.vao = null;
    this.fbo = undefined;
    this.depthTest = null;
    this.depthWrite = null;
    this.depthFunc = null;
    this.cull = null;
    this.blend = null;
    this.viewport = '';
    this.texUnits = [];
    this.activeUnit = -1;
    if (this.samplers) {
      for (let i = 0; i < this.samplers.length; i++) if (this.samplers[i]) this.gl.bindSampler(i, null);
    }
    this.samplers = [];
  }
  useProgram(p) {
    if (this.prog !== p) {
      this.gl.useProgram(p);
      this.prog = p;
    }
  }
  bindVAO(v) {
    if (this.vao !== v) {
      this.gl.bindVertexArray(v);
      this.vao = v;
    }
  }
  bindFBO(f) {
    if (this.fbo !== f) {
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, f);
      this.fbo = f;
    }
  }
  setViewport(x, y, w, h) {
    const k = `${x},${y},${w},${h}`;
    if (k !== this.viewport) {
      this.gl.viewport(x, y, w, h);
      this.viewport = k;
    }
  }
  setDepth(test, write = true, func = this.gl.LEQUAL) {
    const gl = this.gl;
    if (this.depthTest !== test) {
      test ? gl.enable(gl.DEPTH_TEST) : gl.disable(gl.DEPTH_TEST);
      this.depthTest = test;
    }
    if (this.depthWrite !== write) {
      gl.depthMask(write);
      this.depthWrite = write;
    }
    if (this.depthFunc !== func) {
      gl.depthFunc(func);
      this.depthFunc = func;
    }
  }
  setCull(mode) {
    if (this.cull === mode) return;
    const gl = this.gl;
    if (mode === 'none') gl.disable(gl.CULL_FACE);
    else {
      gl.enable(gl.CULL_FACE);
      gl.cullFace(mode === 'front' ? gl.FRONT : gl.BACK);
    }
    this.cull = mode;
  }
  setBlend(mode) {
    if (this.blend === mode) return;
    const gl = this.gl;
    if (mode === 'none') gl.disable(gl.BLEND);
    else {
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      if (mode === 'alpha') gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      else if (mode === 'premul') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      else if (mode === 'add') gl.blendFunc(gl.ONE, gl.ONE);
      else if (mode === 'multiply') gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    }
    this.blend = mode;
  }
  bindTexture(unit, target, handle, sampler = null) {
    const gl = this.gl;
    if (!this.samplers) this.samplers = [];
    if ((this.samplers[unit] || null) !== sampler) {
      gl.bindSampler(unit, sampler);
      this.samplers[unit] = sampler;
    }
    const cur = this.texUnits[unit];
    if (cur && cur[0] === target && cur[1] === handle) return;
    if (this.activeUnit !== unit) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      this.activeUnit = unit;
    }
    gl.bindTexture(target, handle);
    this.texUnits[unit] = [target, handle];
  }
}
export const FULLSCREEN_VS = `
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
