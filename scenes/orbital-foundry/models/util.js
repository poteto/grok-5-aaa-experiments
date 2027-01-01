import * as __L1 from '../lib/l1snap.js';

import { poseModel, applyPoint, applyDir, FINISHES, sub, len, add, cross, dot, norm, madd, clamp } from './core.js';
export { poseModel, applyPoint, applyDir, FINISHES };
export const SOCKET_KINDS = {
  dock: 'Mating face of a docking port. forward points out of the port toward the partner. size = port radius.',
  grapple: 'Passive fixture that another machine grabs. forward points out of the fixture. size = fixture radius.',
  hold: 'Active gripping point of an end effector or clamp. Sits on the mating grapple when holding. size = grip radius.',
  seat: 'Where a carried section lands. Placing the section so its "origin" socket coincides with this one seats it.',
  origin: 'Reference frame of a carried section, coincident with the host "seat" socket when seated.',
  thruster: 'Nozzle exit centre. forward = exhaust direction. size = exit radius.',
  weld: 'A point to be welded, or a torch tip. On a torch forward points along the torch; on a seam forward is the outward surface normal and up runs along the seam.',
  work: 'Centre of a work area for crews and cameras. forward = outward access direction. size = radius.',
  melt: 'Centre of the molten metal volume. forward = transfer flow direction (or outward). size = free radius.',
  lamp: 'Lamp position. forward = beam direction. size = emitter radius.',
  mount: 'Structural attachment face. forward points out of the face. size = half width of the interface.',
  tether: 'Tow or tether hardpoint.',
};

export function socketPose(model, name, pose = poseModel(model)) {
  const s = model.sockets.find((s) => s.name === name);
  if (!s) return null;
  const M = pose[s.group] || pose.root;
  return { ...s, position: applyPoint(M, s.position), forward: applyDir(M, s.forward), up: applyDir(M, s.up) };
}
const basisOf = (s) => {
  const x = s.forward,
    y = s.up,
    z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return [x, y, z, s.position];
};

export function attach(aSocket, bSocket, opposed = false) {
  let [ax, ay, az, ap] = basisOf(aSocket);
  if (opposed) {
    ax = ax.map((v) => -v);
    az = az.map((v) => -v);
  }
  const [bx, by, bz, bp] = basisOf(bSocket),
    o = new Float32Array(16);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) o[c * 4 + r] = ax[r] * bx[c] + ay[r] * by[c] + az[r] * bz[c];
    o[12 + r] = ap[r] - (o[r] * bp[0] + o[4 + r] * bp[1] + o[8 + r] * bp[2]);
  }
  o[15] = 1;
  return o;
}

export function batch(model) {
  const map = new Map();
  for (const p of model.parts) {
    const k = p.group + '|' + p.finish + '|' + (p.role || '');
    let l = map.get(k);
    if (!l) map.set(k, (l = []));
    l.push(p);
  }
  const indices = new Uint32Array(model.mesh.indices.length),
    ranges = [];
  let o = 0;
  for (const ps of map.values()) {
    const start = o;
    for (const p of ps) {
      indices.set(model.mesh.indices.subarray(p.start, p.start + p.count), o);
      o += p.count;
    }
    ranges.push({
      group: ps[0].group,
      finish: ps[0].finish,
      finishId: ps[0].finishId,
      role: ps[0].role,
      start,
      count: o - start,
      parts: ps.map((p) => p.id),
    });
  }
  return { indices, ranges };
}

