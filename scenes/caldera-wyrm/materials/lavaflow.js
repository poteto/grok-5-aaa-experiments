const f4 = (x) =>
  (+x)
    .toFixed(4)
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '.0');
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const FLOW = {
  vLow: 2.8,
  vHigh: 4.2,
  head0: 60,
  head1: 160,
  headCore: 1.4,
  headEdge: 1.0,
  join: 0.4,
  tail0: 190,
  tail1: 290,
  tailK: 1,
  c0: 0,
  c1: 0.4,
  big: 1,
  raft: 0,
  chute: 1,
  crossMax: 1,
  even: 0.9,
  evenHi: 0.5,
  cross: 0.55,
  crossS: 1,
  crossB: 0,
  crisp: 1.5,
  aa: 0.9,
  warm: 0.6,
  edgeRed: 0.4,
  contrast: 0.25,
  pivot: 1.3,
  depthK: 1,
  depthW: 1.2,
  joinG: 0.5,
  coolRed: 0.45,
  cap: 10,
  hue0: 0,
  hueK: 0.025,
  hueI: 0.06,
  lowRange: 0.7,
  rafts: 30,
  drift: 0.9,
  driftLow: 0.35,
  driftT: 5.5,
  breathe: 0.3,
  pOpen: 0.35,
  pGain: 0.3,
  pPush: 3,
  pTail: 2.5,
  pSpeed: 2.5,
  pLife: 8,
};

export const PULSES = [
  { shot: ['crossing'], at: -1.0, t: 3.0, s0: 50, k: 1.0 },
  { shot: ['pass'], only: 'pass', at: -0.8, s0: 60, k: 1.0 },
  { shot: ['approach'], only: 'approach', at: -1.5, s0: 70, k: 0.9 },
  { shot: ['holding'], at: -1.0, t: 17.5, s0: 70, k: 1.0 },
  { shot: ['departure'], at: -1.2, t: 25.8, s0: 60, k: 1.0 },
];

export function resolvePulses(shots = []) {
  const find = (n) => (shots || []).find((q) => q.name === n),
    out = [];
  for (const e of PULSES) {
    if (e.only && !find(e.only)) continue;
    const sh = e.shot.map(find).find(Boolean);
    const t = sh ? sh.start + e.at : e.t;
    if (t !== undefined) out.push({ t, s0: e.s0, k: e.k });
  }
  return out;
}

function blur(a, n, r) {
  let s = Float32Array.from(a),
    t = new Float32Array(a.length);
  for (let p = 0; p < 2; p++)
    for (const [st, ln] of [
      [1, n],
      [n, 1],
    ]) {
      for (let j = 0; j < n; j++) {
        const b = j * ln;
        let acc = 0;
        const g = (i) => s[b + Math.min(n - 1, Math.max(0, i)) * st];
        for (let i = -r; i <= r; i++) acc += g(i);
        for (let i = 0; i < n; i++) {
          t[b + i * st] = acc / (2 * r + 1);
          acc += g(i + r + 1) - g(i - r);
        }
      }
      [s, t] = [t, s];
    }
  return s;
}

