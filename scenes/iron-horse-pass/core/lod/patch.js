//
//
import { DEBUG_WGSL } from './core.js';
import { API } from './gen.js';

export const EXTRA = {
  arrayStride: 16,
  attributes: [
    { shaderLocation: 7, offset: 0, format: 'float16x4' },
    { shaderLocation: 8, offset: 8, format: 'snorm8x4' },
    { shaderLocation: 13, offset: 12, format: 'unorm8x4' },
  ],
};
//
export function streamsOf(vbs) {
  const out = [];
  for (const b of vbs) {
    const l = b.attributes[0]?.shaderLocation;
    const s = { 0: 0, 5: 1, 9: 2, 11: 3 }[l];
    if (s === undefined || b.arrayStride !== [28, 12, 16, 8][s]) return null;
    out.push(s);
  }
  return out;
}

const r3 = (v) => +(+v).toFixed(3);
//
export function patchKnobs(o) {
  const q = o.pixel;
  return new Float32Array(
    [
      o.amb ?? 1,
      o.calm ?? 0.5,
      o.key ?? 1.1,
      o.cs ?? 0.35,
      o.lift ?? 0.6,
      q.edge,
      q.base,
      q.gain,
      q.depth,
      q.form ?? 1,
      o.post || 0,
      0,
    ].map(r3),
  );
}

