// Entry of the pipeline helpers. Imported before the engine so its hooks sit beneath the engine's own.
import { CFG } from './cfg.js';
import * as P from './pipes.js';

const G = globalThis,
  opt = { ...(CFG.opt || {}), ...(G.__pipesOpt || G.__jfOpt || {}) };
const stats = ((G.__fast ||= {}).pipes = { key: CFG.key, on: false });
let end = () => {},
  used = false,
  rec = null;

try {
  if (G.__pipesRec) {
    const R = G.__pipesRec;
    rec = R.pipes = P.record();
    if (G.__pipesBufs) R.bufs = G.__pipesBufs(rec.isResolve);
    R.fit = [];
    G.__pipesFit = (src, scene) => {
      R.fit.push({ src, scene, noChars: G.__pipesChars === false });
    };
  } else if (
    CFG.key &&
    !opt.off &&
    !opt.nopipes &&
    !(G.__cfg && Object.keys(G.__cfg).length) &&
    !G.__lightBake &&
    !G.__recordPipes &&
    !G.__inCoverRecord &&
    !/[?&]use=/.test(G.location?.search || '')
  ) {
    stats.on = true;
    stats.t0 = performance.now();
    const d = P.fetchSet(new URL('pipes.bin', import.meta.url).href).catch((e) => {
      console.warn('join-fast: ' + e.message);
      return null;
    });
    const primeP = CFG.prime
      ? import('../../lib/prime.js').then(
          (m) => m.primePipelines,
          () => null,
        )
      : Promise.resolve(null);
    let prime = null;
    end = P.start(
      Promise.all([d, primeP]).then(([c, p]) => {
        prime = p;
        return c;
      }),
      stats,
      (F) => (prime ? prime(F) : null),
      opt,
    );
    if (!opt.nofit)
      d.then((c) => {
        if (c?.fit) G.__pipesFit = P.fitCache(c.fit, stats);
      });
  }
} catch (e) {
  console.warn('join-fast: ' + e.message);
  stats.on = false;
}

export async function mount(inner, canvas, o = {}) {
  if (used || (o?.seed !== undefined && o.seed !== 1) || (o?.use && Object.keys(o.use).length)) {
    if (!used) {
      end();
      used = true;
      stats.on = false;
      G.__pipesFit = null;
    }
    return inner(canvas, o);
  }
  used = true;
  let ctl;
  try {
    ctl = await inner(canvas, o);
  } finally {
    end();
    delete stats.t0;
    if (!rec) G.__pipesFit = null;
  }
  if (rec) rec.phase = 'after';
  return ctl;
}
