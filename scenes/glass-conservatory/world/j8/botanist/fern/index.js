import { add, sub, scale, dot, cross, len, norm, clamp, mix, ss, perp, rng, hashStr, noise } from '../lib.js';
import { readPlant, along } from './read.js';
import { Out, carriers, template, drawBlade, refineStrip } from './form.js';

const PLANTS = [
  {
    id: 'ev-drop-fern',
    tris: 27127,
    form: 1,
    seen: [
      [0, 0],
      [1, 1],
      [29, 187],
      [1, 8],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [10, 74],
      [0, 0],
      [4, 30],
      [0, 1],
      [2, 13],
      [1, 6],
      [2, 11],
      [1, 8],
      [0, 4],
    ],
  },
];

const soft = (x, a, b) => {
  const y = Math.abs(x);
  return y <= a ? x : Math.sign(x) * (a + b * Math.tanh((y - a) / b));
};

function warpOf(p, w, grow = 1) {
  const NS = 16,
    D = norm(sub(p.tip, p.base)),
    chord = len(sub(p.tip, p.base)) || p.len;
  const tab = new Float64Array((NS + 1) * 21);
  let n = p.n;
  for (let j = 0; j <= NS; j++) {
    const s = j / NS,
      c = along(p.line, s),
      t = norm(sub(along(p.line, Math.min(1, s + 0.12)), along(p.line, Math.max(0, s - 0.12))));
    n = perp(n, t);
    const a = cross(n, t);
    const on = ss(0, 0.3, s),
      ang = soft(w.roll + w.twist * (s - 0.2), 0.85 * w.cap, 0.3 * w.cap) * on,
      fold = clamp(w.fold * (0.75 + 0.4 * s), -0.6, 0.9) * on;
    const bend = w.lift * s * s + w.bow * Math.sin(Math.PI * s),
      side = w.sweep * s * s;
    const db = (2 * w.lift * s + w.bow * Math.PI * Math.cos(Math.PI * s)) / p.len;
    tab.set([...c, ...t, ...a, ...n, ...add(scale(n, bend), scale(a, side)), ang, fold, db, 0, on, 0], j * 21);
  }
  const b0 = p.base,
    shrink = w.shrink * grow,
    tmp = new Float64Array(20),
    R = new Float64Array(9),
    Rn = new Float64Array(9),
    T = new Float64Array(6);
  const X = {
    at(x, y, z, sx, sy, sz) {
      let s = ((x - b0[0]) * D[0] + (y - b0[1]) * D[1] + (z - b0[2]) * D[2]) / chord;
      s = s < 0 ? 0 : s > 0.9999 ? 0.9999 : s;
      const f0 = s * NS,
        j = f0 | 0,
        f = f0 - j,
        o = j * 21;
      for (let k = 0; k < 20; k++) tmp[k] = tab[o + k] + (tab[o + 21 + k] - tab[o + k]) * f;
      const cx = tmp[0],
        cy = tmp[1],
        cz = tmp[2],
        tx = tmp[3],
        ty = tmp[4],
        tz = tmp[5],
        ax = tmp[6],
        ay = tmp[7],
        az = tmp[8],
        nx = tmp[9],
        ny = tmp[10],
        nz = tmp[11];
      const ea = (sx - cx) * ax + (sy - cy) * ay + (sz - cz) * az,
        sg = clamp(ea / (p.hw * 0.35), -1, 1),
        ang = tmp[15] - tmp[16] * sg,
        k = 1 - (1 - shrink) * tmp[19];
      const ca = Math.cos(ang),
        sa = Math.sin(ang);
      const a2 = [ax * ca + nx * sa, ay * ca + ny * sa, az * ca + nz * sa],
        n2 = [nx * ca - ax * sa, ny * ca - ay * sa, nz * ca - az * sa],
        t = [tx, ty, tz],
        a = [ax, ay, az],
        nn = [nx, ny, nz];
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 3; c++) {
          const q = a2[r] * a[c] + n2[r] * nn[c];
          R[r * 3 + c] = t[r] * t[c] + k * q;
          Rn[r * 3 + c] =
            (r === c ? 1 - w.nk : 0) + w.nk * (t[r] * t[c] + q - tmp[17] * t[r] * (sa * a[c] + ca * nn[c]));
        }
      T[0] = cx;
      T[1] = cy;
      T[2] = cz;
      T[3] = cx + tmp[12];
      T[4] = cy + tmp[13];
      T[5] = cz + tmp[14];
      return X;
    },
    apply(M, v) {
      const P = M.P,
        N = M.N,
        i = v * 3,
        x = P[i] - T[0],
        y = P[i + 1] - T[1],
        z = P[i + 2] - T[2];
      P[i] = T[3] + R[0] * x + R[1] * y + R[2] * z;
      P[i + 1] = T[4] + R[3] * x + R[4] * y + R[5] * z;
      P[i + 2] = T[5] + R[6] * x + R[7] * y + R[8] * z;
      const u = N[i],
        q = N[i + 1],
        r = N[i + 2],
        A = Rn[0] * u + Rn[1] * q + Rn[2] * r,
        B = Rn[3] * u + Rn[4] * q + Rn[5] * r,
        C = Rn[6] * u + Rn[7] * q + Rn[8] * r,
        m = 1 / (Math.hypot(A, B, C) || 1);
      N[i] = A * m;
      N[i + 1] = B * m;
      N[i + 2] = C * m;
    },
    vert(M, v) {
      const i = v * 3,
        x = M.P[i],
        y = M.P[i + 1],
        z = M.P[i + 2];
      X.at(x, y, z, x, y, z).apply(M, v);
    },
  };
  return X;
}

