const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const nrm = (a) => {
  const l = len(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const perp = (v, t) => mad(v, t, -dot(v, t));
const rot = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
};
const P3 = (A, v) => [A[v * 3], A[v * 3 + 1], A[v * 3 + 2]];
const D2R = Math.PI / 180,
  UP = [0, 1, 0],
  DOWN = [0, -1, 0];
function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.j = (k = 1) => (r() * 2 - 1) * k;
  return r;
}
const keyed = (K, u, d = 0) => {
  if (K == null) return d;
  if (typeof K === 'number') return K;
  if (typeof K[0] === 'number') return mix(K[0], K[1], ss(0, 1, u));
  let i = 0;
  while (i < K.length - 2 && K[i + 1][0] < u) i++;
  const A = K[i],
    B = K[Math.min(K.length - 1, i + 1)];
  return A === B ? A[1] : mix(A[1], B[1], ss(A[0], B[0], u));
};

function triArea(g, t0, t1) {
  const I = g.index,
    P = g.position;
  let s = 0;
  for (let t = t0; t < t1; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    s += Math.sqrt(x * x + y * y + z * z);
  }
  return s / 2;
}

function runs(g) {
  const I = g.index,
    E = g.extra,
    W = g.wind,
    out = [];
  let cur = null;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      o = a * 4;
    const lo = a < b ? (a < c ? a : c) : b < c ? b : c,
      hi = a > b ? (a > c ? a : c) : b > c ? b : c;
    if (
      !cur ||
      lo > cur.hi + 1 ||
      hi < cur.lo - 1 ||
      E[o] !== cur.x ||
      E[o + 2] !== cur.z ||
      W[o + 1] !== cur.ph ||
      E[o + 1] !== cur.y
    )
      out.push((cur = { t0: t, t1: t, lo, hi, x: E[o], y: E[o + 1], z: E[o + 2], w: E[o + 3], ph: W[o + 1] }));
    cur.t1 = t + 3;
    if (hi > cur.hi) cur.hi = hi;
    if (lo < cur.lo) cur.lo = lo;
  }
  return out;
}

function rachis(g, r) {
  const U = g.uv,
    P = g.position,
    M = new Map();
  for (let v = r.lo; v <= r.hi; v++) {
    const k = U[v * 2 + 1];
    let c = M.get(k);
    if (!c) M.set(k, (c = [0, 0, 0, 0]));
    c[0] += P[v * 3];
    c[1] += P[v * 3 + 1];
    c[2] += P[v * 3 + 2];
    c[3]++;
  }
  return [...M.keys()]
    .sort((a, b) => a - b)
    .map((k) => {
      const c = M.get(k);
      return [c[0] / c[3], c[1] / c[3], c[2] / c[3]];
    });
}

function measure(S) {
  const acc = [0];
  for (let i = 1; i < S.length; i++) acc.push(acc[i - 1] + len(sub(S[i], S[i - 1])));
  return acc;
}
function nearest(S, acc, p) {
  let best = 1e18,
    s = 0;
  for (let i = 0; i < S.length - 1; i++) {
    const A = S[i],
      B = S[i + 1],
      dx = B[0] - A[0],
      dy = B[1] - A[1],
      dz = B[2] - A[2],
      l2 = dx * dx + dy * dy + dz * dz || 1e-12;
    const u = clamp(((p[0] - A[0]) * dx + (p[1] - A[1]) * dy + (p[2] - A[2]) * dz) / l2),
      ex = p[0] - A[0] - dx * u,
      ey = p[1] - A[1] - dy * u,
      ez = p[2] - A[2] - dz * u,
      e = ex * ex + ey * ey + ez * ez;
    if (e < best) {
      best = e;
      s = acc[i] + u * Math.sqrt(l2);
    }
  }
  return { s, d: Math.sqrt(best) };
}
function along(S, acc, s) {
  const n = S.length - 1;
  let i = 0;
  while (i < n - 1 && acc[i + 1] < s) i++;
  return { i, t: clamp((s - acc[i]) / (acc[i + 1] - acc[i] || 1)) };
}

export function readCrown(G) {
  const fronds = [],
    rest = [];
  for (const e of G) {
    if (e.mat !== 'leaf') continue;
    const g = e.geometry;
    if (!g.extra || !g.wind || !g.uv) {
      rest.push({ g, t0: 0, t1: g.index.length });
      continue;
    }
    const R = runs(g);
    let F = null;
    const close = () => {
      if (!F) return;
      if (F.pinnae.length >= 10 && F.S.length >= 5 && finish(F)) fronds.push(F);
      else rest.push({ g, t0: F.t0, t1: F.t1 });
      F = null;
    };
    for (const r of R) {
      const mode = Math.floor(r.x + 0.005),
        dmg = r.x - mode,
        tree = r.z >= 288 && r.z < 320;
      if (tree && mode === 3) {
        close();
        if (dmg < 0.9 && Math.abs(r.y - 0.4) < 0.05 && r.hi - r.lo > 8) {
          F = {
            g,
            stem: r,
            t0: r.t0,
            t1: r.t1,
            lo: r.lo,
            hi: r.hi,
            ph: r.ph,
            scales: [],
            pinnae: [],
            S: rachis(g, r),
            src: e.part?.name || e.name || '',
            inst: !!(e.part?.instances || e.inst),
          };
          continue;
        }
      } else if (F && tree && mode === 1 && r.ph === F.ph && r.lo >= F.lo && r.lo <= F.hi + 16) {
        if (dmg > 0.9) {
          if (!F.pinnae.length) {
            F.scales.push(r);
            F.t1 = r.t1;
            F.hi = r.hi;
            continue;
          }
        } else {
          F.pinnae.push(r);
          F.t1 = r.t1;
          F.hi = r.hi;
          continue;
        }
      }
      close();
      const l = rest[rest.length - 1];
      if (l && l.g === g && l.t1 === r.t0) l.t1 = r.t1;
      else rest.push({ g, t0: r.t0, t1: r.t1 });
    }
    close();
  }
  return { fronds, rest };
}

