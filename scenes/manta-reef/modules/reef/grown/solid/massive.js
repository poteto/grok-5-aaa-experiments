import { Geo, SKIN, h01, logn, ringAt, lobed, smax, TAU, clamp, sat, mix, sstep, noise, hash } from './geo.js';
import { Rng } from '../../corals/util.js';
import { HEADS, K as DCORAL } from '../../cover-heads.js';

function capH(C, x, z) {
  const ex = x - C.x,
    ez = z - C.z;
  const u = (ex * C.c + ez * C.s) / C.rx,
    v = (-ex * C.s + ez * C.c) / C.rz;
  const d2 = u * u + v * v;
  if (d2 >= 1) return 0;
  const d = Math.sqrt(d2);
  let h = C.h * Math.pow(1 - Math.pow(d, C.p), C.q);
  if (C.cut && h > C.cut) h = C.cut + (h - C.cut) * 0.12;
  return h;
}

const MIX = {
  platygyra: [
    'platygyra',
    'favites',
    'platygyra',
    'porites',
    'platygyra',
    'gonia',
    'platygyra',
    'dipsastraea',
    'low',
    'porites',
  ],
  favites: ['favites', 'favites', 'gonia', 'favites', 'low', 'dipsastraea', 'favites', 'porites', 'favites', 'gonia'],
  dipsastraea: [
    'dipsastraea',
    'dipsastraea',
    'favites',
    'dipsastraea',
    'gonia',
    'dipsastraea',
    'low',
    'dipsastraea',
    'favites',
    'dipsastraea',
  ],
};
function formOf(s, id) {
  const L = MIX[id];
  if (!L) return id;
  const c = 0.75,
    i = Math.floor(s.x / c),
    j = Math.floor(s.y / c),
    k = Math.floor(s.z / c);
  return L[(((i + 3 * j + 7 * k + (hash(s.clone || 1, 3) & 7)) % 10) + 10) % 10];
}

const TONES = [
  [0, 0, 0],
  [-0.12, 0.08, -0.05],
  [0.08, 0.1, -0.15],
  [-0.05, -0.1, -0.08],
  [0.12, -0.04, 0.05],
];

const NEAR = [
  [0.04, 0, 0],
  [0.07, 0.1, -0.12],
  [0.1, 0.04, -0.08],
  [0.0, 0.08, 0.0],
  [0.1, -0.02, 0.0],
];

let TRIS = new Int32Array(16384);

let SCR = new Float32Array(13 * 2048),
  OWS = new Int32Array(2048),
  COLS = new Float64Array(5 * 256);
const OUTT = new Float32Array(48 * 4),
  FIT = new Float32Array(48);
const FCA = new Float64Array(48),
  FSA = new Float64Array(48);
for (let i = 0; i < 48; i++) {
  const a = (i / 48) * TAU;
  FCA[i] = Math.cos(a);
  FSA[i] = Math.sin(a);
}

const CW = 12 + 8;
let CAPS = new Float64Array(CW * 128);
function flatCaps(list, at) {
  for (let i = 0; i < list.length; i++, at += CW) {
    const C = list[i],
      A = CAPS,
      R = Math.max(C.rx, C.rz);
    A[at] = C.x;
    A[at + 1] = C.z;
    A[at + 2] = C.rx;
    A[at + 3] = C.rz;
    A[at + 4] = C.c;
    A[at + 5] = C.s;
    A[at + 6] = C.h;
    A[at + 7] = C.p;
    A[at + 8] = C.q;
    A[at + 9] = C.cut || 0;
    A[at + 10] = C.rx > 0 && C.rz > 0 ? R * R * 1.000001 : Infinity;
    A[at + 11] = 0;
  }
  return at;
}

function boundCaps(at, n) {
  const A = CAPS;
  for (let i = 0; i < n; i++, at += CW) {
    const h = A[at + 6],
      p = A[at + 7],
      q = A[at + 8],
      cut = A[at + 9];
    const ok = h >= 0 && p > 0 && q > 0 && cut >= 0;
    A[at + 12] = h;
    for (let b = 1; b < 8; b++)
      A[at + 12 + b] = ok ? h * Math.pow(1 - Math.pow(Math.sqrt(b / 8), p), q) * 1.000001 + 1e-12 : Infinity;
  }
}

