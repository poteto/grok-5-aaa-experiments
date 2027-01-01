const u32of = (h) => h.u32 || (h.u32 = new Uint32Array(h.data.buffer, h.data.byteOffset, h.data.length));
const BS = 12;

function enclose(F, list, off) {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (const c of list) {
    const p = c * 16 + off,
      r = F[p + 3];
    x0 = Math.min(x0, F[p] - r);
    y0 = Math.min(y0, F[p + 1] - r);
    z0 = Math.min(z0, F[p + 2] - r);
    x1 = Math.max(x1, F[p] + r);
    y1 = Math.max(y1, F[p + 1] + r);
    z1 = Math.max(z1, F[p + 2] + r);
  }
  if (!list.length) return [0, 0, 0, 0];
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    cz = (z0 + z1) / 2;
  let R = 0;
  for (const c of list) {
    const p = c * 16 + off;
    R = Math.max(R, Math.hypot(F[p] - cx, F[p + 1] - cy, F[p + 2] - cz) + F[p + 3]);
  }
  return [cx, cy, cz, R * 1.0001 + 1e-6];
}

export function prepare(h) {
  if (h.fast) return h.fast;
  const U = u32of(h),
    F = h.data,
    n = h.count;
  const key = (c, o, e) =>
    `${U[c * 16 + e]},${U[c * 16 + o]},${U[c * 16 + o + 1]},${U[c * 16 + o + 2]},${U[c * 16 + o + 3]}`;
  const G = new Map();
  for (let c = 0; c < n; c++) {
    const k = key(c, 8, 13);
    let g = G.get(k);
    if (!g) G.set(k, (g = []));
    g.push(c);
  }
  const groups = [...G.values()].sort((a, b) => F[b[0] * 16 + 13] - F[a[0] * 16 + 13] || a[0] - b[0]);
  const ng = groups.length;
  const GD = new Float64Array(ng * 5),
    GI = new Uint32Array(ng + 1);
  const sub = [],
    SI = [0],
    CL = new Uint32Array(n);
  let at = 0;
  groups.forEach((g, i) => {
    const p = g[0] * 16;
    GD.set([F[p + 8], F[p + 9], F[p + 10], F[p + 11], F[p + 13] >= 1e38 ? Infinity : F[p + 13]], i * 5);
    GI[i] = sub.length / 5;
    const S = new Map();
    for (const c of g) {
      const k = F[c * 16 + 12] > 0 ? key(c, 4, 12) : '0';
      let s = S.get(k);
      if (!s) S.set(k, (s = []));
      s.push(c);
    }
    for (const s of S.values()) {
      const q = s[0] * 16,
        e = F[q + 12];
      sub.push(F[q + 4], F[q + 5], F[q + 6], F[q + 7], e > 0 ? e : 0);
      for (const c of s) CL[at++] = c;
      SI.push(at);
    }
  });
  GI[ng] = sub.length / 5;
  const SD = Float64Array.from(sub),
    nb = Math.ceil(ng / BS);
  const B = new Float64Array(nb * 14);
  for (let b = 0; b < nb; b++) {
    const gs = groups.slice(b * BS, b * BS + BS),
      all = gs.flat();
    let emin = Infinity;
    for (const c of all) emin = Math.min(emin, Math.max(0, F[c * 16 + 12]));
    B.set(
      [
        ...enclose(
          F,
          gs.map((g) => g[0]),
          8,
        ),
        GD[b * BS * 5 + 4],
        ...enclose(F, all, 4),
        emin,
        ...enclose(F, all, 0),
      ],
      b * 14,
    );
  }
  const every = Array.from({ length: n }, (_, i) => i);
  const bound = enclose(F, every, 0),
    pbound = enclose(
      F,
      groups.map((g) => g[0]),
      8,
    );
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let c = 0; c < n; c++)
    for (let k = 0; k < 3; k++) {
      box[k] = Math.min(box[k], F[c * 16 + k] - F[c * 16 + 3]);
      box[k + 3] = Math.max(box[k + 3], F[c * 16 + k] + F[c * 16 + 3]);
    }
  const T = new Uint32Array(n);
  for (let c = 0; c < n; c++) T[c] = U[c * 16 + 15] / 3;
  const S = {
    ng,
    nb,
    GD,
    GI,
    SD,
    SI: Uint32Array.from(SI),
    CL,
    B,
    T,
    bound,
    pbound,
    box,
    out: new Uint32Array(n),
    res: { clusters: null, n: 0, triangles: 0, culled: 0, threshold: 0, slack: 0, fslack: 0 },
  };
  Object.defineProperty(h, 'fast', { value: S, configurable: true });
  return S;
}

