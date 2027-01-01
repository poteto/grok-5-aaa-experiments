export const F0 = {
  alu: [0.913, 0.922, 0.924],
  ti: [0.542, 0.497, 0.449],
  steel: [0.669, 0.639, 0.598],
  copper: [0.955, 0.638, 0.538],
  gold: [1.0, 0.782, 0.344],
  silver: [0.972, 0.96, 0.915],
  nickel: [0.66, 0.609, 0.526],
  iron: [0.562, 0.565, 0.578],
};

export function rng(seed = 1) {
  let s = seed >>> 0;
  const sm = () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  let a = sm(),
    b = sm(),
    c = sm(),
    d = sm();
  const next = () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * next());
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  next.sign = () => (next() < 0.5 ? -1 : 1);
  return next;
}
export const DURATION = 24;
export const LAYOUT_SUN = [0.8377584577253452, 0.38649861254961465, 0.3857195730149999];

//
//
export const LAYOUT = {
  dock: { length: 900, width: 170, height: 150, trussBay: 15, longeronRadius: 0.35 },
  //
  hull: { x0: -330, x1: 360, radius: 34, centerY: 0, ribSpacing: 6, platedFrom: -330, platedTo: 170 },
  foundry: { center: [-430, 0, 0], crucibleRadius: 22, streamFrom: [-400, -5, 0], streamTo: [-345, -5, 0] },
  castingLine: { from: [-345, -5, 0], to: [-300, -30, 40] },
  habRing: { center: [560, 0, 0], radius: 250, tubeRadius: 14, spokes: 4, axis: [1, 0, 0], rpm: 1.2 },
  spine: { from: [360, 0, 0], to: [700, 0, 0], radius: 6 },
  radiators: { count: 6, size: [60, 18], anchorX: [-200, -100, 0, 100, 200, 300], y: 95 },
  solar: { count: 4, size: [120, 30], anchorX: [620, 680], z: [-1, 1] },
  //
};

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
export const skin = (layer, c, rough, metal, o = {}) => ({
  layer,
  color: c.map((v) => v / 0.72),
  rough: rough / (layer === 'blanketSkin' ? 0.55 : 0.5),
  metal,
  offset: 1,
  detail: 0.6,
  ...o,
});

export function defineMaterials(ml) {
  //
  ml.add('hull', skin('plateSkin', [0.68, 0.675, 0.66], 0.5, 0));
  ml.add('hullB', skin('plateSkin', [0.38, 0.4, 0.42], 0.5, 0.1));
  ml.add('dark', skin('plateSkin', [0.1, 0.104, 0.11], 0.55, 0.1));
  ml.add('hullPlates', {
    layer: 'ti',
    colorize: true,
    color: [1.2, 1.25, 1.3],
    wear: 0.3,
    grime: 0.3,
    detail: 0.5,
    decals: 0.12,
    macro: 0.6,
    aniso: -0.35,
  });
  //
  ml.add('alu', {
    layer: 'alu',
    wear: 0.3,
    grime: 0.15,
    detail: 0.35,
    decals: 0.1,
    macro: 0.35,
    aniso: -0.45,
    tintVar: 0.02,
  });
  ml.add('ti', {
    layer: 'ti',
    wear: 0.3,
    grime: 0.2,
    detail: 0.45,
    decals: 0.06,
    macro: 0.5,
    aniso: -0.5,
    tintVar: 0.03,
  });
  ml.add('weldSeam', { layer: 'ti', wear: 0.2, grime: 0.2, detail: 0.45, decals: 0, macro: 0.3, aniso: -0.3 });
  //
  ml.add('gold', skin('blanketSkin', [0.85, 0.5, 0.13], 0.46, 0.75, { scale: 0.5, kind: 2 }));
  ml.add('silver', skin('blanketSkin', [0.72, 0.72, 0.71], 0.5, 0.7, { scale: 0.5, kind: 2 }));
  ml.add('mliBlack', {
    layer: 'mli',
    colorize: true,
    dielFoil: true,
    color: [0.025, 0.025, 0.028],
    rough: 1.0,
    clearcoat: 0.6,
    coatRough: 0.2,
    coatFollow: true,
    wear: 0,
    grime: 0.1,
    detail: 0.1,
    decals: 0,
    macro: 0.3,
    tintVar: 0.05,
  });
  ml.add('betaCloth', skin('blanketSkin', [0.58, 0.565, 0.53], 0.8, 0, { scale: 0.5 }));
  //
  ml.add('rad', { layer: 'rad', wear: 0.3, grime: 0.25, detail: 0.2, decals: 0.04, macro: 0.5, uvOffset: 0 });
  ml.add('osr', { layer: 'rad', osr: true, wear: 0, grime: 0.05, detail: 0.05, decals: 0, macro: 0.2 });
  ml.add('solar', {
    layer: 'solar',
    wear: 0,
    grime: 0.08,
    detail: 0.05,
    decals: 0,
    macro: 0.3,
    clearcoat: 1.0,
    coatRough: 0.05,
    uvOffset: 0,
  });
  //
  ml.add('steel', {
    layer: 'trim',
    colorize: true,
    color: F0.steel,
    rough: 1.05,
    wear: 0.3,
    grime: 0.3,
    detail: 0.5,
    decals: 0,
    macro: 0.4,
    aniso: -0.4,
  });
  ml.add('copper', {
    layer: 'trim',
    colorize: true,
    color: F0.copper,
    rough: 0.9,
    wear: 0.3,
    grime: 0.3,
    detail: 0.5,
    decals: 0,
    macro: 0.4,
    aniso: -0.3,
  });
  ml.add('trimDark', {
    layer: 'trim',
    paintOver: true,
    color: [0.06, 0.062, 0.066],
    wear: 0.9,
    grime: 0.3,
    detail: 0.3,
    decals: 0,
    macro: 0.4,
  });
  ml.add('white', {
    layer: 'trim',
    paintOver: true,
    color: [0.64, 0.63, 0.6],
    wear: 0.8,
    grime: 0.3,
    detail: 0.3,
    decals: 0.1,
    macro: 0.4,
  });
  ml.add('hazard', {
    layer: 'trim',
    paintOver: true,
    hazard: true,
    color: [0.74, 0.73, 0.7],
    wear: 0.9,
    grime: 0.3,
    detail: 0.3,
    decals: 0,
    macro: 0.4,
  });
  //
  ml.add('composite', {
    layer: 'composite',
    wear: 0.2,
    grime: 0.2,
    detail: 0.15,
    decals: 0.04,
    macro: 0.4,
    clearcoat: 0.6,
    coatRough: 0.12,
    coatFollow: true,
    aniso: 0.75,
  });
  ml.add('deck', { layer: 'deck', wear: 0.5, grime: 0.4, detail: 0.4, decals: 0, macro: 0.5, uvOffset: 0 });
  ml.add('windows', {
    layer: 'windows',
    emissive: [1.8, 1.35, 0.9],
    wear: 0.3,
    grime: 0.2,
    detail: 0.2,
    decals: 0,
    macro: 0.3,
    uvOffset: 0,
  });
  ml.add('engineBell', {
    layer: 'engineBell',
    wear: 0,
    grime: 0.1,
    detail: 0.3,
    decals: 0,
    macro: 0.3,
    aniso: -0.3,
    uvOffset: 0,
  });
  ml.add('glow', {
    untextured: true,
    color: [0.1, 0.1, 0.1],
    rough: 0.5,
    metal: 0,
    emissive: [40, 12, 3],
    emissiveMode: 1,
  });
}
