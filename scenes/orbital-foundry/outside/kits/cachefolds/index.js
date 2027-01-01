const G = globalThis;
let on = false;
const C = [0.42, 0.25, 0.2].map((v) => v - 0.045 * 0.8);
const SIDE = [
  [1, 2, 2],
  [1, 2, 2],
  [0, 2, 1],
  [0, 2, 1],
  [0, 1, 0],
  [0, 1, 3],
];
const AT = [
  [0.78, 0.78, 0],
  [1.12, 0, 1],
  [0, 0.88, 0],
  [0.78, 0, 1],
  [0, 0, 0],
  [0, 0.44, 0],
];
const S = 1.47,
  PAD = 0.006,
  SIZE = 512,
  CUT = 0.2,
  HR = 1.3,
  GR = [130, 260, 260];
const f6 = (v) => (+v).toFixed(6);
const FACES = SIDE.map(([u, v, k], i) => ({
  sd: 23 + i * 37,
  k,
  ex: C[u],
  ey: C[v],
  ez: k === 3 ? 0.5 : 0.9,
  at: AT[i],
}));
const TAB = `const cf_A = array<vec4f, 6>(${FACES.map((F) => `vec4f(${f6(F.ex)}, ${f6(F.ey)}, ${f6(F.ez)}, ${F.sd}.0)`).join(', ')});
const cf_B = array<vec4f, 6>(${FACES.map((F) => `vec4f(${f6(F.at[0] + PAD)}, ${f6(F.at[1] + PAD)}, ${F.at[2]}.0, ${F.k}.0)`).join(', ')});
`;
const BAKE = `${TAB}
fn cf_u(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn cf_h2(c: vec2i, s: u32) -> vec2f { let h = cf_u((bitcast<u32>(c.x) * 1597334677u) ^ cf_u((bitcast<u32>(c.y) * 3812015801u) ^ s)); return vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65535.0; }
fn cf_ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn cf_1(q: vec2f, d: vec2f, L: f32, bw: f32, w: f32, k: f32) -> f32 {
  let u = dot(q, d) / L; if (abs(u) >= 1.0) { return 0.0; }
  let v = dot(q, vec2f(-d.y, d.x)) + (u * u - 0.3) * bw;
  let env = (1.0 - u * u); let x = v / w;
  return (-exp(-x * x * 1.6) + 0.55 * exp(-(x - 1.8) * (x - 1.8) * 0.5)) * env * env * k;
}
//                                                                                            
fn cf_f(p: vec2f, st: vec2f, cell: f32, ang: f32, jit: f32, lo: f32, hi: f32, s: u32) -> vec4f {
  let c0 = vec2i(floor(p / cell)); var o = vec3f(0.0); var best = -1.0; var need = hi;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = c0 + vec2i(i, j); let b = cf_h2(c, s + 7u);
    if (b.x > hi || b.x <= lo) { continue; }
    let a = cf_h2(c, s);
    let q = p - (vec2f(c) + 0.15 + 0.7 * a) * cell;
    let th = ang + (b.y - 0.5) * jit; let d = vec2f(cos(th), sin(th));
    let L = cell * (0.45 + 0.75 * a.x * a.y + 0.3 * b.x);
    let bw = L * (a.y - 0.5) * 0.5; let w = cell * (0.09 + 0.08 * a.x); let k = 0.5 + 0.8 * b.y;
    let h = cf_1(q, d, L, bw, w, k);
    let r = vec3f(h, (cf_1(q + vec2f(st.x, 0.0), d, L, bw, w, k) - h) / 0.0025, (cf_1(q + vec2f(0.0, st.y), d, L, bw, w, k) - h) / 0.0025);
    o += r;
    //                                                                     
    let u = dot(q, d) / L; let x = (dot(q, vec2f(-d.y, d.x)) + (u * u - 0.3) * bw) / w - 0.8;
    let sc = abs(h) * 20.0 + length(r.yz) * cell * 0.1 + exp(-x * x * 0.1 - max(abs(u) - 0.8, 0.0) * 8.0) * 0.05;
    if (sc > best) { best = sc; need = b.x; }
  } }
  return vec4f(o, need);
}
//                                                        
fn cf_s(p: vec2f) -> vec4f {
  let cell = 0.06; let c0 = vec2i(floor(p / cell)); var o = vec4f(0.0, 1.0, 0.0, 1.0); var b1 = -1.0; var b2 = -1.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = c0 + vec2i(i, j); let b = cf_h2(c, 98u);
    if (b.x > 0.3) { continue; }
    let a = cf_h2(c, 91u);
    let q = p - (vec2f(c) + 0.15 + 0.7 * a) * cell;
    let th = 0.1 + (b.y - 0.5) * 0.7; let d = vec2f(cos(th), sin(th));
    let L = cell * (0.45 + 0.75 * a.x * a.y + 0.3 * b.x);
    let bw = L * (a.y - 0.5) * 0.5; let w = cell * (0.09 + 0.08 * a.x);
    let h = cf_1(q, d, L, bw, w, 0.5 + 0.8 * b.y);
    let u = dot(q, d) / L; let x = (dot(q, vec2f(-d.y, d.x)) + (u * u - 0.3) * bw) / w - 0.8;
    let sc = abs(h) * 20.0 + exp(-x * x * 0.1 - max(abs(u) - 0.8, 0.0) * 8.0) * 0.05;
    if (sc > b1) { o = vec4f(h, b.x, o.xy); b2 = b1; b1 = sc; } else if (sc > b2) { o = vec4f(o.xy, h, b.x); b2 = sc; }
  } }
  return o;
}
fn cf_e(v: f32, r: f32) -> f32 { return 128.0 / 255.0 + clamp(v / r, -1.0, 1.0) * (127.0 / 255.0); }
fn bake(t: vec2f, px: vec2f, layer: u32) -> vec4f {
  let m = t * ${f6(S)}; var n = 6u; var uv = vec2f(0.0);
  for (var i = 0u; i < 6u; i++) {
    let A = cf_A[i]; let B = cf_B[i]; var l = m - B.xy; if (B.z > 0.5) { l = l.yx; }
    if (all(l > vec2f(-${f6(PAD)})) && all(l < A.xy * 2.0 + ${f6(PAD)})) { n = i; uv = l - A.xy; break; }
  }
  if (layer == 5u) {
    if (n > 5u) { return vec4f(128.0 / 255.0, 1.0, 128.0 / 255.0, 1.0); }
    let vr = u32(cf_B[n].w); let r = cf_s(select(uv, uv.yx, vr == 2u || vr == 0u) + 9.0);
    return vec4f(cf_e(r.x, ${f6(HR)}), saturate(r.y / 0.3), cf_e(r.z, ${f6(HR)}), saturate(r.w / 0.3));
  }
  if (n > 5u) { return vec4f(vec3f(128.0 / 255.0), 1.0); }
  let A = cf_A[n]; let vr = u32(cf_B[n].w); let sd = u32(A.w); let seed = A.w * 0.731;
  let q = uv + vec2f(seed, seed * 1.7);
  let de = A.xy - abs(uv); let near = 1.0 - cf_ss(0.02, 0.16, min(de.x, de.y));
  let ang = select(select(1.3, 0.25, vr == 0u), 1.57, vr == 2u) + (A.w - 128.0) * 0.004;
  let top = clamp(A.z * (0.22 + 0.4 * near + 0.25), 0.0, 1.0);
  let e = vec2f(0.0025); var r = vec4f(0.0, 0.0, 0.0, 1.0); var g = ${f6(GR[0])}; var sc = 1.0;
  let odd = (layer & 1u) == 1u;
  if (layer < 2u) {
    r = cf_f(q, e, 0.13, ang, 1.6, select(-1.0, ${f6(CUT)}, odd), select(min(${f6(CUT)}, top), top, odd), sd);
  } else if (layer < 4u) {
    sc = 0.5; g = ${f6(GR[1])};
    r = cf_f(q + 3.1, e, 0.055, ang + 0.9, 2.4, select(-1.0, ${f6(CUT / 2)}, odd), select(min(${f6(CUT / 2)}, top * 0.5), top * 0.5, odd), sd + 40u);
  } else {
    g = ${f6(GR[2])};
    if (vr == 1u) { r = cf_f(q * vec2f(1.0, 0.55) + 5.3, e * vec2f(1.0, 0.55), 0.07, 1.57, 0.7, -1.0, 0.35 + 0.5 * cf_ss(0.1, 0.9, abs(uv.x) / A.x), sd + 80u); }
    else if (vr == 2u) { r = cf_f(q * vec2f(0.55, 1.0) + 2.1, e * vec2f(0.55, 1.0), 0.06, 0.0, 0.6, -1.0, 0.7, sd + 80u); }
  }
  return vec4f(cf_e(r.x, ${f6(HR)}), cf_e(r.y, g), cf_e(r.z, g), saturate(r.w / sc));
}`;
if (typeof window !== 'undefined') {
  if (!G.__texkit) await import(new URL('../../../lib/texkit.js', import.meta.url).href);
  if (G.__texkit?.textures && !G.__cfg?.tex?.off && !G.__texkitReg?.sealed) {
    const z = 128 / 255;
    G.__texkit.textures('cachef', {
      folds: {
        width: SIZE,
        height: SIZE,
        layers: 6,
        format: 'rgba8',
        wrap: 'clamp',
        compress: false,
        fallback: [z, z, z, 1],
        bake: BAKE,
      },
    });
    on = true;
  }
}
const K = (r) => f6((r * 255) / 127);
const READ = `
fn cf_at(sd: u32, uv: vec2f) -> vec2f {
  let n = min((max(sd, 23u) - 23u) / 37u, 5u); var A = vec4f(0.0);
  ${FACES.map((F, i) => `if (n == ${i}u) { A = vec4f(${[F.ex, F.ey, F.at[0] + PAD, F.at[1] + PAD].map(f6).join(', ')}); }`).join('\n  ')}
  var l = clamp(uv, -A.xy, A.xy) + A.xy; if (${FACES.map((F, i) => (F.at[2] ? `n == ${i}u` : ''))
    .filter(Boolean)
    .join(' || ')}) { l = l.yx; }
  return (A.zw + l) * ${f6(1 / S)};
}
fn cf_get(r: vec4f, dens: f32) -> vec3f { return (r.xyz - 128.0 / 255.0) * step(r.w, dens + 0.002); }
fn cf_two(t: vec2f, k: u32, g: f32, dens: f32) -> vec3f {
  let a = tx_layer(TX_cachef_folds, t, k, vec2f(0.0), vec2f(0.0)); let b = tx_layer(TX_cachef_folds, t, k + 1u, vec2f(0.0), vec2f(0.0));
  return (cf_get(a, dens) + cf_get(b, dens)) * vec3f(${K(HR)}, g * ${f6(255 / 127)}, g * ${f6(255 / 127)});
}
fn cf_buckle(t: vec2f) -> vec3f { return (tx_layer(TX_cachef_folds, t, 4u, vec2f(0.0), vec2f(0.0)).xyz - 128.0 / 255.0) * vec3f(${K(HR)}, ${K(GR[2])}, ${K(GR[2])}); }
fn cf_scuff(t: vec2f, wear: f32) -> f32 {
  let r = tx_layer(TX_cachef_folds, t, 5u, vec2f(0.0), vec2f(0.0)); let h = (r.xz - 128.0 / 255.0) * step(r.yw, vec2f(wear + 0.002));
  return (h.x + h.y) * ${K(HR)};
}
`;
const tri = (n, p, x, y, a) =>
  `let ${n}0 = osf_fold(${p}, ${a}); let ${n}1 = osf_fold(${p} + vec2f(${x}, 0.0), ${a}); let ${n}2 = osf_fold(${p} + vec2f(0.0, ${y}), ${a});`;
