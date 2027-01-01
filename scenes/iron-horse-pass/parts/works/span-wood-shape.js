//
//
import { MAT, SHAPE, CL, sub, mul, mad, dot, nrm, rng, clamp, sstep, lerp, noise1 } from './kit.js';
import { timberLib, TPL0 } from './timber.js';

//
const STYLES = {
  '': { ck: 1, rd: 1, ch: 1, rot: 1, bow: 1, hv: 1, rp: 1 },
  silver: { ck: 1.15, rd: 0.9, ch: 1.3, rot: 0.8, bow: 1.15, hv: 1.05, rp: 0.9 },
  dark: { ck: 1.1, rd: 1.3, ch: 0.7, rot: 0.9, bow: 0.9, hv: 0.85, rp: 1 },
  gorge: { ck: 1, rd: 1.2, ch: 1.1, rot: 1.7, bow: 1.1, hv: 1.2, rp: 1.4 },
};
const opts = (o = {}) => {
  o = { ...o, ...(globalThis.SHAPE_OPTS || {}) };
  const k = clamp(+o.k || (o.k === 0 ? 0 : 1), 0, 3),
    S = STYLES[o.style] || STYLES[''];
  const rp = o.repairs === undefined ? 1 : +o.repairs || 0;
  return {
    k,
    S,
    rp: rp * S.rp,
    off: !!o.off || k === 0,
    style: o.style || '',
    far: o.far ?? 1,
    flip: o.flip !== false && o.flip !== 0,
  };
};

//
const ZONES = [
  [5, -3, 4.5],
  [13.5, -3.4, 4],
  [-5, -3.6, 4],
  [24, -3.5, 4],
  [9, -8.5, 4],
  [-17, -4, 5],
];
const CREWS = [
  [18, -3.6],
  [-8.5, -3.6],
  [0.5, -3.6],
  [8, -8],
  [-19, -3.8],
  [27, -3.6],
];
const zoneAt = (K, s, up) => {
  let z = 0;
  for (const [a, b, r] of ZONES) z = Math.max(z, 1 - sstep(r * 0.3, r * 1.3, Math.hypot(s - K.T0 - a, (up - b) * 1.2)));
  return Math.max(z, 0.6 * sstep(0.55, 0.85, noise1(s / 9 + 71) * 0.6 + noise1(up / 5 + s / 13 + 19) * 0.4));
};

const POST = new Set(['post', 'batter', 'endpost', 'leg', 'column']);
const RUNS = new Set(['chord', 'tie', 'stringer', 'jack', 'cap', 'sill', 'bolster', 'girt', 'storycap']);
const WEB = new Set([
  'diagonal',
  'strut',
  'counter',
  'brace',
  'sway',
  'sash',
  'raker',
  'thrust',
  'knee',
  'web',
  'strain',
]);

//
/*                                                                                */
export function shapeBuild(K, site, o = {}) {
  const O = opts(o),
    W = K.W;
  if (O.off || O.rp <= 0 || globalThis.BRIDGE_BAKE) return;
  const R = rng(4242),
    KEEP = [0.16, 0.9],
    st = (K.shapeStats = { crews: 0, sister: 0, scab: 0, strap: 0, band: 0, renewed: 0 });
  const near = W.parts.filter(
    (p) => p.s > K.T0 - 35 && p.s < K.T0 + 40 && p.cl !== CL.FARONLY && (p.mat === MAT.WOOD || p.mat === MAT.IRON),
  );
  const hosts = [];
  for (const p of near) {
    if (
      p.mat !== MAT.WOOD ||
      !p.role ||
      p.of ||
      p.lam ||
      p.inner ||
      p.ply ||
      p.onto ||
      p.floor3 ||
      p.shape !== SHAPE.BOX ||
      p.cl !== CL.MAIN ||
      p.L < 1.8
    )
      continue;
    if (!(POST.has(p.role) || WEB.has(p.role) || RUNS.has(p.role))) continue;
    const [s, l, up] = K.proj(p.c),
      Rt = K.R_(s);
    if (l < 1.8 || up < -11 || up > -1 || Math.abs(dot(p.ax, Rt)) > 0.5) continue;
    hosts.push({ p, s, l, up, Rt });
  }
  const face = (p, dir) => {
    const a = dot(p.ay, dir),
      b = dot(p.az, dir);
    return Math.abs(a) >= Math.abs(b)
      ? { n: mul(p.ay, Math.sign(a) || 1), h: p.hy, w: p.hz, t: p.az }
      : { n: mul(p.az, Math.sign(b) || 1), h: p.hz, w: p.hy, t: p.ay };
  };
  const at = (p, x) => mad(p.o, p.ax, x);
  const iron = (host, c, A, N, l, t, w) =>
    W.part(SHAPE.TIE, MAT.IRON, mad(c, A, -l / 2), A, N, l, t / 2, w / 2, {
      cl: CL.MID,
      keep: KEEP,
      small: 1,
      s: host.s,
      vis1: 1,
      seed: R(),
      host,
      cast: 1,
      shadow: false,
      still: 1,
      quiet: 1,
      flex: host.flex,
      woodTag: 'repair',
    });
  const wood = (host, a, b, w, d, hint, o2 = {}) =>
    K.M('block', a, b, w, d, hint, {
      s: host.s,
      env: host.env,
      lot: host.lot,
      skip: 1,
      flex: host.flex,
      seed: R(),
      cl: CL.MID,
      keep: KEEP,
      onto: 1,
      flat: 1,
      open: 3,
      era: 'mend',
      woodTag: 'repair',
      ...o2,
    });
  const bolt = (host, c, N, r = 0.045) =>
    W.bolt(c, N, host, r, { cl: CL.DETAIL, keep: [0.1, 0.9], hero: 1, seed: R(), s: host.s, vis1: 1, shadow: false });
  //
  const inside = (q, x, m) => {
    const d = sub(x, q.c);
    return (
      Math.abs(dot(d, q.ax)) < q.L / 2 + m && Math.abs(dot(d, q.ay)) < q.hy + m && Math.abs(dot(d, q.az)) < q.hz + m
    );
  };
  const around = (p) =>
    near.filter(
      (q) =>
        q !== p &&
        q.cl !== CL.TINY &&
        Math.hypot(...sub(q.c, p.c)) < (q.L + p.L) / 2 + 1 &&
        Math.max(q.hy, q.hz) > 0.025,
    );
  const clear = (p, f, nb, x0, x1) => {
    for (let x = x0; x <= x1 + 1e-3; x += 0.12)
      for (const u of [-0.6, 0, 0.6]) {
        const c = mad(mad(at(p, x), f.n, f.h + 0.06), f.t, u * f.w);
        for (const q of nb) if (inside(q, c, 0.05)) return false;
      }
    return true;
  };
  const spot = (p, f, nb, len, pref) => {
    const m = Math.min(0.45, p.L * 0.15) + len / 2 + (p.cut.some((v) => Math.abs(v) > 0.3) ? f.w : 0);
    if (p.L < 2 * m) return -1;
    for (let i = 0; i < 14; i++) {
      const x = clamp(pref + (i ? R.s(Math.min(3, 0.5 * (p.L - 2 * m))) : 0), m, p.L - m);
      if (clear(p, f, nb, x - len / 2, x + len / 2) && at(p, x)[1] - K.Y(p.s) < -1.3) return x;
    }
    return -1;
  };
  const plank = (p, f, x, len, w, t, off = 0) => {
    const c = mad(mad(at(p, x), f.n, f.h + t / 2 - 0.006), f.t, off);
    const m = wood(p, mad(c, p.ax, -len / 2), mad(c, p.ax, len / 2), t, w, f.n);
    if (m) {
      near.push(m);
      const n = Math.max(2, Math.round(len / 0.55));
      for (let i = 0; i < n; i++)
        bolt(
          m,
          mad(mad(mad(c, p.ax, (i / (n - 1) - 0.5) * (len - 0.36)), f.n, t / 2), f.t, (i & 1 ? 0.18 : -0.18) * w),
          f.n,
        );
    }
    return m;
  };
  const skew = (A, B, a) => nrm(mad(A, B, a));
  const strap = (p, f, x, len, w) => {
    const q = iron(
      p,
      mad(mad(at(p, x), f.n, f.h + 0.012), f.t, R.s(0.15) * f.w),
      skew(p.ax, f.t, R.s(0.04)),
      f.n,
      len,
      0.04,
      Math.max(0.15, w),
    );
    near.push(q);
    st.strap++;
  };
  //
  const band = (p, f, x, full) => {
    const w = R.r(0.08, 0.13),
      a = R.s(0.12);
    if (full) {
      near.push(iron(p, at(p, x), skew(p.ax, f.t, a * 0.6), p.ay, w, p.hy * 2 + 0.05, p.hz * 2 + 0.05));
    } else {
      const A = skew(f.t, p.ax, a),
        c = mad(at(p, x), f.n, f.h + 0.012);
      near.push(iron(p, c, A, f.n, f.w * 2 + 0.04, 0.035, w));
      for (const sg of [-1, 1])
        iron(
          p,
          mad(mad(mad(at(p, x), f.t, sg * (f.w + 0.008)), p.ax, sg * a * f.w), f.n, f.h * 0.4),
          f.n,
          mul(f.t, sg),
          f.h * 1.2,
          0.03,
          w,
        );
      for (const u of [-0.5, 0.45]) bolt(p, mad(mad(c, f.n, 0.018), A, (u + R.s(0.1)) * f.w), f.n, 0.035);
    }
    st.band++;
  };
  const nCrew = Math.min(CREWS.length, Math.round(3.5 * O.rp)),
    per = Math.round(4 * Math.min(1.6, 0.6 + 0.4 * O.rp));
  const used = new Set();
  for (let ci = 0; ci < nCrew; ci++) {
    const [cs, cu] = CREWS[ci],
      C0 = K.C(K.T0 + cs, 3.2, cu);
    const damp = site?.spray ? site.spray(K.T0 + cs, -cu) : 0;
    const list = hosts
      .filter((h) => !used.has(h.p))
      .map((h) => {
        const x = clamp(dot(sub(C0, h.p.o), h.p.ax), 0, h.p.L);
        return { ...h, x, d: Math.hypot(...sub(at(h.p, x), C0)) + R() * 1.5 };
      })
      .filter((h) => h.d < 5.5)
      .sort((a, b) => a.d - b.d);
    let n = 0,
      ren = 0;
    const kinds = {};
    for (const h of list) {
      if (n >= per + (damp > 0.2 ? 1 : 0)) break;
      const p = h.p,
        f = face(p, h.Rt);
      if (dot(f.n, h.Rt) < 0.7) continue;
      const web = WEB.has(p.role),
        post = POST.has(p.role),
        run = RUNS.has(p.role);
      //
      if (
        ren < (ci & 1 ? 1 : 2) &&
        (web || p.role === 'girt' || (post && !p.pri)) &&
        !(p.pri && p.role === 'raker') &&
        !p.pri &&
        p.L < 8
      ) {
        p.era = 'mend';
        p.woodTag = 'repair';
        used.add(p);
        ren++;
        st.renewed++;
        continue;
      }
      const nb = around(p),
        pref = h.x + R.s(0.6);
      let kind = run
        ? kinds.strap
          ? 'scab'
          : 'strap'
        : post
          ? kinds.sister
            ? 'band'
            : 'sister'
          : kinds.scab
            ? 'band'
            : 'scab';
      if (kinds[kind] >= (kind === 'band' ? 1 : 2)) continue;
      if (kind === 'sister') {
        const len = Math.min(p.L * 0.55, R.r(1.6, 2.6)),
          x = spot(p, f, nb, len, pref);
        if (x < 0) kind = 'band';
        else {
          plank(p, f, x, len, Math.min(0.34, f.w * 1.6), 0.09);
          st.sister++;
        }
      }
      if (kind === 'scab') {
        const len = R.r(1.1, 1.6),
          x = spot(p, f, nb, len, pref);
        if (x < 0) continue;
        plank(p, f, x, len, Math.min(0.36, f.w * 1.5), 0.08);
        st.scab++;
      } else if (kind === 'strap') {
        const len = R.r(1.0, 1.5),
          x = spot(p, f, nb, len, pref);
        if (x < 0) continue;
        strap(p, f, x, len, Math.min(0.24, f.w * 1.1));
      } else if (kind === 'band') {
        const x = spot(p, f, nb, 0.3, p.L * (R() < 0.5 ? 0.25 : 0.75) + R.s(0.3));
        if (x < 0) continue;
        const full =
          !run && [-1, 1].every((sg) => !nb.some((q) => inside(q, mad(at(p, x), f.t, sg * (f.w + 0.08)), 0.02)));
        band(p, f, x, full);
      }
      kinds[kind] = (kinds[kind] || 0) + 1;
      used.add(p);
      p.mended = 1;
      n++;
    }
    if (n || ren) st.crews++;
  }
}

