import { Geo, SKIN, ringAt, lobed, smax, TAU, clamp, sat, mix, sstep, noise } from '../grown/solid/geo.js';
import { Rng } from '../corals/util.js';

const P = new Float32Array(3 * 16),
  RR = new Float32Array(16);

const edgeOf = (d) => clamp(d * 0.0065, 0.09, 0.3);
const pitchOf = (d) => clamp(0.02 + d * 0.0038, 0.07, 0.24);

export function formCost(kind, R, d, o = {}) {
  const area = Math.PI * R * R;
  if (kind === 'thicket') return (area / (pitchOf(d) * (o.pitch || 1)) ** 2) * (d > 34 ? 3 : 9) * 0.95 + 300;
  if (kind === 'clump')
    return (
      clamp(Math.round(2 + R * 3), 3, 7) * 70 + (o.tuft ? (area / (pitchOf(d) * 1.1) ** 2) * (d > 34 ? 3 : 9) * 1.3 : 0)
    );
  if (kind === 'table') return 2500 + (o.budget || 1500) * 1.3;
  if (kind === 'tiers') return (o.n || 3) * (d > 30 ? 450 : 900);
  return 300;
}
const headRes = (R, d) => {
  const e = edgeOf(d);
  return [clamp(Math.round((TAU * R) / e), 12, 64), clamp(Math.round((R * 1.4) / e), 5, 18)];
};

function groundField(c, rock, R, N = 12, M = 4) {
  const T = new Float32Array(N * (M + 1)),
    step = R / M;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU,
      ca = Math.cos(a),
      sa = Math.sin(a);
    const dx = c.ux * ca + c.vx * sa,
      dy = c.uy * ca + c.vy * sa,
      dz = c.uz * ca + c.vz * sa;
    let g = 0;
    for (let j = 1; j <= M; j++) {
      const s = j * step;
      let h = g;
      for (let it = 0; it < 3; it++)
        h -= clamp(rock(c.x + dx * s + c.ax * h, c.y + dy * s + c.ay * h, c.z + dz * s + c.az * h), -0.5, 0.5);
      g = clamp(h, g - step * 1.1, g + step * 1.1);
      T[i * (M + 1) + j] = g;
    }
  }
  return (u, v) => {
    const r = Math.hypot(u, v);
    if (r < 1e-4) return 0;
    let f = (Math.atan2(v, u) / TAU) * N;
    if (f < 0) f += N;
    const i = Math.min(N - 1, f | 0),
      w = f - i,
      q = Math.min(M - 1e-3, r / step),
      j = q | 0,
      t = q - j;
    const a = i * (M + 1) + j,
      b = ((i + 1) % N) * (M + 1) + j;
    return (T[a] * (1 - t) + T[a + 1] * t) * (1 - w) + (T[b] * (1 - t) + T[b + 1] * t) * w;
  };
}

