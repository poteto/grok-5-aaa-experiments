export const TRACED = {
  gain: 3.0,
  ref: 2.1,
  knee: 1.2,
  roll: 0.8,
  depth: 1.2,
  wrap: 0.2,
  bounce: 1.5,
  spec: 0.8,
  metal: 0.25,
  gamma: 0.9,
  low: [1.75, 0.86, 0.34],
  mid: [1.62, 0.88, 0.4],
  high: [1.7, 0.87, 0.36],
  w: [
    [0.7, 0.3, 0.0],
    [0.25, 0.45, 0.3],
  ],
  props: 0.8,
  form: 1.0,
  ease: [0.2, 0.4, 0.25, 0.46],
  canopy: 0.12,
  keySpec: 0.5,
  coolSpec: 0.7,
  keyWide: 2.0,
};

const VOL = {
  lo: [-4.45, 0.0, -7.0],
  cell: 0.2,
  stages: [
    [-1.03, 1.12, -3.6],
    [-1.01, 1.38, -3.6],
    [-0.98, 1.7, -3.61],
  ],
  soft: 0.3,
  k: 0.15,
  max: 3.0,
  reach: 6,
};
const f = (x) => (+x).toFixed(4),
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

export const ROWS = 12;
export const code = (R) => /* wgsl */ `
fn tfU(i: i32) -> vec4f { return u.lr[${R} + i]; }
fn tfOn() -> bool { return u.lr[${R}].w > 0.0; }
fn tfFall(r2: f32) -> f32 {
  let r = sqrt(r2); return min(${f(VOL.max)}, 1.0 / (r2 + ${f(VOL.soft)}) * exp(-${f(VOL.k)} * r)) * (1.0 - smoothstep(${f(VOL.reach / 2)}, ${f(VOL.reach)}, r));
}
fn tfCos(c: f32, w: f32) -> f32 { let x = max(c + w, 0.0); return select(c, x * x / (4.0 * w), c < w); }
fn tfRoll(E: f32) -> f32 {
  let W = tfU(1); if (E <= W.x) { return E; }
  let x = E - W.x; return W.x + x / (1.0 + x * W.y);
}
fn tfStage(b: i32) -> vec3f { if (b == 0) { return ${v3(VOL.stages[0])}; } if (b == 1) { return ${v3(VOL.stages[1])}; } return ${v3(VOL.stages[2])}; }
fn tfSlice(q: vec3f, y: i32, a: i32) -> vec4f {
  let t = y & 3; let o = vec2f(f32((t & 1) * 32), f32((t >> 1) * 32));
  return textureSampleLevel(tMapA, sClamp, (o + q.xz) / 64.0, i32(tfU(2).w) + a * 4 + (y >> 2), 0.0);
}
fn tfAxis(q: vec3f, a: i32) -> vec3f {
  let y = q.y - 0.5; let y0 = i32(floor(y)); let y1 = min(y0 + 1, 15);
  return mix(tfSlice(q, y0, a).rgb, tfSlice(q, y1, a).rgb, y - f32(y0));
}
//
fn tfEase(c: vec3f, p: vec3f, metal: f32) -> vec3f {
  let q = abs(p - vec3f(-0.575, 0.87, -3.305)) - vec3f(0.13, 0.08, 0.165);
  if (max(q.x, max(q.y, q.z)) > 0.0 || !tfOn()) { return c; }
  let E = tfU(9); let K = select(E.zw, E.xy, metal > 0.5);
  let m = max(c.r, max(c.g, c.b)); if (m <= K.x) { return c; }
  let x = m - K.x; let r = K.y - K.x;
  return c * ((K.x + x / (1.0 + x / r)) / m);
}
//
fn tfRoof(p: vec3f) -> f32 {
  let e = smoothstep(-3.9, -3.3, p.z) * smoothstep(-1.5, -1.1, p.x);
  return smoothstep(1.95 - 0.3 * e, 2.2 - 0.35 * e, p.y);
}
//
fn tfBack(p: vec3f, n: vec3f, W: vec3f) -> f32 {
  let q = clamp((p + n * 0.12 - ${v3(VOL.lo)}) / ${f(VOL.cell)}, vec3f(0.5), vec3f(31.5, 15.5, 31.5));
  let w = n * n;
  var b = tfAxis(q, select(1, 0, n.x > 0.0)) * w.x + tfAxis(q, select(3, 2, n.y > 0.0)) * w.y + tfAxis(q, select(5, 4, n.z > 0.0)) * w.z;
  return dot(b, W);
}
`;

