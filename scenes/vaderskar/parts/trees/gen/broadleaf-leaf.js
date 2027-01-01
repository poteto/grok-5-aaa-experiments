import {
  rng,
  hash,
  clamp,
  sat,
  mix,
  ss,
  vnoise,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  perp,
  rot,
  cone,
  ortho,
  lerp3,
} from './util.js';

export const UP = [0, 1, 0],
  DOWN = [0, -1, 0],
  TAU = 6.283185307,
  GOLD = 2.39996323;

export function blade(o) {
  const veins = o.veins || 7,
    vAng = o.vAng ?? 0.25,
    vCurve = o.vCurve ?? 0.3,
    seed = o.seed || 1;
  const teeth = o.teeth || 0,
    depth = o.depth || 0,
    dbl = o.dbl || 0,
    asym = o.asym || 0;
  const T = 256,
    tab = new Float32Array(T + 1);
  let mx = 0;
  for (let i = 0; i <= T; i++) {
    tab[i] = Math.max(0, o.prof(i / T));
    mx = Math.max(mx, tab[i]);
  }
  for (let i = 0; i <= T; i++) tab[i] = (tab[i] / mx) * 0.97;
  const prof = (v) => {
    const f = clamp(v, 0, 1) * T,
      i = Math.min(T - 1, f | 0);
    return tab[i] + (tab[i + 1] - tab[i]) * (f - i);
  };
  const v0 = o.v0 ?? 0.04,
    v1 = o.v1 ?? 0.9;
  const phase = (a, v, side) => {
    const off = vAng * (a * (1 - vCurve) + a * a * vCurve);
    return ((v - off - v0) / (v1 - v0)) * veins + (side > 0 ? 0.35 : 0);
  };
  const texel = (u, v) => {
    if (v <= 0 || v >= 1) return null;
    const bend = (o.bend || 0) * Math.sin(v * 3.1416);
    const uu = u - bend,
      side = uu < 0 ? -1 : 1,
      a = Math.abs(uu);
    let w = prof(v) * (1 + asym * side * (1 - v));
    if (w <= 0.002) return null;
    const ph = phase(a, v, side);
    if (teeth && v > (o.t0 ?? 0.08)) {
      const tp = teeth === veins ? ph : (v - a * 0.1) * teeth + (side > 0 ? 0.5 : 0);
      const f = tp - Math.floor(tp);
      const saw = f < 0.8 ? f / 0.8 : (1 - f) / 0.2;
      let cut = (1 - saw) * depth;
      if (dbl) {
        const g = f * dbl,
          gf = g - Math.floor(g);
        cut += (1 - (gf < 0.75 ? gf / 0.75 : (1 - gf) / 0.25)) * depth * 0.4;
      }
      w *= 1 - cut * ss(o.t0 ?? 0.08, (o.t0 ?? 0.08) + 0.1, v);
    }
    if (o.wave) w *= 1 - o.wave * (0.5 + 0.5 * Math.sin(v * 23 + side * 2 + seed));
    if (a > w) return null;
    if (o.notch && v > 0.7) {
      const lim = 1 - o.notch * Math.exp(-((a / (o.notchW || 0.25)) ** 2)) - (o.shoulder || 0) * a * a;
      if (v > lim) return null;
    }
    const rel = a / w;
    if (o.bites)
      for (const b of o.bites) {
        const dx = (uu - b[0]) * (o.aspect * 0.5),
          dy = v - b[1];
        if (dx * dx + dy * dy < b[2] * b[2]) return null;
      }
    const mw = mix(0.045, 0.012, v) * (o.rib || 1);
    const rib = 1 - ss(mw * 0.5, mw * 1.3, a);
    const f = ph - Math.floor(ph),
      dv = (Math.min(f, 1 - f) * (v1 - v0)) / veins;
    const inRange = ph > -0.3 && ph < veins + 0.3 ? 1 : 0;
    const lw = mix(0.011, 0.005, rel) * (o.vw || 1);
    const lat = inRange * (1 - ss(lw * 0.4, lw * 1.4, dv)) * (o.fade ? 1 - ss(0.6, 1, rel) * o.fade : 1);
    const q = vnoise(uu * 9 + 20, v * 16, seed),
      q2 = vnoise(uu * 22 + 5, v * 40, seed + 3);
    const tert = (1 - ss(0.0, 0.08, Math.abs(q - 0.5))) * 0.25;
    const vein = Math.max(rib, lat * 0.8, tert * (o.tert ?? 1));
    const bulge = Math.sin(f * 3.1416) * inRange;
    const h = sat(
      0.55 + (o.quilt ?? 0.2) * (bulge - 0.5) * 1.5 - lat * 0.25 - rib * 0.3 + (q2 - 0.5) * 0.12 - rel * rel * 0.1,
    );
    let tone =
      0.5 +
      (vnoise(uu * 3 + 9, v * 5, seed + 7) - 0.5) * (o.mottle ?? 0.18) +
      (q2 - 0.5) * 0.06 +
      vein * (o.veinTone ?? 0.12);
    tone += (o.edgeTone || 0) * ss(0.75, 1, rel);
    if (o.spots) tone += o.spots * ss(0.72, 0.8, vnoise(uu * 7, v * 12, seed + 11));
    return [h, vein, sat(tone)];
  };
  let c = 0;
  const M = 64;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) if (texel(((i + 0.5) / M) * 2 - 1, (j + 0.5) / M)) c++;
  return {
    name: o.name,
    kind: 'leaf',
    aspect: o.aspect,
    fill: +(c / (M * M)).toFixed(3),
    fold: o.fold ?? 0.12,
    curl: o.curl ?? -0.1,
    texel,
  };
}