function finish(F) {
  const g = F.g,
    P = g.position,
    N = g.normal,
    U = g.uv,
    C = g.color,
    S = F.S,
    n = S.length - 1;
  F.acc = measure(S);
  F.L = F.acc[n];
  F.tris = (F.t1 - F.t0) / 3;
  if (F.L < 0.3) return false;
  F.T = S.map((_, i) => nrm(sub(S[Math.min(n, i + 1)], S[Math.max(0, i - 1)])));
  let A = 0,
    nAll = [0, 0, 0],
    col = [0, 0, 0],
    age = 0,
    tr = 0,
    ao = 0,
    gain = 0;
  for (const q of F.pinnae) {
    let b = [0, 0, 0],
      nb = 0,
      nn = [0, 0, 0],
      cc = [0, 0, 0],
      ca = 0,
      cg = 0;
    for (let v = q.lo; v <= q.hi; v++) {
      if (
        v < q.lo + 12 &&
        Math.abs(U[v * 2 + 1] - 0.3) < 0.003 &&
        (Math.abs(U[v * 2] - 0.62) < 0.004 || Math.abs(U[v * 2] - 0.66) < 0.004)
      ) {
        b = add(b, P3(P, v));
        nb++;
      }
      nn[0] += N[v * 3];
      nn[1] += N[v * 3 + 1];
      nn[2] += N[v * 3 + 2];
      cc[0] += C[v * 4];
      cc[1] += C[v * 4 + 1];
      cc[2] += C[v * 4 + 2];
      ca += C[v * 4 + 3];
      if (g.atGain) cg += g.atGain[v];
    }
    const cnt = q.hi - q.lo + 1;
    if (nb) b = mul(b, 1 / nb);
    else {
      let bd = 1e9;
      for (let v = q.lo; v <= Math.min(q.hi, q.lo + 40); v++) {
        const p = P3(P, v),
          d = nearest(S, F.acc, p).d;
        if (d < bd) {
          bd = d;
          b = p;
        }
      }
    }
    const at = nearest(S, F.acc, b);
    let far = 0,
      tip = b;
    for (let v = q.lo; v <= q.hi; v++) {
      const d = (P[v * 3] - b[0]) ** 2 + (P[v * 3 + 1] - b[1]) ** 2 + (P[v * 3 + 2] - b[2]) ** 2;
      if (d > far) {
        far = d;
        tip = P3(P, v);
      }
    }
    q.b = b;
    q.tip = tip;
    q.L = Math.sqrt(far);
    q.s = at.s;
    q.u = at.s / F.L;
    q.n = nrm(nn);
    q.area = triArea(g, q.t0, q.t1);
    q.col = mul(cc, 1 / cnt);
    q.ao = ca / cnt;
    q.gain = cg / cnt;
    A += q.area;
    nAll = mad(nAll, q.n, q.area);
    col = mad(col, q.col, q.area);
    age += q.y * q.area;
    tr += q.w * q.area;
    ao += q.ao * q.area;
    gain += q.gain * q.area;
  }
  if (A <= 0) return false;
  const apex = F.pinnae[F.pinnae.length - 1];
  F.pinnae.sort((a, b) => a.s - b.s);
  Object.assign(F, {
    area: A,
    n: nrm(nAll),
    col: mul(col, 1 / A),
    age: age / A,
    tr: tr / A,
    ao: ao / A,
    gain: gain / A,
    u0: F.pinnae[0].u,
  });
  const face = S.map((_, i) => {
    const u = F.acc[i] / F.L;
    let a = mul(F.n, 0.002);
    for (const q of F.pinnae) {
      const w = 1 - Math.abs(q.u - Math.max(u, F.u0 + 0.08)) / 0.18;
      if (w > 0) a = mad(a, q.n, w * q.area);
    }
    return a;
  });
  F.S0 = S.map((_, i) => nrm(cross(face[i], F.T[i])));
  F.N0 = S.map((_, i) => cross(F.T[i], F.S0[i]));
  let W = 0;
  for (const q of F.pinnae) {
    const { i } = along(S, F.acc, q.s),
      ch = sub(q.tip, q.b),
      lat = dot(ch, F.S0[i]);
    q.side = lat > 0 ? 1 : -1;
    q.apex = q === apex && q.u > 0.85 && Math.abs(lat) < 0.6 * q.L;
    if (q.apex) q.side = 0;
    else W = Math.max(W, Math.abs(lat));
  }
  F.W = W;
  F.Lmax = Math.max(...F.pinnae.filter((q) => q.side).map((q) => q.L));
  return true;
}

function spline(pts, n) {
  const m = pts.length - 1,
    o = [];
  const P = [sub(mul(pts[0], 2), pts[1]), ...pts, sub(mul(pts[m], 2), pts[m - 1])];
  const per = Math.max(4, Math.ceil(n / m));
  for (let i = 1; i <= m; i++) {
    const p0 = P[i - 1],
      p1 = P[i],
      p2 = P[i + 1],
      p3 = P[i + 2];
    const t1 = Math.sqrt(len(sub(p1, p0))) || 1e-3,
      t2 = t1 + (Math.sqrt(len(sub(p2, p1))) || 1e-3),
      t3 = t2 + (Math.sqrt(len(sub(p3, p2))) || 1e-3);
    for (let k = 0; k < per; k++) {
      const t = t1 + ((t2 - t1) * k) / per;
      const a1 = lerp3(p0, p1, t / t1),
        a2 = lerp3(p1, p2, (t - t1) / (t2 - t1)),
        a3 = lerp3(p2, p3, (t - t2) / (t3 - t2));
      o.push(lerp3(lerp3(a1, a2, t / t2), lerp3(a2, a3, (t - t1) / (t3 - t1)), (t - t1) / (t2 - t1)));
    }
  }
  o.push(pts[m].slice());
  return o;
}

