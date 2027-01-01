import {
  rng,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  clamp,
  sstep,
  jitter,
  rotAxis,
  rotV,
  rotMul,
  noise3,
  fbm3,
} from './util.js';
import { relief3, REL, H1 } from './field.js';
import { frameFrom } from './geo.js';

function planes() {
  return { P: [], k: 0.05 };
}
function cutP(s, n, pt) {
  n = norm(n);
  s.P.push(n[0], n[1], n[2], dot(n, pt));
  return s;
}
function sdP(s, x, y, z) {
  const P = s.P,
    k = s.k;
  let m = -1e9,
    acc = 0;
  for (let i = 0; i < P.length; i += 4) {
    const d = P[i] * x + P[i + 1] * y + P[i + 2] * z - P[i + 3] + k;
    if (d > m) m = d;
    if (d > 0) acc += d * d;
  }
  return (m > 0 ? Math.sqrt(acc) : m) - k;
}
function exitP(s, ox, oy, oz, dx, dy, dz) {
  const P = s.P;
  let t0 = -1e9,
    t1 = 1e9;
  for (let i = 0; i < P.length; i += 4) {
    const dn = P[i] * dx + P[i + 1] * dy + P[i + 2] * dz,
      dist = P[i + 3] - (P[i] * ox + P[i + 1] * oy + P[i + 2] * oz);
    if (dn > 1e-9) {
      const t = dist / dn;
      if (t < t1) t1 = t;
    } else if (dn < -1e-9) {
      const t = dist / dn;
      if (t > t0) t0 = t;
    } else if (dist < 0) return -1;
  }
  return t0 > t1 ? -1 : t1;
}
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

