export async function world(S) {
  const o = S && S.opts && S.opts.lodstall;
  if (o === 0 || o === false || o === '0' || !S || !S.stall2 || typeof GPUDevice === 'undefined') {
    if (globalThis.__lodstall) globalThis.__lodstall.on = false;
    return;
  }
  const run = async () => {
    try {
      const [E, P] = await Promise.all([import('./lodstall/engine.js'), import('./lodstall/parts/index.js')]);
      E.arm(S, o && typeof o === 'object' ? o : {}, P.parts);
    } catch (e) {
      console.error('lodstall: unavailable (' + (e.stack || e) + ')');
    }
  };
  if (S.stall2.fastBoot) {
    (S.__deferLod ||= []).push(run);
    return;
  }
  await run();
}
