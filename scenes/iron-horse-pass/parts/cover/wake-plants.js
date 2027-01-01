//
//
import { rng, gauss, clamp } from './noise.js';
import { WAKE, WAKE_WGSL, WAKE_BUF, solveWake } from '../../lib/motion/foliage/wake.js';

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const bez = (a, b, c, t) => {
  const u = 1 - t;
  return [0, 1, 2].map((i) => u * u * a[i] + 2 * u * t * b[i] + t * t * c[i]);
};
//
const fl = (y) => 0.1 + 0.9 * clamp(y / 1.2, 0, 1);

//
//
export function tallGrass(Mesh, seed, lod, culms = 1) {
  const R = rng(seed * 13 + 3),
    m = new Mesh(),
    wk = [1, 1.8, 3][lod],
    segs = [9, 5, 2][lod];
  const drift = R() * 6.283,
    dx = Math.cos(drift),
    dz = Math.sin(drift);
  //
  const C = [
    [0, 0, 1],
    [dx * 0.16 + gauss(R) * 0.05, dz * 0.16 + gauss(R) * 0.05, 0.7 + 0.2 * R()],
    [-dz * 0.14, dx * 0.14, 0.55 + 0.2 * R()],
  ];
  const blade = (p0, a, L, out, droop, w, q, part, sg) => {
    const ca = Math.cos(a),
      sa = Math.sin(a),
      tw = a + 1.57 + (q - 0.5) * 2.2,
      sw = (R() - 0.5) * 0.5 * L;
    const p1 = add(p0, [ca * out * 0.2, L * 1.15, sa * out * 0.2]),
      p2 = add(p0, [ca * out - sa * sw, L * (1.05 - droop), sa * out + ca * sw]);
    m.strip(p0, p1, p2, w, sg, {
      side: [Math.cos(tw), 0.25, Math.sin(tw)],
      part,
      rnd: q,
      flex: (t, p) => fl(p[1]),
      ao: (t) => 0.12 + 0.88 * Math.pow(t, 0.9),
      centre: [p0[0], -0.3, p0[2]],
    });
  };
  for (let i = 0; i < [190, 70, 18][lod]; i++) {
    const c = C[i % 5 < 3 ? 0 : 1 + (i % 2)],
      a = R() * 6.283,
      rr = Math.sqrt(R()),
      q = R(),
      q2 = R(),
      q3 = R();
    const L = (0.25 + 0.6 * Math.pow(q, 1.3)) * (0.6 + 0.4 * c[2]) * (1 - 0.25 * rr),
      r0 = 0.09 * rr;
    //
    const lx = Math.cos(a) + dx * 0.5 * q3,
      lz = Math.sin(a) + dz * 0.5 * q3;
    blade(
      [c[0] + Math.cos(a) * r0, -0.06, c[1] + Math.sin(a) * r0],
      Math.atan2(lz, lx),
      L,
      L * (0.12 + 0.6 * rr) * (0.5 + 1.0 * q2),
      (0.1 + 0.6 * q3 * q3) * (0.5 + rr),
      0.006 * wk * (0.6 + 0.9 * R()),
      q2,
      q3 < 0.4 ? 1 : 0,
      [6, 3, 2][lod],
    );
  }
  const n = [12, 9, 4][lod] * culms;
  for (let i = 0; i < n; i++) {
    const c = C[i % 4 < 2 ? 0 : 1 + (i % 2)],
      a = R() * 6.283,
      q = R(),
      q2 = R();
    const L = (0.62 + 0.5 * Math.pow(q2, 0.8)) * (0.75 + 0.25 * c[2]),
      out = L * (0.05 + 0.3 * R() * R() + 0.06);
    const lx = Math.cos(a) * out + dx * 0.1 * L,
      lz = Math.sin(a) * out + dz * 0.1 * L,
      ca = lx / (Math.hypot(lx, lz) || 1),
      sa = lz / (Math.hypot(lx, lz) || 1);
    const p0 = [c[0] + gauss(R) * 0.05, -0.06, c[1] + gauss(R) * 0.05],
      p1 = add(p0, [lx * 0.2 + gauss(R) * 0.03, L * 0.72, lz * 0.2 + gauss(R) * 0.03]),
      p2 = add(p0, [lx, L, lz]);
    for (const sd of lod
      ? [[-sa, 0, ca]]
      : [
          [-sa, 0, ca],
          [ca, 0, sa],
        ])
      m.strip(p0, p1, p2, 0.0036 * wk, segs, {
        side: sd,
        part: 1,
        rnd: q,
        tipW: 0.45,
        flex: (t, p) => fl(p[1]),
        ao: (t) => 0.25 + 0.75 * t,
        centre: [p0[0], -0.3, p0[2]],
      });
    const stem = m.stem;
    //
    if (lod < 2)
      for (let j = 0, nl = lod ? 1 : 2 + ((R() * 2) | 0); j < nl; j++) {
        const t = 0.2 + 0.17 * j + 0.08 * R(),
          b = a + j * 2.7 + R(),
          p = bez(p0, p1, p2, t),
          ll = (0.26 - 0.12 * t) * (0.7 + 0.6 * R()),
          cb = Math.cos(b),
          sb = Math.sin(b),
          dr = R();
        m.strip(
          p,
          add(p, [cb * ll * 0.3, ll * 0.8, sb * ll * 0.3]),
          add(p, [cb * ll * (0.5 + 0.4 * dr), ll * (0.85 - 0.7 * dr), sb * ll * (0.5 + 0.4 * dr)]),
          0.0055 * wk,
          lod ? 2 : 5,
          {
            side: [-sb, 0.3, cb],
            part: q < 0.5 ? 1 : 0,
            rnd: q,
            flex: (u, pp) => fl(pp[1]),
            ao: (u) => 0.55 + 0.45 * u,
            centre: [p0[0], -0.3, p0[2]],
          },
        );
        m.stem = stem;
      }
    //
    const open = R(),
      N = [36, 12, 3][lod],
      pl = 0.09 + 0.09 * R(),
      part = R() < 0.85 ? 3 : 1;
    for (let j = 0; j < N; j++) {
      const u = j / N,
        b = j * 2.4 + a + R(),
        t = 1 - pl * u,
        p = bez(p0, p1, p2, t),
        d = nrm(sub(p, bez(p0, p1, p2, t - 0.1)));
      const env = Math.sin(Math.PI * (0.15 + 0.8 * u)),
        len = (0.028 + 0.038 * env) * (0.7 + 0.6 * R()) * (1 + lod * 0.7),
        sp = 0.15 + 0.45 * open * (0.5 + R());
      const dir = nrm(add(d, [Math.cos(b) * sp + ca * 0.2, -0.3 * u * open, Math.sin(b) * sp + sa * 0.2]));
      m.leaf(add(p, dir, 0.015 * open * env), dir, len, 0.0058 * Math.min(wk, 2.4), [Math.cos(b), 0.2, Math.sin(b)], {
        part,
        rnd: clamp(q * 0.6 + 0.4 * R(), 0, 1),
        flex: fl(p[1]),
        ao: 0.85 + 0.15 * R(),
        n: nrm([Math.cos(b), 0.6, Math.sin(b)]),
        simple: lod > 0,
      });
    }
  }
  return m;
}

