import { ZF, HALF } from './shape.js';

const f = (v) => (+v).toFixed(5);

export const HIDE = {
  belly: 0.75,
  warm: 0.16,
  aft: 0.8,
  rear: 0.86,
  margin: 1.0,
  smoke: 0.12,
  mottle: 0.4,
  gillW: 0.16,
  gillDepth: 0.014,
  flesh: 1.0,
};

export const TINT = (() => {
  const t = [2 ** (0.62 * HIDE.warm), 1, 2 ** (-0.78 * HIDE.warm)],
    l = 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2];
  return `vec3f(${t.map((v) => f(v / l)).join(', ')})`;
})();
const K = (k) => f(HIDE[k]);
export const PITCH = 0.094;

export function rng(seed) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  const q = () => r() / 4294967296;
  q.u = (a0, b0) => a0 + (b0 - a0) * q();
  return q;
}
const SLITS = [
  [0.18, 0.447, 0.443, 0.405],
  [0.162, 0.353, 0.444, 0.288],
  [0.144, 0.26, 0.418, 0.176],
  [0.126, 0.166, 0.367, 0.074],
  [0.108, 0.076, 0.294, -0.01],
];
const BOW = [0.03, 0.035, 0.04, 0.04, 0.04];
const GAINS = [
  [0.84, 0.95, 1.0, 0.96, 1.0],
  [0.94, 0.82, 0.93, 1.0, 0.97],
];
export const ANIMALS = [{ seed: 11 }, { seed: 29 }];

export function gillLayout(seed) {
  const r = rng(seed * 7 + 3),
    out = [];
  for (let side = 0; side < 2; side++) {
    const gaper = r() < 0.6 ? 4 : 3,
      G = GAINS[(side + (seed & 1)) & 1];
    SLITS.forEach(([xi, zi, xo, zo], i) => {
      const len = Math.hypot(xo - xi, zo - zi),
        k = r.u(0.96, 1.04);
      const x0 = xi + r.u(0, 0.008);
      const w = Math.min(0.17, Math.max(0.13, HIDE.gillW * (i === gaper ? 1.1 : r.u(0.9, 1.06)))) * PITCH;
      out.push([
        x0,
        zi,
        x0 + (xo - xi) * k,
        zi + (zo - zi) * k,
        BOW[i] * len,
        Math.min(1, G[i] * r.u(0.97, 1.03)),
        w,
        r.u(0.4, 0.7),
      ]);
    });
  }
  return out;
}

export function hideData(idx) {
  const A = ANIMALS[idx],
    g = gillLayout(A.seed),
    out = [];
  for (let i = 0; i < 10; i++) out.push(...g[i].slice(0, 4));
  for (let i = 0; i < 10; i++) out.push(...g[i].slice(4));
  return { data: new Float32Array(out), seed: A.seed * 0.37 };
}

export const NOISE_WGSL = `
fn hHash(p: vec2f) -> f32 { var p3 = fract(vec3f(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
fn hN(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hHash(i), hHash(i + vec2f(1, 0)), u.x), mix(hHash(i + vec2f(0, 1)), hHash(i + vec2f(1, 1)), u.x), u.y);
}
fn hFbm(p: vec2f, n: i32) -> f32 {
  var s = 0.0; var a = 0.5; var q = p; var t = 0.0;
  for (var i = 0; i < min(n, 6); i++) { s += a * hN(q); t += a; q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 11.7; a *= 0.5; }
  return s / t;
}
fn gs(v: f32, w: f32) -> f32 { let e = v / w; return exp(-e * e); }
fn g2(p: vec2f, c: vec2f, r: vec2f) -> f32 { let e = (p - c) / r; return exp(-dot(e, e)); }
fn hSeg(p: vec2f, a: vec2f, b: vec2f) -> vec2f { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return vec2f(length(pa - ba * h), h); }
`;

