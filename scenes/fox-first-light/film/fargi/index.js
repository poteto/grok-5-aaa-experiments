import { uniformBuffer, generateMips } from '../../engine/gpu.js';
import { FAR } from '../core/grids.js';
import { toHalf } from '../light/gpu.js';
import { N, ALB, VALE, lane, buildProxy, rangeDirect } from './proxy.js';
import { trace, prepare, CN } from './trace.js';
import { canRead, readDirect } from './direct.js';
import { ROWS, CR, landLate, rangeCode, crownLate, snowLate, miss } from './shade.js';
import { SH_N, MARK, HEAD } from './shared.js';
import { commonLate } from './hook.js';

export const LOOK = {
  fKey: 0.3,
  gKey: 0.25,
  fSun: 1.0,
  fSky: 2.6,
  fB: 0.5,
  fCon: 1.0,
  fAir: 1.0,
  fAirFar: 1.15,
  fKeep: 0.2,
  fMass: 0.8,
  fSat: 0.85,
  fLevel: 0.86,
  hold: 1.3,
  bSat: 0.5,
  gSky: 1.2,
  gB: 0.45,
  gLevel: 0.9,
  gCarry: 1.0,
  gKeep: 0.2,
  gSun: 0.85,
  gSat: 1.0,
  gKeyL: 0.6,
  gAmb: 0.7,
  gOut: 1.0,
  pKeep: 0.2,
  pSky: 1.4,
  pB: 0.2,
  rB: 0.2,
  pLevel: 0.92,
  pHold: 1.0,
  pSun: 0.95,
  pShade: 0.88,
  pCool: 0.32,
  pFine: 0.6,
  pDim: 0.3,
  rFine: 1.0,
  sSky: 2.6,
  sB: 0.4,
  show: 1.0,
  hKeep: 0.5,
  hShade: 0.7,
  hSun: 1.05,
  hHold: 1.0,
  sky: 0.6,
  bounce: 2.0,
  skyGain: 1.35,
  skySat: 1.8,
  sunGain: 2.2,
  sunSat: 1.5,
  crown: 2.0,
  bark: 1.6,
  stone: 1.2,
  wood: 1.5,
  snow: 0.75,
  relief: 2.0,
  rock: 1.2,
  occ: 1.3,
  form: 1,
  near: 0.5,
  peak: 1,
  turn: 0,
  vSky: 0.5,
  vBounce: 2.0,
  vSat: 1.6,
  rSky: 0.6,
  dir: 1.2,
  vale: 1,
  dSat: 1.25,
  vWood: 1.0,
  cSun: 1.6,
  cSnow: 0.75,
  cSky: 1.15,
  cB: 1.6,
  cLow: 1.2,
  cAir: 0.65,
  side: 1.0,
  haze: 1,
};

export const TRACE = {
  slices: 12,
  steps: 28,
  growth: 0.24,
  bounces: 3,
  tail: 1,
  lift: 0.4,
  ext: 0.04,
  sky: [0.1, 0.3, 0.3, 0.3],
  key: 0.32,
  incid: 1.06,
  crownSun: 0.15,
  vext: 0.08,
  csky: 0.6,
  vaz: 0,
  vel: 12,
  vreach: 2000,
  vsoft: 0.04,
  vcap: 0.9,
  vgain: 2.2,
  vgate: 0.12,
  vcan: 0.04,
  vcrown: 0.3,
  canopy: 0.25,
  wood: 0.45,
};

export const AIR = { wideHaze: 1.4, wideGlow: 1.2 };

const MEAN = [0.34, 0.03];

const BIND = 14,
  RBIND = 8,
  SNOW = [0.978, 1.0, 1.033];
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const sat3 = (c, s) => {
  const l = lum(c);
  return c.map((v) => Math.max(0, l + (v - l) * s));
};
const hue = (c) => {
  const l = Math.max(lum(c), 1e-6);
  return c.map((v) => v / l);
};
const W2 = (v) => Math.min(2, Math.max(0.5, +v || 0));
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== undefined ? +v : d);

let S = null;
const off = (ctx) => ctx.options?.fargi === false || ctx.options?.fargi === 0;

