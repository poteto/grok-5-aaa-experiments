import { GRADE } from './grade.js';
export { GRADE };

export const HEAD = 12,
  NREF = 4;
export const SLOTS = (() => {
  const S = {};
  let n = HEAD * 4;
  for (const k in GRADE) {
    const c = Array.isArray(GRADE[k]) ? 3 : 1;
    if (c === 3 && n % 4 > 1) n += 4 - (n % 4);
    S[k] = n;
    n += c;
  }
  S.__n = Math.ceil(n / 4);
  return S;
})();
const X = 'xyzw';
const lit = (x) => {
  const v = Number.isFinite(+x) ? +(+x).toFixed(5) : 0;
  const t = String(v);
  return /[.e]/.test(t) ? t : t + '.0';
};

function decl(fixed) {
  let s = '';
  for (const k in GRADE) {
    const n = SLOTS[k],
      v = n >> 2,
      c = n & 3,
      f = fixed && (fixed[k] ?? GRADE[k]);
    if (Array.isArray(GRADE[k]))
      s += `fn g_${k}() -> vec3f { return ${fixed ? `vec3f(${[0, 1, 2].map((i) => lit(f[i])).join(', ')})` : `FR[ALT0 + ${v}u].${X.slice(c, c + 3)}`}; }\n`;
    else s += `fn g_${k}() -> f32 { return ${fixed ? lit(f) : `FR[ALT0 + ${v}u].${X[c]}`}; }\n`;
  }
  return s;
}