function planFrond(g, F, K, form, R, nk) {
  const ph = R() * 60,
    out = [];
  const G = {};
  for (const sd of [-1, 1]) {
    const L = F.pinnae.filter((p) => p.side === sd);
    let i = 0,
      sg = R() < 0.5 ? 1 : -1;
    while (i < L.length) {
      const n = Math.min(L.length - i, R() < 0.55 ? 2 : R() < 0.7 ? 3 : 1),
        mid = L.slice(i, i + n).reduce((q, p) => q + p.u, 0) / n;
      const grp = { sg, fold: R() < 0.65 ? 1 : -1, amp: 0.75 + 0.45 * R(), tw: R() < 0.75 ? sg : -sg, mid };
      for (let j = 0; j < n; j++) G[F.pinnae.indexOf(L[i + j])] = grp;
      i += n;
      sg = -sg;
    }
  }
  for (const [pi, p] of F.pinnae.entries()) {
    const x = clamp((p.u - F.u0) / Math.max(0.1, F.u1 - F.u0)),
      q = G[pi];
    const s1 = q.sg,
      s2 = q.fold,
      amp = q.amp * (0.85 + 0.3 * R()) * form * mix(1, 0.8, ss(0.7, 1, x)) * mix(0.5, 1, ss(0.02, 0.25, x));
    const g1 = noise(x * 5 + p.side * 7, ph) * 2 - 1;
    const T = F.T[Math.round(p.u * 32)],
      fwd = dot(p.A, T) > 0 ? 1 : -1;
    const pull = clamp((q.mid - p.u) * F.L, -0.05, 0.05);
    const w = {
      roll: s1 * (0.44 + 0.12 * R()) * amp + g1 * 0.08 * form,
      twist: q.tw * (0.65 + 0.3 * R()) * amp,
      fold: (s2 > 0 ? 0.6 * (1 - 0.45 * clamp(p.hang / 0.5)) : -0.3) * amp,
      lift: -s1 * (0.07 + 0.06 * R()) * p.len * amp,
      bow: (0.03 + 0.05 * R()) * p.len * amp * (s1 > 0 ? 1 : 0.3),
      fwd,
      sweep: fwd * (pull * 0.8 * Math.min(1.3, form) + (g1 * 0.05 + (R() - 0.5) * 0.05) * p.len * form),
      shrink: 1 - (s2 > 0 ? 0.08 : 0.14) * Math.min(1.3, form) * (0.6 + 0.6 * R()),
      nk,
      cap: Math.max(0.01, form),
    };
    if (K.floorProbe) {
      if (w.lift < 0) K.floorProbe(p.tip[0], p.tip[2], p.tip[1] + w.lift);
    }
    const gy = K.floorProbe ? -Infinity : K.ground(p.tip[0], p.tip[2]);
    if (w.lift < 0 && p.tip[1] + w.lift < gy + 0.02) w.lift = Math.max(w.lift, Math.min(0, gy + 0.02 - p.tip[1]));
    const strip = p.pn.L.length <= 3,
      C = strip ? null : carriers(g, p);
    if (C)
      for (const c of C) {
        c.arch = 0.1 + 0.15 * R();
        c.tilt = (R() - 0.5) * 0.25;
        c.tw = (R() - 0.5) * 0.4;
      }
    out.push({ p, w, C, strip });
  }
  for (const k of ['lift', 'roll', 'twist']) {
    let m = 0,
      a = 0;
    for (const q of out) {
      m += q.w[k] * q.p.area;
      a += q.p.area;
    }
    for (const q of out) q.w[k] -= m / a;
  }
  for (const sd of [-1, 1]) {
    const S = out.filter((q) => q.p.side === sd),
      o = S.map((q) => clamp(q.w.sweep * q.w.fwd, -0.2 * q.p.len, 0.2 * q.p.len));
    for (let it = 0; it < 6; it++)
      for (let i = 0; i < S.length - 1; i++) {
        const d = len(sub(S[i + 1].p.tip, S[i].p.tip)),
          now = d + o[i + 1] - o[i],
          least = d * 0.5;
        if (now < least) {
          const c = (least - now) / 2;
          o[i] -= c;
          o[i + 1] += c;
        }
      }
    S.forEach((q, i) => {
      q.w.sweep = o[i] * q.w.fwd;
    });
  }
  for (const q of out) {
    q.warp = warpOf(q.p, q.w);
    q.far = q.C ? warpOf(q.p, q.w, 1.08) : q.warp;
  }
  return out;
}

