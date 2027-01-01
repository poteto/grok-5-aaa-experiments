import shots, { SHOTS, SUN, solve } from './shots.js';
import { shotKit, buildFlight } from '../engine/shots.js';
import EDITS from './edits/index.js';

const RAD = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function view(cam) {
  const f = norm(sub(cam.target, cam.position)),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f),
    t = Math.tan((cam.fovY * RAD) / 2),
    asp = 16 / 9;
  return {
    cam,
    f,
    r,
    u,
    t,
    project(p) {
      const d = sub(p, cam.position),
        z = dot(d, f);
      return [0.5 + (0.5 * dot(d, r)) / (z * t * asp), 0.5 - (0.5 * dot(d, u)) / (z * t), z];
    },
    ray(su, sv) {
      const a = (su * 2 - 1) * t * asp,
        b = (1 - sv * 2) * t;
      return norm([0, 1, 2].map((k) => f[k] + r[k] * a + u[k] * b));
    },
    at(su, sv, dist) {
      const a = (su * 2 - 1) * t * asp,
        b = (1 - sv * 2) * t;
      return [0, 1, 2].map((k) => cam.position[k] + (f[k] + r[k] * a + u[k] * b) * dist);
    },
  };
}

export function makeStage(L) {
  const k = shotKit(L),
    fl = buildFlight(shots(k), L);
  const S = {
    sun: {
      ...SUN,
      dir: [
        Math.sin(SUN.azimuth * RAD) * Math.cos(SUN.elevation * RAD),
        Math.sin(SUN.elevation * RAD),
        -Math.cos(SUN.azimuth * RAD) * Math.cos(SUN.elevation * RAD),
      ],
    },
    shots: {},
    list: [],
    all: [],
    zones: [],
    anchors: {},
    edits: {},
  };
  let ground = (x, z) => L.height(x, z);
  S.setGround = (fn) => {
    ground = fn;
  };
  S.ground = (x, z) => ground(x, z);
  for (const [i, q] of fl.shots.entries()) {
    const spec = SHOTS[i],
      { S: subj } = solve(L, spec),
      v = view(q.mid);
    let fx = subj[0] - q.mid.position[0],
      fz = subj[2] - q.mid.position[2];
    const l = Math.hypot(fx, fz);
    fx /= l;
    fz /= l;
    const o = {
      name: q.name,
      t0: q.t0,
      t1: q.t1,
      spec,
      subject: subj,
      dist: l,
      cam: q.mid,
      from: q.from,
      to: q.to,
      ...v,
      views: [view(q.from), v, view(q.to)],
      fwd: [fx, fz],
      right: [-fz, fx],
      xz: (fwd, side = 0) => [q.mid.position[0] + fx * fwd - fz * side, q.mid.position[2] + fz * fwd + fx * side],
      local: (x, z) => {
        const dx = x - q.mid.position[0],
          dz = z - q.mid.position[2];
        return [dx * fx + dz * fz, -dx * fz + dz * fx];
      },
      xzAt: (su, d) => {
        const r = v.ray(su, 0.5),
          h = Math.hypot(r[0], r[2]);
        return [q.mid.position[0] + (r[0] / h) * d, q.mid.position[2] + (r[2] / h) * d];
      },
      hit: (su, sv, max = 200) => {
        const r = v.ray(su, sv),
          P = q.mid.position;
        for (let s = 0.3; s < max; s += Math.max(0.05, s * 0.01)) {
          const x = P[0] + r[0] * s,
            y = P[1] + r[1] * s,
            z = P[2] + r[2] * s,
            g = Math.max(0, ground(x, z));
          if (y <= g) return [x, g, z];
        }
        return null;
      },
      sees: (p, rad = 0, max = 400) =>
        o.views.some((w) => {
          const [a, b, z] = w.project(p);
          if (z < -rad || z > max) return false;
          const m = rad / Math.max(z, 0.5) / (2 * w.t);
          return a > -m / 1.78 && a < 1 + m / 1.78 && b > -m && b < 1 + m;
        }),
      near: (x, z, reach = 45) => {
        const r = v.f,
          h = Math.hypot(r[0], r[2]),
          dx = x - q.mid.position[0],
          dz = z - q.mid.position[2],
          d = Math.hypot(dx, dz);
        if (d < 4) return 1;
        if (d > reach + 6) return 0;
        const c = (dx * r[0] + dz * r[2]) / (d * h),
          half = Math.atan(v.t * 1.78) + 0.15,
          a = Math.acos(Math.max(-1, Math.min(1, c)));
        const e = Math.max(d - reach, (a - half) * d);
        return Math.max(0, Math.min(1, 1 - e / 6));
      },
    };
    S.all.push(o);
    if (spec.added) {
      o.added = true;
      Object.defineProperty(S.shots, q.name, { value: o, enumerable: false });
    } else {
      S.shots[q.name] = o;
      S.list.push(o);
    }
  }
  S.near = (x, z, reach) => Math.max(...S.list.map((o) => o.near(x, z, reach)));
  S.sees = (p, rad, max) => S.list.some((o) => o.sees(p, rad, max));
  S.zone = (z) => {
    const soft = z.soft ?? 1;
    let w, box;
    if (z.fn) {
      w = z.fn;
      box = z.box;
    } else if (z.pts) {
      const R = z.r;
      box = [
        Math.min(...z.pts.map((p) => p[0])) - R - soft,
        Math.min(...z.pts.map((p) => p[1])) - R - soft,
        Math.max(...z.pts.map((p) => p[0])) + R + soft,
        Math.max(...z.pts.map((p) => p[1])) + R + soft,
      ];
      w = (x, zz) => {
        let d = 1e9;
        for (let i = 0; i + 1 < z.pts.length; i++) {
          const [ax, az] = z.pts[i],
            ex = z.pts[i + 1][0] - ax,
            ez = z.pts[i + 1][1] - az,
            t = Math.max(0, Math.min(1, ((x - ax) * ex + (zz - az) * ez) / (ex * ex + ez * ez || 1)));
          d = Math.min(d, Math.hypot(x - ax - ex * t, zz - az - ez * t));
        }
        return Math.max(0, Math.min(1, 1 - (d - R) / soft));
      };
    } else {
      const R = z.r,
        R2 = z.rz ?? R,
        c = Math.cos(z.rot || 0),
        s = Math.sin(z.rot || 0),
        M = Math.max(R, R2) + soft;
      box = [z.x - M, z.z - M, z.x + M, z.z + M];
      w = (x, zz) => {
        const dx = x - z.x,
          dz = zz - z.z,
          a = (c * dx - s * dz) / R,
          b = (s * dx + c * dz) / R2,
          d = (Math.hypot(a, b) - 1) * Math.min(R, R2);
        return Math.max(0, Math.min(1, 1 - d / soft));
      };
    }
    S.zones.push({ ...z, box, w });
    return z;
  };
  S.keep = (kind, x, z) => {
    let m = 1;
    for (const q of S.zones) {
      if (q[kind] === undefined || x < q.box[0] || z < q.box[1] || x > q.box[2] || z > q.box[3]) continue;
      const w = q.w(x, z);
      if (w > 0) m = Math.min(m, 1 + (q[kind] - 1) * w);
    }
    return m;
  };
  S.cap = (x, z) => {
    let m = 99;
    for (const q of S.zones) {
      if (q.cap === undefined || x < q.box[0] || z < q.box[1] || x > q.box[2] || z > q.box[3]) continue;
      const w = q.w(x, z);
      if (w > 0) m = Math.min(m, q.cap + (1 - w) * 3);
    }
    return m;
  };
  S.grassCap = (x, z) => {
    let m = 99;
    for (const q of S.zones) {
      if (q.grassCap === undefined || x < q.box[0] || z < q.box[1] || x > q.box[2] || z > q.box[3]) continue;
      const w = q.w(x, z);
      if (w > 0) m = Math.min(m, q.grassCap + (1 - w) * 1.2);
    }
    return m;
  };
  S.has = (kind) => S.zones.some((q) => q[kind] !== undefined);
  return S;
}

