const UNPACK_WGSL = /* wgsl */ `
struct Q { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vq(@builtin(vertex_index) i: u32) -> Q {
  var o: Q; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0, 1); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}
@group(0) @binding(0) var t0: texture_2d<f32>;
@group(0) @binding(1) var<uniform> P: vec4f; //
@fragment fn fs(q: Q) -> @location(0) vec4f {
  if (P.x < 0.5) {
    let s = textureLoad(t0, vec2i(q.pos.xy), 0).rgb;
    let y = clamp(pow(max(s, vec3f(0.0)), vec3f(2.2)), vec3f(0.0), vec3f(0.996));
    let x = (2.5 * y) / max(vec3f(1.0) - y, vec3f(4e-3));
    return vec4f(x, 1.0);
  } else if (P.x < 1.5) {
    let u = textureLoad(t0, vec2i(q.pos.xy), 0).r;
    let c = exp(u * log(61.6)) - 1.0 - 0.6;
    return vec4f(c, 0.0, 0.0, 1.0);
  } else {
    let h = i32(P.w);
    let y = i32(q.pos.y) + i32(P.y) * h;
    return textureLoad(t0, vec2i(i32(q.pos.x), y), 0);
  }
}
`;

let _pool = null,
  _nextId = 1;
const _pending = new Map();
function getWorkerPool() {
  if (_pool) return _pool;
  const n = Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) >> 1));
  const wUrl = new URL('./worker.js', import.meta.url);
  _pool = { idx: 0, ws: [] };
  for (let i = 0; i < n; i++) {
    const w = new Worker(wUrl, { type: 'module' });
    w.onmessage = (ev) => {
      const { id, ok, error, ...rest } = ev.data;
      const p = _pending.get(id);
      if (!p) return;
      _pending.delete(id);
      if (ok) p.resolve(rest);
      else p.reject(new Error(error));
    };
    _pool.ws.push(w);
  }
  return _pool;
}

export function runWorker(msg) {
  const pool = getWorkerPool();
  const id = _nextId++;
  const w = pool.ws[pool.idx++ % pool.ws.length];
  return new Promise((resolve, reject) => {
    _pending.set(id, { resolve, reject });
    w.postMessage({ id, ...msg });
  });
}

const _pfBitmap = new Map();
const _pfDepth = new Map();
const _pfJson = new Map();
const _pfBuf = new Map();
let _pfWideDepth = null;
let _pfStarted = false;

export function fetchBitmapCached(url) {
  const k = String(url);
  if (_pfBitmap.has(k)) {
    const p = _pfBitmap.get(k);
    _pfBitmap.delete(k);
    return p;
  }
  return fetch(k)
    .then((r) => {
      if (!r.ok) throw new Error('missing image ' + k);
      return r.blob();
    })
    .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
}

export function fetchDepthCached(url, w, h, zShift) {
  const k = String(url);
  if (_pfDepth.has(k)) {
    const p = _pfDepth.get(k);
    _pfDepth.delete(k);
    return p;
  }
  return runWorker({ op: 'depth', url: k, w, h, zShift }).then((r) => r.u16);
}

export function fetchJsonCached(url) {
  const k = String(url);
  if (_pfJson.has(k)) {
    const p = _pfJson.get(k);
    _pfJson.delete(k);
    return p;
  }
  return fetch(k).then((r) => {
    if (!r.ok) throw new Error('missing ' + k);
    return r.json();
  });
}

export function fetchBufCached(url) {
  const k = String(url);
  if (_pfBuf.has(k)) {
    const p = _pfBuf.get(k);
    _pfBuf.delete(k);
    return p;
  }
  return fetch(k).then((r) => {
    if (!r.ok) throw new Error('missing ' + k);
    return r.arrayBuffer();
  });
}

export function takeWideDepthPrefetch(url) {
  if (_pfWideDepth) {
    const p = _pfWideDepth;
    _pfWideDepth = null;
    return p;
  }
  return runWorker({ op: 'wideDepth', url: String(url) });
}

