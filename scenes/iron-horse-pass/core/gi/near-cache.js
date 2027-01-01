//
//
//
import { CACHE, LAYER_K } from '../config.js';

export const BR = 4,
  SLABS = 7; //
//
//
export const SHOT = 4,
  KMAX = 5;
const decS = (v) => (v / 63) ** 2 * 4;
const S = BR + 1,
  LO = -10,
  ST = 12; //
const LUT = Float32Array.from({ length: 256 }, (_, i) => (i ? 2 ** (LO + i / ST) : 0));
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
const half0 = (v) => {
  f32[0] = v;
  const x = u32[0],
    e = (x >> 23) & 255;
  return e < 113 ? 0 : e > 142 ? 0x7bff : ((x >>> 16) & 0x8000) | ((e - 112) << 10) | ((x >> 13) & 1023);
};
const undelta = (a) => {
  const o = new Uint8Array(a.length);
  let v = 0;
  for (let i = 0; i < a.length; i++) o[i] = v = (v + a[i]) & 255;
  return o;
};

//
export function layout(P, names, L) {
  const dirAt = sharedDir(L);
  const doms = names
    .filter((n) => P[n + '.meta'])
    .map((n) => {
      const g = (k) => P[n + '.' + k];
      return {
        name: n,
        ...g('meta'),
        bricks: g('bricks'),
        mask: g('mask'),
        faces: g('faces'),
        sky: undelta(g('sky')),
        sun: undelta(g('sun')),
        ch: g('ch'),
        share: g('share') ? undelta(g('share')) : null,
        own: g('own') ? undelta(g('own')) : null,
      };
    });
  const total = doms.reduce((s, d) => s + d.bricks.length, 0);
  const ax = 40,
    ay = Math.max(1, Math.min(40, Math.ceil(total / ax))),
    az = Math.max(1, Math.ceil(total / (ax * ay)));
  const A = [ax * S, ay * S, az * S * (SLABS + SHOT)];
  const I = [
    Math.max(...doms.map((d) => d.nb[0])),
    Math.max(...doms.map((d) => d.nb[1])),
    doms.reduce((s, d) => s + d.nb[2], 0),
  ];
  const table = new Uint8Array(I[0] * I[1] * I[2] * 4);
  let slot = 0,
    z0 = 0;
  for (const d of doms) {
    d.slot = slot;
    d.z0 = z0;
    z0 += d.nb[2];
    const [bx, by] = d.nb,
      M = d.n,
      C = S * S * S;
    d.bslot = new Int32Array(bx * by * d.nb[2]).fill(-1);
    d.map = new Int32Array(d.bricks.length * C).fill(-1);
    d.pos = new Float32Array(M * 3);
    //
    let next = 0,
      bit = 0;
    for (let b = 0; b < d.bricks.length; b++, slot++) {
      const q = d.bricks[b],
        bi = q % bx,
        bj = ((q / bx) | 0) % by,
        bk = Math.floor(q / (bx * by));
      const t = (((bk + d.z0) * I[1] + bj) * I[0] + bi) * 4;
      table[t] = slot % ax;
      table[t + 1] = ((slot / ax) | 0) % ay;
      table[t + 2] = Math.floor(slot / (ax * ay));
      table[t + 3] = 255;
      for (let k = 0; k < S; k++)
        for (let j = 0; j < S; j++)
          for (let i = 0; i < S; i++, bit++) {
            if (!((d.mask[bit >> 3] >> (bit & 7)) & 1)) continue;
            let m = -1;
            if (i === 0 || j === 0 || k === 0) m = find(d, bi * BR + i, bj * BR + j, bk * BR + k);
            if (m < 0) {
              m = next++;
              d.pos[m * 3] = d.lo[0] + (bi * BR + i) * d.cell;
              d.pos[m * 3 + 1] = d.lo[1] + (bj * BR + j) * d.cell;
              d.pos[m * 3 + 2] = d.lo[2] + (bk * BR + k) * d.cell;
            }
            d.map[bit] = m;
          }
      d.bslot[q] = b;
    }
    fill(d, dirAt);
  }
  return { doms, A, I, ax, ay, az, table };
}
function find(d, i, j, k) {
  const [bx, by, bz] = d.nb,
    a1 = i >> 2,
    b1 = j >> 2,
    c1 = k >> 2,
    a0 = i & 3 ? a1 : a1 - 1,
    b0 = j & 3 ? b1 : b1 - 1,
    c0 = k & 3 ? c1 : c1 - 1;
  for (let c = c0; c <= c1; c++)
    for (let b = b0; b <= b1; b++)
      for (let a = a0; a <= a1; a++) {
        if (a < 0 || b < 0 || c < 0 || a >= bx || b >= by || c >= bz) continue;
        const s = d.bslot[(c * by + b) * bx + a];
        if (s < 0) continue;
        return d.map[s * 125 + ((k - c * 4) * 5 + (j - b * 4)) * 5 + (i - a * 4)];
      }
  return -1;
}

