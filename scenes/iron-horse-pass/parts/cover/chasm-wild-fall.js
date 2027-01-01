//
//
//
import { clamp, mix, ss, vn, rng, gauss } from '../forest/snoise.js';
import { clifftop } from '../forest/chasm-wild-top.js';
import { Mesh } from './shapes.js';
import { WPAL } from './wear/index.js';

//
const FALL = { L: 8, r: 0.4, y: 0.3 };
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const Z3 = [0, 0, 0];
//
const GREY = 4,
  BARK = 0;
const lit = (t, n) => 0.35 + 0.5 * clamp(n[1] * 0.8 + 0.4, 0, 1);

function tube(m, pts, rad, S, part, jit) {
  let prev = -1,
    ref = Math.abs(nrm(sub(pts[1], pts[0]))[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  for (let k = 0; k < pts.length; k++) {
    const tg = nrm(sub(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)])),
      s = nrm(cross(tg, ref)),
      u = cross(s, tg),
      base = m.n,
      t = k / (pts.length - 1);
    ref = u;
    for (let j = 0; j < S; j++) {
      const a = (j / S) * 6.2832,
        n = add(
          s.map((x) => x * Math.cos(a)),
          u,
          Math.sin(a),
        );
      m.vert(add(pts[k], n, rad[k] * (jit ? jit(j, k) : 1)), Z3, n, 0, lit(t, n), part, 0.5);
    }
    if (k)
      for (let j = 0; j < S; j++) {
        const j1 = (j + 1) % S;
        m.i.push(prev + j, prev + j1, base + j1, prev + j, base + j1, base + j);
      }
    prev = base;
  }
}

//
function fallen(v, lod) {
  const R = rng(911 + v * 77),
    m = new Mesh(),
    far = lod > 1,
    S = far ? 6 : 10,
    s3 = far ? 3 : 5;
  const { L, r: r0, y } = FALL,
    ph = R() * 6,
    bow = (v ? -1 : 1) * 0.35;
  const at = (t) => [(t - 0.5) * L, y + 0.12 * Math.sin(t * 4 + ph), bow * Math.sin(t * 3.1)];
  const rad = (t) => r0 * (1 - 0.55 * t ** 1.3) * (1 + 0.07 * Math.sin(t * 15 + ph));
  const K = far ? 6 : 14,
    pts = [],
    rr = [];
  for (let k = 0; k <= K; k++) {
    pts.push(at(k / K));
    rr.push(rad(k / K));
  }
  tube(m, pts, rr, S, GREY, (j, k) => 0.92 + 0.16 * (((j * 7 + k * 5 + v) % 6) / 5));
  //
  const under = (t0, t1, off) => {
    const q = [0, 0.2, 0.5, 0.8, 1].map((u) => mix(t0, t1, u));
    tube(
      m,
      q.map((t) => add(at(t), off, rad(t))),
      q.map((t, i) => rad(t) * [0.6, 0.95, 1.0, 0.95, 0.6][i]),
      S,
      BARK,
    );
  };
  under(0.03, 0.8, [0, -0.2, 0.08]);
  under(0.05, 0.3, [0, 0.08, -0.14]);
  under(0.45, 0.62, [0, 0.06, 0.14]);
  const splinters = (t, sg, n) => {
    const p = at(t),
      r = rad(t);
    tube(m, [p, add(p, [sg * 0.15, 0, 0])], [r, r * 0.4], S, GREY);
    for (let i = 0; i < (far ? 3 : n); i++) {
      const a = R() * 6.283,
        o = [0, Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6],
        b = add(add(p, o), [-sg * 0.1, 0, 0]);
      tube(m, [b, add(b, [sg * (0.4 + 0.8 * R()), o[1] * 0.5, o[2] * 0.5])], [r * 0.42, 0.03], 4, GREY);
    }
  };
  splinters(0, -1, 5);
  splinters(1, 1, 3);
  for (let w = 0; w < 7; w++) {
    const t = mix(0.35, 0.95, (w + R() * 0.6) / 7),
      u = (t - 0.35) / 0.65,
      a0 = R() * 6.283;
    for (let i = 0; i < 3; i++) {
      const a = a0 + i * 2.09 + (R() - 0.5) * 0.8,
        cy = Math.cos(a),
        cz = Math.sin(a),
        q = R();
      if (q < 0.2) continue;
      const len = (q < 0.6 ? 0.5 : mix(1.4, 0.8, u)) * (0.7 + 0.5 * R()),
        p = at(t);
      const e = add(p, nrm([0.4 + 0.5 * u, cy, cz]), len);
      e[1] = clamp(e[1], p[1] - 0.9, p[1] + 0.6);
      const mid = add(p, sub(e, p), 0.5);
      mid[1] -= 0.1 * len;
      mid[0] -= 0.12 * len;
      const r = Math.max(0.09, rad(t) * 0.42);
      tube(m, [p, mid, e], [r, r * 0.75, r * 0.35], s3, GREY);
    }
  }
  return m;
}

