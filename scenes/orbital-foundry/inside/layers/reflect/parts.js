export const CLS = { none: 0, infer: 1, light: 2, machine: 3, tank: 4, machined: 5, foil: 6, gloss: 7 };
const F = new Float32Array(1),
  U = new Uint32Array(F.buffer);
const FIN = [
  'paint-white',
  'paint-grey',
  'paint-safety',
  'paint-black',
  'mli-cloth',
  'mli-gold',
  'mli-silver',
  'anodised',
  'anodised-gold',
  'brushed',
  'steel',
  'furnace-alloy',
  'slag',
  'carbon',
  'radiator',
  'solar',
];

export const FAMILY = {
  machined: [CLS.machined, 1],
  pipe: [CLS.machined, 0.85],
  tank: [CLS.tank, 1],
  radiator: [CLS.gloss, 1],
  foil: [CLS.foil, 1],
  machine: [CLS.machine, 1],
  hull: [CLS.light, 1],
  frame: [CLS.none, 0],
  blanket: [CLS.none, 0],
  solar: [CLS.none, 0],
  plain: [CLS.none, 0],
};

const NAMED = [
  [/^k(White|Grey)/, 'hull'],
  [/^k(Dark|Carbon)/, 'frame'],
  [/^k(Alloy|Nozzle)/, 'machined'],
  [/^kIso/, 'tank'],
  [/^k(Foil|Silver)/, 'foil'],
  [/^k(Pipe|Copper)/, 'pipe'],
  [/^k(Ortho|Tank)/, 'tank'],
  [/^k(Hot|Gun|ShieldM)/, 'machined'],
  [/^kHeavy/, 'machine'],
  [/^kPrimer/, 'hull'],
  [/^k(Steel|Stringer)/, 'frame'],
  [/^kPlain/, 'plain'],
  [/^kCloth/, 'blanket'],
  [/^kRad/, 'radiator'],
  [/^kSolar/, 'solar'],
  [/^kHandle/, 'machine'],
  [/^kRed/, 'plain'],
  [/^kLamp/, 'off'],
];
const named = (p) => {
  const sk = typeof p.skin === 'string' ? p.skin : p.skin?.base || p.skin?.family;
  const n = typeof sk === 'string' && /^k[A-Z]/.test(sk) ? sk : String(p.name ?? '').replace(/^fg-/, '');
  if (n[0] !== 'k') return null;
  const shared = globalThis.__kitSurfaces?.FX?.[n];
  if (shared === false) return 'off';
  if (shared && shared in FAMILY) return shared;
  for (const [re, f] of NAMED) if (re.test(n)) return f;
  return null;
};

