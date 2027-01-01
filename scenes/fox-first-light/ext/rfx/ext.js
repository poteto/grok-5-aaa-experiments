import { shader } from '../../engine/gpu.js';
import { HDR_FORMAT, VEL_FORMAT, DEPTH_FORMAT } from '../../engine/renderer.js';
import * as W from './wgsl.js';
import { install } from './hook.js';
import { track, windows, schedule, release, sample, PLAN } from './shape.js';

const KNOBS = { k: 1, size: 1, light: 1, curl: 1, rise: 1 };
const FINE = {
  tau: 1.0,
  amb: 1.0,
  shadow: 5.5,
  g: 0.7,
  visFloor: 0.0,
  multi: 0.5,
  cap: 4.6,
  gain: 3.8,
  hue: 0.3,
  skyMix: 0.8,
  relief: 0.5,
  knee: 1.0,
  norm: 1.4,
  reach: 1,
  spread: 0.4,
  fall: 0.8,
  wind: 0.2,
  warp: 0.5,
  erode: 1.0,
  veil: 0.15,
  fine: 0.8,
  grain: 1.0,
  flow: 1.8,
  across: 0.6,
  steps: 40,
  res: 1.0,
  jitter: 0.6,
  early: 0,
  fit: 0.5,
  even: 0.25,
  srange: 0.04,
};

const hook = {
  hooked: [],
  gen: 0,
  draw: null,
  seen: false,
  view(r) {
    return (hook.blank ||= r.device
      .createTexture({ size: [1, 1], format: HDR_FORMAT, usage: GPUTextureUsage.TEXTURE_BINDING })
      .createView());
  },
};
let setOn = () => {};

function makeNoise(dev) {
  const N = 64;
  const t = dev.createTexture({
    size: [N, N, N],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    label: 'rfxNoise',
  });
  const v = t.createView();
  const p = dev.createComputePipeline({
    label: 'rfxNoise',
    layout: 'auto',
    compute: { module: shader(dev, W.NOISE, 'rfxNoise'), entryPoint: 'main' },
  });
  const e = dev.createCommandEncoder(),
    c = e.beginComputePass();
  c.setPipeline(p);
  c.setBindGroup(0, dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: v }] }));
  c.dispatchWorkgroups(N / 4, N / 4, N / 4);
  c.end();
  dev.queue.submit([e.finish()]);
  return v;
}

