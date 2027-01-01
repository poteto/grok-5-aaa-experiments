export const pixelsPerUnit = (height, fovY) => height / (2 * Math.tan(fovY / 2));

export function frustum(m, out = new Float32Array(16)) {
  let k = 0;
  for (const i of [0, 1])
    for (const s of [1, -1]) {
      const a = m[3] + s * m[i],
        b = m[7] + s * m[4 + i],
        c = m[11] + s * m[8 + i],
        d = m[15] + s * m[12 + i],
        l = Math.hypot(a, b, c) || 1;
      out[k++] = a / l;
      out[k++] = b / l;
      out[k++] = c / l;
      out[k++] = d / l;
    }
  return out;
}

export function proj(F, p, e, ex, ey, ez, near, k) {
  const dx = F[p] - ex,
    dy = F[p + 1] - ey,
    dz = F[p + 2] - ez;
  let d = Math.sqrt(dx * dx + dy * dy + dz * dz) - F[p + 3];
  if (d < near) d = near;
  return (e / d) * k;
}

export function tables(H) {
  if (H._t) return H._t;
  if (!H.u32) H.u32 = new Uint32Array(H.data.buffer, H.data.byteOffset, H.data.length);
  const n = H.groups,
    F = H.data;
  let gtab = H.gtab;
  const rep = new Int32Array(n).fill(-1);
  const pc = new Int32Array(n + 1);
  for (let c = 0; c < H.count; c++) {
    const g = H.group[c];
    if (g < 0) continue;
    if (rep[g] < 0) rep[g] = c;
    if (H.pgroup[c] >= 0) pc[g + 1]++;
  }
  for (let g = 0; g < n; g++) pc[g + 1] += pc[g];
  const par = new Int32Array(pc[n]),
    fill = pc.slice(0, n),
    pn = new Int32Array(n);
  for (let c = 0; c < H.count; c++) {
    const g = H.group[c],
      pg = H.pgroup[c];
    if (g < 0 || pg < 0) continue;
    let dup = false;
    for (let i = pc[g]; i < fill[g]; i++)
      if (par[i] === pg) {
        dup = true;
        break;
      }
    if (!dup) {
      par[fill[g]++] = pg;
      pn[g]++;
    }
  }
  if (!gtab) {
    gtab = new Float32Array(n * 8);
    for (let g = 0; g < n; g++) {
      const c = rep[g];
      if (c < 0) continue;
      gtab.set(F.subarray(c * 16 + 4, c * 16 + 8), g * 8);
      gtab[g * 8 + 4] = gtab[g * 8 + 7] = F[c * 16 + 12];
      gtab[g * 8 + 6] = H.level ? H.level[c] : 0;
    }
    for (let c = 0; c < H.count; c++) {
      const pg = H.pgroup[c];
      if (pg >= 0 && F[c * 16 + 12] > gtab[pg * 8 + 5]) gtab[pg * 8 + 5] = F[c * 16 + 12];
    }
  }
  let sorted = true;
  for (let g = 0; g < n && sorted; g++)
    for (let i = 0; i < pn[g]; i++)
      if (par[pc[g] + i] < g) {
        sorted = false;
        break;
      }
  const order = new Int32Array(n);
  if (sorted) for (let i = 0; i < n; i++) order[i] = n - 1 - i;
  else {
    const seen = new Uint8Array(n);
    let k = 0;
    const visit = (g) => {
      if (seen[g]) return;
      seen[g] = 1;
      for (let i = 0; i < pn[g]; i++) visit(par[pc[g] + i]);
      order[k++] = g;
    };
    for (let g = 0; g < n; g++) visit(g);
  }
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity,
    emin = Infinity;
  for (let g = 0; g < n; g++) {
    const q = g * 8,
      r = gtab[q + 3];
    if (gtab[q + 4] < emin) emin = gtab[q + 4];
    x0 = Math.min(x0, gtab[q] - r);
    y0 = Math.min(y0, gtab[q + 1] - r);
    z0 = Math.min(z0, gtab[q + 2] - r);
    x1 = Math.max(x1, gtab[q] + r);
    y1 = Math.max(y1, gtab[q + 1] + r);
    z1 = Math.max(z1, gtab[q + 2] + r);
  }
  const leaves = [];
  for (let c = 0; c < H.count; c++) if (H.group[c] < 0) leaves.push(c);
  const runs = [];
  for (let c = 0; c < H.count;) {
    const pg = H.pgroup[c];
    let e = c + 1;
    while (e < H.count && H.pgroup[e] === pg) e++;
    runs.push(c, e);
    c = e;
  }
  let emax = 0,
    r0 = Infinity,
    r1 = -Infinity,
    s0 = Infinity,
    s1 = -Infinity,
    u0 = Infinity,
    u1 = -Infinity,
    plain = true;
  for (let g = 0; g < n; g++) {
    const q = g * 8,
      e = gtab[q + 4],
      r = gtab[q + 3];
    if (!Number.isFinite(e) || !Number.isFinite(r) || r < 0 || !Number.isFinite(gtab[q] + gtab[q + 1] + gtab[q + 2])) {
      plain = false;
      break;
    }
    if (pn[g]) continue;
    if (e > emax) emax = e;
    r0 = Math.min(r0, gtab[q] - r);
    r1 = Math.max(r1, gtab[q] + r);
    s0 = Math.min(s0, gtab[q + 1] - r);
    s1 = Math.max(s1, gtab[q + 1] + r);
    u0 = Math.min(u0, gtab[q + 2] - r);
    u1 = Math.max(u1, gtab[q + 2] + r);
  }
  if (plain && sorted)
    for (let g = 0; g < n && plain; g++)
      for (let i = 0; i < pn[g]; i++)
        if (par[pc[g] + i] === g) {
          plain = false;
          break;
        }
  if (plain && !sorted) {
    const pos = new Int32Array(n);
    for (let i = 0; i < n; i++) pos[order[i]] = i;
    for (let g = 0; g < n && plain; g++)
      for (let i = 0; i < pn[g]; i++)
        if (pos[par[pc[g] + i]] > pos[g]) {
          plain = false;
          break;
        }
  }
  const reach = plain && r0 <= r1 ? Float64Array.of(r0, s0, u0, r1, s1, u1, emax) : null;
  const kc = new Int32Array(n + 1);
  for (let g = 0; g < n; g++) for (let i = 0; i < pn[g]; i++) kc[par[pc[g] + i] + 1]++;
  for (let g = 0; g < n; g++) kc[g + 1] += kc[g];
  const kid = new Int32Array(kc[n]),
    kf = kc.slice(0, n),
    tops = [];
  for (let g = 0; g < n; g++) {
    if (!pn[g]) tops.push(g);
    for (let i = 0; i < pn[g]; i++) kid[kf[par[pc[g] + i]]++] = g;
  }
  const t = {
    kc,
    kid,
    tops: Int32Array.from(tops),
    left: new Int32Array(n),
    list: new Int32Array(n),
    nOpen: 0,
    was: new Float64Array(4).fill(NaN),
    fresh: false,
    reach,
    gtab,
    rep,
    pc,
    par,
    pn,
    order,
    open: new Uint8Array(n),
    val: new Float32Array(n),
    leaves: Uint32Array.from(leaves),
    runs: Uint32Array.from(runs),
    emin,
    bound: n ? [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2] : [0, 0, 0, 0],
  };
  Object.defineProperty(H, '_t', { value: t, enumerable: false, configurable: true });
  return t;
}

