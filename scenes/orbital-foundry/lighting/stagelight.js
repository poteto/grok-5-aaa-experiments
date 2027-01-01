//
//
//
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const staged = (s) => s?.shot?.stageLight || null;
export const allStaged = (shots) => shots.length > 0 && shots.every(staged);

const boxOf = (g, r) => {
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30],
    P = g.positions;
  for (let i = r.start; i < r.start + r.count; i++) {
    const v = g.indices[i] * 3;
    for (let k = 0; k < 3; k++) {
      const x = P[v + k];
      if (x < lo[k]) lo[k] = x;
      if (x > hi[k]) hi[k] = x;
    }
  }
  return { lo, hi };
};
const vol = (b) =>
  Math.max(1e-3, b.hi[0] - b.lo[0]) * Math.max(1e-3, b.hi[1] - b.lo[1]) * Math.max(1e-3, b.hi[2] - b.lo[2]);
const overlap = (a, b) => {
  let v = 1;
  for (let k = 0; k < 3; k++) {
    const o = Math.min(a.hi[k], b.hi[k]) - Math.max(a.lo[k], b.lo[k]);
    if (o <= 0) return 0;
    v *= o;
  }
  return v;
};

/* 
                                                                                                                  
                                                                                                               
                                          
 */
export async function stagedGeometry(scene, shots, lod, left = new Set()) {
  const parts = [];
  for (const s of shots) {
    const g = await scene.geometry({ lod, shot: s.shot.id });
    if (g?.indices?.length) parts.push({ s, g });
  }
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0].g;
  const seen = new Map(),
    pick = [];
  const uses = (g) =>
    Math.max(
      0,
      ...(g.ranges || []).map((r) => (r.shots ? shots.filter((s) => r.shots.includes(s.shot.id)).length : 0)),
    );
  for (const p of parts) p.n = uses(p.g);
  const order = parts.slice().sort((a, b) => b.n - a.n || b.s.area.radius - a.s.area.radius);
  const owned = []; //
  for (const { s, g } of order) {
    const mine = [];
    for (const r of g.ranges || []) {
      if (!r.count) continue;
      const k = (r.batch ?? r.id) + '|' + r.count;
      if (seen.has(k)) continue;
      const b = boxOf(g, r),
        sig = r.count + '|' + [...b.lo, ...b.hi].map((v) => Math.round(v * 20)).join();
      if (seen.has(sig)) {
        seen.set(k, 1);
        continue;
      }
      seen.set(k, 1);
      if (r.shots) mine.push({ g, r, b, sig });
      else {
        seen.set(sig, 1);
        pick.push({ g, r });
      }
    }
    if (!mine.length) continue;
    const set = {
      lo: [0, 1, 2].map((k) => Math.min(...mine.map((m) => m.b.lo[k]))),
      hi: [0, 1, 2].map((k) => Math.max(...mine.map((m) => m.b.hi[k]))),
    };
    const size = dist(set.lo, set.hi) / 2,
      big = size > s.area.radius * 0.3;
    const clash = big && owned.some((o) => overlap(o, set) > 0.25 * Math.min(vol(o), vol(set)));
    if (clash) {
      for (const m of mine) left.add(m.r.id);
      continue;
    }
    if (big) owned.push(set);
    for (const m of mine) {
      seen.set(m.sig, 1);
      pick.push(m);
    }
  }
  const used = [...new Set(pick.map((p) => p.g))],
    off = new Map();
  let nv = 0;
  for (const g of used) {
    off.set(g, nv);
    nv += g.positions.length / 3;
  }
  const cat = (k, w) => {
    if (!used[0][k]) return undefined;
    const o = new Float32Array(nv * w);
    for (const g of used) o.set(g[k], off.get(g) * w);
    return o;
  };
  const indices = new Uint32Array(pick.reduce((a, p) => a + p.r.count, 0)),
    ranges = [];
  let at = 0;
  for (const { g, r } of pick) {
    const o = off.get(g);
    for (let i = 0; i < r.count; i++) indices[at + i] = g.indices[r.start + i] + o;
    ranges.push({ ...r, start: at });
    at += r.count;
  }
  return {
    ...used[0],
    positions: cat('positions', 3),
    albedo: cat('albedo', 3),
    emit: cat('emit', 3),
    metal: cat('metal', 1),
    indices,
    ranges,
  };
}

const shown = (scene, I, s) => {
  try {
    return !I.moving || !!scene.visibleAt(I.id, s.t);
  } catch {
    return false;
  }
};

/*                                        */
export function stagedBounds(scene, shots) {
  const lo = [1e12, 1e12, 1e12],
    hi = [-1e12, -1e12, -1e12];
  const grow = (a, b) => {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], a[k]);
      hi[k] = Math.max(hi[k], b[k]);
    }
  };
  for (const I of scene.instances || [])
    if (I.bounds && I.radius > 0 && I.radius < 1e5 && shots.some((s) => shown(scene, I, s)))
      grow(I.bounds.min, I.bounds.max);
  if (lo[0] > hi[0])
    for (const s of shots) {
      const b = staged(s).bounds || s.focus;
      grow(
        b.center.map((v) => v - b.radius),
        b.center.map((v) => v + b.radius),
      );
    }
  for (let k = 0; k < 3; k++)
    if (hi[k] - lo[k] < 1) {
      lo[k] -= 0.5;
      hi[k] += 0.5;
    }
  return { min: lo, max: hi };
}

/*                                                                                     */
export function stagedArea(info, area) {
  const G = info.shot.stageLight,
    b = G.bounds,
    known = b && G.given !== false;
  const radius = known ? Math.min(area.radius, Math.max(info.focus.radius, b.radius * 1.15)) : area.radius;
  //
  return {
    center: area.center,
    radius,
    pad: Math.max(radius * 1.5, known ? dist(b.center, area.center) + b.radius : 0),
  };
}

