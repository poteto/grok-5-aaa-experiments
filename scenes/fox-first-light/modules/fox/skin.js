import { buildRelax } from './deform_relax.js';
import {
  buildRig,
  chainWeights,
  axialWeights,
  chainCoord,
  chainNearest,
  chainPoint,
  clamp,
  sstep,
  mix,
} from './deform_rig.js';

export const NI = 8;

function diffuse(F, adj, n, iters, rate, pin) {
  let A = F,
    T = new Float32Array(n);
  const S = adj.start,
    L = adj.list;
  for (let it = 0; it < iters; it++) {
    for (let v = 0; v < n; v++) {
      const a = S[v],
        b = S[v + 1];
      if (a === b || (pin && pin[v])) {
        T[v] = A[v];
        continue;
      }
      let s = 0;
      for (let q = a; q < b; q++) s += A[L[q]];
      const r = rate ? rate[v] : 0.5;
      T[v] = A[v] + r * (s / (b - a) - A[v]);
    }
    [A, T] = [T, A];
  }
  if (A !== F) F.set(A);
  return F;
}

export function bindSkin(body, skel) {
  const { vertexCount: nv, skinCount: ns, data: D, partW, fixed, adj } = body;
  const B = skel.bones,
    nb = B.length,
    I = skel.index;
  const rig = buildRig(skel),
    { U, ax, limbs } = rig;
  const h = new Float32Array(ns);
  let hsum = 0,
    hcnt = 0;
  for (let v = 0; v < ns; v++) {
    const a = adj.start[v],
      b = adj.start[v + 1];
    let s = 0;
    for (let q = a; q < b; q++) {
      const u = adj.list[q] * 20,
        o = v * 20;
      s += Math.hypot(D[o] - D[u], D[o + 1] - D[u + 1], D[o + 2] - D[u + 2]);
    }
    h[v] = b > a ? s / (b - a) : 0.05 * U;
    if (partW[v * 4] > 0.5) {
      hsum += h[v];
      hcnt++;
    }
  }
  const hRef = hcnt ? hsum / hcnt : 0.05 * U;
  const iters = (r) => clamp(Math.round(2 * (r / hRef) ** 2), 2, 160);
  const rate = new Float32Array(ns);
  for (let v = 0; v < ns; v++) rate[v] = 0.6 * clamp((hRef / Math.max(h[v], 1e-5)) ** 2, 0.25, 1.3);
  const S = new Float32Array(ns),
    off = new Float32Array(ns);
  const sHead = ax.at[ax.iHead],
    sNeck = ax.at[ax.iNeck];
  for (let v = 0; v < ns; v++) S[v] = chainCoord(ax, D[v * 20], D[v * 20 + 1], 2 * U);
  diffuse(S, adj, ns, iters(0.12 * U), rate);
  for (let v = 0; v < ns; v++) {
    const c = chainPoint(ax, S[v]);
    let i = 0;
    while (i < ax.n - 1 && S[v] > ax.at[i + 1]) i++;
    const d = ax.dir[i];
    off[v] = -(D[v * 20] - c[0]) * d[1] + (D[v * 20 + 1] - c[1]) * d[0];
  }
  for (let v = 0; v < ns; v++) {
    const depth = Math.max(0, -off[v]);
    const zone = sstep(sNeck - 1.2 * U, sNeck - 0.5 * U, S[v]) * sstep(sHead, sNeck + 0.2 * U, S[v]);
    S[v] -= 0.45 * Math.min(depth, 0.8 * U) * zone;
    const mid = 0.5 * (ax.at[ax.iPel + 1] + sNeck),
      half = 0.5 * (sNeck - ax.at[ax.iPel + 1]) + 0.3 * U,
      e = (S[v] - mid) / half;
    if (Math.abs(e) < 1) S[v] -= 0.5 * sstep(0.1 * U, 0.7 * U, depth) * e * half * (1 - e * e) ** 2;
  }
  const earU = skel.toHead(...B[I.earR].head)[0],
    eyeU = skel.toHead(...B[I.eyeR].head)[0];
  const rigidU = Math.max(0.12 * U, Math.min(earU, eyeU * 0.6));
  const headW = new Float32Array(ns);
  for (let v = 0; v < ns; v++) {
    const [u, w] = skel.toHead(D[v * 20], D[v * 20 + 1], D[v * 20 + 2]);
    const shift = 0.12 * U * sstep(0, -0.35 * U, w);
    headW[v] = sstep(rigidU - 0.45 * U + shift, rigidU + 0.15 * U + shift, u);
  }
  const fix = new Float32Array(nv * 4);
  const limbS = [new Float32Array(ns), new Float32Array(ns)];
  const limbM = [new Float32Array(ns), new Float32Array(ns)];
  const scapM = new Float32Array(ns);
  const near = [new Float32Array(ns * 2), new Float32Array(ns * 2)],
    nn = [0, 0];
  for (let g = 0; g < 2; g++)
    for (let v = 0; v < ns; v++) {
      chainNearest(limbs[g * 2].chain, D[v * 20], D[v * 20 + 1], nn);
      near[g][v * 2] = nn[0];
      near[g][v * 2 + 1] = nn[1];
    }
  for (let g = 0; g < 2; g++) {
    const L = limbs[g * 2],
      ch = L.chain,
      R = L.P[0],
      J = L.P[1],
      len0 = ch.len[0];
    const zr = Math.abs(R[2]);
    let thick = 0,
      tn = 0;
    for (let v = 0; v < ns; v++) {
      const x = D[v * 20],
        y = D[v * 20 + 1],
        sn = near[g][v * 2 + 1];
      let s = chainCoord(ch, x, y, 3 * U);
      if (sn > 0 && sn < ch.total && Math.abs(s - sn) > 0.5 * U) s = sn;
      limbS[g][v] = s;
      const t = sn / len0;
      if (partW[v * 4 + 2 + g] > 0.8 && t > 0.6 && t < 1.0) {
        thick += near[g][v * 2];
        tn++;
      }
    }
    thick = clamp(tn > 10 ? (thick / tn) * 1.6 : 0.25 * U, 0.15 * U, 0.35 * U);
    for (let v = 0; v < ns; v++) {
      const x = D[v * 20],
        y = D[v * 20 + 1],
        az = Math.abs(D[v * 20 + 2]);
      const m = partW[v * 4 + 2 + g],
        mo = partW[v * 4 + 3 - g],
        s = limbS[g][v];
      const dist = near[g][v * 2],
        other = near[1 - g][v * 2];
      const mine = (1 - sstep(0.1, 0.5, mo)) * sstep(-0.2 * U, 0.2 * U, other - dist);
      const along = ((x - R[0]) * ch.dir[0][0] + (y - R[1]) * ch.dir[0][1]) / len0;
      const t = near[g][v * 2 + 1] > len0 ? Math.max(along, s / len0) : along;
      let across = -(x - R[0]) * ch.dir[0][1] + (y - R[1]) * ch.dir[0][0];
      if (ch.dir[0][1] > 0) across = -across;
      const toward = g === 0 ? -across : across;
      const ramp = g === 0 ? sstep(0.05, 0.85, t) : sstep(-0.2, 0.7, t);
      const reach = toward > 0 ? thick * (g === 0 ? 1.3 : 1.6) : thick * 1.3;
      const env = sstep(reach * 1.8, reach * 0.8, dist) * mine;
      const own = Math.max(m, env * (g === 0 ? 0.25 : 0.6) * sstep(0.2, 0.65, t));
      const web = mix(
        1,
        g === 0 ? sstep(0.48 * U, 0.12 * U, toward) : sstep(0.62 * U, 0.22 * U, toward),
        sstep(1.5, 1.0, t),
      );
      let w = own * ramp * web;
      const side = sstep(0.0, 0.6 * zr, az),
        mm = sstep(0.2, 0.6, m);
      const lower =
        web *
        sstep(0.8, 1.1, t) *
        Math.max(mm * mix(side, 1, sstep(J[1], J[1] - 0.2 * U, y)), sstep(thick * 1.5, thick, dist) * mine * side);
      const below = sstep(J[1], J[1] - 0.3 * U, y) * Math.max(mm, sstep(0.6 * U, 0.4 * U, dist) * mine);
      const dorsal = sstep(0.2 * U, -0.1 * U, off[v]);
      w = Math.max(w * side * dorsal, lower, below);
      limbM[g][v] = w;
      if (mine > 0.5 && (g === 1) === x < 0.5 * (limbs[0].P[0][0] + limbs[2].P[0][0])) {
        const sg = D[v * 20 + 2] < 0 ? -1 : 1,
          d0 = ch.dir[0],
          fx = -d0[1],
          fy = d0[0];
        fix[v * 4 + 3] = limbs[g * 2 + (sg < 0 ? 1 : 0)].chain.bones[0];
        const lat = sstep(0.3 * zr, 1.2 * zr, az),
          nearB = sstep(0.75 * U, 0.35 * U, dist);
        if (g === 1) {
          const mid = Math.exp(-(((along - 0.5) / 0.42) ** 2)) * nearB;
          const front = sstep(0.0, 0.25 * U, across),
            back = sstep(0.0, 0.3 * U, -across);
          const push = (0.08 * front - 0.14 * back) * U * mid;
          const kx = x - J[0],
            ky = y - J[1],
            kr = Math.hypot(kx, ky) || 1e-6;
          const knee = (0.07 * U * sstep(0.45 * U, 0.12 * U, kr) * sstep(0, 0.2 * U, kx)) / kr;
          const slack =
            sstep(0.15 * U, 0.45 * U, -across) *
            sstep(0.75, 0.3, along) *
            sstep(-0.2, 0.2, along) *
            sstep(0.9 * U, 0.6 * U, dist);
          fix[v * 4] = fx * push + 0.05 * U * slack - kx * knee;
          fix[v * 4 + 1] = fy * push + 0.07 * U * slack - ky * knee;
          fix[v * 4 + 2] = sg * 0.13 * U * mid * lat;
        } else {
          fix[v * 4 + 3] = limbs[sg < 0 ? 1 : 0].chain.bones[1];
          const alongK = sstep(0.1, 0.6, along) * sstep(1.6, 1.1, t);
          const back = sstep(0.0, 0.22 * U, -across) * sstep(0.6 * U, 0.35 * U, dist) * alongK;
          const front =
            sstep(0.0, 0.15 * U, across) *
            sstep(0.5 * U, 0.25 * U, dist) *
            sstep(-0.2, 0.2, along) *
            sstep(0.9, 0.5, along);
          const push = (0.07 * back - 0.04 * front) * U;
          const ex = x - J[0],
            ey = y - J[1],
            r = Math.hypot(ex, ey) || 1e-6;
          const e = sstep(0.4 * U, 0.1 * U, r) * sstep(0.05 * U, -0.15 * U, ex);
          fix[v * 4] = fx * push + 0.03 * U * e;
          fix[v * 4 + 1] = fy * push + 0.01 * U * e;
          fix[v * 4 + 2] = -sg * 0.025 * U * lat * nearB * sstep(0.0, 0.5, along) * sstep(1.4, 1.0, t);
        }
      }
      if (g === 0) {
        const sc = B[L.scap],
          dx = sc.tail[0] - sc.head[0],
          dy = sc.tail[1] - sc.head[1];
        const u = clamp(((x - sc.head[0]) * dx + (y - sc.head[1]) * dy) / (dx * dx + dy * dy), 0, 1);
        const d = Math.hypot(x - sc.head[0] - dx * u, y - sc.head[1] - dy * u);
        scapM[v] =
          0.6 *
          sstep(0.5 * U, 0.15 * U, d) *
          sstep(0.1 * zr, 0.9 * zr, az) *
          sstep(-0.1, 0.6, u) *
          sstep(0.3 * U, 0.0, off[v]);
      }
    }
    diffuse(limbM[g], adj, ns, iters(0.22 * U), rate);
    for (let v = 0; v < ns; v++) {
      const y = D[v * 20 + 1],
        az = Math.abs(D[v * 20 + 2]);
      limbM[g][v] *= mix(0.6 + 0.4 * sstep(0, 0.6 * zr, az), 1, sstep(J[1], J[1] - 0.3 * U, y));
    }
    diffuse(limbS[g], adj, ns, iters(0.06 * U), rate);
  }
  diffuse(scapM, adj, ns, iters(0.12 * U), rate);
  const W = new Float32Array(nv * nb);
  const bi = new Uint16Array(nv * NI),
    bw = new Float32Array(nv * NI);
  const ctr = new Float32Array(nv * 4);
  const vol = new Float32Array(nv * 4);
  const vm = new Float32Array(ns),
    FILL = 0.13 * U;
  const tmp = new Float64Array(ax.n),
    lt = new Float64Array(4);
  const cand = [],
    cw = [];
  const put = (b, w) => {
    if (w <= 1e-5) return;
    const k = cand.indexOf(b);
    if (k >= 0) cw[k] += w;
    else {
      cand.push(b);
      cw.push(w);
    }
  };
  const store = (v) => {
    const ord = cand.map((_, i) => i).sort((a, b) => cw[b] - cw[a]);
    const cut = ord.length > NI ? Math.min(cw[ord[NI]], 0.5 * cw[ord[NI - 1]]) : 0;
    let sum = 0;
    for (let k = 0; k < NI; k++) {
      const i = ord[k];
      const w = i === undefined ? 0 : Math.max(0, cw[i] - cut);
      bi[v * NI + k] = i === undefined ? bi[v * NI] : cand[i];
      bw[v * NI + k] = w;
      sum += w;
    }
    if (sum <= 0) {
      bw[v * NI] = 1;
      sum = 1;
    }
    for (let k = 0; k < NI; k++) bw[v * NI + k] /= sum;
  };
  for (let v = 0; v < ns; v++) {
    const x = D[v * 20],
      y = D[v * 20 + 1],
      z = D[v * 20 + 2],
      o = v * nb,
      left = z < 0 ? 1 : 0;
    cand.length = cw.length = 0;
    let mf = limbM[0][v],
      mh = limbM[1][v];
    const ms = mf + mh;
    if (ms > 1) {
      mf /= ms;
      mh /= ms;
    }
    const sc = scapM[v] * (1 - mf - mh);
    const rest = 1 - mf - mh - sc;
    let cx = 0,
      cy = 0,
      cz = 0,
      rig_ = 0;
    const hw = headW[v];
    const s = S[v];
    if (rest > 1e-4) {
      axialWeights(ax, s, tmp);
      const nar = sstep(0.0, 0.2, 1 - rest);
      if (nar > 0) {
        let fc = 0;
        for (let j = 0; j < ax.n; j++) fc += j * tmp[j];
        const j0 = Math.min(ax.n - 2, Math.floor(fc)),
          fr = fc - j0;
        for (let j = 0; j < ax.n; j++) tmp[j] = mix(tmp[j], j === j0 ? 1 - fr : j === j0 + 1 ? fr : 0, nar);
      }
      const skull = rest * hw;
      for (let j = 0; j < ax.n; j++) if (tmp[j] > 0) W[o + ax.bones[j]] += rest * (1 - hw) * tmp[j];
      W[o + I.head] += skull;
      put(I.head, skull);
      const fi = clamp((s - rig.s0) / rig.ds, 0, rig.ns - 1),
        i0 = Math.min(rig.ns - 2, Math.floor(fi)),
        fr = fi - i0;
      const aw = rest * (1 - hw);
      put(nb + i0, aw * (1 - fr));
      put(nb + i0 + 1, aw * fr);
      const c = chainPoint(ax, clamp(s, 0, sHead));
      cx += c[0] * rest;
      cy += c[1] * rest;
      rig_ += rest;
    }
    {
      const g = mh > mf ? 1 : 0,
        ch = limbs[g * 2].chain;
      const low = sstep(0.1 * U, -0.6 * U, off[v]);
      vm[v] = low * (1 - hw) * (1 - Math.min(1, mf + mh) * (0.25 + 0.75 * sstep(0.6, 1.2, limbS[g][v] / ch.len[0])));
      vol[v * 4] = 0;
      vol[v * 4 + 1] = -FILL;
      vol[v * 4 + 2] = clamp(z / (0.4 * U), -1, 1) * 0.25 * FILL;
      vol[v * 4 + 3] = nb + rig.ns + clamp(Math.round((s - rig.s0) / rig.ds), 0, rig.ns - 1);
      const sP = ax.at[ax.iPel];
      if (s < sP + 0.3 * U && s > sP - 1.1 * U) {
        const c = chainPoint(ax, clamp(s, 0, sHead)),
          dx = x - c[0],
          dy = y - c[1],
          dl = Math.hypot(dx, dy) || 1e-6;
        const top = sstep(-0.05 * U, 0.2 * U, off[v]);
        vm[v] =
          0.7 *
          top *
          (1 - Math.min(1, mf + mh)) *
          sstep(sP + 0.3 * U, sP + 0.05 * U, s) *
          sstep(sP - 1.1 * U, sP - 0.7 * U, s);
        vol[v * 4] = (dx / dl) * FILL;
        vol[v * 4 + 1] = (dy / dl) * FILL;
        vol[v * 4 + 2] = clamp(z / (0.3 * U), -1, 1) * 0.2 * FILL;
      }
    }
    if (sc > 1e-4) {
      const L = limbs[left];
      W[o + L.scap] += sc;
      put(L.scap, sc);
      const p = B[L.scap].head;
      cx += p[0] * sc;
      cy += p[1] * sc;
      cz += p[2] * sc;
      rig_ += sc * 0.7;
    }
    for (let g = 0; g < 2; g++) {
      const m = g ? mh : mf;
      if (m <= 1e-4) continue;
      const L = limbs[g * 2 + left],
        ch = L.chain,
        ls = limbS[g][v];
      chainWeights(ch, ls, lt);
      const cross = 0.5 * (1 - sstep(0, 0.35 * Math.abs(L.P[0][2]), Math.abs(z)));
      const O = limbs[g * 2 + 1 - left].chain;
      for (let j = 0; j < 4; j++)
        if (lt[j] > 0) {
          W[o + ch.bones[j]] += m * lt[j] * (1 - cross);
          put(ch.bones[j], m * lt[j] * (1 - cross));
          if (cross > 0) {
            W[o + O.bones[j]] += m * lt[j] * cross;
            put(O.bones[j], m * lt[j] * cross);
          }
        }
      const c = chainPoint(ch, clamp(ls, 0, ch.total));
      const toRoot = 1 - sstep(0.6, 1.0, m);
      const R = L.P[0];
      cx += mix(c[0], R[0], toRoot * 0.6) * m;
      cy += mix(c[1], R[1], toRoot * 0.6) * m;
      cz += R[2] * m;
      rig_ += m * mix(g ? 0.75 : 0.6, 0.9, sstep(1.5, 1.85, ls / ch.len[0]) * sstep(2.9, 2.6, ls / ch.len[0]));
    }
    const lm = mf + mh;
    if (lm > 0 && lm < 1) {
      const R = limbs[(mh > mf ? 2 : 0) + left].P[0],
        k = sstep(0, 0.5, lm) * 0.7;
      cx = mix(cx, R[0], k);
      cy = mix(cy, R[1], k);
      cz = mix(cz, R[2], k);
    }
    ctr[v * 4] = cx;
    ctr[v * 4 + 1] = cy;
    ctr[v * 4 + 2] = cz;
    ctr[v * 4 + 3] = rig_;
    store(v);
  }
  for (let k = 0; k < 4; k++) {
    const f = new Float32Array(ns);
    for (let v = 0; v < ns; v++) f[v] = ctr[v * 4 + k];
    diffuse(f, adj, ns, iters(0.08 * U), rate);
    for (let v = 0; v < ns; v++) ctr[v * 4 + k] = f[v];
  }
  for (let k = 0; k < 3; k++) {
    const f = new Float32Array(ns);
    for (let v = 0; v < ns; v++) f[v] = fix[v * 4 + k];
    diffuse(f, adj, ns, iters(0.14 * U), rate);
    for (let v = 0; v < ns; v++) fix[v * 4 + k] = fix[v * 4 + 3] ? f[v] : 0;
  }
  diffuse(vm, adj, ns, iters(0.22 * U), rate);
  for (let v = 0; v < ns; v++) for (let k = 0; k < 3; k++) vol[v * 4 + k] *= vm[v];
  const setFixed = (v) => {
    W.fill(0, v * nb, v * nb + nb);
    cand.length = cw.length = 0;
    for (const [b, w] of fixed[v])
      if (b >= 0 && b < nb && w > 0) {
        W[v * nb + b] += w;
        put(b, w);
      }
    if (!cand.length) {
      W[v * nb + I.head] = 1;
      put(I.head, 1);
    }
    store(v);
    const p = B[bi[v * NI + (bw[v * NI + 1] > 0 ? 1 : 0)]].head;
    ctr[v * 4] = p[0];
    ctr[v * 4 + 1] = p[1];
    ctr[v * 4 + 2] = p[2];
    ctr[v * 4 + 3] = 0.5;
    vol.fill(0, v * 4, v * 4 + 4);
    fix.fill(0, v * 4, v * 4 + 4);
  };
  for (let v = 0; v < nv; v++) if (fixed[v]) setFixed(v);
  const cell = 0.12 * U,
    grid = new Map();
  const key = (i, j, k) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  for (let u = 0; u < ns; u++) {
    const k = key(Math.floor(D[u * 20] / cell), Math.floor(D[u * 20 + 1] / cell), Math.floor(D[u * 20 + 2] / cell));
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(u);
  }
  const around = (x, y, z, r, fn) => {
    const ci = Math.floor(x / cell),
      cj = Math.floor(y / cell),
      ck = Math.floor(z / cell);
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++)
        for (let k = -r; k <= r; k++) {
          const l = grid.get(key(ci + i, cj + j, ck + k));
          if (l) for (const u of l) fn(u, Math.hypot(D[u * 20] - x, D[u * 20 + 1] - y, D[u * 20 + 2] - z));
        }
  };
  const src = new Int32Array(ns).fill(-1),
    gd = new Float32Array(ns).fill(1e9);
  const holdHead = new Int32Array(ns);
  const skullPart = new Uint8Array(nb);
  for (let b = 0; b < nb; b++) if (/^(head|eye|lid|ear)/.test(skel.names[b])) skullPart[b] = 1;
  const queue = [];
  for (let v = 0; v < ns; v++)
    if (fixed[v]) {
      src[v] = v;
      gd[v] = 0;
    }
  const touch = 0.07 * U;
  for (let v = ns; v < nv; v++) {
    if (!fixed[v]) continue;
    const dom = bi[v * NI];
    if (skullPart[dom] && skel.toHead(D[v * 20], D[v * 20 + 1], 0)[0] < rigidU) continue;
    around(D[v * 20], D[v * 20 + 1], D[v * 20 + 2], 1, (u, d) => {
      if (d < touch && d < gd[u] && !fixed[u]) {
        gd[u] = d;
        src[u] = v;
        holdHead[u] = skullPart[dom];
      }
    });
  }
  const anchorK = new Float32Array(ns);
  for (let v = 0; v < ns; v++)
    if (src[v] >= 0) {
      if (!fixed[v]) gd[v] = Math.max(0, gd[v] - 0.04 * U);
      queue.push(v);
    }
  queue.sort((p, q) => gd[p] - gd[q]);
  const feather = 0.14 * U,
    featherH = 0.3 * U;
  for (let qi = 0; qi < queue.length; qi++) {
    const v = queue[qi];
    for (let q = adj.start[v]; q < adj.start[v + 1]; q++) {
      const u = adj.list[q];
      if (u >= ns || fixed[u]) continue;
      const d = gd[v] + Math.hypot(D[v * 20] - D[u * 20], D[v * 20 + 1] - D[u * 20 + 1], D[v * 20 + 2] - D[u * 20 + 2]);
      if (d < (holdHead[v] ? featherH : feather) && d < gd[u] - 1e-5) {
        gd[u] = d;
        src[u] = src[v];
        holdHead[u] = holdHead[v];
        queue.push(u);
      }
    }
  }
  for (let v = 0; v < ns; v++) {
    if (src[v] < 0) continue;
    if (fixed[v]) {
      anchorK[v] = 1;
      continue;
    }
    const f = src[v],
      k = 1 - sstep(0, holdHead[v] ? featherH : feather, gd[v]);
    anchorK[v] = k;
    cand.length = cw.length = 0;
    for (let i = 0; i < NI; i++) put(bi[v * NI + i], bw[v * NI + i] * (1 - k));
    if (holdHead[v]) {
      for (let b = 0; b < nb; b++) W[v * nb + b] *= 1 - k;
      W[v * nb + I.head] += k;
      put(I.head, k);
    } else {
      let fs = 0;
      for (let b = 0; b < nb; b++) fs += W[f * nb + b];
      for (let b = 0; b < nb; b++) W[v * nb + b] = W[v * nb + b] * (1 - k) + (W[f * nb + b] / (fs || 1)) * k;
      for (let i = 0; i < NI; i++) put(bi[f * NI + i], bw[f * NI + i] * k);
      for (let c = 0; c < 4; c++) ctr[v * 4 + c] = mix(ctr[v * 4 + c], ctr[f * 4 + c], k);
    }
    store(v);
    for (let c = 0; c < 3; c++) {
      vol[v * 4 + c] *= 1 - k;
      fix[v * 4 + c] *= 1 - k;
    }
  }
  for (let v = ns; v < nv; v++) {
    if (fixed[v]) continue;
    let best = -1,
      bd = 1e9;
    for (let r = 1; r <= 6 && best < 0; r += 1)
      around(D[v * 20], D[v * 20 + 1], D[v * 20 + 2], r, (u, d) => {
        if (d < bd) {
          bd = d;
          best = u;
        }
      });
    if (best < 0) {
      W[v * nb + I.head] = 1;
      cand.length = cw.length = 0;
      put(I.head, 1);
      store(v);
      continue;
    }
    ctr.copyWithin(v * 4, best * 4, best * 4 + 4);
    vol.copyWithin(v * 4, best * 4, best * 4 + 4);
    fix.copyWithin(v * 4, best * 4, best * 4 + 4);
    const R = bd + 0.07 * U,
      nbw = [];
    let tot = 0;
    around(D[v * 20], D[v * 20 + 1], D[v * 20 + 2], Math.ceil(R / cell), (u, d) => {
      if (d < R && D[u * 20 + 2] < 0 === D[best * 20 + 2] < 0) {
        const k = (1 - (d / R) ** 2) ** 2;
        nbw.push(u, k);
        tot += k;
      }
    });
    cand.length = cw.length = 0;
    ctr.fill(0, v * 4, v * 4 + 4);
    for (let q = 0; q < nbw.length; q += 2) {
      const u = nbw[q],
        k = nbw[q + 1] / tot;
      for (let b = 0; b < nb; b++) W[v * nb + b] += W[u * nb + b] * k;
      for (let j = 0; j < NI; j++) put(bi[u * NI + j], bw[u * NI + j] * k);
      for (let c = 0; c < 4; c++) ctr[v * 4 + c] += ctr[u * 4 + c] * k;
    }
    store(v);
  }
  const mask = new Float32Array(ns);
  for (let v = 0; v < ns; v++) {
    const m = Math.min(1, limbM[0][v] + limbM[1][v]),
      g = limbM[1][v] > limbM[0][v] ? 1 : 0,
      ch = limbs[g * 2].chain;
    const t = limbS[g][v] / ch.len[0];
    const root = m > 0.01 ? sstep(1.7, 1.25, t) : 0;
    const body_ = sstep(ax.at[ax.iPel - 2], ax.at[ax.iPel - 1], S[v]) * (1 - sstep(0.5, 0.95, m));
    mask[v] = Math.max(root * sstep(0.01, 0.1, m), body_) * (1 - headW[v]) * (1 - anchorK[v]);
  }
  diffuse(mask, adj, ns, iters(0.12 * U), rate);
  for (let v = 0; v < ns; v++) mask[v] *= 1 - anchorK[v];
  const group = new Uint8Array(nb);
  for (const l of limbs) {
    for (const b of l.chain.bones) group[b] = l.li + 1;
    if (l.scap >= 0) group[l.scap] = l.li + 1;
  }
  const out = packWeights(W, nv, nb, fixed, group);
  out.deformBind = { rig, index: bi, weight: bw, center: ctr, vol, fix, NI, relax: buildRelax(body, mask, 0.1 * U) };
  return out;
}

