import { TAU, PI, clamp, sat, lerp, sstep, rng, add, sub, mul, dot, cross, norm, noise3, MAT, Mesh } from './core.js';
import { SNOW_C } from './mesh.js';
import { UV_M } from './shade.js';
import { TILE } from './grown.js';

function pillow(M, cap, lod, rec) {
  const { A, surf, slabs, o } = cap,
    C = A.C,
    H0 = o.depth ?? 0.1,
    amt = o.amount || (() => 1);
  const fine = H0 < 0.06 ? 0.5 : 1,
    step = [0.022, 0.06, 0.14][lod] * fine,
    nc = [24, 12, 8][lod];
  let list = slabs;
  if (fine === 1 && slabs.length) {
    const Q = rng(((slabs[0].sd * 977) | 0) + 5),
      order = slabs.map((S, i) => i).sort((a, b) => slabs[b].s1 - slabs[b].s0 - (slabs[a].s1 - slabs[a].s0));
    const cut = order[0],
      sag = order[1] ?? order[0];
    list = [];
    slabs.forEach((S, i) => {
      const L = S.s1 - S.s0,
        sg = Q.sign();
      if (i === cut && L > 0.7) {
        const m = S.s0 + L * Q.range(0.35, 0.6),
          g = Math.min(0.16, L * 0.12) * Q.range(0.8, 1.3);
        list.push({ ...S, s1: m - g, e: [S.e[0], 0.08], skew: [S.skew[0], sg * 0.2], snap: [0, 1] });
        list.push({
          ...S,
          s0: m + g,
          e: [0.09, S.e[1]],
          skew: [sg * 0.16, S.skew[1]],
          d: S.d * 0.8,
          slump: S.slump + sg * 0.22,
          sd: S.sd + 3.1,
          snap: [1, 0],
        });
      } else if (i === sag)
        list.push({ ...S, sag: [S.s0 + L * Q.range(0.3, 0.7), Math.min(0.35, L * 0.3), sg * Q.range(0.45, 0.65)] });
      else list.push(S);
    });
  }
  for (const S of list) {
    const L = S.s1 - S.s0,
      ns = Math.max(4, Math.ceil(L / step)),
      sd = S.sd,
      R = rng((sd * 1000) | 0);
    const heaps = [];
    for (let s = S.s0 + R.range(0, 0.15) * fine; s < S.s1; s += R.range(0.12, 0.4) * fine)
      heaps.push([s, R.gauss() * 0.35, R.range(0.08, 0.2) * fine, R.range(0.04, 0.14)]);
    const lobes = [[], []];
    for (const q of lobes)
      for (let s = S.s0; s < S.s1; s += R.range(0.08, 0.3) * fine)
        q.push([s, R.range(0.05, 0.14) * fine, R.range(0.3, 1)]);
    const rows = [];
    for (let i = 0; i <= ns; i++) {
      const t0 = i / ns,
        t = lerp(t0, 0.5 - 0.5 * Math.cos(PI * t0), 0.35),
        s = lerp(S.s0, S.s1, t),
        f = C.at(s);
      const side = norm([f.d[2], 0, -f.d[0]]);
      let up = cross(side, f.d);
      if (up[1] < 0) up = mul(up, -1);
      const th0 = Math.atan2(dot(up, f.v), dot(up, f.u)),
        tg = [0, 1, 2].map((c) => -f.u[c] * Math.sin(th0) + f.v[c] * Math.cos(th0)),
        sg = dot(side, tg) > 0 ? 1 : -1;
      const rr = [];
      for (let k = 0; k <= 12; k++) rr.push(surf(s, th0 + sg * (k / 6 - 1) * 1.8));
      rows.push({ s, f, side, up, rr });
    }
    const w = Math.max(1, Math.round((0.12 * fine) / step));
    const rad = (i, an) => {
      const x = clamp((an / 1.8 + 1) * 6, 0, 11.999),
        k = x | 0,
        u = x - k;
      let r = 0,
        rm = 0;
      for (let q = -w; q <= w; q++) {
        const R_ = rows[clamp(i + q, 0, ns)].rr,
          v = R_[k] + (R_[k + 1] - R_[k]) * u;
        r += v;
        rm = Math.max(rm, v);
      }
      return lerp(r / (2 * w + 1), rm, 0.5);
    };
    const v0 = M.n,
      i0 = M.ni,
      W = nc + 1;
    const E0 = Math.min(L * 0.4, Math.max(S.e[0], (S.snap?.[0] ? 0.1 : 0.16) * fine) * 1.2),
      E1 = Math.min(L * 0.4, Math.max(S.e[1], (S.snap?.[1] ? 0.1 : 0.16) * fine) * 1.2);
    for (let i = 0; i <= ns; i++) {
      const { s, f, side, up } = rows[i];
      const q = s / fine;
      const lump = Math.max(0.45, 1 + 0.4 * noise3(q * 1.3, sd, 1) + 0.08 * noise3(q * 5, sd, 4));
      const sgk = S.sag ? Math.exp(-(((s - S.sag[0]) / S.sag[1]) ** 2)) : 0,
        slide = S.slump + (S.sag ? S.sag[2] * sgk : 0);
      const H = H0 * S.d * lump * amt(s, f) * 1.15 * (1 - 0.4 * sgk);
      const half = [0, 1].map((j) =>
        clamp(
          S.w[j] * 0.95 * (1 + 0.24 * noise3(q * 2, sd + j * 7, 9) + 0.04 * noise3(q * 9, sd + j * 7, 3)),
          0.5,
          1.45,
        ),
      );
      const lob = lobes.map((l) => {
        let v = 0;
        for (const [c, r, a] of l) {
          const d = (s - c) / r;
          if (d > -2.5 && d < 2.5) v = Math.max(v, a * Math.exp(-d * d));
        }
        return v;
      });
      for (let k = 0; k <= nc; k++) {
        const u0 = (k / nc) * 2 - 1,
          u = Math.sign(u0) * (1 - Math.pow(1 - Math.abs(u0), 1.25)),
          e = Math.abs(u),
          j = u > 0 ? 1 : 0;
        const rag = 0.04 * fine * noise3(u * 2.5, sd, 11);
        const d0 = s - S.s0 - Math.abs(S.skew[0]) * 0.6 - S.skew[0] * 0.6 * u + rag - e * e * 0.08 * fine,
          d1 = S.s1 - s - Math.abs(S.skew[1]) * 0.6 - S.skew[1] * 0.6 * u - rag - e * e * 0.08 * fine;
        const nose = (d, E) => {
          const x = 1 - sat(d / E);
          return Math.sqrt(Math.max(0, 1 - x * x));
        };
        const ek = i === 0 || i === ns ? 0 : Math.min(nose(d0, E0), nose(d1, E1));
        const hw = half[j] * lerp(0.55, 1, ek) + 0.08 * lob[j] * ek;
        let hp = 0;
        for (const [c, cu, r, a] of heaps) {
          const d = ((s - c) / r) ** 2 + (((u - cu) * f.r * 1.3) / r) ** 2;
          if (d < 6) hp += a * Math.exp(-d);
        }
        const LIP = 0.86,
          over = Math.min(e / LIP, 1),
          under = sat((e - LIP) / (1 - LIP));
        const an = slide + Math.sign(u) * over * hw;
        const r = rad(i, an);
        const prof = Math.pow(Math.max(0, 1 - Math.pow(over, 2.4)), 0.6);
        const body = H * ek * (0.85 + hp);
        const th = body * (0.12 + 0.88 * prof) * (1 - under);
        const swell = body * (0.2 + 0.25 * S.over + 0.3 * lob[j]) * sstep(0.2, 1, over);
        const curl = Math.cos(under * PI * 0.5);
        const out = swell * curl + th * 0.25;
        const lift = th * 0.8 * sstep(1.8, 0.7, Math.abs(an));
        const an2 = an + Math.sign(u) * under * 0.12;
        const sink = k === 0 || k === nc || ek <= 0.02 ? Math.min(0.03, f.r * 0.3) : 0;
        const lat = Math.sin(an2) * (r + out - sink),
          ver = Math.cos(an2) * (r + out - sink) + lift - swell * 0.35 * under;
        const p = add(add(f.p, side, lat), up, ver),
          b = add(add(f.p, side, Math.sin(an2) * r * 0.97), up, Math.cos(an2) * r * 0.97);
        const vi = M.v(
          p[0],
          p[1],
          p[2],
          SNOW_C[0],
          SNOW_C[1],
          SNOW_C[2],
          0.6,
          lerp(1, 0.85, under) * lerp(0.93, 1, sat(prof * 2)),
          MAT.SNOW,
          s,
          u * 0.3,
          th,
          0,
          0,
          0,
        );
        rec.base.push(b[0], b[1], b[2]);
        rec.th.push(Math.hypot(p[0] - b[0], p[1] - b[1], p[2] - b[2]));
        rec.lip.push(sstep(0.45, 1, over));
        rec.core.push(f.p[0], f.p[1], f.p[2]);
      }
      if (i > 0)
        for (let k = 0; k < nc; k++) {
          const b = v0 + (i - 1) * W + k;
          M.quad(b, b + 1, b + W + 1, b + W);
        }
    }
    M.smooth(v0, i0);
    let sy = 0;
    for (let i = v0; i < M.n; i++) sy += M.N[i * 3 + 1];
    if (sy < 0) {
      for (let i = v0 * 3; i < M.n * 3; i++) M.N[i] = -M.N[i];
      for (let i = i0; i < M.ni; i += 3) {
        const t = M.I[i + 1];
        M.I[i + 1] = M.I[i + 2];
        M.I[i + 2] = t;
      }
    }
  }
}