export function early(ctx) {
  try {
    const s = state(ctx);
    if (!s) return;
    const dev = s.dev,
      lays = new WeakSet();
    const mkL = dev.createBindGroupLayout,
      mkG = dev.createBindGroup;
    const isLand = (E) =>
      Array.isArray(E) &&
      (E.length === 6 || E.length === 9) &&
      E[0].binding === 0 &&
      E[0].visibility === 3 &&
      E[0].buffer &&
      !E[0].buffer.type &&
      [1, 2, 3, 4].every(
        (i) => E[i].binding === i && E[i].visibility === 2 && E[i].texture && !Object.keys(E[i].texture).length,
      ) &&
      E[5].visibility === 2 &&
      E[5].texture?.viewDimension === '2d-array';
    dev.createBindGroupLayout = function (d) {
      if (!isLand(d?.entries)) return mkL.call(this, d);
      const l = mkL.call(this, {
        ...d,
        entries: [...d.entries.filter((e) => e.binding !== BIND && e.binding !== BIND + 1), ...s.lay(BIND)],
      });
      lays.add(l);
      return l;
    };
    dev.createBindGroup = function (d) {
      if (d && lays.has(d.layout) && Array.isArray(d.entries) && !d.entries.some((e) => e.binding === BIND)) {
        d = { ...d, entries: [...d.entries, ...s.bg(BIND)] };
        s.bound = true;
      }
      return mkG.call(this, d);
    };
  } catch (e) {
    console.warn('[fargi] off: ' + (e?.stack || e));
  }
}

const crownBox = () => lane(FAR.mid, VALE.S, VALE.ahead, CN);

function state(ctx) {
  if (S && S.dev === ctx.renderer.device) return S;
  const r = ctx.renderer,
    dev = r.device,
    O = ctx.options?.fargi;
  if (off(ctx) || !r.keyLate) return null;
  const T = (ctx.world.tunables ||= {});
  const gi = (T.gi ||= { on: 1, quality: 0, view: 0, sky: 1, bounce: 1 });
  if (ctx.options?.gi === false) gi.on = 0;
  else if (ctx.options?.gi && typeof ctx.options.gi === 'object') Object.assign(gi, ctx.options.gi);
  const P = (T.fargi = { ...LOOK, ...(typeof O === 'object' ? O : {}) });
  const tex = dev.createTexture({
    size: [N, N, 8],
    format: 'rgba16float',
    mipLevelCount: 6,
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.STORAGE_BINDING |
      GPUTextureUsage.RENDER_ATTACHMENT |
      GPUTextureUsage.COPY_SRC,
    label: 'fargi',
  });
  const ub = uniformBuffer(dev, ROWS * 16, 'fargiU');
  const view = tex.createView({ dimension: '2d-array' });
  S = {
    ctx,
    r,
    dev,
    gi,
    P,
    tex,
    ub,
    U: new Float32Array(ROWS * 4),
    ready: false,
    C: crownBox(),
    last: '',
    turn: 0,
    meshes: [],
    lay: (b) => [
      { binding: b, visibility: 3, buffer: {} },
      { binding: b + 1, visibility: 2, texture: { viewDimension: '2d-array' } },
    ],
    bg: (b) => [
      { binding: b, resource: { buffer: ub } },
      { binding: b + 1, resource: view },
    ],
    stats: (ctx.world.fargi = { ms: 0, miss, hits: [], fill: [], rebake: (o) => bake(o) }),
  };
  prepare(dev);
  const late = r.keyLate;
  r.keyLate = (c, label) => {
    const o0 = late(c, label),
      o = commonLate(o0, label);
    if (o !== o0 && !S.stats.fill.includes(label)) S.stats.fill.push(label);
    let q = o;
    if (label === 'land') {
      if (S.bound) q = landLate(o, BIND);
    } else if (label === 'snowSurface') q = snowLate(o);
    else if (label === 'treesImp' || label === 'treesStrand' || label === 'treesSolid') q = crownLate(o, S.C);
    if (q !== o) S.stats.hits.push(label);
    return q;
  };
  return S;
}

export const rockLate = (c) => {
  if (!S?.bound) return c;
  const q = landLate(c, BIND);
  if (q !== c) S.stats.hits.push('rock');
  return q;
};
export function rockMesh(buf) {
  if (S) S.meshes.push(new Float32Array(buf));
}

export function crownRoom(tw, ctx, trees, lib) {
  if (!S) return tw;
  const o = new Float32Array(tw.length + (CN * CN * 2 + CR) * 4);
  o.set(tw);
  S.planted = { trees, lib };
  S.off = tw.byteLength;
  return o;
}
export function crownBuf(buf) {
  if (S && S.planted) S.tbuf = buf;
  return buf;
}

