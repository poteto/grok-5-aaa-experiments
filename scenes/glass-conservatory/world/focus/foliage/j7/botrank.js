export const RANK = {
  amount: 0,
  round: 0.55,
  tone: 0.22,
  seam: 0.45,
  size: 0.1,
  side: 0.45,
  rise: 0.4,
  vert: 0.7,
  up: 0.7,
  n: 1,
  s: 1,
  hi: 0.6,
  lo: 0.8,
  calm: 1,
  hue: 0,
  bias: 0,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hsh = (i, k) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function rankKnobs(tune = {}) {
  const K = { ...RANK };
  if (tune.botrank != null && tune.botrank !== '') K.amount = +tune.botrank;
  for (const k in K) {
    const v = tune['botrank_' + k];
    if (v != null && v !== '') K[k] = +v;
  }
  return K;
}

export function rank(list, api, K) {
  const st = {};
  if (!(K.amount > 0)) return st;
  for (const bed of ['n', 's']) {
    const L = list.filter(
      (p) =>
        p.mat === 'leaf' &&
        !p.material &&
        p.occlCoded &&
        p.geometry?.position &&
        p.geometry.position[2] > 0 === (bed === 's'),
    );
    if (!L.length) continue;
    const cams = (bed === 'n' ? ['open', 'perch'] : ['door']).map((v) => api.cam(v));
    if (!(K[bed] > 0)) continue;
    const r = rankBed(L, cams, api, { ...K, amount: K.amount * K[bed] }, bed);
    if (r) st[bed] = r;
  }
  return st;
}

function rankBed(L, cams, api, K, bed) {
  let total = 0;
  for (const p of L) total += p.geometry.index.length / 3;
  const step = Math.max(1, Math.floor(total / 16000)),
    S = [];
  for (const p of L) {
    const P = p.geometry.position,
      I = p.geometry.index;
    for (let t = 0; t + 2 < I.length; t += 3 * step) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const w = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      if (!(w > 0)) continue;
      S.push((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3, w);
    }
  }
  const n = S.length / 4;
  if (n < 200) return null;
  const vis = new Float32Array(n);
  let dist = 0,
    dn = 0;
  for (const C of cams) {
    const W = 160,
      H = 90,
      D = new Float32Array(W * H).fill(1e9),
      cell = new Int32Array(n).fill(-1),
      dep = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const q = C.at(S[i * 4], S[i * 4 + 1], S[i * 4 + 2]);
      if (!q || q[0] < 0 || q[1] < 0 || q[0] >= 1 || q[1] >= 1) continue;
      const k = ((q[1] * H) | 0) * W + ((q[0] * W) | 0);
      cell[i] = k;
      dep[i] = q[2];
      if (q[2] < D[k]) D[k] = q[2];
    }
    for (let i = 0; i < n; i++)
      if (cell[i] >= 0 && dep[i] < D[cell[i]] + 0.35) {
        vis[i] += 1;
        dist += dep[i];
        dn++;
      }
  }
  if (dn < 50) return null;
  dist /= dn;
  const C0 = cams[0],
    span = clamp((K.size * 2 * dist * C0.tv * 16) / 9, 0.6, 2.2);
  const f = C0.f,
    rt = C0.r;
  const d2 = (i, c) => {
    const x = S[i * 4] - c[0],
      y = S[i * 4 + 1] - c[1],
      z = S[i * 4 + 2] - c[2],
      a = x * rt[0] + z * rt[2],
      b = x * f[0] + z * f[2];
    return a * a + y * y * 1.1 + b * b * 0.45;
  };
  const order = [];
  for (let i = 0; i < n; i++) if (vis[i]) order.push(i);
  const gs = span * 0.5,
    grid = new Map(),
    gk = (i) => {
      const u = Math.floor((S[i * 4] * rt[0] + S[i * 4 + 2] * rt[2]) / gs),
        v = Math.floor(S[i * 4 + 1] / gs);
      return (u + 500) * 1000 + v + 500;
    };
  for (const i of order) {
    const k = gk(i);
    let e = grid.get(k);
    if (!e) grid.set(k, (e = { w: 0, x: 0, y: 0, z: 0 }));
    const w = S[i * 4 + 3];
    e.w += w;
    e.x += S[i * 4] * w;
    e.y += S[i * 4 + 1] * w;
    e.z += S[i * 4 + 2] * w;
  }
  const cand = [...grid.values()]
    .map((e) => ({ c: [e.x / e.w, e.y / e.w, e.z / e.w], w: e.w }))
    .sort((a, b) => b.w - a.w || a.c[0] - b.c[0]);
  const cen = [],
    wmax = cand[0].w;
  for (const q of cand) {
    if (cen.length >= 14 || q.w < wmax * 0.06) break;
    const [x, y, z] = q.c;
    if (
      cen.every((c) => {
        const X = x - c[0],
          Y = y - c[1],
          Z = z - c[2],
          a = X * rt[0] + Z * rt[2],
          b = X * f[0] + Z * f[2];
        return a * a + Y * Y * 1.1 + b * b * 0.45 > span * span;
      })
    )
      cen.push(q.c);
  }
  const M = cen.length,
    lab = new Int16Array(n);
  const assign = () => {
    for (let i = 0; i < n; i++) {
      let b = 0,
        bd = 1e9;
      for (let m = 0; m < M; m++) {
        const d = d2(i, cen[m]);
        if (d < bd) {
          bd = d;
          b = m;
        }
      }
      lab[i] = b;
    }
  };
  for (let it = 0; it < 6; it++) {
    assign();
    const A = cen.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const w = S[i * 4 + 3] * (vis[i] ? 1 : 0.15),
        a = A[lab[i]];
      a[0] += S[i * 4] * w;
      a[1] += S[i * 4 + 1] * w;
      a[2] += S[i * 4 + 2] * w;
      a[3] += w;
    }
    A.forEach((a, m) => {
      if (a[3] > 0) cen[m] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]];
    });
  }
  assign();
  const side = clamp((api.sun[0] * rt[0] + api.sun[2] * rt[2]) * 4, -1, 1);
  const B = cen.map((c, m) => ({ m, c, w: 0, u: 0, v: 0, d: 0, uu: 0, vv: 0, adj: new Float32Array(M) }));
  const U = (i) => S[i * 4] * rt[0] + S[i * 4 + 2] * rt[2],
    Dp = (i) => S[i * 4] * f[0] + S[i * 4 + 2] * f[2];
  for (let i = 0; i < n; i++) {
    if (!vis[i]) continue;
    const b = B[lab[i]],
      w = S[i * 4 + 3];
    b.w += w;
    b.u += U(i) * w;
    b.v += S[i * 4 + 1] * w;
    b.d += Dp(i) * w;
  }
  for (const b of B) {
    if (b.w > 0) {
      b.u /= b.w;
      b.v /= b.w;
      b.d /= b.w;
    } else {
      b.u = b.c[0] * rt[0] + b.c[2] * rt[2];
      b.v = b.c[1];
      b.d = b.c[0] * f[0] + b.c[2] * f[2];
    }
  }
  for (let i = 0; i < n; i++) {
    if (!vis[i]) continue;
    const b = B[lab[i]],
      w = S[i * 4 + 3];
    b.uu += (U(i) - b.u) ** 2 * w;
    b.vv += (S[i * 4 + 1] - b.v) ** 2 * w;
  }
  for (const b of B) {
    b.su = Math.max(0.2, 1.4 * Math.sqrt(b.uu / (b.w || 1)));
    b.sv = Math.max(0.2, 1.4 * Math.sqrt(b.vv / (b.w || 1)));
  }
  for (const a of B)
    for (const b of B)
      if (a !== b && a.w > 0 && b.w > 0) {
        const e = Math.hypot((a.u - b.u) / (a.su + b.su), (a.v - b.v) / (a.sv + b.sv));
        if (e < 1.5) a.adj[b.m] = 1.5 - e;
      }
  const merit = (b) => b.v - 0.5 * b.d + 0.3 * Math.sqrt(b.w);
  for (const b of [...B].sort((a, c) => merit(c) - merit(a))) {
    let up = 0,
      dn2 = 0;
    for (let o = 0; o < M; o++)
      if (b.adj[o]) {
        if (B[o].proud === 1) up += b.adj[o];
        else if (B[o].proud === 0) dn2 += b.adj[o];
      }
    b.proud = up > dn2 ? 0 : 1;
    b.tl = (b.proud ? 1 : -1) * (0.7 + 0.3 * hsh(b.m, bed === 'n' ? 3 : 7));
  }
  const raw = (b, u, v) => {
    const x = (u - b.u) / b.su,
      y = (v - b.v) / b.sv,
      du = x - K.side * side,
      dv = y - K.rise;
    return -Math.min(Math.sqrt(du * du + K.vert * dv * dv), 2.4) + 0.15 * y;
  };
  for (const b of B) {
    b.rm = 0;
    b.rs = 0;
  }
  for (let i = 0; i < n; i++)
    if (vis[i]) {
      const b = B[lab[i]];
      b.rm += raw(b, U(i), S[i * 4 + 1]) * S[i * 4 + 3];
    }
  for (const b of B) b.rm /= b.w || 1;
  for (let i = 0; i < n; i++)
    if (vis[i]) {
      const b = B[lab[i]];
      b.rs += (raw(b, U(i), S[i * 4 + 1]) - b.rm) ** 2 * S[i * 4 + 3];
    }
  for (const b of B) b.rs = 1 / Math.max(0.25, Math.sqrt(b.rs / (b.w || 1)));
  const val = (x, y, z) => {
    const u = x * rt[0] + z * rt[2],
      d = x * f[0] + z * f[2];
    let m0 = 0,
      m1 = -1,
      e0 = 1e9,
      e1 = 1e9;
    for (let m = 0; m < M; m++) {
      const c = cen[m],
        X = x - c[0],
        Y = y - c[1],
        Z = z - c[2],
        a = X * rt[0] + Z * rt[2],
        q = X * f[0] + Z * f[2],
        e = a * a + Y * Y * 1.1 + q * q * 0.45;
      if (e < e0) {
        e1 = e0;
        m1 = m0;
        e0 = e;
        m0 = m;
      } else if (e < e1) {
        e1 = e;
        m1 = m;
      }
    }
    const b = B[m0];
    if (!(b.w > 0)) return 0;
    let r = 1.6 * Math.tanh(((raw(b, u, y) - b.rm) * b.rs * 0.6) / 1.3);
    let g = K.round * r + K.tone * b.tl;
    if (m1 >= 0) {
      const o = B[m1],
        gap = Math.sqrt(e1) - Math.sqrt(e0),
        back = b.proud < o.proud ? 1 : b.proud > o.proud ? 0.3 : 0.7;
      g -= K.seam * back * (1 - ss(0, span * (b.proud > o.proud ? 0.25 : 0.5), gap));
    }
    return g * (1 - 0.6 * ss(0.6, 2.0, d - b.d));
  };
  const P1 = bed === 'n' && K.calm > 0 ? cams[1] : null,
    spot = P1 && P1.at(0.8, 0.84, 3.5);
  const calm = (x, y, z) => {
    if (!spot) return 0;
    const q = P1.at(x, y, z);
    if (!q) return 0;
    return K.calm * (1 - ss(0.1, 0.3, Math.hypot((q[0] - 0.425) * 1.4, (q[1] - 0.48) * 1.2)));
  };
  const shape = (q, x, y, z) => {
    let s = (q - mean) * K.amount + K.bias;
    if (s > 0) {
      s = K.hi * Math.tanh((s * K.up) / K.hi);
      if (spot) s *= 1 - 0.85 * calm(x, y, z);
    } else s = -K.lo * Math.tanh(-s / K.lo);
    return s;
  };
  let mean = 0,
    mw = 0;
  const VS = [];
  for (let i = 0; i < n; i += 2)
    if (vis[i]) {
      const q = val(S[i * 4], S[i * 4 + 1], S[i * 4 + 2]);
      VS.push(q, S[i * 4 + 3]);
      mean += q * S[i * 4 + 3];
      mw += S[i * 4 + 3];
    }
  mean /= mw || 1;
  for (let it = 0; it < 4; it++) {
    let e = 0;
    for (let i = 0; i < VS.length; i += 2) {
      const q = VS[i] - mean;
      e += (q > 0 ? q * K.up : q) * VS[i + 1];
    }
    mean += e / (mw || 1);
  }
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const q = S[i * 4 + k];
      if (q < lo[k]) lo[k] = q;
      if (q > hi[k]) hi[k] = q;
    }
  const cellS = 0.15,
    inv = 1 / cellS;
  for (let k = 0; k < 3; k++) {
    lo[k] -= 0.3;
    hi[k] += 0.3;
  }
  const nx = Math.ceil((hi[0] - lo[0]) * inv) + 2,
    ny = Math.ceil((hi[1] - lo[1]) * inv) + 2,
    nz = Math.ceil((hi[2] - lo[2]) * inv) + 2,
    nxy = nx * ny;
  const G = new Float32Array(nxy * nz).fill(NaN);
  const at = (q, i, j, k) => {
    let v = G[q];
    if (v !== v) {
      const x = lo[0] + i * cellS,
        y = lo[1] + j * cellS,
        z = lo[2] + k * cellS;
      v = G[q] = shape(val(x, y, z), x, y, z);
    }
    return v;
  };
  for (const p of L) {
    const g = (p.geometry = { ...p.geometry, color: p.geometry.color.slice() }),
      P = g.position;
    for (let v = 0, N = P.length / 3; v < N; v++) {
      const x = clamp((P[v * 3] - lo[0]) * inv, 0, nx - 1.001),
        y = clamp((P[v * 3 + 1] - lo[1]) * inv, 0, ny - 1.001),
        z = clamp((P[v * 3 + 2] - lo[2]) * inv, 0, nz - 1.001),
        i = x | 0,
        j = y | 0,
        k = z | 0,
        a = x - i,
        b = y - j,
        c = z - k,
        q = i + j * nx + k * nxy;
      const l0 = at(q, i, j, k) * (1 - a) + at(q + 1, i + 1, j, k) * a,
        l1 = at(q + nx, i, j + 1, k) * (1 - a) + at(q + nx + 1, i + 1, j + 1, k) * a;
      const l2 = at(q + nxy, i, j, k + 1) * (1 - a) + at(q + nxy + 1, i + 1, j, k + 1) * a,
        l3 = at(q + nxy + nx, i, j + 1, k + 1) * (1 - a) + at(q + nxy + nx + 1, i + 1, j + 1, k + 1) * a;
      let s = (l0 * (1 - b) + l1 * b) * (1 - c) + (l2 * (1 - b) + l3 * b) * c;
      const g0 = api.gain(g, v);
      if (K.hue) {
        const w = K.hue * clamp(s / 0.5, -1, 1),
          C = g.color,
          o = v * 4;
        C[o] = Math.min(1, C[o] * (1 + w));
        C[o + 2] = Math.min(1, C[o + 2] * (1 - w));
      }
      if (s > 0) s *= 1 - 0.6 * ss(0.3, 1.0, g0);
      else s *= 0.4 + 0.6 * ss(-1.4, -0.5, g0);
      api.setGain(g, v, g0 + s);
    }
  }
  return { masses: M, span: +span.toFixed(2), proud: B.filter((b) => b.proud).length };
}
