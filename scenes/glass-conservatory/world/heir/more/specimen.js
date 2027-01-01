import { loadKits, installKit } from '../plant/stock.js';
import { hueId, toneId } from './fronds.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const DEG = 180 / Math.PI,
  K = 12;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const perp = (v, t) => {
  const d = dot(v, t);
  return norm([v[0] - t[0] * d, v[1] - t[1] * d, v[2] - t[2] * d]);
};
const rot = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [0, 1, 2].map((i) => v[i] * c + x[i] * s + k[i] * d);
};

export async function fernKit(G, E) {
  const T = E?.options?.tune || {};
  if (T.hrmorekit === 0 || T.hrmorekit === '0') return null;
  try {
    G.kits ||= await loadKits({ kits: G.o?.kits, engine: E });
    const sp = G.kits.species.find((s) => s.id === 'lady' && s.kind === 'fern');
    if (!sp || !(await installKit(E, sp.mod, G.o?.ctx))) return null;
    if (E?.device && !E.atRT?.fams?.has?.('fern')) return null;
    const dir = ['..', '..', 'focus', 'foliage', 'j7', 'atelier-fern'].join('/') + '/';
    const [D, B, L, Fr] = await Promise.all(['data', 'build', 'lib', 'frond'].map((f) => import(dir + f + '.js')));
    if (
      !D.KIT?.species?.lady ||
      !D.KIT.species.male ||
      typeof B.plant !== 'function' ||
      typeof B.spine !== 'function' ||
      !L.Out
    )
      return null;
    if (typeof Fr.growFrond !== 'function' || !Fr.FORMS?.athyrium || !Fr.DETAIL) return null;
    return { KIT: D.KIT, B, L, Fr };
  } catch (e) {
    console.warn('more: fern kit unavailable: ' + (e.message || e));
    return null;
  }
}

export function cached(f, c = 0.04) {
  const M = new Map(),
    i = 1 / c;
  return (x, y, z) => {
    const a = Math.floor(x * i),
      b = Math.floor(y * i),
      d = Math.floor(z * i),
      k = ((a + 512) * 256 + (b + 32)) * 2048 + (d + 1536);
    let v = M.get(k);
    if (v === undefined) M.set(k, (v = !!f((a + 0.5) * c, (b + 0.5) * c, (d + 0.5) * c)));
    return v;
  };
}

const along = (C, x) => {
  for (let i = 1; i < C.length; i++)
    if (x <= C[i][0]) return mix(C[i - 1][1], C[i][1], clamp((x - C[i - 1][0]) / (C[i][0] - C[i - 1][0] || 1)));
  return C[C.length - 1][1];
};
const mul = (k) => (k == null ? [1, 1, 1] : typeof k === 'number' ? [k, k, k] : k);
const BASE = [0.036, 0.064, 0.025],
  STEM = [0.045, 0.05, 0.022];
const FORM = { lady: 'athyrium', male: 'dryopteris' };
const POSES = ['low', 'sweep', 'reach', 'hook', 'arch', 'show', 'vase', 'rise'];

