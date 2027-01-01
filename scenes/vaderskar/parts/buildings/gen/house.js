import {
  VF,
  T,
  RY,
  RX,
  RZ,
  chain,
  frame,
  xf,
  mul,
  makeRng,
  clamp,
  lerp,
  mix3,
  scale3,
  toCol,
  srgb,
  norm,
  sub,
  cross,
  hashStr,
} from '../core/geo.js';
import { footing } from '../core/footing.js';
import { each as xEach, call as xCall, wrap as xWrap } from '../core/hooks.js';
import {
  PAL,
  wall,
  gableRoof,
  shedRoof,
  slope,
  slopeFrame,
  foundation,
  chimney,
  steps,
  deckBoards,
  railing,
  rectWalls,
  wallFrame,
  faceN,
  glazing,
} from '../core/kit.js';

const WALLS = {
  red: [
    [0.15, 0.026, 0.016],
    [0.125, 0.024, 0.016],
    [0.18, 0.034, 0.019],
    [0.11, 0.024, 0.017],
    [0.14, 0.032, 0.02],
  ],
  darkred: [
    [0.09, 0.02, 0.016],
    [0.075, 0.02, 0.016],
  ],
  brown: [
    [0.085, 0.042, 0.032],
    [0.1, 0.05, 0.036],
    [0.07, 0.042, 0.034],
  ],
  ochre: [
    [0.48, 0.3, 0.1],
    [0.52, 0.38, 0.17],
  ],
  yellow: [[0.56, 0.42, 0.16]],
  white: [[0.66, 0.65, 0.61]],
  grey: [
    [0.26, 0.265, 0.26],
    [0.2, 0.19, 0.175],
  ],
  green: [[0.07, 0.12, 0.08]],
  blue: [[0.09, 0.14, 0.2]],
  black: [[0.035, 0.033, 0.032]],
  wood: [
    [0.17, 0.15, 0.13],
    [0.14, 0.11, 0.085],
  ],
};
const ROOFS = {
  orange: {
    kind: 'tile',
    cols: [
      [0.46, 0.115, 0.04],
      [0.42, 0.125, 0.05],
      [0.48, 0.14, 0.05],
    ],
    age: [0.1, 0.35],
  },
  tile: {
    kind: 'tile',
    cols: [
      [0.33, 0.115, 0.06],
      [0.29, 0.115, 0.068],
      [0.36, 0.14, 0.08],
    ],
    age: [0.3, 0.6],
  },
  brown: {
    kind: 'tile',
    cols: [
      [0.18, 0.08, 0.055],
      [0.15, 0.078, 0.058],
      [0.21, 0.105, 0.075],
    ],
    age: [0.45, 0.8],
  },
  darktile: {
    kind: 'tile',
    cols: [
      [0.085, 0.07, 0.062],
      [0.1, 0.075, 0.065],
    ],
    age: [0.5, 0.9],
  },
  redmetal: {
    kind: 'seam',
    cols: [
      [0.42, 0.045, 0.04],
      [0.36, 0.045, 0.035],
    ],
    age: [0.05, 0.25],
  },
  blackmetal: { kind: 'seam', cols: [[0.035, 0.036, 0.04]], age: [0.2, 0.5] },
  greenmetal: { kind: 'seam', cols: [[0.06, 0.11, 0.075]], age: [0.3, 0.6] },
  zinc: { kind: 'corr', cols: [null], age: [0.3, 0.8] },
  felt: {
    kind: 'felt',
    cols: [
      [0.045, 0.045, 0.048],
      [0.07, 0.068, 0.066],
    ],
    age: [0.3, 0.8],
  },
  feltred: { kind: 'felt', cols: [[0.15, 0.06, 0.045]], age: [0.3, 0.7] },
  feltgreen: { kind: 'felt', cols: [[0.065, 0.085, 0.06]], age: [0.3, 0.7] },
};

const str = (v) =>
  v == null
    ? ''
    : typeof v === 'string'
      ? v.toLowerCase()
      : typeof v === 'object' && !Array.isArray(v)
        ? Object.values(v)
            .filter((x) => typeof x === 'string')
            .join(' ')
            .toLowerCase()
        : '';
function colourOf(v) {
  if (v == null) return null;
  if (typeof v === 'number') return v > 255 ? srgb(v) : null;
  if (typeof v === 'string') {
    const m = v.match(/^#?([0-9a-f]{6})$/i);
    return m ? srgb(parseInt(m[1], 16)) : null;
  }
  if (Array.isArray(v) && v.length >= 3 && typeof v[0] === 'number')
    return v.some((c) => c > 1) ? srgb(v[0] / 255, v[1] / 255, v[2] / 255) : v.slice(0, 3);
  if (typeof v === 'object') return colourOf(v.color ?? v.colour ?? v.col ?? v.hex ?? v.rgb ?? v.albedo);
  return null;
}
function wallKey(v) {
  const s = str(v);
  if (!s) {
    const c = colourOf(v);
    if (!c) return null;
    const [r, g, b] = c,
      l = (r + g + b) / 3;
    if (r > g * 2.2) return l < 0.07 ? 'darkred' : 'red';
    if (r > b * 2 && g > r * 0.5) return 'ochre';
    if (r > b * 1.3) return 'brown';
    if (l > 0.5) return 'white';
    if (l < 0.05) return 'black';
    if (g > r * 1.2) return 'green';
    if (b > r * 1.3) return 'blue';
    return 'grey';
  }
  if (/dark.?red|maroon|mörk/.test(s)) return 'darkred';
  if (/red|falu|röd/.test(s)) return 'red';
  if (/ochre|ocher|ockra/.test(s)) return 'ochre';
  if (/yellow|gul/.test(s)) return 'yellow';
  if (/brown|brun|tar/.test(s)) return 'brown';
  if (/white|vit/.test(s)) return 'white';
  if (/gr[ae]y|silver/.test(s)) return 'grey';
  if (/wood|bare|natural|unpainted|timber/.test(s)) return 'wood';
  if (/green/.test(s)) return 'green';
  if (/blue/.test(s)) return 'blue';
  if (/black|dark/.test(s)) return 'black';
  const c = colourOf(v);
  return c ? wallKey(c) : null;
}
function roofKey(v) {
  const s = str(v),
    c = colourOf(v);
  const metal = /metal|seam|steel|sheet|plåt|tin|iron|zinc|galv|corrug/.test(s),
    felt = /felt|bitumen|tar|asphalt|papp|shingle/.test(s),
    tile = /tile|clay|tegel|terracotta|pantile/.test(s);
  if (s && !/^#?[0-9a-f]{6}$/.test(s)) {
    if (metal)
      return /red|röd/.test(s)
        ? 'redmetal'
        : /green/.test(s)
          ? 'greenmetal'
          : /zinc|galv|silver|gr[ae]y|corrug/.test(s)
            ? 'zinc'
            : /black|dark/.test(s)
              ? 'blackmetal'
              : c
                ? byCol(c, 'metal')
                : 'redmetal';
    if (felt) return /red/.test(s) ? 'feltred' : /green/.test(s) ? 'feltgreen' : 'felt';
    if (/orange|terracotta|new/.test(s)) return 'orange';
    if (/brown|weather|old|moss/.test(s)) return 'brown';
    if (/black|dark|gr[ae]y/.test(s)) return tile ? 'darktile' : 'felt';
    if (/red/.test(s)) return tile ? 'orange' : 'redmetal';
    if (/green/.test(s)) return 'greenmetal';
    if (tile) return c ? byCol(c, 'tile') : 'tile';
  }
  return c ? byCol(c, '') : null;
}
function byCol([r, g, b], kind) {
  const l = 0.3 * r + 0.6 * g + 0.1 * b,
    sat = (r - b) / Math.max(r, 0.01);
  if (kind === 'metal') return r > g * 2 ? 'redmetal' : g > r * 1.2 ? 'greenmetal' : l > 0.2 ? 'zinc' : 'blackmetal';
  if (kind !== 'tile') {
    if (g > r * 1.15 && g > b) return 'greenmetal';
    if (sat < 0.25) return l > 0.25 ? 'zinc' : l < 0.08 ? 'felt' : 'darktile';
    if (r > g * 4 && b > g * 0.8) return 'redmetal';
  }
  if (l < 0.09) return 'darktile';
  if (l < 0.14 || sat < 0.6) return 'brown';
  if (r > 0.36 && r > g * 2.6) return 'orange';
  return 'tile';
}
const wpick = (R, t) => {
  let s = 0;
  for (const k in t) s += t[k];
  let x = R() * s;
  for (const k in t) {
    x -= t[k];
    if (x <= 0) return k;
  }
  return Object.keys(t)[0];
};

const hint = (v, k) => {
  const c = colourOf(v);
  return c ? scale3(c, k) : null;
};

export function plan(spec, seed, env = {}) {
  const R = makeRng(seed * 7 + 13);
  const look = env.look || {};
  const kind = /boat/.test(spec.kind || '')
    ? 'boathouse'
    : /shed|barn|outhouse/.test(spec.kind || '')
      ? 'shed'
      : 'cottage';
  const real = spec.eaveH != null;
  const inset = real ? 0.3 : 0;
  let w = (spec.w || 7) - 2 * inset,
    d = (spec.d || 5) - 2 * inset;
  const turn = spec.ridge ? (spec.ridge === 'z' ? 1 : 0) : d > w ? 1 : 0;
  const L = turn ? d : w,
    D = turn ? w : d,
    area = L * D;
  const barn = /barn/.test(spec.id || '') || (kind === 'shed' && area > 50);
  const near = env.near || [],
    par = env.parent;
  const avoid = (t, key) => {
    const o = { ...t };
    for (const n of near) if (o[n[key]] !== undefined) o[n[key]] *= 0.2;
    return wpick(R, o);
  };
  const ws = str(spec.wallStyle || spec.wall),
    rs = str(spec.roofStyle || spec.roof);
  let wk = /weather/.test(ws)
    ? 'brown'
    : /dark/.test(ws)
      ? 'darkred'
      : wallKey(ws) || avoid(kind === 'cottage' ? { red: 8, darkred: 3 } : { red: 6, darkred: 2, brown: 2 }, 'wk');
  let rk = /old/.test(rs)
    ? 'brown'
    : /tile-dark|dark/.test(rs) && /tile/.test(rs)
      ? 'brown'
      : /metal-gr/.test(rs)
        ? 'blackmetal'
        : /metal-red/.test(rs)
          ? 'redmetal'
          : rs === 'tile'
            ? avoid({ orange: 4, tile: 4, brown: 1 }, 'rk')
            : roofKey(rs) || avoid({ orange: 3, tile: 3, brown: 3, felt: 1 }, 'rk');
  wk = look.wk || wk;
  rk = look.rk || rk;
  const jit = (c) => c && c.map((v) => v * (0.93 + 0.14 * R()));
  let wallCol = jit(R.pick(WALLS[wk]));
  const wh = hint(spec.wallColor, 0.55);
  if (wh && !look.wk) wallCol = mix3(wallCol, wh, 0.5);
  const RF = ROOFS[rk];
  let roofCol = jit(R.pick(RF.cols));
  const rh = hint(spec.roofColor, 0.85);
  if (rh && roofCol && !look.rk) roofCol = mix3(roofCol, rh, rk === 'blackmetal' ? 0.6 : 0.35);
  if (env.tone && RF.kind === 'tile' && roofCol) roofCol = mix3(roofCol, env.tone, 0.6);
  if (look.wallCol) wallCol = look.wallCol;
  if (look.roofCol) roofCol = look.roofCol;
  const bare = wk === 'wood';
  const age = clamp((spec.age ?? (kind === 'cottage' ? R.range(0.3, 0.7) : R.range(0.45, 0.85))) + R.jit(0.08));
  const roofAge = look.roofAge ?? clamp(lerp(R.range(...RF.age), spec.age ?? 0.5, 0.4));
  if (look.keepDraw) R();
  const ts = str(spec.trim);
  const trimMode =
    look.trimMode ||
    (/none|red|same/.test(ts)
      ? 'none'
      : kind === 'cottage'
        ? wk === 'white'
          ? 'none'
          : R.chance(0.88)
            ? 'full'
            : 'gable'
        : avoid({ full: 4, gable: 3 }, 'trimMode'));
  const trimCol = R.chance(0.85) ? PAL.white : PAL.cream;
  let floors = +spec.floors || (area > 40 ? 1.5 : 1);
  let pitch = spec.pitch || R.range(30, 40);
  let eave = spec.eaveH ?? (floors >= 2 ? 4.6 : floors > 1 ? 3.1 : kind === 'cottage' ? 2.5 : 2.1);
  let rise = real ? Math.max(0.6, (spec.h ?? eave + 1.5) - eave - 0.12) : (D / 2) * Math.tan((pitch * Math.PI) / 180);
  if (look.eave) {
    rise += eave - look.eave;
    eave = look.eave;
  }
  if (look.rise) rise = look.rise;
  let form = 'simple';
  if (spec.roofShape === 'shed' || spec.roofShape === 'mono') form = 'mono';
  else if (spec.porch) form = 'porch';
  else if (kind === 'cottage' && !env.wing)
    form = avoid(
      real
        ? { simple: 4, porch: 2, deck: 2.5, veranda: 1, leanto: 1 }
        : { simple: 3, porch: 3, veranda: 2, deck: 2, leanto: 2, cross: 2, ell: 2 },
      'form',
    );
  else if (kind === 'boathouse') form = avoid({ simple: 3, deck: 2 }, 'form');
  else if (kind === 'shed' && !env.wing && !barn && L > 5) form = avoid({ simple: 5, leanto: 1 }, 'form');
  form = look.form || form;
  const style =
    look.style ||
    (par
      ? par.style
      : kind === 'cottage'
        ? avoid({ batten: 6, lap: 3 }, 'style')
        : avoid({ batten: 3, lap: 3, board: wk === 'brown' ? 5 : 2 }, 'style'));
  const wins = [
    { w: 1.0, h: 1.25, cols: 2, rows: 3 },
    { w: 1.1, h: 1.3, cols: 2, rows: 3 },
    { w: 0.95, h: 1.1, cols: 2, rows: 2 },
    { w: 1.2, h: 1.2, cols: 2, rows: 2 },
    { w: 1.5, h: 1.2, cols: 3, rows: 2 },
    { w: 1.05, h: 1.35, cols: 2, rows: 3 },
  ];
  const win = { ...(look.win || (par && par.win) || R.pick(wins)) };
  const storey = floors >= 2 ? eave / 2 + 0.15 : eave;
  let sill = kind === 'cottage' ? 0.85 : 1.0;
  const room = (floors >= 2 ? storey : eave) - 0.28;
  if (sill + win.h > room) {
    sill = Math.max(0.6, room - win.h);
    if (sill + win.h > room) {
      win.h = Math.max(0.6, room - sill);
      win.rows = Math.min(win.rows, win.h < 1 ? 2 : 3);
    }
  }
  const doorCol =
    look.doorCol ||
    (kind === 'cottage'
      ? R.pick([
          PAL.green,
          PAL.green,
          PAL.blue,
          [0.36, 0.22, 0.07],
          PAL.white,
          [0.05, 0.05, 0.05],
          [0.25, 0.27, 0.28],
          scale3(wallCol, 0.8),
          [0.2, 0.12, 0.07],
        ])
      : R.pick([scale3(wallCol, 0.85), [0.05, 0.045, 0.04], [0.36, 0.22, 0.07], PAL.green, [0.15, 0.12, 0.1]]));
  const P = {
    id: spec.id,
    seed,
    kind,
    barn,
    L,
    D,
    turn,
    wk,
    rk,
    wallCol,
    wallMat: bare ? 'wood' : 'siding',
    real,
    wing: !!env.wing,
    roofKind: RF.kind,
    roofCol,
    age,
    roofAge,
    trimMode,
    trimCol,
    floors,
    eave,
    rise,
    storey,
    sill,
    form,
    style,
    win,
    doorCol,
    porch: spec.porch,
    doorStyle: kind === 'cottage' ? R.pick(['panel', 'glazed', 'glazed', 'plank']) : 'plank',
    waves: R.chance(0.15) ? 2 : 1,
    over: real ? 0.3 : R.range(0.25, 0.45),
    overG: real ? 0.3 : R.range(0.2, 0.4),
    found: kind === 'cottage' ? wpick(R, { stone: 7, concrete: 2 }) : wpick(R, { stone: 4, piers: 3 }),
    chim:
      kind === 'cottage' && !env.wing && (area > 30 || R.chance(0.5))
        ? wpick(R, { brick: 5, render: 3, metal: 2 })
        : kind !== 'cottage' && area > 15 && R.chance(0.2)
          ? 'pipe'
          : null,
    gutter: kind === 'cottage' && R.chance(0.4),
    ladder: kind === 'cottage' && !env.wing && R.chance(0.35),
    skylight: kind === 'cottage' && !env.wing && floors > 1 && R.chance(0.12),
    skirt: kind === 'cottage' && R.chance(0.12),
    band: floors > 1 && R.chance(0.1),
    frieze: kind === 'cottage' && R.chance(0.1),
    dbl: R.chance(0.4),
    sag: age > 0.55 ? R.range(0.02, 0.07) : 0,
    side: R.chance(0.5) ? 1 : -1,
    r: Array.from({ length: 24 }, () => R()),
  };
  if (par)
    Object.assign(P, {
      wallCol: par.wallCol,
      wk: par.wk,
      trimMode: par.trimMode,
      trimCol: par.trimCol,
      found: par.found,
      dbl: par.dbl,
      waves: par.waves,
      age: par.age,
      doorCol: par.doorCol,
    });
  Object.assign(P, look.set || {});
  if (P.weather) {
    const k = Math.min(P.weather, 1),
      S0 = look.set || {};
    if (!S0.trimCol) P.trimCol = mix3(P.trimCol, [0.5, 0.485, 0.45], 0.75 * k);
    P.age = S0.age ?? Math.max(P.age, 0.45 + 0.3 * k);
    P.trimAge = S0.trimAge ?? 0.4 + 0.3 * k;
    P.rough = P.rough ?? 0.9 + 0.45 * k;
    P.sag = S0.sag ?? Math.max(P.sag, (0.02 + 0.04 * k) * (kind === 'cottage' ? 0.6 : 1) * clamp(L / 6, 0.4, 1));
    if (P.roofKind === 'tile' && look.roofAge == null) P.roofAge = Math.max(P.roofAge, 0.35 + 0.4 * k);
  }
  return P;
}

function notch(g, i0, cx, cz) {
  const clip = (P, k, c, s) => {
    const out = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        da = s * (a[k] - c),
        db = s * (b[k] - c);
      if (da >= 0) out.push(a);
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
        const t = da / (da - db);
        out.push(a.map((v, j) => v + (b[j] - v) * t));
      }
    }
    return out;
  };
  const src = g.i.slice(i0, g.ni);
  g.ni = i0;
  const flip = g.flip;
  g.flip = false;
  const emit = (P, q) => {
    if (P.length < 3) return;
    const base = g.nv;
    for (const p of P) {
      const o = g.vert(0, 0, 0, 0, 1, 0) * VF,
        V = g.v;
      for (let k = 0; k < VF; k++)
        V[o + k] =
          k === 11 || k === 13 || k === 18 || k === 20
            ? V[q[0] + k]
            : V[q[0] + k] * p[2] + V[q[1] + k] * p[3] + V[q[2] + k] * p[4];
    }
    for (let i = 1; i < P.length - 1; i++) g.tri(base, base + i, base + i + 1);
  };
  for (let t = 0; t < src.length; t += 3) {
    const q = [src[t] * VF, src[t + 1] * VF, src[t + 2] * VF],
      V = g.v;
    const x = q.map((o) => V[o]),
      z = q.map((o) => V[o + 2]);
    if (Math.min(...x) >= cx || Math.max(...z) <= cz) {
      g.tri(src[t], src[t + 1], src[t + 2]);
      continue;
    }
    if (Math.max(...x) <= cx && Math.min(...z) >= cz) continue;
    const T3 = [0, 1, 2].map((k) => [x[k], z[k], k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0]);
    emit(clip(T3, 0, cx, 1), q);
    emit(clip(clip(T3, 0, cx, -1), 1, cz, -1), q);
  }
  g.flip = flip;
}

