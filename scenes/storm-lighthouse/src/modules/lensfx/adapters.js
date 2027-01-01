import { clamp, sm } from './drive.js';
import './crests.js';
import { strikeShot, sinceContact, tailSource, shotKey, SPANS } from './tail.js';

export function frame(at, fwd) {
  const l = Math.hypot(fwd[0], fwd[1]) || 1,
    f = [fwd[0] / l, fwd[1] / l],
    a = [-f[1], f[0]];
  return {
    at,
    f,
    a,
    toW: (x, z) => [at[0] + f[0] * x + a[0] * z, at[1] + f[1] * x + a[1] * z],
    toL: (x, z) => {
      const dx = x - at[0],
        dz = z - at[1];
      return [dx * f[0] + dz * f[1], dx * a[0] + dz * a[1]];
    },
  };
}

const HOST = {
  crag: { at: [-27.5, -6.6], t: 7.0 },
  pier: { at: [-28, 40], t: 1.9 },
  cove: { at: [-20, -21], t: 13.4 },
};
const rel = (a) => a - 24 * Math.floor((a + 12) / 24);

const SHOTS = {
  crag: {
    owner: { share: 0.25, afterShare: 0.3, mats: 0.25, afterChurn: 0.6, matLight: 0.4 },
    look: {
      jGain: 2.6,
      jFresh: 2.8,
      jPre: 0,
      jCrest: 1,
      jRollGain: 1.0,
      jRollSize: 1.2,
      jHeight: 1.0,
      jForm: 1.2,
      jCrisp: 1,
      jCut: 0,
      jSize: 1.5,
    },
    tune: {
      wing: 0,
      line: 1,
      flank: 1,
      pre: 0.9,
      crestW: 0.8,
      crestRoll: 1.3,
      reflect: 0.8,
      wash: 0.8,
      inside: 0.5,
      ambient: 0,
      tEnd: 3.2,
      lobes: 60,
      guard: 14,
      fan: 0.2,
      measW: 5,
      boil: 0.3,
      seen: 1,
    },
    thin: 3,
    outerRoll: 0.25,
    dom: null,
    origin: [-110, -190],
    zone: [20, -60, 110, 170],
    hostLine: { at: [-27.5, -6.6], t: 7.3, c: 12.45, reach: 120 },
  },
  cove: {
    thin: 3,
    rest: true,
    owner: { share: 0.3, afterShare: 0.3, mats: 0.5, afterChurn: 0.5, clear: 0.5 },
    look: { jPre: 0.5, jGain: 1.0, jRollGain: 0.8, jPlume: 0.5 },
    tune: {
      lobes: 0,
      fan: 1,
      lateAt: 2.5,
      lateIn: 0.7,
      gather: 1,
      patch: 24,
      calm: 1,
      keepTr: 1,
      keepRoll: 0,
      reflect: 0,
      wash: 0.3,
      next: 0,
    },
    settle: { rlGain: 0.7 },
    lateFilm: 13.84,
  },
  pier: { layerOnly: true, owner: {}, look: { jFoam: 0, jRoll: 0, jChurn: 0 }, tune: {}, dom: null },
};

export function findSeams(S) {
  const out = [],
    seen = new Set();
  const scan = (T, shot) => {
    for (const [name, api] of Object.entries(T || {})) {
      if (seen.has(api) || !api || typeof api !== 'object') continue;
      if (
        api.present &&
        api.meta?.rect &&
        api.meta.grid &&
        api.module &&
        typeof api.active === 'function' &&
        typeof api.filmTime === 'function' &&
        typeof api.module.interpolate === 'function' &&
        api.module.cur
      ) {
        seen.add(api);
        out.push([name, api, shot]);
      }
    }
  };
  for (const [shot, T] of Object.entries(S?.liquids || {})) scan(T, shotKey(shot));
  scan(S);
  return out;
}

