import * as W from '../../layout.js';
import { PAD } from './wgsl.js';
import { bendAt, FAM } from '../field.js';

const WL = W.L?.water ?? -0.22;
const isPetal = (E, v) => E[v * 4] === 4 && Math.abs(E[v * 4 + 1] - 0.3) < 2e-3 && E[v * 4 + 2] < 32;
const rnd = (i) => {
  let h = Math.imul(i + 1, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const quant = (x, n) => Math.round(clamp(x) * n);

function pieces(I, n, mark) {
  const U = new Int32Array(n);
  for (let v = 0; v < n; v++) U[v] = v;
  const find = (a) => {
    while (U[a] !== a) {
      U[a] = U[U[a]];
      a = U[a];
    }
    return a;
  };
  const join = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) U[Math.max(a, b)] = Math.min(a, b);
  };
  const used = new Uint8Array(n);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t];
    if (!mark[a]) continue;
    const b = I[t + 1],
      c = I[t + 2];
    if (!mark[b] || !mark[c]) continue;
    join(a, b);
    join(a, c);
    used[a] = used[b] = used[c] = 1;
  }
  const G = new Map();
  for (let v = 0; v < n; v++)
    if (used[v]) {
      const r = find(v);
      let g = G.get(r);
      if (!g) G.set(r, (g = []));
      g.push(v);
    }
  return [...G.values()];
}

