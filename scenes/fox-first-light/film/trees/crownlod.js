import { counts } from '../hero/dense/crown-count.js';
import { twigCrown } from './build.js';
import { clamp, sstep } from './util.js';
import { viewOf } from '../lod/build.js';

export const KNOBS = {
  tw: 1,
  twCover: 0.8,
  twGold: 1.35,
  twPick: 1.1,
  twShade: 1.0,
  twSoft: 1.6,
  twReach: 1.0,
  twBudget: 50000,
  twWiden: 0.9,
  twFine: 0.9,
  twFork: 1.0,
  twLow: 0.1,
  twFar: 1.0,
  twGroup: 1.0,
  twUnder: 0,
  twCore: 0.4,
  twBlur: 0,
  twBlurMax: 6.5,
  twOpen: 1.0,
  twFarCover: 0.95,
  twLimb: 1.2,
  twDrop: 0.05,
  twMax: 1.6,
  twTop: 1.35,
};
const FULL = 0.022,
  REACH = 0.045,
  MINK = 0.35;

const APPROACH = [
  [-6.97, 6.6, 44.57, -0.7, 1.6, -15.1],
  [-2.58, 3.82, 11.8, -0.7, 1.6, -15.1],
  [-1.06, 2.43, -2.98, -0.63, 1.45, -15.1],
  [-0.49, 1.56, -9.64, -0.49, 1.15, -15.09],
  [-0.29, 1.05, -12.63, -0.38, 0.89, -15.08],
  [-0.28, 0.9, -13.98, -0.36, 0.85, -15.08],
  [-0.28, 0.9, -13.98, -0.36, 0.85, -15.08],
];

function buildAll(ids, sunEl) {
  const local = () => ids.map((i) => ({ i, c: twigCrown(i, sunEl) }));
  if (!ids.length) return Promise.resolve([]);
  if (typeof Worker === 'undefined') return Promise.resolve(local());
  const nw = Math.max(1, Math.min(6, ids.length, (navigator.hardwareConcurrency || 4) - 1)),
    ws = [];
  try {
    for (let i = 0; i < nw; i++) ws.push(new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));
  } catch {
    ws.forEach((w) => w.terminate());
    return Promise.resolve(local());
  }
  return Promise.all(
    ws.map(
      (w, k) =>
        new Promise((res, rej) => {
          w.onmessage = (e) => (e.data.err ? rej(new Error(e.data.err)) : res(e.data.r));
          w.onerror = (e) => rej(new Error(e.message || 'worker'));
          w.postMessage({ job: 'crowns', ids: ids.filter((_, j) => j % nw === k), sunEl });
        }),
    ),
  )
    .then((rs) => rs.flat())
    .catch((e) => {
      console.warn('trees: crown workers failed', e);
      return local();
    })
    .finally(() => ws.forEach((w) => w.terminate()));
}

function shown(v, x, y0, y1, z, cr) {
  let n = 0,
    k = 0;
  for (let j = 0; j < 5; j++)
    for (let s = -1; s <= 1; s++) {
      const y = y0 + ((y1 - y0) * (j + 0.5)) / 5,
        a = x + v.right[0] * cr * s * 0.7 - v.eye[0],
        b = y - v.eye[1],
        c = z + v.right[2] * cr * s * 0.7 - v.eye[2];
      const f = a * v.fwd[0] + b * v.fwd[1] + c * v.fwd[2];
      n++;
      if (
        f > 0.5 &&
        Math.abs(a * v.right[0] + b * v.right[1] + c * v.right[2]) < f * v.tx + 1 &&
        Math.abs(a * v.up[0] + b * v.up[1] + c * v.up[2]) < f * v.ty + 1
      )
        k++;
    }
  return k / n;
}

