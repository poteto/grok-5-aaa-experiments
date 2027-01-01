import { geoAhead } from './headstart.js';
import { fastOn } from './fastload.js';

import { attachSoft, DEFORM } from './soft.js';
import * as YD from './yard.js';
import * as A from './api.js';
import { compileWorld, toneOf } from './planworld.js';
import { planLaunches, jointRiders } from './planfx.js';
import { prepRig, animateRig, towPlumes, blendPose } from './rig.js';
const { add, sub, mul, madd, len, norm, dot, m4, m4mul, m4p, m4d, m4id } = A;
export function fallbackPose(model, values = {}) {
  const out = { root: m4id() },
    val = {};
  const get = (j) => {
    let v = values[j.name];
    if (v === undefined && j.follow) {
      const o = model.joints.find((k) => k.name === j.follow.joint);
      v = (o ? get(o) : 0) * (j.follow.scale ?? 1) + (j.follow.offset ?? 0);
    }
    return j.limits ? A.clamp(v ?? 0, j.limits[0], j.limits[1]) : (v ?? 0);
  };
  for (let pass = 0; pass < 4; pass++)
    for (const j of model.joints) {
      if (out[j.name] || !out[j.parent]) continue;
      let L;
      if (j.type === 'slider') L = m4(mul(j.axis, get(j)));
      else if (j.type === 'hinge') {
        const q = A.qaxis(j.axis, get(j));
        L = m4(sub(j.pivot, A.qrot(q, j.pivot)), q);
      } else L = m4id();
      out[j.name] = m4mul(out[j.parent], L);
    }
  return out;
}
function attachLocal(a, b, opposed) {
  const B = (s, f) => {
    let x = s.forward,
      y = s.up;
    let z = A.cross(x, y);
    if (f) {
      x = mul(x, -1);
      z = mul(z, -1);
    }
    return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...s.position, 1]);
  };
  return m4mul(B(a, opposed), A.m4inv(B(b || { forward: [1, 0, 0], up: [0, 1, 0], position: [0, 0, 0] }, false)));
}
function massFinish(n, color, role) {
  const l = color[0] * 0.3 + color[1] * 0.6 + color[2] * 0.1;
  if (n.src.finish) return A.finishIndex(n.src.finish);
  if (n.src.tone === 'accent') return 2;
  if (role === 'berth') return 10;
  return l > 0.45 ? 0 : l > 0.14 ? 1 : 3;
}

