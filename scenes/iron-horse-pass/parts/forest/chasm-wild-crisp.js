//
//
//
//
//
//
//
import { SEAM } from '../../world/geo/forge-seam.js';

export const CRISP = {
  k: 1,
  foot: 0.6,
  top: 1.3,
  side: 0.35,
  vary: 0.18,
  mip: 1.0,
  cov: 2.4,
  gain: 0.9,
  slim: 0.03,
  //
  ggain: 0.9,
  gfoot: 0.58,
  gtop: 1.38,
  gside: 0.4,
  chroma: 0.95,
  firm: 0.12,
  fill: 2.4,
  sub: 2.0,
  dark: 0.28,
  line: 300,
};
const f = (v) => (+v).toFixed(4);
const once = (s, a) => {
  const i = s.indexOf(a);
  return i >= 0 && s.indexOf(a, i + 1) < 0;
};
const swap = (s, list) => {
  for (const [a, b] of list) {
    if (!a || !once(s, a)) return null;
    s = s.replace(a, () => b);
  }
  return s;
};
const find = (s, re) => re.exec(s)?.[0];

//
const fns = (C) => `fn cwcK(p: vec3f) -> f32 {
  let e = frame.camPos.xyz;
  if (e.z < 110.0 || e.x < 50.0 || p.x > -70.0 || p.z > 150.0) { return 0.0; }
  var x = ${f(SEAM[0][0])};
${SEAM.slice(1)
  .map((b, i) => {
    const a = SEAM[i];
    return a[1] > 150 ? '' : `  x += ${f(b[0] - a[0])} * saturate((p.y - ${f(a[1])}) / ${f(b[1] - a[1])});\n`;
  })
  .join('')}  let d = distance(p.xz, vec2f(100.0, 330.0));
  return ${f(C.k)} * smoothstep(110.0, 130.0, e.z) * smoothstep(50.0, 65.0, e.x) * smoothstep(10.0, 90.0, x - p.x) * smoothstep(380.0, 620.0, d);
}
// broad patches, 0..1
fn cwcG(p: vec2f) -> f32 {
  let q = p / 70.0;
  return saturate(0.5 + 0.34 * sin(q.x * 1.1 + 1.6 * sin(q.y * 0.8)) + 0.3 * sin(q.y * 1.3 - q.x * 0.7 + 1.3) + 0.12 * sin(q.x * 2.9 + q.y * 2.3));
}
// trees shorten toward a treeline that wanders across the slope
fn cwcT(p: vec3f, k: f32) -> f32 {
  let w = ${f(C.line)} + 60.0 * sin(p.x / 90.0 + 1.5 * sin(p.z / 130.0)) + 30.0 * sin(p.z / 37.0 + p.x / 51.0);
  return mix(1.0, mix(1.0, 0.6, smoothstep(w - 50.0, w + 40.0, p.y)), k);
}
fn cwcV(u: f32, s: f32, h: f32, k: f32) -> f32 {
  let v = ${f(C.gain)} * mix(${f(C.foot)}, ${f(C.top)}, smoothstep(0.05, 0.8, u)) * (1.0 + ${f(C.side)} * clamp(s, -1.0, 1.0)) * (1.0 + ${f(C.vary)} * (h * 2.0 - 1.0));
  return mix(1.0, max(v, 0.3), k);
}
// muted color; g < 0 marks a patch of darker spruce
fn cwcC(c: vec3f, g: f32, k: f32) -> vec3f {
  let y = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  var o = max(mix(vec3f(y), c, ${f(C.chroma)}), vec3f(0.0));
  if (g < 0.0) { o = mix(o, y * vec3f(0.8, 1.08, 0.9) * 0.68, 0.75); } else { o *= mix(0.94, 1.08, g); }
  return mix(c, o, k);
}
`;

