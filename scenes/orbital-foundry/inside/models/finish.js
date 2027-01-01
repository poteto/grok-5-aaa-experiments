//
import { add, sub, len, norm, cross, dot, madd, applyPoint, applyDir, clamp } from './core.js';
import { scaleSoft } from './soft.js';
import { attach, merge, matToQuat, moveShape, poseModel } from './util.js';

export const HULL_ZONES = [
  'none',
  'plain',
  'armour',
  'insulated',
  'service',
  'thermal',
  'refit',
  'cargo',
  'engine',
  'bare',
];
//
export function encodeZoneFlags(model) {
  for (const p of model.parts) {
    const z = HULL_ZONES.indexOf(p.zone || 'none');
    if (z > 0) p.flags = (p.flags & 15) | (z << 4) | 4;
  }
  return model;
}

const ctr = (b) => b.min.map((v, i) => (v + b.max[i]) / 2);
const dims = (b) => sub(b.max, b.min).sort((x, y) => y - x);
const hash = (n) => {
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
};
const strHash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h | 0;
};

//
//
function hullZone(p, L, big) {
  const n = (p.name || '').toLowerCase(),
    f = p.finish;
  if (!big || p.role || n.startsWith('bay.') || /^(radiator|solar|carbon|slag)/.test(f)) return null;
  const [a, b] = dims(p.bounds);
  if (a < 30 || b < 12 || /frame|rib|stringer|truss|girder|spar|strut|brace|pipe|cable|rail/.test(n)) return null;
  if (f.startsWith('mli')) return 'insulated';
  if (f === 'furnace-alloy') return 'engine';
  if (f.startsWith('paint')) return /shield|armou?r|cowl|whipple/.test(n) ? 'armour' : 'plain';
  return /brushed|steel|anodised|alloy/.test(f) ? 'bare' : null;
}

//
export function finishModel(m, { big = false, tints = null } = {}) {
  const L = Math.max(...sub(m.bounds.max, m.bounds.min));
  const ids = new Map();
  for (const p of m.parts) {
    const tn = tints && tints[p.finish];
    if (tn) p.tint = (p.tint || [1, 1, 1]).map((x, i) => x * tn[i]);
    if (!p.zone) {
      const z = hullZone(p, L, big);
      if (z) p.zone = z;
    }
    if (big && p.zone && p.layoutScale === undefined) p.layoutScale = 1.5;
    if (p.batch === undefined) {
      const c = ctr(p.bounds),
        cell = Math.max(L / 6, 0.5),
        k = `${p.group}|${p.finish}|${(p.name || '').replace(/[-_.]?[a-z0-9]?$/, '')}|${c.map((v) => Math.floor(v / cell)).join()}`;
      let id = ids.get(k);
      if (id === undefined) ids.set(k, (id = ids.size + 1));
      p.batch = id;
      //
      if (!p.role && dims(p.bounds)[0] < L * 0.08)
        p.age = clamp((p.age ?? 0.3) + (Math.floor(hash(strHash(k)) * 3) - 1) * 0.04, 0, 1);
    }
  }
  const meta = m.meta,
    S = Object.fromEntries(m.sockets.map((s) => [s.name, s]));
  //
  const norm1 = (seams) =>
    seams.map((s) => {
      const pts = s.points || s.seam || [s.a, s.b],
        k = S[s.socket] || {};
      return {
        group: s.group || k.group || 'root',
        ...s,
        a: pts[0],
        b: pts[pts.length - 1],
        points: pts,
        normal: s.normal || k.forward || [0, 1, 0],
      };
    });
  if (Array.isArray(meta.seams) && meta.seams.length) meta.seams = norm1(meta.seams);
  else {
    const w = m.sockets.filter((s) => s.kind === 'weld' && s.group === 'root');
    if (w.length && !S['torch'])
      meta.seams = w.map((s) => {
        const h = clamp(s.size || 1.5, 0.5, L * 0.2);
        const a = madd(s.position, s.up, -h),
          b = madd(s.position, s.up, h);
        return { socket: s.name, group: s.group, a, b, points: [a, b], normal: s.forward, derived: true };
      });
  }
  if (meta.stage && !meta.stage.kind && Array.isArray(meta.melts))
    meta.stage = { kind: 'melt', group: 'root', ...meta.stage };
  if (Array.isArray(meta.melts))
    meta.melts = meta.melts.map((q, i) => ({
      id: `${m.name}-melt-${i}`,
      type: 'melt',
      group: 'root',
      intensity: 1,
      kelvin: 1900,
      ...q,
      name: q.name || `${m.name}-melt-${i}`,
    }));
  const melt = [...new Set(m.parts.filter((p) => p.role === 'melt').map((p) => p.name))];
  if (melt.length) {
    meta.meltParts = melt;
    meta.meltPart ||= melt[0];
  }
  meta.arms = arms(m);
  if (!meta.arms.length) delete meta.arms;
  const spin = m.joints.find((j) => j.name === 'spin');
  if (spin) meta.spin = { joint: 'spin', center: spin.pivot, axis: spin.axis, omega: spinRate(m) };
  m.lights.forEach((l, i) => {
    l.id ||= `${m.name}-l${i}`;
    if (!l.kind)
      l.kind =
        (meta.melts || []).some((q) => nearSeg(l.position, q.a, q.b) < q.radius * 3 + 2) &&
        l.color[0] > l.color[2] * 1.5
          ? 'melt'
          : 'lamp';
  });
  return m;
}
const nearSeg = (p, a, b) => {
  const d = sub(b, a),
    t = clamp(dot(sub(p, a), d) / (dot(d, d) || 1), 0, 1);
  return len(sub(p, madd(a, d, t)));
};
function spinRate(m) {
  const v = (m.demo(10).spin ?? 0) / 10;
  return v || 0.07;
}

