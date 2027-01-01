import { reflectFor, FAMILIES } from './config.js';
import { LOOK } from './parts.js';
const f4 = (x) => (+x).toFixed(5);
const v3 = (a) => `vec3f(${a.map(f4).join(', ')})`;

function shareKit(src, ctx) {
  if (!src.includes('fn ks_eval(') || src.includes('reflect_own = ')) return src;
  const rec =
    /(fn ks_eval\(([^)]*)\) -> MkOut \{[\s\S]{0,400}?let P1 = ks_f\(rec \+ 1u\);[\s\S]{0,300}?let fam = u32\(P0\.x\);)/.exec(
      src,
    );
  if (!rec) return src.replace(/(return|o =) ks_eval\(([^;]*)\);/, (m) => 'reflect_own = 1u; ' + m);
  const over = /\bover: bool/.test(rec[2]);
  let s = src.replace(
    rec[1],
    (m) =>
      m +
      (over
        ? ' if (!over) { reflect_own = max(fam, 1u); reflect_look = P1; }'
        : ' reflect_own = max(fam, 1u); reflect_look = P1;'),
  );
  s = s.replace(/(fn ks_matte\([^)]*\) -> MkOut \{)/, '$1 reflect_matte = true;');
  s = s.replace(
    /cav = 1\.0 - [0-9.]+ \* saturate\(-Fm\.z\)/,
    (m) => 'reflect_fold2 = vec2f(saturate(Fm.z * 1.6 - 0.3), saturate(-Fm.z * 1.4 - 0.1)); ' + m,
  );
  s = s.replace(
    'c *= 1.0 + M.z * 0.07;',
    (m) => 'reflect_fold2 = vec2f(saturate(M.z * 1.6 - 0.3), saturate(-M.z * 1.4 - 0.1)); ' + m,
  );
  const ks = globalThis.__cfg?.kitSurfaces ?? ctx.config?.kitSurfaces;
  if (!(ks && typeof ks === 'object' && ks.yieldFoil !== undefined))
    s = s.replaceAll('f32((P4.w >> 8u) & 255u) / 255.0', '1.0');
  return s;
}

function keepPacked(src) {
  return src.replace(
    'lgM.f0, o.s.sheen); }',
    'select(lgM.f0, 0.4, lgM.f0 >= 0.2499), o.s.sheen); if (o.s.f0 >= 0.2499) { lgM.f0 = select(o.s.f0, 0.04, o.s.f0 >= 0.625 && o.s.f0 < 0.75 && (dot(lgM.c, vec3f(0.2126, 0.7152, 0.0722)) < 0.18 || lgM.r > 0.8)); } }',
  );
}

