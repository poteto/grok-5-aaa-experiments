import { build } from './room/build.js';
import { clocks } from './room/clocks.js';
import { joinery, routes } from './room/joinery.js';
import { books } from './room/books.js';
import { works } from './room/works.js';
import { cloth } from './room/cloth.js';
import { parts } from './room/parts.js';
import { extras, extraRoutes } from './room/extras.js';
import { clamp } from '../core/mesh.js';

const wrap = (name, fn) =>
  `((K, ...a) => { const R = globalThis.__fgTap; if (!R || !K || !K.bufs) return ${fn}(K, ...a); const c = R.open('${name}', K, a); let o; try { o = ${fn}(K, ...a); } finally { R.close(c, K, o); } return o; })`;

const fam = {
  name: 'room',
  groups: /^(instinct.*\|instinct[SD]|frames\|instinctS)$/,
  taps: {
    '/vact/instinct/shop.js': { prefix: 'shop.' },
    '/vact/instinct/join.js': { prefix: 'join.', skip: ['timber', 'painted'] },
    '/vact/instinct/gen.js': { prefix: 'gen.', names: ['room', 'casements', 'shell', 'wainscot'] },
    '/vact/instinct/goods.js': { prefix: 'goods.' },
    '/vact/instinct/more.js': { prefix: 'more.' },
    '/vact/instinct/heave-odds.js': { prefix: 'ho.', skip: ['M'] },
    '/forge/set/props.js': { prefix: 'p.' },
    '/forge/set/furnish.js': { prefix: 'f.' },
    '/vact/instinct/lumen-things.js': { prefix: 'lt.', names: ['folds', 'sheet'] },
  },
  edits: {
    '/forge/set/room.js': [
      ['pinned,\n  radiator,\n  crate', `pinned,\n  radiator: ${wrap('r.radiator', 'radiator')},\n  crate`],
    ],
    '/vact/instinct/lumen-things.js': [['export const THINGS = {', `const __T = {`]],
  },
  needs: ['forge/set/print.js'],
  budget: 2.4e6,
  cluster: { tris: 9000, size: 600 },
  tol: (g) => {
    const t = clamp(g.px * 0.12, 0.12, 0.35);
    return [t, t * 4];
  },
  errs(g, l, dev, loss) {
    return l ? Math.max(dev * 1.5, g.px * 4) : Math.max(Math.min(loss, g.px * 1.2), g.px * (g.w > 60 ? 0.9 : 0.45));
  },
  weight(g) {
    if (g.area < 16 && g.size < 60) return 0;
    let w = Math.sqrt(g.area) / g.px;
    if (g.c.fn.startsWith('K.') && !g.routed) w *= 0.5;
    for (let c = g.c; c; c = c.up)
      if (/longcase|dial|bracket|radiator|apron|towel|bank|bail/.test(c.fn)) {
        w *= 4;
        break;
      }
    return w;
  },
  handlers: {
    ...parts,
    ...clocks,
    ...joinery,
    ...books,
    'lt.bundle': books['more.bundle'],
    ...works,
    ...cloth,
    ...extras,
  },
  route: { ...routes, ...extraRoutes },
  build(ctx) {
    return build(fam, ctx);
  },
};
fam.edits['/vact/instinct/lumen-things.js'].push([
  'tag,\n  line,\n};',
  `tag, line };\nexport const THINGS = {}; for (const n in __T) THINGS[n] = ${wrap("' + n + '", '__T[n]').replace("'' + n + ''", "'lt.' + n")};`,
]);
export default fam;