export function compWGSL({ base, N, map, mapN, keys, fixed }, part = '') {
  const common = /* wgsl */ `
const ALT0 = ${base}u;
const ALTN = ${N}u;
fn AH(i: u32) -> vec4f { return FR[ALT0 + i]; }
${decl(fixed)}
var<private> aOwn: f32; var<private> aKey: vec3f; var<private> aThru: vec3f; var<private> aFire: vec3f;
fn aUnpack(v: f32) -> vec3f { return unpack4x8unorm(u32(v)).xyz; }
fn aSat(c: vec3f, k: f32) -> vec3f { return max(mix(vec3f(lum(c)), c, k), vec3f(0)); }
fn aCeil(c: vec3f, top: f32) -> vec3f { let l = lum(c); let k = top * 0.5; if (l <= k) { return c; } let e = l - k; return c * ((k + e / (1.0 + e / k)) / l); }
fn aCon(c: vec3f, g: f32, p: f32) -> vec3f { let l = max(lum(c), 1e-5); return c * pow(l / p, g - 1.0); }
fn aLobe(n: vec3f, h: vec3f, w: f32) -> f32 { let c = max(dot(n, h), 0.0); let a2 = w * w; let d = c * c * (a2 - 1.0) + 1.0; return a2 * a2 / (d * d); }
fn aCore(dp: f32, dk: f32) -> vec3f { return max(vec3f(1) + (g_coreCol() - 1.0) * min(1.3, dp * g_core() * 1.5 * dk), vec3f(0.2)); }
`;
  const food = /* wgsl */ `
fn aAt(f: u32, k: u32) -> u32 { return ALT0 + ${keys}u + (k * ALTN + min(f - 3u, ALTN - 1u)) * 2u; }
struct AFetch { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec2f };
fn aOne(o: u32) -> AFetch {
  let a = FR[o]; let b = FR[o + 1u];
  let a0 = aUnpack(a.x); let a1 = aUnpack(a.y); let a2 = aUnpack(a.z); let a3 = aUnpack(a.w); let a4 = aUnpack(b.x);
  let a5 = aUnpack(b.y);
  return AFetch(vec4f(a0, a1.x), vec4f(a1.yz, a2.xy), vec4f(a2.z, a3), vec4f(a4, a5.x), a5.yz);
}
fn aMixF(A: AFetch, B: AFetch, w: f32) -> AFetch {
  return AFetch(mix(A.a, B.a, w), mix(A.b, B.b, w), mix(A.c, B.c, w), mix(A.d, B.d, w), mix(A.e, B.e, w));
}
fn aFetch(f: u32) -> AFetch { let H = AH(0u); return aMixF(aOne(aAt(f, u32(H.x))), aOne(aAt(f, u32(H.y))), H.z); }

//
//
//
struct ANode { a0: vec4f, a1: vec4f, a2: vec4f, a3: vec4f, a4: vec4f };
fn aNode(fa: u32, fb: u32, w: f32, m: u32, p: vec3f) -> ANode {
  var A = aFetch(fa);
  if (w > 0.001) { A = aMixF(A, aFetch(fb), w); }
  let air = AH(1u).w; let L = AH(2u); let Bk = AH(4u).xyz;
  let v = normalize(u.eye.xyz - p);
  let mn = normalize(A.a.xyz * 2.0 - 1.0 + vec3f(0, 1e-3, 0));
  let deep = A.a.w; let lt = A.b.x; let thin = A.b.y; let under = A.b.z; let hgt = A.b.w;
  let sG = A.c.x; let sD = A.c.y * 2.0 - 1.0; let sW = A.c.z; let sS = A.c.w;
  let rd = normalize(A.d.xyz * 2.0 - 1.0 + vec3f(0, 1e-3, 0)); let fringe = A.e.x; let patchy = A.e.y;
  let noodle = m == 0u; let meat = m == 4u; let pale = m == 1u || m == 7u;

  //
  let form = sat(dot(mn, L.xyz) * 0.6 + 0.4);
  let dk = g_dark() * mix(1.0, g_darkAir(), air);
  let shp = mix(1.0, mix(max(0.1, 1.0 - (1.0 - g_shapeLo()) * dk), g_shapeHi(), sat(form * 0.6 + lt * 0.5)), g_shape());
  //
  let dp = mix(max(deep, (1.0 - hgt) * 0.9), deep, air);
  let coreT = aCore(dp, dk);
  let dodge = max(0.2, select(1.0 + sD * g_burn() * dk, 1.0 + sD * g_dodge(), sD > 0.0));
  let expo = mix(g_bed(), g_air(), air) * dodge;

  var kg: vec3f; var fg: f32;
  if (noodle) {
    let k0 = max(g_key() * shp, 1e-3); kg = coreT * k0;
    fg = g_fill() * mix(1.0, g_fillAir(), air) * mix(1.0, shp, 0.7) / k0;
  } else if (meat) {
    let k0 = 0.9 * mix(1.0, shp, 0.6); kg = mix(vec3f(1), coreT, 0.5) * g_meat() * g_meatCol() * k0; fg = 0.5 / k0;
  } else {
    var k = select(g_veg(), g_pale(), pale);
    if (m == 6u) { k *= g_carrot(); } if (m == 5u) { k *= g_chili(); } if (m == 3u) { k *= 0.55; }
    let k0 = 0.9 * mix(1.0, shp, 0.5);
    kg = mix(vec3f(1), coreT, 0.5) * k * k0 * expo; fg = g_vegFill() / k0;
    if (pale) { kg *= vec3f(1.0, 0.95, 0.8); }
    if (m == 3u) { kg *= vec3f(0.95, 1.0, 0.75); }
  }

  //
  let edge = sat(thin * 0.6 + fringe * 0.6 + (1.0 - dp) * 0.3 - 0.3);
  let rimv = 1.0 - sat(abs(dot(mn, v)));
  let back = sat(dot(mn, Bk) * 0.5 + 0.5);
  let gw = g_glow() * (edge * (0.3 + 0.7 * rimv) * (0.4 + 0.6 * back) * mix(0.4, 1.0, air) + sW * g_glowK() * (0.5 + 0.5 * edge))
  + g_rim() * ss(0.45, 1.0, fringe) * (0.3 + 0.7 * sat(dot(mn, L.xyz) * 0.7 + 0.5)) * mix(0.3, 1.0, air);
  let inn = g_inner() * 0.12 * ss(0.1, 0.7, dp) * (0.35 + 0.65 * lt) * select(0.3, 1.0, noodle);
  let warm = g_fireAir() * air * under * under * 0.3;
  let open = sat(1.25 - dp * 1.1) * mix(0.25 + 0.75 * ss(0.3, 0.8, hgt), 1.0, air);
  let place = (g_sheenBase() * (0.3 + 0.9 * lt) + sG * 1.2) * open * mix(1.0, g_glintAir(), air);
  var o = ANode(vec4f(mn, dp), vec4f(kg, fg), vec4f(rd, place), vec4f(gw * 0.33, inn, warm, edge), vec4f(sG, sS, patchy, expo));
  if (g_show() > 5.5) {
    var dbg = vec3f(lt, under, hgt * 0.3);
    switch i32(g_show() + 0.5) {
      case 6: {
        dbg = select(select(select(vec3f(0.1, 0.8, 0.1), vec3f(0.9, 0.9, 0.9), pale), vec3f(0.8, 0.1, 0.1), meat), vec3f(0.5, 0.3, 0.05), noodle);
      }
      case 7: { dbg = (mn * 0.5 + 0.5) * 0.8; }
      case 8: { dbg = vec3f(deep, thin, 0.1); }
      case 9: {
        dbg = vec3f(sG, max(sD, 0.0) + sS * 0.3, max(-sD, 0.0) + sW);
      }
      default: {}
    }
    o.a3 = vec4f(dbg * 0.5, 0);
  }
  return o;
}

//
//
fn altPreFood(s0: S, i: VO) -> S {
  var s = s0;
  if (g_mix() <= 0.0) { return s; }
  if (i.m == 0u) {
    let l = max(lum(s.alb), 1e-4);
    var a = mix(s.alb, g_hue() * l, sat(g_even()));
    a = aSat(a, g_sat()) * g_soy() * g_alb();
    a *= mix(vec3f(1), vec3f(0.6, 0.52, 0.44), sat(i.a4.y * g_sauceK()));
    let nz = N(vec3f(i.uv.x * 5.0, i.q.z * 9.0, 0.7));
    //
    let own = ss(0.25, 0.75, h1(i.q.z * 71.3) * 0.6 + nz.r * 0.25 + i.q.w * 0.15) * 2.0 - 1.0;
    a *= max(vec3f(1) + select(vec3f(0.2, 0.36, 0.5) * -own, vec3f(-0.22, -0.36, -0.4) * own, own > 0.0) * g_spread(), vec3f(0.2));
    aOwn = own;
    //
    let ch = ss(0.62, 0.8, (1.0 - i.a4.z) * 0.55 + nz.a * 0.45 + (i.c.a - 0.4) * 0.3) * g_char();
    a = min(a * mix(vec3f(1), vec3f(0.45, 0.36, 0.3), sat(ch)), vec3f(0.98));
    s.trans *= clamp(a / max(s.alb, vec3f(0.01)), vec3f(0), vec3f(3));
    s.alb = mix(s.alb, a, g_mix());
    return s;
  }
  if (i.m >= 1u && i.m <= 7u && i.q.w > 9.5) {
    let l = max(lum(s.alb), 1e-4); let own = i.c.rgb / max(lum(i.c.rgb), 1e-4);
    var k = g_vegHue();
    if (i.m == 4u || i.m == 1u || i.m == 7u) { k *= 0.4; }
    if (i.m == 2u) { k *= ss(0.9, 1.3, s.alb.g / max(s.alb.r, 1e-4)) * 0.6 + 0.4; }
    s.alb = mix(s.alb, own * l, k * ss(0.01, 0.05, l));
    s.trans = s.alb * (lum(s.trans) / l);
  }
  return s;
}

fn altFood(i: VO, s: S, n0: vec3f, v: vec3f, ao: f32, col: vec3f, spec: vec3f, plain: vec3f) -> vec3f {
  if (g_mix() <= 0.0) { return plain; }
  let ex = AH(0u).w * u.amb2.w / AH(3u).w;
  let air = AH(1u).w;
  let mn = normalize(i.a0.xyz + vec3f(0, 1e-4, 0)); let dp = i.a0.w;
  let sG = i.a4.x; let patchy = i.a4.z; let expo = i.a4.w;
  let m = i.m;
  let noodle = m == 0u; let meat = m == 4u; let pale = m == 1u || m == 7u;

  //
  let key = aKey * ex; let fill = max(col - aKey - aThru - aFire, vec3f(0)) * ex; let thru = aThru * ex;
  let fire = aFire * ex; let gl = min(spec, vec3f(20.0)) * ex;

  let dbg = g_show();
  if (dbg > 0.5) {
    var o = i.a3.xyz;
    switch i32(dbg + 0.5) {
      case 1: { o = key; } case 2: { o = fill; } case 3: { o = gl; } case 4: { o = thru * 4.0; } case 5: { o = fire; }
      default: {}
    }
    return o / ex;
  }

  let coreT = aCore(dp, g_dark() * mix(1.0, g_darkAir(), air));
  var body = (key + fill * i.a1.w) * i.a1.xyz; var gk = 1.0;
  if (noodle) {
    body *= mix(1.0, ao * ao * 1.3, g_crev());
    body = aCon(aSat(body, g_sat2()), g_contrast(), g_pivot()) * expo;
    //
    let bl = lum(body) + 1e-4; let fl0 = g_floor() * mix(0.6, 1.0, air);
    body *= sqrt(bl * bl + fl0 * fl0 * min(1.0, bl * 60.0)) / bl;
    body = aCeil(body, g_ceil() * mix(1.0, g_ceilAir(), air));
  } else if (meat) {
    body = aCeil(aCon(aSat(body, g_meatSat()), 1.2, g_pivot() * 0.6) * expo, g_ceil() * 0.45); gk = g_meatGloss();
  } else {
    var vs = select(g_vegSat(), 1.2, pale); var top = g_ceil() * 1.2;
    if (m == 6u) { vs = 1.0; top = g_ceil() * 0.9; }
    if (m == 3u) { vs = 1.1; top = g_ceil() * 0.6; }
    if (pale) { top = g_ceil() * 0.85; }
    body = aCeil(aSat(body, vs), top); gk = g_vegGloss();
  }

  //
  let edge = i.a3.w;
  let albN = s.alb / max(max(s.alb.r, max(s.alb.g, s.alb.b)), 0.05);
  let tk = select(select(select(0.6, 1.0, noodle), 0.1, meat), 1.1, pale);
  let gcol = select(g_glowCol(), albN * vec3f(1.0, 0.92, 0.7), !noodle);
  let facing = 0.5 + 0.5 * sat(dot(n0, AH(4u).xyz) * 0.5 + 0.5);
  let inn = g_innerCol() * i.a3.y * (0.6 + 0.4 * sat(dot(n0, v)));
  let through = thru * g_thru() * tk * select(vec3f(1), vec3f(1.0, 0.9, 0.6), noodle) * (0.3 + 0.9 * edge) * coreT + gcol * i.a3.x * tk * facing + inn;
  let warm = vec3f(1.0, 0.5, 0.15) * albN * i.a3.z * (0.4 + 0.6 * sat(-n0.y * 0.5 + 0.5));

  //
  let gl0 = lum(gl); var gloss = gl * (gl0 / (gl0 + g_haze())) * g_gloss() * gk * (0.6 + 0.8 * sG);
  let aok = mix(0.6, 1.0, ao);
  let place = i.a2.w * aok;
  let rd = normalize(i.a2.xyz + vec3f(0, 1e-4, 0));
  let h = normalize(v + rd);
  let T = normalize(i.t); let th = dot(T, h); let w2 = g_glintW() * g_glintW() * (2.0 + 1.5 * air);
  let nd = dot(n0, h);
  if (place > 0.002 || (noodle && th * th < w2 * 2.0 && nd > 0.55)) {
    let gate = aLobe(mn, h, g_sheenW() * 1.6);
    let cn = select(s.n, s.cn, dot(s.cn, s.cn) > 0.5);
    let gn = normalize(mix(cn, mn, g_share()));
    let bf = g_bead() * mix(1.0, 0.55, air);
    let nz1 = N(vec3f(i.uv.x * bf, i.q.z * 13.0, i.q.z * 3.0 + i.uv.y * 30.0));
    let nz2 = N(vec3f(i.uv.x * g_bead() * 0.35, i.q.z * 7.0 + 0.5, i.q.z * 5.0 + i.uv.y * 20.0)).a;
    //
    let zone = ss(0.25, 0.75, patchy * 0.6 + nz2 * 0.4 + (sG - 0.3) * 0.25);
    let ov = nz1.r * 0.6 + nz1.a * 0.4;
    let oa = g_oilAt() - 0.04 * air;
    let oil = mix(1.0, ss(oa, oa + 0.06, ov) * (0.25 + 0.75 * zone), g_breakup());
    let broad = aLobe(gn, h, g_sheenW());
    var crisp: f32; var halo: f32; var scat = 0.0;
    if (noodle) {
      let kk = exp(-(th * th) / w2);
      crisp = kk * ss(g_sideAt(), 1.0, nd) * (0.2 + 0.8 * gate);
      halo = exp(-(th * th) / (w2 * 5.0)) * ss(g_sideAt() - 0.4, 1.0, nd) * gate;
      //
      let open = sat(1.25 - dp * 1.1) * aok * mix(0.25 + 0.75 * ss(0.3, 0.8, 1.0 - dp / 0.9), 1.0, air);
      scat = g_scatter() * kk * kk * ss(0.55, 0.95, nd) * ss(oa + 0.02, oa + 0.07, ov) * sat(0.6 + 0.6 * aOwn) * open * mix(0.4, 1.0, sat(dot(mn, AH(2u).xyz) * 0.6 + 0.5)) * mix(0.7, 1.3, air);
    } else {
      let pn = normalize(mix(cn, mn, g_share() * 0.5));
      crisp = aLobe(pn, h, g_glintW() * 1.6); halo = aLobe(pn, h, g_glintW() * 3.0);
    }
    //
    let shc = mix(g_sheenCol(), g_sheenCol() * albN, g_sheenTint());
    gloss += (shc * (broad * g_sheen() * 0.4 + halo * g_halo()) * (0.3 + 0.7 * zone) + g_sheenCol() * crisp * g_glint() * oil * 0.4) * place * gk + mix(g_sheenCol(), shc, 0.3) * scat;
  }
  gloss = min(gloss * g_shine(), vec3f(14.0));
  if (g_solo() > 0.5) { return select(select(gloss, through, g_solo() > 1.5), body, g_solo() > 2.5) / ex; }

  let o = body + through * expo + fire * g_fire() + warm + gloss;
  return mix(plain, o / ex, g_mix());
}
`;
  const hard = /* wgsl */ `
fn aMap(p: vec2f) -> vec3f {
  let q = clamp((p / 0.22 * 0.5 + 0.5) * ${mapN}.0 - 0.5, vec2f(0), vec2f(${mapN - 1}.001));
  let i = vec2u(q); let f = fract(q); let o = ALT0 + ${map}u + i.x + i.y * ${mapN}u;
  return mix(mix(aUnpack(FR[o].x), aUnpack(FR[o + 1u].x), f.x), mix(aUnpack(FR[o + ${mapN}u].x), aUnpack(FR[o + ${mapN + 1}u].x), f.x), f.y);
}
//
fn altPreSteel(s0: S, i: VO, n0: vec3f) -> S {
  var s = s0;
  if (g_mix() > 0.0 && i.m == 10u && i.c.a < 0.5) {
    let rr = length(i.l.xz) / 0.21;
    let W = textureSampleLevel(wearT, lin, i.l.xz / 0.21 * 0.5 + 0.5, 0.0);
    let f = sat(g_film() * g_steelMix() * g_mix() * (1.0 - ss(0.7, 0.98, rr)) * (1.0 - sat(W.b * 1.5)) * (0.5 + 0.8 * N(vec3f(i.l.xz * 5.0, 0.2)).r));
    s.coat = max(s.coat, min(1.2, s.coat + f * 0.7));
    s.wet = max(s.wet, f);
    s.crough = mix(s.crough, g_filmR(), f);
    s.cn = normalize(mix(select(s.n, s.cn, dot(s.cn, s.cn) > 0.5), n0, f * g_filmFlat()));
  }
  return s;
}

fn altSteel(i: VO, s: S, n0: vec3f, v: vec3f, ao: f32, col: vec3f, spec: vec3f, plain: vec3f) -> vec3f {
  let m = i.m;
  if (g_show() > 0.5) { return plain * 0.15; }
  let k = g_mix() * g_steelMix();
  if (k <= 0.0 || (m != 10u && m != 11u && m != 28u)) { return plain; }
  let ex = AH(0u).w * u.amb2.w / AH(3u).w;
  let d = max(col - aFire, vec3f(0)) * ex; let fl = aFire * ex; let sp = min(spec, vec3f(30.0)) * ex;
  var o: vec3f;
  if (m == 10u) {
    let q = toWok(i.w); let M = aMap(q.xz); //
    let cn = select(s.n, s.cn, dot(s.cn, s.cn) > 0.5);
    let r = reflect(-v, cn);
    let nv = max(dot(cn, v), 1e-3);
    let sm = N(vec3f(q.xz * 6.0, 0.4));
    let film = (0.6 + 0.8 * sm.r) * (1.0 - ss(0.85, 1.02, length(q.xz) / 0.21)) * select(1.0, 0.0, i.c.a > 0.5);
    var sheen = vec3f(0);
    if (AH(4u).w > 0.5) {
      //
      let uvw = q.xz / 0.21 * 0.5 + 0.5;
      let W = textureSampleLevel(wearT, lin, uvw, 0.0);
      let T = textureSampleLevel(wokT, lin, uvw, 0.0);
      //
      let rr = length(q.xz) / 0.21; let dr = q.xz / max(length(q.xz), 1e-4);
      let smear = N(vec3f(dr * 0.9 + 0.3, rr * 7.0)).r * 0.65 + N(vec3f(dr * 2.5, rr * 16.0 + 0.5)).a * 0.35;
      let oily = (0.55 + 0.7 * sat(W.g + W.r * 0.5)) * (1.0 - 0.8 * sat(W.b * 1.5)) * mix(1.0, 0.35 + 1.3 * ss(0.3, 0.7, smear), g_smear()) * (1.0 + 0.5 * T.b);
      let bn = normalize(mix(cn, n0, g_probeFlat()));
      let rb = reflect(-v, bn);
      let F = 0.08 + 0.92 * pow(1.0 - max(dot(bn, v), 1e-3), 5.0);
      //
      var pr = env(rb, g_probeR()) * ex;
      let pl = lum(pr) + 1e-4;
      pr *= (pl / (pl + g_probeToe())) / (1.0 + pl / g_probeK());
      pr = mix(pr, vec3f(lum(pr)), 0.3) * vec3f(1.0, 0.84, 0.64);
      sheen = pr * F * film * oily * ao * mix(0.3, 1.0, wokVis(i.w + n0 * 0.004, rb, 1.0)) * g_probe() * (1.0 + 0.4 * M.x);
    } else {
      //
      var card = 0.0;
      for (var j = 0u; j < ${NREF}u; j++) {
        let R = AH(8u + j); if (R.w <= 0.0) { continue; }
        let z = dot(r, R.xyz); if (z < 0.3) { continue; }
        let tx = normalize(cross(vec3f(0, 1, 0.001), R.xyz)); let ty = cross(R.xyz, tx);
        let e = vec2f(dot(r, tx) / (g_steelW() * 2.5), dot(r, ty) / g_steelW()) / z;
        let e2 = dot(e, e);
        card += R.w * (exp(-e2 * 0.5) * 0.12 + exp(-e2 * 1.5) * 0.35 + exp(-e2 * 7.0) * 1.4);
      }
      sheen = vec3f(1.0, 0.86, 0.7) * card * g_steelSheen() * film * (0.5 + M.x) * ao * 0.5;
    }
    if (AH(4u).w < 0.5) { sheen = aCeil(sheen, 0.6); }
    sheen *= (1.0 - 0.5 * AH(2u).w) * g_shine();
    let burn = 1.0 - 0.4 * M.y;
    let sl = lum(sp); let spk = sp * (sl / (sl + g_steelHaze())) * g_steelGloss();
    let filled = AH(4u).w > 0.5;
    let gl2 = spk * (1.0 + select(0.5, 0.2, filled) * M.x) * burn * select(vec3f(1), vec3f(1.0, 0.95, 0.88), filled) + sheen;
    o = d * g_steel() * g_steelCol() * burn + fl * g_fire() + select(gl2, aCeil(gl2, max(g_steelTop(), 0.1)), filled);
  } else if (m == 11u) { o = (d + sp) * g_steelOut() + fl; }
  else { o = d + fl + sp * g_steelRim(); }
  return mix(plain, o / ex, k);
}
`;
  return common + (part === 'hard' ? '' : food) + (part === 'food' ? '' : hard);
}

