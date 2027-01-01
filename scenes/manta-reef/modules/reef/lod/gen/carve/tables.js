import { TAU, clamp, sat, mix, sstep, s8, h01, hash, Rng, noise, Out, copyPart } from './core.js';

const NS = 360;
const wrapA = (a) => a - TAU * Math.floor(a / TAU);
const dA = (a, b) => {
  let d = wrapA(a - b);
  return d > Math.PI ? d - TAU : d;
};
function ring(A, an) {
  let f = (wrapA(an) / TAU) * NS;
  let i = f | 0;
  if (i > NS - 1) i = NS - 1;
  return A[i] + (A[i === NS - 1 ? 0 : i + 1] - A[i]) * (f - i);
}
function smoothRing(A, passes) {
  let T = A.slice();
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < NS; i++) T[i] = 0.5 * A[i] + 0.25 * (A[(i + NS - 1) % NS] + A[(i + 1) % NS]);
    A.set(T);
  }
  return A;
}

export function readSlab(col, M, p) {
  const I = col.i,
    F = M.F,
    a = p.a,
    cnt = p.b - p.a + 1;
  if (p.tris < 150 || p.limb) return null;
  let na = 0,
    flip = false;
  for (let t = p.t0; t < p.t1; t += 3) {
    if (I[t] === a || I[t + 1] === a || I[t + 2] === a) {
      na++;
      for (let k = 0; k < 3; k++)
        if (I[t + k] === a) {
          const u = I[t + ((k + 1) % 3)],
            v = I[t + ((k + 2) % 3)];
          if (Math.abs(u - v) === 1) flip = v > u;
        }
    }
  }
  if (na < 12 || (cnt - 1) % na) return null;
  const rows = (cnt - 1) / na;
  if (rows < 4 || p.tris !== na * (2 * rows - 1)) return null;
  const vid = (i, j) => (j === 0 ? a : a + 1 + (j - 1) * na + (i >= 0 && i < na ? i : ((i % na) + na) % na));
  const cx = F[a * 8],
    cy = F[a * 8 + 1],
    cz = F[a * 8 + 2];
  const meanR = new Float32Array(rows + 1),
    meanN = new Float32Array(rows + 1);
  for (let j = 1; j <= rows; j++) {
    for (let i = 0; i < na; i++) {
      const v = vid(i, j);
      meanR[j] += Math.hypot(F[v * 8] - cx, F[v * 8 + 2] - cz) / na;
      meanN[j] += M.S[v * 32 + 13] / 127 / na;
    }
  }
  let lip = 1;
  while (lip < rows && meanR[lip + 1] > meanR[lip]) lip++;
  if (lip < 3 || lip >= rows) return null;
  const top = meanN[lip] > 0.2 ? lip : lip - 1;
  if (top < 2) return null;
  const v0 = vid(0, top),
    v1 = vid(1, top);
  const a0 = Math.atan2(F[v0 * 8 + 2] - cz, F[v0 * 8] - cx),
    a1 = Math.atan2(F[v1 * 8 + 2] - cz, F[v1 * 8] - cx);
  const dir = dA(a1, a0) > 0 ? 1 : -1;
  const vm = vid(na >> 1, top),
    am = Math.atan2(F[vm * 8 + 2] - cz, F[vm * 8] - cx);
  if (Math.abs(dA(am, a0 + dir * ((na >> 1) / na) * TAU)) > 0.35) return null;
  const S = { p, a, na, rows, lip, top, vid, cx, cy, cz, a0, dir, flip };
  S.colOf = (an) => (wrapA((an - a0) * dir) / TAU) * na;
  const GR = new Float32Array((top + 1) * na),
    GY = new Float32Array((top + 1) * na);
  for (let j = 0; j <= top; j++)
    for (let i = 0; i < na; i++) {
      const v = vid(i, j) * 8;
      GR[j * na + i] = Math.hypot(F[v] - cx, F[v + 2] - cz);
      GY[j * na + i] = F[v + 1] - cy;
    }
  S.GR = GR;
  S.GY = GY;
  S.rim = new Float32Array(NS);
  let R = 0,
    area = 0,
    Rmax = 0;
  for (let s = 0; s < NS; s++) {
    const f = S.colOf((s / NS) * TAU),
      i = f | 0,
      t = f - i,
      i1 = (i + 1) % na;
    const q0 = vid(i, lip) * 8,
      q1 = vid(i1, lip) * 8;
    const r = mix(Math.hypot(F[q0] - cx, F[q0 + 2] - cz), Math.hypot(F[q1] - cx, F[q1 + 2] - cz), t);
    S.rim[s] = r;
    R += r / NS;
    area += (Math.PI * r * r) / NS;
    if (r > Rmax) Rmax = r;
  }
  if (R < 0.12) return null;
  S.R = R;
  S.area = area;
  S.Rmax = Rmax;
  S.rowAt = (f, r) => {
    let i = f | 0;
    const t = f - i;
    if (i >= na) i %= na;
    const i1 = i + 1 === na ? 0 : i + 1;
    let prev = 0;
    for (let j = 1, o = na; j <= top; j++, o += na) {
      const g = GR[o + i],
        rr = g + (GR[o + i1] - g) * t;
      if (r <= rr) return j - 1 + sat((r - prev) / Math.max(1e-6, rr - prev));
      prev = rr;
    }
    return top;
  };
  S.yAt = (f, row) => {
    let i = f | 0;
    const t = f - i;
    if (i >= na) i %= na;
    const i1 = i + 1 === na ? 0 : i + 1,
      j = Math.min(top - 1, row | 0),
      u = row - j;
    const y0 = GY[j * na + i] + (GY[j * na + i1] - GY[j * na + i]) * t,
      y1 = GY[(j + 1) * na + i] + (GY[(j + 1) * na + i1] - GY[(j + 1) * na + i]) * t;
    return y0 + (y1 - y0) * u;
  };
  S.base = (x, z) => {
    const f = S.colOf(Math.atan2(z, x));
    return S.yAt(f, S.rowAt(f, Math.hypot(x, z)));
  };
  S.src = (f, row) => vid(Math.round(f), clamp(Math.round(row), 0, rows));
  return S;
}

function stitch(O, A, na, B, nb, flip) {
  const tri = flip ? (p, q, r) => O.tri(p, r, q) : (p, q, r) => O.tri(p, q, r);
  if (na === 1) {
    for (let i = 0; i < nb; i++) tri(A, B + ((i + 1) % nb), B + i);
    return;
  }
  if (nb === 1) {
    for (let i = 0; i < na; i++) tri(B, A + i, A + ((i + 1) % na));
    return;
  }
  let i = 0,
    j = 0;
  while (i < na || j < nb) {
    const a = A + (i % na),
      b = B + (j % nb);
    if (j >= nb || (i < na && (i + 1) * nb <= (j + 1) * na)) {
      tri(a, A + ((i + 1) % na), b);
      i++;
    } else {
      tri(a, B + ((j + 1) % nb), b);
      j++;
    }
  }
}

function normals(O, v0, v1, i0, i1, keepQ = true) {
  const n = v1 - v0,
    A = new Float32Array(n * 3),
    F = O.F,
    I = O.I;
  for (let t = i0; t < i1; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      pa = a * 8,
      pb = b * 8,
      pc = c * 8;
    const e1x = F[pb] - F[pa],
      e1y = F[pb + 1] - F[pa + 1],
      e1z = F[pb + 2] - F[pa + 2],
      e2x = F[pc] - F[pa],
      e2y = F[pc + 1] - F[pa + 1],
      e2z = F[pc + 2] - F[pa + 2];
    const nx = e1y * e2z - e1z * e2y,
      ny = e1z * e2x - e1x * e2z,
      nz = e1x * e2y - e1y * e2x;
    let o = (a - v0) * 3;
    A[o] += nx;
    A[o + 1] += ny;
    A[o + 2] += nz;
    o = (b - v0) * 3;
    A[o] += nx;
    A[o + 1] += ny;
    A[o + 2] += nz;
    o = (c - v0) * 3;
    A[o] += nx;
    A[o + 1] += ny;
    A[o + 2] += nz;
  }
  for (let i = 0; i < n; i++) {
    const o = i * 3,
      l = Math.sqrt(A[o] * A[o] + A[o + 1] * A[o + 1] + A[o + 2] * A[o + 2]);
    if (l > 1e-14) O.nrm(v0 + i, A[o] / l, A[o + 1] / l, A[o + 2] / l);
    if (!keepQ) {
      const b = (v0 + i) * 32;
      O.S[b + 24] = O.S[b + 12];
      O.S[b + 25] = O.S[b + 13];
      O.S[b + 26] = O.S[b + 14];
    }
  }
}