function massModel(name, items, emitGain) {
  let nv = 0,
    np = items.length;
  for (const { n } of items) nv += n.mesh.length / 6;
  if (!nv) return null;
  const P = new Float32Array(nv * 3),
    N = new Float32Array(nv * 3),
    I = new Uint32Array(nv),
    pid = new Uint32Array(nv),
    parts = [];
  let o = 0;
  items.forEach(({ n, m }, k) => {
    const f = massFinish(n, n.color, n.src.role),
      mean = A.FINISH_MEAN[f];
    const em = n.emit > 0 ? mul(n.color, n.emit * emitGain) : [0, 0, 0];
    const tint = n.src.finish ? [1, 1, 1] : [0, 1, 2].map((c) => A.clamp(n.color[c] / mean[c], 0.2, 3));
    const c = n.mesh.length / 6;
    parts.push({
      id: k,
      name: n.id || name + k,
      group: 'root',
      finishId: f,
      tint,
      emit: em,
      role: n.emit > 0 ? (n.src.role === 'melt' ? 'melt' : 'lamp') : null,
      flags: 1 | (n.src.shape === 'box' ? 0 : 8),
      start: o,
      count: c,
    });
    const d = n.mesh;
    for (let i = 0; i < d.length; i += 6, o++) {
      const x = d[i],
        y = d[i + 1],
        z = d[i + 2],
        a = d[i + 3],
        b = d[i + 4],
        e = d[i + 5];
      P[o * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
      P[o * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      P[o * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      let X = m[0] * a + m[4] * b + m[8] * e,
        Y = m[1] * a + m[5] * b + m[9] * e,
        Z = m[2] * a + m[6] * b + m[10] * e;
      const l = 1 / (Math.hypot(X, Y, Z) || 1);
      N[o * 3] = X * l;
      N[o * 3 + 1] = Y * l;
      N[o * 3 + 2] = Z * l;
      I[o] = o;
      pid[o] = k;
    }
  });
  return Object.assign(
    A.normalizeModel({ name, mesh: { positions: P, normals: N, indices: I, partIds: pid }, parts }),
    { planMasses: items.map((i) => i.n) },
  );
}
function boundsOf(b, m) {
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30];
  for (let i = 0; i < 8; i++) {
    const p = m4p(m, [b[i & 1 ? 'max' : 'min'][0], b[i & 2 ? 'max' : 'min'][1], b[i & 4 ? 'max' : 'min'][2]]);
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
  }
  return { min: lo, max: hi };
}
function massRange(n, start, count, x) {
  const owner = n.parent?.id ?? null;
  const role = n.src.role || 'other';
  return {
    id: n.id ?? 'mass:' + n.index,
    start,
    count,
    plan: true,
    role,
    group: owner,
    radius: n.rad,
    standIn: (role === 'craft' || role === 'arm') && n.rad < 15,
    ...x,
  };
}
export async function createScene({
  plan,
  film,
  kit,
  assembly = {},
  config = {},
  ctxBase = {},
  reliefMod,
  moverMods = [],
  seed = 1,
}) {
  const lean = !!fastOn(config),
    W = compileWorld(plan, lean);
  const restShot = { id: '__rest', start: 0, tracks: {}, effects: {} };
  W.pose(restShot, 0);
  for (const n of W.nodes) n.rest = Float32Array.from(n.m);
  const pb = W.bounds();
  const poseModel = (I, v) => (I.fromKit && kit?.poseModel ? kit.poseModel(I.model, v) : fallbackPose(I.model, v));
  const cache = new Map(),
    extraModels = {},
    instances = [],
    byId = new Map(),
    replaced = new Set(assembly.hide || []),
    hiddenRoles = new Set(assembly.hideRoles || []);
  const movers = [],
    deformers = [],
    variants = new Map();
  const pickI = (id, f) => {
    const V = variants.size && variants.get(id);
    if (V) for (const I of V) if (I.shots?.includes(f.shot.id)) return I;
    return byId.get(id);
  };
  const swapped = new Map(),
    inRelief = new Set();
  let built = false;
  const ownedBy = new Map();
  function swap(ids, shots) {
    for (const r of ids == null ? [] : Array.isArray(ids) ? ids : [ids]) {
      if (!shots) {
        replaced.add(r);
        continue;
      }
      if (!swapped.has(r)) swapped.set(r, new Set());
      for (const s of shots) swapped.get(r).add(s);
    }
  }
  const gone = (id, f) => replaced.has(id) || !!swapped.get(id)?.has(f.shot.id);
  const nodeGone = (n, f) => {
    for (let q = n; q; q = q.parent) if (q.id != null && gone(q.id, f)) return true;
    return false;
  };
  const nodeSwapped = (n) => {
    for (let q = n; q; q = q.parent) if (q.id != null && swapped.has(q.id)) return true;
    return false;
  };
  const fAt = (t, si) => {
    si ??= film.shotIndexAt(t);
    const s = film.shots[si];
    return { t, shot: s, shotIndex: si, local: t - s.start };
  };
  const loadModel = async (spec, lod) => {
    const key = spec.model + '|' + (spec.seed ?? 1) + '|' + JSON.stringify(spec.params || {}) + '|' + lod;
    if (!cache.has(key))
      cache.set(
        key,
        (async () => {
          let m,
            fromKit = false;
          if (extraModels[spec.model]) {
            const e = extraModels[spec.model];
            m = Array.isArray(e) ? e[Math.min(lod, e.length - 1)] || e.find(Boolean) : e;
          } else if (spec.model.startsWith('file:')) {
            const u = new URL(spec.model.slice(5), ctxBase.root);
            m = await kit.decode(await A.loadBin(u));
            fromKit = true;
          } else {
            const o = { lod, seed: spec.seed ?? 1, params: spec.params || {}, ao: !!(spec.ao ?? config.modelAO) };
            m = kit.buildAsync ? await kit.buildAsync(spec.model, o) : kit.build(spec.model, o);
            fromKit = true;
          }
          if (!m._norm) {
            A.normalizeModel(m);
            m._norm = true;
            m._key = key;
          }
          return { m, fromKit };
        })(),
      );
    return cache.get(key);
  };
  async function addInstance(spec) {
    const levels = spec.lod != null ? [spec.lod] : spec.lods || config.lods || [0, 1, 2];
    const lods = [];
    let fromKit = false;
    (await Promise.all(levels.map((l) => loadModel(spec, l)))).forEach((r, i) => {
      lods[levels[i]] = r.m;
      fromKit = r.fromKit;
    });
    register(spec, lods, fromKit);
  }
  async function addAll(list) {
    const pre = list.flatMap((s) =>
      (s.lod != null ? [s.lod] : s.lods || config.lods || [0, 1, 2]).map((l) => loadModel(s, l)),
    );
    pre.forEach((p) => p.catch(() => {}));
    for (const s of list) await addInstance(s);
  }
  function register(spec, lods, fromKit) {
    const model = lods.find(Boolean);
    const groups = ['root'];
    const gs = new Set(groups);
    for (const m of lods)
      if (m)
        for (const p of m.parts)
          if (!gs.has(p.group)) {
            gs.add(p.group);
            groups.push(p.group);
          }
    for (const j of model.joints)
      if (!gs.has(j.name)) {
        gs.add(j.name);
        groups.push(j.name);
      }
    let local = spec.matrix
      ? Float32Array.from(spec.matrix)
      : m4(spec.position || [0, 0, 0], spec.quat || A.eulerQuat(spec.rotation), spec.scale ?? 1);
    const parent =
      spec.group != null && byId.get(spec.group) !== undefined && spec.group !== spec.id
        ? config.cleared && spec.shots
          ? pickI(spec.group, { shot: { id: spec.shots[0] } })
          : byId.get(spec.group)
        : null;
    const node = !parent && spec.group != null ? W.byId.get(spec.group) : spec.node || null;
    let socketGroup = null;
    if (parent && spec.socket) {
      const a = parent.model.sockets.find((s) => s.name === spec.socket);
      if (a) {
        const b =
          model.sockets.find((s) => s.name === (spec.ownSocket || 'origin')) ||
          model.sockets.find((s) => s.kind === 'origin');
        local = attachLocal(a, b, !!spec.opposed);
        socketGroup = a.group || 'root';
      }
    }
    swap(spec.replaces, spec.replaceAll ? null : spec.shots);
    for (const r of [].concat(spec.replaces || [])) (ownedBy.get(r) || ownedBy.set(r, new Set()).get(r)).add(spec.id);
    const I = {
      id: spec.id,
      index: instances.length,
      spec,
      model,
      modelName: spec.model,
      lods,
      fromKit,
      groups,
      local,
      parent,
      node,
      socketGroup,
      moving: !!(spec.moving || node?.moving || parent?.moving || spec.shots),
      still: !!(spec.shots && !spec.moving && !node?.moving && (!parent || !parent.moving || parent.still)),
      fit: !!spec.fit,
      shots: spec.shots || null,
      castShadow: spec.castShadow !== false,
      seed: (instances.length * 0.7548776662) % 1,
    };
    I.restPose = model.joints.length ? poseModel(I, spec.joints || {}) : {};
    let pm = parent ? parent.rest : node ? node.rest : null;
    if (parent && socketGroup && parent.restPose[socketGroup]) pm = m4mul(pm, parent.restPose[socketGroup]);
    I.rest = pm ? m4mul(pm, local) : local;
    I.bounds = boundsOf(model.bounds, I.rest);
    I.radius = len(sub(I.bounds.max, I.bounds.min)) / 2;
    I.center = A.mix(I.bounds.min, I.bounds.max, 0.5);
    I.lcenter = A.mix(model.bounds.min, model.bounds.max, 0.5);
    instances.push(I);
    if (!(spec.twin && byId.has(I.id))) byId.set(I.id, I);
    if (spec.variantOf != null)
      (variants.get(spec.variantOf) || variants.set(spec.variantOf, []).get(spec.variantOf)).push(I);
    return I;
  }
  const windows = (shot, id) => {
    let w = shot.effects?.[id];
    if (!Array.isArray(w)) return null;
    return Array.isArray(w[0]) ? w : [w];
  };
  let state = null;
  const S = {
    plan,
    bounds: pb.bounds,
    landmarks: pb.landmarks,
    instances,
    get: (id, f) => (f != null ? pickI(id, normF(f)) : byId.get(id)),
    events: [],
    takes: [],
    kit: kit?.source || kit,
    models: kit?.MODELS || [],
    loadModel: async (name, o = {}) => (await loadModel({ model: name, ...o }, o.lod || 0)).m,
    deformVersion: DEFORM.version,
    frameAt: fAt,
    sites: assembly.sites || [],
    shifts: assembly.shifts || [],
    fitted: assembly.fitted || [],
    active: (id, f) => W.gate(f.shot, id, f.local),
    ramp(id, f, secs = 0.2) {
      const g = W.gate(f.shot, id, f.local);
      const w = windows(f.shot, id);
      if (!g || !w) return g;
      const q = w.find(([a, b]) => f.local >= a && f.local <= b);
      return A.smooth(0, secs, Math.min(f.local - q[0], q[1] - f.local));
    },
    since(id, f) {
      const s = W.windowStart(f.shot, id, f.local);
      return f.local - (s < -1e8 ? 0 : s);
    },
    poseAt(id, t, group) {
      const st = stateFor(typeof t === 'object' ? t : fAt(t));
      return groupPose(st, id, group);
    },
    visibleAt(id, t) {
      const st = stateFor(typeof t === 'object' ? t : fAt(t));
      const I = pickI(id, st.f);
      return I ? st.vis[I.index] : !!W.byId.get(id)?.on;
    },
    socketAt(id, name, t) {
      const st = stateFor(typeof t === 'object' ? t : fAt(t)),
        I = pickI(id, st.f),
        s = I?.model.sockets.find((q) => q.name === name);
      if (!s) return null;
      const m = groupPose(st, I.id, s.group);
      return { ...s, id, position: m4p(m, s.position), forward: norm(m4d(m, s.forward)), up: norm(m4d(m, s.up)) };
    },
    sockets(kind) {
      return instances.flatMap((I) =>
        I.model.sockets
          .filter((s) => !kind || s.kind === kind)
          .map((s) => ({ id: I.id, name: s.name, kind: s.kind, size: s.size })),
      );
    },
    effects(f) {
      return stateFor(normF(f)).effects;
    },
    emitters: [],
    passes: [],
    burns: [],
    replacedIn: (id, f) => gone(id, normF(f)),
    channel(name, f) {
      for (const mv of movers) {
        const c = mv.channel?.(name, f);
        if (c != null) return c;
      }
      return null;
    },
    hideRole(r) {
      hiddenRoles.add(r);
    },
    _drop: new Set(),
    dropLight(id) {
      S._drop.add(id);
    },
    dropPlanLights(kind) {
      S._drop.add(kind + ':');
    },
    solids: { data: new Uint32Array(0), count: 0, stride: 16, materials: [] },
    proxies() {
      return instances.map((I) => ({
        id: I.id,
        moving: I.moving,
        matrix: I.rest,
        bodies: I.model.bodies,
        shapes: I.model.bodies.length
          ? (I.model.bodies.find((b) => b.group === 'root') || I.model.bodies[0]).shapes
          : [{ type: 'box', half: mul(sub(I.model.bounds.max, I.model.bounds.min), 0.5), offset: I.lcenter }],
      }));
    },
    async geometry({ lod = 2, blockout, shot, prefer, skinColor } = {}) {
      const sid = shot?.id ?? (typeof shot === 'number' ? film.shots[shot]?.id : shot),
        sf = sid != null ? { shot: { id: sid } } : null;
      const withPlan = blockout ?? !built,
        ck = lod + '|' + withPlan + '|' + sid + '|' + prefer + '|' + skinColor;
      S._geos ||= {};
      if (S._geos[ck]) return S._geos[ck];
      const covered = new Set();
      if (!sf)
        for (const I of instances)
          if (I.still && I.spec.variantOf == null) for (const r of [].concat(I.spec.replaces || [])) covered.add(r);
      const inGeo = (I) =>
        !I.moving ||
        (I.still &&
          (sf
            ? (!I.shots || I.shots.includes(sid)) && !instGone(I, sf)
            : I.spec.variantOf == null && !((I.rides || I.anchored) && built && config.lighting === 'next')));
      let pickG = inGeo;
      const pf = [].concat(prefer || []).find((p) => film.shots.some((s) => s.id === p)) || [].concat(prefer || [])[0];
      if (pf && !sf) {
        const best = new Map(),
          on = (I) => !I.shots || I.shots.includes(pf),
          rank = (I) => (on(I) ? 0 : I.spec.variantOf == null ? 1 : 2);
        const own = new Map();
        for (const I of instances)
          if (I.still) {
            const k = I.spec.variantOf ?? I.id,
              o = best.get(k);
            if (!o || rank(I) < rank(o)) best.set(k, I);
            if (I.spec.owner && I.shots?.includes(pf))
              (own.get(I.spec.owner) || own.set(I.spec.owner, []).get(I.spec.owner)).push(I);
          }
        const swapped = (I) =>
          !on(I) && (own.get(I.spec.owner) || []).some((J) => !I.shots.some((s) => J.shots.includes(s)));
        pickG = (I) => !I.moving || (I.still && best.get(I.spec.variantOf ?? I.id) === I && !swapped(I));
      }
      const use = instances.filter(pickG).map((I) => [I, I.lods[lod] || I.lods.filter(Boolean).pop()]);
      const masses = withPlan
        ? W.nodes.filter(
            (n) =>
              n.kind === 'mass' &&
              n.mesh.length &&
              !n.moving &&
              !isGone(n) &&
              (!built || inRelief.has(n)) &&
              !(swapped.size && (sf ? nodeGone(n, sf) : covered.has(n.id))) &&
              !(n.emit > 0 && blockout !== 'all'),
          )
        : [];
      let nv = 0,
        ni = 0;
      for (const [, I] of use) {
        nv += I.mesh.positions.length;
        ni += I.mesh.indices.length;
      }
      for (const n of masses) {
        nv += n.mesh.length / 2;
        ni += n.mesh.length / 6;
      }
      const MT = new Float32Array(nv / 3),
        EM = new Float32Array(nv),
        ranges = [];
      const P = new Float32Array(nv),
        C = new Float32Array(nv),
        X = new Uint32Array(ni);
      let o = 0,
        k = 0;
      for (const [I, m] of use) {
        const M = m.mesh,
          R = I.rest,
          quietE = I.spec.yard && m.lights.length > 0;
        if (m.planMasses)
          for (const p of m.parts) ranges.push(massRange(m.planMasses[p.id], k + p.start, p.count, { batch: I.id }));
        else
          ranges.push({
            id: I.id,
            start: k,
            count: M.indices.length,
            model: I.modelName,
            radius: I.radius,
            ...(I.shots ? { shots: I.shots } : {}),
          });
        const look = (pt) => {
          const c = A.FINISH_MEAN[(pt?.finishId ?? 1) & 15] || A.FINISH_MEAN[1],
            tn = pt?.tint || [1, 1, 1],
            em = quietE && pt?.role !== 'lamp' ? [0, 0, 0] : pt?.emit || [0, 0, 0];
          const sk = skinColor && pt && (pt.bounce || pt.skin?.color || pt.fxSurface?.color);
          if (sk && sk.length >= 3 && typeof sk[0] === 'number')
            return [
              pt.skin?.metal ?? pt.fxSurface?.metal ?? (pt.skin?.color ? 0 : c[4]),
              em[0] / Math.PI,
              em[1] / Math.PI,
              em[2] / Math.PI,
              Math.min(1, sk[0]),
              Math.min(1, sk[1]),
              Math.min(1, sk[2]),
            ];
          return [c[4], em[0] / Math.PI, em[1] / Math.PI, em[2] / Math.PI, c[0] * tn[0], c[1] * tn[1], c[2] * tn[2]];
        };
        const tab = Array.from(m.parts, look),
          none = look(undefined),
          Q = M.positions,
          ids = M.partIds;
        for (let i = 0, v = 0; i < Q.length; i += 3, v++) {
          const x = Q[i],
            y = Q[i + 1],
            z = Q[i + 2],
            L = tab[ids[v]] || none,
            w = o + i;
          MT[w / 3] = L[0];
          EM[w] = L[1];
          EM[w + 1] = L[2];
          EM[w + 2] = L[3];
          P[w] = R[0] * x + R[4] * y + R[8] * z + R[12];
          P[w + 1] = R[1] * x + R[5] * y + R[9] * z + R[13];
          P[w + 2] = R[2] * x + R[6] * y + R[10] * z + R[14];
          C[w] = L[4];
          C[w + 1] = L[5];
          C[w + 2] = L[6];
        }
        for (let i = 0; i < M.indices.length; i++) X[k + i] = M.indices[i] + o / 3;
        o += M.positions.length;
        k += M.indices.length;
      }
      for (const n of masses) {
        const R = n.rest,
          d = n.mesh,
          cnt = d.length / 6;
        ranges.push(massRange(n, k, cnt));
        for (let i = 0, j = 0; j < cnt; j++, i += 6, o += 3, k++) {
          const x = d[i],
            y = d[i + 1],
            z = d[i + 2];
          P[o] = R[0] * x + R[4] * y + R[8] * z + R[12];
          P[o + 1] = R[1] * x + R[5] * y + R[9] * z + R[13];
          P[o + 2] = R[2] * x + R[6] * y + R[10] * z + R[14];
          C[o] = n.color[0];
          C[o + 1] = n.color[1];
          C[o + 2] = n.color[2];
          X[k] = o / 3;
        }
      }
      return (S._geos[ck] = {
        positions: P,
        indices: X,
        albedo: C,
        metal: MT,
        emit: EM,
        ranges,
        moving: false,
        solids: S.solids,
      });
    },
  };
  function groupPose(st, id, group) {
    const I = pickI(id, st.f);
    if (!I) {
      const n = W.byId.get(id);
      return n ? st.node(n) : m4id();
    }
    const m = st.root[I.index];
    if (!group) return m;
    const g = I.groups.indexOf(group);
    return g < 0 ? m : st.grp[I.index][g];
  }
  const pairs = new Map(
    (plan.sparks || []).map((s) => {
      const p = s.position || [0, 0, 0];
      let best = null,
        bd = 8;
      for (const [i, l] of (plan.lights || []).entries())
        if (l.group === s.group && (l.kind ? l.kind === 'weld' : s.group != null)) {
          const d = len(sub(l.position || [0, 0, 0], p));
          if (d < bd) {
            bd = d;
            best = l.id ?? 'plan' + i;
          }
        }
      return [s, best];
    }),
  );
  const pairOf = (s) => pairs.get(s) || undefined;
  Object.assign(extraModels, assembly.models || {});
  const specs = [...(plan.instances || [])];
  for (const n of W.nodes)
    if (n.src.model && !assembly.ownPlanModels)
      specs.push({ id: n.id, model: n.src.model, group: n.id, ...(n.src.instance || {}), replaces: [n.id] });
  if (assembly.shifts?.length) {
    for (const s of assembly.shifts) {
      const n = W.byId.get(s.group);
      if (n && s.offset) (n.shifts ||= []).push(s);
    }
    for (const n of W.order)
      if (n.shifts || n.parent?.shifted) {
        const all = n.shifts?.find((q) => !q.shots || film.shots.every((f) => q.shots.includes(f.id)));
        n.shifted = true;
        n.shift = [0, 1, 2].map((k) => (all?.offset[k] || 0) + (n.parent?.shift?.[k] || 0));
        for (let k = 0; k < 3; k++) n.rest[12 + k] += n.shift[k];
        if ((!all && n.shifts) || n.parent?.moving) n.moving = true;
      }
  }
  specs.push(...(assembly.instances || []));
  for (const [sid, hit, ids] of assembly.hideIn || []) {
    swap(
      [
        ...ids,
        ...W.nodes.map((n) => n.id).filter(hit),
        ...specs.map((s) => s.id).filter(hit),
        ...[...(plan.lights || []), ...(plan.sparks || []), ...(plan.links || [])].map((x) => x.id).filter(hit),
      ],
      [sid],
    );
  }
  let yard = null;
  if (assembly.yard) {
    const y = YD.yardInstances(assembly.yard, specs);
    if (y.list.length || y.go || !assembly.yard.model) {
      if (y.list.length && !assembly.yard.drop)
        assembly = {
          ...assembly,
          yard: {
            ...assembly.yard,
            drop: (await loadModel(y.list[0], (config.lods || [2]).at(-1))).m.meta?.yard?.drop,
          },
        };
      for (const d of [].concat(assembly.yard.drop || []))
        for (let k = specs.length; k--;)
          if (specs[k].id === d || specs[k].variantOf === d) swap(specs.splice(k, 1)[0].replaces, null);
      specs.push(...y.list);
      yard = y;
    }
  }
  await addAll(specs);
  if (yard) {
    yard.I = yard.id ? byId.get(yard.id) : null;
    yard.R = YD.recordOf(assembly.yard, yard.I?.model);
    yard.M = yard.I ? yard.I.rest : byId.get(assembly.yard.on ?? 'vessel')?.rest || m4id();
    if (yard.I) {
      const kids = YD.childrenOf(yard.id, [
        ...[].concat(yard.R.instances || []),
        ...[].concat(assembly.yard.instances || []),
      ]);
      await addAll(kids);
      yard.kids = kids.map((k) => byId.get(k.id));
    }
    swap(YD.retired(assembly.yard, yard.R, plan, W), null);
    swap(assembly.yard.hide, null);
    S.yard = YD.furnish(assembly.yard, yard.R, yard.I, yard.M, film, new Set()).record;
    S.yard.children = (yard.kids || []).map((k) => k.id);
  }
  const replace1 = (I, local) => {
    I.local = Float32Array.from(local);
    I.rest = I.node ? m4mul(I.node.rest, I.local) : I.local;
    I.bounds = boundsOf(I.model.bounds, I.rest);
    I.radius = len(sub(I.bounds.max, I.bounds.min)) / 2;
    I.center = A.mix(I.bounds.min, I.bounds.max, 0.5);
  };
  let rig = null;
  if (config.rig !== false && instances.some((I) => I.fit)) {
    for (const I of instances) if (I.fit) I.spec = { ...I.spec };
    rig = prepRig({ plan, film, W, kit, instances, byId, sites: S.sites, place: replace1 });
    for (const I of instances)
      if (I.fit && I.model.joints.length && I.spec.joints) I.restPose = poseModel(I, I.spec.joints);
  }
  const ranked = [];
  const keepOut = assembly.keepOut === false ? [] : [...keepOutSites(plan), ...(assembly.keepOut || [])];
  const stateCache = new Map();
  for (const { create, ctx, order = 0 } of moverMods) {
    if (lean && order === 0) geoAhead(instances.flatMap((I) => I.lods.filter(Boolean)));
    const mv = await create({ ...ctx, scene: S });
    if (!mv) continue;
    Object.assign(extraModels, mv.models || {});
    await addAll(mv.instances || []);
    if (Array.isArray(mv.replaces)) swap(mv.replaces, mv.shots);
    else for (const [sh, ids] of Object.entries(mv.replaces || {})) swap(ids, [sh]);
    S.passes.push(...(mv.passes || []));
    S.burns.push(...(mv.burns || []));
    S.emitters.push(...(mv.emitters || []));
    keepOut.push(...(mv.keepOut ? [].concat(mv.keepOut) : []));
    for (const d of mv.drives || []) {
      const I = byId.get(d) || byId.get(String(d).split('/')[0]);
      if (I) {
        for (const V of [I, ...(variants.get(I.id) || [])]) {
          V.moving = true;
          V.still = false;
          if (planDriven(mv, V)) markNode(V.node);
        }
      } else if (W.byId.has(d)) markNode(W.byId.get(d));
    }
    for (const d of mv.deformers || []) {
      deformers.push({ ...d, kind: d.kind || 'mesh', owner: mv });
      if (d.replace) swap(d.replace, d.shots);
    }
    for (const t of mv.takes || []) {
      swap(t.replaces, t.replaceAll ? null : t.shots);
      if (t.keepOut) keepOut.push(...[].concat(t.keepOut).map((k) => ({ ...k, radius: Math.min(k.radius, 60) })));
    }
    S.events.push(...(mv.events || []));
    S.takes.push(...(mv.takes || []));
    ranked.push([order, mv]);
    ranked.sort((x, y) => x[0] - y[0]);
    movers.length = 0;
    movers.push(...ranked.map((x) => x[1]));
    stateCache.clear();
    S._geos = {};
  }
  function planDriven(mv, I) {
    if (!I.fit || !I.node) return false;
    const s = mv.driveSpace ?? mv.planDrives;
    return s === 'plan' || (Array.isArray(s) && s.includes(I.id));
  }
  function markNode(n) {
    for (const q of W.order) if (q === n || q.parent?.driven) q.driven = q.moving = true;
  }
  for (const I of instances)
    if (I.parent?.moving || I.node?.moving) {
      I.still = I.parent && !I.moving ? !!I.parent.still : !!I.still && (!I.parent || !!I.parent.still);
      I.moving = true;
    }
  const seenIn = (id) => {
    let s = film.shots.map((q) => q.id);
    for (let q = W.byId.get(id); q; q = q.parent) if (q.src.shots) s = s.filter((x) => q.src.shots.includes(x));
    return s;
  };
  for (const [id, set] of swapped)
    if (
      W.byId.has(id) &&
      !instances.some((I) => (I.id === id ? !ownedBy.get(id)?.has(id) : false)) &&
      !underOther(id) &&
      seenIn(id).every((s) => set.has(s))
    ) {
      replaced.add(id);
      swapped.delete(id);
    }
  S.events.sort((a, b) => a.t - b.t);
  S.eventsBetween = (a, b) => S.events.filter((e) => e.t > a && e.t <= b);
  function underOther(id) {
    for (const I of instances)
      if (!ownedBy.get(id)?.has(I.id)) for (let q = I.node; q; q = q.parent) if (q.id === id) return true;
    return false;
  }
  function isGone(n) {
    for (let q = n; q; q = q.parent) if (q.id != null && replaced.has(q.id)) return true;
    return false;
  }
  const planFx = assembly.planEffects === false ? { effects: [], hidden: new Set() } : derivePlanEffects(plan, W);
  const riders = instances.some((I) => I.fit)
    ? jointRiders({ plan, W, instances, replacedBy: (id) => ownedBy.get(id) })
    : [];
  for (const r of riders) {
    const I = r.I;
    if (!I.moving || I.still || I.rides) {
      (I.rides ||= []).push(r.shot);
      I.moving = I.still = true;
    }
    markNode(r.node);
  }
  const launches =
    config.launchMelt && assembly.planEffects !== false
      ? planLaunches({
          plan,
          film,
          W,
          takes: S.takes,
          events: S.events,
          over: assembly.launches || {},
          rider: (id, e) => {
            const r = riders.find((q) => q.node.id === id && q.event === e.id);
            return r && { id: r.I.id, group: r.joint };
          },
          parts: (t) => [
            ...(t.parts || []),
            ...instances.filter((I) => String(I.id).startsWith(t.id + ':')).map((I) => I.id),
          ],
        })
      : [];
  for (const q of launches) swap(q.hide, q.emitter.shots);
  planFx.effects = planFx.effects.filter((e) => !launches.some((q) => q.emitter.event === e.event));
  const launchIn = new Set(launches.flatMap((q) => q.emitter.shots));
  const anim = rig ? animateRig(rig, film, S.takes) : [];
  let yardLights = [];
  if (yard) {
    const Y0 = YD.furnish(assembly.yard, yard.R, yard.I, yard.M, film, launchIn);
    S.yard.furnace = Y0.record.furnace;
    yardLights = Y0.lights;
    yard.effects = Y0.effects;
    if (yard.I && assembly.yard.animate !== false) {
      if (assembly.yard.kit && kit?.driveAt) {
        const D = Y0.drives.filter((d) => d.auto !== false);
        if (D.length) anim.push({ I: yard.I, at: (c, f, o) => Object.assign(o, kit.driveAt(D, c)) });
      } else
        anim.push(
          ...YD.driveRig(
            yard.I,
            Y0.drives.filter((d) => !d.instance),
          ),
        );
      for (const K of yard.kids)
        anim.push(
          ...YD.driveRig(K, [
            ...[].concat(K.model.meta.drives || []).map((d) => (typeof d === 'string' ? { joint: d } : d)),
            ...Y0.drives.filter((d) => d.instance && `${yard.id}.${d.instance}` === K.id),
          ]),
        );
    }
  }
  for (const h of anim.holds || []) if (h.on.index < h.I.index) h.I.heldBy = h;
  for (const a of anim)
    if (!a.I.moving || a.I.still) {
      a.I.moving = a.I.still = a.I.anchored = true;
    }
  const fixed = [
    ...launches.map((q) => q.emitter),
    ...(yard?.effects || []),
    ...(rig ? towPlumes(assembly.effects || [], byId) : assembly.effects || []),
  ];
  const orphans = new Map();
  if (config.dropWeldLights) for (const [s, l] of pairs) if (l != null && s.id != null) orphans.set(l, s.id);
  for (const n of W.nodes)
    if (n.kind === 'mass' && !n.moving && swapped.size && nodeSwapped(n)) n.moving = n.partly = true;
  for (const I of instances)
    if (!I.moving && (swapped.has(I.id) || (I.node && nodeSwapped(I.node)) || I.parent?.moving)) {
      I.moving = true;
      I.still = !I.parent?.moving || !!I.parent.still;
    }
  let masses = W.nodes
    .filter((n) => n.kind === 'mass' && n.mesh.length && !isGone(n) && !planFx.hidden.has(n))
    .map((n) => ({ node: n, matrix: n.rest, moving: n.moving }));
  let relief = { statics: new Uint32Array(0), count: 0, moving: [], skipped: masses.map((m) => m.node.index) };
  if (reliefMod && assembly.relief !== false) {
    relief = reliefMod.buildRelief(plan, masses, { seed, keepOut, ...(assembly.relief || {}) });
    const sk = new Set(relief.skipped || []);
    for (const m of masses) if (!sk.has(m.node.index)) inRelief.add(m.node);
    masses = masses.filter((m) => sk.has(m.node.index));
  }
  const eg = (assembly.emitGain ?? 0.35) * Math.PI;
  {
    const cells = new Map(),
      cs = assembly.cell || 1500;
    for (const { node: n } of masses) {
      if (n.moving) {
        const m = massModel('mass:' + (n.id ?? n.index), [{ n, m: m4id() }], eg);
        register(
          { id: n.id != null && !byId.has(n.id) ? n.id : 'mass:' + n.index, model: m.name, node: n, plan: true },
          [m],
          false,
        );
        continue;
      }
      const p = m4p(n.rest, n.lc),
        k = p.map((v) => Math.floor(v / cs)).join(',');
      if (!cells.has(k)) cells.set(k, { o: p.map((v) => Math.round(v)), items: [] });
      const c = cells.get(k),
        mm = Float32Array.from(n.rest);
      mm[12] -= c.o[0];
      mm[13] -= c.o[1];
      mm[14] -= c.o[2];
      c.items.push({ n, m: mm });
    }
    for (const [k, c] of cells)
      register(
        { id: 'plan:' + k, model: 'plan:' + k, position: c.o, plan: true },
        [massModel('plan:' + k, c.items, eg)],
        false,
      );
  }
  built = true;
  S._geos = {};
  S.keepOut = keepOut;
  for (const s of plan.sparks || [])
    if (!replaced.has(s.id))
      S.emitters.push({
        ...s,
        light: pairOf(s),
        type: 'sparks',
        source: 'plan',
        position: m4p(W.byId.get(s.group)?.rest || m4id(), s.position || [0, 0, 0]),
        direction: norm(m4d(W.byId.get(s.group)?.rest || m4id(), s.direction || [0, 1, 0])),
      });
  S.emitters.push(
    ...planFx.effects.map(({ g, s, ...e }) => ({ ...xform({ ...e }, g.rest), source: 'plan', group: g.id })),
    ...fixed,
  );
  stateCache.clear();
  for (const [i, l] of (plan.links || []).entries()) {
    if (l.id != null && replaced.has(l.id)) continue;
    const c = toneOf(plan, l.tone, 'light');
    deformers.push({
      id: 'link:' + (l.id ?? i),
      kind: 'tube',
      count: Math.max(8, (l.segments || 16) + 1),
      radius: l.radius ?? 0.3,
      finish: 'steel',
      tint: c.map((v) => A.clamp(v / 0.32, 0.3, 2.5)),
      planLink: l,
      ...(l.shots ? { shots: l.shots } : {}),
    });
  }
  const memo = lean && fastOn(config).poseMemo !== false,
    shotsMemo = new Map();
  let movN = null,
    litI = null,
    settled = false;
  const shotMemo = (f) => {
    if (!memo || !settled) return null;
    let c = shotsMemo.get(f.shot);
    if (c !== undefined) return c;
    const s = f.shot;
    movN ||= W.order.filter((n) => n.moving);
    litI ||= instances.filter((I) => I.model.lights.length && I.spec.lights !== false);
    c = {
      gone: new Uint8Array(instances.length),
      fixed: fixed.filter((e) => !e || !e.shots || e.shots.includes(s.id)),
    };
    for (const I of instances)
      c.gone[I.index] = (I.shots && !I.shots.includes(s.id)) || (swapped.size && instGone(I, f)) ? 1 : 0;
    shotsMemo.set(f.shot, c);
    return c;
  };
  function evaluate(f) {
    W.pose(f.shot, f.local);
    const C = memo ? shotMemo(f) : null;
    const N = instances.length;
    const rootW = new Array(N),
      grpW = new Array(N),
      jntW = new Array(N),
      hide = new Uint8Array(N),
      st8 = new Array(N),
      nodeW = new Map();
    let curMv = {},
      wrote = false;
    const put = (id, m) => {
      wrote = true;
      const I = pickI(id, f);
      if (I && I.fit && planDriven(curMv, I)) {
        nodeW.set(I.node.id, m);
      } else if (I) rootW[I.index] = m;
      else if (W.byId.has(id)) nodeW.set(id, m);
    };
    const out = {
      set: (id, p, q, s = 1) => put(id, m4(p, q || A.QI, s ?? 1)),
      setGroup: (id, g, p, q) => {
        wrote = true;
        const I = pickI(id, f);
        if (I) (grpW[I.index] ||= {})[g] = m4(p, q || A.QI);
      },
      setMatrix: (id, g, m) => {
        wrote = true;
        const c = Float32Array.from(m);
        if (g == null) put(id, c);
        else {
          const I = pickI(id, f);
          if (I) (grpW[I.index] ||= {})[g] = c;
        }
      },
      setJoints: (id, v) => {
        wrote = true;
        const I = pickI(id, f);
        if (I) jntW[I.index] = { ...jntW[I.index], ...v };
      },
      hide: (id) => {
        wrote = true;
        const I = pickI(id, f);
        if (I) hide[I.index] = 1;
      },
      setState: (id, s) => {
        const I = pickI(id, f);
        if (I) st8[I.index] = { ...st8[I.index], ...s };
      },
    };
    const st = { f, root: new Array(N), grp: new Array(N), vis: new Uint8Array(N), st8, effects: [], snap: new Map() };
    st.node = (n) => nodeW.get(n.id) || st.snap.get(n) || n.rest;
    const nodeOn = new Map();
    if (C)
      for (const n of movN) {
        st.snap.set(n, n.m instanceof Float32Array ? n.m : Float32Array.from(n.m));
        nodeOn.set(n, swapped.size && n.on && nodeGone(n, f) ? 0 : n.on);
      }
    else {
      for (const n of W.order) if (n.moving) st.snap.set(n, Float32Array.from(n.m));
      for (const n of W.order) if (n.moving) nodeOn.set(n, swapped.size && n.on && nodeGone(n, f) ? 0 : n.on);
    }
    const own = [];
    const ride = () => {
      const of = (I) => (own[I.index] ||= {}),
        c = (f.shot.clock ?? f.shot.start) + f.local;
      for (const a of anim) a.at(c, f, of(a.I));
      for (const r of riders) if (r.shot === f.shot.id) of(r.I)[r.joint] = r.value(st.node(r.node));
    };
    const resolve = () => {
      if (nodeW.size)
        for (const n of W.order)
          if (n.parent && st.snap.has(n) && !nodeW.has(n.id) && n.parent.driven) {
            st.snap.set(n, m4mul(st.node(n.parent), m4mul(A.m4inv(n.parent.m), n.m)));
          }
      if (riders.length || anim.length) ride();
      for (let q = 0; q < N; q++) {
        const I = instances[q],
          i = I.index;
        let on = C
          ? !hide[i] && !C.gone[i]
          : !hide[i] && (!I.shots || I.shots.includes(f.shot.id)) && !(swapped.size && instGone(I, f));
        if (!I.moving) {
          st.root[i] = I.rest;
          st.vis[i] = 1;
          st.grp[i] = I._g ||= I.groups.map((g) => (I.restPose[g] ? m4mul(I.rest, I.restPose[g]) : I.rest));
          continue;
        }
        let m = rootW[i];
        if (!m) {
          let pm = null;
          if (I.parent) {
            const P = I.parent;
            pm = I.socketGroup ? st.grp[P.index][P.groups.indexOf(I.socketGroup)] : st.root[P.index];
            on = on && !!st.vis[P.index];
          } else if (I.node) {
            pm = st.node(I.node);
            if (I.node.moving)
              on = on && !!(swapped.size && ownedBy.size ? I.node.on && !instGone(I, f) : nodeOn.get(I.node));
          }
          if (C && pm) {
            if (I._pm !== pm || I._pl !== I.local) {
              I._pm = pm;
              I._pl = I.local;
              I._m = m4mul(pm, I.local);
            }
            m = I._m;
          } else m = pm ? m4mul(pm, I.local) : I.local;
          if (I.heldBy?.shot === f.shot.id && !rootW[I.heldBy.on.index]) {
            const h = I.heldBy,
              w = h.weight(f.local);
            if (w > 0) m = blendPose(m, m4mul(st.root[h.on.index], h.at ? h.at(f.local) : h.rel), w);
          }
        }
        st.root[i] = m;
        st.vis[i] = on ? 1 : 0;
        const jv = (jntW[i] || own[i]) && { ...I.spec.joints, ...own[i], ...jntW[i] };
        if (I.soft && jv) (st.jv ||= [])[i] = jv;
        const gw = grpW[i];
        if (C && !jv && !gw) {
          if (I._gm !== m || I._gp !== I.restPose) {
            const jp = I.restPose;
            I._gm = m;
            I._gp = jp;
            I._gg = I.groups.map((g) => (jp[g] && g !== 'root' ? m4mul(m, jp[g]) : m));
          }
          st.grp[i] = I._gg;
          continue;
        }
        const jp = jv ? poseModel(I, jv) : I.restPose;
        st.grp[i] = I.groups.map((g) => gw?.[g] || (jp[g] && g !== 'root' ? m4mul(m, jp[g]) : m));
      }
    };
    let resolved = false;
    if (movers.some((m) => m.update)) {
      resolve();
      stateCache.set(key(f), st);
      for (const mv of movers)
        if (mv.update) {
          curMv = mv;
          wrote = false;
          mv.update(f, out);
          if (wrote || !lean || !(C || mv.inert?.(f))) resolve();
        }
      resolved = true;
    }
    if (!resolved) resolve();
    stateCache.set(key(f), st);
    if (C) {
      W.thaw?.(nodeW.size > 0);
      if (nodeW.size || !W.held?.()) for (const [n, m] of st.snap) n.m = m;
    } else if (lean) for (const [n, m] of st.snap) n.m = m;
    else
      for (const n of W.nodes)
        if (st.snap.has(n)) {
          n.m = st.snap.get(n);
        }
    const E = st.effects;
    for (const [i, s] of (plan.sparks || []).entries()) {
      if (gone(s.id, f) || (s.shots && !s.shots.includes(f.shot.id)) || !W.gate(f.shot, s.id, f.local)) continue;
      const g = s.group != null ? W.byId.get(s.group) : null;
      if (g && ((g.moving && !g.on) || nodeGone(g, f))) continue;
      E.push({
        ...s,
        source: 'plan',
        light: pairOf(s),
        id: s.id ?? 'sp' + i,
        type: 'sparks',
        position: W.world(s.group, s.position || [0, 0, 0]),
        direction: W.worldDir(s.group, s.direction || [0, 1, 0]),
        speed: s.speed ?? 8,
        spread: s.spread ?? 0.6,
        count: s.count ?? 60,
        life: s.life ?? 1.2,
        size: s.size ?? 0.15,
        intensity: S.ramp(s.id, f, 0.15),
        since: S.since(s.id, f),
      });
    }
    const push = (e) => {
      if (!e || (e.shots && !e.shots.includes(f.shot.id))) return;
      const r = S.ramp(e.gate ?? e.id, f, e.ramp ?? 0.2);
      if (r <= 0) return;
      const o = { since: S.since(e.gate ?? e.id, f), ...e, intensity: (e.intensity ?? 1) * r };
      if (e.window) {
        const [a, b] = e.window;
        if (f.local < a || f.local > b) return;
        o.since = f.local - a;
        o.intensity *= A.smooth(0, 0.2, Math.min(f.local - a, b - f.local));
        if (e.type === 'weld' && o.progress == null) o.progress = (f.local - a) / (b - a);
      }
      place(o, st);
      if (o.seam && o.type === 'weld') seamPoint(o, f.t);
      if (o.type === 'heat') {
        const I = byId.get(o.instance || o.id);
        if (I) st8[I.index] = { ...st8[I.index], kelvin: o.kelvin };
      }
      E.push(o);
    };
    for (const pf of planFx.effects) {
      const g = pf.g,
        m0 = pf.s;
      if (
        !g.on ||
        nodeGone(g, f) ||
        gone(pf.id, f) ||
        (pf.shots && !pf.shots.includes(f.shot.id)) ||
        pf.proxy?.some((i) => gone(i, f))
      )
        continue;
      const { g: _g, s: _s, ...e } = pf;
      const o = place({ ...e, since: S.since(m0.id, f), intensity: S.ramp(m0.id, f, 0.12), source: 'plan' }, st, g.m);
      if (e.type === 'plume') {
        const w = windows(f.shot, m0.id)?.find(([a, b]) => f.local >= a && f.local <= b);
        if (w) o.burn = { t0: f.shot.start + w[0], t1: f.shot.start + w[1] };
      }
      E.push(o);
    }
    for (const e of C ? C.fixed : fixed) {
      if (e.gate != null && gone(e.gate, f)) continue;
      if (e.attach) {
        const I = pickI(e.attach.id, f);
        if (I && !st.vis[I.index]) continue;
      }
      push(e);
    }
    for (const mv of movers) for (const e of mv.effects?.(f) || []) push(e);
    const L = (st.lights = []);
    const lg = assembly.planLightGain ?? 0.9,
      mg = assembly.modelLightGain ?? 1;
    for (const [li, l] of (plan.lights || []).entries()) {
      if (
        gone(l.id, f) ||
        (l.shots && !l.shots.includes(f.shot.id)) ||
        (orphans.size && gone(orphans.get(l.id ?? 'plan' + li), f)) ||
        !W.gate(f.shot, l.id, f.local) ||
        (l.kind === 'fill' && !assembly.keepFill)
      )
        continue;
      const g = l.group != null ? W.byId.get(l.group) : null;
      if (g && !assembly.keepReplacedLights && nodeGone(g, f)) continue;
      if (g && g.moving && !g.on) continue;
      const R = l.range || 60,
        r = R / 4;
      L.push({
        id: l.id ?? 'plan' + li,
        position: W.world(l.group, l.position || [0, 0, 0]),
        color: mul(l.color || [1, 0.8, 0.6], (l.intensity ?? 1) * lg * r * r * S.ramp(l.id, f, 0.3)),
        range: R,
        radius: r,
        kind: l.kind && l.kind !== 'fill' ? l.kind : 'practical',
        flicker: l.flicker || 0,
        source: 'plan',
        static: !(g?.moving || W.gated.has(l.id) || l.shots),
      });
    }
    if (mg > 0)
      for (const I of C ? litI : instances) {
        if (!st.vis[I.index] || I.spec.lights === false) continue;
        I.model.lights.forEach((l, li) =>
          (l.kind === 'melt' &&
            !l.always &&
            !I.spec.yard &&
            (launchIn.has(f.shot.id) ||
              (I.spec.hide?.includes('melt') && !((yard && !assembly.yard.kit) || config.furnaceGlow)))) ||
          (l.shots && !l.shots.includes(f.shot.id))
            ? 0
            : L.push({
                ...(l.cone
                  ? { direction: norm(m4d(groupPose(st, I.id, l.group), l.direction || [0, -1, 0])), cone: l.cone }
                  : {}),
                ...(l.end ? { end: m4p(groupPose(st, I.id, l.group), l.end) } : {}),
                static: !I.moving || !!I.still,
                id: I.id + ':' + li,
                position: m4p(groupPose(st, I.id, l.group), l.position),
                color: mul(l.color, mg * (st8[I.index]?.emit ?? 1)),
                range: l.range,
                radius: l.radius ?? 0.5,
                kind: l.kind || 'lamp',
              }),
        );
      }
    for (const [li2, l] of [
      ...(assembly.lights || []),
      ...yardLights,
      ...movers.flatMap((mv) => mv.lights?.(f) || []),
    ].entries()) {
      if (l.shots && !l.shots.includes(f.shot.id)) continue;
      const r = S.ramp(l.gate ?? l.id, f, 0.3);
      if (r <= 0) continue;
      const o = place({ ...l, id: l.id ?? 'mv' + li2, position: l.position || l.pos || [0, 0, 0] }, st);
      if (r < 1) o.color = mul(o.color, r);
      L.push(o);
    }
    if (lean) for (const n of st.snap.keys()) n.snapOn = nodeOn.get(n);
    else for (const n of W.nodes) if (st.snap.has(n)) n.snapOn = nodeOn.get(n);
    st.links = deformers.map((d) =>
      d.planLink
        ? ((o) => [o, linkGone(d.planLink, f) ? 0 : W.link(d.planLink, f.shot, f.local, d.count, o)])(
            new Float32Array(d.count * 3),
          )
        : null,
    );
    st.on = nodeOn;
    return st;
  }
  const instGone = (I, f) => {
    const hit = (id) => id != null && swapped.get(id)?.has(f.shot.id) && !ownedBy.get(id)?.has(I.id);
    if (hit(I.id)) return true;
    for (let q = I.node; q; q = q.parent) if (hit(q.id)) return true;
    return false;
  };
  const linkGone = (l, f) =>
    gone(l.id, f) || [l.a, l.b].some((e) => typeof e === 'string' && W.byId.has(e) && nodeGone(W.byId.get(e), f));
  function place(o, st, given) {
    const a = o.attach || {};
    if (!o.attach && !given) return o;
    let m = given;
    if (a.socket) {
      const I = pickI(a.id, st.f),
        s = I?.model.sockets.find((q) => q.name === a.socket);
      if (!s) return o;
      m = m4mul(
        groupPose(st, I.id, s.group),
        new Float32Array([...s.forward, 0, ...s.up, 0, ...A.cross(s.forward, s.up), 0, ...s.position, 1]),
      );
      if (!o.position && !o.a) o.position = [0, 0, 0];
      if (!o.direction && (o.type === 'plume' || o.type === 'vent' || o.type === 'sparks')) o.direction = [1, 0, 0];
      if (o.radius == null && o.type === 'plume') o.radius = s.size;
    } else m ||= groupPose(st, a.id, a.group);
    xform(o, m);
    if (o.seam) o.seam = isList(o.seam) ? o.seam.map((p) => m4p(m, p)) : xform({ ...o.seam }, m);
    for (const k of ['path', 'line'])
      if (isList(o[k]))
        o[k] = o[k].map((p) => (isV(p) ? m4p(m, p) : p && typeof p === 'object' ? xform({ ...p }, m) : p));
    for (const k of ['coils', 'emitters', 'sources'])
      if (isList(o[k]))
        o[k] = o[k].map((p) => (isV(p) ? m4p(m, p) : p && typeof p === 'object' ? xform({ ...p }, m) : p));
    if (o.attach) o.attach = null;
    return o;
  }
  const key = (f) => f.shotIndex + ':' + f.t;
  function normF(f) {
    if (typeof f === 'number') return fAt(f);
    if (f.shot && f.shotIndex != null && f.local != null && f.shot.start != null) return f;
    const si = f.shotIndex ?? (f.shot != null ? film.shots.findIndex((s) => s.id === (f.shot.id ?? f.shot)) : -1);
    return si >= 0 ? fAt(f.t ?? film.shots[si].start + (f.local || 0), si) : fAt(f.t);
  }
  let keepN = lean ? 600 : 24;
  function stateFor(f0) {
    const f = normF(f0);
    const k = key(f);
    let s = stateCache.get(k);
    if (s) return s;
    if (stateCache.size > keepN) stateCache.delete(stateCache.keys().next().value);
    return evaluate(f);
  }
  const lo = [...(W.nodes.some((n) => n.mesh) ? pb.bounds.min : [1e12, 1e12, 1e12])],
    hi = [...(W.nodes.some((n) => n.mesh) ? pb.bounds.max : [-1e12, -1e12, -1e12])];
  for (const I of instances)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], I.bounds.min[k]);
      hi[k] = Math.max(hi[k], I.bounds.max[k]);
    }
  for (const b of [assembly.bounds, relief.bounds])
    if (b)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], b.min[k]);
        hi[k] = Math.max(hi[k], b.max[k]);
      }
  if (lo[0] > hi[0]) {
    lo.fill(-100);
    hi.fill(100);
  }
  S.bounds = assembly.fixedBounds || { min: lo, max: hi };
  const hero = instances
    .filter((I) => !I.spec.adopted && (!I.moving || (I.still && I.spec.variantOf == null)) && !I.spec.plan)
    .sort((a, b) => b.radius - a.radius)
    .slice(0, 4)
    .map((I) => ({ name: I.id, position: I.center, radius: I.radius }));
  const live = pb.landmarks.filter((l) => {
    const n = W.byId.get(l.name);
    return !n || (!isGone(n) && !planFx.hidden.has(n));
  });
  const own = yard ? YD.yardMarks(assembly.yard, yard.R, yard.I, yard.M) : [];
  S.landmarks = assembly.landmarks || [...hero, ...own, ...live].slice(0, 8);
  if (!S.landmarks.length) S.landmarks = [{ name: 'yard', position: A.mix(lo, hi, 0.5), radius: len(sub(hi, lo)) / 2 }];
  const soft = attachSoft({
    S,
    film,
    deformers,
    instances,
    auto: config.softFollow !== false,
    pickI,
    byId,
    stateFor,
    groupPose,
    deformAt,
  });
  stateCache.clear();
  settled = true;
  if (memo) W.freeze?.();
  function deformAt(d, i, st, out, frames) {
    if (d.shots && !d.shots.includes(st.f.shot.id)) return null;
    if (d.planLink) {
      const [o, on] = st.links[i];
      out.set(o);
      return on ? {} : null;
    }
    const r = d.owner.deform(d.id, st.f, out, frames);
    return r === false || r === null ? null : typeof r === 'object' ? r : {};
  }
  return {
    S,
    W,
    instances,
    deformers,
    soft,
    relief,
    hiddenRoles,
    evaluate: stateFor,
    fAt,
    deformAt,
    movers,
    clearCache: () => stateCache.clear(),
    settleCache() {
      keepN = 24;
      while (stateCache.size > 25) stateCache.delete(stateCache.keys().next().value);
    },
  };
}
const isList = (v) => Array.isArray(v),
  isV = (v) => v && typeof v !== 'string' && v.length === 3 && typeof v[0] === 'number';
