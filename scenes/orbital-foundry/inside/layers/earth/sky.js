import * as __gpu from '../../join-fast/gpu/gpu.js';
//
import { SLOTS, MAIN, ENV, CUBE, BAKE_AIR, BAKE_FLOW, BAKE_DETAIL, BAKE_CLOUD, MIP, LUT, TILE } from './shader.js';
import { place, LIMB, D, DIP, dot, mul, mad, norm, cross, perp, clamp, rot } from './stage.js';

const D2R = Math.PI / 180;
const AT = Object.fromEntries(SLOTS.map((n, i) => [n, i * 4]));
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const msi = (m) => {
  const y = m - 0.1,
    a = Math.abs(y),
    x = (Math.sqrt(0.0625 + 3 * a) - 0.25) / 1.5;
  return clamp(Math.sign(y) * x * 0.5 + 0.5);
};
const GAIN = 0.95; //
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

async function module_(device, code, label) {
  const m = device.createShaderModule({ code, label });
  const e = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (e.length)
    throw new Error(
      `earth ${label}: ` +
        e
          .slice(0, 4)
          .map((x) => `${x.lineNum}: ${x.message}`)
          .join(' | '),
    );
  return m;
}
const comp = async (device, code, ep) =>
  device.createComputePipelineAsync({
    label: ep,
    layout: 'auto',
    compute: { module: await module_(device, code, ep), entryPoint: ep },
  });
const group = (device, p, list) =>
  device.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: list.map((resource, binding) => ({ binding, resource })),
  });
const TU = () => GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING;

