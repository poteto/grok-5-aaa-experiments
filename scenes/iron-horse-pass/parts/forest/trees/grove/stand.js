/*bk:*/ import * as __bk from '../../../../core/eng/brisk-forest-kept.js';
/*kb*/
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
export const KS = 4;

function blur(a, w, h, r) {
  const b = new Float32Array(w * h),
    o = new Float32Array(w * h),
    k = 1 / (2 * r + 1);
  for (let j = 0; j < h; j++) {
    const row = j * w;
    let s = 0;
    for (let i = -r; i <= r; i++) s += a[row + cl(i, 0, w - 1)];
    for (let i = 0; i < w; i++) {
      b[row + i] = s * k;
      s += a[row + Math.min(w - 1, i + r + 1)] - a[row + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < w; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += b[cl(j, 0, h - 1) * w + i];
    for (let j = 0; j < h; j++) {
      o[j * w + i] = s * k;
      s += b[Math.min(h - 1, j + r + 1) * w + i] - b[Math.max(0, j - r) * w + i];
    }
  }
  return o;
}

/*bk:export%20function%20standLight*/ function __bk_standLight /*kb*/(trees, H, all, sun) {
  const N = trees.length,
    out = new Float32Array(N * KS);
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    dx = sun[0] / hl,
    dz = sun[2] / hl;
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  for (const t of trees) {
    const u = t.x * dx + t.z * dz,
      v = t.z * dx - t.x * dz;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  u0 -= 70;
  v0 -= 70;
  u1 += 90;
  v1 += 70;
  const C = Math.max(6, Math.sqrt(((u1 - u0) * (v1 - v0)) / 4e5));
  const W = Math.ceil((u1 - u0) / C) + 1,
    R = Math.ceil((v1 - v0) / C) + 1,
    M = W * R;
  const den = new Float32Array(M),
    gs = new Float32Array(M),
    hs = new Float32Array(M),
    cn = new Float32Array(M);
  const head = new Int32Array(M).fill(-1),
    L = [];
  const own = new Map();
  trees.forEach((t, i) => own.set(t, H[i]));
  for (const t of all) {
    let h = own.get(t) ?? t.height;
    if (!(h > 3) || t.scrub || t.species === 'log' || t.species === 'snag' || t.specimen === 'B1') continue;
    const u = t.x * dx + t.z * dz - u0,
      v = t.z * dx - t.x * dz - v0,
      i = Math.floor(u / C),
      j = Math.floor(v / C);
    if (i < 0 || j < 0 || i >= W || j >= R) continue;
    const k = j * W + i,
      r = t.skip ? Math.min(t.radius || h * 0.2, h * 0.22) : h * 0.15;
    den[k] += Math.min(2.5, (3.14 * r * r) / (C * C)) * (t.species === 'larch' ? 0.8 : 1);
    gs[k] += t.y;
    hs[k] += h;
    cn[k]++;
    L.push(u, v, t.y + h, h, r, head[k]);
    head[k] = L.length / 6 - 1;
  }
  const Q = Float32Array.from(L);
  const r1 = Math.max(1, Math.round(12 / C)),
    r2 = Math.max(2, Math.round(20 / C)),
    r3 = Math.max(3, Math.round(90 / C));
  const dS = blur(den, W, R, r1),
    cB = blur(cn, W, R, r2),
    gB = blur(gs, W, R, r2),
    hB = blur(hs, W, R, r2);
  const cW = blur(cn, W, R, r3),
    gW = blur(gs, W, R, r3),
    hW = blur(hs, W, R, r3);
  const e = Math.max(2, Math.round(18 / C)),
    e3 = Math.max(4, Math.round(110 / C));
  const surf = (i, j, d) => {
    const k = cl(j, 0, R - 1) * W + cl(i, 0, W - 1);
    return cB[k] > 2e-3 ? (gB[k] + 0.8 * hB[k]) / cB[k] : d;
  };
  const wide = (i, j, d) => {
    const k = cl(j, 0, R - 1) * W + cl(i, 0, W - 1);
    return cW[k] > 2e-3 ? (gW[k] + 0.8 * hW[k]) / cW[k] : d;
  };
  const face = (gu, gv) => (-gu * hl + sun[1]) / Math.sqrt(1 + gu * gu + gv * gv);
  const reach = Math.ceil(26 / C);
  let ms = 0,
    es = 0,
    ls = 0,
    lw = 0;
  for (let n = 0; n < N; n++) {
    const t = trees[n],
      h = H[n],
      u = t.x * dx + t.z * dz - u0,
      v = t.z * dx - t.x * dz - v0,
      i = cl(Math.floor(u / C), 0, W - 1),
      j = cl(Math.floor(v / C), 0, R - 1),
      k = j * W + i;
    let s = 0,
      w = 0,
      sh = -1e4;
    const rr = Math.max(h * 0.14, 1),
      rad = cl(h * 0.8, 8, 16);
    for (let b = Math.max(0, j - 3); b <= Math.min(R - 1, j + 3); b++)
      for (let a = Math.max(0, i - 3); a <= Math.min(W - 1, i + reach); a++)
        for (let m = head[b * W + a]; m >= 0; m = Q[m * 6 + 5]) {
          const o = m * 6,
            al = Q[o] - u,
            pe = Q[o + 1] - v,
            d = Math.sqrt(al * al + pe * pe);
          if (d < 0.3) continue;
          if (d < rad) {
            const wt = (1 - d / rad) * Q[o + 3];
            s += Q[o + 2] * wt;
            w += wt;
          }
          if (al < 1 || al > 26) continue;
          const cr = Q[o + 4] + rr * 0.6,
            ap = Math.abs(pe);
          if (ap > cr) continue;
          const y = Q[o + 2] - Q[o + 3] * (0.05 + (0.4 * ap) / cr) - al * 0.8;
          if (y > sh) sh = y;
        }
    const closed = 1 - Math.exp(-dS[k] * 1.6);
    const line = cl((sh - t.y) / h, 0, 1);
    const ex = w > 1 ? cl((t.y + h - s / w) / Math.max(5, h * 0.5), -2, 2) : 0.4;
    const g0 = surf(i, j, t.y + 0.8 * h),
      g3 = wide(i, j, g0);
    const f1 = face(
      (surf(i + e, j, g0) - surf(i - e, j, g0)) / (2 * e * C),
      (surf(i, j + e, g0) - surf(i, j - e, g0)) / (2 * e * C),
    );
    const f3 = face(
      (wide(i + e3, j, g3) - wide(i - e3, j, g3)) / (2 * e3 * C),
      (wide(i, j + e3, g3) - wide(i, j - e3, g3)) / (2 * e3 * C),
    );
    const inc = f1 - 0.75 * f3 + 0.01 * cl(g0 - g3, -15, 15);
    out[n * KS] = line;
    out[n * KS + 1] = ex;
    out[n * KS + 2] = inc;
    out[n * KS + 3] = closed;
    ms += inc;
    es += ex * closed;
    ls += line * closed;
    lw += closed;
  }
  const mm = ms / Math.max(1, N),
    me = es / Math.max(1e-3, lw),
    ml = ls / Math.max(1e-3, lw);
  let ve = 0,
    vm = 0;
  for (let n = 0; n < N; n++) {
    ve += (out[n * KS + 1] - me) ** 2 * out[n * KS + 3];
    vm += (out[n * KS + 2] - mm) ** 2;
  }
  const se = 0.55 / Math.max(0.2, Math.sqrt(ve / Math.max(1e-3, lw))),
    sm = 0.55 / Math.max(0.06, Math.sqrt(vm / Math.max(1, N)));
  for (let n = 0; n < N; n++) {
    out[n * KS] -= ml;
    out[n * KS + 1] = cl((out[n * KS + 1] - me) * se, -1, 1);
    out[n * KS + 2] = cl((out[n * KS + 2] - mm) * sm, -1, 1);
  }
  return out;
}

export function groups(trees, sun, size = 17) {
  const N = trees.length,
    out = new Float32Array(N * 4),
    hl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / hl,
    sz = sun[2] / hl;
  const h = (i, j, k) => {
    let a = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1442695041);
    a = Math.imul(a ^ (a >>> 13), 1274126177);
    return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
  };
  const off = new Float32Array(N * 2),
    acc = new Map(),
    id = new Array(N),
    seam = new Float32Array(N).fill(-1),
    laid = new Uint8Array(N);
  const byW = new Map();
  let shared = 0;
  trees.forEach((t, n) => {
    if (!t.dress || !Number.isFinite(t.warm) || !t.warm) return;
    const k = Math.round((t.species === 'larch' ? t.warm / 2 : t.warm / 1.8) * 1e6);
    let l = byW.get(k);
    if (!l) byW.set(k, (l = []));
    else shared++;
    l.push(n);
  });
  const own = new Int32Array(N).fill(-1);
  if (shared > N * 0.2) {
    let g = 0;
    for (const l of byW.values()) {
      if (l.length > 120) continue;
      for (const n of l) {
        if (own[n] >= 0) continue;
        own[n] = g;
        const st = [n];
        while (st.length) {
          const a = trees[st.pop()];
          for (const m of l)
            if (own[m] < 0 && Math.hypot(trees[m].x - a.x, trees[m].z - a.z) < 14) {
              own[m] = g;
              st.push(m);
            }
        }
        g++;
      }
    }
  }
  for (let n = 0; n < N; n++) {
    const t = trees[n],
      named = t.clump ?? t.grp;
    let key,
      bi = 0,
      bj = 0;
    if (named != null) {
      key = 'n' + named;
      bi = +named || n;
      bj = 7919;
      laid[n] = 1;
    } else if (own[n] >= 0) {
      key = 'w' + own[n];
      bi = own[n];
      bj = 104729;
      laid[n] = 1;
    } else {
      const x = (t.x + 5 * Math.sin(t.z * 0.09 + 1.3) + 3 * Math.sin(t.x * 0.21 + t.z * 0.17)) / size,
        z = (t.z + 5 * Math.sin(t.x * 0.08 + 4.1) + 3 * Math.sin(t.z * 0.23 - t.x * 0.13)) / size;
      const ci = Math.floor(x),
        cj = Math.floor(z);
      let d1 = 9,
        d2 = 9;
      for (let j = cj - 1; j <= cj + 1; j++)
        for (let i = ci - 1; i <= ci + 1; i++) {
          const d = Math.hypot(i + 0.1 + 0.8 * h(i, j, 1) - x, j + 0.1 + 0.8 * h(i, j, 2) - z) - 0.25 * h(i, j, 3);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            bi = i;
            bj = j;
          } else if (d < d2) d2 = d;
        }
      key = bi + ',' + bj;
      seam[n] = 1 - cl((d2 - d1) / 0.25, 0, 1);
    }
    id[n] = key;
    let a = acc.get(key);
    if (!a) acc.set(key, (a = [0, 0, 0, bi, bj, 0]));
    a[0] += t.x;
    a[1] += t.z;
    a[2]++;
  }
  for (const a of acc.values()) {
    a[0] /= a[2];
    a[1] /= a[2];
  }
  for (let n = 0; n < N; n++) {
    const a = acc.get(id[n]);
    a[5] = Math.max(a[5], Math.hypot(trees[n].x - a[0], trees[n].z - a[1]));
  }
  const MS = size * 2.2,
    memo = new Map();
  const mass = (px, pz) => {
    const key = px + ',' + pz;
    let o = memo.get(key);
    if (o) return o;
    const x = px / MS,
      z = pz / MS,
      ci = Math.floor(x),
      cj = Math.floor(z);
    let d1 = 9,
      d2 = 9,
      b = null;
    for (let j = cj - 1; j <= cj + 1; j++)
      for (let i = ci - 1; i <= ci + 1; i++) {
        const cx = i + 0.15 + 0.7 * h(i, j, 21),
          cz = j + 0.15 + 0.7 * h(i, j, 22),
          d = Math.hypot(cx - x, cz - z);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          b = [cx * MS, cz * MS, MS * 0.55, h(i, j, 23) * 2 - 1, 0];
        } else if (d < d2) d2 = d;
      }
    b[4] = 1 - cl((d2 - d1) / 0.3, 0, 1);
    memo.set(key, b);
    return b;
  };
  for (let n = 0; n < N; n++) {
    const t = trees[n],
      a = acc.get(id[n]),
      dx = t.x - a[0],
      dz = t.z - a[1],
      r = Math.max(4, a[5]);
    let ph = h(a[3], a[4], 5),
      v = h(a[3], a[4], 6) * 2 - 1,
      sm = seam[n];
    if (laid[n]) {
      if (Number.isFinite(t.warm)) ph = cl(0.5 + t.warm / 1.8, 0, 1);
      v *= 0.8;
      sm = cl((Math.hypot(dx, dz) / r - 0.6) / 0.4, 0, 1);
    }
    out[n * 4] = ph;
    out[n * 4 + 2] = a[2] < 3 ? 0 : sm;
    out[n * 4 + 3] = a[2] < 3 ? 0 : cl((dx * sx + dz * sz) / r, -1, 1);
    const M = mass(a[0], a[1]);
    const mx = (t.x - M[0]) / M[2],
      mz = (t.z - M[1]) / M[2];
    off[n * 2] = cl((0.45 * dx) / r + 0.8 * mx, -1, 1);
    off[n * 2 + 1] = cl((0.45 * dz) / r + 0.8 * mz, -1, 1);
    out[n * 4 + 1] = cl(0.5 * v + 0.8 * M[3], -1, 1);
    out[n * 4 + 2] = Math.max(out[n * 4 + 2] * 0.8, M[4]);
  }
  out.off = off;
  return out;
}
/*bk:*/
export function standLight(...a) {
  return __bk.call('light', __bk_standLight, a);
}
/*kb*/
