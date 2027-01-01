import { sat, mix, clamp, fbm, sstep } from '../corals/util.js';
import * as STANDS from './cover-stands.js';
import { ROCK_S, ROCK_RES } from './land-rock.js';

export const LOOK = {
  tile: 6.5,
  tile2: 2.4,
  bump: 1.1,
  fine: 0.45,
  bare: 0.0,
  bite: 0.85,
  farBite: 1.7,
  alb: 0.8,
  warm: 0.85,
  sunK: 1.0,
  roll: 0.6,
  fillK: 0.7,
  ao: 0.0,
  bay: 0.5,
  form: 0.45,
  canopy: 0.86,
  gain: 1.5,
  crevice: 0.8,
  shelter: 0.4,
  crack: 0.85,
  crackTile: 8.0,
  skyK: 1.6,
  farForm: 0.6,
  farTurn: 0.9,
  nearMute: 0.25,
  vary: 1.0,
  patch: 5.5,
  farCover: 0.75,
  farYield: 0.6,
  farCell: 0.9,
  far0: 24,
  far1: 38,
  farGain: 1.0,
  shadow: 0.6,
};
const K = LOOK;
const f = (v) => (+v).toFixed(4);
const hue = (u, v, l) => {
  const c = [2 ** u, 1, 2 ** v],
    k = l / (0.2126 * c[0] + 0.7152 + 0.0722 * c[2]);
  return c.map((x) => x * k);
};

const PAL = [
  [0.68, -0.74, 0.17],
  [0.78, -0.78, 0.125],
  [0.6, -0.64, 0.155],
  [0.8, -1.0, 0.17],
  [0.68, -0.74, 0.16],
  [0.5, -0.76, 0.14],
  [0.78, -0.78, 0.13],
  [0.86, -0.66, 0.145],
].map((c) => hue(...c));

const FAM = {
  pale: [0.72, -0.9, 1.45],
  tan: [0.84, -1.02, 1.18],
  khaki: [0.7, -0.95, 1.02],
  brown: [0.86, -0.92, 0.74],
  dark: [0.74, -0.82, 0.56],
  russet: [0.88, -0.78, 0.95],
  ochre: [0.9, -1.12, 1.22],
};

const ROWS = [
  [
    ['dark', 0.22],
    ['tan', 0.46],
    ['brown', 0.32],
  ],
  [
    ['pale', 0.32],
    ['russet', 0.2],
    ['khaki', 0.24],
    ['ochre', 0.16],
    ['dark', 0.08],
  ],
];
const famMean = ROWS.flat().reduce((a, [k, s]) => a + s * FAM[k][2], 0) / 2;
const famV = (k) => `vec3f(${f(FAM[k][0])}, ${f(FAM[k][1])}, ${f(FAM[k][2] / famMean)})`;
const rowCode = (row, v) => {
  let acc = 0,
    s = `var ${v} = ${famV(row[0][0])};`;
  for (let i = 1; i < row.length; i++) {
    acc += row[i - 1][1];
    s += ` ${v} = mix(${v}, ${famV(row[i][0])}, smoothstep(${f(acc - 0.04)}, ${f(acc + 0.04)}, a));`;
  }
  return s;
};

function cleft(rock, x, y, z, nx, ny, nz) {
  const o = (r) => sat((r - rock(x + nx * r, y + ny * r, z + nz * r)) / r);
  return sat((0.4 * o(0.7) + 0.35 * o(1.3) + 0.25 * o(2.2)) * 1.5 - 0.12);
}

function shelter(rock, x, y, z, nx, ny, nz) {
  const sx = x + nx * 0.6,
    sy = y + ny * 0.6,
    sz = z + nz * 0.6;
  let m = 1;
  for (let t = 0.8; t <= 4.5; t += 0.9) {
    const d = rock(sx + 0.25 * t, sy + t, sz - 0.22 * t);
    m = Math.min(m, (d + 0.1) / (t * 0.5));
    if (m <= 0) return 1;
  }
  return sat(1 - m);
}

