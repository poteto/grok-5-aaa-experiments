import { Mesh, VF, rng, norm, sub, add, mul, cross, dot, len } from '../../core/mesh.js';
import { MAT } from './geo.js';
import { WOK } from './drive.js';

const TAU = Math.PI * 2;

export function along(M, a, b, prof, seg = 24) {
  const ax = norm(sub(b, a)),
    x = norm(cross(Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], ax)),
    z = cross(x, ax);
  M.push([x[0], ax[0], z[0], a[0], x[1], ax[1], z[1], a[1], x[2], ax[2], z[2], a[2]]);
  M.lathe(prof, seg);
  M.pop();
}

export function wokMesh(handle, o = {}) {
  const M = new Mesh(20000),
    { R, K, D } = WOK,
    wall = 0.003,
    rnd = rng(5);
  const y = (r) => K * r * r;
  const wear = o.worn ?? 1,
    ang = (a, c) => Math.atan2(Math.sin(a - c), Math.cos(a - c));
  const sm = (e0, e1, x) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const free = (a) => sm(0.2, 1.3, Math.abs(ang(a, -Math.PI / 2)));
  const knocks = [
    [0.35, 0.2, 0.008, 0.004],
    [1.05, 0.13, 0.005, 0.003],
    [2.35, 0.24, 0.007, 0.0035],
    [3.3, 0.15, 0.006, 0.003],
    [6.0, 0.18, 0.005, 0.0025],
    [2.9, 0.09, 0.004, 0.002],
  ];
  const dents = [
    [0.8, 0.15, 0.035, 0.0022],
    [2.0, 0.17, 0.04, -0.003],
    [3.6, 0.13, 0.03, 0.0018],
    [0.0, 0.18, 0.03, -0.003],
    [5.4, 0.16, 0.04, 0.002],
    ...Array.from({ length: 6 }, () => [rnd() * TAU, rnd.r(0.06, 0.18), rnd.r(0.02, 0.04), rnd.r(-0.0015, 0.0012)]),
  ];
  const facets = [];
  for (let ring = 0; ring < 9; ring++) {
    const r = 0.04 + ring * 0.02,
      n = Math.round((TAU * r) / 0.024);
    for (let k = 0; k < n; k++)
      facets.push([((k + rnd() * 0.6) / n) * TAU + ring, r + rnd.r(-0.006, 0.006), rnd.r(0.0002, 0.00045)]);
  }
  const byRing = Array.from({ length: 9 }, (_, i) => facets.filter((f) => Math.round((f[1] - 0.04) / 0.02) === i));
  const wob = (a, r) => {
    const e = r / R,
      fr = free(a);
    let d = 0;
    for (const [da, dr, s, h] of dents) {
      const q = ang(a, da) * r;
      d += h * Math.exp(-(q * q + (r - dr) ** 2) / (s * s));
    }
    const ri = Math.round((r - 0.04) / 0.02);
    for (let i = Math.max(0, ri - 1); i <= Math.min(8, ri + 1); i++)
      for (const f of byRing[i]) {
        const q = ang(a, f[0]) * r,
          d2 = (q * q + (r - f[1]) ** 2) / 0.00016;
        if (d2 < 1) d -= f[2] * (1 - d2) * (1 - d2);
      }
    for (const [c, w, dep] of knocks) {
      const q = ang(a, c) / w;
      d += dep * Math.exp(-q * q) * sm(0.72, 1, e);
    }
    return d * wear * (0.3 + 0.7 * fr);
  };
  const oval = (a, r) => {
    const e = r / R;
    return (
      1 +
      wear *
        free(a) *
        e *
        e *
        (0.018 * Math.cos(2 * a - 0.7) + 0.007 * Math.sin(3 * a + 1.2) + 0.003 * Math.sin(5 * a + 0.3))
    );
  };
  const lift = (a, r) => {
    const e = r / R;
    let d = 0.003 * Math.sin(2 * a + 0.4) + 0.002 * Math.sin(3 * a + 2.2) + 0.0008 * Math.sin(7 * a);
    for (const [c, w, , drop] of knocks) {
      const q = ang(a, c) / (w * 1.3);
      d -= drop * Math.exp(-q * q);
    }
    return wear * free(a) * e * e * e * d;
  };
  const NA = o.lod ? 128 : 192,
    NR = o.lod ? 28 : 44;
  const pt = (a, r, off) => {
    const s = 2 * K * r,
      il = 1 / Math.hypot(1, s),
      w = wob(a, r) + off;
    const rr = (r - s * il * w) * oval(a, r);
    return [Math.cos(a) * rr, y(r) + il * w + lift(a, r), Math.sin(a) * rr];
  };
  M.s(MAT.wokIn, [0.05, 0.045, 0.04], { wear: 0 });
  M.grid(NA, NR, (u, v) => pt(u * TAU, Math.max(0.0005, R * Math.pow(v, 0.8)), 0), 1, 1, true);
  M.s(MAT.wokOut, [0.04, 0.035, 0.03], { wear: 0 });
  M.grid(NA, o.lod ? 18 : 28, (u, v) => pt(-u * TAU, Math.max(0.0005, R * Math.pow(v, 0.8)), -wall), 1, 1, true);
  M.s(MAT.rim, [0.3, 0.28, 0.26], { wear: 0 });
  const rim0 = M.nv;
  M.grid(
    NA,
    8,
    (u, v) => {
      const a = u * TAU,
        c = pt(a, R, -wall / 2),
        t = v * TAU * 0.8 - 0.6,
        rr = 0.0026 * (1 + wear * (0.25 * Math.sin(a * 9 + 1) + 0.15 * Math.sin(a * 23)));
      return [c[0] + Math.cos(a) * Math.cos(t) * rr, c[1] + Math.sin(t) * rr, c[2] + Math.sin(a) * Math.cos(t) * rr];
    },
    1,
    0.01,
    true,
  );
  for (let i = rim0; i < M.nv; i++) {
    const a = Math.atan2(M.v[i * VF + 2], M.v[i * VF]);
    let k = 0;
    for (const [c, w, dep] of knocks) {
      const q = ang(a, c) / (w * 1.4);
      k = Math.max(k, Math.exp(-q * q) * Math.min(1, dep / 0.008));
    }
    M.v[i * VF + 14] = k * Math.min(1, wear);
  }
  const ax = norm(sub(handle.a, handle.b));
  const root = [handle.b[0], D - 0.016, -R + 0.008],
    neck = len(sub(handle.b, root));
  M.s(MAT.iron, [0.12, 0.11, 0.1], { wear: 0.6 });
  along(
    M,
    root,
    handle.b,
    [
      [0.02, -0.006],
      [0.016, 0.006],
      [0.012, neck * 0.3],
      [0.0115, neck * 0.7],
      [0.0125, neck + 0.004],
    ],
    28,
  );
  M.grid(
    16,
    10,
    (u, v) => {
      const a = -Math.PI / 2 + (u - 0.5) * 0.42 * (1 - 0.5 * v),
        r = R - 0.004 - v * 0.045;
      return pt(a, r, -wall - 0.0025);
    },
    0.08,
    0.06,
  );
  M.s(MAT.steel, [0.45, 0.43, 0.4], { wear: 0.8, aux: 0.3 });
  for (const s of [-1, 1]) {
    const p = pt(-Math.PI / 2 + s * 0.12, R - 0.016, 0.0005);
    M.sphere(p[0], p[1], p[2], 0.005, 0.005, 0.005, 12);
    const q = pt(-Math.PI / 2 + s * 0.12, R - 0.016, -wall - 0.003);
    M.sphere(q[0], q[1], q[2], 0.005, 0.005, 0.005, 12);
  }
  const fr = handle.r * 0.97;
  along(
    M,
    add(handle.b, mul(ax, -0.012)),
    handle.a,
    [
      [0.012, 0],
      [fr * 0.85, 0.002],
      [fr * 0.95, 0.006],
      [fr * 0.98, 0.03],
      [fr * 0.96, 0.032],
    ],
    32,
  );
  M.s(MAT.iron, [0.12, 0.11, 0.1], { wear: 0.8 });
  const loop = [];
  for (let i = 0; i <= 24; i++) {
    const t = (i / 24) * Math.PI;
    const bend = wear * Math.sin(t);
    loop.push([
      Math.cos(t) * 0.045 + 0.006 * bend,
      D - 0.012 + Math.sin(t) * 0.016 - 0.007 * bend * (0.6 + 0.6 * Math.cos(t)) + lift(Math.PI / 2, R) * 0.8,
      R - 0.012 + Math.sin(t) * 0.058 * (1 + 0.08 * wear * Math.cos(t)) + (oval(Math.PI / 2, R) - 1) * R,
    ]);
  }
  M.tube(loop, (u) => 0.0055 * (1 + wear * (0.12 * Math.cos(u * TAU) - 0.08 * Math.sin(u * Math.PI))), 12);
  return M;
}

