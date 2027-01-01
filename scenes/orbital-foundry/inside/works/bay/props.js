import {
  Geo,
  TAU,
  PI,
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  lerp,
  lerp3,
  clamp,
  sstep,
  X,
  Y,
  Z,
  perp,
  T,
  S,
  RX,
  RY,
  RZ,
  M,
  I4,
  basis,
  frameX,
  frameY,
  frameZ,
  wall,
  azp,
  rng,
  noise3,
  rect,
  rrect,
  circle,
  fillet,
  bez,
  spline,
} from './geo.js';
import { RECTS } from './labels.js';
import * as E from './equip-kit.js';
import * as GR from './l2-gear.js';
import { makeBag, smoothNormals, smoothSplit } from './equip-bag.js';

export function bolt(g, x, y, z, r = 0.006, mat = 'mach') {
  if (g.lod || g.mid) return;
  const lv = E.level(g, [x, y, z], 0.1);
  E.swap(
    g,
    lv > 2,
    () =>
      g.at(M(T(x, y, z), RX(PI / 2)), () =>
        g.lathe(
          mat,
          [
            [r * 1.4, 0],
            [r, r * 0.3],
            [r, r * 0.9],
            [0, r * 0.9],
          ],
          6,
          { exact: true },
        ),
      ),
    () => E.screw(g, x, y, z, r, mat, 3),
  );
}
export function bolts4(g, w, h, z, r = 0.006, mat) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) bolt(g, (a * w) / 2, (b * h) / 2, z, r, mat);
}

export function label(g, key, x, y, z, w, mat) {
  const R = RECTS[key];
  if (!R || g.lod) return;
  const h = w / R.aspect;
  g.use(mat || (key.startsWith('scr') ? 'screen' : 'label'), 0, 0);
  const v = (a, b, u, t) => g.v(x + (a * w) / 2, y + (b * h) / 2, z, 0, 0, 1, u, t, 1, 0, 0);
  g.quad(v(-1, -1, R.u0, R.v1), v(1, -1, R.u1, R.v1), v(1, 1, R.u1, R.v0), v(-1, 1, R.u0, R.v0));
}
export const invKey = (r) => 'inv' + r.i(12);

export function handrail(g, a, b, up, o = {}) {
  const r = o.r ?? 0.016,
    off = o.off ?? 0.07,
    mat = o.mat || 'railY',
    L = dist(a, b),
    d = norm(sub(b, a));
  up = norm(madd(up, d, -dot(up, d)));
  const n = Math.max(1, Math.ceil(L / (o.span || 1.0) - 0.05));
  const A = madd(a, d, 0.0),
    B = b;
  if (o.ends === false) g.rod(mat, A, B, r, 12);
  else if (g.fine && r >= 0.016 && L > 0.4) {
    const sp = Math.min(0.05, off * 0.5),
      path = fillet(
        [madd(madd(a, up, -off), d, -sp), a, b, madd(madd(b, up, -off), d, sp)],
        Math.min(0.035, off * 0.5),
        4,
      );
    const sec = [];
    for (let i = 0; i < 10; i++) {
      const t = (i / 10) * TAU;
      sec.push([Math.cos(t) * r * 1.15, Math.sin(t) * r * 0.72]);
    }
    const hl = E.level(g, lerp3(a, b, 0.5), L / 2);
    E.swap(
      g,
      hl > 2,
      () => g.sweep(mat, path, sec, { up }),
      (s) => {
        const P2 = fillet(
            [madd(madd(a, up, -off), d, -sp), a, b, madd(madd(b, up, -off), d, sp)],
            Math.min(0.035, off * 0.5),
            8,
          ),
          i0 = g.nv;
        g.tube(mat, P2, r, 20, { up, seed: s });
        E.oval(g, i0, P2, up, 1.15, 0.72);
      },
    );
    if (L > 0.55) {
      const p = madd(madd(a, d, 0.1), up, r * 0.72 + 0.0015);
      g.at(frameZ(up, cross(up, d), p), () => label(g, 'hr' + Math.floor(g.r() * 6), 0, 0, 0, 0.05));
    }
  } else g.pipe(mat, [madd(a, up, -off), a, b, madd(b, up, -off)], r, Math.min(0.04, off * 0.6), 12);
  for (let i = 0; i <= n; i++) {
    const p = lerp3(a, b, i / n),
      f = madd(p, up, -off);
    if ((i > 0 && i < n) || o.ends === false) {
      g.rod(o.post || 'anod', f, p, r * 0.75, 10);
      g.rod(o.post || 'anod', madd(p, d, -0.025), madd(p, d, 0.025), r * 1.2, 12);
    }
    if (g.fine)
      g.at(
        frameY(
          up,
          o.ends !== false && r >= 0.016 && L > 0.4 && (i === 0 || i === n)
            ? madd(f, d, (i ? 1 : -1) * Math.min(0.05, off * 0.5))
            : f,
          d,
        ),
        () => {
          g.box(o.post || 'anod', 0.09, 0.012, 0.05, 0, 0.006, 0, 0.003);
          for (const s of [-1, 1])
            g.at(T(s * 0.033, 0.012, 0), () => g.cyl('mach', 0.006, 0, 0.006, 6, { exact: true }));
        },
      );
  }
}

export function dring(g, x, y, z, s = 1) {
  if (!g.fine) return;
  g.box('anod', 0.05 * s, 0.03 * s, 0.008, x, y, z + 0.004, 0.002);
  const P = [];
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * PI;
    P.push([x + Math.cos(a) * 0.025 * s, y - Math.sin(a) * 0.03 * s, z + 0.012 + Math.sin(a) * 0.012]);
  }
  E.swap(
    g,
    E.level(g, [x, y, z], 0.1),
    () => g.tube('mach', P, 0.004 * s, 6),
    () => {
      const Q = [[x + 0.025 * s, y, z + 0.012]];
      for (let i = 0; i <= 14; i++) {
        const a = (i / 14) * PI;
        Q.push([x + Math.cos(a) * 0.025 * s, y - 0.008 * s - Math.sin(a) * 0.024 * s, z + 0.012 + Math.sin(a) * 0.012]);
      }
      Q.push([x - 0.025 * s, y, z + 0.012], Q[0]);
      E.wire(g, 'mach', Q, 0.004 * s, 6, { up: Z });
      E.blk(g, 'anod', 0.03 * s, 0.016 * s, 0.01, x, y, z + 0.008, 0.002);
      for (const k of [-1, 1]) E.screw(g, x + k * 0.019 * s, y + 0.01 * s, z + 0.008, 0.003, 'mach', 1);
    },
  );
}

export function footLoop(g, x, y, z, mat = 'webB', rot = 0) {
  g.at(M(T(x, y, z), RZ(rot)), () => {
    g.box('anod', 0.26, 0.06, 0.008, 0, 0, 0.004, 0.002);
    const P = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      P.push([lerp(-0.1, 0.1, t), 0, 0.01 + Math.sin(t * PI) * 0.09]);
    }
    const lv = E.level(g);
    E.swap(
      g,
      lv,
      () => g.strap(mat, P, 0.045, (i, p) => norm([p[0] * 4, 0, 1]), 0.005),
      (s) => {
        E.webbing(g, E.grip(g, mat), P, 0.045, (i, p) => norm([p[0] * 4, 0, 1]), 0.006, { lv, both: true, seed: s });
        for (const k of [-1, 1]) {
          E.blk(g, 'machD', 0.025, 0.056, 0.008, k * 0.108, 0, 0.008, 0.002);
          for (const j of [-1, 1]) E.screw(g, k * 0.108, j * 0.016, 0.016, 0.004, 'mach', 1);
        }
      },
    );
  });
}