function xform(o, m) {
  for (const k of ['position', 'center', 'centre', 'end', 'a', 'b', 'from', 'to', 'origin', 'target'])
    if (isV(o[k])) o[k] = m4p(m, o[k]);
  for (const k of ['direction', 'dir', 'normal', 'axis', 'up', 'forward']) if (isV(o[k])) o[k] = norm(m4d(m, o[k]));
  if (o.points && isList(o.points)) o.points = o.points.map((p) => m4p(m, p));
  if (o.velocity && isV(o.velocity)) o.velocity = m4d(m, o.velocity);
  return o;
}
function seamPoint(o, t) {
  let s = o.seam;
  if (!isList(s)) {
    const S0 = s;
    s = S0.points || (S0.a && S0.b ? [S0.a, S0.b] : []);
    if (S0.t1 > S0.t0) {
      o.progress ??= A.clamp((t - S0.t0) / (S0.t1 - S0.t0), 0, 1);
    }
  }
  if (!s.length) return;
  let tot = 0;
  const acc = [0];
  for (let i = 1; i < s.length; i++) acc.push((tot += len(sub(s[i], s[i - 1]))));
  const x = A.clamp(o.progress ?? 0, 0, 1) * tot;
  let i = 1;
  while (i < s.length - 1 && acc[i] < x) i++;
  if (s.length < 2) {
    o.position ||= s[0];
    return;
  }
  o.direction ||= norm(sub(s[i], s[i - 1]));
  o.position ||= A.mix(s[i - 1], s[i], (x - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1]));
}

