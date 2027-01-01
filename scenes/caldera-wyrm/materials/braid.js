class Heap {
  constructor(cap) {
    this.k = new Float64Array(cap);
    this.v = new Int32Array(cap);
    this.n = 0;
  }
  push(k, v) {
    let i = this.n++;
    if (i >= this.k.length) {
      const K = new Float64Array(i * 2),
        V = new Int32Array(i * 2);
      K.set(this.k);
      V.set(this.v);
      this.k = K;
      this.v = V;
    }
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= k) break;
      this.k[i] = this.k[p];
      this.v[i] = this.v[p];
      i = p;
    }
    this.k[i] = k;
    this.v[i] = v;
  }
  pop() {
    const top = this.v[0],
      k = this.k[--this.n],
      v = this.v[this.n];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.n) break;
      if (c + 1 < this.n && this.k[c + 1] < this.k[c]) c++;
      if (this.k[c] >= k) break;
      this.k[i] = this.k[c];
      this.v[i] = this.v[c];
      i = c;
    }
    this.k[i] = k;
    this.v[i] = v;
    return top;
  }
}

const hsh = (i, j, s) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vn = (x, y, s) => {
  const i = Math.floor(x),
    j = Math.floor(y);
  let a = x - i,
    b = y - j;
  a = a * a * (3 - 2 * a);
  b = b * b * (3 - 2 * b);
  return (
    (hsh(i, j, s) * (1 - a) + hsh(i + 1, j, s) * a) * (1 - b) +
    (hsh(i, j + 1, s) * (1 - a) + hsh(i + 1, j + 1, s) * a) * b -
    0.5
  );
};
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const BRAID = {
  head: 150,
  trunk: 7,
  side: 4.8,
  sides: 16,
  lobes: 5,
  arms: 4,
  loop: 130,
  gap: 0.8,
  avoid: 12,
  wander: 1.6,
  keep: 0.6,
  shrink: 0.3,
  heat: 0.4,
  armSide: 0.8,
};