export function range(ctx, T, A, Bm, P, code, head) {
  const none = { lay: [], bg: [], code };
  if (!S) return none;
  try {
    S.range = { T, A, Bm, P, direct: rangeDirect(T, A, Bm, P) };
    const c = rangeCode(code, head, RBIND);
    if (c === code) return none;
    S.stats.hits.push('range');
    return { lay: S.lay(RBIND), bg: S.bg(RBIND), code: c };
  } catch (e) {
    console.warn('[fargi] range off: ' + (e?.stack || e));
    return none;
  }
}

export async function finish(ctx) {
  if (!S) return;
  const lm = S.r.modules?.find((m) => m.name === 'land');
  if (lm?.update) {
    const u = lm.update;
    lm.update = function (f) {
      S.time = f?.time ?? 0;
      S.free = freeCam(f);
      write();
      return u.call(this, f);
    };
  }
  const go = async () => {
    try {
      await bake({});
    } catch (e) {
      console.warn('[fargi] bake failed: ' + (e?.stack || e));
      S.stats.error = String(e);
    }
  };
  const post = S.r.stages?.post;
  if (!post || typeof post.prepare !== 'function') return go();
  const was = post.prepare;
  let first = true;
  post.prepare = async function (...a) {
    const v = await was.apply(this, a);
    if (first) {
      first = false;
      await go();
    }
    return v;
  };
}

