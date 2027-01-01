const D2R = Math.PI / 180,
  TAU = Math.PI * 2;

const SHAPE = {
  checklist: {
    w: 0.04,
    clear: 40,
    seat: 0.004,
    pivot: 0.015,
    body: [
      [0.0625, -0.056, 0.056, 0.003, 0.029],
      [0.049, -0.066, -0.04, 0.004, 0.032],
    ],
  },
  wristMirror: { w: 0.045, clear: 40, seat: 0.003, pivot: 0.015, body: [[0.046, -0.037, 0.037, -0.001, 0.019]] },
};
const BUCKLE = 150,
  TAIL = 115;
const KEEP = 0.008;
const GOAL = 0.003;
const ROOM = 0.006;
const STEP = 5,
  RATE = 8,
  BINS = 72,
  CELL = 0.003,
  SLIDE = 0.01;

const SEATS = [
  [0, 0, 0],
  [0, 6, 5],
  [0, 10, 9],
  [0.01, 0, 10],
  [0, 14, 14],
  [0.01, 10, 17],
  [0.01, 14, 22],
];
const wrap = (a) => a - TAU * Math.round(a / TAU);
const wrapD = (a) => a - 360 * Math.round(a / 360);
/*                                                                                                 */
function gather(body, D, k, s, dur) {
  const soft = body.suit.soft,
    seg = soft.segs.find((q) => q.piece === 'arm' + k);
  if (!seg) return null;
  const O = new Float32Array(soft.P.length),
    { rows, cols, W, base, S } = seg,
    L = new Float32Array(rows * W * 3);
  const bins = Array.from({ length: BINS }, () => []),
    frames = [],
    n = Math.max(8, Math.ceil(dur * RATE));
  const sub = cols < 32 ? 2 : 1,
    seen = new Set(),
    other = k === 'L' ? 'R' : 'L';
  const take = (x, y, z, pad) => {
    if (y > 0.08 + SLIDE || y < -0.08) return;
    const r2 = x * x + z * z;
    if (r2 > 0.04 || r2 < 0.0049) return;
    const key = (Math.floor(x / CELL) + 128) * 65536 + (Math.floor(y / CELL) + 128) * 256 + Math.floor(z / CELL) + 128;
    if (seen.has(key)) return;
    seen.add(key);
    bins[Math.floor((Math.atan2(x, z) / TAU + 1) * BINS) % BINS].push(x, y, z, pad);
  };
  for (let f = 0; f <= n; f++) {
    const st = body.state((dur * f) / n),
      m = st.G['cuff' + k],
      bones = st.P.B;
    soft.pose(seg, st.P, O);
    for (let v = 0; v < rows * W; v++) {
      const o = (base + v) * 3,
        x = O[o] - m[12],
        y = O[o + 1] - m[13],
        z = O[o + 2] - m[14];
      L[v * 3] = m[0] * x + m[1] * y + m[2] * z;
      L[v * 3 + 1] = -(m[4] * x + m[5] * y + m[6] * z + s);
      L[v * 3 + 2] = m[8] * x + m[9] * y + m[10] * z;
    }
    for (let j = 0; j < rows; j++) {
      const pad = ROOM * Math.max(0, Math.min(1, (D.upper + 0.06 - S[j]) / 0.08));
      for (let i = 0; i < cols; i++) {
        const a = (j * W + i) * 3;
        take(L[a], L[a + 1], L[a + 2], pad);
        if (sub > 1 && j + 1 < rows) {
          const b = a + 3,
            c = a + W * 3,
            d = c + 3;
          for (let p = 0; p < sub; p++)
            for (let q = p ? 0 : 1; q < sub; q++) {
              const u = q / sub,
                v = p / sub,
                g = (e) => (L[a + e] * (1 - u) + L[b + e] * u) * (1 - v) + (L[c + e] * (1 - u) + L[d + e] * u) * v;
              take(g(0), g(1), g(2), pad);
            }
        }
      }
    }
    if (f % 3 === 0) {
      const P = (q) => bones[q].p,
        w = P('hand' + other),
        e = P('farm' + other);
      const caps = [
        [e, w, 0.085],
        [P('uarm' + other), e, 0.1],
        [w, [0, 1, 2].map((i) => w[i] + (w[i] - e[i]) * 0.5), 0.055],
      ];
      for (const q of ['L', 'R']) caps.push([P('thigh' + q), P('shin' + q), 0.13]);
      frames.push({ m: Float32Array.from(m), M: Float32Array.from(st.M), caps });
    }
  }
  return { bins: bins.map((b) => Float32Array.from(b)), frames };
}
/*                                                                                 */
function intrusion(bins, boxes, a, r, stop = 1, ds = 0, tilt = 0, piv = 0) {
  const fx = Math.sin(a),
    fz = Math.cos(a),
    ct = Math.cos(tilt * D2R),
    sn = Math.sin(tilt * D2R);
  let hx = 0,
    z0 = 1;
  for (const b of boxes) {
    hx = Math.max(hx, b[0]);
    z0 = Math.min(z0, r + b[3]);
  }
  const span = Math.ceil(((Math.atan2(hx + ROOM, z0 - ROOM) + 0.05) / TAU) * BINS),
    c = Math.floor((wrap(a) / TAU + 1) * BINS);
  let d = 0;
  for (let q = -span; q <= span; q++) {
    const P = bins[(((c + q) % BINS) + BINS) % BINS];
    for (let i = 0; i < P.length; i += 4) {
      const x = P[i],
        z = P[i + 2],
        pad = P[i + 3],
        X = Math.abs(x * fz - z * fx) - pad;
      if (X > hx) continue;
      let y = P[i + 1] - ds,
        Z = x * fx + z * fz - r;
      if (tilt) {
        const py = y - piv;
        y = py * ct - Z * sn + piv;
        Z = Z * ct + py * sn;
      }
      Z += pad;
      for (const b of boxes) {
        const up = Z - b[3];
        if (up <= d || Z > b[4] + 0.06) continue;
        const v = Math.min(up, b[0] - X, y - b[1] + pad, b[2] - y + pad);
        if (v > d) {
          d = v;
          if (d > stop) return d;
        }
      }
    }
  }
  return d;
}
const toWorld = (m, x, y, z) => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
];
function segGap(p, a, b, r) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2],
    l = dx * dx + dy * dy + dz * dz;
  const t =
    l > 1e-12 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy + (p[2] - a[2]) * dz) / l)) : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t, p[2] - a[2] - dz * t) - r;
}
function boxGap(p, c, h) {
  const x = Math.abs(p[0] - c[0]) - h[0],
    y = Math.abs(p[1] - c[1]) - h[1],
    z = Math.abs(p[2] - c[2]) - h[2];
  return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0);
}
/*                                                                                         */
function gapAround(frames, b, r, s, a, D, hull) {
  const fx = Math.sin(a),
    fz = Math.cos(a);
  let g = 1;
  for (const F of frames)
    for (const X of [-b[0], 0, b[0]])
      for (const Y of [b[1], b[2]])
        for (const h of [b[3], b[4]]) {
          const Z = r + h,
            p = toWorld(F.m, fx * Z + fz * X, -Y - s, fz * Z - fx * X);
          g = Math.min(
            g,
            boxGap(p, [0, 0.25, 0], [0.2, 0.3, 0.16]),
            boxGap(p, [0, D.chest[1] - 0.02, 0.22], [0.15, 0.08, 0.07]),
            boxGap(p, [0, 0.17, 0.22], [0.17, 0.08, 0.07]),
          );
          for (const c of F.caps) g = Math.min(g, segGap(p, c[0], c[1], c[2]));
          if (hull > 1) {
            const w = toWorld(F.M, p[0], p[1], p[2]);
            g = Math.min(g, Math.hypot(w[1], w[2]) - hull);
          }
        }
  return g;
}
/* 
                                                                                                           
                                                                          
                                                   
 */
