import { texPass } from './texkit.js';
import { streamReg } from './texkit_stream.js';
const USES = /\btx_(stream|sample|normal|layer|lod|mask|tri|q|relief)\w*\s*\(/;
const BAY = `
fn tx_applyBay(s0: S, d: TxS, k: f32) -> S {
  var s = s0; let w = saturate(k * d.mask);
  if (d.mul > 0.5) { s.alb = s.alb * mix(vec3f(1.0), d.color, w); s.rough = saturate(s.rough + d.rough * w); }
  else { s.alb = mix(s.alb, d.color, w); s.rough = mix(s.rough, d.rough, w); }
  s.ao *= mix(1.0, d.cavity, w);
  s.rough = tx_rough(s.rough, d.variance * w);
  s.bump += -d.n.xy / max(d.n.z, 0.2) * (k * d.mask);
  return s;
}
`;
const STATE = new WeakMap();
/*                                 */
export function bayFx(key, f) {
  if (!/shade/.test(String(key)) || !streamReg.list.size) return f;
  return async (device, ...rest) => {
    await (streamReg.kit || globalThis.__texkitReg)?.wait;
    let st = STATE.get(device);
    if (!st) {
      st = { layouts: new WeakMap(), mods: new WeakMap(), pipes: new WeakMap(), groups: new Map() };
      STATE.set(device, st);
      const cm = device.createShaderModule.bind(device),
        cl = device.createPipelineLayout.bind(device),
        cp = device.createRenderPipelineAsync.bind(device);
      device.createShaderModule = (d) => {
        if (
          d?.label === 'bay-res' &&
          typeof d.code === 'string' &&
          USES.test(d.code) &&
          !d.code.includes('// texkit')
        ) {
          const P = texPass.now(
            d.code + (/struct\s+S\s*\{/.test(d.code) && !/fn\s+tx_applyBay/.test(d.code) ? BAY : ''),
            { group: 1, base: 0, visibility: 2, device },
          );
          const m = cm({ ...d, code: P.code });
          st.mods.set(m, P);
          return m;
        }
        return cm(d);
      };
      device.createPipelineLayout = (d) => {
        const l = cl(d);
        st.layouts.set(l, d);
        return l;
      };
      device.createRenderPipelineAsync = (d) => {
        const P = st.mods.get(d?.fragment?.module),
          L = P && st.layouts.get(d.layout);
        if (!L) return cp(d);
        return cp({ ...d, layout: cl({ ...L, bindGroupLayouts: [...L.bindGroupLayouts, P.layout] }) }).then((p) => {
          st.pipes.set(p, P);
          return p;
        });
      };
    }
    const h = await f(device, ...rest);
    if (!h?.geometry) return h;
    const g = h.geometry;
    h.geometry = function (fr, ...a) {
      const enc = fr.encoder,
        begin = enc.beginRenderPass;
      enc.beginRenderPass = function (d) {
        const rp = begin.call(enc, d),
          set = rp.setPipeline;
        rp.setPipeline = function (p) {
          set.call(rp, p);
          const P = st.pipes.get(p);
          if (P) rp.setBindGroup(1, P.bindGroup);
        };
        return rp;
      };
      try {
        return g.call(h, fr, ...a);
      } finally {
        delete enc.beginRenderPass;
        if (enc.beginRenderPass !== begin) enc.beginRenderPass = begin;
      }
    };
    return h;
  };
}
streamReg.interior = true;
import './texkit_infloor.js';
