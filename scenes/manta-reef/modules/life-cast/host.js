import { clamp, mix } from './sim.js';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const frame = (p, f, u) => {
  f = unit(f);
  const r = unit(cross(u || [0, 1, 0], f));
  return { p, f, u: cross(f, r), r };
};

const BELLY = [
  [0.181, 0.221, 0.254, 0.265, 0.271, 0.272, 0.261, 0.242, 0.224, 0.201, 0.172, 0.141, 0.109, 0.074],
  [0.181, 0.221, 0.255, 0.265, 0.271, 0.272, 0.26, 0.241, 0.222, 0.199, 0.169, 0.138, 0.107, 0.071],
  [0.182, 0.223, 0.256, 0.267, 0.272, 0.272, 0.259, 0.239, 0.22, 0.196, 0.167, 0.136, 0.106, 0.07],
  [0.185, 0.226, 0.259, 0.27, 0.274, 0.273, 0.259, 0.237, 0.216, 0.192, 0.162, 0.133, 0.103, 0.067],
  [0.187, 0.229, 0.263, 0.272, 0.275, 0.271, 0.255, 0.232, 0.209, 0.184, 0.155, 0.126, 0.095, 0.057],
  [0.19, 0.232, 0.265, 0.272, 0.273, 0.266, 0.247, 0.222, 0.199, 0.173, 0.143, 0.114, 0.081, 0.038],
  [0.189, 0.23, 0.26, 0.265, 0.263, 0.252, 0.232, 0.206, 0.181, 0.155, 0.125, 0.095, 0.059, 0.003],
];
const bellyDepth = (x, z) => {
  const a = clamp(Math.abs(x) / 0.05, 0, 5.999),
    b = clamp((0.6 - z) / 0.1, 0, 12.999),
    i = Math.floor(a),
    j = Math.floor(b),
    u = a - i,
    v = b - j;
  return mix(mix(BELLY[i][j], BELLY[i][j + 1], v), mix(BELLY[i + 1][j], BELLY[i + 1][j + 1], v), u);
};

export async function hosts(ctx, env) {
  const sh = ctx.shared || {},
    T = env.T,
    flow = env.flow || sh.physics?.flow;
  const perf = globalThis.__xtrperformed,
    P = perf?.bodies ? { bodies: perf.bodies } : sh.physics;
  const fns = perf?.bodies
    ? []
    : [sh.physicsBody, ...[].concat(sh.physicsBodies || []).filter((f) => typeof f === 'function')];
  const own = (fn) => (typeof fn?.skin === 'function' ? { hz: 10, at: (t) => fn.skin(t) } : null);
  const read = (b) => [b.pos || b.position, b.fwd || b.forward, b.up];
  const spanOf = (b, fn) => b.span || fn?.span || (b.radii ? b.radii[0] * 2 : 3.6);
  let nf = 0;
  try {
    nf = flow?.bodyCount?.() || 0;
  } catch (e) {
    nf = 0;
  }
  const flowSkin = (i) => (i < nf && flow.skinAt ? { hz: 8, at: (t) => flow.skinAt(i, t) } : null);
  const sources = {
    physics: () =>
      []
        .concat(P?.bodies?.(0) || [])
        .map((b0, i) => ({
          span: spanOf(b0, fns[i]),
          hz: 20,
          at: (t) => read([].concat(P.bodies(t))[i]),
          skin: own(fns[i]) || flowSkin(i),
        })),
    flow: () =>
      flow?.bodyFrame
        ? Array.from({ length: nf }, (_, i) => ({
            span: flow.bodyFrame(i, 0).span || 3.6,
            hz: 8,
            at: (t) => {
              const b = flow.bodyFrame(i, t);
              return [b.p, b.f, b.u];
            },
            skin: flowSkin(i),
          }))
        : [],
    body: () =>
      typeof fns[0] === 'function'
        ? fns.map((fn) => ({ span: spanOf(fn(0), fn), hz: 20, at: (t) => read(fn(t)), skin: own(fn) }))
        : [],
    mantas: () =>
      Array.isArray(sh.mantas) && typeof sh.mantas[0]?.state === 'function'
        ? sh.mantas.map((M) => ({
            span: M.span || 3.6,
            hz: 20,
            at: (t) => read(M.state(t)),
            skin: M.skinAt ? { hz: 10, at: (t) => M.skinAt(t) } : null,
          }))
        : [],
    plain: () =>
      env.bodies(0).map((b, i) => ({
        span: b.span,
        hz: 20,
        at: (t) => {
          const q = env.bodies(t)[i] || b;
          return [[q.x, q.y, q.z], q.f, q.u];
        },
        skin: null,
      })),
  };
  const order =
    ctx.options?.lifeHost === 'mantas'
      ? ['mantas', 'physics', 'flow', 'body', 'plain']
      : ['physics', 'flow', 'body', 'mantas', 'plain'];
  for (const k of order) {
    try {
      const src = sources[k]();
      if (!src.length) continue;
      const bodies = src.map((s) => body(s, T));
      if (bodies.every((b) => Number.isFinite(b.at(T / 2).p[0])))
        return { bodies, belly: bellyOf(bodies[0]), source: k };
    } catch (e) {}
  }
  return null;
}