function readPads(g) {
  const P = g.position,
    U = g.uv,
    E = g.extra,
    n = P.length / 3,
    mark = new Uint8Array(n).fill(1);
  const pads = [],
    stalks = [],
    byKey = new Map();
  for (const G of pieces(g.index, n, mark)) {
    const v = G[0];
    if (E[v * 4] > 7.93) {
      let top = G[0];
      for (const k of G) if (P[k * 3 + 1] > P[top * 3 + 1]) top = k;
      stalks.push({ G, x: P[top * 3], z: P[top * 3 + 2] });
      continue;
    }
    const key = E[v * 4 + 1] + ',' + E[v * 4];
    let list = byKey.get(key);
    if (!list) byKey.set(key, (list = []));
    let p = list.find((p) => Math.hypot(p.x - P[v * 3], p.z - P[v * 3 + 2]) < 0.45);
    if (!p) {
      p = { x: P[v * 3], z: P[v * 3 + 2], G: [], c: -1, raised: (Math.round(-E[v * 4 + 1] - 2) >> 11) & 1 };
      list.push(p);
      pads.push(p);
    }
    for (const k of G) {
      p.G.push(k);
      if (U[k * 2] === 0 && U[k * 2 + 1] === 0) p.c = k;
    }
  }
  for (const p of pads) {
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (const k of p.G) {
      const x = P[k * 3],
        z = P[k * 3 + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    p.x = (x0 + x1) / 2;
    p.z = (z0 + z1) / 2;
    p.R = (x1 - x0 + z1 - z0) / 4;
  }
  return { pads: pads.filter((p) => p.R > 0.01), stalks };
}

function readFlowers(parts, box) {
  const bits = [];
  for (const p of parts) {
    const g = p.geometry;
    if (
      p.mat !== 'leaf' ||
      p.material ||
      p.instances ||
      p.far ||
      p.rig ||
      p.skin ||
      p.dynamic ||
      p.hrLily === 'new' ||
      !g?.index ||
      !g.extra ||
      g.skin
    )
      continue;
    if (/^(phys|crt|sim)-/.test(p.name || '')) continue;
    const P = g.position,
      E = g.extra,
      n = P.length / 3;
    let mark = null;
    for (let v = 0; v < n; v++) {
      if (E[v * 4] !== 4) continue;
      const x = P[v * 3],
        y = P[v * 3 + 1],
        z = P[v * 3 + 2];
      if (
        y > WL + 0.3 ||
        x < box[0] ||
        x > box[2] ||
        z < box[1] ||
        z > box[3] ||
        !isPetal(E, v) ||
        W.poolSD(x, z) >= 0.2
      )
        continue;
      (mark ||= new Uint8Array(n))[v] = 1;
    }
    if (!mark) continue;
    for (const G of pieces(g.index, n, mark)) {
      if (G.length < 4) continue;
      let x = 0,
        z = 0,
        lo = 1e9;
      for (const k of G) {
        x += P[k * 3];
        z += P[k * 3 + 2];
        lo = Math.min(lo, P[k * 3 + 1]);
      }
      const tr = E[G[0] * 4 + 3];
      bits.push({
        p,
        G,
        x: x / G.length,
        z: z / G.length,
        lo: lo - WL,
        head: (Math.abs(tr - 0.35) < 2e-3 && G.length >= 30) || (Math.abs(tr - 0.3) < 2e-3 && G.length === 108),
      });
    }
  }
  const flowers = bits.filter((b) => b.head).map((b) => ({ x: b.x, z: b.z, lo: b.lo, R: 0.04, bits: [b] }));
  for (const b of bits) {
    if (b.head) continue;
    let best = null,
      bd = 0.3;
    for (const f of flowers) {
      const d = Math.hypot(f.x - b.x, f.z - b.z);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    if (!best) {
      best = { x: b.x, z: b.z, lo: b.lo, R: 0.04, bits: [] };
      flowers.push(best);
    }
    best.bits.push(b);
    best.lo = Math.min(best.lo, b.lo);
    best.R = Math.max(best.R, Math.min(0.14, Math.hypot(best.x - b.x, best.z - b.z) + 0.04));
  }
  return flowers;
}

export function floatLilies(parts, shaped = false) {
  const src = parts.find((p) => p.name === 'hrlily-pads' && p.geometry?.wind && p.geometry.extra);
  if (!src) return { parts, stats: null };
  const g = src.geometry,
    { pads, stalks } = readPads(g);
  if (!pads.length) return { parts, stats: null };
  const box = [1e9, 1e9, -1e9, -1e9];
  for (const p of pads) {
    box[0] = Math.min(box[0], p.x - 0.8);
    box[1] = Math.min(box[1], p.z - 0.8);
    box[2] = Math.max(box[2], p.x + 0.8);
    box[3] = Math.max(box[3], p.z + 0.8);
  }
  const flowers = readFlowers(parts, box);
  const all = [...pads, ...flowers];
  all.forEach((p, i) => {
    p.i = i;
    p.up = i;
  });
  const find = (a) => {
    while (all[a].up !== a) a = all[a].up = all[all[a].up].up;
    return a;
  };
  const size = all.map(() => 1),
    pairs = [];
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i],
        b = all[j];
      const gap = Math.hypot(a.x - b.x, a.z - b.z) - a.R - b.R;
      if (gap < 0.12) pairs.push({ a, b, gap });
    }
  pairs.sort((p, q) => p.gap - q.gap);
  for (const { a, b, gap } of pairs) {
    if (gap > 0.004) break;
    const i = find(a.i),
      j = find(b.i);
    if (i === j) continue;
    const fl = a.bits || b.bits,
      deep = -gap / Math.min(a.R, b.R);
    if (fl ? (a.bits && b.bits) || gap > -0.03 : deep < 0.35 || size[i] + size[j] > 5) continue;
    all[j].up = i;
    size[i] += size[j];
  }
  const bodies = new Map();
  for (const p of all) {
    const r = find(p.i);
    let B = bodies.get(r);
    if (!B) bodies.set(r, (B = { m: [], room: 1, id: bodies.size }));
    B.m.push(p);
    p.B = B;
  }
  for (const { a, b, gap } of pairs)
    if (a.B !== b.B) {
      a.B.room = Math.min(a.B.room, gap);
      b.B.room = Math.min(b.B.room, gap);
    }
  let big = 0;
  const S = [0, 0, 0, 0];
  for (const B of bodies.values()) {
    let x = 0,
      z = 0,
      s = 0;
    for (const p of B.m) {
      const w = p.R * p.R;
      x += p.x * w;
      z += p.z * w;
      s += w;
    }
    B.x = x / s;
    B.z = z / s;
    B.R = 0;
    for (const p of B.m) B.R = Math.max(B.R, Math.hypot(p.x - B.x, p.z - B.z) + p.R);
    big = Math.max(big, B.m.length);
    let shore = 1;
    for (const p of B.m) shore = Math.min(shore, -W.poolSD(p.x, p.z) - p.R);
    const h = rnd(B.id * 7 + 3),
      h2 = rnd(B.id * 13 + 5);
    let crowd = 0;
    for (const p of all) if (p.B !== B && Math.hypot(p.x - B.x, p.z - B.z) < B.R + p.R + 0.15) crowd++;
    const free = clamp(1 - crowd / 8),
      heavy = clamp(0.18 / B.R, 0.6, 1.15);
    const shared = 0.5 + 0.5 * Math.sin(B.x * 2.3 + 1.0) * Math.sin(B.z * 1.9 + 0.4);
    const travel = Math.min(
      clamp((0.018 + 0.012 * free) * heavy * (0.85 + 0.2 * shared + 0.15 * h), 0.015, 0.03),
      Math.max(0.012, shore * 0.6 + 0.02),
    );
    let reach = travel;
    if (!shaped) {
      let peak = 0;
      for (let t = 0; t < (W.DURATION || 25); t += 0.25) {
        bendAt(B.x, WL, B.z, t, FAM.pad, S);
        peak = Math.max(peak, Math.hypot(S[0], S[2]));
      }
      reach = travel / clamp(peak, 0.5, 1.3);
    }
    const touch = clamp(1 + B.room / 0.06);
    const rock = clamp(0.0022 / B.R, 0.006, 0.016) * (0.8 + 0.3 * h2) * (0.7 + 0.3 * touch);
    const turn = clamp(clamp(0.014 / B.R, 0.06, 0.1) * (0.8 + 0.4 * h2) * (0.8 + 0.2 * touch), 0.05, 0.11);
    B.y =
      Math.round(clamp((B.x - PAD.x0) / PAD.step, 0, 4095)) +
      4096 * Math.round(clamp((B.z - PAD.z0) / PAD.step, 0, 4095));
    B.w =
      8 +
      (Math.floor(rnd(B.id + 101) * 256) |
        (quant(reach / PAD.travel, 63) << 8) |
        (quant(rock / PAD.rock, 15) << 14) |
        (quant(turn / PAD.turn, 15) << 18));
  }
  const put = (A, v, B, k = 1) => {
    A[v * 4] = PAD.share * Math.max(0.02, k);
    A[v * 4 + 1] = B.y;
    A[v * 4 + 2] = 0;
    A[v * 4 + 3] = B.w;
  };
  const A = g.wind.slice();
  for (const p of pads) for (const v of p.G) put(A, v, p.B);
  for (const s of stalks) {
    let best = null,
      bd = 0.2;
    for (const f of flowers) {
      const d = Math.hypot(f.x - s.x, f.z - s.z);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    if (best) for (const v of s.G) put(A, v, best.B, clamp(1 + (g.position[v * 3 + 1] - WL + 0.02) / 0.12));
  }
  const edits = new Map([[src, A]]);
  for (const f of flowers)
    for (const b of f.bits) {
      let M = edits.get(b.p);
      if (!M)
        edits.set(
          b.p,
          (M = b.p.geometry.wind
            ? b.p.geometry.wind.slice()
            : new Float32Array((b.p.geometry.position.length / 3) * 4)),
        );
      for (const v of b.G) put(M, v, f.B);
    }
  return {
    parts: parts.map((p) => (edits.has(p) ? { ...p, geometry: { ...p.geometry, wind: edits.get(p) } } : p)),
    box,
    stats: { pads: pads.length, flowers: flowers.length, stalks: stalks.length, bodies: bodies.size, largest: big },
  };
}