const sunOf = (M, v) => {
  const pk = M.H[v * 16 + 9] & 0xffff;
  return pk & 4096 ? ((pk >> 6) & 63) / 63 : 0.8;
};

function outline(rng, R, rim, S, o) {
  const nL = o.lobes;
  const W = [];
  let acc = 0;
  for (let k = 0; k < nL; k++) {
    const w = rng.r(0.65, 1.5);
    W.push({
      s: acc,
      w,
      d: rng.r(0.4, 1.1),
      lift: rng.sym(1),
      ext: rng.r(0.2, 1),
      th: rng.r(0.75, 1.3),
      skew: rng.sym(0.25),
    });
    acc += w;
  }
  const rot = rng.r(0, TAU);
  for (const L of W) {
    L.s = (L.s / acc) * TAU;
    L.w = (L.w / acc) * TAU;
  }
  const notches = [];
  const order = W.map((L, k) => [
    k,
    rng.next() +
      (o.face !== undefined ? 1.0 * Math.cos(L.s + rot - o.face) : 0) -
      (rim ? 4 * Math.max(0, ring(rim, L.s + rot) / R - 1.05) : 0) -
      (o.avoid !== undefined && Math.abs(dA(L.s + rot, o.avoid)) < 0.9 ? 5 : 0),
  ]).sort((p, q) => q[1] - p[1]);
  for (const [k] of order) {
    if (notches.length >= o.notches) break;
    const an = wrapA(W[k].s + rot);
    if (notches.some((n) => Math.abs(dA(n.a, an)) < (TAU / (o.notches + 1)) * 0.7)) continue;
    const r0 = rim ? ring(rim, an) : R;
    notches.push({ a: an, d: Math.min(o.deep * rng.r(0.8, 1.15), r0 * 0.3), w: o.gap * rng.r(0.9, 1.3) });
  }
  const cut = new Float32Array(NS),
    lift = new Float32Array(NS),
    thick = new Float32Array(NS),
    cleft = new Float32Array(NS);
  for (let s = 0; s < NS; s++) {
    const an = (s / NS) * TAU,
      t = wrapA(an - rot),
      r0 = rim ? rim[s] : R;
    let k = 0;
    while (k < nL - 1 && t >= W[k + 1].s) k++;
    const L = W[k],
      N = W[(k + 1) % nL];
    let x = 2 * ((t - L.s) / L.w) - 1;
    x = clamp(x + L.skew * (1 - x * x), -1, 1);
    const d = x < 0 ? L.d : N.d;
    const arc = 1 - Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x), 2.5)));
    let c = o.shallow * d * arc - o.out * L.ext * (1 - x * x),
      cl = arc * d * 0.35;
    for (const n of notches) {
      const q = (Math.abs(dA(an, n.a)) * r0) / n.w;
      if (q > 3) continue;
      const sl = q < 1 ? 0.2 + 0.8 * Math.pow(1 - q * q, 0.7) : 0.2 * (1 - (q - 1) / 2) ** 2;
      c = (c < 0 ? c * (1 - Math.min(1, sl * 4)) : c * (1 - Math.min(1, sl * 2))) + n.d * sl;
      cl = Math.max(cl, sl);
    }
    cut[s] = c * S;
    cleft[s] = sat(cl);
    lift[s] = L.lift * (1 - 0.5 * x * x);
    thick[s] = L.th * (1 - 0.25 * x * x);
  }
  smoothRing(cut, 2);
  smoothRing(lift, 20);
  smoothRing(thick, 6);
  return { cut, lift, thick, cleft, notches };
}

function furrow(F, D, rng, x, z, a, len, wid, depth, taper0, inside, open = 0) {
  const step = Math.max(F.gs, wid * 0.35),
    n = Math.max(3, Math.ceil(len / step)),
    ph = rng.r(0, 50),
    turn = rng.sym(1.2) / len;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    a += turn * step + (3.2 / Math.max(0.5, len * 1.5)) * noise(t * len * 2.2 + ph, ph, 1) * step;
    const tp = Math.min(taper0 ? sstep(0, 0.3, t) : 1, open ? 1 : sstep(1, 0.65, t));
    const w = wid * 0.5 * (0.55 + 0.9 * sat(0.5 + 1.3 * noise(t * len * 4, ph + 7, 3))) * (0.35 + 0.65 * tp);
    const dk = Math.min(1, depth * tp * (0.9 + 0.2 * noise(t * len * 2, ph + 3, 5)));
    const wall = Math.max(F.gs * 1.3, wid * 0.4),
      ext = w + wall;
    const cx = x,
      cz = z;
    stamp(F, D, cx, cz, ext, w * 0.7, dk);
    x += Math.cos(a) * step;
    z += Math.sin(a) * step;
    if (inside && (taper0 || t > 0.3) && !inside(x, z)) break;
  }
  return [x, z, a];
}

function stamp(F, D, cx, cz, ext, w0, dk) {
  const n = F.n,
    gs = F.gs,
    o = F.o,
    inv = F.inv;
  const i0 = Math.max(0, Math.floor((cx - ext + o) * inv)),
    i1 = Math.min(n - 1, Math.ceil((cx + ext + o) * inv));
  const j0 = Math.max(0, Math.floor((cz - ext + o) * inv)),
    j1 = Math.min(n - 1, Math.ceil((cz + ext + o) * inv));
  for (let j = j0; j <= j1; j++) {
    const ez = j * gs - o - cz,
      z2 = ez * ez;
    for (let i = i0; i <= i1; i++) {
      const ex = i * gs - o - cx,
        d = Math.sqrt(ex * ex + z2);
      if (d > ext) continue;
      const v = dk * (1 - sstep(w0, ext, d)),
        g = j * n + i;
      if (v > D[g]) D[g] = v;
    }
  }
}

function partition(F, D, mound, rng, cx, cz, R, size, gap, ph) {
  const G = [],
    tries = Math.min(600, Math.ceil(((Math.PI * R * R) / (size * size)) * 10) + 20);
  for (let q = 0; q < tries; q++) {
    const an = rng.r(0, TAU),
      r = (R + size * 0.2) * Math.sqrt(rng.next()),
      x = cx + Math.cos(an) * r,
      z = cz + Math.sin(an) * r,
      w = rng.r(0.75, 1.35);
    let ok = true;
    for (const g of G)
      if (Math.hypot(g.x - x, g.z - z) < size * 0.5 * (g.w + w)) {
        ok = false;
        break;
      }
    if (ok) G.push({ x, z, w, iw: 1 / w, h: rng.r(0.3, 1), d: 0 });
  }
  if (G.length < 2) return;
  const wf = 0.8 / size,
    warp = size * 0.3,
    wall = Math.max(F.gs * 1.2, gap * 0.35);
  const ng = G.length,
    GX = new Float64Array(ng),
    GZ = new Float64Array(ng),
    GW = new Float64Array(ng);
  for (let i = 0; i < ng; i++) {
    GX[i] = G[i].x;
    GZ[i] = G[i].z;
    GW[i] = G[i].iw;
  }
  const R2 = (R + 0.1) ** 2,
    eMax = gap * 1.5 + wall,
    [bi0, bi1, bj0, bj1] = F.span(cx, cz, R + 0.1),
    fn = F.n,
    gs = F.gs,
    fo = F.o;
  for (let jj = bj0; jj <= bj1; jj++)
    for (let ii = bi0; ii <= bi1; ii++) {
      const g = jj * fn + ii,
        x = ii * gs - fo,
        z = jj * gs - fo;
      if ((x - cx) ** 2 + (z - cz) ** 2 > R2) continue;
      const wx = x + warp * noise(x * wf + ph, z * wf, 1) + warp * 0.3 * noise(x * wf * 2.7, z * wf * 2.7 + ph, 3);
      const wz = z + warp * noise(x * wf, z * wf + ph, 2) + warp * 0.3 * noise(x * wf * 2.7 + ph, z * wf * 2.7, 4);
      let d1 = 1e9,
        d2 = 1e9,
        a = 0,
        b = 0;
      for (let i = 0; i < ng; i++) {
        const dx = wx - GX[i],
          dz = wz - GZ[i],
          d = Math.sqrt(dx * dx + dz * dz) * GW[i];
        if (d < d1) {
          d2 = d1;
          b = a;
          d1 = d;
          a = i;
        } else if (d < d2) {
          d2 = d;
          b = i;
        }
      }
      const e = 0.5 * (d2 - d1);
      if (mound) mound[g] = G[a].h * sstep(0, size * 0.35, e);
      if (e > eMax) continue;
      const pair = h01(Math.min(a, b), Math.max(a, b), (ph * 100) | 0);
      if (pair < 0.12) continue;
      const run = sstep(-0.5, -0.25, noise(x * wf * 0.9 + ph, z * wf * 0.9, 8 + pair * 5));
      if (run <= 0) continue;
      const w =
        gap *
        0.5 *
        (0.8 + 0.4 * pair) *
        (0.75 + 0.5 * sat(0.5 + 1.4 * noise(x * wf * 2.2, z * wf * 2.2, ph))) *
        (0.4 + 0.6 * run);
      const v = run * (0.9 + 0.1 * pair) * (1 - sstep(w * 0.5, w + wall, e));
      if (v > D[g]) D[g] = v;
    }
}

