import * as KIT from '../l2/kit.js';
import * as A from './l2-suittex-atlas.js';
import { genCode, layout, f6, WHITE } from './l2-suittex-gen.js';
import { dressWgsl, DRESS } from './suit-dress.js';
import { foldWgsl } from './folds.js';
const G = globalThis,
  cfg = G.__cfg || {},
  on = DRESS.k > 0 && !cfg.stream?.off && !KIT.off?.('suittex') && !cfg.gear?.bodyCloth && cfg.crew?.cloth?.own !== 0,
  hand = () =>
    (G.__lodRules || []).some(
      (r) => (r?.owner || r?.dense?.owner) === 'suitgeo' || /crew-body/.test(String(r?.model)),
    ) &&
    G.__lod &&
    G.__lod.cfg?.on !== !1
      ? 0.45
      : 1,
  mask = {
    mask: {
      src: new URL('./l2-suittex-mask.bin', import.meta.url),
      width: A.MASK[0],
      height: A.MASK[1],
      format: 'rg8',
    },
  };
let TX = null,
  TD = null;
if (on) {
  let src = '';
  try {
    src = genCode(dressWgsl(), foldWgsl());
  } catch (e) {
    console.warn('suittex off: ' + e.message);
  }
  src &&
    ((TX = KIT.stream('suit.body', {
      rect: [0, 0, ...A.BODY.size],
      texel: A.TEXEL,
      pack: 'lean',
      mode: 'multiply',
      resident: !1,
      need: 340,
      detail: src,
      layout: () => layout(A.BODY, hand()),
      far: { bias: 0.5, from: 0.001, to: 0.002 },
      maps: mask,
      fallback: { color: 1, rough: 0 },
    })),
    (TD = KIT.stream('suit.decal', {
      rect: [0, 0, ...A.DECAL.size],
      texel: A.DTEXEL,
      pack: 'full',
      mode: 'replace',
      resident: !1,
      need: 40,
      detail: src,
      layout: () => layout(A.DECAL, hand()),
      maps: mask,
      fallback: { color: WHITE.map((v) => v * 0.8), rough: 0, cavity: 1 },
    })));
}
TX &&
  KIT.add({
    name: 'in.suittex',
    kind: 'texture',
    cost: [
      [0, 0],
      [1, 0.2],
    ],
    weight: 1.5,
  });
const v4 = (a) => `vec4f(${a.map(f6).join(',')})`,
  cut = (s, a, b) => {
    const i = s.indexOf(a),
      j = i < 0 ? -1 : s.indexOf(b, i + a.length);
    if (j < 0) throw new Error('no ' + a);
    return [i, j];
  },
  GEAR = `var<private> gearCloth_sun: f32;
const gearCloth_HAS = false;
const gearCloth_LAYERED = false;
const gearCloth_BARE = false;
fn gearCloth(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {
  var s = s0; let pat = i32(x.extra.x + 0.5); let f = max(length(i.dpx), length(i.dpy)); let p = max(x.extra.y, 2e-4);
  let v = 1.0 - smoothstep(0.25, 0.7, f / p); let w = sin(i.uv / p * 6.2832);
  let k = select(select(0.05, 0.12, pat >= 2), 0.0, pat == 4 || pat == 5 || pat == 7);
  s.albedo *= 1.0 + k * w.x * w.y * v * x.extra.z + select(0.0, 0.04, pat == 1);
  s.n = normalize(s0.n + (i.tangent * w.x + i.btan * w.y) * 0.1 * v * x.extra.z);
  return s;
}
`,
  tab = (n, L) =>
    `const ${n} = array<vec4f, ${L.length * 2}>(${L.flatMap((c) => [v4([c.x, c.y, c.w, c.h]), v4([c.u0, c.v0, c.sx, c.sy])]).join(',')});`;
