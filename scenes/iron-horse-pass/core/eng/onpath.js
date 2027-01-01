//
//
//
//
//
//
//
//
import * as shots from '../../shots.js';
import { played } from '../../vista/open-cam.js';

export const SET = { cover: 10, rock: 1, lens: 1, adopt: 1 };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const tanH = (f) => Math.tan((clamp(+f || 40, 1, 150) * Math.PI) / 360);

//
const NEAR = (d) => clamp(0.025 * d, 0.5, 8);
//
const EDGE = 1.06;

let host = null;
const opt = (k) => {
  const v = host?.params?.read ? +host.params.read('onpath.' + k, SET[k]) : SET[k];
  return Number.isFinite(v) ? v : SET[k];
};
//
let side = null;
export function bind(h) {
  const e = h?.engine || h;
  if (e && host !== e) {
    host = e;
    table = null;
    side = null;
  }
  if (h && h !== e) side = h;
}
const train = () => host?.train || host?.ctx?.train || side?.train || null;

function view(p, f, d, th) {
  let r = cross(f, [0, 1, 0]);
  if (len(r) < 1e-5) r = cross(f, [0, 0, 1]);
  r = nrm(r);
  return { p, f, r, u: cross(r, f), d, th };
}
function viewOf(c) {
  const p = [+c.position[0], +c.position[1], +c.position[2]],
    v = sub(c.target, p);
  return view(p, nrm(v), len(v), tanH(c.fovY));
}
//
function reach(a, b, asp) {
  if (dot(a.f, b.f) < 0.5) return 1e9;
  let m = 0;
  for (let k = 0; k < 4; k++) {
    const w = add(add(a.f, a.r, (k & 1 ? 1 : -1) * a.th * asp), a.u, (k & 2 ? 1 : -1) * a.th),
      z = dot(w, b.f);
    if (z < 1e-3) return 1e9;
    m = Math.max(m, Math.abs(dot(w, b.r)) / z / (b.th * asp), Math.abs(dot(w, b.u)) / z / b.th);
  }
  return m;
}
//
function fit(a, b, asp, zoom) {
  const e = len(sub(a.p, b.p)),
    R = NEAR(b.d);
  if (e > R || a.th < b.th * zoom) return -1;
  const m = reach(a, b, asp);
  return m <= EDGE ? e / R + Math.max(0, m - 1) / (EDGE - 1) : -1;
}

//
//
const nominal = () => !train() && typeof shots.filmCamera === 'function';
const list = () => ((nominal() || train()?.vehicles) && shots.FILM_SHOTS) || shots.SHOTS || shots.FILM_SHOTS || [];
const now = (t) => played(t, nominal() ? shots.filmCamera(t) : shots.shotCamera(t, train()));
const camAt = (i, t) => {
  const S = list()[i];
  return now(clamp(t, S.t0, Math.max(S.t0, S.t1 - 1e-4)));
};
const indexAt = (t) => {
  const L = list();
  let i = 0;
  while (i < L.length - 1 && t >= L[i].t1) i++;
  return i;
};

let table = null,
  tableFor = null;
export function paths() {
  const tr = train();
  if (table && tableFor === tr) return table;
  tableFor = tr;
  table = [];
  try {
    list().forEach((S, i) => {
      const n = S.t1 > S.t0 ? clamp(Math.ceil((S.t1 - S.t0) / 0.1), 8, 160) : -1,
        V = [],
        lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      let far = 0;
      for (let k = 0; k <= n; k++) {
        const t = S.t0 + ((S.t1 - S.t0) * k) / n,
          c = camAt(i, t);
        if (!c?.position || !c.target || !Number.isFinite(c.position[0] + c.position[1] + c.position[2])) continue;
        const v = viewOf(c);
        v.t = t;
        V.push(v);
        far = Math.max(far, v.d);
        for (let j = 0; j < 3; j++) {
          lo[j] = Math.min(lo[j], v.p[j]);
          hi[j] = Math.max(hi[j], v.p[j]);
        }
      }
      table.push({ i, S, V, lo, hi, far });
    });
  } catch (e) {
    console.warn('onpath:', e?.message || e);
    table = [];
  }
  return table;
}
const outside = (P, p, R) =>
  !P.V.length ||
  p[0] < P.lo[0] - R ||
  p[1] < P.lo[1] - R ||
  p[2] < P.lo[2] - R ||
  p[0] > P.hi[0] + R ||
  p[1] > P.hi[1] + R ||
  p[2] > P.hi[2] + R;
