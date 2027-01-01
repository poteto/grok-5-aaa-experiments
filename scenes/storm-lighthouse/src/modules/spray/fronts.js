import { SCENE } from '../../sceneDesc.js';
import { OPTICS } from '../../optics.js';
const SPF = OPTICS.shore || { h: 1, m: 1, churn: 1 };
import { makeRng } from '../../lib/rng.js';
import { clamp, smoothstep, mix } from '../../lib/math.js';
import { TICKS } from './shoreline.js';

export const LOOP = SCENE.duration;
const DT = LOOP / TICKS;
export const wrap = (t) => ((t % LOOP) + LOOP) % LOOP;
export const gap = (a, b) => {
  const d = wrap(a - b);
  return d > LOOP / 2 ? d - LOOP : d;
};

function condition(shores, sea) {
  const n = shores.count;
  const h = new Float32Array(n * TICKS),
    near = new Float32Array(n * TICKS),
    push = new Float32Array(n * TICKS),
    foam = new Float32Array(n * TICKS);
  const src = (g, k, c) => sea[(((k + TICKS) % TICKS) * n + g) * 4 + c];
  for (const l of shores.loops)
    for (let i = 0; i < l.m; i++) {
      const g = l.base + i,
        ga = l.base + ((i + l.m - 1) % l.m),
        gb = l.base + ((i + 1) % l.m);
      for (let k = 0; k < TICKS; k++) {
        const f = (c) =>
          0.5 * (0.25 * src(g, k - 1, c) + 0.5 * src(g, k, c) + 0.25 * src(g, k + 1, c)) +
          0.25 * src(ga, k, c) +
          0.25 * src(gb, k, c);
        const o = g * TICKS + k;
        near[o] = f(0);
        h[o] = 0.5 * (f(0) + f(1));
        push[o] = f(2);
        foam[o] = f(3);
      }
    }
  return { h, near, push, foam };
}

export function sampleLog(arr, g, t) {
  const f = wrap(t) / DT,
    k = Math.floor(f) % TICKS,
    u = f - Math.floor(f);
  const a = arr[g * TICKS + k],
    b = arr[g * TICKS + ((k + 1) % TICKS)];
  return a + (b - a) * u;
}

function crestsAt(log, g) {
  const H = (k) => log.h[g * TICKS + ((k + 4 * TICKS) % TICKS)];
  const out = [];
  for (let k = 0; k < TICKS; k++) {
    const c = H(k);
    let top = true;
    for (let d = 1; d <= 7 && top; d++) if (H(k - d) >= c || H(k + d) > c) top = false;
    if (!top) continue;
    let lo = c,
      loK = k,
      rise = 0,
      riseK = k,
      push = 0;
    for (let d = 1; d <= 20; d++) {
      const v = H(k - d);
      if (v < lo) {
        lo = v;
        loK = k - d;
      } else if (v > lo + 1.0) break;
    }
    const amp = c - lo;
    if (amp < 1.3) continue;
    for (let q = loK; q < k; q++) {
      const r = (H(q + 1) - H(q - 1)) / (2 * DT);
      if (r > rise) {
        rise = r;
        riseK = q;
      }
      push = Math.max(push, log.push[g * TICKS + ((q + 4 * TICKS) % TICKS)]);
    }
    const a = H(k - 1),
      b = H(k + 1),
      den = a - 2 * c + b;
    const sub = den < -1e-5 ? clamp((0.5 * (a - b)) / den, -0.5, 0.5) : 0;
    out.push({ tc: (k + sub) * DT, tr: riseK * DT, crest: c, amp, rise, push });
  }
  return out;
}

