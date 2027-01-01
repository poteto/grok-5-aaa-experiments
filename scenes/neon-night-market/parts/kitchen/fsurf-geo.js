import { rng } from '../../core/mesh.js';

const PI = Math.PI,
  TAU = PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const FCOL = {
  1: [0.58, 0.52, 0.36],
  2: [0.07, 0.17, 0.03],
  3: [0.16, 0.22, 0.06],
  4: [0.16, 0.075, 0.04],
  5: [0.34, 0.035, 0.012],
  6: [0.55, 0.15, 0.015],
  7: [0.46, 0.38, 0.25],
};
const NAMES = ['noodle', 'sprout', 'scallion', 'cabbage', 'beef', 'chili', 'carrot', 'onion'];

function n1(R, jag = false) {
  const T = Array.from({ length: 64 }, () => R() * 2 - 1);
  return (x) => {
    const i = Math.floor(x),
      f = x - i;
    return mix(T[i & 63], T[(i + 1) & 63], jag ? f : f * f * (3 - 2 * f));
  };
}
function n2(R) {
  const T = Array.from({ length: 256 }, () => R() * 2 - 1),
    at = (i, j) => T[(i & 15) * 16 + (j & 15)];
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let a = x - i,
      b = y - j;
    a = a * a * (3 - 2 * a);
    b = b * b * (3 - 2 * b);
    return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
}

