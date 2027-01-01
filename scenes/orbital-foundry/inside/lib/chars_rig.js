//

const D2R = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0];
};
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const anyPerp = (d) => norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

export function qmul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
const qnorm = (q) => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
export const qaxis = (ax, ang) => {
  const s = Math.sin(ang / 2);
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)];
};
export const qrot = (q, v) => {
  const t = mul(cross(q, v), 2);
  return add(add(v, mul(t, q[3])), cross(q, t));
};
export function qbetween(a, b) {
  a = norm(a);
  b = norm(b);
  const d = dot(a, b);
  if (d < -0.999999) {
    const p = anyPerp(a);
    return [p[0], p[1], p[2], 0];
  }
  const c = cross(a, b);
  return qnorm([c[0], c[1], c[2], 1 + d]);
}
//
export function qeuler(e) {
  return qmul(
    qaxis([0, 0, 1], (e[2] || 0) * D2R),
    qmul(qaxis([0, 1, 0], (e[1] || 0) * D2R), qaxis([1, 0, 0], (e[0] || 0) * D2R)),
  );
}
export function slerp(a, ai, b, bi, t, out, oi) {
  let bx = b[bi],
    by = b[bi + 1],
    bz = b[bi + 2],
    bw = b[bi + 3];
  const ax = a[ai],
    ay = a[ai + 1],
    az = a[ai + 2],
    aw = a[ai + 3];
  let d = ax * bx + ay * by + az * bz + aw * bw;
  if (d < 0) {
    d = -d;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  let s0 = 1 - t,
    s1 = t;
  if (d < 0.9995) {
    const th = Math.acos(d),
      inv = 1 / Math.sin(th);
    s0 = Math.sin(s0 * th) * inv;
    s1 = Math.sin(s1 * th) * inv;
  }
  const x = ax * s0 + bx * s1,
    y = ay * s0 + by * s1,
    z = az * s0 + bz * s1,
    w = aw * s0 + bw * s1;
  const l = 1 / (Math.hypot(x, y, z, w) || 1);
  out[oi] = x * l;
  out[oi + 1] = y * l;
  out[oi + 2] = z * l;
  out[oi + 3] = w * l;
  return out;
}
const qs = (a, b, t) => Array.from(slerp(a, 0, b, 0, t, [0, 0, 0, 1], 0));

function writeMat(m, o, q, p) {
  const [x, y, z, w] = q;
  m[o] = 1 - 2 * (y * y + z * z);
  m[o + 1] = 2 * (x * y + z * w);
  m[o + 2] = 2 * (x * z - y * w);
  m[o + 3] = 0;
  m[o + 4] = 2 * (x * y - z * w);
  m[o + 5] = 1 - 2 * (x * x + z * z);
  m[o + 6] = 2 * (y * z + x * w);
  m[o + 7] = 0;
  m[o + 8] = 2 * (x * z + y * w);
  m[o + 9] = 2 * (y * z - x * w);
  m[o + 10] = 1 - 2 * (x * x + y * y);
  m[o + 11] = 0;
  m[o + 12] = p[0];
  m[o + 13] = p[1];
  m[o + 14] = p[2];
  m[o + 15] = 1;
  return m;
}
const isArr = (a) => a && typeof a.length === 'number';

export function createRig(bones) {
  if (bones?.bones) bones = bones.bones;
  if (bones.some((b) => Array.isArray(b) || typeof b.parent === 'string')) {
    const L = bones.map((b) => (Array.isArray(b) ? { name: b[0], parent: b[1], at: b[2] } : b));
    bones = L.map((b) =>
      typeof b.parent === 'string' ? { ...b, parent: L.findIndex((q) => q.name === b.parent) } : b,
    );
  }
  const n = bones.length,
    names = new Map(bones.map((b, i) => [b.name, i]));
  const par = bones.map((b, i) => {
    const p = b.parent ?? -1;
    if (p >= i) throw new Error(`bone ${b.name}: parent must come first`);
    return p;
  });
  const rest = bones.map((b, i) => (par[i] < 0 ? Array.from(b.at) : sub(b.at, bones[par[i]].at)));
  const index = (name) => (typeof name === 'number' ? name : names.has(name) ? names.get(name) : -1);
  const need = (b) => {
    const i = index(b);
    if (!(i >= 0 && i < n)) throw new Error(`unknown bone ${b}`);
    return i;
  };
  //
  function pose(src) {
    const rot = new Float32Array(4 * n),
      offset = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) rot[4 * i + 3] = 1;
    const out = { rot, offset, shapes: {} };
    if (!src) return out;
    if (isArr(src.rot)) rot.set(src.rot);
    else if (src.rot)
      for (const k in src.rot) {
        const i = index(k);
        if (i >= 0) rot.set(src.rot[k], 4 * i);
      }
    if (isArr(src.offset)) offset.set(src.offset);
    else if (src.offset)
      for (const k in src.offset) {
        const i = index(k);
        if (i >= 0) offset.set(src.offset[k], 3 * i);
      }
    if (src.shapes) out.shapes = isArr(src.shapes) ? Float32Array.from(src.shapes) : { ...src.shapes };
    return out;
  }
  const concrete = (p) => {
    if (!isArr(p.rot) || !isArr(p.offset)) {
      const c = pose(p);
      p.rot = c.rot;
      p.offset = c.offset;
    }
    return p;
  };
  function solve(p) {
    if (!isArr(p.rot) || (p.offset && !isArr(p.offset))) p = pose(p);
    const Q = new Array(n),
      P = new Array(n),
      r = p.rot,
      o = p.offset;
    for (let i = 0; i < n; i++) {
      const q = qnorm([r[4 * i], r[4 * i + 1], r[4 * i + 2], r[4 * i + 3]]);
      const t = o ? [rest[i][0] + o[3 * i], rest[i][1] + o[3 * i + 1], rest[i][2] + o[3 * i + 2]] : rest[i];
      const j = par[i];
      if (j < 0) {
        Q[i] = q;
        P[i] = t;
      } else {
        Q[i] = qmul(Q[j], q);
        P[i] = add(P[j], qrot(Q[j], t));
      }
    }
    return { Q, P };
  }
  function forward(p, out = new Float32Array(16 * n)) {
    const { Q, P } = solve(p);
    for (let i = 0; i < n; i++) writeMat(out, 16 * i, Q[i], sub(P[i], qrot(Q[i], bones[i].at)));
    return out;
  }
  function world(p, bone) {
    const i = need(bone),
      { Q, P } = solve(p);
    return writeMat(new Float32Array(16), 0, Q[i], P[i]);
  }
  function setWorldRot(p, s, i, q) {
    const j = par[i];
    p.rot.set(qnorm(j < 0 ? q : qmul(qinv(s.Q[j]), q)), 4 * i);
  }
  //
  function reach(p, chain, target, pole) {
    concrete(p);
    const [a, b, c] = chain.map(need);
    let s = solve(p);
    const A = s.P[a],
      B = s.P[b],
      C = s.P[c];
    const la = len(sub(B, A)),
      lb = len(sub(C, B));
    if (la < 1e-9 || lb < 1e-9) return p;
    let dir = sub(target, A);
    const dist = len(dir);
    dir = dist > 1e-9 ? mul(dir, 1 / dist) : norm(sub(C, A));
    const eps = 1e-6 * (la + lb);
    const d = clamp(dist, Math.abs(la - lb) + eps, la + lb - eps);
    const flat = (v) => sub(v, mul(dir, dot(v, dir)));
    let side = flat(pole ? sub(pole, A) : sub(B, A));
    if (len(side) < 1e-6) side = flat(sub(B, A));
    side = len(side) < 1e-6 ? anyPerp(dir) : norm(side);
    const x = (la * la + d * d - lb * lb) / (2 * d),
      h = Math.sqrt(Math.max(0, la * la - x * x));
    const B2 = add(A, add(mul(dir, x), mul(side, h))),
      C2 = add(A, mul(dir, d));
    setWorldRot(p, s, a, qmul(qbetween(sub(B, A), sub(B2, A)), s.Q[a]));
    s = solve(p);
    setWorldRot(p, s, b, qmul(qbetween(sub(s.P[c], s.P[b]), sub(C2, s.P[b])), s.Q[b]));
    return p;
  }
  //
  function lookAt(p, bone, target, opts = {}) {
    concrete(p);
    const { weight = 1, axis = [0, 0, 1], limit = 180 } = typeof opts === 'number' ? { weight: opts } : opts;
    const i = need(bone),
      s = solve(p),
      to = sub(target, s.P[i]);
    if (len(to) < 1e-9) return p;
    let delta = qbetween(qrot(s.Q[i], axis), to);
    const ang = 2 * Math.acos(clamp(Math.abs(delta[3]), 0, 1));
    let f = clamp(weight, 0, 1);
    if (ang * f > limit * D2R) f = (limit * D2R) / ang;
    if (f < 1) delta = qs([0, 0, 0, 1], delta, f);
    setWorldRot(p, s, i, qmul(delta, s.Q[i]));
    return p;
  }
  const set = (p, bone, deg) => {
    concrete(p).rot.set(deg.length === 4 ? deg : qeuler(deg), 4 * need(bone));
    return p;
  };
  return { bones, count: n, index, pose, forward, world, reach, lookAt, set };
}