export function tangents(model) {
  const { positions: P, normals: N, uvs: U, indices: I } = model.mesh,
    n = P.length / 3,
    T = new Float32Array(n * 3),
    B = new Float32Array(n * 3),
    out = new Float32Array(n * 4),
    ids = [0, 0, 0];
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i],
      b = I[i + 1],
      c = I[i + 2];
    ids[0] = a;
    ids[1] = b;
    ids[2] = c;
    const s1 = U[b * 2] - U[a * 2],
      t1 = U[b * 2 + 1] - U[a * 2 + 1],
      s2 = U[c * 2] - U[a * 2],
      t2 = U[c * 2 + 1] - U[a * 2 + 1],
      d = s1 * t2 - s2 * t1;
    if (Math.abs(d) < 1e-12) continue;
    for (let k = 0; k < 3; k++) {
      const e1 = P[b * 3 + k] - P[a * 3 + k],
        e2 = P[c * 3 + k] - P[a * 3 + k],
        t = (t2 * e1 - t1 * e2) / d,
        w = (s1 * e2 - s2 * e1) / d;
      for (const q of ids) {
        T[q * 3 + k] += t;
        B[q * 3 + k] += w;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const x = N[i * 3],
      y = N[i * 3 + 1],
      z = N[i * 3 + 2];
    let tx = T[i * 3],
      ty = T[i * 3 + 1],
      tz = T[i * 3 + 2];
    const d = x * tx + y * ty + z * tz;
    tx -= x * d;
    ty -= y * d;
    tz -= z * d;
    let l = Math.hypot(tx, ty, tz);
    if (l < 1e-9) {
      if (Math.abs(y) > 0.9) {
        tx = 0;
        ty = z;
        tz = -y;
      } else {
        tx = z;
        ty = 0;
        tz = -x;
      }
      l = Math.hypot(tx, ty, tz) || 1;
    }
    tx /= l;
    ty /= l;
    tz /= l;
    const cx = y * tz - z * ty,
      cy = z * tx - x * tz,
      cz = x * ty - y * tx;
    out[i * 4] = tx;
    out[i * 4 + 1] = ty;
    out[i * 4 + 2] = tz;
    out[i * 4 + 3] = cx * B[i * 3] + cy * B[i * 3 + 1] + cz * B[i * 3 + 2] < 0 ? -1 : 1;
  }
  return out;
}

export function zoneAt(model, kind, p, group = 'root') {
  let s = 0;
  for (const z of model.zones) {
    if (z.kind !== kind || z.group !== group) continue;
    const d = sub(p, z.center),
      l = len(d);
    if (l >= z.radius) continue;
    let f = 1 - l / z.radius;
    f = f * f * (3 - 2 * f);
    if (
      z.dir &&
      l > 1e-6 &&
      Math.acos(Math.max(-1, Math.min(1, (d[0] * z.dir[0] + d[1] * z.dir[1] + d[2] * z.dir[2]) / l))) > z.cone
    )
      continue;
    s += f * z.strength;
  }
  return 1 - Math.exp(-1.5 * s);
}

