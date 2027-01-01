const N = 64;
const CODE = /* wgsl */ `
@group(0) @binding(0) var src: texture_depth_2d;
@group(0) @binding(1) var near: sampler;
@group(0) @binding(2) var<storage, read_write> cells: array<u32>;
var<workgroup> hit: atomic<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  if (li == 0u) { atomicStore(&hit, 0u); }
  workgroupBarrier();
  let size = f32(textureDimensions(src).x); let span = i32(size) / ${N}; let per = span / 8;
  let o = vec2i(w.xy) * span + vec2i(l.xy) * per;
  var m = 0.0;
  for (var j = 0; j < per; j += 2) { for (var i = 0; i < per; i += 2) {
    let g = textureGather(src, near, (vec2f(o + vec2i(i, j)) + 1.0) / size);
    m = max(m, max(max(g.x, g.y), max(g.z, g.w)));
  } }
  if (m > 0.0) { atomicStore(&hit, 1u); }
  workgroupBarrier();
  if (li == 0u) { cells[w.y * ${N}u + w.x] = atomicLoad(&hit); }
}`;

const fixedCaster = (d, E) =>
  !d.cullSet &&
  !d.beforeView &&
  ((!d.drawShadow && !d.visible && !d.pipelines && typeof d.draw === 'function' && d.draw.length <= 1) || moored(d, E));
const moored = (d, E) =>
  d.slot === 'buildings' && /^boats?-caster/.test(d.label || '') && Array.isArray(E.shared?.['buildings.boats']?.boats);