const K = 48;

function frames(Q, eye, sh, u0) {
  const acc = measure(Q),
    L = acc[acc.length - 1],
    C = [],
    T = [],
    N = [],
    S = [];
  for (let i = 0; i <= K; i++) {
    const { i: j, t } = along(Q, acc, (L * i) / K);
    C.push(lerp3(Q[j], Q[j + 1], t));
  }
  for (let i = 0; i <= K; i++) T.push(nrm(sub(C[Math.min(K, i + 1)], C[Math.max(0, i - 1)])));
  let head = [0, 0, 0];
  for (let i = 4; i <= K; i += 4) head = add(head, [C[i][0] - C[0][0], 0, C[i][2] - C[0][2]]);
  head = nrm(head);
  if (sh.head) head = nrm([sh.head[0], 0, sh.head[1]]);
  const side0 = nrm(cross(UP, head));
  const level = (t) => {
    let s = perp(side0, t);
    if (len(s) < 0.2) s = cross(UP, t);
    s = nrm(s);
    const lv = cross(UP, t);
    if (len(lv) > 0.35) {
      const l2 = nrm(lv);
      if (dot(l2, s) > 0.5) s = nrm(lerp3(s, l2, ss(0.35, 0.7, len(lv))));
    }
    return s;
  };
  let sense = 0;
  for (let i = 0; i <= K; i += 2) {
    if (i / K < u0) continue;
    const t = T[i],
      nn = cross(t, level(t)),
      e = nrm(perp(sub(eye, C[i]), t));
    sense += dot(cross(nn, e), t);
  }
  const sg = sh.side ?? (sense >= 0 ? 1 : -1);
  for (let i = 0; i <= K; i++) {
    const t = T[i];
    let s = level(t),
      nn = cross(t, s);
    const b = clamp((i / K - u0) / (1 - u0));
    const a = keyed(sh.tilt, b) * D2R * sg + keyed(sh.roll, b) * D2R;
    nn = rot(nn, t, a);
    s = rot(s, t, a);
    N.push(nn);
    S.push(s);
  }
  return { C, T, N, S, L };
}
function frameAt(Fr, u) {
  const f = clamp(u) * K,
    i = Math.min(K - 1, f | 0),
    t = f - i;
  const T = nrm(lerp3(Fr.T[i], Fr.T[i + 1], t)),
    S = nrm(perp(lerp3(Fr.S[i], Fr.S[i + 1], t), T));
  return { c: lerp3(Fr.C[i], Fr.C[i + 1], t), T, S, N: cross(T, S) };
}
function oldAt(F, u) {
  const { i, t } = along(F.S, F.acc, clamp(u) * F.L);
  const T = nrm(lerp3(F.T[i], F.T[i + 1], t)),
    S = nrm(perp(lerp3(F.S0[i], F.S0[i + 1], t), T));
  return { c: lerp3(F.S[i], F.S[i + 1], t), T, S, N: cross(T, S) };
}

function pigment(age) {
  const Y = [1.25, 1.18, 0.95],
    M = [0.88, 0.95, 1.05],
    O = [1.28, 1.0, 0.78];
  return age < 0.5 ? lerp3(Y, M, ss(0, 0.5, age)) : lerp3(M, O, ss(0.5, 1, age));
}