//
//
function snag(v, lod) {
  const R = rng(517 + v * 13),
    m = new Mesh(),
    S = lod > 1 ? 8 : 12,
    ph = R() * 6.28,
    r0 = 0.45;
  const side = (a) => 0.5 + 0.5 * Math.cos(a - ph);
  const tear = Array.from(
    { length: S },
    (_, j) => 0.9 + 1.0 * side((j / S) * 6.2832) ** 1.5 * (0.6 + 0.5 * R()) + 0.15 * R(),
  );
  const ring = (k, part) => {
    const base = m.n;
    for (let j = 0; j < S; j++) {
      const a = (j / S) * 6.2832,
        fl = Math.max(0, Math.cos(a * 5 + ph)) ** 2;
      const [y, r] = [
        [-0.6, 1.5 + 0.8 * fl],
        [0.2, 1.15 + 0.5 * fl],
        [0.6, 1.02],
        [0.75 + 0.5 * side(a + 2) + (0.2 * ((j * 7) % 3)) / 2, 1.0],
        [0.6, 0.95],
        [tear[j], 0.92 - 0.35 * (tear[j] - 0.9)],
      ][k];
      m.vert(
        [Math.cos(a) * r * r0, y, Math.sin(a) * r * r0],
        Z3,
        nrm([Math.cos(a), k < 2 ? 0.6 : 0.15, Math.sin(a)]),
        0,
        0.4 + 0.45 * clamp(y / 1.5 + 0.2, 0, 1),
        part,
        0.5,
      );
    }
    return base;
  };
  const join = (p, q) => {
    for (let j = 0; j < S; j++) {
      const j1 = (j + 1) % S;
      m.i.push(p + j, q + j, q + j1, p + j, q + j1, p + j1);
    }
  };
  const b = [0, 1, 2, 3].map((k) => ring(k, BARK));
  for (let k = 1; k < 4; k++) join(b[k - 1], b[k]);
  const g0 = ring(4, GREY),
    g1 = ring(5, GREY);
  join(g0, g1);
  const c = m.vert([0, 0.95, 0], Z3, [0, 1, 0], 0, 0.8, GREY, 0.5);
  for (let j = 0; j < S; j++) m.i.push(c, g1 + ((j + 1) % S), g1 + j);
  for (let i = 0; i < 5; i++) {
    const a = ph + (R() - 0.5) * 2.6,
      p = [Math.cos(a) * 0.25, 0.8, Math.sin(a) * 0.25],
      h = 1.3 + 0.9 * side(a) * (0.6 + 0.4 * R());
    tube(m, [p, [p[0] * 1.1, (0.8 + h) / 2, p[2] * 1.1], [p[0] * 1.4, h, p[2] * 1.4]], [0.17, 0.11, 0.025], 4, GREY);
  }
  return m;
}

//
function tangle(v, lod) {
  const R = rng(377 + v * 31),
    m = new Mesh();
  for (let i = 0; i < (lod > 1 ? 4 : 7); i++) {
    const a = R() * 6.283,
      L = 1.4 + 1.6 * R(),
      c = [(R() - 0.5) * 1.6, 0.15 + 0.3 * R() * (i / 7), (R() - 0.5) * 1.2],
      d = [Math.cos(a), (R() - 0.3) * 0.4, Math.sin(a)];
    const p = add(c, d, -L / 2),
      e = add(c, d, L / 2),
      r = 0.07 + 0.06 * R();
    p[1] = Math.max(0.05, p[1]);
    e[1] = Math.max(0.05, e[1]);
    tube(m, [p, add(c, [0, 0.1, 0.2 * (R() - 0.5)]), e], [r, r * 0.8, r * 0.4], 4, i % 4 ? GREY : BARK);
  }
  return m;
}

function kinds(K, KINDS) {
  if (K.cwfall !== undefined) return;
  const g = [0.2, 0.195, 0.185];
  WPAL.cwfall = [g, g, g, g, g, g];
  const def = (name, make, drape, lodD) => {
    const k = {
      name,
      nv: 2,
      make: (s, l) => make(s % 10, l),
      lodD,
      flex: 0,
      drape,
      pal: 'cwfall',
      cast: 1,
      solid: 1,
      i: KINDS.length,
    };
    KINDS.push(k);
    K[name] = k.i;
  };
  def('cwfall', fallen, 1, [0, 140, 320]);
  def('cwsnag', snag, 0.2, [0, 120, 260]);
  def('cwtangle', tangle, 1, [0, 90, 200]);
}