//
export function caneShrub(Mesh, seed, lod) {
  const R = rng(seed * 29 + 7),
    m = new Mesh(),
    k = [1, 1.6, 2.6][lod],
    ns = 11,
    lean = R() * 6.283;
  for (let i = 0; i < ns; i++) {
    const Q = rng(seed * 37 + i),
      a = i * 2.4 + R() * 1.2,
      u = (i + 0.5) / ns,
      ca = Math.cos(a),
      sa = Math.sin(a),
      tone = R();
    const H = (1.1 - 0.6 * u) * (0.7 + 0.5 * R()),
      r = (0.1 + 0.5 * u) * (0.6 + 0.8 * R()),
      ox = Math.cos(lean) * 0.12 * H,
      oz = Math.sin(lean) * 0.12 * H;
    const p0 = [ca * 0.08, -0.08, sa * 0.08],
      p1 = [ca * r * 0.25 + ox * 0.3, H * 0.7, sa * r * 0.25 + oz * 0.3],
      p2 = [ca * r + ox, H, sa * r + oz];
    for (const sd of lod
      ? [[-sa, 0, ca]]
      : [
          [-sa, 0, ca],
          [ca, 0, sa],
        ])
      m.strip(p0, p1, p2, 0.006 * k, [7, 4, 2][lod], {
        side: sd,
        part: 2,
        rnd: tone,
        tipW: 0.3,
        flex: (t, p) => fl(p[1]),
        ao: (t) => 0.3 + 0.5 * t,
      });
    const sprays = 4 + ((Q() * 4) | 0),
      t0 = 0.2 + 0.3 * Q();
    for (let j = 0; j < sprays; j++) {
      const t = t0 + ((1 - t0) * (j + Q() * 0.9)) / sprays,
        b = bez(p0, p1, p2, Math.min(1, t)),
        ang = a + (Q() - 0.5) * 3.6;
      const dir = nrm([Math.cos(ang), 0.3 + 1.1 * Q(), Math.sin(ang)]),
        sl = 0.08 + 0.16 * Q(),
        st = Q();
      const n = Math.round([26, 9, 3][lod] * (0.5 + Q()));
      for (let e = 0; e < n; e++) {
        const f = 0.15 + 0.85 * Q(),
          q = Q(),
          p = add(add(b, dir, sl * f), [gauss(Q), gauss(Q) * 0.7, gauss(Q)], 0.035);
        const d = add(dir, [gauss(Q) * 0.8, gauss(Q) * 0.6 - 0.2, gauss(Q) * 0.8]);
        const len = 0.046 * k * (0.7 + 0.6 * q),
          out = nrm([p[0], p[1] - 0.3, p[2]]);
        const N = nrm(add(add(out, dir, 0.6), [gauss(Q) * 0.3, 0.4, gauss(Q) * 0.3]));
        const shell = clamp(Math.hypot(p[0] / 0.55, (p[1] - 0.3) / 0.7, p[2] / 0.55), 0, 1.2);
        m.leaf(p, d, len, len * 0.28, [gauss(Q) * 0.8, 1, gauss(Q) * 0.8], {
          part: st < (tone > 0.6 ? 0.6 : 0.2) ? 1 : 0,
          rnd: clamp(tone * 0.4 + st * 0.3 + q * 0.3, 0, 1),
          flex: fl(p[1]),
          ao: clamp((shell - 0.35) * 1.1 + 0.3 * f + 0.2 * (st - 0.5) + 0.1, 0.2, 1),
          n: N,
          simple: lod > 0,
        });
      }
    }
  }
  return m;
}