//
function sharedDir(L) {
  if (!L?.fields?.[1] || !L.bases?.[1]) return null;
  const E = Math.exp(LAYER_K) - 1;
  return (x, y, z, o) => {
    const ci = Math.max(Math.abs(x), Math.abs(z)) < CACHE[0].half * 0.95 ? 0 : 1,
      c = CACHE[ci],
      a = L.fields[ci];
    const i = Math.min(c.n - 1, Math.max(0, Math.floor((x / (2 * c.half) + 0.5) * c.n))),
      j = Math.min(c.n - 1, Math.max(0, Math.floor((z / (2 * c.half) + 0.5) * c.n)));
    const h = Math.max(y - L.bases[ci][j * c.n + i] + 2, 0),
      k = Math.round(Math.min(1, Math.log(1 + (h / c.top) * E) / LAYER_K) * (c.nz - 1));
    const s = ((k * c.n + j) * c.n + i) * 16,
      m = a[s] + a[s + 1] + a[s + 2];
    for (let q = 0; q < 3; q++)
      o[q] = m > 1e-5 ? Math.max(-0.9, Math.min(0.9, (a[s + 4 + q * 4] + a[s + 5 + q * 4] + a[s + 6 + q * 4]) / m)) : 0;
  };
}

//
function fill(d, dirAt) {
  const M = d.n,
    V = new Float32Array(M * 12),
    W = new Float32Array(M * 6),
    C = new Float32Array(M * 6);
  let f0 = 0;
  for (let m = 0; m < M; m++) {
    for (let g = 0; g < 2; g++) {
      const r = (d.ch[g * 2 * M + m] / 63) * 2.5,
        b = (d.ch[(g * 2 + 1) * M + m] / 63) * 2.5;
      C[m * 6 + g * 3] = r;
      C[m * 6 + g * 3 + 1] = Math.max(0, (1 - 0.2126 * r - 0.0722 * b) / 0.7152);
      C[m * 6 + g * 3 + 2] = b;
    }
    for (let f = 0; f < 6; f++)
      if ((d.faces[m] >> f) & 1) {
        const o = m * 6 + f;
        V[o * 2] = LUT[d.sky[f0]];
        V[o * 2 + 1] = LUT[d.sun[f0]];
        W[o] = 1;
        f0++;
      }
  }
  //
  let pairs = new Int32Array(M * 6),
    np = 0;
  const pair = (a, b) => {
    if (np + 2 > pairs.length) {
      const q = new Int32Array(pairs.length * 2);
      q.set(pairs);
      pairs = q;
    }
    pairs[np++] = a;
    pairs[np++] = b;
  };
  for (let b = 0; b < d.bricks.length; b++)
    for (let k = 0; k < S; k++)
      for (let j = 0; j < S; j++)
        for (let i = 0; i < S; i++) {
          const q = b * 125 + (k * 5 + j) * 5 + i,
            m = d.map[q];
          if (m < 0) continue;
          if (i < 4 && d.map[q + 1] >= 0) pair(m, d.map[q + 1]);
          if (j < 4 && d.map[q + 5] >= 0) pair(m, d.map[q + 5]);
          if (k < 4 && d.map[q + 25] >= 0) pair(m, d.map[q + 25]);
        }
  const acc = new Float32Array(M * 18);
  for (let p = 0; p < 2; p++) {
    acc.fill(0);
    const give = (a, b) => {
      for (let f = 0; f < 6; f++) {
        const s = a * 6 + f,
          t = b * 6 + f;
        if (W[s] > 0 && W[t] === 0) {
          acc[t * 3] += V[s * 2];
          acc[t * 3 + 1] += V[s * 2 + 1];
          acc[t * 3 + 2]++;
        }
      }
    };
    for (let i = 0; i < np; i += 2) {
      give(pairs[i], pairs[i + 1]);
      give(pairs[i + 1], pairs[i]);
    }
    for (let o = 0; o < M * 6; o++)
      if (acc[o * 3 + 2] > 0) {
        V[o * 2] = acc[o * 3] / acc[o * 3 + 2];
        V[o * 2 + 1] = acc[o * 3 + 1] / acc[o * 3 + 2];
        W[o] = 0.6;
      }
  }
  //
  let Bn = new Float32Array(M * 3);
  if (d.name === 'rock') {
    let Bo = new Float32Array(M * 3);
    const cnt = new Float32Array(M);
    for (let m = 0; m < M; m++) {
      let w = 0;
      for (let f = 0; f < 6; f++)
        if ((d.faces[m] >> f) & 1) {
          Bn[m * 3 + (f >> 1)] += f & 1 ? -1 : 1;
          w++;
        }
      for (let k = 0; k < 3; k++) Bn[m * 3 + k] /= Math.max(w, 1);
    }
    for (let p = 0; p < 5; p++) {
      Bo.set(Bn);
      cnt.fill(1);
      for (let i = 0; i < np; i += 2) {
        const x = pairs[i],
          y = pairs[i + 1],
          a = x * 3,
          b = y * 3;
        Bo[a] += Bn[b];
        Bo[a + 1] += Bn[b + 1];
        Bo[a + 2] += Bn[b + 2];
        Bo[b] += Bn[a];
        Bo[b + 1] += Bn[a + 1];
        Bo[b + 2] += Bn[a + 2];
        cnt[x]++;
        cnt[y]++;
      }
      for (let m = 0; m < M; m++) {
        const w = 1 / cnt[m];
        Bo[m * 3] *= w;
        Bo[m * 3 + 1] *= w;
        Bo[m * 3 + 2] *= w;
      }
      [Bn, Bo] = [Bo, Bn];
    }
  }
  d.B = Bn;
  //
  //
  const G6 = new Float32Array(M * 12); //
  let A6 = G6,
    B6 = new Float32Array(M * 12),
    Wa = new Float32Array(M * 6),
    Wb = new Float32Array(M * 6);
  if (d.name === 'rock')
    for (let o = 0; o < M * 6; o++)
      if (W[o] === 1) {
        A6[o * 2] = V[o * 2];
        A6[o * 2 + 1] = V[o * 2 + 1];
        Wa[o] = 1;
      }
  for (let p = 0; p < (d.name === 'rock' ? 2 : 0); p++) {
    B6.set(A6);
    Wb.set(Wa);
    for (let i = 0; i < np; i += 2) {
      const x = pairs[i] * 6,
        y = pairs[i + 1] * 6;
      for (let f = 0; f < 6; f++) {
        const u = x + f,
          v = y + f;
        if (Wa[v] > 0) {
          B6[u * 2] += A6[v * 2] * 0.5;
          B6[u * 2 + 1] += A6[v * 2 + 1] * 0.5;
          Wb[u] += Wa[v] * 0.5;
        }
        if (Wa[u] > 0) {
          B6[v * 2] += A6[u * 2] * 0.5;
          B6[v * 2 + 1] += A6[u * 2 + 1] * 0.5;
          Wb[v] += Wa[u] * 0.5;
        }
      }
    }
    [A6, B6] = [B6, A6];
    [Wa, Wb] = [Wb, Wa];
  }
  const D = [0, 0, 0],
    R = new Float32Array(6);
  for (let m = 0; m < M; m++) {
    if (dirAt) dirAt(d.pos[m * 3], d.pos[m * 3 + 1], d.pos[m * 3 + 2], D);
    for (let f = 0; f < 6; f++) R[f] = Math.max(0.15, 1 + (f & 1 ? -1 : 1) * D[f >> 1]);
    let a = 0,
      b = 0,
      w = 0,
      r = 0,
      ga = 0,
      gb = 0,
      gw = 0;
    for (let f = 0; f < 6; f++) {
      const o = m * 6 + f;
      if (W[o] > 0) {
        a += V[o * 2] * W[o];
        b += V[o * 2 + 1] * W[o];
        r += R[f] * W[o];
        w += W[o];
        ga += A6[o * 2];
        gb += A6[o * 2 + 1];
        gw += Wa[o];
      }
    }
    if (w <= 0) continue;
    for (let f = 0; f < 6; f++) {
      const o = m * 6 + f;
      if (W[o] > 0) continue;
      const k = Math.min(2, Math.max(0.4, (R[f] / r) * w));
      let ks = k,
        kb = k;
      if (Wa[o] > 0.05 && gw > 0.05) {
        const q = gw / Wa[o],
          t = Math.min(1, Wa[o] * 2);
        ks += (Math.min(2.5, Math.max(0.3, (A6[o * 2] * q + 1e-3) / (ga + 1e-3))) - ks) * t;
        kb += (Math.min(2.5, Math.max(0.3, (A6[o * 2 + 1] * q + 1e-3) / (gb + 1e-3))) - kb) * t;
      }
      V[o * 2] = (a / w) * ks;
      V[o * 2 + 1] = (b / w) * kb;
      W[o] = 0.5;
    }
  }
  //
  let N0 = new Float32Array(M * 2);
  for (let m = 0; m < M; m++) {
    let a = 0,
      b = 0,
      w = 0;
    for (let f = 0; f < 6; f++) {
      const o = m * 6 + f;
      if ((d.faces[m] >> f) & 1) {
        a += V[o * 2];
        b += V[o * 2 + 1];
        w++;
      }
    }
    N0[m * 2] = a / Math.max(w, 1);
    N0[m * 2 + 1] = b / Math.max(w, 1);
  }
  let N1 = new Float32Array(M * 2);
  const cnt = new Float32Array(M);
  for (let p = 0; p < 6; p++) {
    N1.set(N0);
    cnt.fill(1);
    for (let i = 0; i < np; i += 2) {
      const x = pairs[i],
        y = pairs[i + 1];
      N1[x * 2] += N0[y * 2];
      N1[x * 2 + 1] += N0[y * 2 + 1];
      N1[y * 2] += N0[x * 2];
      N1[y * 2 + 1] += N0[x * 2 + 1];
      cnt[x]++;
      cnt[y]++;
    }
    for (let m = 0; m < M; m++) {
      N1[m * 2] /= cnt[m];
      N1[m * 2 + 1] /= cnt[m];
    }
    [N0, N1] = [N1, N0];
  }
  //
  const near = d.map.slice();
  for (let b = 0; b < d.bricks.length; b++)
    for (let k = 0; k < S; k++)
      for (let j = 0; j < S; j++)
        for (let i = 0; i < S; i++) {
          const q = b * 125 + (k * 5 + j) * 5 + i;
          if (d.map[q] >= 0) continue;
          let best = -1,
            bd = 9;
          for (let c = -1; c <= 1; c++)
            for (let e = -1; e <= 1; e++)
              for (let a = -1; a <= 1; a++) {
                const x = i + a,
                  y = j + e,
                  z = k + c;
                if (x < 0 || y < 0 || z < 0 || x > 4 || y > 4 || z > 4) continue;
                const m = d.map[q + (c * 5 + e) * 5 + a],
                  dd = a * a + e * e + c * c;
                if (m >= 0 && dd < bd) {
                  bd = dd;
                  best = m;
                }
              }
          near[q] = best;
        }
  //
  let SH = null;
  if (d.share && d.shots) {
    const NB = d.bricks.length,
      cnt = new Float32Array(M),
      own = [];
    SH = new Float32Array(M * 6 * d.shots);
    const lut = Float32Array.from({ length: 64 }, (_, i) => decS(i));
    for (let q = 0; q < d.map.length; q++) {
      const m = d.map[q];
      if (m >= 0) {
        cnt[m]++;
        own.push(m, (q / 125) | 0);
      }
    }
    const O = Int32Array.from(own);
    for (let k = 0; k < d.shots; k++)
      for (let f = 0; f < 6; f++) {
        const o = (k * 6 + f) * NB,
          t = k * M * 6 + f;
        for (let i = 0; i < O.length; i += 2) {
          const m = O[i];
          SH[t + m * 6] += lut[d.share[o + O[i + 1]] & 63] / cnt[m];
        }
      }
    if (d.own) {
      const q = Float32Array.from({ length: 32 }, (_, i) => 2 ** ((i - 16) / 8));
      for (let i = 0; i < M * d.shots; i++) {
        const v = q[d.own[i] & 31];
        for (let f = 0; f < 6; f++) SH[i * 6 + f] *= v;
      }
    }
  }
  Object.assign(d, { V, W, C, N: N0, near, SH });
}