const topo = new Map();
function boxTopo(nx, ny, nz, open) {
  const key = `${nx},${ny},${nz},${open}`;
  if (topo.has(key)) return topo.get(key);
  const map = new Map(),
    U = [],
    T = [],
    N = [nx, ny, nz];
  const id = (i, j, k) => {
    const q = (k * (ny + 1) + j) * (nx + 1) + i;
    let v = map.get(q);
    if (v === undefined) {
      v = U.length / 3;
      U.push((i / nx) * 2 - 1, (j / ny) * 2 - 1, (k / nz) * 2 - 1);
      map.set(q, v);
    }
    return v;
  };
  for (let a = 0; a < 3; a++)
    for (const s of [0, 1]) {
      if (open && a === 1 && s === 0) continue;
      const b = (a + 1) % 3,
        c = (a + 2) % 3,
        g = [];
      for (let j = 0; j <= N[c]; j++)
        for (let i = 0; i <= N[b]; i++) {
          const p = [0, 0, 0];
          p[a] = s * N[a];
          p[b] = i;
          p[c] = j;
          g.push(id(p[0], p[1], p[2]));
        }
      const W = N[b] + 1;
      for (let j = 0; j < N[c]; j++)
        for (let i = 0; i < N[b]; i++) {
          const v0 = g[j * W + i],
            v1 = g[j * W + i + 1],
            v2 = g[(j + 1) * W + i + 1],
            v3 = g[(j + 1) * W + i];
          if (s) T.push(v0, v1, v2, v3);
          else T.push(v0, v3, v2, v1);
        }
    }
  const t = { U: new Float32Array(U), Q: new Uint32Array(T) };
  if (topo.size > 200) topo.clear();
  topo.set(key, t);
  return t;
}
function quadsToTris(Q, pos) {
  const T = new Uint32Array((Q.length / 4) * 6);
  let t = 0;
  const d2 = (a, b) =>
    (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2;
  for (let q = 0; q < Q.length; q += 4) {
    const a = Q[q],
      b = Q[q + 1],
      c = Q[q + 2],
      d = Q[q + 3];
    if (d2(a, c) <= d2(b, d)) {
      T[t++] = a;
      T[t++] = b;
      T[t++] = c;
      T[t++] = a;
      T[t++] = c;
      T[t++] = d;
    } else {
      T[t++] = a;
      T[t++] = b;
      T[t++] = d;
      T[t++] = b;
      T[t++] = c;
      T[t++] = d;
    }
  }
  return T;
}

function solidShell(spec, geo, e) {
  const { solids, c, half } = spec,
    cut = spec.cutters || [],
    core = spec.core || [0.4, 0.4, 0.4];
  const N = half.map((h) => clamp(Math.round((2 * h) / (e * (spec.dens || 1.15))), 3, spec.maxN || 220));
  const { U, Q } = boxTopo(N[0], N[1], N[2], !!spec.open);
  const nv = U.length / 3,
    pos = new Float32Array(nv * 3),
    at = new Float32Array(nv * 5);
  const blend = spec.blend || 0;
  const field = (x, y, z) => {
    let d = 1e9;
    for (let i = 0; i < solids.length; i++) {
      const s = sdP(solids[i], x, y, z);
      d = blend > 0 ? smin(d, s, blend) : Math.min(d, s);
    }
    for (let i = 0; i < cut.length; i++) d = Math.max(d, -sdP(cut[i], x, y, z));
    return d;
  };
  const sd = spec.seed % 997,
    dq = 1 / (spec.dmgS || spec.S0 * 5);
  const maxD = spec.maxD || Math.min(...half) * 0.4;
  for (let v = 0; v < nv; v++) {
    let ux = U[v * 3],
      uy = U[v * 3 + 1],
      uz = U[v * 3 + 2];
    if (spec.open) uy = uy * 0.5 + 0.5;
    const qx = ux * half[0],
      qy = uy * half[1],
      qz = uz * half[2];
    const cx = clamp(qx, -core[0] * half[0], core[0] * half[0]),
      cy = spec.open
        ? Math.min(qy, core[1] * half[1]) * 0 + Math.min(qy * core[1], core[1] * half[1])
        : clamp(qy, -core[1] * half[1], core[1] * half[1]),
      cz = clamp(qz, -core[2] * half[2], core[2] * half[2]);
    let dx = qx - cx,
      dy = qy - cy,
      dz = qz - cz;
    let l = Math.hypot(dx, dy, dz);
    if (l < 1e-9) {
      dy = 1;
      l = 1;
    }
    dx /= l;
    dy /= l;
    dz /= l;
    const ox = c[0] + cx,
      oy = c[1] + cy,
      oz = c[2] + cz;
    let t = 0;
    for (let i = 0; i < solids.length; i++) {
      const s = exitP(solids[i], ox, oy, oz, dx, dy, dz);
      if (s > t) t = s;
    }
    if (blend > 0) t += blend * 0.3;
    const tmin = t * (spec.minT ?? 0.3);
    for (let it = 0; it < 24; it++) {
      const d = field(ox + dx * t, oy + dy * t, oz + dz * t);
      if (d < e * 0.03) break;
      t -= Math.max(d, e * 0.05);
      if (t <= tmin) {
        t = tmin;
        break;
      }
    }
    let x = ox + dx * t,
      y = oy + dy * t,
      z = oz + dz * t;
    const h = Math.max(e, spec.S0 * 0.15);
    const f1 = field(x + h, y - h, z - h),
      f2 = field(x - h, y - h, z + h),
      f3 = field(x - h, y + h, z - h),
      f4 = field(x + h, y + h, z + h);
    let nx = f1 - f2 - f3 + f4,
      ny = -f1 - f2 + f3 + f4,
      nz = -f1 + f2 - f3 + f4;
    l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const bw = spec.dirBlend ?? 0.35;
    let mx = mix(dx, nx, bw),
      my = mix(dy, ny, bw),
      mz = mix(dz, nz, bw);
    l = Math.hypot(mx, my, mz) || 1;
    mx /= l;
    my /= l;
    mz /= l;
    let dmg = clamp((spec.dmg ?? 0.5) + 1.4 * fbm3(x * dq + sd, y * dq, z * dq, 2));
    if (spec.dmgAt) dmg = clamp(dmg + spec.dmgAt(x, y, z, nx, ny, nz));
    let d = relief3(spec.G, geo, spec.shared ? x : x + sd, y, z, spec.S0, e, sd, dmg, spec.amp ?? 1, spec.oct || 5);
    const cav = REL.cav,
      fr = REL.fresh,
      id = REL.id,
      cr = REL.crack,
      li = REL.lith;
    if (spec.S1) d += relief3(spec.G, geo, x, y, z, spec.S1, e, sd + 400, 0.6, spec.amp1 ?? 0.6, 1);
    if (spec.bulge) d += noise3(x * dq * 1.7, y * dq * 1.7 + 3, z * dq * 1.7) * spec.bulge;
    d = clamp(d, -maxD, maxD);
    if (spec.fade) d *= spec.fade(x, y, z);
    pos[v * 3] = x + mx * d;
    pos[v * 3 + 1] = y + my * d;
    pos[v * 3 + 2] = z + mz * d;
    at[v * 5] = fr;
    at[v * 5 + 1] = cav;
    at[v * 5 + 2] = id;
    at[v * 5 + 3] = cr;
    at[v * 5 + 4] = li;
  }
  return { pos, tri: quadsToTris(Q, pos), at };
}

function blockSolid(r, c, half, M, o = {}) {
  const s = planes();
  s.k = o.k ?? 0.05;
  const W = (x, y, z) => add(c, rotV(M, [x * half[0], y * half[1], z * half[2]]));
  const D = (x, y, z) => rotV(M, norm([x, y, z]));
  const j = o.jit ?? 0.12;
  for (let a = 0; a < 3; a++)
    for (const sg of [1, -1]) {
      const n = [0, 0, 0];
      n[a] = sg;
      const p = [n[0] * r.range(0.9, 1), n[1] * r.range(0.9, 1), n[2] * r.range(0.9, 1)];
      cutP(s, jitter(D(...n), r, j), W(...p));
    }
  const nc = o.corners ?? 6;
  for (let i = 0; i < nc; i++) {
    const sx = r() < 0.5 ? -1 : 1,
      sy = r() < 0.65 ? 1 : -1,
      sz = r() < 0.5 ? -1 : 1;
    const edgeCut = r() < 0.5;
    const z0 = edgeCut ? r.int(0, 2) : -1;
    const q = [sx, sy, sz].map((v, i) => (i === z0 ? r.range(-0.3, 0.3) : v * r.range(0.6, 1.3)));
    const f = r.range(o.cutLo ?? 0.62, o.cutHi ?? 0.85);
    cutP(
      s,
      D(...q),
      W(z0 === 0 ? 0 : Math.sign(q[0]) * f, z0 === 1 ? 0 : Math.sign(q[1]) * f, z0 === 2 ? 0 : Math.sign(q[2]) * f),
    );
  }
  return s;
}
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function chunk(r, c, half, M, geo, o) {
  const size = 2 * Math.max(...half);
  const k = o.k ?? size * (0.012 + geo.round * 0.5);
  const s = blockSolid(r, c, half, M, {
    k,
    corners: o.corners ?? 8,
    jit: o.jit ?? 0.16,
    cutLo: o.cutLo ?? 0.68,
    cutHi: 0.9,
  });
  for (const q of o.cuts || []) cutP(s, q[0], q[1]);
  const fn = norm(
    rotV(M, [r.range(0.35, 0.8) * (r() < 0.5 ? -1 : 1), r.range(0.5, 1), r.range(0.3, 0.8) * (r() < 0.5 ? -1 : 1)]),
  );
  const ext = Math.max(...half);
  const bb = [0, 1, 2].map(
    (i) => Math.abs(M[i * 3]) * half[0] + Math.abs(M[i * 3 + 1]) * half[1] + Math.abs(M[i * 3 + 2]) * half[2],
  );
  return {
    solids: [s],
    cutters: [],
    c,
    half: bb,
    core: [0.5, 0.4, 0.45],
    G: o.G || frameFrom(fn, r() * 3),
    S0: size * (o.S0 ?? 0.2) * Math.sqrt(geo.layerK),
    amp: o.amp ?? 0.8,
    seed: Math.floor(r() * 900) + 1,
    dmg: o.dmg ?? 0.5,
    dmgS: size * 0.45,
    bulge: size * 0.025,
    maxD: Math.min(...half) * 0.3,
    dirBlend: 0.5,
    oct: o.oct || 4,
  };
}
export function boulderSpec(seed, size, geo, o = {}) {
  const r = rng(seed * 7919 + 13),
    kind = o.kind || 'erratic',
    big = kind === 'erratic';
  const hx = size / 2;
  let hy = hx * (big ? r.range(0.62, 0.85) : r.range(0.42, 0.68)) * mix(1.05, 0.9, geo.plate),
    hz = hx * r.range(0.65, 0.88);
  hy *= o.tall || 1;
  const tilt = big ? 0.16 : 0.3;
  const M = rotMul(
    rotAxis([0, 1, 0], r() * 6.28),
    rotMul(rotAxis([1, 0, 0], r.range(-tilt, tilt)), rotAxis([0, 0, 1], r.range(-tilt, tilt))),
  );
  const bury = o.bury ?? r.range(0.2, 0.32),
    ext = (o.extend || 0) / 2,
    c = [0, hy * (1 - 2 * bury) - ext, 0];
  const style = o.style ?? Math.floor(r() * 4);
  const wear = o.wear ?? (big ? 1.3 : 0.8);
  const parts = [],
    base = {
      k: size * (0.012 + geo.round * 0.45) * wear,
      S0: big ? 0.17 : 0.26,
      amp: (o.amp ?? 1) * (big ? 0.85 : 0.7),
      corners: big ? 9 : 6,
    };
  if (big && style === 1) {
    const n = norm(rotV(M, [1, 0.1, r.range(-0.4, 0.4)])),
      p0 = mad(c, n, hx * r.range(0.0, 0.3));
    const A = chunk(r, c, [hx, hy + ext, hz], M, geo, { ...base, cuts: [[n, p0]] });
    const ax = norm(cross([0, 1, 0], n)),
      R2 = rotAxis(ax, 0.06),
      piv = [p0[0], 0, p0[2]];
    const B = chunk(rng(seed * 3 + 1), c, [hx, hy + ext, hz], M, geo, { ...base, G: A.G });
    B.solids = [{ k: A.solids[0].k, P: A.solids[0].P.slice(0, -4) }];
    cutP(B.solids[0], mul(n, -1), p0);
    B.seed = A.seed;
    B.xf = { R: R2, piv, t: [n[0] * size * 0.012, -size * 0.03, n[2] * size * 0.012] };
    const recenter = (S, sg) => {
      const off = sg * hx * 0.35;
      S.c = mad(p0, n, off);
      S.c[1] = c[1];
      S.core = [0.12, 0.3, 0.12];
      S.dens = 1.3;
    };
    recenter(A, -1);
    recenter(B, 1);
    parts.push(A, B);
  } else {
    const cuts = [];
    if (big && style === 2) {
      const n = norm(rotV(M, [0.8, 0.7, 0.3]));
      cuts.push([n, mad(c, n, hx * 0.62)]);
    }
    parts.push(chunk(r, c, [hx, hy + ext, hz], M, geo, { ...base, cuts }));
  }
  if (big && o.companions !== false && !o.extend) {
    const nc = style === 1 ? 1 : r.int(1, 3),
      a0 = r() * 6.28;
    for (let i = 0; i < nc; i++) {
      const a = a0 + i * r.range(0.7, 1.6),
        s = hx * r.range(0.22, 0.42),
        d = hx * r.range(0.95, 1.25);
      const M2 = rotMul(rotAxis([0, 1, 0], r() * 6.28), rotAxis([1, 0, 0.5], r.range(-0.5, 0.5)));
      parts.push(
        chunk(r, [Math.cos(a) * d, s * 0.25, Math.sin(a) * d * 0.85], [s, s * r.range(0.45, 0.7), s * 0.75], M2, geo, {
          ...base,
          k: base.k * 0.5,
          S0: 0.25,
          corners: 6,
        }),
      );
    }
  }
  return { kind, size, parts };
}

function wrapShell(spec, geo, e) {
  const { nu, nv, closed } = spec.grid(e);
  const cols = closed ? nu : nu + 1;
  const pos = new Float32Array(cols * (nv + 1) * 3),
    at = new Float32Array(cols * (nv + 1) * 5);
  const P = new Float64Array(8),
    sd = spec.seed % 997,
    dq = 1 / spec.dmgS;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i < cols; i++) {
      spec.surf(i / nu, j / nv, P);
      const x = P[0],
        y = P[1],
        z = P[2];
      const dmg = clamp((spec.dmg ?? 0.5) + 1.4 * fbm3(x * dq + sd, y * dq, z * dq, 2) + P[7]);
      let d = 0;
      if (spec.S1) d += relief3(spec.G, geo, x, y, z, spec.S1, e, sd + 400, 0.55, spec.amp1 ?? 0.6, 1);
      const c1 = REL.cav,
        l1 = REL.id,
        li1 = REL.lith;
      d += relief3(spec.G, geo, x, y, z, spec.S0, e, sd, dmg, spec.amp ?? 1, 5);
      d *= P[6];
      const k = j * cols + i;
      pos[k * 3] = x + P[3] * d;
      pos[k * 3 + 1] = y + P[4] * d;
      pos[k * 3 + 2] = z + P[5] * d;
      at[k * 5] = REL.fresh;
      at[k * 5 + 1] = clamp(REL.cav + c1 * 0.5 - Math.max(0, P[7]) * 0.5, -1, 1);
      at[k * 5 + 2] = mix(l1, REL.id, 0.5);
      at[k * 5 + 3] = REL.crack;
      at[k * 5 + 4] = spec.S1 ? li1 : REL.lith;
    }
  const Q = new Uint32Array(nu * nv * 4);
  let q = 0;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const i1 = closed ? (i + 1) % nu : i + 1,
        a = j * cols + i,
        b = j * cols + i1,
        c = (j + 1) * cols + i1,
        d = (j + 1) * cols + i;
      Q[q++] = a;
      Q[q++] = b;
      Q[q++] = c;
      Q[q++] = d;
    }
  return { pos, tri: quadsToTris(Q, pos), at };
}