function pose(F, sh, env, seed) {
  const g = F.g,
    r = rng(seed),
    age = sh.age ?? 0.5;
  let Q, foot;
  if (sh.own) {
    const o = sh.own,
      n = F.S.length - 1;
    foot = F.S[0].slice();
    const yaw = (o.yaw || 0) * D2R,
      sc = o.len ?? 1;
    Q = F.S.map((p, i) => {
      const u = F.acc[i] / F.L;
      let d = mul(sub(p, foot), sc);
      d = rot(d, UP, yaw);
      d[1] +=
        (o.lift || 0) * Math.sin(Math.PI * Math.min(1, u * 0.85)) +
        (o.rise || 0) * u -
        (o.sag || 0) * ss(0.45, 1, u) ** 1.5;
      return add(foot, d);
    });
    Q = spline(
      Q.filter((_, i) => i % 2 === 0 || i === n),
      120,
    );
  } else {
    const pts = sh.path.map((p) => env.cam.pt(p[0], p[1], p[2]));
    const out = nrm([pts[1][0] - env.top[0], 0, pts[1][2] - env.top[2]]);
    foot = sh.foot
      ? env.cam.pt(...sh.foot)
      : [
          env.top[0] + out[0] * mix(0.03, 0.08, age),
          env.top[1] + mix(0.1, -0.12, age) + (sh.dy || 0),
          env.top[2] + out[2] * mix(0.03, 0.08, age),
        ];
    Q = spline([foot, ...pts], 120);
  }
  const accQ = measure(Q),
    L1 = accQ[accQ.length - 1];
  const kAll = L1 / F.L,
    kb = sh.blade ?? Math.min(kAll, env.maxBlade),
    u0 = F.u0;
  let u1 = sh.stipe ?? (sh.own ? u0 : clamp(1 - ((1 - u0) * kb) / kAll, 0.12, 0.6));
  const k = ((1 - u1) * L1) / ((1 - u0) * F.L);
  const mapU = (u) => (u < u0 ? (u / u0) * u1 : u1 + ((u - u0) / (1 - u0)) * (1 - u1));
  const Fr = frames(Q, env.cam.E, sh, u1);
  if (sh.own)
    for (let i = 0; i <= K; i++) {
      const u = i / K,
        o = oldAt(F, u),
        t = Fr.T[i];
      const nn = nrm(perp(rot(o.N, UP, (sh.own.yaw || 0) * D2R), t));
      Fr.N[i] = nn;
      Fr.S[i] = cross(nn, t);
    }
  if (sh.own && sh.tilt != null) {
    let sense = 0;
    for (let i = 0; i <= K; i += 2)
      if (i / K >= u1) sense += dot(cross(Fr.N[i], nrm(perp(sub(env.cam.E, Fr.C[i]), Fr.T[i]))), Fr.T[i]);
    for (let i = 0; i <= K; i++) {
      const a = keyed(sh.tilt, clamp((i / K - u1) / (1 - u1))) * D2R * (sense >= 0 ? 1 : -1);
      Fr.N[i] = rot(Fr.N[i], Fr.T[i], a);
      Fr.S[i] = rot(Fr.S[i], Fr.T[i], a);
    }
  }
  const nv = F.hi - F.lo + 1,
    lo = F.lo;
  const O = {
    position: new Float32Array(nv * 3),
    normal: new Float32Array(nv * 3),
    uv: g.uv.slice(lo * 2, (F.hi + 1) * 2),
    color: g.color.slice(lo * 4, (F.hi + 1) * 4),
    wind: g.wind.slice(lo * 4, (F.hi + 1) * 4),
    extra: g.extra.slice(lo * 4, (F.hi + 1) * 4),
    atGain: g.atGain ? g.atGain.slice(lo, F.hi + 1) : new Float32Array(nv),
  };
  const idx = [],
    P = O.position,
    N = O.normal,
    C = O.color,
    E = O.extra,
    Wd = O.wind;
  const keep = (q) => {
    for (let t = q.t0; t < q.t1; t++) idx.push(g.index[t] - lo);
  };
  const ph = (F.ph + seed * 0.137) % 1,
    sway = sh.sway ?? 1;
  for (let v = 0; v < nv; v++) {
    Wd[v * 4] *= sway;
    Wd[v * 4 + 1] = ph;
  }
  const thick = (sh.stalk ?? (sh.own ? 1 : 0.9)) * clamp(k, 0.8, 1.2),
    st = sh.stalkTone ?? (sh.own ? 1 : 0.75);
  const carry = (q) => {
    const cache = new Map();
    for (let v = q.lo; v <= q.hi; v++) {
      const p = P3(g.position, v),
        key = q === F.stem ? g.uv[v * 2 + 1] : v - ((v - q.lo) % 7);
      let m = cache.get(key);
      if (!m) {
        const u = nearest(F.S, F.acc, p).s / F.L;
        m = [oldAt(F, u), frameAt(Fr, mapU(u))];
        cache.set(key, m);
      }
      const [a, b] = m,
        d = sub(p, a.c),
        x = dot(d, a.T) * k,
        y = dot(d, a.S) * thick,
        z = dot(d, a.N) * thick,
        o = (v - lo) * 3;
      const n = P3(g.normal, v),
        nx = dot(n, a.T),
        ny = dot(n, a.S),
        nz = dot(n, a.N);
      for (let c = 0; c < 3; c++) {
        P[o + c] = b.c[c] + b.T[c] * x + b.S[c] * y + b.N[c] * z;
        N[o + c] = b.T[c] * nx + b.S[c] * ny + b.N[c] * nz;
        C[(v - lo) * 4 + c] *= st;
      }
    }
    keep(q);
  };
  carry(F.stem);
  for (const s of F.scales) carry(s);
  const mid = frameAt(Fr, mix(u1, 1, 0.4)),
    nearSide = dot(mid.S, sub(env.cam.E, mid.c)) > 0 ? 1 : -1;
  const upSide = env.cam.sc(...mad(mid.c, mid.S, 0.3))[1] < env.cam.sc(...mid.c)[1] ? 1 : -1;
  const pig = pigment(age),
    tone = sh.tone ?? 1,
    hue = sh.hue || [1, 1, 1];
  const own = !!sh.own,
    pk = sh.pig ?? (own ? 0.5 : 1);
  const target = [0, 1, 2].map((c) => (mix(F.col[c], env.col[c] * pig[c], pk) * tone * hue[c]) / F.col[c]);
  const exAge = sh.exAge ?? mix(F.age, mix(0.05, 0.62, age), pk),
    trK = (sh.tr ?? mix(1, mix(1.1, 0.88, age), pk)) * mix(1, env.tr / F.tr, pk);
  const irr = sh.irr ?? (own ? 0.3 : mix(0.4, 1.1, age)),
    droop0 = sh.droop ?? (own ? 0.08 : mix(0.05, 0.4, age)),
    vee0 = sh.vee ?? (own ? 0 : mix(16, -4, age));
  const grp = { 1: null, '-1': null };
  let area = 0;
  const even = sh.even ?? (own ? 0 : (env.even ?? 1)),
    gainShift = (sh.gain ?? 0) + (env.gain - F.gain) * even,
    aoShift = (env.ao - F.ao) * even;
  const zoff = (seed * 0.371) % 1;
  for (const q of F.pinnae) {
    const b = clamp((q.u - u0) / (1 - u0)),
      a0 = oldAt(F, q.u);
    let f1 = frameAt(Fr, mapU(q.u));
    const near = q.side === nearSide,
      hi = q.side === upSide;
    const sv = (x, d) =>
      x == null
        ? d
        : typeof x === 'number' || Array.isArray(x)
          ? keyed(x, b, d)
          : keyed(x.u !== undefined || x.d !== undefined ? (hi ? x.u : x.d) : near ? x.n : x.f, b, d);
    let G = grp[q.side];
    if (q.side && (!G || G.left-- <= 0)) {
      const fresh = !G;
      G = grp[q.side] = {
        left: (sh.grp ?? 2) + ((r() * (sh.grpN ?? 5)) | 0),
        lift: r.j(7) * irr,
        sweep: r.j(8) * irr,
        len: 1 + r.j(sh.glen ?? 0.1) * irr,
        droop: 1 + r.j(0.35) * irr,
        tone: 1 + r.j(0.05) * irr,
        tw: sh.gtw ? r.j(sh.gtw) : 0,
        sag: sh.sagG && r() < sh.sagG ? 1 : 0,
      };
      G.n = G.left + 1;
      G.i = 0;
      if (!fresh && sh.gaps && r() < sh.gaps && b > 0.1 && b < 0.85) continue;
    }
    if (!q.side) G = { lift: 0, sweep: 0, len: 1, droop: 1, tone: 1 };
    const gi = G.n ? (G.i++ / Math.max(1, G.n - 1) - 0.5) * (G.n - 1) : 0,
      cl = sh.clump && b < 0.85 ? sv(sh.clump, 0) : 0;
    if (cl) f1 = frameAt(Fr, mapU(q.u - (gi * cl * (1 - u0)) / 22));
    if (q.side && sh.loss && b > 0.05 && r() < sh.loss) continue;
    if (q.side && sh.skip && sh.skip.some((s) => b >= s[0] && b <= s[1] && (s[2] == null || s[2] > 0 === near)))
      continue;
    let wide = Array.isArray(sh.wide) ? sh.wide[near ? 0 : 1] : sv(sh.wide, 1);
    if (sh.prof) wide *= keyed(sh.prof, b, 1);
    if (sh.outline && q.side) {
      const pk = sh.peak ?? 0.35,
        x =
          b < pk
            ? mix(sh.base ?? 0.6, 1, Math.sin(((b / pk) * Math.PI) / 2))
            : Math.pow(Math.max(0, 1 - (b - pk) / (1.04 - pk)), sh.taper ?? 0.8);
      wide *= mix(1, clamp((F.Lmax * x) / q.L, 0.5, sh.grow ?? 1.6), sv(sh.outline, 0));
    }
    if (q.apex) wide = mix(1, wide, 0.5);
    wide *= G.len * (1 + r.j(0.05) * irr);
    const kl = k * wide,
      kw = k * Math.sqrt(wide) * sv(sh.broad, own ? 1.05 : 1.15);
    const ch = sub(q.tip, q.b),
      loc = (v) => [dot(v, a0.T), dot(v, a0.S), dot(v, a0.N)];
    const wld = (v) => [
      f1.T[0] * v[0] + f1.S[0] * v[1] + f1.N[0] * v[2],
      f1.T[1] * v[0] + f1.S[1] * v[1] + f1.N[1] * v[2],
      f1.T[2] * v[0] + f1.S[2] * v[1] + f1.N[2] * v[2],
    ];
    const foot1 = add(f1.c, mul(wld(loc(sub(q.b, a0.c))), k));
    const d0 = nrm(wld(loc(ch)));
    let d1 = d0;
    if (q.side) {
      const flat = nrm(perp(d0, f1.N));
      d1 = nrm(lerp3(d0, flat, sv(sh.flat, own ? 0 : 0.25)));
      const sw = (sv(sh.sweep, 0) + G.sweep + r.j(3) * irr - gi * cl * 8) * D2R;
      d1 = rot(d1, f1.N, -q.side * sw);
      const ax = nrm(cross(d1, f1.N));
      d1 = rot(d1, ax, (sv(vee0, 0) + G.lift + r.j(3) * irr) * D2R);
      if (sh.lay != null) {
        const la = sv(sh.lay, -1);
        if (la >= 0) {
          const e = nrm(sub(env.cam.E, foot1)),
            tp = nrm(perp(f1.T, e));
          let sd = nrm(cross(e, tp));
          if (dot(sd, mul(f1.S, q.side)) < 0) sd = mul(sd, -1);
          const an = (la - G.sweep - r.j(3) * irr + gi * cl * 8) * D2R,
            dz = dot(d1, e) * (sh.layDepth ?? 1),
            want = add(mul(tp, Math.cos(an)), mul(sd, Math.sin(an)));
          d1 = nrm(lerp3(d1, nrm(add(mul(want, Math.sqrt(Math.max(0, 1 - dz * dz))), mul(e, dz))), sv(sh.layK, 0.85)));
        }
      }
    }
    const rk = cross(d0, d1),
      rs = len(rk),
      ra = Math.atan2(rs, dot(d0, d1)),
      rax = rs > 1e-6 ? mul(rk, 1 / rs) : f1.N;
    const twist = q.side ? (r.j(10) * irr + sv(sh.twist, 0) * q.side + (G.tw || 0)) * D2R : 0;
    const turn = (v) => {
      let w = rot(wld(loc(v)), rax, ra);
      return twist ? rot(w, d1, twist) : w;
    };
    const ax1 = d1,
      nn1 = nrm(perp(turn(q.n), ax1)),
      sd1 = cross(nn1, ax1);
    const L = q.L * kl,
      M = 6,
      droop =
        (sv(droop0, 0) + (G.sag ? (sh.sagA ?? 0.3) : 0)) *
        G.droop *
        (1 + r.j(0.2)) *
        (q.apex ? 0.5 : 1) *
        clamp(q.L / (F.W || 1), 0.3, 1.2);
    const curl = sv(sh.curl, 0) * D2R * (1 + (sh.cj ? r.j(sh.cj) : 0));
    const hang = q.side && sh.hang != null ? (sv(sh.hang, 0) + (G.sag ? (sh.sagH ?? 0) : 0)) * D2R * G.droop : 0;
    let hax = null;
    if (hang) {
      const e = nrm(sub(env.cam.E, foot1));
      hax = dot(cross(e, d1), DOWN) > 0 ? e : mul(e, -1);
    }
    const C1 = [foot1],
      A1 = [ax1],
      B1 = [sd1],
      N1 = [nn1];
    let dd = ax1,
      ss1 = sd1,
      n1 = nn1,
      cc = foot1;
    for (let i = 1; i <= M; i++) {
      const w = (i - 0.5) / M;
      let gax = cross(dd, DOWN),
        gl = len(gax);
      if (gl < 0.5 && dd[1] > 0) {
        const alt = nrm(cross(dd, f1.T));
        gax = nrm(add(mul(gax, 2), mul(alt, 1 - gl * 2)));
        gl = Math.max(gl, 0.6);
      }
      if (gl > 1e-3 && droop) {
        const an = ((droop * 2.2 * (0.3 + 1.4 * w)) / M) * gl,
          ga = nrm(gax);
        dd = rot(dd, ga, an);
        ss1 = rot(ss1, ga, an);
        n1 = rot(n1, ga, an);
      }
      if (hang) {
        const an = (hang * (0.4 + 1.2 * w)) / M;
        dd = rot(dd, hax, an);
        ss1 = rot(ss1, hax, an);
        n1 = rot(n1, hax, an);
      }
      if (curl) {
        const an = (-q.side * curl) / M;
        dd = rot(dd, n1, an);
        ss1 = rot(ss1, n1, an);
      }
      cc = mad(cc, dd, L / M);
      C1.push(cc);
      A1.push(dd);
      B1.push(ss1);
      N1.push(n1);
    }
    const ax0 = nrm(ch),
      nn0 = nrm(perp(q.n, ax0)),
      sd0 = cross(nn0, ax0);
    const rp = sh.ramp ?? (own ? 0.04 : 0.12),
      e0 = (q.lo - lo) * 4,
      ramp = 1 + rp * (b - 0.45);
    const tk = G.tone * ramp * (1 + r.j(0.04));
    let dmg = own ? q.x - 1 : 0;
    if (sh.dmg && r() < (sh.dmgShare ?? 0.4) * (0.5 + b)) dmg = clamp(sh.dmg * (0.7 + 0.6 * r()), 0, 0.6);
    const z0 = Math.floor(E[e0 + 2]),
      z2 = z0 + 0.005 + 0.99 * ((E[e0 + 2] - z0 + zoff) % 1);
    const w3 = clamp(E[e0 + 3] * trK * (1 + rp * (b - 0.45)), 0.1, 1.15);
    const gb = gainShift + (sh.gainRamp ?? (own ? 0 : 0.15)) * (b - 0.45);
    const lift = sh.nUp || 0;
    const inv = 1 / (q.L || 1);
    const GP = g.position,
      GN = g.normal,
      OG = O.atGain,
      go = sh.gainOut || 0,
      bx = q.b[0],
      by = q.b[1],
      bz = q.b[2];
    const t0c = target[0] * tk,
      t1c = target[1] * tk,
      t2c = target[2] * tk,
      dm = 1 + dmg,
      qL = q.L;
    const [ax, ay, az] = ax0,
      [sx, sy, sz] = sd0,
      [nx, ny, nz] = nn0;
    for (let v = q.lo; v <= q.hi; v++) {
      const s3 = v * 3,
        o3 = (v - lo) * 3,
        o4 = (v - lo) * 4;
      const dx = GP[s3] - bx,
        dy = GP[s3 + 1] - by,
        dz = GP[s3 + 2] - bz;
      const la = dx * ax + dy * ay + dz * az,
        lb = (dx * sx + dy * sy + dz * sz) * kw,
        lh = (dx * nx + dy * ny + dz * nz) * kw;
      const f = clamp(la * inv) * M,
        j = f > M - 1 ? M - 1 : f | 0,
        t = f - j,
        ex = (la - (f / M) * qL) * kl;
      const c0 = C1[j],
        c1 = C1[j + 1],
        A = A1[j],
        A2 = A1[j + 1],
        B = B1[j],
        B2 = B1[j + 1],
        Nn = N1[j],
        N2 = N1[j + 1];
      const mx = GN[s3],
        my = GN[s3 + 1],
        mz = GN[s3 + 2];
      const ma = mx * ax + my * ay + mz * az,
        mb = mx * sx + my * sy + mz * sz,
        mh = mx * nx + my * ny + mz * nz;
      let a = A[0] + (A2[0] - A[0]) * t,
        bb = B[0] + (B2[0] - B[0]) * t,
        h = Nn[0] + (N2[0] - Nn[0]) * t;
      P[o3] = c0[0] + (c1[0] - c0[0]) * t + a * ex + bb * lb + h * lh;
      const qx = a * ma + bb * mb + h * mh;
      a = A[1] + (A2[1] - A[1]) * t;
      bb = B[1] + (B2[1] - B[1]) * t;
      h = Nn[1] + (N2[1] - Nn[1]) * t;
      P[o3 + 1] = c0[1] + (c1[1] - c0[1]) * t + a * ex + bb * lb + h * lh;
      const qy = a * ma + bb * mb + h * mh + lift;
      a = A[2] + (A2[2] - A[2]) * t;
      bb = B[2] + (B2[2] - B[2]) * t;
      h = Nn[2] + (N2[2] - Nn[2]) * t;
      P[o3 + 2] = c0[2] + (c1[2] - c0[2]) * t + a * ex + bb * lb + h * lh;
      const qz = a * ma + bb * mb + h * mh;
      const nl = 1 / (Math.sqrt(qx * qx + qy * qy + qz * qz) || 1);
      N[o3] = qx * nl;
      N[o3 + 1] = qy * nl;
      N[o3 + 2] = qz * nl;
      C[o4] *= t0c;
      C[o4 + 1] *= t1c;
      C[o4 + 2] *= t2c;
      C[o4 + 3] = clamp(C[o4 + 3] + aoShift);
      E[o4] = dm;
      E[o4 + 1] = exAge;
      E[o4 + 2] = z2;
      E[o4 + 3] = w3;
      OG[v - lo] += gb + go * (f / M - 0.5);
    }
    keep(q);
    area += q.area * kl * kw;
  }
  O.index = Uint32Array.from(idx);
  return { g: compact(O), area, k, L: L1, u1, Fr, foot };
}

