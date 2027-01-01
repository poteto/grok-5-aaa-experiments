import { H, STRIDE } from './corals/site.js';
import { SPECIES } from './corals/species.js';
import { Rng, hash, noise, clamp } from './corals/util.js';
import { SKEL } from './material/coral/palette.js';
import { fromU } from './material/coral/stand.js';
import { stands } from './grown/plan.js';

export const PIGS = {
  on: true,
  gain: 0.225,
  spread: 1.2,
  value: 1.1,
  du: 0.3,
  dv: -0.3,
  group: 1.1,
  patch: 0.95,
  top: 0.45,
  wallTip: 0.3,
  wall: 0.8,
  wallC: 1.3,
  wallGap: 0.85,
  apart: 3.5,
  keep: 1.5,
  jit: 0.06,
  ljit: 0.1,
  own: 0.2,
  tipL: 1.0,
  tipK: 1.0,
  plate: 0.8,
  rim: 0.6,
  fall: 0.2,
  drift: 0.8,
  shade: 0.15,
  acc: 1.0,
  giant: 1.0,
};

export const STORE = 0.45;

export const TABLE = [
  ['russet', 1.8, [2.5, -1.45, 0.85], [2.3, -1.65, 1.3, 0.8]],
  ['chocolate', 2.1, [2.05, -1.1, 0.66], [1.8, -1.3, 1.75, 1.0]],
  ['ochre', 2.2, [1.85, -2.3, 1.22], [1.7, -2.1, 1.3, 0.8]],
  ['olive', 1.5, [1.1, -1.95, 0.95], [1.2, -1.85, 1.4, 0.85]],
  ['khaki', 1.0, [1.2, -1.2, 1.25], [1.2, -1.3, 1.2, 0.7]],
  ['tan', 0.8, [1.6, -1.5, 1.05], [1.5, -1.55, 1.35, 0.8]],
  ['mauve', 0.35, [1.3, -0.4, 0.85], [1.3, -0.45, 1.4, 0.9]],
];

const LEAN = {
  1: [1.1, 1.1, 1.1, 1.1, 1.0, 1.0, 1.3],
  2: [1.0, 2.4, 0.6, 1.8, 0.1, 0.5, 0],
  3: [1.0, 1.3, 1.0, 1.1, 0.8, 1.2, 0],
  4: [1.2, 1.2, 1.3, 0.8, 0.8, 1.0, 0],
  5: [1.1, 0.8, 1.2, 0.9, 1.0, 1.3, 0],
};

const GLEAN = [1.0, 0.4, 1.4, 1.3, 0.5, 1.2, 0];

const LLEAN = {
  1: [1.6, 0.2, 1.8, 1.2, 0.8, 1.0, 0],
  2: [0.8, 3.0, 0.1, 2.0, 0, 0.1, 0],
  5: [1.0, 0.8, 2.0, 1.6, 0.3, 1.2, 0],
};

const RARE = { 6: [0.06, 0.25] };
const BRANCH = { branch: 1, hispid: 1, corymb: 1, bush: 1 };
const GRP = { branch: 1, hispid: 1, corymb: 1, bush: 1, table: 5, column: 2, massive: 2, crust: 3, shelf: 4, whorl: 4 };
const FORMV = { crust: 0.8, bush: 1.05, massive: 0.8, column: 0.85, whorl: 0.9 };