function facetLine(r, n, lo, hi) {
  const k = [];
  for (let i = 0; i <= n; i++) k.push(r.range(lo, hi));
  return (t) => {
    const f = clamp(t) * n,
      i = Math.min(n - 1, Math.floor(f));
    return mix(k[i], k[i + 1], f - i);
  };
}

export function cragSpec(seed, H, geo, o = {}) {
  const r = rng(seed * 6007 + 21),
    W = o.width || H * 1.6,
    D = o.depth || H * 0.9;
  const span = o.span || 2.3,
    sd = r() * 50;
  const nb = o.n || clamp(Math.round((W / H) * 3.5), 3, 9);
  const edgesA = [-span];
  {
    const w = Array.from({ length: nb }, () => r.range(0.6, 1.5)),
      tot = w.reduce((a, b) => a + b);
    let a = -span;
    for (const x of w) {
      a += (x / tot) * 2 * span;
      edgesA.push(a);
    }
  }
  const peak = r.range(-0.5, 0.5);
  const B = [];
  for (let i = 0; i < nb; i++) {
    const a0 = edgesA[i],
      a1 = edgesA[i + 1],
      am = (a0 + a1) / 2,
      fall = Math.abs(am - peak) / span;
    B.push({
      a0,
      a1,
      am,
      rad: r.range(0.9, 1.12) - fall * 0.1,
      top: clamp(1.0 - 0.55 * Math.pow(fall, 1.2) + r.range(-0.1, 0.08), 0.35, 1.05),
      batter: r.range(0.2, 0.42),
      skew: r.range(-0.25, 0.25),
      prow: r.range(0.03, 0.12),
      prowAt: r.range(0.3, 0.7),
      tilt: r.range(-0.2, 0.2),
      ledge: r.range(0.25, 0.75),
      ledgeK: r() < 0.7 ? r.range(0.04, 0.12) : 0,
      twist: r.range(-0.12, 0.12),
    });
  }
  const G = [];
  for (let i = 1; i < nb; i++)
    G.push({
      a: edgesA[i],
      w: r.range(0.05, 0.13),
      k: r() < 0.75 ? r.range(0.06, 0.2) : 0.02,
      tw: r.range(-0.25, 0.25),
    });
  const Rx = W / 2,
    Rz = D / 2,
    wall = 0.74,
    roofC = [peak * Rx * 0.3, -Rz * (o.roofBack ?? 0.35)];
  const crest = facetLine(r, 18, -0.07, 0.07);
  const find = (th) => {
    for (let i = 0; i < nb; i++) if (th <= B[i].a1) return B[i];
    return B[nb - 1];
  };
  const prof = (b, th, yy) => {
    const u = clamp((th - b.a0) / (b.a1 - b.a0));
    const pr = u < b.prowAt ? u / b.prowAt : (1 - u) / (1 - b.prowAt);
    let rad = b.rad + b.prow * pr + b.skew * (u - 0.5) * 0.5;
    rad *= 1 - b.batter * (o.batter ?? 1) * yy;
    rad -= b.ledgeK * sstep(b.ledge - 0.03, b.ledge + 0.03, yy + (u - 0.5) * 0.1);
    return rad;
  };
  const topOf = (b, th) => b.top + b.tilt * ((th - b.am) / (b.a1 - b.a0));
  const S0 = (o.S0 || clamp(H * 0.06, 0.5, 4.5)) * Math.sqrt(geo.layerK);
  return {
    kind: 'cliff',
    size: H,
    width: W,
    depth: D,
    wrap: true,
    G: geo.frame,
    S0,
    S1: S0 * 3.3,
    amp1: o.amp1 ?? 0.75,
    amp: o.amp ?? 1.05,
    seed: seed * 13 + 5,
    dmg: 0.5,
    dmgS: H * 0.35,
    grid: (e) => {
      const a = span * 2 * (Rx + Rz) * 0.5,
        b = H * (1.45 + (o.skirt ?? 0.1) - 0.1),
        ee = Math.max(e, Math.sqrt((a * b) / (o.maxQuads || 40000)));
      return { nu: Math.ceil(a / ee), nv: Math.ceil(b / ee), closed: false };
    },
    surf(u, v, P) {
      const th = mix(-span, span, u),
        yy = Math.min(v / wall, 1);
      const thw = th + 0.1 * (yy - 0.5) * (geo.dip > 0.8 ? 1 : 0.3);
      let rad = 0,
        top = 0,
        ws = 0;
      const seam = 0.05;
      for (let i = 0; i < nb; i++) {
        const b = B[i];
        const w =
          sstep(b.a0 - seam, b.a0 + seam, thw) * (1 - sstep(b.a1 - seam, b.a1 + seam, thw)) +
          (i === 0 && thw < b.a0 ? 1 : 0) +
          (i === nb - 1 && thw > b.a1 ? 1 : 0);
        if (w <= 0) continue;
        rad += w * prof(b, thw, yy);
        top += w * topOf(b, thw);
        ws += w;
      }
      rad /= ws;
      top /= ws;
      let gul = 0;
      for (const g of G) {
        const q = Math.abs(th - g.a - g.tw * yy) / (g.w * (0.6 + 0.9 * yy));
        if (q < 1.5) {
          const c = Math.max(0, 1 - q / 1.5);
          const cc = c * c * (3 - 2 * c);
          rad -= g.k * cc * (0.45 + 0.75 * yy);
          top -= g.k * 0.45 * cc;
          gul = Math.max(gul, cc * g.k * 5);
        }
      }
      top += crest(u);
      const end = sstep(0.72, 1, Math.abs(u * 2 - 1));
      top *= 1 - 0.45 * end * (o.endDrop ?? 1);
      const cx = Math.sin(th),
        cz = Math.cos(th);
      let x = cx * rad * Rx,
        z = cz * rad * Rz,
        y = mix(-(o.skirt ?? 0.1), top, yy) * H,
        up = 0.18;
      if (v > wall) {
        const q = (v - wall) / (1 - wall),
          qq = q;
        x = mix(x, roofC[0], qq);
        z = mix(z, roofC[1], qq);
        y =
          mix(top, o.roofTop ?? 0.93, sstep(0, 1, q) * 0.8 + q * 0.2) * H +
          Math.sin(Math.min(1, q * 3) * 1.5708) * H * 0.02;
        up = mix(0.18, 1, sstep(0, 0.25, q));
      } else up = mix(0.18, 0.3, sstep(0.85, 1, yy));
      let dx = cx * (1 - up * 0.8),
        dz = cz * (1 - up * 0.8),
        dy = up;
      const l = Math.hypot(dx, dy, dz);
      P[0] = x;
      P[1] = y;
      P[2] = z;
      P[3] = dx / l;
      P[4] = dy / l;
      P[5] = dz / l;
      P[6] = v > wall ? 1 - 0.7 * sstep(0.6, 1, (v - wall) / (1 - wall)) : 1;
      P[7] = gul * 0.5;
    },
  };
}