function chain(l, per) {
  const fronts = [];
  let s0 = 0;
  for (let i = 1; i < l.m; i++) if (per[i].length < per[s0].length) s0 = i;
  let live = [];
  for (let q = 0; q < l.m; q++) {
    const i = (s0 + q) % l.m;
    for (const c of per[i]) {
      let best = null,
        bd = 1.1;
      for (const f of live) {
        const last = f.nodes[f.nodes.length - 1];
        if (last.q === q) continue;
        const d = Math.abs(gap(c.tc, last.tc));
        if (d < bd) {
          bd = d;
          best = f;
        }
      }
      if (!best) {
        best = { loop: l, nodes: [] };
        fronts.push(best);
        live.push(best);
      }
      best.nodes.push({ ...c, i, q });
    }
    live = live.filter((f) => q - f.nodes[f.nodes.length - 1].q < 4);
  }
  for (const f of fronts) {
    if (f.dead) continue;
    const end = f.nodes[f.nodes.length - 1];
    if (end.q < l.m - 4) continue;
    const o = fronts.find(
      (o) =>
        o !== f &&
        !o.dead &&
        o.nodes[0].q < 4 &&
        Math.abs(gap(o.nodes[0].tc, end.tc)) < 1.1 &&
        f.nodes.length + o.nodes.length < l.m,
    );
    if (o) {
      for (const nd of o.nodes) f.nodes.push({ ...nd, q: nd.q + l.m });
      o.dead = true;
    }
  }
  for (const f of fronts) {
    if (f.dead || f.nodes.length < 4 || f.nodes.length > l.m - 8) continue;
    const A = f.nodes[0],
      Z = f.nodes[f.nodes.length - 1];
    for (let d = 1; d <= 3; d++) {
      f.nodes.unshift({ ...A, q: A.q - d, i: (A.i - d + l.m) % l.m });
      f.nodes.push({ ...Z, q: Z.q + d, i: (Z.i + d) % l.m });
    }
  }
  return fronts.filter((f) => !f.dead && f.nodes.length >= 4);
}

function blur(a, r) {
  const m = a.length,
    b = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    let s = 0,
      w = 0;
    for (let d = -r; d <= r; d++) {
      const j = i + d;
      if (j < 0 || j >= m) continue;
      const k = r + 1 - Math.abs(d);
      s += a[j] * k;
      w += k;
    }
    b[i] = s / w;
  }
  return b;
}

function strip(f) {
  const q0 = f.nodes[0].q,
    len = f.nodes[f.nodes.length - 1].q - q0 + 1;
  const keys = ['tc', 'tr', 'crest', 'amp', 'rise', 'push'];
  const S = { loop: f.loop, i0: f.nodes[0].i, len };
  for (const k of keys) S[k] = new Float32Array(len);
  let ref = f.nodes[0].tc;
  for (const nd of f.nodes) {
    nd.tc = ref + gap(nd.tc, ref);
    nd.tr = nd.tc + gap(nd.tr, nd.tc);
    ref = nd.tc;
  }
  for (let a = 0; a < f.nodes.length - 1; a++) {
    const A = f.nodes[a],
      B = f.nodes[a + 1];
    for (let q = A.q; q <= B.q; q++) for (const k of keys) S[k][q - q0] = mix(A[k], B[k], (q - A.q) / (B.q - A.q));
  }
  return S;
}

const KEYS = ['tc', 'tr', 'crest', 'amp', 'rise', 'push'];

