import { buildHot } from './hot.js';
import { collectBursts } from './events.js';
import { bakeAtlas } from './atlas.js';
import { evalShader, hotShader, jetShader, jetSlots, JET_ROWS } from './shaders.js';
import { physicsAdapter } from './physics.js';

function lowerBound(a, x) {
  let lo = 0,
    hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] < x) lo = m + 1;
    else hi = m;
  }
  return lo;
}

export async function createParticles(E, shared = {}) {
  const t0 = performance.now();
  const g = E.g,
    dev = E.device || g.d,
    W = E.W,
    dur = E.duration || 30,
    seed = (E.seed ?? 1) | 0;
  const cfg = shared.config || {};
  const atlasP = bakeAtlas(g);
  atlasP.catch(() => {});
  const J = { n: 5, HZ: 8, JN: Math.ceil((dur + 24) * 8) };
  const phys = physicsAdapter(E);
  const core = E.wgsl('core');
  const lib = E.wgsl('core', ...(phys?.parts || []), ...(shared.parts || []));
  const occlusion = shared.occlusion || 'fn fxParticleT(p: vec3f) -> f32 { return 1.0; }';
  const hasHaze = /fn\s+lightHaze\s*\(/.test(lib);
  const mask = !!E.capture;
  const colorFmt = E.T?.color?.format || 'rgba16float';
  const targets = [
    {
      format: colorFmt,
      blend: {
        color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
        alpha: { srcFactor: 'zero', dstFactor: 'one' },
      },
    },
  ];
  const mx = { srcFactor: 'one', dstFactor: 'one', operation: 'max' };
  if (mask) targets.push({ format: 'r16float', blend: { color: mx, alpha: mx } });
  const compute = (n, c) => (E.compute ? E.compute(n, c) : g.compute('fx/' + n, c));
  const render = (n, c, o) => (E.render ? E.render(n, c, o) : g.render('fx/' + n, c, o));
  const ro = { targets, topology: 'triangle-strip', depthWrite: false, cmp: 'greater' };
  const pipes = Promise.all([
    compute(
      'particles-eval',
      evalShader({ lib, occlusion, hasHaze, gain: cfg.gain ?? 1, gpu: phys?.gpu || {}, look: cfg.hot, J }),
    ),
    render('particles-hot', hotShader(core, mask, cfg.hot), ro),
    render('particles-jet', jetShader(core, mask, cfg.hot, J), { targets, topology: 'triangle-strip', depth: false }),
    atlasP,
  ]);
  pipes.catch(() => {});
  await new Promise((r) => setTimeout(r, 0));
  const t1 = performance.now();
  const ev = collectBursts(E, shared, phys);
  const cams = [];
  try {
    for (let t = 0.7; E.film?.camera && t < dur; t += 1.5) {
      const c = E.film.camera(t),
        d = [0, 1, 2].map((k) => c.target[k] - c.position[k]),
        l = Math.hypot(...d) || 1,
        a = (c.fovY * Math.PI) / 180;
      cams.push({
        e: c.position,
        f: d.map((v) => v / l),
        cos: Math.cos(Math.min(1.2, a * 0.8)),
        pa: (2 * Math.tan(a / 2)) / 1080,
      });
    }
  } catch {
    cams.length = 0;
  }
  const hot = buildHot(W, seed, dur, cfg, ev.list, phys, cams);
  const peak = (b, life) => {
    let m = 64,
      j = 0;
    for (let i = 0; i < b.length; i++) {
      while (b[i] - b[j] > life) j++;
      m = Math.max(m, i - j + 1);
    }
    return Math.ceil((m + 1) / 64) * 64;
  };
  const maxHot = peak(hot.births, hot.maxLife + 0.1);
  const cpuMs = performance.now() - t1;
  const [pEval, pHot, pJet, tex] = await pipes;
  const ub = new ArrayBuffer(64),
    uu = new Uint32Array(ub),
    uf = new Float32Array(ub);
  const UB = g.ubo(64);
  const bufs = [];
  const sb = (d) => {
    const b = g.sbo(d.byteLength, d);
    bufs.push(b);
    return b;
  };
  const OUT = g.sbo(maxHot * 3 * 16);
  bufs.push(OUT, UB);
  const jd = new Float32Array(J.n * 8 + hot.jetTable.length);
  hot.jets.forEach((j, k) =>
    jd.set([j.x, hot.vent[1], j.z, j.r0, j.H, k * 0.37 + (seed % 7) * 0.11, k * 0.61, k * 1.9 + seed], k * 8),
  );
  jd.set(hot.jetTable, J.n * 8);
  const JB = sb(jd),
    JO = g.sbo(jetSlots(J, cfg.hot) * 16);
  bufs.push(JO);
  const map = {
    ...(shared.bindings || {}),
    fx_p_u: UB,
    fx_p_src: sb(hot.data),
    fx_p_out: OUT,
    fx_p_jet: JB,
    fx_p_jo: JO,
  };
  hot.data = hot.jetTable = null;
  let bEval = shared.bindMap ? null : pEval.bind(map),
    bHot = pHot.bind({ fx_p_u: UB, fx_p_in: OUT, fx_p_atlas: tex }),
    bJet = null,
    jdesc = null,
    desc = null;
  let nH = 0,
    groups = 0,
    dead = false;
  function resize(T) {
    if (dead) return;
    bJet = pJet.bind({ fx_p_jet: JB, fx_p_jv: JO, fx_p_atlas: tex, fx_p_depth: T.depth, fx_p_box: BOX });
    jdesc = {
      label: 'fx/particles-jet',
      colorAttachments: [
        { view: T.color.view, loadOp: 'load', storeOp: 'store' },
        ...(mask ? [{ view: T.fxMask.view, loadOp: 'load', storeOp: 'store' }] : []),
      ],
    };
    if (shared.bindMap) bEval = pEval.bind({ ...map, ...shared.bindMap(T) });
    const ca = [{ view: T.color.view, loadOp: 'load', storeOp: 'store' }];
    if (mask) ca.push({ view: T.fxMask.view, loadOp: 'load', storeOp: 'store' });
    desc = {
      label: 'fx/particles',
      colorAttachments: ca,
      depthStencilAttachment: { view: T.depth.view, depthReadOnly: true },
    };
  }
  const BOX = g.sbo(16),
    box = new Float32Array(4);
  bufs.push(BOX);
  function frameBox({ eye, f: fw, r: rt, u: up }) {
    const tx = Math.hypot(...rt),
      ty = Math.hypot(...up);
    let lo = [9, 9],
      hi = [-9, -9],
      behind = 0;
    for (let k = 0; k < 8; k++) {
      const v = [
        hot.vent[0] + (k & 1 ? 90 : -90) - eye[0],
        hot.vent[1] + (k & 2 ? 130 : -30) - eye[1],
        hot.vent[2] + (k & 4 ? 90 : -90) - eye[2],
      ];
      const z = v[0] * fw[0] + v[1] * fw[1] + v[2] * fw[2];
      if (z < 1) {
        behind++;
        continue;
      }
      const c = [
        (v[0] * rt[0] + v[1] * rt[1] + v[2] * rt[2]) / tx / (z * tx),
        (v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / ty / (z * ty),
      ];
      for (let i = 0; i < 2; i++) {
        lo[i] = Math.min(lo[i], c[i]);
        hi[i] = Math.max(hi[i], c[i]);
      }
    }
    if (behind === 8) {
      box.fill(0);
      return;
    }
    if (behind) {
      box.set([-1, -1, 1, 1]);
      return;
    }
    const cl = (x) => Math.min(1, Math.max(-1, x));
    box.set([cl(lo[0] - 0.2), cl(lo[1] - 0.25), cl(hi[0] + 0.2), cl(hi[1] + 0.25)]);
    if (box[3] <= box[1]) box.fill(0);
  }
  function update(f) {
    if (dead) return;
    frameBox(f.cam);
    dev.queue.writeBuffer(BOX, 0, box);
    const t = f.t;
    const h0 = lowerBound(hot.births, t - hot.maxLife - 0.05),
      h1 = lowerBound(hot.births, t + 1e-4);
    nH = Math.min(maxHot, h1 - h0);
    uu[0] = h0;
    uu[1] = nH;
    uf[8] = Math.min(1, Math.max(0.1, f.lens?.shutter ?? f.shotInfo?.shutter ?? 0.5)) / 24;
    groups = Math.ceil(Math.max(nH, J.n * JET_ROWS) / 64);
    dev.queue.writeBuffer(UB, 0, ub);
  }
  E.pass({
    stage: 'fx',
    name: 'particles',
    order: shared.order ?? 0,
    run(enc) {
      if (dead || !groups || !desc) return;
      const cp = enc.beginComputePass({ label: 'fx/particles-eval' });
      cp.setPipeline(pEval.pipe);
      cp.setBindGroup(0, bEval);
      cp.dispatchWorkgroups(groups);
      cp.end();
      let rp;
      if (box[2] > box[0]) {
        rp = enc.beginRenderPass(jdesc);
        rp.setPipeline(pJet.pipe);
        rp.setBindGroup(0, bJet);
        rp.draw(4);
        rp.end();
      }
      if (nH) {
        rp = enc.beginRenderPass(desc);
        rp.setPipeline(pHot.pipe);
        rp.setBindGroup(0, bHot);
        rp.draw(4, nH);
        rp.end();
      }
    },
  });
  if (E.T?.color) resize(E.T);
  const loadMs = performance.now() - t0;
  return {
    update,
    resize,
    phys,
    dispose() {
      if (dead) return;
      dead = true;
      for (const b of bufs) b.destroy();
      tex.destroy();
    },
    fountain: hot.fountain,
    bursts: ev.list,
    emberSources: hot.sources.map((s) => s.slice(0, 3)),
    stats: () => ({
      loadMs: Math.round(loadMs),
      cpuMs: Math.round(cpuMs),
      clasts: hot.nClast,
      embers: hot.n - hot.nClast,
      sources: hot.sources.length,
      rim: Math.round(hot.rim),
      dustSource: ev.source,
      bursts: ev.list.length,
      liveHot: nH,
    }),
  };
}
