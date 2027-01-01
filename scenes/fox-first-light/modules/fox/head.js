import { smin, smax, inHead, capsule } from './field.js';
import { coat, tint, shade, blendCoat, PALETTE as C, REGION, noise, ss } from './coat.js';
import { HEAD_MARKS as M } from './head_marks.js';
import { FACE_MAT, EYE, NOSE, eyeEdge, profile, toHeadDir, toModelDir } from './head_geom.js';
import { buildEyes } from './head_eye.js';
import { buildNose, buildLips } from './head_nose.js';
import { buildEars } from './head_ear.js';
import { buildWhiskers, WHISKERS } from './head_whiskers.js';
import { lerp, clamp, keyed } from '../../engine/math.js';

const NU = M.nose[0],
  NV = M.nose[1];
const CREAM = C.cream || { root: [0.46, 0.36, 0.27], tip: [0.7, 0.56, 0.42] };

export const SKULL = {
  cbl: 0.146,
  zygW: 0.078,
  brainW: 0.048,
  rostW: 0.0225,
  palW: 0.041,
  snout: 0.063,
  jaw: 0.111,
  cantW: 0.029,
};

function ell(c, r, yaw = 0, pitch = 0) {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const [cx, cyy, cz] = c,
    [rx, ry, rz] = r,
    m = Math.min(rx, ry, rz);
  return (x, y, z) => {
    x -= cx;
    y -= cyy;
    z -= cz;
    const a = x * cy + z * sy,
      w = (z * cy - x * sy) / rz;
    const u = (a * cp + y * sp) / rx,
      v = (y * cp - a * sp) / ry;
    const k0 = Math.sqrt(u * u + v * v + w * w),
      k1 = Math.sqrt((u / rx) ** 2 + (v / ry) ** 2 + (w / rz) ** 2);
    return k1 < 1e-9 ? -m : (k0 * (k0 - 1)) / k1;
  };
}

function chain(pts, k = 0.006) {
  const segs = pts.slice(1).map((p, i) => capsule(pts[i].slice(0, 3), p.slice(0, 3), pts[i][3], p[3]));
  return (x, y, z) => {
    let d = segs[0](x, y, z);
    for (let i = 1; i < segs.length; i++) d = smin(d, segs[i](x, y, z), k);
    return d;
  };
}

export const lipV = (u) =>
  keyed(
    [
      [0.07, -0.0195],
      [0.09, -0.0212],
      [0.116, -0.0225],
      [0.141, -0.0236],
      [0.153, -0.0234],
    ],
    u,
  );

function makeLoft(rows, cap0, cap1) {
  const prof = profile(rows),
    q = new Float64Array(7),
    u0 = prof.u0,
    u1 = prof.u1;
  return (u, v, w) => {
    prof(u, q);
    const mid = q[2],
      up = v > mid,
      rv = up ? q[0] - mid : mid - q[1];
    const b = (v - mid) / rv,
      ab = Math.min(Math.abs(b), 1.2);
    const rw = q[3] * (1 - (up ? q[4] : q[5]) * ab * ab);
    const a = Math.abs(w / rw),
      e = q[6],
      bb = Math.abs(b);
    const along = u > u1 ? (u - u1) / cap1 : u < u0 ? (u0 - u) / cap0 : 0;
    const k = e === 2 ? Math.sqrt(a * a + bb * bb + along * along) : Math.pow(a ** e + bb ** e + along ** e, 1 / e);
    const rr = Math.sqrt(w * w + (v - mid) ** 2 + (along * 0.006) ** 2);
    return k < 1e-5 ? -Math.min(rv, rw) : rr - rr / k;
  };
}

const CRANIUM = [
  [-0.03, [0.033, -0.03, 0.002, 0.031, 0.2, 0.22, 2.1]],
  [0.0, [0.0365, -0.032, 0.002, 0.0335, 0.22, 0.25, 2.2]],
  [0.028, [0.039, -0.032, 0.0, 0.0345, 0.25, 0.28, 2.3]],
  [0.048, [0.0385, -0.031, -0.002, 0.0345, 0.27, 0.3, 2.4]],
  [0.064, [0.035, -0.03, -0.005, 0.032, 0.27, 0.34, 2.4]],
  [0.08, [0.0272, -0.0285, -0.01, 0.0275, 0.28, 0.36, 2.3]],
  [0.094, [0.019, -0.0268, -0.014, 0.0228, 0.27, 0.36, 2.3]],
  [0.108, [0.013, -0.0262, -0.016, 0.0192, 0.27, 0.36, 2.3]],
  [0.123, [0.0072, -0.0262, -0.0175, 0.0162, 0.26, 0.4, 2.2]],
  [NU - 0.019, [NV + 0.0138, -0.0262, -0.0185, 0.0132, 0.24, 0.38, 2.1]],
  [NU - 0.0105, [NV + 0.0066, -0.025, -0.0185, 0.01, 0.18, 0.34, 2.0]],
];

