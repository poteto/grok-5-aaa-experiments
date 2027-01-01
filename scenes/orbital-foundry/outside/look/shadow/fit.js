//
import { dot, mad, sub, mul, cross, len, norm, clamp, camBasis } from '../util.js';

export const xf = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
export const corners = (b, m) =>
  Array.from({ length: 8 }, (_, i) => {
    const p = [0, 1, 2].map((k) => ((i >> k) & 1 ? b.max[k] : b.min[k]));
    return m ? xf(m, p) : p;
  });
const ok = (p) => p && p.length >= 3 && Number.isFinite(p[0] + p[1] + p[2]);

/*                                                        */
export function across(dir) {
  const L = norm(dir),
    f = mul(L, -1),
    r = norm(cross(f, Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0]));
  return { r, u: cross(r, f), f, L };
}

export function extent(A) {
  const e = { x0: 1e30, x1: -1e30, y0: 1e30, y1: -1e30, z0: 1e30, z1: -1e30, n: 0 };
  e.add = (p, r = 0) => {
    if (!ok(p)) return e;
    const x = dot(p, A.r),
      y = dot(p, A.u),
      z = dot(p, A.f);
    if (x - r < e.x0) e.x0 = x - r;
    if (x + r > e.x1) e.x1 = x + r;
    if (y - r < e.y0) e.y0 = y - r;
    if (y + r > e.y1) e.y1 = y + r;
    if (z - r < e.z0) e.z0 = z - r;
    if (z + r > e.z1) e.z1 = z + r;
    e.n++;
    return e;
  };
  e.join = (o) => {
    if (o.n) {
      e.x0 = Math.min(e.x0, o.x0);
      e.x1 = Math.max(e.x1, o.x1);
      e.y0 = Math.min(e.y0, o.y0);
      e.y1 = Math.max(e.y1, o.y1);
      e.z0 = Math.min(e.z0, o.z0);
      e.z1 = Math.max(e.z1, o.z1);
      e.n += o.n;
    }
    return e;
  };
  e.clip = (o) => {
    const c = extent(A);
    if (!e.n || !o.n) return c;
    Object.assign(c, {
      x0: Math.max(e.x0, o.x0),
      x1: Math.min(e.x1, o.x1),
      y0: Math.max(e.y0, o.y0),
      y1: Math.min(e.y1, o.y1),
      z0: e.z0,
      z1: e.z1,
    });
    if (c.x1 > c.x0 && c.y1 > c.y0) c.n = e.n;
    else Object.assign(c, { x0: 1e30, x1: -1e30, y0: 1e30, y1: -1e30 });
    return c;
  };
  e.grow = (g) => {
    const c = extent(A);
    if (e.n) Object.assign(c, { x0: e.x0 - g, x1: e.x1 + g, y0: e.y0 - g, y1: e.y1 + g, z0: e.z0, z1: e.z1, n: e.n });
    return c;
  };
  e.half = () => (e.n ? Math.max(e.x1 - e.x0, e.y1 - e.y0) / 2 : 0);
  e.win = (pad = 0.05, lo = 0.3, hi = 1e9, k = 1.04) => {
    const half = clamp(e.half() * k + pad, lo, hi);
    return { center: mad(mad(mul(A.r, (e.x0 + e.x1) / 2), A.u, (e.y0 + e.y1) / 2), A.f, (e.z0 + e.z1) / 2), half };
  };
  return e;
}

/*                               */
export function hullOf(h) {
  const z = cross(h.x, h.y);
  const loc = (p) => {
    const q = sub(p, h.o);
    return [dot(q, h.x), dot(q, h.y), dot(q, z)];
  };
  const wor = (p) => mad(mad(mad(h.o, h.x, p[0]), h.y, p[1]), z, p[2]);
  const R = (x) => (h.at ? h.at(clamp(x, h.x0, h.x1)) : h.r);
  const off = (p) => {
    const q = loc(p);
    return Math.hypot(q[1], q[2]) - R(q[0]);
  };
  const nrm = (p) => {
    const q = loc(p),
      l = Math.hypot(q[1], q[2]) || 1;
    return norm(mad(mul(h.y, q[1] / l), z, q[2] / l));
  };
  /*                                           */
  const hit = (o, d, far = 200) => {
    const a = loc(o),
      b = [dot(d, h.x), dot(d, h.y), dot(d, z)];
    const A2 = b[1] * b[1] + b[2] * b[2],
      B2 = a[1] * b[1] + a[2] * b[2],
      C2 = a[1] * a[1] + a[2] * a[2] - h.r * h.r;
    if (A2 < 1e-9) return -1;
    const disc = B2 * B2 - A2 * C2;
    if (disc < 0) return -1;
    const s = Math.sqrt(disc),
      t0 = Math.max(0, (-B2 - s) / A2),
      t1 = Math.min(far, (-B2 + s) / A2);
    if (t1 <= t0) return -1;
    const inside = (p) => p[0] > h.x0 && p[0] < h.x1 && Math.hypot(p[1], p[2]) <= R(p[0]) + 1e-3;
    if (inside(a)) return -1;
    if (inside(mad(a, b, t0 + 1e-3))) return t0;
    let prev = t0;
    for (let i = 1; i <= 24; i++) {
      const t = t0 + ((t1 - t0) * i) / 24;
      if (inside(mad(a, b, t))) {
        let lo = prev,
          hi = t;
        for (let k = 0; k < 8; k++) {
          const m = (lo + hi) / 2;
          if (inside(mad(a, b, m))) hi = m;
          else lo = m;
        }
        return hi;
      }
      prev = t;
    }
    return -1;
  };
  return { ...h, z, loc, wor, R, off, nrm, hit };
}

