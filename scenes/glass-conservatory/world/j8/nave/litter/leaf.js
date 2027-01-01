import { Kit, ST, clamp, mix, ss, hash, vn, sn, rng, cell, normals, sweep } from './mesh.js';

const C3 = [0, 0, 0];

function damage(r, o, inside) {
  const cuts = [],
    holes = [];
  const pick = () => {
    for (let k = 0; k < 60; k++) {
      const p = o.sample(r);
      if (inside(p[0], p[1]) > 0.004) return p;
    }
    return o.sample(r);
  };
  for (let k = 0; k < (o.bites || 0); k++) {
    const e = o.edge(r);
    cuts.push({ x: e[0], y: e[1], r: r.r(0.006, 0.014) * (o.bite || 1), k: (r() * 99) | 0 });
  }
  const tears = [];
  for (let k = 0; k < (o.tears || 0); k++) {
    const e = o.edge(r);
    tears.push({
      x: e[0],
      y: e[1],
      dx: e[2],
      dy: e[3],
      len: e[4] * r.r(0.35, 0.85),
      w: r.r(0.003, 0.0065) * (o.tear || 1),
      k: (r() * 99) | 0,
    });
  }
  for (let k = 0; k < (o.holes || 0); k++) {
    const p = pick();
    holes.push({
      x: p[0],
      y: p[1],
      r: r.r(0.0022, 0.006) * (o.hole || 1),
      e: r.r(0.6, 1.3),
      a: r() * 3,
      k: (r() * 99) | 0,
    });
  }
  return (x, y, minR) => {
    let f = 1;
    for (const c of cuts) {
      const d = Math.hypot(x - c.x, y - c.y);
      if (d > c.r * 1.6 + 0.01) continue;
      const a = Math.atan2(y - c.y, x - c.x);
      f = Math.min(
        f,
        d - c.r * (1 + 0.22 * Math.sin(a * 3 + c.k) + 0.12 * Math.sin(a * 7 + c.k * 2) + 0.06 * Math.sin(a * 13)),
      );
    }
    for (const t of tears) {
      const px = x - t.x,
        py = y - t.y,
        s = px * t.dx + py * t.dy;
      if (s < -0.01 || s > t.len + 0.01) continue;
      const q = -px * t.dy + py * t.dx + 0.0008 * Math.sin(s * 500 + t.k),
        u = clamp(s / t.len),
        w = t.w * Math.pow(1 - u, 0.8) + 0.0004;
      if (w < minR * 0.6 && s > 0.002) continue;
      f = Math.min(f, Math.max(Math.abs(q) - w, s - t.len));
    }
    for (const h of holes) {
      if (h.r < minR) continue;
      const px = x - h.x,
        py = y - h.y;
      if (Math.abs(px) > 0.03 || Math.abs(py) > 0.03) continue;
      const c = Math.cos(h.a),
        s = Math.sin(h.a),
        u = (px * c + py * s) / h.e,
        v = (-px * s + py * c) * h.e,
        a = Math.atan2(v, u);
      f = Math.min(f, Math.hypot(u, v) - h.r * (1 + 0.25 * Math.sin(a * 3 + h.k) + 0.12 * Math.sin(a * 5 + h.k)));
    }
    return f;
  };
}

