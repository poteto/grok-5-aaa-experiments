const KNOBS = {
  gain: 'gain',
  sat: 'sat',
  trans: 'trans',
  sss: 'sss',
  gloss: 'coat',
  fire: 'fireWrap',
  glint: 'glint',
  bump: 'bump',
};
const INFO = {
  clear: [
    { c: [-0.5482, 0.8, -3.6079], r: 0.12, k: 0.7, g: 'ledge-right' },
    { c: [-0.6624, 0.8, -3.8414], r: 0.11, k: 0.7, g: 'ledge-right' },
    { c: [-1.1113, 0.83, -2.2725], r: 0.15, k: 0.8, g: 'greens' },
    { c: [-1.0251, 0.83, -2.5598], r: 0.125, k: 0.6, g: 'greens' },
    { c: [-1.0428, 0.83, -2.039], r: 0.12, k: 0, g: 'greens' },
    { c: [-1.218, 0.83, -1.9876], r: 0.03, k: 0, g: 'greens' },
    { c: [-1.2314, 0.83, -2.3667], r: 0.02, k: 0, g: 'greens' },
    { c: [-0.9146, 0.83, -2.6124], r: 0.02, k: 0, g: 'greens' },
    { c: [-1.2306, 0.83, -2.6358], r: 0.0608, k: 0.4, g: 'greens' },
    { c: [-1.2359, 0.83, -2.4871], r: 0.048, k: 0.4, g: 'greens' },
    { c: [-0.8559, 0.83, -2.6608], r: 0.0528, k: 0.4, g: 'greens' },
    { c: [-0.8108, 0.83, -2.495], r: 0.1, k: 0.3, g: 'greens' },
    { c: [-1.1135, 0.83, -1.9982], r: 0.1, k: 0.5, g: 'greens' },
    { c: [-1.9968, 0.8, -2.6756], r: 0.13, k: 0.8, g: 'return' },
    { c: [-2.1976, 0.8, -2.6016], r: 0.08, k: 0, g: 'return' },
    { c: [-2.1801, 0.8, -2.5229], r: 0.03, k: 0, g: 'return' },
    { c: [-2.1049, 0.8, -2.5426], r: 0.02, k: 0, g: 'return' },
    { c: [-1.8981, 0.8, -2.4702], r: 0.02, k: 0, g: 'return' },
    { c: [-2.1395, 0.8, -2.5763], r: 0.02, k: 0, g: 'return' },
    { c: [-1.9928, 0.8, -2.4179], r: 0.09, k: 0.5, g: 'return' },
    { c: [-2.129, 0.8, -2.7897], r: 0.05, k: 0.3, g: 'return' },
    { c: [-0.8416, 0.83, -3.0841], r: 0.03, k: 0, g: 'reach' },
    { c: [-0.9449, 0.83, -3.1059], r: 0.0462, k: 0.3, g: 'reach' },
    { c: [-0.8917, 0.83, -2.9733], r: 0.049, k: 0.3, g: 'reach' },
    { c: [-0.7831, 0.83, -3.075], r: 0.06, k: 0.3, g: 'reach' },
    { c: [-1.1175, 0.83, -2.9914], r: 0.042, k: 0.3, g: 'reach' },
  ],
  hide: ['ledge-left'],
  cheap: [],
};
export async function world(S) {
  const o = S.opts && S.opts.props;
  if (o === 0 || o === false || o === '0') return;
  const O = o && typeof o === 'object' ? o : {};
  const fastBoot = !!(S.stall2 && S.stall2.fastBoot);
  const drop = new Set([...(O.cheap ? INFO.cheap || [] : []), ...(O.drop || [])]);
  const discs = (INFO.clear || []).filter((c) => !drop.has(c.g));
  const loose = S.stall2 && S.stall2.data && S.stall2.data.H && S.stall2.data.H.loose;
  const clear = loose
    ? loose
        .filter((q) =>
          discs.some(
            (c) =>
              Math.abs(q.p[1] - c.c[1]) <= 0.15 &&
              Math.hypot(q.p[0] - c.c[0], q.p[2] - c.c[2]) <= c.r + (c.k || 0) * Math.min(q.r || 0, 0.15) + 0.0005,
          ),
        )
        .map((q) => ({ c: q.p, r: 0.002 }))
    : discs.map((c) => ({ c: c.c, r: c.r }));
  let url = new URL('./props/props.bin', import.meta.url);
  if (drop.size) url = await without(url, drop);
  let code = (await import('./props/surf.js')).default;
  const set = (k, f) => {
    code = code.replace(
      new RegExp(`const pp_${k}: f32 = ([0-9.]+);`),
      (_, v) => `const pp_${k}: f32 = ${Math.max(0, f(+v)).toFixed(4)};`,
    );
  };
  for (const k in KNOBS) if (typeof O[k] === 'number') set(KNOBS[k], (v) => v * O[k]);
  if (O.lite || (O.cheap && (INFO.cheap || []).length)) set('lite', () => 1);
  let bufP = null;
  const getBuf = () =>
    (bufP ||= fetch(new URL('./props/tex.bin', import.meta.url)).then((r) => {
      if (!r.ok) throw new Error('missing tex.bin');
      return r.arrayBuffer();
    }));
  if (!fastBoot) getBuf().catch(() => {});
  S.stall2Props = {
    url,
    bootUrl: fastBoot && !drop.size ? new URL('../snap/props-boot.bin', import.meta.url) : null,
    cutoutUrl: fastBoot ? new URL('../snap/cutout-alpha.bin', import.meta.url) : null,
    wgsl: code,
    hide: (INFO.hide || []).filter((h) => !drop.has(h)),
    ...(clear.length ? { clear } : {}),
    textures: async (d, copy) => {
      const b = await getBuf();
      bufP = null;
      return textures(d, b, copy === true);
    },
    fetchAhead: () => {
      getBuf().catch(() => {});
    },
  };
  if (!(S.opts && S.opts.fine === 0))
    try {
      (await import('./fine/produce/index.js')).install(S);
    } catch (e) {
      console.warn('fine produce off: ' + e.message);
    }
}

