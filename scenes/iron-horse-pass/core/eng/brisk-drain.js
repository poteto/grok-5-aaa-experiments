//
//
export async function briskDrain(dev, query, o = {}) {
  const S = ((globalThis.__briskStats ||= {}).drain = { on: 0, ms: 0 });
  o ||= {};
  if (
    query.get('brisk.drain') === '0' ||
    query.get('brisk') === '0' ||
    globalThis.__swiftRecPipes ||
    o.baking ||
    o.quality === 'ref' ||
    query.get('q') === 'ref' ||
    o.isolate ||
    o.debug ||
    query.has('isolate')
  )
    return;
  S.on = 1;
  const t0 = performance.now();
  try {
    await dev.queue.onSubmittedWorkDone();
  } catch {}
  S.ms = Math.round(performance.now() - t0);
}