//
export const WAKE_PAL = {
  wakegrass: [
    [0.205, 0.163, 0.104],
    [0.11, 0.122, 0.056],
    [0.18, 0.135, 0.088],
    [0.11, 0.115, 0.055],
    [0.1, 0.085, 0.06],
    [0.25, 0.205, 0.145],
  ],
  wakeshrub: [
    [0.115, 0.088, 0.05],
    [0.066, 0.086, 0.04],
    [0.12, 0.072, 0.045],
    [0.092, 0.094, 0.046],
    [0.085, 0.07, 0.058],
    [0.1, 0.09, 0.07],
  ],
};
export const wakeKinds = (Mesh) => [
  {
    name: 'wakegrass',
    nv: 3,
    make: (s, l) => tallGrass(Mesh, s, l),
    lodD: [8, 20, 80],
    flex: 1,
    drape: 0.3,
    pal: 'wakegrass',
    mass: 1,
    tall: 0.8,
  },
  {
    name: 'waketuft',
    nv: 2,
    make: (s, l) => tallGrass(Mesh, s, l, 0),
    lodD: [10, 25, 60],
    flex: 1,
    drape: 0.6,
    pal: 'wakegrass',
    mass: 1,
    tall: 0.5,
  },
  {
    name: 'wakeshrub',
    nv: 3,
    make: (s, l) => caneShrub(Mesh, s, l),
    lodD: [8, 20, 80],
    flex: 0.65,
    drape: 0.2,
    pal: 'wakeshrub',
    mass: 1,
    tall: 0.9,
  },
];

