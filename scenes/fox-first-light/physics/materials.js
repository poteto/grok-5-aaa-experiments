const P = (value, unit, basis, source) => ({ value, unit, basis, source });
const M = (v, u, s) => P(v, u, 'measured', s),
  D = (v, u, s) => P(v, u, 'derived', s),
  C = (v, u, s) => P(v, u, 'calibrated', s),
  E = (v, u, s) => P(v, u, 'estimate', s);

const ground = (o) => ({
  kind: 'ground',
  bulb: o.bulb || E(0, '-', 'punching length / indenter radius; 0 selects the confined-column law'),
  density: o.density,
  layer: o.layer,
  strength: o.strength,
  hardening: o.hardening,
  stiffness: o.stiffness || E(1.5e6, 'Pa/m', 'elastic unloading stiffness; keeps rebound near 1-3 mm'),
  damping: o.damping || E(1.0, '-', 'damping ratio of the elastic contact'),
  creep: o.creep || E(0.08, 's', 'compaction time constant; Alvarado 2022 use 0.2 s in a linear preset'),
  depthGain: o.depthGain || E(1.0, '1/m', 'relative strength gained per metre of depth'),
  drag:
    o.drag ||
    C(2, '-', 'p += k rho v^2; Agarwal 2020 use 1 in grains, raised toward the added-mass factor of Yuk 2024'),
  shape: o.shape || E(1.0, '-', 'multiplier on lateral ploughing resistance'),
  lateral: o.lateral || E(0.6, '-', 'lateral yield stress as a fraction of vertical yield stress'),
  cohesion:
    o.cohesion ||
    E(
      300,
      'Pa',
      'shear cohesion under a planted foot; with mu 0.6 gives 1.1x the Richmond 1995 vehicle traction at 10 kPa (Mellor 1975 shear ~0.3-1 kPa at 150 kg/m3)',
    ),
  mu:
    o.mu ||
    E(
      0.6,
      '-',
      'friction of a furred paw on snow; Richmond 1995 vehicle traction gives 0.57 at 10 kPa and 0.50 at 20 kPa in shallow snow',
    ),
  muSlip: o.muSlip || E(0.45, '-', 'kinetic friction'),
  shearK: o.shearK || E(0.006, 'm', 'Janosi-Hanamoto shear displacement modulus, terramechanics order of magnitude'),
  crust: o.crust || M(0, 'Pa', 'no crust'),
  crustThickness: o.crustThickness || E(0.015, 'm', 'crust thickness'),
  displace:
    o.displace || D(0.08, '-', 'small displaced share; Barraclough 2014 Poisson ratio < 0.025, Sumner 1999 use 0'),
  repose: o.repose || M(0.73, 'tan', 'Theile 2020: 36 deg for loose rounded grains at -5 C'),
  wall: o.wall || E(3.0, 'tan', 'slope held by cohesive pit walls; Sumner 1999 allow 90 deg'),
  stick: o.stick || E(0.5, '-', 'relative tendency to adhere to fur'),
  eject: o.eject || M(0.031, '-', 'Deboeuf 2009: share of impact energy carried by granular ejecta (proxy)'),
});

