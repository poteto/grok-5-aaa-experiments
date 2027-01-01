import '../../join-share/files.js';
//
import { FINISH_TABLE } from './finishes.js';
import { COMMON, SURF, BAKE, MIPS, BRDF } from './shaders.js';
export * from './zones.js';
export const FINISHES = FINISH_TABLE.map((f, id) => ({
  id,
  name: f.name,
  sizeMetres: [f.tile, f.tile],
  plateMetres: f.plate,
  notes: f.notes,
}));

const N = 1024,
  LEVELS = 11,
  NU = 5;
//
const SIM = {
  4: [[0.7, 0.69, 0.65, 0], [0.6, 0.53, 0.42, 0], 1.0, 0],
  5: [[0.9, 0.54, 0.16, 1], [0.8, 0.8, 0.8, 1], 1.0, 1],
  6: [[0.78, 0.79, 0.81, 1], [0.7, 0.7, 0.71, 0.8], 1.0, 1],
  15: [[0.014, 0.019, 0.052, 0.1], [0.5, 0.5, 0.52, 1], 0.5, 1],
};
const READS_C = new Set([4, 5, 6, 12, 13, 15]);

function fetchFields(baseUrl) {
  const p = fetch(new URL('./assets/fields.bin', baseUrl)).then(async (r) => {
    if (!r.ok) throw new Error('materials kit: missing assets/fields.bin');
    const b = await r.arrayBuffer(),
      h = new Uint8Array(b, 0, 2);
    return decode(
      h[0] === 0x1f && h[1] === 0x8b
        ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
        : b,
    );
  });
  p.catch(() => {});
  return p;
}
let early =
  typeof document !== 'undefined' && !globalThis.__joinShare?.has('kit') ? fetchFields(import.meta.url) : null; //

function decode(buf) {
  const dv = new DataView(buf);
  if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== 'MKF3')
    throw new Error('materials kit: assets/fields.bin is not MKF3');
  const jl = dv.getUint32(4, true),
    meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 16, jl)));
  const count = meta.planes.reduce((s, m) => s + m.S * m.S, 0) + meta.tilts.length;
  const data = new Uint16Array((count + 1) & ~1),
    src = new Uint8Array(buf);
  let o = 16 + jl,
    at = 0;
  const planes = meta.planes.map((m) => {
    const S = m.S,
      n = S * S,
      start = at;
    if (n) {
      const L = m.levels,
        tab = new Uint16Array(L + 1);
      for (let v = 0; v <= L; v++) tab[v] = Math.round((v * 65535) / L);
      const wide = m.w === 2,
        mask = wide ? 65535 : 255;
      let prev = new Int32Array(S),
        row = new Int32Array(S);
      for (let y = 0, i = 0; y < S; y++) {
        for (let x = 0; x < S; x++, i++) {
          const pr = x ? (y ? row[x - 1] + prev[x] - prev[x - 1] : row[x - 1]) : prev[0];
          const v = (pr + (wide ? src[o + i] | (src[o + n + i] << 8) : src[o + i])) & mask;
          row[x] = v;
          data[start + i] = tab[v];
        }
        const t = prev;
        prev = row;
        row = t;
      }
    }
    o += n * m.w;
    at += n;
    return [start, S, m.lo, m.hi];
  });
  const tilt = [at, 16, -0.05, 0.05];
  meta.tilts.forEach((v, i) => {
    data[at + i] = Math.round(Math.min(1, Math.max(0, v / 0.1 + 0.5)) * 65535);
  });
  return { data, planes, layers: meta.layers, tilt, atlas: meta.atlas };
}
function toHalf(v) {
  //
  if (v < 6.1e-5) return 0;
  const f = new Float32Array([v]);
  const b = new Uint32Array(f.buffer)[0];
  return (((b >> 23) - 112) << 10) | ((b >> 13) & 1023);
}