export function startPrefetch() {
  if (_pfStarted) return;
  _pfStarted = true;
  const base = new URL('./', import.meta.url);
  const metaUrl = new URL('./plates/meta.json', base).href;
  const wUrl = new URL('./wide-depth.bin', base).href;
  const cutUrl = new URL('./cutout-alpha.bin', base).href;
  const envUrl = new URL('./env-probes.webp', base).href;
  const s2Url = new URL('./stall2-meta.json', base).href;
  const wsUrl = new URL('./world-set.json', base).href;
  _pfJson.set(
    s2Url,
    fetch(s2Url)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  );
  _pfJson.set(
    wsUrl,
    fetch(wsUrl)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  );
  _pfBuf.set(
    cutUrl,
    fetch(cutUrl)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null),
  );
  _pfBitmap.set(
    envUrl,
    fetch(envUrl)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => (b ? createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }) : null))
      .catch(() => null),
  );
  _pfWideDepth = runWorker({ op: 'wideDepth', url: wUrl }).catch(() => null);
  const mp = fetch(metaUrl)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  _pfJson.set(metaUrl, mp);
  mp.then((meta) => {
    if (!meta || !meta.shots) return;
    const snapBase = base;
    for (const pm of meta.shots) {
      const [bw, bh] = pm.baseSize;
      const zs = pm.zShift ?? meta.zShift ?? 0;
      const qBm = (f) => {
        const u = new URL(f, snapBase).href;
        if (!_pfBitmap.has(u)) {
          _pfBitmap.set(
            u,
            fetch(u)
              .then((r) => r.blob())
              .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))
              .catch(() => null),
          );
        }
      };
      for (const f of pm.files.base) qBm(f);
      for (const f of pm.files.fire) qBm(f);
      for (const f of pm.files.bend) qBm(f);
      qBm(pm.files.keys);
      for (const f of pm.files.z) {
        const u = new URL(f, snapBase).href;
        if (!_pfDepth.has(u)) {
          _pfDepth.set(
            u,
            runWorker({ op: 'depth', url: u, w: bw, h: bh, zShift: zs })
              .then((r) => r.u16)
              .catch(() => null),
          );
        }
      }
    }
  });
}

export function disposeWorkerPool() {
  _pfStarted = false;
  if (!_pool) return;
  for (const w of _pool.ws)
    try {
      w.terminate();
    } catch {}
  _pool = null;
}