export const LIBRARY = {
  air: {
    kind: 'air',
    temperature: E(-10, 'C', 'scene choice within the -8..-15 C range'),
    humidity: E(0.85, '-', 'Yuk 2024 logged 81-87%'),
    density: D(1.34, 'kg/m3', 'ideal gas at -10 C, 101.3 kPa'),
    viscosity: D(1.27e-5, 'm2/s', 'kinematic viscosity of air near -10 C'),
    turbulence: M(0.25, '-', 'Cardona & Dabiri 2021: most common turbulence intensity in forest'),
  },
  'snow.powder': ground({
    density: M(80, 'kg/m3', 'Judson & Doesken 2000: 72% of fresh snow 50-100'),
    layer: E(0.4, 'm', 'compressible depth'),
    strength: C(200, 'Pa', 'fits ~13 cm sink at 4.4-9 kPa, near the 14 cm gait change in Vanmechelen 2026'),
    hardening: E(
      9,
      '-',
      'tuned with the low onset for fresh snow; Abele & Gow 1975 confined curves imply 3-5.5 between 10 and 100 kPa; little data below 100 kg/m3',
    ),
    cohesion: E(150, 'Pa', 'no shear data below 100 kg/m3'),
    mu: E(
      0.9,
      '-',
      'paw embedded, shear through deep snow; kept above the Richmond 1995 shallow-snow value 0.57 at 10 kPa',
    ),
    stick: E(0.7, '-', ''),
  }),
  'snow.deep': ground({
    density: M(100, 'kg/m3', 'Yuk 2024: 87-106'),
    layer: E(0.6, 'm', 'deep loose pack'),
    bulb: C(3, '-', 'punching length in indenter radii'),
    strength: C(8000, 'Pa', 'pressure at sink = bulb*r; calibrated to ~7 cm paw sink and ~0.3 m body dive'),
    hardening: C(0.7, '-', 'power-law exponent in punching mode; fresh snow has a long plateau (Theile 2020)'),
    cohesion: E(200, 'Pa', ''),
    mu: E(0.8, '-', ''),
    stick: E(0.7, '-', ''),
    creep: E(0.04, 's', ''),
    lateral: E(0.3, '-', 'near the 0.22 drag/push ratio of 3D-RFT'),
  }),
  'snow.fresh': ground({
    density: M(100, 'kg/m3', 'Yuk 2024: 87-106; Wiscombe & Warren 1980'),
    layer: E(0.25, 'm', 'compressible depth'),
    strength: C(
      700,
      'Pa',
      'fitted so a walking fox paw sinks about 5-6 cm (Pozzanghera 2016 mean 4.1 cm overall); between in-situ tensile ~0.3 kPa (Jamieson & Johnston 1990) and bonded collapse ~1.5-3 kPa (Mellor 1975)',
    ),
    hardening: C(
      8,
      '-',
      'paired with the low onset; total compaction at 10 kPa is 28% vs ~23% in Abele & Gow 1975; their slope at 10-100 kPa is ~2.8, Barraclough 2014 7-8 in dense snow',
    ),
  }),
  'snow.settled': ground({
    density: M(170, 'kg/m3', 'Lowe 2010 lab snow 172; Gaume 2018 slab 159'),
    layer: E(0.25, 'm', ''),
    strength: C(
      3500,
      'Pa',
      '~1.5-3 cm paw sink; inside Mellor 1975 bonded snow at 150-200 kg/m3 (strength ~2-15, collapse ~2-10 kPa)',
    ),
    hardening: C(8, '-', 'Barraclough 2014 in dense snow; Abele & Gow 1975 imply ~4 at 10-100 kPa'),
    cohesion: D(
      800,
      'Pa',
      'within ~0.3-3 kPa shear strength read from Mellor 1975 charts at 150-200 kg/m3, dry bonded snow -3..-10 C; added to friction here',
    ),
    mu: E(0.6, '-', 'Richmond 1995 vehicle traction 0.57 at 10 kPa includes cohesion'),
    stick: E(0.35, '-', ''),
  }),
  'snow.packed': ground({
    density: E(320, 'kg/m3', 'above Sullender 2023 support threshold 220-310'),
    layer: E(0.15, 'm', ''),
    strength: M(40000, 'Pa', 'Gaume 2018 slabs 24-93 kPa at 159-279; just above Mellor 1975 ~10-30 kPa at 250 kg/m3'),
    hardening: M(8, '-', 'Barraclough 2014'),
    cohesion: E(0, 'Pa', ''),
    mu: E(0.45, '-', ''),
    muSlip: E(0.3, '-', ''),
    stiffness: E(6e6, 'Pa/m', ''),
    stick: E(0.05, '-', ''),
    eject: E(0.005, '-', ''),
  }),
  'snow.crust': ground({
    density: E(110, 'kg/m3', 'soft snow under a crust; crust lowers mean sink (Halpin & Bissonette 1988)'),
    layer: E(0.3, 'm', ''),
    strength: E(
      300,
      'Pa',
      'loose snow under crust; at the low end of in-situ strength, ~0.3 kPa tensile at 100 kg/m3 (Jamieson & Johnston 1990)',
    ),
    hardening: E(8, '-', 'Barraclough 2014; Abele & Gow 1975 confined curves imply 3-5.5 between 10 and 100 kPa'),
    crust: C(9000, 'Pa', 'failure pressure chosen between standing and push-off paw pressure'),
    cohesion: E(0, 'Pa', ''),
    mu: E(0.35, '-', 'on intact crust'),
    muSlip: E(0.25, '-', ''),
    stiffness: E(4e6, 'Pa/m', ''),
    stick: E(0.4, '-', ''),
  }),
  ice: ground({
    density: M(917, 'kg/m3', 'Wiscombe & Warren 1980'),
    layer: E(0.01, 'm', ''),
    strength: E(1e8, 'Pa', 'rigid'),
    hardening: E(1, '-', ''),
    stiffness: E(2e7, 'Pa/m', ''),
    cohesion: E(0, 'Pa', ''),
    mu: D(
      0.12,
      '-',
      'middle of 0.02-0.21 for printed bear-pad-like bumps on shaved ice at -20 C, 100 kPa, 2 mm/s (Orndorf 2022); paws differ',
    ),
    muSlip: E(0.08, '-', ''),
    stick: E(0, '-', ''),
    displace: E(0, '-', ''),
    eject: E(0, '-', ''),
    drag: E(0, '-', ''),
  }),
  earth: ground({
    density: E(1500, 'kg/m3', 'frozen soil'),
    layer: E(0.01, 'm', ''),
    strength: E(1e8, 'Pa', 'rigid'),
    hardening: E(1, '-', ''),
    stiffness: E(2e7, 'Pa/m', ''),
    cohesion: E(0, 'Pa', ''),
    mu: E(0.7, '-', ''),
    muSlip: E(0.55, '-', ''),
    stick: E(0, '-', ''),
    displace: E(0, '-', ''),
    eject: E(0, '-', ''),
    drag: E(0, '-', ''),
  }),
  fur: {
    kind: 'coat',
    modulus: M(
      2.7e9,
      'Pa',
      'Schulz 2026 (arXiv:2607.22023) cat hair, 50 nm indentation, about 4x lower at 700 nm; human hair bending gives ~4 GPa (Goldstein 2012)',
    ),
    density: M(1300, 'kg/m3', 'Goldstein 2012 human keratin'),
    guardDiameter: M(6e-5, 'm', 'Nowicki 2012: 47-68 um'),
    underDiameter: E(1.5e-5, 'm', ''),
    guardCount: M(3.8e6, '1/m2', 'Nowicki 2012 winter fox'),
    underCount: M(1.17e8, '1/m2', 'Nowicki 2012 winter fox'),
    pressure: E(
      60,
      'Pa',
      'van Wyk prefactor K: p = K ((1/(1-c))^3 - 1); fitted over 0.05-5 kPa to the Ito & Mamiya 1983 silver fox pelt (~0.5 strain at 4.9 kPa from a 49 Pa start, dressed, 20 C) under an assumed 25% loose outer layer; see measured.js',
    ),
    maxCompression: E(
      0.82,
      '-',
      'fraction of loft that can be pressed out; beyond the 0.45-0.72 that Ito & Mamiya 1983 reached at 4.9 kPa',
    ),
    recovery: E(0.35, 's', 'time for pressed fur to lift again; Ito & Mamiya 1983 report no time dependence'),
    mu: E(0.4, '-', 'fur sliding on snow or bark'),
    frequency: D(6, 'Hz', 'cantilever estimate 4-11 Hz for 4-7 cm guard hairs'),
    damping: E(0.45, '-', ''),
    hold: E(0.25, 'kg/m2', 'snow mass the coat can hold'),
    pickup: E(0.02, '-', 'share of swept snow mass retained'),
    bond: E(60, 'm/s2', 'acceleration at which loosely held snow lets go; awaiting adhesion data'),
  },
  tissue: {
    kind: 'soft',
    modulus: E(2e4, 'Pa', 'relaxed soft tissue 5-50 kPa'),
    poisson: E(0.48, '-', 'nearly incompressible'),
    density: E(1000, 'kg/m3', ''),
    frequency: E(6, 'Hz', '4-8 Hz'),
    damping: E(0.35, '-', ''),
  },
  pad: {
    kind: 'soft',
    modulus: D(
      6e5,
      'Pa',
      'apparent tangent modulus k t/A at standing load for a 6 kg fore pad from Chi & Roth 2010 (dog pads 1-2 MPa); cadaver pads at 0.01 mm/s',
    ),
    poisson: E(0.45, '-', ''),
    density: E(1050, 'kg/m3', ''),
    thickness: D(0.008, 'm', 'pad thickness scaled as M^1/3 to 6 kg from Chi & Roth 2010 (dogs 7-12.6 mm, cat 6.5 mm)'),
    spreadGain: E(
      0.3,
      '-',
      'maximum fractional gain of footprint area under load; no toe-spread data. Labrador paw area changed 5-11% under a 15% pack on firm ground, not significant (Bockstahler 2016)',
    ),
    spreadLoad: E(15, 'N', 'load scale of toe spreading'),
    spreadTime: E(0.04, 's', ''),
  },
  whisker: {
    kind: 'rod',
    modulus: M(3.28e9, 'Pa', 'Schulz 2026 cat whisker base'),
    tipModulus: M(0.38e9, 'Pa', 'Schulz 2026 tip'),
    density: M(1300, 'kg/m3', 'Goldstein 2012 human keratin'),
    damping: E(0.2, '-', ''),
    cd: E(1.2, '-', 'cylinder drag'),
  },
  birch: {
    kind: 'rod',
    modulus: M(
      9.9e9,
      'Pa',
      'Cardona & Dabiri 2021 citing Niklas & Spatz 2010; inside 8.1-11.4 GPa for green birch, USDA Wood Handbook 2021',
    ),
    tipModulus: M(9.9e9, 'Pa', 'same'),
    density: D(850, 'kg/m3', 'inside 830-910 kg/m3 computed for green paper birch (USDA Wood Handbook 2021)'),
    damping: M(0.086, '-', 'Jackson 2019, 8.6%; whole-tree value, one bare stem measured 0.024-0.03 (Kovacic 2018)'),
    cd: E(1.1, '-', 'cylinder drag'),
    breakStrain: E(
      0.008,
      '-',
      'equivalent rupture strain; clear green birch gives MOR/E 0.0055 (USDA Wood Handbook 2021), raised for freezing and twig flexibility',
    ),
    yieldStrain: E(
      0.008,
      '-',
      'limits stem force at 79 MPa; clear green birch breaks at 44-65 MPa and gains strength when frozen (USDA Wood Handbook 2021)',
    ),
  },
  grass: {
    kind: 'rod',
    modulus: D(
      2.5e9,
      'Pa',
      'dry ripe barley straw 2.49 GPa (Gianinetti & Baronchelli 2024), wall value applied to a solid section; cereal analog',
    ),
    tipModulus: E(1.25e9, 'Pa', 'kept at half the base modulus'),
    density: E(300, 'kg/m3', 'bulk density of hollow dry culm'),
    damping: D(0.1, '-', 'wheat and oats in Baker 2014 lodging model; green to ripening field plants'),
    cd: E(1.3, '-', ''),
    breakStrain: D(0.0185, '-', '46 MPa / 2.49 GPa, dry barley straw (Gianinetti & Baronchelli 2024)'),
    yieldStrain: D(
      0.0128,
      '-',
      'force limit: dry barley rupture strain less the 31% loss at a node (Gianinetti & Baronchelli 2024)',
    ),
  },
  snowclump: {
    kind: 'loose',
    density: E(180, 'kg/m3', 'lightly compacted clump'),
    mu: M(0.53, '-', 'Theile 2020 snow-snow after failure'),
    restitution: E(0.05, '-', ''),
    cd: E(0.8, '-', ''),
    shatter: E(2.5, 'm/s', 'impact speed above which a clump breaks'),
  },
  bark: { kind: 'rigid', mu: E(0.5, '-', ''), restitution: E(0.1, '-', '') },
  grain: {
    kind: 'loose',
    c0: M(0.6, '-', 'Aksamit 2025 (arXiv:2505.17028)'),
    d0: M(5.83, '-', 'Aksamit 2025'),
    density: M(150, 'kg/m3', 'Aksamit 2025 range 80-500'),
  },
  body: {
    kind: 'body',
    legStiffness: D(2400, 'N/m', 'Farley 1993: 0.715 M^0.67 kN/m for the pair in contact, M = 6 kg'),
    footload: M(4410, 'Pa', 'Nasimovich 1955 via Whiteman & Buskirk 2013: 45 g/cm2'),
    foreShare: D(
      0.64,
      '-',
      'share of peak vertical force on forepaws, walking Labradors (Bockstahler 2016); transferred to fox',
    ),
  },
};