function keepOutSites(plan) {
  const out = [],
    seen = new Set(),
    put = (center, radius) => {
      const k = center.map(Math.round).join();
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ center, radius });
      }
    };
  for (const s of plan.shots || [])
    for (const w of s.animation?.work || [])
      if (w.a && w.b) put(A.mix(w.a, w.b, 0.5), len(sub(w.a, w.b)) / 2 + 2.5 * (w.size || 3));
  for (const e of plan.events || []) {
    if (!e.position) continue;
    const r = Math.max(
      8,
      ...(e.bodies || []).map((b) => (b.size ? Math.max(...[].concat(b.size)) : 0)),
      e.radius ? e.radius * 4 : 0,
    );
    put(e.position, r);
    if (e.from) put(e.from, r);
  }
  return out;
}

function derivePlanEffects(plan, W) {
  const effects = [],
    hidden = new Set(),
    kids = new Map();
  for (const n of W.nodes)
    if (n.kind === 'mass' && n.parent) (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)).push(n);
  for (const [g, K] of kids) {
    if (
      !W.gated.has(g.id) ||
      !K.every((n) => n.emit > 0 && Array.isArray(n.src.radius) && /^cyl/.test(n.src.shape) && n.color[2] > n.color[0])
    )
      continue;
    const n = K[0],
      L = m4mul(A.m4inv(g.rest), n.rest),
      d = norm(m4d(L, [0, 1, 0]));
    const a = madd(m4p(L, [0, 0, 0]), d, -n.L / 2);
    effects.push({
      g,
      s: g,
      id: g.id,
      type: 'plume',
      position: a,
      direction: d,
      radius: 0.6 * Math.max(...n.src.radius),
      length: K.reduce((t, q) => t + (q.L || 0), 0),
    });
    for (const q of K) hidden.add(q);
  }
  for (const e of plan.events || [])
    if (e.kind === 'melt' && e.from && e.to) {
      const g = W.byId.get(e.stage?.group);
      if (!g) continue;
      const inv = A.m4inv(g.rest),
        own = (e.bodies || []).map((b) => b.id);
      effects.push({
        g,
        s: g,
        id: e.id,
        type: 'melt',
        kind: 'transfer',
        event: e.id,
        a: m4p(inv, e.from),
        b: m4p(inv, e.to),
        radius: e.radius || 1,
        kelvin: 1900,
        tContact: e.tContact,
        shots: [e.shot],
        proxy: own,
      });
    }
  return { effects, hidden };
}