export function settle(T, M, lod, opts) {
  if (opts.deadx) return opts.deadx.settle(T, M, opts);
  const n0 = M.n,
    axes = M.axes || [],
    caps = M.caps || [];
  const rec = { base: [], th: [], lip: [], core: [] };
  for (const c of caps) pillow(M, c, lod, rec);
  const n = M.n,
    sun = norm(opts.sun || [0.8, 0.12, -0.5]);
  const D = new Float32Array(n * 3),
    N2 = new Float32Array(n * 3),
    mode = new Int8Array(n),
    B = new Float32Array(n * 8),
    G = new Float32Array(n * 2);
  N2.set(M.N.subarray(0, n * 3));
  for (let i = 0; i < n; i++) {
    G[i * 2] = (M.UV[i * 2] * UV_M) / TILE;
    G[i * 2 + 1] = (M.UV[i * 2 + 1] * UV_M) / TILE;
  }
  for (const a of axes) {
    const circ = TAU * a.r0,
      ku = Math.max(1, Math.round(circ / TILE)) / a.reps,
      kv = (UV_M / TILE) * clamp(circ / TILE / (ku * a.reps), 0.6, 1.3);
    for (let i = a.v0; i < a.v1; i++) {
      G[i * 2] = M.UV[i * 2] * ku;
      G[i * 2 + 1] = M.UV[i * 2 + 1] * kv;
      B[i * 8 + 4] = sat(a.r0 / 0.25);
    }
    if (a.r0 > 0.05 && lod < 2) {
      const R = a.rings;
      for (let j = 0; j < R.length; j++) {
        const g = R[j],
          f = g.f,
          sp = Math.max(1, Math.round(g.sides / 24));
        for (let k = 0; k <= g.sides; k++) {
          const v = g.v + k;
          let x = 0,
            y = 0,
            z = 0;
          for (let dj = -2; dj <= 2; dj++) {
            const h = R[j + dj];
            if (!h || h.sides !== g.sides) continue;
            for (let dk = -2; dk <= 2; dk++) {
              const q = (h.v + ((((k + dk * sp) % g.sides) + g.sides) % g.sides)) * 3;
              x += M.N[q];
              y += M.N[q + 1];
              z += M.N[q + 2];
            }
          }
          let rx = M.P[v * 3] - f.p[0],
            ry = M.P[v * 3 + 1] - f.p[1],
            rz = M.P[v * 3 + 2] - f.p[2];
          const rl = Math.hypot(rx, ry, rz) || 1,
            l = Math.hypot(x, y, z) || 1;
          x = x / l + (rx / rl) * 0.6;
          y = y / l + (ry / rl) * 0.6;
          z = z / l + (rz / rl) * 0.6;
          const l2 = Math.hypot(x, y, z) || 1;
          N2[v * 3] = x / l2;
          N2[v * 3 + 1] = y / l2;
          N2[v * 3 + 2] = z / l2;
        }
      }
    }
  }
  for (const c of caps) for (let i = c.v0; i < c.v1; i++) mode[i] = 1;
  for (let i = n0; i < n; i++) {
    mode[i] = -1;
    for (let c = 0; c < 3; c++) D[i * 3 + c] = rec.core[(i - n0) * 3 + c] - M.P[i * 3 + c];
  }
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = n0; i < n; i++)
    for (let c = 0; c < 3; c++) {
      const v = M.P[i * 3 + c];
      lo[c] = Math.min(lo[c], v);
      hi[c] = Math.max(hi[c], v);
    }
  const snowy = n > n0;
  let near = null;
  if (snowy) {
    const pad = 0.4;
    lo = lo.map((v) => v - pad);
    hi = hi.map((v) => v + pad);
    const ext = hi.map((v, c) => v - lo[c]);
    const cs = Math.max(lod ? 0.03 : 0.015, Math.cbrt((ext[0] * ext[1] * ext[2]) / 1.5e6));
    const nx = Math.ceil(ext[0] / cs) + 1,
      ny = Math.ceil(ext[1] / cs) + 1,
      nz = Math.ceil(ext[2] / cs) + 1,
      V = new Uint8Array(nx * ny * nz);
    const id = (x, y, z) => {
      const i = ((x - lo[0]) / cs) | 0,
        j = ((y - lo[1]) / cs) | 0,
        k = ((z - lo[2]) / cs) | 0;
      return x < lo[0] || y < lo[1] || z < lo[2] || i >= nx || j >= ny || k >= nz ? -1 : (j * nz + k) * nx + i;
    };
    for (const a of axes) {
      const C = a.C;
      if (a.r0 < 0.02) continue;
      for (let s = 0; s <= C.L; s += Math.max(cs, 0.01)) {
        const q = Math.min(C.n, (s / C.st) | 0),
          x = C.P[q * 3],
          y = C.P[q * 3 + 1],
          z = C.P[q * 3 + 2],
          r = C.R[q] * 0.9,
          m = Math.ceil(r / cs);
        if (id(x, y, z) < 0) continue;
        for (let b = -m; b <= m; b++)
          for (let c = -m; c <= m; c++)
            for (let d = -m; d <= m; d++)
              if ((b * b + c * c + d * d) * cs * cs <= r * r) {
                const o = id(x + b * cs, y + c * cs, z + d * cs);
                if (o >= 0) V[o] = 2;
              }
      }
    }
    const fill = (x, y, z, bx, by, bz) => {
      const l = Math.hypot(bx - x, by - y, bz - z),
        m = Math.ceil(l / (cs * 0.7)) + 1;
      for (let t = 0; t <= m; t++) {
        const u = t / m,
          o = id(x + (bx - x) * u, y + (by - y) * u, z + (bz - z) * u);
        if (o >= 0) V[o] = 1;
      }
    };
    for (let t = 0; t < M.ni; t += 3) {
      const a = M.I[t];
      if (a < n0) continue;
      const b = M.I[t + 1],
        c = M.I[t + 2],
        P = M.P;
      const l = Math.max(
        Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]),
        Math.hypot(P[a * 3] - P[c * 3], P[a * 3 + 1] - P[c * 3 + 1], P[a * 3 + 2] - P[c * 3 + 2]),
      );
      const m = clamp(Math.ceil(l / cs), 1, 6);
      for (let i = 0; i <= m; i++)
        for (let j = 0; j <= m - i; j++) {
          const u = i / m,
            v = j / m,
            w = 1 - u - v,
            A_ = (a - n0) * 3,
            B_ = (b - n0) * 3,
            C_ = (c - n0) * 3,
            Q = rec.base;
          fill(
            P[a * 3] * w + P[b * 3] * u + P[c * 3] * v,
            P[a * 3 + 1] * w + P[b * 3 + 1] * u + P[c * 3 + 1] * v,
            P[a * 3 + 2] * w + P[b * 3 + 2] * u + P[c * 3 + 2] * v,
            Q[A_] * w + Q[B_] * u + Q[C_] * v,
            Q[A_ + 1] * w + Q[B_ + 1] * u + Q[C_ + 1] * v,
            Q[A_ + 2] * w + Q[B_ + 2] * u + Q[C_ + 2] * v,
          );
        }
    }
    const t1 = norm(cross(sun, [0, 1, 0])),
      t2 = cross(t1, sun);
    const rays = [sun];
    for (let k = 0; k < 6; k++) {
      const an = (k / 6) * TAU,
        sp = 0.4;
      rays.push(norm(add(add(sun, t1, Math.cos(an) * sp), t2, Math.sin(an) * sp + 0.25)));
    }
    const st = cs * 0.8,
      maxS = Math.ceil(0.6 / st);
    const march = (x, y, z, d) => {
      let len = 0,
        out = 0;
      for (let s = 0; s < maxS; s++) {
        const o = id(x, y, z);
        if (o < 0) break;
        const v = V[o];
        if (v === 2) return -1;
        if (v === 1) {
          len += st;
          out = 0;
        } else if (++out > 6) break;
        x += d[0] * st;
        y += d[1] * st;
        z += d[2] * st;
      }
      return len;
    };
    const up5 = [
      [0, 1, 0],
      [0.7, 0.7, 0],
      [-0.7, 0.7, 0],
      [0, 0.7, 0.7],
      [0, 0.7, -0.7],
    ];
    for (let i = n0; i < n; i++) {
      const x = M.P[i * 3],
        y = M.P[i * 3 + 1],
        z = M.P[i * 3 + 2],
        nx_ = M.N[i * 3],
        ny_ = M.N[i * 3 + 1],
        nz_ = M.N[i * 3 + 2];
      const px = x - nx_ * cs,
        py = y - ny_ * cs,
        pz = z - nz_ * cs;
      let tr = 0,
        len = 0,
        cnt = 0,
        open = 0;
      for (const d of rays) {
        const l = march(px, py, pz, d);
        if (l < 0) continue;
        open++;
        tr += Math.exp(-l / 0.12);
        len += l;
        cnt++;
      }
      const o = i * 8;
      B[o] = cnt ? sat(len / cnt / 0.5) : 1;
      B[o + 1] = tr / rays.length;
      B[o + 2] = sat(rec.th[i - n0] / 0.25);
      B[o + 3] = rec.lip[i - n0];
      let sky = 0;
      for (const d of up5) {
        let hit = 0;
        for (let s = 2; s < 14; s++) {
          const q = id(
            x + (nx_ * 1.5 + d[0] * s) * cs,
            y + (ny_ * 1.5 + d[1] * s) * cs,
            z + (nz_ * 1.5 + d[2] * s) * cs,
          );
          if (q < 0) break;
          if (V[q]) {
            hit = 1;
            break;
          }
        }
        sky += 1 - hit;
      }
      B[o + 4] = sky / 5;
      B[o + 5] = open / rays.length;
      B[o + 6] = 1;
    }
    for (let pass = 0; pass < 2; pass++) {
      const acc = new Float32Array((n - n0) * 8),
        cnt = new Float32Array(n - n0);
      for (let t = 0; t < M.ni; t += 3) {
        if (M.I[t] < n0) continue;
        for (let e = 0; e < 3; e++) {
          const a = M.I[t + e],
            b = M.I[t + ((e + 1) % 3)];
          cnt[a - n0]++;
          for (let c = 0; c < 6; c++) acc[(a - n0) * 8 + c] += B[b * 8 + c];
        }
      }
      for (let i = n0; i < n; i++) {
        const c_ = cnt[i - n0];
        if (c_) for (let c = 0; c < 6; c++) B[i * 8 + c] = 0.5 * B[i * 8 + c] + (0.5 * acc[(i - n0) * 8 + c]) / c_;
      }
    }
    const k2 = 0.04,
      mx = Math.ceil(ext[0] / k2) + 1,
      my = Math.ceil(ext[1] / k2) + 1,
      mz = Math.ceil(ext[2] / k2) + 1,
      Dd = new Float32Array(mx * my * mz).fill(9);
    const id2 = (x, y, z) => {
      const i = Math.floor((x - lo[0]) / k2),
        j = Math.floor((y - lo[1]) / k2),
        k = Math.floor((z - lo[2]) / k2);
      return i < 0 || j < 0 || k < 0 || i >= mx || j >= my || k >= mz ? -1 : (j * mz + k) * mx + i;
    };
    for (let i = n0; i < n; i++) {
      const o = id2(M.P[i * 3], M.P[i * 3 + 1], M.P[i * 3 + 2]);
      if (o >= 0) Dd[o] = 0;
    }
    const sy = mx * mz;
    for (let j = 0; j < my; j++)
      for (let k = 0; k < mz; k++)
        for (let i = 0; i < mx; i++) {
          const o = (j * mz + k) * mx + i;
          let v = Dd[o];
          if (i) v = Math.min(v, Dd[o - 1] + k2);
          if (k) v = Math.min(v, Dd[o - mx] + k2);
          if (j) v = Math.min(v, Dd[o - sy] + k2);
          Dd[o] = v;
        }
    for (let j = my - 1; j >= 0; j--)
      for (let k = mz - 1; k >= 0; k--)
        for (let i = mx - 1; i >= 0; i--) {
          const o = (j * mz + k) * mx + i;
          let v = Dd[o];
          if (i < mx - 1) v = Math.min(v, Dd[o + 1] + k2);
          if (k < mz - 1) v = Math.min(v, Dd[o + mx] + k2);
          if (j < my - 1) v = Math.min(v, Dd[o + sy] + k2);
          Dd[o] = v;
        }
    near = (x, y, z) => {
      const o = id2(x, y, z);
      return o < 0 ? 9 : Dd[o];
    };
    near.over = (x, y, z) => {
      for (let s = 1; s < 16; s++) {
        const o = id(x, y + s * cs, z);
        if (o < 0) return 0;
        if (V[o] === 1) return 1 - s / 16;
      }
      return 0;
    };
  }
  const sh = norm([sun[0], 0, sun[2]]),
    sd = (T.seed || 1) % 31;
  for (let i = 0; i < n0; i++) {
    const m = M.M[i],
      x = M.P[i * 3],
      y = M.P[i * 3 + 1],
      z = M.P[i * 3 + 2],
      o = i * 8,
      nx_ = N2[i * 3],
      ny_ = N2[i * 3 + 1],
      nz_ = N2[i * 3 + 2];
    if (m === 2 || m === 6) {
      const th = Math.max(0.005, M.X[i * 4]),
        facing = nx_ * sun[0] + ny_ * sun[1] + nz_ * sun[2];
      const l = th * (1.2 + 1.5 * sat(-facing));
      B[o] = sat(l / 0.5);
      B[o + 1] = m === 6 ? 0 : Math.exp(-l / 0.12) * 0.7;
      B[o + 2] = sat(th / 0.25);
      B[o + 3] = 0.6;
      B[o + 4] = 1;
      B[o + 5] = 1;
      continue;
    }
    const d = near ? near(x, y, z) : 9;
    B[o] = 1 - sstep(0.02, 0.3, d);
    B[o + 1] = sat(y / 2);
    const away = 0.5 - 0.5 * (nx_ * sh[0] + nz_ * sh[2]);
    B[o + 2] = sat(away * 0.7 + 0.15 + 0.5 * noise3(x * 1.3 + sd, y * 0.8, z * 1.3));
    B[o + 3] = near ? near.over(x + nx_ * 0.03, y, z + nz_ * 0.03) : 0;
    B[o + 5] = sat(0.5 + 0.9 * noise3(x * 0.9 + sd + 7, y * 0.6, z * 0.9));
    B[o + 6] = sat(0.5 + 0.9 * noise3(x * 2.3 + sd + 3, y * 1.7, z * 2.3));
  }
  return { D, N2, mode, B, G };
}