//
const FC = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
//
const CLS = {
  post: {
    L: 3.8,
    hy: 0.16,
    hz: 0.2,
    n: 16,
    ck: [1, 1, 0, 0],
    bow: 0.03,
    tw: 0.7,
    cup: 0.005,
    gap: 0.003,
    cw: 1.3,
    cnt: [1, 2, 3, 3],
  },
  beam: {
    L: 7,
    hy: 0.22,
    hz: 0.21,
    n: 24,
    ck: [1, 0, 0, 0],
    bow: 0.025,
    tw: 0.25,
    cup: 0.005,
    gap: 0.004,
    cw: 1.2,
    cnt: [1, 2, 3, 3],
    run: 1,
  },
  strut: {
    L: 3.3,
    hy: 0.2,
    hz: 0.28,
    n: 16,
    ck: [1, 1, 0, 0],
    bow: 0.028,
    tw: 0.6,
    cup: 0.006,
    gap: 0.003,
    cw: 1.3,
    cnt: [1, 2, 3, 3],
  },
  plank: {
    L: 4,
    hy: 0.09,
    hz: 0.16,
    n: 13,
    ck: [1, 0, 0, 0],
    bow: 0.035,
    tw: 0.6,
    cup: -0.008,
    gap: 0.003,
    cw: 1.1,
    cnt: [1, 2, 3, 2],
    plank: 1,
  },
  block: {
    L: 1.3,
    hy: 0.25,
    hz: 0.18,
    n: 8,
    ck: [1, 0, 0, 0],
    bow: 0,
    tw: 0.2,
    cup: 0.004,
    gap: 0.004,
    cw: 1,
    cnt: [1, 1, 2, 0],
  },
  cross: { L: 7.2, hy: 0.2, hz: 0.14, bow: 0.01, tw: 0.1, cnt: [1, 1, 2, 3], cross: 1 },
};
const GR = [0.1, 0.5, 0.85, 1.2];

