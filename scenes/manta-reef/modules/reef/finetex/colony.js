import { MAPS, RIM, MAP_N, SPAN, VOL_N, VOL_TILE } from './macro.js';

export const CW = 40;

export const TONE = {
  value: 1.5,
  hue: 0.65,
  hurt: 1.6,
  young: 1.6,
  calm: 0.4,
  quiet: 0.45,
  wall: 0.8,
  group: 0.7,
  limbK: 0.8,
  clumpK: 1.2,
  clump: 1.5,
  season: 0.4,
  margin: 0.5,
  seen: 0.6,
  deadV: -1.4,
  big: 0.2,
};

const hash = (a, b = 0) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const KEEP = 96;
export function gather(buf, bytes) {
  const n = Math.floor(bytes / 32),
    ab = buf.buffer || buf,
    off = buf.byteOffset || 0;
  const U = new Uint32Array(ab, off, n * 8);
  let top = 0;
  for (let v = 0; v < n; v += 7) {
    const c = U[v * 8 + 7] & 0xffff;
    if (c > top) top = c;
  }
  const M = 65536,
    cnt = new Uint32Array(M);
  for (let v = 0; v < n; v++) cnt[U[v * 8 + 7] & 0xffff]++;
  const at = new Uint32Array(M + 1),
    step = new Float32Array(M);
  for (let c = 0; c < M; c++) {
    const k = Math.min(cnt[c], KEEP);
    at[c + 1] = at[c] + k;
    step[c] = cnt[c] > KEEP ? cnt[c] / KEEP : 1;
  }
  const out = new Uint32Array(at[M] * 8),
    seen = new Uint32Array(M),
    got = new Uint32Array(M);
  for (let v = 0; v < n; v++) {
    const c = U[v * 8 + 7] & 0xffff,
      i = seen[c]++;
    if (got[c] < KEEP && i >= got[c] * step[c]) {
      const o = (at[c] + got[c]++) * 8;
      for (let k = 0; k < 8; k++) out[o + k] = U[v * 8 + k];
    }
  }
  return { out, at, got };
}

function patchField(size, rad, seed) {
  const cells = new Map();
  return (x, y, z) => {
    const i = Math.floor(x / size),
      j = Math.floor(y / size),
      k = Math.floor(z / size),
      key = ((i + 512) * 1024 + j + 512) * 1024 + k + 512;
    let P = cells.get(key);
    if (!P) {
      P = [];
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const I = i + a,
              J = j + b,
              L = k + c,
              h = I * 7919 + J * 104729,
              g = L * 31 + seed * 1000;
            P.push(
              (I + 0.15 + 0.7 * hash(h, g)) * size,
              (J + 0.15 + 0.7 * hash(h, g + 1)) * size,
              (L + 0.15 + 0.7 * hash(h, g + 2)) * size,
              1 / (rad * (0.8 + 0.4 * hash(h, g + 3))),
            );
          }
      cells.set(key, (P = Float32Array.from(P)));
    }
    let best = 9;
    for (let q = 0; q < P.length; q += 4) {
      const dx = x - P[q],
        dy = y - P[q + 1],
        dz = z - P[q + 2],
        d = (dx * dx + dy * dy + dz * dz) * P[q + 3] * P[q + 3];
      if (d < best) best = d;
    }
    return 1 - Math.sqrt(best);
  };
}

const pct = (a, n, q) => {
  const s = a.subarray(0, n).sort();
  return s[Math.min(n - 1, Math.floor(n * q))];
};

function reader(maps) {
  return (l, u, v, wrap, o) => {
    const img = maps[l];
    let x = Math.floor(u * MAP_N),
      y = Math.floor(v * MAP_N);
    if (wrap) {
      x &= MAP_N - 1;
      y &= MAP_N - 1;
    } else {
      x = Math.min(MAP_N - 1, Math.max(0, x));
      y = Math.min(MAP_N - 1, Math.max(0, y));
    }
    const q = (y * MAP_N + x) * 4;
    o[0] = (img[q] / 255 - 0.5) * 2 * SPAN;
    o[1] = (img[q + 1] / 255 - 0.5) * 2.5;
    return o;
  };
}

