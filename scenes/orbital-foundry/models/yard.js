//
//
import * as C from './core.js';
import { yardFrame, stageMatrix, xp } from './yard-stage.js';
import { Kit, makeMats, emitKit } from './yard-kit.js';
import { rng, LAYOUT as L8 } from './yard-base.js';
import { T, I4, add, mul, norm } from './yard-geo.js';
import { buildDock } from './yard-dock.js';
import { defineGreebles } from './yard-greebles.js';
import { buildFoundry } from './yard-foundry.js';
import { transferLayout } from './yard-transfer.js';
import { OFF, buildGraft } from './yard-graft.js';
import {
  FORE,
  CAST,
  castAt,
  castHeat,
  hullAt,
  TROLL,
  JIB,
  TOWERS,
  buildSpan,
  CAST_RUNS,
  CAST_GEAR,
} from './yard-span.js';
import { hotMat } from './yard-materials.js';

export { CAST, castAt };
//
//
export const PARAMS = { glow: 1, castHot: true, castHotSkip: [] };
const r3 = (v) => v.map((q) => +q.toFixed(3)),
  W8 = (v) => r3(add(v, OFF));
const K = transferLayout();
const STAGE = { position: [-685, -62, -186], forward: [-1, 0, 0.12], view: [0.12, 0.12, -1] };
const S = stageMatrix(STAGE),
  F = yardFrame(STAGE),
  at = (p) => r3(xp(S, p));
at.z = F.z;
const box = (id, what, min, max) => ({ id, what, min, max });
const warm = (k) => [2.3, 0.75, 0.2].map((c) => Math.round(c * k));
const seam = (x, len, y, z, extra) => ({
  a: [x, y, z],
  b: [x + len, y, z],
  normal: r3(norm([0, 1, z / 60])),
  ...extra,
});
const onH = (x, a, len, extra) => {
  const q = r3(hullAt(x, a, 0.4)),
    q2 = r3(hullAt(x + len, a, 0.4));
  return { a: q, b: q2, normal: r3(norm([0, Math.sin(a) * 1.2, Math.cos(a)])), ...extra };
};

const meltLights = [0, 1].map((i) => {
  const a = -5 + ((K.L - 1) * i) / 2,
    b = -5 + ((K.L - 1) * (i + 1)) / 2;
  return {
    id: 'stream' + i,
    kind: 'melt',
    position: W8(K.at(a)),
    end: W8(K.at(b)),
    color: warm(45 * (b - a) * [1.4, 0.9][i]),
    range: 140,
    radius: 6,
    priority: 2,
  };
});
const castLights = [
  [2, 45, 1.3],
  [45, 95, 1.1],
  [100, 150, 0.8],
  [150, 210, 0.45],
].map(([s0, s1, k], i) => ({
  id: 'line' + i,
  kind: 'melt',
  position: r3(castAt(s0, 7, -1)),
  end: r3(castAt(s1, 7, -1)),
  color: warm(32 * (s1 - s0) * k),
  range: 140,
  radius: 5,
  priority: 2,
}));
//
const POOLS = [
  [[-416, 44, 22], [-390, 16, 22], 1.1, 0.5],
  [[-352, 58, 10], [-320, 18, 20], 1.0, 0.45],
  [[-165, 52, -30], [-120, 24, 15], 1.0, 0.45],
];
const floods = POOLS.map(([p, t, e, c], i) => {
  const L = C.dist(p, t),
    k = e * L * L;
  return {
    id: 'pool' + i,
    kind: 'lamp',
    position: p,
    direction: r3(norm(C.sub(t, p))),
    cone: [0.5, c],
    color: r3([1, 0.92, 0.82].map((v) => Math.round(v * k))),
    range: Math.round(L * 1.8),
    radius: 3,
    priority: 1,
  };
});
const OUT = r3(C.add(castAt(270, 20, 10), [0, 6, 12]));