function brdfLut() {
  //
  const S = 32,
    K = 256,
    out = new Uint16Array(S * S * 4),
    H = [];
  for (let k = 0; k < K; k++) {
    let b = k;
    b = ((b << 16) | (b >>> 16)) >>> 0;
    b = (((b & 0x55555555) << 1) | ((b & 0xaaaaaaaa) >>> 1)) >>> 0;
    b = (((b & 0x33333333) << 2) | ((b & 0xcccccccc) >>> 2)) >>> 0;
    b = (((b & 0x0f0f0f0f) << 4) | ((b & 0xf0f0f0f0) >>> 4)) >>> 0;
    b = (((b & 0x00ff00ff) << 8) | ((b & 0xff00ff00) >>> 8)) >>> 0;
    H.push([k / K, b / 4294967296]);
  }
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const r = Math.max(j / (S - 1), 0.05),
        a = r * r,
        a2 = a * a,
        nv = Math.max(i / (S - 1), 0.02),
        vx = Math.sqrt(1 - nv * nv);
      let A = 0,
        B = 0;
      for (const [u1, u2] of H) {
        const ph = 2 * Math.PI * u1,
          ct = Math.sqrt((1 - u2) / (1 + (a2 - 1) * u2)),
          st = Math.sqrt(1 - ct * ct),
          hx = st * Math.cos(ph);
        const vh = vx * hx + nv * ct,
          lx = 2 * vh * hx - vx,
          ly = 2 * vh * st * Math.sin(ph),
          lz = 2 * vh * ct - nv;
        if (lz > 0 && vh > 0) {
          const vis =
            0.5 / (lz * Math.sqrt(a2 * (1 - nv * nv) + nv * nv) + nv * Math.sqrt(a2 * (1 - lz * lz) + lz * lz));
          const w = (vis * 4 * vh * lz) / ct,
            fc = (1 - vh) ** 5;
          A += (1 - fc) * w;
          B += fc * w;
        }
      }
      const o = (j * S + i) * 4;
      A /= K;
      B /= K;
      const E = Math.min(1, A + B);
      const sc = E / Math.max(A + B, 1e-6);
      out[o] = toHalf(A * sc);
      out[o + 1] = toHalf(B * sc);
      out[o + 2] = toHalf(E);
      out[o + 3] = toHalf(1);
    }
  return out;
}