//
function arms(m) {
  const by = Object.fromEntries(m.joints.map((j) => [j.name, j])),
    out = [],
    seen = new Set();
  for (const s of m.sockets) {
    if (s.group === 'root' || !['hold', 'weld', 'dock'].includes(s.kind)) continue;
    const chain = [];
    for (let g = s.group; by[g]; g = by[g].parent) if (by[g].type !== 'look' && !by[g].follow) chain.unshift(g);
    if (chain.length < 2 || seen.has(chain.join())) continue;
    seen.add(chain.join());
    let r = len(sub(s.position, by[chain[chain.length - 1]].pivot));
    for (let i = 1; i < chain.length; i++) r += len(sub(by[chain[i]].pivot, by[chain[i - 1]].pivot));
    out.push({ effector: s.name, kind: s.kind, base: by[chain[0]].pivot, chain, reach: +r.toFixed(3) });
  }
  return out.sort((a, b) => b.chain.length - a.chain.length);
}

//
export function finishSection(m) {
  for (const p of m.parts)
    if (/livery/.test(p.name) && !p.role) {
      //
      p.finish = 'paint-white';
      p.finishId = 0;
      p.tint = [0.62, 0.17, 0.07];
      p.zone = 'plain';
    } //
  const S = Object.fromEntries(m.sockets.map((s) => [s.name, s])),
    o = S.origin,
    out = o.forward;
  o.approach = out.map((v) => -v);
  o.normal = cross(o.approach, o.up);
  if (!m.sockets.some((s) => s.kind === 'tether')) {
    const c = ctr(m.bounds),
      e = sub(m.bounds.max, m.bounds.min);
    let k = 0;
    if (e[2] > e[0]) k = 2;
    if (e[1] > e[k]) k = 1;
    const d = [0, 0, 0];
    d[k] = 1;
    const p = c.slice();
    p[k] = m.bounds.max[k];
    m.sockets.push({
      name: 'tow',
      kind: 'tether',
      group: 'root',
      position: p,
      forward: d,
      up: Math.abs(dot(d, out)) < 0.9 ? out : o.up,
      size: 0.4,
    });
  }
  if (!S.contact) {
    //
    const u = o.up,
      v = cross(out, u),
      P = m.mesh.positions,
      I = m.mesh.indices;
    let h = -1e9;
    const q = (i) => {
      const d = sub([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], o.position);
      return [dot(d, u), dot(d, v), dot(d, out)];
    };
    for (let i = 0; i < I.length; i += 3) {
      const a = q(I[i]),
        b = q(I[i + 1]),
        c = q(I[i + 2]),
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(det) < 1e-9) continue;
      const s1 = (-a[0] * (c[1] - a[1]) + a[1] * (c[0] - a[0])) / det,
        s2 = (-(b[0] - a[0]) * a[1] + (b[1] - a[1]) * a[0]) / det;
      if (s1 < -1e-4 || s2 < -1e-4 || s1 + s2 > 1.0001) continue;
      h = Math.max(h, a[2] + (b[2] - a[2]) * s1 + (c[2] - a[2]) * s2);
    }
    const gs = m.sockets.filter((s) => s.kind === 'grapple').map((s) => dot(sub(s.position, o.position), out)),
      g0 = gs.length ? gs.reduce((a, b) => a + b) / gs.length : 0;
    m.sockets.push({
      name: 'contact',
      kind: 'grapple',
      group: 'root',
      position: madd(o.position, out, h > -1e8 && h < g0 + 1 ? h : g0),
      forward: out,
      up: o.up,
      size: 0.6,
    });
  }
  for (const s of m.sockets)
    if (
      (s.kind === 'grapple' || s.kind === 'tether') &&
      s.name !== 'carry' &&
      !m.zones.some((z) => z.kind === 'handling' && len(sub(z.center, s.position)) < 1.5)
    )
      m.zones.push({ kind: 'handling', group: 'root', center: s.position, radius: 1.2, strength: 0.7 });
  const w = m.sockets.filter((s) => s.kind === 'weld');
  if (!m.meta.seams && w.length >= 3) {
    //
    const c = w.reduce((a, s) => add(a, s.position), [0, 0, 0]).map((v) => v / w.length),
      u = o.up,
      v = cross(out, u),
      ang = (s) => Math.atan2(dot(sub(s.position, c), v), dot(sub(s.position, c), u));
    const q = w.slice(0, 4).sort((a, b) => ang(a) - ang(b)),
      cn = (i) => sub(add(q[i % 4].position, q[(i + 1) % 4].position), c);
    if (q.length === 4)
      m.meta.seams = q.map((s, i) => ({ socket: s.name, group: 'root', points: [cn(i + 3), s.position, cn(i)] }));
  }
  return m;
}

