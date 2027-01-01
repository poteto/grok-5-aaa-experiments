import { REGION, ss } from './coat.js';
import { NOSE, FACE_MAT, patch, castIn, grad, toModelDir } from './head_geom.js';
import { add, scale, madd, lerp, clamp } from '../../engine/math.js';

export function nostril(x, y) {
  const ax = Math.abs(x);
  const hx = (ax - 0.4) / 0.19,
    hy = (y + 0.04 - 0.25 * (ax - 0.4)) / 0.23;
  const hole = Math.hypot(hx, hy) - 1;
  const t = clamp((ax - 0.45) / 0.6, 0, 1);
  const sy = -0.02 - 0.34 * t * t - 0.04 * t;
  const slit = Math.abs(y - sy) / lerp(0.14, 0.08, t) - 1 + (ax < 0.45 ? (0.45 - ax) * 10 : 0);
  return Math.min(hole, slit);
}

function noseField() {
  const [rx, ry, rz] = NOSE.r;
  return (x, y, z) => {
    const ny = y / ry;
    const wz = rz * (1 - 0.44 * ss(0.45, -1.1, ny));
    const nx = x / (x > 0 ? rx : rx * lerp(1.1, 1.7, ss(-0.7, 0.5, ny)));
    const vy = ny > 0 ? ny * 1.12 : ny;
    const a = Math.abs(nx),
      b = Math.abs(vy),
      c = Math.abs(z / wz),
      e = 2.2;
    const k = Math.pow(a ** e + b ** e + c ** e, 1 / e);
    let d = (k - 1) * 0.01;
    const zx = z / rz,
      ax = Math.abs(zx);
    d += 0.0009 * Math.exp(-((z / 0.0013) ** 2)) * ss(0.5, -0.5, ny) * ss(-0.3, 0.5, nx);
    d -= 0.0004 * Math.exp(-(((ax - 0.68) / 0.3) ** 2 + ((ny - 0.12) / 0.3) ** 2)) * ss(-0.3, 0.4, nx);
    const front = ss(0.0, 0.6, nx);
    if (front > 0) d += (0.002 - 0.0016 * ss(0.4, 0.8, ax)) * ss(0.9, -0.6, nostril(zx, ny)) * front;
    return d;
  };
}

export function buildNose({ skel }) {
  const f = noseField(),
    [rx, ry, rz] = NOSE.r,
    C = NOSE.C;
  const NU = 24,
    NV = 56;
  const m = patch(
    skel,
    1,
    NU,
    NV,
    (i, j) => {
      const th = 0.03 + Math.pow(i / NU, 1.2) * 2.1,
        ph = (j / NV) * 2 * Math.PI;
      const dir = [Math.cos(th), Math.sin(th) * Math.sin(ph), Math.sin(th) * Math.cos(ph)];
      const o = [-0.002, 0, 0];
      const q = castIn(f, madd(o, dir, 0.03), scale(dir, -1), 0.03, 0.0004) || o;
      return { p: add(C, q), q, dir };
    },
    { wrap: true, hint: (p, v) => v.dir, normals: (v) => grad(f, v.q, 0.0007) },
  );
  return {
    pos: m.pos,
    nrm: m.nrm,
    idx: m.idx,
    count: m.count,
    attr: (i) => {
      const q = m.V[i].q;
      return {
        len: 0,
        density: 0,
        clump: 0,
        stiff: 0.5,
        comb: toModelDir([1, 0, 0]),
        root: [0.03, 0.027, 0.026],
        tip: [0.03, 0.027, 0.026],
        region: REGION.nose,
        mat: FACE_MAT.nose,
        loc: [q[2] / rz, q[1] / ry, q[0] / rx],
        bones: [['head', 1]],
      };
    },
  };
}

export function buildLips({ skel, solid, faceCoat, lipV }) {
  const N = 30,
    path = [];
  const front = NOSE.C[0] + 0.002;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const u = lerp(0.08, front - 0.012, Math.min(1, t / 0.8));
    const ang = t > 0.8 ? (((t - 0.8) / 0.2) * Math.PI) / 2 : 0;
    const v = lipV(u + 0.012 * Math.sin(ang));
    const dir = [Math.sin(ang), 0, Math.cos(ang)];
    const hit = castIn(solid, madd([u, v, 0], dir, 0.06), scale(dir, -1), 0.06, 0.0007);
    if (hit) path.push({ p: hit, n: grad(solid, hit, 0.0015), t });
  }
  return [1, -1].map((sg) => {
    const m = patch(
      skel,
      sg,
      path.length - 1,
      2,
      (i, j) => {
        const { p, n, t } = path[i];
        const wdt = 0.0009 * ss(0, 0.3, t) + 0.0002;
        const off = (j - 1) * wdt;
        const lift = j === 1 ? 0.0011 * ss(0, 0.3, t) - 0.0004 * (1 - ss(0, 0.2, t)) : -0.0006;
        return { p: madd([p[0], p[1] + off, p[2]], n, lift), n, t, j };
      },
      { hint: (p, v) => v.n, normals: (v) => v.n },
    );
    return {
      pos: m.pos,
      nrm: m.nrm,
      idx: m.idx,
      count: m.count,
      attr: (i) => {
        const v = m.V[i],
          s = faceCoat(v.p[0], v.p[1], v.p[2], v.n, sg);
        return {
          len: 0,
          density: 0,
          clump: 0,
          stiff: 0.5,
          comb: toModelDir([-1, 0, 0]),
          root: s.root,
          tip: s.tip,
          region: REGION.muzzle,
          mat: FACE_MAT.lip,
          loc: [v.t, v.j - 1, 0],
          bones: [
            ['head', 0.85],
            ['jaw', 0.15],
          ],
        };
      },
    };
  });
}
