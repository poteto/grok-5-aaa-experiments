export const NSPR = 2560;
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lerp = (a, b, f) => a + (b - a) * f;
const prof = (P, s) => {
  const x = Math.max(0, Math.min(6.999, s * 8 - 0.5)),
    i = x | 0;
  return lerp(P[i], P[i + 1], x - i);
};
export function buildSpec(sp, idx, sunEl = 0.244) {
  const R = rng(9173 + idx * 131),
    sp1 = () => R() * 2 - 1;
  const larch = sp.kind === 'larch',
    con = sp.kind === 'conifer',
    snag = sp.kind === 'snag',
    scrub = sp.kind === 'scrub';
  const base0 = sp.base;
  if (larch || con) {
    const CAP = [0.2, 0.4, 0.58, 0.78, 1.0, 1.3, 1.4, 1.4];
    let m0 = 0;
    for (let i = 0; i < 8; i++) m0 = Math.max(m0, (sp.L[i] + sp.R[i]) / 2);
    const cap = (P) => P.map((x, i) => Math.min(x, CAP[i] * m0));
    sp = { ...sp, L: cap(sp.L), R: cap(sp.R), base: sp.base > 0.12 ? 0.12 + (sp.base - 0.12) * 0.5 : sp.base };
  }
  let mx = 0;
  for (let i = 0; i < 8; i++) mx = Math.max(mx, sp.L[i] + sp.R[i]);
  const k = sp.w / mx,
    top = 1 - sp.dead,
    len = top - sp.base;
  const cx = (y) => sp.lean * y + sp.bend * Math.sin(y * 5.0) * y * 1.5 - sp.bend * 0.4 * Math.sin(y * 11);
  const out = [];
  const add = (x, y, z, ax, ay, az, w, kind, tone, pri) => out.push({ x, y, z, ax, ay, az, w, kind, tone, pri });
  let sumL = 0,
    sumR = 0;
  for (let i = 0; i < 8; i++) {
    sumL += sp.L[i];
    sumR += sp.R[i];
  }
  const avg = Math.max(1e-3, (sumL + sumR) / 16);
  const reach = (y, a) => {
    const s = (top - y) / len,
      c = Math.cos(a),
      tip = s < 0.07 ? (scrub ? 0.35 + (s / 0.07) * 0.65 : 0.3 + (s / 0.07) * 0.7) : 1;
    const l = prof(sp.L, s),
      r = prof(sp.R, s),
      d = prof(Math.sin(a) > 0 ? sp.L : sp.R, Math.min(1, s * 0.85 + 0.1));
    const cone =
        (0.02 +
          1.45 * Math.pow(Math.min(1, Math.max(s, 0) / 0.95), Math.max(1.15, Math.min(1.5, (sp.taper || 1.1) * 1.1)))) *
        (s > 0.95 ? 1 - (s - 0.95) * 2 : 1),
      mean = avg * 1.55 * cone;
    const tr = Math.abs(c) * (c > 0 ? r : l) + (1 - Math.abs(c)) * (0.5 * d + 0.25 * (l + r));
    const side = Math.min(1.3, Math.max(0.75, (c > 0 ? sumR : sumL) / (avg * 8)));
    return (scrub ? tr : 0.85 * mean * (1 + (side - 1) * Math.abs(c)) + 0.25 * tr) * k * tip;
  };
  const inGap = (y, a) => {
    for (const [gy, gs, ge] of sp.gaps) {
      const dy = Math.abs(y - gy);
      if (dy < ge && (gs === 0 ? R() < 0.8 : Math.cos(a) * gs > -0.1)) return true;
    }
    return false;
  };
  const limbs = [];
  const golden = 2.39996;
  const perSide = scrub ? 0 : snag ? sp.tiers : Math.round(Math.max(9, Math.min(13, 9 + (sp.tiers - 10) * 0.4)));
  const spacing = len / Math.max(perSide, 1);
  if (snag || scrub) {
    for (let i = 0; i < perSide; i++) {
      const y0 = top - 0.03 - ((i + R()) / perSide) * (len - 0.03);
      for (let j = 0; j < 2; j++) {
        const a = R() * 6.283;
        limbs.push({ y: y0, a, l: reach(y0, a) * (0.7 + 0.4 * R()), bare: 0 });
      }
    }
  } else {
    const ph = R() * 6.283,
      sparse = sp.dens < 0.9;
    const notch = [];
    for (let i = 0, nn = sp.w > 0.32 && sp.base < 0.12 ? 1 : 2; i < nn; i++)
      notch.push([
        sp.base + len * (0.12 + (0.6 * (i + R())) / nn),
        (i % 2 ? 0 : Math.PI) + sp1() * 0.7,
        spacing * (0.6 + 0.4 * R()),
        0.55 + 0.15 * R(),
      ]);
    const cut = (y, a) => {
      let k = 1;
      for (const [ny, na, ne, nk] of notch) {
        const d = Math.abs(y - ny) / ne;
        if (d < 1 && Math.cos(a - na) > 0.1) k = Math.min(k, lerp(nk, 1, d * d));
      }
      return k;
    };
    const nl = Math.round((larch ? 120 : 130) * Math.min(1.15, 0.5 + len * 0.7));
    let a = ph;
    for (let i = 0; i < nl; i++) {
      const q = (i + R()) / nl,
        y = top - 0.02 - (len - 0.02) * Math.pow(q, 0.8);
      a += golden + sp1() * 0.6;
      let f = (0.7 + 0.5 * R()) * cut(y, a) * (1 + 0.08 * Math.sin(y * 13 + ph + a));
      if (R() < 0.07) f += 0.15;
      if ((inGap(y, a) && R() < (sparse ? 0.8 : 0.3)) || R() < (sparse ? 0.22 : 0.03)) {
        if (R() < 0.25) limbs.push({ y, a, l: reach(y, a) * 0.6, bare: 1 });
        continue;
      }
      limbs.push({ y, a, l: Math.max(0.012, reach(y, a) * f), bare: 0, m: 0.85 + 0.3 * R() });
    }
  }
  for (const [y, s, f] of sp.limbs) {
    const a = (s > 0 ? 0 : Math.PI) + sp1() * 0.2;
    limbs.push({ y, a, l: reach(y, a) * Math.min(f, 1.25) * 1.05, bare: 0, big: 1, m: 1.3 });
  }
  if (!scrub && !snag)
    for (let i = 0; i < sp.base * 16; i++)
      limbs.push({ y: sp.base * (0.4 + 0.6 * Math.sqrt(R())), a: R() * 6.283, l: sp.w * (0.1 + 0.2 * R()), bare: 1 });
  const len0 = top - base0;
  let SA = 0;
  for (let i = 0; i < 8; i++) SA += ((sp.L[i] + sp.R[i]) * k * len0) / 8;
  const wt = (b) => (b.l + 0.015) * (b.m || 1);
  let wsum = 0;
  for (const b of limbs) if (!b.bare) wsum += wt(b);
  const target = (larch ? 3.4 : con ? 4.6 : 2.2) * sp.dens * SA;
  const wWood = 0.0032;
  if (!scrub)
    for (let i = 0; i < 10; i++) {
      const y0 = -0.04 + i * 0.104,
        y1 = y0 + 0.104,
        f = (y0 + y1) / 2;
      add(
        (cx(y0) + cx(y1)) / 2,
        f,
        0,
        (cx(y1) - cx(y0)) / 2,
        0.052 * (i === 9 ? 0.8 : 1.04),
        0,
        Math.max(0.0025, sp.trunk * 0.85 * (1 - 0.85 * Math.max(0, f))),
        1,
        R(),
        -1,
      );
    }
  const budget = NSPR - 200,
    core = larch ? 0.22 * Math.min(1, sp.dens) : 0.25;
  for (const b of limbs) {
    const dx = Math.cos(b.a),
      dz = Math.sin(b.a),
      s = Math.max(0, Math.min(1, (top - b.y) / len)),
      x0 = cx(b.y),
      up = 1 - Math.min(1, s * 3);
    const rise = larch
      ? -0.1 + 0.1 * (sp.rise ?? 0.1) + 0.4 * up + 0.18 * sp1()
      : -0.14 - 0.22 * s + 0.35 * up + 0.14 * sp1();
    const sag = larch ? 0.1 : 0.1,
      curl = larch ? 0.08 + 0.1 * R() : 0.05 * R(),
      wob = sp1() * 0.15;
    const P = (t) => {
      const r = b.l * t,
        yy = b.y + b.l * (rise * t - sag * Math.sin(t * 3.14) + curl * t * t * t),
        o = wob * r * Math.sin(t * 3);
      return [x0 + dx * r - dz * o, Math.min(yy, 1.01), dz * r + dx * o];
    };
    if (b.bare || snag || b.big || (larch && sp.dens < 0.9 && R() < 0.4) || R() < 0.1) {
      const ns = snag ? 3 : b.bare || b.big ? 2 : 1;
      const ex = larch && !b.bare ? 1.0 : 0.9;
      for (let q = 0; q < ns; q++) {
        const A = P((q / ns) * ex),
          B = P(((q + 1) / ns) * ex);
        if (snag) B[1] -= b.l * 0.12 * (1 - q);
        add(
          (A[0] + B[0]) / 2,
          (A[1] + B[1]) / 2,
          (A[2] + B[2]) / 2,
          (B[0] - A[0]) / 2,
          (B[1] - A[1]) / 2,
          (B[2] - A[2]) / 2,
          wWood * (1 - q * 0.25) * (b.big ? 1.5 : 1),
          2,
          R(),
          0.05 + R(),
        );
        if (snag && R() < 0.5)
          add(
            B[0] + dx * 0.006,
            B[1] + 0.004,
            B[2] + dz * 0.006,
            dx * 0.008 - dz * 0.01 * sp1(),
            sp1() * 0.012,
            dz * 0.008,
            wWood * 0.5,
            2,
            R(),
            R(),
          );
      }
    }
    if (b.bare || snag) continue;
    const n = Math.max(3, Math.round((budget * (1 - core) * wt(b)) / wsum)),
      lt = sp1() * 0.14;
    const thick = spacing * (larch ? 0.3 : 0.26) * Math.min(1.1, sp.dens + 0.1),
      wid = 0.4 * b.l + 0.006;
    const off0 = R();
    for (let q = 0; q < n; q++) {
      const t = Math.min(1.05, 0.15 + 0.9 * Math.pow((q * 0.618034 + off0) % 1, larch ? 0.9 : 0.8));
      const side = q & 1 ? 1 : -1,
        tap = Math.max(0.2, 1.1 - 0.9 * t);
      const C = P(t),
        D = P(t + 0.1);
      let tx = D[0] - C[0],
        ty = D[1] - C[1],
        tz = D[2] - C[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      const off = side * wid * tap * R(),
        vn = R() + R() - 1;
      const vo = vn * thick * (0.4 + 0.7 * tap) * (vn > 0 ? 0.8 : 1.2);
      const sd = 0.2 + 0.5 * R(),
        ax = tx - dz * side * sd,
        az = tz + dx * side * sd,
        ay = ty + (larch ? -0.3 + 0.4 * sp1() : -0.25 + 0.25 * sp1());
      const al = Math.hypot(ax, ay, az) || 1;
      const tn = 0.46 + lt * 0.7 + (t - 0.6) * 0.25 + vn * 0.15 + sp1() * 0.25;
      const rim = Math.max(0, Math.min(1, (t - 0.55) / 0.5));
      add(
        C[0] - dz * off,
        C[1] + vo,
        C[2] + dx * off,
        ax / al,
        ay / al,
        az / al,
        (1.2 - 0.6 * rim) * (0.65 + 0.35 * Math.min(1, s * 2.5)) * (0.8 + 0.4 * R()),
        0,
        tn,
        (q + R()) / n,
      );
    }
  }
  if (larch || con) {
    const nc = Math.round(budget * core);
    for (let i = 0; i < nc; i++) {
      const y = top - 0.03 - (len - 0.03) * ((i * 0.618034 + R() * 0.01) % 1),
        a = R() * golden * 3;
      if (inGap(y, a) && R() < 0.3) continue;
      const r = reach(y, a) * (con ? 0.6 : 0.5) * Math.sqrt(R());
      add(
        cx(y) + Math.cos(a) * r,
        y,
        Math.sin(a) * r,
        Math.cos(a),
        -0.5 + 0.4 * sp1(),
        Math.sin(a),
        0.95,
        0,
        0.25 + 0.35 * R(),
        R(),
      );
    }
  }
  if (larch || con)
    for (let i = 0; i < 24; i++) {
      const y = top - R() * 0.1,
        a = R() * 6.283,
        r = 0.01 * R();
      add(cx(y) + Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3, 0.6, 0, 0.7, R() * 0.3);
    }
  if (sp.dead && !scrub)
    for (let i = 0; i < 5; i++) {
      const y = top + sp.dead * R() * 0.7,
        a = R() * 6.283;
      add(
        cx(y) + Math.cos(a) * 0.015,
        y,
        Math.sin(a) * 0.015,
        Math.cos(a) * 0.016,
        0.008,
        Math.sin(a) * 0.016,
        0.003,
        2,
        R(),
        R(),
      );
    }
  if (scrub)
    for (let i = 0; i < 700; i++) {
      const a = R() * 6.283,
        st = (i % 9) * 0.7,
        y = R() * 0.85,
        r = reach(y, a) * Math.sqrt(R());
      add(
        Math.cos(a) * r + Math.cos(st) * 0.1,
        y * (1 - 0.4 * r),
        Math.sin(a) * r,
        Math.cos(a) * 0.07,
        0.08,
        Math.sin(a) * 0.07,
        1,
        0,
        R(),
        R(),
      );
    }
  let nf = 0,
    A = 0,
    wq = 0;
  for (let i = 0; i < 8; i++) A += ((sp.L[i] + sp.R[i]) * k * len0) / 8;
  for (const e of out)
    if (!e.kind) {
      nf++;
      wq += e.w;
    }
  const each = nf ? target / nf : 0;
  for (const e of out)
    if (!e.kind) {
      const hl = Math.hypot(e.ax, e.ay, e.az);
      const ar = (target * e.w) / wq;
      e.area = ar;
      const aspect = scrub ? 0.36 : larch ? 0.34 : 0.33;
      const hl2 = Math.sqrt(ar / aspect),
        f = hl2 / hl;
      e.ax *= f;
      e.ay *= f;
      e.az *= f;
      e.w = hl2 * aspect;
    } else e.area = Math.hypot(e.ax, e.ay, e.az) * 2 * e.w * (e.kind === 1 ? 2 : 1);
  const G = 20,
    GY = 48,
    ext = Math.max(0.2, sp.w * 0.75),
    cs = (2 * ext) / G,
    cy = 1.05 / GY,
    D = new Float32Array(G * G * GY);
  const gx = (v) => Math.floor((v + ext) / cs),
    gy = (v) => Math.floor(v / cy);
  for (const e of out) {
    if (e.kind === 1) continue;
    const i = gx(e.x),
      j = gy(e.y),
      m = gx(e.z);
    if (i < 0 || j < 0 || m < 0 || i >= G || j >= GY || m >= G) continue;
    D[(j * G + m) * G + i] += (e.area / (cs * cs * cy)) * 0.5;
  }
  const step = cs * 0.6;
  const trace = (x, y, z, dx, dy, dz) => {
    let tau = 0;
    for (let s = 0; s < 64; s++) {
      const d = (s + 0.7) * step,
        i = (x + dx * d + ext) / cs,
        j = (y + dy * d) / cy,
        m = (z + dz * d + ext) / cs;
      if (!(i >= 0 && j >= 0 && m >= 0 && i < G && j < GY && m < G)) break;
      tau += D[((j | 0) * G + (m | 0)) * G + (i | 0)];
    }
    return tau * step;
  };
  const SC = [],
    SS = [];
  for (let q = 0; q < 8; q++) {
    SC.push(Math.cos((q * Math.PI) / 4));
    SS.push(Math.sin((q * Math.PI) / 4));
  }
  const ce = Math.cos(sunEl),
    se = Math.sin(sunEl);
  const sky = [[0, 1, 0]];
  for (let q = 0; q < 6; q++) {
    const a = q * 1.0472;
    sky.push([Math.cos(a) * 0.85, 0.53, Math.sin(a) * 0.85]);
  }
  const memo = new Map();
  for (const e of out) {
    const mk =
      (Math.floor(e.x / (cs * 0.7)) + 64) * 65536 +
      (Math.floor(e.y / (cy * 0.7)) + 8) * 256 +
      Math.floor(e.z / (cs * 0.7)) +
      64;
    const mm = memo.get(mk);
    if (mm) {
      e.tau = mm[0];
      e.ao = mm[1];
      e.n = mm[2];
      continue;
    }
    e.tau = [];
    for (let q = 0; q < 8; q++) e.tau.push(trace(e.x, e.y, e.z, SC[q] * ce, se, SS[q] * ce));
    let v = 0,
      nx = 0,
      ny = 0,
      nz = 0;
    for (const d of sky) {
      const t = Math.exp(-trace(e.x, e.y, e.z, d[0], d[1], d[2]) * 0.8);
      v += t;
      nx += d[0] * t;
      ny += d[1] * t;
      nz += d[2] * t;
    }
    e.ao = v / sky.length;
    const rx = e.x - cx(e.y);
    nx += (rx / ext) * 1.5;
    nz += (e.z / ext) * 1.5;
    ny += 0.2;
    const nl = Math.hypot(nx, ny, nz) || 1;
    e.n = [nx / nl, ny / nl, nz / nl];
    memo.set(mk, [e.tau, e.ao, e.n]);
  }
  {
    const fo = out.filter((e) => !e.kind);
    if (fo.length > 10) {
      const ts = fo
          .filter((e, i) => i % 4 == 0)
          .map((e) => e.tau[3])
          .sort((x, y) => x - y),
        as = fo
          .filter((e, i) => i % 4 == 0)
          .map((e) => e.ao)
          .sort((x, y) => x - y);
      const kt = (0.8 * Math.min(1.1, sp.dens)) / Math.max(0.3, ts[ts.length >> 1]),
        lo = as[(as.length * 0.05) | 0],
        hi = as[(as.length * 0.97) | 0];
      for (const e of out) {
        e.tau = e.tau.map((v) => Math.min(8, v * kt));
        e.ao = Math.max(0, Math.min(1, 0.12 + (0.8 * (e.ao - lo)) / Math.max(0.1, hi - lo)));
      }
    }
  }
  const RR = Array.from({ length: 33 }, (_, i) => {
    const y = sp.base + ((len - 0.01) * i) / 32;
    return Math.max(0.02, (reach(y, 0) + reach(y, Math.PI) + reach(y, 1.57)) / 3);
  });
  for (const e of out) {
    const y = Math.max(sp.base, Math.min(top - 0.01, e.y));
    if (scrub || snag) {
      const rr = Math.max(0.02, (reach(y, 0) + reach(y, Math.PI) + reach(y, 1.57)) / 3);
      e.fx = (e.x - cx(e.y)) / rr;
      e.fz = e.z / rr;
      continue;
    }
    const u = (y - sp.base) / len,
      rr = RR[Math.round(u * 32)];
    e.fx = (e.x - cx(e.y)) / rr;
    e.fz = e.z / rr;
    if (e.kind) continue;
    const rad = Math.min(1.2, Math.hypot(e.fx, e.fz)),
      w = 0.8,
      dk = 0.62 * Math.min(1.1, sp.dens) * (1.25 - 0.6 * u);
    const T8 = new Array(8);
    for (let q = 0; q < 8; q++) {
      const d = e.fx * SC[q] + e.fz * SS[q];
      T8[q] = lerp(e.tau[q], Math.max(0, dk * (1.05 - 1.3 * d)), w);
    }
    e.tau = T8;
    e.ao = lerp(e.ao, Math.min(1, 0.05 + 0.55 * rad + 0.2 * u), w);
    const nx = e.fx / Math.max(rad, 0.2),
      nz = e.fz / Math.max(rad, 0.2),
      X = lerp(e.n[0], nx, w),
      Y = lerp(e.n[1], 0.5, w),
      Z = lerp(e.n[2], nz, w),
      l = Math.hypot(X, Y, Z) || 1;
    e.n = [X / l, Y / l, Z / l];
  }
  if (larch || con) {
    const cells = new Map();
    for (const e of out) {
      if (e.kind) continue;
      const c = Math.floor(e.y * 16) * 8 + (Math.floor(((Math.atan2(e.z, e.x - cx(e.y)) + 3.1416) / 6.2832) * 6) % 6);
      let l = cells.get(c);
      if (!l) cells.set(c, (l = []));
      l.push(e);
    }
    for (const l of cells.values()) {
      l.sort((p, q) => p.pri - q.pri);
      const o = R();
      l.forEach((e, i) => (e.pri = (i + o) / l.length));
    }
  }
  out.sort((a, b) => a.pri - b.pri);
  let Rm = 0;
  for (const e of out) if (!e.kind) Rm = Math.max(Rm, Math.hypot(e.x, e.z));
  return { sp, el: out.slice(0, NSPR), n: Math.min(out.length, NSPR), R: Math.min(Rm, sp.w * 0.65), A, cx };
}
