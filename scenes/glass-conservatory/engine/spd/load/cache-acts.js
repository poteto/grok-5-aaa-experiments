import { Hash, hex, load, unload, cacheOn, recorder, count } from './cache.js';
import { encode, decode, same } from './cache-codec.js';

const FILE = 'acts';
export const actsOn = cacheOn('acts');
const HELD = 1,
  DATA = 2;

const keyOf = (j) => {
  try {
    return hex(new Hash('acts1').any([j.site, j.seed, j.built, j.visits]).done());
  } catch (e) {
    return null;
  }
};

function pack(r) {
  const strides = new Map(),
    d = r.data;
  if (d?.pose && d.bones > 0) strides.set(d.pose, [d.bones * 12, 2]);
  const b = encode(r, strides);
  if (!same(r, decode(b))) throw new Error('round trip differs');
  const out = new Uint8Array(b.length + 1);
  out[0] = DATA;
  out.set(b, 1);
  return out;
}

const recorded = new Map();
const replaced = new Set();

function lookup(j, early, run) {
  const key = keyOf(j);
  if (recorder) {
    const t = performance.now();
    return run(j).then((res) => {
      if (key && res.r && !res.error)
        try {
          recorded.set(key, {
            b: pack(res.r),
            ms: res.r.data?.meta?.ms ?? performance.now() - t,
            early,
            site: j.site.id,
          });
        } catch (e) {
          console.warn('spd record acts: ' + e.message);
        }
      return res;
    });
  }
  const live = () => {
    count('acts', false);
    return run(j);
  };
  if (!key) return live();
  return load(FILE).then((map) => {
    const b = map?.get(key);
    if (b && b[0] === HELD && early) return null;
    if (b && b[0] === DATA) {
      const open = () => {
        try {
          const r = decode(b.subarray(1));
          count('acts', true);
          return { r };
        } catch (e) {
          return live();
        }
      };
      return early ? { later: open } : open();
    }
    return live();
  });
}

export function cachedAct(j, early, run, finish) {
  const now = (e) => lookup(j, e, run).then((res) => res && finish(res));
  if (!early) return now(false);
  const first = lookup(j, true, run).then((res) =>
    !res
      ? () => now(false)
      : res.later
        ? () => Promise.resolve(res.later()).then(finish)
        : (
            (v) => () =>
              v
          )(finish(res)),
  );
  let later = null;
  return { then: (a, b) => (later ||= first.then((f) => f())).then(a, b) };
}

export function actUsed(id, a) {
  if (a && recorder) replaced.add(id);
  return a;
}

export function actsDone() {
  unload(FILE);
  if (!recorder) return;
  for (const [key, e] of recorded)
    recorder.put(FILE, key, e.early && replaced.has(e.site) ? new Uint8Array([HELD]) : e.b, e.ms);
  recorded.clear();
  replaced.clear();
}
