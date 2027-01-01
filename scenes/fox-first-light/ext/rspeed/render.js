import * as W from './wgsl.js';
import { SEG, KG, NK, rng } from './sim.js';
import { shader } from '../../engine/gpu.js';

export const LOOK = {
  k: 1,
  grains: 2.2,
  size: 1.1,
  cover: 2.0,
  glint: 2.2,
  lit: 1.5,
  shade: 1.15,
  dust: 1.0,
  shadow: 6,
  fwd: 0.5,
  detail: 1.0,
  multi: 0.5,
  sat: 0.55,
  clear: 0.075,
  shutter: 1 / 240,
  steps: 28,
  cap: 0.6,
  res: 0.5,
  shake: 1,
  shakeHost: 1,
  step: 1,
  launch: 1,
  debug: 0,
  shakeDust: 1,
  shakeSat: 0.25,
  shakeLit: 1.6,
  shakeCrisp: 0.8,
  shakeCover: 1.4,
  shakeCap: 0.22,
  shakeBody: 0.1,
};

const HDR = 'rgba16float',
  VEL = 'rg16float',
  DEPTH = 'depth32float';
const MAXS = 2400,
  MAXD = 512,
  NN = 48;

function noise3(seed) {
  const R = rng(seed),
    n = NN,
    out = new Uint8Array(n * n * n * 4);
  const lat = (per) => {
    const g = Float32Array.from({ length: per ** 3 }, R);
    return (x, y, z) => {
      const fx = (x / n) * per,
        fy = (y / n) * per,
        fz = (z / n) * per,
        a = fx | 0,
        b = fy | 0,
        c = fz | 0;
      let u = fx - a,
        v = fy - b,
        w = fz - c;
      u = u * u * (3 - 2 * u);
      v = v * v * (3 - 2 * v);
      w = w * w * (3 - 2 * w);
      const G = (i, j, k) => g[(((c + k) % per) * per + ((b + j) % per)) * per + ((a + i) % per)];
      const l = (p, q, t) => p + (q - p) * t,
        s = (k) => l(l(G(0, 0, k), G(1, 0, k), u), l(G(0, 1, k), G(1, 1, k), u), v);
      return l(s(0), s(1), w);
    };
  };
  const cell = (per) => {
    const pts = Float32Array.from({ length: per ** 3 * 3 }, R);
    return (x, y, z) => {
      const fx = (x / n) * per,
        fy = (y / n) * per,
        fz = (z / n) * per,
        ix = fx | 0,
        iy = fy | 0,
        iz = fz | 0;
      let d = 9;
      for (let c = -1; c <= 1; c++)
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const q = ((((iz + c + per) % per) * per + ((iy + b + per) % per)) * per + ((ix + a + per) % per)) * 3;
            const dx = ix + a + pts[q] - fx,
              dy = iy + b + pts[q + 1] - fy,
              dz = iz + c + pts[q + 2] - fz;
            d = Math.min(d, dx * dx + dy * dy + dz * dz);
          }
      return Math.max(0, 1 - Math.sqrt(d));
    };
  };
  const A = [lat(4), lat(8), lat(16)],
    B = [lat(3), lat(3), lat(3)],
    C = cell(6);
  const f = new Float32Array(n ** 3 * 4);
  let i = 0;
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, i += 4) {
        f[i] = B[0](x, y, z);
        f[i + 1] = B[1](x, y, z);
        f[i + 2] = B[2](x, y, z);
        f[i + 3] = 0.45 * A[0](x, y, z) + 0.25 * A[1](x, y, z) + 0.12 * A[2](x, y, z) + 0.3 * C(x, y, z);
      }
  for (let c = 0; c < 4; c++) {
    let m = 0,
      s = 0;
    for (let j = c; j < f.length; j += 4) m += f[j];
    m /= n ** 3;
    for (let j = c; j < f.length; j += 4) s += (f[j] - m) ** 2;
    s = Math.sqrt(s / n ** 3) || 1;
    for (let j = c; j < f.length; j += 4)
      out[j] = Math.max(0, Math.min(255, Math.round(127.5 + ((f[j] - m) / s) * 50)));
  }
  return out;
}