function sampler(fn, duration, loop) {
  fn.sample = fn;
  fn.duration = duration;
  fn.loop = !!loop;
  return fn;
}
const wrap = (t, dur, loop) => (!dur ? 0 : loop ? ((t % dur) + dur) % dur : clamp(t, 0, dur));

//
export function clip({ fps = 30, frames, rot, offset, shapes, loop = true }) {
  frames = Math.max(1, frames ?? 1);
  const rs = rot ? rot.length / frames : 0,
    os = offset ? offset.length / frames : 0;
  const ss = isArr(shapes) ? shapes.length / frames : 0;
  const duration = (loop ? frames : Math.max(0, frames - 1)) / fps;
  const lerpInto = (src, stride, i, j, f) => {
    const o = new Float32Array(stride);
    for (let k = 0; k < stride; k++) o[k] = src[i * stride + k] * (1 - f) + src[j * stride + k] * f;
    return o;
  };
  return sampler(
    (t) => {
      const x = wrap(t, duration, loop) * fps;
      const i = Math.min(Math.floor(x), frames - 1),
        f = x - i;
      const j = i + 1 < frames ? i + 1 : loop ? 0 : i;
      const out = {
        rot: new Float32Array(rs),
        offset: os ? lerpInto(offset, os, i, j, f) : new Float32Array((rs / 4) * 3),
      };
      for (let k = 0; k < rs; k += 4) slerp(rot, i * rs + k, rot, j * rs + k, f, out.rot, k);
      if (ss) out.shapes = lerpInto(shapes, ss, i, j, f);
      else {
        out.shapes = {};
        if (shapes) for (const k in shapes) out.shapes[k] = shapes[k][i] * (1 - f) + shapes[k][j] * f;
      }
      return out;
    },
    duration,
    loop,
  );
}

