import { rng } from './util.js';
import { twigSpray, pinnate } from './twig-spray.js';

const TWIN_FACE = [0.966, -0.257];

const OPEN = { role: 'open', solidRole: 'open', tipRole: 'tip', tipS: 1.0, maxTufts: 3200, capK: 4 };

const FIT = {
  birch: {
    'hero-t2': {
      face: TWIN_FACE,
      prio: 1,
      fixSeed: 9,
      fill: 0.89,
      tone: -0.12,
      ext: 1.0,
      gain: [0.93, 0.98, 1.25],
      cover: [0.75, 0.97],
      p: {
        ...OPEN,
        taper: 0.88,
        wide: 1.05,
        topW: 0.9,
        tipU: 0.7,
        tipThin: 0.75,
        tipS: 0.9,
        tipOut: 0.45,
        tipJit: 0.25,
        dress: 0.75,
        clumpShare: 0.35,
        lumpW: 0.45,
        solidRole: 'fine2',
        solid: 0.15,
        solidTop: 0.15,
      },
    },
  },
  rowan: {
    'hero-t3': {
      prio: 1,
      height: 5.2,
      radius: 2.1,
      base: 0.13,
      fixSeed: 21,
      ext: 0.48,
      tone: 0.15,
      gain: [0.93, 0.95, 1.28],
      dapple: 0.9,
      fill: 0.82,
      p: {
        swap: ['airy', 0.8],
        maxTufts: 3200,
        capK: 4,
        clumpShare: 0.45,
        lobeAmp: 0.22,
        gaps: 1,
        asym: 0.15,
        prof: [0.5, 0.7, 0.4],
        lumpW: 0.6,
        lump: 0.8,
      },
    },
  },
  alder: {
    'hero-t0': {
      prio: 1,
      height: 12.4,
      radius: 5.2,
      fill: 0.93,
      ext: 1.1,
      gain: [1.1, 1.1, 1.25],
      tone: 0.0,
      fixSeed: 12,
      p: {
        swap: ['airy', 0.8],
        clumpR: 0.9,
        clumpSp: 1.6,
        clumpShare: 0.5,
        clumpJit: 0.4,
        deep: 0.45,
        lumpW: 0.5,
        lobeAmp: 0.28,
        prof: [0.6, 0.35, 0.2],
        maxTufts: 3200,
        capK: 3,
      },
    },
  },
};

const MORE = {
  birch: [
    {
      from: 'hero-t2',
      id: 'hero-e2',
      height: 3.9,
      radius: 1.0,
      fixSeed: 6,
      fill: 0.9,
      tone: -0.2,
      ext: 0.95,
      gain: [0.64, 0.62, 0.8],
      prio: 1,
      cover: [0.75, 0.97],
      p: {
        ...OPEN,
        role: 'small',
        solidRole: 'small',
        solid: 0,
        solidTop: 0,
        wide: 0.9,
        sucker: 0.4,
        topW: 1.6,
        tipU: 0.8,
        tipThin: 0.15,
        tipS: 0.8,
        win: 0.5,
        tipOut: 0.45,
        tipJit: 0.18,
        dress: 2,
        lift0: 1.4,
        minY: 1.3,
        below: 0.1,
        taper: 1.45,
        inset: 0.22,
        sprayS: 0.8,
      },
    },
  ],
  rowan: [
    {
      from: 'hero-t3',
      id: 'hero-t1',
      height: 9,
      radius: 4.2,
      age: 0.8,
      fixSeed: 12,
      fill: 0.86,
      tone: 0.2,
      base: 0.2,
      prio: 0,
      ext: 0.85,
      gain: 1,
      stems: 4,
      p: {
        swap: null,
        maxTufts: 2250,
        capK: 2.2,
        clumpShare: 0.5,
        prof: [0.56, 0.5, 0.5],
        lumpW: 0.4,
        lump: 0.9,
        airyTop: 0,
        clumpR: 0.8,
        lobeAmp: 0.28,
        gaps: 1.5,
        asym: 0.2,
        splay: 0.4,
      },
    },
  ],
};