export function prepare(LX, { lib, trees, N0, sunEl, TX, TY, TZ, TC, TH, libN }) {
  const t0 = performance.now(),
    views = [...LX.views(3), ...APPROACH.map((a) => viewOf(a.slice(0, 3), a.slice(3), 30, 16 / 9, 'approach'))],
    merit = new Map();
  for (let i = 0; i < N0; i++) {
    const t = trees[i],
      A = lib[t.a];
    if (!t.cw || !A.crown || t.a >= libN || A.r < 0.035) continue;
    for (const v of views) {
      const d = Math.hypot(TX[i] - v.eye[0], TY[i] - v.eye[1], TZ[i] - v.eye[2]),
        m = (d * v.ty) / 540;
      if (m > REACH * 1.3) continue;
      const s = shown(v, TX[i], t.y + A.clo * t.s, t.y + TH[i], TZ[i], TC[i]);
      if (s <= 0) continue;
      merit.set(t.a, Math.max(merit.get(t.a) || 0, (0.3 + s) / m));
    }
  }
  const ids = [...merit]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 18)
    .map((q) => q[0]);
  return buildAll(ids, sunEl).then((list) => ({ list: list.filter((q) => q.c), ms: performance.now() - t0 }));
}

export function merge(S, built, lib, SW) {
  let n = S.length / SW,
    add = 0;
  for (const q of built.list) add += q.c.n;
  const out = new Float32Array(S.length + add * SW),
    U = new Uint32Array(out.buffer);
  U.set(new Uint32Array(S.buffer, S.byteOffset, S.length));
  const key = (x, y, z) => Math.round(x * 200) + ',' + Math.round(y * 200) + ',' + Math.round(z * 200);
  for (const { i, c } of built.list) {
    const A = lib[i],
      at = new Map(),
      f0 = A.s0 + A.fine[0];
    for (let k = f0; k < f0 + A.fine[1]; k++)
      if (U[k * SW + 9] & 255) at.set(key(out[k * SW], out[k * SW + 1], out[k * SW + 2]), k);
    const map = [];
    for (let k = 0; k < c.from.length; k += 3) map.push(at.get(key(c.from[k], c.from[k + 1], c.from[k + 2])) ?? 0);
    const C = new Uint32Array(c.strands.buffer, c.strands.byteOffset, c.strands.length);
    for (let o = 0; o < C.length; o += SW) {
      const id = map[(C[o] & 1023) | ((C[o + 1] & 1023) << 10) | ((C[o + 2] & 1023) << 20)] || 0;
      for (let q = 0; q < 3; q++) C[o + q] = ((C[o + q] & ~1023) | ((id >> (q * 10)) & 1023)) >>> 0;
    }
    U.set(C, n * SW);
    lib[i].tw = { s0: n, n: c.n, table: c.table, source: c.source, base: lib[i].fine[1], stats: c.stats };
    n += c.n;
    c.strands = null;
  }
  return out;
}

