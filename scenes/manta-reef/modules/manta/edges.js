import { U_HEAD } from './deform.wgsl.js';
import { BEND } from './bend.js';

export const EDGE_WGSL = `
@group(2) @binding(1) var eSrc: texture_2d<f32>;
@group(2) @binding(2) var eDepth: texture_depth_multisampled_2d;

//
fn onManta(px: vec2f, d: f32) -> bool {
  let uv = px * frame.resolution.zw;
  let h = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0);
  let r = h.xyz / h.w - mu.model[3].xyz;
  let s2 = dot(mu.model[0].xyz, mu.model[0].xyz);
  let q = vec3f(dot(r, mu.model[0].xyz), dot(r, mu.model[1].xyz), dot(r, mu.model[2].xyz)) / s2;
  return abs(q.x) < 2.0 && abs(q.y) < 1.5 && q.z > -1.3 && q.z < 1.5;
}

fn edgeColor(pos: vec4f) -> vec4f {
  let px = vec2i(pos.xy);
  let d = vec4f(textureLoad(eDepth, px, 0), textureLoad(eDepth, px, 1), textureLoad(eDepth, px, 2), textureLoad(eDepth, px, 3));
  let near = max(max(d.x, d.y), max(d.z, d.w));
  let far = min(min(d.x, d.y), min(d.z, d.w));
  //
  if (near <= 0.0 || far > near * 0.97) { discard; }
  if (!onManta(pos.xy, near)) { discard; }
  let mid = 0.5 * (near + far);
  let cov = dot(step(vec4f(mid), d), vec4f(0.25));
  //
  let own = d.x > mid;
  let other = select(cov, 1.0 - cov, own);
  var acc = vec4f(0.0);
  for (var k = 0; k < 4; k++) {
    let sg = (k & 1) * 2 - 1;
    let q = px + select(vec2i(sg, 0), vec2i(0, sg), k >= 2);
    if ((textureLoad(eDepth, q, 0) > mid) != own) { acc += vec4f(textureLoad(eSrc, q, 0).rgb, 1.0); }
  }
  if (acc.w <= 0.0) { discard; }
  return vec4f(acc.rgb / acc.w * other, other);
}
`;

export const edgesOn = (engine) => engine.sampleCount === 4;
export const EDGE_LAYOUT = () => [
  { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
  { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth', multisampled: true } },
];

export function createEdges(engine, device, bgl, ubuf, U, first) {
  const on = edgesOn(engine);
  const PTS = new Float32Array(3 * 40);
  let copy = null,
    bg = null,
    depthView = null,
    rect = null;
  const group = (src, depth) =>
    device.createBindGroup({
      layout: bgl,
      entries: [
        { binding: 0, resource: { buffer: ubuf } },
        { binding: 1, resource: src },
        { binding: 2, resource: depth },
      ],
    });
  const idle = on
    ? group(
        device
          .createTexture({ size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING })
          .createView(),
        device
          .createTexture({
            size: [1, 1],
            format: 'depth32float',
            sampleCount: 4,
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
          })
          .createView(),
      )
    : device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: ubuf } }] });
  return {
    composite(enc, io) {
      rect = null;
      const ms = engine.targets?.depthMS;
      if (!on || !ms || !io.hdr?.tex || engine.coverageResolve) return;
      const m = engine.viewProj,
        W = io.width,
        H = io.height;
      let n = 0;
      const put = (x, y, z) => {
        PTS[n++] = x;
        PTS[n++] = y;
        PTS[n++] = z;
      };
      for (let s = 0; s < 2; s++) {
        const sg = s ? -1 : 1;
        for (let i = 0; i < 4; i++) {
          const o = (U_HEAD + 2 * (s * BEND.n + Math.round((i * (BEND.n - 1)) / 3))) * 4;
          const x = sg * (U[o] + 0.15),
            y = U[o + 1],
            r = 0.4,
            f = 0.8 - 0.1 * i;
          put(x, y + r, f);
          put(x, y - r, f);
          put(x, y + r, -0.7);
          put(x, y - r, -0.7);
        }
        put(sg * 0.5, 0.3, 1.3);
        put(sg * 0.5, -0.4, 1.3);
        put(sg * 0.3, 0.3, -1.2);
        put(sg * 0.3, -0.3, -1.2);
      }
      let x0 = 1e9,
        y0 = 1e9,
        x1 = -1e9,
        y1 = -1e9,
        behind = 0,
        front = 0;
      for (let k = 0; k < PTS.length; k += 3) {
        const bx = PTS[k],
          by = PTS[k + 1],
          bz = PTS[k + 2];
        const x = U[12] + U[0] * bx + U[4] * by + U[8] * bz,
          y = U[13] + U[1] * bx + U[5] * by + U[9] * bz,
          z = U[14] + U[2] * bx + U[6] * by + U[10] * bz;
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (w < 0.1) {
          behind++;
          continue;
        }
        front++;
        const sx = (((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5) * W,
          sy = (0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5) * H;
        x0 = Math.min(x0, sx);
        x1 = Math.max(x1, sx);
        y0 = Math.min(y0, sy);
        y1 = Math.max(y1, sy);
      }
      if (!front) return;
      if (behind) {
        x0 = y0 = 0;
        x1 = W;
        y1 = H;
      }
      x0 = Math.max(0, Math.floor(x0) - 2);
      y0 = Math.max(0, Math.floor(y0) - 2);
      x1 = Math.min(W, Math.ceil(x1) + 2);
      y1 = Math.min(H, Math.ceil(y1) + 2);
      if (x1 - x0 < 4 || y1 - y0 < 4) return;
      if (depthView !== ms.view) {
        copy?.destroy();
        copy = device.createTexture({
          label: 'manta.edges',
          size: [W, H],
          format: io.hdr.tex.format,
          usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
        });
        depthView = ms.view;
        bg = group(copy.createView(), depthView);
      }
      const o = [x0, y0];
      enc.copyTextureToTexture({ texture: io.hdr.tex, origin: o }, { texture: copy, origin: o }, [x1 - x0, y1 - y0]);
      rect = [x0 + 1, y0 + 1, x1 - x0 - 2, y1 - y0 - 2];
    },
    draw(pass) {
      if (!rect) {
        pass.setBindGroup(2, idle);
        return;
      }
      pass.setBindGroup(2, bg);
      pass.setScissorRect(...rect);
      pass.drawIndexed(3, 1, first);
      pass.setScissorRect(0, 0, copy.width, copy.height);
    },
  };
}