const SPRAYS = {
  alder(kit, seed) {
    const R = rng(seed * 31 + 3),
      sh = kit.shapes,
      b = {
        role: 'airy',
        len: 0.8,
        kids: 7,
        kidLen: 0.42,
        grand: 3,
        grandLen: 0.22,
        node: 0.045,
        pair: 0.5,
        size: 0.085,
        tone: 0.05,
        droop: 0.3,
        incl: 38,
        hangP: 0.45,
        r0: 0.007,
        flat: 0.4,
        up: [0, 0.5, 1],
      };
    kit.modules.push(
      twigSpray(R, sh, 'airy_a', b),
      twigSpray(R, sh, 'airy_b', { ...b, len: 0.7, kidLen: 0.48, angle: 1.0 }),
    );
  },
  rowan(kit, seed) {
    const R = rng(seed * 31 + 9),
      sh = kit.shapes,
      b = {
        role: 'airy',
        leaf: pinnate,
        len: 0.55,
        kids: 6,
        kidLen: 0.26,
        grand: 1,
        grandLen: 0.14,
        node: 0.07,
        pair: 0.15,
        size: 0.21,
        tone: 0.1,
        droop: 0.25,
        incl: 38,
        hangP: 0.5,
        outK: 0.5,
        r0: 0.006,
      };
    kit.modules.push(
      twigSpray(R, sh, 'airy_a', b),
      twigSpray(R, sh, 'airy_b', { ...b, len: 0.5, kidLen: 0.3, angle: 1.0 }),
    );
  },
  birch(kit, seed) {
    const R = rng(seed * 31 + 5),
      sh = kit.shapes,
      b = {
        role: 'open',
        len: 0.62,
        kids: 8,
        kidLen: 0.32,
        grand: 3,
        grandLen: 0.16,
        node: 0.03,
        pair: 0.6,
        size: 0.066,
        tone: 0.15,
        droop: 0.35,
      };
    kit.modules.push(
      twigSpray(R, sh, 'open_a', b),
      twigSpray(R, sh, 'open_b', { ...b, len: 0.55, kidLen: 0.36, angle: 0.95 }),
      twigSpray(R, sh, 'open_c', { ...b, kids: 9, droop: 0.6 }),
    );
    const s = { ...b, role: 'small', size: 0.05, node: 0.024, pair: 0.75, grand: 4, grandLen: 0.17, tone: 0.05 };
    kit.modules.push(
      twigSpray(R, sh, 'small_a', s),
      twigSpray(R, sh, 'small_b', { ...s, len: 0.55, kidLen: 0.36, angle: 0.95 }),
    );
    kit.modules.push(
      twigSpray(R, sh, 'tip_a', {
        ...b,
        role: 'tip',
        len: 0.6,
        kids: 7,
        kidLen: 0.17,
        grand: 1,
        grandLen: 0.1,
        angle: 0.6,
        up: [0, 1, 0.3],
        droop: 0.1,
        incl: 55,
        node: 0.026,
        size: 0.06,
        tone: 0.2,
        flat: 0,
      }),
    );
    kit.modules.push(
      twigSpray(R, sh, 'tip_b', {
        ...b,
        role: 'tip',
        len: 0.55,
        kids: 6,
        kidLen: 0.2,
        grand: 1,
        grandLen: 0.1,
        angle: 0.7,
        up: [0, 1, 0.3],
        droop: 0.15,
        incl: 55,
        node: 0.026,
        size: 0.06,
        tone: 0.2,
        flat: 0,
      }),
    );
  },
};

export function withOwn(G) {
  const fit = FIT[G.species];
  if (!fit) return G;
  const variants = G.variants.map((v) =>
    fit[v.id] ? { ...v, ...fit[v.id], p: fit[v.id].p ? { ...(v.p || {}), ...fit[v.id].p } : v.p } : v,
  );
  for (const { from, p, ...m } of MORE[G.species] || []) {
    const src = variants.find((v) => v.id === from);
    if (!src) continue;
    variants.push({ ...src, ...m, hero: true, p: p ? { ...(src.p || {}), ...p } : src.p });
  }
  const more = SPRAYS[G.species];
  return {
    ...G,
    species: G.species,
    buildKit: (seed) => {
      const kit = G.buildKit(seed);
      if (more && kit.modules[0]?.parts) more(kit, seed || 1);
      return kit;
    },
    variants,
    growTree: (kit, v, seed) => G.growTree(kit, v, seed),
  };
}