function ladleShaft(M, at, cup, cy, Rs, amax, wall) {
  const seg = 16,
    r0 = 0.0065,
    u0 = 0.8,
    W1 = 0.0095,
    H1 = 0.0036,
    fil = 0.007,
    fl = 0.014;
  const ease = (t) => {
      t = Math.min(1, Math.max(0, t));
      return t * t * (3 - 2 * t);
    },
    mix = (p, q, t) => p + (q - p) * t;
  const top = cy - Rs * Math.cos(amax),
    Rm = Rs + wall * 0.5;
  const wallZ = (x, y) => {
    const dx = x - cup[0],
      dy = Math.min(y, top) - cy;
    return cup[2] - Math.sqrt(Math.max(1e-8, Rm * Rm - dx * dx - dy * dy));
  };
  const y1 = top + 0.001 - H1,
    z1 = wallZ(cup[0], y1),
    z0 = at(u0)[2],
    zEnd = at(1)[2],
    L = z1 - z0;
  const rings = [],
    ring = (f) =>
      rings.push(Array.from({ length: seg }, (_, k) => f(Math.cos((k / seg) * TAU), Math.sin((k / seg) * TAU))));
  const n0 = 16,
    n1 = 20;
  for (let i = 0; i < n0; i++) {
    const c = at((u0 * i) / n0);
    ring((cs, sn) => [c[0] + cs * r0, c[1] + sn * r0, c[2]]);
  }
  for (let i = 0; i <= n1; i++) {
    const t = 1 - (1 - i / n1) ** 1.5,
      z = z0 + L * t,
      e = ease(t / 0.9),
      q = at(u0 + ((1 - u0) * (z - z0)) / (zEnd - z0));
    const yc = mix(q[1], y1, ease(t) ** 1.5),
      g = Math.max(0, 1 - (z1 - z) / fl),
      f = 1 - Math.sqrt(1 - g * g);
    const w = mix(r0, W1, e) + 0.003 * f,
      h = mix(r0, H1, e),
      wrap = ease((t - 0.4) / 0.6);
    ring((cs, sn) => {
      const x = q[0] + cs * w,
        y = yc + sn * (sn < 0 ? h + fil * f : h);
      return [x, y, mix(z, wallZ(x, y) - (z1 - z), wrap)];
    });
  }
  const nr = rings.length - 1;
  M.grid(seg, nr, (u, v) => rings[Math.round(v * nr)][Math.round(u * seg) % seg], 0.04, 0.25, true);
}

