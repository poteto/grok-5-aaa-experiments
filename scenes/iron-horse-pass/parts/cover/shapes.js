import { LAND8 } from '../terrain/land8.js';
//
//
//
import { rng, gauss, clamp } from './noise.js';
import * as GP from './verge-plants.js';
import { meadow } from './meadow.js';
import { wakeKinds } from './wake-plants.js';
import { wearKinds } from './wear/index.js';
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const bez = (a, b, c, t) => {
  const u = 1 - t;
  return [0, 1, 2].map((i) => u * u * a[i] + 2 * u * t * b[i] + t * t * c[i]);
};

//
export class Mesh {
  constructor() {
    this.v = [];
    this.i = [];
    this.n = 0;
    this.r = [];
    this.stem = [0, 0, -1];
  }
  vert(p, o, n, flex, ao, part, rnd) {
    this.r.push(this.stem[0], this.stem[1], this.stem[2]);
    this.v.push(p[0], p[1], p[2], flex, o[0], o[1], o[2], ao, n[0], n[1], n[2], part + 0.99 * rnd);
    return this.n++;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  //
  strip(
    a,
    b,
    c,
    w,
    segs,
    {
      side,
      part = 0,
      rnd = 0.5,
      flex = (t) => t,
      ao = (t, p) => 0.35 + 0.65 * t,
      taper = 0.8,
      tipW = 0,
      nUp = 0.3,
      centre,
    } = {},
  ) {
    this.stem = [a[0], a[2], rnd]; //
    const dir = nrm(sub(c, a));
    side = nrm(side || cross(dir, [0.3, 0.1, 1]));
    let prev = -1;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs,
        p = bez(a, b, c, t),
        tg = nrm(sub(bez(a, b, c, Math.min(1, t + 0.05)), bez(a, b, c, Math.max(0, t - 0.05))));
      let n = nrm(cross(side, tg));
      if (n[1] < 0) n = n.map((x) => -x);
      n = centre ? nrm(add(nrm(sub(p, centre)), n, 0.4)) : nrm(add(n, [0, 1, 0], nUp));
      const hw = w * (tipW + (1 - tipW) * Math.pow(1 - t, taper)) * (k === 0 && taper < 0.5 ? 0.8 : 1),
        f = flex(t, p),
        A = ao(t, p);
      if (k === segs && tipW === 0) {
        const q = this.vert(p, [0, 0, 0], n, f, A, part, rnd);
        this.tri(prev, prev + 1, q);
        break;
      }
      const q = this.vert(
        p,
        side.map((x) => -x * hw),
        n,
        f,
        A,
        part,
        rnd,
      );
      this.vert(
        p,
        side.map((x) => x * hw),
        n,
        f,
        A,
        part,
        rnd,
      );
      if (k) {
        this.tri(prev, prev + 1, q + 1);
        this.tri(prev, q + 1, q);
      }
      prev = q;
    }
  }
  leaf(p, d, len, w, up, { part = 0, rnd = 0.5, flex = 0, ao = 1, n, simple }) {
    d = nrm(d);
    const s = nrm(cross(d, up)),
      cen = add(p, d, len * 0.5);
    n = n || nrm(cross(s, d));
    if (n[1] < -0.2 && simple) n = n.map((x) => -x);
    const o = (v, k) => v.map((x) => x * k);
    const a = this.vert(cen, o(d, -len * 0.5), n, flex, ao * 0.8, part, rnd),
      b = this.vert(cen, o(s, w), n, flex, ao, part, rnd);
    const c = this.vert(cen, o(d, len * (simple ? 0.7 : 0.5)), n, flex, ao, part, rnd);
    this.tri(a, b, c);
    if (!simple) {
      const e = this.vert(cen, o(s, -w), n, flex, ao, part, rnd);
      this.tri(a, c, e);
    }
  }
  //
  tube(pts, rad, sides, { part = 2, rnd = 0.5, ao = () => 1, cap = false, capPart = 4, jit, flex = () => 0 } = {}) {
    let ring0 = -1,
      ref = [0.21, 0.9, 0.37];
    for (let k = 0; k < pts.length; k++) {
      const tg = nrm(sub(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)])),
        s = nrm(cross(tg, ref)),
        u = cross(s, tg);
      ref = u;
      const base = this.n,
        t = k / (pts.length - 1);
      for (let j = 0; j <= sides; j++) {
        const a = ((j % sides) / sides) * 6.2832,
          n = add(
            s.map((x) => x * Math.cos(a)),
            u,
            Math.sin(a),
          );
        const r = rad[k] * (jit ? jit(j % sides, k, a) : 1);
        this.vert(add(pts[k], n, r), [0, 0, 0], n, flex(t), ao(t, n, pts[k]), part, rnd);
      }
      if (k)
        for (let j = 0; j < sides; j++) {
          this.tri(ring0 + j, ring0 + j + 1, base + j + 1);
          this.tri(ring0 + j, base + j + 1, base + j);
        }
      ring0 = base;
      if (cap && k === pts.length - 1) {
        const c0 = this.vert(pts[k], [0, 0, 0], tg, flex(t), ao(t, tg, pts[k]), capPart, rnd),
          b0 = this.n;
        for (let j = 0; j <= sides; j++) {
          const q = (base + j) * 12;
          this.vert([this.v[q], this.v[q + 1], this.v[q + 2]], [0, 0, 0], tg, flex(t), ao(t, tg, pts[k]), capPart, rnd);
        }
        for (let j = 0; j < sides; j++) this.tri(c0, b0 + j, b0 + j + 1);
      }
    }
  }
}