export function finishVessel(m, sectionName, section) {
  const seat = m.sockets.find((s) => s.name === 'seat-a');
  if (!seat) return m;
  const X = attach(
      seat,
      section.sockets.find((s) => s.name === 'origin'),
    ),
    meta = m.meta;
  let own = meta.bayFrame
    ? meta.seams
    : (meta.seams || []).filter((s) => !s.derived && len(sub(ctr({ min: s.a, max: s.b }), seat.position)) < 16);
  if (!own.length && section.meta.seams) {
    own = section.meta.seams.map((s, i) => {
      const n = applyDir(X, s.normal),
        pts = s.points.map((p) => applyPoint(X, p)),
        name = `weld-seat-${i + 1}`;
      if (!m.sockets.some((q) => q.name === name))
        m.sockets.push({
          name,
          kind: 'weld',
          group: seat.group,
          position: ctr({ min: pts[0], max: pts[pts.length - 1] }),
          forward: n,
          up: norm(sub(pts[pts.length - 1], pts[0])),
          size: len(sub(pts[0], pts[pts.length - 1])) / 2,
        });
      return { socket: name, group: seat.group, a: pts[0], b: pts[pts.length - 1], points: pts, normal: n };
    });
    meta.seams = [...own, ...(meta.seams || [])];
  }
  const latches = m.joints.filter((j) => /^latch/.test(j.name));
  const open = {},
    shut = {};
  for (const j of latches) {
    const l = meta.latches?.[j.name];
    const far = Math.abs(j.limits[0]) > Math.abs(j.limits[1]) ? j.limits[0] : j.limits[1];
    const restOpen = meta.latchRest === 'open';
    open[j.name] = l?.open ?? (restOpen ? 0 : far);
    shut[j.name] = l?.shut ?? l?.closed ?? (restOpen ? far : 0);
  }
  //
  const ap = seat.forward.map((v) => -v);
  let up = seat.up;
  if (!meta.bayFrame) {
    up = sub(
      [0, 1, 0],
      ap.map((v) => v * ap[1]),
    );
    up = len(up) < 0.3 ? seat.up : norm(up);
  }
  seat.approach = ap;
  meta.seatApproach = ap; //
  meta.stage = { kind: 'grip', group: seat.group, position: seat.position, forward: ap, up };
  meta.seats = [
    {
      seat: 'seat-a',
      section: sectionName,
      group: seat.group,
      normal: seat.forward,
      approach: seat.forward.map((v) => -v),
      clearance: 40,
      seams: own.map((s) => s.socket),
      latches: { open, shut },
      ...(meta.carrierClear && {
        carrierClear: {
          min: add(seat.position, meta.carrierClear[0]),
          max: add(seat.position, meta.carrierClear[1]),
          craft: 'loader',
        },
      }),
    },
  ];
  delete meta.carrierClear; //
  return m;
}

