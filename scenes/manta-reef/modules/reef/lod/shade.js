export const KNOBS = {
  cav: 1.0,
  shade: 1.0,
  own: 1.0,
  maps: 1.0,
  gain: 1.0,
  form: 0.8,
  fade0: 0.03,
  fade1: 0.05,
  view: 0,
  lift: 0.03,
  clay: 1.0,
  sat: 1.0,
  morph: 1.0,
  sink: 1.0,
  comp: 0.0,
  punch: 0.0,
  calm: 0.5,
  calmOwn: 1.0,
  calmTex: 2.0,
  calmForm: 0.5,
  calmFrom: 0.0025,
  calmTo: 0.007,
  far: 0.0,
};
export const KNOB_KEYS = Object.keys(KNOBS);

function sub(src, a, b) {
  if (!src.includes(a)) throw new Error('lod shade: anchor missing: ' + a);
  return src.replace(a, () => b);
}

import { filmDense } from '../../geolod/film/shade.js';
export function denseWGSL(src) {
  return filmDense(denseHost(src));
}
function denseHost(src) {
  let s = src;
  const K = KNOB_KEYS.map((k, i) => `fn lk_${k}() -> f32 { return lknob[${i >> 2}][${i & 3}]; }`).join('\n');
  s = sub(
    s,
    '@location(5) id: u32, @location(6) y: vec4f,',
    '@location(5) id: u32, @location(6) y: vec4f, @location(7) lx: vec4f, @location(8) lm: vec4f, @location(9) ll: vec4f, @location(10) la: vec4f, @location(11) lu: vec4u,',
  );
  s = sub(
    s,
    '@group(2) @binding(3) var<storage, read> tknob: array<vec4f>;',
    `@group(2) @binding(3) var<storage, read> tknob: array<vec4f>;
@group(3) @binding(0) var<uniform> lknob: array<vec4f, 6>;
@group(3) @binding(1) var<storage, read> lunit: array<vec4f>;
${K}`,
  );
  s = sub(
    s,
    '@location(10) @interpolate(perspective, centroid) c: vec4f,',
    `@location(10) @interpolate(perspective, centroid) c: vec4f,
  @location(11) @interpolate(perspective, centroid) lx: vec4f,
  @location(12) @interpolate(perspective, centroid) la: vec4f,
  @location(13) @interpolate(perspective, centroid) le: vec4f,`,
  );
  s = sub(
    s,
    'o.clip = frame.viewProj * vec4f(v.pos, 1.0);\n  o.p = v.pos;',
    `let LU = lunit[v.lu.x];
  let lpos = v.pos + v.lm.xyz * (LU.z * LU.x * lk_morph());
  let lanc = v.pos + v.la.xyz * LU.w;
  let lpix = 2.0 * length(frame.camPos.xyz - v.pos) * frame.resolution.w / abs(frame.proj[1][1]);
  let lbase = (v.lu.y & 8u) != 0u;
  let lnear = select((1.0 - smoothstep(lk_fade0(), lk_fade1(), lpix)) * LU.y, 0.0, lbase);
  //
  let lck = clamp(lk_calm(), 0.0, 2.0);
  let lbr = v.n.w > 0.0;
  let lwid = max(v.t.w, 0.0) * 0.12 / max(lpix, 1e-5);
  let lfar = smoothstep(lk_calmFrom(), lk_calmTo(), lpix);
  let lgate = smoothstep(lk_calmFrom() * 0.6, lk_calmFrom() * 1.4, lpix);
  let lthin = select(lfar, max(lfar * (0.6 + 0.4 * saturate(lck - 1.0)), (1.0 - smoothstep(2.0, 7.0 * max(lck, 1.0), lwid)) * lgate), lbr && v.t.w > 0.0);
  let lcalm = select(lthin * lck, 0.0, lbase);
  o.lx = vec4f(max(1.0 + (v.lx.x * (255.0 / 128.0) - 1.0) * lk_cav() * lnear, 0.0), max(1.0 + (v.lx.y * (255.0 / 128.0) - 1.0) * lk_shade() * lnear, 0.0),
    mix(1.0, saturate(v.lx.z * lk_maps()), lnear), saturate(v.lx.w * lk_own()) * lnear * (1.0 - saturate(lcalm * lk_calmOwn())));
  //
  let lease = select(LU.y, 0.0, lbase);
  o.la = vec4f(mix(lpos, lanc, lease), (lk_lift() + v.ll.w * 0.25 * lk_sink()) * lease);
  o.le = vec4f(lnear, select(f32(v.lu.y & 7u), 7.0, lbase), lcalm, 0.0);
  o.clip = frame.viewProj * vec4f(lpos, 1.0);
  o.p = lpos;`,
  );
  s = sub(s, 'let rel = v.pos - C.c.xyz;', 'let rel = o.la.xyz - C.c.xyz;');
  s = sub(
    s,
    'let G = normalize(i.g);',
    `let G0 = normalize(i.g);
  let lnear = i.le.x;
  let lown = i.lx.w;
  let lcalm = i.le.z;
  let G = normalize(mix(G0, normalize(i.n), lown) + vec3f(0.0, 1e-5, 0.0));
  let lcav = i.lx.x;
  let lsun = i.lx.y;
  let lmap = i.lx.z;`,
  );
  s = sub(s, 'let near = ', 'let near = lmap * ');
  s = sub(s, '(pix * bias * i.sc.x)', '(pix * bias * i.sc.x * (1.0 + lcalm * lk_calmTex()))');
  s = sub(s, 'let rel = (p - dome.xyz) * F;', 'let rel = (i.la.xyz - dome.xyz) * F;');
  s = sub(s, 'gr -= G * dot(gr, G);', 'gr = gr * lmap; gr -= G * dot(gr, G);');
  s = sub(s, 'let shv = sunShadow(p + G * 0.03, G);', 'let shv = sunShadow(p + G0 * 0.03 + L * i.la.w, G0);');
  s = sub(s, 'let cav = clamp(', 'let cav0 = clamp(');
  s = s.replace(/(let cav0 = clamp\([^;]*;)/, '$1 let cav = mix(0.84, cav0, lmap);');
  s = sub(
    s,
    'let irr = light * (nl * direct) + amb0 * (occC * (sky * rel1)) + fill + bnc + glow;',
    `let lkey = normalize(vec3f(0.0, 0.7, 0.0) + L * 0.8);
  let lform = clamp(1.0 + lk_form() * lnear * (1.0 - saturate(lcalm * lk_calmForm())) * dot(N0 - G0, lkey) * select(0.0, 1.0, isBr) * (1.0 - 0.5 * lown), 0.45, 1.7);
  let irr = light * (nl * direct * lsun) + (amb0 * (occC * (sky * rel1)) + fill + glow) * (lcav * lform) + bnc * mix(1.0, lcav, 0.5);`,
  );
  s = sub(
    s,
    'return vec4f(applyMedium(col / PI, p), 1.0);',
    `let lpw = lk_punch() * mix(0.45, 1.0, saturate(sunR * 1.6)) * select(1.0, 1.0 - saturate(lcalm * 1.5), isBr);
  if (lpw > 0.0) { col *= pow(clamp(lcav * mix(1.0, lsun, 0.6), 0.15, 2.2), lpw); }
  col *= mix(1.0, lk_gain() * (1.0 + lk_far() * smoothstep(3.0, 6.0, length(frame.camPos.xyz - p))), lnear) / (1.0 - select(0.0, lk_comp() * lown, isBr));
  col = max(mix(vec3f(luminance(col)), col, mix(1.0, lk_sat(), lnear)), vec3f(0.0));
  let lvw = lk_view();
  if (lvw > 0.5) {
    let lvl = luminance(sun) * 0.5 + 0.3;
    if (lvw < 1.5) {
      let ck = normalize(frame.invView[0].xyz * -0.9 + vec3f(0.0, 0.75, 0.0) + V * 0.25);
      let d1 = max(dot(N0, ck), 0.0); let d2 = 0.5 + 0.5 * N0.y;
      col = vec3f(0.75, 0.6, 0.5) * lvl * lk_clay() * ((1.6 * d1 * mix(0.5, 1.0, saturate(lsun)) + 0.16 * d2 + 0.04) * clamp(lcav, 0.2, 1.3));
    } else if (lvw < 2.5) {
      var pal = array<vec3f, 8>(vec3f(1.0, 0.1, 0.08), vec3f(1.0, 0.5, 0.05), vec3f(1.0, 0.9, 0.1), vec3f(0.2, 0.9, 0.2), vec3f(0.1, 0.8, 0.9), vec3f(0.2, 0.35, 1.0), vec3f(0.7, 0.3, 1.0), vec3f(0.5, 0.5, 0.5));
      col = pal[min(u32(i.le.y + 0.5), 7u)] * lvl * (0.35 + 0.9 * max(dot(N0, normalize(vec3f(0.3, 1.0, 0.2))), 0.0));
    } else { col = vec3f(select(lsun, lcav, lvw < 3.5)) * lvl * 0.5; }
  }
  return vec4f(applyMedium(col / PI, p), 1.0);`,
  );
  return s;
}

export const GATHER_WGSL = `
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read> jobs: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> dst: array<u32>;
@group(0) @binding(3) var<storage, read> bits: array<u32>;
//
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) w: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) l: u32) {
  let j = w.x + w.y * nw.x; if (j >= arrayLength(&jobs)) { return; }
  let J = jobs[j];
  if (J.w == 0xffffffffu) { for (var k = l; k < J.z; k += 64u) { dst[J.y + k] = src[J.x + k]; } return; }
  let pad = (J.w & 0x80000000u) != 0u; let b0 = J.w & 0x7fffffffu;
  let n = J.z / 3u;
  //
  let per = (n + 63u) / 64u; let a = min(l * per, n); let e = min(a + per, n);
  var k = 0u;
  if (a < n) {
    let s0 = b0 + a; var w = b0 >> 5u; let w1 = s0 >> 5u;
    var first = bits[w] & (0xffffffffu << (b0 & 31u));
    if (w == w1) { k = countOneBits(first & ((1u << (s0 & 31u)) - 1u)); }
    else { k = countOneBits(first); w++; while (w < w1) { k += countOneBits(bits[w]); w++; } k += countOneBits(bits[w1] & ((1u << (s0 & 31u)) - 1u)); }
  } else { return; }
  var o = J.y + k * 3u;
  for (var t = a; t < e; t++) { let b = b0 + t; if (((bits[b >> 5u] >> (b & 31u)) & 1u) != 0u) { let s = J.x + t * 3u; dst[o] = src[s]; dst[o + 1u] = src[s + 1u]; dst[o + 2u] = src[s + 2u]; o += 3u; } }
  if (pad && e == n && a < n) { for (; o < J.y + J.z; o++) { dst[o] = 0u; } }
}`;

const MASK_WGSL = `
fn lmask(p: vec2f, f: f32) -> u32 {
  let q = vec2u(p) & vec2u(3u);
  let a = q.x ^ q.y;
  let b = ((a & 1u) << 3u) | ((q.y & 1u) << 2u) | (a & 2u) | ((q.y >> 1u) & 1u);
  let k = u32(abs(f) * 64.0 + 0.5);
  let n = select(0u, min((k - b + 15u) / 16u, 4u), k > b);
  let m = (1u << n) - 1u;
  return select(m, 15u ^ m, f < 0.0);
}
struct LFR { @location(0) c: vec4f, @builtin(sample_mask) m: u32 };
`;

export function blendWGSL(src) {
  let s = src.replace(/\/\/[^\n]*/g, '');
  s = sub(s, '@location(11) lu: vec4u,', '@location(11) lu: vec4u, @builtin(instance_index) lii: u32,');
  s = sub(
    s,
    'let LU = lunit[v.lu.x];',
    'lcode = select(f32(v.lii & 63u) / 64.0, -f32(v.lii & 63u) / 64.0, v.lii >= 64u);\n  let LU = lunit[v.lu.x];',
  );
  s = 'var<private> lcode: f32;\n' + s;
  const V = /@vertex\s+fn\s+vs\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)\s*->\s*(\w+)/,
    F = /@fragment\s+fn\s+fs\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)\s*->\s*@location\(0\)\s*vec4f/;
  const v = V.exec(s),
    f = F.exec(s);
  if (!v || !f) return null;
  const body = new RegExp(`struct\\s+${v[3]}\\s*\\{([^}]*)\\}`).exec(s)?.[1];
  if (!body) return null;
  s = s.replace(V, `fn lfvs(${v[1]}: ${v[2]}) -> ${v[3]}`).replace(F, `fn lffs(${f[1]}: ${f[2]}) -> vec4f`) + MASK_WGSL;
  const names = [...body.matchAll(/(\w+)\s*:\s*\w+\s*(?:,|$)/g)].map((m) => m[1]);
  const pass = names.map((n) => 'o.' + n).join(', '),
    back = names.map((n) => 'i.' + n).join(', ');
  return (
    s +
    `
struct LFO { ${body.trim().replace(/,?$/, ',')} @location(14) @interpolate(flat) lf: f32 };
@vertex fn vs(v: ${v[2]}) -> LFO { let o = lfvs(v); return LFO(${pass}, lcode); }
@fragment fn fs(i: LFO) -> LFR { let m = lmask(i.clip.xy, i.lf); if (m == 0u) { discard; } return LFR(lffs(${v[3]}(${back})), m); }`
  );
}

