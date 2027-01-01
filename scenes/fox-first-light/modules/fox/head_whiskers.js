import { REGION } from './coat.js';
import { FACE_MAT, patch, castIn, toModelDir } from './head_geom.js';
import { add, scale, madd, lerp, norm, cross, rng, mix3 } from '../../engine/math.js';

export const WHISKERS = false;

function merge(parts) {
  const n = parts.reduce((s, p) => s + p.count, 0),
    P = new Float32Array(n * 3),
    N = new Float32Array(n * 3),
    I = [],
    A = [];
  let o = 0;
  for (const p of parts) {
    P.set(p.pos, o * 3);
    N.set(p.nrm, o * 3);
    for (const i of p.idx) I.push(o + i);
    for (let i = 0; i < p.count; i++) A.push(p.attr(i));
    o += p.count;
  }
  return { pos: P, nrm: N, idx: Uint32Array.from(I), count: n, attr: (i) => A[i] };
}

export function buildWhiskers({ skel, solid }) {
  return [1, -1].map((sg) => {
    const R = rng(sg > 0 ? 71 : 113),
      list = [];
    const strand = (root, dir, bend, L, r0, pale) => {
      const col = pale ? [0.62, 0.57, 0.5] : [0.14, 0.11, 0.09];
      let p = madd(root, dir, -0.001),
        d = dir;
      const pts = [];
      const SEG = 7;
      for (let i = 0; i <= SEG; i++) {
        pts.push([p, d]);
        p = madd(p, d, (L + 0.001) / SEG);
        d = norm(madd(d, bend, 1 / SEG));
      }
      const B = norm(cross(dir, [0, 1, 0]));
      const m = patch(
        skel,
        sg,
        SEG,
        3,
        (i, j) => {
          const [c, t] = pts[i],
            k = norm(cross(t, B)),
            a = (j / 3) * 2 * Math.PI,
            nn = add(scale(B, Math.cos(a)), scale(k, Math.sin(a)));
          return { p: madd(c, nn, lerp(r0, r0 * 0.5, i / SEG)), nn, t, f: i / SEG };
        },
        { wrap: true, hint: (q, v) => v.nn, normals: (v) => v.nn },
      );
      list.push({
        ...m,
        attr: (i) => {
          const v = m.V[i],
            c = pale ? col : mix3(col, [0.2, 0.16, 0.12], v.f * 0.6);
          return {
            len: 0,
            density: 0,
            clump: 0,
            stiff: 1,
            comb: toModelDir(v.t, sg),
            root: c,
            tip: c,
            region: REGION.muzzle,
            mat: FACE_MAT.whisker,
            loc: [v.f, 2000 * lerp(r0, r0 * 0.5, v.f), 0],
            bones: [['head', 1]],
          };
        },
      });
    };
    for (let row = 0; row < 3; row++)
      for (let k = 0; k < (row % 2 ? 2 : 3); k++) {
        const u = 0.118 + k * 0.008 + row * 0.0015 + R.range(-0.001, 0.001),
          v = -0.014 - row * 0.0032;
        const root = castIn(solid, [u, v, 0.05], [0, 0, -1], 0.05);
        if (!root) continue;
        const dir = norm([
          lerp(-0.2, 0.3, k / 2) + R.range(-0.08, 0.08),
          lerp(0.1, -0.28, row / 2) + R.range(-0.06, 0.06),
          1,
        ]);
        strand(
          root,
          dir,
          [-0.6, -0.35, 0],
          lerp(0.058, 0.04, k / 2) * R.range(0.85, 1.1),
          0.00022,
          (row + k) % 4 !== 1,
        );
      }
    return merge(list);
  });
}
