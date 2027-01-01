const f = (x) => {
  const s = (+x).toFixed(5);
  return s;
};
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const v2 = (a) => `vec2f(${a.map(f).join(', ')})`;
const nrm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const az = (d, r, y) => [r * Math.sin((d * Math.PI) / 180), y, r * Math.cos((d * Math.PI) / 180)];
/*                                                                                    */
export function complete(L0, fx = {}) {
  const L = { ...L0 };
  for (const k of ['rail', 'pad', 'hold', 'feet', 'umbilical']) if (fx?.[k]) L[k] = { ...L[k], ...fx[k] };
  if (fx?.berth) L.berth = { ...L.berth, ...fx.berth };
  const bay = { r: 4.3, y0: 0, y1: 9, ...(L.bay || {}) };
  bay.stowage ??= bay.r - 0.9;
  const door = { az: 0, half: 30, y0: 0.6, y1: 5.2, ...(L.door || {}) };
  const ship = { r: bay.r + 0.2, base: -31, tip: 21, ring: 1.83, ...(L.ship || {}) };
  const dp =
    L.deployer ||
    (L.lift
      ? {
          seat: L.lift.cradle,
          rails: {
            x: [L.lift.at[0] - 0.7, L.lift.at[0] + 0.7],
            y: L.lift.size[1],
            z0: L.lift.at[2] - 0.75,
            z1: L.lift.at[2] + 0.75,
          },
        }
      : { seat: [-0.5, 2, 2], rails: { x: [-1.2, 0.2], y: 1.3, z0: 0.6, z1: 4.3 } });
  return {
    ...L,
    bay,
    door,
    ship,
    sun: L.sun || [-0.45, -0.35, 0.82],
    deployer: {
      axis: [0, 1, 0],
      ...dp,
      rails: {
        x: [dp.seat[0] - 0.7, dp.seat[0] + 0.7],
        y: Math.max(0.3, dp.seat[1] - 0.7),
        z0: dp.seat[2] - 1.4,
        z1: dp.seat[2] + 2,
        ...(dp.rails || {}),
      },
    },
    hatch: { at: [1.9, bay.y1, -1.2], r: 0.6, ...(L.hatch || {}) },
    berth: { at: az(85, 3.6, bay.y1 * 0.6), cavity: [0.55, 0.58, 0.5], ...(L.berth || {}) },
    rail: L.rail?.a ? L.rail : { a: [0, -50, 0], b: [0, -49, 0], r: 0.018 },
    hold: L.hold?.at ? L.hold : { at: [0, -50, 0], dir: [0, 1, 0], len: 1 },
    sat: { size: [0.6, 0.7, 0.6], ...(L.sat || {}) },
  };
}
export const TABLE_MARK = ['//GEAR_TABLE_BEGIN', '//GEAR_TABLE_END'];
const TRACK = 21,
  NJ = 8,
  ROW = 5 + 2 * NJ,
  AR = 4,
  AC = 12;

const REST = (H) =>
  [
    [0.2, -0.25, -0.03],
    [-0.2, -0.25, -0.03],
    [0.3, -0.48, 0.12],
    [-0.3, -0.48, 0.12],
    [0.2, -0.5, 0.38],
    [-0.2, -0.5, 0.38],
    [0, -0.36, -0.03],
    [0, -0.7, -0.01],
  ].map((v) => v.map((x, i) => x + H[i]));