const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4, atGain: 1 };
function slice(g, t0, t1) {
  const I = g.index;
  let lo = 1e9,
    hi = -1;
  for (let t = t0; t < t1; t++) {
    if (I[t] < lo) lo = I[t];
    if (I[t] > hi) hi = I[t];
  }
  const o = { index: Uint32Array.from(I.subarray(t0, t1), (i) => i - lo) };
  for (const c in CH) o[c] = g[c] ? g[c].slice(lo * CH[c], (hi + 1) * CH[c]) : new Float32Array((hi - lo + 1) * CH[c]);
  return o;
}
function compact(g) {
  const nv = g.position.length / 3,
    map = new Int32Array(nv).fill(-1),
    I = g.index;
  for (let i = 0; i < I.length; i++) map[I[i]] = 0;
  let n = 0;
  for (let v = 0; v < nv; v++) if (map[v] === 0) map[v] = n++;
  if (n === nv) return g;
  const o = { index: I.map((i) => map[i]) };
  for (const c in CH) {
    const s = CH[c],
      A = g[c],
      B = (o[c] = new Float32Array(n * s));
    for (let v = 0; v < nv; v++) {
      const m = map[v];
      if (m >= 0) for (let k = 0; k < s; k++) B[m * s + k] = A[v * s + k];
    }
  }
  return o;
}
function merge(L) {
  let nv = 0,
    ni = 0;
  for (const g of L) {
    nv += g.position.length / 3;
    ni += g.index.length;
  }
  const o = { index: new Uint32Array(ni) };
  for (const c in CH) o[c] = new Float32Array(nv * CH[c]);
  let v = 0,
    i = 0;
  for (const g of L) {
    for (const c in CH) o[c].set(g[c], v * CH[c]);
    for (let k = 0; k < g.index.length; k++) o.index[i + k] = g.index[k] + v;
    v += g.position.length / 3;
    i += g.index.length;
  }
  return o;
}
const isBlade = (E, v) => E[v * 4] >= 0.995 && E[v * 4] < 1.9;
function means(g, v0 = 0, v1 = g.color.length / 4) {
  const m = [0, 0, 0, 0, 0];
  let n = 0;
  const C = g.color,
    E = g.extra;
  for (let v = v0; v < v1; v++)
    if (isBlade(E, v)) {
      m[0] += C[v * 4];
      m[1] += C[v * 4 + 1];
      m[2] += C[v * 4 + 2];
      m[3] += E[v * 4 + 3];
      m[4] += g.atGain ? g.atGain[v] : 0;
      n++;
    }
  return { m, n };
}