export function braids(cn, cell, d0, opt = {}) {
  const O = { ...BRAID, ...opt };
  const f = Math.max(1, Math.round(2.5 / cell)),
    n = Math.floor(cn / f),
    c = cell * f,
    M = n * n;
  const dep = new Float32Array(M),
    op = new Float32Array(M),
    S = new Float32Array(M),
    at = (q) => (Math.floor(q / n) * f + (f >> 1)) * cn + (q % n) * f + (f >> 1);
  const cells = [];
  let smax = 1,
    src = -1;
  for (let q = 0; q < M; q++) {
    const k = at(q) * 4;
    dep[q] = -d0[k];
    op[q] = d0[k + 1];
    S[q] = d0[k + 2];
    const i = q % n,
      j = (q / n) | 0;
    if (dep[q] > 1 && i > 0 && j > 0 && i < n - 1 && j < n - 1) {
      cells.push(q);
      smax = Math.max(smax, S[q]);
      if (src < 0 || S[q] < S[src]) src = q;
    }
  }
  const out = new Float32Array(cn * cn * 4);
  for (let k = 0; k < cn * cn; k++) out[4 * k] = -60;
  if (cells.length < 50) return { out, ok: false };
  const NB = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1],
    NL = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414];
  const X = (q) => (q % n) * c,
    Y = (q) => ((q / n) | 0) * c;
  const R = Math.max(2, Math.round(26 / c));
  let W = Float32Array.from(dep, (v) => Math.max(v, 0)),
    T = new Float32Array(M);
  for (const st of [1, n]) {
    T.fill(0);
    for (const q of cells) {
      let m = 0;
      for (let e = -R; e <= R; e++) {
        const o = q + e * st;
        if (o >= 0 && o < M && W[o] > m) m = W[o];
      }
      T[q] = m;
    }
    [W, T] = [T, W];
  }
  const inside = new Uint8Array(M);
  for (const q of cells) inside[q] = 1;
  const base = new Float32Array(M);
  for (const q of cells) {
    const r = dep[q] / Math.max(W[q], 4),
      x = X(q),
      y = Y(q);
    base[q] =
      1 +
      6 * (1 - r) ** 3 +
      O.wander * Math.max(0, 1.2 + 2.4 * vn(x / 55, y / 55, 1) + 1.6 * vn(x / 22, y / 22, 2)) +
      (O.follow ?? 3) * (1 - Math.min(1, op[q] * 1.1));
  }
  const dist = new Float64Array(M),
    prev = new Int32Array(M),
    cost = new Float32Array(M),
    onNet = new Uint8Array(M),
    pen = new Float32Array(M);
  const H = new Heap(8192);
  const nCells = cells.length,
    nb0 = 1,
    nb1 = -1,
    nb2 = n,
    nb3 = -n,
    nb4 = n + 1,
    nb5 = n - 1,
    nb6 = -n + 1,
    nb7 = -n - 1;
  const cd = c * 1.414,
    cHalf = -c * 0.5;
  const search = (seeds, back, reuse) => {
    dist.fill(Infinity);
    prev.fill(-1);
    H.n = 0;
    for (let ci = 0; ci < nCells; ci++) {
      const q = cells[ci];
      cost[q] = onNet[q] ? reuse : base[q] + pen[q];
    }
    for (let si = 0; si < seeds.length; si++) {
      const s = seeds[si];
      dist[s] = 0;
      H.push(0, s);
    }
    const sgn = back ? -1 : 1;
    while (H.n) {
      const k0 = H.k[0],
        q = H.pop();
      if (k0 > dist[q]) continue;
      const sq = S[q];
      let o, nd;
      o = q + nb0;
      if (inside[o]) {
        nd = k0 + c * (cost[o] + ((S[o] - sq) * sgn < cHalf ? 8 : 0));
        if (nd < dist[o]) {
          dist[o] = nd;
          prev[o] = q;
          H.push(nd, o);
        }
      }
      o = q + nb1;
      if (inside[o]) {
        nd = k0 + c * (cost[o] + ((S[o] - sq) * sgn < cHalf ? 8 : 0));
        if (nd < dist[o]) {
          dist[o] = nd;
          prev[o] = q;
          H.push(nd, o);
        }
      }
      o = q + nb2;
      if (inside[o]) {
        nd = k0 + c * (cost[o] + ((S[o] - sq) * sgn < cHalf ? 8 : 0));
        if (nd < dist[o]) {
          dist[o] = nd;
          prev[o] = q;
          H.push(nd, o);
        }
      }
      o = q + nb3;
      if (inside[o]) {
        nd = k0 + c * (cost[o] + ((S[o] - sq) * sgn < cHalf ? 8 : 0));
        if (nd < dist[o]) {
          dist[o] = nd;
          prev[o] = q;
          H.push(nd, o);
        }
      }
      o = q + nb4;
      if (inside[o]) {
        nd = k0 + cd * (cost[o] + ((S[o] - sq) * sgn < cHalf ? 8 : 0));
        if (nd < dist[o]) {
          dist[o] = nd;
          prev[o] = q;
          H.push(nd, o);
        }
      }
      o = q + nb5;
      if (inside[o]) {
        nd = k0 + cd * (cost[o] + ((S[o] - sq) * sgn < cHalf ? 8 : 0));
        if (nd < dist[o]) {
          dist[o] = nd;
          prev[o] = q;
          H.push(nd, o);
        }
      }
      o = q + nb6;
      if (inside[o]) {
        nd = k0 + cd * (cost[o] + ((S[o] - sq) * sgn < cHalf ? 8 : 0));
        if (nd < dist[o]) {
          dist[o] = nd;
          prev[o] = q;
          H.push(nd, o);
        }
      }
      o = q + nb7;
      if (inside[o]) {
        nd = k0 + cd * (cost[o] + ((S[o] - sq) * sgn < cHalf ? 8 : 0));
        if (nd < dist[o]) {
          dist[o] = nd;
          prev[o] = q;
          H.push(nd, o);
        }
      }
    }
  };
  const trace = (q) => {
    const p = [];
    while (q >= 0) {
      p.push(q);
      q = prev[q];
    }
    return p;
  };
  const radii = (p, w0, seed, taper) => {
    const cum = [0];
    for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(X(p[i]) - X(p[i - 1]), Y(p[i]) - Y(p[i - 1])));
    const L = cum[cum.length - 1] || 1;
    const P = p.map((q) => [X(q), Y(q)]);
    for (let it = 0; it < Math.round(90 / c); it++) {
      const Q = P.map((a) => a.slice());
      for (let i = 2; i < P.length - 2; i++)
        for (let a = 0; a < 2; a++)
          P[i][a] = (Q[i - 2][a] + Q[i - 1][a] * 2 + Q[i][a] * 2 + Q[i + 1][a] * 2 + Q[i + 2][a]) / 8;
    }
    const res = p.map((q, i) => {
      const t = cum[i] / L;
      let w = Math.min(
        w0 *
          Math.max(
            0.45,
            1 +
              (O.swell ?? 0.5) * vn(cum[i] / 70, seed, 5) +
              0.3 * vn(cum[i] / 24, seed, 6) +
              (O.fit ?? 0) * (Math.min(1, op[q]) - 0.6),
          ) *
          (1 - (O.shrink * S[q]) / smax),
        Math.max(2.5, W[q] * O.keep),
      );
      w *= taper === 1 ? 1 - 0.85 * ss(0.4, 1, t) : 1 - 0.4 * ss(0.85, 1, t);
      if (taper === 3) w *= 1 - 0.5 * ss(0.6, 1, t);
      return {
        x: P[i][0],
        y: P[i][1],
        r: w,
        g:
          (taper === 1 ? 0.85 - 0.45 * ss(0.5, 1, t) : taper === 3 ? 0.95 - 0.4 * ss(0.6, 1, t) : 1) *
          (1 + O.heat * vn(cum[i] / 80, seed, 9)) *
          (taper === 2 ? 0.95 : 1),
      };
    });
    for (let it = 0; it < 12; it++) {
      const o = res.map((a) => a.r);
      for (let i = 1; i < o.length - 1; i++) res[i].r = (o[i - 1] + 2 * o[i] + o[i + 1]) / 4;
    }
    return res;
  };
  const PR = Math.ceil((O.avoid * 1.5) / c);
  const claim = (p) => {
    for (let i = 0; i < p.length; i++) {
      const q = p[i];
      onNet[q] = 1;
      if (i % 3) continue;
      const ci = q % n,
        cj = (q / n) | 0;
      for (let b = -PR; b <= PR; b++)
        for (let a = -PR; a <= PR; a++) {
          const I = ci + a,
            J = cj + b;
          if (I < 0 || J < 0 || I >= n || J >= n) continue;
          const o = J * n + I;
          const v = 14 * (1 - ss(O.avoid * 0.6, O.avoid * 1.5, Math.sqrt(a * a + b * b) * c));
          if (v > pen[o]) pen[o] = v;
        }
    }
  };
  const head = cells.filter((q) => S[q] < S[src] + 20);
  search(head, false, 1);
  const reach = cells.filter((q) => dist[q] < Infinity);
  reach.sort((a, b) => S[b] + 3 * Math.min(dep[b], 12) - (S[a] + 3 * Math.min(dep[a], 12)));
  const strands = [];
  const net = [];
  const trunk = trace(reach[0]).reverse();
  strands.push(radii(trunk, O.trunk, 1, 0));
  claim(trunk);
  net.push(...trunk);
  let made = 0;
  const add = (p, seed, taper, w) => {
    made++;
    strands.push(radii(p, O.side * w, seed, taper));
    claim(p);
    net.push(...p);
  };
  const mains = [trunk],
    ends0 = [];
  for (let a = 0; a < O.arms; a++) {
    search(net, false, 0.2);
    let best = -1,
      bs = 0;
    const len = new Float32Array(M);
    const ord = reach.slice().sort((x, y) => dist[x] - dist[y]);
    for (const q of ord) {
      const pr = prev[q];
      if (pr < 0 || onNet[q]) continue;
      len[q] = len[pr] + (q - pr === 1 || pr - q === 1 || Math.abs(q - pr) === n ? c : c * 1.41);
    }
    for (const q of reach) {
      if (
        dep[q] < 7 ||
        pen[q] > 0 ||
        len[q] < 120 ||
        S[q] > smax * 0.85 ||
        ends0.some((e) => Math.abs(X(e) - X(q)) + Math.abs(Y(e) - Y(q)) < 120)
      )
        continue;
      const v = len[q] * (0.6 + op[q]);
      if (v > bs) {
        bs = v;
        best = q;
      }
    }
    if (best < 0) break;
    const p = trace(best).reverse(),
      i0 = p.findLastIndex((o) => onNet[o]);
    if (S[best] - S[p[i0]] < 0.55 * len[best]) {
      ends0.push(best);
      if (ends0.length > 8) break;
      a--;
      continue;
    }
    const seg = p.slice(Math.max(0, i0 - 4));
    strands.push(radii(seg, O.trunk * O.armSide, 10 + a, 3));
    claim(seg);
    net.push(...seg);
    mains.push(seg);
  }
  let kk = 0;
  for (const trunk of mains) {
    let i = Math.max(
      1,
      trunk.findIndex((q) => S[q] > O.head),
    );
    if (!trunk.some((q) => S[q] > O.head)) continue;
    while (i > 0 && i < trunk.length - 10 && made < O.sides) {
      const L = (O.loop * (0.7 + 0.6 * hsh(kk, 4, 7))) / c / 1.1,
        j2 = Math.min(trunk.length - 1, Math.round(i + L));
      kk++;
      if (j2 - i < 20) break;
      const m = trunk[(i + j2) >> 1],
        RR = Math.ceil((O.avoid * 2.2) / c);
      let via = -1,
        vs = 0;
      for (let b = -RR; b <= RR; b++)
        for (let a = -RR; a <= RR; a++) {
          const o = m + a + b * n;
          if (o < 0 || o >= M || !inside[o] || pen[o] > 3 || Math.abs(S[o] - S[m]) > 30) continue;
          const v = Math.min(dep[o], 10) + 6 * op[o] + 4 * hsh(o, kk, 1);
          if (v > vs) {
            vs = v;
            via = o;
          }
        }
      let ok = false;
      if (via >= 0) {
        search([via], false, 30);
        const p2 = trace(trunk[j2]).reverse();
        search([via], true, 30);
        const p1 = trace(trunk[i]);
        if (p1.length > 2 && p2.length > 2) {
          const p = p1.concat(p2.slice(1)),
            a0 = p.findLastIndex((o, k) => k < p1.length && onNet[o]);
          let a1 = p.findIndex((o, k) => k >= p1.length && onNet[o]);
          if (a1 < 0) a1 = p.length - 1;
          if (p.length * c < O.loop * 2.4) {
            add(p.slice(Math.max(0, a0 - 8), a1 + 9), 40 + kk, 2, 0.8 + 0.5 * hsh(kk, 2, 8));
            ok = true;
          }
        }
      }
      i = Math.round(i + (j2 - i) * (ok ? O.gap + 0.5 * hsh(kk, 6, 7) : 0.3));
      if (kk > 60) break;
    }
  }
  const ends = [reach[0]];
  let lobes = 0;
  const cand = reach.filter((q) => dep[q] > 8 && S[q] > O.head * 1.5 && S[q] < smax * 0.85 && pen[q] === 0);
  const merit = new Float32Array(M);
  for (const q of cand) merit[q] = dep[q] * 2 + 60 * op[q] + S[q] * 0.05;
  cand.sort((a, b) => merit[b] - merit[a]);
  for (const q of cand) {
    if (lobes >= O.lobes) break;
    if (pen[q] > 0 || ends.some((e) => Math.hypot(X(e) - X(q), Y(e) - Y(q)) < 120)) continue;
    ends.push(q);
    search(net, false, 0.2);
    let p = trace(q).reverse();
    const i0 = p.findLastIndex((o) => onNet[o]);
    if (i0 < 0 || (p.length - i0) * c < 70) continue;
    lobes++;
    add(p.slice(Math.max(0, i0 - 3)), 90 + lobes, 1, 1.0);
  }
  const st = 48,
    fh = f >> 1;
  for (const s of strands)
    for (let i = 0; i < s.length; i++) {
      const a = s[i],
        b = s[Math.min(s.length - 1, i + 1)];
      const ext = Math.max(a.r, b.r) + st * 0.5,
        i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - ext) / cell)),
        i1 = Math.min(cn - 1, Math.ceil((Math.max(a.x, b.x) + ext) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - ext) / cell)),
        j1 = Math.min(cn - 1, Math.ceil((Math.max(a.y, b.y) + ext) / cell));
      const dx = b.x - a.x,
        dy = b.y - a.y,
        l2 = dx * dx + dy * dy || 1,
        ar = a.r,
        dr = b.r - a.r,
        ag = a.g,
        dg = b.g - a.g,
        ax = a.x,
        ay = a.y;
      for (let J = j0; J <= j1; J++) {
        const y = ((J - fh) / f) * c - ay,
          jRow = J * cn;
        for (let I = i0; I <= i1; I++) {
          const k = (jRow + I) * 4;
          if (d0[k] > 12) continue;
          const x = ((I - fh) / f) * c - ax;
          let t = (x * dx + y * dy) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const r = ar + dr * t,
            rx = x - dx * t,
            ry = y - dy * t,
            sd = r - Math.sqrt(rx * rx + ry * ry);
          const g = ag + dg * t;
          if (sd > out[k]) {
            out[k] = sd;
            out[k + 1] = r;
          }
          if (g > out[k + 3]) {
            const halo = g * Math.exp((sd < 0 ? sd : 0) / 6);
            if (halo > out[k + 3]) out[k + 3] = halo;
          }
          if (g > out[k + 2]) {
            const heat = g / (1 + Math.exp(-sd / 1.5));
            if (heat > out[k + 2]) out[k + 2] = heat;
          }
        }
      }
    }
  return { out, ok: true, smax, strands: strands.length };
}