export function applyStage(src) {
  const L = {
    ...src,
    trees: src.trees.map((o) => ({ ...o })),
    shrubs: src.shrubs.map((o) => ({ ...o })),
    props: src.props.map((o) => ({ ...o })),
    buildings: src.buildings.map((o) => ({ ...o })),
    jetties: src.jetties.map((o) => ({ ...o })),
  };
  const views = {};
  for (const k in src.views) {
    const { sun, ...v } = src.views[k];
    views[k] = v;
  }
  L.views = views;
  const S = makeStage(L);
  const api = {
    L,
    S,
    ...Object.fromEntries(S.all.map((o) => [o.name, o])),
    remove: (...ids) => {
      for (const k of ['trees', 'shrubs', 'props']) L[k] = L[k].filter((o) => !ids.includes(o.id));
    },
    edit: (id, f) => {
      for (const k of ['trees', 'shrubs', 'props', 'buildings', 'jetties']) {
        const o = L[k].find((q) => q.id === id);
        if (o) {
          Object.assign(o, f);
          if (f.x !== undefined && f.y === undefined && k !== 'buildings') o.y = src.height(o.x, o.z);
          return o;
        }
      }
    },
    add: (k, o) => {
      const e = { y: src.height(o.x, o.z), ...o };
      L[k].push(e);
      return e;
    },
    zone: S.zone,
    lane: (name, { from = -1, to, r = 3, side = 0, ...rest } = {}) => {
      const o = S.shots[name];
      return S.zone({ pts: [o.xz(from, side), o.xz(to ?? o.dist, side)], r, ...rest });
    },
  };
  for (const [name, e] of Object.entries(EDITS)) {
    S.edits[name] = e;
    if (e.anchors) Object.assign(S.anchors, typeof e.anchors === 'function' ? e.anchors(api) : e.anchors);
  }
  for (const [name, e] of Object.entries(EDITS)) if (e.apply) e.apply(api);
  const base = src.clearance;
  S.baseClear = (x, z) => (base ? (base(x, z) ?? Infinity) : Infinity);
  globalThis.__vkStage = S;
  const clearance = (x, z) => {
    let m = base ? base(x, z) : Infinity;
    if (S.zones.length) {
      const c = S.cap(x, z);
      if (c < 50) m = Math.min(m, Math.max(0, ground0(x, z)) + c);
      if (S.keep('shrubs', x, z) < 0.5) m = Math.min(m, Math.max(0, ground0(x, z)) + 0.05);
    }
    return m;
  };
  const ground0 = (x, z) => S.ground(x, z);
  const out = {
    trees: L.trees,
    shrubs: L.shrubs,
    props: L.props,
    buildings: L.buildings,
    jetties: L.jetties,
    views,
    clearance,
    stage: S,
    ...(S.wind && { wind: S.wind }),
  };
  if (src.default && typeof src.default === 'object') out.default = { ...src.default, ...out };
  return out;
}
