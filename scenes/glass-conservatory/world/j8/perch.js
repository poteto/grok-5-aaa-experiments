import { P as K, POSE_N, V, solveBones, xfP, makePatch, patchAt } from '../focus/creature/kit/core.js';
import { entries, report, keyOf } from './registry.js';
import { extract, complete, nearest, boxOf } from './mesh.js';
import * as carry from './carry.js';
import { startHeads, takeHeads } from '../../fast/cpu/visit.js';

const KIND = { leaf: 0, petal: 1, stem: 2, other: 3 };
const main = (S, v) => (S[v * 4 + 2] >= 0.5 ? S[v * 4] : S[v * 4 + 1]);

export function perchApi(act, engine = null) {
  const { S, plant, perf } = act.data.crt,
    start = act.start ?? act.data.start ?? 0,
    g = plant.geometry,
    skin = plant.skin,
    bones = plant.bones,
    nb = bones.length;
  const { c, s, o } = S;
  const toWorld = (p) => [c * p[0] + s * p[2] + o[0], p[1] + o[1], -s * p[0] + c * p[2] + o[2]];
  const toStage = (p) => {
    const x = p[0] - o[0],
      z = p[2] - o[2];
    return [c * x - s * z, p[1] - o[1], s * x + c * z];
  };
  const frame = (t) => Math.min(perf.frames - 1, Math.max(0, Math.round((t - start) * perf.fps)));
  const pose = (t) => solveBones(bones, perf.rot, new Float32Array(nb * 12), frame(t) * nb * 3);
  const top = new Int32Array(nb).fill(-1);
  bones.forEach((b, i) => {
    top[i] = b.parent >= 0 && top[b.parent] >= 0 ? top[b.parent] : b.kind === 'head' ? i : -1;
  });
  const heads = [];
  bones.forEach((b, i) => {
    if (top[i] !== i) return;
    const own = [];
    for (let k = 0; k < nb; k++) if (top[k] === i) own.push(k);
    const tris = [];
    for (let t = 0; t < g.index.length; t += 3)
      if (top[main(skin, g.index[t])] === i) tris.push(g.index[t], g.index[t + 1], g.index[t + 2]);
    const box = boxOf(g.position, tris),
      mid = [0, 1, 2].map((k) => (box[k] + box[k + 3]) / 2),
      p = plant.perches.find((q) => q.bone === i);
    const h = p
      ? { id: p.id, bone: i, pos: [...p.pos], normal: [...p.normal], fwd: [...p.fwd], radius: p.radius }
      : {
          id: 'head' + heads.length,
          bone: i,
          pos: [mid[0], box[4] - 0.005, mid[2]],
          normal: [0, 1, 0],
          fwd: [1, 0, 0],
          radius: Math.max(box[3] - box[0], box[5] - box[2]) / 2,
        };
    heads.push({ ...h, bones: own, box, tris: tris.length / 3, touched: false });
  });
  heads.sort(
    (a, b) =>
      ((plant.perches.findIndex((p) => p.bone === a.bone) + 99) % 99) -
      ((plant.perches.findIndex((p) => p.bone === b.bone) + 99) % 99),
  );
  const headOf = (h) => (typeof h === 'string' ? heads.find((q) => q.id === h) : h);
  const patches = new Map();
  const patch = (h) => {
    let q = patches.get(h.bone);
    if (!q) {
      const set = new Set(h.bones);
      q = { ...h, patch: makePatch(g, skin, h, { n: 41, size: h.radius * 2.6, depth: 0.06, keep: (b) => set.has(b) }) };
      patches.set(h.bone, q);
    }
    return q;
  };
  const T = perf.actors[0].track,
    M = new Float32Array(nb * 12),
    feet = [],
    probe = [],
    flight = [];
  const back = (b, p) => {
    const m = b * 12,
      x = p[0] - M[m + 3],
      y = p[1] - M[m + 7],
      z = p[2] - M[m + 11];
    return [
      M[m] * x + M[m + 4] * y + M[m + 8] * z,
      M[m + 1] * x + M[m + 5] * y + M[m + 9] * z,
      M[m + 2] * x + M[m + 6] * y + M[m + 10] * z,
    ];
  };
  const at = (q, k) => [T[q + k], T[q + k + 1], T[q + k + 2]];
  const under = (p) => {
    let best = null,
      bd = 0.08;
    for (const h of heads) {
      const d = V.len(V.sub(xfP(M, h.bone, h.pos), p));
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    return best;
  };
  const fresh = (L, p) => !L.some((f) => V.len(V.sub(f.pos, p)) < 0.002);
  const step = Math.max(1, Math.round(perf.fps / 30));
  for (let f = 0; f < perf.frames; f += step) {
    const q = f * POSE_N,
      t = +(start + f / perf.fps).toFixed(3);
    flight.push([...at(q, K.pos), t]);
    let solved = false;
    const solve = () => {
      if (!solved) {
        solveBones(bones, perf.rot, M, f * nb * 3);
        solved = true;
      }
    };
    for (let k = 0; k < 6; k++) {
      if (T[q + K.grip + k] < 0.98) continue;
      solve();
      const w = at(q, K.feet + k * 3),
        h = under(w);
      if (!h) continue;
      const p = back(h.bone, w),
        Q = patch(h),
        e = V.sub(p, h.pos),
        hit = patchAt(Q, V.dot(e, h.fwd), V.dot(e, V.cross(h.fwd, h.normal)));
      if (!hit || Math.abs(V.dot(V.sub(p, hit.pos), h.normal)) > 0.008) continue;
      h.touched = true;
      if (fresh(feet, p)) feet.push({ pos: p, bone: hit.bone, head: h.id, t });
    }
    if (T[q + K.prob] > 0.9) {
      solve();
      const w = at(q, K.probe),
        h = under(w);
      if (h) {
        const p = back(h.bone, w);
        if (fresh(probe, p)) probe.push({ pos: p, head: h.id, t });
      }
    }
  }
  function select({ kind, bone, head, where } = {}) {
    const kinds = kind == null ? null : new Set([].concat(kind).map((k) => KIND[k] ?? k));
    const bs =
        head != null
          ? new Set([].concat(head).flatMap((h) => headOf(h)?.bones || []))
          : bone != null
            ? new Set([].concat(bone))
            : null,
      L = [];
    for (let t = 0; t < g.index.length; t += 3) {
      const v = g.index[t],
        b = main(skin, v),
        k = Math.round(g.extra[v * 4 + 2]);
      if ((kinds && !kinds.has(k)) || (bs && !bs.has(b))) continue;
      if (where && !where(g.position[v * 3], g.position[v * 3 + 1], g.position[v * 3 + 2], k, b)) continue;
      L.push(t);
    }
    return extract(g, L, { skin: [skin, 4] });
  }
  let near = null;
  function bind(G, { bone, from } = {}) {
    const P = G.position,
      n = P.length / 3,
      out = new Float32Array(n * 4);
    if (bone != null) {
      for (let v = 0; v < n; v++) out.set([bone, bone, 1, 0], v * 4);
      return out;
    }
    const src = from
      ? typeof from === 'object' && from.geometry
        ? from
        : select(typeof from === 'string' ? { head: from } : from)
      : { geometry: g, skin };
    const f = from ? nearest(src.geometry.position, 0.01) : (near ||= nearest(g.position, 0.015));
    for (let v = 0; v < n; v++) {
      const u = f(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      for (let k = 0; k < 4; k++) out[v * 4 + k] = src.skin[u * 4 + k];
    }
    return out;
  }
  return {
    engine,
    tune: engine?.options?.tune || {},
    plant,
    bones,
    heads,
    feet,
    probe,
    flight,
    events: act.timing || act.data.timing,
    start,
    eye: S.act?.eye,
    sun: S.act?.sun,
    select,
    bind,
    toWorld,
    toStage,
    pose,
    surface: (h, a, c2) => patchAt(patch(headOf(h)), a, c2),
  };
}

export function contact(A, meshes) {
  const out = [];
  for (const h of A.heads) {
    const F = A.feet.filter((f) => f.head === h.id);
    if (!F.length) continue;
    const size = h.radius * 2.6,
      n = 81,
      top = new Float32Array(n * n).fill(-1);
    for (const m of meshes) {
      const q = makePatch(m.geometry, m.skin, h, { n, size, depth: 0.06 });
      for (let i = 0; i < top.length; i++) if (q.h[i] > top[i]) top[i] = q.h[i];
    }
    const Q = { ...h, patch: { n, size, h: top, b: new Int16Array(n * n) } },
      r = V.cross(h.fwd, h.normal);
    for (const f of F) {
      const e = V.sub(f.pos, h.pos),
        hit = patchAt(Q, V.dot(e, h.fwd), V.dot(e, r));
      out.push(hit ? V.dot(V.sub(f.pos, hit.pos), h.normal) * 1000 : null);
    }
  }
  const ok = out
      .filter((v) => v != null)
      .map(Math.abs)
      .sort((a, b) => a - b),
    r1 = (v) => (v == null ? null : +v.toFixed(2));
  return {
    feet: out.length,
    missed: out.length - ok.length,
    medianMm: r1(ok[ok.length >> 1]),
    p90Mm: r1(ok[Math.floor(ok.length * 0.9)]),
    maxMm: r1(ok.at(-1)),
  };
}

const perchWants = (engine) => {
  const tune = engine?.options?.tune || {};
  return !tune.perchdev && entries(tune).some((e) => e.perch && e.headsAhead);
};
export function perchAhead(act, engine) {
  if (perchWants(engine)) {
    startHeads(act);
    return true;
  }
  return false;
}
export async function perchMeshes(act, engine, look = {}) {
  const tune = engine?.options?.tune || {},
    jobs = entries(tune).filter((e) => e.perch);
  if (!jobs.length) return null;
  const made = await takeHeads(act);
  const A = perchApi(act, engine),
    plant = act.data.crt.plant,
    nb = plant.bones.length;
  let res = null;
  for (const e of jobs) {
    const st = report(engine, e),
      t0 = performance.now();
    try {
      const r = await e.perch({ ...A, look: { ...look }, ...(made && e.headsAhead ? { headsMade: made } : {}) });
      if (!r) continue;
      const list = (r.meshes || [r])
        .filter((m) => m?.geometry?.index?.length)
        .map((m, i) => {
          const what = `perch ${keyOf(e)}[${i}]`,
            G = complete(m.geometry, what, [0.6, 1, 1, 0.3]),
            n = G.position.length / 3;
          const skin = m.skin
            ? m.skin instanceof Float32Array
              ? new Float32Array(m.skin)
              : Float32Array.from(m.skin)
            : A.bind(G);
          if (skin.length !== n * 4) throw new Error(`${what}: skin needs 4 values per vertex`);
          for (let v = 0; v < n; v++) {
            const a = skin[v * 4],
              b = skin[v * 4 + 1];
            if (!(a >= 0 && a < nb && b >= 0 && b < nb)) throw new Error(`${what}: bone out of range at vertex ${v}`);
          }
          const atlas = m.atlas === undefined ? (r.atlas === undefined ? plant.atlas : r.atlas) : m.atlas;
          const lod = carry.placed(
            carry.record('perch', e, carry.merge(e.dlod, r.meshes ? r.dlod : undefined, m.dlod), m.geometry),
            null,
            (g) => carry.levelOf(g, (x) => complete(x, what, [0.6, 1, 1, 0.3])),
            G,
          );
          return {
            name: m.name || `${plant.name}-${keyOf(e)}-${i}`,
            geometry: carry.dress(G, lod),
            j8dlod: lod,
            skin,
            atlas:
              atlas && atlas !== plant.atlas
                ? { color: '../../j8/' + atlas.color, data: '../../j8/' + atlas.data }
                : atlas,
            look: { ...look, ...(r.look || {}), ...(m.look || {}) },
          };
        });
      if (!list.length) throw new Error('perch returned no geometry');
      st.perch = {
        removed: plant.geometry.index.length / 3,
        added: list.reduce((s, m) => s + m.geometry.index.length / 3, 0),
        contact: contact(A, list),
        was: contact(A, [plant]),
        ms: Math.round(performance.now() - t0),
      };
      st.removed += st.perch.removed;
      st.added += st.perch.added;
      res = list;
    } catch (err) {
      st.error = String(err?.message || err);
      if (tune.hstrict) throw err;
      console.warn(`j8 perch ${keyOf(e)} skipped: ` + (err?.stack || err));
    }
  }
  return res;
}

export async function perchView(plantView, engine, act, look) {
  const { S, plant } = act.data.crt,
    list = await perchMeshes(act, engine, look);
  if (!list) return plantView(engine, plant, S, look);
  const V_ = [];
  for (const m of list) {
    const v = await plantView(
      engine,
      { ...plant, name: m.name, geometry: m.geometry, skin: m.skin, atlas: m.atlas },
      S,
      m.look,
    );
    V_.push(v);
    try {
      if (v?.obj) {
        const lod = carry.follow(m.j8dlod, v.obj.geometry, (P) => nearest(P, 0.01));
        carry.attach(engine, v.obj, lod);
        carry.mend(engine, 'perch', v.obj.name, lod);
      }
    } catch (err) {
      console.warn('j8 perch: ' + err);
    }
  }
  return {
    obj: V_[0].obj,
    objs: V_.map((v) => v.obj),
    update: (...a) => V_.forEach((v) => v.update(...a)),
    tune: (a) => V_.forEach((v) => v.tune(a)),
    tune2: (a) => V_.forEach((v) => v.tune2(a)),
    dispose: () => V_.forEach((v) => v.dispose()),
  };
}
