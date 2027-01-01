const at = (p) => new URL(p, import.meta.url).href;
const L = Promise.all([
  import(at('../../modules/creature/load.js')),
  import('./force.js'),
  import('./aside.js').catch(() => null),
]);
L.catch(() => {});

let job = null,
  asked = false;
async function run(o, cfg) {
  const [{ generate }, F, A] = await L;
  F.skipForce(!!cfg.lean);
  if (cfg.aside) A?.armAside();
  const r = await generate(o),
    bufs = new Set();
  const walk = (o) => {
    if (o instanceof ArrayBuffer) bufs.add(o);
    else if (ArrayBuffer.isView(o)) {
      if (o.buffer instanceof ArrayBuffer) bufs.add(o.buffer);
    } else if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object')
      for (const k in o) {
        if (typeof o[k] === 'function') throw new Error('fn');
        walk(o[k]);
      }
  };
  walk(r.packed);
  walk(r.spec);
  if (cfg.tell && r.ms) r.ms.fxload = { lean: F.skipped(), ...(A?.report || {}) };
  return [r, [...bufs]];
}
const begin = (o, cfg) => (job = run(o, cfg).catch((err) => [{ error: String(err.stack || err) }, []]));
const answer = () => {
  if (asked) return;
  asked = true;
  job.then(([r, b]) => {
    try {
      postMessage(r, b);
    } catch (err) {
      postMessage({ error: String(err.stack || err) });
    }
  });
};

onmessage = (e) => {
  const d = e.data;
  if (d && d.fxBoot) {
    if (!job) begin(d.o, d.fxBoot);
    if (d.now) answer();
    return;
  }
  if (!job) begin(d, {});
  answer();
};
