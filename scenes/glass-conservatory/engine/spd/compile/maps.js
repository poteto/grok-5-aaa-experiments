import { fullscreenPipeline, buffer } from '../../gpu.js';

const MAXK = 16,
  exprs = [],
  per = new WeakMap();
const off = (() => {
  try {
    return new URLSearchParams(location.search).get('t.spd_maps') === '0';
  } catch (e) {
    return false;
  }
})();
const r3 = (x) => +(+x).toFixed(3);

export function noteExpr(e) {
  if (!exprs.includes(e)) exprs.push(e);
}

function pipeline(d, top, solve) {
  let P = per.get(d);
  if (P) return P;
  const list = exprs.slice();
  const code =
    top +
    `
struct SpdU { g: vec4i, n: vec4i, f: vec4f, k: array<vec4f, ${MAXK / 4}> };
@group(0) @binding(4) var<uniform> U: SpdU;
fn grid(p: vec2i) -> G { var g: G;
  if (U.g.x > 0) {
    let c = p / U.g.x; g.id = c.y * U.g.z + c.x; g.o = c * U.g.x + U.g.y;
  } else { g.id = 0; g.o = vec2i(0); }
  g.n = U.n.xy; let i = clamp(g.id, 0, U.g.w - 1); g.k = U.k[i / 4][i % 4]; g.cv = U.f.x; return g;
}
` +
    solve +
    `
@fragment fn fs(i: FSOut) -> @location(0) vec4f { let P = vec2i(i.pos.xy); let g = grid(P); let s = solve(P); let c0 = textureLoad(tc, P, 0).rgb; var c = lin(c0); if (U.n.z == 1) { c = c0; }
  let h = s.z; let mask = textureSampleLevel(tm, sm, i.uv, 0.0).rgb; var o = vec4f(0.0);
${list.map((e, k) => `  if (U.n.w == ${k}) { o = vec4f(${e}); }`).join('\n')}
  return o; }`;
  const t = (binding) => ({ binding, visibility: 2, texture: {} });
  const bl = d.createBindGroupLayout({
    entries: [t(0), t(1), t(2), { binding: 3, visibility: 2, sampler: {} }, { binding: 4, visibility: 2, buffer: {} }],
  });
  per.set(
    d,
    (P = {
      list,
      bl,
      pl: fullscreenPipeline(d, code, 'rgba8unorm', {
        label: 'spdMaps',
        layout: d.createPipelineLayout({ bindGroupLayouts: [bl] }),
      }),
    }),
  );
  return P;
}

export function drawMap(d, { top, solve, o, W, H, expr, views, samp, view }) {
  if (off || !exprs.includes(expr)) return false;
  const gains = Array.isArray(o.gain) ? o.gain : [o.gain];
  if (gains.length > MAXK) return false;
  const P = pipeline(d, top, solve),
    k = P.list.indexOf(expr);
  if (k < 0) return false;
  const u = new ArrayBuffer(48 + MAXK * 4),
    I = new Int32Array(u),
    F = new Float32Array(u);
  if (o.cell) I.set([o.cell, o.pad, o.cols, gains.length, o.cell - 2 * o.pad, o.cell - 2 * o.pad]);
  else I.set([0, 0, 0, 1, W, H]);
  I[6] = o.rawc ? 1 : 0;
  I[7] = k;
  F[8] = r3(o.cav || 1.6);
  F.set(gains.map(r3), 12);
  const ub = buffer(d, I, GPUBufferUsage.UNIFORM);
  const bg = d.createBindGroup({
    layout: P.bl,
    entries: [
      ...views.map((resource, binding) => ({ binding, resource })),
      { binding: 3, resource: samp },
      { binding: 4, resource: { buffer: ub } },
    ],
  });
  const e = d.createCommandEncoder(),
    q = e.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
  q.setPipeline(P.pl);
  q.setBindGroup(0, bg);
  q.draw(3);
  q.end();
  d.queue.submit([e.finish()]);
  ub.destroy();
  return true;
}
