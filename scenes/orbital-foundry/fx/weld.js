//
import { channel, eased } from './adapt.js';
import { CLOSE_LOOKS, CLOSE_MARK, closeShader, closeLight } from './weld_close.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a, fb = [0, 1, 0]) => {
  const l = len(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : fb;
};
function qrot(q, v) {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}
function hashU(x) {
  x = x >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
const strHash = (s) => {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return hashU(h);
};
//
function pcg(v) {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
const wr = (s, i) => (pcg((pcg(s) + (i >>> 0)) >>> 0) >>> 8) / 16777216;
const vn = (s, x) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return wr(s, i) * (1 - u) + wr(s, i + 1) * u;
};

//
//
const STYLES = {
  heavy: {
    rate: 1.0,
    speed: [2.5, 11],
    life: [0.8, 1.45],
    size: 0.032,
    shutter: 1 / 100,
    elev: [0.1, 1.0],
    group: 0.25,
    cluster: 20,
    gain: 14,
    skip: 0.3,
    bead: 0.29,
    cool: 2.4,
    light: 45,
    flick: 0.12,
    arc: [0.66, 0.76, 1.0],
    hot: 0,
  },
  crisp: {
    rate: 1.0,
    speed: [6, 24],
    life: [0.35, 1.0],
    size: 0.022,
    shutter: 1 / 45,
    elev: [0.2, 1.25],
    group: 0.7,
    cluster: 26,
    gain: 15,
    skip: 0.1,
    bead: 0.27,
    cool: 2.1,
    light: 45,
    flick: 0.12,
    arc: [0.62, 0.74, 1.0],
    hot: 150,
  },
  streak: {
    rate: 1.0,
    speed: [7, 26],
    life: [0.35, 1.1],
    size: 0.017,
    shutter: 1 / 28,
    elev: [0.25, 1.3],
    group: 0.45,
    cluster: 24,
    gain: 18,
    skip: 0.08,
    bead: 0.27,
    cool: 2.1,
    light: 50,
    flick: 0.12,
    arc: [0.64, 0.76, 1.0],
    hot: 150,
    taper: 1,
    dense: 1,
    glare: 1,
  },
  flare: {
    rate: 1.0,
    speed: [7, 28],
    life: [0.3, 1.0],
    size: 0.018,
    shutter: 1 / 30,
    elev: [0.25, 1.35],
    group: 0.35,
    cluster: 22,
    gain: 20,
    skip: 0.06,
    bead: 0.27,
    cool: 2.1,
    light: 60,
    flick: 0.12,
    arc: [0.64, 0.76, 1.0],
    hot: 200,
    taper: 1,
    dense: 1.6,
    glare: 1.6,
  },
  //
  seam: {
    rate: 1.0,
    speed: [7, 26],
    life: [0.35, 1.1],
    size: 0.018,
    shutter: 1 / 26,
    elev: [0.25, 1.3],
    group: 0.45,
    cluster: 27,
    gain: 20,
    skip: 0.08,
    bead: 0.17,
    cool: 2.1,
    light: 130,
    flick: 0.18,
    arc: [0.66, 0.77, 1.0],
    hot: 200,
    taper: 1,
    dense: 1.2,
    glare: 0.9,
    reach: 70,
    height: 1.3,
    warm: 5,
    bead2: {
      pitch: 0.9,
      ripple: 0.7,
      heat: 2.6,
      fill: 2.2,
      sheen: 1.2,
      tint: 0.2,
      bleed: 3.5,
      opac: 0.92,
      alb: [0.15, 0.15, 0.16],
      run: 1.5,
      trail: 6,
      halo: 0.6,
    },
  },
  ember: {
    rate: 1.0,
    speed: [7, 28],
    life: [0.35, 1.15],
    size: 0.018,
    shutter: 1 / 26,
    elev: [0.25, 1.3],
    group: 0.45,
    cluster: 28,
    gain: 20,
    skip: 0.08,
    bead: 0.2,
    cool: 2.7,
    light: 90,
    flick: 0.18,
    arc: [0.7, 0.8, 1.0],
    hot: 200,
    taper: 1,
    dense: 1.4,
    glare: 1.0,
    reach: 50,
    height: 1.2,
    warm: 2,
    bead2: {
      pitch: 0.9,
      ripple: 0.75,
      heat: 3.4,
      fill: 1.5,
      sheen: 0.9,
      tint: 0.25,
      bleed: 3.5,
      opac: 0.95,
      alb: [0.11, 0.11, 0.12],
      run: 1.8,
      trail: 7,
      halo: 0.7,
    },
  },
  //
  arc: {
    rate: 1.0,
    speed: [5, 30],
    life: [0.3, 1.0],
    size: 0.016,
    shutter: 1 / 20,
    elev: [0.2, 1.3],
    group: 0.4,
    cluster: 24,
    gain: 30,
    skip: 0.08,
    bead: 0.15,
    cool: 1.25,
    light: 150,
    flick: 0.18,
    arc: [0.82, 0.84, 1.0],
    hot: 100,
    taper: 1,
    dense: 1.1,
    glare: 1.1,
    reach: 50,
    height: 1.1,
    warm: 1.5,
    photo: 1,
    bead2: {
      pitch: 1.1,
      ripple: 0.6,
      heat: 2.8,
      fill: 2.6,
      sheen: 0.9,
      tint: 0.4,
      bleed: 1.2,
      opac: 0.92,
      alb: [0.14, 0.14, 0.16],
      run: 1.5,
      trail: 6,
      halo: 0.7,
      wander: 1.6,
    },
  },
  arc2: {
    rate: 1.0,
    speed: [5, 30],
    life: [0.3, 1.0],
    size: 0.016,
    shutter: 1 / 20,
    elev: [0.2, 1.3],
    group: 0.4,
    cluster: 24,
    gain: 30,
    skip: 0.08,
    bead: 0.15,
    cool: 0.85,
    light: 220,
    flick: 0.18,
    arc: [0.84, 0.86, 1.0],
    hot: 100,
    taper: 1,
    dense: 1.1,
    glare: 1.2,
    reach: 50,
    height: 1.1,
    warm: 1.2,
    photo: 2,
    burn: 55,
    distant: 1,
    bead2: {
      pitch: 1.1,
      ripple: 0.6,
      heat: 2.6,
      fill: 1.0,
      sheen: 0.5,
      tint: 0.2,
      bleed: 1.6,
      opac: 0.92,
      alb: [0.14, 0.14, 0.16],
      run: 1.5,
      trail: 6,
      halo: 0.7,
      wander: 1.8,
    },
  },
  pulse: {
    rate: 1.0,
    speed: [5, 18],
    life: [0.45, 1.2],
    size: 0.026,
    shutter: 1 / 55,
    elev: [0.06, 0.75],
    group: 0.5,
    cluster: 32,
    gain: 16,
    skip: 0.4,
    bead: 0.31,
    cool: 2.8,
    light: 56,
    flick: 0.12,
    arc: [0.55, 0.68, 1.0],
    hot: 0,
    pulse: 1,
  },
};
//
for (const k in CLOSE_LOOKS) STYLES[k] = { ...STYLES.arc2, close: CLOSE_LOOKS[k] };
export const WELD_STYLES = Object.keys(STYLES);
const DEFAULT_STYLE = 'fine';
export const isDistantStyled = (s) => !!(STYLES[s] || STYLES[DEFAULT_STYLE]).distant;
export const holdsTrail = (s) => !!(STYLES[s] || STYLES[DEFAULT_STYLE]).bead2;

const SLOT = 0.2,
  SLOTS = 8,
  PER_SLOT = 48,
  SPARKS = SLOTS * PER_SLOT,
  ARCS = 4,
  HIST = 6,
  BSEG = 32;
//
const HDR = 6 + HIST,
  STRIDE = HDR + (BSEG + 1) * 3;

const bmin = (W) => 0.5 * W.scale;
function beadFlicker(s, t) {
  //
  return 0.72 + 0.5 * (vn(s, t * 19) - 0.5) * 2 + 0.18 * (vn(s + 1, t * 37) - 0.5) * 2;
}
const slowSwing = (s, t) => (0.65 * vn(s + 5, t * 2.3) + 0.35 * vn(s + 6, t * 4.1)) * 2 - 1;

const f2 = (x) => (+x).toFixed(3);
const wg = (S, unit) =>
  (S.bead2 ? (base) => base.slice(0, base.indexOf('// ---- bead')) + bead2(S) : (x) => x)(wg1(S, unit));
const bead2 = (S) => {
  const b = S.bead2;
  return /* wgsl */ `
// ---- bead, second generation: a narrow crowned ridge with a crisp outline and stacked ripples
struct BV { @builtin(position) pos: vec4f, @location(0) a: vec4f, @location(1) b: vec4f, @location(2) nn: vec4f, @location(3) sd: vec4f, @location(4) @interpolate(flat) w: u32, @location(5) p: vec4f, @location(6) sv: vec4f };
const ZONE = 3.0;
@vertex fn bvs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BV {
  let o = ii * STRIDE; let q = corner(vi % 6u); let k = vi / 6u + u32(q.x);
  let e = o + HDR + k * 3u;
  let P = D[e]; let Sd = D[e + 1u]; let N = D[e + 2u];
  let sc = D[o].w; let tz = max(dot(P.xyz, g.fwd.xyz), 0.02); let fp = tz * g.fwd.w;
  let w0 = D[o + 4u].x * sc; let lift = D[o + 4u].z;
  let hw = max(w0 * ZONE, fp * 5.0);
  let view = normalize(P.xyz); let along = cross(Sd.xyz, N.xyz);
  let cv = cross(along, view);
  var side = Sd.xyz;
  if (dot(cv, cv) > 1e-6) { side = normalize(cv) * select(-1.0, 1.0, dot(cv, Sd.xyz) >= 0.0); }
  let y = (q.y * 2.0 - 1.0) * (hw + lift * 1.5);
  var o2: BV;
  let c = P.xyz + side * y;
  o2.pos = g.vp * vec4f(c, 1.0); o2.pos.z = 0.5 * o2.pos.w;
  o2.p = vec4f(c, lift); o2.sv = vec4f(side, y);
  o2.a = vec4f(P.w / w0, 0.0, 0.0, Sd.w);
  o2.b = vec4f(fp / w0, N.w, -dot(view, N.xyz), hw / w0);
  let rel = (D[o].xyz - P.xyz) / w0;
  o2.nn = vec4f(N.xyz, dot(rel, along)); o2.sd = vec4f(Sd.xyz, dot(rel, Sd.xyz)); o2.w = o;
  return o2;
}
fn h1(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn n1(x: f32) -> f32 { let i = floor(x); let f = x - i; return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
//                                                                                                                          
fn ember(T: f32) -> vec3f {
  let x = clamp((T - 1000.0) / 1600.0, 0.0, 1.0);
  var c = mix(vec3f(0.8, 0.04, 0.0), vec3f(1.0, 0.14, 0.0), smoothstep(0.0, 0.35, x));
  c = mix(c, vec3f(1.0, 0.30, 0.01), smoothstep(0.3, 0.7, x));
  c = mix(c, vec3f(1.0, 0.68, 0.3), smoothstep(0.7, 1.0, x));
  let L = (0.2 + 1.2 * x + 12.0 * x * x * x) * smoothstep(0.0, 0.3, x);
  return c * L;
}
@fragment fn bfs(i: BV) -> @location(0) vec4f {
  let B = D[i.w + 4u]; let sc = D[i.w].w; let w0 = B.x * sc;
  let n = normalize(i.nn.xyz); let sd = i.sd.xyz; let al = normalize(cross(sd, n));
  let z0 = dot(i.p.xyz, g.fwd.xyz); let ray = i.p.xyz / z0;
  let hit = ray * sceneZ(i.pos.xy);
  let off = hit - (i.p.xyz - i.sv.xyz * i.sv.w);
  let hgt = dot(off, n); let age = max(i.a.w, 0.0);
  let fp = i.b.x; let heat = i.b.y; let facing = i.b.z; let lim = i.b.w;
  let packed = -B.y; let end = select(B.y / w0, floor(packed / 4096.0) * 0.25, packed > 0.0);
  let prior = select(0.0, fract(packed / 4096.0) * 1024.0, packed > 0.0);
  let s = i.a.x + clamp(dot(off, al), -2.0 * (i.p.w + sc), 2.0 * (i.p.w + sc)) / w0;
  //                                                                          
  let old = smoothstep(0.0, 3.0, prior - s);
  let slack = mix(i.p.w + max(0.4 * sc, fp * w0 * 3.0), max(0.14 * sc, fp * w0 * 2.0), old);
  let hx2 = (ray + g.right.xyz * g.fwd.w * 2.0) * sceneZ(i.pos.xy + vec2f(2, 0)) - hit;
  let hy2 = (ray - g.up.xyz * g.fwd.w * 2.0) * sceneZ(i.pos.xy + vec2f(0, 2)) - hit;
  let gn = cross(hx2, hy2); let gl = length(gn); let reach = max(w0 * 6.0, fp * w0 * 20.0);
  let tilt = select(1.0, abs(dot(gn / max(gl, 1e-20), n)), gl > 1e-20 && length(hx2) < reach && length(hy2) < reach);
  let vis = (1.0 - smoothstep(slack * 0.7, slack, abs(hgt))) * smoothstep(-0.1, 0.05, facing) * smoothstep(0.35, 0.6, tilt) * heat;
  let y = dot(off, sd) / w0;
  let over = max(max(s - end, -s), 0.0);
  let r0 = length(vec2f(over, y));
  if (vis <= 0.0 || r0 > lim) { discard; }
  let seed = fract(D[i.w + 3u].w * 0.0137) * 90.0;
  let fine = 1.0 - smoothstep(0.1, 0.45, fp);
  //                                                      
  let taper = select(1.0, clamp(0.25 + s / 4.0, 0.25, 1.0), prior > 0.0);
  let pool = exp(-age * 5.0);
  //                                      
  let pitch = ${f2(b.pitch)};
  let wob = ((n1(s * 0.55 + seed) - 0.5) * ${b.wander ? f2(0.3 * b.wander) : '0.3'}) * fine;
  let wob2 = ((n1(s * 1.7 + seed + sign(y) * 17.0) - 0.5) * 0.16) * fine;
  let wReal = (1.0 + wob + wob2 + 0.12 * pool) * taper;
  let aa = max(fp * 0.75, 0.04);
  let wd = max(wReal, fp * 0.8);
  let cover = clamp(wReal / wd, 0.0, 1.0);
  let r = length(vec2f(over * 0.8, y));
  let body = 1.0 - smoothstep(wd - aa, wd + aa * 0.5, r);
  let yy = clamp(y / wd, -1.0, 1.0);
  let crown = sqrt(max(1.0 - yy * yy, 0.0));
  let ph = (s - yy * yy * 1.4 + ${b.wander ? f2(2 * b.wander) : '1.6'} * n1(s * 0.3 + seed + 2.0)) / pitch;
  let fr = fract(ph); let rid = h1(floor(ph) + seed);
  let molten = 1.0 - smoothstep(0.05, 0.5, age * 1.6 / ${f2(S.cool)});
  //                                                                        
  let lip = smoothstep(0.0, 0.3, fr);
  let ripAmt = (1.0 - smoothstep(0.12, 0.4, fp / ${f2(b.pitch)})) * ${f2(b.ripple)} * fine * (1.0 - molten) * ${S.photo > 1 ? '(0.2 + 1.1 * rid * rid) * smoothstep(0.15, 0.7, n1(s * 0.4 + seed + 31.0) + 0.2)' : '(0.6 + 0.6 * rid)'};
  let slope = (lip * (1.0 - fr) - 0.4) * 1.8 * ripAmt;
  let groove = (1.0 - lip) * ripAmt + (smoothstep(0.7, 1.0, fr)) * 0.5 * ripAmt;

  //                                                          
  let t = age / ${f2(S.cool)};
  let soak = exp(-t * 0.6);
  let vary = (n1(s * 0.23 + seed + 5.0) - 0.5) * 140.0 + (n1(s * 1.9 + y + seed) - 0.5) * 70.0 * fine;
  let T0 = ${S.photo > 1 ? '900.0 + 750.0 * soak + 1200.0 * exp(-t * 2.2)' : '880.0 + 1100.0 * soak + 600.0 * exp(-t * 2.5)'} + vary * (1.0 - pool);
  //                                                         
  let T = 900.0 + (T0 - 900.0) * (0.58 + 0.5 * crown) - groove * 110.0;
  let glowA = ember(T) * ${f2(b.heat)} * (0.6 + 0.4 * heat);

  let N2 = normalize(n + sd * yy * 0.8 + al * slope * 0.55 + al * clamp(over, 0.0, 1.0) * sign(s - 0.5 * end) * 0.8);
  let V = -normalize(ray);
  let toArc = al * (i.nn.w - (s - i.a.x)) + sd * (i.sd.w - y) + n * (0.45 / B.x);
  let dist = length(toArc) * B.x;           //               
  let La = normalize(toArc);
  let lv = D[i.w + 1u].w * (0.75 + 0.25 * D[i.w + 2u].w);
  let near = lv * 1.6 / (1.0 + dist * dist * 0.35);
  let dl = max(dot(N2, g.sun.xyz), 0.0);
  let amb = max(env(n), vec3f(0.0));
  let alb = vec3f(${b.alb.map(f2).join(', ')});
  let shade = 0.5 + 0.6 * crown - 0.4 * groove;
  //                                                                             
  var lit = alb * max(shade, 0.15) * (amb * 2.0 + g.sunc.rgb * dl * 0.35 * g.sun.w + vec3f(${f2(b.fill)}) * UNIT * (0.5 + 0.7 * max(-yy * 0.8 + 0.4, 0.0) + 0.5 * slope));
  let H = normalize(La + V);
  let sp = pow(max(dot(N2, H), 0.0), 40.0);
  let aniso = 0.5 + 0.5 * crown;
  lit += ARC * UNIT * near * (max(dot(N2, La), 0.0) * 0.5 + sp * 6.0);
  //                                                  
  let R = reflect(-V, N2);
  lit += env(R) * 0.25 * aniso + g.sunc.rgb * pow(max(dot(R, g.sun.xyz), 0.0), 30.0) * 0.5 * g.sun.w;
  lit += vec3f(0.8, 0.85, 1.0) * pow(max(dot(N2, normalize(V + n - sd * 0.45)), 0.0), 12.0) * ${f2(b.sheen)} * UNIT * (0.7 + 0.6 * slope);
  //                                          
  let hotK = smoothstep(1050.0, 1300.0, T);
  let far = clamp(fp * 0.7, 0.0, 1.5);
  let aB = body * mix(cover, 1.0, 0.35) ;
  let mottle = 0.7 + 0.6 * n1(s * 0.45 + seed + 21.0) + 0.4 * (n1(s * 2.6 + seed) - 0.5) * (1.0 - smoothstep(0.1, 0.35, fp));
  let colB = (lit * mottle * (1.0 - 0.95 * hotK) + glowA * UNIT * (1.0 + far)${S.distant ? ' * (1.0 - smoothstep(1.0, 2.5, fp))' : ''}) * aB;

  //                                                                           
  let zr = r0 / max(taper, 0.6) + (n1(s * 0.3 + seed + 8.0) - 0.5) * 0.6 * fine;
  let toe = exp(-(max(r - wd, 0.0)) * 5.0 / max(1.0, fp * 3.0));
  let band = (1.0 - smoothstep(1.2, ZONE - 0.2, zr)) * (1.0 - smoothstep(lim * 0.7, lim, r0));
  let temper = mix(${S.photo ? (S.photo > 1 ? 'vec3f(0.08, 0.08, 0.11), vec3f(0.16, 0.13, 0.10)' : 'vec3f(0.13, 0.12, 0.24), vec3f(0.26, 0.19, 0.12)') : 'vec3f(0.16, 0.17, 0.24), vec3f(0.34, 0.25, 0.15)'}, smoothstep(1.4, 2.6, zr));
  let aZ = clamp((band * ${f2(b.tint)} + toe * 0.45) , 0.0, 0.8) * (1.0 - body * cover);
  let zc = temper * (amb * 1.5 + vec3f(${f2(b.fill)} * 0.8) * UNIT + g.sunc.rgb * max(dot(n, g.sun.xyz), 0.0) * 0.25 * g.sun.w + ARC * near * 0.25 * UNIT) * band * ${f2(b.tint)} * (1.0 - body * cover);
  //                                     
  let bleed = ember(${S.photo > 1 ? '1000.0 + 700.0 * soak' : '900.0 + 700.0 * soak'}) * exp(-max(r - wd, 0.0) * 2.2) * ${f2(b.bleed)} * (1.0 - body) * (1.0 - smoothstep(lim * 0.6, lim, r0));
  let endFade = select(1.0, smoothstep(0.0, max(min(8.0, prior), 0.1), s), prior > 0.0);
  return vec4f(safe((colB + zc + bleed * UNIT) * vis * endFade), clamp(aB * max(${f2(b.opac)}, hotK) + aZ, 0.0, 1.0) * vis * endFade);
}
`;
};
//
const burnV = (S) => `    case 4u: {
      let c = g.vp * vec4f(A.xyz, 1.0); if (c.w < 0.3 * sc) { return none; }
      let ctr = toPx(c); let ext = min(3.4 * sc / (c.w * g.fwd.w), 420.0 * g.res.y / 1080.0); let q = (corner(vi) * 2.0 - 1.0) * ext; let px = ctr + q;
      var o3: SV; o3.pos = vec4f(px.x * g.res.z * 2.0 - 1.0, 1.0 - px.y * g.res.w * 2.0, 0.5, 1.0);
      o3.loc = q / ext; o3.col = vec4f(ARC * ${f2(S.burn)} * UNIT * lv * (0.88 + 0.14 * fl) * (1.0 - far), 2.0); o3.prm = vec4f(foot + n * 0.2 * sc, sc); o3.z = f32(o);
      return o3; }`;
const BURN_F = `  if (i.col.w > 1.5) {
    let ctr = i.pos.xy - (g.res.xy * 0.5);
    let ray = g.fwd.xyz + (g.right.xyz * ctr.x - g.up.xyz * ctr.y) * g.fwd.w;
    let zs = sceneZ(i.pos.xy); let hit = ray * zs; let sc = i.prm.w;
    let toL = (i.prm.xyz - hit) / sc; let d2 = dot(toL, toL);
    let win = (1.0 - smoothstep(1.5, 7.0, d2)) * (1.0 - smoothstep(0.6, 1.0, length(i.loc)));
    if (win <= 0.0) { discard; }
    let st = round(3.0 * max(g.res.y / 1080.0, 0.67)); let rx = g.right.xyz * g.fwd.w * st; let ry = -g.up.xyz * g.fwd.w * st;
    let zx0 = sceneZ(i.pos.xy + vec2f(st, 0.0)); let zx1 = sceneZ(i.pos.xy - vec2f(st, 0.0));
    let zy0 = sceneZ(i.pos.xy + vec2f(0.0, st)); let zy1 = sceneZ(i.pos.xy - vec2f(0.0, st));
    let tx = select(hit - (ray - rx) * zx1, (ray + rx) * zx0 - hit, abs(zx0 - zs) < abs(zx1 - zs));
    let ty = select(hit - (ray - ry) * zy1, (ray + ry) * zy0 - hit, abs(zy0 - zs) < abs(zy1 - zs));
    var N = cross(tx, ty); N = N / max(length(N), 1e-12); if (dot(N, ray) > 0.0) { N = -N; }
    let lam = mix(clamp(dot(N, toL * inverseSqrt(d2 + 1e-4)) * 1.1 + 0.05, 0.0, 1.0), 0.8, exp(-d2 * 2.5));
    return vec4f(safe(i.col.rgb * lam * win * 0.03 / (d2 * d2 * (1.0 + d2) + 0.25 * d2 + 0.03)), 0.0);
  }`;
const arcsOf = (S) => (S.burn ? ARCS + 1 : ARCS);
const wg1 = (S, unit) => /* wgsl */ `
const UNIT = ${unit.toFixed(6)};
const STRIDE = ${STRIDE}u; const HDR = ${HDR}u; const BSEG = ${BSEG}u;
const PER = ${SPARKS + arcsOf(S)}u; const PER_SLOT = ${PER_SLOT}u; const SLOT = ${SLOT};
struct G { vp: mat4x4f, right: vec4f, up: vec4f, fwd: vec4f, res: vec4f, sun: vec4f, sunc: vec4f };
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var depthT: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> D: array<vec4f>;
@group(0) @binding(3) var envT: texture_2d<f32>;
@group(0) @binding(4) var envS: sampler;
const PI = 3.14159265;
const TAPER = ${S.taper ? 1 : 0}u == 1u;
const GLARE = ${(S.glare || 0).toFixed(2)};
const ARC = vec3f(${S.arc.join(', ')});
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn wr(s: u32, i: i32) -> f32 { return f32(pcg(pcg(s) + bitcast<u32>(i)) >> 8u) / 16777216.0; }
fn sceneZ(px: vec2f) -> f32 { return textureLoad(depthT, clamp(vec2i(px), vec2i(0), vec2i(g.res.xy) - 1), 0).r; }
fn safe(c: vec3f) -> vec3f { let bad = (bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u); return clamp(select(c, vec3f(0.0), bad), vec3f(0.0), vec3f(2000.0 * UNIT)); }
fn env(d: vec3f) -> vec3f { return max(textureSampleLevel(envT, envS, vec2f(atan2(d.x, -d.z + 1e-7) / (2.0 * PI) + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI), 0.0).rgb, vec3f(0.0)); }
fn corner(i: u32) -> vec2f { var c = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(0, 1), vec2f(0, 1), vec2f(1, 0), vec2f(1, 1)); return c[i]; }
//                                                                                                     
fn glow(T: f32) -> vec3f {
  let u = clamp((T - 900.0) / 2200.0, 0.0, 1.0);
  let c = vec3f(1.0, mix(0.1, 0.62, u), mix(0.0, 0.36, u * u * u * u));
  let n = c / dot(c, vec3f(0.2126, 0.7152, 0.0722)) ;
  let L = min(exp(-14000.0 * (1.0 / max(T, 600.0) - 1.0 / 1800.0)), 40.0) * smoothstep(1000.0, 1250.0, T);
  return mix(n, c * 1.6, 0.55) * L;
}
fn toPx(c: vec4f) -> vec2f { let n = c.xy / c.w; return vec2f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5) * g.res.xy; }

struct SV { @builtin(position) pos: vec4f, @location(0) loc: vec2f, @location(1) @interpolate(flat) col: vec4f, @location(2) @interpolate(flat) prm: vec4f, @location(3) z: f32 };
// A small bright body of radius r swept from p0 to p1. L is the peak of the body once resolved.
fn mote(vi: u32, p0: vec3f, p1: vec3f, r: f32, L: vec3f, bias: f32, keepMin: f32, maxLen: f32, tail: f32) -> SV {
  var o: SV; o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let c0 = g.vp * vec4f(p0, 1.0); let c1 = g.vp * vec4f(p1, 1.0);
  if (c0.w < 0.03 || c1.w < 0.03) { return o; }
  let k = g.res.y / 1080.0;
  let a = toPx(c0); let b = toPx(c1);
  let rp = r / (c1.w * g.fwd.w);
  let ms = 0.62 * max(k, 0.75);
  let hard = tail < 0.99 && rp > ms * 1.2;
  let sig = sqrt(rp * rp * select(1.0, select(0.5, 0.22, TAPER), hard) + ms * ms);
  let keep = max(min(rp * rp / (sig * sig), 1.0), keepMin);
  let dv = b - a; let l0 = length(dv);
  let dir = select(vec2f(1, 0), dv / max(l0, 1e-5), l0 > 1e-3);
  let sl = min(l0, maxLen * k);
  let a0 = b - dir * sl;
  var peak = L * keep / (1.0 + select(0.35, 0.12, TAPER && tail < 0.99) * sl / (sig * 2.5));
  var ext = sig * 3.0; let q = corner(vi);
  let isArc = tail > 0.65;
  if (isArc) { //                                                                               
    var seen = 0.0;
    for (var k = 0; k < 5; k++) {
      var ofs = array<vec2f, 5>(vec2f(0, 0), vec2f(2, 0), vec2f(-2, 0), vec2f(0, 2), vec2f(0, -2));
      seen += clamp((sceneZ((a + b) * 0.5 + ofs[k]) - c1.w) / bias + 0.5, 0.0, 1.0);
    }
    peak *= seen / 5.0; ext = sig * 4.6;
  }
  let along = mix(-ext, sl + ext, q.x); let across = mix(-ext, ext, q.y);
  let px = a0 + dir * along + vec2f(-dir.y, dir.x) * across;
  o.pos = vec4f(px.x * g.res.z * 2.0 - 1.0, 1.0 - px.y * g.res.w * 2.0, 0.5, 1.0);
  o.loc = vec2f(along, across); o.col = vec4f(peak * UNIT, tail); o.prm = vec4f(sl, sig, select(select(0.0, clamp(rp / ms - 1.2, 0.0, 1.0), hard), -1.0, TAPER && tail < 0.99), bias);
  o.z = mix(c0.w, c1.w, clamp(along / max(sl, 1e-3), 0.0, 1.0));
  return o;
}
fn histAt(o: u32, back: f32) -> vec4f {
  let x = clamp(back / 0.3, 0.0, ${(HIST - 1).toFixed(1)} - 0.001); let i = u32(x);
  return mix(D[o + 6u + i], D[o + 7u + i], x - f32(i));
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SV {
  let o = (ii / PER) * STRIDE; let j = ii % PER;
  let A = D[o]; let N = D[o + 1u]; let Dd = D[o + 2u]; let Sd = D[o + 3u]; let J = D[o + 5u];
  let sc = A.w; let t = g.right.w; let seed = u32(Sd.w);
  let n = N.xyz; let d = Dd.xyz; let sd = Sd.xyz;
  var none: SV; none.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  //                                                                                            
  let liftA = D[o + 4u].z;
  var raise = 0.0;
  let cc = g.vp * vec4f(A.xyz, 1.0);
  if (cc.w > 0.05 && liftA > 0.0) {
    let cp = toPx(cc); let zs = sceneZ(cp);
    let hitp = A.xyz * (zs / cc.w); let hh = dot(hitp - A.xyz, n);
    if (zs < cc.w && hh > 0.0 && hh < liftA && cc.w - zs < liftA * 4.0) { raise = hh; }
  }
  let up3 = n * raise;
  let zc = max(dot(A.xyz, g.fwd.xyz), 0.02);
  let ppm = sc / (zc * g.fwd.w) * 1080.0 / g.res.y;   //                            
  let far = 1.0 - smoothstep(4.0, 30.0, ppm);
  if (j < ${SPARKS}u) {
    let slot = i32(floor(t / SLOT)) - i32(j / PER_SLOT); let m = j % PER_SLOT; let key = slot * 64 + i32(m);
    //                                                  
    let act = wr(seed + 11u, slot);
    let dens = J.w * ${S.rate.toFixed(3)} * mix(0.7, 1.0, smoothstep(3.0, 14.0, ppm))${S.distant ? ' * mix(0.35, 1.0, smoothstep(1.5, 6.0, ppm))' : ''};
    let burst = select(0.3 + 0.7 * act, select(0.2, 1.0, act > 0.45), ${S.pulse || 0}.0 > 0.5);
    let count = ${S.cluster.toFixed(1)} * burst * dens;
    let inner = m >= 32u;
    let cov = select(clamp(count - f32(m), 0.0, 1.0), clamp(${((S.dense || 0) * 10).toFixed(1)} * dens * (0.5 + act) - f32(m) + 32.0, 0.0, 1.0), inner);
    if (cov <= 0.0) { return none; }
    let r0 = wr(seed + 20u, key); let r1 = wr(seed + 21u, key); let r2 = wr(seed + 22u, key); let r3 = wr(seed + 23u, key); let r4 = wr(seed + 24u, key);
    let tb = select((f32(slot) + wr(seed + 12u, slot) * 0.7) * SLOT + r0 * r0 * ${S.pulse ? '0.12' : '0.45'} - r4 * 0.04, (f32(slot) + r0) * SLOT, inner);
    let age = t - tb;
    //                                               
    let big = r2 * r2;
    let life = select(1.0, 0.4, inner) * min(mix(${S.life[0].toFixed(2)}, ${S.life[1].toFixed(2)}, 0.6 * big + 0.4 * r3), 1.45);
    if (age < 0.0 || age > life) { return none; }
    let H = histAt(o, age);
    if (H.w < 0.05 + 0.6 * r4) { return none; }
    //                                                                                             
    let era = i32(floor(tb / 1.7));
    let sideSign = select(-1.0, 1.0, wr(seed + 13u, era) > 0.5);
    let cph = (sideSign + 2.0 * (wr(seed + 16u, era) - 0.5) * 0.6) * select(1.0, -0.6, wr(seed + 15u, slot) > 0.8) * (0.9 + 1.6 * wr(seed + 14u, slot));
    let free = wr(seed + 25u, key);
    let ph = select(cph + (r1 + r3 - 1.0) * ${(1.0 - 0.7 * S.group).toFixed(2)}, wr(seed + 26u, key) * 6.2832, free > ${(0.6 + 0.4 * S.group).toFixed(2)} || inner);
    let el = mix(${S.elev[0].toFixed(2)}, ${S.elev[1].toFixed(2)}, pow(wr(seed + 27u, key), 1.6));
    let sp = select(1.0, 0.5, inner) * mix(${S.speed[0].toFixed(1)}, ${S.speed[1].toFixed(1)}, pow(r1, 1.8) * (1.0 - 0.55 * big)) * sc;
    let hor = (d * cos(ph) + sd * sin(ph)) * cos(el) * sp * (1.0 + 0.2 * far);
    let vup = sin(el) * sp * (1.0 + 0.2 * far);
    let org = H.xyz + up3 + n * 0.08 * sc;
    let sh = min(age, ${S.shutter.toFixed(4)} * ${S.photo ? '(0.5 + 1.0 * r0)' : '(0.8 + 0.5 * r0)'} * (1.0 + 0.7 * far));
    var vel = hor + n * vup; var org2 = org;
    //                                                           
    var dim = 1.0;
    let skipper = !inner && wr(seed + 28u, key) < ${S.skip.toFixed(2)};
    var t0a = age - sh; var t1a = age;
    if (skipper) {
      let hit = 0.05 + 0.12 * r3; let drop = 0.08 * sc / hit;
      if (t1a > hit) { org2 = org + hor * hit - n * 0.06 * sc; vel = (hor * 0.55 + sd * (r0 - 0.5) * sp * 0.5) + n * vup * 0.45; t1a -= hit; t0a = max(0.0, t0a - hit); dim = 0.8; }
      else { vel = hor - n * drop; }
    }
    let T = 1050.0 + (1400.0 + ${S.hot.toFixed(1)} + 500.0 * r4) * exp(-age / (life * 0.7));
    let fade = smoothstep(0.0, 0.03, age) * (1.0 - smoothstep(life * 0.55, life, age)) * cov * dim;
    //                                         
    let tum = 0.85 + 0.15 * sin(age * (14.0 + 10.0 * r2) + r0 * 6.0);
    let L = glow(T) * ${S.gain.toFixed(1)} * fade * tum * mix(1.0, 2.2, far)${S.distant ? ' * mix(0.7, 1.0, smoothstep(2.0, 7.0, ppm))' : ''};
    let rad = ${S.size.toFixed(3)} * (0.6 + 1.3 * big) * sc;
    return mote(vi, org2 + vel * t0a, org2 + vel * t1a, rad, L, max(0.25 * sc, liftA * 0.8), 0.4, ${S.photo ? '64.0' : S.taper ? '46.0' : '14.0'}, 0.5);
  }
  let k = j - ${SPARKS}u; let lv = N.w;
  if (lv < 0.003) { return none; }
  let fl = Dd.w;
  let jit = (d * J.x + sd * J.y) * sc;
  let gap = D[o + 4u].w;
  let foot = A.xyz + up3 + n * 0.06 * sc + jit * 0.08;
  //                                                                       
  let cap = min(1.0, 60.0 / max(ppm, 1.0));
  let tip = A.xyz + up3 + (n * gap + d * 0.12) * sc;
${
  S.distant
    ? `  //                                            
  let pin = 1.0 - smoothstep(2.0, 7.0, ppm);
  if (pin > 0.0 && k == 2u) { return mote(vi, foot, foot, 1.0 * sc / ppm, vec3f(0.6, 0.75, 1.0) * 22.0 * lv * pin * (0.85 + 0.2 * fl), max(liftA * 2.0, 12.0 * sc / ppm), 1.0, 4.0, 1.0); }`
    : ''
}
  switch k {
${S.burn ? burnV(S) : ''}    case 0u: { return mote(vi, foot, mix(foot, tip, 0.55 + 0.35 * J.z), ${S.photo ? '0.11' : '0.07'} * sc * cap, ARC * (30.0 + 40.0 * GLARE) * lv * fl, max(0.5 * sc, liftA), 0.9, 40.0, 1.0); }
    case 1u: { return mote(vi, foot, foot, (0.16 + 0.05 * GLARE) * sc * max(cap, 0.6), ARC * (7.0 + 8.0 * GLARE)${S.photo ? ' * 3.0' : ''} * lv * fl, max(0.6 * sc, liftA), 0.8, 4.0, 1.0); }
    case 2u: { let q = foot + (sd * J.y - d * J.x) * 0.3 * sc; return mote(vi, q, mix(foot, tip, 0.8), 0.03 * sc * cap, ARC * 12.0 * lv * J.z * fl, 0.5 * sc, 0.2, 30.0, 0.7); }
    default: { let c = mix(foot, tip, 0.3); return mote(vi, c, c, (0.36 + 0.35 * GLARE) * sc * max(cap, 0.6), mix(ARC, ${S.photo ? 'vec3f(0.5, 0.52, 1.0)' : 'vec3f(0.35, 0.48, 1.0)'}, 0.5) * (0.9 + 2.5 * GLARE)${S.bead2 ? ' * ' + f2(S.bead2.halo) : ''} * lv * (0.6 + 0.4 * fl) * (1.0 + 2.0 * far), max(0.8 * sc, liftA * 1.2), 0.5, 4.0, 1.0); }
  }
}
@fragment fn fs(i: SV) -> @location(0) vec4f {
${S.burn ? BURN_F : ''}  let bias = i.prm.w + 2.0 * i.z * g.fwd.w;
  var vis = clamp((sceneZ(i.pos.xy) - i.z) / bias + 0.5, 0.0, 1.0);
  if (i.col.w > 0.65) { vis = clamp((sceneZ(i.pos.xy) - i.z) / (bias * 3.0) + 1.0, 0.0, 1.0); }
  if (vis <= 0.0) { discard; }
  let sl = i.prm.x; let s = i.prm.y;
  let dx = max(max(-i.loc.x, i.loc.x - sl), 0.0);
  if (i.prm.z < 0.0) { //                           
    let u = clamp(i.loc.x / max(sl, 1.0), 0.0, 1.0);
    let wdt = s * mix(1.0, mix(0.45, 1.0, u), smoothstep(2.0, 8.0, sl));
    let body = exp(-0.5 * (dx * dx + i.loc.y * i.loc.y) / (wdt * wdt)) * mix(1.0, 0.12 + 0.88 * pow(u, 1.3), smoothstep(2.0, 8.0, sl));
    let hd = (i.loc.x - sl);
    let head = exp(-0.5 * (hd * hd + i.loc.y * i.loc.y) / (s * s * 1.3)) * 0.6 * smoothstep(2.0, 8.0, sl);
    let tint = mix(vec3f(1.0), mix(vec3f(0.9, 0.5, 0.25), vec3f(1.0), u), smoothstep(2.0, 8.0, sl));
    return vec4f(safe(i.col.rgb * (tint * body + head * 1.3) * vis), 0.0);
  }
  let q2 = (dx * dx + i.loc.y * i.loc.y) / (s * s);
  let g2 = mix(max(exp(-0.5 * q2) - 0.004, 0.0), 0.9 * exp(-0.12 * q2 * q2) + 0.1 * exp(-0.25 * q2), i.prm.z);
  let tp = mix(i.col.w, 1.0, clamp(i.loc.x / max(sl, 1.0), 0.0, 1.0));
  return vec4f(safe(i.col.rgb * g2 * vis * tp), 0.0);
}

// ---- bead
struct BV { @builtin(position) pos: vec4f, @location(0) a: vec4f, @location(1) b: vec4f, @location(2) nn: vec4f, @location(3) sd: vec4f, @location(4) @interpolate(flat) w: u32, @location(5) p: vec4f, @location(6) sv: vec4f };
//                                                   
@vertex fn bvs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BV {
  let o = ii * STRIDE; let q = corner(vi % 6u); let k = vi / 6u + u32(q.x);
  let e = o + HDR + k * 3u;
  let P = D[e]; let Sd = D[e + 1u]; let N = D[e + 2u];
  let sc = D[o].w; let tz = max(dot(P.xyz, g.fwd.xyz), 0.02); let fp = tz * g.fwd.w;
  let w0 = D[o + 4u].x * sc;
  let lift = D[o + 4u].z;
  let z = tz; let hw = max(w0 * 3.2, fp * 4.0);
  let view = normalize(P.xyz); let along = cross(Sd.xyz, N.xyz);
  let facing = -dot(view, N.xyz);
  let cv = cross(along, view);
  var side = Sd.xyz;
  if (dot(cv, cv) > 1e-6) { side = normalize(cv) * select(-1.0, 1.0, dot(cv, Sd.xyz) >= 0.0); }
  //                                                                                                              
  let y = (q.y * 2.0 - 1.0) * (hw + lift * 1.5);
  var o2: BV;
  let c = P.xyz + side * y;
  o2.pos = g.vp * vec4f(c, 1.0); o2.pos.z = 0.5 * o2.pos.w;
  o2.p = vec4f(c, lift); o2.sv = vec4f(side, y);
  o2.a = vec4f(P.w / w0, 0.0, dot(P.xyz, g.fwd.xyz), Sd.w);
  o2.b = vec4f(fp / w0, N.w, facing, hw / w0);
  o2.nn = vec4f(N.xyz, 0.0); o2.sd = vec4f(Sd.xyz, 0.0); o2.w = o;
  //                                                   
  let rel = (D[o].xyz + D[o + 1u].xyz * 0.5 * sc - P.xyz) / w0;
  o2.nn.w = dot(rel, along); o2.sd.w = dot(rel, Sd.xyz);
  return o2;
}
fn h1(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn n1(x: f32) -> f32 { let i = floor(x); let f = x - i; return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
@fragment fn bfs(i: BV) -> @location(0) vec4f {
  let B = D[i.w + 4u]; let sc = D[i.w].w; let w0 = B.x * sc;
  let n = normalize(i.nn.xyz); let sd = i.sd.xyz; let al = normalize(cross(sd, n));
  let zs = sceneZ(i.pos.xy);
  let hit = i.p.xyz * (zs / dot(i.p.xyz, g.fwd.xyz));
  let off = (hit - (i.p.xyz - i.sv.xyz * i.sv.w)) ;
  let lift = i.p.w;
  //                                                                        
  var s = i.a.x; var y = 0.0;
  let hgt = dot(off, n); let age = max(i.a.w, 0.0);
  let fp = i.b.x; let heat = i.b.y; let facing = i.b.z;
  let slack = lift + max(1.5 * w0, fp * w0 * 3.0);
  //                                                                                              
  let ray = i.p.xyz / dot(i.p.xyz, g.fwd.xyz);
  let ex = g.right.xyz * g.fwd.w; let ey = -g.up.xyz * g.fwd.w;
  let hx2 = (ray + ex * 2.0) * sceneZ(i.pos.xy + vec2f(2, 0)) - hit;
  let hy2 = (ray + ey * 2.0) * sceneZ(i.pos.xy + vec2f(0, 2)) - hit;
  let gn = cross(hx2, hy2); let gl = length(gn);
  let tilt = select(1.0, abs(dot(gn / max(gl, 1e-20), n)), gl > 1e-20 && length(hx2) < w0 * 4.0 + fp * w0 * 20.0 && length(hy2) < w0 * 4.0 + fp * w0 * 20.0);
  var vis = (1.0 - smoothstep(slack * 0.7, slack, abs(hgt))) * smoothstep(-0.1, 0.05, facing) * smoothstep(0.3, 0.55, tilt);
  if (vis <= 0.0 || heat <= 0.0) { discard; }
  y = dot(off, sd) / w0;
  s += clamp(dot(off, al), -2.0 * slack, 2.0 * slack) / w0;
  let seed = fract(D[i.w + 3u].w * 0.0137) * 90.0;
  let over = max(max(s - B.y / w0, -s), 0.0);
  let detail = 1.0 - smoothstep(0.15, 0.6, fp);
  let wob = (n1(s * 0.8 + seed + sign(y) * 31.0) - 0.5) * 0.25 * detail + (n1(s * 0.21 + seed + 9.0) - 0.5) * 0.25 * detail;
  let aa = max(fp, 0.02);
  let swell = 1.0 + 0.18 * exp(-age * 3.0);
  let wd = max(swell + wob, aa * 0.9);
  let cover = (swell + wob) / wd;
  let r = length(vec2f(over * 0.9, y));

  let body = (1.0 - smoothstep(wd - aa - 0.15, wd + aa * 0.6, r));
  let yy = clamp(y / wd, -1.0, 1.0);
  //                                                       
  let period = 0.7;
  let ph = (s - yy * yy * 1.5 + wob * 2.0 + 0.5 * n1(s * 0.7 + seed)) / period;
  let fr = fract(ph);
  let rip = (smoothstep(0.0, 0.25, fr) - fr) * 1.6 * (0.5 + n1(s * 1.3 + seed + 3.0)) * (1.0 - smoothstep(0.12, 0.4, fp));
  //                                                                             
  let cool = 1.0 / (1.0 + age / ${S.cool.toFixed(2)});
  let c3 = cool * cool;
  let edge = 0.22 * yy * yy * yy * yy + 0.1 * yy * yy + 0.05 * rip;
  let grain = ((n1(s * 2.3 + y * 1.5 + seed) - 0.5) * 60.0 + (n1(s * 0.17 + seed + 5.0) - 0.5) * 110.0) * (0.4 + 0.6 * detail);
  //                                                                                     
  let soak = pow(1.0 / (1.0 + age / (${S.cool.toFixed(2)} * 1.25)), 1.1);
  let T = 850.0 + (${S.glare ? '1120.0' : '1250.0'} * pow(soak, 1.25) + ${S.glare ? '500.0' : '600.0'} * exp(-age * ${S.glare ? '5.0' : '2.6'})) * (1.0 - edge) * (0.65 + 0.35 * heat) + grain * (1.0 - exp(-age * 3.0));
  let molten = smoothstep(1700.0, 1900.0, T);
  let N2 = normalize(n + sd * yy * 0.9 + al * rip * 0.3 * (1.0 - molten) + al * clamp(over, 0.0, 1.0) * sign(s - 0.5 * B.y / w0));
  //                                                                                     
  let zw0 = max(3.0, aa * 2.0);
  let zone = exp(-r * r / (zw0 * zw0 * 0.45)) * (3.0 / zw0) * (1.0 - smoothstep(i.b.w * 0.6, i.b.w, r));
  let toArc = al * i.nn.w + sd * (i.sd.w - y) + n * (0.5 / B.x);
  let la = length(toArc); let La = toArc / max(la, 1e-3);
  let lv = D[i.w + 1u].w;
  let dl = max(dot(N2, g.sun.xyz), 0.0);
  let metal = vec3f(0.20, 0.19, 0.19);
  var lit = metal * (env(N2) * 1.8 + g.sunc.rgb * dl * 0.18 * g.sun.w + (vec3f(0.10, 0.10, 0.11) * (0.6 + 0.8 * (1.0 - abs(yy + 0.3))) * UNIT));
  let near = (B.x * 2.5) / (0.5 + la * B.x * B.x * 0.4 + la * 0.5 * B.x);
  let Vv = -normalize(i.p.xyz);
  let spec = pow(max(dot(N2, normalize(La + Vv)), 0.0), 24.0) + 0.6 * pow(max(dot(N2, normalize(g.sun.xyz + Vv)), 0.0), 30.0) * g.sun.w * dl;
  lit += ARC * lv * min(near * near, 3.0) * max(dot(N2, La), 0.0) * 0.12 * UNIT + ARC * spec * (0.25 + 2.0 * lv * min(near * near, 1.5)) * UNIT;
  //                                     
  let temper = mix(vec3f(0.30, 0.19, 0.08), vec3f(0.10, 0.12, 0.26), smoothstep(2.2, 1.2, r));
  let e0 = glow(T); let el0 = dot(e0, vec3f(0.3, 0.6, 0.1));
  let emit = e0 * 3.0 / sqrt(max(el0, 0.12) + 0.3) * 1.1;
  let halo = glow(800.0 + 1100.0 * soak * (0.7 + 0.3 * heat) * (1.0 - 0.3 * clamp(r / zw0, 0.0, 1.0))) * 0.9;
  let far = clamp(fp * 0.8, 0.0, 2.0);
  let aB = body * cover * heat;
  let aZ = zone * 0.35 * heat;
  let col = (lit * aB + emit * UNIT * aB * (1.0 + far * 1.5)) + (halo * UNIT * zone * heat + temper * env(n) * 0.3 * aZ);
  let alpha = clamp(aB * 0.85 + aZ * (1.0 - aB), 0.0, 1.0);
  return vec4f(safe(col * vis), alpha * vis);
}
`;

function build(w, i, opts, D, S) {
  //
  if (w.seam && !Array.isArray(w.seam)) {
    const lvl = w.seam.level ?? w.level ?? 1,
      P = w.seam,
      t0 = P.t0 ?? 0,
      t1 = Math.max(t0 + 0.05, P.t1 ?? D),
      rp = Math.max(0.1, P.ramp ?? 0.2);
    w = {
      ...w,
      seam: P.points || [P.a, P.b],
      progress: w.progress ?? ((t) => clamp((t - t0) / (t1 - t0), 0, 1)),
      intensity: w.intensity ?? ((t) => sstep(t0, t0 + rp, t) * (1 - sstep(t1 - rp, t1, t)) * lvl),
      window: w.window || [t0 - 0.3, t1 + 0.3],
      ease: w.ease ?? 0.1,
    };
  }
  let seam = (w.seam || [w.a, w.b]).filter(Boolean).map((p) => [+p[0], +p[1], +p[2]]);
  if (seam.length === 1) seam = [seam[0], seam[0]];
  const scale = w.scale > 0 ? +w.scale : 1;
  let n = norm(w.normal || [0, 1, 0]);
  const first = norm(
    sub(seam[seam.length - 1], seam[0]),
    w.direction ? norm(w.direction) : norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
  );
  const B2 = S.bead2;
  const lead = Math.max(
    0,
    w.lead ?? (B2 ? ((t) => (t > 1.5 * scale ? t : 0))(Math.min(w.trail || 0, B2.trail * scale)) : 0),
  );
  const cum = [0];
  for (let k = 1; k < seam.length; k++) cum.push(cum[k - 1] + len(sub(seam[k], seam[k - 1])));
  const L = cum[cum.length - 1];
  //
  const at = (s) => {
    //
    if (L < 1e-6) return { p: madd(seam[0], first, s), d: first };
    let k = 1;
    while (k < cum.length - 1 && cum[k] < s) k++;
    const sl = Math.max(1e-9, cum[k] - cum[k - 1]),
      d = norm(sub(seam[k], seam[k - 1]), first);
    return {
      p: madd(seam[k - 1], d, clamp(w.glide ? s - cum[k - 1] : s, k === 1 ? -1e9 : 0, k === cum.length - 1 ? 1e9 : sl)),
      d,
    };
  };
  const seed = hashU((strHash(w.id ?? i) ^ ((opts.seed ?? 1) * 31337)) + i) & 0x7ffff;
  const prog = channel(w.progress, 0),
    hasProg = w.progress != null;
  const pr = hasProg && L > 1e-6 ? prog : w.progress != null ? prog : (t) => clamp(t / D, 0, 1);
  const raw = w.intensity,
    steady = raw == null || typeof raw === 'number';
  const T0 = w.window ? w.window[0] : 0,
    SPAN = w.window ? Math.max(0.5, w.window[1] - w.window[0]) : D;
  const on0 = steady ? channel(raw, 1) : eased(raw, SPAN, w.ease ?? 0.2, 60, T0);
  const on = w.window && !steady ? (t) => (t < T0 || t > T0 + SPAN ? 0 : on0(t)) : on0;
  //
  const hz = 30,
    N = Math.ceil(SPAN * hz) + 2,
    tab = new Float32Array(N),
    heatT = new Float32Array(N);
  let mx = -1;
  for (let k = 0; k < N; k++) {
    const tt = T0 + k / hz;
    mx = Math.max(mx, clamp(pr(tt), 0, 1) * L);
    tab[k] = mx;
    heatT[k] = clamp(on(tt), 0, 1);
  }
  const W = {
    id: w.id ?? 'weld' + i,
    w,
    scale,
    n,
    at,
    L,
    lead,
    seed,
    pr: (t) => clamp(pr(t), 0, 1) * L,
    on: (t) => clamp(on(t), 0, 1),
    frame: w.frame,
  };
  let k0 = 0;
  while (k0 < N && heatT[k0] < 0.3) k0++;
  W.start = T0 + k0 / hz; //
  const cont = heatT[0] >= 0.3; //
  W.start0 = tab[Math.min(k0, N - 1)];
  W.began = cont && L > 1e-6 ? -1e9 : W.start;
  W.cont = cont;
  //
  const lastOn = new Float32Array(N);
  let lo_ = cont ? 0 : -1e9;
  for (let k = 0; k < N; k++) {
    if (heatT[k] >= 0.3) lo_ = T0 + k / hz;
    lastOn[k] = lo_;
  }
  W.lastOn = (t) => {
    if (t <= T0) return cont ? t : -1e9;
    const x = (t - T0) * hz,
      k = Math.min(N - 1, Math.floor(x));
    return heatT[k] >= 0.3 && (k < N - 1 || !w.window) ? t : lastOn[k];
  };
  let k1 = N - 1;
  while (k1 > 0 && heatT[k1] < 0.05) k1--;
  //
  const pk = new Float32Array(N);
  let pm = cont ? 1 : 0;
  for (let k = 0; k < N; k++) {
    pm = Math.max(pm, heatT[k]);
    pk[k] = pm;
  }
  W.peak = (t) => {
    if (cont) return 1;
    if (t < T0) return 0;
    const k = Math.min(N - 1, Math.floor((t - T0) * hz));
    return clamp(Math.max(pk[k], on(t)), 0, 1);
  };
  W.end = w.until ?? (w.hold != null ? T0 + k1 / hz + w.hold : 1e9);
  W.visible = w.visible;
  const sp = w.leadSpeed || Math.max(L / SPAN, 0.25 * scale);
  W.s0 = Math.max(-lead, cont ? -lead : lead > 0 ? -lead : W.start0);
  if (cont && !lead) W.s0 = 0;
  W.laid = (s) => {
    //
    if (s < tab[0] - 1e-6 || (s <= tab[0] + 1e-6 && cont)) {
      if (lead > 0 || cont) return [T0 + (s - tab[0]) / sp, 1];
    }
    if (s < tab[Math.min(k0, N - 1)] - 1e-6) return [T0 + (s - tab[Math.min(k0, N - 1)]) / sp, lead > 0 ? 1 : 0];
    let lo = 0,
      hi = N - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (tab[m] <= s) lo = m;
      else hi = m;
    }
    if (!cont && lo < k0) lo = Math.min(k0, N - 1);
    //
    const f = s > tab[lo] && tab[hi] > tab[lo] ? (s - tab[lo]) / (tab[hi] - tab[lo]) : 0;
    return [
      T0 + (lo + clamp(f, 0, 1)) / hz,
      Math.min(1, 2 * Math.max(heatT[lo], heatT[Math.min(N - 1, lo + 1)], heatT[Math.max(0, lo - 1)])),
    ];
  };
  W.max = (t) => tab[clamp(Math.ceil((t - T0) * hz), 0, N - 1)];
  if (B2) {
    //
    const v = Math.max(L / SPAN, 0.2 * scale);
    W.pace = Math.max(v, B2.run * scale);
    W.trail = lead > 0;
  }
  W.bw = w.beadWidth ? w.beadWidth / 2 / scale : S.bead;
  W.rate = (w.spatter ?? 1) * (0.8 + 0.4 * wr(seed, 999));
  return W;
}