//
export function scaleModel(m, k) {
  const V = (v) => v && v.map((x) => x * k),
    B = (b) => ({ min: V(b.min), max: V(b.max) }),
    M = m.mesh;
  m.mesh = {
    ...M,
    positions: M.positions.map((x) => x * k),
    uvs: M.uvs.map((x) => x * k),
    edges: M.edges.map((x) => (x >= 100 ? x : x * k)),
    ao: M.ao.slice(),
  };
  m.bounds = B(m.bounds);
  m.mass *= k ** 3;
  m.parts = m.parts.map((p) => ({ ...p, bounds: B(p.bounds), extent: V(p.extent), mass: (p.mass || 0) * k ** 3 }));
  const sl = new Set(m.joints.filter((j) => j.type === 'slider').map((j) => j.name)),
    sv = (vals) => Object.fromEntries(Object.entries(vals).map(([n, v]) => [n, sl.has(n) ? v * k : v]));
  m.joints = m.joints.map((j) => {
    const o = { ...j, pivot: V(j.pivot) };
    if (j.target) o.target = { ...j.target, point: V(j.target.point) };
    if (j.type === 'slider') {
      o.limits = V(j.limits);
      if (j.follow) o.follow = { ...j.follow, offset: (j.follow.offset || 0) * k };
    }
    return o;
  });
  if (sl.size) {
    const d = m.demo;
    m.demo = (t) => sv(d(t));
  }
  m.sockets = m.sockets.map((s) => ({ ...s, position: V(s.position), size: s.size * k }));
  m.zones = m.zones.map((z) => ({ ...z, center: V(z.center), radius: z.radius * k }));
  m.lights = m.lights.map((l) => ({
    ...l,
    position: V(l.position),
    color: V(l.color).map((c) => c * k),
    range: l.range * k,
    radius: (l.radius || 0.1) * k,
  }));
  m.views = m.views.map((v) => ({ ...v, position: V(v.position), target: V(v.target) }));
  m.bodies = m.bodies.map((b) => ({
    ...b,
    mass: b.mass * k ** 3,
    shapes: b.shapes.map((s) => ({
      ...s,
      ...(s.half && { half: V(s.half) }),
      ...(s.offset && { offset: V(s.offset) }),
      ...(s.points && { points: s.points.map(V) }),
      ...(s.radius !== undefined && { radius: s.radius * k }),
      ...(s.halfLength !== undefined && { halfLength: s.halfLength * k }),
    })),
  }));
  const walk = (o, key) =>
    Array.isArray(o)
      ? o.length === 3 && typeof o[0] === 'number' && /^(position|center|point|a|b|base|target)$/.test(key)
        ? V(o)
        : key === 'points'
          ? o.map(V)
          : o.map((x) => walk(x, key))
      : o && typeof o === 'object'
        ? Object.fromEntries(
            Object.entries(o).map(([n, v]) => [
              n,
              n === 'params'
                ? v
                : n === 'poses'
                  ? Object.fromEntries(Object.entries(v).map(([q, w]) => [q, sv(w)]))
                  : walk(v, n),
            ]),
          )
        : typeof o === 'number' && /^(radius|reach|workSurfaceY|clearance)$/.test(key)
          ? o * k
          : o;
  const sf = m.meta.soft;
  m.meta = { ...walk(m.meta), scale: k, ...(sf && { soft: scaleSoft(sf, k) }) };
  if (m.meta.bayFrame) m.meta.bayFrame = m.meta.bayFrame.map((v, i) => (i >= 12 && i < 15 ? v * k : v));
  return m;
}