export function outcropSpec(seed, S, geo, o = {}) {
  const r = rng(seed * 104729 + 5),
    slope = o.slope ?? 0.35,
    tall = o.tall || 1;
  const g = o.ground || ((x, z) => -z * slope);
  const parts = [],
    n = o.n || r.int(7, 9);
  let yaw0 = Math.atan2(-geo.t[2], geo.t[0]);
  while (yaw0 > Math.PI / 2) yaw0 -= Math.PI;
  while (yaw0 < -Math.PI / 2) yaw0 += Math.PI;
  yaw0 = clamp(yaw0, -0.6, 0.6);
  const dipK = clamp(geo.dip / 1.1, 0.2, 1.2);
  const lean = (r() < 0.5 ? -1 : 1) * (0.2 + 0.25 * dipK);
  const fn = norm(rotV(rotAxis([0, 1, 0], yaw0), [Math.cos(lean), Math.sin(lean) + 0.15 + (1 - dipK) * 0.8, 0.3]));
  const G = frameFrom(fn, r() * 3);
  const S0 = clamp(S * 0.07, 0.15, 1.2) * Math.sqrt(geo.layerK);
  const Hm = S * (o.height ?? 0.48) * tall;
  const R0 = rotAxis([0, 1, 0], yaw0);
  for (let i = 0; i < n; i++) {
    const main = i === 0,
      rank = i / n,
      side = i % 2 ? 1 : -1;
    const along = main ? 0 : side * (0.14 + 0.3 * rank + r.range(-0.04, 0.04)) * S;
    const across = main ? 0 : r.range(-0.16, 0.18) * S;
    const hh = Hm * (main ? 1 : r.range(0.6, 0.9) * (1.15 - rank * 0.55));
    const thick = S * (main ? 0.2 : r.range(0.12, 0.18)) * mix(1.4, 1, clamp(geo.plate));
    const deep = S * (main ? 0.24 : r.range(0.13, 0.22));
    const w = rotV(R0, [along, 0, across]),
      x = w[0],
      z = w[2];
    let lo = g(x, z),
      hi = lo;
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047,
        y = g(x + Math.cos(a) * deep, z + Math.sin(a) * deep);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    const topY = mix(g(x, z), hi, 0.5) + hh,
      botY = lo - S * 0.08;
    const hy = (topY - botY) / 2;
    const M = rotMul(
      rotAxis([0, 1, 0], yaw0 + r.range(-0.18, 0.18)),
      rotMul(
        rotAxis([0, 0, 1], lean * (1 - 0.5 * rank) + r.range(-0.08, 0.08)),
        rotAxis([1, 0, 0], r.range(-0.15, 0.15)),
      ),
    );
    const c = [x, (topY + botY) / 2, z];
    const D = (a, b, cc) => norm(rotV(M, [a, b, cc]));
    const cuts = [
      [D(r.range(-0.8, 0.8), 1, r.range(0.2, 0.7)), [x, topY - hh * 0.12, z + deep * 0.3]],
      [D(r.range(-0.6, 0.6), 1, -r.range(0.3, 0.8)), [x, topY - hh * 0.2, z - deep * 0.4]],
    ];
    const p = chunk(r, c, [thick, hy * 1.1, deep], M, geo, {
      k: S * (0.004 + geo.round * 0.1),
      corners: 5,
      jit: 0.12,
      cutLo: 0.8,
      G,
      amp: 1.1,
      dmg: 0.55,
      oct: 4,
      cuts,
    });
    p.seed = seed * 17 + 3;
    p.shared = true;
    p.S0 = S0;
    p.dmgS = S * 0.3;
    p.maxD = thick * 0.45;
    p.bulge = 0;
    p.core = [0.3, 0.5, 0.35];
    p.dens = 1.4;
    parts.push(p);
  }
  return { kind: 'outcrop', size: S, slope: slope || 0.001, parts, G };
}

