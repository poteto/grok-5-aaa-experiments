import { macroWrap, MTUNE, PLACED, SPAN, NV, NV_CHIP, SLOPE } from './macro.js';
import { midCode } from './mid.js';

const f = (v) => (+v).toFixed(5);
const N = 512,
  L = 8,
  BYTES = N * N * 4;
export function richMaps(env) {
  let file = null;
  (globalThis.__spent ||= []).push([
    'tileFiles',
    () => {
      file = null;
      return 0;
    },
  ]);
  const get = (a, n) => () =>
    (file ||= env.loadBin(new URL('./assets/rich.bin', import.meta.url))).then(
      (b) => new Uint8Array(b, a * BYTES, n * BYTES),
    );
  const T = (wrap, layers, fallback, data) => ({
    width: N,
    height: N,
    layers,
    wrap,
    fallback,
    format: 'rgba8',
    kind: 'data',
    compress: false,
    data,
  });
  return { face: T('clamp', L, [0.5, 0.5, 0.5, 0], get(0, L)), felt: T('repeat', 1, [0.5, 0.5, 0.5, 0.5], get(L, 1)) };
}
export const TUNE = {
  slope: 2.0,
  fill: 13.0,
  tone: 1.8,
  each: 1.1,
  sheen: 1.0,
  occ: 0.8,
  alb: 1.0,
  chip: 0.11,
  bias: -0.05,
  felt: 0.4,
  swell: 0.22,
};
export function richCode(K, SUB, tune = {}, MK = 0, mtune = {}, mid = 0) {
  const U = { ...TUNE, ...tune };
  const code = richBase(K, SUB, U);
  if (!(MK > 0)) return code;
  const M = { ...MTUNE, ...mtune };
  if (!(mid > 0)) return macroFace(code, K, U, MK, M);
  let out = macroFace(code, K, U, MK, M);
  const rep = (x, y) => {
    if (!out.includes(x)) throw new Error('mid: ' + x);
    out = out.replace(x, y);
  };
  rep('var k = (1.0 - mk_ss(0.0045, 0.009, px)) * (1.0 - mk_ss(0.010, 0.018, fpm));', 'var k = dm_reach0(px, fpm);');
  rep(
    'struck || fract(r.w * 23.1 + r.x * 3.7) > 0.9);',
    '(struck || fract(r.w * 23.1 + r.x * 3.7) > 0.9) && fract(r.y * 31.7 + r.z * 5.3) < dm_CHIPS);',
  );
  rep(
    'let tone = (M.z * 2.0 - 1.0) * (1.0 - 0.8 * pin);',
    'let tone = (M.z * 2.0 - 1.0) * (1.0 - 0.8 * pin) * dm_calm(fpm);',
  );
  rep(`+ ${f(U.each)} * each +`, `+ ${f(U.each)} * dm_EACH * each +`);
  rep(`+ ${f(M.each)} * odd +`, `+ ${f(M.each)} * dm_EACH * odd +`);
  rep(
    'let thick = (mk_ss(front - 0.012, front + 0.01, across) - 0.2)',
    'let thick = dm_thick(mk_ss(front - 0.012, front + 0.01, across) - 0.2, across)',
  );
  rep(`* ${f(M.chip)} * clamp(skn_lift`, `* ${f(M.chip)} * dm_CHIP * clamp(skn_lift`);
  return out + midCode(mid, SUB);
}