export function buckle(g, w = 0.04) {
  if (g.lod) return;
  const lv = E.level(g, [0, 0, 0], 0.1);
  E.swap(
    g,
    lv,
    () => {
      g.box('mach', w * 1.3, w * 1.25, 0.008, 0, 0, 0.004, 0.002);
      g.box('machD', w * 0.8, w * 0.9, 0.008, w * 0.1, 0, 0.011, 0.002);
    },
    () => E.camBuckle(g, w, lv),
  );
}

export function bag(g, w, h, d, o = {}) {
  const r = o.r || rng(Math.floor(g.r() * 1e6) + 1),
    mat = o.mat || 'bag',
    web = o.web || 'webT';
  const mn = Math.min(w, h, d),
    fill = o.fill ?? r.r(0.75, 1.25);
  const amp = Math.min(Math.max(mn * 0.08, Math.min(w, h) * 0.06), 0.04) * fill,
    bite = Math.min(mn * 0.04, 0.014) * (o.ties ? 1.1 : 1);
  const H = [w / 2 - amp * 0.5, h / 2 - amp * 0.5, d / 2 - amp * 0.5],
    rad = Math.min(o.rad ?? r.r(0.07, 0.12), mn * 0.32);
  const sd = r() * 50,
    seed = r();
  const sk = r();
  const straps =
    o.straps ??
    (w > 1.0
      ? sk < 0.5
        ? [-w * 0.3, 0, w * 0.3]
        : [-w * 0.28, w * 0.28]
      : w > 0.55
        ? sk < 0.2
          ? [w * 0.1]
          : [-w * r.r(0.2, 0.32), w * r.r(0.2, 0.32)]
        : w > 0.3
          ? sk < 0.2
            ? []
            : sk < 0.35 && w > 0.42
              ? [-w * 0.25, w * 0.25]
              : [r.r(-0.08, 0.08)]
          : []);
  const girth = o.girth ?? ((h > 0.5 && r() < 0.7) || (h > 0.3 && w > 0.4 && r() < 0.4) ? [r.r(-0.04, 0.04)] : []);
  const sw = o.sw ?? (w > 0.6 ? 0.048 : 0.04);
  const res = g.lod ? 0.25 : o.res || (g.mid ? 0.11 : g.bagRes || 0.055);
  const pw = clamp(mn * 0.22, 0.05, 0.11);
  const skew = r.r(-0.015, 0.015),
    sag = r.r(-0.35, 0.35),
    taper = r.r(-0.05, 0.05),
    bow = r.r(0.01, 0.07);
  const slack = o.slack ?? (r() < 0.45 ? r.r(0.2, 0.5) : 0),
    lump = r.r(-0.4, 0.4);
  const lobe = (x, k, cuts) => {
    const hk = H[k],
      e = 1 - (x / hk) * (x / hk);
    if (!cuts.length) return Math.pow(e > 0 ? e : 0, 0.75);
    let a = -hk,
      b = hk;
    for (let i = 0; i < cuts.length; i++) {
      const c = cuts[i];
      if (c <= x) {
        if (c > a) a = c;
      } else if (c < b) b = c;
    }
    const t = clamp((x - a) / (b - a)),
      s = Math.sin(t * PI);
    return (0.35 + 0.65 * Math.sqrt(s)) * Math.sqrt(e > 0 ? e : 0);
  };
  const none = [],
    H0 = H[0],
    H1 = H[1],
    H2 = H[2],
    c0 = H0 - rad,
    c1 = H1 - rad,
    c2 = H2 - rad,
    ipw = 1 / pw,
    nA = Math.min(mn * 0.025, 0.009) * fill,
    bA = amp * 1.5;
  const surf = (p) => {
    const x = p[0],
      y = p[1],
      z = p[2];
    const qx = x < -c0 ? -c0 : x > c0 ? c0 : x,
      qy = y < -c1 ? -c1 : y > c1 ? c1 : y,
      qz = z < -c2 ? -c2 : z > c2 ? c2 : z;
    let nx = x - qx,
      ny = y - qy,
      nz2 = z - qz;
    const nl = 1 / (Math.sqrt(nx * nx + ny * ny + nz2 * nz2) || 1);
    nx *= nl;
    ny *= nl;
    nz2 *= nl;
    let pinch = 0,
      pinch2 = 0;
    for (let i = 0; i < straps.length; i++) {
      const q = (x - straps[i]) * ipw;
      if (q > -4 && q < 4) {
        const v = Math.exp(-q * q);
        if (v > pinch) pinch = v;
      }
    }
    for (let i = 0; i < girth.length; i++) {
      const q = (y - girth[i]) * ipw;
      if (q > -4 && q < 4) {
        const v = Math.exp(-q * q);
        if (v > pinch2) pinch2 = v;
      }
    }
    const ax = nx * nx,
      ay = ny * ny,
      az = nz2 * nz2;
    const lx = ay || az ? lobe(x, 0, straps) : 0,
      ly = ax || az ? lobe(y, 1, girth) : 0,
      lz = ax || ay ? lobe(z, 2, none) : 0;
    const bul = bA * (ax * ly * lz + ay * lx * lz + az * lx * ly * (1 + (sag * x) / H0));
    const nz = noise3(x * 3.5 + sd, y * 3.5, z * 3.5) * 0.7 + noise3(x * 8, y * 8 + sd, z * 8) * 0.3;
    let fold = 0;
    if (pinch) fold += pinch * (1 - pinch) * Math.sin(y * 38 + z * 30 + sd + nz * 3);
    if (pinch2) fold += pinch2 * (1 - pinch2) * Math.sin(x * 38 + z * 30 + sd + nz * 3);
    let disp = bul + nz * nA + fold * 0.008 - pinch * bite * (1 - ax) - pinch2 * bite * (1 - ay);
    if (o.flat !== false && nz2 < -0.5) disp *= 0.2;
    disp -= slack * pinch * bite * 1.5 * (1 - ax);
    const D = rad + disp;
    let px = qx + nx * D,
      py = qy + ny * D,
      pz = qz + nz2 * D;
    if (slack) {
      const s1 = (x - lump * H0 * 0.5) / H0,
        s2 = y / H1,
        e2 = Math.min(1, s1 * s1 * 0.6 + s2 * s2 * 0.6);
      pz = -H2 + (pz + H2) * (1 - slack * e2 * 0.8);
    }
    px += (skew * y) / H1;
    py *= 1 + (taper * x) / H0;
    const cx2 = (x / H0) * (x / H0),
      cy2 = (y / H1) * (y / H1);
    px *= 1 - bow * cy2;
    py *= 1 - bow * cx2;
    return {
      p: [px, py, pz],
      n: [nx, ny, nz2],
      c: clamp(pinch * 0.5 * (1 - ax) + pinch2 * 0.45 * (1 - ay) + (fold < 0 ? -fold : 0) * 0.5),
    };
  };
  const samples = (k, cuts) => {
    const n = clamp(Math.round((H[k] * 2) / res), g.lod ? 2 : g.mid ? 4 : 6, g.lod ? 3 : 16),
      out = [];
    for (let i = 0; i <= n; i++) {
      const e = (i / n) * 2 - 1;
      out.push(H[k] * Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.3));
    }
    if (g.fine)
      for (const c of cuts)
        for (const o2 of [-pw, 0, pw]) {
          const x = c + o2;
          if (!out.some((v) => Math.abs(v - x) < res * 0.45)) out.push(x);
        }
    return out.sort((a, b) => a - b);
  };
  const K = { by: [], bx: [] },
    lv0 = E.level(g, [0, 0, 0], Math.max(w, h) * 0.5);
  let lv = lv0;
  if (lv === 1 && !g.mid && w * h > 0.2) lv = 2;
  if (!lv && !g.lod && !g.mid && !E.OFF && E.farBag(g, w * h, mat)) lv = 1;
  if (lv === 1 && (g.mid || w * h < 0.1)) lv = 0;
  const smooth = !lv && !g.lod && !E.OFF && E.seen(g.world([0, 0, 0]), 0.5) < 1e8;
  const only = smooth && w * h > 0.05 ? [] : null;
  const v0 = g.nv,
    i0 = g.ni;
  let v1 = 0;
  const body = () => {
    const SM = lv ? null : [samples(0, straps), samples(1, girth), samples(2, none)];
    const faces = lv
      ? none
      : [
          [2, 1, 0, 1],
          [2, -1, 0, 1],
          [0, 1, 2, 1],
          [0, -1, 2, 1],
          [1, 1, 0, 2],
          [1, -1, 0, 2],
        ];
    for (const [a, s, i, j] of faces) {
      if (a === 2 && s < 0 && o.back === false) continue;
      if (only && !(a === 2 && s < 0)) {
        const nn = [0, 0, 0];
        nn[a] = s;
        if (E.facing(g, mul(nn, H[a]), nn, a === 2 ? -0.1 : 0.35)) {
          only.push([a, s, i, j]);
          continue;
        }
      }
      const du = [0, 0, 0],
        dv = [0, 0, 0];
      du[i] = 1;
      dv[j] = 1;
      const flip = cross(du, dv)[a] * s < 0;
      g.grid(
        mat,
        SM[i].length - 1,
        SM[j].length - 1,
        (ii, jj) => {
          const p = [0, 0, 0];
          p[a] = s * H[a];
          p[i] = SM[i][ii];
          p[j] = SM[j][jj];
          const q = surf(p);
          const ao = lerp(0.7, 1, sstep(-H[2], H[2] * 0.3, p[2]));
          return [...q.p, p[i] + H[i], p[j] + H[j], ao, q.c * 0.6];
        },
        { ew: H[i] * 2, eh: H[j] * 2, flip, seed },
      );
    }
    v1 = g.nv;
    if (smooth && !only) smoothNormals(g, v0, i0, 1);
    const on = (p, lift = 0.004) => {
      if (lv) return p;
      const q = surf(p);
      return madd(q.p, q.n, lift);
    };
    const loop = (ax, val) => {
      if (lv) return { pts: [X, Y], ns: [Z, Z] };
      const [i, j] = ax === 0 ? [1, 2] : [0, 2],
        pts = [],
        ns = [],
        per = [];
      const N = g.lod ? 3 : g.mid ? 4 : 8,
        corners = [
          [1, 1],
          [-1, 1],
          [-1, -1],
          [1, -1],
        ];
      for (let c = 0; c < 4; c++)
        for (let k = 0; k < N; k++) {
          if (o.back === false && c === 2) continue;
          const A = corners[c],
            B = corners[(c + 1) % 4],
            e = (k / N) * 2 - 1,
            t = (Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.3) + 1) / 2;
          const p = [0, 0, 0];
          p[ax] = val;
          p[i] = lerp(A[0], B[0], t) * H[i];
          p[j] = lerp(A[1], B[1], t) * H[j];
          per.push(p);
        }
      if (o.back !== false) per.push(per[0]);
      else {
        const p = [0, 0, 0];
        p[ax] = val;
        p[i] = -H[i];
        p[j] = -H[j];
        per.push(p);
      }
      for (const p of per) {
        const q = surf(p);
        pts.push(madd(q.p, q.n, 0.007));
        ns.push(q.n);
      }
      return { pts, ns };
    };
    for (const sx of straps) {
      const L = loop(0, sx);
      g.strap(web, L.pts, sw, (i) => L.ns[i], 0.004, { both: false });
      K.wseed = g.seed;
      if (g.fine) {
        const by = -h * r.r(0.18, 0.3);
        K.by.push(by);
        const p = on([sx, by, H[2]], 0.008);
        g.at(M(T(p), RZ(PI / 2)), () => buckle(g, sw));
      }
    }
    for (const sy of girth) {
      const L = loop(1, sy);
      g.strap(
        web,
        L.pts.map((p, i) => madd(p, L.ns[i], 0.004)),
        sw,
        (i) => L.ns[i],
        0.004,
        { both: false },
      );
      if (g.fine) {
        const bx = w * r.r(0.08, 0.14);
        K.bx.push(bx);
        const p = on([bx, sy, H[2]], 0.012);
        g.at(T(p), () => buckle(g, sw));
      }
    }
    if (o.ties && g.fine)
      for (const sx of straps)
        for (const sy of girth) {
          const p = on([sx, sy, H[2]], 0.016);
          g.at(M(T(p), RX(PI / 2)), () => g.torus('mach', 0.03, 0.005, 12, 5));
        }
    if (!g.hi) return;
    if (o.zip !== false && !g.mid) {
      const zz = H[2] - Math.min(rad + 0.01, d * 0.3),
        pts = [],
        ns = [],
        N = 6,
        corners = [
          [1, 1],
          [-1, 1],
          [-1, -1],
          [1, -1],
        ];
      for (let c = 0; c <= 16 + 8; c++) {
        const k = c % 24,
          cc = Math.floor(k / N),
          A = corners[cc],
          B = corners[(cc + 1) % 4],
          e = ((k % N) / N) * 2 - 1,
          t = (Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.4) + 1) / 2;
        if (lv) {
          pts.push(X, Y);
          break;
        }
        const q = surf([lerp(A[0], B[0], t) * H[0], lerp(A[1], B[1], t) * H[1], zz]);
        pts.push(madd(q.p, q.n, 0.005));
        ns.push(q.n);
      }
      g.strap('webG', pts, 0.02, (i) => ns[i], 0.002, { both: false });
      const zp = on([H[0] * 0.45, H[1], zz], 0.01);
      g.box('mach', 0.02, 0.008, 0.014, ...zp, 0);
      g.box(o.pull || 'webD', 0.018, 0.004, 0.06, zp[0], zp[1] + 0.005, zp[2] + 0.03, 0);
    }
    if (o.handle ?? (w > 0.3 && r() < 0.75)) {
      const hy = h * (girth.length ? 0.24 : r.r(0.12, 0.28)),
        hw = Math.min(0.1, w * (straps.length > 1 ? 0.16 : 0.24));
      K.handle = { hy, hw };
      const a = on([-hw, hy, H[2]], 0.004),
        b = on([hw, hy, H[2]], 0.004),
        P = [];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8,
          x = lerp(-hw, hw, t),
          base = on([x, hy, H[2]], 0.006);
        P.push([base[0], hy - Math.sin(t * PI) * 0.012, base[2] + Math.sin(t * PI) ** 0.8 * 0.04]);
      }
      g.strap(o.hweb || web, P, 0.032, Z, 0.005);
      if (g.fine) for (const p of [a, b]) g.box(o.hweb || web, 0.045, 0.045, 0.008, p[0], p[1], p[2], 0);
    }
    if (o.card !== false && w > 0.25 && h > 0.18 && r() < 0.85) {
      const cw = Math.min(r.r(0.12, 0.2), w * (straps.length === 1 ? 0.28 : 0.32)),
        cx = straps.length === 1 ? (r() < 0.5 ? -1 : 1) * w * 0.25 : straps.length ? 0 : w * r.r(-0.15, 0.15),
        cy = -h * (girth.length ? 0.24 : 0.17),
        ch = cw / 1.6;
      const R = RECTS[o.key || invKey(r)];
      K.card = { cx, cy, cw, ch, R };
      g.grid('label', 3, 2, (i, j) => {
        const p = on([cx + (i / 3 - 0.5) * cw, cy + (j / 2 - 0.5) * ch, H[2]], 0.007);
        return [...p, lerp(R.u0, R.u1, i / 3), lerp(R.v1, R.v0, j / 2)];
      });
    }
    if ((K.velcro = o.velcro ?? r() < 0.4))
      for (const s of [-1, 1]) {
        const p = on([s * w * 0.37, h * 0.28, H[2]], 0.003);
        g.box('velcro', 0.04, 0.04, 0.008, ...p, 0);
      }
    if (g.fine && straps.length && r() < 0.3) {
      const p = on([straps[0], -h * 0.24, H[2]], 0.012),
        a = r.r(-1, 1);
      K.tail = { a };
      g.strap(web, [p, add(p, [a * 0.04, -0.05, 0.02]), add(p, [a * 0.09, -0.1, 0.025])], sw * 0.9, Z, 0.003);
    }
  };
  if (!lv) {
    body();
    if (only) {
      const v2 = g.nv;
      if (only.length)
        E.priv(g, () =>
          makeBag(g, { ...K, only, w, h, d, o, mat, web, H, rad, amp, straps, girth, sw, sd, seed, surf, lv: 1, pw }),
        );
      smoothSplit(g, v0, v1, v2);
    }
    return;
  }
  g.eqMute = true;
  E.drop(g, body);
  g.eqMute = false;
  if (g.mid) {
    for (let i = 0; i < straps.length; i++) K.by.push(-h * E.rnd.r(0.18, 0.3));
    for (let i = 0; i < girth.length; i++) K.bx.push(w * E.rnd.r(0.08, 0.14));
  }
  E.priv(g, () => makeBag(g, { ...K, w, h, d, o, mat, web, H, rad, amp, straps, girth, sw, sd, seed, surf, lv, pw }));
}

