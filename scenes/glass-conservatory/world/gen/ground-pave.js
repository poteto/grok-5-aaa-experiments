import { L, pathPoints, pathSD, poolSD, traffic, moisture } from '../layout.js';
import { Mesh, makeRng } from './kit.js';
import { pits } from './ground-dress.js';
import { prep, clamp, mix, ss, fbm, noise, shade } from './ground-util.js';
export class Cover {
  constructor(c = 0.025) {
    this.x0 = -6;
    this.z0 = L.wz0 - 1;
    this.c = c;
    this.nx = Math.round(10.5 / c);
    this.nz = Math.round((10.5 - L.wz0) / c);
    this.a = new Float32Array(this.nx * this.nz).fill(-9);
  }
  fill(P, y) {
    let zmin = 1e9,
      zmax = -1e9;
    for (const p of P) {
      zmin = Math.min(zmin, p[1]);
      zmax = Math.max(zmax, p[1]);
    }
    const j0 = Math.max(0, Math.floor((zmin - this.z0) / this.c)),
      j1 = Math.min(this.nz - 1, Math.ceil((zmax - this.z0) / this.c)),
      xs = [];
    for (let j = j0; j <= j1; j++) {
      const z = this.z0 + (j + 0.5) * this.c;
      xs.length = 0;
      for (let i = 0, k = P.length - 1; i < P.length; k = i++) {
        const a = P[i],
          b = P[k];
        if (a[1] > z !== b[1] > z) xs.push(a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.floor((xs[k] - this.x0) / this.c)),
          i1 = Math.min(this.nx - 1, Math.floor((xs[k + 1] - this.x0) / this.c));
        for (let i = i0; i <= i1; i++) this.a[j * this.nx + i] = y;
      }
    }
  }
  at(x, z) {
    const i = Math.floor((x - this.x0) / this.c),
      j = Math.floor((z - this.z0) / this.c);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -9 : this.a[j * this.nx + i];
  }
  near(x, z, r) {
    let best = 9;
    const n = 8;
    for (let k = -1; k < n; k++) {
      const a = k * 0.7854,
        v = k < 0 ? this.at(x, z) : this.at(x + Math.cos(a) * r, z + Math.sin(a) * r);
      if (v > -8 && v < best) best = v;
    }
    return best === 9 ? -9 : best;
  }
}
function makeFrame() {
  const P = pathPoints,
    acc = [0];
  for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const len = acc[acc.length - 1],
    N = 1200,
    st = len / N,
    cx = new Float64Array(N + 1),
    cz = new Float64Array(N + 1);
  let k = 0;
  for (let i = 0; i <= N; i++) {
    const t = i * st;
    while (k < P.length - 2 && acc[k + 1] < t) k++;
    const f = (t - acc[k]) / (acc[k + 1] - acc[k]);
    cx[i] = mix(P[k][0], P[k + 1][0], f);
    cz[i] = mix(P[k][1], P[k + 1][1], f);
  }
  const ang = new Float64Array(N + 1),
    W = 34;
  for (let i = 0; i <= N; i++) {
    const a = Math.max(0, i - W),
      b = Math.min(N, i + W);
    ang[i] = Math.atan2(cz[b] - cz[a], cx[b] - cx[a]);
  }
  for (let i = 1; i <= N; i++) {
    while (ang[i] - ang[i - 1] > Math.PI) ang[i] -= 2 * Math.PI;
    while (ang[i] - ang[i - 1] < -Math.PI) ang[i] += 2 * Math.PI;
  }
  const F = {
    len,
    N,
    st,
    get(t) {
      const f = clamp(t / st, 0, N - 1e-6),
        i = Math.floor(f),
        w = f - i;
      return [mix(cx[i], cx[i + 1], w), mix(cz[i], cz[i + 1], w), mix(ang[i], ang[i + 1], w)];
    },
    at(t, u) {
      const [x, z, a] = F.get(t),
        ex = t - clamp(t, 0, len);
      const tx = Math.cos(a),
        tz = Math.sin(a);
      return [x + tx * ex - tz * u, z + tz * ex + tx * u];
    },
  };
  return F;
}
function slab(m, S, o) {
  const na = o.na,
    nb = o.nb,
    W = na + 1;
  const top = new Float64Array(W * (nb + 1) * 3);
  for (let j = 0; j <= nb; j++)
    for (let i = 0; i <= na; i++) {
      const p = S(i / na, j / nb),
        q = (j * W + i) * 3;
      top[q] = p[0];
      top[q + 2] = p[1];
    }
  const loop = [];
  for (let i = 0; i < na; i++) loop.push(i);
  for (let j = 0; j < nb; j++) loop.push(j * W + na);
  for (let i = na; i > 0; i--) loop.push(nb * W + i);
  for (let j = nb; j > 0; j--) loop.push(j * W);
  const n = loop.length;
  let area = 0;
  for (let k = 0; k < n; k++) {
    const a = loop[k] * 3,
      b = loop[(k + 1) % n] * 3;
    area += top[a] * top[b + 2] - top[b] * top[a + 2];
  }
  const sg = area > 0 ? 1 : -1;
  const nxz = new Float64Array(n * 2);
  const outward = () => {
    for (let k = 0; k < n; k++) {
      const a = loop[(k + n - 1) % n] * 3,
        b = loop[k] * 3,
        c = loop[(k + 1) % n] * 3;
      let e1x = top[b] - top[a],
        e1z = top[b + 2] - top[a + 2],
        e2x = top[c] - top[b],
        e2z = top[c + 2] - top[b + 2];
      const l1 = Math.hypot(e1x, e1z) || 1,
        l2 = Math.hypot(e2x, e2z) || 1;
      e1x /= l1;
      e1z /= l1;
      e2x /= l2;
      e2z /= l2;
      let nx = (e1z + e2z) * sg,
        nz = -(e1x + e2x) * sg;
      const l = Math.hypot(nx, nz) || 1;
      nxz[k * 2] = nx / l;
      nxz[k * 2 + 1] = nz / l;
    }
  };
  outward();
  const raw = [];
  for (let k = 0; k < n; k++) raw.push([top[loop[k] * 3], top[loop[k] * 3 + 2]]);
  const bite = new Float64Array(n);
  const disp = new Float64Array(W * (nb + 1) * 2);
  let per = 0;
  const ps = [0];
  for (let k = 0; k < n; k++) {
    const a = raw[k],
      b = raw[(k + 1) % n];
    per += Math.hypot(b[0] - a[0], b[1] - a[1]);
    ps.push(per);
  }
  for (let k = 0; k < n; k++) {
    let dpt = 0;
    if (o.chips)
      for (const c of o.chips) {
        let dd = Math.abs(ps[k] - c[0] * per);
        dd = Math.min(dd, per - dd);
        const r = 1 - dd / c[1];
        if (r > 0) dpt = Math.max(dpt, c[2] * Math.pow(r, 0.8));
      }
    if (o.rough) dpt += o.rough * noise(raw[k][0] * 9 + 3.1, raw[k][1] * 9, 77);
    bite[k] = dpt;
  }
  {
    const qb = nb * W * 3,
      lim =
        o.lim ??
        0.8 *
          Math.min(
            Math.hypot(top[na * 3] - top[0], top[na * 3 + 2] - top[2]) / na,
            Math.hypot(top[qb] - top[0], top[qb + 2] - top[2]) / nb,
          ) +
          0.006;
    for (let k = 0; k < n; k++) bite[k] = Math.min(bite[k], lim);
  }
  for (let k = 0; k < n; k++) {
    const dpt = bite[k];
    if (dpt <= 0) continue;
    const g = loop[k],
      gi = g % W,
      gj = (g / W) | 0;
    const R = Math.min(o.lim ? 4 : 2, (Math.min(na, nb) - 1) >> 1);
    for (let j = Math.max(0, gj - R); j <= Math.min(nb, gj + R); j++)
      for (let i = Math.max(0, gi - R); i <= Math.min(na, gi + R); i++) {
        const border = i === 0 || j === 0 || i === na || j === nb,
          q = j * W + i;
        if (border) {
          if (q === g) {
            disp[q * 2] = -nxz[k * 2] * dpt;
            disp[q * 2 + 1] = -nxz[k * 2 + 1] * dpt;
          }
          continue;
        }
        const w = o.lim
            ? Math.max(0, 1 - (Math.abs(i - gi) + Math.abs(j - gj)) / (R + 1))
            : 1 / (1 + 1.5 * (Math.abs(i - gi) + Math.abs(j - gj))),
          mag = dpt * w * 0.8;
        if (mag > Math.hypot(disp[q * 2], disp[q * 2 + 1])) {
          disp[q * 2] = -nxz[k * 2] * mag;
          disp[q * 2 + 1] = -nxz[k * 2 + 1] * mag;
        }
      }
  }
  const cham = o.cham ?? 0.007;
  for (let k = 0; k < n; k++) {
    const g = loop[k],
      gi = g % W,
      gj = (g / W) | 0,
      c = (gi === 0 || gi === na) && (gj === 0 || gj === nb) ? 1.41 : 1,
      ch = cham * (o.chamVar ? o.chamVar(raw[k][0], raw[k][1]) : 1);
    disp[g * 2] -= nxz[k * 2] * ch * c;
    disp[g * 2 + 1] -= nxz[k * 2 + 1] * ch * c;
  }
  const b0 = m.n,
    i0 = m.ni,
    uv = o.uv || [1, 0, 0, 0];
  const U = (x, z) => x * uv[0] + z * uv[1] + uv[2],
    V = (x, z) => -x * uv[1] + z * uv[0] + uv[3];
  const la = Math.hypot(top[na * 3] - top[0], top[na * 3 + 2] - top[2]),
    q2 = nb * W * 3,
    lb = Math.hypot(top[q2] - top[0], top[q2 + 2] - top[2]);
  for (let j = 0; j <= nb; j++)
    for (let i = 0; i <= na; i++) {
      const g = j * W + i,
        q = g * 3;
      top[q] += disp[g * 2];
      top[q + 2] += disp[g * 2 + 1];
      const a = i / na,
        b = j / nb,
        e = Math.min(Math.min(a, 1 - a) * la, Math.min(b, 1 - b) * lb);
      top[q + 1] = o.h(top[q], top[q + 2], a, b, e);
      o.paint(m, top[q], top[q + 1], top[q + 2], e, 0);
      m.v(top[q], top[q + 1], top[q + 2], 0, 1, 0, U(top[q], top[q + 2]), V(top[q], top[q + 2]));
    }
  const fl = sg > 0;
  for (let j = 0; j < nb; j++)
    for (let i = 0; i < na; i++) {
      const a = b0 + j * W + i,
        b = a + 1,
        c = a + W + 1,
        d = a + W;
      if ((i + j) & 1) {
        if (fl) {
          m.tri(a, c, b);
          m.tri(a, d, c);
        } else {
          m.tri(a, b, c);
          m.tri(a, c, d);
        }
      } else {
        if (fl) {
          m.tri(a, d, b);
          m.tri(b, d, c);
        } else {
          m.tri(a, b, d);
          m.tri(b, c, d);
        }
      }
    }
  m.smooth(b0, i0);
  const rings = o.rings;
  let prev = loop.map((g) => b0 + g);
  for (let r = 0; r < rings.length; r++) {
    const [fo, drop, up] = rings[r],
      cur = [];
    for (let k = 0; k <= n; k++) {
      const kk = k % n,
        q = loop[kk] * 3,
        ch = cham * (o.chamVar ? o.chamVar(raw[kk][0], raw[kk][1]) : 1);
      const gi = loop[kk] % W,
        gj = (loop[kk] / W) | 0,
        c = (gi === 0 || gi === na) && (gj === 0 || gj === nb) ? 1.3 : 1;
      const off = fo * ch * c;
      const nx = nxz[kk * 2],
        nz = nxz[kk * 2 + 1],
        x = top[q] + nx * off,
        z = top[q + 2] + nz * off;
      const y = typeof drop === 'number' ? top[q + 1] - drop : drop(top[q + 1], ch);
      o.paint(m, x, y, z, 0, r + 1);
      const hn = Math.sqrt(Math.max(0, 1 - Math.abs(up) * Math.abs(up)));
      cur.push(m.v(x, y, z, nx * hn, up, nz * hn, ps[k] + uv[2], -Math.abs(top[q + 1] - y) + uv[3]));
    }
    for (let k = 0; k < n; k++) {
      const a = prev[k],
        bb = prev[r ? k + 1 : (k + 1) % n];
      if (fl) m.quad(a, bb, cur[k + 1], cur[k]);
      else m.quad(a, cur[k], cur[k + 1], bb);
    }
    prev = cur;
  }
  const D = m.d;
  for (let k = 0; k < n; k++) {
    const q = (b0 + loop[k]) * 20 + 3;
    D[q] += nxz[k * 2] * 0.35;
    D[q + 2] += nxz[k * 2 + 1] * 0.35;
    const l = Math.hypot(D[q], D[q + 1], D[q + 2]);
    D[q] /= l;
    D[q + 1] /= l;
    D[q + 2] /= l;
  }
  return loop.map((g, k) => [raw[k][0] - nxz[k * 2] * bite[k], raw[k][1] - nxz[k * 2 + 1] * bite[k]]);
}
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function inset(poly, g) {
  return poly.map((p, i) => {
    const a = poly[(i + 3) % 4],
      b = poly[(i + 1) % 4];
    const la = dist2(p, a) || 1,
      lb = dist2(p, b) || 1;
    return [p[0] + ((a[0] - p[0]) / la + (b[0] - p[0]) / lb) * g, p[1] + ((a[1] - p[1]) / la + (b[1] - p[1]) / lb) * g];
  });
}
const YORK = [
  [0.215, 0.195, 0.16],
  [0.235, 0.208, 0.165],
  [0.19, 0.182, 0.165],
  [0.205, 0.18, 0.145],
  [0.225, 0.212, 0.185],
  [0.18, 0.175, 0.165],
];
export function buildPaving(parts, rng) {
  const F = makeFrame(),
    m = parts.get('pave'),
    st = parts.get('stone'),
    cover = new Cover();
  const stats = { flags: 0, cracked: 0 };
  const tAtZ = (z) => {
    for (let t = 0; t < F.len; t += 0.01) if (F.get(t)[1] < z) return t;
    return F.len;
  };
  const tSouth = tAtZ(L.z1),
    tA0 = tAtZ(L.z0),
    tA1 = tAtZ(L.wz1);
  const line = (t) => {
    const [x, z, a] = F.get(t);
    return { t, c: [x, z], s: [-Math.sin(a), Math.cos(a)] };
  };
  const LP = (l, u) => [l.c[0] + l.s[0] * u, l.c[1] + l.s[1] * u];
  const flat = (x, z, t) => ({ t, c: [x, z], s: [1, 0] });
  const edgeU = (l, side) => {
    for (let u = 0.2; u < 1.9; u += 0.01) {
      const p = LP(l, u * side);
      if (pathSD(p[0], p[1]) > 0) return u;
    }
    return 1.9;
  };
  const southL = flat(F.get(tSouth)[0], L.z1 + 0.02, tSouth),
    a0L = flat(L.archX, L.z0 + 0.12, tA0 - 0.12),
    a1L = flat(L.archX, L.wz1 - 0.1, tA1 + 0.1);
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const section = (A, B) => {
    const span = B.t - A.t,
      ds = [];
    let acc = 0;
    while (acc < span) {
      const r = rng();
      const d = r < 0.16 ? rng.range(0.27, 0.33) : r < 0.8 ? rng.range(0.37, 0.52) : rng.range(0.56, 0.7);
      ds.push(d);
      acc += d;
    }
    if (acc - span > ds[ds.length - 1] / 2) acc -= ds.pop();
    const sc = span / acc,
      ls = [A];
    let t = A.t;
    for (let i = 0; i < ds.length - 1; i++) {
      t += ds[i] * sc;
      ls.push(line(t));
    }
    ls.push(B);
    const n = ls.length,
      a0 = ls.map((l) => Math.atan2(l.s[1], l.s[0]));
    let a = a0.map((v, i) => (i && i < n - 1 ? v + rng.range(-0.04, 0.04) : v));
    for (let it = 0; it < 200; it++) {
      const b = a.slice();
      for (let i = 1; i < n - 1; i++) {
        const w0 = 1 / Math.max(0.2, ls[i].t - ls[i - 1].t),
          w1 = 1 / Math.max(0.2, ls[i + 1].t - ls[i].t);
        const d0 = wrapA(a[i - 1] - a[i]),
          d1 = wrapA(a[i + 1] - a[i]);
        b[i] = a[i] + (0.6 * (d0 * w0 + d1 * w1)) / (w0 + w1) + 0.01 * wrapA(a0[i] - a[i]);
      }
      a = b;
    }
    for (let i = 1; i < n - 1; i++) {
      const k = a[i] + rng.range(-0.025, 0.025);
      ls[i] = { t: ls[i].t, c: ls[i].c, s: [Math.cos(k), Math.sin(k)] };
    }
    return ls;
  };
  const secs = [section(southL, a0L), section(a1L, line(F.len + 0.55))];
  const main = secs[0];
  let cS = -1,
    cN = -1;
  for (let i = 0; i < main.length; i++) {
    const p = LP(main[i], -edgeU(main[i], -1));
    if (main[i].c[0] > 1.5 && poolSD(p[0], p[1]) < 0.6 && p[1] < 1.25 && p[1] > -1.5) {
      if (cS < 0) cS = i;
      cN = i;
    }
  }
  while (cN - cS < 3) {
    cS--;
    cN++;
  }
  const backPt = (i) => {
    const l = main[i];
    let u = edgeU(l, -1) - 0.08;
    while (u > 0.3) {
      const p = LP(l, -u);
      if (poolSD(p[0], p[1]) > 0.38) break;
      u -= 0.01;
    }
    return LP(l, -u);
  };
  const bS = backPt(cS),
    bN = backPt(cN),
    edgeAt = (v) => {
      const f = v * (cN - cS),
        i = Math.min(cN - cS - 1, Math.floor(f));
      return lerp2(backPt(cS + i), backPt(cS + i + 1), f - i);
    };
  const J = [0, 0.36, 0.69, 1],
    back = [bS, edgeAt(J[1]), edgeAt(J[2]), bN];
  const crossU = (l) => {
    for (let k = 0; k < 3; k++) {
      const p = back[k],
        q = back[k + 1],
        ex = q[0] - p[0],
        ez = q[1] - p[1],
        den = l.s[0] * ez - l.s[1] * ex;
      const wx = p[0] - l.c[0],
        wz = p[1] - l.c[1],
        u = (wx * ez - wz * ex) / den,
        v = (wx * l.s[1] - wz * l.s[0]) / den;
      if (v > -0.03 && v < 1.03) return u;
    }
    return -1;
  };
  const frontPt = (p) => {
    let dx = -1,
      dz = (p[1] + 0.2) * 0.4;
    const l = Math.hypot(dx, dz);
    dx /= l;
    dz /= l;
    let d = 0.3;
    while (d < 0.46) {
      if (poolSD(p[0] + dx * d, p[1] + dz * d) < 0.0) break;
      d += 0.01;
    }
    return [p[0] + dx * d, p[1] + dz * d];
  };
  const front = back.map(frontPt);
  front[0] = lerp2(front[0], front[1], 0.12);
  front[3] = lerp2(front[3], front[2], 0.12);
  front[0][0] += 0.04;
  front[3][0] += 0.04;
  const flagsList = [],
    old = [],
    later = [];
  secs.forEach((lines, si) => {
    let prev = [];
    for (let i = 0; i < lines.length - 1; i++) {
      const A = lines[i],
        B = lines[i + 1],
        tm = (A.t + B.t) / 2,
        M = { t: tm, c: lerp2(A.c, B.c, 0.5), s: lerp2(A.s, B.s, 0.5) };
      const dep = B.t - A.t,
        eA = [edgeU(A, -1), edgeU(B, -1)],
        eB = [edgeU(A, 1), edgeU(B, 1)];
      const ends = (e, sg) => {
        const mid = (e[0] + e[1]) / 2 + clamp(rng.gauss() * 0.045, -0.08, 0.06),
          k = rng() < 0.6 ? 0 : clamp((e[1] - e[0]) / 2, -0.1, 0.1) * 0.8;
        return [sg * (mid - k), sg * (mid + k)];
      };
      let [loA, loB] = ends(eA, -1),
        [hiA, hiB] = ends(eB, 1);
      const butt = si === 0 && i >= cS && i < cN;
      if (butt) {
        loA = crossU(A);
        loB = crossU(B);
      }
      if (tm > F.len) {
        const k = Math.sqrt(Math.max(0.12, 0.62 * 0.62 - (tm - F.len) ** 2));
        loA = loB = -k * rng.range(0.9, 1.1);
        hiA = hiB = k * rng.range(0.9, 1.1);
      }
      const lo = (loA + loB) / 2,
        hi = (hiA + hiB) / 2,
        width = hi - lo,
        relay = si === 0 && (i < cN || B.c[1] > -5.2);
      if (relay && !butt) (i < cS ? old : later).push({ A, B, loA, loB, hiA, hiB });
      let target = clamp(Math.round(width / ((dep > 0.54 ? 0.85 : 0.7) * rng.range(0.8, 1.25))), 1, 5);
      let joints = [];
      for (let tries = 0; tries < 14; tries++) {
        joints = [];
        const wts = [];
        let sum = 0;
        for (let k = 0; k < target; k++) {
          const w = rng.range(0.55, 1.6);
          wts.push(w);
          sum += w;
        }
        let u = lo,
          minW = 9;
        for (let k = 0; k < target; k++) {
          const w = (width * wts[k]) / sum;
          minW = Math.min(minW, w);
          u += w;
          if (k < target - 1) joints.push(u);
        }
        if (minW < 0.26 && target > 1) {
          target--;
          continue;
        }
        if (joints.every((j) => prev.every((p) => Math.abs(p - j) > 0.12))) break;
        if (tries === 7 || tries === 11) {
          if (target === 1 && width > 0.9) target = 2;
          else if (width / (target + 1) > 0.36 && tries === 7) target++;
        }
      }
      prev = joints;
      const sk = joints.map(() => rng.range(-0.012, 0.012)),
        UA = [loA, ...joints, hiA],
        UB = [loB, ...joints.map((j, k) => j + sk[k]), hiB];
      for (let k = 0; k < UA.length - 1; k++) {
        const q = [LP(A, UA[k]), LP(A, UA[k + 1]), LP(B, UB[k + 1]), LP(B, UB[k])],
          len = UA[k + 1] - UA[k],
          f = { q, t: tm, relay };
        if (dep > 0.5 && len > 0.55 && len < 1.0 && rng() < 0.45 && !(butt && k === 0)) {
          const s = rng.range(0.42, 0.58),
            p0 = lerp2(q[0], q[3], s),
            p1 = lerp2(q[1], q[2], s);
          flagsList.push({ q: [q[0], q[1], p1, p0], t: tm, relay }, { q: [p0, p1, q[2], q[3]], t: tm, relay });
        } else {
          if (butt && k === 0) {
            for (let c = 1; c < 3; c++) {
              const fr = (back[c][1] - q[0][1]) / (q[3][1] - q[0][1]);
              if (fr > 0.02 && fr < 0.98) f.kink = [fr, back[c][0] - mix(q[0][0], q[3][0], fr)];
            }
          }
          flagsList.push(f);
        }
      }
    }
  });
  {
    const zs = [a0L.c[1], -9.24, a1L.c[1]],
      hw = L.archHW - 0.07;
    for (let i = 0; i < 2; i++) {
      const x0 = L.archX - hw,
        x1 = L.archX + hw,
        jx = L.archX + (i ? 0.35 : -0.3),
        za = zs[i],
        zb = zs[i + 1];
      flagsList.push(
        {
          q: [
            [x0, za],
            [jx, za],
            [jx, zb],
            [x0, zb],
          ],
          t: tA0,
          step: 1,
        },
        {
          q: [
            [jx, za],
            [x1, za],
            [x1, zb],
            [jx, zb],
          ],
          t: tA0,
          step: 1,
        },
      );
    }
  }
  const pickNear = (t, u) => {
    const p = F.at(t, u);
    let best = null,
      bd = 1e9;
    for (const f of flagsList) {
      if (f.kind || f.step || f.kink) continue;
      if (dist2(f.q[0], f.q[1]) < 0.45 || Math.min(dist2(f.q[0], f.q[3]), dist2(f.q[1], f.q[2])) < 0.32) continue;
      const d = dist2(lerp2(f.q[0], f.q[2], 0.5), p);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    return best;
  };
  const features = [
    [2.8, 'new', 0.1],
    [11.6, 'new2', 0.3],
    [1.9, 'crack', -0.1],
    [4.6, 'corner', 0.2],
    [7.4, 'crack', -0.2],
    [10.2, 'corner', 0.4],
    [13.6, 'crack', 0],
    [17.2, 'corner', 0.1],
    [25, 'crack', 0],
    [3.7, 'sink', -0.2],
    [9.6, 'sink', -0.7],
    [15.2, 'sink', 0.1],
    [12.6, 'sink', 0.3],
    [27, 'sink', 0],
  ];
  for (const [t, k, u] of features) {
    const f = pickNear(t, u);
    if (f) f.kind = k;
  }
  const scratch = prep(new Mesh(16384)),
    relaid = new Cover(),
    kept = {
      fill: (P, y) => {
        cover.fill(P, y);
        relaid.fill(P, y);
      },
    };
  for (const f of flagsList) {
    emitFlag(f.relay ? scratch : m, f, rng, f.relay ? cover : kept, stats);
    scratch.n = scratch.ni = 0;
    if (f.relay) {
      stats.flags--;
      if (f.kind === 'crack' || f.kind === 'corner') stats.cracked--;
    }
  }
  const r2 = makeRng(5521),
    fresh = relayCourses(old, LP, r2),
    fi0 = m.ni;
  {
    const ks = [0.58, 0.8, 0.52, 0.74, 0.6];
    let acc = 0;
    const span = main[cN].t - main[cS].t,
      list = [];
    while (acc < span - 0.3) {
      const d = ks[list.length % 5];
      list.push(d);
      acc += d;
    }
    const at = (t) => {
      let i = cS;
      while (i < cN - 1 && main[i + 1].t < t) i++;
      const A = main[i],
        B = main[i + 1],
        w = clamp((t - A.t) / (B.t - A.t), 0, 1),
        s = lerp2(A.s, B.s, w),
        l = Math.hypot(s[0], s[1]);
      return { t, c: lerp2(A.c, B.c, w), s: [s[0] / l, s[1] / l] };
    };
    let t = main[cS].t,
      A = main[cS];
    list.forEach((d, n) => {
      t = n === list.length - 1 ? main[cN].t : t + (d * span) / acc;
      const B = n === list.length - 1 ? main[cN] : at(t),
        tm = (A.t + B.t) / 2;
      const loA = crossU(A),
        loB = crossU(B),
        lo = (loA + loB) / 2,
        hi = (edgeU(A, 1) + edgeU(B, 1)) / 2 - 0.01 + r2.range(-0.03, 0.03),
        W = hi - lo;
      const fr = [[0.55], [0.33, 0.7], [0.52], [0.36, 0.68], [0.5], [0.6]][n % 6],
        J = fr.map((v) => lo + W * v),
        UA = [loA, ...J, hi],
        UB = [loB, ...J, hi];
      for (let k = 0; k < UA.length - 1; k++) {
        const q = [LP(A, UA[k]), LP(A, UA[k + 1]), LP(B, UB[k + 1]), LP(B, UB[k])],
          f = { q, t: tm };
        if (k === 0)
          for (let c = 1; c < 3; c++) {
            const s = (back[c][1] - q[0][1]) / (q[3][1] - q[0][1]);
            if (s > 0.02 && s < 0.98) f.kink = [s, back[c][0] - mix(q[0][0], q[3][0], s)];
          }
        fresh.push(f);
      }
      A = B;
    });
  }
  if (later.length) fresh.push(...relayCourses(later, LP, r2));
  {
    for (const f of fresh) f.aged = true;
    flagsList.length = 0;
    flagsList.push(...fresh);
    for (const [t, k, u] of [
      [4.4, 'crack', -0.1],
      [7.6, 'corner', 0.3],
      [13.6, 'crack', 0],
      [10.3, 'sink', 0.6],
    ]) {
      const f = pickNear(t, u);
      if (f) f.kind = k;
    }
    for (const f of fresh) emitFlag(m, f, r2, relaid, stats);
  }
  const flagRange = [fi0, m.ni];
  for (let i = 0; i < 3; i++) {
    const seg = dist2(back[i], back[i + 1]),
      g = 0.006 / seg,
      t0 = i ? g : 0,
      t1 = i < 2 ? 1 - g : 1,
      rnd = rng(),
      tone = rng.range(0.94, 1.05);
    const f0 = lerp2(front[i], front[i + 1], t0),
      f1 = lerp2(front[i], front[i + 1], t1);
    const b0 = lerp2(back[i], back[i + 1], t0),
      b1 = lerp2(back[i], back[i + 1], t1);
    const S = (a, b) => lerp2(lerp2(f0, b0, a), lerp2(f1, b1, a), b),
      top = 0.03 + rng.range(-0.003, 0.003);
    const outline = slab(scratch, S, {
      na: 10,
      nb: Math.round(seg / 0.045),
      cham: 0.016,
      uv: [0, 1, rnd * 9, rnd * 5],
      rough: 0.004,
      chips: [
        [0.76 + rng() * 0.22, 0.08, 0.018],
        [0.76 + rng() * 0.22, 0.05, 0.012],
        [i === 0 ? 0 : i === 2 ? 0.75 : 0.9, 0.1, 0.03],
      ],
      chamVar: (x, z) => 0.8 + 0.6 * noise(x * 5, z * 5, 12),
      h: (x, z, a, b) =>
        top -
        0.004 * (1 - a) +
        0.002 * (noise(x * 6 + rnd * 9, z * 6, 3) - 0.5) -
        0.004 * Math.sin(b * 3.14) * Math.sin(a * 3.14),
      paint: (m, x, y, z, e, r) => {
        const shore = ss(0.45, 0.05, poolSD(x, z)),
          n = fbm(x * 5, z * 5, 41, 2),
          under = ss(L.water + 0.11, L.water + 0.01, y),
          wall = r > 5;
        const k = tone * (0.93 + 0.14 * n) * (wall ? 0.72 : 1),
          worn = ss(0.05, 0.4, poolSD(x, z));
        const moss = wall
          ? 0.45 + 0.4 * n
          : under * 0.6 + (r > 0 ? 0.35 : 0.5 * (1 - ss(0, 0.04, e))) * n + shore * 0.5 * ss(0.55, 0.7, n);
        shade(
          m,
          0.225 * k,
          0.208 * k,
          0.18 * k,
          wall ? mix(0.7, 0.55, ss(-0.08, -0.3, y)) : r === 5 ? 0.6 : 1,
          r > 3 ? 0 : 0.15 + 0.6 * worn,
          clamp(moss, 0, 1),
          clamp(0.2 + 0.6 * shore * (0.4 + n) + under, 0, 1),
          rnd,
        );
      },
      rings: [
        [0.55, 0.004, 0.85],
        [0.9, 0.012, 0.5],
        [1, 0.024, 0.05],
        [1, 0.095, 0],
        [0.6, 0.105, -0.4],
        [-1.6, 0.11, -0.5],
        [-1.8, 0.2, 0],
        [-1.4, () => -0.6, 0],
      ],
    });
    kept.fill(outline, top);
    scratch.n = scratch.ni = 0;
  }
  const edging = [];
  for (const [t0, t1, side] of [
    [6.2, 7.3, 1],
    [13.7, 15.1, 1],
    [15.6, 16.4, -1],
    [22.0, 23.8, -1],
  ]) {
    let maxU = 0;
    for (let t = t0; t <= t1 + 0.3; t += 0.05) {
      const l = line(t);
      for (let u = 1.4; u > 0.3; u -= 0.02) {
        const p = LP(l, u * side);
        if (cover.at(p[0], p[1]) > -8) {
          maxU = Math.max(maxU, u);
          break;
        }
      }
    }
    let t = t0;
    edging.push([t0 - 0.05, t1 + 0.35, side]);
    while (t < t1) {
      const len = rng.range(0.35, 0.6),
        A = line(t),
        B = line(t + len);
      t += len + rng.range(0.01, 0.04);
      let loc = 0;
      for (let k = 0; k <= 4; k++) {
        const l = line(A.t + (len * k) / 4);
        for (let u = 1.4; u > 0.3; u -= 0.02) {
          const p = LP(l, u * side);
          if (cover.at(p[0], p[1]) > -8) {
            loc = Math.max(loc, u);
            break;
          }
        }
      }
      const th = rng.range(0.06, 0.075),
        u = side * (mix(loc, maxU, 0.15) + 0.045),
        tilt = rng.range(-0.015, 0.015);
      const q = [LP(A, u - th / 2), LP(A, u + th / 2), LP(B, u + th / 2 + tilt), LP(B, u - th / 2 + tilt)],
        top = rng.range(0.025, 0.05),
        lean = rng.range(-0.02, 0.02),
        rnd = rng(),
        k = rng.range(0.8, 1);
      const S = (a, b) => lerp2(lerp2(q[0], q[1], a), lerp2(q[3], q[2], a), b);
      const ol = slab(st, S, {
        na: 1,
        nb: 7,
        cham: 0.01,
        rough: 0.008,
        chips: [
          [rng(), 0.1, 0.012],
          [rng(), 0.06, 0.01],
        ],
        rings: [
          [0.8, 0.006, 0.7],
          [1.1, 0.02, 0.2],
          [1.3, () => -0.06, 0],
        ],
        h: (x, z, a, b) =>
          top + lean * (b - 0.5) + 0.01 * (noise(x * 10, z * 10, 8) - 0.5) - 0.012 * ss(0.3, 0.5, Math.abs(b - 0.5)),
        paint: (m, x, y, z, e, r) =>
          shade(
            m,
            0.15 * k,
            0.14 * k,
            0.12 * k,
            r > 2 ? 0.55 : 0.95,
            0.05,
            clamp(0.35 + 0.6 * (fbm(x * 4, z * 4, 5, 2) - 0.4) + (r ? 0.2 : 0), 0, 0.85),
            0.4 * moisture(x, z),
            rnd,
          ),
      });
      kept.fill(ol, 0.2);
    }
  }
  const cz = back.map((p) => p[1]);
  return {
    cover,
    relaid,
    aged: fresh,
    flagRange,
    stats,
    frame: F,
    edging,
    cope: { z0: Math.min(...cz), z1: Math.max(...cz), front, back, t0: main[cS].t, t1: main[cN].t },
  };
}
function emitFlag(m, f, rng, cover, stats) {
  let q = f.q;
  if (f.aged) return agedFlag(m, f, rng, cover, stats);
  if (Math.min(dist2(q[0], q[3]), dist2(q[1], q[2]), dist2(q[0], q[1]), dist2(q[3], q[2])) < 0.1 && f.t > 30) return;
  const la = (dist2(q[0], q[1]) + dist2(q[3], q[2])) / 2,
    lb = (dist2(q[0], q[3]) + dist2(q[1], q[2])) / 2;
  const c = lerp2(lerp2(q[0], q[2], 0.5), lerp2(q[1], q[3], 0.5), 0.5),
    wing = c[1] < -9.5;
  q = inset(q, rng.range(0.0042, 0.0072));
  q = q.map((p) => lerp2(p, c, rng.range(0, 0.003) / dist2(p, c)));
  stats.flags++;
  let rnd = rng(),
    base = rng.pick(YORK),
    fresh = 0;
  const tone = rng.range(0.94, 1.06);
  if (f.kind === 'new') {
    base = [0.235, 0.235, 0.22];
    fresh = 1;
    rnd = 0.85;
  }
  if (f.kind === 'new2') {
    base = [0.25, 0.2, 0.14];
    fresh = 1;
    rnd = 0.7;
  }
  const sink = f.step ? 0.004 : f.kind === 'sink' ? -rng.range(0.012, 0.016) : rng.range(-0.004, 0.003);
  const tilt = f.step ? 0 : 0.012,
    tx = rng.range(-tilt, tilt),
    tz = rng.range(-tilt, tilt);
  const wd0 = poolSD(c[0], c[1]),
    mo0 = moisture(c[0], c[1]);
  const wet0 = ss(2.4, 0.5, wd0) * 0.8 + (wing ? 0.25 : 0) + (f.kind === 'sink' ? 0.55 : 0);
  const ang = rng.range(0, 6.283),
    uv = [Math.cos(ang), Math.sin(ang), rnd * 20, rnd * 13];
  const cell = f.step ? 0.1 : c[1] > 3 ? 0.05 : c[1] > -3 ? 0.07 : wing ? 0.2 : 0.09;
  const cache = new Map();
  const field = (x, z) => {
    const key = Math.round(x * 40) * 8192 + Math.round(z * 40);
    let v = cache.get(key);
    if (!v) {
      v = [traffic(x, z), pathSD(x, z), fbm(x * 2.2 + 1.3, z * 2.2, 61, 3), fbm(x * 1.4, z * 1.4, 71, 2)];
      cache.set(key, v);
    }
    return v;
  };
  const mossiness = fresh ? 0.1 : clamp(0.45 + mo0, 0, 1.3);
  const paint = (m, x, y, z, e, r) => {
    const [tr, pd, n, n2] = field(x, z),
      outer = ss(-0.35, -0.03, pd);
    const wear = fresh
      ? 0.1 + 0.25 * tr
      : clamp(tr * (0.9 + 0.5 * (n - 0.5)) * (0.6 + 0.4 * ss(0, 0.08, e)) * 1.1, 0, 1);
    const patchy = ss(0.4, 0.6, n + 0.1 * outer);
    let moss = clamp(1 - tr * 1.4, 0, 1) * mossiness * (0.15 + 0.85 * patchy) * (0.25 + 0.7 * outer);
    moss *= r >= 1 ? 1.1 : (1 - ss(0.0, 0.035 + 0.05 * outer, e)) * 0.8;
    const wet = clamp(wet0 * (0.5 + n2), 0, 1);
    let k =
      tone *
      (0.95 + 0.1 * noise(x * 7 + rnd * 50, z * 7, 9)) *
      (r === 0 ? 0.92 + 0.08 * ss(0, 0.05, e) : r === 1 ? 1 : r === 2 ? 0.85 : 0.55);
    shade(
      m,
      base[0] * k,
      base[1] * k,
      base[2] * k,
      r >= 3 ? 0.45 : r === 2 ? 0.8 : 1,
      r >= 2 ? wear * 0.4 : wear,
      clamp(moss, 0, 1),
      wet,
      rnd,
    );
  };
  const mkH = (ty, ox, oz) => (x, z) =>
    clamp(
      sink +
        ty +
        (tx + ox) * (x - c[0]) +
        (tz + oz) * (z - c[1]) -
        (fresh ? 0 : f.step ? 0.008 : 0.004) * field(x, z)[0] +
        (noise(x * 5 + rnd * 30, z * 5, 4) - 0.5) * 0.003 +
        0.001,
      -0.02,
      0.012,
    );
  const per = 2 * (la + lb);
  const nchips = () => {
    const out = [],
      cnt = fresh ? 1 : rng.int(1, 4);
    for (let i = 0; i < cnt; i++)
      out.push(
        rng() < 0.5
          ? [
              rng.pick([0, la / per, (la + lb) / per, (2 * la + lb) / per]),
              rng.range(0.03, 0.07),
              rng.range(0.015, 0.04),
            ]
          : [rng(), rng.range(0.03, 0.09), rng.range(0.005, 0.015)],
      );
    return out;
  };
  const one = (S, A, B, h, chips) => {
    const na = clamp(Math.round(A / cell), 2, 20),
      nb = clamp(Math.round(B / cell), 2, 14);
    const ol = slab(m, S, {
      na,
      nb,
      h,
      paint,
      uv,
      chips,
      cham: fresh ? 0.004 : rng.range(0.005, 0.009),
      rough: wing || fresh ? 0 : 0.0025,
      chamVar: (x, z) => 0.7 + 0.8 * noise(x * 8, z * 8, 12),
      rings: wing
        ? [
            [1, 0.007, 0.6],
            [1, () => -0.05, 0],
          ]
        : [
            [0.7, fresh ? 0.002 : 0.0035, 0.78],
            [1, fresh ? 0.005 : 0.009, 0.3],
            [1, () => -0.05, 0],
          ],
    });
    cover.fill(ol, sink);
  };
  const bil = (a, b) => {
    const p = lerp2(lerp2(q[0], q[1], a), lerp2(q[3], q[2], a), b);
    if (f.kink) {
      const [fr, dx] = f.kink;
      p[0] += dx * (1 - a) * (b < fr ? b / fr : (1 - b) / (1 - fr));
    }
    return p;
  };
  if (f.kind === 'crack' || f.kind === 'corner') {
    stats.cracked++;
    const a0 = f.kind === 'crack' ? rng.range(0.35, 0.6) : 0.5,
      a1 = f.kind === 'crack' ? a0 + rng.range(-0.2, 0.2) : 0.85,
      K = 6,
      cr = [];
    for (let i = 0; i <= K; i++) cr.push(mix(a0, a1, i / K) + (i && i < K ? rng.range(-0.018, 0.018) : 0) / la);
    const C = (b) => {
        const x = clamp(b, 0, 1) * K,
          i = Math.min(K - 1, Math.floor(x));
        return mix(cr[i], cr[i + 1], x - i);
      },
      gp = 0.003 / la,
      len = wing ? cell * 3 : cell * K;
    one((a, b) => bil(a * (C(b) - gp), b), la * a0, len, mkH(0, 0, 0), nchips().slice(0, 1));
    one((a, b) => bil(mix(C(b) + gp, 1, a), b), la * (1 - a0), len, mkH(-0.003, 0.012, -0.01), []);
    return;
  }
  one(bil, la, lb, mkH(0, 0, 0), nchips());
}
function relayCourses(old, LP, rng) {
  const T0 = old[0].A.t,
    T1 = old[old.length - 1].B.t,
    span = T1 - T0,
    out = [];
  const find = (t) => {
    let i = 0;
    while (i < old.length - 1 && old[i].B.t < t) i++;
    const c = old[i];
    return [c, clamp((t - c.A.t) / (c.B.t - c.A.t), 0, 1)];
  };
  const lineAt = (t) => {
    if (t <= T0) return old[0].A;
    if (t >= T1) return old[old.length - 1].B;
    const [c, w] = find(t),
      s = lerp2(c.A.s, c.B.s, w),
      l = Math.hypot(s[0], s[1]);
    return { t, c: lerp2(c.A.c, c.B.c, w), s: [s[0] / l, s[1] / l] };
  };
  const edge = (t, key) => {
    const [c, w] = find(t);
    return mix(c[key + 'A'], c[key + 'B'], w);
  };
  const pattern = [
    [0.55, 2],
    [0.4, 2],
    [0.66, 2],
    [0.38, 3],
    [0.52, 2],
    [0.68, 2],
    [0.37, 2],
    [0.6, 2],
    [0.44, 3],
    [0.36, 1],
    [0.7, 2],
    [0.42, 3],
    [0.62, 2],
    [0.5, 3],
    [0.66, 3],
    [0.45, 3],
  ];
  const ds = [];
  let acc = 0;
  for (let i = 0; acc < span - 0.25; i++) {
    const [d, k] = pattern[i % pattern.length],
      v = d + rng.range(-0.01, 0.01);
    ds.push([v, k]);
    acc += v;
  }
  const sc = span / acc;
  let t = T0,
    prev = [];
  ds.forEach(([d0, cnt0], n) => {
    const ta = t,
      tb = n === ds.length - 1 ? T1 : t + d0 * sc,
      dep = tb - ta;
    t = tb;
    const A = lineAt(ta),
      B = lineAt(tb),
      tm = (ta + tb) / 2;
    const side = (key) => {
      const smp = [0.1, 0.3, 0.5, 0.7, 0.9].map((w) => edge(mix(ta, tb, w), key)),
        mean = smp.reduce((a, b) => a + b) / 5;
      if (key === 'hi' && ((tb > 6.0 && ta < 7.8) || (tb > 13.5 && ta < 15.6))) {
        const c = Math.min(mean, Math.min(...smp) + 0.02);
        return [c, c];
      }
      if (key === 'lo' && tb > 15.4 && ta < 16.9) {
        const c = Math.max(mean, Math.max(...smp) - 0.02);
        return [c, c];
      }
      const half = clamp((smp[3] + smp[4] - smp[0] - smp[1]) / 4, -0.05, 0.05);
      return [mean - half, mean + half];
    };
    const L0 = side('lo'),
      H0 = side('hi'),
      lo = (L0[0] + L0[1]) / 2,
      hi = (H0[0] + H0[1]) / 2,
      width = hi - lo;
    let cnt = width / cnt0 < 0.32 ? 2 : cnt0;
    if (cnt === 1 && width > 1.5) cnt = 2;
    else if (cnt > 1 && width / cnt > 0.95) cnt++;
    let best = cnt === 1 ? [] : null,
      bs = -1;
    for (let k = 0; cnt > 1 && k < 50; k++) {
      const w = [];
      let sum = 0;
      for (let i = 0; i < cnt; i++) {
        const v = rng.range(0.75, 1.35);
        w.push(v);
        sum += v;
      }
      if ((Math.min(...w) / sum) * width < 0.27) continue;
      const js = [];
      let u = lo;
      for (let i = 0; i < cnt - 1; i++) {
        u += (w[i] / sum) * width;
        js.push(u);
      }
      const merit = Math.min(0.2, ...js.flatMap((j) => prev.map((p) => Math.abs(p - j))));
      if (merit > bs) {
        bs = merit;
        best = js;
      }
    }
    best = best || [(lo + hi) / 2];
    if (best.length) prev = best;
    const UA = [L0[0], ...best, H0[0]],
      UB = [L0[1], ...best.map((j) => j + rng.range(-0.01, 0.01)), H0[1]];
    const split = dep > 0.65 && best.length === 1 && width > 1.2 ? (UA[1] - UA[0] < UA[2] - UA[1] ? 0 : 1) : -1;
    for (let k = 0; k < UA.length - 1; k++) {
      const q = [LP(A, UA[k]), LP(A, UA[k + 1]), LP(B, UB[k + 1]), LP(B, UB[k])];
      if (k === split) {
        const s = rng.range(0.45, 0.55),
          p0 = lerp2(q[0], q[3], s),
          p1 = lerp2(q[1], q[2], s);
        out.push({ q: [q[0], q[1], p1, p0], t: tm }, { q: [p0, p1, q[2], q[3]], t: tm });
      } else out.push({ q, t: tm });
    }
  });
  return out;
}
function agedFlag(m, f, rng, cover, stats) {
  let q = f.q;
  const la = (dist2(q[0], q[1]) + dist2(q[3], q[2])) / 2,
    lb = (dist2(q[0], q[3]) + dist2(q[1], q[2])) / 2;
  const c = lerp2(q[0], q[2], 0.5);
  stats.flags++;
  q = inset(q, rng.range(0.0035, 0.0055)).map((p) => lerp2(p, c, rng.range(0, 0.004) / dist2(p, c)));
  const rnd = rng(),
    pick = rng.pick(YORK),
    tone = rng.range(0.95, 1.05);
  const comp = 1.05 * mix(1, 1 / (0.82 + 0.36 * rnd), 0.6),
    base = pick.map((v, i) => mix(v, YORK[0][i], 0.45) * comp * tone);
  const sink = f.kind === 'sink' ? -0.008 : rng.range(-0.003, 0.003),
    tx = rng.range(-0.008, 0.008),
    tz = rng.range(-0.008, 0.008);
  const nearC = c[1] > -2.2,
    cell = nearC ? 0.045 : 0.08,
    ang = rng.range(0, 6.283),
    uv = [Math.cos(ang), Math.sin(ang), rnd * 20, rnd * 13];
  const wd0 = poolSD(c[0], c[1]),
    wet0 = ss(2.4, 0.5, wd0) * 0.25,
    mo0 = moisture(c[0], c[1]),
    cache = new Map();
  const field = (x, z) => {
    const key = Math.round(x * 40) * 8192 + Math.round(z * 40);
    let v = cache.get(key);
    if (!v) {
      v = [traffic(x, z), pathSD(x, z), fbm(x * 2.6 + 1.3, z * 2.6, 61, 3)];
      cache.set(key, v);
    }
    return v;
  };
  const pitK = nearC ? rng.range(0.3, 1) : 0;
  const pitAt = (x, z) => (pitK ? pits(x * 11 + rnd * 50, 0.5, z * 11, 0.35, 0.45) * pitK : 0);
  const paint = (m, x, y, z, e, r) => {
    const [tr, pd, n] = field(x, z),
      outer = ss(-0.45, 0.0, pd),
      n2 = noise(x * 13, z * 13, 63);
    const rimW = 0.015 + 0.08 * outer + 0.03 * n,
      rim = r ? 1 : 1 - ss(0, rimW, e);
    const wear = clamp(tr * (0.85 + 0.6 * (n - 0.5)) * (1 - 0.7 * rim), 0, 1);
    const dirt = clamp(rim * (0.45 + 0.5 * n2) * (1 - 0.5 * tr) + outer * ss(0.4, 0.7, n + 0.2 * outer) * 0.6, 0, 0.85);
    const moss = clamp(rim * (0.5 + outer) * (0.5 + mo0) * ss(0.38, 0.6, n + 0.1 * outer) * (1.1 - tr) * 0.95, 0, 0.85);
    const pit = r ? 0 : pitAt(x, z),
      k = (0.9 + 0.2 * noise(x * 5 + rnd * 50, z * 5, 9)) * (1 - 0.25 * pit) * (r > 2 ? 0.8 : 1),
      gm = moss * 0.35;
    let R = mix(base[0] * k, 0.085, dirt * 0.7),
      G = mix(base[1] * k, 0.07, dirt * 0.7),
      B = mix(base[2] * k, 0.052, dirt * 0.7);
    R = mix(R, 0.05, gm);
    G = mix(G, 0.07, gm);
    B = mix(B, 0.02, gm);
    shade(m, R, G, B, 1 - 0.15 * dirt * rim - 0.2 * pit, wear, moss, 0.12 + wet0, rnd);
  };
  const mkH = (ty, ox, oz) => (x, z, a, b, e) =>
    clamp(
      0.001 +
        sink +
        ty +
        (tx + ox) * (x - c[0]) +
        (tz + oz) * (z - c[1]) -
        0.005 * field(x, z)[0] +
        (fbm(x * 6 + rnd * 30, z * 6, 4, 2) - 0.5) * 0.006 -
        0.004 * pitAt(x, z) -
        0.003 * (1 - ss(0, 0.05, e)),
      -0.02,
      0.012,
    );
  const per = 2 * (la + lb),
    ch = rng.range(0.007, 0.01);
  const chips = () => {
    const out = [];
    for (let i = rng.int(3, 6); i > 0; i--) {
      const corner = rng() < 0.5;
      out.push(
        corner
          ? [
              rng.pick([0, la / per, (la + lb) / per, (2 * la + lb) / per]),
              rng.range(0.05, 0.1),
              rng.range(0.015, 0.035),
            ]
          : [rng(), rng.range(0.04, 0.12), rng.range(0.006, 0.015)],
      );
    }
    return out;
  };
  const one = (S, A, B, h, chp) => {
    const na = clamp(Math.round(A / cell), 4, 26),
      nb = clamp(Math.round(B / cell), 4, 22);
    cover.fill(
      slab(m, S, {
        na,
        nb,
        h,
        paint,
        uv,
        chips: chp,
        cham: ch,
        lim: Math.min(0.05, 0.18 * Math.min(A, B)),
        rough: nearC ? 0.005 : 0.003,
        chamVar: (x, z) => 0.6 + 0.9 * noise(x * 7, z * 7, 12),
        rings: [
          [0.6, (y, w) => y - w * 0.3, 0.85],
          [1, (y, w) => y - w * 0.9, 0.5],
          [1, () => -0.05, 0.1],
        ],
      }),
      sink,
    );
  };
  const bil = (a, b) => {
    const p = lerp2(lerp2(q[0], q[1], a), lerp2(q[3], q[2], a), b);
    if (f.kink) {
      const [fr, dx] = f.kink;
      p[0] += dx * (1 - a) * (b < fr ? b / fr : (1 - b) / (1 - fr));
    }
    return p;
  };
  if (f.kind === 'crack' || f.kind === 'corner') {
    stats.cracked++;
    const a0 = f.kind === 'crack' ? rng.range(0.35, 0.6) : 0.55,
      a1 = f.kind === 'crack' ? a0 + rng.range(-0.2, 0.2) : 0.85,
      K = 7,
      cr = [];
    for (let i = 0; i <= K; i++) cr.push(mix(a0, a1, i / K) + (i && i < K ? rng.range(-0.015, 0.015) : 0) / la);
    const C = (b) => {
        const x = clamp(b, 0, 1) * K,
          i = Math.min(K - 1, Math.floor(x));
        return mix(cr[i], cr[i + 1], x - i);
      },
      gp = 0.003 / la;
    one((a, b) => bil(a * (C(b) - gp), b), la * a0, lb, mkH(0, 0, 0), chips().slice(0, 1));
    one((a, b) => bil(mix(C(b) + gp, 1, a), b), la * (1 - a0), lb, mkH(-0.002, 0.008, -0.006), []);
    return;
  }
  one(bil, la, lb, mkH(0, 0, 0), chips());
}