function splitFront(S) {
  const l = S.loop,
    cuts = [];
  const jump = (a, b) => Math.abs(gap(S.tc[a], S.tc[b])) > 0.6;
  const closed = S.len >= l.m - 3 && !jump(0, S.len - 1);
  for (let j = 1; j < S.len; j++) if (jump(j, j - 1)) cuts.push(j);
  let out = [];
  if (closed && cuts.length) {
    const c = cuts[0];
    for (const k of KEYS) S[k] = Float32Array.from({ length: S.len }, (_, j) => S[k][(j + c) % S.len]);
    S.i0 = (S.i0 + c) % l.m;
    const cs = [0, ...cuts.slice(1).map((q) => q - c), S.len];
    for (let i = 0; i + 1 < cs.length; i++) out.push([cs[i], cs[i + 1]]);
  } else if (cuts.length) {
    const cs = [0, ...cuts, S.len];
    for (let i = 0; i + 1 < cs.length; i++) out.push([cs[i], cs[i + 1]]);
  } else out = [[0, S.len]];
  return out
    .filter(([a, b]) => b - a >= 4)
    .map(([a, b]) => {
      const P = { loop: l, i0: (S.i0 + a) % l.m, len: b - a, closed: closed && !cuts.length };
      for (const k of KEYS) P[k] = S[k].slice(a, b);
      unwrap(P);
      for (const k of KEYS) P[k] = blur(blur(P[k], 3), 2);
      return P;
    });
}
function unwrap(F) {
  for (let j = 1; j < F.len; j++) {
    const d = F.tc[j - 1] + gap(F.tc[j], F.tc[j - 1]) - F.tc[j];
    F.tc[j] += d;
    F.tr[j] += d;
  }
}

export function buildFronts(shores, sea) {
  const log = condition(shores, sea);
  const fronts = [];
  for (const l of shores.loops) {
    const per = [];
    for (let i = 0; i < l.m; i++) per.push(crestsAt(log, l.base + i));
    for (const f of chain(l, per)) fronts.push(...splitFront(strip(f)));
  }
  for (const F of fronts) {
    const l = F.loop;
    F.st = (j) => (F.i0 + j) % l.m;
    const e = new Float32Array(F.len);
    for (let j = 0; j < F.len; j++) {
      const i = F.st(j);
      const facing = 0.45 + 0.75 * smoothstep(-0.5, 0.9, l.face[i]);
      const tall = 0.35 + 0.65 * smoothstep(6, 30, l.wall[i]);
      const drive =
        Math.max(F.amp[j] - 1.0, 0) * 0.16 +
        Math.max(F.rise[j] - 0.8, 0) * 0.22 +
        Math.max(F.crest[j], 0) * 0.08 +
        Math.max(F.push[j], 0) * 0.08;
      e[j] = drive * facing * tall * (0.6 + 0.4 * l.open[i]);
    }
    F.energy = blur(e, 4);
  }
  return { fronts, log };
}

function recut(F) {
  if (!F.closed) return;
  let c = 0;
  for (let j = 1; j < F.len; j++) if (F.energy[j] < F.energy[c]) c = j;
  for (const k of ['tc', 'tr', 'crest', 'amp', 'rise', 'push', 'energy']) {
    const a = F[k],
      b = new Float32Array(F.len);
    for (let j = 0; j < F.len; j++) b[j] = a[(j + c) % F.len];
    F[k] = b;
  }
  unwrap(F);
  F.i0 = (F.i0 + c) % F.loop.m;
}