export const LEVEL_WGSL = `
struct DO { @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) @interpolate(flat) k: u32 };
@vertex fn vs(@location(0) pos: vec3f, @location(1) n: vec4f, @builtin(instance_index) k: u32) -> DO { return DO(frame.viewProj * vec4f(pos, 1.0), pos, n.xyz, k); }
@fragment fn fs(i: DO) -> @location(0) vec4f {
  var pal = array<vec3f, 8>(vec3f(1.0, 0.08, 0.06), vec3f(1.0, 0.45, 0.04), vec3f(1.0, 0.9, 0.08), vec3f(0.15, 0.9, 0.15), vec3f(0.08, 0.8, 0.9), vec3f(0.15, 0.3, 1.0), vec3f(0.7, 0.25, 1.0), vec3f(1.0, 0.4, 0.75));
  let lvl = luminance(sunIrradiance(i.p)) * 0.5 + 0.3;
  if (i.k == 100u) { return vec4f(vec3f(1.0, 0.0, 1.0) * lvl * 3.0, 1.0); }
  let N = normalize(i.n);
  let c = pal[min(i.k, 7u)] * lvl * (0.35 + 0.9 * max(dot(N, normalize(vec3f(0.3, 1.0, 0.2))), 0.0));
  return vec4f(mix(c / PI, applyMedium(c / PI, i.p), 0.5), 1.0);
}`;

export const BLEND_DEPTH_WGSL =
  MASK_WGSL +
  `
struct BD { @builtin(position) clip: vec4f, @location(0) @interpolate(flat) lf: f32 };
@vertex fn vs(@location(0) pos: vec3f, @builtin(instance_index) k: u32) -> BD { let f = f32(k & 63u) / 64.0; return BD(frame.viewProj * vec4f(pos, 1.0), select(f, -f, k >= 64u)); }
@fragment fn fs(i: BD) -> LFR { let m = lmask(i.clip.xy, i.lf); if (m == 0u) { discard; } return LFR(vec4f(0.0), m); }`;
