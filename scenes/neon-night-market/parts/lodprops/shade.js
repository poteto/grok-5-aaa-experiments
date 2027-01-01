import { COLORS_WGSL } from './lod-contract.js';
const f = (x) => (+x).toFixed(5);

export function patch(code, surfs, nrec, o) {
  const need = [
    'd1 = textureSampleGrad(tPD, sRep, uv, l * 2u + 1u, dx, dy);',
    'var alb = col.rgb * (i.col / t0.rgb);',
    's.cav = d1.z;',
    'var nn = (d0.xy * 2.0 - 1.0) * pp_bump * (1.0 - 0.5 * t7.w * s.coat);',
    'return s;\n}\nfn propsLight',
    'fn propsFinish(c: vec3f, s: Surf, n: vec3f, v: vec3f) -> vec3f {\n  var o = c;',
    '  return o;\n}',
  ];
  for (const a of need) if (!code.includes(a)) throw new Error('props shader changed: ' + a);
  const T = Array.from({ length: nrec }, () => 'vec4f(-1.0,0.0,0.0,0.0)'),
    T2 = Array.from({ length: nrec }, () => 'vec4f(1.0,1.0,0.0,0.0)'),
    T3 = Array.from({ length: nrec }, () => 'vec4f(0.0,0.0,0.0,0.0)'),
    T4 = Array.from({ length: nrec }, () => 'vec4f(0.0,0.0,0.0,0.0)'),
    T5 = Array.from({ length: nrec }, () => 'vec4f(0.0)'),
    T6 = Array.from({ length: nrec }, () => 'vec4f(0.0)'),
    T7 = Array.from({ length: nrec }, () => 'vec4f(1.0)'),
    T8 = Array.from({ length: nrec }, () => 'vec4f(-1.0)');
  for (const s of surfs) {
    T[s.idx] =
      `vec4f(${f(s.rl - s.layer)},${f(s.flat)},${f((s.ex ? 1 : 0) + (s.two && !s.leaf ? 2 : 0) + (s.al !== undefined ? 4 : 0) + (s.leaf ? 8 : 0) + (s.tile ? 16 : 0) + (s.ml !== undefined ? 32 : 0) + (s.quad ? 64 : 0) + (s.vars ? 128 : 0))},${f(s.lift ?? 1)})`;
    const q = s.vars ? 1.875 : s.split || s.quad ? 0.9375 : 1;
    T2[s.idx] =
      `vec4f(${f(s.su / 1000 / q)},${f(s.sv / 1000 / q)},${f(((s.hi - s.lo) / 1000) * o.gain)},${f(s.shadow * (o.shadow ?? 1))})`;
    T3[s.idx] =
      `vec4f(${f((s.light ?? 1) * (o.light ?? 0.4) * Math.min(1.5, o.gain))},${f(s.al !== undefined ? s.al - s.layer : 0)},${f(s.mean ?? 0.9)},${f(Math.log2(Math.max(1, 512 / s.n)))})`;
    T4[s.idx] =
      `vec4f(${f(s.occ ?? 0.15)},${f(s.deep ?? 1.4)},${f((s.sreach ?? 8) / 1000)},${f(s.ml !== undefined ? s.ml - s.layer : 0)})`;
    const m = s.m || {},
      v4 = (a) => `vec4f(${a.map(f).join(',')})`;
    T5[s.idx] = v4([m.sheen ?? -1, m.coatRough ?? -1, m.f0 ?? -1, m.cavMix ?? 0.4]);
    T6[s.idx] = v4([m.thru ?? 0, m.sss ?? -1, m.coatK ?? 1, m.roughAdd ?? 0]);
    T7[s.idx] = v4([...(m.glow || [1, 1, 1]), m.velvet ?? 0]);
    T8[s.idx] = v4([...(m.mat || [-1, 0, 0]), m.inner ?? 1]);
  }
  const head = /* wgsl */ `
const lp_T: array<vec4f, ${nrec}> = array<vec4f, ${nrec}>(${T.join(',')});
const lp_T2: array<vec4f, ${nrec}> = array<vec4f, ${nrec}>(${T2.join(',')}); //
const lp_T3: array<vec4f, ${nrec}> = array<vec4f, ${nrec}>(${T3.join(',')}); //
const lp_T4: array<vec4f, ${nrec}> = array<vec4f, ${nrec}>(${T4.join(',')});
const lp_T5: array<vec4f, ${nrec}> = array<vec4f, ${nrec}>(${T5.join(',')}); //
const lp_T6: array<vec4f, ${nrec}> = array<vec4f, ${nrec}>(${T6.join(',')}); //
const lp_T7: array<vec4f, ${nrec}> = array<vec4f, ${nrec}>(${T7.join(',')}); //
const lp_T8: array<vec4f, ${nrec}> = array<vec4f, ${nrec}>(${T8.join(',')}); //
var<private> lp_v: f32; var<private> lp_m: vec4f; var<private> lp_bk: f32;
const lp_near: f32 = ${f(o.near)}; const lp_far: f32 = ${f(o.far)}; const lp_clay: f32 = ${f(o.clay ? 1 : 0)}; const lp_dbg: f32 = ${f(o.debug ? 1 : 0)}; const lp_all: f32 = ${f(o.always ? 1 : 0)};
var<private> lp_w: f32; var<private> lp_tag: u32; var<private> lp_gn: vec3f; var<private> lp_has: f32;
var<private> lp_k: u32; var<private> lp_uv: vec2f; var<private> lp_l: u32; var<private> lp_s: vec4f; var<private> lp_sg: f32; var<private> lp_lod: f32;
var<private> lp_t: vec3f; var<private> lp_b: vec3f; var<private> lp_d: vec3f; var<private> lp_n0: vec3f; var<private> lp_dw: f32;
${COLORS_WGSL.replace(/lodColor/g, 'lpColor')}
//
fn lpMode() -> u32 { return u32(max(u.k14.w, 0.0) + 0.5); }
fn lpClay() -> bool { return lp_clay > 0.5 || (lpMode() & 2u) != 0u; }
fn lpWeight(wp: vec3f) -> f32 {
  if (u.k3.z > 0.5) { return 0.0; }
  let md = lpMode(); if ((md & 1u) != 0u) { return 0.0; }
  if ((md & 4u) != 0u || (md == 0u && lp_all > 0.5)) { return 1.0; }
  let q = (md >> 4u) & 1023u; let sc = select(1.0, f32(q) / 32.0, q > 0u);
  let k = length(vec3f(u.vp[0].y, u.vp[1].y, u.vp[2].y)) * 1080.0 * 0.5;
  let fp = distance(u.eye.xyz, wp) / max(k, 1.0);
  return 1.0 - smoothstep(lp_near * sc, lp_far * sc, fp);
}
//
fn lpLight(n: vec3f, v: vec3f) -> vec3f {
  let A = lp_T2[lp_k]; let B = lp_T3[lp_k]; let tq = lpMode() >> 14u;
  let K = B.x * select(1.0, f32(tq - 1u) / 32.0, tq > 0u) * lp_w;
  if (K <= 0.0 || lp_has < 0.5) { return vec3f(1.0); }
  let n0 = lp_n0;
  //
  let l = normalize(lp_d * (0.3 + lp_dw) + vec3f(0.21, 0.48, -0.18) + 1e-5);
  let lz = dot(l, n0);
  let fb = vec3f(0.62, 0.25, 0.74); let ft = fb - n0 * dot(fb, n0);
  let lt = normalize((l - n0 * lz) + ft * 0.2 + 1e-5);
  let el = clamp(abs(lz), ${f(o.el0 ?? 0.6)}, ${f(o.el1 ?? 0.92)});
  let key = normalize(n0 * el + lt * sqrt(1.0 - el * el));
  let dn = dot(n, key) - dot(n0, key);
  var form = clamp(1.0 + dn * ${f(o.form ?? 1.0)} * K, 0.7, 1.35);
  //
  var sh = 0.0;
  if (A.w > 0.0 && A.z > 0.0) {
    let tl = normalize(vec2f(dot(key, normalize(lp_t + 1e-9)), dot(key, normalize(lp_b + 1e-9))) + 1e-6);
    let slope = el / sqrt(1.0 - el * el); let span = A.z * lp_T4[lp_k].y * ${f(o.depth ?? 1)};
    let reach = lp_T4[lp_k].z; let st = tl / A.xy;
    let h0 = lp_s.w * lp_sg; var occ = 0.0; let tiled = (u32(lp_T[lp_k].z + 0.5) & 16u) != 0u;
    for (var s = 1; s <= 7; s++) { let q = f32(s) / 7.0; let r = reach * q * (0.4 + 0.6 * q);
      var su = lp_uv + st * r; if (!tiled) { su = clamp(su, vec2f(0.004), vec2f(0.996)); }
      let hh = textureSampleLevel(tPD, sRep, su, lp_l, lp_lod + q * 1.5).w * lp_sg;
      occ = max(occ, ((hh - h0) * span - r * slope) / (0.15 * span + 0.25 * r * slope + 0.00005)); }
    sh = clamp(occ, 0.0, 1.0);
  }
  let cv = clamp(lp_s.z / max(B.z, 0.3), 0.7, 1.15);
  let cav = mix(1.0, cv, min(${f(o.cavK ?? 1.0)} * K, 1.6));
  let dk = min(${f(o.dark ?? 0.6)} * A.w * K, 0.8);
  let lit = form * (1.0 - dk * sh) / (1.0 - dk * lp_T4[lp_k].x * 0.9) * cav;
  //
  let hue = pp_alb / max(max(pp_alb.r, max(pp_alb.g, pp_alb.b)), 0.02);
  return vec3f(lit);
}
`;
  let c = code.replace(
    'fn propsSurf(i: PropsIn) -> Surf {',
    head +
      'fn propsSurf(i: PropsIn) -> Surf {\n  lp_k = min(u32(i.aux + 0.5), ' +
      (nrec - 1) +
      'u); let lq = lp_T[lp_k]; var lq4 = vec4f(0.5, 0.5, 1.0, 0.5); lp_w = 0.0; lp_m = vec4f(0.0); lp_bk = 0.0; lp_tag = u32(i.b.y * 255.0 / 8.0 + 0.5); let lfl = u32(lq.z + 0.5);',
  );
  c = c.replace(
    need[0],
    need[0] +
      `
if ((lfl & 128u) != 0u) {
  let lq_v = floor(i.uv.x * 0.5); lp_v = lq_v;
  if (lq_v > 0.5) {
    uv = clamp(vec2f(i.uv.x - 2.0 * lq_v, i.uv.y), vec2f(0.002), vec2f(0.998));
    col = textureSampleGrad(tPC, sRep, uv, l, dx, dy); d0 = textureSampleGrad(tPD, sRep, uv, l * 2u, dx, dy);
    d1 = textureSampleGrad(tPD, sRep, uv, l * 2u + 1u, dx, dy);
  }
}
if (lq.x >= 0.0) { lp_w = lpWeight(i.wp); if (lp_w > 0.0) { var luv = uv; var ldx = dx; var ldy = dy; var ll = l;
    if ((lfl & 128u) != 0u) {
      luv = uv * 0.5 + vec2f(f32(u32(max(lp_v - 1.0, 0.0)) & 1u), f32(u32(max(lp_v - 1.0, 0.0)) >> 1u)) * 0.5;
      ldx *= 0.5; ldy *= 0.5;
    }
    if ((lfl & 64u) != 0u) {
      let qd = min(floor(luv * 2.0), vec2f(1.0)); ll += u32(qd.x) + 2u * u32(qd.y);
      luv = (luv * 2.0 - qd) * 0.9375 + 0.03125; ldx *= 1.875; ldy *= 1.875; let gl = max(length(ldx), length(ldy));
      if (gl > 0.03) { ldx *= 0.03 / gl; ldy *= 0.03 / gl; }
    }
    lp_l = ll + u32(lq.x + 0.5); lp_uv = luv; lq4 = textureSampleGrad(tPD, sRep, luv, lp_l, ldx, ldy);
    lp_lod = max(lp_T3[lp_k].w, log2(max(max(length(ldx), length(ldy)) * 512.0, 1.0)));
    if ((lfl & 4u) != 0u) {
      let lc = textureSampleGrad(tPD, sRep, luv, ll + u32(lp_T3[lp_k].y + 0.5), ldx, ldy);
      col = vec4f(mix(col.rgb, lc.rgb * lc.rgb, lp_w), col.a);
    }
    if ((lfl & 32u) != 0u || lp_T8[lp_k].x >= 0.0) {
      if ((lfl & 32u) != 0u) {
        lp_m = textureSampleGrad(tPD, sRep, luv, ll + u32(lp_T4[lp_k].w + 0.5), ldx, ldy);
      } else { lp_m = vec4f(lp_T8[lp_k].xyz, 1.0); }
      d0 = vec4f(d0.xy, mix(d0.z, clamp(lp_m.x + lp_T6[lp_k].w, 0.0, 1.0), lp_w), mix(d0.w, lp_m.y * lp_T6[lp_k].z, lp_w));
      d1 = vec4f(mix(d1.x, lp_m.z, lp_w), d1.yzw);
    }
  }
}
`,
  );
  c = c.replace(
    need[1],
    need[1] +
      `\n  if (lp_w > 0.0) { if ((lfl & 1u) != 0u) { alb *= 1.0 + (d1.w - 0.5) * ${f(o.tone ?? 0.6)} * lp_w; } alb *= mix(1.0, lq.w, lp_w); }`,
  );
  c = c.replace(
    need[2],
    's.cav = d1.z; if (lp_w > 0.0) { let lb = (lp_tag & 2u) != 0u; lp_sg = select(1.0, -lp_T8[lp_k].w, lb); lp_s = vec4f(lq4.xy, select(lq4.z, clamp(2.0 * lp_T3[lp_k].z - lq4.z, 0.5 * lp_T3[lp_k].z, 1.0), lb), lq4.w); s.cav = mix(d1.z, mix(d1.z, lp_s.z, lp_T5[lp_k].w), lp_w); let m5 = lp_T5[lp_k]; if (m5.x >= 0.0) { s.sheen = mix(s.sheen, m5.x, lp_w); } if (m5.z >= 0.0) { s.f0 = mix(s.f0, vec3f(m5.z), lp_w); } if ((lfl & 8u) != 0u && (lp_tag & 1u) != 0u) { lp_bk = i.a.x * i.a.x * 4.0; } }',
  );
  c = c.replace(
    need[3],
    'if (lp_w > 0.0) { let m5 = lp_T5[lp_k]; if (m5.y >= 0.0) { s.coatRough = mix(s.coatRough, m5.y, lp_w); } if ((lfl & 32u) != 0u || lp_T8[lp_k].x >= 0.0) { s.coat = mix(s.coat, min(s.coat, lp_m.y * lp_T6[lp_k].z), lp_w); } }\n  ' +
      need[3] +
      '\n  if (lp_w > 0.0) { nn = mix(nn, (lq4.xy * 2.0 - 1.0) * lp_sg * pp_bump * (1.0 - lq.y * t7.w * s.coat), lp_w); }',
  );
  c = c.replace(
    need[4],
    'if (lp_w > 0.0 && lp_T6[lp_k].y >= 0.0) { propsSSS(mix(d1.y, lp_T6[lp_k].y, lp_w)); }\nif (lpClay()) { s.alb = vec3f(0.5); s.f0 = vec3f(0.03); s.metal = 0.0; s.rough = 0.6; s.coat = 0.0; s.trans = 0.0; s.sheen = 0.0; pp_tr = 0.0; propsSSS(0.0); s.cav = 1.0; s.nts = vec3f(0.0, 0.0, 1.0); }\n  ' +
      need[4],
  );
  c = c.replace(
    need[5],
    need[5] +
      `
if (lpClay()) { var g = n; if (lp_has > 0.5) { g = lp_gn; if (dot(g, v) < 0.0) { g = -g; } }
  let rt = normalize(cross(vec3f(0.0, 1.0, 0.0), v) + vec3f(1e-4, 0.0, 0.0)); let up = cross(v, rt);
  let L1 = normalize(-rt * 0.85 + up * 0.75 + v * 0.35);
  let q = 0.04 + 0.85 * max(dot(g, L1), 0.0) + 0.12 * max(dot(g, v), 0.0);
  return vec3f(1.0, 0.97, 0.93) * q * q * (0.5 + 0.5 * g_in.ao) * ${f(o.clayGain ?? 0.55)};
}
{
  let lv = lp_tag >> 2u; let md = lpMode();
  if ((md & 8u) != 0u || (md == 0u && lp_dbg > 0.5) || lv > 0u) {
    let dc = select(lpColor(6u), lpColor(lv - 1u), lv > 0u); return dc * (0.08 + 0.9 * lum(o)) * 1.6;
  }
}
`,
  );
  c = c.replace(
    need[6],
    `  if (lp_w > 0.0) { o *= lpLight(n, v);
    let m6 = lp_T6[lp_k]; let m7 = lp_T7[lp_k];
    //
    if (m6.x > 0.0 && lp_bk > 0.0) { let hue = pp_alb / max(max(pp_alb.r, max(pp_alb.g, pp_alb.b)), 0.02);
      let th = pp_alb * mix(vec3f(1.0), hue, 0.6) * m7.rgb * (lp_bk * lp_m.z * m6.x * lp_w / 3.14159);
      o += th / (1.0 + lum(th) * 2.0);
}
    //
    if (m7.w > 0.0) {
      let g = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.5);
      o += (o * 0.8 + vec3f(lum(o)) * 0.5) * g * m7.w * lp_w * (0.4 + 0.6 * g_in.ao);
    }
    }
` + need[6],
  );
  return c;
}

