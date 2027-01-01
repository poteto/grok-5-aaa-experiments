//
import { albedoOf, barkOf, transmitK } from './catalog.js';
import { mulberry } from './grow.js';

class Soup {
  constructor(n) {
    this.p = new Float32Array(n * 3);
    this.c = new Float32Array(n * 3);
    this.n = 0;
  }
  v(x, y, z, c) {
    if (this.n * 3 + 3 > this.p.length) {
      const p = new Float32Array(this.p.length * 2),
        q = new Float32Array(this.p.length * 2);
      p.set(this.p);
      q.set(this.c);
      this.p = p;
      this.c = q;
    }
    const o = this.n++ * 3;
    this.p[o] = x;
    this.p[o + 1] = y;
    this.p[o + 2] = z;
    this.c[o] = c[0];
    this.c[o + 1] = c[1];
    this.c[o + 2] = c[2];
  }
  //
  kite(cx, cy, cz, ax, ay, az, sx, sy, sz, col) {
    this.v(cx - ax, cy - ay, cz - az, col);
    this.v(cx + sx, cy + sy, cz + sz, col);
    this.v(cx + ax, cy + ay, cz + az, col);
    this.v(cx - ax, cy - ay, cz - az, col);
    this.v(cx + ax, cy + ay, cz + az, col);
    this.v(cx - sx, cy - sy, cz - sz, col);
  }
  mesh(extra, perV) {
    const positions = this.p.slice(0, this.n * 3);
    return {
      positions,
      indices: Uint32Array.from({ length: this.n }, (_, i) => i),
      ...(perV ? { albedo: this.c.slice(0, this.n * 3) } : {}),
      ...extra,
    };
  }
}
function frameOf(ax, ay, az) {
  const l = Math.hypot(ax, ay, az) || 1;
  ax /= l;
  ay /= l;
  az /= l;
  let hx = az,
    hz = -ax,
    h = Math.hypot(hx, hz);
  if (h < 0.05) {
    hx = 1;
    hz = 0;
    h = 1;
  }
  hx /= h;
  hz /= h;
  const ux = -hz * ay,
    uy = hz * ax - hx * az,
    uz = hx * ay; //
  return { d: [ax, ay, az], l, x: [hx, 0, hz], y: [ux, uy, uz] };
}

function foliage(B, lev, sub, ref) {
  const F = B.F[lev],
    d = F.d,
    larch = B.g.species === 'larch',
    S = new Soup(F.n * 12 * Math.max(1, sub) + 6),
    R = mulberry(lev * 77 + 5);
  const col = [0, 0, 0];
  for (let e = 0; e < F.n; e++) {
    const o = e * B.LS,
      cx = d[o],
      cy = d[o + 1],
      cz = d[o + 2],
      w = d[o + 3],
      ax = d[o + 4],
      ay = d[o + 5],
      az = d[o + 6],
      kind = d[o + 8],
      tn = d[o + 10];
    const k = (larch ? 0.9 : 0.8) * (0.9 + 0.2 * d[o + 20]);
    col[0] = ref[0] * k;
    col[1] = ref[1] * k * (larch ? 1 - 0.05 * tn : 1);
    col[2] = ref[2] * k;
    const f = frameOf(ax, ay, az);
    if (!sub) {
      const s = 0.8 * w * 1.1; //
      S.kite(cx, cy, cz, ax, ay, az, f.x[0] * s, 0, f.x[2] * s, col);
      S.kite(cx, cy, cz, ax, ay, az, f.y[0] * s, f.y[1] * s, f.y[2] * s, col);
      continue;
    }
    const area = 2 * f.l * w,
      each = (area / sub) * 1.5;
    for (let j = 0; j < sub; j++) {
      const u = (j + R()) / sub,
        t = u * 2 - 1,
        W = w * (1 - 0.5 * Math.abs(t)),
        an = R() * 6.283,
        ca = Math.cos(an),
        sa = Math.sin(an);
      let rx = f.x[0] * ca + f.y[0] * sa,
        ry = f.y[1] * sa,
        rz = f.x[2] * ca + f.y[2] * sa,
        dx,
        dy,
        dz,
        asp = 2.2;
      let px = cx + ax * t,
        py = cy + ay * t,
        pz = cz + az * t;
      if (kind === 1 || kind === 2) {
        const sg = j & 1 ? 1 : -1;
        dx = f.d[0] * 0.7 + f.x[0] * sg * 0.8 + f.y[0] * (R() - 0.5) * 0.6;
        dy = f.d[1] * 0.7 + f.y[1] * (R() - 0.5) * 0.6 - (kind === 2 ? 0.3 : 0.05);
        dz = f.d[2] * 0.7 + f.x[2] * sg * 0.8 + f.y[2] * (R() - 0.5) * 0.6;
        px += f.x[0] * sg * W * 0.8;
        pz += f.x[2] * sg * W * 0.8;
        py += (R() - 0.5) * W;
      } else {
        const q = kind === 3 ? 0.9 : 0.5;
        dx = f.d[0] + rx * q;
        dy = f.d[1] + ry * q - (kind === 0 ? 0.35 : 0);
        dz = f.d[2] + rz * q;
        px += rx * W;
        py += ry * W;
        pz += rz * W;
      }
      const g = frameOf(dx, dy, dz),
        hl = Math.sqrt((each * asp) / 2),
        hw = each / (2 * hl);
      const b = R() * 3.14,
        cb = Math.cos(b) * hw,
        sb = Math.sin(b) * hw;
      S.kite(
        px,
        py,
        pz,
        g.d[0] * hl,
        g.d[1] * hl,
        g.d[2] * hl,
        g.x[0] * cb + g.y[0] * sb,
        g.y[1] * sb,
        g.x[2] * cb + g.y[2] * sb,
        col,
      );
    }
  }
  return S.n
    ? S.mesh({ transmit: ref.map((v, i) => v * 0.88 * transmitK(B.g.species)[i]), rough: 0.6, f0: 0.03 }, true)
    : null;
}

