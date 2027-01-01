export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2,
  GOLD = 2.39996323;
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function rng(seed) {
  let s = seed >>> 0 || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.g = (sd = 1) => (f() + f() + f() - 1.5) * 2 * sd;
  return f;
}
export const seedOf = (x, z) =>
  (Math.imul(Math.round(x * 20), 73856093) ^ Math.imul(Math.round(z * 20), 19349663)) >>> 0;

export function rotM(k, a) {
  const c = Math.cos(a),
    s = Math.sin(a),
    t = 1 - c,
    [x, y, z] = k;
  return [
    t * x * x + c,
    t * x * y - s * z,
    t * x * z + s * y,
    t * y * x + s * z,
    t * y * y + c,
    t * y * z - s * x,
    t * z * x - s * y,
    t * z * y + s * x,
    t * z * z + c,
  ];
}
export const mulM = (A, B) => {
  const o = new Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) o[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  return o;
};
export const yawM = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [c, 0, -s, 0, 1, 0, s, 0, c];
};

export const pitchM = (hx, hz, a) => rotM([hz, 0, -hx], a);
export const apM = (M, x, y, z) => [
  M[0] * x + M[1] * y + M[2] * z,
  M[3] * x + M[4] * y + M[5] * z,
  M[6] * x + M[7] * y + M[8] * z,
];

export function move(g, v0, v1, o, M, s, t, sy = 1, sh = 1) {
  const P = g.position,
    N = g.normal,
    a = s * sh,
    b = s * sy;
  for (let v = v0 * 3, e = v1 * 3; v <= e; v += 3) {
    const x = P[v] - o[0],
      y = P[v + 1] - o[1],
      z = P[v + 2] - o[2];
    P[v] = t[0] + (M[0] * x + M[1] * y + M[2] * z) * a;
    P[v + 1] = t[1] + (M[3] * x + M[4] * y + M[5] * z) * b;
    P[v + 2] = t[2] + (M[6] * x + M[7] * y + M[8] * z) * a;
    const p = N[v],
      q = N[v + 1],
      r = N[v + 2];
    N[v] = M[0] * p + M[1] * q + M[2] * r;
    N[v + 1] = M[3] * p + M[4] * q + M[5] * r;
    N[v + 2] = M[6] * p + M[7] * q + M[8] * r;
  }
}

export const usable = (p) =>
  p.mat === 'leaf' &&
  !p.material &&
  !p.wood &&
  p.geometry?.extra &&
  p.geometry.color &&
  p.geometry.normal &&
  p.geometry.index?.length >= 3;

export function units(H, g, o = {}) {
  const R = H.util.runs(g),
    P = g.position,
    I = g.index,
    E = g.extra,
    out = [];
  let u = null;
  const open = (r) => {
    const v = I[R.T0[r]] * 3;
    u = {
      g,
      r0: r,
      r1: r,
      v0: R.V0[r],
      v1: R.V1[r],
      t0: R.T0[r],
      t1: R.T0[r + 1],
      o: [P[v], P[v + 1], P[v + 2]],
      A: 0,
      c: [0, 0, 0],
      nb: 0,
      lv: -1,
      stem: E[I[R.T0[r]] * 4] >= 2.99 ? (R.T0[r + 1] - R.T0[r]) / 3 : 0,
      mode: Math.floor(E[I[R.T0[r]] * 4] + 0.005),
    };
    out.push(u);
  };
  for (let r = 0; r < R.n; r++) {
    const t0 = R.T0[r],
      t1 = R.T0[r + 1],
      v = I[t0],
      x = E[v * 4],
      blade = x < 2.99,
      nt = (t1 - t0) / 3;
    if (x > 6.99 || (x > 3.99 && x < 5.99)) return null;
    if (!u || (!blade && (o.start ? o.start(Math.floor(x + 0.005), nt, u) : u.nb > 0))) open(r);
    u.r1 = r;
    u.t1 = t1;
    if (R.V0[r] < u.v0) u.v0 = R.V0[r];
    if (R.V1[r] > u.v1) u.v1 = R.V1[r];
    if (!blade) continue;
    u.nb++;
    if (u.lv < 0) {
      u.lv = v;
      u.lt = t0;
    }
    const st = nt > 24 ? 3 * Math.floor(nt / 12) : 3,
      wgt = nt > 24 ? (0.5 * nt) / Math.ceil((t1 - t0) / st) : 0.5;
    let A = 0,
      x0 = 0,
      y0 = 0,
      z0 = 0;
    for (let t = t0; t < t1; t += st) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        wx = P[c] - P[a],
        wy = P[c + 1] - P[a + 1],
        wz = P[c + 2] - P[a + 2];
      const cx = uy * wz - uz * wy,
        cy = uz * wx - ux * wz,
        cz = ux * wy - uy * wx,
        ar = wgt * Math.sqrt(cx * cx + cy * cy + cz * cz);
      A += ar;
      x0 += (P[a] + P[b] + P[c]) * ar;
      y0 += (P[a + 1] + P[b + 1] + P[c + 1]) * ar;
      z0 += (P[a + 2] + P[b + 2] + P[c + 2]) * ar;
    }
    u.A += A;
    u.c[0] += x0 / 3;
    u.c[1] += y0 / 3;
    u.c[2] += z0 / 3;
  }
  for (const u of out) {
    u.tris = (u.t1 - u.t0) / 3;
    if (u.A > 0) u.c = u.c.map((v) => v / u.A);
    else u.c = u.o.slice();
  }
  return out;
}

