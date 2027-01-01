import { runInChunks, readBuffer } from '../shell/gpu.js';
import { classify, collectProxies, rasterCrowns, rasterShrubs } from './gi-scene.js';
import { setKind } from './sets.js';
import * as K from './pt-kernels.js';
import * as S from './sc-kernels.js';
import { shEval } from './gi-fit.js';

export const PCFG = {
  fine: 52,
  rays: 128,
  bounces: 3,
  steps: 180,
  groundGain: 1.6,
  groundSat: 0.9,
  groundTint: [1.02, 1.0, 0.97],
  groundMax: 0.45,
  rockWarm: 0.0,
  wallGain: 2.4,
  wallSat: 1.2,
  wallMax: 0.7,
  rough: 0.5,
  leafGain: 1.6,
  leaf: 0.7,
  near: 1.25,
  far: 0.75,
  falloff: 4,
  wNear: 1.8,
  wFar: 0.85,
  wFall: 4,
  seaSky: 0.12,
  seaSun: 0.004,
  tail: 0.6,
  horizon: 0.06,
  blur: 0.8,
  slices: 2,
  only: null,
  skyFlat: 0.3,
  treeShadow: 0.9,
  zenith: 1.1,
  skyDir: 0.6,
  tune: false,
  cache: true,
  walls: true,
  reach: 6,
  cRays: 48,
  shrub: 3.5,
  absK: 0.85,
  cK: 1.6,
  cSat: 1.25,
  cone: 0.3,
  reliefSun: 0.6,
  reliefReach: 2.0,
  wGround: 0.5,
  wReach: 2.5,
  wRays: 64,
  coarse: true,
  tightR: 0.8,
  tight: 0.3,
  skirtR: 2.2,
  skirt: 2.6,
  skirtG: 0.5,
  skirtS: 0.6,
  skirtB: 0.4,
};

export const MIX = {
  bounce: 2,
  sky: 0.85,
  sat: 1.5,
  top: [0.72, 0.95, 1.7],
  side: [0.88, 0.97, 1.35],
  deep: 1.6,
  deepB: 0.25,
  relief: 0.6,
  reliefSky: 0.7,
  even: 0.4,
  sward: [0.7, 1.12, 0.8],
  swSide: 0.8,
  swLevel: 0.9,
  swB: 0.35,
  swK: 0.55,
  view: 0,
  lit: [1.15, 1.0, 1.2],
  litFar: 0.8,
  down: [1.7, 1.7, 1.4],
  wK: 1.2,
  wHeld: 0.45,
  wB: 0.4,
  wOff: 1,
  dirK: 1.1,
  swSun: 0.85,
};
const ALB = {
  rock: [0.2, 0.185, 0.165],
  grass: [0.09, 0.13, 0.045],
  dry: [0.2, 0.19, 0.09],
  shrub: [0.07, 0.08, 0.045],
  forest: [0.07, 0.07, 0.045],
  path: [0.22, 0.19, 0.15],
  shore: [0.17, 0.16, 0.15],
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const v3 = (a) => `vec3f(${a.map((x) => x.toFixed(4)).join(',')})`;

const EXTRACT = `
struct XU { geo: vec4f };
@group(1) @binding(0) var<uniform> X: XU;
@group(1) @binding(1) var<storage, read_write> xo: array<vec4f>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (f32(id.x) >= X.geo.w || f32(id.y) >= X.geo.w) { return; }
  let p = X.geo.xy + (vec2f(id.xy) + 0.5) * X.geo.z;
  let h = terrainHeight(p); let c = terrainCover(p);
  var w = array<f32, 7>(c.rock, c.grass * (1.0 - c.dry), c.grass * c.dry, c.shrub, c.forest * 0.5, c.path, c.shore * 0.3);
  var k = array<vec3f, 7>(${['rock', 'grass', 'dry', 'shrub', 'forest', 'path', 'shore'].map((n) => v3(ALB[n])).join(', ')});
  var a = vec3f(0.0); var t = 0.0;
  for (var i = 0; i < 7; i++) { a += k[i] * w[i]; t += w[i]; }
  a = select(vec3f(0.15, 0.14, 0.12), a / max(t, 1e-3), t > 0.01);
  let cn = groundCanopy(p);
  let o = (id.y * u32(X.geo.w) + id.x) * 2u;
  xo[o] = vec4f(h, c.grass, c.rock, 0.0);
  xo[o + 1u] = vec4f(mix(a, clamp(cn.rgb, vec3f(0.0), vec3f(0.8)), saturate(cn.a) * 0.7), saturate(cn.a));
}`;

export async function compilePT(E) {
  const out = {};
  const xbgl = E.device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 4, buffer: { type: 'uniform' } },
      { binding: 1, visibility: 4, buffer: { type: 'storage' } },
    ],
  });
  await Promise.all([
    ...['GROUND', 'SPLAT', 'MEDIA', 'BRICK', 'SUN_G', 'SUN_V', 'PLACE', 'PATH', 'MEND', 'FILL', 'BLUR', 'PACK'].map(
      async (n) => {
        out[n] = await E.g.compute('pt/' + n, K[n]);
      },
    ),
    ...['SC_COL', 'SC_GEO', 'SC_SUN', 'SC_GROUND', 'SC_MEAN', 'SC_OUT', 'SC_LIST', 'SC_WALL', 'SC_WOUT'].map(
      async (n) => {
        out[n] = await E.g.compute('pt/' + n, S[n]);
      },
    ),
    E.compute({ label: 'pt/extract', code: EXTRACT, layouts: [xbgl] }).then((p) => {
      out.extract = p;
      out.xbgl = xbgl;
    }),
  ]);
  return out;
}