function emitSheet(K, S, ni, nj, lvl, o) {
  const W = nj + 1,
    n = (ni + 1) * W;
  const F = new Float32Array(n),
    A = new Float32Array(n),
    B = new Float32Array(n);
  const tmp = { p: [0, 0, 0], tint: [1, 1, 1] };
  for (let i = 0; i <= ni; i++)
    for (let j = 0; j <= nj; j++) {
      const k = i * W + j;
      A[k] = i / ni;
      B[k] = j / nj;
      F[k] = S.f(A[k], B[k]);
    }
  const keep = new Uint8Array(ni * nj);
  const used = new Uint8Array(n);
  for (let i = 0; i < ni; i++)
    for (let j = 0; j < nj; j++) {
      const k = i * W + j;
      let c = (F[k] > 0) + (F[k + 1] > 0) + (F[k + W] > 0) + (F[k + W + 1] > 0);
      if (c >= 2 || (c === 1 && S.f((i + 0.5) / ni, (j + 0.5) / nj) > 0)) {
        keep[i * nj + j] = 1;
        used[k] = used[k + 1] = used[k + W] = used[k + W + 1] = 1;
      }
    }
  const A2 = A.slice(),
    B2 = B.slice();
  for (let i = 0; i <= ni; i++)
    for (let j = 0; j <= nj; j++) {
      const k = i * W + j;
      if (!used[k] || F[k] > 0) continue;
      let ta = 0,
        tb = 0,
        c = 0;
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++) {
          const a = i + di,
            b = j + dj;
          if (a < 0 || b < 0 || a > ni || b > nj) continue;
          const q = a * W + b;
          if (F[q] > 0) {
            ta += A[q];
            tb += B[q];
            c++;
          }
        }
      if (!c) continue;
      ta /= c;
      tb /= c;
      let lo = 0,
        hi = 1;
      if (S.f(ta, tb) <= 0) {
        hi = 0.5;
        lo = 0.5;
      } else
        for (let s = 0; s < 7; s++) {
          const m = (lo + hi) / 2;
          if (S.f(mix(A[k], ta, m), mix(B[k], tb, m)) > 0) hi = m;
          else lo = m;
        }
      const m = Math.min(hi, 0.92);
      A2[k] = mix(A[k], ta, m);
      B2[k] = mix(B[k], tb, m);
    }
  const P = new Float32Array(n * 3),
    D = new Array(n);
  for (let k = 0; k < n; k++)
    if (used[k]) {
      const d = { p: [0, 0, 0], tint: [1, 1, 1] };
      S.at(A2[k], B2[k], d);
      D[k] = d;
      P[k * 3] = d.p[0];
      P[k * 3 + 1] = d.p[1];
      P[k * 3 + 2] = d.p[2];
    }
  const I = [];
  const fl = S.flip;
  for (let i = 0; i < ni; i++)
    for (let j = 0; j < nj; j++)
      if (keep[i * nj + j]) {
        const k = i * W + j;
        if (fl) I.push(k, k + 1, k + W + 1, k, k + W + 1, k + W);
        else I.push(k, k + W, k + W + 1, k, k + W + 1, k + 1);
      }
  const N = normals(P, I, n);
  const T = new Float32Array(n * 3),
    U = new Float32Array(n * 3);
  for (let k = 0; k < n; k++)
    if (used[k]) {
      const d = D[k];
      for (let c = 0; c < 3; c++) {
        T[k * 3 + c] = P[k * 3 + c] + N[k * 3 + c] * (d.th * 0.5 + d.rel);
        U[k * 3 + c] = P[k * 3 + c] + N[k * 3 + c] * (-d.th * 0.5 - d.relB + d.rel * 0.6);
      }
    }
  const NT = normals(T, I, n),
    NU = normals(U, I, n);
  const it = new Int32Array(n).fill(-1),
    ib = new Int32Array(n).fill(-1);
  K.cur = lvl;
  const L = K.L[lvl];
  for (let k = 0; k < n; k++)
    if (used[k]) {
      const d = D[k],
        q = k * 3,
        t = d.tint;
      it[k] = K.v(
        T[q],
        T[q + 1],
        T[q + 2],
        NT[q],
        NT[q + 1],
        NT[q + 2],
        d.x,
        d.y,
        t[0],
        t[1],
        t[2],
        d.vein,
        d.edge,
        0,
        d.ao,
      );
      if (o.back)
        ib[k] = K.v(
          U[q],
          U[q + 1],
          U[q + 2],
          -NU[q],
          -NU[q + 1],
          -NU[q + 2],
          d.x,
          d.y,
          t[0],
          t[1],
          t[2],
          d.vein,
          d.edge,
          1,
          d.ao,
        );
    }
  for (let t = 0; t < I.length; t += 3) {
    L.push(it[I[t]], it[I[t + 1]], it[I[t + 2]]);
    if (o.back) L.push(ib[I[t]], ib[I[t + 2]], ib[I[t + 1]]);
  }
  if (o.back) {
    const rim = new Int32Array(n * 2).fill(-1);
    const has = (i, j) => i >= 0 && j >= 0 && i < ni && j < nj && keep[i * nj + j];
    const edge = (a, b, c) => {
      const mk = (k) => {
        if (rim[k * 2] >= 0) return;
        let ox = P[k * 3] - P[c * 3],
          oy = P[k * 3 + 1] - P[c * 3 + 1],
          oz = P[k * 3 + 2] - P[c * 3 + 2];
        const nx = N[k * 3],
          ny = N[k * 3 + 1],
          nz = N[k * 3 + 2],
          dd = ox * nx + oy * ny + oz * nz;
        ox -= nx * dd;
        oy -= ny * dd;
        oz -= nz * dd;
        const l = Math.hypot(ox, oy, oz) || 1;
        ox /= l;
        oy /= l;
        oz /= l;
        const d = D[k],
          q = k * 3,
          t = d.tint;
        rim[k * 2] = K.v(
          T[q],
          T[q + 1],
          T[q + 2],
          ox + nx * 0.5,
          oy + ny * 0.5,
          oz + nz * 0.5,
          d.x,
          d.y,
          t[0],
          t[1],
          t[2],
          d.vein,
          1,
          2,
          d.ao,
        );
        rim[k * 2 + 1] = K.v(
          U[q],
          U[q + 1],
          U[q + 2],
          ox - nx * 0.5,
          oy - ny * 0.5,
          oz - nz * 0.5,
          d.x,
          d.y,
          t[0],
          t[1],
          t[2],
          d.vein,
          1,
          2,
          d.ao,
        );
      };
      mk(a);
      mk(b);
      K.quad(rim[a * 2], rim[b * 2], rim[b * 2 + 1], rim[a * 2 + 1]);
    };
    for (let i = 0; i < ni; i++)
      for (let j = 0; j < nj; j++)
        if (keep[i * nj + j]) {
          const k = i * W + j;
          if (!has(i - 1, j)) edge(k, k + 1, k + W);
          if (!has(i + 1, j)) edge(k + W, k + W + 1, k);
          if (!has(i, j - 1)) edge(k, k + W, k + 1);
          if (!has(i, j + 1)) edge(k + 1, k + W + 1, k);
        }
  }
}

