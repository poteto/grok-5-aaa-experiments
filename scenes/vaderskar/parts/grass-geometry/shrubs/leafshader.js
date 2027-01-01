export const CHUNK = 32;

const grid = (rows, cols) => {
  const v = [],
    i = [];
  for (const t of rows) for (const s of cols) v.push([t, s]);
  const c = cols.length;
  for (let r = 0; r < rows.length - 1; r++)
    for (let k = 0; k < c - 1; k++) {
      const a = r * c + k;
      i.push(a, a + 1, a + c, a + 1, a + c + 1, a + c);
    }
  return { v, i };
};
export const MESH = {
  fine: grid([0, 0.45, 1], [-1, 0, 1]),
  mid: {
    v: [
      [-0.05, 0],
      [0.45, -1.2],
      [0.45, 0],
      [0.45, 1.2],
      [1.05, 0],
    ],
    i: [0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3],
  },
  far: {
    v: [
      [0.0, -1.2],
      [0.0, 1.2],
      [1.1, 0],
    ],
    i: [0, 1, 2],
  },
  card: {
    v: [
      [0, -1],
      [0, 1],
      [1, -1],
      [1, 1],
    ],
    i: [0, 1, 2, 1, 3, 2],
  },
};

const table = (m) =>
  `array<vec2f, ${m.v.length}>(${m.v.map(([t, s]) => `vec2f(${t.toFixed(3)}, ${s.toFixed(3)})`).join(', ')})`;