//
function sweep(tubes, L, hy, hz, rot, ex) {
  const V = [],
    I = [];
  const turn = (y, z) => (rot === 1 ? [-z, y] : rot === 2 ? [-y, -z] : rot === 3 ? [z, -y] : [y, z]);
  const oy = rot & 1 ? hz : hy,
    oz = rot & 1 ? hy : hz;
  const vert = (t, q, nx, ny, nz, cv, f) => {
    const [Y, Z] = turn(q[0], q[1]),
      [NY, NZ] = turn(ny, nz),
      [EY, EZ] = turn(q[3] || 0, q[4] || 0);
    V.push(t, Y / oy, Z / oz, q[5] || 0, nx, NY, NZ, 0.5, 3.2, cv, f < 4 ? (f + rot) % 4 : f, 0, 0, EY, EZ, q[6] || 0);
    return V.length / 16 - 1;
  };
  for (const { T, cols, cap } of tubes) {
    const nc = cols.length,
      nt = T.length,
      Q = [],
      N = new Float32Array(nc * nt * 3),
      base = V.length / 16;
    for (let i = 0; i < nc; i++) for (let j = 0; j < nt; j++) Q.push(cols[i].fn(T[j], j));
    for (let i = 0; i < nc; i++) {
      if (cols[i].hard) continue;
      const i2 = (i + 1) % nc;
      for (let j = 0; j + 1 < nt; j++) {
        const a = i * nt + j,
          b = a + 1,
          d = i2 * nt + j,
          c = d + 1,
          dx = (T[j + 1] - T[j]) * L;
        for (const [p0, p1, p2, x1, x2] of [
          [a, c, b, dx, dx],
          [a, d, c, 0, dx],
        ]) {
          const A = Q[p0],
            B = Q[p1],
            C = Q[p2];
          const ux = x1 + (B[5] || 0) - (A[5] || 0),
            uy = B[0] - A[0],
            uz = B[1] - A[1],
            vx = x2 + (C[5] || 0) - (A[5] || 0),
            vy = C[0] - A[0],
            vz = C[1] - A[1];
          const nx = uy * vz - uz * vy,
            ny = uz * vx - ux * vz,
            nz = ux * vy - uy * vx;
          if (nx * nx + ny * ny + nz * nz < 1e-13) continue;
          for (const p of [p0, p1, p2]) {
            N[p * 3] += nx;
            N[p * 3 + 1] += ny;
            N[p * 3 + 2] += nz;
          }
          I.push(base + p0, base + p1, base + p2);
        }
      }
    }
    for (let i = 0; i < nc; i++)
      for (let j = 0; j < nt; j++) {
        const q = i * nt + j,
          r = cols[i].ref,
          P = Q[q];
        let nx = N[q * 3],
          ny = N[q * 3 + 1],
          nz = N[q * 3 + 2],
          l = Math.hypot(nx, ny, nz);
        if (l < 1e-12) {
          nx = 0;
          ny = r[1];
          nz = r[2];
          l = Math.hypot(ny, nz);
        }
        nx /= l;
        ny /= l;
        nz /= l;
        if (P[2] < 0.5 && !(r[1] && r[2])) {
          nx *= ex * 1.3;
          const dn = ny * r[1] + nz * r[2];
          ny = r[1] * dn + (ny - r[1] * dn) * ex;
          nz = r[2] * dn + (nz - r[2] * dn) * ex;
          l = Math.hypot(nx, ny, nz) || 1;
          nx /= l;
          ny /= l;
          nz /= l;
        }
        vert(T[j], P, nx, ny, nz, P[2], cols[i].f);
      }
    for (const e of [0, 1]) {
      const j = e ? nt - 1 : 0,
        sg = e ? 1 : -1,
        ring = [];
      let cx = 0,
        ce = 0,
        m = 0;
      for (let i = 0; i < nc; i++) {
        if (cols[i].hard) continue;
        const P = Q[i * nt + j];
        cx += P[5] || 0;
        ce += P[6] || 0;
        m++;
      }
      const cc = cap ? cap(e) : [0, 0, 0, 0, 0];
      const c = vert(T[j], [cc[0], cc[1], 0, cc[3], cc[4], cx / m, ce / m], sg, 0, 0, 0, 4 + e);
      for (let i = 0; i < nc; i++) {
        if (cols[i].hard) continue;
        const P = Q[i * nt + j];
        ring.push(vert(T[j], P, sg, 0, 0, Math.min(cap ? 0.9 : 0.5, P[2]), 4 + e));
      }
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i],
          b = ring[(i + 1) % ring.length];
        if (e) I.push(c, a, b);
        else I.push(c, b, a);
      }
    }
  }
  return { v: new Float32Array(V), i: new Uint32Array(I), n: V.length / 16 };
}

//
function splitEnd(C, g, seed, O) {
  const R = rng(seed),
    { L, hy, hz } = C,
    k = Math.min(O.k, 2),
    G = [0, 0.4, 0.75, 1.2][g] * k,
    G2 = Math.min(G, 1.8),
    vi = seed % 3;
  const horiz = true; //
  const H = horiz ? hy : hz,
    Wd = horiz ? hz : hy; //
  const u0 = [0.1, 0.25, 0.0][vi] * H + R.s(0.06) * H,
    len = R.r(0.6, 1.0) * (0.7 + 0.4 * G2),
    open = g ? Math.min(H * 0.8, (0.01 + 0.085 * G2 * G2) * R.r(0.9, 1.1)) : 0;
  const short = vi === 1 ? 1 : 0,
    cutB = g ? R.r(0.1, 0.16) * G2 * O.S.rot ** 0.5 : 0,
    ph = R() * 90;
  const T = [0, 0.5, ...[1, 0.65, 0.4, 0.2].map((q) => 1 - (len * q) / L), 1 - 0.05 / L, 1];
  const tubes = [];
  for (const h of [0, 1]) {
    const s = h ? 1 : -1,
      brk = h === short,
      back = brk ? cutB * 0.7 : -cutB * 0.35,
      cols = [];
    const pr = (t) => clamp(1 - ((1 - t) * L) / len);
    const rag = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i & 1 ? R.r(0.5, 1) : R.r(0, 0.4)) * (brk ? 0.1 : 0.06) * G2);
    const knock = vi === 2 ? 1 : -1,
      kd = g ? Math.min(Math.min(H, Wd) * 0.55, R.r(0.04, 0.08) * G2 * (brk ? 1.1 : 0.5)) : 0;
    const bev = 0.012 + 0.015 * G2;
    const pts = [
      [0, -1, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 1],
      [1, 1, 2],
      [1, 0, 3],
      [1, -1, 2],
      [1, -1, 1],
    ];
    const map = (u, w) => (horiz ? [u, w] : [-w, u]);
    const fOut = horiz ? (h ? 0 : 2) : h ? 1 : 3,
      fIn = (fOut + 2) % 4,
      fP = (fOut + 1) % 4,
      fM = (fOut + 3) % 4;
    const splay = s > 0 ? 0.5 : 0.35;
    const at = (idx, t) => {
      const [o, w, ty] = pts[idx],
        p = pr(t),
        e = (1 - t) * L,
        tip = sstep(0.06, 0, e);
      const gap = open * Math.pow(p, 0.55) * (0.85 + 0.3 * noise1(ph + e * 9));
      const kn = w === knock ? kd * clamp(1 - e / 0.45) : 0,
        b = bev + kn + tip * 0.012 * G2;
      const ui = u0 + s * gap * 0.5 + (noise1(ph + 9 + e * 8) - 0.5) * 0.025 * p,
        out = s * gap * 0.5 * splay * 1.6;
      let u, ww;
      if (!o) {
        u = w ? ui : ui - s * gap * 0.45;
        ww = w * (Wd - 0.001 - tip * 0.006 * G2);
      } else if (ty === 1) {
        u = s * (H - b) + out;
        ww = w * Wd;
      } else if (ty === 2) {
        u = s * H + out;
        ww = w * (Wd - b);
      } else {
        u = s * H + out;
        ww = 0;
      }
      const [y, z] = map(u, ww),
        [ey, ez] = map(!o ? (w ? s * gap * 0.2 : 0) : out * 0.6 - s * kn * 0.4, o ? -w * kn * 0.4 : 0);
      const dx = -clamp(1 - e / 0.5) * (back + rag[idx]);
      return [y, z, o ? 0 : clamp(p * 4) * (g ? 1 : 0), ey, ez, dx, dx * 0.4];
    };
    const order = h ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const faceOf = (a, b) => {
      const A = pts[a],
        B = pts[b];
      if (!A[0] && !B[0]) return fIn;
      if (A[2] >= 2 && B[2] >= 2) return fOut;
      return (A[1] || B[1]) > 0 ? fP : fM;
    };
    const segs = order.map((a, n) => [a, order[(n + 1) % 8], faceOf(a, order[(n + 1) % 8])]);
    const st0 = segs.findIndex((q, n) => q[2] !== segs[(n + 7) % 8][2]);
    let i = 0;
    while (i < 8) {
      const f = segs[(st0 + i) % 8][2],
        ref = [0, ...FC[f]];
      const add = (idx, hard) =>
        cols.push({
          f,
          ref,
          hard,
          fn: (t) => {
            const q = at(idx, t);
            if (f !== fIn) q[2] *= 0.4;
            return q;
          },
        });
      add(segs[(st0 + i) % 8][0], 0);
      while (i < 8 && segs[(st0 + i) % 8][2] === f) {
        const last = i === 7 || segs[(st0 + i + 1) % 8][2] !== f;
        add(segs[(st0 + i) % 8][1], last ? 1 : 0);
        i++;
      }
    }
    tubes.push({
      T,
      cols,
      cap: (e) => {
        const p = e ? 1 : 0,
          [y, z] = map((u0 + s * H) / 2 + s * open * 0.4 * p, 0),
          [ey, ez] = map(s * open * 0.3 * p, 0);
        return [y, z, 0, ey, ez];
      },
    });
  }
  return sweep(tubes, L, hy, hz, 0, 1);
}

