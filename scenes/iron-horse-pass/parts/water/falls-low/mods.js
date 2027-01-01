//
import '../falls/hyb2/field.js';
import '../falls/hyb2/shaders.js';
import '../falls/hyb2/index.js';
import '../falls/plunge/layout.js';
import '../falls/plunge/cloud.js';
import '../falls/plunge/river.js';
import '../falls/plunge/shade.js';
import '../falls/plunge/shaders.js';
import '../falls/plunge/noise.js';
import '../falls/plunge/tracers.js';
import '../falls/plunge/index.js';
import '../falls/site/banks.js';
import '../falls/site/wgsl.js';
import '../falls/site/index.js';
const M = [
  ['hyb2/field.js', []],
  ['hyb2/shaders.js', []],
  ['hyb2/index.js', []],
  ['plunge/layout.js', []],
  ['plunge/cloud.js', []],
  ['plunge/river.js', []],
  ['plunge/shade.js', []],
  ['plunge/shaders.js', []],
  ['plunge/noise.js', []],
  ['plunge/tracers.js', []],
  ['plunge/index.js', []],
  [
    'site/keep.js',
    '//                                                                  \nexport const KEEP = {"origin":[28.547,-129.866,23.505],"dir":[0.079161,0.996862],"o":[-19,-23],"cell":1,"n":[36,36],"y":[14.4,40.4],"r":40,"rows":[[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,28,4],[4,15,4,9,4],[4,14,8,6,4],[4,14,9,5,4],[4,13,12,3,4],[4,7,19,2,4],[7,2,22,1,4],[36],[36],[36]]};\n',
  ],
  ['site/banks.js', []],
  ['site/wgsl.js', []],
  ['site/index.js', []],
];
const rename = (s) =>
  s
    .replace(/globalThis\.PLUNGE\b/g, 'globalThis.PLUNGE_LOW')
    .replace(/globalThis\.HYB2?\b/g, (m) => m + '_LOW')
    .replace(/\bplungeHook\b/g, 'plungeHookLow')
    .replace(/'falls-site/g, "'falls-low-site")
    .replace(/MAP_LAYER\s*=\s*10,\s*MAP_HEAD\s*=\s*8/, 'MAP_LAYER = 11, MAP_HEAD = 12');
const apply = (s, E) => {
  for (const [f, r] of E) {
    const i = s.indexOf(f);
    if (i < 0) {
      console.warn('falls: lower tier edit skipped');
      continue;
    }
    s = s.slice(0, i) + r + s.slice(i + f.length);
  }
  return s;
};
const SPEC =
  /((?:^|[;\n}])\s*(?:import|export)\s*(?:[\w$*{},\s]*?\s*from\s*)?|\bimport\s*\(\s*)(['"])(\.{1,2}\/[^'"\n]+)\2/g;
const base = new URL('../falls/', import.meta.url).href,
  url = {};
const text = await Promise.all(
  M.map(async ([k, e]) => {
    if (typeof e === 'string') return e;
    const r = await fetch(base + k);
    if (!r.ok) throw new Error('falls: cannot read ' + k);
    return apply(rename(await r.text()), e);
  }),
);
M.forEach(([k], i) => {
  const at = base + k;
  const s = text[i]
    .replace(SPEC, (m, a, q, p) => {
      const u = new URL(p, at).href;
      return a + q + (url[u] || u) + q;
    })
    .replace(/import\.meta\.url/g, JSON.stringify(at));
  url[at] = URL.createObjectURL(new Blob([s], { type: 'text/javascript' }));
});
export const PARTS = await Promise.all(
  ['hyb2', 'plunge', 'site'].map(async (n) => (await import(url[base + n + '/index.js'])).default),
);