//
function close(code, C) {
  const A = '@location(7) @interpolate(flat) xf: vec2f };';
  if (code.includes('@location(8)') || !code.includes('let md = ') || !code.includes('var dmul')) return null;
  const lod = find(code, /var lod = clamp\([^\n]*\);/),
    cov = find(code, /var a = mix\(A\.r, smoothstep\(0\.25, 0\.6, A\.r\), cr\)[^\n]*;/);
  const s = swap(code, [
    [A, '@location(7) @interpolate(flat) xf: vec2f, @location(8) @interpolate(flat) cwc: vec3f };'],
    [
      'let H = T.p.w * hk; let ws = length(T.r.xy) * hk * (1.0 + st.y);',
      `let cwk_ = select(0.0, cwcK(T.p.xyz), md == 2u); let cwh_ = fract(Z.z * 5.17 + 0.13);
  let cws_ = cwcT(T.p.xyz, cwk_);
  let H = T.p.w * hk * cws_; let ws = length(T.r.xy) * hk * (1.0 + st.y) * cws_ * (1.0 - ${f(C.slim)} * cwk_);`,
    ],
    [lod, `${lod} lod = max(lod - ${f(C.mip)} * cwk_, 0.0);`],
    [
      '\n  return O;\n}\n@fragment',
      `\n  let cwg_ = cwcG(T.p.xz);\n  O.cwc = vec3f(cwk_, cwh_, select(cwg_, -1.0, larch && cwg_ + 0.12 * (cwh_ - 0.5) < ${f(C.dark)}));\n  return O;\n}\n@fragment`,
    ],
    [cov, `${cov}\n  if (i.cwc.x > 0.0) { a = mix(a, smoothstep(0.15, 0.5, A.r) * ${f(C.cov)}, i.cwc.x); }`],
    [
      '  let wc = i.w.rgb * (0.5 + 1.0 * s)',
      '  if (i.cwc.x > 0.0) { col = cwcC(col * cwcV(i.uv.w, fl * 1.5 + (dmul - 1.0) * 0.4, i.cwc.y, i.cwc.x), i.cwc.z, i.cwc.x); }\n  let wc = i.w.rgb * (0.5 + 1.0 * s)',
    ],
  ]);
  return s && fns(C) + s;
}

