import { expand } from './expand.js';
import { CALM, at, isCalm, drift } from './calm.js';
import { crown, CROWN_DRAW } from './crown.js';

export async function load(fire, drive) {
  const M = fire.meta,
    D = fire.data;
  const store = await expand(M, fire.load);
  fire.store = () => store;
  fire.readyAt = () => store.ready;
  if (drive && typeof drive.wok === 'function') {
    if (!(drive.dur >= M.dur - 0.05)) drive.dur = M.dur;
    const W = Array.from(drive.wok(0) || []),
      W0 = M.bake.wok || Array.from(D.wok.subarray(0, 12));
    let W1 = W;
    try {
      W1 = Array.from(drive.wok(M.dur * 0.4) || W);
    } catch (e) {
      /* still */
    }
    const still = W.length >= 12 && W.every((v, i) => Number.isFinite(v) && Math.abs(v - W1[i]) < 1e-4);
    if (still) {
      const d = [W[3] - W0[3], W[7] - W0[7], W[11] - W0[11]],
        far = Math.hypot(...d);
      if (far > 0.012 && far < 0.3) {
        for (let k = 0; k < 3; k++) M.org[k] += d[k];
        for (let i = 0; i < M.cent.length; i++) M.cent[i] += d[i % 3];
        for (let i = 0; i < D.lights.length; i += 8) for (let k = 0; k < 3; k++) D.lights[i + k] += d[k];
        const SP = D.sparks;
        for (let o = 0; o + 8 <= SP.length;) {
          const n = SP[o + 5];
          for (let i = 0; i < n * 3; i++) SP[o + 8 + i] += d[i % 3];
          o += 8 + n * 3;
        }
      }
      for (let f = 0; f < M.nF; f++) D.wok.set(W.slice(0, 12), f * 12);
      const B = drive.burner;
      if (
        B &&
        Number.isFinite(B.top) &&
        (Math.abs(B.top - M.burner.top) > 0.012 || Math.hypot(B.x - M.burner.x, B.z - M.burner.z) > 0.012)
      )
        M.burner = { ...M.burner, ...B };
    }
  }
  return fire;
}

export function arm(S) {
  const fire = S.kitchen && S.kitchen.fire;
  if (!fire || !fire.meta || fire.calmArmed) return;
  fire.calmArmed = true;
  Object.assign(CALM, { armed: true, end: fire.meta.dur + 0.02, on: false });
  globalThis.__calmDrift = drift;
  for (const k of ['power', 'centroid', 'heat']) {
    const f = fire[k];
    if (typeof f === 'function') fire[k] = (t, ...a) => f.call(fire, at(t), ...a);
  }
  const l0 = fire.lights,
    fl = (t) => 0.9 + 0.1 * Math.sin(t * 31) * Math.sin(t * 13.7),
    f0 = fl(at(CALM.end + 1));
  fire.lights = (t) => {
    const L = l0.call(fire, at(t));
    if (L[0] && isCalm(t)) {
      const k = fl(t) / f0;
      L[0].I = L[0].I.map((v) => v * k);
    }
    return L;
  };
}

export const calmClock = (t) => (!isCalm(t) ? null : CALM.on ? CALM.clock : t);

export function frames(store, c, si, sj, sa, sdt, vi, vj, va) {
  const L = store.loop;
  if (!L) return [si, sj, sa, sdt, vi, vj, va];
  if (c !== null) {
    const x = (((c / L.dt) % L.n) + L.n) % L.n,
      i = Math.min(L.n - 1, Math.floor(x)),
      j = (i + 1) % L.n;
    return [L.s[i], L.s[j], x - i, L.dt, L.v[i], L.v[j], x - i];
  }
  if (sj >= L.frames) {
    si = Math.max(0, L.frames - 2);
    sj = L.frames - 1;
    sa = 1;
  }
  if (vj >= L.vframes) {
    vi = Math.max(0, L.vframes - 2);
    vj = L.vframes - 1;
    va = 1;
  }
  return [si, sj, sa, sdt, vi, vj, va];
}
export function ribbons(fire) {
  const R = {
    draw: null,
    async make(rp, code) {
      const mine = crown(code, fire);
      if (mine)
        try {
          const p = await rp(mine, 'ribbons');
          R.draw = CROWN_DRAW;
          return p;
        } catch (e) {
          console.warn('fire: stock burner flame (' + String((e && e.message) || e).slice(0, 400) + ')');
        }
      return rp(code, 'ribbons');
    },
  };
  return R;
}

export function guideOf(fire) {
  const st = fire.store && fire.store();
  if (!st || !st.guide) return fire;
  let g = st.guide();
  const M = fire.meta,
    idx = g.idx;
  return {
    ...fire,
    store: () => {
      const s = g || st.guide();
      g = null;
      return s;
    },
    meta: { ...M, h: M.h * 2, n: g.F.n, grids: { ...M.grids, flame: { ...M.grids.flame, n: g.F.n, idx } } },
  };
}

const CLOSE = { xPre: [1.5, 1.0], xPreL: [1.4, 1.15], xFoot: [0.6, 0.85] };

export function wrap(gpu, fire) {
  if (!gpu || !gpu.look) return gpu;
  const draw0 = gpu.draw;
  const B = fire && fire.meta && fire.meta.burner;
  gpu.draw = (enc, F) => {
    const G = F && F.ladle ? { ...F, ladle: null } : F;
    let k = 0;
    if (B && G && G.eye && G.tanHalf > 0) {
      const span = 2 * Math.hypot(G.eye[0] - B.x, G.eye[1] - B.top, G.eye[2] - B.z) * G.tanHalf,
        x = Math.min(1, Math.max(0, (0.8 - span) / 0.25));
      k = x * x * (3 - 2 * x);
    }
    if (k <= 0) return draw0.call(gpu, enc, G);
    const L = gpu.look,
      was = {};
    for (const n in CLOSE) {
      const [d, m] = CLOSE[n],
        v = L[n];
      was[n] = v;
      const b = v ?? d;
      L[n] = b + (Math[n === 'xFoot' ? 'max' : 'min'](b, m) - b) * k;
    }
    try {
      return draw0.call(gpu, enc, G);
    } finally {
      for (const n in was) {
        if (was[n] === undefined) delete L[n];
        else L[n] = was[n];
      }
    }
  };
  return gpu;
}
