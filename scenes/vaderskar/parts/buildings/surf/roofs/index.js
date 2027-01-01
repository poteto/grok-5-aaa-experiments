import { COMPOSE, LIGHT } from './compose.js';
import { shade } from './shade.js';
import { weather } from './weather.js';
import { profile, lap, FORMS, TS } from './shape.js';
import { dress, sheetMarks, XS } from './look.js';

export const knobs = [1, 1, 1, 0];
const LIB = ['grow', 'clay', 'flow', 'macro', 'metal', 'felt'];
const KIND = { tile: 0, seam: 1, corr: 2, felt: 3 };
const RPF = 88;
const FAR = 2;

const UNPACK = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy); let S = i32(textureDimensions(src).x);
  textureStore(dst, p, vec4f(textureLoad(src, p, 0).r, textureLoad(src, p + vec2i(0, S), 0).r, textureLoad(src, p + vec2i(0, 2 * S), 0).r, textureLoad(src, p + vec2i(0, 3 * S), 0).r));
}`;

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function target(P, kind, A) {
  if (P.rf && P.rf.target) return P.rf.target;
  const c = P.col,
    age = A.age,
    old = Math.min(A.old, 1),
    y = lum(c);
  if (kind === 0) {
    const L = A.lich,
      k = 0.99 - 0.087 * age + 0.048 * old,
      s = 0.012 + 0.066 * age + 0.063 * old;
    const l = Math.min(0.6, 0.136 * L + 0.082 * L * (1 - (P.facing ?? 0.5)) + 0.125 * L * L),
      lc = [0.245, 0.237, 0.21];
    return c.map((v, i) => k * ((1 - l) * ((1 - s) * v + s * y) + l * lc[i]));
  }
  if (kind === 3) return c.map((v) => v * (1.05 + 0.2 * age));
  if (P.metal > 0.5) return c.map((v) => (v + (0.3 - v) * age * 0.5) * 0.97);
  if (old > 0) {
    const k = Math.min(A.old * A.vary, 1),
      t = [1.06, 1.0, 0.94];
    return c.map((v, i) => v + ((v + (y * t[i] - v) * 0.22) * 0.97 + 0.004 * t[i] - v) * k);
  }
  const k = Math.min(1, age * 0.7) * 0.6;
  return c.map((v) => v + ((y + (v - y) * 0.65) * 1.2 + 0.01 - v) * k * 0.6);
}

function cameras(L) {
  const cams = [];
  const add = (c, w = 1) => {
    if (!c || !c.position || !c.target) return;
    const f = c.target.map((v, i) => v - c.position[i]),
      n = Math.hypot(...f) || 1,
      t = Math.tan(((c.fovY || 50) * Math.PI) / 360);
    cams.push({
      p: c.position,
      f: f.map((v) => v / n),
      t,
      cos: Math.cos(Math.min(1.5, Math.atan(t * (c.aspect || 1.78) * 1.15))),
      w,
    });
  };
  try {
    if (L && L.flight && L.duration) for (let t = 0; t <= L.duration; t += 0.5) add(L.flight(t));
    for (const v of Object.values((L && L.views) || {})) if (v && !v.ortho) add(v, 1.3);
  } catch (e) {}
  return cams;
}
function seen(P, cams) {
  const c = [0, 1, 2].map((i) => P.o[i] + (P.U[i] * P.w) / 2 + (P.V[i] * P.h) / 2),
    r = Math.hypot(P.w, P.h) / 2;
  let best = 0;
  for (const k of cams) {
    const d = [c[0] - k.p[0], c[1] - k.p[1], c[2] - k.p[2]],
      l = Math.hypot(...d) || 1;
    const cs = (d[0] * k.f[0] + d[1] * k.f[1] + d[2] * k.f[2]) / l;
    if (cs < k.cos - r / l) continue;
    const face = -(d[0] * P.N[0] + d[1] * P.N[1] + d[2] * P.N[2]) / l;
    if (face < 0.02) continue;
    best = Math.max(best, ((k.w * 540) / (l * k.t)) * (0.6 + 0.4 * Math.min(1, face * 2.5)));
  }
  return best;
}

export async function load(env) {
  const dev = env.dev,
    O = env.options || {};
  const t0 = performance.now();
  const byKey = new Map();
  for (const P of env.panels) {
    if (!P.roof || !P.rf || KIND[P.roofKind] === undefined) continue;
    let e = byKey.get(P.key);
    if (!e) byKey.set(P.key, (e = { P, ids: [], kind: P.rf.rib ? 2 : KIND[P.roofKind] }));
    e.ids.push(P.id);
  }
  const list = [...byKey.values()];
  if (!list.length) return { empty: true };
  let tI = 0,
    tP = 0;
  const imgs = Promise.all(LIB.map((n) => env.image(`data/${n}.jpg`)));
  const pipes = Promise.all([
    env.compute(UNPACK, 'main', 'roofs.unpack'),
    env.compute(LIGHT, 'main', 'roofs.light'),
    env.compute(COMPOSE, 'main', 'roofs.compose'),
  ]);
  imgs.then(
    () => (tI = performance.now() - t0),
    () => {},
  );
  pipes.then(
    () => (tP = performance.now() - t0),
    () => {},
  );
  const cams = cameras(env.layout);
  const budget = (O.texels || 10) * 1e6,
    floor = O.minPpm || 44,
    ceil = O.maxPpm || 140;
  for (const e of list) {
    const P = e.P,
      fixed = P.rf.ppm || O.ppm;
    e.fixed = fixed;
    const s = cams.length ? seen(P, cams) : 1500 / Math.max(P.rf.dist ?? 60, 10);
    e.want = 100 * Math.pow(Math.max(s, 8) / 50, 0.7) * (e.kind === 0 ? 1 : P.rf.rib ? 1.4 : 0.8);
  }
  const PAD = 8,
    AL = 16;
  const dens = (e, k) => e.fixed || Math.min(ceil, Math.max(floor, e.want * k));
  const need = (k) =>
    list.reduce((a, e) => {
      const d = dens(e, k);
      return a + (e.P.w * d + 2 * PAD + AL) * ((e.P.h + 0.1) * d + 2 * PAD + AL);
    }, 0);
  let lo = 0.1,
    hi = 4;
  for (let i = 0; i < 20; i++) {
    const m = Math.sqrt(lo * hi);
    if (need(m) > budget) hi = m;
    else lo = m;
  }
  const over = Math.min(1, Math.sqrt((budget * 1.15) / need(lo)));
  const tot = need(lo) * over * over;
  const maxD = Math.min(dev.limits.maxTextureDimension2D, 8192);
  let AW = 1024;
  while (AW < 4096 && AW * AW < tot * 1.3) AW *= 2;
  while (AW < maxD && list.some((e) => e.P.w * dens(e, lo) * over + 64 > AW)) AW *= 2;
  for (const e of list) {
    e.ppm = Math.min(dens(e, lo) * over, (AW - 64) / e.P.w);
    e.below = Math.ceil(0.1 * e.ppm);
    e.tw = Math.ceil((e.P.w * e.ppm + 2 * PAD) / AL) * AL;
    e.th = Math.ceil((e.P.h * e.ppm + e.below + 2 * PAD) / AL) * AL;
  }
  list.sort((a, b) => b.th - a.th);
  let x = 0,
    y = 0,
    rowH = 0;
  for (const e of list) {
    if (x + e.tw > AW) {
      x = 0;
      y += rowH;
      rowH = 0;
    }
    e.x = x;
    e.y = y;
    x += e.tw;
    rowH = Math.max(rowH, e.th);
  }
  x = 0;
  y = Math.ceil((y + rowH) / 32) * 32 + 32;
  rowH = 0;
  for (const e of list) {
    if (e.kind) continue;
    e.fw = Math.ceil((e.P.w * FAR + 4) / 8) * 8;
    e.fh = Math.ceil((e.P.h * FAR + 4) / 8) * 8;
    if (x + e.fw > AW) {
      x = 0;
      y += rowH;
      rowH = 0;
    }
    e.fx = x;
    e.fy = y;
    x += e.fw;
    rowH = Math.max(rowH, e.fh);
  }
  const AH = Math.max(64, Math.ceil((y + rowH) / 64) * 64);
  let ncell = 0;
  for (const e of list) {
    e.W = weather(e.P, env.layout, e.kind === 0);
    e.at = ncell;
    ncell += e.W.nx * e.W.ny;
  }
  const CS = TS + XS,
    TL = new Float32Array(ncell * CS),
    RPd = new Float32Array(list.length * RPF);
  const blocks = [],
    fblocks = [];
  list.forEach((e, n) => {
    const { P, W } = e;
    const ox = e.x + PAD,
      oy = e.y + PAD + e.below;
    e.ox = ox;
    e.oy = oy;
    const m = (P.marks || [])
      .filter((m) => m && m.x != null)
      .slice(0, 2)
      .map((m) => [m.x, m.y, m.r || 0.35, 1]);
    const style = P.rf.style ?? ((P.seed * 7.31) % 1 < 0.7 ? 0.15 : 0.6);
    const tg = (e.tg = target(P, e.kind, W.A));
    const tile = e.kind === 0,
      rib = P.rf.rib;
    const wx = P.rf.wx || 0;
    let X = null,
      ext = new Array(24).fill(0);
    if (wx > 0 && tile && P.rf.look) {
      const d = (e.d = dress(W, P, tg, env.layout));
      X = d.X;
      ext = [...d.k, ...d.k2, ...d.skinC, d.even, ...d.cleanC, d.head, ...d.freshC, d.side, d.cut[0], d.cut[1], 0, 0];
    } else if (wx > 0 && rib && P.rf.sheets) {
      const d = (e.d = sheetMarks(W, P, tg, rib));
      X = d.X;
      ext = d.ext;
      if (d.gain) for (let i = 0; i < 3; i++) tg[i] *= 1 + (d.gain[i] - 1) * Math.min(wx, 1);
    }
    for (let q = 0; q < W.nx * W.ny; q++) {
      TL.set(W.T.subarray(q * TS, q * TS + TS), (e.at + q) * CS);
      if (X) TL.set(X.subarray(q * XS, q * XS + XS), (e.at + q) * CS + TS);
    }
    const prof = rib ? [rib[0], P.prof[1], rib[1], 1] : P.prof;
    RPd.set(
      [
        ox,
        oy,
        e.ppm,
        e.kind,
        P.w,
        P.h,
        P.seed,
        e.at,
        ...prof,
        W.nx,
        W.ny,
        W.pw,
        W.ch,
        ...P.col,
        W.A.age,
        W.lcov,
        W.mcov,
        W.gcov,
        W.A.old,
        W.A.vary,
        W.A.shade,
        W.trees,
        style,
        e.x,
        e.y,
        e.x + e.tw,
        e.y + e.th,
        ...P.U,
        tile ? W.form : P.metal || 0,
        ...P.V,
        tile ? W.butt : rib || (e.kind === 3 && P.prof[3] > 0.5) ? 1 : 0,
        ...P.N,
        O.norm ?? 1,
        ...tg,
        O.lgain ?? 1.05,
        ...(m[0] || [0, 0, 0, 0]),
        ...(m[1] || [0, 0, 0, 0]),
        O.low ?? 0.25,
        O.ao ?? 1.12,
        P.rf.wear ?? (e.kind ? W.A.vary : 1),
        tile ? W.lift : rib ? 1 : 0,
        tile ? e.fx + 2 : 0,
        tile ? e.fy + 2 : 0,
        FAR,
        0,
        ...ext,
      ],
      n * RPF,
    );
    if (tile)
      for (let j = 0; j < e.fh / 8; j++)
        for (let i = 0; i < e.fw / 8; i++) fblocks.push(((e.fx / 8 + i) | ((e.fy / 8 + j) << 10) | (n << 20)) >>> 0);
    for (let j = 0; j < e.th / 8; j++)
      for (let i = 0; i < e.tw / 8; i++) blocks.push(((e.x / 8 + i) | ((e.y / 8 + j) << 10) | (n << 20)) >>> 0);
  });
  const rows = Math.ceil(blocks.length / 4096),
    BLK = new Uint32Array(rows * 4096).fill(0xffffffff);
  BLK.set(blocks);
  const PR = new Float32Array(FORMS.length * 512);
  for (let k = 0; k < FORMS.length; k++)
    for (let i = 0; i < 256; i++) {
      PR[(k * 256 + i) * 2] = profile(i / 256, k);
      PR[(k * 256 + i) * 2 + 1] = lap(i / 256, k);
    }
  const tCpu = performance.now() - t0;
  const [im, [pU, pL, pC]] = await Promise.all([imgs, pipes]);
  const S = im[0].width;
  let lib = env.array({ width: S, height: S, layers: LIB.length, storage: true, label: 'roofs.lib' });
  im.forEach((img, k) => {
    const t = dev.createTexture({
      size: [img.width, img.height],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    dev.queue.copyExternalImageToTexture({ source: img }, { texture: t }, [img.width, img.height]);
    env.dispatch(
      pU,
      [t.createView(), lib.createView({ dimension: '2d', baseArrayLayer: k, arrayLayerCount: 1, mipLevelCount: 1 })],
      S / 8,
      S / 8,
    );
    t.destroy();
    img.close && img.close();
  });
  env.mips(lib);
  const bcRoofs = !!dev.vkBC7 && !(AW & 3) && !(AH & 3);
  const atlas = bcRoofs
    ? dev.createTexture({
        label: 'roofs.atlas',
        size: [AW, AH, 2],
        mipLevelCount: 6,
        format: 'bc7-rgba-unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
      })
    : env.array({ width: AW, height: AH, layers: 2, storage: true, mips: 6, label: 'roofs.atlas' });
  const frows = Math.max(1, Math.ceil(fblocks.length / 4096)),
    FB = new Uint32Array(frows * 4096).fill(0xffffffff);
  FB.set(fblocks);
  const bF = env.buffer(FB),
    bS2 = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  dev.queue.writeBuffer(bS2, 0, new Float32Array([0, 1, 0, 1]));
  const bRP = env.buffer(RPd),
    bB = env.buffer(BLK),
    bT = env.buffer(TL),
    bP = env.buffer(PR);
  const bA = dev.createBuffer({
    size: list.length * 32,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const bS = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const smp = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
  });
  const bake = async (sun) => {
    const U = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
    const tC = dev.createTexture({ size: [AW, AH], format: 'rgba8unorm', usage: U }),
      tH = dev.createTexture({ size: [AW, AH], format: 'rgba16float', usage: U });
    const dst = bcRoofs
      ? env.array({ width: AW, height: AH, layers: 2, storage: true, mips: 6, label: 'roofs.tmp' })
      : atlas;
    dev.queue.writeBuffer(bA, 0, new Uint32Array(list.length * 8));
    const l = Math.hypot(sun[0], sun[1], sun[2]) || 1;
    dev.queue.writeBuffer(bS, 0, new Float32Array([sun[0] / l, sun[1] / l, sun[2] / l, 0]));
    const lv = lib.createView({ dimension: '2d-array' }),
      cv = tC.createView(),
      hv = tH.createView();
    env.dispatch(pC, [bRP, bB, bT, lv, smp, bP, cv, hv, bA], 4096, rows);
    const av = dst.createView({ dimension: '2d-array', mipLevelCount: 1 });
    env.dispatch(pL, [bRP, bB, cv, hv, bA, av, bS], 4096, rows);
    if (fblocks.length) env.dispatch(pL, [bRP, bF, cv, hv, bA, av, bS2], Math.min(4096, fblocks.length), frows);
    env.mips(dst);
    tC.destroy();
    tH.destroy();
    if (bcRoofs) await dev.vkBC7(dst, 1, atlas);
  };
  const tB = performance.now();
  const sun0 = env.sunNow || env.sun;
  await bake(sun0);
  if (dev.vkBC7) lib = await dev.vkBC7(lib, 1);
  let acc = null;
  if (O.debug) acc = new Uint32Array(await env.readBuf(bA));
  const D = new Float32Array(list.length * 16);
  list.forEach((e, n) => {
    const { P, W } = e;
    D.set(
      [
        e.tg[0],
        e.tg[1],
        e.tg[2],
        P.rf.gain ?? 1,
        e.kind === 0 ? W.dep : P.rf.rib ? P.rf.rib[0] : W.lcov,
        W.A.age,
        P.metal || 0,
        e.ppm,
        ...(e.d ? e.d.rt || [Math.min(P.rf.wx, 1), e.d.k2[2], e.d.hold[0], e.d.hold[1]] : [0, 0, 0, 0]),
        ...((e.d && e.d.far) || [0, 0, 0, 0]),
      ],
      n * 16,
    );
    for (const id of e.ids)
      env.setPanel(id, [
        e.ox / AW,
        e.oy / AH,
        e.ppm / AW,
        e.ppm / AH,
        e.kind + 1,
        n,
        e.kind ? 0 : (e.fx + 2) / AW,
        e.kind ? 0 : (e.fy + 2) / AH,
      ]);
  });
  const main = new Map();
  for (const e of list) {
    if (e.kind) continue;
    const k = e.P.obj.index,
      m = main.get(k);
    if (!m || e.P.w * e.P.h > m.P.w * m.P.h) main.set(k, e);
  }
  for (const [k, e] of main)
    env.setObj(k, [
      e.W.lcov,
      e.W.A.age,
      e.W.gcov,
      e.d ? (e.P.rf.look.ridge === 'pale' ? 2 : 1) + 0.499 * Math.min(e.P.rf.wx, 1) : 1,
      ...e.tg.map((v, i) => v / Math.max(e.P.col[i], 1e-3)),
      e.W.A.old,
    ]);
  if (acc)
    globalThis.roofsDebug = {
      list: list.map((e, n) => {
        const b = n * 8,
          c1 = Math.max(1, acc[b + 3]),
          c2 = Math.max(1, acc[b + 6]);
        return {
          name: e.P.obj.name,
          kind: e.kind,
          ppm: e.ppm,
          want: e.want,
          x: e.x,
          y: e.y,
          w: e.tw,
          h: e.th,
          col: e.P.col,
          tg: e.tg,
          mean: [0, 1, 2].map((i) => acc[b + i] / c1 / 1024),
          D: acc[b + 4] / c2 / 1024,
          ao: acc[b + 5] / c2 / 1024,
          l: e.W.lcov,
          m: e.W.mcov,
          g: e.W.gcov,
          trees: e.W.trees,
        };
      }),
      AW,
      AH,
      read: (l, m) => env.readTex(atlas, l, m),
    };
  const info = {
    slopes: list.length,
    atlas: [AW, AH],
    mb: +((AW * AH * 8 * 1.33) / 1e6 + (S * S * 4 * LIB.length * 1.33) / 1e6).toFixed(1),
    cpuMs: Math.round(tCpu),
    imgMs: Math.round(tI),
    pipeMs: Math.round(tP),
    bakeMs: Math.round(performance.now() - tB),
    ms: Math.round(performance.now() - t0),
  };
  globalThis.roofsInfo = info;
  if (O.log) console.log('buildings roofs ' + JSON.stringify(info));
  let cur = Array.from(sun0).join();
  return {
    a: atlas,
    b: lib,
    data: D,
    setSun(dir) {
      const k = Array.from(dir).join();
      if (k === cur) return;
      cur = k;
      bake(dir);
    },
    dispose() {
      for (const b of [bRP, bB, bF, bS2, bT, bP, bA, bS]) b.destroy();
    },
  };
}

export const wgsl = (r, env) => (r.empty ? '' : shade(!!env.ctx, !!(env.options && env.options.debug)));