const along = (p, a, b) => {
  const d = sub(b, a),
    l = dot(d, d);
  return l > 1e-10 ? clamp(dot(sub(p, a), d) / l, 0, 1) : 0;
};
function pathDist(P, p) {
  let b = 1e9;
  const V = P.V;
  if (V.length === 1) return len(sub(p, V[0].p));
  for (let k = 0; k + 1 < V.length; k++) {
    const d = len(sub(p, mix(V[k].p, V[k + 1].p, along(p, V[k].p, V[k + 1].p))));
    if (d < b) b = d;
  }
  return b;
}

//
function onPath(P, q, asp, zoom) {
  const R = NEAR(P.far);
  if (outside(P, q.p, R)) return -1;
  let best = -1;
  const V = P.V;
  const tryAt = (v) => {
    const s = fit(q, v, asp, zoom);
    if (s >= 0 && (best < 0 || s < best)) best = s;
  };
  for (let k = 0; k < V.length; k++) {
    const a = V[k],
      b = V[k + 1];
    if (!b) {
      tryAt(a);
      break;
    }
    const d = sub(b.p, a.p),
      l = len(d);
    if (len(sub(q.p, a.p)) > R + l) continue;
    //
    let u = along(q.p, a.p, b.p);
    if (l < 0.25 * R) {
      const g = sub(b.f, a.f),
        gl = dot(g, g);
      if (gl > 1e-12) u = clamp(dot(sub(q.f, a.f), g) / gl, 0, 1);
    }
    tryAt(view(mix(a.p, b.p, u), nrm(mix(a.f, b.f, u)), a.d + (b.d - a.d) * u, a.th + (b.th - a.th) * u));
    if (l >= 0.25 * R) tryAt(a);
  }
  return best;
}

let memo = null;
//
export function shotFor(fr, spans, count = 1e9, h) {
  if (h && !host) bind(h);
  const c = fr?.cam;
  if (!c?.position || !c.target || !(opt('rock') > 0)) return -1;
  const asp = (fr.outWidth || fr.width || 16) / (fr.outHeight || fr.height || 9);
  const key = [
    fr.t,
    asp,
    c.position[0],
    c.position[1],
    c.position[2],
    c.target[0],
    c.target[1],
    c.target[2],
    c.fovY,
  ].join();
  let i;
  if (memo && memo.key === key && memo.tr === train()) i = memo.i;
  else {
    i = -1;
    try {
      const q = viewOf(c),
        zoom = 0.5,
        cur = indexAt(fr.t),
        a = now(fr.t);
      if (a?.position && fit(q, viewOf(a), asp, zoom) >= 0) i = cur;
      else {
        const T = paths();
        if (T[cur] && onPath(T[cur], q, asp, zoom) >= 0) i = cur;
        else {
          let b = 1e9;
          for (const P of T) {
            const s = onPath(P, q, asp, zoom);
            if (s >= 0 && s < b) {
              b = s;
              i = P.i;
            }
          }
        }
      }
    } catch {
      i = -1;
    }
    memo = { key, i, tr: train() };
  }
  if (i >= 0 && spans?.length) {
    const S = list()[i],
      m = (S.t0 + S.t1) / 2;
    i = spans.findIndex((s) => m < (s[1] ?? s.t1));
    if (i < 0) i = spans.length - 1;
  }
  return i >= 0 && i < count ? i : -1;
}

//
export function inShot(fr, spans, t, away = true, h) {
  const i = shotFor(fr, null, 1e9, h);
  if (i < 0) return away;
  const S = list()[i],
    m = t >= S.t0 && t < S.t1 ? t : (S.t0 + S.t1) / 2;
  return (spans || []).some((s) => m >= s.t0 && m <= s.t1);
}