export function crownLod(LX, W, o = {}) {
  const { lib = [], trees = [], P = KNOBS, built = { list: [], ms: 0 }, TX, TY, TZ, TC, TH, TA, N0 = 0 } = o;
  const owners = [];
  for (let i = 0; i < N0; i++) if (lib[TA[i]]?.tw && trees[i].cw) owners.push(i);
  const F = { source: 0, base: 0, drawn: 0, draws: 0, clusters: 0, ms: 0, buildMs: built.ms, mb: 0 };
  for (const { i } of built.list) {
    const t = lib[i].tw;
    F.source += t.source * 2;
    F.base += t.base * 2;
    F.mb += (t.n * 72) / 1e6;
  }
  LX.part('crown', {});
  const shots = new Map((built.list.length ? LX.shots(5) : []).map((s) => [s.id, s]));
  const on = () => LX.on('crown') && P.tw > 0 && (P.fine ?? 1) > 0;
  const err = () => (LX.params.err > 0 ? LX.params.err : 0);
  const sig = () => (on() ? [err(), P.twReach, P.twBudget, P.quality, P.twUnder, P.twBlur, P.twBlurMax].join() : '');
  const under = (coc = 0) => {
    const u = clamp(Math.max(+P.twUnder || 0, (+P.twBlur || 0) * sstep(3, 5.5, coc)), 0, 0.9);
    return u < 0.03 ? 0 : u;
  };
  const cocOf = (l) => (l ? Math.abs(l.cocInf) : 0);
  const heldOf = (k0) => {
    const k = clamp(k0 || 1, 0.05, 1),
      inv = 1 / k,
      g = Math.min(Math.pow(inv, 0.2), 1.35);
    return k * g * g * Math.min(Math.pow(inv / (g * g), 0.7), 2);
  };
  const keepAt = (m) => {
    const e = err();
    if (!e) return 1;
    return clamp(Math.pow((FULL * P.twReach) / (m * Math.sqrt(e)), 1.15), 0, 1);
  };
  const reach = () => (REACH * P.twReach) / Math.sqrt(err() || 0.5);
  const count = (t, k) => {
    if (k >= 0.999) return t.n;
    const e = Math.min(1, k + (0.2 * k + 0.01) * 0.5 + 1 / 256);
    return Math.min(t.n, Math.max(16, t.table[Math.min(64, Math.ceil(e * 64))]));
  };
  const budget = () => Math.max(0, P.twBudget * clamp(+P.quality || 1, 0.2, 3));
  function schedule(plan) {
    const s = sig();
    if (plan.twSig === s) return;
    plan.twSig = s;
    plan.tw = null;
    if (!on()) return;
    const sh = shots.get(plan.shot.id),
      C = [];
    for (const e of plan.geo) {
      const A = lib[e.a],
        t = A.tw;
      if (!t || !e.main) continue;
      const tr = trees[e.i];
      let vis = 0,
        m = 1e9;
      for (const v of sh?.views || []) {
        const q = shown(v, TX[e.i], tr.y + A.clo * tr.s, tr.y + TH[e.i], TZ[e.i], TC[e.i]);
        if (q > 0) {
          vis = Math.max(vis, q);
          m = Math.min(m, (e.d * v.ty) / 540);
        }
      }
      if (!sh) {
        vis = 1;
        m = e.d / plan.R.ppm;
      }
      if (vis <= 0) continue;
      const coc = cocOf(plan.lens);
      if (coc > P.twBlurMax) continue;
      const soft = 1 + 0.5 * Math.max(0, e.m / Math.max(m, 1e-5) - 1);
      const mm = m * soft * (1.25 - 0.25 * clamp(e.w, 0, 1));
      if (mm > reach()) continue;
      const size = Math.min(1, (TC[e.i] * 2 * (TH[e.i] - A.clo * tr.s)) / (m * m) / 2e6) * vis;
      if (size < 0.01) continue;
      C.push({
        e,
        t,
        m: mm,
        coc,
        k: Math.max(MINK, keepAt(mm)),
        pr: (0.5 * size + (e.area || 0)) * (0.25 + 0.75 * clamp(e.w, 0, 1)),
      });
    }
    C.sort((a, b) => b.pr - a.pr || a.e.i - b.e.i);
    const B = budget(),
      map = new Map();
    let tot = 0;
    for (const c of C) tot += count(c.t, c.k);
    const sc = err() && tot > B ? Math.max(0.6, B / tot) : 1;
    let used = 0;
    for (const c of C) {
      let k = Math.max(MINK, c.k * sc),
        n = count(c.t, k);
      if (used + n > B && err()) {
        const k2 = ((k * (B - used)) / n) * 0.9;
        if (k2 < MINK || k2 < k * 0.6) continue;
        k = k2;
        n = count(c.t, k);
      }
      used += n;
      map.set(c.e.i, { k, n, w: 1, u: under(c.coc) });
    }
    plan.tw = map;
    plan.twUsed = used;
  }
  const api = {
    forest: F,
    sig,
    on,
    uniforms(U) {
      const k = on() ? clamp(+P.tw || 0, 0, 1.5) : 0,
        k1 = Math.min(1, k);
      U.set(
        [
          on() ? 1 : 0,
          clamp(+P.tw || 0, 0, 2),
          0.9 + (P.twCover - 0.9) * k,
          1 + (P.twGold - 1) * k,
          P.twPick,
          P.twShade,
          clamp(+P.twSoft || 1.6, 0.8, 4),
          P.twWiden,
          clamp(+P.twFine || 0.8, 0.3, 8),
          P.twFork,
          P.twLow,
          clamp((+P.twFar || 0) * Math.min(1, +P.tw || 0), 0, 1),
          P.twGroup,
          1 + (P.twTop - 1) * k,
          P.twCore,
          k * P.twOpen,
          1.08 + (P.twFarCover - 1.08) * k,
          1 + (P.twLimb - 1) * k,
          k * P.twDrop,
          k1 > 0 ? P.twMax + (1 - k1) * 4 : 8,
        ],
        96,
      );
    },
    cur: null,
    t0: 0,
    begin(plan) {
      F.drawn = F.draws = F.clusters = 0;
      api.cur = null;
      api.t0 = performance.now();
      if (on() && plan) {
        schedule(plan);
        api.cur = plan.tw;
      }
    },
    free(geo, ppm, eye) {
      if (!on()) return;
      const map = new Map(),
        R = reach();
      const near = [];
      for (const i of owners) {
        const m = Math.max(0.5, Math.hypot(TX[i] - eye[0], TY[i] - eye[1], TZ[i] - eye[2])) / ppm;
        if (m <= R) near.push([m, i]);
      }
      near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const room = new Map();
      let left = budget() * 1.6;
      for (const [m, i] of near) {
        const n = count(lib[TA[i]].tw, Math.max(MINK, keepAt(m)));
        room.set(i, err() ? sstep(0, 1.5, left / n) : 1);
        left -= n;
      }
      for (const e of geo) {
        const t = lib[e.a].tw;
        if (!t) continue;
        const m = e.d / ppm;
        if (m > R) break;
        const k = Math.max(MINK, keepAt(m)),
          n = count(t, k);
        const w = (1 - sstep(R * 0.7, R, m)) * (room.get(e.i) ?? 0);
        if (w > 0.01) map.set(e.i, { k, n, w, u: under() });
      }
      api.cur = map;
    },
    end() {
      F.ms = +(performance.now() - api.t0).toFixed(3);
    },
    pick(e, A) {
      return A.tw && api.cur ? api.cur.get(e.i) || null : null;
    },
    code(e, c) {
      const held = heldOf(e.keep) * (c.u ? Math.max(0.2, 1 - heldOf(e.keep * c.u) / heldOf(e.keep)) : 1);
      const lvl = (e.cw || 0) >> 13,
        lv = lvl === 4 ? 0.75 : lvl === 2 ? 1.15 : lvl === 1 ? 1.15 : 1;
      return ((e.cw || 0) & 65534) + 65536 * clamp(Math.round(held * lv * 200), 1, 255);
    },
    drew(n) {
      F.drawn += n * 2;
      F.draws++;
      F.clusters++;
    },
    report() {
      if (!LX.on('crown')) {
        if (LX.stats.parts.crown) LX.report('crown', { drawn: 0, hero: 0, forest: 0, draws: 0, clusters: 0 });
        return;
      }
      let source = F.source,
        base = F.base,
        buildMs = F.buildMs,
        mb = F.mb,
        hero = 0;
      for (const k in counts) {
        const c = counts[k];
        source += c.source * 2;
        base += c.base;
        buildMs += c.ms;
        mb += (c.segs * 72) / 1e6;
        hero++;
      }
      const h = hero ? (W.heroWood?.stats?.twigs ?? LX.stats.parts.crown?.heroTwigs ?? 0) * 2 : 0;
      LX.report('crown', {
        source,
        base,
        drawn: F.drawn + h,
        hero: h,
        forest: F.drawn,
        draws: F.draws,
        clusters: F.clusters + hero,
        ms: F.ms,
        buildMs: Math.round(buildMs),
        mb: +mb.toFixed(1),
      });
    },
  };
  return api;
}