function flat(pl) {
  return pl && pl.length && typeof pl[0] !== 'number' ? Float32Array.from(pl.flat()) : pl;
}
function seen(F, p, pl, pad) {
  const r = F[p + 3] + pad,
    x = F[p],
    y = F[p + 1],
    z = F[p + 2];
  for (let q = 0; q < pl.length; q += 4) if (pl[q] * x + pl[q + 1] * y + pl[q + 2] * z + pl[q + 3] < -r) return false;
  return true;
}
const scaleOf = (view) => view.ppu / Math.max(view.tau ?? view.threshold ?? 1, 1e-12);

export function groupError(H, g, view) {
  const T = tables(H).gtab,
    q = g * 8;
  if (view.ortho) return T[q + 4] * scaleOf(view);
  return proj(T, q, T[q + 4], view.eye[0], view.eye[1], view.eye[2], H.near || 0.25, scaleOf(view));
}

function decide(H, t, view, resident) {
  const T = t.gtab,
    ex = view.eye[0],
    ey = view.eye[1],
    ez = view.eye[2],
    k = scaleOf(view),
    near = H.near || 0.25;
  const fn = typeof resident === 'function',
    { order, open, val, pc, par, pn } = t;
  const R = t.reach;
  if (R && !view.ortho && !fn && near >= 0) return descend(t, ex, ey, ez, k, near, resident);
  if (R) {
    t.fresh = false;
    t.was[3] = NaN;
    t.nOpen = 0;
    t.dirty = true;
  }
  for (let i = 0; i < order.length; i++) {
    const g = order[i];
    let up = true;
    for (let j = pc[g], e = j + pn[g]; j < e; j++)
      if (!open[par[j]]) {
        up = false;
        break;
      }
    if (!up) {
      open[g] = 0;
      continue;
    }
    const q = g * 8,
      v = view.ortho ? T[q + 4] * k : proj(T, q, T[q + 4], ex, ey, ez, near, k);
    if (v > 1 && (!resident || (fn ? resident(g) : resident[g]))) {
      val[g] = v;
      open[g] = 1;
    } else open[g] = 0;
  }
  return open;
}