export function clearWrist(body, D, name, k, fit, dur = 5, shot) {
  /*dfo*/
  const hit = dfoWrist(body, D, name, k, fit, dur, shot);
  if (hit !== undefined) return hit;
  return cw0(body, D, name, k, fit, dur, shot);
}
function cw0(body, D, name, k, fit, dur, shot) {
  /*/dfo*/
  try {
    const S0 = SHAPE[name];
    if (!S0 || !fit?.fwd || shot === 'lock' || !body.suit?.soft?.pose || typeof body.state !== 'function') return fit;
    const r = fit.r || 0.08,
      s = D.shoulder[1] - D.upper - fit.at[1];
    const G = gather(body, D, k, s, dur);
    if (!G) return fit;
    const a0 = Math.atan2(fit.fwd[0], fit.fwd[2]),
      hw = S0.w / 2;
    const room = Math.max(0, D.fore - 0.107 - hw - 0.004 - s);
    const depth = (deg, q, stop) => intrusion(G.bins, S0.body, a0 + deg * D2R, r, stop, q[0], q[1], S0.pivot);
    const d0 = depth(0, SEATS[0]);
    let turn = 0,
      seat = SEATS[0];
    if (d0 > KEEP) {
      const M0 = G.frames[0].M,
        hull = body.env?.hull > 1 && Math.hypot(M0[13], M0[14]) > body.env.hull ? body.env.hull : 0;
      const around = (deg, q) => gapAround(G.frames, S0.body[0], r, s + q[0], a0 + deg * D2R, D, hull);
      const need = Math.min(0.025, around(0, SEATS[0]));
      let best = 1e9,
        fall = { c: d0 * 1000 + 400, turn: 0, seat: SEATS[0] };
      for (const q of SEATS) {
        if (q[0] > room + 1e-6 || q[2] >= best) continue;
        for (let deg = 0; deg <= 180 && deg + q[2] < best; deg += STEP) {
          let hit = false;
          for (const sg of deg && deg < 180 ? [1, -1] : [1]) {
            const t = sg * deg,
              d = depth(t, q, Math.max(GOAL, d0));
            if (d >= d0) continue;
            const ok = d <= GOAL && depth(t + sg * 2 * STEP, q, GOAL) <= GOAL;
            if (!ok && d * 1000 + deg + q[2] + 400 >= fall.c) continue;
            const crowd = Math.max(0, need - around(t, q));
            if (ok && crowd <= 0) {
              best = deg + q[2];
              turn = t;
              seat = q;
              hit = true;
              break;
            }
            const c = (d + crowd) * 1000 + deg + q[2] + 400;
            if (c < fall.c) fall = { c, turn: t, seat: q };
          }
          if (hit) break;
        }
      }
      if (best === 1e9) {
        turn = fall.turn;
        seat = fall.seat;
      }
      if (Math.abs(turn) > 45 && d0 < 0.025) {
        turn = 0;
        seat = SEATS[0];
      }
    }
    const a = a0 + turn * D2R,
      [ds, tilt] = seat;
    const buckle = [[0.011, -hw - 0.003, hw + 0.003, 0.003, 0.009]],
      tail = [[0.025, -hw + 0.002, hw - 0.002, 0.004, 0.008]];
    const claspAt = (bu, ta, stop) =>
      Math.max(
        intrusion(G.bins, buckle, a - bu * D2R, r, stop, ds),
        intrusion(G.bins, tail, a - ta * D2R, r, stop, ds),
      );
    let clasp = null;
    const c0 = claspAt(BUCKLE, TAIL);
    if (c0 > KEEP * 0.75) {
      let cost = c0;
      for (const mir of [1, -1])
        for (let sh = 0; sh < 360; sh += 10) {
          const ta = wrapD(mir * TAIL + sh),
            bu = wrapD(mir * BUCKLE + sh);
          if (Math.abs(ta) < S0.clear + 18 || Math.abs(bu) < S0.clear + 10) continue;
          const extra = Math.abs(wrapD(ta - TAIL)) * 0.00002 + (mir < 0 ? 0.0005 : 0);
          if (extra >= cost) continue;
          const c =
            Math.max(claspAt(bu, ta, cost), claspAt(bu + 10, ta + 10, cost), claspAt(bu - 10, ta - 10, cost)) + extra;
          if (c < cost) {
            cost = c;
            clasp = [bu, ta];
          }
        }
    }
    if (!turn && !clasp && seat === SEATS[0]) return fit;
    return {
      ...fit,
      ...(ds ? { at: [fit.at[0], fit.at[1] - ds, fit.at[2]] } : {}),
      ...(turn ? { fwd: [+Math.sin(a).toFixed(3), 0, +Math.cos(a).toFixed(3)] } : {}),
      ...(tilt ? { tilt } : {}),
      ...(clasp ? { clasp } : {}),
    };
  } catch (e) {
    console.warn('gear: wrist fit', e?.message || e);
    return fit;
  }
}
/*                                                                                     */
export function claspOpts(fit, opts) {
  const o = {};
  for (const n in SHAPE) {
    const f = fit[n];
    if (!f?.clasp && !f?.tilt) continue;
    o[n] = {
      ...(typeof opts[n] === 'object' ? opts[n] : {}),
      ...(f.clasp ? { clasp: f.clasp } : {}),
      ...(f.tilt ? { tilt: f.tilt } : {}),
    };
  }
  return o;
}
/*                                                                                                                     */
export function seatBody(k, name, r, o, fn) {
  const S0 = SHAPE[name],
    z = r + S0.seat;
  if (!o.tilt) return k.at([0, 0, z], fn);
  const c = Math.cos(o.tilt * D2R),
    sn = Math.sin(o.tilt * D2R),
    p = S0.pivot;
  const y0 = -S0.w / 2 + 0.002,
    y1 = p - 0.004,
    rise = (y) => ((p - y) * sn) / c;
  const O = [
    [y0, -0.006],
    [y1, -0.006],
    [y1, rise(y1) + 0.001],
    [y0, rise(y0) + 0.001],
  ];
  k.basis([0, 0, z], [0, 1, 0], [0, 0, 1], [1, 0, 0], () => k.ext('web', O, -0.022, 0.022, 0.0015));
  return k.basis([0, p - p * c, z + p * sn], [1, 0, 0], [0, c, -sn], [0, sn, c], fn);
}
/*dfo*/