export function growMassive(M, s, F, rng, g, force) {
  const R = s.rmean,
    dist = g.was || s.dist,
    fine = s.dist,
    comp = g.kind === 'companion' || g.kind === 'patch',
    near = dist < 8,
    infill = !!g.infill;
  const H = Math.max(
    0.02,
    comp
      ? Math.min(g.H, R * 0.68) * 0.85
      : infill
        ? g.H * 0.9
        : Math.max(g.H * (F.id === 'porites' ? 0.9 : 0.85), Math.min(g.H * 1.15, R * 0.36)),
  );
  let sp = comp ? F.id : formOf(s, F.id),
    low = false,
    gonia = false;
  if (sp === 'low') {
    sp = F.id;
    low = !near;
  }
  if (sp === 'gonia') {
    sp = 'favites';
    gonia = true;
  }
  if (force) {
    sp = 'porites';
    low = true;
  }
  const V = g.d > 0 && !comp && !force && !infill ? HEADS[g.d - 1] : null;
  if (V) {
    sp = V[0];
    low = false;
    gonia = false;
  }
  const ph = rng.range(0, 90);
  const grp = h01(Math.floor((s.x + 0.6 * noise(s.x * 0.7, 1, s.z * 0.7)) / 2.2), Math.floor((s.z + s.y) / 2.2), 77);
  const hab = comp ? g.habit : (g.habit + grp + (sp !== 'porites' || h01(s.seed, 4) < 0.35 ? h01(s.seed, 5) : 0)) % 1;
  const fuse = comp ? 0 : g.fuse || 0;
  let kind;
  if (sp === 'porites')
    kind = hab < 0.34 ? 'lobed' : hab < 0.5 ? 'skirt' : hab < 0.62 ? 'tier' : hab < 0.82 ? 'column' : 'atoll';
  else if (sp === 'lobophyllia') kind = hab < 0.55 ? 'phaceloid' : hab < 0.8 ? 'flabello' : 'column';
  else if (sp === 'platygyra')
    kind = hab < 0.4 ? 'fused' : hab < 0.5 ? 'dome' : hab < 0.7 ? 'spread' : hab < 0.88 ? 'knobby' : 'atoll';
  else if (sp === 'favites')
    kind = hab < 0.3 ? 'fused' : hab < 0.55 ? 'spread' : hab < 0.7 ? 'knobby' : hab < 0.85 ? 'column' : 'atoll';
  else
    kind =
      hab < 0.32
        ? 'fused'
        : hab < 0.42
          ? 'dome'
          : hab < 0.6
            ? 'knobby'
            : hab < 0.78
              ? 'spread'
              : hab < 0.9
                ? 'column'
                : 'atoll';
  if (kind === 'atoll' && (R < 0.3 || dist < 7 || s.upH < 0.85 || comp || H < R * 0.4))
    kind = sp === 'porites' ? 'lobed' : 'fused';
  if (kind === 'column' && (comp || H < R * 0.45 || R > 0.8)) kind = sp === 'porites' ? 'lobed' : 'knobby';
  if (kind === 'spread' && (H < R * 0.4 || near)) kind = 'fused';
  if (near && F.id !== sp && sp === 'porites') kind = 'lobed';
  if (near && kind === 'column' && sp !== 'porites') kind = 'fused';
  if (infill) kind = sp === 'porites' ? 'lobed' : sp === 'lobophyllia' ? 'phaceloid' : 'fused';
  if (low) kind = force || 'spread';
  if (R < 0.15) kind = 'dome';
  const hero = V && V[12];
  const big = hero && DCORAL.grooves > 0;
  if (V) kind = V[1] === 'dome' && R > 0.55 && !hero ? 'fused' : V[1];
  if (V && kind === 'atoll' && (R < 0.28 || s.upH < 0.8)) kind = 'fused';
  if (V && kind === 'column' && R > 0.85) kind = sp === 'porites' ? 'lobed' : 'knobby';
  const farHead =
    !comp &&
    !force &&
    !infill &&
    dist > 9 &&
    (kind === 'column' ||
      kind === 'phaceloid' ||
      kind === 'flabello' ||
      kind === 'tier' ||
      kind === 'skirt' ||
      kind === 'lobed');
  if (farHead) kind = 'fused';
  const e0 = clamp(fine * 0.0042, 0.011, 0.16) * (fine > 10 ? 1.2 : 1.05);
  const na0 = clamp(Math.round((TAU * R) / e0 / 4) * 4, 12, 72),
    nr0 = clamp(Math.round((R * 1.3) / e0), 4, 20);
  const spend =
    mix(1.2, 0.75, sstep(8, 20, fine)) *
    (infill ? (g.was ? 0.9 : 0.45) : mix(0.6, 1, sstep(0.15, 0.35, R))) *
    (hero ? 1.5 : 1);
  const k = Math.sqrt(spend);
  const na = g.crownK ? g.crownK.na : clamp(Math.round(na0 * k), 12, infill && !g.was ? 32 : 96),
    nr = g.crownK ? g.crownK.nr : clamp(Math.round(nr0 * k), 4, infill && !g.was ? 9 : 28);
  const e = (TAU * R * 0.75) / na;
  const lob = lobed(
    rng,
    64,
    rng.int(3, 6),
    (kind === 'dome' ? 0.1 : 0.14) * (V && !hero ? 1.2 : 1),
    V && !hero ? 0.1 : 0.08,
  );
  const NT = 48,
    out = OUTT.subarray(0, 48),
    conT = OUTT.subarray(48, 96),
    leanT = OUTT.subarray(96, 144);
  for (let i = 0; i < NT; i++) {
    const a = (i / NT) * TAU,
      c = s.contact(a);
    conT[i] = c;
    leanT[i] = s.lean(a);
    out[i] =
      s.r(a) * mix(Math.min(1.03, ringAt(lob, a) * 1.04), 1.0, c) + c * Math.min(0.04, R * 0.1) * (0.5 + 0.5 * fuse);
  }
  const outAt = (a) => ringAt(out, a);
  const lx = s.lx,
    lz = s.lz,
    ll = Math.hypot(lx, lz);
  const lead = g.crownK ? g.crownK.lead : ll > 0.08 ? Math.atan2(lz, lx) + rng.sym(1.0) : rng.range(0, TAU);
  const caps = [],
    kids = [];
  const cap = (list, a, off, r, h, o = {}) => {
    const room = outAt(a);
    const tk0 = (o.tuck ?? 0.9) * 0.9;
    let d = Math.min(off, Math.max(0, room - r * tk0));
    const rr = Math.min(r, Math.max(r * 0.6, (room - d) / tk0 + 0.001));
    const rot = o.rot ?? rng.range(0, TAU);
    const C = {
      x: Math.cos(a) * d,
      z: Math.sin(a) * d,
      rx: rr,
      rz: rr * (o.asp ?? rng.range(0.8, 1)),
      c: Math.cos(rot),
      s: Math.sin(rot),
      h,
      p: o.p ?? 2.2,
      q: o.q ?? 0.62,
      tone: rng.range(0.3, 0.7),
      cut: 0,
    };
    list.push(C);
    return C;
  };
  const minR = e * 2.4;
  const blend = H * (g.crownK ? 0.08 : 0.04);
  let skin = SKIN.knobs,
    texK = rng.range(0.9, 1.15),
    mode = 0,
    bulge = 0.5,
    tiers = 0,
    floorK = 0.22,
    relief = 1,
    tall = 1,
    warpK = 1,
    atoll = null,
    wide = 1;
  const scatter = (n, r, h, o = {}) => {
    const a0 = rng.range(0, TAU);
    for (let i = 0; i < n; i++) {
      const f = Math.sqrt((i + rng.range(0.2, 0.9)) / n) * (o.reach ?? 0.85),
        a = a0 + i * 2.39996 + rng.sym(0.35);
      const rr = logn(rng, r, o.sig ?? 0.28);
      const asp = o.down ? mix(0.95, 0.65, f) : (o.asp ?? rng.range(0.75, 1));
      const zone = 0.8 + 0.4 * sat(0.5 + 0.5 * Math.cos(a - lead) * f + 0.3 * (1 - f));
      const C = cap(kids, a, f * outAt(a), rr, h * (rr / r) * rng.range(0.75, 1.15) * zone, {
        p: o.p ?? 2.0,
        q: o.q ?? 0.5,
        asp,
        rot: o.radial || o.down ? a + rng.sym(0.4) : undefined,
        tuck: 0.6,
      });
      C.x += rng.sym(r * 0.3);
      C.z += rng.sym(r * 0.3);
    }
  };
  switch (kind) {
    case 'lobed':
    case 'skirt':
    case 'tier': {
      cap(caps, lead, R * 0.28, R * 0.68, H * 0.9, { p: 2.3, q: 0.55 });
      const n = clamp(Math.round(2 + R * 4), 2, 6);
      for (let i = 0; i < n; i++)
        cap(
          caps,
          lead + 1.5 + ((i + rng.sym(0.3)) / n) * 3.6,
          R * 0.58,
          R * logn(rng, 0.5, 0.2),
          H * rng.range(0.6, 0.9),
          { p: 2.3, q: 0.55 },
        );
      floorK = 0.12;
      const kr = Math.max(minR * 1.3, clamp(R * 0.3, 0.07, 0.2));
      scatter(clamp(Math.round((R * R * 3.0) / (kr * kr * 2.4)), 3, 28), kr, Math.min(kr * 0.65, H * 0.42), {
        sig: 0.55,
        down: true,
        p: 2,
        q: 0.5,
      });
      if (kind !== 'lobed') tiers = kind === 'tier' ? 3 : 1;
      texK *= mix(0.9, 0.75, sstep(6, 14, dist));
      bulge = 0.8;
      relief = 1.0;
      if (dist > 8) {
        skin = SKIN.pitted;
        texK = rng.range(1.0, 1.3);
        relief = 1.2;
      }
      break;
    }
    case 'column': {
      cap(caps, lead, R * 0.1, R * 1.0, H * 0.3, { p: 2.6, q: 0.5 });
      const kr = Math.max(minR * 1.3, clamp(R * 0.24, 0.06, 0.14));
      const n = clamp(Math.round((R * R * 2.6) / (kr * kr * 3.6)), 3, 12),
        a0 = rng.range(0, TAU);
      for (let i = 0; i < n; i++) {
        const f = i ? Math.sqrt((i + 0.3) / n) * 0.8 : 0.12,
          a = a0 + i * 2.39996 + rng.sym(0.3),
          rr = logn(rng, kr, 0.25);
        cap(kids, a, f * outAt(a), rr, H * clamp(1.1 - 0.6 * f + rng.sym(0.3), 0.4, 1.2), {
          p: 4,
          q: 0.35,
          asp: rng.range(0.8, 1),
          tuck: 0.7,
        });
      }
      if (sp !== 'porites') {
        skin =
          sp === 'favites'
            ? SKIN.cerioid
            : sp === 'lobophyllia'
              ? SKIN.lobo
              : sp === 'platygyra'
                ? SKIN.valleys
                : SKIN.plocoid;
      }
      texK = 1.1;
      bulge = 0.15;
      floorK = 0.2;
      tall = 1.3;
      warpK = 0.3;
      break;
    }
    case 'atoll': {
      const C = cap(caps, lead, R * 0.08, R * 1.05, H * 1.25, {
        p: 3.0,
        q: 0.5,
        asp: rng.range(0.8, 0.95),
        tuck: 0.95,
      });
      C.cut = H * 0.85;
      atoll = C;
      cap(caps, lead + rng.range(1.5, 4.5), R * 0.6, R * 0.5, H * 0.7, { p: 2.6, q: 0.5 });
      if (sp !== 'porites') {
        skin = sp === 'platygyra' ? SKIN.meander : sp === 'favites' ? SKIN.cerioid : SKIN.plocoid;
        mode = 2;
      }
      const kr = Math.max(minR, Math.max(0.08, R * 0.25));
      scatter(8, kr, H * 0.25, { p: 2, q: 0.55, reach: 0.95 });
      floorK = 0.1;
      bulge = 0.6;
      break;
    }
    case 'phaceloid':
    case 'flabello': {
      cap(caps, lead, R * 0.1, R * 1.05, H * 0.8, { p: 2.3, q: 0.6, tuck: 0.9 });
      cap(caps, lead + 2.6, R * 0.5, R * 0.6, H * 0.65, { p: 2.3 });
      const fl = kind === 'flabello';
      const kr = Math.max(minR * 1.05, clamp(R * 0.2, 0.04, 0.085) * (fl ? 1.3 : 1));
      scatter(clamp(Math.round((R * R * 3.4) / (kr * kr * (fl ? 2.2 : 2.8))), 5, 48), kr, Math.min(kr * 0.8, H * 0.5), {
        p: 2.6,
        q: 0.45,
        sig: 0.25,
        asp: fl ? 0.55 : undefined,
        radial: fl,
        reach: 0.9,
      });
      skin = fl ? SKIN.valleys : SKIN.lobo;
      texK = fl ? 0.9 : 0.85;
      bulge = 0.9;
      break;
    }
    default: {
      skin =
        sp === 'platygyra'
          ? SKIN.meander
          : sp === 'favites'
            ? gonia
              ? SKIN.valleys
              : SKIN.cerioid
            : sp === 'lobophyllia'
              ? SKIN.lobo
              : sp === 'porites'
                ? SKIN.knobs
                : SKIN.plocoid;
      texK = rng.range(0.85, 1.15);
      const alt = h01(s.seed, 8),
        mid = sstep(5, 12, dist);
      if (sp === 'platygyra' && alt < 0.2) skin = SKIN.valleys;
      if (force) skin = alt < 0.5 ? SKIN.nodule : SKIN.pitted;
      else if (dist > 16 && alt < sstep(16, 24, dist) * 0.8) {
        skin = SKIN.pitted;
        texK = rng.range(1.0, 1.35);
      }
      texK *= mix(1.0, 0.85, mid);
      relief = mix(1.15, 1.3, mid);
      mode =
        skin === SKIN.knobs || skin === SKIN.pitted || skin === SKIN.nodule || H < R * 0.3 || kind === 'spread' ? 0 : 2;
      const lk = mix(0.75, 1.15, mid);
      if (big && hero === 6) {
        const tn = g.crownK.turn;
        cap(caps, lead + tn * 2.6, R * 0.18, R * 0.92, H, { p: 2.6, q: 0.55, asp: 0.82, rot: lead + 0.3, tuck: 0.95 });
        cap(caps, lead, R * 0.62, R * 0.62, H * 0.68, { p: 2.5, q: 0.55, asp: 0.85, rot: lead, tuck: 0.8 });
        cap(caps, lead + tn * 1.5, R * 0.6, R * 0.55, H * 0.78, { p: 2.5, q: 0.55, tuck: 0.8 });
        cap(caps, lead + tn * 3.3, R * 0.66, R * 0.42, H * 0.45, { p: 2.4, q: 0.55, tuck: 0.8 });
        scatter(10, R * 0.26, H * 0.16, { p: 2, q: 0.5, sig: 0.35, reach: 0.88, down: true });
      } else if (big && hero === 7) {
        cap(caps, lead, R * 0.12, R * 0.98, H, { p: 2.4, q: 0.56, asp: 0.85, rot: lead, tuck: 0.95 });
        cap(caps, lead + 2.5, R * 0.55, R * 0.55, H * 0.6, { p: 2.4, q: 0.55, tuck: 0.8 });
        scatter(6, R * 0.3, H * 0.12, { p: 2, q: 0.5, sig: 0.35, reach: 0.88, down: true });
      } else if (big && hero === 3) {
        cap(caps, lead, R * 0.3, R * 0.8, H, { p: 2.6, q: 0.55, asp: 0.6, rot: lead, tuck: 0.9 });
        cap(caps, lead + Math.PI, R * 0.5, R * 0.62, H * 0.8, { p: 2.5, q: 0.55, asp: 0.7, rot: lead, tuck: 0.85 });
      } else if (big && hero === 4) {
        cap(caps, lead, R * 0.15, R * 0.8, H, { p: 2.9, q: 0.5, asp: 0.85, tuck: 0.95 });
        cap(caps, lead + 2.3, R * 0.6, R * 0.55, H * 0.7, { p: 2.7, q: 0.52, tuck: 0.8 });
        cap(caps, lead - 2.0, R * 0.62, R * 0.48, H * 0.52, { p: 2.7, q: 0.52, tuck: 0.8 });
        const kr = Math.max(minR, R * 0.28);
        scatter(7, kr, H * 0.18, { p: 2, q: 0.5, sig: 0.35, reach: 0.88, down: true });
      } else if (big && hero === 5) {
        cap(caps, lead, R * 0.25, R * 0.75, H * 0.9, { p: 2.4, q: 0.55, asp: 0.8, tuck: 0.95 });
        for (let i = 0; i < 5; i++)
          cap(caps, lead + 1.2 + i * 1.0 + rng.sym(0.25), R * 0.6, R * logn(rng, 0.45, 0.2), H * rng.range(0.5, 0.85), {
            p: 2.5,
            q: 0.55,
            tuck: 0.8,
          });
        const kr = Math.max(minR, clamp(R * 0.26, 0.08, 0.2));
        scatter(clamp(Math.round((R * R * 3) / (kr * kr * 3)), 6, 16), kr, Math.min(kr * 0.7, H * 0.4), {
          p: 2.2,
          q: 0.5,
          sig: 0.35,
          reach: 0.9,
        });
      } else if (big && hero === 1) {
        cap(caps, lead, R * 0.15, R * 0.95, H, {
          p: rng.range(2.2, 2.6),
          q: rng.range(0.52, 0.6),
          asp: rng.range(0.78, 0.9),
          tuck: 0.95,
        });
        cap(caps, lead + rng.range(2, 4), R * 0.6, R * 0.55, H * 0.62, { p: 2.4, q: 0.55, tuck: 0.8 });
        const kr = Math.max(minR, R * 0.32);
        scatter(6, kr, H * 0.14, { p: 2, q: 0.5, sig: 0.35, reach: 0.88, down: true });
      } else if (big) {
        cap(caps, lead, R * 0.22, R * 0.86, H, {
          p: rng.range(2.5, 3.0),
          q: rng.range(0.5, 0.58),
          asp: rng.range(0.75, 0.92),
          tuck: 0.95,
        });
        const n = R > 0.75 ? 3 : 2,
          turn = rng.chance(0.5) ? 1 : -1;
        for (let i = 0; i < n; i++)
          cap(
            caps,
            lead + turn * (1.9 + i * 1.35 + rng.sym(0.25)),
            R * 0.62,
            R * [0.64, 0.55, 0.46][i],
            H * [0.82, 0.68, 0.55][i] * rng.range(0.92, 1.08),
            { p: 2.6, q: 0.55, tuck: 0.8 },
          );
        const kr = Math.max(minR, R * 0.3);
        scatter(9, kr, H * 0.2, { p: 2, q: 0.5, sig: 0.35, reach: 0.88, down: true });
      } else if (hero) {
        cap(caps, lead, R * 0.14, R * 0.98, H, {
          p: rng.range(2.2, 2.5),
          q: rng.range(0.52, 0.6),
          asp: rng.range(0.8, 0.95),
          tuck: 0.95,
        });
        cap(caps, lead + rng.range(2, 4.2), R * 0.55, R * 0.56, H * rng.range(0.5, 0.7), { p: 2.3, q: 0.56 });
        if (hero > 1)
          cap(caps, lead + rng.range(4.4, 5.6), R * 0.5, R * 0.6, H * rng.range(0.65, 0.85), { p: 2.3, q: 0.56 });
        const kr = Math.max(minR, R * 0.38);
        scatter(6, kr, H * 0.24, { p: 2, q: 0.55, sig: 0.3, reach: 0.86 });
      } else if (kind === 'dome') {
        cap(caps, lead, R * 0.25, R * 0.9, H, {
          p: rng.range(2.1, 2.5),
          q: rng.range(0.55, 0.65),
          asp: rng.range(0.72, 0.9),
          tuck: 0.95,
        });
        if (R > 0.18) cap(caps, lead + rng.range(2, 4.2), R * 0.55, R * 0.55, H * rng.range(0.55, 0.75), { p: 2.3 });
        if (R > 0.18) {
          const kr = Math.max(minR, Math.max(0.1, R * 0.36));
          scatter(clamp(Math.round((R * R * 3) / (kr * kr * 2.4)), 3, 12), kr, H * 0.5 * lk, {
            p: 2,
            q: 0.55,
            sig: 0.35,
            reach: 0.9,
          });
        }
      } else if (kind === 'fused') {
        cap(caps, lead, R * 0.28, R * 0.8, H * 0.9, { p: 2.3, q: 0.58, asp: rng.range(0.8, 0.97), tuck: 0.95 });
        const n = rng.int(2, 4);
        for (let i = 0; i < n; i++)
          cap(
            caps,
            lead + 1.6 + ((i + 0.5 + rng.sym(0.3)) / n) * 3.2,
            R * 0.6,
            R * rng.range(0.5, 0.68),
            H * rng.range(0.6, 0.85),
            { p: 2.3, q: 0.58, tuck: 0.9 },
          );
        const kr = Math.max(minR, Math.max(0.1, R * 0.32));
        scatter(clamp(Math.round((R * R * 3) / (kr * kr * 2.6)), 3, 12), kr, H * 0.5 * lk, {
          p: 2,
          q: 0.55,
          sig: 0.35,
          reach: 0.9,
        });
        floorK = 0.45;
      } else if (kind === 'spread') {
        cap(caps, lead, R * 0.3, R * 0.7, H * 0.8, { p: 2.6, q: 0.55, asp: 0.65, rot: lead + 1.57 });
        const n = clamp(Math.round(4 + R * 6), 4, 9);
        for (let i = 0; i < n; i++)
          cap(
            caps,
            lead + ((i + 0.6) / n) * TAU + rng.sym(0.3),
            R * 0.7,
            R * logn(rng, 0.42, 0.3),
            H * rng.range(0.35, 0.8),
            { p: 2.6, q: 0.55, tuck: 0.8 },
          );
        floorK = force ? 0.55 : 0.5;
        tall = force ? 1.0 : 0.85;
        wide = 1.05;
        const kr = Math.max(minR, Math.max(0.08, R * 0.24));
        scatter(clamp(Math.round((R * R * 3.4) / (kr * kr * 2.4)), 5, 20), kr, H * 0.5 * lk, {
          p: 2,
          q: 0.55,
          sig: 0.4,
          reach: 0.95,
        });
      } else {
        cap(caps, lead, R * 0.25, R * 0.9, H * 0.8, { p: 2.4, q: 0.55, tuck: 0.9, asp: 0.8 });
        cap(caps, lead + 2.8, R * 0.55, R * 0.55, H * 0.6, { p: 2.4 });
        const kr = Math.max(minR * 1.1, clamp(R * 0.3, 0.06, 0.15));
        scatter(clamp(Math.round((R * R * 3) / (kr * kr * 2.6)), 4, 18), kr, Math.min(kr * 0.8, H * 0.55) * lk, {
          p: 2.2,
          q: 0.5,
          sig: 0.35,
          reach: 0.9,
        });
      }
      bulge = 0.6;
      floorK = Math.max(floorK, 0.4);
    }
  }
  if (!hero && dist > 8 && dist < 24 && R > 0.3 && kind !== 'column' && kind !== 'phaceloid' && kind !== 'flabello') {
    const kr = Math.max(e * 1.8, 0.07);
    scatter(clamp(Math.round((R * R * 3) / (kr * kr * 4)), 4, 24), kr, Math.min(kr * 0.6, H * 0.3), {
      p: 2,
      q: 0.5,
      sig: 0.3,
      reach: 0.9,
    });
  }
  if (V) {
    const far = sstep(4, 10, dist);
    skin = farHead ? (sp === 'platygyra' ? SKIN.meander : SKIN.valleys) : SKIN[V[2]];
    texK = Math.max(0.76, V[3] * rng.range(0.92, 1.08) * mix(1, 0.75, far));
    relief = V[4] * mix(1, 1.65, far);
    tall = V[5] * rng.range(0.95, 1.05);
    warpK = V[10] * mix(1, 0.8, far);
    const grooved = skin !== SKIN.knobs && skin !== SKIN.nodule && skin !== SKIN.pitted;
    mode = (hero === 1 || hero === 7 || (!hero && kind === 'dome')) && grooved ? 2 : 0;
    if (hero) {
      texK = V[3] * mix(1.05, 0.8, far);
      relief = V[4] * mix(1.1, 1.4, far);
      warpK = V[10];
    }
    if (big) {
      texK = -clamp(
        (V[3] * mix(0.8, 0.58, sstep(5, 13, dist)) * mix(1.1, 0.95, sstep(0.5, 1, R))) / DCORAL.grooves,
        0.5,
        1.2,
      );
      relief = V[4] * mix(1.2, 1.6, far);
      warpK = 0.9;
      tall = hero > 2 ? V[5] : 1.0;
    } else if (DCORAL.grooves > 0 && grooved && R > 0.2)
      texK = -clamp(texK / mix(1, DCORAL.grooves * 1.4, sstep(4, 11, dist)), 0.48, 1.4);
    if (g.crownK) {
      texK = -g.crownK.tex;
      relief = g.crownK.relief;
      tall = 1;
      if (g.crownK.skin) skin = SKIN[g.crownK.skin];
    }
    for (const C of kids) {
      C.h *= rng.range(0.5, 1.25);
      C.rz *= rng.range(0.7, 1);
    }
    if (
      !hero &&
      kind !== 'column' &&
      kind !== 'atoll' &&
      kind !== 'phaceloid' &&
      kind !== 'flabello' &&
      !(kind === 'dome' && dist > 7)
    ) {
      const kr = Math.max(minR * 1.2, 0.045);
      scatter(clamp(Math.round((R * R * 3) / (kr * kr * 5)), 6, 40), kr, Math.min(kr * 0.45, H * 0.2), {
        p: 2,
        q: 0.5,
        sig: 0.4,
        reach: 0.92,
      });
    }
  }
  if (!V && !comp && !force && !low && !infill && kind !== 'column')
    tall *= near ? rng.range(0.95, 1.1) : rng.range(0.88, 1.1);
  const wear = comp ? 0.2 : g.wear,
    u = rng.next();
  const worn =
    DCORAL.cut &&
    DCORAL.wear > 0 &&
    !comp &&
    !force &&
    !infill &&
    !atoll &&
    R > 0.2 &&
    (V || dist < 11) &&
    h01(s.seed, 61) < (hero ? 0.5 : 0.3) * DCORAL.wear;
  const hurt = g.crownK
    ? false
    : worn || V
      ? !!(worn || V[9])
      : !atoll &&
        !comp &&
        !infill &&
        R > 0.18 &&
        u < (sp === 'porites' ? 0.42 : 0.32) * (0.75 + 0.5 * wear) * mix(0.8, 1.2, sstep(0.2, 0.5, R));
  let deadAt = null;
  const sinkD = 0.012 * rng.range(1.5, 3);
  const ramp = Math.max(0.03, e * 1.2);
  if (atoll) {
    const C = atoll,
      rc = Math.pow(1 - Math.pow(C.cut / C.h, 1 / C.q), 1 / C.p) * 0.85;
    deadAt = (x, z) => {
      const ex = x - C.x,
        ez = z - C.z,
        u = (ex * C.c + ez * C.s) / C.rx,
        v = (-ex * C.s + ez * C.c) / C.rz;
      return sat(0.5 + ((rc - Math.hypot(u, v)) * C.rx + 0.12 * C.rx * noise(x * 5 + ph, z * 5, 3)) / ramp);
    };
  }
  if (hurt) {
    const C = caps[0],
      share = hero
        ? rng.range(0.1, 0.18)
        : V
          ? rng.range(0.2, 0.35)
          : clamp((sp === 'porites' ? 0.2 : 0.16) * -Math.log(1 - rng.next() * 0.9), 0.08, 0.4);
    const cause = hero ? 0.9 : rng.next();
    if (cause < 0.25 && sp === 'porites' && kind !== 'column' && !force && dist > 8) {
      C.cut = C.h * rng.range(0.86, 0.92);
      const w = 1 - Math.pow(C.cut / C.h, 1 / C.q),
        rc = Math.pow(w, 1 / C.p);
      deadAt = (x, z) => {
        const ex = x - C.x,
          ez = z - C.z,
          u = (ex * C.c + ez * C.s) / C.rx,
          v = (-ex * C.s + ez * C.c) / C.rz;
        return sat(0.5 + ((rc - Math.hypot(u, v)) * C.rx + 0.03 * noise(x * 8 + ph, z * 8, 3)) / ramp);
      };
    } else if (cause < 0.45 && caps.length > 1 && dist > 9) {
      const D = caps[1 + rng.int(0, caps.length - 2)];
      D.h *= 0.9;
      deadAt = (x, z) => {
        const hd = capH(D, x, z);
        if (hd <= 0) return 0;
        return sat(0.5 + (hd - capH(C, x, z) + 0.01 * noise(x * 8 + ph, z * 8, 3)) / 0.03);
      };
    } else {
      const a = rng.range(0, TAU),
        d = R * (hero ? rng.range(0.45, 0.7) : rng.range(0.1, 0.5)),
        cx = C.x * 0.5 + Math.cos(a) * d,
        cz = C.z * 0.5 + Math.sin(a) * d,
        rr = R * clamp(Math.sqrt(share) * 0.95, 0.28, 0.48) * (V ? 1.2 : mix(0.7, 1, sstep(5, 10, dist)));
      const ea = rng.range(0, 3.14),
        ec = Math.cos(ea),
        es = Math.sin(ea),
        el = rng.range(1.2, 1.8);
      const dOut = rr * 1.75 + ramp * 0.5 + 1e-6,
        dIn = rr * 0.25 - ramp * 0.5 - 1e-6,
        o2 = dOut * dOut,
        i2 = dIn > 0 ? dIn * dIn : -1;
      deadAt = (x, z) => {
        const u = ((x - cx) * ec + (z - cz) * es) / el,
          v = (-(x - cx) * es + (z - cz) * ec) * 1.2,
          d2 = u * u + v * v;
        if (d2 > o2) return 0;
        if (d2 < i2) return 1;
        return sat(
          0.5 +
            (rr - Math.hypot(u, v) + 0.55 * rr * noise(x * 6 + ph, z * 6, 5) + 0.2 * rr * noise(x * 14, z * 14, ph)) /
              ramp,
        );
      };
    }
  }
  {
    const fitO = OUTT.subarray(144, 192),
      thr = 0.01 * H;
    const far = caps.map((C) => {
      if (!(C.h > 0) || !(C.p > 0) || !(C.q > 0) || (C.cut && C.cut <= thr)) return 2;
      const d = Math.pow(1 - Math.pow(thr / C.h, 1 / C.q), 1 / C.p);
      return d * d * 1.0001 + 1e-9;
    });
    for (let i = 0; i < NT; i++) {
      const ca = FCA[i],
        sa = FSA[i];
      let r = out[i] * mix(0.88, 1.0, conT[i]);
      const oi = out[i];
      for (let t = 24; t >= 0; t--) {
        const d = (oi * t) / 24;
        if (d <= r) break;
        let hit = false;
        const x = ca * d,
          z = sa * d;
        for (let q = 0; q < caps.length; q++) {
          const C = caps[q],
            ex = x - C.x,
            ez = z - C.z,
            u = (ex * C.c + ez * C.s) / C.rx,
            v = (-ex * C.s + ez * C.c) / C.rz,
            d2 = u * u + v * v;
          if (d2 >= 1 || d2 > far[q]) continue;
          if (capH(C, x, z) > thr) {
            hit = true;
            break;
          }
        }
        if (hit) {
          r = Math.max(r, d);
          break;
        }
      }
      fitO[i] = Math.min(out[i], r * 1.06 + 0.02 + conT[i] * fuse * 0.04) * mix(wide, 1 + (wide - 1) * 0.5, conT[i]);
    }
    const t = FIT;
    for (let p = 0; p < 3; p++) {
      t.set(fitO);
      for (let i = 0; i < NT; i++) fitO[i] = 0.5 * t[i] + 0.25 * (t[(i + NT - 1) % NT] + t[(i + 1) % NT]);
    }
    out.set(fitO);
  }
  let owner = 0,
    second = 0,
    kidH = 0;
  const env = (f) => Math.pow(Math.max(0, 1 - Math.pow(f, 2.5)), 0.6);
  const tierPh = rng.range(0, 9);
  const wq = 1.6 / Math.max(0.3, R),
    wa = R * 0.12 * warpK;
  if (CAPS.length < (caps.length + kids.length) * CW) CAPS = new Float64Array((caps.length + kids.length) * CW * 2);
  const e1 = flatCaps(caps, 0),
    e2 = flatCaps(kids, e1),
    A = CAPS;
  if (na * nr > 300) boundCaps(0, caps.length + kids.length);
  else for (let at = 0; at < e2; at += CW) A.fill(Infinity, at + 12, at + 20);
  const flK = H * floorK,
    brK = 0.12 + 0.15 * fuse,
    bl2 = H * 0.2,
    ep = big ? 2.7 : 2.2,
    eq = big ? 0.6 : 0.7,
    fp = big ? 4 : 3,
    h4 = H * 0.4,
    em = big ? 0.55 : 0.7,
    kb2 = sp === 'porites' ? 0.006 : 0.015,
    sinkK = Math.min(sinkD, H * 0.12);
  const field = (x0, z0, f, c) => {
    const x = x0 + wa * noise(x0 * wq + ph, z0 * wq, 11),
      z = z0 + wa * noise(x0 * wq, z0 * wq + ph, 17);
    let m = 0,
      m2 = 0,
      o = -1;
    for (let at = 0; at < e1; at += CW) {
      const ex = x - A[at],
        ez = z - A[at + 1];
      if (ex * ex + ez * ez > A[at + 10]) continue;
      const ch = A[at + 6];
      if (ch < m2) continue;
      const cc = A[at + 4],
        cs = A[at + 5],
        u = (ex * cc + ez * cs) / A[at + 2],
        v = (-ex * cs + ez * cc) / A[at + 3];
      const d2 = u * u + v * v;
      if (d2 >= 1 || A[at + 12 + ((d2 * 8) | 0)] < m2) continue;
      let h = ch * Math.pow(1 - Math.pow(Math.sqrt(d2), A[at + 7]), A[at + 8]);
      const cut = A[at + 9];
      if (cut && h > cut) h = cut + (h - cut) * 0.12;
      if (h > m) {
        m2 = m;
        m = h;
        o = at / CW;
      } else if (h > m2) m2 = h;
    }
    if (m2 > 0) m = smax(m, m2, blend);
    const f1 = Math.min(1, f);
    const fl = flK * env(f1);
    const br = c * H * brK * (1 - sstep(0.75, 1.02, f));
    let base = smax(m, Math.max(fl, br), bl2);
    const envl = Math.pow(Math.max(0, 1 - Math.pow(f1, ep)), eq);
    base = mix(base * Math.sqrt(Math.max(0, 1 - Math.pow(f1, fp))), Math.max(base, h4) * envl, em);
    if (tiers) {
      const side = sstep(-0.3, 0.3, noise((x / R) * 1.2 + tierPh, (z / R) * 1.2, 4));
      const stp = H / (tiers + 1.5),
        t = base / stp,
        ti = Math.floor(t),
        tf = t - ti;
      const st = (ti + sstep(0.45, 0.95, tf)) * stp;
      base = mix(base, st + stp * 0.25, side * (tiers === 1 ? 1 - sstep(0.3, 0.6, base / H) : 0.85));
    }
    let km = 0,
      k2 = 0,
      ko = -1;
    for (let at = e1; at < e2; at += CW) {
      const ex = x - A[at],
        ez = z - A[at + 1];
      if (ex * ex + ez * ez > A[at + 10]) continue;
      const ch = A[at + 6];
      if (ch < k2) continue;
      const cc = A[at + 4],
        cs = A[at + 5],
        u = (ex * cc + ez * cs) / A[at + 2],
        v = (-ex * cs + ez * cc) / A[at + 3];
      const d2 = u * u + v * v;
      if (d2 >= 1 || A[at + 12 + ((d2 * 8) | 0)] < k2) continue;
      let h = ch * Math.pow(1 - Math.pow(Math.sqrt(d2), A[at + 7]), A[at + 8]);
      const cut = A[at + 9];
      if (cut && h > cut) h = cut + (h - cut) * 0.12;
      if (h > km) {
        k2 = km;
        km = h;
        ko = (at - e1) / CW;
      } else if (h > k2) k2 = h;
    }
    if (k2 > 0) km = smax(km, k2, kb2);
    const dd = deadAt ? deadAt(x0, z0) : 0;
    const edgeF = sstep(0.8, 1.02, f);
    km *= (1 - 0.7 * dd) * mix(1 - edgeF, 1 - 0.5 * edgeF, c * 0.6);
    owner = ko >= 0 && km > 0.004 ? 100 + ko : o;
    second = ko >= 0 ? k2 / (km + 1e-4) : m2 / (m + 1e-4);
    kidH = km;
    if (atoll) return base + km - dd * H * 0.15;
    return base + km - dd * sinkK + (dd > 0 && dd < 0.5 ? 0.006 * Math.sin(dd * 6.28) : 0);
  };
  const N = na * nr + 1;
  if (SCR.length < 13 * N) {
    SCR = new Float32Array(26 * N);
    OWS = new Int32Array(2 * N);
  }
  if (COLS.length < 5 * na) COLS = new Float64Array(10 * na);
  const X = SCR.subarray(0, N),
    Z = SCR.subarray(N, 2 * N),
    T = SCR.subarray(2 * N, 3 * N),
    Y = SCR.subarray(3 * N, 4 * N),
    FR = SCR.subarray(4 * N, 5 * N),
    CN = SCR.subarray(5 * N, 6 * N),
    GD = SCR.subarray(6 * N, 7 * N),
    CR = SCR.subarray(7 * N, 8 * N),
    KH = SCR.subarray(8 * N, 9 * N);
  const OW = OWS;
  SCR.fill(0, 9 * N, 13 * N);
  const g0 = s.gnd[0];
  const cx = caps[0].x * 0.6,
    cz = caps[0].z * 0.6;
  const CA = COLS.subarray(0, na),
    SA = COLS.subarray(na, 2 * na),
    EX = COLS.subarray(2 * na, 3 * na),
    EZ = COLS.subarray(3 * na, 4 * na),
    LN = COLS.subarray(4 * na, 5 * na);
  for (let i = 0; i < na; i++) {
    const a = (i / na) * TAU,
      ro = outAt(a);
    CA[i] = Math.cos(a);
    SA[i] = Math.sin(a);
    EX[i] = CA[i] * ro;
    EZ[i] = SA[i] * ro;
    LN[i] = clamp(ringAt(leanT, a), -0.1, 0.1);
  }
  for (let j = 0; j <= nr; j++) {
    const t = j / nr,
      f = 0.55 * t + 0.45 * Math.sin(t * 1.5708);
    for (let i = 0; i < (j ? na : 1); i++) {
      const id = j ? 1 + (j - 1) * na + i : 0;
      const x = mix(cx, EX[i], f),
        z = mix(cz, EZ[i], f);
      const aa = Math.atan2(z, x),
        rr = Math.hypot(x, z);
      let rf = (aa / TAU) * 48;
      rf -= Math.floor(rf / 48) * 48;
      const ri = Math.min(47, rf | 0),
        rj = ri === 47 ? 0 : ri + 1,
        rt = rf - ri;
      const ff = rr / (out[ri] + (out[rj] - out[ri]) * rt),
        c = conT[ri] + (conT[rj] - conT[ri]) * rt;
      X[id] = x;
      Z[id] = z;
      FR[id] = f;
      CN[id] = c;
      GD[id] = s.groundAF(aa, Math.min(1, rr / s.r(aa)));
      T[id] = field(x, z, Math.min(ff, 1.05), c);
      OW[id] = owner;
      CR[id] = second;
      KH[id] = kidH;
    }
  }
  let tm = 0;
  for (let i = 0; i < N; i++) tm = Math.max(tm, T[i]);
  const tk = clamp((H * tall) / Math.max(1e-3, tm), 0.5, 1.8);
  const id = (i, j) => (j ? 1 + (j - 1) * na + (i >= na ? i - na : i < 0 ? i + na : i) : 0);
  for (let j = 0; j <= nr; j++) {
    const f = FR[id(0, j)],
      follow = sstep(0.1, 0.9, f),
      dip = 0.01 * sstep(0.8, 1, f),
      tierP = tiers ? 0.04 * R * sstep(0.5, 0.9, f) : 0;
    for (let i = 0; i < (j ? na : 1); i++) {
      const q = id(i, j);
      T[q] *= tk;
      KH[q] *= tk;
      let y = mix(g0 + (GD[q] - g0) * 0.8, GD[q], follow) + T[q];
      if (j === nr) y = GD[q] - 0.03;
      else y = Math.max(y - dip, GD[q] - 0.01);
      Y[q] = y;
      if (j && j < nr) {
        const up = sat(T[q] / H),
          push = (Math.min(KH[q] * bulge, 0.06) * f + LN[i] * sstep(0, 0.5, up) * f + tierP) * (1 - 0.5 * CN[q]);
        X[q] += CA[i] * push;
        Z[q] += SA[i] * push;
      }
    }
  }
  const CAV = SCR.subarray(9 * N, 10 * N);
  const w = Math.max(1, Math.round(na / 20)),
    cavD = 0.006 + H * 0.08;
  for (let j = 1; j < nr; j++) {
    const r0 = id(0, j),
      ww = Math.min(na >> 2, Math.max(1, Math.round(w / Math.max(0.3, FR[r0])))),
      jd = Math.max(0, j - w),
      rd = id(0, jd),
      ru = id(0, Math.min(nr - 1, j + w));
    for (let i = 0; i < na; i++) {
      const q = r0 + i,
        im = i - ww < 0 ? i - ww + na : i - ww,
        ip = i + ww >= na ? i + ww - na : i + ww;
      const avg = 0.25 * (T[r0 + im] + T[r0 + ip] + T[jd ? rd + i : 0] + T[ru + i]);
      CAV[q] = (T[q] - avg) / cavD;
    }
  }
  const NX = SCR.subarray(10 * N, 11 * N),
    NY = SCR.subarray(11 * N, 12 * N),
    NZ = SCR.subarray(12 * N, 13 * N);
  const nt = na * (3 + 6 * (nr - 1));
  if (TRIS.length < nt) TRIS = new Int32Array(nt * 2);
  const tris = TRIS;
  let ti = 0;
  for (let i = 0; i < na; i++) {
    tris[ti++] = 0;
    tris[ti++] = id(i + 1, 1);
    tris[ti++] = id(i, 1);
    for (let j = 1; j < nr; j++) {
      const a = id(i, j),
        b = id(i + 1, j),
        c = id(i + 1, j + 1),
        d = id(i, j + 1);
      if (OW[a] === OW[c] || OW[b] !== OW[d]) {
        tris[ti] = a;
        tris[ti + 1] = b;
        tris[ti + 2] = c;
        tris[ti + 3] = a;
        tris[ti + 4] = c;
        tris[ti + 5] = d;
      } else {
        tris[ti] = a;
        tris[ti + 1] = b;
        tris[ti + 2] = d;
        tris[ti + 3] = b;
        tris[ti + 4] = c;
        tris[ti + 5] = d;
      }
      ti += 6;
    }
  }
  for (let t = 0; t < nt; t += 3) {
    const a = tris[t],
      b = tris[t + 1],
      c = tris[t + 2];
    const ux = X[b] - X[a],
      uy = Y[b] - Y[a],
      uz = Z[b] - Z[a],
      vx = X[c] - X[a],
      vy = Y[c] - Y[a],
      vz = Z[c] - Z[a];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    NX[a] += nx;
    NY[a] += ny;
    NZ[a] += nz;
    NX[b] += nx;
    NY[b] += ny;
    NZ[b] += nz;
    NX[c] += nx;
    NY[c] += ny;
    NZ[c] += nz;
  }
  const G = new Geo(M, s);
  if (
    !V &&
    !comp &&
    !force &&
    DCORAL.grooves > 0 &&
    (skin === SKIN.meander || skin === SKIN.cerioid || skin === SKIN.plocoid || skin === SKIN.valleys) &&
    R > 0.2 &&
    dist > 6
  )
    texK = -clamp(texK / mix(1, 1.35, sstep(6, 13, dist)), 0.55, 1.4);
  if (farHead && !V) {
    skin = SKIN.valleys;
    texK = -0.7;
    mode = 0;
  }
  if (!farHead && g.was && fine < 14 && skin === SKIN.pitted && !force && sp !== 'porites' && kind !== 'atoll') {
    skin =
      sp === 'platygyra'
        ? SKIN.meander
        : sp === 'favites'
          ? gonia
            ? SKIN.valleys
            : SKIN.cerioid
          : sp === 'lobophyllia'
            ? SKIN.lobo
            : SKIN.plocoid;
    texK = 0.9;
    relief = 1.2;
    if (H > R * 0.3 && kind !== 'spread') mode = 2;
  }
  G.skin(skin, texK, atoll ? 5 : 1, mode);
  const v0 = M.nv;
  const cavK =
    (big ? 0.55 : kind === 'phaceloid' || kind === 'flabello' || kind === 'column' ? 0.5 : 0.4) *
    mix(1, 1.5, sstep(6, 14, dist));
  const cavA = cavK * (near ? 0.7 : 1),
    sideK = (near ? 0.3 : 0.42) * (1 - 0.4 * fuse),
    lifeK = sstep(0.3, 0.8, s.life);
  for (let j = 0, q = 0; j <= nr; j++) {
    const f = FR[q],
      foot = mix(near ? 0.58 : 0.48, 1, sstep(1.0, 0.72, f)),
      low = 1 - sstep(1.0, 0.6, f),
      fadeK = sstep(0.88, 1.0, f) * 0.6,
      tipK = 0.07 * sstep(0.86, 0.97, f),
      deadK = sstep(0.9, 1, f) * 0.35 * lifeK;
    const youth = mode === 2 ? sat(1 - ((1 - f) * R) / Math.min(0.4, R * 0.8)) : 0;
    for (let i = 0; i < (j ? na : 1); i++, q++) {
      const l = Math.hypot(NX[q], NY[q], NZ[q]) || 1;
      let nx = NX[q] / l,
        ny = NY[q] / l,
        nz = NZ[q] / l;
      const c = CN[q],
        o = OW[q],
        cv = CAV[q];
      const C = o >= 100 ? kids[o - 100] : caps[o];
      const dd = deadAt ? deadAt(X[q], Z[q]) : 0;
      const crease = sstep(0.75, 1, CR[q]) * (o >= 0 ? 1 : 0);
      let ao = foot * clamp(1.0 + cavA * Math.min(0.1, cv), 0.55, 1) * (1 - 0.14 * crease);
      ao *= 1 - sideK * c * low;
      const fade = fadeK * (1 - c);
      const tone = sat(0.5 + ((C ? C.tone : 0.5) - 0.5) * 0.6 + 0.2 * clamp(cv, -1, 1));
      G.v(X[q], Y[q], Z[q], nx, ny, nz, clamp(ao, 0.3, 1), tipK * (1 - c), Math.max(dd, deadK), tone, youth, fade);
    }
  }
  if (!M.bare) {
    M.reserve(0, nt);
    {
      const I = M.I,
        o = M.ni;
      for (let t = 0; t < nt; t++) I[o + t] = v0 + tris[t];
      M.ni = o + nt;
    }
  }
  const own = F.id !== 'porites' && F.id !== 'lobophyllia' && !force;
  const cr = new Rng(own ? hash(s.seed, 19) : hash(s.clone || s.seed, Math.floor(grp * 4), 19));
  const TL = near ? NEAR : TONES,
    TN = own
      ? TL[Math.floor(h01(Math.floor(s.x / 0.75), Math.floor(s.y / 0.75) * 7 + Math.floor(s.z / 0.75), 23) * TL.length)]
      : [0, 0, 0];
  const look = {
    gain: (force ? 0.94 : near && own ? 1.06 : 1.02) + TN[0] + cr.sym(0.04),
    occ: near && own ? 1.08 : 1,
    warm: 0.03 + TN[1] + cr.sym(0.04),
    cool: -0.03 + TN[2] + cr.sym(0.04),
    relief,
    extra: [7.25, cr.next(), 1, 0],
  };
  if (V)
    Object.assign(look, {
      gain: mix(V[6], 1.05, 0.4 * sstep(5, 10, dist)) + cr.sym(0.04),
      occ: 1,
      warm: V[7] + cr.sym(0.04),
      cool: V[8] + cr.sym(0.04),
      extra: [7.25, cr.next(), mix(0.8, 0.3, sstep(6, 12, dist)), 1 + g.d],
    });
  if (hero) Object.assign(look, { gain: 1, occ: 1.05, extra: [7.25, cr.next(), big ? 0.15 : 0.25, 20] });
  return { H: g.H, own: 'all', look };
}