export function choose(h, v, thr, test = null, out = null) {
  const S = h.fast || prepare(h),
    F = h.data,
    GD = S.GD,
    GI = S.GI,
    SD = S.SD,
    SI = S.SI,
    CL = S.CL,
    B = S.B,
    T = S.T;
  const O = out || S.out,
    R = out ? {} : S.res;
  const ex = v.eye[0],
    ey = v.eye[1],
    ez = v.eye[2],
    ppu = v.ppu,
    near = h.near,
    ortho = !!v.ortho,
    pl = v.planes,
    pad = v.pad || 0,
    np = pl ? pl.length : 0;
  const k = thr > 0 ? ppu / thr : Infinity;
  let n = 0,
    tris = 0,
    culled = 0,
    slack = Infinity,
    fs = Infinity;
  if (np) {
    const b = S.bound;
    for (let i = 0; i < np; i++) {
      const q = pl[i],
        d = q[0] * b[0] + q[1] * b[1] + q[2] * b[2] + q[3] + b[3] + pad;
      if (d < 0) {
        R.clusters = O.subarray(0, 0);
        R.n = R.triangles = R.culled = 0;
        R.threshold = thr;
        R.slack = Infinity;
        R.fslack = -d;
        return R;
      }
    }
  }
  let dmin = 0;
  if (!ortho) {
    const b = S.pbound,
      x = b[0] - ex,
      y = b[1] - ey,
      z = b[2] - ez;
    dmin = Math.sqrt(x * x + y * y + z * z) - b[3];
  }
  for (let b = 0; b < S.nb; b++) {
    const o = b * 14,
      pe = B[o + 4];
    if (pe !== Infinity) {
      if (ortho) {
        if (!(pe * ppu > thr)) break;
      } else {
        const lim = pe * k;
        if (lim <= dmin * 0.9999 - 1e-6) {
          const s = dmin - lim;
          if (s < slack) slack = s;
          break;
        }
        if (lim <= near * 0.9999) break;
        const x = B[o] - ex,
          y = B[o + 1] - ey,
          z = B[o + 2] - ez,
          d = Math.sqrt(x * x + y * y + z * z) - B[o + 3];
        if (lim <= d * 0.9999 - 1e-6) {
          const s = d - lim;
          if (s < slack) slack = s;
          continue;
        }
      }
    }
    const em = B[o + 9];
    if (em > 0) {
      if (ortho) {
        if (em * ppu > thr) continue;
      } else {
        const x = B[o + 5] - ex,
          y = B[o + 6] - ey,
          z = B[o + 7] - ez,
          d = Math.max(Math.sqrt(x * x + y * y + z * z) + B[o + 8], near),
          lim = em * k;
        if (lim > d * 1.0001 + 1e-6) {
          const s = lim - d;
          if (s < slack) slack = s;
          continue;
        }
      }
    }
    let inside = true;
    if (np) {
      let gone = false;
      for (let i = 0; i < np; i++) {
        const q = pl[i],
          d = q[0] * B[o + 10] + q[1] * B[o + 11] + q[2] * B[o + 12] + q[3],
          r = B[o + 13] + pad;
        if (d < -r) {
          gone = true;
          if (-r - d < fs) fs = -r - d;
          break;
        }
        if (d < r) inside = false;
        else if (d - r < fs) fs = d - r;
      }
      if (gone) continue;
    }
    const ge = Math.min(S.ng, b * BS + BS);
    for (let g = b * BS; g < ge; g++) {
      const p = g * 5,
        e = GD[p + 4];
      if (e !== Infinity) {
        if (ortho) {
          if (!(e * ppu > thr)) break;
        } else {
          const x = GD[p] - ex,
            y = GD[p + 1] - ey,
            z = GD[p + 2] - ez,
            d0 = Math.sqrt(x * x + y * y + z * z) - GD[p + 3],
            d = d0 > near ? d0 : near;
          const s = d0 - e * k;
          if (!((e / d) * ppu > thr)) {
            if (d0 > near && s < slack) slack = s;
            continue;
          }
          if (e * k <= near) {
          } else if (-s < slack) slack = -s;
        }
      }
      for (let u = GI[g], ue = GI[g + 1]; u < ue; u++) {
        const q = u * 5,
          e2 = SD[q + 4];
        if (e2 > 0) {
          if (ortho) {
            if (e2 * ppu > thr) continue;
          } else {
            const x = SD[q] - ex,
              y = SD[q + 1] - ey,
              z = SD[q + 2] - ez,
              d0 = Math.sqrt(x * x + y * y + z * z) - SD[q + 3],
              d = d0 > near ? d0 : near;
            const s = d0 - e2 * k;
            if ((e2 / d) * ppu > thr) {
              if (e2 * k > near && -s < slack) slack = -s;
              continue;
            }
            if (d0 > near && s < slack) slack = s;
          }
        }
        for (let j = SI[u], je = SI[u + 1]; j < je; j++) {
          const c = CL[j];
          if (!inside) {
            const w = c * 16,
              r = F[w + 3] + pad,
              x = F[w],
              y = F[w + 1],
              z = F[w + 2];
            let vis = true;
            for (let i = 0; i < np; i++) {
              const P = pl[i],
                d = P[0] * x + P[1] * y + P[2] * z + P[3] + r;
              if (d < 0) {
                vis = false;
                if (-d < fs) fs = -d;
                break;
              }
              if (d < fs) fs = d;
            }
            if (!vis) continue;
          }
          if (test !== null && !test(c)) {
            culled += T[c];
            continue;
          }
          O[n++] = c;
          tris += T[c];
        }
      }
    }
  }
  R.clusters = O.subarray(0, n);
  R.n = n;
  R.triangles = tris;
  R.culled = culled;
  R.threshold = thr;
  R.slack = slack;
  R.fslack = fs;
  return R;
}

