import * as W from '../../layout.js';
import { Mesh, makeRng } from '../../gen/kit.js';
import { W as WING, pathX, LEAKPTS } from '../../gen/arch-wing-plan.js';
const { clamp, mix, ss, noise, fbm } = W;

const HB = 0.17,
  HW = 0.68;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]],
  len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
};
const area = (q) => {
  let s = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i],
      b = q[(i + 1) % q.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};
const ctr = (q) => [0, 1].map((k) => q.reduce((s, p) => s + p[k], 0) / q.length);
const bil = (q, a, b) => lp(lp(q[0], q[1], a), lp(q[3], q[2], a), b);
const segD = (p, a, b) => {
  const ex = b[0] - a[0],
    ez = b[1] - a[1],
    wx = p[0] - a[0],
    wz = p[1] - a[1],
    t = clamp((wx * ex + wz * ez) / (ex * ex + ez * ez || 1), 0, 1);
  return Math.hypot(wx - ex * t, wz - ez * t);
};
const inside = (q, p) =>
  q.every((a, i) => {
    const b = q[(i + 1) & 3];
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0;
  });
const quadD = (q, p) => (inside(q, p) ? 0 : Math.min(...q.map((a, i) => segD(p, a, q[(i + 1) & 3]))));

function ribbon() {
  const z0 = WING.floor1,
    z1 = WING.zt + HB,
    N = Math.max(8, Math.round((z0 - z1) / 0.05)),
    R = [];
  for (let i = 0; i <= N; i++) {
    const z = mix(z0, z1, i / N);
    let x = 0;
    for (let k = -6; k <= 6; k++) x += pathX(z + k * 0.15) / 13;
    R.push([x, z, 0, 0]);
  }
  for (let i = 0; i <= N; i++) {
    const a = R[Math.max(0, i - 8)],
      b = R[Math.min(N, i + 8)],
      e = ss(0, 1.6, Math.min(z0 - R[i][1], R[i][1] - z1));
    const sl = clamp((b[0] - a[0]) / (b[1] - a[1]), -0.45, 0.45) * 0.85 * e,
      l = Math.hypot(1, sl);
    R[i][2] = 1 / l;
    R[i][3] = -sl / l;
  }
  const S = [0];
  for (let i = 1; i <= N; i++) S.push(S[i - 1] + len(R[i], R[i - 1]));
  const L = S[N];
  const at = (s, u) => {
    s = clamp(s, 0, L);
    let i = Math.min(N - 1, Math.floor((s / L) * N));
    while (i > 0 && S[i] > s) i--;
    while (i < N - 1 && S[i + 1] < s) i++;
    const t = (s - S[i]) / (S[i + 1] - S[i]),
      r = R[i].map((v, k) => mix(v, R[i + 1][k], t));
    return [r[0] + r[2] * u, r[1] + r[3] * u];
  };
  const inv = (p) => {
    const bi = clamp(Math.round(((z0 - p[1]) / (z0 - z1)) * N), 0, N);
    let s = S[bi],
      u = 0;
    for (let k = 0; k < 4; k++) {
      const i = clamp(Math.round((s / L) * N), 0, N),
        c = at(s, 0),
        d = sub(p, c),
        ax = [R[i][2], R[i][3]];
      u = d[0] * ax[0] + d[1] * ax[1];
      s = clamp(s + (d[0] * ax[1] - d[1] * ax[0]), 0, L);
    }
    return [s, u];
  };
  return { at, inv, L };
}

function pieces(g, keep, weld) {
  const P = g.position,
    I = g.index,
    nv = P.length / 3,
    par = new Int32Array(nv).fill(-1);
  const f = (i) => {
    while (par[i] !== i) i = par[i] = par[par[i]];
    return i;
  };
  const T = [],
    key = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const v = I[t] * 3;
    if (!keep(P[v], P[v + 1], P[v + 2], I[t])) continue;
    T.push(t);
    for (let e = 0; e < 3; e++) {
      const i = I[t + e];
      if (par[i] >= 0) continue;
      par[i] = i;
      if (weld) {
        const k =
          Math.round(P[i * 3] * 500) + ',' + Math.round(P[i * 3 + 1] * 500) + ',' + Math.round(P[i * 3 + 2] * 500);
        const o = key.get(k);
        if (o === undefined) key.set(k, i);
        else par[i] = f(o);
      }
    }
    const a = f(I[t]);
    par[f(I[t + 1])] = a;
    par[f(I[t + 2])] = a;
  }
  const M = new Map();
  for (const t of T) {
    const r = f(I[t]);
    let c = M.get(r);
    if (!c) M.set(r, (c = { tris: [], vs: new Set() }));
    c.tris.push(t);
    for (let e = 0; e < 3; e++) c.vs.add(I[t + e]);
  }
  return [...M.values()];
}

function hull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const h = [],
    turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  for (const p of pts) {
    while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 1e-9) h.pop();
    h.push(p);
  }
  const lo = h.length + 1;
  for (let i = pts.length - 2; i >= 0; i--) {
    const p = pts[i];
    while (h.length >= lo && turn(h[h.length - 2], h[h.length - 1], p) <= 1e-9) h.pop();
    h.push(p);
  }
  h.pop();
  return h;
}

function box(H) {
  let best = null,
    ba = 1e9;
  for (let i = 0; i < H.length; i++) {
    const d = nrm(sub(H[(i + 1) % H.length], H[i])),
      e = [-d[1], d[0]];
    let a0 = 1e9,
      a1 = -1e9,
      b0 = 1e9,
      b1 = -1e9;
    for (const p of H) {
      const a = p[0] * d[0] + p[1] * d[1],
        b = p[0] * e[0] + p[1] * e[1];
      a0 = Math.min(a0, a);
      a1 = Math.max(a1, a);
      b0 = Math.min(b0, b);
      b1 = Math.max(b1, b);
    }
    const A = (a1 - a0) * (b1 - b0);
    if (A < ba) {
      ba = A;
      const P = (a, b) => [d[0] * a + e[0] * b, d[1] * a + e[1] * b];
      best =
        a1 - a0 >= b1 - b0
          ? [P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)]
          : [P(a1, b0), P(a1, b1), P(a0, b1), P(a0, b0)];
    }
  }
  return best;
}
function without(g, drop) {
  const I = g.index,
    J = new Uint32Array(I.length - drop.size * 3);
  let w = 0;
  for (let t = 0; t < I.length; t += 3)
    if (!drop.has(t)) {
      J[w++] = I[t];
      J[w++] = I[t + 1];
      J[w++] = I[t + 2];
    }
  return J;
}