export function locker(g, w, h, d, o = {}) {
  const r = o.r || g.r,
    mat = o.mat || 'panel',
    kind = o.kind ?? r.i(4);
  g.box(o.body || 'grey', w, h, d - 0.02, 0, 0, -d / 2 - 0.01, 0.006);
  const doors = o.doors || (h > 0.7 ? 2 : 1),
    gap = 0.006,
    dh = (h - gap * (doors + 1)) / doors;
  const lv = E.level(g, [0, 0, 0], Math.max(w, h) * 0.6);
  for (let k = 0; k < doors; k++) {
    const y = -h / 2 + gap + dh * (k + 0.5) + gap * k;
    g.box(mat, w - gap * 2, dh, 0.02, 0, y, -0.01, 0.004);
    if (!g.hi) continue;
    const nl = w > 0.5 ? 2 : 1;
    for (let i = 0; i < nl; i++) {
      const x = nl === 1 ? w * 0.3 : (i ? 1 : -1) * w * 0.32,
        ly = y + dh * 0.5 - 0.07;
      E.swap(
        g,
        lv,
        () => {
          g.box('dark', 0.05, 0.08, 0.004, x, ly, 0.001, 0);
          g.box('mach', 0.036, 0.06, 0.012, x, ly, 0.006, 0.003);
          g.box('dark', 0.02, 0.006, 0.004, x, ly + 0.015, 0.013, 0);
        },
        () => E.paddleLatch(g, x, ly, 0, lv),
      );
    }
    if (kind === 0) {
      const hy = y - dh * 0.15;
      E.swap(
        g,
        lv,
        () =>
          g.pipe(
            'anod',
            [
              [-0.07, hy, 0],
              [-0.07, hy, 0.035],
              [0.07, hy, 0.035],
              [0.07, hy, 0],
            ],
            0.008,
            0.015,
            8,
          ),
        () => E.pull(g, 'anod', [-0.07, hy], [0.07, hy], 0.035, 0.008, lv),
      );
    } else if (kind === 1)
      E.swap(
        g,
        lv,
        () => g.box('vent', w * 0.5, Math.min(0.14, dh * 0.35), 0.004, 0, y - dh * 0.18, 0.002, 0),
        () => E.grille(g, w * 0.5, Math.min(0.14, dh * 0.35), 0, y - dh * 0.18, 0, lv, 'grey'),
      );
    else if (kind === 2)
      E.swap(
        g,
        lv,
        () => {
          g.box('dark', 0.14, 0.04, 0.004, 0, y - dh * 0.2, 0.001, 0);
          g.box('mach', 0.12, 0.012, 0.012, 0, y - dh * 0.2 + 0.01, 0.006, 0.002);
        },
        () => {
          const hy = y - dh * 0.2;
          E.flat(g, 'dark', 0.14, 0.04, 0, hy, 0.001);
          E.bezel(g, 'mach', 0.14, 0.04, 0, hy, 0, 0.007, 0.005, 0.0015);
          E.rod(g, 'mach', [-0.065, hy + 0.01, 0.007], [0.065, hy + 0.01, 0.007], 0.006, 8);
          for (const s of [-1, 1]) E.blk(g, 'machD', 0.012, 0.016, 0.01, s * 0.062, hy + 0.01, 0);
        },
      );
    else {
      for (let i = 0; i < 3; i++)
        E.swap(
          g,
          lv,
          () => g.box('velcro', 0.05, 0.05, 0.003, (i - 1) * 0.12, y - dh * 0.22, 0.0015, 0),
          () => E.blk(g, 'velcro', 0.05, 0.05, 0.003, (i - 1) * 0.12, y - dh * 0.22, 0, 0.0015),
        );
    }
    const lx = nl === 1 ? -w * 0.12 : 0,
      ly = y + dh * 0.5 - 0.08,
      lw = Math.min(0.13, w * 0.3);
    label(g, o.key || (kind === 1 ? 'data' : invKey(r)), lx, ly, 0.0015, lw);
    if (g.fine)
      for (const s of [-1, 1])
        E.swap(
          g,
          lv,
          () => g.c('mach', 'x', 0.006, 0.06, s * w * 0.3, y - dh / 2 + 0.004, 0.002, 8),
          () => E.hinge(g, s * w * 0.3, y - dh / 2 + 0.004, 0, 0.07, lv),
        );
    E.extra(g, lv, () => {
      if (g.eqWasMid) for (const s of [-1, 1]) E.hinge(g, s * w * 0.3, y - dh / 2 + 0.004, 0, 0.07, lv);
      E.bezel(g, 'anod', lw, lw / 1.6, lx, ly, 0, 0.005, 0.003);
      if (lv > 1 && dh > 0.3) E.bezel(g, mat, w - 0.07, dh - 0.07, 0, y, 0, 0.008, 0.0025, 0.002);
    });
    if (!lv && E.farSeen(g)) E.priv(g, () => E.rim(g, mat, w - gap * 2, dh, 0, y, 0, 0.016, 0.006));
  }
}

