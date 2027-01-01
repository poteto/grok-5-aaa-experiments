//
//
//
//
import {
  D2R,
  add,
  mix,
  madd,
  mul,
  sub,
  dot,
  cross,
  len,
  norm,
  lerp,
  clamp,
  sstep,
  perp,
  m4,
  mul4,
  inv4,
  p4,
  fromQ,
  toQ,
  ap,
  apT,
} from './math.js';
import { GRIPS } from './poses.js';
import { objFrame } from './rig.js';
import {
  shotOf,
  cheapIn,
  energyOf,
  gripFor,
  names,
  handlesOf,
  throughFist,
  nearestOn,
  driveSpans,
  routeDrive,
  stillSpan,
  effortSpans,
  inSpans,
  takeUp,
  closureOf,
  PACE,
} from './shots.js';

//
export const ASTRO = {
  frame: { forward: '-y', up: '+z' },
  grip: [0, -0.088, -0.037], //
  upper: 0.3,
  fore: 0.275,
  cuff: 0.084,
  cuffRadius: 0.065, //
  fabric: [0.76, 0.755, 0.74], //
};
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
const toC = (v) => [v[0], v[2], -v[1]]; //
const val = (v, t) => (typeof v === 'function' ? v(t) : v);
const isV = (v) => v && v.length === 3 && Number.isFinite(v[0]);
const ROLLS = [-90, -45, 0, 45];
const MOVING = new WeakMap();
const moves = (K, T = NOW.duration || 7) => {
  if (typeof K?.p !== 'function') return false;
  let m = MOVING.get(K);
  if (m === undefined) {
    try {
      const a = Math.max(K.t0 ?? 0, 0),
        b = Math.max(a, Math.min(K.t1 ?? T, T));
      m = [0.5, 1].some((u) => len(sub(K.p(a), K.p(lerp(a, b, u)))) > 0.005);
    } catch {
      m = true;
    }
    MOVING.set(K, m);
  }
  return m;
};

//
const SQUARE = { cup: 0, thumb: [30, 40, 50, 30, 35, 0], thumbAt: { ang: 230, along: 0.045 }, thumbPrior: 3 };

function seatSpec(base, at, roll = 0, tilt = 0, pitch = 0) {
  const def = GRIPS[base] || GRIPS.rail,
    f = { ...(def.fit || {}) },
    spec = { base, at, tilt, pitch, roll, fixed: true, wrist: undefined, give: undefined };
  if (base === 'rail' && Math.abs(tilt) < 8) {
    spec.cup = SQUARE.cup;
    spec.thumb = SQUARE.thumb;
    f.thumbAt = SQUARE.thumbAt;
    f.thumbPrior = SQUARE.thumbPrior;
  }
  //
  const d = roll - (def.roll || 0);
  if (Array.isArray(f.wrap)) f.wrap = f.wrap.map((v) => v - d);
  else if (f.wrap != null) f.wrap -= d;
  if (f.thumbAt?.ang != null) f.thumbAt = { ...f.thumbAt, ang: f.thumbAt.ang - d };
  spec.fit = f;
  return spec;
}

/* 
                                                                                                             
                                                                                               
                                                                                                                    
 */
export const TOOL_SEAT = {
  at: [0, -0.088, -0.037],
  axis: [1, 0, 0],
  up: [0, 0, 1],
  forward: [0, -1, 0],
  matrix: m4(
    [
      [1, 0, 0],
      [0, 0, 1],
      [0, -1, 0],
    ],
    [0, -0.088, -0.037],
  ),
  handles: {
    round: { size: [0.037, 0.035], round: 0.017, length: 0.16 },
    flat: { size: [0.048, 0.034], round: 0.014, length: 0.16 },
  },
  body: { above: 0.125, radius: 0.036, from: -0.1, to: 0.16 }, //
};
/*                                                                                                                                */
export function toolGrip(o = {}) {
  if (o === true || !o) o = {};
  const shape = { ...(o.round === false ? TOOL_SEAT.handles.flat : TOOL_SEAT.handles.round) };
  if (o.size?.length === 2) {
    shape.size = [o.size[0], o.size[1]];
    shape.round = typeof o.round === 'number' ? o.round : Math.min(...shape.size) / 2;
  }
  const at = toC(o.at || TOOL_SEAT.at),
    tilt = o.tilt || 0;
  if (o.close)
    return {
      ...GRIPS.tool,
      base: 'tool',
      worn: true,
      shape,
      at,
      tilt,
      pitch: o.pitch || 0,
      roll: o.roll || 0,
      fixed: true,
      cup: 0,
      wrist: undefined,
      //
      give: {
        tilt: Math.max(0, 13 - tilt),
        move: [0, 0, -0.006],
        press: 0.002,
        ...(o.show ? { roll: (o.roll || 0) + o.show } : {}),
      },
      tuck: [0.08, 0.05, 0.003, 0.08],
      f: [
        [3, 30, 50, 35],
        [-1, 55, 60, 42],
        [2, 56, 60, 42],
        [5, 50, 60, 42],
      ],
      fit: {
        close: {
          press: 0.003,
          mcp: 55,
          pip: 68,
          dip: 48,
          curl: 1.8,
          wrap: 220,
          most: 230,
          mcpRange: [10, 90],
          pipRange: [30, 105],
          dipRange: [15, 80],
        },
        trigger: {
          ahead: 0.01,
          mcp: 38,
          pip: 58,
          dip: 38,
          wrap: 185,
          curl: 2.5,
          spread: [3, 0, 0, 0],
          mcpRange: [22, 80],
          pipRange: [40, 90],
          dipRange: [10, 70],
        },
        root: 1.5,
        thumbAt: { ang: 218 - (o.show || 0), along: 0.045 },
      },
    };
  return {
    ...GRIPS.tool,
    base: 'tool',
    worn: true,
    shape,
    at,
    tilt,
    pitch: o.pitch || 0,
    roll: o.roll || 0,
    fixed: true,
    cup: 0,
    wrist: undefined,
    //
    give: { tilt: Math.max(0, 10 - tilt), move: [0, 0, 0.003], press: 0.001 },
    f: [
      [2, 45, 55, 35],
      [-1, 58, 70, 42],
      [2, 60, 70, 42],
      [5, 62, 70, 42],
    ],
    fit: {
      ...GRIPS.tool.fit,
      weight: [0.8, 1, 1, 1],
      prior: [2.5, 1, 1, 1],
      wrap: [170, 205, 205, 205],
      thumbAt: { ang: 225, along: 0.04 },
    },
  };
}
/* 
                                                                                                                     
                                                                                                           
 */
export function fistGrip(d, { span = 0.056, slide = 0, show = 0 } = {}) {
  //
  span = Math.min(span, 0.056);
  const k = sstep(0.05, 0.09, span),
    half = clamp(span, 0.045, 0.08);
  return {
    ...d,
    thumb: [24, 52, 50, 35, 45, 0],
    tuck: [0.26, 0.14, 0.008, 0.2],
    give: {
      ...d.give,
      place: true,
      reach: 0.04,
      zs: [0.061, 0.079],
      free: 0.3,
      slide: +(lerp(0.006, 0.003, k) + slide).toFixed(4),
      roll: (d.roll || 0) + show,
    },
    fit: {
      ...d.fit,
      close: {
        press: 0.004,
        mcp: 70,
        pip: 90,
        dip: 60,
        curl: 2,
        reach: 3,
        hang: 2,
        wrap: 250,
        most: 255,
        spread: [-7, -2, 3, 9].map((v, i) => lerp(v, [-3, -1, 1.5, 5][i], k)),
      },
      thumbLimits: [
        [0, 50],
        [20, 68],
        [18, 75],
        [10, 65],
        [15, 70],
        [-35, 35],
      ],
      thumbPrior: 1.5,
      thumbKeep: { along: half - 0.02, far: 0.034 },
      thumbAt: { ang: 220 - show, along: 0.02, w: 0.12, aw: 0.2 },
    },
  };
}
/*                                    */
export function wornGrips(tool) {
  return {
    tool: toolGrip(tool),
    //
    push: {
      ...GRIPS.push,
      base: 'push',
      worn: true,
      at: [0, -0.022, 0.07],
      tilt: 0,
      roll: -6,
      fixed: true,
      wrist: undefined,
      give: { press: 0.002 },
    },
    //
    cushion: {
      ...GRIPS.cushion,
      base: 'cushion',
      worn: true,
      at: [0, -0.022, 0.07],
      tilt: 0,
      roll: -6,
      fixed: true,
      wrist: undefined,
      give: { move: [0, -0.007, 0], seat: false },
    },
  };
}
export const isWorn = (o) =>
  o.anchor === 'hand' && o.frame?.forward === ASTRO.frame.forward && o.frame?.up === ASTRO.frame.up;

/*                                                                                     */
export function rolledGrip(base, G, roll) {
  const d = G.def,
    f = { ...(d.fit || {}) },
    dr = roll - (d.roll || 0);
  if (Array.isArray(f.wrap)) f.wrap = f.wrap.map((v) => v - dr);
  else if (f.wrap != null) f.wrap -= dr;
  if (f.thumbAt?.ang != null) f.thumbAt = { ...f.thumbAt, ang: f.thumbAt.ang - dr };
  //
  if (f.close)
    return {
      ...d,
      base,
      at: Array.from((G.out || G.F).o),
      roll,
      fixed: true,
      fit: f,
      give: { ...(d.give?.place ? d.give : { place: true }), roll },
    };
  return {
    ...d,
    base,
    at: Array.from(G.F.o),
    roll,
    fixed: true,
    fit: f,
    give: { out: true, max: 0.008, in: 0.008, press: 0.002 },
  };
}

