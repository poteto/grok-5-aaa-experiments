import { finalShader } from '../../engine/slim.js';

const close = (s, o) => {
  let i = o + 1,
    d = 1;
  while (d && i < s.length) {
    const c = s.charCodeAt(i++);
    if (c === 123) d++;
    else if (c === 125) d--;
  }
  return d ? -1 : i;
};

export function bareCode(src) {
  const m =
    /@vertex\s+fn\s+vs\s*\(\s*@builtin\(vertex_index\)\s*(\w+):\s*u32,\s*@builtin\(instance_index\)\s*(\w+):\s*u32\s*\)\s*->\s*VOut\s*\{/.exec(
      src,
    );
  if (!m) return null;
  let code =
    src.slice(0, m.index) + `fn sgvBase(${m[1]}: u32, ${m[2]}: u32) -> VOut {` + src.slice(m.index + m[0].length);
  for (let q; (q = /@(vertex|fragment|compute)\b[^{]*\{/.exec(code));) {
    const e = close(code, q.index + q[0].length - 1);
    if (e < 0) return null;
    code = code.slice(0, q.index) + code.slice(e);
  }
  return code;
}

export function viewCode(src, wgsl, mode, finest = -2) {
  const code = bareCode(src);
  if (!code) return null;
  const out = code.includes('fn flOut(') ? 'flOut' : 'gOut';
  const pre = /diagnostic\(off,\s*derivative_uniformity\)/.test(code)
    ? ''
    : 'diagnostic(off, derivative_uniformity);\n';
  const shim =
    (code.includes('fn flSunColor(') ? '' : 'fn flSunColor() -> vec3f { return frame.sunColor.rgb; }\n') +
    (code.includes('fn flAmbient(')
      ? ''
      : 'fn flAmbient(p: vec3f, n: vec3f, ao: f32) -> vec3f { return skyIrradiance(n) * ao; }\n');
  return (
    pre +
    code +
    '\n' +
    shim +
    (code.includes('fn lodShade(') ? '' : wgsl) +
    `
struct SGV { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) lv: f32 };
@vertex fn sgvVs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SGV {
  let b = sgvBase(vi, ii); var o: SGV; o.pos = b.pos; o.wp = b.wp;
  o.lv = lodU(nodes[ii], b.gp, baseH(b.gp)) - (${finest.toFixed(1)});
  return o;
}
@fragment fn sgvFs(i: SGV) -> GOut {
  var n = normalize(cross(dpdy(i.wp), dpdx(i.wp)));
  if (dot(n, frame.camPos.xyz - i.wp) < 0.0) { n = -n; }
  setAmbientFraction(vec3f(0.0), vec3f(1.0));
  return ${out}(${mode === 2 ? '0.55 * ' : ''}lodShade(${mode.toFixed(1)}, clamp(floor(i.lv), 0.0, 7.0), i.wp, n, 1.0, vec3f(0.0)), staticVelocity(i.wp), n, 0.8, 1.0);
}
`
  );
}

export function gridView(device, mod, desc, wgsl, finest) {
  const P = {};
  return (mode) => {
    if (mode in P) return P[mode];
    P[mode] = null;
    try {
      const F = finalShader(mod),
        code = F && viewCode(F.code, wgsl, mode, finest);
      if (code) {
        const m = F.make({ code, label: 'snowGridView' });
        P[mode] = device.createRenderPipeline({
          ...desc,
          label: 'snowGridView',
          vertex: { module: m, entryPoint: 'sgvVs' },
          fragment: { ...desc.fragment, module: m, entryPoint: 'sgvFs' },
        });
      }
    } catch (e) {
      console.warn('[rsnow] view', e);
    }
    return P[mode];
  };
}
