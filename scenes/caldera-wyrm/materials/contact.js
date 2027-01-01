export const CONTACT_N = 512;

export const CONTACT_TUNE = {
  pit: 0.8,
  rim: 0.7,
  rimFull: 0.28,
  lit: 0.35,
  shade: 0.65,
  shadow: 0.6,
  shadowGain: 1.6,
  crease: 0.5,
  span: 0.3,
  calm: 0.6,
  scatter: 0.55,
};
const cf = (x) => (+x).toFixed(3);

export function contactWgsl({ deform, normal, cover, bed }) {
  const N = CONTACT_N,
    C = CONTACT_TUNE;
  return /* wgsl */ `
@in uniform m_ar: vec4f; @in tex m_mac; @out tex m_out: rgba8unorm;
${
  bed && !cover
    ? `@in ro m_bedMap: array<f32>;
fn m_cdepth(p: vec2f) -> f32 {
  let u = clamp(((p - vec2f(${bed.c[0].toFixed(2)}, ${bed.c[1].toFixed(2)})) / ${bed.size.toFixed(2)} + 0.5) * ${bed.n}.0 - 0.5, vec2f(0), vec2f(${bed.n - 2}.999));
  let i = vec2i(u); let f = u - vec2f(i); let k = i.y * ${bed.n} + i.x;
  return mix(mix(m_bedMap[k], m_bedMap[k + 1], f.x), mix(m_bedMap[k + ${bed.n}], m_bedMap[k + ${bed.n + 1}], f.x), f.y);
}`
    : `fn m_cdepth(p: vec2f) -> f32 { return ${cover ? 'physicsDeformCover(p)' : '0.0'}; }`
}
fn m_cmac(p: vec2f, sc: f32) -> vec4f {
  return textureSampleLevel(m_mac, sRep, p / sc, max(log2(m_ar.z * 1024.0 / (${N}.0 * sc)), 0.0)) - 0.5;
}
${deform ? 'fn m_cdh(p: vec2f) -> f32 { return physicsDeform(p, F.eye.w).dh; }' : ''}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / ${N}.0; let p = (uv - 0.5) * m_ar.z + m_ar.xy;
  let a = m_cmac(p + 7.0, 9.3); let b = m_cmac(p, 3.1);
  let depth = m_cdepth(p);

  var cov = saturate((depth - 0.012 + (a.x * 0.09 + a.z * 0.07 + b.y * 0.05) * smoothstep(0.0, 0.03, depth)) / 0.2);
  ${
    deform
      ? `let D = physicsDeform(p, F.eye.w);
  let comp = saturate(D.compaction); let turn = saturate(D.disturbance); let scour = saturate(D.pad);

  cov = max(cov, smoothstep(0.02, 0.08, abs(D.dh)));
  let c = smoothstep(0.03, 0.45, comp + b.x * 0.2 * comp);
  let heap = smoothstep(0.03, ${cf(C.rimFull)}, D.dh + b.y * 0.06 * step(0.01, D.dh));
  let pit = max(c, smoothstep(0.04, 0.16, -D.dh)) * ${cf(C.pit)};
  var u = max(${cf(C.scatter)} * smoothstep(0.1, 0.65, turn + b.y * 0.6 * turn * (1.0 - turn * 0.7)), heap * ${cf(C.rim)}) * (1.0 - 0.9 * pit);
  let sc = smoothstep(0.25, 0.9, scour + a.y * 0.4 * scour);
  var dark = max(pit, 0.22 * sc * (1.0 - u));
  var wall = 0.0;
  ${
    normal
      ? `if (depth > 0.005 || abs(D.dh) > 0.002) {
    let sl = max(length(SUN.xz), 1e-3); let sd = SUN.xz / sl; let sp = vec2f(-sd.y, sd.x); let w = ${cf(C.span)};
    let h1 = m_cdh(p + sd * w); let h2 = m_cdh(p - sd * w);
    let far1 = m_cdh(p + sd * 1.3);
    if (max(max(abs(h1), abs(h2)), max(abs(D.dh), abs(far1))) > 0.01) {
      let h3 = m_cdh(p + sp * w); let h4 = m_cdh(p - sp * w);
      let g = vec2f(h1 - h2, h3 - h4) / (2.0 * w);
      wall = smoothstep(0.04, 0.25, length(g));

      let face = clamp(-g.x * 2.5, -1.0, 1.0);
      let rise = max(SUN.y / sl, 0.12);
      var occ = 0.0; var dist = 0.3;
      for (var i = 0; i < 4; i++) {
        let hh = m_cdh(p + sd * dist);
        occ = max(occ, smoothstep(0.0, 0.12, (hh - D.dh) * ${cf(C.shadowGain)} - dist * rise));
        dist *= 1.65;
      }
      let crease = smoothstep(0.005, 0.05, 0.25 * (h1 + h2 + h3 + h4) - D.dh);
      let sh = max(max(saturate(-face) * ${cf(C.shade)}, occ * ${cf(C.shadow)}), crease * ${cf(C.crease)});
      u = saturate(u + saturate(face) * ${cf(C.lit)} * (1.0 - 0.5 * pit)) * (1.0 - sh);
      dark = max(dark * (1.0 - 0.45 * saturate(face) * (1.0 - occ)), sh);
    }
  }`
      : 'wall = smoothstep(0.02, 0.1, abs(D.dh)) * (1.0 - comp);'
  }
  let e = max(abs(uv - 0.5).x, abs(uv - 0.5).y); let edge = 1.0 - smoothstep(0.46, 0.495, e);
  textureStore(m_out, id.xy, vec4f(cov, dark, u, max(pit, max(${cf(C.calm)} * wall, 0.6 * heap))) * edge);`
      : `textureStore(m_out, id.xy, vec4f(cov, 0, 0, 0));`
  }
}`;
}
