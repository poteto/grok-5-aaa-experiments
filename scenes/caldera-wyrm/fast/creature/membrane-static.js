import { WING, WING2D } from '../../creature/rig.js';
import { mad, norm, lerp, ss, noise1 } from '../../creature/m.js';

export function computeFlankProbes(body) {
  const probe = (c, dir, fallback) => {
    if (!body) return mad(c, dir, fallback);
    let best = 0;
    const P = body.pos,
      cnt = body.count;
    const cx = c[0],
      cy = c[1],
      cz = c[2],
      dx = dir[0],
      dy = dir[1],
      dz = dir[2],
      lim = fallback * 1.8;
    for (let i = 0; i < cnt; i++) {
      const i3 = i * 3,
        x = P[i3] - cx,
        y = P[i3 + 1] - cy,
        z = P[i3 + 2] - cz;
      const a = x * dx + y * dy + z * dz;
      if (a < 0 || a > lim) continue;
      const px = x - dx * a,
        py = y - dy * a,
        pz = z - dz * a;
      if (px * px + py * py + pz * pz < 0.06 && a > best) best = a;
    }
    return mad(c, dir, (best > 0.1 ? best : fallback) * 0.9);
  };
  return { fl: probe([0, 0.45, 0.2], [1, 0, 0], 1.15), hp: probe([0.5, 0.2, 2.25], norm([1, 0.2, 0]), 1.0) };
}

function cumLen(pts) {
  const c = [0];
  for (let i = 1; i < pts.length; i++)
    c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const T = c[c.length - 1];
  return c.map((x) => x / T);
}
function edgeDir(a, b, c) {
  const ex = b[0] - a[0],
    ey = b[1] - a[1],
    l = Math.hypot(ex, ey);
  let n = [-ey / l, ex / l];
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if ((c[0] - m[0]) * n[0] + (c[1] - m[1]) * n[1] < 0) n = [-n[0], -n[1]];
  return n;
}
function rail2(r, x) {
  const c = r.cum;
  let i = 0;
  while (i < c.length - 2 && c[i + 1] < x) i++;
  const f = (x - c[i]) / Math.max(1e-6, c[i + 1] - c[i]),
    a = r.uvs[i],
    b = r.uvs[i + 1];
  return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
}
function bowAt(P, v) {
  const { at: m, depth } = P.bowAt;
  return depth * (v < m ? v / m : (1 - v) / (1 - m));
}
function eval2D(P, u, v, tears) {
  const a = rail2(P.L, v);
  if (P.kind === 2) {
    const p = P.L.uvs[0],
      q = P.L.uvs[P.L.uvs.length - 1],
      o = bowAt(P, v) * Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [lerp(a[0], lerp(p[0], q[0], v) + P.bow[0] * o, u), lerp(a[1], lerp(p[1], q[1], v) + P.bow[1] * o, u)];
  }
  const b = rail2(P.R, v),
    s = Math.pow(Math.sin(Math.PI * u), 0.85) * (P.sc - (tears ? 0.02 : 0)) * P.eL;
  if (P.kind === 0) return [lerp(a[0], b[0], u) + P.e2[0] * s * v * v, lerp(a[1], b[1], u) + P.e2[1] * s * v * v];
  const T = rail2(P.T, u),
    A0 = P.L.uvs[0],
    A1 = P.L.uvs[P.L.uvs.length - 1],
    B0 = P.R.uvs[0],
    B1 = P.R.uvs[P.R.uvs.length - 1];
  return [
    (1 - v) * T[0] +
      v * (lerp(A1[0], B1[0], u) + P.e2[0] * s) +
      (1 - u) * a[0] +
      u * b[0] -
      ((1 - u) * (1 - v) * A0[0] + u * (1 - v) * B0[0] + (1 - u) * v * A1[0] + u * v * B1[0]),
    (1 - v) * T[1] +
      v * (lerp(A1[1], B1[1], u) + P.e2[1] * s) +
      (1 - u) * a[1] +
      u * b[1] -
      ((1 - u) * (1 - v) * A0[1] + u * (1 - v) * B0[1] + (1 - u) * v * A1[1] + u * v * B1[1]),
  ];
}
function pleat(P, u, v) {
  const sd = P.pid * 5 + P.si * 31,
    su = Math.max(0, Math.sin(Math.PI * u));
  if (P.kind === 1) {
    const x = u * 3 + 0.25 * noise1(v * 2, sd) * su + 0.5 * v,
      w = Math.cos(2 * Math.PI * x);
    return [0.35 * w, 0.25, 0.35 * (0.9 - 0.3 * v)];
  }
  const e = su ** 1.2;
  return [e * (1 + 0.2 * noise1(v * 3, sd)), e * (0.25 + 0.3 * v), 0.7];
}