//
export const KINDS = {
  fronts: { seed: 3, bias: 0, cirrus: 1, stretch: 6, streets: 0.3, clumps: 0.7, deck: 0 },
  trade: { seed: 8, bias: 0.05, cirrus: 0.6, stretch: 4, streets: 0.8, clumps: 1.3, deck: 0 },
  deck: { seed: 5, bias: 0.03, cirrus: 0.6, stretch: 4, streets: 0.2, clumps: 0.8, deck: 0.8 },
  broken: { seed: 12, bias: 0.02, cirrus: 0.8, stretch: 3, streets: 0.5, clumps: 1.0, deck: 0 },
};
let shared = null;
function prepare(device) {
  if (shared?.device === device) return shared.p;
  const p = (async () => {
    const [main, env, cube, air, flow, detail, cloud, mip] = await Promise.all([
      module_(device, MAIN, 'earth').then((m) =>
        device.createRenderPipelineAsync({
          label: 'earth',
          layout: 'auto',
          vertex: { module: m, entryPoint: 'earth_vs' },
          fragment: { module: m, entryPoint: 'earth_fs', targets: [{ format: 'rgba16float' }] },
        }),
      ),
      comp(device, ENV, 'earth_env'),
      comp(device, CUBE, 'earth_cubeK'),
      comp(device, BAKE_AIR, 'earth_air'),
      comp(device, BAKE_FLOW, 'earth_flow'),
      comp(device, BAKE_DETAIL, 'earth_detail'),
      comp(device, BAKE_CLOUD, 'earth_cloud'),
      comp(device, MIP, 'earth_mip'),
    ]);
    const F = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' };
    const lin = device.createSampler(F);
    const aniso = device.createSampler({ ...F, addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 8 });
    const t3 = () =>
      device.createTexture({ size: [LUT.nv, LUT.na, LUT.ns], dimension: '3d', format: 'rgba16float', usage: TU() });
    const airI = t3(),
      airT = t3();
    const e = device.createCommandEncoder(),
      c = e.beginComputePass();
    c.setPipeline(air);
    c.setBindGroup(0, group(device, air, [airI.createView(), airT.createView()]));
    c.dispatchWorkgroups(Math.ceil(LUT.nv / 8), Math.ceil(LUT.na / 4), LUT.ns);
    c.end();
    device.queue.submit([e.finish()]);
    const rep = device.createSampler({ ...F, addressModeU: 'repeat', addressModeV: 'repeat' });
    const bake = (pipe, n, pre = []) => {
      const levels = Math.log2(n) + 1,
        tex = device.createTexture({
          size: [n, n],
          format: 'rgba8unorm',
          mipLevelCount: levels,
          usage: TU() | GPUTextureUsage.COPY_SRC,
        });
      const v = (m) => tex.createView({ baseMipLevel: m, mipLevelCount: 1 });
      const e = device.createCommandEncoder(),
        c = e.beginComputePass();
      c.setPipeline(pipe);
      c.setBindGroup(0, group(device, pipe, [...pre, v(0)]));
      c.dispatchWorkgroups(n / 8, n / 8);
      c.setPipeline(mip);
      for (let m = 1; m < levels; m++) {
        const g = Math.ceil((n >> m) / 8);
        c.setBindGroup(0, group(device, mip, [v(m - 1), v(m)]));
        c.dispatchWorkgroups(g, g);
      }
      c.end();
      device.queue.submit([e.finish()]);
      const view = tex.createView();
      view.tex = tex;
      return view;
    };
    const D = bake(detail, 1024),
      maps = new Map(),
      flows = new Map();
    const map = (kind, cover, n) => {
      const cv = Math.round(cover * 20) / 20,
        key = `${kind}|${cv}|${n}`;
      if (maps.has(key)) return maps.get(key);
      const K = KINDS[kind],
        ub = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(
        ub,
        0,
        new Float32Array([K.seed, cv, K.bias, K.cirrus, K.stretch, K.streets, K.clumps, K.deck]),
      );
      if (!flows.has(kind)) {
        const t = device.createTexture({ size: [1024, 1024], format: 'rgba16float', usage: TU() }),
          e = device.createCommandEncoder(),
          c = e.beginComputePass();
        c.setPipeline(flow);
        c.setBindGroup(0, group(device, flow, [{ buffer: ub }, t.createView()]));
        c.dispatchWorkgroups(128, 128);
        c.end();
        device.queue.submit([e.finish()]);
        flows.set(kind, t.createView());
      }
      const W = flows.get(kind),
        m = { W, C: bake(cloud, n, [{ buffer: ub }, W, D, rep]) };
      let __sm;
      Object.defineProperty(m, 'small', { get: () => (__sm ||= __small()) });
      const __small = () =>
        (async () => {
          const rb = device.createBuffer({ size: 64 * 256, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
            e = device.createCommandEncoder();
          e.copyTextureToBuffer(
            { texture: m.C.tex, mipLevel: Math.log2(n) - 6 },
            { buffer: rb, bytesPerRow: 256 },
            [64, 64],
          );
          device.queue.submit([e.finish()]);
          await rb.mapAsync(GPUMapMode.READ);
          const a = new Uint8Array(rb.getMappedRange().slice(0));
          rb.destroy();
          return a;
        })();
      device.queue.onSubmittedWorkDone().then(() => ub.destroy());
      maps.set(key, m);
      return m;
    };
    return { main, env, cube, lin, aniso, airI: airI.createView(), airT: airT.createView(), D, map };
  })();
  shared = { device, p };
  p.catch(() => {
    shared = null;
  });
  return p;
}

function shBasis([x, y, z]) {
  return [
    0.282095,
    0.488603 * y,
    0.488603 * z,
    0.488603 * x,
    1.092548 * x * y,
    1.092548 * y * z,
    0.315392 * (3 * z * z - 1),
    1.092548 * x * z,
    0.546274 * (x * x - y * y),
  ];
}

export async function createEarth(device, { film, aim, wants, scale = 1 }) {
  const __cd = __gpu.lazyEarth() && __gpu.hiddenOn() ? await __gpu.cubeData() : null;
  const S = __cd ? __prepareHidden(device, __cd) : __gpu.lazyEarth() ? __prepareLazy(device) : await prepare(device);
  const shots = [];
  const ubuf = () =>
    device.createBuffer({ size: SLOTS.length * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const binds = (q, b, x) => [{ buffer: b }, S.lin, S.aniso, q.map.C, S.airI, S.airT, x, S.D, q.map.W];
  const setLight = (q, U, L) => {
    const up = q.G.up;
    U.set(L, AT.sun);
    U[AT.sun + 3] = msi(dot(L, up));
    U.set(perp(L, up), AT.sunT);
  };
  const ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const setTime = (q, U, t) => {
    const G = q.G,
      dt = t - q.s.duration / 2;
    U[AT.bx + 3] = G.off[0] + G.vel[0] * dt;
    U[AT.by + 3] = G.off[1] + G.vel[1] * dt;
    if (!G.RISE) return;
    const R = G.RISE,
      dur = q.s.duration,
      tb = dur * clamp(num(R.brk, 0.3), 0, 1),
      hz = perp(G.riseAt, G.up);
    const at = (e) => norm(mad(mul(hz, Math.cos(e - DIP)), G.up, Math.sin(e - DIP)));
    const el = (t - tb) * num(R.rate, 0.5) * D2R; //
    const pre = ss(tb - 2.5, tb, t),
      post = clamp((t - tb) / Math.max(dur - tb, 0.5)),
      brk = ss(-0.004, 0.005, el);
    U.set(at(el), AT.disc);
    setLight(q, U, at(Math.max(el, -0.05) + (14 + 14 * post) * D2R));
    const burst = Math.exp(-Math.max(t - tb - 0.3, 0) / 1.5);
    U.set(
      [
        num(R.glow, 1) * (0.15 + 0.85 * pre * pre) * (1 - 0.4 * post),
        clamp(num(R.warmth, 0.8) * (1 - 0.5 * post)),
        1,
        brk * (0.6 + 0.8 * burst) * num(R.glow, 1),
      ],
      AT.rise,
    );
  };
  film.shots.forEach((s, i) => {
    const K = wants[i];
    if (!K) return;
    let G;
    try {
      G = place(K, film, s, aim);
    } catch (e) {
      console.warn('earth: staging of ' + s.id + ' failed, using defaults', e);
      G = place({}, film, s, aim);
    }
    const low = !!K.low,
      names = ['fronts', 'trade', 'broken'],
      kind = KINDS[G.kind] ? G.kind : names[Math.floor(Math.abs(G.seed)) % names.length];
    const map = S.map(kind, G.cover, low ? 2048 : 4096);
    const hold = K.hold === false ? 1 : clamp(1.1 / (s.exposure || 1.1), 0.25, 4);
    const gain = (GAIN / Math.PI) * scale * num(K.exposure, 1) * num(K.strength, 1) * hold;
    const U = new Float32Array(SLOTS.length * 4),
      put = (k, v, w = 0) => {
        U.set(v, AT[k]);
        U[AT[k] + 3] = w;
      };
    const q = { i, s, K, G, U, map, kind, gain, ub: ubuf(), cache: new WeakMap(), envs: new Map(), low };
    put('zen', G.up, gain);
    put('bx', G.bx);
    put('by', G.by);
    U.set([num(K.glint, 1), G.shadow, G.cirrus, num(K.stars, 0)], AT.look);
    U.set([num(K.haze, 1), G.RISE ? 0 : ss(0.0, 0.2, dot(G.L, G.up)), 0, 0], AT.look2);
    U.set([G.cover, G.land, num(K.scale, 1), (G.seed * 0.618) % 1], AT.k);
    U[AT.sunT + 3] = low ? 1 : 0;
    put('disc', G.riseAt || G.L0, num(K.sunDisk, 1));
    setLight(q, U, G.L);
    setTime(q, U, s.duration / 2);
    q.shine = K.earthshine === false ? 0 : Math.max(0, num(K.earthshine, num(K.env, 1)));
    shots[i] = q;
  });
  async function capture(q, width) {
    if (S.wake) await S.wake();
    if (S.envReady) await S.envReady;
    const W = Math.max(16, Math.min(4096, Math.round(width / 2) * 2)),
      H = W / 2;
    const U = q.U.slice();
    U.set([1, 0, W, 1], AT.mode);
    const ub = ubuf();
    device.queue.writeBuffer(ub, 0, U);
    const bytes = W * H * 16;
    const sb = device.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const rb = device.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const e = device.createCommandEncoder(),
      c = e.beginComputePass();
    c.setPipeline(S.env);
    c.setBindGroup(0, group(device, S.env, binds(q, ub, { buffer: sb })));
    c.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8));
    c.end();
    e.copyBufferToBuffer(sb, 0, rb, 0, bytes);
    device.queue.submit([e.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(rb.getMappedRange()),
      data = new Float32Array(W * H * 3);
    for (let k = 0, j = 0; k < f.length; k += 4, j += 3) {
      data[j] = f[k];
      data[j + 1] = f[k + 1];
      data[j + 2] = f[k + 2];
    }
    rb.unmap();
    rb.destroy();
    sb.destroy();
    ub.destroy();
    return { width: W, height: H, data };
  }
  const envOf = (q, w = 512) => {
    w = Math.max(16, Math.min(4096, Math.round((+w || 512) / 2) * 2));
    if (!q.envs.has(w)) q.envs.set(w, capture(q, w));
    return q.envs.get(w);
  };
  function measure(q, { width: W, height: H, data }) {
    const down = [0, 0, 0],
      upv = [0, 0, 0],
      sh = Array.from({ length: 9 }, () => [0, 0, 0]),
      c = q.G.c;
    let wd = 0,
      wu = 0;
    for (let y = 0; y < H; y++) {
      const th = ((y + 0.5) / H) * Math.PI,
        st = Math.sin(th),
        ct = Math.cos(th),
        dw = st * ((2 * Math.PI) / W) * (Math.PI / H);
      for (let x = 0; x < W; x++) {
        const a = (((x + 0.5) / W) * 2 - 1) * Math.PI,
          d = [st * Math.cos(a), ct, st * Math.sin(a)],
          k = (y * W + x) * 3,
          cs = dot(d, c);
        const w = Math.abs(cs) * dw,
          acc = cs > 0 ? down : upv;
        if (cs > 0) wd += w;
        else wu += w;
        for (let j = 0; j < 3; j++) acc[j] += data[k + j] * w;
        if (data[k] + data[k + 1] + data[k + 2] > 0) {
          const b = shBasis(d);
          for (let m = 0; m < 9; m++) for (let j = 0; j < 3; j++) sh[m][j] += data[k + j] * b[m] * dw;
        }
      }
    }
    q.fill = { down: down.map((v) => v / wd), up: upv.map((v) => v / wu) };
    const A = [Math.PI, (2 * Math.PI) / 3, (2 * Math.PI) / 3, (2 * Math.PI) / 3, ...Array(5).fill(Math.PI / 4)];
    q.sh = sh.map((v, m) => v.map((x) => x * A[m] * q.cubeGain));
  }
  //
  function makeCube(q) {
    const N = 128,
      M = 6,
      tex = device.createTexture({
        size: [N, N, 6],
        format: 'rgba16float',
        mipLevelCount: M,
        usage: TU() | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
      });
    const irr = device.createTexture({
      size: [16, 16, 6],
      format: 'rgba16float',
      usage: TU() | (S.hidden ? GPUTextureUsage.COPY_DST : 0),
    });
    const __go = () => {
      if (S.hidden) return __gpu.cubeFill(device, S.hidden, q.__k, tex, irr);
      const e = device.createCommandEncoder(),
        c = e.beginComputePass(),
        tmp = [];
      c.setPipeline(S.cube);
      const run = (t, m, n) => {
        const U = q.U.slice();
        U.set([2, 0.85, n, q.cubeGain], AT.mode);
        const ub = ubuf();
        tmp.push(ub);
        device.queue.writeBuffer(ub, 0, U);
        c.setBindGroup(
          0,
          group(
            device,
            S.cube,
            binds(q, ub, t.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 })),
          ),
        );
        c.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8), 6);
      };
      for (let m = 0; m < M; m++) run(tex, m, N >> m);
      run(irr, 0, 16);
      c.end();
      device.queue.submit([e.finish()]);
      device.queue.onSubmittedWorkDone().then(() => tmp.forEach((b) => b.destroy()));
    };
    if (S.run) S.run(__go);
    else __go();
    q.own = [tex, irr];
    q.cube = {
      prefiltered: tex.createView({ dimension: 'cube' }),
      prefilteredTexture: tex,
      mipCount: M,
      irradiance: irr.createView({ dimension: 'cube' }),
      irradianceTexture: irr,
    };
  }
  //
  function choose(q, a) {
    const G = q.G;
    if (G.fixed || G.cover <= 0) return;
    const o = mul(G.up, D),
      pts = [];
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 12; i++) {
        const B = G.B;
        let d = norm(mad(mad(B.f, B.r, ((i / 6 - 0.92) * B.ty * 16) / 9), B.u, (j / 4 - 0.88) * B.ty));
        if (G.aimDir) d = norm(mad(mad(G.aimDir, B.r, (i / 6 - 0.92) * 0.3), G.up, -0.03 - j * 0.03));
        const t = -dot(o, d),
          b2 = D * D - t * t;
        if (t <= 0 || b2 >= 0.995) continue;
        const n = norm(mad(o, d, t - Math.sqrt(1 - b2)));
        pts.push([dot(n, G.bx) * 6371, dot(n, G.by) * 6371]);
      }
    if (pts.length < 6) return;
    const span = TILE * q.U[AT.k + 2],
      want = clamp(G.cover * 0.95, 0.05, 0.95);
    let best = null;
    for (let k = 0; k < 24; k++) {
      const ox = G.off[0] + k * 977.3,
        oy = G.off[1] + k * 613.7;
      let m = 0;
      for (const [x, y] of pts) {
        const u = ((Math.floor(((x + ox) / span) * 64) % 64) + 64) % 64,
          v = ((Math.floor(((y + oy) / span) * 64) % 64) + 64) % 64;
        m += a[(v * 64 + u) * 4] / 255;
      }
      const e = Math.abs(m / pts.length - want) + k * 0.002;
      if (!best || e < best.e) best = { e, off: [ox, oy] };
    }
    G.off = best.off;
    setTime(q, q.U, q.s.duration / 2);
  }
  if (S.hidden) {
    const ks = shots.filter(Boolean).map((q) => __gpu.earthKey(q, scale));
    if (ks.every((k) => k && __gpu.earthHas(k) && __gpu.hasCube(S.hidden, k))) __gpu.onWake(S.wake, () => S.full);
    else {
      await S.wake();
      S.hidden = null;
      S.run = (f) => f();
    }
  }
  await Promise.all(
    shots.filter(Boolean).map(async (q) => {
      const __k = __gpu.earthKey(q, scale),
        __e = __gpu.earthGet(__k);
      if (__e) {
        if (String(__e.off) !== String(q.G.off)) {
          q.G.off = __e.off;
          setTime(q, q.U, q.s.duration / 2);
        }
      } else choose(q, await q.map.small);
      // physical level for the engine, independent of the sky's display gain
      q.cubeGain = ((1.6 * (scale / Math.PI)) / Math.max(q.gain, 1e-6)) * q.shine;
      if (__e) {
        q.fill = __e.fill;
        q.sh = __e.sh;
      } else {
        measure(q, await envOf(q, 128));
        __gpu.earthPut(__k, q);
      }
      if (q.shine > 0) {
        q.__k = __k;
        makeCube(q);
        __gpu.cube(__k, q.cube.prefilteredTexture);
      }
    }),
  );
  function captureOct(i, view) {
    const q = shots[i];
    if (!q || !(q.shine > 0) || !S.cube) return false;
    if (!q.ob) {
      const U = q.U.slice();
      U.set([3, 0.85, 128, q.cubeGain], AT.mode);
      q.ob = ubuf();
      device.queue.writeBuffer(q.ob, 0, U);
    }
    const e = device.createCommandEncoder(),
      c = e.beginComputePass();
    c.setPipeline(S.cube);
    c.setBindGroup(0, group(device, S.cube, binds(q, q.ob, view)));
    c.dispatchWorkgroups(16, 16, 1);
    c.end();
    device.queue.submit([e.finish()]);
    return true;
  }
  function render(f) {
    const i = f.shotIndex ?? film.shotIndexAt(f.t),
      q = shots[i];
    if (!S.main) {
      if (q && S.hidden && !__gpu.hiddenAt(i, f.t)) __gpu.wakeUp();
      return !!S.hidden && !!q;
    }
    if (!q || !f.depth?.texture || !f.camera?.forward) return false;
    const { U, s } = q,
      c = f.camera,
      w = f.width,
      h = f.height,
      ty = Math.tan((c.fovY * D2R) / 2);
    U.set(c.right, 0);
    U[3] = (ty * w) / h;
    U.set(c.up, 4);
    U[7] = ty;
    U.set(c.forward, 8);
    U[11] = (2 * ty) / h;
    U[12] = w;
    U[13] = h;
    U[14] = f.jitter ? (f.jitter[0] * 2) / w : 0;
    U[15] = f.jitter ? (-f.jitter[1] * 2) / h : 0;
    const t = clamp(f.t != null ? f.t - s.start : (f.local ?? 0), 0, s.duration);
    setTime(q, U, t);
    let g = q.gain;
    if (s.dawn && s.dawn.sky != null) {
      const x = clamp((t - (s.dawn.s0 ?? 0)) / Math.max((s.dawn.s1 ?? 3) - (s.dawn.s0 ?? 0), 1e-3));
      g *= s.dawn.sky + (1 - s.dawn.sky) * x * x * (3 - 2 * x);
    }
    U[AT.zen + 3] = g;
    device.queue.writeBuffer(q.ub, 0, U);
    let bg = q.cache.get(f.depth.texture);
    if (!bg) {
      bg = group(device, S.main, binds(q, q.ub, f.depth.texture.createView({ aspect: 'depth-only' })));
      q.cache.set(f.depth.texture, bg);
    }
    const enc = f.encoder || device.createCommandEncoder();
    const rp = enc.beginRenderPass({
      label: 'earth',
      colorAttachments: [{ view: f.targetView || f.target.createView(), loadOp: 'load', storeOp: 'store' }],
    });
    rp.setPipeline(S.main);
    rp.setBindGroup(0, bg);
    rp.draw(3);
    rp.end();
    if (!f.encoder) device.queue.submit([enc.finish()]);
    return true;
  }
  const limbDistance = (i, d) => Math.acos(clamp(dot(norm(d), shots[i].G.c), -1, 1)) - LIMB;
  return {
    shots,
    render,
    captureOct,
    has: (i) => !!shots[i],
    limbDistance,
    info: (i) => {
      const q = shots[i];
      return q ? { center: [...q.G.c], radius: LIMB / D2R, light: [...q.G.L], up: [...q.G.up] } : null;
    },
    env: async (i, o) => {
      const q = shots[i];
      return q ? envOf(q, o?.width ?? 512) : null;
    },
    fill: (i) => {
      const q = shots[i];
      return q ? { down: [...q.fill.down], up: [...q.fill.up] } : null;
    },
    glare: (i) => {
      const q = shots[i];
      if (q.K.glare != null) return +q.K.glare;
      if (q.G.riseAt && dot(q.G.riseAt, q.G.L0) < 0.9995) return 0;
      return limbDistance(i, q.G.L0) < 0 ? 0 : 1;
    },
    irradiance: (i, n) => {
      const b = shBasis(norm(n)),
        sh = shots[i].sh;
      return [0, 1, 2].map((j) =>
        Math.max(
          0,
          sh.reduce((a, c, k) => a + c[j] * b[k], 0),
        ),
      );
    },
    dispose() {
      for (const q of shots)
        if (q) {
          q.ub.destroy();
          q.ob?.destroy();
          q.own?.forEach((t) => t.destroy());
        }
    },
  };
}