function body(G, c, rng, rock, o) {
  const R = c.R,
    H = o.H,
    gnd = groundField(c, rock, R * 1.1);
  const out = lobed(rng, 48, rng.int(4, 7), o.lobe ?? 0.22, 0.12);
  const caps = [[0, 0, R * 0.6, H]];
  const nc = o.caps ?? clamp(Math.round(3 + R * 6), 3, 16);
  for (let k = 0; k < nc; k++) {
    const a = rng.range(0, TAU),
      d = R * rng.range(0.25, 0.7);
    caps.push([
      Math.cos(a) * d,
      Math.sin(a) * d,
      R * rng.range(0.22, 0.45),
      H * rng.range(0.5, 1.1) * (1 - (0.3 * d) / R),
    ]);
  }
  const ph = rng.range(0, 90),
    kf = o.kf || 3.2,
    ka = o.ka ?? 0.08;
  const hAt = (u, v, f) => {
    let h = H * 0.45 * Math.sqrt(Math.max(0, 1 - f * f));
    for (const [x, y, r, hh] of caps) {
      const d2 = ((u - x) ** 2 + (v - y) ** 2) / (r * r);
      if (d2 < 1) h = smax(h, hh * Math.sqrt(1 - d2), 0.04 + R * 0.03);
    }
    h += ka * (0.5 + R) * noise(u * kf + ph, v * kf, 3.3);
    return h * (1 - sstep(0.7, 1.05, f) * 0.85);
  };
  const [na, nr] = o.res || headRes(R, c.dist);
  G.skin(o.skin, o.k || 1, o.tag ?? 1, 0);
  const ao0 = o.ao0 ?? 0.45,
    ao1 = o.ao1 ?? 1;
  G.grid(
    na,
    nr,
    (i, j) => {
      const a = (i / na) * TAU,
        r1 = R * ringAt(out, a),
        f = j / nr,
        ff = Math.sin(f * 1.5708) * 0.6 + f * 0.4,
        r = r1 * ff;
      const u = Math.cos(a) * r,
        v = Math.sin(a) * r;
      const h = j === nr ? -0.12 - R * 0.08 : hAt(u, v, ff);
      const k = sat(h / Math.max(0.05, H));
      G.p(
        u,
        gnd(u, v) + h,
        v,
        j === nr ? ao0 * 0.8 : mix(ao0, ao1, sstep(0.25, 0.95, k)),
        (o.tip || 0) * sstep(0.6, 1, k),
        0,
        sat(0.35 + 0.4 * k),
        (o.youth || 0) * k,
      );
    },
    { closed: true, pole: true },
  );
  return { gnd, hAt, rAt: (a) => R * ringAt(out, a) };
}

const W = (c, u, h, v, o) => {
  o[0] = c.x + c.ux * u + c.ax * h + c.vx * v;
  o[1] = c.y + c.uy * u + c.ay * h + c.vy * v;
  o[2] = c.z + c.uz * u + c.az * h + c.vz * v;
  return o;
};
const D3 = (c, u, h, v, o) => {
  o[0] = c.ux * u + c.ax * h + c.vx * v;
  o[1] = c.uy * u + c.ay * h + c.vy * v;
  o[2] = c.uz * u + c.az * h + c.vz * v;
  return o;
};
const A = [0, 0, 0],
  B = [0, 0, 0];

function limb(G, n, sides, r0, r1, ao0, ao1, vis0, vis1, tip, tone, qx, qy, qz, cap = 0.9) {
  for (let k = 0; k < n; k++) RR[k] = mix(r0, r1, k / (n - 1));
  const M = G.M;
  const v0 = G.tube(
    P,
    RR,
    n,
    sides,
    (k, T) => {
      const f = k / (n - 1);
      T[0] = mix(ao0, ao1, f);
      T[1] = f > 0.7 ? tip : 0;
      T[2] = 0;
      T[3] = tone;
      T[4] = 0.75 * f * f;
      T[5] = mix(vis0, vis1, f);
    },
    { cap, soft: 0.4, twist: tone * 6 },
  );
  for (let i = v0; i < M.nv; i++) M.setQ(i, qx, qy, qz);
}

