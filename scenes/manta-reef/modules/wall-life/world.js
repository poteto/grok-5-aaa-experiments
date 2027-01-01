import { bodies as flown, timelineOf, EVENTS, mantaSkin, companionSkin } from '../physics/xtr-performed.js';
import * as FLIGHT from '../wild-chase/wild-chase-flight.js';
import * as G8 from '../reef/monument/great.js';
const { GREAT, LENGTH, faceAt, faceNear, envelope } = G8;
import { groundAt } from '../reef/monument/ground.js';
import { SEA } from '../reef/monument/sea.js';

export const TAU = Math.PI * 2,
  ASP = 16 / 9;
export const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const wrapA = (a) => a - TAU * Math.round(a / TAU);
export function rng(seed) {
  let s = Math.imul(seed + 11, 2654435761) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  f();
  f();
  f();
  return f;
}
export const gauss = (r) => cl((r() + r() + r() + r() - 2) * 1.73, -2.5, 2.5);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export const distIn = (a, b, R) => {
  const x = a[0] - b[0],
    y = a[1] - b[1],
    z = a[2] - b[2];
  return x * x + y * y + z * z > R * R * 1.0001 ? Infinity : Math.hypot(x, y, z);
};

export const bodyIn = (W, b, t, p, R) => {
  const D = W.bodies[b].D,
    i = cl(Math.round(t * W.HZ), 0, W.N - 1) * 9,
    x = p[0] - D[i],
    y = p[1] - D[i + 1],
    z = p[2] - D[i + 2];
  return x * x + y * y + z * z > R * R * 1.0001 ? Infinity : Math.hypot(x, y, z);
};

export function blur(A, w, passes = 2) {
  let a = Float64Array.from(A);
  const n = a.length;
  w = Math.round(w);
  if (w < 1) return a;
  for (let p = 0; p < passes; p++) {
    const o = new Float64Array(n),
      c = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) c[i + 1] = c[i] + a[i];
    for (let i = 0; i < n; i++) {
      const r = Math.min(w, i, n - 1 - i);
      o[i] = (c[i + r + 1] - c[i - r]) / (2 * r + 1);
    }
    a = o;
  }
  return a;
}
export function maxF(A, w) {
  const n = A.length,
    o = new Float64Array(n);
  w = Math.round(w);
  for (let i = 0; i < n; i++) {
    let m = A[i];
    for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (A[j] > m) m = A[j];
    o[i] = m;
  }
  return o;
}

const flownAll = (t) => flownBodies(t);
export function flownBodies(t) {
  const B = flown(t),
    n = FLIGHT.COUNT || 0;
  if (n > B.length && typeof FLIGHT.liveBody === 'function') {
    const o = B.slice();
    for (let k = B.length; k < n; k++) o.push(FLIGHT.liveBody(k, t));
    return o;
  }
  return B;
}
export { EVENTS, GREAT, LENGTH, faceAt, faceNear, SEA };

function line(id, at, nr, len, nominal) {
  const E0 = at(0),
    E1 = at(len);
  const along = (s, d) => {
    if (s >= 0 && s <= len) return at(s, d);
    const E = s < 0 ? E0 : E1,
      e = s < 0 ? s : s - len;
    return { ...E, x: E.x + E.tx * e + E.nx * d, z: E.z + E.tz * e + E.nz * d };
  };
  const near = (x, z) => {
    const q = nr(x, z);
    if (q.s <= 0 || q.s >= len) {
      const E = q.s <= 0 ? E0 : E1,
        px = x - E.x,
        pz = z - E.z;
      return { s: q.s + px * E.tx + pz * E.tz, d: px * E.nx + pz * E.nz };
    }
    return q;
  };
  return { id, along, near, len, nominal };
}
const WEST = line('west', faceAt, faceNear, LENGTH, false);
export const along = WEST.along,
  near = WEST.near;