export const PLAN = {
  t: 3,
  maxBlade: 1.25,
  fronds: [
    {
      src: [-1.94, 2.91, -1.88],
      age: 0.4,
      path: [
        [0.115, 0.32, 4.45],
        [0.15, 0.23, 4.42],
        [0.205, 0.18, 4.4],
        [0.27, 0.175, 4.38],
        [0.316, 0.2, 4.36],
        [0.344, 0.247, 4.35],
        [0.353, 0.309, 4.35],
      ],
      tilt: [
        [0, 0],
        [0.35, -18],
        [0.7, -32],
        [1, -18],
      ],
      wide: { u: 1.25, d: 1.1 },
      sweep: { u: 0, d: 8 },
      droop: { u: 0.18, d: 0.28 },
      curl: { u: 8, d: 14 },
      broad: { u: 1.25, d: 1.45 },
      blade: 1.35,
      stalkTone: 0.8,
      stalk: 0.75,
      irr: 0.95,
      seed: 1,
      lay: {
        u: [
          [0, 34],
          [0.25, 43],
          [0.55, 50],
          [1, 34],
        ],
        d: -1,
      },
      layK: 1,
      outline: 0.8,
      base: 0.42,
      peak: 0.4,
      taper: 0.9,
      grow: 1.25,
      hang: { u: 16, d: 0 },
      sagG: 0.4,
      sagH: 20,
      sagA: 0.05,
      cj: 0.5,
      glen: 0.12,
      gtw: 10,
      grp: 2,
      twist: { u: 35, d: 25 },
      layDepth: 0.8,
      gain: 0.1,
      tr: 1.1,
      prof: [
        [0, 1],
        [0.6, 1],
        [1, 0.85],
      ],
      clump: { u: 0.55, d: 0.3 },
      grpN: 3,
    },
    {
      src: [-1.88, 2.92, -3.02],
      age: 0.6,
      path: [
        [0.125, 0.34, 5],
        [0.175, 0.29, 5.6],
        [0.24, 0.29, 5.95],
        [0.298, 0.34, 6.15],
        [0.332, 0.425, 6.25],
      ],
      tilt: [0, -15],
      wide: 1.15,
      sweep: { u: 15, d: 5 },
      droop: 0.3,
      curl: 12,
      broad: 1.25,
      blade: 1.1,
      seed: 2,
      twist: 35,
      gain: 0.12,
      tr: 1.1,
      clump: 0.35,
      grp: 2,
      grpN: 3,
      irr: 1,
    },
    {
      src: [-2.55, 2.51, -0.15],
      age: 0.45,
      own: { lift: 0.06, sag: 0.18, yaw: -3 },
      broad: 1.12,
      droop: 0.1,
      seed: 3,
      twist: 10,
    },
    { src: [-4.27, 2.54, 0.21], age: 0.55, own: { lift: 0.06, sag: 0.2 }, broad: 1.12, droop: 0.1, seed: 4, twist: 10 },
    { src: [-5.33, 2.9, -0.1], age: 0.35, own: { lift: 0.06, sag: 0.18 }, broad: 1.12, seed: 5 },
    { src: [-3.99, 3.11, -0.17], age: 0.1, own: { rise: 0.05, sag: 0.08 }, broad: 1.1, seed: 6 },
    { src: [-5.26, 2.96, -3.15], age: 0.5, own: { lift: 0.1, sag: 0.3 }, broad: 1.15, seed: 7, gain: -0.15 },
    { src: [-5.18, 3.49, -2.79], age: 0.2, own: { lift: 0.05, sag: 0.2 }, broad: 1.1, seed: 8, gain: -0.1 },
    {
      src: [-3.99, 3.11, -0.17],
      age: 0.05,
      path: [
        [0.105, 0.31, 4.8],
        [0.115, 0.21, 4.95],
        [0.14, 0.14, 5.05],
        [0.175, 0.115, 5.1],
      ],
      tilt: -35,
      wide: 0.9,
      vee: 20,
      sweep: 12,
      seed: 9,
    },
    {
      src: [-4.27, 2.54, 0.21],
      age: 0.9,
      path: [
        [0.08, 0.36, 4.6],
        [0.05, 0.335, 4.5],
        [0.015, 0.36, 4.4],
        [-0.01, 0.45, 4.3],
      ],
      tilt: -10,
      wide: 1,
      sweep: 10,
      droop: 0.45,
      dmg: 0.3,
      dmgShare: 0.35,
      loss: 0.08,
      stipe: 0.22,
      gain: -0.2,
      tone: 0.9,
      seed: 10,
    },
    {
      src: [-2.55, 2.51, -0.15],
      age: 0.88,
      path: [
        [0.115, 0.385, 4.9],
        [0.14, 0.38, 5.1],
        [0.158, 0.425, 5.25],
        [0.162, 0.5, 5.3],
      ],
      tilt: -20,
      wide: 0.95,
      sweep: 10,
      droop: 0.5,
      dmg: 0.3,
      dmgShare: 0.35,
      loss: 0.1,
      stipe: 0.2,
      gain: -0.3,
      tone: 0.9,
      seed: 11,
    },
    {
      src: [-2.69, 3.34, -2.48],
      age: 0.3,
      own: { lift: 0, sag: 0.3, len: 0.85, yaw: 20 },
      broad: 1.1,
      gain: -0.15,
      seed: 12,
    },
  ],
};

