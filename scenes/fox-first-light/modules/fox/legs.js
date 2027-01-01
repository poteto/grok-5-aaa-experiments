import { Sculpt, form, belly, knob, sweep, frameOf, chainFrame } from './legs_shape.js';
import { capsule } from './field.js';
import { MeshBuilder, centerline, cast, gradient, assemble, LEG_NAMES } from './legs_mesh.js';
import { buildPaw, addToes, addDewclaw, makeArticulation } from './legs_paw.js';
import { makeLegCoat } from './legs_coat.js';
import { coat, REGION, MAT, ss, noise } from './coat.js';
import { formParams } from './form.js';
import { sub, len, lerp, madd, mix3 } from '../../engine/math.js';

export function buildLegs(skel, { sleeve: useSleeve = true } = {}) {
  const F = skel.fore,
    H = skel.hind;
  const soleF = skel.legs?.FR?.sole?.[1] ?? 0,
    soleH = skel.legs?.HR?.sole?.[1] ?? 0;
  const U = len(sub(H.stifle, H.hip)),
    k = U / 0.13;
  const M = (v) => v * 0.001 * k,
    FP = formParams();
  const fr = (A, B) => frameOf(A, B, M(1));
  const off = (p, x, y, z) => [p[0] + M(x), p[1] + M(y), p[2] + M(z)];
  const opt = (o) => ({ ...o, cap0: o.cap0 && M(o.cap0), cap1: o.cap1 && M(o.cap1) });
  const shaft = (A, B, rows, o = {}) =>
    form(
      A,
      B,
      rows.map((r) => [r[0], ...r.slice(1).map(M)]),
      opt({ e: 0.3, ...o }),
    );
  const mus = (A, B, r0, r, r1, o = {}) => belly(A, B, M(r0), M(r), M(r1), opt(o));
  const bump = (C, r, axis) => knob(C, r.map(M), axis, M(0.8));
  const pawF = buildPaw(F.ball, F.toe, soleF, { isFore: true, k, bulk: FP.pawBulk });
  const pawH = buildPaw(H.ball, H.toe, soleH, { isFore: false, k, bulk: FP.pawBulk });
  const core = (joints, rows, o = {}) =>
    sweep(
      joints,
      rows
        .map((r) => {
          const b = M(lerp(1, FP.legBulk, ss(1.1, 1.9, r[0])));
          return [r[0], r[1] * b, r[2] * b, r[3] * b, r[4] * b];
        })
        .map((q, i) => [rows[i], q])
        .map(([r, q]) => [...q, M(r[5] ?? 0), r[6] ?? 0, M(r[7] ?? 0)]),
      opt({ ...o, fillet: o.fillet.map((v) => v * k) }),
    );
  const sc = fr(F.scap, F.shoulder),
    hu = fr(F.shoulder, F.elbow),
    ra = fr(F.elbow, F.wrist),
    mc = fr(F.wrist, F.ball);
  const olecranon = ra.at(-0.08, -20, -0.5);
  const foreS = new Sculpt();
  foreS.add(
    core(
      [F.shoulder, F.elbow, F.wrist, F.ball],
      [
        [0.0, 19.8, 24.2, 14.2, 18, -3.4, 0, -9.4],
        [0.35, 19.5, 30, 14.4, 17.4, -2.4, 0.2, -6.4],
        [0.7, 19.4, 24, 13.8, 15.2, -0.4, 0.3, -2],
        [1.0, 17.6, 20, 13.6, 13.6, -1.5, 0.3],
        [1.18, 18.2, 23.5, 14.0, 13.2, 0.2, 0.3],
        [1.4, 16.2, 19.5, 13.3, 12.6, 0.4, 0.3],
        [1.62, 13.0, 14.2, 12.1, 11.6, 0, 0.3],
        [1.8, 11.0, 11.2, 11.4, 11.1, 0, 0.25],
        [1.92, 10.8, 10.4, 11.9, 11.6, 0, 0.15],
        [2.0, 11.2, 10.8, 12.5, 12.2, 0.3, 0.15],
        [2.12, 10.6, 10.6, 12.0, 11.8, 0, 0.15],
        [2.35, 9.2, 9.8, 11.1, 10.9, 0, 0.2],
        [2.65, 8.6, 9.0, 11.0, 10.8, 0, 0.2],
        [2.88, 9.0, 9.8, 13.0, 12.8, 0, 0.1],
        [3.0, 9.6, 11.0, 13.6, 13.4, 0, 0],
      ],
      { fillet: [0, 0.012, 0.003], miter: [0, 0.2, 0], fade: [0, 0, M(8)], cap1: 8 },
    ),
    0,
  );
  foreS.add(
    shaft(
      off(sc.at(0.55), 0, -12, -14),
      off(F.shoulder, -4, 0, -9),
      [
        [0, 17, 17, 6.5, 12],
        [0.6, 20, 21, 10.6, 16],
        [1, 20, 23, 14, 18],
      ],
      { e: 0 },
    ),
    M(12),
  );
  foreS.add(bump(off(F.shoulder, 10, -1, -2), [12, 8, 8]), M(10));
  foreS.add(mus(off(sc.at(0.5), -28, -12, -16), ra.at(-0.05, -17, -2), 13, 19, 6, { peak: 0.45, w: 0.55 }), M(12));
  foreS.add(mus(hu.at(0.28, -12, 2), ra.at(-0.04, -16, 2.5), 8, 12, 4.5, { peak: 0.4, w: 0.75 }), M(9));
  foreS.add(mus(hu.at(0.2, 12, -7), ra.at(0.04, 6, -3), 7, 8, 5, { peak: 0.5, w: 1.0 }), M(9));
  foreS.add(
    shaft(
      olecranon,
      ra.at(0.35, -11),
      [
        [0, 9, 6.5, 8],
        [1, 7, 5.5, 7.5],
      ],
      { e: 0.4, cap0: 8 },
    ),
    M(9),
  );
  foreS.add(mus(hu.at(0.8, 5, 1.5), ra.at(0.7, 7.5, 1), 8, 11.8, 3.5, { peak: 0.4, w: 0.85 }), M(9));
  foreS.add(mus(ra.at(0.04, -9, -2), ra.at(0.76, -8.5, 0.5), 9, 14, 3.5, { peak: 0.22, w: 0.85 }), M(8));
  foreS.add(
    shaft(
      off(F.elbow, -14, 16, -12),
      off(hu.at(0.3), -70, 4, -26),
      [
        [0, 11, 11, 8, 12],
        [0.5, 14, 14, 8, 12],
        [1, 18, 18, 8, 12],
      ],
      { e: 0 },
    ),
    M(18),
  );
  foreS.add(
    shaft(ra.at(0.72, -7.5, 1), mc.at(0.05, -10.8 * FP.legBulk, 2.0), [
      [0, 3.5, 3.5, 4],
      [1, 4.5, 4.5, 4.6],
    ]),
    M(4),
  );
  foreS.add(bump(mc.at(0.08, -10.6 * FP.legBulk, 1.8), [6.5, 5.0, 5.6], [-1, -0.6, 0]), M(6));
  foreS.add(bump(ra.at(0.965, -2.5, 9.6 * FP.legBulk), [6, 5, 3.6], ra.T), M(4));
  pawF.sculpt(foreS);
  const fe = fr(H.hip, H.stifle),
    ti = fr(H.stifle, H.hock),
    mt = fr(H.hock, H.ball);
  const calc = mt.at(-0.12, -22.5, 0);
  const calf = ti.at(0.5, -27.5, 0);
  const hindS = new Sculpt();
  hindS.add(
    core(
      [H.hip, H.stifle, H.hock, H.ball],
      [
        [0.0, 21.5, 43, 10, 14, -10, 0, -18.5],
        [0.25, 27, 59, 16.6, 20, -4, 0.15, -11.4],
        [0.6, 24, 60, 16.6, 18, 0, 0.25, -5.4],
        [1.0, 20, 50, 15.4, 15.8, 0, 0.35],
        [1.22, 19, 46, 15.8, 15.2, 0, 0.4],
        [1.45, 16.6, 35, 14.6, 14, 0, 0.5],
        [1.68, 13.4, 28, 13.2, 12.8, 0, 0.6],
        [1.85, 11.8, 25.5, 12.0, 11.8, 0, 0.66],
        [2.0, 12.2, 22.5, 12.8, 12.6, 0, 0.58],
        [2.18, 10.8, 16.5, 11.6, 11.4, 0, 0.45],
        [2.4, 10.0, 12.6, 11.0, 10.8, 0, 0.3],
        [2.68, 9.8, 10.8, 11.0, 10.8, 0, 0.2],
        [2.86, 9.6, 11.0, 12.4, 12.2, 0, 0.1],
        [3.0, 9.6, 11.0, 12.8, 12.6, 0, 0],
      ],
      { fillet: [0, 0.01, 0.005], miter: [0, 0.1, 0.3], fade: [0, 0, M(14)], cap0: 12, cap1: 8 },
    ),
    0,
  );
  hindS.add(mus(fe.at(0.2, 14, -8), fe.at(0.97, 13, 0), 10, 13, 6.5, { peak: 0.42, w: 0.9 }), M(10));
  hindS.add(bump(fe.at(1.0, 15, 0), [10, 6.5, 8.5], fe.T), M(9));
  hindS.add(mus(fe.at(0.25, -30, -4), ti.at(0.36, -14, 2), 12, 20, 6, { peak: 0.4, w: 0.55 }), M(12));
  hindS.add(mus(off(H.hip, -50, -40, -12), ti.at(0.38, -30, 0), 12, 16, 5, { peak: 0.3, w: 0.75 }), M(10));
  hindS.add(mus(ti.at(0.02, -30, 0), ti.at(0.4, -25, 0), 10, 13.5, 6, { peak: 0.4, w: 0.85 }), M(10));
  hindS.add(
    sweep(
      [ti.at(0.36, -26, 0), calf, calc, mt.at(0.5, -7)],
      [
        [0, M(6), M(4), M(5), M(5)],
        [1, M(8), M(5.5), M(6.2), M(6.2)],
        [1.55, M(9), M(5.2), M(6), M(6)],
        [2, M(10), M(6), M(6.8), M(6.8)],
        [2.4, M(8), M(5.2), M(7), M(7)],
        [3, M(6), M(4), M(6.5), M(6.5)],
      ],
      { fillet: [0, 0, 0.001], miter: [0, 0, 0.8], fade: [0, 0, M(3)] },
    ),
    M(6),
  );
  for (const s of [-1, 1]) {
    const mid = (t) => mix3(ti.at(t, -10, 0), mix3(calf, calc, (t - 0.5) / 0.56), 0.5);
    hindS.cut(
      shaft(off(mid(0.78), 0, 0, s * 15), off(mid(0.93), 0, 0, s * 13.5), [
        [0, 4, 4, 2.5],
        [0.6, 6.5, 6.5, 6.5],
        [1, 4.5, 4.5, 5],
      ]),
      M(8),
    );
  }
  for (const s of [-1, 1]) hindS.add(bump(mt.at(0.02, -1.5, s * 10.4 * FP.legBulk), [7, 6.5, 3.4], mt.T), M(5));
  hindS.add(
    shaft(
      off(fe.at(0.8), 10, 0, -12),
      off(H.stifle, 70, 65, -30),
      [
        [0, 17, 19, 10, 12],
        [0.5, 21, 19.5, 10, 12],
        [1, 19.5, 16, 8, 10],
      ],
      { e: 0 },
    ),
    M(25),
  );
  pawH.sculpt(hindS);
  const limbs = [
    {
      isFore: true,
      S: foreS,
      paw: pawF,
      mid: ra,
      joints: [F.shoulder, F.elbow, F.wrist, F.ball],
      seam: 1.62,
      bones: ['humerus', 'radius', 'metacarpus', 'ftoe'],
      spread: [0, 0, M(13), M(13)],
    },
    {
      isFore: false,
      S: hindS,
      paw: pawH,
      mid: ti,
      joints: [H.hip, H.stifle, H.hock, H.ball],
      seam: 1.62,
      bones: ['femur', 'tibia', 'metatarsus', 'htoe'],
      spread: [0, 0, M(18), M(13)],
    },
  ];
  for (const L of limbs) {
    L.field = withSole(L.S.field(0.02), L.paw.sole);
    L.vol = L.S.bake(0.0032, 0.05);
    if (useSleeve) sleeve(L, M);
    else {
      L.mb = new MeshBuilder();
      L.along = () => -1;
      L.skin = withSole(L.vol, L.paw.sole);
      L.skin.lo = L.vol.lo;
      L.skin.hi = L.vol.hi;
      continue;
    }
    const P0 = L.mid.at(L.seam - 1),
      T = L.mid.T,
      vol = L.vol;
    const spineA = capsule(L.joints[1], L.joints[2], M(5.5)),
      spineB = capsule(L.joints[2], L.joints[3], M(5.5));
    L.along = (x, y) => (x - P0[0]) * T[0] + (y - P0[1]) * T[1];
    L.skin = (x, y, z) => {
      const d = vol(x, y, z),
        a = (x - P0[0]) * T[0] + (y - P0[1]) * T[1];
      if (a <= 0) return d;
      const e = d + M(2.2) * ss(M(1), M(14), a);
      return d > 0.02 ? e : Math.min(e, Math.min(spineA(x, y, z), spineB(x, y, z)));
    };
    L.skin.lo = vol.lo;
    L.skin.hi = vol.hi;
  }
  const foreChain = chainFrame([F.scap, F.shoulder, F.elbow, F.wrist, F.ball]);
  const hindChain = chainFrame([H.hip, H.stifle, H.hock, H.ball]);
  const { paint, paintToe } = makeLegCoat({ foreChain, hindChain, pawF, pawH, k });
  for (const L of limbs) {
    const first = L.mb.meta.length;
    addToes(L.mb, L.paw);
    if (L.isFore) addDewclaw(L.mb, mc, k);
    for (let i = first; i < L.mb.meta.length; i++) {
      const m = L.mb.meta[i];
      if (m.kind !== 'toe' && m.kind !== 'skin') continue;
      const p = [L.mb.pos[i * 3], L.mb.pos[i * 3 + 1], L.mb.pos[i * 3 + 2]],
        d = L.field(...p);
      if (d < M(5)) {
        m.n = gradient(L.field, p);
        m.nw = 0.85 * (1 - ss(-M(1), M(5), d));
      }
    }
  }
  const { mesh, moved } = assemble(limbs, (m, p, n, L) => {
    if (m.kind === 'claw') {
      const g = m.u * m.u;
      return coat(
        { root: [0.01, 0.009, 0.008], tip: [lerp(0.016, 0.045, g), lerp(0.014, 0.04, g), lerp(0.012, 0.036, g)] },
        { len: 0, density: 0, region: REGION.pad, mat: MAT.claw, comb: [1, 0, 0] },
      );
    }
    if (m.kind === 'pad')
      return coat(
        { root: [0.012, 0.01, 0.01], tip: [0.02, 0.017, 0.016] },
        { len: 0, density: 0, region: REGION.pad, mat: MAT.pad, comb: [1, 0, 0] },
      );
    if (m.kind === 'toe') return paintToe(p, n, L.isFore, m, paint(p, n, L.isFore, null));
    return paint(p, n, L.isFore, null);
  });
  const paws = { fore: pawF, hind: pawH, ...makeArticulation(moved, mesh, 0, skel, LEG_NAMES) };
  const paintSkin = (p, n, isFore, base) => {
    const c = paint(p, n, isFore, base);
    if (limbs[isFore ? 0 : 1].along(p[0], p[1]) > M(12)) {
      c.len = 0;
      c.density = 0;
      c.region = REGION.pad;
    }
    return c;
  };
  return {
    fore: limbs[0].skin,
    hind: limbs[1].skin,
    blendFore: 0.025,
    blendHind: 0.035,
    coatBlend: 0.03,
    paint: paintSkin,
    meshes: [mesh],
    paws,
    surface: { fore: limbs[0].field, hind: limbs[1].field },
  };
}

