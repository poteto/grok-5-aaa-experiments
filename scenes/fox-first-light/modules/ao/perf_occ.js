import { texture } from '../../engine/gpu.js';
import { screenPass, E } from '../../engine/fullscreen.js';
import { ENV_WGSL } from '../volumetric/envmap.js';
import { FOXOCC_WGSL } from './foxocc.js';

const CALL = 'fo = foxOcc(wp, select(normalize(nw + vec3f(0.0, 1.0, 0.0)), nw, onFox), onFox);';

export function occCode(common, code) {
  if (
    !code.includes(CALL) ||
    !code.includes('let ground = 1.0 - smoothstep(0.25, 0.45, hag);') ||
    !code.includes('let onFox = isFur || matClass < 0.5;')
  )
    return null;
  return {
    pre:
      common +
      ENV_WGSL +
      FOXOCC_WGSL +
      /* wgsl */ `
@group(1) @binding(2) var depthTex: texture_depth_2d;
@group(1) @binding(3) var normTex: texture_2d<f32>;
@group(1) @binding(5) var envTex: texture_2d<f32>;
// rg occlusion, b signed linear depth (negative on the fox), 0 = unused
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {
  let px = min(vec2i(i.pos.xy) * 2, vec2i(frame.resolution.xy) - 1);
  let d = textureLoad(depthTex, px, 0);
  if (d <= 0.0) { return vec4f(0.0); }
  let wp = worldFromDepth((vec2f(px) + 0.5) * frame.resolution.zw, d);
  if (FC[1].x == 0.0 || length(wp - FC[0].xyz) > FC[0].w + fmRange()) { return vec4f(0.0); }
  let nt = textureLoad(normTex, px, 0);
  let nw = octDecode(nt.xy);
  let mc = nt.w;
  let onFox = (mc > 1.5 && mc < 2.5) || mc < 0.5;
  let isSnow = mc > 0.75 && mc < 1.5;
  let hag = max(wp.y - textureSampleLevel(envTex, linearSmp, envUV(wp.xz), 0.0).r, 0.0);
  if (!(onFox || (isSnow && hag < 0.45))) { return vec4f(0.0); }
  let fo = foxOcc(wp, select(normalize(nw + vec3f(0.0, 1.0, 0.0)), nw, onFox), onFox);
  let z = linearDepth(d);
  return vec4f(fo.xy, select(z, -z, onFox), fo.z);
}`,
    apply:
      code.replace(CALL, 'fo = foxOccUp(px, dc, wp, select(normalize(nw + vec3f(0.0, 1.0, 0.0)), nw, onFox), onFox);') +
      /* wgsl */ `
@group(1) @binding(8) var occTex: texture_2d<f32>;
fn foxOccUp(px: vec2i, z: f32, p: vec3f, n: vec3f, onFox: bool) -> vec3f {
  if (FC[1].x == 0.0 || length(p - FC[0].xyz) > FC[0].w + fmRange()) { return vec3f(0.0); }
  let b = px / 2; let lim = vec2i(textureDimensions(occTex)) - 1;
  var acc = vec3f(0.0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let w = f32(((px.x & 1) == 1 || o.x == 0) && ((px.y & 1) == 1 || o.y == 0));
    if (w == 0.0) { continue; }
    let s = textureLoad(occTex, min(b + o, lim), 0);
    let sz = select(s.b, -s.b, onFox);
    if (sz <= 0.0 || abs(sz - z) > 0.02 + 0.01 * z) { continue; }
    acc += s.xyw; ws += 1.0;
  }
  if (ws == 0.0) { return foxOcc(p, n, onFox); }
  return acc / ws;
}`,
  };
}

export function createHalfOcc(r, common, code, entries, on = true) {
  const C = on && occCode(common, code);
  if (!C) return { code, entries, res: [], resize() {}, run() {} };
  const pass = screenPass(r, 'foxOccHalf', C.pre, ['rgba16float'], {
    entries: [E.ubo(0), E.depth(2), E.tex(3), E.tex(5), E.ubo(7)],
  });
  let tex, bg;
  return {
    code: C.apply,
    entries: [...entries, E.tex(8)],
    res: [],
    resize(w, h) {
      tex?.destroy();
      bg = null;
      tex = texture(
        r.device,
        w,
        h,
        'rgba16float',
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        { label: 'foxOccHalf' },
      );
      this.res = [tex.createView()];
    },
    run(enc, ubo, env, caps) {
      bg ||= r.device.createBindGroup({
        layout: pass.layout1,
        entries: [
          [0, { buffer: ubo }],
          [2, r.views.depth],
          [3, r.views.normal],
          [5, env],
          [7, { buffer: caps }],
        ].map(([binding, resource]) => ({ binding, resource })),
      });
      pass.run(enc, bg, this.res, [0, 0, 0, 0]);
    },
  };
}
