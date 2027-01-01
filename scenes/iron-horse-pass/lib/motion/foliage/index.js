//
import * as TL from '../../../world/timeline.js';
import {
  buildField,
  evalBank,
  evalForced,
  buffet,
  SPECIES,
  SPEC,
  KIND,
  O,
  BANK,
  B_TREE,
  B_BRANCH,
  B_SHRUB,
  B_GRASS,
  treeFreq,
  treeBin,
  sapling,
  smooth,
} from './field.js';
import { folWGSL, GUST_WGSL } from './wgsl.js';
import { meadowAt, canopyAt, trunkAt, GH, GAINS, ENABLED } from './gusts.js';
export const FOLIAGE_VERSION = 1;
export const FOL_SPECIES = SPECIES;
/*                                                         */
export const folSpecies = (s) => (typeof s === 'number' ? s : (SPECIES[s] ?? 1));

const KEY = '__foliage';
const param = (ctx, k, d) => {
  const v = ctx.param ? +ctx.param(k, d) : d;
  return Number.isFinite(v) ? v : d;
};
const slot = (ctx) => (ctx[KEY] ??= { opts: {}, inst: null });

/* 
                                                                                                    
                                                                  
                                                               
 */
export function foliagePhysics(ctx, opts = {}) {
  const S = slot(ctx);
  Object.assign(S.opts, opts || {});
  return S.opts;
}

/*                                         */
export function foliageWind(ctx) {
  const w = ctx.physics?.wind;
  if (w?.velocity) return { velocity: [...w.velocity], speed: w.speed, direction: [...w.direction] };
  const W = ctx.physics?.core?.windTable;
  if (W) return { velocity: [W[0] * W[2], 0, W[1] * W[2]], speed: W[2], direction: [W[0], W[1]] };
  const L = ctx.layout?.WIND || [0, 0, 0],
    l = Math.hypot(L[0], L[2]),
    we = TL.WEATHER || {};
  if (TL.makeWind) {
    const sp = param(ctx, 'physWind', 0),
      m = TL.makeWind(L, sp > 0 ? { speed: sp } : {});
    return { velocity: [...m.velocity], speed: m.speed, direction: [...m.direction] };
  }
  const d = l > 1e-3 ? [L[0] / l, L[2] / l] : we.fallbackDir || [1, 0],
    sp = Math.max(we.minSpeed ?? 0, l);
  return { velocity: [d[0] * sp, 0, d[1] * sp], speed: sp, direction: d };
}

const VIS = 7; //
const makeBuf = (dev, data) => {
  const b = dev.createBuffer({ label: 'foliage', size: data.byteLength, usage: 128 | 8, mappedAtCreation: true });
  new Float32Array(b.getMappedRange()).set(data);
  b.unmap();
  return b;
};

function still(ctx) {
  let buf = null;
  const inst = {
    active: false,
    version: FOLIAGE_VERSION,
    info: { source: 'none' },
    wgsl: (binding = 0, group = 1) => folWGSL(binding, group, false),
    bindings: (binding = 0) => {
      buf ??= makeBuf(ctx.device, new Float32Array(16));
      return [
        { binding, layout: { visibility: VIS, buffer: { type: 'read-only-storage' } }, resource: { buffer: buf } },
      ];
    },
    update() {},
    swayAt: () => [0, 0, 0],
    gustAt: () => 0.5,
    dispose() {
      buf?.destroy();
      buf = null;
    },
  };
  return inst;
}

/*                                                      */
export function getFoliage(ctx) {
  const S = slot(ctx);
  if (S.inst) return S.inst;
  const P = ctx.physics;
  if (ctx.baking || !P?.core) return ctx.baking ? (S.inst = still(ctx)) : (S.still ??= still(ctx));
  const t0 = performance.now();
  let F;
  try {
    if (!(P.core.windTable?.length >= 248)) return (S.inst = still(ctx));
    F = buildField(
      P,
      {
        ...S.opts,
        emphasis: param(ctx, 'folEmphasis', S.opts.emphasis ?? 1),
        wake: param(ctx, 'folWake', S.opts.wake ?? 1),
        gusts: param(ctx, 'folGusts', S.opts.gusts ?? (ENABLED ? 1 : 0)),
      },
      ctx.terrain,
    );
  } catch (e) {
    console.warn('foliage disabled: ' + e);
    return (S.inst = still(ctx));
  }
  return (S.inst = live(ctx, F, performance.now() - t0, S.opts));
}

