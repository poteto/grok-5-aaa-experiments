const GATHER = /* wgsl */ `
struct M { a: vec4f, b: vec4f, c: vec4f }; //
@group(0) @binding(0) var<uniform> m: M;
@group(0) @binding(1) var tC: texture_2d_array<f32>;
@group(0) @binding(2) var sm: sampler;
@group(0) @binding(3) var o: texture_storage_2d<rgba16float, write>;
fn L(uv: vec2f, l: f32) -> f32 {
  var q = (uv - m.a.xy) / m.a.zw; var k = u32(m.b.x);
  q.x = select(clamp(q.x, 0.002, 0.998), fract(q.x), m.b.z > 0.5 && m.a.z > 0.99); q.y = clamp(q.y, 0.002, 0.998);
  if (m.b.y > 0.5) { let g = min(floor(q * 2.0), vec2f(1.0)); k += u32(g.x) + 2u * u32(g.y); q = (q * 2.0 - g) * 0.9375 + 0.03125; }
  return dot(textureSampleLevel(tC, sm, q, k, l).rgb, vec3f(0.4, 0.5, 0.1));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / 512.0; let r = (uv - m.a.xy) / m.a.zw;
  if (any(r < vec2f(0.0)) || any(r >= vec2f(1.0))) { return; }
  let a = L(uv, m.c.x); var b = 0.0;
  for (var i = 0; i < 12; i++) { let an = f32(i) * 2.39996; let rr = sqrt((f32(i) + 0.5) / 12.0); b += L(uv + vec2f(cos(an), sin(an)) * rr * select(vec2f(0.08, 0.12), vec2f(0.1, 0.03), m.c.w > 0.5), m.c.y); }
  b /= 12.0;
  let h = clamp((a / max(b, 0.004) - 1.0) * m.c.z, -1.0, 1.0);
  textureStore(o, id.xy, vec4f(h, clamp(-h * 1.2, 0.0, 1.0), 0.0, 1.0));
}`;

const direct = (lib, mode) =>
  lib +
  `
struct M { mm: vec2f, mid: f32, mean: f32, part: vec4u };
@group(0) @binding(0) var<uniform> dm: M;
@group(0) @binding(1) var dout: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn dmain(@builtin(global_invocation_id) id: vec3u) {
  let q = (vec2f(id.xy) + 0.5) / 512.0; var part = dm.part.x; var p = q * dm.mm; gPer = dm.mm; gMid = max(dm.mid, 0.001);
  ${
    mode === 2
      ? 'let pod = min(floor(q.x * 4.0), 3.0); gPer = vec2f(dm.mm.x * 0.25, dm.mm.y); p = vec2f(q.x * 4.0 - pod, q.y) * gPer; part = part + u32(pod);'
      : `if (q.y >= 0.6) { return; } let b = min(floor(q.y * 10.0), 5.0); gPer = vec2f(dm.mm.x, select(select(10.0, 15.0, b == 4.0), 3.0, b == 5.0));
  gKind = select(select(0u, 1u, b == 4.0), 2u, b == 5.0);
  p = vec2f(q.x, clamp((q.y * 10.0 - b - 0.04) / 0.92, 0.0, 1.0)) * gPer; part = part + u32(b);
`
  }
  let D = detailIn(p * 0.001, 0.0006, part);
  textureStore(dout, id.xy, vec4f(D.height * 1000.0 - dm.mean, clamp((1.0 - D.cavity) * 1.5, 0.0, 1.0), 0.0, 1.0));
}`;

const EXACT = {
  7: { mode: 2, kind: 3, mean: 1.3, set: { map: 0.5, param: 0.3, amp: 0.5, cav: 0.15, comp: 1.02 } },
  4: { mode: 3, kind: 8, mean: 0.6, set: { map: 1.0, amp: 0.4, cav: 0.2, comp: 1.04 } },
};
const READ = {
  7: { set: { map: 0.6, param: 0.3, amp: 0.5, cav: 0.15, comp: 1.02 }, g: [3.0, 5.0, 1.5, 0] },
  4: { set: { map: 0.6, amp: 0.4, cav: 0.2, comp: 1.04 }, g: [2.5, 4.5, 1.5, 1] },
};