export function keep(U) {
  let nv = 0,
    ni = 0;
  for (const u of U) {
    nv += u.v1 - u.v0 + 1;
    ni += u.t1 - u.t0;
  }
  const o = { index: new Uint32Array(ni) },
    CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };
  for (const c in CH) o[c] = new Float32Array(nv * CH[c]);
  let v = 0,
    i = 0;
  for (const u of U) {
    const g = u.g,
      n = u.v1 - u.v0 + 1,
      d = v - u.v0;
    for (const c in CH) {
      const s = CH[c];
      if (g[c]) o[c].set(g[c].subarray(u.v0 * s, (u.v1 + 1) * s), v * s);
    }
    for (let t = u.t0; t < u.t1; t++) o.index[i + t - u.t0] = g.index[t] + d;
    u.g = o;
    u.v0 += d;
    u.v1 += d;
    if (u.lv >= 0) {
      u.lv += d;
      u.lt += i - u.t0;
    }
    u.t1 = i + u.t1 - u.t0;
    u.t0 = i;
    v += n;
    i = u.t1;
  }
  return o;
}

export function joined(H, parts) {
  const L = parts.filter(usable);
  if (!L.length) return null;
  const coded = !!L[0].occlCoded;
  if (L.some((p) => !!p.occlCoded !== coded)) return null;
  const g = L.length === 1 ? L[0].geometry : H.util.concat(L.map((p) => p.geometry));
  const part = { ...L[0], geometry: g };
  delete part.botInst;
  delete part.wood;
  return part;
}

export function rank(U, piv = 0.5, soft = 1.15) {
  const S = U.slice().sort((a, b) => a.raw - b.raw);
  let A = 0;
  for (const u of S) A += u.A;
  let acc = 0;
  for (const u of S) {
    const q = (acc + u.A / 2) / (A || 1);
    acc += u.A;
    u.q = q;
    u.e = clamp((q < piv ? (q - piv) / piv : (q - piv) / (1 - piv)) * soft, -1, 1);
  }
}

export const gainOf = (e, lo = -1, hi = 0.6) => (e < 0 ? -e * lo : e * hi);