function thicket(M, c, rng, rock, o) {
  const L = new Geo(M, c),
    G = new Geo(M, null),
    R = c.R,
    H = c.hh;
  const tall = o.tall || 0,
    chunk = sstep(22, 36, c.dist);
  const core = body(L, c, rng, rock, {
    H: H * (tall ? 0.45 : 0.75),
    skin: SKIN.lattice,
    k: 0.9,
    tag: 0,
    ao0: mix(0.3, 0.18, chunk),
    ao1: 0.75,
    caps: clamp(Math.round(R * mix(7, 4, chunk)), 4, 14),
    res: [clamp(Math.round(R * 18), 10, 28), clamp(Math.round(R * 5), 4, 7)],
    ka: 0.14,
  });
  const pitch = pitchOf(c.dist) * (tall ? 1.35 : 1) * (o.pitch || 1),
    far = c.dist > 34;
  const n = Math.max(10, Math.round((Math.PI * R * R) / (pitch * pitch)));
  const len0 = tall ? clamp(H * 0.6, 0.25, 0.7) : clamp(pitch * 1.7, 0.12, 0.32);
  const r0 = pitch * (tall ? 0.26 : 0.36);
  const tR = clamp(Math.max(pitch * 2.6, 0.22 + 0.2 * chunk), 0.2, 0.7),
    nT = clamp(Math.round((R / tR) ** 2 * 1.2), 2, 60),
    T = [];
  for (let q = 0; q < nT; q++) {
    const a = q * 2.4 + rng.sym(0.5),
      r = R * Math.sqrt((q + 0.5) / nT) * 0.95;
    T.push([Math.cos(a) * r, Math.sin(a) * r, tR * rng.range(0.8, 1.3), rng.range(0.6, 1.2)]);
  }
  const up = o.up ?? mix(0.15, 0.6, sstep(-0.6, 0.5, c.ny));
  G.limb(SKIN.tuft, 1.2, 0.6, 0);
  const rot = rng.range(0, TAU);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + rot + rng.sym(0.3),
      f = Math.sqrt((i + 0.5) / n);
    const r = core.rAt(a) * f * 0.97,
      u = Math.cos(a) * r + rng.sym(pitch * 0.3),
      v = Math.sin(a) * r + rng.sym(pitch * 0.3);
    let gv = -9,
      tx = 0,
      tz = 0,
      th = 1;
    for (const t of T) {
      const ex = u - t[0],
        ez = v - t[1],
        q = 1 - Math.sqrt(ex * ex + ez * ez) / t[2];
      if (q > gv) {
        gv = q;
        tx = ex / t[2];
        tz = ez / t[2];
        th = t[3];
      }
    }
    const grp = sstep(0, 0.7, gv);
    const ch = core.hAt(u, v, f),
      h = core.gnd(u, v) + ch - 0.05;
    W(c, u, h, v, A);
    const splay = 0.2 + 0.8 * f * f;
    D3(c, Math.cos(a) * splay + tx * 0.7, 1, Math.sin(a) * splay + tz * 0.7, B);
    let dx = B[0] + rng.sym(0.3),
      dy = B[1] + up + rng.sym(0.2),
      dz = B[2] + rng.sym(0.3);
    let l = Math.hypot(dx, dy, dz);
    dx /= l;
    dy /= l;
    dz /= l;
    const len =
      len0 * (1 + 0.5 * chunk) * rng.range(0.75, 1.2) * mix(0.55 - 0.15 * chunk, 1.15 * th, grp) * (1 - 0.3 * f * f);
    const lift = sat(ch / Math.max(0.1, H * 0.7));
    const tone = sat(0.3 + 0.4 * grp),
      ao1 = clamp(mix(0.6 - 0.15 * chunk, 1.0, grp) * mix(0.8, 1.05, lift), 0.35, 1),
      vis = clamp(mix(0.45 - 0.12 * chunk, 0.9, grp) * mix(0.8, 1.05, lift), 0.25, 1);
    let qx = dx * 0.7 + c.ax * 0.3,
      qy = dy * 0.7 + c.ay * 0.3 + 0.45,
      qz = dz * 0.7 + c.az * 0.3;
    l = Math.hypot(qx, qy, qz);
    qx /= l;
    qy /= l;
    qz /= l;
    const rr = r0 * rng.range(0.85, 1.2) * mix(0.9, 1.15, grp);
    P[0] = A[0];
    P[1] = A[1];
    P[2] = A[2];
    if (tall) {
      P[3] = A[0] + dx * len * 0.5;
      P[4] = A[1] + dy * len * 0.45;
      P[5] = A[2] + dz * len * 0.5;
      P[6] = A[0] + dx * len * 0.85;
      P[7] = A[1] + (dy * 0.8 + 0.2) * len;
      P[8] = A[2] + dz * len * 0.85;
      const mx = P[3],
        my = P[4],
        mz = P[5];
      limb(G, 3, 4, rr * 1.25, rr * 0.8, 0.35, ao1, 0.3, vis, 0.4, tone, qx, qy, qz, 0.7);
      const fa = rng.range(0, TAU),
        fl = len * rng.range(0.35, 0.5);
      P[0] = mx;
      P[1] = my;
      P[2] = mz;
      P[3] = mx + (Math.cos(fa) * 0.8 + dx * 0.4) * fl;
      P[4] = my + (0.5 + dy * 0.4) * fl;
      P[5] = mz + (Math.sin(fa) * 0.8 + dz * 0.4) * fl;
      limb(G, 2, 3, rr * 0.95, rr * 0.75, 0.5, ao1, 0.45, vis, 0.4, tone, qx, qy, qz, 0.7);
    } else if (far) {
      const v0 = M.nv;
      G.shoot(A[0], A[1], A[2], dx, dy, dz, len * 1.3, rr * 1.5, 0.4, ao1, 0.4, 0, 0.75, 0.35, vis, tone, 0, 1, i);
      for (let q = v0; q < M.nv; q++) M.setQ(q, qx, qy, qz);
    } else {
      P[3] = A[0] + dx * len;
      P[4] = A[1] + dy * len;
      P[5] = A[2] + dz * len;
      limb(G, 2, 3, rr * 1.25, rr * 0.75, 0.38, ao1, 0.35, vis, 0.4, tone, qx, qy, qz, 0.8);
    }
  }
  M.canopy = 0;
}