export function unit(g, w, h, d, o = {}) {
  if (GR.on(g)) return GR.wrap(g, 'unit', [0, 0, 0], Math.max(w, h) / 2, () => unit(g, w, h, d, o), { w, h, d });
  const r = o.r || g.r,
    mat = o.mat || r.pick(['panelG', 'darkG', 'panel', 'anod', 'grey']);
  g.box(o.body || 'darkG', w - 0.01, h - 0.01, d, 0, 0, -d / 2 - 0.015, 0.004);
  g.box(mat === 'mach' ? E.opt(g, 'milled', mat) : mat, w, h, 0.015, 0, 0, -0.0075, 0.003);
  if (!g.hi) return;
  const lv = E.level(g, [0, 0, 0], Math.max(w, h) * 0.6);
  if (lv && g.mid) E.priv(g, () => E.screws4(g, w - 0.03, h - 0.03, 0, 0.005, 'mach', lv));
  else if (lv) {
    E.drop(g, () => {
      g.eqMute = true;
      bolts4(g, w - 0.03, h - 0.03, 0, 0.005);
      g.eqMute = false;
    });
    E.priv(g, () => {
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          lv > 1
            ? E.qturn(g, (a * (w - 0.03)) / 2, (b * (h - 0.03)) / 2, 0, 0.0075)
            : E.screw(g, (a * (w - 0.03)) / 2, (b * (h - 0.03)) / 2, 0, 0.005, 'mach', 1);
    });
  } else bolts4(g, w - 0.03, h - 0.03, 0, 0.005);
  const far = !lv && E.farSeen(g, [0, 0, 0], 0.3);
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.04),
      hh = Math.min(0.06, h * 0.3);
    E.swap(
      g,
      lv || far,
      () =>
        g.pipe(
          'mach',
          [
            [x, -hh, 0],
            [x, -hh, 0.04],
            [x, hh, 0.04],
            [x, hh, 0],
          ],
          0.006,
          0.012,
          8,
        ),
      () => {
        if (lv) E.pull(g, 'mach', [x, -hh], [x, hh], 0.04, 0.006, lv);
      },
    );
  }
  const kind = o.kind ?? r.i(4),
    iw = w - 0.14;
  const dark = ['darkG', 'panelS', 'machD', 'panelD'].includes(g.remap?.[mat] || mat);
  if (far) E.priv(g, () => E.farUnit(g, w, h, kind, iw, mat, dark));
  if (kind === 0) {
    const n = Math.max(2, Math.floor(iw / 0.06));
    for (let i = 0; i < n; i++) {
      const x = -iw / 2 + ((i + 0.5) * iw) / n,
        rr = r.r(0.012, 0.02),
        cy = -h * 0.1;
      if (!lv) conn(g, x, cy, 0, rr);
      else {
        g.eqMute = true;
        E.drop(g, () => conn(g, x, cy, 0, rr));
        g.eqMute = false;
      }
      const wired = o.cables !== false && r() < 0.6;
      if (lv)
        E.priv(g, () => {
          E.connector(g, x, cy, 0, rr, lv, { capped: !wired });
          if (lv > 1) E.flat(g, dark ? 'greyL' : 'dark', 0.022, 0.006, x, cy + rr * 1.3 + 0.01, 0.0008);
        });
      if (wired) {
        const c = r.pick(['cable', 'cableG', 'cableW', 'cable']),
          path = bez([x, cy, 0.05], [x, cy, 0.16], [x + 0.05, -h / 2 - 0.05, 0.12], [x + 0.08, -h / 2 - 0.02, 0.03], 8);
        E.swap(
          g,
          lv,
          () => g.tube(c, path, rr * 0.5, 6),
          (s) => {
            const P2 = bez(
              [x, cy, 0.06],
              [x, cy, 0.16],
              [x + 0.05, -h / 2 - 0.05, 0.12],
              [x + 0.08, -h / 2 - 0.02, 0.03],
              12,
            );
            if (lv > 1 && rr > 0.015) E.jumper(g, c, P2, rr * 0.55, 1, s);
            else E.wire(g, c, P2, rr * 0.5, lv > 1 ? 8 : 6, { seed: s });
            if (lv > 1) E.wire(g, 'plastic', P2.slice(2, 4), rr * 0.58, 8); // marker sleeve
          },
        );
      }
    }
    for (let i = 0; i < 4; i++) {
      const m = i === 3 && r() < 0.5 ? 'ledA' : 'ledG',
        x = -iw / 2 + 0.02 + i * 0.02;
      E.swap(
        g,
        lv,
        () => g.box(m, 0.008, 0.008, 0.004, x, h * 0.28, 0.002, 0),
        () => E.lamp(g, m, x, h * 0.28, 0, 0.0045, lv),
      );
    }
    label(g, 'data', iw / 2 - 0.06, h * 0.25, 0.001, 0.09);
  } else if (kind === 1) {
    const sw = Math.min(iw, h * 1.6);
    label(g, 'sw', 0, 0, 0.001, sw);
    const sh = sw / 2,
      s = clamp(sw / 0.3, 0.55, 1.25);
    E.extra(g, lv, () => E.bezel(g, 'anod', sw, sh, 0, 0, 0, 0.01, 0.008, 0.003));
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 6; i++) {
        const x = -sw / 2 + ((36 + i * 62) / 384) * sw,
          y = sh / 2 - ((50 + j * 62) / 192) * sh;
        if (g.mid) {
          E.swap(
            g,
            lv,
            () => g.box('chrome', 0.006, 0.006, 0.02, x, y, 0.01, 0),
            () => E.toggle(g, x, y, 0.001, E.rnd() < 0.7 ? 1 : -1, s, 1, lv > 1),
          );
          continue;
        }
        let up = 1;
        E.swap(
          g,
          lv,
          () => {
            g.c('mach', 'z', 0.006, 0.006, x, y, 0.003, 8);
            up = r() < 0.7 ? 1 : -1;
            g.rod('chrome', [x, y, 0.005], [x, y + up * 0.008, 0.022], 0.0025, 5);
          },
          () => E.toggle(g, x, y, 0.001, up, s, lv, true),
        );
      }
  } else if (kind === 2) {
    E.swap(
      g,
      lv,
      () => g.box('vent', iw * 0.6, h * 0.6, 0.004, -iw * 0.15, 0, 0.002, 0),
      () => E.grille(g, iw * 0.6, h * 0.6, -iw * 0.15, 0, 0, lv, dark ? 'machD' : 'anod'),
    );
    E.swap(
      g,
      lv,
      () => g.c('plasticD', 'z', 0.02, 0.02, iw * 0.35, h * 0.1, 0.01, 16),
      () => E.knob(g, iw * 0.35, h * 0.1, 0, 0.023, 0.024, 'plasticD', lv),
    );
    E.swap(
      g,
      lv,
      () => g.box('red', 0.03, 0.04, 0.015, iw * 0.35, -h * 0.22, 0.008, 0.003),
      () => E.guardCover(g, iw * 0.35, -h * 0.22, 0, 0.034, 0.046, 0.022, 'red', lv),
    );
    E.swap(
      g,
      lv,
      () => g.box('ledG', 0.01, 0.01, 0.004, iw * 0.35, h * 0.32, 0.002, 0),
      () => E.lamp(g, 'ledG', iw * 0.35, h * 0.32, 0, 0.0055, lv),
    );
  } else {
    const sw = Math.min(iw * 0.8, h * 1.2);
    g.box('plasticD', sw + 0.03, sw / 1.6 + 0.03, 0.012, 0, 0, 0.006, 0.004);
    label(g, r() < 0.5 ? 'scr0' : 'scr1', 0, 0, 0.0125, sw);
    E.extra(g, lv, () => {
      E.bezel(g, 'machD', sw, sw / 1.6, 0, 0, 0.012, 0.013, 0.008, 0.003);
      if (lv > 1) E.screws4(g, sw + 0.013, sw / 1.6 + 0.013, 0.02, 0.003, 'mach', 1);
    });
    for (let i = 0; i < 4; i++) {
      const m = i ? 'plasticG' : 'ledA';
      E.swap(
        g,
        lv,
        () => g.box(m, 0.015, 0.012, 0.008, sw / 2 + 0.035, (i - 1.5) * 0.025, 0.004, 0.002),
        () => E.button(g, m, 0.015, 0.012, sw / 2 + 0.035, (i - 1.5) * 0.025, 0),
      );
    }
  }
}
export function conn(g, x, y, z, r = 0.016) {
  if (GR.on(g)) return GR.wrap(g, 'conn', [x, y, z], 0.1, () => conn(g, x, y, z, r), { x, y, z, r });
  const lv = E.level(g, [x, y, z], 0.1);
  E.swap(
    g,
    lv,
    () =>
      g.at(M(T(x, y, z), RX(PI / 2)), () => {
        g.box('mach', r * 2.6, 0.004, r * 2.6, 0, 0.002, 0, 0);
        if (g.mid) {
          g.cyl('machD', r, 0, 0.05, 10, { ch: 0 });
          return;
        }
        g.cyl('mach', r, 0, 0.025, 12, { ch: 0 });
        g.cyl('machD', r * 1.15, 0.02, 0.04, 12, { ch: 0 });
        g.cyl('rubber', r * 0.8, 0.04, 0.06, 10, { r1: r * 0.55, ch: 0 });
      }),
    () => E.connector(g, x, y, z, r, lv),
  );
}