function rolls(R) {
  const h0 = R.w / 2 + R.wander,
    o = [],
    rd = (v) => +v.toFixed(2);
  for (const [s, r] of CAST_GEAR.pinch)
    if (s >= R.s0 && s <= R.s1) {
      const G = CAST_RUNS.find((q) => q.id === r);
      o.push({ kind: 'pinch', s, half: rd(G.w / 2 + G.wander - 0.25), top: null });
    }
  for (const [s, n, r] of CAST_GEAR.coils)
    if (r === R.id)
      for (let i = 0; i < n; i++) o.push({ kind: 'coil', s: s + i * 2, half: rd(h0 + 0.75), top: rd(R.y + 1.85) });
  for (const [s] of CAST_GEAR.stands) if (s >= R.s0 && s <= R.s1) o.push({ kind: 'mill', s, half: 5, top: 2.7 });
  return o.sort((a, b) => a.s - b.s);
}

export const LAYOUT = {
  name: 'span-yard',
  description:
    'One long keel runs from the smelter to a slender bow stand. The ship continues aft through earlier build stages to a cluster of small engines, held in a few deep welded saddles and bracketed by an engine test stand, a portal gantry and a sleeved two-link handling arm on a braced mast. Beside the keel a crusted melt runner on haunched truss feeds a rolling mill and a cooling bed.',
  omitWings: 'both',
  omitDrive: true,
  vesselParams: { arcSweep: 1.85 },
  bounds: { min: [-830, -175, -200], max: [225, 120, 85] },
  outline: [
    box('keel', 'Long keel', [-780, -106, -30], [16, -60, 14]),
    box('plant', 'Crucible, melt channel, receiver and run-out', [-780, -62, -60], [-578, 40, 34]),
    box('foundry', 'Envelope of the kit foundry on `stage` and its cradle', [-755, -135, -200], [-595, -25, -30]),
    box('casting-line', 'Casting line on open truss', [-580, -75, 8], [-296, -30, 72]),
    box('aft-hull', 'Aft hull under construction and engine cluster', [-505, -34, -50], [-206, 31, 50]),
    box('towers', 'Engine stand, manipulator mast and trolley runway', [-490, -92, -84], [-100, 118, 24]),
    box('portal', 'Portal gantry over the aft work front', [-364, -75, -80], [-340, 76, 82]),
    box('fore-keel', 'Fore keel under the rotor to the bow stand', [0, -155, -25], [215, -18, 14]),
  ],
  glow: { center: r3(castAt(50)), normal: [0, 0.6, 0.8], radius: 70 },
  stage: { group: 'st_melt', position: STAGE.position, forward: r3(F.x), flow: r3(F.x), up: r3(F.y), view: r3(F.z) },
  tow: { position: [-300, 10, 150], forward: [0.94, -0.1, -0.3], view: [0.2, 0.3, 0.93] },
  outlet: OUT,
  corridor: { path: [OUT, [-310, -5, 115], [-300, 10, 150], [-240, 10, 115], [-200, 4, 62]], radius: 20 },
  mounts: [
    { id: 'hold-aft', vessel: 'berth-2', position: [-181.6, -31, -21.9], normal: [0, -0.96, -0.29] },
    { id: 'hold-main', vessel: null, position: [-96, -33, 0], normal: [0, -1, 0] },
    { id: 'hold-stern', vessel: null, position: [-428, -27, 0], normal: [0, -1, 0] },
    { id: 'hold-mid', vessel: null, position: [32, -18, 0], normal: [0, -1, 0] },
    { id: 'hold-bow', vessel: null, position: [204, -28.5, 0], normal: [0, -1, 0] },
    { id: 'foundry-bed', vessel: null, position: at([-10, -43, -50]), normal: r3(F.y) },
  ],
  work: [seam(-66, 8, 25.4, 26, { size: 3 })],
  arcs: [seam(-158, 6, 28.5, 12, { scale: 1.6 }), onH(-318, 0.7, 5, { scale: 1.5 })],
  animation: { fronts: 1, farLook: { scale: 3, max: 4, spatter: 0.6, light: 1.2 } },
  lanes: [
    { a: [-400, 5, -450], b: [-320, 8, -450], length: 12 },
    { a: [-290, -235, 80], b: [-210, -232, 80], length: 14 },
  ],
  drives: [
    {
      joint: 'trolley',
      what: 'Trolley carrying a hull plate along the runway',
      from: -38,
      to: 38,
      period: 55,
      phase: 1.57,
    },
    { joint: 'jib', what: 'Sleeved handling arm slewing', from: -0.2, to: 0.2, period: 80, phase: 1.57 },
    { joint: 'shear', what: 'Flying shear on the casting line', from: 0, to: 3.2, period: 5, phase: 0 },
  ],
  //
  //
  castFrame: {
    ...CAST,
    length: CAST.b[0] - CAST.a[0],
    up: r3([0, Math.cos(CAST.cant), Math.sin(CAST.cant)]),
    across: r3([0, -Math.sin(CAST.cant), Math.cos(CAST.cant)]),
    group: 'castHot',
    gear: CAST_GEAR,
  },
  //
  castRuns: CAST_RUNS.map((r) => ({
    ...r,
    floor: r3([r.y - 0.8])[0],
    gap: r3([r.w / 2 + r.wander + (r.kind === 'melt' ? 0.05 : 0.25)])[0],
    rolls: rolls(r),
    a: r3(castAt(r.s0, r.y, r.z0)),
    b: r3(castAt(r.s1, r.y, r.z0)),
  })),
  fxMelt: [{ kind: 'stream', a: W8(K.at(-3)), b: W8(K.at(K.L)), radius: 2.6, kelvin: 2050, light: 0 }],
  lights: [...meltLights, ...castLights, ...floods],
  camera: {
    position: [-990, 100, 540],
    to: [-950, 103, 562],
    target: [-390, -55, -75],
    targetTo: [-382, -55, -72],
    fovY: 33,
    roll: 4,
    horizon: -0.45,
    heading: -25,
    sunAz: 32,
    sunEl: 1.5,
    sunElEnd: 3,
    strength: 1.5,
    exposure: 1.15,
    look: {
      rig: {
        rim: 0,
        dome: 0.02,
        domeOut: 1,
        subj: 1,
        subjSun: 1,
        restSun: 1,
        spill: 0,
        rest: 1.4,
        key: 0.35,
        ex: 1.15,
        grade: { contrast: 1.28, saturation: 1.18, glare: 0.1, bloom: 0.05, split: 1 },
      },
    },
  },
  medium: {
    position: [-655, 55, 365],
    to: [-636, 58, 370],
    target: [-350, -42, 15],
    targetTo: [-345, -42, 17],
    focus: [-350, -30, 20],
    radius: 300,
    fovY: 40,
    roll: 3,
    horizon: -0.32,
    sun: [0.65, 0.45, 0.6],
    exposure: 1.05,
    look: {
      rig: {
        rim: 0,
        dome: 0.02,
        domeOut: 1,
        subjSun: 1,
        spill: 0,
        rest: 1.6,
        subj: 1.3,
        restSun: 1.25,
        grade: { contrast: 1.28 },
      },
    },
  },
  reveal: {
    position: [-720, 300, 1020],
    target: [-300, -40, 0],
    fovY: 40,
    roll: 8,
    horizon: 0.25,
    heading: 197,
    sunAz: 110,
    sunEl: 45,
  },
};

