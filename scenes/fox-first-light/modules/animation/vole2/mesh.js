export const DEFAULT_SIZE = { len: 0.135, r: 0.021, tail: 0.06, mass: 0.04 };
export const PART = { coat: 0, tail: 1, ear: 2, foot: 3, eye: 4, nose: 5, tuft: 6 };
export const GRIP = 0.54;
export const NT = 8,
  NF = 5,
  NR = 7;
export const NS = NT + NR + 1 + NF;
export const JG = NT + NR;
export const NL = 4;
export const NJ = NS + 4 * NL;
const TAIL_IN = 0.06;

const PROFILE = [
  [0.0, 0.0, 0.0, -0.1],
  [0.015, 0.36, 0.36, -0.1],
  [0.05, 0.64, 0.64, -0.07],
  [0.12, 0.84, 0.86, -0.02],
  [0.22, 0.95, 0.97, 0.02],
  [0.33, 0.95, 0.96, 0.02],
  [0.45, 0.9, 0.9, 0.0],
  [0.56, 0.85, 0.84, 0.01],
  [0.64, 0.8, 0.79, 0.03],
  [0.69, 0.77, 0.77, 0.05],
  [0.75, 0.77, 0.8, 0.07],
  [0.81, 0.76, 0.81, 0.06],
  [0.87, 0.66, 0.69, 0.02],
  [0.925, 0.51, 0.53, -0.04],
  [0.965, 0.35, 0.37, -0.08],
  [0.99, 0.2, 0.21, -0.1],
  [1.0, 0.0, 0.0, -0.1],
];
const C = {
  back: [0.085, 0.046, 0.022],
  flank: [0.145, 0.083, 0.042],
  belly: [0.175, 0.122, 0.08],
  tailTop: [0.08, 0.052, 0.036],
  tailLow: [0.115, 0.08, 0.058],
  ear: [0.075, 0.046, 0.032],
  earIn: [0.18, 0.105, 0.085],
  leg: [0.135, 0.088, 0.056],
  paw: [0.18, 0.115, 0.09],
  eye: [0.01, 0.009, 0.009],
  nose: [0.1, 0.065, 0.06],
};
const cl = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const hash = (i, j, k) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z),
    f = (t) => t * t * (3 - 2 * t),
    u = f(x - i),
    v = f(y - j),
    w = f(z - k);
  const L = (a, b, t) => a + (b - a) * t,
    H = (a, b, c) => hash(i + a, j + b, k + c);
  return L(
    L(L(H(0, 0, 0), H(1, 0, 0), u), L(H(0, 1, 0), H(1, 1, 0), u), v),
    L(L(H(0, 0, 1), H(1, 0, 1), u), L(H(0, 1, 1), H(1, 1, 1), u), v),
    w,
  );
}
function profile(s, k) {
  const P = PROFILE;
  let i = 0;
  while (i < P.length - 2 && s > P[i + 1][0]) i++;
  const a = P[Math.max(0, i - 1)],
    b = P[i],
    c = P[i + 1],
    d = P[Math.min(P.length - 1, i + 2)];
  const h = c[0] - b[0],
    u = cl((s - b[0]) / h, 0, 1);
  const mb = ((c[k] - a[k]) / (c[0] - a[0])) * h,
    mc = ((d[k] - b[k]) / (d[0] - b[0])) * h,
    u2 = u * u,
    u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * mb + (3 * u2 - 2 * u3) * c[k] + (u3 - u2) * mc;
}

export function fitSize(size = {}) {
  const num = (v, d) => (Number.isFinite(v) && v > 0 ? v : d);
  const len = cl(num(size.len, DEFAULT_SIZE.len) * 1.02, 0.125, 0.145);
  const r = len * cl(0.17 + 0.1 * (num(size.r, len * 0.165) / len - 0.165), 0.165, 0.18);
  const tail = len * cl(0.42 + 0.3 * (num(size.tail, len * 0.5) / len - 0.5), 0.38, 0.48);
  return { len, r, tail, mass: num(size.mass, DEFAULT_SIZE.mass) };
}