//
function caster(inset, ch, t1 = 1) {
  const a = 1 - inset,
    b = a - ch,
    ring = [
      [a, -b],
      [a, b],
      [b, a],
      [-b, a],
      [-a, b],
      [-a, -b],
      [-b, -a],
      [b, -a],
    ];
  const cols = ring.map(([y, z]) => ({ f: 0, ref: [0, y, z], fn: () => [y, z, 0] }));
  return sweep([{ T: [0, t1], cols }], 1, 1, 1, 0, 1);
}

function sculpt(C, g, seed, O, rot = 0, lite = 0) {
  if (C.cross) return splitEnd(C, g, seed, O);
  const R = rng(seed),
    S = O.S,
    k = O.k,
    G = GR[g] * (g ? Math.min(k, 2.5) : Math.min(k, 1)),
    { L } = C,
    G2 = Math.min(G, 2);
  const hy = rot & 1 ? C.hz : C.hy,
    hz = rot & 1 ? C.hy : C.hz,
    hm = Math.min(hy, hz),
    sc = clamp(hm / 0.17, 0.6, 1.2);
  const heavy = g === 3,
    kw = g ? Math.pow(k, 0.7) : 1;
  const st = [],
    mark = (t) => {
      if (t > 0.004 && t < 0.996 && !lite) st.push(t);
    };
  //
  const cor = [0, 1, 2, 3].map((i) => ({
    r: (0.007 + 0.02 * G * S.rd) * R.r(0.7, 1.2) * sc * (i === 3 ? 0.75 : 1),
    ph: R() * 500,
    ev: [],
    as: R.r(0.85, 1.25),
  }));
  //
  const clus = [R.r(0.06, 0.2), R.r(0.8, 0.94), R.r(0.35, 0.65)];
  for (const i of [0, 3, 1]) {
    const c = cor[i],
      n = g ? Math.floor([0, 1, 2.2, 3][g] * S.ch * (i === 0 ? 1.2 : i === 3 ? 0.7 : 0.3) * Math.min(k, 1.5) + R()) : 0;
    for (let j = 0; j < n; j++) {
      const t = clamp(clus[(j + R.i(3)) % 3] + R.s(0.25 / L), 0.04, 0.96),
        a = R.r(0.15, 0.5) / L,
        b = R.r(0.03, 0.07) / L,
        d = R.r(0.02, 0.045) * (0.6 + 0.5 * G) * sc,
        fl = t > 0.5;
      c.ev.push([t, fl ? a : b, fl ? b : a, d, 1]);
      if (i !== 1) {
        mark(t);
        mark(t + (fl ? b : -b));
      }
    }
    for (const e of [0, 1])
      if (g && R() < 0.3 + 0.2 * g * S.rot) {
        const l = (R.r(0.1, 0.35) / L) * S.rot;
        c.ev.push([e, l, l, R.r(0.015, 0.035) * G * sc * S.rot, 0]);
      }
  }
  if (g >= 2 && R() < 0.6) {
    const w = R.r(0.15, 0.3);
    cor[R() < 0.5 ? 0 : 3].ev.push([R.r(0.3, 0.7), w, w * 0.6, R.r(0.012, 0.025) * G * sc, 2]);
  }
  //
  const bites = [],
    vi = seed % 3;
  const bite = (t, a, b, d, sd = 1) => {
    bites.push([t, a, b, d, sd]);
    const [cf, cb] = sd > 0 ? [0, 1] : [3, 2];
    cor[cf].ev.push([t, a * 1.15, b * 1.15, d * 0.9, 1]);
    cor[cb].ev.push([t, a, b, d * 0.5, 1]);
    mark(t);
    mark(t - a);
    mark(t + b);
    const l = a > b ? -a : b;
    mark(t + l * 0.55);
    mark(t + l * 0.62);
    mark(t + l * 0.25);
  };
  if (heavy) {
    const d = Math.min(hz * 0.42, R.r(0.07, 0.095) * sc * Math.min(k, 1.5)),
      len = Math.min(0.32, R.r(0.7, 1.2) / L),
      b = 0.08 / L;
    if (vi === 0) {
      bite(0.1 + len * 0.6, len * 1.2, b, d);
      if (C.run) bite(R.r(0.6, 0.75), b, len, d * 0.8);
    } else if (vi === 1) {
      bite(R.r(0.45, 0.65), len, b, d);
      bite(R.r(0.8, 0.88), len * 0.5, b, d * 0.6, -1);
    } else {
      bite(R.r(0.2, 0.3), b, len * 0.9, d);
      bite(R.r(0.68, 0.8), len * 0.8, b, d * 0.85);
    }
    cor[0].as = R.r(1.0, 1.3);
  } else if (g === 2 && !lite && vi === 0 && !C.run)
    bite(R.r(0.3, 0.7), 0.5 / L, 0.07 / L, 0.025 * sc * Math.min(k, 1.5));
  const bph = R() * 100;
  const biteAt = (t, sd) => {
    let v = 0;
    for (const [e, a, b, d, s] of bites) {
      if (s !== sd) continue;
      const u = t < e ? (e - t) / a : (t - e) / b;
      if (u < 1) {
        const w = 1 - u;
        v += d * (w < 0.45 ? w * 1.1 : 0.5 + (w - 0.45) * 0.9) * (0.85 + 0.3 * noise1(bph + t * L * 4));
      }
    }
    return Math.min(v, hz * 0.5);
  };
  const csz = (i, t) => {
    const c = cor[i];
    let v = c.r * (0.75 + 0.5 * noise1(c.ph + t * L * 0.8)),
      cut = 0,
      x = 0;
    for (const [e, a, b, d, ty] of c.ev) {
      const u = t < e ? (e - t) / a : (t - e) / b;
      if (u >= 1) continue;
      const q =
        ty === 1
          ? Math.pow(1 - u, 0.75) * (0.85 + 0.3 * noise1(c.ph + t * L * 6))
          : ty === 2
            ? 1 - sstep(0.3, 1, u)
            : 1 - u;
      v += d * q;
      x += d * q;
      if (ty === 1) cut = Math.max(cut, q);
    }
    return [Math.min(v, hm * 0.62), cut, Math.min(x, hm * 0.3)];
  };
  //
  const checks = [0, 1, 2, 3].map((f) => {
    const out = [],
      hw = f & 1 ? hy : hz,
      hd = f & 1 ? hz : hy;
    let n = C.ck[f];
    if (g === 0 && (f || R() < 0.5)) n = 0;
    if (g === 1 && f && R() < 0.5) n = 0;
    const two = f === 0 && g >= 1 && R() < [0, 0.7, 1, 1][g] * (S.ck > 1.1 ? 1.2 : 1) && (g > 1 || !C.plank);
    if (two) n = 2;
    const side = heavy ? -1 : vi === 1 ? 1 : vi === 2 ? -1 : R() < 0.5 ? -1 : 1;
    let main = null;
    for (let j = 0; j < n; j++) {
      let len = j ? R.r(0.18, 0.38) : (C.run ? R.r(0.4, 0.75) : R.r(0.5, 0.88)) * (g ? 1 : 0.5),
        open = 0;
      if (g && (j ? R() < 0.5 : R() < (heavy ? 0.4 : 0.12 + 0.12 * g))) {
        open = j && main.open ? 1 : -1;
        if (!j) len = heavy ? R.r(0.55, 0.8) : R.r(0.3, 0.55);
      }
      let t0 = open > 0 ? 1 - len : open < 0 ? 0 : R.r(0.04, 0.96 - len);
      let w = two ? side * (j ? -R.r(0.3, 0.55) : R.r(0.15, 0.45)) : side * R.r(0.12, 0.5);
      if (C.run && Math.abs(w) < 0.28) w = (w < 0 ? -1 : 1) * 0.32; //
      const wid = Math.min(
        hw * 0.3,
        [0.01, 0.026, 0.037, 0.05][g] *
          (j ? 0.75 : 1) *
          C.cw *
          S.ck *
          R.r(0.85, 1.2) *
          kw *
          clamp(hw / 0.2, 0.75, 1.25) *
          (open && heavy && !j ? 1.25 : 1),
      );
      const c = {
        t0,
        t1: t0 + len,
        open,
        w,
        wid,
        dep: Math.min(hd * 0.4, wid * 0.9 + 0.008),
        ph: R() * 400,
        lean: R.s(0.45),
        pk: R() < 0.5 ? R.r(0.5, 0.75) : R.r(1.35, 2),
        amp: R.r(0.15, 0.28),
        far: Math.min(hw * 0.55, wid * (heavy ? 2.8 : 2.3) + 0.015),
        jog: R.r(0.25, 0.75),
        js: (R() < 0.5 ? -1 : 1) * R.r(0.12, 0.25),
        pin: R.r(0.3, 0.8),
      };
      if (j && (vi !== 2 || g === 1 || R() < 0.5)) {
        //
        const dir = main.open ? -main.open : R() < 0.5 ? 1 : -1,
          u = R.r(0.4, 0.65);
        len = Math.min(R.r(0.25, 0.4), (main.t1 - main.t0) * 0.8);
        const tb = lerp(main.t0, main.t1, dir > 0 ? u : 1 - u);
        c.open = -dir;
        c.t0 = dir > 0 ? tb : Math.max(0.02, tb - len);
        c.t1 = dir > 0 ? Math.min(0.98, tb + len) : tb;
        c.br = main;
        c.bs = -side;
        c.spread = R.r(0.5, 0.75);
        c.w = main.w - side * 0.3;
      }
      if (!j) main = c;
      out.push(c);
      if (f === 0) {
        if (c.open >= 0) mark(c.t0);
        if (c.open <= 0) mark(c.t1);
        mark(lerp(c.t0, c.t1, c.open > 0 ? 0.85 : c.open < 0 ? 0.15 : Math.pow(0.5, 1 / c.pk)));
        if (!j && g > 1) {
          const tj = lerp(c.t0, c.t1, c.jog);
          mark(tj);
          mark(tj + 0.12 / L);
          mark(lerp(c.t0, c.t1, c.pin));
        }
        if (c.br) for (const q of [0.12, 0.35]) mark(lerp(c.t0, c.t1, c.open < 0 ? q : 1 - q));
      }
    }
    return out.sort((a, b) => a.w - b.w);
  });
  const cpr = (c, t) => {
    const u = (t - c.t0) / (c.t1 - c.t0);
    if ((u <= 0 && c.open >= 0) || (u >= 1 && c.open <= 0)) return 0;
    const pw = c.br ? 0.55 : 0.8,
      p =
        c.open > 0
          ? Math.pow(u, pw)
          : c.open < 0
            ? Math.pow(1 - u, pw)
            : Math.pow(Math.sin(Math.PI * Math.pow(u, c.pk)), 0.9);
    //
    const q = (u - c.pin) * 9;
    return (
      p *
      (0.6 + 0.8 * noise1(c.ph + t * L * 1.5)) *
      (0.85 + 0.3 * noise1(c.ph + 20 + t * L * 4)) *
      (c.br ? 1 : 1 - 0.55 * Math.exp(-q * q))
    );
  };
  const cpos = (c, t) => {
    const u = clamp((t - c.t0) / (c.t1 - c.t0));
    if (c.br) {
      const v = c.open < 0 ? u : 1 - u;
      return cpos(c.br, t) + c.bs * c.spread * Math.pow(v, 0.55) + 0.05 * v * (noise1(c.ph + t * L * 3) - 0.5);
    }
    return (
      c.w +
      c.lean * (u - 0.5) +
      c.js * (sstep(0, 0.12 / L, (u - c.jog) * (c.t1 - c.t0)) - 0.5) +
      c.amp * (noise1(c.ph + 50 + t * L * 0.9) - 0.5) * 2 +
      0.08 * (noise1(c.ph + 80 + t * L * 3) - 0.5)
    );
  };
  const dents = [];
  if (g) {
    for (let j = 0; j < Math.min(g, 2); j++) {
      const t = R.r(0.2, 0.8);
      dents.push([t, R.r(0.25, 0.5) / L, R() < 0.5 ? -1 : 1, R.r(0.006, 0.014) * G * sc]);
      mark(t);
    }
    if (g >= 2)
      dents.push([0, (R.r(0.3, 0.6) / L) * S.rot, R() < 0.5 ? -1 : 1, Math.min(0.035, 0.018 * G * S.rot * sc)]);
  }
  const cup = C.cup * G2 * R.r(0.6, 1.3),
    shr = C.gap * G2 * R.r(0.6, 1.3),
    gapX = g ? 0.008 * G2 : 0.002;
  const rag = g && !lite ? Math.min(0.06, [0, 0.012, 0.025, 0.05][g] * Math.min(k, 1.6) * S.rot) : 0,
    rph = R() * 100;
  const nS = Math.max(4, Math.round(C.n * (lite ? 0.45 : g === 0 ? 0.4 : g === 1 ? 0.7 : 0.9)));
  for (let i = 0; i <= nS; i++) st.push(i / nS);
  if (!lite && g) st.push(0.035 / L, 1 - 0.035 / L);
  st.sort((a, b) => a - b);
  const minD = 0.06 / L,
    T = [0];
  for (const t of st) if (t - T[T.length - 1] > minD && 1 - t > minD) T.push(t);
  T.push(1);
  const endIn = (t) => {
    const e = Math.min(t, 1 - t) * L;
    return g && !lite && e < 0.035 ? (0.004 + 0.008 * G2) * (1 - e / 0.035) : 0;
  };
  const base = Math.max(0, cup);
  const cols = [],
    col = (f, fn, hard, ref) =>
      cols.push({
        f,
        hard,
        ref,
        fn: (t) => {
          const q = fn(t),
            e = Math.min(t, 1 - t) * L;
          if (e < 0.3) {
            const s = t > 0.5 ? -1 : 1,
              r = rag * (s > 0 ? 1 : 0.5) * noise1(rph + Math.atan2(q[1], q[0]) * 2.2 + (s > 0 ? 0 : 40)),
              w = 1 - e / 0.3;
            q[5] = s * (gapX + r) * w;
            q[6] = s * (gapX + r) * w;
          }
          return q;
        },
      });
  for (let f = 0; f < 4; f++) {
    const [fy, fz] = FC[f],
      py = -fz,
      pz = fy,
      hw = f & 1 ? hy : hz,
      hd = f & 1 ? hz : hy,
      cA = (f + 3) % 4,
      cB = f;
    const sh0 = f === 0 ? 0 : shr; //
    //
    const sdB = f === 0 ? 1 : -1; //
    const inA = (t, sg) => (f & 1 ? 0 : biteAt(t, sg * sdB)),
      inD = (t) => (f & 1 ? biteAt(t, fz) : 0);
    const P = (a, d, cv, ea = 0, ed = 0) => {
      const r = hd - sh0 - d;
      return [fy * r + py * a, fz * r + pz * a, cv, py * ea - fy * ed, pz * ea - fz * ed, 0, 0];
    };
    const cap = hw * 0.6,
      sA = f & 1 ? 0 : shr;
    const eA = (t) => Math.min(csz(cA, t)[0] / cor[cA].as, cap),
      eB = (t) => Math.min(csz(cB, t)[0] * cor[cB].as, cap);
    const edge = (t, sg) => sg * (hw - sA - inA(t, sg) - (sg < 0 ? eA(t) : eB(t)));
    const ph = R() * 300,
      full = f === 0 && !lite,
      ref = [0, fy, fz];
    const rel = (t, a) => {
      const w = clamp(a / hw, -1, 1);
      return (
        (cup > 0 ? cup * w * w : -cup * (1 - w * w)) +
        (g ? 0.003 * G2 * noise1(ph + t * L * 1.1 + w) : 0) +
        endIn(t) +
        inD(t)
      );
    };
    const dent = (t, side) => {
      let d = 0;
      if (f === 0)
        for (const [e, l, s, m] of dents)
          if (s === side) {
            const u = Math.abs(t - e) / l;
            if (u < 1) d += m * (1 - u * u);
          }
      return d;
    };
    const fx = 0.7,
      fb = 0.6;
    const ecol = (sg, hard = 0, r2 = ref) =>
      col(
        f,
        (t) => {
          const a = edge(t, sg),
            x = csz(sg < 0 ? cA : cB, t)[2];
          return P(a, rel(t, a), 0, -sg * (x * fx + inA(t, sg) * fb), inD(t) * fb);
        },
        hard,
        r2,
      );
    const mid = (side, lo, hi) =>
      col(
        f,
        (t) => {
          const a = (lo(t) + hi(t)) / 2,
            d = dent(t, side);
          return P(a, rel(t, a) + d, Math.min(0.25, d * 8));
        },
        0,
        ref,
      );
    const crisp = (i) => !lite && heavy && (i === 0 || i === 3);
    ecol(-1);
    const cs = lite && f ? [] : checks[f];
    //
    const ctrs = cs.map((c) => (t) => {
      const m = Math.min(hw * 0.5, c.far * 0.4 + 0.01),
        lo = edge(t, -1) + m,
        hi = edge(t, 1) - m;
      return lo < hi ? clamp(cpos(c, t) * hw, lo, hi) : (lo + hi) / 2;
    });
    const push = [() => 0, () => 0];
    if (cs.length === 2) {
      const [A, B] = ctrs,
        fork = cs[0].br || cs[1].br,
        q = (c, t) => Math.min(1.3, cpr(c, t));
      const sep = (t) => 0.006 + 0.5 * (cs[0].wid * q(cs[0], t) + cs[1].wid * q(cs[1], t)) + (fork ? 0 : 0.03);
      if (cs[0].br) ctrs[0] = (t) => Math.min(A(t), B(t) - sep(t));
      else ctrs[1] = (t) => Math.max(B(t), A(t) + sep(t));
      const need = (t) =>
        Math.max(0, 0.5 * (cs[0].far * q(cs[0], t) + cs[1].far * q(cs[1], t)) + 0.01 - (ctrs[1](t) - ctrs[0](t)));
      if (cs[0].br) push[0] = (t) => -need(t);
      else if (cs[1].br) push[1] = need;
      else {
        push[0] = (t) => -0.5 * need(t);
        push[1] = (t) => 0.5 * need(t);
      }
    }
    let prev = (t) => edge(t, -1);
    cs.forEach((c, j) => {
      const ctr = ctrs[j],
        pr = (t) => Math.min(1.3, cpr(c, t));
      const hwid = (t) => c.wid * 0.5 * pr(t) + 0.0004,
        grow = (t) => (c.far - c.wid) * 0.5 * pr(t);
      const dk = (t) => clamp(pr(t) * 5),
        sh = (t) => 0.002 + 0.01 * Math.min(1, pr(t));
      const at = (t, s, o, d, cv, gx = 1, lift = 0) => {
        const a = ctr(t) + s * (hwid(t) + o);
        return P(a, rel(t, a) + d, cv, s * grow(t) * gx + push[j](t), inD(t) * fb - d * lift);
      };
      const inner = cs.length === 2 && (c.br || cs[1 - j].br);
      if (j === 0 && full) mid(-1, prev, (t) => ctr(t) - hwid(t) - sh(t));
      const lipc = full ? 0.55 : 0,
        dep = (t) => c.dep * Math.min(1, pr(t) * 1.5);
      const in1 = (t, s) => {
        const o = ctrs[1 - j](t),
          gapw = Math.abs(o - ctr(t)) - hwid(t) - cs[1 - j].wid * 0.5 * Math.min(1.3, cpr(cs[1 - j], t));
        return Math.max(0, Math.min(sh(t), gapw * 0.4));
      };
      if (full) col(f, inner && j === 1 ? (t) => at(t, -1, in1(t), 0, 0) : (t) => at(t, -1, sh(t), 0, 0, 1.3), 0, ref);
      col(f, (t) => at(t, -1, 0, 0.004 * dk(t), lipc * dk(t)), 1, ref);
      col(f, (t) => at(t, -1, 0, 0.004 * dk(t), dk(t)), 0, ref);
      if (full) {
        col(f, (t) => at(t, -1, -hwid(t) * 0.3, dep(t), dk(t), 0.85, 0.6), 0, ref);
        col(f, (t) => at(t, 1, -hwid(t) * 0.3, dep(t), dk(t), 0.85, 0.6), 0, ref);
      } else col(f, (t) => at(t, 1, -hwid(t), dep(t), dk(t), 0, 0.6), 0, ref);
      col(f, (t) => at(t, 1, 0, 0.004 * dk(t), dk(t)), 1, ref);
      col(f, (t) => at(t, 1, 0, 0.004 * dk(t), lipc * dk(t)), 0, ref);
      prev = (t) => ctr(t) + hwid(t) + sh(t);
      if (full) col(f, inner && j === 0 ? (t) => at(t, 1, in1(t), 0, 0) : (t) => at(t, 1, sh(t), 0, 0, 1.3), 0, ref);
    });
    if (f !== 2 && (full || (f === 0 && !cs.length))) mid(1, prev, (t) => edge(t, 1));
    const [gy, gz] = FC[(f + 1) % 4],
      c0 = cor[cB],
      vis = f === 0 || f === 3,
      cref = [0, fy + gy, fz + gz];
    ecol(1, crisp(cB) ? 1 : 0);
    if (crisp(cB)) ecol(1, 0, cref);
    const nc = !g || lite || !vis ? (lite && !vis ? 0 : 1) : crisp(cB) || g === 1 ? 1 : 2;
    const sN = f === 1 ? shr : 0; //
    for (let m = 1; m <= nc; m++)
      col(
        m * 2 > nc + 1 ? (f + 1) % 4 : f,
        (t) => {
          const [v, cut, x] = csz(cB, t),
            ca = Math.min(v * c0.as, cap),
            cb = Math.min(v / c0.as, hd * 0.6),
            u = m / (nc + 1),
            th = (u * Math.PI) / 2;
          const ra = lerp(1 - Math.sin(th), 1 - u, cut),
            rb = lerp(1 - Math.cos(th), u, cut),
            e = base + endIn(t),
            ia = inA(t, 1),
            id = inD(t);
          return P(
            hw - sA - sN - ia - ca * ra - e,
            cb * rb + e + id,
            cut * 0.25,
            -(x * fx * ra + ia * fb),
            x * fx * rb + id * fb,
          );
        },
        0,
        cref,
      );
    if (crisp(cB)) {
      const nf = (f + 1) % 4;
      col(
        nf,
        (t) => {
          const cb = Math.min(csz(cB, t)[0] / c0.as, hd * 0.6),
            x = csz(cB, t)[2],
            ia = inA(t, 1),
            id = inD(t);
          return P(hw - sA - sN - ia - base - endIn(t), cb + id, 0, -ia * fb, x * fx + id * fb);
        },
        1,
        cref,
      );
    }
  }
  return sweep([{ T, cols }], L, hy, hz, rot, 1 + 0.7 * Math.min(G, 1.5));
}