//
//
export function keys(list, rigOrBones, { loop = false, ease = true } = {}) {
  if (rigOrBones && !rigOrBones.pose && !Array.isArray(rigOrBones)) {
    ({ loop = false, ease = true } = rigOrBones);
    rigOrBones = null;
  }
  const rig = Array.isArray(rigOrBones) ? createRig(rigOrBones) : rigOrBones;
  const ks = [...list].sort((a, b) => a.t - b.t);
  const R = {},
    O = {},
    S = {};
  for (const k of ks) {
    for (const b in k.bones || {})
      (R[b] ||= []).push([k.t, k.bones[b].length === 4 ? Array.from(k.bones[b]) : qeuler(k.bones[b])]);
    for (const b in k.offset || {}) (O[b] ||= []).push([k.t, Array.from(k.offset[b])]);
    for (const b in k.shapes || {}) (S[b] ||= []).push([k.t, k.shapes[b]]);
  }
  const duration = ks.length ? ks[ks.length - 1].t : 0;
  const at = (tr, t, mix) => {
    if (t <= tr[0][0]) return tr[0][1];
    for (let i = 1; i < tr.length; i++) {
      if (t <= tr[i][0]) {
        let f = (t - tr[i - 1][0]) / (tr[i][0] - tr[i - 1][0] || 1);
        if (ease) f = f * f * (3 - 2 * f);
        return mix(tr[i - 1][1], tr[i][1], f);
      }
    }
    return tr[tr.length - 1][1];
  };
  return sampler(
    (t) => {
      t = wrap(t, duration, loop);
      const out = { rot: {}, offset: {}, shapes: {} };
      for (const b in R) out.rot[b] = at(R[b], t, qs);
      for (const b in O) out.offset[b] = at(O[b], t, (a, c, f) => a.map((v, i) => v + (c[i] - v) * f));
      for (const b in S) out.shapes[b] = at(S[b], t, (a, c, f) => a + (c - a) * f);
      return rig ? rig.pose(out) : out;
    },
    duration,
    loop,
  );
}

