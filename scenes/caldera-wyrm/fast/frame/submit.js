const AT = new Set(['creature/skin', 'lod-rock/gather', 'perf/shade', 'fx/column']);
export function submitter(E, passes) {
  if (E.capture || E.ctx?.options?.noFrameSubmit) return null;
  return (p, i, f, off) => {
    const end = p.st === 1 && passes[i + 1]?.st === 2;
    if (!end && (off || !AT.has(p.name))) return;
    E.device.queue.submit([f.encoder.finish()]);
    f.encoder = E.device.createCommandEncoder();
  };
}