export function hardCase(g, w, h, d, mat = 'plasticD', o = {}) {
  g.box(mat, w, h, d, 0, 0, 0, 0.02);
  g.box(mat, w + 0.012, h + 0.012, 0.03, 0, 0, d * 0.15, 0.006);
  if (!g.hi) return;
  const lv = E.level(g, [0, 0, 0], Math.max(w, h) * 0.6);
  for (let i = -1; i <= 1; i += 2) {
    g.box(mat, 0.03, h * 0.8, 0.012, i * w * 0.3, 0, d / 2 + 0.004, 0.004);
    E.swap(
      g,
      lv,
      () => g.box(o.latch || 'plasticG', 0.04, 0.02, 0.07, i * w * 0.28, h / 2 + 0.008, d * 0.15, 0.004),
      () =>
        g.at(M(T(i * w * 0.28, h / 2 + 0.004, d * 0.15), RX(-PI / 2)), () =>
          E.drawLatch(g, 0, 0, 0, 1, o.latch || 'plasticG', lv),
        ),
    );
  }
  g.pipe(
    'rubber',
    [
      [-0.07, h / 2, -0.02],
      [-0.07, h / 2 + 0.035, -0.02],
      [0.07, h / 2 + 0.035, -0.02],
      [0.07, h / 2, -0.02],
    ],
    0.011,
    0.02,
    8,
  );
  const lw = Math.min(0.14, w * 0.35);
  label(g, o.key || 'data', 0, 0, d / 2 + 0.001, lw);
  E.extra(g, lv, () => {
    E.bezel(g, mat, lw, lw / 1.6, 0, 0, d / 2, 0.006, 0.004, 0.0015);
    g.box('rubber', w + 0.014, h + 0.014, 0.004, 0, 0, d * 0.15, 0);
    for (const s of [-1, 1]) {
      g.box(mat, 0.03, 0.02, 0.035, s * 0.07, h / 2 + 0.006, -0.02, 0.004);
      g.at(M(T(s * (w / 2 + 0.004), 0, d * 0.15), RY((s * PI) / 2), RZ((s * PI) / 2)), () =>
        E.drawLatch(g, 0, 0, 0, 1, o.latch || 'plasticG', lv),
      );
      if (lv > 1)
        for (const t of [-1, 1])
          E.blk(g, 'rubber', 0.04, 0.04, 0.006, s * (w / 2 - 0.035), t * (h / 2 - 0.035), d / 2 - 0.001, 0.003);
    }
  });
}

