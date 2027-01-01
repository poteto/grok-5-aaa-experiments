import { x13hmCode } from './x13hm-tiles.js';
const f = (v) => (+v).toFixed(5);
const TUNE = {
  reach0: 0.0016,
  reach1: 0.003,
  hi: 3.5,
  sheen: 0.4,
  rough: 0.12,
  drift: 0.4,
  each: 0.45,
  rub: 0.3,
  rubA: 1.5,
  pits: 0.35,
  pitA: 2.0,
  pore: 3.0,
  felt: 1.1,
  feltGain: -0.1,
};
function body() {
  const U = TUNE;
  return /* wgsl */ `
fn x13h4_k(fpm: f32) -> f32 {
  return (1.0 - mk_ss(${f(U.reach0)}, ${f(U.reach1)}, fpm)) * mk_ss(0.0, 0.6, x13h4_q());
}
//                                      
fn x13h4_c(c: vec2f, s: u32) -> vec4f {
  let i = bitcast<vec2u>(vec2i(c));
  return unpack4x8unorm(mk_pcg((i.x * 1597334677u) ^ (i.y * 3812015801u) ^ s));
}
//                                                        
fn x13h4_pit(p: vec2f, cell: f32, dens: f32, fp: f32, s: u32) -> vec2f {
  let g = p / cell; let c = floor(g); let r = x13h4_c(c, s);
  let rad = 0.12 + 0.26 * r.z * r.z;
  var o = g - c - 0.5 - (r.xy - 0.5) * (0.95 - 2.4 * rad);
  o = vec2f(o.x + (r.y - 0.5) * o.y, o.y * (1.0 + 0.6 * r.x));
  let l = (length(o) + 0.25 * max(o.x + 0.5 * o.y, 0.0)) / rad;
  let e = fp / (rad * cell);
  return vec2f((1.0 - mk_ss(1.0 - e - 0.15, 1.0 + e, l)) * min(1.0, 1.2 / e), saturate(1.0 - l * l)) * step(r.w, dens);
}
fn x13h4_glaze(s0: SkSurf, p: vec2f, id: vec2i, seed: u32, fp: f32, tone: f32, w: f32) -> SkSurf {
  var s = s0;
  if (w <= 0.0) { return s; }
  let T = skn_r4(skn_h(id, seed + 5201u));
  let sd = skn_h(id, seed + 5202u); let r = skn_r4(sd);
  let sh = (T.y * 2.0 - 1.0) * w;
  let a = r.x * 6.2832; let d = vec2f(cos(a), sin(a));
  let l = vec2f(dot(p, d), dot(p, vec2f(-d.y, d.x)));
  //                                         
  var st = ${f(U.each)} * sh + ${f(U.drift / 0.12)} * l.x * (0.4 + r.y) + ${f(U.hi)} * T.x * T.x * tone;
  var pit = 0.0;
  let o = l - (r.zw - 0.5) * 0.1;
  if (T.z < ${f(U.pits)}) {
    let q = o * vec2f(16.0, 24.0); let e = dot(q, q);
    if (e < 1.0) {
      let P = x13h4_pit(l, 0.022, 0.8 * (1.0 - e), fp, sd);
      pit = ${f(U.pitA)} * P.x * (0.55 + 0.45 * P.y);
    }
  } else if (T.z < ${f(U.pits + U.rub)}) {
    //                                                 
    let u = o.x / (0.04 + 0.04 * r.y);
    let y = o.y + 2.5 * o.x * o.x;
    if (abs(u) < 1.0 && abs(y - 0.006) < 0.02) {
      let env = 1.0 - mk_ss(0.2, 1.0, abs(u));
      let ph = o.x * vec3f(230.0, 410.0, 670.0) + r.yzw * 6.2832 + y * vec3f(300.0, -500.0, 200.0);
      let brk = mk_ss(-0.3, 0.4, dot(sin(ph), vec3f(0.4, 0.3, 0.2)) + 0.5 * tone);
      let w1 = max(0.0025 + 0.003 * r.z, fp * 0.6) * (0.4 + 0.6 * env);
      let s1 = 1.0 - mk_ss(w1 * 0.3, w1 + fp, abs(y));
      let s2 = (1.0 - mk_ss(w1 * 0.2, w1 * 0.7 + fp, abs(y - 0.008 - 0.006 * r.w))) * (1.0 - mk_ss(0.1, 0.6, abs(u - 0.2))) * step(0.4, r.w);
      let haze = (1.0 - mk_ss(0.0, 0.012, abs(y - 0.004))) * 0.25;
      st += ${f(U.rubA)} * env * (max(s1, s2 * 0.8) * (0.3 + 0.7 * brk) + haze * brk);
    }
  }
  let ap = abs(p);
  let k = w * mk_ss(0.005, 0.018, skn_P * 0.5 - max(ap.y, dot(ap, vec2f(0.8660254, 0.5))));
  st *= k; pit *= k;
  let g = exp2(st - pit);
  s.albedo *= g; s.occl *= g; s.cavity *= exp2(-pit);
  s.rough = clamp(s.rough + 0.2 * saturate(pit + max(st - 0.4, 0.0)) + ${f(U.rough)} * sh, 0.1, 1.0);
  s.keep = clamp(s.keep * (1.0 - ${f(U.sheen)} * sh), 0.0, 0.99);
  s.f0 *= 1.0 - ${f(0.5 * U.sheen)} * sh;
  return s;
}
//                         
fn x13h4_pore(p: vec2f, fp: f32, tone: f32, w: f32) -> f32 {
  if (w <= 0.0) { return 0.0; }
  let P = x13h4_pit(p, 0.005, 0.9, fp, 5230u);
  //                                                 
  let G = x13h4_pit(vec2f(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8), 0.0035, 1.0, fp, 5232u);
  return ${f(U.pore)} * w * (0.36 - P.x - 0.7 * G.x + 0.5 * tone);
}
//                                 
fn x13h4_strand(q: vec2f, fp: f32, s: u32) -> f32 {
  let row = floor(q.y); let x = q.x + fract(row * 0.618034);
  let r = x13h4_c(vec2f(floor(x), row), s);
  let l = fract(vec2f(x, q.y)) - 0.5;
  let wd = max(0.0005 + 0.0004 * r.z, fp * 0.5);
  return mk_line((l.y - (r.x - 0.5) * 0.4) * 0.0035, wd, fp) * saturate(2.5 - 5.0 * abs(l.x)) * (0.6 + 0.4 * r.w);
}
//                          
fn x13h4_felt(uv: vec2f, fp: f32, fib: f32) -> f32 {
  let w = x13h4_k(fp);
  if (w <= 0.0) { return 1.0; }
  let wv = 0.0008 * sin(uv.x * 300.0);
  let sc = vec2f(50.0, 285.714);
  let t = max(x13h4_strand(vec2f(uv.x, uv.y + 0.22 * uv.x + wv) * sc, fp, 5241u),
    x13h4_strand(vec2f(uv.x, uv.y - 0.3 * uv.x - wv) * sc + 7.3, fp, 91733u));
  return exp2(w * (${f(U.felt)} * ((t - 0.4) * 1.5 + 0.5 * fib) + ${f(U.feltGain)}));
}
`;
}
export function x13h4Code(code) {
  return x13hmCode(x13h4Only(code));
}
function x13h4Only(code) {
  if ((globalThis.__stream?.version ?? 0) < 4) return code;
  const E = [
    [
      /  let ch = saturate\(N\.w\)/,
      '  let xw = x13h4_k(fpm) * k;\n  s = x13h4_glaze(s, H.o, H.c, c.seed, fpm, mtone, xw);\n  let ch = saturate(N.w)',
    ],
    [
      / \* mtone \+ 3\.0 \* rel, -3\.0, 1\.0\)/,
      ' * mtone + 3.0 * rel + x13h4_pore(H.o, fpm, mtone, xw), -3.0, 1.0 + 0.5 * xw)',
    ],
    [
      /    s\.albedo \*= max\(0\.3, 1\.0 \+ fib \+ swl\);/,
      '    s.albedo *= max(0.3, 1.0 + fib + swl) * x13h4_felt(c.uv + br * 0.37, c.fp, fib);',
    ],
  ];
  if (!E.every(([a]) => a.test(code))) return code;
  for (const [a, b] of E) code = code.replace(a, b);
  return 'fn x13h4_q() -> f32 { return saturate(tx_qDetail()); }\n' + body() + code;
}