export function regionsFor(E, cfg) {
  const T = E.terrain,
    L = E.layout,
    out = [];
  const B = (L.buildings || []).filter((b) => b && Number.isFinite(b.x));
  for (const s of L.shots || []) {
    const m = s.mid;
    if (!m || s.name === 'interior' || /interior/.test(s.name)) continue;
    if (cfg.only && !cfg.only.includes(s.name)) continue;
    const p = m.position,
      t = m.target;
    let fx = t[0] - p[0],
      fz = t[2] - p[2];
    const l = Math.hypot(fx, fz) || 1;
    fx /= l;
    fz /= l;
    const fd = m.focusDistance || l;
    if (p[1] - Math.max(0, T.height(p[0], p[2])) > 20 || fd > 120) continue;
    let cx,
      cz,
      size = cfg.fine;
    if (fd > 45) {
      cx = p[0] + fx * fd;
      cz = p[2] + fz * fd;
      size = 32;
    } else {
      const a = Math.min(Math.max(fd * 0.5 + 4, Math.min(fd, size * 0.5 - 8)), Math.max(size, fd + 22) * 0.5 - 10);
      cx = p[0] + fx * a;
      cz = p[2] + fz * a;
      size = Math.max(size, fd + 22);
    }
    out.push({ name: s.name, cx, cz, size, fine: true });
  }
  const main = B.filter((b) => B.filter((o) => Math.hypot(o.x - b.x, o.z - b.z) < 90).length > 2);
  const src = main.length ? main : B;
  if (src.length) {
    const xs = src.map((b) => b.x),
      zs = src.map((b) => b.z);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      z0 = Math.min(...zs),
      z1 = Math.max(...zs);
    out.push({ name: 'village', cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, size: Math.max(x1 - x0, z1 - z0) + 60 });
  }
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  const b = T.bounds,
    n = 64;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = b.minX + ((i + 0.5) / n) * (b.maxX - b.minX),
        z = b.minZ + ((j + 0.5) / n) * (b.maxZ - b.minZ);
      if (T.height(x, z) > 0) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
    }
  if (x1 < x0) {
    x0 = b.minX;
    x1 = b.maxX;
    z0 = b.minZ;
    z1 = b.maxZ;
  }
  out.push({ name: 'island', cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, size: Math.max(x1 - x0, z1 - z0) + 60 });
  return out.slice(-8);
}

