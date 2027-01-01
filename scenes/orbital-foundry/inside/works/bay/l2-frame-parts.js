import {
  TAU,
  sub,
  madd,
  dot,
  cross,
  dist,
  lerp3,
  clamp,
  T,
  basis,
  frameY,
  rrect,
  rect,
  ccw,
  inset,
  fillet,
  frames,
} from './geo.js';
import {
  hi,
  N,
  use,
  rev,
  hex,
  hexY,
  bolt,
  screw,
  rivet,
  thread,
  round,
  strip,
  box2,
  mill,
  slab,
  field,
  rbox,
  lathe,
  cyl,
  segs,
  knurl,
} from './l2-frame-kit.js';
const HARD =
  /^(mach|machD|anod|steel|steelD|alu|chrome|ti|brass|gold|grey|greyL|worn|darkG|dark|yellow|orange|blue|red|white|frame|milled|plasticD|plasticG|rubber)$/;
function plateOf(h, mat, pts, z0, z1, bev, o = {}) {
  const P = ccw(pts),
    bb = box2(bev > 0 ? inset(P, Math.min(bev, (z1 - z0) * 0.45)) : P),
    few = P.length <= 10;
  return slab(h, mat, P, z0, z1, {
    r: few ? (o.r ?? 0.004) : 0,
    bev: bev || Math.min(0.0015, (z1 - z0) * 0.25),
    uv: bb,
    back: !0,
    ...o,
  });
}
const H = {
  whole: new Set([21, 22, 23, 25, 60, 26, 27, 29, 30, 34, 40, 41, 44, 46, 47, 52, 'pbolt', 'thread']),
  21: (h, [x, y, z, r, mat]) => bolt(h, x, y, z, r, mat),
  22: (h, [x, y, z, r, mat]) => (hi(h) ? rivet(h, x, y, z, r, mat) : !1),
  23: (h, [x, y, z, r, mat]) => screw(h, x, y, z, r, mat),
  25: (h, [x, y, z, r, mat]) => bolt(h, x, y, z, r, mat),
  60: (h, [x, y, z, r]) => bolt(h, x, y, z, r, 'machD'),
  pbolt: (h, [x, y, z, r, mat]) => screw(h, x, y, z, r * 1.1, mat || 'mach', 0.75),
  26: (h, [x, y, z, r, n, rot], op) => {
    if (!hi(h)) return !1;
    (use(h, op.mat),
      (h.ao = op.ao0),
      rev(
        h,
        [
          [r, z],
          [0, z],
        ],
        n <= 6 ? 6 : Math.max(n, N(h, 12, 24)),
        x,
        y,
        0,
        rot,
      ));
  },
  27: (h, [x, y, r0, z0, r1, z1, n, rot, sm], op) => {
    if (!hi(h)) return !1;
    (use(h, op.mat),
      (h.ao = op.ao0),
      n <= 6 && !sm
        ? hex(h, r0, z0, z1, x, y, rot, 0, !1)
        : rev(
            h,
            [
              [r0, z0],
              [r1, z1],
            ],
            Math.max(n, N(h, 12, 24)),
            x,
            y,
            0,
            rot,
          ));
  },
  29: (h, [x, y, z, w, hh, o]) => {
    const rad = Math.min(o.rad ?? Math.min(w, hh) * 0.3, Math.min(w, hh) * 0.49),
      lip = o.lip ?? 0.008,
      d = Math.max(o.d ?? 0.006, 0.003),
      n = N(h, 2, 5),
      mat = o.mat || 'mach',
      R = (e) => rrect(w + 2 * e, hh + 2 * e, Math.max(0.001, rad + e), n, x, y);
    use(h, mat);
    const top = z + d + 0.0015;
    (strip(h, R(lip), z, R(lip * 0.7), z + d * 0.7, 0.8, 1),
      strip(h, R(lip * 0.7), z + d * 0.7, R(lip * 0.35), top),
      strip(h, R(lip * 0.35), top, R(0.001), top),
      mill(h, o.wall || mat, R(0.001), top, top - z - 8e-4, {
        floor: o.floor || 'darkG',
        ao: 0.6,
        c: Math.min(0.0015, d * 0.4),
      }));
  },
  30: (h, [x, y, z, r, mat]) => {
    const n = N(h, 16, 36);
    (use(h, mat),
      rev(
        h,
        [
          [r * 1.24, 0, 0.8],
          [r * 1.16, r * 0.08],
          [r * 1.1, r * 0.13],
          [r * 1.04, r * 0.13],
          [r, r * 0.08, 0.8],
          [r * 0.98, 0.001, 0.4],
        ],
        n,
        x,
        y,
        z,
        0,
        0.5,
      ),
      use(h, 'dark'),
      rev(
        h,
        [
          [r, 0.001, 0.5],
          [0, 0.001, 0.5],
        ],
        n,
        x,
        y,
        z,
      ));
  },
  34: (h, [mat, r, y0, y1, n, depth]) =>
    knurl(h, mat, r, y0, y1, Math.min((TAU * r) / n, 0.005), r * 0.8, r * depth * 0.8),
  52: (h, [mat, r, y0, y1, pitch, ri]) => (hi(h) ? knurl(h, mat, r, y0, y1, pitch * 0.6, ri) : !1),
  40: (h, [mat, x, y, z, w, hh, d, o]) => {
    const rad = o.rad ?? Math.min(w, hh) * 0.25,
      c = Math.min(o.c ?? 0.004, d * 0.6);
    mill(h, mat, rrect(w + 2 * c, hh + 2 * c, rad + c, N(h, 3, 6), x, y), z + d, d - 8e-4, {
      c,
      floor: o.floor,
      ao: o.ao ?? 0.6,
    });
  },
  41: (h, [mat, x, y, z, w, hh, nx, ny, d, o]) => {
    const O = rect(w, hh).map((p) => [p[0] + x, p[1] + y]);
    (use(h, mat),
      strip(h, O, z, O, z + d, 0.8, 1),
      h.at(T(x - w / 2, y - hh / 2, 0), () =>
        field(h, mat, w, hh, z + d, [0, 0, w, hh], nx, ny, d - 0.001, {
          web: o.web ?? 0.014,
          rad: o.rad ?? 0.02,
          floor: o.floor,
          ao: o.ao ?? 0.55,
          ew: 0,
          eh: 0,
          c: Math.min(0.003, d * 0.35),
        }),
      ));
  },
  44: (h, [mat, x, y, z, w, hh, d, c]) =>
    hi(h)
      ? slab(
          h,
          mat,
          rrect(w, hh, Math.min(Math.max(c * 1.5, 0.002), Math.min(w, hh) * 0.3), N(h, 2, 4), x, y),
          z,
          z + d,
          { bev: c },
        )
      : !1,
  46: (h, [mat, pts, z, d, c]) => {
    if (!hi(h)) return !1;
    const P = ccw(pts),
      bb = box2(inset(P, c));
    slab(h, mat, P, z, z + d, { r: P.length <= 10 ? 0.006 : 0, bev: c, uv: bb });
  },
  47: (h, [mat, pts, z, d, o]) => {
    const P = round(ccw(pts), 0.008, N(h, 2, 4)),
      c = o.c ?? 0.005,
      rim = o.rim ?? 0.012;
    use(h, mat);
    const O = inset(P, -rim),
      O2 = inset(P, -rim * 0.5),
      O3 = inset(P, -0.002);
    (strip(h, O, z, O2, z + d * 0.75, 0.85, 1),
      strip(h, O2, z + d * 0.75, O3, z + d),
      strip(h, O3, z + d, P, z + d),
      mill(h, o.wall || mat, P, z + d, d - 0.001, { c: c * 0.6, floor: o.floor || 'dark', ao: o.ao ?? 0.6 }));
  },
  thread: (h, [mat, a, b, r, pitch]) =>
    h.at(frameY(sub(b, a), a), () => thread(h, mat, r + pitch * 0.25, 0, dist(a, b), pitch, { d: pitch * 0.3 })),
  box: (h, [mat, sx, sy, sz, x = 0, y = 0, z = 0, ch]) => {
    if (!HARD.test(mat) || !(Math.min(sx, sy, sz) >= 0.004) || !hi(h)) return !1;
    rbox(h, mat, sx, sy, sz, x, y, z, ch);
  },
  cyl: (h, [mat, r, y0, y1, seg, o = {}]) => {
    if (!HARD.test(mat)) return !1;
    if (o.exact && seg === 6) {
      hexY(h, mat, r, y0, y1, 0);
      return;
    }
    if (o.exact || (!hi(h) && r < 0.04)) return !1;
    const n0 = seg || clamp(Math.round(10 + r * 160), 8, 64);
    cyl(h, mat, r, y0, y1, segs(h, r, n0), o);
  },
  lathe: (h, [mat, prof, seg = 24, o = {}]) => {
    if (!HARD.test(mat) || o.exact || !hi(h)) return !1;
    let r = 0;
    for (const p of prof) r = Math.max(r, p[0]);
    lathe(h, mat, prof, segs(h, r, seg), { ...o, crease: Math.max(o.crease ?? 0.6, 0.8) });
  },
  tube: (h, [mat, path, r, sides = 8, o = {}]) => {
    if (!hi(h) || !HARD.test(mat) || typeof r != 'number') return !1;
    h.tube(mat, path, r, Math.max(sides, N(h, 12, 24)), { ...o, seed: h.sd });
  },
  pipe: (h, [mat, pts, r, bend = r * 3, sides = 10, o = {}]) => {
    if (!hi(h) || !HARD.test(mat)) return !1;
    h.tube(mat, fillet(pts, bend, N(h, 8, 16)), r, Math.max(sides, N(h, 16, 32)), { ...o, seed: h.sd });
  },
  plate: (h, [mat, pts, z0, z1, bev = 0]) => {
    if (!HARD.test(mat) || mat === 'dark' || !hi(h)) return !1;
    plateOf(h, mat, pts, z0, z1, bev);
  },
  sweep: (h, [mat, path, sec, o = {}]) => {
    if (
      (path.length === 2 && dist(path[0], path[1]) < 0.02) ||
      !hi(h) ||
      !HARD.test(mat) ||
      path.length !== 2 ||
      o.scale ||
      (sec.length !== 8 && sec.length !== 4)
    )
      return !1;
    beam(h, mat, path, sec, o);
  },
};
{
  const fn = H.cyl;
  H.cyl = (h, a, op) => (h.lv > 2 || a[1] >= 0.04 ? fn(h, a, op) : !1);
}
for (const k of [
  30,
  21,
  22,
  23,
  25,
  26,
  27,
  60,
  'pbolt',
  34,
  44,
  46,
  52,
  'box',
  'lathe',
  'tube',
  'pipe',
  'plate',
  'sweep',
]) {
  const fn = H[k];
  H[k] = (h, a, op) => (h.lv > 2 && !(h.k > 8 && typeof k == 'string') ? fn(h, a, op) : !1);
}
function beam(h, mat, path, sec, o, cut) {
  const F = frames(path, o.up, o.fixed),
    bb = box2(sec),
    L = F.L[1],
    w = bb[2] - bb[0],
    hh = bb[3] - bb[1],
    c = sec.length === 8 ? Math.abs(sec[0][0] - sec[7][0]) : 0,
    s = F.b[0],
    u = F.n[0],
    t = F.t[0],
    z = cross(t, u),
    sg = dot(z, s) < 0 ? -1 : 1,
    mid = madd(madd(lerp3(path[0], path[1], 0.5), s, (bb[0] + bb[2]) / 2), u, (bb[1] + bb[3]) / 2);
  h.at(basis(t, u, z, mid), () =>
    rbox(h, mat, L, hh, w, 0, 0, 0, c || void 0, cut && ((f) => cut(f, sg)), {
      c: c || Math.min(0.003, Math.min(w, hh) * 0.1),
    }),
  );
}
export { H, beam, plateOf };
