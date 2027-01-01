//
import { L, hull, normal, radius } from '../layout.js';
import { v3, turn } from './rig.js';
import { weightAt } from './beats.js';
import { cameraKeys, cameraAt } from '../../stage/camera.js';
import { FILM } from './film.js';
const { add, sub, mul, madd, norm, cross, mix, len, dot, perp } = v3;
const D = Math.PI / 180,
  ASP = 16 / 9;
const thOf = (p) => Math.atan2(p[2], p[1]) / D;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/*                                                                */
const site = (x, th, h) => hull(x + (L.shift || 0), th, h);

/*                                                       */
function track(crew, id, fallback, dur, win = 0.8) {
  const n = 50,
    S = [];
  //
  const mid = (t) => {
    const P = bulk(crew, t, id);
    if (P.length < 4) return crew?.center(t, id) || null;
    return [0, 1, 2].map((i) => (Math.min(...P.map((p) => p[i])) + Math.max(...P.map((p) => p[i]))) / 2);
  };
  for (let i = 0; i <= n; i++) S.push(mid((dur * i) / n));
  if (S.every((s) => !s)) return () => fallback;
  let last = S.find(Boolean);
  for (let i = 0; i <= n; i++) S[i] = S[i] ? (last = S[i]) : last;
  const w = Math.max(1, Math.round((win / dur) * n));
  const F = S.map((_, i) => {
    let a = [0, 0, 0],
      k = 0;
    for (let j = -w; j <= w; j++) {
      const q = S[Math.min(n, Math.max(0, i + j))],
        g = 1 - Math.abs(j) / (w + 1);
      a = madd(a, q, g);
      k += g;
    }
    return mul(a, 1 / k);
  });
  return (t) => {
    const u = Math.min(n, Math.max(0, (t / dur) * n)),
      i = Math.min(n - 1, Math.floor(u));
    return mix(F[i], F[i + 1], u - i);
  };
}
const mean = (f, dur) => {
  let a = [0, 0, 0];
  for (let i = 0; i <= 10; i++) a = madd(a, f((dur * i) / 10), 1 / 11);
  return a;
};
/*                                                                                     */
const local = (th, [a, o, c]) => norm(add(add([a, 0, 0], mul(normal(th), o)), mul(normal(th + 90), c)));
/*                                            */
const clear = (p, h = 0.7) => {
  const r = Math.hypot(p[1], p[2]),
    m = radius(p[0]) + h;
  return r >= m || p[0] < L.ship.x0 - 1 ? p : [p[0], (p[1] * m) / r, (p[2] * m) / r];
};
const basis = (f, up) => {
  f = norm(f);
  const r = norm(cross(f, up));
  return { f, r, u: cross(r, f) };
};
/*                                                      */
function aim(pos, p, up, fov, sx = 0, sy = 0) {
  const d = len(sub(p, pos)),
    B = basis(sub(p, pos), up),
    ty = Math.tan((fov * D) / 2);
  return madd(pos, norm(madd(madd(B.f, B.r, -sx * ty * ASP), B.u, -sy * ty)), d);
}
const KEYS = ['head', 'pelvis', 'chest', 'handL', 'handR', 'footL', 'footR'];
const pts = (j) => (j ? KEYS.map((k) => j[k]).filter(Boolean) : []);
/*                                                                       */
const bulk = (crew, t, id) => {
  if (crew?.outline) return crew.outline(t, id).slice();
  const j = crew?.joints(t, id),
    P = pts(j);
  if (!j?.head || !j.pelvis) return P;
  const s = norm(sub(j.head, j.pelvis));
  P.push(madd(j.head, s, 0.18));
  const f = crew.facing?.(t, id);
  if (f && j.chest) P.push(madd(madd(j.chest, f, -0.4), s, 0.25), madd(madd(j.chest, f, -0.4), s, -0.3));
  return P;
};
/*                                                         */
function box(c, P) {
  const B = basis(sub(c.target, c.position), c.up),
    ty = Math.tan((c.fov * D) / 2);
  let b = [9, 9, -9, -9],
    z = 0,
    n = 0;
  for (const p of P) {
    const d = sub(p, c.position),
      w = dot(d, B.f);
    if (w < 0.2) return null;
    const x = dot(d, B.r) / w / ty / ASP,
      y = dot(d, B.u) / w / ty;
    b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
    z += w;
    n++;
  }
  return n ? { b, z: z / n } : null;
}

/* 
                                                                                           
                                                                                                      
 */
function twoPoint(pos, P, Q, sp, sq, f0 = 40, f1 = 70) {
  const a = norm(sub(P, pos)),
    b = norm(sub(Q, pos)),
    ang = Math.acos(clamp(dot(a, b), -1, 1));
  const span = Math.hypot((sq[0] - sp[0]) * ASP, sq[1] - sp[1]);
  const fov = clamp((2 * Math.atan((2 * Math.tan(ang / 2)) / span)) / D, f0, f1),
    ty = Math.tan((fov * D) / 2);
  //
  const ca = norm([sp[0] * ty * ASP, sp[1] * ty, -1]),
    cb = norm([sq[0] * ty * ASP, sq[1] * ty, -1]);
  //
  const frameOf = (u, v) => {
    const m = norm(add(u, v)),
      x = perp(m, sub(v, u));
    return [x, cross(m, x), m];
  };
  const W = frameOf(a, b),
    C = frameOf(ca, cb);
  const toW = (c) => [0, 1, 2].map((i) => W[0][i] * dot(c, C[0]) + W[1][i] * dot(c, C[1]) + W[2][i] * dot(c, C[2]));
  return { f: norm(toW([0, 0, -1])), up: norm(toW([0, 1, 0])), fov };
}

/*                                                                            */
function closeCam(c, f, dur, k = 1) {
  const m = mean(f, dur),
    th = c.th ?? thOf(m);
  //
  if (c.glide) {
    const p0 = f(0),
      p1 = f(dur * c.glide),
      e = c.ease ?? 0;
    f = (t) => {
      const u = clamp(t / dur, 0, 1);
      return mix(p0, p1, u + e * u * (1 - u));
    };
  }
  return (t, u) => {
    let p = mix(m, f(t), c.follow);
    const d = lerp(c.dist, c.dist1 ?? c.dist, u) * k,
      dir = local(th, mix(c.off, c.off1 || c.off, u));
    //
    if (c.steady) p = madd(p, dir, (c.steady - c.follow) * dot(sub(f(t), m), dir));
    const pos = clear(madd(p, dir, d), c.clear ?? 0.7),
      up = local(th, c.up);
    return { position: pos, target: aim(pos, p, up, c.fov, c.sx || 0, c.sy || 0), up, fov: c.fov };
  };
}

const overlap = (A, B, g = 0.08) => {
  const ox = Math.min(A.b[2], B.b[2]) - Math.max(A.b[0], B.b[0]) + g,
    oy = Math.min(A.b[3], B.b[3]) - Math.max(A.b[1], B.b[1]) + g;
  const area = Math.max(0.02, (A.b[2] - A.b[0]) * (A.b[3] - A.b[1]));
  return ox > 0 && oy > 0 ? Math.min(1, (ox * oy) / area) : 0;
};
const seen = (cam, p) => {
  const q = box(cam, [p]);
  return q && Math.abs(q.b[0]) < 0.95 && Math.abs(q.b[1]) < 0.95 ? q : null;
};
/*                                            */
const hidden = (cam, p) => {
  for (let i = 1; i < 12; i++) {
    const q = mix(cam.position, p, i / 12);
    if (q[0] > L.ship.x0 && q[0] < L.ship.x1 && Math.hypot(q[1], q[2]) < radius(q[0]) - 0.02) return true;
  }
  return false;
};
/*                             */
const spine = (j) => (j?.head && (j.pelvis || j.chest) ? norm(sub(j.head, j.pelvis || j.chest)) : null);
/*                                                           */
const stance = (j) => (j?.head && j.footL && j.footR ? norm(sub(j.head, mix(j.footL, j.footR, 0.5))) : spine(j));
/*                                                                                                                */
function lean(cam, s) {
  if (!s) return null;
  const B = basis(sub(cam.target, cam.position), cam.up),
    x = dot(s, B.r),
    y = dot(s, B.u);
  return { a: Math.atan2(x, y) / D, show: Math.hypot(x, y) };
}
const upright = (cam, s) => {
  const l = lean(cam, s);
  return l ? clamp(1 - Math.abs(l.a) / 45, 0, 1) * clamp((l.show - 0.3) / 0.4, 0, 1) : 0;
};
/*                                                                                */
function offUpright(cc, crew, f, dur, who, min = 40) {
  if (!crew || !min || cc.level) return cc;
  const cam = closeCam(cc, f, dur),
    th = cc.th ?? thOf(mean(f, dur));
  let x = 0,
    y = 0,
    w = 0;
  for (let i = 0; i < 9; i++) {
    const t = (dur * (i + 0.5)) / 9,
      q = cam(t, t / dur);
    for (const k of who) {
      const l = lean(q, spine(crew.joints(t, k)));
      if (!l || l.show < 0.35) continue;
      x += Math.sin(l.a * D) * l.show;
      y += Math.cos(l.a * D) * l.show;
      w += l.show;
    }
  }
  if (w < 2) return cc;
  const a = Math.atan2(x, y) / D;
  if (Math.abs(a) >= min) return cc;
  const sg = Math.abs(a) > 4 ? Math.sign(a) : cc.lean || 1,
    q = cam(dur / 2, 0.5),
    B = basis(sub(q.target, q.position), q.up);
  //
  const r = (sg * min - a) * D,
    u = turn(B.u, B.f, -r);
  return { ...cc, th, up: [u[0], dot(u, normal(th)), dot(u, normal(th + 90))], rolled: r / D };
}
const inFlap = (p) =>
  p[0] > 13.8 && p[0] < 22 && Math.abs(thOf(p) - 70) < 12 && Math.hypot(p[1], p[2]) < radius(p[0]) + 3;

/*                                                                                                                                          */
function solveClose(c, crew, f, dur, who, others, shot = 'work') {
  if (!crew || c.fixed) return closeCam(c, f, dur);
  const T = Array.from({ length: 11 }, (_, i) => dur * (0.02 + (0.96 * i) / 10));
  const S = T.map((t) => ({
    t,
    w: weightAt(shot, crew, t),
    sp: spine(crew.joints(t, who)),
    fc: crew.facing?.(t, who),
    me: bulk(crew, t, who),
    them: others
      .map((o) => {
        const p = pts(crew.joints(t, o));
        p.k = o === 'C' ? 0.5 : 1;
        return p;
      })
      .filter((p) => p.length),
  }));
  if (!S[0].me.length) return closeCam(c, f, dur);
  const size = (cam) => {
    const h = S.map((s) => {
      const q = box(cam(s.t, s.t / dur), s.me);
      return q ? Math.max(q.b[3] - q.b[1], (q.b[2] - q.b[0]) * ASP * 0.65) / 2 : 0;
    }).sort((a, b) => a - b);
    return h[5];
  };
  const scaled = (cc) => {
    let k = 1;
    if (c.size)
      for (let i = 0; i < 3; i++) {
        const h = size(closeCam(cc, f, dur, k));
        if (h > 0) k = clamp((k * (h + 0.04)) / c.size, 0.6, 1.6);
      }
    //
    if (c.size) {
      const cam = closeCam(cc, f, dur, k);
      let o = 0;
      for (const s of S) {
        const q = box(cam(s.t, s.t / dur), s.me);
        if (q) o = Math.max(o, ...q.b.map(Math.abs));
      }
      if (o > 0.95) k *= Math.min(1.25, o / 0.95);
    }
    return closeCam(cc, f, dur, k);
  };
  let best = null;
  const sw = c.search ?? 0.3;
  const bases = [c, ...(c.alts || []).map((a) => ({ ...c, off1: a.off, ...a }))].map((b) =>
    offUpright(b, crew, f, dur, [who], c.tilt ?? 40),
  );
  bases.forEach((c, bi) => {
    for (const da of [-1, 0, 1])
      for (const dO of [-1, 0, 1])
        for (const dc of [-1, 0, 1]) {
          const sh = (o) => [o[0] + da * sw * 0.5, clamp(o[1] + dO * sw * 0.5, 0.2, 0.7), o[2] + dc * sw * 0.8];
          const cc = { ...c, off: sh(c.off), off1: sh(c.off1 || c.off) },
            cam = scaled(cc);
          let total = 0.4 * (Math.abs(da) + Math.abs(dO) + Math.abs(dc)) + (bi ? 1.5 + 0.5 * bi : 0);
          for (const s of S) {
            let cost = 0;
            const q = cam(s.t, s.t / dur),
              A = box(q, s.me);
            if (!A) {
              total += 5 * s.w;
              continue;
            }
            cost += 0.6 * upright(q, s.sp);
            const vd = norm(sub(q.position, q.target));
            if (s.fc) cost += 0.6 * Math.max(0, -dot(s.fc, vd) - 0.25);
            cost += 1.0 * Math.max(0, dot(vd, norm([0, q.target[1], q.target[2]])) - 0.6); //
            if (s.sp) cost += 0.5 * Math.max(0, Math.abs(dot(s.sp, vd)) - 0.75); //
            if (inFlap(q.position)) cost += 3;
            cost +=
              3 *
              (Math.max(0, -0.9 - A.b[0]) +
                Math.max(0, A.b[2] - 0.9) +
                Math.max(0, -0.9 - A.b[1]) +
                Math.max(0, A.b[3] - 0.9));
            for (const o of s.them) {
              if (o.some((p) => len(sub(p, q.position)) < 1.2)) cost += 2;
              const vis = o.filter((p) => seen(q, p));
              if (vis.length && len(sub(vis[0], q.position)) < A.z * 0.8) cost += 0.6;
              const B = box(q, o);
              if (!B) continue;
              cost += (B.z < A.z ? 4 : 1.5 * o.k) * overlap(A, B);
            }
            if (c.tiles !== false) {
              const x = s.me[0][0],
                dir = -Math.sign(cc.off[0]);
              if (
                ![1, 3, 6].some((d) => {
                  const p = hull(x + dir * d, L.ship.tileFrom + 2, 0.05);
                  return seen(q, p) && !hidden(q, p);
                })
              )
                cost += 0.15;
            }
            total += cost * s.w;
          }
          if (!best || total < best.cost) best = { cost: total, cam, cc };
        }
  });
  best.cam.chosen = { off: best.cc.off, up: best.cc.up, rolled: best.cc.rolled || 0, cost: best.cost };
  return best.cam;
}

/*                                                                                                                          */
function visorSeen(j, f, d) {
  if (!j?.head || !f) return null;
  const y = spine(j),
    z = y ? perp(y, f) : f,
    h = madd(j.head, z, 0.08);
  let s = clamp((dot(z, d) + 0.3) / 1.3, 0, 1),
    o = 0;
  const hide = (p, r) => {
    if (!p) return;
    const w = sub(p, h),
      a = dot(w, d);
    if (a < 0.08) return;
    o = Math.max(o, clamp((r + 0.12 - len(madd(w, d, -a))) / 0.2, 0, 1));
  };
  hide(j.chest, 0.2);
  hide(j.pelvis, 0.2);
  if (j.chest) hide(madd(j.chest, z, -0.3), 0.25);
  for (const k of ['L', 'R']) {
    const kn = j['knee' + k],
      ft = j['foot' + k];
    hide(kn, 0.12);
    hide(ft, 0.1);
    if (kn && ft) hide(mix(kn, ft, 0.5), 0.1);
    if (kn && j.pelvis) hide(mix(kn, j.pelvis, 0.5), 0.13);
  }
  return s * (1 - 0.8 * o);
}