function creases(r, n, len, wid, amp) {
  const C = [];
  for (let k = 0; k < n; k++) {
    const a = r() * 3.14;
    C.push({
      x: r.r(-wid, wid),
      y: r.r(0, len),
      nx: Math.cos(a),
      ny: Math.sin(a),
      w: r.r(0.008, 0.018),
      h: r.r(0.5, 1.2) * amp * 1.2 * (r() < 0.5 ? -1 : 1),
      ext: r.r(0.02, 0.06),
    });
  }
  return (x, y) => {
    let h = 0;
    for (const c of C) {
      const px = x - c.x,
        py = y - c.y,
        d = Math.abs(px * c.nx + py * c.ny),
        s = Math.abs(-px * c.ny + py * c.nx);
      if (d < c.w * 3 && s < c.ext) {
        const e = 1 - s / c.ext;
        h += c.h * Math.exp((-d * d) / (c.w * c.w)) * e * e * (3 - 2 * e);
      }
    }
    return h;
  };
}

function curler(o, r) {
  const len = o.len,
    hw = o.hw,
    seed = o.seed;
  const NS = 64,
    y0 = -0.03 * len - (o.back || 0),
    y1 = len * 1.05,
    sp = [];
  let px = 0,
    py = 0,
    pz = y0;
  const bend = o.bend ?? r.r(-0.12, 0.12);
  for (let i = 0; i <= NS; i++) {
    const y = mix(y0, y1, i / NS),
      t = clamp(y / len);
    const pitch =
      (o.arch || 0) * (t - 0.35) * 2 +
      (o.tip || 0) * ss(0.55, 1, t) +
      (o.base || 0) * (1 - ss(0, 0.3, t)) * -1 +
      (o.kink ? o.kink[1] * ss(o.kink[0] - 0.04, o.kink[0] + 0.04, t) : 0);
    const yaw = bend * (t - 0.3) * 2 + 0.08 * sn(t * 2, 1, seed, 2);
    const tw = (o.twist || 0) * (t - 0.3) + 0.1 * sn(t * 2.5, 5, seed, 2);
    sp.push([px, py, pz, pitch, yaw, tw]);
    const ds = (y1 - y0) / NS;
    px += Math.sin(yaw) * Math.cos(pitch) * ds;
    py += Math.sin(pitch) * ds;
    pz += Math.cos(yaw) * Math.cos(pitch) * ds;
  }
  const NC = 40,
    xmax = hw * 1.25,
    tab = new Float32Array((NS + 1) * 2 * (NC + 1) * 2);
  const asym = [o.asymL ?? r.r(0.75, 1.2), o.asymR ?? r.r(0.75, 1.2)];
  for (let i = 0; i <= NS; i++) {
    const y = mix(y0, y1, i / NS),
      t = clamp(y / len);
    for (let s = 0; s < 2; s++) {
      let cx = 0,
        cy = 0;
      const g = asym[s] * (1 + 0.35 * sn(t * 3, s * 7, seed + 3, 2)) * (o.curlAlong ? o.curlAlong(t) : 1);
      for (let c = 0; c <= NC; c++) {
        const q = ((NS + 1) * s + i) * (NC + 1) * 2 + c * 2;
        tab[q] = cx;
        tab[q + 1] = cy;
        const u = ((c + 0.5) / NC) * 1.25;
        let a =
          ((o.vee || 0) * ss(0, 0.12, u) +
            (o.curl || 0) * Math.pow(u, o.curlPow || 1.3) +
            (o.roll || 0) * ss(0.55, 1.1, u)) *
          g;
        a += (o.wave || 0) * sn(t * (o.waveF || 6), s * 3 + u * 0.8, seed + 9, 2) * ss(0.2, 1, u);
        const ds = xmax / NC;
        cx += Math.cos(a) * ds;
        cy += Math.sin(a) * ds;
      }
    }
  }
  const cr = o.crumple ? creases(r, o.ncrease || 9, len, hw, o.crumple * 1.3) : null;
  return (x, y, out) => {
    const fi = clamp((y - y0) / (y1 - y0)) * NS,
      i = Math.min(NS - 1, fi | 0),
      u = fi - i,
      A = sp[i],
      B = sp[i + 1];
    const s = x < 0 ? 0 : 1,
      sg = x < 0 ? -1 : 1,
      fc = clamp(Math.abs(x) / xmax) * NC,
      c = Math.min(NC - 1, fc | 0),
      v = fc - c;
    const q0 = ((NS + 1) * s + i) * (NC + 1) * 2 + c * 2,
      q1 = q0 + (NC + 1) * 2;
    let cx = mix(mix(tab[q0], tab[q0 + 2], v), mix(tab[q1], tab[q1 + 2], v), u) * sg,
      cy = mix(mix(tab[q0 + 1], tab[q0 + 3], v), mix(tab[q1 + 1], tab[q1 + 3], v), u);
    if (cr) cy += cr(x, y) * (0.35 + 0.65 * ss(0, hw * 0.5, Math.abs(x)));
    const pitch = mix(A[3], B[3], u),
      yaw = mix(A[4], B[4], u),
      tw = mix(A[5], B[5], u);
    const ct = Math.cos(tw),
      st = Math.sin(tw),
      rx = cx * ct - cy * st,
      ry = cx * st + cy * ct;
    const cp = Math.cos(pitch),
      spp = Math.sin(pitch),
      cyw = Math.cos(yaw),
      syw = Math.sin(yaw);
    out[0] = mix(A[0], B[0], u) + cyw * rx - syw * spp * ry;
    out[1] = mix(A[1], B[1], u) + cp * ry;
    out[2] = mix(A[2], B[2], u) - syw * rx - cyw * spp * ry;
    return out;
  };
}