function reach(rock, x, y, z, dx, dz, max, clear = 0.08) {
  const st = Math.max(0.15, max / 8);
  for (let s = st; s <= max; s += st) if (rock(x + dx * s, y, z + dz * s) < clear) return s - st * 0.5;
  return max;
}

function plate(G, rng, rock, o) {
  const M = G.M,
    R = o.R,
    ph = rng.range(0, 90),
    e = edgeOf(o.dist);
  const fx = Math.cos(o.face),
    fz = Math.sin(o.face);
  const ox = o.x + fx * o.off,
    oz = o.z + fz * o.off;
  const na = clamp(Math.round((o.span * R) / (e * 0.7)), 16, 56),
    nr = clamp(Math.round(R / (e * 1.2)), 4, 8),
    nu = nr + 1;
  const nl = rng.int(3, 6),
    lobes = [];
  let acc = 0;
  for (let k = 0; k < nl; k++) {
    const w = rng.range(0.6, 1.6);
    lobes.push([acc, w, rng.range(0.82, 1.15), rng.range(0.1, 0.25)]);
    acc += w;
  }
  const skew = rng.sym(0.3),
    env = rng.range(0.35, 0.7);
  const ang = new Float32Array(na + 1),
    rad = new Float32Array(na + 1),
    lim = new Float32Array(13);
  for (let i = 0; i <= 12; i++) {
    const a = o.face + (i / 12 - 0.5) * o.span;
    lim[i] = reach(rock, ox, o.y + 0.05, oz, Math.cos(a), Math.sin(a), R * 1.4, 0.02);
  }
  for (let i = 0; i <= na; i++) {
    const w = i / na,
      t = Math.min(acc - 1e-4, w * acc);
    let k = 0;
    while (k < nl - 1 && t >= lobes[k + 1][0]) k++;
    const L = lobes[k],
      u = ((t - L[0]) / L[1]) * 2 - 1;
    const ws = clamp(w + skew * w * (1 - w) * 2, 0, 1);
    let q =
      R *
      (o.back + (1 - o.back) * Math.pow(Math.sin(Math.PI * ws), env)) *
      L[2] *
      (1 - L[3] * (1 - Math.sqrt(Math.max(0, 1 - u * u)))) *
      (1 + 0.05 * noise(w * 7 + ph, 1, 2));
    const li = w * 12,
      j = Math.min(11, li | 0),
      lm = mix(lim[j], lim[j + 1], li - j);
    ang[i] = o.face + (w - 0.5) * o.span;
    rad[i] = Math.max(0.15, Math.min(q, lm + 0.1));
  }
  {
    const t = rad.slice();
    for (let i = 1; i < na; i++) rad[i] = 0.6 * t[i] + 0.2 * (t[i - 1] + t[i + 1]);
  }
  const rise = o.rise,
    roll = rng.sym(0.1),
    wave = rng.range(0.015, 0.04);
  const th = clamp(R * 0.16, 0.08, 0.2),
    lipT = clamp(o.dist * 0.0035, 0.05, 0.1),
    deep = o.deep;
  const nrib = Math.max(4, Math.round(na / 6));
  const yAt = (w, f, q) =>
    o.y + q * rise * (0.4 + 0.6 * f) + roll * (w - 0.5) * q + wave * R * f * f * Math.sin(w * nl * TAU + ph);
  const shade = (x, z) => {
    let s = 1;
    for (const a of o.above || [])
      s = Math.min(s, mix(0.62, 1, sstep(a.r * 0.6, a.r * 1.15, Math.hypot(x - a.x, z - a.z))));
    return s;
  };
  const rootX = o.x - fx * 0.5,
    rootZ = o.z - fz * 0.5,
    rootY = o.y - deep;
  const v0 = M.nv;
  G.skin(o.skin, 1.1, 1, 1);
  G.grid(na, nr + nu, (i, j) => {
    const w = i / na,
      ca = Math.cos(ang[i]),
      sa = Math.sin(ang[i]);
    if (j <= nr) {
      const f = j / nr,
        q = 0.03 + rad[i] * f,
        x = ox + ca * q,
        z = oz + sa * q,
        k = noise(x * 3 + ph, z * 3, 2);
      const edge = sstep(0.7, 1, f) * sstep(0, 0.12, Math.min(w, 1 - w));
      G.p(
        x,
        yAt(w, f, q) + mix(th, lipT, f) * 0.5 + 0.02 * k,
        z,
        clamp(mix(0.65, 1, sstep(0, 0.7, f)) + 0.1 * k, 0.3, 1) * shade(x, z),
        0.3 * edge,
        0,
        sat(0.5 + 0.3 * k),
        sat(1 - ((1 - f) * R) / 0.6),
      );
    } else {
      const t = (j - nr) / nu,
        f = 1 - t,
        q = 0.03 + rad[i] * f;
      const rib = Math.cos(w * nrib * TAU + 1.5 * noise(w * 4 + ph, t * 2, 1));
      const pull = sstep(0.55, 1, t);
      let x = ox + ca * q,
        z = oz + sa * q,
        y =
          yAt(w, f, q) -
          mix(th, lipT, f) * 0.7 -
          deep * t * t * t -
          0.03 * R * Math.max(0, rib) * Math.sin(Math.PI * t) -
          0.02;
      x = mix(x, rootX, pull * 0.8);
      z = mix(z, rootZ, pull * 0.8);
      y = mix(y, rootY, pull * 0.7);
      G.p(
        x,
        y,
        z,
        clamp(mix(0.92, 0.55, t) + 0.12 * rib, 0.4, 1),
        0.25 * sstep(0.25, 0, t),
        0,
        sat(0.5 + 0.3 * rib),
        0.4 * f,
      );
    }
  });
  for (let i = v0; i < M.nv; i++) {
    const b = i * 32,
      ny = M.S[b + 13] / 127;
    if (ny > -0.05) continue;
    let dx = M.F[i * 8] - rootX,
      dz = M.F[i * 8 + 2] - rootZ;
    const l = Math.hypot(dx, dz) || 1;
    let nx = (dx / l) * 0.8 + (M.S[b + 12] / 127) * 0.8,
      nz = (dz / l) * 0.8 + (M.S[b + 14] / 127) * 0.8,
      y = -0.4;
    const k = 1 / (Math.hypot(nx, y, nz) || 1);
    M.setN(i, nx * k, y * k, nz * k);
  }
  if (o.shoots > 0) {
    G.limb(SKIN.scale, 0.8, 0.75, 0);
    const area = o.span * R * R * 0.35,
      pitch = Math.max(pitchOf(o.dist) * 0.8, Math.sqrt(area / o.shoots)),
      cnt = Math.min(o.shoots, Math.round(area / (pitch * pitch)));
    for (let s = 0; s < cnt; s++) {
      const w = rng.range(0.04, 0.96),
        fi = w * na,
        i = Math.min(na - 1, fi | 0),
        r1 = mix(rad[i], rad[i + 1], fi - i),
        a = o.face + (w - 0.5) * o.span;
      const f = s < cnt * 0.35 ? rng.range(0.9, 1.0) : 0.25 + 0.75 * Math.sqrt(rng.next()),
        q = r1 * f;
      const x = ox + Math.cos(a) * q,
        z = oz + Math.sin(a) * q;
      if (shade(x, z) < 0.8) continue;
      const edge = sstep(0.8, 1, f),
        ln = 0.3 + 1.4 * edge;
      G.shoot(
        x,
        yAt(w, f, q) + 0.01,
        z,
        Math.cos(a) * ln + rng.sym(0.3),
        1,
        Math.sin(a) * ln + rng.sym(0.3),
        pitch * rng.range(0.7, 1.1),
        pitch * 0.4,
        0.7,
        1,
        0.1 + 0.5 * edge,
        0.3,
        0.8,
        0.65,
        0.85,
        0.5,
        0,
        1,
        s,
      );
    }
    M.canopy = 0;
  }
  return { x: ox + fx * R * 0.4, y: o.y, z: oz + fz * R * 0.4, r: R * 0.8 };
}