function descend(t, ex, ey, ez, k, near, resident) {
  const { gtab: T, open, val, kc, kid, tops, left, list, was, pn, reach: R } = t;
  if (t.dirty) {
    open.fill(0);
    t.dirty = false;
  }
  let m = t.nOpen;
  if (was[0] === ex && was[1] === ey && was[2] === ez && was[3] === k) {
    if (!t.fresh) for (let i = 0; i < m; i++) open[list[i]] = 1;
  } else {
    for (let i = 0; i < m; i++) open[list[i]] = 0;
    m = 0;
    was[0] = ex;
    was[1] = ey;
    was[2] = ez;
    was[3] = k;
    const dx = Math.max(R[0] - ex, 0, ex - R[3]),
      dy = Math.max(R[1] - ey, 0, ey - R[4]),
      dz = Math.max(R[2] - ez, 0, ez - R[5]);
    const d = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), near);
    if (!((R[6] / d) * k < 0.999)) {
      for (let i = 0; i < tops.length; i++) {
        const g = tops[i],
          q = g * 8,
          v = proj(T, q, T[q + 4], ex, ey, ez, near, k);
        if (v > 1) {
          val[g] = v;
          open[g] = 1;
          list[m++] = g;
        }
      }
      for (let i = 0; i < m; i++) {
        const p = list[i];
        for (let j = kc[p], e = kc[p + 1]; j < e; j++) {
          const g = kid[j];
          if (pn[g] > 1) {
            if (++left[g] < pn[g]) continue;
            left[g] = 0;
          }
          const q = g * 8,
            v = proj(T, q, T[q + 4], ex, ey, ez, near, k);
          if (v > 1) {
            val[g] = v;
            open[g] = 1;
            list[m++] = g;
          }
        }
      }
      for (let i = 0; i < m; i++) {
        const p = list[i];
        for (let j = kc[p], e = kc[p + 1]; j < e; j++) left[kid[j]] = 0;
      }
    }
    t.nOpen = m;
  }
  t.fresh = true;
  if (resident)
    for (let i = 0; i < m; i++) {
      const g = list[i];
      let up = !!resident[g];
      for (let j = t.pc[g], e = j + pn[g]; up && j < e; j++) if (!open[t.par[j]]) up = false;
      if (!up) {
        open[g] = 0;
        t.fresh = false;
      }
    }
  return open;
}

export function select(H, view, out, resident = null) {
  const F = H.data,
    pl = flat(view.planes),
    pad = view.pad || 0;
  out ||= new Uint32Array(H.count);
  let n = 0;
  if (!H.group) {
    const ex = view.eye[0],
      ey = view.eye[1],
      ez = view.eye[2],
      k = scaleOf(view),
      near = H.near || 0.25;
    for (let i = 0; i < H.count; i++) {
      const p = i * 16,
        pe = F[p + 13],
        e = F[p + 12];
      if (pe < 1e38 && (view.ortho ? pe * k : proj(F, p + 8, pe, ex, ey, ez, near, k)) <= 1) continue;
      if (e > 0 && (view.ortho ? e * k : proj(F, p + 4, e, ex, ey, ez, near, k)) > 1) continue;
      if (pl && !seen(F, p, pl, pad)) continue;
      out[n++] = i;
    }
    return n;
  }
  const t = tables(H),
    G = H.group,
    PG = H.pgroup;
  if (!resident && !view.ortho) {
    const b = t.bound,
      d = Math.max(Math.hypot(b[0] - view.eye[0], b[1] - view.eye[1], b[2] - view.eye[2]) + b[3], H.near || 0.25);
    if ((t.emin / d) * scaleOf(view) > 1) {
      const L = t.leaves;
      for (let i = 0; i < L.length; i++) {
        const c = L[i];
        if (!pl || seen(F, c * 16, pl, pad)) out[n++] = c;
      }
      return n;
    }
  }
  const open = decide(H, t, view, resident),
    R = t.runs;
  for (let r = 0; r < R.length; r += 2) {
    const a = R[r],
      pg = PG[a];
    if (pg >= 0 && !open[pg]) continue;
    for (let c = a, e = R[r + 1]; c < e; c++) {
      const g = G[c];
      if (g >= 0 && open[g]) continue;
      if (pl && !seen(F, c * 16, pl, pad)) continue;
      out[n++] = c;
    }
  }
  return n;
}

