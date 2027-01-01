import '../../../join-share/files.js';
import * as L2 from '../../l2/kit.js';
import { PIECES } from './payload-layout.js';
import { FOIL_SPEC, SIDE, MAP, SLOPE, TAB, GEN } from './foil-field.js';
const TUNE = { sharp: 1, crinkle: 1.2, fan: 1.2, bay: 1, film: 0.9, ...(globalThis.__cfg?.foilFine || {}) },
  f = (v) => (+v).toFixed(6),
  FINE_TEXEL = 14e-5,
  RANGE = 0.3,
  BAY_RANGE = 0.6,
  ZERO = 128 / 255;
function layout() {
  const rows = [],
    seen = new Set();
  return (
    PIECES.forEach((p, i) => {
      const [cx, cy, sx, sy] = TAB[i],
        key = cx + ',' + cy;
      if (seen.has(key) || i === 4) return;
      seen.add(key);
      const t = p.ties.map(([u, v]) => [cx + u * sx, cy + v * sy]);
      for (; t.length < 6;) t.push([9, 9]);
      rows.push(
        [cx, cy, (p.w / 2) * sx, (p.d / 2) * sy],
        [...t[0], ...t[1]],
        [...t[2], ...t[3]],
        [...t[4], p.seed, Math.min(sx, sy)],
      );
    }),
    rows.push([GEN[0], GEN[1], GEN[2], GEN[2]], [9, 9, 9, 9], [9, 9, 9, 9], [9, 9, 77, -1]),
    rows
  );
}
const DETAIL = `
const E0 = ${f(SIDE / MAP)};
const PER = ${f(SIDE)};
fn fh(c: vec2f, s: f32) -> vec3f {
  var p = fract(vec3f(c.x, c.y, c.x) * vec3f(0.1031, 0.1030, 0.0973) + s * 0.0137);
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
//                                               
fn fzig(x: f32, k: f32) -> vec2f {
  let i = floor(x); let a = fh(vec2f(i, k), 3.0).x; let b = fh(vec2f(i + 1.0, k), 3.0).x;
  return vec2f(mix(a, b, x - i) - 0.5, b - a);
}
fn fg(p: vec2f) -> vec2f { return (tx_map(0u, p).xy * 2.0 - 1.0) * ${f(SLOPE)}; }
//                                                    
fn fprof(x: f32, w0: f32, a: f32, tx: f32) -> f32 {
  let wf = w0 * select(0.8, 1.2, x > 0.0);
  let w = max(wf, tx * 1.6);
  let c = saturate(1.0 - abs(x) / w);
  return -clamp(x / (tx * 0.9 + 0.00008), -1.0, 1.0) * (0.65 + 0.35 * c) * smoothstep(0.0, 0.6, c) * a * (wf / w) * select(1.15, 0.85, x > 0.0);
}
var<private> fT: array<vec2f, 5>;
var<private> fB: vec4f;
var<private> fG: f32;
//                                                 
fn fstress(p: vec2f) -> vec3f {
  if (fG < 0.0) { return vec3f(0.5, 0.0, 0.0); }
  var near = 9.0; var d = vec2f(0.0);
  for (var i = 0; i < 5; i++) { let o = p - fT[i]; let l = length(o); if (l < near) { near = l; d = o / max(l, 1e-5); } }
  let ed = fB.zw - abs(p - fB.xy);
  let edge = (1.0 - smoothstep(0.0, 0.06, min(ed.x, ed.y))) * fG;
  let pull = 1.0 - smoothstep(0.015, 0.12, near);
  let act = saturate(length(fg(p + vec2f(0.004, 0.003)) - fg(p - vec2f(0.004, 0.003))) * 4.0 + length(fg(p + vec2f(-0.003, 0.004)) - fg(p - vec2f(-0.003, 0.004))) * 4.0);
  return vec3f(saturate(max(pull, max(edge * 0.6, act * 0.7))), d * pull);
}
//                                                                                          
fn fbundle(p: vec2f, G: f32, w: f32, a: f32, seed: f32, tx: f32, wrap: f32) -> vec3f {
  let base = floor(p / G - 0.5);
  var o = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let cell = base + vec2f(f32(i & 1), f32(i >> 1u));
    var id = cell;
    if (wrap > 0.0) { id = cell - wrap * floor(cell / wrap); }
    let h = fh(id, seed);
    let c = (cell + 0.35 + 0.3 * h.xy) * G;
    let q = p - c;
    if (dot(q, q) > G * G * 0.72) { continue; }
    let st = fstress(c);
    let on = smoothstep(h.z * 0.7, h.z * 0.7 + 0.3, st.x + 0.15);
    if (on <= 0.0) { continue; }
    let hm = fh(id, seed + 5.0);
    let ra = fh(id, seed + 17.0).x * 6.2832;
    let d = normalize(st.yz * 1.6 + vec2f(cos(ra), sin(ra)) * (1.0 - 0.6 * length(st.yz)) + 1e-4);
    let n = vec2f(-d.y, d.x);
    let u = dot(q, d); let v = dot(q, n);
    let L0 = G * (0.45 + 0.2 * hm.x);
    let seg = G * 0.34; let kz = G * 0.11;
    let z0 = fzig(u / seg + hm.y * 20.0, h.x * 50.0);
    let sg0 = select(-1.0, 1.0, hm.z > 0.45);
    let facet = 1.0 + 0.6 * fzig(u / seg + hm.y * 20.0 + 0.5, h.y * 40.0).x;
    for (var j = 0; j < 3; j++) {
      var tilt = z0.y * kz / seg; var x = v - z0.x * kz; var ww = w * (0.8 + 0.5 * hm.y); var amp = a * sg0 * facet;
      var env = 1.0 - smoothstep(0.3, 1.0, abs(u / L0));
      if (j > 0) {
        let hl = fh(id + f32(j) * 13.0, seed + 9.0);
        if (hl.z < 0.3) { continue; }
        let u0 = (hl.x - 0.6) * L0; let L1 = L0 * (0.45 + 0.5 * hl.y);
        let s = (u - u0) / L1;
        let zb = fzig(u0 / seg + hm.y * 20.0, h.x * 50.0).x * kz;
        tilt = select(-1.0, 1.0, j == 1) * (0.3 + 0.4 * hl.z);
        x = v - zb - tilt * (u - u0);
        ww *= 0.8; amp = a * sg0 * 0.8; env = smoothstep(-0.05, 0.15, s) * (1.0 - smoothstep(0.3, 1.0, s));
      }
      let il = inverseSqrt(1.0 + tilt * tilt);
      x *= il;
      if (env <= 0.0 || abs(x) > max(ww * 1.25, tx * 1.6)) { continue; }
      amp *= env * on;
      o += vec3f((n - d * tilt) * il * fprof(x, ww * (0.55 + 0.45 * env), amp, tx), max(-amp, 0.0) * saturate(1.0 - abs(x) / ww));
    }
  }
  return o;
}
fn fenc(g: vec2f, r: f32, c: f32, l: f32) -> vec4f { return vec4f(clamp(g / r, vec2f(-1.0), vec2f(1.0)) * 0.498 + ${f(ZERO)}, saturate(c), saturate(l)); }

//                                                                                                  
fn fpatch(uv: vec2f, off: vec2f) -> vec2f {
  let n = 4.0; let G = PER / n;
  let base = floor(uv / G - 0.5);
  var acc = vec2f(0.0); var ws = 0.0; var w2 = 0.0;
  for (var i = 0; i < 4; i++) {
    let cell = base + vec2f(f32(i & 1), f32(i >> 1u));
    let id = cell - n * floor(cell / n);
    let h = fh(id, 71.0);
    let q = uv - (cell + 0.5) * G;
    let e = saturate(1.0 - abs(q) / G);
    var w = e.x * e.y; w = w * w; w = w * w; w = w * w;
    let an = h.x * 6.2832; let cs = vec2f(cos(an), sin(an));
    let M = mat2x2f(cs, vec2f(-cs.y, cs.x));
    let src = vec2f(${f(GEN[0])}, ${f(GEN[1])}) + (h.yz - 0.5) * 0.08 + M * (q + off) * 0.6;
    acc += (fg(src) * M) * w; ws += w; w2 += w * w;
  }
  return acc / sqrt(max(w2, 1e-12));
}
fn fbay(uv: vec2f, texel: f32) -> vec4f {
  fG = -1.0;
  var g = vec2f(0.0);
  let r = max(E0 * 6.0, texel * 0.5);
  let a0 = fpatch(uv, vec2f(r, r * 0.4)); let a1 = fpatch(uv, -vec2f(r, r * 0.4));
  let a2 = fpatch(uv, vec2f(-r * 0.4, r)); let a3 = fpatch(uv, -vec2f(-r * 0.4, r));
  let mean = (a0 + a1 + a2 + a3) * 0.25;
  g = mean;
  let crisp = 1.0 - smoothstep(0.001, 0.0025, texel);
  if (crisp > 0.0) {
    let C = fpatch(uv, vec2f(0.0));
    let lo = min(min(a0, a1), min(a2, a3)); let hi = max(max(a0, a1), max(a2, a3));
    let k = smoothstep(0.04, 0.12, length(hi - lo));
    g = mix(mean, mix(C, clamp(C + (C - mean) * 1.5, min(lo, C), max(hi, C)), k), crisp);
  }
  g *= ${f(TUNE.bay)};
  var cav = 0.0; var lost = 0.0;
  for (var i = 0; i < 2; i++) {
    let n = 20.0 + 24.0 * f32(i);
    let w = PER / n * 0.13; let a = 0.075 - 0.02 * f32(i);
    let vis = 1.0 - smoothstep(w * 0.3, w * 0.8, texel);
    lost += (1.0 - vis) * a;
    if (vis > 0.0) { let c = fbundle(uv, PER / n, w, a, 60.0 + f32(i) * 23.0, texel, n) * vis; g += c.xy; cav += c.z * 2.0; }
  }
  return fenc(g, ${f(BAY_RANGE)}, cav, lost * 3.0);
}

fn detail(uv: vec2f, texel: f32, layer: u32) -> vec4f {
  if (layer == 1u) { return fbay(uv, texel); }
  let on = 1.0 - smoothstep(0.001, 0.0022, texel);
  if (on <= 0.0) { return fenc(vec2f(0.0), 1.0, 0.0, 0.0); }
  var R = 0u; var hit = false;
  for (var i = 0u; i < tx_layoutCount(); i += 4u) {
    let b = tx_layout(i);
    if (all(abs(uv - b.xy) < b.zw + 0.003)) { R = i; fB = b; hit = true; break; }
  }
  if (!hit) { return fenc(vec2f(0.0), 1.0, 0.0, 0.0); }
  let t1 = tx_layout(R + 1u); let t2 = tx_layout(R + 2u); let t3 = tx_layout(R + 3u);
  fT[0] = t1.xy; fT[1] = t1.zw; fT[2] = t2.xy; fT[3] = t2.zw; fT[4] = t3.xy;
  fG = step(0.0, t3.w);
  let seed = t3.z;

  //                                                                   
  let C = fg(uv);
  let r = E0 * 4.5;
  let a0 = fg(uv + vec2f(r, r * 0.4)); let a1 = fg(uv - vec2f(r, r * 0.4));
  let a2 = fg(uv + vec2f(-r * 0.4, r)); let a3 = fg(uv - vec2f(-r * 0.4, r));
  let lo = min(min(a0, a1), min(a2, a3)); let hi = max(max(a0, a1), max(a2, a3));
  let mean = (a0 + a1 + a2 + a3) * 0.25;
  let crisp = (1.0 - smoothstep(0.0007, 0.0015, texel)) * ${f(TUNE.sharp)};
  let rng = length(hi - lo);
  let k = smoothstep(0.05, 0.15, rng) * crisp;
  var g = (clamp(C + (C - mean) * 2.5, min(lo, C), max(hi, C)) - C) * k * 0.7;
  let div = (a0.x - a1.x) + (a2.y - a3.y);
  var cav = saturate(div * 3.0) * k * (1.0 - saturate(length(C - mean) / max(rng, 1e-3) * 2.5));

  //                                     
  var cr = vec3f(0.0);
  let fine = 1.0 - smoothstep(0.0004, 0.0009, texel);
  for (var i = 0; i < 10; i++) {
    let o = uv - fT[i % 5]; let d = length(o);
    let lv = f32(i / 5);
    let reach = mix(0.075, 0.04, lv);
    if (d > reach + 0.02 || (lv > 0.5 && fine <= 0.0)) { continue; }
    let stp = 6.2831853 / mix(16.0, 34.0, lv);
    let an = atan2(o.y, o.x) / stp;
    let kk = floor(an);
    let h = fh(vec2f(kk, f32(i)), seed);
    let s = (d - 0.006 - 0.01 * h.z) / (reach * (0.4 + 0.6 * h.y));
    if (h.x < 0.35 || s <= 0.0 || s >= 1.0) { continue; }
    let arc = d * stp;
    let x = (an - kk - 0.5 + (h.z - 0.5) * 0.12) * arc - fzig(d / mix(0.012, 0.006, lv) + h.x * 30.0, kk).x * arc * 0.2;
    let env = smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(0.25, 1.0, s));
    let amp = mix(0.09, 0.06 * fine, lv) * (0.6 + 0.6 * h.x) * select(-1.0, 1.0, h.z > 0.4) * env;
    let w = min(mix(0.0046, 0.0022, lv), arc * 0.26) * (0.6 + 0.4 * env);
    cr += vec3f(vec2f(-o.y, o.x) / d * fprof(x, w, amp, texel), max(-amp, 0.0) * saturate(1.0 - abs(x) / w)) * ${f(TUNE.fan)};
  }
  for (var i = 0; i < 2; i++) {
    let lv = f32(i);
    if (i == 1 && fine <= 0.0) { break; }
    cr += fbundle(uv, mix(0.034, 0.016, lv), mix(0.0046, 0.0022, lv), mix(0.08, 0.055, lv), seed + lv * 40.0, texel, 0.0) * mix(1.0, fine, lv) * ${f(TUNE.crinkle)};
  }
  g = (g + cr.xy) * on;
  return fenc(g, ${f(RANGE)}, (cav * 0.5 + cr.z * 3.0) * on, (1.0 - fine) * on * length(cr.xy) * 8.0);
}`,
  HALF = MAP / 2;