const outFace = (c, rng) => (Math.hypot(c.nx, c.nz) > 0.2 ? Math.atan2(c.nz, c.nx) : rng.range(0, TAU));

function table(M, c, rng, rock, o) {
  const G = new Geo(M, null),
    R = c.R,
    face = o.face ?? outFace(c, rng);
  const lift = clamp(R * 0.3, 0.3, 0.6),
    shoots = Math.round((o.budget || 1500) / 3);
  const main = plate(G, rng, rock, {
    x: c.x,
    y: c.y + lift,
    z: c.z,
    face,
    span: rng.range(4.2, 5.2),
    R: R * 1.25,
    off: R * 0.35,
    back: 0.35,
    dist: c.dist,
    shoots,
    rise: rng.range(0.0, 0.08),
    deep: R * 0.2,
    skin: SKIN.lattice,
  });
  const nd = o.high ? 0 : R > 1.3 ? rng.int(1, 2) : rng.int(0, 1);
  for (let k = 0; k < nd; k++) {
    const sd = k ? -1 : 1,
      a = face + sd * rng.range(0.8, 1.3),
      r = R * rng.range(0.5, 0.7);
    const px = c.x + Math.cos(a) * R * 0.5,
      pz = c.z + Math.sin(a) * R * 0.5,
      py = c.y + lift - rng.range(0.45, 0.8);
    const hit = findWall(rock, px, py, pz, Math.cos(a), Math.sin(a));
    if (!hit) continue;
    plate(G, rng, rock, {
      x: hit[0],
      y: py,
      z: hit[1],
      face: a - sd * 0.3,
      span: rng.range(3, 4),
      R: r * 1.3,
      off: r * 0.2,
      back: 0.3,
      dist: c.dist,
      shoots: shoots * 0.3,
      rise: rng.range(0, 0.1),
      deep: r * 0.25,
      skin: SKIN.lattice,
      above: [main],
    });
  }
}

