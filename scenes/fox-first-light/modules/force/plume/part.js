import { loadBin } from '../../creature/keyed/finish.js';
import { shader, storageBuffer, uniformBuffer } from '../../../engine/gpu.js';
import { DEPTH_STATE, DEPTH_FORMAT, HDR_FORMAT, VEL_FORMAT } from '../../../engine/renderer.js';
import * as W from './wgsl.js';

function impactOf(world) {
  const fox = world.fox || {},
    mo = world.motion || {};
  const I = fox.impact || mo.impact;
  const evs = fox.contactEvents || mo.contactEvents || [];
  const ev = evs.find((e) => e.kind === 'impact');
  if (I && isFinite(I.t))
    return { t: I.t, p: I.position, dir: ev?.dir || (I.velocity ? [I.velocity[0], I.velocity[2]] : null) };
  if (ev) return { t: ev.t0, p: [ev.x, ev.y ?? 0, ev.z], dir: ev.dir };
  return null;
}
function shakeStart(world, t) {
  const b = world.fox?.beats || world.motion?.beats;
  const m = b?.moments?.shakeStart;
  if (isFinite(m) && m > t) return m;
  const L = Array.isArray(b) ? b : b?.beats;
  const s = L?.find?.((x) => x.id === 'shake');
  return s && s.t0 > t ? s.t0 : t + 2.55;
}

const CUT = 0;

function airGen(api) {
  const I = impactOf(api.world);
  const t0 = I ? I.t : api.tImp;
  if (!(t0 < 1e8)) return;
  const cut = api.P.plumeCut ?? CUT;
  if (!(cut > 0)) return;
  const a = t0 - 0.15,
    b = Math.min(t0 + cut, shakeStart(api.world, t0) - 0.03);
  const c = I ? I.p : [0, 0, 0];
  const near = (x, z) => Math.hypot(x - c[0], z - c[2]) < 2.0;
  let n = 0;
  api.keep(api.emits, (e) => {
    if (!(e[3] > a && e[3] < b && near(e[0], e[2]))) return true;
    n++;
    if (e.coat) {
      e.coat = (e.coat * Math.min(1, e[10])) / 0.001;
      e[10] = 0.001;
      e[11] = 0;
      return true;
    }
    return false;
  });
  api.keep(api.clumps, (k) => {
    if (k.t0 > a && k.t0 < b && near(k.p[0], k.p[2])) {
      if (k.vi >= 0 && k.att < k.t0) {
        k.end = k.t0;
        k.tl = k.t0;
        return true;
      }
      return false;
    }
    return true;
  });
  api.stat.plumeCut = n;
}