export function fruit(name, color, aspect = 1) {
  return {
    name,
    kind: 'fruit',
    aspect,
    fill: 0.785,
    fold: 0,
    curl: 0,
    color,
    texel: (u, v) => {
      const y = v * 2 - 1,
        d = u * u + y * y;
      return d > 1 ? null : [Math.sqrt(1 - d), 0, 0.5];
    },
  };
}

export function twigPath(mb, p0, d0, L, n, r0, r1, steer) {
  const pts = [p0];
  let p = p0,
    d = norm(d0);
  const dl = L / n;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    d = norm(steer(t, d, p, i));
    const q = mad(p, d, dl);
    mb.twig(p, q, mix(r0, r1, (i - 1) / n), mix(r0, r1, t));
    pts.push(q);
    p = q;
  }
  return {
    pts,
    L,
    at(t) {
      const f = clamp(t, 0, 1) * n,
        i = Math.min(n - 1, Math.floor(f));
      return { p: lerp3(pts[i], pts[i + 1], f - i), d: norm(sub(pts[i + 1], pts[i])), r: mix(r0, r1, t) };
    },
  };
}

export const jit = (R, d, a) => norm([d[0] + R.g() * a, d[1] + R.g() * a, d[2] + R.g() * a]);

export function addLeaf(mb, shapes, si, p, dir, nrm, L, tone, pet = 0, petGeo = false, wj = 1) {
  const d = norm(dir);
  let b = p;
  if (pet > 0) {
    b = mad(p, d, pet);
    if (petGeo) mb.twig(p, b, 0.0008, 0.0006);
  }
  mb.leaf(b, mul(d, L), nrm, L * shapes[si].aspect * wj, si, sat(tone));
}

export function finishModule(mb, shapes, extra = {}) {
  let area = 0,
    cx = 0,
    cy = 0,
    cz = 0,
    n = 0,
    maxY = 0,
    rad = 0;
  const L = mb.L;
  for (let i = 0; i < L.length; i += 12) {
    const s = shapes[L[i + 10]],
      l = Math.hypot(L[i + 3], L[i + 4], L[i + 5]);
    const x = L[i] + L[i + 3] / 2,
      y = L[i + 1] + L[i + 4] / 2,
      z = L[i + 2] + L[i + 5] / 2;
    cx += x;
    cy += y;
    cz += z;
    n++;
    maxY = Math.max(maxY, y);
    rad = Math.max(rad, Math.hypot(x, z));
    if (s.kind === 'leaf') area += l * L[i + 9] * s.fill;
  }
  n = Math.max(n, 1);
  const c = [cx / n, cy / n, cz / n];
  let ext = 0;
  for (let i = 0; i < L.length; i += 12) ext += Math.hypot(L[i] - c[0], L[i + 1] - c[1], L[i + 2] - c[2]);
  const ts = tuftSplit(L, shapes);
  const pr = project(L, shapes, c);
  return mb.build({
    area,
    center: c,
    length: maxY,
    spread: rad,
    size: (ext / n) * 1.5,
    tufts: ts.n,
    fill3: ts.q,
    sil: pr.sil,
    ext: pr.ext,
    parts: ts.parts,
    ...extra,
  });
}