export function seamSource(api, name = 'seam', guest) {
  const mod = api.module,
    m = api.meta;
  if (!mod || !m?.rect || !m.grid || !mod.cur) return null;
  const G = m.grid,
    NN = G.nx * G.nz,
    r = m.rect,
    off = m.simOffset ?? 2.1;
  const shot = guest || strikeShot(api, m),
    host = HOST[shot],
    P = SHOTS[shot];
  const dir = m.dir || [0.94, 0.34];
  const inR = (p, pad = 15) => p && p[0] > r[0] - pad && p[0] < r[2] + pad && p[1] > r[1] - pad && p[1] < r[3] + pad;
  const st0 = mod.strike?.at;
  const at =
    m.at ||
    m.strike?.at ||
    m.wave?.at ||
    (inR(host.at) ? host.at : inR(st0) ? st0 : [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]);
  const FR = frame(at, dir);
  const film1 = m.film1 ?? m.film0 + (m.frames - 1) / m.fps;
  let contact = m.contact;
  if (contact === undefined) {
    const guess = (s) => {
      const c = s - off;
      return c + 24 * Math.round((m.film0 + 1.5 - c) / 24);
    };
    contact = guess(host.t);
    if (!(contact > m.film0 && contact < film1 - 1))
      contact = mod.strike?.t !== undefined ? guess(mod.strike.t) : m.film0 + 1.5;
    if (!(contact > m.film0 && contact < film1 - 1)) contact = m.film0 + 1.5;
  }
  const frames = [];
  const step = Math.max(1, Math.round(m.fps / 8));
  const names = new Set((mod.planes || []).map((p) => p.name));
  const fallP = (mod.planes || []).find((p) => p.name === 'fall' && p.c >= 8 && p.c < 12);
  const decode = (keepFall) => {
    for (let f = 0; f < m.frames; f += step) {
      mod.interpolate(m.film0 + f / m.fps);
      let fall = null;
      if (keepFall && fallP && mod.cur3) {
        fall = new Float32Array(NN);
        for (let q = 0; q < NN; q++) fall[q] = mod.cur3[q * 4 + (fallP.c & 3)];
      }
      frames.push({ a: Float32Array.from(mod.cur), b: mod.cur2 ? Float32Array.from(mod.cur2) : null, fall });
    }
  };
  decode(true);
  const dropFrames = () => {
    frames.length = 0;
  };
  const refill = () => {
    const keep = ['cur', 'cur2', 'cur3'].filter((k) => mod[k]).map((k) => [mod[k], mod[k].slice()]);
    decode(false);
    for (const [a, b] of keep) a.set(b);
  };
  const rate = m.fps / step,
    t0 = m.film0 - contact,
    t1 = t0 + (frames.length - 1) / rate;
  const st = mod.stat,
    sN = st ? st.length / NN : 0;
  const trust = (q) => (sN >= 2 ? st[q * sN] : 1);
  const cx = (r[0] + r[2]) / 2,
    cz = (r[1] + r[3]) / 2,
    [lcx, lcz] = FR.toL(cx, cz);
  const hx = (((r[2] - r[0]) * Math.abs(FR.f[0]) + (r[3] - r[1]) * Math.abs(FR.f[1])) / 2) * 0.92,
    hz = (((r[2] - r[0]) * Math.abs(FR.a[0]) + (r[3] - r[1]) * Math.abs(FR.a[1])) / 2) * 0.85;
  const box = [lcx - hx, lcz - hz, lcx + hx, lcz + hz];
  const outAt = (x, z) => {
    const wx = at[0] + FR.f[0] * x + FR.a[0] * z,
      wz = at[1] + FR.f[1] * x + FR.a[1] * z,
      ex = Math.max(r[0] - wx, wx - r[2]),
      ez = Math.max(r[1] - wz, wz - r[3]);
    return Math.hypot(Math.max(ex, 0), Math.max(ez, 0)) + Math.min(Math.max(ex, ez), 0);
  };
  const fresh = names.has('fresh'),
    churn = names.has('churn');
  const sample = (x, z, t, o) => {
    const wx = at[0] + FR.f[0] * x + FR.a[0] * z,
      wz = at[1] + FR.f[1] * x + FR.a[1] * z;
    const e = Math.min(wx - r[0], r[2] - wx, wz - r[1], r[3] - wz);
    if (e < -4) {
      o.fill(0);
      return;
    }
    const i = clamp(Math.floor((wx - G.x0) / G.cell), 0, G.nx - 1),
      k = clamp(Math.floor((wz - G.z0) / G.cell), 0, G.nz - 1),
      q = k * G.nx + i,
      p = q * 4;
    if (!frames.length) refill();
    const ft = clamp((t - t0) * rate, 0, frames.length - 1.001),
      f = ft | 0,
      w = ft - f,
      A = frames[f].a,
      C = frames[f + 1].a,
      B = frames[f].b;
    const g = (c) => A[p + c] + (C[p + c] - A[p + c]) * w;
    const vx = g(1),
      vz = g(2);
    o[0] = g(0);
    o[1] = vx * FR.f[0] + vz * FR.f[1];
    o[2] = vx * FR.a[0] + vz * FR.a[1];
    o[3] = g(3);
    const ch = churn && B ? (B[p + 2] >= 1.75 ? B[p + 2] - 2 * Math.floor((B[p + 2] + 0.25) / 2) : B[p + 2]) : 0;
    o[4] = fresh && B ? Math.max(B[p + 3], ch * 0.5) : o[3];
    o[5] = sm(0, 6, e) * sm(0.2, 0.8, trust(q));
    o[6] = o[5];
  };
  const L = [];
  if (fallP)
    frames.forEach((F, f) => {
      for (let k = 0; k < G.nz; k += 2)
        for (let i = 0; i < G.nx; i += 2) {
          const v = F.fall[k * G.nx + i];
          if (v < 0.1) continue;
          const [x, z] = FR.toL(G.x0 + (i + 0.5) * G.cell, G.z0 + (k + 0.5) * G.cell);
          L.push(t0 + f / rate, x, z, v);
        }
      F.fall = null;
    });
  let hostLine = null;
  if (P.hostLine && Math.hypot(at[0] - P.hostLine.at[0], at[1] - P.hostLine.at[1]) < 20) {
    const L = P.hostLine,
      W = [0.9406, 0.3402],
      X = [-0.3402, 0.9406],
      sim0 = contact + off;
    hostLine = {
      c: L.c,
      side: -1,
      reach: L.reach,
      x: (z) => {
        let x = 0;
        for (let it = 0; it < 4; it++) {
          const [wx, wz] = FR.toW(x, z),
            rx = wx - L.at[0],
            rz = wz - L.at[1],
            al = rx * W[0] + rz * W[1],
            ac = rx * X[0] + rz * X[1] + 60;
          const bend =
            (10 * Math.sin(ac * 0.024 + 1.7) + 5 * Math.sin(ac * 0.057 + 4.4) + 0.0012 * ac * ac) *
            sm(0, 60, Math.abs(ac) + 20);
          x += (L.c * rel(sim0 - L.t) - bend - al) / (FR.f[0] * W[0] + FR.f[1] * W[1]);
        }
        return x;
      },
    };
  }
  const cfg = mod.cfg || {};
  const ownerSet = {};
  for (const [k, v] of Object.entries(P.owner))
    if (typeof cfg[k] === 'number')
      ownerSet[k] = k === 'share' || k === 'afterShare' ? Math.min(cfg[k], v) : cfg[k] * v;
  const ownClear = typeof mod.fxPatches === 'function';
  if (typeof cfg.fxJoin === 'number' && !ownClear) ownerSet.fxJoin = 0;
  if (typeof cfg.fxView === 'number' && ownerSet.share !== undefined) ownerSet.share = Math.min(cfg.share, 1);
  const id = String(mod.constructor?.id || '');
  const tune =
    P.lateFilm && P.tune?.lateAt !== undefined ? { ...P.tune, lateAt: Math.max(1.5, P.lateFilm - contact) } : P.tune;
  if (tune && tune !== P.tune && P.lateFilm && SPANS[shot]) {
    const d9 = sinceContact(shot, P.lateFilm, contact + off) - (P.lateFilm - contact);
    if (Math.abs(d9) > 1e-3) tune.lateAt = Math.max(1.5, sinceContact(shot, P.lateFilm, contact + off));
  }
  return tailSource(
    {
      team: guest ? guest : name === 'seam' ? 'guide' : name.replace(/Seam$/, ''),
      name,
      shot,
      late: true,
      sim0: contact + off,
      contact,
      FR,
      at,
      fwd: FR.f,
      span: [t0, t1],
      box,
      rect: r,
      outAt,
      carried: false,
      sample,
      dropFrames,
      land: Float32Array.from(L),
      wave: { c: m.wave?.c || 12.4, H: m.waveH || 14, depth: 14 },
      ownClear,
      layerOnly: !!P.layerOnly,
      thin: P.thin,
      rest: !!P.rest,
      outerRoll: P.outerRoll,
      look: P.look,
      tune,
      settle: P.settle,
      dom: P.dom,
      zone: P.zone,
      origin: P.origin,
      hostLine,
      clock: (fr) => ({
        t: api.filmTime(fr) - contact,
        w: api.active(fr) || (ownClear && typeof mod.envelope === 'function' ? mod.envelope(fr) : 0),
      }),
      off: (eng, fr) =>
        !!eng.hidden?.has(id) ||
        (!!guest && (!!eng.off?.has('liquid-' + guest) || (!!fr?.shot?.id && shotKey(fr.shot.id) !== guest))),
      owner: cfg,
      ownerSet,
    },
    api,
    film1,
  );
}
export const guideSource = (api) => seamSource(api, 'seam');
