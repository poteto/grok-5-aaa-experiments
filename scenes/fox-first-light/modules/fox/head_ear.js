import { coat, tint, shade, PALETTE as C, REGION, noise, ss } from './coat.js';
import { HEAD_MARKS as M } from './head_marks.js';
import { patch, toModelDir, FACE_MAT } from './head_geom.js';
import { add, sub, scale, madd, lerp, norm, dot, cross, len, clamp } from '../../engine/math.js';

const BLACK = { root: [0.018, 0.013, 0.011], tip: [0.026, 0.018, 0.014] };
const UMBER = { root: [0.11, 0.068, 0.048], tip: [0.19, 0.105, 0.062] };
const COCOA = { root: [0.085, 0.06, 0.047], tip: [0.12, 0.074, 0.05] };
const RUST = { root: [0.14, 0.075, 0.048], tip: [0.3, 0.125, 0.058] };
const INNER = { root: [0.74, 0.52, 0.33], tip: [0.95, 0.76, 0.52] };
const INNER_MID = { root: [0.46, 0.3, 0.19], tip: [0.72, 0.5, 0.33] };
const INNER_DEEP = { root: [0.12, 0.075, 0.05], tip: [0.2, 0.13, 0.085] };

const g = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

export const EAR_FULL_FUR = false;

export const EAR_BARE_WINDOW = false;

export function earFrame(sg) {
  const b0 = M.earBase,
    axis = norm(sub(M.earTip, b0)),
    L0 = len(sub(M.earTip, b0));
  const asym = sg > 0 ? 0 : 1;
  const b = add(b0, [0.0, -0.003, 0.0]);
  const up = norm(add(axis, asym ? [-0.03, 0, 0.03] : [0.005, 0, -0.01]));
  const face0 = norm(asym ? [0.71, 0.1, 0.7] : [0.77, 0.1, 0.64]);
  const F0 = norm(sub(face0, scale(up, dot(face0, up))));
  const S0 = cross(up, F0);
  return { b0: b, up, F0, S: S0[2] > 0 ? S0 : scale(S0, -1), L: L0 * (asym ? 0.99 : 1.01) };
}

function outline(h, lateral) {
  if (h < 0) return 1 + h * 2.2 + 0.6 * h * h;
  const p = lateral ? 1.8 : 1.65,
    e = lateral ? 0.7 : 0.68;
  return Math.pow(Math.max(0, 1 - Math.pow(h, p)), e);
}

