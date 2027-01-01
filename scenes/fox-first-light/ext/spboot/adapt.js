import { fold } from './settle.js';
import { bindings, layoutOf, track, knownOf } from './layout.js';

const OPT = { pass: 1, track: 1, once: 1, bake: 1, more: 1, only: 1, deep: 1, budget: 60000 };

const GI_ROWS = new Set([13, 55, 98, 40, 41, 42, 48, 52, 91, 93, 94, 95, 96, 97, 101, 104, 106, 107]);
const BASE = ['sunDir', 'sunColor', 'fogParams', 'fogColor'];
const ACC =
  /fn\s+ex_(\w+)_data\(\s*i\s*:\s*i32\s*\)\s*->\s*vec4f\s*\{\s*return\s+frame\.exd\[\s*(\d+)\s*\+\s*clamp\(\s*i\s*,\s*0\s*,\s*(\d+)\s*\)\s*\]\s*;\s*\}/g;

export function adapt(F, code, entry) {
  const b = bindings(code).find(
    (b) => b.space === 'uniform' && b.g === 0 && b.b === 0 && b.name === 'frame' && b.ty === 'Frame',
  );
  if (!b) return null;
  const L = layoutOf(code, 'Frame');
  if (!L || !(L.words < 65536)) return null;
  const T = track(L.words);
  T.moved.fill(1);
  let any = false;
  const put = (i, v) => {
    if (i < L.words) {
      T.u[i] = v;
      T.moved[i] = 0;
      any = true;
    }
  };
  for (const n of BASE) {
    const q = F.base[n],
      e = q && L.at([n]);
    if (e && e.n === 4 && e.t === 'f') for (let c = 0; c < 4; c++) if (q.on[c]) put(e.i + c, q.v[c]);
  }
  const exd = L.at(['exd', 0]);
  if (exd)
    for (const m of code.matchAll(ACC)) {
      const q = F.rows[m[1]],
        at = +m[2],
        n = +m[3] + 1;
      if (!q || q.n !== n || !L.at(['exd', at + n - 1])) continue;
      for (let i = 0; i < n * 4; i++)
        if (q.on[i] && !(m[1] === 'light' && GI_ROWS.has(i >> 2))) put(exd.i + at * 4 + i, q.v[i]);
    }
  if (!any) return null;
  const S = [{ name: 'frame', L, T, used: new Map() }];
  const r = fold(code, entry, knownOf(S), { ...OPT, roots: new Set() });
  if (!r || !S[0].used.size) return null;
  const used = S[0].used,
    at = Uint16Array.from([...used.keys()].sort((x, y) => x - y));
  return {
    code: r.code,
    G: [{ id: 'a' + Math.random(), g: 0, b: 0, at, v: Uint32Array.from(at, (i) => used.get(i)), frame: 1 }],
  };
}
