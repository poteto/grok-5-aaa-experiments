import { makeRng, clamp, lerp } from '../../core/geo.js';
import { V2 } from '../hero/looks.js';

export const HOUSES = {
  'cottage-east': { k: 0.25, trim: 0.4, relief: 0.1, con: 0.5 },
  'boathouse-red': {
    k: 0.4,
    trim: 0.8,
    relief: 0.25,
    con: 0.4,
    faces: {
      E: {
        zone: [
          [0.15, 1.15, 1, 2.0],
          [3.7, 4.6, 0.9, 1.7],
        ],
        fix: [[1.75, 2.4, 2.3, 1]],
        wet: [
          [0.7, 0.6, 0.75],
          [3.3, 0.6, 0.7],
          [5.1, 0.4, 0.6],
        ],
        grey: [
          [1.25, 1.75, 1],
          [3.95, 4.6, 1],
        ],
        run: [
          [2.9, 2.2, 2, 1],
          [1.3, 1.4, 1, 0.9],
          [4.1, 1.6, 2, 0.9],
        ],
        proud: [
          [0.8, 0.03],
          [3.2, 0.028],
          [4.3, 0.03],
          [3.6, 0.025],
        ],
      },
      S: {
        zone: [
          [0.2, 1.3, 1, 1.6],
          [3.7, 4.4, 0.8, 1.4],
        ],
        fix: [[4.5, 5.15, 0, -1]],
        wet: [
          [0.8, 0.6, 0.7],
          [3.9, 0.5, 0.65],
        ],
        grey: [[1.6, 2.2, 1]],
        run: [[1.5, 1.0, 2, 0.8]],
        sill: [1, 0.6],
      },
    },
  },
  'boathouse-h1': {
    k: 1,
    trim: 1,
    relief: 0.9,
    con: 0.85,
    faces: {
      E: {
        zone: [
          [0.15, 1.1, 1, 1.9],
          [4.7, 5.5, 0.8, 1.5],
        ],
        fix: [
          [1.62, 2.16, 2.5, 1],
          [3.78, 4.5, 1.7, -1],
        ],
        lap: [
          [0.1, 1.26, 0.75, 0.025],
          [4.86, 5.5, 1.2, 0.025],
        ],
        wet: [
          [0.55, 0.55, 0.8],
          [5.2, 0.45, 0.8],
          [2.8, 0.4, 0.55],
        ],
        grey: [
          [1.1, 1.6, 1],
          [4.5, 4.9, 0.9],
        ],
        run: [
          [2.75, 1.6, 2, 1],
          [1.35, 1.3, 1, 0.9],
        ],
        proud: [
          [0.8, 0.022],
          [4.95, 0.02],
          [3.6, -0.015],
        ],
        sill: [1, 0.9],
      },
    },
  },
  'boathouse-h2': { k: 1, trim: 1, relief: 1, off: ['S'] },
  'shed-point': {
    k: 1.1,
    trim: 1.2,
    relief: 1.0,
    con: 1.2,
    faces: {
      W: {
        zone: [
          [2.1, 3.0, 1, 1.9],
          [0.9, 1.6, 0.8, 0.8],
        ],
        fix: [[0.15, 0.65, 1.5, 1]],
        wet: [
          [2.6, 0.5, 0.7],
          [1.9, 0.4, 0.55],
        ],
        grey: [[0.75, 1.3, 1]],
        run: [[1.7, 1.3, 2, 1]],
        proud: [
          [2.4, 0.022],
          [2.8, -0.015],
        ],
        sill: [1, 0.7],
      },
    },
  },
  'cottage-meadow': {
    k: 0.95,
    trim: 0.65,
    relief: 0.5,
    con: 1.1,
    faces: {
      E: {
        zone: [
          [0.15, 0.9, 1, 1.7],
          [3.2, 3.8, 0.8, 1.3],
        ],
        fix: [[0.95, 1.4, 1.9, 1]],
        wet: [
          [0.5, 0.5, 0.65],
          [3.5, 0.45, 0.6],
        ],
        grey: [[2.75, 3.2, 0.9]],
        run: [
          [2.3, 1.6, 2, 1],
          [3.0, 1.2, 1, 0.9],
        ],
        proud: [
          [0.6, 0.014],
          [3.5, 0.014],
        ],
        sill: [1, 0.8],
      },
      S: {
        zone: [
          [0.1, 0.9, 0.8, 1.5],
          [4.6, 5.2, 0.7, 1.4],
        ],
        fix: [[6.6, 7.2, 0, -1]],
        wet: [
          [0.5, 0.6, 0.65],
          [6.0, 0.5, 0.55],
        ],
        grey: [[2.1, 2.8, 0.9]],
        run: [[4.95, 1.0, 2, 0.9]],
        sill: [0.8, 1],
      },
    },
  },
  'house-big': {
    k: 0.85,
    trim: 0.7,
    relief: 0.4,
    con: 1.05,
    faces: {
      S: {
        zone: [
          [3.0, 3.7, 0.9, 1.9],
          [8.4, 9.7, 1, 1.8],
          [0.1, 0.8, 0.8, 1.6],
        ],
        fix: [
          [3.8, 4.4, 0, -1],
          [0.9, 1.6, 0, 1],
        ],
        wet: [
          [3.3, 0.5, 0.7],
          [9.0, 0.8, 0.75],
          [0.5, 0.6, 0.7],
        ],
        grey: [[6.2, 6.8, 1]],
        run: [
          [5.9, 1.2, 2, 1],
          [8.8, 1.2, 2, 1],
        ],
        sill: [1.1, 0.7],
      },
    },
  },
  'shed-h3': { k: 1, trim: 1, relief: 1 },
  'shed-h4': { k: 0.95, trim: 0.9, relief: 0.8 },
  'shed-long': { k: 0.95, trim: 0.9, relief: 0.9 },
  'cottage-e4': { k: 0.75, trim: 0.6, relief: 0.4 },
  'house-upper': { k: 0.12, trim: 0.08, relief: 0 },
  'house-harbor': { k: 0.12, trim: 0.08, relief: 0 },
  'house-harbor-wing': { k: 0.12, trim: 0.08, relief: 0 },
  'house-hill': { k: 0.18, trim: 0.12, relief: 0 },
  'house-hill-wing': { k: 0.18, trim: 0.12, relief: 0 },
  'cottage-lawn': { k: 0.15, trim: 0.1, relief: 0 },
};