function openness(rock, x, y, z, nx, ny, nz) {
  const a = sat(rock(x + nx * 1.5, y + ny * 1.5, z + nz * 1.5) / 1.5);
  const b = sat(rock(x + nx * 3, y + ny * 3 + 0.8, z + nz * 3) / 2.8);
  const up = sat(rock(x + nx * 1.2, y + ny * 1.2 + 3, z + nz * 1.2) / 2.2);
  return 0.3 * a + 0.4 * b + 0.3 * up;
}
function lushOwn(x, y, z, ny, form, open) {
  const n = fbm(x * 0.2 + 17, y * 0.26, z * 0.2, 2) * 2.6;
  return sstep(-1.3, -0.45, n + 0.3 * form + 0.3 * (ny - 0.1) + 1.0 * (open - 0.42));
}

const lush = (x, y, z, ny, form, open) => {
  const v = typeof STANDS.lush === 'function' ? STANDS.lush(x, y, z, ny, form, open) : NaN;
  return Number.isFinite(v) ? sat(v) : lushOwn(x, y, z, ny, form, open);
};

export function paint(V, nv, VF, site, rock) {
  const stain = new Float32Array(nv * 6);
  for (let v = 0; v < nv; v++) {
    const o = v * VF,
      x = V[o],
      y = V[o + 1],
      z = V[o + 2],
      nx = V[o + 3],
      ny = V[o + 4],
      nz = V[o + 5];
    const form0 = V[o + 12],
      rise = V[o + 11];
    const r4 = 2.0,
      c4 = clamp(
        ((rock(x - nx * r4, y - ny * r4, z - nz * r4) + rock(x + nx * r4, y + ny * r4, z + nz * r4)) / r4) * 1.8,
        -1,
        1,
      );
    const open = openness(rock, x, y, z, nx, ny, nz);
    const L = lush(x, y, z, ny, form0, open);
    const cav0 = V[o + 8];
    V[o + 6] = mix(V[o + 6], 1, K.ao);
    V[o + 8] = sat(cav0);
    V[o + 9] = 1 + Math.round(197 * sat(0.5 + fbm(x * 0.12 + 5, y * 0.15, z * 0.12, 2) * 1.3));
    V[o + 10] = sat(sstep(0.75, 0.95, ny) * sstep(0.35, 0.7, cav0) * 0.45 * (1 - sstep(-12, -8, y)));
    V[o + 11] = clamp(rise, 0, 4);
    V[o + 12] = clamp(form0 * 0.65 + c4 * 0.35 + 0.05, -1, 1);
    stain[v * 6] = open;
    stain[v * 6 + 1] = L;
    stain[v * 6 + 4] = cleft(rock, x, y, z, nx, ny, nz);
    stain[v * 6 + 5] = shelter(rock, x, y, z, nx, ny, nz);
  }
  return stain;
}

const pal = PAL.map(
  (c, i) => `if (r < ${((i + 1) / PAL.length).toFixed(4)}) { return vec3f(${c.map(f).join(', ')}); }`,
).join('\n  ');