export async function createWeld(device, opts = {}) {
  const list = (opts.welds || []).filter((w) => w && (w.seam?.length || w.seam?.a || w.seam?.points || w.a));
  if (!list.length) return null;
  const S = {
    ...(STYLES[typeof opts.style === 'string' ? opts.style : ''] || STYLES[DEFAULT_STYLE]),
    ...(opts.tune || {}),
    ...(globalThis.__cfg?.weldTune || {}),
  };
  if (S.bead2) S.bead2 = { ...S.bead2, ...(globalThis.__cfg?.beadTune || {}) };
  const unit = opts.unit ?? 1,
    D = Math.max(1, opts.duration || 10),
    MAXW = Math.min(list.length, opts.max || 48);
  const welds = list.map((w, i) => build(w, i, opts, D, S));
  const fumeAll = list.some((w) => w.fumeAll);
  if (fumeAll) for (const W of welds) W.w = { ...W.w, fume: W.w.fume ?? true };
  const world = (W, t) => {
    if (!W.frame) return { P: (p) => p, V: (v) => v, ok: true };
    const f = W.frame(t);
    if (!f) return { ok: false };
    return {
      ok: true,
      P: (p) => {
        const r = qrot(f.q, p);
        return [r[0] + f.pos[0], r[1] + f.pos[1], r[2] + f.pos[2]];
      },
      V: (v) => qrot(f.q, v),
    };
  };
  //
  //
  if (S.close)
    for (const W of welds) {
      if (W.w.closeLook === true) W.w.distant = false;
      else if (W.w.closeLook === false) W.w.distant = true;
    }
  const CL =
    S.close && (opts.shared || welds.some((W) => !W.w.distant))
      ? { ...S.close, ...(globalThis.__cfg?.closeTune || {}) }
      : null;
  const code = CL ? closeShader(wg(S, unit), CL, SPARKS) : wg(S, unit),
    mod = device.createShaderModule({ code, label: 'weld' });
  const vis = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: vis, buffer: {} },
      { binding: 1, visibility: vis, texture: { sampleType: 'unfilterable-float' } },
      { binding: 2, visibility: vis, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: vis, texture: {} },
      { binding: 4, visibility: vis, sampler: {} },
    ],
  });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const blend = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  };
  const pipe = (v, f) =>
    device.createRenderPipelineAsync({
      layout,
      vertex: { module: mod, entryPoint: v },
      fragment: { module: mod, entryPoint: f, targets: [{ format: 'rgba16float', blend }] },
    });
  let pS, pB;
  await (opts.settle || Promise.resolve)(
    Promise.all([pipe('vs', 'fs'), pipe('bvs', 'bfs')]).then((a) => {
      [pS, pB] = a;
    }),
  );
  const gdata = new Float32Array(40),
    data = new Float32Array(MAXW * STRIDE * 4);
  const ub = device.createBuffer({ size: 160, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const db = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const fb = device.createTexture({ size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
  const smp = device.createSampler({ addressModeU: 'repeat', magFilter: 'linear', minFilter: 'linear' });
  let cache = {};
  function encode(enc, f) {
    if (!f.hdr || !f.depth) return;
    const Wd = f.width || f.hdr.width,
      Ht = f.height || f.hdr.height,
      t = +f.t || 0,
      cam = f.camPos,
      vp = f.viewProj;
    const pa = (2 * f.tanHalfY) / Ht;
    let nw = 0;
    for (const W of welds) {
      if (nw >= MAXW) break;
      if (t > W.end || (W.visible && !W.visible(t)) || (t < W.began - 0.2 && !(W.lead > 0))) continue;
      const keep = 1 - sstep(W.end - 1.5, W.end, t);
      const F = world(W, t);
      if (!F.ok) continue;
      const sc = W.scale,
        s = W.pr(t),
        h = W.at(s),
        head = F.P(h.p),
        rel = sub(head, cam);
      const z = dot(rel, f.fwd),
        reach = 30 * sc + W.L;
      if (z < -reach) continue;
      if (
        z > reach &&
        (Math.abs(dot(rel, f.right)) > (z * f.tanHalfY * Wd) / Ht + reach ||
          Math.abs(dot(rel, f.up)) > z * f.tanHalfY + reach)
      )
        continue;
      const n = F.V(W.n),
        d0 = F.V(h.d),
        side = norm(cross(n, d0), [1, 0, 0]),
        d = cross(side, n);
      const lift =
        W.w.lift ?? Math.max((opts.lift ?? 0.4) * sc, (opts.relief ?? 0) * Math.min(Math.max(z, 0), 400 * sc));
      const lv = W.on(t),
        sd = W.seed,
        o = nw * STRIDE * 4;
      const fl = 0.4 + 0.85 * clamp(beadFlicker(sd, t), 0, 1.4);
      const live = t >= W.began - 0.1 || lv > 0,
        smax = Math.max(W.pr(t), W.max(t - 1 / 30)),
        s0 = W.s0,
        span = Math.max(0, smax - s0);
      const ever = live || W.lead > 0;
      data.set(
        [
          ...rel,
          sc,
          ...n,
          lv,
          ...d,
          fl,
          ...side,
          sd,
          W.bw,
          W.trail
            ? -(
                Math.min(4000, Math.ceil((span / (W.bw * sc)) * 4)) * 4096 +
                Math.min(4095, Math.round((W.lead / (W.bw * sc)) * 4))
              )
            : span,
          lift,
          W.w.gap ?? 0.7,
          vn(sd + 40, t * 13) * 2 - 1,
          vn(sd + 41, t * 11) * 2 - 1,
          vn(sd + 42, t * 9),
          CL && !W.w.distant ? (W.w.fume ? 2000 : CLOSE_MARK) + Math.min(W.rate, 10) : W.rate,
        ],
        o,
      );
      let any = lv > 0;
      for (let k = 0; k < HIST; k++) {
        const tb = t - k * 0.3,
          Fb = k && W.frame ? world(W, tb) : F,
          lvb = Fb.ok ? W.on(tb) : 0;
        any ||= lvb > 0;
        data.set([...sub((Fb.ok ? Fb : F).P(W.at(W.pr(tb)).p), cam), lvb], o + 24 + k * 4);
      }
      const w0 = W.bw * sc,
        fp = Math.max(z, 0.1) * pa,
        pad = Math.max(w0 * 3.2, fp * (S.bead2 ? 5 : 4)) + lift * (S.bead2 ? 1.5 : 1);
      //
      const idle = W.trail && t < W.start ? 60 : t < W.start ? 0 : Math.max(0, t - W.lastOn(t)),
        pres = sstep(0, 0.9, W.peak(t));
      for (let k = 0; k <= BSEG; k++) {
        const u = clamp((k - 1) / (BSEG - 2), 0, 1);
        //
        const uu = u * (1.5 - 0.5 * u),
          ext = k === 0 ? -pad : k === BSEG ? pad : 0;
        const ss = s0 + uu * span,
          q = W.at(ss + ext),
          sq = norm(cross(n, F.V(q.d)), side);
        let [tl, heat] = W.laid(ss);
        //
        if (W.w.leadSpeed && W.lead > 0) tl = Math.min(t, W.lastOn(t)) - Math.max(0, smax - ss) / W.w.leadSpeed;
        let age = Math.max(0, t - Math.min(tl, t));
        if (S.bead2) {
          const off = Math.max(0, t - W.lastOn(t)),
            behind = Math.max(0, smax - ss) / W.pace;
          //
          const chill =
            !W.cont && W.trail && t < W.start + 2
              ? (1 - sstep(0, 2, t - W.start)) * 8 * sstep(0, 1.5 * sc, W.start0 + w0 - ss)
              : 0;
          const prior = W.trail && !W.cont ? Math.max(0, W.start0 - ss) / W.pace : 0;
          const eff = behind + 0.6 * prior + off * 1.5 + chill;
          if (!W.w.leadSpeed) age = eff;
        }
        //
        const near = 1 - sstep(0.5 * w0, (S.bead2 ? 1.6 : S.glare ? 2.5 : 5) * w0, Math.abs(ss - s));
        const pooled = idle;
        if (pooled < age)
          age = Math.exp(Math.log(age + 0.05) + (Math.log(pooled + 0.05) - Math.log(age + 0.05)) * near) - 0.05;
        if (ss >= smax - 1e-4) heat = Math.max(heat, ever && t >= W.began ? 1 : 0);
        heat = Math.max(heat * (ever ? 1 : 0), near * lv);
        if (!ever) heat = 0;
        if (W.lead <= 0 && !W.cont)
          heat = (ever ? Math.min(1, Math.max(heat, ss - s0 < w0 || smax - ss < w0 ? 1 : 0)) : 1) * pres;
        data.set([...sub(F.P(q.p), cam), ss - s0 + ext, ...sq, age, ...n, heat * keep], o + (HDR + k * 3) * 4);
      }
      if (!any && !ever) continue;
      nw++;
    }
    if (!nw) return;
    gdata.set(vp, 0);
    gdata.set(
      [
        ...f.right,
        t,
        ...f.up,
        0,
        ...f.fwd,
        pa,
        Wd,
        Ht,
        1 / Wd,
        1 / Ht,
        ...(f.sunDir || [0, 1, 0]),
        0.6,
        ...(f.sunColor || [0, 0, 0]),
        0,
      ],
      16,
    );
    device.queue.writeBuffer(ub, 0, gdata);
    device.queue.writeBuffer(db, 0, data, 0, nw * STRIDE * 4);
    const env = f.envTex || fb;
    if (cache.hdr !== f.hdr || cache.depth !== f.depth || cache.env !== env) {
      const v = (x) =>
        x.createView({ dimension: '2d', baseMipLevel: 0, mipLevelCount: 1, baseArrayLayer: 0, arrayLayerCount: 1 });
      cache = {
        hdr: f.hdr,
        depth: f.depth,
        env,
        view: v(f.hdr),
        bg: device.createBindGroup({
          layout: bgl,
          entries: [
            { binding: 0, resource: { buffer: ub } },
            { binding: 1, resource: v(f.depth) },
            { binding: 2, resource: { buffer: db } },
            { binding: 3, resource: env.createView() },
            { binding: 4, resource: smp },
          ],
        }),
      };
    }
    const p = enc.beginRenderPass({
      label: 'weld',
      colorAttachments: [{ view: cache.view, loadOp: 'load', storeOp: 'store' }],
    });
    p.setBindGroup(0, cache.bg);
    p.setPipeline(pB);
    p.draw(6 * BSEG, nw);
    p.setPipeline(pS);
    p.draw(6, nw * (SPARKS + arcsOf(S)));
    p.end();
  }
  function lights(t) {
    t = +t || 0;
    const out = [];
    for (const W of welds) {
      if (t > W.end || t < W.began - 0.2 || (W.visible && !W.visible(t))) continue;
      const F = world(W, t);
      if (!F.ok) continue;
      const lv = W.on(t),
        sc = W.scale,
        g = (W.w.light ?? 1) * unit,
        s = W.pr(t),
        h = F.P(W.at(s).p),
        n = F.V(W.n);
      const base = S.light * sc * sc * g;
      //
      //
      if (
        t >= W.began &&
        (W.L > 4 * sc || (S.warm && W.L - W.s0 > 4 * sc)) &&
        opts.warm !== false &&
        !(S.distant && W.w.distant)
      ) {
        const sm = W.max(t),
          back = Math.max(
            W.s0,
            sm -
              (S.glare
                ? clamp(S.bead2 ? 1.5 * S.cool * W.pace : sm - W.max(t - 1.5 * S.cool), 4 * sc, 14 * sc)
                : 8 * sc),
          );
        if (sm - back > bmin(W)) {
          const k = Math.exp(-Math.max(0, t - W.lastOn(t)) / S.cool) * sstep(bmin(W), 4 * sc, sm - back);
          const I =
            (S.glare ? 5 : 7) *
            (S.warm ?? 1) *
            sc *
            sc *
            g *
            (W.w.warm ?? 1) *
            k *
            (0.4 + 0.6 * sstep(0, 6 * sc, sm - back));
          if (k > 0.03)
            out.push({
              id: W.id + '.bead',
              kind: 'weld',
              pos: madd(F.P(W.at(back).p), n, 0.9 * sc),
              end: madd(F.P(W.at(sm).p), n, 0.9 * sc),
              color: [I, 0.38 * I, 0.1 * I],
              radius: 1.0 * sc,
              range: (S.bead2 ? 14 : 30) * sc,
              priority: 0.05 * base,
            });
        }
      }
      if (lv > 0.002) {
        const pin = S.distant && W.w.distant,
          I = base * lv * (1 + S.flick * slowSwing(W.seed, t)) * (pin ? 0.6 : 1);
        out.push({
          id: W.id,
          kind: 'weld',
          pos: madd(h, n, (W.w.lightHeight ?? S.height ?? (S.glare ? 1.2 : 1.8)) * sc),
          color: (pin ? [0.7, 0.8, 1] : S.arc).map((c) => c * I),
          radius: (opts.lightRadius ?? (S.glare ? 1.1 : 1.6)) * sc,
          range: S.reach ? S.reach * sc : Math.sqrt((S.light * (W.w.light ?? 1) * sc * sc) / 0.006),
          priority: base * (0.6 + 0.4 * lv),
        });
        if (CL && !W.w.distant)
          closeLight(
            out[out.length - 1],
            CL,
            h,
            base * lv * (1 + CL.flick * slowSwing(W.seed, t)),
            W.w.light ?? 1,
            W.w.lightHeight != null,
          );
      }
    }
    const cap = opts.maxLights || 24;
    if (out.length > cap) {
      out.sort((a, b) => b.priority - a.priority);
      out.length = cap;
    }
    return out;
  }
  return {
    encode,
    lights,
    dispose() {
      ub.destroy();
      db.destroy();
      fb.destroy();
      cache = {};
    },
  };
}
