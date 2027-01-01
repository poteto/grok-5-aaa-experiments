import { shotCamera, withEnds, SHOTS, DURATION } from '../../camera.js';
import { PATHS } from './paths.js';
import { camAt, timeAt } from './path.js';

const H = 1080,
  ASPECT = 16 / 9,
  STEP = 0.1;
let views = null;
const ALIAS = { opening: 'clearing', butterfly: 'perch', walk: 'doorway', closing: 'drop' };

function view(c, t, shot) {
  const e = Array.from(c.position),
    f = [c.target[0] - e[0], c.target[1] - e[1], c.target[2] - e[2]],
    l = Math.hypot(...f) || 1;
  for (let k = 0; k < 3; k++) f[k] /= l;
  let r = [-f[2], 0, f[0]];
  const m = Math.hypot(r[0], r[2]) || 1;
  r = [r[0] / m, 0, r[2] / m];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const ty = Math.tan((c.fovY || 0.8) / 2);
  return { e, f, r, u, ty, tx: ty * ASPECT, t, shot };
}

const mainShots = () => SHOTS;

function sample(list, keep) {
  const out = [];
  list.forEach((s0, i) => {
    if (!s0 || !keep(s0)) return;
    const s = withEnds(s0),
      t0 = s.t0 ?? 0,
      t1 = Math.min(s.t1 ?? DURATION, DURATION),
      n = Math.max(1, Math.ceil((t1 - t0) / STEP));
    for (let k = 0; k <= n; k++) {
      const t = t0 + ((t1 - t0) * k) / n,
        v = view(shotCamera(list, i, Math.min(t, t1 - 1e-3)), +t.toFixed(3), s.name || String(i));
      out.push(v);
    }
  });
  return out;
}
export function filmViews() {
  return (views ||= sample(mainShots(), () => true));
}

export function camera(shot, u = 0.5, o) {
  const L = mainShots();
  let i = typeof shot === 'number' ? -1 : L.findIndex((q) => q?.name === (ALIAS[shot] || shot));
  if (i < 0 && typeof shot !== 'number') throw new Error('plant: no shot ' + shot);
  const t = i >= 0 ? L[i].t0 + (L[i].t1 - L[i].t0) * u : shot;
  i = L.findIndex((q) => t < (q.t1 ?? q.end));
  if (i < 0) i = L.length - 1;
  const c = shotCamera(L, i, t);
  return { eye: Array.from(c.position), at: Array.from(c.target), fov: c.fovY, t };
}

const sampled = new WeakMap();
function pathViews(P) {
  if (sampled.has(P)) return sampled.get(P);
  const out = [];
  for (const [name, p] of Object.entries(P || {})) {
    if (!p?.keys?.length) continue;
    const dur = p.dur ?? p.keys[p.keys.length - 1].s,
      n = Math.max(1, Math.ceil(dur / 0.2));
    for (let k = 0; k <= n; k++) {
      const c = (dur * k) / n,
        v = view(camAt(p, c), +timeAt(p, c).toFixed(3), 'close:' + name);
      v.clip = +c.toFixed(2);
      out.push(v);
    }
  }
  sampled.set(P, out);
  return out;
}

function closest(V, x, y, z, R, only) {
  let best = null,
    bd = Infinity,
    bf = Infinity,
    any = null,
    ad = Infinity;
  for (const v of V) {
    if (only && !only.includes(v.shot)) continue;
    const dx = x - v.e[0],
      dy = y - v.e[1],
      dz = z - v.e[2],
      d = Math.hypot(dx, dy, dz);
    if (d < ad) {
      ad = d;
      any = v;
    }
    const f = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
    if (f < 0.05 - R) continue;
    const a = Math.max(f, 0.05),
      foot = a * v.ty;
    if (foot >= bf) continue;
    if (
      Math.abs(dx * v.r[0] + dz * v.r[2]) > a * v.tx + R * 1.2 ||
      Math.abs(dx * v.u[0] + dy * v.u[1] + dz * v.u[2]) > a * v.ty + R * 1.2
    )
      continue;
    bf = foot;
    bd = d;
    best = v;
  }
  const v = best || any;
  if (!v) return { dist: Infinity, mm: Infinity, shot: null, t: null, seen: false };
  const o = { dist: best ? bd : ad, mm: (2000 * (best ? bf : v.ty * ad)) / H, shot: v.shot, t: v.t, seen: !!best };
  if (v.clip != null) o.clip = v.clip;
  return o;
}

export function near(x, y, z, o = {}) {
  if (x && typeof x === 'object') {
    o = y || {};
    [x, y, z] = x;
  }
  const R = o.r || 0,
    only = o.shot == null ? null : [].concat(o.shot).map((s) => ALIAS[s] || s),
    C = o.paths ? pathViews(PATHS).concat(pathViews(o.paths)) : pathViews(PATHS);
  let V = filmViews();
  if (o.views)
    V = V.concat(
      o.views.map((c) =>
        Array.isArray(c)
          ? view({ position: c.slice(0, 3), target: c.slice(3, 6), fovY: c[6] }, c[7] ?? null, 'extra')
          : view(c, c.t ?? null, c.shot || c.name || 'extra'),
      ),
    );
  const withClose = !!o.close || !!only?.some((s) => String(s).startsWith('close:'));
  if (withClose) {
    const pick = o.close && o.close !== true ? [].concat(o.close).map((n) => 'close:' + n) : null;
    V = V.concat(pick ? C.filter((v) => pick.includes(v.shot)) : C);
  }
  const out = closest(V, x, y, z, R, only);
  if (!withClose && C.length && o.close !== false) {
    const c = closest(C, x, y, z, R, null);
    if (c.seen) out.close = c;
  }
  return out;
}
