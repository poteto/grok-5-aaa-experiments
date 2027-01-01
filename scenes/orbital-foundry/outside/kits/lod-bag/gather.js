//
import { norm } from './math.js';

const toL = (m, x, y, z, o, i) => {
  const a = x - m[12],
    b = y - m[13],
    c = z - m[14];
  o[i] = a * m[0] + b * m[1] + c * m[2];
  o[i + 1] = a * m[4] + b * m[5] + c * m[6];
  o[i + 2] = a * m[8] + b * m[9] + c * m[10];
};
const ptL = (m, p) => {
  const o = [0, 0, 0];
  toL(m, p[0], p[1], p[2], o, 0);
  return o;
};
const dirL = (m, d) =>
  norm([
    d[0] * m[0] + d[1] * m[1] + d[2] * m[2],
    d[0] * m[4] + d[1] * m[5] + d[2] * m[6],
    d[0] * m[8] + d[1] * m[9] + d[2] * m[10],
  ]);

/*                                                                      */
export function sampler(C, it, soft) {
  const model = [].concat(it.model)[0],
    d0 = [].concat(it.o?.deform || [])[0];
  if (!model?.mesh) return null;
  if (!d0)
    return {
      model,
      rigid: true,
      at: (t) => {
        const M = C._world(it, t);
        return M && { P: model.mesh.positions, M };
      },
    };
  const { fn, apply, ...r } = typeof d0 === 'function' ? { fn: d0 } : d0,
    f = fn || apply;
  if (typeof f !== 'function') return null;
  const G = soft.extract(model, { kind: 'part', ...(r.parts || r.soft ? {} : { group: 'root' }), ...r });
  if (!G) return null;
  const o = new Float32Array(G.n * 3),
    info = {
      host: it.eid || it.id,
      group: G.group,
      soft: G.soft,
      matrix: null,
      rest: G.rest,
      normals: G.nrm,
      count: G.n,
      bounds: { min: G.bounds.min, max: G.bounds.max },
    };
  return {
    model,
    G,
    at: (t) => {
      const M = C._world(it, t);
      if (!M) return null;
      o.set(G.rest);
      info.matrix = M;
      const res = f(t, o, G.rest, info);
      if (res === false || res === null) return null;
      const P = res && typeof res === 'object' ? soft.evaluate(G, res, o) : o;
      return { P, M: res?.matrix || M, N: res?.normals || null, temp: res?.temp || 0 };
    },
  };
}

/*                                                                                             */
function scatter(mesh, step) {
  const P = mesh.positions,
    I = mesh.indices,
    out = [],
    seen = new Set();
  const put = (x, y, z) => {
    const k = Math.round(x / step) + ',' + Math.round(y / step) + ',' + Math.round(z / step);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(x, y, z);
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const L = Math.max(
      Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]),
      Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]),
      Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2]),
    );
    const n = Math.min(60, Math.max(1, Math.ceil(L / step)));
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const u = i / n,
          v = j / n,
          w = 1 - u - v;
        put(
          P[a] * w + P[b] * u + P[c] * v,
          P[a + 1] * w + P[b + 1] * u + P[c + 1] * v,
          P[a + 2] * w + P[b + 2] * u + P[c + 2] * v,
        );
      }
  }
  return Float32Array.from(out);
}