export async function createUnpacker(d, BASE) {
  const mod = d.createShaderModule({ label: 'snap-unpack', code: UNPACK_WGSL });
  const lay = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, texture: { sampleType: 'unfilterable-float' } },
      { binding: 1, visibility: 2, buffer: { type: 'uniform' } },
    ],
  });
  const pl = d.createPipelineLayout({ bindGroupLayouts: [lay] });
  const mk = (fmt) =>
    d.createRenderPipelineAsync({
      layout: pl,
      vertex: { module: mod, entryPoint: 'vq' },
      fragment: { module: mod, entryPoint: 'fs', targets: [{ format: fmt }] },
    });
  const [pBase, pBend, pKeys] = await Promise.all([mk(BASE), mk('r16float'), mk('rgba8unorm')]);
  const ubPool = Array.from({ length: 48 }, () =>
    d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
  );
  let ubi = 0;
  async function fetchBitmap(url) {
    const bm = await fetchBitmapCached(url);
    if (!bm) throw new Error('missing plate ' + url);
    return bm;
  }
  async function loadShot(pm, snapBaseUrl, zShift, fxFn, camAtFn, grpLP, lin, depView) {
    const [bw, bh, bl] = pm.baseSize;
    const [fw, fh, fl] = pm.fireSize;
    const [cw, ch, cl] = pm.bendSize;
    const [kw, kh, kl] = pm.keySize;
    const T = (w, h, fmt, layers) => d.createTexture({ size: [w, h, layers], format: fmt, usage: 20 | 3 });
    const tBase = T(bw, bh, BASE, bl);
    const tZ = T(bw, bh, 'r16float', bl);
    const tFire = T(fw, fh, BASE, fl);
    const tBend = T(cw, ch, 'r16float', cl);
    const tKeys = T(kw, kh, 'rgba8unorm', kl);
    const [baseBms, fireBms, bendBms, keysBm, zArrs] = await Promise.all([
      Promise.all(pm.files.base.map((f) => fetchBitmap(new URL(f, snapBaseUrl).href))),
      Promise.all(pm.files.fire.map((f) => fetchBitmap(new URL(f, snapBaseUrl).href))),
      Promise.all(pm.files.bend.map((f) => fetchBitmap(new URL(f, snapBaseUrl).href))),
      fetchBitmap(new URL(pm.files.keys, snapBaseUrl).href),
      Promise.all(pm.files.z.map((f) => fetchDepthCached(new URL(f, snapBaseUrl).href, bw, bh, zShift))),
    ]);
    for (let l = 0; l < bl; l++) {
      d.queue.writeTexture({ texture: tZ, origin: [0, 0, l] }, zArrs[l], { bytesPerRow: bw * 2 }, [bw, bh, 1]);
    }
    const temps = [];
    const enc = d.createCommandEncoder();
    const unpackInto = (bm, dstTex, dstLayer, pipe, params) => {
      const tmp = d.createTexture({ size: [bm.width, bm.height], format: 'rgba8unorm', usage: 2 | 4 | 16 });
      temps.push(tmp);
      d.queue.copyExternalImageToTexture({ source: bm }, { texture: tmp }, [bm.width, bm.height]);
      bm.close();
      const ub = ubPool[ubi++ % ubPool.length];
      d.queue.writeBuffer(ub, 0, new Float32Array(params));
      const bg = d.createBindGroup({
        layout: lay,
        entries: [
          { binding: 0, resource: tmp.createView() },
          { binding: 1, resource: { buffer: ub } },
        ],
      });
      const p = enc.beginRenderPass({
        colorAttachments: [
          {
            view: dstTex.createView({ dimension: '2d', baseArrayLayer: dstLayer, arrayLayerCount: 1 }),
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      });
      p.setPipeline(pipe);
      p.setBindGroup(0, bg);
      p.draw(3);
      p.end();
    };
    for (let l = 0; l < bl; l++) unpackInto(baseBms[l], tBase, l, pBase, [0, 0, 0, 0]);
    for (let l = 0; l < fl; l++) unpackInto(fireBms[l], tFire, l, pBase, [0, 0, 0, 0]);
    for (let l = 0; l < bl; l++) unpackInto(bendBms[l], tBend, l, pBend, [1, 0, 0, 0]);
    const kTmp = d.createTexture({ size: [keysBm.width, keysBm.height], format: 'rgba8unorm', usage: 2 | 4 | 16 });
    temps.push(kTmp);
    d.queue.copyExternalImageToTexture({ source: keysBm }, { texture: kTmp }, [keysBm.width, keysBm.height]);
    keysBm.close();
    for (let l = 0; l < kl; l++) {
      const ub = ubPool[ubi++ % ubPool.length];
      d.queue.writeBuffer(ub, 0, new Float32Array([2, l, kl, kh]));
      const bg = d.createBindGroup({
        layout: lay,
        entries: [
          { binding: 0, resource: kTmp.createView() },
          { binding: 1, resource: { buffer: ub } },
        ],
      });
      const p = enc.beginRenderPass({
        colorAttachments: [
          {
            view: tKeys.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 }),
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      });
      p.setPipeline(pKeys);
      p.setBindGroup(0, bg);
      p.draw(3);
      p.end();
    }
    d.queue.submit([enc.finish()]);
    d.queue.onSubmittedWorkDone().then(() => temps.forEach((t) => t.destroy()));
    const av = (t) => t.createView({ dimension: '2d-array' });
    const res = [av(tBase), av(tFire), av(tBend), av(tZ), av(tKeys), lin];
    const g = grpLP(res, depView);
    const list = pm.list.map((p) => ({ vp: new Float32Array(p.vp), position: p.position, B: p.B }));
    return {
      name: pm.name,
      drift: true,
      late: pm.late || 0,
      camAt: camAtFn,
      fx: fxFn,
      keys: kl > 0,
      KT: pm.KT,
      FT: pm.FT,
      zsc: pm.zsc || 16,
      list,
      sigma: pm.sigma,
      zm: pm.zm,
      lo: pm.lo,
      hi: pm.hi,
      res,
      g,
      own: [tBase, tZ, tFire, tBend, tKeys],
    };
  }
  return { loadShot, dispose: () => ubPool.forEach((b) => b.destroy()) };
}