export const LOOK = [
  [0.61, 0.6],
  [0.275, 0.6],
  [0.35, 0.5],
  [0.057, 0.6],
  [0.565, 0.85],
  [0.6, 0.34],
  [0.73, 0.32],
  [0.69, 0.38],
  [0.64, 0.36],
  [0.66, 0.38],
  [0.31, 0.5],
  [0.42, 0.42],
  [0.07, 0.85],
  [0.05, 0.38],
  [0.7, 0.55],
  [0.04, 0.22],
];
const lumOf = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/*                                                                                             */
export function glossOf(y, r) {
  const ss = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return ss(0.16, 0.32, y) * (1 - ss(0.62, 0.78, r));
}
/*                                                                            */
function lookOf(p, r, u0, u1) {
  const g = (k) => r?.[k] ?? p[k],
    gate = u0 >>> 24;
  const sk = p.skin && typeof p.skin === 'object' ? p.skin : null;
  let y,
    ro,
    m = 0;
  if (u0 && u1 && (gate === 3 || gate === 21 || gate === 23)) {
    y = lumOf([(u1 & 255) / 255, ((u1 >>> 8) & 255) / 255, ((u1 >>> 16) & 255) / 255]);
    ro = (u1 >>> 24) / 255;
    m = ((u0 >>> 4) & 63) / 63;
  } else if (u0) return null;
  else {
    const L = LOOK[FIN.indexOf(finishOf(p))];
    if (!L) return null;
    const t = g('tint'),
      c = g('color');
    y = c && c.length >= 3 && (c[3] ?? 1) > 0 ? lumOf(c) : L[0] * (t && t.length >= 3 ? lumOf(t) : 1);
    ro = L[1];
    m = /^(mli-g|mli-s|anod|brush|steel|furnace)/.test(finishOf(p)) ? 0.9 : 0;
  }
  if (sk) {
    if (sk.color?.length >= 3) y = lumOf(sk.color);
    else if (typeof sk.color === 'number') y = sk.color;
    if (Number.isFinite(sk.rough)) ro = sk.rough;
    if (Number.isFinite(sk.metal)) m = sk.metal;
  }
  return { y, r: ro, m };
}
const finishOf = (p) => (typeof p.finish === 'string' ? p.finish : FIN[(p.finishId ?? p.finish ?? 1) & 15] || '');
/*                                                                                                    */
const flatN = (N, round) => !!N && round < 0.2;
function measure(M, p) {
  let lo = p.bounds?.min,
    hi = p.bounds?.max;
  const P = M?.positions,
    N = M?.normals,
    I = M?.indices;
  const has = P && I && p.count > 0 && p.start != null;
  let curved = ((p.flags || 0) & 2) !== 0,
    axis = -1,
    round = 0;
  if (has) {
    const step = Math.max(1, Math.floor(p.count / 600)) * 3,
      end = Math.min(I.length, p.start + p.count);
    const need = !lo;
    if (need) {
      lo = [1e30, 1e30, 1e30];
      hi = [-1e30, -1e30, -1e30];
    }
    const s = [0, 0, 0];
    let n = 0,
      off = 0;
    for (let k = p.start; k < end; k += need ? 1 : step) {
      const v = I[k] * 3;
      if (need)
        for (let j = 0; j < 3; j++) {
          const q = P[v + j];
          if (q < lo[j]) lo[j] = q;
          if (q > hi[j]) hi[j] = q;
        }
      if (N && (!need || k % step === p.start % step)) {
        const x = Math.abs(N[v]),
          y = Math.abs(N[v + 1]),
          z = Math.abs(N[v + 2]);
        s[0] += x * x;
        s[1] += y * y;
        s[2] += z * z;
        n++;
        if (Math.max(x, y, z) < 0.97) off++;
      }
    }
    if (n) {
      round = off / n;
      if (round > 0.25) curved = true;
      const m = s.indexOf(Math.min(...s)),
        o = [0, 1, 2].filter((j) => j !== m);
      if (s[m] / n < 0.2 && Math.min(s[o[0]], s[o[1]]) / n > 0.2) axis = m;
    }
  }
  if (!lo || lo[0] > hi[0]) return { d: [10, 10, 10], L: 10, M: 10, S: 10, curved, axis: 3, form: 0 };
  const d = [0, 1, 2].map((k) => hi[k] - lo[k]),
    c = [0, 1, 2].map((k) => (hi[k] + lo[k]) / 2);
  const o = [0, 1, 2].sort((i, j) => d[j] - d[i]),
    [L, Md, S] = o.map((i) => d[i]);
  let ax = 3,
    form = 0;
  const centred = (a) => Math.hypot(...[0, 1, 2].filter((k) => k !== a).map((k) => c[k])) < L * 0.08;
  if (axis >= 0) {
    ax = axis;
    const w = Math.max(...[0, 1, 2].filter((k) => k !== ax).map((k) => d[k]));
    form = d[ax] > w * 1.2 ? 1 : centred(ax) ? 3 : 2;
  } else if (L > Md * 1.8 && Md < S * 2.2 + 1e-3) {
    ax = o[0];
    form = 1;
    if (flatN(N, round)) curved = false;
  } else if (S < Md * 0.6 && L < Md * 1.7 && curved) {
    ax = o[2];
    form = centred(ax) ? 3 : 2;
  } else if (L > S * 1.3) ax = o[0];
  return { d, L, M: Md, S, curved, axis: ax, form, round };
}
/*                                                       */
function infer(fin, g) {
  const turned = g.curved && g.form > 0,
    slender = g.form === 1 && g.L > g.M * 4;
  switch (fin) {
    case 'mli-gold':
    case 'mli-silver':
      return 'foil';
    case 'mli-cloth':
      return 'blanket';
    case 'radiator':
      return 'radiator';
    case 'solar':
      return 'solar';
    case 'brushed':
    case 'anodised-gold':
      if (slender && g.M < 3) return 'pipe';
      if (g.curved && g.M > 5) return 'tank';
      return g.M > 12 ? 'hull' : 'machined';
    case 'anodised':
      if (slender && g.M < 3) return 'pipe';
      if (g.curved && g.M > 4) return 'tank';
      if (turned && g.L < 20) return 'machined';
      return g.L < 10 ? 'machine' : 'hull';
    case 'furnace-alloy':
      if (turned) return g.M > 8 ? 'hull' : 'machined';
      return g.L < 8 ? 'machine' : 'hull';
    case 'steel':
      if (slender && g.round > 0.25 && g.M < 1.5) return 'pipe';
      if (turned && g.round > 0.25 && g.L < 8) return 'machined';
      return g.L < 4 ? 'machine' : 'frame';
  }
  return 'plain';
}
/*                                                                                      */
function merged(M, p, u0) {
  if (/^fg-/.test(String(p.name ?? '')) || u0 >>> 24 === 3 || u0 >>> 24 === 23) return true;
  if (u0 && u0 >>> 24 <= 1) return false;
  if (!M?.indices || !(p.count > 6000) || p.start == null || p.extent?.[0] > 0) return false;
  const P = M.positions,
    I = M.indices,
    b = p.bounds;
  if (!b?.min) return true;
  const size = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  if (size < 30) return false;
  let jumps = 0,
    prev = I[p.start] * 3;
  const lim = (size * 0.08) ** 2,
    end = Math.min(I.length, p.start + p.count);
  for (let k = p.start + 3; k < end; k += 3) {
    const v = I[k] * 3,
      dx = P[v] - P[prev],
      dy = P[v + 1] - P[prev + 1],
      dz = P[v + 2] - P[prev + 2];
    if (dx * dx + dy * dy + dz * dz > lim && ++jumps > 24) return true;
    prev = v;
  }
  return false;
}