/*                                                 */
export const steps = (dur, per, lo) => Math.round(clamp(Math.ceil((dur || 5) * per), lo, lo * 2));
/*                                                 */
export function cameras(keys, n = 7) {
  const K = (keys || []).filter((k) => k?.position && k.target);
  if (!K.length) return [];
  const tk = Number.isFinite(K[0].u) ? 'u' : Number.isFinite(K[0].t) ? 't' : null,
    timed = tk && K.every((k) => Number.isFinite(k[tk])) && K[K.length - 1][tk] > K[0][tk];
  const pick = (u) => {
    if (!timed) return K[Math.round(u * (K.length - 1))];
    const x = K[0][tk] + u * (K[K.length - 1][tk] - K[0][tk]);
    let b = K[0];
    for (const k of K) if (Math.abs(k[tk] - x) < Math.abs(b[tk] - x)) b = k;
    return b;
  };
  return Array.from({ length: n }, (_, i) => {
    const k = pick(i / (n - 1)),
      B = camBasis(k.fovY || !k.fov ? k : { ...k, fovY: k.fov });
    return { ...B, t: Array.from(k.target), d: Math.max(0.2, len(sub(k.target, k.position))), at: i / (n - 1) };
  });
}
/*                                                                */
export function sees(c, p, m = 0.1, r = 0) {
  const q = sub(p, c.p),
    z = dot(q, c.f);
  if (z < 0.05 - r) return false;
  const h = Math.max(z, 0.05) * c.ty * (1 + m);
  return Math.abs(dot(q, c.r)) < (h * 16) / 9 + r && Math.abs(dot(q, c.u)) < h + r;
}
/*                                                                                       */
export function footprint(cams, H, far) {
  const out = [];
  for (const c of cams) {
    const lim = far(c);
    for (let j = 0; j <= 6; j++)
      for (let i = 0; i <= 10; i++) {
        const x = ((i / 5 - 1) * c.ty * 16) / 9,
          y = (j / 3 - 1) * c.ty,
          d = norm(mad(mad(c.f, c.r, x), c.u, y));
        const t = H.hit(c.p, d, lim);
        if (t > 0) out.push({ p: mad(c.p, d, t), t, hull: true });
        else out.push({ p: mad(c.p, d, Math.min(lim, c.d / Math.max(0.3, dot(d, c.f)))), t: c.d, hull: false });
      }
  }
  return out;
}