function triCurve(src) {
  const at = 'x.instanceSeed = ';
  if (
    src.includes('reflect_tc = ') ||
    !src.includes('fn reflect_base(') ||
    !src.includes(at) ||
    !/var e1 = pb - pa; var e2 = pc - pa;/.test(src) ||
    !/let nb = /.test(src) ||
    !/let nc = /.test(src) ||
    !src.includes('let M = mr_m3(X);')
  )
    return src;
  return src.replace(
    at,
    '{ let rb = bitcast<u32>(x.layoutScale); if ((rb & 32768u) != 0u && ((rb & 7u) == 1u || (rb & 7u) == 5u)) { reflect_tc = reflect_tri(e1, e2, nb - na, nc - na, no, length(M[0])); } } ' +
      at,
  );
}
export function reflectSurface(src, ctx, outer = false) {
  const src0 = src,
    sig = '(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {';
  let entry = 'of_material';
  if (src.includes('fn reflect_base(')) return outer ? triCurve(keepPacked(shareKit(src, ctx))) : src;
  if (outer) {
    const c = /let o = (\w+)\(i, /.exec(src);
    if (c && src.includes('fn ' + c[1] + sig)) entry = c[1];
    src = keepPacked(src);
  }
  const head = 'fn ' + entry + sig;
  if (!src.includes(head)) return src0;
  const film = ctx.film;
  if (!film?.shots?.length || !film.sunAt || !film.cameraAt) return src0;
  let table = '',
    cheap = true;
  for (const s of film.shots) {
    const k = reflectFor(ctx.config, s);
    if (!(k.strength > 0)) continue;
    const t = s.start + s.duration / 2;
    let sun, cam, c0, c1;
    try {
      sun = film.sunAt(t).dir;
      cam = film.cameraAt(t);
      c0 = film.cameraAt(s.start);
      c1 = film.cameraAt(s.start + s.duration - 0.01);
    } catch {
      continue;
    }
    if (!sun || !cam?.position || !cam?.target) continue;
    const D = Math.hypot(...cam.position.map((v, i) => v - cam.target[i])) || 100;
    const foot = (D * 2 * Math.tan(((cam.fovY || 45) * Math.PI) / 360)) / 1080;
    const rel = (c) => {
      const d = c.position.map((v, i) => v - c.target[i]),
        l = Math.hypot(...d) || 1;
      return d.map((v) => v / l);
    };
    const a0 = rel(c0),
      a1 = rel(c1),
      sw = a1.map((v, i) => v - a0[i]),
      sl = Math.hypot(...sw);
    const turn = Math.min(0.2, Math.max(0.03, sl * 0.5)),
      sweep = sl > 1e-5 ? sw.map((v) => v / sl) : [0.577, 0.577, 0.577];
    const w = Math.min(k.strength, 1.5);
    const oct = (m, px) => m * Math.pow(2, Math.max(-1, Math.min(5, Math.round(Math.log2((foot * px) / m)))));
    const unit = Math.pow(2, Math.round(Math.log2(foot / 0.05))) * 0.05;
    if (!k.cheap) cheap = false;
    table += `if (t >= ${f4(s.start - 0.001)} && t < ${f4(s.end ?? s.start + s.duration)}) { return reflect_S(${v3(sun)}, ${f4(foot)}, vec4f(${f4(k.crinkle * Math.min(k.foil, 1.5) * w)}, ${f4(turn)}, ${f4(k.density * Math.min(k.glint, 2))}, ${f4(w)}), vec4f(${f4(oct(k.facet, 34))}, ${f4(unit)}, ${f4(k.sweep)}, ${f4(Math.max(0, k.pale))}), ${v3(sweep)}, vec4f(${FAMILIES.slice(
      0,
      4,
    )
      .map((n) => f4(k.families[n]))
      .join(', ')}), vec4f(${FAMILIES.slice(4)
      .map((n) => f4(k.families[n]))
      .join(', ')}, 0.0)); }\n`;
  }
  if (!table) return src0;
  src = shareKit(src, ctx);
  const out =
    src.replace(head, () => 'fn reflect_base' + sig) +
    /* wgsl */ `
struct reflect_S { sun: vec3f, foot: f32, k: vec4f, m: vec4f, sweep: vec3f, fam: vec4f, fam2: vec4f }
const reflect_cheap = ${cheap};
var<private> reflect_own: u32;      //                                                          
var<private> reflect_look: vec4f;   //                              
var<private> reflect_matte: bool;
var<private> reflect_fold2: vec2f;  //                                
fn reflect_shot(t: f32) -> reflect_S { ${table} return reflect_S(vec3f(0, 1, 0), 0.1, vec4f(0), vec4f(1), vec3f(0), vec4f(0), vec4f(0)); }
fn reflect_fam(S: reflect_S, i: u32) -> f32 { let w = select(S.fam, S.fam2, i > 3u); return w[i & 3u]; }
fn reflect_looks(i: u32) -> vec2f { switch i { ${LOOK.map((l, i) => `case ${i}u: { return vec2f(${f4(l[0])}, ${f4(l[1])}); }`).join(' ')} default: { return vec2f(0.3, 0.6); } } }
var<private> reflect_tc: vec4f = vec4f(0, 0, 0, -1);     //                                                                             
//                                                                                               
fn reflect_tri(e1: vec3f, e2: vec3f, n1: vec3f, n2: vec3f, n: vec3f, sc: f32) -> vec4f {
  let l1 = length(e1); if (l1 < 1e-6) { return vec4f(0, 0, 0, -1); }
  let t = e1 / l1; let b = normalize(cross(n, t) + vec3f(1e-9));
  let x2 = dot(e2, t); let y2 = dot(e2, b); if (abs(y2) < 1e-6 * l1 + 1e-7) { return vec4f(0, 0, 0, -1); }
  let g1 = vec2f(dot(n1, t), dot(n1, b)) / l1;
  let g2 = (vec2f(dot(n2, t), dot(n2, b)) - g1 * x2) / y2;
  let A = g1.x; let C = g2.y; let B = 0.5 * (g1.y + g2.x);
  let mid = 0.5 * (A + C); let dev = sqrt(0.25 * (A - C) * (A - C) + B * B);
  let k1 = mid + dev; let k2 = mid - dev;
  let big = abs(k1) >= abs(k2); let kk = select(k2, k1, big);
  var d = vec2f(B, kk - A); if (dot(d, d) < 1e-12 * (dev * dev + 1e-12) + 1e-20) { d = select(vec2f(0, 1), vec2f(1, 0), (A >= C) == big); }
  d = normalize(d);
  return vec4f(t * d.x + b * d.y, min(abs(kk) / max(sc, 1e-4), 100.0));
}
fn reflect_h(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn reflect_hc(c: vec2i, s: u32) -> u32 { return reflect_h((bitcast<u32>(c.x) * 1597334677u) ^ reflect_h((bitcast<u32>(c.y) * 3812015801u) ^ s)); }
fn reflect_r(h: u32) -> vec4f { let g = reflect_h(h ^ 0x9e3779b9u); return vec4f(f32(h & 65535u), f32(h >> 16u), f32(g & 65535u), f32(g >> 16u)) / 65535.0; }
fn reflect_h1(c: vec2i, s: u32) -> f32 { var h = (bitcast<u32>(c.x) * 1597334677u) ^ (bitcast<u32>(c.y) * 3812015801u) ^ s; h = (h ^ (h >> 15u)) * 2246822519u; h ^= h >> 13u; return f32(h & 65535u) / 65535.0; }
//                              
fn reflect_nd(p: vec2f, s: u32) -> vec3f {
  let c = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  let a = reflect_h1(c, s); let b = reflect_h1(c + vec2i(1, 0), s);
  let e = reflect_h1(c + vec2i(0, 1), s); let g = reflect_h1(c + vec2i(1, 1), s);
  let k = a - b - e + g;
  return vec3f(a + (b - a) * u.x + (e - a) * u.y + k * u.x * u.y, du * (vec2f(b - a, e - a) + k * u.yx));
}
fn reflect_run(x: f32, w: f32) -> f32 { let e = x / w; return exp(-e * e); }
//                                                                                                                    
fn reflect_fold(d: f32, w: f32, tip: f32) -> f32 {
  let s = d / sqrt(d * d + tip * tip);
  //                                                  
  let e = saturate(abs(d) / w);
  return -s * (1.0 - e * e * (3.0 - 2.0 * e)) * 0.8;
}
//                                                                                                             
//                                                                              
//                                              
fn reflect_folds(p: vec2f, s: u32, tip: f32, head: f32, dens: f32, gain: f32) -> vec4f {
  var sl = vec2f(0); var crest = 0.0; var valley = 0.0;
  let c = vec2i(floor(p));
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let cc = c + vec2i(i, j); let h = reflect_hc(cc, s); let r = reflect_r(h);
    let rel = p - (vec2f(cc) + 0.15 + 0.7 * r.xy);
    if (dot(rel, rel) > 0.9) { continue; }
    let r3 = reflect_r(reflect_h(h + 13u));
    let on = saturate((dens - r3.x) * 5.0); if (on <= 0.0) { continue; }
    let a = head + (r.z - 0.5) * 3.6; let d = vec2f(cos(a), sin(a)); let nr = vec2f(-d.y, d.x);
    let al = dot(rel, d);
    let len = 0.35 + 0.55 * r.w * r.w + 0.1 * r3.y;
    let u = al / len; let e = saturate(1.0 - u * u);
    if (e <= 0.0) { continue; }
    let r2 = reflect_r(reflect_h(h + 7u));
    //                       
    let bend = (r2.x - 0.5) * 0.6; let kink = (r3.z - 0.5) * 0.5;
    let ua = sqrt(al * al + 0.01);
    let ac = dot(rel, nr) - bend * al * al - kink * ua;
    let slopeA = 2.0 * bend * al + kink * al / ua;
    //                                 
    let asym = (r3.w - 0.5) * 0.9;
    let w0 = max((0.2 + 0.2 * r2.z) * (0.55 + 0.45 * sqrt(e)), tip * 3.5);
    let w = min(w0 * (1.0 + select(-asym, asym, ac > 0.0)), 0.6);
    let ridge = r2.y > 0.4; let sg = select(-0.8, 1.0, ridge);
    let soft = r3.y; //                                                    
    let tp = max(tip, w * (0.03 + 0.2 * soft * soft));
    let amp = (0.45 + 0.75 * r2.w) * e * (1.5 - 0.5 * e) * on * gain;
    let nn = normalize(nr - d * slopeA);
    sl += nn * reflect_fold(ac, w, tp) * amp * sg;
    //                                                   
    let run = reflect_run(u - (r2.x - 0.5) * 0.8, 0.45 + 0.4 * r.z);
    let core = exp(-abs(ac) / max(w * 0.13, tip * 1.3)) * min(amp * 1.3, 1.0) * run;
    if (ridge) { crest = max(crest, core * (1.0 - 0.4 * soft)); valley = max(valley, 0.35 * exp(-abs(abs(ac) - w * 0.7) / (w * 0.3)) * amp); }
    else { valley = max(valley, exp(-abs(ac) / (w * 0.4)) * amp); }
  } }
  return vec4f(sl, crest, valley);
}
//                                                                                        
//                                                                                          
fn reflect_facets(p: vec2f, s: u32, soft: f32) -> vec4f {
  let c = vec2i(floor(p)); let f = fract(p);
  var d1 = 9.0; var d2 = 9.0; var o1 = vec2f(0); var o2 = vec2f(0); var h1 = 0u; var h2 = 0u;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let o = vec2i(i, j); let h = reflect_hc(c + o, s); let r = reflect_r(h);
    let rel = vec2f(o) + 0.1 + 0.8 * r.xy - f; let d = length(rel);
    if (d < d1) { d2 = d1; o2 = o1; h2 = h1; d1 = d; o1 = rel; h1 = h; } else if (d < d2) { d2 = d; o2 = rel; h2 = h; }
  } }
  let t1 = reflect_r(reflect_h(h1 + 5u)); let t2 = reflect_r(reflect_h(h2 + 5u));
  let ax = normalize(o2 - o1 + vec2f(1e-5, 0));
  let e = dot(0.5 * (o1 + o2), ax);
  //                                                           
  let s1 = (t1.xy - 0.5) * (0.6 + 0.8 * t1.z) - o1 * (t1.w - 0.3) * 0.8;
  let s2 = (t2.xy - 0.5) * (0.6 + 0.8 * t2.z) - o2 * (t2.w - 0.3) * 0.8;
  let k = 0.5 + 0.5 * smoothstep(0.0, soft, e);
  let pair = reflect_r(reflect_h((h1 ^ h2) + 9u));
  //                                              
  let meet = dot(s1 - s2, ax);
  return vec4f(mix(s2, s1, k), e, select(-1.0, 1.0, meet > 0.0) * (0.3 + 0.7 * pair.x) * saturate(abs(meet) * 2.5));
}
//                                                                                                                     
fn reflect_foilf(p: vec2f, s: u32, px: f32) -> vec4f {
  let tip = max(px * 1.3, 0.012);
  let b1 = reflect_nd(p * 0.4, s + 1u);
  var b2 = vec3f(0.5, 0, 0); var b4 = b1;
  if (!reflect_cheap) { b2 = reflect_nd(p * 1.1 + 4.1, s + 2u); b4 = reflect_nd(p * 0.3 + 7.7, s + 4u); }
  var sl = b1.yz * 0.16 + b2.yz * 0.06;
  let head = reflect_r(s).x * 3.1416 + (b4.x - 0.5) * 5.0;
  let busy = smoothstep(0.25, 0.75, b4.x * 0.6 + b1.x * 0.4);
  let q = p + b1.yz * 0.2 + b2.yz * 0.03;
  let F1 = reflect_facets(q * vec2f(0.8, 1.3), s + 30u, max(0.2, tip * 2.0));
  sl += F1.xy * 0.4;
  let cw = max(0.05, tip * 1.5);
  var crest = exp(-F1.z / cw) * max(F1.w, 0.0);
  var valley = exp(-F1.z / (cw * 2.5)) * max(-F1.w, 0.0);
  let A = reflect_folds(q, s + 10u, tip, head, 0.8 + 0.4 * busy, 1.15);
  sl += A.xy; crest = max(crest, A.z); valley = max(valley, A.w);
  if (reflect_cheap) { return vec4f(sl, saturate(crest), saturate(valley)); }
  let f2 = 1.0 - smoothstep(0.04, 0.08, px);
  if (f2 > 0.0) {
    let rot = mat2x2f(0.8, 0.6, -0.6, 0.8);
    let F2 = reflect_facets(rot * q * 2.3 + 3.3, s + 40u, max(0.08, tip * 4.6));
    let g2 = f2 * (0.4 + 0.8 * busy);
    sl += transpose(rot) * F2.xy * 0.25 * g2;
    crest = max(crest, exp(-F2.z / (cw * 2.3)) * max(F2.w, 0.0) * 0.6 * g2);
    valley = max(valley, exp(-F2.z / (cw * 5.0)) * max(-F2.w, 0.0) * 0.6 * g2);
  }
  return vec4f(sl, saturate(crest), saturate(valley));
}

//                                                                                                                   
fn reflect_seam(a: f32, d: f32, reach: f32, s: u32, tip: f32) -> vec3f {
  let pitch = reach * 1.3; let c = i32(floor(a / pitch)); var o = vec3f(0);
  for (var i = -1; i <= 1; i++) {
    let r = reflect_r(reflect_hc(vec2i(c + i, 3), s));
    if (r.w < 0.55) { continue; }
    let rel = vec2f(a - (f32(c + i) + 0.2 + 0.6 * r.x) * pitch, d + 0.04 * reach); let dist = length(rel);
    let len = reach * (0.6 + 0.6 * r.y); if (dist > len) { continue; }
    let th = atan2(rel.x, rel.y) - (r.z - 0.5) * 0.9;
    let cnt = 6.0 + floor(r.w * 5.0); let ph = th * cnt + r.x * 7.0;
    let vis = smoothstep(tip * 3.0, tip * 8.0, dist / cnt * 3.0);
    let fall = 1.0 - dist / len; let env = fall * fall * (1.0 - smoothstep(0.4, 0.9, abs(th))) * vis;
    let wv = sin(ph); let dir = rel / max(dist, 1e-4);
    let g = cos(ph) * (0.6 + 0.8 * max(wv, 0.0)) * env;
    o += vec3f(vec2f(dir.y, -dir.x) * g, pow(max(wv, 0.0), 8.0) * env);
  }
  return o;
}

//                                                                                                               
//                                                                                                               
fn reflect_glint(p: vec2f, cell: f32, foot: f32, trav: f32, turn: f32, dens: f32, s: u32) -> f32 {
  let q = p / cell; let c = vec2i(floor(q));
  let h = reflect_hc(c, s + 77u); let r = reflect_r(h);
  if (r.w > dens) { return 0.0; }
  let ctr = vec2f(c) + 0.3 + 0.4 * r.xy;
  let rad = clamp(foot * 2.0 / cell, 0.06, 0.17);
  let dd = (q - ctr) / rad; let d2 = dot(dd, dd);
  if (d2 > 3.0) { return 0.0; }
  let r2 = reflect_r(reflect_h(h + 3u));
  let per = max(turn, 0.03) * 1.5;
  let e = (fract(trav / per + r2.x) - 0.5) / (0.16 + 0.08 * r2.y);
  return exp(-d2 * 1.3) * exp(-e * e) * (0.6 + 0.4 * r2.z);
}

${head}
  let bits = bitcast<u32>(x.layoutScale); let cls = bits & 7u; let axi = (bits >> 3u) & 3u; let form = (bits >> 5u) & 3u;
  let pk = f32((bits >> 7u) & 15u) / 8.0; let psc = exp2((f32((bits >> 11u) & 7u) - 3.0) * 0.5);
  let tagged = (bits & 16384u) != 0u; let many = (bits & 32768u) != 0u;
  let alt = (bits & 65536u) != 0u;
  var xb = x; xb.layoutScale = bitcast<f32>(bits & ~131071u);
  reflect_own = 0u; reflect_matte = false; reflect_look = vec4f(-1); reflect_fold2 = vec2f(0);
  var o = reflect_base(i, V, xb);
  let own = reflect_own != 0u;
  if (cls == 0u || reflect_matte || (x.role >= 1u && x.role <= 5u) || x.kelvin > 800.0) { return o; }
  let alb = o.s.albedo; let metal = o.s.metal >= 0.55;
  //                                                              
  var tier = 0u; var k = pk;
  let gold = alb.r > alb.b * 2.2 && alb.r > 0.2 && alb.g > alb.r * 0.4;
  let looksFoil = (o.s.coat > 0.08 && o.s.aniso < 0.2) || (gold && o.s.aniso < 0.1);
  switch cls {
    case 1u: {
      //                                              
      if (!metal) { return o; }
      let br = max(alb.r, max(alb.g, alb.b));
      if (looksFoil) { tier = 4u; }
      else if (many) { tier = 6u; k *= mix(0.6, 1.0, smoothstep(0.25, 0.55, br)) * mix(1.0, 0.6, smoothstep(0.5, 0.75, o.s.rough)); }
      else { tier = select(select(2u, 0u, (o.s.aniso > 0.42 && br > 0.4) || form > 0u), 3u, br < 0.25 && form == 0u); }
    }
    case 2u: { tier = 3u; } case 3u: { tier = 2u; } case 4u: { tier = 1u; } case 5u: { tier = 0u; } case 6u: { tier = 4u; }
    default: { tier = 5u; }
  }
  if (own && reflect_look.w >= 0.0) {
    //                         
    if (!tagged && metal) { if (reflect_own == 6u) { tier = 4u; } else if (tier == 4u) { tier = select(0u, 6u, many); } }
  } else if (!tagged && metal && tier < 4u && looksFoil) { tier = 4u; }
  if (many && tier == 0u) { tier = 6u; }
  if (!tagged && !own && tier == 4u && o.s.aniso >= 0.25) { tier = 2u; }
  if (!metal) {
    //                                                               
    if (tier == 5u) {} else if (tagged && tier <= 1u) { k *= select(0.6, 0.8, tier == 0u); tier = 5u; } else { return o; }
  } else if (tier == 5u) { tier = 1u; }
  if (o.s.sheen > 0.0 && !tagged) { return o; }
  let gate = x.user.x >> 24u;
  if (tier == 5u) {
    //                                                     
    let Y = vec3f(0.2126, 0.7152, 0.0722);
    let fin = vec2f(dot(alb, Y), o.s.rough);
    var lk = fin;
    if (own && reflect_look.w >= 0.0) { lk = vec2f(dot(reflect_look.rgb, Y), reflect_look.w); }
    else if (gate == 3u || gate == 21u || gate == 23u) { let pk4 = unpack4x8unorm(x.user.y); lk = vec2f(dot(pk4.rgb, Y), pk4.a); }
    else if (x.user.x == 0u) { lk = reflect_looks(i.finish); lk.x = select(lk.x * dot(i.tint, Y), dot(x.color.rgb, Y), x.color.a > 0.5); }
    //                                                                                                             
    let w = smoothstep(0.16, 0.32, lk.x) * (1.0 - smoothstep(0.62, 0.78, lk.y))
      * smoothstep(0.1, 0.22, fin.x) * (1.0 - smoothstep(0.82, 0.95, fin.y)) * smoothstep(0.011, 0.019, o.s.f0);
    if (w < 0.1) { return o; }
    k *= w;
  }
  var S = reflect_shot(x.time); if (S.k.w <= 0.0) { return o; }
  //                                             
  var fi = 0u;
  switch cls {
    case 2u: { fi = select(4u, 0u, alt); } case 3u: { fi = select(3u, 0u, alt); } case 4u: { fi = select(2u, 0u, alt); }
    case 5u: { fi = select(0u, 1u, alt); } case 6u: { fi = 5u; } case 7u: { fi = 6u; }
    default: { fi = select(select(select(0u, 3u, tier == 2u), 4u, tier == 3u), 5u, tier == 4u); }
  }
  if (!tagged && tier == 4u) { fi = 5u; }
  let fw8 = reflect_fam(S, fi); if (fw8 <= 0.0) { return o; }
  //                                               
  k *= select(fw8, max(fw8, 1.0), tier == 4u);
  let foil = tier == 4u;
  let la = length(i.dpx); let lb = length(i.dpy);
  let foot = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 1e-4, 50.0);
  //                                                                                                            
  if (reflect_cheap && (tier == 3u || tier == 2u || (tier == 6u && reflect_tc.w >= 0.0 && reflect_tc.w * foot < 0.002))) { return o; }
  let ng = i.ng; let an = abs(ng);
  var T0 = vec3f(1, 0, 0); var B0 = vec3f(0, 1, 0);
  if (an.x > an.y && an.x > an.z) { T0 = vec3f(0, 0, 1); } else if (an.y > an.z) { B0 = vec3f(0, 0, 1); }
  var p = vec2f(dot(i.pos, T0), dot(i.pos, B0));
  var T = normalize(T0 - ng * dot(T0, ng) + vec3f(1e-6));
  var B = normalize(B0 - ng * dot(B0, ng) + vec3f(1e-6));
  var sd = reflect_h(x.part * 7919u + 17u);
  //                                                                      
  let kitSeed = gate == 3u || gate == 21u || gate == 23u;
  if (kitSeed && !foil) { sd = reflect_h(sd ^ u32(fract(i.edge) * 65535.0)); }
  let u = S.m.y * psc;
  let far = 1.0 - smoothstep(3.0, 8.0, foot / S.foot);
  let mapped = (i.flags & 1u) == 0u;
  var n = o.s.n; var val = 0.0; var streak = 0.5;
  //                                                                                                                      
  var pale = false;
  if (foil && S.m.w > 0.0) {
    var bc = vec3f(1);
    if (own && reflect_look.w >= 0.0) { bc = reflect_look.rgb; } else if (kitSeed && !own) { bc = unpack4x8unorm(x.user.y).rgb; }
    let sat = bc.r / max(bc.b, 0.02);
    pale = sat > 1.4 && sat < 2.7 && bc.g < bc.r;
  }
  if (pale) {
    //                                                                                                                   
    val = 0.5;
    if (!own) {
      let c1 = S.m.x * psc * 3.0;
      let q = p / c1 + vec2f(f32(sd & 63u), f32((sd >> 8u) & 63u));
      let b1 = reflect_nd(q * 0.6, sd + 1u);
      let b2 = reflect_nd(q * vec2f(0.5, 1.1) + b1.yz * 0.3, sd + 2u);
      let res = far * (1.0 - smoothstep(0.06, 0.2, foot / c1));
      let sl = b1.yz * 0.14 + b2.yz * 0.08;
      //                                                                                         
      let Lo = transpose(x.toWorld) * S.sun;
      let dir = normalize(vec2f(dot(Lo, T), dot(Lo, B)) + vec2f(0.45, 0.6));
      val = 0.5 + 0.5 * clamp(dot(sl, dir) * 3.0 * S.k.x, -1.0, 1.0) * res;
    }
    streak = saturate(min(k, 1.5) * S.m.w * 0.5);
    o.s.aniso = 0.0; o.s.anisoDir = ng;
  } else if (foil && own) {
    //                                           
    if (mapped) { p = i.uv; }
    val = reflect_fold2.x * far * min(k, 1.0); streak = reflect_fold2.y * far * min(k, 1.0);
    o.s.aniso = 0.0; o.s.anisoDir = ng;
  } else if (foil) {
    var c1 = S.m.x * psc;
    let known = mapped && i.ext.x > 0.0 && i.ext.y > 0.0;
    var ext = select(vec2f(0), i.ext, known);
    if (gate == 21u && mapped) { let code = floor(i.edge + 0.01); if (code > 0.5) { ext = vec2f(code - floor(code / 512.0) * 512.0, floor(code / 512.0)) * 0.1; } }
    // Merged kits cut one body into many faces with their own uv; there the folds run on through object space.
    let inObj = kitSeed || !mapped;
    if (!inObj) { p = i.uv; T = i.tangent; B = i.btan; }
    //                                       
    var small = 0.0;
    if (ext.x > 0.0 && ext.y > 0.0) {
      let c0 = c1; let lo = min(max(c1 * 0.3, S.foot * 14.0), c1);
      c1 = clamp(min(ext.x, ext.y) * 0.6, lo, c1); small = 1.0 - c1 / c0;
    }
    //                                       
    n = normalize(mix(ng, n, select(select(0.45, 0.7, gate == 3u), 0.3, gate == 21u)));
    let A = reflect_foilf(p / c1 + vec2f(f32(sd & 63u), f32((sd >> 8u) & 63u)), sd, foot / c1);
    var sl = A.xy; var crest = A.z;
    if (known && !reflect_cheap) {
      let q = i.uv / c1; let ex = i.ext / c1; let reach = min(0.9, min(ex.x, ex.y) * 0.4); let tip = max(foot / c1 * 1.2, 0.008);
      let dv = min(q.y, ex.y - q.y); let du = min(q.x, ex.x - q.x);
      if (dv < reach * 1.2) { let top = q.y > ex.y * 0.5; let w = reflect_seam(q.x, max(dv, 0.0), reach, sd + select(61u, 62u, top), tip); sl += vec2f(w.x, select(w.y, -w.y, top)) * 0.5; crest = max(crest, w.z * 0.6); }
      if (du < reach * 1.2) { let top = q.x > ex.x * 0.5; let w = reflect_seam(q.y, max(du, 0.0), reach, sd + select(63u, 64u, top), tip); sl += vec2f(select(w.y, -w.y, top), w.x) * 0.5; crest = max(crest, w.z * 0.6); }
    }
    let res = far * (1.0 - smoothstep(0.08, 0.25, foot / c1));
    sl *= S.k.x * mix(0.3, 1.0, res) * min(k, 1.5) * (1.0 - 0.25 * small);
    sl *= 0.7 / sqrt(0.49 + dot(sl, sl));
    n = normalize(n + T * sl.x + B * sl.y);
    val = saturate(crest * min(k, 1.0)) * res; streak = A.w * res * min(k, 1.0);
    //                                                                    
    o.s.aniso = 0.0; o.s.anisoDir = ng;
  } else if (own) {
    //                                                  
    var G = o.s.anisoDir - ng * dot(o.s.anisoDir, ng);
    if (tier < 2u && o.s.aniso < 0.05 && axi < 3u && form > 0u) {
      var ax = vec3f(0); ax[axi] = 1.0;
      if (abs(dot(ax, ng)) < 0.7) { G = cross(ax, ng); o.s.aniso = select(0.6, 0.45, tier == 1u); }
    }
    if (dot(G, G) < 1e-6) { G = T; }
    o.s.anisoDir = normalize(G);
    val = k / 2.0;
  } else {
    var G = o.s.anisoDir - ng * dot(o.s.anisoDir, ng);
    var ax = vec3f(0); if (axi < 3u) { ax[axi] = 1.0; }
    var along = 0.0; var across = 0.0; var turned = false; var run = 0.0; var lean = vec3f(0);
    let side = abs(dot(ax, ng));
    let ref0 = select(vec3f(0, 0, 1), vec3f(1, 0, 0), axi == 2u); let ref1 = cross(ax, ref0);
    if (axi < 3u && form > 0u && side < 0.7) {
      //                                                                                 
      G = cross(ax, ng); turned = true;
      let arc = atan2(dot(ng, ref1), dot(ng, ref0));
      if (form == 1u) { along = dot(i.pos, ax); across = arc * u * 16.0; run = along; lean = ax; }
      else { along = arc * u * 40.0; across = dot(i.pos, ax); run = along; lean = G; }
    } else if (axi < 3u && form == 3u) {
      let rad = i.pos - ax * dot(i.pos, ax);
      if (dot(rad, rad) > 1e-6) {
        G = cross(ax, normalize(rad)); across = length(rad); along = atan2(dot(rad, ref1), dot(rad, ref0)) * across; run = along; lean = G; turned = true;
      }
    }
    G = G - ng * dot(G, ng);
    if (dot(G, G) < 1e-6) { G = T; } G = normalize(G); let C = cross(ng, G);
    if (!turned) {
      if (many && mapped) { along = i.uv.y; across = i.uv.x; run = along; lean = i.btan; }
      else { along = dot(i.pos, G); across = dot(i.pos, C); run = along; lean = G; }
    }
    let g = vec2f(along, across) / u;
    if (tier == 5u) {
      //                                                                                
      let q = select(p, i.uv, mapped) / u;
      let w1 = reflect_nd(q / 400.0 + vec2f(f32(sd & 31u)), sd + 51u);
      let TT = select(T, i.tangent, mapped); let BB = select(B, i.btan, mapped);
      let pr = reflect_r(sd + 53u).xy - 0.5;
      n = normalize(n + (TT * w1.y + BB * w1.z) * 0.05 + (TT * pr.x + BB * pr.y) * 0.08);
      let ch = g.y / 12.0; let cv = 1.0 - smoothstep(1.5, 4.0, foot / u);
      streak = mix(0.5, 0.5 + 0.3 * sin(ch * 6.2832), cv * far);
      o.s.anisoDir = G;
    } else {
      o.s.anisoDir = G;
      if (turned) { o.s.aniso = max(o.s.aniso, select(0.6, 0.45, tier == 1u)); }
      //                                                                                                       
      if (tier < 2u) { n = normalize(mix(ng, n, select(0.4, 0.2, tier == 1u))); o.s.rough = mix(o.s.rough, 0.36, 0.5); }
      let kf = 1.0 - smoothstep(1.0, 2.5, foot / u);
      if ((tier < 3u || (tier == 6u && !reflect_cheap)) && kf * far > 0.0) {
        let s1 = reflect_nd(g / vec2f(140.0, 5.0), sd + 31u).x;
        var s2 = 0.5; if (!reflect_cheap && tier < 2u) { s2 = reflect_nd(g / vec2f(60.0, 2.5), sd + 32u).x; }
        streak = mix(0.5, saturate(0.5 + (s1 - 0.5) * 1.1 + (s2 - 0.5) * 0.8), far * kf);
        //                                                                                                   
        let sw = reflect_nd(vec2f(run / (u * 160.0), 0.5), sd + 41u);
        n = normalize(n + lean * (sw.y * S.m.z * far * select(0.4, 1.0, tier == 0u)));
      }
    }
    val = k / 2.0;
  }
  let nv = dot(n, V); if (nv < 0.05) { n = normalize(n + V * (0.05 - nv)); }
  o.s.n = n;
  var gl = 0.0;
  if (S.k.z > 0.0 && far > 0.0 && !pale && (tier <= 1u || foil || tier == 6u)) {
    let toO = transpose(x.toWorld);
    let L = normalize(toO * S.sun);
    if (dot(L, ng) > 0.0 && dot(L + V, L + V) > 1e-4) {
      //                                                      
      let Hw = normalize(S.sun + x.toWorld * V);
      let trav = dot(Hw, S.sweep);
      let cell = S.m.y * 24.0;
      let dk = select(select(0.5, 1.0, tier == 0u), 0.6 + 3.0 * val, foil);
      gl = reflect_glint(p, cell, foot, trav, S.k.y, min(S.k.z * dk, 0.9), sd) * far * smoothstep(0.0, 0.25, dot(L, ng)) * min(k, 1.0);
    }
  }
  var q = select(tier, 7u, pale) * 256u + u32(clamp(val, 0.0, 1.0) * 255.0);
  if (tier == 6u) {
    //                                                                                         
    var cv = 15u;
    if (reflect_tc.w >= 0.0) {
      let rad = 1.0 / max(reflect_tc.w, 1e-4);
      cv = select(u32(clamp(round(log2(rad / 0.25) * 1.6) + 1.0, 1.0, 14.0)), 0u, rad > 90.0);
      if (cv > 0u) { o.s.anisoDir = reflect_tc.xyz; }
    }
    q = tier * 256u + cv * 16u + u32(clamp(round(k * 7.5), 1.0, 15.0));
  }
  o.s.f0 = select(0.5 + f32(q - 1024u) / 2048.0, 0.25 + f32(q) / 4096.0, q < 1024u);
  o.s.sheen = saturate(gl);
  o.s.coatRough = saturate(streak);
  return o;
}
`;
  return outer ? triCurve(out) : out;
}
