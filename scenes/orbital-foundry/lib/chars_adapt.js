//
//
import * as A from './api.js';

const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const isM = (m) => !!m && m.length === 16 && typeof m[0] === 'number';
const ID = A.m4id();
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
function qmix(a, b, t) {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3],
    s = d < 0 ? -1 : 1;
  const o = [0, 1, 2, 3].map((i) => a[i] * (1 - t) + b[i] * s * t),
    l = Math.hypot(...o) || 1;
  return o.map((v) => v / l);
}
function qtwist(q, ax) {
  const p = q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2];
  let a = 2 * Math.atan2(p, q[3]);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
const carry = (p, q, rest) => {
  const m = A.m4(p, q),
    o = A.m4d(m, rest);
  m[12] -= o[0];
  m[13] -= o[1];
  m[14] -= o[2];
  return m;
};

/*                                           */
export const solves = (s) => !!s && typeof s.fk === 'function' && Array.isArray(s.bones) && !!s.bones[0]?.pos;

export function frameOf(r) {
  if (!r || isM(r) || !(r.face || r.up)) return r;
  const z = A.norm(r.face || [0, 0, 1]),
    x = A.norm(A.cross(r.up || [0, 1, 0], z)),
    y = A.cross(z, x),
    at = r.at || r.position || [0, 0, 0];
  return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...at, 1]);
}

/*                                                                                        */
export function withHelpers(sk, W) {
  const B = sk.bones,
    idx = sk.index || Object.fromEntries(B.map((b, i) => [b.name, i])),
    out = Array.from(W);
  const local = (b) => {
    const w = W[idx[b.name]],
      p = W[idx[b.parent]];
    return !w ? A.QI : p ? A.qmul(qinv(p.q), w.q) : w.q;
  };
  B.forEach((b, i) => {
    if (out[i] || !b.type) return;
    const of = B[idx[b.of]],
      P = out[idx[b.parent]],
      pb = B[idx[b.parent]];
    if (!of || !P) {
      out[i] = W[idx[b.of]] || P || W[0];
      return;
    }
    const p = A.add(P.p, A.qrot(P.q, A.sub(b.pos, pb.pos))),
      k = b.share ?? 0.5,
      ax = of.twistAxis || of.dir || [0, 1, 0];
    let q = P.q;
    if (b.type === 'half' && W[idx[b.of]]) q = qmix(P.q, W[idx[b.of]].q, k);
    else if (b.type === 'twist') q = A.qmul(P.q, A.qaxis(ax, qtwist(local(of), ax) * k));
    else if (b.type === 'untwist') q = A.qmul(P.q, A.qaxis(ax, -qtwist(local(of), ax) * k));
    out[i] = { p, q };
  });
  return out;
}

/*                                                                                                       */
export function solvePose(sk, P) {
  if (!P) return null;
  if (
    ArrayBuffer.isView(P) ||
    P.skin ||
    P.matrices ||
    P.bones ||
    P.rot ||
    P.positions ||
    (Array.isArray(P) && isM(P[0])) ||
    isM(Object.values(P)[0]) ||
    (P.world && isM(P.world[0] ?? P.world))
  )
    return undefined;
  if (P.visible === false) return null;
  let W = Array.isArray(P) ? P : P.fk || P.world;
  if (!W) {
    let J = P.joints || (P.root ? {} : P);
    if (P.joints && P.base !== 'rest' && sk.neutral) J = { ...sk.neutral, ...J };
    W = sk.fk(J);
  }
  W = withHelpers(sk, W);
  const skin = sk.bones.map((b, i) => (W[i] ? carry(W[i].p, W[i].q, b.pos) : ID));
  if (Array.isArray(P)) return { skin };
  const { joints, root, world, fk, ...rest } = P;
  return { ...rest, skin, root: frameOf(root) };
}

