import { DETAIL_WGSL } from './detail.js';
import { FINE } from './layers.js';
import { CAL } from './cal.js';
import { softenFolds } from './folds.js';
import { coarseHeight, addCoarse } from './height.js';

export const CHAIN = 65536 + 16384 + 4096 + 1024 + 256 + 64;
export const BLOCK = 256,
  APRON = 8,
  SIDE = BLOCK + 2 * APRON;
const MAXJ = 256;

const GEN =
  DETAIL_WGSL +
  `
//
struct Job { a: vec4i, b: vec4i };
@group(0) @binding(0) var<storage, read> jobs: array<Job>;
@group(0) @binding(6) var<storage, read_write> scr: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> outb: array<u32>;
const SIDE = ${SIDE}; const AP = ${APRON};

@compute @workgroup_size(8, 8) fn gen(@builtin(global_invocation_id) g: vec3u) {
  let J = jobs[g.z];
  if (i32(g.x) >= J.b.x + 2 * AP || i32(g.y) >= J.b.y + 2 * AP) { return; }
  let part = u32(J.a.w); let tile = lays[part].tile; let tx = tile / f32(J.a.z);
  let q = vec2f(J.a.xy + vec2i(g.xy) - AP) + 0.5;
  let d = detail(q * tx + tile * 4.0, tx, part);
  scr[(g.z * u32(SIDE) + g.y) * u32(SIDE) + g.x] = vec4f(d.height, d.color.x, d.color.y, d.variance);
}
fn SC(z: u32, x: i32, y: i32) -> vec4f { return scr[(z * u32(SIDE) + u32(y)) * u32(SIDE) + u32(x)]; }

@compute @workgroup_size(8, 8) fn pack(@builtin(global_invocation_id) g: vec3u) {
  let J = jobs[g.z];
  if (i32(g.x) >= J.b.x || i32(g.y) >= J.b.y) { return; }
  LY = lays[J.a.w];
  let x = i32(g.x) + AP; let y = i32(g.y) + AP;
  let tx = LY.tile / f32(J.a.z);
  let c = SC(g.z, x, y);
  var gx = (SC(g.z, x + 1, y).x - SC(g.z, x - 1, y).x) / (2.0 * tx);
  var gy = (SC(g.z, x, y + 1).x - SC(g.z, x, y - 1).x) / (2.0 * tx);
  //
  let sp = LY.cal3.x / tx;
  if (sp > 1.0) {
    let s = clamp(i32(round(sp)), 1, 4); let h = max(s / 2, 1);
    var a = vec2f(0.0);
    for (var k = -1; k <= 1; k++) {
      let wt = select(0.25, 0.5, k == 0); let o = k * h;
      a += wt * vec2f(SC(g.z, x + s, y + o).x - SC(g.z, x - s, y + o).x, SC(g.z, x + o, y + s).x - SC(g.z, x + o, y - s).x);
    }
    a /= 2.0 * f32(s) * tx;
    let m = clamp(sp - 1.0, 0.0, 1.0);
    gx = mix(gx, a.x, m); gy = mix(gy, a.y, m);
  }
  //
  let r = clamp(i32(round(LY.cal2.x / tx)), 1, AP);
  var m = 0.0; var occ = 0.0;
  for (var k = 0; k < 8; k++) {
    let an = f32(k) * 0.785398 + 0.39; let dv = vec2f(cos(an), sin(an));
    let a = vec2i(round(dv * f32(r))); let b = vec2i(round(dv * f32(max(r / 2, 1))));
    let ha = SC(g.z, x + a.x, y + a.y).x; let hb = SC(g.z, x + b.x, y + b.y).x;
    m += ha;
    let t = max(max((ha - c.x) / (f32(r) * tx), (hb - c.x) / (f32(max(r / 2, 1)) * tx)), 0.0);
    occ += t * t / (1.0 + t * t);
  }
  m /= 8.0; occ /= 8.0;
  let cav = clamp((c.x - m) / (LY.cal2.x * 0.5), -1.5, 1.5) * 0.5 - (occ - 0.2);
  let uv = (vec2f(J.a.xy + vec2i(g.xy)) + 0.5) / f32(J.a.z);
  let B = baseC(uv);
  var gs = (B.xy - 0.5) * 5.0 * LY.keep + vec2f(gx, gy) * LY.cal.x;
  gs = gs / (1.0 + 0.12 * dot(gs, gs)) * 1.08;
  let op = 0.5 + (B.z - 0.5) * LY.cal2.z + (c.y + cav * 0.25 - LY.cal.z) * LY.cal.y;
  let mk = 0.5 + (c.z - LY.cal.w) * LY.cal2.y;
  let o = vec4f(clamp(gs / 5.0 + 0.5, vec2f(0.0), vec2f(1.0)), clamp(op, 0.0, 1.0), clamp(mk, 0.0, 1.0));
  if (J.b.w < 0) {
    //
    let i = u32(J.b.z + (i32(g.y) * -J.b.w + i32(g.x)) * 2);
    outb[i] = pack2x16float(vec2f(abs(gx) + abs(gy), c.y + cav * 0.25));
    outb[i + 1u] = pack2x16float(vec2f(c.z, occ));
    return;
  }
  outb[J.b.z + i32(g.y) * J.b.w + i32(g.x)] = pack4x8unorm(o);
}
//
@compute @workgroup_size(8, 8) fn height(@builtin(global_invocation_id) g: vec3u) {
  let J = jobs[g.z];
  if (i32(g.x) >= J.b.x || i32(g.y) >= J.b.y) { return; }
  outb[J.b.z + i32(g.y) * J.b.w + i32(g.x)] = bitcast<u32>(SC(g.z, i32(g.x) + AP, i32(g.y) + AP).x * lays[J.a.w].cal.x);
}
//
var<workgroup> wg: array<vec4f, 256>;
@compute @workgroup_size(16, 16) fn chain(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  let J = jobs[w.z];
  //
  var src = u32(J.b.z); var n = 256u; var dst = src + n * n;
  let q = w.xy * 16u + l.xy;
  var v = 0.25 * (unpack4x8unorm(outb[src + q.y * 2u * n + q.x * 2u]) + unpack4x8unorm(outb[src + q.y * 2u * n + q.x * 2u + 1u]) + unpack4x8unorm(outb[src + (q.y * 2u + 1u) * n + q.x * 2u]) + unpack4x8unorm(outb[src + (q.y * 2u + 1u) * n + q.x * 2u + 1u]));
  outb[dst + q.y * 128u + q.x] = pack4x8unorm(v);
  var sz = 16u; n = 128u;
  for (var k = 0u; k < 4u; k++) {
    wg[l.y * 16u + l.x] = v;
    workgroupBarrier();
    src = dst; dst = src + n * n; n /= 2u; sz /= 2u;
    var nv = vec4f(0.0);
    if (l.x < sz && l.y < sz) {
      let a = l.y * 32u + l.x * 2u;
      nv = 0.25 * (wg[a] + wg[a + 1u] + wg[a + 16u] + wg[a + 17u]);
      let o = w.xy * sz + l.xy;
      outb[dst + o.y * n + o.x] = pack4x8unorm(nv);
    }
    workgroupBarrier();
    v = nv;
  }
}
`;

