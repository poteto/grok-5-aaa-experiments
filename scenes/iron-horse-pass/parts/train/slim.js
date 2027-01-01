const VO =
  /struct VO \{ @builtin\(position\) cp: vec4f, @location\(0\) wp: vec3f, @location\(1\) pp: vec3f, @location\(2\) n: vec3f, @location\(3\) lp: vec4f, @location\(4\) uv: vec4f,\s*@location\(5\) col: vec4f, @location\(6\) @interpolate\(flat\) mat: vec4u, @location\(7\) vp: vec3f, @location\(8\) ln: vec3f, @location\(9\) @interpolate\(flat\) bi: vec3u \};/;
const VS = '@vertex fn vs(v: VI) -> VO {';
const FS = /(@diagnostic\(off, derivative_uniformity\) )?@fragment fn fs\(i: VO\) -> GOut \{/;
const NEED = [
  'o.wp = rlXf(B, v.p); o.pp = rlXq(B, v.p); o.n = rlXd(B, v.n.xyz);',
  'o.cp = rlClip(o.wp); o.lp = vec4f(lp, v.n.w); o.uv = vec4f(v.uv, a2); o.col = v.col; o.mat = v.mat;',
  'o.vp = rlXp(R0, o.wp); o.ln = v.n.xyz; o.bi = vec3u(bi, veh, b0);',
];
const TY = { wp: 'vec3f', pp: 'vec3f', n: 'vec3f', lp: 'vec4f', uv: 'vec4f', col: 'vec4f', ln: 'vec3f' };
export function slimTrain(code) {
  const m = VO.exec(code),
    f = FS.exec(code),
    a = code.indexOf(VS);
  if (!m || !f || a < 0 || NEED.some((s) => !code.includes(s)) || code.split('@fragment').length !== 2) return code;
  const vs = code.slice(a, code.indexOf('@vertex fn vsShadow', a));
  const loco =
    code.includes('fn hlPrev(') &&
    !/i\.uv(?!\.xy)/.test(code) &&
    !/o\.(n|ln|vp)\b/.test(
      vs.replace(
        /o\.n = rlXd\(B, (v\.n\.xyz|f\.n|c\.n|clp\[v\.vi \* 3u \+ 2u\]\.xyz)\);|o\.vp = rlXp\(R0, o\.wp\); o\.ln = v\.n\.xyz;/g,
        '',
      ),
    );
  if ((vs.match(/o\.vp\b/g) || []).length !== 1) return code;
  const keep = Object.keys(TY).filter((k) => !(loco && k === 'n'));
  const ty = (k) => (loco && k === 'uv' ? 'vec2f' : TY[k]);
  const S = `struct VO { cp: vec4f, wp: vec3f, pp: vec3f, n: vec3f, lp: vec4f, uv: vec4f, col: vec4f, mat: vec4u, vp: vec3f, ln: vec3f, bi: vec3u };
struct VOs { @builtin(position) cp: vec4f, ${keep.map((k, i) => `@location(${i}) ${k}: ${ty(k)}`).join(', ')}, @location(${keep.length}) @interpolate(flat) id: vec2u };`;
  return (
    code
      .replace(m[0], () => S)
      .replace(VS, 'fn rlVs0(v: VI) -> VO {')
      .replace(f[0], 'fn rlFs0(i: VO) -> GOut {') +
    `
@vertex fn vs(v: VI) -> VOs {
  let o = rlVs0(v);
  return VOs(o.cp, ${keep.map((k) => (loco && k === 'uv' ? 'o.uv.xy' : 'o.' + k)).join(', ')}, vec2u(o.mat.x | (o.mat.y << 8u) | (o.mat.z << 16u) | (o.mat.w << 24u), o.bi.x | (o.bi.y << 16u) | (o.bi.z << 20u)));
}
@diagnostic(off, derivative_uniformity) @fragment fn fs(s: VOs) -> GOut {
  var i: VO; i.cp = s.cp; ${keep.map((k) => `i.${k} = ${loco && k === 'uv' ? 'vec4f(s.uv, 0.0, 0.0)' : 's.' + k};`).join(' ')}
  i.mat = vec4u(s.id.x & 255u, (s.id.x >> 8u) & 255u, (s.id.x >> 16u) & 255u, s.id.x >> 24u);
  i.bi = vec3u(s.id.y & 65535u, (s.id.y >> 16u) & 15u, s.id.y >> 20u);
  ${loco ? 'i.n = rlXd(bn[i.bi.x], s.ln); ' : ''}i.vp = rlXp(bn[i.bi.z], i.wp);
  return rlFs0(i);
}
`
  );
}