const JAW = [
  [0.02, [-0.012, -0.0415, -0.03, 0.027, 0.1, 0.3, 2.2]],
  [0.045, [-0.014, -0.04, -0.031, 0.0255, 0.1, 0.3, 2.3]],
  [0.07, [-0.017, -0.0378, -0.03, 0.021, 0.1, 0.3, 2.3]],
  [0.095, [-0.018, -0.037, -0.029, 0.0162, 0.05, 0.32, 2.2]],
  [0.11, [-0.018, -0.0358, -0.0288, 0.0142, 0.05, 0.32, 2.1]],
  [0.125, [-0.019, -0.034, -0.028, 0.0118, 0.05, 0.3, 2.0]],
  [0.138, [-0.02, -0.0318, -0.027, 0.0096, 0.05, 0.3, 2.0]],
  [0.144, [-0.021, -0.0296, -0.0262, 0.0074, 0.05, 0.3, 2.0]],
];

function buildField() {
  const cranium = makeLoft(CRANIUM, 0.02, 0.005),
    jaw = makeLoft(JAW, 0.015, 0.006);
  const Z = SKULL.zygW / 2;
  const arch = chain([
    [0.086, -0.01, 0.021, 0.0062],
    [0.064, -0.0085, 0.03, 0.0066],
    [0.042, -0.0075, Z - 0.004, 0.0074],
    [0.02, -0.008, Z - 0.005, 0.007],
  ]);
  const masseter = ell([0.031, -0.019, 0.03], [0.031, 0.0185, 0.019], -0.22, 0.1);
  const jowl = ell([0.02, -0.016, 0.0325], [0.028, 0.019, 0.017], -0.22);
  const temporalis = ell([0.016, 0.008, 0.022], [0.028, 0.019, 0.0185], -0.15);
  const ridge = chain(
    [
      [0.08, 0.01, 0.014, 0.0072],
      [0.1, 0.0, 0.0128, 0.0064],
      [0.13, -0.011, 0.0098, 0.0048],
    ],
    0.004,
  );
  const fossa = ell([0.1, -0.006, 0.0315], [0.014, 0.0075, 0.008], -0.35, -0.35);
  const pad = ell([NU - 0.033, -0.0185, 0.0098], [0.018, 0.0066, 0.0068], -0.16, -0.08);
  const flews = chain(
    [
      [0.084, -0.018, 0.018, 0.0052],
      [0.105, -0.0195, 0.0138, 0.0042],
    ],
    0.003,
  );
  const upperLip = ell([NU - 0.016, NV - 0.0066, 0.0015], [0.011, 0.0046, 0.0072]);
  const throat = ell([0.01, -0.033, 0], [0.049, 0.017, 0.028], 0, 0.15);
  const [ex, ey, ez] = EYE.C,
    A = EYE.A,
    X = EYE.X,
    Y = EYE.Y;
  const orb = (cx, cy, cz, rx0, rx1, ry0, ry1, rz) => (u, v, w) => {
    const dx = u - ex,
      dy = v - ey,
      dz = w - ez;
    let x = dx * X[0] + dy * X[1] + dz * X[2] - cx,
      y = dx * Y[0] + dy * Y[1] + dz * Y[2] - cy;
    x /= x < 0 ? rx0 : rx1;
    y /= y > 0 ? ry1 : ry0;
    const z = (dx * A[0] + dy * A[1] + dz * A[2] - cz) / rz;
    return (Math.sqrt(x * x + y * y + z * z) - 1) * Math.min(rz, 0.015);
  };
  const socket = orb(0.001, 0.001, -0.0055, 0.027, 0.02, 0.015, 0.0132, 0.015);
  const brow = orb(0.001, 0.01, -0.0022, 0.017, 0.016, 0.007, 0.0075, 0.0105);
  const solid = (u, v, w) => {
    w = w < 0 ? -w : w;
    let d = cranium(u, v, w);
    if (u < 0.13) {
      d = smin(d, throat(u, v, w), 0.014);
      d = smin(d, temporalis(u, v, w), 0.016);
      let cheek = smin(jowl(u, v, w), masseter(u, v, w), 0.012);
      cheek = smin(cheek, arch(u, v, w), 0.01);
      d = smin(d, cheek, 0.016);
    }
    d = smin(d, jaw(u, v, w), lerp(0.012, 0.01, ss(0.07, 0.1, u)));
    d = smin(d, socket(u, v, w), 0.016);
    d = smin(d, brow(u, v, w), 0.01);
    if (u > 0.04) {
      d = smax(d, -fossa(u, v, w), 0.01);
      d = smin(d, ridge(u, v, w), 0.008);
      d = smin(d, flews(u, v, w), 0.007);
      d = smin(d, pad(u, v, w), 0.006);
      d = smin(d, upperLip(u, v, w), 0.005);
    }
    {
      const dx = u - ex,
        dy = v - ey,
        dz = w - ez;
      const x = dx * X[0] + dy * X[1] + dz * X[2],
        y = dx * Y[0] + dy * Y[1] + dz * Y[2],
        z = dx * A[0] + dy * A[1] + dz * A[2];
      const q2 = (x / 0.024) ** 2 + (y / 0.016) ** 2;
      if (q2 < 1 && z > -0.005) {
        const cap = 0.0125 - 9.0 * Math.max(0, x * x + y * y - 0.00004) + 0.01 * q2 * q2 + 0.012 * ss(0.6, 1, q2);
        d = smax(d, (z - cap) * 0.8, 0.006);
      }
    }
    if (v > 0.01 && u > 0.03 && u < 0.11 && w < 0.02)
      d += 0.0012 * Math.exp(-((w / 0.006) ** 2)) * Math.exp(-(((u - 0.072) / 0.016) ** 2));
    return d;
  };
  const field = (u, v, w) => {
    w = w < 0 ? -w : w;
    let d = solid(u, v, w);
    const dx = u - ex,
      dy = v - ey,
      dz = w - ez;
    if (dx * dx + dy * dy + dz * dz < 0.002) {
      const x = (dx * X[0] + dy * X[1] + dz * X[2]) / (EYE.half + 0.0022),
        y = (dx * Y[0] + dy * Y[1] + dz * Y[2] - 0.0003) / 0.009;
      let z = dx * A[0] + dy * A[1] + dz * A[2] - 0.008;
      z = (z > 0 ? 0 : z) / 0.01;
      const k = Math.sqrt(x * x + y * y + z * z);
      d = smax(d, -(k - 1) * 0.0095, 0.004);
    }
    return d;
  };
  return { solid, field };
}