export function bakeAO(model, G = 96, o = {}) {
  if (!__L1.active('bakeAO')) return bakeAO__0(model, G, o);
  const a = __L1.once('bakeAO', __L1.sig([model.mesh.positions, model.mesh.indices, G, o, model.parts.length]), () => {
    bakeAO__0(model, G, o);
    return model.mesh.ao;
  });
  if (a !== model.mesh.ao) model.mesh.ao.set(a);
  return model;
}
function bakeAO__0(model, G = 96, { floor = 0.3, reach = 0.18, together = false } = {}) {
  const { positions: P, normals: N, indices: I, ao, partIds } = model.mesh,
    D = [],
    K = 20;
  for (let i = 0; i < K; i++) {
    const z = 1 - (2 * (i + 0.5)) / K,
      r = Math.sqrt(1 - z * z),
      a = i * 2.39996;
    D.push(r * Math.cos(a), r * Math.sin(a), z);
  }
  const gi = new Map(),
    pg = model.parts.map((p) => {
      const g = together ? 'root' : p.group;
      if (!gi.has(g)) gi.set(g, gi.size);
      return gi.get(g);
    });
  const whole = Math.max(...sub(model.bounds.max, model.bounds.min));
  for (let g = 0; g < gi.size; g++) {
    const parts = model.parts.filter((_, i) => pg[i] === g && model.parts[i].role !== 'melt'),
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const p of parts)
      for (let k = p.start; k < p.start + p.count; k++) {
        const v = I[k] * 3;
        for (let r = 0; r < 3; r++) {
          const x = P[v + r];
          if (x < lo[r]) lo[r] = x;
          if (x > hi[r]) hi[r] = x;
        }
      }
    if (lo[0] > hi[0]) continue;
    const cs =
        Math.max((Math.max(...sub(hi, lo)) * 1.02) / (together || g === 0 ? G : Math.min(G, 48)), (whole / G) * 0.6) ||
        1,
      maxR = Math.max(4, Math.min(G * reach, (whole * reach) / cs));
    const [nx, ny, nz] = sub(hi, lo).map((v) => Math.ceil(v / cs) + 5),
      o = lo.map((v) => v - 2 * cs),
      occ = new Uint8Array(nx * ny * nz);
    for (const p of parts)
      for (let k = p.start; k < p.start + p.count; k += 3) {
        const a = I[k] * 3,
          b = I[k + 1] * 3,
          d = I[k + 2] * 3,
          ax = (P[a] - o[0]) / cs,
          ay = (P[a + 1] - o[1]) / cs,
          az = (P[a + 2] - o[2]) / cs;
        const ux = (P[b] - P[a]) / cs,
          uy = (P[b + 1] - P[a + 1]) / cs,
          uz = (P[b + 2] - P[a + 2]) / cs,
          vx = (P[d] - P[a]) / cs,
          vy = (P[d + 1] - P[a + 1]) / cs,
          vz = (P[d + 2] - P[a + 2]) / cs;
        const n = Math.min(
            G * 2,
            Math.ceil(
              Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) * 1.3,
            ) || 1,
          ),
          q = 1 / n;
        for (let i = 0; i <= n; i++)
          for (let j = 0; j <= n - i; j++)
            occ[
              (((az + (uz * i + vz * j) * q) | 0) * ny + ((ay + (uy * i + vy * j) * q) | 0)) * nx +
                ((ax + (ux * i + vx * j) * q) | 0)
            ] = 1;
      }
    const cache = new Map();
    for (let v = 0; v < ao.length; v++) {
      if (pg[partIds[v]] !== g) continue;
      const mx = N[v * 3],
        my = N[v * 3 + 1],
        mz = N[v * 3 + 2],
        qx = (P[v * 3] - o[0]) / cs + mx * 1.2,
        qy = (P[v * 3 + 1] - o[1]) / cs + my * 1.2,
        qz = (P[v * 3 + 2] - o[2]) / cs + mz * 1.2;
      if (qx < 1 || qy < 1 || qz < 1 || qx > nx - 1 || qy > ny - 1 || qz > nz - 1) {
        ao[v] = 1;
        continue;
      }
      const key =
        (((qz | 0) * ny + (qy | 0)) * nx + (qx | 0)) * 27 +
        (Math.round(mx * 1.2) + 1) * 9 +
        (Math.round(my * 1.2) + 1) * 3 +
        Math.round(mz * 1.2) +
        1;
      let val = cache.get(key);
      if (val === undefined) {
        let s = 0,
          w = 0;
        for (let d = 0; d < K * 3; d += 3) {
          const ct = D[d] * mx + D[d + 1] * my + D[d + 2] * mz;
          if (ct < 0.3) continue;
          w += ct;
          let h = 0;
          for (let m = 1.5; m < maxR; m += 0.8 + m * 0.25) {
            const a = (qx + D[d] * m) | 0,
              b = (qy + D[d + 1] * m) | 0,
              e = (qz + D[d + 2] * m) | 0;
            if (a < 1 || b < 1 || e < 1 || a >= nx - 1 || b >= ny - 1 || e >= nz - 1) break;
            if (occ[(e * ny + b) * nx + a]) {
              h = 1 - m / maxR;
              break;
            }
          }
          s += ct * (1 - h);
        }
        val = floor + (1 - floor) * (w ? s / w : 1);
        cache.set(key, val);
      }
      ao[v] = val;
    }
  }
  return model;
}

export function toPhysics(model, { offset = [0, 0, 0], prefix = model.name + '.', fixedRoot = true } = {}) {
  const name = (g) => prefix + g,
    have = new Set(model.bodies.map((b) => b.group));
  const bodies = model.bodies
    .filter((b) => !model.joints.some((j) => j.name === b.group && j.type === 'look'))
    .map((b) => {
      const st = b.group === 'root' && fixedRoot;
      const d = {
        name: name(b.group),
        type: st ? 'static' : 'dynamic',
        position: offset.slice(),
        material: b.material,
        shapes: b.shapes,
      };
      if (!st) d.mass = Math.max(0.05, b.mass);
      return d;
    });
  const joints = model.joints
    .filter((j) => j.type !== 'look' && have.has(j.name) && have.has(j.parent))
    .map((j) => ({
      type: j.type,
      a: name(j.parent),
      b: name(j.name),
      anchor: j.pivot.map((v, i) => v + offset[i]),
      axis: j.axis,
      limits: j.limits,
    }));
  return { bodies, joints };
}

export function pickLod(model, distance, fovY, screenH = 1080) {
  const r = len(sub(model.bounds.max, model.bounds.min)) / 2,
    px = (r / Math.max(distance, 1e-3) / Math.tan((fovY * Math.PI) / 360)) * screenH;
  return px > 500 ? 0 : px > 140 ? 1 : 2;
}

