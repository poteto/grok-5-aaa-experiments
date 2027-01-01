import { PERF } from './config.js';
import { drawOne } from './scene.js';

const STEPS = 5,
  SPAN = 0.1;

function planes(m) {
  const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]],
    w = row(3),
    x = row(0),
    y = row(1);
  return [
    w.map((v, i) => v + x[i]),
    w.map((v, i) => v - x[i]),
    w.map((v, i) => v + y[i]),
    w.map((v, i) => v - y[i]),
    row(2),
    w.map((v, i) => v - row(2)[i]),
  ].map((p) => {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return p.map((v) => v / l);
  });
}

export const sig = (G) => {
  let h = 2166136261;
  for (let i = 0; i < G.infoA.length; i++) h = Math.imul(h ^ G.infoA[i], 16777619);
  for (const o of G.objs) h = Math.imul(h ^ (o.instCount * 31 + o.indexCount), 16777619);
  return h >>> 0;
};

export function seedCuts(engine, r, starts, cameraAt) {
  const t = r.opts.tune || {},
    want = t.seed ?? (PERF.cutSeed && !engine.options?.capture);
  if (!want || r.gs !== undefined || !r._gsGuard) return;
  const render = r.render;
  r.render = function (cam, tt) {
    r.render = render;
    record(engine, r, starts, cameraAt, tt);
    return render.call(this, cam, tt);
  };
}
function record(engine, r, starts, cameraAt, now, limit = 16) {
  try {
    if (r.pipeLoader.on) r.pipeLoader.finish();
    if (!r.skyData) r._bakeSky();
    r._gsMain = true;
    r.visibleSet(planes(new Float32Array(16)));
    const G = r.gs;
    if (!G || !(G.cfg.keep > 0)) return 0;
    const T = r.temporal,
      saved = { ...T };
    const pose = (cam, tt, k) => {
      Object.assign(T, { reset: k === 0, frames: k * 3, dt: k ? SPAN / STEPS : 0 });
      for (const u of engine.updaters) u(tt, engine);
      r.time = tt;
      for (const h of r.frameHooks) h(cam, tt);
      r._writeFrame(cam, tt);
      return r.visibleSet(planes(r.viewProj)).filter((o) => !o.pl.transparent);
    };
    const draw = (cam, tt, k) => {
      const opq = pose(cam, tt, k),
        e = r.device.createCommandEncoder();
      const p = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: r.dview, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setBindGroup(0, r.frameBG);
      for (const o of opq)
        if (o.pl.pre) {
          p.setPipeline(o.pl.pre.prePipe);
          p.setBindGroup(1, o.matBG);
          drawOne(p, o);
        }
      for (const f of r.features) f.drawPrepass?.(p, r);
      p.end();
      G.postPrepass(e);
      r.device.queue.submit([e.finish()]);
    };
    const P = engine.bakes?.now('cuts'),
      M = P?.meta;
    const want = starts.slice(0, limit).filter(([a, b]) => Math.min(SPAN, (b - a) / 2) > 0);
    let pre =
      !!M &&
      G.on !== false &&
      M.nC === G.nC &&
      M.nB === G.nB &&
      M.objs === G.objs.length &&
      M.seeds.length === want.length &&
      M.seeds.every(
        (s, i) =>
          s.w === r.w &&
          s.h === r.h &&
          s.t0 === want[i][0] &&
          s.span === Math.min(SPAN, (want[i][1] - want[i][0]) / 2) &&
          P.seen[i]?.byteLength === G.seen.size,
      ) &&
      M.sig === sig(G);
    if (pre) {
      const frame = G.frame,
        F = r.frameData;
      const fits = (K) =>
        [F[136], F[137], F[138], r.camFwd[0], r.camFwd[1], r.camFwd[2], F[21]].every(
          (v, j) => Math.abs(v - K[j]) < 1e-3 * Math.max(1, Math.abs(K[j])),
        );
      try {
        pre = M.seeds.every((s, i) => {
          const off = new Set();
          for (let k = 0; k < STEPS; k++) {
            const tt = s.t0 + (s.span * 1.5 * k) / (STEPS - 1),
              cam = cameraAt(tt);
            if (!i && !k) {
              G.recording = true;
              G.fresh = true;
              try {
                draw(cam, tt, k);
              } finally {
                G.recording = false;
              }
            } else pose(cam, tt, k);
            if ((!k && !fits(s.K0)) || (k === STEPS - 1 && !fits(s.K1))) return false;
            for (const o of G.objs) if (!o.visible) off.add(o);
          }
          return off.size === s.off.length && s.off.every((j) => off.has(G.objs[j]));
        });
        if (pre)
          M.seeds.forEach((s, i) => {
            const buf = G._own(
              r.device.createBuffer({
                size: G.seen.size,
                usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
                label: 'perf-seed',
              }),
            );
            r.device.queue.writeBuffer(buf, 0, P.seen[i]);
            G.seeds.push({
              t0: s.t0,
              span: s.span,
              buf,
              w: s.w,
              h: s.h,
              off: s.off.map((j) => G.objs[j]),
              K0: s.K0,
              K1: s.K1,
            });
            G.bytes += buf.size;
          });
      } finally {
        Object.assign(T, saved);
        r.uvp = null;
        G.fresh = true;
        G.active = false;
        if (pre) for (const u of engine.updaters) u(now, engine);
      }
      if (pre) {
        engine.bakes.use('cuts');
        engine.bakes.warm = M.warm;
        engine.bakes.drop('cuts');
        return G.seeds.length;
      }
      G.frame = frame;
    }
    if (P) {
      engine.bakes.warm = M.warm;
      engine.bakes.drop('cuts');
    }
    try {
      for (const [a, b] of starts.slice(0, limit)) {
        const span = Math.min(SPAN, (b - a) / 2);
        if (!(span > 0)) continue;
        const cams = Array.from({ length: STEPS }, (_, k) => {
          const tt = a + (span * 1.5 * k) / (STEPS - 1);
          return { t: tt, cam: cameraAt(tt) };
        });
        G.addSeed(a, span, cams, draw);
      }
    } finally {
      Object.assign(T, saved);
      r.uvp = null;
      G.fresh = true;
      G.active = false;
      for (const u of engine.updaters) u(now, engine);
    }
    return G.seeds.length;
  } catch (err) {
    console.warn('perf: no recorded visibility for cuts:', err);
    if (r.gs) r.gs.seeds = [];
    return 0;
  } finally {
    r._gsMain = false;
  }
}