function create(ctx, api) {
  const r = ctx.renderer,
    dev = r.device,
    world = ctx.world,
    F = ctx.film || world.film;
  const fox = world.fox;
  if (!F || !fox) return null;
  const H = fox.hero;
  const ev = H?.evaluate ? (t) => H.evaluate(t) : H?.state ? (t) => H.state(t) : (t) => fox.evaluate(t);
  const opt = ctx.options?.rfx || {};
  const P = Object.assign(api.params, FINE, opt),
    K = P;
  const L0 = F.leap || {},
    C = F.cues || {};
  const num = (...a) => a.find(Number.isFinite);
  const L = {
    stop: num(L0.stop, C.stop, 7.02),
    gather: num(L0.gather, C.gather, 8.97),
    push: num(L0.push, C.push, 10.02),
    clear: num(L0.clear, C.headClear, 11.8),
    leave: num(L0.leave, C.leave, 13.84),
    shake: Array.isArray(L0.shake) ? L0.shake : [num(C.shakeStart, 12.47), num(C.shakeStop, 13.44)],
  };
  const ground = (x, z) => {
    const h = F.height ? F.height(x, z) : 0;
    return Number.isFinite(h) ? h : 0;
  };
  const T = track(ev);
  let Q = null,
    WIN = {},
    built = '';
  const build = () => {
    const shots = (F.shots || []).map((s) => ({ id: s.id, t0: s.t0, t1: s.t1 }));
    WIN = windows(shots, L);
    const w = r.settings.wind || [0.8, 0.6, 0.6],
      wl = Math.hypot(w[0], w[1]) || 1,
      ws = 0.4 * (w[2] || 0);
    built = [K.size, P.across].join();
    const plan = opt.plan || PLAN;
    Q = schedule(T, L, WIN, ground, plan).map((e) => {
      const cam = F.cameraAt(e.t + 0.2),
        p = T.at('nose', e.t);
      const view = [p[0] - cam.position[0], p[1] - cam.position[1], p[2] - cam.position[2]];
      const dist = Math.hypot(...view),
        fw = (2 * dist * Math.tan((cam.fovY * Math.PI) / 360) * 16) / 9;
      const fit = Math.min(1.35, Math.max(0.75, Math.pow(fw / 2.0, P.fit)));
      const q = release(e, T, {
        size: K.size * fit,
        view,
        across: P.across,
        ground,
        wind: [(w[0] / wl) * ws, 0, (w[1] / wl) * ws],
        seed: ctx.seed || 1,
      });
      q.fw = fw;
      return q;
    });
    info.events = Q.map((q) => ({
      shot: q.shot,
      t: +(F.toFilm ? F.toFilm(q.t) : q.t).toFixed(3),
      end: +(F.toFilm ? F.toFilm(q.end) : q.end).toFixed(3),
      size: +q.S.toFixed(2),
      fw: +q.fw.toFixed(2),
      dir: q.D.map((v) => +v.toFixed(2)),
    }));
    console.log('[rfx] breath', JSON.stringify(info.events));
  };
  const info = {
    params: P,
    events: [],
    live: [],
    get path() {
      return usePost() ? 'post' : 'transparent';
    },
    hooked: hook.hooked,
  };
  world.rfx = info;
  const common = r.commonWGSL;
  const has =
    !opt.plain && /fn flSunVisW\(/.test(common) && /fn flAirNearAt\(/.test(common) && /fn flAmbient\(/.test(common);
  const rl = has && /fn rlOn\(/.test(common);
  const base = common + W.HEAD + W.light(has, rl);
  const CS = GPUShaderStage.COMPUTE,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    FR = GPUShaderStage.FRAGMENT;
  const spec = (c) =>
    c === 'u'
      ? { buffer: { type: 'uniform' } }
      : c === 'd'
        ? { texture: { sampleType: 'depth' } }
        : c === '2'
          ? { texture: { sampleType: 'float' } }
          : c === 's'
            ? { sampler: {} }
            : c === 'o'
              ? { storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } }
              : { texture: { sampleType: 'float', viewDimension: '3d' } };
  const lay = (s, vis) =>
    dev.createBindGroupLayout({ entries: s.map((c, binding) => ({ binding, visibility: vis, ...spec(c) })) });
  const bg = (layout, res) =>
    dev.createBindGroup({
      layout,
      entries: res.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
    });
  const Lb = lay(['u', '3', 'o'], CS),
    Ll = lay(['u', '3', 'o'], CS),
    Lm = lay(['u', '3', '3', 'd', '3'], VF),
    Lo = lay(['2', 's'], FR);
  const cp = (code, e, l) =>
    dev.createComputePipeline({
      label: e,
      layout: r.pipelineLayout([l]),
      compute: { module: shader(dev, base + code, e), entryPoint: e },
    });
  const pB = cp(W.BUILD, 'rfxBuild', Lb),
    pL = cp(W.LIGHT, 'rfxLight', Ll);
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    blend = { color: over, alpha: over };
  const mM = shader(dev, base + W.MARCH, 'rfxMarch'),
    mO = shader(dev, W.OVER, 'rfxOver');
  const pM = dev.createRenderPipeline({
    label: 'rfxMarch',
    layout: r.pipelineLayout([Lm]),
    vertex: { module: mM, entryPoint: 'rfxVs' },
    fragment: { module: mM, entryPoint: 'rfxFs', targets: [{ format: HDR_FORMAT, blend }] },
    primitive: { topology: 'triangle-strip' },
  });
  const pO = dev.createRenderPipeline({
    label: 'rfxOver',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [Lo] }),
    vertex: { module: mO, entryPoint: 'rfxOvs' },
    fragment: {
      module: mO,
      entryPoint: 'rfxOfs',
      targets: [
        { format: HDR_FORMAT, blend },
        { format: VEL_FORMAT, writeMask: 0 },
      ],
    },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'always' },
  });
  const PER = (W.PV + W.NK * W.KV) * 4,
    NU = W.GV * 4 + PER * W.MAXP,
    U = new Float32Array(NU);
  const ubo = dev.createBuffer({
    size: NU * 4,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    label: 'rfxU',
  });
  const vol = (s, label) =>
    dev
      .createTexture({
        size: [s[0], s[1], s[2] * W.MAXP],
        format: 'rgba16float',
        dimension: '3d',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        label,
      })
      .createView();
  const vD = vol(W.G, 'rfxD'),
    vL = vol(W.LG, 'rfxL'),
    vN = makeNoise(dev);
  const gB = bg(Lb, [ubo, vN, vD]),
    gL = bg(Ll, [ubo, vD, vL]);
  let tg = null,
    dirty = false,
    n = 0,
    on = true,
    rect = null;
  const ensure = () => {
    const sc = Math.min(1, Math.max(0.25, P.res));
    const w = Math.max(1, Math.round((r.outW || r.width) * sc)),
      h = Math.max(1, Math.round((r.outH || r.height) * sc));
    if (tg && tg.w === w && tg.h === h) return tg;
    tg?.tex.destroy();
    const tex = dev.createTexture({
      size: [w, h],
      format: HDR_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
      label: 'rfxLayer',
    });
    tg = { w, h, tex, v: tex.createView(), dv: null };
    tg.gO = bg(Lo, [tg.v, r.linearSmp]);
    hook.gen++;
    dirty = false;
    return tg;
  };
  hook.view = () => ensure().v;
  info.layer = () => tg;
  info.measure = async () => {
    if (!tg || !dirty || !n) return null;
    const { w, h } = tg,
      bpr = Math.ceil((w * 8) / 256) * 256;
    const hf = (v) => {
      const s = v & 0x8000 ? -1 : 1,
        x = (v >> 10) & 31,
        m = v & 1023;
      return s * (x === 0 ? (m / 1024) * 2 ** -14 : (1 + m / 1024) * 2 ** (x - 15));
    };
    const over = async (bgv) => {
      const tex = dev.createTexture({
        size: [w, h],
        format: HDR_FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
      const b = dev.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const e = dev.createCommandEncoder();
      const p = e.beginRenderPass({
        colorAttachments: [
          { view: tex.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [bgv, bgv, bgv, 0] },
        ],
      });
      p.setPipeline(pM);
      p.setBindGroup(0, r.frameBG);
      p.setBindGroup(1, r.emptyBG);
      p.setBindGroup(2, tg.gM);
      p.draw(4, n);
      p.end();
      e.copyTextureToBuffer({ texture: tex }, { buffer: b, bytesPerRow: bpr }, [w, h]);
      dev.queue.submit([e.finish()]);
      await b.mapAsync(GPUMapMode.READ);
      const d = new Uint16Array(b.getMappedRange().slice(0));
      b.unmap();
      b.destroy();
      tex.destroy();
      return d;
    };
    const K0 = await over(0),
      W1 = await over(1);
    const A = [],
      Lm = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * bpr) / 2 + x * 4;
        if (!K0[i + 3]) continue;
        const g = hf(K0[i + 1]),
          op = 1 - (hf(W1[i + 1]) - g);
        if (op < 0.02) continue;
        A.push(op);
        if (op > 0.1) Lm.push((0.2126 * hf(K0[i]) + 0.7152 * g + 0.0722 * hf(K0[i + 2])) / op);
      }
    A.sort((p, q) => p - q);
    Lm.sort((p, q) => p - q);
    const pc = (a, f) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * f))] : 0),
      tau = (a) => +(-Math.log(1 - Math.min(a, 0.999))).toFixed(2);
    const share = (th) => +((100 * A.filter((a) => a > th).length) / (w * h)).toFixed(2);
    return {
      cover05: share(0.05),
      cover10: share(0.1),
      cover25: share(0.25),
      tau50: tau(pc(A, 0.5)),
      tau90: tau(pc(A, 0.9)),
      tau99: tau(pc(A, 0.99)),
      tauMax: tau(pc(A, 1)),
      translucent: A.length ? +(A.filter((a) => a < 0.5).length / A.length).toFixed(2) : 0,
      lum10: +pc(Lm, 0.1).toFixed(3),
      lum50: +pc(Lm, 0.5).toFixed(3),
      lum90: +pc(Lm, 0.9).toFixed(3),
    };
  };
  const usePost = () => hook.hooked.length > 0 && !P.early && !fell;
  let fell = false,
    waited = 0;
  function project(m, lo, hi) {
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9;
    for (let c = 0; c < 8; c++) {
      const x = c & 1 ? hi[0] : lo[0],
        y = c & 2 ? hi[1] : lo[1],
        z = c & 4 ? hi[2] : lo[2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w < 0.05) return [-1, -1, 1, 1];
      const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
        v = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
      x0 = Math.min(x0, u);
      x1 = Math.max(x1, u);
      y0 = Math.min(y0, v);
      y1 = Math.max(y1, v);
    }
    if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) return null;
    return [Math.max(-1, x0), Math.max(-1, y0), Math.min(1, x1), Math.min(1, y1)];
  }
  function evenOf(q, sun) {
    const key = [P.srange, P.even, P.reach, P.spread, P.fall, K.curl, K.rise, P.wind].join();
    if (q.evenKey === key) return q.even;
    const s = sample(q, q.t + q.emit * 0.7, {
      reach: P.reach,
      rise: K.rise,
      wind: P.wind,
      curl: K.curl,
      spread: P.spread,
      fall: P.fall,
    });
    if (!s) return 1;
    const sp = s.spine.filter((p) => p.w > 0.03),
      Lr = P.srange * q.S;
    const dens = (x, y, z) => {
      let m = 0;
      for (let i = 0; i + 1 < sp.length; i++) {
        const A = sp[i],
          B = sp[i + 1],
          bx = B.x[0] - A.x[0],
          by = B.x[1] - A.x[1],
          bz = B.x[2] - A.x[2];
        const h = Math.min(
          1,
          Math.max(
            0,
            ((x - A.x[0]) * bx + (y - A.x[1]) * by + (z - A.x[2]) * bz) / Math.max(bx * bx + by * by + bz * bz, 1e-10),
          ),
        );
        const dx = x - A.x[0] - bx * h,
          dy = y - A.x[1] - by * h,
          dz = z - A.x[2] - bz * h,
          rr = A.rad + (B.rad - A.rad) * h;
        m = Math.max(m, ((A.w + (B.w - A.w) * h) * Math.exp((-1.6 * (dx * dx + dy * dy + dz * dz)) / (rr * rr))) / rr);
      }
      return m;
    };
    let along = 0,
      cnt = 0;
    for (let i = 0; i < sp.length; i += 2) {
      const p = sp[i];
      let col = 0;
      for (let k = 0; k < 10; k++) {
        const d = (k + 0.5) * Lr * 0.3;
        col += dens(p.x[0] + sun[0] * d, p.x[1] + sun[1] * d, p.x[2] + sun[2] * d) * Lr * 0.3 * Math.exp(-d / Lr);
      }
      along += (col / 1.4) * p.w;
      cnt += p.w;
    }
    const even = cnt > 0 ? Math.min(4, Math.max(0.4, P.even / Math.max(along / cnt, 0.05))) : 1;
    q.evenKey = key;
    q.even = even;
    return even;
  }
  function update(f) {
    n = 0;
    info.live = [];
    if (!Q || built !== [K.size, P.across].join()) build();
    if (!on || !(K.k > 0)) return;
    const t = f.time,
      cam = f.cam.position;
    const live = [];
    for (const q of Q) {
      if (t <= q.t || t >= q.end) continue;
      const s = sample(q, t, {
        reach: P.reach,
        rise: K.rise,
        wind: P.wind,
        curl: K.curl,
        spread: P.spread,
        fall: P.fall,
      });
      if (s) live.push(s);
    }
    if (!live.length) return;
    const G = ensure();
    U.set([
      K.k,
      K.light,
      P.amb,
      P.shadow / Math.max(0.3, K.k * P.tau),
      P.g,
      P.visFloor,
      P.multi,
      P.cap,
      G.w,
      G.h,
      1 / G.w,
      1 / G.h,
      P.jitter,
      P.knee * K.k,
      P.srange,
      0,
      P.gain,
      P.hue,
      P.skyMix,
      P.relief,
    ]);
    rect = [1, 1, -1, -1];
    for (const s of live) s.d = Math.hypot(s.q.p0[0] - cam[0], s.q.p0[2] - cam[2]);
    live.sort((a, b) => b.d - a.d);
    const sun = r.sun?.dir || [0.8, 0.1, -0.5];
    for (const s of live) {
      if (n >= W.MAXP) break;
      const q = s.q,
        lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9],
        c = [0, 0, 0];
      let cw = 0;
      const grow = (p) => {
        const m = p.rad * (2.1 + P.warp * 0.8);
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], p.x[k] - m);
          hi[k] = Math.max(hi[k], p.x[k] + m);
          c[k] += p.x[k] * p.w * p.rad;
        }
        cw += p.w * p.rad;
      };
      const segs = [];
      const chain = (L, kind) => {
        for (let i = 0; i + 1 < L.length; i++)
          if (L[i].w > 0.008 || L[i + 1].w > 0.008) {
            segs.push([L[i], L[i + 1], kind]);
            grow(L[i]);
            grow(L[i + 1]);
          }
      };
      chain(s.spine, 0);
      s.wisps.forEach((w) => chain(w, 1));
      if (cw <= 0) continue;
      const R = project(f.viewProjNJ, lo, hi);
      if (!R) continue;
      const ex = hi.map((v, k) => v - lo[k]);
      const sig = (P.tau * K.k * P.norm) / (1.4 * W.RREF * q.S);
      const o = W.GV * 4 + n * PER;
      const px = Math.max((R[2] - R[0]) * G.w, (R[3] - R[1]) * G.h) * 0.5;
      const j = Math.min(segs.length, W.NK);
      for (let i = 0; i < j; i++) {
        const [A, B, kind] = segs[i];
        U.set([...A.x, A.rad, ...B.x, B.rad, A.w, B.w, A.lf, B.lf, kind, 0, A.m, B.m], o + W.PV * 4 + i * 16);
      }
      const dr = 0.12 * q.S * q.reach * P.reach * s.age;
      const even = evenOf(q, sun);
      U.set(
        [
          ...lo,
          sig,
          ...ex,
          j,
          ...R,
          c[0] / cw,
          c[1] / cw,
          c[2] / cw,
          s.age,
          ...q.D,
          q.seed,
          q.gy,
          Math.round(Math.min(P.steps, Math.max(24, px / 2.5))),
          (7.0 / q.S) * P.grain,
          q.S,
          P.warp,
          P.erode,
          P.veil,
          P.fine,
          q.p0[0] + q.D[0] * dr,
          q.p0[1] + q.D[1] * dr,
          q.p0[2] + q.D[2] * dr,
          P.flow,
          sun[0],
          sun[1],
          sun[2],
          even,
        ],
        o,
      );
      rect = [Math.min(rect[0], R[0]), Math.min(rect[1], R[1]), Math.max(rect[2], R[2]), Math.max(rect[3], R[3])];
      info.live.push({ shot: q.shot, age: s.age, rect: R });
      n++;
    }
    if (n) dev.queue.writeBuffer(ubo, 0, U, 0, W.GV * 4 + n * PER);
  }
  function draw(enc, act) {
    if (!act && !dirty) return;
    const G = ensure();
    if (act) {
      if (G.dv !== r.views.depth) {
        G.dv = r.views.depth;
        G.gM = bg(Lm, [ubo, vD, vL, G.dv, vN]);
      }
      const c = enc.beginComputePass({ label: 'rfxBuild' });
      c.setBindGroup(0, r.frameBG);
      c.setBindGroup(1, r.emptyBG);
      c.setPipeline(pB);
      c.setBindGroup(2, gB);
      c.dispatchWorkgroups(W.G[0] / 4, W.G[1] / 4, (W.G[2] / 4) * n);
      c.setPipeline(pL);
      c.setBindGroup(2, gL);
      c.dispatchWorkgroups(W.LG[0] / 4, W.LG[1] / 4, (W.LG[2] / 4) * n);
      c.end();
    }
    const p = enc.beginRenderPass({
      label: 'rfxMarch',
      colorAttachments: [{ view: G.v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    if (act) {
      p.setPipeline(pM);
      p.setBindGroup(0, r.frameBG);
      p.setBindGroup(1, r.emptyBG);
      p.setBindGroup(2, G.gM);
      p.draw(4, n);
    }
    p.end();
    dirty = act;
  }
  const active = () => n > 0 && !mod._off && !!mod.encodeTransparent;
  hook.draw = (enc) => draw(enc, active());
  const mod = {
    name: 'rfx',
    order: 65,
    fx: true,
    update,
    encodeTransparent(enc, f) {
      if (!fell && !hook.seen && hook.hooked.length && !f.skipPost && ++waited > 3) fell = true;
      if (hook.seen) fell = false;
      if (!usePost()) draw(enc, active());
    },
    drawTransparent(pass) {
      if (usePost() || !dirty || !tg) return;
      const x0 = Math.max(0, Math.floor((rect[0] * 0.5 + 0.5) * r.width) - 2),
        x1 = Math.min(r.width, Math.ceil((rect[2] * 0.5 + 0.5) * r.width) + 2);
      const y0 = Math.max(0, Math.floor((0.5 - rect[3] * 0.5) * r.height) - 2),
        y1 = Math.min(r.height, Math.ceil((0.5 - rect[1] * 0.5) * r.height) + 2);
      if (x1 <= x0 || y1 <= y0) return;
      pass.setScissorRect(x0, y0, x1 - x0, y1 - y0);
      pass.setPipeline(pO);
      pass.setBindGroup(0, tg.gO);
      pass.draw(3);
      pass.setScissorRect(0, 0, r.width, r.height);
      pass.setBindGroup(0, r.frameBG);
    },
  };
  setOn = (v) => {
    on = v;
  };
  return mod;
}

export const ext = {
  name: 'rfx',
  order: 1100,
  knobs: KNOBS,
  early(ctx) {
    if (ctx.options?.rfx !== false) install(hook);
  },
  create(ctx, api) {
    if (ctx.options?.rfx === false) return null;
    try {
      return create(ctx, api);
    } catch (e) {
      console.error('[rfx] failed', e?.stack || e);
      return null;
    }
  },
  off(v) {
    setOn(!!v);
  },
};