export function flowLayer(F) {
  const { n, win } = F,
    { cn, cell, d0, f } = win,
    M = n * n,
    c = cell * f;
  const D = new Float32Array(M),
    S = new Float32Array(M),
    W = new Float32Array(M);
  for (let q = 0; q < M; q++) {
    const i = q % n,
      j = (q / n) | 0;
    let w = 0;
    for (let b = 0; b < f; b++)
      for (let e = 0; e < f; e++) {
        const k = ((j * f + b) * cn + i * f + e) * 4;
        D[q] -= d0[k] / (f * f);
        if (d0[k] < 0) {
          S[q] += d0[k + 2];
          w++;
        }
      }
    if (w) {
      S[q] /= w;
      W[q] = 1;
    }
  }
  const fill = (A, r) => {
    const x = blur(
        A.map((v, q) => v * W[q]),
        n,
        r,
      ),
      y = blur(W, n, r);
    return x.map((v, q) => v / Math.max(y[q], 1e-4));
  };
  const S1 = fill(S, 3),
    S2 = fill(S, 12);
  let H = D.map((v) => Math.max(v, 0));
  const R = Math.max(2, Math.round(16 / c));
  for (const st of [1, n]) {
    const T = new Float32Array(M);
    for (let q = 0; q < M; q++) {
      if (D[q] < -20) continue;
      let m = 0;
      for (let e = -R; e <= R; e++) {
        const o = q + e * st;
        if (o >= 0 && o < M && H[o] > m) m = H[o];
      }
      T[q] = m;
    }
    H = T;
  }
  H = blur(H, n, 3);
  const out = new Float32Array(M * 4);
  for (let q = 0; q < M; q++) {
    out[4 * q + 2] = W[q] ? S1[q] : S2[q];
    out[4 * q + 3] = Math.min(1.2, D[q] / Math.max(H[q], 6));
  }
  return out;
}

export function splitRafts(open, n, count, seed = 3, o = n) {
  const m = 128,
    r = n / m,
    M = m * m,
    v = new Float32Array(M);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      let s = -9;
      for (let b = 0; b < r; b++) for (let a = 0; a < r; a++) s = Math.max(s, open[(j * r + b) * n + i * r + a]);
      v[j * m + i] = s;
    }
  let st = seed;
  const rnd = () => (st = (st * 16807) % 2147483647) / 2147483647;
  const wrap = (d) => d - m * Math.round(d / m),
    at = (i, j) => ((j + m) % m) * m + ((i + m) % m);
  const seeds = [],
    sp = m / Math.sqrt(count);
  for (let tries = 0; tries < 6000 && seeds.length < count; tries++) {
    let best = -1,
      bv = 1e9;
    for (let k = 0; k < 6; k++) {
      const q = (rnd() * M) | 0;
      if (v[q] < bv) {
        bv = v[q];
        best = q;
      }
    }
    const x = best % m,
      y = (best / m) | 0,
      need = sp * (0.6 + 0.4 * rnd());
    if (seeds.every((s) => Math.hypot(wrap(s[0] - x), wrap(s[1] - y)) > need)) seeds.push([x, y]);
  }
  const soft = v.map((x) => ss(-0.8, 0.6, x));
  const id = new Int32Array(M).fill(-1),
    cost = new Float32Array(M).fill(1e9),
    done = new Uint8Array(M);
  const NBK = 2048,
    B = Array.from({ length: NBK }, () => []),
    NB = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
  seeds.forEach(([x, y], i) => {
    const q = y * m + x;
    cost[q] = 0;
    id[q] = i;
    B[0].push(q);
  });
  for (let b = 0; b < NBK; b++)
    for (let h = 0; h < B[b].length; h++) {
      const q = B[b][h];
      if (done[q]) continue;
      done[q] = 1;
      const x = q % m,
        y = (q / m) | 0;
      for (const [dx, dy] of NB) {
        const o = at(x + dx, y + dy);
        if (done[o]) continue;
        const c = cost[q] + 0.3 + 8 * soft[o];
        if (c < cost[o]) {
          cost[o] = c;
          id[o] = id[q];
          B[Math.min(NBK - 1, (c * 10) | 0)].push(o);
        }
      }
    }
  const W = seeds.map(() => {
    const a = rnd() * 6.283,
      b = rnd() * 6.283;
    return [Math.cos(a) * 0.6, Math.cos(b), Math.sin(a) * 0.6, Math.sin(b)];
  });
  const tgt = new Float32Array(M * 4);
  for (let q = 0; q < M; q++) tgt.set(W[Math.max(id[q], 0)], 4 * q);
  let cur = tgt.slice(),
    nx = new Float32Array(M * 4);
  const nb = new Int32Array(M * 4);
  for (let q = 0; q < M; q++) NB.forEach(([dx, dy], e) => (nb[4 * q + e] = at((q % m) + dx, ((q / m) | 0) + dy)));
  for (let it = 0; it < 40; it++) {
    for (let q = 0; q < M; q++) {
      const hold = 0.02 + 0.1 * (1 - soft[q]);
      for (let c = 0; c < 4; c++) {
        let s = tgt[4 * q + c] * hold,
          w = hold;
        for (let e = 0; e < 4; e++) {
          const o = nb[4 * q + e],
            g = 1 - 0.85 * Math.max(soft[q], soft[o]);
          s += g * cur[4 * o + c];
          w += g;
        }
        nx[4 * q + c] = s / w;
      }
    }
    [cur, nx] = [nx, cur];
  }
  for (let it = 0; it < 3; it++) {
    for (let q = 0; q < M; q++)
      for (let c = 0; c < 4; c++) {
        let s = cur[4 * q + c] * 2;
        for (let e = 0; e < 4; e++) s += cur[4 * nb[4 * q + e] + c];
        nx[4 * q + c] = s / 6;
      }
    [cur, nx] = [nx, cur];
  }
  const out = new Float32Array(o * o * 4),
    ro = o / m;
  for (let j = 0; j < o; j++)
    for (let i = 0; i < o; i++) {
      const u = (i + 0.5) / ro - 0.5,
        w = (j + 0.5) / ro - 0.5,
        a = Math.floor(u),
        b = Math.floor(w),
        fu = u - a,
        fw = w - b;
      const k0 = at(a, b) * 4,
        k1 = at(a + 1, b) * 4,
        k2 = at(a, b + 1) * 4,
        k3 = at(a + 1, b + 1) * 4;
      for (let c = 0; c < 4; c++)
        out[4 * (j * o + i) + c] =
          (cur[k0 + c] * (1 - fu) + cur[k1 + c] * fu) * (1 - fw) + (cur[k2 + c] * (1 - fu) + cur[k3 + c] * fu) * fw;
    }
  return out;
}