/*                                                                               */
export function astroGrips(base = 'rail', grip = ASTRO.grip, rolls = [0]) {
  const out = {},
    def = GRIPS[base] || GRIPS.rail;
  for (const r of rolls) out[`${base}@${r}`] = { ...def, ...seatSpec(base, toC(grip), r) };
  return out;
}

/* 
                                                                           
                                                                       
 */
export function astroInput(grip, spread = 0) {
  const S = grip && typeof grip === 'object' ? grip : null;
  const g = Math.max(0, (S ? S.curl : grip) ?? 0.3);
  let curl = g < 0.3 ? (0.35 * g) / 0.3 : 0.35,
    amt = clamp((g - 0.3) / 0.7);
  if (S?.kind) {
    amt = clamp(S.closure ?? amt);
    curl = Math.min(curl, lerp(0.35, 0.05, clamp(S.open || 0)));
  }
  return { curl, grip: amt, squeeze: clamp((g - 1) / 0.3), spread: spread * (1 - sstep(0.15, 1, amt)) };
}

/*                                                                                                   */
export const astroHand = (m) => ({
  q: toQ([norm([m[0], m[1], m[2]]), norm([m[4], m[5], m[6]]), norm([m[8], m[9], m[10]])]),
  wrist: [m[12], m[13], m[14]],
});

//
function hideStandIns(suit) {
  const soft = suit?.soft;
  if (!soft?.segs || soft.__bare || !soft.idx) return;
  const isGlove = (s) => {
    if (s.f || typeof s.finish !== 'function') return false;
    try {
      return ['glove', 'finger', 'tip', 'webGrey'].includes(s.finish(s.s1 ?? s.S[s.S.length - 1]));
    } catch {
      return false;
    }
  };
  const bare = soft.segs.filter(isGlove);
  if (!bare.length) return;
  soft.__bare = true;
  const keep = soft.segs.filter((s) => !bare.includes(s));
  const idx = new Set();
  for (const s of bare) for (let i = s.base; i < s.base + s.rows * s.W; i++) idx.add(i);
  const I = [];
  for (let t = 0; t < soft.idx.length; t += 3)
    if (!idx.has(soft.idx[t])) I.push(soft.idx[t], soft.idx[t + 1], soft.idx[t + 2]);
  soft.idx = Uint32Array.from(I);
  const sideOf = (s, pose) => {
    try {
      const st = s.prep?.({ ...pose, arm: pose.arm.map((a, i) => ({ ...a, grip: -7 - i, __i: i })) }) || {};
      if (st.A?.__i != null) return st.A.__i;
      if (st.H && st.H === pose.B.handR) return 1;
      if (st.H && st.H === pose.B.handL) return 0;
      return st.g === -8 ? 1 : 0;
    } catch {
      return 0;
    }
  };
  soft.run = function (pose, O) {
    for (const s of keep) this.pose(s, pose, O);
    for (const s of bare) {
      if (s.__side == null) s.__side = sideOf(s, pose);
      const p = pose.arm[s.__side].wr;
      for (let v = s.base * 3, e = (s.base + s.rows * s.W) * 3; v < e; v += 3) {
        O[v] = p[0];
        O[v + 1] = p[1];
        O[v + 2] = p[2];
      }
    }
  };
}

//
function sleeveOf(suit, fore, upper) {
  const s = suit?.soft?.segs?.find((q) => q.f === 'arm');
  if (!s?.radius) return null;
  const end = upper + fore - s.s1;
  if (!(end > 0.02 && end < 0.2)) return null;
  const r = Math.max(...s.radius(s.s1 - 0.004, 0, 0, 1).slice(0, 2));
  return { end, r };
}

let MAKE = null,
  CANON = (n) => n;
/*                                                                              */
export const NOW = { shot: null, energy: null, duration: null, route: null, cfg: {} };
const PROBE = {};
/* 
                                                                                                                    
                                                                                                              
                                                                                                                                                      
 */
export function astroSeat(side, k, extra = {}) {
  if (typeof side === 'object') {
    extra = k || {};
    k = side;
    side = k.side ?? k.hand ?? 'R';
  }
  const s = side === 0 || /^l/i.test(String(side)) ? 'L' : 'R';
  const g = (PROBE[s] ||= MAKE(s, {
    astro: false,
    frame: ASTRO.frame,
    anchor: 'hand',
    lod: 3,
    grips: { ...astroGrips('rail'), ...astroGrips('strap'), ...astroGrips('webbing'), ...astroGrips('tool') },
  }));
  const o = { ...k, ...extra };
  let base = gripFor(
    o.hold || o.kind || (typeof o.p === 'function' ? 'strap' : 'rail'),
    k,
    o.on,
    shotOf(o.shot),
    CANON,
    (n) => !!GRIPS[n],
    typeof o.p === 'function',
  );
  if (!GRIPS[base]) base = o.on ? 'strap' : 'rail';
  const free = o.free || !['rail', 'strap', 'webbing', 'tool'].includes(base);
  const t0 = o.t0 ?? 0,
    t1 = Math.min(o.t1 ?? t0 + 1, t0 + 10);
  const { name, ...rest } = o;
  const r = g.fitSeat({
    upper: ASTRO.upper,
    fore: ASTRO.fore,
    ...(free ? {} : { tilts: [0], pitches: [0], fit: false }),
    ...rest,
    name: extra.name,
    hold: free ? base : base + '@0',
    point: o.point || o.p,
    up: o.up || o.out,
    t0,
    t1: Math.max(t1, t0 + 0.05),
  });
  const q = (f) => (f.q ? f : Object.assign(f, { q: astroHand(f.matrix).q }));
  r.frames.forEach(q);
  const at = r.at;
  r.at = (t) => q(at(t));
  r.kind = base;
  r.seatAt = r.grip.origin;
  return r;
}

export const bindMaker = (f, canon) => {
  MAKE = f;
  if (canon) CANON = canon;
};

/* 
                                                                                                                 
                                                                                       
                                                                                                                     
                                                                                                            
                                                                                                                             
 */