function boxBlur(src, n, r) {
  const m = n - 1,
    a = Float32Array.from(src),
    b = new Float32Array(n * n),
    inv = 1 / (2 * r + 1);
  for (let k = 0; k < 2; k++) {
    for (let y = 0; y < n; y++) {
      const o = y * n;
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[o + (x & m)];
      for (let x = 0; x < n; x++) {
        b[x * n + y] = s * inv;
        s += a[o + ((x + r + 1) & m)] - a[o + ((x - r) & m)];
      }
    }
    a.set(b);
  }
  return a;
}

export async function fetchLayout() {
  const r = await fetch(new URL('../../../assets/finetex/layout.bin', import.meta.url));
  if (!r.ok) throw new Error('finetex layout: ' + r.status);
  const b = await r.arrayBuffer(),
    u = new Uint8Array(b, 0, 2);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return b;
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

let ahead = null;
function compileGen(device) {
  const mod = device.createShaderModule({ code: GEN, label: 'finetex.gen' });
  mod.getCompilationInfo().then((i) => {
    for (const m of i.messages)
      if (m.type === 'error') console.error('finetex WGSL', m.lineNum, m.message, GEN.split('\n')[m.lineNum - 1]);
  });
  const C = GPUShaderStage.COMPUTE,
    st = (binding, type) => ({ binding, visibility: C, buffer: { type } }),
    tx = (binding) => ({ binding, visibility: C, texture: { viewDimension: '2d-array' } });
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: { type: 'read-only-storage', hasDynamicOffset: true } },
      st(1, 'read-only-storage'),
      tx(2),
      st(3, 'read-only-storage'),
      tx(4),
      { binding: 5, visibility: C, sampler: {} },
      st(6, 'storage'),
      st(7, 'storage'),
    ],
  });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const ready = Promise.all(
    ['gen', 'pack', 'chain'].map((e) =>
      device.createComputePipelineAsync({ label: 'finetex.' + e, layout, compute: { module: mod, entryPoint: e } }),
    ),
  );
  return { device, mod, bgl, layout, ready };
}
export function compileAhead(device) {
  if (ahead?.device === device) return;
  ahead = compileGen(device);
  ahead.ready.catch(() => {});
}