export const leafShader = (cls) => {
  const M = MESH[cls],
    NV = M.v.length;
  if (cls === 'card') return common(M, NV, 'mid') + CARD;
  if (cls === 'fine') return common(M, NV, cls) + leafMain(cls);
  let c = common(M, NV, 'mid');
  c = c.replace(
    'let c = lfC[ii]; let k = vi / NV;',
    `let c = lfC[ii]; e.far = vi >= FAR0; let k0 = select(vi / NV, (vi - FAR0) / 3u, e.far);
  // an oversized leaf is drawn as a spray of smaller ones
  let split = max((c.z >> 8u) & 7u, 1u); let k = k0 / split; let sub = k0 % split;`,
  );
  c = c.replace(
    '  return e;\n}',
    `  if (sub > 0u && (e.kind != 0u || e.ty == 13u)) { e.ok = false; }
  if (split > 1u && e.kind == 0u && e.ty != 13u) {
    let sid = id * 7u + sub * 131u;
    let h1 = lfHash(sid + 1u); let h2 = lfHash(sid + 2u); let h3 = lfHash(sid + 3u); let h4 = lfHash(sid + 4u);
    let ctr = e.p + e.d * (e.L * 0.5);
    let sc2 = 1.12 / sqrt(f32(split));
    let ang = (f32(sub) + h1 * 0.6) / f32(split) * 6.2832 + lfHash(id) * 6.2832;
    let rad = e.d * cos(ang) + e.s * sin(ang);
    let nd = normalize(rad + e.d * 0.8 + e.n * ((h2 - 0.4) * 0.5));
    var nn = normalize(e.n + rad * 0.3 + e.s * ((h3 - 0.5) * 0.5));
    nn = normalize(nn - nd * dot(nn, nd));
    e.L *= sc2 * (0.85 + 0.3 * h4); e.W *= sc2 * (0.85 + 0.3 * h4);
    e.p = ctr + rad * (e.L * (0.0 + 0.4 * h4)) + e.n * ((h2 - 0.5) * e.L * 0.6) - e.d * (e.L * 0.4);
    e.d = nd; e.n = nn; e.s = cross(nn, nd);
    e.tone = clamp(e.tone + (h3 - 0.5) * 0.3, 0.0, 1.0);
    e.id = sid;
  }
  return e;
}`,
  );
  c = c.replace('e.far = (c.z >> 8u) == 1u;', '');
  c = c.replace(
    'const NV =',
    `const FAR0 = ${CHUNK * NV}u;\nvar<private> TPF: array<vec2f, 3> = ${table(MESH.far)};\nconst NV =`,
  );
  c = c.replace(
    'let tt = clamp(t.x, 0.0, 1.0); let sd = select(sign(t.y), select(-1.0, 1.0, t.x > 0.99), t.y == 0.0 && (t.x < 0.01 || t.x > 0.99));',
    'let tt = select(clamp(t.x, 0.0, 1.0), select(0.0, 1.0, t.x > 0.5), e.far); let sd = select(select(sign(t.y), select(-1.0, 1.0, t.x > 0.99), t.y == 0.0 && (t.x < 0.01 || t.x > 0.99)), select(sign(t.y) * 1.5, 0.0, t.x > 0.5), e.far);',
  );
  c = c.replace(
    'let u = select(mix(T0.y, 1.0, (t.x - 0.45) / 0.55), t.x / 0.45 * T0.y, t.x < 0.45);',
    'let u = select(select(mix(T0.y, 1.0, (t.x - 0.45) / 0.55), t.x / 0.45 * T0.y, t.x < 0.45), t.x, e.far);',
  );
  return c + liteMain('mid');
};
const common = (M, NV, cls) => /*wgsl*/ `
struct LfU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, ty: array<vec4f, 96> };
struct LfP { o: vec4f, r: vec4f, lo: vec4f, sz: vec4f, tint: vec4f, ex: vec4f };
@group(1) @binding(0) var<uniform> lfU: LfU;
@group(1) @binding(1) var<storage, read> lfE: array<vec4u>;
@group(1) @binding(2) var<storage, read> lfP: array<LfP>;
@group(1) @binding(3) var<storage, read> lfC: array<vec4u>;
@group(1) @binding(4) var lfT: texture_2d_array<f32>;
@group(1) @binding(5) var lfS: sampler;
@group(1) @binding(6) var lfT2: texture_2d_array<f32>;
@group(1) @binding(7) var lfK: texture_2d_array<f32>;

const NV = ${NV}u;
var<private> TPL: array<vec2f, ${NV}> = ${table(M)};

fn lfHash(x: u32) -> f32 {
  var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; h = (h >> 22u) ^ h;
  return f32(h & 0xffffu) / 65535.0;
}
fn lfB(w: u32, s: u32) -> f32 { return f32((w >> s) & 255u) / 255.0; }
fn lfOct(e: u32) -> vec3f {
  var u = lfB(e, 0u) * 2.0 - 1.0; var v = lfB(e, 8u) * 2.0 - 1.0;
  let y = 1.0 - abs(u) - abs(v);
  if (y < 0.0) {
    let a = (1.0 - abs(v)) * select(-1.0, 1.0, u >= 0.0); let b = (1.0 - abs(u)) * select(-1.0, 1.0, v >= 0.0); u = a;
    v = b;
  }
  return normalize(vec3f(u, y, v));
}
fn lfRot(v: vec3f, r: vec4f) -> vec3f { return vec3f(v.x * r.x + v.z * r.y, v.y, -v.x * r.y + v.z * r.x); }

struct LfEl {
  p: vec3f, d: vec3f, n: vec3f, s: vec3f, L: f32, W: f32, kind: u32, ty: u32, age: f32, tone: f32, sway: f32, vf: f32, vb: f32, sun: f32, ph: f32, id: u32, ok: bool, far: bool
};

fn lfLoad(vi: u32, ii: u32) -> LfEl {
  var e: LfEl;
  let c = lfC[ii]; let k = vi / NV;
  e.ok = k < (c.z & 255u);
  let id = c.x + min(k, (c.z & 255u) - 1u);
  let w = lfE[id]; let P = lfP[c.y];
  let q = vec3f(f32(w.x & 2047u) / 2047.0, f32((w.x >> 11u) & 2047u) / 2047.0, f32(w.x >> 22u) / 1023.0);
  let lp = P.lo.xyz + q * P.sz.xyz;
  let d = lfOct(w.y);
  var s0 = vec3f(d.z, 0.0, -d.x); let sl = length(s0);
  s0 = select(vec3f(1.0, 0.0, 0.0), s0 / max(sl, 1e-4), sl >= 1e-3);
  let n0 = cross(d, s0);
  e.kind = w.z & 15u; e.ty = (w.z >> 4u) & 15u;
  let grow = bitcast<f32>(c.w);
  e.far = (c.z >> 8u) == 1u;
  var L = 0.004 * pow(500.0, lfB(w.y, 24u));
  var n = n0; var W = L * select(lfU.ty[e.ty * 6u].x, 1.0, e.kind >= 2u);
  if (e.kind == 1u) { W = 0.001 * pow(200.0, lfB(w.y, 16u)); }
  else { let a = lfB(w.y, 16u) * (255.0 / 256.0) * 6.2831853; n = n0 * cos(a) - s0 * sin(a); L *= grow; W *= grow; }
  let sc = vec3f(P.r.z, P.o.w, P.r.z);
  let off = lfRot(lp * sc, P.r);
  var p = P.o.xyz + off;
  if (P.r.w > 0.0) {
    let dh = clamp(gHeight(p.xz) - P.o.y, -2.5, 2.5);
    p.y += dh * mix(max(P.r.w, 0.85), P.r.w, smoothstep(0.0, 0.6, off.y / max(P.ex.y, 0.3)));
  }
  e.p = p; e.d = normalize(lfRot(d * sc, P.r)); e.n = normalize(lfRot(n, P.r));
  e.n = normalize(e.n - e.d * dot(e.n, e.d)); e.s = cross(e.n, e.d);
  let g = (P.r.z + P.o.w) * 0.5;
  e.L = L * g; e.W = W * g;
  if (grow != 1.0 && e.kind != 1u) { e.p -= e.d * (e.L * (1.0 - 1.0 / grow) * 0.5); }
  e.age = lfB(w.z, 8u); e.tone = lfB(w.z, 16u); e.sway = lfB(w.z, 24u);
  e.vf = lfB(w.w, 0u); e.vb = lfB(w.w, 8u); e.sun = lfB(w.w, 16u); e.ph = lfB(w.w, 24u); e.id = id;
  if (e.kind >= 2u) {
    let al = e.vb * 2.0 - 1.0; e.n = normalize(e.n * sqrt(max(1.0 - al * al, 0.0)) + e.d * al); e.vb = e.vf;
  }
  return e;
}

fn lfShape(e: LfEl, t: vec2f, V: vec3f, px: f32) -> array<vec3f, 2> {
  if (e.kind == 1u) {
    var s = cross(e.d, V); let l = length(s); s = select(e.s, s / max(l, 1e-4), l > 1e-3);
    let hw = max(e.W, px * 0.7) * 0.5;
    ${cls === 'far' ? 'let tt = select(0.0, 1.0, t.x > 0.5); let sd = select(sign(t.y) * 1.5, 0.0, t.x > 0.5);' : cls === 'fine' ? 'let tt = t.x; let sd = t.y;' : 'let tt = clamp(t.x, 0.0, 1.0); let sd = select(sign(t.y), select(-1.0, 1.0, t.x > 0.99), t.y == 0.0 && (t.x < 0.01 || t.x > 0.99));'}
    return array<vec3f, 2>(e.p + e.d * (e.L * tt) + s * (sd * hw), normalize(V + s * sd * 0.7));
  }
  let T0 = lfU.ty[e.ty * 6u];
  let h = lfHash(e.id * 3u + 1u);
  ${cls === 'mid' ? 'let u = select(mix(T0.y, 1.0, (t.x - 0.45) / 0.55), t.x / 0.45 * T0.y, t.x < 0.45);' : 'let u = t.x;'}
  let fold = T0.z * (0.5 + h); let arch = T0.w * (0.4 + 1.2 * lfHash(e.id * 7u + 5u));
  let hw = e.W * ${cls === 'fine' ? '0.54' : '0.5'};
  let tw = (lfHash(e.id * 5u + 9u) - 0.5) * 0.5 * u;
  let lift = abs(t.y) * hw * fold - arch * e.L * u * u + t.y * hw * tw;
  let pos = e.p + e.d * (e.L * u) + e.s * (t.y * hw) + e.n * lift;
  let nrm = normalize(e.n - e.s * (sign(t.y) * fold * 0.9 + tw) + e.d * (arch * 2.0 * u));
  return array<vec3f, 2>(pos, nrm);
}

fn lfNoise(x: f32) -> f32 {
  let i = floor(x); let f = x - i; let a = lfHash(u32(i32(i) + 100000)); let b = lfHash(u32(i32(i) + 100001));
  return mix(a, b, f * f * (3.0 - 2.0 * f));
}
fn lfBuff(t: f32, s: f32) -> f32 {
  return (lfNoise(t + s) - 0.5) * 1.3 + (lfNoise(t * 2.31 + s * 1.7 + 11.0) - 0.5) * 0.7 + (lfNoise(t * 5.13 + s * 2.3 + 29.0) - 0.5) * 0.35;
}
fn lfWind(p: vec3f, wt: f32, ph: f32, amp: f32, t: f32) -> vec3f {
  let gw = gWind().xz; let sp = length(gw);
  if (sp < 0.01 || wt <= 0.001) { return vec3f(0.0); }
  let d = gw / sp; let s = vec2f(-d.y, d.x);
  let x = dot(p.xz, d) - t * max(sp, 2.0) * 0.8;
  let lane = dot(p.xz, s);
  let eddy = lfNoise(x / 5.0 + floor(lane / 6.0) * 13.1 + 7.0) * 0.65 + lfNoise(x / 1.7 + lane * 0.4 + 3.0) * 0.35;
  let gust = clamp(gGust(p.xz, t) * (0.3 + 1.5 * smoothstep(0.25, 0.8, eddy)), 0.0, 2.2);
  let k = min(sp / 5.5, 1.8) * amp * lfU.a.w * wt;
  let rate = 1.3 + 1.1 * fract(ph * 7.13);
  let seed = fract(ph) * 97.0;
  let lag = lfNoise((x + 1.2) / 5.0 + floor(lane / 6.0) * 13.1 + 7.0);
  let kick = (eddy - lag) * 1.5;
  let osc = lfBuff(t * rate, seed);
  let push = gust * 0.7 + kick + osc * (0.35 + 0.6 * gust);
  let side = lfBuff(t * rate * 0.83, seed + 41.0) * (0.3 + 0.5 * gust);
  let m = (d * push + s * side) * (0.075 * k);
  return vec3f(m.x, (lfBuff(t * rate * 1.2, seed + 17.0) * 0.4 - 0.25 * push) * 0.075 * k, m.y);
}
`;
const leafMain = (cls) => /*wgsl*/ `struct LfO {
  @builtin(position) pos: vec4f,
  @location(0) p: vec3f,
  @location(1) q: vec3f,
  @location(2) n: vec3f,
  @location(3) uv: vec4f,
  @location(4) @interpolate(flat) R: vec4f,
  @location(5) @interpolate(flat) T: vec4f,
  @location(6) @interpolate(flat) A: vec4f,
  @location(7) @interpolate(flat) B: vec4f,
  @location(8) @interpolate(flat) M: vec4f,
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LfO {
  var o: LfO;
  var e = lfLoad(vi, ii);
  if (!e.ok) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let P = lfP[lfC[ii].y];
  let tp = TPL[vi % NV];
  let cam = gCam(); let toC = cam - e.p; let dist = length(toC); let V = toC / max(dist, 1e-3);
  let px = gPixel(e.p);
  let tm = gTime() + lfU.c.z; let tp0 = gPrevTime() + lfU.c.z;
  let wk = e.sway * (1.0 - smoothstep(40.0, 90.0, dist));
  let ph = e.ph + P.lo.w;
  var wv = array<vec3f, 2>(vec3f(0.0), vec3f(0.0));
  if (wk > 0.001) { for (var j = 0; j < 2; j++) { wv[j] = lfWind(e.p, wk, ph, P.sz.w, select(tm, tp0, j == 1)); } }
  let w1 = wv[0]; let w0 = wv[1];
  var fl = 0.0; var fl0 = 0.0;
  if (e.kind == 0u && dist < 45.0) {
    let h = lfHash(e.id);
    let gate = (0.25 + 0.75 * smoothstep(0.3, 0.8, lfNoise(tm * 0.8 + ph * 31.0 + h * 2.0))) * lfU.a.w * min(1.2, length(gWind().xz) / 5.0) * wk;
    let fq = 18.0 + 16.0 * h;
    let jt = h * 500.0; fl = (lfNoise(tm * fq * 0.3 + jt) - 0.5) * 1.3 * gate;
    fl0 = (lfNoise(tp0 * fq * 0.3 + jt) - 0.5) * 1.3 * gate;
  }
  var e0 = e;
  e.n = normalize(e.n + e.s * fl + e.d * fl * 0.3); e.d = normalize(e.d - e.n * dot(e.n, e.d)); e.s = cross(e.n, e.d);
  e0.n = normalize(e0.n + e0.s * fl0 + e0.d * fl0 * 0.3); e0.d = normalize(e0.d - e0.n * dot(e0.n, e0.d));
  e0.s = cross(e0.n, e0.d);
  let sh = lfShape(e, tp, V, px);
  let w = sh[0] + w1;
  o.q = lfShape(e0, tp, V, px)[0] + w0;
  o.p = w; o.pos = gViewProj() * vec4f(w, 1.0);

  let L = gSunDir();
  let b = e.ty * 6u;
  let Y = lfU.ty[b + 1u]; let Mi = lfU.ty[b + 2u]; let O = lfU.ty[b + 3u]; let TR = lfU.ty[b + 4u];
  let UN = lfU.ty[b + 5u];
  let rel = e.p - P.o.xyz; let lh = max(length(L.xz), 0.05);
  let tH = (P.ex.x * 1.2 - dot(rel.xz, L.xz / lh)) / lh; let tV = (P.ex.y * 1.1 - rel.y) / max(L.y, 0.1);
  let ext = mix(1.0, gSunVis1(e.p + L * (clamp(min(tH, tV), 0.0, 8.0) + 0.5)), lfU.c.y);
  let ss_ = lfU.a.z;
  let tau = e.sun * e.sun * 8.0 * ss_;
  let vis = exp(-tau) * ext;
  let vf = pow(max(e.vf, 1e-3), ss_); let vb = pow(max(e.vb, 1e-3), ss_);

  var n = sh[1];
  var R: vec3f; var T = vec3f(0.0); var rough = 0.8; var spec = 0.2; var layer = -1.0; var brown = 0.0;
  var aF = vf; var aB = vb; var nf = e.n;
  if (e.kind == 1u) {
    R = mix(vec3f(0.10, 0.10, 0.05), vec3f(0.10, 0.085, 0.07), smoothstep(0.1, 0.6, e.age));
    R = mix(R, vec3f(0.24, 0.22, 0.165), smoothstep(0.85, 1.0, e.age));
    nf = normalize(V + vec3f(0.0, 0.5, 0.0));
  } else {
    let age = clamp(0.45 + (e.age + P.ex.w - 0.45) * lfU.b.z, 0.0, 1.0);
    R = mix(mix(Y.rgb, Mi.rgb, smoothstep(0.0, 0.45, age)), O.rgb, smoothstep(0.45, 0.85, age));
    let st = smoothstep(0.88, 0.98, e.age) * min(lfU.b.z, 1.0);
    R = mix(R, mix(vec3f(0.2, 0.17, 0.04), vec3f(0.16, 0.09, 0.04), lfHash(e.id + 11u)), st);
    let hv = lfHash(e.id + 3u);
    R *= (0.82 + 0.36 * e.tone) * (0.88 + 0.24 * hv) * vec3f(1.0 + (e.tone - 0.5) * 0.25, 1.0, 1.0 - (e.tone - 0.5) * 0.3);
    R *= P.tint.rgb;
    let tk = mix(1.5, 0.7, smoothstep(0.1, 0.85, age)) * (1.0 - st * 0.6);
    T = R * TR.rgb * tk * vec3f(1.0, 1.0, mix(1.8, 0.5, age)) * lfU.a.y;
    rough = clamp(Y.w + P.ex.z + (e.tone - 0.5) * 0.2 + (hv - 0.5) * 0.12 + (age - 0.45) * 0.25, 0.25, 0.9);
    spec = Mi.w * P.tint.w;
    let vr = lfHash(e.id + 17u) + (age - 0.45) * 0.6 + st;
    layer = f32(u32(O.w) & 15u) * 3.0 + select(select(0.0, 1.0, vr > 0.7), 2.0, vr > 0.95);
    brown = clamp((age - 0.4) * 2.0 + st, 0.0, 1.0) * min(lfU.b.z, 1.5);
    if (e.kind == 0u && dot(e.n, V) < 0.0) {
      R *= UN.rgb; n = -n; nf = -nf; aF = vb; aB = vf; rough = 0.8; spec *= 0.3;
    }
  }
  R *= lfU.a.x; T *= lfU.a.x;
  o.n = n;
  o.uv = vec4f(tp.y * 0.5 + 0.5, tp.x, e.L / max(px, 1e-5), 0.0);
  o.R = vec4f(R, rough); o.T = vec4f(T, vis);
  let CV = vk_cvNear(e.p); let wl = R + T;
  let na = normalize(nf + vec3f(0.0, 0.3, 0.0)); let la = vk_cvLight(CV, e.p, na) * lfU.b.x;
  o.A = vec4f(la * vk_cvAmb(vk_cvDeep(aF, 0.500), wl), spec * lfU.b.y);
  o.B = vec4f(vk_cvBack(la, na) * vk_cvAmb(vk_cvDeep(aB, 0.500), wl), layer);
  o.M = vec4f(vk_cvMS(wl, vk_cvFlu(CV, exp(-tau)) * mix(0.25, 1.0, ext) * 0.35 * lfU.d.x) / max(wl, vec3f(0.02)), brown);
  if (lfU.b.w > 0.5) {
    var dbg = vec3f(vis); if (lfU.b.w > 1.5) { dbg = vec3f(aF); }
    if (lfU.b.w > 2.5) { dbg = vec3f(ext); }
    if (lfU.b.w > 3.5) { dbg = n * 0.5 + 0.5; }
    o.A = vec4f(dbg * 0.5, 0.0); o.R = vec4f(1.0, 1.0, 1.0, 1.0); o.T = vec4f(0.0); o.B = vec4f(0.0, 0.0, 0.0, -1.0);
    o.M = vec4f(0.0);
  }
  return o;
}

@fragment fn fs(i: LfO) -> GOut {
  let L = gSunDir(); let V = normalize(gCam() - i.p); let E = gSunE();
  var n = normalize(i.n);
  var R = i.R.rgb; var T = i.T.rgb; var rough = i.R.w; let vis = i.T.w;
  let lay = i.B.w;
  var cov = 1.0; var ao = 1.0;
  ${
    cls === 'fine'
      ? `
  let tx = textureSample(lfT, lfS, i.uv.xy, i32(max(lay, 0.0)));
  let t2 = textureSample(lfT2, lfS, i.uv.xy, i32(max(lay, 0.0)));
  let dpx = dpdx(i.p); let dpy = dpdy(i.p); let dux = dpdx(i.uv.xy); let duy = dpdy(i.uv.xy);
  if (lay >= 0.0) {
    cov = tx.a;
    if (cov < 0.1) { discard; }
    let k = smoothstep(4.0, 20.0, i.uv.z);
    R *= mix(1.0, tx.r * 2.0, 0.5 + 0.5 * k); T *= mix(1.0, t2.r * 2.0, k);
    let br = t2.b * i.M.w;
    R = mix(R, vec3f(0.16, 0.10, 0.04) * lfU.a.x, br * 0.8); T *= 1.0 - br * 0.7;
    rough = clamp(rough + (t2.g - 0.5) * 0.5 * k, 0.2, 1.0);
    ao = mix(1.0, t2.a, k);
    let dn = (tx.gb * 2.0 - 1.0) * k;
    let p2 = cross(dpy, n); let p1 = cross(n, dpx);
    let tg = p2 * dux.x + p1 * duy.x; let bt = p2 * dux.y + p1 * duy.y;
    let im = inverseSqrt(max(max(dot(tg, tg), dot(bt, bt)), 1e-20));
    n = normalize(n + (tg * dn.x + bt * dn.y) * im);
  }`
      : ''
  }
  let along = select(1.0, mix(0.7, 1.18, clamp(i.uv.y, 0.0, 1.0)), lay >= 0.0);
  let nl = dot(n, L);
  let wr = lfU.d.y;
  let dif = R * clamp((nl + wr) / (1.0 + wr), 0.0, 1.0);
  let thr = T * clamp((-nl + wr * 0.5) / (1.0 + wr * 0.5), 0.0, 1.0);
  let rr = clamp(rough + 0.2 * (1.0 - smoothstep(2.0, 12.0, i.uv.z)), 0.0, 1.0);
  let sp = min(gSpec(n, V, rr, 0.035), vec3f(2.0)) * i.A.w;
  let direct = (dif + thr + sp) * E * (vis * along) + (R + T) * i.M.rgb * along;
  let nv = max(dot(n, V), 0.0);
  let fr = (0.03 + 0.12 * pow(1.0 - nv, 5.0)) * (1.0 - rr * 0.7) * i.A.w;
  let amb = (R * i.A.rgb + T * i.B.rgb + i.A.rgb * fr) * (ao * mix(1.0, along, 0.7));
  let c = direct + amb;
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  return ${cls === 'fine' ? 'gOutAL(c, cov, i.p, i.q, dot(direct, lw) / max(dot(c, lw), 1e-5))' : 'gOutL(c, i.p, i.q, dot(direct, lw) / max(dot(c, lw), 1e-5))'};
}
`;