export class Specimens {
  constructor(kit) {
    this.kit = kit;
    this.G = [];
    this.n = 0;
    this.crowns = 0;
    this.tris = 0;
    this.log = [];
    this.cache = {};
  }
  curve(sp, pose) {
    const key = sp + '_' + pose;
    if (this.cache[key]) return this.cache[key];
    const { KIT, L } = this.kit,
      T = KIT.fronds[key];
    if (!T) return null;
    const { o, L: len } = L.resample(L.spline(T.path, 32), 16),
      e = o[16],
      c = Math.hypot(e[0], e[1]),
      a = Math.atan2(e[1], e[0]);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    return (this.cache[key] = {
      key,
      T,
      a,
      c,
      len,
      P: o.map((p) => [(p[0] * ca + p[1] * sa) / c, (-p[0] * sa + p[1] * ca) / c]),
    });
  }
  aim(sp, b, tip, f, via) {
    if (via) {
      const { L } = this.kit,
        C = this.curve(sp, f.pose || 'arch') || this.curve(sp, 'arch');
      const S = L.resample(L.spline([b, ...via, tip], 24), K),
        dx = tip[0] - b[0],
        dz = tip[2] - b[2],
        h = Math.hypot(dx, dz) || 1;
      return { rec: { f: C.key }, pts: S.o, d: [dx / h, 0, dz / h], len: S.L, C };
    }
    const { L, B } = this.kit,
      dx = tip[0] - b[0],
      dy = tip[1] - b[1],
      dz = tip[2] - b[2],
      h = Math.max(0.02, Math.hypot(dx, dz)),
      c = Math.hypot(h, dy),
      a = Math.atan2(dy, h);
    let C = f.pose && this.curve(sp, f.pose);
    if (!C) {
      let best = 9;
      for (const p of POSES) {
        const q = this.curve(sp, p);
        if (q && Math.abs(q.a - a) < best) {
          best = Math.abs(q.a - a);
          C = q;
        }
      }
    }
    const bow = f.bow ?? 1,
      ca = Math.cos(a),
      sa = Math.sin(a);
    const path = C.P.map(([x, y]) => {
      const X = x * c,
        Y = y * c * bow;
      return [X * ca - Y * sa, X * sa + Y * ca];
    });
    const len = L.resample(L.spline(path, 32), 32).L;
    const rec = {
      f: C.key,
      path,
      az: Math.atan2(dz, dx) * DEG,
      len,
      root: Math.hypot(b[0], b[2]),
      y0: b[1],
      bend: f.bend || 0,
      twist: (f.twist || 0) - (C.T.twist || 0),
      lift: 0,
    };
    const S = B.spine({ ...rec, T: { ...C.T, sway: 0 } }, len, K, b);
    return { rec, pts: S.pts, d: S.d, len, C };
  }
  rollTo(A, want, k = 1, lim = 70) {
    const i = 8,
      t = norm(sub(A.pts[i + 1], A.pts[i - 1])),
      s = perp([-A.d[2], 0, A.d[0]], t),
      n = cross(s, t);
    return clamp(Math.atan2(dot(want, s), dot(want, n)) * DEG * k, -lim, lim);
  }
  fits(at, A, roll, wide, bad, tol = 0) {
    if (!bad) return true;
    const B = A.C.T.blade,
      w0 = (B.max || 0.28) * (1 - (B.stipe || 0.13)) * (B.wide || 1) * wide * A.len * 0.85,
      st = B.stipe || 0.13;
    let hits = 0;
    const s0 = [-A.d[2], 0, A.d[0]];
    for (let i = 2; i <= K; i++) {
      const p = A.pts[i],
        x = at[0] + p[0],
        y = at[1] + p[1],
        z = at[2] + p[2];
      if (bad(x, y, z) && ++hits > tol) return false;
      const u = (i / K - st) / (1 - st);
      if (u < 0) continue;
      const t = norm(sub(A.pts[Math.min(K, i + 1)], A.pts[i - 1])),
        s = rot(perp(s0, t), t, roll / DEG),
        w = w0 * (u < 0.3 ? 0.5 + u * 1.67 : 1 - (u - 0.3) * 1.2);
      for (const g of [-1, 1])
        if (bad(x + s[0] * w * g, y + s[1] * w * g - w * 0.1, z + s[2] * w * g) && ++hits > tol) return false;
    }
    return true;
  }
  grow(at, o) {
    const { L } = this.kit,
      sp = o.sp || 'lady',
      r = L.rng((o.seed || 1) * 131 + 7),
      cr = o.cr ?? 0.035;
    const made = [];
    if (o.made) made.push(...o.made);
    const tryOne = (f, scale = 1) => {
      const rel = sub(f.tip, at),
        az = Math.atan2(rel[2], rel[0]),
        b = [Math.cos(az) * cr, f.y0 ?? cr * 0.5, Math.sin(az) * cr];
      const wide = f.wide ?? o.wide ?? 1;
      const cands = f.alts
        ? [f.tip, ...f.alts].map((t, i) => {
            const v = sub(sub(t, at), b),
              k = f.sc ? f.sc[i] * scale : scale;
            return [
              i ? 0.99 - i * 0.001 : 1,
              [b[0] + v[0] * scale, b[1] + v[1] * scale, b[2] + v[2] * scale],
              f.via &&
                f.via.map((w) => {
                  const q = sub(sub(w, at), b);
                  return [b[0] + q[0] * k, b[1] + q[1] * k, b[2] + q[2] * k];
                }),
            ];
          })
        : (
            f.tries || [
              [1, 0, 0],
              [0.93, 0, 0],
              [0.93, 0.12, 0],
              [0.93, -0.12, 0],
              [0.85, 0, 0],
              [0.85, 0.22, 0],
              [0.85, -0.22, 0],
              [0.76, 0, 0.05],
              [0.68, 0, 0],
            ]
          )
            .filter((q) => q[0] >= (f.min ?? o.minLen ?? 0))
            .map(([s, turn, up]) => {
              const c = Math.cos(turn),
                n = Math.sin(turn),
                q = s * scale,
                v = sub(rel, b);
              return [s, [b[0] + (v[0] * c - v[2] * n) * q, b[1] + v[1] * q + up, b[2] + (v[0] * n + v[2] * c) * q]];
            });
      const jit = f.jit ?? r.s(6);
      for (const [s, tip, via] of cands) {
        if (o.floor) {
          const g = o.floor(at[0] + tip[0], at[2] + tip[2]) - at[1] + 0.03;
          if (tip[1] < g) tip[1] = g;
        }
        const A = this.aim(sp, b, tip, f, via);
        let roll = f.roll;
        if (roll == null) {
          const m = A.pts[8],
            w = [at[0] + m[0], at[1] + m[1], at[2] + m[2]],
            eye = f.eye || o.eye;
          let want = f.face || (eye ? norm(sub(eye, w)) : [0, 1, 0]);
          const lift = f.up ?? o.up ?? 0;
          if (lift) want = norm([want[0], want[1] + lift, want[2]]);
          roll = this.rollTo(A, want, f.faceK ?? o.faceK ?? 0.7, f.lim ?? o.lim ?? 65) + jit + (f.roll0 || 0);
        }
        const fit = () => this.fits(at, A, roll, wide, f.bad || o.bad, f.tol ?? o.tol ?? 0);
        if (o.tape ? o.tape.ask(o.tape.play ? 0 : fit()) : fit())
          return { f, A, roll, wide, s, seed: f.seed ?? made.length * 7 + 3 };
      }
      return null;
    };
    for (const f of o.fronds || []) {
      const m = tryOne(f);
      if (m) made.push(m);
      else this.log.push((o.name || sp) + ' lost ' + (f.id ?? ''));
    }
    if (made.length < (o.min ?? 3)) return 0;
    return this.grown(at, made, o, tryOne, r);
  }
  grown(at, made, o, tryOne, r) {
    const { L, Fr } = this.kit,
      M = new L.Out(16384),
      form = Fr.FORMS[o.form || FORM[o.sp || 'lady']] || Fr.FORMS.athyrium;
    const k0 = mul(o.k),
      t0 = o.t ?? 1,
      ph = 0.05 + 0.9 * r(),
      base = o.col || BASE,
      hue0 = (o.hue ?? 0) + form.hue;
    const W = (p) => [at[0] + p[0], at[1] + p[1], at[2] + p[2]];
    const id0 = hueId(
      made.flatMap((m) => [W(m.A.pts[6]), W(m.A.pts[10])]),
      o.want ?? 0.3,
    );
    const one = (m, i) => {
      const f = m.f,
        age = f.age ?? mix(0.7, 0.2, f.rank ?? 0.5),
        k = mul(f.k),
        h = hue0 + (f.hue || 0) + (0.45 - age) * 0.4 + r.s(0.06);
      const c = f.col || base,
        col = [c[0] * k[0] * k0[0] * (1 + 0.2 * h), c[1] * k[1] * k0[1], c[2] * k[2] * k0[2] * (1 - 0.25 * h)];
      const g0 = 0.08 + ((o.ao || 0) + (f.ao || 0)) * 2.2,
        det = o.detail ?? f.detail ?? (f.lead ? 1 : 2);
      const deep = f.deep || o.deep,
        stipe = f.stipe ?? o.stipe ?? form.stipe,
        v0 = M.n;
      const plant =
        f.tone != null
          ? toneId(
              [5, 7, 9, 11].map((j) => W(m.A.pts[j])),
              f.tone,
              f.want ?? o.want ?? 0.3,
              mix(0.15, 0.5, age),
            )
          : f.lead
            ? hueId([W(m.A.pts[6]), W(m.A.pts[9]), W(m.A.pts[11])], (o.want ?? 0.3) + 0.1 * (i % 3))
            : id0;
      Fr.growFrond(M, {
        pts: m.A.pts,
        L: m.A.len,
        dir: m.A.d,
        form,
        r: L.rng((o.seed || 1) * 977 + m.seed),
        col,
        stem: STEM.map((x, j) => mix(x, col[j], 0.35) * 1.15),
        gain: g0,
        gainAt: deep
          ? (p, u) => g0 + mix(deep[0], deep[1], clamp((u - stipe) / (0.75 - stipe)))
          : (p, u) => g0 + (u - 0.4) * 0.2,
        age,
        tr: clamp((o.tr ?? 0.6) * form.tr * t0 * (f.t ?? 1), 0.42, 1.2),
        plant,
        detail: det,
        wide: m.wide,
        fill: o.fill ?? 1,
        dense: o.dense ?? 1,
        gap: f.gap ?? o.gap,
        roll: m.roll / DEG,
        twist: (f.twist ?? r.s(6)) / DEG,
        vee: f.vee ?? o.vee ?? 0,
        droop: f.droop ?? o.droop ?? 1,
        stipe: f.stipe ?? o.stipe,
        wear: f.wear || 0,
        k0: f.ramp ? f.ramp[0] : 0.84,
        k1: f.ramp ? f.ramp[1] : 1.1,
        vary: f.vary ?? o.vary,
      });
      if (
        (f.open ?? o.open) &&
        Fr.grownTag &&
        Fr.grownTag(age, form.look, false, true, true) - Fr.grownTag(age, form.look, false, false, true) === 16
      )
        for (let v = v0; v < M.n; v++) M.d[v * 20 + 17] += 32;
      const fall = f.fall || o.fall;
      if (fall)
        for (let v = v0; v < M.n; v++) {
          const q = v * 20;
          if (M.d[q + 16] >= 2) continue;
          const a = M.d[q + 12] / 0.7,
            u = Math.sqrt(0.25 + 2 * a) - 0.5,
            x = clamp((u - stipe) / (0.97 - stipe)),
            s = along(fall, x);
          M.d[q + 8] *= s;
          M.d[q + 9] *= s;
          M.d[q + 10] *= s;
        }
    };
    const hit = (v0) => {
      const d = M.d;
      for (let v = v0; v < M.n; v += 2)
        if (o.guard(at[0] + d[v * 20], at[1] + d[v * 20 + 1], at[2] + d[v * 20 + 2])) return true;
      return false;
    };
    const kept = [];
    made.forEach((m, i) => {
      const v0 = M.n,
        i0 = M.ni;
      for (let pass = 0; pass < 3 && m; pass++) {
        one(m, i);
        if (o.tape ? !o.tape.ask(o.tape.play ? 0 : !!o.guard && hit(v0)) : !o.guard || !hit(v0)) {
          kept.push(m);
          return;
        }
        M.n = v0;
        M.ni = i0;
        const sc = (m.scale || 1) * 0.88,
          n = pass < 2 && m.f.tip && tryOne(m.f, sc);
        if (n) {
          n.scale = sc;
          n.seed = m.seed;
        } else this.log.push((o.name || 'grown') + ' cut ' + (m.f.id ?? i));
        m = n;
      }
    });
    if (kept.length < (o.min ?? 3)) return 0;
    const g = M.build(),
      P = g.position,
      C = g.color,
      Wd = g.wind,
      E = g.extra;
    for (let v = 0; v < M.n; v++) {
      const q = v * 4,
        p = v * 3;
      Wd[q + 1] = ph;
      C[q + 3] = clamp(0.85 + C[q + 3] / 1.8, o.aoMin ?? 0.6, 1);
      P[p] += at[0];
      P[p + 1] += at[1];
      P[p + 2] += at[2];
      if (o.floor && E[q] < 2 && P[p + 1] < at[1] + 0.5) {
        const fl = o.floor(P[p], P[p + 2]) + 0.012;
        if (P[p + 1] < fl) P[p + 1] = fl;
      }
    }
    g.sway = o.sway ?? 0.6;
    if (o.over) g.over = true;
    this.G.push(g);
    this.n += kept.length;
    this.crowns++;
    this.tris += g.index.length / 3;
    if (!o.quiet)
      this.log.push(
        `${o.name || 'grown'} ${kept.length}/${(o.fronds || o.made).length} ${Math.round(g.index.length / 3)} ${kept
          .filter((m) => m.s < 1 || m.scale)
          .map((m) => (m.f.id ?? '') + ':' + (m.s * (m.scale || 1)).toFixed(2))
          .join(',')}`,
      );
    return kept.length;
  }
  regrow(at, specs, o = {}) {
    const stipe = specs[0].form.stipe,
      made = [];
    const form = this.kit.Fr.FORMS[o.form] || this.kit.Fr.FORMS.athyrium;
    specs.forEach((s, i) => {
      const pts = s.pts.map((p) => sub(p, at)),
        len = s.L,
        d = this.kit.Fr.heading(pts, len),
        rank = s.rank ?? 0.5;
      made.push({
        A: { pts, d, len },
        roll: s.roll * DEG * (o.rollK ?? 1),
        wide: clamp((s.form.w * s.wk) / form.max, 0.8, 1.2) * (o.wide ?? 1),
        s: 1,
        seed: i * 7 + 3,
        f: {
          id: i,
          tip: s.pts[K],
          pose: 'arch',
          tries: [[1, 0, 0]],
          roll: s.roll * DEG,
          rank,
          age: mix(0.8, 0.15, rank),
          k: mix(0.85, 1.08, rank),
          ao: mix(-0.06, 0.05, rank),
          t: mix(0.85, 1.15, rank),
        },
      });
    });
    return this.grow(at, { detail: 4, sway: 1, min: 1, quiet: true, stipe, ...o, made });
  }
  build() {
    if (!this.G.length) return null;
    let nv = 0,
      ni = 0;
    for (const g of this.G) {
      nv += g.position.length / 3;
      ni += g.index.length;
    }
    const F = [
        ['position', 3],
        ['normal', 3],
        ['uv', 2],
        ['color', 4],
        ['wind', 4],
        ['extra', 4],
      ],
      G = { index: new Uint32Array(ni) };
    this.calm = [];
    for (const [k, w] of F) G[k] = new Float32Array(nv * w);
    let v = 0,
      t = 0;
    for (const g of this.G) {
      for (const [k, w] of F) G[k].set(g[k], v * w);
      for (let i = 0; i < g.index.length; i++) G.index[t + i] = g.index[i] + v;
      const n = g.position.length / 3;
      this.calm.push([v, v + n, g.sway]);
      v += n;
      t += g.index.length;
    }
    return G;
  }
}