/*                                                                             */
export function crewAt(rec, t) {
  try {
    if (rec.crewAll) return (rec.crewAll(t) || []).filter(Boolean);
    const crew = rec.ctx?.crew,
      F = rec.frame || rec.ctx?.frame || { point: (p) => p };
    return (crew?.ids || [])
      .map((id) => {
        const j = crew.joints(t, id);
        if (!j) return null;
        const o = { id, inside: false };
        for (const k in j) if (ok(j[k])) o[k] = F.point(j[k]);
        return o;
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}
export const crewIds = (rec) => rec.ctx?.crew?.ids || [...new Set(crewAt(rec, 0).map((j) => j.id))];
const frameOf = (rec) => rec.frame || rec.ctx?.frame || { point: (p) => p, dir: (d) => d };

/*                                                                     */
export function crewPaths(rec, dur, n = 20) {
  n = Math.max(n, steps(dur, n / 6, n));
  const crew = rec.ctx?.crew,
    F = frameOf(rec),
    by = new Map(),
    H = rec.hull ? hullOf(rec.hull) : null;
  for (let i = 0; i <= n; i++) {
    const t = (dur * i) / n;
    for (const j of crewAt(rec, t)) {
      let P = by.get(j.id);
      if (!P) by.set(j.id, (P = { id: j.id, pts: [], mids: [], body: true, inside: 0, n: 0 }));
      let o = null;
      try {
        o = crew?.outline?.(t, j.id);
      } catch {}
      if (o?.length) for (const p of o) P.pts.push({ p: F.point(p), r: 0.05, t });
      for (const k in j)
        if (ok(j[k])) P.pts.push({ p: j[k], r: o?.length ? 0.14 : k === 'chest' || k === 'head' ? 0.45 : 0.2, t });
      P.mids.push({ p: j.chest || j.pelvis || j.head, t });
      P.n++;
      //
      if (
        j.inside ||
        (H && (j.pelvis || j.chest) && H.off(j.pelvis || j.chest) < -0.2 && H.off(j.chest || j.pelvis) < 0.25)
      )
        P.inside++;
    }
  }
  return [...by.values()];
}

const modelOf = (it) => (Array.isArray(it.model) ? it.model[0] : it.model);
const HELD = /tool|prop|unit|bag|cargo|kit|driver|oru/i;
const THIN = /line|tether|cable|rope|strap|hook|tube|cord|lanyard/i;
//
const SUIT = /^\.(gear|glove|hand|helmet|visor|suit|body|pack|plss|boot|head|torso|arm|leg|skin|cloth|fabric)/i;
const ofCrew = (id, who) =>
  who.some((w) => id === 'astro.' + w || id.startsWith('astro.' + w + '.') || id === String(w));
export const worn = (id, who) => ofCrew(id, who) && !HELD.test(id.replace(/^astro\.[^.]+/, ''));
/*                                                                                                              */
export const suited = (id, who) => {
  if (!ofCrew(id, who)) return false;
  const r = id.replace(/^astro\.[^.]+/, '');
  return r === '' || r === id || (SUIT.test(r) && !HELD.test(r));
};
export const thin = (id) => THIN.test(id);

/*                                           */
export function bagAt(rec, t) {
  try {
    const b = rec.ctx?.crew?.bag?.(t);
    if (!b) return null;
    const F = frameOf(rec),
      M = b.matrix?.length === 16 ? b.matrix : b.length === 16 ? b : null;
    const p = b.position || (M ? [M[12], M[13], M[14]] : b.length === 3 ? b : null);
    if (!ok(p)) return null;
    const s = b.size?.length === 3 ? Array.from(b.size) : [0.7, 0.5, 0.42];
    return {
      p: F.point(Array.from(p)),
      s,
      ax: M ? [0, 4, 8].map((k) => norm(F.dir([M[k], M[k + 1], M[k + 2]]))) : null,
      kind: String(b.kind || ''),
      squash: +(b.squash || b.squeeze || 0) || 0,
    };
  } catch {
    return null;
  }
}

/*                                                                                                     */
export function charBox(C) {
  if (!C || (C.bones?.length || 0) > 1 || C.cache) return null;
  const b = C.bounds;
  return b?.min && ok(b.min) && ok(b.max) && b.max[0] >= b.min[0]
    ? { min: Array.from(b.min), max: Array.from(b.max) }
    : null;
}
/*                                                                                   */
export function sceneCharBox(rec, ch) {
  const L = rec?.ctx?.chars;
  if (!L?.length) return null;
  const id = String(ch.id),
    I = L.find((c) => c.id === id) || L.find((c) => id.endsWith('/' + c.id));
  return I ? charBox(I.ch) : null;
}
export const charKind = (rec, ch) => {
  const id = String(ch.id),
    I = rec?.ctx?.chars?.find((c) => c.id === id || id.endsWith('/' + c.id));
  return String(I?.o?.kind || '');
};

/*                                                           */
export function itemPaths(rec, dur, who) {
  const ns = steps(dur, 10 / 6, 10);
  const ctx = rec.ctx || {},
    F = frameOf(rec),
    out = [];
  for (const it of ctx.items || []) {
    if (!it.moving || it.skip || it.o?.castShadow === false) continue;
    const id = String(it.id);
    if (suited(id, who)) continue;
    const b = modelOf(it)?.bounds,
      isThin = thin(id);
    const r = b?.min ? len(sub(b.max, b.min)) / 2 : 0.2;
    if (r > 8) continue;
    const c = b?.min ? mul(mad(b.min, b.max), 0.5) : [0, 0, 0],
      pts = [];
    for (let i = 0; i <= ns; i++) {
      const t = (dur * i) / ns;
      let M = null;
      try {
        M = ctx._world(it, t);
      } catch {}
      if (M) pts.push({ p: F.point(xf(M, c)), o: F.point([M[12], M[13], M[14]]), r: Math.max(0.15, r * 0.8), t });
    }
    if (pts.length) out.push({ id, pts, mids: pts, thin: isThin, ship: it.slot === 'ship' });
  }
  const pts = [];
  for (let i = 0; i <= ns; i++) {
    const t = (dur * i) / ns,
      b = bagAt(rec, t);
    if (b) pts.push({ p: b.p, r: len(b.s) / 2, t });
  }
  if (pts.length) out.push({ id: 'bag', pts, mids: pts });
  for (const ch of ctx.chars || []) {
    const id = String(ch.id);
    if (suited(id, who) || ch.adopted || ch.o?.castShadow === false || ch.o?.shadow === false) continue;
    const q = [],
      mids = [],
      B = charBox(ch.ch);
    for (let i = 0; i <= 8; i++) {
      try {
        const t = (dur * i) / 8,
          m = ch.at?.(t)?.m;
        if (!m) continue;
        if (B) {
          for (const p of corners(B, m)) q.push({ p: F.point(p), r: 0.05, t });
          mids.push({ p: F.point(xf(m, mul(mad(B.min, B.max), 0.5))), t });
        } else {
          const s = ch.sphere?.(t);
          const e = s
            ? { p: F.point([s[0], s[1], s[2]]), r: Math.min(s[3], 1.5) * 0.8, t }
            : { p: F.point([m[12], m[13], m[14]]), r: 1.0, t };
          q.push(e);
          mids.push(e);
        }
      } catch {}
    }
    if (q.length) out.push({ id, pts: q, mids, thin: thin(id) });
  }
  return out;
}

/*                                                          */
export function scenePaths(scene, i, shot, who, n = 10, rec = null) {
  n = 2 * Math.ceil(Math.max(n, steps(shot.duration, n / 6, n)) / 2);
  const out = [],
    id = shot.id,
    at = (k) => scene.frameAt(shot.start + shot.duration * Math.min(0.999, Math.max(0.001, k / n)), i);
  const frames = Array.from({ length: n + 1 }, (_, k) => at(k));
  const bare = (s) => String(s).replace(id + '/', '');
  const hosted = new Set();
  for (const d of scene.deformers || []) {
    if (d.shots && !d.shots.includes(id)) continue;
    if (d.host) hosted.add(d.host);
    const name = String(d.host || d.id);
    if (suited(bare(name), who)) continue;
    const pts = [],
      mids = [];
    for (let k = 0; k <= n; k += 2) {
      const t = frames[k].local;
      if (d.character && scene.characters?.length) {
        hosted.delete(d.host);
        continue;
      }
      if (d.character) {
        let b = null;
        try {
          b = scene.boundsAt(d.id, frames[k]);
        } catch {}
        if (b?.min) {
          for (const p of corners(b)) pts.push({ p, r: 0, t });
          mids.push({ p: b.center, t });
        }
        continue;
      }
      let s = null;
      try {
        s = scene.surfaceAt(d.id, frames[k]);
      } catch {}
      const P = s?.positions;
      if (!P?.length) continue;
      const step = Math.max(1, Math.floor(P.length / 3 / 300)) * 3,
        c = [0, 0, 0];
      let m = 0;
      for (let q = 0; q + 2 < P.length; q += step) {
        const p = [P[q], P[q + 1], P[q + 2]];
        if (!ok(p)) continue;
        pts.push({ p, r: 0.03, t });
        c[0] += p[0];
        c[1] += p[1];
        c[2] += p[2];
        m++;
      }
      if (m) mids.push({ p: mul(c, 1 / m), t });
    }
    if (pts.length) out.push({ id: name, pts, mids, thin: thin(name) || d.kind === 'tube' || d.kind === 'strap' });
  }
  for (const I of scene.instances || []) {
    if (
      !I.moving ||
      I.still ||
      I.castShadow === false ||
      !I.model?.bounds ||
      (I.shots && !I.shots.includes(id)) ||
      suited(bare(I.id), who)
    )
      continue;
    if (scene.characters?.length && (I.spec?.character || I.charHost)) continue;
    if (hosted.has(I.id)) continue;
    const b = I.model.bounds,
      r = len(sub(b.max, b.min)) / 2;
    if (!(r > 0) || r > 8) continue;
    const pts = [],
      mids = [];
    for (const f of frames) {
      try {
        if (!scene.visibleAt(I.id, f)) continue;
        const M = scene.poseAt(I.id, f);
        if (!M) continue;
        for (const p of corners(b, M)) pts.push({ p, r: 0.02, t: f.local });
        mids.push({ p: xf(M, mul(mad(b.min, b.max), 0.5)), t: f.local });
      } catch {}
    }
    if (pts.length) out.push({ id: String(I.id), pts, mids, thin: thin(I.id), ship: /^ship/.test(bare(I.id)) });
  }
  for (const ch of scene.characters || []) {
    try {
      if (!ch.in(i) || suited(bare(ch.id), who) || hosted.has(ch.id)) continue;
      const pts = [],
        mids = [];
      const B = sceneCharBox(rec, ch);
      for (const f of frames) {
        if (B) {
          const M = ch.matrixAt(i, f.local);
          if (M) {
            for (const p of corners(B, M)) pts.push({ p, r: 0.05, t: f.local });
            mids.push({ p: xf(M, mul(mad(B.min, B.max), 0.5)), t: f.local });
          }
          continue;
        }
        const b = ch.boundsAt(i, f.local);
        if (b) {
          for (const p of corners(b)) pts.push({ p, r: 0, t: f.local });
          mids.push({ p: b.center, t: f.local });
        }
      }
      if (pts.length) out.push({ id: String(ch.id), pts, mids, body: !who.length, thin: thin(String(ch.id)) });
    } catch {}
  }
  return out;
}

/* 
                        
                                                                      
                                                                            
                                                                                                     
 */
export function fitWindows({ sun, cams, hull, paths, focus, given, rails = [], dense = [], S, N = 2048 }) {
  const A = across(sun),
    H = hullOf(hull);
  const dist = cams.reduce((a, c) => a + c.d, 0) / cams.length;
  const halfH = Math.max(...cams.map((c) => c.d * c.ty));
  const halfMin = Math.min(...cams.map((c) => c.d * c.ty));
  //
  const all = extent(A);
  for (let k = 0; k <= 12; k++) {
    const x = H.x0 + ((H.x1 - H.x0) * k) / 12,
      r = Math.max(H.R(x), 0.5);
    for (let a = 0; a < 8; a++)
      all.add(H.wor([x, Math.cos((a * Math.PI) / 4) * r, Math.sin((a * Math.PI) / 4) * r]), 0.5);
  }
  for (const x of [H.x0, H.x0 + 8, H.x1 - 12, H.x1 - 4]) for (const s of [-1, 1]) all.add(H.wor([x, 0, s * (H.r + 4)]));
  let outer = all.win(0.5);
  if (given?.[0] && given[0].half < outer.half * 0.5) outer = given[0];
  //
  const nearF = footprint(cams, H, (c) => c.d * 1.8 + 0.3),
    farF = footprint(cams, H, (c) => c.d * 4 + 4);
  const near = extent(A),
    far = extent(A);
  for (const q of nearF) near.add(q.p);
  for (const q of farF) far.add(q.p);
  const close = halfH < 6;
  const mid = cams[cams.length >> 1],
    fc = focus?.center ? Array.from(focus.center) : mid.t;
  //
  const reachF = far.grow(0.3),
    seen = extent(A),
    cast = extent(A),
    solid = extent(A);
  let reach = 0;
  const bodies = paths.filter((P) => P.body);
  const home = bodies.length ? bodies[0].mids[0].p : fc;
  for (const P of paths) {
    const vis = P.mids.some((m) => cams.some((c) => sees(c, m.p, 0.15, P.body ? 0.8 : 0.2)));
    const nearby =
      !P.thin &&
      !P.ship &&
      P.mids.some((m) => len(sub(m.p, fc)) < 7.5 || bodies.some((B) => len(sub(m.p, B.mids[0].p)) < 2));
    const e = extent(A);
    for (const q of P.pts) {
      if (P.body || vis || nearby || cams.some((c) => sees(c, q.p, 0.1, q.r))) e.add(q.p, q.r);
      else {
        const x = dot(q.p, A.r),
          y = dot(q.p, A.u);
        if (x > reachF.x0 && x < reachF.x1 && y > reachF.y0 && y < reachF.y1) e.add(q.p, q.r);
      }
      if (q.o && nearby) e.add(q.o, 0.12);
    }
    if (!e.n) continue;
    //
    if (!P.body && bodies.length && !vis && len(sub(P.mids[0].p, home)) > 12) continue;
    P.e = e;
    P.vis = vis;
    cast.join(e);
    if (!P.thin) solid.join(e);
    if (vis && !P.thin) seen.join(e.clip(near.grow(0.25)));
    //
    if (!P.thin)
      for (let k = 0; k < P.pts.length; k += Math.max(1, P.pts.length >> 5)) {
        const p = P.pts[k].p,
          t = H.hit(p, A.f, 12);
        if (t > 0 && cams.some((c) => sees(c, mad(p, A.f, t), 0.1))) reach = Math.max(reach, t);
        else if (t < 0 && H.off(p) < 0) reach = Math.max(reach, 2.5);
      }
  }
  //
  let wN,
    wM,
    pass = false;
  const ray = (c, x, y) => norm(mad(mad(c.f, c.r, (x * c.ty * 16) / 9), c.u, y * c.ty));
  const shown = (c, x, y, k = 1.5) => {
    const d = ray(c, x, y),
      t = H.hit(c.p, d, c.d * k + 0.2);
    return mad(c.p, d, t > 0 ? t : c.d);
  };
  if (close) {
    const core = extent(A),
      heart = extent(A);
    for (const c of cams) {
      for (const [x, y] of [
        [0, 0],
        [-0.7, -0.7],
        [0.7, -0.7],
        [-0.7, 0.7],
        [0.7, 0.7],
        [-0.8, 0],
        [0.8, 0],
        [0, -0.8],
        [0, 0.8],
      ])
        core.add(shown(c, x, y));
      //
      for (const [x, y] of [
        [0, 0],
        [-0.55, -0.55],
        [0.55, -0.55],
        [-0.55, 0.55],
        [0.55, 0.55],
        [0, 0.6],
        [0, -0.6],
      ])
        heart.add(shown(c, x, y, 1.8), 0.06);
    }
    core.join(heart);
    //
    for (const q of nearF)
      if (q.hull && q.t < 3.5) {
        const e = core.grow(0).add(q.p, 0.05);
        if (e.half() * 1.04 + 0.08 <= 1.6 * (S.nearK || 1)) core.add(q.p, 0.05);
      }
    if (seen.n) core.join(seen.clip(core.grow(halfH * 0.4)));
    const lim = Math.max(1.6, halfH * 2.0) * (S.nearK || 1);
    //
    const det = dense
      .filter((q) => cams.some((c) => len(sub(q.p, c.p)) < c.d * 1.6 + 0.3 && sees(c, q.p, 0, Math.min(q.r, 0.3))))
      .sort((a, b) => len(sub(a.p, mid.t)) - len(sub(b.p, mid.t)));
    for (const q of det) {
      const r = Math.min(q.r, 0.4),
        e = core.grow(0).add(q.p, r);
      if (e.half() * 1.04 + 0.08 <= Math.max(lim, core.half())) core.add(q.p, r);
    }
    //
    const ends = rails
      .flatMap((r) => [r.a, r.b])
      .filter((p) => len(sub(p, fc)) <= 3)
      .sort((a, b) => len(sub(a, mid.t)) - len(sub(b, mid.t)));
    for (const p of ends) {
      const e = core.grow(0).add(p, 0.1);
      if (e.half() * 1.04 + 0.08 <= Math.max(lim, core.half())) core.add(p, 0.1);
    }
    const cap = Math.max(lim, 1.2, Math.min(heart.half() * 1.1 + 0.1, lim * 1.6));
    wN = core.win(0.08, 0.6, cap);
    if (core.half() * 1.04 + 0.08 > cap) {
      //
      const hw = heart.win(0, wN.half, wN.half),
        slack = Math.max(0, wN.half - heart.half());
      const dx = clamp(dot(sub(wN.center, hw.center), A.r), -slack, slack),
        dy = clamp(dot(sub(wN.center, hw.center), A.u), -slack, slack);
      wN = { center: mad(mad(hw.center, A.r, dx), A.u, dy), half: wN.half };
    }
    const fm0 = far.grow(0).join(core);
    for (const p of ends) fm0.add(p, 0.15);
    const fm = fm0.win(0.3, wN.half * 2.2, Math.max(wN.half * 2.5, Math.min(outer.half * 0.6, wN.half * 4)));
    wM = fm;
  } else {
    //
    const e = solid.n ? solid.grow(1.0) : extent(A).add(fc, 4);
    for (const r of rails) for (const p of [r.a, r.b]) if (len(sub(p, fc)) <= 5) e.add(p, 0.2);
    wN = e.win(0.4, 3.5, 7);
    wM = { center: wN.center, half: clamp(wN.half * 2.6, wN.half * 1.8, outer.half * 0.7) };
    //
    const low = cams.filter((c) => {
      const o = H.off(c.p);
      return o > 0 && o < 2.5;
    });
    if (low.length) {
      const fore = extent(A),
        heart = extent(A);
      for (const c of low)
        for (let j = 0; j <= 8; j++)
          for (let i = 0; i <= 12; i++) {
            const x = i / 6 - 1,
              y = j / 4 - 1,
              d = ray(c, x, y),
              t = H.hit(c.p, d, 6);
            if (t < 0) continue;
            const p = mad(c.p, d, t);
            if (t < 4.5) fore.add(p, 0.05);
            if (t < 3.2 && Math.abs(x) < 0.7) heart.add(p, 0.05);
          }
      if (fore.n > 6) {
        pass = true;
        const cap = 2.6 * (S.nearK || 1);
        for (const q of dense)
          if (low.some((c) => sees(c, q.p, 0) && len(sub(q.p, c.p)) < 4.5)) fore.add(q.p, Math.min(q.r, 0.3));
        let w = fore.win(0.1, 1.2, cap);
        if (fore.half() * 1.04 + 0.1 > cap && heart.n) {
          const hw = heart.win(0, cap, cap),
            slack = Math.max(0, cap - heart.half());
          w = {
            center: mad(
              mad(hw.center, A.r, clamp(dot(sub(w.center, hw.center), A.r), -slack, slack)),
              A.u,
              clamp(dot(sub(w.center, hw.center), A.u), -slack, slack),
            ),
            half: cap,
          };
        }
        const m = e.grow(0).add(w.center, w.half);
        for (const c of low)
          for (let j = 0; j <= 6; j++)
            for (let i = 0; i <= 10; i++) {
              const d = ray(c, i / 5 - 1, j / 3 - 1),
                t = H.hit(c.p, d, 12);
              if (t > 0) m.add(mad(c.p, d, t));
            }
        wM = m.win(1.0, Math.max(w.half * 2, wN.half * 1.3), Math.max(wN.half * 1.8, 9));
        wN = w;
      }
    }
  }
  if (wM.half >= outer.half * 0.85) wM = { center: wM.center, half: outer.half * 0.8 };
  if (wN.half >= wM.half * 0.8) wN = { center: wN.center, half: wM.half * 0.6 };
  //
  let mover,
    second = null,
    follow = null,
    whole = null,
    apart = false;
  if (cast.n) {
    //
    let e = solid.n ? solid.grow(0) : cast.grow(0);
    if (solid.n) e.join(cast.clip(close ? far.grow(0.4) : solid.grow(1.5)));
    mover = whole = e.win(0.08, 0.6, 14, 1.05);
    const px = (2 * halfMin) / 1080,
      want = Math.max(0.8, (px * (pass ? 0.8 : 1.5) * N) / 2);
    let group = paths.filter((P) => P.e && !P.thin),
      ge = e;
    if ((close || pass) && S.second) {
      //
      const G = clusters(A, group, 0.6);
      if (G.length > 1) {
        for (const g of G) g.w = weight(g.list, cams);
        G.sort((a, b) => b.w - a.w);
        const lead = G[0],
          rest = extent(A);
        for (const g of G.slice(1)) rest.join(g.e);
        //
        const le = lead.e.grow(0).join(cast.clip(lead.e.grow(0.3)));
        const w1 = le.win(0.08, 0.6, 14, 1.05);
        if (w1.half < mover.half * 0.75 && (S.second > 1 || mover.half > Math.max(1.3, want * 0.8))) {
          const gapTo = gap(le, rest);
          if (gapTo > 0.25) {
            const re = rest.grow(0).join(cast.clip(rest.grow(Math.min(0.3, gapTo / 2))));
            second = re.win(0.08, 0.6, 14, 1.05);
            mover = w1;
            apart = true;
            group = lead.list;
            ge = le;
            //
            const c1 = [dot(w1.center, A.r), dot(w1.center, A.u)],
              sq = Object.assign(extent(A), {
                x0: c1[0] - w1.half,
                x1: c1[0] + w1.half,
                y0: c1[1] - w1.half,
                y1: c1[1] + w1.half,
                n: 1,
              });
            if (gap(sq, rest) < 0.05) {
              second = whole;
              apart = false;
            }
          } else if (mover.half > want * 1.2) {
            second = whole;
            mover = w1;
            group = lead.list;
            ge = le;
          }
        }
      } else if (mover.half > want * (pass ? 1.5 : 2)) {
        let t = (solid.n ? solid : cast).clip(near.grow(0.15));
        if (!t.n) t = e;
        const most = want * (pass ? 1 : 1.3);
        let w = t.win(0.06, 0.6, most);
        if (t.half() > most) {
          const lead = group.filter((P) => P.vis).sort((a, b) => weight([b], cams) - weight([a], cams))[0];
          if (lead) {
            const le = lead.e.clip(near.grow(0.15));
            if (le.n) w = le.win(0.06, 0.6, most);
          }
        }
        if (w.half < mover.half * (pass ? 0.7 : 0.6)) {
          second = mover;
          mover = w;
          group = [];
        }
      }
    }
    //
    if ((close || pass) && S.follow !== 0 && group.length && (!second || apart)) {
      const F = follower(
        A,
        group,
        paths.filter((P) => P.e && P.thin),
        ge,
        second,
      );
      if (F && F.half < mover.half * 0.8) {
        follow = F.at;
        mover = { center: F.at(0), half: F.half };
      }
    }
  } else mover = whole = { center: wN.center, half: Math.max(1, wN.half) };
  return {
    windows: [outer, wM, wN],
    mover,
    second,
    apart,
    follow,
    whole,
    dist,
    halfH,
    halfMin,
    close,
    pass,
    reach: clamp(reach + 0.5, 1.5, 10),
  };
}

/*                                                                           */
const gap = (a, b) => Math.max(0, a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);
function clusters(A, list, g) {
  let G = list.map((P) => ({ list: [P], e: P.e.grow(0) }));
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < G.length && !again; i++)
      for (let j = i + 1; j < G.length; j++)
        if (gap(G[i].e, G[j].e) < g) {
          G[i].list.push(...G[j].list);
          G[i].e.join(G[j].e);
          G.splice(j, 1);
          again = true;
          break;
        }
  }
  return G;
}
/*                                                              */
function weight(list, cams) {
  let w = 0;
  for (const P of list) {
    const size = P.body ? 1 : 0.4,
      step = Math.max(1, Math.floor(P.mids.length / 8));
    let s = 0,
      n = 0;
    for (let k = 0; k < P.mids.length; k += step) {
      const m = P.mids[k],
        c = cams[Math.min(cams.length - 1, Math.floor((k / P.mids.length) * cams.length))];
      const q = sub(m.p, c.p),
        z = dot(q, c.f);
      n++;
      if (z < 0.1) continue;
      const h = z * c.ty,
        x = Math.abs(dot(q, c.r)) / ((h * 16) / 9),
        y = Math.abs(dot(q, c.u)) / h;
      const inside = clamp(1.3 - Math.max(x, y), 0, 1);
      s += inside / (h * h);
    }
    w += (size * s) / Math.max(n, 1);
  }
  return w;
}
/*                                                           */
function follower(A, group, thins, all, other) {
  let dur = 0;
  for (const P of group) for (const q of P.pts) dur = Math.max(dur, q.t || 0);
  if (!(dur > 0)) return null;
  const n = steps(dur, 20 / 6, 20),
    E = Array.from({ length: n + 1 }, () => extent(A));
  const put = (P, keep) => {
    const ts = [...new Set(P.pts.map((q) => q.t || 0))].sort((a, b) => a - b),
      g = ts.length > 1 ? (ts[ts.length - 1] - ts[0]) / (ts.length - 1) : dur;
    for (const q of P.pts) {
      if (keep && !keep(q)) continue;
      const t = q.t || 0,
        a = Math.max(0, Math.floor(((t - g) / dur) * n)),
        b = Math.min(n, Math.ceil(((t + g) / dur) * n));
      for (let k = a; k <= b; k++) E[k].add(q.p, q.r);
    }
  };
  for (const P of group) put(P);
  const box = all.grow(0.3);
  for (const P of thins)
    put(P, (q) => {
      const x = dot(q.p, A.r),
        y = dot(q.p, A.u);
      return x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1;
    });
  if (E.some((e) => !e.n)) return null;
  let C = E.map((e) => [(e.x0 + e.x1) / 2, (e.y0 + e.y1) / 2]);
  for (let it = 0; it < 3; it++)
    C = C.map((c, i) => {
      const a = C[Math.max(0, i - 1)],
        b = C[Math.min(n, i + 1)];
      return [(a[0] + 2 * c[0] + b[0]) / 4, (a[1] + 2 * c[1] + b[1]) / 4];
    });
  let h = 0;
  E.forEach((e, i) => {
    h = Math.max(h, C[i][0] - e.x0, e.x1 - C[i][0], C[i][1] - e.y0, e.y1 - C[i][1]);
  });
  const half = clamp(h * 1.05 + 0.08, 0.6, 14),
    z = (all.z0 + all.z1) / 2;
  if (other) {
    const o = [dot(other.center, A.r), dot(other.center, A.u)];
    if (C.some((c) => Math.max(Math.abs(c[0] - o[0]), Math.abs(c[1] - o[1])) < half + other.half)) return null;
  }
  return {
    half,
    at: (t) => {
      const x = clamp((t / dur) * n, 0, n),
        i = Math.min(n - 1, Math.floor(x)),
        u = x - i;
      return mad(
        mad(mul(A.r, C[i][0] + (C[i + 1][0] - C[i][0]) * u), A.u, C[i][1] + (C[i + 1][1] - C[i][1]) * u),
        A.f,
        z,
      );
    },
  };
}

/*                                                                                                      */
export function denseSpots(rec) {
  const ctx = rec.ctx || {},
    F = frameOf(rec),
    out = [];
  const sph = (b) =>
    b?.length >= 4
      ? { p: [b[0], b[1], b[2]], r: b[3] }
      : b?.min && b.max
        ? { p: mul(mad(b.min, b.max), 0.5), r: len(sub(b.max, b.min)) / 2 }
        : null;
  const ofMesh = (m) => {
    const P = m?.positions || m?.v,
      st = m?.positions ? 3 : 10;
    if (!P?.length) return null;
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9],
      step = Math.max(1, Math.floor(P.length / st / 200)) * st;
    for (let i = 0; i + 2 < P.length; i += step)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], P[i + k]);
        hi[k] = Math.max(hi[k], P[i + k]);
      }
    return sph({ min: lo, max: hi });
  };
  try {
    for (const it of ctx.items || []) {
      if (it.moving || it.skip) continue;
      const m = modelOf(it);
      if (!m) continue;
      const M = it.xf && it.rest ? null : it.rest;
      const add = (s) => {
        if (s && ok(s.p) && s.r < 4) out.push({ p: F.point(M ? xf(M, s.p) : s.p), r: s.r });
      };
      const walk = (d, part, depth = 0) => {
        if (!d || typeof d !== 'object' || depth > 2 || out.length > 400) return;
        if (Array.isArray(d)) {
          if (d[0] && (d[0].positions || d[0].v)) add(ofMesh(d[0]));
          else d.forEach((q) => walk(q, part, depth + 1));
          return;
        }
        if (d.shadow === 'base') return;
        if (d.bounds) return add(sph(d.bounds));
        if (Array.isArray(d.chunks)) {
          for (const c of d.chunks) walk(c, null, depth + 1);
          return;
        }
        const I = d.instances;
        if (I) {
          const L = I.list,
            n = L ? L.length : (I.matrix?.length || 0) / 16,
            st = Math.max(1, Math.floor(n / 60));
          for (let i = 0; i < n; i += st) {
            const q = L
              ? L[i].matrix
              : I.matrix.subarray
                ? I.matrix.subarray(i * 16, i * 16 + 16)
                : I.matrix.slice(i * 16, i * 16 + 16);
            if (q) add({ p: [q[12], q[13], q[14]], r: 0.15 });
          }
          return;
        }
        add(ofMesh(d.mesh || d.levels?.[0] || d) || sph(part?.bounds || m.bounds));
      };
      if (m.dense) walk(m.dense, null);
      for (const p of m.parts || []) if (p?.dense) walk(p.dense, p);
    }
  } catch {}
  return out;
}