export function triangles(H, sel, n = sel.length) {
  const U = H.u32 || new Uint32Array(H.data.buffer, H.data.byteOffset, H.data.length);
  let s = 0;
  for (let i = 0; i < n; i++) s += U[sel[i] * 16 + 15];
  return s / 3;
}

export function gather(H, sel, n = sel.length, out = null) {
  const U = H.u32 || new Uint32Array(H.data.buffer, H.data.byteOffset, H.data.length);
  const need = triangles(H, sel, n) * 3;
  if (!out || out.length < need) out = new Uint32Array(need);
  let at = 0;
  for (let i = 0; i < n; i++) {
    const c = sel[i] * 16,
      f = U[c + 14],
      m = U[c + 15];
    out.set(H.indices.subarray(f, f + m), at);
    at += m;
  }
  return out.subarray(0, at);
}

function bandEnd(T, g, band) {
  const e = T[g * 8 + 4],
    ce = T[g * 8 + 5];
  let end = 1 + band;
  if (ce > 0) end = Math.min(end, Math.max(1.0001, e / ce));
  return end;
}

export function bandWeight(r, band) {
  if (r <= 1) return 0;
  if (!band || r >= 1 + band) return 1;
  const x = (r - 1) / band;
  return x * x * (3 - 2 * x);
}

export function transition(H, g, view, band = view?.band ?? 0.25) {
  if (typeof H === 'number') return bandWeight(H, g);
  const v = groupError(H, g, view);
  if (v <= 1) return 0;
  const end = bandEnd(tables(H).gtab, g, band);
  if (v >= end) return 1;
  const x = (v - 1) / (end - 1);
  return x * x * (3 - 2 * x);
}

export function selectBlend(H, view, out, resident = null, mode = 'fade', band = view.band ?? 0.25) {
  const t = tables(H),
    T = t.gtab,
    F = H.data,
    pl = flat(view.planes),
    pad = view.pad || 0,
    G = H.group,
    PG = H.pgroup;
  const open = decide(H, t, view, resident),
    val = t.val;
  const w = t.w || (t.w = new Float32Array(H.groups));
  const lin = mode === 'morph';
  const OG = lin ? out.groups : null;
  for (let g = 0; g < H.groups; g++) {
    if (!open[g]) {
      w[g] = 0;
      if (OG) OG[g] = 0;
      continue;
    }
    const end = bandEnd(T, g, band),
      v = val[g];
    if (v >= end) w[g] = 1;
    else {
      const x = (v - 1) / (end - 1);
      w[g] = lin ? x : Math.max(1 / 255, x * x * (3 - 2 * x));
    }
    if (OG) OG[g] = 1 - w[g];
  }
  const C = out.clusters,
    Wt = out.weight;
  let n = 0;
  const R = t.runs;
  for (let r = 0; r < R.length; r += 2) {
    const pg = PG[R[r]];
    if (pg >= 0 && !open[pg]) continue;
    for (let c = R[r], e = R[r + 1]; c < e; c++) {
      const g = G[c];
      let wt;
      if (g >= 0 && open[g]) {
        if (mode !== 'fade' || w[g] >= 1) continue;
        wt = -w[g];
      } else if (mode === 'fade') wt = pg >= 0 && w[pg] < 1 ? w[pg] : 0;
      else wt = pg >= 0 ? 1 - w[pg] : 0;
      if (pl && !seen(F, c * 16, pl, pad)) continue;
      C[n] = c;
      Wt[n++] = wt;
    }
  }
  return n;
}

export function wanted(H, view, want) {
  const t = tables(H),
    open = decide(H, t, view, null),
    O = t.order;
  if (!view.ortho && t.reach && !t.dirty && !t.nOpen) return;
  for (let i = 0; i < O.length; i++) {
    const g = O[i];
    if (open[g]) want(g, t.val[g]);
  }
}