const liteMain = (cls) => /*wgsl*/ `struct LfO {
  pos: vec4f,
  p: vec3f,
  q: vec3f,
  n: vec3f,
  uv: vec4f,
  R: vec4f,
  T: vec4f,
  A: vec4f,
  B: vec4f,
  M: vec4f,
};

struct LzO { @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) q: vec3f, @location(2) c: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LzO {
  var o: LfO; var z: LzO;
  var e = lfLoad(vi, ii);
  if (!e.ok) { z.pos = vec4f(2.0, 2.0, 2.0, 1.0); return z; }
  let P = lfP[lfC[ii].y];
  let tp = select(TPL[vi % NV], TPF[(max(vi, FAR0) - FAR0) % 3u], e.far);
  let cam = gCam(); let toC = cam - e.p; let dist = length(toC); let V = toC / max(dist, 1e-3);
  let px = gPixel(e.p);
  let tm = gTime() + lfU.c.z; let tp0 = gPrevTime() + lfU.c.z;
  let wk = e.sway * (1.0 - smoothstep(40.0, 90.0, dist));
  let ph = e.ph + P.lo.w;
  var wv = array<vec3f, 2>(vec3f(0.0), vec3f(0.0));
  if (wk > 0.001) { for (var j = 0; j < 2; j++) { wv[j] = lfWind(e.p, wk, ph, P.sz.w, select(tm, tp0, j == 1)); } }
  let w1 = wv[0]; let w0 = wv[1];
  var fl = 0.0; var fl0 = 0.0;
  if (e.kind == 0u && dist < 45.0) {
    let h = lfHash(e.id);
    let gate = (0.25 + 0.75 * smoothstep(0.3, 0.8, lfNoise(tm * 0.8 + ph * 31.0 + h * 2.0))) * lfU.a.w * min(1.2, length(gWind().xz) / 5.0) * wk;
    let fq = 18.0 + 16.0 * h;
    let jt = h * 500.0; fl = (lfNoise(tm * fq * 0.3 + jt) - 0.5) * 1.3 * gate;
    fl0 = (lfNoise(tp0 * fq * 0.3 + jt) - 0.5) * 1.3 * gate;
  }
  var e0 = e;
  e.n = normalize(e.n + e.s * fl + e.d * fl * 0.3); e.d = normalize(e.d - e.n * dot(e.n, e.d)); e.s = cross(e.n, e.d);
  e0.n = normalize(e0.n + e0.s * fl0 + e0.d * fl0 * 0.3); e0.d = normalize(e0.d - e0.n * dot(e0.n, e0.d));
  e0.s = cross(e0.n, e0.d);
  let sh = lfShape(e, tp, V, px);
  let w = sh[0] + w1;
  o.q = lfShape(e0, tp, V, px)[0] + w0;
  o.p = w; o.pos = gViewProj() * vec4f(w, 1.0);

  let L = gSunDir();
  let b = e.ty * 6u;
  let Y = lfU.ty[b + 1u]; let Mi = lfU.ty[b + 2u]; let O = lfU.ty[b + 3u]; let TR = lfU.ty[b + 4u];
  let UN = lfU.ty[b + 5u];
  let rel = e.p - P.o.xyz; let lh = max(length(L.xz), 0.05);
  let tH = (P.ex.x * 1.2 - dot(rel.xz, L.xz / lh)) / lh; let tV = (P.ex.y * 1.1 - rel.y) / max(L.y, 0.1);
  let ext = mix(1.0, gSunVis1(e.p + L * (clamp(min(tH, tV), 0.0, 8.0) + 0.5)), lfU.c.y);
  let ss_ = lfU.a.z;
  let tau = e.sun * e.sun * 8.0 * ss_;
  let vis = exp(-tau) * ext;
  let vf = pow(max(e.vf, 1e-3), ss_); let vb = pow(max(e.vb, 1e-3), ss_);

  var n = sh[1];
  var R: vec3f; var T = vec3f(0.0); var rough = 0.8; var spec = 0.2; var layer = -1.0; var brown = 0.0;
  var aF = vf; var aB = vb; var nf = e.n;
  if (e.kind == 1u) {
    R = mix(vec3f(0.10, 0.10, 0.05), vec3f(0.10, 0.085, 0.07), smoothstep(0.1, 0.6, e.age));
    R = mix(R, vec3f(0.24, 0.22, 0.165), smoothstep(0.85, 1.0, e.age));
    nf = normalize(V + vec3f(0.0, 0.5, 0.0));
  } else {
    let age = clamp(0.45 + (e.age + P.ex.w - 0.45) * lfU.b.z, 0.0, 1.0);
    R = mix(mix(Y.rgb, Mi.rgb, smoothstep(0.0, 0.45, age)), O.rgb, smoothstep(0.45, 0.85, age));
    let st = smoothstep(0.88, 0.98, e.age) * min(lfU.b.z, 1.0);
    R = mix(R, mix(vec3f(0.2, 0.17, 0.04), vec3f(0.16, 0.09, 0.04), lfHash(e.id + 11u)), st);
    let hv = lfHash(e.id + 3u);
    R *= (0.82 + 0.36 * e.tone) * (0.88 + 0.24 * hv) * vec3f(1.0 + (e.tone - 0.5) * 0.25, 1.0, 1.0 - (e.tone - 0.5) * 0.3);
    R *= P.tint.rgb;
    let tk = mix(1.5, 0.7, smoothstep(0.1, 0.85, age)) * (1.0 - st * 0.6);
    T = R * TR.rgb * tk * vec3f(1.0, 1.0, mix(1.8, 0.5, age)) * lfU.a.y;
    rough = clamp(Y.w + P.ex.z + (e.tone - 0.5) * 0.2 + (hv - 0.5) * 0.12 + (age - 0.45) * 0.25, 0.25, 0.9);
    spec = Mi.w * P.tint.w;
    let vr = lfHash(e.id + 17u) + (age - 0.45) * 0.6 + st;
    layer = f32(u32(O.w) & 15u) * 3.0 + select(select(0.0, 1.0, vr > 0.7), 2.0, vr > 0.95);
    brown = clamp((age - 0.4) * 2.0 + st, 0.0, 1.0) * min(lfU.b.z, 1.5);
    if (e.kind == 0u && dot(e.n, V) < 0.0) {
      R *= UN.rgb; n = -n; nf = -nf; aF = vb; aB = vf; rough = 0.8; spec *= 0.3;
    }
  }
  R *= lfU.a.x; T *= lfU.a.x;
  o.n = n;
  o.uv = vec4f(tp.y * 0.5 + 0.5, tp.x, e.L / max(px, 1e-5), 0.0);
  o.R = vec4f(R, rough); o.T = vec4f(T, vis);
  let CV = vk_cvNear(e.p); let wl = R + T;
  let na = normalize(nf + vec3f(0.0, 0.3, 0.0)); let la = vk_cvLight(CV, e.p, na) * lfU.b.x;
  o.A = vec4f(la * vk_cvAmb(vk_cvDeep(aF, 0.500), wl), spec * lfU.b.y);
  o.B = vec4f(vk_cvBack(la, na) * vk_cvAmb(vk_cvDeep(aB, 0.500), wl), layer);
  o.M = vec4f(vk_cvMS(wl, vk_cvFlu(CV, exp(-tau)) * mix(0.25, 1.0, ext) * 0.35 * lfU.d.x) / max(wl, vec3f(0.02)), brown);
  if (lfU.b.w > 0.5) {
    var dbg = vec3f(vis); if (lfU.b.w > 1.5) { dbg = vec3f(aF); }
    if (lfU.b.w > 2.5) { dbg = vec3f(ext); }
    if (lfU.b.w > 3.5) { dbg = n * 0.5 + 0.5; }
    o.A = vec4f(dbg * 0.5, 0.0); o.R = vec4f(1.0, 1.0, 1.0, 1.0); o.T = vec4f(0.0); o.B = vec4f(0.0, 0.0, 0.0, -1.0);
    o.M = vec4f(0.0);
  }
  let E = gSunE(); let nn = normalize(o.n); let nl = dot(nn, L); let wr = lfU.d.y;
  let along = select(1.0, mix(0.7, 1.18, clamp(o.uv.y, 0.0, 1.0)), o.B.w >= 0.0 );
  let dif = R * clamp((nl + wr) / (1.0 + wr), 0.0, 1.0);
  let thr = T * clamp((-nl + wr * 0.5) / (1.0 + wr * 0.5), 0.0, 1.0);
  let rr = clamp(rough + 0.2 * (1.0 - smoothstep(2.0, 12.0, o.uv.z)), 0.0, 1.0);
  let sp = min(gSpec(nn, V, rr, 0.035), vec3f(2.0)) * o.A.w;
  let direct = (dif + thr + sp) * E * (o.T.w * along) + (R + T) * o.M.rgb * along;
  let nv = max(dot(nn, V), 0.0);
  let fr = (0.03 + 0.12 * pow(1.0 - nv, 5.0)) * (1.0 - rr * 0.7) * o.A.w;
  let am = (R * o.A.rgb + T * o.B.rgb + o.A.rgb * fr) * mix(1.0, along, 0.7);
  let c = direct + am; let lw = vec3f(0.2126, 0.7152, 0.0722);
  z.pos = o.pos; z.p = o.p; z.q = o.q; z.c = vec4f(c, dot(direct, lw) / max(dot(c, lw), 1e-5));
  return z;
}

@fragment fn fs(i: LzO) -> GOut { return gOutL(i.c.rgb, i.p, i.q, i.c.w); }
`;