export function patch(code, o = {}) {
  let s = code,
    ok = true;
  const rep = (a, b, need = true) => {
    const r = s.replace(a, b);
    if (r === s && need) ok = false;
    s = r;
  };
  const f = (v) => (+v).toFixed(3),
    U = o.pixel && o.shared;
  const k = (i, v) => (U ? `lodK[${i >> 2}].${'xyzw'[i & 3]}` : f(v));
  const amb = k(0, o.amb ?? 1),
    calm = k(1, o.calm ?? 0.5),
    key = k(2, o.key ?? 1.1),
    cs = k(3, o.cs ?? 0.35),
    lift = k(4, o.lift ?? 0.6);
  rep(/(struct FVI \{[^}]*?)\s*\}/, '$1, @location(7) lx: vec4f, @location(8) ly: vec4f, @location(13) lz: vec4f }');
  rep(/(struct FVO \{[^}]*?)\s*\}/, '$1, @location(7) lx: vec4f, @location(8) ly: vec4f }');
  rep(
    'o.pos = frame.viewProj * vec4f(v.p, 1.0);',
    'o.pos = frame.viewProj * vec4f(v.p + v.lx.xyz, 1.0); o.lx = vec4f(v.ly.xyz * 2.0, v.lx.w); o.ly = vec4f(v.lz.x, v.lz.y * 2.0, v.lz.z, 0.0);',
  );
  //
  //
  let head = `let lt = i.lx.xyz; let lf = saturate(i.ly.z); let lcv = i.lx.w; let lsv = i.ly.x; let ltn = i.ly.y;`;
  if (o.pixel) {
    //
    const q = o.pixel;
    s =
      `${API}
@group(2) @binding(0) var<uniform> lodP: array<vec4f, 4>;
@group(2) @binding(1) var lodS: sampler;
@group(2) @binding(2) var lodT0: texture_2d_array<f32>;
@group(2) @binding(3) var lodT1: texture_2d_array<f32>;
@group(2) @binding(4) var lodT2: texture_2d_array<f32>;${U ? '\n@group(2) @binding(5) var<uniform> lodK: array<vec4f, 3>;' : ''}
${q.wgsl}
` + s;
    head = `var lt = vec3f(0.0); var lf = 0.0; var lcv = 1.0; var lsv = 1.0; var ltn = 1.0;
  let lw = i.ly.z;
  if (lw > 0.002) {
    var LI: LodIn; LI.p = p; LI.n = gn; LI.an = n0a; LI.col = col.rgb; LI.lit = lit; LI.aux = aux; LI.curv = 0.0; LI.w = lw; LI.foot = max(foot, ${k(5, q.edge)});
    LI.sun = L; LI.px = foot; LI.base = ${k(6, q.base)}; LI.uv = uv; LI.bn = i.bent.xyz;
    let LO = lodRelief(LI);
    lt = LO.tilt * lw; let ltl = length(lt); if (ltl > 2.5) { lt *= 2.5 / ltl; }
    lcv = mix(1.0, clamp(LO.cav, 0.0, 1.9), lw); lsv = mix(1.0, saturate(LO.sun), lw); ltn = mix(1.0, clamp(LO.tone, ${o.post ? '0.12, 4.0' : '0.3, 1.9'}) * ${k(7, q.gain)}, lw);
    var lfm = max(length(lt) * 1.6, max(length(gn * LO.h + LO.side) / ${k(8, q.depth)}, (1.0 - lcv) * 2.5));
    if (LO.form >= 0.0) { lfm = LO.form * lw; }
    lf = saturate(lfm * ${k(9, q.form)});
  }`;
  }
  rep(
    'if (fh.k0.x > 0.5) {',
    `${head}
  let lg = flSafe(gn + lt, gn); let lc = clamp(1.0 + (lcv - 1.0) * ${amb}, 0.08, 1.9);
  var lkey = 1.0;
  if (lf > 0.0) {
    let lq = lf * ${calm};
    n = flSafe(mix(n, gn, lq * 0.7), n); LK.dn *= 1.0 - lq; LK.sunv = mix(LK.sunv, 1.0, lq); LK.keyv = mix(LK.keyv, 1.0, lq);
    M.cav = mix(M.cav, max(M.cav, 0.8), lq * 0.6);
    M.sun = mix(M.sun, max(M.sun, 0.9), saturate(lf * ${lift}) * smoothstep(0.1, 0.5, M.sun));
    let kd = normalize(vec3f(L.x, 0.0, L.z) * 0.8 + vec3f(0.0, 1.0, 0.0));
    lkey = exp2(clamp(dot(lg - gn, kd) * ${key} * 1.6, -1.3, 0.9));
  }
  n = flSafe(n + lt, n); ${o.post ? '' : 'M.albedo *= ltn;'}
  if (fh.k0.x > 0.5) {`,
  );
  rep(
    'if (nl > -0.05 - 3.0 * spread && dot(gn, L) > -0.15 - spread',
    'if (nl > -0.05 - 3.0 * spread && dot(lg, L) > -0.15 - spread',
    false,
  );
  rep('sun *= fh.k3.y', 'sun *= lsv * mix(1.0, min(lc, 1.0), ' + cs + ') * fh.k3.y');
  rep('let Sf = FlSurf(alb, n, gn, bn,', 'let Sf = FlSurf(alb, n, lg, bn,', false);
  rep(
    'var c = flShadeX(',
    `{ let la = lc * lkey; AX *= la; Lt.irr *= la; Lt.spec *= la; Lt.bounce *= mix(1.0, la, 0.7); Lt.down *= mix(1.0, la, 0.7); }
  var c = flShadeX(`,
  );
  //
  if (o.post) rep('return makeOut(c, p, p);', `c *= mix(1.0, ltn, ${k(10, o.post)}); return makeOut(c, p, p);`);
  return ok ? s : null;
}

//
export const debugWGSL = /*wgsl*/ `
${DEBUG_WGSL}
@group(1) @binding(0) var<uniform> du: vec4f;
struct DVO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) l: f32 };
@vertex fn vs(@location(0) p: vec3f, @location(1) x: vec4f, @builtin(instance_index) k: u32) -> DVO { var o: DVO; let q = p + x.xyz * du.y; o.pos = frame.viewProj * vec4f(q, 1.0); o.w = q; o.l = f32(k); return o; }
@fragment fn fs(i: DVO) -> GOut {
  let V = normalize(frame.camPos.xyz - i.w); let L = frame.sunDir.xyz;
  var n = normalize(cross(dpdx(i.w), dpdy(i.w))); if (dot(n, V) < 0.0) { n = -n; }
  let e = max(dot(frame.sunE.rgb, vec3f(0.33)), 0.5);
  let sh = max(dot(n, L), 0.0) * 1.1 + 0.12 + 0.1 * n.y + 0.06 * max(dot(n, V), 0.0);
  var c = vec3f(0.2) * sh * e;
  if (du.x < 1.5) { c = lodColor(i.l) * (0.3 + 0.7 * sh) * e * 0.35; }
  return makeOut(c, i.w, i.w);
}`;