const T4 = [
  ['h', tri('h', 'q', 'ep', 'ep', '0.13, ang, 1.6, dens, sd'), `cf_two(cfT, 0u, ${f6(GR[0])}, dens)`],
  [
    'g',
    tri('g', 'q + 3.1', 'ep', 'ep', '0.055, ang + 0.9, 2.4, dens * 0.5, sd + 40u'),
    `cf_two(cfT, 2u, ${f6(GR[1])}, dens)`,
  ],
  ['b', tri('b', 'bq', 'ep', 'ep * 0.55', '0.07, 1.57, 0.7, bd, sd + 80u'), 'cf_buckle(cfT)'],
  ['b', tri('b', 'bq', 'ep * 0.55', 'ep', '0.06, 0.0, 0.6, 0.7, sd + 80u'), 'cf_buckle(cfT)'],
];
const SCUFF = 'let sc = osf_fold(rp + 9.0, 0.06, 0.1, 0.7, 0.3 * wear, 91u);';
const FN = 'fn osf_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {';
/*                                                                                                               */
function cacheFolds(src) {
  if (src.includes('fn cf_get(') || ![FN, SCUFF, ...T4.map((t) => t[1])].every((a) => src.includes(a))) return src;
  let s = src.replace(FN, () => READ + FN);
  for (const [n, live, get] of T4)
    s = s.replace(
      live,
      () =>
        `${n === 'h' ? 'let cfT = cf_at(sd, uv); ' : ''}let ${n}F = ${get}; let ${n}0 = ${n}F.x; let ${n}1 = ${n}0 + ${n}F.y * ep; let ${n}2 = ${n}0 + ${n}F.z * ep;`,
    );
  return s.replace(SCUFF, () => 'let sc = cf_scuff(cf_at(sd, uv), wear);');
}

export function setup() {
  const K = Symbol.for('of.oneCall'),
    one = G[K];
  if (!on || !one) return;
  G[K] = (...a) => {
    const r = one(...a),
      H = G.__forgeSurf,
      d = H && Object.getOwnPropertyDescriptor(H, 'wgsl');
    if (!d || d.configurable === false || d.get?.of === cacheFolds) return r;
    let cur = d.value,
      from,
      to;
    const get = () => {
      const w = d.get ? d.get.call(H) : cur;
      if (typeof w !== 'string') return w;
      if (w !== from) {
        from = w;
        to = cacheFolds(w);
      }
      return to;
    };
    get.of = cacheFolds;
    Object.defineProperty(H, 'wgsl', {
      configurable: true,
      enumerable: true,
      get,
      set: (v) => {
        if (v === to && from !== undefined) v = from;
        if (d.set) d.set.call(H, v);
        else cur = v;
      },
    });
    return r;
  };
}