const NAMES = ['proposedCamera', 'proposedCameras', 'proposedCam'];
const isCam = (p) =>
  !!p &&
  (typeof p === 'function' ||
    Array.isArray(p) ||
    ['position', 'pos', 'eye', 'from', 'keys', 'path', 'az', 'el', 'dist'].some((k) => p[k] != null));
/*                                                                             */
function entry(p, shot, args) {
  if (!p || (typeof p !== 'object' && typeof p !== 'function')) return null;
  if (args && typeof p === 'function') {
    try {
      p = p(...args);
    } catch (e) {
      console.warn('[outside] proposedCamera:', e?.message || e);
      return null;
    }
    if (!p) return null;
  }
  if (isCam(p)) return p;
  const q = p[shot];
  return q ? entry(q, shot, args) : null;
}
const named = (o, shot, args) => {
  if (!o || (typeof o !== 'object' && typeof o !== 'function')) return null;
  for (const k of NAMES) {
    const q = entry(o[k], shot, args);
    if (q) return q;
  }
  return null;
};
/*                                                                                                                       */
export function exportedProposal(mods, shot, args) {
  for (const [m, own] of mods) {
    if (!m) continue;
    for (const k of NAMES) {
      const p = m[k] ?? m.default?.[k];
      if (!p) continue;
      const table = typeof p === 'object' && !isCam(p);
      if (table || own === shot) {
        const q = entry(p, shot, args);
        if (q) return q;
      }
    }
  }
  return null;
}
/*                                                                */
export function proposalOf(crew, shot) {
  if (!crew) return null;
  const r = crew.raw || {},
    cast = r.crew && typeof r.crew === 'object' ? r.crew : {};
  const own = (id) =>
    named(cast[id], shot) || named(cast[id]?.perf, shot) || named(cast[id]?.perf?.sample, shot) || named(r[id], shot);
  return (
    named(r, shot) ||
    named(r.handoff, shot) ||
    named(r.performance, shot) ||
    named(r.show, shot) ||
    named(r.traverse, shot) ||
    (shot === 'work' ? own('A') : shot === 'lock' ? own('C') : own('B') || own('A') || own('C')) ||
    crew.proposal ||
    null
  );
}
/*                                                           */
export function sunOf(v, shot, args) {
  try {
    if (typeof v === 'function') v = args ? v(...args) : v(0);
    if (!v || typeof v !== 'object') return null;
    let d = vec(v) || vec(v.dir) || vec(v.direction) || vec(v.sun) || vec(v.sun?.dir);
    if (!d && v[shot] != null) return sunOf(v[shot], shot, args);
    if (!d && typeof v.th === 'number') d = sunDir(v);
    return d && len(d) > 1e-6 ? norm(d) : null;
  } catch (e) {
    console.warn('[outside] proposedSun:', e?.message || e);
    return null;
  }
}
export function proposedSunOf(crew, shot) {
  if (!crew) return null;
  const r = crew.raw || {},
    cast = r.crew && typeof r.crew === 'object' ? r.crew : {};
  const of = (o) => (o && typeof o === 'object' ? sunOf(o.proposedSun ?? o.proposedSuns, shot) : null);
  let s = of(r) || of(r.handoff) || of(r.performance) || of(r.show);
  for (const id of crew.ids) s ||= of(cast[id]) || of(cast[id]?.perf);
  const P = proposalOf(crew, shot);
  return s || (P && typeof P === 'object' ? sunOf(P.sun ?? P.proposedSun, shot) : null) || crew.proposedSun || null;
}
/*                                                                                               */
export function rakeSun(s, th, [lo, hi] = [15, 35]) {
  const n = normal(th),
    el = Math.asin(clamp(dot(s, n), -1, 1)) / D;
  if (el >= lo - 0.5 && el <= hi + 0.5) return s;
  const e = clamp(el, lo, hi) * D,
    h = perp(n, Math.abs(dot(s, n)) > 0.999 ? [1, 0, 0] : s);
  return norm(add(mul(h, Math.cos(e)), mul(n, Math.sin(e))));
}
export const sunEl = (s, th) => Math.asin(clamp(dot(norm(s), normal(th)), -1, 1)) / D;
/*                                                             */
function easeBack(g, dur, { t0 = 3.2, by = 0.22, ahead = 0.6 } = {}) {
  const A = g(dur / 2, 0.5),
    v = sub(A.position, A.target),
    keys = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24,
      x = clamp((u * dur - t0) / (dur - t0), 0, 1),
      e = x * x * (3 - 2 * x);
    keys.push({
      u,
      position: madd(A.target, v, 1 + by * e),
      target: add(A.target, [ahead * e, 0, 0]),
      up: A.up,
      fovY: A.fov,
    });
  }
  const K = { ease: 'linear', keys },
    cam = (t, u) => {
      const k = cameraAt(K, u ?? t / dur);
      return { position: k.position, target: k.target, up: k.up, fov: k.fovY };
    };
  cam.keys = K;
  cam.chosen = { ...g.chosen, easeBack: by, drift: 0 };
  return cam;
}
/*                                              */
function fixedCam(c, crew, dur, shot) {
  const g = given(c, crew, dur, shot);
  if (g)
    return c.easeBack && g.chosen.proposed === 'held' && dur > c.easeBack.t0 + 1 ? easeBack(g, dur, c.easeBack) : g;
  const k = givenCam(c.fixed || FILM[shot].camera, c, dur);
  if (k) k.chosen = { ...k.chosen, fixed: k.chosen.proposed, proposed: undefined };
  return k;
}
const vec = (v) => {
  if (v && typeof v === 'object' && v.length == null && typeof v.x === 'number') v = [v.x, v.y, v.z];
  return v && typeof v !== 'string' && v.length >= 3 && [v[0], v[1], v[2]].every(Number.isFinite)
    ? [v[0], v[1], v[2]]
    : null;
};
/* 
                                                                                                                       
                                                                                 
 */
export function givenCam(P, c, dur, dx = 0) {
  if (!P) return null;
  const sh = (v) => (v && dx ? [v[0] + dx, v[1], v[2]] : v);
  const orbit = (k) => k && !k.position && !k.pos && !k.eye && (k.az != null || k.el != null || k.dist != null);
  const tidy = (k, first) => {
    if (!k || typeof k !== 'object') return k;
    if (orbit(k)) return k.at ? { ...k, at: sh(vec(k.at)) } : k;
    const o = { ...k },
      pos = vec(k.position) || vec(k.pos) || vec(k.eye),
      tg = vec(k.target) || vec(k.lookAt) || vec(k.at),
      up = vec(k.up);
    for (const f of ['position', 'target', 'up', 'at', 'to', 'targetTo', 'upTo']) delete o[f];
    if (pos) o.position = sh(pos);
    if (tg) o.target = sh(tg);
    if (up && len(up) > 1e-6) o.up = norm(up);
    for (const f of ['to', 'targetTo']) if (vec(k[f])) o[f] = sh(vec(k[f]));
    if (vec(k.upTo)) o.upTo = norm(vec(k.upTo));
    if (first && (!o.position || !o.target)) throw new Error('needs position and target');
    if (!o.up && first) o.up = normal(thOf(o.target));
    return o;
  };
  let keys,
    kind,
    drift = 0;
  try {
    const B = { center: [0, 0, 0], radius: 27 },
      fov = P.fov ?? P.fovY ?? c.fov;
    const fn = typeof P === 'function' ? P : typeof P.path === 'function' ? P.path : null;
    const R0 =
      !dx &&
      Array.isArray(P.keys) &&
      P.keys.length > 1 &&
      P.keys.every(
        (k) =>
          k &&
          k.u != null &&
          k.fovY != null &&
          k.fov == null &&
          !k.roll &&
          vec(k.position) &&
          vec(k.target) &&
          vec(k.up),
      )
        ? P
        : null;
    if (R0) {
      kind = 'keys';
      keys = {
        ease: R0.ease || 'linear',
        ...(R0.frameOffset ? { frameOffset: R0.frameOffset } : {}),
        keys: R0.keys.map((k) => ({ ...k, position: vec(k.position), target: vec(k.target), up: vec(k.up) })),
      };
    } else if (fn) {
      kind = 'path';
      keys = cameraKeys(
        (t, u) => {
          const k = tidy(fn(t, u), true);
          return { ...k, fov: k.fov ?? k.fovY ?? fov };
        },
        dur,
        B,
      );
    } else if (Array.isArray(P) || Array.isArray(P.keys)) {
      kind = 'keys';
      const K = (Array.isArray(P) ? P : P.keys).map((k, i) => tidy(k, i === 0));
      if (!K.length) return null;
      if (vec(P.up) && !vec((Array.isArray(P) ? P : P.keys)[0].up)) K[0].up = norm(vec(P.up));
      //
      const lens = (k) => k.fov ?? k.fovY;
      K[0] = { ...K[0], fov: lens(K[0]) ?? fov };
      for (let i = 1; i < K.length; i++)
        K[i] = {
          position: K[i - 1].position,
          target: K[i - 1].target,
          up: K[i - 1].up,
          ...K[i],
          fov: lens(K[i]) ?? K[i - 1].fov,
        };
      keys = cameraKeys({ ...(Array.isArray(P) ? {} : P), keys: K }, dur, B);
    } else if (P.from && typeof P.from === 'object') {
      kind = 'move';
      const a = tidy({ ...(P.up && !P.from.up ? { up: P.up } : {}), ...P.from }, true);
      keys = cameraKeys(
        { ...P, fov, from: { ...a, fov: a.fov ?? a.fovY ?? fov }, to: tidy(P.to || {}, false) },
        dur,
        B,
      );
    } else {
      const a = tidy(P, true);
      if (P.to && !vec(P.to) && typeof P.to === 'object' && !orbit(P)) {
        kind = 'move';
        keys = cameraKeys({ from: a, to: tidy(P.to, false), fov, pace: P.pace ?? P.ease }, dur, B);
      } else {
        kind =
          a.to ||
          a.targetTo ||
          a.upTo ||
          a.fovTo != null ||
          a.fovYTo != null ||
          a.rollTo != null ||
          a.slide ||
          a.rise ||
          a.push
            ? 'move'
            : 'held';
        keys = cameraKeys({ fov, ...a }, dur, B);
      }
    }
    const ok =
      keys?.keys?.length &&
      keys.keys.every(
        (k) =>
          vec(k.position) &&
          vec(k.target) &&
          vec(k.up) &&
          k.fovY > 1 &&
          k.fovY < 170 &&
          len(sub(k.target, k.position)) > 1e-3,
      );
    if (!ok) throw new Error('needs position, target and a fov in degrees');
    if (kind === 'held') {
      drift = clamp(+(P.drift ?? c.drift ?? 0.02) || 0, 0, 0.1);
      const A = keys.keys[0],
        v = sub(A.position, A.target);
      keys = {
        ...keys,
        ease: 'linear',
        keys: [0, 1].map((u) => ({ ...A, u, position: madd(A.target, v, 1 + drift * (0.5 - u)) })),
      };
    }
  } catch (e) {
    console.warn('[outside] unreadable proposedCamera:', e?.message || e);
    return null;
  }
  const cam = (t, u) => {
    const k = cameraAt(keys, u ?? t / dur);
    return { position: k.position, target: k.target, up: k.up, fov: k.fovY };
  };
  const m = cam(dur / 2, 0.5),
    r3 = (v) => v.map((x) => +x.toFixed(3));
  cam.keys = keys;
  cam.chosen = {
    proposed: kind,
    drift,
    position: r3(m.position),
    target: r3(m.target),
    up: r3(m.up),
    fov: +m.fov.toFixed(2),
    offAxis: Math.round(Math.acos(Math.min(1, Math.abs(norm(sub(m.target, m.position))[0]))) / D),
  };
  return cam;
}
/*                                                                 */
export const given = (c, crew, dur, shot) => {
  if (c.proposed === false || c.proposed === 'seed' || c.proposed === 'fit') return null;
  if (c.given) return givenCam(c.given, c, dur);
  const P = proposalOf(crew, shot);
  if (!P) return null;
  return givenCam(P, c.proposed === 'as-is' ? { ...c, drift: 0 } : c, dur, crew.dx || 0);
};

/* 
                                                                                                 
                                                                                       
 */