function planSlab(ctx, S, spikes, k, count) {
  const { col, sun, K } = ctx,
    st = ctx.strength;
  const rng = new Rng(hash(col.seed | 0, col.id, 101 + k));
  const R = S.R,
    px = 0.0014 * ctx.fdist;
  const nearK = sstep(3.5, 1.5, col.dist || 6);
  const big = clamp(R / 0.9, 0.45, 1.5);
  const size = clamp(Math.max(px * 42, R * 0.48), 0.18, 0.6);
  const relief = clamp(0.05 + R * 0.035, 0.05, 0.09) * st * (K.relief ?? 1) * (1 - 0.35 * nearK);
  const gap = clamp(Math.max(px * 9, size * 0.17), 0.05, 0.1) * (1 - 0.3 * nearK);
  const ph = rng.r(0, 90);
  const face = col.eye ? Math.atan2(col.eye[2] - S.cz, col.eye[0] - S.cx) : undefined;
  const canTier = R > 0.3 && (K.tier ?? 1) > 0 && k === 0 && (count <= 3 || R > 0.6);
  const side = rng.next() < 0.5 ? 1 : -1;
  const ta = face !== undefined ? face + side * rng.r(2.0, 2.6) : rng.r(0, TAU);
  let la = face !== undefined ? face - side * rng.r(0.7, 1.3) : ta + Math.PI + rng.sym(0.8);
  for (let q = 0; q < 6 && ring(S.rim, la) > R * 1.08; q++) la += side * 0.25;
  const lower = canTier && R > 0.55 && nearK < 0.5;
  const O = outline(rng, R, S.rim, st, {
    lobes: clamp(Math.round(4 + R * 3), 5, 9),
    notches: R > 0.6 ? 3 : 2,
    deep: clamp(R * 0.22, 0.07, 0.3) * (1 - 0.3 * nearK),
    gap: clamp(R * 0.13, 0.06, 0.18),
    shallow: clamp(R * 0.09, 0.03, 0.13),
    out: clamp(R * 0.04, 0.015, 0.05),
    face,
    avoid: lower ? la : undefined,
  });
  {
    let a0 = 0,
      a1 = 0;
    for (let s = 0; s < NS; s++) {
      a0 += S.rim[s] ** 2;
      a1 += (S.rim[s] - O.cut[s]) ** 2;
    }
    const give = (1 - Math.sqrt(a1 / a0)) * R * 1.1;
    for (let s = 0; s < NS; s++) O.cut[s] -= give * (1 - O.cleft[s]);
  }
  for (let s = 0; s < NS; s++) if (O.cut[s] > 0) O.cut[s] *= 1 - 0.7 * sstep(1.08, 1.25, S.rim[s] / R);
  const tiers = [],
    back = new Float32Array(NS);
  if (canTier) {
    const off = R * rng.r(0.32, 0.38),
      tr = R * rng.r(0.55, 0.6);
    const T = {
      up: true,
      x: Math.cos(ta) * off,
      z: Math.sin(ta) * off,
      R: tr,
      a: ta,
      lift: Math.min(0.07, 0.05 * st + 0.01),
      drop: clamp(0.07 * big, 0.045, 0.09) * st * (1 - 0.3 * nearK),
      th: clamp(0.045 * big, 0.032, 0.055),
    };
    T.o = outline(rng, tr, null, st, {
      lobes: 5,
      notches: 1,
      deep: tr * 0.25,
      gap: tr * 0.16,
      shallow: tr * 0.12,
      out: tr * 0.05,
      face: ta + Math.PI,
    });
    T.rad = new Float32Array(NS);
    for (let s = 0; s < NS; s++) {
      const an = (s / NS) * TAU,
        ca = Math.cos(an),
        sa = Math.sin(an);
      let r = Math.max(tr * 0.5, tr * (1 + 0.15 * Math.cos(2 * (an - ta) + Math.PI)) - T.o.cut[s]);
      for (let it = 0; it < 16; it++) {
        const x = T.x + ca * r,
          z = T.z + sa * r,
          ma = Math.atan2(z, x);
        if (Math.hypot(x, z) < (ring(S.rim, ma) - ring(O.cut, ma)) * 0.97) break;
        r *= 0.95;
      }
      T.rad[s] = r;
    }
    smoothRing(T.rad, 5);
    tiers.push(T);
    if (lower) {
      const span = rng.r(0.5, 0.7),
        pull = clamp(R * 0.14, 0.08, 0.2) * Math.min(st, 1.4);
      for (let s = 0; s < NS; s++) {
        const d = Math.abs(dA((s / NS) * TAU, la)) / span;
        back[s] = pull * (1 - sstep(0.4, 1.15, d));
      }
      const r0 = ring(S.rim, la),
        lr = clamp(R * 0.4, 0.2, 0.6),
        lo = r0 - lr * 0.8;
      const L = {
        up: false,
        x: Math.cos(la) * lo,
        z: Math.sin(la) * lo,
        R: lr,
        a: la,
        lift: -clamp(0.16 * big, 0.12, 0.2) * (0.6 + 0.4 * st),
        th: clamp(0.045 * big, 0.035, 0.055),
      };
      L.o = outline(rng, lr, null, st, { lobes: 4, notches: 0, deep: 0, gap, shallow: lr * 0.15, out: lr * 0.05 });
      L.rad = new Float32Array(NS);
      for (let s = 0; s < NS; s++) {
        const an = (s / NS) * TAU,
          ca = Math.cos(an),
          sa = Math.sin(an);
        let r = Math.max(lr * 0.5, lr * (1 + 0.2 * Math.abs(Math.sin(an - la))) - L.o.cut[s]);
        for (let it = 0; it < 20; it++) {
          const x = L.x + ca * r,
            z = L.z + sa * r;
          if (Math.hypot(x, z) < ring(S.rim, Math.atan2(z, x)) + 0.05) break;
          r *= 0.94;
        }
        L.rad[s] = r;
      }
      smoothRing(L.rad, 4);
      tiers.push(L);
    }
  }
  const rad = new Float32Array(NS);
  for (let s = 0; s < NS; s++) rad[s] = Math.max(S.rim[s] * 0.55, S.rim[s] - O.cut[s] - back[s]);
  S.rad = rad;
  let len = 0,
    br = 0;
  for (const L of spikes) {
    len += L.len;
    br += L.rmax;
  }
  len = spikes.length ? len / spikes.length : 0.04;
  br = spikes.length ? br / spikes.length : 0.02;
  S.cover = (spikes.length * Math.PI * br * br) / S.area;
  S.len0 = len;
  S.br0 = br;
  S.spikes = spikes;
  const F = new Field(S.Rmax + 0.3, clamp(Math.max(S.Rmax / 64, gap * 0.18), 0.012, 0.03));
  const N = F.n * F.n;
  const base = F.make(),
    rel = F.make(),
    grp = F.make(1),
    D = F.make(),
    H = F.make(),
    occ = F.make(),
    under = F.make(),
    lift = F.make(),
    mound = F.make();
  const mask = new Uint8Array(N);
  const up = tiers.find((t) => t.up);
  const tierD = (T, x, z) => {
    const dx = x - T.x,
      dz = z - T.z;
    return ring(T.rad, Math.atan2(dz, dx)) - Math.sqrt(dx * dx + dz * dz);
  };
  for (const T of tiers) {
    T.ca = Math.cos(T.a);
    T.sa = Math.sin(T.a);
  }
  const frontOf = (T, dx, dz) => sstep(0.75, -0.1, (dx * T.ca + dz * T.sa) / T.R);
  const inMain = (x, z) => Math.hypot(x, z) < ring(rad, Math.atan2(z, x)) - 0.04 && !(up && tierD(up, x, z) > 0.08);
  for (const n of O.notches) {
    const r = ring(rad, n.a) + 0.03;
    furrow(
      F,
      D,
      rng,
      Math.cos(n.a) * r,
      Math.sin(n.a) * r,
      n.a + Math.PI + rng.sym(0.5),
      R * rng.r(0.2, 0.35),
      gap * 1.1,
      1,
      false,
      inMain,
    );
  }
  partition(F, D, mound, rng, 0, 0, S.Rmax, size, gap, ph);
  const liftA = clamp(0.018 * big, 0.008, 0.025) * st;
  for (let jj = 0; jj < F.n; jj++)
    for (let ii = 0; ii < F.n; ii++) {
      const g = jj * F.n + ii,
        x = ii * F.gs - F.o,
        z = jj * F.gs - F.o;
      const r = Math.sqrt(x * x + z * z),
        an = Math.atan2(z, x),
        rr = ring(rad, an);
      const fc = S.colOf(an);
      base[g] = S.yAt(fc, S.rowAt(fc, r));
      const f = sat(r / rr);
      if (r < rr + 0.1) mask[g] = 1;
      const keep = sstep(0.02, 0.16, rr - r);
      const d = D[g] * (0.25 + 0.75 * keep);
      grp[g] = 1 - d;
      let y = liftA * ring(O.lift, an) * f * f + relief * (0.3 * mound[g] * keep - 0.85 * d);
      if (up && mask[g]) {
        const dx = x - up.x,
          dz = z - up.z,
          a2 = Math.atan2(dz, dx),
          td = ring(up.rad, a2) - Math.sqrt(dx * dx + dz * dz),
          front = frontOf(up, dx, dz);
        y -= up.drop * front * sstep(-R * 0.7, -0.05, td) + (1 - front) * 0.03 * sstep(0, 0.1, td);
        under[g] = front * sstep(-0.18 * Math.max(0.7, big), 0.0, td);
      }
      if (y > 0.06) y = 0.06 + (y - 0.06) * 0.3;
      if (y < -0.12) y = -0.12 + (y + 0.12) * 0.4;
      rel[g] = y;
    }
  F.blur(rel, 1);
  for (let g = 0; g < N; g++) {
    H[g] = base[g] + rel[g];
    lift[g] = grp[g] * len * 0.7;
    occ[g] = H[g] + grp[g] * len * 0.8;
  }
  for (const T of tiers) {
    T.grp = F.make(1);
    T.H = base.slice();
    const TD = F.make(),
      tm = new Uint8Array(N),
      tl = F.make(),
      o2 = F.make(-1e3);
    if (T.up) partition(F, TD, null, rng, T.x, T.z, T.R * 1.2, size * 1.1, gap * 0.9, ph + 20);
    if (!T.up) {
      T.sh = F.make(1);
      T.under = F.make();
    }
    F.each(
      (g, x, z) => {
        const dx = x - T.x,
          dz = z - T.z,
          r = Math.sqrt(dx * dx + dz * dz),
          an = Math.atan2(dz, dx),
          rr = ring(T.rad, an),
          f = sat(r / rr);
        const d = TD[g] * sstep(0.02, 0.12, rr - r);
        T.grp[g] = 1 - d;
        const rl = -relief * 0.7 * d;
        if (r < rr + 0.1) tm[g] = 1;
        let y;
        if (T.up) {
          const front = frontOf(T, dx, dz),
            root = (1 - front) * sstep(0.55, 1.0, f);
          y = base[g] + mix(T.lift * 0.7, T.lift, front) - root * (T.lift + relief + 0.04) + rl;
          y = Math.min(
            Math.max(y, Math.min(base[g] + 0.08, H[g] + T.th + 0.03) - (1 - sstep(0.4, 0.9, front))),
            H[g] + 0.17,
          );
          if (r < rr) {
            occ[g] = Math.max(occ[g], y + (1 - d) * len * 0.6);
            o2[g] = y + (1 - d) * len * 0.6;
            tl[g] = (1 - d) * len * 0.5;
          }
        } else {
          const out = Math.sqrt(x * x + z * z) - ring(rad, Math.atan2(z, x));
          y = base[g] + T.lift + 0.03 * sstep(-0.1, 0.25, out) - 0.05 * sstep(0, -0.3, out) + rl;
          T.under[g] = sstep(0.14, -0.04, out);
          T.sh[g] = 1 - 0.8 * sstep(0.12, -0.02, out);
        }
        T.H[g] = y;
      },
      T.x,
      T.z,
      T.R * 1.6,
    );
    if (T.up) [T.sh, T.sh2] = F.shadow(T.H, tl, o2, sun, clamp(size * 0.5, 0.1, 0.25), 3.0, tm);
    else T.sh2 = T.sh;
  }
  const [sh, sh2] = F.shadow(H, lift, occ, sun, clamp(size * 0.5, 0.1, 0.25), 2.6, mask);
  Object.assign(S, {
    nearK,
    F,
    O,
    base,
    baseAt: S.base,
    grp,
    H,
    sh,
    sh2,
    under,
    tiers,
    relief,
    size,
    gap,
    ph,
    big,
    lipT: clamp(0.035 + 0.025 * R, 0.038, 0.07) * (0.5 + 0.5 * st),
    tierD,
  });
  const cs = clamp(Math.sqrt(S.area / Math.max(1, spikes.length)) * 1.5, 0.06, 0.25);
  const tn = Math.ceil((2 * F.o) / cs) + 1,
    TG = new Int32Array(tn * tn).fill(-1);
  spikes.forEach((L, q) => {
    const i = clamp(((L.C[0] - S.cx + F.o) / cs) | 0, 0, tn - 1),
      j = clamp(((L.C[2] - S.cz + F.o) / cs) | 0, 0, tn - 1);
    TG[j * tn + i] = q;
  });
  for (let p = 0; p < 3; p++) {
    const C = TG.slice();
    for (let j = 1; j < tn - 1; j++)
      for (let i = 1; i < tn - 1; i++) {
        const g = j * tn + i;
        if (C[g] >= 0) continue;
        TG[g] = Math.max(C[g - 1], C[g + 1], C[g - tn], C[g + tn]);
      }
  }
  S.tpl = (x, z) => {
    const q = TG[clamp(((z + F.o) / cs) | 0, 0, tn - 1) * tn + clamp(((x + F.o) / cs) | 0, 0, tn - 1)];
    return q >= 0 ? spikes[q] : null;
  };
  return S;
}