export const GILL_WGSL = `
const GP = ${f(PITCH)};
//
fn gRamp(x: f32, w: f32) -> f32 { let t = clamp(x + 0.5 * w, 0.0, w); return 0.5 * t * t / w + max(x - 0.5 * w, 0.0); }
//
fn gInt(x: f32, W: f32, a: f32, b: f32) -> f32 { return gRamp(x, a) - gRamp(x - W, b); }
//
//
struct Gill { open: f32, vis: f32, hz: f32, tilt: f32 };
//
fn gillAt(p: vec2f, fp: f32, par: f32) -> Gill {
  var r = Gill(0.0, 1.0, 0.0, 0.0);
  let q = vec2f(abs(p.x), p.y);
  if (q.x > 0.62 || q.x < 0.04 || q.y > 0.62 || q.y < -0.16) { return r; }
  let base = select(5, 0, p.x >= 0.0);
  let fw = clamp(fp, 0.0015, 0.08);
  for (var i = 0; i < 5; i++) {
    let A = gillA(base + i); let B = gillB(base + i);
    let len = A.z - A.x;
    let h = (q.x - A.x) / len;
    if (h < -0.2 || h > 1.2) { continue; }
    let hc = clamp(h, 0.0, 1.0);
    let arc = -B.x * 4.0 * hc * (1.0 - hc);
    //
    let hook = 0.006 * (exp(-hc * 14.0) + 0.7 * exp(-(1.0 - hc) * 14.0));
    let d = mix(A.y, A.w, hc) + arc + hook - q.y;
    if (d < -0.1 - fw || d > 0.12 + fw) { continue; }
    let lens = pow(max(sin(3.14159 * hc), 0.0), 0.4);
    let e = (hc - B.w) / 0.35;
    let ends = smoothstep(-0.02, 0.06 + fw * 2.0, h) * (1.0 - smoothstep(0.94 - fw * 2.0, 1.02, h));
    let dep = ${K('gillDepth')} * lens * B.y;
    //
    let W = B.z * lens * (0.94 + 0.08 * exp(-e * e)) * (1.0 + 0.2 * clamp(par, -0.6, 1.0));
    let dd = d + clamp(par, -1.5, 1.5) * 0.004 * lens;
    let a = min(0.0045, W * 0.6 + 0.0005); let b = min(0.0125, W * 1.3 + 0.0005);
    let o = clamp((gInt(dd + 0.5 * fw, W, a, b) - gInt(dd - 0.5 * fw, W, a, b)) / fw, 0.0, 1.0) * ends * B.y;
    r.open = max(r.open, o);
    //
    let px = max(dd - 0.3 * W, 0.0) + 0.3 * fw;
    let wall = smoothstep(-0.002 - 0.5 * fw, 0.002 + 0.5 * fw, dd);
    let climb = 1.0 - smoothstep(0.0, 0.75 * GP, dd);
    let hh = dep * climb;
    let hz = hh / sqrt(hh * hh + px * px) * wall * ends;
    r.hz = max(r.hz, hz);
    r.vis = min(r.vis, 1.0 - 0.5 * (1.0 - px / sqrt(hh * hh + px * px)) * wall * ends * (1.0 - o));
    //
    let hx = (h - 0.52) / 0.6;
    let panel = pow(clamp(1.0 - hx * hx, 0.0, 1.0), 1.0);
    let soft = 1.0 / (1.0 + fw * 60.0);
    r.tilt += panel * B.y * soft * (0.45 * wall * climb * climb - 0.12 * (1.0 - wall) * smoothstep(-0.8 * GP, 0.0, dd) * select(1.0, 0.4, i == 0));
  }
  return r;
}
`;

export const gillTable = () => {
  const T = [0, 1].flatMap((i) => Array.from(hideData(i).data)),
    rows = [];
  for (let i = 0; i < T.length; i += 4)
    rows.push(
      `vec4f(${T.slice(i, i + 4)
        .map(f)
        .join(', ')})`,
    );
  return (
    `const GT: array<vec4f, 40> = array<vec4f, 40>(${rows.join(', ')});
fn gillA(i: i32) -> vec4f { return GT[i + 20 * i32(mu.pad[0].x + 0.5)]; }
fn gillB(i: i32) -> vec4f { return GT[i + 10 + 20 * i32(mu.pad[0].x + 0.5)]; }
` + GILL_WGSL
  );
};

export const SCULPT_WGSL = `
//
fn fleshAt(p: vec2f, seed: f32) -> f32 {
  let ax = abs(p.x);
  let q = vec2f(ax, p.y);
  let pl = planAt(p.x);
  let ch = max(pl.x - pl.y, 0.03);
  let c = clamp((pl.x - p.y) / ch, 0.0, 1.0);
  let edge = smoothstep(0.0, 0.06, min(pl.x - p.y, p.y - pl.y));
  var h = 0.0;
  //
  h += 0.006 * g2(q, vec2f(0.06, 0.36), vec2f(0.05, 0.22));
  h -= 0.005 * gs(ax, 0.04) * gs(p.y - 0.33, 0.25);
  //
  h -= 0.010 * g2(q, vec2f(0.0, -0.60), vec2f(0.018, 0.05));
  h += 0.010 * g2(q, vec2f(0.09, -0.54), vec2f(0.07, 0.06));
  //
  let wing = smoothstep(0.35, 0.65, ax);
  let rr = vec2f(ax - 0.25, p.y - 0.12);
  let ang = atan2(rr.y, rr.x); let rad = length(rr);
  let wob = (hN(vec2f(rad * 4.0, seed + sign(p.x) * 3.0)) - 0.5) * 0.08;
  let fade = wing * (1.0 - smoothstep(0.7, 1.4, rad)) * smoothstep(0.08, 0.25, c) * (1.0 - smoothstep(0.7, 0.95, c));
  let vary = 0.5 + hN(vec2f(ang * 5.0, rad * 3.0 + seed));
  h += sin((ang + wob) * 9.0 + seed) * 0.003 * fade * vary;
  h += (hFbm(p * 3.0 + seed, 2) - 0.5) * 0.004 * (1.0 - 0.5 * wing);
  h += (hFbm(p * 14.0 + seed * 2.0, 2) - 0.5) * 0.001;
  return h * edge;
}
`;