//
//
//
//
export async function createKit(
  device,
  {
    group = 1,
    bindingBase = 0,
    seed = 1,
    baseUrl = import.meta.url,
    background = false,
    queued = false,
    lean = false,
  } = {},
) {
  const t0 = performance.now();
  const lent = String(baseUrl) === import.meta.url ? globalThis.__joinShare?.kit(device, seed, lean) : null;
  const fp = lent ? null : early && String(baseUrl) === import.meta.url ? early : fetchFields(baseUrl);
  early = null;
  const owned = [];
  const keep = (x) => (owned.push(x), x);
  if (lent) keep({ destroy: lent.release });
  const U = GPUTextureUsage,
    BU = GPUBufferUsage,
    C = GPUShaderStage.COMPUTE;
  const tA = lent
    ? lent.tex[0]
    : keep(
        device.createTexture({
          size: [N, N, 16],
          format: 'rgba8unorm',
          mipLevelCount: LEVELS,
          usage: U.STORAGE_BINDING | U.TEXTURE_BINDING,
          viewFormats: ['rgba8unorm-srgb'],
        }),
      );
  const tB = lent
    ? lent.tex[1]
    : keep(
        device.createTexture({
          size: [N, N, 16],
          format: 'rgba16float',
          mipLevelCount: LEVELS,
          usage: U.STORAGE_BINDING | U.TEXTURE_BINDING,
        }),
      );
  const tC = lent
    ? lent.tex[2]
    : keep(
        device.createTexture({
          size: [N, N, 16],
          format: 'rgba8unorm',
          mipLevelCount: LEVELS,
          usage: U.STORAGE_BINDING | U.TEXTURE_BINDING,
        }),
      );
  const tU = lent
    ? lent.tex[3]
    : keep(
        device.createTexture({
          size: [N, N, NU],
          format: 'rgba8unorm',
          mipLevelCount: LEVELS,
          usage: U.STORAGE_BINDING | U.TEXTURE_BINDING,
        }),
      );
  const sampler = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  let total = 0;
  const offs = [];
  for (let l = 0; l < LEVELS; l++) {
    offs.push(total);
    total += (N >> l) ** 2;
  }
  const E = (binding, x) => ({ binding, visibility: C, ...x });
  const un = (n) => E(n, { buffer: { type: 'uniform' } }),
    ro = (n) => E(n, { buffer: { type: 'read-only-storage' } }),
    rw = (n) => E(n, { buffer: { type: 'storage' } }),
    st = (n, format) => E(n, { storageTexture: { format } });
  const kern = (code, e, entries) => {
    const layout = device.createBindGroupLayout({ entries }),
      module = device.createShaderModule({ code, label: 'mk ' + e });
    const d = {
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      label: 'mk ' + e,
      compute: { module, entryPoint: e },
    };
    const explain = async (err) => {
      const bad = (await module.getCompilationInfo()).messages.filter((x) => x.type === 'error');
      throw new Error(
        'materials kit ' +
          e +
          ': ' +
          (bad.length
            ? bad
                .slice(0, 5)
                .map((x) => x.lineNum + ': ' + x.message)
                .join('; ')
            : err.message || err),
      );
    };
    let p;
    if (queued && !background) {
      device.pushErrorScope('validation');
      p = Promise.resolve(device.createComputePipeline(d));
      device
        .popErrorScope()
        .then((err) => err && explain(err))
        .catch((err) => console.error(err.message));
    } else p = device.createComputePipelineAsync(d).catch(explain);
    return { layout, p };
  };
  const kB = lent ? { p: Promise.resolve() } : kern(COMMON + BAKE, 'bake', [un(0), rw(1), ro(2), un(3)]);
  const kM = lent
    ? { p: Promise.resolve() }
    : kern(`const AUX = ${total * 3}u;\n` + MIPS, 'mip', [
        un(0),
        ro(1),
        rw(2),
        st(3, 'rgba8unorm'),
        st(4, 'rgba16float'),
        st(5, 'rgba8unorm'),
      ]);
  kB.p.catch(() => {});
  kM.p.catch(() => {});
  let mark;
  const submitted = new Promise((r) => (mark = r));
  const bake = async () => {
    const [pB, pM, F] = await Promise.all([kB.p, kM.p, fp]);
    const buf = (size, usage) => device.createBuffer({ size, usage });
    const gb = buf(N * N * 32, BU.STORAGE | BU.COPY_DST),
      wk = buf(total * 64, BU.STORAGE),
      fbuf = buf(F.data.byteLength, BU.STORAGE | BU.COPY_DST);
    device.queue.writeBuffer(fbuf, 0, F.data);
    const dummyB = device.createTexture({ size: [1, 1], format: 'rgba16float', usage: U.STORAGE_BINDING }).createView();
    const dummyC = device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: U.STORAGE_BINDING }).createView();
    //
    const UB = 256,
      ubData = new ArrayBuffer(UB * 320);
    let ubN = 0;
    const ub = buf(ubData.byteLength, BU.UNIFORM | BU.COPY_DST);
    const uni = (words, floats = [], at = 4) => {
      const o = ubN++ * UB;
      new Uint32Array(ubData, o, words.length).set(words);
      new Float32Array(ubData, o + at * 4, floats.length).set(floats);
      return { buffer: ub, offset: o, size: words.length ? 64 : 192 };
    };
    const lv = (t, L, l) =>
      t.createView({
        dimension: '2d',
        baseArrayLayer: L,
        arrayLayerCount: 1,
        baseMipLevel: l,
        mipLevelCount: 1,
        format: t.format,
      });
    const grp = (k, res) =>
      device.createBindGroup({
        layout: k.layout,
        entries: res.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
      });
    const table = (first) => {
      const t = [];
      for (let i = 0; i < 7; i++) t.push(...F.planes[i]);
      for (let i = 0; i < 4; i++) t.push(...((first != null && F.planes[first + i]) || [0, 0, 0, 0]));
      t.push(...F.tilt, 0, 0, 0, 0);
      return uni([], t, 0);
    };
    const base = table(null),
      cmds = [];
    let enc, pass;
    const open = () => {
      enc = device.createCommandEncoder();
      pass = enc.beginComputePass({ label: 'mk bake' });
    };
    const close = () => {
      pass.end();
      cmds.push(enc.finish());
    };
    const disp = (p, g, n) => {
      pass.setPipeline(p);
      pass.setBindGroup(0, g);
      const d = Math.ceil(n / 8);
      pass.dispatchWorkgroups(d, d);
    };
    const chain = (L, util, texel = 1, cav = 0) => {
      for (let l = 0; l < LEVELS; l++) {
        const u = uni([N >> l, offs[Math.max(l - 1, 0)], offs[l], util ? 1 : 0, 0, 0, cav, 0], [texel, 1]);
        disp(
          pM,
          grp(kM, [
            u,
            gb,
            wk,
            lv(util ? tU : tA, L, l),
            util ? dummyB : lv(tB, L, l),
            util || !cav ? dummyC : lv(tC, L, l),
          ]),
          N >> l,
        );
      }
    };
    open();
    for (let L = 0; L < 16; L++) {
      const f = FINISH_TABLE[L],
        s = SIM[L];
      disp(
        pB,
        grp(kB, [
          s ? uni([L, seed, 1, 0], [...s[0], ...s[1], s[2], s[3], f.tile / N, 0]) : uni([L, seed, 0, 0]),
          gb,
          fbuf,
          s ? table(F.layers[L]) : base,
        ]),
        N,
      );
      chain(L, false, f.tile / N, !lean || READS_C.has(L) ? 1 : 0);
      if (L % 4 === 3) {
        close();
        open();
      }
    }
    for (const [L, gen] of [
      [0, null],
      [1, 16],
      [2, 17],
      [4, 18],
    ]) {
      disp(pB, grp(kB, [uni(gen == null ? [0, seed, 3, 0] : [gen, seed, 2, 0]), gb, fbuf, base]), N);
      chain(L, true);
    }
    disp(pB, grp(kB, [uni([0, seed, 4, 0]), gb, fbuf, table(F.atlas)]), N);
    chain(3, true);
    close();
    device.queue.writeBuffer(ub, 0, ubData);
    device.queue.submit(cmds);
    mark();
    await device.queue.onSubmittedWorkDone();
    [gb, wk, ub, fbuf].forEach((b) => b.destroy());
  };
  const ready = lent ? Promise.resolve() : bake();
  ready.catch(() => {});
  if (!background && !lent) {
    if (queued) await Promise.race([submitted, ready]);
    else await ready;
  }
  const fd = new Float32Array(16 * 24);
  FINISH_TABLE.forEach((f, i) =>
    fd.set(
      [
        f.tile,
        f.kind,
        ...f.plate,
        ...f.sub,
        f.subRough,
        f.uv,
        f.chip,
        f.marks,
        f.aniso ?? 0,
        f.coat ?? 0,
        f.sheen ?? 0,
        f.f0 ?? 0.04,
        f.gain ?? 1,
        f.seam ?? 0.002,
        f.rough,
        f.lot ?? 0.06,
        f.vary,
        f.bow,
        0,
        0,
        0,
      ],
      i * 24,
    ),
  );
  const fb = keep(device.createBuffer({ size: fd.byteLength, usage: BU.STORAGE | BU.COPY_DST }));
  device.queue.writeBuffer(fb, 0, fd);
  const vis = GPUShaderStage.FRAGMENT | C;
  const ta = (b) => ({ binding: b, visibility: vis, texture: { viewDimension: '2d-array' } }),
    sa = (b) => ({ binding: b, visibility: vis, sampler: {} });
  let layoutEntries = [
    { binding: 0, visibility: vis, buffer: { type: 'read-only-storage' } },
    ta(1),
    ta(2),
    ta(3),
    ta(4),
    sa(5),
  ];
  const res = [
    { buffer: fb },
    tA.createView({ format: 'rgba8unorm-srgb', usage: U.TEXTURE_BINDING }),
    tB.createView(),
    tC.createView(),
    tU.createView(),
    sampler,
  ];
  if (!lean) {
    const lutT = keep(
      device.createTexture({ size: [32, 32], format: 'rgba16float', usage: U.TEXTURE_BINDING | U.COPY_DST }),
    );
    device.queue.writeTexture({ texture: lutT }, brdfLut(), { bytesPerRow: 256 }, [32, 32]);
    layoutEntries.push({ binding: 6, visibility: vis, texture: {} }, sa(7));
    res.push(lutT.createView(), device.createSampler({ magFilter: 'linear', minFilter: 'linear' }));
  }
  layoutEntries = layoutEntries.map((e) => ({ ...e, binding: e.binding + bindingBase }));
  const bindGroupLayout = device.createBindGroupLayout({ entries: layoutEntries });
  const bindEntries = res.map((resource, binding) => ({ binding: binding + bindingBase, resource }));
  const bindGroup = device.createBindGroup({ layout: bindGroupLayout, entries: bindEntries });
  const at = (t) =>
    t.replaceAll('MKG', String(group)).replace(/@binding\((\d+)\)/g, (_, b) => `@binding(${+b + bindingBase})`);
  const surfaceWgsl = at(COMMON + SURF);
  return {
    ready,
    surfaceWgsl,
    wgsl: lean ? surfaceWgsl : at(COMMON + BRDF + SURF),
    layoutEntries,
    bindEntries,
    bindGroupLayout,
    bindGroup,
    finishData: fd,
    textures: { albedoMetal: tA, slopeRoughHeight: tB, anisoCavityAux: tC, utility: tU },
    usedFields: true,
    loadMs: performance.now() - t0,
    gpuBytes: Math.round(total * (16 * 16 + NU * 4)),
    dispose() {
      owned.forEach((o) => o.destroy());
    },
  };
}