//
export function topCover(ctx, S, P, K, KINDS, out, where, ST) {
  const C = clifftop(S, ctx);
  if (!C) return null;
  kinds(K, KINDS);
  const R = rng(4417),
    c0 = C.c0;
  //
  const quiet = (a, l) => ss(0.0, 0.35, vn(a / 6, l / 9, 931) + 0.25);
  const give = (s, l, w = 0) => {
    const a = s - c0;
    if (l < 4) return 0;
    return Math.max(C.bare(a, l, w), l > 9 ? 0.6 * quiet(a, l) : 0);
  };
  if (P?.data && P.where) {
    const D = P.data,
      ctr = C.at(-18, 24);
    for (let i = 0; i < P.n; i++) {
      const o = i * ST;
      if (D[o + 3] <= 0 || Math.abs(D[o] - ctr[0]) > 32 || Math.abs(D[o + 2] - ctr[2]) > 32) continue;
      const k = KINDS[D[o + 7] >> 2];
      if (!k || k.solid || k.grit || /^wake/.test(k.name)) continue;
      const { s, lat: l } = S.track(D[o], D[o + 2]),
        a = s - c0;
      if (!(a > -31 && a < -3 && l > 5 && l < 46)) continue;
      const m = C.bare(a, l, Math.min(1.4, D[o + 3] * 0.8));
      if (m <= 0.05) continue;
      if (m > 0.55 + 0.3 * ((i * 0.618034) % 1)) {
        D[o + 1] -= 2000;
        D[o + 3] = 0;
        D[o + 5] = 0;
      } else D[o + 5] *= 1 - 0.7 * m;
    }
  }
  const bark = () => {
    for (;;) {
      const s = R();
      if ((((s * 3.7) % 1) * 5.3) % 1 < 0.7) return s;
    }
  };
  const grad = (p) =>
    [(C.H(p[0] + 0.7, p[2]) - C.H(p[0] - 0.7, p[2])) / 1.4, (C.H(p[0], p[2] + 0.7) - C.H(p[0], p[2] - 0.7)) / 1.4].map(
      (g) => clamp(g, -0.8, 0.8),
    );
  const emit = (k, v, a, l, p, sc, sy, yaw, g, seed, tint = 0.5, dark = 0) => {
    out.push(p[0], p[1], p[2], sc, yaw, sy, seed, k * 4 + v, g[0], g[1], tint, dark);
    where.push(c0 + a, l);
  };
  for (const t of C.trunks) {
    const dx = t.B[0] - t.A[0],
      dz = t.B[2] - t.A[2],
      L = Math.hypot(dx, dz),
      g = (t.B[1] - t.A[1]) / L,
      k = L / FALL.L;
    emit(
      K.cwfall,
      t.kind,
      (t.g[0] + t.g[2]) / 2,
      (t.g[1] + t.g[3]) / 2,
      t.A.map((v, i) => (v + t.B[i]) / 2),
      k,
      Math.max(k, 0.95),
      Math.atan2(-dz, dx),
      [(dx / L) * g, (dz / L) * g],
      bark(),
    );
    for (let i = 0; i < 3; i++) {
      const u = 0.5 + 0.6 * R(),
        a = mix(t.g[0], t.g[2], u) + gauss(R),
        l = mix(t.g[1], t.g[3], u) + (i % 2 ? 1.3 : -1.3) * (0.6 + R());
      if (!C.ground(a, l, 4, 0.8)) continue;
      const p = C.at(a, l, C.bedAt(a, l)),
        c = 0.9 + 0.4 * R();
      emit(K.cwtangle, i % 2, a, l, p, c, c, R() * 6.283, grad(p), bark());
    }
  }
  C.stumps.forEach((t, i) =>
    emit(
      K.cwsnag,
      i % 2,
      t.a,
      t.l,
      [t.p[0], t.p[1] - 0.05, t.p[2]],
      t.r / 0.45,
      t.h / 2,
      R() * 6.283,
      grad(t.p),
      bark(),
    ),
  );
  //
  const shrub = (name, a, l, w, h, tone, dark) => {
    const k = K[name];
    if (k === undefined || !C.ground(a, l, 6, 0.9) || C.room(a, l) < 0.1 || C.bare(a, l, 0.3, false) > 0.45) return;
    const p = C.at(a, l),
      sap = name === 'cwsap',
      b = sap ? 2.5 : 1.6;
    h = Math.min(h, C.cap(a, l) / (sap ? 1.05 : 1.15));
    if (h < 0.3) return;
    const g = grad(p);
    p[1] -= 0.1 * w + 0.3 * w * Math.hypot(...g);
    emit(
      k,
      (R() * 2) | 0,
      a,
      l,
      p,
      w / b,
      h / b,
      R() * 6.283,
      g,
      (((R() * 5) | 0) + 0.25 + 0.65 * R()) / 5.77,
      clamp(tone, 0, 0.99) + 4,
      dark,
    );
  };
  for (const q of C.clumps) {
    const an = R() * 6.283,
      tone = R() * 0.6,
      ca = Math.cos(an),
      sa = Math.sin(an);
    for (let i = 0; i < q.n; i++) {
      const d = i ? (0.3 + 1.1 * R() ** 1.3) * q.sp : 0,
        e = i ? gauss(R) * q.sp * 0.45 : 0,
        f = 1 - 0.5 * clamp(d / (q.sp * 1.4), 0, 1);
      const a = q.a + ca * d - sa * e,
        l = q.l + (sa * d + ca * e) * 0.7,
        h = q.h * f * (0.8 + 0.35 * R());
      const name = q.kind === 'cwsap' && i > 2 ? 'cwbrush' : i && R() < 0.2 ? 'cwsage' : q.kind;
      shrub(name, a, l, name === 'cwsap' ? h * 1.2 : 1.1 + 0.6 * h, h, tone + R() * 0.3, 0.2 + 0.2 * R());
    }
  }
  return give;
}