let cache = null;
export function buildYard(seed = 1) {
  if (cache?.seed === seed) return cache;
  const kit = new Kit(null, seed);
  const X8 = {
    kit,
    layout: L8,
    rand: rng(seed * 31 + 7),
    anchors: {},
    landmarks: [],
    weldSeams: [],
    droneDocks: [],
    lights: [],
    openCells: [],
    stats: {},
  };
  defineGreebles(kit);
  buildDock(X8);
  buildFoundry(X8);
  for (const m of X8.movers) m.group.m = m.at(0);
  const g = new Kit(null, seed + 1);
  buildGraft(g, at);
  buildSpan(g, W8(K.cast.at(K.cast.len + 11, 0, -1)));
  return (cache = { seed, kit, g, C: X8, mats: makeMats() });
}

const JOINT = (n) =>
  n === 'castHot:pulpit'
    ? 'pulpit'
    : n.startsWith('castHot:')
      ? 'castHot'
      : n === 'fShear'
        ? 'shear'
        : n === 'trolley' || n === 'jib'
          ? n
          : 'root';

export function build({ lod = 0, seed = 1, params = {} } = {}) {
  const P = { ...PARAMS, ...params };
  const b = new C.Builder('yard', { lod, seed, size: 1100, minFeature: 0 });
  b.AO = [];
  const Y = buildYard(seed);
  b.joint('trolley', TROLL, [1, 0, 0], { type: 'slider', limits: [-50, 50] });
  b.joint('jib', JIB, [0, 1, 0], { limits: [-0.3, 0.3] });
  b.joint('shear', W8(K.cast.at(K.cast.shear)), K.cast.dir, { type: 'slider', limits: [0, 4] });
  const only = P.castHot === 'only' || P.leg === 'only',
    skip = P.castHotSkip || [];
  b.joint('pulpit', castAt(140, -14, 12), [1, 0, 0], {});
  const gm = (n) => {
    if (n === 'castHot:leg') return P.leg === 'only' || (!only && P.leg !== false) ? 'root' : null;
    if (P.leg === 'only') return null;
    const g = JOINT(n),
      h = g === 'castHot',
      sel = h && skip.includes(n.slice(8));
    return (only ? h && (!skip.length || sel) : !(h && (P.castHot === false || sel))) ? g : null;
  };
  if (only) {
    emitKit(Y.g, Y.mats, b, I4(), { lod, groupMap: gm, hotX: -560, gain: P.glow });
    const m = b.build({});
    for (let i = 0; i < b.AO.length; i++) if (b.AO[i] !== undefined) m.mesh.ao[i] = b.AO[i];
    return m;
  }
  emitKit(Y.kit, Y.mats, b, T(...OFF), { lod, groupMap: JOINT, hotX: -560, gain: P.glow });
  emitKit(Y.g, Y.mats, b, I4(), { lod, groupMap: gm, hotX: -560, gain: P.glow });
  const mats = Y.mats,
    D = K.cast;
  for (let i = 0; i < 6; i++)
    for (let k = 0; k < 3; k++) {
      const t = 1 - 0.07 * ((i * 7 + k * 3) % 4);
      b.mat('furnace-alloy', { name: 'billet', emit: mul(mats.get(hotMat(t)).hot, P.glow), keep: true });
      b.on(W8(D.at(2.4 + i * 4.3, (k - 1) * 2.2)), D.up, () => b.box([0, 0, 0], [2.2, D.h - 0.6, 4.3], 0), D.dir);
    }
  for (const m of LAYOUT.mounts) {
    b.socket(m.id, 'mount', m.position, m.normal, [1, 0, 0], 6);
    b.zone('handling', m.position, 10, 0.6);
  }
  b.zone('heat', W8(K.at(5)), 45, 0.9);
  b.zone('soot', W8(K.at(K.L / 2)), 45, 0.7);
  b.zone('heat', castAt(40), 50, 0.8);
  b.zone('soot', castAt(78, 8), 30, 0.7);
  b.colBox([-380, -82, -8], [790, 36, 40]);
  b.colSphere(W8(L8.foundry.center), 26);
  b.colSphere(W8(K.recv.c), 16);
  b.colCapsule([-470, -3, 0], [-230, -2, 0], 28);
  b.colCapsule(CAST.a, CAST.b, 9);
  for (const x of TOWERS) b.colCapsule([x, -60, -68], [x, 75, -68], 8);
  for (let i = 1; i < FORE.length; i++) b.colCapsule(FORE[i - 1].slice(0, 3), FORE[i].slice(0, 3), FORE[i][4] / 2);
  b.colCapsule([206, -130, 0], [204, -40, 0], 5);
  b.meta.yard = LAYOUT;
  const m = b.build({});
  for (let i = 0; i < b.AO.length; i++) if (b.AO[i] !== undefined) m.mesh.ao[i] = b.AO[i];
  return m;
}