export function wearGloves(body, o = {}) {
  if (typeof o === 'string') o = { id: o };
  if (!body) throw new Error('wearGloves: no body');
  if (!body.frame && !body.state && !body.matrix) {
    const all = body.crew || body,
      crew = {},
      movers = [];
    for (const [k, b] of Object.entries(all)) {
      if (!b || !(b.frame || b.matrix)) continue;
      crew[k] = wearGloves(b, { ...o, ...(o.each?.[k] || {}), id: (o.id ? o.id + '.' : '') + k, who: k });
      movers.push(...crew[k].movers);
    }
    return { movers, crew, add: (S) => addAll(S, movers) };
  }
  const make = MAKE;
  const id = o.id || o.who || 'astro',
    who = o.who || String(id).replace(/^.*\./, '')[0];
  const shot = o.shot || body.env?.shot || body.perf?.shot || NOW.shot;
  const SH = { ...(shotOf(shot) || {}), ...(o.act || {}) },
    T0 =
      o.duration ||
      (NOW.shot === shot && NOW.duration) ||
      body.env?.duration ||
      body.perf?.duration ||
      SH.duration ||
      5;
  const E0 = energyOf(o.energy, body.perf?.energy, body.env?.energy, NOW.energy);
  const st0 = body.state?.(0)?.P?.arm?.[0];
  const fore = o.fore ?? (st0?.el ? +len(sub(st0.wr, st0.el)).toFixed(4) : ASTRO.fore),
    upper = o.upper ?? (st0?.sh ? +len(sub(st0.el, st0.sh)).toFixed(4) : ASTRO.upper);
  const grip = o.grip || ASTRO.grip;
  if (o.hide !== false) hideStandIns(body.suit);
  const sl = sleeveOf(body.suit, fore, upper);
  const cuff = o.cuff ?? (sl ? +(sl.end - 0.002).toFixed(4) : 0.088),
    cuffRadius = o.cuffRadius ?? (sl ? +(sl.r + 0.004).toFixed(4) : 0.067);
  //
  const cheap = SH.all && o.glove?.cheap == null && !o.force ? false : (o.cheap ?? cheapIn(shot, who));
  const lod = o.lod ?? (!cheap && SH.lod != null && (!SH.near || SH.near.includes(who)) ? SH.lod : undefined);
  const toolO = SH.tool ? { close: true, ...(o.tool && typeof o.tool === 'object' ? o.tool : {}) } : o.tool;
  const holdOf = (t, side) =>
    typeof o.hold === 'function'
      ? o.hold(t, side)
      : o.hold && typeof o.hold === 'object' && !o.hold.from && !o.hold.size
        ? o.hold[side]
        : o.hold;
  const hull = o.hull ?? true;
  //
  const reads = typeof body.grip === 'function',
    grip0 = reads ? (t, s) => body.grip.call(body, t, s) : null;
  const raw = reads ? body.grip.bind(body) : null;
  //
  const solved =
    reads &&
    !!body.state &&
    !o.grip &&
    !o.exact &&
    !o.seat &&
    o.roll == null &&
    o.legacy !== true &&
    (() => {
      try {
        const S0 = raw(0, 'R');
        if (!S0 || !('seat' in S0)) return false;
        if (body.perf || body.env) return true;
        for (let k = 0; k <= 10; k++) for (const s of ['L', 'R']) if (raw(k / 2, s)?.seat) return true;
      } catch {}
      return false;
    })();
  const known = (n) => !!(GRIPS[n] || o.glove?.grips?.[n]);
  //
  const kindOf = (k, S, K) =>
    gripFor(k, K, S?.on ?? K?.on, SH, CANON, known, CANON(k) && !known(CANON(k)) ? moves(K, T0) : false);
  const gloves = {},
    movers = [],
    sides = {};
  for (const [i, side] of ['L', 'R'].entries()) {
    const g = make(side, {
      astro: solved,
      ...(toolO ? { tool: toolO } : {}),
      frame: ASTRO.frame,
      anchor: 'hand',
      cuff,
      cuffRadius,
      disconnect: false,
      cheap,
      ...(lod != null ? { lod } : {}),
      variant: ({ A: 0, B: 2, C: 4 }[who] ?? 6) + i,
      look: { fabric: ASTRO.fabric, ...(o.look || {}) },
      name: `emu-glove-${id}-${side}`,
      ...(o.glove || {}),
    });
    gloves[side] = g;
    const mir = side === 'L' ? -1 : 1,
      C = (v) => [v[0] * mir, v[2], -v[1]];
    const matrix = (t) => {
      if (body.matrix) return body.matrix(t, 'hand' + side);
      const F = body.frame(t, 'hand' + side);
      return m4(fromQ(F.q), F.p);
    };
    const rotOf = (m) => [
      [m[0], m[1], m[2]],
      [m[4], m[5], m[6]],
      [m[8], m[9], m[10]],
    ];
    //
    const own = (base, K) =>
      o.exact ? false : base === 'hook' || base === 'tips' || GRIPS[base]?.shape.kind === 'plane';
    const fitted = new Set();
    const variant = (base, r, seat) => {
      const at = seat?.at || toC(grip),
        tilt = seat?.tilt || 0,
        pitch = seat?.pitch || 0;
      const k = `${base}@${r}` + (seat?.key || '');
      if (!fitted.has(k)) {
        g.fit(k, {
          ...(base === 'tool'
            ? toolGrip({ ...(toolO || {}), at: [at[0], -at[2], at[1]], tilt, pitch, roll: r })
            : seatSpec(base, at, r, tilt, pitch)),
          ...(o.seat || {}),
        });
        fitted.add(k);
      }
      return k;
    };
    const restRoll = (base) => o.roll ?? (GRIPS[base].shape.kind === 'oval' && hull ? -90 : 0);
    //
    const seatOf = (S, M) => {
      if (!S?.point || o.grip) return null;
      const R = rotOf(M),
        at = C(apT(R, sub(S.point, [M[12], M[13], M[14]]))),
        X = S.axis ? norm(C(apT(R, S.axis))) : [1, 0, 0];
      const tilt = Math.round(Math.atan2(X[2], X[0]) / D2R / 2) * 2,
        pitch = Math.round(Math.asin(clamp(X[1], -1, 1)) / D2R / 2) * 2;
      const moved = len(sub(at, toC(grip))) > 0.0015;
      let roll = 0;
      if (S.up) {
        const Y = norm(apT(R, S.up)),
          y = C(Y),
          y0 = perp(X, [0, 1, 0]);
        roll = Math.atan2(dot(cross(y0, y), X), dot(y0, y)) / D2R;
      }
      if (!moved && !tilt && !pitch) return Math.abs(roll) > 1 ? { roll } : null;
      const q = moved ? at.map((v) => Math.round(v * 500) / 500) : toC(grip);
      return { at: q, tilt, pitch, roll, key: `/${tilt}/${pitch}/${q.join(',')}` };
    };
    //
    const rollTo = (n, M, seat) => {
      const c = C(apT(rotOf(M), n)),
        t = (seat?.tilt || 0) * D2R,
        p = (seat?.pitch || 0) * D2R;
      const X = [Math.cos(t) * Math.cos(p), Math.sin(p), Math.sin(t) * Math.cos(p)],
        Y = perp(X, [0, 1, 0]),
        Z = cross(X, Y);
      const r = Math.atan2(dot(c, Z), dot(c, Y)) / D2R;
      return ((((r + 90) % 180) + 180) % 180) - 90;
    };
    const normalOf = (base, K, M, t) => {
      const n = K && (val(K.up, t) || (K.press > 5 ? null : val(K.out, t)) || val(K.n, t));
      if (isV(n) && base !== 'tool') return norm(n);
      if (GRIPS[base].shape.kind !== 'oval' || !hull) return null;
      //
      const r = Math.hypot(M[13], M[14]);
      return r > 1 ? [0, M[13] / r, M[14] / r] : null;
    };
    const fixedRoll = new Map();
    const read = (t) => {
      const st = body.state?.(t),
        A = st?.P?.arm?.[i] || {};
      const S = reads ? (solved ? raw : grip0)(t, side) : null;
      const K = (A.hold && typeof A.hold === 'object' ? A.hold.contact : null) || S?.contact || null;
      return { st, A, S, K };
    };
    const pick = (t, A, S, K) => {
      const own = holdOf(t, side);
      if (own) return known(CANON(own)) ? CANON(own) : kindOf(own, S, K);
      const asked = S?.kind || (typeof A.hold === 'string' ? A.hold : A.hold?.kind);
      //
      if (
        solved &&
        !SH.carry &&
        asked === 'strap' &&
        K &&
        !K.on &&
        !K.hold &&
        !K.kind &&
        typeof K.p === 'function' &&
        !moves(K, T0)
      )
        return 'rail';
      return kindOf(asked || 'rail', S, K);
    };
    //
    const drive = (t) => {
      const { A, S, K } = read(t),
        v = Math.max(0, S.curl ?? A.grip ?? 0.3);
      //
      const inp = { curl: v < 0.3 ? v * 1.15 : 0.345 + 0.3 * sstep(0.3, 1, v), grip: 0 };
      if (S.kind) {
        inp.curl = lerp(0.35, 0.1, clamp(S.open || 0));
        //
        const cl = clamp(S.closure ?? 0);
        inp.grip = S.held ? 1 : cl < 0.7 ? (0.6 * cl) / 0.7 + 0.4 * sstep(0.35, 0.7, cl) : 1;
        if (K?.grip != null && K.grip < 1) inp.grip *= clamp((K.grip - 0.3) / 0.7);
        if (inp.grip > 0) {
          const base = pick(t, A, S, K);
          inp.hold = S.seat ? g.inner.seated(base, S.seat.tilt, S.seat.pitch || 0) : base;
        }
      } else if (o.fallback === true && v > 0.3) {
        inp.curl = 0.35;
        inp.grip = clamp((v - 0.3) / 0.7);
        inp.hold = pick(t, A, S, K);
      }
      inp.squeeze = clamp((v - 1) / 0.3);
      inp.spread = (A.spread || 0) * (1 - sstep(0.15, 1, inp.grip));
      return inp;
    };
    const input = solved
      ? (t) => (g.adjust ? g.adjust(t, drive(t)) || drive(t) : drive(t))
      : (t) => {
          const { st, A, S, K } = read(t);
          const inp = astroInput(S || (A.grip ?? 0.3), A.spread || 0);
          if (S && !S.kind && o.fallback === false) inp.grip = 0;
          if (S?.kind && K?.grip != null && K.grip < 1) inp.grip *= clamp((K.grip - 0.3) / 0.7);
          if (st?.P?.B) {
            const H = st.P.B['hand' + side],
              F = st.P.B['cuff' + side] || st.P.B['farm' + side];
            if (H && F) inp.arm = fromQ(qmul(qinv(H.q), F.q));
          }
          if (inp.grip > 0) {
            const base = pick(t, A, S, K),
              def = GRIPS[base];
            if (!def || own(base, K)) inp.hold = base;
            else {
              const M = S?.wrist || matrix(t),
                seat = seatOf(S, M),
                n = o.roll == null ? normalOf(base, K, M, t) : null;
              if (n) {
                let r = rollTo(n, M, seat);
                if (cheap) {
                  //
                  const key = K || base;
                  if (!fixedRoll.has(key)) {
                    if (K && Number.isFinite(K.t0)) {
                      const tm = clamp((Math.max(K.t0, 0) + Math.min(K.t1, T0)) / 2, 0, T0);
                      r = rollTo(normalOf(base, K, matrix(tm), tm) || n, matrix(tm), seat);
                    }
                    fixedRoll.set(key, ROLLS[Math.round((r + 90) / 45) % 4]);
                  }
                  inp.hold = variant(base, fixedRoll.get(key), seat);
                } else {
                  const x = (r + 90) / 45,
                    k = Math.floor(x) % 4,
                    u = x - Math.floor(x);
                  const a = variant(base, ROLLS[k], seat),
                    b = variant(base, ROLLS[(k + 1) % 4], seat);
                  inp.hold = a;
                  inp.mix = { hold: b, w: u };
                  inp.turn = r - ROLLS[k];
                  if (u > 0.5) {
                    inp.hold = b;
                    inp.mix = { hold: a, w: 1 - u };
                    inp.turn = r - ROLLS[(k + 1) % 4];
                    if (inp.turn > 90) inp.turn -= 180;
                    if (inp.turn < -90) inp.turn += 180;
                  }
                }
              } else
                inp.hold = variant(
                  base,
                  o.roll ?? (seat && Math.abs(seat.roll) > 1 ? Math.round(seat.roll / 5) * 5 : restRoll(base)),
                  seat,
                );
            }
          }
          return o.drive ? o.drive(t, side, inp, S) || inp : inp;
        };
    //
    const plain = g.grip.bind(g);
    if (!solved)
      g.grip = (name = 'rail', wrist) => {
        const b = CANON(name);
        if (GRIPS[b] && !own(b) && !o.glove?.grips?.[b]) return { ...plain(variant(b, restRoll(b)), wrist), name: b };
        return plain(name, wrist);
      };
    sides[side] = {
      matrix,
      input,
      read,
      pick,
      plain,
      rest: (b) => (!solved && GRIPS[b] && !own(b) ? variant(b, restRoll(b)) : b),
    };
    const mover = {
      id: `${id}.glove${side}`,
      model: g.model,
      pose: matrix,
      deform: g.deformer(solved ? drive : input),
    };
    movers.push(mover);
    if (solved) {
      //
      bindOne(g, body, who, [], {
        duration: T0,
        tool: o.tool ? toolO : undefined,
        closeTool: !!SH.tool,
        shot,
        act: SH,
        energy: E0,
        route: NOW.shot === shot ? NOW.route : null,
        trigger: o.trigger,
        warm: o.warm,
        late: true,
        grip: raw,
        hull,
        handles: o.handles,
        named: !!o.hold,
        surfaces: o.surfaces,
        holdOf: (t, K) => {
          const { A, S } = read(t),
            base = pick(t, A, S, K);
          return S.seat ? g.inner.seated(base, S.seat.tilt, S.seat.pitch || 0) : base;
        },
        after: o.drive ? (t, inp) => o.drive(t, side, inp, raw(t, side)) || inp : null,
      });
    }
    //
    else if (o.warm !== false && body.perf) {
      const T = T0;
      for (let k = 0; k <= 20; k++) input((k / 20) * T);
    }
  }
  let busy = false;
  const sd = (s) => sides[s === 0 || /^l/i.test(String(s)) ? 'L' : 'R'];
  const nm = (s) => (s === 0 || /^l/i.test(String(s)) ? 'L' : 'R');
  const out = {
    movers,
    gloves,
    cuff: { length: cuff, radius: cuffRadius },
    shot: shot || null,
    energy: E0,
    matrix: (t, side = 'R') => sd(side).matrix(t),
    input: (t, side = 'R') => sd(side).input(t),
    /*                                                                                               */
    grip(t, side = 'R') {
      const s = sd(side),
        { A, S, K } = s.read(t);
      if (busy) return S;
      busy = true;
      let inp;
      try {
        inp = s.input(t);
      } finally {
        busy = false;
      }
      const M = s.matrix(t),
        kind = inp.grip > 0 && inp.hold ? s.pick(t, A, S, K) : null;
      let G;
      try {
        G = s.plain(inp.hold || s.rest(solved && S?.kind === 'tool' ? 'tool' : 'rail'));
      } catch {
        G = s.plain(s.rest('rail'));
      }
      const d = (v) =>
        norm(
          ap(
            [
              [M[0], M[1], M[2]],
              [M[4], M[5], M[6]],
              [M[8], M[9], M[10]],
            ],
            v,
          ),
        );
      return {
        ...(S || {}),
        side: nm(side),
        kind,
        hold: inp.hold || null,
        closure: inp.grip,
        point: p4(M, G.origin),
        axis: d(G.axis),
        up: d(G.up),
        forward: d(G.forward),
        matrix: mul4(M, G.matrix),
        wrist: M,
        size: G.size,
      };
    },
    /*                                                                                */
    joint(t, side, name, k = 0) {
      const m = sd(side).matrix(t),
        j = gloves[nm(side)].solve(sd(side).input(t)).joints[name];
      return p4(m, Array.isArray(j[0]) ? j[k] : j);
    },
    /*                                                                            */
    fitSeat(side, hold, extra = {}) {
      const s = nm(side),
        t0 = Math.max(hold.t0 ?? 0, 0),
        t1 = Math.min(hold.t1 ?? T0, T0);
      return astroSeat(s, hold, {
        path: (t) => {
          const J = body.joints(t);
          return { shoulder: J['shoulder' + s], elbow: J['elbow' + s] };
        },
        upper,
        fore,
        t0,
        t1,
        ...extra,
      });
    },
    add: (S) => addAll(S, movers),
  };
  return out;
}

