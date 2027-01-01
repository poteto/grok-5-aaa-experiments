//
//
//
//

//
//
//
//
export const CURVE = {
  exposure: 1.0,
  white: 3.0,
  roll: 0.82,
  black: 0.004,
  floor: 0.006,
  cool: 0.035,
  vib: 0.12,
  vig: 0.14,
  shoulder: 0.7,
  blue: 0.0,
  glow: 0.16,
  glowFrom: 0.6,
  detail: 14.0,
  guard: 0.0,
};
//
const KEPT = {
  exposure: 1.0,
  white: 6.0,
  roll: 0,
  black: 0.004,
  floor: 0.0,
  cool: 0.05,
  vib: 0.12,
  vig: 0.22,
  shoulder: 0.6,
  blue: 0.0,
  glow: 0,
  detail: 14.0,
};
const f4 = (x) => (+x).toFixed(4);

function curveSource(C, N, spread) {
  const K = (k) => f4(C[k] ?? CURVE[k]);
  const roll =
    (C.roll ?? 0) > 0
      ? `
  //                                                                      
  let e = max(y - ${K('roll')}, vec3f(0)) / (1.0 - ${K('roll')});
  let e3 = e * e * e;
  return min(y, vec3f(${K('roll')})) + (1.0 - ${K('roll')}) * e / pow(1.0 + e3, vec3f(1.0 / 3.0));`
      : `
  return clamp(y, vec3f(0), vec3f(1));`;
  return /* wgsl */ `
//                                                      
fn olCurve${N}(x: vec3f, con: f32) -> vec3f {
  let a = pow(min(max(x, vec3f(0)), vec3f(200)), vec3f(con * 1.18));
  let w = pow(${K('white')}, con * 1.18);
  let y = a * (1.0 + a / (w * w)) / (a + 0.62);${roll}
}
fn olGrade${N}(c0: vec3f, uv: vec2f, p: vec4f, q: vec2f) -> vec3f {
  let r2 = length((uv - 0.5) * vec2f(1.7778, 1.0));
  var c = max(c0, vec3f(0)) * ${K('exposure')} * q.x * (1.0 - ${K('vig')} * smoothstep(0.35, 1.15, r2));
${spread ? `  if (q.y > 0.0) { c *= olLocal(uv, olY(c), q.y, ${K('detail')}); }` : ''}
${
  spread && (C.glow ?? 0) > 0
    ? `  let sp = textureSampleLevel(bl, s, uv, 0.0).rgb / 6.0 * U.a.x * ${K('exposure')} * q.x;
  let sy = olY(sp);
  c += sp * (${K('glow')} * max(sy - ${K('glowFrom')}, 0.0) / max(sy, 1e-4));`
    : ''
}
  let l0 = olY(c);
  c *= 1.0 + p.w * smoothstep(0.0, 0.01, l0) * (1.0 - smoothstep(0.02, 0.3, l0));
  //                                                                       
  let ins = mat3x3f(0.86, 0.06, 0.03, 0.10, 0.88, 0.09, 0.04, 0.06, 0.88);
  let outs = mat3x3f(1.17333, -0.07782, -0.03204, -0.12878, 1.15288, -0.11352, -0.04455, -0.07507, 1.14556);
  var x = ins * c;
  let per = olCurve${N}(x, p.x);
  let y = max(olY(x), 1e-6); let yc = olCurve${N}(vec3f(y), p.x).x;
  var hue = x * (yc / y);
  let top = max(hue.r, max(hue.g, hue.b));
  if (top > 1.0) { hue = mix(vec3f(yc), hue, clamp((1.0 - yc) / max(top - yc, 1e-4), 0.0, 1.0)); }
  var o = max(outs * mix(hue, per, ${K('shoulder')}), vec3f(0));
  o = olEnc(clamp(o, vec3f(0), vec3f(1)));
  o = max(o - ${K('black')}, vec3f(0)) / (1.0 - ${K('black')});
  let yo = olY(o); let mx = max(o.r, max(o.g, o.b)); let ch = (mx - min(o.r, min(o.g, o.b))) / max(mx, 1e-3);
  o = max(yo + (o - yo) * (p.y + ${K('vib')} * (1.0 - ch)), vec3f(0));
  //                                      
  let tn = mix(vec3f(1.0 - ${K('cool')}, 1.0, 1.0 + ${K('cool')} * 1.3), vec3f(1.0 + p.z * 0.1, 1.0, 1.0 - p.z * 0.12), smoothstep(0.2, 0.75, yo));
  o *= mix(vec3f(1), tn / olY(tn), 1.0 - 0.6 * ch);
  //                                 
  let ob = clamp((o.b - o.r) * 2.0, 0.0, 1.0) * (1.0 - smoothstep(0.5, 0.9, yo));
  o = mix(o, o * vec3f(0.94, 0.99, 1.04), ob * ${K('blue')} * 8.0);
${
  (C.guard ?? 0) > 0
    ? `  let gm = max(o.r, max(o.g, o.b)); let gk = ${K('guard')};
  if (gm > gk) {
    let ge = (gm - gk) / (1.0 - gk); let g2 = gk + (1.0 - gk) * ge / (1.0 + ge);
    let gy = min(olY(o), g2 * 0.97);
    o = gy + (o - gy) * ((g2 - gy) / max(gm - gy, 1e-4));
  }`
    : ''
}
  o = clamp(o, vec3f(0), vec3f(1));
  return ${K('floor')} + o * (1.0 - ${K('floor')});
}
`;
}