function solveSide(c, crew, f, dur, who, others, shot = 'work') {
  if (!crew || c.fixed) return closeCam(c, f, dur);
  const T = Array.from({ length: 11 }, (_, i) => dur * (0.02 + (0.96 * i) / 10));
  const S = T.map((t) => ({
    t,
    w: weightAt(shot, crew, t),
    j: crew.joints(t, who),
    sp: spine(crew.joints(t, who)),
    fc: crew.facing?.(t, who),
    me: bulk(crew, t, who),
    them: others
      .map((o) => {
        const p = bulk(crew, t, o);
        p.k = o === 'C' ? 0.4 : 1;
        return p;
      })
      .filter((p) => p.length),
  }));
  if (!S[0].me.length) return closeCam(c, f, dur);
  const m = mean(f, dur),
    th = thOf(m),
    n = normal(th),
    tg = normal(th + 90),
    toL = (d) => [d[0], dot(d, n), dot(d, tg)];
  let go = sub(f(dur * 0.7), f(0));
  go = len(go) > 0.5 ? perp(n, go) : [-1, 0, 0];
  //
  if (Math.abs(go[0]) > 0.6) go = [Math.sign(go[0]), 0, 0];
  const side0 = cross(n, go),
    plus = dot(side0, tg) > 0 ? 1 : -1;
  const scaled = (cc) => {
    let k = 1,
      sx = 0,
      sy = 0;
    for (let i = 0; i < 8; i++) {
      const cam = closeCam({ ...cc, sx, sy }, f, dur, k),
        H = [],
        Y = [];
      let o = 0,
        u = [9, 9, -9, -9];
      for (const s of S) {
        const q = box(cam(s.t, s.t / dur), s.me);
        if (!q) continue;
        Y.push((q.b[1] + q.b[3]) / 2);
        H.push(Math.max((q.b[3] - q.b[1]) / 2, ((q.b[2] - q.b[0]) / 2) * ASP * (c.wide ?? 0.8)));
        u = [Math.min(u[0], q.b[0]), Math.min(u[1], q.b[1]), Math.max(u[2], q.b[2]), Math.max(u[3], q.b[3])];
      }
      if (!H.length) break;
      H.sort((a, b) => a - b);
      const M = c.edge ?? 0.88,
        want = (k * H[H.length >> 1]) / c.size,
        need = k * Math.max((u[2] - u[0]) / 2 / M, (u[3] - u[1]) / 2 / M);
      if (i < 6) k = clamp(Math.max(want, need), 0.3, 2);
      //
      Y.sort((a, b) => a - b);
      const lo = -M - u[1],
        hi = M - u[3];
      const l0 = -M - u[0],
        h0 = M - u[2];
      sx += l0 < h0 ? clamp((cc.sx || 0) - (u[0] + u[2]) / 2, l0, h0) : -(u[0] + u[2]) / 2;
      sy += lo < hi ? clamp((c.sy || 0) - Y[Y.length >> 1], lo, hi) : -(u[1] + u[3]) / 2;
    }
    return closeCam({ ...cc, sx, sy }, f, dur, k);
  };
  const idle =
    L.foot && !c.noIdle && !S[5].them.some((o) => o.k === 1)
      ? [-0.3, 0.3].flatMap((x) =>
          [-4, 4].flatMap((a) => [0, L.foot.h + 0.1].map((h) => hull(L.foot.x + x, L.foot.th + a, h))),
        )
      : null;
  let best = null;
  //
  const sides =
    c.side === 'both' ? [1, -1] : c.side === '-th' ? [-plus] : typeof c.side === 'number' ? [c.side] : [plus];
  for (const sg of sides)
    for (const an of c.ahead || [45, 50])
      for (const sw of c.swing || [-4, 4, 8])
        for (const el of c.rise || [0.18, 0.26])
          for (const roll of c.rolls || [-14, -8])
            for (const sx of c.sxs || (idle ? [0, -0.2, -0.35] : [c.sx || 0, -0.1, 0.1])) {
              const side = mul(side0, sg),
                h = norm(add(mul(side, Math.cos(an * D)), mul(go, Math.sin(an * D))));
              const d = norm(add(h, mul(n, el))),
                d1 = norm(
                  add(norm(add(mul(side, Math.cos((an + sw) * D)), mul(go, Math.sin((an + sw) * D)))), mul(n, el)),
                );
              //
              const up = turn(n, [1, 0, 0], (dot(side, tg) > 0 ? 1 : -1) * roll * D);
              const cc = offUpright(
                  { ...c, th, sx, off: toL(d), off1: toL(d1), up: toL(up) },
                  crew,
                  f,
                  dur,
                  [who],
                  c.tilt ?? 0,
                ),
                cam = scaled(cc);
              let total =
                  0.05 * Math.abs(an - (c.aheadAt ?? 48)) +
                  0.05 * Math.abs(sw) +
                  4 * Math.abs(el - (c.riseAt ?? 0.25)) +
                  0.8 * Math.abs(sx),
                front = 0,
                vis = 0,
                nv = 0;
              {
                const q0 = cam(dur / 2, 0.5);
                if (!FLAPS.some((p) => seen(q0, p) && !hidden(q0, p))) total += 8;
              }
              for (const s of S) {
                let cost = 0;
                const q = cam(s.t, s.t / dur),
                  A = box(q, s.me);
                if (!A) {
                  total += 5;
                  continue;
                }
                if (s.fc) cost += 2 * Math.max(0, 0.2 - dot(s.fc, d));
                //
                const vs = s.j?.head ? visorSeen(s.j, s.fc, norm(sub(q.position, s.j.head))) : null;
                if (vs != null) {
                  const late = s.t >= dur / 2;
                  total += (late ? (c.visorW ?? 10) : 1) * (1 - vs);
                  if (late) {
                    vis += vs;
                    nv++;
                  }
                }
                if (s.sp) cost += 1.5 * Math.max(0, Math.abs(dot(s.sp, d)) - (c.deep ?? 0.85)); //
                if (inFlap(q.position)) cost += 2;
                cost += 0.2 * upright(q, s.sp);
                total += 30 * Math.max(0, Math.max(...A.b.map(Math.abs)) - (c.edge ?? 0.88) - 0.03);
                //
                if (idle) {
                  const F = box(q, idle);
                  if (F && F.z < A.z * 1.3) {
                    const w = Math.min(1, F.b[2]) - Math.max(-1, F.b[0]),
                      h = Math.min(1, F.b[3]) - Math.max(-1, F.b[1]);
                    //
                    if (w > 0 && h > 0) {
                      const inset = Math.min(1 - Math.abs((F.b[0] + F.b[2]) / 2), 1 - Math.abs((F.b[1] + F.b[3]) / 2));
                      total += (c.idleW ?? 0.6) * (6 * Math.max(0, inset - 0.05) + 3 * w * h + 2 * overlap(A, F, 0.05));
                    }
                  }
                }
                for (const o of s.them) {
                  const near = o.some((p) => len(sub(p, q.position)) < 1.5);
                  if (near) cost += 3;
                  if (o.k === 1) {
                    const F = box(q, o); //
                    if (
                      F &&
                      F.z < A.z * 1.25 &&
                      F.b[2] > -1.05 &&
                      F.b[0] < 1.05 &&
                      F.b[3] > -1.05 &&
                      F.b[1] < 1.05 &&
                      (F.z < A.z || Math.max(...F.b.map(Math.abs)) > 1)
                    )
                      front++;
                  }
                  const vis = o.filter((p) => seen(q, p));
                  if (!vis.length) continue;
                  const z = len(sub(vis[0], q.position));
                  if (z < A.z) cost += 4 * o.k + 1;
                  const B = box(q, vis);
                  if (B) cost += 4 * o.k * overlap(A, B, 0.12);
                }
                total += cost * s.w;
              }
              if (c.mirror && (!best || total < best.cost + 5)) total += mirrorCost(cam(dur / 2, 0.5), c);
              if (!best || total < best.cost)
                best = { cost: total, cam, cc, an, sw, el, roll, front, sg, sx, vis: nv ? vis / nv : 0 };
            }
  best.cam.chosen = {
    off: best.cc.off.map((v) => +v.toFixed(2)),
    ahead: best.an,
    ahead1: best.an + best.sw,
    visor: +best.vis.toFixed(2),
    rise: best.el,
    roll: best.roll,
    sx: best.sx,
    cost: +best.cost.toFixed(2),
    front: best.front,
    side: best.sg,
  };
  return best.cam;
}

/*                                                 */
function bagCorners(q) {
  if (!q) return [];
  const M = q.length === 16 ? q : q.matrix?.length === 16 ? q.matrix : null,
    p = q.position || q.p || (M ? [M[12], M[13], M[14]] : q.length === 3 ? Array.from(q) : null);
  if (!p) return [];
  const s = q.size?.length === 3 ? q.size : L.bag?.size || [0.7, 0.5, 0.42],
    X = M ? [M[0], M[1], M[2]] : [1, 0, 0],
    Y = M ? [M[4], M[5], M[6]] : [0, 1, 0],
    Z = M ? [M[8], M[9], M[10]] : [0, 0, 1],
    o = [];
  for (const i of [-1, 1])
    for (const j of [-1, 1])
      for (const k of [-1, 1])
        o.push(madd(madd(madd(p, X, i * (s[0] / 2 + 0.1)), Y, (j * s[1]) / 2), Z, (k * s[2]) / 2));
  return o;
}

/*                                                     */
const FLAP_QUADS = [
  [
    [-25.85, 0, 4.9],
    [-13.85, 0, 4.9],
    [-18.35, 0.46, 8.17],
    [-25.85, 0.46, 8.17],
  ],
  [
    [15.04, 1.64, 4.49],
    [21.62, 1.05, 2.88],
    [16.12, 2.66, 7.31],
    [14.04, 2.52, 6.94],
  ],
].flatMap((q) => [q, q.map((p) => [p[0], p[1], -p[2]])]);
/*                                */
const FLAP_PTS = FLAP_QUADS.map(([a, b, c, d]) => {
  const o = [];
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 5; j++) {
      const u = (i + 0.5) / 8,
        w = (j + 0.5) / 5;
      o.push(mix(mix(a, b, u), mix(d, c, u), w));
    }
  return o;
});
/*                                                             */
function hullHit(o, d) {
  const R = L.ship.r,
    a = d[1] * d[1] + d[2] * d[2],
    b = o[1] * d[1] + o[2] * d[2],
    c = o[1] * o[1] + o[2] * o[2] - R * R,
    q = b * b - a * c;
  if (q < 0 || a < 1e-9) return 0;
  const t = (-b - Math.sqrt(q)) / a;
  if (t < 0) return 0;
  let p = madd(o, d, t);
  if (p[0] < L.ship.x0 || p[0] > L.ship.x1) return 0;
  if (p[0] > (L.ship.noseX ?? 12.4)) {
    let s = t,
      hit = false;
    for (let i = 0; i < 40; i++, s += 0.4) {
      p = madd(o, d, s);
      if (p[0] > L.ship.x1) break;
      if (Math.hypot(p[1], p[2]) < radius(p[0])) {
        hit = true;
        break;
      }
    }
    if (!hit) return 0;
  }
  const edge = p[0] > 20.5 ? 0 : p[0] > 14.4 ? 70 : L.ship.tileFrom;
  return Math.abs(thOf(p)) > edge ? 2 : 1;
}
/*                                                                                            */
function darkCover(cam, nx = 24, ny = 14) {
  const F = flapCover(cam),
    B = basis(sub(cam.target, cam.position), cam.up),
    ty = Math.tan((cam.fov * D) / 2);
  let tile = 0,
    steel = 0;
  const ray = (x, y) => norm(madd(madd(B.f, B.r, x * ty * ASP), B.u, y * ty));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const x = ((i + 0.5) / nx) * 2 - 1,
        y = ((j + 0.5) / ny) * 2 - 1,
        h = hullHit(cam.position, ray(x, y));
      if (h === 2) {
        tile++;
        F.on.push([x, y]);
      } else if (h === 1) steel++;
    }
  return {
    flapOn: F.on.filter((e) => Math.abs(e[0]) < 0.72 && Math.abs(e[1]) < 0.75),
    flap: F.cover,
    tile: tile / (nx * ny),
    steel: steel / (nx * ny),
    cover: Math.min(1, F.cover + tile / (nx * ny)),
    on: F.on,
  };
}
/*                                                                         */
function flapCover(cam) {
  const B = basis(sub(cam.target, cam.position), cam.up),
    ty = Math.tan((cam.fov * D) / 2),
    o = cam.position,
    on = [];
  let cover = 0;
  const pr = (p) => {
    const d = sub(p, o),
      w = dot(d, B.f);
    return w < 0.3 ? null : [dot(d, B.r) / w / ty / ASP, dot(d, B.u) / w / ty];
  };
  FLAP_QUADS.forEach(([a, b, c, d], k) => {
    const cell = (i, j) => {
      const u = i / 8,
        w = j / 5;
      return pr(mix(mix(a, b, u), mix(d, c, u), w));
    };
    FLAP_PTS[k].forEach((p, n) => {
      const q = pr(p);
      if (!q || Math.abs(q[0]) > 1.15 || Math.abs(q[1]) > 1.15 || hidden(cam, p)) return;
      on.push(q);
      if (Math.abs(q[0]) > 1 || Math.abs(q[1]) > 1) return;
      const i = Math.floor(n / 5),
        j = n % 5,
        P = [cell(i, j), cell(i + 1, j), cell(i + 1, j + 1), cell(i, j + 1)];
      if (P.some((x) => !x)) return;
      let s = 0;
      for (let m = 0; m < 4; m++) {
        const x = P[m],
          y = P[(m + 1) % 4];
        s += x[0] * y[1] - y[0] * x[1];
      }
      cover += Math.abs(s) / 8;
    });
  });
  return { cover: Math.min(1, cover), on };
}
/*                                                     */
function bagHides(q, o, p) {
  const M = q?.length === 16 ? q : q?.matrix?.length === 16 ? q.matrix : null,
    c = q?.position || q?.p || (M ? [M[12], M[13], M[14]] : null);
  if (!c) return false;
  const s = q.size?.length === 3 ? q.size : L.bag?.size || [0.7, 0.5, 0.42],
    X = M
      ? [
          [M[0], M[1], M[2]],
          [M[4], M[5], M[6]],
          [M[8], M[9], M[10]],
        ]
      : [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ];
  const a = sub(o, c),
    d = sub(p, o);
  let t0 = 0,
    t1 = 1;
  for (let i = 0; i < 3; i++) {
    const e = dot(a, X[i]),
      f = dot(d, X[i]),
      h = s[i] / 2;
    if (Math.abs(f) < 1e-9) {
      if (Math.abs(e) > h) return false;
      continue;
    }
    let u = (-h - e) / f,
      w = (h - e) / f;
    if (u > w) [u, w] = [w, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, w);
    if (t0 > t1) return false;
  }
  return true;
}
const NOSE = [7, 4].flatMap((b) =>
  [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) => hull(L.ship.x1 - b, a, 0.15)),
);
/*                                                                                  */
function screenLean(cam, S, dur, key) {
  let x = 0,
    y = 0;
  for (const s of S) {
    const L2 = s[key];
    if (!L2) continue;
    const q = cam(s.t, s.t / dur),
      a = box(q, [L2[0]]),
      b = box(q, [L2[1]]);
    if (!a || !b) continue;
    const dx = (b.b[0] - a.b[0]) * ASP,
      dy = b.b[1] - a.b[1],
      l = Math.hypot(dx, dy) || 1;
    x += dx / l;
    y += dy / l;
  }
  return Math.atan2(x, y) / D;
}
const axisOf = (j) =>
  j?.head && j.footL && j.footR
    ? [mix(j.footL, j.footR, 0.5), j.head]
    : j?.head && j.pelvis
      ? [j.pelvis, j.head]
      : null;
const avgDir = (V) => {
  V = V.filter(Boolean);
  return V.length ? norm(V.reduce((q, v) => add(q, v), [0, 0, 0])) : null;
};

/* 
                                                                                                           
                                                       
 */