class Field {
  constructor(ext, gs) {
    this.gs = gs;
    this.n = Math.ceil((2 * ext) / gs) + 2;
    this.o = (this.n * gs) / 2;
    this.inv = 1 / gs;
  }
  make(v = 0) {
    const A = new Float32Array(this.n * this.n);
    return v ? A.fill(v) : A;
  }
  at(A, x, z) {
    const n = this.n;
    let fx = (x + this.o) * this.inv,
      fz = (z + this.o) * this.inv;
    fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      g = j * n + i,
      tx = fx - i,
      tz = fz - j;
    return (A[g] * (1 - tx) + A[g + 1] * tx) * (1 - tz) + (A[g + n] * (1 - tx) + A[g + n + 1] * tx) * tz;
  }
  each(fn, cx = 0, cz = 0, R = 1e9) {
    const n = this.n,
      i0 = Math.max(0, Math.floor((cx - R + this.o) * this.inv)),
      i1 = Math.min(n - 1, Math.ceil((cx + R + this.o) * this.inv));
    const j0 = Math.max(0, Math.floor((cz - R + this.o) * this.inv)),
      j1 = Math.min(n - 1, Math.ceil((cz + R + this.o) * this.inv));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) fn(j * n + i, i * this.gs - this.o, j * this.gs - this.o);
  }
  span(cx, cz, R) {
    const n = this.n;
    return [
      Math.max(0, Math.floor((cx - R + this.o) * this.inv)),
      Math.min(n - 1, Math.ceil((cx + R + this.o) * this.inv)),
      Math.max(0, Math.floor((cz - R + this.o) * this.inv)),
      Math.min(n - 1, Math.ceil((cz + R + this.o) * this.inv)),
    ];
  }
  blur(A, passes) {
    const n = this.n,
      B = A.slice();
    for (let p = 0; p < passes; p++) {
      for (let j = 1; j < n - 1; j++)
        for (let i = 1; i < n - 1; i++) {
          const g = j * n + i;
          B[g] = 0.4 * A[g] + 0.15 * (A[g - 1] + A[g + 1] + A[g - n] + A[g + n]);
        }
      A.set(B);
    }
    return A;
  }
  shadow(H, lift, Occ, sun, reach, k, mask) {
    const n = this.n,
      out = this.make(1),
      out2 = this.make(1),
      l = Math.hypot(sun[0], sun[2]) || 1,
      dx = sun[0] / l,
      dz = sun[2] / l;
    const slope = sun[1] / Math.max(l, 0.05) / k,
      steps = clamp(Math.ceil(reach / (this.gs * 1.5)), 3, 10);
    const off = new Int32Array(steps),
      rise = new Float32Array(steps);
    for (let q = 0; q < steps; q++) {
      const d = ((q + 1) / steps) * reach;
      off[q] = Math.round(dz * d * this.inv) * n + Math.round(dx * d * this.inv);
      rise[q] = d * slope;
    }
    const N = n * n;
    for (let g = 0; g < N; g++) {
      if (mask && !mask[g]) continue;
      const h = H[g];
      let s = -1;
      for (let q = 0; q < steps; q++) {
        const o = g + off[q];
        if (o < 0 || o >= N) break;
        const over = Occ[o] - h - rise[q];
        if (over > s) s = over;
      }
      out[g] = 1 - sstep(0.004, 0.04, s);
      out2[g] = 1 - sstep(0.004, 0.04, s - lift[g]);
    }
    return [this.blur(out, 1), this.blur(out2, 1)];
  }
}