export function fitColonies(G, recs, LIKE, sun, o = {}, maps = null, vol = null) {
  const K = { ...TONE, ...o };
  const n = recs.length / 32,
    X = recs.extra,
    mean = recs.canopy || {};
  const mv = Math.max(mean.sky || 0.5, 0.05),
    mo = mean.occ || 0.4;
  const rd = maps ? reader(maps) : null,
    r1 = [0, 0],
    r2 = [0, 0];
  const F = new Float32Array(G.out.buffer),
    U = G.out,
    B8 = new Uint8Array(G.out.buffer),
    S8 = new Int8Array(G.out.buffer),
    H16 = new Int16Array(G.out.buffer);
  const out = new Float32Array(Math.max(1, n) * CW);
  const info = new Array(n).fill(null);
  const tmp = new Float32Array(KEEP),
    P = new Float32Array(KEEP * 3),
    Q3 = new Float32Array(KEEP * 3),
    Y = new Float32Array(KEEP),
    BR = new Uint8Array(KEEP);
  const L = norm([sun[0] * 2.2, sun[1] * 0.6 + 0.4, sun[2] * 2.2]);
  const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const hurtAt = patchField(5, K.hurt, 1),
    youngAt = patchField(4.5, K.young, 2);
  for (let c = 0; c < n; c++) {
    const m = G.got[c],
      b = G.at[c];
    if (m < 6) continue;
    let cx = 0,
      cy = 0,
      cz = 0,
      nx = 0,
      ny = 0,
      nz = 0,
      br = 0,
      mode = 0,
      lay7 = 0,
      lay8 = 0,
      dead = 0,
      yMax = 0,
      gap = 0,
      gap2 = 0;
    for (let i = 0; i < m; i++) {
      const v = b + i;
      cx += F[v * 8];
      cy += F[v * 8 + 1];
      cz += F[v * 8 + 2];
      nx += S8[v * 32 + 12];
      ny += S8[v * 32 + 13];
      nz += S8[v * 32 + 14];
      const id = U[v * 8 + 7],
        lay = LIKE[Math.min((id >> 16) & 31, LIKE.length - 1)],
        isB = S8[v * 32 + 15] > 0;
      if (isB) br++;
      else {
        if (lay === 7) lay7++;
        if (lay === 8) lay8++;
      }
      BR[i] = isB ? 1 : 0;
      Y[i] = (id >>> 24) / 255;
      const pk = H16[v * 16 + 9] & 0xffff;
      mode = Math.max(mode, pk >> 13);
      if (B8[v * 32 + 22] > 100) dead++;
      yMax = Math.max(yMax, id >>> 24);
      const ao = B8[v * 32 + 20] / 255;
      let g = sat(ao * 1.1);
      if ((pk >> 12) & 1) {
        const vis = Math.min(2.2, (pk & 63) / 63 / mv),
          w = isB ? 1 : 0.9;
        const pr = Math.max(-1, Math.min(isB ? 1 : 0.5, (mo - B8[v * 32 + 23] / 255) * 5)) * w;
        g += (sat(0.55 * ao + 0.4 * vis + 0.2 * pr) - g) * w;
      }
      gap += g;
      gap2 += g * g;
    }
    cx /= m;
    cy /= m;
    cz /= m;
    gap /= m;
    const gsd = Math.sqrt(Math.max(1e-4, gap2 / m - gap * gap));
    const r = c * 32;
    let A = [recs[r + 4], recs[r + 5], recs[r + 6]];
    const nm = norm([nx, ny, nz]);
    A = Math.hypot(...A) > 0.5 ? norm(A) : Math.hypot(nx, ny, nz) > 1 ? norm([nm[0], nm[1] + 0.5, nm[2]]) : [0, 1, 0];
    const plate = (X && X[c * 8 + 5] > 2) || mode === 1 || lay8 > m * 0.4;
    const limbs = !plate && (br > m * 0.25 || lay7 > m * 0.5);
    let T = [L[0] - A[0] * dot(L, A), L[1] - A[1] * dot(L, A), L[2] - A[2] * dot(L, A)];
    if (Math.hypot(...T) < 0.1) T = cross(A, [0.3, 0.1, 0.9]);
    T = norm(T);
    const tw = (hash(c, 3) - 0.5) * (limbs ? 6.28 : 0.9),
      B0 = cross(A, T);
    T = norm([0, 1, 2].map((k) => T[k] * Math.cos(tw) + B0[k] * Math.sin(tw)));
    const Bv = cross(A, T);
    for (let i = 0; i < m; i++) {
      const v = b + i,
        d = [F[v * 8] - cx, F[v * 8 + 1] - cy, F[v * 8 + 2] - cz];
      P[i * 3] = dot(d, T);
      P[i * 3 + 1] = dot(d, A);
      P[i * 3 + 2] = dot(d, Bv);
      tmp[i] = Math.hypot(P[i * 3], P[i * 3 + 2]);
    }
    const R = Math.max(0.08, pct(tmp, m, 0.95));
    const o4 = c * CW;
    const jit = (hash(c, 5) - 0.5) * 0.5;
    const hurt = hurtAt(cx, cy, cz) + jit > 0 && dead < m * 0.5,
      young = !hurt && youngAt(cx, cy, cz) + jit > 0;
    const act = (hash(c, 8) < K.calm && !hurt && !young ? K.quiet : 1) * (0.55 + 0.45 * sat((R - 0.15) / 0.5));
    out[o4 + 36] = act;
    out[o4 + 37] = young ? 1 : hurt ? 0.6 : 0.15;
    out[o4 + 38] = hurt ? 1 : 0;
    const pick = (kind) => {
      const [s0, cnt] = MAPS[kind],
        h = cnt / 2;
      return s0 + Math.floor(hash(c, 7) * h) + (hurt ? h : 0);
    };
    out.set(T, o4 + 4);
    out.set(Bv, o4 + 8);
    out.set(A, o4 + 12);
    const sd = Math.max(0.1, Math.min(0.3, gsd));
    out[o4 + 32] = Math.min(0.95, gap + sd * K.seen);
    out[o4 + 33] = 1 / sd;
    let sv = 0,
      sh = 0,
      sw = 0;
    if (limbs) {
      const drop = R * 0.6;
      for (let k = 0; k < 3; k++) out[o4 + k] = [cx, cy, cz][k] - A[k] * drop;
      for (let i = 0; i < m; i++) {
        Q3[i * 3] = P[i * 3];
        Q3[i * 3 + 1] = P[i * 3 + 1] + drop;
        Q3[i * 3 + 2] = P[i * 3 + 2];
        tmp[i] = Math.hypot(Q3[i * 3], Q3[i * 3 + 1], Q3[i * 3 + 2]);
      }
      const Q = Math.max(0.1, pct(tmp, m, 0.96)),
        Q0 = Math.min(0.85, pct(tmp, m, 0.15) / Q);
      out[o4 + 3] = 1 / Q;
      const lp = MAPS.limb[0] + Math.floor(hash(c, 7) * MAPS.limb[1]);
      out[o4 + 7] = lp;
      out[o4 + 11] = 0;
      out[o4 + 15] = 1;
      let k = 0;
      for (let i = 0; i < m; i++) if (BR[i]) tmp[k++] = Y[i];
      let lo = 0.2,
        hi = 1,
        use = 0;
      if (k > 5) {
        const a = pct(tmp, k, 0.1),
          z = pct(tmp, k, 0.97);
        if (z - a > 0.2) {
          lo = a;
          hi = z;
          use = 1;
        }
      }
      out[o4 + 16] = lo;
      out[o4 + 17] = 1 / Math.max(0.2, hi - lo);
      out[o4 + 18] = use;
      const sc = 1 / (VOL_TILE * K.clump),
        season = Math.max(K.season, Math.min(0.55, R * 0.45));
      out[o4 + 19] = Math.log2(VOL_N * sc);
      out[o4 + 31] = Q0;
      const ox = hash(c, 11),
        oy = hash(c, 12),
        oz = hash(c, 13);
      out[o4 + 20] = ox;
      out[o4 + 21] = oy;
      out[o4 + 22] = oz;
      out[o4 + 23] = sc;
      const ck = 0.2 + 0.8 * sat((R - 0.25) / 0.6);
      out[o4 + 24] = ck;
      out[o4 + 25] = 1 / season;
      out[o4 + 26] = hash(c, 14);
      if (rd && vol)
        for (let i = 0; i < m; i++) {
          const x = Q3[i * 3],
            y = Q3[i * 3 + 1],
            z = Q3[i * 3 + 2],
            l = Math.hypot(x, y, z);
          const t = sat((l / Q - Q0) / (1 - Q0));
          const cu = x * sc + ox,
            cv = y * sc + oy,
            cw = z * sc + oz;
          const vi =
            (Math.floor(cu * VOL_N) & (VOL_N - 1)) +
            (Math.floor(cv * VOL_N) & (VOL_N - 1)) * VOL_N +
            (Math.floor(cw * VOL_N) & (VOL_N - 1)) * VOL_N * VOL_N;
          const c0 = (vol[vi * 4] / 255 - 0.5) * 2 * SPAN,
            c1 = (vol[vi * 4 + 1] / 255 - 0.5) * 2.5;
          rd(lp, l / season + out[o4 + 26], (cu * 0.7 + cw * 0.4) * 2, true, r1);
          const w = 0.4 + t,
            dd = hurt ? vol[vi * 4 + 3] / 255 : 0;
          sv += ((r1[0] * K.limbK * (1 - 0.6 * dd) + c0 * ck * K.clumpK) * act + K.deadV * dd * 0.5) * w;
          sh += (r1[1] * K.limbK + c1 * ck * K.clumpK) * w;
          sw += w;
        }
    } else {
      const drop = R * (plate ? 2.5 : 0.75);
      const sec = new Float32Array(8);
      for (let i = 0; i < m; i++) {
        const x = P[i * 3],
          y = P[i * 3 + 1] + drop,
          z = P[i * 3 + 2],
          l = Math.hypot(x, y, z);
        const k = 1 / Math.max(l + y, l * 0.3),
          u = x * k,
          w = z * k,
          q = Math.hypot(u, w);
        tmp[i] = q;
        P[i * 3] = u;
        P[i * 3 + 2] = w;
        const s = Math.floor(((Math.atan2(w, u) / 6.2832 + 1) % 1) * 8) & 7;
        if (q > sec[s]) sec[s] = q;
      }
      const Q = Math.max(0.05, pct(tmp, m, 0.96));
      const S = Array.from(sec, (q, i) => {
        const a = sec[(i + 7) & 7] || Q,
          e = sec[(i + 1) & 7] || Q;
        const g = (q || Q) * 0.6 + (a + e) * 0.2;
        return Math.min(1.35, Math.max(0.75, Q / g));
      });
      const follow = plate ? 0.8 : 0.5;
      for (let k = 0; k < 3; k++) out[o4 + k] = [cx, cy, cz][k] - A[k] * drop;
      out[o4 + 3] = 1 / Q;
      const lay = pick((plate ? 'plate' : 'head') + (R > (plate ? 0.7 : 0.6) ? 'L' : ''));
      out[o4 + 7] = lay;
      out[o4 + 11] = -1;
      out[o4 + 15] = plate ? 3 : 2;
      out[o4 + 18] = plate && yMax > 200 ? K.margin : 0;
      out[o4 + 19] = Math.log2((RIM * MAP_N) / 2 / R);
      for (let s = 0; s < 8; s++) out[o4 + 20 + s] = 1 + (S[s] - 1) * follow;
      if (rd)
        for (let i = 0; i < m; i++) {
          const u = P[i * 3] / Q,
            w = P[i * 3 + 2] / Q,
            an = (Math.atan2(w, u) * 0.15915494 + 1) * 8 - 0.5,
            ai = Math.floor(an);
          const s0 = out[o4 + 20 + (ai & 7)],
            s1 = out[o4 + 20 + ((ai + 1) & 7)],
            g = s0 + (s1 - s0) * (an - ai);
          const rr = Math.hypot(u, w) * g,
            e = Math.min(rr, 1.1) / Math.max(rr, 1e-4);
          rd(lay, u * g * e * 0.5 * RIM + 0.5, w * g * e * 0.5 * RIM + 0.5, false, r1);
          sv += r1[0] * act;
          sh += r1[1];
          sw++;
        }
    }
    if (sw) {
      out[o4 + 34] = -sv / sw;
      out[o4 + 35] = -sh / sw;
    }
    info[c] = { x: cx, y: cy, z: cz, R, wall: X && X[c * 8 + 6] > 0, limbs };
  }
  tones(info, out, K);
  return { out, info, K };
}