function addAll(S, movers) {
  //
  if (!S || typeof S.move !== 'function') return { movers };
  return movers.map(({ id: i, model, pose, deform }) => S.move(i, model, pose, { deform }));
}

//
const rotOfM = (m) => [
  [m[0], m[1], m[2]],
  [m[4], m[5], m[6]],
  [m[8], m[9], m[10]],
];
const fold = (r) => ((((r + 90) % 180) + 180) % 180) - 90;

const toolsOf = (body, movers) =>
  [...(body.gear?.gearMovers || body.gear?.movers || []), ...(movers || [])].filter(
    (m) => m?.model?.meta?.gear === 'pgt' && typeof (m.pose || m.at) === 'function',
  );

//
const HOUSING = {
  kind: 'solid',
  bound: [0.045, -0.09, 0.2, 0.175],
  parts: [
    { c: [0, 0.125, 0.03], r: 0.033, l: 0.135 },
    { c: [0, 0.125, 0.097], r: 0.037, l: 0.038 },
    { c: [0, 0.12, -0.03], h: [0.035, 0.03, 0.075], r: 0.008 },
    { c: [0, 0.17, -0.04], h: [0.032, 0.021, 0.05], r: 0.007 },
    { c: [0, 0.165, 0.03], h: [0.013, 0.009, 0.015], r: 0.004 },
    { c: [0, 0.01, 0], h: [0.017, 0.09, 0.024], r: 0.014 },
  ],
};
/*                                                                                            */
export function steadyGrip(F) {
  return {
    base: 'rail',
    shape: HOUSING,
    frame: F,
    at: F.o,
    tilt: 0,
    pitch: 0,
    roll: 0,
    fixed: true,
    cup: 0.25,
    lean: 0,
    give: { rest: true, max: 0.05, turn: 30, press: 0.002 },
    thumb: [34, 38, 42, 15, 22, 0],
    f: [
      [-1, 28, 34, 22],
      [0, 30, 36, 23],
      [1, 32, 38, 24],
      [3, 34, 40, 25],
    ],
    fit: {
      loose: true,
      far: 3,
      limits: [
        [-15, 15],
        [-12, 70],
        [5, 80],
        [0, 55],
        [-15, 15],
      ],
      segW: [0.3, 0.8, 1],
      prior: [1.5, 1.5, 1.5, 1.5],
      together: [1.2, 1.2, 1.2, 1.2],
      thumbPrior: 2,
      thumbWeight: 0.6,
      press: 0.002,
    },
  };
}

//
function mountedTool(body, side, movers, T) {
  const list = toolsOf(body, movers);
  for (const m of list)
    for (let i = 0; i <= 20; i++) {
      const t = (T * i) / 20,
        M = (m.pose || m.at)(t);
      if (!M) continue;
      const S = body.grip(t, side);
      if (!S?.matrix || len(sub([M[12], M[13], M[14]], S.point)) > 0.02) continue;
      //
      const X = mul4(inv4(S.matrix), M),
        P = m.model.mesh?.positions;
      if (!P) return null;
      let lo = [9, 9],
        hi = [-9, -9],
        n = 0;
      const parts = (m.model.parts || []).filter((p) => /grip/i.test(p.name || '')),
        I = m.model.mesh.indices;
      const take = (v) => {
        const q = p4(X, [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]);
        if (Math.abs(q[0]) > 0.08 || Math.hypot(q[1], q[2]) > 0.04) return;
        n++;
        for (let k = 0; k < 2; k++) {
          lo[k] = Math.min(lo[k], q[k + 1]);
          hi[k] = Math.max(hi[k], q[k + 1]);
        }
      };
      if (parts.length) for (const p of parts) for (let j = p.start; j < p.start + p.count; j++) take(I[j]);
      if (n < 8) return null;
      const size = [hi[1] - lo[1], hi[0] - lo[0]].map((v) => Math.round(v * 1000) / 1000);
      const known = Object.values(TOOL_SEAT.handles).find(
        (h) => Math.abs(h.size[0] - size[0]) < 0.0025 && Math.abs(h.size[1] - size[1]) < 0.0025,
      );
      return known ? { size: known.size, round: known.round } : { size, round: Math.min(...size) * 0.4 };
    }
  return null;
}

/* 
                                                                                                            
                                                                                                               
                                                                                    
 */
export function bindGloves(built, o = {}) {
  const crew = built?.crew;
  if (!crew || !built.movers) return 0;
  let count = 0;
  for (const m of built.movers) {
    const g = m?.deform?.glove;
    if (!g) continue;
    if (g.bound?.late) {
      g.bound.late(built.movers, o.soft ? handlesOf(o.soft) || o.handles : o.handles, o.cam, {
        ...o,
        events: o.events || built.events,
      });
      count++;
      continue;
    }
    if (g.adjust) continue;
    const side = g.side;
    //
    let id = /(?:^|\.)([^.]+)\.glove[LR]$/.exec(m.id || '')?.[1];
    if (!crew[id]) {
      const at = m.pose || m.at,
        P = typeof at === 'function' ? at(0) : null;
      id =
        P &&
        Object.keys(crew).find((k) => {
          const W = crew[k]?.matrix?.(0, 'hand' + side);
          return W && len(sub([W[12], W[13], W[14]], [P[12], P[13], P[14]])) < 0.005;
        });
    }
    const body = crew[id];
    if (!body?.state || !body.grip) continue;
    bindOne(g, body, id, built.movers, {
      ...o,
      handles: o.soft ? handlesOf(o.soft) || o.handles : o.handles,
      events: o.events || built.events,
      act: shotOf(o.shot) || {},
      energy: energyOf(o.energy, NOW.energy),
      duration: o.duration || NOW.duration || shotOf(o.shot)?.duration,
    });
    count++;
  }
  return count;
}

