export const PART = {
  none: 0,
  wokIn: 1,
  wokOut: 2,
  rim: 3,
  neck: 4,
  saddle: 5,
  rivet: 6,
  ferrule: 7,
  loop: 8,
  wood: 9,
  cupIn: 10,
  cupOut: 11,
  lip: 12,
  shaft: 13,
  collar: 14,
  lwood: 15,
  cast: 16,
  well: 17,
  jet: 18,
};

const SPEC = {
  1: [2.3, 4, 1.6],
  2: [3.0, 4, 1.6],
  3: [2.8, 4, 1.8],
  4: [3.0, 8, 1.6],
  5: [3.0, 2, 1.4],
  6: [1.2, 2, 1.4],
  7: [2.5, 8, 1.4],
  8: [2.8, 2, 1.4],
  9: [3.5, 4, 1.6],
  10: [1.5, 2, 1.4],
  11: [1.5, 2, 1.4],
  12: [2.0, 2, 1.4],
  13: [3.0, 4, 1.4],
  14: [3.0, 4, 1.4],
  15: [3.5, 8, 1.6],
  16: [5.0, 4, 2.0],
  17: [12, 2, 1.6],
  18: [6, 1, 1.2],
};
export const GROUP = {
  1: 'wok',
  2: 'wok',
  3: 'rim',
  4: 'joint',
  5: 'joint',
  6: 'joint',
  7: 'joint',
  8: 'joint',
  9: 'handle',
  10: 'ladle',
  11: 'ladle',
  12: 'ladle',
  13: 'ladle',
  14: 'ladle',
  15: 'ladleHandle',
  16: 'burner',
  17: 'burner',
  18: 'burner',
};

const PLAIN = new Set([1, 2, 10, 11]);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => Math.hypot(a[0], a[1], a[2]),
  nrm = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function classify(v, o, B) {
  const f = v[o + 3],
    m = Math.round(v[o + 11]),
    wear = v[o + 15],
    wet = v[o + 16],
    aux = v[o + 17];
  if (v[o + 7] !== f) return 0;
  if (f === 1) {
    if (m === 10) return wear > 0.5 ? 0 : 1;
    if (m === 11) return 2;
    if (m === 28) return 3;
    if (m === 17) return 9;
    if (m === 12) return v[o + 2] > 0 ? 8 : 4;
    if (m === 13) return 6;
    return 0;
  }
  if (f === 2) {
    if (m === 17) return 15;
    if (m === 27) return wear > 0.6 ? 13 : wet > 0.5 ? 12 : aux > 0.5 ? 10 : 11;
    return 0;
  }
  if (f === 0 && m === 15 && B) {
    const r = Math.hypot(v[o] - B.x, v[o + 2] - B.z);
    if (r > (B.well || 0.2) + 0.05) return 0;
    if (wear > 0.99 && aux === 0) return 0;
    if (aux > 0.3) return 18;
    return 16;
  }
  return 0;
}