export function splice(code, label) {
  if (!code.includes('fn lpWeight(') || code.includes('lp_has = 1.0')) return code;
  code = code.replace(
    'if (u.k11.w > 0.5 && f32(i) < u.k15.z) {',
    'if (u.k11.w > 0.5 && f32(i) < u.k15.z && (VB[o + 11u] >> 24u) == 0u) {',
  );
  const a = 'if (dot(n0, v) < 0.0 && dot(n0, gn) * dot(gn, v) < 0.0) { n0 = -n0; flipped = true; }';
  if (!code.includes(a)) return code;
  const last = code.match(/const lp_T: array<vec4f, (\d+)>/)[1] - 1;
  code = code.replace(
    a,
    'lp_gn = gn; lp_has = 1.0;\n  let lpT = u32(i.ex.y * 255.0 / 8.0 + 0.5); let lpK = (lpT & 1u) != 0u && (u32(lp_T[min(u32(max(i.mi.y, 0.0) + 0.5), ' +
      last +
      'u)].z + 0.5) & 2u) == 0u;\n  if (!lpK && dot(n0, v) < 0.0 && dot(n0, gn) * dot(gn, v) < 0.0) { n0 = -n0; flipped = true; }',
  );
  const b = 'let dn = fwidth(n0);';
  if (code.includes(b)) code = code.replace(b, 'lp_t = T; lp_b = B; lp_n0 = n0; lp_d = i.dir; lp_dw = i.q.w;\n  ' + b);
  else code = code.replace('if (K <= 0.0 || lp_has < 0.5)', 'if (true)');
  return code;
}
