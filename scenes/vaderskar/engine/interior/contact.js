import { MAX_BOXES } from './room.js';

export function watchContact(E) {
  const make = E.compute,
    seen = { desc: null, pipe: null };
  if (typeof make !== 'function') return { seen, stop() {} };
  const w = (o, extra) => {
    const p = make(o, extra);
    if (o?.label === 'contact.trace' && !seen.desc) {
      seen.desc = o;
      seen.extra = extra;
      seen.make = make;
      Promise.resolve(p).then(
        (q) => {
          seen.pipe = q;
        },
        () => {},
      );
    }
    return p;
  };
  E.compute = w;
  return {
    seen,
    stop() {
      if (E.compute === w) E.compute = make;
    },
  };
}

export function skipCode(code, group) {
  if (typeof code !== 'string') return null;
  const at = code.search(/@compute/);
  if (at < 0 || code.indexOf('@compute', at + 1) >= 0) return null;
  const head = code.slice(at, at + 900);
  const hp = /\n\s*let hp = vec2i\(/.exec(head),
    px = /\n\s*let px = [^;\n]+;/.exec(head);
  if (!hp || !px || px.index < hp.index) return null;
  const outs = [...code.matchAll(/var (\w+): texture_storage_2d<(r\w*float|r\w*unorm), write>/g)].map((m) => m[1]);
  if (!outs.length || outs.length !== (code.match(/texture_storage_2d/g) || []).length) return null;
  const exit = outs.map((o) => `textureStore(${o}, hp, vec4f(0.0));`).join(' ');
  const lib = `
struct vkInU { eye: vec4f, fwd: vec4f, right: vec4f, up: vec4f, res: vec4f, k: vec4f, box: array<vec4f, ${MAX_BOXES * 2}> };
@group(${group}) @binding(0) var<uniform> vkIn: vkInU;
@group(${group}) @binding(1) var vkInD: texture_depth_2d;
@group(${group}) @binding(2) var vkInA: texture_2d<f32>;
fn vkInSkip(px: vec2i) -> bool {
  let d = textureLoad(vkInD, px, 0);
  if (d <= 0.0) { return false; }
  if (textureLoad(vkInA, px, 0).w < -0.5) { return true; }
  let uv = (vec2f(px) + 0.5) * vkIn.res.zw;
  let n = vec2f(uv.x * 2.0 - 1.0 - vkIn.right.w, 1.0 - uv.y * 2.0 - vkIn.up.w);
  let p = vkIn.eye.xyz + (vkIn.fwd.xyz + vkIn.right.xyz * n.x + vkIn.up.xyz * n.y) * (vkIn.fwd.w / d);
  let cnt = i32(vkIn.eye.w);
  for (var i = 0; i < cnt; i++) { if (all(p >= vkIn.box[i * 2].xyz) && all(p <= vkIn.box[i * 2 + 1].xyz)) { return true; } }
  return false;
}
`;
  const i = at + px.index + px[0].length;
  return code.slice(0, at) + lib + code.slice(at, i) + `\n  if (vkInSkip(px)) { ${exit} return; }` + code.slice(i);
}

export async function cheaperContact(E, seen, ubo) {
  const o = seen?.desc;
  if (!o || o.shared === false || !Array.isArray(o.layouts)) return null;
  const group = o.layouts.length + 1,
    code = skipCode(o.code, group);
  if (!code || group > 3) return null;
  try {
    const visibility = GPUShaderStage.COMPUTE;
    const layout = E.device.createBindGroupLayout({
      label: 'interior.contact',
      entries: [
        { binding: 0, visibility, buffer: { type: 'uniform' } },
        { binding: 1, visibility, texture: { sampleType: 'depth' } },
        { binding: 2, visibility, texture: { sampleType: 'float' } },
      ],
    });
    const pipe = await seen.make(
      { ...o, label: 'interior.contact', code, layouts: [...o.layouts, layout] },
      seen.extra,
    );
    let T = null,
      bg = null;
    return {
      run(f, rect, fn) {
        if (T !== E.T) {
          T = E.T;
          bg = E.device.createBindGroup({
            layout,
            entries: [{ buffer: ubo }, T.depth.view, T.aux.view].map((resource, binding) => ({ binding, resource })),
          });
        }
        const enc = f.encoder,
          bc = enc.beginComputePass,
          br = enc.beginRenderPass;
        const ownC = Object.hasOwn(enc, 'beginComputePass'),
          ownR = Object.hasOwn(enc, 'beginRenderPass');
        enc.beginComputePass = function (d) {
          const cp = bc.call(enc, d),
            sp = cp.setPipeline;
          cp.setPipeline = function (p) {
            if (p === seen.pipe) {
              sp.call(cp, pipe);
              cp.setBindGroup(group, bg);
            } else sp.call(cp, p);
          };
          return cp;
        };
        if (rect)
          enc.beginRenderPass = function (d) {
            const rp = br.call(enc, d);
            rp.setScissorRect(rect[0], rect[1], rect[2], rect[3]);
            return rp;
          };
        try {
          return fn();
        } finally {
          if (ownC) enc.beginComputePass = bc;
          else delete enc.beginComputePass;
          if (rect) {
            if (ownR) enc.beginRenderPass = br;
            else delete enc.beginRenderPass;
          }
        }
      },
    };
  } catch (e) {
    console.warn('[interior] contact shading runs in full: ' + String(e.message || e).slice(0, 200));
    return null;
  }
}