export function memo(h) {
  const S = prepare(h);
  const M = {
    buf: new Uint32Array(Math.min(h.count, 256)),
    n: 0,
    tris: 0,
    culled: 0,
    ok: false,
    eye: [0, 0, 0],
    k: 0,
    pad: 0,
    pl: new Float64Array(24),
    np: 0,
    slack: 0,
    fs: 0,
    tag: null,
    changed: true,
    hits: 0,
  };
  M.get = (v, thr, test, tag, extra = 0) => {
    const pl = v.planes,
      np = pl ? Math.min(pl.length, 6) : 0,
      k = thr > 0 ? v.ppu / thr : Infinity;
    M.changed = false;
    if (M.ok && M.tag === tag && !v.ortho && np === M.np && (v.pad || 0) === M.pad && k === M.k) {
      const x = v.eye[0] - M.eye[0],
        y = v.eye[1] - M.eye[1],
        z = v.eye[2] - M.eye[2],
        mv = Math.sqrt(x * x + y * y + z * z);
      if (mv <= M.slack) {
        let f = 0;
        const b = S.bound;
        for (let i = 0; i < np; i++) {
          const q = pl[i],
            o = i * 4,
            P = M.pl;
          const a =
            q[0] * b[0] +
            q[1] * b[1] +
            q[2] * b[2] +
            q[3] -
            (P[o] * b[0] + P[o + 1] * b[1] + P[o + 2] * b[2] + P[o + 3]);
          const dx = q[0] - P[o],
            dy = q[1] - P[o + 1],
            dz = q[2] - P[o + 2],
            m = Math.abs(a) + Math.sqrt(dx * dx + dy * dy + dz * dz) * b[3];
          if (m > f) f = m;
        }
        if (f <= M.fs) {
          M.hits++;
          return M;
        }
      }
    }
    const s = choose(h, v, thr, test);
    let same = M.ok && s.n === M.n;
    if (same)
      for (let i = 0; i < s.n; i++)
        if (M.buf[i] !== s.clusters[i]) {
          same = false;
          break;
        }
    if (!same) {
      if (M.buf.length < s.n) M.buf = new Uint32Array(Math.min(h.count, Math.max((s.n * 1.5) | 0, 256)));
      M.buf.set(s.clusters);
      M.changed = true;
    }
    M.n = s.n;
    M.tris = s.triangles;
    M.culled = s.culled;
    const eps = 1e-7 * (1 + S.bound[3]);
    M.ok = !(pl && pl.length > 6) && extra >= 0;
    M.tag = tag;
    M.k = k;
    M.pad = v.pad || 0;
    M.np = np;
    M.eye[0] = v.eye[0];
    M.eye[1] = v.eye[1];
    M.eye[2] = v.eye[2];
    for (let i = 0; i < np; i++) for (let j = 0; j < 4; j++) M.pl[i * 4 + j] = pl[i][j];
    M.slack = Math.max(0, s.slack - eps);
    M.fs = Math.max(0, s.fslack - eps);
    if (test) {
      M.slack = Math.min(M.slack, extra);
      M.fs = Math.min(M.fs, extra);
    }
    return M;
  };
  return M;
}

export function density(h, base) {
  const S = prepare(h),
    b = S.bound[3] || 1,
    v = { eye: [0, 0, 0], ppu: 1, ortho: true, planes: null, pad: 0 };
  const e0 = b * 2e-5,
    N = 64,
    T = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const n = choose(h, v, e0 * Math.pow(2, i / 4)).triangles;
    T[i] = i ? Math.min(T[i - 1], n) : n;
  }
  const errFor = (n) => {
    if (n >= T[0]) return 0;
    let i = 1;
    while (i < N && T[i] > n) i++;
    if (i === N) return e0 * Math.pow(2, (N - 1) / 4);
    const f = T[i - 1] > T[i] ? (T[i - 1] - n) / (T[i - 1] - T[i]) : 1;
    return e0 * Math.pow(2, (i - 1 + f) / 4);
  };
  return { base, errFor, root: T[N - 1] };
}

export function below(D, m, thr, k, from = 0.006) {
  if (!D || !(k > 0) || !(thr > 0) || D.base < 4000 || m <= from) return 1;
  const u = Math.min(1, Math.log2(m / from) / 2);
  const share = 3 * Math.pow(1 / 6, u);
  const want = D.errFor(D.base * share) / (m * thr);
  if (!(want > 1)) return 1;
  const f = Math.min(want, 1 + k * Math.min(1, u * 2));
  return Math.pow(2, Math.floor(Math.log2(f) * 8) / 8);
}