export function splice(code, cfg, part) {
  const rep = (a, b) => {
    if (!code.includes(a)) throw new Error('kitchen alt: missing ' + a);
    code = code.replace(a, () => b);
  };
  try {
    const i0 = code.indexOf('@fragment fn fs(');
    if (i0 < 0) throw new Error('kitchen alt: no fragment stage');
    for (const need of ['fn env(', 'fn wokVis(', 'fn toWok(', 'var wearT', 'var wokT', 'fn h1(', 'fn N('])
      if (!code.includes(need)) throw new Error('kitchen alt: missing ' + need);
    const fs = code.slice(i0);
    code = code.slice(0, i0);
    if (part !== 'hard') {
      rep(
        '@location(7) t: vec3f };',
        '@location(7) t: vec3f, @location(8) a0: vec4f, @location(9) a1: vec4f, @location(10) a2: vec4f, @location(11) a3: vec4f, @location(12) a4: vec4f };',
      );
      rep(
        'o.m = u32(V[i*5u+2u].w + 0.5); return o;',
        `o.m = u32(V[i*5u+2u].w + 0.5);
  let fa = u32(V[i*5u].w);
  if (fa >= 3u && fa < 3u + ALTN) {
    let A = aNode(fa, u32(V[i*5u+1u].w), V[i*5u+2u].z, o.m, P.p); o.a0 = A.a0; o.a1 = A.a1; o.a2 = A.a2; o.a3 = A.a3;
    o.a4 = A.a4;
  }
  return o;
`,
      );
    }
    const head = code + compWGSL(cfg, part);
    code = fs;
    const pre =
      part === 'food'
        ? 'altPreFood(material(i, n0, v, fw), i)'
        : part === 'hard'
          ? 'altPreSteel(material(i, n0, v, fw), i, n0)'
          : 'altPreSteel(altPreFood(material(i, n0, v, fw), i), i, n0)';
    rep('var s = material(i, n0, v, fw);', `var s = ${pre};`);
    const dl = /col \+= (dif\/PI[^;]*);/;
    if (!dl.test(code)) throw new Error('kitchen alt: missing diffuse');
    code = code.replace(dl, (_, e) =>
      part === 'hard'
        ? `{ let ad = ${e}; col += ad; if (fire) { aFire += ad; } }`
        : `{ let ad = ${e}; col += ad; if (fire) { aFire += ad; } else if (L.I.w > 0.5 || k == 0u) { aKey += ad; } }`,
    );
    const tr = /col \+= (s\.trans\/PI[^;]*);/;
    if (tr.test(code))
      code = code.replace(
        tr,
        (_, e) => `{ let at = ${e}; col += at; if (fire) { aFire += at; } else { aThru += at; } }`,
      );
    const fin = /col = \(col \+ min\(spec, vec3f\(60\.0\)\)\) \* u\.amb2\.w \* pool \+ s\.emit;/;
    if (!fin.test(code)) throw new Error('kitchen alt: missing sum');
    const call =
      part === 'food'
        ? 'col = altFood(i, s, n0, v, ao, aD, spec, col);'
        : part === 'hard'
          ? 'col = altSteel(i, s, n0, v, ao, aD, spec, col);'
          : 'if (food) { col = altFood(i, s, n0, v, ao, aD, spec, col); } else { col = altSteel(i, s, n0, v, ao, aD, spec, col); }';
    code = code.replace(fin, (e) => `let aD = col; ${e}\n  ${call}`);
    return head + code;
  } catch (e) {
    console.warn(String(e.message || e));
    return null;
  }
}