//
//
const LOCAL = /* wgsl */ `
fn olTap(uv: vec2f) -> f32 { return log2(max(olY(textureSampleLevel(img, s, uv, 0.0).rgb), 1e-4)); }
fn olLocal(uv: vec2f, y: f32, amt: f32, rad: f32) -> f32 {
  let on = smoothstep(0.004, 0.02, y);
  if (on <= 0.0) { return 1.0; }
  let l = olTap(uv);
  let px = vec2f(rad / 1080.0) * vec2f(U.b.y / U.b.x, 1.0);
  var acc = 0.0; var ws = 0.25;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 2.39996; let r = select(1.0, 0.45, (i & 1) == 0) * (0.8 + 0.06 * f32(i));
    let d = olTap(uv + vec2f(cos(a), sin(a)) * r * px) - l;
    let w = exp(-d * d * 3.0);
    acc += d * w; ws += w;
  }
  var d = -acc / ws;
  //                                            
  d = d / (1.0 + abs(d) * 2.5);
  let need = 0.55 + 0.75 * smoothstep(0.5, 1.8, y) + 0.6 * (1.0 - smoothstep(0.03, 0.15, y));
  return exp2(d * amt * need * on);
}
`;

export function gradeSource(src, C = CURVE, spread = false) {
  const m = /fn of_grade\(([^)]*)\)\s*->\s*vec3f\s*\{/.exec(src);
  if (!m) return null;
  return (
    src.replace(m[0], () => m[0].replace('fn of_grade(', 'fn olGrade0(')) +
    /* wgsl */ `
fn olY(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn olEnc(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0)), vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c < vec3f(0.0031308)); }
` +
    (spread ? LOCAL : '') +
    curveSource({ ...CURVE, ...C }, 'A', spread) +
    curveSource({ ...KEPT, guard: C.guard || 0 }, 'B', spread) +
    /* wgsl */ `
fn of_grade(c0: vec3f, uv: vec2f, p0: vec4f) -> vec3f {
  if (p0.z < 32.0) { return olGrade0(c0, uv, p0); }
  let hx = floor(p0.x / 8.0); let hy = floor(p0.y / 8.0);
  let q = vec2f(exp2((hx - 128.0) / 64.0), hy / 64.0);
  let z = p0.z - 64.0; let kept = z > 48.0;
  let p = vec4f(p0.x - hx * 8.0, p0.y - hy * 8.0, z - select(16.0, 80.0, kept), p0.w);
  if (kept) { return olGradeB(c0, uv, p, q); }
  return olGradeA(c0, uv, p, q);
}
`
  );
}

const lim = (v, a, b) => Math.min(b, Math.max(a, +v || 0));
/*                                                                       */
export function packGrade(g) {
  const ex = Math.round(lim(Math.log2(g.exposure ?? 1), -2, 1.98) * 64) + 128,
    lo = Math.round(lim(g.local ?? 0, 0, 3.9) * 64);
  return [
    ex * 8 + lim(g.contrast ?? 1.1, 0.1, 4),
    lo * 8 + lim(g.saturation ?? 1.05, 0, 4),
    64 + (g.keep ? 80 : 16) + lim(g.warm ?? 0.2, -8, 8),
    lim(g.toe ?? 0.2, -0.9, 4),
  ];
}

export async function installGrade(curve, tune, rec) {
  if (typeof GPUBufferUsage === 'undefined') return false;
  const { GRADE: G } = await import('../../lighting/lighting.js');
  let spread = false;
  try {
    const { FINAL } = await import('../../lib/post.js');
    spread = [
      'var bl: texture_2d<f32>;',
      'var img: texture_2d<f32>;',
      'var s: sampler;',
      'textureSampleLevel(bl, s, uv, 0).rgb / 6.0',
      'c = mix(c, b, U.a.y) * U.a.x;',
      'U.b.xy',
    ].every((k) => FINAL.includes(k));
  } catch {}
  G.__outside = { curve, tune };
  if (G.__outsideOn) return true;
  G.__outsideOn = true;
  const params = G.params.bind(G),
    wgsl = Object.getOwnPropertyDescriptor(G, 'wgsl').get.bind(G);
  let ok = false;
  Object.defineProperty(G, 'wgsl', {
    configurable: true,
    get() {
      const src = wgsl(),
        w = gradeSource(src, G.__outside.curve, spread);
      ok = !!w;
      return w || src;
    },
  });
  G.params = (f) => {
    let g = f?.shot?.look?.outsideGrade;
    if (!g || !ok) return params(f);
    const t = G.__outside.tune?.(f);
    if (t) g = { ...g, ...t };
    return packGrade(g);
  };
  return true;
}
