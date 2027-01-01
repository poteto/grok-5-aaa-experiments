export function rand(seed) {
  let s = (Math.imul((seed | 0) ^ 0x51ed270b, 0x85ebca6b) ^ 0x2545f491) >>> 0;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f();
  f();
  f.r = (a, b) => a + (b - a) * f();
  f.g = () => (f() + f() + f() - 1.5) * 2;
  return f;
}
const cl = (x, a, b) => (x < a ? a : x > b ? b : x),
  sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const nz = (x, y, z) => {
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  return [x / l, y / l, z / l];
};

function off(d, ang, az) {
  let ux, uy, uz;
  if (Math.abs(d[1]) < 0.9) {
    const l = Math.hypot(d[2], d[0]) || 1;
    ux = d[2] / l;
    uy = 0;
    uz = -d[0] / l;
  } else {
    const l = Math.hypot(d[1], d[0]) || 1;
    ux = d[1] / l;
    uy = -d[0] / l;
    uz = 0;
  }
  const vx = d[1] * uz - d[2] * uy,
    vy = d[2] * ux - d[0] * uz,
    vz = d[0] * uy - d[1] * ux;
  const s = Math.sin(ang),
    c = Math.cos(ang),
    a = Math.cos(az) * s,
    b = Math.sin(az) * s;
  return [d[0] * c + ux * a + vx * b, d[1] * c + uy * a + vy * b, d[2] * c + uz * a + vz * b];
}

function field(seed) {
  const h = (i, j, k) => {
    let v = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683) ^ seed;
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  return (x, y, z) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    let u = x - i,
      v = y - j,
      w = z - k;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    w = w * w * (3 - 2 * w);
    const a = mix(mix(h(i, j, k), h(i + 1, j, k), u), mix(h(i, j + 1, k), h(i + 1, j + 1, k), u), v),
      b = mix(mix(h(i, j, k + 1), h(i + 1, j, k + 1), u), mix(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v);
    return mix(a, b, w);
  };
}

export function grid(lo, hi, cs, maxN = 64) {
  cs = Math.max(cs, (hi[0] - lo[0]) / maxN, (hi[1] - lo[1]) / maxN, (hi[2] - lo[2]) / maxN);
  const nx = Math.ceil((hi[0] - lo[0]) / cs) + 1,
    ny = Math.ceil((hi[1] - lo[1]) / cs) + 1,
    nz_ = Math.ceil((hi[2] - lo[2]) / cs) + 1,
    D = new Float32Array(nx * ny * nz_),
    inv = 1 / cs;
  const id = (x, y, z) => {
    const i = Math.floor((x - lo[0]) * inv),
      j = Math.floor((y - lo[1]) * inv),
      k = Math.floor((z - lo[2]) * inv);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz_ ? -1 : (j * nz_ + k) * nx + i;
  };
  return {
    lo,
    cs,
    nx,
    ny,
    nz: nz_,
    D,
    id,
    get: (x, y, z) => {
      const i = id(x, y, z);
      return i < 0 ? 0 : D[i];
    },
    add: (x, y, z, v) => {
      const i = id(x, y, z);
      if (i >= 0) D[i] += v;
    },
  };
}
function blur(G) {
  const { nx, ny, nz: nzz, D } = G,
    O = new Float32Array(D.length),
    sy = nx * nzz;
  for (let j = 1; j < ny - 1; j++)
    for (let k = 1; k < nzz - 1; k++)
      for (let i = 1; i < nx - 1; i++) {
        const o = (j * nzz + k) * nx + i;
        O[o] = D[o] * 0.4 + (D[o - 1] + D[o + 1] + D[o - nx] + D[o + nx] + D[o - sy] + D[o + sy]) * 0.1;
      }
  D.set(O);
}

export const GROW = {
  fill: 0.85,
  width: 0.0042,
  over: 1.6,
  gap: 0.75,
  gapSize: 1.7,
  droop: 1,
  kink: 1,
  spread: 1,
  len: 1,
  catkin: 0.16,
  buds: 1,
};