//
//
//
export function holdPerShot(test, mid) {
  let Z = null,
    of = null,
    last = null,
    lastV = false;
  const build = (T) =>
    T.map((P) => {
      if (!P.V.length) return null;
      const R = clamp(0.06 * P.far, 2.5, 8),
        e = Math.min(R, 2);
      let at = P.V[P.V.length >> 1].p;
      try {
        const k = mid?.(P.S);
        if (k && pathDist(P, k) < Math.max(5, 0.1 * P.far)) at = k;
      } catch {}
      const v = !!test(at);
      const hold = P.V.some(
        (q, k) =>
          !!test(q.p) !== v ||
          (k % 3 === 0 &&
            [
              [e, 0, 0],
              [-e, 0, 0],
              [0, e, 0],
              [0, -e, 0],
              [0, 0, e],
              [0, 0, -e],
            ].some((o) => !!test(add(q.p, o)) !== v)),
      );
      return { P, R, v, hold };
    }).filter(Boolean);
  const f = (p) => {
    const T = paths();
    if (last && of === T && last[0] === p[0] && last[1] === p[1] && last[2] === p[2]) return lastV;
    if (of !== T) {
      of = T;
      try {
        Z = build(T);
      } catch {
        Z = [];
      }
      if (!Z.some((z) => z.hold)) Z = [];
      f.held = Z.filter((z) => z.hold).map((z) => z.P.i);
    }
    let v = null;
    if (Z.length) {
      let b = 1e9,
        w = null;
      for (const z of Z) {
        if (outside(z.P, p, z.R)) continue;
        const d = pathDist(z.P, p);
        if (d <= z.R && d < b) {
          b = d;
          w = z;
        }
      }
      if (w?.hold) v = w.v;
    }
    if (v === null) v = !!test(p);
    last = [p[0], p[1], p[2]];
    lastV = v;
    return v;
  };
  return f;
}

//
export function adopt(eng, t, cam) {
  bind(eng);
  if (!cam?.override || !cam.position || !cam.target || eng.baking || eng.mode === 1 || eng.accumulate) return cam;
  const lens = opt('lens') > 0,
    all = opt('adopt') > 0;
  if (!lens && !all) return cam;
  try {
    const a = played(t, shots.shotCamera(t, eng.train));
    if (!a?.position || a.shot === undefined) return cam;
    const q = viewOf(cam),
      b = viewOf(a),
      asp = (eng.w || 16) / (eng.h || 9);
    if (fit(q, b, asp, 0.8) < 0) return cam;
    const off = sub(q.p, b.p),
      exact = len(off) < 1e-6 && len(sub(q.f, b.f)) < 1e-7 && Math.abs(cam.fovY - a.fovY) < 1e-6;
    const o = all ? { ...a, position: cam.position, target: cam.target, fovY: cam.fovY } : { ...cam };
    if (all) {
      o.exposure = cam.exposure;
      o.grade = cam.grade;
    }
    if (lens) {
      const fd = a.focusDistance > 0 ? a.focusDistance : b.d;
      o.focusDistance = exact ? a.focusDistance : Math.max(0.5, fd - dot(off, b.f));
      o.aperture = a.aperture;
      o.shutter = a.shutter;
    } else {
      o.focusDistance = cam.focusDistance;
      o.aperture = cam.aperture;
      o.shutter = cam.shutter;
    }
    o.onPath = { shot: a.shot, lens, exact, a, q, b, played: a.played, playedAt: a.playedAt };
    return o;
  } catch {
    return cam;
  }
}

//
export function before(cam, pc) {
  const { exact, a, q, b } = cam.onPath;
  if (exact) return pc;
  const c = viewOf(pc),
    p = add(q.p, sub(c.p, b.p));
  //
  const ax = cross(b.f, c.f),
    s = len(ax),
    co = dot(b.f, c.f);
  let f = q.f;
  if (s > 1e-12) {
    const k = nrm(ax);
    f = nrm(add(add(add([0, 0, 0], q.f, co), cross(k, q.f), s), k, dot(k, q.f) * (1 - co)));
  }
  return { position: p, target: add(p, f, q.d), fovY: (cam.fovY * pc.fovY) / a.fovY, shot: cam.onPath.shot };
}