function solvePair(c, crew, f, a, b, dur) {
  const ma = mean(a, dur),
    mb = mean(b, dur),
    m = mean(f, dur),
    th = thOf(m),
    gap = len(sub(ma, mb));
  const T = Array.from({ length: 11 }, (_, i) => (dur * i) / 10);
  const H = crew?.handoff,
    caught = H?.chest ?? (H?.t1 != null ? H.t1 + 0.25 : H?.t0 != null ? H.t0 + 0.45 : dur * 0.48);
  const S = crew
    ? T.map((t) => {
        const a = crew.joints(t, 'A'),
          b = crew.joints(t, 'B');
        let g = [],
          q = null;
        try {
          q = crew.bag?.(t);
          g = bagCorners(q);
        } catch {}
        const sp = spine(a),
          sa = stance(a),
          fa = crew.facing?.(t, 'A'),
          sd = sp && fa ? norm(cross(sp, fa)) : null;
        const hc = sp ? madd(a.head, sp, 0.1) : null,
          helm = hc ? [hc, madd(hc, sp, 0.1), ...(sd ? [madd(hc, sd, 0.1), madd(hc, sd, -0.1)] : [])] : [];
        return {
          t,
          w: weightAt('work-2', crew, t),
          A: bulk(crew, t, 'A'),
          B: [
            ...bulk(crew, t, 'B'),
            ...(b ? g : []),
            ...(b && len(sub(b.pelvis || mb, hull(L.foot.x, L.foot.th, L.foot.h))) < 1.6
              ? [hull(L.foot.x, L.foot.th, L.foot.h - 0.05)]
              : []),
          ],
          C: bulk(crew, t, 'C').filter((p) => Math.hypot(p[1], p[2]) > radius(p[0]) - 0.2),
          sb: stance(b),
          sa,
          la: axisOf(a),
          lb: axisOf(b),
          body: bulk(crew, t, 'B'),
          fa,
          fb: crew.facing?.(t, 'B'),
          bag: t >= caught - 0.1 ? q : null,
          helm,
          feet: a ? [a.footL, a.footR].filter(Boolean) : [],
        };
      }).filter((s) => s.A.length && s.B.length)
    : [];
  const fit = (cc, fill = 1) => {
    if (!S.length || !c.size) return closeCam(cc, f, dur, clamp(gap / 2.2, 1, 1.6));
    let k = 1,
      sx = cc.sx || 0,
      sy = cc.sy || 0;
    for (let i = 0; i < 4; i++) {
      const cam = closeCam({ ...cc, sx, sy }, f, dur, k);
      let h = 0,
        u = [9, 9, -9, -9];
      for (const s of S) {
        const q = box(cam(s.t, s.t / dur), [...s.A, ...s.B]);
        if (!q) continue;
        u = [Math.min(u[0], q.b[0]), Math.min(u[1], q.b[1]), Math.max(u[2], q.b[2]), Math.max(u[3], q.b[3])];
      }
      h = Math.max(
        (u[3] - u[1]) / 2 / Math.min(0.86 - Math.abs(cc.sy || 0), (c.pair || 0.72) * fill),
        (u[2] - u[0]) / 2 / Math.min(0.94 - Math.abs(cc.sx || 0), 0.84 * fill),
      );
      if (u[0] < 9) {
        k = clamp(k * h, 0.35, 2.2);
        sx -= (u[0] + u[2]) / 2 - (cc.sx || 0);
        sy -= (u[1] + u[3]) / 2 - (cc.sy || 0);
      }
    }
    const cam = closeCam({ ...cc, sx, sy }, f, dur, k);
    cam.k = k;
    return cam;
  };
  if (!S.length || c.fixed) return fit(c);
  const n = normal(th),
    tg = normal(th + 90),
    toL = (d) => [d[0], dot(d, n), dot(d, tg)];
  //
  const P = c.proposed === false ? null : proposalOf(crew, 'work-2'),
    pv = P?.position?.length === 3 && P.target?.length === 3 ? sub(P.position, P.target) : null;
  if (pv && c.proposed === 'fit') {
    const cam = fit({
      ...c,
      th,
      off: toL(norm(pv)),
      off1: toL(norm(pv)),
      up: toL(norm(P.up || n)),
      fov: P.fov ?? c.fov,
      sx: 0,
      sy: 0,
    });
    cam.chosen = { fitted: true };
    return cam;
  }
  const ax = perp(n, sub(ma, mb)),
    side = cross(n, ax),
    hatch = hull(L.hatch.x, L.hatch.th, 0.1),
    pref = pv ? norm(pv) : local(th, c.off);
  const sb = avgDir(S.map((s) => s.sb)) || n,
    sa = avgDir(S.map((s) => s.sa)),
    fa0 = avgDir(S.map((s) => s.fa)),
    fb0 = avgDir(S.map((s) => s.fb));
  const tilts = c.tilt ? [c.tilt] : [42, 46, 50],
    [a0, a1] = c.lay || [60, 90];
  const cands = [];
  if (c.turn)
    for (const sg of c.side ? [c.side] : [1, -1]) for (const an of c.turn) cands.push(turn(mul(side, sg), n, an * D));
  else if (c.at != null) cands.push(turn([1, 0, 0], n, c.at * D));
  //
  else if (pv && c.near !== false)
    for (const an of c.near || [-20, -12, -6, 0, 6, 12, 20]) cands.push(turn(perp(n, pv), n, an * D));
  else for (let an = 0; an < 360; an += c.step || 15) cands.push(turn([1, 0, 0], n, an * D));
  let best = null;
  for (const h of cands)
    for (const el of c.rise || (pv && c.near !== false ? [0.12, 0.2, 0.3] : [0.2, 0.35, 0.55])) {
      const d = norm(add(h, mul(n, el))),
        d1 = norm(add(turn(h, n, 0.08), mul(n, el * 0.95)));
      const B0 = basis(mul(d, -1), n),
        b0 = Math.atan2(dot(sb, B0.r), dot(sb, B0.u)) / D;
      const diag = Math.asin(clamp(Math.abs(dot(norm(sub(ma, mb)), d)), 0, 1)) / D;
      const base =
        (pv ? 8 : 0.4) * Math.acos(clamp(dot(d, pref), -1, 1)) +
        Math.max(0, Math.abs(diag - (c.diag ?? 30)) - 12) / 5 +
        (c.along ?? 20) * Math.max(0, 0.8 - Math.abs(d[0])) +
        4 * Math.max(0, el - 0.35) +
        (c.faceA ?? 8) * Math.max(0, -dot(fa0 || d, d) - 0.1) +
        5 * Math.max(0, -dot(fb0 || d, d) - 0.2);
      for (const sg of c.rollSide ? [c.rollSide] : [1, -1])
        for (const tilt of tilts) {
          const k = sg * tilt - b0;
          let up = turn(B0.u, B0.f, -k * D);
          //
          const la = sa ? lean({ position: d, target: [0, 0, 0], up }, sa) : null,
            off = la ? Math.abs(la.a) : 75;
          const total0 =
            base +
            (c.layW ?? 0.4) * (Math.max(0, a0 + 5 - off) + Math.max(0, off - a1 - 5)) +
            (la ? 10 * Math.max(0, 0.7 - la.show) : 0) +
            15 * Math.max(0, 0.75 - Math.hypot(dot(sb, B0.r), dot(sb, B0.u))) +
            (c.rollW ?? 0.3) * Math.max(0, Math.abs(k) - 35);
          if (best && total0 > best.cost) continue;
          for (const [ox, oy] of c.shifts || [
            [0, 0],
            [0.12, 0],
            [0.22, 0],
            [-0.12, 0],
            [-0.22, 0],
            [0, -0.1],
            [0, 0.1],
          ]) {
            let total = total0 + 2 * (Math.abs(ox) + Math.abs(oy));
            if (best && total > best.cost) continue;
            const cc = {
                ...c,
                th,
                off: toL(d),
                off1: toL(d1),
                up: toL(up),
                sx: (c.sx || 0) + ox,
                sy: (c.sy || 0) + oy,
              },
              floor = c.floor ?? 0.38;
            const tallOf = (cam) => {
              const T = S.map((s) => {
                const q = cam(s.t, s.t / dur),
                  A = box(q, s.A),
                  B = box(q, s.body);
                return A && B ? Math.max(A.b[3] - A.b[1], B.b[3] - B.b[1]) / 2 : 0;
              }).sort((x, y) => x - y);
              return T[T.length >> 1] || 0;
            };
            let cam = fit(cc),
              mid = tallOf(cam),
              fill = 1;
            //
            if (mid < floor && mid > 0) {
              fill = Math.min(1.15, floor / mid);
              cam = fit(cc, fill);
              mid = tallOf(cam);
            }
            total += 150 * Math.max(0, floor - mid);
            const q0 = cam(dur / 2, 0.5);
            total += 1.5 * cam.k;
            //
            const F = darkCover(q0),
              mid5 = S[S.length >> 1],
              occ = [box(q0, mid5.A), box(q0, mid5.body)].filter(Boolean),
              open = (e) => e && !occ.some((o) => e[0] > o.b[0] && e[0] < o.b[2] && e[1] > o.b[1] && e[1] < o.b[3]);
            const nose = NOSE.some((p) => {
                const e = box(q0, [p]);
                return e && Math.abs(e.b[0]) < 0.9 && Math.abs(e.b[1]) < 0.9 && open(e.b) && !hidden(q0, p);
              }),
              flapIn = F.flapOn.filter(open).length >= 3;
            total +=
              150 * Math.max(0, F.cover - (c.flapMax ?? 0.09)) +
              8 * F.cover +
              (!flapIn && !nose ? (c.noFlap ?? 10) : 0) +
              40 * Math.max(0, (c.hullMin ?? 0.2) - F.steel);
            if (best && total > best.cost) continue;
            let over = 0,
              hid = 0,
              touch = 0;
            for (const s of S) {
              let cost = 0;
              const q = cam(s.t, s.t / dur),
                A = box(q, s.A),
                B = box(q, s.B);
              if (!A || !B) {
                total += 5 * s.w;
                continue;
              }
              const Bb = box(q, s.body) || B;
              cost += 2.5 * overlap(A, Bb, 0);
              for (const fc of [s.fa, s.fb])
                if (fc) cost += 0.6 * Math.max(0, -dot(fc, d) - 0.1) + 0.4 * Math.max(0, Math.abs(dot(fc, d)) - 0.7);
              //
              if (s.bag && s.helm.length) {
                const x = s.helm.filter((p) => bagHides(s.bag, q.position, p)).length / s.helm.length;
                hid = Math.max(hid, x);
                total += 5 * Math.max(0, x - 0.25);
              }
              //
              if (
                F.on.length &&
                s.feet.some((p) => {
                  const e = box(q, [p]);
                  return e && F.on.some((o) => Math.abs(o[0] - e.b[0]) * ASP < 0.16 && Math.abs(o[1] - e.b[1]) < 0.16);
                })
              ) {
                touch++;
                total += c.touchW ?? 1.2;
              }
              const Cb = s.C.length ? box(q, s.C) : null;
              if (Cb) {
                const ov = overlap(Cb, A, 0.06) + overlap(Cb, B, 0.06);
                cost += (c.clearC ?? 0.6) * ov;
                if (ov > 0.15) over++;
              }
              const p = q.position;
              if (len(sub(p, hatch)) < 2.5 || inFlap(p)) cost += 1.5;
              if (
                Math.abs(p[0] - L.bay.x) < 1.5 &&
                thOf(p) < L.bay.th - 8 &&
                thOf(p) > L.bay.th - 32 &&
                Math.hypot(p[1], p[2]) < L.ship.r + 1.2
              )
                cost += 1;
              total += cost * s.w;
            }
            if (c.mirror && (!best || total < best.cost + 5)) total += mirrorCost(q0, c);
            if (!best || total < best.cost)
              best = {
                cost: total,
                cam,
                cc,
                k,
                sg: sg * tilt,
                el,
                mid,
                over,
                off,
                cover: F.cover,
                hid,
                touch,
                diag,
                nose,
                fill,
              };
          }
        }
    }
  //
  for (let i = 0; i < 2; i++) {
    const err = best.sg - screenLean(best.cam, S, dur, 'lb');
    if (Math.abs(err) < 1.5 || Math.abs(err) > 30) break;
    const q = best.cam(dur / 2, 0.5),
      B = basis(sub(q.target, q.position), q.up);
    best.cc = { ...best.cc, up: toL(turn(B.u, B.f, -err * D)) };
    best.k += err;
    best.cam = fit(best.cc, best.fill);
  }
  best.off = Math.abs(screenLean(best.cam, S, dur, 'la'));
  best.cover = darkCover(best.cam(dur / 2, 0.5)).cover;
  best.cam.chosen = {
    off: best.cc.off.map((v) => +v.toFixed(2)),
    diag: Math.round(best.diag),
    rise: best.el,
    tilt: Math.round(screenLean(best.cam, S, dur, 'lb')),
    roll: +best.k.toFixed(1),
    lay: Math.round(best.off),
    flap: +best.cover.toFixed(3),
    nose: best.nose,
    touch: best.touch,
    hid: +best.hid.toFixed(2),
    tall: +best.mid.toFixed(2),
    front: best.over,
    cost: +best.cost.toFixed(2),
  };
  return best.cam;
}

/*                                                                                         */
function orbitCam(c0) {
  const c = {
    along1: c0.along,
    th: 60,
    th1: c0.th ?? 60,
    up: -10,
    pitch: -15,
    dist: 43,
    fov: 44,
    at: [6.5 + (L.shift || 0) / 2, 0, 0],
    sx: 0,
    sy: 0,
    ...c0,
  };
  return (t, u) => {
    const a = lerp(c.along, c.along1, u) * D,
      th = lerp(c.th, c.th1, u);
    const dir = add([Math.cos(a), 0, 0], mul(normal(th), Math.sin(a)));
    const f = mul(dir, -1),
      ax = perp(f, [1, 0, 0]),
      p = c.pitch * D,
      want = norm(cross(ax, f)),
      u0 = normal(c.up);
    const up = norm(add(mul(dot(want, u0) < 0 ? mul(want, -1) : want, Math.cos(p)), mul(ax, Math.sin(p))));
    const pos = madd(c.at, dir, lerp(c.dist, c.dist1 ?? c.dist, u));
    return { position: pos, target: aim(pos, c.at, up, c.fov, c.sx, c.sy), up, fov: c.fov };
  };
}