export function growCrown(guides, o = {}) {
  const C = { ...GROW, ...o },
    R = rand(C.seed || 1),
    F = field((C.seed || 1) * 7919),
    F2 = field((C.seed || 1) * 104729 + 3);
  const S = C.scale || 1,
    m = 1 / S;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  let total = 0;
  for (const g of guides) {
    total += g.area;
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c], g.a[c] - g.hw, g.b[c] - g.hw);
      hi[c] = Math.max(hi[c], g.a[c] + g.hw, g.b[c] + g.hw);
    }
  }
  if (!guides.length || total <= 0) return { shoots: [], source: 0, stats: {} };
  const pad = 1.2 * m;
  for (let c = 0; c < 3; c++) {
    lo[c] -= pad;
    hi[c] += pad;
  }
  const E = grid(lo, hi, (C.env || 0.4) * m, 56);
  for (const g of guides) {
    const L = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1], g.b[2] - g.a[2]),
      n = Math.max(2, Math.ceil(L / E.cs));
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        x = mix(g.a[0], g.b[0], t),
        y = mix(g.a[1], g.b[1], t),
        z = mix(g.a[2], g.b[2], t),
        w = g.hw * (0.5 + 0.6 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)));
      const v = g.area / (n + 1);
      E.add(x, y, z, v * 0.4);
      E.add(x + w, y, z, v * 0.15);
      E.add(x - w, y, z, v * 0.15);
      E.add(x, y, z + w, v * 0.15);
      E.add(x, y, z - w, v * 0.15);
    }
  }
  blur(E);
  blur(E);
  let emean = 0,
    ec = 0;
  for (const v of E.D)
    if (v > 0) {
      emean += v;
      ec++;
    }
  emean /= Math.max(1, ec);
  const inside = (x, y, z) => E.get(x, y, z) / emean;
  const shoots = [];
  const want = total * C.fill,
    wr = C.width * m;
  const floor = C.floor ?? -1e9;
  const gs = 1 / (C.gapSize * m);
  const vig = (x, y, z) => {
    const v = F(x * gs, y * gs * 0.7, z * gs) * 0.7 + F2(x * gs * 2.3, y * gs * 1.8, z * gs * 2.3) * 0.3;
    return mix(1, 0.12 + 1.75 * ss(0.36, 0.62, v), C.gap);
  };
  const grow = (p0, d0, L, r0, lvl, hang, g, par, tone, depth) => {
    const st = (lvl === 0 ? 0.16 : 0.13) * m * (C.step || 1);
    const n = cl(Math.round(L / st), 3, 16),
      sl = L / n;
    const P = new Float32Array((n + 1) * 3);
    P[0] = p0[0];
    P[1] = p0[1];
    P[2] = p0[2];
    let x = p0[0],
      y = p0[1],
      z = p0[2],
      dx = d0[0],
      dy = d0[1],
      dz = d0[2];
    const dead = g.dead,
      dk = C.droop * R.r(0.6, 1.4),
      kk = C.kink * (dead ? 2.2 : 1);
    let zx = R.g(),
      zz = R.g();
    const zl = Math.hypot(zx, zz) || 1;
    zx /= zl;
    zz /= zl;
    let side = R() < 0.5 ? 1 : -1,
      cnt = 1;
    let bend = (lvl === 0 ? 1.5 : lvl === 1 ? 2.3 : 1.8) * dk * mix(0.3, 1.3, hang) * (dead ? 0.3 : 1);
    const loose = C.loose || 0;
    let hold = 0.3;
    if (loose) {
      bend *= mix(1, R.r(0.35, 1.4), loose);
      hold = mix(0.3, R.r(0.1, 0.8), loose);
    }
    const lift = (1 - hang) * (lvl === 0 ? 0.9 : 0.5);
    const wander = R.g() * 0.15;
    for (let i = 1; i <= n; i++) {
      const t = (i - 0.5) / n;
      const w = lvl === 0 ? hold + 2.0 * t * t + 0.4 * t : 0.7 + 1.6 * (1 - t) * (1 - t);
      const pull = ((bend * w * sl) / Math.max(L, 0.5 * m)) * (R() < 0.45 ? 1.8 : 0.35);
      dy -= pull * (1 + dy * 0.6);
      dy += (lift * (1 - t) * sl) / Math.max(L, 0.4 * m);
      const node = R() < 0.4,
        kink = (node ? 0.24 + 0.1 * loose : 0.03) * kk * (lvl === 0 ? 0.8 : 1);
      dx += R.g() * kink + -dz * wander * sl * S;
      dz += R.g() * kink + dx * wander * sl * S;
      dy += R.g() * kink * 0.5;
      let l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      dx /= l;
      dy /= l;
      dz /= l;
      if (node) side = -side;
      const zz_ = 0.05 * side * kk;
      const q = sl * R.r(0.75, 1.25);
      const nx_ = x + (dx + zx * zz_) * q,
        ny_ = y + dy * q,
        nz2 = z + (dz + zz * zz_) * q;
      if (ny_ < floor) break;
      if (i > 2) {
        const e = inside(nx_, ny_, nz2) / (C.tight || 1);
        if (e < 0.1 && R() < 0.4) break;
        if (e < 0.03) break;
      }
      x = nx_;
      y = ny_;
      z = nz2;
      P[i * 3] = x;
      P[i * 3 + 1] = y;
      P[i * 3 + 2] = z;
      cnt++;
    }
    if (cnt < 2) return null;
    const r1 = Math.max(r0 * (C.taper || (lvl === 0 ? 0.32 : 0.42)), wr * 0.35);
    const sh = {
      p: cnt < n + 1 ? P.slice(0, cnt * 3) : P,
      n: cnt,
      r0,
      r1: Math.min(r0, r1),
      lvl,
      par,
      g,
      tone: tone * R.r(0.82, 1.2),
      rank: R(),
      kind: 0,
      area: 0,
      w: 1,
      luck: R(),
    };
    let len = 0;
    for (let i = 1; i < cnt; i++)
      len += Math.hypot(P[i * 3] - P[i * 3 - 3], P[i * 3 + 1] - P[i * 3 - 2], P[i * 3 + 2] - P[i * 3 - 1]);
    sh.len = len;
    sh.area = len * (sh.r0 + sh.r1);
    shoots.push(sh);
    made += sh.area;
    if (lvl < depth) {
      const per = (lvl === 0 ? 6.5 : lvl === 1 ? 3.4 : 2.4) * (dead ? 0.5 : 1) * S * (C.kids || 1);
      const kids = Math.floor(len * per * R.r(0.6, 1.4) + R());
      let az = R() * 6.283;
      for (let k = 0; k < kids; k++) {
        if (R() < 0.15) continue;
        const t0 = lvl === 0 ? 0.12 : 0.18,
          t = t0 + (0.92 - t0) * ((k + R() * 0.9) / kids);
        const i = Math.min(cnt - 2, (t * (cnt - 1)) | 0),
          u = t * (cnt - 1) - i;
        const a = i * 3,
          q = [mix(P[a], P[a + 3], u), mix(P[a + 1], P[a + 4], u), mix(P[a + 2], P[a + 5], u)],
          d = nz(P[a + 3] - P[a], P[a + 4] - P[a + 1], P[a + 5] - P[a + 2]);
        az += 2.4 + R.g() * 0.4;
        let cd = off(d, cl((lvl === 0 ? 0.75 : 0.6) * C.spread + R.g() * 0.2, 0.3, 1.3), az);
        if (lvl === 0) cd = nz(cd[0], cd[1] * 0.7 + mix(0.25, C.fall ? -0.3 : -0.05, hang), cd[2]);
        else if (C.fall && hang > 0.5) cd = nz(cd[0], cd[1] - 0.3, cd[2]);
        let cl_ =
          lvl === 0
            ? mix(R.r(0.3, 0.75), R.r(0.45, 1.15), hang) * m * (1.15 - 0.45 * t) * C.len
            : len * R.r(0.3, 0.65) * (1.2 - 0.6 * t);
        cl_ = Math.min(cl_, Math.max(0.25 * m, (g.L || 1) * 1.1) * (C.reach || 1));
        if (cl_ < (C.minL || 0.15) * m) continue;
        const rr = mix(sh.r0, sh.r1, t);
        grow(
          q,
          cd,
          cl_,
          Math.max(wr * 0.8, Math.min(rr * 0.8, wr * (0.85 + cl_ * S * 0.7))),
          lvl + 1,
          sat(hang + 0.15),
          g,
          sh,
          tone,
          depth,
        );
      }
    }
    return sh;
  };
  let made = 0;
  let vs = 0;
  for (const g of guides) {
    g.v = g.dead ? 1 : vig(mix(g.a[0], g.b[0], 0.5), mix(g.a[1], g.b[1], 0.5), mix(g.a[2], g.b[2], 0.5));
    vs += g.area * g.v;
    g.L = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1], g.b[2] - g.a[2]);
  }
  const depth = C.depth ?? 2;
  let carry = 0;
  const mort = (g) => {
    let k = 0;
    for (let b = 0; b < 6; b++)
      for (let c = 0; c < 3; c++)
        k |= ((Math.floor(((g.a[c] - lo[c]) / (hi[c] - lo[c])) * 63.9) >> b) & 1) << (b * 3 + c);
    return k + (g.hang > 0.5 ? 0 : 1 << 20);
  };
  for (const g of guides) g.mk = mort(g);
  for (const g of guides.slice().sort((a, b) => a.mk - b.mk)) {
    const goal = ((g.area * g.v) / vs) * want * C.over;
    if (goal < 1e-5) continue;
    const ax = nz(g.b[0] - g.a[0], g.b[1] - g.a[1], g.b[2] - g.a[2]);
    const tone = R.r(0.88, 1.12);
    made = 0;
    const one = 0.9 * m * wr * 2 * (C.one || 5);
    carry += goal;
    if (carry < one * 0.5 && !g.dead) continue;
    const tgt = g.dead ? goal : carry;
    for (let k = 0; k < 6 && made < tgt; k++) {
      let p = g.a,
        d;
      if (g.at) {
        const q = g.at(k === 0 ? 0 : R.r(-1, 1));
        p = q.p;
        d = q.d;
      } else d = ax;
      const hang = g.hang;
      let d0;
      if (hang > 0.5) {
        const az = R() * 6.283,
          o_ = (C.loose ? R.r(0.15, 0.8) : R.r(0.35, 0.9)) * C.spread;
        d0 = nz(
          d[0] * 0.8 + Math.cos(az) * o_ + ax[0] * 0.6,
          mix(d[1], 0.1, 0.6) + R.r(-0.35, 0.35) - (C.down || 0) * R.r(0.3, 1.5),
          d[2] * 0.8 + Math.sin(az) * o_ + ax[2] * 0.6,
        );
        if (C.fall) {
          const hl = Math.hypot(d0[0], d0[2]) || 1,
            k = Math.min(hl, C.fall * R.r(0.5, 1.4)) / hl;
          d0 = nz(d0[0] * k, Math.min(d0[1], 0) - 0.35, d0[2] * k);
        }
      } else
        d0 = off(
          nz(ax[0] + d[0] * 0.5, ax[1] + d[1] * 0.5 + 0.1, ax[2] + d[2] * 0.5),
          R.r(0.1, 0.6) * C.spread,
          R() * 6.283,
        );
      const L = g.L * R.r(0.7, 1.25) * C.len * (g.dead ? 0.8 : 1);
      const before = made;
      grow(
        p,
        d0,
        L,
        wr * (C.thick ? R.r(C.thick * 0.85, C.thick * 1.15) : R.r(1.35, 1.7)),
        0,
        hang,
        g,
        null,
        tone,
        g.dead ? 1 : depth,
      );
      if (made - before < 1e-6 && k > 3) break;
    }
    if (!g.dead) carry = cl(tgt - made, -one, one * 2);
  }
  const foot = C.foot || (() => 0.01 * m);
  const nShoot = shoots.length;
  for (let s = 0; s < nShoot && C.bits !== 0; s++) {
    const sh = shoots[s];
    if (sh.g.dead || sh.lvl === 0) continue;
    const P = sh.p,
      e = (sh.n - 1) * 3,
      fp = foot(P[e], P[e + 1], P[e + 2]) * S;
    const d = nz(P[e] - P[e - 3], P[e + 1] - P[e - 2], P[e + 2] - P[e - 1]);
    const bit = (p, cd, L, r0, r1, kind, tone) => {
      const q = {
        p: new Float32Array([p[0], p[1], p[2], p[0] + cd[0] * L, p[1] + cd[1] * L, p[2] + cd[2] * L]),
        n: 2,
        r0,
        r1,
        lvl: 4,
        par: sh,
        g: sh.g,
        tone,
        rank: sh.rank,
        kind,
        area: L * (r0 + r1),
        w: 1,
        len: L,
        luck: sh.luck,
      };
      shoots.push(q);
    };
    if (fp < (C.catkinPx || 0.012) && R() < C.catkin) {
      const nc = R() < 0.6 ? 2 : 3,
        az = R() * 6.283;
      for (let c = 0; c < nc; c++)
        bit(
          [P[e], P[e + 1], P[e + 2]],
          nz(...off(d, 0.45, az + c * 2.6).map((v, i) => v + (i === 1 ? -0.5 : 0))),
          R.r(0.025, 0.04) * m,
          0.0032 * m,
          0.0026 * m,
          1,
          sh.tone,
        );
    }
    if (C.buds && fp < (C.budPx || 0.0045)) {
      let az = R() * 6.283;
      for (let i = 0; i < sh.n - 1; i++) {
        const a = i * 3,
          sd = nz(P[a + 3] - P[a], P[a + 4] - P[a + 1], P[a + 5] - P[a + 2]);
        for (let b = 0; b < 2; b++) {
          const u = 0.3 + b * 0.5;
          az += 2.6;
          bit(
            [mix(P[a], P[a + 3], u), mix(P[a + 1], P[a + 4], u), mix(P[a + 2], P[a + 5], u)],
            off(sd, 0.45, az),
            0.008 * m,
            0.0022 * m,
            0.0008 * m,
            2,
            sh.tone,
          );
        }
      }
    } else if (fp < 0.014 && R() < 0.3) {
      const i = 1 + ((R() * (sh.n - 2)) | 0),
        a = Math.min(i, sh.n - 2) * 3,
        sd = nz(P[a + 3] - P[a], P[a + 4] - P[a + 1], P[a + 5] - P[a + 2]);
      bit(
        [P[a], P[a + 1], P[a + 2]],
        off(sd, R.r(0.7, 1.1), R() * 6.283),
        R.r(0.04, 0.09) * m,
        sh.r1 * 1.1,
        sh.r1 * 0.8,
        3,
        sh.tone,
      );
    }
  }
  let source = 0;
  for (const s of shoots) source += s.n - 1;
  if (C.cut) for (const s of shoots) s.gone = (s.par && s.par.gone) || C.cut(s.p, s.n);
  const tolK = C.tol ?? 0.8;
  for (const s of shoots) {
    if (s.gone) continue;
    const P = s.p,
      n = s.n;
    if (n <= 2) {
      s.idx = [0, n - 1];
      continue;
    }
    const tol = Math.max(0.002 * m, foot(P[0], P[1], P[2]) * tolK * (s.lvl > 0 && C.tolK ? C.tolK : 1)),
      t2 = tol * tol,
      idx = [0];
    let a = 0;
    while (a < n - 1) {
      let b = a + 1;
      while (b < n - 1) {
        const c = b + 1,
          ax = P[a * 3],
          ay = P[a * 3 + 1],
          az = P[a * 3 + 2],
          dx = P[c * 3] - ax,
          dy = P[c * 3 + 1] - ay,
          dz = P[c * 3 + 2] - az,
          l2 = dx * dx + dy * dy + dz * dz || 1e-9;
        let ok = true;
        for (let i = a + 1; i < c; i++) {
          const ex = P[i * 3] - ax,
            ey = P[i * 3 + 1] - ay,
            ez = P[i * 3 + 2] - az,
            u = (ex * dx + ey * dy + ez * dz) / l2,
            qx = ex - dx * u,
            qy = ey - dy * u,
            qz = ez - dz * u;
          if (qx * qx + qy * qy + qz * qz > t2) {
            ok = false;
            break;
          }
        }
        if (!ok) break;
        b = c;
      }
      idx.push(b);
      a = b;
    }
    s.idx = idx;
    const cap = C.maxSeg ? (s.lvl === 0 ? C.maxSeg + (C.carSeg ?? 1) : C.maxSeg) : 0;
    if (cap && idx.length - 1 > cap) {
      const keepI = [0, n - 1];
      while (keepI.length - 1 < cap) {
        let best = -1,
          bd = 0;
        for (let k = 1; k < keepI.length; k++) {
          const a = keepI[k - 1] * 3,
            c = keepI[k] * 3,
            dx = P[c] - P[a],
            dy = P[c + 1] - P[a + 1],
            dz = P[c + 2] - P[a + 2],
            l2 = dx * dx + dy * dy + dz * dz || 1e-9;
          for (let i = keepI[k - 1] + 1; i < keepI[k]; i++) {
            const ex = P[i * 3] - P[a],
              ey = P[i * 3 + 1] - P[a + 1],
              ez = P[i * 3 + 2] - P[a + 2],
              u = (ex * dx + ey * dy + ez * dz) / l2,
              qx = ex - dx * u,
              qy = ey - dy * u,
              qz = ez - dz * u,
              d2 = qx * qx + qy * qy + qz * qz;
            if (d2 > bd) {
              bd = d2;
              best = i;
            }
          }
        }
        if (best < 0 || bd < t2) break;
        keepI.push(best);
        keepI.sort((p, q) => p - q);
      }
      s.idx = keepI;
    }
  }
  const live = shoots.filter((s) => !s.gone);
  let all = 0,
    allA = 0;
  for (const s of live) {
    all += s.idx.length - 1;
    if (s.kind === 0 || s.kind === 3) allA += s.area;
  }
  for (const s of live) {
    if (s.kind) s.key = s.par.key + (s.kind === 2 ? 0.5 : 0.25);
    else {
      s.key = C.ladder ? s.rank * 0.8 + s.lvl * 0.22 + (s.g.bias || 0) : s.rank * 0.8 + s.lvl * 0.14;
      if (s.par) s.key = Math.max(s.key, s.par.key + 0.01);
    }
  }
  const budget = C.budget || 20000;
  const order = live.slice().sort((a, b) => a.key - b.key);
  let segs = 0,
    keptA = 0;
  const kept = [];
  for (const s of order) {
    const k = s.idx.length - 1;
    if (segs + k > budget) break;
    if (keptA > want && s.lvl > 0) break;
    segs += k;
    if (s.kind === 0 || s.kind === 3) keptA += s.area;
    s.on = 1;
    kept.push(s);
  }
  const widen = cl(want / Math.max(keptA, 1e-6), 0.7, C.maxWiden || 2.6);
  if (C.ladder) {
    let acc = 0;
    for (const s of kept) {
      s.w = s.kind === 1 || s.kind === 2 ? 1 : widen;
      const a = s.kind === 1 || s.kind === 2 ? 0 : s.area;
      s.q = s.kind ? s.par.q : (acc + a * 0.5) / keptA;
      acc += a;
    }
    return {
      shoots: kept,
      source,
      lo,
      hi,
      stats: {
        source,
        full: all,
        segs,
        shoots: kept.length,
        widen: +widen.toFixed(2),
        area: +(keptA * widen).toFixed(2),
        old: +total.toFixed(2),
      },
    };
  }
  let acc = 0;
  const W = kept.map((s) => (s.kind === 0 || s.kind === 3 ? s.area : 0));
  let fixed = 0;
  kept.forEach((s, i) => {
    if (s.lvl === 0) fixed += W[i];
  });
  const rest = Math.max(1e-6, keptA - fixed);
  kept.forEach((s, i) => {
    s.w = s.kind === 1 || s.kind === 2 ? 1 : s.lvl === 0 ? Math.min(widen, 1.5) : widen;
    if (s.kind) s.q = s.par.q;
    else if (s.lvl === 0) s.q = 0;
    else {
      s.q = (acc + W[i] * 0.5) / rest;
      acc += W[i];
    }
  });
  return {
    shoots: kept,
    source,
    lo,
    hi,
    stats: {
      source,
      full: all,
      segs,
      shoots: kept.length,
      widen: +widen.toFixed(2),
      area: +(keptA * widen).toFixed(2),
      old: +total.toFixed(2),
      fixed: +(fixed / Math.max(keptA, 1e-6)).toFixed(2),
    },
  };
}

