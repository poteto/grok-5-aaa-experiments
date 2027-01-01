const COPY = (PAGE, BORDER, PER) => /* wgsl */ `
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> jobs: array<vec4u>;
@group(0) @binding(3) var<storage, read_write> field: array<u32>;
@group(0) @binding(4) var<uniform> U: vec4u;
const PAGE = ${PAGE}u; const BORDER = ${BORDER}u; const TILE = ${PAGE + 2 * BORDER}u;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let J = jobs[U.x + g.z];
  let s = vec2i(vec2u(g.z % ${PER}u, g.z / ${PER}u) * TILE + BORDER + g.xy);
  let A = textureLoad(a, s, 0); let B = textureLoad(b, s, 0);
  let x = J.x * PAGE + g.x; let y = (J.y - U.z) * PAGE + g.y;
  field[U.w + y * U.y * PAGE + x] = pack2x16float(vec2f(clamp(B.x, -40.0, 40.0) * 0.001, dot(A.rgb, vec3f(0.2126, 0.7152, 0.0722))));
}`;

export async function link(dev, S, faces) {
  const P = S.pipes,
    A = S.atlas,
    cfg = S.plan?.cfg;
  if (!P?.gens || !P.genL || !S.chartB || !S.factB || !S.edgeB || !S.indexB || !S.matG || !cfg || !faces.length)
    return null;
  const L = cfg.LEVELS - 1,
    PAGE = cfg.PAGE,
    TILE = PAGE + 2 * cfg.BORDER,
    span = PAGE << L,
    PER = 8,
    BATCH = 32;
  const want = new Set(faces.map((f) => f.chart.gid));
  const pages = [];
  for (let y = 0; y < A.th; y++)
    for (let x = 0; x < A.tw; x++) {
      const k = y * A.tw + x;
      let hit = false;
      for (let i = A.index[k]; i < A.index[k + 1] && !hit; i++) hit = want.has(A.index[i]);
      if (hit && P.gens[S.plan.groups[A.rowMat[y]]?.detail]) pages.push([x, y, A.rowMat[y]]);
    }
  if (!pages.length) return null;
  const y0 = pages[0][1],
    y1 = pages[pages.length - 1][1] + 1,
    W = A.tw * PAGE,
    H = (y1 - y0) * PAGE;
  if (W * H * 4 > 64e6) return null;
  pages.sort((p, q) => p[2] - q[2]);
  const batches = [];
  for (let i = 0; i < pages.length;) {
    let j = i;
    while (j < pages.length && j - i < BATCH && pages[j][2] === pages[i][2]) j++;
    batches.push([i, j - i, pages[i][2]]);
    i = j;
  }
  const copy = await dev.createComputePipelineAsync({
    label: 'interior.relief.link',
    layout: 'auto',
    compute: { module: dev.createShaderModule({ code: COPY(PAGE, cfg.BORDER, PER) }), entryPoint: 'main' },
  });
  const tmp = [],
    own = (x) => (tmp.push(x), x);
  const buf = (data, usage) => {
    const b = own(dev.createBuffer({ size: data.byteLength, usage: usage | 8 }));
    dev.queue.writeBuffer(b, 0, data);
    return b;
  };
  const jobs = buf(Uint32Array.from(pages.flatMap(([x, y]) => [x, y, L, 0])), 128);
  const gu = new Float32Array(batches.length * 64),
    cu = new Uint32Array(batches.length * 64);
  batches.forEach(([i], k) => {
    gu.set([PER, PER, i, 0], k * 64);
    cu.set([i, A.tw, y0, 0], k * 64);
  });
  const gB = buf(gu, 64),
    cB = buf(cu, 64);
  const [ta, tb] = [0, 1].map(() =>
    own(
      dev.createTexture({ size: [PER * TILE, (BATCH / PER) * TILE], format: 'rgba16float', usage: 4 | 8 }),
    ).createView(),
  );
  const field = dev.createBuffer({ size: W * H * 4, usage: 128 | 4, label: 'relief.field' });
  const bg = (layout, list) =>
    dev.createBindGroup({ layout, entries: list.map((resource, binding) => ({ binding, resource })) });
  const enc = dev.createCommandEncoder({ label: 'interior.relief.link' }),
    pass = enc.beginComputePass();
  batches.forEach(([, n, m], k) => {
    pass.setPipeline(P.gens[S.plan.groups[m].detail]);
    pass.setBindGroup(
      0,
      bg(P.genL, [
        { buffer: S.chartB },
        { buffer: jobs },
        { buffer: S.indexB },
        { buffer: gB, offset: k * 256, size: 128 },
        ta,
        tb,
        { buffer: S.factB },
        { buffer: S.edgeB },
      ]),
    );
    pass.setBindGroup(1, S.matG[m]);
    pass.dispatchWorkgroups(TILE / 8, TILE / 8, n);
    pass.setPipeline(copy);
    pass.setBindGroup(
      0,
      bg(copy.getBindGroupLayout(0), [
        ta,
        tb,
        { buffer: jobs },
        { buffer: field },
        { buffer: cB, offset: k * 256, size: 16 },
      ]),
    );
    pass.dispatchWorkgroups(PAGE / 8, PAGE / 8, n);
  });
  pass.end();
  dev.queue.submit([enc.finish()]);
  dev.queue.onSubmittedWorkDone().then(() => tmp.forEach((x) => x.destroy()));
  const sx = cfg.T0 * cfg.AX * (1 << L),
    sy = cfg.T0 * (1 << L);
  const map = (f) => {
    const c = f.chart,
      at = (u, v) => [
        c.px / (1 << L) + ((u - c.uv0[0]) * c.su) / sx - 0.5,
        c.py / (1 << L) - y0 * PAGE + ((v - c.uv0[1]) * c.sv) / sy - 0.5,
      ];
    const ax = [(f.uvX[0] * c.su) / sx, (f.uvX[1] * c.sv) / sy],
      ay = [(f.uvY[0] * c.su) / sx, (f.uvY[1] * c.sv) / sy];
    return { o: at(f.uv0[0], f.uv0[1]), ax, ay };
  };
  return { field, W, H, map, pages: pages.length, span };
}