function finger(O, M, L, x, y, z, dx, dy, dz, len, r, sides, rings, rot, cav0, cav1, sun0, sun1, own, qx, qz, maps) {
  const l = Math.hypot(dx, dy, dz) || 1;
  dx /= l;
  dy /= l;
  dz /= l;
  let bx = dz,
    by = 0,
    bz = -dx;
  let bl = Math.hypot(bx, bz);
  if (bl < 0.1) {
    bx = 1;
    bz = 0;
    bl = 1;
  }
  bx /= bl;
  bz /= bl;
  const d = bx * dx + bz * dz;
  bx -= dx * d;
  by -= dy * d;
  bz -= dz * d;
  bl = Math.hypot(bx, by, bz);
  bx /= bl;
  by /= bl;
  bz /= bl;
  const cx = dy * bz - dz * by,
    cy = dz * bx - dx * bz,
    cz = dx * by - dy * bx;
  const v0 = O.nv,
    rad8 = Math.max(2, s8(r / 0.06));
  let gx = qx + dx * 0.35,
    gy = 1,
    gz = qz + dz * 0.35;
  const gl = Math.hypot(gx, gy, gz);
  gx /= gl;
  gy /= gl;
  gz /= gl;
  const body = Math.max(len - r * 0.6, len * 0.5);
  const g8x = s8(gx),
    g8y = s8(gy),
    g8z = s8(gz);
  while (v0 + rings * sides + 1 > O.cap) O.alloc(O.cap * 2);
  const CS = FCS;
  for (let i = 0; i < sides; i++) {
    const an = (i / sides) * TAU + rot;
    CS[i * 2] = Math.cos(an);
    CS[i * 2 + 1] = Math.sin(an);
  }
  const { F, S, W, A, XW } = O;
  for (let k = 0; k < rings; k++) {
    const f = rings === 1 ? 0 : k / (rings - 1);
    const o = body * f,
      rr = r * (rings === 1 ? 1.05 : k === rings - 1 ? 0.82 : k === 0 ? 1.08 : 1.0),
      upw = rings === 1 ? 0.7 : 0.5 + 0.6 * f,
      inv = 1 / Math.hypot(1, upw);
    const first = f > 0 ? O.mixv(M, L.a, L.b, f * 0.75, false) : O.add(M, L.a),
      b0 = first * 32;
    S[b0 + 24] = g8x;
    S[b0 + 25] = g8y;
    S[b0 + 26] = g8z;
    S[b0 + 27] = rad8;
    O.light(first, mix(cav0, cav1, f * 0.7), mix(sun0, sun1, f * 0.7), maps, own);
    const q0 = first * 8,
      w3 = W[q0 + 3] & 0xff000000,
      w4 = W[q0 + 4],
      w5 = W[q0 + 5],
      w6 = W[q0 + 6],
      w7 = W[q0 + 7],
      xw = XW[first];
    const ox = x + dx * o,
      oy = y + dy * o,
      oz = z + dz * o,
      ux = dx * upw,
      uy = dy * upw,
      uz = dz * upw;
    for (let i = 0; i < sides; i++) {
      const ca = CS[i * 2],
        sa = CS[i * 2 + 1];
      const ex = bx * ca + cx * sa,
        ey = by * ca + cy * sa,
        ez = bz * ca + cz * sa;
      const id = first + i,
        q = id * 8,
        b = id * 32;
      if (i) {
        W[q + 3] = w3;
        W[q + 4] = w4;
        W[q + 5] = w5;
        W[q + 6] = w6;
        W[q + 7] = w7;
        XW[id] = xw;
      }
      A[id * 3] = F[q] = ox + ex * rr;
      A[id * 3 + 1] = F[q + 1] = oy + ey * rr;
      A[id * 3 + 2] = F[q + 2] = oz + ez * rr;
      S[b + 12] = s8((ex + ux) * inv);
      S[b + 13] = s8((ey + uy) * inv);
      S[b + 14] = s8((ez + uz) * inv);
    }
    O.nv = first + sides;
  }
  const t = O.add(M, L.b);
  O.pos(t, x + dx * len, y + dy * len, z + dz * len);
  O.anc(t, x + dx * len, y + dy * len, z + dz * len);
  const b = t * 32;
  O.nrm(t, dx, dy, dz);
  S[b + 24] = g8x;
  S[b + 25] = g8y;
  S[b + 26] = g8z;
  S[b + 27] = rad8;
  O.light(t, mix(cav0, cav1, 1), mix(sun0, sun1, 1), maps, own);
  const need = ((rings - 1) * 6 + 3) * sides;
  while (O.ni + need > O.I.length) {
    const n = new Uint32Array(O.I.length * 2);
    n.set(O.I);
    O.I = n;
  }
  const I = O.I;
  let ni = O.ni;
  for (let k = 0; k < rings - 1; k++)
    for (let i = 0; i < sides; i++) {
      const a = v0 + k * sides + i,
        c = v0 + k * sides + (i + 1 === sides ? 0 : i + 1);
      I[ni] = a;
      I[ni + 1] = c;
      I[ni + 2] = c + sides;
      I[ni + 3] = a;
      I[ni + 4] = c + sides;
      I[ni + 5] = a + sides;
      ni += 6;
    }
  const Lr = v0 + (rings - 1) * sides;
  for (let i = 0; i < sides; i++) {
    I[ni++] = Lr + i;
    I[ni++] = Lr + (i + 1 === sides ? 0 : i + 1);
    I[ni++] = t;
  }
  O.ni = ni;
}
const FCS = new Float64Array(32);