//
//
export function frameMatrix(f) {
  const x = f.forward,
    y = f.up,
    z = cross(x, y);
  return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...f.position, 1]);
}
//
export function posed(model, pose, only = null) {
  const M = model.mesh,
    out = { ...model, mesh: { ...M, positions: M.positions.slice(), normals: M.normals.slice() } };
  const P = M.positions,
    N = M.normals,
    Q = out.mesh.positions,
    W = out.mesh.normals,
    G = model.parts.map((p) => pose[p.group] || pose.root);
  for (let v = 0; v < P.length / 3; v++) {
    const X = G[M.partIds[v]],
      i = v * 3;
    for (let r = 0; r < 3; r++) {
      Q[i + r] = X[r] * P[i] + X[4 + r] * P[i + 1] + X[8 + r] * P[i + 2] + X[12 + r];
      W[i + r] = X[r] * N[i] + X[4 + r] * N[i + 1] + X[8 + r] * N[i + 2];
    }
  }
  if (only) {
    const keep = model.parts.filter((p) => only.includes(p.group)),
      I = new Uint32Array(keep.reduce((s, p) => s + p.count, 0));
    let o = 0;
    out.parts = keep.map((p) => {
      I.set(M.indices.subarray(p.start, p.start + p.count), o);
      const q = { ...p, start: o };
      o += p.count;
      return q;
    });
    out.mesh.indices = I;
    out.triangles = o / 3;
  }
  return out;
}
export function setMass(m, mass, group = null) {
  const bs = m.bodies.filter((b) => !group || b.group === group),
    t = bs.reduce((s, b) => s + b.mass, 0) || 1,
    k = mass / t;
  m.bodies = m.bodies.map((b) => (bs.includes(b) ? { ...b, mass: b.mass * k } : b));
  m.parts.forEach((p) => {
    if (!group || p.group === group) p.mass = (p.mass || 0) * k;
  });
  m.mass = m.bodies.reduce((s, b) => s + b.mass, 0) || mass;
  return m;
}