export async function shared(ctx, kinds) {
  const api = globalThis.__fineProduce;
  if (!api) return null;
  const stats = api.stats ? api.stats() : {};
  if (stats && stats.resident === false) return null;
  const at = (n) => import(/* @vite-ignore */ new URL('../../fine/produce/' + n, import.meta.url).href);
  let Y = null,
    gen = null;
  try {
    const mod = await at('index.js');
    if (typeof mod.layout === 'function') Y = mod.layout(ctx.S.stall2Props.wgsl);
  } catch (e) {
    Y = null;
  }
  if (Y && !Array.isArray(Y.moves)) Y = null;
  if (Y)
    try {
      gen = await at('detail.js');
    } catch (e) {
      gen = null;
    }
  const given = !gen && typeof api.height === 'function';
  if (!Y && !given) return null;
  const moves = Y ? Y.moves.filter((m) => m && Array.isArray(m.rect) && m.layer >= 0) : [];
  const jobOf = (i) => {
    const X = EXACT[i];
    if (!gen || typeof gen.detailCode !== 'function' || !Array.isArray(Y.jobs)) return null;
    const m = moves.find((v) => v.id === i);
    if (!m) return null;
    return (
      Y.jobs.find(
        (j) =>
          j &&
          j.mode === X.mode &&
          j.kind === X.kind &&
          Array.isArray(j.mm) &&
          j.to &&
          j.to.rect &&
          j.to.rect.join() === m.rect.join(),
      ) || null
    );
  };
  const ids = [7, 4].filter((i) => kinds[i] && (given || moves.some((m) => m.id === i)));
  if (!ids.length) return null;
  const use = (i, v) => {
    const k = kinds[i];
    k.undo ||= {};
    for (const n in v) if (!(n in k.undo)) k.undo[n] = k[n];
    Object.assign(k, v);
  };
  for (const i of ids) use(i, given || jobOf(i) ? EXACT[i].set : READ[i].set);
  const mk = (d, code, entryPoint) =>
    d.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: d.createShaderModule({ code, label: 'dense-produce-shared' }), entryPoint },
    });
  const early = {};
  if (!given && ctx.d)
    for (const i of ids) {
      const j = jobOf(i);
      if (!j) continue;
      try {
        const X = EXACT[i],
          lib = gen.detailCode([X.kind]);
        if (!/gMid/.test(lib) || (X.mode === 3 && !/gKind/.test(lib))) continue;
        early[i] = mk(ctx.d, direct(lib, X.mode), 'dmain');
        early[i].catch(() => {});
      } catch (e) {}
    }
  return async (d, HM) => {
    const view = (i) => HM.createView({ dimension: '2d', baseArrayLayer: kinds[i].hl, arrayLayerCount: 1 });
    const pipe = (code, entryPoint) =>
      d.createComputePipelineAsync({
        layout: 'auto',
        compute: { module: d.createShaderModule({ code, label: 'dense-produce-shared' }), entryPoint },
      });
    const run = (p, U, res) => {
      const ub = d.createBuffer({ size: U.byteLength, usage: 72 });
      d.queue.writeBuffer(ub, 0, U);
      const e = d.createCommandEncoder(),
        c = e.beginComputePass();
      c.setPipeline(p);
      c.setBindGroup(
        0,
        d.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: [{ buffer: ub }, ...res].map((resource, binding) => ({ binding, resource })),
        }),
      );
      c.dispatchWorkgroups(64, 64);
      c.end();
      d.queue.submit([e.finish()]);
      d.queue.onSubmittedWorkDone().then(() => ub.destroy());
    };
    let gp = null;
    for (const i of ids) {
      if (given) {
        const r = await api.height(d, i);
        if (!r || !r.data || r.data.length < 512 * 512 * 2) throw new Error('no height');
        const { half } = await import('./mesh.js'),
          out = new Uint16Array(512 * 512 * 4);
        let mean = 0,
          n = 0;
        for (let p = 0; p < 262144; p++)
          if (r.data[p * 2]) {
            mean += r.data[p * 2];
            n++;
          }
        mean /= Math.max(1, n);
        for (let p = 0; p < 262144; p++) {
          out[p * 4] = half(r.data[p * 2] ? r.data[p * 2] - mean : 0);
          out[p * 4 + 1] = half(r.data[p * 2 + 1]);
        }
        d.queue.writeTexture({ texture: HM, origin: [0, 0, kinds[i].hl] }, out, { bytesPerRow: 4096 }, [512, 512, 1]);
        continue;
      }
      const j = jobOf(i);
      if (j)
        try {
          const X = EXACT[i],
            lib = gen.detailCode([X.kind]);
          if (!/gMid/.test(lib) || (X.mode === 3 && !/gKind/.test(lib))) throw new Error('other generator');
          const p = await (early[i] || pipe(direct(lib, X.mode), 'dmain')),
            U = new ArrayBuffer(32);
          new Float32Array(U).set([j.mm[0], j.mm[1], j.mid ?? 1, X.mean]);
          new Uint32Array(U)[4] = j.kind * 16 + (j.seed || 0);
          run(p, U, [view(i)]);
          continue;
        } catch (e) {
          Object.assign(kinds[i], kinds[i].undo);
          use(i, READ[i].set);
        }
      gp ||= await pipe(GATHER, 'main');
      const sm = d.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        mipmapFilter: 'linear',
        addressModeU: 'repeat',
      });
      for (const m of moves)
        if (m.id === i)
          run(gp, new Float32Array([...m.rect, m.layer, m.quad ? 1 : 0, m.tile ? 1 : 0, 0, ...READ[i].g]), [
            ctx.tex.C,
            sm,
            view(i),
          ]);
    }
  };
}