function bond(q, rng, hold, out, depth = 0) {
  const w = (len(q[0], q[1]) + len(q[3], q[2])) / 2,
    h = (len(q[0], q[3]) + len(q[1], q[2])) / 2,
    A = w * h,
    lo = Math.min(w, h),
    hi = Math.max(w, h);
  const MIN = 0.3,
    r = rng(),
    want = r < 0.45 ? rng.range(0.7, 0.95) : r < 0.6 ? rng.range(0.18, 0.26) : rng.range(0.42, 0.58);
  const canU = w > 2 * MIN,
    canV = h > 2 * MIN;
  if ((!canU && !canV) || depth > 6 || (A < want * 1.25 && hi < 1.05 && hi / lo < 2.6)) {
    out.push(q);
    return;
  }
  let ax = w > h ? 0 : 1;
  if (canU && canV && hi / lo < 1.7 && rng() < 0.35) ax ^= 1;
  if (!canU) ax = 1;
  if (!canV) ax = 0;
  const L = ax ? h : w,
    cut = (t0, t1) => (ax ? [lp(q[0], q[3], t0), lp(q[1], q[2], t1)] : [lp(q[0], q[1], t0), lp(q[3], q[2], t1)]);
  let best = null,
    bs = -1e9;
  for (let k = 0; k < 14; k++) {
    const t = (MIN + rng() * (L - 2 * MIN)) / L,
      lean = rng.range(-0.05, 0.05) / L,
      t0 = clamp(t - lean, (MIN * 0.8) / L, 1 - (MIN * 0.8) / L),
      t1 = clamp(t + lean, (MIN * 0.8) / L, 1 - (MIN * 0.8) / L);
    const [a, b] = cut(t0, t1);
    let sc = rng() - (Math.abs(t - 0.5) < 0.08 ? 0.7 : 0);
    for (const p of hold) {
      const d = segD(p, a, b);
      if (d < 0.2) sc -= (10 * (0.2 - d)) / 0.2 + 5;
    }
    if (sc > bs) {
      bs = sc;
      best = [a, b];
    }
  }
  if (bs < -3) {
    out.push(q);
    return;
  }
  const [a, b] = best;
  if (ax) {
    bond([q[0], q[1], b, a], rng, hold, out, depth + 1);
    bond([a, b, q[2], q[3]], rng, hold, out, depth + 1);
  } else {
    bond([q[0], a, b, q[3]], rng, hold, out, depth + 1);
    bond([a, q[1], q[2], b], rng, hold, out, depth + 1);
  }
}