/*                                                    */
export function chainSkin(sk, p) {
  const B = sk.bones,
    idx = sk.index || Object.fromEntries(B.map((b, i) => [b.name, i]));
  if (p.fallbackSkin?.joints) return { joints: p.fallbackSkin.joints, weights: p.fallbackSkin.weights };
  const chain = (Array.isArray(p.skin) ? p.skin : sk.chains?.[p.skin] || [p.skin]).filter((n) => n in idx);
  if (!chain.length) return null;
  const tail = (b) =>
    b.tail || B.find((c) => c.parent === b.name && c.type == null)?.pos || [b.pos[0], b.pos[1] + 0.25, b.pos[2]];
  const seg = chain.map((n) => {
    const b = B[idx[n]],
      d = A.sub(tail(b), b.pos);
    return { i: idx[n], a: b.pos, d, l: A.dot(d, d) || 1 };
  });
  const P = p.positions,
    n = P.length / 3,
    J = new Uint16Array(n * 4),
    W = new Float32Array(n * 4),
    blend = Math.max(0.012, Math.min(0.07, (B[seg[seg.length >> 1].i].radius || 0.08) * 0.8));
  for (let v = 0; v < n; v++) {
    const q = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
    const ds = seg
      .map((s) => {
        const r = A.sub(q, s.a),
          t = A.clamp(A.dot(r, s.d) / s.l, 0, 1);
        return [A.len(A.madd(r, s.d, -t)), s.i];
      })
      .sort((x, y) => x[0] - y[0])
      .slice(0, 3);
    let sum = 0;
    ds.forEach(([d, i], k) => {
      const w = Math.max(0, 1 - (d - ds[0][0]) / blend);
      J[v * 4 + k] = i;
      W[v * 4 + k] = w * w;
      sum += w * w;
    });
    for (let k = 0; k < 4; k++) W[v * 4 + k] /= sum;
  }
  return { joints: J, weights: W };
}

/*                                                                        */
export function corrective(c) {
  const joint = c.joint ?? c.bone;
  return {
    name: c.name || `${joint}.${c.channel || 'bend'}.${c.from ?? 0}.${c.to ?? 90}`,
    positions: c.delta || c.deltas || c.del || c.positions,
    normals: c.normals,
    indices: c.indices || c.idx,
    drive:
      c.drive ||
      (joint != null
        ? {
            bone: joint,
            channel: c.channel,
            axis: c.axis,
            from: c.from,
            to: c.to,
            smooth: c.smooth ?? false,
            gain: c.gain,
          }
        : null),
  };
}

