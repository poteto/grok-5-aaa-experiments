import { bodyField } from './l2-suitgeo-body.js';
import { glovePart } from './l2-suitgeo-glove.js';
import { fineFit, fitted, HELMET } from './l2-suitgeo-fit.js';
const owner = 'suitgeo',
  fields = {},
  safe = (f) => (info) => {
    try {
      return f(info);
    } catch (e) {
      return (console.warn('suitgeo: ' + (e?.message || e)), null);
    }
  },
  BANDS = [
    ['upper', 1.02, 2, 0.0024, 3],
    ['legs', 0.37, 0.88, 0.003, 2],
  ],
  body = (who) => {
    const F = () => (fields[who] ||= bodyField(who, who === (globalThis.__cfg?.crew?.lead || 'a'))),
      fn = (x, y, z, nx, ny, nz, at) => F().h(at.u, at.v, at.edge),
      ao = (x, y, z, nx, ny, nz, at) => 1 - 0.25 * F().cav(at.u, at.v, at.edge);
    return {
      model: who + '-body',
      parts: ['crew-suit', 'crew-suitDark', 'crew-flex'],
      perItem: !0,
      name: who + '-body',
      dense: {
        owner,
        chunks: BANDS.map(([n, y0, y1, edge, maxLevel]) => ({
          name: who + '-' + n,
          owner,
          perItem: !0,
          reach: 0.012,
          farError: 0.006,
          maxTriangles: 5e5,
          bounds: { min: [-1, y0, -1], max: [1, y1, 1] },
          displace: { edge, smooth: 0, maxTriangles: 5e5, maxLevel, pinBorder: !1, fn, ao },
        })),
      },
    };
  },
  glove = (k, part, max, maxLevel = 2) => {
    const G = glovePart(k, part);
    return {
      model: 'glove',
      parts: part,
      name: 'glove-' + k,
      dense: {
        owner,
        reach: 0.004,
        farError: 0.0011,
        bias: 0.7,
        maxTriangles: max,
        displace: {
          edge: 0.0012,
          smooth: 1,
          maxTriangles: max,
          maxLevel,
          fn: (x, y, z, nx, ny, nz, at) => G.h(at.u, at.v, at.mask, at.edge),
          ao: (x, y, z, nx, ny, nz, at) => 1 - 0.25 * G.cav(at.u, at.v, at.mask),
          pin: (x, y, z, at) => G.pin(at.u, at.v),
        },
      },
    };
  },
  gear = (L) => L.map((n) => 'gear-' + n),
  hard = (model, parts, make) => ({
    model,
    parts,
    perItem: !0,
    name: 'fit-' + model,
    dense: {
      owner,
      perItem: !0,
      reach: 0.003,
      farError: 0.001,
      levels: [{ error: 0, build: safe((b) => fitted(make(), b.base)) }],
    },
  }),
  RULES = [
    body('a'),
    body('b'),
    glove('finger', 'crew-gloveFinger', 1e5),
    glove('back', 'crew-gloveBack', 5e4, 3),
    glove('cuff', 'crew-gloveCuff', 3e4),
    hard('crew-helmet', gear(HELMET), () => fineFit('helmet')),
    ...['a', 'b'].flatMap((w) =>
      ['chest', 'umbilical', 'tether'].map((n) =>
        hard(
          w + '-' + n,
          (p) => !/label|check/.test(p.name || p),
          () => fineFit(n, w),
        ),
      ),
    ),
  ],
  L2 = globalThis.__cfg?.l2 || {};
!L2.off && ![].concat(L2.skip || []).includes(owner) && (globalThis.__lodRules ||= []).push(...RULES);
export { RULES };
