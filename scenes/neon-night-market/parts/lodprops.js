export async function world(S) {
  if (S && S.stall2Props && typeof GPUBufferUsage !== 'undefined') {
    const go = async () => {
      try {
        (await import('./dense/produce/index.js')).setup(S);
      } catch (e) {
        console.warn('dense produce off: ' + e);
      }
    };
    if (S.stall2 && S.stall2.fastBoot) (S.__deferLod ||= []).push(go);
    else await go();
  }
  const o = S.opts && S.opts.lodprops;
  if (o === 0 || o === false || o === '0' || typeof GPUBufferUsage === 'undefined') return;
  const run = async () => {
    try {
      const M = await import('./lodprops/main.js');
      await M.setup(S);
      if (globalThis.__lodprops && !(S.stall2 && S.stall2.R && String(S.stall2.R.makePass).includes('__lodstall')))
        globalThis.__lodprops.host = (await import('./lodprops/host.js')).makeHost;
    } catch (e) {
      console.error('lodprops: ' + (e.stack || e));
    }
  };
  if (S.stall2 && S.stall2.fastBoot) {
    (S.__deferLod ||= []).push(run);
    return;
  }
  await run();
}