if (V2)
  HOUSES['boathouse-red'] = {
    k: 0.6,
    trim: 0.35,
    relief: 0.25,
    con: 0.6,
    faces: {
      E: {
        zone: [
          [0.1, 1.3, 0.9, 1.5],
          [4.4, 5.3, 0.6, 1.0],
        ],
        fix: [],
        wet: [
          [1.1, 0.6, 0.6],
          [3.6, 0.5, 0.5],
        ],
        grey: [
          [0.2, 0.9, 0.8],
          [3.4, 3.9, 0.7],
        ],
        run: [
          [2.9, 1.8, 2, 0.9],
          [4.2, 1.1, 1, 0.7],
        ],
        proud: [
          [0.8, 0.025],
          [3.2, 0.022],
        ],
      },
      N: {
        zone: [
          [0.1, 1.2, 0.8, 1.3],
          [4.0, 4.9, 0.7, 1.0],
        ],
        fix: [],
        lap: [],
        wet: [
          [0.8, 0.6, 0.6],
          [4.3, 0.5, 0.5],
        ],
        grey: [[1.0, 1.5, 0.7]],
        run: [
          [1.3, 1.2, 2, 0.8],
          [4.4, 0.9, 1, 0.7],
        ],
      },
      S: HOUSES['boathouse-red'].faces.S,
    },
  };

export const wxOf = (o) => {
  const v = o && o.wx;
  return v === undefined || v === null ? 1 : Math.max(0, +v || 0);
};

export function houseWx(house, sev) {
  const H = (house && HOUSES[house.id]) || {};
  const humble = house && house.kind !== 'cottage';
  const k = H.k ?? (humble ? clamp(0.35 + (sev - 0.3) * 1.1, 0.35, 1) : clamp(0.2 + (sev - 0.2) * 1.1, 0.15, 0.65));
  return {
    H,
    k,
    trim: H.trim ?? k * (humble ? 0.95 : 0.65),
    relief: H.relief ?? (humble ? clamp((k - 0.3) * 1.4) : 0.3 * k),
  };
}