const lower = (a, t) => {
  let l = 0,
    h = a.length;
  while (l < h) {
    const m = (l + h) >> 1;
    if (a[m] <= t) l = m + 1;
    else h = m;
  }
  return l;
};
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function dustAt(d, t, o) {
  const age = t - d.t0;
  if (age <= 0 || age >= d.life) return false;
  const u = age / d.life,
    f = u * (NK - 1),
    i = Math.min(NK - 2, f | 0),
    w = f - i,
    K = d.keys,
    a = i * 4;
  for (let c = 0; c < 4; c++) o[c] = K[a + c] + (K[a + 4 + c] - K[a + c]) * w;
  const dt = d.life / (NK - 1);
  const j = Math.max(0, i - 1) * 4;
  let hl = 0;
  for (let c = 0; c < 3; c++) {
    o[4 + c] = ((K[a + 4 + c] - K[j + c]) / ((i + 1 - j / 4) * dt)) * 0.07;
    hl += o[4 + c] ** 2;
  }
  hl = Math.sqrt(hl);
  const mx = o[3] * (d.ax ? 3.0 : 2.0);
  if (hl > mx) for (let c = 0; c < 3; c++) o[4 + c] *= mx / hl;
  if (d.ax && hl < o[3] * 1.8) for (let c = 0; c < 3; c++) o[4 + c] = d.ax[c] * o[3] * 1.8;
  o[7] = d.x * (d.ax ? ss(0, 0.03, age) * (1 - ss(0.3, 1, u)) : ss(0, 0.06, age) * (1 - ss(0.25, 1, u)));
  o[8] = u;
  return true;
}