function woodwork(B, lev, sides, col) {
  const S = new Soup(2000),
    dead = barkOf(B.g, true);
  const ring = (P, f, j) => {
    const a = (j / sides) * 6.2832,
      c = Math.cos(a) * P[3],
      s = Math.sin(a) * P[3];
    return [P[0] + f.x[0] * c + f.y[0] * s, P[1] + f.y[1] * s, P[2] + f.x[2] * c + f.y[2] * s];
  };
  for (const T of B.g.trunks) {
    const P = T.pts,
      n = P.length - 1,
      f = frameOf(P[n][0] - P[0][0], P[n][1] - P[0][1], P[n][2] - P[0][2]);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < sides; j++) {
        const c = P[i][1] > T.deadFrom && !T.log ? dead : col,
          a = ring(P[i], f, j),
          b = ring(P[i], f, j + 1),
          e = ring(P[i + 1], f, j),
          g = ring(P[i + 1], f, j + 1);
        for (const q of [a, b, e, e, b, g]) S.v(q[0], q[1], q[2], c);
      }
  }
  const W = B.W[lev],
    d = W.d;
  for (let e = 0; e < W.n; e++) {
    const o = e * B.LS,
      c = d[o + 8] === 5 ? dead : col,
      f = frameOf(d[o + 4], d[o + 5], d[o + 6]);
    for (const s of [f.x, f.y]) {
      const w = d[o + 3] * 0.8,
        q = (k, m) => [
          d[o] + d[o + 4] * k + s[0] * w * m,
          d[o + 1] + d[o + 5] * k + s[1] * w * m,
          d[o + 2] + d[o + 6] * k + s[2] * w * m,
        ];
      for (const [k, m] of [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        S.v(...q(k, m), c);
    }
  }
  return S.mesh({ rough: 0.9 }, true);
}

//
export function makeProxy({ built, trees, inst, xf }, mode, eye) {
  const meshes = [];
  const cache = (built.cache ||= new Map());
  const get = (key, f) => (cache.has(key) ? cache.get(key) : (cache.set(key, f()), cache.get(key)));
  const groups = built.map(() => [[], []]);
  inst.forEach((q, i) => {
    const t = trees[i];
    const near = mode === 'trace' && (!eye || Math.hypot(t.x - eye[0], t.z - eye[2]) < 260);
    groups[q.a][near ? 1 : 0].push(i);
  });
  built.forEach((B, a) =>
    groups[a].forEach((list, near) => {
      if (!list.length) return;
      const X = new Float32Array(list.length * 12),
        tints = new Float32Array(list.length * 3);
      const ref = albedoOf({ species: B.g.species, hue: 0.5, id: 1, age: 0.7 });
      list.forEach((i, k) => {
        X.set(xf.subarray(i * 12, i * 12 + 12), k * 12);
        const c = albedoOf(trees[i]);
        for (let j = 0; j < 3; j++) tints[k * 3 + j] = Math.min(2, c[j] / ref[j]);
      });
      const [fl, sub, wl, sides] =
        mode === 'bake' ? [2, 0, 3, 5] : near ? [0, B.F[0].n > 1500 ? 4 : 5, 1, 8] : [1, 0, 2, 5];
      const fm = get(`f${a}/${fl}/${sub}`, () => foliage(B, fl, sub, ref));
      if (fm) meshes.push({ ...fm, transforms: X, tints });
      const wm = get(`w${a}/${wl}`, () => woodwork(B, wl, sides, barkOf(B.g, false)));
      if (wm.positions.length) meshes.push({ ...wm, transforms: X });
    }),
  );
  return { meshes };
}