export function light(H, U, o) {
  const mean = [0, 0, 0],
    cm = [0, 0, 0];
  let A = 0,
    mt = 0,
    mo = 0,
    gm = 0;
  const alb = o.alb ?? 0.8,
    pw = o.pw ?? 0.6;
  for (const u of U) {
    const g = u.g,
      C = g.color,
      E = g.extra,
      I = g.index;
    let n = 0,
      oc = 0,
      c0 = 0,
      c1 = 0,
      c2 = 0;
    const st = Math.max(3, Math.floor((u.t1 - u.lt) / 12 / 3) * 3);
    for (let t = u.lt; t < u.t1; t += st) {
      const v = I[t];
      if (E[v * 4] >= 2.99) continue;
      oc += Math.exp(H.gain(g, v));
      c0 += C[v * 4];
      c1 += C[v * 4 + 1];
      c2 += C[v * 4 + 2];
      n++;
    }
    n = n || 1;
    u.oc = Math.log(oc / n || 1);
    u.col = [c0 / n, c1 / n, c2 / n];
    const w = u.A * (u.w ?? 1);
    u.wt = w;
    A += w;
    const G = u.G,
      hu = u.hue || 0,
      a = G * alb;
    u.k = [
      Math.exp(a * (a > 0 ? 1.05 : 1.12)) * (1 + 0.08 * hu),
      Math.exp(a),
      Math.exp(a * (a > 0 ? 0.75 : 1.1)) * (1 - 0.12 * hu),
    ];
    for (let i = 0; i < 3; i++) {
      mean[i] += u.k[i] ** pw * w;
      cm[i] += u.col[i] * w;
    }
    u.kt = Math.exp(G * (o.tr || 0));
    mt += u.kt * w;
    mo += Math.exp(u.oc) * w;
    gm += Math.exp(G * pw) * w;
  }
  if (!(A > 0)) return;
  const gain = o.gain ?? 1,
    ch = o.ch || [1, 1, 1];
  for (let i = 0; i < 3; i++) {
    mean[i] = gain * ch[i] * (A / mean[i]) ** (1 / pw);
    cm[i] /= A;
  }
  mt = A / mt;
  mo = Math.log(mo / A);
  const gfix = -Math.log(gm / A) / pw + (o.bias || 0),
    calm = o.calm ?? 0.4,
    even = o.even || 0;
  for (const u of U) {
    const g = u.g,
      C = g.color,
      E = g.extra,
      N = g.normal;
    let la = -1,
      lb = 0,
      sa = -1,
      sb = 0;
    const kk = [0, 1, 2].map(
      (i) => u.k[i] * mean[i] * (even && u.col[i] > 0 ? clamp((cm[i] / u.col[i]) ** even, 0.6, 1.6) : 1),
    );
    const kt = u.kt * mt * (o.trGain ?? 1),
      shift = (mo - u.oc) * (1 - calm) + u.G + gfix,
      tg = u.tgt,
      ln = tg ? o.lean || 0 : 0;
    const F = o.field,
      P = g.position;
    let fm = 0;
    if (F) {
      let n = 0;
      const st = Math.max(1, (u.v1 - u.v0) >> 4);
      for (let v = u.v0; v <= u.v1; v += st)
        if (E[v * 4] < 2.99) {
          fm += F(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
          n++;
        }
      fm /= n || 1;
    }
    for (let v = u.v0; v <= u.v1; v++) {
      const c = v * 4;
      if (E[c] < 2.99) {
        let m = 1,
          dg = 0;
        if (F) {
          dg = clamp((F(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]) - fm) * o.along, -0.8, 0.8);
          m = Math.exp(dg * alb);
        }
        C[c] = clamp(C[c] * kk[0] * m, 0.003, 0.6);
        C[c + 1] = clamp(C[c + 1] * kk[1] * m, 0.003, 0.6);
        C[c + 2] = clamp(C[c + 2] * kk[2] * m, 0.003, 0.6);
        E[c + 3] = clamp(E[c + 3] * kt, 0.05, 1.2);
        if (F) H.setGain(g, v, H.gain(g, v) + shift + dg);
        else if (C[c + 3] === la) C[c + 3] = lb;
        else {
          la = C[c + 3];
          H.setGain(g, v, H.gain(g, v) + shift);
          lb = C[c + 3];
        }
        if (ln) {
          const p = v * 3;
          let x = N[p],
            y = N[p + 1],
            z = N[p + 2];
          const d = x * tg[0] + y * tg[1] + z * tg[2];
          if (d > -0.2) {
            const l = ln * ss(-0.2, 0.4, d);
            x += (tg[0] - x) * l;
            y += (tg[1] - y) * l;
            z += (tg[2] - z) * l;
            const s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
            N[p] = x * s;
            N[p + 1] = y * s;
            N[p + 2] = z * s;
          }
        }
      } else if (C[c + 3] === sa) C[c + 3] = sb;
      else {
        sa = C[c + 3];
        H.setGain(g, v, H.gain(g, v) + shift * 0.6);
        sb = C[c + 3];
      }
    }
  }
}
