import { decode } from './codec.js';

const PLAIN = new Set([
  'autoplay',
  'debug',
  'capture',
  'seed',
  'width',
  'height',
  'dpr',
  'renderOnSet',
  'camera',
  'look',
  'msaa',
  'profile',
  'shadowCache',
  'splitOpaque',
  'syncPipelines',
  'tune',
  'save',
  'particles',
  'reefDebug',
  'softDebug',
  'coralDebug',
  'physicsDebug',
  'anemoneDebug',
  'surge',
]);

const SHAPING =
  /^(cameraModule|modules|quality|corals|lod|monument|canopy|xtr|aug|life|growth|reefLife|fish|wall|physics|soft|anemone|coral|clownfish|herolife|drift|surge|preroll|simplify|aggregate|dev|water|vertexShade|mag|hero)/;
const SHAPING_READ = new Set([
  'aggregate',
  'anemoneDebug',
  'anemonePreload',
  'anemoneSeat',
  'anemones',
  'autoplay',
  'camera',
  'cameraModule',
  'canopy',
  'capture',
  'clownfish',
  'coralDebug',
  'coralNoPreload',
  'coralOnly',
  'coralTest',
  'corals',
  'debug',
  'dev',
  'dpr',
  'drift',
  'fishMove',
  'fishReefLife',
  'growthDev',
  'growthGiants',
  'growthPatches',
  'height',
  'herolife',
  'lifeCast',
  'lifeEscortCfg',
  'lifeEscorts',
  'lifeGrowth',
  'lifeHost',
  'lifeLook',
  'lifeResidents',
  'lod',
  'look',
  'magPalette',
  'magTier',
  'modules',
  'monument',
  'msaa',
  'noShadow',
  'particles',
  'physics',
  'physicsDebug',
  'physicsFish',
  'physicsGiveWay',
  'physicsGrowth',
  'physicsHaze',
  'physicsStaging',
  'physicsWake',
  'preroll',
  'profile',
  'quality',
  'augencounters',
  'augheroes',
  'augriver',
  'xtradapt',
  'xtrdraw',
  'xtrfx',
  'xtrgrip',
  'xtrsettle',
  'xtrshoals',
  'reefDebug',
  'reefLife',
  'renderOnSet',
  'save',
  'seed',
  'shadowCache',
  'simplify',
  'softDebug',
  'softParts',
  'splitOpaque',
  'surgeKit',
  'syncPipelines',
  'tune',
  'vertexShade',
  'wallLife',
  'wallRoom',
  'water',
  'width',
]);
let on = false;
const files = new Map();

export function fastOn(options = {}) {
  if (/[?&]xtrfx=/.test(globalThis.location?.search || '')) return false;
  if ((options.seed ?? 1) >>> 0 !== 1) return false;
  for (const k in options) {
    if (options[k] === undefined || options[k] === null || PLAIN.has(k)) continue;
    if (k === 'quality' && options[k] === 'high') continue;
    if (SHAPING.test(k) || SHAPING_READ.has(k)) return false;
  }
  return true;
}

async function load(name) {
  const r = await fetch(new URL(`../../assets/fast/${name}.bin`, import.meta.url));
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  const raw = await r.arrayBuffer(),
    h = new Uint8Array(raw, 0, Math.min(2, raw.byteLength));
  if (h[0] !== 0x1f || h[1] !== 0x8b) return decode(raw);
  const body = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  return decode(await new Response(body).arrayBuffer());
}

export function startFast(options, names) {
  on = fastOn(options || {});
  files.clear();
  if (on) for (const n of names) stored(n);
}

export function stored(name) {
  if (!on) return Promise.resolve(null);
  let p = files.get(name);
  if (!p) {
    p = load(name).catch(() => null);
    files.set(name, p);
  }
  return p;
}

export const forget = (name) => {
  files.delete(name);
};

export function sum(view, h = 0x811c9dc5, step = 1) {
  const W =
    view instanceof ArrayBuffer
      ? new Uint32Array(view, 0, view.byteLength >> 2)
      : new Uint32Array(view.buffer, view.byteOffset, view.byteLength >> 2);
  for (let i = 0; i < W.length; i += step) h = Math.imul(h ^ W[i], 0x01000193);
  return h >>> 0;
}
