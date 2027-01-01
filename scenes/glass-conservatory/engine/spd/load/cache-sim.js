import { Hash, hex, load, unload, cacheOn, recorder, count } from './cache.js';
import { encode, decode, same } from './cache-codec.js';

const FILE = 'sim',
  ON = cacheOn('sim'),
  STR = 19;
let store = null,
  job = null;
export function startSim() {
  if (ON && !job)
    job = load(FILE).then((m) => {
      store = m;
    });
}
export const simReady = () => {
  globalThis.fastNeed?.(new URL('../../../assets/focus/engine/spd/sim.bin', import.meta.url));
  startSim();
  return job || Promise.resolve();
};
export function closeSim() {
  store = null;
  job = null;
  unload(FILE);
}

function append(D, a, imp) {
  const n = a.length / STR;
  while ((D.n + n) * STR > D.a.length) {
    const b = new Float32Array(D.a.length * 2);
    b.set(D.a);
    D.a = b;
  }
  D.a.set(a, D.n * STR);
  D.n += n;
  for (let i = 0; i < imp.length; i += 5) D.imp.push([imp[i], imp[i + 1], imp[i + 2], imp[i + 3], imp[i + 4]]);
}

export function simCache(seed, env) {
  if (!ON) return null;
  let base;
  try {
    base = hex(new Hash('sim1').any([seed, env]).done());
  } catch (e) {
    return null;
  }
  return (name, D, inputs) => {
    if (!store && !recorder) {
      count('sim', false);
      return null;
    }
    let key;
    try {
      key = hex(new Hash(base + name).any(inputs).done());
    } catch (e) {
      count('sim', false);
      return null;
    }
    const n0 = D.n,
      i0 = D.imp.length;
    let t0 = 0;
    return {
      take(rec) {
        t0 = performance.now();
        if (recorder) return null;
        const b = store.get(key);
        if (b)
          try {
            const v = decode(b);
            if (
              v.rec instanceof Float32Array &&
              v.rec.length === rec.length &&
              v.a.length % STR === 0 &&
              v.imp.length % 5 === 0 &&
              v.extra
            ) {
              rec.set(v.rec);
              append(D, v.a, v.imp);
              count('sim', true);
              return v.extra;
            }
          } catch (e) {
            /* live */
          }
        count('sim', false);
        return null;
      },
      keep(rec, extra, stride) {
        if (!recorder) return;
        const ms = performance.now() - t0;
        try {
          const a = D.a.slice(n0 * STR, D.n * STR),
            I = D.imp.slice(i0);
          if (I.some((e) => e.length !== 5 || !e.every((x) => typeof x === 'number'))) throw new Error('impacts');
          const v = { rec, a, imp: Float64Array.from(I.flat()), extra };
          const b = encode(
            v,
            new Map([
              [rec, [stride, 2]],
              [a, [STR, 1]],
            ]),
          );
          if (!same(v, decode(b))) throw new Error('round trip differs');
          recorder.put(FILE, key, b, ms);
        } catch (e) {
          console.warn('spd record sim: ' + e.message);
        }
      },
    };
  };
}