export function bottle(g, r, L, mat = 'white', o = {}) {
  const P = [[0, 0]],
    n = 6,
    dome = r * 0.75;
  for (let i = 1; i <= n; i++) {
    const a = ((i / n) * PI) / 2;
    P.push([r * Math.sin(a), dome * (1 - Math.cos(a))]);
  }
  for (let i = 0; i <= n; i++) {
    const a = (((i / n) * PI) / 2) * 0.88;
    P.push([r * Math.cos(a), L - dome + dome * Math.sin(a)]);
  }
  P.push([r * 0.2, L + 0.01], [0, L + 0.01]);
  g.lathe(mat, P, 28, { crease: 0.8, noEdge: true });
  if (o.band) g.cyl(o.band, r * 1.004, L * 0.68, L * 0.76, 28, { caps: false, ch: 0 });
  g.cyl('mach', r * 0.2, L, L + 0.04, 12);
  g.box('brass', 0.045, 0.05, 0.045, 0, L + 0.065, 0, 0.005);
  g.cyl('mach', 0.008, L + 0.09, L + 0.12, 8);
  const lv = E.level(g, [0, L / 2, 0], L / 2);
  E.swap(
    g,
    lv,
    () => g.cyl(o.knob || 'plasticD', 0.03, L + 0.12, L + 0.135, 12),
    () =>
      g.at(M(T(0, L + 0.12, 0), RX(-PI / 2)), () => {
        E.knurl(g, o.knob || 'plasticD', 0.031, 0, 0.014, 8, 0.006);
        E.rev(
          g,
          o.knob || 'plasticD',
          [
            [0.03, 0.014],
            [0, 0.015],
          ],
          12,
        );
        E.rev(
          g,
          o.knob || 'plasticD',
          [
            [0, 0],
            [0.03, 0],
          ],
          12,
        );
        E.prism(g, 'mach', 0.008, 0.015, 0.02, 6);
      }),
  );
  g.c('brass', 'x', 0.012, 0.06, 0.05, L + 0.065, 0, 8);
  if (g.hi && o.gauge !== false)
    g.at(M(T(-0.01, L + 0.07, 0.025), RX(PI / 2)), () => {
      g.cyl('mach', 0.006, 0, 0.02, 6);
      g.cyl('chrome', 0.026, 0.02, 0.04, 20);
    });
  if (g.hi && o.gauge !== false)
    g.at(T(-0.01, L + 0.07, 0.0655), () => {
      disc(g, 'gauge', 0.022);
      E.extra(g, lv, () => E.gaugeRim(g, 0.022, 0, lv));
    });
  E.extra(g, lv, () => {
    g.cyl('mach', r * 0.26, L + 0.012, L + 0.03, 6, { exact: true, ch: 0 });
    g.at(M(T(0.06, L + 0.065, 0), RY(PI / 2)), () => E.prism(g, 'brass', 0.017, 0, 0.014, 6));
  });
  for (const t of o.clamps || [0.3, 0.6]) {
    g.cyl('steel', r + 0.004, L * t - 0.015, L * t + 0.015, 28, { caps: false, ch: 0 });
    E.swap(
      g,
      lv,
      () => g.box('steel', 0.03, 0.04, 0.03, 0, L * t, r + 0.012, 0.004),
      () => g.at(M(T(0, L * t, r + 0.004), RZ(PI / 2)), () => E.drawLatch(g, 0, 0, 0, 0.9, 'steel', lv)),
    );
    E.extra(g, lv, () =>
      g.lathe(
        'rubber',
        [
          [r, L * t - 0.02],
          [r + 0.002, L * t - 0.02],
          [r + 0.002, L * t + 0.02],
          [r, L * t + 0.02],
        ],
        28,
        { exact: true },
      ),
    );
    if (o.mount) g.box('anod', r * 1.6, 0.04, o.mount, 0, L * t, -r - o.mount / 2 + 0.01, 0.004);
  }
}
export function disc(g, key, r) {
  const R = RECTS[key];
  g.use('label', 0, 0);
  const cu = (R.u0 + R.u1) / 2,
    cv = (R.v0 + R.v1) / 2,
    s = (R.u1 - R.u0) / 2;
  const c = g.v(0, 0, 0, 0, 0, 1, cu, cv, 1, 0, 0);
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * TAU;
    g.v(Math.cos(a) * r, Math.sin(a) * r, 0, 0, 0, 1, cu + Math.cos(a) * s, cv - Math.sin(a) * s, 1, 0, 0);
  }
  for (let i = 0; i < 16; i++) g.tri(c, c + 1 + i, c + 2 + i);
}