const DFO = {
  '8lhrvz.ox7nvz': { at: [0.215, 0.015000000000000022, -0.005], tilt: 14 },
  '198twf9.1uyilbz': 0,
  '1e76rai.lpx50y': { fwd: [0.337, 0, 0.941], tilt: 10 },
  'wfx2ll.nbscb9': 0,
  '22yam9.8lgljf': { at: [0.215, 0.015000000000000022, -0.005], fwd: [0.782, 0, 0.623], tilt: 10 },
  '11ngtsi.1hu04r6': 0,
  's1i3h5.ofqwv3': { fwd: [0.777, 0, 0.629], tilt: 14 },
  'ntv8yf.1tk9ddd': 0,
  '1izf6fp.3nwacp': { fwd: [0.242, 0, 0.97], tilt: 10 },
  'c7yo9j.1qs305z': 0,
  '1nz8f0y.3cow6c': { fwd: [0.997, 0, -0.074], tilt: 14, clasp: [-160, 165] },
  '1uev26u.p55cdu': 0,
  'mnm858.1pcffj6': { fwd: [0.427, 0, 0.904], tilt: 10, clasp: [-130, -165] },
  'efedl8.13k748u': 0,
  '1s8nhol.15mhtcr': { fwd: [0.784, 0, 0.62], tilt: 14 },
  'oq1rx7.37bnqz': { fwd: [-0.79, 0, 0.613], tilt: 14 },
};
const dfoKey = (s) => {
  let a = 0x811c9dc5,
    b = 5381;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = (Math.imul(b, 33) + c) | 0;
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
};
function dfoWrist(body, D, name, k, fit, dur, shot) {
  try {
    if (!SHAPE[name] || !fit?.fwd || shot === 'lock' || !body.suit?.soft?.pose || typeof body.state !== 'function')
      return undefined;
    const st = [];
    for (const u of [0, 0.5, 1]) {
      const s = body.state(dur * u);
      for (const m of [s.G['cuff' + k], s.M]) for (const v of m) st.push(Math.round(v * 1e4));
    }
    const S = (globalThis.__deferOut ||= { hit: 0, miss: 0 });
    const r =
      DFO[
        dfoKey(
          JSON.stringify([shot, name, k, dur, fit, [D.shoulder, D.upper, D.fore, D.chest], body.env?.hull || 0, st]),
        )
      ];
    if (globalThis.__dfoCheck && r !== undefined) {
      const c = cw0(body, D, name, k, fit, dur, shot),
        o = r ? { ...fit, ...r } : fit;
      if (JSON.stringify(c) !== JSON.stringify(o) || (c === fit) !== !r) (S.bad ||= []).push(shot + name);
    }
    if (r === undefined) {
      S.miss++;
      return undefined;
    }
    S.hit++;
    if (!r) return fit;
    const o = { ...fit };
    for (const q in r) o[q] = Array.isArray(r[q]) ? r[q].slice() : r[q];
    return o;
  } catch {
    return undefined;
  }
}
/*/dfo*/