function stone(m, o) {
  const { S, la, lb, rng, H, paint } = o,
    step = o.step || 0.035;
  const lines = (L) => {
    const e = Math.min(0.04, L * 0.2),
      n = Math.max(1, Math.round((L - 2 * e) / step)),
      r = [0, e * 0.35, e * 0.7];
    for (let i = 0; i <= n; i++) r.push(e + ((L - 2 * e) * i) / n);
    r.push(L - e * 0.7, L - e * 0.35, L);
    return r.map((v) => v / L);
  };
  const U = lines(la),
    V = lines(lb),
    nu = U.length,
    nv = V.length,
    sd = rng() * 50;
  const lim = Math.min(la, lb) * 0.3,
    cap = Math.min(lim, o.maxBite ?? 0.06);
  const sides = [0, 1, 2, 3].map((s) => {
    const L = s & 1 ? lb : la,
      cut = o.cut === s,
      g = (o.gap ?? 0.004) * (o.gapK?.[s] ?? 1),
      g0 = cut ? 0.001 : g * rng.range(0.6, 1.4),
      g1 = cut ? 0.0015 : g * rng.range(0.6, 1.5);
    const chips = [];
    const nC = Math.round(L * (o.chips ?? 2) * rng.range(0.2, 1.7)),
      at = rng() * L;
    for (let c = 0; c < nC; c++) {
      const d = (o.chip ?? 0.012) * Math.exp(rng.gauss() * 0.55) * (cut ? 0.5 : 1),
        x = rng() < 0.6 ? clamp(at + rng.gauss() * 0.08, 0, L) : rng() * L;
      chips.push([x, Math.max(0.02, d * rng.range(1.8, 3.5)), d, rng() < 0.5 ? 1 : 0.4, rng.range(-0.4, 0.4)]);
    }
    return { L, cut, g0, g1, chips, s };
  });
  const cor = [0, 1, 2, 3].map((c) => {
    const cut = sides[c].cut || sides[(c + 3) & 3].cut;
    if (cut) return [0.004, 0.004, 0];
    if (o.brkAt === c || rng() < (o.brk ?? 0.2)) {
      const k = Math.min(cap * 1.5, Math.min(la, lb) * rng.range(0.15, 0.35));
      return [k * rng.range(0.7, 1.4), k * rng.range(0.7, 1.4), 1];
    }
    const r = (o.round ?? 0.01) * rng.range(0.6, 1.5);
    return [r, r, 0];
  });
  const bite = (s, t) => {
    const D = sides[s],
      L = D.L,
      d = t * L;
    let b = mix(D.g0, D.g1, t) + (D.cut ? 0 : (o.wander ?? 0.004) * fbm(d * 3.2 + sd, s * 7.3, 11, 2)),
      ch = 0;
    for (const c of D.chips) {
      let x = (d - c[0]) / c[1];
      x = x < 0 ? -x / (1 + c[4]) : x / (1 - c[4]);
      if (x < 1) {
        const v = c[2] * Math.min(1, (1 - x) * 1.5);
        b += v;
        ch = Math.max(ch, c[3] * Math.min(1, (1 - x) * 1.8));
      }
    }
    for (const end of [0, 1]) {
      const c = cor[(s + end) & 3],
        r = c[s & 1],
        r2 = c[(s + 1) & 1],
        e = end ? L - d : d;
      if (e < r) {
        const x = 1 - e / r;
        if (c[2]) {
          b += r2 * 0.6 * x * (0.85 + 0.3 * noise(e * 40, sd + s, 5));
          ch = Math.max(ch, 0.8);
        } else b += r2 * 0.5 * (1 - Math.sqrt(Math.max(0, 1 - x * x)));
      }
    }
    return [Math.min(b, lim), ch];
  };
  const bev = o.bev ?? 0.008;
  const prof = sides.map((D, s) =>
    (s & 1 ? V : U).map((t) => {
      const [b, ch] = bite(s, t);
      return [b + bev, ch];
    }),
  );
  const remap = (t, L, b0, b1) => {
    const R = Math.min(L / 2, Math.max(0.1, 2.5 * Math.max(b0, b1))),
      d = t * L;
    if (d < R) return (b0 + d * (1 - b0 / R)) / L;
    if (L - d < R) return (L - b1 - (L - d) * (1 - b1 / R)) / L;
    return t;
  };
  const G = new Float64Array(nu * nv * 3),
    E = new Float32Array(nu * nv * 3),
    b0 = m.n,
    i0 = m.ni;
  const roll = o.roll ?? 0.003,
    reach = o.reach ?? 0.05;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const g = j * nu + i;
      const A0 = prof[3][j],
        A1 = prof[1][j],
        B0 = prof[0][i],
        B1 = prof[2][i];
      const ta = remap(U[i], la, A0[0], A1[0]),
        tb = remap(V[j], lb, B0[0], B1[0]),
        p = S(ta, tb);
      const ea = Math.max(0, Math.min(ta * la - A0[0], (1 - ta) * la - A1[0])),
        eb = Math.max(0, Math.min(tb * lb - B0[0], (1 - tb) * lb - B1[0]));
      const e = Math.min(ea, eb),
        e2 = Math.max(ea, eb);
      const ch = Math.max(
        A0[1] * (1 - ss(0, 0.04, ta * la - A0[0])),
        A1[1] * (1 - ss(0, 0.04, (1 - ta) * la - A1[0])),
        B0[1] * (1 - ss(0, 0.04, tb * lb - B0[0])),
        B1[1] * (1 - ss(0, 0.04, (1 - tb) * lb - B1[0])),
      );
      const free = o.free ? o.free(p[0], p[1]) : 1,
        rk = 0.5 + noise(p[0] * 6 + sd, p[1] * 6, 3);
      const y = H(p[0], p[1], ta, tb) - free * (roll * rk * (1 - ss(0, reach, e)) ** 1.5 + ch * 0.003);
      G[g * 3] = p[0];
      G[g * 3 + 1] = y;
      G[g * 3 + 2] = p[1];
      E[g * 3] = e + bev;
      E[g * 3 + 1] = e2 + bev;
      E[g * 3 + 2] = ch;
      paint(p[0], p[1], e, ch, 0, y);
      m.v(p[0], y, p[1], 0, 1, 0, e + bev, e2 + bev);
    }
  const c0 = S(0, 0),
    c1 = S(1, 0),
    c3 = S(0, 1),
    ccw = (c1[0] - c0[0]) * (c3[1] - c0[1]) - (c1[1] - c0[1]) * (c3[0] - c0[0]) > 0;
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu - 1; i++) {
      const a = b0 + j * nu + i,
        b = a + 1,
        c = a + nu + 1,
        d = a + nu;
      if (ccw) m.quad(a, d, c, b);
      else m.quad(a, b, c, d);
    }
  const loop = [];
  for (let i = 0; i < nu - 1; i++) loop.push(i);
  for (let j = 0; j < nv - 1; j++) loop.push(j * nu + nu - 1);
  for (let i = nu - 1; i > 0; i--) loop.push((nv - 1) * nu + i);
  for (let j = nv - 1; j > 0; j--) loop.push(j * nu);
  const n = loop.length,
    sg = ccw ? 1 : -1;
  const outN = loop.map((g, k) => {
    const a = loop[(k + n - 1) % n],
      b = loop[(k + 1) % n];
    const d0 = nrm([G[g * 3] - G[a * 3], G[g * 3 + 2] - G[a * 3 + 2]]),
      d1 = nrm([G[b * 3] - G[g * 3], G[b * 3 + 2] - G[g * 3 + 2]]);
    const n0 = [d0[1] * sg, -d0[0] * sg],
      n1 = [d1[1] * sg, -d1[0] * sg],
      q = nrm([n0[0] + n1[0], n0[1] + n1[1]]),
      f = 1 / Math.max(0.7, q[0] * n0[0] + q[1] * n0[1]);
    return [q[0] * f, q[1] * f];
  });
  const dup = (v) => {
    if (m.n >= m.cap) m.grow();
    m.d.copyWithin(m.n * 20, v * 20, v * 20 + 20);
    return m.n++;
  };
  let prev = loop.map((g) => b0 + g);
  if (o.crisp) prev = prev.map(dup);
  const rings = o.rings || [
    [1, 0.9],
    [1, -1],
  ];
  rings.forEach(([fo, dr, split], r) => {
    const cur = [];
    if (split && o.crisp) prev = prev.map(dup);
    for (let k = 0; k < n; k++) {
      const g = loop[k],
        w = bev * (0.8 + 0.4 * noise(G[g * 3] * 8, G[g * 3 + 2] * 8 + sd, 9)) + E[g * 3 + 2] * (o.chipW ?? 0.005);
      let x = G[g * 3] + outN[k][0] * w * fo,
        z = G[g * 3 + 2] + outN[k][1] * w * fo;
      const y =
        dr < 0
          ? Math.min(o.bot ?? -0.05, G[g * 3 + 1] - 0.03)
          : typeof dr === 'function'
            ? dr(G[g * 3 + 1], w)
            : G[g * 3 + 1] - w * dr;
      if (o.rough && r > 1) {
        const q = (noise(x * 14 + y * 9, z * 14 - y * 11, 4) - 0.5) * o.rough;
        x += outN[k][0] * q;
        z += outN[k][1] * q;
      }
      paint(x, z, 0, E[g * 3 + 2], r + 1, y);
      cur.push(m.v(x, y, z, 0, 1, 0, bev * (1 - Math.min(1, fo)), E[g * 3 + 1]));
    }
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      if (ccw) m.quad(prev[k], prev[k2], cur[k2], cur[k]);
      else m.quad(prev[k], cur[k], cur[k2], prev[k2]);
    }
    prev = cur;
  });
  m.smooth(b0, i0);
}