function clear() {
  const L = S.ctx.world.light,
    k = num(S.P.haze, 1);
  if (!L?.params || k <= 0 || S.cleared || num(S.gi.on, 1) <= 0) return;
  S.cleared = true;
  for (const n in AIR) if (Number.isFinite(L.params[n])) L.params[n] += (AIR[n] - L.params[n]) * k;
}
const aim = (sun, az, el) => {
  const a = Math.atan2(sun[2], sun[0]) + (az * Math.PI) / 180,
    e = (el * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
};
const rot = (d, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
};

async function bake(o = {}) {
  const t0 = performance.now(),
    { ctx, r, dev } = S,
    G = ctx.film.ground,
    light = ctx.world.light,
    st = light?.state || {};
  clear();
  const floor = G.vale && !S.px ? (await import('../rvalley/land-gen.js').catch(() => null))?.VALE : null;
  const px = (S.px ||= buildProxy(G, S.range, S.planted, FAR.mid, S.meshes, floor?.on ? floor : null));
  S.meshes = [];
  const t1 = performance.now();
  const turn = (num(o.turn, num(S.P.turn, 0)) * Math.PI) / 180;
  const sun = Array.from(r.sun.dir).slice(0, 3),
    key = light?.alpKey || sun;
  const F = S.range?.T.F,
    RP = S.range?.P;
  let rkey = key;
  if (F) {
    rkey = [F.rx - F.fx * RP.swing, 0.25 + RP.lift, F.rz - F.fz * RP.swing];
    const l = Math.hypot(...rkey);
    rkey = rkey.map((v) => v / l);
  }
  const LP = st.E || light?.params || {},
    cfg = { ...TRACE, ...(o.trace || {}) },
    alp = st.alp;
  cfg.vfloor ??= num(S.P.gKey, 1);
  cfg.vwood ??= num(S.P.fKey, 1);
  cfg.vkey = rot(aim(sun, cfg.vaz, cfg.vel), turn);
  S.cfg = cfg;
  const own = canRead(r) && !!light;
  if (own) {
    const c = r.cur;
    r.setupFrame(c?.cam || { position: [0, 2, 10], target: [0, 2, 0], fovY: 0.7 }, c?.time ?? 1.4, 1 / 60, 0);
  }
  const A = atlas(st),
    t2 = performance.now();
  const { sh, done } = await trace(dev, px, S.tex, {
    ...cfg,
    atlas: A,
    N,
    sun: rot(sun, turn),
    key: rot(key, turn),
    rkey: rot(rkey, turn),
    host: own ? 1 : 0,
    turned: !!turn,
    direct: own ? (g, l) => readDirect(r, px, N, g, l, cfg.wood) : null,
    keyGain: alp ? 1 / (Math.min(0.65, Math.max(0.2, alp.mid)) + 0.04) : 2.5,
    alpUnit: cfg.key,
    roll: LP.roll ?? 1.8,
    woodAlb: cfg.canopy ?? ALB.canopy,
    crown: S.C,
    probe: o.probe
      ? (g, c) => {
          S.pr = [g, c];
        }
      : null,
    dst: S.tbuf ? { buf: S.tbuf, off: S.off + CR * 16 } : null,
  });
  generateMips(dev, S.tex);
  done.then(() => {
    S.stats.settledMs = Math.round(performance.now() - t2);
  });
  px.L.forEach((l, i) => S.U.set([l.ox, l.oz, l.ax, l.az, l.bx, l.bz, 1 / l.S, 1 / l.c], 16 + i * 8));
  S.shared = A?.head || null;
  if (o.probe) {
    o.probe(S.pr[0], px, S.pr[1], sh);
    S.pr = null;
  }
  Object.assign(S.stats, {
    proxyMs: Math.round(t1 - t0),
    traceMs: Math.round(performance.now() - t1),
    ms: Math.round(performance.now() - t0),
    stands: px.stands,
    own,
    shared: !!S.shared,
    gpuMB: +((N * N * 8 * 8 * 1.33) / 1048576 + 8).toFixed(1),
  });
  S.ready = true;
  S.turn = num(S.P.turn, 0);
  S.last = '';
  write();
  return S.stats;
}

function atlas(st) {
  const D = st.land?.data,
    R = st.rl,
    n = SH_N,
    M = n * n;
  if (!D || D.length < M * 8 * 4 || !R?.rows || !R.ok || !S.r.keyMap) return null;
  const kept = new Float32Array(M * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const o = ((3 * n + j) * 2 * n + i) * 4,
        k = (j * n + i) * 4;
      kept[k] = D[o + 2];
      kept[k + 1] = D[o + 3];
      kept[k + 2] = D[o + n * 4 + 2];
      kept[k + 3] = D[o + n * 4 + 3];
    }
  const head = new Float32Array(HEAD * 4);
  for (let i = 0; i < HEAD; i++) {
    head[i * 4 + 2] = kept[i * 4];
    head[i * 4 + 3] = kept[i * 4 + 1];
  }
  return { tex: S.r.keyMap, kept, head };
}

function freeCam(f) {
  const st = S.ctx.world.light?.state,
    c = f?.cam;
  if (!c || c.shotId !== undefined || f.skipPost || st?.metering || !st?.lensOf) return false;
  return !st.lensOf(c, f.time ?? 0).authored;
}

function write() {
  if (!S) return;
  const { gi, P, U, dev } = S,
    st = S.ctx.world.light?.state;
  if (!st?.skyUp) return;
  if (S.ready && num(P.turn, 0) !== S.turn && !S.busy) {
    S.busy = true;
    bake({}).finally(() => {
      S.busy = false;
    });
  }
  const rig = st.gi?.bold;
  const shot = st.rl?.shots?.find((q) => S.time >= q.t0 && S.time < q.t1),
    trim = shot && (!shot.close || shot.hunt) ? (st.gi?.K?.trim?.[shot.kind] || 0) - 0.17 : 0;
  const hold = 2 ** (-trim * num(P.hold, 0)),
    pHold = 2 ** (-trim * num(P.pHold, 0));
  const sig = [
    gi.on,
    gi.view,
    gi.direct,
    gi.sky,
    gi.bounce,
    S.ready,
    !!rig,
    hold,
    !!S.free,
    ...Object.values(P),
    st.skyUp[1],
    st.sunE?.[1],
  ].join();
  if (sig === S.last) return;
  S.last = sig;
  const on = S.ready && num(gi.on, 1) > 0 ? 1 : 0,
    view = on ? num(gi.view, 0) : 0;
  const lit = gi.direct ? 0 : 1;
  const ws = W2(P.sky * num(gi.sky, 1)) * (view === 3 ? 0 : lit),
    wb = W2(P.bounce * num(gi.bounce, 1)) * (view === 2 ? 0 : lit);
  const E = st.sunE || S.r.sun.color,
    g0 = num(rig?.sunGain, 1),
    s0 = num(rig?.sunSat, 1);
  const gain = ((P.sunGain / g0) * ((st.E || st.P)?.sunGain ?? 1)) / Math.PI;
  const sky = hue(sat3(st.skyUp, P.skySat)).map((v) => v * lum(st.skyUp) * P.skyGain * ws);
  const sun = hue(sat3(E, P.sunSat / s0)).map((v, i) => v * SNOW[i] * lum(E) * gain * wb);
  if (S.shared) {
    const h = [on ? MARK : 0, view, ...sky, P.bark, ...sun, FAR.mid, P.form, P.near, P.peak, 0, 0, 0];
    const T = S.shared;
    for (let i = 0; i < HEAD; i++) {
      T[i * 4] = h[i * 2];
      T[i * 4 + 1] = h[i * 2 + 1];
    }
    dev.queue.writeTexture({ texture: S.r.keyMap, origin: [0, 3 * SH_N, 0] }, toHalf(T), { bytesPerRow: HEAD * 8 }, [
      HEAD,
      1,
    ]);
  }
  const vb = W2(P.vBounce * num(gi.bounce, 1)) * (view === 2 ? 0 : lit);
  const vsun = hue(sat3(E, P.vSat / s0)).map((v, i) => v * SNOW[i] * lum(E) * gain * vb);
  const C = S.cfg || { ...TRACE, vcap: 0, vkey: [0, 1, 0] };
  const dc = hue(sat3(E, P.dSat / s0)).map((v) => v * lum(E) * gain * (view > 0 ? 0 : 1));
  const ws0 = W2(P.sky * num(gi.sky, 1)),
    rel = (w) => W2(w * num(gi.sky, 1)) / ws0;
  U.set([on, view, rel(P.vSky), P.relief, ...sky, P.cSnow, ...sun, P.crown, P.stone, P.wood, P.snow, P.dir]);
  U.set(
    [
      W2(P.cSun),
      Math.min(2, Math.max(1, P.occ)),
      P.rock,
      P.side,
      ...vsun,
      P.vale,
      ...C.vkey,
      C.vcap,
      C.vgain,
      C.vgate,
      rel(P.rSky),
      P.cAir,
      ...dc,
      P.vWood,
      W2(P.cLow),
      W2(P.cSky),
      W2(P.cB),
      P.rB,
    ],
    48,
  );
  const h1 = hue(E),
    h0 = hue(sat3(E, P.fSat / s0)),
    undo = h0.map((v, i) => v / Math.max(h1[i], 1e-3) / g0);
  U.set(
    [
      ...undo,
      C.vwood ?? P.fKey,
      P.fSky,
      P.fB,
      lit ? P.fKeep : 0,
      P.fCon,
      MEAN[0],
      MEAN[1],
      P.fSun,
      P.fAir,
      lit ? P.pKeep : 0,
      P.pB,
      C.vfloor ?? P.gKey,
      P.gLevel,
      P.gSky,
      P.gB,
      P.gCarry,
      P.fMass,
      P.pSky,
      0,
      lit ? P.gKeep : 0,
      P.fLevel * hold,
    ],
    72,
  );
  const g0h = hue(sat3(E, P.gSat / s0)),
    pl = P.pLevel * pHold,
    vb0 = hue(sat3(E, P.vSat / s0)),
    vb1 = hue(sat3(vb0, P.bSat));
  const hh = 2 ** (-trim * num(P.hHold, 0)),
    cool = hue([1 - P.pCool, 1, 1 + P.pCool]);
  U.set(
    [
      ...g0h.map((v, i) => v / Math.max(h1[i], 1e-3) / g0),
      P.gKeyL,
      ...[1, 1, 1].map((v) => v * pl * P.pSun),
      P.show,
      ...cool.map((v) => v * pl * P.pShade),
      P.gSun,
      ...vb1.map((v, i) => Math.min(S.free ? 1e4 : 1.5, v / Math.max(vb0[i], 1e-3))),
      P.gOut,
      P.pFine,
      P.pDim,
      P.rFine,
      P.fAirFar,
      P.sSky,
      P.sB,
      P.gAmb,
      0,
      lit ? P.hKeep : 0,
      P.hShade * hh,
      P.hSun * hh,
      0,
    ],
    96,
  );
  dev.queue.writeBuffer(S.ub, 0, U);
  if (S.tbuf) {
    dev.queue.writeBuffer(S.tbuf, S.off, U, 0, 16);
    dev.queue.writeBuffer(S.tbuf, S.off + 64, U, 48, (CR - 4) * 4);
  }
}