//
export const STAND = [
  ['wakegrass', 0.4, 2.7, 1.55, 0.2, 1.1],
  ['wakegrass', 0.95, 2.95, 1.05, 0.5, 1],
  ['wakeshrub', -0.6, 3.0, 1.35, 0.7, 1.0],
  ['wakegrass', -1.7, 2.75, 1.4, 0.3, 1],
  ['wakegrass', 1.75, 2.85, 1.2, 0.55, 1],
  ['wakegrass', -2.5, 3.1, 0.95, 0.45, 1],
  //
  ['waketuft', -1.2, 3.25, 0.6, 0.5, 1.5],
  ['waketuft', -0.5, 3.25, 0.65, 0.4, 1.4],
  ['waketuft', 0.1, 3.3, 0.5, 0.35, 1.5],
  ['waketuft', 1.5, 3.3, 0.6, 0.6, 1.5],
  ['waketuft', -2.1, 3.3, 0.55, 0.4, 1.5],
];

export function wakeCamera(L, T, W = WAKE) {
  const e = Array.from(L.trackAt(W.s + W.eye[0], W.eye[1], 0));
  e[1] = T.heightAt(e[0], e[2]) + W.eye[2];
  const a = Array.from(L.trackAt(W.s + W.aim[0], W.aim[1], W.aim[2])),
    d = sub(a, e),
    n = Math.hypot(...d);
  return { position: e, target: add(e, d, W.focus / n), fovY: W.fov };
}

/*                                                                                            */
export function placeStand(L, T, P, W = WAKE, stand = STAND) {
  const out = stand.map(([k, ds, lat, h, tint, wide = 1]) => [k, W.s + ds, lat, h, tint, wide]);
  if (!P?.at) return out;
  const R = rng(812);
  for (const side of [1, -1])
    for (let s = -100 + 4 * R(); s < -56; s += 3 + 6 * R()) {
      const n = 1 + ((R() * 2.5) | 0),
        a0 = 2.8 + 1.6 * R();
      for (let i = 0; i < n; i++) {
        const ss = s + gauss(R) * 0.8,
          lat = side * Math.max(2.7, a0 + gauss(R) * 0.4),
          q = R(),
          h0 = 0.6 + 0.45 * R(),
          tint = 0.2 + 0.5 * R();
        if (side > 0 && Math.abs(ss - W.s) < 4.5) continue;
        const p = L.trackAt(ss, lat, 0),
          e = P.at(p[0], p[2]);
        if (!e || e.dense < 0.3 || e.occ > 0.2 || e.rock > 0.7 || e.can > 0.4) continue;
        const h = Math.min(h0, P.limit ? P.limit(p[0], e.y, p[2]) : 9);
        if (h < 0.5) continue;
        out.push([q < 0.2 ? 'wakeshrub' : 'wakegrass', ss, lat, h, tint, 1]);
      }
    }
  return out;
}