export function buildMesh(G, n, K, opt = {}) {
  const v = G.v,
    I = G.idx,
    D = K.drive,
    B = D.burner,
    W = D.shape || { R: 0.21, D: 0.115, K: 0.115 / 0.0441 };
  const P = (i) => [v[i * 20], v[i * 20 + 1], v[i * 20 + 2]],
    N = (i) => [v[i * 20 + 4], v[i * 20 + 5], v[i * 20 + 6]];
  let nv = 0;
  for (let i = 0; i < n; i++) if (I[i] >= nv) nv = I[i] + 1;
  const runs = [];
  let cur = null;
  for (let i = 0; i < n; i += 3) {
    const a = I[i],
      b = I[i + 1],
      c = I[i + 2],
      lo = Math.min(a, b, c),
      hi = Math.max(a, b, c),
      o = a * 20,
      key = v[o + 3] * 64 + v[o + 11];
    if (!cur || cur.key !== key || lo > cur.hi || hi < cur.lo) {
      cur = { key, lo, hi, i0: i, i1: i };
      runs.push(cur);
    }
    if (lo < cur.lo) cur.lo = lo;
    if (hi > cur.hi) cur.hi = hi;
    cur.i1 = i + 3;
  }
  const rivets = [];
  for (const r of runs) {
    r.part = classify(v, I[r.i0] * 20, B);
    if (PLAIN.has(r.part)) r.part = 0;
    if (!r.part) continue;
    const lo = [9, 9, 9],
      hi = [-9, -9, -9];
    for (let i = r.lo; i <= r.hi; i++)
      for (let k = 0; k < 3; k++) {
        const x = v[i * 20 + k];
        if (x < lo[k]) lo[k] = x;
        if (x > hi[k]) hi[k] = x;
      }
    r.min = lo;
    r.max = hi;
    r.c = mul(add(lo, hi), 0.5);
    r.ext = sub(hi, lo);
    if (r.part === 4 && r.ext[0] > 0.06) r.part = 5;
    if (r.part === 6) {
      if (Math.max(...r.ext) < 0.016 && rivets.length < 4) {
        r.rivet = rivets.length;
        rivets.push(r.c);
      } else r.part = 7;
    }
    if (r.part === 13 && r.ext[2] < 0.06) r.part = 14;
    if (r.part === 16) {
      if (r.i1 - r.i0 <= 6) r.part = 0;
      else if (hi[1] < B.top - 0.02 || (r.ext[1] > 0.1 && r.ext[0] > 0.2)) r.part = 17;
    }
  }
  const weld = new Int32Array(nv).fill(-1),
    table = new Map();
  let nw = 0;
  const Q = 20000;
  for (const r of runs) {
    if (!r.part) continue;
    for (let i = r.lo; i <= r.hi; i++) {
      if (weld[i] >= 0) continue;
      const o = i * 20;
      const k = ((Math.round(v[o] * Q) + 400000) * 1048576 + (Math.round(v[o + 1] * Q) + 400000)) * 8 + v[o + 3];
      const kz = Math.round(v[o + 2] * Q);
      let e = table.get(k);
      if (e === undefined) {
        table.set(k, [kz, nw]);
        weld[i] = nw++;
        continue;
      }
      let w = -1;
      for (let j = 0; j < e.length; j += 2)
        if (e[j] === kz) {
          w = e[j + 1];
          break;
        }
      if (w < 0) {
        w = nw++;
        e.push(kz, w);
      }
      weld[i] = w;
    }
  }
  const rest = [],
    patches = [];
  for (const r of runs) {
    if (!r.part) {
      for (let i = r.i0; i < r.i1; i++) rest.push(I[i]);
      continue;
    }
    r.p0 = patches.length;
    for (let i = r.i0; i < r.i1; i += 3) {
      const a = I[i],
        b = I[i + 1],
        c = I[i + 2];
      if (i + 5 < r.i1 && I[i + 3] === a && I[i + 4] === c) {
        patches.push({ a, b, c, d: I[i + 5], r, quad: true });
        i += 3;
      } else patches.push({ a, b, c, d: c, r, quad: false });
    }
    r.p1 = patches.length;
  }
  const emap = new Map(),
    par = [],
    elen = [];
  const find = (x) => {
    while (par[x] !== x) {
      par[x] = par[par[x]];
      x = par[x];
    }
    return x;
  };
  const uni = (x, y) => {
    x = find(x);
    y = find(y);
    if (x !== y) par[y] = x;
  };
  const dist = (i, j) =>
    Math.hypot(v[i * 20] - v[j * 20], v[i * 20 + 1] - v[j * 20 + 1], v[i * 20 + 2] - v[j * 20 + 2]);
  const edge = (i, j) => {
    let x = weld[i],
      y = weld[j];
    if (x > y) {
      const t = x;
      x = y;
      y = t;
    }
    const k = x * 4194304 + y;
    let e = emap.get(k);
    if (e === undefined) {
      e = par.length;
      par.push(e);
      elen.push(dist(i, j));
      emap.set(k, e);
    }
    return e;
  };
  const ip = new Int32Array(nw);
  for (let i = 0; i < nw; i++) ip[i] = i;
  const ifind = (x) => {
    while (ip[x] !== x) {
      ip[x] = ip[ip[x]];
      x = ip[x];
    }
    return x;
  };
  const iuni = (x, y) => {
    x = ifind(x);
    y = ifind(y);
    if (x !== y) ip[y] = x;
  };
  for (const p of patches) {
    const e0 = edge(p.a, p.b);
    iuni(weld[p.a], weld[p.b]);
    iuni(weld[p.a], weld[p.c]);
    if (p.quad) {
      const e1 = edge(p.d, p.c),
        e2 = edge(p.a, p.d),
        e3 = edge(p.b, p.c);
      uni(e0, e1);
      uni(e2, e3);
      p.eu = e0;
      p.ev = e2;
      iuni(weld[p.a], weld[p.d]);
    } else {
      const e1 = edge(p.b, p.c),
        e2 = edge(p.c, p.a);
      uni(e0, e1);
      uni(e0, e2);
      p.eu = p.ev = e0;
    }
  }
  const want = new Float32Array(par.length),
    dens = opt.density || 1;
  for (const p of patches) {
    const [t, mx] = SPEC[p.r.part],
      T = t / 1000 / dens;
    const ask = (e, l) => {
      const c = find(e),
        s = Math.min(mx, l / T);
      if (s > want[c]) want[c] = s;
    };
    if (p.quad) {
      ask(p.eu, Math.max(dist(p.a, p.b), dist(p.d, p.c)));
      ask(p.ev, Math.max(dist(p.a, p.d), dist(p.b, p.c)));
    } else ask(p.eu, Math.max(dist(p.a, p.b), dist(p.b, p.c), dist(p.c, p.a)));
  }
  const split = (e) => {
    const s = want[find(e)];
    let k = 1;
    while (k < 16 && k * 1.4 < s) k *= 2;
    return k;
  };
  const wn = new Float32Array(nw * 3);
  for (let i = 0; i < nv; i++) {
    const w = weld[i];
    if (w < 0) continue;
    wn[w * 3] += v[i * 20 + 4];
    wn[w * 3 + 1] += v[i * 20 + 5];
    wn[w * 3 + 2] += v[i * 20 + 6];
  }
  const hold = new Float32Array(nw).fill(1);
  {
    const cnt = new Map(),
      ek = (i, j) => {
        const x = weld[i],
          y = weld[j];
        return x < y ? x * 4194304 + y : y * 4194304 + x;
      };
    const cast = patches.filter((p) => p.r.part >= 16);
    const each = (p, fn) => {
      const q = p.quad ? [p.a, p.b, p.c, p.d] : [p.a, p.b, p.c];
      for (let i = 0; i < q.length; i++) {
        const x = q[i],
          y = q[(i + 1) % q.length];
        if (weld[x] !== weld[y]) fn(x, y);
      }
    };
    for (const p of cast)
      each(p, (x, y) => {
        const k = ek(x, y);
        cnt.set(k, (cnt.get(k) || 0) + 1);
      });
    for (const p of cast)
      each(p, (x, y) => {
        if (cnt.get(ek(x, y)) === 1) {
          hold[weld[x]] = 0;
          hold[weld[y]] = 0;
        }
      });
    for (const p of cast)
      each(p, (x, y) => {
        const a = weld[x],
          b = weld[y];
        if (hold[a] === 0 && hold[b] === 1) hold[b] = 0.6;
        if (hold[b] === 0 && hold[a] === 1) hold[a] = 0.6;
      });
    for (let i = 0; i < nv; i++) {
      const w = weld[i];
      if (w < 0) continue;
      const l = Math.hypot(wn[w * 3], wn[w * 3 + 1], wn[w * 3 + 2]);
      if (l < 0.5) hold[w] = 0;
    }
  }
  const g0 = K.handles?.[0] || { a: [0, 0.143, -0.445], b: [0, 0.132, -0.27], r: 0.0157 },
    g1 = K.handles?.[1] || { a: [0, 0, -0.08], b: [0, 0, 0.07], r: 0.014 };
  const cup = D.cup || [0, -0.012, 0.36],
    cr = 0.056,
    cdep = 0.033,
    ctop = cup[1] + 0.018,
    Rs = (cr * cr + cdep * cdep) / (2 * cdep),
    ccy = ctop - cdep + Rs;
  const root = [g0.b[0], W.D - 0.016, -W.R + 0.008];
  const shellN = (x, z) => nrm([-2 * W.K * x, 1, -2 * W.K * z]);
  const F = {
    W,
    B,
    g0,
    g1,
    cup,
    ctop,
    Rs,
    ccy,
    root,
    rivets: rivets.map((c) => {
      const s = shellN(c[0], c[2]),
        r2 = c[0] ** 2 + c[2] ** 2,
        inside = c[1] > W.K * r2 - 0.0015;
      return { c, n: inside ? s : mul(s, -1), inside };
    }),
  };
  const AX = new Float32Array(nv * 8);
  const tan = new Map(),
    tsign = {},
    ext = {};
  for (const r of runs) {
    if (!r.part) continue;
    let line = null;
    if (r.part === 3 || r.part === 8 || r.part === 12 || r.part === 13) {
      line = centreLines(r, patches, P, r.part === 3);
      if (line) {
        tsign[r.part] = line.sign;
        ext[r.part === 8 ? 'loop' : r.part === 13 ? 'shaft' : 'x'] = line.total;
        for (const [i, L] of line) tan.set(i, L.tan);
      }
    }
    for (let i = r.lo; i <= r.hi; i++) {
      const p = P(i),
        w = weld[i] * 3;
      let d = nrm([wn[w], wn[w + 1], wn[w + 2]]),
        wt = 1,
        s = 0,
        t = 0,
        k = 0;
      switch (r.part) {
        case 1:
          d = shellN(p[0], p[2]);
          break;
        case 2:
          d = mul(shellN(p[0], p[2]), -1);
          break;
        case 5:
          d = mul(shellN(p[0], p[2]), -1);
          s = v[i * 20 + 8] / 0.08;
          t = v[i * 20 + 9] / 0.06;
          break;
        case 6:
          k = r.rivet;
          d = nrm(sub(p, F.rivets[k].c));
          break;
        case 10:
          d = nrm(sub([cup[0], ccy, cup[2]], p));
          break;
        case 11:
          d = nrm(sub(p, [cup[0], ccy, cup[2]]));
          break;
        case 16:
        case 17:
        case 18:
          wt = hold[weld[i]];
          break;
        case 3:
        case 12:
        case 8:
        case 13:
          if (line && line.has(i)) {
            const L = line.get(i);
            d = nrm(sub(p, L.c));
            s = L.s;
            t = L.t;
            k = L.k;
          }
          break;
      }
      AX.set([d[0], d[1], d[2], wt, s, t, r.part, k], i * 8);
    }
  }
  const isl = new Map(),
    islands = [];
  for (const r of runs) {
    if (!r.part) continue;
    const id = ifind(weld[I[r.i0]]);
    let S = isl.get(id);
    if (!S) {
      S = {
        id: islands.length,
        frame: v[I[r.i0] * 20 + 3],
        part: r.part,
        group: GROUP[r.part],
        runs: [],
        max: 1,
        err: 0,
        base: 0,
      };
      isl.set(id, S);
      islands.push(S);
    }
    S.runs.push(r);
    S.err = Math.max(S.err, SPEC[r.part][2] / 1000);
    S.base += (r.i1 - r.i0) / 3;
    r.isl = S;
  }
  const order = [];
  for (const S of islands) {
    const list = [];
    for (const r of S.runs)
      for (let i = r.p0; i < r.p1; i++) {
        const p = patches[i];
        p.nu = split(p.eu);
        p.nv = split(p.ev);
        S.max = Math.max(S.max, p.nu, p.nv);
        p.m = mul(add(P(p.a), P(p.c)), 0.5);
        list.push(p);
      }
    const cell = S.frame === 2 ? 0.05 : 0.07,
      cells = new Map();
    for (const p of list) {
      const k =
        (Math.floor(p.m[0] / cell) + 512) * 1048576 +
        (Math.floor(p.m[1] / cell) + 512) * 1024 +
        Math.floor(p.m[2] / cell) +
        512;
      let c = cells.get(k);
      if (!c) cells.set(k, (c = []));
      c.push(p);
    }
    S.clusters = [];
    S.p0 = order.length;
    let acc = [];
    const flush = () => {
      if (!acc.length) return;
      const lo = [9, 9, 9],
        hi = [-9, -9, -9];
      for (const p of acc)
        for (const i of [p.a, p.b, p.c, p.d])
          for (let k = 0; k < 3; k++) {
            const x = v[i * 20 + k];
            if (x < lo[k]) lo[k] = x;
            if (x > hi[k]) hi[k] = x;
          }
      const C = {
        p0: order.length,
        p1: order.length + acc.length,
        c: mul(add(lo, hi), 0.5),
        r: len(sub(hi, lo)) / 2 + 0.004,
        isl: S,
      };
      if (acc.every((p) => p.r.part === 1) || acc.every((p) => p.r.part === 2)) {
        let ax = [0, 0, 0];
        const D = (i) => [AX[i * 8], AX[i * 8 + 1], AX[i * 8 + 2]];
        for (const p of acc) ax = add(ax, D(p.a));
        ax = nrm(ax);
        let m = 1,
          far = 0;
        for (const p of acc)
          for (const i of [p.a, p.b, p.c, p.d]) {
            m = Math.min(m, dot(ax, D(i)));
            const q = P(i);
            far = Math.max(far, Math.hypot(q[0], q[2]));
          }
        if (m > 0.5 && far < W.R * 0.93) {
          C.ax = ax;
          C.sin = Math.sqrt(1 - m * m);
        }
      }
      for (const p of acc) order.push(p);
      S.clusters.push(C);
      acc = [];
    };
    for (const k of [...cells.keys()].sort((a, b) => a - b)) {
      acc.push(...cells.get(k));
      if (acc.length >= 48) flush();
    }
    flush();
    S.p1 = order.length;
  }
  const NL = 4;
  const PT = new Uint32Array(order.length * 8);
  order.forEach((p, i) =>
    PT.set([p.a, p.b, p.c, p.d, p.nu | (p.nv << 8) | ((p.quad ? 1 : 0) << 16), p.r.isl.id, p.r.part, 0], i * 8),
  );
  const fac = (s, l) => (l >= NL - 1 ? 1 : Math.max(1, s >> l));
  const levels = [];
  for (let l = 0; l < NL; l++) {
    let total = 0;
    for (const p of order) total += p.quad ? fac(p.nu, l) * fac(p.nv, l) * 6 : fac(p.nu, l) ** 2 * 3;
    const idx = new Uint32Array(total);
    let o = 0;
    const start = new Uint32Array(order.length + 1);
    order.forEach((p, pi) => {
      start[pi] = o;
      const nu = fac(p.nu, l),
        nvv = fac(p.nv, l),
        base = DENSE + pi * STRIDE;
      const at = (i, j) => base + j * 17 + i;
      if (p.quad)
        for (let j = 0; j < nvv; j++)
          for (let i = 0; i < nu; i++) {
            const a = at(i, j),
              b = at(i + 1, j),
              c = at(i + 1, j + 1),
              d = at(i, j + 1);
            idx[o++] = a;
            idx[o++] = b;
            idx[o++] = c;
            idx[o++] = a;
            idx[o++] = c;
            idx[o++] = d;
          }
      else
        for (let j = 0; j < nu; j++)
          for (let i = 0; i < nu - j; i++) {
            idx[o++] = at(i, j);
            idx[o++] = at(i + 1, j);
            idx[o++] = at(i, j + 1);
            if (i + j < nu - 1) {
              idx[o++] = at(i + 1, j);
              idx[o++] = at(i + 1, j + 1);
              idx[o++] = at(i, j + 1);
            }
          }
    });
    start[order.length] = o;
    levels.push({ idx, start });
  }
  for (const S of islands) {
    S.tris = levels.map((L) => (L.start[S.p1] - L.start[S.p0]) / 3);
    delete S.runs;
  }
  return {
    tan,
    tsign,
    ext,
    AX,
    PT,
    nv,
    islands,
    levels,
    NL,
    rest: Uint32Array.from(rest),
    F,
    patches: order.length,
    tris: order.filter((p) => !p.quad).length,
  };
}
export const DENSE = 1 << 24,
  STRIDE = 289;

