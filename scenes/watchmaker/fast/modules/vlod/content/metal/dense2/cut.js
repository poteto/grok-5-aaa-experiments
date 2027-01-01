const SIZE = { positions: 3, normals: 3, uvs: 2, uvs2: 2, colors: 4, tangents: 4 };
function runs(I, G, Mk, n, K) {
  const C = n * K,
    cnt = new Uint32Array(C + 1),
    T = I.length / 3;
  for (let t = 0; t < T; t++) cnt[G[t] * K + (Mk[t] & (K - 1)) + 1]++;
  for (let q = 0; q < C; q++) cnt[q + 1] += cnt[q];
  const at = cnt.slice(0, C),
    O = new Uint32Array(I.length);
  for (let t = 0; t < T; t++) {
    const o = at[G[t] * K + (Mk[t] & (K - 1))]++ * 3;
    O[o] = I[t * 3];
    O[o + 1] = I[t * 3 + 1];
    O[o + 2] = I[t * 3 + 2];
  }
  return { O, cnt, K };
}
const tags = (t) => {
  const n = t.length / 2;
  return [t.subarray(0, n), t.subarray(n)];
};
export function join(A, B, ta, tb, base, info, inner, all) {
  const n = info.groups.length,
    d = {},
    nv = A.positions.length / 3,
    nb = B.positions.length / 3;
  const ns = info.shots.length,
    K = 1 << ns,
    W = ns + 1;
  const extra = inner ? inner.positions.length / 3 : 0;
  for (const k in SIZE) {
    const s = SIZE[k];
    if (all && !inner) {
      d[k] = all[k];
      continue;
    }
    d[k] = new Float32Array((nv + nb + extra) * s);
    d[k].set(A[k]);
    d[k].set(B[k], nv * s);
    if (inner) d[k].set(inner[k], (nv + nb) * s);
  }
  d.indices = A.indices;
  const IB = new Uint32Array(B.indices.length);
  for (let i = 0; i < IB.length; i++) IB[i] = B.indices[i] + nv;
  const L = [runs(A.indices, ...tags(ta), n, K), runs(IB, ...tags(tb), n, K)];
  const N = new Uint32Array(n * 3 * W);
  const add = (g, l, m, c) => {
    const o = (g * 3 + l) * W;
    N[o + ns] += c;
    for (let s = 0; s < ns; s++) if (m & (1 << s)) N[o + s] += c;
  };
  for (let g = 0; g < n; g++)
    for (let l = 0; l < 2; l++)
      for (let m = 0; m < K; m++) {
        const c = L[l].cnt[g * K + m + 1] - L[l].cnt[g * K + m];
        if (c) add(g, l, m, c);
      }
  let nbk = 0;
  for (let t = 0; t < base.G.length; t++)
    if (base.G[t] < n) {
      add(base.G[t], 2, base.M[t], 1);
      nbk++;
    }
  if (inner) {
    const I = new Uint32Array(nbk * 3),
      G = new Uint8Array(nbk),
      M = new Uint8Array(nbk);
    let q = 0;
    for (let t = 0; t < base.G.length; t++)
      if (base.G[t] < n) {
        for (let j = 0; j < 3; j++) I[q * 3 + j] = base.I[t * 3 + j] + nv + nb;
        G[q] = base.G[t];
        M[q++] = base.M[t];
      }
    L.push(runs(I, G, M, n, K));
  }
  return { mesh: d, mid: IB, L, N, n, W, base: inner ? null : base, inner: !!inner };
}
const cost = (J, g, s, a, l0, l1) => {
  const c0 = J.N[(g * 3 + l0) * J.W + s],
    c1 = J.N[(g * 3 + l1) * J.W + s];
  return 0.004 + (Math.max(0, c1 - c0) / 1000) * 0.012 + (l0 === 2 ? a * 1.6 + (c1 / 1000) * 0.003 : 0);
};
const RUNGS = [
  [0, 0],
  [0.5, 0],
  [0.8, 1],
  [1.25, 0.72],
  [1.75, 0.52],
  [2.45, 0.38],
  [3.4, 0.28],
];
function plan(J, info, k, budget, s, least, share) {
  const { N, n, W } = J,
    G = info.groups,
    cnt = (g, l) => N[(g * 3 + l) * W + s],
    w = (g) => G[g].w[k] || 0;
  const total = (P) => {
    let t = 0;
    for (let g = 0; g < n; g++) if (P[g] < 2 || J.inner) t += cnt(g, P[g]);
    return t;
  };
  const c1 = (g) => cost(J, g, s, G[g].a[k], 2, 1),
    c0 = (g) => cost(J, g, s, 0, 1, 0);
  const rate = (g) => w(g) / Math.sqrt(c1(g));
  const order = [...Array(n).keys()]
    .filter((g) => w(g) > least && cnt(g, 1) > 0)
    .sort((a, b) => rate(b) - rate(a) || a - b);
  const P = new Uint8Array(n).fill(2);
  let spent = 0;
  for (const g of order) {
    const c = c1(g);
    if (spent + c <= budget * share) {
      P[g] = 1;
      spent += c;
    }
  }
  const up = order.filter((g) => P[g] === 1).sort((a, b) => w(b) / Math.sqrt(c0(b)) - w(a) / Math.sqrt(c0(a)) || a - b);
  for (const g of up) {
    const c = c0(g);
    if (spent + c <= budget) {
      P[g] = 0;
      spent += c;
    }
  }
  for (const g of order)
    if (P[g] === 2) {
      const c = c1(g);
      if (spent + c <= budget) {
        P[g] = 1;
        spent += c;
      }
    }
  const out = [];
  const F = new Uint8Array(n).fill(2),
    F2 = P.slice();
  for (let g = 0; g < n; g++)
    if (w(g) > least * 0.3 && cnt(g, 0) > 0) {
      F[g] = 0;
      F2[g] = P[g] < 2 ? 0 : 1;
    }
  out.push(F, F2, P);
  const spend = (P) => {
    let t = 0;
    for (let g = 0; g < n; g++) if (P[g] < 2) t += c1(g) + (P[g] ? 0 : c0(g));
    return t;
  };
  let prev = P,
    last = total(P),
    paid = spend(P);
  for (let r = 3; r < RUNGS.length; r++) {
    const f = RUNGS[r][1] / RUNGS[r - 1][1],
      Q = prev.slice(),
      want = last * f,
      owe = paid * f;
    let t = last,
      m = paid;
    const steps = [];
    for (const g of order) {
      if (Q[g] === 0) steps.push([(w(g) * 0.3) / (c0(g) + 0.02), g, 1]);
      if (Q[g] < 2) steps.push([w(g) / (c1(g) + 0.01), g, 2]);
    }
    steps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [, g, l] of steps) {
      if (t <= want && m <= owe) break;
      if (Q[g] >= l) continue;
      const d = cnt(g, Q[g]) - (l === 2 && !J.inner ? 0 : cnt(g, l));
      if (d <= 0 && l === 1) continue;
      if (t - d <= 0) continue;
      m -= l === 1 ? c0(g) : c1(g) + (Q[g] ? 0 : c0(g));
      Q[g] = l;
      t -= d;
    }
    out.push(Q);
    prev = Q;
    last = t;
    paid = m;
  }
  return out;
}
function standIn(r, g, cap) {
  const gl = r.gl,
    b = gl.createBuffer(),
    m = Object.create(g);
  r.state.bindVAO(null);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cap * 4, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  r.state.reset();
  m.base = g;
  m.vlodBuf = b;
  m.indexCount = 0;
  m.drawRange = [0, 0];
  m.cpu = null;
  m.bytes = 0;
  return m;
}
function fill(r, m, buf, n) {
  const gl = r.gl;
  r.state.bindVAO(null);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.vlodBuf);
  if (n) gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, buf, 0, n);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  r.state.reset();
  m.indexCount = n;
  m.drawRange[1] = n;
}
function put(R, g, bit, buf, o) {
  const c = R.cnt,
    K = R.K,
    q = g * K;
  if (!bit) {
    const a = c[q] * 3,
      b = c[q + K] * 3;
    for (let i = a; i < b; i++) buf[o++] = R.O[i];
    return o;
  }
  for (let m = 1; m < K; m++)
    if (m & bit) {
      const b = c[q + m + 1] * 3;
      for (let i = c[q + m] * 3; i < b; i++) buf[o++] = R.O[i];
    }
  return o;
}
export function canSplit(env) {
  const rt = globalThis.__vlod,
    X = rt && rt.inner;
  return !!(X && X.S && X.D && typeof env.renderer._drawItem === 'function');
}
const held = (v, A) => {
  if (!v || typeof v !== 'object') return false;
  const h = v[A.id] !== undefined ? v[A.id] : (v[A.team] ?? v['*']);
  return !!h && typeof h === 'object';
};
export function cutter(env, J, info, o) {
  const rt = globalThis.__vlod,
    r = env.renderer,
    cfg = env.cfg;
  if (!rt || !('view' in rt) || !r || !r.gl || !cfg) return null;
  const { n, L, base, inner } = J,
    X = rt.inner || {},
    S = X.S || null;
  const shots = info.shots,
    ns = shots.length,
    shareOf = (s) => (o.share && o.share[s]) || 0.8;
  const plans = shots.map((s, k) =>
    plan(J, info, k, o.budget[s] || 1, ns, (o.least && o.least[s]) || 0.0006, shareOf(s)),
  );
  const worth = info.groups.map((g) => Math.max(0, ...g.w)),
    rank = [...Array(n).keys()].sort((a, b) => worth[a] - worth[b] || a - b);
  const leave = new Float32Array(n),
    near = new Float32Array(n);
  let acc = 0;
  const all = J.mid.length / 3;
  rank.forEach((g) => {
    const c = J.N[(g * 3 + 1) * J.W + ns];
    acc += c;
    const u = (acc - c / 2) / Math.max(all, 1);
    leave[g] = o.from + (o.to - o.from) * (0.04 + 0.96 * u);
    near[g] = o.e1 * (0.75 + 0.4 * u);
  });
  const cap = Math.max(L[0].O.length, L[1].O.length) + (inner ? L[2].O.length : 0);
  const buf = new Uint32Array(cap),
    buf2 = inner ? null : new Uint32Array(base.I.length);
  const pick = new Uint8Array(n).fill(9),
    want = new Uint8Array(n);
  let list = null,
    back = null,
    A0 = null,
    lastK = -2,
    lastR = -1,
    top = 0,
    on = false,
    n2 = 0;
  const caches = new Map();
  let cache = null,
    free = [];
  const cacheFor = (key) => {
    let c = caches.get(key);
    if (c) return c;
    if (key < 0 && free.length > 40) {
      const [k0, c0] = free.shift();
      caches.delete(k0);
      for (const m of c0.values()) if (m && m !== back && X.D.drop) X.D.drop(m);
    }
    c = new Map();
    caches.set(key, c);
    if (key < 0) free.push([key, c]);
    return c;
  };
  const hook = (A) => {
    const next = r._drawItem,
      node = A.node;
    r._drawItem = function (it, pass, lis) {
      if (it.node !== node || !on || A0.now !== list || pass === 'shadow' || !n2 || A0.restIdx !== base.rest)
        return next.call(this, it, pass, lis);
      const r0 = A0.rest,
        c0 = A0.rests;
      A0.rest = back;
      A0.restIdx = back.cpu;
      A0.rests = cache;
      try {
        return next.call(this, it, pass, lis);
      } finally {
        A0.rest = r0;
        A0.restIdx = base.rest;
        A0.rests = c0;
      }
    };
  };
  const build = (bit, key) => {
    let a = 0;
    for (let g = 0; g < n; g++) {
      const l = (pick[g] = want[g]);
      if (l < 2 || inner) a = put(L[l], g, bit, buf, a);
    }
    fill(r, list, buf, a);
    if (back) {
      const I = base.I,
        G = base.G,
        M = base.M;
      let b = 0;
      n2 = 0;
      for (let t = 0; t < G.length; t++) {
        const g = G[t];
        if (g < n) {
          if (pick[g] < 2 || (bit && !(M[t] & bit))) continue;
          n2++;
        }
        buf2[b++] = I[t * 3];
        buf2[b++] = I[t * 3 + 1];
        buf2[b++] = I[t * 3 + 2];
      }
      if (n2) {
        fill(r, back, buf2, b);
        back.cpu = buf2.subarray(0, b);
        cache = cacheFor(key);
      }
    }
  };
  const update = (t, s, A) => {
    on = false;
    const v = rt.view;
    if (!v || cfg.mode !== 'live' || cfg.level != null || A.idle || !A.lists || A.lists.length < 3) return;
    const shot = S && S.shot && !S.offPath ? S.shot : null;
    if (!list) {
      list = standIn(r, A.gpu, cap);
      A0 = A;
      if (!inner) {
        base.rest = A.restIdx;
        back = standIn(r, A.cage, buf2.length);
        hook(A);
      }
    }
    const tau = A.tauNow > 0 ? A.tauNow / (A.tau || o.tau || 1) : cfg.tau || 1;
    const k = shot ? shots.indexOf(shot) : -1;
    if (k >= 0) {
      if (A.desc.schedule && A.desc.schedule[shot] != null) return;
      if (held(cfg.shots && cfg.shots[shot], A) || (cfg.solved !== false && X.SOLVED && held(X.SOLVED[shot], A)))
        return;
      let q = 0;
      while (q + 1 < RUNGS.length && tau >= RUNGS[q + 1][0]) q++;
      if (k !== lastK || q !== lastR) {
        lastK = k;
        lastR = q;
        want.set(plans[k][q]);
        build(0, k * 16 + q);
        top = want.includes(0) ? 0 : 1;
      }
      A.level = top;
    } else {
      if (shot || A.how === 'away' || !A.mm) return;
      const e = A.allowed > 0 ? A.allowed : A.mm * tau;
      if (e >= o.to) {
        A.level = 2;
        A.now = A.lists[2];
        return;
      }
      let same = lastK === -1,
        key = 7;
      for (let g = 0; g < n; g++) {
        const l = e >= leave[g] ? 2 : e >= near[g] ? 1 : 0;
        want[g] = l;
        key = (key * 3 + l) % 1e9;
        if (l !== pick[g]) same = false;
      }
      if (!same) {
        lastK = -1;
        build(0, -1 - key);
      }
      if (A.level >= 2) A.level = 1;
    }
    if (!list.indexCount) {
      A.level = 2;
      A.now = A.lists[2];
      return;
    }
    A.now = list;
    on = true;
  };
  return {
    update,
    plans,
    release() {
      J.mesh = null;
      J.mid = null;
    },
  };
}