async function create(ctx) {
  const T0 = performance.now();
  const r = ctx.renderer,
    dev = ctx.device || r.device,
    world = ctx.world;
  const I = impactOf(world);
  if (!I) return null;
  let B = await loadBin(new URL('./plume.bin', import.meta.url));
  if (globalThis.__follow?.plume) {
    let d0 = I.dir && Math.hypot(I.dir[0], I.dir[1]) > 1e-3 ? I.dir : B.dir;
    const l0 = Math.hypot(d0[0], d0[1]);
    d0 = [d0[0] / l0, d0[1] / l0];
    B =
      (await globalThis.__follow.plume(
        B,
        world,
        I,
        [0, 1, 2].map((k) => B.O[k] + I.p[k] - B.ip[k]),
        d0,
        shakeStart(world, I.t),
      )) || B;
  }
  const N = B.N,
    hd = new Uint32Array(N * 4),
    sm = new Uint32Array(Math.max(4, B.total));
  const start = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const off = B.head[3 * i],
      w = B.head[3 * i + 1],
      n = w >>> 16;
    hd[4 * i] = off;
    hd[4 * i + 1] = w;
    hd[4 * i + 2] = B.head[3 * i + 2];
    start[i] = w & 0xffff;
    let x = 0,
      y = 0,
      z = 0;
    for (let k = off; k < off + n; k++) {
      x = (x + B.dx[k]) & 65535;
      y = (y + B.dy[k]) & 65535;
      z = (z + B.dz[k]) & 65535;
      sm[k] = ((x >> 5) | ((y >> 6) << 11) | ((z >> 5) << 21)) >>> 0;
    }
  }
  let dir = I.dir && Math.hypot(I.dir[0], I.dir[1]) > 1e-3 ? I.dir : B.dir;
  const dl = Math.hypot(dir[0], dir[1]);
  dir = [dir[0] / dl, dir[1] / dl];
  const O = [B.O[0] + I.p[0] - B.ip[0], B.O[1] + I.p[1] - B.ip[1], B.O[2] + I.p[2] - B.ip[2]];
  const ca = dir[0] * B.dir[0] + dir[1] * B.dir[1],
    sa = dir[1] * B.dir[0] - dir[0] * B.dir[1];
  const mapRef = (p) => {
    const x = p[0] - B.O[0],
      z = p[2] - B.O[2];
    return [O[0] + x * ca - z * sa, O[1] + p[1] - B.O[1], O[2] + x * sa + z * ca];
  };
  const shift = new Float32Array(33 * 4);
  let maxShift = 0;
  const ev = world.motion?.evaluate || world.fox?.evaluate;
  if (ev && B.ref)
    for (let k = 0; k < 33; k++) {
      const e = ev(I.t + k * 0.1) || {};
      if (!e.head || !e.com) break;
      const h = mapRef(B.ref.slice(6 * k, 6 * k + 3)),
        c = mapRef(B.ref.slice(6 * k + 3, 6 * k + 6));
      for (let a = 0; a < 3; a++) {
        let d = 0.6 * (e.head[a] - h[a]) + 0.4 * (e.com[a] - c[a]);
        if (Math.abs(d) < 0.004) d = 0;
        shift[4 * k + a] = Math.max(-0.5, Math.min(0.5, d));
        maxShift = Math.max(maxShift, Math.abs(d));
      }
    }
  const P = {
    on: 1,
    grains: 1,
    fine: 1,
    clumps: 1,
    density: 1.3,
    sun: 1,
    ambient: 1,
    shadow: 1,
    size: 1.0,
    fineSize: 1,
    impact: 1,
    pull: 0.6,
    glint: 1,
    spread: 1,
    multi: 0.1,
    warm: 0.65,
    rest: 0,
    shutter: 1 / 300,
    scale: 1,
    depth: 1,
    shift: 0,
    cover: 2.5,
    visFloor: 0.35,
    vel: 0.4,
    fade: 0.08,
  };
  const CS = GPUShaderStage.COMPUTE,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const lay = (spec, vis) =>
    dev.createBindGroupLayout({
      entries: spec.map((c, b) => ({
        binding: b,
        visibility: vis,
        ...(c === 'u'
          ? { buffer: { type: 'uniform' } }
          : c === 'r'
            ? { buffer: { type: 'read-only-storage' } }
            : c === 'w'
              ? { buffer: { type: 'storage' } }
              : c === 'o'
                ? { storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } }
                : c === 'd'
                  ? { texture: { sampleType: 'depth' } }
                  : { texture: { sampleType: 'float', viewDimension: '3d' } }),
      })),
    });
  const Ls = lay(['u', 'r', 'r', 'w'], CS),
    Ll = lay(['u', 'r', 'r', 'r', 'o'], CS),
    Ld = lay(['u', 'r', 'r', 't', 'd'], VF),
    Lz = lay(['u', 'r', 'r', 't'], VF);
  const base = r.commonWGSL + W.HEAD;
  const cp = (code, e, l) =>
    dev.createComputePipeline({
      label: 'plume.' + e,
      layout: r.pipelineLayout([l]),
      compute: { module: shader(dev, base + code, 'plume.' + e), entryPoint: e },
    });
  const pS = cp(W.SPLAT, 'splat', Ls),
    pL = cp(W.LIGHT, 'light', Ll);
  const mD = shader(dev, base + W.DRAW + W.FS, 'plume.draw'),
    mZ = shader(dev, base + W.DRAW + W.FSZ, 'plume.z');
  const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
  const pD = dev.createRenderPipeline({
    label: 'plume.draw',
    layout: r.pipelineLayout([Ld]),
    vertex: { module: mD, entryPoint: 'vs' },
    fragment: {
      module: mD,
      entryPoint: 'fs',
      targets: [
        { format: HDR_FORMAT, blend: { color: blend, alpha: blend } },
        { format: VEL_FORMAT, writeMask: 0 },
      ],
    },
    primitive: { topology: 'triangle-strip' },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'greater' },
  });
  const pZ = dev.createRenderPipeline({
    label: 'plume.z',
    layout: r.pipelineLayout([Lz]),
    vertex: { module: mZ, entryPoint: 'vs' },
    fragment: { module: mZ, entryPoint: 'fsZ', targets: [{ format: VEL_FORMAT }] },
    primitive: { topology: 'triangle-strip' },
    depthStencil: DEPTH_STATE,
  });
  const NU = 52 + 33 * 4,
    U = new Float32Array(NU);
  const ubo = uniformBuffer(dev, NU * 4, 'plume.u'),
    bH = storageBuffer(dev, hd, 'plume.h'),
    bS = storageBuffer(dev, sm, 'plume.s');
  const bA = dev.createBuffer({
    size: W.GX * W.GY * W.GZ * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const tex = dev.createTexture({
    size: [W.GX, W.GY, W.GZ],
    format: 'rgba16float',
    dimension: '3d',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  });
  const tv = tex.createView();
  const bg = (l, ...x) =>
    dev.createBindGroup({
      layout: l,
      entries: [ubo, bH, bS, ...x].map((e, i) => ({
        binding: i,
        resource: e instanceof GPUBuffer ? { buffer: e } : e,
      })),
    });
  const gS = bg(Ls, bA),
    gL = bg(Ll, bA, tv),
    gZ = bg(Lz, tv);
  let gD = null,
    dv = null;
  const vs = 0.045,
    g0 = [-0.15 - (vs * W.GX) / 2, -0.2, (-vs * W.GZ) / 2];
  const lower = (c, f) => {
    const [s, n] = B.ranges[c];
    let a = s,
      b = s + n;
    while (a < b) {
      const m = (a + b) >> 1;
      if (start[m] < f) a = m + 1;
      else b = m;
    }
    return a;
  };
  const win = (c, f) => {
    const a = c === 2 && P.rest > 0 ? B.ranges[c][0] : lower(c, f - B.maxLen[c] - 4),
      b = lower(c, f + 0.001);
    return [a, Math.max(0, b - a)];
  };
  let cnt = [0, 0, 0],
    nf = 0;
  const stats = {
    tracks: N,
    samples: B.total,
    maxShift: +maxShift.toFixed(3),
    loadMs: Math.round(performance.now() - T0),
  };
  const m = {
    name: 'plume',
    order: 21,
    fx: true,
    listed: true,
    params: P,
    stats,
    update(f) {
      const t = f.time - I.t + P.shift,
        fr = (t - B.t0) * B.hz;
      cnt = [0, 0, 0];
      nf = 0;
      if (!P.on || fr < 0) return;
      const A = win(1, fr),
        G = win(0, fr),
        C = win(2, fr);
      if (P.fine <= 0) A[1] = 0;
      if (P.grains <= 0) G[1] = 0;
      if (P.clumps <= 0) C[1] = 0;
      cnt = [A[1], G[1], C[1]];
      nf = A[1] + G[1] + C[1];
      stats.live = nf;
      if (!nf) return;
      U.set([
        ...O,
        B.t0,
        dir[0],
        dir[1],
        fr,
        B.hz,
        ...B.lo,
        B.step,
        ...B.ext,
        P.shutter,
        ...g0,
        vs,
        ...A,
        ...G,
        ...C,
        nf,
        P.scale,
        P.grains * B.gain[0],
        P.fine * B.gain[1],
        P.clumps,
        P.density,
        P.sun,
        P.ambient,
        P.shadow,
        P.size,
        P.fineSize,
        P.impact,
        P.pull,
        P.glint,
        P.spread,
        P.multi,
        P.warm,
        P.rest,
        P.cover,
        P.visFloor,
        P.vel,
        P.fade,
      ]);
      U.set(shift, 52);
      dev.queue.writeBuffer(ubo, 0, U);
    },
    encodeTransparent(enc) {
      if (!nf) return;
      enc.clearBuffer(bA);
      const c = enc.beginComputePass();
      c.setBindGroup(0, r.frameBG);
      c.setBindGroup(1, r.emptyBG);
      c.setPipeline(pS);
      c.setBindGroup(2, gS);
      c.dispatchWorkgroups(Math.ceil(nf / 64));
      c.setPipeline(pL);
      c.setBindGroup(2, gL);
      c.dispatchWorkgroups(W.GX / 4, W.GY / 4, W.GZ / 4);
      c.end();
    },
    drawTransparent(pass) {
      if (!nf) return;
      if (dv !== r.views.depth) {
        dv = r.views.depth;
        gD = bg(Ld, tv, dv);
      }
      pass.setPipeline(pD);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, gD);
      pass.draw(4, cnt[0] * W.KF + cnt[1] * W.KG + cnt[2] * W.KC);
    },
    drawTransparentDepth(pass) {
      if (!nf || !P.depth || !m.drawTransparent) return;
      const a = cnt[0] * W.KF,
        n = cnt[1] * W.KG + cnt[2] * W.KC;
      if (!n) return;
      pass.setPipeline(pZ);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, gZ);
      pass.draw(4, n, 0, a);
    },
    dispose() {
      for (const b of [ubo, bH, bS, bA, tex]) b.destroy();
    },
  };
  return m;
}

export const part = { name: 'plume', airGen, modules: [{ name: 'plume', create }] };