//
const osc = (f, ph, t) => {
  const w = 2 * Math.PI * f * t;
  return 0.7 * Math.sin(w) + 0.4 * Math.sin(0.731 * w + ph * 2.399 + 1.3);
};
const mix = (a, b, u) => a + (b - a) * u;
export function cpuGust(D, x, z, t) {
  if (D[43] > 0) return meadowAt(D, x, z, t)[2];
  let p = 0.5;
  for (let i = 0; i < 6; i++) {
    const q = (O.BANK + 1 + 2 * i) * 4;
    p += D[q + 4] * Math.cos(D[q] * x + D[q + 1] * z + D[q + 3] - D[q + 2] * t);
  }
  return Math.min(1, Math.max(0, p));
}
export function cpuSway(D, x, y, z, t, kind = 'tree', height = 10) {
  const G = D[2],
    r = [0, 0, 0, 0];
  const bank = (b) => {
    evalBank(D, b, x, z, t, r);
    r[0] *= G;
    r[1] *= G;
    return r;
  };
  let sp = typeof kind === 'number' ? -1 : (SPECIES[kind] ?? -1);
  const k = sp >= 0 ? (sp === 6 ? 1 : 0) : (KIND[kind] ?? (+kind || 0));
  let dx, dz;
  const H = Math.max(height, 0.05);
  if (D[43] > 0 && k !== 3) {
    const wx = D[8],
      wz = D[9],
      K = D.subarray(GH * 4, GH * 4 + 8),
      b = D[43] * 4,
      W = (a, c) => [wx * a - wz * c, wz * a + wx * c];
    if (k === 2) {
      const m = meadowAt(D, x, z, t),
        fo = evalForced(D, x, y, z, t, 0.6, 0),
        w = W(m[0] * K[0] * G, m[1] * K[0] * G);
      dx = w[0] + fo[0];
      dz = w[1] + fo[1];
      const l = Math.hypot(dx, dz),
        q = H / Math.sqrt(Math.sqrt(1 + l ** 4 / 0.5));
      dx *= q;
      dz *= q;
      const a = Math.asin(Math.min(Math.hypot(dx, dz) / H, 0.95)),
        c = 1 - (a * a) / 24;
      return [dx * c, H * (Math.cos(a) * c - 1), dz * c];
    }
    const h = Math.max(height, 0.2),
      fo = evalForced(D, x, y, z, t, Math.min(h, 6), 1);
    if (k === 1) {
      const m = meadowAt(D, x, z, t),
        w = W(m[3] * K[0] * G, 0.3 * m[1] * K[0] * G);
      dx = (w[0] + fo[0]) * h;
      dz = (w[1] + fo[1]) * h;
    } else {
      const A = SPEC[Math.min(6, sp >= 0 ? sp : 1)],
        young = 1 - smooth(2, 12, h),
        amp = D[b + 2] * K[2] * G * A[0] * sapling(h),
        fk = mix(0.01, 0.06, young) * A[0];
      const w = W(
        (trunkAt(canopyAt(D, x, z, t - 0.4), treeFreq(h) * A[1]) + 0.35) * amp,
        0.45 * canopyAt(D, x, z, t - 0.4, true)[0] * amp,
      );
      dx = (w[0] + fo[0] * fk) * h;
      dz = (w[1] + fo[1] * fk) * h;
    }
    return [dx, ((-0.5 * (dx * dx + dz * dz)) / h) * 1.58133, dz];
  }
  if (k === 2) {
    bank(B_GRASS);
    const o = (O.BANK + B_GRASS * BANK) * 4,
      bx = D[o] * G,
      bz = D[o + 1] * G,
      wx = D[8],
      wz = D[9],
      ek = D[36],
      live = D[11] * G * ek;
    const fo = evalForced(D, x, y, z, t, 0.6, 0);
    const ph = 2 * Math.sin(x * 1.3 + z * 1.7) + 1.5 * Math.sin(-x * 1.9 + z * 0.9),
      vary = 1 + 0.2 * Math.sin(x * 2.3 - z * 1.9),
      vm = mix(1, vary, Math.min(ek, 1));
    const e = smooth(0.25, 0.85, cpuGust(D, x, z, t)),
      f = 1.6,
      al = x * wx + z * wz,
      cr = -x * wz + z * wx;
    const wp = 6.2831853 * f * (t - al / Math.max(D[39], 0.5)) + 1.2 * Math.sin(cr * 0.45 + al * 0.13) + 0.5 * ph,
      ring = 0.03 * live * (0.25 + 1.3 * e) * vary;
    const A =
        0.05 * e * live * vary +
        Math.sin(wp) * (0.6 + 0.4 * Math.sin(wp * 0.37 + cr * 0.2)) * ring +
        0.4 * osc(f, ph, t) * ring,
      C = 0.6 * osc(f * 1.13, ph + 2, t) * ring;
    const bu = buffet(x, z, fo[0], fo[1], ph, 0, t, ek, [0, 0]);
    dx = bx + (r[0] - bx) * vm + wx * A - wz * C + bu[0] + fo[0] * vm;
    dz = bz + (r[1] - bz) * vm + wz * A + wx * C + bu[1] + fo[1] * vm;
    const l = Math.hypot(dx, dz),
      q = H / Math.sqrt(Math.sqrt(1 + l ** 4 / 0.5));
    dx *= q;
    dz *= q;
    const m = Math.asin(Math.min(Math.hypot(dx, dz) / H, 0.95)),
      c = 1 - (m * m) / 24;
    return [dx * c, H * (Math.cos(m) * c - 1), dz * c];
  }
  if (k === 3) {
    bank(B_BRANCH);
    dx = r[0] * H;
    dz = r[1] * H;
    return [dx, ((-0.5 * (dx * dx + dz * dz)) / H) * 0.5, dz];
  }
  const h = Math.max(height, 0.2),
    fo = evalForced(D, x, y, z, t, Math.min(h, 6), 1);
  if (k === 1) {
    bank(B_SHRUB);
    const bu = buffet(x, z, fo[0], fo[1], 3, 1, t, D[36], [0, 0]);
    dx = (r[0] + fo[0] + bu[0]) * h;
    dz = (r[1] + fo[1] + bu[1]) * h;
  } else {
    const A = SPEC[Math.min(6, sp >= 0 ? sp : 1)],
      young = 1 - smooth(2, 12, h);
    bank(B_TREE + treeBin(treeFreq(h) * A[1]));
    const s = A[0] * sapling(h),
      fk = mix(0.01, 0.06, young) * A[0];
    dx = (r[0] * s + fo[0] * fk) * h;
    dz = (r[1] * s + fo[1] * fk) * h;
  }
  return [dx, ((-0.5 * (dx * dx + dz * dz)) / h) * 1.58133, dz];
}