//
function tussock(seed, lod, o = {}) {
  const R = rng(seed),
    m = new Mesh(),
    N = o.n || 70,
    keep = [1, 0.44, 0.17][lod],
    segs = [4, 2, 1][lod],
    wk = [1.2, 1.7, 3.0][lod];
  const spread = o.spread ?? 0.55,
    root = o.root ?? 0.1,
    w = o.w ?? 0.008;
  //
  const sub3 = Array.from({ length: o.sub || 1 }, (_, i) =>
    i
      ? [gauss(R) * 0.3, gauss(R) * 0.3, 0.55 + 0.4 * R(), (R() - 0.5) * 0.5, (R() - 0.5) * 0.5]
      : [0, 0, 1, (R() - 0.5) * 0.3, (R() - 0.5) * 0.3],
  );
  for (let i = 0; i < N; i++) {
    const a = R() * 6.283,
      rr = Math.sqrt(R()),
      L = (0.55 + 0.5 * R()) * (1 - 0.25 * rr),
      lean = spread * (0.15 + 1.1 * rr) * (0.7 + 0.6 * R()),
      q = R(),
      q2 = R(),
      droop = (o.droop ?? 0.3) * (0.3 + rr) * R() * 1.6;
    if (((i + 0.5) * keep) % 1 >= keep && i) continue;
    const S0 = sub3[i % sub3.length],
      LL = L * S0[2];
    const cx = Math.cos(a),
      cz = Math.sin(a),
      p0 = [S0[0] + cx * root * rr, -0.12, S0[1] + cz * root * rr];
    const out = lean * LL,
      up = (LL + 0.1) / Math.sqrt(1 + lean * lean);
    const p1 = add(p0, [cx * out * 0.25, up * 0.85, cz * out * 0.25]),
      p2 = add(p0, [cx * out * 1.15 + S0[3] * L, Math.max(0.15, up * (1 - droop)), cz * out * 1.15 + S0[4] * L]);
    const tw = (q2 - 0.5) * 1.8,
      sa = a + 1.57 + tw;
    m.strip(p0, p1, p2, w * wk * (0.7 + 0.6 * q2), segs, {
      side: [-Math.sin(sa - 1.57), 0, Math.cos(sa - 1.57)],
      part: q < (o.alt ?? 0.3) ? 1 : 0,
      rnd: q2,
      ao: (t) => 0.3 + 0.7 * Math.min(1, t * 1.5),
      nUp: 0.6,
    });
  }
  //
  if (lod < 2 && root < 0.5)
    for (let i = 0; i < [18, 6][lod]; i++) {
      const a = R() * 6.283,
        L = 0.4 + 0.6 * R(),
        cx = Math.cos(a + (R() - 0.5)),
        cz = Math.sin(a);
      m.strip(
        [cx * root * 0.5, 0.03, cz * root * 0.5],
        [cx * L * 0.4, 0.12 + 0.2 * R(), cz * L * 0.4],
        [cx * (L + root * 0.6), 0.02, cz * (L + root * 0.6)],
        w * wk * 1.5,
        2,
        { side: [-cz, 0.2, cx], part: 1, rnd: R(), flex: () => 0, ao: (t) => 0.4 + 0.4 * t, nUp: 1 },
      );
    }
  //
  const S = o.seeds || 0;
  for (let i = 0; i < S; i++) {
    const a = R() * 6.283,
      rr = R(),
      L = 1.1 + 0.5 * R(),
      lean = 0.12 + 0.4 * rr,
      q = R();
    if ((lod === 2 && i > 1) || (lod === 1 && i % 2)) continue;
    const cx = Math.cos(a),
      cz = Math.sin(a),
      p0 = [cx * 0.05, -0.05, cz * 0.05];
    const p2 = [cx * lean * L, L * 0.95, cz * lean * L],
      p1 = [cx * lean * 0.2, L * 0.7, cz * lean * 0.2];
    const side = [-cz, 0, cx];
    m.strip(p0, p1, p2, 0.0035 * wk, lod ? 2 : 4, { side, part: 1, rnd: q, tipW: 0.6, nUp: 0.5 });
    const hp = (o.panicle ?? 0) ? 14 : 9,
      hl = o.headLen || 0.3;
    const nh = [hp, 5, 1][lod];
    for (let j = 0; j < nh; j++) {
      const t = 1 - (j / nh) * 0.25,
        p = bez(p0, p1, p2, t),
        b = a + j * 2.4,
        sp = (o.panicle ? 0.9 : 0.3) * (0.4 + j / nh);
      const d = [cx * 0.5 + Math.cos(b) * sp, 1 - (o.panicle ? 0.6 : 0), cz * 0.5 + Math.sin(b) * sp];
      m.leaf(p, d, hl * (o.panicle ? 0.4 : 0.3) * [1, 1.3, 1.8][lod], 0.006 * [1, 1.5, 2.2][lod], [cx, 0.3, cz], {
        part: 3,
        rnd: q,
        flex: t,
        ao: 1,
        n: nrm([Math.cos(b), 0.6, Math.sin(b)]),
        simple: lod === 2,
      });
    }
  }
  return m;
}
//
function sheaf(seed, lod) {
  const R = rng(seed * 3 + 1),
    m = new Mesh(),
    keep = [1, 0.62, 0.38][lod],
    wk = [1.1, 1.4, 1.9][lod],
    open = seed % 3;
  const drift = R() * 6.283,
    dx = Math.cos(drift) * 0.1,
    dz = Math.sin(drift) * 0.1;
  const crowns = Array.from({ length: 3 }, (_, i) => {
    const a = i * 2.4 + R(),
      r = i ? 0.25 + 0.2 * R() : 0;
    return [Math.cos(a) * r, Math.sin(a) * r, i ? 0.65 + 0.25 * R() : 1];
  });
  for (let i = 0; i < 110; i++) {
    const C = crowns[i % 3],
      a = R() * 6.283,
      rr = Math.sqrt(R()),
      L = (0.42 + 0.3 * R()) * (0.6 + 0.4 * C[2]),
      q = R(),
      q2 = R(),
      cx = Math.cos(a),
      cz = Math.sin(a);
    if ((i * keep) % 1 >= keep && i) continue;
    const out = (0.12 + 0.45 * rr) * L * 1.3,
      p0 = [C[0] + cx * 0.08 * rr, -0.15, C[1] + cz * 0.08 * rr];
    m.strip(
      p0,
      add(p0, [cx * out * 0.2 + dx * 0.4, L, cz * out * 0.2 + dz * 0.4]),
      add(p0, [cx * out * 1.2 + dx, L * (1.1 - 0.4 * rr * (0.5 + q2)), cz * out * 1.2 + dz]),
      0.0045 * wk * (0.7 + 0.6 * q2),
      [4, 3, 2][lod],
      {
        side: [-cz + 0.4 * (q - 0.5), 0.1, cx],
        part: q < 0.35 ? 1 : 0,
        rnd: q2,
        ao: (t) => 0.2 + 0.8 * t,
        nUp: 0.5,
        flex: (t) => t * 0.7,
      },
    );
  }
  for (let i = 0; i < 15; i++) {
    const C = crowns[i % 3],
      a = R() * 6.283,
      rr = R(),
      L = (0.8 + 0.22 * R()) * (0.5 + 0.5 * C[2]),
      q = R(),
      cx = Math.cos(a),
      cz = Math.sin(a);
    if (lod === 2 && i % 3 === 2) continue;
    const lean = 0.05 + 0.2 * rr,
      p0 = [C[0] + cx * 0.06, -0.1, C[1] + cz * 0.06];
    const p2 = [C[0] + (cx * lean + dx) * L, L, C[1] + (cz * lean + dz) * L],
      p1 = [C[0] + (cx * lean + dx) * 0.3, L * 0.7, C[1] + (cz * lean + dz) * 0.3];
    m.strip(p0, p1, p2, 0.0028 * wk * 1.2, lod ? 2 : 4, {
      side: [-cz, 0, cx],
      part: 1,
      rnd: q,
      tipW: 0.7,
      nUp: 0.5,
      ao: (t) => 0.35 + 0.6 * t,
    });
    const nh = [11, 7, 4][lod];
    for (let j = 0; j < nh; j++) {
      const u = j / nh,
        t = 0.97 - u * 0.18,
        p = bez(p0, p1, p2, t),
        b = a + j * 2.4 + q,
        sp = (open === 0 ? 0.6 : open === 1 ? 0.38 : 0.2) * (0.4 + u);
      const len = (open === 2 ? 0.06 : 0.085) * [1, 1.15, 1.4][lod] * (0.65 + 0.5 * u),
        jr = (R() - 0.5) * 0.3;
      m.leaf(
        p,
        [cx * 0.4 + dx * 2 + Math.cos(b) * sp, 1 - sp * 0.5, cz * 0.4 + dz * 2 + Math.sin(b) * sp],
        len,
        (open === 2 ? 0.007 : 0.0055) * [1, 1.6, 2.2][lod],
        [Math.cos(b + 1), 0.3, Math.sin(b + 1)],
        { part: 3, rnd: clamp(q + jr, 0, 1), flex: t, ao: 1 - 0.25 * u, n: nrm([Math.cos(b), 0.7, Math.sin(b)]) },
      );
    }
  }
  return m;
}
//
function fireweed(seed, lod) {
  const R = rng(seed),
    m = new Mesh(),
    S = 5,
    wk = 1 + lod;
  for (let i = 0; i < S; i++) {
    const a = i * 2.4 + R(),
      r = 0.12 * Math.sqrt(R()),
      L = 0.7 + 0.4 * R(),
      p0 = [Math.cos(a) * r, -0.05, Math.sin(a) * r],
      p2 = add(p0, [Math.cos(a) * 0.15, L, Math.sin(a) * 0.15]),
      p1 = add(p0, [0, L * 0.6, 0]);
    m.strip(p0, p1, p2, 0.006 * wk, lod ? 1 : 3, {
      side: [-Math.sin(a), 0, Math.cos(a)],
      part: 1,
      tipW: 0.3,
      rnd: R(),
    });
    const nl = [16, 7, 3][lod],
      k = [1, 1.5, 2.3][lod];
    for (let j = 0; j < nl; j++) {
      const t = 0.15 + (0.6 * j) / nl,
        b = j * 2.4;
      m.leaf(
        bez(p0, p1, p2, t),
        [Math.cos(b), 0.5 - 0.6 * R(), Math.sin(b)],
        0.13 * (1.2 - t * 0.6) * k,
        0.012 * k,
        [0, 1, 0.3],
        { part: t < 0.4 ? 1 : 0, rnd: R(), flex: t, ao: 0.5 + t * 0.6, simple: lod > 0 },
      );
    }
    for (let j = 0; j < (lod ? 1 : 6); j++) {
      const b = j * 1.7;
      m.leaf(
        bez(p0, p1, p2, 0.78 + j * 0.03),
        [Math.cos(b) * 0.7, 1, Math.sin(b) * 0.7],
        0.08 * (lod ? 1.8 : 1),
        0.005 * wk * (lod ? 2 : 1.3),
        [1, 0, 0],
        { part: 3, rnd: R(), flex: 0.9, n: nrm([Math.cos(b), 0.5, Math.sin(b)]), simple: lod > 0 },
      );
    }
  }
  return m;
}
//
function shrub(seed, lod, F) {
  const R = rng(seed),
    m = new Mesh(),
    centre = [0, F.rise * 0.35, 0];
  const per = [0.6, 0.2, 0.06][lod],
    lk = [1.25, 1.9, F.lk2 ?? 3.2][lod];
  let li = 0;
  const branch = (p, d, len, depth, f0) => {
    const end = add(p, d, len),
      mid = add(add(p, d, len * 0.5), [gauss(R) * 0.06 * len, 0.12 * len * (F.arch ?? 1), gauss(R) * 0.06 * len]);
    const f1 = f0 + len * 0.7;
    const fl = (t) => Math.min(1.2, f0 + (f1 - f0) * t);
    const q = R();
    if (depth <= 2 - lod) {
      const side = nrm(cross(d, [R() - 0.5, 0.5, R() - 0.5]));
      if (!lod && depth === 0)
        m.tube([p, bez(p, mid, end, 0.5), end], [F.stem, F.stem * 0.7, F.stem * 0.4], 4, {
          rnd: q,
          flex: fl,
          ao: (t) => 0.4 + 0.3 * t,
        });
      else
        m.strip(p, mid, end, F.stem * (1 - depth * 0.35) * (1 + lod * 0.5), lod ? 1 : 2, {
          side,
          part: 2,
          rnd: q,
          flex: fl,
          tipW: 0.3,
          ao: (t) => 0.45 + 0.3 * t,
        });
    }
    const kids = depth < 2 ? F.kids[depth] : 0;
    for (let i = 0; i < kids; i++) {
      const t = 0.35 + (0.6 * (i + R())) / kids,
        a = R() * 6.283;
      const nd = nrm(
        add(d, [Math.cos(a) * 0.8, (F.kidUp ?? 0.2) + gauss(R) * 0.2, Math.sin(a) * 0.8], F.kidSpread ?? 1),
      );
      branch(bez(p, mid, end, t), nd, len * (0.35 + 0.3 * R()), depth + 1, fl(t));
    }
    const nl = Math.round(F.dens * len * (depth ? 1 : 0.4));
    for (let i = 0; i < nl; i++) {
      const t = (depth ? 0.15 : 0.6) + R() * (depth ? 0.9 : 0.4),
        a = R() * 6.283,
        e = gauss(R) * 0.5,
        r1 = R(),
        r2 = R();
      if ((li++ * 0.618034) % 1 > per) continue;
      const lp = bez(p, mid, end, Math.min(1, t)),
        out = nrm(sub(lp, centre)),
        ld = nrm([d[0] * 0.5 + Math.cos(a), e + 0.1, d[2] * 0.5 + Math.sin(a)]);
      const ex = clamp(Math.hypot(lp[0] - centre[0], lp[1] - centre[1], lp[2] - centre[2]) / 0.7, 0.2, 1);
      m.leaf(lp, ld, F.leaf * lk * (0.7 + 0.6 * r1), F.w * lk * (0.8 + 0.4 * r2), [gauss(R), 1, gauss(R)], {
        part: r2 < (F.alt ?? 0.35) ? 1 : 0,
        rnd: r1,
        flex: fl(t),
        ao: 0.3 + 0.7 * ex * clamp(0.4 + lp[1] / (F.rise + 0.01), 0.4, 1.1),
        n: nrm(add(add(out, [0, 0.5, 0]), [0, 0, Math.sin(a) * 0.4])),
        simple: lod > 0,
      });
    }
  };
  for (let i = 0; i < F.stems; i++) {
    const a = i * 2.4 + R() * 0.8,
      s = F.spread * (0.3 + 0.9 * Math.sqrt(R()));
    branch(
      [Math.cos(a) * 0.06, -0.05, Math.sin(a) * 0.06],
      nrm([Math.cos(a) * s, 1, Math.sin(a) * s]),
      (0.65 + 0.4 * R()) * F.rise * Math.sqrt(1 + s * s * 0.5),
      0,
      0,
    );
  }
  return m;
}
//
function seedling(seed, lod) {
  const R = rng(seed),
    m = new Mesh(),
    W = 9;
  m.strip([0, -0.05, 0], [0.01, 0.5, 0], [0, 1, 0], 0.014 * (1 + lod * 0.5), 1 + (lod ? 0 : 1), {
    part: 2,
    tipW: 0.2,
    flex: (t) => t * 0.5,
  });
  for (let w = 0; w < W; w++) {
    const t = 0.12 + (0.85 * w) / W,
      n = 5,
      len = 0.32 * (1 - t * 0.85) * (0.8 + 0.4 * R());
    for (let i = 0; i < n; i++) {
      const a = i * 1.256 + w * 0.7 + R() * 0.5,
        q = R();
      if ((lod === 1 && (w + i) % 3 === 0) || (lod === 2 && w % 2)) continue;
      const c = Math.cos(a),
        s = Math.sin(a),
        p = [0, t, 0],
        e = [c * len, t + len * 0.35 + 0.1 * t, s * len],
        md = [c * len * 0.5, t - 0.03, s * len * 0.5];
      const k = [0.8, 1.1, 1.6][lod];
      if (lod === 2) e[1] += 0.05;
      m.strip(p, md, e, 0.035 * k * (1 - t * 0.4), lod ? 1 : 2, {
        side: [-s, 0.35, c],
        part: q < 0.3 ? 1 : 0,
        rnd: q,
        taper: 0.5,
        flex: (u) => t * 0.5 + u * 0.3,
        ao: (u) => 0.4 + 0.5 * u + 0.1 * t,
        centre: [0, t - 0.2, 0],
      });
      if (!lod)
        for (let j = 0; j < 3; j++) {
          const u = 0.3 + j * 0.25,
            b = a + (j % 2 ? 0.8 : -0.8);
          m.leaf(bez(p, md, e, u), [Math.cos(b), 0.3, Math.sin(b)], len * 0.5, 0.022, [0, 1, 0], {
            rnd: q,
            flex: t * 0.5 + u * 0.3,
            ao: 0.8,
            n: nrm([c, 0.8, s]),
          });
        }
    }
  }
  m.strip([0, 0.8, 0], [0, 0.9, 0], [0, 1.08, 0], 0.03 * (1 + lod * 0.4), 1, {
    flex: () => 0.5,
    side: [1, 0, 0.3],
    ao: () => 1,
  });
  m.strip([0, 0.8, 0], [0, 0.9, 0], [0, 1.08, 0], 0.03 * (1 + lod * 0.4), 1, {
    flex: () => 0.5,
    side: [0.3, 0, -1],
    ao: () => 1,
  });
  return m;
}
//
function stump(seed, lod, broken) {
  const R = rng(seed),
    m = new Mesh(),
    S = [18, 10, 6][lod],
    K = [6, 3, 2][lod],
    ph = [R() * 6, R() * 6, R() * 6],
    sp = Array.from({ length: 18 }, () => R());
  const flare = (a) => Math.pow(0.5 + 0.5 * Math.cos(a * 5 + ph[0] + Math.sin(a * 2 + ph[1])), 2.5);
  let prev = -1;
  const top = [];
  for (let k = 0; k <= K; k++) {
    const t = k / K,
      base = m.n;
    for (let j = 0; j <= S; j++) {
      const jj = j % S,
        a = (jj / S) * 6.2832,
        fl = Math.pow(1 - t, 2.5);
      const r =
        1 +
        0.12 * (1 - t) +
        fl * (0.3 + 0.9 * flare(a)) +
        0.07 * Math.sin(a * 7 + ph[1]) +
        0.08 * Math.sin(a * 3 + ph[2]) +
        (k === K ? -0.06 : 0);
      let y = -0.5 + t * 1.5 + (k === K ? 0.08 * Math.cos(a + ph[2]) : 0);
      if (broken && k === K) y += sp[Math.floor((jj * 18) / S)] ** 2 * 0.7 * (0.5 + 0.5 * Math.cos(a + ph[2]));
      const p = [Math.cos(a) * r, y, Math.sin(a) * r];
      if (k === K) top.push(p);
      m.vert(p, [0, 0, 0], nrm([Math.cos(a), 0.1 + fl * 0.7, Math.sin(a)]), 0, 0.45 + 0.55 * t, 0, 0.5);
    }
    if (k)
      for (let j = 0; j < S; j++) {
        m.tri(prev + j, base + j, base + j + 1);
        m.tri(prev + j, base + j + 1, prev + j + 1);
      }
    prev = base;
  }
  const c = m.vert([0, broken ? 0.92 : 1.0, 0], [0, 0, 0], [0, 1, 0], 0, 0.9, 4, 0.5),
    b = m.n;
  for (const p of top)
    m.vert([p[0] * 0.97, p[1], p[2] * 0.97], [0, 0, 0], nrm([p[0] * 0.2, 1, p[2] * 0.2]), 0, 1, broken ? 0 : 4, 0.5);
  for (let j = 0; j < S; j++) m.tri(c, b + j + 1, b + j);
  return m;
}
//
//
function limb(seed, lod, thick) {
  const R = rng(seed),
    m = new Mesh(),
    S = [8, 6, 4][lod],
    K = [6, 3, 2][lod],
    r0 = thick ? 0.045 : 0.025;
  const ph = R() * 6,
    cut = 0.5 + 0.2 * R(),
    off = (R() - 0.5) * 0.12,
    turn = (R() - 0.5) * 0.25,
    rn = R();
  const at = (t) => {
    const two = t > cut,
      u = two ? t - cut : 0;
    return [
      t - 0.5 + (two ? 0.03 : 0),
      r0 * (0.25 + (thick ? 0.75 : 0.9) * Math.sin(Math.PI * Math.min(1, two ? u / (1 - cut) : t / cut))),
      (thick ? 0.025 : 0.06) * Math.sin(t * 5 + ph) + (two ? off + turn * u : 0),
    ];
  };
  const rad = (t) => r0 * (1 - (thick ? 0.45 : 0.75) * t);
  for (const [t0, t1] of [
    [0, cut],
    [cut + 0.001, 1],
  ]) {
    const pts = [],
      rr = [],
      Q = rng(seed + t0 * 10);
    for (let k = 0; k <= K; k++) {
      const t = t0 + ((t1 - t0) * k) / K;
      pts.push(at(t));
      rr.push(rad(t) * (k === 0 ? 0.8 : k === K ? 0.65 : 0.85 + 0.3 * Q()));
    }
    m.tube(pts, rr, S, {
      part: 0,
      rnd: rn,
      ao: (t, n) => 0.35 + 0.6 * clamp(n[1] * 0.8 + 0.4, 0, 1),
      cap: true,
      capPart: 0,
      jit: (j, k) => 0.8 + 0.35 * (((j * 7 + k * 3 + seed) % 5) / 4),
    });
    if (lod < 2)
      for (const [t, sg] of [
        [t0, -1],
        [t1, 1],
      ])
        for (let i = 0; i < 3; i++) {
          const a = Q() * 6.28,
            r = rad(t),
            p = add(at(t), [-sg * 0.02, Math.abs(Math.sin(a)) * r * 0.4, Math.cos(a) * r * 0.5]),
            e = add(p, [sg * (0.03 + 0.06 * Q()), (Q() - 0.3) * r, (Q() - 0.5) * r]);
          m.tube([p, e], [r * 0.4, r * 0.05], 3, { part: 0, rnd: Q(), ao: () => 0.8 });
        }
  }
  for (let i = 0; i < (lod === 2 ? 1 : 5); i++) {
    const t = 0.1 + 0.8 * R(),
      q = R(),
      len = (thick ? 0.06 : 0.16) * (0.4 + R()),
      p = at(t);
    const dd = nrm([0.6, 0.1 + q * 0.7, (i % 2 ? 1 : -1) * (0.5 + R())]),
      e = add(p, dd, len);
    if (lod < 2)
      m.tube(
        [p, add(add(p, dd, len * 0.5), [0, 0.15 * len, 0]), e],
        [rad(t) * 0.45, rad(t) * 0.3, rad(t) * 0.12],
        lod ? 3 : 4,
        { part: 0, rnd: q, ao: () => 0.8 },
      );
  }
  return m;
}
//
function stone(seed, lod) {
  const R = rng(seed),
    m = new Mesh();
  //
  const g = 1.618,
    V = [
      [-1, g, 0],
      [1, g, 0],
      [-1, -g, 0],
      [1, -g, 0],
      [0, -1, g],
      [0, 1, g],
      [0, -1, -g],
      [0, 1, -g],
      [g, 0, -1],
      [g, 0, 1],
      [-g, 0, -1],
      [-g, 0, 1],
    ].map(nrm);
  let F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  const cuts = Array.from({ length: 11 }, () => [nrm([gauss(R), gauss(R) * 0.8 + 0.2, gauss(R)]), 0.5 + 0.3 * R()]);
  const sc = [1.0 + 0.3 * R(), 0.75 + 0.25 * R(), 0.8 + 0.25 * R()];
  for (let l = 0; l < (lod ? [0, 2, 1][lod] : 3); l++) {
    const cache = new Map(),
      mid = (a, b) => {
        const k = Math.min(a, b) * 99999 + Math.max(a, b);
        if (!cache.has(k)) cache.set(k, V.push(nrm(add(V[a], V[b]))) - 1);
        return cache.get(k);
      };
    F = F.flatMap(([a, b, c]) => {
      const x = mid(a, b),
        y = mid(b, c),
        z = mid(c, a);
      return [
        [a, x, z],
        [b, y, x],
        [c, z, y],
        [x, y, z],
      ];
    });
  }
  const P = V.map((v) => {
    let r = 1.5;
    for (const [n, d] of cuts) {
      const c = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
      if (c > 0.1) r = Math.min(r, d / c);
    }
    r =
      Math.min(r, 0.85 + 0.1 * Math.sin(v[1] * 3 + seed)) *
      (1 + 0.07 * Math.sin(v[0] * 6 + v[2] * 5 + v[1] * 4 + seed));
    return [v[0] * r * sc[0] * 1.3, v[1] * r * sc[1] * 1.3 + 0.12, v[2] * r * sc[2] * 1.3];
  });
  const N = P.map(() => [0, 0, 0]);
  for (const [a, b, c] of F) {
    const n = cross(sub(P[b], P[a]), sub(P[c], P[a]));
    for (const i of [a, b, c]) N[i] = add(N[i], n);
  }
  for (const f of F) {
    if (f.every((i) => P[i][1] < -0.35)) continue;
    let fn = nrm(cross(sub(P[f[1]], P[f[0]]), sub(P[f[2]], P[f[0]])));
    if (fn[0] * P[f[0]][0] + fn[2] * P[f[0]][2] + fn[1] * (P[f[0]][1] - 0.12) < 0) fn = fn.map((x) => -x);
    const o = f.map((i) =>
      m.vert(P[i], [0, 0, 0], nrm(add(nrm(N[i]), fn, 3)), 0, clamp(0.5 + P[i][1] * 1.5, 0.4, 1), 5, 0.5),
    );
    m.tri(...o);
  }
  return m;
}
//
function litter(seed, lod) {
  const R = rng(seed),
    m = new Mesh(),
    N = [220, 70, 24][lod],
    k = [1.2, 2.2, 3.6][lod];
  for (let i = 0; i < N; i++) {
    const a = R() * 6.283,
      r = Math.sqrt(R()) * (0.7 + 0.3 * Math.sin(a * 3 + seed)),
      b = R() * 6.283,
      len = (0.06 + 0.06 * R()) * k;
    const p = [Math.cos(a) * r, 0.05 + 0.03 * R() * (1 - r), Math.sin(a) * r];
    m.leaf(p, [Math.cos(b), (R() - 0.5) * 0.2, Math.sin(b)], len, 0.006 * k, [0.2, 1, 0], {
      part: R() < 0.35 ? 1 : 0,
      rnd: R(),
      ao: 0.7 + 0.3 * R(),
      n: nrm([R() - 0.5, 1.5, R() - 0.5]),
      simple: true,
    });
  }
  if (lod < 2)
    for (let i = 0; i < 3; i++) {
      const p = [gauss(R) * 0.4, 0.03, gauss(R) * 0.4],
        b = R() * 6.28;
      m.tube([p, add(p, [Math.cos(b), 0.2, Math.sin(b)], 0.05)], [0.025, 0.012], 4, { part: 2 });
      m.leaf(add(p, [0.3, 0.01, 0.1]), [Math.sin(b), 0.05, Math.cos(b)], 0.5, 0.008, [0, 1, 0], {
        part: 2,
        ao: 0.8,
        n: [0, 1, 0],
      });
    }
  return m;
}