// Same resources as prepare(), handed out before the pipelines exist. GPU work is queued in order.
let __lazy = null;
function __prepareLazy(device) {
  if (__lazy?.device === device) return __lazy.S;
  const mainP = module_(device, MAIN, 'earth').then((m) =>
    device.createRenderPipelineAsync({
      label: 'earth',
      layout: 'auto',
      vertex: { module: m, entryPoint: 'earth_vs' },
      fragment: { module: m, entryPoint: 'earth_fs', targets: [{ format: 'rgba16float' }] },
    }),
  );
  const envP = comp(device, ENV, 'earth_env');
  const bakeP = Promise.all([
    comp(device, CUBE, 'earth_cubeK'),
    comp(device, BAKE_AIR, 'earth_air'),
    comp(device, BAKE_FLOW, 'earth_flow'),
    comp(device, BAKE_DETAIL, 'earth_detail'),
    comp(device, BAKE_CLOUD, 'earth_cloud'),
    comp(device, MIP, 'earth_mip'),
  ]);
  let K = null;
  const Q = [];
  const run = (f) => {
    if (K) f(K);
    else Q.push(f);
  };
  const F = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' };
  const lin = device.createSampler(F);
  const aniso = device.createSampler({ ...F, addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 8 });
  const t3 = () =>
    device.createTexture({ size: [LUT.nv, LUT.na, LUT.ns], dimension: '3d', format: 'rgba16float', usage: TU() });
  const airI = t3(),
    airT = t3();
  run(({ air }) => {
    const e = device.createCommandEncoder(),
      c = e.beginComputePass();
    c.setPipeline(air);
    c.setBindGroup(0, group(device, air, [airI.createView(), airT.createView()]));
    c.dispatchWorkgroups(Math.ceil(LUT.nv / 8), Math.ceil(LUT.na / 4), LUT.ns);
    c.end();
    device.queue.submit([e.finish()]);
  });
  const rep = device.createSampler({ ...F, addressModeU: 'repeat', addressModeV: 'repeat' });
  const bake = (which, n, pre = []) => {
    const levels = Math.log2(n) + 1,
      tex = device.createTexture({
        size: [n, n],
        format: 'rgba8unorm',
        mipLevelCount: levels,
        usage: TU() | GPUTextureUsage.COPY_SRC,
      });
    const v = (m) => tex.createView({ baseMipLevel: m, mipLevelCount: 1 });
    run((K) => {
      const pipe = K[which],
        mip = K.mip,
        e = device.createCommandEncoder(),
        c = e.beginComputePass();
      c.setPipeline(pipe);
      c.setBindGroup(0, group(device, pipe, [...pre, v(0)]));
      c.dispatchWorkgroups(n / 8, n / 8);
      c.setPipeline(mip);
      for (let m = 1; m < levels; m++) {
        const g = Math.ceil((n >> m) / 8);
        c.setBindGroup(0, group(device, mip, [v(m - 1), v(m)]));
        c.dispatchWorkgroups(g, g);
      }
      c.end();
      device.queue.submit([e.finish()]);
    });
    const view = tex.createView();
    view.tex = tex;
    return view;
  };
  const D = bake('detail', 1024),
    maps = new Map(),
    flows = new Map();
  const map = (kind, cover, n) => {
    const cv = Math.round(cover * 20) / 20,
      key = `${kind}|${cv}|${n}`;
    if (maps.has(key)) return maps.get(key);
    const KD = KINDS[kind],
      ub = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(
      ub,
      0,
      new Float32Array([KD.seed, cv, KD.bias, KD.cirrus, KD.stretch, KD.streets, KD.clumps, KD.deck]),
    );
    if (!flows.has(kind)) {
      const t = device.createTexture({ size: [1024, 1024], format: 'rgba16float', usage: TU() });
      run(({ flow }) => {
        const e = device.createCommandEncoder(),
          c = e.beginComputePass();
        c.setPipeline(flow);
        c.setBindGroup(0, group(device, flow, [{ buffer: ub }, t.createView()]));
        c.dispatchWorkgroups(128, 128);
        c.end();
        device.queue.submit([e.finish()]);
      });
      flows.set(kind, t.createView());
    }
    const W = flows.get(kind),
      m = { W, C: bake('cloud', n, [{ buffer: ub }, W, D, rep]) };
    let sm;
    Object.defineProperty(m, 'small', {
      get: () =>
        (sm ||= (async () => {
          await S.baked;
          const rb = device.createBuffer({ size: 64 * 256, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
            e = device.createCommandEncoder();
          e.copyTextureToBuffer(
            { texture: m.C.tex, mipLevel: Math.log2(n) - 6 },
            { buffer: rb, bytesPerRow: 256 },
            [64, 64],
          );
          device.queue.submit([e.finish()]);
          await rb.mapAsync(GPUMapMode.READ);
          const a = new Uint8Array(rb.getMappedRange().slice(0));
          rb.destroy();
          return a;
        })()),
    });
    run(() => device.queue.onSubmittedWorkDone().then(() => ub.destroy()));
    maps.set(key, m);
    return m;
  };
  const S = {
    main: null,
    env: null,
    cube: null,
    lin,
    aniso,
    airI: airI.createView(),
    airT: airT.createView(),
    D,
    map,
    run,
  };
  S.baked = bakeP.then(([cube, air, flow, detail, cloud, mip]) => {
    S.cube = cube;
    K = { cube, air, flow, detail, cloud, mip };
    for (const f of Q.splice(0)) f(K);
  });
  S.envReady = Promise.all([S.baked, envP]).then(([, p]) => {
    S.env = p;
  });
  S.ready = Promise.all([S.baked, mainP]).then(([, p]) => {
    S.main = p;
  });
  S.envReady.catch(() => {});
  __gpu.hold(S.baked, S.ready);
  __lazy = { device, S };
  return S;
}

// Stand-in while no kept shot shows this Earth. `wake` builds the real resources behind the same object.
function __prepareHidden(device, data) {
  const maps = [],
    S = { main: null, env: null, cube: null, hidden: data, run: (f) => f() };
  S.map = (kind, cover, n) => {
    const m = { a: [kind, cover, n] };
    maps.push(m);
    return m;
  };
  let up = null;
  S.wake = () =>
    (up ||= (async () => {
      const R = __prepareLazy(device);
      for (const m of maps) {
        const r = R.map(...m.a);
        m.C = r.C;
        m.W = r.W;
      }
      await R.baked;
      for (const k of ['lin', 'aniso', 'airI', 'airT', 'D', 'cube']) S[k] = R[k];
      S.envReady = R.envReady.then(() => {
        S.env = R.env;
      });
      S.envReady.catch(() => {});
      R.ready.then(
        () => {
          S.main = R.main;
        },
        () => {},
      );
      S.full = R.ready;
    })());
  return S;
}

export function __gpuEarly(device) {
  return __gpu.lazyEarth() ? (__gpu.hiddenOn() ? null : __prepareLazy(device)) : prepare(device);
}
