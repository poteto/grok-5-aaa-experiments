import { tables } from '../reef/clod/cut.js';

const STEP = 1 / 60;

export function warmTimes(engine, D) {
  const sets = globalThis.frameSave?.seen?.sets;
  const spans = sets?.length
    ? sets.map((s) => [s.t0, s.t1, s.buf.size])
    : (engine.timeline?.shots || []).map((s) => [s.start, s.end, 0]);
  if (!spans.length) for (let k = 0; k < 8; k++) spans.push([(k * D) / 8, ((k + 1) * D) / 8, 0]);
  const out = [];
  for (const [a, b] of spans.sort((p, q) => p[2] - q[2]))
    for (const t of [a + 0.002, (a + b) / 2, b - 0.01]) if (t > 0.05 && t < D) out.push(t);
  return out;
}

export async function warmFilm(engine, D, at) {
  const d = engine.device,
    q = d.queue,
    t0 = performance.now();
  const tex = d.createTexture({
    label: 'warmFilm',
    size: [engine.width, engine.height],
    format: engine.outFormat,
    usage: GPUTextureUsage.RENDER_ATTACHMENT,
  });
  const index = engine.frameIndex,
    lod = globalThis.lod;
  const draw = (t) => {
    at(t);
    engine.renderFrame(STEP);
  };
  let n = 0;
  engine.offscreen = tex;
  try {
    if (lod?.sets) for (const s of lod.sets) if (s.H?.group) tables(s.H);
    draw(0);
    draw(0);
    await q.onSubmittedWorkDone();
    for (const t of warmTimes(engine, D)) {
      draw(t);
      if (++n % 3 === 0) await q.onSubmittedWorkDone();
    }
    lod?.warmCuts?.();
    draw(0);
    await q.onSubmittedWorkDone();
  } catch (e) {
    console.warn('warm-up left out:', e?.message || e);
  } finally {
    engine.offscreen = null;
    engine.frameIndex = index;
    engine.shadowCache?.refresh?.();
    engine.resetHistory?.();
    tex.destroy();
  }
  engine.warmed = { frames: n, ms: Math.round(performance.now() - t0) };
}