export function viewFrom(c) {
  const d = [0, 1, 2].map((k) => c.target[k] - c.position[k]),
    l = Math.hypot(...d) || 1,
    f = d.map((v) => v / l);
  const hl = Math.hypot(f[0], f[2]) || 1,
    r = [-f[2] / hl, 0, f[0] / hl];
  return {
    p: Array.from(c.position),
    f,
    r,
    u: [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
    ty: Math.tan(((c.fovY || 52) * Math.PI) / 360),
  };
}

export const unproj = (v, sx, sy, d) =>
  [0, 1, 2].map((k) => v.p[k] + d * (v.f[k] + (v.r[k] * sx + v.u[k] * sy) * v.ty));
export function proj(v, x, y, z, o = [0, 0, 0]) {
  const ex = x - v.p[0],
    ey = y - v.p[1],
    ez = z - v.p[2],
    q = ex * v.f[0] + ey * v.f[1] + ez * v.f[2],
    k = 1 / (Math.max(q, 0.05) * v.ty);
  o[0] = (ex * v.r[0] + ey * v.r[1] + ez * v.r[2]) * k;
  o[1] = (ex * v.u[0] + ey * v.u[1] + ez * v.u[2]) * k;
  o[2] = q;
  return o;
}

const CACHE = new WeakMap();
export function world(ctx) {
  const sh = ctx.shared;
  if (CACHE.has(sh)) return CACHE.get(sh);
  const W = build(ctx);
  CACHE.set(sh, W);
  return W;
}

export function worldOf(ctx, cut, canopy) {
  const home = cut.timeline || {};
  const tl = { duration: cut.duration, camera: (t) => cut.camera(t), shots: cut.shots, stills: home.stills || [] };
  return build(ctx, { tl, bodies: (t) => cut.bodies(t), canopy });
}

function build(ctx, src = null) {
  const sh = ctx.shared,
    L = ctx.layout,
    mon = sh.monument;
  const tl = src ? src.tl : timelineOf(sh.timeline || ctx.timeline || undefined),
    T = tl.duration || L.DURATION || 36;
  const flownBodies = src ? src.bodies : flownAll;
  const rock = mon && mon.sdf ? (x, y, z) => mon.sdf(x, y, z) : (x, y, z) => Math.min(4, envelope(x, y, z));
  const blocked = mon && mon.blocked ? mon.blocked : () => false;
  const HZ = 10,
    N = Math.round(T * HZ) + 1,
    nb = flownBodies(0).length;
  const bodies = Array.from({ length: nb }, (_, b) => ({ b, span: 3.6, D: new Float32Array(N * 9) }));
  for (let i = 0; i < N; i++) {
    const B = flownBodies(Math.min(i / HZ, T - 0.02));
    for (let b = 0; b < nb; b++) {
      const q = B[b] || B[0],
        f = q.fwd || [0, 0, -1],
        u = q.up || [0, 1, 0];
      bodies[b].span = q.span || 3.6;
      bodies[b].D.set([q.pos[0], q.pos[1], q.pos[2], f[0], f[1], f[2], u[0], u[1], u[2]], i * 9);
    }
  }
  const body = (b, t) => {
    const D = bodies[b].D,
      i = cl(Math.round(t * HZ), 0, N - 1) * 9;
    return [D[i], D[i + 1], D[i + 2]];
  };
  const shots = (tl.shots || [{ id: 'all', start: 0, end: T }]).map((s, i) => {
    const st = (tl.stills || []).find((q) => q.name === s.id || (q.t >= s.start && q.t < s.end));
    return { i, id: s.id, t0: s.start, t1: s.end, still: st ? st.t : (s.start + s.end) / 2 };
  });
  const shotAt = (t) => shots.find((s) => t >= s.t0 && t < s.t1) || shots[shots.length - 1];
  const views = [];
  const mkView = (t) => {
    const v = viewFrom(tl.camera(cl(t, 0, T - 0.02)));
    v.t = t;
    v.shot = shotAt(t).i;
    v.m = [];
    for (let b = 0; b < nb; b++) {
      const D = bodies[b].D,
        i = cl(Math.round(t * HZ), 0, N - 1) * 9,
        R = bodies[b].span * 0.5;
      const c = proj(v, D[i], D[i + 1], D[i + 2]);
      if (c[2] < 1) continue;
      const fx = D[i + 3],
        fy = D[i + 4],
        fz = D[i + 5],
        ux = D[i + 6],
        uy = D[i + 7],
        uz = D[i + 8];
      const lx = uy * fz - uz * fy,
        ly = uz * fx - ux * fz,
        lz = ux * fy - uy * fx;
      let x0 = c[0],
        x1 = c[0],
        y0 = c[1],
        y1 = c[1];
      for (const [a, e, h] of [
        [1, 0, 0],
        [-1, 0, 0],
        [0.8, 0, 0.3],
        [-0.8, 0, 0.3],
        [0.8, 0, -0.3],
        [-0.8, 0, -0.3],
        [0, 0.6, 0],
        [0, -0.7, 0],
        [0, 0, 0.25],
        [0, 0, -0.25],
      ]) {
        const q = proj(
          v,
          D[i] + (lx * a + fx * e + ux * h) * R,
          D[i + 1] + (ly * a + fy * e + uy * h) * R,
          D[i + 2] + (lz * a + fz * e + uz * h) * R,
        );
        x0 = Math.min(x0, q[0]);
        x1 = Math.max(x1, q[0]);
        y0 = Math.min(y0, q[1]);
        y1 = Math.max(y1, q[1]);
      }
      if (Math.abs(c[0]) > ASP + 1 || Math.abs(c[1]) > 2) continue;
      if (b && blocked(v.p[0], v.p[1], v.p[2], D[i], D[i + 1], D[i + 2])) continue;
      v.m.push({ b, x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2, z: c[2] });
    }
    return v;
  };
  for (let i = 0; i < Math.round(T * 4); i++) views.push(mkView(i / 4 + 0.01));
  const view = (t) => views[cl(Math.floor(t * 4), 0, views.length - 1)];
  const G = sh.physics && sh.physics.ground;
  const floorRaw = (x, z) => {
    let h = groundAt(x, z);
    if (G && G.top) {
      const g = G.top(x, z);
      if (Number.isFinite(g) && g > -60 && g < 20) h = Math.max(h, g);
    }
    return h;
  };
  const FC = new Map();
  const floor = (x, z) => {
    const i = Math.round(x),
      j = Math.round(z),
      k = (i + 500) * 1000 + j + 500;
    let h = FC.get(k);
    if (h === undefined) {
      h = floorRaw(i, j);
      FC.set(k, h);
    }
    return h;
  };
  const DS = 1.5,
    DY = 1,
    Y0 = -14,
    NY = Math.max(8, Math.round(SEA - Y0)),
    IN = -10,
    OUT = 6;
  const survey = (Ln) => {
    const NS = Math.ceil(Ln.len / DS) + 1,
      F = new Float32Array(NS * NY);
    let hits = 0;
    for (let i = 0; i < NS; i++) {
      const q = Ln.along(i * DS, 0);
      for (let j = 0; j < NY; j++) {
        const y = Y0 + j * DY;
        let d = OUT,
          hit = IN;
        while (d > IN) {
          const e = rock(q.x + q.nx * d, y, q.z + q.nz * d);
          if (e < 0.15) {
            hit = d + Math.min(0, e);
            hits++;
            break;
          }
          d -= Math.max(0.4, e * 0.9);
        }
        F[i * NY + j] = hit;
      }
    }
    const built = hits > NS * 2;
    if (!built)
      for (let i = 0; i < NS; i++) {
        const top = Ln.along(i * DS, 0).top;
        for (let j = 0; j < NY; j++) F[i * NY + j] = Y0 + j * DY < top ? 0 : IN;
      }
    const face = (s, y) => {
      const a = cl(s / DS, 0, NS - 1.001),
        b = cl((y - Y0) / DY, 0, NY - 1.001),
        i = a | 0,
        j = b | 0,
        u = a - i,
        v = b - j,
        k = i * NY + j;
      return (F[k] * (1 - v) + F[k + 1] * v) * (1 - u) + (F[k + NY] * (1 - v) + F[k + NY + 1] * v) * u;
    };
    const faceBand = (s, y, h) => {
      let m = -99;
      for (let e = -h; e <= h + 1e-6; e += 1) m = Math.max(m, face(s, y + e));
      return m;
    };
    return { ...Ln, face, faceBand, built };
  };
  const walls = [survey(WEST)];
  if (G8.FLANK && G8.flankAt && G8.flankNear)
    walls.push(survey(line('east', G8.flankAt, G8.flankNear, G8.FLANK_LENGTH, true)));
  const { face, faceBand } = walls[0];
  const keep = (w, s, y, hh, hw, nominal = 3.5) => {
    const k = Math.max(nominal + hw * 0.5, w.faceBand(s, y, hh + 0.5) + hw + 1.0);
    return w.nominal ? k - 2 * Math.max(0, -s, s - w.len) : k;
  };
  const intrude = (x, y, z, hh, hw, nominal = 3.5, out = null) => {
    let worst = -1e9;
    if (out) out[0] = out[1] = 0;
    for (const w of walls) {
      const q = w.near(x, z),
        e = keep(w, q.s, y, hh, hw, nominal) - q.d;
      if (e > worst) worst = e;
      if (out && e > 0) {
        const F = w.along(q.s, 0);
        out[0] += F.nx * e;
        out[1] += F.nz * e;
      }
    }
    return worst;
  };
  const BC = new Map();
  const bed = (x, z) => {
    const i = Math.round(x / 1.5),
      j = Math.round(z / 1.5),
      k = (i + 500) * 1000 + j + 500;
    let h = BC.get(k);
    if (h === undefined) {
      h = -99;
      const px = i * 1.5,
        pz = j * 1.5;
      if (walls.every((w) => w.near(px, pz).d > 7)) {
        const lo = floor(px, pz);
        for (let y = SEA - 2; y > lo;) {
          const d = rock(px, y, pz);
          if (d < 0.3) {
            if (y > -10.5) h = y + 0.5;
            break;
          }
          y -= Math.max(0.7, d * 0.8);
        }
      }
      BC.set(k, h);
    }
    return h;
  };
  const bedNear = (x, z) => Math.max(bed(x, z), bed(x + 2, z), bed(x - 2, z), bed(x, z + 2), bed(x, z - 2));
  const top = (x, z) => {
    const C = src ? src.canopy : sh.xtrshoals && sh.xtrshoals.env && sh.xtrshoals.env.C;
    return C && x > C.x0 && z > C.z0 && x < C.x0 + C.nx * C.cell && z < C.z0 + C.nz * C.cell
      ? Math.max(floor(x, z), C.top(x, z))
      : floor(x, z);
  };
  const hidden = (c, x, y, z) => {
    if (blocked(c[0], c[1], c[2], x, y, z)) return true;
    for (let i = 2; i < 12; i++) {
      const u = i / 12;
      if (c[1] + (y - c[1]) * u < top(c[0] + (x - c[0]) * u, c[2] + (z - c[2]) * u) - 0.2) return true;
    }
    return false;
  };
  const open = (c, x, y, z) => {
    const dx = x - c[0],
      dy = y - c[1],
      dz = z - c[2],
      l = Math.hypot(dx, dy, dz) || 1;
    for (let e = 3; e <= 40; e += e < 15 ? 3 : 5) {
      const k = 1 + e / l,
        px = c[0] + dx * k,
        py = c[1] + dy * k,
        pz = c[2] + dz * k,
        o = ss(4, 40, e);
      if (py > SEA) return 1;
      if (rock(px, py, pz) < 0.5 || py < top(px, pz)) return o;
      if (walls[1] && !walls[1].built) {
        const q = walls[1].near(px, pz);
        if (q.d < 0 && walls[1].face(q.s, py) > -5) return o;
      }
    }
    return 1;
  };
  const ring = (x, y, z, t, r = 0) => {
    const D = bodies[0].D,
      i = cl(Math.round(t * HZ), 0, N - 1) * 9,
      dx = x - D[i],
      dy = y - D[i + 1],
      dz = z - D[i + 2];
    if (dx * dx + dz * dz > (17 + r) * (17 + r) * 1.0001) return 0;
    const d = Math.hypot(dx, dz);
    if (d > 17 + r) return 0;
    const v = view(t),
      cx = v.p[0] - D[i],
      cz = v.p[2] - D[i + 2],
      D0 = Math.hypot(cx, Math.hypot(cz, v.p[1] - D[i + 1])),
      R = cl(D0, 6, 12);
    const rad = ss(0.25 * R - r, 0.6 * R, d) * (1 - ss(1.2 * R, 1.2 * R + 3 + r, d));
    const hgt = ss(-6.5 - r, -4, dy) * (1 - ss(1.5, 4 + r, dy));
    const cs = (dx * cx + dz * cz) / (d * Math.hypot(cx, cz) || 1);
    return rad * hgt * mix(1, 0.35, ss(0.3, 0.8, cs)) * mix(1, 0.6, ss(-0.8, -1, cs));
  };
  return {
    bed,
    bedNear,
    ring,
    T,
    HZ,
    N,
    bodies,
    body,
    shots,
    shotAt,
    views,
    view,
    mkView,
    tl,
    rock,
    blocked,
    floor,
    top,
    face,
    faceBand,
    walls,
    keep,
    intrude,
    hidden,
    open,
    claimed: [],
  };
}

export function overManta(v, sx, sy, r, leadOnly = false) {
  let o = 0;
  for (const m of v.m) {
    if (leadOnly && m.b) continue;
    const dx = Math.max(0, Math.abs(sx - m.x) - m.rx),
      dy = Math.max(0, Math.abs(sy - m.y) - m.ry),
      d = Math.hypot(dx, dy);
    const k = cl(1 - d / Math.max(r, 0.02), 0, 1);
    o = Math.max(o, m.b ? 0.75 * k : k);
  }
  return o;
}