//
function dome(m, R, c, rx, h, rz, lod, { part = 1, rnd = 0.5, ao = 0.5, jit = 0.08 }) {
  const S = [10, 8, 6][lod],
    K = [3, 2, 1][lod],
    ph = R() * 6,
    q = Array.from({ length: S }, () => 0.85 + 0.3 * R()),
    rot = R() * 6;
  let prev = -1;
  for (let k = 0; k <= K; k++) {
    const el = -0.3 + (k / (K + 0.7)) * 1.7,
      base = m.n;
    for (let j = 0; j < S; j++) {
      const a = (j / S) * 6.2832 + rot + k * 0.2,
        ce = Math.cos(el),
        se = Math.sin(el),
        r = q[j] * (1 + jit * Math.sin(a * 3 + ph + k));
      const n = [Math.cos(a) * ce, se, Math.sin(a) * ce],
        ra = clamp(rnd + (R() - 0.5) * 0.5, 0, 1);
      m.vert(
        add(c, [n[0] * rx * r, n[1] * h * r, n[2] * rz * r]),
        [0, 0, 0],
        nrm([n[0], n[1] + 0.3, n[2]]),
        0,
        clamp(ao * (0.35 + 0.75 * clamp(se, 0, 1)) * (0.7 + 0.6 * R()), 0, 1),
        part,
        ra,
      );
    }
    if (k)
      for (let j = 0; j < S; j++) {
        const j1 = (j + 1) % S;
        m.tri(prev + j, base + j, base + j1);
        m.tri(prev + j, base + j1, prev + j1);
      }
    prev = base;
  }
  const top = m.vert(add(c, [0, h, 0]), [0, 0, 0], [0, 1, 0], 0, ao, part, rnd);
  for (let j = 0; j < S; j++) m.tri(prev + j, top, prev + ((j + 1) % S));
}
//
function carpet(m, R, rx, rz, h, lod, { part = 0, ao = 0.8, rnd = 0.5, lumps = 0.4 }) {
  const S = [14, 11, 10][lod],
    rings = lod === 2 ? [0.55, 1] : [0.35, 0.7, 1],
    ph = [R() * 6, R() * 6, R() * 6];
  const edge = Array.from({ length: S }, (_, j) => {
    const a = (j / S) * 6.2832;
    return clamp(
      0.85 +
        0.22 * Math.sin(2 * a + ph[0]) +
        0.18 * Math.sin(3 * a + ph[1]) +
        0.12 * Math.sin(5 * a + ph[2]) +
        (R() - 0.5) * 0.35,
      0.4,
      1.3,
    );
  });
  const c0 = m.vert([0, h, 0], [0, 0, 0], [0, 1, 0], 0, ao, part, rnd);
  let prev = -1;
  rings.forEach((f, k) => {
    const base = m.n,
      last = k === rings.length - 1;
    for (let j = 0; j < S; j++) {
      const a = ((j + 0.5 * (k % 2)) / S) * 6.2832,
        e = edge[j] * f,
        x = Math.cos(a) * e * rx,
        z = Math.sin(a) * e * rz,
        l = R();
      const y = last ? -0.08 : h * (1 - f * f * 0.6) * (1 - lumps + 2 * lumps * l);
      m.vert(
        [x, y, z],
        [0, 0, 0],
        nrm([Math.cos(a) * (0.2 + f) + (R() - 0.5) * 0.6, 1, Math.sin(a) * (0.2 + f) + (R() - 0.5) * 0.6]),
        0,
        clamp(ao * (last ? 0.3 : 0.6 + 0.5 * l), 0, 1),
        part,
        clamp(rnd + (R() - 0.5) * 0.7, 0, 1),
      );
    }
    for (let j = 0; j < S; j++) {
      const j1 = (j + 1) % S;
      if (!k) m.tri(c0, base + j, base + j1);
      else {
        m.tri(prev + j, base + j, base + j1);
        m.tri(prev + j, base + j1, prev + j1);
      }
    }
    prev = base;
  });
  m.rug = m.i.length;
  return edge;
}
//
function blade(m, a, b, c, w, segs, side, part, rnd, ao0, ao1, centre) {
  const sd = [side[0] * w, side[1] * w, side[2] * w],
    n0 = nrm(sub(add(a, [0, 0.1, 0]), centre)),
    n1 = nrm(sub(c, centre)),
    sm = sd.map((x) => -x);
  const i0 = m.vert(a, sm, n0, 0.05, ao0, part, rnd);
  m.vert(a, sd, n0, 0.05, ao0, part, rnd);
  if (segs === 1) {
    const t = m.vert(
      c,
      sm.map((x) => x * 0.35),
      n1,
      0.8,
      ao1,
      part,
      rnd,
    );
    m.vert(
      c,
      sd.map((x) => x * 0.35),
      n1,
      0.8,
      ao1,
      part,
      rnd,
    );
    m.i.push(i0, i0 + 1, t + 1, i0, t + 1, t);
    return;
  }
  const mid = bez(a, b, c, 0.55),
    nm = nrm(add(n0, n1)),
    am = ao0 + (ao1 - ao0) * 0.6;
  const i1 = m.vert(
    mid,
    sm.map((x) => x * 0.75),
    nm,
    0.45,
    am,
    part,
    rnd,
  );
  m.vert(
    mid,
    sd.map((x) => x * 0.75),
    nm,
    0.45,
    am,
    part,
    rnd,
  );
  const t = m.vert(c, [0, 0, 0], n1, 0.8, ao1, part, rnd);
  m.i.push(i0, i0 + 1, i1 + 1, i0, i1 + 1, i1, i1, i1 + 1, t);
}
//
function hummock(seed, lod) {
  const R = rng(seed),
    m = new Mesh(),
    NC = 7,
    crowns = [];
  for (let i = 0; i < NC; i++) {
    const a = i * 2.4 + R(),
      r = i ? 0.75 * Math.sqrt(i / NC) : 0;
    crowns.push([Math.cos(a) * r, Math.sin(a) * r * 0.85, (1.05 - 0.4 * r) * (0.8 + 0.4 * R()), R() * 0.5]);
  }
  const drift = R() * 6.28,
    dx = Math.cos(drift) * 0.14,
    dz = Math.sin(drift) * 0.14;
  m.stem = [0, 0, 0.5];
  if (lod < 2)
    carpet(m, R, [0.7, 0.8][lod], [0.6, 0.68][lod], [0.16, 0.2][lod], lod, {
      part: 7,
      ao: [0.4, 0.55][lod],
      rnd: 0.4,
      lumps: 0.5,
    });
  const n = [100, 30, 7][lod],
    wk = [0.9, 1.7, 5.5][lod];
  crowns.forEach(([x, z, H, tone], ci) => {
    const Q = rng(seed * 7 + ci),
      h = 0.5 * H * [1, 1, 1.3][lod];
    m.stem = [x, z, tone];
    if (lod === 2 && ci % 2 === 0)
      dome(m, Q, [x, -0.03, z], 0.22, h * 0.5, 0.2, 2, { part: 0, rnd: 0.3, ao: 0.6, jit: 0.2 });
    for (let i = 0; i < n; i++) {
      const a = Q() * 6.283,
        rr = Math.sqrt(Q()),
        L = h * (0.6 + 0.7 * Q()),
        q = Q(),
        q2 = Q(),
        q4 = Q(),
        cx = Math.cos(a),
        cz = Math.sin(a);
      const r0 = (lod === 2 ? 0.16 : 0.28) * rr,
        out = (0.15 + 0.65 * rr) * L,
        p0 = [x + cx * r0, 0.02, z + cz * r0],
        tw = a + 1.57 + (q - 0.5) * 2;
      const p1 = add(p0, [cx * out * 0.4, L * 1.3, cz * out * 0.4]),
        p2 = add(p0, [cx * out + dx, Math.max(0.08, L * (1.05 - 0.8 * rr * q4)), cz * out + dz]);
      blade(
        m,
        p0,
        p1,
        p2,
        0.006 * wk * (0.7 + 0.6 * q),
        lod === 2 ? 1 : 2,
        [Math.cos(tw), 0.1, Math.sin(tw)],
        q < 0.25 ? 1 : 0,
        tone + q2 * 0.5,
        lod === 2 ? 0.3 : 0.2,
        1,
        [x, -0.25, z],
      );
    }
  });
  return m;
}
//
function heath(seed, lod) {
  const R = rng(seed),
    m = new Mesh(),
    rx = 1.35,
    rz = 0.65 + 0.25 * R();
  const edge = carpet(m, R, rx, rz, [0.1, 0.14, 0.26][lod], lod, { part: 7, ao: [0.35, 0.5, 0.9][lod], lumps: 0.5 });
  const spot = (Q, f = 1) => {
    const a = Q() * 6.2832,
      j = ((a / 6.2832) * edge.length) | 0,
      u = Math.sqrt(Q()) * f,
      r = u * edge[j];
    return [Math.cos(a) * r * rx, 0.16 * (1 - 0.7 * u * u), Math.sin(a) * r * rz];
  };
  const NC = 22;
  for (let i = 0; i < NC; i++) {
    const Q = rng(seed * 13 + i),
      c = spot(Q, 0.95),
      w = (0.12 + 0.14 * Q()) * [0.8, 1, 1][lod],
      h = Math.min(0.26, c[1] + w * (0.4 + 0.5 * Q())),
      tone = Q();
    if (lod === 2 && i % 3) continue;
    const cc = [c[0], -0.02, c[2]];
    if (lod) dome(m, Q, cc, w, h, w * 0.8, 2, { part: 0, rnd: 0.3 + tone * 0.3, ao: lod === 2 ? 0.85 : 0.6, jit: 0.2 });
    const n = [60, 12, 8][lod],
      k = [0.85, 1.5, 2.2][lod];
    for (let j = 0; j < n; j++) {
      const b = Q() * 6.283,
        el = Q() * 1.4,
        nn = [Math.cos(b) * Math.cos(el), Math.sin(el), Math.sin(b) * Math.cos(el)],
        q = Q();
      const p = add(cc, [nn[0] * w * 1.15, nn[1] * h, nn[2] * w]);
      const d = nrm([nn[0] + (Q() - 0.5), 0.5 + nn[1] * 0.4, nn[2] + (Q() - 0.5)]);
      m.leaf(p, d, 0.055 * k * (0.7 + 0.6 * q), 0.02 * k, [(Q() - 0.5) * 1.5, 1, (Q() - 0.5) * 1.5], {
        part: q < (tone < 0.12 ? 0.3 : 0.04) ? 1 : 0,
        rnd: clamp(0.3 + tone * 0.3 + q * 0.4, 0, 1),
        flex: 0.3,
        ao: 0.35 + 0.65 * nn[1],
        n: nrm(add(nn, [(q - 0.5) * 0.8, 0.6, (Q() - 0.5) * 0.8])),
        simple: lod > 0,
      });
    }
  }
  if (lod < 2)
    for (let i = 0; i < 5; i++) {
      const b = R() * 6.28,
        p = [Math.cos(b) * 0.5, 0.05, Math.sin(b) * 0.3];
      m.strip(
        p,
        add(p, [Math.cos(b) * 0.15, 0.2, Math.sin(b) * 0.15]),
        add(p, [Math.cos(b) * 0.35, 0.25, Math.sin(b) * 0.35]),
        0.005 * (1 + lod),
        1,
        { part: 2, rnd: R(), ao: () => 0.6 },
      );
    }
  return m;
}