export const JOINT_ROWS = NJ;
/*                                                                                                                   */
export function shotTable(shots, H = [0, 1.705, 0.012]) {
  const one = (s) =>
    `gr_Shot(mat3x3f(${v3(s.toLocal[0])}, ${v3(s.toLocal[1])}, ${v3(s.toLocal[2])}), ${v3(s.origin)}, ${v3(s.sun)}, ${v3(s.earth)}, ${f(s.earthR)}, ${v3(s.light)}, ${f(s.t0)}, ${f(Math.max(0.01, s.t1 - s.t0))}, ${s.k})`;
  const rows = [],
    rest = REST(H),
    v4 = (p, w = 1) => `vec4f(${p.map((v) => (+v).toFixed(3)).join(',')},${w}.0)`;
  shots.forEach((s, k) => {
    s.k = k;
    for (let i = 0; i < TRACK; i++) {
      const R = s.track?.[i];
      for (let j = 0; j < 5; j++) rows.push(R?.[j] ? v4(R[j]) : 'vec4f(0.0,-100.0,0.0,0.0)');
      for (let w = 0; w < 2; w++) for (let j = 0; j < NJ; j++) rows.push(v4(R?.[5 + w * NJ + j] || rest[j]));
    }
  });
  const aim = [],
    g4 = (a) => `vec4f(${a.map((v) => (+v || 0).toFixed(4)).join(',')})`,
    z4 = 'vec4f(0.0)';
  for (const s of shots) {
    const A = [s.aim?.[0], s.aim?.[1]];
    for (const m of A)
      aim.push(
        ...(m
          ? [
              g4([...m.eye, 1]),
              g4([...m.F, m.scale]),
              g4([...m.U, m.side]),
              g4([...m.earth, 0]),
              g4([...m.light, 0]),
              g4([m.small, 0, 0, 0]),
            ]
          : [z4, z4, z4, z4, z4, z4]),
      );
    for (let i = 0; i < TRACK; i++)
      for (const m of A) {
        const r = m?.track[i];
        if (r) aim.push(g4([...r.d, 0]), g4([...r.up, 0]));
        else aim.push(z4, z4);
      }
  }
  return `${TABLE_MARK[0]}
fn gr_shot(t: f32) -> gr_Shot {
  ${shots.map((s) => `if (t >= ${f(s.t0 - 0.001)} && t < ${f(s.t1)}) { return ${one(s)}; }`).join('\n  ')}
  return ${one(shots[0])};
}
const gr_trk = array<vec4f, ${rows.length}>(${rows.join(',')});
const gr_aim = array<vec4f, ${aim.length}>(${aim.join(',')});
${TABLE_MARK[1]}`;
}
export const TRACKS = TRACK;
export const prefix = (s) => s.replace(/\bgr_/g, 'gearVisor_');
export function visorWgsl(L0, shots, H, T = {}) {
  const L = complete(L0);
  const D = Math.PI / 180;
  const bay = L.bay,
    door = L.door,
    ship = L.ship,
    dp = L.deployer,
    rl = dp.rails;
  const doorC = az(door.az, bay.r, (door.y0 + door.y1) / 2);
  const tune = {
    amb: 0.045,
    bounce: 0.5,
    earth: 1.1,
    lamps: 0.8,
    gain: 0.85,
    curve: 1.0,
    soft: 1.0,
    grad: 1.0,
    body: 1.0,
    frame: 1.0,
    skyTint: 0.7,
    ...T,
  };
  const SR = Math.min(bay.r - 0.3, bay.stowage + 0.3),
    ring = ship.ring || 1.83;
  const fx0 = Math.min(...rl.x) - 0.08,
    fx1 = Math.max(...rl.x) + 0.08;
  const frameC = [(fx0 + fx1) / 2, rl.y - 0.1, (rl.z0 + rl.z1) / 2],
    frameH = [(fx1 - fx0) / 2, 0.1, (rl.z1 - rl.z0) / 2];
  const lowC = [(fx0 + fx1) / 2, (bay.y0 + rl.y) / 2 - 0.1, (rl.z0 + rl.z1) / 2 - 0.3],
    lowH = [
      (fx1 - fx0) / 2 - 0.05,
      Math.max(0.05, (rl.y - bay.y0) / 2 - 0.1),
      Math.max(0.1, (rl.z1 - rl.z0) / 2 - 0.4),
    ];
  const ax = nrm(dp.axis),
    sx = [1, 0, 0],
    sz = nrm([0, -ax[2], ax[1]]);
  const carC = dp.seat.map((v, i) => v - ax[i] * 0.12),
    carH = [0.3, 0.06, 0.3];
  const pedTop = Math.max(rl.y + 0.1, carC[1]),
    pedC = [carC[0], (rl.y + pedTop) / 2, carC[2]],
    pedH = [0.14, Math.max(0.05, (pedTop - rl.y) / 2), 0.14];
  const bar = (h, d = 0.8) => {
    const hd = nrm(h.dir || [0, 1, 0]),
      hl = (h.len || d) / 2;
    return [h.at.map((v, i) => v - hd[i] * hl), h.at.map((v, i) => v + hd[i] * hl)];
  };
  const bars = [[L.rail.a, L.rail.b], bar(L.hold)];
  if (L.berth.hold?.at) bars.push(bar(L.berth.hold, 0.4));
  const berthA = Math.atan2(L.berth.at[0], L.berth.at[2]);
  const cav = L.berth.cavity || [0.55, 0.58, 0.5];
  return /* wgsl */ `
struct gr_Shot { w2l: mat3x3f, org: vec3f, sun: vec3f, earth: vec3f, er: f32, light: vec3f, t0: f32, dur: f32, k: i32 }
${shotTable(shots, H)}
const gr_R = ${f(bay.r)};
const gr_Y0 = ${f(bay.y0)};
const gr_Y1 = ${f(bay.y1)};
const gr_DA = ${f(door.az * D)};
const gr_DH = ${f(door.half * D)};
const gr_D0 = ${f(door.y0)};
const gr_D1 = ${f(door.y1)};
const gr_DC = ${v3(doorC)};
const gr_HR = ${f(ship.r)};
const gr_SR = ${f(SR)};
const gr_RING = ${f(ring)};
const gr_FC = ${v3(frameC)};
const gr_FH = ${v3(frameH)};
const gr_LC = ${v3(lowC)};
const gr_LH = ${v3(lowH)};
const gr_CC = ${v3(carC)};
const gr_CH = ${v3(carH)};
const gr_CM = mat3x3f(${v3([sx[0], ax[0], sz[0]])}, ${v3([sx[1], ax[1], sz[1]])}, ${v3([sx[2], ax[2], sz[2]])});
const gr_PC = ${v3(pedC)};
const gr_PH = ${v3(pedH)};
const gr_HATCH = ${v3(L.hatch.at)};
const gr_BERTH = ${v2([berthA, L.berth.at[1]])};
const gr_bars = array<vec3f, ${bars.length * 2}>(${bars.flat().map(v3).join(', ')});
var<private> gr_light: vec3f;
var<private> gr_dyn: array<vec4f, 5>;
var<private> gr_J: array<vec3f, 8>;

var<private> gr_sun: vec3f;
var<private> gr_earth: vec3f;
var<private> gr_er: f32;
var<private> gr_patch: vec3f;

fn gr_h(p: vec2f) -> f32 { var q = fract(vec3f(p.x, p.y, p.x) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn gr_h3(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn gr_n2(p: vec2f) -> f32 { let i = floor(p); let u = fract(p); let w = u * u * (3.0 - 2.0 * u);
  return mix(mix(gr_h(i), gr_h(i + vec2f(1, 0)), w.x), mix(gr_h(i + vec2f(0, 1)), gr_h(i + vec2f(1, 1)), w.x), w.y); }
fn gr_n3(p: vec3f) -> f32 { let i = floor(p); let u = fract(p); let w = u * u * (3.0 - 2.0 * u);
  let a = mix(mix(gr_h3(i), gr_h3(i + vec3f(1, 0, 0)), w.x), mix(gr_h3(i + vec3f(0, 1, 0)), gr_h3(i + vec3f(1, 1, 0)), w.x), w.y);
  let b = mix(mix(gr_h3(i + vec3f(0, 0, 1)), gr_h3(i + vec3f(1, 0, 1)), w.x), mix(gr_h3(i + vec3f(0, 1, 1)), gr_h3(i + vec3f(1, 1, 1)), w.x), w.y);
  return mix(a, b, w.z); }
fn gr_fbm(p: vec3f) -> f32 { var s = 0.0; var a = 0.5; var q = p; for (var k = 0; k < 4; k++) { s += a * gr_n3(q); q = q * 2.03 + vec3f(1.7, 9.2, 3.1); a *= 0.5; } return s / 0.9375; }
//                                   
fn gr_ln(x: f32, w: f32, aa: f32) -> f32 { let e = max(aa, 1e-4); let ww = max(w, e * 0.5); return (1.0 - smoothstep(ww - e * 0.5, ww + e * 0.5, abs(x))) * (w / ww); }
//                                                     
fn gr_st(x: f32, d: f32, fw: f32) -> f32 { let q = fract(x); let e = clamp(fw, 0.02, 0.5); let v = smoothstep(0.0, e, q) * (1.0 - smoothstep(d, d + e, q)); return mix(v, d, smoothstep(0.25, 0.8, fw)); }
fn gr_rep(x: f32, p: f32) -> f32 { return (fract(x / p + 0.5) - 0.5) * p; }

//                     
fn gr_fbm2(p: vec2f, oct: i32) -> f32 { var s = 0.0; var a = 0.5; var q = p; var n = 0.0;
  for (var k = 0; k < 6; k++) { if (k >= oct) { break; } s += a * gr_n2(q); n += a; q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + vec2f(3.1, 1.7); a *= 0.5; }
  return s / n + 0.0; }
fn gr_sky(d: vec3f, aa: f32) -> vec3f {
  let c = dot(d, gr_earth);
  let sr = sin(gr_er);
  let limb = acos(clamp(c, -1.0, 1.0)) - gr_er;
  if (limb > 0.08) { return vec3f(0.0); }
  let side = normalize(d - gr_earth * c + vec3f(1e-5));
  let day = smoothstep(-0.25, 0.3, dot(side, gr_light));
  var col = (vec3f(0.10, 0.30, 1.0) * exp(-max(limb, 0.0) / 0.012) * 0.9 + vec3f(0.55, 0.75, 1.0) * exp(-max(limb, 0.0) / 0.003) * 0.9) * day;
  if (limb < aa) {
    let t = c - sqrt(max(c * c - (1.0 - sr * sr), 0.0));
    let n = normalize(d * t - gr_earth);
    let e1 = normalize(cross(gr_earth, vec3f(0.31, 0.12, 0.94))); let e2 = cross(gr_earth, e1);
    let g = vec2f(dot(n, e1), dot(n, e2)) * 6371.0; //   
    let mu = saturate(dot(n, -d));
    let fp = aa * t * 6371.0 / max(mu, 0.08); //             
    let oct = i32(clamp(log2(900.0 / max(fp, 1.0)), 2.0, 5.0));
    let q = g / 1400.0 + vec2f(4.3, 1.9);
    let w = vec2f(gr_fbm2(q * 1.3, 3), gr_fbm2(q * 1.3 + vec2f(7.7, 2.1), 3)) - vec2f(0.5);
    let lnd = gr_fbm2(q * 0.8 + w * 0.8 + vec2f(11.0, 5.0), min(oct, 5));
    let land = smoothstep(0.565, 0.575, lnd);
    let cq = (q + w * 0.9) * vec2f(2.2, 3.4);
    let cl = gr_fbm2(cq, oct);
    let puff = gr_n2(g / 22.0) * saturate(1.5 - fp / 14.0) + 0.5 * (1.0 - saturate(1.5 - fp / 14.0));
    let cloud = smoothstep(0.52, 0.70, cl + (puff - 0.5) * 0.16);
    let soil = mix(vec3f(0.07, 0.085, 0.045), vec3f(0.30, 0.23, 0.15), smoothstep(0.4, 0.65, w.x + 0.5 + (lnd - 0.57) * 3.0));
    let sea = mix(vec3f(0.006, 0.04, 0.16), vec3f(0.015, 0.12, 0.22), exp(min(lnd - 0.565, 0.0) / 0.01) * 0.7);
    let m0 = dot(n, gr_light); let m = saturate(m0);
    let lit = (m * 0.85 + 0.15 * sqrt(m)) * 1.25;
    var e = mix(sea, soil, land) * lit;
    let hv = normalize(gr_light - d);
    e += vec3f(1.0, 0.95, 0.85) * pow(saturate(dot(n, hv)), 120.0) * 1.5 * (1.0 - land);
    e = mix(e, vec3f(0.92, 0.93, 0.95) * lit * (0.8 + 0.3 * puff), cloud);
    let am = 1.0 / (mu + 0.06);
    let tau = vec3f(0.046, 0.108, 0.265) * mix(1.0, 0.65, cloud) * am;
    let Tr = exp(-tau);
    e = e * Tr + (vec3f(1.0) - Tr) * vec3f(0.55, 0.8, 1.25) * 0.6 * smoothstep(-0.12, 0.3, m0);
    col = mix(e, col, smoothstep(-aa, aa, limb));
  }
  return col * ${f(tune.earth)};
}
fn gr_sunDisk(d: vec3f, aa: f32) -> vec3f {
  let c = dot(d, gr_sun); if (c < 0.8) { return vec3f(0.0); }
  let a = acos(min(c, 1.0));
  let r = max(0.007, aa * 0.6);
  let core = (1.0 - smoothstep(r * 0.4, r * 1.5, a)) * 40.0 * clamp(0.02 / r, 0.35, 1.0);
  let halo = exp(-a / 0.03) * 1.5 + exp(-a / 0.12) * 0.08;
  return vec3f(1.0, 0.96, 0.9) * (core + halo);
}

//                   
fn gr_cylOut(o: vec2f, d: vec2f, r: f32) -> f32 { let a = max(dot(d, d), 1e-8); let b = dot(o, d); let c = dot(o, o) - r * r; return (-b + sqrt(max(b * b - a * c, 0.0))) / a; }
fn gr_cylIn(o: vec2f, d: vec2f, r: f32) -> f32 { let a = max(dot(d, d), 1e-8); let b = dot(o, d); let c = dot(o, o) - r * r; let h = b * b - a * c; if (h < 0.0) { return -1.0; } return (-b - sqrt(h)) / a; }
fn gr_box(o: vec3f, d: vec3f, h: vec3f) -> vec4f {
  let inv = 1.0 / select(d, vec3f(1e-6), abs(d) < vec3f(1e-6));
  let t1 = (-h - o) * inv; let t2 = (h - o) * inv; let tn = min(t1, t2); let tf = max(t1, t2);
  let a = max(max(tn.x, tn.y), tn.z); let b = min(min(tf.x, tf.y), tf.z);
  if (a > b || b < 0.0) { return vec4f(0, 0, 0, -1); }
  var n = vec3f(0.0);
  if (a == tn.x) { n.x = -sign(d.x); } else if (a == tn.y) { n.y = -sign(d.y); } else { n.z = -sign(d.z); }
  return vec4f(n, a);
}
//                                               
fn gr_limb(o: vec3f, d: vec3f, a: vec3f, b: vec3f, r: f32, soft: f32) -> vec2f {
  let ba = b - a; let oa = o - a; let bb = max(dot(ba, ba), 1e-6); let bd = dot(ba, d); let den = max(bb - bd * bd, 1e-6);
  let s = saturate((dot(ba, oa) - bd * dot(d, oa)) / den);
  let c = a + ba * s; let t = dot(c - o, d);
  if (t < 0.0) { return vec2f(1e9, 0.0); }
  let m = length(o + d * t - c); let e = soft * t + 0.004;
  return vec2f(t - sqrt(max(r * r - m * m, 0.0)), 1.0 - smoothstep(r - e, r + e, m));
}
fn gr_cap(o: vec3f, d: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 {
  let ba = b - a; let oa = o - a; let baba = dot(ba, ba); let bard = dot(ba, d); let baoa = dot(ba, oa); let rdoa = dot(d, oa); let oaoa = dot(oa, oa);
  let A = baba - bard * bard; let B = baba * rdoa - baoa * bard; let C = baba * oaoa - baoa * baoa - r * r * baba;
  let h = B * B - A * C; if (h < 0.0 || A < 1e-8) { return -1.0; }
  let t = (-B - sqrt(h)) / A; let y = baoa + t * bard;
  if (y > 0.0 && y < baba) { return t; } return -1.0;
}
fn gr_ell(o: vec3f, d: vec3f, c: vec3f, r: vec3f) -> f32 {
  let oo = (o - c) / r; let dd = d / r; let a = dot(dd, dd); let b = dot(oo, dd); let h = b * b - a * (dot(oo, oo) - 1.0);
  if (h < 0.0) { return -1.0; } return (-b - sqrt(h)) / a;
}

//                                                                        
fn gr_door(p: vec3f) -> f32 {
  var a = atan2(p.x, p.z) - gr_DA; a = a - 6.2831853 * round(a / 6.2831853);
  let q = vec2f(abs(a) * gr_R - gr_DH * gr_R, abs(p.y - (gr_D0 + gr_D1) * 0.5) - (gr_D1 - gr_D0) * 0.5) + vec2f(0.06);
  return -(length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - 0.06);
}
fn gr_relaz(p: vec3f) -> f32 { let a = atan2(p.x, p.z) - gr_DA; return a - 6.2831853 * round(a / 6.2831853); }
//                                                                                 
fn gr_stow(p: vec3f) -> f32 {
  let side = (abs(gr_relaz(p)) - gr_DH - 0.16) * gr_SR;
  let above = p.y - (gr_D1 + 0.6);
  return min(max(side, above), min(p.y - gr_Y0 - 0.2, gr_Y1 - 0.15 - p.y));
}
fn gr_props(o: vec3f, d: vec3f) -> f32 {
  var t = 1e9;
  let l = gr_box(o - gr_FC, d, gr_FH); if (l.w > 0.0) { t = min(t, l.w); }
  let c = gr_box(gr_CM * (o - gr_CC), gr_CM * d, gr_CH); if (c.w > 0.0) { t = min(t, c.w); }
  return t;
}
//                                           
fn gr_lit(p: vec3f, soft: f32) -> f32 {
  let t = gr_cylOut(p.xz, gr_sun.xz, gr_R);
  let q = p + gr_sun * t;
  let s = smoothstep(-soft, soft, gr_door(q));
  if (s <= 0.0) { return 0.0; }
  if (gr_props(p + gr_sun * 0.02, gr_sun) < t) { return 0.0; }
  return s;
}
//                                                                                 
fn gr_fill(p: vec3f, n: vec3f) -> vec3f {
  let tp = gr_patch - p; let dp = dot(tp, tp);
  let b = saturate(dot(n, tp / sqrt(dp + 1e-4)) * 0.7 + 0.3) * ${f(tune.bounce)} / (1.0 + dp * 0.12);
  let td = gr_DC - p; let dd = dot(td, td);
  let e = saturate(dot(n, td / sqrt(dd + 1e-4)) * 0.8 + 0.2) * 0.5 / (1.0 + dd * 0.3);
  return vec3f(1.0, 0.97, 0.93) * b + vec3f(0.75, 0.85, 1.0) * e + vec3f(1.0) * ${f(tune.amb)} * (0.75 + 0.25 * n.y);
}
fn gr_shade(p: vec3f, n: vec3f, d: vec3f, alb: vec3f, gloss: f32, aa: f32) -> vec3f {
  let nl = dot(n, gr_sun);
  var c = alb * gr_fill(p, n);
  if (nl > 0.0) {
    let s = gr_lit(p + n * 0.01, max(aa, 0.02));
    c += alb * nl * s * vec3f(1.0, 0.97, 0.93);
    if (gloss > 0.0) { let r = reflect(d, n); c += vec3f(1.0) * pow(saturate(dot(r, gr_sun)), 24.0) * gloss * s * 3.0; }
  }
  return c;
}

fn gr_outside(o: vec3f, d: vec3f, aa: f32) -> vec3f {
  //                       
  let t = gr_cylIn(o.xz, d.xz, gr_HR);
  if (t > 0.0) {
    let p = o + d * t;
    if (p.y > ${f(ship.base)} && p.y < ${f(ship.tip)}) {
      let n = normalize(vec3f(p.x, 0.0, p.z));
      let w = aa * t + 0.01;
      let weld = gr_ln(gr_rep(p.y, ${f(ship.ring || 1.83)}), 0.03, w);
      let a = atan2(p.x, p.z);
      if (abs(a) > 1.75) { return vec3f(0.03) * (saturate(dot(n, gr_sun)) + 0.05); }
      let wob = (gr_n2(vec2f(a * 9.0, p.y * 1.3)) - 0.5) * 0.08;
      let r = reflect(d, normalize(n + vec3f(0.0, wob, 0.0)));
      return (gr_sky(r, aa + 0.02) + gr_sunDisk(r, aa + 0.02) * 0.5) * 0.62 * (1.0 - 0.5 * weld) + vec3f(0.04) * saturate(dot(n, gr_sun));
    }
  }
  return gr_sky(d, aa) + gr_sunDisk(d, aa);
}

//                                                                                                 
fn gr_wall(uv: vec2f, w: f32) -> vec4f {
  let band = floor(uv.y / gr_RING); let by = uv.y - band * gr_RING;
  let mw = 1.5 + 0.3 * gr_h(vec2f(band, 3.0));
  let ux = uv.x / mw + gr_h(vec2f(band, 9.0)) * 7.0;
  let cell = vec2f(floor(ux), band); let l = vec2f(fract(ux) * mw, by);
  let h1 = gr_h(cell + vec2f(5.0)); let h2 = gr_h(cell + vec2f(17.0)); let h3 = gr_h(cell + vec2f(29.0));
  //                               
  let steel = vec3f(0.30, 0.305, 0.315) * (1.0 - 0.35 * gr_ln(gr_rep(uv.x, 0.38), 0.03, w));
  let mh = gr_RING - 0.4 - 0.45 * step(0.55, h2) * h3;
  let y0 = select(0.2, gr_RING - 0.2 - mh, h3 > 0.6);
  let q = vec2f(l.x - 0.05, l.y - y0); let sz = vec2f(mw - 0.1, mh);
  let inside = min(min(q.x, sz.x - q.x), min(q.y, sz.y - q.y));
  var cov = smoothstep(-w, w, inside); if (h1 < 0.1) { cov = 0.0; }
  var alb: vec3f; var rel = 1.0;
  if (h1 < 0.58) { //                    
    let n = vec2f(2.0, 2.0 + floor(h3 * 1.6)); let cs = sz / n; let c = floor(q / cs); let g = (fract(q / cs) - 0.5) * cs;
    let hb = gr_h(c + cell * 7.0);
    alb = vec3f(0.62, 0.62, 0.61);
    if (hb > 0.75) { alb = vec3f(0.52, 0.50, 0.45); } if (hb > 0.86) { alb = vec3f(0.34, 0.35, 0.36); } if (hb > 0.97) { alb = vec3f(0.5, 0.12, 0.08); }
    alb *= 1.0 - 0.5 * gr_ln(abs(g.x) - cs.x * 0.22, 0.018, w);
    let e = min(cs.x * 0.5 - abs(g.x), cs.y * 0.5 - abs(g.y));
    rel = 0.35 + 0.65 * smoothstep(0.0, 0.07 + w, e);
  } else if (h1 < 0.8) { //                
    let cs = vec2f(sz.x / 2.0, 0.42); let c = floor(q / cs); let g = (fract(q / cs) - 0.5) * cs; let hb = gr_h(c + cell * 3.0);
    alb = mix(vec3f(0.10, 0.10, 0.11), vec3f(0.5, 0.5, 0.49), step(0.35, hb));
    alb *= 1.0 - 0.6 * gr_ln(g.y, 0.05, w) * step(0.6, fract(hb * 7.0)) * (1.0 - smoothstep(0.1, 0.15, abs(g.x)));
    rel = 0.4 + 0.6 * smoothstep(0.0, 0.03 + w, min(cs.x * 0.5 - abs(g.x), cs.y * 0.5 - abs(g.y)));
  } else if (h1 < 0.85) { //                  
    alb = mix(vec3f(0.12), vec3f(0.7, 0.5, 0.22) * (0.7 + 0.6 * gr_n2(uv * 9.0)), smoothstep(0.2, 0.24 + w, inside));
  } else { //        
    let cs = vec2f(sz.x / 2.0, sz.y / 2.0); let g = (fract(q / cs) - 0.5) * cs;
    alb = vec3f(0.38, 0.39, 0.40) * (1.0 - 0.7 * gr_ln(g.y + 0.1, 0.02, w) * (1.0 - smoothstep(0.08, 0.12, abs(g.x))));
    rel = 0.4 + 0.6 * smoothstep(0.0, 0.03 + w, min(cs.x * 0.5 - abs(g.x), cs.y * 0.5 - abs(g.y)));
  }
  rel *= 0.55 + 0.45 * smoothstep(0.0, 0.08 + w, inside);
  var o = vec4f(mix(steel, alb, cov), mix(0.7, rel, cov));
  //                                                
  let fr = gr_rep(uv.y, gr_RING);
  o = mix(o, vec4f(0.12, 0.12, 0.13, 1.0), gr_ln(fr - 0.12, 0.04, w));
  o = mix(o, vec4f(0.55, 0.55, 0.56, 1.0), gr_ln(fr + 0.11, 0.025, w));
  o = mix(o, vec4f(0.62, 0.62, 0.63, 1.15), gr_ln(fr, 0.06, w));
  let rail = gr_ln(fr, 0.02, w) * step(0.55, gr_h(vec2f(floor(uv.x / 2.2), round(uv.y / gr_RING))));
  return mix(o, vec4f(0.78, 0.55, 0.08, 1.2), rail);
}

fn gr_inside(o: vec3f, d: vec3f, aa: f32) -> vec3f {
  var t = gr_cylOut(o.xz, d.xz, gr_R); var id = 0;
  if (d.y < -1e-5) { let tf = (gr_Y0 - o.y) / d.y; if (tf < t) { t = tf; id = 1; } }
  if (d.y > 1e-5) { let tc = (gr_Y1 - o.y) / d.y; if (tc < t) { t = tc; id = 2; } }
  var n = vec3f(0.0);
  var ts = -1.0; var sc = 0.0;
  if (length(o.xz) < gr_SR) { ts = gr_cylOut(o.xz, d.xz, gr_SR); let ws = aa * ts + 0.01; sc = smoothstep(-ws, ws, gr_stow(o + d * ts)); if (ts < t && sc > 0.5) { t = ts; id = 4; } }
  let lb = gr_box(o - gr_FC, d, gr_FH); if (lb.w > 0.0 && lb.w < t) { t = lb.w; id = 5; n = lb.xyz; }
  let lo = gr_box(o - gr_LC, d, gr_LH);
  if (lo.w > 0.0 && lo.w < t) { let q = o + d * lo.w; if (abs(fract(q.z / 1.1) - 0.5) > 0.42 || abs(q.y - 0.3) < 0.06 || (abs(q.y - 0.65) < 0.2 && abs(q.z - gr_LC.z) < 0.5)) { t = lo.w; id = 8; n = lo.xyz; } }
  let cb = gr_box(gr_CM * (o - gr_CC), gr_CM * d, gr_CH); if (cb.w > 0.0 && cb.w < t && gr_steer < 0.5) { t = cb.w; id = 6; n = transpose(gr_CM) * cb.xyz; }
  let pb = gr_box(o - gr_PC, d, gr_PH); if (pb.w > 0.0 && pb.w < t && gr_steer < 0.5) { t = pb.w; id = 8; n = pb.xyz; }
  let rr = max(${f(L.rail.r || 0.018)}, aa * 1.5);
  for (var k = 0; k < ${bars.length}; k++) {
    let A = gr_bars[k * 2]; let B = gr_bars[k * 2 + 1];
    let tr = gr_cap(o, d, A, B, rr);
    if (tr > 0.0 && tr < t && (gr_steer < 0.5 || tr > 2.5)) { t = tr; id = 7; let q = o + d * t; let ax = normalize(B - A); n = normalize(q - (A + ax * dot(q - A, ax))); }
  }
  //                                      
  for (var k = 0; k < 2; k++) {
    let A = gr_dyn[k * 2]; let B = gr_dyn[k * 2 + 1];
    if (A.w > 0.5) {
      let ax = normalize(B.xyz - A.xyz);
      if (distance(B.xyz, o) > 0.6) {
        let a2 = A.xyz + ax * 0.1; let b2 = B.xyz - ax * 0.25;
        var tc = gr_cap(o, d, a2, b2, 0.17);
        if (tc > 0.0 && tc < t) { t = tc; id = 9; let q = o + d * t; n = normalize(q - (a2 + ax * dot(q - a2, ax))); }
        let hc = gr_ell(o, d, B.xyz, vec3f(0.15));
        if (hc > 0.0 && hc < t) { t = hc; id = 10; n = normalize(o + d * t - B.xyz); }
        let sc = gr_ell(o, d, b2, vec3f(0.24));
        if (sc > 0.0 && sc < t) { t = sc; id = 9; n = normalize(o + d * t - b2); }
      }
    }
  }
  if (gr_dyn[4].w > 0.5) {
    let sb = gr_box(o - gr_dyn[4].xyz, d, ${v3(L.sat.size.map((v) => v * 0.42))});
    if (sb.w > 0.0 && sb.w < t) { t = sb.w; id = 11; n = sb.xyz; }
  }
  //                             
  for (var k = 0; k < 3; k++) {
    var an = 4.747; var rad = 0.08; var top = gr_Y1;
    if (k == 1) { an = 2.723; rad = 0.12; } if (k == 2) { an = 4.573; rad = 0.12; }
    let c = vec2f(sin(an), cos(an)) * (gr_SR - 0.05);
    let tm = gr_cap(o, d, vec3f(c.x, gr_Y0, c.y), vec3f(c.x, top, c.y), rad);
    if (tm > 0.0 && tm < t) { t = tm; id = select(8, 12, k < 1); let q = o + d * t; n = normalize(vec3f(q.x - c.x, 0.0, q.z - c.y)); }
  }

  let p = o + d * t; let w = aa * t + 0.004;
  if (id == 0) {
    let sd = gr_door(p);
    let open = smoothstep(-w, w, sd);
    var outside = vec3f(0.0);
    if (open > 0.0) {
      let t2 = gr_cylOut(o.xz, d.xz, gr_HR); let p2 = o + d * t2; let s2 = gr_door(p2);
      let thru = smoothstep(-w, w, s2);
      var rev = vec3f(0.5) * (0.25 + 0.6 * saturate(dot(normalize(gr_DC - p2), gr_sun) + 0.3));
      var sky = gr_sky(d, aa);
      if (gr_steer > 0.5) {
        rev = rev * 1.6 + vec3f(0.25, 0.28, 0.34);
        sky *= ${f(T.aimEarth ?? 1.6)};
        gr_skyW = thru * open;
      }
      outside = mix(rev, sky + gr_sunDisk(d, aa), thru);
      if (open >= 1.0) { return outside; }
    }
    n = -normalize(vec3f(p.x, 0.0, p.z));
    let a = gr_relaz(p) * gr_R;
    var alb = vec3f(0.32, 0.325, 0.335) * (1.0 - 0.35 * gr_ln(gr_rep(a, 0.38), 0.03, w)) ;
    alb = mix(alb, vec3f(0.6), gr_ln(gr_rep(p.y, gr_RING), 0.06, w));
    //                                               
    let frame = 1.0 - smoothstep(0.34 - w, 0.34 + w, -sd);
    let along = select(p.y, a, abs(a) < gr_DH * gr_R);
    let pocket = gr_ln(-sd - 0.18, 0.07, w) * gr_st(along / 0.6, 0.6, w / 0.6);
    alb = mix(alb, mix(vec3f(0.62, 0.62, 0.64), vec3f(0.22), pocket), frame);
    alb = mix(alb, vec3f(0.7, 0.48, 0.06), gr_ln(p.y - gr_D0 + 0.04, 0.025, w) * step(abs(a), gr_DH * gr_R));
    var wc = gr_shade(p, n, d, alb, 0.4, w);
    if (gr_steer > 0.5) {
      //                                                                            
      let lit = 0.35 + 0.65 * saturate(0.5 + a * 0.25 + (p.y - gr_DC.y) * 0.2);
      wc += (alb * frame * 0.55 * lit + vec3f(1.0, 0.97, 0.92) * gr_ln(-sd - 0.04, 0.045, w) * (0.4 + 0.9 * lit)) * ${f(tune.frame)};
      wc += alb * vec3f(0.8, 0.9, 1.1) * 0.25 * exp(min(sd, 0.0) * 0.8);
    }
    return mix(wc, outside, open);
  }
  if (id == 1 || id == 2) {
    let top = id == 2;
    n = vec3f(0, select(1.0, -1.0, top), 0);
    let rad = length(p.xz); let a = atan2(p.x, p.z);
    let ring = gr_ln(gr_rep(rad - 0.45, 0.9), 0.03, w);
    let spoke = gr_ln(gr_rep(a, 0.3927) * rad, 0.025, w) * smoothstep(0.4, 0.6, rad);
    let seam = max(ring, spoke);
    var alb = vec3f(0.30, 0.31, 0.32) * (0.85 + 0.3 * gr_h(vec2f(floor(a / 0.3927), floor((rad - 0.45) / 0.9)) + vec2f(3.0)));
    alb = select(alb * (1.0 - 0.5 * seam), mix(alb, vec3f(0.55), seam), top);
    //                         
    let cs = vec2f(1.3); let c = floor(p.xz / cs); let g = (fract(p.xz / cs) - 0.5) * cs; let hb = gr_h(c + vec2f(f32(id) * 13.0));
    let e = max(abs(g.x) - 0.45, abs(g.y) - 0.35);
    let keep = select(smoothstep(1.0, 1.3, length(p.xz - gr_FC.xz) - 0.6), 1.0, top);
    let cov = (1.0 - smoothstep(-w, w, e)) * step(0.5, hb) * keep;
    alb = mix(alb, mix(vec3f(0.58, 0.56, 0.52), vec3f(0.2, 0.2, 0.21), step(0.8, hb)) * (0.6 + 0.4 * smoothstep(0.0, 0.1, -e)) * (1.0 - 0.4 * gr_ln(gr_rep(g.x, 0.3), 0.02, w)), cov);
    var col = gr_shade(p, n, d, alb, 0.2, w);
    if (top) {
      let hr = length(p.xz - gr_HATCH.xz) - ${f(L.hatch.r || 0.6)};
      col = mix(col, gr_shade(p, n, d, vec3f(0.6, 0.6, 0.58), 0.2, w), 1.0 - smoothstep(-w, w, hr));
      col = mix(col, gr_shade(p, n, d, vec3f(0.75, 0.55, 0.1), 0.0, w), gr_ln(hr - 0.08, 0.06, w));
    } else {
      let r = reflect(d, n); let tr2 = gr_cylOut(p.xz, r.xz, gr_R);
      let fr = 0.04 + 0.4 * pow(1.0 - saturate(-d.y), 5.0);
      col += vec3f(0.45, 0.6, 0.9) * fr * smoothstep(-0.6, 0.6, gr_door(p + r * tr2)) * (1.0 - seam) * (1.0 - cov);
    }
    return col;
  }
  if (id == 4) {
    n = -normalize(vec3f(p.x, 0.0, p.z));
    let a = atan2(p.x, p.z);
    let uv = vec2f(a * gr_SR, p.y);
    let W = gr_wall(uv, w);
    var alb = W.rgb * W.w;
    //                            
    var ba = a - gr_BERTH.x; ba = ba - 6.2831853 * round(ba / 6.2831853);
    let bq = vec2f(ba * gr_SR, p.y - gr_BERTH.y);
    let be = abs(bq) - ${v2([cav[0], cav[1]])};
    let bd = max(be.x, be.y);
    alb = mix(alb, vec3f(0.45), 1.0 - smoothstep(0.12 - w, 0.12 + w, bd));
    alb = mix(alb, vec3f(0.06, 0.065, 0.07), 1.0 - smoothstep(-w, w, bd));
    var c = gr_shade(p, n, d, alb, 0.15, w);
    var lamp = gr_ln(be.x - 0.06, 0.015, w) * (1.0 - smoothstep(-0.3, -0.25, be.y));
    //                                
    let lc = vec2f(uv.x / 4.5, (uv.y - 0.14) / gr_RING);
    let li = vec2f(floor(lc.x), round(lc.y)); let lq = vec2f((fract(lc.x) - 0.5) * 4.5, (lc.y - li.y) * gr_RING);
    let on = step(0.6, gr_h(li + vec2f(41.0)));
    lamp += on * gr_ln(lq.x, 0.2, w) * gr_ln(lq.y, 0.05, w) + on * 0.04 * exp(-dot(lq, lq) * 3.0);
    return c + vec3f(1.0, 0.95, 0.88) * lamp * 3.0 * ${f(tune.lamps)};
  }
  if (id == 5) {
    let q = p - gr_FC;
    var alb = vec3f(0.32, 0.33, 0.34) * (1.0 - 0.6 * gr_st(p.z / 0.3, 0.8, w / 0.3) * gr_ln(q.y, 0.05, w));
    if (n.y > 0.5) { alb = mix(vec3f(0.2) + 0.15 * gr_st(p.z / 0.5, 0.2, w / 0.5), vec3f(0.8), gr_ln(abs(q.x) - gr_FH.x + 0.08, 0.03, w)); }
    return gr_shade(p, n, d, alb, 0.3, w);
  }
  if (id == 12) { return gr_shade(p, n, d, vec3f(0.30, 0.23, 0.19) * (0.8 + 0.2 * gr_st(p.y / 0.08, 0.5, w / 0.08)), 0.1, w); }
  if (id == 6) { return gr_shade(p, n, d, vec3f(0.7, 0.7, 0.72), 0.4, w) + vec3f(0.06); }
  if (id == 7) { return gr_shade(p, n, d, vec3f(0.8, 0.6, 0.12), 0.5, w); }
  if (id == 9) { return gr_shade(p, n, d, vec3f(0.62), 0.0, w); }
  if (id == 10) { return gr_shade(p, n, d, vec3f(0.5, 0.45, 0.4), 1.5, w); }
  if (id == 11) { let q = p - gr_dyn[4].xyz; let cr = 0.7 + 0.6 * gr_n3(q * 14.0); let e = max(abs(q.y), abs(q.z));
    let cell = select(0.0, 1.0 - smoothstep(0.18, 0.24, e), abs(n.x) > 0.5);
    let grid = max(gr_ln(gr_rep(q.y, 0.08), 0.006, w), gr_ln(gr_rep(q.z, 0.08), 0.006, w));
    return gr_shade(p, n, d, mix(vec3f(0.75, 0.52, 0.2) * cr, mix(vec3f(0.07, 0.08, 0.12), vec3f(0.3), grid), cell), 1.0, w) + vec3f(0.03, 0.025, 0.015); }
  return gr_shade(p, n, d, vec3f(0.5), 0.6, w) + vec3f(0.03);
}

//                                                                                                        
const gr_HC = ${v3(H)};
fn gr_body(o: vec3f, d: vec3f, M: mat3x3f, sunVis: f32, fill: vec3f, soft: f32) -> vec4f {
  var best = 1e9; var cov = 0.0; var n = vec3f(0, 1, 0); var alb = vec3f(0.6);
  let k = ${f(tune.body)};
  for (var i = 0; i < 8; i++) {
    var a: vec3f; var b: vec3f; var r: f32; var c = vec3f(0.5, 0.5, 0.49);
    switch i {
      case 0: { a = gr_J[0] - vec3f(0.0, 0.05, 0.02); b = gr_J[1] - vec3f(0.0, 0.05, 0.02); r = 0.07; }
      case 1: { a = gr_J[6] - vec3f(0.0, 0.1, 0.04); b = gr_J[7] - vec3f(0.0, 0.0, 0.04); r = 0.12; }
      case 2: { a = gr_J[0]; b = gr_J[2]; r = 0.062; }
      case 3: { a = gr_J[1]; b = gr_J[3]; r = 0.062; }
      case 4: { a = gr_J[2]; b = gr_J[4]; r = 0.052; }
      case 5: { a = gr_J[3]; b = gr_J[5]; r = 0.052; }
      case 6: { a = gr_J[4]; b = gr_J[4] + normalize(gr_J[4] - gr_J[2]) * 0.1; r = 0.045; c = vec3f(0.3); }
      default: { a = gr_J[5]; b = gr_J[5] + normalize(gr_J[5] - gr_J[3]) * 0.1; r = 0.045; c = vec3f(0.3); }
    }
    r *= k;
    let h = gr_limb(o, d, a, b, r, soft);
    if (h.y > 0.0) {
      cov = max(cov, h.y);
      if (h.x < best && h.y > 0.3) {
        best = h.x; let q = o + d * h.x; let ba = b - a; let s = saturate(dot(q - a, ba) / max(dot(ba, ba), 1e-6));
        n = normalize(q - (a + ba * s));
        if (i == 2 || i == 3) { c = mix(vec3f(0.22), c, smoothstep(0.15, 0.45, s)); }
        if (i == 4 || i == 5) { c = mix(c, vec3f(0.22), smoothstep(0.8, 0.95, s)); }
        alb = c;
      }
    }
  }
  if (best > 1e8) { return vec4f(fill * 0.5, cov); }
  let wn = normalize(M * n);
  return vec4f(alb * (fill * 1.3 + vec3f(0.06) * (0.6 + 0.4 * n.y) + sunVis * saturate(dot(wn, gr_sun) * 0.8 + 0.2) * 0.6), cov);
}

fn gr_trace(o: vec3f, d: vec3f, aa: f32) -> vec3f {
  let r = length(o.xz);
  if (r < gr_R && o.y > gr_Y0 && o.y < gr_Y1) { return gr_inside(o, d, aa); }
  //                                               
  if (r < gr_HR + 0.05 && o.y > gr_Y0 && o.y < gr_Y1) {
    let q = o + d * 0.3;
    if (length(q.xz) < r) { let k = (gr_R - 0.02) / max(r, 1e-3); return gr_inside(vec3f(o.x * k, o.y, o.z * k), d, aa); }
    return gr_sky(d, aa) + gr_sunDisk(d, aa);
  }
  let t = gr_cylIn(o.xz, d.xz, gr_HR);
  if (t > 0.0) { let p = o + d * t; if (gr_door(p) > 0.0) { let k = (gr_R - 0.02) / gr_HR; return gr_inside(vec3f(p.x * k, p.y, p.z * k), d, aa); } }
  return gr_outside(o, d, aa);
}

//                                                                                        
var<private> gr_steer: f32;
var<private> gr_skyW: f32;
fn gr_frameOf(F: vec3f, up: vec3f) -> mat3x3f { let R = normalize(cross(F, up)); return mat3x3f(R, cross(R, F), F); }
fn gr_turn(d: vec3f, A: mat3x3f, B: mat3x3f, k: f32) -> vec3f {
  let l = transpose(A) * d; let r = length(l.xy);
  let th = min(atan2(r, l.z) * k, 3.1);
  let q = l.xy / max(r, 1e-6) * sin(th);
  return B * vec3f(q, cos(th));
}

//                                                                                    
fn gr_visor(P: vec3f, no: vec3f, Vw: vec3f, po: vec3f, M: mat3x3f, time: f32, foot: f32, edge: f32, taps: i32, who: i32) -> vec3f {
  let S = gr_shot(time);
  let o = S.w2l * (P - S.org);
  gr_sun = S.sun; gr_light = S.light;
  gr_earth = S.earth; gr_er = S.er;
  let ft = clamp((time - S.t0) / S.dur, 0.0, 1.0) * ${TRACK - 1}.0; let i0 = min(i32(ft), ${TRACK - 2}); let fw = ft - f32(i0);
  let r0 = (S.k * ${TRACK} + i0) * ${ROW};
  for (var k = 0; k < 5; k++) { let a = gr_trk[r0 + k]; let b = gr_trk[r0 + ${ROW} + k]; gr_dyn[k] = select(vec4f(0.0), mix(a, b, fw), a.w * b.w > 0.5); }
  let j0 = r0 + 5 + who * ${NJ};
  for (var k = 0; k < ${NJ}; k++) { gr_J[k] = mix(gr_trk[j0 + k].xyz, gr_trk[j0 + ${ROW} + k].xyz, fw); }
  //                                                    
  let o2 = gr_DC * vec3f(0.98, 1.0, 0.98);
  var tp = gr_cylOut(o2.xz, -gr_sun.xz, gr_SR);
  if (gr_sun.y > 1e-3) { tp = min(tp, (o2.y - gr_Y0) / gr_sun.y); } else if (gr_sun.y < -1e-3) { tp = min(tp, (o2.y - gr_Y1) / gr_sun.y); }
  gr_patch = o2 - gr_sun * max(tp - 0.5, 0.0);

  let a0 = S.k * ${AC + TRACK * AR};
  let c0 = a0 + who * 6;
  let E = gr_aim[c0];
  gr_steer = E.w;
  var oT = o; var kT = 1.0; var FA = mat3x3f(); var FB = mat3x3f();
  if (E.w > 0.5) {
    let a1 = a0 + ${AC} + i0 * ${AR} + who * 2;
    let Fw = gr_aim[c0 + 1];
    FA = gr_frameOf(normalize(mix(gr_aim[a1].xyz, gr_aim[a1 + ${AR}].xyz, fw)), mix(gr_aim[a1 + 1].xyz, gr_aim[a1 + ${AR + 1}].xyz, fw));
    FB = gr_frameOf(Fw.xyz, gr_aim[c0 + 2].xyz);
    oT = E.xyz; kT = Fw.w; gr_earth = gr_aim[c0 + 3].xyz; gr_light = gr_aim[c0 + 4].xyz;
    //                                                       
    for (var k = 0; k < 5; k++) { gr_dyn[k] = vec4f(0.0); }
  }

  //                                                                                                         
  let rel = po - (gr_HC + vec3f(0.0, 0.012, 0.03));
  let cv = ${f(tune.curve)};
  let low = saturate((0.02 - rel.y) / 0.14);
  let nb = normalize(no + vec3f(rel.x * 2.6, rel.y * 3.6 - 0.07 * low * low * (3.0 - 2.0 * low), 0.0) * cv);
  let N = normalize(S.w2l * (M * nb)); let V = normalize(S.w2l * Vw);
  let nv = clamp(dot(N, V), 0.03, 1.0);
  //                                                                                 
  let spread = 2.0 * foot / 0.10 / max(nv, 0.3);
  let blur = 0.006 * ${f(tune.soft)};
  let inside = length(o.xz) < gr_R && o.y > gr_Y0 && o.y < gr_Y1;
  var sunVis = 1.0; var fill = vec3f(0.10, 0.13, 0.2);
  if (inside) { sunVis = gr_lit(o, 0.05); fill = gr_fill(o, N) * 1.2; }

  let T = normalize(cross(N, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(N.y) > 0.9))); let B = cross(N, T);
  let Mt = transpose(M); let L2W = transpose(S.w2l); let ML = S.w2l * M;
  var acc = vec3f(0.0); var skyA = 0.0;
  let aa = max(spread * select(1.2, 0.8, taps > 1), 0.002) + blur;
  let jit = max(spread, blur);
  for (var k = 0; k < taps; k++) {
    var j = vec2f(0.0);
    if (taps > 1) { let a = f32(k) * 2.39996 + 0.6; j = vec2f(cos(a), sin(a)) * sqrt((f32(k) + 0.5) / f32(taps)) * 0.5; }
    let n = normalize(N + (T * j.x + B * j.y) * jit * 0.5);
    var d = reflect(-V, n);
    let dn = dot(d, N); if (dn < 0.01) { d = normalize(d + N * (0.01 - dn)); }
    let b = gr_body(po, Mt * (L2W * d), ML, sunVis, fill, aa * 1.5 + 0.01);
    var c = b.rgb; var sw = 0.0;
    if (b.w < 0.98) {
      gr_skyW = 0.0;
      if (gr_steer > 0.5) { c = mix(gr_inside(oT, gr_turn(d, FA, FB, kT), aa * kT), b.rgb, b.w); sw = gr_skyW * (1.0 - b.w); }
      else { c = mix(gr_trace(o, d, aa), b.rgb, b.w); }
    }
    acc += min(c, vec3f(40.0)); skyA += sw;
  }
  acc /= f32(taps); skyA /= f32(taps);

  //                                                         
  let gold = ${v3(tune.tint || [1.0, 0.78, 0.55])};
  let g = saturate(rel.y / 0.24 + 0.5) ; let gk = ${f(tune.grad)};
  let film = mix(gold, vec3f(1.0), skyA * ${f(1 - 0.6)} * ${f(0)} + skyA * ${f(1 - 0.6)}) * mix(vec3f(1.0), mix(vec3f(1.06, 1.08, 1.12), vec3f(0.94, 0.88, 0.80), g), gk);
  let fr = pow(1.0 - nv, 5.0);
  var col = acc * mix(film, vec3f(1.0, 0.9, 0.78), fr * 0.3) * mix(1.0, mix(1.08, 0.86, g), gk);
  //                                   
  let haze = gr_n3(po * 40.0) * 0.6 + gr_n3(po * 130.0) * 0.4;
  let sc = pow(saturate(dot(reflect(-V, N), gr_sun)), 6.0);
  col += gold * sunVis * (sc * 0.04 + 0.002) * (0.5 + haze) * saturate(dot(N, gr_sun) * 4.0);
  //                                  
  col *= mix(0.2, 1.0, smoothstep(0.0, 0.016, edge));
  return col * ${f(tune.gain)} * (1.0 + fr * 0.4);
}
`.replace(/\bgr_/g, 'gearVisor_');
}