//
//
function grove(code, C) {
  const cov = find(code, /var a = mix\(A\.a, smoothstep\(0\.2, 0\.7, A\.a\), firm\)[^\n]*;/);
  const s = swap(code, [
    //
    ['@location(13) @interpolate(flat) cw: vec4f,', '@location(13) cw: vec4f,'],
    [
      'let H = T.p.w; let sc0 = length(T.r.xy);',
      `let cwk_ = select(cwcK(T.p.xyz), 0.0, T.col.w > 1.5 || cwOn);
  let cwh_ = fract(T.nb2.w * 5.17 + 0.13); let cws_ = cwcT(T.p.xyz, cwk_);
  let H = T.p.w * cws_; let sc0 = length(T.r.xy);`,
    ],
    [
      'let across = sx * B.f.x * sc *',
      `let across = cws_ * (1.0 - cwk_ * (${f(C.slim)} + 0.12 * smoothstep(0.3, 0.95, u)) * inC) * sx * B.f.x * sc *`,
    ],
    [
      'O.k = vec4f(f32(ta), f32(tb), bl, min(lod + 0.4 * cwC, 4.0));',
      `O.k = vec4f(f32(ta), f32(tb), bl, max(min(lod + 0.4 * cwC, 4.0) - ${f(C.mip + 0.3)} * cwk_, -hi));`,
    ],
    [
      '  return O;\n}\nfn tlod',
      `  if (cwk_ > 0.0) {
    let cwe = max(max(max(B.e0.y, B.e0.z), max(B.e0.w, B.e1.x)), max(max(B.e1.y, B.e1.z), 0.05));
    let cwsun = select(-1.0, 1.0, dot(lh, rt) > 0.0);
    let cwg_ = cwcG(T.p.xz);
    let cwd = larch && cwg_ + 0.12 * (cwh_ - 0.5) < ${f(C.dark)};
    O.l0.w = rc * (1.0 - 0.8 * cwk_);
    O.cw = vec4f((1.0 - 0.4 * rc) / (1.0 - 0.4 * O.l0.w) * mix(0.94, 1.08, cwg_), sx / cwe * cwsun, cwk_, select(2.0, 4.0, cwd));
    O.id.w *= 1.0 + 0.35 * cwk_;
  }
  return O;\n}\nfn tlod`,
    ],
    [
      cov,
      `${cov}
  var cwx = 0.0; var cwu = 0.0; var cwi = 0.0;
  if (i.cw.w > 1.5) {
    // narrower spires side by side inside one broad crown
    let ch_ = fract(i.id.y * 5.17 + 0.13); let cu_ = saturate(i.d.w);
    let xs = (i.cw.y * 0.75 + 0.5) * ${f(C.sub)} + ch_ * 3.0;
    cwi = fract(sin(floor(xs) * 12.9898 + ch_ * 78.233) * 43758.5453);
    cwu = saturate(cu_ / (0.75 + 0.35 * cwi));
    cwx = (fract(xs) * 2.0 - 1.0) / max(1.0 - 0.75 * cwu, 0.25);
    let notch = 1.0 - 0.7 * smoothstep(1.0, 1.5, abs(cwx)) * smoothstep(0.45, 0.8, cu_);
    a = mix(a, smoothstep(${f(C.firm)}, ${f(C.firm + 0.3)}, A.a) * ${f(C.fill)} * notch, i.cw.z);
  }`,
    ],
    [
      '  if (i.cw.w > 0.5) { col = cwFade(col, i.cw.y) * i.cw.x; }',
      `  if (i.cw.w > 1.5) {
    let ch_ = fract(i.id.y * 5.17 + 0.13);
    let fl_ = clamp(smoothstep(-0.8, 0.8, cwx) * 1.4 - 0.7 + (lit - 0.5) * 0.6 + i.cw.y * 0.4, -1.0, 1.0);
    let v_ = ${f(C.ggain)} * mix(${f(C.gfoot)}, ${f(C.gtop)}, smoothstep(0.0, 0.8, mix(saturate(i.d.w), cwu, 0.6))) * (1.0 + ${f(C.gside)} * fl_) * (1.0 + ${f(C.vary)} * ((ch_ + cwi) - 1.0));
    var c_ = col * i.cw.x * max(v_, 0.3);
    c_ = max(mix(vec3f(lum(c_)), c_, ${f(C.chroma)}), vec3f(0.0));
    if (i.cw.w > 3.0) { c_ = mix(c_, lum(c_) * vec3f(0.8, 1.08, 0.9) * 0.62, 0.8); }
    col = mix(col * i.cw.x, c_, i.cw.z);
  } else if (i.cw.w > 0.5) { col = cwFade(col, i.cw.y) * i.cw.x; }`,
    ],
  ]);
  return s && fns(C) + s;
}

//
function far(code, C) {
  const card = code.includes('o.w = P;'),
    G = `xc = cfGrade(xc, ${card ? 'i.q.w' : 'i.B.z'});`,
    K = 'shade *= 1.0 - 0.6 * ck;';
  if (!code.includes('let side = dot(') || !code.includes('let u = ')) return null;
  const s = swap(code, [
    ['let H = A.w * ', `let cwk_ = cwcK(A.xyz); let cws_ = cwcT(A.xyz, cwk_); let H = cws_ * A.w * `],
    ['let R = B.x * ', `let R = cws_ * (1.0 - ${f(C.slim)} * cwk_) * B.x * `],
    [
      K,
      `${K}\n  { let m_ = mix(lo, hi, 0.45); hi = max(m_ + (hi - m_) * (1.0 + 0.5 * cwk_), vec3f(0.0)); lo = max(m_ + (lo - m_) * (1.0 + 0.5 * cwk_), vec3f(0.0)); }`,
    ],
    [
      G,
      `${G}\n  { let cwk_ = cwcK(${card ? 'i.w' : 'i.A.xyz'}); if (cwk_ > 0.0) { xc *= cwcV(u, side * 1.6, fract(${card ? 'i.g.x' : 'i.B.y'} * 5.17), cwk_); } }`,
    ],
  ]);
  return s && fns(C) + s;
}

export function crisp(label, code, C = CRISP) {
  if (!(C.k > 0)) return null;
  return label === 'close-trees'
    ? close(code, C)
    : label === 'trees-grove'
      ? grove(code, C)
      : label === 'stands-far'
        ? far(code, C)
        : null;
}
