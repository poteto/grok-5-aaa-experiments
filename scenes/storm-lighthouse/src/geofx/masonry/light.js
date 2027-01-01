import { DELTA, TILT } from './carve.js';

export const TONE = 1;

const PACK = /* wgsl */ `
fn mxQ(x: f32, n: f32) -> u32 { return u32(saturate(x) * n + 0.5); }
fn mxPack(x: u32) -> f32 { return bitcast<f32>(0xd0000000u | (x & 0x0fffffffu)); }
`;

function patched(code, more = '') {
  const head = '@vertex fn vs(v: VI) -> VO {',
    fl = 'if (v.ia.x >= 0.0) {',
    ob = 'o.b = i.uv;',
    st = 'struct VO {';
  if (!code || ![head, fl, ob, st].every((a) => code.includes(a))) return null;
  return (
    code
      .replace(head, 'fn mxBody(v: VI) -> VO {')
      .replace(fl, 'if (v.ia.x < -1.5) { o.m |= 32u; } ' + fl)
      .replace(st, st + ' @location(13) mx: vec4f, @location(11) mxk: vec2f,' + more)
      .replace(
        ob,
        `o.b = i.uv; if (i.mxk.y > 0.5) { o.b = vec2f(mxPack(mxQ(i.mx.x * ${(0.5 / TILT).toFixed(5)} + 0.5, 1022.0) | (mxQ(i.mx.y * ${(0.5 / TILT).toFixed(5)} + 0.5, 1022.0) << 10u) | (mxQ(i.mxk.x * 2.0 + 0.5, 254.0) << 20u)), mxPack(mxQ(i.mx.z, 255.0) | (mxQ(i.mx.w * ${(0.5 / TONE).toFixed(5)} + 0.5, 1022.0) << 8u))); }`,
      ) + PACK
  );
}

export function morphShader(code, blend = false) {
  let c = patched(code, blend ? ' @location(14) @interpolate(flat) mxb: vec2f,' : '');
  if (!c) return null;
  if (blend) {
    const fs = '@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> GO {';
    if (!c.includes(fs)) return null;
    c = c.replace(
      fs,
      fs +
        ' let mxd = fract(52.9829189 * fract(dot(floor(i.pos.xy) + 5.588238 * (frame.params.x % 64.0), vec2f(0.06711056, 0.00583715)))); if ((mxd < i.mxb.x) != (i.mxb.y > 0.5)) { discard; }',
    );
  }
  return (
    c +
    `
@vertex fn vs(v0: VI, @location(9) md: vec4f, @location(10) ms: vec4f, @location(11) ma: vec4f) -> VO {
  var v = v0; let w = max(v.ia.w, 0.0); v.ia.w = 0.0;${blend ? ' let bz = -v.ia.z; v.ia.z = 0.0;' : ''}
  let d = md.xyz * ${DELTA.toFixed(3)};
  v.p = v.p - d * (1.0 - w);
  let mm = u32(round(v.a0.x * 255.0)) & 31u;
  var o = mxBody(v);
${blend ? '  o.mxb = select(vec2f(bz - 1.0, 1.0), vec2f(bz - 3.0, 0.0), bz > 2.5);' : ''}
  if (mm >= 1u && mm <= 2u) {
    let k = w * ms.y;
    o.mx = vec4f(ma.xy * (${TILT.toFixed(1)} * k), ms.x * k, md.w * k * ${TONE.toFixed(1)});
    o.mxk = vec2f(dot(d, normalize(v.n.xyz + vec3f(0.0, 1e-5, 0.0))) * w, 1.0);
  }
  return o;
}`
  );
}