function stalk(K, pts, r0, lvl, seed) {
  const seg = [8, 6, 4, 3][lvl],
    step = [1, 2, 3, 5][lvl],
    P = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  K.cur = lvl;
  sweep(
    K,
    P,
    seg,
    (t, a) => r0 * (1 - 0.2 * t + 0.3 * ss(0.85, 1, t)) * (1 + 0.08 * Math.sin(a * 5 + seed)),
    (t, a, o) => {
      const k = 0.85 + 0.2 * vn(t * 8, a * 2, seed);
      o[0] = k;
      o[1] = k;
      o[2] = k;
      o[3] = 1;
      o[4] = 0.3;
      o[5] = 3;
      o[6] = 1;
    },
    { cap1: 1, inset: r0 * 0.2 },
  );
}

export function settle(K, o = {}) {
  const d = K.d,
    I = K.L[0];
  const rot = (ax, az) => {
    const ca = Math.cos(ax),
      sa = Math.sin(ax),
      cz = Math.cos(az),
      sz = Math.sin(az);
    for (let i = 0; i < K.n; i++)
      for (const q of [0, 3]) {
        const k = i * ST + q,
          x = d[k],
          y = d[k + 1],
          z = d[k + 2];
        const y1 = y * ca - z * sa,
          z1 = y * sa + z * ca;
        d[k] = x * cz - y1 * sz;
        d[k + 1] = x * sz + y1 * cz;
        d[k + 2] = z1;
      }
    for (const p of o.pts || []) {
      const [x, y, z] = p,
        y1 = y * ca - z * sa,
        z1 = y * sa + z * ca;
      p[0] = x * cz - y1 * sz;
      p[1] = x * sz + y1 * cz;
      p[2] = z1;
    }
  };
  if (o.flip) rot(0, Math.PI);
  const S = [];
  for (let t = 0; t < I.length; t += Math.max(1, (I.length / 200) | 0)) {
    const k = I[t] * ST;
    S.push([d[k], d[k + 1], d[k + 2]]);
  }
  let c = [0, 0, 0];
  for (const p of S) for (let k = 0; k < 3; k++) c[k] += p[k] / S.length;
  let best = [0, 0, 1e9];
  const R = o.tilt ?? 0.35;
  for (let a = -6; a <= 6; a++)
    for (let b = -6; b <= 6; b++) {
      const ax = (a / 6) * R,
        az = (b / 6) * R,
        ca = Math.cos(ax),
        sa = Math.sin(ax),
        cz = Math.cos(az),
        sz = Math.sin(az);
      let lo = 1e9;
      for (const p of S) {
        const y1 = (p[1] - c[1]) * ca - (p[2] - c[2]) * sa,
          y = (p[0] - c[0]) * sz + y1 * cz;
        if (y < lo) lo = y;
      }
      const e = -lo + 0.004 * (Math.abs(ax) + Math.abs(az));
      if (e < best[2]) best = [ax, az, e];
    }
  rot(best[0], best[1]);
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const i of I)
    for (let k = 0; k < 3; k++) {
      const v = d[i * ST + k];
      lo[k] = Math.min(lo[k], v);
      hi[k] = Math.max(hi[k], v);
    }
  const ys = [];
  for (let t = 0; t < I.length; t += 9) ys.push(d[I[t] * ST + 1]);
  ys.sort((a, b) => a - b);
  const off = [(lo[0] + hi[0]) / 2, ys[Math.floor(ys.length * (o.rest ?? 0.04))] + (o.sink ?? 0), (lo[2] + hi[2]) / 2];
  for (let i = 0; i < K.n; i++) for (let k = 0; k < 3; k++) d[i * ST + k] -= off[k];
  for (const p of o.pts || []) for (let k = 0; k < 3; k++) p[k] -= off[k];
  if (o.press)
    for (let i = 0; i < K.n; i++) {
      const k = i * ST,
        f = d[k + 4] > 0 ? 0.0004 : d[k + 13] === 2 ? 0.0002 : 0;
      if (d[k + 1] < f) d[k + 1] = f + (d[k + 1] - f) * 0.1;
    }
  return K;
}