export const outlineFn = (m, a, c, p, q) => (v) =>
  v < m
    ? Math.pow(Math.max(0, 1 - Math.pow((m - v) / m, a)), c)
    : Math.pow(Math.max(0, 1 - Math.pow((v - m) / (1 - m), p)), q);

const roleCache = new WeakMap();
export function rolesOf(kit) {
  let r = roleCache.get(kit.modules);
  if (!r) {
    r = {};
    let s = 0,
      t = 0;
    kit.modules.forEach((m, i) => {
      (r[m.role || 'any'] ||= []).push(i);
      s += m.area;
      t += m.tufts || 4;
    });
    r.avg = s / kit.modules.length;
    r.tufts = t / kit.modules.length;
    roleCache.set(kit.modules, r);
  }
  return r;
}

export function inclined(hd, up, incl, rise = -1, twist = 0) {
  let h = mad(hd, up, -dot(hd, up));
  h = len(h) < 1e-4 ? perp(up) : norm(h);
  const ci = Math.cos(incl),
    si = Math.sin(incl) * rise;
  const d = norm(add(mul(h, ci), mul(up, si)));
  let n = norm(add(mul(up, ci), mul(h, -si)));
  if (twist) n = rot(n, d, twist);
  return { d, n };
}

export function tuftSplit(L, shapes, target = 0.34, maxT = 4) {
  const n = L.length / 12;
  if (!n) return { n: 0, q: 0, parts: [] };
  const C = new Float32Array(n * 3),
    A = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 12;
    for (let k = 0; k < 3; k++) C[i * 3 + k] = L[o + k] + L[o + 3 + k] * 0.5;
    A[i] = Math.hypot(L[o + 3], L[o + 4], L[o + 5]) * L[o + 9] * shapes[L[o + 10]].fill;
  }
  const groups = [Array.from({ length: n }, (_, i) => i)];
  while (groups.length < maxT) {
    let bi = -1,
      bs = target,
      ax = 0;
    groups.forEach((g, gi) => {
      if (g.length <= 8) return;
      for (let k = 0; k < 3; k++) {
        let lo = 1e9,
          hi = -1e9;
        for (const i of g) {
          const v = C[i * 3 + k];
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        if (hi - lo > bs) {
          bs = hi - lo;
          bi = gi;
          ax = k;
        }
      }
    });
    if (bi < 0) break;
    const g = groups[bi].sort((a, b) => C[a * 3 + ax] - C[b * 3 + ax]),
      h = g.length >> 1;
    groups.splice(bi, 1, g.slice(0, h), g.slice(h));
  }
  let q = 0;
  const parts = [];
  for (const g of groups) {
    let w = 0,
      cx = 0,
      cy = 0,
      cz = 0;
    for (const i of g) {
      w += A[i];
      cx += C[i * 3] * A[i];
      cy += C[i * 3 + 1] * A[i];
      cz += C[i * 3 + 2] * A[i];
    }
    cx /= w;
    cy /= w;
    cz /= w;
    const ds = g
      .map((i) => {
        const o = i * 12,
          x = L[o] - cx,
          y = L[o + 1] - cy,
          z = L[o + 2] - cz;
        return Math.max(Math.hypot(x, y, z), Math.hypot(x + L[o + 3], y + L[o + 4], z + L[o + 5]));
      })
      .sort((a, b) => a - b);
    const r = ds[Math.floor(ds.length * 0.97)] * 1.05;
    q += w / (4 * r * r);
    const N = 20,
      ca = ((2 * r) / N) ** 2,
      gr = new Float32Array(N * N);
    let sil = 0;
    for (const [dx, dy, dz] of TV) {
      gr.fill(0);
      const rl = Math.hypot(dx, dz),
        ux = -dz / rl,
        uz = dx / rl,
        vx = dy * uz,
        vy = dz * ux - dx * uz,
        vz = -dy * ux;
      for (const i of g) {
        const o = i * 12,
          ax = L[o + 3],
          ay = L[o + 4],
          az = L[o + 5],
          nx = L[o + 6],
          ny = L[o + 7],
          nz = L[o + 8];
        const a = (A[i] * Math.max(0.12, Math.abs(nx * dx + ny * dy + nz * dz))) / 6 / ca;
        const f = (L[o + 9] * 0.24) / Math.hypot(ax, ay, az),
          sx = (ay * nz - az * ny) * f,
          sy = (az * nx - ax * nz) * f,
          sz = (ax * ny - ay * nx) * f;
        const x = L[o] - cx,
          y = L[o + 1] - cy,
          z = L[o + 2] - cz,
          k = N / (2 * r);
        const bu = (x * ux + z * uz) * k + N / 2,
          bv = (x * vx + y * vy + z * vz) * k + N / 2;
        const au = (ax * ux + az * uz) * k,
          av = (ax * vx + ay * vy + az * vz) * k,
          su = (sx * ux + sz * uz) * k,
          sv = (sx * vx + sy * vy + sz * vz) * k;
        for (let s = 0; s < 6; s++) {
          const t = 0.22 + (s >> 1) * 0.28,
            sg = s & 1 ? 1 : -1;
          const px = Math.floor(bu + au * t + su * sg),
            py = Math.floor(bv + av * t + sv * sg);
          if (px >= 0 && py >= 0 && px < N && py < N) gr[py * N + px] += a;
        }
      }
      for (let i = 0; i < N * N; i++) sil += 1 - Math.exp(-gr[i]);
    }
    sil *= ca / TV.length;
    parts.push({ c: [cx, cy, cz], r: r / 1.05, sil, area: w });
  }
  return { n: groups.length, q: q / groups.length, parts };
}