function findWall(rock, x, y, z, ox, oz) {
  let px = x + ox * 1.2,
    pz = z + oz * 1.2;
  if (rock(px, y, pz) < 0) return null;
  for (let s = 0; s < 14; s++) {
    const d = rock(px, y, pz);
    if (d < 0.06) return [px, pz];
    const st = Math.max(0.1, d);
    px -= ox * st;
    pz -= oz * st;
  }
  return null;
}

function tiers(M, c, rng, rock, o) {
  const G = new Geo(M, null),
    face = outFace(c, rng),
    ox = Math.cos(face),
    oz = Math.sin(face);
  const n = o.n || 3,
    R = c.R,
    acro = !!o.tuft,
    skin = acro ? SKIN.lattice : SKIN[o.skin || 'rib'];
  const above = [];
  let side = 0,
    y = c.y,
    drift = rng.chance(0.5) ? 1 : -1;
  for (let t = 0; t < n; t++) {
    const r = R * (t === 0 ? rng.range(0.7, 0.95) : rng.range(0.6, 1.2));
    if (t) {
      if (rng.chance(0.3)) drift = -drift;
      side = clamp(side + drift * R * rng.range(0.4, 1.0), -R * 1.6, R * 1.6);
      y -= clamp(r * rng.range(0.4, 0.65), 0.3, 0.9);
    }
    const hit = t ? findWall(rock, c.x - oz * side, y, c.z + ox * side, ox, oz) : [c.x, c.z];
    if (!hit) continue;
    above.push(
      plate(G, rng, rock, {
        x: hit[0],
        y,
        z: hit[1],
        face: face + rng.sym(0.4),
        span: rng.range(2.4, 3.6),
        R: r * 1.15,
        off: 0.1,
        back: 0.3,
        dist: c.dist,
        shoots: acro ? (c.dist > 30 ? 40 : 130) : 0,
        rise: acro ? rng.range(0, 0.1) : rng.range(0.08, 0.22),
        deep: r * 0.25,
        skin,
        above: above.slice(),
      }),
    );
  }
}