function live(ctx, F, loadMs, opts) {
  const dev = ctx.device,
    D = F.data,
    g0 = opts.gain ?? 1;
  D[2] = param(ctx, 'folGain', g0);
  D[0] = 0;
  D[1] = -1 / 60;
  let buf = null,
    lastT = NaN,
    lastP = NaN,
    lastG = NaN;
  if (dev) buf = makeBuf(dev, D);
  return {
    active: true,
    version: FOLIAGE_VERSION,
    field: F,
    info: { ...F.info, loadMs, source: F.info.verge ? 'verge' : F.info.wake ? 'model' : 'wind' },
    wgsl: (binding = 0, group = 1) => folWGSL(binding, group, true, D[43] > 0),
    //
    gustWGSL:
      D[43] > 0
        ? (binding = 0, group = 1) =>
            `@group(${group}) @binding(${binding}) var<storage, read> folBuf: array<vec4f>;\n${GUST_WGSL}`
        : null,
    setGains(o) {
      Object.keys(GAINS).forEach((k, i) => {
        if (o[k] !== undefined) {
          if (k === 'wake') D[31] *= o[k] / D[GH * 4 + i];
          D[GH * 4 + i] = o[k];
        }
      });
      if (buf) {
        dev.queue.writeBuffer(buf, GH * 16, D, GH * 4, 8);
        dev.queue.writeBuffer(buf, 28 * 4, D, 28, 4);
      }
    },
    bindings: (binding = 0) => [
      { binding, layout: { visibility: VIS, buffer: { type: 'read-only-storage' } }, resource: { buffer: buf } },
    ],
    update(t, fr) {
      const p = fr?.prevT ?? t - (fr?.dt ?? 1 / 60),
        g = param(ctx, 'folGain', g0);
      if (t === lastT && p === lastP && g === lastG) return;
      lastT = t;
      lastP = p;
      F.setTime(t, p, g);
      if (g !== lastG) {
        lastG = g;
        if (buf) dev.queue.writeBuffer(buf, 0, D, 0, 4);
      }
    },
    swayAt: (x, y, z, t, kind = 'tree', height = 10) => cpuSway(D, x, y, z, t, kind, height),
    gustAt: (x, z, t) => cpuGust(D, x, z, t),
    dispose() {
      buf?.destroy();
      buf = null;
    },
  };
}
