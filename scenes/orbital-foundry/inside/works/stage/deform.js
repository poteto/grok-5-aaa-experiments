import * as A from '../../lib/api.js';
const f32 = (a) => (a instanceof Float32Array ? a : Float32Array.from(a.flat ? a.flat() : a));
const u32 = (a) => (a instanceof Uint32Array ? a : Uint32Array.from(a));
/*                         */
export function normals(P, I, N = new Float32Array(P.length)) {
  N.fill(0);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    N[a] += x;
    N[a + 1] += y;
    N[a + 2] += z;
    N[b] += x;
    N[b + 1] += y;
    N[b + 2] += z;
    N[c] += x;
    N[c + 1] += y;
    N[c + 2] += z;
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}
/* 
                                    
                                                                                                               
                                                                                                                            
 */
export function skinner(P, N, skin) {
  P = f32(P);
  N = f32(N);
  const n = P.length / 3,
    K = skin.influences || Math.round(skin.joints.length / n) || 4,
    J = skin.joints,
    W = Float32Array.from(skin.weights);
  let nb = skin.names?.length || 0;
  for (let i = 0; i < J.length; i++) if (J[i] >= nb) nb = J[i] + 1;
  for (let v = 0; v < n; v++) {
    let s = 0;
    for (let k = 0; k < K; k++) s += W[v * K + k];
    if (s > 0 && Math.abs(s - 1) > 1e-4) for (let k = 0; k < K; k++) W[v * K + k] /= s;
  }
  const B = new Float32Array(nb * 12);
  const get = (M, b) =>
    (ArrayBuffer.isView(M)
      ? M.subarray(b * 16, b * 16 + 16)
      : skin.names && !Array.isArray(M)
        ? M[skin.names[b]]
        : M[b]) || A.m4id();
  const run = (M, oP, oN, inv) => {
    for (let b = 0; b < nb; b++) {
      let m = get(M, b);
      const o = b * 12;
      if (inv) m = A.m4mul(inv, m);
      B[o] = m[0];
      B[o + 1] = m[4];
      B[o + 2] = m[8];
      B[o + 3] = m[12];
      B[o + 4] = m[1];
      B[o + 5] = m[5];
      B[o + 6] = m[9];
      B[o + 7] = m[13];
      B[o + 8] = m[2];
      B[o + 9] = m[6];
      B[o + 10] = m[10];
      B[o + 11] = m[14];
    }
    for (let v = 0, i = 0; v < n; v++, i += 3) {
      const x = P[i],
        y = P[i + 1],
        z = P[i + 2],
        a = N[i],
        b = N[i + 1],
        c = N[i + 2];
      let px = 0,
        py = 0,
        pz = 0,
        nx = 0,
        ny = 0,
        nz = 0;
      for (let k = v * K, e = k + K; k < e; k++) {
        const w = W[k];
        if (w === 0) continue;
        const o = J[k] * 12;
        px += w * (B[o] * x + B[o + 1] * y + B[o + 2] * z + B[o + 3]);
        py += w * (B[o + 4] * x + B[o + 5] * y + B[o + 6] * z + B[o + 7]);
        pz += w * (B[o + 8] * x + B[o + 9] * y + B[o + 10] * z + B[o + 11]);
        nx += w * (B[o] * a + B[o + 1] * b + B[o + 2] * c);
        ny += w * (B[o + 4] * a + B[o + 5] * b + B[o + 6] * c);
        nz += w * (B[o + 8] * a + B[o + 9] * b + B[o + 10] * c);
      }
      oP[i] = px;
      oP[i + 1] = py;
      oP[i + 2] = pz;
      if (oN) {
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        oN[i] = nx / l;
        oN[i + 1] = ny / l;
        oN[i + 2] = nz / l;
      }
    }
  };
  run.root = (M) => get(M, 0);
  return run;
}
/*                                                                                                      */
export function tube(d) {
  const n = d.count || 32,
    seg = d.sides || 10,
    ring = seg + 1,
    nv = n * ring;
  const C = new Float32Array(n * 3),
    I = new Uint32Array((n - 1) * seg * 6),
    uv = new Float32Array(nv * 2),
    F = new Float32Array(n * 9);
  for (let i = 0, o = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = i * ring + k,
        b = a + 1,
        c = a + ring,
        e = c + 1;
      I.set([a, b, c, b, e, c], o);
      o += 6;
    }
  const rad = (i) =>
    typeof d.radius === 'function'
      ? d.radius(i / (n - 1))
      : Array.isArray(d.radius) || ArrayBuffer.isView(d.radius)
        ? d.radius[i]
        : (d.radius ?? 0.02);
  const fill = (t) => {
    const r = (d.at || d.path || d.pose || d.update)(t, C);
    if (r === false || r === null) return false;
    if (r && r !== true && r.length) {
      if (typeof r[0] === 'number') C.set(r.subarray ? r.subarray(0, n * 3) : r.slice(0, n * 3));
      else for (let i = 0; i < n; i++) C.set(r[i], i * 3);
    }
    return true;
  };
  const sweep = (P, N, uvs) => {
    let px = 0,
      py = 0,
      pz = 0,
      len = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3,
        b = Math.min(n - 1, i + 1) * 3;
      let tx = C[b] - C[a],
        ty = C[b + 1] - C[a + 1],
        tz = C[b + 2] - C[a + 2],
        l = Math.hypot(tx, ty, tz) || 1;
      tx /= l;
      ty /= l;
      tz /= l;
      if (i === 0) {
        if (Math.abs(ty) < 0.9) py = 1;
        else px = 1;
      } else len += Math.hypot(C[i * 3] - C[i * 3 - 3], C[i * 3 + 1] - C[i * 3 - 2], C[i * 3 + 2] - C[i * 3 - 1]);
      let q = px * tx + py * ty + pz * tz;
      px -= q * tx;
      py -= q * ty;
      pz -= q * tz;
      l = Math.hypot(px, py, pz);
      if (l < 1e-5) {
        px = ty;
        py = -tx;
        pz = 0;
        l = Math.hypot(px, py) || 1;
      }
      px /= l;
      py /= l;
      pz /= l;
      const bx = ty * pz - tz * py,
        by = tz * px - tx * pz,
        bz = tx * py - ty * px,
        r = rad(i);
      for (let k = 0; k <= seg; k++) {
        const an = (k / seg) * Math.PI * 2,
          c = Math.cos(an),
          s = Math.sin(an),
          v = i * ring + k,
          o = v * 3,
          nx = px * c + bx * s,
          ny = py * c + by * s,
          nz = pz * c + bz * s;
        P[o] = C[i * 3] + nx * r;
        P[o + 1] = C[i * 3 + 1] + ny * r;
        P[o + 2] = C[i * 3 + 2] + nz * r;
        N[o] = nx;
        N[o + 1] = ny;
        N[o + 2] = nz;
        if (uvs) {
          uv[v * 2] = len;
          uv[v * 2 + 1] = an * r;
        }
      }
    }
  };
  const P = new Float32Array(nv * 3),
    N = new Float32Array(nv * 3);
  for (const t of [0, 1, 2, 3, 4]) if (fill(t)) break;
  sweep(P, N, true);
  const { at, pose, update, path, count, radius, sides, kind, ...rest } = d;
  return {
    finish: 'carbon',
    ...rest,
    positions: P,
    normals: N,
    indices: I,
    uvs: uv,
    pose(t, oP, oN) {
      if (!fill(t)) return false;
      sweep(oP, oN, false);
      return { normals: oN };
    },
  };
}
/*                                                                             */
export function finishOf(m) {
  if (m == null) return {};
  if (typeof m === 'string') {
    if (A.FINISH_NAMES.includes(m)) return { finish: m };
    const k = /visor/.test(m)
      ? 'visor'
      : /metal/i.test(m)
        ? 'metal'
        : /lamp/.test(m)
          ? 'lamp'
          : /boot|sole|rubber|zip/.test(m)
            ? 'rubber'
            : /shell/.test(m)
              ? 'shell'
              : 'fabric';
    const c = /Dark|dark|boot|sole|rubber|palm|zip|flex/.test(m)
      ? [0.05, 0.05, 0.055]
      : /Grey|grey|line/.test(m)
        ? [0.3, 0.3, 0.31]
        : /strap|Strap|accent|tether/.test(m)
          ? [0.5, 0.25, 0.05]
          : k === 'visor'
            ? [0.9, 0.65, 0.3]
            : [0.7, 0.7, 0.68];
    return finishOf({ kind: k, color: c, ...(k === 'lamp' ? { emit: [4, 4, 4] } : {}) });
  }
  if (m.part) return { ...m.part };
  if (m.finish) return m;
  const c = m.color || [0.6, 0.6, 0.6],
    l = 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2];
  const f =
    m.kind === 'visor' || m.kind === 'metal' || m.metal > 0.5
      ? c[2] < c[0] * 0.6
        ? 'anodised-gold'
        : 'anodised'
      : m.kind === 'shell' || m.kind === 'rubber' || m.kind === 'lamp'
        ? l > 0.45
          ? 'paint-white'
          : l > 0.12
            ? 'paint-grey'
            : 'paint-black'
        : l > 0.4
          ? 'mli-cloth'
          : l > 0.12
            ? 'paint-grey'
            : 'paint-black';
  const mean = A.FINISH_MEAN[A.finishIndex(f)];
  return {
    finish: f,
    tint: c.slice(0, 3).map((v, i) => Math.min(4, Math.max(0.05, v / mean[i]))),
    ...(m.emit ? { emit: m.emit, role: 'lamp' } : {}),
  };
}
const MAT = [
  'finish',
  'finishId',
  'tint',
  'color',
  'emit',
  'age',
  'role',
  'skin',
  'user',
  'extra',
  'flags',
  'layoutScale',
  'matScale',
  'zone',
  'fxSurface',
  'contact',
  'seed',
  'rough',
];
/*                                                      */
export function modelOf(d, models) {
  let m = typeof d.model === 'string' ? models?.[d.model] : d.model;
  if (Array.isArray(m)) m = m.find(Boolean);
  if (m?.mesh) {
    const parts = (m.parts || []).map((p) => ({ ...p, group: 'root' }));
    return {
      ...m,
      mesh: { ...m.mesh },
      parts: parts.length ? parts : undefined,
      joints: [],
      doubleSided: d.doubleSided ?? m.doubleSided,
    };
  }
  const mesh = d.mesh || d,
    P = f32(mesh.positions || mesh.rest),
    I = u32(mesh.indices);
  const N = mesh.normals ? f32(mesh.normals) : normals(P, I);
  const base = { finish: 'mli-cloth', age: 0.2 };
  for (const k of MAT)
    if (d[k] !== undefined && !(k === 'skin' && (d[k]?.joints || typeof d[k] === 'boolean'))) base[k] = d[k];
  if (d.mat ?? mesh.mat) Object.assign(base, finishOf(d.mat ?? mesh.mat));
  let parts = (d.parts || mesh.parts)?.map((p, i) => ({
    ...base,
    name: p.name || 'p' + i,
    ...(p.mat ? finishOf(p.mat) : {}),
    ...p,
    id: p.id ?? i,
    group: 'root',
  }));
  parts?.forEach((p) => {
    delete p.mat;
    if (p.finish && p.finishId != null && A.FINISH_NAMES.includes(p.finish)) delete p.finishId;
  });
  if (!parts?.length) parts = [{ ...base, id: 0, name: 'body', start: 0, count: I.length }];
  const out = {
    name: d.id,
    doubleSided: d.doubleSided ?? false,
    parts,
    meta: d.meta || {},
    mesh: {
      positions: P,
      normals: N,
      indices: I,
      ...(mesh.uvs ? { uvs: f32(mesh.uvs) } : {}),
      ...(mesh.ao ? { ao: f32(mesh.ao) } : {}),
      ...(mesh.mask || mesh.edges ? { edges: f32(mesh.mask || mesh.edges) } : {}),
      ...(mesh.partIds ? { partIds: u32(mesh.partIds) } : {}),
    },
  };
  return A.normalizeModel(out);
}
/* 
                                                        
                                                                                      
 */