function packed(u0, u1, g, many) {
  const gate = u0 >>> 24,
    kind = u0 & 15,
    bright = Math.max(u1 & 255, (u1 >> 8) & 255, (u1 >> 16) & 255) / 255;
  if (gate === 3 || gate === 23) {
    const met = ((u0 >> 4) & 63) / 63;
    if (kind === 3) return 'foil';
    if (kind === 7) return met > 0.2 && bright < 0.5 ? 'plain' : 'radiator';
    if (kind === 2) return 'blanket';
    if (met < 0.5) return 'plain';
    if (kind === 11) return 'pipe';
    if (kind === 4)
      return many
        ? bright < 0.4
          ? 'frame'
          : 'pixel'
        : infer(bright > 0.6 ? 'brushed' : bright > 0.4 ? 'anodised' : 'steel', g);
    if (kind === 12 || kind === 13 || kind === 15) return 'frame';
    return 'plain';
  }
  if (gate > 1) return null;
  const fl = (u0 >> 4) & 255;
  if (kind === 3) return 'foil';
  if (kind === 7) return g.L > 40 && !g.curved ? 'machine' : 'machined';
  if (kind !== 4) return 'plain';
  if (fl & 4) return 'frame';
  if (many) return 'pixel';
  if (fl & 8) return g.curved && g.form > 0 && g.M < 8 ? 'machined' : 'frame';
  if (g.curved && g.form > 0 && (bright > 0.45 || g.L < 10)) {
    if (g.L > 40) return 'frame';
    return g.form === 1 && g.L > g.M * 4 && g.M < 3 ? 'pipe' : g.M > 6 ? 'tank' : 'machined';
  }
  if (bright > 0.75 && g.L < 20) return 'machined';
  return g.L < 10 && bright > 0.4 ? 'machine' : 'frame';
}
export function tagOf(model, p) {
  const t = p.fxSurface !== undefined ? p.fxSurface : (model.meta?.fxSurface ?? model.fxSurface);
  if (t === undefined || t === null) return null;
  if (t === false) return { family: 'plain', reflect: 0 };
  return typeof t === 'string' ? { family: t } : typeof t === 'object' ? t : null;
}
const MANY = { d: [10, 10, 10], L: 10, M: 10, S: 10, curved: false, axis: 3, form: 0 };
export function classOf(model, p, r) {
  const tag = tagOf(model, p),
    fin = finishOf(p);
  const gain = tag?.reflect === false ? 0 : Number.isFinite(tag?.reflect) ? tag.reflect : 1;
  if (!(gain > 0) || p.role) return { cls: CLS.none };
  const us = r?.user ?? p.user,
    u0 = Array.isArray(us) || ArrayBuffer.isView(us) ? us[0] >>> 0 : 0,
    u1 = u0 ? us[1] >>> 0 : 0;
  let fam = tag?.family,
    tagged = !!fam && fam in FAMILY;
  if (!tagged) {
    const n = named(p);
    if (n === 'off') return { cls: CLS.none };
    if (n) {
      fam = n;
      tagged = true;
    }
  }
  if (!tagged && !u0 && /^(paint|carbon|slag|mli-cloth|solar)/.test(fin)) return { cls: CLS.none };
  if (tagged && FAMILY[fam][0] === CLS.none) return { cls: CLS.none };
  const many = merged(model.mesh, p, u0),
    g = many ? MANY : measure(model.mesh, p);
  if (!tagged) {
    fam = u0 ? packed(u0, u1, g, many) : many && !/^(mli|radiator)/.test(fin) ? 'pixel' : infer(fin, g);
    if (fam === null || fam === 'pixel')
      return { cls: CLS.infer, g, k: gain, scale: tag?.scale > 0 ? tag.scale : 1, tagged: false, many };
  }
  if (!tagged && fam === 'hull') return { cls: CLS.none };
  let [cls, k] = FAMILY[fam];
  if (fam === 'machined' && !many) {
    if (g.curved && g.M > 5) {
      cls = CLS.tank;
      k = g.M > 20 ? 0.75 : 1;
    } else if (!g.curved && g.M > 6) {
      cls = g.M > 14 ? CLS.light : CLS.machine;
    } else if (g.curved && g.L > 60 && g.M > 2) k = 0.7;
  }
  if (cls === CLS.gloss || (tagged && (cls === CLS.tank || cls === CLS.machined))) {
    const L = lookOf(p, r, u0, u1);
    if (L && L.m < 0.55 && glossOf(L.y, L.r) < 0.1) return { cls: CLS.none };
  }
  return { cls, g, k: k * gain, scale: tag?.scale > 0 ? tag.scale : 1, tagged, fam, many };
}
export function reflectPrepare(inner) {
  return (model) => {
    const base = inner ? inner(model) : null;
    if (!model?.parts) return base;
    return model.parts.map((p, i) => {
      const r = base?.[i] || null;
      const ls = r?.layoutScale ?? p.layoutScale ?? p.matScale;
      F[0] = ls > 0 ? +ls : 1;
      let c;
      try {
        c = classOf(model, p, r);
      } catch {
        c = { cls: CLS.none };
      }
      let bits = c.cls;
      if (c.cls) {
        const kq = Math.max(1, Math.min(15, Math.round(c.k * 8)));
        const sq = Math.max(0, Math.min(7, Math.round(Math.log2(c.scale) * 2) + 3));
        const alt = c.cls === CLS.machined ? c.fam === 'pipe' : c.fam === 'machined';
        bits |=
          (c.g.axis << 3) |
          (c.g.form << 5) |
          (kq << 7) |
          (sq << 11) |
          (c.tagged ? 1 << 14 : 0) |
          (c.many ? 1 << 15 : 0) |
          (alt ? 1 << 16 : 0);
      }
      U[0] = ((U[0] & ~0x1ffff) | bits) >>> 0;
      return { ...(r || {}), layoutScale: F[0] };
    });
  };
}