export function packWeights(W, nv, nb, fixed, group) {
  const tot = new Float64Array(8),
    kept = new Float64Array(8);
  const skinIndex = new Uint16Array(nv * 4),
    skinWeight = new Float32Array(nv * 4);
  const bi = new Int32Array(5),
    bw = new Float64Array(5);
  for (let v = 0; v < nv; v++) {
    bi.fill(0);
    bw.fill(0);
    for (let j = 0; j < nb; j++) {
      const w = W[v * nb + j];
      if (w > bw[4]) {
        let k = 4;
        while (k > 0 && bw[k - 1] < w) {
          bw[k] = bw[k - 1];
          bi[k] = bi[k - 1];
          k--;
        }
        bw[k] = w;
        bi[k] = j;
      }
    }
    const cut = fixed && fixed[v] ? 0 : Math.min(bw[4], 0.6 * bw[3]);
    let s = 0;
    for (let k = 0; k < 4; k++) s += bw[k] = Math.max(0, bw[k] - cut);
    if (group && !fixed[v] && bw[4] > 0) {
      tot.fill(0);
      kept.fill(0);
      for (let j = 0; j < nb; j++) tot[group[j]] += W[v * nb + j];
      for (let k = 0; k < 4; k++) kept[group[bi[k]]] += bw[k];
      s = 0;
      for (let k = 0; k < 4; k++) {
        const g = group[bi[k]];
        if (kept[g] > 0) bw[k] *= tot[g] / kept[g];
        s += bw[k];
      }
      for (let i = 1; i < 4; i++)
        for (let k = i; k > 0 && bw[k] > bw[k - 1]; k--) {
          [bw[k], bw[k - 1]] = [bw[k - 1], bw[k]];
          [bi[k], bi[k - 1]] = [bi[k - 1], bi[k]];
        }
    }
    if (s <= 0) {
      bw[0] = s = 1;
    }
    for (let k = 0; k < 4; k++) {
      skinIndex[v * 4 + k] = bw[k] > 0 ? bi[k] : bi[0];
      skinWeight[v * 4 + k] = bw[k] / s;
    }
  }
  return { skinIndex, skinWeight };
}