const FORMS = { thicket, table, tiers };

export function growForm(M, c, id, rock) {
  M.col = id;
  M.canopy = 0;
  M.fade = 0;
  M.extra = 0;
  M.soft = 0;
  FORMS[c.grow.kind](M, c, new Rng(c.seed + 17), rock, c.grow);
  M.canopy = 0;
}

function clump(M, c, rng, rock, o) {
  const G = new Geo(M, null),
    R = c.R,
    gnd = groundField(c, rock, R * 1.1, 8, 3);
  const n = clamp(Math.round(2 + R * 3), 3, 7),
    far = c.dist > 34,
    sides = far ? 6 : 8,
    tuft = !!o.tuft;
  const rot = rng.range(0, TAU),
    lobes = [];
  for (let i = 0; i < n; i++) {
    const a = rot + i * 2.4 + rng.sym(0.3),
      d = i ? R * rng.range(0.45, 0.75) : R * 0.1,
      u = Math.cos(a) * d,
      v = Math.sin(a) * d;
    const r = R * (i ? rng.range(0.32, 0.65) : 0.75),
      h = r * rng.range(0.8, 1.4) * (c.hh / (R * 0.8));
    W(c, u, Math.max(gnd(u, v), -0.4 * R) - r * 0.15, v, A);
    D3(c, Math.cos(a) * d * 0.7, 1, Math.sin(a) * d * 0.7, B);
    let dx = B[0],
      dy = B[1] + 0.45,
      dz = B[2];
    const l = Math.hypot(dx, dy, dz);
    dx /= l;
    dy /= l;
    dz /= l;
    lobes.push([A[0], A[1], A[2], dx, dy, dz, r, h, a]);
  }
  G.skin(tuft ? SKIN.lattice : (SKIN[o.skin] ?? SKIN.pitted), 0.9, tuft ? 0 : 1, 0);
  const prof = tuft ? [0.8, 1.0, 0.95, 0.7, 0.35] : [0.85, 1.0, 0.88, 0.62, 0.3],
    ts = [0, 0.3, 0.6, 0.82, 0.96];
  for (const [x, y, z, dx, dy, dz, r, h, a] of lobes) {
    const k0 = tuft ? 0.85 : 1;
    for (let k = 0; k < 5; k++) {
      P[k * 3] = x + dx * h * ts[k] * k0;
      P[k * 3 + 1] = y + dy * h * ts[k] * k0;
      P[k * 3 + 2] = z + dz * h * ts[k] * k0;
      RR[k] = r * prof[k] * k0;
    }
    const tone = rng.range(0.35, 0.7),
      g = tuft ? 0.75 : 1;
    G.tube(
      P,
      RR,
      5,
      sides,
      (k, T) => {
        T[0] = [0.2, 0.45, 0.8, 1, 1][k] * g;
        T[1] = 0;
        T[2] = 0;
        T[3] = tone;
        T[4] = 0;
      },
      { cap: 0.4, soft: 0.5, wob: 0.16, twist: a },
    );
  }
  if (!tuft) return;
  G.limb(SKIN.tuft, 1.2, 0.6, 0);
  const pitch = pitchOf(c.dist) * 1.1;
  for (const [x, y, z, dx, dy, dz, r, h, a] of lobes) {
    let bx = dz,
      by = 0,
      bz = -dx;
    let l = Math.hypot(bx, bz);
    if (l < 0.1) {
      bx = 1;
      bz = 0;
      l = 1;
    }
    bx /= l;
    bz /= l;
    const cx = dy * bz - dz * by,
      cy = dz * bx - dx * bz,
      cz = dx * by - dy * bx;
    const m = clamp(Math.round((4 * r * r) / (pitch * pitch)), 8, 60),
      lit = rng.range(0.75, 1.1);
    for (let i = 0; i < m; i++) {
      const t = 0.3 + 0.7 * ((i + 0.5) / m),
        an = i * 2.4 + a,
        th = (1 - t) * 1.9,
        st = Math.sin(th),
        ct = Math.cos(th);
      const ex = (bx * Math.cos(an) + cx * Math.sin(an)) * st + dx * ct,
        ey = (by * Math.cos(an) + cy * Math.sin(an)) * st + dy * ct,
        ez = (bz * Math.cos(an) + cz * Math.sin(an)) * st + dz * ct;
      const px = x + dx * h * 0.35 + (ex - dx * ct) * r * 0.75 + dx * ct * h * 0.45,
        py = y + dy * h * 0.35 + (ey - dy * ct) * r * 0.75 + dy * ct * h * 0.45,
        pz = z + dz * h * 0.35 + (ez - dz * ct) * r * 0.75 + dz * ct * h * 0.45;
      let sx = ex + rng.sym(0.25),
        sy = ey + 0.4 + rng.sym(0.2),
        sz = ez + rng.sym(0.25);
      l = Math.hypot(sx, sy, sz);
      sx /= l;
      sy /= l;
      sz /= l;
      const len = pitch * rng.range(1.2, 2.0),
        ao1 = clamp(mix(0.4, 0.9, t) * lit, 0.3, 1),
        vis = clamp(mix(0.28, 0.75, t) * lit, 0.22, 1);
      if (far) {
        const v0 = M.nv;
        G.shoot(px, py, pz, sx, sy, sz, len * 1.2, pitch * 0.65, 0.35, ao1, 0.25, 0, 0.6, 0.3, vis, 0.5, 0, 1, i);
        for (let q = v0; q < M.nv; q++) M.setQ(q, sx, sy, sz);
      } else {
        P[0] = px;
        P[1] = py;
        P[2] = pz;
        P[3] = px + sx * len;
        P[4] = py + sy * len;
        P[5] = pz + sz * len;
        limb(G, 2, 3, pitch * 0.52, pitch * 0.36, 0.35, ao1, 0.3, vis, 0.25, 0.5, sx, sy, sz, 0.8);
      }
    }
  }
  M.canopy = 0;
}
FORMS.clump = clump;