export function pinnate(o) {
  const r = rng(o.seed),
    seed = o.seed,
    len = o.len,
    hw = o.hw,
    nv = o.veins || 9;
  const peak = o.peak ?? 0.45,
    sharp = o.sharp ?? 0.75,
    acumen = o.acumen ?? 0.1;
  const width = (t, s) => {
    if (t <= 0 || t >= 1) return 0;
    const u = t < peak ? (t / peak) * 0.5 : 0.5 + ((t - peak) / (1 - peak)) * 0.5;
    let w =
      t < peak
        ? Math.pow(Math.sin(Math.PI * u), sharp)
        : Math.pow(Math.cos((u - 0.5) * Math.PI), sharp * 1.15) * (1 - acumen * 3 * ss(0.7, 0.95, t));
    w *= (s ? o.asym || 0.9 : 1) * (1 + 0.07 * sn(t * 4, s * 4, seed, 2));
    return Math.max(0, w) * hw;
  };
  const rise = o.rise ?? 0.55;
  const st = [0, 1].map((s) => {
    const a = [];
    for (let k = 0; k <= nv; k++)
      a.push(0.04 + 0.9 * Math.pow((k + (s ? 0.4 : 0) + (k && k < nv ? r.r(-0.22, 0.22) : 0)) / nv, 0.95));
    return a;
  });
  const climb = (u, t) => rise * hw * (u * 0.8 + u * u * u * 0.7) * (0.7 + 0.6 * vn(t * 6, 1, seed));
  const tOf = (a, s, u) => {
    const g = a * (nv + 2);
    const V = st[s];
    let t;
    if (g < 1) t = mix(0, V[0], g);
    else if (g > nv + 1) t = mix(V[nv], 1, g - nv - 1);
    else {
      const k = Math.min(nv - 1, (g - 1) | 0);
      t = mix(V[k], V[k + 1], g - 1 - k);
    }
    const c = (climb(u, t) / len) * Math.sin(Math.PI * clamp(t));
    return clamp(t + c);
  };
  const vc = (a) => {
    const g = a * (nv + 2) - 1;
    return g;
  };
  const inside = (x, y) => {
    const t = y / len,
      s = x < 0 ? 0 : 1;
    if (t <= 0 || t >= 1) return -0.001;
    return width(t, s) - Math.abs(x);
  };
  const dmg = damage(
    r,
    {
      ...o,
      sample: (r) => [r.r(-hw, hw), r.r(0.1, 0.9) * len],
      edge: (r) => {
        const t = r.r(0.15, 0.85),
          s = r() < 0.5 ? 0 : 1,
          sg = s ? 1 : -1,
          w = width(t, s);
        const dx = -sg,
          dy = -rise * 0.8,
          l = Math.hypot(dx, dy);
        return [sg * w, t * len, dx / l, dy / l, w * 1.1];
      },
    },
    inside,
  );
  const cutTip = o.cutTip || 2,
    cutSide = o.cutSide;
  const curl = curler(o, r);
  const midW = o.midW || len * 0.009,
    th = o.th || 0.0005,
    vAmp = o.vAmp ?? 0.00045,
    pucker = o.pucker ?? 0.0018;
  const serr = o.serr || 0;
  const K = new Kit(4);
  const LV = o.lv || [
    [6, 16],
    [4, 11],
    [3, 7],
    [1, 3],
  ];
  const spacing = [0.002, 0.003, 0.005, 0.009];
  for (let l = 0; l < 4; l++) {
    const [per, across] = LV[l],
      ni = (nv + 2) * per,
      sp = (spacing[l] * len) / 0.13,
      fine = [1, 0.7, 0.25, 0][l];
    const mapA = (a) => {
      if (per < 4) return a;
      const g = a * (nv + 2),
        k = Math.min(nv + 1, g | 0),
        f = g - k;
      const e = f - 0.11 * Math.sin(f * 6.2832);
      return (k + e) / (nv + 2);
    };
    const mapB = (b) => {
      const s = b * 2 - 1,
        u = Math.abs(s);
      return [s < 0 ? 0 : 1, l < 2 ? Math.pow(u, 1.25) : u];
    };
    const flat = (a, b) => {
      const [s, u] = mapB(b),
        A1 = mapA(a),
        t = tOf(A1, s, u);
      let w = width(t, s);
      const g = vc(A1),
        fr = g - Math.floor(g);
      if (serr) w *= 1 - serr * Math.abs(Math.sin(g * Math.PI * (o.serrF || 1)));
      w *= 1 + (o.ragged || 0.03) * sn(t * 22, s, seed + 5, 2) - 0.03 * (1 - Math.sin(Math.PI * fr)) * (o.scallop ?? 1);
      w = Math.max(w, 0.0004 * (1 - t) + 0.0002);
      return [(s ? 1 : -1) * u * w, t * len, u, t, g, fr, w];
    };
    const minR = l === 0 ? 0 : sp * 0.9;
    const fld = (x, y, t) => {
      let f = dmg(x, y, minR);
      if (o.cutBase) f = Math.min(f, (t - o.cutBase) * len + 0.006 * sn(x * 150, 7, seed + 6, 3) + x * 0.4);
      if (cutTip < 1) f = Math.min(f, (cutTip - t) * len + 0.006 * sn(x * 150, 1, seed + 7, 3));
      if (cutSide)
        f = Math.min(
          f,
          cutSide[0] * hw - x * cutSide[1] + 0.004 * sn(y * 120, 3, seed + 8, 3) + (t - 0.5) * cutSide[2],
        );
      if (o.skel) {
        cell(x / 0.009, y / 0.009, seed, C3);
        const keepV = Math.abs(x) < midW * 2.5;
        if (!keepV) f = Math.min(f, (C3[1] * 0.009 - 0.0008) * -1 + (vn(x * 40, y * 40, seed) - o.skel) * 0.02);
      }
      return f;
    };
    const S = {
      flip: false,
      f: (a, b) => {
        const q = flat(a, b);
        return fld(q[0], q[1], q[3]);
      },
      at: (a, b, d) => {
        const [x, y, u, t, g, fr, w] = flat(a, b);
        d.x = x;
        d.y = y;
        curl(x, y, d.p);
        const dv = Math.min(fr, 1 - fr),
          inV = g > -0.5 && g < nv + 0.5 ? 1 : 0,
          gap = len / nv;
        const dist = dv * gap,
          vw = Math.max(0.0005, sp * 0.45) * (1.3 - 0.7 * u);
        const lat = inV * Math.exp(-(dist * dist) / (vw * vw)) * (1 - ss(0.75, 1.05, u)) * ss(0, 0.06, u + 0.03);
        const mw = Math.max(midW * (1 - 0.8 * t), sp * 0.5),
          mid = Math.exp(-(x * x) / (mw * mw));
        const puff = inV
          ? Math.pow(Math.sin(Math.PI * fr), 0.7) *
            ss(0.05, 0.3, u) *
            (1 - ss(0.75, 1.1, u)) *
            (0.4 + 1.2 * hash(Math.floor(g), x < 0 ? 1 : 2, seed)) *
            (0.6 + 0.8 * vn(u * 3, g * 2, seed))
          : 0;
        let ter = 0;
        if (l < 1) {
          cell(x / 0.0045, y / 0.0045, seed + 3, C3);
          ter = ss(0, 0.25, C3[1]) * fine;
        }
        d.vein = Math.max(mid, lat * 0.85);
        d.rel =
          (puff * pucker * (l < 3 ? 1 : 0) + ter * 0.00018 + mid * 0.0002 - lat * vAmp * 0.5 * fine) *
          (o.flip ? 0.6 : 1);
        d.relB = (mid * midW * 0.9 + lat * vAmp) * fine;
        d.th = th * (1 - 0.4 * u) * (l ? 1.3 : 1);
        const f = fld(x, y, t),
          em = Math.min((1 - u) * w, f, (1 - t) * len + 0.002);
        d.edge = 1 - ss(0, 0.003 + 0.005 * vn(x * 80, y * 80, seed + 2), em);
        const m =
          0.92 + 0.16 * vn(x * 45 + 3, y * 45, seed + 11) + 0.06 * (vn(x * 160, y * 160, seed + 12) - 0.5) * fine;
        const m2 = vn(x * 25, y * 25, seed + 13);
        d.tint[0] = m;
        d.tint[1] = m * (0.97 + 0.06 * m2);
        d.tint[2] = m * (0.95 + 0.1 * m2);
        d.ao = 1 - 0.18 * lat * fine - 0.12 * (1 - ss(0, 0.25, u)) * Math.min(1, (o.vee || 0) + (o.curl || 0) * 0.5);
      },
    };
    emitSheet(K, S, ni, across * 2, l, { back: l < (o.backs ?? 2) });
    K.err[l] = ([0, 0.0006, 0.0013, 0.0028][l] * len) / 0.15;
  }
  return finish(K, o, stalkOf(curl, o, midW, r));
}