export function compose(H, G, root, plan) {
  plan = plan || PLAN;
  const { fronds, rest } = readCrown(G);
  if (fronds.length < 6) return null;
  let A = 0,
    col = [0, 0, 0],
    tr = 0,
    ao = 0,
    gain = 0,
    top = [0, 0, 0],
    tris0 = 0;
  for (const F of fronds) {
    A += F.area;
    col = mad(col, F.col, F.area);
    tr += F.tr * F.area;
    ao += F.ao * F.area;
    gain += F.gain * F.area;
    top = add(top, F.S[0]);
    tris0 += F.tris;
  }
  const env = {
    cam: H.cam(plan.t ?? 3),
    top: mul(top, 1 / fronds.length),
    col: mul(col, 1 / A),
    tr: tr / A,
    ao: ao / A,
    gain: gain / A,
    maxBlade: plan.maxBlade ?? 1.25,
    even: plan.even ?? 1,
  };
  const byDetail = fronds.slice().sort((a, b) => b.tris - a.tris || b.area - a.area);
  const pools = { fine: byDetail.filter((f) => f.tris > 8000), mid: byDetail.filter((f) => f.tris <= 8000) };
  if (!pools.fine.length) pools.fine = byDetail;
  if (!pools.mid.length) pools.mid = byDetail;
  const used = { fine: 0, mid: 0 };
  const find = (src) => {
    if (typeof src === 'number') return fronds[src % fronds.length];
    if (Array.isArray(src)) {
      let best = null,
        bd = 1e9;
      for (const F of fronds) {
        const d = len(sub(F.S[F.S.length - 1], src));
        if (d < bd) {
          bd = d;
          best = F;
        }
      }
      return best;
    }
    return pools[src][used[src]++ % pools[src].length];
  };
  const parts = [],
    info = [];
  let area = 0;
  for (const i of plan.keep || []) {
    const F = find(i);
    parts.push(slice(F.g, F.t0, F.t1));
    area += F.area;
  }
  plan.fronds.forEach((sh, i) => {
    if (sh.off) return;
    const F = find(sh.src ?? 'fine');
    const R = pose(F, { ...(plan.all || {}), ...sh }, env, sh.seed ?? i + 1);
    parts.push(R.g);
    area += R.area;
    info.push([F.tris, +R.k.toFixed(2), +R.L.toFixed(2), +R.u1.toFixed(2), +R.area.toFixed(2)]);
  });
  const body = merge(parts);
  const m0 = [0, 0, 0, 0, 0];
  let n0 = 0;
  for (const F of fronds) {
    const { m, n } = means(F.g, F.lo, F.hi + 1);
    for (let c = 0; c < 5; c++) m0[c] += m[c];
    n0 += n;
  }
  const { m: m1, n: n1 } = means(body);
  const kc = [0, 1, 2].map((c) => (m0[c] / n0 / (m1[c] / n1)) * (plan.boost ?? 1)),
    kt = (m0[3] / n0 / (m1[3] / n1)) * (plan.trBoost ?? 1),
    dg = m0[4] / n0 - m1[4] / n1 + (plan.gainBoost ?? 0);
  if (plan.norm !== false)
    for (let v = 0; v < body.color.length / 4; v++)
      if (isBlade(body.extra, v)) {
        body.color[v * 4] *= kc[0];
        body.color[v * 4 + 1] *= kc[1];
        body.color[v * 4 + 2] *= kc[2];
        body.extra[v * 4 + 3] = Math.min(1.2, body.extra[v * 4 + 3] * kt);
        body.atGain[v] += dg;
      }
  const geometry = merge([...rest.map((r) => slice(r.g, r.t0, r.t1)), body]);
  const total0 = G.filter((e) => e.mat === 'leaf').reduce((s, e) => s + e.geometry.index.length / 3, 0);
  return {
    geometry,
    stats: {
      fronds: fronds.length,
      kept: parts.length,
      tris0: total0,
      tris: geometry.index.length / 3,
      area0: +A.toFixed(2),
      area: +area.toFixed(2),
      info,
    },
  };
}