function tones(info, out, K) {
  const n = info.length;
  const order = [];
  for (let c = 0; c < n; c++) if (info[c]) order.push(c);
  order.sort((a, b) => info[b].R - info[a].R || a - b);
  const G = 2.5,
    grid = new Map(),
    key = (i, j, k) => ((i + 512) * 1024 + j + 512) * 1024 + k + 512;
  const SET = [
    [1, 0.3, 0.4],
    [-1, 0.6, 0.3],
    [0.6, -0.8, 0.2],
    [-0.7, -0.6, 0.2],
    [0.8, 0.8, -0.3],
    [-0.9, 0, 0.8],
    [0.2, 1, 0.5],
    [-0.3, -1, -0.2],
  ];
  const pickOf = new Int8Array(n).fill(-1);
  for (const c of order) {
    const I = info[c],
      gi = Math.floor(I.x / G),
      gj = Math.floor(I.y / G),
      gk = Math.floor(I.z / G);
    const pen = new Float32Array(SET.length);
    let join = -1,
      jd = 1e9;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let d = -1; d <= 1; d++) {
          const l = grid.get(key(gi + a, gj + b, gk + d));
          if (!l) continue;
          for (const q of l) {
            const dist = Math.hypot(q.x - I.x, q.y - I.y, q.z - I.z);
            if (I.limbs && q.limbs && dist < K.group * (q.R + 0.3) && dist < jd) {
              jd = dist;
              join = q.p;
            }
            const w = Math.max(0, 1 - dist / (q.R + I.R + 1.2));
            if (!w) continue;
            const s = SET[q.p];
            for (let e = 0; e < SET.length; e++)
              pen[e] +=
                w *
                Math.exp(-((SET[e][0] - s[0]) ** 2 + 0.5 * (SET[e][1] - s[1]) ** 2 + 0.5 * (SET[e][2] - s[2]) ** 2));
          }
        }
    let p = join;
    if (p < 0) {
      let best = 1e9;
      for (let e = 0; e < SET.length; e++) {
        const v = pen[e] + hash(c, 20 + e) * 0.5;
        if (v < best) {
          best = v;
          p = e;
        }
      }
      const kk = key(gi, gj, gk);
      let l = grid.get(kk);
      if (!l) grid.set(kk, (l = []));
      l.push({ x: I.x, y: I.y, z: I.z, R: I.R, p, limbs: I.limbs });
    }
    pickOf[c] = p;
  }
  const Z = 2,
    acc = new Map();
  for (const c of order) {
    const I = info[c],
      w = I.R * I.R,
      kk = key(Math.floor(I.x / Z), Math.floor(I.y / Z), Math.floor(I.z / Z));
    let S = acc.get(kk);
    if (!S) acc.set(kk, (S = [0, 0, 0, 0]));
    for (let a = 0; a < 3; a++) S[a] += SET[pickOf[c]][a] * w;
    S[3] += w;
  }
  const mean = new Map();
  for (const c of order) {
    const I = info[c],
      gi = Math.floor(I.x / Z),
      gj = Math.floor(I.y / Z),
      gk = Math.floor(I.z / Z),
      kk = key(gi, gj, gk);
    let S = mean.get(kk);
    if (!S) {
      S = [0, 0, 0, 0];
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let d = -1; d <= 1; d++) {
            const q = acc.get(key(gi + a, gj + b, gk + d));
            if (q) for (let e = 0; e < 4; e++) S[e] += q[e];
          }
      mean.set(kk, S);
    }
    const s = SET[pickOf[c]],
      k = I.wall ? K.wall : 1,
      o = c * CW + 28;
    const big = Math.min(1, Math.sqrt((K.big * S[3]) / (I.R * I.R)));
    out[o] = (s[0] - S[0] / S[3]) * K.value * k * big;
    out[o + 1] = (s[1] - S[1] / S[3]) * K.hue * k;
    out[o + 2] = (s[2] - S[2] / S[3]) * K.hue * k;
  }
}