const lum = (c) => Math.max(1e-4, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
const get = (R, o) => [SKEL[0] * Math.exp(-R[o]), SKEL[1] * Math.exp(-R[o + 1]), SKEL[2] * Math.exp(-R[o + 2])];
function put(R, o, c) {
  let x = c[0] * STORE,
    y = c[1] * STORE,
    z = c[2] * STORE;
  const top = Math.max(x / SKEL[0], y / SKEL[1], z / SKEL[2]) / 0.95;
  if (top > 1) {
    x /= top;
    y /= top;
    z /= top;
  }
  R[o] = -Math.log(clamp(x / SKEL[0], 0.008, 0.95));
  R[o + 1] = -Math.log(clamp(y / SKEL[1], 0.008, 0.95));
  R[o + 2] = -Math.log(clamp(z / SKEL[2], 0.008, 0.95));
}

function cellLists(pts, S) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pts.length; i += 3)
    for (let a = 0; a < 3; a++) {
      const c = Math.floor(pts[i + a] / S);
      if (c < lo[a]) lo[a] = c;
      if (c > hi[a]) hi[a] = c;
    }
  const nx = pts.length ? hi[0] - lo[0] + 3 : 0,
    ny = pts.length ? hi[1] - lo[1] + 3 : 0,
    nz = pts.length ? hi[2] - lo[2] + 3 : 0;
  if (!(nx * ny * nz < 4e6) || pts.some((v) => !Number.isFinite(v))) {
    const m = new Map(),
      k = (i, j, l) => ((i + 512) * 1024 + j + 512) * 1024 + l + 512;
    return {
      get: (i, j, l) => m.get(k(i, j, l)),
      add: (i, j, l, v) => {
        const q = k(i, j, l);
        let L = m.get(q);
        if (!L) m.set(q, (L = []));
        L.push(v);
      },
    };
  }
  const A = new Array(nx * ny * nz).fill(undefined),
    x0 = lo[0] - 1,
    y0 = lo[1] - 1,
    z0 = lo[2] - 1;
  return {
    get: (i, j, l) => A[((i - x0) * ny + (j - y0)) * nz + (l - z0)],
    add: (i, j, l, v) => {
      const q = ((i - x0) * ny + (j - y0)) * nz + (l - z0);
      (A[q] ||= []).push(v);
    },
  };
}
const pickF = (rng, w) => {
  let t = 0;
  for (const e of w) t += e;
  let q = rng.next() * t,
    c = 0;
  while (c < w.length - 1 && (q -= w[c]) > 0) c++;
  return c;
};
const cellOf = (x, y, z, s) => {
  const w = 0.5 * noise(x * 0.9, y * 0.9, z * 0.9);
  return hash(Math.floor(x / s + w), Math.floor(y / s - w), Math.floor(z / s + w));
};