export function build(g, spec, ctx) {
  const P = spec.plan || plan(spec, ctx.seed, {});
  const ang = (P.turn * Math.PI) / 2,
    c = Math.round(Math.cos(ang)),
    s = Math.round(Math.sin(ang));
  const gnd = (x, z) => ctx.ground(x * c + z * s, -x * s + z * c);
  const sea = -ctx.y;
  const E = {
    joined: ctx.joined ? (x, z) => ctx.joined(x * c + z * s, -x * s + z * c) : () => false,
    free: ctx.free ? (x, z) => ctx.free(x * c + z * s, -x * s + z * c) : () => true,
    seaDir: ctx.sea ? [ctx.sea[0] * c - ctx.sea[1] * s, ctx.sea[0] * s + ctx.sea[1] * c] : [1, 0],
  };
  const info = {
    bounce: mix3(P.wallCol, [0.2, 0.18, 0.12], 0.5),
    ...(P.weather ? { weather: P.weather } : {}),
    ...(P.lodDist ? { lodDist: P.lodDist } : {}),
  };
  g.in(RY(ang), () => {
    const H = (g.house = {
      P,
      spec,
      ctx,
      ground: gnd,
      sea,
      E,
      info,
      m: g.m,
      lod: g.lod,
      bodies: [],
      decks: [],
      leantos: [],
      porches: [],
      chimneys: [],
      walls: [],
      roofs: [],
    });
    xEach('houseBegin', g, H);
    construct(g, P, gnd, sea, E);
    xEach('house', g, H);
    g.house = null;
  });
  return info;
}