function centreLines(r, patches, P, alongU) {
  const p0 = patches[r.p0];
  if (!p0 || !p0.quad) return null;
  const st = p0.d - p0.a,
    cnt = r.hi - r.lo + 1;
  if (st < 2 || cnt % st) return null;
  const rows = cnt / st,
    nR = alongU ? st : rows,
    nK = alongU ? rows : st,
    id = (i, k) => r.lo + (alongU ? k * st + i : i * st + k);
  const C = [];
  for (let i = 0; i < nR; i++) {
    let c = [0, 0, 0];
    const m = alongU ? nK : nK - 1;
    for (let k = 0; k < m; k++) c = add(c, P(id(i, k)));
    C.push(mul(c, 1 / m));
  }
  const S = [0];
  for (let i = 1; i < nR; i++) S.push(S[i - 1] + len(sub(C[i], C[i - 1])));
  const out = new Map();
  let sg = 0;
  for (let i = 0; i < nR; i++) {
    const T = nrm(sub(C[Math.min(nR - 1, i + 1)], C[Math.max(0, i - 1)]));
    sg += dot(cross(T, sub(P(id(i, 0)), C[i])), sub(P(id(i, 1)), P(id(i, 0))));
    for (let k = 0; k < nK; k++) out.set(id(i, k), { c: C[i], s: S[i], t: k / (nK - 1), k: S[nR - 1], tan: T });
  }
  out.sign = sg < 0 ? -1 : 1;
  out.total = S[nR - 1];
  return out;
}