//
//
export function autoWeights(positions, bones, { segments, k = 4, falloff = 4 } = {}) {
  k = clamp(k | 0, 1, 4);
  const names = new Map(bones.map((b, i) => [b.name, i]));
  const bi = (b) => (typeof b === 'number' ? b : names.get(b));
  const pt = (v) => (typeof v === 'number' || typeof v === 'string' ? bones[bi(v)].at : v);
  const segs = [];
  if (segments && segments.length) {
    for (const s of segments) {
      if (Array.isArray(s))
        segs.push(s.length === 2 ? [bi(s[0]), bones[bi(s[0])].at, pt(s[1])] : [bi(s[0]), pt(s[1]), pt(s[2])]);
      else {
        const b = bi(s.bone);
        segs.push([b, s.from ? pt(s.from) : bones[b].at, pt(s.to ?? s.end ?? bones[b].at)]);
      }
    }
  } else {
    const kids = bones.map(() => []);
    bones.forEach((b, i) => {
      if (b.parent >= 0) kids[b.parent].push(i);
    });
    bones.forEach((b, i) => {
      const real = kids[i].filter((c) => len(sub(bones[c].at, b.at)) > 1e-6);
      //
      if (b.parent < 0 && kids[i].length === 1 && bones.length > 2 && /root|origin|world/i.test(b.name)) return;
      for (const c of real) segs.push([i, b.at, bones[c].at]);
      if (!real.length) {
        const d = b.parent >= 0 ? sub(b.at, bones[b.parent].at) : [0, 0, 0];
        segs.push([i, b.at, add(b.at, mul(d, 0.5))]);
      }
    });
  }
  const S = segs.map(([b, a, c]) => {
    const d = sub(c, a);
    return [b, a[0], a[1], a[2], d[0], d[1], d[2], 1 / (dot(d, d) || 1)];
  });
  const nv = positions.length / 3,
    joints = new Uint16Array(4 * nv),
    weights = new Float32Array(4 * nv);
  const best = new Float64Array(bones.length),
    used = [...new Set(S.map((s) => s[0]))];
  const top = new Int32Array(4),
    td = new Float64Array(4);
  for (let v = 0; v < nv; v++) {
    const x = positions[3 * v],
      y = positions[3 * v + 1],
      z = positions[3 * v + 2];
    best.fill(Infinity);
    for (const s of S) {
      const px = x - s[1],
        py = y - s[2],
        pz = z - s[3];
      const t = clamp((px * s[4] + py * s[5] + pz * s[6]) * s[7], 0, 1);
      const ex = px - s[4] * t,
        ey = py - s[5] * t,
        ez = pz - s[6] * t,
        d = ex * ex + ey * ey + ez * ez;
      if (d < best[s[0]]) best[s[0]] = d;
    }
    td.fill(Infinity);
    top.fill(-1);
    for (const b of used) {
      const d = best[b];
      if (d >= td[k - 1]) continue;
      let i = k - 1;
      while (i > 0 && d < td[i - 1]) {
        td[i] = td[i - 1];
        top[i] = top[i - 1];
        i--;
      }
      td[i] = d;
      top[i] = b;
    }
    let sum = 0;
    for (let i = 0; i < k && top[i] >= 0; i++) {
      const w = Math.pow((td[0] + 1e-4) / (td[i] + 1e-4), falloff / 2);
      joints[4 * v + i] = top[i];
      weights[4 * v + i] = w;
      sum += w;
    }
    for (let i = 0; i < 4; i++) weights[4 * v + i] /= sum;
  }
  return { joints, weights };
}