export function buildEars({ skel }) {
  const NU = 24,
    NV = 36,
    H = NV / 2;
  return [1, -1].map((sg) => {
    const sd = sg > 0 ? 'R' : 'L';
    const { b0, up, F0, S, L } = earFrame(sg);
    const sample = (a, j) => {
      const h = lerp(-0.25, 1, a);
      const hc = clamp(h, 0, 1);
      const front = j < H;
      const q = (front ? j : j - H) / H;
      const lin = front ? -1 + 2 * q : 1 - 2 * q;
      const s = Math.sin((lin * Math.PI) / 2) * 0.35 + lin * 0.65;
      const lat = s > 0,
        side = ss(-0.5, 0.5, s);
      const irr = 1 + 0.03 * noise.simplex3(hc * 6, lat ? 1 : 5, sg * 2.3);
      const pouch = 1 - 0.16 * side * ss(0.3, 0.0, h);
      const A = 0.039 * lerp(outline(h, false), outline(h, true), side) * irr * pouch + 0.0014;
      const wrap = lerp(1.55, 1.05, Math.pow(hc, 0.8));
      const rad = A / wrap;
      const curl = lerp(0.9, lerp(1.05, 0.98, ss(0.2, 0.8, hc)), side);
      const ang = s * wrap * curl;
      const depth = rad * (1 - Math.cos(wrap));
      const bow = -0.003 * Math.sin(Math.PI * hc) + 0.0015 * hc * hc;
      const c = madd(madd(madd(b0, up, h * L), F0, bow), S, 0.0015 * Math.sin(Math.PI * hc) - 0.001);
      const T = lerp(0.0095, 0.0046, ss(0, 0.7, hc)) * (0.4 + 0.6 * ss(1.0, 0.82, hc)) + (h < 0 ? -h * 0.025 : 0);
      const as = Math.abs(s),
        rim = Math.sqrt(Math.max(0, 1 - as ** 6));
      const antiHelix = 0.0036 * g(h, 0.22 - 0.06 * s, 0.075) * ss(1.0, 0.5, as);
      const concha = -0.0055 * g(h, 0.08, 0.16) * g(s, 0.15, 0.5);
      const rib =
        0.0013 * g(s, -0.38 + 0.1 * hc, 0.16) * ss(0.25, 0.4, hc) * ss(0.9, 0.6, hc) +
        0.0011 * g(s, 0.42, 0.15) * ss(0.3, 0.45, hc) * ss(0.85, 0.55, hc);
      const scapha = -0.004 * g(s, 0.05, 0.45) * g(hc, 0.5, 0.25);
      const helix = (lat ? 0.0006 : 0.002) * g(as, 0.82, 0.13) * ss(0.75, 0.1, hc);
      const relief = (antiHelix + concha + rib + scapha + helix) * (h < 0 ? ss(-0.2, 0, h) : 1) * ss(1, 0.8, hc);
      let off;
      if (front) off = -Math.min(T * 0.3 * rim + relief * rim, rad * 0.6);
      else off = (T * (0.6 + 0.6 * (1 - s * s)) - 0.5 * Math.min(relief, 0) - 0.25 * Math.max(relief - helix, 0)) * rim;
      const r = rad + off;
      const x = r * Math.sin(ang),
        z = rad - r * Math.cos(ang) - depth * 0.6;
      const p = madd(madd(c, S, x), F0, z);
      p[2] -=
        0.01 * ss(0.4, 0.0, h) * ss(-0.4, 0.9, s) +
        0.01 * ss(0.08, -0.2, h) * ss(-0.6, 0.6, s) +
        0.004 * ss(0.1, -0.25, h);
      const out = add(scale(S, Math.sin(ang)), scale(F0, -Math.cos(ang)));
      return { p, h, hc, s, front, relief, n: front ? scale(out, -1) : out };
    };
    const m = patch(skel, sg, NU, NV, (i, j) => sample(i / NU, j), { wrap: true, hint: (p, v) => v.n });
    const attrs = m.V.map((v) => {
      const { h, hc, s, front } = v;
      const nz = noise.fbm3(s * 3 + sg * 5, hc * 2.2, 1.3, 3);
      const streak = noise.simplex3(s * 6 + sg * 3, hc * 1.3, 4.1);
      const edge = Math.abs(s);
      let o, lz;
      const inner = front && edge < 0.97;
      const cavity = clamp(0.35 + 0.65 * ss(0.002, -0.003, v.relief), 0, 1) * ss(0.95, 0.3, edge) * ss(1.0, 0.4, hc);
      if (inner) {
        o = coat(INNER_MID, { region: REGION.innerEar, density: 1.5, clump: 0.5, stiff: 0.55 });
        const q = s + 0.16 * nz + 0.08 * streak;
        const deep = ss(0.8, 0.05, Math.abs(q - 0.25)) * g(hc + 0.08 * nz, 0.36, 0.3);
        tint(o, INNER_DEEP, 0.85 * Math.max(deep, 0.5 * ss(0.6, 1, cavity)));
        const tuft = Math.max(
          ss(0.1, -0.55, q) * ss(0.95, 0.5, hc),
          0.75 * ss(0.34, 0.1, hc + 0.12 * streak),
          0.5 * ss(0.55, 0.9, q) * ss(0.65, 0.3, hc),
        );
        tint(o, INNER, tuft);
        tint(o, C.buff, 0.3 * ss(0.65, 0.95, hc));
        const rimT = ss(0.8, 1.15, Math.max(edge, hc) + 0.08 * nz) * ss(0.25, 0.6, hc);
        tint(o, C.brown, (s > 0 ? 0.35 : 0.22) * rimT);
        shade(o, 1 + 0.1 * nz);
        o.len = 0.009 + 0.009 * tuft * ss(0.9, 0.2, hc);
        o.len *= lerp(1, 0.6, ss(0.6, 0.95, edge));
        o.comb = toModelDir(norm(add(up, scale(S, -s * lerp(0.7, 0.2, ss(0.55, 1.0, edge))))), sg);
        if (EAR_BARE_WINDOW && g(s, 0.2, 0.35) * g(hc, 0.55, 0.2) + 0.15 * nz > 0.45) {
          o.len = 0;
          o.density = 0;
        }
        lz = -1 - cavity;
      } else {
        o = coat(C.russet, { region: REGION.ear, density: 1.5, clump: 0.15, stiff: 0.8 });
        const t = h + 0.05 * nz + 0.02 * streak + 0.04 * edge * edge + (sg < 0 ? -0.02 : 0.0);
        tint(o, RUST, ss(-0.04, 0.12, t));
        tint(o, UMBER, ss(0.06, 0.26, t));
        tint(o, COCOA, clamp((t - 0.16) / 0.18, 0, 1));
        const dark = ss(0.1, 0.28, t);
        const deepK = clamp((t - 0.26) / 0.3, 0, 1);
        tint(o, BLACK, EAR_FULL_FUR ? deepK : dark);
        const fringe = ss(0.8, 0.98, edge) * ss(0.9, 0.6, hc);
        o.len = lerp(
          lerp(0.013, 0.005, ss(0.0, 0.4, hc)),
          EAR_FULL_FUR ? lerp(0.0065, 0.0045, ss(0.5, 1, edge)) : 0.0045,
          dark,
        );
        o.density = EAR_FULL_FUR ? lerp(1.5, 1.0, dark) : lerp(1.3, 0.4 * fringe, ss(0.1, 0.6, dark));
        if (o.density < 0.05) {
          o.len = 0;
          o.density = 0;
        }
        lz = dark;
        if (front) {
          const up_ = ss(0.25, 0.6, hc);
          tint(o, C.brown, 0.7 * up_);
          tint(o, INNER_MID, 0.25 * up_);
          lz = 0.2 * up_;
          o.len = lerp(0.01, 0.005, up_);
          o.density = 1.2;
        }
        o.comb = toModelDir(norm(add(up, scale(S, s * 0.5))), sg);
      }
      o.mat = FACE_MAT.ear;
      o.loc = [s, h, lz];
      if (h < -0.1) o.density *= ss(-0.25, -0.1, h);
      const wHead = ss(0.05, -0.22, h),
        wTip = ss(0.3, 0.75, h);
      o.bones = [
        ['head', wHead],
        ['ear' + sd, (1 - wHead) * (1 - wTip)],
        ['earTip' + sd, (1 - wHead) * wTip],
      ].filter((b) => b[1] > 1e-3);
      return o;
    });
    return { pos: m.pos, nrm: m.nrm, idx: m.idx, count: m.count, attr: (i) => attrs[i] };
  });
}