export function gather(C, it, soft, LP, o = {}) {
  const model = [].concat(it.model)[0],
    mesh = model.mesh,
    nv = mesh.positions.length / 3;
  const S = C.built?.soft || globalThis.__soft?.[C.shot] || {},
    rec = S.rec,
    plan = S.plan;
  const bag = sampler(C, it, soft);
  if (!bag || bag.rigid) return null;
  const dur = C.duration || C.dur || 6,
    B = mesh.positions;
  let R = 0;
  for (let i = 0; i < B.length; i += 3) R = Math.max(R, Math.hypot(B[i], B[i + 1], B[i + 2]));
  const reach = R + 0.1;
  //
  const hz = 30,
    nf = Math.round(dur * hz) + 1,
    load = new Float32Array(nf),
    press = new Float32Array(nf);
  let top = 0;
  for (let f = 0; f < nf; f++) {
    const t = f / hz;
    let s = 0,
      p = 0;
    try {
      if (typeof plan?.sink === 'function') s = plan.sink(t);
      else if (typeof S.bag === 'function') s = (S.bag(t)?.squeeze || 0) / 0.25;
      if (rec?.depth) p = rec.depth[Math.min(rec.nf - 1, Math.round(t * rec.hz))] / (plan?.D || rec.D || 0.1);
      else if (typeof plan?.load === 'function') p = plan.load(t) / (plan.D || 0.1);
      else if (typeof S.bag === 'function') p = (S.bag(t)?.squash || 0) / 0.25;
    } catch {}
    load[f] = Math.max(0, s);
    press[f] = Math.max(0, p);
    top = Math.max(top, load[f], press[f]);
  }
  //
  const near = [];
  for (const q of C.items) {
    if (q === it) continue;
    const id = String(q.id);
    const kind =
      /glove|hand/i.test(id) && /^astro/.test(id)
        ? 0
        : /^astro\.[^.]+$/.test(id)
          ? 1
          : /^astro\..*(forearm|cuff|wrist|arm)/i.test(id)
            ? 1
            : /stow\.frame|frame/i.test(id) && /^soft/.test(id)
              ? 2
              : -1;
    if (kind < 0) continue;
    try {
      const s = sampler(C, q, soft);
      if (!s) continue;
      if (s.rigid) s.pts = scatter(s.model.mesh, kind === 2 ? 0.012 : 0.012);
      else {
        //
        const pick = [];
        for (let i = 0; i < s.G.n; i += kind === 1 ? 3 : 2) pick.push(i * 3);
        s.pick = Int32Array.from(pick);
      }
      near.push({ id, kind, s });
    } catch (e) {
      console.warn('[outside] lod-bag: cannot read ' + id);
    }
  }
  const who = C.crew?.ids?.includes('C') ? 'C' : C.crew?.ids?.[0];
  const info = C.crew?.raw?.lock || C.built?.astro?.lock;
  const sunW = C.over?.sun?.dir || C.sun?.dir || [0, 0, 1];
  const step = o.step ?? 0.25,
    frames = [],
    tmp = [0, 0, 0];
  //
  const T = plan?.T || {},
    rel = Array.isArray(T.free) ? Math.min(...T.free) : (T.off ?? dur * 0.7);
  const times = [];
  for (
    let t = 0;
    t < dur - 0.01;
    t += t >= rel - 0.15 ? (o.stepFast ?? 0.1) : t < (T.hit ?? 2) - 0.2 ? step * 1.5 : step
  )
    times.push(Math.round(t * 30) / 30);
  times.push(Math.floor(dur * 30 - 1) / 30);
  for (const t of times) {
    const b = bag.at(t);
    if (!b) continue;
    const M = Float64Array.from(b.M),
      P = Float32Array.from(B),
      N = mesh.normals ? Float32Array.from(mesh.normals) : null;
    for (let i = 0; i < bag.G.n; i++) {
      const v = bag.G.src[i] * 3;
      P[v] = b.P[i * 3];
      P[v + 1] = b.P[i * 3 + 1];
      P[v + 2] = b.P[i * 3 + 2];
      if (N && b.N) {
        N[v] = b.N[i * 3];
        N[v + 1] = b.N[i * 3 + 1];
        N[v + 2] = b.N[i * 3 + 2];
      }
    }
    const pts = [[], [], []],
      seen = new Set(),
      cell = 0.013;
    for (const { kind, s } of near) {
      let r;
      try {
        r = s.at(t);
      } catch {
        continue;
      }
      if (!r) continue;
      const Q = s.rigid ? s.pts : r.P,
        A = r.M,
        cnt = s.rigid ? Q.length / 3 : s.pick.length;
      for (let q = 0; q < cnt; q++) {
        const i = s.rigid ? q * 3 : s.pick[q];
        const x = Q[i],
          y = Q[i + 1],
          z = Q[i + 2];
        toL(
          M,
          A[0] * x + A[4] * y + A[8] * z + A[12],
          A[1] * x + A[5] * y + A[9] * z + A[13],
          A[2] * x + A[6] * y + A[10] * z + A[14],
          tmp,
          0,
        );
        if (tmp[0] * tmp[0] + tmp[1] * tmp[1] + tmp[2] * tmp[2] > reach * reach) continue;
        const k =
          ((Math.floor(tmp[0] / cell) + 128) * 256 + Math.floor(tmp[1] / cell) + 128) * 256 * 4 +
          (Math.floor(tmp[2] / cell) + 128) * 4 +
          kind;
        if (seen.has(k)) continue;
        seen.add(k);
        pts[kind].push(tmp[0], tmp[1], tmp[2]);
      }
    }
    let arms = null;
    try {
      if (typeof info?.arms === 'function') arms = info.arms(t).map(([w, e]) => [ptL(M, w), ptL(M, e)]);
      else if (who) {
        const J = C.crew.joints(t, who);
        arms = ['L', 'R']
          .filter((s) => J['hand' + s] && J['elbow' + s])
          .map((s) => [ptL(M, J['hand' + s]), ptL(M, J['elbow' + s])]);
      }
    } catch {}
    const cam = C.cam ? C.cam(t) : null;
    frames.push({
      t,
      fast: t >= rel - 0.15,
      P,
      N,
      temp: b.temp,
      glove: Float32Array.from(pts[0]),
      arm: Float32Array.from(pts[1]),
      frame: Float32Array.from(pts[2]),
      arms,
      sun: dirL(M, sunW),
      cam: cam && {
        pos: ptL(M, cam.position),
        fwd: dirL(M, [
          cam.target[0] - cam.position[0],
          cam.target[1] - cam.position[1],
          cam.target[2] - cam.position[2],
        ]),
        up: dirL(M, cam.up || [0, 1, 0]),
        fov: cam.fovY || cam.fov || 40,
      },
    });
  }
  //
  const swing = [],
    fr = near.filter((n) => n.kind === 2);
  if (fr.length)
    for (let t = 0; t < dur; t += 0.1) {
      const b = bag.at(t);
      if (!b) continue;
      const M = Float64Array.from(b.M),
        P = Float32Array.from(B),
        pts = [];
      let ref = null;
      for (let i = 0; i < bag.G.n; i++) {
        const v = bag.G.src[i] * 3;
        P[v] = b.P[i * 3];
        P[v + 1] = b.P[i * 3 + 1];
        P[v + 2] = b.P[i * 3 + 2];
      }
      for (const { s } of fr) {
        let r;
        try {
          r = s.at(t);
        } catch {
          continue;
        }
        if (!r) continue;
        const Q = s.rigid ? s.pts : r.P,
          A = r.M,
          cnt = s.rigid ? Q.length / 3 : s.pick.length;
        if (!ref && s.rigid && fr.length === 1)
          ref = [0, 1, 2, 3]
            .map((k) => {
              const x = k === 1 ? 0.4 : 0,
                y = k === 2 ? 0.4 : 0,
                z = k === 3 ? 0.4 : 0;
              return ptL(M, [
                A[0] * x + A[4] * y + A[8] * z + A[12],
                A[1] * x + A[5] * y + A[9] * z + A[13],
                A[2] * x + A[6] * y + A[10] * z + A[14],
              ]);
            })
            .flat();
        for (let q = 0; q < cnt; q++) {
          const i = s.rigid ? q * 3 : s.pick[q],
            x = Q[i],
            y = Q[i + 1],
            z = Q[i + 2];
          toL(
            M,
            A[0] * x + A[4] * y + A[8] * z + A[12],
            A[1] * x + A[5] * y + A[9] * z + A[13],
            A[2] * x + A[6] * y + A[10] * z + A[14],
            tmp,
            0,
          );
          if (tmp[0] * tmp[0] + tmp[1] * tmp[1] + tmp[2] * tmp[2] <= reach * reach) pts.push(tmp[0], tmp[1], tmp[2]);
        }
      }
      if (pts.length) swing.push({ t, P, frame: Float32Array.from(pts), ref });
    }
  //
  let grips = Array.isArray(LP?.GRIPS)
    ? LP.GRIPS.filter((g) => g?.point).map((g) => ({ p: Array.from(g.point), axis: Array.from(g.axis || [1, 0, 0]) }))
    : null;
  if (grips && !grips.length) grips = null;
  if (!grips && rec?.grip)
    grips = [0, 1].map((m) => ({ p: Array.from(rec.grip.slice(m * 3, m * 3 + 3)), axis: [1, 0, 0] }));
  return {
    dur,
    nv,
    hz,
    load,
    press,
    top,
    frames,
    swing,
    grips: grips || [],
    near: near.map((n) => n.id),
    T: plan?.T ? { ...plan.T } : null,
  };
}
