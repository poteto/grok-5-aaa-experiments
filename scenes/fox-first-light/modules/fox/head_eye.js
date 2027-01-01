import { REGION, ss } from './coat.js';
import {
  EYE,
  FACE_MAT,
  lidTop,
  lidBot,
  lidShut,
  eyeToHead,
  eyeSurface,
  patch,
  castIn,
  grad,
  toModelDir,
} from './head_geom.js';
import { sub, scale, madd, lerp, mix3, norm, dot } from '../../engine/math.js';

const { R, C, A, X, Y, G, GX, GY, half } = EYE;

function onBall(x, y, pad) {
  const r2 = x * x + y * y;
  let z = Math.sqrt(Math.max(R * EYE.rs * (R * EYE.rs) - r2, R * R * 0.04));
  for (let k = 0; k < 3; k++) {
    const l = Math.hypot(x, y, z),
      dx = (X[0] * x + Y[0] * y + A[0] * z) / l,
      dy = (X[1] * x + Y[1] * y + A[1] * z) / l,
      dz = (X[2] * x + Y[2] * y + A[2] * z) / l;
    const c = dx * G[0] + dy * G[1] + dz * G[2];
    const r = R * eyeSurface(Math.min(1, c + 0.04));
    z = Math.sqrt(Math.max(r * r - r2, R * R * 0.04));
  }
  return z + pad;
}