function construct(g, P, gnd, sea, E) {
  const { L, D, r } = P,
    lod = g.lod;
  const R = makeRng(P.seed + 99);
  let k = 0;
  const sd = () => P.seed * 31 + ++k;
  const x0 = -L / 2,
    x1 = L / 2,
    z0 = -D / 2,
    z1 = D / 2;
  let hi = -1e9,
    lo = 1e9;
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++) {
      const v = gnd(lerp(x0, x1, i / 4), lerp(z0, z1, j / 4));
      hi = Math.max(hi, v);
      lo = Math.min(lo, v);
    }
  let y = hi + (P.kind === 'cottage' ? 0.25 + 0.25 * r[0] : 0.12 + 0.15 * r[0]);
  if (hi - lo > 1.6) y = Math.max(hi - 0.3, lo + 1.6);
  if (P.kind === 'boathouse') y = Math.max(y, sea + 0.55 + 0.2 * r[0]);
  else y = Math.max(y, sea + 0.5);
  if (P.real) y = P.lift || 0;
  const F = P.foot ? { gap: 0.25, max: 1.3, level: 0.3, kind: 'field', ...(P.foot === true ? {} : P.foot) } : null,
    wx = P.weather || 0;
  const hang = F
    ? Math.max(0.001, Math.min(F.max, y - lo - F.gap * 0.6))
    : (P.hang ??
      (P.real && P.kind !== 'cottage' && !P.wing && y - lo > 1.0
        ? clamp((y - lo - 0.8) * 0.6, 0, Math.max(0.3, 2.9 - P.eave))
        : 0));
  const clear = (a, b, c2, d2) => {
    for (let i = 0; i <= 3; i++)
      for (let j = 0; j <= 2; j++) {
        const x = lerp(a, c2, i / 3),
          z = lerp(b, d2, j / 2);
        if (!E.free(x, z) || E.joined(x, z)) return false;
      }
    return true;
  };
  const ground = (x, z) => gnd(x, z);
  const trim =
    P.trimMode === 'none'
      ? null
      : {
          mat: 'trim',
          col: P.trimCol,
          w: P.trimW ?? 0.1 + 0.04 * r[1],
          ...(P.trimAge != null ? { age: P.trimAge } : {}),
        };
  const wallTrim = P.trimMode === 'full' ? trim : null;
  const winTrim =
    P.trimMode === 'none' && P.kind !== 'cottage'
      ? r[2] < 0.5
        ? { mat: P.wallMat, col: P.wallCol, w: 0.08 }
        : { mat: 'trim', col: PAL.white, w: 0.08 }
      : trim
        ? { ...trim, w: P.caseW ?? 0.085 + 0.025 * r[1] }
        : { mat: 'trim', col: P.wk === 'white' ? PAL.greyPaint : PAL.white, w: 0.09 };
  const barge = P.bargeCol
    ? { mat: 'trim', col: P.bargeCol, w: P.bargeW ?? 0.2, double: P.dbl, ...(wx ? { age: P.trimAge } : {}) }
    : trim
      ? {
          mat: 'trim',
          col: P.trimCol,
          w: P.bargeW ?? 0.17 + 0.06 * r[3],
          double: P.dbl,
          ...(P.trimAge != null ? { age: P.trimAge } : {}),
        }
      : { mat: P.wallMat, col: P.wallCol, w: 0.18, double: P.dbl };
  const roofO = {
    detail: 'course',
    village: true,
    weather: wx,
    lichen: P.lichen,
    moss: P.moss,
    vary: P.vary,
    foot: y,
    kind: P.roofKind,
    col: P.roofCol || undefined,
    age: P.roofAge,
    waves: P.waves,
    over: P.over,
    overG: P.overG,
    barge,
    sag: P.sag,
    fascia: trim ? barge : r[4] < 0.5 ? barge : null,
    battens: P.roofKind === 'felt' && r[5] < 0.5,
    under: P.kind === 'cottage' && r[6] < 0.4 && trim ? { mat: 'trim', col: P.trimCol } : undefined,
    ...(P.roofO || {}),
  };
  const rough = P.rough ?? clamp(0.45 + P.age * 0.9 + (P.kind === 'cottage' ? 0 : 0.2), 0.5, 1.3);
  const wallO = {
    style: P.style,
    mat: P.wallMat,
    col: P.wallCol,
    age: P.age,
    trim: wallTrim,
    pitch: P.style === 'batten' ? 0.155 + 0.04 * r[7] : P.style === 'board' ? 0.16 + 0.06 * r[7] : 0.2 + 0.03 * r[7],
    eave: P.over,
    rough,
    tone: clamp(0.55 + P.age * 0.75, 0.7, 1.15),
    gain: P.style === 'board' ? 1.04 : 1.1,
    depth: P.style === 'board' ? 0.022 : 0.026,
    doorRough: clamp(0.3 + P.age * (P.kind === 'cottage' ? 0.7 : 1.0), 0.4, 1),
    ...(P.style === 'lap' ? { batten: (0.2 + 0.03 * r[7]) * 0.72 } : {}),
    ...(wx ? { weather: wx, tone: 1.0 + 0.35 * wx, ragged2: 0.035 * wx, doorRough: Math.min(1, 0.5 + 0.5 * wx) } : {}),
    ...(P.wallO || {}),
  };
  const H = g.house;
  const W = (o) => {
    const wo = {
      ...wallO,
      seed: sd(),
      ...o,
      openings: (o.openings || []).map((p) => ({ trim: winTrim, apron: r[14] < 0.3, ...p })),
    };
    const m = g.m,
      id = wall(g, wo);
    H.walls.push({ id, m, o: wo });
    return id;
  };
  const win = (x, yb, o = {}) => ({
    x,
    y: yb,
    w: P.win.w,
    h: P.win.h,
    cols: P.win.cols,
    rows: P.win.rows,
    seed: (sd() * 0.6180339) % 1,
    ...(P.kind !== 'cottage' ? { room: 3, w: 0.8, h: 0.7, cols: 2, rows: 2 } : {}),
    ...o,
  });
  const door = (x, o = {}) => ({
    x,
    y: 0.02,
    w: 0.92,
    h: Math.min(2.05, P.eave - 0.22),
    kind: 'door',
    col: P.doorCol,
    style: P.doorStyle,
    mat:
      P.kind === 'cottage' ? 'trim' : P.doorCol === P.wallCol || P.doorCol[0] > P.doorCol[1] * 3 ? P.wallMat : 'trim',
    ...o,
  });
  const fKind = P.foundKind || (hang ? 'stone' : P.kind === 'boathouse' && lo < sea + 0.2 ? 'piers' : P.found);
  const foundO = () => ({
    kind: fKind,
    seed: sd(),
    age: P.foundAge ?? 0.5 + P.age * 0.4,
    col: P.foundCol || (fKind === 'concrete' ? undefined : [0.19, 0.172, 0.152]),
    vents: P.foundCol ? false : undefined,
    rugged: true,
  });
  const found = (a, b, c2, d2) => foundation(g, a, b, c2, d2, y, ground, foundO());
  let sill = P.sill;
  if (P.kind !== 'cottage') sill = clamp(P.eave - 1.0, 0.8, 1.1);
  const tanP = P.rise / (D / 2);
  const upY = P.storey + 0.45,
    upH = clamp(P.eave - upY - 0.2, 0.5, 1.15),
    upO = { h: upH, rows: upH < 0.8 ? 1 : 2, sill: 0.7 };
  const row = (w, yb, o = {}, block = [], spacing = 2.6) => {
    const ww = o.w || (P.kind === 'cottage' ? P.win.w : 0.8),
      out = [];
    const n = Math.max(w > ww + 1.2 ? 1 : 0, Math.min(o.max ?? 9, Math.floor((w - 0.6) / spacing)));
    for (let i = 0; i < n; i++) {
      const x = (w * (i + 0.5)) / n + (n === 1 ? 0 : (i - (n - 1) / 2) * -0.15);
      if (block.some(([a, b]) => x + ww / 2 + 0.3 > a && x - ww / 2 - 0.3 < b)) continue;
      out.push(win(x, yb, { ...o, max: undefined }));
    }
    return out;
  };
  const entrance = (Wm, x, o = {}) => {
    const gf = o.gf || ground,
      ga = (u, v) => {
        const p = xf(Wm, [u, 0, v]);
        return gf(p[0], p[2]) - Wm[13];
      };
    const drop = -ga(x, 1);
    if (drop < 0.1 && !o.force) return;
    if (drop < 0.32 && !o.force) {
      g.in(Wm, () => {
        if (r[8] < 0.5) {
          g.use('stone', PAL.granite, 0.9);
          g.age = 0.6;
          g.bx(x - 0.65, -drop - 0.3, 0.05, x + 0.65, -0.04, 0.75, { skip: 'yz' });
        } else {
          g.use('deck', PAL.greyWood, 0.85);
          g.age = 0.7;
          deckBoards(g, x - 0.8, 0.05, x + 0.8, 1.0, -0.03, makeRng(sd()));
          g.use('wood', PAL.greyWood);
          g.bx(x - 0.8, -drop - 0.1, 0.96, x + 0.8, -0.06, 1.0, { skip: 'yY' });
          g.bx(x - 0.8, -drop - 0.1, 0.05, x - 0.76, -0.06, 1.0);
          g.bx(x + 0.76, -drop - 0.1, 0.05, x + 0.8, -0.06, 1.0);
        }
      });
      return;
    }
    g.in(Wm, () =>
      steps(g, x, 0, o.w || 1.2, ga, {
        seed: sd(),
        kind: o.kind || (P.found === 'concrete' && r[8] < 0.6 ? 'stone' : 'wood'),
        rail: P.kind === 'cottage' && r[9] < 0.5,
        railCol: trim ? P.trimCol : P.wallCol,
        landing: o.landing ?? 1.0,
        landW: o.landW,
        age: 0.5 + P.age * 0.4,
      }),
    );
  };
  const body = (a, b, c2, d2, opt = {}) => {
    const eave = opt.eave ?? P.eave,
      half = (d2 - b) / 2,
      rise = opt.rise ?? (Math.abs(half - D / 2) < 0.01 ? P.rise : half * tanP);
    const gf = opt.gf || ground;
    const dn = opt.gf ? 0 : hang;
    const fol = F && !opt.gf;
    if (!opt.noFound) {
      if (fol) sd();
      else foundation(g, a, b, c2, d2, y - dn, gf, foundO());
    }
    const footY = (x, z) => {
      let s = 0;
      for (const [i, j] of [
        [0, 0],
        [0.5, 0],
        [-0.5, 0],
        [0, 0.5],
        [0, -0.5],
      ])
        s += gf(x + i, z + j);
      const wob = 0.05 * Math.sin(x * 1.3 + z * 1.1 + r[3] * 9);
      const g0 = s / 5;
      return clamp(Math.max(lerp(g0 + F.gap + wob, y - dn, F.level), g0 + F.gap * 0.7), y - dn, y);
    };
    const walls = {};
    for (const Wl of rectWalls(a, b, c2, d2, y)) {
      walls[Wl.side] = Wl;
      const gable = Wl.side === 'E' || Wl.side === 'W';
      const f = opt.walls?.[Wl.side];
      if (f === false) continue;
      let ops = f ? f(Wl.w, { gable, eave, rise, W: Wl }) : defaultOps(Wl, gable, eave, rise);
      if (!opt.gf)
        ops = ops.filter((p) => {
          for (const u of [p.x - p.w / 2 - 0.2, p.x, p.x + p.w / 2 + 0.2]) {
            const q = xf(Wl.m, [u, 0, 0.6]);
            if (E.joined(q[0], q[2])) return false;
          }
          return true;
        });
      ops = ops.filter((p) => p.x - p.w / 2 > 0.15 && p.x + p.w / 2 < Wl.w - 0.15 && p.h > 0.3);
      const ev2 = eave + dn;
      let footAt = null,
        gndAt = null;
      if (fol) {
        const n = Math.max(2, Math.ceil(Wl.w / 0.25)),
          A = [],
          G = [];
        for (let i = 0; i <= n; i++) {
          const q = xf(Wl.m, [(Wl.w * i) / n, 0, 0]),
            q2 = xf(Wl.m, [(Wl.w * i) / n, 0, 0.15]);
          A.push(footY(q[0], q[2]) - (y - dn));
          G.push(gf(q2[0], q2[2]) - (y - dn));
        }
        const at = (T2) => footLine(T2, Wl, n);
        footAt = at(A);
        gndAt = at(G);
      }
      if (dn)
        ops = ops.map((p) => {
          let yy = p.y + dn;
          if (fol) {
            if ((p.kind === 'door' || p.kind === 'gate' || p.kind === 'open') && p.y < 0.1 && !F.keepDoors)
              yy = clamp(Math.max(footAt(p.x - p.w / 2), footAt(p.x + p.w / 2), gndAt(p.x) + 0.2), 0.02, yy);
          } else if ((p.kind === 'door' || p.kind === 'gate' || p.kind === 'open') && p.y < 0.1) {
            const q = xf(Wl.m, [p.x, 0, 0.5]);
            yy = clamp(gf(q[0], q[2]) - y + dn + 0.25, 0.02, yy);
          }
          return { ...p, y: yy, sill: p.sill ?? Math.min(1.0, Math.max(0.3, p.y % 2.7)) };
        });
      g.in(dn ? mul(Wl.m, T(0, -dn, 0)) : Wl.m, () =>
        W({
          side: Wl.side,
          main: true,
          w: Wl.w,
          h: ev2,
          top: gable
            ? [
                [0, ev2],
                [Wl.w / 2, ev2 + rise],
                [Wl.w, ev2],
              ]
            : null,
          openings: ops,
          eave: gable ? P.overG : P.over,
          skirt: P.skirt && wallTrim ? true : false,
          band: P.band && gable && eave > 2.9 ? 2.45 + dn : 0,
          frieze: P.frieze && !gable ? (P.frieze === true ? 0.14 : P.frieze) : 0,
          ...(fol ? { footAt, joint: F.joint != null ? dn + F.joint : 0 } : {}),
          ...(opt.wall || {}),
          ...(P.wallBy && !opt.gf ? P.wallBy[Wl.side] : null),
          ...(opt.shape ? opt.shape(Wl, dn) : null),
        }),
      );
      if (fol)
        g.in(mul(Wl.m, T(0, -dn, 0)), () =>
          footing(g, Wl.w, footAt, gndAt, {
            kind: F.kind,
            col: P.foundCol || [0.2, 0.185, 0.165],
            seed: P.seed + Wl.side.charCodeAt(0),
            age: 0.6,
            size: F.size,
            loose: F.loose,
            wood: F.wood,
          }),
        );
    }
    if (fol && F.kind === 'posts') {
      g.use('wood', [0.08, 0.07, 0.06], 0.9);
      g.ao = 0.5;
      faceN(
        g,
        [
          [a, y - dn, b],
          [c2, y - dn, b],
          [c2, y - dn, d2],
          [a, y - dn, d2],
        ],
        [0, -1, 0],
      );
      g.ao = 1;
    }
    const ro = {
      ...roofO,
      rise,
      seed: sd(),
      gutter: P.gutter && !opt.small ? (r[10] < 0.5 ? true : [0.05, 0.05, 0.05]) : false,
      ...(opt.roof || {}),
    };
    const roof = opt.roofFn ? opt.roofFn(ro) : gableRoof(g, a, b, c2, d2, y + eave, ro);
    H.bodies.push({ a, b, c2, d2, y, dn, walls, roof, rise, eave, m: g.m, opt });
    return { walls, roof, rise, eave };
  };
  const upper = (w, eave, rise, side) => {
    const out = [];
    const U = (P.upperBy && P.upperBy[side]) || P.upper;
    if (U) return U.map((o) => win(o.x * w, o.y ?? eave, { cols: 2, rows: 2, w: 0.9, h: 1.0, ...o, x: o.x * w }));
    if (P.kind !== 'cottage') {
      if (P.barn && rise > 2)
        out.push({
          x: w / 2,
          y: eave + 0.2,
          w: 0.9,
          h: 1.0,
          kind: 'door',
          style: 'plank',
          col: [0.06, 0.05, 0.045],
          brace: false,
        });
      else if (rise > 1.2 && r[11] < 0.6) out.push(win(w / 2, eave + 0.05, { w: 0.5, h: 0.5, cols: 2, rows: 2 }));
      return out;
    }
    const kk = rise / (w / 2);
    if (P.floors >= 2 && P.storey + 1.6 < eave + rise) {
      const yb = upY,
        hh = Math.min(1.2, Math.max(upH, 1.0));
      const halfAt = (eave + rise - yb - hh) / kk;
      if (halfAt > 1.6)
        for (const s2 of [-1, 1]) out.push(win(w / 2 + s2 * 0.95, yb, { w: 0.95, h: hh, cols: 2, rows: 3 }));
      else out.push(win(w / 2, yb, { w: 1.0, h: hh, cols: 2, rows: 3 }));
      return out;
    }
    if (P.floors > 1 || (rise > 1.9 && r[12] < 0.75)) {
      const yb = Math.max(eave - 0.25, Math.min(2.75, eave + 0.2)),
        avail = eave + rise - yb;
      const hh = clamp(avail - 0.75, 0.6, 1.2);
      if (avail < 1.25) return out;
      const halfAt = (avail - hh) / kk;
      if (halfAt > 1.5 && r[12] < 0.6)
        for (const s2 of [-1, 1])
          out.push(win(w / 2 + s2 * 0.85, yb, { w: 0.85, h: hh, cols: 2, rows: hh > 1 ? 3 : 2 }));
      else
        out.push(
          win(w / 2, yb, { w: Math.min(1.0, Math.max(0.6, halfAt * 1.6)), h: hh, cols: 2, rows: hh > 1 ? 3 : 2 }),
        );
    } else if (rise > 1.3 && r[12] < 0.5) out.push(win(w / 2, eave + 0.15, { w: 0.55, h: 0.5, cols: 2, rows: 1 }));
    return out;
  };
  const defaultOps = (Wl, gable, eave, rise) => {
    const w = Wl.w;
    if (P.kind === 'cottage') {
      const o = row(w, sill, { max: gable ? (w > 5.6 ? 2 : 1) : 4 }, [], gable ? 2.6 : 2.8 + r[13] * 1.2);
      if (gable) o.push(...upper(w, eave, rise, Wl.side));
      else if (P.floors >= 2) o.push(...row(w, upY, upO, [], 2.5 + r[13]));
      return o;
    }
    const o = [];
    if (w > 3 && (Wl.side.charCodeAt(0) + P.seed) % 3 !== 0)
      o.push(
        ...row(
          w,
          sill,
          {
            max: w > 7 ? 2 : 1,
            ...(P.kind === 'boathouse' && r[14] < 0.4 ? { w: 1.4, h: 0.6, cols: 3, rows: 1 } : {}),
          },
          [],
          4,
        ),
      );
    if (gable) o.push(...upper(w, eave, rise, Wl.side));
    return o;
  };
  const frontOps =
    (f, extra = {}) =>
    (w, I) => {
      const dx = clamp(w * f, 1.0, w - 1.0);
      const o = [door(dx, extra.door)];
      const block = [[dx - 0.5, dx + 0.5], ...(extra.block || [])];
      if (P.kind === 'cottage') {
        for (const [a, b] of [
          [0.3, dx - 0.6],
          [dx + 0.6, w - 0.3],
        ]) {
          const span = b - a,
            n = Math.floor((span + 0.6) / (P.win.w + 1.5));
          for (let i = 0; i < Math.min(n, 3); i++) {
            const x = a + (span * (i + 0.5)) / Math.min(n, 3);
            if (!(extra.block || []).some(([p, q]) => x + 0.8 > p && x - 0.8 < q)) o.push(win(x, sill));
          }
        }
        if (I.gable) o.push(...upper(w, I.eave, I.rise, I.W.side));
        else if (P.floors >= 2) o.push(...row(w, upY, upO, extra.block || [], 2.5 + r[13]));
      } else if (w > 4) o.push(...row(w, sill, { max: 2 }, block, 3));
      if (P.kind !== 'cottage' && I.gable && P.upperBy && P.upperBy[I.W.side])
        o.push(...upper(w, I.eave, I.rise, I.W.side));
      return o;
    };
  const addChimney = (B, a, b, c2, d2) => {
    if (!P.chim) return;
    const [x, z] = chimPos(a, b, c2, d2);
    const cw = P.chim === 'metal' ? 0.42 + 0.08 * r[18] : 0.5 + 0.12 * r[18];
    const cy = B.roof.ridgeY + (P.chimH ?? 0.5 + 0.3 * r[17]);
    chimney(g, x, z, y + B.eave, cy, {
      kind: P.chim,
      w: cw,
      d: cw + 0.15 * r[17],
      seed: sd(),
      roofY: B.roof.yAt,
      hood: P.chim === 'metal' ? r[19] < 0.7 : r[19] < 0.15,
      age: 0.4 + P.age * 0.5,
      ...(P.chimO || {}),
    });
    H.chimneys.push({ x, z, w: (P.chimO && P.chimO.w) || cw, y0: y + B.eave, y1: cy, kind: P.chim, roof: B.roof });
    if (P.ladder && lod < 2) roofLadder(B.roof, x + 0.7, b, d2);
    return [x, z];
  };
  const roofLadder = (roof, x, b, d2) => {
    const S = roof.slopes[roof.slopes.length - 1];
    if (!S) return;
    const u = S.side > 0 ? x - S.m[12] : S.m[12] - x;
    g.in(S.m, () => {
      g.use('metal', [0.04, 0.04, 0.04], 0.5);
      g.age = 0.5;
      const z = S.dep + 0.1;
      for (const s2 of [-0.2, 0.2]) g.bx(u + s2 - 0.015, 0.3, z, u + s2 + 0.015, S.h - 0.5, z + 0.05, { skip: 'z' });
      if (lod === 0)
        for (let v = 0.4; v < S.h - 0.5; v += 0.3)
          g.bx(u - 0.2, v, z + 0.03, u + 0.2, v + 0.03, z + 0.1, { skip: 'z' });
      g.bx(u - 0.6, S.h - 0.55, z, u + 0.2, S.h - 0.3, z + 0.05, { skip: 'z' });
    });
  };
  const skylights = (roof) => {
    if (!P.skylight) return;
    const S = roof.slopes[0];
    if (!S || S.w < 5) return;
    g.in(S.m, () => {
      for (const f of [0.28, 0.72]) {
        const u = S.w * f,
          v = S.h * 0.45,
          z = S.dep + 0.05;
        g.use('metal', [0.08, 0.08, 0.09], 0.5);
        g.bx(u - 0.45, v - 0.6, -0.05, u + 0.45, v + 0.6, z, { skip: 'z' });
        glazing(g, u - 0.37, v - 0.52, u + 0.37, v + 0.52, z + 0.005, {
          cols: 1,
          rows: 1,
          room: 3,
          seed: 0.3 + f,
          recess: 0.02,
          sill: 1.2,
        });
      }
    });
  };
  const chimPos = (a, b, c2, d2) => {
    let f0 = P.chimAt ?? 0.35 + 0.3 * r[15];
    const busy = (f) => {
      const x = lerp(a, c2, f);
      return [-1, 0, 1].some(
        (o) =>
          E.joined(x + o, d2 + 0.8) ||
          E.joined(x + o, b - 0.8) ||
          E.joined(x + o, d2 - 0.5) ||
          E.joined(x + o, b + 0.5),
      );
    };
    if (P.chimAt == null && busy(f0))
      for (const f of [0.25, 0.75, 0.18, 0.82, 0.4, 0.6])
        if (!busy(f)) {
          f0 = f;
          break;
        }
    return [lerp(a, c2, f0), (b + d2) / 2 + (P.chimZ ?? (P.chimAt != null ? 0.15 : (r[16] - 0.5) * 0.8))];
  };
  const chimMark = (a, b, c2, d2) => {
    if (!P.chim || P.chim === 'pipe') return [];
    const [x, z] = chimPos(a, b, c2, d2);
    return [{ x, z, r: 0.35 }];
  };
  const deck = (a, b, c2, d2, top, o = {}) => {
    H.decks.push({ a, b, c2, d2, top, m: g.m });
    const gf = o.gf || ground;
    g.use('deck', o.col || (wx ? [0.125, 0.118, 0.11] : r[20] < 0.3 ? [0.2, 0.14, 0.09] : PAL.greyWood), 0.85);
    g.age = wx ? 0.95 : 0.45 + P.age * 0.5;
    deckBoards(g, a, b, c2, d2, top, makeRng(sd()), !!o.alongZ, 0.145, wx);
    g.use('wood', scale3(PAL.greyWood, wx ? 0.55 : 0.8), 0.85);
    g.bx(a, top - 0.2, d2 - 0.04, c2, top - 0.03, d2, { skip: 'Y' });
    g.bx(a, top - 0.2, b, a + 0.04, top - 0.03, d2, { skip: 'Y' });
    g.bx(c2 - 0.04, top - 0.2, b, c2, top - 0.03, d2, { skip: 'Y' });
    if (o.back) g.bx(a, top - 0.2, b, c2, top - 0.03, b + 0.04, { skip: 'Y' });
    const nx = Math.max(1, Math.round((c2 - a) / 2.2)),
      nz = Math.max(1, Math.round((d2 - b) / 2.2));
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= nz; j++) {
        if (lod === 2 && (i % nx || j % nz)) continue;
        const px = lerp(a + 0.1, c2 - 0.1, i / nx),
          pz = lerp(b + 0.1, d2 - 0.1, j / nz),
          gy = gf(px, pz);
        if (wx && top - gy > 0.3) {
          g.x1 = (i * 0.37 + j * 0.61) % 1;
          g.beam(
            [px + 0.03 * Math.sin(i * 7 + j), gy - 0.4, pz + 0.03 * Math.cos(i * 3 + j * 5)],
            [px, top - 0.15, pz],
            0.13,
            0.13,
            [0, 0, 1],
            { skip: 'xX' },
          );
        } else if (top - gy > 0.3)
          g.bx(px - 0.05, gy - 0.4, pz - 0.05, px + 0.05, top - 0.15, pz + 0.05, { skip: 'yY' });
      }
    if (lod === 0) {
      g.use('dark', [0.03, 0.025, 0.02]);
      faceN(
        g,
        [
          [a, top - 0.06, b],
          [c2, top - 0.06, b],
          [c2, top - 0.06, d2],
          [a, top - 0.06, d2],
        ],
        [0, 1, 0],
      );
    }
    if (!o.bare) g.anchor('deck', [(a + c2) / 2, top, (b + d2) / 2], [0, 0, 1], { w: c2 - a, d: d2 - b });
  };
  const leanto = (xa, xb, zf, dep, hHigh, o = {}) => {
    const gf = o.gf || ground,
      hLow = o.low ?? Math.min(hHigh - 0.2, Math.max(2.0, hHigh - dep * 0.4));
    H.leantos.push({ xa, xb, zf, dep, hHigh, hLow, m: g.m, o });
    const drop = hHigh - hLow;
    foundation(
      g,
      xa,
      zf,
      xb,
      zf + dep,
      y,
      gf,
      o.found ? foundO() : { kind: P.found === 'concrete' ? 'concrete' : 'piers', seed: sd() },
    );
    const wo = o.wall || {};
    for (const Wl of rectWalls(xa, zf, xb, zf + dep, y)) {
      if (Wl.side === 'N') continue;
      g.in(Wl.m, () => {
        if (Wl.side === 'S')
          W({
            w: Wl.w,
            h: hLow,
            openings: o.front
              ? o.front(Wl.w, hLow)
              : [door(Wl.w * 0.35, { h: Math.min(1.95, hLow - 0.2), style: 'plank', w: 0.85 })],
            ...wo,
          });
        else
          W({
            w: Wl.w,
            h: hLow,
            top:
              Wl.side === 'E'
                ? [
                    [0, hLow],
                    [Wl.w, hHigh],
                  ]
                : [
                    [0, hHigh],
                    [Wl.w, hLow],
                  ],
            openings: o.sideOps
              ? o.sideOps(Wl.w, hLow)
              : Wl.w > 1.8
                ? [win(Wl.w / 2, 1.0, { w: 0.7, h: 0.7, cols: 2, rows: 2 })]
                : [],
            corners: Wl.side === 'E' ? [true, false] : [false, true],
            ...wo,
          });
      });
    }
    shedRoof(g, xa, zf, xb, zf + dep, y + hHigh, y + hLow, {
      ...roofO,
      ...(o.roof || {}),
      over: 0.25,
      back: 0,
      overG: 0.2,
      seed: sd(),
      sag: 0,
    });
    return drop;
  };
  const porch = (xa, xb, zf, dep, o = {}) => {
    const gf = o.gf || ground,
      top = y - 0.03;
    H.porches.push({ xa, xb, zf, dep, top, m: g.m, o });
    deck(xa, zf, xb, zf + dep, top, { gf, col: o.deckCol });
    const under = P.eave - P.over * tanP - 0.16 + 0.0;
    const hHigh = Math.min(o.high ?? under, 2.9),
      hLow = o.low ?? Math.min(hHigh - 0.12, Math.max(Math.min(2.05, hHigh - 0.12), hHigh - dep * 0.25));
    const white = o.white ?? r[21] < 0.7,
      pc = o.post || (trim && white ? P.trimCol : P.wallCol),
      pm = trim && white ? 'trim' : P.wallMat;
    const n = Math.max(1, Math.round((xb - xa) / 2.4));
    g.use(pm, pc, 0.6);
    g.age = P.age;
    for (let i = 0; i <= n; i++) {
      const px = lerp(xa + 0.08, xb - 0.08, i / n);
      g.x1 = (i * 0.37) % 1;
      g.bx(px - 0.05, top, zf + dep - 0.13, px + 0.05, y + hLow, zf + dep - 0.03, { skip: 'yY' });
    }
    g.bx(xa, y + hLow - 0.15, zf + dep - 0.12, xb, y + hLow, zf + dep - 0.04);
    const gap = o.gap ?? (xa + xb) / 2;
    if (o.rail !== false) {
      const zz = zf + dep - 0.08;
      railing(g, [xa + 0.08, top, zf + 0.05], [xa + 0.08, top, zz], 0.85);
      railing(g, [xb - 0.08, top, zf + 0.05], [xb - 0.08, top, zz], 0.85);
      if (gap - 0.6 - xa > 0.4) railing(g, [xa + 0.08, top, zz], [gap - 0.6, top, zz], 0.85);
      if (xb - gap - 0.6 > 0.4) railing(g, [gap + 0.6, top, zz], [xb - 0.08, top, zz], 0.85);
    }
    shedRoof(g, xa, zf, xb, zf + dep, y + hHigh, y + hLow, {
      ...roofO,
      ...(r[22] < 0.4 ? { kind: 'seam', col: [0.05, 0.05, 0.05], age: 0.4 } : {}),
      ...(o.roof || {}),
      over: 0.2,
      back: 0,
      overG: 0.15,
      seed: sd(),
      sag: 0,
      thick: 0.06,
    });
    const ga = (u, v) => gf(u, zf + dep + v);
    if (top - ga(gap, 0.8) > 0.15)
      g.in(T(0, 0, zf + dep - 0.3), () =>
        steps(g, gap, top - 0.17, 1.2, (u, v) => gf(u, zf + dep - 0.3 + v), { landing: 0.58, seed: sd() }),
      );
  };
  const f = P.form;
  Object.assign(H, {
    x0,
    x1,
    z0,
    z1,
    y,
    hi,
    lo,
    hang,
    F,
    wx,
    trim,
    wallTrim,
    winTrim,
    barge,
    roofO,
    wallO,
    rough,
    fKind,
    sill,
    tanP,
    form: f,
    W,
    win,
    door,
    deck,
    leanto,
    porch,
    foundO,
    entrance,
    clear,
    roofLadder,
  });
  if (P.kind === 'boathouse') return boathouse();
  if (f === 'mono') {
    const hLow = P.eave,
      hHigh = hLow + (P.real ? P.rise : D * 0.25);
    const tq = P.monoTurn || 0,
      an = (tq * Math.PI) / 2,
      hx = tq % 2 ? D / 2 : L / 2,
      hz = tq % 2 ? L / 2 : D / 2;
    const M = RY(an),
      gf = (u, v) => {
        const p = xf(M, [u, 0, v]);
        return ground(p[0], p[2]);
      };
    g.in(M, () => {
      foundation(g, -hx, -hz, hx, hz, y, gf, foundO());
      const dside = P.monoDoor || 'S';
      for (const Wl of rectWalls(-hx, -hz, hx, hz, y))
        g.in(Wl.m, () => {
          const dr =
            Wl.side === dside
              ? [
                  door(Wl.w * (P.doorAt ?? 0.3 + 0.4 * r[2]), {
                    h: Math.min(1.95, hLow - 0.2),
                    w: Math.min(0.9, Wl.w - 0.6),
                  }),
                ]
              : [];
          if (Wl.side === 'S') W({ w: Wl.w, h: hLow, openings: dr });
          else if (Wl.side === 'N') W({ w: Wl.w, h: hHigh, openings: dr });
          else
            W({
              w: Wl.w,
              h: hLow,
              top:
                Wl.side === 'E'
                  ? [
                      [0, hLow],
                      [Wl.w, hHigh],
                    ]
                  : [
                      [0, hHigh],
                      [Wl.w, hLow],
                    ],
              openings: dr.length ? dr : Wl.w > 2.4 && r[3] < 0.6 ? [win(Wl.w / 2, 1.1, { w: 0.6, h: 0.5 })] : [],
            });
        });
      shedRoof(g, -hx, -hz, hx, hz, y + hHigh, y + hLow, { ...roofO, seed: sd() });
    });
    return;
  }
  if (f === 'cross' || f === 'ell') {
    const proj = clamp(D * (0.32 + 0.12 * r[2]), 1.8, 4.5),
      zm = z1 - proj,
      Dm = zm - z0;
    const ww = clamp(Math.min(L * (0.36 + 0.1 * r[3]), Dm * 0.95), 3, 6.5);
    const wx =
      f === 'ell'
        ? P.side > 0
          ? x1 - ww / 2
          : x0 + ww / 2
        : lerp(x0 + ww / 2 + 1.2, x1 - ww / 2 - 1.2, 0.3 + 0.4 * r[4]);
    const wa = wx - ww / 2,
      wb = wx + ww / 2;
    const rise = (Dm / 2) * tanP,
      wrise = Math.min((ww / 2) * tanP, rise - 0.15),
      wk = wrise / (ww / 2),
      mk = rise / (Dm / 2);
    const doorLeft = wa - x0 > x1 - wb;
    const dpos = doorLeft ? Math.max(1.0, wa - x0 - 1.3) : Math.min(L - 1.0, wb - x0 + 1.3);
    const B = body(x0, z0, x1, zm, {
      rise,
      roof: { marks: chimMark(x0, z0, x1, zm) },
      walls: { S: (w, I) => frontOps(dpos / w, { block: [[wa - x0 - 0.1, wb - x0 + 0.1]] })(w, I) },
    });
    const M = chain(T(wx, 0, zm), RY(-Math.PI / 2));
    const gf = (u, v) => ground(wx - v, zm + u);
    g.in(M, () => {
      foundation(g, -0.1, -ww / 2, proj, ww / 2, y, gf, { kind: P.found, seed: sd(), age: 0.5 + P.age * 0.4 });
      for (const Wl of rectWalls(0, -ww / 2, proj, ww / 2, y)) {
        if (Wl.side === 'W') continue;
        g.in(Wl.m, () => {
          if (Wl.side === 'E')
            W({
              w: Wl.w,
              h: P.eave,
              top: [
                [0, P.eave],
                [Wl.w / 2, P.eave + wrise],
                [Wl.w, P.eave],
              ],
              openings: defaultOps(Wl, true, P.eave, wrise),
              eave: P.overG,
              skirt: !!(P.skirt && wallTrim),
            });
          else
            W({
              w: Wl.w,
              h: P.eave,
              openings: proj > 2.4 ? [win(Wl.w / 2, sill, { w: Math.min(P.win.w, 1.0), cols: 2 })] : [],
              corners: Wl.side === 'S' ? [false, true] : [true, false],
              skirt: !!(P.skirt && wallTrim),
            });
        });
      }
      const th = 0.1,
        lift = th * Math.hypot(1, wk),
        over = P.over,
        og = P.overG;
      const mlift = th * Math.hypot(1, mk);
      const run = ww / 2 + over,
        Ls = run * Math.hypot(1, wk),
        back = (wrise + over * wk) / mk + 0.3;
      const yE = y + P.eave - over * wk + lift;
      for (const s2 of [1, -1]) {
        const uAt = (v) => {
          const hy = -over * wk + lift + (v / Math.hypot(1, wk)) * wk;
          return -(hy - mlift) / mk;
        };
        const u0 = -back,
          u1 = proj + og,
          len = u1 - u0;
        const a = s2 > 0 ? [u0, yE, run] : [u1, yE, -run],
          b = s2 > 0 ? [u1, yE, run] : [u0, yE, -run];
        const m = slopeFrame(a, b, [0, wk, -s2]);
        const X = (u) => (s2 > 0 ? u - u0 : u1 - u);
        const ua = Math.max(uAt(0), u0),
          ub = Math.max(uAt(Ls), u0);
        const clip =
          s2 > 0
            ? [
                [X(ua), 0],
                [X(u1), 0],
                [X(u1), Ls],
                [X(ub), Ls],
              ]
            : [
                [X(u1), 0],
                [X(ua), 0],
                [X(ub), Ls],
                [X(u1), Ls],
              ];
        g.in(m, () => {
          const rr = slope(g, { ...roofO, w: len, h: Ls, clip, seed: sd(), thick: th, edge: false, sag: 0 });
          g.use(barge.mat, barge.col, 0.55);
          g.age = P.age;
          const xe = X(u1),
            sg = s2 > 0 ? 1 : -1,
            top = rr.dep + 0.03;
          g.bx(xe, -0.03, top - barge.w, xe + sg * 0.03, Ls + 0.02, top, { grain: 1 });
          g.bx(Math.min(X(u1), X(ua)), -0.025, -th - 0.06, Math.max(X(u1), X(ua)), 0.005, 0, { grain: 0 });
        });
      }
      const yR = y + P.eave + wrise + lift,
        ub = -(wrise + lift - mlift) / mk;
      const rc = P.roofCol || (P.roofKind === 'tile' ? PAL.clay : PAL.zinc);
      if (P.roofKind === 'tile') {
        g.use('tile', rc, 0.8);
        g.age = P.roofAge;
        g.in(chain(T(ub, yR - 0.03, 0), RZ(-Math.PI / 2)), () =>
          g.lathe(
            [
              [0.13, 0],
              [0.13, proj + og - ub],
            ],
            lod ? 4 : 6,
            null,
            Math.PI * 0.5 - 0.3,
            Math.PI * 1.5 + 0.3,
          ),
        );
      } else {
        g.use(P.roofKind === 'felt' ? 'felt' : 'metal', rc, 0.45, P.roofCol || P.roofKind === 'felt' ? 0 : 1);
        for (const s2 of [1, -1])
          faceN(
            g,
            [
              [ub, yR + 0.05, 0],
              [proj + og, yR + 0.05, 0],
              [proj + og, yR + 0.04 - 0.16 * wk, s2 * 0.16],
              [ub, yR + 0.04 - 0.16 * wk, s2 * 0.16],
            ],
            norm([0, 1, s2 * wk]),
          );
      }
    });
    const fa = doorLeft ? x0 : wb,
      fb = doorLeft ? wa : x1;
    if (fb - fa > 2.5 && r[5] < 0.6) {
      deck(fa, zm, fb, zm + Math.min(proj, 3), y - 0.03);
      const dz = zm + Math.min(proj, 3),
        gx = x0 + dpos;
      if (y - ground(gx, dz + 0.8) > 0.2)
        g.in(T(0, 0, dz - 0.3), () =>
          steps(g, gx, y - 0.2, 1.3, (u, v) => ground(u, dz - 0.3 + v), { landing: 0.58, seed: sd() }),
        );
      if (r[6] < 0.5 && lod < 2) {
        g.use('trim', trim ? P.trimCol : P.wallCol, 0.6);
        const ex = doorLeft ? fa + 0.06 : fb - 0.06;
        railing(g, [ex, y, zm + 0.05], [ex, y, dz - 0.06], 0.85);
      }
    } else entrance(B.walls.S.m, dpos);
    const cx = doorLeft ? [x0, wa + 1] : [wb - 1, x1];
    addChimney(B, x0 + (cx[0] - x0) * 0.5, z0, x1 - (x1 - cx[1]) * 0.5, zm);
    return;
  }
  let form = f;
  const gableDoor = P.doorEnd ? true : P.kind === 'shed' && !P.barn && !P.wing ? r[2] < 0.5 : false;
  let df = P.doorAt ?? (P.kind === 'shed' ? 0.5 : r[3] < 0.5 ? 0.5 : 0.28 + 0.44 * (r[3] > 0.75 ? 1 : 0));
  let a = x0,
    b = z0,
    c2 = x1,
    d2 = z1;
  const j0 = P.join0,
    j1 = P.join1;
  if (j0) a -= j0.wall;
  if (j1) c2 += j1.wall;
  let ext = null;
  if (form === 'leanto') {
    const dep = 1.8 + r[4] * 0.8;
    const endSide = r[5] < 0.6 ? P.side : 0;
    if (
      endSide &&
      clear(endSide > 0 ? x1 + 0.5 : x0 - dep - 0.3, z0, endSide > 0 ? x1 + dep + 0.3 : x0 - 0.5, z1) &&
      !gableDoor
    )
      ext = { end: endSide, dep };
    else if (clear(x0, z0 - dep - 0.3, x1, z0 - 0.5)) ext = { end: 0, dep };
    else form = 'simple';
  }
  if (
    (form === 'porch' || form === 'veranda' || form === 'deck') &&
    !P.porch &&
    !P.force &&
    !P.deckO &&
    !clear(x0 + L * df - 2, z1 + 0.5, x0 + L * df + 2, z1 + 3.2)
  )
    form = 'simple';
  if ((form === 'porch' || form === 'veranda') && !P.porch && !P.force && P.eave < 2.45) form = 'deck';
  if (!gableDoor && E.joined(x0 + L * df, z1 + 0.6)) {
    for (const t of [0.2, 0.8, 0.35, 0.65, 0.12, 0.88])
      if (
        !E.joined(x0 + L * t, z1 + 0.6) &&
        !E.joined(x0 + L * t + 0.8, z1 + 0.6) &&
        !E.joined(x0 + L * t - 0.8, z1 + 0.6)
      ) {
        df = t;
        break;
      }
  }
  const walls = {};
  const shedDoor = P.barn
    ? { kind: 'gate', w: 2.6, h: Math.min(2.7, P.eave - 0.3), col: [0.07, 0.055, 0.045], mat: 'wood' }
    : P.kind === 'shed' && L > 4.5 && r[6] < 0.35
      ? {
          kind: 'gate',
          w: Math.min(1.6, D - 1.2),
          h: Math.min(2.0, P.eave - 0.25),
          col: scale3(P.wallCol, 0.85),
          mat: P.wallMat,
          style: 'plank',
        }
      : {};
  const endName = P.doorEnd || (r[23] < 0.5 ? 'E' : 'W');
  if (P.wing) {
  } else if (gableDoor) walls[endName] = frontOps(0.5, { door: shedDoor });
  else walls.S = frontOps(df, { door: shedDoor });
  if (P.barn) {
    walls.N = (w) => row(w, 1.4, { max: 3, w: 0.9, h: 0.6 }, [], 4);
  }
  if (P.ops)
    for (const k2 in P.ops) {
      const list = P.ops[k2];
      walls[k2] = (w, I) => opsOf(list, w).concat(I.gable && !P.noUpper ? upper(w, I.eave, I.rise, k2) : []);
    }
  let extSpan = null;
  if (ext && ext.end) walls[ext.end > 0 ? 'E' : 'W'] = (w, I) => upper(w, I.eave, I.rise);
  if (ext && !ext.end) {
    const len = Math.min(L - 0.6, 3 + r[8] * 3);
    extSpan = [0.3 + (L - 0.6 - len) * r[9], 0];
    extSpan[1] = extSpan[0] + len;
    walls.N = (w, I) => row(w, sill, { max: 3 }, [extSpan]);
  }
  if (form === 'frontespis')
    walls.S = (w, I) => frontOps(0.5)(w, I).filter((o) => o.y < 2 || Math.abs(o.x - w / 2) > 2.2);
  const roofX = { marks: chimMark(a, b, c2, d2) };
  if (j0) {
    roofX.ext0 = j0.roof - j0.wall;
    roofX.noBarge0 = true;
    walls.W = false;
  }
  if (j1) {
    roofX.ext1 = j1.roof - j1.wall;
    roofX.noBarge1 = true;
    walls.E = false;
  }
  const ev = f === 'endveranda' ? P.evD || 1.5 : 0;
  if (ev) {
    c2 -= ev;
    roofX.ext1 = ev + P.overG;
    if (!(P.evO && P.ops && P.ops.E))
      walls.E = (w, I) => [door(w * 0.35, { style: 'glazed' }), win(w * 0.72, sill, { w: 0.9 })];
  }
  const B = body(a, b, c2, d2, { walls, roof: roofX });
  Object.assign(H, { B, form, doorSide: gableDoor ? endName : 'S' });
  addChimney(B, a, b, c2, d2);
  skylights(B.roof);
  if (P.vent && lod < 2) {
    const S = B.roof.slopes[0];
    g.in(S.m, () => {
      g.use('metal', [0.05, 0.04, 0.04], 0.6);
      const u = S.w * P.vent[0],
        v = S.h * P.vent[1];
      g.bx(u - 0.12, v - 0.15, 0, u + 0.12, v + 0.15, 0.4, { skip: 'z' });
    });
  }
  if (P.extra)
    P.extra(g, { P, B, a, b, c2, d2, y, ground, roofO, W, win, door, deck, leanto, porch, trim, foundO, sd, lod });
  additions(B);
  if (P.wing || P.noSteps) return;
  if (ev && P.evO) {
    const Q = P.evO,
      top = y - 0.03,
      ex = c2 + ev,
      bh = Q.bal ?? 0.85,
      pc = Q.post || scale3(P.wallCol, 0.9);
    deck(c2, b, ex, d2, top);
    g.use(Q.post ? 'trim' : P.wallMat, pc, 0.8);
    g.age = P.age;
    for (const z of [b + 0.06, d2 - 0.06])
      g.bx(ex - 0.11, top, z - 0.05, ex - 0.01, y + P.eave + 0.02, z + 0.05, { skip: 'yY' });
    g.use(P.wallMat, scale3(P.wallCol, 0.9), 0.8);
    for (const z of [b + 0.05, d2 - 0.05]) g.bx(c2, y + P.eave - 0.14, z - 0.05, ex, y + P.eave, z + 0.05);
    g.use(P.wallMat, Q.balCol || P.wallCol, 0.9);
    const e2 = d2 - D * (Q.span ?? 0.6);
    g.bx(c2, top, d2 - 0.06, ex - 0.05, top + bh, d2 - 0.02, { grain: 1 });
    g.bx(c2, top, b + 0.02, ex - 0.05, top + bh, b + 0.06, { grain: 1 });
    g.bx(ex - 0.09, top, e2, ex - 0.05, top + bh, d2, { grain: 1 });
    g.use(P.wallMat, scale3(Q.balCol || P.wallCol, 0.8), 0.8);
    g.bx(c2, top + bh, d2 - 0.1, ex, top + bh + 0.04, d2 + 0.02);
    g.bx(c2, top + bh, b - 0.02, ex, top + bh + 0.04, b + 0.1);
    g.bx(ex - 0.13, top + bh, e2, ex - 0.01, top + bh + 0.04, d2);
    g.use('wood', [0.1, 0.07, 0.05]);
    g.ao = 0.5;
    faceN(
      g,
      [
        [c2, y + P.eave - 0.02, b],
        [ex, y + P.eave - 0.02, b],
        [ex, y + P.eave - 0.02, d2],
        [c2, y + P.eave - 0.02, d2],
      ],
      [0, -1, 0],
    );
    g.ao = 1;
    return;
  }
  if (ev) {
    const top = y - 0.03,
      ex = c2 + ev;
    deck(c2, b, ex, d2, top);
    g.use('trim', P.trimCol, 0.6);
    g.age = P.age;
    for (const z of [b + 0.06, d2 - 0.06])
      g.bx(ex - 0.12, top, z - 0.05, ex - 0.02, y + P.eave, z + 0.05, { skip: 'yY' });
    for (const z of [b + 0.05, d2 - 0.05]) g.bx(c2, y + P.eave - 0.16, z - 0.05, ex, y + P.eave, z + 0.05);
    g.bx(ex - 0.12, y + P.eave - 0.16, b, ex - 0.02, y + P.eave, d2);
    g.use(P.wallMat, P.wallCol, 0.9);
    g.bx(c2, top, d2 - 0.06, ex - 0.05, top + 0.8, d2 - 0.02, { grain: 1 });
    g.bx(c2, top, b + 0.02, ex - 0.05, top + 0.8, b + 0.06, { grain: 1 });
    g.bx(ex - 0.09, top, b, ex - 0.05, top + 0.8, b + D * 0.55, { grain: 1 });
    g.use('trim', P.trimCol, 0.6);
    g.bx(c2, top + 0.8, d2 - 0.1, ex, top + 0.84, d2 + 0.02);
    g.bx(c2, top + 0.8, b - 0.02, ex, top + 0.84, b + 0.1);
    g.bx(ex - 0.13, top + 0.8, b, ex - 0.01, top + 0.84, b + D * 0.55);
    g.use('wood', [0.16, 0.12, 0.09]);
    g.ao = 0.6;
    faceN(
      g,
      [
        [c2, y + P.eave - 0.02, b],
        [ex, y + P.eave - 0.02, b],
        [ex, y + P.eave - 0.02, d2],
        [c2, y + P.eave - 0.02, d2],
      ],
      [0, -1, 0],
    );
    g.ao = 1;
    entrance(wallFrame([ex, d2], [ex, b], y), D * 0.22, { w: 1.1, landing: 0.3 });
    return;
  }
  const dW = gableDoor ? B.walls[endName] : B.walls.S;
  const dx = clamp(dW.w * (gableDoor || form === 'frontespis' ? 0.5 : df), 1.0, dW.w - 1.0);
  if (ext) {
    const hH = Math.max(Math.min(P.eave - 0.2, 3.0), Math.min(P.eave, 2.5));
    const alt = r[7] < 0.4 ? { kind: 'felt', col: PAL.felt, age: 0.6 } : {};
    if (ext.end) {
      const ex = ext.end > 0 ? c2 : a,
        span = (d2 - b) * (0.6 + 0.35 * r[8]);
      const M = chain(T(ex, 0, (b + d2) / 2), RY((ext.end * Math.PI) / 2));
      const gf = (u, v) => {
        const p = xf(M, [u, 0, v]);
        return ground(p[0], p[2]);
      };
      g.in(M, () => leanto(-span / 2, span / 2, 0, ext.dep, hH, { gf, roof: alt }));
    } else {
      const M = chain(T(0, 0, b), RY(Math.PI)),
        gf = (u, v) => ground(-u, b - v);
      g.in(M, () => leanto(extSpan[0] - x1, extSpan[1] - x1, 0, ext.dep, hH, { gf, roof: alt }));
    }
  }
  const X = a + dx;
  if (form === 'porch') {
    const Q = P.porchO || {};
    const wide = P.porch ? P.porch.w > 3 : r[4] < 0.4,
      pw = Q.w ?? (P.porch ? Math.min(P.porch.w, L) : wide ? Math.min(c2 - a, 4 + r[5] * 3) : 2.2 + r[5] * 0.6);
    const pa = clamp(Q.at != null ? a + L * Q.at - pw / 2 : X - pw / 2, a, Math.max(a, c2 - pw)),
      dep = Q.d ?? (P.porch ? P.porch.d + 0.3 : 1.6 + 0.6 * r[7]);
    if (Q.gable ?? (!wide && r[6] < 0.55)) gablePorch(X, d2, pw, dep, Q);
    else porch(pa, pa + pw, d2, dep, { gap: X, ...Q });
  } else if (form === 'veranda') {
    const vw = Math.min(c2 - a - 0.4, 2.6 + r[4] * 1.6),
      va = clamp(X - vw / 2, a + 0.2, c2 - 0.2 - vw),
      dep = 2.0 + 0.6 * r[5];
    const glz = (w, h, withDoor) => {
      const n = Math.max(2, Math.round(w / 0.75)),
        p = (w - 0.3) / n,
        o = [],
        di = withDoor ? Math.floor(n / 2) : -1;
      for (let i = 0; i < n; i++) {
        const x = 0.15 + p * (i + 0.5);
        if (i === di) o.push(door(x, { w: Math.min(0.9, p * 1.6), h: h - 0.15, style: 'glazed', casing: 0.06 }));
        else if (di >= 0 && Math.abs(i - di) === 1 && p < 0.8 && i === di + 1) continue;
        else
          o.push(
            win(x, 0.85, {
              w: p - 0.12,
              h: h - 1.1,
              cols: 2,
              rows: 3,
              casing: 0.05,
              apron: false,
              cap: false,
              room: 1,
              depth: dep + 1,
            }),
          );
      }
      if (withDoor) return o.filter((q) => q.kind === 'door' || Math.abs(q.x - o[di].x) > 0.5 + q.w / 2);
      return o;
    };
    const vc = r[6] < 0.5 ? { mat: 'trim', col: P.trimCol, style: 'batten' } : {};
    leanto(va, va + vw, d2, dep, Math.max(Math.min(P.eave - 0.1, 3.1), 2.5), {
      front: (w, h) => glz(w, h, true),
      sideOps: (w, h) => glz(w, h, false),
      wall: vc,
      roof: r[7] < 0.5 ? { kind: 'seam', col: [0.05, 0.05, 0.05], age: 0.4 } : {},
    });
    const n = Math.max(2, Math.round(vw / 0.75)),
      p = (vw - 0.3) / n;
    entrance(wallFrame([va, d2 + dep], [va + vw, d2 + dep], y), 0.15 + p * (Math.floor(n / 2) + 0.5));
  } else if (form === 'deck') {
    const Q = P.deckO || {};
    const dw = Math.min(c2 - a, Q.w ?? 3.5 + r[4] * 4),
      da = clamp(Q.at != null ? a + L * Q.at - dw / 2 : X - dw * (0.3 + 0.4 * r[5]), a, c2 - dw),
      dep = Q.d ?? 2.4 + r[6] * 1.2;
    deck(da, d2, da + dw, d2 + dep, y - 0.05);
    if (y - ground(X, d2 + dep + 0.8) > 0.2)
      g.in(T(0, 0, d2 + dep - 0.3), () =>
        steps(g, X, y - 0.22, 1.4, (u, v) => ground(u, d2 + dep - 0.3 + v), { landing: 0.58, seed: sd() }),
      );
    if (Q.rail ?? r[7] < 0.6) {
      g.use(r[8] < 0.5 ? 'wood' : 'trim', r[8] < 0.5 ? PAL.greyWood : P.trimCol, 0.7);
      g.age = 0.6;
      const t = y - 0.05,
        zz = d2 + dep - 0.06;
      railing(g, [da + 0.06, t, d2 + 0.05], [da + 0.06, t, zz], 0.85);
      railing(g, [da + dw - 0.06, t, d2 + 0.05], [da + dw - 0.06, t, zz], 0.85);
      if (X - 0.75 - da > 0.4) railing(g, [da + 0.06, t, zz], [X - 0.75, t, zz], 0.85);
      if (da + dw - X - 0.75 > 0.4) railing(g, [X + 0.75, t, zz], [da + dw - 0.06, t, zz], 0.85);
    }
  } else if (form === 'frontespis') {
    const fw = 2.8 + r[4] * 0.8,
      up = 1.3,
      fr = (fw / 2) * tanP,
      mk = B.roof.k;
    const top = y + B.eave + up;
    const M = chain(T(X, 0, d2), RY(-Math.PI / 2));
    g.in(wallFrame([X - fw / 2, d2], [X + fw / 2, d2], y + B.eave - 0.05), () =>
      W({
        w: fw,
        h: up + 0.05,
        top: [
          [0, up + 0.05],
          [fw / 2, up + 0.05 + fr],
          [fw, up + 0.05],
        ],
        openings: [win(fw / 2, 0.0, { w: 1.1, h: 1.25, cols: 2, rows: 3, sill: 0.8 })],
      }),
    );
    const back = (up + fr) / mk + 0.2;
    g.in(M, () => {
      for (const s2 of [1, -1])
        g.in(
          s2 > 0
            ? wallFrame([-back, fw / 2], [0, fw / 2], y + B.eave - 0.3)
            : wallFrame([0, -fw / 2], [-back, -fw / 2], y + B.eave - 0.3),
          () => W({ w: back, h: up + 0.3, corners: s2 > 0 ? [false, true] : [true, false] }),
        );
      gableRoof(g, -back, -fw / 2, 0, fw / 2, top, {
        ...roofO,
        rise: fr,
        ext0: 0,
        noBarge0: true,
        over: 0.25,
        seed: sd(),
        sag: 0,
        rafters: false,
      });
    });
    entrance(dW.m, dx, { landW: 2.0 });
  } else if (hang) {
    const q = xf(dW.m, [dx, 0, 0.5]);
    let dy = clamp(ground(q[0], q[2]) - y + 0.25, -hang, 0);
    if (F) {
      let best = 1e9;
      const q0 = xf(g.m, xf(dW.m, [dx, 0, 0]));
      for (const t of g.anchors) {
        if (t.kind !== 'door' && t.kind !== 'gate') continue;
        const d = Math.hypot(t.p[0] - q0[0], t.p[2] - q0[2]);
        if (d < best) {
          best = d;
          dy = t.p[1] - y - 0.02;
        }
      }
    }
    entrance(mul(dW.m, T(0, dy, 0)), dx, { landing: 0.5, w: 1.1 });
  } else entrance(dW.m, dx, P.kind === 'shed' ? { landing: 0.5, w: 1.1 } : {});
  function gablePorch(X, zf, pw, dep, Q = {}) {
    const top = y - 0.03,
      h = Q.h ?? Math.min(2.3, P.eave - 0.05),
      closed = Q.closed ?? r[8] < 0.4;
    const G0 = Q.gf || ground,
      M = chain(T(X, 0, zf), RY(-Math.PI / 2)),
      gf = (u, v) => G0(X - v, zf + u);
    const fr = Q.rise ?? Math.min((pw / 2) * Math.tan(0.6), Math.max(0.5, P.eave + P.rise - 0.3 - h));
    if (closed) {
      g.in(M, () => {
        foundation(g, -0.1, -pw / 2, dep, pw / 2, y, gf, Q.found ? foundO() : { kind: P.found, seed: sd() });
        for (const Wl of rectWalls(0, -pw / 2, dep, pw / 2, y)) {
          if (Wl.side === 'W') continue;
          g.in(Wl.m, () =>
            Wl.side === 'E'
              ? W({
                  w: Wl.w,
                  h,
                  top: [
                    [0, h],
                    [Wl.w / 2, h + fr],
                    [Wl.w, h],
                  ],
                  openings: Q.front
                    ? opsOf(Q.front, Wl.w)
                    : [door(Wl.w / 2, { h: Math.min(2.0, h - 0.2), ...(Q.door || {}) })],
                })
              : W({
                  w: Wl.w,
                  h,
                  openings: Q.sideOps
                    ? opsOf(Q.sideOps, Wl.w)
                    : [win(Wl.w / 2, 0.9, { w: 0.7, h: Math.min(0.95, h - 1.2), cols: 2, rows: 3, room: 1, depth: 2 })],
                  corners: Wl.side === 'S' ? [false, true] : [true, false],
                }),
          );
        }
      });
      const dr = Q.front ? Q.front.find((o) => o.kind === 'door' || o.kind === 'gate') : { x: 0.5 };
      if (dr) entrance(wallFrame([X - pw / 2, zf + dep], [X + pw / 2, zf + dep], y), pw * dr.x, Q.gf ? { gf: G0 } : {});
    } else {
      deck(X - pw / 2, zf, X + pw / 2, zf + dep, top, Q.gf ? { gf: G0 } : {});
      const pc = trim ? P.trimCol : P.wallCol;
      g.use(trim ? 'trim' : P.wallMat, pc, 0.6);
      g.age = P.age;
      for (const s2 of [-1, 1]) {
        const px = X + s2 * (pw / 2 - 0.08),
          pz = zf + dep - 0.08;
        g.bx(px - 0.055, top, pz - 0.055, px + 0.055, y + h, pz + 0.055, { skip: 'yY' });
        g.bx(px - 0.05, y + h - 0.14, zf, px + 0.05, y + h, pz);
        railing(g, [px, top, zf + 0.05], [px, top, pz], 0.85);
      }
      g.in(wallFrame([X - pw / 2, zf + dep - 0.05], [X + pw / 2, zf + dep - 0.05], y + h - 0.12), () => {
        W({
          w: pw,
          h: 0.12,
          top: [
            [0, 0.12],
            [pw / 2, 0.12 + fr],
            [pw, 0.12],
          ],
          trim: null,
          ragged: 0,
        });
        g.use('wood', [0.2, 0.15, 0.1]);
        g.poly(
          [
            [0, 0],
            [pw, 0],
            [pw, 0.12],
            [pw / 2, 0.12 + fr],
            [0, 0.12],
          ],
          -0.03,
          { back: true },
        );
      });
      if (top - G0(X, zf + dep + 0.8) > 0.15)
        g.in(T(0, 0, zf + dep - 0.3), () =>
          steps(g, X, top - 0.17, 1.3, (u, v) => G0(u, zf + dep - 0.3 + v), { landing: 0.58, seed: sd() }),
        );
    }
    const back = Q.back ?? Math.min(D / 2, Math.max(0.3, (h + fr - P.eave) / tanP + 0.2));
    g.in(M, () =>
      gableRoof(g, 0, -pw / 2, dep, pw / 2, y + h, {
        ...roofO,
        ...(Q.roof || {}),
        rise: fr,
        ext0: back,
        noBarge0: true,
        over: 0.2,
        overG: 0.25,
        seed: sd(),
        sag: 0,
        rafters: false,
        thick: 0.07,
      }),
    );
  }
  function boathouse() {
    const [sx, sz] = E.seaDir;
    const side = P.doorEnd || (Math.abs(sx) > Math.abs(sz) * 0.8 ? (sx > 0 ? 'E' : 'W') : sz > 0 ? 'S' : 'N');
    const onEnd = side === 'E' || side === 'W',
      span = onEnd ? D : L;
    const gw = P.gateW ?? clamp(span * 0.42, 1.6, 2.4),
      gh = P.gateH ?? Math.min(P.eave - 0.2, 2.2),
      depth = Math.min((onEnd ? L : D) - 0.6, 5);
    const dark = P.gateDark ?? r[3] > 0.55;
    const gate =
      (P.gateOpen ?? r[2] < 0.3)
        ? { x: span / 2, y: 0.02, w: gw, h: gh, kind: 'open', depth, casing: 0.08 }
        : {
            x: span / 2,
            y: 0.03,
            w: gw,
            h: gh,
            kind: 'gate',
            col: dark ? [0.045, 0.045, 0.047] : scale3(P.wallCol, 0.9),
            mat: dark ? 'trim' : P.wallMat,
            style: 'plank',
            plank: 0.16,
            brace: P.brace ?? r[5] < 0.5,
            open: r[4] < 0.25 ? [1.9, 0] : 0,
            depth,
            casing: 0.07,
            cap: false,
            ...(dark ? {} : { trim: { mat: P.wallMat, col: scale3(P.wallCol, 0.8), w: 0.07 } }),
            ...(P.gateO || {}),
          };
    const opp = { E: 'W', W: 'E', S: 'N', N: 'S' }[side];
    const walls = {
      [side]: (w, I) => [
        gate,
        ...(I.gable && I.rise > 1.5 && r[5] < 0.6
          ? [win(w / 2, I.eave + 0.1, { w: 0.6, h: 0.55, cols: 2, rows: 2 })]
          : []),
      ],
      [opp]: (w, I) => [door(w / 2, { style: 'plank' })],
    };
    if (P.ops) for (const k2 in P.ops) walls[k2] = (w) => opsOf(P.ops[k2], w);
    const B = P.shelter ? shelterBody(walls) : body(x0, z0, x1, z1, { walls });
    Object.assign(H, { B, doorSide: side, gate });
    additions(B);
    if (P.extra)
      P.extra(g, {
        P,
        B,
        a: x0,
        b: z0,
        c2: x1,
        d2: z1,
        y,
        hang,
        ground,
        roofO,
        W,
        win,
        door,
        deck,
        leanto,
        porch,
        trim,
        foundO,
        sd,
        lod,
      });
    if (P.chim) chimney(g, x0 + 1.5, 0.4, y + B.eave, B.roof.ridgeY + 0.6, { kind: 'pipe', seed: sd() });
    if (f === 'deck') {
      const Wl = B.walls[(P.deckO && P.deckO.side) || side],
        q = 1.5 + r[8];
      const M = mul(Wl.m, T(0, -y, 0)),
        gf = (u, v) => {
          const p = xf(M, [u, 0, v]);
          return ground(p[0], p[2]);
        };
      const p = xf(M, [Wl.w / 2, 0, q]),
        Q = P.deckO || {};
      const da = Q.w ? Wl.w / 2 - Q.w / 2 : -0.2,
        db = Q.w ? Wl.w / 2 + Q.w / 2 : Wl.w + 0.2;
      if (Q.force || E.free(p[0], p[2]))
        g.in(M, () =>
          deck(
            da,
            0,
            db,
            Q.d ?? q,
            y - 0.04 - (hang && !(F && F.keepDoors) ? clamp(y - gf(Wl.w / 2, 0.5) - 0.25, 0, hang) : 0),
            { gf, col: Q.col },
          ),
        );
    }
  }
  function opsOf(list, w) {
    return list.map((o) => {
      const x = o.x * w;
      return o.kind === 'door' || o.kind === 'gate' || o.kind === 'open'
        ? door(x, { ...o, x })
        : win(x, o.y ?? sill, { ...o, x });
    });
  }
  function additions(B) {
    for (const Q of P.adds || []) {
      const Wl = B.walls[Q.side || 'S'],
        M = mul(Wl.m, T(0, -y, 0));
      const gf = (u, v) => {
        const p = xf(M, [u, 0, v]);
        return ground(p[0], p[2]);
      };
      const X = Wl.w * (Q.at ?? 0.5),
        w = Q.w ?? 2.4,
        dep = Q.d ?? 1.8,
        end = Q.side === 'E' || Q.side === 'W';
      const list = (L2) => (L2 ? (ww) => opsOf(L2, ww) : undefined);
      if (Q.kind === 'steps') {
        entrance(Wl.m, X, { ...Q, kind: Q.mat });
        continue;
      }
      g.in(M, () => {
        if (Q.kind === 'porch') porch(X - w / 2, X + w / 2, 0, dep, { ...Q, gap: X + (Q.gap || 0), gf });
        else if (Q.kind === 'gable')
          gablePorch(X, 0, w, dep, { closed: true, found: true, ...(end ? { back: 0.05 } : {}), ...Q, gf });
        else if (Q.kind === 'leanto') {
          leanto(X - w / 2, X + w / 2, 0, dep, Q.h ?? Math.min(P.eave - 0.15, 2.6), {
            found: true,
            ...Q,
            gf,
            front: list(Q.front),
            sideOps: list(Q.sideOps),
          });
          const dr = (Q.front || [{ x: 0.35, kind: 'door' }]).find((o) => o.kind === 'door' || o.kind === 'gate');
          if (dr && Q.steps !== false)
            entrance(wallFrame([X - w / 2, dep], [X + w / 2, dep], y), w * dr.x, {
              gf,
              landing: 0.7,
              w: 1.2,
              kind: Q.stepKind,
            });
        } else if (Q.kind === 'deck') {
          const top = y - 0.05;
          deck(X - w / 2, 0, X + w / 2, dep, top, { gf, col: Q.col });
          if (Q.steps !== false && top - gf(X, dep + 0.8) > 0.2)
            g.in(T(0, 0, dep - 0.3), () =>
              steps(g, X + (Q.gap || 0), top - 0.17, 1.3, (u, v) => gf(u, dep - 0.3 + v), {
                landing: 0.58,
                seed: sd(),
              }),
            );
        } else if (Q.kind === 'dormer') {
          const k = B.roof.k,
            inset = Q.inset ?? 0.5,
            h = Q.h ?? 1.0,
            fr = Q.rise ?? w * 0.4,
            y0 = y + B.eave + inset * k,
            top = y0 + h;
          const back = Math.min(D / 2 - inset, (h + fr) / k + 0.2),
            Md = chain(T(X, 0, -inset), RY(-Math.PI / 2));
          g.in(wallFrame([X - w / 2, -inset], [X + w / 2, -inset], y0 - 0.1), () =>
            W({
              w,
              h: h + 0.1,
              top: [
                [0, h + 0.1],
                [w / 2, h + 0.1 + fr],
                [w, h + 0.1],
              ],
              openings: [
                win(w / 2, 0.25, {
                  w: Math.min(1.0, w - 0.7),
                  h: h - 0.3,
                  cols: 2,
                  rows: 2,
                  room: 1,
                  depth: 2,
                  ...(Q.win || {}),
                }),
              ],
            }),
          );
          g.in(Md, () => {
            for (const s2 of [1, -1])
              g.in(
                s2 > 0
                  ? wallFrame([-back, w / 2], [0, w / 2], y0 - 0.1)
                  : wallFrame([0, -w / 2], [-back, -w / 2], y0 - 0.1),
                () => W({ w: back, h: h + 0.1, corners: s2 > 0 ? [false, true] : [true, false] }),
              );
            gableRoof(g, -back, -w / 2, 0, w / 2, top, {
              ...roofO,
              ...(Q.roof || {}),
              rise: fr,
              ext0: 0,
              noBarge0: true,
              over: 0.15,
              overG: 0.2,
              seed: sd(),
              sag: 0,
              rafters: false,
              thick: 0.07,
            });
          });
        }
      });
    }
  }
  function shelterBody(walls) {
    const Q = P.shelter,
      k = tanP,
      hyp = Math.hypot(1, k),
      zr = Q.ridge ?? 0,
      yr = P.eave + P.rise;
    const hAt = (z) => yr - Math.abs(z - zr) * k,
      zw = z1 - Q.d,
      half = zr - z0;
    const ch = 0.34,
      pw = 0.21,
      fit = (run) => (Math.round((run * hyp) / ch) * ch) / hyp;
    const run1 = fit(z1 + P.over - zr),
      run0 = fit(z1 + P.over - zr - (Q.cut ?? Q.d));
    const xa = x0 - P.overG,
      xm = xa + Math.round((lerp(x0, x1, Q.from ?? 0.35) - xa) / pw) * pw,
      xb = xm + Math.round((x1 + P.overG - xm) / pw) * pw;
    const top = y + (Q.floor ?? -0.05),
      yLow = y + hAt(z1),
      hF = hAt(zw),
      hB = hAt(z0);
    const under = { mat: 'wood', col: [0.06, 0.048, 0.04] },
      dark = Q.wood || [0.07, 0.06, 0.052];
    const shape = (Wl, dn) => {
      const h0 = hAt(Wl.a[1]) + dn,
        h1 = hAt(Wl.b[1]) + dn;
      if (Wl.side === 'S')
        return {
          h: h0,
          eave: Q.d,
          ...(Q.inner
            ? { mat: 'wood', col: Q.inner, style: 'board', pitch: 0.2, batten: undefined, gain: 1, trim: null }
            : {}),
        };
      if (Wl.side === 'N') return { h: h0 };
      return {
        h: Math.min(h0, h1),
        top: [
          [0, h0],
          [Math.abs(Wl.a[1] - zr), yr + dn],
          [Wl.w, h1],
        ],
        ...(Wl.side === 'E' && reachE > 0.6 ? { corners: [false, true] } : {}),
      };
    };
    const footE = Q.apron ?? 1.95,
      reachE = Math.min(Q.d, (hF - footE - 0.12) / k);
    const B = body(x0, z0, x1, zw, {
      walls,
      eave: hB,
      rise: yr - hB,
      shape,
      roofFn: (ro) => {
        const o = { ...ro, rise: yr - hB, sag: 0, course: ch, pitch: pw, gutter: false, ext1: xb - x1 };
        const R2 = (a, c, extra) => gableRoof(g, a, z0, c, zr + half, y + hB, { ...o, ...extra });
        const A = R2(x0, x1, { skip: [true, false] });
        const i0 = g.ni,
          S2 = R2(x0, x1, {
            skip: [false, true],
            ridge: false,
            over: run1 - half,
            under,
            rafters: false,
            ...(Q.fascia ? { fascia: Q.fascia } : {}),
          });
        notch(g, i0, xm, zr + run0 + 0.04 / hyp);
        const S = S2.slopes[0];
        if (S && g.panels[S.id - 1]) g.panels[S.id - 1].notch = [xm - xa, (run1 - run0) * hyp];
        return { ...A, slopes: [...S2.slopes, ...A.slopes] };
      },
    });
    H.shelter = { x0, xm, x1, z0: zw, z1, top, yLow };
    H.porches.push({ xa: x0, xb: x1, zf: zw, dep: Q.d, top, m: g.m, o: { shelter: true } });
    const shade = (v0, deep) => {
      const V = g.v;
      for (let i = v0; i < g.nv; i++) {
        const q = i * VF,
          t = clamp((V[q + 2] - zw) / Q.d);
        V[q + 17] *= lerp(deep, 0.85, t * t);
      }
    };
    const sw = H.walls.find((w) => w.o.side === 'S');
    if (sw) {
      const V = g.v;
      for (let i = 0; i < g.nv; i++) if (V[i * VF + 18] === sw.id) V[i * VF + 17] *= Q.ao ?? 0.5;
    }
    {
      const fa = Q.fascia || roofO.fascia || barge,
        zc = zr + run0,
        yc = y + hAt(zc);
      g.use(fa.mat || 'trim', fa.col, 0.6);
      g.age = P.trimAge ?? P.age;
      g.bx(xa, yc - 0.07, zc - 0.03, xm, yc + 0.12, zc + 0.01, { grain: 0 });
    }
    let v0 = g.nv;
    deck(x0, zw, x1, z1, top, { col: Q.deckCol || [0.09, 0.083, 0.076], bare: true, alongZ: true });
    shade(v0, 0.55);
    if (Q.landing) {
      const [la, lb, lz] = Q.landing;
      deck(la, z1, lb, lz, top, { col: Q.landCol || [0.16, 0.15, 0.138], alongZ: Q.landAlongZ ?? true });
    }
    const apron = (xe, reach, foot, sg) => {
      const len = Math.min(reach, (hF - foot - 0.12) / k);
      if (len < 0.6) return;
      const zf2 = zw + len,
        hh = hF - foot,
        hl = hh - len * k;
      const m = sg > 0 ? wallFrame([xe, zf2], [xe, zw], y + foot) : wallFrame([xe, zw], [xe, zf2], y + foot);
      const tp =
        sg > 0
          ? [
              [0, hl],
              [len, hh],
            ]
          : [
              [0, hh],
              [len, hl],
            ];
      g.in(m, () => {
        W({ w: len, h: Math.max(hl, 0.3), top: tp, trim: null, ragged: 0, eave: P.overG });
        g.use('wood', [0.05, 0.042, 0.036], 0.9);
        g.ao = 0.5;
        g.poly([[0, 0], [len, 0], tp[1], tp[0]], -0.03, { back: true, swap: true });
        g.bx(0, -0.02, -0.13, len, 0.14, -0.035, { grain: 0 });
        g.use(P.wallMat, scale3(P.wallCol, 0.85), 0.9);
        g.ao = 0.8;
        g.bx(0, -0.03, -0.05, len, 0.08, 0.04, { grain: 0 });
        if (sg > 0 && wallTrim) {
          g.ao = 1;
          g.use(wallTrim.mat, wallTrim.col, 0.55);
          g.age = wallTrim.age ?? P.age;
          g.bx(len - 0.03, top - (y + foot), -0.005, len + wallTrim.w, -0.03, 0.05, { skip: 'z' });
        }
      });
    };
    apron(x1, Q.d, footE, 1);
    apron(x0, Math.max(0, zr + run0 - P.over - zw), Q.apron ?? 2.25, -1);
    v0 = g.nv;
    const px0 = xm + 0.2,
      px1 = x1 - 0.08,
      pz = z1 - 0.1,
      yb = y + hAt(pz) - 0.1;
    g.use('wood', dark, 0.9);
    g.age = 0.9;
    g.bx(xm + 0.05, yb - 0.18, pz - 0.06, x1, yb, pz + 0.06, { grain: 0 });
    const n = Math.max(1, Math.round((px1 - px0) / (Q.bay || 2.6)));
    for (let i = 0; i <= n; i++) {
      const px = lerp(px0, px1, i / n);
      g.x1 = (i * 0.41 + 0.2) % 1;
      g.bx(px - 0.065, top, pz - 0.065, px + 0.065, yb - 0.1, pz + 0.065, { skip: 'yY' });
      if (lod < 2 && Q.braces)
        for (const s2 of [-1, 1])
          if ((s2 > 0 || i > 0) && (s2 < 0 || i < n))
            g.beam([px, yb - 0.7, pz], [px + s2 * 0.55, yb - 0.15, pz], 0.09, 0.07, [0, 0, 1]);
    }
    for (const px of reachE > Q.d - 0.2 ? [px0] : [px0, px1])
      g.bx(px - 0.05, yb - 0.16, zw, px + 0.05, yb - 0.02, pz, { grain: 2 });
    const zc = zr + run0 - 0.35;
    if (zc - zw > 0.4) {
      const yc = y + hAt(zc) - 0.08;
      g.bx(x0 + 0.05, yc - 0.16, zc - 0.06, xm + 0.1, yc, zc + 0.06, { grain: 0 });
      g.bx(x0 + 0.1, top, zc - 0.065, x0 + 0.23, yc - 0.1, zc + 0.065, { skip: 'yY' });
    }
    shade(v0, 0.5);
    if (lod < 2) {
      v0 = g.nv;
      const nr = Math.round(L / 0.9);
      for (let i = 0; i <= nr; i++) {
        const px = lerp(x0 + 0.06, x1 - 0.08, i / nr),
          ze = zr + (px < xm + 0.05 ? run0 : run1) - 0.06;
        g.x1 = (i * 0.37) % 1;
        g.beam([px, y + hF - 0.07, zw], [px, y + hAt(ze) - 0.07, ze], 0.14, 0.05, [1, 0, 0]);
      }
      shade(v0, 0.4);
    }
    {
      const za = zr + run0 - 0.05,
        zb = zr + run1;
      g.use(barge.mat, barge.col, 0.6);
      g.age = P.trimAge ?? P.age;
      g.beam([xm, y + hAt(za) + 0.07, za], [xm, y + hAt(zb) + 0.07, zb], 0.2, 0.04, [1, 0, 0]);
    }
    for (const [kind, u, v, yaw, o] of Q.store || [])
      g.anchor('store', [u, top, v], [Math.sin(yaw || 0), 0, Math.cos(yaw || 0)], { prop: kind, o: o || {} });
    return B;
  }
}

function footLine(T2, Wl, n) {
  return (u) => {
    const f = clamp(u / Wl.w) * n,
      i = Math.min(n - 1, Math.floor(f));
    return lerp(T2[i], T2[i + 1], f - i);
  };
}