function body(s, T) {
  const hz = s.hz,
    n = Math.max(2, Math.floor((T - 0.04) * hz)),
    tab = [],
    scale = s.span / 3.6;
  for (let k = 0; k <= n; k++) {
    const [p, f, u] = s.at(k / hz);
    tab.push(frame(Array.from(p), Array.from(f || [0, 0, 1]), Array.from(u || [0, 1, 0])));
  }
  const end = n / hz,
    w = Math.max(1, Math.round(hz * 0.2));
  const jumps = [],
    seg = [0];
  for (let k = 1; k <= n; k++) {
    const A = tab[k - 1].p,
      B = tab[k].p,
      j = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) * hz > 12;
    if (j) jumps.push(k / hz);
    seg.push(seg[k - 1] + (j ? 1 : 0));
  }
  const vel = (k) => {
    let a = Math.max(0, k - w),
      b = Math.min(n, k + w);
    if (jumps.length) {
      while (seg[a] !== seg[k]) a++;
      while (seg[b] !== seg[k]) b--;
      if (a === b) return [0, 0, 0];
    }
    return [0, 1, 2].map((c) => ((tab[b].p[c] - tab[a].p[c]) * hz) / (b - a));
  };
  const v0 = vel(0),
    v1 = vel(n);
  const at = (t) => {
    if (t <= 0 || t >= end) {
      const A = t <= 0 ? tab[0] : tab[n],
        v = t <= 0 ? v0 : v1,
        e = t <= 0 ? t : t - end;
      return { ...A, p: A.p.map((c, i) => c + v[i] * e), v };
    }
    const x = t * hz,
      k = Math.min(n - 1, Math.floor(x)),
      a = seg[k] === seg[k + 1] ? x - k : 0,
      A = tab[k],
      B = tab[k + 1];
    return { ...frame(lerp3(A.p, B.p, a), lerp3(A.f, B.f, a), lerp3(A.u, B.u, a)), v: vel(k) };
  };
  let raw = null;
  if (s.skin) {
    const sh = s.skin.hz,
      m = Math.max(1, Math.floor(T * sh - 0.99)),
      cache = [];
    const get = (k) => {
      if (cache[k]) return cache[k];
      const t = k / sh,
        S = s.skin.at(t),
        F = at(t),
        o = new Float32Array(S.length);
      for (let j = 0; j + 2 < S.length; j += 3) {
        const d = [S[j] - F.p[0], S[j + 1] - F.p[1], S[j + 2] - F.p[2]];
        o[j] = dot(d, F.r);
        o[j + 1] = dot(d, F.u);
        o[j + 2] = dot(d, F.f);
      }
      return (cache[k] = o);
    };
    try {
      const S0 = get(0);
      if (S0.length >= 9 && Number.isFinite(S0[0]))
        raw = {
          hz: sh,
          m,
          get,
          local(t) {
            const x = clamp(t * sh, 0, m),
              k = Math.min(m - 1, Math.floor(x)),
              a = x - k,
              A = get(k),
              B = get(k + 1);
            if (a < 1e-3 || A.length !== B.length) return A;
            const o = new Float32Array(A.length);
            for (let j = 0; j < A.length; j++) o[j] = A[j] + (B[j] - A[j]) * a;
            return o;
          },
        };
    } catch (e) {
      raw = null;
    }
  }
  let plain = null;
  if (!raw) {
    plain = [];
    for (let a = -7; a <= 7; a++)
      for (const c of [-0.7, 0, 0.6]) {
        const x = a * 0.25,
          h = 0.8 - 0.35 * Math.abs(x);
        plain.push(x * scale, 0, c * h * scale);
      }
  }
  const toWorld = (F, L, o, k0 = 0) => {
    for (let j = 0; j < L.length; j += 3)
      for (let c = 0; c < 3; c++) o[k0 + j + c] = F.p[c] + F.r[c] * L[j] + F.u[c] * L[j + 1] + F.f[c] * L[j + 2];
    return o;
  };
  const extra = [];
  for (const sd of [-1, 1])
    for (const [x, y, z] of [
      [0.3, -0.05, 0.95],
      [0.28, -0.12, 1.08],
      [0.15, -0.25, 0.15],
      [0.15, 0.14, 0.15],
      [0.15, -0.2, 0.5],
      [0.1, -0.15, -0.4],
    ])
      extra.push(sd * x * scale, y * scale, z * scale);
  const skin = (t) => {
    const F = at(t),
      L = raw ? raw.local(t) : plain,
      o = new Float32Array(L.length + extra.length);
    toWorld(F, L, o);
    return toWorld(F, extra, o, L.length);
  };
  return { span: s.span, scale, at, raw, skin, jumps };
}