export function buildMembraneStatic(hasTears) {
  const D = WING2D,
    { S, E } = WING;
  const rail = (uvs) => ({ uvs, cum: cumLen(uvs) });
  const fingerUVs = (i) => {
    const uv = [D.W, ...D.F[i]],
      uvs = [];
    for (let j = 0; j < 3; j++)
      for (let q = 0; q < 4; q++) {
        const u = q / 4;
        uvs.push([lerp(uv[j][0], uv[j + 1][0], u), lerp(uv[j][1], uv[j + 1][1], u)]);
      }
    uvs.push(uv[3]);
    return rail(uvs);
  };
  const armUVs = [];
  for (let q = 0; q <= 4; q++) {
    const u = q / 4;
    armUVs.push([lerp(D.S[0], D.E[0], u), lerp(D.S[1], D.E[1], u)]);
  }
  for (let q = 1; q <= 6; q++) {
    const u = q / 6;
    armUVs.push([lerp(D.E[0], D.W[0], u), lerp(D.E[1], D.W[1], u)]);
  }
  const arm = rail(armUVs);
  const F4 = [0, 1, 2, 3].map(fingerUVs);
  const inner = rail([
    D.S,
    [lerp(D.S[0], D.flank[0], 0.5), -0.9],
    D.flank,
    D.hip,
    [lerp(D.hip[0], D.knee[0], 0.5), lerp(D.hip[1], D.knee[1], 0.5)],
    D.knee,
    D.ankle,
  ]);
  const proIn = rail([D.neckAttach, [lerp(S[0], E[0], 0.5), lerp(S[2], E[2], 0.5)], ...armUVs.slice(4)]);
  const bow = edgeDir(D.neckAttach, D.W, D.propatagium);
  const bowAtObj = (() => {
    const e = [D.W[0] - D.neckAttach[0], D.W[1] - D.neckAttach[1]],
      l2 = e[0] ** 2 + e[1] ** 2,
      q = [D.propatagium[0] - D.neckAttach[0], D.propatagium[1] - D.neckAttach[1]];
    return { at: (q[0] * e[0] + q[1] * e[1]) / l2, depth: Math.abs(q[0] * e[1] - q[1] * e[0]) / l2 };
  })();
  const panels = [];
  for (let si = 0; si < 2; si++) {
    for (let i = 0; i < 3; i++)
      panels.push({ si, kind: 0, nu: 22, nv: 26, L: F4[i], R: F4[i + 1], sc: D.scallop[i], ctr: D.W, pid: i });
    panels.push({
      si,
      kind: 1,
      nu: 30,
      nv: 26,
      L: inner,
      R: F4[3],
      T: arm,
      sc: D.scallop[3],
      ctr: [(D.E[0] + D.hip[0]) / 2, (D.E[1] + D.hip[1]) / 2],
      pid: 3,
    });
    panels.push({ si, kind: 2, nu: 6, nv: 16, L: proIn, pid: 4, bow, bowAt: bowAtObj });
  }
  let count = 0;
  const index = [];
  for (const P of panels) {
    P.base = count;
    P.n = (P.nu + 1) * (P.nv + 1);
    count += P.n;
    P.rest = new Float32Array(P.n * 2);
    if (P.kind < 2) {
      const a = P.L.uvs[P.L.uvs.length - 1],
        b = P.R.uvs[P.R.uvs.length - 1];
      P.e2 = edgeDir(a, b, P.ctr);
      P.eL = Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
  }
  const hems = [];
  for (let pi = 0; pi < panels.length; pi++) {
    const P = panels[pi];
    if (P.kind === 2) continue;
    const W1 = P.nu + 1,
      row = P.base + P.nv * W1;
    hems.push({ src: row, inn: row - W1, n: W1, base: count, pi });
    count += W1 * 3;
  }
  const uvA = new Float32Array(count * 8);
  const bx = WING2D.box;
  for (const P of panels) {
    let vi = P.base;
    for (let j = 0; j <= P.nv; j++)
      for (let i = 0; i <= P.nu; i++, vi++) {
        const u = i / P.nu,
          v = j / P.nv,
          q = eval2D(P, u, v, hasTears);
        uvA.set([(q[0] - bx[0]) / bx[2], (q[1] - bx[1]) / bx[3], P.si, u, v, P.pid, 0, 0], vi * 8);
        P.rest.set(q, (vi - P.base) * 2);
      }
    for (let j = 0; j < P.nv; j++)
      for (let i = 0; i < P.nu; i++) {
        const a = P.base + j * (P.nu + 1) + i,
          b = a + 1,
          c = a + P.nu + 1,
          d = c + 1;
        if (P.si) index.push(a, b, c, b, d, c);
        else index.push(a, c, b, b, c, d);
      }
    P.w0 = new Float32Array(P.nv + 1);
    for (let j = 0; j <= P.nv; j++) {
      const a = j * (P.nu + 1) * 2,
        b = a + P.nu * 2;
      P.w0[j] = Math.hypot(P.rest[a] - P.rest[b], P.rest[a + 1] - P.rest[b + 1]);
    }
    for (let j = 0; j <= P.nv; j++)
      for (let i = 0; i <= P.nu; i++) {
        const u = i / P.nu,
          w = P.w0[j],
          dmin = P.kind === 2 ? (1 - u) * w : Math.min(u, 1 - u) * w;
        uvA[(P.base + j * (P.nu + 1) + i) * 8 + 6] = P.kind === 1 ? Math.min(dmin, (j / P.nv) * 6) : dmin;
      }
  }
  for (const h of hems)
    for (let i = 0; i < h.n; i++) {
      for (let r = 0; r < 3; r++) uvA.set(uvA.subarray((h.inn + i) * 8, (h.inn + i) * 8 + 8), (h.base + i * 3 + r) * 8);
      for (let r = 0; r < 3; r++) uvA[(h.base + i * 3 + r) * 8 + 6] = -1;
    }
  const loc = (r, x) => {
    const c = r.cum;
    let i = 0;
    while (i < c.length - 2 && c[i + 1] < x) i++;
    return [i * 3, (x - c[i]) / Math.max(1e-6, c[i + 1] - c[i])];
  };
  const panelData = panels.map((P) => {
    const rl = [],
      rr = [],
      rt = [];
    for (let j = 0; j <= P.nv; j++) {
      rl.push(...loc(P.L, j / P.nv));
      if (P.R) rr.push(...loc(P.R, j / P.nv));
      else rr.push(bowAt(P, j / P.nv));
    }
    if (P.T) for (let i = 0; i <= P.nu; i++) rt.push(...loc(P.T, i / P.nu));
    const tab = new Float32Array(P.n * 6),
      pl = new Float32Array(P.n * 3),
      cr = new Float32Array(P.n),
      m2 = new Float32Array(P.n);
    for (let j = 0; j <= P.nv; j++)
      for (let i = 0; i <= P.nu; i++) {
        const u = i / P.nu,
          v = j / P.nv,
          su = Math.max(0, Math.sin(Math.PI * u)),
          sc = Math.pow(su, 0.85);
        const free =
          P.kind === 1
            ? Math.pow(su, 0.9) * Math.sin(Math.PI * 0.8 * Math.pow(v, 0.65))
            : P.kind === 0
              ? Math.pow(su, 0.8) * Math.sin(Math.PI * 0.65 * Math.pow(v, 0.7))
              : su * Math.sin(Math.PI * v) * 0.5;
        const edge = P.kind < 2 ? ss(0.55, 1.0, v) * su : 0;
        const ph =
          u * (P.kind === 1 ? 17 : 9) +
          2.2 * Math.sin(v * 4.3 + P.pid * 2 + P.si) +
          1.1 * Math.sin(v * 9 + u * 3) +
          v * 2;
        const hang =
          P.kind === 1
            ? free * 0.5 * (0.7 + 0.5 * Math.sin(v * 7 + u * 3 + P.si))
            : P.kind === 0
              ? Math.pow(su, 0.6) *
                ss(0.1, 0.6, v) *
                [0.1, 0.22, 0.38][P.pid] *
                (0.7 + 0.4 * Math.sin(v * 5 + P.pid * 2.1 + P.si * 2) + 0.4 * ss(0.6, 1, v))
              : 0;
        const q = j * (P.nu + 1) + i;
        pl.set(pleat(P, u, v), q * 3);
        const crv = noise1(
          u * (P.kind === 1 ? 7 : 3.5) + 0.8 * noise1(v * 2, P.pid + P.si * 9 + 40),
          P.pid * 3 + P.si + 50,
        );
        cr[q] = P.kind === 2 ? 0 : crv * Math.abs(crv) * 1.6 * free * (1.2 - 0.7 * v);
        m2[q] =
          P.kind === 2 ? 0 : su * Math.sin(2 * Math.PI * v * 0.85) * (P.kind === 1 ? Math.cos(Math.PI * (u - 0.5)) : 1);
        tab.set(
          [
            P.kind === 0 ? sc * v * v : sc,
            free,
            edge * Math.min(1, P.w0[j] / 2 + 0.3),
            (Math.sin(ph) * 0.75 + Math.sin(ph * 1.9 + 1) * 0.25) *
              free *
              (P.kind === 2 ? 0.3 : P.kind === 1 ? 0.3 : 1),
            hang,
            -v * 9 + u * 4 + P.pid * 1.7 + P.si,
          ],
          q * 6,
        );
      }
    return { base: P.base, n: P.n, e2: P.e2, eL: P.eL, rest: P.rest, w0: P.w0, rl, rr, rt, tab, pl, cr, m2 };
  });
  return { hasTears: !!hasTears, count, uvA, panelIndex: Uint32Array.from(index), hems, panelData };
}