export function paintStands(
  recs,
  D,
  n,
  count0,
  count,
  o = PIGS,
  morph = null,
  kinOf = null,
  table = TABLE,
  wall0 = count,
) {
  if (!o.on) return;
  o = { ...PIGS, ...o };
  let W = 0;
  const C = [0, 0, 0];
  for (const t of table) {
    W += t[1];
    C[0] += t[1] * t[2][0];
    C[1] += t[1] * t[2][1];
    C[2] += t[1] * Math.log(t[2][2]);
  }
  for (let k = 0; k < 3; k++) C[k] /= W;
  const clusters = new Map(),
    of = new Array(count);
  const kin = stands(D, count).id;
  const patchOf = new Int32Array(count);
  if (o.patch > 0) {
    const idx = [],
      pc = 2;
    for (let i = 0; i < count; i++) {
      const b = i * STRIDE,
        r = i * 32;
      if ((i >= n && i < count0) || !(recs[r + 9] > 0) || !(recs[r + 3] > 0)) continue;
      const cl = D[b + H.clone];
      if (i < n ? cl >= 400000 : cl >= 4500000) continue;
      idx.push(i);
    }
    const size = (i) => D[i * STRIDE + H.R] || recs[i * 32 + 3];
    idx.sort((p, q) => size(q) - size(p) || p - q);
    let np = 0;
    const pts = new Float64Array(idx.length * 3);
    idx.forEach((i, k) => {
      pts[k * 3] = recs[i * 32];
      pts[k * 3 + 1] = recs[i * 32 + 1];
      pts[k * 3 + 2] = recs[i * 32 + 2];
    });
    const pb = cellLists(pts, pc);
    for (const i of idx) {
      const r = i * 32,
        x = recs[r],
        y = recs[r + 1],
        z = recs[r + 2],
        g = GRP[SPECIES[D[i * STRIDE + H.sp]].form] || 2,
        R = size(i);
      const ci = Math.floor(x / pc),
        cj = Math.floor(y / pc),
        ck = Math.floor(z / pc);
      let best = 0,
        bd = 1e9;
      if (g === 1 || g === 3 || (g === 2 && R < 0.3))
        for (let a = -1; a <= 1; a++)
          for (let b = -1; b <= 1; b++)
            for (let c = -1; c <= 1; c++) {
              const l = pb.get(ci + a, cj + b, ck + c);
              if (!l) continue;
              for (let m = 0; m < l.length; m++) {
                const q = l[m];
                if (q.g !== (g === 2 ? 2 : 1)) continue;
                const dx = q.x - x,
                  dy = q.y - y,
                  dz = q.z - z,
                  lim = Math.min(q.reach, bd);
                if (dx * dx + dy * dy + dz * dz > lim * lim * 1.0001) continue;
                const d = Math.hypot(dx, dy, dz);
                if (d < q.reach && d < bd) {
                  bd = d;
                  best = q.id;
                }
              }
            }
      if (!best) {
        best = ++np;
        if (g <= 3 && g !== 3)
          pb.add(ci, cj, ck, {
            id: best,
            x,
            y,
            z,
            g,
            reach: g === 2 ? Math.max(0.5, R + 0.25) : o.patch * (0.8 + 0.45 * ((hash(i, 5, 91) & 255) / 255)),
          });
      }
      patchOf[i] = best;
    }
  }
  let lsum = 0,
    ln = 0;
  for (let i = 0; i < count; i++) {
    const b = i * STRIDE,
      r = i * 32;
    if (!(recs[r + 9] > 0) || !(recs[r + 3] > 0)) continue;
    const F = SPECIES[D[b + H.sp]],
      giant = i >= n && i < count0,
      cl = D[b + H.clone],
      grp = GRP[F.form] || 2;
    const x = recs[r],
      y = recs[r + 1],
      z = recs[r + 2];
    const mine = kinOf ? kinOf(i) : 0;
    let key;
    const lead = giant ? mine >= 20000 && (mine - 20000) % 8 !== 0 : i < n && cl >= 400000 && cl < 500000;
    if (giant) key = mine >= 20000 ? hash(mine, 4, 77) : hash(D[b + H.seed], 1, 77);
    else if (i < n ? cl >= 400000 : cl >= 4500000) key = hash(cl, 2, 5);
    else if (patchOf[i]) key = hash(patchOf[i], 31, 3);
    else if (mine) key = hash(mine, 21, 3);
    else if (grp === 2 || grp === 4 || grp === 5) key = hash(D[b + H.seed], i, 8);
    else if (i >= count0 && cl) key = hash(cl, grp, 6);
    else if (cl) key = hash(kin[i], cellOf(x, y, z, o.group), 9);
    else key = hash(cellOf(x, y, z, o.group), grp, 11);
    let G = clusters.get(key);
    if (!G) clusters.set(key, (G = { key, x: 0, y: 0, z: 0, a: 0, giant, grp, lead, pick: -1, y0: 1e9, y1: -1e9 }));
    const a = Math.min(lead && giant ? 1 : 4, recs[r + 3] ** 2) + 0.02;
    G.x += x * a;
    G.y += y * a;
    G.z += z * a;
    G.a += a;
    of[i] = G;
    G.y0 = Math.min(G.y0, y);
    G.y1 = Math.max(G.y1, y);
    if (i < n && (i & 3) === 0) {
      lsum += Math.log(lum(get(recs, r + 8)));
      ln++;
    }
  }
  const L0m = Math.exp(lsum / Math.max(1, ln));
  const list = [...clusters.values()].sort((p, q) => q.a - p.a || p.key - q.key);
  const S = 2.8,
    mid = new Float64Array(list.length * 3);
  list.forEach((G, k) => {
    mid[k * 3] = G.x / G.a;
    mid[k * 3 + 1] = G.y / G.a;
    mid[k * 3 + 2] = G.z / G.a;
  });
  const bins = cellLists(mid, S);
  const like = table.map((p) =>
    table.map((q) =>
      p === q
        ? 1
        : Math.exp(
            -(
              ((p[2][0] - q[2][0]) / 0.5) ** 2 +
              ((p[2][1] - q[2][1]) / 0.45) ** 2 +
              (Math.log(p[2][2] / q[2][2]) / 0.3) ** 2
            ),
          ) * 0.7,
    ),
  );
  const used = [0, 1, 2, 3].map(() => new Float64Array(table.length)),
    tot = [0, 0, 0, 0];
  const pen = new Float64Array(table.length);
  for (const G of list) {
    G.x /= G.a;
    G.y /= G.a;
    G.z /= G.a;
    const rng = new Rng(hash(G.key, 71, 3));
    pen.fill(0);
    const ci = Math.floor(G.x / S),
      cj = Math.floor(G.y / S),
      ck = Math.floor(G.z / S);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const l = bins.get(ci + i, cj + j, ck + k);
          if (!l) continue;
          for (let m = 0; m < l.length; m++) {
            const Q = l[m];
            const dx = Q.x - G.x,
              dy = Q.y - G.y,
              dz = Q.z - G.z;
            if (dx * dx + dy * dy + dz * dz > S * S * 1.0001) continue;
            const d = Math.hypot(dx, dy, dz);
            if (d >= S) continue;
            const e = (1 - d / S) * Math.min(2, 0.7 + Q.a);
            for (let c = 0; c < table.length; c++) pen[c] += e * like[Q.pick][c];
          }
        }
    const u0 = G.lead ? 3 : G.giant ? 1 : G.grp === 2 ? 2 : 0,
      lean = G.lead && LLEAN[G.grp] ? LLEAN[G.grp] : G.giant ? GLEAN : LEAN[G.grp],
      base = table.map((t, c) => t[1] * (lean[c] ?? 1) * (RARE[c] && (G.a < RARE[c][0] || G.a > RARE[c][1]) ? 0 : 1));
    let bw = 0;
    for (const e of base) bw += e;
    const w = base.map((e, c) => {
      const want = (e / bw) * (tot[u0] + G.a),
        have = used[u0][c] + G.a * 0.5;
      return (e * clamp((want + G.a * 0.5) / have, 0.3, 3) ** o.keep) / (1 + o.apart * pen[c]) ** 1.5;
    });
    G.pick = pickF(rng, w);
    used[u0][G.pick] += G.a;
    tot[u0] += G.a;
    G.ju = rng.gauss() * o.jit;
    G.jv = rng.gauss() * o.jit * 1.3;
    G.jl = rng.gauss() * o.ljit;
    bins.add(ci, cj, ck, G);
  }
  for (let i = 0; i < count; i++) {
    const G = of[i];
    if (!G) continue;
    const r = i * 32,
      form = SPECIES[D[i * STRIDE + H.sp]].form,
      [, , B, T] = table[G.pick];
    const rng = new Rng(hash(D[i * STRIDE + H.seed], i, 13));
    const L0 = lum(get(recs, r + 8)),
      La = clamp(lum(get(recs, r + 12)) / L0, 0.7, 1.25);
    const part = G.giant && kinOf ? kinOf(i) : 0,
      pr = part ? new Rng(hash(part, 5, 77)) : null,
      dk = part ? o.drift : 0.6,
      jr = pr || rng;
    const onWall = i >= wall0;
    let u = C[0] + (B[0] - C[0]) * o.spread + o.du + G.ju + jr.gauss() * o.jit * dk,
      v = C[1] + (B[1] - C[1]) * o.spread + o.dv + G.jv + jr.gauss() * o.jit * 1.3 * dk;
    if (onWall) {
      u *= o.wallC;
      v *= o.wallC;
    }
    let lv =
      C[2] +
      (Math.log(B[2]) - C[2]) * o.value +
      G.jl +
      jr.gauss() * o.ljit * dk +
      o.own * clamp(Math.log(L0 / L0m), -0.6, 0.6);
    const span = G.y1 - G.y0;
    if (G.giant && span > 0.3)
      lv += o.fall * clamp(((recs[r + 1] - G.y0) / span) * 2 - 1, -1, 1) * Math.min(1, span / 1.2);
    const tone = Math.exp(clamp(lv, -0.9, o.top)),
      plate = form === 'table' || form === 'shelf';
    const L =
      o.gain *
      tone *
      (plate ? o.plate : FORMV[form] || 1) *
      (G.giant && !G.lead ? o.giant : 1) *
      (onWall ? (BRANCH[form] ? o.wall : Math.sqrt(o.wall)) : 1);
    put(recs, r + 8, fromU(u, v, L));
    put(recs, r + 12, fromU(u + 0.12 * o.acc, v + (T[1] - B[1]) * 0.3 * o.acc, L * La));
    recs[r + 20] = recs[r + 8];
    recs[r + 21] = recs[r + 9];
    recs[r + 22] = recs[r + 10];
    recs[r + 7] *= clamp(1 + (tone - 1) * o.shade, 0.85, 1.15);
    const tu = onWall ? u : C[0] + (T[0] - C[0]) * o.spread + o.du + G.ju * 0.5,
      tv = onWall ? v : C[1] + (T[1] - C[1]) * o.spread + o.dv + G.jv * 0.5;
    const tl = L * (1 + (T[2] - 1) * o.tipL * (plate ? o.rim : BRANCH[form] ? 1 : 0.5) * (onWall ? 0.5 : 1));
    recs.set(fromU(tu, tv, Math.min(tl, 0.75)), r + 16);
    if (plate) {
      recs[r + 11] *= o.rim;
      recs[r + 23] *= o.rim;
      recs[r + 26] *= o.rim;
    } else if (BRANCH[form]) {
      const tk = T[3] * o.tipK;
      recs[r + 11] *= tk;
      recs[r + 23] *= tk;
    }
    if (onWall) {
      recs[r + 11] *= o.wallTip;
      recs[r + 23] *= o.wallTip;
      recs[r + 26] *= 0.5;
      recs[r + 7] *= o.wallGap;
    }
    if (morph) {
      morph[i * 4] = 1 / STORE;
      morph[i * 4 + 1] = plate ? 4 : 0;
      morph[i * 4 + 2] = onWall ? 1 : 0;
    }
  }
}