const TEAR = (() => {
  const c = [0, 1, 2].map((k) => EYE.C[k] - EYE.X[k] * EYE.half + EYE.A[k] * 0.006);
  return [c, [c[0] + 0.01, c[1] - 0.0065], [c[0] + 0.021, -0.0065], [c[0] + 0.031, -0.0115]].map((p) => [p[0], p[1]]);
})();
function tearAt(u, v) {
  let best = 1,
    bt = 0;
  const n = TEAR.length - 1;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = TEAR[i],
      dx = TEAR[i + 1][0] - ax,
      dy = TEAR[i + 1][1] - ay;
    const t = clamp(((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy), 0, 1),
      d = Math.hypot(u - ax - dx * t, v - ay - dy * t);
    if (d < best) {
      best = d;
      bt = (i + t) / n;
    }
  }
  return [best, bt];
}

export function faceCoat(u, v, w, n, side = 1) {
  const nz = noise.fbm3(u * 28 + side * 3, v * 60, w * 40, 2);
  const st = noise.simplex3(u * 18 + side * 7, v * 110, w * 90);
  const s = coat(C.russet, { region: REGION.head, density: 1.5, clump: 0.1, stiff: 0.8 });
  let len = keyed(
    [
      [-0.04, 0.042],
      [-0.01, 0.032],
      [0.01, 0.026],
      [0.03, 0.019],
      [0.05, 0.0125],
      [0.07, 0.009],
      [0.09, 0.0074],
      [0.115, 0.0058],
      [0.145, 0.004],
    ],
    u,
  );
  const ruff = ss(0.072, 0.018, u) * ss(0.01, -0.018, v) * ss(0.01, 0.032, w);
  len += 0.021 * ruff;
  len -= 0.005 * ss(0.015, 0.036, v) * ss(0.06, 0.02, u) * ss(-0.05, -0.005, u);
  const eb = M.earBase,
    dEar = Math.hypot(u - eb[0] - 0.012, v - eb[1], w - eb[2]);
  len *= 1 - 0.25 * ss(0.035, 0.015, dEar);
  s.len = len;
  s.clump = lerp(0.03, 0.15, ruff);
  s.stiff = lerp(0.85, 0.7, ss(0.07, 0.02, u));
  tint(s, C.deep, 0.5 * ss(0.015, 0.04, v) * ss(0.09, 0.05, u));
  tint(s, C.deep, 0.5 * ss(0.08, 0.125, u) * ss(0.015, 0.004, w + 0.002 * nz));
  tint(s, C.buff, 0.3 * ss(0.025, -0.005, v));
  const edge =
    keyed(
      [
        [-0.04, -0.027],
        [0.0, -0.024],
        [0.03, -0.019],
        [0.055, -0.014],
        [0.075, -0.0115],
        [0.095, -0.0125],
        [0.12, -0.015],
        [0.149, -0.0172],
      ],
      u,
    ) +
    0.0032 * nz +
    0.0015 * st;
  const soft = lerp(0.016, 0.0055, ss(0.04, 0.12, u));
  const back = ss(0.045, -0.02, u + 0.008 * nz) * ss(-0.045, -0.025, v);
  const white = ss(edge + soft * 0.7, edge - soft, v);
  tint(s, C.buff, 0.55 * ss(edge + Math.min(soft * 2.6, 0.03), edge + soft * 0.8, v));
  tint(s, CREAM, 0.8 * ss(edge + Math.min(soft * 2.0, 0.022), edge - soft * 0.2, v));
  tint(s, C.white, white * (1 - 0.45 * back));
  const du = u - EYE.C[0],
    dv = v - EYE.C[1],
    dw = w - EYE.C[2];
  const ex = du * EYE.X[0] + dv * EYE.X[1] + dw * EYE.X[2],
    ey = du * EYE.Y[0] + dv * EYE.Y[1] + dw * EYE.Y[2],
    ez = du * EYE.A[0] + dv * EYE.A[1] + dw * EYE.A[2];
  const e = eyeEdge(ex, ey) + (1 - ss(-0.012, -0.002, ez)) * 0.03;
  const near = ss(0.02, 0.006, e);
  tint(s, C.buff, 0.4 * near * ss(0.002, -0.01, ex) * ss(0.002, 0.009, ey));
  const hollow = ss(0.014, 0.001, e + 0.0015 * nz) * lerp(0.65, 1.0, ss(-0.008, 0.008, ey));
  tint(s, C.brown, 0.36 * hollow);
  const [td, tt] = tearAt(u, v);
  const tw = lerp(0.005, 0.0075, tt);
  const tear = ss(tw * 1.4, tw * 0.25, td + 0.0012 * st) * ss(0.006, 0.012, w);
  tint(s, C.brown, 0.42 * tear * (1 - 0.55 * tt));
  tint(s, C.dark, 0.15 * tear * ss(0.3, 0.0, tt));
  shade(s, 1 + 0.05 * nz + 0.025 * st);
  let cu = -1,
    cv = -0.08 - 0.35 * ss(0.02, -0.02, v) * ss(0.12, 0.06, u),
    cw = 0.32 * ss(0.0, 0.02, w);
  if (e < 0.02) {
    const k = ss(0.02, 0.004, e);
    const l = Math.hypot(ex, ey) || 1,
      oy = ey / l;
    const ahead = ss(0.004, -0.008, ex),
      sy = ey < 0.0006 ? -1 : 1;
    const split = ahead * ss(1.0, 0.5, Math.abs(oy));
    const oyT = lerp(oy * 0.5, sy * 1.2, split) * k;
    cu += EYE.Y[0] * oyT;
    cv += EYE.Y[1] * oyT;
    cw += EYE.Y[2] * oyT;
    s.len = Math.min(s.len, lerp(0.003, 0.016, ss(0.004, 0.02, e)));
    s.density *= ss(0.0022, 0.0045, e);
  }
  const dn = Math.hypot((u - NOSE.C[0]) / NOSE.r[0], (v - NOSE.C[1]) / NOSE.r[1], w / NOSE.r[2]);
  s.len *= lerp(0.5, 1, ss(1.0, 2.2, dn));
  const lip = ss(0.0045, 0.001, Math.abs(v - lipV(u))) * ss(0.08, 0.1, u);
  s.len *= 1 - 0.25 * lip;
  tint(s, C.brown, 0.12 * lip);
  s.combH = [cu, cv, cw];
  if (u > EYE.C[0] + 0.014) s.region = REGION.muzzle;
  return s;
}

export async function preloadHead() {}

export function buildHead(skel) {
  const { solid, field: local } = buildField();
  const field = inHead(skel, local, [-0.07, -0.08, -0.08], [NU + 0.01, 0.07, 0.08]);
  function paint(p, n, base) {
    const [u, v, w] = skel.toHead(...p),
      sg = w < 0 ? -1 : 1;
    const s = faceCoat(u, v, Math.abs(w), toHeadDir(n, sg), sg);
    s.comb = toModelDir(s.combH, sg);
    delete s.combH;
    s.mat = FACE_MAT.skin;
    if (base) {
      const k = ss(-0.04, 0.005, u);
      if (k < 1) return blendCoat(base, s, k);
    }
    return s;
  }
  const ctx = { skel, solid, local, faceCoat, lipV };
  const meshes = [...buildEyes(ctx), buildNose(ctx), ...buildLips(ctx), ...buildEars(ctx)];
  if (WHISKERS) meshes.push(...buildWhiskers(ctx));
  return { field, blend: 0.026, coatBlend: 0.03, paint, meshes, cellSize: 0.0025 };
}
