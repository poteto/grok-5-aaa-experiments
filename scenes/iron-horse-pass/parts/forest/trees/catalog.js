export const SPECIES = ['larch', 'fir', 'spruce', 'pine', 'snag', 'log'];
export function makeCatalog() {
  const list = [];
  let seed = 101,
    fi = 0;
  const add = (species, cls, o) => {
    list.push({
      species,
      cls,
      age: 0.75,
      H: 22,
      crowd: 0.5,
      form: 'normal',
      vigor: 0.95,
      seed: (seed += 37),
      var: list.length,
      ...o,
    });
    return list.length - 1;
  };
  const fams = {
    larch: [0, 4, 0, 1, 0, 2, 4],
    fir: [0, 4, 0, 1, 0, 0, 4],
    spruce: [0, 4, 0, 0, 1, 0],
    pine: [3, 2, 1, 4],
  };
  const set = (sp, bands) => {
    const grow1 = (cls, H, age, crowd, extra) =>
      add(sp, cls, { H, age, crowd, fam: fams[sp][fi++ % fams[sp].length], ...extra });
    add(sp, 'sap', { age: 0.12, H: 2.2, crowd: 0.2 });
    add(sp, 'sap', { age: 0.25, H: 4, crowd: 0.4, fam: 1 });
    if (sp !== 'pine') {
      add(sp, 'sap', { age: 0.4, H: 4.8, crowd: 0.6 });
      add(sp, 'sap', { age: 0.5, H: 3.6, crowd: 0.2, edge: 1 });
    }
    for (const [H, n, ages] of bands)
      for (let i = 0; i < n; i++)
        grow1(
          'tree',
          H * (0.92 + 0.16 * ((i * 0.618) % 1)),
          ages[i % ages.length],
          [0.3, 0.8, 0.35, 0.65, 0.25, 0.9][i % 6],
          { edge: i % 4 === 1 ? 1 : 0 },
        );
    add(sp, 'broken', { age: 0.85, H: 20, crowd: 0.5, form: 'broken', fam: 1 });
    if (sp !== 'pine') add(sp, 'broken', { age: 0.9, H: 24, crowd: 0.6, form: 'broken', fam: 4 });
    add(sp, 'flagged', { age: 0.8, H: 9, crowd: 0.1, form: 'flagged', fam: 1 });
    if (sp !== 'pine') {
      add(sp, 'flagged', { age: 0.9, H: 18, crowd: 0.1, form: 'flagged' });
      add(sp, 'broken', { age: 0.8, H: 12, crowd: 0.4, form: 'broken' });
      add(sp, 'broken', { age: 0.95, H: 16, crowd: 0.7, form: 'broken' });
    }
    if (sp === 'larch') add(sp, 'flagged', { age: 0.9, H: 14, crowd: 0.1, form: 'flagged', fam: 2 });
  };
  set('larch', [
    [6, 5, [0.3, 0.45, 0.6, 0.4, 0.7]],
    [10, 8, [0.4, 0.55, 0.75, 0.45, 0.65, 0.85]],
    [14, 9, [0.55, 0.65, 0.85, 0.5, 0.75, 0.9]],
    [19, 10, [0.7, 0.6, 0.9, 0.75, 0.8, 0.95]],
    [25, 10, [0.85, 0.75, 0.97, 0.7, 0.9, 0.92, 0.8]],
    [31, 4, [0.9, 0.95, 0.85, 1]],
  ]);
  set('fir', [
    [6, 3, [0.35, 0.5, 0.7]],
    [10, 6, [0.5, 0.65, 0.85, 0.55]],
    [14, 7, [0.6, 0.8, 0.9, 0.7]],
    [19, 7, [0.75, 0.9, 0.7, 0.95]],
    [25, 6, [0.85, 0.95, 0.8]],
    [31, 3, [0.9, 1, 0.85]],
  ]);
  set('spruce', [
    [7, 3, [0.4, 0.65, 0.5]],
    [12, 5, [0.6, 0.8, 0.7]],
    [17, 6, [0.7, 0.88, 0.8]],
    [23, 5, [0.85, 0.95, 0.8]],
    [30, 3, [0.9, 1, 0.85]],
  ]);
  set('pine', [
    [10, 2, [0.5, 0.6]],
    [20, 3, [0.8, 0.95, 0.8]],
  ]);
  for (const sp of ['larch', 'fir', 'spruce']) {
    (sp === 'larch' ? [10, 15, 22] : [10, 17, 25]).forEach((H, i) =>
      add(sp, 'tree', { H, age: 0.75 + 0.1 * i, crowd: [0.5, 0.85, 0.4][i], sparse: 1, fam: i }),
    );
    [12, 19, 27].forEach((H, i) => add(sp, 'tree', { H, age: 0.9, crowd: 0.3 + 0.15 * i, hurt: 1, fam: i + 1 }));
    [16, 26].forEach((H, i) => add(sp, 'tree', { H, age: 0.95, crowd: 0.5, deadTop: 1, fam: i }));
  }
  for (let i = 0; i < 7; i++) add('snag', 'snag', { H: 8 + i * 3.5, var: i });
  for (let i = 0; i < 4; i++) add('snag', 'broken', { H: 7 + i * 5, var: i, form: 'broken' });
  for (let i = 0; i < 3; i++) add('snag', 'charred', { H: 6 + i * 7, form: 'charred', var: i });
  for (let i = 0; i < 3; i++) add('log', 'log', { H: 5 + i * 5, var: i });
  add('log', 'charred', { H: 6, form: 'charred' });
  return list;
}
export function hash1(i) {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
}
export function classOf(t) {
  const h = t.height,
    age = t.age ?? Math.min(1, h / 30);
  if (t.species === 'log') return t.form === 'charred' ? 'charred' : 'log';
  if (t.species === 'snag' || t.form === 'charred')
    return t.form === 'charred' ? 'charred' : t.form === 'broken' ? 'broken' : 'snag';
  if (t.form === 'broken') return hash1((t.id | 0) + 301) < 0.3 ? 'broken' : 'tree';
  if (t.form === 'flagged') return 'flagged';
  if (h < 5.5 || (age < 0.25 && h < 7)) return 'sap';
  return 'tree';
}
export function picker(list) {
  const by = new Map();
  list.forEach((s, i) => {
    if (s.hero != null) return;
    const k = s.species + '/' + s.cls;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(i);
  });
  return (t) => {
    let sp = SPECIES.includes(t.species) ? t.species : 'fir';
    if (t.form === 'charred' && sp !== 'log') sp = 'snag';
    let c = by.get(sp + '/' + classOf(t)) || by.get(sp + '/tree');
    const ask = t.form === 'sparse' ? 'sparse' : t.form === 'deadtop' ? 'deadTop' : '';
    if (ask) {
      const m = (by.get(sp + '/tree') || []).filter((i) => list[i][ask]);
      if (m.length) c = m;
    }
    const wood = sp === 'snag' || sp === 'log';
    const age = t.age ?? 0.7,
      cr = t.crowd ?? 0.5,
      id = t.id | 0;
    let best = c[0],
      bs = 1e9;
    for (let k = 0; k < c.length; k++) {
      const S = list[c[k]];
      const s =
        Math.abs(Math.log(t.height / S.H)) * 1.4 +
        (wood
          ? 0
          : 0.45 * Math.abs(cr - S.crowd) +
            0.5 * Math.abs(age - S.age) +
            (t.edge != null ? 0.3 * Math.abs(t.edge - (S.edge || 0)) : 0)) +
        1.3 * hash1((id * 31 + k * 7) | 0);
      if (s < bs) {
        bs = s;
        best = c[k];
      }
    }
    return best;
  };
}
const BASE = {
  larch: [0.272, 0.205, 0.042],
  fir: [0.06, 0.086, 0.044],
  spruce: [0.058, 0.08, 0.04],
  pine: [0.066, 0.082, 0.04],
};
const TRT = {
  larch: [0.225, 0.168, 0.02],
  fir: [0.033, 0.044, 0.013],
  spruce: [0.03, 0.04, 0.012],
  pine: [0.028, 0.037, 0.012],
};
export const GOLD = [
  [0.205, 0.19, 0.045],
  [0.256, 0.201, 0.044],
  [0.287, 0.202, 0.044],
  [0.278, 0.176, 0.045],
  [0.258, 0.155, 0.046],
];
const FALL = GOLD;
let rampOf = (h) => {
  const x = Math.min(1, Math.max(0, h)) * 4,
    i = Math.min(3, Math.floor(x));
  return FALL[i].map((a, k) => a + (FALL[i + 1][k] - a) * (x - i));
};
let BARK = {};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const SAT = 1.0;
const rein = (c, s = SAT) => {
  const l = lum(c);
  return [0, 1, 2].map((k) => Math.max(0, l + (c[k] - l) * s));
};
export function setPalette(M) {
  if (!M) return;
  for (const k in BASE) {
    if (M.ALBEDO?.[k]?.length >= 3) BASE[k] = M.ALBEDO[k].slice(0, 3);
    if (M.TRANSMIT?.[k]?.length >= 3) TRT[k] = M.TRANSMIT[k].slice(0, 3);
  }
  TRT.larch = BASE.larch.map((v, i) => v * [0.86, 0.84, 0.5][i]);
  BARK = M.ALBEDO || {};
}
export function transmitK(sp) {
  const k = BASE[sp] ? sp : 'fir',
    c = sp === 'larch' ? rein(rampOf(0.5)) : rein(BASE[k], 1.2),
    t = rein(
      sp === 'larch' ? TRT[k].map((v, i) => (v / BASE.larch[i]) * rampOf(0.5)[i]) : TRT[k],
      sp === 'larch' ? SAT : 1.0,
    );
  return c.map((v, i) => t[i] / v);
}
export function albedoOf(t) {
  const id = t.id | 0;
  let c;
  if (t.species === 'larch') {
    const r = hash1(id + 5) * 0.75 + hash1(id + 8) * 0.25;
    let h = 0.5 + ((t.hue ?? HUE0) - HUE0) * 0.8 + (r - 0.5) * 0.95 - ((t.age ?? 0.7) < 0.45 ? 0.1 : 0);
    h = h > 0.5 ? 0.5 + (h - 0.5) * 0.8 : h;
    c = rein(
      rampOf(h).map((x, k) => x * [0.91, 0.885, 0.88][k]),
      1.1 + 0.12 * hash1(id + 43),
    );
  } else {
    const k = BASE[t.species] ? t.species : 'fir',
      warm = ((t.hue ?? 0.5) - 0.5) * 1.0;
    const wv = warm + (hash1(id + 41) - 0.5) * 1.8;
    c = rein(BASE[k], 1.0 + 0.15 * hash1(id + 43)).map(
      (v, j) => v * [0.76, 0.8, 0.76][j] * (1 + [0.16, 0.03, -0.14][j] * wv),
    );
  }
  const v =
    (t.species === 'larch'
      ? t.hero || t.framing
        ? 0.95
        : 0.85 + 0.27 * hash1(id + 17)
      : 0.78 + 0.48 * hash1(id + 17)) + ((t.age ?? 0.7) < 0.4 ? 0.05 : 0);
  const tint = [0, 1, 2].map((k) => Math.min(1.6, Math.max(0.5, t.tint?.[k] ?? 1))),
    tl = lum(tint);
  const ctr = CTR[t.species === 'larch' ? 0 : 1];
  const tw = t.species === 'larch' ? 0.35 : 0.45;
  return c.map((x, k) => x * v * (0.6 + 0.4 * tl) * (1 + (tint[k] / tl / ctr[k] - 1) * tw));
}
export function barkOf(g, dead) {
  if (g.form === 'charred') return [0.03, 0.028, 0.027];
  if (g.species === 'snag' || g.species === 'log') return [0.22, 0.21, 0.195];
  if (dead) return [0.14, 0.13, 0.12];
  const L = BARK.larchBark || [0.13, 0.095, 0.075],
    S = BARK.spruceBark || [0.11, 0.1, 0.09];
  return (
    { larch: [0.105, 0.082, 0.068], pine: rein(L, 0.75).map((v) => v * 1.08), spruce: [0.095, 0.083, 0.074] }[
      g.species
    ] || [0.1, 0.093, 0.085]
  );
}
export function barkTable() {
  return ['larch', 'fir', 'spruce', 'pine'].map((species) => barkOf({ species }, false));
}
export function weather(trees) {
  const dead = (t) => t.form === 'snag' || t.form === 'dead';
  let own = 0,
    n = 0;
  for (const t of trees)
    if (t.height > 9 && t.species !== 'log') {
      n++;
      if (t.species === 'snag' || dead(t)) own++;
    }
  const flagged =
    (own > 0 && trees.some((t) => dead(t) || t.form === 'sparse' || t.form === 'deadtop')) ||
    trees.some((t) => t.form === 'sparse' || t.form === 'deadtop');
  const rate = trees.length > 60 && !flagged ? Math.max(0, 0.03 - own / Math.max(1, n)) : 0;
  return trees.map((t, i) => {
    if (dead(t))
      return { ...t, species: 'snag', form: hash1(((t.id ?? i) | 0) + 91) < 0.3 ? 'broken' : 'normal', hero: false };
    if (
      !rate ||
      t.hero ||
      t.framing ||
      t.height < 13 ||
      !SPECIES.slice(0, 4).includes(t.species) ||
      t.form === 'charred'
    )
      return t;
    const id = ((t.id ?? i) | 0) * 3,
      p = rate * (0.4 + 1.2 * (t.age ?? 0.5)) * ((t.vigor ?? 0.7) < 0.5 ? 1.4 : 0.85);
    if (hash1(id + 1013) > p) return t;
    const br = hash1(id + 77) < 0.35;
    return { ...t, species: 'snag', form: br ? 'broken' : 'normal', height: t.height * (br ? 0.75 : 0.95) };
  });
}
const CTR = [
  [1, 1, 1],
  [1, 1, 1],
];
let HUE0 = 0.52;
export function setTintCentre(trees) {
  let hs = 0,
    hn = 0;
  for (const t of trees)
    if (t.species === 'larch' && t.hue != null) {
      hs += t.hue;
      hn++;
    }
  if (hn > 50) HUE0 = hs / hn;
  const acc = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (const t of trees) {
    if (!BASE[t.species] || !t.tint) continue;
    const a = acc[t.species === 'larch' ? 0 : 1],
      l = lum(t.tint) || 1;
    for (let k = 0; k < 3; k++) a[k] += t.tint[k] / l;
    a[3]++;
  }
  acc.forEach((a, j) => {
    if (a[3] > 20) CTR[j] = [0, 1, 2].map((k) => a[k] / a[3]);
  });
}
