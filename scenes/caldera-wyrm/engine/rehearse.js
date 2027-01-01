export const REHEARSE = { shots: [3, 6], after: [0.3, 1.6], fold: 1.4, repeat: 30, sweep: 3 };

export function moments(shots, duration, touchdown) {
  const pick =
    shots.length > 6
      ? REHEARSE.shots.map((i) => shots[i])
      : shots.filter((_, i) => i % Math.ceil(shots.length / 3) === 0);
  const out = pick.map((s) => (s.start + s.end) / 2);
  if (Number.isFinite(touchdown))
    for (const d of REHEARSE.after) if (touchdown + d < duration - 0.1) out.push(touchdown + d);
  return out.sort((a, b) => a - b);
}

export function cpuMoments(duration, touchdown) {
  const out = [];
  for (let t = REHEARSE.sweep / 2; t < duration; t += REHEARSE.sweep) out.push(t);
  if (Number.isFinite(touchdown))
    for (let i = 0; i < REHEARSE.repeat; i++) {
      const t = touchdown + REHEARSE.fold + i / 40;
      if (t < duration) out.push(t);
    }
  return out;
}

export async function rehearse({ shots, duration, touchdown, draw, done, cpu }) {
  const t0 = performance.now();
  let n = 0;
  for (const t of moments(shots, duration, touchdown)) {
    await draw(t);
    await draw(t + 1 / 60);
    n += 2;
    if (n % 8 === 0) await done();
  }
  if (cpu) for (const t of cpuMoments(duration, touchdown)) cpu(t);
  await done();
  return { frames: n, ms: Math.round(performance.now() - t0) };
}