export function prepare(d0, models, toWorld) {
  if (d0.tube) d0 = { ...d0, ...d0.tube, kind: 'tube' };
  if (d0.strap) d0 = { ...d0, ...d0.strap, radius: (d0.strap.width || 0.03) / 2, kind: 'tube' };
  const d = d0.kind === 'tube' || (d0.count && !d0.positions && !d0.model && !d0.mesh) ? tube(d0) : d0;
  const model = modelOf(d, models);
  if (!model.bounds || !model.parts) A.normalizeModel(model);
  const P = model.mesh.positions,
    N = model.mesh.normals,
    I = model.mesh.indices,
    n = P.length;
  const w8 = d.weights?.index ? { names: d.weights.joints, joints: d.weights.index, weights: d.weights.weight } : null;
  const sk =
    w8 ||
    (d.skin?.joints
      ? d.skin
      : d.joints && d.weights
        ? { joints: d.joints, weights: d.weights, names: d.names || d.jointNames }
        : null);
  const skin = sk && skinner(P, N, sk);
  const fn = d.pose || d.update || d.deform || d.at;
  const place = typeof d.matrix === 'function' ? d.matrix : null;
  const fixed =
    d.matrix && !place
      ? f32(d.matrix)
      : d.position || d.quat
        ? A.m4(d.position || [0, 0, 0], d.quat || A.QI, d.scale ?? 1)
        : null;
  const slots = Array.from({ length: 3 }, () => ({
    t: NaN,
    P: new Float32Array(n),
    N: new Float32Array(n),
    r: null,
    M: new Float32Array(16),
  }));
  let next = 0,
    failed = false,
    wrote = null,
    tries = 0;
  const drive = (t, slot = 0) => {
    if (failed) return null;
    for (const s of slots) if (s.t === t && (slot === 1 || s.full)) return s.r;
    const s = slots[next];
    next = (next + 1) % slots.length;
    s.t = t;
    s.full = true;
    s.r = null;
    try {
      let r,
        hasN = false,
        M = place ? place(t) : fixed,
        out = s.P,
        outN = s.N;
      if (place && !M) return null;
      if (skin) {
        r = (d.bones || fn)(t);
        if (r === false || r === null) return null;
        const mats = r.skin || r.bones || r.matrices || r;
        if (r.matrix && !ArrayBuffer.isView(r)) M = r.matrix;
        if (!M && !d.after && d.carry !== false) {
          M = f32(skin.root(mats));
          skin(mats, s.P, s.N, A.m4inv(M));
        } else skin(mats, s.P, s.N);
        hasN = true;
        if (d.after) {
          const q = d.after(t, s.P, s.N);
          if (q === false) return null;
          if (q?.renormal) hasN = false;
        }
      } else if (fn) {
        s.P.set(P);
        if (d.writeNormals || wrote || (tries < 4 && d.writeNormals !== false)) s.N.set(N);
        r = fn(t, s.P, s.N);
        if (r === false || r === null) return null;
        if (ArrayBuffer.isView(r)) out = r;
        else if (r && typeof r === 'object') {
          if (r.positions) out = r.positions;
          if (r.normals && r.normals !== true) {
            outN = r.normals;
            hasN = true;
          } else if (r.normals === true) {
            hasN = true;
            wrote = true;
          }
          if (r.matrix) M = r.matrix;
          else if (r.position || r.pos) M = A.m4(r.position || r.pos, r.quat || A.QI, r.scale ?? 1, s.M);
        }
        if (!hasN && d.writeNormals !== false) {
          if (wrote == null || (!wrote && tries < 4)) {
            tries++;
            for (let i = 0; i < n; i += 7)
              if (s.N[i] !== N[i]) {
                wrote = true;
                break;
              }
            wrote ||= false;
          }
          hasN = !!(d.writeNormals || wrote);
        }
        if (out !== s.P) {
          s.P.set(out);
          out = s.P;
        }
        if (outN !== s.N) {
          s.N.set(outN);
          outN = s.N;
        }
      } else {
        out = P;
        outN = N;
        hasN = true;
      }
      if (!hasN && d.smooth) {
        normals(out, I, s.N);
        outN = s.N;
        hasN = true;
      }
      const W = toWorld ? toWorld(M || A.m4id()) : M;
      s.r = { P: out, N: hasN ? outN : null, M: W ? (s.W = Float32Array.from(W)) : null };
      return s.r;
    } catch (e) {
      failed = true;
      console.error(`works: ${d.owner || 'part'}.update failed in deformer ${d.id} at ${t}: ${e?.stack || e}`);
      return null;
    }
  };
  return { d, model, drive };
}