const across = (dir) => {
  const f = dir.map((v) => -v),
    r = nm(cr(f, Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0]));
  return { r, u: cr(r, f) };
};
/*                                                          */
function extent(A, boxes) {
  let x0 = 1e30,
    x1 = -1e30,
    y0 = 1e30,
    y1 = -1e30;
  const c = [0, 0, 0];
  let n = 0;
  for (const B of boxes)
    for (const p of B) {
      const x = dot(p, A.r),
        y = dot(p, A.u);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      c[0] += p[0];
      c[1] += p[1];
      c[2] += p[2];
      n++;
    }
  const m = c.map((v) => v / n),
    dx = (x0 + x1) / 2 - dot(m, A.r),
    dy = (y0 + y1) / 2 - dot(m, A.u);
  return { center: m.map((v, k) => v + A.r[k] * dx + A.u[k] * dy), half: Math.max(x1 - x0, y1 - y0) / 2 };
}
const corners = (b, m) =>
  Array.from({ length: 8 }, (_, i) => {
    const p = [0, 1, 2].map((k) => b[(i >> k) & 1 ? 'max' : 'min'][k]);
    return m ? [0, 1, 2].map((k) => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k]) : p;
  });
const casts = (I, s) =>
  I.castShadow !== false && I.bounds && I.model?.bounds && !(I.shots && !I.shots.includes(s.shot.id));
//
const isBaked = (I, s, ctx) =>
  !I.moving ||
  (!!I.still && (!!I.spec?.stageStill || !!ctx.config?.stage) && !(I.rides && I.rides.includes(s.shot.id)));

/* 
                                                                                                                
                                        
 */
export function stagedShadows(s, ctx, w, win) {
  const G = staged(s),
    scene = ctx.scene;
  if (!G?.auto || !scene?.instances) return { w, win };
  const A = across(s.dir),
    fixed = [],
    live = [];
  const ts = Array.from({ length: 13 }, (_, k) => s.info.t0 + (s.info.t1 - s.info.t0) * (0.002 + (0.996 * k) / 12));
  try {
    for (const I of scene.instances) {
      if (!casts(I, s) || G.skip?.includes(I.id)) continue;
      if (isBaked(I, s, ctx)) {
        if (shown(scene, I, s)) fixed.push(corners(I.model.bounds, I.moving ? scene.poseAt(I.id, s.t) : I.rest));
        continue;
      }
      for (const t of I.still ? [s.t] : ts)
        if (scene.visibleAt(I.id, t)) live.push(corners(I.model.bounds, scene.poseAt(I.id, t)));
    }
  } catch {
    return { w, win };
  }
  if (scene.charSweep) live.push(...scene.charSweep(s.i));
  const pad = (e, k = 1.03) => ({ center: e.center, half: Math.max(0.5, e.half * k + 0.1) });
  const reach = (c, e) => {
    const d = e.center.map((v, k) => v - c[k]);
    return Math.max(Math.abs(dot(d, A.r)), Math.abs(dot(d, A.u))) + e.half;
  };
  let W = w;
  if (fixed.length) {
    const e = pad(extent(A, fixed));
    //
    const c = W[2].center,
      want = G.near || W[2].half;
    //
    if (want >= e.half * 0.6) W = [e, e, e];
    else {
      const near = { center: c, half: Math.max(0.5, want) },
        mid = {
          center: c,
          half: Math.min(
            e.half / 1.2,
            Math.max(want * 1.5, Math.sqrt(want * e.half), G.near ? G.near * 1.9 : W[1].half),
          ),
        };
      W = [e, mid, near];
    }
  }
  let M = win;
  if (live.length && !G.keepMoving) {
    const e = pad(extent(A, live), G.loose ? 1.4 : 1.08);
    //
    if (e.half <= win.half * 1.25 || G.given === false) M = e;
    else {
      //
      const d = e.center.map((v, k) => v - win.center[k]),
        sl = (a) => {
          const o = dot(d, a),
            lim = Math.max(0, e.half - win.half);
          return o - Math.min(lim, Math.max(-lim, o));
        };
      const x = sl(A.r),
        y = sl(A.u);
      M = { center: win.center.map((v, k) => v + A.r[k] * x + A.u[k] * y), half: win.half };
    }
  }
  s.windows = { w: W, mw: M };
  return { w: W, win: M };
}

/*                                                                          */
export const stagedShadowSize = (n) => (n <= 3 ? 4096 : n <= 14 ? 2048 : 1024);

/*                                      */
export function stagedClose(s, close) {
  const G = staged(s),
    lit = (s.info.irradiance || [1]).some((v) => v > 0.05) || s.info.bakeSun > 0.05;
  //
  if (lit) close.lit = Math.max(close.lit, G.lit ?? 1);
  close.hero = [];
  return close;
}

/*                                             */
export function stagedLook(s, c, LOOK) {
  const q = s.shot.look;
  if (s.slk?.c === c && s.slk.q === q) return s.slk.v;
  const v = { ...c, sharp: Math.max(c.sharp || 0, 14), ...(staged(s).look || {}) };
  delete v.owns;
  for (const [k, x] of Object.entries(q || {}))
    if (
      typeof x === 'number' &&
      isFinite(x) &&
      (k in LOOK || k === 'ex') &&
      !['exposure', 'sky', 'div', 'clean', 'debug'].includes(k)
    )
      v[k] = x;
  if (q?.grade && typeof q.grade === 'object') v.grade = { ...c.grade, ...q.grade };
  s.slk = { c, q, v };
  return v;
}