export const MON_FUNCS = `
@group(2) @binding(9) var tR: texture_2d<f32>;
@group(2) @binding(10) var tR2: texture_2d<f32>;
@group(2) @binding(11) var tR3: texture_2d<f32>;
fn monOf(c: u32) -> vec4f { return vec4f(vec4u(c, c >> 5u, c >> 10u, c >> 15u) & vec4u(31u)) / 31.0; }
var<private> monS: vec4f;   //
var<private> monC: f32;     //
var<private> monX: vec4f;   //

//
fn monKeep(P: f32, fp: f32) -> f32 { let q = fp / P; return exp(-12.0 * q * q); }
fn monH33(p: vec3f) -> vec3f { var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
fn monPal(r: f32) -> vec3f {
  ${pal}
  return vec3f(${PAL[0].map(f).join(', ')});
}

//
fn monHue(u: f32, v: f32) -> vec3f { let c = vec3f(exp2(u), 1.0, exp2(v)); return c / dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

//
//
fn monFamily(p: vec3f, rag: f32) -> vec3f {
  let q = macroN(ROT * p / ${f(K.patch)} + 41.0).xy + vec2f(rag, -rag * 0.7) * 0.05;
  let u = 1.0 / (1.0 + exp(-(q - 0.5) * 9.0)); let a = u.x;
  ${rowCode(ROWS[0], 'c0')}
  ${rowCode(ROWS[1], 'c1')}
  return mix(c0, c1, smoothstep(0.46, 0.54, u.y));
}

//
//
fn monNear(d: f32) -> f32 { return ${f(K.nearMute)}; }
fn monMute(fam: vec3f, k: f32) -> vec3f { return vec3f(mix(fam.x, min(fam.x, 0.66), k), mix(fam.y, max(fam.y, -0.74), k), mix(fam.z, min(fam.z, 1.0) * 0.6 + 0.38, k)); }

//
//
fn monSky(N: vec3f, Nb: vec3f, L: vec3f, k: f32) -> f32 {
  let up = normalize(vec3f(0.0, 1.0, 0.0) + L * 0.5);
  return exp2(clamp((dot(Nb, up) - dot(N, up)) * k, -1.1, 0.9));
}

//
//
struct MonCrev { c: f32, t: f32, g: vec3f };
fn monCrev(p: vec3f, ax: i32, seam: f32, k: f32, fp: f32) -> MonCrev {
  var o: MonCrev;
  let uv = projD(p, ax) * k + vec2f(f32(ax) * 0.217, f32(ax) * 0.531);
  let C = textureSampleLevel(tR3, linearRepeat, uv, max(log2(fp * k * ${f(ROCK_RES)}), 0.0));
  let e = 1.0 - smoothstep(0.1, 0.5, seam);
  o.c = C.x * e; o.t = (C.y - 0.5) * 5.0 * e; o.g = unproj((C.zw - 0.5) * ${f(2 * ROCK_S)}, ax) * e;
  return o;
}

struct MonCol { h: f32, n: vec3f, id: f32, sh: f32, k: f32 };
//
//
fn monColonies(q: vec3f, N: vec3f, wall: f32, dens: f32, lt: vec3f) -> MonCol {
  let b = floor(q - 0.5);
  var o: MonCol; o.h = 0.0; o.n = N; o.id = 0.0; o.sh = 0.0; o.k = 0.0;
  for (var c = 0; c < 8; c++) {
    let g = b + vec3f(f32(c & 1), f32((c >> 1) & 1), f32((c >> 2) & 1));
    let hh = monH33(g + 71.0);
    let u1 = fract(hh.z * 5.13 + hh.x * 3.1); let u2 = fract(hh.x * 9.7 + hh.y * 3.1); let u3 = fract(hh.y * 7.3 + hh.z * 2.3);
    let on = smoothstep(u1 - 0.1, u1 + 0.1, dens * 1.2 - 0.1);
    let rad = (0.46 + 0.32 * u3 * u3) * on + 1e-3;
    let shelf = wall * step(0.7, u2);
    let asp = vec3f(1.0, 1.0 - 0.45 * shelf, 1.0);
    let d0 = q - (g + 0.25 + 0.5 * hh);
    //
    let dn = dot(d0, N);
    let d = (d0 - N * dn * 0.6) / (asp * rad);
    let dd = dot(d, d);
    let hgt = max(1.0 - dd, 0.0) * rad;
    if (hgt > o.h) {
      o.h = hgt; o.id = fract(hh.x * 3.71 + hh.z * 1.93); o.k = shelf;
      o.n = normalize(N * 0.55 + d / asp * 1.1);
    }
    let e = d + lt * 0.6;
    o.sh = max(o.sh, (1.0 - smoothstep(0.3, 1.5, dot(e, e))) * on);
  }
  return o;
}
`;

export const MON_PRE = 'monX = saturate(i.st);';

