//
//
//
//
//

export const VAP = {
  vK: 1.0, //
  //
  vA0: 0.8,
  vA1: 2.3,
  vM0: 1.8,
  vM1: 4.4,
  vF0: 2.6,
  vF1: 8.0,
  vThin: 2.0, //
  vGap: 0.3, //
  vRim: 1.3, //
  vAir: 0.0, //
  vFringe: 1.3, //
  vReach: 0.5, //
  vScale: 1.0, //
  vStr: 1.35, //
  vCurl: 0.5, //
  vShade: 0.35, //
  vFill: 2.0, //
  vMidK: 0.75, //
  vFarK: 0.5, //
  vFarFr: 1.0,
  vMidFr: 0.6,
  vGlow: 1.15, //
  //
  vHold: 0.7, //
  vJoin: 1.0,
  vJoin0: 17.5,
  vJoin1: 20.0, //
  vRoot: 0.15, //
  vLink: 0.3, //
  vEven: 0.6, //
  vEdge: 1.1, //
  vBreak: 0.35, //
  vLow: 0.0, //
  vMidThin: 0.65, //
  vCore: 0.9, //
  vLong: 0.35, //
};

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

const SLOTS = [
  'on',
  'a0',
  'a1',
  'thin',
  'gap',
  'rim',
  'air',
  'fringe',
  'reach',
  'tile',
  'str',
  'curl',
  'shade',
  'fill',
  'glow',
  'px',
  'py',
  'pz',
  'nx',
  'ny',
  'nz',
  'h0',
  'hn',
  'far',
  'edge',
  'brk',
  'low',
  'mid',
  'core',
];
const S0 = 10;
const V = Object.fromEntries(SLOTS.map((k, i) => [k, `pu.dsp[${S0 + i}].z`]));

//
export const joinAt = (P, V_, te) => clamp(P.vK) * P.vJoin * (1 - V_.mid) * (1 - V_.k) * smooth(P.vJoin0, P.vJoin1, te);

export function setVapor(U, O, P, F, G) {
  const by = (n, m, f) => mix(mix(n, m, F.mid), f, F.k);
  const on = clamp(P.vK) * (1 - F.tight) * by(1, P.vMidK, P.vFarK);
  const v = {
    on,
    a0: by(P.vA0, P.vM0, P.vF0),
    a1: by(P.vA1, P.vM1, P.vF1),
    thin: P.vThin * by(1, P.vMidThin, 0.8),
    gap: P.vGap,
    rim: P.vRim,
    air: P.vAir,
    fringe: P.vFringe * by(1, P.vMidFr, P.vFarFr),
    reach: P.vReach,
    tile: P.vScale,
    far: F.k,
    str: P.vStr,
    curl: P.vCurl,
    shade: P.vShade,
    fill: P.vFill,
    glow: P.vGlow,
    mid: F.mid,
    core: P.vCore,
    edge: P.vEdge,
    brk: P.vBreak,
    low: P.vLow,
    px: 0,
    py: 0,
    pz: 0,
    nx: 0,
    ny: 0,
    nz: 1,
    h0: 0,
    hn: 0,
  };
  //
  const { cam, spine, heads } = G;
  const c = spine(v.a1 * 0.8),
    e = spine(v.a1 * 1.3),
    b = spine(v.a0 * 0.6);
  let ax = [e[0] - b[0], e[1] - b[1], e[2] - b[2]];
  const al = Math.hypot(...ax) || 1;
  ax = ax.map((x) => x / al);
  let d = [c[0] - cam[0], c[1] - cam[1], c[2] - cam[2]];
  const dl = Math.hypot(...d) || 1;
  d = d.map((x) => x / dl);
  const k = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2];
  //
  let n = d.map((x, i) => x - ax[i] * k * 0.45);
  const nl = Math.hypot(...n) || 1;
  n = n.map((x) => x / nl);
  [v.px, v.py, v.pz] = c;
  [v.nx, v.ny, v.nz] = n;
  let h0 = -1,
    h1 = -1;
  heads.forEach((h, i) => {
    if (h[0] > b[0] - 3 && h[0] < G.xEnd) {
      if (h0 < 0) h0 = i;
      h1 = i;
    }
  });
  if (h0 >= 0) {
    v.h0 = h0;
    v.hn = Math.min(28, h1 - h0 + 1);
  }
  SLOTS.forEach((k, i) => {
    U[O + (S0 + i) * 4 + 2] = v[k];
  });
}