/*                                                                                                  */
function endStation(c, crew, dur) {
  const E = c.push[1];
  if (!crew || !E.off || !c.apart) return c;
  const t = dur * 0.96,
    K = ['head', 'chest', 'pelvis', 'kneeL', 'kneeR', 'footL', 'footR', 'elbowL', 'elbowR'];
  const P = crew.ids
    .map((k) => {
      const j = crew.joints(t, k);
      return j ? K.map((n) => j[n]).filter((p) => p && Math.hypot(p[1], p[2]) > radius(p[0]) - 0.05) : [];
    })
    .filter((p) => p.length > 1);
  if (P.length < 2) return c;
  const nose = [L.ship.x1 - 0.5, 0, 0],
    tip = [15.5, 2.6, 7.1],
    body = bulk(crew, t, c.lead);
  let best = null;
  for (const dx of [-1, -0.5, 0, 0.5, 1])
    for (const dout of [-0.2, 0.2, 0.6, 1.0])
      for (const dz of [-2.8, -2.4, -2, -1.6, -1, -0.5, 0, 0.6]) {
        const off = [E.off[0] + dx, E.off[1] + dout, E.off[2] + dz],
          cc = { ...c, push: [c.push[0], { ...E, off, pitch: (E.pitch ?? 5) + 6 * Math.max(0, -dz) }] },
          q = pushCam(cc, crew, dur, c._mid)(t, 0.96);
        const B = basis(sub(q.target, q.position), q.up),
          ty = Math.tan((q.fov * D) / 2),
          pr = (p) => {
            const d = sub(p, q.position),
              w = Math.max(0.2, dot(d, B.f));
            return [dot(d, B.r) / w / ty, dot(d, B.u) / w / ty];
          };
        const Q = P.map((p) => p.map(pr));
        let cost = 0.2 * Math.abs(dx) + 1.0 * Math.max(0, dout) + 0.25 * Math.abs(dz);
        for (let i = 0; i < Q.length; i++)
          for (let j = i + 1; j < Q.length; j++) {
            let g = 9;
            for (const a of Q[i]) for (const b of Q[j]) g = Math.min(g, Math.hypot(a[0] - b[0], a[1] - b[1]));
            cost += 40 * Math.max(0, (i === 1 || j === 1 ? 0.3 : 0.2) - g);
          }
        const lead = box(q, body);
        if (lead) cost += 20 * Math.abs((lead.b[3] - lead.b[1]) / 2 - c.apart);
        const n = pr(nose),
          f = pr(tip);
        if (Math.abs(n[0]) > 1.5 || Math.abs(f[0]) > 1.65 || Math.abs(f[1]) > 0.9) cost += 5;
        else cost += 20 * Math.max(0, 0.3 - Math.hypot(f[0] - n[0], f[1] - n[1]));
        if (!best || cost < best.cost) best = { cost, cc, off };
      }
  return best ? best.cc : c;
}
/*                                                                                      */
function bodyBalls(crew, t, id) {
  const j = crew.joints(t, id);
  if (!j) return [];
  const o = [],
    put = (p, r, k) => {
      if (p) o.push([p[0], p[1], p[2], r, k]);
    },
    seg = (a, b, r, n = 2) => {
      if (a && b) for (let i = 1; i <= n; i++) put(mix(a, b, i / n), r, 'limb');
    };
  const T = crew.torso?.(t, id),
    at = (x, y, z) => [0, 1, 2].map((i) => T.o[i] + T.x[i] * x + T.y[i] * y + T.z[i] * z);
  if (T) {
    put(at(0, 0.36, 0.05), 0.17, 'head');
    put(at(0, 0.02, 0.04), 0.22, 'body');
    put(at(0, 0.12, -0.3), 0.26, 'pack');
    put(at(0, -0.12, -0.3), 0.22, 'pack');
  } else {
    put(j.head, 0.17, 'head');
    put(j.chest, 0.22, 'body');
  }
  put(j.pelvis, 0.19, 'body');
  for (const s of ['L', 'R']) {
    seg(j['hip' + s] || j.pelvis, j['knee' + s], 0.12);
    seg(j['knee' + s], j['foot' + s], 0.1);
    seg(j['shoulder' + s] || j.chest, j['elbow' + s], 0.09, 1);
    seg(j['elbow' + s], j['hand' + s], 0.08);
  }
  return o;
}
/*                                                                                                            */
function drawnGlobe(c0, up, dip) {
  const ty = Math.tan(((c0.fovY ?? c0.fov) * D) / 2),
    k = Math.max(0.42, 0.85 * Math.min(1, 0.38 / (ty * ASP)));
  const d1 = Math.min(dip, Math.atan(Math.tan(Math.acos(6371 / 6771)) * k));
  if (dip - d1 < 1e-4) return { up, dip };
  const f = norm(sub(c0.target, c0.position)),
    ax = cross(up, perp(up, f));
  return len(ax) > 1e-4 ? { up: norm(turn(up, norm(ax), dip - d1)), dip: d1 } : { up, dip };
}
const zenith = (c0, h, r, dip) => {
  const B = basis(sub(c0.target, c0.position), c0.up),
    e = -dip - Math.atan(h * Math.tan(((c0.fovY ?? c0.fov) * D) / 2));
  return norm(add(mul(B.f, Math.sin(e)), mul(turn(B.u, B.f, r * D), Math.cos(e))));
};
/*                                                                              */
function gridRays(cam, nx = 16, ny = 9) {
  const B = basis(sub(cam.target, cam.position), cam.up),
    ty = Math.tan(((cam.fovY ?? cam.fov) * D) / 2),
    o = [];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const d = norm(madd(madd(B.f, B.r, (((i + 0.5) / nx) * 2 - 1) * ty * ASP), B.u, (((j + 0.5) / ny) * 2 - 1) * ty));
      o.push([d, hullHit(cam.position, d)]);
    }
  return o;
}
const openSky = (rays, G) => {
  const l = -Math.sin(G.dip);
  let n = 0;
  for (const [d, h] of rays) if (!h && dot(d, G.up) > l) n++;
  return n / rays.length;
};
/*                                                                                                            */
function globesNear(c0, o, dip, step = 1) {
  const [h0, r0] = o.keep,
    [dh, dr] = o.give || [0.15, 18],
    R = gridRays(c0, 20, 12),
    s00 = o.both?.[0] ?? 0.1,
    out = [];
  for (let i = -3; i <= 3; i += step)
    for (let j = -4; j <= 4; j += step) {
      const h = h0 + (dh * i) / 3,
        r = r0 + (dr * j) / 4,
        G = drawnGlobe(c0, zenith(c0, h, r, dip), dip),
        s0 = openSky(R, G);
      out.push({ h, r, G, s0, cost: 1.5 * Math.abs(s0 - s00) + (o.rollCost ?? 0.003) * Math.abs(r - r0) });
    }
  return out;
}
/*                                                                                                */
export function keepEarth(c0, c1, o, dip) {
  const R1 = gridRays(c1, 24, 14),
    w1 = o.both?.[1] ?? 0.2;
  let best = null;
  for (const g of globesNear(c0, o, dip)) {
    const s1 = openSky(R1, g.G),
      cost = g.cost + Math.max(0, s1 - w1) + 0.5 * Math.max(0, 0.05 - s1);
    if (!best || cost < best.cost)
      best = { cost, horizon: +g.h.toFixed(3), roll: +g.r.toFixed(1), sky: +s1.toFixed(2) };
  }
  const { cost, ...r } = best;
  return r;
}

/*                                                               */
const rollTo = (a, b, f) => {
  const x = perp(f, a),
    y = perp(f, b);
  return Math.atan2(dot(cross(x, y), f), dot(x, y)) / D;
};

/* 
                                                                                                                
                                                                                                            
 */
function sideStation(c, crew, dur, mid) {
  const E = c.push[1],
    o = c.beside === true ? {} : c.beside;
  if (!crew?.ids?.length || !E.off) return null;
  const th = thOf(mid),
    n = normal(th),
    tg = normal(th + 90);
  const offOf = (az, el, d) => [
    -Math.cos(az * D) * Math.cos(el * D) * d,
    Math.sin(el * D) * d,
    Math.sin(az * D) * Math.cos(el * D) * d,
  ];
  const dirOf = (off) => norm(add(add([off[0], 0, 0], mul(n, off[1])), mul(tg, off[2])));
  const above = (p) => Math.hypot(p[1], p[2]) - radius(p[0]);
  const H = L.hatch,
    hc = H && hull(H.x, H.th, 0),
    hn = H && normal(H.th),
    ht = H && normal(H.th + 90);
  //
  const through = (p, cam) => {
    if (above(p) > 0.02) return !hidden({ position: cam }, p);
    if (!H) return false;
    const d = sub(cam, p),
      a = dot(sub(hc, p), hn),
      b = dot(d, hn);
    if (b <= 1e-6) return false;
    const q = sub(madd(p, d, a / b), hc);
    return Math.abs(q[0]) < H.len / 2 && Math.abs(dot(q, ht)) < H.w / 2;
  };
  const T = (o.at || [0.75, 0.98]).map((u) => u * dur);
  const S = T.map((t) => ({
    t,
    u: t / dur,
    who: crew.ids
      .map((id) => {
        const j = crew.joints(t, id);
        if (!j?.head) return null;
        const T2 = crew.torso?.(t, id),
          f = T2 ? T2.z : crew.facing?.(t, id),
          ax = axisOf(j),
          cc = crew.center(t, id);
        return {
          id,
          j,
          f,
          balls: bodyBalls(crew, t, id),
          ax: ax && norm(sub(ax[1], ax[0])),
          c: cc,
          inside: above(cc) < 0.15 || (id === 'C' && H && len(sub(cc, hc)) < 1.6),
        };
      })
      .filter(Boolean),
  }));
  const last = S[S.length - 1];
  if (!last.who.length) return null;
  const lead = last.who.some((w) => w.id === c.lead) ? c.lead : last.who[0].id;
  const first = pushCam(c, crew, dur, mid)(0, 0),
    f0 = norm(sub(first.target, first.position));
  const dip = c._dip || 0.28,
    w1 = c._earth?.both?.[1] ?? 0.2;
  const globes = c._earth?.keep ? globesNear(first, c._earth, dip, 1).filter((g, i) => i % 3 === 0) : null;
  const nose = [L.ship.x1 - 1.5, 0, 0],
    tips = [
      [15.5, 2.6, 7.1],
      [15.5, 2.6, -7.1],
    ],
    sun = c._sun;
  const gap = o.gap ?? 0.08,
    size = o.size ?? 0.27;
  const view = (q) => {
    const B = basis(sub(q.target, q.position), q.up),
      ty = Math.tan((q.fov * D) / 2);
    return (p) => {
      const d = sub(p, q.position),
        w = Math.max(0.3, dot(d, B.f));
      return [dot(d, B.r) / w / ty, dot(d, B.u) / w / ty, (p[3] || 0) / w / ty, w];
    };
  };
  const bounds = (Q) => {
    let b = [9, 9, -9, -9];
    for (const e of Q)
      b = [
        Math.min(b[0], e[0] - e[2]),
        Math.min(b[1], e[1] - e[2]),
        Math.max(b[2], e[0] + e[2]),
        Math.max(b[3], e[1] + e[2]),
      ];
    return b;
  };
  const extOf = (b) => Math.max(b[3] - b[1], (b[2] - b[0]) * 0.8) / 2;
  //
  const carried = (f) => {
    const ax = cross(f0, f),
      l = len(ax);
    return perp(f, l < 1e-6 ? first.up : turn(first.up, mul(ax, 1 / l), Math.atan2(l, dot(f0, f))));
  };
  const station = (az, el, d, x) => ({
    ...c,
    carry: true,
    via: o.via,
    late: o.late,
    push: [c.push[0], { ...E, off: offOf(az, el, d), ...x }],
  });
  const compose = (az, el, d, lean) => {
    const f = mul(dirOf(offOf(az, el, d)), -1),
      u0 = carried(f),
      full = rollTo(u0, n, f),
      lim = o.lean ?? 35;
    //
    const roll = o.roll ?? (Math.abs(full) <= lim ? 0 : full - Math.sign(full) * (lean ?? lim));
    let x = { roll, sx: 0, sy: 0 };
    for (let i = 0; i < 3; i++) {
      const q = pushCam(station(az, el, d, x), crew, dur, mid)(last.t, last.u),
        pr = view(q);
      const b = bounds(last.who.flatMap((w) => w.balls.filter((p) => !w.inside || above(p) > 0).map(pr)));
      if (b[0] > 8) break;
      const nn = pr(nose),
        all = [Math.min(b[0], nn[0]), Math.min(b[1], nn[1]), Math.max(b[2], nn[0]), Math.max(b[3], nn[1])];
      const hold = (v, lo, hi, m) => (lo - v < -m ? -m - lo : hi - v > m ? m - hi : -v);
      const dx = hold((all[0] + all[2]) / 2 - (o.cx ?? 0), b[0], b[2], 1.45),
        dy = hold(lerp((b[1] + b[3]) / 2, (all[1] + all[3]) / 2, 0.6) - (o.cy ?? 0.05), b[1], b[3], 0.75);
      x = { ...x, sx: x.sx + dx / ASP, sy: x.sy + dy };
    }
    return station(az, el, d, x);
  };
  const merit = (cc) => {
    const cam = pushCam(cc, crew, dur, mid);
    let cost = 0;
    const info = { vis: {}, gap: 9, size: 0 };
    S.forEach((s, si) => {
      const q = cam(s.t, s.u),
        pr = view(q),
        end = si === S.length - 1;
      let k = 0;
      const P = s.who.map((w) => ({
        w,
        P: w.balls
          .filter((b) => !w.inside || through(b, q.position))
          .map((b) => {
            const e = pr(b);
            e.k = b[4];
            return e;
          }),
      }));
      for (const { w, P: Q } of P) {
        const wt = w.id === lead ? 1.2 : 1;
        if (Q.length < 2) {
          k += 8;
          continue;
        }
        const d = norm(sub(q.position, w.j.head));
        //
        const face = w.f ? dot(w.f, d) : 0;
        k += (o.faceW ?? 8) * wt * (1 - clamp((face + 0.6) / 1.0, 0, 1));
        //
        if (w.ax && !w.inside)
          k += (o.sideW ?? 6) * wt * Math.max(0, Math.abs(dot(w.ax, norm(sub(q.position, w.c)))) - 0.5);
        //
        const hd = Q.find((e) => e.k === 'head');
        if (hd) {
          let cov = 0;
          for (const e of Q)
            if ((e.k === 'pack' || e.k === 'body') && e[3] < hd[3])
              cov = Math.max(cov, clamp(1 - Math.hypot(e[0] - hd[0], e[1] - hd[1]) / (e[2] + hd[2]), 0, 1));
          k += 5 * wt * cov;
        }
        if (sun) k += (o.sunW ?? 4) * wt * Math.max(0, -0.1 - dot(sun, d));
        const b = bounds(Q),
          ext = extOf(b);
        if (w.id === lead) {
          k += 30 * Math.abs(ext - size);
          if (end) info.size = ext;
        } else k += 50 * Math.max(0, (w.inside ? 0.08 : 0.13) - ext);
        if (end) {
          info.vis[w.id] = +face.toFixed(2);
          k +=
            20 *
            (Math.max(0, -1.6 - b[0]) + Math.max(0, b[2] - 1.6) + Math.max(0, -0.85 - b[1]) + Math.max(0, b[3] - 0.85));
        }
      }
      for (let i = 0; i < P.length; i++)
        for (let j = i + 1; j < P.length; j++) {
          if (!P[i].P.length || !P[j].P.length) continue;
          let g = 9;
          for (const a of P[i].P)
            for (const b of P[j].P) g = Math.min(g, Math.hypot(a[0] - b[0], a[1] - b[1]) - a[2] - b[2]);
          k += (o.gapW ?? 50) * Math.max(0, gap - g) + (g < 0 ? 3 : 0);
          if (end) info.gap = Math.min(info.gap, g);
        }
      if (end) {
        const nn = pr(nose),
          inF = (e) => Math.abs(e[0]) < 1.7 && Math.abs(e[1]) < 0.95;
        if (!inF(nn)) k += 6;
        const seenTips = tips
          .filter((p) => !hidden(q, p))
          .map(pr)
          .filter(inF);
        if (!seenTips.length) k += 4;
        for (const f of seenTips)
          for (const { P: Q } of P) if (Q.some((e) => Math.hypot(e[0] - f[0], e[1] - f[1]) < e[2] + 0.1)) k += 1.5;
      }
      cost += k * (end ? 1 : 0.5);
    });
    return { cost, info, cam };
  };
  const backdrop = (cam) => {
    const q = cam(dur, 1),
      R = gridRays(q, 16, 9),
      tile = R.filter((r) => r[1] === 2).length / R.length,
      steel = R.filter((r) => r[1] === 1).length / R.length;
    let cost = 25 * Math.max(0, tile - 0.15) + 15 * Math.max(0, 0.2 - steel) + 15 * Math.max(0, tile + steel - 0.6),
      sky = 0;
    if (globes) {
      let b = 1e9;
      for (const g of globes) {
        const s = openSky(R, g.G),
          v = g.cost + Math.max(0, s - w1);
        if (v < b) {
          b = v;
          sky = s;
        }
      }
      cost += (o.skyW ?? 30) * b;
    }
    return { cost, sky, tile };
  };
  const [a0, a1] = o.az || [-60, 60],
    [e0, e1] = o.el || [10, 34],
    azAt = o.azAt ?? 35,
    elAt = o.elAt ?? 20;
  const rng = (a, b, s) => {
    const m = Math.max(1, Math.round((b - a) / s));
    return a === b ? [a] : Array.from({ length: m + 1 }, (_, i) => a + ((b - a) * i) / m);
  };
  const fitD = (az, el) => {
    let d = o.dist ?? 5.5;
    const w = last.who.find((w) => w.id === lead);
    if (!w || o.dist) return d;
    for (let i = 0; i < 3; i++) {
      const pr = view(pushCam(station(az, el, d, { roll: 0, sx: 0, sy: 0 }), crew, dur, mid)(last.t, last.u));
      d = clamp((d * extOf(bounds(w.balls.map(pr)))) / size, 4.8, 8);
    }
    return d;
  };
  const prior = (az, el, cc) =>
    (o.priorW ?? 0.08) * Math.abs(Math.abs(az) - Math.abs(azAt)) +
    0.1 * Math.abs(el - elAt) +
    (o.rollW ?? 0.06) * Math.abs(cc.push[1].roll) +
    (az < 0 ? (o.cross ?? 1.5) : 0);
  const C = [];
  for (const az of rng(a0, a1, 8))
    for (const el of rng(e0, e1, 6)) {
      const d = fitD(az, el),
        cc = compose(az, el, d);
      C.push({ az, el, d, cc, cost: merit(cc).cost + prior(az, el, cc) });
    }
  C.sort((a, b) => a.cost - b.cost);
  let best = null;
  const tryIt = (az, el, d, lean) => {
    const cc = compose(az, el, d, lean),
      r = merit(cc),
      bd = backdrop(r.cam),
      cost = r.cost + prior(az, el, cc) + bd.cost + 0.05 * Math.abs((lean ?? o.lean ?? 35) - (o.lean ?? 35));
    if (!best || cost < best.cost) best = { az, el, d, lean, cc, cost, ...r.info, sky: bd.sky, tile: bd.tile };
  };
  const top = [...C.filter((k) => k.az >= 0).slice(0, 8), ...C.filter((k) => k.az < 0).slice(0, 8)];
  for (const k of top) tryIt(k.az, k.el, k.d);
  const b0 = best;
  for (const da of [-4, 0, 4])
    for (const de of [-3, 0, 3])
      if (da || de) {
        const az = clamp(b0.az + da, a0, a1),
          el = clamp(b0.el + de, e0, e1);
        tryIt(az, el, fitD(az, el));
      }
  const b1 = best;
  if (o.roll == null && o.lean == null) for (const l of [20, 50]) tryIt(b1.az, b1.el, b1.d, l);
  return {
    c: best.cc,
    chosen: {
      off: best.cc.push[1].off.map((v) => +v.toFixed(2)),
      aside: Math.round(best.az),
      rise: Math.round(best.el),
      dist: +best.d.toFixed(1),
      rolled: Math.round(best.cc.push[1].roll),
      face: best.vis,
      gap: +best.gap.toFixed(2),
      sky: +best.sky.toFixed(2),
      tile: +best.tile.toFixed(2),
      cost: +best.cost.toFixed(1),
    },
  };
}