export function cables(g, path, up, o = {}) {
  if (GR.on(g)) return GR.wrap(g, 'cables', path[path.length >> 1], 0.6, () => cables(g, path, up, o), { path });
  const r = o.r || g.r,
    n = o.n || 5,
    rad = o.rad || 0.008,
    mats = o.mats || ['cable', 'cable', 'cableG', 'cableW', 'cable', 'braidW'];
  const P = o.raw ? path : spline(path, g.lod ? 2 : o.sub || 6);
  if (g.lod) {
    g.tube('cable', P, rad * 2.5, 6);
    return;
  }
  const fr = P.map((p, i) => {
    const t = norm(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]));
    let u = typeof up === 'function' ? up(p) : up;
    const s = norm(cross(t, u));
    return { t, s, u: cross(s, t) };
  });
  const cols = Math.ceil(Math.sqrt(n * 1.6));
  let lv = 0;
  for (let i = 0; i < P.length; i += Math.max(1, P.length >> 4)) lv = Math.max(lv, E.level(g, P[i], 0.3));
  lv = Math.max(lv, E.level(g, P[P.length - 1], 0.3));
  if (lv < 2) lv = 0;
  const list = [],
    nv = g.nv,
    ni = g.ni;
  for (let k = 0; k < n; k++) {
    const rr = rad * r.r(0.6, 1.4),
      cx = ((k % cols) - (cols - 1) / 2) * rad * 2.1,
      cy = Math.floor(k / cols) * rad * 1.9 + rad,
      ph = r() * 6;
    const cm = r.pick(mats);
    list.push({ r: rr, m: cm });
    if (lv) g.seed = g.r();
    else
      g.tube(
        cm,
        P.map((p, i) =>
          madd(
            madd(p, fr[i].s, cx + Math.sin(i * 0.7 + ph) * rad * 0.3),
            fr[i].u,
            cy + Math.cos(i * 0.5 + ph) * rad * 0.3,
          ),
        ),
        rr,
        6,
        { caps: false },
      );
    list[k].seed = g.seed;
  }
  let acc = 0;
  const every = o.every || 0.4,
    W = cols * rad * 2.1 + 0.01,
    Hh = Math.ceil(n / cols) * rad * 1.9 + 0.012;
  const clamps = [];
  let run = 0;
  for (let i = 1; i < P.length - 1; i++) {
    acc += dist(P[i], P[i - 1]);
    run += dist(P[i], P[i - 1]);
    if (acc < every) continue;
    acc = 0;
    clamps.push(run);
    if (lv) {
      g.r();
      g.r();
      g.seed = g.r();
      continue;
    }
    g.at(basis(fr[i].t, fr[i].u, fr[i].s, P[i]), () => {
      g.box(o.clamp || 'anod', 0.02, 0.004, W + 0.03, 0, 0, 0, 0);
      g.box('rubberG', 0.018, Hh, W, 0, Hh / 2, 0, 0.006);
      g.box(o.clamp || 'anod', 0.022, 0.004, W, 0, Hh, 0, 0);
    });
  }
  if (lv) {
    g.nv = nv;
    g.ni = ni;
    E.priv(g, () =>
      E.harness(g, P, up, {
        n,
        rad,
        mats,
        every,
        clampMat: o.clamp || 'anod',
        list,
        clamps,
        lvAt: (p) => E.level(g, p, 0.3),
      }),
    );
  }
}