export function install(E, r) {
  const cfg = { margin: 3, again: 90, ...r.cfg };
  const S0 = E.shadows;
  if (!S0?.dyn || typeof S0.drawDynamic !== 'function') return r.skip('no separate map for moving casters');
  const { g, device } = E;
  const pending = device.createComputePipelineAsync({
    label: 'dspeed.movers',
    layout: 'auto',
    compute: { module: device.createShaderModule({ label: 'dspeed.movers', code: CODE }), entryPoint: 'main' },
  });
  pending.catch(() => {});
  const LO = cfg.lo;
  let on = true,
    pipe = null,
    cur = null,
    tick = 0,
    rested = 0;
  const known = new Map();
  let movers = [];
  let cells, bg, sampler;
  const busy = new Set(),
    spare = [];
  const qualifies = (draws) => {
    let n = 0;
    for (const d of draws)
      if (d.shadow === 'dynamic' && d.shadowPipeline) {
        if (!fixedCaster(d, E)) return false;
        n++;
      }
    return n > 0;
  };
  function plan(S, occ) {
    const D = S.dyn,
      cell = (2 * D.R) / N,
      pad = Math.max(1, Math.ceil(cfg.margin / cell));
    const G = 16,
      per = N / G,
      full = new Uint8Array(G * G);
    let any = false,
      mask = 0;
    const toX = (i) => D.at[0] + ((i / N) * 2 - 1) * D.R,
      toY = (j) => D.at[1] - ((j / N) * 2 - 1) * D.R;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        if (!occ[j * N + i]) continue;
        any = true;
        const x0 = Math.max(0, Math.floor((i - pad) / per)),
          x1 = Math.min(G - 1, Math.floor((i + pad) / per));
        const y0 = Math.max(0, Math.floor((j - pad) / per)),
          y1 = Math.min(G - 1, Math.floor((j + pad) / per));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) full[y * G + x] = 1;
        for (const c of S.cascades) {
          if (!(D.mask & (1 << c.i)) || mask & (1 << c.i)) continue;
          const e = c.R + pad * cell + 1;
          if (toX(i + 1) > c.at[0] - e && toX(i) < c.at[0] + e && toY(j) > c.at[1] - e && toY(j + 1) < c.at[1] + e)
            mask |= 1 << c.i;
        }
      }
    const empty = new Float32Array(G);
    if (any)
      for (let y = 0; y < G; y++) {
        let b = 0;
        for (let x = 0; x < G; x++) if (!full[y * G + x]) b |= 1 << x;
        empty[y] = b;
      }
    return { mask, empty };
  }
  function probe(enc, S, key) {
    busy.add(key);
    const read =
      spare.pop() || device.createBuffer({ size: N * N * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const cp = enc.beginComputePass({ label: 'dspeed.movers' });
    cp.setPipeline(pipe);
    cp.setBindGroup(0, bg);
    cp.dispatchWorkgroups(N, N);
    cp.end();
    enc.copyBufferToBuffer(cells, 0, read, 0, N * N * 4);
    setTimeout(() => {
      read
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          const occ = new Uint32Array(read.getMappedRange().slice(0));
          read.unmap();
          spare.push(read);
          const old = known.get(key);
          if (old) for (let i = 0; i < occ.length; i++) occ[i] |= old.occ[i];
          if (known.size > 32) known.delete(known.keys().next().value);
          known.set(key, { occ, plan: null });
        })
        .catch(() => {
          on = false;
          r.skip('coverage readback failed');
        })
        .finally(() => {
          busy.delete(key);
        });
    }, 0);
  }
  r.late(async () => {
    const S = E.shadows;
    if (!E.draws.some((d) => d.shadow === 'dynamic' && d.shadowPipeline)) return r.skip('no moving casters');
    const odd = E.draws.find((d) => d.shadow === 'dynamic' && d.shadowPipeline && !fixedCaster(d, E));
    if (odd) return r.skip(`${odd.name} chooses what it draws per view`);
    if (S.dyn.size % (N * 16)) return r.skip('unexpected map size');
    pipe = await pending;
    movers = E.draws.filter((d) => d.shadow === 'dynamic' && d.shadowPipeline);
    cells = g.sbo(N * N * 4);
    sampler = device.createSampler();
    bg = device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [S.dyn.layer, sampler, { buffer: cells }].map((resource, binding) => ({ binding, resource })),
    });
    E.light.onUpdate((U) => {
      cur = null;
      U.fill(0, cfg.grid, cfg.grid + 16);
      const S = E.shadows,
        D = S?.dyn,
        F = E.F;
      if (!on || !D?.on || !D.view || !F?.main || r.P.indoors()) return;
      let live = '';
      for (const d of movers) live += d.enabled !== false && (!d.visible || d.visible(D.view)) ? '1' : '0';
      const key = `${F.sunName}|${D.at[0]},${D.at[1]},${D.R},${D.mask}|${E.disabled.size}|${live}`;
      const k = known.get(key);
      cur = { key, k };
      if (!k) return;
      const p = (k.plan ||= plan(S, k.occ));
      U[LO + 10] = p.mask;
      U.set(p.empty, cfg.grid);
    });
    const wrap = (S) => {
      if (S.drawDynamic === S.dspeedDraw) return;
      const draw = S.drawDynamic;
      S.drawDynamic = (enc, F, draws) => {
        const c = cur;
        cur = null;
        if (!c || !S.dyn.on || !qualifies(draws)) return draw(enc, F, draws);
        tick++;
        const check = !busy.has(c.key) && (!c.k || tick % cfg.again === 0);
        if (c.k && !c.k.plan?.mask && !check) {
          rested++;
          return;
        }
        draw(enc, F, draws);
        if (check) probe(enc, S, c.key);
      };
      S.dspeedDraw = S.drawDynamic;
    };
    wrap(S);
    E.modules.push({
      setSun() {
        wrap(E.shadows);
      },
    });
    g.run((enc) => {
      const cp = enc.beginComputePass();
      cp.setPipeline(pipe);
      cp.setBindGroup(0, bg);
      cp.dispatchWorkgroups(1, 1);
      cp.end();
    });
    r.toggle((v) => {
      on = v;
    });
    r.live(() => ({ maps: known.size, empty: [...known.values()].filter((k) => !k.occ.some(Boolean)).length, rested }));
    r.ok({ margin: cfg.margin });
  });
}
