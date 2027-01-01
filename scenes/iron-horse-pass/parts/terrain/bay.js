//
//
//
//
import * as L from '../../world/layout0.js';
import { ss, tileAt, F32 } from './range/grid.js';
import { riv, across, TA, TB, warpZ } from './form.js';

//
//
export const BAY = {
  on: 1,
  at: -12,
  grade: 0.7,
  drop: 0.12,
  turn: 0.25,
  deep: 8,
  fill: 0.85,
  wide: -8,
  top: -5,
  reach: 12,
  back: 19,
  pale: 0.17,
  crag: 0.75,
  worn: 0.62,
  spur: 0,
  buttress: 1,
  rough: 0.7,
};

const [DX, DZ] = L.STRAIGHT.dir,
  [OX, , OZ] = L.trackPos(0);
const tn = Math.hypot(BAY.turn, 1),
  FS = BAY.turn / tn,
  FU = 1 / tn;
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);
const n1 = (x, z, m) => tileAt(TA, x / m + 311, z / m + 148),
  n2 = (x, z, m) => tileAt(TB, x / m + 77, z / m + 263);

//
export const apronUV = (x, z) => {
  const px = x - OX,
    pz = z - OZ,
    s = px * DX + pz * DZ + 15,
    u = px * DZ - pz * DX - 60;
  return [-s * FU + u * FS, s * FS + u * FU];
};
//
const SPURS = [
  [13, -11, 6.5],
  [-2, -3, 4.2],
  [26, -4, 4.5],
];
//
export function spurAt(x, z) {
  const [side, al] = apronUV(x, z),
    t = side - 0.35 * al,
    r = 2.2 * n2(t, al * 0.6, 0.3) + 1.2 * n1(al, t, 0.25);
  let v = -9;
  for (const [c, low, w] of SPURS)
    v = Math.max(v, Math.min(w * (0.35 + 0.65 * ss(low, low + 14, al)) + r - Math.abs(t - c), (al - low) * 0.6 + r));
  return ss(BAY.spur - 0.6, BAY.spur + 0.6, v);
}

//
export const bayColour = () => [BAY.pale * 1.06, BAY.pale, BAY.pale * 0.93];

//
export function shapeBay(H, I, n, half, cell) {
  const W = F32(n * n);
  if (!BAY.on) return W;
  const X = (i) => -half + (i + 0.5) * cell,
    idx = (v) => Math.max(0, Math.min(n - 1, Math.floor((v + half) / cell)));
  for (let j = idx(-150); j <= idx(15); j++)
    for (let i = idx(-120); i <= idx(40); i++) {
      const x = X(i),
        z = X(j),
        k = j * n + i,
        px = x - OX,
        pz = z - OZ;
      const s = px * DX + pz * DZ,
        u = px * DZ - pz * DX; //
      if (u < 8 || u > 130 || s < -100 || s > 30) continue;
      const d = across(z, x - riv(z, 0)),
        e = -d - riv(z, 2);
      if (e < 1) continue;
      const ry = riv(warpZ(z, d), 1),
        a = n1(x, z, 0.45),
        b = n2(x, z, 0.35),
        c = n1(z, x, 0.8),
        h0 = H[k];
      const al = (s + 15) * FS + (u - 60) * FU,
        along = al + 2.5 * a,
        side = -(s + 15) * FU + (u - 60) * FS;
      //
      const cone = tileAt(TA, side / 0.3 + 40, along / 0.9 + 400),
        run = tileAt(TB, side / 0.2 + 200, along / 1.1 + 50);
      let face = BAY.at + BAY.grade * along + 0.7 * a + 0.9 * cone + 0.35 * run + 0.08 * b;
      //
      const wall = Math.max(0, side - 40 - BAY.wide + 4 * c);
      const floor = BAY.at - BAY.deep + BAY.drop * Math.max(0, side + 10) + 0.5 * cone;
      face = smax(face, floor, 6) + 0.025 * wall * wall;
      //
      face = smin(face, ry + 1.5 + 2.2 * Math.max(0, e - 2), 4);
      //
      const railY = s * L.STRAIGHT.grade;
      face = smax(face, railY - 1.5 - 0.8 * Math.max(0, u - 9), 2);
      let t = face;
      if (face > h0)
        t = h0 + Math.max(0, smin(face, Math.max(h0, railY - 1 + 0.8 * a), 3) - h0) * BAY.fill * (1 - ss(80, 100, u));
      const w = ss(10, 24, u + 3 * a) * (1 - ss(100, 125, u + 6 * a)) * ss(-100, -88, s) * ss(1.5, 5, e + a);
      H[k] = h0 + (t - h0) * w;
      I.lock[k] = Math.max(I.lock[k], 0.7 * w * ss(0, 2, Math.abs(t - h0)));
      W[k] =
        w *
        ss(4, 10, e + 2 * c) *
        (1 - ss(4, 16, wall + 3 * cone)) *
        ss(-18 - 3 * cone, -9 - 3 * cone, along + 4 * a) *
        (1 - ss(BAY.top, BAY.top + 3, H[k] - railY + 1.5 * cone + b));
    }
  return W;
}

//
export const bayLoose = (w, x, z) => (w > 0 ? w * (1 - BAY.buttress * spurAt(x, z)) : 0);

//
const f = (v) => (+v).toFixed(4),
  v3 = (c) => `vec3f(${c.map(f).join(', ')})`,
  v2 = (a, b) => `vec2f(${f(a)}, ${f(b)})`;