function bindOne(g, body, id, movers, o) {
  let T = o.duration || NOW.duration || 5;
  const side = g.side,
    i = side === 'R' ? 1 : 0,
    mir = i ? 1 : -1,
    C = (v) => [v[0] * mir, v[2], -v[1]];
  const gripAt = o.grip || ((t, s) => body.grip(t, s)),
    cheap = g.info.cheap;
  const tools = () => toolsOf(body, movers);
  let tool = null,
    seen = null,
    gear = null,
    busy = false,
    handles = o.handles || null,
    cam = o.cam || null;
  const SH = o.act || {};
  let E = o.energy || 1,
    events = o.events || null,
    route = o.route || null,
    effort = null,
    drives = new Map(),
    paces = new Map();
  const findTool = () => {
    gear = body.gear;
    const list = tools(),
      key = [...new Set(list.map((m) => m.id || m.model.name))].sort().join();
    if (key === seen) return false;
    seen = key;
    busy = true;
    try {
      tool = o.tool || (list.length ? mountedTool({ grip: gripAt }, side, list, T) : null);
    } catch {
      tool = null;
    }
    busy = false;
    if (tool) g.inner.set('tool', toolGrip(o.closeTool ? { ...tool, close: true } : tool));
    return true;
  };
  findTool();
  //
  const normalOf = (K, S, t) => {
    const n = val(K.up, t) || val(K.n, t) || (K.press > 5 ? null : val(K.out, t));
    if (isV(n)) return norm(n);
    if (o.hull === false) return null;
    const p = val(K.p, t) || S.point,
      r = Math.hypot(p[1], p[2]);
    return r > 1 ? [0, p[1] / r, p[2] / r] : null;
  };
  const rollOf = (F, n, M) => {
    const c = C(apT(rotOfM(M), n)),
      R = objFrame(F.o, F.tilt, 0, F.pitch).R;
    return Math.atan2(dot(c, R[2]), dot(c, R[1])) / D2R;
  };
  //
  const seatOf = (S) => {
    const R = rotOfM(S.wrist),
      at = C(apT(R, sub(S.point, [S.wrist[12], S.wrist[13], S.wrist[14]]))),
      X = norm(C(apT(R, S.axis))),
      Y = C(apT(R, S.up));
    const tilt = Math.atan2(X[2], X[0]) / D2R,
      pitch = Math.asin(clamp(X[1], -1, 1)) / D2R,
      F = objFrame(at, tilt, 0, pitch).R;
    return { o: at, tilt, pitch, roll: Math.atan2(dot(Y, F[2]), dot(Y, F[1])) / D2R };
  };
  //
  const onHandle = (list, S, B) => {
    let best = null;
    for (const h of list || []) {
      if (!isV(h?.point) || !isV(h.axis)) continue;
      const X = norm(h.axis),
        d = sub(S.point, h.point),
        al = dot(d, X),
        p = madd(h.point, X, al),
        off = len(sub(S.point, p));
      if (Math.abs(al) < 0.08 && off < 0.03 && (!best || off < best.off)) best = { h, X, p, off };
    }
    if (!best) return null;
    const R = rotOfM(S.wrist),
      X0 = objFrame(B.o, B.tilt, 0, B.pitch).R[0];
    let X = norm(C(apT(R, best.X)));
    if (dot(X, X0) < 0) X = mul(X, -1);
    const err = Math.acos(clamp(dot(X, X0), -1, 1)) / D2R;
    const def = GRIPS.strap,
      hs = best.h.grip || best.h.section || best.h.size;
    let size =
      typeof hs === 'number'
        ? [hs, hs]
        : hs?.length === 2
          ? Array.from(hs)
          : typeof best.h.radius === 'number'
            ? [2 * best.h.radius, 2 * best.h.radius]
            : null;
    if (!size || !size.every((v) => v > 0.005 && v < 0.09)) size = def.shape.size;
    //
    const thick = size[1] > 0.016 || size[0] > 0.04,
      pad = !!(best.h.padded || best.h.soft || best.h.pad) || size[1] > 0.02;
    //
    const keep = err < 5 || err > 45;
    if (keep && !thick) return null;
    if (keep) X = X0;
    const at = keep ? B.o : C(apT(R, sub(best.p, [S.wrist[12], S.wrist[13], S.wrist[14]])));
    const tilt = Math.atan2(X[2], X[0]) / D2R,
      pitch = Math.asin(clamp(X[1], -1, 1)) / D2R;
    //
    const t1 = clamp(tilt, -4, 22),
      p1 = clamp(pitch, -6, 6);
    let dt = t1 - tilt,
      dp = p1 - pitch;
    const m = Math.hypot(dt, dp);
    if (m > 22) {
      dt *= 22 / m;
      dp *= 22 / m;
    }
    const roll = def.roll;
    const d = rolledGrip('strap', { def: { ...def, tilt, pitch }, F: { o: at } }, roll);
    if (thick) {
      //
      const k = sstep(0.012, 0.05, Math.min(...size)),
        sq = pad ? Math.min(0.008, Math.min(...size) * 0.18) : 0;
      const sz = size.map((v) => +(v - sq).toFixed(4));
      return {
        ...d,
        shape: { size: sz, round: Math.min(...sz) / 2, length: 0.3 },
        tuck: [lerp(0.14, 0.04, k), lerp(0.08, 0, k), 0.003, lerp(0.12, 0.04, k)],
        fit: {
          ...d.fit,
          close: {
            press: 0.004,
            mcp: lerp(60, 45, k),
            pip: lerp(85, 60, k),
            dip: lerp(55, 40, k),
            curl: 1.3,
            wrap: lerp(245, 200, k),
            most: 250,
            mcpRange: [10, 95],
            pipRange: [20, 110],
            dipRange: [10, 85],
          },
        },
        give: { place: true, only: true, tilts: [tilt + dt, tilt + dt], turn: 22, pitch: dp, reach: 0.03 },
      };
    }
    return {
      ...d,
      shape: { ...def.shape, size, round: Math.min(...size) / 2 },
      give: { place: true, only: true, tilts: [tilt + dt, tilt + dt], turn: 22, pitch: dp, reach: 0.02 },
    };
  };
  //
  const allHandles = (t, on) => {
    try {
      return (handles.all ? handles.all(t, on) : handles(t, on)) || [];
    } catch {
      return [];
    }
  };
  const runOf = (h) => h.pts || h.path || h.points || h.curve;
  const webAt = (h, p) => {
    const r = runOf(h);
    return r?.length > 2
      ? throughFist(r, p)
      : isV(h.point) && isV(h.axis)
        ? { p: h.point, axis: norm(h.axis), bend: isV(h.up) ? mul(norm(h.up), -5) : [0, 0, 0], d: len(sub(h.point, p)) }
        : null;
  };
  const findWeb = (tm, K, S, reach) => {
    let best = null;
    for (const h of allHandles(tm, K.on)) {
      if (h.who && h.who !== id && h.who !== who0) continue;
      const w = webAt(h, S.point);
      if (w && w.d < reach && (!best || w.d < best.w.d)) best = { h, w };
    }
    return best;
  };
  const who0 = String(id).replace(/^.*\./, '');
  const onWeb = (K, S, B, hit, tm) => {
    const a = Math.max(K.t0 ?? 0, 0),
      b = Math.max(a, Math.min(K.t1 ?? T, T)),
      key = hit.h.key;
    let ax = [0, 0, 0],
      bd = [0, 0, 0],
      at = [0, 0, 0],
      n = 0;
    const X0 = objFrame(B.o, B.tilt, 0, B.pitch).R[0];
    for (let j = 0; j < 5; j++) {
      const t = b > a ? lerp(a, b, 0.15 + (0.7 * j) / 4) : tm,
        Q = gripAt(t, side);
      if (!Q?.wrist || !Q.held) continue;
      const h = allHandles(t, K.on).find((q) => q.key === key) || (key == null ? hit.h : null);
      if (!h) continue;
      const w = webAt(h, Q.point);
      if (!w) continue;
      const R = rotOfM(Q.wrist);
      let x = C(apT(R, w.axis));
      if (dot(x, X0) < 0) x = mul(x, -1);
      ax = add(ax, x);
      bd = add(bd, C(apT(R, w.bend)));
      at = add(at, C(apT(R, sub(w.p, [Q.wrist[12], Q.wrist[13], Q.wrist[14]]))));
      n++;
    }
    if (!n) return null;
    let X = norm(ax);
    bd = mul(bd, 1 / n);
    at = mul(at, 1 / n);
    const err = Math.acos(clamp(dot(X, X0), -1, 1)) / D2R;
    //
    if (err > 50) X = X0;
    else if (err > 20) X = norm(mix(X0, X, 20 / err));
    const def = GRIPS.webbing,
      tilt = Math.round(Math.atan2(X[2], X[0]) / D2R),
      pitch = Math.round(clamp(Math.asin(clamp(X[1], -1, 1)) / D2R, -10, 10));
    const t1 = clamp(tilt, -4, 22),
      p1 = clamp(pitch, -6, 6);
    const w = hit.h.size?.[0] || 0.026,
      th = hit.h.size?.[1] || 0.009;
    if (hit.h.padded && isV(hit.h.up)) {
      //
      const r0 = rollOf({ o: B.o, tilt, pitch }, norm(hit.h.up), S.wrist),
        roll = Math.round(fold(r0) / 10) * 10;
      const F = objFrame(B.o, tilt, roll, pitch),
        q = apT(F.R, bd),
        sz = [+(w * 0.68).toFixed(4), +(th * 0.8).toFixed(4)];
      const held = { size: sz, round: sz[1] / 2, length: 0.3, bend: [Math.round(q[1]), Math.round(q[2])], flat: 0.035 };
      const d = rolledGrip('webbing', { def: { ...def, tilt, pitch }, F: { o: B.o } }, roll);
      return {
        key: null,
        def: {
          ...d,
          held,
          tuck: [0.14, 0.08, 0.005, 0.14],
          fit: {
            ...d.fit,
            close: {
              press: 0.005,
              soft: 0.005,
              mcp: 65,
              pip: 85,
              dip: 58,
              curl: 2,
              reach: 2.5,
              hang: 1.5,
              wrap: 250,
              most: 255,
              tipRoom: 0.2,
              mcpRange: [15, 95],
              pipRange: [30, 110],
              dipRange: [15, 85],
            },
          },
          give: {
            place: true,
            roll,
            only: true,
            tilts: [t1, t1],
            turn: 22,
            pitch: p1 - pitch,
            reach: 0.025,
            press: 0.005,
          },
        },
      };
    }
    const F = objFrame(B.o, tilt, def.roll, pitch),
      q = apT(F.R, bd);
    const held = {
      ...def.held,
      size: [+(clamp(w, 0.012, 0.06) * 0.78).toFixed(4), +clamp(th * 1.33, 0.008, 0.03).toFixed(4)],
      bend: [Math.round(q[1]), Math.round(q[2])],
    };
    held.round = Math.min(...held.size) / 2;
    const d = rolledGrip('webbing', { def: { ...def, tilt, pitch }, F: { o: B.o } }, def.roll);
    return {
      key,
      def: {
        ...d,
        held,
        give: { place: true, only: true, tilts: [t1, t1], turn: 22, pitch: p1 - pitch, reach: 0.022, press: 0.005 },
      },
    };
  };
  //
  //
  const showRoll = (K, most = 21) => {
    if (!cam || cheap || o.show === false) return 0;
    const a = Math.max(K.t0 ?? 0, 0),
      b = Math.min(K.t1 ?? T, T);
    if (b <= a) return 0;
    let sum = 0,
      n = 0,
      flex = 0;
    for (let j = 0; j < 7; j++) {
      const t = lerp(a, b, (j + 0.5) / 7),
        S = gripAt(t, side);
      if (!S?.kind || !S.wrist) continue;
      const P = cam(t)?.position;
      if (!P) continue;
      const d = norm(C(apT(rotOfM(S.wrist), sub([P[0], P[1], P[2]], S.point))));
      const facing = 1 - sstep(0.6, 0.85, Math.abs(d[0]));
      //
      const e = Math.atan2(d[2], d[1]) / D2R;
      sum += facing * clamp((60 - e) * 0.8, 0, most) * sstep(-30, -10, e);
      flex = Math.max(flex, Math.abs(S.bend?.flex || 0));
      n++;
    }
    if (!n) return 0;
    return Math.round(((sum / n) * lerp(1, 0.6, sstep(25, 45, flex))) / 3) * 3;
  };
  //
  const turnTo = (K, most, from = -30) => {
    if (!cam || cheap || o.show === false || !most) return 0;
    const a = Math.max(K.t0 ?? 0, 0),
      b = Math.min(K.t1 ?? T, T);
    if (b <= a) return 0;
    let sum = 0,
      n = 0,
      low = 90;
    for (let j = 0; j < 7; j++) {
      const t = lerp(a, b, (j + 0.5) / 7),
        S = gripAt(t, side);
      if (!S?.kind || !S.wrist) continue;
      const P = cam(t)?.position;
      if (!P) continue;
      const d = norm(C(apT(rotOfM(S.wrist), sub([P[0], P[1], P[2]], S.point))));
      const e = Math.atan2(d[2], d[1]) / D2R;
      sum += (1 - sstep(0.7, 0.9, Math.abs(d[0]))) * clamp((50 - e) * 0.6, 0, most) * sstep(from, from + 15, e);
      low = Math.min(low, S.bend?.flex || 0);
      n++;
    }
    if (!n) return 0;
    return Math.round(clamp(sum / n, 0, Math.max(0, low + 32)) / 3) * 3;
  };
  //
  const spanOf = (K, S, B, tm) => {
    const hit = handles ? findWeb(tm, K, S, 0.04) : null,
      r = hit && runOf(hit.h);
    if (!(r?.length > 1)) return {};
    const span = len(sub(r[r.length - 1], r[0])) / 2;
    if (!(span > 0.03)) return {};
    const X = objFrame(B.o, B.tilt, 0, B.pitch).R[0],
      off = dot(C(apT(rotOfM(S.wrist), sub(mix(r[0], r[r.length - 1], 0.5), S.point))), X);
    return { span, slide: clamp(off, -0.012, 0.012) };
  };
  //
  const per = new Map();
  const mid = (K) => clamp((Math.max(K.t0 ?? 0, 0) + Math.min(K.t1 ?? T, T)) / 2, 0, T);
  //
  const mine = () =>
    (body.perf?.contacts || [])
      .filter((k) => k && k.hand === i && Number.isFinite(k.t0) && Number.isFinite(k.t1))
      .sort((p, q) => p.t0 - q.t0);
  const holdAt = (t) => body.state(clamp(t, 0, T))?.P?.arm?.[i]?.hold;
  const baseOf = (h) => {
    try {
      return g.inner.seatOf(h)?.def.base || String(h).replace(/[@#~].*$/, '');
    } catch {
      return String(h);
    }
  };
  const askOf = (K) => {
    try {
      if (o.holdOf) return o.holdOf(mid(K), K);
      const st = K.sol?.seat;
      return st ? (st.kind === 'fixed' ? K.hold || K.kind : st.name) : null;
    } catch {
      return null;
    }
  };
  const isPress = (K) => /^(push|cushion)$/.test(baseOf(askOf(K) || ''));
  //
  const joins = (P, Q) => {
    if (!P || !Q || Q.t0 - P.t1 > 0.08 || P.t1 <= 0 || Q.t0 >= T || P.keep === false || Q.keep === false) return false;
    if ((P.on ?? null) !== (Q.on ?? null)) return false;
    try {
      const a = val(P.p, P.t1),
        b = val(Q.p, Q.t0);
      if (!isV(a) || !isV(b) || len(sub(a, b)) > 0.03) return false;
      const x = val(P.axis, P.t1),
        y = val(Q.axis, Q.t0);
      if (isV(x) && isV(y) && Math.abs(dot(norm(x), norm(y))) < 0.9) return false;
    } catch {
      return false;
    }
    const A = baseOf(askOf(P) || ''),
      B = baseOf(askOf(Q) || '');
    return A === B || (!!SH.keep && !isPress(P) && isPress(Q));
  };
  //
  const reachOf = (K, from, dir, most) => {
    let ok = 0,
      on = 0;
    const n = 12;
    for (let j = 1; j <= n; j++) {
      const d = (most * j) / n,
        t = from + dir * d;
      if (t < 0 || t > T) return { ok: most, on };
      const h = holdAt(t);
      if (h?.contact !== K) break;
      ok = d;
      if ((h.closure ?? 0) > 0.02) on = d;
    }
    return { ok, on };
  };
  const paceOf = (K) => {
    let r = paces.get(K);
    if (r) return r;
    const L = mine(),
      j = L.indexOf(K),
      prev = j > 0 ? L[j - 1] : null,
      next = j >= 0 ? L[j + 1] : null;
    const joined = [joins(prev, K), joins(K, next)];
    const slow = 1 / Math.sqrt(clamp(E, 0.6, 1.2)),
      own = (v) => (typeof v === 'number' && v > 0 ? v : 0);
    const close = (SH.close ?? PACE.close) * slow,
      open = own(K.unclasp) || (SH.open ?? PACE.open) * slow;
    const A = K.t0 > 0.05 && !joined[0] ? reachOf(K, K.t0, -1, 0.6) : { ok: 0, on: 0 };
    const B = K.t1 < T - 0.02 && !joined[1] ? reachOf(K, K.t1, 1, 0.6) : { ok: 0, on: 0 };
    r = {
      ...closureOf(K, {
        prev,
        next,
        before: A.ok,
        after: B.ok,
        lead: A.on,
        tail: B.on,
        shut: own(K.close),
        T,
        close,
        open,
        joined,
      }),
      prev,
      next,
      joined,
    };
    //
    r.t0 = joined[0] ? paceOf(prev).t0 : K.t0;
    r.root = joined[0] ? paceOf(prev).root : K;
    paces.set(K, r);
    return r;
  };
  const seatFor = (K, hold, now) => {
    if (Number.isFinite(K.t0) && Number.isFinite(K.t1)) {
      const P = paceOf(K);
      if (P.root !== K) {
        const h0 = askOf(P.root);
        if (h0) return seatFor(P.root, h0) || { hold: h0 };
      }
    }
    const had = per.get(K);
    if (had && had.asked === hold) return had.r;
    let r = null;
    let tm = mid(K);
    if (now != null && body.state(tm).P.arm[i].hold?.contact !== K) tm = now;
    const G = g.inner.seatOf(hold),
      S = gripAt(tm, side);
    if (G && S.kind && S.wrist && S.axis && S.up && body.state(tm).P.arm[i].hold?.contact === K) {
      const B = seatOf(S);
      let base = G.def.base || G.name;
      //
      //
      const asked = base === 'strap' && SH.fist && (o.named || (handles?.guessed && K.size));
      if (
        !asked &&
        handles?.all &&
        (base === 'strap' || base === 'webbing') &&
        (K.on || SH.carry) &&
        !names.tool(K.on)
      ) {
        const hit = findWeb(tm, K, S, SH.follow ? 0.1 : 0.06);
        const said = typeof (K.hold || K.kind) === 'string' ? CANON(K.hold || K.kind) : null;
        if ((hit?.h.soft || (hit && handles.plain && base === 'webbing')) && (base === 'webbing' || SH.carry)) {
          const W = onWeb(K, S, B, hit, tm);
          if (W) {
            const name = `web#${per.size}`;
            g.inner.set(name, W.def);
            g.inner.def(name);
            r = { hold: name, web: W.key, base: 'webbing' };
            per.set(K, { asked: hold, r });
            return r;
          }
        } else if (hit && !hit.h.soft && !handles.plain && base === 'webbing' && said !== 'webbing') {
          base = 'strap';
        }
      }
      if (base === 'webbing' && !handles?.all && handles && (K.on || SH.carry)) {
        const hit = findWeb(tm, K, S, 0.08);
        if (hit) {
          const W = onWeb(K, S, B, hit, tm);
          if (W) {
            const name = `web#${per.size}`;
            g.inner.set(name, W.def);
            g.inner.def(name);
            r = { hold: name, web: W.key, base: 'webbing' };
            per.set(K, { asked: hold, r });
            return r;
          }
        }
      }
      if (base !== (G.def.base || G.name)) {
        const nm = `${base}#${per.size}`;
        g.inner.set(nm, { ...GRIPS[base], base, at: B.o, tilt: B.tilt, pitch: B.pitch, roll: B.roll, fixed: true });
        g.inner.def(nm);
        r = { hold: nm };
        per.set(K, { asked: hold, r });
        return r;
      }
      //
      const named = /pgt|driver/i.test(String(K.on || '')) || (SH.tool && (K.on === 'tool' || names.tool(K.on)));
      if (base !== 'tool' && (named || (SH.tool && !names.hard(K.on) && gripAt(tm, i ? 'L' : 'R')?.kind === 'tool')))
        for (const tm_ of tools()) {
          const M = (tm_.pose || tm_.at)(tm);
          if (!M) continue;
          const X = mul4(inv4(S.wrist), M),
            o = C(p4(X, [0, TOOL_SEAT.body.above, 0.03]));
          if (len(sub(o, B.o)) > (named ? 0.16 : 0.11)) continue;
          //
          const Y = norm(C([X[4], X[5], X[6]])),
            Z = norm(C([X[8], X[9], X[10]]));
          const name = `steady#${per.size}`;
          g.inner.set(name, steadyGrip({ o: C([X[12], X[13], X[14]]), R: [cross(Y, Z), Y, Z] }));
          r = { hold: name };
          per.set(K, { asked: hold, r });
          return r;
        }
      if (base === 'strap' && (handles || K.size) && (K.on || K.size || SH.carry)) {
        let d = null;
        try {
          //
          let list = handles && K.on && !(asked && handles.guessed && K.size) ? handles(tm, K.on) : null;
          if (!Array.isArray(list)) list = null;
          //
          if (!list?.length && SH.carry && handles?.all) list = handles.all(tm, K.on).filter((h) => !h.soft);
          if (!list?.length && K.size) list = [{ point: S.point, axis: S.axis, size: K.size, padded: K.padded }];
          d = onHandle(list, S, B);
        } catch {}
        if (SH.fist && (!d || d.shape.length === GRIPS.strap.shape.length)) {
          const base0 =
            d ||
            rolledGrip(
              'strap',
              { def: { ...GRIPS.strap, tilt: B.tilt, pitch: B.pitch, roll: B.roll }, F: { o: B.o } },
              B.roll,
            );
          d = fistGrip(base0, { ...spanOf(K, S, B, tm), show: turnTo(K, SH.show) });
        } else if (d && SH.show) {
          const sh = showRoll(K, SH.show);
          if (sh) d = { ...d, give: { ...d.give, roll: (d.roll || 0) + sh } };
        }
        if (d) {
          const name = `handle#${per.size}`;
          g.inner.set(name, d);
          g.inner.def(name);
          r = { hold: name };
          per.set(K, { asked: hold, r });
          return r;
        }
      }
      if (base === 'tool' && SH.showTool && o.closeTool !== false) {
        const sh = turnTo(K, SH.showTool, -60);
        if (sh) {
          const nm = `tool#${per.size}`;
          g.inner.set(
            nm,
            toolGrip({
              ...(tool || g.opts.tool || {}),
              close: true,
              show: sh,
              at: [B.o[0], -B.o[2], B.o[1]],
              tilt: B.tilt,
              pitch: B.pitch,
              roll: B.roll,
            }),
          );
          g.inner.def(nm);
          r = { hold: nm };
          per.set(K, { asked: hold, r });
          return r;
        }
      }
      const off =
        len(sub(B.o, G.out.o)) > 0.0015 ||
        Math.abs(B.tilt - (G.def.tilt || 0)) > 1 ||
        Math.abs(B.pitch - (G.def.pitch || 0)) > 1;
      let name = hold,
        H = G;
      if (off) {
        name = `${hold}#${per.size}`;
        const at = { at: B.o, tilt: B.tilt, pitch: B.pitch, roll: B.roll, fixed: true };
        g.inner.set(
          name,
          base === 'tool'
            ? toolGrip({
                ...(tool || g.opts.tool || {}),
                ...(o.closeTool ? { close: true } : {}),
                at: [B.o[0], -B.o[2], B.o[1]],
                tilt: B.tilt,
                pitch: B.pitch,
                roll: B.roll,
              })
            : { ...G.def, base, ...at },
        );
        H = g.inner.seatOf(name);
        r = { hold: name };
      }
      const n = H.shape.kind === 'oval' ? normalOf(K, S, tm) : null;
      const show =
        base === 'rail' && H.def.fit?.close ? showRoll(K) : base === 'strap' && SH.show ? showRoll(K, SH.show) : 0;
      if (n || show) {
        const F = { o: H.out.o, tilt: H.def.tilt || 0, pitch: H.def.pitch || 0 };
        const r0 = H.def.roll || 0,
          want = n ? r0 + fold(rollOf(F, n, S.wrist) - r0) : r0,
          step = cheap ? 45 : 30;
        const q = r0 + Math.round((want - r0) / step) * step;
        let hold2 = name;
        if (show) {
          const d = rolledGrip(base, H, q);
          hold2 = `${name}~${q}/${show}`;
          g.inner.set(hold2, { ...d, give: { ...d.give, roll: q + show } });
        } else if (q !== r0) hold2 = g.inner.rolled(name, q);
        r = { hold: hold2, roll: q, F: n ? F : null, show };
      }
    }
    g.inner.def(r ? r.hold : hold);
    per.set(K, { asked: hold, r });
    return r;
  };
  let loose;
  const looseSteady = (t) => {
    try {
      const other = i ? 'L' : 'R';
      let tm = null;
      for (let j = 0; j <= 20; j++) {
        const u = (T * j) / 20,
          h = body.state(u).P.arm[i].hold;
        if (h && !h.contact && h.held && h.kind !== 'tool' && gripAt(u, other)?.kind === 'tool') {
          tm = u + 0.3;
          break;
        }
      }
      if (tm == null) return null;
      const h = body.state(tm).P.arm[i].hold;
      if (!h || h.contact) tm = t;
      const S = gripAt(tm, side);
      if (!S?.wrist) return null;
      for (const m of tools()) {
        const M = (m.pose || m.at)(tm);
        if (!M) continue;
        const X = mul4(inv4(S.wrist), M);
        if (len(sub(C(p4(X, [0, TOOL_SEAT.body.above, 0.03])), seatOf(S).o)) > 0.12) continue;
        const Y = norm(C([X[4], X[5], X[6]])),
          Z = norm(C([X[8], X[9], X[10]]));
        g.inner.set('steady#f', steadyGrip({ o: C([X[12], X[13], X[14]]), R: [cross(Y, Z), Y, Z] }));
        g.inner.def('steady#f');
        return 'steady#f';
      }
    } catch {}
    return null;
  };
  const adjust = (t, inp) => {
    if (!inp || typeof inp !== 'object' || busy) return inp;
    if (o.late && body.gear !== gear) refit();
    const st = body.state(t),
      B = st?.P?.B,
      A = st?.P?.arm?.[i];
    if (!B || !A) return inp;
    const out = { ...inp };
    const H = B['hand' + side],
      F = B['cuff' + side] || B['farm' + side];
    if (H && F && !inp.arm) out.arm = fromQ(qmul(qinv(H.q), F.q));
    const K = A.hold?.contact;
    let s = null,
      pace = null;
    if (K && Number.isFinite(K.t0) && Number.isFinite(K.t1) && o.pace !== false) {
      pace = paceOf(K);
      let c = pace.at(t);
      if (K.grip != null && K.grip < 1) c *= clamp((K.grip - 0.3) / 0.7);
      if ((c > 0 || o.after) && !out.hold) out.hold = pace.ask ??= askOf(K);
      if (c > 0 && out.hold) out.grip = c;
      else {
        out.grip = 0;
        //
        if (o.after && out.hold) {
          const q = seatFor(K, out.hold, t);
          if (q) out.hold = q.hold;
        } else delete out.hold;
      }
      if (A.spread) out.spread = A.spread * (1 - sstep(0.15, 1, out.grip));
    }
    if (K && out.grip > 0 && out.hold) {
      s = seatFor(K, out.hold, t);
      if (s) {
        out.hold = s.hold;
        if (s.F && !cheap) {
          const S = gripAt(t, side),
            n = normalOf(K, S, t);
          if (n) out.turn = clamp(fold(rollOf(s.F, n, S.wrist) - s.roll), -30, 30);
        }
      }
    } else if (!K && SH.tool && inp.grip > 0 && /^(push|strap|rail)/.test(inp.hold || '')) {
      //
      if (loose === undefined) loose = looseSteady(t);
      if (loose) out.hold = loose;
    }
    if (!cheap) act(t, A, K, s, out, pace);
    return out;
  };
  //
  const act = (t, A, K, s, out, pace) => {
    const h = A.hold && typeof A.hold === 'object' ? A.hold : null,
      ph = (i ? 1.7 : 4.1) + String(id).charCodeAt(0) * 0.37;
    const amp = 0.5 + 0.5 * clamp(E, 0.3, 1.2),
      slow = 1 / Math.sqrt(clamp(E, 0.5, 1.2));
    //
    const free = out.hold ? 1 - sstep(0, 0.6, out.grip || 0) : 1;
    if (SH.live && out.curl != null && free > 0.01) {
      const k = SH.live * amp * free,
        w = (q) => Math.sin(t * 1.3 + ph + q * 0.9) * 0.65 + Math.sin(t * 2.1 + ph * 2 + q * 1.7) * 0.35;
      out.fingers = {
        ...(out.fingers || {}),
        index: 0.07 * k * w(0),
        middle: 0.06 * k * w(1),
        ring: 0.06 * k * w(2),
        little: 0.07 * k * w(3),
        thumb: 0.06 * k * w(4),
      };
    }
    if (!(out.grip > 0) || !out.hold) return;
    const t0 = pace ? pace.t0 : (K?.t0 ?? h?.t0),
      t1 = K?.t1 ?? h?.t1,
      isTool = /^tool/.test(out.hold),
      flat = /^(push|cushion|steady)/.test(out.hold);
    const since = Number.isFinite(t0) ? t - t0 : 9;
    //
    if (s?.web != null && handles && (SH.follow || K?.follow)) {
      try {
        const S = gripAt(t, side),
          H = allHandles(t, K.on).find((q) => q.key === s.web),
          w = H && webAt(H, S.point);
        if (w) {
          let d = sub(w.p, S.point);
          d = madd(d, w.axis, -dot(d, w.axis));
          const l = len(d),
            most = K.follow || SH.follow;
          if (l > 0.0015) {
            const k = (Math.min(l, most) / l) * (1 - sstep(0.1, 0.16, l));
            out.shift = mul(C(apT(rotOfM(S.wrist), d)), k);
          }
        }
      } catch {}
    }
    //
    if (isTool) {
      let tr = K?.trigger ?? o.trigger ?? body.perf?.trigger;
      if (typeof tr === 'function') tr = tr(t, side);
      if (typeof tr !== 'number') {
        if (!drives.has(K || 0)) {
          const a = Math.max(Number.isFinite(t0) ? t0 : 0, 0),
            b = Math.min(Number.isFinite(t1) ? t1 : T, T);
          const fits = (sp) => {
            const f = (sp || []).filter((q) => q[1] > a + 0.2 && q[0] < b - 0.2);
            return f.length ? f : null;
          };
          let sp =
            fits(driveSpans(K, body.perf, events, who0, null)) ||
            fits(routeDrive(route, E)) ||
            fits(driveSpans(null, null, null, who0, route?.beats));
          if (!sp && SH.trigger) {
            if (Array.isArray(SH.trigger)) sp = fits([SH.trigger]);
            else if (typeof SH.trigger === 'function') sp = fits([SH.trigger(E)]);
            else
              try {
                sp = stillSpan(
                  (u) => {
                    const W = gripAt(u, side)?.wrist;
                    return W ? [W[12], W[13], W[14]] : null;
                  },
                  a,
                  b,
                );
              } catch {
                sp = null;
              }
          }
          drives.set(K || 0, sp);
        }
        const sp = drives.get(K || 0),
          d = PACE.trigger * slow;
        //
        tr = sp
          ? clamp(
              inSpans(
                sp.map((q) => (q[0] <= 0.05 ? [-9, q[1]] : q)),
                t,
                d,
                d,
              ),
            )
          : 0;
        //
        if (sp && SH.tool) out.trigger = lerp(-0.4, 1, tr);
        else if (tr > 0) out.trigger = tr;
      } else out.trigger = tr;
      if (SH.tool && out.trigger > 0) out.strain = out.trigger * amp * (0.45 + 0.06 * Math.sin(t * 3.1 + ph));
      return;
    }
    let st = K?.strain ?? K?.effort ?? K?.load;
    if (typeof st === 'function') st = st(t);
    if (typeof st !== 'number') {
      //
      const fresh = Number.isFinite(t0) && t0 > 0.05,
        on = fresh ? (pace && Number.isFinite(pace.a1) ? t - pace.a1 + 0.15 : since - 0.2) : 9;
      st = fresh ? 0.6 * takeUp(on / slow) * amp : 0;
      if (SH.strain) {
        effort ||=
          SH.effort ||
          ((e) => (e.length ? e : effortSpans(null, null, who0, route?.beats)))(effortSpans(body.perf, events, who0));
        const named = effort.some((q) => q[1] > (t0 ?? 0) && q[0] < (t1 ?? T))
          ? clamp(
              inSpans(
                effort.map((q) => (q[0] <= 0.05 ? [-9, q[1], q[2]] : q)),
                t,
                PACE.rise * slow,
                PACE.fall * slow,
              ),
              -0.5,
              1,
            )
          : sstep(0, PACE.rise * slow, on);
        let ld = 0;
        try {
          ld = handles?.load ? clamp(handles.load(t), 0, 1.3) : 0;
        } catch {}
        st +=
          SH.strain * amp * (0.25 + 0.6 * Math.max(named, ld)) +
          0.08 * amp * (Math.sin(t * 1.2 + ph) + 0.5 * Math.sin(t * 1.9 + 2 * ph)) * (0.4 + 0.6 * Math.max(0, named));
      }
    }
    if (flat) {
      if (SH.strain && /^cushion/.test(out.hold)) {
        const k = clamp(st, -0.5, 1.5) * 0.1;
        out.fingers = { index: k, middle: k, ring: k, little: k };
      }
      return;
    }
    if (Math.abs(st) > 0.01) out.strain = clamp(st, -0.6, 1.4);
  };
  g.adjust = o.after ? (t, inp) => o.after(t, adjust(t, inp)) : adjust;
  const warm = () => {
    if (o.warm === false) return;
    for (const K of body.perf?.contacts || [])
      if (K.hand === i && K.sol?.seat) {
        const st = K.sol.seat;
        if (o.holdOf) {
          const tm = mid(K),
            S = gripAt(tm, side);
          if (body.state(tm).P.arm[i].hold?.contact !== K) continue;
          //
          if (
            o.late &&
            !tools().length &&
            !o.tool &&
            (/pgt|driver/i.test(String(K.on || '')) || CANON(S.kind) === 'tool' || SH.tool)
          )
            continue;
          seatFor(K, o.holdOf(tm, K));
        } else {
          const hold = st.kind === 'fixed' ? K.hold || K.kind : st.name;
          if (hold && g.inner.def(hold)) seatFor(K, hold);
        }
      }
  };
  const refit = () => {
    if (findTool()) {
      per.clear();
      loose = undefined;
      g.bound.tool = tool;
      g.inner.flush();
      warm();
    }
  };
  g.bound = { id, side, tool, shot: o.shot || null, energy: E };
  Object.defineProperty(g.bound, 'ctx', {
    value: { body, who: who0, i, gripAt, T: () => T, cam: () => cam, surfaces: o.surfaces, more: null },
  });
  if (o.late)
    Object.defineProperty(g.bound, 'late', {
      value: (list, hs, cm, more = {}) => {
        movers = list || movers;
        g.bound.ctx.more = more;
        if (more.duration > 0) T = more.duration;
        if (more.energy > 0) g.bound.energy = E = energyOf(more.energy);
        if (more.events) events = more.events;
        if (more.route) route = more.route;
        effort = null;
        drives.clear();
        paces.clear();
        const newCam = typeof cm === 'function' && cm !== cam && !cheap;
        if (newCam) cam = cm;
        if (typeof hs !== 'function') hs = handles;
        if (newCam || (typeof hs === 'function' && hs !== handles)) {
          handles = hs;
          per.clear();
          loose = undefined;
          g.inner.flush();
          if (!findTool()) warm();
          else {
            g.bound.tool = tool;
            warm();
          }
        } else refit();
      },
    });
  g.inner.flush();
  warm();
}
