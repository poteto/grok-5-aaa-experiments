export const SEG = 24;
export const KG = 16;
export const NK = 12;
export const OVER = 1.6;

const G = 9.81;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => {
  const l = len(a);
  return l > 1e-9 ? mul(a, 1 / l) : [0, 1, 0];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

export function rng(s) {
  let a = s >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.g = () => (f() + f() + f() + f() - 2) * 1.73;
  f.r = (x, y) => x + (y - x) * f();
  f.g3 = (s) => [f.g() * s, f.g() * s, f.g() * s];
  f.dir = () => nrm([f.g(), f.g(), f.g()]);
  return f;
}

export function fly(p, v, k, t, w) {
  const f = (1 - Math.exp(-k * t)) / k;
  return [
    p[0] + w[0] * t + (v[0] - w[0]) * f,
    p[1] - (G / k) * t + (v[1] + G / k) * f,
    p[2] + w[1] * t + (v[2] - w[1]) * f,
  ];
}
export function flyV(v, k, t, w) {
  const e = Math.exp(-k * t);
  return [w[0] + (v[0] - w[0]) * e, -G / k + (v[1] + G / k) * e, w[1] + (v[2] - w[1]) * e];
}

export const MAT = {
  shake: {
    r: [0.0015, 0.003],
    comp: [0.1, 0.4],
    hold: 0.5,
    grain: 0.00048,
    gk: [2.4, 3.8],
    life: [0.26, 0.42],
    fine: 0.5,
    per: 18,
    dustLife: [0.24, 0.36],
    dustR: 0.017,
    dustGrow: 0.07,
    dustX: 0.1,
    dustSum: 0.013,
    drag: 5.5,
    core: 1,
    glint: 1,
    ev: 0,
    arc: 1,
  },
  step: {
    r: [0.003, 0.0075],
    comp: [0.25, 0.8],
    hold: 0.9,
    grain: 0.0017,
    gk: [1.8, 3.2],
    life: [0.3, 0.5],
    fine: 0.45,
    per: 18,
    dustLife: [0.35, 0.6],
    dustR: 0.03,
    dustGrow: 0.2,
    dustX: 0.2,
    core: 0.004,
    glint: 0.6,
    ev: 1,
  },
  launch: {
    r: [0.004, 0.012],
    comp: [0.35, 1.0],
    hold: 1.5,
    grain: 0.0016,
    gk: [1.6, 2.8],
    life: [0.45, 0.65],
    fine: 0.5,
    per: 26,
    dustLife: [0.38, 0.5],
    dustR: 0.04,
    dustGrow: 0.13,
    dustX: 0.09,
    core: 0.005,
    glint: 0.7,
    ev: 2,
  },
};

export function createSim(env, O = {}) {
  const R = rng(O.seed || 77),
    W = env.wind,
    ground = env.ground;
  const segs = [],
    fines = [],
    rings = [],
    stats = { aggregates: 0, fractures: 0, eroded: 0, shattered: 0, grains: 0 };
  function land(p, v, k, t0, max) {
    let g = ground(p[0], p[2], t0);
    for (let t = 0.02; t <= max; t += 0.025) {
      const q = fly(p, v, k, t, W);
      if (q[1] < g + 0.12) {
        g = ground(q[0], q[2], t0 + t);
        if (q[1] < g - 0.004) return [t, g];
      }
    }
    const q = fly(p, v, k, max, W);
    return [max, ground(q[0], q[2], t0 + max)];
  }
  function grains(M, p, v, t0, k0, ta, tb, n, spread, r0, rank, life) {
    while (n > 0.5) {
      const c = Math.min(KG, Math.round(n));
      n -= KG;
      const k1 = R.r(M.gk[0], M.gk[1]);
      const L = tb + (life || R.r(M.life[0], M.life[1]));
      const pm = fly(p, v, k0, (ta + tb) / 2, W),
        vm = flyV(v, k0, (ta + tb) / 2, W);
      const [tl, g] = land(pm, vm, k1, t0, L);
      if (M.arc) {
        segs.push([
          p[0],
          p[1],
          p[2],
          t0,
          v[0],
          v[1],
          v[2],
          L + 0.06,
          k0,
          k1,
          spread,
          r0,
          M.grain * R.r(0.9, 1.1),
          c,
          g,
          R() * 1000,
          ta,
          tb,
          rank,
          M.ev,
          0,
          0,
          M.glint,
          M.sweep || 0,
        ]);
        stats.grains += c;
        continue;
      }
      segs.push([
        p[0],
        p[1],
        p[2],
        t0,
        v[0],
        v[1],
        v[2],
        Math.min(L, (ta + tb) / 2 + tl + 0.08),
        k0,
        k1,
        spread,
        r0,
        M.grain * R.r(0.85, 1.2),
        c,
        g,
        R() * 1000,
        ta,
        tb,
        rank,
        M.ev,
        0,
        0,
        M.glint,
        0,
      ]);
      stats.grains += c;
    }
  }
  function fine(M, p, v, t, m, throwId) {
    if (m > 1e-4) fines.push({ M, p, v, t, m, id: throwId });
  }
  function aggregate(M, p, v, t0, r, comp, rank, id, gen = 0, dmg0 = 0, dry = 0) {
    stats.aggregates++;
    const k0 = cl(0.006 / r, 0.6, 2.4);
    const strength = M.hold * (0.6 + 3.2 * comp * comp) * R.r(0.6, 1.5);
    const mass = Math.pow(r / M.r[0], 1.6);
    const dt = 1 / 120,
      maxT = M.life[1];
    let dmg = dmg0,
      t = 0,
      worn = 0,
      end = 'land',
      q,
      vel;
    const [tl, gy] = land(p, v, k0, t0, maxT);
    for (t = dt; t < tl; t += dt) {
      vel = flyV(v, k0, t, W);
      const rel = Math.hypot(vel[0] - W[0], vel[1], vel[2] - W[1]);
      const load = (0.6 * rel * rel) / strength;
      worn += Math.max(0, load - 0.25) * dt * 1.6;
      dmg += (Math.max(0, load - 0.6) * 9 + 1.2) * dt;
      if (dmg >= 1 || worn > 0.6) {
        end = 'crack';
        break;
      }
    }
    t = Math.min(t, tl);
    worn = Math.min(worn, 0.6);
    q = fly(p, v, k0, t, W);
    vel = flyV(v, k0, t, W);
    const sp = len(vel),
      r1 = r * Math.cbrt(1 - worn);
    const N = M.per * Math.min(mass, 4) * 0.6;
    if (r > M.core)
      segs.push([
        p[0],
        p[1],
        p[2],
        t0,
        v[0],
        v[1],
        v[2],
        t,
        k0,
        k0,
        0,
        r,
        r,
        6,
        gy,
        R() * 1000,
        0,
        t,
        rank,
        M.ev,
        1,
        r1,
        M.glint,
        R.r(8, 25) * (R() < 0.5 ? -1 : 1),
      ]);
    const ne = N * worn + (r > M.core ? 0 : N * 0.3);
    if (ne >= 1) {
      grains(M, p, v, t0, k0, 0, t, ne, 0.08 + 0.08 * sp, r * 2, rank);
      stats.eroded++;
    }
    const fm = dry ? 0 : M.fine * (1.2 - 0.7 * comp);
    if (worn > 0.05)
      for (const u of [0.25, 0.7])
        fine(M, fly(p, v, k0, t * u, W), flyV(v, k0, t * u, W), t0 + t * u, mass * worn * fm * 0.5, id);
    const left = 1 - worn,
      tc = t0 + t;
    if (end === 'land') {
      if (!dry && tl < maxT && sp > 1.2 && r > 0.004) {
        stats.shattered++;
        fine(M, [q[0], gy + 0.02, q[2]], [vel[0] * 0.3, 0.3, vel[2] * 0.3], tc, mass * left * 0.25, id);
      }
      return;
    }
    stats.fractures++;
    fine(M, q, vel, tc, mass * left * fm, id);
    const kids = !M.arc && gen < 2 && r1 > M.r[0] * 1.5 ? (R() < 0.5 ? 2 : 3) : 0;
    const loose = kids ? R.r(0.3, 0.55) : 1;
    if (M.arc) grains(M, q, vel, tc, k0, 0, 0.02, N * left, 0.15 + 0.14 * sp, 0.012, rank);
    else grains(M, q, vel, tc, k0, 0, 0.05, N * left * loose, 0.2 + 0.2 * sp, r1 * 3, rank);
    for (let i = 0; i < kids; i++) {
      const rc = r1 * Math.cbrt((1 - loose) / kids) * R.r(0.85, 1.15),
        d = R.dir();
      aggregate(
        M,
        mad(q, d, r1 * 0.6),
        mad(vel, d, 0.1 + 0.12 * sp),
        tc,
        rc,
        comp,
        rank,
        id,
        gen + 1,
        R.r(0.2, 0.6),
        dry,
      );
    }
  }
  function puff(M, p, v, t, m, id, n = 3) {
    for (let i = 0; i < n; i++)
      fine(M, add(p, R.g3(0.01)), add(mul(v, 1.05 - (0.6 * i) / n), R.g3(0.08)), t + i * 0.012, m / n, id);
  }
  function ring(p, v, t, rad, str) {
    rings.push({ p, d: nrm(v), s: len(v), t, rad, str });
  }
  return { R, segs, fines, rings, stats, aggregate, grains, fine, puff, ring, W, ground };
}

function airAt(S, p, t, o) {
  o[0] = S.W[0];
  o[1] = 0;
  o[2] = S.W[1];
  const a = 0.16;
  o[0] += a * Math.sin(p[1] * 9 + t * 2.1 + p[2] * 5);
  o[1] += a * 0.7 * Math.sin(p[2] * 8 + t * 1.7 + p[0] * 6);
  o[2] += a * Math.sin(p[0] * 9 - t * 1.9 + p[1] * 5);
  for (const g of S.rings) {
    const age = t - g.t;
    if (age < 0 || age > 1.2) continue;
    const k = 5,
      trav = (g.s * (1 - Math.exp(-k * age))) / k,
      sp = g.s * Math.exp(-k * age) + 0.25 * g.s * Math.exp(-age * 2.5);
    const cx = g.p[0] + g.d[0] * trav + S.W[0] * age,
      cy = g.p[1] + g.d[1] * trav,
      cz = g.p[2] + g.d[2] * trav + S.W[1] * age;
    const rx = p[0] - cx,
      ry = p[1] - cy,
      rz = p[2] - cz,
      rad = g.rad + 0.25 * trav;
    const d2 = rx * rx + ry * ry + rz * rz;
    if (d2 > rad * rad * 9) continue;
    const ax = rx * g.d[0] + ry * g.d[1] + rz * g.d[2];
    let ux = rx - g.d[0] * ax,
      uy = ry - g.d[1] * ax,
      uz = rz - g.d[2] * ax;
    const ul = Math.hypot(ux, uy, uz) + 1e-6;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    const ex = ul - rad,
      core = rad * 0.6,
      w = ((g.str * sp * rad * 0.5) / (ex * ex + ax * ax + core * core)) * (1 - ss(rad * 1.5, rad * 3, Math.sqrt(d2)));
    const va = -ex * w,
      vr = ax * w;
    o[0] += g.d[0] * va + ux * vr;
    o[1] += g.d[1] * va + uy * vr;
    o[2] += g.d[2] * va + uz * vr;
  }
  return o;
}

export function solveDust(S, O = {}) {
  const R = S.R,
    bins = new Map();
  for (const f of S.fines) {
    const c = f.M.dustR * 1.3,
      key =
        f.id +
        ':' +
        Math.floor(f.t / 0.05) +
        ':' +
        Math.floor(len(f.v) / 0.5) +
        ':' +
        Math.floor(f.p[0] / c) +
        ':' +
        Math.floor(f.p[1] / c) +
        ':' +
        Math.floor(f.p[2] / c);
    let b = bins.get(key);
    if (!b) bins.set(key, (b = { M: f.M, p: [0, 0, 0], v: [0, 0, 0], t: 0, m: 0, id: f.id }));
    for (let i = 0; i < 3; i++) {
      b.p[i] += f.p[i] * f.m;
      b.v[i] += f.v[i] * f.m;
    }
    b.t += f.t * f.m;
    b.m += f.m;
  }
  let list = [...bins.values()].map((b) => ({ ...b, p: mul(b.p, 1 / b.m), v: mul(b.v, 1 / b.m), t: b.t / b.m }));
  const cap = { 0: O.capShake || 220, 1: O.capStep || 220, 2: O.capLaunch || 90 };
  const out = [];
  for (const ev of [0, 1, 2]) {
    const L = list.filter((b) => b.M.ev === ev).sort((a, b) => b.m - a.m);
    const tot = L.reduce((s, b) => s + b.m, 0),
      keep = L.slice(0, cap[ev]),
      kept = keep.reduce((s, b) => s + b.m, 0) || 1;
    const mean = kept / Math.max(1, keep.length);
    for (const b of keep) out.push({ ...b, m: (b.m * Math.min(2, tot / kept)) / mean });
  }
  out.sort((a, b) => a.t - b.t);
  const air = [0, 0, 0];
  const res = out.map((b) => {
    const M = b.M,
      life = Math.max(0.12, Math.min(R.r(M.dustLife[0], M.dustLife[1]), (M.until ?? 1e9) - b.t)),
      keys = new Float32Array(NK * 4);
    let p = [...b.p],
      v = mul(b.v, 0.85),
      r = M.dustR * (0.7 + 0.4 * Math.sqrt(Math.min(b.m, 3))) * R.r(0.8, 1.25);
    const g = S.ground(p[0], p[2], b.t);
    if (p[1] < g + r * 0.5) p[1] = g + r * 0.5;
    const sub_ = 3,
      dt = life / (NK - 1) / sub_;
    for (let i = 0; i < NK; i++) {
      keys.set([p[0], p[1], p[2], r], i * 4);
      for (let s = 0; s < sub_; s++) {
        const t = b.t + (i * sub_ + s) * dt;
        airAt(S, p, t, air);
        const e = 1 - Math.exp(-(M.drag || 6.5) * dt);
        const rel = Math.hypot(v[0] - air[0], v[1] - air[1], v[2] - air[2]);
        for (let c = 0; c < 3; c++) v[c] += (air[c] - (c === 1 ? 0.12 : 0) - v[c]) * e;
        p = mad(p, v, dt);
        r += (M.dustGrow * rel + (M.arc ? 0.02 : 0.035)) * dt;
        if (p[1] < g + r * 0.4) {
          p[1] = g + r * 0.4;
          if (v[1] < 0) v[1] *= -0.2;
        }
      }
    }
    return {
      t0: b.t,
      life,
      keys,
      x: M.dustX * keys[11] * keys[11] * Math.min(2.2, 0.4 + 0.6 * b.m) * R.r(0.6, 1.4),
      ev: M.ev,
      id: b.id,
      seed: R(),
      g,
      M: M.arc ? M : null,
      ax: M.arc ? nrm(b.v) : null,
    };
  });
  for (const ev of [0]) {
    const L = res.filter((d) => d.ev === ev && d.M?.dustSum);
    const sum = L.reduce((a, d) => a + d.x * d.life, 0);
    if (sum > 0) for (const d of L) d.x *= d.M.dustSum / sum;
  }
  return res;
}

export function simulate(env, O = {}) {
  const S = createSim(env, O),
    R = S.R,
    info = {};
  const M = {};
  for (const k in MAT) M[k] = { ...MAT[k], ...(O[k] || {}) };
  const amt = O.amount ?? 1;
  let id = 0;
  const size = (m) => m.r[0] * Math.pow(m.r[1] / m.r[0], R() ** 1.7);
  const aim = (az, el, s) => [Math.cos(az) * Math.cos(el) * s, Math.sin(el) * s, Math.sin(az) * Math.cos(el) * s];
  const rank = () => R() * OVER;
  let steps = 0;
  if (env.stalk)
    for (const c of env.contacts) {
      const [a, b] = env.stalk;
      if (c.t0 < a - 0.3 || c.t0 > b) continue;
      const m = M.step,
        d = c.dir || [1, 0],
        az = Math.atan2(d[1], d[0]);
      const vin = env.toe ? mul(sub(env.toe(c.leg, c.t0), env.toe(c.leg, c.t0 - 0.06)), 1 / 0.06) : [d[0], -0.8, d[1]];
      const e = cl(len(vin) / 2.0, 0.25, 1.2) * (c.k || 1),
        g = env.ground(c.x, c.z, c.t0 - 0.05);
      steps++;
      id++;
      const n = Math.round((5 + 9 * e) * amt * OVER);
      for (let i = 0; i < n; i++) {
        const side = R() < 0.5 ? -1 : 1,
          off = side * R.r(0.15, 1.5),
          A = az + off;
        const x = c.x + Math.cos(A) * 0.035,
          z = c.z + Math.sin(A) * 0.035;
        const s = (1.1 + 0.8 * e) * R.r(0.6, 1.15);
        S.aggregate(
          m,
          [x, g + 0.012, z],
          aim(A + R.g() * 0.2, R.r(0.55, 1.15), s),
          c.t0 + R() * 0.04,
          size(m),
          R.r(...m.comp) * (0.6 + 0.4 * e),
          rank(),
          id,
          0,
          R.r(0.3, 0.8),
        );
      }
      S.puff(m, [c.x + d[0] * 0.03, g + 0.02, c.z + d[1] * 0.03], aim(az, 0.75, 0.7 + 0.6 * e), c.t0, 6 * e + 2, id);
      S.ring([c.x, g + 0.03, c.z], aim(az, 0.7, 0.8 + 0.6 * e), c.t0, 0.04, 0.8);
      if (c.t1 < b + 0.1 && env.toe) {
        const tl = c.t1 + 0.04,
          p1 = env.toe(c.leg, tl + 0.03),
          vo = mul(sub(env.toe(c.leg, tl + 0.06), env.toe(c.leg, tl)), 1 / 0.06);
        const so = len(vo),
          e2 = cl(so / 3, 0.2, 1.2);
        id++;
        const n2 = Math.round((2 + 6 * e2) * amt * OVER);
        for (let i = 0; i < n2; i++) {
          const tt = tl + R() * 0.07,
            q = env.toe(c.leg, tt),
            gq = env.ground(q[0], q[2], tt);
          const back = R() < 0.45 * e2;
          const v = back
            ? aim(az + Math.PI + R.g() * 0.35, R.r(0.6, 1.1), (0.6 + 0.9 * e2) * R.r(0.7, 1.15))
            : [vo[0] * R.r(0.3, 0.6) + R.g() * 0.2, 0.5 + 0.6 * e2 + R() * 0.4, vo[2] * R.r(0.3, 0.6) + R.g() * 0.2];
          const src = back
            ? [c.x - d[0] * 0.03, g + 0.012, c.z - d[1] * 0.03]
            : [q[0], Math.max(q[1], gq + 0.015), q[2]];
          S.aggregate(
            m,
            src,
            v,
            back ? c.t1 + R() * 0.03 : tt,
            size(m),
            R.r(...m.comp) * 0.8,
            rank(),
            id,
            0,
            R.r(0.4, 0.9),
            back ? 0 : 1,
          );
        }
        S.puff(m, [c.x, g + 0.02, c.z], [vo[0] * 0.25, 0.5 + 0.4 * e2, vo[2] * 0.25], c.t1 + 0.02, 4 * e2 + 1, id, 2);
        S.ring([p1[0], g + 0.04, p1[2]], [vo[0] * 0.4, 0.6, vo[2] * 0.4], tl, 0.04, 0.7);
      }
    }
  info.steps = steps;
  const L = env.leap;
  if (L && isFinite(L.launch)) {
    const m = { ...M.launch, until: L.impact + 0.05 },
      d = nrm([L.dir[0], 0, L.dir[2]]),
      az = Math.atan2(-d[2], -d[0]);
    let feet = env.contacts.filter((c) => c.t1 > L.push - 0.05 && c.t1 < L.launch + 0.1 && c.t0 < L.launch);
    const hind = feet.filter((c) => /^H/i.test(c.leg));
    if (hind.length) feet = hind;
    if (!feet.length) feet = [{ x: L.coil[0], z: L.coil[2], t1: L.launch - 0.04, leg: 'H' }];
    const vb = env.state(L.launch).velocity || [d[0] * 2, 3, d[2] * 2],
      pw = cl(len(vb) / 3.9, 0.6, 1.3);
    info.launchFeet = feet.length;
    const cx = feet.reduce((s, c) => s + c.x, 0) / feet.length,
      cz = feet.reduce((s, c) => s + c.z, 0) / feet.length;
    for (const c of feet) {
      const g = env.ground(c.x, c.z, c.t1 - 0.1);
      const lat = (c.x - cx) * -d[2] + (c.z - cz) * d[0],
        out = lat >= 0 ? -1 : 1;
      for (let j = 0; j < 4; j++) {
        id++;
        const A = az + out * (0.1 + 0.22 * j) + R.g() * 0.1,
          el = [0.85, 0.62, 0.45, 1.0][j] + R.g() * 0.08,
          s0 = [3.0, 3.4, 3.1, 2.5][j] * pw * R.r(0.9, 1.1);
        const t0 = c.t1 - 0.07 + j * 0.018 + R() * 0.01;
        const src = [c.x + Math.cos(A) * 0.03, g + 0.015, c.z + Math.sin(A) * 0.03];
        const n = Math.round(9 * amt * OVER);
        for (let i = 0; i < n; i++) {
          const u = R(),
            r = size(m);
          S.aggregate(
            m,
            add(src, [R.g() * 0.012, R() * 0.01, R.g() * 0.012]),
            aim(A + R.g() * 0.09, el + R.g() * 0.07, s0 * (1.1 - 0.5 * u)),
            t0 + u * 0.06,
            r,
            R.r(...m.comp),
            rank(),
            id,
            0,
            R.r(0, 0.7),
          );
        }
        S.puff(m, src, aim(A, el, s0), t0 + 0.01, 30, id, 6);
        S.ring(src, aim(A, el, s0 * 0.8), t0 + 0.02, 0.06, 0.9);
      }
      if (env.toe && c.leg.length > 1)
        for (let i = 0; i < 5; i++) {
          const tt = c.t1 + 0.03 + R() * 0.12,
            q = env.toe(c.leg, tt),
            v = mul(sub(env.toe(c.leg, tt + 0.02), q), 50);
          S.aggregate(m, q, add(mul(v, R.r(0.3, 0.6)), R.g3(0.2)), tt, size(m) * 0.7, 0.4, rank(), id, 0, 0.6, 1);
        }
    }
  }
  if (env.shake && env.coat?.length) {
    const [s0, s1] = env.shake,
      m = { ...M.shake, until: s0 + 0.95 * (s1 - s0) },
      hz = 120,
      t0 = s0 - 0.1,
      n = Math.ceil((s1 - t0 + 0.05) * hz);
    const C = env.coat,
      X = C.map(() => new Float32Array(n * 3)),
      Nn = C.map(() => new Float32Array(n * 3));
    for (let i = 0; i < n; i++) {
      const f = env.pose(t0 + i / hz);
      for (let j = 0; j < C.length; j++) f(j, X[j], Nn[j], i * 3);
    }
    const at = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
    const vel = (j, i) => {
      const a = Math.max(0, i - 2),
        b = Math.min(n - 1, i + 2);
      return mul(sub(at(X[j], b), at(X[j], a)), hz / (b - a));
    };
    const mean = [];
    for (let i = 0; i < n; i++) {
      const s = [0, 0, 0];
      for (let j = 0; j < C.length; j++) {
        const v = vel(j, i);
        s[0] += v[0];
        s[1] += v[1];
        s[2] += v[2];
      }
      mean.push(mul(s, 1 / C.length));
    }
    const sp = mean.map(len),
      top = Math.max(...sp, 0.1),
      strokes = [];
    for (let i = 4; i < n - 4; i++) {
      if (sp[i] < top * 0.3) continue;
      let pk = true;
      for (let k = -6; k <= 6; k++)
        if (k && sp[i + k] > sp[i]) {
          pk = false;
          break;
        }
      if (pk && (!strokes.length || i - strokes[strokes.length - 1].i > 6))
        strokes.push({ i, t: t0 + i / hz, w: sp[i] / top, d: nrm(mean[i]) });
    }
    info.strokes = strokes.map((s) => [+s.t.toFixed(3), +s.w.toFixed(2)]);
    info.top = +top.toFixed(2);
    const stock = C.map((c) => c.load * R.r(0.5, 1.5));
    const gain = O.shakeGain ?? 1;
    const st0 = env.state(s0 + 0.3),
      body = st0.com && st0.head ? nrm([st0.head[0] - st0.com[0], 0, st0.head[2] - st0.com[2]]) : [1, 0, 0];
    strokes.forEach((s, si) => {
      const share = 0.42 * s.w + 0.12;
      const order = C.map((c, j) => [stock[j] * (0.3 + R()), j]).sort((a, b) => b[0] - a[0]);
      const tufts = Math.round((8 + 14 * s.w) * amt * OVER),
        nW = 3 + Math.round(3 * s.w);
      let made = 0,
        wisps = 0;
      const rid = ++id;
      const cen = [0, 0, 0];
      let cv = [0, 0, 0],
        cn = 0;
      let sd = [s.d[0], 0, s.d[2]];
      if (len(sd) < 0.2) sd = cross(body, [0, 1, 0]);
      sd = nrm(sd);
      const side = cross([0, 1, 0], sd);
      const com = env.state(s.t).com;
      for (const [, j] of order) {
        if (made >= tufts) break;
        let bi = s.i,
          bs = 0;
        for (let i = Math.max(2, s.i - 4); i < Math.min(n - 3, s.i + 4); i++) {
          const q = dot(vel(j, i), s.d);
          if (q > bs) {
            bs = q;
            bi = i;
          }
        }
        if (bs < 0.4) continue;
        const v = vel(j, bi),
          nn = at(Nn[j], bi),
          vd = nrm(v),
          outw = dot(vd, nn);
        bs = len(v);
        if (nn[1] < -0.2 || (outw < -0.3 && nn[1] < 0.5)) continue;
        made++;
        stock[j] *= 1 - share;
        const p = mad(at(X[j], bi), nn, C[j].fur * 0.8 + 0.01);
        let h = add(mul(sd, 1.0), mul([nn[0], 0, nn[2]], 0.5));
        h = mad(h, side, R.g() * 0.6);
        if (com) {
          const away = [p[0] - com[0], 0, p[2] - com[2]],
            back = -dot(nrm(h), body);
          if (back > 0) h = mad(h, body, back * 0.6);
          h = mad(h, nrm(away), 0.15);
        }
        h = nrm(h);
        const el = R.r(0.25, 1.15),
          speed = cl(1.2 + 0.5 * bs, 1.6, 2.6) * gain * R.r(0.75, 1.2);
        const dir = [h[0] * Math.cos(el), Math.sin(el), h[2] * Math.cos(el)];
        const wisp = wisps < nW && made % 3 === 1;
        const mm = { ...m, sweep: (R() < 0.5 ? -1 : 1) * R.r(0.3, 0.8) };
        const rk = rank(),
          tt = t0 + bi / hz + R() * 0.04;
        S.aggregate(mm, p, mul(dir, speed), tt, size(m), R.r(...m.comp), rk, rid, 0, R.r(0.75, 0.98), wisp ? 0 : 1);
        if (wisp) {
          wisps++;
          const wid = ++id;
          const we = R.r(0.3, 0.7),
            wh = nrm(mad(h, side, (((wisps * 0.618 + si * 0.3) % 1) - 0.5) * 1.3)),
            bend = (R() < 0.5 ? -1 : 1) * R.r(0.2, 0.45);
          for (let w = 0; w < 10; w++) {
            const u = w / 9,
              e_ = we + bend * (u - 0.3),
              hh = nrm(mad(wh, side, mm.sweep * (u - 0.4))),
              wd = [hh[0] * Math.cos(e_), Math.sin(e_), hh[2] * Math.cos(e_)];
            S.fine(
              m,
              mad(p, wd, 0.03),
              add(mul(wd, speed * (0.95 - 0.6 * u)), R.g3(0.07)),
              tt + u * 0.05,
              (10 - 6 * u) * (0.5 + s.w) * R.r(0.6, 1.4),
              wid,
            );
          }
        }
        cen[0] += p[0];
        cen[1] += p[1];
        cen[2] += p[2];
        cv = add(cv, mul(dir, speed));
        cn++;
      }
      if (cn) S.ring(mul(cen, 1 / cn), mul(cv, 1 / cn), s.t + 0.02, 0.09, 0.25);
    });
  }
  S.segs.sort((a, b) => a[3] - b[3]);
  const dust = solveDust(S, O);
  return {
    vox: [0.014, 0.03, 0.022],
    segs: Float32Array.from(S.segs.flat()),
    n: S.segs.length,
    dust,
    wind: S.W,
    info: { ...info, ...S.stats, segs: S.segs.length, dust: dust.length },
  };
}