/*                                                                                 */
export function plantWake(ctx, P, S, K, KINDS, W = WAKE, stand = STAND) {
  const core = ctx?.physics?.core;
  if (
    !W.on ||
    !(ctx.param?.('wake', 1) ?? 1) ||
    !core?.trainAt ||
    !ctx.physics.desc?.train?.vehicles?.length ||
    !ctx.terrain?.heightAt ||
    K.wakegrass === undefined
  )
    return P;
  const L = ctx.layout,
    T = ctx.terrain,
    R = rng(4711),
    t1 = performance.now();
  const placed = placeStand(L, T, P, W, stand),
    n = placed.length;
  const data = new Float32Array((P.n + n) * S),
    where = new Float32Array((P.n + n) * 2);
  data.set(P.data.subarray(0, P.n * S));
  where.set(P.where.subarray(0, P.n * 2));
  placed.forEach(([kind, s, lat, h, tint, wide], i) => {
    const p = L.trackAt(s, lat, 0),
      k = K[kind],
      y = T.heightAt(p[0], p[2]);
    const gx = T.heightAt(p[0] + 0.5, p[2]) - T.heightAt(p[0] - 0.5, p[2]),
      gz = T.heightAt(p[0], p[2] + 0.5) - T.heightAt(p[0], p[2] - 0.5);
    data.set(
      [p[0], y - 0.03, p[2], h * wide, R() * 6.283, h, R(), k * 4 + ((R() * KINDS[k].nv) | 0), gx, gz, tint, 0],
      (P.n + i) * S,
    );
    where.set([s, lat], (P.n + i) * 2);
  });
  const table = solveWake(ctx.physics.desc, clamp(core.trainAt(W.start + 1).speed, 3, 30), W);
  const buf = ctx.device.createBuffer({
    label: 'wake',
    size: table.D.byteLength,
    usage: 128 | 8,
    mappedAtCreation: true,
  });
  new Float32Array(buf.getMappedRange()).set(table.D);
  buf.unmap();
  const wake = {
    first: P.n,
    table,
    cam: wakeCamera(L, T, W),
    buf,
    placed,
    ms: performance.now() - t1,
    W,
    binding: {
      binding: 10,
      layout: { visibility: 7, buffer: { type: 'read-only-storage' } },
      resource: { buffer: buf },
    },
    dispose() {
      buf.destroy();
    },
  };
  return { ...P, data, where, n: P.n + n, wake };
}

export const WAKE_CULL =
  WAKE_WGSL +
  /*wgsl*/ `
fn wkShrub(stiff: f32) -> f32 { return select(0.0, 1.0, stiff < 0.6 || abs(stiff - 0.65) < 0.01); }
// Light breeze plus the wake.
fn wkSway(base: vec3f, seed: f32, stiff: f32, t: f32) -> vec3f {
  let C = wkBuf[2]; let sh = wkShrub(stiff); let w = wkAt(base, t, sh).xy;
  let b = folWorld(folMeadow(base.xz, t).xy) * (C.y * mix(1.0, 0.5, sh) * folD(0u).z) + folWalk(seed, 1.2, t).xy * 0.015;
  let d = b + w;
  return vec3f(d.x, 1.07 + wkBuf[3].x * min(length(w), 1.0), d.y);
}
// The cover already beside the line takes a share of the same response.
fn wkGround(base: vec3f, stiff: f32, t: f32, w0: vec3f) -> vec3f {
  let w = wkAt(base, t, wkShrub(stiff)); if (w.z == 0.0) { return w0; }
  let g = w.xy * (wkBuf[2].x * min(stiff * 1.6, 1.0));
  return vec3f(w0.x + g.x, w0.y + 0.2 * min(length(g), 1.0), w0.z + g.y);
}
`;
export const WAKE_VERT =
  WAKE_BUF +
  /*wgsl*/ `
// Bends a stem about its root as an arc whose tangent angle grows linearly with height, keeping its length.
fn wkBend(q: vec3f, root: vec2f, sw: vec2f, flex: f32, h: f32, rnd: f32, t: f32) -> vec3f {
  let C = wkBuf[2]; let r2 = fract(rnd * 31.17); let r3 = fract(rnd * 117.3);
  let m0 = length(sw);
  var b = sw * (1.0 - 0.5 * C.w + C.w * r3) + folWalk(fract(rnd * 3.3 + 0.11), 1.8 + 1.0 * r2, t).xy * (C.z * (0.2 + m0));
  var m = length(b); if (m < 1e-4) { return q; }
  let dir = b / m; m = min(m, 0.95);
  // chord offset m of the tip corresponds to a tip tangent angle of about 2 asin(m), eased a little
  let th = 2.0 * asin(m) * 0.8;
  let r = q - vec3f(root.x, 0.0, root.y);
  let y = max((flex - 0.1) / 0.9 * 1.2, 0.0) * h;
  let al = dot(r.xz, dir); let side = r.xz - dir * al;
  let a = th * y / h; let cs = cos(a); let sn = sin(a);
  let R0 = h / th;
  let ax = R0 * (1.0 - cs); let ay = R0 * sn;
  let dy = r.y - y;
  let na = ax + al * cs + dy * sn; let nu = ay - al * sn + dy * cs;
  let xz = root + side + dir * na;
  return vec3f(xz.x, nu, xz.y);
}
`;