function withSole(f, sole) {
  return (x, y, z) => {
    const d = f(x, y, z),
      c = sole + 0.0006 - y;
    if (c < -0.01) return d;
    const kk = 0.004,
      h = Math.max(kk - Math.abs(d - c), 0) / kk;
    return Math.max(d, c) + h * h * kk * 0.25;
  };
}

function sleeve(L, M) {
  const J = L.joints,
    line = centerline([J[0], J[1], J[2], J[3], L.paw.end], L.spread);
  const TAU = Math.PI * 2,
    a0 = line.at[1] + (L.seam - 1) * (line.at[2] - line.at[1]);
  const st = [-7, -3, 1, 5].map((v) => a0 + M(v));
  for (let a = a0 + M(10); a < line.total - M(2);) {
    st.push(a);
    const dj = Math.min(Math.abs(a - line.at[2]), Math.abs(a - line.at[3]));
    a += dj < M(L.isFore ? 14 : 18) ? M(4) : M(a < line.at[2] ? 5.5 : 6.5);
  }
  st.push(line.total);
  const N = L.isFore ? 20 : 26,
    frames = st.map((a) => line.frame(a));
  const dirAt = (f, th) => [f.F[0] * Math.cos(th), f.F[1] * Math.cos(th), Math.sin(th)];
  let th = frames.map((f) => {
    const pts = [],
      cum = [0];
    let g = 0;
    for (let j = 0; j < N; j++) {
      const d = dirAt(f, (j / N) * TAU),
        r = Math.max(M(3), cast(L.vol, f.c, d, M(60), M(3), g - M(3)));
      g = r;
      pts.push(madd(f.c, d, r));
    }
    for (let j = 0; j < N; j++) cum.push(cum[j] + len(sub(pts[(j + 1) % N], pts[j])));
    const m = (j) => lerp(j / N, cum[j] / cum[N], 0.75);
    let q = 0;
    return Array.from({ length: N }, (_, j) => {
      const t = j / N;
      while (q < N - 1 && m(q + 1) < t) q++;
      return ((q + (t - m(q)) / (m(q + 1) - m(q))) / N) * TAU;
    });
  });
  for (let it = 0; it < 6; it++)
    th = th.map((r, i) =>
      r.map((v, j) => 0.5 * v + 0.25 * (th[Math.max(0, i - 1)][j] + th[Math.min(th.length - 1, i + 1)][j])),
    );
  const rings = [],
    nr = [];
  st.forEach((a, i) => {
    const f = frames[i],
      da = a - a0;
    const lift = lerp(-M(2.0), -0.0002, ss(-M(7), M(1), da)) + 0.0003 * ss(M(4), M(16), da);
    const R = [],
      RN = [];
    for (let j = 0; j < N; j++) {
      const d = dirAt(f, th[i][j]),
        r = Math.max(M(3), cast(L.field, f.c, d, M(60), M(2)));
      const p = madd(f.c, d, r);
      const fuzz =
        da > M(10)
          ? M(0.7) *
            ss(M(10), M(30), da) *
            (1 - ss(line.total - M(30), line.total - M(10), a)) *
            (1.2 - 0.8 * Math.cos(th[i][j])) *
            (0.5 + noise.simplex3(p[0] * 55, p[1] * 40, p[2] * 55))
          : 0;
      R.push(madd(f.c, d, r + lift + fuzz));
      RN.push(da < M(24) ? gradient(L.field, p) : null);
    }
    rings.push(R);
    nr.push(RN);
  });
  const fE = frames[frames.length - 1],
    thE = th[th.length - 1];
  for (const e of [0.45, 0.9, 1.3]) {
    const c = Math.cos(e),
      fw = Math.sin(e);
    rings.push(
      thE.map((t) => {
        const cu = Math.cos(t) * c,
          d = [fE.F[0] * cu + fE.T[0] * fw, fE.F[1] * cu + fE.T[1] * fw, Math.sin(t) * c];
        return madd(fE.c, d, cast(L.field, fE.c, d, M(14), M(1.5)));
      }),
    );
  }
  L.mb = new MeshBuilder();
  L.mb.tube(
    rings,
    (i, j) => ({ kind: 'skin', bind: null, n: nr[i]?.[j], nw: nr[i] ? 1 - ss(M(4), M(24), st[i] - a0) : 0 }),
    { capEnd: true },
  );
}
