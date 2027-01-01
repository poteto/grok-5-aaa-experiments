import {
  PAGE,
  BORDER,
  PITCH,
  SLOTS,
  slotAt,
  ATLAS,
  ATLAS_H,
  KEPT,
  LEVELS,
  SUB,
  NL,
  CHARTS,
  WIN,
  TAB_ROWS,
  FINEST,
  ANISO,
  UNIT,
  BINDING,
  ROW_CFG,
  ROW_CFG2,
  ROW_CHART,
  ROW_Q,
  ROW_WIN,
  ROW_TAB,
  ROWS,
  BLEND0,
  BIAS,
  TONE,
} from './layout.js';
import * as GEN from './gen.js';
import * as STROKES from './strokes.js';
import { collect } from './marks.js';
import { strays } from './strays.js';
import { hemTable } from './hem.js';
import { seen } from './inject.js';
import { shared, rest } from './boot.js';
import { propsInstall } from './props.js';
import { roomInstall } from './room.js';
import { furnishInstall } from './furnish.js';
import { TRIM } from './trim.js';
import { packAhead, packDone } from './pack.js';
import { quality, held, COST, asked } from './quality.js';

const APRON = 4,
  CELL = PITCH + 2 * APRON,
  BX = 8,
  BY = 1,
  BATCH = BX * BY;
const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';

const VS =
  HEAD +
  `
layout(location=0) in vec4 iA; //
layout(location=1) in vec4 iB; //
layout(location=2) in vec2 iC; //
uniform vec4 uDst; //
uniform float uToAtlas;
flat out vec4 vA; flat out vec4 vB;
void main(){
  vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1));
  vec2 o=uToAtlas>0.5?iB.zw+c*iC:iB.xy+c*uDst.z;
  vA=iA; vB=iB;
  gl_Position=vec4(o/uDst.xy*2.0-1.0,0.0,1.0);
}`;

const genFS = (G, wood, felt) =>
  HEAD +
  G.LIB +
  wood +
  felt +
  `
flat in vec4 vA; flat in vec4 vB;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
Detail detail(vec2 p,float texel,int part){ if(part==0) return woodDetail(p,texel); return feltDetail(p,texel); }
void main(){
  ivec2 i=ivec2(gl_FragCoord.xy); gM0=texelFetch(uM0,i,0); gM1=texelFetch(uM1,i,0);
  vec2 l=gl_FragCoord.xy-vB.xy-${(APRON + BORDER).toFixed(1)};
  Detail d=detail(vA.xy+l*vA.z,vA.z,int(vA.w+0.5));
  o0=vec4(d.tone,d.tint,d.rough,d.aux);
  o1=vec4(d.height+d.metal,d.cavity,d.variance,d.height);
  o2=vec4(d.slope,d.fix,d.color.x);
}`;

const RES_FS =
  HEAD +
  `
uniform sampler2D uS0,uS1,uS2;
uniform vec4 uTrim[${CHARTS * LEVELS + 4}]; //
uniform float uFinest;
flat in vec4 vA; flat in vec4 vB;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
const float Z=128.0/255.0;
float H(ivec2 i){ return texelFetch(uS1,i,0).x; }
void main(){
  ivec2 i=ivec2(gl_FragCoord.xy-vB.zw+vB.xy)+${APRON}+(vA.z>${(0.3).toFixed(1)}?${BORDER}:0);
  vec4 a=texelFetch(uS0,i,0), b=texelFetch(uS1,i,0), c=texelFetch(uS2,i,0);
  int ch=int(vA.w+0.5);
  vec4 T=vA.z>0.3?uTrim[${CHARTS * LEVELS}+ch*2+(vA.z>0.9?1:0)]:uTrim[ch*${LEVELS}+max(0,int(floor(log2(vA.z/uFinest)+0.5)))];
  float l=H(i-ivec2(1,0)), r=H(i+ivec2(1,0)), d=H(i-ivec2(0,1)), u=H(i+ivec2(0,1));
  vec2 g=vec2(r-l,u-d)/(2.0*vA.z);
  float m=0.25*(H(i+ivec2(3,1))+H(i+ivec2(-3,-1))+H(i+ivec2(-1,3))+H(i+ivec2(1,-3)));
  float hol=clamp((b.x-m)/(vA.z*3.0)*0.6,-0.3,0.2);
  vec2 t=clamp(-g*T.w+c.xy,-1.45,1.45);
  //
  //
  float rel=Z+c.w*0.49;
  o0=ch==0?vec4(Z+(a.x+T.x+c.z)/${TONE.toFixed(1)},Z+(a.y-a.w*2.5)*0.5,Z+a.z+T.y,rel):vec4(Z+(a.x+T.x+c.z)/${TONE.toFixed(1)},Z+a.y*0.5,a.w,rel);
  o1=vec4(Z+t/3.0,Z+(b.y+hol+T.z)*0.5,b.z);
}`;

function program(gl, vs, fs) {
  const mk = (t, s) => {
    const h = gl.createShader(t);
    gl.shaderSource(h, s);
    gl.compileShader(h);
    return h;
  };
  const p = gl.createProgram(),
    v = mk(gl.VERTEX_SHADER, vs),
    f = mk(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  return {
    p,
    v,
    f,
    u: {},
    ok() {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS))
        throw new Error(
          (gl.getShaderInfoLog(f) || '') + (gl.getShaderInfoLog(v) || '') + (gl.getProgramInfoLog(p) || ''),
        );
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const a = gl.getActiveUniform(p, i),
          k = a.name.replace('[0]', '');
        this.u[k] = gl.getUniformLocation(p, a.name);
      }
      return this;
    },
  };
}

function grainOf(fs) {
  const a = fs.indexOf('vec2 bz='),
    b = fs.indexOf('vec2 fq=vec2(along,across);');
  if (a < 0 || b < 0) throw new Error('bench grain not found');
  return fs.slice(a, b) + 'vec2 fq=vec2(along,across);';
}