const CARD = /*wgsl*/ `
fn lfCard(e: LfEl, t: vec2f, V: vec3f) -> array<vec3f, 3> {
  let c = e.p + e.d * (e.L * 0.5);
  var d = e.d;
  let dv = dot(d, V);
  var up = d - V * dv;
  let ul = length(up);
  if (ul < 0.05) { up = cross(V, e.s); }
  up = normalize(up);
  d = normalize(mix(d, up, 0.65));
  var s = cross(d, V); let sl = length(s); s = select(e.s, s / max(sl, 1e-4), sl > 1e-3);
  let p = c + d * ((t.x - 0.5) * e.L) + s * (t.y * e.W * 0.5);
  return array<vec3f, 3>(p, s, d);
}

struct LkO {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) p: vec3f,
  @location(2) q: vec3f,
  @location(3) sun: vec3f,
  @location(4) amb: vec3f,
  @location(5) tr: vec4f,
  @location(6) @interpolate(flat) k: vec2f,
};

fn lkCore(e: LfEl) -> bool { return lfU.ty[e.ty * 6u + 5u].w >= 1.0 && e.age > 0.85 && e.age < 0.95; }
fn lkSet(e: LfEl) -> f32 {
  let code = u32(lfU.ty[e.ty * 6u + 3u].w);
  var tset = (code >> 4u) & 15u;
  if (e.kind == 2u) { tset = (code >> 8u) & 15u; }
  if (e.far || lkCore(e)) { tset = (code >> 12u) & 15u; }
  return f32(tset * 3u + u32(lfHash(e.id + 17u) * 2.999));
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LkO {
  var o: LkO;
  let e = lfLoad(vi, ii);
  if (!e.ok) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let P = lfP[lfC[ii].y];
  let tp = TPL[vi % NV];
  let c = e.p + e.d * (e.L * 0.5);
  let toC = gCam() - c; let dist = length(toC); let V = toC / max(dist, 1e-3);
  let cd = lfCard(e, tp, V);
  let wk = e.sway * (1.0 - smoothstep(50.0, 110.0, dist)) * (0.85 + 0.3 * tp.x);
  let ph = e.ph + P.lo.w;
  var wv = array<vec3f, 2>(vec3f(0.0), vec3f(0.0));
  if (wk > 0.001) {
    for (var j = 0; j < 2; j++) {
      wv[j] = lfWind(c, wk, ph, P.sz.w, select(gTime(), gPrevTime(), j == 1) + lfU.c.z);
    }
  }
  let w = cd[0] + wv[0];
  o.q = cd[0] + wv[1]; o.p = w; o.pos = gViewProj() * vec4f(w, 1.0);
  let L = gSunDir(); let E = gSunE();
  let b = e.ty * 6u;
  let Y = lfU.ty[b + 1u]; let Mi = lfU.ty[b + 2u]; let O = lfU.ty[b + 3u]; let TR = lfU.ty[b + 4u];
  let UN = lfU.ty[b + 5u];
  let kind = floor(UN.w); let tipK = fract(UN.w) / 0.9;
  let rel = c - P.o.xyz; let lh = max(length(L.xz), 0.05);
  let tH = (P.ex.x * 1.2 - dot(rel.xz, L.xz / lh)) / lh; let tV = (P.ex.y * 1.1 - rel.y) / max(L.y, 0.1);
  let ext = mix(1.0, gSunVis1(c + L * (clamp(min(tH, tV), 0.0, 8.0) + 0.5)), lfU.c.y);
  let vl = dot(V, L);
  let hide = smoothstep(0.3, 1.0, vl);
  let leafy = kind < 0.5;
  let tau = e.sun * e.sun * 8.0 * lfU.a.z * mix(1.0, select(0.8, 1.0, leafy), hide);
  let core = lkCore(e);
  let grad = select(select(mix(0.78, 1.14, tp.x), mix(0.65, 1.2, tp.x), e.far), 1.0, core);
  let vis = min(exp(-tau) * grad, 1.0) * ext;
  let sky = min(pow(max(e.vf, 1e-3), lfU.a.z) * select(mix(0.86, 1.1, tp.x), 1.0, core), 1.0);
  let age = clamp(0.45 + (e.age + P.ex.w - 0.45) * lfU.b.z, 0.0, 1.0);
  var R: vec3f; var youth: f32;
  if (kind > 0.5) {
    R = mix(O.rgb, Y.rgb, e.tone);
    R = mix(R, vec3f(0.10, 0.085, 0.058), step(0.95, e.age));
    youth = clamp(1.0 - e.age / 0.8, 0.0, 1.0) * tipK;
  } else {
    R = mix(mix(Y.rgb, Mi.rgb, smoothstep(0.0, 0.45, age)), O.rgb, smoothstep(0.45, 0.85, age));
    R *= (0.82 + 0.36 * e.tone) * vec3f(1.0 + (e.tone - 0.5) * 0.25, 1.0, 1.0 - (e.tone - 0.5) * 0.3);
    youth = tipK * clamp(0.4 + sky, 0.0, 1.0);
  }
  R *= P.tint.rgb * lfU.a.x * TR.w * (0.93 + 0.14 * lfHash(e.id + 3u));
  let bulge = select(select(0.5, 0.65, e.far), 0.3, core);
  let n = normalize(e.n + cd[1] * tp.y * bulge + cd[2] * (tp.x - 0.45) * bulge);
  let nl = dot(n, L);
  let gx = 0.5 + 0.5 * vl;
  let gR = 0.6667 * gx * sqrt(gx) * (1.0 - 0.23 * (1.0 - gx));
  let dif = mix(clamp((nl + 0.4) / 1.4, 0.0, 1.0) * 0.9, gR * 1.25, select(0.4, 0.25, leafy)) * (1.0 + select(0.2, 0.0, leafy) * hide);
  o.sun = R * E * (dif * vis);
  let hv = normalize(L + V);
  o.sun += E * (pow(max(dot(n, hv), 0.0), 12.0) * 0.006 * lfU.b.y * vis);
  let fwd = pow(max(-vl, 0.0), 4.0);
  let thru = (clamp(0.3 - nl * 0.7, 0.0, 1.0) * 0.6 + fwd * 0.7);
  o.tr = vec4f(R * TR.rgb * E * (thru * vis * lfU.a.y), youth * mix(0.25, 1.3, tp.x));
  o.amb = R * gCanopy(c, normalize(n + vec3f(0.0, 0.5, 0.0))) * vk_cvAmb(vk_cvDeep(sky, 0.500), R * 1.6) * lfU.b.x;
  let flip = select(1.0, -1.0, lfHash(e.id + 5u) > 0.5);
  o.uv = vec2f(0.5 + tp.y * 0.5 * flip, tp.x);
  o.k = vec2f(lkSet(e), 0.0);
  if (lfU.b.w > 0.5) {
    var dbg = vec3f(vis); if (lfU.b.w > 1.5) { dbg = vec3f(sky); }
    if (lfU.b.w > 2.5) { dbg = vec3f(ext); }
    if (lfU.b.w > 3.5) { dbg = n * 0.5 + 0.5; }
    o.amb = dbg * 0.5; o.sun = vec3f(0.0); o.tr = vec4f(0.0); o.k.y = 1.0;
  }
  return o;
}

@fragment fn fs(i: LkO) -> GOut {
  let t = textureSampleBias(lfK, lfS, i.uv, i32(i.k.x + 0.5), -0.7);
  let a = clamp((t.a - 0.5) * 3.0 + 0.5, 0.0, 1.0);
  if (a < 0.02) { discard; }
  var c = i.sun + i.amb; var dl = i.sun;
  if (i.k.y < 0.5) {
    let l = clamp(1.0 + (t.r * 4.0 - 1.0) * lfU.c.x, 0.05, 2.6);
    let y = clamp(mix(0.6, 1.0, sqrt(t.g)) * i.tr.w * 1.4 * lfU.b.z, 0.0, 1.3);
    let tip = mix(vec3f(1.0), vec3f(1.85, 1.62, 1.0), y);
    let f = i.sun * l * tip + i.amb * mix(1.0, l, 0.6) + i.tr.rgb * (0.4 + 0.6 * l);
    c = mix(f, c * vec3f(1.3, 0.95, 1.5) * mix(1.0, l, 0.6), t.b);
    dl = i.sun * l * tip + i.tr.rgb * (0.4 + 0.6 * l);
  }
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  return gOutAL(c, a, i.p, i.q, dot(dl, lw) / max(dot(c, lw), 1e-5));
}

struct LkS { @builtin(position) pos: vec4f, @location(0) uv: vec3f };
@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LkS {
  let e = lfLoad(vi, ii);
  if (!e.ok) { return LkS(vec4f(2.0, 2.0, 2.0, 1.0), vec3f(0.0)); }
  let tp = TPL[vi % NV];
  return LkS(gShadowClip(lfCard(e, tp, gSunDir())[0]), vec3f(0.5 + tp.y * 0.5, tp.x, lkSet(e)));
}
@fragment fn fsShadow(i: LkS) {
  if (textureSampleLevel(lfK, lfS, i.uv.xy, i32(i.uv.z + 0.5), 2.0).a < 0.4) { discard; }
}
`;