//
function arcBlade(m, a, b, c, w, segs, side, part, rnd, ao0, ao1, centre) {
  const sd = nrm(side).map((x) => x * w),
    n0 = nrm(sub(add(a, [0, 0.1, 0]), centre)),
    n1 = nrm(sub(c, centre));
  let prev = -1;
  for (let k = 0; k < segs; k++) {
    const t = (k / segs) * 0.92,
      p = bez(a, b, c, t),
      n = nrm(add(n0, sub(n1, n0), t)),
      ao = ao0 + (ao1 - ao0) * Math.min(1, t * 1.4),
      f = 0.05 + 0.5 * t,
      s = 1 - 0.45 * t;
    const i = m.vert(
      p,
      sd.map((x) => -x * s),
      n,
      f,
      ao,
      part,
      rnd,
    );
    m.vert(
      p,
      sd.map((x) => x * s),
      n,
      f,
      ao,
      part,
      rnd,
    );
    if (k) m.i.push(prev, prev + 1, i + 1, prev, i + 1, i);
    prev = i;
  }
  const t = m.vert(c, [0, 0, 0], n1, 0.6, ao1, part, rnd);
  m.i.push(prev, prev + 1, t);
}
//
function tangle(seed, lod) {
  const R = rng(seed * 5 + 3),
    m = new Mesh(),
    v = seed % 4,
    NC = [5, 4, 6, 3][v],
    crowns = [];
  for (let i = 0; i < NC; i++) {
    const a = R() * 6.283,
      r = i ? 0.2 + 0.4 * R() : 0.1 * R();
    crowns.push([
      Math.cos(a) * r,
      Math.sin(a) * r,
      i ? 0.55 + 0.55 * R() : 1.1,
      R() * 0.5,
      R() * 6.283,
      0.2 + 0.4 * R(),
    ]);
  }
  m.stem = [0, 0, 0.5];
  if (lod < 2) carpet(m, R, 0.5, 0.45, 0.16, lod, { part: 7, ao: 0.45, rnd: 0.4, lumps: 0.5 });
  const total = [600, 250, 48][lod],
    n = Math.round(total / NC),
    w = [0.0045, 0.008, 0.021][lod],
    segs = [3, 2, 2][lod];
  crowns.forEach(([x, z, H, tone, la, green], ci) => {
    const Q = rng(seed * 7 + ci),
      h = 0.52 * H * (lod === 2 ? 1.15 : 1),
      lx = Math.cos(la) * 0.35,
      lz = Math.sin(la) * 0.35;
    m.stem = [x, z, tone];
    if (lod === 2 && ci < 4)
      dome(m, Q, [x, -0.04, z], 0.3, h * 0.7, 0.27, 2, { part: ci === 1 ? 1 : 0, rnd: 0.3, ao: 0.6, jit: 0.2 });
    for (let i = 0; i < n; i++) {
      const a = Q() * 6.283,
        rr = Math.sqrt(Q()),
        L = h * (0.55 + 0.8 * Q()),
        q = Q(),
        q2 = Q(),
        q4 = Q(),
        cx = Math.cos(a),
        cz = Math.sin(a);
      //
      const b = a + (Q() - 0.5) * 2.6,
        bx = Math.cos(b) + lx,
        bz = Math.sin(b) + lz,
        r0 = (0.12 + 0.1 * (lod === 2)) * rr;
      const p0 = [x + cx * r0, 0.0, z + cz * r0],
        out = L * (0.3 + 0.8 * rr * (0.5 + q4)),
        tw = b + 1.57 + (q - 0.5) * 1.6;
      const fall = 0.1 + 0.65 * q4 * (0.4 + 0.6 * rr),
        sk = (q2 - 0.5) * 0.6 * L;
      const p1 = add(p0, [bx * out * 0.3 - bz * sk, L * 1.25, bz * out * 0.3 + bx * sk]),
        p2 = add(p0, [bx * out, Math.max(0.06, L * (1.0 - fall)), bz * out]);
      arcBlade(
        m,
        p0,
        p1,
        p2,
        w * (0.7 + 0.6 * q2),
        segs,
        [Math.cos(tw), 0.25, Math.sin(tw)],
        q < green + 0.1 ? 1 : 0,
        tone + q2 * 0.5,
        lod === 2 ? 0.3 : 0.2,
        1,
        [x, -0.25, z],
      );
    }
  });
  return m;
}
//
function scrub(seed, lod) {
  const R = rng(seed * 3 + 11),
    m = new Mesh();
  carpet(m, R, 0.75, 0.65, [0.09, 0.11, 0.18][lod], lod, { part: 7, ao: [0.35, 0.45, 0.75][lod], lumps: 0.5 });
  const NC = 12,
    spots = Array.from({ length: NC }, (_, i) => {
      const a = R() * 6.283,
        r = i ? 0.25 + 0.65 * R() : 0;
      return [Math.cos(a) * r, Math.sin(a) * r, i ? 0.12 + 0.16 * R() : 0.3, R()];
    });
  for (let i = 0; i < NC; i++) {
    const Q = rng(seed * 13 + i),
      [x, z, w0, tone] = spots[i],
      w = w0 * [1, 1.1, 1.3][lod],
      h = w * (0.6 + 0.7 * Q()) + 0.04,
      cc = [x, -0.02, z],
      alt = tone < 0.25 ? 1 : 0;
    if (lod === 2 && i > 5) continue;
    if (lod)
      dome(m, Q, cc, w * 0.85, h * 0.85, w * 0.75, 2, {
        part: alt,
        rnd: 0.2 + tone * 0.5,
        ao: lod === 2 ? 0.85 : 0.55,
        jit: 0.2,
      });
    const n = [Math.round(w0 * w0 * 2400), 22, 8][lod],
      k = [0.85, 1.6, 2.4][lod];
    for (let j = 0; j < n; j++) {
      const b = Q() * 6.283,
        el = Q() * 1.4,
        nn = [Math.cos(b) * Math.cos(el), Math.sin(el), Math.sin(b) * Math.cos(el)],
        q = Q(),
        e = 0.8 + 0.4 * Q();
      const p = add(cc, [nn[0] * w * e, nn[1] * h * e, nn[2] * w * e]);
      const d = nrm([nn[0] + (Q() - 0.5), 0.6 + nn[1] * 0.4, nn[2] + (Q() - 0.5)]);
      m.leaf(p, d, 0.055 * k * (0.7 + 0.6 * q), 0.02 * k, [(Q() - 0.5) * 1.5, 1, (Q() - 0.5) * 1.5], {
        part: q < 0.2 ? 1 - alt : alt,
        rnd: clamp(tone * 0.6 + q * 0.4, 0, 1),
        flex: 0.3,
        ao: 0.25 + 0.75 * nn[1],
        n: nrm(add(nn, [(q - 0.5) * 0.8, 0.5, (Q() - 0.5) * 0.8])),
        simple: lod > 0,
      });
    }
  }
  //
  const nb = [50, 22, 8][lod];
  for (let i = 0; i < nb; i++) {
    const a = R() * 6.283,
      r = 0.9 * Math.sqrt(R()),
      L = 0.2 + 0.3 * R(),
      b = R() * 6.283,
      bx = Math.cos(b),
      bz = Math.sin(b),
      p0 = [Math.cos(a) * r, 0, Math.sin(a) * r];
    arcBlade(
      m,
      p0,
      add(p0, [bx * L * 0.2, L * 1.2, bz * L * 0.2]),
      add(p0, [bx * L * 0.7, L * (0.5 + 0.4 * R()), bz * L * 0.7]),
      [0.004, 0.007, 0.016][lod],
      2,
      [-bz, 0.2, bx],
      3,
      R(),
      0.3,
      1,
      [p0[0], -0.3, p0[2]],
    );
  }
  return m;
}