function sites(S, surf, pitch, seed) {
  const rng = new Rng(seed),
    F = S.F,
    out = [];
  let R = 0;
  for (let i = 0; i < NS; i++) R = Math.max(R, surf.rad[i]);
  const tf = 1 / (pitch * 3.2);
  for (let z = -R, row = 0; z <= R; z += pitch * 0.87, row++) {
    for (let x = -R; x <= R; x += pitch) {
      const px = surf.x + x + (row & 1) * pitch * 0.5 + rng.sym(pitch * 0.38),
        pz = surf.z + z + rng.sym(pitch * 0.38);
      const h1 = rng.next(),
        h2 = rng.next(),
        h3 = rng.next(),
        key = rng.next();
      const dx = px - surf.x,
        dz = pz - surf.z,
        r = Math.sqrt(dx * dx + dz * dz),
        rr = ring(surf.rad, Math.atan2(dz, dx));
      if (r > rr - pitch * 0.3) continue;
      const g = F.at(surf.grp, px, pz);
      if (g < 0.35 - 0.15 * S.nearK + 0.4 * h1) continue;
      if (surf.skip && surf.skip(px, pz)) continue;
      const L = S.tpl(px, pz) || S.tpl(px * 0.8, pz * 0.8);
      if (!L) continue;
      const e = pitch * 1.5,
        gx = F.at(surf.grp, px - e, pz) - F.at(surf.grp, px + e, pz),
        gz = F.at(surf.grp, px, pz - e) - F.at(surf.grp, px, pz + e);
      const tuft = noise(px * tf + S.ph, pz * tf, 4.5);
      out.push({
        x: px,
        z: pz,
        g,
        e: rr - r,
        h1,
        h2,
        h3,
        key,
        ox: dx / (r || 1),
        oz: dz / (r || 1),
        L,
        gx,
        gz,
        tuft,
        y: F.at(surf.H, px, pz),
        sh: F.at(surf.sh, px, pz),
        sh2: F.at(surf.sh2, px, pz),
        u: surf.under ? F.at(surf.under, px, pz) : 0,
      });
    }
  }
  out.sort((a, b) => a.key - b.key);
  return out;
}

const LIP = [
  [
    [0.8, 0.12],
    [1, 0.45],
    [0.85, 0.85],
    [0, 1],
  ],
  [
    [1, 0.2],
    [0.9, 0.8],
    [0, 1],
  ],
  [
    [1, 0.4],
    [0, 1],
  ],
];