export function createBaker(device, LAYERS, raw, base, geoData) {
  const NL = LAYERS.length,
    N = 256,
    A = N * N;
  const TU = GPUTextureUsage,
    smp = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    });
  const mk = (size, n, label, extra = 0) =>
    device.createTexture({
      label,
      size: [size, size, n],
      format: 'rgba8unorm',
      usage: TU.TEXTURE_BINDING | TU.COPY_DST | extra,
    });
  const layT = mk(N, NL, 'finetex.layout'),
    baseT = mk(N, NL, 'finetex.base');
  device.queue.writeTexture({ texture: baseT }, base, { bytesPerRow: N * 4, rowsPerImage: N }, [N, N, NL]);
  const img = new Uint8Array(A * 4),
    H = new Float32Array(A),
    hist = new Uint32Array(256);
  geoData = softenFolds(geoData, FINE);
  const G32 = new Uint32Array(geoData),
    G8 = new Uint8Array(geoData);
  const LS = 20,
    table = new ArrayBuffer(NL * LS * 4),
    F = new Float32Array(table),
    I = new Int32Array(table);
  const trim = (l, c) => {
    const f = FINE[l];
    return [c[0] * (f.gain ?? 1), c[1] * (f.ogain ?? 1), c[2], c[3], c[4]];
  };
  for (let l = 0; l < NL; l++) {
    const f = FINE[l],
      ho = l * 2 * A;
    hist.fill(0);
    for (let i = 0; i < A; i++) hist[raw[ho + i]]++;
    let acc = 0,
      lo = 0,
      hi = 255;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc < A * 0.02) lo = v;
      if (acc < A * 0.98) hi = Math.min(255, v + 1);
    }
    for (let i = 0; i < A; i++) H[i] = Math.min(1, Math.max(0, (raw[ho + i] - lo) / Math.max(1, hi - lo)));
    let sm = boxBlur(H, N, f.per > 16 ? 2 : 1);
    const br = boxBlur(H, N, Math.max(3, Math.round(f.per * 0.6)));
    const gb = G32[4 + l * 4];
    if (gb) {
      const fo = G32[3] * 4 + G32[5 + l * 4] * A;
      sm = new Float32Array(A);
      for (let i = 0; i < A; i++) sm[i] = G8[fo + i] / 255;
    }
    for (let i = 0; i < A; i++) {
      img[i * 4] = H[i] * 255;
      img[i * 4 + 1] = sm[i] * 255;
      img[i * 4 + 2] = br[i] * 255;
      img[i * 4 + 3] = raw[ho + A + i];
    }
    device.queue.writeTexture({ texture: layT, origin: [0, 0, l] }, img, { bytesPerRow: N * 4 }, [N, N, 1]);
    const rib = gb ? gb - 1 : 0;
    const tile = LAYERS[l][1],
      o = l * LS,
      c = trim(l, CAL[l] || [1, 1, 0, 0, 1]);
    F.set([tile, f.per, f.n, f.keep, f.amp], o);
    I[o + 5] = f.kind <= 2 && !gb ? 7 : f.kind;
    I[o + 6] = Math.max(rib, 0);
    I[o + 7] = l;
    F.set([c[0], c[1], c[2], c[3]], o + 8);
    const pitch = (f.kind <= 2 ? f.per / f.n / 256 : 1 / f.n) * tile;
    F.set([pitch * (f.cav || 0.6), c[4], f.open, f.style || 0], o + 12);
    F.set([(f.span || 0) * pitch, 0, f.live ? 1 : 0, 0], o + 16);
  }
  const BU = GPUBufferUsage;
  const geoB = device.createBuffer({ label: 'finetex.geo', size: G32[3] * 4, usage: BU.STORAGE | BU.COPY_DST });
  device.queue.writeBuffer(geoB, 0, geoData, 0, G32[3] * 4);
  const lb = device.createBuffer({ size: table.byteLength, usage: BU.STORAGE | BU.COPY_DST });
  device.queue.writeBuffer(lb, 0, table);
  const BATCH = 16;
  const jb = device.createBuffer({ size: MAXJ * 32 * 8, usage: BU.STORAGE | BU.COPY_DST });
  const scr = device.createBuffer({ size: SIDE * SIDE * 16 * BATCH, usage: BU.STORAGE });
  const { mod, bgl, layout, ready } = ahead?.device === device ? ahead : compileGen(device);
  ahead = null;
  let pipes = null;
  ready.then(
    (p) => (pipes = p),
    (e) => console.error('finetex', e),
  );
  const views = [
    layT.createView({ dimension: '2d-array' }),
    { buffer: geoB },
    baseT.createView({ dimension: '2d-array' }),
  ];
  const groups = new Map();
  const group = (out) => {
    let g = groups.get(out);
    if (!g)
      groups.set(
        out,
        (g = device.createBindGroup({
          layout: bgl,
          entries: [
            { binding: 0, resource: { buffer: jb, size: BATCH * 32 } },
            { binding: 1, resource: { buffer: lb } },
            ...views.map((resource, i) => ({ binding: 2 + i, resource })),
            { binding: 5, resource: smp },
            { binding: 6, resource: { buffer: scr } },
            { binding: 7, resource: { buffer: out } },
          ],
        })),
      );
    return g;
  };
  const JB = new Int32Array(MAXJ * 8 * 8);
  let used = 0,
    hp = null,
    gone = false;
  const api = {
    ready,
    BATCH,
    get ok() {
      return !!pipes;
    },
    setCal(l, c) {
      c = trim(l, c);
      F.set(c.slice(0, 4), l * LS + 8);
      F[l * LS + 13] = c[4];
      device.queue.writeBuffer(lb, 0, table);
    },
    room: () => (JB.length / 8 - used) / 16,
    reset() {
      used = 0;
    },
    bake(enc, jobs, out, chain = false) {
      const g = group(out);
      const pass = enc.beginComputePass({ label: 'finetex.bake' });
      for (let s = 0; s < jobs.length; s += BATCH) {
        const n = Math.min(BATCH, jobs.length - s);
        let W = 0,
          Hh = 0;
        for (let k = 0; k < n; k++) {
          const j = jobs[s + k];
          JB.set([j.x, j.y, j.res, j.part, j.w, j.h, j.off, j.stride], (used + k) * 8);
          W = Math.max(W, j.w);
          Hh = Math.max(Hh, j.h);
        }
        device.queue.writeBuffer(jb, used * 32, JB, used * 8, n * 8);
        pass.setBindGroup(0, g, [used * 32]);
        pass.setPipeline(pipes[0]);
        pass.dispatchWorkgroups(Math.ceil((W + 2 * APRON) / 8), Math.ceil((Hh + 2 * APRON) / 8), n);
        pass.setPipeline(pipes[1]);
        pass.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(Hh / 8), n);
        if (chain) {
          pass.setPipeline(pipes[2]);
          pass.dispatchWorkgroups(8, 8, n);
        }
        used += 16;
      }
      pass.end();
    },
    async bakeHeight(part, res) {
      res = Math.round(res);
      if (!Number.isInteger(part) || part < 0 || part >= NL || !(res >= 1 && res <= 4096))
        throw new Error(`bakeHeight: bad layer ${part} or size ${res}`);
      const [gen] = await ready;
      if (gone) throw new Error('bakeHeight: baker disposed');
      hp ||= device.createComputePipelineAsync({
        label: 'finetex.height',
        layout,
        compute: { module: mod, entryPoint: 'height' },
      });
      const pipe = await hp,
        size = res * res * 4,
        side = Math.ceil(res / BLOCK),
        total = side * side,
        nb = Math.ceil(total / BATCH);
      const J = new Int32Array(nb * BATCH * 8);
      for (let b = 0; b < total; b++) {
        const x = (b % side) * BLOCK,
          y = Math.floor(b / side) * BLOCK;
        J.set([x, y, res, part, Math.min(BLOCK, res - x), Math.min(BLOCK, res - y), y * res + x, res], b * 8);
      }
      const jobsH = device.createBuffer({ size: J.byteLength, usage: BU.STORAGE | BU.COPY_DST });
      device.queue.writeBuffer(jobsH, 0, J);
      const scrH = device.createBuffer({ size: SIDE * SIDE * 16 * Math.min(BATCH, total), usage: BU.STORAGE });
      const ob = device.createBuffer({ size, usage: BU.STORAGE | BU.COPY_SRC }),
        rb = device.createBuffer({ size, usage: BU.MAP_READ | BU.COPY_DST });
      try {
        const g = device.createBindGroup({
          layout: bgl,
          entries: [
            { binding: 0, resource: { buffer: jobsH, size: BATCH * 32 } },
            { binding: 1, resource: { buffer: lb } },
            ...views.map((resource, i) => ({ binding: 2 + i, resource })),
            { binding: 5, resource: smp },
            { binding: 6, resource: { buffer: scrH } },
            { binding: 7, resource: { buffer: ob } },
          ],
        });
        const w = Math.min(BLOCK, res);
        for (let b = 0; b < nb; b++) {
          const n = Math.min(BATCH, total - b * BATCH),
            enc = device.createCommandEncoder(),
            pass = enc.beginComputePass({ label: 'finetex.height' });
          pass.setBindGroup(0, g, [b * BATCH * 32]);
          pass.setPipeline(gen);
          pass.dispatchWorkgroups(Math.ceil((w + 2 * APRON) / 8), Math.ceil((w + 2 * APRON) / 8), n);
          pass.setPipeline(pipe);
          pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(w / 8), n);
          pass.end();
          if (b === nb - 1) enc.copyBufferToBuffer(ob, 0, rb, 0, size);
          device.queue.submit([enc.finish()]);
        }
        await rb.mapAsync(GPUMapMode.READ);
        const out = new Float32Array(rb.getMappedRange().slice(0));
        return addCoarse(out, res, coarseHeight(raw, base, part, LAYERS[part][1]), FINE[part].keep);
      } finally {
        for (const b of [jobsH, scrH, ob, rb]) b.destroy();
      }
    },
    forget(out) {
      groups.delete(out);
    },
    dispose() {
      gone = true;
      for (const t of [layT, geoB, baseT, lb, jb, scr]) t.destroy();
    },
  };
  return api;
}