export function buildEyes({ skel, solid, faceCoat }) {
  const out = [];
  const NS = 44;
  const cols = [];
  for (let j = 0; j < NS; j++) {
    const th = (j / NS) * 2 * Math.PI,
      upper = j < NS / 2;
    const x = half * Math.cos(th);
    const y = upper ? lidTop(x) : lidBot(x);
    const corner = Math.abs(Math.cos(th));
    const ox = Math.cos(th) * 0.75,
      oy = Math.sin(th),
      ol = Math.hypot(ox, oy);
    cols.push({
      x,
      y,
      upper,
      corner,
      ox: ox / ol,
      oy: oy / ol,
      shut: lidShut(x) + (upper ? -0.0006 : 0.0004) * (1 - 0.7 * corner),
    });
  }
  const reach = (c) => lerp(0.0092, 0.0082, c.corner);
  for (const c of cols)
    c.skin = (d) => {
      const hit = castIn(solid, eyeToHead(c.x + c.ox * d, c.y + c.oy * d, 0.03), scale(A, -1), 0.06, 0.0008);
      return hit ? dot(sub(hit, C), A) : 0;
    };
  const rings = [
    [-0.0003, 0, -0.001],
    [0.0, 0, 0.0002],
    [0.0004, 0, 0.0009],
    [0.0011, 0.08, 0.001],
    [0.0022, 0.25, 0.0009],
    [0.0036, 0.5, 0.0007],
    [0.0056, 0.78, 0.0004],
    [0.0078, 0.95, 0.0001],
    [0.01, 1.0, -0.0018],
  ];
  const last = rings.length - 1;
  const dist = (c, d0) => d0 * (d0 > 0.002 ? reach(c) / 0.01 : 1);
  for (const c of cols) {
    c.heavy = (c.upper ? 1.1 : 0.65) * (1 - 0.4 * c.corner ** 4);
    c.z0 = onBall(c.x, c.y, 0.0004);
    const dE = dist(c, 0.0078);
    c.dE = dE;
    c.zE = c.skin(dE);
    const lift0 = 0.2 * Math.max(0, c.zE - c.z0 - 0.0005);
    c.lift0 = lift0;
  }
  let sm = cols.map((c) => c.lift0);
  for (let it = 0; it < 6; it++) sm = sm.map((v, j) => (sm[(j + NS - 1) % NS] + 2 * v + sm[(j + 1) % NS]) / 4);
  cols.forEach((c, j) => (c.lift0 = sm[j]));
  const grid = rings.map(([d0, k, lift], i) =>
    cols.map((c) => {
      const d = dist(c, d0);
      const x = c.x + c.ox * d,
        y = c.y + c.oy * d;
      const th = lift * (lift > 0 ? c.heavy : 1);
      const inside = Math.hypot(x, y) < R * 0.97;
      const zb = onBall(x, y, 0.0004);
      const zs = c.skin(Math.max(d, 0));
      const f = Math.min(1, Math.max(0, d / c.dE));
      const follow = Math.max(zb, lerp(c.z0 + c.lift0, c.zE, f));
      let z = lerp(Math.max(follow, zb + c.lift0 * (1 - f)), zs, k) + th;
      if (i === 0) z = zb + th;
      if (i > 0 && i < last && inside) z = Math.max(z, onBall(x, y, 0.0005));
      if (i >= 4 && i < last) z = Math.max(z, zs + (i === 4 ? -0.0004 : 0.0002));
      const fall = i <= 3 ? 1 : Math.max(0, 1 - (i - 3) / 4.5);
      const yc = y + (c.shut - c.y) * fall;
      let zc = z;
      if (fall > 0) {
        const over = c.upper ? 0.0006 : 0.0001,
          zbc = onBall(x, yc, 0.0004);
        zc = i <= 3 ? zbc + th + over + (i ? c.lift0 : 0) : z + (zbc - zb) * (1 - k) + 0.0007 * fall;
        if (i > 0 && Math.hypot(x, yc) < R) zc = Math.max(zc, onBall(x, yc, 0.0012));
      }
      return { p: eyeToHead(x, y, z), pc: eyeToHead(x, yc, zc), x, y, z, d, i, c };
    }),
  );
  for (let it = 0; it < 4; it++)
    for (let i = 3; i < last - 1; i++) {
      const row = grid[i],
        zs_ = row.map((q) => q.z);
      row.forEach((q, j) => {
        q.z = (zs_[(j + NS - 1) % NS] + 2 * zs_[j] + zs_[(j + 1) % NS]) / 4;
        q.p = eyeToHead(q.x, q.y, q.z);
      });
    }
  const surf = (l) =>
    madd(
      C,
      [0, 1, 2].map((k) => GX[k] * l[0] + GY[k] * l[1] + G[k] * l[2]),
      R * eyeSurface(l[2]),
    );
  for (const sg of [1, -1]) {
    const sd = sg > 0 ? 'R' : 'L';
    const NR = 12;
    const ball = patch(
      skel,
      sg,
      NR,
      24,
      (i, j) => {
        const th = 0.02 + (i / NR) * 1.35,
          ph = (j / 24) * 2 * Math.PI;
        const l = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
        const dir = [0, 1, 2].map((k) => GX[k] * l[0] + GY[k] * l[1] + G[k] * l[2]);
        return { p: surf(l), dir, l };
      },
      { wrap: true, hint: (p, q) => q.dir, normals: (q) => q.dir },
    );
    const sink = toModelDir(scale(A, -0.004), sg);
    out.push({
      pos: ball.pos,
      nrm: ball.nrm,
      idx: ball.idx,
      count: ball.count,
      attr: (i) => ({
        len: 0,
        density: 0,
        clump: 0,
        stiff: 0.5,
        comb: toModelDir(G, sg),
        root: [0.05, 0.03, 0.015],
        tip: [0.05, 0.03, 0.015],
        region: REGION.eye,
        mat: FACE_MAT.eye,
        loc: ball.V[i].l,
        blink: sink,
        bones: [['eye' + sd, 1]],
      }),
    });
    const m = patch(skel, sg, last, NS, (i, j) => grid[i][j], { wrap: true, hint: () => A });
    m.V.forEach((q, k) => {
      const t = ss(0.0015, 0.0055, q.d);
      if (t <= 0) return;
      const n0 = [m.nrm[k * 3], m.nrm[k * 3 + 1], m.nrm[k * 3 + 2]];
      m.nrm.set(norm(mix3(n0, toModelDir(grad(solid, q.p, 0.002), sg), t)), k * 3);
    });
    const attrs = m.V.map((q) => {
      const s = faceCoat(q.p[0], q.p[1], q.p[2], A, sg);
      s.comb = toModelDir(s.combH, sg);
      delete s.combH;
      s.region = REGION.head;
      s.blink = toModelDir(sub(q.pc, q.p), sg);
      s.bones = [['head', 1]];
      s.mat = FACE_MAT.lid;
      s.loc = [q.d * 1000, q.c.upper ? 1 : -1, q.c.x / half];
      const fwd = 0.0015 * ss(0.2, 0.8, -q.c.x / half) + (q.c.upper ? 0.0004 : 0);
      s.len = lerp(0.0024, 0.0045, ss(0.003, 0.008, q.d));
      s.density = 1.5 * ss(0.0018 + fwd, 0.0038 + fwd, q.d);
      return s;
    });
    out.push({ pos: m.pos, nrm: m.nrm, idx: m.idx, count: m.count, attr: (i) => attrs[i] });
  }
  return out;
}
