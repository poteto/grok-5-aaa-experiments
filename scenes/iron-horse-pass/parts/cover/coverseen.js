//
//
import { wantSeen, canSee, SEEN_WGSL } from '../../core/eng/seen.js';

const BIND = 20,
  MAXC = 16;
const once = (s, k) => s.split(k).length === 2;
const TEST = 'if (fade <= 0.02) { return; }';
const STORE = 'cO[u32(cT[b].x) + slot] = o;';
const CU0 = 'struct CU { pl: array<vec4f, 5>, cam: vec4f, tm: vec4f, px: vec4f };',
  CU1 = 'struct CU { pl: array<vec4f, 5>, cam: vec4f, tm: vec4f, px: vec4f, seen: vec4f };';

//
export function coverSeen(ctx, o) {
  const eng = ctx.engine,
    d = ctx.device,
    { n, code } = o;
  if (
    !canSee(eng) ||
    o.ref ||
    !ctx.shader ||
    !(n > 0) ||
    n > 1 << 21 ||
    ![TEST, STORE, CU0].every((k) => once(code, k))
  )
    return null;
  if (
    o.clayout.some((e) => e.binding === BIND) ||
    o.clayout.filter((e) => e.buffer?.type?.includes('storage')).length >=
      (d.limits?.maxStorageBuffersPerShaderStage || 8)
  )
    return null;
  const words = Math.ceil(n / 32);
  const hb = d.createBuffer({ size: Math.max(256, MAXC * words * 4), usage: 128 | 8 });
  let table = null;
  //
  //
  const live =
    code
      .replace(CU0, CU1)
      .replace(
        TEST,
        `${TEST}\n  if (cu.seen.x > 0.5 && ((atomicLoad(&cvHid[u32(cu.seen.x) - 1u + (g.x >> 5u)]) >> (g.x & 31u)) & 1u) != 0u) { return; }`,
      )
      .replace(
        STORE,
        `if (cu.seen.y > 0.5) { o.l = vec4f(f32(g.x), 0.0, cvK[k * 7u].w * o.cs.z, 0.0); if (g.x < ${o.n0}u) { cvSent(u32(cu.seen.z), g.x); cvSent(u32(cu.seen.w), g.x); } }\n  ${STORE}`,
      ) +
    `\n@group(1) @binding(${BIND}) var<storage, read_write> cvHid: array<atomic<u32>>;\nfn cvSent(w: u32, id: u32) { let b = 1u << (id & 31u); if ((atomicLoad(&cvHid[w + (id >> 5u)]) & b) == 0u) { atomicOr(&cvHid[w + (id >> 5u)], b); } }\n`;
  let last = null;
  const probe = async (L) => {
    const { geom, common } = o;
    const grow = (1 + Math.max(0, +(ctx.param?.('seengrow', 0.03) ?? 0.03))).toFixed(3);
    const vc =
      common +
      '@group(1) @binding(5) var<storage, read> cO: array<CO>;\n' +
      geom +
      SEEN_WGSL +
      /*wgsl*/ `
struct SV { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) id: u32 };
@vertex fn vs(v: CVi, @builtin(instance_index) ii: u32) -> SV {
  let O = cO[v.base + ii]; let K = cvK[u32(O.cs.w) * 7u + 6u];
  var q = cvLocal(O, v, K);
  if (K.z != 1.0) {
    let root = cvRot(O, vec3f(v.stem.x, 0.0, v.stem.y) * O.a.w).xz;
    q = cvBend(q, root, O.s0.xyz, v.p.w, O.cs.z, fract(v.stem.z + O.s0.w), frameTime());
  }
  // a margin for sway between samples
  let mid = vec3f(0.0, 0.4 * O.l.z, 0.0);
  q = mid + (q - mid) * ${grow};
  return SV(frame.viewProj * vec4f(O.a.xyz + q, 1.0), u32(O.l.x));
}
@fragment fn fs(i: SV) { seenMark(i.id, i.pos); }`;
    const vm = await ctx.shader(ctx.commonWGSL + vc, 'cover-seen');
    const vp = await d.createRenderPipelineAsync({
      label: 'cover-seen',
      layout: d.createPipelineLayout({ bindGroupLayouts: [eng.bgl, o.rbgl, L.frag] }),
      vertex: { module: vm, entryPoint: 'vs', buffers: o.vbl },
      fragment: { module: vm, entryPoint: 'fs', targets: [] },
      depthStencil: { format: 'depth32float', depthCompare: 'always', depthWriteEnabled: false },
    });
    const args = d.createBuffer({ size: Math.max(256, o.args.byteLength), usage: 128 | 256 | 8 });
    const pu = d.createBuffer({ size: 256, usage: 64 | 8 }),
      PU = new Float32Array(64);
    let g1 = null,
      gb = null;
    return {
      //
      get own() {
        return +(ctx.param?.('seenself', 1) ?? 1) > 0
          ? eng.drawables.filter((x) => x.owner === 'cover' && /^cover-(plants|mats|solids)$/.test(x.label))
          : [];
      },
      draw(e, view, cell) {
        if (!last || !cell.buf) return;
        if (gb !== cell.buf) {
          gb = cell.buf;
          g1 = d.createBindGroup({
            layout: o.cbgl,
            entries: [
              ...o.centries.map((e) =>
                e.binding === 7
                  ? { binding: 7, resource: { buffer: args } }
                  : e.binding === 0
                    ? { binding: 0, resource: { buffer: pu } }
                    : e,
              ),
              { binding: BIND, resource: { buffer: gb } },
            ],
          });
        }
        PU.set(last.subarray(0, 64));
        PU[27] = 0;
        PU[32] = 0;
        PU[33] = 1;
        PU[34] = cell.sent[0];
        PU[35] = cell.sent[1];
        d.queue.writeBuffer(pu, 0, PU);
        d.queue.writeBuffer(args, 0, o.args);
        const c = e.beginComputePass();
        c.setPipeline(o.cpipe);
        if (o.frameBG) c.setBindGroup(0, o.frameBG);
        c.setBindGroup(1, g1);
        c.dispatchWorkgroups(Math.min(65535, Math.ceil(n / 64)));
        c.end();
        const p = e.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: { view: eng.T.depthV, depthReadOnly: true },
        });
        p.setPipeline(vp);
        p.setBindGroup(0, eng.mainView.bg);
        p.setBindGroup(1, o.rbg);
        p.setBindGroup(2, cell.frag);
        p.setVertexBuffer(0, o.vb);
        p.setIndexBuffer(o.ib, 'uint32');
        for (const t of o.used) p.drawIndexedIndirect(args, t * 20);
        p.end();
      },
      dispose() {
        args.destroy();
        pu.destroy();
        last = null;
      },
    };
  };
  return {
    code: live,
    layout: [{ binding: BIND, visibility: 4, buffer: { type: 'storage' } }],
    entries: [{ binding: BIND, resource: { buffer: hb } }],
    //
    attach(more) {
      Object.assign(o, more);
      wantSeen(eng, {
        name: 'cover',
        n,
        probe,
        done(t) {
          if (t.cells > MAXC || t.words !== words) return;
          d.queue.writeBuffer(hb, 0, t.bits);
          table = t;
        },
      });
    },
    update(U, fr) {
      if (!table) last = U;
      if (eng.seenWiden) {
        U[23] /= eng.seenWiden;
        U[31] /= eng.seenWiden;
      }
      const k = table ? table.at(fr) : -1;
      U[32] = k < 0 ? 0 : 1 + k * words;
    },
    dispose() {
      hb.destroy();
    },
  };
}