export const MON_ALBEDO = `
  {
    let nv0 = abs(dot(N, V));
    let fpx = fp * mix(1.7, 1.0, smoothstep(0.2, 0.7, nv0));
    let far2 = smoothstep(12.0, 40.0, dist);
    let openK = monX.x; let lushK = monX.y; let canK = monX.z;
    let steep = 1.0 - smoothstep(0.45, 0.85, abs(N.y));

    //
    let wp = p + (mac.xyz - 0.5) * 0.3;
    let Q = projW(Nq, 0.08);
    let k1 = 1.0 / ${f(K.tile)}; let k2 = 1.0 / ${f(K.tile2)};
    let near2 = 1.0 - smoothstep(14.0, 26.0, dist);
    var G = vec3f(0.0); var A = vec2f(0.0); var B = vec4f(0.0); var F = vec4f(0.0, 0.0, 0.5, 0.0); var wsum = 0.0; var shd0 = 0.0;
    for (var k = 0; k < 2; k++) {
      let wk = Q.w[k]; let ax = Q.i[k];
      if (wk < 0.05) { break; }
      let uv = projD(wp, ax); let off = f32(ax) * 0.371;
      let dx = projD(qx, ax) * TILE; let dy = projD(qy, ax) * TILE;
      let ua = uv * k1 + vec2f(off, off * 1.7);
      let a1 = textureSampleGrad(tR, linearRepeat, ua, dx * k1, dy * k1);
      let b1 = textureSampleGrad(tR2, linearRepeat, ua, dx * k1, dy * k1);
      var s = (a1.zw - 0.5) * ${f(2 * ROCK_S)};
      var f2 = vec4f(0.78, 0.1, 0.5, 0.5); var occS = 0.0;
      //
      let nf = select(0.0, near2 * (1.0 - smoothstep(0.15, 0.5, Q.w.y)), k == 0);
      if (nf > 0.0) {
        let ub = vec2f(uv.y, -uv.x) * k2 + 0.43;
        let ex = vec2f(dx.y, -dx.x) * k2; let ey = vec2f(dy.y, -dy.x) * k2;
        let a2 = textureSampleGrad(tR, linearRepeat, ub, ex, ey);
        let b2 = textureSampleGrad(tR2, linearRepeat, ub, ex, ey);
        let s2 = (a2.zw - 0.5) * ${f(2 * ROCK_S)};
        s = s * (1.0 - 0.15 * nf) + vec2f(-s2.y, s2.x) * ${f(K.fine)} * nf;
        f2 = mix(f2, vec4f(a2.y, b2.y, b2.x, b2.w), nf);
        //
        let lu = projD(normalize(L + vec3f(0.0, 0.8, 0.0)), ax);
        let h1 = textureSampleLevel(tR, linearRepeat, ua + lu * (0.18 * k1), 3.5).x;
        occS = saturate((h1 - a1.x - 0.05) * 5.5) * nf;
      }
      //
      let wb = wk * wk * wk * (0.2 + a1.x * 1.6);
      G += unproj(s, ax) * wb; A += a1.xy * wb; B += b1 * wb; F += f2 * wb; shd0 += occS * wb; wsum += wb;
    }
    let iw2 = 1.0 / max(wsum, 1e-8);
    shd0 *= iw2; G *= iw2; A *= iw2; B *= iw2; F *= iw2;
    let lift = (B.x * 2.0 - 1.0) + (F.z * 2.0 - 1.0) * 0.6;
    let pit = max(B.y, F.y * 0.85);
    let rO = A.y * mix(1.0, F.x * 1.25, 0.8);

    //
    let cleftK = saturate(i.cs.x); let shelK = saturate(i.cs.y);
    let CV = monCrev(p, Q.i.x, Q.w.y, 1.0 / ${f(K.crackTile)}, fpx);
    let broken = smoothstep(0.28, 0.58, mac.w + cleftK * 0.3);
    let crack = smoothstep(0.05, 0.75, CV.c) * mix(0.55, 1.0, broken);

    //
    let zone = macroN(ROT * p * 0.11 + 23.0);
    let c1 = macroN(ROT * p * 0.5 + 3.0 + (mac.xyz - 0.5));
    let edge = lift * 0.25 + (hgt - 0.5) * 0.6 + CV.t * 0.06;
    let bf = mix(0.62 - lushK * 0.55, 0.85 - lushK * 0.8, monX.w) + (c1.x - 0.5) * mix(0.9, 0.6, monX.w) + (zone.x - 0.5) * 0.5 + steep * 0.12 + (1.0 - smoothstep(-0.7, -0.1, N.y)) * 0.5 + form * 0.12 + edge + ${f(K.bare)};
    let bw = 0.05 + fpx * 2.0;
    let bare = smoothstep(0.5 - bw, 0.5 + bw, bf) * (1.0 - sd);

    //
    //
    let l0 = max(luminance(alb), 0.02);
    let grain = clamp(l0 / 0.14, 0.7, 1.35);
    let tone2 = B.w + (F.w - 0.5) * 0.8;
    let fam = monMute(monFamily(p, lift + (hgt - 0.5) + CV.t * 0.5), monNear(dist));
    //
    let famL = mix(1.0, fam.z * clamp(1.0 + 0.28 * CV.t, 0.55, 1.55), ${f(K.vary)});
    //
    let worn = smoothstep(0.4, 0.72, tone2 + lift * 0.25 + CV.t * 0.08);
    var rk = monHue(mix(fam.x, 0.62, worn * 0.3), mix(fam.y, -0.8, worn * 0.3)) * 0.145 * famL * mix(0.82, 1.3, worn);
    rk = mix(rk, monHue(fam.x * 0.85, fam.y * 0.85) * 0.075, smoothstep(0.56, 0.66, c1.z - lift * 0.3 + cleftK * 0.15) * 0.75);
    rk = mix(rk, vec3f(0.185, 0.143, 0.132), B.z * 0.35);
    rk *= (0.85 + 0.3 * i.n.w) * mix(1.0, grain, 0.4) * (1.0 - 0.5 * pit) * clamp(1.0 + lift * 0.25, 0.75, 1.25);
    rk *= 1.0 + 0.1 * steep;
    //
    let cov = mix(alb, monHue(fam.x, fam.y) * l0, ${f(K.warm)}) * famL;
    var a = mix(cov / (1.0 + 0.15 * steep), rk, bare * 0.9);
    monC = max((1.0 - ${f(K.crack)} * crack) * (1.0 - ${f(K.crevice)} * cleftK) * (1.0 - ${f(K.shelter)} * shelK), 0.12);

    //
    var fsh = 1.0; var cvF = 0.0;
    var Gm = G * ${f(K.bump)} * mix(0.7, 1.0, bare) + CV.g * (0.7 * mix(0.4, 1.0, broken));
    let farC = smoothstep(${f(K.far0)}, ${f(K.far1)}, dist);
    let fk1 = ${f(K.farCover)} * farC * smoothstep(-0.8, -0.3, N.y) * smoothstep(0.1, 0.45, openK) * (1.0 - 0.7 * bare) * (1.0 - ${f(K.farYield)} * monX.w);
    if (fk1 > 0.02) {
      let cs = ${f(K.farCell)};
      let cq = (p + (mac.xyz - 0.5) * 1.0 + (c1.wzy - 0.5) * 0.6) / cs + vec3f(lift, -lift, lift) * 0.1;
      let lt = normalize(vec3f(0.0, 1.0, 0.0) + L * 0.6);
      let dn = clamp(0.55 + 0.4 * lushK + 0.4 * (zone.z - 0.5), 0.4, 1.0);
      let k1c = monColonies(cq, N, steep, dn, lt);
      let k2c = monColonies(cq * 1.8 + 11.3, N, steep, dn, lt);
      let r1 = monKeep(cs * 1.1, fpx); let r2 = monKeep(cs * 0.7, fpx);
      let in1 = smoothstep(0.0, 0.06 + fpx / cs, k1c.h);
      let in2 = smoothstep(0.0, 0.06 + fpx * 1.8 / cs, k2c.h) * (1.0 - in1) * r2;
      let cv = max(in1, in2);
      let cn = normalize(mix(mix(N, k2c.n, in2), k1c.n, in1 * r1));
      let tp = saturate(select(k2c.h, k1c.h, in1 > 0.5) * 2.6);
      let l1 = saturate(dot(cn, lt) * 0.6 + 0.45); let l0c = saturate(dot(N, lt) * 0.6 + 0.45);
      let shd = max(k1c.sh * r1, k2c.sh * r2 * 0.8) * (1.0 - in1);
      let id0 = select(k2c.id, k1c.id, in1 > 0.5);
      let idv = fract(id0 * 3.31);
      let sh1 = mix(0.58 - 0.18 * shd, clamp((0.35 + 1.7 * l1 * l1) / (0.55 + 0.9 * l0c * l0c), 0.45, 1.7) * (0.72 + 0.6 * tp) * (0.82 + 0.36 * idv), cv);
      fsh = mix(1.0, mix(0.95, sh1, r1), fk1);
      //
      let pc = mix(monHue(fam.x, fam.y) * 0.15 * mix(1.0, fam.z, 0.6), monPal(id0), step(0.8, idv));
      a = mix(a, pc, cv * fk1 * r1 * 0.85);
      cvF = cv * fk1;
      monC = mix(monC, 1.0, 0.6 * cvF);
      Gm = Gm * (1.0 - 0.5 * cvF) - (cn - N * dot(cn, N)) * 0.4 * fk1;
    }
    Gm -= N * dot(Gm, N);
    Gm *= 1.0 / (1.0 + 0.4 * length(Gm));
    //
    let gal = along * dot(Gm, along);
    Gm = Gm - gal * (0.6 * obl);
    gt = gt * mix(1.0, 0.5, max(bare * 0.5, far2)) + Gm * (1.0 - 0.6 * sd);
    selfS = max(selfS, shd0 * ${f(K.shadow)});
    alb = max(a * ${f(K.alb)}, vec3f(0.01));
    occ = clamp(mix(occ, 0.6 + 0.4 * occ, bare) * mix(1.0, rO, mix(0.6, 0.95, bare)), 0.25, 1.2);
    wrap = mix(wrap, 0.0, bare);
    fuzzA *= 1.0 - bare;
    calm *= 0.5;
    let bite = mix(${f(K.bite)}, ${f(K.farBite)}, 0.4) * mix(0.75, 1.25, broken) * mix(0.8, 1.1, bare) * (1.0 - 0.6 * sd);
    let tone = exp2(clamp((lift * 0.6 - pit * 0.7 + (A.x - 0.5) * 1.5 + 0.12) * bite, -1.8, 1.0)) * (1.0 - 0.3 * ${f(K.shadow)} * shd0);
    monS = vec4f(tone * fsh * mix(1.0, ${f(K.farGain)}, farC), openK, canK, form);
  }
`;