function emitSlab(ctx, O, S, budget, lvl) {
  const { M, col, K } = ctx,
    st = ctx.strength,
    F = S.F;
  const con = (K.con ?? 1) * (0.55 + 0.45 * st) * (1 - 0.45 * S.nearK);
  const hasSp = S.spikes.length >= 12;
  const close = col.dist < 4,
    near = close && lvl === 0;
  let sides = near ? 5 : lvl <= 1 ? 4 : 3,
    rings = lvl <= 1 ? 2 : 1;
  if (budget < 5000 && lvl === 0) {
    sides = 4;
    rings = 1;
  }
  const cost = sides * (2 * rings - 1);
  const spShare = hasSp ? (lvl === 0 ? 0.58 : lvl === 1 ? 0.5 : 0.42) : 0;
  const tierArea = S.tiers.reduce((s, t) => s + Math.PI * t.R * t.R, 0);
  const slabB = budget * (1 - spShare);
  const mainB = slabB * (S.area / (S.area + tierArea * 0.7));
  const e = clamp(Math.sqrt((S.area * 2.3) / Math.max(200, mainB * 0.8)), 0.012, 0.3);
  const nRim = clamp(Math.round((TAU * S.R) / (e * 0.8) / 4) * 4, 24, 400);
  const nTop = clamp(Math.round(S.R / (e * 1.05)), 4, 70);
  const maps = K.maps ?? mix(0.55, 0.9, S.nearK),
    own = K.own ?? 0;
  const fold = hasSp ? Math.min(0.5, 0.15 * lvl) * S.len0 : 0;
  const dir = S.dir,
    flip = S.flip;
  const ang = (i, n) => S.a0 + (dir * i * TAU) / n;
  const prof = LIP[Math.min(lvl, 2)];
  const topC = 0.15 + 0.2 * S.nearK;
  const lightTop = (id, x, z, src, A, boost) => {
    const g = F.at(A.grp, x, z),
      s = F.at(A.sh, x, z),
      u = A.under ? F.at(A.under, x, z) : 0;
    const lit = 0.4 + 0.6 * sstep(0.15, 0.7, sunOf(M, src));
    const cav = 1 + con * (mix(-0.8, topC, g) + boost - 0.5 * u);
    const sn = 1 + con * lit * (mix(-0.85, topC, g) + boost + (s - 1) * 0.4 - 0.55 * u);
    O.light(id, clamp(cav, 0.1, 1.9), clamp(sn, 0.06, 1.9), mix(0.3 + 0.4 * S.nearK, maps, g), 0);
  };
  const v0 = O.nv,
    i0 = O.ni;
  let prev = -1,
    pn = 0;
  const lipTop = new Float32Array(nRim),
    lipTh = new Float32Array(nRim);
  for (let j = 0; j <= nTop; j++) {
    const f = j / nTop;
    const n = j === 0 ? 1 : j >= nTop - 1 ? nRim : clamp(Math.round((nRim * f) / 4) * 4, 8, nRim);
    const start = O.nv;
    for (let i = 0; i < n; i++) {
      const an = ang(i, n),
        ca = Math.cos(an),
        sa = Math.sin(an),
        rr = ring(S.rad, an),
        r0 = ring(S.rim, an);
      const th = S.lipT * ring(S.O.thick, an) * (1 - 0.3 * ring(S.O.cleft, an)),
        inset = th * 0.22,
        rt = rr - inset,
        band = Math.min(e * 0.6, rt * 0.15);
      const r = j === nTop ? rt : (rt - band) * (j / (nTop - 1));
      const x = ca * r,
        z = sa * r;
      const dm = rr - r,
        ra = Math.max(0, mix(r, r0 - dm, sstep(0.5, 0.05, dm)));
      const fc = S.colOf(an),
        row = S.rowAt(fc, ra),
        jj = Math.min(S.top - 1, row | 0),
        ci = Math.round(fc);
      const id = O.mixv(M, S.vid(ci, jj), S.vid(ci, jj + 1), row - jj);
      let y = F.at(S.H, x, z) + fold * F.at(S.grp, x, z);
      if (j === nTop) {
        y -= th * 0.08;
        lipTop[i] = y;
        lipTh[i] = th;
      } else if (j === nTop - 1) y += th * 0.1;
      O.pos(id, S.cx + x, S.cy + y, S.cz + z);
      O.anc(id, S.cx + x, S.cy + F.at(S.base, x, z), S.cz + z);
      lightTop(id, x, z, S.vid(ci, jj), S, 0);
    }
    if (prev >= 0) stitch(O, prev, pn, start, n, flip);
    prev = start;
    pn = n;
  }
  for (let k = 0; k < prof.length; k++) {
    const start = O.nv,
      [po, pd] = prof[k],
      lastK = k === prof.length - 1;
    for (let i = 0; i < nRim; i++) {
      const an = ang(i, nRim),
        rr = ring(S.rad, an),
        th = lipTh[i],
        inset = th * 0.22;
      const r = rr - inset + inset * po - (lastK ? th * 0.3 : 0),
        y = lipTop[i] - th * pd;
      const ci = Math.round(S.colOf(an));
      const id = lastK
        ? O.mixv(M, S.vid(ci, S.lip), S.vid(ci, Math.min(S.rows, S.lip + 1)), 0.6)
        : O.mixv(M, S.vid(ci, S.top), S.vid(ci, S.lip), Math.min(1, pd * 1.6));
      const x = Math.cos(an) * r,
        z = Math.sin(an) * r;
      O.pos(id, S.cx + x, S.cy + y, S.cz + z);
      O.anc(id, S.cx + x, S.cy + y, S.cz + z);
      const cl = ring(S.O.cleft, an);
      O.light(
        id,
        clamp(1 + con * (0.12 - 0.6 * cl - 0.6 * pd * pd), 0.2, 1.8),
        clamp(1 + con * (0.1 - 0.65 * cl - 0.7 * pd * pd), 0.15, 1.8),
        maps,
        0,
      );
    }
    stitch(O, prev, pn, start, nRim, flip);
    prev = start;
    pn = nRim;
  }
  const nu0 = S.rows - S.lip,
    nu = clamp(Math.round(nu0 * (lvl === 0 ? 1.3 : 1)), 3, 10);
  const nU = clamp(Math.round(nRim / (lvl === 0 ? 3 : 2) / 4) * 4, 16, Math.max(16, S.na * 2));
  const P = (i, row, o) => {
    const j = Math.min(S.rows - 1, row | 0),
      t = row - j,
      a = S.vid(i, j) * 8,
      b = S.vid(i, j + 1) * 8;
    o[0] = mix(M.F[a], M.F[b], t) - S.cx;
    o[1] = mix(M.F[a + 1], M.F[b + 1], t) - S.cy;
    o[2] = mix(M.F[a + 2], M.F[b + 2], t) - S.cz;
    return o;
  };
  const A3 = [0, 0, 0],
    B3 = [0, 0, 0],
    C3 = [0, 0, 0];
  const nrib = Math.round(8 + S.R * 8);
  for (let k = 1; k <= nu; k++) {
    const t = k / nu,
      row = S.lip + t * nu0,
      start = O.nv,
      w = 1 - sstep(0, 0.55, t);
    for (let i = 0; i < nU; i++) {
      const an = ang(i, nU),
        fc = S.colOf(an),
        c0 = fc | 0,
        ft = fc - c0,
        ca = Math.cos(an),
        sa = Math.sin(an);
      P(c0, row, A3);
      P(c0 + 1, row, B3);
      for (let c = 0; c < 3; c++) C3[c] = mix(A3[c], B3[c], ft);
      const ri = Math.round((i / nU) * nRim) % nRim,
        rr = ring(S.rad, an),
        th = lipTh[ri];
      P(c0, S.lip, A3);
      const x = C3[0] + (ca * (rr - th * 0.5) - A3[0]) * w,
        z = C3[2] + (sa * (rr - th * 0.5) - A3[2]) * w;
      let y = C3[1] + (lipTop[ri] - th - A3[1]) * w;
      const rib = Math.max(0, Math.cos(an * nrib + 2 * noise(ca * 2 + S.ph, sa * 2, 4)));
      y -= 0.025 * S.big * st * rib * Math.sin(Math.PI * Math.min(1, t * 1.6));
      if (t < 0.6) y = Math.min(y, F.at(S.H, x, z) - th * 0.8);
      const j = Math.min(S.rows - 1, row | 0),
        ci = Math.round(fc);
      const id = O.mixv(M, S.vid(ci, j), S.vid(ci, j + 1), row - j);
      O.pos(id, S.cx + x, S.cy + y, S.cz + z);
      O.anc(id, S.cx + C3[0], S.cy + C3[1], S.cz + C3[2]);
      O.light(id, 1 + con * (0.3 * rib - 0.15) * (1 - t), 1, 0.6, 0);
    }
    stitch(O, prev, pn, start, nU, flip);
    prev = start;
    pn = nU;
  }
  normals(O, v0, O.nv, i0, O.ni, false);
  for (const T of S.tiers) {
    const tb = (slabB - mainB) * ((Math.PI * T.R * T.R) / tierArea);
    const te = clamp(Math.sqrt((Math.PI * T.R * T.R * 2.3) / Math.max(80, tb * 0.6)), 0.014, 0.3);
    const nr = clamp(Math.round((TAU * T.R) / (te * 0.75) / 4) * 4, 16, 280),
      nt = clamp(Math.round(T.R / te), 3, 36);
    const tv0 = O.nv,
      ti0 = O.ni;
    let pv = -1,
      pnn = 0;
    const LT = new Float32Array(nr),
      TH = new Float32Array(nr);
    let src = S.a;
    const srcAt = (x, z, dm) => {
      const r = Math.hypot(x, z),
        an = Math.atan2(z, x),
        r0 = ring(S.rim, an);
      const ra = Math.max(0, mix(Math.min(r, r0 * 0.8), r0 - dm, sstep(0.3, 0.03, dm)));
      const fc = S.colOf(an),
        row = S.rowAt(fc, ra),
        jj = Math.min(S.top - 1, row | 0),
        ci = Math.round(fc);
      src = S.vid(ci, jj);
      return O.mixv(M, src, S.vid(ci, jj + 1), row - jj);
    };
    const underSrc = (x, z, d) => S.vid(Math.round(S.colOf(Math.atan2(z, x))), Math.min(S.rows, S.lip + d));
    for (let j = 0; j <= nt; j++) {
      const n = j === 0 ? 1 : j >= nt - 1 ? nr : clamp(Math.round((nr * j) / nt / 4) * 4, 8, nr),
        start = O.nv;
      for (let i = 0; i < n; i++) {
        const an = ang(i, n),
          rr = ring(T.rad, an),
          th = T.th * (0.6 + 0.4 * st) * ring(T.o.thick, an),
          rt = rr - th * 0.22;
        const r = (rt * j) / nt,
          x = T.x + Math.cos(an) * r,
          z = T.z + Math.sin(an) * r;
        let y = F.at(T.H, x, z) + fold * F.at(T.grp, x, z);
        if (j === nt) {
          y -= th * 0.08;
          LT[i] = y;
          TH[i] = th;
        }
        const id = srcAt(x, z, rr - r);
        O.pos(id, S.cx + x, S.cy + y, S.cz + z);
        O.anc(id, S.cx + x, S.cy + y, S.cz + z);
        lightTop(id, x, z, src, T, T.up ? 0.05 : -0.05);
      }
      if (pv >= 0) stitch(O, pv, pnn, start, n, flip);
      pv = start;
      pnn = n;
    }
    for (let k = 0; k < prof.length; k++) {
      const start = O.nv,
        [po, pd] = prof[k],
        lastK = k === prof.length - 1;
      for (let i = 0; i < nr; i++) {
        const an = ang(i, nr),
          rr = ring(T.rad, an),
          th = TH[i],
          r = rr - th * 0.22 * (1 - po) - (lastK ? th * 0.3 : 0);
        const x = T.x + Math.cos(an) * r,
          z = T.z + Math.sin(an) * r,
          y = LT[i] - th * pd;
        const id = lastK ? O.add(M, underSrc(x, z, 1)) : srcAt(x, z, 0.005 + pd * 0.04);
        O.pos(id, S.cx + x, S.cy + y, S.cz + z);
        O.anc(id, S.cx + x, S.cy + y, S.cz + z);
        const cl = ring(T.o.cleft, an),
          u = T.under ? F.at(T.under, x, z) : 0;
        O.light(
          id,
          clamp(1 + con * (0.15 - 0.5 * cl - 0.7 * pd * pd - 0.5 * u), 0.2, 1.8),
          clamp(1 + con * (0.12 - 0.55 * cl - 0.8 * pd * pd - 0.6 * u), 0.12, 1.8),
          maps,
          0,
        );
      }
      stitch(O, pv, pnn, start, nr, flip);
      pv = start;
      pnn = nr;
    }
    const n2 = Math.max(8, Math.round(nr / 8) * 4);
    for (let k = 1; k <= 3; k++) {
      const n = k === 3 ? 1 : n2,
        start = O.nv,
        f = k === 1 ? 0.75 : k === 2 ? 0.4 : 0;
      for (let i = 0; i < n; i++) {
        const an = ang(i, n),
          r = ring(T.rad, an) * f,
          x = T.x + Math.cos(an) * r,
          z = T.z + Math.sin(an) * r;
        let y = F.at(T.H, x, z) - T.th * (1.1 + 0.5 * (1 - f));
        if (T.up) y = Math.min(y, mix(F.at(S.H, x, z) - 0.03, y, sstep(0.4, 0.75, f)));
        else y -= 0.08 * (1 - f);
        const id = O.add(M, underSrc(x, z, k > 1 ? 2 : 1));
        O.pos(id, S.cx + x, S.cy + y, S.cz + z);
        O.anc(id, S.cx + x, S.cy + y, S.cz + z);
        O.light(id, 0.45, 0.35, 0.5, 0);
      }
      stitch(O, pv, pnn, start, n, flip);
      pv = start;
      pnn = n;
    }
    normals(O, tv0, O.nv, ti0, O.ni, false);
  }
  if (!hasSp) return e;
  const want = Math.floor((budget * spShare) / cost);
  if (S.sites === undefined) {
    const up = S.tiers.find((t) => t.up);
    const surfs = [
      {
        x: 0,
        z: 0,
        rad: S.rad,
        H: S.H,
        grp: S.grp,
        sh: S.sh,
        sh2: S.sh2,
        under: S.under,
        skip: up ? (x, z) => S.tierD(up, x, z) > -0.02 && F.at(up.H, x, z) > F.at(S.H, x, z) - 0.01 : null,
        k: 0,
      },
    ];
    for (const T of S.tiers)
      surfs.push({
        x: T.x,
        z: T.z,
        rad: T.rad,
        H: T.H,
        grp: T.grp,
        sh: T.sh,
        sh2: T.sh2,
        under: T.under,
        skip: T.up
          ? (x, z) => F.at(T.H, x, z) < F.at(S.H, x, z) + 0.01
          : (x, z) => Math.hypot(x, z) < ring(S.rad, Math.atan2(z, x)) - 0.02,
        k: T.up ? 1 : -1,
      });
    const usable = (S.area + tierArea * 0.3) * 0.8;
    const dens = clamp(S.cover / 0.35, 0.5, 1.1);
    const p0 = Math.sqrt(S.area / S.spikes.length);
    const pitch = Math.max(
      close ? Math.max(0.034, p0 * 0.85) : clamp(0.0014 * ctx.fdist * 5.5, 0.038, 0.09),
      Math.sqrt((usable * 1.1) / Math.max(20, want)) / Math.sqrt(dens),
    );
    S.pitch = pitch;
    S.surfs = surfs;
    surfs.forEach((s, q) => {
      s.sites = sites(S, s, pitch, hash(col.seed | 0, q, 77));
    });
    S.sites = surfs.reduce((s, q) => s + q.sites.length, 0);
    S.want0 = Math.max(1, want);
  }
  const keep = Math.min(
    1,
    want / Math.max(1, S.sites),
    ((Math.min(1, S.want0 / Math.max(1, S.sites)) * want) / S.want0) * (lvl ? 1.3 : 1),
  );
  const grow = Math.min(2.4, 1 / Math.sqrt(Math.max(keep, 0.12)));
  const r0 = Math.min(0.045, S.pitch * mix(0.38, 0.26, S.nearK)) * (K.stout ?? 1);
  const len0 = clamp(Math.max(S.len0 * 0.9, S.pitch * 1.0), 0.03, 0.065) * (0.8 + 0.2 * st);
  for (const s of S.surfs) {
    const n = Math.floor(s.sites.length * keep),
      boost = s.k > 0 ? 0.04 : s.k < 0 ? -0.05 : 0;
    for (let q = 0; q < n; q++) {
      const p = s.sites[q],
        L = p.L;
      const edge = sstep(Math.max(0.08, S.pitch * 2.5), 0, p.e);
      const lean = 0.12 + 1.1 * edge,
        fan = 1.1 - 0.5 * S.nearK;
      const tuft = clamp(p.tuft * 1.8, -1, 1);
      const len = len0 * (1 + 0.3 * tuft) * (0.8 + 0.4 * p.h2) * (0.4 + 0.6 * p.g) * (1 + 0.1 * (grow - 1));
      const r = r0 * grow * (0.85 + 0.3 * p.h3) * (1 + 0.12 * tuft);
      const lit = 0.4 + 0.6 * sstep(0.15, 0.7, sunOf(M, L.b));
      const dk = (1 - p.g) * 0.9;
      const c0 = 1 + con * (-0.15 + boost - 0.4 * p.u - dk),
        c1 = 1 + con * (0.08 + 0.06 * tuft + boost - 0.5 * p.u - dk);
      const s0 = 1 + con * lit * (-0.2 + (p.sh - 1) * 0.35 - 0.5 * p.u - dk),
        s1 = 1 + con * lit * (0.08 + 0.06 * tuft + boost + (p.sh2 - 1) * 0.65 - 0.55 * p.u - dk);
      finger(
        O,
        M,
        L,
        S.cx + p.x,
        S.cy + p.y - r * 0.5,
        S.cz + p.z,
        p.gx * fan + p.ox * lean + (p.h1 - 0.5) * 0.35,
        1,
        p.gz * fan + p.oz * lean + (p.h3 - 0.5) * 0.35,
        len + r * 0.5,
        r,
        sides,
        rings,
        p.key * 40,
        clamp(c0, 0.15, 1.9),
        clamp(c1, 0.15, 1.9),
        clamp(s0, 0.1, 1.9),
        clamp(s1, 0.1, 1.9),
        own,
        p.gx * 0.5,
        p.gz * 0.5,
        0.8,
      );
    }
  }
  return e;
}