export function slabSpec(seed, S, geo, o = {}) {
  const r = rng(seed * 3571 + 11),
    g = o.ground || (() => 0),
    lit = o.lit || 1;
  const Hm = S * (o.height ?? 0.36),
    parts = [];
  const yaw0 = r.range(-0.2, 0.2) - lit * 0.2,
    lean = r.range(0.18, 0.3);
  const R0 = rotAxis([0, 1, 0], yaw0);
  const W = (x, y, z) => rotV(R0, [x * lit, y, z]);
  const M0 = rotMul(R0, rotMul(rotAxis([0, 0, 1], -lit * lean), rotAxis([1, 0, 0], r.range(-0.1, 0.12))));
  const G = frameFrom(norm(rotV(M0, [0.25 * lit, 1, 0.45])), r() * 3);
  const S0 = clamp(S * 0.09, 0.15, 0.8) * Math.sqrt(geo.layerK);
  const add1 = (x, z, hx, hz, h, tw = 0, extra = 0, shared = true) => {
    const w = W(x, 0, z);
    let lo = g(w[0], w[2]),
      hi = lo;
    for (let j = 0; j < 6; j++) {
      const y = g(w[0] + Math.cos(j) * hx * 0.8, w[2] + Math.sin(j) * hz * 0.8);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    const top = mix(g(w[0], w[2]), hi, 0.4) + h,
      bot = lo - S * 0.12,
      hy = (top - bot) / 2;
    const M = rotMul(rotAxis([0, 1, 0], tw), rotMul(M0, rotAxis([1, 0, 0.3], extra)));
    const c = [w[0], (top + bot) / 2, w[2]];
    const D = (a, b, cc) => norm(rotV(M, [a * lit, b, cc]));
    const cuts = [
      [
        D(r.range(0.6, 1.0), r.range(0.4, 0.7), r.range(0.3, 0.6)),
        add([w[0], top - h * 0.2, w[2]], W(hx * 0.7, 0, hz * 0.3)),
      ],
      [D(r.range(0.7, 1.0), 0.1, r.range(0.6, 0.9)), add(c, W(hx * 0.75, 0, hz * 0.7))],
    ];
    const p = chunk(r, c, [hx, hy, hz], M, geo, {
      k: S * 0.01,
      corners: 7,
      jit: 0.13,
      cutLo: 0.76,
      G,
      amp: 0.95,
      dmg: 0.55,
      oct: 3,
      cuts,
    });
    p.seed = shared ? seed * 7 + 1 : seed * 7 + parts.length + 3;
    p.shared = shared;
    p.S0 = S0;
    p.dmgS = S * 0.4;
    p.maxD = Math.min(hx, hz, hy) * 0.3;
    p.bulge = 0;
    p.core = [0.55, 0.5, 0.5];
    p.dens = 1.7;
    parts.push(p);
  };
  const bx = S * 0.24,
    bz = S * 0.2;
  add1(S * 0.1, -S * 0.04, bx, bz, Hm);
  add1(-S * 0.26, 0.0, bx * 0.9, bz * 0.95, Hm * r.range(0.7, 0.82), r.range(-0.15, 0.15), r.range(-0.06, 0.06));
  add1(-S * 0.55, S * 0.03, bx * 0.8, bz * 0.8, Hm * r.range(0.35, 0.48), r.range(-0.25, 0.25), r.range(-0.1, 0.1));
  add1(-S * 0.02, S * 0.2, bx * 0.8, bz * 0.6, Hm * r.range(0.45, 0.6), r.range(-0.25, 0.25), r.range(-0.12, 0.12));
  add1(S * 0.4, -S * 0.04, bx * 0.55, bz * 0.75, Hm * r.range(0.5, 0.65), r.range(-0.3, 0.3), r.range(-0.1, 0.1));
  const nf = r.int(3, 4);
  for (let i = 0; i < nf; i++) {
    const a = r.range(-1.6, 1.6),
      d = S * r.range(0.45, 0.8),
      f = S * r.range(0.07, 0.12);
    add1(
      Math.sin(a) * d * 1.1,
      Math.cos(a) * d * 0.6 + S * 0.1,
      f * 1.3,
      f,
      f * r.range(0.8, 1.2),
      r.range(-0.8, 0.8),
      r.range(-0.4, 0.4),
      false,
    );
  }
  return { kind: 'slab', size: S, parts, G };
}

export function cullShell(S, hidden) {
  const nv = S.pos.length / 3,
    hid = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) hid[v] = hidden(S.pos[v * 3], S.pos[v * 3 + 1], S.pos[v * 3 + 2]) ? 1 : 0;
  const map = new Int32Array(nv).fill(-1),
    T = [];
  let n = 0;
  for (let t = 0; t < S.tri.length; t += 3) {
    const a = S.tri[t],
      b = S.tri[t + 1],
      c = S.tri[t + 2];
    if (hid[a] && hid[b] && hid[c]) continue;
    for (const v of [a, b, c]) {
      if (map[v] < 0) map[v] = n++;
      T.push(map[v]);
    }
  }
  const pos = new Float32Array(n * 3),
    at = new Float32Array(n * 5);
  for (let v = 0; v < nv; v++) {
    const m = map[v];
    if (m < 0) continue;
    pos[m * 3] = S.pos[v * 3];
    pos[m * 3 + 1] = S.pos[v * 3 + 1];
    pos[m * 3 + 2] = S.pos[v * 3 + 2];
    for (let k = 0; k < 5; k++) at[m * 5 + k] = S.at[v * 5 + k];
  }
  return { pos, at, tri: new Uint32Array(T) };
}
export function buildShell(spec, geo, e, o = {}) {
  const ground = o.ground || (spec.slope ? (x, z) => -z * spec.slope : () => 0),
    bury = o.bury ?? Math.max(e * 2, spec.size * 0.06);
  if (spec.wrap) return cullShell(wrapShell(spec, geo, e), (x, y, z) => y < ground(x, z) - bury);
  if (!spec.parts) return solidShell(spec, geo, e);
  const L = spec.parts.map((p) => {
    let S = solidShell(p, geo, e);
    const others = spec.parts.filter((q) => q !== p && !q.xf && !p.xf);
    S = cullShell(S, (x, y, z) => {
      if (!p.xf && y < ground(x, z) - bury) return true;
      for (const q of others) if (sdP(q.solids[0], x, y, z) < -(Math.min(q.maxD, q.S0 * 0.5) + e)) return true;
      return false;
    });
    if (p.xf) {
      const { R, piv, t } = p.xf;
      for (let i = 0; i < S.pos.length; i += 3) {
        const q = add(add(rotV(R, [S.pos[i] - piv[0], S.pos[i + 1] - piv[1], S.pos[i + 2] - piv[2]]), piv), t);
        S.pos[i] = q[0];
        S.pos[i + 1] = q[1];
        S.pos[i + 2] = q[2];
      }
    }
    return S;
  });
  return mergeShells(L);
}
export function mergeShells(L) {
  let nv = 0,
    nt = 0;
  for (const s of L) {
    nv += s.pos.length;
    nt += s.tri.length;
  }
  const pos = new Float32Array(nv),
    at = new Float32Array((nv / 3) * 5),
    tri = new Uint32Array(nt);
  let ov = 0,
    ot = 0;
  for (const s of L) {
    pos.set(s.pos, ov);
    at.set(s.at, (ov / 3) * 5);
    for (let i = 0; i < s.tri.length; i++) tri[ot + i] = s.tri[i] + ov / 3;
    ov += s.pos.length;
    ot += s.tri.length;
  }
  return { pos, tri, at };
}

export { planes, cutP, sdP, solidShell, chunk, blockSolid };