export default {
  async build(K) {
    const t0 = performance.now(),
      form = K.k('form', 1),
      tone = K.k('tone', 1),
      occ = K.k('occ', 1),
      only = K.k('only', 0),
      cast = K.k('cast', 0);
    const cache = new Map(),
      scratch = new Float64Array(12),
      stats = {};
    const o = { wk: K.k('wk', 1), nk: K.k('nk', 1), cav: occ };
    const rgb = [K.k('r', 1) * tone, K.k('g', 1) * tone, K.k('b', 1) * tone];
    for (let pi = 0; pi < PLANTS.length; pi++) {
      const Cf = PLANTS[pi];
      if (only && only !== pi + 1) continue;
      const P = K.get(Cf.id);
      if (!P?.geo) continue;
      const g = P.geo,
        fits = g.index.length / 3 === Cf.tris,
        { fronds, rest } = readPlant(g, fits ? (i) => Cf.seen[i][1] < 8 : null);
      if (!fronds.length) continue;
      const R = rng(hashStr(Cf.id)),
        known = fits && Cf.seen.length === fronds.length;
      const live = [],
        idle = rest.slice();
      fronds.forEach((F, i) => {
        if (!F) return;
        let seen = known ? Cf.seen[i][1] : K.footprint(...F.center) < 0.8 ? 20 : 0;
        if (seen < 8) {
          for (const t of F.tris) idle.push(t);
          return;
        }
        live.push({ F, seen, plan: planFrond(g, F, K, form * Cf.form * (seen >= 25 ? 1 : 0.75), R, K.k('wnk', 1)) });
      });
      if (!live.length) continue;
      const levels = [];
      for (let lv = 0; lv < 3; lv++) {
        const M = new Out(lv === 0 ? 60000 : 30000, !!g.bind);
        M.copy(g, idle);
        for (const { F, seen, plan } of live) {
          M.copy(g, F.st.tris);
          for (const q of F.apex) M.copy(g, q.tris);
          const v0 = M.n,
            i0 = M.ni;
          for (const { p, C, warp: near, far, strip } of plan) {
            const warp = lv === 2 ? far : near;
            const lead = seen >= 25;
            if ((!strip && !C) || (strip && lv === 2)) {
              M.copy(g, p.T, warp.vert);
              continue;
            }
            if (p.pn.costa) M.copy(g, p.pn.costa.tris, warp.vert);
            if (p.pn.tip) M.copy(g, p.pn.tip.tris, warp.vert);
            if (strip) {
              for (const q of p.pn.L)
                refineStrip(
                  M,
                  g,
                  q.tris,
                  lv === 0 ? (lead ? 5 : 4) : lead ? 4 : 3,
                  0.14 * Math.min(1.5, form) * p.hw,
                  p,
                  warp,
                  scratch,
                  o.nk,
                );
              continue;
            }
            if (lv === 2) {
              for (const c of C) {
                warp.at(c.c0[0], c.c0[1], c.c0[2], c.c1[0], c.c1[1], c.c1[2]);
                M.copy(g, c.tris, warp.apply);
              }
              continue;
            }
            for (const c of C)
              drawBlade(M, g, c, template(cache, lv === 0 ? (lead ? 0 : 1) : lead ? 1 : 2), o, warp, scratch);
          }
          hold(M, v0, i0, F, g, plan, rgb);
        }
        levels.push({ err: [0, 0.001, 0.004][lv], geo: M.done() });
      }
      K.replace(P, { levels, film: 1 }, { cut: true, ...(cast ? { cast: true } : {}) });
      stats[Cf.id] = `${live.length}/${fronds.length}`;
    }
    cache.clear();
    K.stat({ fronds: stats, gen: Math.round(performance.now() - t0) });
  },
};