const lipFree = (t) => {
  const e = Math.abs(Math.atan2(Math.sin(t + Math.PI / 2), Math.cos(t + Math.PI / 2))),
    x = Math.min(1, Math.max(0, (e - 0.35) / 0.5));
  return x * x * (3 - 2 * x);
};

export function ladleMesh(handle, cup, o = {}) {
  const M = new Mesh(6000),
    r = 0.056,
    dep = 0.033,
    top = cup[1] + 0.018,
    bot = top - dep;
  const Rs = (r * r + dep * dep) / (2 * dep),
    cy = bot + Rs,
    amax = Math.asin(r / Rs);
  const prof = (off, rev) => {
    const p = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * amax;
      p.push([i ? (Rs + off) * Math.sin(a) : 0, cy - (Rs + off) * Math.cos(a)]);
    }
    return rev ? p.reverse() : p;
  };
  M.s(MAT.ladle, [0.6, 0.58, 0.55], { wear: 0.4 });
  const v0 = M.nv,
    po = prof(0.0018, false),
    pi = prof(0, true);
  M.lathe([...po, pi[0], pi[0], ...pi.slice(1)], 80, cup[0], 0, cup[2]);
  for (let i = v0; i < M.nv; i++) {
    const o = i * VF,
      dx = M.v[o] - cup[0],
      dy = M.v[o + 1] - cy,
      dz = M.v[o + 2] - cup[2];
    if (dx * M.v[o + 3] + dy * M.v[o + 4] + dz * M.v[o + 5] < 0) M.v[o + 14] = 1;
  }
  const rim = [];
  for (let i = 0; i <= 96; i++) {
    const t = (i / 96) * TAU;
    rim.push([cup[0] + Math.cos(t) * (r + 0.0008), top, cup[2] + Math.sin(t) * (r + 0.0008)]);
  }
  M.s(MAT.ladle, [0.6, 0.58, 0.55], { wear: 0.4, wet: 1 });
  M.tube(rim, (u) => 0.0016 * (1 + 0.12 * Math.sin(u * TAU * 5 + 1) * lipFree(u * TAU)), 8);
  const dents = [
    [0.5, 0.16, 1.0],
    [1.9, 0.11, 0.8],
    [2.7, 0.2, 0.9],
    [3.6, 0.12, 0.7],
    [5.9, 0.14, 0.8],
  ];
  for (let i = v0; i < M.nv; i++) {
    const q = i * VF,
      dx = M.v[q] - cup[0],
      dz = M.v[q + 2] - cup[2],
      rr = Math.hypot(dx, dz);
    if (rr < 1e-5) continue;
    const t = Math.atan2(dz, dx),
      h = Math.max(0, (M.v[q + 1] - bot) / dep),
      k = h * h * lipFree(t);
    if (k <= 0) continue;
    const W = o.worn ?? 1,
      G = 1 + 0.9 * W;
    let dr = G * 0.0007 * Math.sin(t * 2 + 0.6) + 0.0004 * Math.sin(t * 5 + 2.0),
      dy = (1 + 0.4 * W) * 0.0006 * Math.sin(t * 3 + 1.3) + 0.0003 * Math.sin(t * 7);
    for (const [c, w, s] of dents) {
      const e = Math.atan2(Math.sin(t - c), Math.cos(t - c)) / (w * 1.2),
        g = s * Math.exp(-e * e);
      dr -= 0.0011 * G * g;
      dy -= 0.0009 * (1 + 0.5 * W) * g;
    }
    const fr = Math.max(0, Math.cos(t - 1.35));
    dr += W * 0.003 * fr ** 3;
    dy -= W * 0.0015 * fr ** 2;
    M.v[q] += (dx / rr) * dr * k;
    M.v[q + 2] += (dz / rr) * dr * k;
    M.v[q + 1] += dy * k;
  }
  if ((o.worn ?? 1) > 0) {
    const W = o.worn ?? 1,
      R2 = rng(17),
      F = Array.from({ length: 46 }, () => {
        const a = R2() * TAU,
          q = Math.sqrt(R2()) * r * 0.95;
        return [Math.cos(a) * q, Math.sin(a) * q, R2.r(0.006, 0.01), R2.r(0.0003, 0.0006)];
      });
    const hgt = (x, z) => {
      let h =
        0.0022 * Math.exp(-((x - 0.008) ** 2 + (z - 0.012) ** 2) / 0.0006) -
        0.0012 * Math.exp(-((x + 0.025) ** 2 + (z + 0.005) ** 2) / 0.0003);
      for (const f of F) {
        const d2 = ((x - f[0]) ** 2 + (z - f[1]) ** 2) / (f[2] * f[2]);
        if (d2 < 1) h -= f[3] * (1 - d2) ** 2;
      }
      return h * W;
    };
    for (let i = v0; i < M.nv; i++) {
      const q = i * VF,
        x = M.v[q] - cup[0],
        z = M.v[q + 2] - cup[2],
        t = Math.atan2(z, x),
        rr = Math.hypot(x, z),
        k = (1 - 0.7 * Math.min(1, (rr / r) ** 4)) * (0.4 + 0.6 * lipFree(t));
      const h = hgt(x, z),
        e = 0.002,
        gx = (hgt(x + e, z) - h) / e,
        gz = (hgt(x, z + e) - h) / e;
      M.v[q + 1] += h * k;
      const sg = M.v[q + 4] >= 0 ? 1 : -1,
        n = norm([M.v[q + 3] - sg * gx * k * 1.5, M.v[q + 4], M.v[q + 5] - sg * gz * k * 1.5]);
      M.v[q + 3] = n[0];
      M.v[q + 4] = n[1];
      M.v[q + 5] = n[2];
    }
  }
  const a = add(handle.b, [0, 0, -0.01]),
    b = [cup[0], top + 0.002, cup[2] - r + 0.004];
  M.s(MAT.ladle, [0.6, 0.58, 0.55], { wear: 0.8 });
  ladleShaft(
    M,
    (u) => [
      a[0] + (b[0] - a[0]) * u,
      a[1] + (b[1] - a[1]) * u + 0.006 * Math.sin(u * Math.PI),
      a[2] + (b[2] - a[2]) * u,
    ],
    cup,
    cy,
    Rs,
    amax,
    0.0018,
  );
  along(
    M,
    add(handle.b, [0, 0, -0.015]),
    add(handle.b, [0, 0, 0.02]),
    [
      [0, 0],
      [handle.r * 1.02, 0],
      [handle.r * 1.03, 0.012],
      [0.008, 0.02],
      [0.0068, 0.03],
      [0, 0.03],
    ],
    24,
  );
  return M;
}