export function crownShade(G, sun, limbs, o = {}) {
  const V = grid(G.lo, G.hi, o.cs || 0.3, 48),
    inv = 1 / V.cs ** 3,
    k = o.k ?? 1.2;
  for (const s of G.shoots) {
    if (s.kind) continue;
    const P = s.p,
      a = (s.area * s.w * k) / (s.n - 1);
    for (let i = 1; i < s.n; i++)
      V.add(
        (P[i * 3] + P[i * 3 - 3]) / 2,
        (P[i * 3 + 1] + P[i * 3 - 2]) / 2,
        (P[i * 3 + 2] + P[i * 3 - 1]) / 2,
        a * inv,
      );
  }
  if (limbs) for (let i = 0; i < limbs.length; i += 4) V.add(limbs[i], limbs[i + 1], limbs[i + 2], limbs[i + 3] * inv);
  const { nx, ny, nz: nzz, D, cs, lo } = V,
    N = D.length,
    A = new Float32Array(N),
    B = new Float32Array(N);
  const L = nz(sun[0], sun[1], sun[2]),
    sky = [
      [0, 1, 0],
      [0.7, 0.7, 0],
      [-0.7, 0.7, 0],
      [0, 0.7, 0.7],
      [0, 0.7, -0.7],
    ];
  const march = (i, j, q, d, max) => {
    let t = 0;
    for (let s = 1; s < max; s++) {
      const a = Math.round(i + d[0] * s),
        b = Math.round(j + d[1] * s),
        c = Math.round(q + d[2] * s);
      if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nzz) break;
      t += D[(b * nzz + c) * nx + a];
    }
    return t * cs;
  };
  const need = new Uint8Array(N);
  for (const s of G.shoots)
    for (let i = 0; i < s.n; i += 2) {
      const c = V.id(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]);
      if (c >= 0) need[c] = 1;
    }
  for (const s of G.shoots) {
    const e = (s.n - 1) * 3,
      c = V.id(s.p[e], s.p[e + 1], s.p[e + 2]);
    if (c >= 0) need[c] = 1;
  }
  for (let j = 0; j < ny; j++)
    for (let q = 0; q < nzz; q++)
      for (let i = 0; i < nx; i++) {
        const c = (j * nzz + q) * nx + i;
        if (!need[c]) {
          A[c] = B[c] = 1;
          continue;
        }
        let a = 0;
        for (const d of sky) a += Math.exp(-march(i, j, q, d, 30) * 0.8);
        A[c] = a / 5;
        B[c] = Math.exp(-(march(i, j, q, L, 60) + D[c] * cs * 0.5));
      }
  const out = [1, 1];
  return (x, y, z) => {
    const c = V.id(x, y, z);
    if (c < 0) {
      out[0] = out[1] = 1;
    } else {
      out[0] = A[c];
      out[1] = B[c];
    }
    return out;
  };
}