function cushion(m, rng, x, y, z, r, ang, th) {
  const K = 9,
    ca = Math.cos(ang),
    sa = Math.sin(ang),
    el = rng.range(0.5, 0.85),
    b0 = m.n,
    i0 = m.ni;
  m.col = [0.05, 0.06, 0.022];
  m.ao = 1;
  m.ex = [0, 1, 0.3, Math.floor(rng() * 100)];
  m.wind = [-4, 1, -1, 0];
  const c = m.v(x, y + th, z, 0, 1, 0, r, r),
    R = Array.from({ length: K }, () => r * rng.range(0.65, 1.3));
  [
    [0.55, 0.8, 0.95],
    [0.85, 0.4, 0.8],
    [1.05, -0.6, 0.6],
  ].forEach(([s, hh, ao]) => {
    m.ao = ao;
    for (let i = 0; i < K; i++) {
      const a = (i / K) * 6.2832,
        u = Math.cos(a) * R[i] * s,
        v = Math.sin(a) * R[i] * s * el;
      m.v(x + u * ca - v * sa, y + th * hh, z + u * sa + v * ca, 0, 1, 0, r * (1 - s), r);
    }
  });
  for (let i = 0; i < K; i++) {
    const a = c + 1 + i,
      b = c + 1 + ((i + 1) % K);
    m.tri(c, b, a);
    for (let j = 0; j < 2; j++) {
      m.tri(a + j * K, b + j * K, b + (j + 1) * K);
      m.tri(a + j * K, b + (j + 1) * K, a + (j + 1) * K);
    }
  }
  m.smooth(b0, i0);
}