export const HIDE_WGSL =
  NOISE_WGSL +
  GILL_WGSL +
  SCULPT_WGSL +
  `
struct Hide { albedo: vec3f, slope: vec2f, cav: f32, spot: f32 };
fn spotAt(c: vec2i, o: u32) -> f32 { let q = vec2i(clamp(c.x, 0, 2047), clamp(c.y, 1024, 2047)); return hideByte(u32(q.y * 2048 + q.x) + o); }

fn hideAt(p: vec2f, tx: vec2i, sd: f32) -> Hide {
  let ax = abs(p.x);
  let pl = planAt(p.x);
  let ch = max(pl.x - pl.y, 0.02);
  let cc = clamp((pl.x - p.y) / ch, 0.0, 1.0);
  let q = p + vec2f(sd * 3.1, sd * 1.7);
  //
  var spot = 0.0;
  if (ax < 1.1 && p.y < 0.65 && p.y > -0.85) {
    let sp0 = spotAt(tx, 0u);
    if (sp0 > 0.004) {
      let Gl = gillAt(p, 0.002, 0.0);
      spot = sp0 * (0.5 + 0.5 * spotAt(tx, 4194304u)) * (1.0 - clamp(Gl.open * 2.0 + Gl.hz, 0.0, 1.0));
    }
  }
  let wn = hFbm(q * 4.0, 4) - 0.5;
  let wn2 = hFbm(q * 14.0 + 3.0, 3) - 0.5;
  let s = ax / ${f(HALF)};
  let A = ${f(ZF)} - p.y;
  //
  let aft = mix(1.0, ${K('aft')}, smoothstep(0.4, 1.15, A + 0.1 * wn) * (1.0 - smoothstep(0.3, 0.75, ax)));
  let rear = mix(1.0, ${K('rear')}, smoothstep(0.2, 0.9, cc + 0.15 * wn) * smoothstep(0.4, 0.8, ax));
  //
  let reach = smoothstep(0.38, 0.92, s);
  let band = (0.07 + 0.34 * reach * reach + 0.5 * smoothstep(0.82, 1.0, s)) * (1.0 + 0.8 * wn + 0.4 * wn2);
  let wash = smoothstep(1.0 - 2.0 * band, 1.0 - 0.45 * band, cc) * smoothstep(0.36, 0.6, s + 0.06 * wn) * mix(0.75, 1.0, reach);
  let smoke = smoothstep(0.35, 1.0, cc + 0.25 * wn) * smoothstep(0.3, 0.65, s);
  let wingK = smoothstep(0.3, 0.8, ax);
  let mot = ((hFbm(q * 9.0, 4) - 0.5 + 0.3 * wn) * 1.5 + ((hFbm(q * 40.0 + 9.0, 3) - 0.5) + 0.5 * (hN(q * 180.0) - 0.5)) * 0.8) * ${K('mottle')};
  var a = ${TINT} * ${K('belly')} * exp2(0.24 * mot * mix(0.7, 1.2, wingK)) * aft * rear;
  a *= 1.0 - ${K('smoke')} * smoke;
  a = mix(a, vec3f(0.085, 0.088, 0.098), clamp(wash * ${K('margin')}, 0.0, 1.0) * 0.92);

  let e = 0.004;
  let sl = vec2f(fleshAt(p + vec2f(e, 0.0), sd) - fleshAt(p - vec2f(e, 0.0), sd), fleshAt(p + vec2f(0.0, e), sd) - fleshAt(p - vec2f(0.0, e), sd)) / (2.0 * e) * ${K('flesh')};
  var o: Hide;
  o.albedo = a; o.slope = sl; o.cav = 1.0; o.spot = spot;
  return o;
}
`;