//
export function graft(h, g, X, parent = 'root') {
  const T = (p) => applyPoint(X, p),
    D = (d) => d && applyDir(X, d),
    G = (n) => (n === 'root' ? parent : n);
  const merged = merge(h.name, [
    { model: { ...h, joints: [] }, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    { model: g, matrix: X },
  ]);
  const np = h.parts.length,
    q = matToQuat(X),
    qm = (p, r) => [
      p[3] * r[0] + p[0] * r[3] + p[1] * r[2] - p[2] * r[1],
      p[3] * r[1] - p[0] * r[2] + p[1] * r[3] + p[2] * r[0],
      p[3] * r[2] + p[0] * r[1] - p[1] * r[0] + p[2] * r[3],
      p[3] * r[3] - p[0] * r[0] - p[1] * r[1] - p[2] * r[2],
    ];
  const parts = merged.parts.map((p, i) =>
    i < np ? h.parts[i] : { ...p, group: G(g.parts[i - np].group), name: 'bay.' + p.name },
  );
  const shapes = (b) =>
    b.shapes.map((s) =>
      s.points
        ? { type: 'hull', points: s.points.map(T) }
        : { ...s, offset: T(s.offset || [0, 0, 0]), rotation: qm(q, s.rotation || [0, 0, 0, 1]) },
    );
  const bodies = h.bodies.map((b) => ({ ...b, shapes: b.shapes.slice() }));
  const joints = g.joints.map((j) => ({
    ...j,
    parent: G(j.parent),
    pivot: T(j.pivot),
    axis: D(j.axis),
    ...(j.dir && { dir: D(j.dir) }),
    ...(j.target && { target: { group: G(j.target.group), point: T(j.target.point) } }),
  }));
  for (const b of g.bodies) {
    if (b.group === 'root') {
      const r = bodies.find((x) => x.group === parent);
      if (r) {
        r.shapes.push(...shapes(b));
        r.mass += b.mass;
      }
    } else bodies.push({ ...b, shapes: shapes(b) });
  }
  return {
    ...h,
    mesh: merged.mesh,
    parts,
    triangles: merged.triangles,
    bounds: merged.bounds,
    mass: h.mass + g.mass,
    bodies,
    joints: [...h.joints, ...joints],
    sockets: [
      ...g.sockets.map((s) => ({
        ...s,
        group: G(s.group),
        position: T(s.position),
        forward: D(s.forward),
        up: D(s.up),
      })),
      ...h.sockets.filter((s) => !g.sockets.some((o) => o.name === s.name)),
    ],
    zones: [
      ...h.zones,
      ...g.zones.map((z) => ({ ...z, group: G(z.group), center: T(z.center), dir: z.dir ? D(z.dir) : z.dir })),
    ],
    lights: [...h.lights, ...g.lights.map((l) => ({ ...l, group: G(l.group), position: T(l.position) }))],
    meta: {
      ...h.meta,
      latches: g.meta.latches,
      seams: [
        ...(g.meta.seams || []).map((s) => ({
          ...s,
          points: (s.points || s.seam || [s.a, s.b]).map(T),
          normal: D(s.normal),
        })),
      ],
      bayFrame: Array.from(X),
    },
  };
}

//
//
export function placeOnStage(
  model,
  stage,
  { position = stage.position, quat = stage.quat || [0, 0, 0, 1], frame = model.meta.stage } = {},
) {
  const [x, y, z, w] = quat,
    R = [
      1 - 2 * (y * y + z * z),
      2 * (x * y + z * w),
      2 * (x * z - y * w),
      2 * (x * y - z * w),
      1 - 2 * (x * x + z * z),
      2 * (y * z + x * w),
      2 * (x * z + y * w),
      2 * (y * z - x * w),
      1 - 2 * (x * x + y * y),
    ];
  const f = frame.forward,
    u = frame.up,
    F = [f, u, cross(f, u)],
    M = new Float32Array(16);
  for (let c = 0; c < 3; c++)
    for (let r = 0; r < 3; r++) M[c * 4 + r] = R[r] * F[0][c] + R[3 + r] * F[1][c] + R[6 + r] * F[2][c];
  const o = applyDir(M, frame.position);
  for (let i = 0; i < 3; i++) M[12 + i] = position[i] - o[i];
  M[15] = 1;
  return M;
}

//
//
export function rebase(m, name) {
  const zero = m.meta.poses?.[name];
  if (!zero) return m;
  const z = (n) => zero[n] || 0,
    P = poseModel(m, zero),
    sh = (v) => Object.fromEntries(Object.entries(v).map(([n, x]) => [n, +(x - z(n)).toFixed(5)]));
  const b = posed(m, P),
    G = m.mesh.positions,
    N = m.mesh.normals;
  G.set(b.mesh.positions);
  N.set(b.mesh.normals);
  const all = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
  for (const p of m.parts) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = p.start; i < p.start + p.count; i++) {
      const v = m.mesh.indices[i] * 3;
      for (let r = 0; r < 3; r++) {
        const x = G[v + r];
        if (x < lo[r]) lo[r] = x;
        if (x > hi[r]) hi[r] = x;
      }
    }
    if (p.count) {
      p.bounds = { min: lo, max: hi };
      for (let r = 0; r < 3; r++) {
        all.min[r] = Math.min(all.min[r], lo[r]);
        all.max[r] = Math.max(all.max[r], hi[r]);
      }
    }
  }
  m.bounds = all;
  const X = (g) => P[g] || P.root;
  m.joints = m.joints.map((j) => ({
    ...j,
    pivot: applyPoint(X(j.name), j.pivot),
    axis: norm(applyDir(X(j.name), j.axis)),
    limits: j.limits.map((l) => +(l - z(j.name)).toFixed(5)),
  }));
  m.sockets = m.sockets.map((s) => ({
    ...s,
    position: applyPoint(X(s.group), s.position),
    forward: norm(applyDir(X(s.group), s.forward)),
    up: norm(applyDir(X(s.group), s.up)),
  }));
  m.zones = m.zones.map((q) => ({
    ...q,
    center: applyPoint(X(q.group), q.center),
    ...(q.dir && { dir: applyDir(X(q.group), q.dir) }),
  }));
  m.lights = m.lights.map((l) => ({ ...l, position: applyPoint(X(l.group), l.position) }));
  m.bodies = m.bodies.map((q) => ({
    ...q,
    shapes: X(q.group) === P.root ? q.shapes : q.shapes.map((s) => moveShape(s, X(q.group))),
  }));
  m.meta.poses = {
    ...Object.fromEntries(Object.entries(m.meta.poses).map(([n, v]) => [n, sh(v)])),
    reach: sh(Object.fromEntries(Object.keys(zero).map((n) => [n, 0]))),
  };
  m.meta.restPose = name;
  return m;
}

//
export function finishPusher(m, lift) {
  //
  if (lift)
    for (const p of m.parts) {
      const t = p.tint;
      if (!p.role && p.finish === 'paint-white' && t && t[0] < 0.45 && t[2] - t[0] > 0.12)
        p.tint = t.map((v, i) => +(v * lift[i]).toFixed(3));
    }
  m.sockets = m.sockets.filter((s) => s.kind !== 'hold' || s.name === 'bumper'); //
  const g = m.joints.find((j) => j.name === 'grip');
  if (!g || g.follow || m.joints.some((j) => j.name === 'latch-1')) return m;
  const far =
    m.meta.poses?.release?.grip || (Math.abs(g.limits[0]) > Math.abs(g.limits[1]) ? g.limits[0] : g.limits[1]);
  if (!far) return m;
  m.joints = [
    { name: 'latch-1', type: g.type, parent: 'root', pivot: g.pivot, axis: g.axis, limits: [0, Math.abs(far)] },
    ...m.joints.map((j) => (j === g ? { ...j, follow: { joint: 'latch-1', scale: Math.sign(far) } } : j)),
  ];
  m.meta.release = { joint: 'grip', alias: 'latch-1', closed: 0, open: far };
  return m;
}