/* 
                                                                                                                
                                                                                                            
 */
function pushCam(c, crew, dur, known) {
  const home = site(4, 60, 0.8);
  const who = ['A', 'B', 'C'].filter((k) => crew?.center(dur / 2, k));
  let mid = known || home;
  const lead = c.lead && who.includes(c.lead) ? [c.lead] : who;
  if (lead.length && !known) {
    mid = mul(
      lead.reduce((a, k) => add(a, mean(track(crew, k, home, dur), dur)), [0, 0, 0]),
      1 / lead.length,
    );
    const d = sub(mid, home),
      l = len(d),
      lim = c.roam ?? 3;
    if (l > lim) mid = madd(home, d, lim / l);
  }
  const A = { along: 50, th: 65, dist: 55, fov: 40, pitch: -18, to: 0.3, sx: 0, sy: 0, ...c.push[0] },
    B = { ...A, ...c.push[1] };
  //
  if (B.off) {
    const th = thOf(mid),
      v = add(add([B.off[0], 0, 0], mul(normal(th), B.off[1])), mul(normal(th + 90), B.off[2])),
      d = norm(v);
    Object.assign(B, { along: Math.acos(d[0]) / D, th: thOf(d), dist: len(v), to: 1 });
  }
  const centre = c.centre || [2, 0, 0];
  //
  const V = c.via && c.carry ? { ...A, ...c.via } : null;
  if (V?.off) {
    const th = thOf(mid),
      v = add(add([V.off[0], 0, 0], mul(normal(th), V.off[1])), mul(normal(th + 90), V.off[2])),
      d = norm(v);
    Object.assign(V, { along: Math.acos(d[0]) / D, th: thOf(d), dist: len(v), to: 1 });
  }
  const cam = (t, u) => {
    const e0 = c.easeIn ?? 0.6,
      e = u * e0 + u * u * (3 - 2 * u) * (1 - e0),
      w = V ? clamp((u - (c.late ?? 0.2)) / (1 - (c.late ?? 0.2)), 0, 1) : 1,
      s = w * w * (3 - 2 * w);
    const g = (k) => {
      const q = k === 'to' && c.lead1 ? 1 - (1 - e) ** c.lead1 : e;
      return V ? lerp(lerp(A[k], V[k], q), lerp(A[k], B[k], q), s) : lerp(A[k], B[k], q);
    };
    const a = g('along') * D,
      th = g('th'),
      dir = add([Math.cos(a), 0, 0], mul(normal(th), Math.sin(a)));
    const f = mul(dir, -1),
      ax = perp(f, [1, 0, 0]),
      p = g('pitch') * D,
      want = norm(cross(ax, f)),
      u0 = normal(c.up ?? -10);
    let up = norm(add(mul(dot(want, u0) < 0 ? mul(want, -1) : want, Math.cos(p)), mul(ax, Math.sin(p))));
    const at = mix(centre, mid, g('to')),
      dist = A.dist * ((V ? Math.exp(lerp(Math.log(V.dist), Math.log(B.dist), s)) : B.dist) / A.dist) ** e,
      pos = clear(madd(at, dir, dist), 1.5),
      fov = g('fov');
    //
    if (c.carry && e > 0) {
      const k = cross(F0, f),
        l = len(k);
      let q = l < 1e-6 ? U0 : turn(U0, mul(k, 1 / l), Math.atan2(l, dot(F0, f)));
      q = norm(turn(q, f, (B.roll || 0) * D * e ** (c.rollLate || 1)));
      up = V ? norm(turn(up, f, rollTo(up, q, f) * D * s)) : q;
    }
    return { position: pos, target: aim(pos, at, up, fov, g('sx'), g('sy')), up, fov };
  };
  let F0, U0;
  if (c.carry) {
    const q = cam(0, 0);
    F0 = norm(sub(q.target, q.position));
    U0 = q.up;
  }
  cam.mid = mid;
  return cam;
}

/*                                                    */
const SHIP_PTS = [
  ...FLAP_QUADS.flat(),
  [L.ship.x1, 0, 0],
  ...[L.ship.x0, -10, 5, 14, 20].flatMap((x) => [0, 45, 90, 135, 180, 225, 270, 315].map((a) => hull(x, a, 0))),
];
/*                                                                                                        */
function wholeShip(c, crew, dur, mid) {
  const o = c.whole === true ? {} : c.whole,
    [mx, my] = o.margin || [0.9, 0.8],
    A0 = c.push[0],
    u = (o.hold || 0) / dur;
  let A = { ...A0, to: o.to ?? 0.1, sx: 0, sy: 0 };
  for (let i = 0; i < 14; i++) {
    const cam = pushCam({ ...c, push: [A, c.push[1]] }, crew, dur, mid),
      q0 = box(cam(0, 0), SHIP_PTS),
      q1 = u ? box(cam(u * dur, u), SHIP_PTS) : q0;
    if (!q0 || !q1) {
      A.dist *= 1.2;
      continue;
    }
    const q = {
      b: [
        Math.min(q0.b[0], q1.b[0]),
        Math.min(q0.b[1], q1.b[1]),
        Math.max(q0.b[2], q1.b[2]),
        Math.max(q0.b[3], q1.b[3]),
      ],
    };
    const [x0, y0, x1, y1] = q.b,
      k = Math.max((x1 - x0) / 2 / mx, (y1 - y0) / 2 / my);
    const cx = clamp(o.cx ?? 0, -mx + (x1 - x0) / 2, Math.max(-mx + (x1 - x0) / 2, mx - (x1 - x0) / 2)),
      cy = clamp(o.cy ?? -0.1, -my + (y1 - y0) / 2, Math.max(-my + (y1 - y0) / 2, my - (y1 - y0) / 2));
    A = {
      ...A,
      sx: (A.sx || 0) + cx - (x0 + x1) / 2,
      sy: (A.sy || 0) + cy - (y0 + y1) / 2,
      dist: A.dist * clamp(k, 0.8, 1.5),
    };
    if (Math.abs(k - 1) < 0.005 && i > 3) break;
  }
  return { ...c, push: [A, c.push[1]] };
}

export const SHOTS = {
  wide: {
    name: 'Starship over Earth',
    lod: 0,
    //
    //
    cam: {
      lead: 'B',
      roam: 6,
      apart: 0.24,
      //
      whole: { margin: [0.95, 0.85], cx: 0, cy: -0.12, hold: 0.8 },
      easeIn: 0.2,
      //
      //
      lead1: 1.4,
      beside: {
        az: [15, 42],
        el: [14, 32],
        azAt: 32,
        elAt: 22,
        size: 0.27,
        gap: 0.08,
        cy: 0.25,
        lean: 20,
        via: { off: [-3.4, 2.8, -0.4], fov: 52, pitch: 19.4, sx: -0.36, sy: 0.15 },
        late: 0.2,
      },
      push: [
        { along: 136, th: 84, dist: 50, fov: 40, pitch: 12, to: 0.1, sx: 0, sy: 0 },
        { off: [-4.4, 2.6, 2.4], fov: 52, pitch: 5, sx: -0.36, sy: 0.15 },
      ],
    },
    //
    sun: { th: 40, along: 0.8, dir: [0.824, 0.555, 0.114], strength: 1.25 },
    //
    earth: { at: 0, horizon: 0.82, roll: 12, both: [0.1, 0.22], keep: [0.9, -6], give: [0.3, 12], gain: 0.3, seed: 3 },
    exposure: 0.85,
    build(c, crew, dur) {
      if (c.along != null) return orbitCam(c);
      if (c.push && !c.from && c.whole) {
        const m = pushCam(c, crew, dur).mid;
        c = { ...wholeShip(c, crew, dur, m), _at: m };
      }
      if (c.push && !c.from && c.beside && crew) {
        const first = pushCam(c, crew, dur, c._at),
          sh = SHOTS.wide,
          e = sideStation({ _earth: sh.earth, _sun: sunDir(sh.sun), ...c }, crew, dur, first.mid);
        if (e) {
          const cam = pushCam(e.c, crew, dur, first.mid);
          cam.chosen = e.chosen;
          return cam;
        }
      }
      if (c.push && !c.from) {
        const first = pushCam(c, crew, dur, c._at),
          e = endStation({ ...c, _mid: first.mid }, crew, dur);
        if (!e._mid) return first;
        const cam = pushCam(e, crew, dur, first.mid);
        cam.chosen = { off: e.push[1].off.map((v) => +v.toFixed(2)) };
        return cam;
      }
      const home = site(6, 64, 0.8),
        f = track(crew, c.lead, home, dur, 1.5),
        m = mean(f, dur),
        th = c.th ?? thOf(m);
      const A = c.from,
        B = { ...c.from, ...c.to };
      //
      const H = hull(L.hatch.x, L.hatch.th + 8, 0.5),
        pull = c.hatch ?? 0.35;
      const hold = (p) => {
        const d = sub(p, home),
          l = len(d),
          lim = c.roam ?? 3.5;
        return mix(l > lim ? madd(home, d, lim / l) : p, H, pull);
      };
      return (t, u) => {
        const e = u * 0.5 + u * u * (3 - 2 * u) * 0.5,
          p = hold(mix(m, f(t), c.follow ?? 0.6)),
          o = mix(A.off, B.off, e);
        const pos = clear(add(p, add(add([o[0], 0, 0], mul(normal(th), o[1])), mul(normal(th + 90), o[2]))), 1);
        const l2 = (x, y) => [lerp(x[0], y[0], e), lerp(x[1], y[1], e)];
        const [f0, f1] = l2(A.fov, B.fov),
          K = twoPoint(pos, p, hull(...mix(A.far, B.far, e)), l2(A.at, B.at), l2(A.farAt, B.farAt), f0, f1);
        return { position: pos, target: madd(pos, K.f, Math.max(3, len(sub(p, pos)))), up: K.up, fov: K.fov };
      };
    },
    focus: (crew, dur) => ({ center: mean(track(crew, 'A', site(4, 62, 0.8), dur), dur), radius: 5 }),
  },
  lock: {
    name: 'Clearing the airlock',
    lod: 0,
    subject: ['C'],
    without: ['A', 'B'],
    astro: { far: 1, gloves: { cheap: false } },
    soft: { tool: false },
    cam: { fov: 50 },
    sun: { th: 50, strength: 1.25, hatch: false, rake: false },
    earth: { horizon: 0.6, roll: 0, gain: 0.3, seed: 6 },
    exposure: 0.85,
    near: 2.5,
    build(c, crew, dur) {
      return fixedCam(c, crew, dur, 'lock');
    },
    focus: () => FILM.lock.focus,
  },
  close: {
    name: 'Hands at the bay',
    lod: 0,
    subject: ['B'],
    without: ['A', 'C'],
    astro: { far: 1, gloves: { cheap: false } },
    cam: { fov: 48 },
    sun: { th: 55, strength: 1.25, hatch: false },
    earth: { horizon: 0.5, roll: -6, gain: 0.3, seed: 7 },
    exposure: 0.85,
    near: 2.0,
    build(c, crew, dur) {
      return fixedCam(c, crew, dur, 'close');
    },
    focus: () => FILM.close.focus,
  },
  work: {
    name: 'Crossing the gap',
    lod: 0,
    subject: ['A'],
    //
    without: ['C'],
    //
    //
    cam: {
      off: [-0.8, 0.2, 0.55],
      off1: [-0.75, 0.2, 0.62],
      dist: 3.0,
      dist1: 3.25,
      fov: 60,
      follow: 0.4,
      steady: 0.9,
      glide: 0.6,
      ease: 0.4,
      up: [0, 1, -0.3],
      sx: 0,
      sy: -0.12,
      size: 0.56,
      tilt: 0,
    },
    //
    sun: { th: 30, along: 0.4, az: 60, el: 42, lit: [0.45, 0.62], strength: 1.25 },
    earth: { horizon: 0.55, roll: -6, gain: 0.3, seed: 5, fill: 0.4 },
    exposure: 0.85,
    build(c, crew, dur) {
      return (
        given(c, crew, dur, 'work') ||
        (c.alts ? solveClose : solveSide)(c, crew, track(crew, 'A', site(3.7, 65, 0.8), dur), dur, 'A', ['B', 'C'])
      );
    },
    focus: (crew, dur) => ({ center: mean(track(crew, 'A', site(3.7, 65, 0.8), dur), dur), radius: 3.5 }),
  },
  'work-2': {
    name: 'Handing over the battery unit',
    lod: 0,
    subject: ['A', 'B'],
    //
    spare: ['C'],
    //
    cam: {
      easeBack: { t0: 3.2, by: 0.22, ahead: 0.6 },
      off: [-0.8, 0.3, 0.55],
      off1: [-0.8, 0.28, 0.6],
      dist: 4.2,
      dist1: 4.0,
      fov: 54,
      follow: 0.3,
      up: [0, 0.9, 0.4],
      sx: 0,
      sy: 0,
      mixAB: 0.5,
      size: 0.45,
    },
    sun: { th: 62, along: -0.6, az: 55, el: 40, over: 0.5, lit: [0.48, 0.64], strength: 1.25 },
    earth: { horizon: 0.5, roll: 6, gain: 0.3, seed: 8 },
    exposure: 0.85,
    build(c, crew, dur) {
      const g = given(c, crew, dur, 'work-2');
      if (g) return g;
      const a = track(crew, 'A', site(3, 66, 0.9), dur),
        b = track(crew, 'B', site(1.6, 58, 1.2), dur);
      const f = (t) => mix(b(t), a(t), c.mixAB);
      return solvePair(c, crew, f, a, b, dur);
    },
    focus: (crew, dur) => ({
      center: mix(
        mean(track(crew, 'A', site(3, 66, 0.9), dur), dur),
        mean(track(crew, 'B', site(1.6, 58, 1.2), dur), dur),
        0.5,
      ),
      radius: 3.5,
    }),
  },
};