const ARRAYS = ['positions', 'normals', 'uvs', 'edges', 'ao', 'partIds', 'indices'];
export function encode(model) {
  const { mesh, demo, ...rest } = model;
  const js = new TextEncoder().encode(
    JSON.stringify({ ...rest, vertexCount: mesh.positions.length / 3, indexCount: mesh.indices.length }),
  );
  let o = 16 + js.length + ((16 - (js.length % 16)) % 16);
  const out = new Uint8Array(o + ARRAYS.reduce((s, k) => s + mesh[k].byteLength, 0));
  out.set([79, 70, 77, 49]);
  new DataView(out.buffer).setUint32(4, js.length, true);
  out.fill(32, 16, o);
  out.set(js, 16);
  for (const k of ARRAYS) {
    out.set(new Uint8Array(mesh[k].buffer, mesh[k].byteOffset, mesh[k].byteLength), o);
    o += mesh[k].byteLength;
  }
  return out;
}
export async function decode(buf) {
  let u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8[0] === 0x1f && u8[1] === 0x8b)
    u8 = new Uint8Array(
      await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
  const ab = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength),
    jl = new DataView(ab).getUint32(4, true);
  const g = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 16, jl)));
  let o = 16 + jl + ((16 - (jl % 16)) % 16);
  const n = g.vertexCount;
  g.mesh = {};
  [3, 3, 2, 1, 1, 1, 0].forEach((k, i) => {
    const T = i >= 5 ? Uint32Array : Float32Array,
      c = i === 6 ? g.indexCount : n * k;
    g.mesh[ARRAYS[i]] = new T(ab, o, c);
    o += c * 4;
  });
  return g;
}

export function solveIK(
  model,
  name,
  target,
  { forward = null, start = {}, joints = null, iterations = 80, weight = 0.3 } = {},
) {
  const s = model.sockets.find((q) => q.name === name),
    by = Object.fromEntries(model.joints.map((j) => [j.name, j])),
    chain = [];
  for (let g = s.group; g !== 'root' && by[g]; g = by[g].parent) {
    const j = by[g];
    if (j.type !== 'look' && !j.follow && (!joints || joints.includes(g))) chain.unshift(j);
  }
  const vals = { ...start };
  for (const j of chain) vals[j.name] = clamp(vals[j.name] ?? 0, ...j.limits);
  const L = chain.length ? len(sub(s.position, chain[0].pivot)) || 1 : 1,
    w = weight * L,
    rows = forward ? 6 : 3,
    tf = forward && norm(forward);
  const sub_ = { joints: model.joints.filter((j) => j.type !== 'look') };
  let err = 0;
  for (let it = 0; it <= iterations; it++) {
    const P = poseModel(sub_, vals),
      G = P[s.group] || P.root,
      e = applyPoint(G, s.position),
      f = applyDir(G, s.forward),
      d = sub(target, e);
    err = len(d);
    const df = tf ? sub(tf, f).map((v) => v * w) : [];
    if (it === iterations || (err < L * 1e-4 && (!tf || len(df) < w * 2e-3))) break;
    const E = [...d, ...df].map((v) => v / L);
    const J = chain.map((j) => {
      const Pm = P[j.parent],
        ax = norm(applyDir(Pm, j.axis));
      if (j.type === 'slider') return [...ax, ...(tf ? [0, 0, 0] : [])].map((v) => v / L);
      return [...cross(ax, sub(e, applyPoint(Pm, j.pivot))), ...(tf ? cross(ax, f).map((v) => v * w) : [])].map(
        (v) => v / L,
      );
    });
    const A = [...Array(rows)].map((_, r) => [
      ...[...Array(rows)].map((_, c) => J.reduce((q, col) => q + col[r] * col[c], r === c ? 0.002 : 0)),
      E[r],
    ]);
    for (let c = 0; c < rows; c++) {
      for (let r = 0; r < rows; r++)
        if (r !== c) {
          const k = A[r][c] / A[c][c];
          for (let q = c; q <= rows; q++) A[r][q] -= k * A[c][q];
        }
      const pv = A[c][c];
      for (let q = c; q <= rows; q++) A[c][q] /= pv;
    }
    chain.forEach((j, i) => {
      const dq = J[i].reduce((q, v, r) => q + v * A[r][rows], 0),
        lim = j.type === 'slider' ? L * 0.1 : 0.2;
      vals[j.name] = clamp(vals[j.name] + clamp(dq, -lim, lim), ...j.limits);
    });
  }
  return { values: vals, error: err, chain: chain.map((j) => j.name) };
}

