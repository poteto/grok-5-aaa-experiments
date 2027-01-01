import { SH, RAW, SEEN, flag } from './speed-host.js';

const HDR = 'rgba16float';
const norm = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');
const knows = (code, ...parts) => {
  if (typeof code !== 'string') return false;
  const c = norm(code);
  return parts.every((p) => c.includes(norm(p)));
};
const VQ = `struct Q { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vq(@builtin(vertex_index) i: u32) -> Q { var o: Q; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.pos = vec4f(p * 2.0 - 1.0, 0, 1); o.uv = vec2f(p.x, 1.0 - p.y); return o; }
`;

async function compile(d, code, label) {
  const desc = { code, label: 'speed-host-' + label };
  let m;
  if (RAW)
    try {
      m = RAW.call(d, desc);
    } catch (e) {
      m = null;
    }
  m ||= d.createShaderModule(desc);
  const info = await m.getCompilationInfo(),
    err = info.messages.find((x) => x.type === 'error');
  if (err) throw new Error(`${label}: ${err.message}`);
  return m;
}
const quad = async (d, code, label, format = HDR, layout = 'auto', vs = 'vq', fs = 'fs') => {
  const m = await compile(d, code, label);
  return d.createRenderPipelineAsync({
    label: 'speed-host-' + label,
    layout,
    primitive: { topology: 'triangle-list' },
    vertex: { module: m, entryPoint: vs },
    fragment: { module: m, entryPoint: fs, targets: [{ format }] },
  });
};
const draw = (e, view, p, ...gs) => {
  const q = e.beginRenderPass({
    colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
  });
  q.setPipeline(p);
  gs.forEach((g, i) => q.setBindGroup(i, g));
  q.draw(3);
  q.end();
};

const FOG_UP =
  VQ +
  `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dep: texture_depth_2d;
fn zAt(uv: vec2f) -> f32 {
  let n = vec2f(textureDimensions(dep)); let z = textureLoad(dep, min(vec2i(uv * n), vec2i(n) - 1), 0);
  return min(80.0, select(400.0, 0.05 / max(z, 1e-7), z > 0.0));
}
@fragment fn fs(q: Q) -> @location(0) vec4f {
  let n = vec2f(textureDimensions(src)); let m = vec2i(n) - 1;
  let z = zAt(q.uv); let g = q.uv * n - 0.5; let b = vec2i(floor(g)); let f = g - floor(g);
  var acc = vec4f(0); var ws = 0.0;
  for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1); let c = clamp(b + o, vec2i(0), m);
    let w2 = mix(1.0 - f, f, vec2f(o)); let e = (zAt((vec2f(c) + 0.5) / n) - z) / z;
    let w = (w2.x * w2.y + 0.01) * (exp(-e * e * 20.0) + 0.01);
    acc += textureLoad(src, c, 0) * w; ws += w;
  }
  return acc / ws;
}
`;

export async function makeFog(C, info) {
  const { d, vol, FU } = C;
  if (!flag('fogFast') || !vol || !(FU instanceof Float32Array) || FU.length < 52) return null;
  const code = SEEN.get(vol);
  if (
    !knows(
      code,
      'struct F { vp: mat4x4f, eye: vec4f, f: vec4f, r: vec4f, u: vec4f, res: vec4f, cnt: vec4u, k: vec4f, sky: vec4f, k2: vec4f };',
      'fn distAt(uv: vec2f, d: vec3f) -> f32 { let z = textureLoad(depthT, vec2i(uv * fr.res.xy), 0);',
      'var L = applyFog(vec3f(0), o, d, tm); var T = exp(-fr.k.z * min(tm, 80.0));',
      'for (var i = 0u; i < min(fr.cnt.y, 16u); i++) {',
      'let tm = min(t, 80.0); let sig = fr.k.z;',
    )
  ) {
    info.fog = 'changed source';
    return null;
  }
  const up = await quad(d, FOG_UP, 'fog-up');
  const I = new Uint32Array(FU.buffer, FU.byteOffset, FU.length);
  let T = null;
  info.fog = 1;
  return (e, RT, pipe) => {
    const k = Math.max(1, Math.min(8, Math.round(+flag('fogDiv', 4) || 4)));
    if (
      !SH.live ||
      !flag('fogFast') ||
      k < 2 ||
      I[37] !== 0 ||
      !(FU[42] <= (+flag('fogMax', 0.01) || 0.01)) ||
      !RT.tex ||
      !RT.tex.vol
    )
      return false;
    if (!T || T.RT !== RT || T.k !== k) {
      if (T) T.t.destroy();
      const t = d.createTexture({
          size: [Math.max(8, Math.ceil(RT.tex.vol.width / k)), Math.max(8, Math.ceil(RT.tex.vol.height / k))],
          format: RT.tex.vol.format,
          usage: 20,
        }),
        v = t.createView();
      T = {
        RT,
        k,
        t,
        v,
        g: d.createBindGroup({
          layout: up.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: v },
            { binding: 1, resource: RT.dep },
          ],
        }),
      };
    }
    draw(e, T.v, pipe, RT.g0, RT.gV);
    draw(e, RT.vol, up, T.g);
    return true;
  };
}