//
/*                                                                  */
export function tubeOf(d0) {
  let d = d0.tube ? { ...d0, ...d0.tube } : d0;
  if (d0.strap) d = { ...d0, ...d0.strap, radius: (d0.strap.width || 0.03) / 2 };
  const at = d.path || d.at || d.points || d.pose || d.update;
  let first = null,
    n = d.count;
  if (!n) {
    for (const t of [0, 1, 2, 3, 4]) {
      first = at(t, new Float32Array(0));
      if (first?.length) break;
    }
    n = !first ? 16 : typeof first[0] === 'number' ? first.length / 3 : first.length;
  }
  const seg = d.sides || 10,
    ring = seg + 1,
    nv = n * ring,
    C = new Float32Array(n * 3),
    I = new Uint32Array((n - 1) * seg * 6),
    uv = new Float32Array(nv * 2);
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
    typeof d.radius === 'function' ? d.radius(i / (n - 1)) : d.radius?.length ? d.radius[i] : (d.radius ?? 0.02);
  const fill = (t) => {
    const r = at(t, C);
    if (r === false || r === null) return false;
    if (r && r !== true && r.length) {
      if (typeof r[0] === 'number') C.set(Array.prototype.slice.call(r, 0, n * 3));
      else for (let i = 0; i < n; i++) C.set(r[Math.min(i, r.length - 1)], i * 3);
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
      const q = px * tx + py * ty + pz * tz;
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
        if (N) {
          N[o] = nx;
          N[o + 1] = ny;
          N[o + 2] = nz;
        }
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
  const mat = d.material ?? d.mat ?? (d.finish ? { finish: d.finish, ...(d.tint ? { tint: d.tint } : {}) } : 'tether');
  return {
    data: {
      name: d.id || d.name || 'tube',
      positions: P,
      normals: N,
      indices: I,
      uvs: uv,
      material: mat,
      fxSurface: d.fxSurface,
      doubleSided: d.doubleSided,
    },
    pose: (t) => {
      if (!fill(t)) return null;
      const o = new Float32Array(nv * 3);
      sweep(o);
      return { positions: o };
    },
  };
}
export const isTube = (d) =>
  !!d &&
  (d.kind === 'tube' ||
    !!d.tube ||
    !!d.strap ||
    (!!d.count && !d.positions && !d.model && !d.mesh && !d.meshes && !d.pieces));

//
const cfg = () => ({ ...(globalThis[Symbol.for('of.chars')]?.config || {}), ...(globalThis.__cfg?.characters || {}) });
export const adopting = (o) => {
  const c = cfg();
  return !(o?.gpu === false || o?.cpu || c.adopt === false || c.off || globalThis.__cfg?.characters === false);
};

/*                                                                       */
function guessBones(P, J, W, K, names, known) {
  const nb = names.length,
    acc = new Float64Array(nb * 4);
  for (let i = 0; i < P.length / 3; i++)
    for (let k = 0; k < K; k++) {
      const w = W[i * K + k];
      if (!w) continue;
      const o = J[i * K + k] * 4;
      acc[o] += P[i * 3] * w;
      acc[o + 1] += P[i * 3 + 1] * w;
      acc[o + 2] += P[i * 3 + 2] * w;
      acc[o + 3] += w;
    }
  const out = names.map((name, i) => {
    const b = known?.get(name),
      w = acc[i * 4 + 3] || 1;
    return {
      name,
      parent: b && names.indexOf(b.parent) >= 0 && names.indexOf(b.parent) < i ? b.parent : -1,
      at: b?.pos || b?.at || [acc[i * 4] / w, acc[i * 4 + 1] / w, acc[i * 4 + 2] / w],
      tail: b?.tail,
    };
  });
  GUESSED.set(
    out,
    names.map((name) => {
      const b = known?.get(name);
      return !(b?.pos || b?.at);
    }),
  );
  return out;
}
const GUESSED = new WeakMap();
/*                                                                     */
export const guessedOf = (data) => (data && GUESSED.get(data.bones)) || null;
//
const SOFT_KEYS = ['jointHelpers', 'folds', 'jointLimits'];
function softOf(...from) {
  const o = {};
  for (const k of SOFT_KEYS)
    for (const f of from)
      if (
        f &&
        typeof f === 'object' &&
        f[k] !== undefined &&
        (k !== 'folds' ||
          typeof f[k] === 'boolean' ||
          (f[k] &&
            typeof f[k] === 'object' &&
            (!Array.isArray(f[k]) || f[k].every((q) => q && (q.bone != null || q.joint != null)))))
      ) {
        o[k] = f[k];
        break;
      }
  return o;
}
const wantsSoft = (o) => SOFT_KEYS.some((k) => o[k] ?? cfg()[k]);
const whole = (m) =>
  !!m?.mesh?.indices?.length &&
  !m.mesh.instances?.length &&
  !m.instances?.length &&
  (m.parts || []).every((p) => (p.group || 'root') === 'root') &&
  !m.meta?.soft;
const asData = (m, extra) => ({
  name: m.name,
  mesh: m.mesh,
  parts: m.parts,
  meta: m.meta,
  doubleSided: m.doubleSided,
  bounds: m.bounds,
  ...extra,
});

const isArr = (p) => Array.isArray(p) || ArrayBuffer.isView(p);
const tableOf = (P) =>
  !P || isArr(P) || P instanceof Map
    ? P
    : [P.bones, P.matrices, P.skin, P.skinning, P.mats].find((q) => q && typeof q === 'object' && !isM(q)) || P;
function lookup(P, name, i) {
  if (!P) return null;
  let m;
  if (P instanceof Map) m = P.get(name) ?? P.get(i);
  else if (Array.isArray(P)) m = P[i];
  else if (ArrayBuffer.isView(P)) return P.length >= (i + 1) * 16 ? P.subarray(i * 16, i * 16 + 16) : null;
  else m = P[name] ?? P[i];
  return m && !isM(m) ? (isM(m.matrix) ? m.matrix : isM(m.m) ? m.m : isM(m.skin) ? m.skin : null) : m || null;
}
const boneNames = (b) =>
  !b
    ? null
    : Array.isArray(b)
      ? b.map((x) => (typeof x === 'string' ? x : x.name || x.id))
      : b instanceof Map
        ? [...b.keys()]
        : isArr(b)
          ? null
          : Object.keys(b);
const rigid = (m) => {
  const o = Float32Array.from(m);
  for (const c of [0, 4, 8]) {
    const l = Math.hypot(o[c], o[c + 1], o[c + 2]) || 1;
    o[c] /= l;
    o[c + 1] /= l;
    o[c + 2] /= l;
  }
  o[3] = o[7] = o[11] = 0;
  o[15] = 1;
  return o;
};
const withFallback = (L) =>
  Array.isArray(L)
    ? L.map((p) => (p?.skin && !p.joints && p.fallbackSkin?.joints ? { ...p, ...p.fallbackSkin, bones: undefined } : p))
    : L;

/*                                                                                                                            */
export function wrapSkin(S, skin0, rig0) {
  return (a, b, c, d) => {
    const named = typeof a === 'string',
      [pieces, pose0, o] = named ? [b, c, d || {}] : [a, b, c || {}];
    if (!pieces || !pose0 || o.after || !adopting(o) || S.ctx?.config?.characters === false) return skin0(a, b, c, d);
    const rig = o.skeleton || pieces.skeleton || rig0,
      solved = solves(rig);
    const f = typeof pose0 === 'function' ? pose0 : (t) => pose0.at(t);
    const memo = new Map();
    const pose = (t) => {
      let e = memo.get(t);
      if (e) return e.P;
      const src = f(t);
      let P = src;
      if (src && solved) {
        const q = solvePose(rig, src);
        if (q !== undefined) P = q && { ...q, bones: q.skin };
      }
      if (memo.size > 8) memo.clear();
      memo.set(t, { src, P });
      return P;
    };
    const given = !solved
      ? pieces
      : Array.isArray(pieces)
        ? withFallback(pieces)
        : pieces.pieces
          ? { ...pieces, pieces: withFallback(pieces.pieces) }
          : pieces;
    const pf = typeof pose0 === 'function' ? pose : { ...pose0, at: pose };
    const r = named ? skin0(a, given, pf, o) : skin0(given, pf, o);
    const k = S.byId.get(r)?._skin;
    if (!k?.model?.ranges || !k.bones?.length) return r;
    try {
      const model = k.model,
        names = k.bones,
        index = new Map(names.map((n, i) => [n, i])),
        id = (n) => (typeof n === 'number' ? n : (index.get(n ?? '__root') ?? 0));
      const nv = model.mesh.positions.length / 3,
        K = 4,
        J = new Uint16Array(nv * K),
        W = new Float32Array(nv * K),
        use = [];
      for (const g of model.ranges) {
        const p = g.piece,
          js = p.joints || p.skinIndex || p.skinIndices || p.boneIndices,
          ws = p.weights || p.skinWeight || p.skinWeights || p.boneWeights,
          own = boneNames(p.bones || p.jointNames);
        const map = own ? own.map(id) : null,
          base = id(p.bone ?? p.joint ?? (own ? own[0] : null)),
          kk = js ? Math.round(js.length / g.count) : 0;
        for (let v = 0; v < g.count; v++) {
          const q = (g.start + v) * K;
          let s = 0;
          if (js && kk)
            for (let e = 0; e < Math.min(kk, K); e++) {
              const w = ws ? ws[v * kk + e] : e ? 0 : 1;
              if (!(w > 0)) continue;
              const j = js[v * kk + e];
              J[q + e] = map ? (map[j] ?? base) : j;
              W[q + e] = w;
              s += w;
            }
          if (s > 1e-6) for (let e = 0; e < K; e++) W[q + e] /= s;
          else {
            J[q] = base;
            W[q] = 1;
          }
          for (let e = 0; e < K; e++) if (W[q + e]) use[J[q + e]] = (use[J[q + e]] || 0) + W[q + e];
        }
      }
      const skel = o.bones || (solved ? rig.bones : pieces.bones || pieces.skeleton?.bones || pieces.skeleton);
      let bind = o.bind || pieces.bind || pieces.bindPose || null;
      if (!bind && o.world && Array.isArray(skel) && skel[0] && (skel[0].bind || skel[0].matrix || skel[0].rest))
        bind = skel.map((q) => q.bind || q.matrix || q.rest);
      const inv = names.map((n, i) => {
        const m = bind && lookup(bind, n, i);
        return m ? A.m4inv(m) : null;
      });
      let lead =
        o.lead != null
          ? id(o.lead)
          : names.findIndex((n, i) => use[i] && /^(pelvis|hips?|root|body|torso|chest)$/i.test(n));
      if (lead < 0) {
        lead = 0;
        for (let i = 1; i < names.length; i++) if ((use[i] || 0) > (use[lead] || 0)) lead = i;
      }
      const frame = (t) => {
        const place = k.place(t);
        if (!place) return { place: null };
        const P = pose(t),
          T = tableOf(P);
        const M = names.map((n, i) => {
          const m = lookup(T, n, i);
          return !m ? ID : inv[i] ? A.m4mul(m, inv[i]) : m;
        });
        return { place, M, back: o.carry === false ? ID : A.m4inv(rigid(M[lead])), src: memo.get(t)?.src };
      };
      k.gpu = { J, W, K, use, frame, o, skel, rig: solved ? rig : null };
    } catch (e) {
      console.warn('characters: ' + e.message);
    }
    return r;
  };
}

/*                                                                     */
export function markSkin(fn, args) {
  if (!args.shape && !args.parts && args.gpu !== false && adopting(args)) fn.gpuSkin = args;
  return fn;
}

const MADE = new WeakMap();
/*                                                                               */
export function fromItem(it, extract) {
  const m = it.model,
    d = it.o.deform;
  if (!d || Array.isArray(d) || !whole(m)) return null;
  if (it.o.groups || it.o.worldGroups || it.o.joints || it.o.state || it.o.hide) return null;
  const f = typeof d === 'function' ? d : d.fn || d.apply;
  if (!f || d.parts || d.soft || (d.group && d.group !== 'root')) return null;
  const shadow = it.o.castShadow === false || d.castShadow === false ? { castShadow: false } : {};
  const k = it._skin?.gpu;
  if (k) {
    const { J, W, K, use, frame, o, skel, rig } = k,
      names = it._skin.bones;
    const known = new Map(
      list(Array.isArray(skel) ? skel : rig?.bones)
        .filter(isObj)
        .map((b) => [b.name, b]),
    );
    const shapes = [];
    (m.ranges || []).forEach((r, ri) =>
      list(r.piece.correctives || r.piece.shapes).forEach((c, ci) => {
        const s = corrective(c, ci),
          src = s.positions;
        if (!src) return;
        const dense = new Float32Array(m.mesh.positions.length),
          idx = s.indices;
        if (idx)
          for (let j = 0; j < idx.length; j++)
            for (let q = 0; q < 3; q++) dense[(r.start + idx[j]) * 3 + q] = src[j * 3 + q];
        else dense.set(Array.prototype.slice.call(src, 0, r.count * 3), r.start * 3);
        const same = shapes.find((q) => q.name === s.name);
        if (same) {
          for (let j = r.start * 3; j < (r.start + r.count) * 3; j++) same.positions[j] = dense[j];
        } else shapes.push({ name: s.name, positions: dense, drive: s.drive });
      }),
    );
    const data = asData(m, {
      bones: guessBones(m.mesh.positions, J, W, K, names, known),
      skinIndex: J,
      skinWeight: W,
      shapes,
      solver: solves(rig) ? rig : null,
      skinning: o.skinning,
      normalMode: o.normalMode,
    });
    const nb = names.length,
      soft = softOf(o, it.o),
      all = shapes.length || wantsSoft(soft);
    return {
      data,
      o: { ...shadow, shadow: o.shadow, tint: it.o.tint, ...soft },
      pose: (t) => {
        const c = frame(t);
        if (!c.place) return null;
        const S = new Float32Array(nb * 16);
        for (let i = 0; i < nb; i++) S.set(use[i] || all ? A.m4mul(c.back, c.M[i]) : ID, i * 16);
        const src = isObj(c.src) ? c.src : {};
        return { skin: S, shapes: src.shapes, contacts: src.contacts };
      },
    };
  }
  const G = f.gpu || it.o.gpu;
  //
  if (isObj(G) && globalThis.__charSoftHook && (G.exact || cfg().exact)) return null;
  if (isObj(G) && !(G.joints || G.J4 || G.skinIndex)) return null;
  if (!G && (f.bake || d.bake || it.o.bake)) return null;
  if (isObj(G) && adopting(G)) {
    const J = G.joints || G.J4 || G.skinIndex,
      W = G.weights || G.W4 || G.skinWeight,
      n = m.mesh.positions.length / 3,
      K = Math.round(J.length / n);
    let nb = Array.isArray(G.bones) ? G.bones.length : +G.bones || 0;
    for (let i = 0; i < J.length; i++) if (J[i] >= nb) nb = J[i] + 1;
    const names = Array.from({ length: nb }, (_, i) => {
      const b = Array.isArray(G.bones) ? G.bones[i] : null;
      return typeof b === 'string' ? b : (b?.name ?? String(i));
    });
    const known = new Map(
      list(Array.isArray(G.bones) ? G.bones : null)
        .filter(isObj)
        .map((b) => [b.name, b]),
    );
    const shapes = list(G.shapes).map((s, i) => ({
      name: s.name ?? 's' + i,
      positions: s.positions || s.delta || s.deltas || s.del,
      indices: s.indices || s.idx,
      normals: s.normals,
      drive: s.drive || (s.joint != null ? { bone: s.joint, channel: s.channel, from: s.from, to: s.to } : null),
    }));
    const key = G.key || G.joints || G.J4 || G;
    let data = MADE.get(key);
    if (!data || data.mesh !== m.mesh)
      MADE.set(
        key,
        (data = asData(m, {
          bones: guessBones(m.mesh.positions, J, W, K, names, known),
          skinIndex: J,
          skinWeight: W,
          shapes,
          solver: solves(G.skeleton) ? G.skeleton : null,
          skinning: G.skinning,
          normalMode: G.normalMode,
          maps: G.maps,
        })),
      );
    return {
      data,
      o: { ...shadow, shadow: G.shadow, tint: it.o.tint, ...softOf(G, d, it.o) },
      pose: (t) => {
        let r = G.pose(t);
        if (!r) return null;
        if (!isObj(r)) r = { skin: r };
        let S = r.skin || r.matrices || r.palette;
        if (S && ArrayBuffer.isView(S) && S.length === nb * 12) {
          const o = new Float32Array(nb * 16);
          for (let i = 0; i < nb; i++) {
            const a = i * 12,
              b = i * 16;
            for (let c = 0; c < 4; c++) {
              o[b + c * 4] = S[a + c];
              o[b + c * 4 + 1] = S[a + 4 + c];
              o[b + c * 4 + 2] = S[a + 8 + c];
            }
            o[b + 15] = 1;
          }
          S = o;
        }
        return { ...r, skin: S };
      },
    };
  }
  const g = f.gpuSkin;
  if (!g) return null;
  const P = m.mesh.positions,
    n = P.length / 3,
    K = 4,
    J = new Uint16Array(n * K),
    W = new Float32Array(n * K);
  let order = null;
  if (!g.model) {
    const G = extract(m, { group: 'root' });
    if (!G) return null;
    order = G.src;
  }
  let nb = 1;
  for (let i = 0; i < n; i++) W[i * K] = 1;
  const cnt = order ? order.length : n;
  for (let i = 0; i < cnt; i++) {
    const v = order ? order[i] : i,
      w = g
        .weights([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], i)
        .filter((q) => q[1] > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);
    if (!w.length) continue;
    W.fill(0, v * K, v * K + K);
    w.forEach(([b, x], q) => {
      J[v * K + q] = b;
      W[v * K + q] = x;
      if (b >= nb) nb = b + 1;
    });
  }
  const names = Array.from({ length: nb }, (_, i) => g.names?.[i] ?? String(i));
  return {
    data: asData(m, { bones: guessBones(P, J, W, K, names), skinIndex: J, skinWeight: W, skinning: g.skinning }),
    o: { ...shadow, shadow: g.shadow, tint: it.o.tint, ...softOf(g, d, it.o) },
    pose: (t) => {
      const M = g.bones(t);
      if (!M) return null;
      const S = new Float32Array(nb * 16);
      for (let i = 0; i < nb; i++) S.set(M[i] || ID, i * 16);
      return { skin: S };
    },
  };
}

const EXTRA = { lamp: { kind: 'lamp', color: [0.7, 0.7, 0.7] }, foil: { kind: 'foil' }, solar: { kind: 'solar' } };
/*                                                                                */
export function fromWorks(d, model, known) {
  if (d.after || d.bake || !adopting(d) || !whole(model)) return null;
  const sk = d.weights?.index
    ? { names: d.weights.joints, joints: d.weights.index, weights: d.weights.weight }
    : d.skin?.joints
      ? d.skin
      : d.joints && d.weights
        ? { joints: d.joints, weights: d.weights, names: d.names || d.jointNames }
        : null;
  const fn = d.bones || d.pose || d.update || d.deform || d.at;
  if (!sk || typeof fn !== 'function') return null;
  const P = model.mesh.positions,
    n = P.length / 3,
    K = sk.influences || Math.round(sk.joints.length / n) || 4;
  let nb = sk.names?.length || 0;
  for (let i = 0; i < sk.joints.length; i++) if (sk.joints[i] >= nb) nb = sk.joints[i] + 1;
  const names = Array.from({ length: nb }, (_, i) => sk.names?.[i] ?? String(i));
  const get = (M, b) =>
    (ArrayBuffer.isView(M) ? M.subarray(b * 16, b * 16 + 16) : sk.names && !Array.isArray(M) ? M[sk.names[b]] : M[b]) ||
    ID;
  const place = typeof d.matrix === 'function' ? d.matrix : null;
  const fixed =
    d.matrix && !place
      ? Float32Array.from(d.matrix)
      : d.position || d.quat
        ? A.m4(d.position || [0, 0, 0], d.quat || A.QI, d.scale ?? 1)
        : null;
  //
  const own = (x) =>
    typeof x === 'string' && EXTRA[x]
      ? EXTRA[x]
      : x != null &&
          (isObj(x)
            ? !x.finish && !(x.part && (x.part.finish || x.part.user))
            : typeof x === 'string' && !A.FINISH_NAMES.includes(x) && known(x))
        ? x
        : undefined;
  const src = d.parts || d.mesh?.parts,
    base = own(d.mat ?? d.mesh?.mat);
  const parts = d.model
    ? model.parts
    : model.parts.map((p, i) => {
        const q = src?.[i],
          mm = q ? (q.mat != null ? own(q.mat) : q.finish || q.user ? undefined : base) : base;
        return mm !== undefined ? { ...p, material: mm } : p;
      });
  const data = asData(model, {
    parts,
    bones: guessBones(P, sk.joints, sk.weights, K, names),
    skinIndex: sk.joints,
    skinWeight: sk.weights,
    shapes: d.shapes || d.correctives,
    skinning: d.skinning,
    normalMode: d.normalMode,
    drivers: d.drivers,
    maps: d.maps,
  });
  let failed = false;
  return {
    data,
    o: { ...(d.castShadow === false ? { castShadow: false } : {}), shadow: d.shadow, ...softOf(d, d.skin) },
    pose: (t) => {
      if (failed) return null;
      try {
        let M = place ? place(t) : fixed;
        if (place && !M) return null;
        const r = fn(t);
        if (r === false || r === null || r === undefined) return null;
        const mats = r.skin || r.bones || r.matrices || r,
          obj = isObj(r) && mats !== r;
        if (isM(r.matrix) && !ArrayBuffer.isView(r)) M = r.matrix;
        let inv = null;
        if (!M && d.carry !== false) {
          M = Float32Array.from(get(mats, 0));
          inv = A.m4inv(M);
        }
        const S = new Float32Array(nb * 16);
        for (let b = 0; b < nb; b++) {
          const m = get(mats, b);
          S.set(inv ? A.m4mul(inv, m) : m, b * 16);
        }
        return {
          skin: S,
          matrix: M ? Float32Array.from(M) : undefined,
          shapes: obj ? r.shapes : undefined,
          contacts: obj ? r.contacts : undefined,
        };
      } catch (e) {
        failed = true;
        console.error(`works: ${d.owner || 'part'}.update failed in deformer ${d.id} at ${t}: ${e?.stack || e}`);
        return null;
      }
    },
  };
}