//
const p11 = (v) => half0(v) >> 4,
  p10 = (v) => half0(v) >> 5;
const pack3 = (r, g, b) => (p11(r) | (p11(g) << 11) | (p10(b) << 22)) >>> 0;

function spread(Y, d, tex, ns, first, out) {
  const { A, ax, ay, az } = Y,
    row = A[0],
    img = A[0] * A[1],
    slab = az * S * img;
  for (let b = 0; b < d.bricks.length; b++) {
    const slot = d.slot + b,
      x0 = (slot % ax) * S,
      y0 = (((slot / ax) | 0) % ay) * S,
      z0 = Math.floor(slot / (ax * ay)) * S;
    let q = b * 125;
    for (let z = 0; z < S; z++)
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++, q++) {
          const m = d.near[q];
          if (m < 0) continue;
          let o = (z0 + z) * img + (y0 + y) * row + x0 + x + first * slab,
            t = m * ns;
          for (let f = 0; f < ns; f++, o += slab, t++) out[o] = tex[t];
        }
  }
}
export const slabSize = (Y) => Y.az * S * Y.A[0] * Y.A[1];

//
//
//
//
export function mixTexels(Y, gSky, gSun, form = {}, held = 1, out = new Uint32Array(slabSize(Y) * (SLABS + 2))) {
  for (const d of Y.doms) {
    const M = d.n,
      tex = new Uint32Array(M * 7),
      { V, C, B, N } = d,
      h = d.SH ? held : 1;
    const [lo, ks, kb, knee = 1e9, ch = 1] = form[d.name] || [1, 1, 1],
      gs = gSky * ks,
      gb = gSun * kb * h;
    const beta = new Uint32Array(M * 2),
      fr6 = (d.fr = new Float32Array(M * 6));
    for (let m = 0; m < M; m++) {
      const c = m * 6,
        mean = N[m * 2] * gs + N[m * 2 + 1] * gb + 0.01,
        ease = mean > knee ? (knee + (mean - knee) / (1 + (mean - knee) / knee)) / mean : 1;
      const cr = 1 + (C[c + 3] - 1) * ch,
        cg = 1 + (C[c + 4] - 1) * ch,
        cb = 1 + (C[c + 5] - 1) * ch;
      for (let f = 0; f < 6; f++) {
        const o = m * 6 + f;
        let s = V[o * 2] * gs,
          b = V[o * 2 + 1] * gb;
        const r = (s + b + 0.01) / mean,
          k = ease * (r < 1 ? Math.max(0.45, r ** (lo - 1)) : 1);
        fr6[o] = b / (s + b + 1e-4);
        s *= k;
        b *= k;
        tex[m * 7 + f] = pack3(C[c] * s + cr * b, C[c + 1] * s + cg * b, C[c + 2] * s + cb * b);
      }
      const o6 = m * 6;
      beta[m * 2] = pack3(fr6[o6], fr6[o6 + 1], fr6[o6 + 2]);
      beta[m * 2 + 1] = pack3(fr6[o6 + 3], fr6[o6 + 4], fr6[o6 + 5]);
      const x = B[m * 3],
        y = B[m * 3 + 1],
        z = B[m * 3 + 2],
        l = Math.hypot(x, y, z),
        l1 = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
      let u = x / l1,
        v = z / l1;
      if (y < 0) {
        const a = u;
        u = (1 - Math.abs(v)) * (a < 0 ? -1 : 1);
        v = (1 - Math.abs(a)) * (v < 0 ? -1 : 1);
      }
      tex[m * 7 + 6] = pack3(1, u * 0.5 + 0.5, l < 0.15 ? 3 : v * 0.5 + 0.5);
    }
    spread(Y, d, tex, SLABS, 0, out);
    spread(Y, d, beta, 2, SLABS, out);
  }
  return out;
}