export const LANES = {
  follow: 4,
  budget: 1.0,
  cap: 2.6,
  swingW: 0.8,
  swing: 0.2,
  swell: 1.0,
  fit: 0.6,
  trunk: 8,
  side: 5.2,
  avoid: 14,
  shrink: 0.1,
  keep: 0.7,
  reach: 100,
};

function boxBlur(a, n, r, passes = 2) {
  let t = new Float32Array(a.length),
    s = Float32Array.from(a);
  r = Math.max(1, Math.round(r));
  for (let p = 0; p < passes; p++)
    for (const [st, ln] of [
      [1, n],
      [n, 1],
    ]) {
      for (let j = 0; j < n; j++) {
        let acc = 0;
        const b = j * ln;
        for (let i = -r; i <= r; i++) acc += s[b + Math.min(n - 1, Math.max(0, i)) * st];
        for (let i = 0; i < n; i++) {
          t[b + i * st] = acc / (2 * r + 1);
          acc += s[b + Math.min(n - 1, i + r + 1) * st] - s[b + Math.max(0, i - r) * st];
        }
      }
      [s, t] = [t, s];
    }
  return s;
}

export function lanesCore(n, f, cn, cell, d0, idx, opt = {}) {
  const O = { ...LANES, ...opt },
    c = cell * f,
    M = n * n;
  const D = new Float32Array(M),
    P = new Float32Array(M),
    S = new Float32Array(M),
    I = new Float32Array(M),
    cells = [];
  const at = (q) => ((((q / n) | 0) * f + (f >> 1)) * cn + (q % n) * f + (f >> 1)) * 4;
  let smax = 1;
  for (let q = 0; q < M; q++) {
    const i = q % n,
      j = (q / n) | 0;
    let w = 0;
    for (let b = 0; b < f; b++)
      for (let a = 0; a < f; a++) {
        const k = ((j * f + b) * cn + i * f + a) * 4;
        D[q] -= d0[k] / (f * f);
        if (d0[k] < 0) {
          w++;
          P[q] += d0[k + 1];
          S[q] += d0[k + 2];
          smax = Math.max(smax, d0[k + 2]);
        }
      }
    if (w) {
      I[q] = w / (f * f);
      P[q] /= w;
      S[q] /= w;
      cells.push(q);
    }
  }
  if (cells.length < 50) return { ok: false, smax, n, f, c, M, O };
  const nblur = (A, r, passes) => {
    const a = boxBlur(
        Float32Array.from(A, (v, q) => v * I[q]),
        n,
        r / c,
        passes,
      ),
      w = boxBlur(I, n, r / c, passes);
    return a.map((v, q) => v / Math.max(w[q], 0.01));
  };
  const Pw = Float32Array.from(P, (v, q) => v * (0.4 + 0.6 * ss(2, 9, D[q])));
  const loc = nblur(Pw, 5, 1),
    broad = nblur(Pw, 60);
  const rel = Float32Array.from(loc, (v, q) => Math.min(3, v / (broad[q] + 0.03)));
  const d1 = Float32Array.from(d0);
  for (let k = 0; k < cn * cn; k++)
    if (d0[4 * k] < 0)
      d1[4 * k + 1] = Math.min(
        1,
        rel[Math.min(n - 1, (((k / cn) | 0) / f) | 0) * n + Math.min(n - 1, ((k % cn) / f) | 0)] * 0.45,
      );
  const br = braids(cn, cell, d1, O);
  if (!br.ok) return { ok: false, smax, n, f, c, M, O };
  const SD = new Float32Array(M),
    H = new Float32Array(M),
    cov = new Float32Array(M),
    wt = new Float32Array(M);
  for (let q = 0; q < M; q++) {
    const i = q % n,
      j = (q / n) | 0;
    SD[q] = -30;
    if (idx[q] < 0) continue;
    let sd = 0,
      h = 0,
      cv = 0;
    for (let b = 0; b < f; b++)
      for (let a = 0; a < f; a++) {
        const k = ((j * f + b) * cn + i * f + a) * 4;
        const v = Math.max(br.out[k], -30);
        sd += v;
        h += br.out[k + 1];
        cv += d0[k] < 0 ? ss(-1.5, 1.5, v) : 0;
      }
    SD[q] = sd / (f * f);
    H[q] = h / (f * f);
    cov[q] = cv / (f * f);
    const k = at(q);
    const g = Math.min(1.6, br.out[k + 3] / Math.max(Math.exp(Math.min(br.out[k], 0) / 6), 0.2));
    const x = i * c,
      y = j * c;
    if (I[q])
      wt[q] =
        g *
        Math.pow(Math.min(2, Math.max(0.4, rel[q])), O.swingW * 0.6) *
        Math.max(0.3, 1 + O.swing * 3 * vn(x / 70, y / 70, 31) + O.swing * 1.6 * vn(x / 28, y / 28, 32));
  }
  const have = boxBlur(
    Float32Array.from(wt, (v, q) => v * cov[q]),
    n,
    O.reach / c,
  );
  const cb = boxBlur(cov, n, 10 / c),
    cb2 = boxBlur(cov, n, 30 / c);
  return { ok: true, smax, n, f, c, M, O, D, P, S, I, cells: Int32Array.from(cells), SD, H, cov, wt, have, cb, cb2 };
}