export async function bakePT(E, cfgIn, KN) {
  const cfg = { ...PCFG, ...cfgIn },
    { g, device } = E,
    T = E.terrain;
  const { NP, NPY, NV, NVY, BR } = K;
  const t00 = performance.now();
  let tm = t00;
  const stats = { ms: {}, regions: [], notes: [] };
  const lap = async (n) => {
    await device.queue.onSubmittedWorkDone();
    const t = performance.now();
    stats.ms[n] = Math.round((stats.ms[n] || 0) + t - tm);
    tm = t;
  };
  KN ||= await compilePT(E);
  await lap('compile');
  const regs = regionsFor(E, cfg);
  const cols = Math.min(4, regs.length),
    rows = Math.ceil(regs.length / cols),
    AW = cols * NP,
    AH = rows * NP;
  const o0 = g.tex(AW, AH, 'rgba8unorm', { d3: NPY }),
    o1 = g.tex(AW, AH, 'rgba8unorm', { d3: NPY }),
    oS = g.tex(AW, AH, 'rgba8unorm');
  const cached = cfg.cache ? regs.filter((R) => R.fine || cfg.coarse) : [];
  cached.forEach((R, i) => {
    R.layer = i;
  });
  const { NS, BW, BD, BT, BCAP } = S;
  const oG = cached.length ? g.tex(NS, NS, 'rgba8unorm', { layers: cached.length, array: true }) : null;
  const walls = cfg.cache && cfg.walls;
  const oI = walls ? g.tex(AW / 2, AH / 2, 'rgba8unorm', { d3: NPY / 2 }) : null,
    oB = walls ? g.tex(BW * BT, BW * BT, 'rgba8unorm', { d3: BD * BT * 2 }) : null;
  const owned = [o0, o1, oS, oG, oI, oB].filter(Boolean);
  const nv = NV * NV * NVY,
    np = NP * NP * NPY,
    nc = NV * NV;
  const tmp = [];
  const sbo = (n, d) => {
    const b = g.sbo(n, d);
    tmp.push(b);
    return b;
  };
  const vox = sbo(nv * 8),
    gnd = sbo(nc * 32),
    terr = sbo(nc * 32),
    brk = sbo((nv / 64) * 4),
    pl = sbo(np * 16),
    blk = sbo(np * 8);
  const acc = [sbo(np * 128), sbo(np * 128)],
    val = [sbo(np * 4), sbo(np * 4)],
    crw = sbo(nc * 16),
    low = sbo(nc * 8),
    cmp = sbo(np * 32);
  const NF = 12 * 4 + 40 + 128 + 8;
  const u = new Float32Array(NF);
  const ubo = g.ubo(NF * 4);
  tmp.push(ubo);
  const xu = g.ubo(16);
  tmp.push(xu);
  const xbg = device.createBindGroup({
    layout: KN.xbgl,
    entries: [
      { binding: 0, resource: { buffer: xu } },
      { binding: 1, resource: { buffer: terr } },
    ],
  });
  const dummy = g.tex(4, 4, 'rgba16float'),
    dummyD = g.tex(4, 4, 'depth32float');
  tmp.push(dummy, dummyD);
  const set = (i, ...v) => u.set(v.flat(), i * 4);
  const flush = () => device.queue.writeBuffer(ubo, 0, u);
  const run = (k, map, x, y, z = 1) => {
    flush();
    g.dispatch(KN[k], { U: ubo, ...map }, x, y, z);
  };
  const chunk = (k, map, total, per, enc) => {
    const bg = KN[k].bind({ U: ubo, ...map });
    return runInChunks(
      device,
      Math.ceil(total / per),
      (e, at, c) => {
        u[7] = at * per;
        flush();
        const p = e.beginComputePass();
        p.setPipeline(KN[k].pipe);
        p.setBindGroup(0, bg);
        enc(p, c * per);
        p.end();
      },
      { first: 2, targetMs: 80, abortMs: 8000, label: 'pt.' + k },
    ).finally(() => {
      u[7] = 0;
    });
  };
  const d3 = [Math.ceil(NP / 4), Math.ceil(NPY / 4), Math.ceil(NP / 4)];
  const qu = new Float32Array(36),
    quo = g.ubo(144);
  tmp.push(quo);
  const cu = new Float32Array(16),
    cuo = g.ubo(64);
  tmp.push(cuo);
  const ns = NS * NS;
  const fg = oG && sbo(ns * 16),
    fa = oG && sbo(ns * 16),
    sres = oG && sbo(ns * 32),
    mean = oG && sbo(NP * NP * 16),
    colb = oG && sbo(nc * 16);
  const cnt = walls && sbo(16),
    list = walls && sbo(BCAP * 4),
    wres = walls && sbo(4096 * 64 * 32),
    widx = walls && sbo((nv / 64) * 4);
  const sky = E.light.sky,
    sl = Math.hypot(...E.sun),
    sun = Array.from(E.sun).map((v) => v / sl),
    sunC = Array.from(sky.sunColor);
  const skyUp = lum(sky.skyColor);
  const P = E.host.options && E.host.params.values;
  const LC = E.light.colorsFor(Array.from(E.sun), P);
  const skyL = lum(shEval(sky.sh, [0, 1, 0], P['light.ambientSat'] ?? 0.5)) * (P['light.ambient'] ?? 1);
  const nrm = (c, k) => {
    const l = lum(c) || 1;
    return c.map((v) => (v / l) * k);
  };
  const out = {};
  const setMix = (M) => {
    const kb = M.view === 2 ? 0 : M.bounce,
      ks = M.view === 1 ? 0 : M.sky * skyL;
    out.skyTop = nrm(M.top, skyL * M.sky);
    out.skySide = nrm(M.side, skyL * M.sky);
    out.even = nrm(M.side, ks * M.even);
    qu.set([
      ...LC.sun.map((v, i) => (v / sunC[i]) * kb),
      M.sat,
      ...nrm(M.top, ks),
      1,
      ...nrm(M.side, ks),
      M.deep,
      ...nrm(M.sward, 1),
      M.swSide,
      M.swLevel,
      M.swB,
      M.swK,
      0,
      0,
      0,
      0,
      0,
      M.reliefSky,
      0,
      M.relief,
      M.deepB,
      ...nrm(M.top, 1),
      M.dirK ?? 1,
      ...out.even,
      0,
    ]);
  };
  setMix(cfg.mix);
  const pack = (R, src, sv, gb) => {
    qu[20] = R.ax;
    qu[21] = R.ay;
    device.queue.writeBuffer(quo, 0, qu);
    run('PACK', { Q: quo, src, sv, o0, o1, oS, gnd: gb, cmp }, ...d3);
  };
  const kept = [];
  const tab = new Float32Array(128);
  for (let e = 0; e < 4; e++)
    for (let a = 0; a < 8; a++) {
      let s = 0;
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const y = Math.max(0.01, ((e + (i + 0.5) / 4) / 4) ** 2),
            az = ((a + (j + 0.5) / 4) / 8 - 0.5) * 2 * Math.PI,
            r = Math.sqrt(1 - y * y);
          s += lum(sky.radiance([r * Math.cos(az), y, r * Math.sin(az)]));
        }
      tab[(e * 8 + a) * 4] = s / 16 / skyUp;
    }
  {
    let s = 0,
      w = 0;
    for (let i = 0; i < 64; i++) {
      const y = (i + 0.5) / 64,
        el = Math.min(3, Math.max(0, Math.sqrt(y) * 4 - 0.5)),
        e0 = Math.floor(el),
        e1 = Math.min(3, e0 + 1);
      for (let a = 0; a < 8; a++) {
        s += y * (tab[(e0 * 8 + a) * 4] * (1 - (el - e0)) + tab[(e1 * 8 + a) * 4] * (el - e0));
        w += y;
      }
    }
    for (let i = 0; i < 32; i++) tab[i * 4] = Math.pow((tab[i * 4] * w) / s, 1 - cfg.skyFlat);
    s = 0;
    w = 0;
    for (let i = 0; i < 64; i++) {
      const y = (i + 0.5) / 64,
        el = Math.min(3, Math.max(0, Math.sqrt(y) * 4 - 0.5)),
        e0 = Math.floor(el),
        e1 = Math.min(3, e0 + 1);
      for (let a = 0; a < 8; a++) {
        s += y * (tab[(e0 * 8 + a) * 4] * (1 - (el - e0)) + tab[(e1 * 8 + a) * 4] * (el - e0));
        w += y;
      }
    }
    for (let i = 0; i < 32; i++) tab[i * 4] *= w / s;
    for (let i = 0; i < 32; i++) {
      const y = ((Math.floor(i / 8) + 0.5) / 4) ** 2;
      tab[i * 4] *= Math.exp(cfg.zenith * (y - 0.5) * 2);
      const az = (((i % 8) + 0.5) / 8 - 0.5) * 2 * Math.PI,
        sl2 = Math.hypot(sun[0], sun[2]) || 1;
      tab[i * 4] *= Math.exp(cfg.skyDir * ((Math.cos(az) * sun[0] + Math.sin(az) * sun[2]) / sl2) * (1 - y));
    }
    s = 0;
    w = 0;
    for (let i = 0; i < 64; i++) {
      const y = (i + 0.5) / 64,
        el = Math.min(3, Math.max(0, Math.sqrt(y) * 4 - 0.5)),
        e0 = Math.floor(el),
        e1 = Math.min(3, e0 + 1);
      for (let a = 0; a < 8; a++) {
        s += y * (tab[(e0 * 8 + a) * 4] * (1 - (el - e0)) + tab[(e1 * 8 + a) * 4] * (el - e0));
        w += y;
      }
    }
    for (let i = 0; i < 32; i++) tab[i * 4] *= w / s;
  }
  const slotOf = (d) => d.slot || E.parts.find((p) => p.name === d.owner)?.slot || d.owner;
  const prox = collectProxies(E, {});
  const solid = new Set(),
    ground = new Set(),
    leafCast = new Set();
  for (const d of E.draws)
    if (
      d.shadowPipeline &&
      d.pass === 'opaque' &&
      /^(trees|set-trees)\/.*cast$|^set-shrubs\/juniper-shrubs$|^grass-geometry\/juniper$/.test(String(d.name))
    )
      leafCast.add(d);
  for (const d of E.draws) {
    if (!d.pipeline || d.pass !== 'opaque' || d.enabled === false) continue;
    const nm = String(d.name || ''),
      sl_ = slotOf(d);
    if (sl_ === 'terrain') {
      if (/\/(ground|rocks|outcrop|skerry|shore-formation|shore-rock|dress)$/.test(nm)) ground.add(d);
      continue;
    }
    if (d.bake === false) continue;
    if (
      /^set-ground/.test(d.owner) &&
      (d.contactClass || setKind(d.owner, String(d.label || nm), !!d.shadow)) === 'ground'
    ) {
      ground.add(d);
      continue;
    }
    if (classify(d, sl_) === 'solid') solid.add(d);
  }
  stats.cap = {};
  const shrubs = new Set(),
    stones = new Set(ground);
  for (const d of E.draws) {
    const nm = String(d.name || '');
    if (d.pass === 'opaque' && d.shadowPipeline && d.contactClass === 'shrub') shrubs.add(d);
    if (d.pipeline && d.pass === 'opaque' && /^set-ground\/.*stones$/.test(nm)) {
      stones.add(d);
    }
  }
  const cap = async (set_, o, tag = 'solid') => {
    if (!set_.size) return null;
    const tc = performance.now();
    const saved = [...set_].map((d) => d.bake);
    for (const d of set_) d.bake = true;
    try {
      return await E.capture({ ...o, filter: (d) => set_.has(d), mode: 'albedo', key: 'gi.bake' });
    } catch (e) {
      stats.notes.push('capture: ' + (e?.message || e));
      return null;
    } finally {
      [...set_].forEach((d, i) => (d.bake = saved[i]));
      const dt = Math.round(performance.now() - tc);
      stats.cap[tag] = (stats.cap[tag] || 0) + dt;
      stats.cap[tag + '1'] ??= dt;
    }
  };
  const farA = [0.13, 0.12, 0.1].map((v, i) => v * cfg.groundGain * cfg.groundTint[i]);
  for (const [ri, R] of regs.entries()) {
    const vx = R.size / NV;
    R.x0 = R.cx - R.size / 2;
    R.z0 = R.cz - R.size / 2;
    let lo = 1e9,
      hi = -1e9;
    for (let j = 0; j <= 24; j++)
      for (let i = 0; i <= 24; i++) {
        const h = Math.max(0, T.height(R.x0 + (i / 24) * R.size, R.z0 + (j / 24) * R.size));
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    for (const b of E.layout.buildings || [])
      if (b && Math.abs(b.x - R.cx) < R.size / 2 && Math.abs(b.z - R.cz) < R.size / 2)
        hi = Math.max(hi, (b.y ?? 0) + (b.h ?? b.ridgeH ?? 5) - 6);
    R.y0 = lo - 0.6;
    const span = Math.max(hi - R.y0 + 11, 14);
    const vy = R.fine ? Math.max(vx, span / NVY) : Math.max(span / NVY, 0.4);
    R.vy = vy;
    R.vx = vx;
    R.ax = (ri % cols) * NP;
    R.ay = Math.floor(ri / cols) * NP;
    R.h = vy * NVY;
    u.fill(0);
    set(0, R.x0, R.y0, R.z0, vx);
    set(1, vy, 1 / vx, 1 / vy, 0);
    set(2, sun, R.fine ? cfg.rays : Math.round(cfg.rays * 0.67));
    set(3, sunC, cfg.bounces);
    set(6, cfg.groundGain, cfg.wallGain, cfg.rough, cfg.leafGain);
    set(7, cfg.near, cfg.far, cfg.falloff, cfg.leaf);
    set(8, cfg.seaSky, cfg.seaSun, cfg.tail, cfg.wallSat);
    let land = 0,
      tot = 0;
    for (let i = 0; i < 32; i++)
      for (const rr of [0.6, 0.9, 1.4]) {
        const a = (i / 32) * 6.2832;
        tot++;
        if (T.height(R.cx + Math.cos(a) * R.size * rr, R.cz + Math.sin(a) * R.size * rr) > 0) land++;
      }
    land /= tot;
    set(
      9,
      farA.map((v, i) => (v * sun[1] * 0.7 * land + cfg.seaSun * (1 - land)) * sunC[i]),
      cfg.horizon * land,
    );
    set(10, lum(farA) * 0.8 * land + cfg.seaSky * (1 - land), ri * 17 + 1, cfg.steps, cfg.skirtB);
    set(20, cfg.wNear, cfg.wFar, cfg.wFall, cfg.wallMax);
    set(21, 0, 0, 0, 0);
    set(11, 2, 0.002, 0, 0);
    u.set(tab, 88);
    set(54, cfg.rockWarm, cfg.groundMax, R.fine ? cfg.reliefSun : 0.35, Math.max(cfg.reliefReach, (R.size / NS) * 8));
    set(55, cfg.skirt, cfg.skirtG, cfg.skirtS, cfg.cSat);
    const G = { x0: R.x0, z0: R.z0, cell: vx, w: NV, h: NV };
    device.queue.writeBuffer(xu, 0, new Float32Array([R.x0, R.z0, vx, NV]));
    g.run((e) => {
      e.clearBuffer(vox);
      const p = e.beginComputePass();
      p.setPipeline(KN.extract);
      p.setBindGroup(0, E.bindGroup('main', 'lit'));
      p.setBindGroup(1, xbg);
      p.dispatchWorkgroups(NV / 8, NV / 8);
      p.end();
    });
    const cy = R.y0 + R.h / 2,
      range = R.h + 60,
      ss = R.fine && R.layer !== undefined ? S.SF : 2;
    const top = { center: [R.cx, cy, R.cz], half: R.size / 2, depth: range, fwd: [0, -1, 0], up: [0, 0, -1] };
    const cg = !R.fine
      ? null
      : await cap(R.layer !== undefined ? stones : ground, { ...top, size: NV * ss, lod: 20, update: false }, 'ground');
    set(4, cy, range, cg ? 1 : 0, ss);
    set(5, cfg.groundSat, cfg.groundTint);
    run('GROUND', { terr, cC: cg?.color || dummy, cD: cg?.depth || dummyD, gnd }, NV / 8, NV / 8);
    if (R.layer === undefined) cg?.dispose();
    const splat = async (o, keep) => {
      const c = await cap(solid, { lod: R.fine ? 20 : 80, update: false, ...o }, R.fine ? 'solid' : 'coarse');
      if (!c) return;
      set(4, c.view.fwd, keep ? 1 : 0);
      u.set(c.view.viewProj, 48);
      u.set(c.view.inv, 64);
      run(
        'SPLAT',
        { cC: c.color, cN: c.aux, cD: c.depth, gnd, vox },
        Math.ceil(c.view.width / 8),
        Math.ceil(c.view.height / 8),
      );
      c.dispose();
    };
    const res = NV * 2,
      resY = R.fine ? NVY * 3 : NVY * 2;
    const views = [];
    const nsl = R.fine ? cfg.slices : 1;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.3,
        f = [Math.cos(a), 0, Math.sin(a)],
        ext = R.size * 0.5 * (Math.abs(f[0]) + Math.abs(f[2]));
      for (let s = 0; s < nsl; s++) {
        const dep = (2 * ext) / nsl,
          off = -ext + dep * (s + 0.5);
        views.push({
          center: [R.cx + f[0] * off, cy, R.cz + f[2] * off],
          half: ext,
          halfH: R.h / 2,
          depth: dep + 0.5,
          size: Math.round(res * 1.3),
          height: resY,
          fwd: f,
          up: [0, 1, 0],
        });
      }
    }
    if (R.fine)
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 1.1,
          el = i % 2 ? 0.6 : -0.35,
          f = [Math.cos(a) * Math.cos(el), -Math.sin(el), Math.sin(a) * Math.cos(el)];
        views.push({
          center: [R.cx, cy, R.cz],
          half: R.size * 0.71,
          halfH: R.size * 0.71 * Math.abs(Math.sin(el)) + R.h / 2,
          depth: R.size * 1.5,
          size: Math.round(res * 1.4),
          height: Math.round(res * 0.9),
          fwd: f,
          up: [0, 1, 0],
        });
      }
    await splat({ ...top, size: res }, false);
    await splat({ ...top, size: res, fwd: [0, 1, 0] }, true);
    for (const v of views) await splat(v, false);
    let tsm = null;
    if (R.fine && leafCast.size) {
      const saved = [...leafCast].map((d) => d.bake);
      for (const d of leafCast) d.bake = true;
      try {
        tsm = await E.capture({
          center: [R.cx, cy, R.cz],
          half: R.size * 0.75,
          depth: 240,
          size: 1024,
          fwd: sun.map((v) => -v),
          up: [0, 1, 0],
          filter: (d) => leafCast.has(d),
          mode: 'depth',
          key: 'gi.bake',
          update: false,
        });
      } catch (e) {
        stats.notes.push('tree shadow: ' + (e?.message || e));
      } finally {
        [...leafCast].forEach((d, i) => (d.bake = saved[i]));
      }
      if (tsm) {
        u.set(tsm.view.viewProj, 48);
        u[21 * 4 + 3] = cfg.treeShadow;
        set(11, 2, 0.4 / 240, 0, 0);
      }
    }
    const tsmT = tsm?.depth || dummyD;
    await lap('capture');
    device.queue.writeBuffer(crw, 0, rasterCrowns(G, prox.crowns).U);
    device.queue.writeBuffer(low, 0, rasterShrubs(G, prox.shrubs));
    run('MEDIA', { crw, low, gnd, vox }, NV / 8, NV / 8);
    run('BRICK', { vox, gnd, brk }, Math.ceil(NV / BR / 4), Math.ceil(NVY / BR / 4), Math.ceil(NV / BR / 4));
    await lap('media');
    const rowsEnc = (p, n) => p.dispatchWorkgroups(NV / 8, n / 8);
    await chunk('SUN_G', { vox, gnd, brk, tsm: tsmT }, NV, 16, rowsEnc);
    await chunk('SUN_V', { vox, gnd, brk, tsm: tsmT }, NV, 16, rowsEnc);
    await lap('sun');
    run('PLACE', { vox, gnd, brk, pl }, ...d3);
    await chunk('PATH', { vox, gnd, brk, pl, acc: acc[0], val: val[0], blk, tsm: tsmT }, np, 4096, (p, n) =>
      p.dispatchWorkgroups(n / 64),
    );
    await lap('path');
    let a = 0;
    run('MEND', { src: acc[0], sv: val[0], blk, dst: acc[1] }, ...d3);
    [acc[0], acc[1]] = [acc[1], acc[0]];
    for (const st of [1, 1, 1, 2, 2, 4, 8]) {
      set(4, st, 0, 0, 0);
      run('FILL', { src: acc[a], sv: val[a], dst: acc[1 - a], dv: val[1 - a] }, ...d3);
      a = 1 - a;
    }
    for (let it = 0; it < 2; it++)
      for (const ax of it
        ? [
            [1, 0, 0],
            [0, 0, 1],
          ]
        : [
            [1, 0, 0],
            [0, 0, 1],
            [0, 1, 0],
          ]) {
        set(4, ax, cfg.blur * (it ? 0.6 : 1));
        run('BLUR', { src: acc[a], sv: val[a], dst: acc[1 - a], vox, gnd }, ...d3);
        [acc[0], acc[1]] = [acc[1], acc[0]];
      }
    pack(R, acc[a], val[a], gnd);
    if (cfg.tune) {
      const K3 = [g.sbo(np * 128), g.sbo(np * 4), g.sbo(nc * 32)];
      g.run((e) => {
        e.copyBufferToBuffer(acc[a], 0, K3[0], 0, np * 128);
        e.copyBufferToBuffer(val[a], 0, K3[1], 0, np * 4);
        e.copyBufferToBuffer(gnd, 0, K3[2], 0, nc * 32);
      });
      kept.push({ R, K3, u: u.slice() });
      owned.push(...K3);
    }
    await lap('filter');
    if (R.layer !== undefined) {
      const caps = [];
      const hold = (c) => {
        if (c) caps.push(c);
        return c;
      };
      const fgc = hold(cg);
      const st = hold(await cap(solid, { ...top, size: NS, lod: R.fine ? 20 : 60, update: false }, 'cache'));
      run('SC_COL', { vox, gnd, col: colb }, NV / 8, NV / 8);
      let lt = null;
      if (shrubs.size && (R.fine || R.name === 'village')) {
        const saved = [...shrubs].map((d) => d.bake);
        for (const d of shrubs) d.bake = true;
        try {
          lt = hold(
            await E.capture({
              ...top,
              size: NS,
              filter: (d) => shrubs.has(d),
              mode: 'depth',
              key: 'gi.bake',
              update: false,
              lod: R.fine ? 20 : 60,
              detail: R.fine ? 0.04 : 0,
            }),
          );
        } catch (e) {
          stats.notes.push('shrubs: ' + (e?.message || e));
        } finally {
          [...shrubs].forEach((d, i) => (d.bake = saved[i]));
        }
      }
      await lap('cacheCap');
      const cell = R.size / NS,
        reach = Math.max(cfg.reach, cell * 14);
      cu.set([
        cy,
        range,
        fgc ? 1 : 0,
        st ? 1 : 0,
        reach,
        R.fine ? cfg.cRays : cfg.cRays / 2,
        cfg.shrub * Math.min(1, 0.3 / cell),
        R.layer,
        cfg.absK,
        cfg.cK,
        cfg.cone,
        0,
        lt ? 1 : 0,
        Math.max(cfg.tightR, cell * 6),
        cfg.tight,
        Math.max(cfg.skirtR, cell * 8),
      ]);
      device.queue.writeBuffer(cuo, 0, cu);
      const base = { C: cuo, Q: quo, vox, gnd, brk, tsm: tsmT, src: acc[a], fg, fa, sres, mean, oG, cmp };
      run(
        'SC_GEO',
        {
          C: cuo,
          gnd,
          low,
          vox,
          cC: fgc?.color || dummy,
          cD: fgc?.depth || dummyD,
          sC: st?.color || dummy,
          sT: st?.depth || dummyD,
          col: colb,
          lT: lt?.depth || dummyD,
          fg,
          fa,
        },
        NS / 8,
        NS / 8,
      );
      for (const c of caps) c.dispose();
      await chunk('SC_SUN', base, NS, 64, (p, n) => p.dispatchWorkgroups(NS / 8, n / 8));
      await chunk('SC_GROUND', base, NS, 32, (p, n) => p.dispatchWorkgroups(NS / 8, n / 8));
      run('SC_MEAN', { sres, mean }, NP / 8, NP / 8);
      run('SC_OUT', { C: cuo, sres, mean, fg, oG }, NS / 8, NS / 8);
      await lap('cache');
      if (walls && R.fine) {
        const c0 = Math.min(BCAP, (await readBuffer(device, cnt, 16, Uint32Array))[0]);
        cu.set([0, c0 + 4096, R.ax / 2, R.ay / 2], 12);
        device.queue.writeBuffer(cuo, 0, cu);
        run(
          'SC_LIST',
          { C: cuo, brk, cnt, list, widx, oI },
          Math.ceil(NV / 16),
          Math.ceil(NVY / 16),
          Math.ceil(NV / 16),
        );
        const raw = (await readBuffer(device, cnt, 16, Uint32Array))[0],
          c1 = Math.min(BCAP, c0 + 4096, raw);
        if (raw > c1) {
          device.queue.writeBuffer(cnt, 0, new Uint32Array([c1]));
          stats.notes.push('wall cache full in ' + R.name);
        }
        stats.bricks = (stats.bricks || 0) + c1 - c0;
        R.bricks = c1 - c0;
        if (c1 > c0) {
          cu.set([cfg.wReach, cfg.wRays], 4);
          cu[10] = cfg.wGround;
          cu.set([c0, c1], 14);
          device.queue.writeBuffer(cuo, 0, cu);
          await chunk('SC_WALL', { ...base, list, wres }, (c1 - c0) * 64, 4096, (p, n) => p.dispatchWorkgroups(n / 64));
          await chunk(
            'SC_WOUT',
            { C: cuo, list, widx, wres, oB },
            Math.ceil(((c1 - c0) * BT ** 3) / 4096) * 4096,
            65536,
            (p, n) => p.dispatchWorkgroups(n / 64),
          );
          R.walls = true;
        }
        await lap('walls');
      }
    }
    tsm?.dispose();
    if (cfg.debug && R.fine) {
      const A = await readBuffer(device, acc[a], np * 128),
        V = await readBuffer(device, val[a], np * 4),
        P = await readBuffer(device, pl, np * 16);
      const m = [0, 1, 2, 3, 4, 5, 6, 7].map(() => [0, 0, 0, 0]);
      let n = 0;
      const cl = [0, 0, 0, 0];
      for (let i = 0; i < np; i++) {
        cl[P[i * 4 + 3]]++;
        if (V[i] > 0.75 && P[i * 4 + 3] === 1) {
          n++;
          for (let f = 0; f < 8; f++) for (let k = 0; k < 4; k++) m[f][k] += A[(i * 8 + f) * 4 + k];
        }
      }
      const X = await readBuffer(device, vox, nv * 8, Uint32Array);
      let ns = 0;
      const av = [0, 0, 0];
      let lit = 0;
      for (let i = 0; i < nv; i++)
        if (X[i * 2] >>> 24 === 255) {
          ns++;
          for (let k = 0; k < 3; k++) av[k] += (((X[i * 2] >> (8 * k)) & 255) / 255) ** 2;
          lit += ((X[i * 2 + 1] >> 16) & 255) / 255;
        }
      const Gd = await readBuffer(device, gnd, nc * 32);
      const ga = [0, 0, 0, 0];
      for (let i = 0; i < nc; i++) {
        ga[3] += Gd[i * 8 + 1];
        for (let k = 0; k < 3; k++) ga[k] += Gd[i * 8 + 4 + k];
      }
      R.dbg = {
        cl,
        n,
        m: m.map((r) => r.map((v) => +(v / n).toFixed(3))),
        ns,
        av: av.map((v) => +(v / ns).toFixed(3)),
        lit: +(lit / ns).toFixed(3),
        ga: ga.map((v) => +(v / nc).toFixed(3)),
      };
    }
    stats.regions.push({
      name: R.name,
      x0: +R.x0.toFixed(1),
      y0: +R.y0.toFixed(1),
      z0: +R.z0.toFixed(1),
      size: +R.size.toFixed(1),
      probe: +(vx * K.RATIO).toFixed(2),
      probeY: +(vy * K.RATIO).toFixed(2),
      dbg: R.dbg,
      bricks: R.bricks,
    });
  }
  for (const b of tmp) if (!(cfg.tune && (b === ubo || b === quo || b === cmp))) b.destroy();
  if (cfg.tune) owned.push(ubo, quo, cmp);
  stats.total = Math.round(performance.now() - t00);
  stats.mb = Math.round(
    (AW * AH * (NPY * 2 + 1) * 4 +
      cached.length * ns * 4 +
      (walls ? ((AW * AH * NPY) / 8) * 4 + BCAP * BT ** 3 * 8 : 0)) /
      1e6,
  );
  stats.bounces = cfg.bounces;
  stats.rays = cfg.rays;
  const textures = { vk_tGI0: o0.view, vk_tGI1: o1.view, vk_tGround: oS.view };
  if (oG) textures.vk_tGI3 = oG.view;
  if (walls) {
    textures.vk_tGI2 = oI.view;
    textures.vk_tAux1 = oB.view;
  }
  return Object.assign(out, {
    regs,
    AW,
    AH,
    stats,
    sunC,
    skyUp,
    textures,
    remix(M) {
      setMix(M);
      for (const k of kept) {
        u.set(k.u);
        pack(k.R, ...k.K3);
      }
    },
    dispose() {
      for (const o of owned) o.destroy();
    },
  });
}