let full;
const field = () =>
  (full ||= (async () => {
    const b = new Uint8Array(await (await fetch(FOIL_SPEC.maps.field.src)).arrayBuffer());
    return b[0] === 31 && b[1] === 139
      ? new Uint8Array(
          await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
        )
      : b;
  })().finally(() =>
    setTimeout(() => {
      full = null;
    }, 5e3),
  ));
async function half() {
  const b = await field(),
    o = new Uint8Array(HALF * HALF * 2),
    row = MAP * 4;
  for (let y = 0, k = 0; y < HALF; y++)
    for (let x = 0, i = y * 2 * row; x < HALF; x++, i += 8)
      ((o[k++] = (b[i] + b[i + 4] + b[i + row] + b[i + row + 4] + 2) >> 2),
        (o[k++] = (b[i + 1] + b[i + 5] + b[i + row + 1] + b[i + row + 5] + 2) >> 2));
  return o;
}
const FINE_NAME = 'foil.fine',
  FINE_SPEC = {
    rect: [0, 0, SIDE, SIDE],
    texel: FINE_TEXEL,
    pack: 'raw',
    derive: !1,
    resident: !1,
    layers: 2,
    maps: { field: { data: half, width: HALF, height: HALF, format: 'rg8', rect: [0, 0, SIDE, SIDE] } },
    layout,
    detail: DETAIL,
    fallback: { raw: [ZERO, ZERO, 0, 0] },
  },
  FINE_TX = L2.stream(FINE_NAME, FINE_SPEC),
  BASE_SPEC = FINE_TX
    ? { ...FOIL_SPEC, maps: { field: { ...FOIL_SPEC.maps.field, src: void 0, data: field } } }
    : FOIL_SPEC,
  Q = FINE_TX
    ? L2.add({
        name: 'in.foil',
        kind: 'texture',
        cost: [
          [0, 0],
          [1, 0.03],
        ],
        weight: 1,
      }).q
    : 0,
  qWgsl = () => (L2.qWgsl ? L2.qWgsl('foil') : `fn l2q_foil() -> f32 { return ${f(Q)}; }`),
  fineWgsl = () =>
    FINE_TX
      ? `${qWgsl()}
fn fl_fine(uv: vec2f, dx: vec2f, dy: vec2f, foot: f32, g: vec2f) -> vec4f {
  let k = saturate(l2q_foil());
  let reach = mix(0.0012, 0.0016, k);
  let w = 1.0 - smoothstep(reach * 0.6, reach, foot);
  //                                                                    
  let lift = smoothstep(0.0008, 0.0018, foot) * (1.0 - smoothstep(0.004, 0.007, foot)) * ${f(TUNE.film)};
  var o = vec4f(0.0);
  if (lift > 0.0) {
    let e = foot * 4.0;
    let m = (tx_sample(TX_foil_mli, uv, vec2f(e, 0.0), vec2f(0.0, e)).xy * 2.0 - 1.0) * ${f(SLOPE)};
    o = vec4f(clamp((g - m) * lift, vec2f(-0.15), vec2f(0.15)), 0.0, 0.0);
  }
  if (w <= 0.0) { return o; }
  let b = mix(1.8, 1.5, k);
  let v = tx_sample(${FINE_TX}, uv, dx * b, dy * b);
  return o + vec4f((v.xy - ${f(ZERO)}) * ${f(RANGE / 0.498)}, v.zw) * w;
}`
      : 'fn fl_fine(uv: vec2f, dx: vec2f, dy: vec2f, foot: f32, g: vec2f) -> vec4f { return vec4f(0.0); }',
  sheetWgsl = () =>
    FINE_TX
      ? `
fn fl_sheet(uv: vec2f, ext: vec2f, seed: f32, dx: vec2f, dy: vec2f) -> vec4f {
  let P = ${f(SIDE)};
  let o = fract(seed * vec2f(7.31, 3.17)) * max(vec2f(P) - ext, vec2f(0.0)) + select(vec2f(0.0), fract(seed * vec2f(5.3, 9.1)) * P, ext > vec2f(P));
  let v = tx_layer(${FINE_TX}, fract((uv + o) / P) * P, 1u, dx * 1.3, dy * 1.3);
  return vec4f((v.xy - ${f(ZERO)}) * ${f(BAY_RANGE / 0.498)}, v.zw);
}`
      : '';
export { BASE_SPEC, FINE_NAME, FINE_SPEC, FINE_TEXEL, FINE_TX, fineWgsl, qWgsl, sheetWgsl };