export const EVAL = (props) => `
if (k == 3 && tfOn()) {
  let pw = tfU(0).w; let pw0 = lum(L.I.rgb) / pw;
  if (pw0 < 0.004) { continue; }
  let dc = distance(i.w, ${v3(VOL.stages[1])});
  if (dc > ${f(VOL.reach)}) { continue; }
  let A = tfU(0); let B = tfU(1); let C = tfU(2); let Wt = tfU(3);
  let power = pow(pw0, A.y) * A.x * ${props ? 'A.z' : '1.0'} * mix(1.0, tfU(4).w, tfRoof(i.w));
  var sv = vec3f(i.vis.z, i.ex.x, i.vis.w);
  ${props ? '' : 'if (mat >= 66u) { sv.y = 0.5 * (sv.x + sv.z); }'}
  let albF = s.alb + s.f0 * s.metal * C.y;
  if (C.x > 0.0 && C.w >= 0.0) {
    let bk = tfBack(i.w, n0, Wt.xyz) * (1.0 - smoothstep(${f(VOL.reach * 0.5)}, ${f(VOL.reach)}, dc));
    acc.d += albF / PI * tfU(7).rgb * (bk * C.x * power) * cavA0(s.cav) * mix(1.0, ao, 0.5) * fao * (1.0 + 0.5 * s.trans);
  }
  let wr = clamp(B.w / max(dc, 0.3), 0.05, 0.5);
  var sE = 0.0; var sC = 0.0; var sV = 0.0; var sW = 0.0; var dr = vec3f(0); var d0 = vec3f(0); var cl = vec3f(0);
  for (var b = 0; b < 3; b++) {
    let wb = Wt[b]; if (wb < 0.004) { continue; }
    let dv = tfStage(b) - i.w; let r2 = dot(dv, dv); let lb = dv * inverseSqrt(max(r2, 1e-6));
    let e = wb * tfFall(r2); let cw = tfCos(dot(n, lb), wr); let cv = max(cw, 0.05);
    let vb = pow(sat(sv[b]), B.z);
    sE += e; sC += e * cw; sV += e * cv * vb; sW += e * cv; dr += lb * (e * cv * vb); d0 += lb * e;
    cl += tfU(4 + b).rgb * (e * (cv * vb + 0.02));
  }
  tfL = normalize(select(d0, dr, sV > 1e-6) + vec3f(0, 1e-6, 0));
  cl /= max(sV + 0.02 * sE, 1e-8);
  var e1 = sE * power;
  if (sC > 1e-6) { e1 *= clamp((sC / sE) / max(tfCos(dot(n, tfL), wr), 0.02), 0.6, 1.3); }
  e1 = tfRoll(e1);
  if (Wt.w != 1.0) { e1 *= pow(clamp(sC / max(sE, 1e-6), 0.02, 1.0), Wt.w - 1.0); }
  tfE = cl * e1; tfV = sat(sV / max(sW, 1e-7)); tfD = dc; tfW = wr; tfAct = true;
}
`;

export const HEAD = `var<private> tfL: vec3f; var<private> tfE: vec3f; var<private> tfV: f32; var<private> tfD: f32; var<private> tfW: f32; var<private> tfAct: bool;
fn cavA0(c: f32) -> f32 { return mix(1.0, c, 0.8); }
`;

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const unit = (c) => {
  const l = lum(c) || 1;
  return c.map((x) => x / l);
};
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function fill(T, o, C, I, y, layer, tint) {
  const p = lum(I) / C.ref;
  T.set([C.gain, C.gamma, C.props, C.ref, C.knee, C.roll, C.depth, C.wrap, C.bounce, C.metal, C.spec, layer], o);
  const h = sm(1.2, 1.46, y) * sm(0.05, 0.8, p);
  const w = C.w[0].map((x, i) => x + (C.w[1][i] - x) * h);
  T.set([w[0], w[1], w[2], C.form], o + 12);
  const m = unit(C.mid);
  T.set([...unit(C.low), C.canopy, ...m, 0, ...unit(C.high), 0], o + 16);
  const t = tint || [1, 1, 1];
  T.set([...unit([m[0] * t[0], m[1] * t[1], m[2] * t[2]]), 0], o + 28);
  T.set([C.keySpec, C.coolSpec, 1, C.keyWide], o + 32);
  T.set(C.ease, o + 36);
}