export function weatherPlan(P, house, L, wx) {
  if (L.W !== undefined) return L.W;
  L.W = null;
  if (!(wx > 0)) return null;
  const S = houseWx(house, L.sev);
  if (S.H.off && S.H.off.includes(P.side)) return null;
  if ((P.eave ?? 0.35) > 1.2) return null;
  const { nb, n, pitch, sty, members, footAt, top } = L;
  const R = makeRng(L.seed * 13 + 7919),
    R2 = makeRng(L.seed * 5 + 101);
  const base0 = members.map((m) => ({
    val: m.val,
    fade: m.fade,
    wear: m.wear,
    damp: m.damp,
    fresh: m.fresh,
    splice: m.splice,
    low: m.low,
  }));
  const A = (S.H.faces && P.side && S.H.faces[P.side]) || {};
  const k = S.k,
    w = P.w,
    hE = P.hEave || P.h;
  const gable = P.h - hE > 0.5;
  const joint = (P.wx && P.wx.joint) || 0;
  const ops = P.ops || [];
  const isWin = (o) => o.kind === 'window' || o.kind === 'vent';
  const wins = ops.filter(isWin),
    doors = ops.filter((o) => !isWin(o));
  const snap = (x) => clamp(Math.round(x / pitch), 0, nb);
  const free = [];
  {
    let x = 0;
    for (const o of [...ops].sort((a, b) => a.x0 - b.x0)) {
      if (o.y0 - footAt(o.x) > 1.6) continue;
      if (o.x0 - x > 0.4) free.push([x, o.x0]);
      x = Math.max(x, o.x1);
    }
    if (w - x > 0.4) free.push([x, w]);
  }
  if (!free.length) free.push([0, w]);
  const spot = (len, avoid = []) => {
    for (let t = 0; t < 8; t++) {
      const f = free[Math.floor(R() * free.length)],
        l = Math.min(len, f[1] - f[0]);
      const a = f[0] + (f[1] - f[0] - l) * R();
      if (t === 7 || !avoid.some((q) => a < q[1] + 0.3 && a + l > q[0] - 0.3)) return [a, a + l];
    }
  };
  let zones = A.zone;
  if (!zones) {
    zones = [];
    const nz = Math.max(1, Math.round(w / 4.5 + R() * 0.6 - 0.3));
    for (let i = 0; i < nz; i++) {
      const len = R.range(0.6, 1.5),
        reach = R.range(1.2, 2.3) * (0.7 + 0.3 * k),
        amt = R.range(0.8, 1);
      let z;
      if (i === 0 && R() < 0.6) z = R() < 0.5 ? [0, Math.min(len, w * 0.4)] : [Math.max(w - len, w * 0.6), w];
      else if (doors.length && R() < 0.5) {
        const o = R.pick(doors);
        z = R() < 0.5 ? [Math.max(0, o.x0 - len), o.x0] : [o.x1, Math.min(w, o.x1 + len)];
      } else z = spot(len, zones);
      zones.push([z[0], z[1], amt, reach]);
    }
  }
  let fixes = A.fix;
  if (!fixes) {
    fixes = [];
    const nf = k < 0.4 ? 0 : Math.floor((w / 5) * 1.1 * k + R() * 0.9);
    for (let i = 0; i < nf; i++) {
      const [a, b] = spot(pitch * R.int(2, 5), [...fixes, ...zones.slice(0, 1)]);
      fixes.push([a, b, R() < 0.3 ? 0 : R.range(1.0, 2.2), R() < 0.6 ? 1 : -1]);
    }
  }
  let wets = A.wet;
  if (!wets) {
    wets = [];
    const nw = Math.max(1, Math.round(w / 3.2 + R() * 0.5));
    for (let i = 0; i < nw; i++) {
      let x = ((i + R.range(0.15, 0.85)) / nw) * w;
      if (i === 0 && zones[0] && R() < 0.7) x = lerp(zones[0][0], zones[0][1], R.range(0.3, 0.7));
      wets.push([x, R.range(0.35, 0.8), R.range(0.5, 0.8) * (0.75 + 0.3 * k)]);
    }
  }
  let greys = A.grey;
  if (!greys) {
    greys = [];
    const ng = Math.floor(w / 2.5 + R());
    for (let i = 0; i < ng; i++) {
      const a = R() * w;
      greys.push([a, a + pitch * R.int(2, 5), R.range(0.7, 1)]);
    }
  }
  const col = new Array(nb);
  for (let i = 0; i < nb;) {
    const len = Math.min(nb - i, 3 + Math.floor(R() * R() * 8));
    const g = R() < 0.45 ? (R() < 0.5 ? -1 : 1) * R.range(0.6, 1) : R.jit(0.35);
    const gt = R.jit(1),
      gw = R.range(0.8, 1.2),
      gj = R.range(0.6, 1.4),
      gs = R.jit(1),
      gh = R2.jit(1);
    for (let j = 0; j < len; j++) col[i + j] = { g, gt, gw, gj, gs, gh };
    i += len;
  }
  const tall = new Set();
  for (const [c, r] of wets) {
    const k0 = clamp(Math.floor((c + R.jit(r * 0.5)) / pitch), 0, nb - 1);
    tall.add(k0);
    if (r > 0.55 && R() < 0.5) tall.add(clamp(k0 + (R() < 0.5 ? 1 : 2), 0, nb - 1));
  }
  const wetAt = (x) => {
    let h = 0;
    for (const [c, r, hh] of wets) {
      const q = Math.abs(x - c) / r;
      if (q < 1.5) h = Math.max(h, hh * (1 - 0.45 * q * q));
    }
    return h;
  };
  const M = members.map((m) => {
    const kk = Math.min(m.k, nb - 1),
      c = col[kk],
      x = m.cx;
    const own = R.gauss(),
      H = m.top - m.foot;
    let z = 0,
      reach = 0;
    for (const q of zones) {
      const rim = Math.min(x - q[0], q[1] - x);
      if (rim < -pitch * 0.6) continue;
      if (rim < 0 && R() < 0.6) continue;
      if (q[2] > z) {
        z = q[2];
        reach = (q[3] ?? 2) * (0.6 + 0.4 * clamp(rim / 0.4));
      }
    }
    let grey = 0;
    for (const q of greys) if (x >= q[0] && x <= q[1]) grey = Math.max(grey, q[2] * R.range(0.6, 1.2));
    const base = (0.15 + 0.2 * k) * R.range(0.7, 1.3);
    let tide = Math.max(base, wetAt(x) * c.gw * R.range(0.7, 1.25));
    const isTall = tall.has(kk) && (!m.cover || sty === 1);
    if (isTall) tide = Math.max(tide, 0.5) * R.range(1.5, 1.9);
    tide = Math.min(tide, Math.max(0.25, H * 0.45));
    if (grey > 0) tide = Math.min(tide, 0.3);
    const amp = 0.6 + 0.6 * z;
    const worn = z > 0 ? (isTall ? 0 : R() < 0.45 ? R.range(0.7, 1) : R.range(0, 0.3)) : 0;
    return {
      val: c.g * 0.12 * amp + own * (0.035 + 0.06 * z),
      fade: c.g * 0.5 * amp + own * 0.15 + (m.cover ? 0.12 : 0),
      wear: worn,
      tide,
      zone: z,
      reach: reach * c.gw * R.range(0.75, 1.2),
      grey,
      wet: clamp((tide - 0.3) / 0.4) * (isTall ? 1 : R.range(0.75, 1)),
      fix: 0,
      tint: 0,
      lowfix: 0,
      lowtint: 0,
      lowval: 0,
      runY: -9,
      runL: 0,
      runA: 0,
      hue: c.gh,
      proud: 0,
      twist: 0,
      lap: 0,
      tilt: c.gt * (0.4 + 0.8 * z),
      joint: c.gj * (0.65 + 0.9 * z),
      shel: c.gs * 0.7 + own * 0.5,
    };
  });
  for (const key of ['val', 'fade', 'tilt', 'hue']) {
    let s = 0;
    for (const e of M) s += e[key];
    s /= n;
    for (const e of M) e[key] -= s;
  }
  const each = (a, b, fn) => {
    const k0 = snap(a),
      k1 = Math.max(k0 + 1, snap(b));
    for (const m of members) {
      const inR = m.cover
        ? (m.k > k0 && m.k < k1) || (sty === 1 && m.k === k1 && k1 < nb && k1 - k0 < 3)
        : m.k >= k0 && m.k < k1;
      if (inR) fn(m, M[m.i]);
    }
  };
  if (k >= 0.5)
    for (const m of members) {
      if (m.low) {
        m.splice = -1;
        m.low = null;
      }
      if (m.fresh > 0) {
        m.fresh = 0;
        m.wear = 0.8;
        m.damp = 0.9;
        m.fade = 0;
      }
    }
  for (const [a, b, tp, tint] of fixes) {
    const y0 = footAt((a + b) / 2) + tp;
    each(a, b, (m, e) => {
      e.joint = 0.6;
      e.tilt *= 0.2;
      e.grey = 0;
      e.tide *= 0.5;
      e.wet *= 0.4;
      const tv = R.jit(0.03) - 0.02;
      if (tp > 0 && y0 < m.top - 0.4) {
        m.splice = y0;
        m.low = {
          fresh: 0.8,
          wear: 0.05,
          fade: -0.35,
          val: -0.03,
          damp: 0.4,
          lib: Math.floor(R() * 15),
          off: R(),
          flip: 1,
        };
        e.lowfix = 1;
        e.lowtint = tint;
        e.lowval = tv;
        e.lap = 0.02;
      } else {
        m.splice = -1;
        m.low = null;
        m.fresh = 0.8;
        e.fix = 1;
        e.tint = tint;
        e.val = tv;
        e.fade = 0;
        e.wear = 0;
        e.zone = 0;
      }
    });
  }
  const rel = S.relief;
  let laps = A.lap;
  if (!laps) {
    laps = [];
    if (!A.zone && rel > 0.5 && !joint && R2() < 0.6) {
      const z = zones[0] || [0, w],
        len = R2.range(1.0, 2.2),
        a = clamp(lerp(z[0], z[1], 0.5) - len / 2, 0, Math.max(0, w - len));
      laps.push([a, a + len, footAt(a + len / 2) + R2.range(0.8, 1.6), R2.range(0.02, 0.03)]);
    }
  }
  for (const [a, b, y, d] of laps) {
    const tv = R2.jit(0.08),
      tf = R2.jit(0.3);
    each(a, b, (m, e) => {
      if (e.fix || e.lowfix || y > m.top - 0.35 || y < m.foot + 0.35) return;
      if (ops.some((o) => m.cx > o.x0 - 0.1 && m.cx < o.x1 + 0.1 && y > o.y0 - 0.15 && y < o.y1 + 0.15)) return;
      m.splice = y;
      m.low = {
        fresh: 0,
        wear: m.wear,
        fade: m.fade,
        val: m.val,
        damp: m.damp,
        lib: (m.lib + 6) % 15,
        off: R2(),
        flip: -m.flip,
      };
      e.lap = d;
      e.lowval = tv + R2.jit(0.03);
      e.lowfade = tf;
    });
  }
  const raised = (x) => {
    const kk = clamp(Math.floor(x / pitch), 0, nb - 1);
    return sty === 2 ? kk : nb + clamp(Math.round(x / pitch), 1, Math.max(1, nb - 1));
  };
  let prouds = A.proud;
  if (!prouds) {
    prouds = [];
    const np = Math.round(nb * 0.12 * rel);
    for (let i = 0; i < np; i++) {
      const z = zones.length && R() < 0.7 ? R.pick(zones) : [0, w];
      prouds.push([R.range(z[0], z[1]), (R() < 0.75 ? 1 : -0.7) * R.range(0.8, 1.2)]);
    }
  } else prouds = prouds.map(([x, d]) => [x, d / 0.025]);
  if (rel > 0 && n > 2)
    prouds.forEach(([x, d], i) => {
      const e = M[raised(x)];
      if (!e || e.fix || e.lowfix) return;
      e.proud = d;
      e.rank = i / prouds.length;
      e.twist = R() < 0.6 ? R.range(0.4, 1) : 0;
    });
  let jm = 0;
  for (const e of M) jm += e.joint;
  jm /= n;
  for (const e of M) {
    e.joint = lerp(1, e.joint / jm, Math.min(1, 0.4 + rel));
    e.tilt *= 0.5 + 0.5 * rel;
  }
  {
    let s = 0;
    for (const e of M) s += e.tilt;
    s /= n;
    for (const e of M) e.tilt -= s;
  }
  const faces =
    sty === 1
      ? members.filter((m) => !m.cover || (m.k > 0 && m.k < nb)).sort((a, b) => a.cx - b.cx)
      : members.slice(0, nb);
  const step = sty === 1 ? pitch / 2 : pitch;
  const faceAt = (x) => {
    let b = 0;
    for (let i = 1; i < faces.length; i++) if (Math.abs(faces[i].cx - x) < Math.abs(faces[b].cx - x)) b = i;
    return b;
  };
  const setRun = (m, y, len, amt) => {
    const e = M[m.i];
    for (const o of ops)
      if (m.cx > o.x0 - 0.03 && m.cx < o.x1 + 0.03) {
        if (y > o.y0 && y < o.y1) return;
        if (o.y1 <= y) len = Math.min(len, y - o.y1);
      }
    len = Math.min(len, y - m.foot + 0.2);
    if (len < 0.2 || (e.runA > 0 && e.runL * e.runA > len * amt)) return;
    e.runY = y;
    e.runL = len;
    e.runA = amt;
  };
  const source = (x, y, len, cnt, amt, dir = 1) => {
    const i0 = faceAt(x),
      cnt2 = sty === 1 ? cnt + 1 : cnt;
    for (let j = 0; j < cnt2; j++) {
      const i = i0 + (j === 0 ? 0 : j === 1 ? dir : -dir),
        m = faces[i];
      if (!m) continue;
      const yy = y < 0 ? m.top + 0.05 : y,
        l = j ? len * R.range(0.4, 0.7) : len,
        a = j ? amt * 0.8 : amt;
      setRun(m, yy, l, a);
      if (sty === 0 && j === 0) {
        const b = members[nb + clamp(m.k + (dir > 0 ? 1 : 0), 0, nb)];
        setRun(b, y < 0 ? b.top + 0.05 : y, l * 0.8, a * 0.8);
      }
    }
  };
  for (const o of wins) {
    const cw = o.casing ?? (o.trim ? (o.trim.w ?? 0.1) : P.trim ? P.trim.w : 0.08);
    const y = o.y0,
      room = y - footAt(o.x);
    if (room < 0.25) continue;
    let [l, r] = A.sill || [R.range(0.7, 1.1), R.range(0.2, 1)];
    if (!A.sill && R() < 0.5) [l, r] = [r, l];
    const sc = A.sill ? 1 : 0.65 + 0.45 * k;
    const L0 = 0.6 + 0.8 * k;
    if (l > 0.4) source(o.x0 - cw * 0.5 + step * 0.2, y, L0 * (0.5 + 0.6 * l), l > 0.7 ? 2 : 1, Math.min(1, l * sc), 1);
    if (r > 0.4)
      source(o.x1 + cw * 0.5 - step * 0.2, y, L0 * (0.5 + 0.6 * r), r > 0.7 ? 2 : 1, Math.min(1, r * sc), -1);
  }
  if (A.run) for (const [x, len, cnt, amt] of A.run) source(x, -1, len, cnt, amt, 1);
  else {
    const nr = Math.floor((w / (gable ? 5 : 4.5)) * (0.3 + 0.8 * k) + R() * 0.7);
    for (let i = 0; i < nr; i++) {
      const z = zones.length && R() < 0.5 ? R.pick(zones) : [0.3, w - 0.3];
      const x = clamp(R.range(z[0], z[1]), 0.2, w - 0.2);
      const y = joint > 0 && R() < 0.5 ? joint : -1;
      const len = (gable ? R.range(0.9, 1.6) : R.range(0.6, 1.1)) * (0.7 + 0.4 * k);
      source(x, y, len, R() < 0.5 ? 2 : 1, R.range(0.75, 1) * (gable ? 1 : 0.85), R() < 0.5 ? 1 : -1);
    }
  }
  for (const m of P.marks || []) source(m.x, m.y ?? -1, m.len || 1.2, 2, m.k || 0.8);
  return (L.W = {
    k: k * wx,
    rel: rel * Math.min(wx, 1.5),
    con: S.H.con ?? (sty === 2 ? 0.9 : 1),
    M,
    base: base0,
    dist: (house && house.dist) || 40,
  });
}

export function fitRelief(W, lu, lv, ln) {
  const px = clamp(W.dist, 15, 80) * 0.0006;
  const lit = ln > 0.05,
    tanH = Math.abs(lu) / Math.max(ln, 0.1);
  const need = lit ? (1.5 * px) / Math.max(tanH, 0.05) : 1;
  const use = 1 - clamp((need - 0.045) / 0.02);
  const rake = clamp((tanH - 1.6) / 1.4);
  const depth = clamp(need * 1.2, 0.01, 0.036);
  const share = 1 - 0.6 * rake;
  const out = W.M.map((e) =>
    e.proud && use > 0.05 && e.rank < share
      ? e.proud * depth * Math.min(1, 0.4 + use) * Math.min(1, 0.5 + W.rel * 0.6)
      : 0,
  );
  const tiltK = 0.09 * clamp(lit ? tanH : 1, 1.1, 1.6);
  return { hueK: lerp(0.45, 0.25, use), proud: out, rake, tiltK, lapK: lerp(1.25, 0.8, use) * (1 - 0.5 * rake) };
}