async function without(url, drop) {
  let b = await (await fetch(url)).arrayBuffer();
  const h = new Uint8Array(b, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b)
    b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const u8 = new Uint8Array(b),
    hl = new DataView(b).getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)));
  for (const c of H.chunks) if (drop.has(c.spot)) c.ni = 0;
  H.maps = (H.maps || []).filter((m) => !drop.has(m.id));
  const nh = new TextEncoder().encode(JSON.stringify(H)),
    out = new Uint8Array(4 + nh.length + u8.length - 4 - hl);
  new DataView(out.buffer).setUint32(0, nh.length, true);
  out.set(nh, 4);
  out.set(u8.subarray(4 + hl), 4 + nh.length);
  return URL.createObjectURL(new Blob([out]));
}

async function decode(bytes, n) {
  const bm = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const cv = new OffscreenCanvas(n, n),
    g = cv.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bm, 0, 0, n, n);
  bm.close();
  return g.getImageData(0, 0, n, n).data;
}

const MIP = `
@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return O(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y));
}
@fragment fn fs(i: O) -> @location(0) vec4f { return textureSampleLevel(t, s, i.uv, 0.0); }
`;

async function textures(d, buf, copy) {
  const hl = new DataView(buf).getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))),
    base = 4 + hl;
  if (!H.layers) return {};
  const { N, GUT } = H,
    INN = N - 2 * GUT,
    levels = Math.log2(N) + 1;
  const mk = (format, n) =>
    d.createTexture({
      size: [N, N, n],
      mipLevelCount: levels,
      format,
      usage: 2 | 4 | 16 | (copy && format === 'rgba8unorm' && n > 1 ? 1 : 0),
    });
  const C = mk('rgba8unorm-srgb', H.layers),
    D = mk('rgba8unorm', H.layers * 2);
  const put = (t, l, a) =>
    d.queue.writeTexture({ texture: t, origin: [0, 0, l] }, a, { bytesPerRow: N * 4 }, [N, N, 1]);
  const a = new Uint8Array(N * N * 4),
    a32 = new Uint32Array(a.buffer);
  await Promise.all(
    H.texs.map(async (T) => {
      const n = T.split ? 2 * INN : N;
      const imgs = await Promise.all(T.imgs.map((im) => decode(new Uint8Array(buf, base + im.off, im.len), n)));
      const src = T.cst.map((c) => [null, c]);
      T.imgs.forEach((im, k) => im.ch.forEach((c, j) => (src[c] = [imgs[k], j])));
      const fill = (ch, ox, oy) => {
        const ix = (i) => (T.tile ? ((i % n) + n) % n : i < 0 ? 0 : i >= n ? n - 1 : i);
        let k0 = 0,
          own = 0;
        const G = [];
        ch.forEach((c, i) => {
          if (c < 0) {
            k0 |= 255 << (i * 8);
            return;
          }
          const [S, j] = src[c];
          if (!S) {
            k0 |= src[c][1] << (i * 8);
            return;
          }
          own |= 255 << (i * 8);
          const sh = (i - j) * 8;
          let g = G.find((g) => g.S === S && g.sh === sh);
          if (!g) G.push((g = { S, sh, W: new Uint32Array(S.buffer, S.byteOffset, S.length >> 2), m: 0 }));
          g.m |= 255 << (j * 8);
        });
        a32.fill((k0 & ~own) >>> 0);
        if (!T.split) {
          for (const { W, m, sh } of G) {
            if (sh > 0) for (let i = 0; i < a32.length; i++) a32[i] |= (W[i] & m) << sh;
            else if (sh < 0) for (let i = 0; i < a32.length; i++) a32[i] |= (W[i] & m) >>> -sh;
            else for (let i = 0; i < a32.length; i++) a32[i] |= W[i] & m;
          }
          return a;
        }
        const cols = new Int32Array(N),
          rows = new Int32Array(N);
        for (let i = 0; i < N; i++) {
          cols[i] = ix(ox + i - GUT);
          rows[i] = ix(oy + i - GUT) * n;
        }
        for (const { W, m, sh } of G)
          for (let y = 0, d = 0; y < N; y++) {
            const row = rows[y];
            if (sh >= 0) for (let x = 0; x < N; x++, d++) a32[d] |= (W[row + cols[x]] & m) << sh;
            else for (let x = 0; x < N; x++, d++) a32[d] |= (W[row + cols[x]] & m) >>> -sh;
          }
        return a;
      };
      for (let q = 0; q < (T.split ? 4 : 1); q++) {
        const l = T.layer + q,
          ox = (q & 1) * INN,
          oy = (q >> 1) * INN;
        put(C, l, fill([0, 1, 2, 10], ox, oy));
        put(D, l * 2, fill([3, 4, 5, 6], ox, oy));
        put(D, l * 2 + 1, fill([7, 8, 9, -1], ox, oy));
      }
    }),
  );
  const mod = d.createShaderModule({ code: MIP }),
    smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const enc = d.createCommandEncoder();
  for (const [t, format, n] of [
    [C, 'rgba8unorm-srgb', H.layers],
    [D, 'rgba8unorm', H.layers * 2],
  ]) {
    const p = d.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: { module: mod, entryPoint: 'fs', targets: [{ format }] },
    });
    for (let l = 0; l < n; l++)
      for (let m = 1; m < levels; m++) {
        const v = (k) =>
          t.createView({ dimension: '2d', baseMipLevel: k, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 });
        const bg = d.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: v(m - 1) },
            { binding: 1, resource: smp },
          ],
        });
        const r = enc.beginRenderPass({ colorAttachments: [{ view: v(m), loadOp: 'clear', storeOp: 'store' }] });
        r.setPipeline(p);
        r.setBindGroup(0, bg);
        r.draw(3);
        r.end();
      }
  }
  d.queue.submit([enc.finish()]);
  return { col: C, data: D };
}