export function createRenderer(r, sim, P, face, body) {
  const dev = r.device,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    CS = GPUShaderStage.COMPUTE;
  const TY = {
    u: { buffer: { type: 'uniform' } },
    r: { buffer: { type: 'read-only-storage' } },
    w: { buffer: { type: 'storage' } },
    d: { texture: { sampleType: 'depth' } },
    t: { texture: { sampleType: 'float', viewDimension: '3d' } },
    h: { texture: { sampleType: 'float' } },
    o: { storageTexture: { access: 'write-only', format: HDR, viewDimension: '3d' } },
  };
  const lay = (s, visibility = VF) =>
    dev.createBindGroupLayout({ entries: [...s].map((c, binding) => ({ binding, visibility, ...TY[c] })) });
  const bg = (layout, ...x) =>
    dev.createBindGroup({
      layout,
      entries: x.map((e, binding) => ({ binding, resource: e instanceof GPUBuffer ? { buffer: e } : e })),
    });
  const buf = (size, usage, label, data) => {
    const b = dev.createBuffer({ size: Math.max(256, size), usage: usage | GPUBufferUsage.COPY_DST, label });
    if (data) dev.queue.writeBuffer(b, 0, data);
    return b;
  };
  const ST = GPUBufferUsage.STORAGE;
  const common = r.commonWGSL;
  const comp = (code, name, entry, L) =>
    dev.createComputePipeline({
      label: 'rspeed.' + name,
      layout: r.pipelineLayout([L]),
      compute: { module: shader(dev, common + code, 'rspeed.' + name), entryPoint: entry },
    });
  const Lc = lay('uw', CS),
    Ls = lay('urw', CS),
    Ll = lay('urroo', CS),
    Lg = lay('urrwtr', CS),
    Ld = lay('urr'),
    Lm = lay('utttd'),
    Lh = lay('uh');
  const pC = comp(W.lightCode(common), 'cal', 'rspeedCal', Lc),
    pS = comp(W.SPLAT, 'splat', 'rspeedSplat', Ls),
    pL = comp(W.LIGHT, 'light', 'rspeedLight', Ll),
    pG = comp(W.GRAIN, 'grain', 'rspeedGrain', Lg);
  const bl = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
  const draw = (m, L, vs, fs, cmp, name) =>
    dev.createRenderPipeline({
      label: 'rspeed.' + name,
      layout: r.pipelineLayout([L]),
      vertex: { module: m, entryPoint: vs },
      fragment: {
        module: m,
        entryPoint: fs,
        targets: [
          { format: HDR, blend: { color: bl, alpha: bl } },
          { format: VEL, writeMask: 0 },
        ],
      },
      primitive: { topology: 'triangle-strip' },
      depthStencil: { format: DEPTH, depthWriteEnabled: false, depthCompare: cmp },
    });
  const mG = shader(dev, common + W.DRAWG, 'rspeed.draw'),
    mM = shader(dev, common + W.MARCH, 'rspeed.march');
  const pD = draw(mG, Ld, 'rspeedVsG', 'rspeedFsG', 'greater', 'draw'),
    pH = draw(shader(dev, common + W.COMP, 'rspeed.comp'), Lh, 'rspeedVsM', 'rspeedFsC', 'always', 'comp');
  const pM = dev.createRenderPipeline({
    label: 'rspeed.march',
    layout: r.pipelineLayout([Lm]),
    vertex: { module: mM, entryPoint: 'rspeedVsM' },
    fragment: { module: mM, entryPoint: 'rspeedFsM', targets: [{ format: HDR }] },
    primitive: { topology: 'triangle-strip' },
  });
  const pZ = dev.createRenderPipeline({
    label: 'rspeed.z',
    layout: r.pipelineLayout([Ld]),
    vertex: { module: mG, entryPoint: 'rspeedVsG' },
    fragment: { module: mG, entryPoint: 'rspeedFsZ', targets: [{ format: VEL }] },
    primitive: { topology: 'triangle-strip' },
    depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'greater' },
  });
  const gs = [W.GX, W.GY, W.GZ],
    nv = gs[0] * gs[1] * gs[2];
  const t3 = (size, format, usage) => dev.createTexture({ size, format, usage, dimension: '3d' });
  const vol = t3(gs, HDR, GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING).createView(),
    aux = t3(gs, HDR, GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING).createView();
  const nT = t3([NN, NN, NN], 'rgba8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST);
  dev.queue.writeTexture({ texture: nT }, noise3(11), { bytesPerRow: NN * 4, rowsPerImage: NN }, [NN, NN, NN]);
  const nV = nT.createView();
  const ub = buf(272, GPUBufferUsage.UNIFORM, 'rspeed.u'),
    U = new Float32Array(68);
  const lb = buf(MAXS * 4, ST, 'rspeed.live'),
    LV = new Uint32Array(MAXS);
  const cal = buf(32, ST | GPUBufferUsage.COPY_SRC, 'rspeed.cal'),
    acc = buf(nv * 8, ST, 'rspeed.acc'),
    db = buf(MAXD * 48, ST, 'rspeed.dust'),
    D = new Float32Array(MAXD * 12);
  const sb = buf(sim.segs.byteLength, ST, 'rspeed.seg', sim.segs.length ? sim.segs : null),
    ob = buf(MAXS * KG * 48, ST, 'rspeed.out');
  const gC = bg(Lc, ub, cal),
    gS = bg(Ls, ub, db, acc),
    gL = bg(Ll, ub, cal, acc, vol, aux),
    gG = bg(Lg, ub, cal, sb, ob, aux, lb),
    gD = bg(Ld, ub, ob, cal);
  let gM = null,
    dv = null,
    H = null;
  const target = () => {
    const w = Math.max(8, Math.round(r.width * P.res)),
      h = Math.max(8, Math.round(r.height * P.res));
    if (!H || H.w !== w || H.h !== h) {
      H?.t.destroy();
      const t = dev.createTexture({
        size: [w, h],
        format: HDR,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      const v = t.createView();
      H = { t, v, w, h, g: bg(Lh, ub, v) };
    }
    return H;
  };
  const T = new Float32Array(sim.n);
  let mx = 0;
  for (let i = 0; i < sim.n; i++) {
    T[i] = sim.segs[i * SEG + 3];
    mx = Math.max(mx, sim.segs[i * SEG + 7]);
  }
  const DT = Float32Array.from(sim.dust.map((d) => d.t0));
  const dmx = Math.max(0, ...sim.dust.map((d) => d.life));
  const VOX = sim.vox || [0.022, 0.03, 0.022];
  const state = { on: true, segs: 0, dust: 0, vox: 0 };
  let drawn = false,
    ext = [0, 0, 0];
  const o = new Float32Array(9);
  async function measure() {
    if (!state.dust || !gM) return null;
    const w = r.width,
      h = r.height,
      bpr = Math.ceil((w * 8) / 256) * 256;
    const half = (v) => {
      const e = (v >> 10) & 31,
        m = v & 1023,
        s = v & 0x8000 ? -1 : 1;
      return s * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24);
    };
    const read = async (fill, size, T_) => {
      const b = dev.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const e = dev.createCommandEncoder();
      fill(e, b);
      dev.queue.submit([e.finish()]);
      await b.mapAsync(GPUMapMode.READ);
      const d = new T_(b.getMappedRange().slice(0));
      b.unmap();
      b.destroy();
      return d;
    };
    const over = async (v) => {
      const c = dev.createTexture({
          size: [w, h],
          format: HDR,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
        }),
        m = dev.createTexture({ size: [w, h], format: VEL, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      const d = await read(
        (e, b) => {
          const p = e.beginRenderPass({
            colorAttachments: [
              { view: c.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [v, v, v, 0] },
              { view: m.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
            ],
            depthStencilAttachment: { view: r.views.depth, depthReadOnly: true },
          });
          p.setBindGroup(0, r.frameBG);
          p.setBindGroup(1, r.emptyBG);
          p.setPipeline(pH);
          p.setBindGroup(2, H.g);
          p.draw(4);
          p.end();
          e.copyTextureToBuffer({ texture: c }, { buffer: b, bytesPerRow: bpr }, [w, h]);
        },
        bpr * h,
        Uint16Array,
      );
      c.destroy();
      m.destroy();
      return d;
    };
    const K = await over(0),
      Wt = await over(1),
      C = await read((e, b) => e.copyBufferToBuffer(cal, 0, b, 0, 32), 32, Float32Array);
    const A = [],
      Lm = [],
      Y = (a, b, c) => 0.2126 * a + 0.7152 * b + 0.0722 * c;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * bpr) / 2 + x * 4;
        if (!K[i + 3]) continue;
        const g = half(K[i + 1]),
          op = 1 - (half(Wt[i + 1]) - g);
        if (op < 0.03) continue;
        A.push(op);
        if (op > 0.08) Lm.push(Y(half(K[i]), g, half(K[i + 2])) / op);
      }
    A.sort((p, q) => p - q);
    Lm.sort((p, q) => p - q);
    const pc = (a, f) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * f))] : 0),
      f2 = (v) => +v.toFixed(3);
    const lit = Y(C[0] + C[4], C[1] + C[5], C[2] + C[6]),
      sh = Y(C[4], C[5], C[6]);
    return {
      share: f2((100 * A.length) / (w * h)),
      op50: f2(pc(A, 0.5)),
      op90: f2(pc(A, 0.9)),
      opMax: f2(pc(A, 1)),
      under50: f2(A.filter((a) => a < 0.5).length / Math.max(1, A.length)),
      contrast: f2(pc(Lm, 0.9) / Math.max(pc(Lm, 0.1), 1e-5)),
      l10: f2(pc(Lm, 0.1) / lit),
      l90: f2(pc(Lm, 0.9) / lit),
      groundShade: f2(sh / lit),
      cal: Array.from(C, f2),
    };
  }
  return {
    name: 'rspeed',
    measure,
    order: 1302,
    fx: true,
    listed: true,
    state,
    update(f) {
      state.segs = state.dust = 0;
      const t = f.time,
        k = +P.k || 0;
      if (!state.on || k <= 0) return;
      const gains = [P.shake, P.step, P.launch];
      let a = lower(T, t - mx),
        b = lower(T, t),
        ns = 0;
      const G_ = sim.segs;
      for (let i = a; i < b && ns < MAXS; i++) {
        const q = i * SEG;
        if (T[i] + G_[q + 7] >= t && G_[q + 18] < k * gains[G_[q + 19]]) LV[ns++] = i;
      }
      if (ns) {
        a = LV[0];
        dev.queue.writeBuffer(lb, 0, LV, 0, ns);
      }
      let nd = 0;
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      let ev = 0;
      if (P.dust > 0)
        for (let i = lower(DT, t - dmx); i < DT.length && DT[i] <= t && nd < MAXD; i++) {
          const d = sim.dust[i];
          if (!dustAt(d, t, o)) continue;
          const x = o[7] * P.dust * k * gains[d.ev] * (d.ev === 0 ? P.shakeDust : 1);
          if (x <= 1e-6) continue;
          o[7] = x;
          D.set(o, nd * 12);
          nd++;
          ev = d.ev;
          for (let c = 0; c < 3; c++) {
            const e = o[3] + Math.abs(o[4 + c]);
            lo[c] = Math.min(lo[c], o[c] - e);
            hi[c] = Math.max(hi[c], o[c] + e);
          }
        }
      if (!ns && !nd) return;
      let vs = VOX[ev],
        org = [0, -100, 0],
        rect = [0, 0, 0, 0];
      ext = [0, 0, 0];
      let ref = ns ? [sim.segs[a * SEG], sim.segs[a * SEG + 1], sim.segs[a * SEG + 2]] : [0, 0, 0];
      if (nd) {
        const need = Math.max(...gs.map((g, c) => (hi[c] - lo[c]) / (g - 4)));
        while (vs < need) vs *= 1.25;
        org = lo.map((v) => (Math.floor(v / vs) - 1) * vs);
        ext = gs.map((g, c) => Math.min(g, Math.ceil((hi[c] - org[c]) / vs) + 2));
        ref = [0, 1, 2].map((c) => (lo[c] + hi[c]) / 2);
        const M = f.viewProj;
        let x0 = 1,
          y0 = 1,
          x1 = -1,
          y1 = -1,
          full = false;
        for (let i = 0; i < 8; i++) {
          const p = [0, 1, 2].map((c) => org[c] + ((i >> c) & 1) * ext[c] * vs);
          const w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15];
          if (w < 0.05) {
            full = true;
            break;
          }
          const x = (M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12]) / w,
            y = (M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13]) / w;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
        rect = full ? [-1, -1, 1, 1] : [x0, y0, x1, y1].map((v) => Math.max(-1, Math.min(1, v)));
        dev.queue.writeBuffer(db, 0, D, 0, nd * 12);
      }
      const F = face(t) || [
        [0, 0, 0],
        [0, 0, 0],
      ];
      const shk = (nd ? ev : G_[a * SEG + 19]) === 0,
        B = shk && body ? body(t) : null,
        Z = [0, -100, 0];
      const [b0, b1, b2, b3, gy] = B || [Z, Z, Z, Z, -100];
      U.set([
        t,
        a,
        ns,
        k,
        sim.wind[0],
        sim.wind[1],
        P.shutter,
        P.grains,
        P.size,
        P.glint,
        shk ? P.shakeLit : P.lit,
        P.shade,
        ...F[0],
        P.clear,
        ...F[1],
        P.clear * 0.75,
        ...org,
        vs,
        nd,
        P.dust,
        P.shadow,
        P.debug,
        ...ref,
        P.cover,
        ...ext,
        Math.min(64, P.steps),
        ...rect,
        P.fwd,
        P.detail,
        P.multi,
        ev === 0 ? 0.14 : 0.03,
        P.shake,
        P.step,
        P.launch,
        shk ? P.shakeSat : P.sat,
        target().w,
        H.h,
        shk ? P.shakeCap : P.cap,
        shk ? 1 : 0,
        ...b0,
        P.shakeBody,
        ...b1,
        gy,
        ...b2,
        P.shakeCrisp,
        ...b3,
        P.shakeCover,
      ]);
      dev.queue.writeBuffer(ub, 0, U);
      Object.assign(state, { segs: ns, dust: nd, vox: vs });
    },
    encodeTransparent(enc) {
      if (!state.segs && !state.dust) return;
      if (state.dust) enc.clearBuffer(acc);
      const c = enc.beginComputePass();
      c.setBindGroup(0, r.frameBG);
      c.setBindGroup(1, r.emptyBG);
      c.setPipeline(pC);
      c.setBindGroup(2, gC);
      c.dispatchWorkgroups(1);
      if (state.dust) {
        c.setPipeline(pS);
        c.setBindGroup(2, gS);
        c.dispatchWorkgroups(state.dust);
        c.setPipeline(pL);
        c.setBindGroup(2, gL);
        c.dispatchWorkgroups(...ext.map((e, i) => Math.min(gs[i] / 4, Math.ceil((e + 2) / 4))));
      }
      if (state.segs) {
        c.setPipeline(pG);
        c.setBindGroup(2, gG);
        c.dispatchWorkgroups(Math.ceil((state.segs * KG) / 64));
      }
      c.end();
      if (state.dust) {
        if (dv !== r.views.depth) {
          dv = r.views.depth;
          gM = bg(Lm, ub, vol, aux, nV, dv);
        }
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: H.v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
        });
        p.setBindGroup(0, r.frameBG);
        p.setBindGroup(1, r.emptyBG);
        p.setPipeline(pM);
        p.setBindGroup(2, gM);
        p.draw(4);
        p.end();
      }
    },
    drawTransparent(pass) {
      if (!state.segs && !state.dust) return;
      drawn = true;
      pass.setBindGroup(1, r.emptyBG);
      if (state.dust) {
        pass.setPipeline(pH);
        pass.setBindGroup(2, H.g);
        pass.draw(4);
      }
      if (state.segs) {
        pass.setPipeline(pD);
        pass.setBindGroup(2, gD);
        pass.draw(4, state.segs * KG);
      }
    },
    drawTransparentDepth(pass) {
      if (!state.segs || !drawn) return;
      drawn = false;
      pass.setPipeline(pZ);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, gD);
      pass.draw(4, state.segs * KG);
    },
  };
}
