import { createDevice } from '../../engine/gpu.js';
import { PipelineBroker } from '../../engine/pipeline-broker.js';
import { loadPipes } from './pipes.js';
import { startEarly, fits } from './early.js';
import { prefetch, redirect } from './fetch.js';
import { lateImages, holdLate } from './late.js';
import { PIPES, LATE } from './plan.js';
import { countMemory } from './mem.js';
import { breathe } from './breathe.js';

const ROOT = new URL('../../', import.meta.url);

export function begin(options = {}) {
  const t0 = performance.now(),
    tune = {};
  let other = false;
  try {
    for (const [k, v] of new URLSearchParams(location.search)) {
      if (k.startsWith('t.')) tune[k.slice(2)] = isNaN(+v) ? v : +v;
      else if (k.startsWith('l.')) other = true;
    }
  } catch (e) {}
  if (Object.keys(tune).some((k) => k.startsWith('fast')))
    try {
      const u = new URL(location.href);
      for (const k of Object.keys(tune)) if (k.startsWith('fast')) u.searchParams.delete('t.' + k);
      history.replaceState(history.state, '', u);
    } catch (e) {
      /* kept */
    }
  const rec = globalThis.__fastRec;
  const probe = !!rec?.probe;
  const plain =
    Object.keys(tune).every((k) => k.startsWith('fast')) &&
    !other &&
    (options.seed ?? 1) == 1 &&
    !options.capture &&
    !options.renderer &&
    !options.lighting &&
    (options.quality || 'high') === 'high' &&
    tune.fast !== 0;
  const boot = { t0, tune, plain: plain && !rec, marks: {} };
  const mark = (boot.mark = (n) => {
    boot.marks[n] = Math.round(performance.now() - t0);
  });
  redirect();
  const pipes = boot.plain && PIPES ? loadPipes(new URL(PIPES, ROOT)) : Promise.resolve(null);
  boot.data = (boot.plain || probe) && tune.fastfetch !== 0 ? prefetch(tune, pipes) : null;
  globalThis.fastNeed = boot.data ? boot.data.need : null;
  globalThis.fastBreathe = boot.plain && tune.fasty !== 0 ? breathe : null;
  globalThis.fastMark = mark;
  if (boot.data && LATE?.length && tune.fastlate !== 0) {
    boot.late = boot.data.late = lateImages(LATE, ROOT, (e) => boot.data.blob(e.href));
    boot.late.force = tune.fastlate === 2;
  }
  boot.ready = (async () => {
    const dev = await createDevice();
    mark('device');
    boot.mem = countMemory(dev.device);
    const broker = new PipelineBroker(dev.device, {
      debug: globalThis.BROKER_DEBUG,
      sideDevice: () => createDevice(true),
    });
    if (rec) rec.attach(broker, dev.features);
    if (boot.late) holdLate(broker, boot.late);
    if (boot.data) broker.fastNeed = () => boot.data.needAll(false);
    const R = await pipes;
    mark('pipes');
    if (fits(R, dev.features)) {
      try {
        startEarly(broker, R, tune);
        mark('early');
      } catch (e) {}
    }
    return { ...dev, broker, t0 };
  })();
  boot.ready.catch(() => {});
  boot.end = () => {
    boot.late?.stop();
    boot.data?.stop();
    globalThis.fastNeed = null;
    globalThis.fastBreathe = null;
    globalThis.fastMark = null;
  };
  boot.abort = () => {
    boot.end();
    boot.ready.then(
      (x) => {
        x.broker.stop();
        x.device.destroy();
      },
      () => {},
    );
  };
  return boot;
}
