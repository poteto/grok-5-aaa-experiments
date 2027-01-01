import { GFORMATS } from './gbuf.js';
import { SHARED, COMMON, OUT_A, OUT_B } from './mesh_wgsl.js';
import { HK } from './lever_hook.js';
import { lv } from './lever.js';
import { SHADE } from './lever_cfg.js';
const G = globalThis,
  OUTS = [...OUT_A, ...OUT_B],
  INT = { source: 1, id: 1 };
const UP =
  SHARED +
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> U: vec4f;
${OUTS.map((k, i) => `@group(1) @binding(${i + 1}) var t_${k}: texture_2d<${INT[k] ? 'u32' : 'f32'}>;`).join('\n')}
@group(2) @binding(7) var mr_vis: texture_2d<u32>;
@group(1) @binding(9) var t_z: texture_depth_2d;
struct O { @location(0) n: vec4f, @location(1) e: vec4f, @location(2) m: vec4f, @location(3) s: vec4u, @location(4) a: vec4f, @location(5) d: vec4f, @location(6) i: vec4u, @location(7) l: vec4f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1); }
fn lv_all(c: vec2i) -> O { return O(textureLoad(t_normal, c, 0), textureLoad(t_emission, c, 0), textureLoad(t_motion, c, 0), textureLoad(t_source, c, 0), textureLoad(t_albedo, c, 0), textureLoad(t_depth, c, 0), textureLoad(t_id, c, 0), textureLoad(t_lobes, c, 0)); }
fn lv_gap(p: vec2i, q: vec2i) -> f32 { let d = abs(textureLoad(t_albedo, p, 0) - textureLoad(t_albedo, q, 0)); return d.x + d.y + d.z + d.w + length(textureLoad(t_normal, p, 0) - textureLoad(t_normal, q, 0)) + 0.02; }
@fragment fn up(@builtin(position) fc: vec4f) -> O {
  let px = vec2i(fc.xy); let mx = vec2i(OF.res.xy) - 1; let cm = vec2i(U.zw) - 1; let mode = i32(U.x);
  var C: array<vec2i, 4>; var W: array<f32, 4>; var own: vec2i;
  if (mode == 2) {
    own = px >> vec2u(1u); let o = px & vec2i(1);
    if (o.x + o.y == 0) { return lv_all(own); }
    for (var j = 0; j < 4; j++) { let d = vec2i(j & 1, j >> 1u); let c = own + d; W[j] = select(1.0, 0.0, any(d > o) || any(c > cm) || any(c * 2 > mx)); C[j] = min(c, cm); }
  } else {
    let fx = (px.x + px.y) & 1; let c0 = (px.x - fx) >> 1u;
    own = vec2i(clamp(c0, 0, cm.x), px.y);
    if (fx == 0) { return lv_all(own); }
    C[0] = vec2i(c0, px.y); C[1] = vec2i(c0 + 1, px.y); C[2] = vec2i(px.x >> 1u, px.y - 1); C[3] = vec2i(px.x >> 1u, px.y + 1);
    for (var j = 0; j < 4; j++) { let c = C[j]; if (any(c < vec2i(0)) || any(c > cm) || c.x * 2 + (max(c.y, 0) & 1) > mx.x) { W[j] = 0.0; } else { W[j] = 0.5; } C[j] = clamp(c, vec2i(0), cm); }
  }
  let vis = textureLoad(mr_vis, px, 0).xy;
  if (vis.x == 0u) {
    let ray = g_ray(fc.xy); var mv = vec2f(0);
    if (OF.camDelta.w < 0.5) { let b = OF.prevVp * vec4f(ray, 0.0); let a = OF.vpNJ * vec4f(ray, 0.0); mv = select(vec2f(4), clamp((b.xy / b.w - a.xy / a.w) * vec2f(0.5, -0.5), vec2f(-4), vec2f(4)), b.w > 0.0); }
    return O(vec4f(0), vec4f(0), vec4f(mv, 0, 0), vec4u(0u), vec4f(0), vec4f(1e9), vec4u(0u), vec4f(0, 0, 0.1, 0));
  }
  let ii = vis.x - 1u; let i1 = mr_frm[ii + 1u];
  let A = mr_attr[mr_idx[vis.y * 3u]];
  let z = OF.fwd.w / max(textureLoad(t_z, px, 0), 1e-9);
  let part = A.part + 1u;
  //                                                         
  var j0 = 0; var j1 = 1;
  if (mode == 2) {
    if (W[1] == 0.0) { j1 = 2; }
    else if (W[2] > 0.0) { if (lv_gap(C[1], C[2]) < lv_gap(C[0], C[3])) { j0 = 1; j1 = 2; } else { j1 = 3; } }
  } else if (W[0] == 0.0 || W[1] == 0.0 || (W[2] > 0.0 && W[3] > 0.0 && lv_gap(C[2], C[3]) < lv_gap(C[0], C[1]))) { j0 = 2; j1 = 3; }
  var o = lv_all(C[j0]);
  let c1 = C[j1]; let tol = z * 0.03;
  let s1 = textureLoad(t_source, c1, 0);
  let k0 = W[j0] > 0.0 && o.s.x == part && o.s.w == i1.y && abs(o.d.x - z) < tol;
  let k1 = W[j1] > 0.0 && s1.x == part && s1.w == i1.y && abs(textureLoad(t_depth, c1, 0).x - z) < tol;
  if (k0 && k1) {
    let w = 0.5; let n1 = textureLoad(t_normal, c1, 0);
    o.n = vec4f(normalize(mix(o.n.xyz, n1.xyz, w) + vec3f(0, 1e-6, 0)), mix(o.n.w, n1.w, w));
    o.e = mix(o.e, textureLoad(t_emission, c1, 0), w); o.a = mix(o.a, textureLoad(t_albedo, c1, 0), w); o.l = mix(o.l, textureLoad(t_lobes, c1, 0), w);
  } else if (k1) { o = lv_all(c1); }
  else if (!k0) {
    var bs = 1e30; var bc0 = C[j0]; var hit = false;
    for (var j = 0; j < 4; j++) {
      if (W[j] == 0.0) { continue; }
      let s = textureLoad(t_source, C[j], 0); if (s.x == 0u) { continue; }
      let sc = abs(textureLoad(t_depth, C[j], 0).x - z) / max(z, 1e-4) + select(10.0, 0.0, s.x == part && s.w == i1.y);
      if (sc < bs) { bs = sc; bc0 = C[j]; hit = true; }
    }
    if (!hit) { for (var j = 0; j < 9; j++) { let c = clamp(own + vec2i(j % 3 - 1, j / 3 - 1), vec2i(0), cm); if (textureLoad(t_source, c, 0).x != 0u) { bc0 = c; hit = true; break; } } }
    if (!hit) { return lv_all(own); }
    o = lv_all(bc0);
  }
  o.d = vec4f(z);
  return o;
}
`;
let ok = false,
  pend = null;
export function lvBefore(v) {
  ok = v;
  pend = null;
}
export function lvAfter(enc) {
  if (pend) {
    const p = pend;
    pend = null;
    p.up(enc);
  }
}
/*                                                                                                            */
export function lvBayGroup(dev, d) {
  const g = dev.createBindGroup(d);
  (HK.bay ||= new WeakMap()).set(g, d);
  return g;
}
export function lvBay(enc, g, d) {
  return (pend && pend.bay(enc, g)) || enc.beginRenderPass(d);
}
export const lvBayBind = (g) => (pend ? pend.group(g) : g);
export function createLever(device, shared, g0L) {
  const st = (G.__lever.shade = { active: false, mode: 0, why: 'loading', frames: 0, MB: 0 });
  let P = null,
    R = null,
    ready;
  const fail = (e) => {
    st.why = String(e?.message || e).slice(0, 300);
  };
  try {
    const m = device.createShaderModule({ code: UP, label: 'lever up' });
    ready = device
      .createRenderPipelineAsync({
        label: 'lever up',
        layout: 'auto',
        vertex: { module: m, entryPoint: 'vs' },
        fragment: { module: m, entryPoint: 'up', targets: OUTS.map((k) => ({ format: GFORMATS[k] })) },
      })
      .then((p) => {
        P = p;
        st.why = '';
      }, fail);
    HK.ready = ready;
  } catch (e) {
    fail(e);
  }
  const BU = GPUBufferUsage,
    TU = GPUTextureUsage,
    res = (buffer) => ({ binding: 0, resource: { buffer } });
  const fb = device.createBuffer({
    label: 'lever frame',
    size: shared.data.byteLength,
    usage: BU.UNIFORM | BU.COPY_DST,
  });
  const ub = device.createBuffer({ size: 16, usage: BU.UNIFORM | BU.COPY_DST });
  const g0 = device.createBindGroup({ layout: g0L, entries: [res(fb)] });
  const D = new Float32Array(shared.data.length),
    U = new Float32Array(4);
  const free = () => {
    if (R) for (const o of R.own) o.destroy();
    R = null;
    st.MB = 0;
    pend = null;
  };
  function setup(M) {
    free();
    const w = Math.ceil(M.w / 2),
      h = M.h;
    const own = OUTS.map((k) =>
        device.createTexture({
          label: 'lever ' + k,
          size: [w, h],
          format: GFORMATS[k],
          usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
        }),
      ),
      V = own.map((t) => t.createView());
    const v = (k) => V[OUTS.indexOf(k)];
    R = {
      T: M.T,
      own,
      w,
      idle: 0,
      src: v('source'),
      bays: new Map(),
      f0: device.createBindGroup({ layout: P.getBindGroupLayout(0), entries: [res(fb)] }),
      d: {
        label: 'materials',
        colorAttachments: V.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
      },
      bd: {
        label: 'lever bay',
        colorAttachments: ['normal', 'albedo', 'emission', 'lobes'].map((k) => ({
          view: v(k),
          loadOp: 'load',
          storeOp: 'store',
        })),
      },
      f1: device.createBindGroup({
        layout: P.getBindGroupLayout(1),
        entries: [{ buffer: ub }, ...V, M.T.views.depthZ].map((resource, binding) => ({ binding, resource })),
      }),
    };
    st.MB = Math.round((w * h * 60) / 1048576);
  }
  return {
    ready,
    draw(enc, M) {
      const f = M.f,
        a = lv('shade');
      st.active = false;
      st.mode = 0;
      if (!a) {
        if (R && ++R.idle > 900) free();
        return false;
      }
      if (!P || !ok || f.debugView || M.w * M.h > 4.2e6) return false;
      if (!HK.ok.has(M.pipe)) {
        st.why = 'resolve unchanged ' + HK.why;
        return false;
      }
      if (a < 0.25) return false;
      const mode = a >= (SHADE.at || 0.75) - 1e-3 ? 2 : 1;
      if (!R || R.T !== M.T) setup(M);
      R.idle = 0;
      if (R.key !== M.key) {
        R.key = M.key;
        R.f2 = device.createBindGroup({
          label: 'lg reader',
          layout: P.getBindGroupLayout(2),
          entries: [...M.scene().filter((e) => [1, 2, 4].includes(e.binding)), { binding: 7, resource: M.vis }],
        });
      }
      const h = mode > 1 ? Math.ceil(M.h / 2) : M.h,
        w = R.w;
      D.set(shared.data);
      D[88] = mode;
      U[0] = mode;
      U[2] = w;
      U[3] = h;
      device.queue.writeBuffer(fb, 0, D);
      device.queue.writeBuffer(ub, 0, U);
      const rp = enc.beginRenderPass(R.d);
      rp.setScissorRect(0, 0, w, h);
      rp.setPipeline(M.pipe);
      rp.setBindGroup(0, g0);
      rp.setBindGroup(1, M.g1);
      rp.setBindGroup(2, M.g2);
      rp.draw(3);
      rp.end();
      const job = {
        up(e) {
          const p = e.beginRenderPass(M.d);
          p.setPipeline(P);
          p.setBindGroup(0, R.f0);
          p.setBindGroup(1, R.f1);
          p.setBindGroup(2, R.f2);
          p.draw(3);
          p.end();
        },
        bay(e, g) {
          if (!HK.bay?.has(g)) {
            lvAfter(e);
            return null;
          }
          const p = e.beginRenderPass(R.bd);
          p.setScissorRect(0, 0, w, h);
          return p;
        },
        group(g) {
          let x = R.bays.get(g);
          if (!x) {
            const d = HK.bay.get(g);
            R.bays.set(
              g,
              (x = device.createBindGroup({
                layout: d.layout,
                entries: d.entries.map((e) =>
                  e.binding === 0 ? res(fb) : e.binding === 6 ? { binding: 6, resource: R.src } : e,
                ),
              })),
            );
          }
          return x;
        },
      };
      if (SHADE.late) pend = job;
      else job.up(enc);
      st.active = true;
      st.mode = mode;
      st.frames++;
      return true;
    },
    dispose: free,
  };
}