//
export const KINDS = [
  {
    name: 'tussock',
    nv: 3,
    make: (s, l) => tussock(s, l, { n: 120, sub: 3, root: 0.12, spread: 0.6, w: 0.006, droop: 0.45 }),
    flex: 1,
    drape: 0.3,
    pal: 'grass',
    lodD: [7, 20, 110],
  },
  {
    name: 'headed',
    nv: 3,
    make: (s, l) => tussock(s, l, { n: 80, sub: 2, spread: 0.6, w: 0.006, droop: 0.45, seeds: 6, panicle: s % 2 }),
    flex: 1,
    drape: 0.3,
    pal: 'grass',
    lodD: [7, 24, 110],
  },
  {
    name: 'turf',
    nv: 2,
    make: (s, l) => tussock(s, l, { n: 80, spread: 0.7, root: 1.1, w: 0.012, alt: 0.45, droop: 0.5 }),
    flex: 0.7,
    drape: 1,
    pal: 'turf',
    lodD: [5, 14, 70],
  },
  {
    name: 'sedge',
    nv: 2,
    make: (s, l) => tussock(s, l, { n: 80, spread: 0.4, root: 0.15, w: 0.006, alt: 0.5, seeds: 2, droop: 0.35 }),
    flex: 0.9,
    drape: 0.3,
    pal: 'sedge',
    lodD: [7, 20, 110],
  },
  { name: 'fireweed', nv: 2, make: fireweed, flex: 0.7, drape: 0.2, pal: 'weed', lodD: [8, 22, 100] },
  {
    name: 'berry',
    nv: 3,
    make: (s, l) =>
      shrub(s, l, {
        stems: 9,
        spread: 0.9,
        rise: 0.8,
        stem: 0.012,
        kids: [3, 2],
        dens: 55,
        leaf: 0.06,
        w: 0.026,
        alt: 0.4,
      }),
    flex: 0.35,
    drape: 0.5,
    pal: 'berry',
    lodD: [8, 22, 120],
    cast: 1,
  },
  {
    name: 'kinnikinnick',
    nv: 2,
    make: (s, l) =>
      shrub(s, l, {
        stems: 10,
        spread: 4,
        rise: 0.25,
        stem: 0.012,
        kids: [3, 1],
        dens: 60,
        leaf: 0.06,
        w: 0.028,
        kidUp: 0.05,
        alt: 0.25,
        arch: 0.2,
        lk2: 2.4,
      }),
    flex: 0.1,
    drape: 1,
    pal: 'mat',
    lodD: [7, 22, 80],
  },
  {
    name: 'alder',
    nv: 3,
    make: (s, l) =>
      shrub(s, l, {
        stems: 7,
        spread: 0.5,
        rise: 0.95,
        stem: 0.016,
        kids: [4, 2],
        dens: 55,
        leaf: 0.08,
        w: 0.036,
        alt: 0.45,
      }),
    flex: 0.45,
    drape: 0.2,
    pal: 'alder',
    lodD: [10, 30, 160],
    cast: 1,
  },
  { name: 'seedling', nv: 2, make: seedling, flex: 0.3, drape: 0.1, pal: 'seedling', lodD: [10, 45, 140], cast: 1 },
  { name: 'litter', nv: 2, make: litter, flex: 0, drape: 1, pal: 'litter', lodD: [5, 12, 30] },
  {
    name: 'stump',
    nv: 2,
    make: (s, l) => stump(s, l, false),
    flex: 0,
    drape: 0.3,
    pal: 'wood',
    lodD: [10, 30, 160],
    cast: 1,
    solid: 1,
  },
  {
    name: 'stub',
    nv: 2,
    make: (s, l) => stump(s, l, true),
    flex: 0,
    drape: 0.3,
    pal: 'wood',
    lodD: [10, 30, 160],
    cast: 1,
    solid: 1,
  },
  {
    name: 'limb',
    nv: 3,
    make: (s, l) => limb(s, l, false),
    flex: 0,
    drape: 1,
    pal: 'wood',
    lodD: [10, 30, 120],
    cast: 1,
    solid: 1,
  },
  {
    name: 'bole',
    nv: 3,
    make: (s, l) => limb(s, l, true),
    flex: 0,
    drape: 1,
    pal: 'wood',
    lodD: [12, 35, 160],
    cast: 1,
    solid: 1,
  },
  { name: 'stone', nv: 4, make: stone, flex: 0, drape: 0.6, pal: 'stone', lodD: [8, 25, 140], cast: 1, solid: 1 },
  { name: 'sheaf', nv: 3, make: sheaf, flex: 1, drape: 0.8, pal: 'sheaf', lodD: [10, 45, 200] },
  {
    name: 'hummock',
    nv: 4,
    make: LAND8.floor ? tangle : hummock,
    flex: LAND8.floor ? 0.6 : 0.7,
    drape: LAND8.floor ? 0.8 : 1,
    pal: 'hummock',
    lodD: LAND8.floor ? [12, 34, 280] : [12, 30, 260],
    mass: 1,
  },
  {
    name: 'heath',
    nv: 3,
    make: LAND8.floor ? scrub : heath,
    flex: 0.1,
    drape: 1,
    pal: 'heath',
    lodD: LAND8.floor ? [12, 34, 280] : [12, 36, 260],
    mass: 1,
  },
  {
    name: 'sward',
    nv: 4,
    make: (s, l) => GP.sward(Mesh, s, l, carpet),
    lodD: [7.5, 25, 130],
    flex: 0.6,
    drape: 1,
    pal: 'sward',
    mass: 1,
    tall: 0.5,
  },
  {
    name: 'heads',
    nv: 3,
    make: (s, l) => GP.heads(Mesh, s, l),
    lodD: [8, 20, 110],
    flex: 0.8,
    drape: 1,
    pal: 'heads',
    mass: 1,
    tall: 0.6,
  },
  {
    name: 'weed',
    nv: 3,
    make: (s, l) => GP.weed(Mesh, s, l),
    lodD: [6, 18, 110],
    flex: 0.5,
    drape: 1,
    pal: 'forb',
    mass: 1,
    tall: 0.5,
  },
  {
    name: 'bush',
    nv: 4,
    make: (s, l) => GP.bush(Mesh, s, l),
    lodD: [8, 22, 130],
    flex: 0.3,
    drape: 1,
    pal: 'bush',
    mass: 1,
    tall: 0.9,
  },
  {
    name: 'bloom',
    nv: 2,
    make: (s, l) => GP.bloom(Mesh, s, l),
    lodD: [9, 22, 80],
    flex: 0.8,
    drape: 1,
    pal: 'bloom',
    mass: 1,
    tall: 0.3,
  },
  {
    name: 'bloom2',
    nv: 2,
    make: (s, l) => GP.bloom(Mesh, s, l),
    lodD: [9, 22, 80],
    flex: 0.8,
    drape: 1,
    pal: 'bloom2',
    mass: 1,
    tall: 0.3,
  },
  {
    name: 'bloom3',
    nv: 2,
    make: (s, l) => GP.bloom(Mesh, s, l),
    lodD: [9, 22, 80],
    flex: 0.8,
    drape: 1,
    pal: 'bloom3',
    mass: 1,
    tall: 0.3,
  },
  {
    name: 'grit',
    nv: 3,
    make: (s, l) => GP.grit(Mesh, s, l, 1),
    lodD: [6, 16, 60],
    flex: 0,
    drape: 1,
    pal: 'grit',
    grit: 1,
  },
  {
    name: 'stones',
    nv: 2,
    make: (s, l) => GP.grit(Mesh, s, l, 0.2),
    lodD: [8, 18, 60],
    flex: 0,
    drape: 1,
    pal: 'grit',
    grit: 1,
  },
  {
    name: 'meadow',
    nv: 4,
    make: (s, l) => meadow(Mesh, s, l, carpet, dome),
    lodD: [7.5, 25, 130],
    flex: 0.6,
    drape: 1,
    pal: 'meadow',
    mass: 1,
    tall: 0.5,
  },
  ...wakeKinds(Mesh),
  ...wearKinds(Mesh, carpet, dome),
];
KINDS.forEach((k, i) => (k.i = i));
export const K = Object.fromEntries(KINDS.map((k) => [k.name, k.i]));