function project(L, shapes, c) {
  const n = L.length / 12;
  if (!n) return { sil: [0, 0, 0], ext: [0.1, 0.1, 0.1] };
  const v = [0, 0, 0];
  let w = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 12,
      a = Math.hypot(L[o + 3], L[o + 4], L[o + 5]) * L[o + 9] * shapes[L[o + 10]].fill;
    w += a;
    for (let k = 0; k < 3; k++) {
      const d = L[o + k] + L[o + 3 + k] * 0.5 - c[k];
      v[k] += a * d * d;
    }
  }
  const ext = v.map((x) => Math.max(0.05, Math.sqrt(x / w) * 2.1 + 0.02));
  const N = 28,
    sil = [];
  for (let k = 0; k < 3; k++) {
    const i1 = (k + 1) % 3,
      i2 = (k + 2) % 3,
      e1 = ext[i1] * 1.5,
      e2 = ext[i2] * 1.5,
      g = new Float32Array(N * N);
    const ca = ((2 * e1) / N) * ((2 * e2) / N),
      s1 = N / (2 * e1),
      s2 = N / (2 * e2);
    for (let i = 0; i < n; i++) {
      const o = i * 12,
        s = shapes[L[o + 10]];
      if (s.kind !== 'leaf') continue;
      const ax = L[o + 3],
        ay = L[o + 4],
        az = L[o + 5],
        l = Math.hypot(ax, ay, az),
        wd = L[o + 9];
      const a = (l * wd * s.fill * Math.max(0.1, Math.abs(L[o + 6 + k]))) / 6 / ca;
      const nx = L[o + 6],
        ny = L[o + 7],
        nz = L[o + 8],
        f = (wd * 0.25) / l;
      const sd = [(ay * nz - az * ny) * f, (az * nx - ax * nz) * f, (ax * ny - ay * nx) * f];
      const b1 = L[o + i1] - c[i1] + e1,
        b2 = L[o + i2] - c[i2] + e2,
        d1 = L[o + 3 + i1],
        d2 = L[o + 3 + i2],
        w1 = sd[i1],
        w2 = sd[i2];
      for (let q = 0; q < 6; q++) {
        const t = 0.25 + (q >> 1) * 0.25,
          sg = q & 1 ? 1 : -1;
        const x = ((b1 + d1 * t + w1 * sg) * s1) | 0,
          y = ((b2 + d2 * t + w2 * sg) * s2) | 0;
        if (x >= 0 && y >= 0 && x < N && y < N) g[y * N + x] += a;
      }
    }
    let s = 0;
    for (let i = 0; i < N * N; i++) s += 1 - Math.exp(-g[i]);
    sil.push(s * ca * 1.08);
  }
  return { sil, ext };
}
const TV = [
  [0.8, 0.4, 0.447],
  [-0.447, -0.4, 0.8],
  [0.3, 0.9, -0.316],
  [-0.9, 0.1, -0.424],
].map(norm);