function bellyOf(b) {
  const sc = b.scale,
    hz = b.raw ? b.raw.hz : 8,
    m = b.raw ? b.raw.m : 1;
  const fit = [0, 1, 2, 3].map(() => new Float64Array(m + 1));
  fit[3].fill(1);
  let zc = 0;
  if (b.raw) {
    const L0 = b.raw.get(0),
      idx = [];
    let near = 1e9;
    for (let j = 0; j < L0.length; j += 3) near = Math.min(near, Math.abs(L0[j]));
    for (let j = 0; j < L0.length; j += 3) if (Math.abs(L0[j]) < near + 0.12 * sc) idx.push(j);
    let len0 = 0;
    const rows = [];
    for (let k = 0; k <= m; k++) {
      const L = b.raw.get(k);
      let my = 0,
        mz = 0;
      for (const j of idx) {
        my += L[j + 1] / idx.length;
        mz += L[j + 2] / idx.length;
      }
      let syz = 0,
        szz = 0;
      for (const j of idx) {
        const dz = L[j + 2] - mz;
        syz += dz * (L[j + 1] - my);
        szz += dz * dz;
      }
      rows.push([my, szz > 1e-4 ? syz / szz : 0, mz, Math.sqrt(szz)]);
      len0 += Math.sqrt(szz) / (m + 1);
      zc += mz / (m + 1);
    }
    rows.forEach(([my, sl, mz, len], k) => {
      fit[0][k] = clamp(my, -0.4 * sc, 0.4 * sc);
      fit[1][k] = clamp(sl, -0.3, 0.3);
      fit[2][k] = clamp(mz - zc, -0.3 * sc, 0.3 * sc);
      fit[3][k] = len0 > 1e-3 ? clamp(len / len0, 0.8, 1.25) : 1;
    });
  }
  let F = b.at(0),
    cur = [0, 0, 0, 1];
  return {
    scale: sc,
    rest: (x, z) => ({ x, y: -bellyDepth(x, z), z }),
    set(t) {
      F = b.at(t);
      const x = clamp(t * hz, 0, m),
        k = Math.min(m - 1, Math.floor(x)),
        a = x - k;
      cur = fit.map((A) => mix(A[k], A[k + 1], a));
      return F;
    },
    at(q, o = [0, 0, 0]) {
      const [hv, sl, sh, st] = cur,
        c = 1 / Math.hypot(1, sl),
        s = sl * c;
      const dz = (q.z * sc - zc) * st,
        y = q.y * sc;
      const lz = zc + sh + dz * c - y * s,
        ly = hv + dz * s + y * c,
        lx = q.x * sc;
      for (let e = 0; e < 3; e++) o[e] = F.p[e] + F.r[e] * lx + F.u[e] * ly + F.f[e] * lz;
      return o;
    },
  };
}