function macroFace(code, K, U, MK, M) {
  const S = NV - NV_CHIP,
    mk = f(MK);
  const placed = PLACED.map(([i, j, l, t]) => `if (all(H.c == vec2i(${i}, ${j}))) { ml = ${l}u; mt = ${t}.0; }`).join(
    ' ',
  );
  const rep = (x, y) => {
    if (!code.includes(x)) throw new Error('macro: ' + x);
    code = code.replace(x, y);
  };
  rep(
    '  let n1 = sk_bend(c, s.n, g);',
    `  var ml = select(min(${S - 1}u, u32(pick * ${S}.0)), ${S}u + min(${NV_CHIP - 2}u, u32(pick * ${NV_CHIP - 1}.0)), struck || fract(r.w * 23.1 + r.x * 3.7) > 0.9);
  var mt = floor(fract(r.w * 7.7) * 2.999);
  ${placed}
  let mn = mt * 2.0943951; let mc = vec2f(cos(mn), sin(mn));
  let mb = vec2f(-mc.y, mc.x) * select(1.0, -1.0, fract(r.x * 17.3) > 0.5 && ml < ${S}u);
  let ms = ${f(SPAN / 1.2)} / skn_P;
  let N = hm_tile_read(vec2f(dot(H.o, mc), dot(H.o, mb)) * ms + ${f(SPAN / 2)}, ml, vec2f(dot(c.gx, mc), dot(c.gx, mb)) * ms, vec2f(dot(c.gy, mc), dot(c.gy, mb)) * ms);
  let g1 = (N.xy * 2.0 - 1.0) * ${f(SLOPE)};
  //                                                                  
  let fin = fract(r.y * 5.3 + r.z * 11.1);
  let gm = (mc * g1.x + mb * g1.y) * ${f(M.slope * MK)} * k * dr_K * mix(0.4, 1.3, fin * fin * (3.0 - 2.0 * fin)) * mix(0.35, 1.0, max(mk_ss(0.006, 0.022, skn_edge(H.o).x), N.w));
  let n1 = sk_bend(c, s.n, g + gm);`,
  );
  rep(
    '  st = 1.8 * st',
    `  let mtone = N.z * 2.0 - 1.0;
  //                                                                                         
  let q2 = skn_r4(skn_h(H.c, c.seed + 3311u));
  let ma = q2.x * 6.2832; let md = vec2f(cos(ma), sin(ma));
  let across = dot(H.o, md) + 0.02 * sin(dot(H.o, vec2f(-md.y, md.x)) * 30.0 + q2.y * 6.0);
  let front = 0.04 + 0.04 * q2.y;
  let thick = (mk_ss(front - 0.012, front + 0.01, across) - 0.2) * (q2.z - 0.5) * 2.6;
  let odd = clamp((q2.w - 0.5) * 2.6, -1.0, 1.0);
  //                                                                              
  let hv = normalize(key + c.V);
  let gl = dot(sk_bend(c, c.hn, gm), hv) - dot(c.hn, hv);
  let glint = mk_ss(0.045, 0.09, gl) * (1.0 - mk_ss(0.001, 0.0025, fpm)) * (1.0 - saturate(N.w)) * mk_ss(0.012, 0.025, skn_edge(H.o).x);
  st += ${f(M.glint * MK)} * glint * k * mix(0.3, 1.2, fin);
  st += (${f(M.tone)} * mtone * mix(0.6, 1.2, fract(q2.x * 7.1 + q2.z * 3.3)) + thick + ${f(M.each)} * odd + ${f(M.bias)}) * ${mk} * k * dr_K;
  st = 1.8 * st`,
  );
  rep('st = 1.8 * st / sqrt(3.24 + st * st);', 'st = 2.6 * st / sqrt(6.76 + st * st);');
  rep('let sh = (each', `let sh = (odd * ${f(0.5 * MK)} + each`);
  const e = code.indexOf('  // chipped coating');
  code =
    code.slice(0, e) +
    `  let ch = saturate(N.w) * k * min(dr_K * ${mk}, 1.0);
  if (ch > 0.004) {
    let rel = dot(n1, key) - dot(s0.n, key);
    let body = vec3f(1.04, 1.0, 0.95) * ${f(M.chip)} * clamp(skn_lift, 1.0, 4.0) * exp2(clamp(${f(M.body)} * mtone + 3.0 * rel, -3.0, 1.0));
    s.albedo = mix(s.albedo, body, ch);
    s.occl = mix(s.occl, max(s0.occl, 1.0) * 1.2 * exp2(clamp(mtone, -1.0, 0.5)), ch); s.cavity = mix(s.cavity, 1.0, ch); s.selfShadow *= 1.0 - 0.8 * ch; s.keep = mix(s.keep, 0.6, ch);
    s.n = normalize(mix(s.n, sk_bend(c, c.hn, gm), ch));
    s.rough = mix(s.rough, 0.9, ch);
    s.f0 = mix(s.f0, 0.03, ch);
  }
  return s;
}
`;
  return macroWrap(!!globalThis.__tileStream) + code;
}
function richBase(K, SUB, U) {
  return /* wgsl */ `
const dr_K = ${f(K)};
//                                                                                                          
fn dr_use(r: vec4f) -> f32 { return saturate(0.5 + (r.x + r.y - 1.0) * 0.7); }
fn dr_face(c: SkCtx, s0: SkSurf) -> SkSurf {
  var s = s0;
  if (c.kind != SK_OWN_TILES || ((c.x.user.x >> 22u) & 1u) == 0u || c.tag < ${SUB.near}u || c.tag > ${SUB.cutnear}u) { return s; }
  if (!(c.ldata.y > 0.5 || c.vedge > 2097151.5)) { return s; }
  let la = length(c.dpx); let lb = length(c.dpy);
  let fpm = max(sqrt(la * lb), max(la, lb) / 8.0);
  let px = sqrt(max(abs(dot(cross(c.dpx, c.dpy), c.V)), 1e-10)) * select(1.0, OF.res.y / 1080.0, OF.res.y > 0.0);
  var k = (1.0 - mk_ss(0.0045, 0.009, px)) * (1.0 - mk_ss(0.010, 0.018, fpm));
  if (k <= 0.0) { return s; }
  let cut = c.tag >= ${SUB.cutfar}u;
  //                                              
  if (cut) { let v = max(c.vedge - select(0.0, 2097152.0, c.vedge > 2097151.5) - 256.0, 0.0); k *= mk_ss(0.06, 0.11, max(v - floor((v + 0.5) / 512.0) * 512.0, 0.0) / 500.0); }
  k *= 1.0 - saturate(s.aux.y * 1.5);
  if (k <= 0.0) { return s; }
  let H = skn_hex(c.q);
  let r = skn_r4(skn_h(H.c, c.seed + 3305u));
  let worn = dr_use(r);
  let struck = worn > ${f(0.8 - 0.08 * (K - 1))};
  let pick = fract(r.z * 13.7 + r.w * 3.1);
  let layer = select(min(3u, u32(pick * 4.0)), 4u + min(3u, u32(saturate((worn - 0.8) * 4.0 + pick * 0.5) * 4.0)), struck);
  //                                                          
  let an = floor(r.w * 2.999) * 2.0943951; let cs = vec2f(cos(an), sin(an)); let ct = vec2f(-cs.y, cs.x);
  let sc = 1.0 / (skn_P * 1.2);
  let uv = vec2f(dot(H.o, cs), dot(H.o, ct)) * sc + 0.5;
  let M = tx_layer(TX_skin_dense_tiles_face, uv, layer, vec2f(dot(c.gx, cs), dot(c.gx, ct)) * sc, vec2f(dot(c.gy, cs), dot(c.gy, ct)) * sc);
  //                                                             
  let pq = uv / sc - 0.5 / sc;
  let pa = round(atan2(pq.y, pq.x) / 2.0943951) * 2.0943951;
  let pin = (1.0 - mk_ss(0.012, 0.03, length(pq - vec2f(cos(pa), sin(pa)) * skn_P * 0.272))) * (1.0 - mk_ss(0.2, 0.9, fract(r.y * 9.31 + r.z * 5.7)));
  let g0 = (M.xy * 2.0 - 1.0) * 0.2 * (1.0 - 0.8 * pin);
  let g = (cs * g0.x + ct * g0.y) * ${f(U.slope)} * k * dr_K * mix(0.75, 1.25, worn);
  let n1 = sk_bend(c, s.n, g);
  //                                                                                                     
  let up = dot(c.L, c.hn);
  let lit = mk_ss(0.0, 0.15, up);
  let key = normalize(mix(c.V + vec3f(0.0, 0.0, 0.6) + c.hn * 0.3, c.L + c.hn * 0.25, lit));
  //                                                    
  let vd = vec2f(dot(c.V, c.T), dot(c.V, c.B));
  let each = clamp((worn - 0.5) * 2.8 + 0.45 * sin(dot(vd, vec2f(6.0, 8.0)) + r.z * 6.2832 + pick * 3.0), -1.0, 1.0);
  let tone = (M.z * 2.0 - 1.0) * (1.0 - 0.8 * pin);
  var st = ${f(U.fill)} * (dot(n1, key) - dot(s.n, key)) + (${f(U.tone)} * tone + ${f(U.each)} * each + ${f(U.bias)}) * k * dr_K;
  st = 1.8 * st / sqrt(3.24 + st * st);
  let gain = exp2(st);
  s.albedo *= mix(1.0, gain, ${f(U.alb)});
  s.occl *= mix(1.0, gain, ${f(U.occ)});
  //                      
  let sh = (each * ${f(U.sheen)} + tone * 0.3) * k * dr_K;
  s.keep = clamp(s.keep * max(0.3, 1.0 - sh), 0.0, 0.99);
  s.f0 *= max(0.5, 1.0 - 0.4 * sh);
  //                                                
  let lost = mk_ss(0.0015, 0.006, fpm) * k * 0.03;
  s.rough = tx_rough(clamp(s.rough + 0.06 * sh, 0.1, 1.0), lost * lost);
  s.n = n1;
  // chipped coating: greyed ceramic, matte
  let ch = saturate(M.w * 1.2) * k * min(dr_K, 1.4);
  if (ch > 0.004) {
    let body = vec3f(1.03, 1.0, 0.96) * ${f(U.chip)} * clamp(skn_lift, 1.0, 4.0) * (0.8 + 0.5 * tone + 0.3 * r.z);
    s.albedo = mix(s.albedo, max(body, s.albedo * 1.3), saturate(ch));
    s.occl *= 1.0 + 0.4 * saturate(ch); s.selfShadow *= 1.0 - 0.6 * saturate(ch); s.keep = mix(s.keep, 0.5, saturate(ch));
    s.rough = mix(s.rough, 0.85, saturate(ch));
    s.f0 = mix(s.f0, 0.03, saturate(ch));
  }
  return s;
}
`;
}