export class Materials {
  constructor(overrides) {
    this.meta = {};
    this.table = {};
    for (const k in LIBRARY) this.define(k, LIBRARY[k]);
    this.later = {};
    if (overrides) {
      overrides = structuredClone(overrides);
      const now = {};
      for (const n in overrides) (this.table[n] || overrides[n].base ? now : this.later)[n] = overrides[n];
      this.override(now);
    }
  }
  define(name, spec) {
    const m = { name, kind: spec.kind || 'custom' },
      meta = {};
    for (const k in spec) {
      if (k === 'kind' || k === 'name') continue;
      const s = spec[k];
      if (typeof s === 'number') {
        m[k] = s;
        meta[k] = E(s, '', 'user value');
      } else {
        m[k] = s.value;
        meta[k] = { ...s };
      }
    }
    this.table[name] = m;
    this.meta[name] = meta;
    return m;
  }
  override(o) {
    for (const n in o) {
      if (!this.table[n]) {
        const base = o[n].base;
        if (!base) throw new Error('unknown material ' + n);
        (this.derived ||= {})[n] = base;
        this.table[n] = { ...this.get(base), name: n };
        this.meta[n] = { ...this.meta[base] };
      }
      for (const k in o[n]) {
        if (k === 'base') continue;
        const s = o[n][k],
          old = this.meta[n][k];
        const rec = typeof s === 'number' ? E(s, old ? old.unit : '', 'user override') : { ...s };
        this.table[n][k] = rec.value;
        this.meta[n][k] = rec;
      }
    }
  }
  get(n) {
    if (typeof n === 'object' && n) return n;
    const m = this.table[n];
    if (!m) throw new Error('unknown material ' + n);
    return m;
  }
  pending() {
    return Object.keys(this.later || {});
  }
  list() {
    const out = [];
    for (const n in this.meta) for (const k in this.meta[n]) out.push({ material: n, param: k, ...this.meta[n][k] });
    return out;
  }
}

Materials.prototype.extend = function (defs) {
  for (const n in defs) {
    if (!this.table[n]) {
      this.table[n] = { name: n, kind: typeof defs[n].kind === 'string' ? defs[n].kind : 'custom' };
      this.meta[n] = {};
    }
    for (const k in defs[n])
      if (k !== 'kind' && !(k in this.table[n])) {
        this.table[n][k] = defs[n][k].value;
        this.meta[n][k] = { ...defs[n][k] };
        if (this.later?.[n]?.[k] !== undefined) {
          this.override({ [n]: { [k]: this.later[n][k] } });
          delete this.later[n][k];
        }
      }
    if (this.later?.[n] && !Object.keys(this.later[n]).length) delete this.later[n];
  }
  for (const d in this.derived || {}) {
    let b = this.derived[d];
    while (b) {
      if (defs[b])
        for (const k in defs[b])
          if (k !== 'kind' && !(k in this.table[d])) {
            this.table[d][k] = this.table[b][k];
            this.meta[d][k] = { ...this.meta[b][k] };
          }
      b = this.derived[b];
    }
  }
};
