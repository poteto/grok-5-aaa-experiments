import * as FH from './force/hooks.js';

import { loadMotion, loadBody, loadCoat } from '../engine/creature.js';

export const STAGES = [
  ['ao', () => import('./ao/index.js')],
  ['volumetric', () => import('./volumetric/index.js')],
  ['post', () => import('./post/index.js')],
];
export const MODULES = [
  ['sky', () => import('./sky/index.js')],
  ['terrain', async () => (await import('../film/core/host.js')).terrain],
  ['forest', async () => ({ create: () => null })],
  ['motion', loadMotion],
  ['fox', loadBody],
  ['physics', async () => ({ create: (ctx) => ctx.world.physics.stage('afterBody') })],
  ['snow', async () => ({ create: (await import('./snow/index.js')).createLate })],
  ['physicsLate', async () => ({ create: (ctx) => ctx.world.physics.stage('afterSnow') })],
  ['fur', loadCoat],
  ['snowair', () => import('./snowair/index.js')],
  ['fx', () => import('./fx/index.js')],
  ['land', async () => (await import('../film/core/host.js')).land],
];
const LEADS = [
  'geometry',
  'animation',
  'physics',
  'creature',
  'effects',
  'materials',
  'lighting',
  'camera',
  'performance',
  'engine',
];

export const ADDED = new Map();
export async function resolveModules() {
  ADDED.clear();
  const list = MODULES.slice(),
    slots = await Promise.all(LEADS.map((l) => import(`./${l}/slot.js`)));
  for (const [i, s] of slots.entries())
    for (const m of s.MODULES || []) {
      ADDED.set(m.name, [m.replace ? null : LEADS[i], m.authored]);
      const at = (n) => {
        const i = list.findIndex((e) => e[0] === n);
        if (i < 0) throw new Error(`slot: no module '${n}'`);
        return i;
      };
      if (m.replace) {
        if (m.load) list[at(m.name)] = [m.name, m.load];
        else list.splice(at(m.name), 1);
      } else list.splice(m.after ? at(m.after) + 1 : m.before ? at(m.before) : list.length, 0, [m.name, m.load]);
    }
  for (const p of FH.PARTS) {
    for (const m of p.modules || []) {
      ADDED.set(m.name, ['force', false]);
      const at = (n) => {
        const i = list.findIndex((e) => e[0] === n);
        if (i < 0) throw new Error(`force: no module '${n}'`);
        return i;
      };
      list.splice(m.after ? at(m.after) + 1 : m.before ? at(m.before) : list.length, 0, [
        m.name,
        async () => ({
          create: async (ctx) => {
            try {
              return await m.create(ctx);
            } catch (e) {
              console.error(`[force ${p.name}/${m.name}] ${e?.stack || e}`);
              return null;
            }
          },
        }),
      ]);
    }
    for (const [n, c] of Object.entries(p.replace || {})) {
      const i = list.findIndex((e) => e[0] === n);
      if (i < 0) continue;
      if (c) list[i] = [n, async () => ({ create: c })];
      else list.splice(i, 1);
    }
  }
  {
    const i = list.findIndex((e) => e[0] === 'splats'),
      j = list.findIndex((e) => e[0] === 'snowair');
    if (i > j && j >= 0) list.splice(j, 0, ...list.splice(i, 1));
  }
  return list;
}