//
for (const [id, F] of Object.entries(FILM)) {
  const S = SHOTS[id];
  if (!S) continue;
  const solve = S.build,
    focus = S.focus;
  S.sun = {
    site: { wide: 60, lock: L.hatch.th, work: 67, close: L.bay.th, 'work-2': 62 }[id] ?? 60,
    th: S.sun.th,
    strength: S.sun.strength ?? 1.25,
    dir: F.sun,
    hatch: false,
    ...(S.sun.rake !== undefined ? { rake: S.sun.rake } : {}),
    solved: S.sun,
  };
  if (F.earth) S.earth = { ...S.earth, ...F.earth };
  if (F.exposure != null) S.exposure = F.exposure;
  if (F.lookCfg) S.lookCfg = F.lookCfg;
  S.cam = { ...S.cam, fixed: F.camera };
  if (F.frozen) S.frozen = F.frozen;
  if (F.stage) S.stage = F.stage;
  S.build = (c, crew, dur) => (c.solve ? solve({ ...c, fixed: undefined }, crew, dur) : fixedCam(c, crew, dur, id));
  S.focus = (crew, dur) => {
    //
    if ((F.provisional || F.follow) && F.focus && crew?.ids?.length) {
      const f = focus(crew, dur);
      if (len(sub(f.center, F.focus.center)) > 1) return { ...F.focus, center: f.center };
    }
    return F.focus || focus(crew, dur);
  };
}

/*                                                                                                             */
export function strayOf(a, b, dur) {
  let pos = 0,
    aim = 0,
    fov = 0,
    roll = 0;
  const side = (k) => norm(cross(sub(k.target, k.position), k.up));
  for (let i = 0; i <= 20; i++) {
    const u = i / 20,
      p = cameraAt(a, u),
      q = cameraAt(b, u),
      d = len(sub(q.target, q.position));
    pos = Math.max(pos, len(sub(p.position, q.position)));
    aim = Math.max(aim, len(sub(madd(q.position, norm(sub(p.target, p.position)), d), q.target)));
    fov = Math.max(fov, Math.abs(p.fovY - q.fovY));
    roll = Math.max(roll, Math.acos(clamp(dot(side(p), side(q)), -1, 1)) / D);
  }
  return { pos: +pos.toFixed(3), aim: +aim.toFixed(3), fov: +fov.toFixed(2), roll: +roll.toFixed(2) };
}
/* 
                                                                                                                   
                                                                                                          
 */
export function pathStray(a, b, dur, wa = 0.67) {
  const side = (k) => norm(cross(sub(k.target, k.position), k.up));
  const N = 160,
    P = [];
  for (let i = 0; i <= N; i++) {
    const q = cameraAt(b, i / N);
    P.push({ q, d: len(sub(q.target, q.position)), s: side(q) });
  }
  let pos = 0,
    aim = 0,
    fov = 0,
    roll = 0,
    shift = 0;
  for (let i = 0; i <= 28; i++) {
    const u = i / 28,
      p = cameraAt(a, u),
      f = norm(sub(p.target, p.position)),
      s = side(p);
    let best = null,
      cost = Infinity;
    for (let j = 0; j <= N; j++) {
      const { q, d, s: t } = P[j];
      const e = len(sub(p.position, q.position)),
        m = len(sub(madd(q.position, f, d), q.target)),
        c = Math.max(e, m * wa) + 1e-3 * Math.abs(j / N - u);
      if (c < cost) {
        cost = c;
        best = [e, m, Math.abs(p.fovY - q.fovY), Math.acos(clamp(dot(s, t), -1, 1)) / D, Math.abs(j / N - u) * dur];
      }
    }
    pos = Math.max(pos, best[0]);
    aim = Math.max(aim, best[1]);
    fov = Math.max(fov, best[2]);
    roll = Math.max(roll, best[3]);
    shift = Math.max(shift, best[4]);
  }
  return {
    pos: +pos.toFixed(3),
    aim: +aim.toFixed(3),
    fov: +fov.toFixed(2),
    roll: +roll.toFixed(2),
    shift: +shift.toFixed(2),
  };
}
/*                                             */
export function travelOf(a, u0 = 0, u1 = 1) {
  let s = 0,
    p = cameraAt(a, u0).position;
  for (let i = 1; i <= 60; i++) {
    const q = cameraAt(a, u0 + ((u1 - u0) * i) / 60).position;
    s += len(sub(q, p));
    p = q;
  }
  return s;
}
/*                                                               */
export function partOf(a, u0, u1) {
  return {
    ease: 'linear',
    keys: Array.from({ length: 41 }, (_, i) => ({ u: i / 40, ...cameraAt(a, u0 + ((u1 - u0) * i) / 40) })),
  };
}
export const sunDir = (s) => (s.dir ? norm(s.dir) : norm(add(normal(s.th), [s.along || 0, 0, 0])));

/* 
                                                                                                             
                                                                                                              
 */
export function hatchSun(want, crew, dur, o = {}) {
  const H = L.hatch;
  if (!H || o.hatch === false) return null;
  const n = normal(H.th),
    tg = normal(H.th + 90),
    c = hull(H.x, H.th, 0),
    margin = o.margin ?? 0.2,
    collar = 0.25;
  const rel = (p) => {
    const d = sub(p, c);
    return [d[0], dot(d, tg), dot(d, n)];
  };
  const S = [];
  for (let i = 0; i <= 8; i++) {
    const t = (dur * i) / 8,
      h = crew?.joints(t, 'C')?.head;
    const others = crew
      ? ['A', 'B'].flatMap((k) => {
          const j = crew.joints(t, k);
          return j ? [j.head, j.chest, j.pelvis, j.footL, j.footR].filter(Boolean) : [];
        })
      : [];
    if (h) {
      const q = rel(h);
      if (Math.abs(q[0]) < 2 && Math.abs(q[1]) < 2) S.push({ h, q, others });
    }
  }
  const known = S.length > 0;
  //
  if (crew?.ids?.length && (!known || Math.max(...S.map((s) => s.q[2])) < -1.0))
    return { dir: want, lit: 1, inside: false };
  if (!known) {
    const h = hull(H.x, H.th, -0.6);
    S.push({ h, q: rel(h), others: [] });
  }
  const deep = S.filter((s) => s.q[2] < -0.1);
  if (!deep.length) return { dir: want, lit: 1, inside: false };
  const through = (d, q, m) => {
    const k = dot(d, n);
    if (k < 0.25) return false;
    const a = d[0] / k,
      b = dot(d, tg) / k;
    for (const z of [0.03, -collar]) {
      if (q[2] > z) continue;
      const s = z - q[2];
      if (Math.abs(q[0] + a * s) > H.len / 2 - m || Math.abs(q[1] + b * s) > H.w / 2 - m) return false;
    }
    return true;
  };
  const blocked = (d, s) =>
    s.others.some((p) => {
      const v = sub(p, s.h),
        z = dot(v, d);
      return z > 0.3 && z < 12 && len(madd(v, d, -z)) < 0.35;
    });
  const share = (d, m) =>
    deep.reduce((acc, s) => acc + (through(d, s.q, m) && !blocked(d, s) ? 1 : 0), 0) / deep.length;
  const now = share(want, margin);
  if (now > 0.85) return { dir: want, lit: now, inside: true, known };
  //
  const mean0 = mul(
    deep.reduce((a, s) => add(a, s.h), [0, 0, 0]),
    1 / deep.length,
  );
  let best = { dir: want, lit: now, cost: (1 - now) * 4 };
  for (let i = -6; i <= 6; i++)
    for (let j = -6; j <= 6; j++) {
      const p = madd(madd(c, [1, 0, 0], ((i / 6) * H.len) / 2), tg, ((j / 6) * H.w) / 2),
        d = norm(sub(p, mean0));
      if (dot(d, n) < 0.35) continue;
      const lit = share(d, margin),
        cost = Math.acos(clamp(dot(d, want), -1, 1)) + (1 - lit) * 4 + (1 - share(d, margin + 0.12)) * 0.3;
      if (cost < best.cost) best = { dir: d, lit, cost };
    }
  return {
    dir: best.dir,
    lit: best.lit,
    inside: true,
    known,
    turned: Math.acos(clamp(dot(best.dir, want), -1, 1)) / D,
  };
}

/*                                                                                             */
export function keySun(want, cam, k = 0) {
  if (!k) return want;
  const v = norm(sub(cam.position, cam.target)),
    n = norm([0, cam.target[1], cam.target[2]]);
  const side = norm(cross(n, v)),
    lit = norm(add(add(mul(v, 0.45), mul(n, 0.8)), mul(side, dot(side, want) < 0 ? -0.8 : 0.8)));
  return norm(mix(want, lit, k));
}

/* 
                                                                                                           
                                                                                            
 */
export function bandSun(cam, band = -35, slide = 0, at = null) {
  const v = norm(sub(cam.position, cam.target)),
    n = normal(at ?? thOf(v) + band);
  let s = norm(add(sub(mul(n, 2 * dot(n, v)), v), [slide, 0, 0]));
  //
  const w = normal(L.foot.th);
  for (let i = 0; i < 20 && dot(s, w) < 0.3; i++) s = norm(madd(s, w, 0.1));
  return s;
}

/* 
                                                                                                            
                                                                                                  
 */
export function sideSun(cam, az = 70, el = 35, at = null) {
  const p = at || cam.target,
    n = norm(mix(norm([0, p[1], p[2]]), normal(L.foot.th), 0.6)),
    v = perp(n, sub(cam.position, cam.target));
  const B = basis(sub(cam.target, cam.position), cam.up),
    r = perp(n, B.r);
  const h = norm(add(mul(v, Math.cos(az * D)), mul(r, Math.sin(az * D))));
  return norm(add(mul(h, Math.cos(el * D)), mul(n, Math.sin(el * D))));
}
/*                                                                                       */
export function pickSun(cam, o, at, crew, dur, who) {
  const first = sideSun(cam, o.az, o.el, at);
  if (!crew || o.pick === false) return first;
  let best = first,
    bc = 1e9;
  for (const az of [o.az, -o.az])
    for (const de of [0, 12]) {
      const s = sideSun(cam, az, o.el + de, at);
      let c = (az === o.az ? 0 : 0.5) + de / 12;
      for (let i = 0; i < 6; i++) {
        const t = (dur * (i + 0.5)) / 6,
          P = who.map((k) => crew.center(t, k));
        who.forEach((k, j) => {
          if (!P[j]) return;
          const f = crew.facing?.(t, k);
          if (f) c += Math.max(0, 0.3 - dot(f, s));
          P.forEach((q, m) => {
            if (!q || m === j) return;
            const d = sub(q, P[j]),
              z = dot(d, s);
            if (z > 0.3) c += 3 * Math.max(0, 1 - len(madd(d, s, -z)) / 0.8);
          });
        });
      }
      //
      c += 15 * Math.max(0, 0.5 - dot(s, normal(L.foot.th)));
      if (o.over != null) c += 20 * Math.max(0, o.over - dot(s, normal(L.foot.th - 25)));
      if (c < bc) {
        bc = c;
        best = s;
      }
    }
  return best;
}