export function lanesFinish(core, fm, meanL) {
  const { n, c, M, O, smax } = core;
  const out = new Float32Array(M * 4);
  for (let q = 0; q < M; q++) out[4 * q] = -30;
  if (!core.ok) return { out, ok: false, smax };
  const { D, P, S, I, cells, SD, H, cov, wt, have, cb, cb2 } = core;
  const E0 = new Float32Array(M);
  for (let ci = 0; ci < cells.length; ci++) {
    const q = cells[ci];
    E0[q] = meanL(P[q], S[q], fm.b[4 * q + 2], fm.b[4 * q + 3], Math.max(D[q], 0.5));
  }
  const comp = (x) => x / (1 + x / O.cap);
  const norm = (A) => boxBlur(A, n, O.reach / c);
  const tgt = norm(Float32Array.from(E0, (v, q) => v * I[q]));
  const G = Float32Array.from(tgt, (v, q) => Math.min(20, (O.budget * v) / Math.max(have[q], 1e-4))),
    E1 = new Float32Array(M),
    T = new Float32Array(M);
  for (let it = 0; it < 5; it++) {
    for (let ci = 0; ci < cells.length; ci++) {
      const q = cells[ci];
      E1[q] = comp(wt[q] * G[q]);
      T[q] = E1[q] * cov[q];
    }
    if (it === 4) break;
    const got = norm(T);
    for (let q = 0; q < M; q++)
      if (got[q] > 1e-4) G[q] = Math.min(30, G[q] * Math.min(2.5, Math.max(0.5, (O.budget * tgt[q]) / got[q])));
  }
  const eb = boxBlur(T, n, 10 / c),
    eb2 = boxBlur(T, n, 30 / c);
  for (let q = 0; q < M; q++) {
    if (fm.idx[q] < 0) continue;
    const e2 = eb2[q] / Math.max(cb2[q], 1e-3),
      e1 = cb[q] > 1e-3 ? eb[q] / cb[q] : e2,
      m1 = ss(0.02, 0.3, cb[q]);
    out[4 * q] = SD[q];
    out[4 * q + 1] = H[q];
    out[4 * q + 2] = cov[q] > 0.5 ? E1[q] : e2 + (e1 - e2) * m1;
  }
  return { out, ok: true, smax, E0, T, cov, I };
}

export function lanes(fm, cn, cell, d0, meanL, opt = {}) {
  return lanesFinish(lanesCore(fm.n, fm.f, cn, cell, d0, fm.idx, opt), fm, meanL);
}