export const MON_LIGHT = `
  {
    let bay = mix(${f(K.bay)}, 1.0, smoothstep(0.25, 0.9, monS.y));
    let ind = alb * (amb + fill) * relief * (1.0 + fuzz);
    var D = max(col - ind, vec3f(0.0));
    let dl = luminance(D) / max(luminance(sun), 1e-4);
    D = D * ${f(K.sunK)} / (1.0 + ${f(K.roll)} * max(dl - 0.03, 0.0) * 15.0);
    //
    //
    let mid = 0.6;
    let key = normalize(vec3f(L.x * 1.8, L.y, L.z * 1.8));
    let turn = clamp(dot(Ns, key) * 1.3 - 0.1, -1.0, 1.0);
    let fm = clamp(1.0 + ${f(K.form)} * monS.w, 0.5, 1.4) * monC * exp2(mid * (${f(K.farForm)} * monS.w + ${f(K.farTurn)} * turn));
    let cs = monS.z * ${f(K.canopy)};
    let sk = monSky(Ns, Nb, L, ${f(K.skyK)} * 0.9);
    col = (D * (1.0 - 0.85 * cs) + (ind - alb * fill * relief * (1.0 + fuzz) * ${f(1 - K.fillK)}) * bay * sk * (1.0 - cs)) * fm * monS.x * ${f(K.gain)};
  }
`;
