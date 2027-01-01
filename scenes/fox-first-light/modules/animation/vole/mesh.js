export const DEFAULT_SIZE = { len: 0.14, r: 0.034, tail: 0.07, mass: 0.08 };
export const PART = { coat: 0, tail: 1, ear: 2, foot: 3, eye: 4, nose: 5 };

const PROFILE = [
  [0.0, 0.0, 0.0, -0.08],
  [0.02, 0.34, 0.36, -0.09],
  [0.06, 0.6, 0.63, -0.06],
  [0.13, 0.82, 0.85, -0.02],
  [0.23, 0.94, 0.97, 0.02],
  [0.34, 0.98, 1.0, 0.03],
  [0.45, 0.94, 0.95, 0.02],
  [0.55, 0.85, 0.85, 0.0],
  [0.63, 0.7, 0.7, 0.01],
  [0.7, 0.7, 0.74, 0.03],
  [0.77, 0.66, 0.7, 0.03],
  [0.84, 0.55, 0.56, -0.01],
  [0.9, 0.43, 0.43, -0.05],
  [0.95, 0.31, 0.31, -0.09],
  [0.985, 0.22, 0.23, -0.1],
  [1.0, 0.0, 0.0, -0.11],
];
export const X0 = -0.5;
export const TAIL_ROOT = 0.07;
export const TAIL_Y = -0.12;

const COLORS = {
  back: [0.085, 0.055, 0.034],
  flank: [0.17, 0.112, 0.068],
  belly: [0.44, 0.4, 0.34],
  tailTop: [0.09, 0.065, 0.05],
  tailLow: [0.24, 0.19, 0.16],
  ear: [0.085, 0.06, 0.048],
  earIn: [0.19, 0.125, 0.105],
  foot: [0.36, 0.25, 0.21],
  leg: [0.2, 0.15, 0.115],
  eye: [0.012, 0.01, 0.01],
  nose: [0.16, 0.1, 0.09],
};
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const nrm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

function profile(s, k) {
  const P = PROFILE;
  let i = 0;
  while (i < P.length - 2 && s > P[i + 1][0]) i++;
  const a = P[Math.max(0, i - 1)],
    b = P[i],
    c = P[i + 1],
    d = P[Math.min(P.length - 1, i + 2)];
  const h = c[0] - b[0],
    u = (s - b[0]) / h;
  const mb = ((c[k] - a[k]) / (c[0] - a[0])) * h,
    mc = ((d[k] - b[k]) / (d[0] - b[0])) * h;
  const u2 = u * u,
    u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * mb + (3 * u2 - 2 * u3) * c[k] + (u3 - u2) * mc;
}