function stalkOf(curl, o, midW, r) {
  const sl = o.stalk ?? o.len * 0.15;
  if (sl <= 0) return null;
  return {
    a: curl(0, 0.004, [0, 0, 0]),
    b: curl(0, 0, [0, 0, 0]),
    sl,
    rad: midW * 0.95,
    bx: r.r(-0.4, 0.4),
    seed: o.seed,
  };
}

function addStalk(K, S) {
  const { a, b, sl, rad } = S;
  let dx = b[0] - a[0],
    dz = b[2] - a[2],
    dy = b[1] - a[1];
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  dy = clamp(dy / l, -0.5, 0.3);
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10,
      s = t * sl - 0.003,
      c = S.bx * t * t * sl * 0.4;
    const y = mix(b[1] + dy * Math.min(s, 0.01) * 0.5, rad * 1.2, t * t * (3 - 2 * t) * 0.5 + t * 0.5);
    pts.push([b[0] + dx * s - dz * c, Math.max(rad, y), b[2] + dz * s + dx * c]);
  }
  for (let lv = 0; lv < 4; lv++) stalk(K, pts, rad, lv, S.seed);
}

export function finish(K, o, S) {
  settle(K, { ...o, press: o.press ?? 1, ...(S ? { pts: [S.a, S.b] } : {}) });
  if (S) addStalk(K, S);
  const d = K.d;
  K.done();
  const cs = 0.004,
    W = Math.ceil((K.hi[0] - K.lo[0]) / cs) + 3,
    H = Math.ceil((K.hi[2] - K.lo[2]) / cs) + 3,
    top = new Float32Array(W * H).fill(-1);
  const ci = (k) => ((((d[k + 2] - K.lo[2]) / cs) | 0) + 1) * W + (((d[k] - K.lo[0]) / cs) | 0) + 1;
  for (const i of K.L[0]) {
    const k = i * ST,
      c = ci(k);
    if (d[k + 1] > top[c]) top[c] = d[k + 1];
  }
  const memo = new Map();
  for (let i = 0; i < K.n; i++) {
    const k = i * ST,
      cx = (((d[k] - K.lo[0]) / cs) | 0) + 1,
      cz = (((d[k + 2] - K.lo[2]) / cs) | 0) + 1,
      y = d[k + 1];
    const mk = (cz * W + cx) * 64 + Math.min(63, Math.max(0, (y / 0.002) | 0));
    let occ = memo.get(mk);
    if (occ === undefined) {
      occ = 0;
      for (let a = 0; a < 8; a++) {
        const dx = Math.cos(a * 0.785),
          dz = Math.sin(a * 0.785);
        let m = 0;
        for (let s = 1; s <= 5; s += 2) {
          const X = Math.round(cx + dx * s),
            Z = Math.round(cz + dz * s);
          if (X < 0 || Z < 0 || X >= W || Z >= H) break;
          const h = top[Z * W + X] - y;
          if (h > 0.001) m = Math.max(m, h / Math.hypot(h, s * cs));
        }
        occ += m / 8;
      }
      memo.set(mk, occ);
    }
    const under = d[k + 4] < -0.2 ? 0.55 + 0.45 * ss(0, 0.02, y) : 1;
    d[k + 14] *= (1 - 0.6 * occ) * under;
  }
  K.kind = 'leaf';
  K.name = o.name;
  K.len = o.len;
  K.o = o;
  return K;
}