/*                                               */
function flapShade(p, s) {
  for (const [a, b, c, d] of FLAP_QUADS) {
    const n = norm(cross(sub(b, a), sub(d, a))),
      k = dot(n, s);
    if (Math.abs(k) < 1e-4) continue;
    const t = dot(sub(a, p), n) / k;
    if (t < 0) continue;
    const q = madd(p, s, t),
      Q = [a, b, c, d];
    let pos = 0,
      neg = 0;
    for (let i = 0; i < 4; i++) {
      const e = dot(cross(sub(Q[(i + 1) % 4], Q[i]), sub(q, Q[i])), n);
      if (e > 0) pos++;
      else neg++;
    }
    if (!pos || !neg) return true;
  }
  return false;
}
const hullShade = (p, s) => {
  for (let t = 0.3; t < 30; t += t < 4 ? 0.4 : 1.5) {
    const q = madd(p, s, t);
    if (q[0] < L.ship.x0 || q[0] > L.ship.x1) return false;
    if (Math.hypot(q[1], q[2]) < radius(q[0]) - 0.05) return true;
  }
  return false;
};
const DIRS = [];
for (let i = 0; i < 14; i++) {
  const y = 1 - (2 * (i + 0.5)) / 14,
    r = Math.sqrt(1 - y * y),
    a = i * 2.4;
  DIRS.push([r * Math.cos(a), y, r * Math.sin(a)]);
}
/*                                                                        */
function litSamples(cam, crew, dur, who) {
  const S = [];
  for (let i = 0; i < 5; i++) {
    const t = dur * (0.1 + 0.2 * i),
      c = typeof cam === 'function' ? cam(t, t / dur) : cam;
    let bag = null;
    try {
      bag = crew.bag?.(t) || null;
    } catch {}
    const all = crew.ids.map((id) => ({ id, balls: bodyBalls(crew, t, id) })).filter((w) => w.balls.length);
    for (const w of all) {
      if (!who.includes(w.id)) continue;
      const v = norm(sub(c.position, crew.center(t, w.id))),
        pts = [];
      //
      w.balls.forEach((b, k) => {
        if (b[4] === 'limb' && k % 2) return;
        for (const d of DIRS) {
          const f = dot(d, v);
          if (f > 0.25) pts.push({ p: madd(b, d, b[3]), d, w: f * b[3] * b[3], k });
        }
      });
      S.push({ id: w.id, v, pts, all, own: w, bag, c: crew.center(t, w.id) });
    }
  }
  return S;
}
/*                                                                          */
function litShare(S, s) {
  const acc = {};
  for (const m of S) {
    const a = (acc[m.id] ||= [0, 0]),
      dark = hullShade(m.c, s) || flapShade(m.c, s);
    const others = m.all
      .filter((w) => w !== m.own)
      .filter((w) => {
        const d = sub(w.balls[1] || w.balls[0], m.c),
          z = dot(d, s);
        return z > -1 && len(madd(d, s, -z)) < 2.2;
      })
      .flatMap((w) => w.balls);
    const occ = [...m.own.balls, ...others];
    for (const q of m.pts) {
      a[1] += q.w;
      if (dark) continue;
      const nl = dot(q.d, s);
      if (nl <= 0.05) continue;
      let hit = false;
      for (let i = 0; i < occ.length; i++) {
        const b = occ[i];
        if (b === m.own.balls[q.k]) continue;
        const x = b[0] - q.p[0],
          y = b[1] - q.p[1],
          z = b[2] - q.p[2],
          t = x * s[0] + y * s[1] + z * s[2];
        if (t < 0.12) continue;
        const r = b[3] * 0.85;
        if (x * x + y * y + z * z - t * t < r * r) {
          hit = true;
          break;
        }
      }
      if (!hit && m.bag && bagHides(m.bag, q.p, madd(q.p, s, 6))) hit = true;
      if (!hit) a[0] += q.w * clamp(nl / 0.35, 0, 1);
    }
  }
  return Object.fromEntries(Object.entries(acc).map(([k, [l, n]]) => [k, n ? l / n : 0]));
}
export const sunOn = (cam, crew, dur, who, s) => litShare(litSamples(cam, crew, dur, who), s);
/* 
                                                                                                             
                                                                                 
 */
export function evenSun(camAt, o, at, crew, dur, who) {
  const cam = camAt(dur / 2, 0.5),
    S = litSamples(
      camAt,
      crew,
      dur,
      who.filter((k) => crew.ids.includes(k)),
    );
  if (!S.length) return { dir: pickSun(cam, o, at, crew, dur, who) };
  const B = basis(sub(cam.target, cam.position), cam.up),
    back = mul(B.f, -1),
    n = norm([0, at[1], at[2]]);
  const [lo, hi] = o.lit || [0.5, 0.72];
  let best = null;
  for (const az of [35, 45, 55, 65, 75])
    for (const sg of [1, -1])
      for (const el of [-10, 5, 20, 35, 50, 65]) {
        //
        const h = add(mul(back, Math.cos(az * D)), mul(B.r, sg * Math.sin(az * D))),
          s = norm(add(mul(h, Math.cos(el * D)), mul(B.u, Math.sin(el * D))));
        const up = dot(s, n);
        if (up < (o.minUp ?? 0.3)) continue;
        let c =
          0.02 * Math.abs(az - (o.az ?? 55)) +
          0.015 * Math.abs(el - (o.rise ?? 30)) +
          (sg > 0 ? 0 : 0.1) +
          6 * Math.max(0, 0.5 - up);
        if (best && c > best.c) continue;
        const L2 = litShare(S, s),
          V = Object.values(L2),
          mn = Math.min(...V),
          mx = Math.max(...V);
        c += 20 * Math.max(0, lo - mn) + 8 * Math.max(0, mx - hi) + 4 * (mx - mn);
        if (!best || c < best.c) best = { c, dir: s, lit: L2, az: sg * az, el };
      }
  if (!best) return { dir: pickSun(cam, o, at, crew, dur, who) };
  return {
    dir: best.dir,
    az: best.az,
    el: best.el,
    lit: Object.fromEntries(Object.entries(best.lit).map(([k, v]) => [k, +v.toFixed(2)])),
  };
}

/*                                                                                         */
const alongHull = (cam) => Math.abs(norm(sub(cam.target, cam.position))[0]);
/*                       */
const FLAPS = [hull(16, 70, 2.6), hull(16, -70, 2.6), hull(-20, 90, 2.2), hull(-20, -90, 2.2)];

//
/*                                                             */
export function screenRays(cam, nx = 16, ny = 9) {
  const B = basis(sub(cam.target, cam.position), cam.up),
    ty = Math.tan(((cam.fovY ?? cam.fov) * D) / 2),
    o = cam.position,
    R = L.ship.r,
    out = [];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const d = norm(madd(madd(B.f, B.r, (((i + 0.5) / nx) * 2 - 1) * ty * ASP), B.u, (((j + 0.5) / ny) * 2 - 1) * ty));
      const a = d[1] * d[1] + d[2] * d[2],
        b = o[1] * d[1] + o[2] * d[2],
        c = o[1] * o[1] + o[2] * o[2] - R * R,
        q = b * b - a * c;
      if (q < 0 || a < 1e-6) continue;
      const t = (-b - Math.sqrt(q)) / a;
      if (t < 0) continue;
      const p = madd(o, d, t),
        th = thOf(p);
      if (p[0] < L.ship.x0 || p[0] > L.ship.x1 - 4 || Math.abs(th) > L.ship.tileFrom) continue;
      const n = normal(th);
      out.push(madd(d, n, -2 * dot(d, n)));
    }
  return out;
}
export function screenShare(rays, up, dip) {
  const l = -Math.sin(dip);
  let s = 0;
  for (const r of rays) s += clamp((l - dot(r, up)) / 0.06 + 0.5, 0, 1);
  return rays.length ? s / rays.length : 0;
}
/*                                                                                                                       */
export function fitEarth(cam, o, dip, rays = screenRays(cam)) {
  const B = basis(sub(cam.target, cam.position), cam.up),
    ty = Math.tan(((cam.fovY ?? cam.fov) * D) / 2);
  const h0 = o.horizon ?? 0.2,
    r0 = o.roll || 0,
    want = o.mirror ?? 0;
  const share = (h, r) => {
    const e = -dip - Math.atan(h * ty);
    return screenShare(rays, norm(add(mul(B.f, Math.sin(e)), mul(turn(B.u, B.f, r * D), Math.cos(e)))), dip);
  };
  const s0 = share(h0, r0);
  if (s0 >= want || !want || o.up) return { horizon: h0, roll: r0, mirror: s0 };
  let best = { horizon: h0, roll: r0, mirror: s0, c: want - s0 };
  const [dh, dr] = o.give || [0.15, 25];
  for (let i = 0; i <= 3; i++)
    for (let j = -5; j <= 5; j++) {
      const h = Math.min(0.85, h0 + (dh * i) / 3),
        r = r0 + (dr * j) / 5,
        s = share(h, r),
        c = Math.max(0, want - s) + 0.03 * (i / 3) + 0.05 * Math.abs(j / 5);
      if (c < best.c) best = { horizon: +h.toFixed(2), roll: r, mirror: s, c };
    }
  return { horizon: best.horizon, roll: best.roll, mirror: best.mirror };
}
const mirrorCost = (cam, c) =>
  c.mirror ? 15 * Math.max(0, c.mirror.mirror - fitEarth(cam, c.mirror, 0.12, screenRays(cam, 12, 7)).mirror) : 0;

/*                                         */
export function skyShare(cam, up, dip, nx = 16, ny = 9) {
  const B = basis(sub(cam.target, cam.position), cam.up),
    ty = Math.tan(((cam.fovY ?? cam.fov) * D) / 2),
    l = -Math.sin(dip);
  let n = 0;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++)
      if (
        dot(
          norm(madd(madd(B.f, B.r, (((i + 0.5) / nx) * 2 - 1) * ty * ASP), B.u, (((j + 0.5) / ny) * 2 - 1) * ty)),
          up,
        ) > l
      )
        n++;
  return n / (nx * ny);
}
/*                                                                                                          */
export function fitBoth(c0, c1, o, dip) {
  if (o.keep) return o.up ? {} : keepEarth(c0, c1, o, dip);
  const B = basis(sub(c0.target, c0.position), c0.up),
    ty = Math.tan(((c0.fovY ?? c0.fov) * D) / 2),
    [w0, w1] = o.both;
  let best = null;
  for (let h = 0.3; h <= 1.3; h += 0.05)
    for (let r = -30; r <= 30; r += 3) {
      const e = -dip - Math.atan(h * ty),
        up = norm(add(mul(B.f, Math.sin(e)), mul(turn(B.u, B.f, r * D), Math.cos(e))));
      const s0 = skyShare(c0, up, dip),
        s1 = skyShare(c1, up, dip),
        cost =
          1.5 * Math.abs(s0 - w0) +
          Math.max(0, s1 - w1) +
          0.3 * Math.max(0, 0.08 - s1) +
          0.002 * Math.abs(r - (o.roll || 0));
      if (!best || cost < best.cost) best = { cost, horizon: +h.toFixed(2), roll: r };
    }
  return { horizon: best.horizon, roll: best.roll };
}

/* 
                                                                  
                                                                                                                        
                                                                                           
 */
export function sight(cam0, crew, t) {
  const cam = { ...cam0, fov: cam0.fovY ?? cam0.fov },
    B = basis(sub(cam.target, cam.position), cam.up),
    ty = Math.tan((cam.fov * D) / 2);
  const pr = (p) => {
    const d = sub(p, cam.position),
      w = dot(d, B.f);
    return w < 0.2 ? null : [dot(d, B.r) / w / ty, dot(d, B.u) / w / ty, (p[3] || 0) / w / ty, w];
  };
  const above = (p) => Math.hypot(p[1], p[2]) - radius(p[0]),
    H = L.hatch,
    hc = hull(H.x, H.th, 0),
    hn = normal(H.th),
    ht = normal(H.th + 90);
  const open = (p) => {
    if (above(p) > 0.02) return !hidden(cam, p);
    const d = sub(cam.position, p),
      b = dot(d, hn);
    if (b <= 1e-6) return false;
    const q = sub(madd(p, d, dot(sub(hc, p), hn) / b), hc);
    return Math.abs(q[0]) < H.len / 2 && Math.abs(dot(q, ht)) < H.w / 2;
  };
  const inF = (e) => e && Math.abs(e[0]) < ASP && Math.abs(e[1]) < 1;
  const P = {};
  for (const id of crew.ids)
    P[id] = bodyBalls(crew, t, id)
      .map((b) => {
        const e = pr(b);
        if (e) {
          e.k = b[4];
          e.open = inF(e) && open(b);
          e.p = b;
        }
        return e;
      })
      .filter(Boolean);
  let bag = [],
    q = null;
  try {
    q = crew.bag?.(t);
  } catch {}
  const M = q?.length === 16 ? q : q?.matrix,
    bp = q?.position || q?.p || (M ? [M[12], M[13], M[14]] : null);
  if (bp) {
    const s = q.size || L.bag.size,
      X = M
        ? [
            [M[0], M[1], M[2]],
            [M[4], M[5], M[6]],
            [M[8], M[9], M[10]],
          ]
        : [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ];
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1])
        for (const k of [-1, 0, 1]) {
          const e = pr([
            ...madd(madd(madd(bp, X[0], i * s[0] * 0.35), X[1], j * s[1] * 0.35), X[2], k * s[2] * 0.35),
            0.1,
          ]);
          if (e) {
            e.open = inF(e);
            bag.push(e);
          }
        }
  }
  const cover = (e, others) =>
    others.some((Q) => Q.some((o) => o.open && o[3] < e[3] - 0.1 && Math.hypot(o[0] - e[0], o[1] - e[1]) < o[2] * 0.9));
  const out = { who: {} };
  for (const id of crew.ids) {
    const Q = P[id],
      others = [...crew.ids.filter((k) => k !== id).map((k) => P[k]), bag],
      V = Q.filter((e) => e.open && !cover(e, others));
    const j = crew.joints(t, id),
      f = crew.torso?.(t, id)?.z || crew.facing?.(t, id),
      hd = Q.find((e) => e.k === 'head');
    let b = [9, 9, -9, -9];
    for (const e of V)
      b = [
        Math.min(b[0], e[0] - e[2]),
        Math.min(b[1], e[1] - e[2]),
        Math.max(b[2], e[0] + e[2]),
        Math.max(b[3], e[1] + e[2]),
      ];
    const area = V.reduce((a, e) => a + e[2] * e[2], 0);
    out.who[id] = {
      seen: Q.length ? V.length / Q.length : 0,
      n: V.length,
      head: !!hd && V.includes(hd),
      size: V.length ? Math.max(b[3] - b[1], b[2] - b[0]) / 2 : 0,
      area,
      face: f && j?.head ? dot(f, norm(sub(cam.position, j.head))) : 0,
      box: V.length ? [0.5 + b[0] / ASP / 2, 0.5 - b[3] / 2, 0.5 + b[2] / ASP / 2, 0.5 - b[1] / 2] : null,
    };
  }
  if (bag.length) {
    const c = pr(bp),
      a = crew.center(t, 'A'),
      bb = crew.center(t, 'B'),
      pa = a && pr(a),
      pb = bb && pr(bb);
    const V = bag.filter(
      (e) =>
        e.open &&
        !cover(
          e,
          Object.values(P).map((Q) => Q.filter((o) => o.k !== 'limb')),
        ),
    );
    const o = { seen: V.length / bag.length, at: bp };
    if (c && pa && pb) {
      const ax = [pa[0] - pb[0], pa[1] - pb[1]],
        l2 = ax[0] ** 2 + ax[1] ** 2 || 1e-6;
      o.between = ((c[0] - pb[0]) * ax[0] + (c[1] - pb[1]) * ax[1]) / l2;
      o.span = Math.sqrt(l2) / 2;
    }
    //
    o.reach = {};
    o.near = {};
    for (const id of ['A', 'B']) {
      const j = crew.joints(t, id);
      if (!j?.chest) continue;
      const hs = [j.handL, j.handR].filter(Boolean).sort((x, y) => len(sub(x, bp)) - len(sub(y, bp)));
      if (!hs[0]) continue;
      o.near[id] = len(sub(hs[0], bp));
      const h = pr(hs[0]),
        ch = pr(j.chest);
      o.reach[id] = h && ch ? Math.hypot(h[0] - ch[0], h[1] - ch[1]) * ch[3] * ty : 0;
    }
    out.bag = o;
  }
  return out;
}
/*                                                */
export function shipInFrame(cam0) {
  const cam = { ...cam0, fov: cam0.fovY ?? cam0.fov };
  let n = 0;
  for (let x = L.ship.x0 + 1; x < L.ship.x1; x += 1) {
    const q = box(cam, [[x, 0, 0]]);
    if (q && Math.abs(q.b[0]) < 1 && Math.abs(q.b[1]) < 1) n++;
  }
  return n;
}