function runtime(dress) {
  const [a, b] = cut(dress, '// Charcoal panels', 'fn sd_body'),
    [c, d] = cut(dress, '  g = g / (1.0 + length(g) / 1.2)', '  s.albedo = min(col * tone'),
    q = KIT.qWgsl('suittex'),
    D = A.DECAL.cells.slice(0, A.NDEC),
    rg = [0, 1, 2, 3, 4].map((r) => {
      const i = D.findIndex((c2) => (c2.arg & 7) === r);
      return `vec2u(${Math.max(i, 0)}u,${i < 0 ? 0 : i + D.filter((c2) => (c2.arg & 7) === r).length}u)`;
    }),
    stripe = D.map((c2, i) => (c2.arg > 7 ? i : -1)).filter((i) => i >= 0);
  return `
${tab('l2s_A', A.BODY.cells)}
${tab('l2s_D', A.DECAL.cells)}
const l2s_R = array<vec2u, 5>(${rg.join(',')});
var<private> sdstiff: f32; var<private> sdhard: f32; var<private> sdsh: f32; var<private> l2s_sh: f32;
var<private> l2s_c: vec3f; var<private> l2s_w: f32; var<private> l2s_n: vec2f; var<private> l2s_k: f32; var<private> l2s_dec: bool; var<private> l2s_r: f32; var<private> l2s_m: f32;
fn sd_bell(x: f32, w: f32) -> f32 { let t = x / w; return exp(-t * t); }
${dress.slice(a, b)}${q}
fn l2s_at(A: vec4f, C: vec4f, uv: vec2f, wr: vec2<bool>) -> vec2f { let l = uv - C.xy; return A.xy + select(clamp(l, vec2f(0), A.zw), fract(l / A.zw) * A.zw, wr) * C.zw; }
fn l2s_sl(n: vec3f) -> vec2f { return -n.xy / max(n.z, 0.35); }
fn l2s_find(r: u32, uv: vec2f, lead: bool) -> i32 {
  let R = l2s_R[r]; let C = cw_rg[r].z * 6.2831853;
  for (var k = R.x; k < R.y; k++) {
    let A = l2s_D[k * 2u]; var l = uv - l2s_D[k * 2u + 1u].xy;
    if (l.y < 0.0 || l.y > A.w) { continue; }
    if (${stripe.map((i) => `k == ${i}u`).join(' || ') || 'false'}) { if (lead) { return i32(k); } continue; }
    l.x -= C * floor(l.x / C);
    if (l.x < A.z) { return i32(k); }
  }
  return -1;
}
fn l2s_read(role: u32, k0: u32, uv: vec2f, wr: vec2<bool>, gx: vec2f, gy: vec2f, f: f32, i: MkIn, V: vec3f, Ls: vec3f, T: vec3f, B: vec3f, dark: u32) {
  let qq = saturate(l2q_suittex()); let lim = vec2f(0.02);
  var k = k0; var dk = -1;
  if (role < 10u) { dk = l2s_find(k, uv, (role & 3u) == 2u); } else if (role == 25u) { dk = i32(k); }
  l2s_dec = dk >= 0; var dc = 0.0; var dcol = vec3f(0); var dn = vec2f(0); var dcv = 0.0;
  if (l2s_dec) {
    let C = l2s_D[u32(dk) * 2u + 1u]; let p = l2s_at(l2s_D[u32(dk) * 2u], C, uv, vec2<bool>(role < 10u, false));
    let dx = clamp(gx * C.zw, -lim, lim); let dy = clamp(gy * C.zw, -lim, lim);
    let d = tx_stream(${TD}, p, dx, dy);
    dc = select(saturate(d.rough * 2.0 - 1.0), 1.0, role == 25u); dcol = d.color * 1.25; dn = l2s_sl(d.n); dcv = 1.0 - d.cavity;
    l2s_c = dcol; l2s_w = dc; l2s_n = dn; l2s_k = dcv;
    if (dc > 0.98) { return; }
  }
  let C = l2s_A[k * 2u + 1u]; let A0 = l2s_A[k * 2u];
  //                                                                                 
  let nb = select(1.0, mix(1.0, 1.15, qq * (1.0 - smoothstep(0.001, 0.0018, f))), role < 10u);
  let bx = clamp(gx * C.zw * nb, -lim, lim); let by = clamp(gy * C.zw * nb, -lim, lim);
  let d = tx_stream(${TX}, l2s_at(A0, C, uv, wr), bx, by);
  l2s_c = d.color; l2s_w = d.rough; l2s_n = l2s_sl(d.n); l2s_k = saturate((0.92 - d.color.g) * 2.2) * select(1.0, 0.0, d.rough > 0.05) * select(1.0, 0.4, dark > 0u);
  //                                          
  let fk = 1.0 - smoothstep(0.0006 + 0.0004 * qq, 0.0011 + 0.0006 * qq, f);
  if (fk > 0.0 && role < 24u) {
    var t = ${A.FINE0}u; var fu = uv; var s = 1.0;
    if (role < 10u) { if (d.rough > 0.1) { t += 2u; } else if (dark == 1u) { t += 4u; } else if (dark == 2u) { t += 3u; s = 0.6; } fu.x *= round(A0.z * select(1.0, 1.45, k == 0u) / ${f6(A.TILE)}) * ${f6(A.TILE)} / A0.z; }
    else if (role < 12u) { t += select(1u, 3u, d.rough > 0.25); s = 0.8; }
    else if (role < 20u) { t += select(1u, 2u, d.rough < -0.25); s = select(0.7, 0.0, d.rough > 0.1); }
    else if (role == 20u) { t += 2u; fu = uv.yx; s = 1.3; }
    let F = l2s_A[(t) * 2u + 1u]; let sc = F.zw * mix(1.3, 0.9, qq);
    let w = tx_stream(${TX}, l2s_at(l2s_A[t * 2u], F, fu, vec2<bool>(true)), gx * sc, gy * sc);
    let g = l2s_sl(w.n) * fk * s;
    l2s_n += select(g, g.yx, role == 20u); l2s_c *= 1.0 + (w.color.g - 1.0) * fk * s;
  }
  //                                                            
  let nl = dot(i.ng, Ls);
  if (qq > 0.05 && role < 20u && nl > 0.0) {
    let lt = vec2f(dot(Ls, T), dot(Ls, B)); let ld = lt / max(length(lt), 1e-3);
    var occ = 0.0; let n = select(1, 3, qq > 0.5);
    for (var j = 0; j < n; j++) {
      let dist = max(0.004, f * 2.0) * (1.0 + f32(j) * 1.2);
      let e = tx_stream(${TX}, l2s_at(A0, C, uv + ld * dist, wr), bx * 2.0, by * 2.0);
      occ = max(occ, saturate(dot(l2s_sl(e.n) - l2s_sl(d.n) * 0.5, ld) * 1.6 - nl * 0.5));
    }
    let w = qq * smoothstep(0.0, 0.25, nl);
    l2s_sh *= 1.0 - 0.25 * occ * w; l2s_c *= 1.0 + (0.02 - 0.1 * occ) * w;
  }
  if (l2s_dec) { l2s_c = mix(l2s_c.ggg * ${W3}, dcol, dc); l2s_n = mix(l2s_n, dn, dc); l2s_k = mix(l2s_k, dcv, dc); l2s_w = dc; }
}
fn l2s_cell(role: u32, uv: vec2f, E: vec4f) -> u32 {
  if (role == 10u) { return ${A.GLOVE0}u + u32(clamp(floor((uv.y + 0.1) / 0.37), 0.0, 4.0)); }
  if (role < 20u) { return role - ${11 - A.GLOVE0 - 5}u; }
  if (role == 20u) { return ${A.WEB0}u + select(select(select(0u, 3u, E.x > 0.01), 1u, E.x > 0.03), 2u, E.x > 0.06); }
  if (role == 21u) { return ${A.COVER}u; }
  if (role == 25u) { return ${A.PRINT0}u + u32(E.x > 0.5); }
  return ${A.RING}u;
}
fn sd_finish(s0: MkSurf, i: MkIn, V: vec3f, Ls: vec3f, T: vec3f, B: vec3f, f: f32, pale: f32, shade: f32) -> MkSurf {
  var s = s0; var g = l2s_n; let cav = l2s_k; let n0 = s.n;
${dress.slice(c, d)}  s.albedo = min(s.albedo * exp2(sl), vec3f(1.0));
  s.n = n1; s.cavity *= 1.0 - 0.35 * cav;
  s.rough = mix(s.rough, l2s_r, sdhard); s.metal = max(s.metal, l2s_m);
  s.sheen *= 1.0 - 0.6 * sdhard; s.f0 = mix(s.f0, 0.035, sdhard);
  sdsh = (1.0 - 0.4 * cav - min(max(dot(n0, Ls) - dot(n1, Ls), 0.0) * 0.7, 0.3)) * l2s_sh;
  return s;
}
`;
}
const W3 = `vec3f(${WHITE.map(f6).join(',')})`;
function suitCode(src) {
  if (!TX) return src;
  try {
    const dress = dressWgsl(),
      folds = foldWgsl();
    let s = src;
    const rep = (a, b) => {
        if (!s.includes(a)) throw new Error('no ' + a.slice(0, 40));
        s = s.replace(a, () => b);
      },
      span = (a, b, put) => {
        const [i, j] = cut(s, a, b);
        s = s.slice(0, i) + put + s.slice(j);
      },
      hold = /var sunK = 1\.0 - ([\d.e-]+) \* whk;/.exec(s)?.[1];
    if (!hold) throw new Error('no hold');
    if (s.indexOf('const gearCloth_C') >= 0 && s.includes('s.n = normalize(s0.n + N3 * K);')) {
      const [i, j] = cut(
          s,
          'const gearCloth_C',
          `s.n = normalize(s0.n + N3 * K);
  return s;
}
`,
        ),
        e = j + 46;
      s = s.slice(0, i) + GEAR + s.slice(e);
    }
    const fi = folds.indexOf('// d signed distance across the nearest seam');
    (fi > 0 &&
      s.includes(folds) &&
      rep(folds, folds.slice(0, fi).replace(/const cw_sm = [\s\S]*?\);\nconst cw_sr = [^\n]*\n/, '')),
      rep(dress, runtime(dress)),
      span('fn cw_n(', 'fn cw_eval(', ''),
      span(
        'SM = cw_seam(F.at);',
        '  var whk',
        `}
`,
      ),
      rep('var SM: CwSeam; var pn = vec2f(0.5);', ''),
      rep(
        '  let ms = 0.9;',
        `  let role = u32(r5.w + 0.5);
  let Ls = normalize(transpose(x.toWorld) * OF.sun.xyz);
  var dress = role != 0u && (role >= 10u || F.at.z >= 0.0);
  l2s_sh = 1.0; l2s_r = 0.75;
  if (dress) {
    var k = l2s_cell(role, i.uv, x.extra); var q = i.uv; var wr = vec2<bool>(role == 10u || role == 11u || role == 13u || role == 21u || (role == 20u && x.extra.y <= 0.0), role == 20u || role == 21u || role == 24u);
    if (role < 10u) { k = u32(F.at.z); q = F.at.xy + F.shift * ${f6(hand() < 1 ? 0 : 0.3)}; wr = vec2<bool>(true, false); }
    l2s_read(role, k, q, wr, gx, gy, f, i, V, Ls, T, B, select(select(0u, 2u, whk < 0.5), 1u, kind == 1u));
  }
  if (!dress) {
  let ms = 0.9;`,
      ));
    const [ei] = cut(s, '  let vis = 1.0 - mk_ss(wv * 0.25, wv * 0.8, f);', '  if (pat == 1u) {'),
      line = `  let vis = 1.0 - mk_ss(wv * 0.25, wv * 0.8, f);
`,
      [pi] = cut(s, '  if (pat == 1u) {', '  if (kind <= 2u) {');
    return (
      s.slice(ei + line.length, pi).trim()
        ? (rep(
            `  if (!dress) {
  let ms = 0.9;`,
            '  let ms = 0.9;',
          ),
          span(
            '  if (pat == 1u) {',
            '  if (kind <= 2u) {',
            `  if (dress) {} else {
`,
          ))
        : span('  if (pat == 1u) {', '  if (kind <= 2u) {', ''),
      rep(
        '  s.albedo = c * i.tint;',
        `  } else { s.sheen = sheen; if (kind == 2u) { s.aniso = 0.3; s.anisoDir = B; } if (kind == 5u) { s.aniso = 0.4; s.anisoDir = T; } }
  s.albedo = c * i.tint;`,
      ),
      (s = s.replace(/  switch u32\(r5\.x \+ 0\.5\) \{/, '  switch select(u32(r5.x + 0.5), 0u, dress) {')),
      span(
        `  let role = u32(r5.w + 0.5);
  var dress`,
        '  if (r5.z > 0.5) {',
        `  var oshade = 1.0;
  let pale = smoothstep(0.15, 0.35, mk_lum(base));
  if (dress) {
    let dc = l2s_c; let m = l2s_w;
    if (role < 10u) {
      // the earlier look held pale cloth lower and let more sun through; keep that balance
      let bal = mix(0.6, 1.0, smoothstep(0.0008, 0.0018, f)); let ak = 1.0 - 0.09 * bal; l2s_sh *= 1.0 + 0.22 * bal;
      let under = base * mix(1.3, ak, pale);
      if (l2s_dec) { let cov = m; sdstiff = min(1.0, cov * 1.5); sdhard = cov * 0.7; s.albedo = dc * mix(under / ${W3}, vec3f(1.0), cov) * i.tint; }
      else { let cov = saturate(m * 2.0); sdstiff = saturate(abs(m) * 2.0); sdhard = 0.0; s.albedo = mix(under, ${W3} * vec3f(1.04, 1.0, 0.91) * ak, cov) * dc.g * i.tint; }
      s.albedo *= 1.0 - 0.4 * mk_line(i.edge, 0.0016, f) * seamK * select(1.0, 0.5, lit0 > 0.0) * (1.0 - sdhard);
    } else if (role < 20u) {
      sunK = 1.0 - ${hold}; s.albedo = base * dc.g * i.tint * 0.96;
      if (role < 12u) { sdhard = saturate(m * 2.0); l2s_r = 0.6; s.albedo *= mix(vec3f(1.0), vec3f(0.94, 1.01, 1.08), sdhard); }
      else { l2s_m = saturate(m * 2.0); sdhard = l2s_m; l2s_r = 0.4; }
      if (role == 12u) { s.albedo *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.007, i.edge)) - 0.2 * mk_line(i.edge - 0.005, 0.0006, f) * mk_pulses((i.uv.x + i.uv.y) / 0.0034, 0.7, f / 0.0034); }
    } else {
      s.albedo = select(s.albedo * dc.g, dc, role == 25u);
      if (role == 24u) { s.rough = clamp(s.rough + m, 0.05, 1.0); }
      if (role == 21u) { s.albedo *= 1.0 - 0.2 * (1.0 - smoothstep(0.0, 0.005, i.edge)) - 0.2 * mk_line(i.edge - 0.007, 0.0007, f); }
    }
  }
`,
      ),
      span(
        '    let P = F.at.xy + vec2f(F.at.z * 3.7, 0.0);',
        '    // ease steep slopes',
        `    let sm = vec3f(0.0); var tone = 1.0; var occ = 1.0; var shade = 1.0;
`,
      ),
      span(
        '    // wear where the suit rubs',
        '    s.albedo = col;',
        `    let wr = 0.0;
`,
      ),
      rep('normalize(transpose(x.toWorld) * OF.sun.xyz), T, B, f, pale, oshade)', 'Ls, T, B, f, pale, oshade)'),
      rep('sunK *= sdsh;', 'sunK = min(1.0, sunK * sdsh);'),
      s
    );
  } catch (e) {
    return (console.warn('suittex: kept plain shading,  ' + e.message), src);
  }
}
export { suitCode };