//
//
export function shotTexels(Y, shot, held, follow = 1, firm = 0, out = new Uint32Array(slabSize(Y) * 2)) {
  for (const d of Y.doms) {
    const M = d.n,
      tex = new Uint32Array(M * 2),
      o0 = Math.min(shot, (d.shots || 1) - 1) * M * 6,
      k = new Float32Array(6),
      inv = 1 / held;
    const B6 = new Float32Array(6);
    for (let m = 0; m < M; m++) {
      let mean = 0;
      for (let f = 0; f < 6; f++) {
        const o = m * 6 + f;
        B6[f] = d.SH ? (1 + (d.SH[o0 + o] - 1) * follow) * inv : 1;
        mean += (d.V[o * 2 + 1] * B6[f]) / 6;
      }
      for (let f = 0; f < 6; f++) {
        const o = m * 6 + f;
        let b = B6[f];
        if (firm > 0 && mean > 1e-4)
          b *= Math.min(1.8, Math.max(0.5, ((d.V[o * 2 + 1] * b + 0.1 * mean) / (1.1 * mean)) ** firm));
        k[f] = Math.min(KMAX, 1 + d.fr[o] * (b - 1));
      }
      tex[m * 2] = pack3(k[0], k[1], k[2]);
      tex[m * 2 + 1] = pack3(k[3], k[4], k[5]);
    }
    spread(Y, d, tex, 2, 0, out);
  }
  return out;
}