//
export function smoothNormals(positions, indices, weld = true) {
  const nv = positions.length / 3,
    id = new Int32Array(nv);
  if (weld) {
    const map = new Map();
    for (let v = 0; v < nv; v++) {
      const key =
        Math.round(positions[3 * v] * 1e5) +
        ',' +
        Math.round(positions[3 * v + 1] * 1e5) +
        ',' +
        Math.round(positions[3 * v + 2] * 1e5);
      const f = map.get(key);
      if (f === undefined) {
        map.set(key, v);
        id[v] = v;
      } else id[v] = f;
    }
  } else for (let v = 0; v < nv; v++) id[v] = v;
  const acc = new Float32Array(3 * nv),
    P = positions;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i],
      b = 3 * indices[i + 1],
      c = 3 * indices[i + 2];
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    for (let j = 0; j < 3; j++) {
      const o = 3 * id[indices[i + j]];
      acc[o] += nx;
      acc[o + 1] += ny;
      acc[o + 2] += nz;
    }
  }
  const out = new Float32Array(3 * nv);
  for (let v = 0; v < nv; v++) {
    const o = 3 * id[v],
      l = Math.hypot(acc[o], acc[o + 1], acc[o + 2]);
    if (l > 0) {
      out[3 * v] = acc[o] / l;
      out[3 * v + 1] = acc[o + 1] / l;
      out[3 * v + 2] = acc[o + 2] / l;
    } else out[3 * v + 1] = 1;
  }
  return out;
}

//
export function skinCPU(c, skin, shapes) {
  const nv = c.positions.length / 3,
    P = Float32Array.from(c.positions),
    out = new Float32Array(3 * nv);
  (c.shapes || []).forEach((s, i) => {
    const w = shapes ? (isArr(shapes) ? shapes[i] : shapes[s.name]) || 0 : 0;
    if (w) for (let j = 0; j < P.length; j++) P[j] += s.positions[j] * w;
  });
  for (let v = 0; v < nv; v++) {
    const x = P[3 * v],
      y = P[3 * v + 1],
      z = P[3 * v + 2];
    for (let k = 0; k < 4; k++) {
      const w = c.weights[4 * v + k];
      if (!w) continue;
      const m = 16 * c.joints[4 * v + k];
      out[3 * v] += w * (skin[m] * x + skin[m + 4] * y + skin[m + 8] * z + skin[m + 12]);
      out[3 * v + 1] += w * (skin[m + 1] * x + skin[m + 5] * y + skin[m + 9] * z + skin[m + 13]);
      out[3 * v + 2] += w * (skin[m + 2] * x + skin[m + 6] * y + skin[m + 10] * z + skin[m + 14]);
    }
  }
  return out;
}

//
const TYPES = {
  Float32Array,
  Float64Array,
  Uint32Array,
  Int32Array,
  Uint16Array,
  Int16Array,
  Uint8Array,
  Int8Array,
  Uint8ClampedArray,
};
const align = (x) => (x + 7) & ~7;
export function packCharacter(c) {
  const blobs = [];
  let size = 0;
  const enc = (v) => {
    if (ArrayBuffer.isView(v)) {
      const ref = { $ta: v.constructor.name, o: size, n: v.length };
      blobs.push([size, new Uint8Array(v.buffer, v.byteOffset, v.byteLength)]);
      size = align(size + v.byteLength);
      return ref;
    }
    if (Array.isArray(v)) return v.map(enc);
    if (v && typeof v === 'object') {
      const o = {};
      for (const k in v) if (v[k] !== undefined) o[k] = enc(v[k]);
      return o;
    }
    return v;
  };
  const json = new TextEncoder().encode(JSON.stringify(enc(c)));
  const base = align(8 + json.length),
    out = new Uint8Array(base + size),
    dv = new DataView(out.buffer);
  out.set([82, 73, 71, 49]);
  dv.setUint32(4, json.length, true);
  out.set(json, 8);
  for (const [o, b] of blobs) out.set(b, base + o);
  return out;
}
export function unpackCharacter(bytes) {
  let u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8[0] !== 82 || u8[1] !== 73 || u8[2] !== 71 || u8[3] !== 49) throw new Error('not a packed character');
  if (u8.byteOffset % 8) u8 = new Uint8Array(u8);
  const jl = new DataView(u8.buffer, u8.byteOffset, u8.byteLength).getUint32(4, true),
    base = align(8 + jl);
  const dec = (v) => {
    if (Array.isArray(v)) return v.map(dec);
    if (v && typeof v === 'object') {
      if (v.$ta) return new TYPES[v.$ta](u8.buffer, u8.byteOffset + base + v.o, v.n);
      const o = {};
      for (const k in v) o[k] = dec(v[k]);
      return o;
    }
    return v;
  };
  return dec(JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + jl))));
}