export const bayWGSL = () => `
const BAYC = ${v3(bayColour())};
const BAYF = ${v2(FS * DX + FU * DZ, FS * DZ - FU * DX)};
const BAYS = ${v2(-FU * DX + FS * DZ, -FU * DZ + FS * DX)};
const BAYO = ${v2(OX - 15 * DX + 60 * DZ, OZ - 15 * DZ - 60 * DX)};
`;
//
export const bayBody = () => `
    var bw = 0.0; var bg = vec3f(0.0); var bl = 1.0; var bo = 1.0;
    if (M.b.w > 0.01) {
      let bz = p.xz - BAYO; let bm2 = vec2f(dot(bz, BAYS), dot(bz, BAYF));
      let uT = vec3f(BAYS.x, 0.0, BAYS.y); let uB = normalize(vec3f(BAYF.x, 0.7, BAYF.y));
      let q = vec2f(dot(p, uT), dot(p, uB)); let qa = vec2f(dot(dx, uT), dot(dx, uB)); let qb = vec2f(dot(dy, uT), dot(dy, uB));
      let fs = vec2f(34.0, 150.0);
      let fall = (textureSampleGrad(rgDet, rgRep, q / fs, 3, qa / fs, qb / fs) - 0.5) * 5.0;
      // coarse angular rubble over finer gravel, sorted into lenses along the fall line
      let qs = vec2f(1.0, 1.25);
      let k1 = (textureSampleGrad(rgDet, rgRep, q / (26.0 * qs), 5, qa / (26.0 * qs), qb / (26.0 * qs)) - 0.5) * vec4f(2.0, 2.0, 5.0, 2.5);
      let k2 = (textureSampleGrad(rgDet, rgRep, q / 11.0 + 0.31, 5, qa / 11.0, qb / 11.0) - 0.5) * vec4f(2.0, 2.0, 5.0, 2.5);
      let k3 = (textureSampleGrad(rgDet, rgRep, q / (40.0 * qs) + 0.57, 5, qa / (40.0 * qs), qb / (40.0 * qs)) - 0.5) * vec4f(2.0, 2.0, 5.0, 2.5);
      let coarse = smoothstep(-0.8, 0.8, fall.z + 0.6 * S.h - 0.08 * bm2.y);
      let kk = mix(k2 + 0.4 * k1, k1 + 0.6 * k3 + 0.3 * k2, coarse);
      let em2 = 4.0 * M.b.w * (1.0 - M.b.w);
      bw = smoothstep(0.3, 0.6, M.b.w + (0.35 * fall.z + 0.25 * S.h + 0.2 * kk.z) * em2);
      // runs of fresher debris between darker weathered streaks
      let runs = smoothstep(-1.4, 1.4, fall.w + 0.8 * fall.z + 0.4 * W.h);
      // the fresher rubble fans out downhill; older debris around it is darker and more weathered
      let edge2 = ${f(BAY.reach)} - 0.3 * bm2.y + 3.5 * fall.z + 1.5 * kk.z;
      let fresh = (1.0 - smoothstep(edge2 - 3.0, edge2 + 3.0, bm2.x)) * (1.0 - smoothstep(${f(BAY.back - 3)}, ${f(BAY.back + 4)}, bm2.y + 3.0 * fall.w));
      let age = mix(${f(BAY.worn)}, 1.0, fresh) * mix(0.85, 1.0, smoothstep(0.4, 1.0, M.b.w));
      var cb2 = BAYC * clamp(1.0 + 0.18 * kk.z + 0.3 * kk.w, 0.5, 1.4) * mix(0.74, 1.2, runs) * age;
      bg = (uT * kk.x + uB * kk.y) * ${f(0.8 * BAY.rough)};
      bl = clamp(1.0 + 0.14 * kk.z * ${f(BAY.rough)}, 0.55, 1.15); bo = clamp(1.0 + 0.2 * kk.z, 0.6, 1.1);
      // outcrops: jointed rock showing through between the runs, longer up the fall line
      let oc = vec2f(30.0, 64.0);
      let o4 = (textureSampleGrad(rgDet, rgRep, q / oc + 0.13, 4, qa / oc, qb / oc) - 0.5) * 5.0;
      let crag = smoothstep(0.0, 0.25, 0.7 * o4.z + 0.6 * fall.w - 0.5 * fall.z + ${f(BAY.crag)} - 1.45 + 0.15 * kk.z);
      if (crag > 0.0) {
        let jc = vec2f(22.0, 12.0);
        let j7 = (textureSampleGrad(rgDet, rgRep, q / jc, 7, qa / jc, qb / jc) - 0.5) * vec4f(2.0, 2.0, 5.0, 5.0);
        let jj = j7.z + 0.6 * o4.z;
        cb2 = mix(cb2, BAYC * vec3f(0.8, 0.83, 0.88) * clamp(1.0 + 0.25 * jj + 0.25 * o4.w, 0.5, 1.4) * mix(0.8, 1.0, fresh), crag);
        bg = mix(bg, uT * (j7.x + o4.x) * 0.9 + uB * (j7.y + o4.y) * 0.9, crag); bl = mix(bl, clamp(0.95 + 0.2 * jj, 0.5, 1.15), crag);
      }
      c = mix(c, cb2, bw);
    }
`;