function classOf(p, Rt) {
  const r = p.role,
    thin = Math.min(p.hy, p.hz),
    wide = Math.max(p.hy, p.hz);
  if (Math.abs(dot(p.ax, Rt)) > 0.7) return 'cross';
  if (p.L < 1.75) return 'block';
  if (POST.has(r) && thin > 0.1) return 'post';
  if (thin < 0.115 || (p.flat && thin < 0.14) || wide < 0.14) return 'plank';
  if (RUNS.has(r) || (p.L > 5.5 && Math.abs(p.ax[1]) < 0.3)) return 'beam';
  if (Math.abs(p.ax[1]) > 0.93) return 'post';
  return 'strut';
}
const SKIP = new Set(['handrail', 'railpost', 'guard', 'plank', 'corbel', 'lateral', 'swayframe']);
const b8 = (x) => Math.round(clamp(x) * 255),
  pk4 = (a, b, c, d) => (b8(a) | (b8(b) << 8) | (b8(c) << 16) | (b8(d) << 24)) >>> 0,
  sg8 = (x) => clamp(x, -1, 1) * 0.5 + 0.5;

/*                                                                                                               */
export function shapeDress(W, K, o = {}) {
  const O = opts(o);
  if (O.off) return;
  const t0 = performance.now(),
    lib = timberLib(),
    st = (K.shapeStats ||= {}),
    k = O.k,
    S = O.S;
  const age = (p, R) => {
    const w = p.wood || {},
      rep = Math.max(w.repair || 0, p.woodTag === 'repair' || p.eraK === 'mend' ? 1 : 0);
    const yrs = clamp((w.years ?? 45) / 45, 0, 1.4),
      wear = w.wear ?? p.wear ?? 0.7;
    const damp = Math.max(w.damp || 0, (w.spray || 0) * 0.8, (w.run || 0) * 0.35, (w.growth || 0) * 0.7);
    return { rep, yrs, wear, damp, z: zoneAt(K, p.wx.s, p.wx.up), r: R() };
  };
  let nw = 0;
  const cand = [],
    useLib = lib && W.frame && W.skin && K.D.wear !== 0 && K.D.sticks !== 0;
  for (const p of W.parts) {
    if (!p.cb || p.of || !p.wx || p.mat !== MAT.WOOD) continue;
    const w = p.wx,
      R = rng(Math.floor(p.seed * 1e7) + 977);
    if (
      useLib &&
      !p.lam &&
      !p.ply &&
      !p.arc &&
      !p.still &&
      !p.onto &&
      (p.shape === SHAPE.BOX || p.shape === SHAPE.TIE) &&
      (p.cl === CL.MAIN || p.cl === CL.NEAR) &&
      p.L > 0.9 &&
      p.L < 16 &&
      Math.max(p.hy, p.hz) > 0.1 &&
      Math.min(p.hy, p.hz) > 0.05 &&
      w.s > K.T0 - 40 &&
      w.s < K.T0 + 34 &&
      w.up > -13 &&
      w.up < 0.5 &&
      !SKIP.has(p.role)
    ) {
      const Rt = K.R_(w.s),
        cl = classOf(p, Rt),
        far = w.s < K.T0 - 22;
      if (
        (cl === 'cross'
          ? w.up > -8 && !p.inner && p.L > 3 && w.s > K.T0 - 30 && Math.min(p.hy, p.hz) > 0.08
          : w.l > (p.inner ? 2.2 : 0.8)) &&
        !(far && (p.inner || w.up < -6))
      ) {
        cand.push({ p, cl, Rt, A: age(p, R), R });
        continue;
      }
    }
    //
    if (p.still || p.lam || p.arc || p.onto || p.L < 1.5 || p.cl === CL.FARONLY) continue;
    const A = age(p, R),
      s = k * S.bow * (1 - 0.8 * A.rep) * (0.4 + 0.6 * A.wear) * A.yrs * (0.7 + 0.6 * A.z);
    const stout = p.pri || RUNS.has(p.role) || POST.has(p.role);
    p.warp = clamp((p.warp || 0.5) + (stout ? 1.6 : 1.1) * s, 0, 3);
    if (!p.sagBow && !p.ply && p.L > 2.2) {
      const b = (stout ? 0.45 : 0.7) * s * R.r(0.5, 1),
        sg = R() < 0.5 ? -1 : 1;
      p.sagBow =
        Math.abs(p.ax[1]) < 0.3 ? [-p.ay[1] * b + R.s(0.3 * b), -p.az[1] * b + R.s(0.3 * b)] : [R.s(0.5 * b), sg * b];
    }
    nw++;
  }
  st.warped = nw;
  if (!useLib) return;
  //
  if (!lib.shapeOld) {
    lib.shapeOld = lib.meshes.slice();
    lib.shapeKinds = { ...lib.kinds };
  }
  lib.meshes.length = 0;
  lib.meshes.push(...lib.shapeOld);
  lib.kinds = { ...lib.shapeKinds };
  const none = () => ({ v: new Float32Array(48), i: new Uint32Array(3), n: 3 });
  const OLD = {
    heavy: ['post', 2],
    beam: ['beam', 2],
    plank: ['plank', 2],
    heavyX: ['post', 3],
    beamX: ['beam', 3],
    plankX: ['plank', 3],
  };
  for (const kd in OLD) for (const id of lib.kinds[kd] || []) lib.meshes[id - TPL0] = [none(), none()];
  let nv = 0;
  for (const m of lib.meshes) nv += m[0].n + m[1].n;
  const room = 42000 - nv;
  nv = 0; //
  const sets = {},
    cast = [caster(0.06, 0.12), caster(0.12, 0.3), caster(0.08, 0.2, 0.96)];
  const get = (cl, g, rot) => {
    while (g > 0 && !CLS[cl].cnt[g]) g--;
    const key = cl + g + rot;
    if (sets[key]) return sets[key];
    const C = CLS[cl],
      n = rot ? 1 : C.cnt[g],
      ids = [];
    const sd0 = 1000 + Object.keys(CLS).indexOf(cl) * 100 + g * 20 + rot;
    let lo = null;
    for (let i = 0; i < n && lib.meshes.length < 100; i++) {
      if (nv > room && (i || rot)) break;
      const one = g === 3 || C.cross;
      if (!lo && !one) {
        lo = sculpt(C, g, sd0, O, rot, 1);
        nv += lo.n;
      }
      const m = sculpt(C, g, sd0 + i * 4 + 1, O, rot);
      nv += m.n;
      ids.push(TPL0 + lib.meshes.length);
      lib.meshes.push(g ? [m, one ? m : lo, cast[C.cross ? 2 : g === 3 ? 1 : 0]] : [m, one ? m : lo]);
    }
    return (sets[key] = ids.length ? ids : rot ? get(cl, g, 0) : ids);
  };
  for (const g of [3, 2, 1, 0]) for (const cl in CLS) if (CLS[cl].cnt[g]) get(cl, g, 0);
  //
  for (const kd in OLD)
    if (lib.kinds[kd]) {
      const ids = get(...OLD[kd], 0);
      if (ids.length) {
        for (const id of lib.kinds[kd]) lib.meshes[id - TPL0] = lib.meshes[ids[0] - TPL0];
        lib.kinds[kd] = ids;
      }
    }
  for (const c of cand) {
    const { p, A } = c,
      w = p.wx;
    c.seen =
      (w.s > K.T0 - 12 && w.s < K.T0 + 22 ? 1 : 0.5) *
      (w.up > -4.7 ? 1.2 : w.up > -6.5 ? 0.9 : w.s > K.T0 + 6 && w.s < K.T0 + 20 ? 0.8 : 0.4) *
      (c.cl === 'cross' ? 0.3 : 1) *
      (p.inner ? 0.3 : 1);
    c.merit =
      A.z * 0.55 +
      (A.wear - 0.7) * 0.6 +
      (A.yrs - 1) * 0.6 +
      A.damp * (O.style === 'gorge' ? 0.6 : 0.3) +
      (A.r - 0.5) * 0.6 +
      (p.eraK === 'worn' ? 0.15 : 0) +
      (p.mended ? 0.25 : 0) +
      (k - 1) * 0.25 +
      (S.hv - 1) * 0.5;
  }
  const live = cand.filter((c) => c.A.rep < 0.5),
    ranked = live.slice().sort((a, b) => b.merit - a.merit);
  const nH = Math.round(24 * S.hv * Math.min(k, 2)),
    chosen = [],
    pri = (c) => c.merit + c.seen;
  for (const c of live.slice().sort((a, b) => pri(b) - pri(a))) {
    if (chosen.length >= nH) break;
    if (!CLS[c.cl].cnt[3] || c.p.inner || c.seen < 0.5 || c.p.wx.l < 2 || Math.max(c.p.hy, c.p.hz) > 0.4) continue;
    if (
      chosen.some((q) => Math.hypot(...sub(q.p.c, c.p.c)) < 2) ||
      chosen.filter((q) => q.cl === c.cl).length >= nH * (c.cl === 'beam' ? 0.22 : 0.35)
    )
      continue;
    chosen.push(c);
    c.g = 3;
  }
  const nW = Math.round(ranked.length * clamp(0.45 * k * S.hv, 0, 0.9));
  ranked.forEach((c, i) => {
    if (c.g === undefined) c.g = i < nW || (c.seen > 1 && c.A.r < 0.65 * k) ? 2 : 1;
  });
  //
  const xs = live.filter((c) => c.cl === 'cross'),
    xu = (c) =>
      0.6 * c.A.r +
      0.4 * noise1(c.p.wx.s / 4 + 5) +
      (c.p.wx.s > K.T0 - 10 && c.p.wx.s < K.T0 + 21 ? 0.6 : 0) +
      (c.p.wx.up > -2 ? 0.5 : 0);
  xs.sort((a, b) => xu(b) - xu(a)).forEach((c, i) => {
    c.g = i < Math.round(12 * S.hv * Math.min(k, 2)) ? 3 : i < xs.length * 0.6 * Math.min(k, 1.5) ? 2 : 1;
  });
  //
  const sideOf = (p) => {
    let s = 0,
      n = 0;
    for (const q of cand) {
      const o = q.p;
      if (o === p || Math.abs(dot(o.ax, p.ax)) < 0.97) continue;
      const d = sub(o.c, p.c);
      if (Math.abs(dot(d, p.ax)) > (p.L + o.L) / 2 - 0.5 || Math.abs(dot(d, p.ay)) > p.hy + o.hy) continue;
      const z = dot(d, p.az);
      if (Math.abs(z) < p.hz + o.hz + 0.12 && Math.abs(z) > p.hz * 0.8) {
        s += Math.sign(z);
        n++;
      }
    }
    return n ? clamp(s, -1, 1) || 2 : 0;
  };
  const eye = K.C(K.T0 + 31, 26.5, -5.8);
  const cnt = [0, 0, 0, 0],
    turn = {};
  let tris = 0;
  for (const c of cand) {
    const { p, cl, R, A } = c,
      C = CLS[cl];
    let g = c.g ?? 0;
    if (Math.max(p.hy, p.hz) > 0.4) g = Math.min(g, 1);
    const a = dot(p.ay, c.Rt),
      b = dot(p.az, c.Rt);
    const rot = cl === 'cross' ? 0 : Math.abs(a) >= Math.abs(b) ? (a > 0 ? 0 : 2) : b > 0 ? 1 : 3;
    const ids = get(cl, g, rot);
    if (!ids.length) continue;
    const key = cl + g + rot;
    turn[key] = (turn[key] ?? R.i(ids.length)) + 1;
    p.tpl = ids[turn[key] % ids.length];
    p.lite = g < 3 && c.seen < 0.8 && cl !== 'cross';
    p.dmg = g === 3 ? 1 : 0;
    p.kind = cl;
    //
    const open = p.open || 0,
      toCam = dot(p.az, nrm(sub(eye, p.c)));
    const sd = g && rot === 0 && cl !== 'cross' && cl !== 'block' && cl !== 'strut' ? sideOf(p) : 0,
      gs = sd === 2 ? 0 : sd;
    let flip = R() < 0.5;
    if (cl === 'cross') flip = dot(p.ax, c.Rt) < 0;
    else if (g === 3 && rot === 0)
      flip = gs ? gs > 0 : toCam < 0; //
    else if (open === 1 || open === 2) flip = open === 2;
    if (!O.flip) flip = false;
    const G = Math.min(2, GR[g] * k) * S.bow * (0.6 + 0.5 * A.wear);
    const amp = (C.bow * G * R.r(0.5, 1.1)) / 0.08,
      sg = R() < 0.5 ? -1 : 1;
    let by = R.r(0, 0.3) * amp * (C.plank ? 0.3 : 1),
      bz = sg * amp;
    if (Math.abs(p.ax[1]) < 0.3) {
      by = -p.ay[1] * amp;
      bz = -p.az[1] * amp * 0.8 + R.s(0.3) * amp;
    }
    //
    let gap = 0;
    if (sd) {
      const a = clamp([0, 0.35, 0.6, 1][g] * Math.min(k, 1.6) * R.r(0.7, 1.1) * (0.75 + 0.4 * A.z) * 0.8, 0.05, 1);
      gap = ((gs > 0 ? 1 : gs < 0 ? 2 : 0) * 85 + 1 + Math.round(a * 83)) / 255;
      if (gs) bz = -gs * amp * (cl === 'beam' ? 0.6 : 0.9);
    }
    p.shapeI = [
      pk4(p.wear, flip ? 1 : 0, gap, g ? 0.5 * (O.far ?? 1) : 0),
      pk4(sg8(by), sg8(bz), sg8(C.tw * G * (R() < 0.5 ? -1 : 1) * R.r(0.5, 1)), 0.5),
    ];
    p.shapeT = p.tpl;
    cnt[g]++;
    tris += lib.meshes[p.tpl - TPL0][p.lite ? 1 : 0].i.length / 3;
  }
  for (const p of W.parts)
    if (p.tpl && p.cb && !p.shapeI) {
      p.tpl = 0;
      p.dmg = 0;
    }
  const put = W.skin.put;
  W.skin.put = (p, F, U, o2, b) => {
    put(p, F, U, o2, b);
    if (p.shapeI && p.tpl === p.shapeT) {
      U[o2 + 18] = p.shapeI[0];
      U[o2 + 19] = p.shapeI[1];
    }
  };
  W.frame.dress = () => {
    W.heroAt = eye;
    W.heroEye = eye;
    W.damaged = cnt[3];
  };
  Object.assign(st, {
    grades: cnt,
    meshes: lib.meshes.length - lib.shapeOld.length,
    verts: nv,
    tris,
    ms: Math.round(performance.now() - t0),
  });
  if (typeof window !== 'undefined') console.log('span-wood-shape', JSON.stringify(st));
}