export function buildTable(ctx, parts, limbs) {
  const { M, col } = ctx;
  const slabs = [],
    rest = [];
  for (const p of parts) {
    const S = readSlab(col, M, p);
    if (S) slabs.push(S);
    else rest.push(p);
  }
  if (!slabs.length) return null;
  slabs.sort((a, b) => b.area - a.area);
  const spikes = slabs.map(() => []);
  const keepL = [];
  for (const L of limbs) {
    if (!L.limb) {
      keepL.push(L);
      continue;
    }
    let best = -1,
      bd = 1e9;
    slabs.forEach((S, k) => {
      const x = L.C[0] - S.cx,
        z = L.C[2] - S.cz,
        r = Math.hypot(x, z) / ring(S.rim, Math.atan2(z, x));
      if (r > 1.3) return;
      const d = Math.abs(L.C[1] - S.cy - S.base(x, z)) + r * 0.1;
      if (d < bd && d < 0.5) {
        bd = d;
        best = k;
      }
    });
    if (best >= 0) spikes[best].push(L);
    else keepL.push(L);
  }
  slabs.forEach((S, k) => {
    planSlab(ctx, S, spikes[k], k, slabs.length);
    if (spikes[k].length < 12) keepL.push(...spikes[k]);
  });
  const total = slabs.reduce((s, S) => s + S.area, 0);
  let fixed = 0;
  for (const p of rest) fixed += p.tris;
  for (const L of keepL) fixed += L.tris;
  const emit = (budget, lvl) => {
    const O = new Out(Math.min(budget + fixed, 300000) * 0.7);
    O.anchored = true;
    let e = 0;
    for (const S of slabs) e = Math.max(e, emitSlab(ctx, O, S, (budget * S.area) / total, lvl));
    const map = new Int32Array(M.n).fill(-1);
    for (const p of rest) copyPart(O, M, col.i, p, map);
    for (const L of keepL) {
      const v0 = O.nv;
      copyPart(O, M, col.i, L, map);
      for (let v = v0; v < O.nv; v++) {
        for (const S of slabs) {
          const x = O.F[v * 8] - S.cx,
            z = O.F[v * 8 + 2] - S.cz,
            r = Math.hypot(x, z),
            an = Math.atan2(z, x),
            r0 = ring(S.rim, an);
          if (r > r0 * 1.2 || Math.abs(O.F[v * 8 + 1] - S.cy - S.baseAt(x, z)) > 0.4) continue;
          const k = Math.min(1, (ring(S.rad, an) * 0.92) / r0);
          if (r > r0 * 0.4) {
            const kk = mix(1, k, sstep(0.4, 0.9, r / r0));
            O.F[v * 8] = S.cx + x * kk;
            O.F[v * 8 + 2] = S.cz + z * kk;
          }
          O.F[v * 8 + 1] = Math.min(
            O.F[v * 8 + 1],
            S.cy + S.F.at(S.H, O.F[v * 8] - S.cx, O.F[v * 8 + 2] - S.cz) - S.lipT,
          );
          break;
        }
      }
    }
    return { O, e };
  };
  const B = Math.max(500, ctx.budget - fixed);
  const top = emit(B, 0);
  const levels = [];
  let n = top.O.ni / 3,
    b = B,
    lvl = 1;
  while (n > col.tris * 1.5 && lvl <= 0) {
    b *= clamp((n * 0.5 - fixed) / Math.max(1, n - fixed), 0.25, 0.5);
    let L = emit(b, lvl),
      m = L.O.ni / 3;
    if (m > n * 0.68 || m < n * 0.4) {
      b *= clamp((n * 0.5 - fixed) / Math.max(1, m - fixed), 0.5, 1.8);
      L = emit(b, lvl);
      m = L.O.ni / 3;
    }
    if (m > n * 0.8) break;
    levels.push(L.O.pack({ err: L.e * 0.35 }));
    n = m;
    lvl++;
    if (m < col.tris * 1.25) break;
  }
  return top.O.pack({ reduce: 'auto', levels });
}