FORMS.rubble = function (M, c, rng, rock) {
  const G = new Geo(M, null),
    gnd = groundField(c, rock, c.R, 8, 3);
  G.skin(SKIN.dead, 1, 1, 0);
  const n = rng.int(14, 22);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, TAU),
      r = c.R * Math.sqrt(rng.next()),
      u = Math.cos(a) * r,
      v = Math.sin(a) * r,
      b = rng.range(0, TAU);
    const chip = rng.chance(0.3),
      len = chip ? rng.range(0.06, 0.12) : rng.range(0.15, 0.35),
      rr = chip ? rng.range(0.05, 0.09) : rng.range(0.022, 0.04);
    for (let k = 0; k < 3; k++) {
      const t = (k / 2 - 0.5) * len,
        pu = u + Math.cos(b) * t,
        pv = v + Math.sin(b) * t;
      W(c, pu, gnd(pu, pv) + rr * 0.6 + (k === 1 ? 0.015 : 0), pv, A);
      P.set(A, k * 3);
      RR[k] = rr * (k === 1 ? 1 : 0.8);
    }
    const tone = rng.next();
    G.tube(
      P,
      RR,
      3,
      4,
      (k, T) => {
        T[0] = 0.8;
        T[1] = 0;
        T[2] = 1;
        T[3] = tone;
        T[4] = 0;
      },
      { cap: 0.6, soft: 0.3, twist: b },
    );
  }
};