export function buildMesh(size, seed = 1) {
  const S = fitSize(size),
    { len, r, tail } = S;
  let st = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => {
    st = (Math.imul(st, 1664525) + 1013904223) >>> 0;
    return st / 4294967296;
  };
  const xOf = (s) => (s - GRIP) * len;
  const FUR = 0.16 * r;
  const jx = new Float64Array(NS),
    rootX = xOf(TAIL_IN),
    tipX = xOf(0) - tail;
  for (let i = 0; i < NT; i++) jx[i] = tipX + ((rootX - tipX) * i) / NT;
  for (let i = 0; i <= NR; i++) jx[NT + i] = rootX * (1 - i / NR);
  for (let i = 1; i <= NF; i++) jx[JG + i] = (xOf(1) * i) / NF;
  const spineW = (x) => {
    let i = 0;
    while (i < NS - 2 && x > jx[i + 1]) i++;
    return [i, cl((x - jx[i]) / (jx[i + 1] - jx[i]), 0, 1)];
  };
  const V = [],
    N = [],
    K = [],
    A = [],
    W = [],
    I = [];
  const vert = (p, c, part, fur, w, ao, wt, n = [0, 0, 0]) => {
    V.push(p[0], p[1], p[2]);
    K.push(c[0], c[1], c[2]);
    A.push(part, fur, w, ao);
    W.push(wt[0], wt[1]);
    N.push(n[0], n[1], n[2]);
    return V.length / 3 - 1;
  };
  const tri = (a, b, c, acc = true) => {
    I.push(a, b, c);
    if (!acc) return;
    const g = (i) => [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]],
      o = g(a),
      n = cross(add(g(b), o, -1), add(g(c), o, -1));
    for (const k of [a, b, c]) {
      N[k * 3] += n[0];
      N[k * 3 + 1] += n[1];
      N[k * 3 + 2] += n[2];
    }
  };
  function loft(nR, nS, at, c0 = true, c1 = true) {
    const base = V.length / 3;
    for (let i = 0; i < nR; i++)
      for (let j = 0; j < nS; j++) {
        const q = at(i / (nR - 1), (j / nS) * Math.PI * 2);
        vert(q.p, q.c, q.part, q.fur || 0, q.w || 0, q.ao ?? 1, q.wt);
      }
    for (let i = 0; i < nR - 1; i++)
      for (let j = 0; j < nS; j++) {
        const a = base + i * nS + j,
          b = base + i * nS + ((j + 1) % nS);
        tri(a, b, a + nS);
        tri(b, b + nS, a + nS);
      }
    for (const [on, i] of [
      [c0, 0],
      [c1, nR - 1],
    ])
      if (on) {
        const s = [0, 0, 0],
          o = (base + i * nS) * 3;
        for (let j = 0; j < nS; j++) for (let k = 0; k < 3; k++) s[k] += N[o + j * 3 + k];
        for (let j = 0; j < nS; j++) for (let k = 0; k < 3; k++) N[o + j * 3 + k] = s[k];
      }
  }
  const blob = (o, ax, ay, az, nR, nS, f) => {
    if (dot(cross(ax, ay), az) < 0) [ax, ay] = [ay, ax];
    loft(nR, nS, (t, th) => {
      const z = -Math.cos(t * Math.PI),
        q = Math.sin(t * Math.PI),
        x = q * Math.cos(th),
        y = q * Math.sin(th);
      return { p: add(add(add(o, ax, x), ay, y), az, z), ...f(x, y, z) };
    });
  };
  const lump = (s, th) => noise(s * 9 + 3, Math.cos(th) * 2.2 + 5, Math.sin(th) * 2.2 + 7) - 0.5;
  const bodyAt = (s, th, k = 1) => {
    const h = Math.max(0, profile(s, 1)) * r,
      w = Math.max(0, profile(s, 2)) * r,
      cy = profile(s, 3) * r,
      c = Math.cos(th),
      sn = Math.sin(th);
    const cheek = 1 + 0.1 * Math.exp(-(((s - 0.83) / 0.06) ** 2)) * Math.max(0, -c + 0.3) * Math.abs(sn);
    const haunch = 1 + 0.06 * Math.exp(-(((s - 0.2) / 0.1) ** 2)) * Math.abs(sn) * sm(0.4, -0.5, c);
    const q = k * (1 + 0.04 * lump(s, th) * (1 - sm(0.7, 0.9, s)));
    return [xOf(s), cy + (c > 0 ? h : h * 0.92) * c * q, w * sn * q * cheek * haunch];
  };
  const coatAt = (s, th) => {
    const up = Math.cos(th),
      n = lump(s * 1.7, th + 1);
    let c = mix(C.flank, C.back, sm(-0.1, 0.8, up + 0.2 * n));
    const edge = -0.6 + 0.12 * sm(0.62, 0.92, s) + 0.04 * n;
    c = mix(c, C.belly, 1 - sm(edge - 0.2, edge + 0.2, up));
    const a = Math.abs(Math.atan2(Math.sin(th), Math.cos(th)));
    const eye = Math.exp(-(((s - 0.865) / 0.03) ** 2) - ((a - 1.15) / 0.35) ** 2);
    return sc(c, (1 + 0.12 * n) * (1 - 0.5 * eye));
  };
  const furAt = (s, th) => FUR * (1 - 0.65 * sm(0.66, 0.98, s)) * (0.85 + 0.15 * Math.cos(th));
  loft(48, 22, (t, th) => {
    const s = 0.5 - 0.5 * Math.cos(t * Math.PI) * 0.4 + (t - 0.5) * 0.6,
      p = bodyAt(s, th);
    const neck = Math.exp(-(((s - 0.69) / 0.04) ** 2));
    return {
      p,
      c: coatAt(s, th),
      part: PART.coat,
      fur: furAt(s, th),
      w: Math.max(0.45 * r, 0.95 * r * profile(s, 1)),
      ao: 1 - 0.12 * neck - 0.15 * Math.exp(-(((s - GRIP) / 0.08) ** 2)),
      wt: spineW(p[0]),
    };
  });
  const bodyIndices = I.length;
  const headW = spineW(xOf(0.86));
  const legs = [];
  for (const hind of [false, true])
    for (const sd of [-1, 1]) {
      const s = hind ? 0.19 : 0.615,
        o = bodyAt(s, sd * 2.5, 0.55);
      const L = (hind ? [0.085, 0.085, 0.09] : [0.07, 0.065, 0.05]).map((v) => v * len * 0.85);
      const j0 = NS + legs.length * NL,
        tot = L[0] + L[1] + L[2];
      legs.push({ hind, sd, o, L, j0, x: o[0] });
      const R = hind
        ? [
            [0, 0.36],
            [0.25, 0.28],
            [0.45, 0.17],
            [0.64, 0.115],
            [0.8, 0.13],
            [0.92, 0.125],
            [0.97, 0.09],
            [1, 0],
          ]
        : [
            [0, 0.28],
            [0.32, 0.21],
            [0.58, 0.13],
            [0.72, 0.11],
            [0.85, 0.13],
            [0.93, 0.12],
            [0.97, 0.09],
            [1, 0],
          ];
      const rad = (u) => {
        let i = 0;
        while (i < R.length - 2 && u > R[i + 1][0]) i++;
        return r * (R[i][1] + (R[i + 1][1] - R[i][1]) * sm(R[i][0], R[i + 1][0], u));
      };
      const b1 = L[0],
        b2 = L[0] + L[1],
        thigh = mix(C.flank, C.belly, 0.4);
      loft(
        15,
        8,
        (t, th) => {
          const u = 1 - t * t * (1.6 - 0.6 * t),
            d = u * tot,
            q = rad(u),
            paw = sm(b2 / tot - 0.05, b2 / tot + 0.08, u);
          const flat = 1 - 0.3 * paw,
            wide = 1 + 0.2 * paw;
          const p = [
            o[0] + q * flat * Math.sin(th),
            o[1] - d + (t === 1 ? 0.2 * r : 0),
            o[2] + q * wide * Math.cos(th),
          ];
          const bw = 0.4 * L[1];
          let wt;
          if (d < L[0] * 0.6) wt = [j0, sm(0, L[0] * 0.6, d)];
          else if (d < (b1 + b2) / 2) wt = [j0 + 1, sm(b1 - bw, b1 + bw, d)];
          else wt = [j0 + 2, sm(b2 - bw, b2 + bw, d)];
          return {
            p,
            c: mix(mix(thigh, C.leg, sm(0.35, 0.6, u)), C.paw, sm(0.6, 0.82, u)),
            part: PART.foot,
            w: q,
            ao: 0.85 + 0.15 * sm(0.2, 0.6, u),
            wt,
          };
        },
        true,
        false,
      );
    }
  for (const sd of [-1, 1]) {
    {
      const s = 0.765,
        R = 0.38 * r,
        base = bodyAt(s, sd * 0.8, 0.9);
      const n = nrm([0.55, 0.15, sd * 0.85]),
        upv = nrm(add([-0.25, 1, sd * 0.45], n, -dot([-0.25, 1, sd * 0.45], n))),
        e1 = cross(upv, n);
      const ctr = add(base, upv, 0.65 * R);
      loft(9, 12, (t, th) => {
        const z = -Math.cos(t * Math.PI),
          q = Math.sin(t * Math.PI),
          x = q * Math.cos(th),
          y = q * Math.sin(th);
        const dish = z > 0 ? 0.22 * z - 0.4 * z * z * z : 0.32 * z;
        const p = add(add(add(ctr, e1, x * R * (0.85 + 0.12 * y)), upv, y * R), n, dish * R);
        return {
          p,
          c: mix(C.ear, C.earIn, sm(0.35, 0.8, z)),
          part: PART.ear,
          ao: 0.75 + 0.25 * sm(-0.8, 0.3, y),
          wt: headW,
        };
      });
    }
    {
      const e = 0.19 * r,
        o = bodyAt(0.865, sd * 1.15, 0.95);
      blob(o, [e, 0, 0], [0, e, 0], [0, 0, e], 6, 8, () => ({ c: C.eye, part: PART.eye, wt: headW }));
    }
  }
  {
    const e = 0.12 * r,
      o = [xOf(0.99), profile(0.99, 3) * r + 0.02 * r, 0];
    blob(o, [0, e * 0.85, 0], [0, 0, e * 1.2], [e * 0.9, 0, 0], 6, 8, () => ({
      c: C.nose,
      part: PART.nose,
      wt: headW,
    }));
  }
  const ty = -0.12 * r;
  loft(22, 7, (t, th) => {
    const u = 1 - t,
      x = rootX + (tipX - rootX) * u,
      q = r * (0.17 - 0.08 * u) * (t === 0 ? 0 : t < 0.05 ? 0.75 : 1),
      c = Math.cos(th);
    return {
      p: [x, ty + q * c, q * Math.sin(th)],
      c: mix(C.tailLow, C.tailTop, sm(-0.6, 0.4, c)),
      part: PART.tail,
      w: q,
      wt: spineW(x),
    };
  });
  const solidIndices = I.length;
  const NTUFT = 900;
  for (let i = 0; i < NTUFT; i++) {
    const s = 0.08 + 0.74 * ((i * 0.618034) % 1),
      th = i * 2.39996 + rnd() * 0.4;
    const o = bodyAt(s, th, 0.93),
      cy = profile(s, 3) * r;
    const n = nrm([-0.8 * r * (1 - sm(0.08, 0.25, s)), o[1] - cy, o[2]]);
    const back = nrm(add([-1, -0.15, 0], n, -dot([-1, -0.15, 0], n)));
    const side = nrm(cross(n, back));
    const f =
        (furAt(s, th) / FUR) *
        (0.55 + 0.45 * sm(-0.7, 0.2, Math.cos(th))) *
        (1 - 0.5 * sm(0.62, 0.82, s)) *
        (0.5 + 0.5 * sm(0.08, 0.25, s)),
      L = r * (0.24 + 0.14 * rnd()) * f,
      wd = r * (0.07 + 0.04 * rnd());
    const dir = nrm(add(add(sc(back, 0.75), n, 0.55 + 0.4 * rnd()), side, (rnd() - 0.5) * 0.6));
    const c = coatAt(s, th),
      g = 0.8 + 0.45 * rnd(),
      wt = spineW(o[0]);
    const b = [0, 1, 2].map((k) => {
      const a = k * 2.094;
      return vert(
        add(add(o, side, Math.cos(a) * wd), back, Math.sin(a) * wd),
        sc(c, 0.9),
        PART.tuft,
        0,
        0,
        0.92,
        wt,
        n,
      );
    });
    const tip = vert(add(o, dir, L), sc(c, g), PART.tuft, 1, 0, 1.05, wt, n);
    const flip = dot(cross(side, back), dir) < 0;
    for (let k = 0; k < 3; k++) flip ? tri(b[(k + 1) % 3], b[k], tip, false) : tri(b[k], b[(k + 1) % 3], tip, false);
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]);
    if (l < 1e-20) {
      N[i + 1] = 1;
      continue;
    }
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return {
    size: S,
    jx,
    legs,
    spineW,
    vertexCount: V.length / 3,
    pos: Float32Array.from(V),
    nrm: Float32Array.from(N),
    col: Float32Array.from(K),
    attr: Float32Array.from(A),
    skin: Float32Array.from(W),
    indices: Uint32Array.from(I),
    bodyIndices,
    solidIndices,
  };
}