export function buildPave(parts, hold, opt = {}) {
  const site = (W.SITES || []).find((s) => s.id === 'drop');
  if (!site?.to || !WING) return null;
  const C = [site.to[0], site.to[2]],
    reach = opt.reach ?? 4.3;
  if (!hold?.length) hold = [C];
  const holdD = (x, z) => {
    let d = 9;
    for (let i = 0; i < hold.length; i++)
      d = Math.min(d, segD([x, z], hold[i], hold[Math.min(i + 1, hold.length - 1)]));
    return d;
  };
  const free = (x, z) => ss(0.12, 0.4, holdD(x, z));
  const pv = parts.find(
    (p) => p.name === 'arch-wing-pave' && p.mat === 'pave' && p.geometry?.wind && p.geometry.index && !p.material,
  );
  if (!pv) return null;
  const g = pv.geometry,
    P = g.position,
    Wd = g.wind,
    Rb = ribbon(),
    zEnd = WING.zt + HB;
  const near = (x, y, z) => z > WING.zt - HB - 0.02 && z < zEnd + reach + 1.2;
  const byId = new Map(),
    under = [];
  for (const pc of pieces(g, near, false)) {
    const v = g.index[pc.tris[0]],
      tag = Wd[v * 4];
    if (tag > -3.5) {
      if (pc.tris.length <= 4 && P[v * 3 + 1] < -0.008) under.push(pc);
      continue;
    }
    const id = Math.floor(-tag - 4);
    let f = byId.get(id);
    if (!f) byId.set(id, (f = { id, tris: [], pts: [], col: [0, 0, 0], n: 0, y: 0 }));
    f.tris.push(...pc.tris);
    const k = 0.82 + 0.36 * g.extra[v * 4 + 3];
    for (const i of pc.vs) {
      f.pts.push([P[i * 3], P[i * 3 + 2]]);
      if (g.normal[i * 3 + 1] > 0.9) {
        for (let c = 0; c < 3; c++) f.col[c] += g.color[i * 4 + c] * k;
        f.y += P[i * 3 + 1];
        f.n++;
      }
    }
  }
  const flags = [...byId.values()].filter((f) => f.n);
  for (const f of flags) {
    f.h = hull(f.pts);
    f.c = ctr(f.h);
    f.col = f.col.map((v) => v / f.n);
    f.y /= f.n;
    f.A = Math.abs(area(f.h));
    f.band = f.c[1] < zEnd;
    const su = f.h.map(Rb.inv);
    f.su = su;
    f.s0 = Math.min(...su.map((q) => q[0]));
    f.s1 = Math.max(...su.map((q) => q[0]));
    f.u0 = Math.min(...su.map((q) => q[1]));
    f.u1 = Math.max(...su.map((q) => q[1]));
  }
  const path = flags.filter((f) => !f.band);
  let s0 = Rb.L - reach;
  for (let it = 0; it < 20; it++) {
    const x = path.find((f) => f.s0 < s0 - 0.03 && f.s1 > s0 + 0.03);
    if (!x) break;
    s0 = x.s1 + 0.005;
  }
  const mine = path.filter((f) => f.s0 > s0 - 0.04);
  if (mine.length < 4) return null;
  s0 = Math.min(...mine.map((f) => f.s0)) - 0.003;
  const inner = mine.filter((f) => Math.abs((f.u0 + f.u1) / 2) < HW),
    outer = mine.filter((f) => !inner.includes(f));
  if (inner.some((f) => f.u0 < -HW - 0.06 || f.u1 > HW + 0.06)) return null;
  let A = 0;
  const mean = [0, 0, 0];
  for (const f of inner) {
    A += f.A;
    for (let c = 0; c < 3; c++) mean[c] += f.col[c] * f.A;
  }
  if (A < 0.85 * 2 * HW * (Rb.L - s0)) return null;
  for (let c = 0; c < 3; c++) mean[c] /= A;
  const rng = makeRng(opt.seed ?? 7),
    m = new Mesh(40000);
  const leak = (x, z) => {
    let w = 0;
    for (const [lx, lz, r, s] of LEAKPTS) {
      const px = pathX(lz),
        t = clamp((x - lx) / (px - lx), 0, 1);
      w = Math.max(w, s * Math.exp(-((x - mix(lx, px, t * 0.6)) ** 2 + (z - lz) ** 2) / (r * r * 1.3)));
    }
    return w;
  };
  const bays = [];
  for (const f of outer.sort((a, b) => a.s0 - b.s0)) {
    const sg = Math.sign((f.u0 + f.u1) / 2),
      e = Math.max(Math.abs(f.u0), Math.abs(f.u1)),
      b = bays.find((b) => b.sg === sg && f.s0 < b.s1 + 0.05);
    if (b) {
      b.s1 = Math.max(b.s1, f.s1);
      b.e = Math.max(b.e, e);
    } else bays.push({ sg, s0: f.s0 - 0.003, s1: f.s1 + 0.003, e: e + 0.003 });
  }
  const edgeD = (s, u) => {
    let d = HW - Math.abs(u);
    for (const b of bays)
      if (s > b.s0 - 0.3 && s < b.s1 + 0.3 && u * b.sg > 0) {
        const inb = Math.min(b.e - u * b.sg, Math.min(s - b.s0, b.s1 - s));
        d = Math.max(d, inb);
      }
    return d;
  };
  const toW = (q) => Rb.at(q[1], q[0]),
    toL = (p) => {
      const [s, u] = Rb.inv(p);
      return [u, s];
    };
  const walkU = (s) => 0.08 * Math.sin(s * 1.3) + 0.05;
  const walk = (s, u) => Math.exp(-(((u - walkU(s)) / 0.36) ** 2));
  const holdL = hold.map(toL),
    cells = [];
  const cuts = [s0, ...bays.flatMap((b) => [b.s0, b.s1]).filter((s) => s > s0 + 0.2 && s < Rb.L - 0.2), Rb.L].sort(
    (a, b) => a - b,
  );
  const spans = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i],
      b = cuts[i + 1],
      n = Math.max(1, Math.round((b - a) / 1.5));
    let prev = [a, a];
    for (let k = 1; k <= n; k++) {
      let nx = [b, b];
      if (k < n) {
        const c = mix(a, b, k / n) + rng.range(-0.15, 0.15),
          l = rng.range(-0.1, 0.1);
        nx = [c - l, c + l];
      }
      spans.push([
        [-HW, prev[0]],
        [HW, prev[1]],
        [HW, nx[1]],
        [-HW, nx[0]],
      ]);
      prev = nx;
    }
  }
  for (const q of spans) bond(q, rng, holdL, cells);
  for (const b of bays) {
    const u0 = b.sg < 0 ? -b.e : HW,
      u1 = b.sg < 0 ? -HW : b.e;
    bond(
      [
        [u0, b.s0],
        [u1, b.s0],
        [u1, b.s1],
        [u0, b.s1],
      ],
      rng,
      holdL,
      cells,
    );
  }
  const col = [0, 0, 0],
    ex = [0, 0, 0, 0],
    wd = [-1, 0, -1, 0];
  const stats = { old: mine.length, flags: 0, cracked: 0, curbs: 0 };
  const tones = cells.map(() => clamp(rng.gauss() * 0.08, -0.15, 0.15));
  const run = (x, z) => ss(0.44, 0.6, fbm(x * 1.9, z * 1.9, 301, 2));
  const tag = (kind, ang) => -(1 + kind + 0.9 * ((((ang % Math.PI) + Math.PI) % Math.PI) / Math.PI));
  const MAKE = [0, 1, 0, 2, 1, 0, 1, 3, 0, 2, 1, 0];
  const m0 = rng.int(0, 11);
  const lay = (q, i, o = {}) => {
    const r = makeRng(1000 + i * 77 + (opt.seed ?? 7));
    const la = (len(q[0], q[1]) + len(q[3], q[2])) / 2,
      lb = (len(q[0], q[3]) + len(q[1], q[2])) / 2,
      c = ctr(q),
      cw = o.world ? c : toW(c);
    const map = o.world ? (p) => p : toW,
      S = (a, b) => map(bil(q, a, b));
    const su = o.world ? (x, z) => [Rb.L, x - Rb.at(Rb.L, 0)[0]] : (x, z) => Rb.inv([x, z]);
    const wq = [S(0, 0), S(1, 0), S(1, 1), S(0, 1)];
    if (area(wq) < 0) wq.reverse();
    const held = hold.some((h) => quadD(wq, h) < 0.25);
    const [cs, cu] = su(cw[0], cw[1]),
      wk = walk(cs, cu),
      wet = leak(cw[0], cw[1]);
    const make = o.make ?? MAKE[(i + m0) % MAKE.length];
    const hard = [0.85, 0.6, 0.15, 0.35][make] + r.range(-0.1, 0.1);
    const tn = 1 + tones[i % tones.length] * (o.band ? 0.5 : 1) + (o.band ? 0.06 : 0),
      hue = r.range(-1, 1),
      rnd = make * 100 + r.int(0, 99);
    const base = [mean[0] * tn * (1 + 0.05 * hue), mean[1] * tn, mean[2] * tn * (1 - 0.07 * hue)];
    const ax = la >= lb ? sub(S(1, 0), S(0, 0)) : sub(S(0, 1), S(0, 0)),
      ang = Math.atan2(ax[1], ax[0]) + (r() < 0.75 ? Math.PI / 2 : 0) + r.range(-0.06, 0.06);
    const age = clamp(0.3 + 0.5 * (1 - hard) + 0.25 * wk, 0, 1);
    const y0 = (o.y ?? 0.002) + (r() < 0.3 ? -r.range(0.003, 0.006) : r.range(-0.001, 0.003)) - wet * 0.002;
    const ta = r() * 6.283,
      tm = r.range(0.006, 0.016) * (o.band ? 0.4 : 1),
      tx = Math.cos(ta) * tm,
      tz = Math.sin(ta) * tm;
    const dish =
      (0.002 + 0.005 * wk) * (1.3 - 0.6 * hard) * clamp(Math.min(la, lb) / 0.4, 0.5, 1.2) + (o.band ? 0.005 : 0);
    const dc = [r.range(0.35, 0.65), r.range(0.35, 0.65)],
      sd = r() * 30;
    const hollow = (a, b) => {
      const da = (a - dc[0]) * 2.2,
        db = (b - dc[1]) * 1.8;
      return Math.exp(-(da * da + db * db) * 1.2);
    };
    const far = o.world ? 1 : ss(s0, s0 + 0.6, cs) * 0.6 + 0.4;
    const H0 = (x, z, a, b) => {
      const h =
        y0 +
        far * clamp(tx * (x - cw[0]) + tz * (z - cw[1]), -0.008, 0.006) -
        dish * hollow(a, b) * far +
        (noise(x * 3 + sd, z * 3, 5) - 0.5) * 0.003;
      return mix(0, clamp(h, -0.009, o.band ? 0.012 : 0.006), free(x, z));
    };
    const mk = (dy, lean) => (x, z, a, b) => Math.max(-0.01, H0(x, z, a, b) + free(x, z) * (dy + lean * (a - 0.5)));
    const tg = tag(0, ang),
      own = r.range(0.6, 1.2);
    const paint = (x, z, e, ch, ring) => {
      const [s, u] = su(x, z),
        w = walk(s, u),
        marg = o.band ? ss(0.45, 1.0, Math.abs(u)) * 0.8 : 1 - ss(0.02, 0.34, edgeD(s, u));
      const nz = fbm(x * 2.6, z * 2.6, 307, 2),
        lw = leak(x, z),
        calm = ss(0.15, 0.4, holdD(x, z));
      col[0] = base[0];
      col[1] = base[1];
      col[2] = base[2];
      m.ao = ring > 1 ? 0.8 : ring ? 0.95 : 1;
      ex[0] = clamp(w * (0.8 + 0.4 * (1 - hard)) * (0.8 + 0.4 * nz) + (o.band ? 0.25 * w : 0), 0, 1);
      ex[1] = clamp((0.15 + 0.75 * marg + 0.5 * lw) * own * run(x, z) * (1 - 0.75 * w) * (0.3 + 0.7 * calm), 0, 1);
      ex[2] = clamp(lw * 1.1, 0, 1);
      ex[3] = rnd;
      wd[0] = tg;
      wd[1] = marg * (0.55 + 0.45 * calm);
      wd[2] = -(1 + clamp(ch, 0, 1));
      wd[3] = clamp(-H0(x, z, 0.5, 0.5) * 80, 0, 1);
    };
    m.col = col;
    m.ex = ex;
    m.wind = wd;
    const close = len(cw, C) < 2.2;
    const common = {
      rng: r,
      paint,
      free,
      crisp: true,
      gap: o.band ? 0.002 : mix(0.002, 0.004, 1 - wk * 0.7),
      wander: 0.004,
      chip: 0.007 + 0.008 * age,
      chips: 1.8,
      brk: held ? 0 : 0.18,
      maxBite: 0.045,
      round: 0.004 + 0.005 * age,
      bev: 0.0035 + 0.002 * age,
      chipW: 0.004,
      roll: 0.001 + 0.0015 * age,
      reach: 0.04 + 0.03 * age,
      step: close ? 0.03 : 0.06,
      bot: -0.06,
      rings: [
        [1, 0.8],
        [1, -1, 1],
      ],
    };
    stats.flags++;
    const big = Math.max(la, lb);
    if (!held && big > 0.5 && Math.min(la, lb) > 0.28 && (o.crack || r() < 0.12)) {
      stats.cracked++;
      const cross = la >= lb,
        L = cross ? la : lb,
        a0 = r.range(0.35, 0.65),
        a1 = clamp(a0 + r.range(-0.2, 0.2), 0.25, 0.75),
        K = 16,
        ph = new Array(K + 1).fill(0);
      const split = (i0, i1, amp) => {
        if (i1 - i0 < 2) return;
        const k = (i0 + i1) >> 1;
        ph[k] = (ph[i0] + ph[i1]) / 2 + r.range(-amp, amp) / L;
        split(i0, k, amp * 0.6);
        split(k, i1, amp * 0.6);
      };
      split(0, K, 0.02);
      const F = (t) => {
        const x = clamp(t, 0, 1) * K,
          k = Math.min(K - 1, Math.floor(x));
        return mix(a0, a1, t) + mix(ph[k], ph[k + 1], x - k);
      };
      const gp = r.range(0.0008, 0.0018) / L,
        mp = (s, t) => (cross ? S(s, t) : S(t, s));
      for (const k of [0, 1]) {
        const at = (u, t) => (k ? mix(F(t) + gp, 1, u) : u * (F(t) - gp)),
          w = L * (k ? 1 - a0 : a0),
          Hk = mk(k ? -r.range(0.003, 0.005) : 0.001, (k ? 1 : -0.5) * r.range(0.003, 0.008));
        stone(m, {
          ...common,
          S: (u, v) => (cross ? mp(at(u, v), v) : mp(at(v, u), u)),
          la: cross ? w : la,
          lb: cross ? lb : w,
          cut: (cross ? [1, 3] : [2, 0])[k],
          brk: 0.1,
          chips: 1.0,
          bev: 0.003,
          step: 0.022,
          H: (x, z, u, v) => (cross ? Hk(x, z, at(u, v), v) : Hk(x, z, u, at(v, u))),
        });
      }
    } else stone(m, { ...common, S, la, lb, H: H0 });
    if (!held && !o.band)
      for (let s = 0; s < 4; s++) {
        const t = r.range(0.15, 0.85),
          p = s === 0 ? S(t, 0) : s === 1 ? S(1, t) : s === 2 ? S(t, 1) : S(0, t),
          [ps, pu] = su(p[0], p[1]);
        const marg = 1 - ss(0.05, 0.45, edgeD(ps, pu)),
          grow = (marg + leak(p[0], p[1]) * 0.6) * (1 - walk(ps, pu)) * (0.3 + run(p[0], p[1]));
        if (r() < grow * 0.4 && holdD(p[0], p[1]) > 0.45) {
          const a = S(0, 0),
            b = s & 1 ? S(0, 1) : S(1, 0),
            an = Math.atan2(b[1] - a[1], b[0] - a[0]),
            n = r.int(3, 7);
          for (let k = 0; k < n; k++) {
            const d = (k - n / 2) * 0.03 * r.range(0.7, 1.3),
              o2 = r.gauss() * 0.008;
            cushion(
              m,
              r,
              p[0] + Math.cos(an) * d - Math.sin(an) * o2,
              -0.008,
              p[1] + Math.sin(an) * d + Math.cos(an) * o2,
              r.range(0.018, 0.035),
              an,
              r.range(0.012, 0.02),
            );
          }
        }
      }
  };
  const fore = cells
    .map((q, i) => [i, len(toW(ctr(q)), C) < 1.6 && !holdL.some((h) => inside(q, h)) ? Math.abs(area(q)) : 0])
    .sort((a, b) => b[1] - a[1])[0]?.[0];
  cells.forEach((q, i) => lay(q, i, { crack: i === fore }));
  const FILL = [0.085, 0.074, 0.058];
  const fill = (u0, u1, a, b, y = -0.014) => {
    const nu = Math.ceil((u1 - u0) / 0.12),
      nv = Math.ceil((b - a) / 0.12),
      b0 = m.n;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = mix(u0, u1, i / nu),
          s = mix(a, b, j / nv),
          p = Rb.at(s, u),
          marg = 1 - ss(0.02, 0.4, edgeD(s, u)),
          nz = fbm(p[0] * 2.6, p[1] * 2.6, 301, 2);
        m.col = FILL;
        m.ao = 0.85;
        m.ex = [
          0,
          clamp((0.4 + 0.7 * marg + 0.5 * leak(p[0], p[1])) * run(p[0], p[1]) * (1 - 0.7 * walk(s, u)), 0, 1),
          0.4,
          50,
        ];
        m.wind = [-3, marg, -1, 1];
        m.v(p[0], y + (nz - 0.5) * 0.003 + marg * 0.002, p[1], 0, 1, 0, 0, 0);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const k = b0 + j * (nu + 1) + i;
        m.quad(k, k + 1, k + nu + 2, k + nu + 1);
      }
  };
  fill(-HW - 0.02, HW + 0.02, s0 - 0.01, Rb.L);
  for (const b of bays) fill(b.sg < 0 ? -b.e - 0.02 : HW, b.sg < 0 ? -HW : b.e + 0.02, b.s0 - 0.02, b.s1 + 0.02);
  const drop = new Set(mine.flatMap((f) => f.tris));
  const inMine = (x, z) => {
    if (z < WING.zt - HB - 0.01 || z > Rb.at(s0, 0)[1] + 0.4) return false;
    if (z < zEnd) return bands.some((f) => quadD(f.q, [x, z]) < 0.03);
    const [s, u] = Rb.inv([x, z]);
    return (
      s > s0 - 0.005 &&
      (Math.abs(u) < HW + 0.03 ||
        bays.some((b) => s > b.s0 - 0.03 && s < b.s1 + 0.03 && u * b.sg > 0 && Math.abs(u) < b.e + 0.03))
    );
  };
  const bands = flags.filter((f) => f.band && f.A > 0.3);
  for (const f of bands) {
    f.q = box(f.h);
    const [a, b, c, d] = f.q;
    for (const t of f.tris) drop.add(t);
    const ts = [0, 0.3 + rng.range(-0.04, 0.04), 0.68 + rng.range(-0.04, 0.04), 1];
    for (let k = 0; k < 3; k++) {
      const l0 = k ? 0.02 : 0,
        l1 = k < 2 ? 0.02 : 0;
      lay([lp(a, b, ts[k] - l0), lp(a, b, ts[k + 1] - l1), lp(d, c, ts[k + 1] + l1), lp(d, c, ts[k] + l0)], 100 + k, {
        world: true,
        band: true,
        y: 0.006,
        crack: k === 1,
      });
    }
    m.col = FILL;
    m.ao = 0.85;
    m.ex = [0, 0.3, 0.4, 50];
    m.wind = [-3, 0.5, -1, 1];
    const v = [a, b, c, d].map((p) => m.v(p[0], -0.016, p[1], 0, 1, 0, 0, 0));
    m.quad(v[0], v[3], v[2], v[1]);
  }
  for (const pc of under) {
    const pts = [...pc.vs].map((i) => [P[i * 3], P[i * 3 + 2]]),
      c = ctr(pts);
    if (inMine(c[0], c[1])) for (const t of pc.tris) drop.add(t);
  }
  const edits = new Map([[pv, without(g, drop)]]);
  const st = parts.find((p) => p.name === 'arch-wing-stone' && p.mat === 'stone' && p.geometry?.index && !p.material);
  if (st) {
    const G = st.geometry,
      Q = G.position,
      gone = new Set();
    for (const pc of pieces(G, (x, y, z) => y < 0.3 && z > zEnd - 0.05 && z < zEnd + reach + 1, true)) {
      let top = -9,
        bot = 9,
        ty = 0,
        tn = 0;
      const pts = [],
        cc = [0, 0, 0];
      for (const i of pc.vs) {
        const y = Q[i * 3 + 1];
        top = Math.max(top, y);
        bot = Math.min(bot, y);
        pts.push([Q[i * 3], Q[i * 3 + 2]]);
        if (G.normal[i * 3 + 1] > 0.9) {
          ty += y;
          tn++;
          for (let c = 0; c < 3; c++) cc[c] += G.color[i * 4 + c];
        }
      }
      if (!tn || top > 0.11 || top < 0.02 || bot > -0.08 || pc.vs.size > 200) continue;
      const q = box(hull(pts)),
        L = len(q[0], q[1]),
        D = len(q[0], q[3]),
        c = ctr(q);
      if (D > 0.2 || D < 0.07 || L < 0.2 || L > 1.2) continue;
      const [s, u] = Rb.inv(c);
      if (s < s0 - 0.1 || Math.abs(u) > 1.8) continue;
      for (const t of pc.tris) gone.add(t);
      const r = makeRng(500 + stats.curbs * 31 + (opt.seed ?? 7)),
        y0 = ty / tn,
        base = cc.map((v) => v / tn),
        close = quadD(q, C) < 0.5;
      const parts_ = !close && L > 0.5 && r() < 0.45 ? [0, r.range(0.3, 0.7), 1] : [0, 1];
      for (let k = 0; k + 1 < parts_.length; k++) {
        const t0 = parts_[k],
          t1 = parts_[k + 1],
          l = L * (t1 - t0);
        const sh = close ? 0.003 : 0.012,
          o0 = r.range(-sh, sh),
          o1 = r.range(-sh, sh),
          e = nrm(sub(q[3], q[0]));
        const mv = (p, o) => [p[0] + e[0] * o, p[1] + e[1] * o];
        const qq = [
          mv(lp(q[0], q[1], t0), o0),
          mv(lp(q[0], q[1], t1), o1),
          mv(lp(q[3], q[2], t1), o1),
          mv(lp(q[3], q[2], t0), o0),
        ];
        const k1 = close ? 0.3 : 1,
          dy = r.range(-0.014, 0.006) * k1,
          ta = r.range(-0.014, 0.014) * k1,
          tb = r.range(-0.008, 0.008) * k1,
          tn2 = r.range(0.9, 1.08),
          rnd = (r() < 0.5 ? 100 : 0) + r.int(0, 99),
          age = r.range(0.4, 1),
          sd = r() * 20;
        const S = (a, b) => bil(qq, a, b);
        const mid = S(0.5, 0),
          mid2 = S(0.5, 1),
          side0 = Math.abs(Rb.inv(mid)[1]) < Math.abs(Rb.inv(mid2)[1]) ? 0 : 1;
        const col2 = base.map((v) => v * tn2),
          ex2 = [0, 0, 0, rnd],
          axv = sub(qq[1], qq[0]),
          wd2 = [tag(1, Math.atan2(axv[1], axv[0]) + Math.PI / 2), 0, -1, 0];
        m.col = col2;
        m.ex = ex2;
        m.wind = wd2;
        const lw = leak(c[0], c[1]);
        stone(m, {
          S,
          la: l,
          lb: D,
          rng: r,
          step: 0.025,
          gap: 0.004,
          wander: 0.006,
          chip: close ? 0.012 : 0.018,
          chips: 4,
          brk: close ? 0.25 : 0.5,
          maxBite: 0.035,
          round: 0.01 + 0.01 * age,
          bev: 0.008 + 0.008 * age,
          roll: 0.004,
          reach: 0.03,
          bot: -0.12,
          rough: 0.006,
          chipW: 0.006,
          rings: [
            [0.5, 0.2],
            [0.85, 0.6],
            [1, 1.2],
            [1, (y, w) => Math.min(y - w * 1.3, 0.03)],
            [1.05, (y, w) => Math.min(y - w * 1.4, 0.0)],
            [1.05, -1],
          ],
          H: (x, z, a, b) =>
            y0 +
            dy +
            ta * (a - 0.5) +
            tb * (b - 0.5) -
            0.004 * Math.sin(a * 3.14) * age +
            (noise(x * 7 + sd, z * 7, 8) - 0.5) * 0.006,
          paint: (x, z, e2, ch, ring, y) => {
            const nz = fbm(x * 3, z * 3, 77, 2),
              d0 = segD([x, z], qq[side0 ? 3 : 0], qq[side0 ? 2 : 1]) / D;
            m.ao = ring > 3 ? mix(0.6, 0.95, ss(-0.02, 0.05, y)) : 1;
            ex2[0] = 0.3 * (1 - d0) * age;
            ex2[1] = clamp((0.25 + 0.6 * ss(0.3, 1, d0) + 0.3 * lw + (ring > 3 ? 0.2 : 0)) * ss(0.35, 0.62, nz), 0, 1);
            ex2[2] = clamp(lw + (ring > 3 ? 0.3 : 0), 0, 1);
            wd2[1] = clamp(d0, 0, 1);
            wd2[2] = -(1 + clamp(ch, 0, 1));
            wd2[3] = 0;
          },
        });
        stats.curbs++;
      }
    }
    if (gone.size) edits.set(st, without(G, gone));
  }
  for (const p of parts) {
    if (!/^(paveA-soil|paveA-grit|paveB-moss)$/.test(p.name || '') || !p.geometry?.index) continue;
    const I = p.geometry.index,
      X = p.geometry.position,
      gone = new Set();
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      if (inMine((X[a] + X[b] + X[c]) / 3, (X[a + 2] + X[b + 2] + X[c + 2]) / 3)) gone.add(t);
    }
    if (gone.size) edits.set(p, without(p.geometry, gone));
  }
  stats.tris = m.tris;
  stats.mean = mean.map((v) => +v.toFixed(3));
  return { geometry: m.build(), edits, inMine, stats };
}
