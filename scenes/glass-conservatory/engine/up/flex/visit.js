const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]),
  nrm = (a) => {
    const l = len(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const xf = (M, o, p) => [
  M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2] + M[o + 3],
  M[o + 4] * p[0] + M[o + 5] * p[1] + M[o + 6] * p[2] + M[o + 7],
  M[o + 8] * p[0] + M[o + 9] * p[1] + M[o + 10] * p[2] + M[o + 11],
];

export const VISIT = {
  wash: 5,
  reach: 0.2,
  inertia: 4,
  floret: 6,
  stemMax: 0.0045,
  leafMax: 0.14,
  leafCap: 0.011,
  floretMax: 0.12,
  floretHz: 5.5,
  leafHz: [3, 6],
  zeta: 0.22,
  settle: 0.15,
  drive: 1.5,
  hold: 0.012,
};
const hash = (i) => {
  let h = Math.imul(i + 1, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return (h >>> 8) / 16777216;
};
const soft = (x, m) => (m > 0 ? m * Math.tanh(x / m) : 0);

function addRot(A, ao, r, p, out, q) {
  const th = Math.hypot(r[0], r[1], r[2]);
  if (th < 1e-7) {
    for (let j = 0; j < 12; j++) out[q + j] = A[ao + j];
    return;
  }
  const x = r[0] / th,
    y = r[1] / th,
    z = r[2] / th,
    c = Math.cos(th),
    s = Math.sin(th),
    t = 1 - c;
  const R = [
    t * x * x + c,
    t * x * y - s * z,
    t * x * z + s * y,
    t * x * y + s * z,
    t * y * y + c,
    t * y * z - s * x,
    t * x * z - s * y,
    t * y * z + s * x,
    t * z * z + c,
  ];
  const T = [0, 1, 2].map((i) => p[i] - (R[i * 3] * p[0] + R[i * 3 + 1] * p[1] + R[i * 3 + 2] * p[2]));
  for (let i = 0; i < 12; i += 4) {
    const a = A[ao + i],
      b = A[ao + i + 1],
      d = A[ao + i + 2],
      e = A[ao + i + 3];
    out[q + i] = a * R[0] + b * R[3] + d * R[6];
    out[q + i + 1] = a * R[1] + b * R[4] + d * R[7];
    out[q + i + 2] = a * R[2] + b * R[5] + d * R[8];
    out[q + i + 3] = a * T[0] + b * T[1] + d * T[2] + e;
  }
}

const RHO = 1.2,
  CD = 1.2;

const POS = 0,
  FLAP = 9,
  FEET = 28,
  GRIP = 46,
  VIS = 54;

function fk(B, rot, ro, out) {
  for (let i = 0; i < B.length; i++) {
    const r = [rot[ro + i * 3], rot[ro + i * 3 + 1], rot[ro + i * 3 + 2]],
      p = B[i].parent;
    if (p < 0) addRot(ID, 0, r, B[i].head, out, i * 12);
    else addRot(out, p * 12, r, B[i].head, out, i * 12);
  }
  return out;
}
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export function visitFollow(crt, over = {}) {
  const C = { ...VISIT, ...over },
    plant = crt?.plant,
    perf = crt?.perf,
    B = plant?.bones;
  if (!B?.length || !perf?.rot || !perf.actors?.length || !(perf.frames > 8)) return null;
  const nb = B.length,
    n = perf.frames,
    fps = perf.fps,
    dt = 1 / fps,
    T = perf.actors[0].track,
    PN = T.length / n;
  if (!(PN >= 55) || perf.rot.length < n * nb * 3) return null;
  const mass = perf.metrics?.massKg || 0.0007,
    wing = 0.07,
    disc = Math.PI * wing * wing;
  const pos = [],
    grip = new Float64Array(n),
    beat = new Float64Array(n),
    feet = [];
  for (let f = 0; f < n; f++) {
    const o = f * PN;
    pos.push([T[o + POS], T[o + POS + 1], T[o + POS + 2]]);
    let g = 0;
    const F = [];
    for (let i = 0; i < 6; i++) {
      const w = T[o + GRIP + i];
      g += w;
      if (w > 0.5) F.push([T[o + FEET + i * 3], T[o + FEET + i * 3 + 1], T[o + FEET + i * 3 + 2]]);
    }
    grip[f] = Math.min(1, g / 3);
    feet.push(F);
  }
  const tr = perf.trace?.thrust,
    tf = perf.trace?.fps || fps;
  for (let f = 1; f < n; f++) {
    const o = f * PN,
      vis = T[o + VIS] > 0.5 ? 1 : 0;
    const rate = Math.abs(T[o + FLAP] - T[o - PN + FLAP]) / dt;
    let th = tr?.length ? Math.max(0, tr[Math.min(tr.length - 1, Math.round((f / fps) * tf))]) : 0;
    const est = mass * 9.81 * Math.min(1.5, rate / 40);
    beat[f] = vis * Math.max(th, 0.6 * est);
  }
  const sm = (A, s) => {
    const k = Math.max(1, Math.round(s * fps)),
      O = new Float64Array(n);
    for (let f = 0; f < n; f++) {
      let a = 0,
        c = 0;
      for (let j = Math.max(0, f - k); j <= Math.min(n - 1, f + k); j++) {
        a += A[j];
        c++;
      }
      O[f] = a / c;
    }
    return O;
  };
  const thrust = sm(beat, 0.06);
  const kids = B.map(() => []);
  B.forEach((b, i) => {
    if (b.parent >= 0) kids[b.parent].push(i);
  });
  const rootOf = (i) => {
    while (B[i].parent >= 0) i = B[i].parent;
    return i;
  };
  const sub_ = B.map((b) => ({ m: b.mass || 0, A: b.area || 0 }));
  for (let i = nb - 1; i >= 0; i--)
    if (B[i].parent >= 0) {
      sub_[B[i].parent].m += sub_[i].m;
      sub_[B[i].parent].A += sub_[i].A;
    }
  const stood = new Set();
  let main = -1;
  for (const p of plant.perches || []) {
    let hit = 0;
    for (let f = 0; f < n; f += 3) if (grip[f] > 0.5 && len(sub(pos[f], p.pos)) < (p.radius || 0.04) + 0.05) hit++;
    if (hit > 2 && p.bone >= 0) {
      stood.add(rootOf(p.bone));
      if (main < 0) main = p.bone;
    }
  }
  for (let i = 0; i < nb; i++)
    if (B[i].kind === 'head' || B[i].kind === 'leaf') {
      let hit = 0;
      for (let f = 0; f < n; f += 6) if (grip[f] > 0.5 && feet[f].some((q) => len(sub(q, B[i].tail)) < 0.03)) hit++;
      if (hit > 2) {
        stood.add(rootOf(i));
        if (main < 0) main = i;
      }
    }
  if (main < 0 && plant.perches?.[0]?.bone >= 0) {
    main = plant.perches[0].bone;
    stood.add(rootOf(main));
  }
  const M = new Float32Array(n * nb * 12),
    one = new Float64Array(nb * 12);
  for (let f = 0; f < n; f++) {
    fk(B, perf.rot, f * nb * 3, one);
    M.set(one, f * nb * 12);
  }
  const organs = [],
    owner = new Int32Array(nb).fill(-1);
  const isStem = (i) => B[i].kind === 'stem' || B[i].kind === 'petiole';
  const chainFrom = (i, same) => {
    const ch = [i];
    for (;;) {
      const c = kids[ch[ch.length - 1]].filter(same).sort((a, b) => sub_[b].m - sub_[a].m)[0];
      if (c === undefined) break;
      ch.push(c);
    }
    return ch;
  };
  const add = (kind, ch) => {
    const base = B[ch[0]].head,
      tip = B[ch[ch.length - 1]].tail,
      d = sub(tip, base),
      L = len(d);
    if (L < 0.008) return;
    const o = { kind, ch, base, tip, L, ax: nrm(d), par: B[ch[0]].parent, id: organs.length };
    organs.push(o);
    for (const b of ch) owner[b] = o.id;
  };
  for (let i = 0; i < nb; i++) {
    if (owner[i] !== -1) continue;
    const b = B[i],
      p = b.parent;
    if (b.kind === 'leaf' || b.kind === 'petal')
      add(
        'leaf',
        chainFrom(i, (c) => B[c].kind === b.kind),
      );
    else if (b.kind === 'floret') add('floret', [i]);
    else if (isStem(i) && !stood.has(rootOf(i))) {
      const ch = chainFrom(i, (c) => B[c].kind === 'stem'),
        seg = ch.map((c) => len(sub(B[c].tail, B[c].head))),
        tot = seg.reduce((a, c) => a + c, 0);
      let s = 0,
        acc = 0;
      if (p < 0) while (s < ch.length - 1 && tot - acc > 0.4) acc += seg[s++];
      add('stem', ch.slice(s));
      for (const c of ch) if (owner[c] < 0) owner[c] = -2;
    } else if (b.kind === 'stem' && p >= 0 && owner[p] === -2)
      add(
        'stem',
        chainFrom(i, (c) => B[c].kind === 'stem'),
      );
    else if (isStem(i) && p < 0) {
      for (const c of chainFrom(i, (c) => B[c].kind === 'stem')) owner[c] = -2;
    }
  }
  const G = plant.geometry,
    K = plant.skin,
    nrmOf = organs.map(() => [0, 0, 0]);
  if (G?.normal && K)
    for (let v = 0; v < K.length / 4; v += 2) {
      const o = owner[K[v * 4 + (K[v * 4 + 2] >= 0.5 ? 0 : 1)]];
      if (o < 0 || organs[o].kind !== 'leaf') continue;
      const q = [G.normal[v * 3], G.normal[v * 3 + 1], G.normal[v * 3 + 2]];
      nrmOf[o] = madd(nrmOf[o], q, dot(nrmOf[o], q) < 0 ? -1 : 1);
    }
  const k = Math.max(1, Math.round(fps / 30)),
    S = Math.max(1, Math.round(480 / fps)),
    h = dt / S;
  const accOf = (P) => {
    const A = new Float64Array(n * 3);
    for (let f = k; f < n - k; f++)
      for (let i = 0; i < 3; i++)
        A[f * 3 + i] = (P[(f + k) * 3 + i] - 2 * P[f * 3 + i] + P[(f - k) * 3 + i]) / (k * dt) ** 2;
    return A;
  };
  const trackOf = (b, p) => {
    const P = new Float64Array(n * 3);
    for (let f = 0; f < n; f++) P.set(b < 0 ? p : xf(M, (f * nb + b) * 12, p), f * 3);
    return P;
  };
  const rot = Float32Array.from(perf.rot),
    stat = { stem: [], leaf: [], floret: [] };
  const fade = (f) => Math.min(1, (n - 1 - f) / (0.4 * fps));
  let last = -1;
  for (let f = 0; f < n; f++) if (grip[f] > 0.3) last = f;
  const gone = (f) => (last < 0 ? 0 : Math.min(1, Math.max(0, (f - last) / (0.3 * fps))));
  for (const o of organs) {
    const b0 = B[o.ch[0]],
      r1 = hash(o.ch[0] * 3 + 1),
      r2 = hash(o.ch[0] * 5 + 2);
    let e1 = o.kind === 'leaf' && len(nrmOf[o.id]) > 0 ? nrmOf[o.id] : Math.abs(o.ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    e1 = madd(e1, o.ax, -dot(e1, o.ax));
    if (len(e1) < 1e-3) e1 = cross(o.ax, [0, 0, 1]);
    e1 = nrm(e1);
    const e2 = cross(o.ax, e1);
    const c = madd(o.base, o.ax, 0.7 * o.L);
    let hz,
      lim,
      gI,
      gW,
      m,
      A,
      flat = 1;
    if (o.kind === 'stem') {
      hz = Math.min(3.5, Math.max(1.8, b0.hz || 2.5)) * (0.9 + 0.2 * r1);
      lim = C.stemMax * Math.min(1, o.L / 0.25);
      gI = 1;
      gW = C.wash;
      A = 0.5 * sub_[o.ch[0]].A;
      m = Math.max(0.001, 0.35 * sub_[o.ch[0]].m);
    } else if (o.kind === 'leaf') {
      hz = Math.min(C.leafHz[1], Math.max(C.leafHz[0], (b0.hz || 6) * 0.75)) * (0.85 + 0.3 * r1);
      lim = Math.min(C.leafCap, C.leafMax * o.L);
      gI = C.inertia;
      gW = C.wash;
      A = sub_[o.ch[0]].A;
      m = Math.max(5e-5, 0.3 * sub_[o.ch[0]].m);
      flat = 0.35;
    } else {
      hz = C.floretHz * (0.8 + 0.4 * r1);
      lim = C.floretMax * o.L;
      gI = C.floret;
      gW = 0.3 * C.wash;
      A = b0.area || 4e-4;
      m = Math.max(5e-5, 0.5 * (b0.mass || 1e-4));
    }
    const w = 6.2832 * hz,
      z = C.zeta * (0.85 + 0.3 * r2);
    const P = trackOf(o.par, c);
    let up = o.par;
    while (up >= 0 && owner[up] < 0) up = B[up].parent;
    const U = up >= 0 ? organs[owner[up]] : null;
    if (U?.D) {
      const s = Math.min(1.2, Math.max(0, dot(sub(o.base, U.base), U.ax)) / U.L);
      for (let i = 0; i < n * 3; i++) P[i] += U.D[i] * s;
    }
    const acc = accOf(P);
    let out = [0, 0, 0];
    if (o.kind === 'floret' && o.par >= 0) {
      const hd = nrm(sub(B[o.par].tail, B[o.par].head));
      out = madd(o.ax, hd, -dot(o.ax, hd));
      o.hd = hd;
    }
    o.D = new Float64Array(n * 3);
    let x = 0,
      v = 0,
      y = 0,
      u = 0,
      pk = 0;
    const X = new Float64Array(n),
      Y = new Float64Array(n);
    let keep = null;
    if (o.kind !== 'stem') {
      keep = new Float64Array(n).fill(1);
      for (let f = 0; f < n; f++) {
        if (!feet[f].length) continue;
        const ob = (f * nb + o.ch[o.ch.length - 1]) * 12,
          t = xf(M, ob, o.tip),
          m2 = xf(M, ob, c);
        let d = 1;
        for (const q of feet[f]) d = Math.min(d, len(sub(q, t)), o.kind === 'leaf' ? len(sub(q, m2)) : 1);
        keep[f] = Math.min(1, Math.max(o.kind === 'leaf' ? 0 : 0.15, (d - C.hold) / 0.015));
      }
      keep = sm(keep, 0.06);
    }
    for (let f = 1; f < n; f++) {
      const d0 = len(sub(c, pos[f])),
        g = Math.max(0, f - Math.round(Math.min(0.3, d0 / 0.8) * fps));
      let F = [0, 0, 0];
      const th = thrust[g];
      if (th > 1e-6) {
        const rel = sub(c, pos[g]),
          U0 = Math.sqrt(th / (2 * RHO * disc)),
          hor = Math.hypot(rel[0], rel[2]),
          below = -rel[1];
        const rad = C.reach + 0.5 * Math.max(0, below),
          fall =
            Math.exp(-((hor / rad) ** 2)) * (below < 0 ? Math.exp(-((below / 0.06) ** 2)) : Math.exp(-below / 0.35));
        if (fall > 0.01) {
          const sp = Math.min(1, hor / C.reach),
            dir = nrm([(rel[0] / (hor || 1)) * sp, -1 + 0.6 * sp, (rel[2] / (hor || 1)) * sp]),
            q = ((0.5 * RHO * CD * U0 * U0 * fall * A) / m) * gW;
          F = dir.map((e) => e * q);
        }
      }
      let L3 = [0, 1, 2].map((i) => F[i] - gI * acc[f * 3 + i]);
      if (o.kind === 'floret') {
        const a = dot([acc[f * 3], acc[f * 3 + 1], acc[f * 3 + 2]], o.hd);
        L3 = madd(L3, out, gI * 1.5 * a);
      }
      let l1 = dot(L3, e1),
        l2 = dot(L3, e2) * flat;
      const lm = Math.hypot(l1, l2);
      if (lm > 1e-9) {
        const q = soft(lm, C.drive * lim * w * w) / lm;
        l1 *= q;
        l2 *= q;
      }
      const dz = 1 + h * 2 * (z + C.settle * gone(f)) * w;
      for (let i = 0; i < S; i++) {
        v = (v + h * (l1 - w * w * x)) / dz;
        x += v * h;
        u = (u + h * (l2 - w * w * y)) / dz;
        y += u * h;
      }
      const kk = (keep ? keep[f] : 1) * fade(f);
      X[f] = x * kk;
      Y[f] = y * kk;
      pk = Math.max(pk, Math.hypot(X[f], Y[f]));
    }
    const sc = lim > 0 ? (pk > lim ? lim / pk : 1) : 0;
    pk *= sc;
    for (let f = 1; f < n; f++) {
      X[f] *= sc;
      Y[f] *= sc;
      for (let i = 0; i < 3; i++) o.D[f * 3 + i] = e1[i] * X[f] + e2[i] * Y[f];
    }
    if (pk < 0.0004) continue;
    stat[o.kind].push(pk);
    let reach = 0;
    const wt = o.ch.map((b, i) => {
      const s = (i + 1) / o.ch.length,
        q = o.kind === 'stem' ? 0.5 + s : 1;
      reach += q * Math.max(0.15 * o.L, dot(sub(o.tip, B[b].head), o.ax));
      return q;
    });
    const h1 = cross(o.ax, e1),
      h2 = cross(o.ax, e2);
    o.ch.forEach((b, i) => {
      for (let f = 1; f < n; f++) {
        const a = (wt[i] * X[f]) / reach,
          c2 = (wt[i] * Y[f]) / reach,
          q = (f * nb + b) * 3;
        for (let j = 0; j < 3; j++) rot[q + j] += h1[j] * a + h2[j] * c2;
      }
    });
  }
  const sum = (a) =>
    a.length
      ? {
          n: a.length,
          peakMm: +(Math.max(...a) * 1000).toFixed(1),
          medianMm: +(a.sort((p, q) => p - q)[a.length >> 1] * 1000).toFixed(1),
        }
      : { n: 0 };
  return { rot, report: { stems: sum(stat.stem), leaves: sum(stat.leaf), florets: sum(stat.floret) } };
}
