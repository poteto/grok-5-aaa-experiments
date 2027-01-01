import * as __fm from '../../../join-fast/motion/setup.js';
//
//
//
//
//
//
//
//
//
//
//
//
//
import * as SK from '../skel.js';
import { gearFix } from '../x13clip-in-suit-gear.js';
import * as LAY from '../layout.js';
import { buildHelmet, helmetShape, paneSamples } from './helmet.js';
import { fittings } from './fittings.js';
import { loadBody, body, blendW } from './fit.js';
import { MATS, NAMES, shaders, noteShot, noteAssembled, hookLate } from './mats.js';
import { ss } from './geo.js';
import { FIT_NAMES } from './suit-fit.js';

export { MATS };
const L = LAY.L || LAY.default || {};
const HC = helmetShape(SK).C;
export const SHADERS = shaders(L, HC, () => paneSamples(SK), SK);
export const REPLACES = ['helmet', 'neckRing', 'wristL', 'wristR', 'umbilical', 'tether', 'boots'];
export const PIECES = [
  'helmet',
  'collar',
  'wristL',
  'wristR',
  'umbilical',
  'belt',
  'tether',
  'caddy',
  'chest',
  'control',
  'bandL',
  'bandR',
  'bootL',
  'bootR',
];

const cache = new Map();

function build(who, lod) {
  const fitOf = (m) => FIT_NAMES[m] || matOf(m);
  const matOf = (m) => {
    if (m === 'visor' && who === 'b') return { ...MATS.visor, params: [1, 0, 0, 0] };
    const n = m === 'band' ? (who === 'b' ? 'gearBandB' : 'gearBandA') : NAMES[m];
    if (!n) throw new Error('gear: unknown finish ' + m);
    return n;
  };
  const B = body(SK);
  //
  const collarW = (p, v) =>
    blendW(
      blendW([['head', 1]], [['neck', 1]], ss(0.0, 0.5, v)),
      B.torso.w(Math.min(p[1], 1.56), Math.atan2(p[0], p[2] + 0.02)),
      ss(0.35, 1.0, v),
    );
  const H = buildHelmet(SK, { lod, collarW });
  const list = [
    { name: 'helmet', joint: 'head', replaces: 'helmet', K: H.K, sockets: { camera: H.cam, lamp: H.lamp } },
    { name: 'collar', joint: 'neck', replaces: 'neckRing', K: H.CK },
    ...fittings(SK, lod),
  ];
  return gearFix(
    list.map(({ K, ...e }) => ({
      ...e,
      model: K.mesh(`gear-${who}-${e.name}-${lod}`, e.name === 'helmet' || e.name === 'collar' ? matOf : fitOf),
    })),
    who,
    SK,
    B,
  );
}

export async function gear(o = {}) {
  const who = o.who === 1 || /b$/i.test(String(o.who ?? 'a')) ? 'b' : 'a';
  const lod = Math.max(0, Math.min(2, Math.round(+(o.lod ?? (o.shot === 'wide' ? 1 : 0)) || 0)));
  await loadBody();
  try {
    await noteShot(o, SK.solve, HC);
  } catch (e) {
    console.warn('gear: shot', e);
  }
  hookLate();
  const key = who + lod;
  if (!cache.has(key))
    cache.set(
      key,
      __fm.memo('gear|' + key, () => build(who, lod)),
    );
  const skip = o.skip || globalThis.__cfg?.gear?.skip;
  return cache.get(key).filter((e) => !skip?.includes(e.name));
}

export function fx(q, hostCtx, frame, crew) {
  try {
    noteAssembled(q, frame, crew);
    hookLate();
  } catch (e) {
    console.warn('gear: fx', e);
  }
}
export default gear;