export async function install(ctrl, options = {}) {
  const r = ctrl.renderer,
    gl = r.gl,
    W = ctrl.built && ctrl.built.workshop;
  if (!W || !W.materials || !W.materials.bench || !W.materials.card) return;
  const imp = (p) => globalThis.__wmImp(p);
  const [live, B] = await Promise.all([imp('vact/triumph/live.js'), imp('forge/set/bench.js')]);
  const D = live.DENSE,
    L = B.benchLayout(),
    C = B.CARD,
    I = B.INSET;
  const bt = W.materials.bench.textures,
    ct = W.materials.card.textures;
  const t0 = performance.now();
  const dense = globalThis.__ftDense || {};
  const dmT = dense.mat && dense.mat.textures.dmT !== dense.mat.textures.fsB ? dense.mat.textures.dmT : null;
  const wd = dense.wood && dense.wood.mat && dense.wood.info ? dense.wood : null;
  const noise = D.NOISE.replace(
    '#include <common>',
    `
uint pcgHash(uint v){ uint state=v*747796405u+2891336453u; uint word=((state>>((state>>28u)+4u))^state)*277803737u; return (word>>22u)^word; }
float pow2(float x){ return x*x; }`,
  );
  const grain = grainOf(D.benchFS(L, D.boards(L)));
  let marks = null,
    clean = null;
  try {
    if (W.dev && W.dev.F && W.materials.bench.name === 'triumph.bench') {
      const lead = wd && wd.info.marks && wd.info.marks.lead;
      const gapTo = lead ? (await imp('vlod/content/act/wood/marks.js')).gapTo : null;
      marks = collect(D, { ...L, inset: I }, W.dev.F, C, I, bt.fsA2.width, bt.fsA2.height, lead, gapTo);
    }
  } catch (e) {
    marks = null;
    console.warn('[finetex] marks: ' + e.message);
  }
  let geo = null,
    hem = null,
    sun = dense.sun || [-0.66, 0.38, -0.65];
  try {
    if (wd && wd.mat.textures.wdG) {
      const F = await imp('vlod/content/act/wood/field.js'),
        M = await imp('vlod/content/act/wood/mesh.js');
      const t = wd.mat.textures.wdG;
      geo = { t, lo: F.LO, hi: F.HI, q: M.Q, w: t.width, h: t.height };
      if (wd.info.suns && wd.info.suns[0]) sun = wd.info.suns[0];
    }
  } catch (e) {
    geo = null;
  }
  try {
    if (dmT) hem = hemTable(dense.thread, C);
  } catch (e) {
    hem = null;
  }
  const X = {
    geo,
    sun,
    V: marks && marks.V,
    R: wd && wd.info.V,
    rt: wd && wd.info.texel,
    lead: wd && wd.info.marks && wd.info.marks.lead,
    boards: L.boards,
  };
  let G = GEN,
    K = STROKES;
  const build = () => [
    program(
      gl,
      VS,
      genFS(
        G,
        noise + G.woodSource(grain, L, I, bt.fsA.width, bt.fsA2.width, X),
        G.feltSource(C, ct.fsA.width, { hem, sun: dense.sun || sun }),
      ),
    ),
    program(gl, HEAD + G.LIB + K.STROKE_VS, HEAD + G.LIB + noise + K.STROKE_FS),
  ];
  let [gen, stk] = build();
  const res = program(gl, VS, RES_FS);
  packAhead(gl);
  gl.flush();
  let props = null;
  try {
    props = propsInstall(ctrl, gl);
  } catch (e) {
    props = null;
    console.warn('[finetex] props off: ' + e.message);
  }
  let room = null;
  try {
    room = await roomInstall(ctrl, gl);
  } catch (e) {
    room = null;
    console.warn('[finetex] room off: ' + e.message);
  }
  let furnish = null;
  try {
    furnish = await furnishInstall(ctrl, gl);
  } catch (e) {
    furnish = null;
    console.warn('[finetex] furnishings off: ' + e.message);
  }
  r.state.reset();
  if (marks) {
    try {
      clean = marks.bake(ctrl.ctx);
    } catch (e) {
      marks = null;
      console.warn('[finetex] clean bake: ' + e.message);
    }
  }
  packDone(gl);
  const bakeMs = performance.now() - t0;
  const sh = shared(gl),
    unit = sh.unit;
  gl.activeTexture(gl.TEXTURE0 + unit);
  const atlas = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, ATLAS, ATLAS_H, 2);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const an = gl.getExtension('EXT_texture_filter_anisotropic');
  if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  const fbA = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
  for (let i = 0; i < 2; i++) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, atlas, 0, i);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  const SW = CELL * BX,
    SH = CELL * BY,
    scr = [];
  const target = (n) => {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const at = scr.length;
    for (let i = 0; i < n; i++) {
      const t = gl.createTexture();
      scr.push(t);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, SW, SH);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    }
    gl.drawBuffers(Array.from({ length: n }, (_, i) => gl.COLOR_ATTACHMENT0 + i));
    return { fb, at };
  };
  const fbS = target(3).fb,
    fbM = target(2).fb;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const vao = gl.createVertexArray(),
    vb = gl.createBuffer(),
    inst = new Float32Array(BATCH * 10);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i < 2 ? 4 : 2, gl.FLOAT, false, 40, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  const vaoM = gl.createVertexArray(),
    vbM = gl.createBuffer(),
    vaoF = gl.createVertexArray();
  let minst = new Float32Array(16 * 4096);
  gl.bindVertexArray(vaoM);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbM);
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.bindVertexArray(null);
  const ubo = sh.ubo,
    buf = new ArrayBuffer(ROWS * 16),
    F32 = new Float32Array(buf),
    I32 = new Int32Array(buf),
    U16 = new Uint16Array(buf);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, BINDING, ubo);
  gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  r.state.reset();
  let hemT = ct.fsB.handle;
  if (hem) {
    hemT = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, hemT);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, hem.w, hem.h);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, hem.w, hem.h, gl.RGBA, gl.FLOAT, hem.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }
  const genTex = [
    ['uWA', bt.fsA.handle],
    ['uWB', bt.fsB.handle],
    ['uWA2', bt.fsA2.handle],
    ['uWB2', bt.fsB2.handle],
    ['uFA', ct.fsA.handle],
    ['uFT', (dmT || ct.fsB).handle],
    ['uCA', (clean && clean.a ? clean.a : bt.fsA2).handle],
    ['uCB', (clean && !clean.k ? clean.b : bt.fsB2).handle],
    ['uRA', (wd ? wd.mat.textures.wdA : bt.fsB).handle],
    ['uRB', (wd ? wd.mat.textures.wdB : bt.fsB).handle],
    ['uM0', scr[3]],
    ['uM1', scr[4]],
    ['uRG', geo ? geo.t.handle : bt.fsB.handle],
    ['uHem', hemT],
  ];
  const packed = !!(clean && clean.k);
  genTex.push(['uCP', packed ? clean.b.handle : null, gl.TEXTURE_2D_ARRAY]);
  const tune = [...(TRIM.tune || [1, 1, 1, 1])];
  let formed = Math.min(1, Math.max(0, +(dense.formed || 0)));
  const setup = () => {
    gen.ok();
    stk.ok();
    gl.useProgram(gen.p);
    genTex.forEach(([n], i) => gen.u[n] && gl.uniform1i(gen.u[n], i));
    if (gen.u.uCK) gl.uniform3fv(gen.u.uCK, packed ? clean.k : [1, 1, 0]);
    if (gen.u.uHasT) gl.uniform1f(gen.u.uHasT, dmT ? 1 : 0);
    if (gen.u.uHas) gl.uniform4f(gen.u.uHas, clean ? 1 : 0, wd ? 1 : 0, formed, 0);
    if (gen.u.uTune) gl.uniform4fv(gen.u.uTune, tune);
    gl.uniform4f(gen.u.uDst, SW, SH, CELL, 0);
    gl.uniform1f(gen.u.uToAtlas, 0);
    gl.useProgram(stk.p);
    gl.uniform4f(stk.u.uDst, SW, SH, CELL, APRON + BORDER);
    if (stk.u.uKey) gl.uniform2f(stk.u.uKey, -0.7071, -0.7071);
  };
  setup();
  res.ok();
  gl.useProgram(res.p);
  gl.uniform1i(res.u.uS0, 0);
  gl.uniform1i(res.u.uS1, 1);
  gl.uniform1i(res.u.uS2, 2);
  gl.uniform4f(res.u.uDst, ATLAS, ATLAS_H, PITCH, 0);
  gl.uniform1f(res.u.uToAtlas, 1);
  gl.uniform1f(res.u.uFinest, FINEST);
  const trim = new Float32Array(
    [
      ...TRIM.wood,
      ...TRIM.felt,
      ...(TRIM.kept || [
        [0, 0, 0, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 1],
      ]),
    ].flat(),
  );
  gl.uniform4fv(res.u.uTrim, trim);
  r.state.reset();
  const cs = Math.cos(C.rot),
    sn = Math.sin(C.rot);
  const charts = [
    {
      ox: -1152,
      oy: -768,
      y: 0,
      x0: L.x0,
      x1: L.x1,
      z0: L.z0,
      z1: L.z1,
      to: (x, z, o) => {
        o[0] = x;
        o[1] = z;
      },
      skip: (x, z, s) => C.inside(x, z) > s * 0.75 + 4,
    },
    {
      ox: -128,
      oy: -128,
      y: 1,
      x0: -C.w / 2,
      x1: C.w / 2,
      z0: -C.d / 2,
      z1: C.d / 2,
      to: (x, z, o) => {
        const dx = x - C.cx,
          dz = z - C.cz;
        o[0] = dx * cs - dz * sn;
        o[1] = dx * sn + dz * cs;
      },
      skip: () => false,
    },
  ];
  charts.forEach((c, i) => F32.set([c.ox, c.oy, FINEST, 1.0], (ROW_CHART + i) * 4));
  const size = (l) => PAGE * FINEST * 2 ** l;
  const tab = (c, l) => c * NL + l + SUB;
  const keyOf = (c, l, i, j) => (tab(c, l) * 2048 + i) * 2048 + j;
  const S = {
    on: true,
    bias: BIAS,
    debug: 0,
    strength: 1,
    gain: [1, 1, 1],
    shift: 0,
    budget: 6,
    fadeS: 0.25,
    force: false,
    macroProps: true,
    macroPages: true,
    q: asked(),
  };
  let Q = quality(S.q),
    qBias = Q.bias,
    budgetOf = null,
    extras = Q.extras;
  const biasNow = () => S.bias + qBias;
  const stats = {
    pool: SLOTS,
    used: 0,
    wanted: 0,
    perLevel: new Array(CHARTS * NL).fill(0),
    generated: 0,
    total: 0,
    pending: 0,
    bias: 0,
    bound: 0,
    seen,
    gpuMB: +(
      (ATLAS * ATLAS_H * 8 + SW * SH * 40 + (marks ? marks.w * marks.h * (packed ? 2 : 8) : 0)) /
      1048576
    ).toFixed(1),
    hasT: !!dmT,
    hem: !!hem,
    geo: !!geo,
    hasWood: !!wd,
    marks: marks ? marks.n : 0,
    bakeMs: Math.round(bakeMs),
  };
  const tmp = [0, 0],
    HS = 6;
  function hits(cam, margin, NX = 80, NY = 45) {
    const W_ = r.targetWidth,
      H_ = r.targetHeight;
    const e = cam.position,
      t = cam.target,
      up = cam.up || [0, 1, 0];
    let fx = t[0] - e[0],
      fy = t[1] - e[1],
      fz = t[2] - e[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    let rx = fy * up[2] - fz * up[1],
      ry = fz * up[0] - fx * up[2],
      rz = fx * up[1] - fy * up[0];
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl;
    ry /= rl;
    rz /= rl;
    const ux = ry * fz - rz * fy,
      uy = rz * fx - rx * fz,
      uz = rx * fy - ry * fx;
    const k = Math.tan((cam.fovY * Math.PI) / 360),
      asp = W_ / H_,
      px = (2 * k) / H_,
      ext = 1 + margin;
    const gap = ext * Math.max(W_ / NX, H_ / NY) * 0.6;
    const out = new Float32Array(CHARTS * (NX + 1) * (NY + 1) * HS);
    let n = 0;
    const lim = LEVELS - (biasNow() + S.shift);
    for (let c = 0; c < CHARTS; c++) {
      const ch = charts[c],
        hgt = e[1] - ch.y;
      if (hgt <= 0.5) continue;
      for (let j = 0; j <= NY; j++) {
        const v = ((j / NY) * 2 - 1) * ext,
          sy = v * k,
          bx = fx + ux * sy,
          by = fy + uy * sy,
          bz = fz + uz * sy;
        for (let i = 0; i <= NX; i++) {
          const u = ((i / NX) * 2 - 1) * ext,
            sx = u * k * asp;
          const dy = by + ry * sx;
          if (dy > -1e-4) continue;
          const dx = bx + rx * sx,
            dz = bz + rz * sx;
          const s = -hgt / dy,
            dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const qa = (ry * s) / dy,
            qb = (uy * s) / dy;
          const la = Math.hypot(rx * s - dx * qa, rz * s - dz * qa) * px,
            lb = Math.hypot(ux * s - dx * qb, uz * s - dz * qb) * px;
          const lo = Math.min(la, lb),
            major = Math.min(Math.max(la, lb), lo * 20);
          const lod = Math.log2(Math.max(lo, major / ANISO) / FINEST);
          if (lod >= lim) continue;
          ch.to(e[0] + dx * s, e[2] + dz * s, tmp);
          const reach = Math.min(major, lo * 2.5) * gap,
            x = tmp[0],
            z = tmp[1];
          if (x < ch.x0 - reach || x > ch.x1 + reach || z < ch.z0 - reach || z > ch.z1 + reach) continue;
          out[n] = c;
          out[n + 1] = x;
          out[n + 2] = z;
          out[n + 3] = lod;
          out[n + 4] = reach;
          out[n + 5] = u < -1.001 || u > 1.001 || v < -1.001 || v > 1.001 ? -(s * dl) : s * dl;
          n += HS;
        }
      }
    }
    return out.subarray(0, n);
  }
  const skipped = new Map();
  const skip = (c, l, a, b, key) => {
    if (c) return false;
    let v = skipped.get(key);
    if (v === undefined) {
      const ch = charts[c],
        Z = size(l);
      v = ch.skip(ch.ox + (a + 0.5) * Z, ch.oy + (b + 0.5) * Z, Z);
      if (skipped.size > 20000) skipped.clear();
      skipped.set(key, v);
    }
    return v;
  };
  function gather(H, bias, nudge, want, back, tight) {
    const ahead_ = tight ? 0.04 : 0.08,
      behind = tight ? 0.03 : 0.06;
    for (let n = 0; n < H.length; n += HS) {
      if (back && (H[n] === 0 || Math.hypot(H[n + 1] - C.c[0], H[n + 2] - C.c[1]) < 30)) continue;
      const lod0 = Math.max(-SUB, H[n + 3] + bias);
      const lod = lod0 + nudge;
      if (lod >= LEVELS) continue;
      const c = H[n],
        ch = charts[c],
        x = H[n + 1],
        z = H[n + 2],
        reach = H[n + 4],
        d0 = H[n + 5],
        edge = d0 < 0 ? 1 : 0,
        dist = Math.abs(d0);
      const up = lod + ahead_,
        fu = Math.floor(up);
      const l0 = Math.min(LEVELS - 1, Math.floor(Math.max(-SUB, lod - behind))),
        l1 = Math.min(LEVELS - 1, fu + (up - fu > BLEND0 ? 1 : 0));
      for (let l = l0; l < LEVELS; l++) {
        if (l > l1) break;
        const Z = size(l),
          rr = Math.min(reach, Z * 0.5);
        const i0 = Math.floor((Math.max(x - rr, ch.x0) - ch.ox) / Z),
          i1 = Math.floor((Math.min(x + rr, ch.x1) - ch.ox) / Z);
        const j0 = Math.floor((Math.max(z - rr, ch.z0) - ch.oy) / Z),
          j1 = Math.floor((Math.min(z + rr, ch.z1) - ch.oy) / Z);
        for (let b = j0; b <= j1; b++)
          for (let a = i0; a <= i1; a++) {
            const key = keyOf(c, l, a, b),
              w = want.get(key);
            if (w) {
              if (dist < w.d) w.d = dist;
              if (!edge) w.edge = 0;
              continue;
            }
            if (skip(c, l, a, b, key)) continue;
            want.set(key, { key, c, l, i: a, j: b, d: dist, edge });
          }
      }
    }
    return want;
  }
  const CAP = SLOTS - 16,
    PLAN_CAP = 648;
  function planOf(sets, back, from = 0, cap = CAP) {
    const bias = biasNow() + S.shift;
    let extra = from,
      want;
    for (;;) {
      want = new Map();
      for (const H of sets) gather(H, bias, extra, want, back);
      if (want.size <= cap || extra >= 3) break;
      extra = +(extra + 0.1).toFixed(2);
    }
    return { want, extra };
  }
  const order = (a, b) => a.edge - b.edge || b.l - a.l || a.d - b.d || a.key - b.key;
  const live_ = new Map(),
    free = [];
  for (let i = SLOTS - 1; i >= 0; i--) free.push(i);
  let tick = 0,
    spare = null;
  function alloc(keep, keep2) {
    if (free.length) return free.pop();
    if (!spare) {
      spare = [];
      for (const p of live_.values()) if (!keep.has(p.key) && !(keep2 && keep2.has(p.key))) spare.push(p);
      spare.sort((a, b) => b.used - a.used || b.l - a.l);
    }
    const w = spare.pop();
    if (!w) return -1;
    live_.delete(w.key);
    return w.slot;
  }
  const pg = new Float32Array(BATCH * 4),
    ZERO = new Float32Array(4);
  function strokes(list, o, n) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbM);
    gl.viewport(0, 0, SW, SH);
    gl.clearBufferfv(gl.COLOR, 0, ZERO);
    gl.clearBufferfv(gl.COLOR, 1, ZERO);
    gl.useProgram(stk.p);
    gl.enable(gl.BLEND);
    let m = 0;
    if (marks)
      for (let k = 0; k < n; k++) {
        const p = list[o + k];
        if (p.c !== 0 || (p.l > 4 && !(p.probe && p.K.tx < 0.3))) continue;
        const x = inst[k * 10],
          z = inst[k * 10 + 1],
          tx = inst[k * 10 + 2],
          e = (APRON + BORDER) * tx,
          Z = size(p.l);
        pg.set([x, z, tx, k], k * 4);
        marks.each(x - e, z - e, x + Z + e, z + Z + e, (q) => {
          if ((m + 1) * 16 > minst.length) {
            const g = new Float32Array(minst.length * 2);
            g.set(minst);
            minst = g;
          }
          minst.set(marks.M.subarray(q, q + 12), m * 16);
          minst[m * 16 + 12] = k;
          m++;
        });
      }
    if (m) {
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(vaoM);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbM);
      gl.bufferData(gl.ARRAY_BUFFER, minst.subarray(0, m * 16), gl.STREAM_DRAW);
      gl.uniform4fv(stk.u.uPg, pg);
      gl.uniform4i(stk.u.uG, 1, 1, 1, 0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m);
    }
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(vaoF);
    for (let l = -SUB; l < LEVELS; l++) {
      let c = 0;
      for (let k = 0; k < n; k++) {
        const p = list[o + k];
        if (
          p.c === 1 &&
          (p.probe ? Math.min(LEVELS, Math.max(-SUB, Math.round(Math.log2(p.K.tx / FINEST)))) : p.l) === l
        )
          pg.set([inst[k * 10], inst[k * 10 + 1], inst[k * 10 + 2], k], 4 * c++);
      }
      if (!c) continue;
      gl.uniform4fv(stk.u.uPg, pg);
      const tx = FINEST * 2 ** l;
      K.FIBRES.forEach(([cell, per, hl, hw, op, top, kind, ...rest], ci) => {
        if (l > top) return;
        const [share, gain, alpha] = K.lod ? K.lod(kind, l, tx, hw, op) : [1, 1, op];
        if (share <= 0) return;
        const kept = Math.max(1, Math.round(per * share));
        const side = Math.ceil((CELL * tx + 2 * hl) / cell) + 1;
        gl.uniform4i(stk.u.uG, 0, side, kept, ci);
        gl.uniform4f(stk.u.uF0, cell, hl, hw, alpha);
        gl.uniform4f(stk.u.uF1, Math.min(1, (per * share) / kept) * (K.share ? K.share[kind] : 1), kind, gain, 0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (K.SEG + 1), c * side * side * kept);
      });
    }
    gl.disable(gl.BLEND);
  }
  function generate(list) {
    if (!list.length) return;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    for (let i = 0; i < genTex.length; i++) gl.bindSampler(i, null);
    for (let o = 0; o < list.length; o += BATCH) {
      const n = Math.min(BATCH, list.length - o);
      for (let k = 0; k < n; k++) {
        const p = list[o + k],
          ch = charts[p.c],
          Z = size(p.l);
        if (p.K) {
          const K = p.K,
            T = PAGE * K.tx;
          inst.set(
            [
              K.x + p.i * T,
              K.z + p.j * T,
              K.tx,
              p.c,
              (k % BX) * CELL,
              ((k / BX) | 0) * CELL,
              K.ax + p.i * PAGE,
              K.ay + p.j * PAGE,
              Math.min(PAGE, (K.w || 1e9) - p.i * PAGE),
              Math.min(PAGE, (K.h || 1e9) - p.j * PAGE),
            ],
            k * 10,
          );
          continue;
        }
        inst.set(
          [
            ch.ox + p.i * Z,
            ch.oy + p.j * Z,
            FINEST * 2 ** p.l,
            p.c,
            (k % BX) * CELL,
            ((k / BX) | 0) * CELL,
            ...slotAt(p.slot),
            PITCH,
            PITCH,
          ],
          k * 10,
        );
      }
      strokes(list, o, n);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, n * 10);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbS);
      gl.viewport(0, 0, SW, SH);
      gl.useProgram(gen.p);
      genTex.forEach(([, t, T], i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(T || gl.TEXTURE_2D, t);
      });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      if (list[o].probe) continue;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
      gl.viewport(0, 0, ATLAS, ATLAS_H);
      gl.useProgram(res.p);
      for (let i = 0; i < 3; i++) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, scr[i]);
      }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (let i = 0; i < genTex.length; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(genTex[i][2] || gl.TEXTURE_2D, null);
    }
    r.state.reset();
    stats.generated += list.length;
    stats.total += list.length;
  }
  const keptAll = [];
  for (const K of KEPT)
    for (let j = 0; j < K.ny; j++) for (let i = 0; i < K.nx; i++) keptAll.push({ K, c: K.c, l: LEVELS, i, j });
  let keptAt = 0;
  function keep(n) {
    if (keptAt >= keptAll.length) return true;
    const to = Math.min(keptAll.length, keptAt + n);
    generate(keptAll.slice(keptAt, to));
    keptAt = to;
    return keptAt >= keptAll.length;
  }
  function fill(want, limit, fade, keep2, list) {
    const miss = [];
    spare = null;
    if (list) {
      for (const w of list)
        if (!live_.has(w.key)) {
          miss.push(w);
          if (miss.length > limit) break;
        }
    } else {
      for (const w of want.values()) {
        const p = live_.get(w.key);
        if (p) {
          p.used = tick;
          if (fade >= 1) p.fade = 1;
        } else miss.push(w);
      }
      if (miss.length > 1) miss.sort(order);
    }
    const out = [];
    for (const w of miss) {
      if (out.length >= limit) break;
      const slot = alloc(want, keep2);
      if (slot < 0) break;
      const p = { key: w.key, c: w.c, l: w.l, i: w.i, j: w.j, slot, used: tick, fade };
      live_.set(w.key, p);
      out.push(p);
    }
    spare = null;
    generate(out);
    return miss.length - out.length;
  }
  function fillExact(want) {
    const list = [...want.values()].sort((a, b) => a.key - b.key).slice(0, SLOTS);
    const out = [],
      next = new Map(),
      taken = new Uint8Array(SLOTS);
    for (const w of list) {
      let slot = (Math.imul(w.key, 0x9e3779b1) >>> 8) % SLOTS;
      while (taken[slot]) slot = (slot + 1) % SLOTS;
      taken[slot] = 1;
      const p = live_.get(w.key);
      const q = { key: w.key, c: w.c, l: w.l, i: w.i, j: w.j, slot, used: tick, fade: 1 };
      if (!p || p.slot !== slot) out.push(q);
      next.set(w.key, q);
    }
    live_.clear();
    for (const [k, q] of next) live_.set(k, q);
    free.length = 0;
    for (let i = SLOTS - 1; i >= 0; i--) if (!taken[i]) free.push(i);
    generate(out.length ? [...next.values()] : []);
    stale();
    return 0;
  }
  let flat = false;
  const tapsNow = () => S.taps || Q.taps;
  function publish(want, on, bias) {
    F32.set([on ? 1 : 0, bias, S.debug, S.strength], ROW_CFG * 4);
    F32.set([flat ? 0 : S.gain[0], S.gain[1], S.gain[2], S.shift], ROW_CFG2 * 4);
    F32.set(tapsNow(), ROW_Q * 4);
    I32.fill(0, ROW_WIN * 4, ROW_TAB * 4);
    U16.fill(0, ROW_TAB * 8);
    stats.perLevel.fill(0);
    if (on && want) {
      const box = [];
      for (let k = 0; k < CHARTS * NL; k++) box.push([1e9, 1e9, -1e9, -1e9]);
      for (const w of want.values()) {
        const b = box[tab(w.c, w.l)];
        if (w.i < b[0]) b[0] = w.i;
        if (w.j < b[1]) b[1] = w.j;
        if (w.i > b[2]) b[2] = w.i;
        if (w.j > b[3]) b[3] = w.j;
      }
      let side = WIN,
        area;
      do {
        area = 0;
        for (const b of box)
          if (b[2] >= b[0]) area += Math.min(side, b[2] - b[0] + 1) * Math.min(side, b[3] - b[1] + 1);
        if (area > TAB_ROWS * 8) side -= 2;
      } while (area > TAB_ROWS * 8);
      let at = 0;
      for (let k = 0; k < box.length; k++) {
        const b = box[k];
        if (b[2] < b[0]) continue;
        const w = Math.min(side, b[2] - b[0] + 1),
          h = Math.min(side, b[3] - b[1] + 1);
        I32.set(
          [b[0] + ((b[2] - b[0] + 1 - w) >> 1), b[1] + ((b[3] - b[1] + 1 - h) >> 1), w | (h << 8), at],
          (ROW_WIN + k) * 4,
        );
        at += w * h;
      }
      for (const w of want.values()) {
        const p = live_.get(w.key);
        if (!p) continue;
        const k = tab(w.c, w.l),
          o = (ROW_WIN + k) * 4,
          x = w.i - I32[o],
          y = w.j - I32[o + 1],
          bw = I32[o + 2] & 255;
        if (x < 0 || y < 0 || x >= bw || y >= I32[o + 2] >> 8) continue;
        const fd = Math.max(1, Math.round(p.fade * 63));
        U16[ROW_TAB * 8 + I32[o + 3] + y * bw + x] = (p.slot + 1) | (fd << 10);
        stats.perLevel[k]++;
      }
    }
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, F32);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }
  const shots = ctrl.shots || [];
  const active = () => S.on;
  const paged = (cam) =>
    active(cam) &&
    !(cam.onPath && (cam.subject === 'wide' || cam.subject === 'medium' || (cam.subject === 'macro' && !S.macroPages)));
  let cur = null,
    curKey = '',
    curShot = -1,
    last = performance.now(),
    dirty = true,
    wasOn = null,
    fading = false;
  const camKey = (c) =>
    `${c.position[0]},${c.position[1]},${c.position[2]},${c.target[0]},${c.target[1]},${c.target[2]},${c.fovY},${r.targetWidth},${r.targetHeight},${biasNow()},${S.shift}`;
  const plans = new Map();
  let planKey = '';
  function shotPlan(n, qb = held(Q.bias)) {
    const k = `${r.targetWidth},${r.targetHeight},${S.bias},${S.shift}`;
    if (k !== planKey) {
      plans.clear();
      planKey = k;
      curKey = '';
    }
    let P = plans.get(n);
    if (P && P.qb === qb) return P;
    const keepB = qBias;
    qBias = qb;
    const s = shots[n],
      c0 = ctrl.getCamera(s.t0 + 0.01);
    if (!paged({ ...c0, onPath: true })) P = { want: new Map(), extra: 0, list: [], busy: c0.subject === 'macro' };
    else {
      const sets = [];
      for (let i = 0; i <= 6; i++) {
        const H = hits(
          ctrl.getCamera(s.t0 + 0.01 + ((s.t1 - s.t0 - 0.02) * i) / 6),
          0.03,
          i % 3 ? 56 : 80,
          i % 3 ? 32 : 45,
        );
        if (H.length) sets.push(H);
      }
      const near = c0.subject === 'macro';
      if (near) P = planOf(sets, true, 1.0);
      else P = planOf(sets, false, 0, PLAN_CAP);
      if (sets.length && !near) {
        const n0 = P.want.size;
        for (const e of [0.1, 0.2, 0.3]) {
          const Q = planOf(sets, false, e, PLAN_CAP);
          if (Q.want.size < n0 * 0.75 && Q.want.size < P.want.size * 0.9) P = Q;
        }
        if (P.want.size > CAP * 0.8) {
          const want = new Map();
          for (let i = 0; i <= 6; i++)
            gather(
              hits(ctrl.getCamera(s.t0 + 0.01 + ((s.t1 - s.t0 - 0.02) * i) / 6), 0.01, 160, 90),
              biasNow() + S.shift,
              P.extra,
              want,
              false,
              true,
            );
          P = want.size <= CAP ? { want, extra: P.extra } : planOf(sets, false, P.extra);
        }
      }
      P.list = [...P.want.values()].sort(order);
      P.busy = near;
    }
    qBias = keepB;
    P.qb = qb;
    P.left = P.list.length;
    P.heavy = P.list.length > 400;
    plans.set(n, P);
    return P;
  }
  const shotOf = (cam) => {
    const id = cam.shot;
    for (let i = 0; i < shots.length; i++) if (shots[i].id === id) return i;
    const t = ctrl.time;
    return shots.findIndex((s) => t < s.t1);
  };
  let loose = null;
  try {
    if (dmT && dense.matMesh) loose = strays(dense.matMesh, C);
  } catch (e) {
    loose = null;
  }
  stats.strays = loose ? Math.round(loose.n) : 0;
  const sinkLoose = (cam, on) => {
    if (!loose) return;
    let k = 0;
    if (on && !cam.onPath) {
      const e = cam.position,
        t = cam.target,
        f = [t[0] - e[0], t[1] - e[1], t[2] - e[2]],
        fl = Math.hypot(...f) || 1;
      let d = f[1] < -1e-3 ? ((1 - e[1]) / f[1]) * fl : fl;
      d = Math.max(
        d,
        Math.hypot(
          Math.max(0, Math.abs(e[0] - C.cx) - C.w / 2),
          e[1] - 1,
          Math.max(0, Math.abs(e[2] - C.cz) - C.d / 2),
        ),
      );
      const fp = (d * 2 * Math.tan((cam.fovY * Math.PI) / 360)) / r.targetHeight;
      k =
        Math.min(1, Math.max(0, (0.1 - fp) / 0.03)) *
        Math.min(1, S.strength * S.gain[1]) *
        F32[(ROW_CHART + 1) * 4 + 3];
    }
    loose.set(k);
  };
  function ahead(n) {
    const here = cur;
    let room = CAP - here.want.size;
    let budget = here.busy
      ? afford(Q.rate < 0.9 ? 1 : 2)
      : Math.max(2, afford(Math.max(2, Math.round((here.heavy ? 3 : 7) * Q.rate))));
    if (!budget) return;
    let keep = here.want;
    for (let i = 1; i < shots.length && budget > 0; i++) {
      const m = (n + i) % shots.length;
      const qb = coming(m);
      let P = plans.get(m);
      if (!P || P.qb !== qb) {
        shotPlan(m, qb);
        return;
      }
      if (!P.list.length) continue;
      if (P.list.length > room) {
        if (!P.part || P.partFor !== room) {
          P.part = P.list.slice(0, Math.max(0, room));
          P.partFor = room;
          P.partLeft = P.part.length;
        }
        if (P.partLeft) {
          const g = stats.generated;
          P.partLeft = fill(P.want, budget, 1, keep, P.part);
          budget -= stats.generated - g;
        }
        return;
      }
      room -= P.list.length;
      if (P.left) {
        const g = stats.generated;
        P.left = fill(P.want, budget, 1, keep, P.list);
        budget -= stats.generated - g;
        if (P.left) return;
      }
      if (budget > 0) {
        if (!P.union || P.unionOf !== keep) {
          P.union = new Set([...keep.keys(), ...P.want.keys()]);
          P.unionOf = keep;
        }
        keep = P.union;
      }
    }
  }
  const stale = () => {
    for (const P of plans.values()) {
      P.left = P.list.length;
      P.partLeft = P.part ? P.part.length : 0;
      P.union = null;
    }
  };
  function afford(n) {
    if (!budgetOf) return n;
    try {
      if (budgetOf.generating === false) return 0;
      const ms = budgetOf.spareMs ? +budgetOf.spareMs() : Infinity;
      return ms > 0 ? Math.min(n, Math.max(1, Math.floor(ms / 0.2))) : 0;
    } catch (e) {
      return n;
    }
  }
  function coming(m) {
    if (budgetOf && budgetOf.ahead) {
      try {
        let dt = shots[m].t0 + 0.05 - ctrl.time;
        if (dt < 0) dt += ctrl.duration || shots[shots.length - 1].t1;
        const a = budgetOf.ahead(dt);
        let v = a && a.perConsumer ? a.perConsumer.finetex : undefined;
        if (v && typeof v === 'object') v = v.q;
        if (v === undefined && a) v = a.q;
        if (Number.isFinite(v)) return held(quality(v).bias);
      } catch (e) {}
    }
    return held(Q.bias);
  }
  let qMoved = false,
    qLeap = false;
  function apply(q) {
    q = Math.min(1, Math.max(-1, +q || 0));
    if (q === S.q) return;
    if (Math.abs(q - S.q) >= 0.25) qLeap = true;
    S.q = q;
    Q = quality(q);
    qMoved = true;
    stats.q = q;
    for (const m of [props, room, furnish])
      if (m && m.apply) {
        try {
          m.apply(q);
        } catch (e) {}
      }
  }
  stats.q = S.q;
  for (const m of [props, room, furnish])
    if (m && m.apply) {
      try {
        m.apply(S.q);
      } catch (e) {}
    }
  function frame(cam, o) {
    if (o.keepGI && wasOn !== null && !dirty && !o.accumSample) return;
    tick++;
    stats.generated = 0;
    const now = performance.now(),
      dt = Math.min(0.1, Math.max(1 / 240, o.dt > 0 ? o.dt : (now - last) / 1000));
    last = now;
    stats.bound = sh.bound;
    const on = active(cam);
    if (on) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
      gl.bindSampler(unit, null);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, BINDING, ubo);
      r.state.activeUnit = unit;
    }
    if (on && keptAt < keptAll.length) keep(1e9);
    const fixed = !!(r.capture || options.capture || S.fixed),
      exact = !!(fixed || S.force || o.accumSample !== undefined);
    const n = cam.onPath && shots.length ? shotOf(cam) : -1;
    const jump = n !== curShot || exact || dirty || o.resetHistory || qLeap;
    qLeap = false;
    if (jump) {
      extras = Q.extras;
      qBias = n >= 0 ? held(Q.bias) : Q.bias;
    } else if (n < 0 && qBias !== Q.bias) {
      const d = Q.bias - qBias,
        st = dt * 0.8;
      qBias = Math.abs(d) <= st ? Q.bias : qBias + Math.sign(d) * st;
    }
    const more = on && extras;
    if (props) props.bind(more && (S.macroProps || !(cam.onPath && cam.subject === 'macro')));
    if (room) room.bind(on && !(cam.onPath && (cam.subject === 'macro' || cam.subject === 'near')));
    if (furnish) furnish.bind((furnish.apply ? on : more) && !(cam.onPath && cam.subject === 'macro'), cam);
    sinkLoose(cam, on);
    const fl = n >= 0 && cam.subject === 'macro';
    if (fl !== flat) {
      flat = fl;
      qMoved = true;
    }
    if (n !== curShot) {
      stale();
      curShot = n;
    }
    if (qMoved) {
      qMoved = false;
      if (on && wasOn) {
        F32.set(tapsNow(), ROW_Q * 4);
        gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
        gl.bufferSubData(gl.UNIFORM_BUFFER, ROW_Q * 16, F32, ROW_Q * 4, 4);
        gl.bindBuffer(gl.UNIFORM_BUFFER, null);
      }
    }
    if (!on) {
      if (wasOn !== false || dirty) {
        publish(null, false, 0);
        wasOn = false;
        dirty = false;
      }
      stats.pending = 0;
    } else {
      let moved = false;
      if (n >= 0) {
        const P = shotPlan(n, qBias),
          key = 'shot' + n + ':' + qBias + (exact ? 'x' : '');
        if (key !== curKey) {
          cur = P;
          curKey = key;
          moved = true;
        }
      } else {
        const key = camKey(cam) + (exact ? 'x' : '');
        if (key !== curKey) {
          const H = hits(cam, exact ? 0.02 : 0.06);
          const prev = !exact && cur && cur.free ? cur.extra : 0;
          cur = planOf([H], false, prev > 0 && tick % 20 ? prev : Math.max(0, +(prev - 0.1).toFixed(2)));
          cur.free = true;
          curKey = key;
          moved = true;
        }
      }
      if (moved) {
        stats.wanted = cur.want.size;
        stats.bias = cur.extra;
      }
      let changed = moved || dirty || wasOn !== true;
      if (exact) {
        if (changed || stats.pending || fading) {
          stats.pending = fixed ? fillExact(cur.want) : fill(cur.want, 1e9, 1);
          fading = false;
          changed = true;
        }
      } else {
        if (moved || stats.pending) {
          const cut = o.resetHistory && moved;
          let lim = cut
            ? Math.round((n >= 0 ? 96 : 64) * Math.min(1, Q.rate))
            : Math.max(1, Math.round((n >= 0 ? 12 : stats.pending > 200 ? S.budget + 4 : S.budget) * Q.rate));
          if (!cut) lim = Math.max(1, afford(lim));
          stats.pending = fill(cur.want, lim, cut ? 1 : 0.02, null);
          if (stats.generated) {
            fading = true;
            changed = true;
          }
        }
        if (fading) {
          fading = false;
          for (const w of cur.want.keys()) {
            const p = live_.get(w);
            if (p && p.fade < 1) {
              p.fade = Math.min(1, p.fade + dt / S.fadeS);
              fading = true;
              changed = true;
            }
          }
        }
      }
      if (changed) {
        F32[ROW_CHART * 4 + 3] = cur.extra;
        publish(cur.want, true, n >= 0 ? S.bias + cur.qb : biasNow());
        wasOn = true;
        dirty = false;
      }
    }
    if (n >= 0 && !exact && S.on && !stats.pending && !o.resetHistory) ahead(n);
    if (budgetOf && budgetOf.report && tick % 30 === 0) {
      try {
        budgetOf.report({ pages: live_.size });
      } catch (e) {
        /* optional */
      }
    }
    stats.used = live_.size;
  }
  const inner = r.renderV2;
  let dead = false;
  r.renderV2 = function (scene, cam, o = {}, ...more) {
    if (!dead && scene === r.scene && !o.probe && !this._probeCapture && cam && cam.position) {
      try {
        frame(cam, o);
      } catch (e) {
        dead = true;
        console.warn('[finetex] stopped: ' + e.message);
        try {
          publish(null, false, 0);
          if (props) props.bind(false);
          if (room) room.bind(false);
          if (furnish) furnish.bind(false);
          if (loose) loose.set(0);
          r.state.reset();
        } catch (x) {
          /* gone */
        }
      }
    }
    return inner.call(this, scene, cam, o, ...more);
  };
  const settle0 = ctrl.settle;
  ctrl.settle = function (n) {
    S.force = true;
    try {
      const cam = ctrl.getRenderCamera();
      if (!dead) frame(cam, { accumSample: 0 });
    } finally {
      S.force = false;
    }
    return settle0.call(this, n);
  };
  const api = {
    settings: S,
    stats,
    trim,
    props,
    room,
    furnish,
    apply,
    consumer: { name: 'finetex', kind: 'texture', cost: COST, weight: 1, min: -1, max: 1, apply },
    attach(b) {
      budgetOf = b || null;
      return b && b.add ? b.add(api.consumer) : null;
    },
    height(c, x, z, tx, w, h) {
      const out = new Float32Array(w * h),
        px = new Float32Array(PAGE * PAGE * 4);
      const nx = Math.ceil(w / PAGE),
        ny = Math.ceil(h / PAGE),
        K = { c, tx, x, z, ax: 0, ay: 0 };
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i += BATCH) {
          const list = [];
          for (let k = i; k < Math.min(nx, i + BATCH); k++) list.push({ K, c, l: LEVELS, i: k, j, probe: true });
          generate(list);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbS);
          gl.readBuffer(gl.COLOR_ATTACHMENT0 + 1);
          list.forEach((p, k) => {
            gl.readPixels(
              (k % BX) * CELL + APRON + BORDER,
              ((k / BX) | 0) * CELL + APRON + BORDER,
              PAGE,
              PAGE,
              gl.RGBA,
              gl.FLOAT,
              px,
            );
            for (let v = 0; v < PAGE && j * PAGE + v < h; v++)
              for (let u = 0; u < PAGE && p.i * PAGE + u < w; u++)
                out[(j * PAGE + v) * w + p.i * PAGE + u] = px[(v * PAGE + u) * 4 + 3];
          });
          gl.readBuffer(gl.COLOR_ATTACHMENT0);
        }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      r.state.reset();
      return out;
    },
    plans: () =>
      shots.map((s, n) => {
        const P = shotPlan(n);
        const h = new Array(CHARTS * NL).fill(0);
        for (const w of P.list) h[tab(w.c, w.l)]++;
        const bx = {};
        for (const w of P.list) {
          const k = tab(w.c, w.l),
            b = bx[k] || (bx[k] = [1e9, 1e9, -1, -1]);
          b[0] = Math.min(b[0], w.i);
          b[1] = Math.min(b[1], w.j);
          b[2] = Math.max(b[2], w.i);
          b[3] = Math.max(b[3], w.j);
        }
        return [
          s.id,
          P.list.length,
          P.extra,
          h.join(','),
          Object.entries(bx)
            .map(([k, b]) => k + ':' + (b[2] - b[0] + 1) + 'x' + (b[3] - b[1] + 1))
            .join(' '),
        ];
      }),
    set(o) {
      Object.assign(S, o);
      if (o.calm !== undefined) F32[(ROW_CHART + 1) * 4 + 3] = o.calm;
      dirty = true;
      curKey = '';
      plans.clear();
      r._accumState = null;
      if (ctrl.resetHistory) ctrl.resetHistory();
      return S;
    },
    clear() {
      for (const p of live_.values()) free.push(p.slot);
      live_.clear();
      curKey = '';
      stale();
      dirty = true;
    },
    remake() {
      keptAt = 0;
      api.clear();
    },
    setFormed(k) {
      formed = Math.min(1, Math.max(0, +k || 0));
      gl.useProgram(gen.p);
      if (gen.u.uHas) gl.uniform4f(gen.u.uHas, clean ? 1 : 0, wd ? 1 : 0, formed, 0);
      r.state.reset();
      api.remake();
    },
    setTune(a) {
      a.forEach((v, i) => (tune[i] = v));
      gl.useProgram(gen.p);
      gl.uniform4fv(gen.u.uTune, tune);
      r.state.reset();
      api.remake();
    },
    async reload(v) {
      const [g, k] = await Promise.all([import('./gen.js?' + v), import('./strokes.js?' + v)]);
      const old = [G, K, gen, stk];
      G = g;
      K = k;
      [gen, stk] = build();
      try {
        setup();
      } catch (e) {
        [G, K, gen, stk] = old;
        r.state.reset();
        throw e;
      }
      for (const q of old.slice(2)) gl.deleteProgram(q.p);
      r.state.reset();
      api.remake();
    },
    setTrim(a) {
      trim.set(a);
      gl.useProgram(res.p);
      gl.uniform4fv(res.u.uTrim, trim);
      r.state.reset();
      api.remake();
    },
    measure(c, l, pts) {
      const Z = size(l),
        ch = charts[c],
        list = pts
          .slice(0, BATCH)
          .map(([x, z], k) => ({
            c,
            l,
            i: Math.floor((x - ch.ox) / Z),
            j: Math.floor((z - ch.oy) / Z),
            slot: SLOTS - 1 - k,
          }));
      api.clear();
      const t0 = performance.now();
      generate(list);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
      const px = new Uint8Array(PITCH * PITCH * 4),
        acc = new Array(8).fill(0);
      let n = 0,
        lin = 0;
      for (const p of list)
        for (let a = 0; a < 2; a++) {
          gl.readBuffer(gl.COLOR_ATTACHMENT0 + a);
          gl.readPixels(...slotAt(p.slot), PITCH, PITCH, gl.RGBA, gl.UNSIGNED_BYTE, px);
          for (let i = 0; i < px.length; i += 4) {
            for (let q = 0; q < 4; q++) acc[a * 4 + q] += px[i + q];
            if (!a) {
              n++;
              lin += Math.pow(2, ((px[i] - 128) / 255) * TONE);
            }
          }
        }
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      r.state.reset();
      const m = acc.map((v) => v / n / 255),
        z = 128 / 255;
      return {
        tone: Math.log2(lin / n),
        tint: (m[1] - z) * 2,
        rough: c ? 0 : m[2] - z,
        aux: m[3],
        sx: (m[4] - z) * 3,
        sy: (m[5] - z) * 3,
        cav: (m[6] - z) * 2,
        vari: m[7] / 4,
        ms: performance.now() - t0,
      };
    },
    measureKept(n) {
      const K = KEPT[n];
      keep(1e9);
      const w = K.w,
        h = K.h,
        px = new Uint8Array(w * h * 4),
        acc = [0, 0, 0];
      let lin = 0,
        m = 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
      for (let a = 0; a < 2; a++) {
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + a);
        gl.readPixels(K.ax, K.ay, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        for (let y = 0; y < h; y += 3)
          for (let x = 0; x < w; x += 3) {
            const X = K.x + x * K.tx,
              Z = K.z + y * K.tx,
              ch = charts[K.c];
            if (X > ch.x1 || Z > ch.z1 || (K.c && C.edge(Math.atan2(Z, X)) - Math.hypot(X, Z) < 8)) continue;
            const i = (y * w + x) * 4;
            if (!a) {
              lin += Math.pow(2, ((px[i] - 128) / 255) * TONE);
              acc[1] += px[i + 2];
              m++;
            } else acc[2] += px[i + 2];
          }
      }
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      r.state.reset();
      return {
        tone: Math.log2(lin / m),
        rough: K.c ? 0 : (acc[1] / m - 128) / 255,
        cav: ((acc[2] / m - 128) / 255) * 2,
      };
    },
    dump(c, l, x, z) {
      const Z = size(l),
        ch = charts[c];
      api.clear();
      const list = [];
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 8; i++)
          list.push({ c, l, i: Math.floor((x - ch.ox) / Z) + i, j: Math.floor((z - ch.oy) / Z) + j, slot: i + j * 8 });
      generate(list);
      gl.finish();
      const out = [new Uint8Array(1024 * 512 * 4), new Uint8Array(1024 * 512 * 4)],
        px = new Uint8Array(128 * 128 * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
      for (let a = 0; a < 2; a++) {
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + a);
        list.forEach((p, k) => {
          gl.readPixels(
            slotAt(p.slot)[0] + BORDER,
            slotAt(p.slot)[1] + BORDER,
            128,
            128,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            px,
          );
          for (let y = 0; y < 128; y++)
            out[a].set(px.subarray(y * 512, y * 512 + 512), (((k >> 3) * 128 + y) * 1024 + (k & 7) * 128) * 4);
        });
      }
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      r.state.reset();
      return out;
    },
    cost(c, l, x, z, n = 4) {
      const Z = size(l),
        ch = charts[c];
      api.clear();
      const list = [];
      for (let k = 0; k < 32; k++)
        list.push({
          c,
          l,
          i: Math.floor((x - ch.ox) / Z) + (k & 7),
          j: Math.floor((z - ch.oy) / Z) + (k >> 3),
          slot: k,
        });
      const px = new Uint8Array(4),
        sync = () => {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbA);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        };
      generate(list);
      sync();
      const t0 = performance.now();
      for (let i = 0; i < n; i++) generate(list);
      sync();
      const ms = (performance.now() - t0) / (n * 32);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      r.state.reset();
      return ms;
    },
  };
  ctrl.finetex = api;
  globalThis.__finetex = api;
  generate([
    { c: 0, l: 3, i: Math.floor((150 - charts[0].ox) / 16), j: Math.floor((12 - charts[0].oy) / 16), slot: 0 },
    { c: 1, l: 2, i: 16, j: 16, slot: 1 },
  ]);
  {
    const t1 = performance.now();
    keep(1e9);
    stats.keptMs = Math.round(performance.now() - t1);
  }
  stats.total = 0;
  publish(null, false, 0);
  wasOn = false;
  for (let n = 0; n < shots.length; n++) shotPlan(n);
  const dispose0 = ctrl.dispose;
  ctrl.dispose = function (...a) {
    dead = true;
    try {
      if (loose) loose.set(0);
    } catch (e) {
      /* gone */
    }
    try {
      gl.deleteTexture(atlas);
      if (hem) gl.deleteTexture(hemT);
      scr.forEach((t) => gl.deleteTexture(t));
      gl.deleteFramebuffer(fbA);
      gl.deleteFramebuffer(fbS);
      gl.deleteFramebuffer(fbM);
      gl.deleteBuffer(vb);
      gl.deleteBuffer(vbM);
      rest(gl);
      if (props) props.dispose();
      if (furnish) furnish.dispose();
      if (room) room.dispose();
      gl.deleteVertexArray(vao);
      gl.deleteVertexArray(vaoM);
      gl.deleteVertexArray(vaoF);
      if (clean) {
        if (clean.a) clean.a.dispose();
        clean.b.dispose();
      }
      for (const q of [gen, res, stk]) {
        gl.deleteProgram(q.p);
        gl.deleteShader(q.v);
        gl.deleteShader(q.f);
      }
    } catch (e) {}
    if (globalThis.__finetex === api) globalThis.__finetex = null;
    return dispose0.apply(this, a);
  };
}
