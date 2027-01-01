const TAU = 6.283185307;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function hash(i, j = 0) {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const LANDING = [-2.98, -19.31];

const FIT = { tone: 1.06, tint: [1.0, 1.0, 1.1], gain: 0.02, far: 1.02 };

function generator() {
  const CH = 10;
  function read(g) {
    const P = g.position,
      N = g.normal,
      U = g.uv,
      C = g.color,
      E = g.extra,
      I = g.index,
      G = g.gain,
      nv = P.length / 3;
    const leaves = [],
      rest = [],
      clumps = [];
    let clump = null;
    const first = new Int32Array(nv).fill(-1);
    let v0 = -1,
      v1 = -1;
    const runs = [];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        lo = Math.min(a, b, c),
        hi = Math.max(a, b, c);
      if (v0 < 0 || lo > v1 || hi < v0) {
        if (v0 >= 0) runs.push([v0, v1, first[v0], t]);
        v0 = lo;
        v1 = hi;
        first[v0] = t;
      } else {
        if (lo < v0) {
          first[lo] = first[v0];
          v0 = lo;
        }
        if (hi > v1) v1 = hi;
      }
    }
    if (v0 >= 0) runs.push([v0, v1, first[v0], I.length]);
    const put = (A, o, v) => {
      A[o] = P[v * 3];
      A[o + 1] = P[v * 3 + 1];
      A[o + 2] = P[v * 3 + 2];
      A[o + 3] = N[v * 3];
      A[o + 4] = N[v * 3 + 1];
      A[o + 5] = N[v * 3 + 2];
      A[o + 6] = C[v * 4];
      A[o + 7] = C[v * 4 + 1];
      A[o + 8] = C[v * 4 + 2];
      A[o + 9] = G ? G[v] : 0;
    };
    for (const [a, b, t0, t1] of runs) {
      const n = b - a + 1;
      const ok =
        n === 17 &&
        t1 - t0 === 60 &&
        E[a * 4] >= 1 &&
        U[a * 2 + 1] < 0.01 &&
        U[(a + 16) * 2 + 1] > 0.99 &&
        Math.abs(U[(a + 2) * 2] - 0.5) < 0.01;
      if (!ok) {
        rest.push([t0, t1]);
        if (E[a * 4] < 1) {
          clump = { i: clumps.length, x: P[a * 3], y: P[a * 3 + 1], z: P[a * 3 + 2], leaves: [] };
          clumps.push(clump);
        }
        continue;
      }
      if (!clump) {
        clump = { i: 0, x: P[a * 3], y: P[a * 3 + 1], z: P[a * 3 + 2], leaves: [] };
        clumps.push(clump);
      }
      const S = new Float32Array(21 * CH),
        V = new Float32Array(7);
      for (let r = 0; r < 7; r++)
        for (let k = 0; k < 3; k++) {
          const v = r === 0 ? a : r === 6 ? a + 16 : a + 1 + (r - 1) * 3 + k;
          put(S, (r * 3 + k) * CH, v);
          V[r] = U[v * 2 + 1];
        }
      const m0 = CH,
        m6 = 19 * CH;
      let tx = S[m6] - S[m0],
        ty = S[m6 + 1] - S[m0 + 1],
        tz = S[m6 + 2] - S[m0 + 2];
      const L = Math.hypot(tx, ty, tz) || 1e-3;
      tx /= L;
      ty /= L;
      tz /= L;
      let W = 0,
        wr = 3;
      for (let r = 1; r < 6; r++) {
        const l = r * 3 * CH,
          q = l + 2 * CH,
          w = Math.hypot(S[q] - S[l], S[q + 1] - S[l + 1], S[q + 2] - S[l + 2]);
        if (w > W) {
          W = w;
          wr = r;
        }
      }
      const l = wr * 3 * CH,
        q = l + 2 * CH,
        m = l + CH;
      let sx = S[q] - S[l],
        sy = S[q + 1] - S[l + 1],
        sz = S[q + 2] - S[l + 2],
        d = sx * tx + sy * ty + sz * tz;
      sx -= tx * d;
      sy -= ty * d;
      sz -= tz * d;
      let sl = Math.hypot(sx, sy, sz) || 1;
      sx /= sl;
      sy /= sl;
      sz /= sl;
      let nx = sy * tz - sz * ty,
        ny = sz * tx - sx * tz,
        nz = sx * ty - sy * tx;
      const flip = nx * S[m + 3] + ny * S[m + 4] + nz * S[m + 5] < 0;
      if (flip) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const f = {
        S,
        V,
        L,
        W,
        T: [tx, ty, tz],
        X: [sx, sy, sz],
        N: [nx, ny, nz],
        flip,
        v: a,
        t0,
        t1,
        ex: [E[a * 4], E[a * 4 + 1], E[a * 4 + 2], E[a * 4 + 3]],
        c: [S[m], S[m + 1], S[m + 2]],
        clump,
        i: leaves.length,
        rank: clump.leaves.length,
      };
      leaves.push(f);
      clump.leaves.push(f);
    }
    return { leaves, rest, clumps };
  }
  const NS = 32,
    TC = 3 * 10;
  function prepare(f) {
    const S = f.S,
      [tx, ty, tz] = f.T,
      [sx, sy, sz] = f.X,
      [nx, ny, nz] = f.N,
      ox = S[10],
      oy = S[11],
      oz = S[12];
    const Q = new Float64Array(21 * 10);
    for (let i = 0; i < 21; i++) {
      const o = i * 10,
        a = S[o] - ox,
        b = S[o + 1] - oy,
        c = S[o + 2] - oz,
        d = S[o + 3],
        e = S[o + 4],
        h = S[o + 5];
      Q[o] = a * tx + b * ty + c * tz;
      Q[o + 1] = a * sx + b * sy + c * sz;
      Q[o + 2] = a * nx + b * ny + c * nz;
      Q[o + 3] = d * tx + e * ty + h * tz;
      Q[o + 4] = d * sx + e * sy + h * sz;
      Q[o + 5] = d * nx + e * ny + h * nz;
      Q[o + 6] = S[o + 6];
      Q[o + 7] = S[o + 7];
      Q[o + 8] = S[o + 8];
      Q[o + 9] = S[o + 9];
    }
    f.Q = Q;
    f.o = [ox, oy, oz];
    let sl = 0;
    for (let r = 2; r <= 4; r++) {
      const m = (r * 3 + 1) * 10;
      for (const e of [m - 10, m + 10]) sl += (Q[e + 2] - Q[m + 2]) / (Math.abs(Q[e + 1] - Q[m + 1]) || 1e-3);
    }
    f.slope = sl / 6;
  }
  function spline(f, t, out, o) {
    const V = f.V,
      Q = f.Q;
    let r = 0;
    while (r < 5 && t > V[r + 1]) r++;
    const u = clamp((t - V[r]) / (V[r + 1] - V[r] || 1)),
      u2 = u * u,
      u3 = u2 * u;
    const w0 = -0.5 * u3 + u2 - 0.5 * u,
      w1 = 1.5 * u3 - 2.5 * u2 + 1,
      w2 = -1.5 * u3 + 2 * u2 + 0.5 * u,
      w3 = 0.5 * u3 - 0.5 * u2;
    for (let k = 0; k < 3; k++) {
      const a = (Math.max(0, r - 1) * 3 + k) * 10,
        b = (r * 3 + k) * 10,
        c = (r * 3 + 3 + k) * 10,
        d = (Math.min(6, r + 2) * 3 + k) * 10,
        p = o + k * 10;
      for (let i = 0; i < 3; i++) out[p + i] = Q[a + i] * w0 + Q[b + i] * w1 + Q[c + i] * w2 + Q[d + i] * w3;
      for (let i = 3; i < 10; i++) out[p + i] = Q[b + i] + (Q[c + i] - Q[b + i]) * u;
    }
  }
  function table(f) {
    if (f.tab) return f.tab;
    const A = new Float32Array((NS + 1) * TC);
    for (let i = 0; i <= NS; i++) spline(f, i / NS, A, i * TC);
    return (f.tab = A);
  }
  const HABIT = [
    { name: 'crease', fold: 0.95, cup: -0.35, twist: 0.3, arch: 0.03, curl: 0.04, face: 0, k: 1.0 },
    { name: 'dome', fold: 0.3, cup: -0.95, twist: 0.3, arch: 0.1, curl: -0.06, face: 0, k: 0.95 },
    { name: 'open', fold: 0.45, cup: 0.35, twist: 0.85, arch: 0.03, curl: 0.03, face: 1, k: 1.05 },
    { name: 'turned', fold: 0.55, cup: -0.4, twist: 0.85, arch: 0.06, curl: -0.03, face: -0.6, k: 1.0 },
    { name: 'spoon', fold: 0.4, cup: 0.7, twist: 0.4, arch: -0.05, curl: 0.07, face: 0, k: 0.95 },
  ];
  function shape(K, R, o) {
    const sun = K.sun || [0.74, 0.67, 0],
      sl = Math.hypot(sun[0], sun[2]) || 1,
      ux = sun[0] / sl,
      uz = sun[2] / sl;
    const groups = [];
    for (const c of R.clumps) {
      let g = null,
        bd = o.group;
      for (const h of groups) {
        const d = Math.hypot(h.x - c.x, h.z - c.z);
        if (d < bd) {
          bd = d;
          g = h;
        }
      }
      if (!g) {
        g = { i: groups.length, x: c.x, z: c.z, h: -1 };
        groups.push(g);
        const used = new Set(
          groups.filter((h) => h !== g && Math.hypot(h.x - c.x, h.z - c.z) < o.group * 2.6).map((h) => h.h),
        );
        let h = Math.floor(hash(g.i, 21) * HABIT.length);
        for (let n = 0; n < HABIT.length && used.has(h); n++) h = (h + 1) % HABIT.length;
        g.h = h;
        g.sgn = hash(g.i, 22) < 0.5 ? -1 : 1;
      }
      c.g = g;
      c.h = HABIT[g.h];
    }
    R.groups = groups.length;
    for (const c of R.clumps) {
      const h = c.h,
        k = h.k * (0.85 + 0.3 * hash(c.i, 12)),
        cj = (s) => hash(c.i, s) - 0.5,
        n = c.leaves.length;
      const cfold = h.fold * (1 + cj(31) * 0.3),
        ccup = h.cup * (1 + cj(32) * 0.3),
        ctw = h.twist * (1 + cj(33) * 0.3);
      for (const f of c.leaves) {
        prepare(f);
        const j = (s) => hash(f.i, s) - 0.5,
          up = n > 1 ? f.rank / (n - 1) : 1;
        f.up = up;
        const xs = f.X[0] * ux + f.X[2] * uz,
          ts = f.T[0] * ux + f.T[2] * uz;
        let sgn = c.g.sgn,
          tw = ctw,
          curl = h.curl;
        if (h.face) {
          sgn = (xs > 0 ? -1 : 1) * Math.sign(h.face);
          tw *= (0.55 + 0.6 * Math.abs(xs)) * Math.abs(h.face);
          curl += -0.07 * h.face * ts;
        }
        f.fold = cfold * (0.8 + 0.4 * up) + j(1) * 0.2;
        f.cup = ccup + j(2) * 0.25;
        f.twist = tw * sgn * (1 + j(3) * 0.5);
        f.arch = h.arch + j(4) * 0.03;
        f.curl = curl + j(5) * 0.03;
        f.asym = j(6) * 0.3;
        f.wave = 0.006 + 0.01 * hash(f.i, 7);
        f.ph = hash(f.i, 8) * TAU;
        f.vk = 0.6 + 0.8 * hash(f.i, 9);
        let near = 9;
        for (let i = 0; i < 21; i++)
          near = Math.min(near, Math.hypot(f.S[i * 10] - LANDING[0], f.S[i * 10 + 2] - LANDING[1]));
        f.near = near;
        const clear = ss(R.clear, R.clear + 0.06, near);
        const want = Math.min(0.015, Math.max(f.L > 0.065 ? 0.0085 : 0, f.L * 0.155 * k * (0.9 + 0.2 * hash(f.i, 10))));
        f.want = want * o.form * (0.5 + 0.5 * clear);
        f.wk = o.wide;
        f.lit = K.lit ? K.lit(f.c[0], f.c[1], f.c[2]) : 1;
        fit(f);
      }
    }
  }
  const grow = (t) => ss(0, 0.3, t);
  const D = new Float64Array(6);
  const BT = 64,
    BTab = new Float64Array((BT + 1) * 6);
  function terms(f, t, o, A) {
    const g = grow(t),
      env = Math.sin(Math.PI * t),
      tw = f.twist * (0.45 * t + 0.55 * t * t);
    A[o] = f.fold * (1.15 - 0.4 * t) * g;
    A[o + 1] = f.cup * (0.6 + 0.4 * env) * g;
    A[o + 2] = Math.cos(tw);
    A[o + 3] = Math.sin(tw);
    A[o + 4] = (f.arch * env + f.curl * t * t) * f.L - f.mid * g;
    A[o + 5] = env;
  }
  let cur = null;
  function bend(f, t, q, u, x, y, mu, mx, my, wv) {
    const a = q < 0 ? -q : q,
      sg = q < 0 ? -1 : 1;
    let dx = x - mx,
      dy = y - my;
    const du = u - mu;
    let fo, cu, c, s, rise, env;
    if (cur === f) {
      const z = t * BT,
        i = z >= BT ? BT - 1 : z | 0,
        w = z - i,
        o = i * 6,
        B = BTab;
      fo = B[o] + (B[o + 6] - B[o]) * w;
      cu = B[o + 1] + (B[o + 7] - B[o + 1]) * w;
      c = B[o + 2] + (B[o + 8] - B[o + 2]) * w;
      s = B[o + 3] + (B[o + 9] - B[o + 3]) * w;
      rise = B[o + 4] + (B[o + 10] - B[o + 4]) * w;
      env = B[o + 5];
    } else {
      terms(f, t, 0, T6);
      fo = T6[0];
      cu = T6[1];
      c = T6[2];
      s = T6[3];
      rise = T6[4];
      env = T6[5];
    }
    const w = Math.sqrt(dx * dx + dy * dy);
    if (w > 1e-7 && a > 0.01) {
      let h = (fo + cu * (1 + f.asym * sg) * a * (0.5 + 0.5 * a)) * w;
      if (wv) h += f.wave * f.L * Math.sin(t * 11 + f.ph + sg * 1.7) * a * a * env;
      const ny = dy + h,
        nl = Math.sqrt(dx * dx + ny * ny) || 1,
        k = 1 + (w / nl - 1) * 0.3;
      dx *= k;
      dy = ny * k;
    }
    dx *= 1 + f.wide * Math.min(1, t * 4);
    D[0] = mu + du;
    D[1] = mx + dx * c - dy * s;
    D[2] = my + dx * s + dy * c + rise;
  }
  const T6 = new Float64Array(6);
  function load(f) {
    cur = null;
    if (!f.k) return;
    for (let i = 0; i <= BT; i++) terms(f, i / BT, i * 6, BTab);
    cur = f;
  }
  function fit(f) {
    cur = null;
    const Q = f.Q;
    f.mid = 0;
    f.k = 0;
    f.peak = 0;
    f.wide = 0;
    if (f.want <= 1e-5) return;
    let sum = 0,
      ws = 0;
    for (let r = 1; r < 7; r++) {
      const m = (r * 3 + 1) * 10,
        t = f.V[r];
      for (let k = -1; k <= 1; k++) {
        const e = m + k * 10;
        bend(f, t, k, Q[e], Q[e + 1], Q[e + 2], Q[m], Q[m + 1], Q[m + 2], 0);
        const w = r === 6 ? 0.3 : 1;
        sum += (D[2] - Q[e + 2]) * w;
        ws += grow(t) * w;
      }
    }
    f.mid = (sum / ws) * 0.85;
    let pk = 0;
    for (let r = 1; r < 7; r++) {
      const m = (r * 3 + 1) * 10,
        t = f.V[r];
      for (let k = -1; k <= 1; k++) {
        const e = m + k * 10;
        bend(f, t, k, Q[e], Q[e + 1], Q[e + 2], Q[m], Q[m + 1], Q[m + 2], 0);
        pk = Math.max(pk, Math.hypot(D[0] - Q[e], D[1] - Q[e + 1], D[2] - Q[e + 2]));
      }
    }
    f.k = pk > 1e-6 ? Math.min(2.2, f.want / pk) : 0;
    f.peak = pk * f.k;
    if (f.k)
      f.wide = Math.min(
        0.1 / f.k,
        (Math.max(0, f.fold + f.cup * 0.6) * 0.07 + Math.abs(f.twist) * 0.06 + 0.02 / f.k) * f.wk,
      );
  }
  function expose(K, R, g) {
    const c = K.cam(23.6),
      W = 320,
      H = 320,
      Z = new Float32Array(W * H).fill(1e9),
      ID = new Int32Array(W * H).fill(-1),
      n = R.leaves.length;
    const own = new Int32Array(g.position.length / 3).fill(-1);
    for (const f of R.leaves) {
      own.fill(f.i, f.v, f.v + 17);
      f.px = 0;
      f.cpx = 0;
    }
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9;
    for (const f of R.leaves) {
      const s = c.at(f.c[0], f.c[1], f.c[2]);
      if (s) {
        x0 = Math.min(x0, s[0]);
        x1 = Math.max(x1, s[0]);
        y0 = Math.min(y0, s[1]);
        y1 = Math.max(y1, s[1]);
      }
    }
    x0 -= 0.02;
    x1 += 0.02;
    y0 -= 0.02;
    y1 += 0.02;
    const kx = W / (x1 - x0),
      ky = H / (y1 - y0),
      th = (c.tv * 16) / 9,
      area = (1920 * 1080) / (kx * ky);
    const draw = (G, ids) => {
      const P = G.position,
        I = G.index,
        nv = P.length / 3,
        S = new Float32Array(nv * 3),
        e = c.e,
        F = c.f,
        Rr = c.r,
        U = c.u;
      for (let v = 0; v < nv; v++) {
        const a = P[v * 3] - e[0],
          b = P[v * 3 + 1] - e[1],
          d = P[v * 3 + 2] - e[2],
          z = a * F[0] + b * F[1] + d * F[2];
        S[v * 3] = (0.5 + (0.5 * (a * Rr[0] + b * Rr[1] + d * Rr[2])) / (z * th) - x0) * kx;
        S[v * 3 + 1] = (0.5 - (0.5 * (a * U[0] + b * U[1] + d * U[2])) / (z * c.tv) - y0) * ky;
        S[v * 3 + 2] = z;
      }
      for (let t = 0; t < I.length; t += 3) {
        const A = I[t] * 3,
          B = I[t + 1] * 3,
          C = I[t + 2] * 3,
          za = S[A + 2],
          zb = S[B + 2],
          zc = S[C + 2];
        if (za < 0.05 || zb < 0.05 || zc < 0.05) continue;
        const ax = S[A],
          ay = S[A + 1],
          bx = S[B] - ax,
          by = S[B + 1] - ay,
          cx = S[C] - ax,
          cy = S[C + 1] - ay;
        const l = Math.max(0, Math.floor(ax + Math.min(0, bx, cx))),
          r = Math.min(W - 1, Math.ceil(ax + Math.max(0, bx, cx))),
          tp = Math.max(0, Math.floor(ay + Math.min(0, by, cy))),
          bt = Math.min(H - 1, Math.ceil(ay + Math.max(0, by, cy)));
        if (l > r || tp > bt) continue;
        const det = bx * cy - cx * by;
        if (Math.abs(det) < 1e-9) continue;
        const id = 1 / det,
          who = ids ? ids[I[t]] : -1;
        for (let y = tp; y <= bt; y++)
          for (let x = l; x <= r; x++) {
            const px = x + 0.5 - ax,
              py = y + 0.5 - ay,
              u = (px * cy - cx * py) * id,
              v = (bx * py - px * by) * id;
            if (u < 0 || v < 0 || u + v > 1) continue;
            const z = za + (zb - za) * u + (zc - za) * v,
              q = y * W + x;
            if (z < Z[q]) {
              Z[q] = z;
              ID[q] = who;
            }
          }
      }
    };
    draw(g, own);
    const occ = K.get('ev-drop-fern')?.geo;
    if (occ?.index) draw(occ, null);
    const cnt = new Float32Array(n);
    for (let i = 0; i < W * H; i++) if (ID[i] >= 0) cnt[ID[i]] += area;
    const views = [];
    for (const [name, wt] of [
      ['v-stones', 1.3],
      ['v-foliage', 1],
      ['v-fig', 0.4],
    ])
      if (K.views?.[name]) for (const s of [0, 1.5, 3]) views.push([K.close(name, s), wt]);
    const c0 = K.cam(21.6),
      c1 = K.cam(24.7);
    for (const f of R.leaves) {
      const [x, y, z] = f.c,
        mm = K.footprint(x, y, z, { close: false }),
        seen = cnt[f.i];
      f.mm = mm;
      const s = c.at(x, y, z);
      f.px = c0.sees(x, y, z, 0.02) || c1.sees(x, y, z, 0.02) ? seen : 0;
      const focus = s
        ? (1 - 0.5 * ss(0.5, 0.43, s[1])) * (1 - 0.4 * ss(0.97, 1.04, s[0])) * (1 - 0.3 * ss(0.72, 0.8, s[1]))
        : 0.3;
      const fine = mm < 1e9 ? 1.1 / Math.max(0.6, mm) : 0.3,
        lit = 0.7 + 0.5 * f.lit;
      f.imp = (4 + Math.sqrt(f.px) * 6 + f.px * 0.25) * focus * fine * lit;
      if (views.length) {
        const m0 = s ? c.mm(s[2]) : 1;
        for (const [v, wt] of views) {
          const q = v.at(x, y, z);
          if (q && q[0] > -0.06 && q[0] < 1.06 && q[1] > -0.06 && q[1] < 1.06)
            f.cpx = Math.max(f.cpx, (seen + (seen > 0 ? 10 : 0)) * (m0 / v.mm(q[2])) ** 2 * wt);
        }
        f.cimp = (2 + Math.sqrt(f.cpx) * 4 + f.cpx * 0.12 + f.imp * 0.15) * lit;
      } else f.cimp = f.imp;
    }
  }
  const TIERS = [
    { rows: [0, 0.16, 0.36, 0.56, 0.75, 0.9, 1], cols: [0, 1] },
    { rows: [0, 0.1, 0.22, 0.36, 0.5, 0.64, 0.78, 0.9, 1], cols: [0, 0.45, 1] },
    { n: 10, cols: [0, 0.25, 0.6, 1] },
    { n: 12, cols: [0, 0.15, 0.4, 0.7, 1], rim: 1 },
    { per: [0, 0.5], cols: [0, 0.12, 0.3, 0.52, 0.76, 1], veins: 0.8, rim: 1 },
    { per: [0, 0.3, 0.65], cols: [0, 0.08, 0.2, 0.35, 0.52, 0.7, 0.86, 1], veins: 1, rim: 1 },
  ];
  const slant = (a) => 2.2 * a + 0.8 * a * a,
    S0 = slant(0.5);
  for (const T of TIERS) {
    if (T.n)
      T.rows = Array.from({ length: T.n + 1 }, (_, j) => {
        const u = j / T.n;
        return u * 0.75 + (0.5 - 0.5 * Math.cos(Math.PI * u)) * 0.25;
      });
    T.q = [
      ...T.cols
        .slice()
        .reverse()
        .map((v) => -v),
      ...T.cols,
    ];
    T.side = T.q.map((v, i) => (i < T.cols.length ? -1 : 1));
    T.w = T.q.length;
    T.mid = T.cols.length;
    T.R = T.per ? 9 * T.per.length + 2 : T.rows.length - 1;
    T.tris = (T.R - 1) * (T.w - 2) * 2 + (T.rim ? (T.R - 2) * (T.per ? 2 : 4) : 0);
  }
  function allot(list, budget, top, key = 'imp') {
    let tot = 0;
    for (const f of list) tot += f[key];
    const base = TIERS[0].tris * list.length,
      spare = Math.max(0, budget - base);
    const pick = (f, s) => {
      const want = TIERS[0].tris + (f[key] / tot) * spare * s;
      let t = 0;
      while (t < top && TIERS[t + 1].tris <= want * 1.25) t++;
      return t;
    };
    let lo = 0.01,
      hi = 2000;
    for (let i = 0; i < 20; i++) {
      const s = Math.sqrt(lo * hi);
      let n = 0;
      for (const f of list) n += TIERS[pick(f, s)].tris;
      if (n > budget) hi = s;
      else lo = s;
    }
    let n = 0;
    for (const f of list) {
      f.tier = pick(f, lo);
      n += TIERS[f.tier].tris;
    }
    return n;
  }
  const MAXV = 40 * 18,
    GP = new Float64Array(MAXV * 3),
    GB = new Float64Array(MAXV * 3),
    GO = new Float64Array(MAXV * 3),
    GC = new Float64Array(MAXV * 4),
    GT = new Float64Array(MAXV),
    GV = new Float64Array(MAXV),
    GN = new Float64Array(MAXV * 3);
  const RW = new Float64Array(TC),
    ROWT = new Float64Array(48),
    ROWP = new Float64Array(48),
    VK = new Float64Array(32);
  function at(A, t) {
    const x = clamp(t) * NS,
      i = x >= NS ? NS - 1 : x | 0,
      u = x - i,
      o = i * TC;
    for (let k = 0; k < TC; k++) RW[k] = A[o + k] + (A[o + TC + k] - A[o + k]) * u;
  }
  function at2(A, t, e) {
    const x = clamp(t) * NS,
      i = x >= NS ? NS - 1 : x | 0,
      u = x - i,
      o = i * TC;
    for (let k = 10; k < 20; k++) RW[k] = A[o + k] + (A[o + TC + k] - A[o + k]) * u;
    for (let k = e; k < e + 10; k++) RW[k] = A[o + k] + (A[o + TC + k] - A[o + k]) * u;
  }
  const B0 = new Float64Array(3);
  function point(f, t, q, wv) {
    const a = q < 0 ? -q : q,
      e = q < 0 ? 0 : 20,
      mu = RW[10],
      mx = RW[11],
      my = RW[12];
    const u = (B0[0] = mu + (RW[e] - mu) * a),
      x = (B0[1] = mx + (RW[e + 1] - mx) * a),
      y = (B0[2] = my + (RW[e + 2] - my) * a);
    if (!f.k) {
      D[0] = u;
      D[1] = x;
      D[2] = y;
      return;
    }
    bend(f, t, q, u, x, y, mu, mx, my, wv);
    const k = f.k;
    D[0] = u + (D[0] - u) * k;
    D[1] = x + (D[1] - x) * k;
    D[2] = y + (D[2] - y) * k;
  }
  const DN = new Float64Array(3);
  const cushion = (fr) => {
    const s = Math.sin(fr * Math.PI);
    return s * s * (1.3 - 0.3 * s * s) + 0.1;
  };
  const reachOf = (t, a) => ss(0.04, 0.25, a) * (1 - ss(0.55, 0.95, a)) * ss(0.1, 0.28, t) * (1 - ss(0.7, 0.9, t));
  function build(g, R, o) {
    let nv = 0,
      ni = 0;
    for (const f of R.leaves) {
      const T = TIERS[f.tier];
      nv += (T.R + 3) * (T.w + 2);
      ni += (T.R + 3) * (T.w + 2) * 6;
    }
    for (const [a, b] of R.rest) {
      ni += b - a;
      nv += b - a;
    }
    const P = new Float32Array(nv * 3),
      N = new Float32Array(nv * 3),
      U = new Float32Array(nv * 2),
      C = new Float32Array(nv * 4),
      E = new Float32Array(nv * 4),
      G = new Float32Array(nv),
      B = new Float32Array(nv * 3),
      I = new Uint32Array(ni);
    let n = 0,
      m = 0;
    const occ = o.occ,
      fk = Math.min(1, o.form),
      lift = 1 + (FIT.tone - 1) * fk,
      tr = o.tone * lift * (1 + (FIT.tint[0] - 1) * fk),
      tg = o.tone * lift * (1 + (FIT.tint[1] - 1) * fk),
      tb = o.tone * lift * (1 + (FIT.tint[2] - 1) * fk),
      gadd = o.gain + FIT.gain * fk;
    const keepOut = R.clear + 0.0005;
    let guard = false;
    let f, tx, ty, tz, sx, sy, sz, nx, ny, nz, ox, oy, oz, b0, b1, b2, alpha;
    const vert = (u, x, y, nu, nxx, nyy, s, t, r, gg, b, gain) => {
      const i3 = n * 3,
        i4 = n * 4;
      let X = ox + tx * u + sx * x + nx * y,
        Z = oz + tz * u + sz * x + nz * y;
      if (guard) {
        const dx = X - LANDING[0],
          dz = Z - LANDING[1],
          d = Math.sqrt(dx * dx + dz * dz);
        if (d < keepOut) {
          X = LANDING[0] + (dx / d) * keepOut;
          Z = LANDING[1] + (dz / d) * keepOut;
        }
      }
      P[i3] = X;
      P[i3 + 1] = oy + ty * u + sy * x + ny * y;
      P[i3 + 2] = Z;
      const l = 1 / (Math.sqrt(nu * nu + nxx * nxx + nyy * nyy) || 1);
      nu *= l;
      nxx *= l;
      nyy *= l;
      N[i3] = tx * nu + sx * nxx + nx * nyy;
      N[i3 + 1] = ty * nu + sy * nxx + ny * nyy;
      N[i3 + 2] = tz * nu + sz * nxx + nz * nyy;
      U[n * 2] = s;
      U[n * 2 + 1] = t;
      C[i4] = r * tr;
      C[i4 + 1] = gg * tg;
      C[i4 + 2] = b * tb;
      C[i4 + 3] = alpha;
      G[n] = gain + gadd;
      const e = f.ex;
      E[i4] = e[0];
      E[i4 + 1] = e[1];
      E[i4 + 2] = e[2];
      E[i4 + 3] = e[3];
      B[i3] = b0;
      B[i3 + 1] = b1;
      B[i3 + 2] = b2;
      return n++;
    };
    const tri = (a, b, c) => {
      const A = a * 3,
        Bb = b * 3,
        Cc = c * 3,
        ux = P[Bb] - P[A],
        uy = P[Bb + 1] - P[A + 1],
        uz = P[Bb + 2] - P[A + 2],
        vx = P[Cc] - P[A],
        vy = P[Cc + 1] - P[A + 1],
        vz = P[Cc + 2] - P[A + 2];
      const cx = uy * vz - uz * vy,
        cy = uz * vx - ux * vz,
        cz = ux * vy - uy * vx;
      if (cx * cx + cy * cy + cz * cz < 1e-22) return;
      I[m++] = a;
      if (
        cx * (N[A] + N[Bb] + N[Cc]) +
          cy * (N[A + 1] + N[Bb + 1] + N[Cc + 1]) +
          cz * (N[A + 2] + N[Bb + 2] + N[Cc + 2]) <
        0
      ) {
        I[m++] = c;
        I[m++] = b;
      } else {
        I[m++] = b;
        I[m++] = c;
      }
    };
    const face = (a, b, c) => {
      I[m++] = a;
      if (f.flip) {
        I[m++] = c;
        I[m++] = b;
      } else {
        I[m++] = b;
        I[m++] = c;
      }
    };
    for (f of R.leaves) {
      const T = TIERS[f.tier],
        w = T.w,
        mid = T.mid,
        A = table(f),
        L = f.L;
      load(f);
      [tx, ty, tz] = f.T;
      [sx, sy, sz] = f.X;
      [nx, ny, nz] = f.N;
      [ox, oy, oz] = f.o;
      guard = f.k > 0 && f.near < keepOut + 0.04;
      b0 = g.bind ? g.bind[f.v * 3] : 0;
      b1 = g.bind ? g.bind[f.v * 3 + 1] : 0;
      b2 = g.bind ? g.bind[f.v * 3 + 2] : 1;
      alpha = g.color[f.v * 4 + 3];
      const vph = (f.ex[2] - Math.floor(f.ex[2])) * 5,
        amp = T.per ? L * o.vein * T.veins * f.vk * Math.min(1, o.form) : 0;
      let Rn = 0;
      if (T.per) {
        ROWT[0] = 0;
        ROWP[0] = vph - S0;
        const np = T.per.length;
        for (let k = Math.floor(vph - S0); k < vph - S0 + 10; k++)
          for (let i = 0; i < np; i++) {
            const p = k + T.per[i],
              t = (p - vph + S0) / 9;
            if (t > 0.035 && t < 0.965 && Rn < 44) {
              Rn++;
              ROWT[Rn] = t;
              ROWP[Rn] = p;
            }
          }
        Rn++;
        ROWT[Rn] = 1;
        ROWP[Rn] = 9 + vph - S0;
        for (let i = 0; i < 32; i++) {
          const h = hash(f.i * 32 + i, 77);
          VK[i] = h < 0.15 ? 0.35 : 0.7 + 0.6 * h;
        }
      } else {
        Rn = T.R;
        for (let j = 0; j <= Rn; j++) ROWT[j] = T.rows[j];
      }
      const wv = f.tier >= 2 ? 1 : 0,
        crease = clamp(f.fold * f.k * 1.2, 0, 1),
        nk = o.nk;
      const lat = lattice(f, A);
      for (let j = 0; j <= Rn; j++) {
        const t0 = ROWT[j];
        const win = T.per ? ss(0.02, 0.3, t0) * (1 - ss(0.68, 0.98, t0)) * 0.85 : 0;
        if (!win) at(A, t0);
        for (let i = 0; i < w; i++) {
          const q = T.q[i],
            side = T.side[i],
            a = q < 0 ? -q : q,
            e = side < 0 ? 0 : 20,
            v = j * w + i,
            k = v * 3,
            k4 = v * 4;
          let t = t0,
            uv = t0,
            cu = 0;
          if (T.per) {
            const off = (slant(a) - S0) / 9;
            t = t0 + off * win;
            if (win) at2(A, t, e);
            const hold = j === 0 || j === Rn ? 0 : ss(0.02, 0.16, t0) * (1 - ss(0.84, 0.98, t0));
            uv = clamp(t + off * (1 - win) * hold, 0, 1);
            const p = ROWP[j],
              vi = Math.floor(p + 1e-6),
              fr = p - vi;
            cu = (cushion(fr < 0 ? 0 : fr) - 0.62) * reachOf(t, a) * VK[(vi + (side > 0 ? 16 : 0)) & 31];
          }
          point(f, t, side * a, wv);
          GP[k] = D[0];
          GP[k + 1] = D[1];
          GP[k + 2] = D[2];
          GT[v] = t;
          GV[v] = uv;
          for (let c = 0; c < 3; c++) {
            GO[k + c] = RW[13 + c] + (RW[e + 3 + c] - RW[13 + c]) * a;
            GC[k4 + c] = RW[16 + c] + (RW[e + 6 + c] - RW[16 + c]) * a;
          }
          let gn = RW[19] + (RW[e + 9] - RW[19]) * a + occ * crease * 0.1 * (a - 0.5) * grow(t);
          latAt(lat, t, a, side);
          let nu = GO[k] + DN[0] * nk,
            nxx = GO[k + 1] + DN[1] * nk,
            nyy = GO[k + 2] + DN[2] * nk;
          if (amp) {
            GP[k + 2] += amp * cu;
            gn += occ * 0.08 * cu * T.veins;
            GB[k] = cu;
          }
          GN[k] = nu;
          GN[k + 1] = nxx;
          GN[k + 2] = nyy;
          GC[k4 + 3] = gn;
        }
      }
      if (amp)
        for (let j = 1; j < Rn; j++)
          for (let i = 0; i < w; i++) {
            const k = (j * w + i) * 3,
              d = k - w * 3,
              u = k + w * 3;
            const du = GP[u] - GP[d];
            if (du > 1e-5) {
              const sl = (amp * (GB[u] - GB[d])) / du;
              GN[k] -= sl * 1.3;
              GN[k + 1] += sl * 1.3 * T.side[i] * 0.6;
            }
          }
      const base = n;
      for (let j = 0; j <= Rn; j++)
        for (let i = 0; i < w; i++) {
          const v = j * w + i,
            k = v * 3,
            k4 = v * 4;
          vert(
            GP[k],
            GP[k + 1],
            GP[k + 2],
            GN[k],
            GN[k + 1],
            GN[k + 2],
            0.5 + 0.5 * T.q[i],
            GV[v],
            GC[k4],
            GC[k4 + 1],
            GC[k4 + 2],
            GC[k4 + 3],
          );
        }
      for (let j = 0; j < Rn; j++)
        for (let i = 0; i < w - 1; i++) {
          if (i === mid - 1) continue;
          const a = base + j * w + i;
          if (i < mid) {
            if (j) face(a, a + 1, a + w + 1);
            if (j < Rn - 1) face(a, a + w + 1, a + w);
          } else {
            if (j) face(a, a + 1, a + w);
            if (j < Rn - 1) face(a + 1, a + w + 1, a + w);
          }
        }
      if (T.rim) {
        const th = o.thick,
          step = T.per ? T.per.length - (T.per.length > 2 ? 1 : 0) : 1;
        for (const i of [0, w - 1]) {
          let prev = -1,
            pj = 0;
          const in1 = i ? i - 1 : 1;
          for (let j = 1; j < Rn; j += step) {
            const k = (j * w + i) * 3,
              k4 = (j * w + i) * 4,
              kk = (j * w + in1) * 3;
            let ex = GP[k] - GP[kk],
              ey = GP[k + 1] - GP[kk + 1],
              ez = GP[k + 2] - GP[kk + 2];
            const l = 1 / (Math.sqrt(ex * ex + ey * ey + ez * ez) || 1);
            ex *= l;
            ey *= l;
            ez *= l;
            let qx = GN[k],
              qy = GN[k + 1],
              qz = GN[k + 2];
            const ql = 1 / (Math.sqrt(qx * qx + qy * qy + qz * qz) || 1);
            qx *= ql;
            qy *= ql;
            qz *= ql;
            const dd = th * (0.4 + 0.6 * Math.sin(Math.PI * GT[j * w + i]));
            const v = vert(
              GP[k] - qx * dd - ex * dd * 0.4,
              GP[k + 1] - qy * dd - ey * dd * 0.4,
              GP[k + 2] - qz * dd - ez * dd * 0.4,
              ex * 0.8 + qx * 0.3,
              ey * 0.8 + qy * 0.3,
              ez * 0.8 + qz * 0.3,
              0.5 + 0.5 * T.q[i],
              GV[j * w + i],
              GC[k4],
              GC[k4 + 1],
              GC[k4 + 2],
              GC[k4 + 3],
            );
            if (prev >= 0) {
              for (let s = pj; s < j; s++) tri(base + s * w + i, base + (s + 1) * w + i, v);
              tri(base + pj * w + i, v, prev);
            }
            prev = v;
            pj = j;
          }
        }
      }
    }
    for (const [a, b] of R.rest)
      for (let t = a; t < b; t++) {
        const v = g.index[t];
        for (let c = 0; c < 3; c++) {
          P[n * 3 + c] = g.position[v * 3 + c];
          N[n * 3 + c] = g.normal[v * 3 + c];
          B[n * 3 + c] = g.bind ? g.bind[v * 3 + c] : c === 2 ? 1 : 0;
        }
        U[n * 2] = g.uv[v * 2];
        U[n * 2 + 1] = g.uv[v * 2 + 1];
        for (let c = 0; c < 4; c++) {
          C[n * 4 + c] = g.color[v * 4 + c];
          E[n * 4 + c] = g.extra[v * 4 + c];
        }
        G[n] = g.gain ? g.gain[v] : 0;
        I[m++] = n++;
      }
    return {
      position: P.slice(0, n * 3),
      normal: N.slice(0, n * 3),
      uv: U.slice(0, n * 2),
      color: C.slice(0, n * 4),
      extra: E.slice(0, n * 4),
      gain: G.slice(0, n),
      bind: B.slice(0, n * 3),
      index: I.slice(0, m),
    };
  }
  const LT = 6,
    LA = 2,
    LG = new Float64Array((LT + 1) * (LA + 1) * 6);
  function lattice(f, A) {
    if (f.lat !== undefined) return f.lat;
    if (!f.k) return (f.lat = null);
    const Z = new Float32Array((LT + 1) * 2 * (LA + 1) * 3),
      C1 = LA + 1;
    for (let h = 0; h < 2; h++) {
      const side = h ? 1 : -1;
      for (let j = 0; j <= LT; j++) {
        const t = 0.1 + (0.8 * j) / LT;
        at(A, t);
        for (let i = 0; i <= LA; i++) {
          point(f, t, side * (0.05 + (0.9 * i) / LA), 0);
          const o = (j * C1 + i) * 6;
          for (let c = 0; c < 3; c++) {
            LG[o + c] = B0[c];
            LG[o + 3 + c] = D[c];
          }
        }
      }
      for (let j = 0; j <= LT; j++)
        for (let i = 0; i <= LA; i++) {
          const l = (j * C1 + Math.max(0, i - 1)) * 6,
            r = (j * C1 + Math.min(LA, i + 1)) * 6,
            d = (Math.max(0, j - 1) * C1 + i) * 6,
            u = (Math.min(LT, j + 1) * C1 + i) * 6,
            o = ((j * 2 + h) * C1 + i) * 3;
          for (let s = 0; s < 6; s += 3) {
            const ax = (LG[r + s] - LG[l + s]) * side,
              ay = (LG[r + 1 + s] - LG[l + 1 + s]) * side,
              az = (LG[r + 2 + s] - LG[l + 2 + s]) * side,
              bx = LG[u + s] - LG[d + s],
              by = LG[u + 1 + s] - LG[d + 1 + s],
              bz = LG[u + 2 + s] - LG[d + 2 + s];
            const nu = by * az - bz * ay,
              nx = bz * ax - bx * az,
              ny = bx * ay - by * ax,
              k = (s ? 1 : -1) / (Math.sqrt(nu * nu + nx * nx + ny * ny) || 1);
            Z[o] += nu * k;
            Z[o + 1] += nx * k;
            Z[o + 2] += ny * k;
          }
        }
    }
    return (f.lat = Z);
  }
  function latAt(Z, t, a, side) {
    if (!Z) {
      DN[0] = DN[1] = DN[2] = 0;
      return;
    }
    const y = clamp((t - 0.1) / 0.8) * LT,
      x = clamp(a) * LA,
      j = Math.min(LT - 1, y | 0),
      i = Math.min(LA - 1, x | 0),
      fy = y - j,
      fx = x - i,
      st = 2 * (LA + 1) * 3,
      o = j * st + (side > 0 ? (LA + 1) * 3 : 0) + i * 3;
    for (let c = 0; c < 3; c++) {
      const p = Z[o + c] + (Z[o + 3 + c] - Z[o + c]) * fx,
        q = Z[o + st + c] + (Z[o + st + 3 + c] - Z[o + st + c]) * fx;
      DN[c] = p + (q - p) * fy;
    }
  }
  function levelsFor(K, p, o) {
    const R = read(p.geo);
    if (R.leaves.length < 100) return null;
    let clear = 9;
    const P = p.geo.position;
    for (let i = 0; i < P.length; i += 3) clear = Math.min(clear, Math.hypot(P[i] - LANDING[0], P[i + 2] - LANDING[1]));
    R.clear = clear;
    shape(K, R, o);
    expose(K, R, p.geo);
    const spec = [
      { err: 0, tris: o.tris * 1.9, top: 5, key: 'cimp' },
      { err: 0.001, tris: o.tris, top: 3, key: 'imp' },
      { err: 0.003, tris: 0, top: 0, key: 'imp', tone: 1 + (FIT.far - 1) * Math.min(1, o.form) },
    ];
    return {
      R,
      levels: spec.map((s) => {
        allot(R.leaves, s.tris, s.top, s.key);
        return { err: s.err, geo: build(p.geo, R, { ...o, tone: o.tone * (s.tone || 1) }) };
      }),
    };
  }
  return levelsFor;
}
export const levelsFor = (K, p, o) => generator()(K, p, o);
export const OPTS = {
  form: 1,
  tone: 1,
  gain: 0,
  wide: 1,
  occ: 1,
  nk: 1.0,
  thick: 0.0007,
  vein: 0.014,
  group: 0.16,
  tris: 135000,
};

export default {
  async build(K) {
    const p = K.k('bed', 1) ? K.get('ev-drop-cover') : null;
    if (!p?.geo?.index?.length) return;
    const t0 = performance.now(),
      o = { ...OPTS };
    o.form = K.k('form', 1);
    o.tone = K.k('tone', 1);
    o.gain = K.k('gain', 0);
    o.occ = K.k('occ', 1);
    for (const n of ['nk', 'vein', 'group', 'tris', 'wide']) o[n] = K.k(n, o[n]);
    const out = levelsFor(K, p, o);
    if (!out) return;
    K.replace(p, { levels: out.levels, film: 1 }, { name: 'ev-drop-cover', cut: false });
    K.stat({
      bed: { leaves: out.R.leaves.length, clumps: out.R.clumps.length, ms: Math.round(performance.now() - t0) },
    });
  },
};