export function buildMesh(size) {
  const S0 = { ...DEFAULT_SIZE, ...size },
    { r } = S0,
    len = S0.len * 1.1,
    tail = S0.tail * 1.35;
  const V = [],
    N = [],
    C = [],
    A = [],
    I = [];
  const xOf = (s) => (X0 + s) * len;
  const FUR = 0.15 * r;
  function loft(nRings, nSeg, at, closed0 = true, closed1 = true) {
    const base = V.length / 3;
    for (let i = 0; i < nRings; i++)
      for (let j = 0; j < nSeg; j++) {
        const q = at(i / (nRings - 1), (j / nSeg) * Math.PI * 2);
        V.push(...q.p);
        C.push(...q.c);
        A.push(q.part, q.fur || 0, q.w || 0, q.sx ?? q.p[0]);
        N.push(0, 0, 0);
      }
    const tri = (a, b, c) => {
      I.push(a, b, c);
      const ax = V[a * 3],
        ay = V[a * 3 + 1],
        az = V[a * 3 + 2];
      const ux = V[b * 3] - ax,
        uy = V[b * 3 + 1] - ay,
        uz = V[b * 3 + 2] - az,
        vx = V[c * 3] - ax,
        vy = V[c * 3 + 1] - ay,
        vz = V[c * 3 + 2] - az;
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        N[k * 3] += nx;
        N[k * 3 + 1] += ny;
        N[k * 3 + 2] += nz;
      }
    };
    for (let i = 0; i < nRings - 1; i++)
      for (let j = 0; j < nSeg; j++) {
        const a = base + i * nSeg + j,
          b = base + i * nSeg + ((j + 1) % nSeg),
          c = a + nSeg,
          d = b + nSeg;
        tri(a, b, c);
        tri(b, d, c);
      }
    for (const [on, i] of [
      [closed0, 0],
      [closed1, nRings - 1],
    ])
      if (on) {
        const s = [0, 0, 0];
        for (let j = 0; j < nSeg; j++) for (let k = 0; k < 3; k++) s[k] += N[(base + i * nSeg + j) * 3 + k];
        for (let j = 0; j < nSeg; j++) for (let k = 0; k < 3; k++) N[(base + i * nSeg + j) * 3 + k] = s[k];
      }
  }
  const bodyAt = (s, th, k = 1) => {
    const h = Math.max(0, profile(s, 1)) * r,
      w = Math.max(0, profile(s, 2)) * r,
      cy = profile(s, 3) * r;
    const c = Math.cos(th),
      sn = Math.sin(th);
    const hy = c > 0 ? h : h * 0.86;
    return [xOf(s), cy + hy * c * k, w * sn * k * (1 - 0.06 * c)];
  };
  const blob = (o, ax, ay, az, nR, nS, f) =>
    loft(nR, nS, (t, th) => {
      const z = -Math.cos(t * Math.PI),
        q = Math.sin(t * Math.PI),
        x = q * Math.cos(th),
        y = q * Math.sin(th);
      return { p: [0, 1, 2].map((k) => o[k] + ax[k] * x + ay[k] * y + az[k] * z), ...f(x, y, z) };
    });
  const sc = (v, k) => v.map((e) => e * k);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  loft(36, 20, (t, th) => {
    const s = 0.5 - 0.5 * Math.cos(t * Math.PI) * 0.35 + (t - 0.5) * 0.65;
    const p = bodyAt(s, th),
      up = Math.cos(th);
    let c = mix(COLORS.flank, COLORS.back, sm(0.1, 0.85, up));
    const edge = -0.3 + 0.12 * sm(0.6, 0.9, s);
    c = mix(c, COLORS.belly, 1 - sm(edge - 0.22, edge + 0.16, up));
    const fur = FUR * (1 - 0.6 * sm(0.72, 1.0, s)) * (0.8 + 0.2 * up);
    return { p, c, part: PART.coat, fur, w: Math.max(0.4 * r, 0.95 * r * profile(s, 1)) };
  });
  const bodyIndices = I.length;
  for (const sd of [-1, 1]) {
    {
      const s = 0.68,
        o = bodyAt(s, sd * 0.8, 1.04);
      const n = nrm([0.45, 0.25, sd]),
        e1 = nrm(cross([1, 0.35, 0], n)),
        e2 = nrm(cross(n, e1));
      const handed = cross(e1, e2).reduce((q, v, k) => q + v * n[k], 0) > 0;
      const R = 0.32 * r,
        ctr = o.map((v, k) => v + (k === 1 ? 0.08 * r : 0));
      blob(ctr, sc(handed ? e1 : e2, R), sc(handed ? e2 : e1, R * 0.95), sc(n, 0.32 * R), 7, 10, (x, y, z) => ({
        c: mix(COLORS.ear, COLORS.earIn, sm(0.5, 0.95, z)),
        part: PART.ear,
        sx: xOf(s),
      }));
    }
    {
      const s = 0.835,
        o = bodyAt(s, sd * 1.12, 0.98),
        e = 0.12 * r;
      blob(o, [e, 0, 0], [0, e, 0], [0, 0, e], 5, 8, () => ({ c: COLORS.eye, part: PART.eye, sx: xOf(s) }));
    }
    for (const [s, th, L, fw] of [
      [0.6, 2.4, 0.34, 0.5],
      [0.22, 2.45, 0.48, 0.1],
    ]) {
      const o = bodyAt(s, sd * th, 0.8),
        d = nrm([fw, -1, sd * 0.35]),
        side = nrm(cross(d, [1, 0, 0])),
        fore = cross(side, d);
      blob(
        o.map((v, k) => v + d[k] * L * 0.55 * r),
        sc(fore, 0.085 * r),
        sc(side, 0.1 * r),
        sc(d, L * r),
        7,
        8,
        (x, y, z) => ({ c: mix(COLORS.leg, COLORS.foot, sm(-0.1, 0.5, z)), part: PART.foot, sx: xOf(s) }),
      );
    }
  }
  {
    const e = 0.11 * r,
      o = [xOf(0.992), profile(0.95, 3) * r + 0.03 * r, 0];
    blob(o, [0, e * 0.85, 0], [0, 0, e * 1.15], [e, 0, 0], 5, 8, () => ({
      c: COLORS.nose,
      part: PART.nose,
      sx: xOf(0.98),
    }));
  }
  const root = xOf(TAIL_ROOT);
  loft(18, 6, (t, th) => {
    const u = 1 - t;
    const rad = (0.12 - 0.065 * u) * r * (t === 0 ? 0 : t < 0.06 ? 0.8 : 1);
    const c = Math.cos(th);
    return {
      p: [root - u * (tail + TAIL_ROOT * len), TAIL_Y * r + rad * c, rad * Math.sin(th)],
      c: mix(COLORS.tailLow, COLORS.tailTop, sm(-0.5, 0.5, c)),
      part: PART.tail,
      w: t === 0 ? 0 : rad,
    };
  });
  for (let i = 0; i < N.length; i += 3) {
    const n = nrm([N[i], N[i + 1], N[i + 2]]);
    N[i] = n[0];
    N[i + 1] = n[1];
    N[i + 2] = n[2];
  }
  return {
    size: { len, r, tail },
    vertexCount: V.length / 3,
    pos: Float32Array.from(V),
    nrm: Float32Array.from(N),
    col: Float32Array.from(C),
    attr: Float32Array.from(A),
    indices: Uint32Array.from(I),
    bodyIndices,
    fur: FUR,
  };
}