export function shapeFronts(fronts, seed, cue = null) {
  const rng = makeRng((seed ^ 0x77a1) * 7 + 1231);
  const peaks = [];
  for (const F of fronts) {
    recut(F);
    const l = F.loop,
      R = l.main ? 7 : 6;
    F.t0 = new Float32Array(F.len);
    F.height = new Float32Array(F.len);
    F.mass = new Float32Array(F.len);
    F.great = new Float32Array(F.len);
    F.peaks = [];
    for (let j = 0; j < F.len; j++) {
      F.t0[j] = F.tc[j] - clamp(F.tc[j] - F.tr[j], 0.3, 0.7) - 0.25;
      let top = F.energy[j] > 0.3;
      for (let d = 1; d <= R && top; d++) {
        if ((j - d >= 0 && F.energy[j - d] >= F.energy[j]) || (j + d < F.len && F.energy[j + d] > F.energy[j]))
          top = false;
      }
      if (top) {
        const p = { F, j, e: F.energy[j], t: wrap(F.t0[j]), i: F.st(j) };
        peaks.push(p);
      }
    }
  }
  peaks.sort((a, b) => b.e - a.e);
  const greats = [],
    cand = {};
  for (const F of fronts) {
    const l = F.loop;
    if (!l.main) continue;
    let best = -1,
      bs = 0;
    const tMin = Math.min(...F.t0);
    for (let j = 0; j < F.len; j++) {
      const i = F.st(j);
      let sc =
        F.energy[j] *
        (0.3 + smoothstep(0.3, 1, l.face[i])) *
        (0.6 + 0.15 * F.push[j]) *
        Math.exp(-0.25 * (F.t0[j] - tMin));
      if (cue && F.energy[j] > 0.25 && l.main) {
        const c = cue.rate(l, i, wrap(F.tc[j]));
        if (c) {
          const q = F.t0[j],
            old = cand[c.shot],
            v = c.k * Math.pow(F.energy[j] * (0.4 + smoothstep(0.0, 1, l.face[i])), 0.3);
          if (!old || v > old.sc)
            cand[c.shot] = { F, j, e: F.energy[j], sc: v, t: wrap(q), i, great: true, size: c.size };
        }
      }
      if (sc > bs) {
        bs = sc;
        best = j;
      }
    }
    if (best >= 0)
      greats.push({ F, j: best, e: F.energy[best], sc: bs, t: wrap(F.t0[best]), i: F.st(best), great: true });
  }
  greats.sort((a, b) => b.sc - a.sc);
  const top = greats[0]?.sc ?? 1;
  const kept = [];
  for (const g of greats)
    if (kept.length < 3 && g.sc > top * 0.4 && !kept.some((o) => Math.abs(gap(o.t, g.t)) < 4.5)) kept.push(g);
  if (cue) {
    kept.length = 0;
    for (const g of Object.values(cand).sort((a, b) => b.sc - a.sc))
      if (!kept.some((o) => Math.abs(gap(o.t, g.t)) < 3.5)) kept.push(g);
    if (!kept.length) kept.push(...greats.slice(0, 3));
  }
  greats.length = 0;
  greats.push(...kept);
  const eMax = Math.max(1, ...greats.map((g) => g.e));
  const chosen = [...greats];
  const near = (p) =>
    chosen.some((c) => {
      const l = p.F.loop,
        o = c.F.loop,
        d = Math.hypot(o.x[c.i] - l.x[p.i], o.z[c.i] - l.z[p.i]);
      return Math.abs(gap(c.t, p.t)) < 2.2 && d < (c.great ? 22 : 14);
    });
  for (const p of peaks)
    if (
      !near(p) &&
      p.e > (p.F.loop.main ? 0.5 : 0.8) * eMax * (cue ? 1.0 : 0.8) &&
      !chosen.some((c) => Math.abs(gap(c.t, p.t)) < (cue ? 1.5 : 0)) &&
      (!cue || (p.t > 19 && p.t < 23))
    )
      chosen.push(p);
  for (const F of fronts) {
    if (!F.loop.main) continue;
    for (let a = 2; a < F.len - 4; a += 8) {
      let j = a;
      for (let q = a; q < Math.min(F.len - 2, a + 8); q++) if (F.energy[q] > F.energy[j]) j = q;
      const p = { F, j, e: F.energy[j], t: wrap(F.t0[j]), i: F.st(j) };
      if (p.e > 0.25 && !near(p) && !cue) chosen.push(p);
    }
  }
  for (const p of chosen) {
    const l = p.F.loop,
      rel = clamp(p.e / eMax, 0, 1);
    if (p.great) {
      p.h = 46 * (cue ? (p.size ?? 0.9) * (p.size > 0.6 ? mix(0.94, 1.06, smoothstep(0.7, 1, rel)) : 1) : 1);
      p.w = mix(18, 22, smoothstep(0.5, 1, p.size ?? 1));
    } else if (l.main) {
      p.h = mix(19, 24, smoothstep(0.08, 0.6, rel)) * rng.range(0.9, 1.15) * (cue ? 0.65 : 1);
      p.w = rng.range(11, 14);
    } else {
      p.h = mix(5, 10, smoothstep(0.1, 0.4, rel));
      p.w = 8;
    }
    p.lean = rng.range(-0.45, 0.45);
    p.F.peaks.push(p);
  }
  for (const F of fronts) {
    const l = F.loop;
    for (let j = 0; j < F.len; j++) {
      const i = F.st(j),
        e = F.energy[j];
      const patch = smoothstep(
        0.35,
        0.8,
        0.5 +
          0.3 * Math.sin(l.x[i] * 0.21 + l.z[i] * 0.13 + F.t0[j] * 0.5) +
          0.25 * Math.sin(l.z[i] * 0.37 - l.x[i] * 0.11),
      );
      let h =
        (l.main ? clamp(5 + 5 * e, 6, 13) : clamp(3 + 3.5 * e, 3, 8)) *
        (cue ? 0.7 : 1) *
        mix(SPF.h * 0.6, SPF.h * 1.4, patch);
      let g = 0,
        fill = 0;
      for (const p of F.peaks) {
        const d = ((j - p.j) * l.step) / p.w;
        const bump = Math.exp(-d * d * (d * p.lean > 0 ? 0.7 : 1.3) * (p.great ? 0.8 : 1));
        h = Math.max(h, h + (p.h - h) * bump);
        if (p.great) g = Math.max(g, bump * mix(cue ? 0.75 : 0.3, 1, smoothstep(40, 47, p.h / (cue ? 0.8 : 1))));
        if (p.great && cue) {
          fill = Math.max(fill, Math.exp(-d * d * 0.5));
          if (p.t0 === undefined) p.t0 = F.t0[p.j];
          const wgt = 1 - smoothstep(1.0, 2.2, Math.abs(d));
          F.t0[j] = mix(F.t0[j], p.t0 + 0.25 * (F.t0[j] - p.t0) + 0.3 * Math.abs(d), wgt);
        }
      }
      const edge = F.closed ? 1 : 0.35 + 0.65 * smoothstep(0, 4, Math.min(j, F.len - 1 - j));
      const cap = l.wall[i] + (l.main ? 14 : 7) + 45 * fill;
      F.height[j] = Math.min(h, Math.max(cap, 3)) * (0.4 + 0.6 * edge);
      F.mass[j] =
        Math.max(fill > 0.1 ? 1 : 0, edge) *
        (l.main
          ? clamp((0.55 + 0.4 * e) * mix(SPF.m * 0.5, Math.min(1, SPF.m * 1.6), patch) + 0.6 * fill, 0, 1.4)
          : clamp(0.7 * e, 0, 0.9) * (0.5 + 0.5 * smoothstep(-0.6, 0.6, l.face[i])));
      F.great[j] = g;
    }
  }
  return { fronts, peaks: chosen, greats };
}

export function agitation(shores, log, fronts) {
  const n = shores.count,
    a = new Float32Array(n * TICKS);
  for (const F of fronts)
    for (let j = 0; j < F.len; j++) {
      const g = F.loop.base + F.st(j),
        k0 = Math.floor(wrap(F.t0[j] - 0.5) / DT);
      const s = clamp(0.6 + F.energy[j] * 0.3, 0, 1.3);
      for (let d = 0; d < 60; d++) {
        const t = d * DT,
          o = g * TICKS + ((k0 + d) % TICKS);
        a[o] = Math.max(a[o], s * smoothstep(0, 1.0, t) * Math.exp(-Math.max(t - 2, 0) / 5));
      }
    }
  for (let g = 0; g < n; g++)
    for (let k = 0; k < TICKS; k++) {
      const o = g * TICKS + k,
        H = (d) => log.h[g * TICKS + ((k + d + TICKS) % TICKS)];
      const motion = Math.abs(H(2) - H(-2)) / (4 * DT);
      a[o] = clamp(
        SPF.churn * 0.4 + 0.6 * a[o] * (0.5 + 0.5 * SPF.churn) + 0.08 * motion + 0.3 * (log.foam[o] - 0.4),
        0.2,
        1.3,
      );
    }
  return a;
}