export function line(g, pts, r, mat = 'steel', o = {}) {
  g.pipe(mat, pts, r, o.bend || r * 4, r > 0.03 ? 14 : 10);
  if (!g.hi) return;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1],
      L = dist(a, b),
      d = norm(sub(b, a));
    for (let s = 0.3; s < L - 0.2; s += o.every || 0.8) {
      const p = madd(a, d, s),
        lv = E.level(g, p, 0.1);
      E.swap(
        g,
        lv,
        () => g.rod('anod', madd(p, d, -0.012), madd(p, d, 0.012), r * 1.35, 12),
        () => g.at(frameY(d, p), () => E.pipeClamp(g, r, lv)),
      );
      if (o.down)
        g.rod('anod', p, madd(p, typeof o.down === 'function' ? o.down(p) : o.down, o.stand || 0.06), 0.006, 6);
    }
    if (L > 1.2) {
      const p = lerp3(a, b, 0.5);
      const lv = E.level(g, p, 0.1);
      E.swap(
        g,
        lv,
        () => g.rod(o.fit || 'mach', madd(p, d, -0.03), madd(p, d, 0.03), r * 1.5, 6, { exact: true }),
        () => g.at(frameY(d, p), () => E.union(g, r, o.fit || 'mach', lv)),
      );
      if (o.band) g.rod(o.band, madd(p, d, 0.1), madd(p, d, 0.16), r * 1.04, 12, { caps: false });
    }
  }
}
export function valve(g, p, d, up, r = 0.02, mat = 'red') {
  if (GR.on(g)) return GR.wrap(g, 'valve', p, 0.1, () => valve(g, p, d, up, r, mat), { p, d, up, r, mat });
  g.at(frameX(d, up, p), () => {
    g.ball('mach', [0, 0, 0], r * 1.7, 14);
    g.c('mach', 'x', r * 1.4, r * 5, 0, 0, 0, 6, { exact: true });
    g.cyl('mach', r * 0.5, 0, r * 3, 8);
    const lv = E.level(g, [0, 0, 0], 0.1);
    E.swap(
      g,
      lv,
      () => g.box(mat, r * 5, r * 0.6, r * 1.1, r * 1.8, r * 3, 0, 0.003),
      () => {
        g.cyl('mach', r * 0.85, r * 1.5, r * 2.2, 6, { exact: true, ch: 0 });
        g.cyl('machD', r * 1.2, r * 2.5, r * 2.65, 12, { ch: 0 });
        g.at(M(T(0, r * 3, 0), RX(-PI / 2)), () => {
          g.plate(
            mat,
            [
              [-r * 0.7, -r * 0.5],
              [r * 4.3, -r * 0.4],
              [r * 4.3, r * 0.4],
              [-r * 0.7, r * 0.5],
            ],
            -r * 0.25,
            r * 0.25,
            0.002,
          );
          g.plate(mat, rrect(r * 2.0, r * 1.2, r * 0.5, 3, r * 3.4, 0), -r * 0.4, r * 0.4, 0.003);
          E.prism(g, 'mach', r * 0.4, r * 0.25, r * 0.55, 6);
        });
        for (const s of [-1, 1])
          g.at(M(T(s * r * 2.5, 0, 0), RY((s * PI) / 2)), () =>
            E.rev(
              g,
              'mach',
              [
                [r * 1.25, 0],
                [r * 1.25, r * 0.5],
                [r, r * 0.7],
              ],
              12,
            ),
          );
      },
    );
  });
}

export function net(g, w, h, bulge = 0.08, o = {}) {
  const pitch = o.pitch || 0.15,
    nx = Math.max(2, Math.round(w / pitch)),
    ny = Math.max(2, Math.round(h / pitch)),
    mat = o.mat || 'webT',
    sw = o.sw || 0.025;
  const f = (u, v) => [
    (u - 0.5) * w,
    (v - 0.5) * h,
    bulge * Math.pow(Math.sin(u * PI) * Math.sin(v * PI), 0.6) + (o.z || 0),
  ];
  const N = g.lod ? 4 : g.mid ? 6 : 10,
    lv = E.level(g, [0, 0, 0], Math.max(w, h) / 2);
  if (lv) {
    const M2 = 16;
    for (let i = 0; i <= nx; i++)
      E.swap(
        g,
        1,
        () =>
          g.strap(
            mat,
            Array.from({ length: N + 1 }, (_, k) => f(i / nx, k / N)),
            i % nx ? sw : sw * 1.5,
            Z,
            0.003,
          ),
        (s) =>
          E.webbing(
            g,
            mat,
            Array.from({ length: M2 + 1 }, (_, k) => f(i / nx, k / M2)),
            i % nx ? sw : sw * 1.5,
            Z,
            0.004,
            { lv: 1, both: true, seed: s },
          ),
      );
    for (let j = 0; j <= ny; j++)
      E.swap(
        g,
        1,
        () =>
          g.strap(
            mat,
            Array.from({ length: N + 1 }, (_, k) => add(f(k / N, j / ny), [0, 0, 0.004])),
            j % ny ? sw : sw * 1.5,
            Z,
            0.003,
          ),
        (s) =>
          E.webbing(
            g,
            mat,
            Array.from({ length: M2 + 1 }, (_, k) => add(f(k / M2, j / ny), [0, 0, 0.005])),
            j % ny ? sw : sw * 1.5,
            Z,
            0.004,
            { lv: 1, both: true, seed: s },
          ),
      );
    for (const a of [0, 1])
      for (const b of [0, 0.5, 1]) {
        const p = f(a, b);
        E.swap(
          g,
          1,
          () => g.box('mach', 0.04, 0.05, 0.012, p[0], p[1], p[2], 0.003),
          () => g.at(M(T(p), RZ(a ? 0 : PI)), () => E.endFit(g, 0.035, lv)),
        );
      }
    return;
  }
  for (let i = 0; i <= nx; i++)
    g.strap(
      mat,
      Array.from({ length: N + 1 }, (_, k) => f(i / nx, k / N)),
      i % nx ? sw : sw * 1.5,
      Z,
      0.003,
    );
  for (let j = 0; j <= ny; j++)
    g.strap(
      mat,
      Array.from({ length: N + 1 }, (_, k) => add(f(k / N, j / ny), [0, 0, 0.004])),
      j % ny ? sw : sw * 1.5,
      Z,
      0.003,
    );
  if (g.hi)
    for (const a of [0, 1])
      for (const b of [0, 0.5, 1]) {
        const p = f(a, b);
        g.box('mach', 0.04, 0.05, 0.012, p[0], p[1], p[2], 0.003);
      }
}

export function workLight(g, w = 0.5, o = {}) {
  const h = o.h || 0.09;
  g.box(o.mat || 'darkG', w + 0.04, h + 0.04, 0.05, 0, 0, 0.025, 0.008);
  g.box(o.lamp || 'lamp', w, h, 0.006, 0, 0, 0.051, 0);
  if (g.hi) {
    for (let i = 1; i < 4; i++) g.box('darkG', 0.008, h, 0.008, -w / 2 + (i * w) / 4, 0, 0.055, 0);
    for (const s of [-1, 1]) g.box('anod', 0.03, h + 0.07, 0.03, s * (w / 2 - 0.05), 0, 0.0, 0.004);
  }
  const lv = E.level(g);
  E.extra(g, lv, () => {
    E.bezel(g, 'machD', w, h, 0, 0, 0.05, 0.012, 0.008, 0.002);
    E.screws4(g, w + 0.012, h + 0.012, 0.058, 0.003, 'mach', 1);
    for (const s of [-1, 1])
      g.at(M(T(s * (w / 2 - 0.05), s * 0 + h / 2 + 0.035, 0), RX(-PI / 2)), () =>
        E.knob(g, 0, 0, 0, 0.012, 0.012, 'plasticD', 1),
      );
    for (let i = 0; i < 6; i++) g.box(o.mat || 'darkG', 0.006, h * 0.8, 0.015, (i - 2.5) * w * 0.1, 0, -0.007, 0);
  });
}

export function ext(g, a, b, s = 0.045, up = Y, mat = 'alu') {
  if (g.lod || g.mid) {
    g.beam(mat, a, b, s, s, up);
    return;
  }
  const h = s / 2,
    c = s * 0.12,
    q = s * 0.14,
    e = s * 0.16,
    P = [];
  const side = [
    [-h + c, -h],
    [-q, -h],
    [-q, -h + e],
    [q, -h + e],
    [q, -h],
    [h - c, -h],
  ];
  for (let k = 0; k < 4; k++)
    for (const [x, y] of side) {
      const A = [
        [x, y],
        [-y, x],
        [-x, -y],
        [y, -x],
      ][k];
      P.push(A);
    }
  g.sweep(mat, [a, b], P, { up });
}

export function gusset(g, mat, a, b, t = 0.008) {
  g.plate(
    mat,
    [
      [0, 0],
      [a, 0],
      [a, 0.02],
      [0.02, b],
      [0, b],
    ],
    -t / 2,
    t / 2,
  );
}
