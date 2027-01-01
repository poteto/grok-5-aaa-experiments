import { pinnate } from './leaf.js';
import { ST } from './mesh.js';
import { chainOf } from './chain.js';
import { twig } from './debris.js';

const LV = [
  [5, 12],
  [4, 9],
  [3, 6],
  [2, 4],
];
const base = {
  len: 0.15,
  veins: 8,
  pucker: 0.002,
  vAmp: 0.0005,
  th: 0.0008,
  bites: 1,
  bite: 1.4,
  tears: 1,
  tear: 1.4,
  holes: 0,
  hole: 1.4,
  crumple: 0.0012,
  ncrease: 4,
  lv: LV,
  backs: 2,
  tilt: 0.2,
  scallop: 0.3,
  ragged: 0.012,
  sharp: 0.65,
  asym: 0.95,
};
export const LEAVES = [
  { name: 'cup', seed: 11, hw: 0.054, vee: 0.25, curl: 0.95, arch: 0.3, tip: 0.3, twist: 0.2, wave: 0.2 },
  {
    name: 'cup2',
    seed: 19,
    hw: 0.05,
    peak: 0.4,
    vee: 0.2,
    curl: 1.1,
    asymL: 1.3,
    asymR: 0.6,
    arch: 0.25,
    tip: 0.35,
    twist: -0.3,
    wave: 0.2,
  },
  { name: 'fold', seed: 12, hw: 0.048, peak: 0.42, vee: 0.55, curl: 0.4, arch: 0.3, tip: 0.2, twist: 0.4, wave: 0.15 },
  {
    name: 'fold2',
    seed: 20,
    hw: 0.054,
    peak: 0.5,
    vee: 0.45,
    curl: 0.5,
    asymL: 0.6,
    asymR: 1.3,
    arch: 0.2,
    tip: 0.4,
    twist: -0.4,
    wave: 0.2,
  },
  {
    name: 'roll',
    seed: 13,
    hw: 0.05,
    veins: 9,
    vee: 0.15,
    curl: 1.05,
    curlPow: 1.2,
    roll: 0.5,
    asymL: 1.35,
    asymR: 0.5,
    arch: 0.25,
    tip: 0.3,
    twist: 0.5,
    wave: 0.15,
  },
  {
    name: 'roll2',
    seed: 31,
    hw: 0.058,
    veins: 8,
    vee: 0.45,
    curl: 1.0,
    curlPow: 1.2,
    roll: 0.5,
    asymL: 1.3,
    asymR: 0.75,
    arch: 0.35,
    tip: 0.6,
    twist: 0.6,
    wave: 0.08,
    pucker: 0.0012,
    crumple: 0,
    bites: 0,
    tears: 0,
    tilt: 0.05,
    ragged: 0.006,
    scallop: 0,
  },
  {
    name: 'twist',
    seed: 14,
    hw: 0.054,
    veins: 8,
    peak: 0.4,
    acumen: 0.1,
    vee: 0.3,
    curl: 0.8,
    arch: 0.3,
    tip: 0.4,
    twist: 1.0,
    wave: 0.3,
    waveF: 4,
  },
  {
    name: 'back',
    seed: 15,
    hw: 0.056,
    vee: 0.2,
    curl: 0.8,
    arch: 0.35,
    tip: 0.2,
    twist: 0.25,
    wave: 0.2,
    flip: 1,
    tears: 0,
  },
  {
    name: 'kink',
    seed: 16,
    hw: 0.054,
    veins: 8,
    vee: 0.25,
    curl: 0.7,
    arch: 0.2,
    kink: [0.55, 0.4],
    twist: 0.4,
    wave: 0.3,
    crumple: 0.0025,
    ncrease: 5,
  },
  {
    name: 'lance',
    seed: 17,
    len: 0.17,
    hw: 0.032,
    veins: 10,
    rise: 0.8,
    vee: 0.4,
    curl: 0.9,
    arch: 0.4,
    tip: 0.3,
    twist: 0.9,
    wave: 0.25,
    bend: 0.2,
  },
  {
    name: 'lance2',
    seed: 28,
    len: 0.17,
    hw: 0.034,
    veins: 10,
    rise: 0.8,
    vee: 0.3,
    curl: 1.1,
    roll: 0.3,
    arch: 0.3,
    tip: 0.45,
    twist: -0.7,
    wave: 0.25,
    bend: -0.2,
  },
  {
    name: 'broad',
    seed: 21,
    hw: 0.066,
    peak: 0.4,
    vee: 0.3,
    curl: 0.8,
    arch: 0.3,
    tip: 0.4,
    twist: 0.35,
    wave: 0.3,
    waveF: 4,
    holes: 1,
  },
  {
    name: 'worn',
    seed: 24,
    hw: 0.052,
    veins: 8,
    vee: 0.15,
    curl: 0.6,
    arch: 0.2,
    tip: 0.25,
    twist: 0.3,
    wave: 0.35,
    bites: 2,
    bite: 1.5,
    tears: 2,
    holes: 2,
    ragged: 0.03,
  },
].map((o) => ({ ...base, f: pinnate, ...o }));
export const TWIGS = [
  { name: 'twig1', seed: 41, len: 0.14, r: 0.0028, fork: 0.3 },
  { name: 'twig2', seed: 42, len: 0.13, r: 0.0026, fork: 0.3 },
];
const ALL = new Map([...LEAVES.map((o) => [o.name, [pinnate, o]]), ...TWIGS.map((o) => [o.name, [twig, o]])]);
const cache = new Map();
export function piece(name) {
  if (cache.has(name)) return cache.get(name);
  const e = ALL.get(name),
    K = e[0](e[1]);
  cache.set(name, K);
  return K;
}
export const release = () => cache.clear();

export function packKit(part, of) {
  return [...ALL.keys()].filter((_, i) => i % of === part).map((n) => ({ name: n, chain: chainOf(piece(n)) }));
}

export function packApart(part, of) {
  const had = new Set(cache.keys()),
    list = packKit(part, of);
  for (const { name } of list) if (!had.has(name)) cache.delete(name);
  return list;
}
export function adopt(list) {
  for (const { name, chain } of list) {
    if (cache.has(name)) continue;
    const o = ALL.get(name)[1],
      g = chain.geometry,
      n = g.position.length / 3,
      d = new Float32Array(n * ST);
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) d[i * ST + a] = g.position[i * 3 + a];
    cache.set(name, {
      d,
      n,
      L: chain.levels.map((l) => l.index),
      err: chain.levels.map((l) => l.error),
      lo: chain.lo,
      hi: chain.hi,
      kind: chain.kind,
      name,
      len: o.len,
      o,
      chain,
    });
  }
}