export const vaporWGSL = () => /*wgsl*/ `
fn vwTap(q: vec3f, tile: f32, px: f32, seed: f32, soft: f32) -> vec4f {
  return (textureSampleLevel(fineT, sRep, q / tile + fract(seed * vec3f(0.371, 0.613, 0.137)), clamp(log2(px / tile * 128.0) + soft, soft, 6.0)) - 0.5) * 3.46;
}
// Distance along the ray to the sheet through the trail that faces the viewer.
fn vwRef(lo: vec3f, ld: vec3f) -> f32 {
  let n = vec3f(${V.nx}, ${V.ny}, ${V.nz}); let c = vec3f(${V.px}, ${V.py}, ${V.pz});
  return max(dot(c - lo, n) / max(dot(ld, n), 0.15), 0.5);
}
// Soft union of the heads seen along the ray: about 1 inside a head, falling off outside.
fn vwHeads(lo: vec3f, ld: vec3f, grow: f32) -> vec2f {
  let i0 = u32(${V.h0}); let cnt = min(u32(${V.hn}), 28u);
  var a = 0.0; var b = 0.0; let ig = 1.0 / (grow * grow);
  for (var i = 0u; i < 28u; i++) {
    if (i >= cnt) { break; }
    let c = pu.heads[(i0 + i) * 2u]; let h = pu.heads[(i0 + i) * 2u + 1u];
    let sc = vec3f(1.0 / (c.w * max(h.w, 1.0)), 1.0 / c.w, 1.0 / c.w);
    let oc = (c.xyz - lo) * sc; let dn = normalize(ld * sc);
    let d = oc - dn * dot(oc, dn); let dd = dot(d, d);
    if (dd * ig > 4.0) { continue; }
    let w = saturate(h.x * 1.5);
    let ea = w * exp(-1.3 * dd); let eb = w * exp(-1.3 * dd * ig);
    a = a + ea - a * ea; b = b + eb - b * eb;
  }
  return vec2f(a, b);
}
struct VW { keep: f32, fr: f32, tr: f32, shade: f32, col: vec3f, on: f32, add: f32 };

// x: broad soft masses, y: smaller billows, z: fine soft curls, w: slow variation. About unit deviation.
fn vwField(c: vec3f, tile: f32, px: f32) -> vec4f {
  let st = 1.0 / ${V.str};
  let q0 = vec3f(c.x * st, c.y, c.z);
  let A = vwTap(q0, tile * 1.5, px, 3.0, 2.0);
  // a slow curl bends the finer scales, each its own way
  let cu = ${V.curl} * tile * 0.1;
  let q1 = q0 + cu * vec3f(A.w, A.x, 0.5 * A.w);
  let B = vwTap(vec3f(q1.x * 0.94 + 0.34 * q1.y, q1.y * 0.94 - 0.34 * q1.x, q1.z), tile * 0.8, px, 7.0, 2.0);
  let q2 = q1 + 0.6 * cu * vec3f(B.w, B.x, 0.0);
  let C = vwTap(vec3f(q2.x * 0.9 - 0.43 * q2.y, q2.y * 0.9 + 0.43 * q2.x, q2.z), tile * 0.42, px, 11.0, 1.5);
  return vec4f((0.3 * A.w + 0.95 * A.x) / 1.0, (0.5 * B.w + 0.85 * B.x + 0.25 * B.y) / 1.0, (0.7 * C.w + 0.6 * C.x + 0.35 * C.y) / 0.98, A.w);
}

fn vwAt(ro: vec3f, rd: vec3f, lo: vec3f, ld: vec3f, zs: f32, pa: f32, al: f32) -> VW {
  var o: VW; o.keep = 1.0; o.fr = 0.0; o.tr = 0.0; o.shade = 0.0; o.col = vec3f(0.0); o.on = 0.0; o.add = 0.0;
  if (${V.on} <= 0.001) { return o; }
  let side = 1.0 - smoothstep(0.85, 0.97, abs(ld.x));
  if (side <= 0.0) { return o; }
  let tr = vwRef(lo, ld);
  o.tr = tr;
  let l = lo + ld * tr; let u = toU(l.x);
  let fc = flowAt(u); let sp = spineAt(u); let bd = bodyAt(u);
  let R = max(bd.x, 0.5);
  let gate = saturate(2.0 * fc.x) * side;
  let span = ${V.a1} - ${V.a0};
  if (fc.w < ${V.a0} * 0.85 - 0.32 * span || gate <= 0.0) { return o; }
  let off = l.yz - sp.xy;
  let rr = length(off) / R;
  if (rr > 3.5 && al < 0.01) { return o; }
  o.on = ${V.on};
  let px = tr * pa;
  let w = ro + rd * tr;
  let rise = 5.0 * (1.0 - exp(-max(fc.w - 0.3, 0.0) / 2.0)) + 3.0 * (1.0 - exp(-max(fc.w - 1.5, 0.0) / 8.0));
  let c = along(w - windV() * pu.o.w - vec3f(0.0, rise, 0.0));
  // fixed scales, blended only between middle and distant views
  let fz = ${V.far}; var F = vec4f(0.0);
  let mz = ${V.mid};
  let w0 = (1.0 - mz) * (1.0 - fz); let w1 = mz * (1.0 - fz);
  if (w0 > 0.0) { F += w0 * vwField(c, 7.0 * ${V.tile}, px); }
  if (w1 > 0.0) { F += w1 * vwField(c, 13.0 * ${V.tile}, px); }
  if (fz > 0.0) { F += fz * vwField(c, 26.0 * ${V.tile}, px); }
  F *= inverseSqrt(w0 * w0 + w1 * w1 + fz * fz);
  let n = (0.75 * F.x + 0.6 * F.y + mix(0.3, 0.15, mz) * F.z) / 1.0;
  // the onset wanders with the pattern, so it never stands as a straight border
  let age = fc.w - 0.15 * span * clamp(F.x, -1.5, 1.5) + 0.08 * span * clamp(off.x / R, -1.0, 1.0);
  let pr = smoothstep(${V.a0}, ${V.a1}, age) * gate;
  let prE = smoothstep(${V.a0} * 0.85, mix(${V.a0}, ${V.a1}, 0.6), age) * gate;
  if (prE <= 0.001) { return o; }

  // how deep inside the body this ray passes, and a wider envelope for the fringe
  let grow = 1.0 + ${V.reach} * (0.5 + 0.7 * pr);
  let H = vwHeads(lo, ld, grow);
  // further off, the connecting body along the spine carries the envelope too
  let dA = dAll();
  let geo = exp(-1.0 * rr * rr) * bd.w;
  let geo2 = exp(-1.0 * rr * rr / (grow * grow)) * bd.w;
  let inner = max(H.x, geo * mix(0.55, 0.9, dA));
  let outer = max(H.y, geo2 * mix(0.5, 0.85, dA));
  let rim = 1.0 - smoothstep(0.12, 0.6, inner);

  // see-through patches and a ragged rim
  let open_ = smoothstep(0.2 - ${V.edge}, 0.2 + ${V.edge}, -n + ${V.gap} + ${V.rim} * rim - ${V.core} * smoothstep(0.45, 0.95, inner) * (1.0 - 0.4 * pr * pr) + 0.6 * (pr - 0.5));
  let amt = max(pr, rim * prE);
  let fall = ${V.on} * (${V.thin} * amt * open_ + ${V.air} * pr * pr);
  o.keep = max(exp(-fall), 0.22);
  o.add = ${V.on} * ${V.fill} * pr * (1.0 - open_);
  o.shade = ${V.on} * ${V.shade} * amt * clamp(0.6 * F.y + 0.5 * F.x + 0.4 * F.z - 0.35 + 0.5 * clamp(off.x / R, -1.2, 1.0), -1.8, 1.0);

  // soft, uneven fringe that stays attached to the body
  let up_ = mix(${V.low}, 1.1, smoothstep(-0.6, 0.7, off.x / R));
  let wis = smoothstep(-1.2, 1.2, 0.9 * n + 0.3 * F.z);
  let env = smoothstep(0.12, 0.75, outer + 0.15 * n * smoothstep(0.05, 0.3, outer)) * smoothstep(3.2, 2.0, rr);
  let vis = smoothstep(tr - 1.2 * R, tr - 0.2 * R, zs);
  let life = 1.0 - smoothstep(0.45, 0.9, mixAt(u).x);
  o.fr = ${V.on} * ${V.fringe} * prE * env * mix(0.4 + 0.95 * wis, 0.08 + 1.5 * wis * wis, ${V.brk}) * mix(0.6, 1.0, rim) * up_ * vis * bd.w * life;
  if (o.fr > 0.002) {
    let lo2 = off * min(1.0, 0.8 * R / max(length(off), 1e-3));
    var lc = textureSampleLevel(lit, sLin, clamp(toG(vec3f(l.x, sp.xy + lo2)), vec3f(0.01), vec3f(0.99)), 0.0);
    lc += 0.5 * textureSampleLevel(lit, sLin, clamp(toG(vec3f(l.x, sp.x + 0.2 * R, sp.y)), vec3f(0.01), vec3f(0.99)), 0.0);
    if (lc.a < 0.02) { o.fr = 0.0; } else { o.col = lc.rgb / lc.a * ${V.glow} * exp(0.35 * clamp(off.x / R - 0.3, -1.2, 1.0)); o.fr *= smoothstep(0.02, 0.3, lc.a); }
  }
  return o;
}
`;