function mean(P, C, G, I, i0, i1, T) {
  let A = 0,
    r = 0,
    gg = 0,
    b = 0,
    l = 0;
  const n = T ? T.length : (i1 - i0) / 3;
  for (let q = 0; q < n; q++) {
    const t = T ? T[q] : i0 + q * 3,
      a = I[t],
      c = I[t + 1],
      d = I[t + 2];
    const ux = P[c * 3] - P[a * 3],
      uy = P[c * 3 + 1] - P[a * 3 + 1],
      uz = P[c * 3 + 2] - P[a * 3 + 2],
      vx = P[d * 3] - P[a * 3],
      vy = P[d * 3 + 1] - P[a * 3 + 1],
      vz = P[d * 3 + 2] - P[a * 3 + 2];
    const w = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 6;
    A += w * 3;
    for (let k = 0; k < 3; k++) {
      const v = I[t + k];
      r += C[v * 4] * w;
      gg += C[v * 4 + 1] * w;
      b += C[v * 4 + 2] * w;
      l += Math.exp(G[v]) * w;
    }
  }
  return [r / A, gg / A, b / A, l / A, A];
}
function hold(M, v0, i0, F, g, plan, rgb) {
  const ref = (F.ref ||= mean(
    g.position,
    g.color,
    g.gain,
    g.index,
    0,
    0,
    plan.flatMap((q) => q.p.T),
  ));
  const m = mean(M.P, M.C, M.G, M.I, i0, M.ni);
  const k = [0, 1, 2].map((j) => clamp(ref[j] / m[j], 0.8, 1.25) * rgb[j]),
    dg = Math.log(ref[3] / m[3]);
  for (let v = v0; v < M.n; v++) {
    M.C[v * 4] *= k[0];
    M.C[v * 4 + 1] *= k[1];
    M.C[v * 4 + 2] *= k[2];
    M.G[v] += dg;
  }
}