export function merge(name, items) {
  const out = {
    name,
    lod: items[0].model.lod,
    triangles: 0,
    mass: 0,
    parts: [],
    joints: [],
    sockets: [],
    zones: [],
    lights: [],
    bodies: [],
    views: [],
    meta: {},
  };
  const nv = items.reduce((s, i) => s + i.model.mesh.positions.length / 3, 0),
    ni = items.reduce((s, i) => s + i.model.mesh.indices.length, 0);
  const M = {
    positions: new Float32Array(nv * 3),
    normals: new Float32Array(nv * 3),
    uvs: new Float32Array(nv * 2),
    edges: new Float32Array(nv),
    ao: new Float32Array(nv),
    partIds: new Uint32Array(nv),
    indices: new Uint32Array(ni),
  };
  let v = 0,
    i0 = 0;
  const mn = [1e9, 1e9, 1e9],
    mx = [-1e9, -1e9, -1e9];
  items.forEach(({ model: m, matrix: X }, k) => {
    const s = m.mesh,
      n = s.positions.length / 3,
      p0 = out.parts.length,
      pre = k + '.';
    for (let i = 0; i < n; i++) {
      const a = [s.positions[i * 3], s.positions[i * 3 + 1], s.positions[i * 3 + 2]],
        b = [s.normals[i * 3], s.normals[i * 3 + 1], s.normals[i * 3 + 2]];
      for (let r = 0; r < 3; r++) {
        const w = X[r] * a[0] + X[4 + r] * a[1] + X[8 + r] * a[2] + X[12 + r];
        M.positions[(v + i) * 3 + r] = w;
        M.normals[(v + i) * 3 + r] = X[r] * b[0] + X[4 + r] * b[1] + X[8 + r] * b[2];
        if (w < mn[r]) mn[r] = w;
        if (w > mx[r]) mx[r] = w;
      }
      M.partIds[v + i] = s.partIds[i] + p0;
    }
    M.uvs.set(s.uvs, v * 2);
    M.edges.set(s.edges, v);
    M.ao.set(s.ao, v);
    for (let i = 0; i < s.indices.length; i++) M.indices[i0 + i] = s.indices[i] + v;
    const box = (b) => {
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let c = 0; c < 8; c++) {
        const w = applyPoint(
          X,
          [0, 1, 2].map((r) => ((c >> r) & 1 ? b.max[r] : b.min[r])),
        );
        for (let r = 0; r < 3; r++) {
          lo[r] = Math.min(lo[r], w[r]);
          hi[r] = Math.max(hi[r], w[r]);
        }
      }
      return { min: lo, max: hi };
    };
    for (const p of m.parts)
      out.parts.push({ ...p, id: p.id + p0, group: 'root', start: p.start + i0, bounds: box(p.bounds) });
    for (const q of m.sockets)
      out.sockets.push({
        ...q,
        name: pre + q.name,
        group: 'root',
        position: applyPoint(X, q.position),
        forward: applyDir(X, q.forward),
        up: applyDir(X, q.up),
      });
    for (const z of m.zones)
      out.zones.push({ ...z, group: 'root', center: applyPoint(X, z.center), dir: z.dir && applyDir(X, z.dir) });
    for (const l of m.lights) out.lights.push({ ...l, group: 'root', position: applyPoint(X, l.position) });
    out.mass += m.mass;
    v += n;
    i0 += s.indices.length;
  });
  out.bodies = [
    {
      group: 'root',
      mass: out.mass,
      material: items[0].model.bodies[0]?.material || 'assembly',
      shapes: items.flatMap((it) => it.model.bodies.flatMap((b) => b.shapes.map((s) => moveShape(s, it.matrix)))),
    },
  ];
  out.mesh = M;
  out.triangles = ni / 3;
  out.bounds = { min: mn, max: mx };
  return out;
}
export function matToQuat(X) {
  const [a, b, c, , d, e, f, , g, h, i] = X,
    t = a + e + i;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return [(f - h) / s, (g - c) / s, (b - d) / s, s / 4];
  }
  if (a > e && a > i) {
    const s = Math.sqrt(1 + a - e - i) * 2;
    return [s / 4, (d + b) / s, (g + c) / s, (f - h) / s];
  }
  if (e > i) {
    const s = Math.sqrt(1 + e - a - i) * 2;
    return [(d + b) / s, s / 4, (h + f) / s, (g - c) / s];
  }
  const s = Math.sqrt(1 + i - a - e) * 2;
  return [(g + c) / s, (h + f) / s, s / 4, (b - d) / s];
}
const qmul = (p, q) => [
  p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1],
  p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0],
  p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3],
  p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2],
];
export function moveShape(s, X) {
  const r = qmul(matToQuat(X), s.rotation || [0, 0, 0, 1]),
    o = applyPoint(X, s.offset || [0, 0, 0]);
  if (s.points) return { type: 'hull', points: s.points.map((p) => applyPoint(X, p)) };
  return { ...s, offset: o, rotation: r };
}