export function fsurfGeo(G, F, b, base, o = {}) {
  const kind = b.kind;
  if (!(kind >= 1 && kind <= 7)) return false;
  const st = b.rails,
    m = b.n / st;
  if (m < 2 || (st !== 1 && st !== 2)) return false;
  const opt = (o.geo && o.geo.fsurf) || {};
  const R = rng(1 + Math.floor(b.seed * 1e6) + b.i0 * 7);
  const f0 = base + b.i0,
    len = b.len,
    seg = len / (m - 1),
    cx = st === 2 ? b.wid / 2 : 0;
  const lvl = o.coarse ? 2 : o.lod ? 1 : 0;
  const small = (opt.nat ?? 1) && len < 0.031;
  const res = (full, cheap, coarse) => {
    const n = lvl === 0 ? full : lvl === 1 ? cheap : coarse;
    return small ? Math.max(Math.min(n, 4), Math.ceil(n * 0.6)) : n;
  };
  const nat = opt.nat ?? 1,
    bit = nat && len < 0.031;
  const ref = { 1: 0.0024, 2: 0.0034 * 1.1, 6: 0.0028 * 1.1 }[kind];
  const vk =
    ((o.veg ?? 1.25) / 1.25) *
    (opt.scale ?? 1) *
    (nat && ref && !bit ? clamp(b.rad / ref, 0.7, 1.5) : 1) *
    (bit ? 0.85 : 1);
  let col0 = (o.col && o.col[NAMES[kind]]) || FCOL[kind];
  if (nat) {
    const h = R();
    if (kind === 2) col0 = [col0[0] * (0.8 + 0.7 * h), col0[1] * (0.85 + 0.3 * h), col0[2]];
    if (kind === 3) col0 = h < 0.4 ? [0.26, 0.3, 0.11] : h < 0.75 ? col0 : [0.09, 0.16, 0.04];
    if (kind === 5)
      col0 = h < 0.25 ? [0.42, 0.1, 0.01] : [col0[0] * (0.75 + 0.4 * h), col0[1] * (0.8 + 0.6 * h), col0[2]];
    if (kind === 4) col0 = [col0[0] * (0.8 + 0.4 * h), col0[1] * (0.8 + 0.3 * h), col0[2] * (0.8 + 0.3 * h)];
    if (kind === 6) col0 = [col0[0] * (0.85 + 0.25 * h), col0[1] * (0.8 + 0.5 * h), col0[2]];
  }
  const chAt = (i) => F.char[b.i0 + i * st] / 255;
  const emit = (P, x, y, z, n, u, v, along, across, face) => {
    const zz = clamp(z, 0, len),
      g = zz / seg,
      i = Math.min(m - 2, Math.floor(g)),
      s = clamp(g - i),
      c = P.cr,
      sn = P.sr;
    return G.vert(
      cx + P.ox + x * c - y * sn,
      P.oy + x * sn + y * c,
      z - zz,
      f0 + i * st,
      n[0] * c - n[1] * sn,
      n[0] * sn + n[1] * c,
      n[2],
      f0 + (i + 1) * st,
      u,
      v,
      s,
      kind,
      P.col,
      chAt(i) * (1 - s) + chAt(i + 1) * s,
      along,
      across,
      P.seed,
      10 + face + 4 * P.variant,
    );
  };
  const patch = (P, pts, face, flip, wrap = false, flatN = null) => {
    const ni = pts.length,
      nj = pts[0].length,
      v0 = G.nv;
    for (let i = 0; i < ni; i++)
      for (let j = 0; j < nj; j++) {
        const p = pts[i][j];
        let n = flatN;
        if (!n) {
          let j0 = j - 1,
            j1 = j + 1;
          if (wrap) {
            if (j0 < 0) j0 = nj - 2;
            if (j1 > nj - 1) j1 = 1;
          } else {
            j0 = Math.max(0, j0);
            j1 = Math.min(nj - 1, j1);
          }
          const a = pts[i][j0],
            c = pts[i][j1],
            d = pts[Math.max(0, i - 1)][j],
            e = pts[Math.min(ni - 1, i + 1)][j];
          const ux = c[0] - a[0],
            uy = c[1] - a[1],
            uz = c[2] - a[2],
            vx = e[0] - d[0],
            vy = e[1] - d[1],
            vz = e[2] - d[2];
          const nx = (uy * vz - uz * vy) * flip,
            ny = (uz * vx - ux * vz) * flip,
            nz = (ux * vy - uy * vx) * flip,
            l = Math.hypot(nx, ny, nz);
          n = l < 1e-12 ? [0, 1, 0] : [nx / l, ny / l, nz / l];
        }
        emit(P, p[0], p[1], p[2], n, p[3], p[4], p[5], p[6], face);
      }
    for (let i = 0; i < ni - 1; i++)
      for (let j = 0; j < nj - 1; j++) {
        const a = v0 + i * nj + j;
        if (flip > 0) G.quad(a, a + 1, a + nj + 1, a + nj);
        else G.quad(a, a + nj, a + nj + 1, a + 1);
      }
  };
  const slab = (P, nu, nv, f, soft = false) => {
    const ch = !soft && lvl === 0,
      eu = Math.min(0.06, 0.0006 / P.L),
      ev = 0.1,
      us = [],
      vs = [];
    for (let i = 0; i <= nu; i++) {
      us.push(i / nu);
      if (ch && i === 0) us.push(eu);
      if (ch && i === nu - 1) us.push(1 - eu);
    }
    for (let j = 0; j <= nv; j++) {
      vs.push((j / nv) * 2 - 1);
      if (ch && j === 0) vs.push(-1 + ev);
      if (ch && j === nv - 1) vs.push(1 - ev);
    }
    const NI = us.length - 1,
      NJ = vs.length - 1,
      top = [],
      bot = [];
    for (let i = 0; i <= NI; i++) {
      const u = us[i],
        T = [],
        B = [];
      for (let j = 0; j <= NJ; j++) {
        const v = vs[j],
          [x, y, z, h] = f(u, v),
          rim = i === 0 || i === NI || j === 0 || j === NJ;
        const hh = rim ? h * (soft ? 0.6 : ch ? 0.7 : 1) : h;
        T.push([x, y + hh, z, z - P.z0, x, u, v]);
        B.push([x, y - hh, z, z - P.z0, x, u, v]);
      }
      top.push(T);
      bot.push(B);
    }
    patch(P, top, 0, -1);
    patch(P, bot, 1, 1);
    const wall = (A, B, face, flip) => {
      const sh = (q, k, w) => {
        const d = (A[k][1] - B[k][1]) * w;
        return [q[0], q[1], q[2], face === 3 ? q[3] + d : q[3], face === 3 ? q[4] : q[4] + d, q[5], q[6]];
      };
      const B2 = B.map((q, k) => sh(q, k, 1));
      if (!soft || lvl > 0) {
        patch(P, [A, B2], face, flip);
        return;
      }
      const M = A.map((p, k) => {
        const q = B[k],
          a = A[Math.max(0, k - 1)],
          c = A[Math.min(A.length - 1, k + 1)];
        let dx = c[0] - a[0],
          dz = c[2] - a[2];
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        const h = k === 0 || k === A.length - 1 ? 0 : (p[1] - q[1]) * 0.4;
        return sh([p[0] + dz * h * flip, (p[1] + q[1]) / 2, p[2] - dx * h * flip, p[3], p[4], p[5], p[6]], k, 0.5);
      });
      patch(P, [A, M, B2], face, flip);
    };
    const col = (A, j) => A.map((r) => r[j]);
    wall(col(top, 0), col(bot, 0), 2, -1);
    wall(col(top, NJ), col(bot, NJ), 2, 1);
    wall(top[0], bot[0], 3, 1);
    wall(top[NI], bot[NI], 3, -1);
  };
  const tube = (P, nu, ns, f, cap = true, inner = 0) => {
    const pts = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu,
        row = [];
      for (let j = 0; j <= ns; j++) {
        const a = (j / ns) * TAU,
          [x, y, z] = f(u, a);
        row.push([x, y, z, z - P.z0, a * P.r, u, j / ns]);
      }
      pts.push(row);
    }
    patch(P, pts, 0, 1, true);
    if (!cap) return;
    for (const e of [0, 1]) {
      const ring = pts[e ? nu : 0],
        c = [0, 0, 0],
        sg = e ? 1 : -1;
      for (let j = 0; j < ns; j++) for (let k = 0; k < 3; k++) c[k] += ring[j][k] / ns;
      const A = ring[0],
        B = ring[Math.floor(ns / 4)],
        C = ring[Math.floor(ns / 2)];
      const U = [B[0] - A[0], B[1] - A[1], B[2] - A[2]],
        V = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      let n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]];
      const l = Math.hypot(...n) || 1;
      n = n.map((q) => (q / l) * sg);
      const mk = (k, dz = 0) =>
        ring.map((p, j) => [
          c[0] + (p[0] - c[0]) * k,
          c[1] + (p[1] - c[1]) * k,
          c[2] + (p[2] - c[2]) * k + dz,
          p[3] + dz,
          (j / ns) * TAU * P.r * k,
          e,
          j / ns,
        ]);
      if (inner > 0 && lvl < 2) {
        const depth = -sg * P.r * 1.6,
          i1 = mk(inner),
          i2 = mk(inner * 0.8, depth);
        patch(P, [mk(1), i1], 3, sg, false, n);
        patch(P, [i1, i2], 1, sg, true);
        patch(P, [i2, mk(0.05, depth * 1.2)], 1, sg, false, n);
      } else patch(P, [mk(1), mk(0.02)], 3, sg, false, n);
    }
  };
  const piece = (z0, z1, extra = {}) => {
    const k = R.r(0.85, 1.15),
      P = {
        z0,
        z1,
        L: z1 - z0,
        ox: 0,
        oy: 0,
        roll: st === 1 ? R() * TAU : 0,
        seed: R(),
        variant: 0,
        col: col0.map((c) => c * k),
        r: 0.003,
        ...extra,
      };
    P.cr = Math.cos(P.roll);
    P.sr = Math.sin(P.roll);
    return P;
  };
  const span = (frac) => {
    if (bit) frac = Math.max(frac, 0.8);
    const L = len * frac,
      z0 = (len - L) * R.r(0.3, 0.7);
    return [z0, z0 + L];
  };
  const half = (d) => (st === 2 ? b.wid / 2 : d);
  switch (kind) {
    case 1: {
      const P = piece(0, len, { r: 0.0018 });
      const r0 = 0.0018 * R.r(0.85, 1.15) * vk,
        wob = n1(R),
        hd = 0.2,
        hook = R.r(0.002, 0.004);
      tube(
        P,
        res(14, 7, 5),
        res(7, 5, 4),
        (u, a) => {
          let r =
            r0 *
            (u < hd ? mix(0.9, 1.05, u / hd) : mix(1.05, 0.22, ((u - hd) / (1 - hd)) ** 1.6)) *
            (1 + 0.08 * wob(u * 9));
          if (u === 0 || u === 1) r *= 0.3;
          return [
            Math.cos(a) * r + (0.0015 + 0.002 * nat) * wob(u * 5 + 20) * u,
            Math.sin(a) * r * 0.92 + hook * (1 - sm(0, 0.3, u)) ** 2 + nat * 0.003 * wob(u * 3 + 40) * u,
            u * len,
          ];
        },
        false,
      );
      if (lvl < 2) {
        const H = piece(0, len * 0.2, { variant: 1, roll: P.roll, seed: P.seed, r: 0.002 });
        const hl = 0.007 * R.r(0.85, 1.15),
          hr = 0.0026 * R.r(0.9, 1.1);
        for (const sd of lvl === 0 ? [-1, 1] : [0])
          tube(
            H,
            res(6, 4, 3),
            res(6, 5, 4),
            (u, a) => {
              const e = Math.sqrt(Math.max(0.02, 1 - (u * 2 - 1) ** 2));
              return [
                Math.cos(a) * hr * 0.62 * e * (sd ? 1 : 1.6) + sd * hr * 0.5,
                Math.sin(a) * hr * 0.85 * e + hr * 0.3 + hook,
                (u - 0.45) * hl,
              ];
            },
            false,
          );
      }
      break;
    }
    case 2: {
      const [z0, z1] = span(R.r(0.62, 0.85)),
        pale = R() < 0.3,
        split = R() < (nat ? 0.35 : 0.2);
      const r = 0.0033 * R.r(0.85, 1.2) * vk,
        flat = nat ? R.r(0.45, 0.85) : R.r(0.55, 0.85),
        slant = r * R.r(0.8, 1.8),
        sl2 = slant * R.r(0.6, 1.2),
        wob = n1(R),
        taper = nat ? R.r(-0.35, 0.35) : R.r(-0.2, 0.2),
        sag = nat * R.r(-0.003, 0.003);
      const P = piece(z0, z1, { r, variant: (split ? 2 : 0) + (pale ? 1 : 0) }),
        L = P.L;
      if (!split)
        tube(
          P,
          res(6, 3, 2),
          res(10, 6, 4),
          (u, a) => {
            const c = Math.cos(a),
              s = Math.sin(a),
              rr = r * (1 + taper * (u - 0.5)) * (1 + (0.07 + 0.1 * nat) * wob(u * 4 + c));
            return [
              c * rr + sag * Math.sin(PI * u),
              s * rr * flat - 0.25 * rr * Math.max(0, s) * (1 - flat) * (1 - Math.abs(c)),
              z0 + u * L + c * mix(slant, sl2, u) * 0.8,
            ];
          },
          true,
          0.62,
        );
      else {
        const hw = r * 1.15,
          cup = R.r(0.003, 0.004);
        slab(P, res(6, 3, 2), res(5, 3, 1), (u, v) => {
          const w = hw * (1 + taper * (u - 0.5)) * (1 + 0.06 * wob(u * 5 + v * 3));
          return [
            v * w,
            cup * (v * v - 0.3) * (0.7 + 0.5 * u),
            z0 + u * L + v * mix(slant, sl2, u) * 0.5 - (u * 2 - 1) * 0.001 * v * v,
            0.0008 * (1 - 0.3 * v * v),
          ];
        });
      }
      break;
    }
    case 6: {
      if (R() < (bit ? 0.5 : (opt.slices ?? (nat ? 0.5 : 0.4)))) {
        const moon = R() < 0.55,
          [z0, z1] = span(R.r(0.55, 0.7)),
          P = piece(z0, z1, { variant: moon ? 1 : 2, roll: R.r(-0.5, 0.5) + (R() < 0.5 ? PI : 0) });
        const hw = 0.0075 * (nat ? R.r(0.75, 1.25) : R.r(0.85, 1.1)) * vk,
          th = (nat ? 0.0014 : 0.001) * R.r(0.8, 1.25),
          bend = R.r(-0.002, 0.003) * (1 + nat),
          wob = n1(R),
          wed = nat * R.r(-0.4, 0.4);
        slab(P, res(10, 5, 3), res(4, 2, 1), (u, v) => {
          const e = u * 2 - 1,
            q = Math.sqrt(Math.max(0.04, 1 - e * e)) * (1 + 0.08 * nat * wob(u * 4 + 7));
          const x = moon ? -hw * 0.7 + hw * 2.0 * q * (v * 0.5 + 0.5) : v * hw * 1.0 * q;
          return [x, bend * e * e + 0.0004 * wob(u * 3 + v), z0 + u * P.L, th * (1 + 0.25 * v + wed * e)];
        });
      } else {
        const [z0, z1] = span(R.r(0.62, 0.85)),
          P = piece(z0, z1);
        const hw = 0.0028 * R.r(0.8, 1.3) * vk,
          th = 0.0018 * R.r(0.75, 1.25) * vk,
          tp = R.r(-0.35, 0.35),
          s0 = R.r(-1, 1) * hw * 1.3,
          s1 = R.r(-1, 1) * hw * 1.3,
          wob = n1(R);
        slab(P, res(5, 3, 2), res(2, 1, 1), (u, v) => [
          v * hw * (1 + tp * (u - 0.5)) + 0.0003 * wob(u * 3),
          0,
          z0 + u * P.L + v * mix(s0, s1, u),
          th * (1 - tp * (u - 0.5) * 0.8) * (1 + 0.15 * v),
        ]);
      }
      break;
    }
    case 4: {
      const [z0, z1] = span(R.r(0.66, 0.85)),
        P = piece(z0, z1, { variant: R() < 0.5 ? 0 : 1 });
      const hw = half(0.006) + 0.0055 * (nat ? R.r(0.6, 1.4) : R.r(0.8, 1.2)) * vk,
        th = (nat ? 0.003 : 0.0025) * R.r(0.85, 1.25);
      const nl = n1(R),
        nr = n1(R),
        jl = n1(R, true),
        jr = n1(R, true),
        je = n1(R, true),
        lump = n2(R);
      const tp = R.r(-0.3, 0.3),
        sk0 = R.r(-1, 1) * 0.004,
        sk1 = R.r(-1, 1) * 0.004,
        curl = R.r(-0.0015, 0.0035) * (1 + 0.6 * nat),
        tw = R.r(-0.003, 0.003) * (1 + 0.5 * nat),
        ph = R() * TAU;
      const c0 = R.r(0.1, 0.35),
        c1 = R.r(0.1, 0.35),
        wedge = R.r(-0.35, 0.35),
        notch = R.r(0.25, 0.75),
        nd = R.r(0.05, 0.22),
        bow = R.r(-0.003, 0.003);
      slab(
        P,
        res(18, 10, 5),
        res(10, 6, 2),
        (u, v) => {
          const body = (1 + tp * (u - 0.5)) * (1 - 0.15 * Math.abs(u * 2 - 1) ** 6),
            e2 = Math.abs(u * 2 - 1),
            e = e2 ** 4;
          const wl = hw * body * (1 - c0 * (1 - sm(0, 0.2, u))) * (1 + 0.13 * nl(u * 3.5) + 0.035 * jl(u * 9));
          const wr =
            hw *
            body *
            (1 - c1 * sm(0.8, 1, u)) *
            (1 + 0.13 * nr(u * 3.5) + 0.035 * jr(u * 9)) *
            (1 - nd * Math.exp(-(((u - notch) / 0.08) ** 2)));
          const x = (v < 0 ? v * wl : v * wr) + bow * (1 - e2 * e2);
          const z =
            z0 +
            u * P.L +
            v * mix(sk0, sk1, u) +
            0.0013 * je(v * 4 + (u < 0.5 ? 10 : 30)) * e -
            Math.sign(u - 0.5) * 0.0025 * v * v * e;
          const l1 = lump(u * 4, v * 1.6 + 4),
            l2 = lump(u * 9 + 5, v * 3.5 + 9);
          const y =
            curl * (v * v - 0.4) +
            tw * v * (u - 0.5) * 2 +
            0.0012 * Math.sin(u * 3.5 + ph + v) +
            (0.0016 + 0.001 * nat) * l1;
          return [x, y, z, th * Math.max(0.4, 1 + wedge * v + 0.35 * l1 + 0.25 * l2) * (1 - 0.2 * v * v)];
        },
        true,
      );
      break;
    }
    case 5: {
      const wedge = R() < 0.5,
        [z0, z1] = span(wedge ? R.r(0.6, 0.75) : R.r(0.72, 0.92)),
        P = piece(z0, z1, { variant: wedge ? 1 : 0 });
      const hw = (half(0.005) + (wedge ? 0.0035 : 0.0012)) * R.r(0.85, 1.15) * vk,
        th = (nat ? 0.0022 : 0.0018) * R.r(0.85, 1.2),
        tw5 = nat * R.r(-0.003, 0.003);
      const cup = (wedge ? 0.004 : 0.003) * R.r(0.7, 1.3) * (R() < 0.5 ? 1 : -1),
        sk0 = R.r(-1, 1) * 0.0025,
        sk1 = R.r(-1, 1) * 0.0025,
        tp = R.r(0.1, 0.3) * (R() < 0.5 ? 1 : -1),
        wob = n1(R),
        bow = R.r(-0.003, 0.003),
        arch = R.r(-0.002, 0.002);
      slab(P, res(10, 5, 3), res(6, 3, 1), (u, v) => {
        const e2 = Math.abs(u * 2 - 1),
          w = hw * (1 + tp * (u - 0.5)) * (1 + (0.05 + 0.06 * nat) * wob(u * 4)) * (1 - 0.2 * e2 ** 6);
        return [
          v * w + bow * (1 - e2 * e2),
          cup * (v * v - 0.35) + tw5 * v * (u - 0.5) * 2 + arch * (1 - e2 * e2) + 0.0004 * wob(u * 5 + v * 2 + 9),
          z0 + u * P.L + v * mix(sk0, sk1, u) - (u * 2 - 1) * 0.0025 * v * v,
          th * (1 + 0.2 * (u - 0.5)) * (1 - 0.1 * v * v),
        ];
      });
      break;
    }
    case 7: {
      const layers = lvl < 2 && R() < 0.4 ? 2 : 1,
        [z0, z1] = span(R.r(0.9, 1.05)),
        L = z1 - z0;
      const hw0 = (half(0.0045) + 0.004) * R.r(0.85, 1.2) * vk,
        th = 0.0015 * R.r(0.85, 1.2);
      const cup = R.r(0.003, 0.0055),
        bow = R.r(0.003, 0.007) * (R() < 0.5 ? 1 : -1),
        asym = R.r(0.7, 1.3);
      for (let p = 0; p < layers; p++) {
        const P = piece(z0 + p * L * 0.12, z1 - p * L * 0.1, {
            variant: p,
            oy: p ? 0.0032 : 0,
            ox: p ? R.r(-0.002, 0.002) : 0,
          }),
          hw = hw0 * (p ? 0.78 : 1),
          wob = n1(R);
        slab(P, res(10, 5, 4), res(5, 3, 1), (u, v) => {
          const q = Math.sin(PI * clamp(u ** asym, 0.02, 0.98)) ** 0.75,
            w = hw * Math.max(0.1, q),
            z = P.z0 + u * P.L,
            g = ((z - z0) / L) * 2 - 1;
          return [
            v * w + bow * (1 - g * g),
            cup * q * (v * v - 0.4) * (p ? 0.8 : 1) + 0.0004 * wob(u * 5 + v),
            z,
            th * (0.35 + 0.65 * q) * (1 - 0.55 * v * v),
          ];
        });
      }
      break;
    }
    case 3: {
      if (nat) {
        const P = piece(-0.002, len + 0.002),
          hw = (half(0.01) + 0.005) * vk * R.r(0.8, 1.15),
          wob = n1(R),
          wob2 = n2(R),
          jl = n1(R, true),
          jr = n1(R, true);
        const sk0 = R.r(-1, 1) * 0.008,
          sk1 = R.r(-1, 1) * 0.008,
          ph = R() * TAU,
          cup = R.r(0.004, 0.01) * (R() < 0.5 ? 1 : -1),
          tp = R.r(-0.2, 0.6),
          fold = R.r(-0.006, 0.006),
          off = R.r(-0.3, 0.3),
          tw3 = R.r(-0.005, 0.005);
        slab(P, res(14, 7, 4), res(10, 5, 2), (u, v) => {
          const e = Math.abs(u * 2 - 1),
            w = hw * (0.75 + tp * 0.5 * u) * (1 - 0.45 * e ** 3);
          const x = v * w * (1 + 0.1 * (v < 0 ? jl(u * 7) : jr(u * 7)) + 0.2 * wob(u * 3 + (v < 0 ? 0 : 20)));
          const rib = Math.exp(-(((v - off) / 0.25) ** 2)) * (1 - 0.7 * u);
          const ruf =
            Math.abs(v) ** 1.3 *
            (0.003 * Math.sin(u * 9 + ph + v * 2 + 2 * wob(u * 3 + 40)) + 0.007 * wob2(u * 4, v * 2 + 5));
          return [
            x * (1 - 0.15 * v * v),
            cup * v * v + fold * Math.sin(PI * u) + tw3 * v * (u - 0.5) * 2 + ruf,
            P.z0 + u * P.L + v * mix(sk0, sk1, u) - (u - 0.5) * 0.01 * v * v,
            0.0007 + 0.0024 * rib,
          ];
        });
        break;
      }
      const P = piece(-0.004, len + 0.004),
        hw = (half(0.01) + 0.007) * vk,
        wob = n1(R),
        wob2 = n2(R),
        jl = n1(R, true),
        jr = n1(R, true);
      const sk0 = R.r(-1, 1) * 0.007,
        sk1 = R.r(-1, 1) * 0.007,
        ph = R() * TAU,
        cup = R.r(-0.004, 0.007),
        tp = R.r(0.1, 0.5);
      slab(P, res(14, 7, 5), res(10, 5, 3), (u, v) => {
        const w = hw * (0.8 + tp * 0.6 * u) * (1 - 0.25 * Math.abs(u * 2 - 1) ** 5);
        const x = v * w * (1 + 0.06 * (v < 0 ? jl(u * 7) : jr(u * 7)) + 0.12 * wob(u * 3 + (v < 0 ? 0 : 20)));
        const rib = Math.exp(-((v / 0.22) ** 2)) * (1 - 0.7 * u);
        const ruf =
          Math.abs(v) ** 1.5 *
          (0.0025 * Math.sin(u * 11 + ph + v * 2 + 2 * wob(u * 3 + 40)) + 0.005 * wob2(u * 5, v * 2 + 5));
        return [
          x,
          cup * v * v + ruf,
          P.z0 + u * P.L + v * mix(sk0, sk1, u) - (u * 2 - 1) * 0.004 * v * v,
          0.0006 + 0.0022 * rib,
        ];
      });
      break;
    }
  }
  return true;
}