export function toHalf(a) {
  const f = new Float32Array(1),
    u = new Uint32Array(f.buffer),
    o = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) {
    f[0] = a[i];
    const b = u[0],
      e = ((b >> 23) & 255) - 112;
    o[i] = ((b >> 16) & 0x8000) | (e <= 0 ? 0 : e >= 31 ? 0x7bff : (e << 10) | ((b >> 13) & 1023));
  }
  return o;
}

export function flowFns(K, F, pulses) {
  const P = pulses
    .map((e) => {
      const c = K.pSpeed * K.vHigh;
      return `  { let d = s - ${f4(e.s0)}; let age = t - ${f4(e.t)} - d / ${f4(c)};
    let a = ${f4(e.k)} * smoothstep(-25.0, 5.0, d) * exp(-max(d, 0.0) / ${f4(c * K.pLife)});
    let g = max(age, 0.0); let w = smoothstep(-0.6, 0.4, age) * exp(-g / ${f4(K.pTail)});
    r.x += a * w; r.y += a * (1.0 - exp(-g / ${f4(K.pTail)})); }`;
    })
    .join('\n');
  return /* wgsl */ `
fn lfLayer(p: vec2f) -> vec4f {
  let uv = (p - vec2f(${f4(F.c[0])}, ${f4(F.c[1])})) / ${f4(F.size)} + 0.5;
  return textureSampleLevel(lvFlow, lvSmp, clamp(uv, vec2f(0.002), vec2f(0.998)), 3, 0.0);
}

fn lfPulse(s: f32, t: f32) -> vec2f { var r = vec2f(0);
${P}
  return r; }

fn lfDrift(uv: vec2f, l: i32, t: f32, salt: f32) -> vec3f {
  let w = textureSampleLevel(lvDrift, lvSmp, uv, l, 0.0); let ph = t * ${f4(6.2832 / K.driftT)} + salt; let c = cos(ph); let s = sin(ph);
  return vec3f(w.xy * c + w.zw * s, w.y * s - w.w * c); }
`;
}
