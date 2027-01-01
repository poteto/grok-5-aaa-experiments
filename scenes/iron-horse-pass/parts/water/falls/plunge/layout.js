const cl = (x, a, b) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (a, b) => {
  let h = Math.imul(a + 11, 0x9e3779b1) ^ Math.imul(b + 5, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export const NCOL = 32,
  NCELL = 12,
  NWALL = 8;
const memo = new WeakMap();
export function layoutOf(M) {
  if (memo.has(M)) return memo.get(M);
  const P = M.plan || {},
    H = M.H || 32,
    zl = M.land[1],
    [x0, x1] = P.x || [M.land[2], M.land[3]];
  const [e0, e1] = P.ext || [Math.min(x0, M.land[2]), Math.max(x1, M.land[3])],
    W = Math.max(e1 - e0, 2);
  const smp = (a, a0, a1, x) => {
    const n = a.length,
      f = cl(((x - a0) / (a1 - a0)) * n - 0.5, 0, n - 1.001),
      i = f | 0;
    return mix(a[i], a[i + 1], f - i);
  };
  const X = (i) => e0 + (W * (i + 0.5)) / NCOL,
    cols = (f) => Array.from({ length: NCOL }, (_, i) => f(X(i), i));
  const blur = (a, r) =>
    a.map((_, i) => {
      let s = 0,
        w = 0;
      for (let j = -r; j <= r; j++) {
        const k = r + 1 - Math.abs(j);
        s += a[cl(i + j, 0, a.length - 1)] * k;
        w += k;
      }
      return s / w;
    });
  const get = (k, d) => (P[k]?.length > 1 ? cols((x) => smp(P[k], e0, e1, x)) : cols(d));
  const z = get('lz', (x) => (P.z ? smp(P.z, x0, x1, x) : zl)),
    e = get('le', (x) => (P.e ? smp(P.e, x0, x1, x) : 0.7));
  let f = get('lf', (x, i) => z[i] - 0.11 * H),
    top = get('lt', () => H);
  const ok = e.map((v, i) => v > 0.15 && top[i] > 0.4 * H);
  const fill = (a) =>
    a.map((v, i) => {
      if (ok[i]) return v;
      let l = i,
        r = i;
      while (l >= 0 && !ok[l]) l--;
      while (r < NCOL && !ok[r]) r++;
      return l < 0 ? (r < NCOL ? a[r] : v) : r >= NCOL ? a[l] : mix(a[l], a[r], (i - l) / (r - l));
    });
  f = blur(
    fill(f).map((v, i) => cl(v, z[i] - 0.5 * H, z[i] + 1)),
    1,
  );
  top = blur(
    fill(top).map((v) => cl(v, 0.6 * H, 1.15 * H)),
    1,
  );
  const at = (a, x) => smp(a, e0, e1, x);
  const heaps = (P.heaps?.length ? P.heaps : [[M.heavy ?? 0.5 * (e0 + e1), zl, 3, 1]])
    .map((h, i) => [...h.slice(0, 4), P.bw?.[i] ?? h[2] * 1.4])
    .sort((a, b) => a[0] - b[0]);
  const hmax = Math.max(...heaps.map((h) => h[3]), 1e-3);
  const o = {
    surge: surgeOf(P.surge),
    flow: P.flow ?? 1,
    masses: P.masses,
    down: (P.wind?.[0] ?? 1) < 0 ? -1 : 1,
    H,
    zl,
    e0,
    e1,
    x0,
    x1,
    W,
    mid: 0.5 * (e0 + e1),
    hw: 0.5 * W,
    z,
    e,
    f,
    top,
    heaps,
    hmax,
    at,
    X,
    cols,
    blur,
    zAt: (x) => at(z, x),
    eAt: (x) => at(e, x),
    fAt: (x) => at(f, x),
    topAt: (x) => at(top, x),
  };
  memo.set(M, o);
  return o;
}
export function tierOf(M, H) {
  const low = M.tier === 'low' || H?.tierName === 'lower';
  let lip = H?.reach > 0 && M.lip2 > 0 ? Math.min(H.reach, M.lip2) : H?.reach > 0 ? H.reach : M.lip2 || 0;
  const basin = lip - M.land[1];
  if (low || !(basin > 10 && basin < 80)) lip = 0;
  return { low, lip, clear: lip ? M.clearD || cl(0.5 * basin, 14, 40) : 0 };
}
function surgeOf(S) {
  if (!S || S.nc !== 16 || S.nt !== 48 || S.v?.length !== 768) return null;
  const v = Float32Array.from(S.v, (q) => q / 50),
    [x0, x1] = S.x,
    col = (x) => cl(((x - x0) / Math.max(x1 - x0, 1)) * 16 - 0.5, 0, 14.999);
  const one = (c, u) => {
    const f = (((u % 1) + 1) % 1) * 48 + 47.5,
      k = Math.floor(f) % 48;
    return mix(v[c * 48 + k], v[c * 48 + ((k + 1) % 48)], f - Math.floor(f));
  };
  return {
    src: S.src,
    swing: S.swing,
    x0,
    x1,
    v,
    at: (x, u) => {
      const f = col(x),
        c = f | 0;
      return mix(one(c, u), one(c + 1, u), f - c);
    },
    over: (a, b, u) => {
      let s = 0;
      for (let i = 0; i < 5; i++) s += one(Math.round(col(mix(a, b, i / 4))), u);
      return s / 5;
    },
    lvlAt: (x) => S.lvl?.[Math.round(col(x))] ?? 0.5,
  };
}
export function boilCells(L, hist) {
  const k = cl(L.H / 32, 0.6, 1.4),
    out = [];
  const cuts = [L.e0 - 1.5];
  const ext = (h) => Math.max(h[2] * 1.2, h[4]);
  L.heaps.forEach((h, i) => {
    const n = L.heaps[i + 1],
      r = h[0] + ext(h);
    if (i === 0 && h[0] - ext(h) - cuts[0] > 5 * k) cuts.push(h[0] - ext(h));
    if (n) {
      const l = n[0] - ext(n);
      if (l - r > 6 * k) cuts.push(r, l);
      else cuts.push(cl(0.5 * (r + l), h[0] + 1.5, n[0] - 1.5));
    } else if (L.e1 + 1.5 - r > 5 * k) cuts.push(r);
  });
  cuts.push(L.e1 + 1.5);
  const strength = (x) =>
    Math.max(
      0.3 * L.eAt(x),
      ...L.heaps.map((h) => Math.sqrt(h[3] / L.hmax) * Math.exp(-(((x - h[0]) / (h[2] * 1.6 + 1)) ** 2))),
    );
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i],
      g = cuts[i + 1] - a;
    if (g < 1) continue;
    const n = Math.max(1, Math.round(g / (7.5 * k))),
      sh = Array.from({ length: n }, (_, j) => 0.75 + 0.5 * hash(i, 20 + j)),
      tot = sh.reduce((s, q) => s + q, 0);
    let x = a;
    sh.forEach((q, j) => {
      const w = (g * q) / tot,
        c = x + w / 2,
        id = out.length;
      x += w;
      const alt = (id % 2 ? -0.18 : 0.18) + (hash(id, 31) - 0.5) * 0.4;
      const lv = L.surge ? L.surge.lvlAt(c) : strength(c);
      out.push({
        x: c,
        w: cl(w / 2, 2.6 * k, 4.6 * k),
        s: 0.6 + 0.6 * strength(c) + alt,
        s2: 0.6 + 0.45 * strength(c) + 0.15 * lv,
        id: (id * 0.382 + 0.12 * hash(id, 50)) % 1,
        n: hist ? hist(c - w / 2, c + w / 2) : w,
      });
    });
  }
  while (out.length > NCELL) {
    let m = 0;
    out.forEach((c, i) => {
      if (c.n < out[m].n) m = i;
    });
    out.splice(m, 1);
  }
  let sw = 0,
    s2 = 0,
    s3 = 0;
  for (const c of out) {
    sw += c.n;
    s2 += c.n * c.s;
    s3 += c.n * c.s2;
  }
  const mean = sw > 0 ? s2 / sw : 1,
    mean2 = sw > 0 ? s3 / sw : 1;
  const edge = (x, sd) => {
    let e = 0;
    for (const h of L.heaps) {
      const d = (h[0] + sd * h[4] - x) * sd;
      if (Math.abs(x - h[0]) < h[4] + 1 && d > -1) e = Math.max(e, 1 - ss(1, 4, d));
    }
    return e;
  };
  for (const c of out) {
    c.s = cl((c.s / mean) * 0.95, 0.5, 1.45);
    c.s2 = cl((c.s2 / mean2) * 0.95, 0.6, 1.35);
    c.el = edge(c.x - c.w, -1);
    c.er = edge(c.x + c.w, 1);
  }
  return out;
}
export function mainOf(L) {
  const rank = L.heaps.slice().sort((a, b) => b[3] - a[3]),
    tot = rank.reduce((s, h) => s + h[3], 0),
    M = [];
  const D = (L.masses || []).filter((m) => m[3] > 0);
  let w, a, b;
  if (D.length) {
    for (const h of rank) if (D.some((m) => h[0] > m[0] - 1 && h[0] < m[1] + 1)) M.push(h);
    if (!M.length) M.push(rank[0]);
    w = L.cols((x) => Math.max(0, ...D.map((m) => (0.6 + 0.4 * m[2]) * ss(-2, 1.5, Math.min(x - m[0], m[1] - x)))));
    a = Math.min(...D.map((m) => m[0]));
    b = Math.max(...D.map((m) => m[1]));
  } else {
    let acc = 0;
    for (const h of rank) {
      if (M.length >= 3 || (M.length && (acc > 0.7 * tot || h[3] < 0.45 * L.hmax))) break;
      M.push(h);
      acc += h[3];
    }
    w = L.cols((x) => Math.max(0, ...M.map((h) => 1 - ss(0.7, 1.3, Math.abs(x - h[0]) / Math.max(h[2] * 1.3, 3)))));
    a = Math.min(...M.map((h) => h[0] - h[2] * 1.2));
    b = Math.max(...M.map((h) => h[0] + h[2] * 1.2));
  }
  return { M, w, a: cl(a, L.mid - 0.8 * L.hw, L.mid - 0.5 * L.hw), b: cl(b, L.mid + 0.5 * L.hw, L.mid + 0.8 * L.hw) };
}
export function veilOf(L) {
  const { M, w } = mainOf(L),
    down = L.down || 1,
    top = M[0];
  return L.cols((x, i) => {
    let v = 0.3 * (1 - w[i]) * L.e[i];
    L.heaps.forEach((h, r) => {
      const e = Math.sqrt(h[3] / L.hmax),
        wd = cl(h[2] * 0.9, 2.4, 4.5),
        main = M.includes(h);
      const sd = h === top ? down : hash(r, 60) < 0.5 ? -1 : 1,
        cx = main ? h[0] + sd * Math.max(h[2], 2.5) * 0.9 : h[0];
      v = Math.max(v, (main ? 1 : 0.5 + 0.3 * hash(r, 61)) * (0.55 + 0.45 * e) * Math.exp(-(((x - cx) / wd) ** 2)));
    });
    return v * (1 - 0.3 * w[i]);
  });
}
export function ragOf(L, hist) {
  const k = cl(L.H / 32, 0.6, 1.4),
    rank = L.heaps.slice().sort((a, b) => b[3] - a[3]),
    P = [];
  rank.forEach((h, r) => {
    const e = Math.sqrt(h[3] / L.hmax),
      half = Math.max(h[2], 2 * k),
      n = cl(Math.round(half / (3.5 * k)), 1, 3);
    for (let j = 0; j < n; j++) {
      const id = r * 7 + j,
        lead = j === 0,
        u = lead ? (hash(id, 70) - 0.5) * 0.4 : (j === 1 ? 1 : -1) * (r % 2 ? -1 : 1) * (0.8 + 0.25 * hash(id, 73)),
        amp = (0.45 + 0.55 * e) * (lead ? 1 : j === 1 ? 0.6 + 0.15 * hash(id, 71) : 0.4 + 0.15 * hash(id, 71));
      P.push([h[0] + u * half, (lead ? 2.3 : 1.3 + 0.8 * hash(id, 72)) * k * (0.8 + 0.4 * e), amp]);
    }
  });
  const bw = L.W / NCOL,
    cnt = L.blur(
      L.cols((x) => hist(x - bw / 2, x + bw / 2)),
      1,
    ),
    tot = cnt.reduce((a, b) => a + b, 0),
    mean = tot / Math.max(1, cnt.filter((c) => c > 0.5).length);
  return L.cols((x, i) => [
    Math.min(1, Math.max(0, ...P.map((q) => q[2] * Math.exp(-(((x - q[0]) / q[1]) ** 2))))),
    cl(Math.pow(mean / Math.max(cnt[i], 0.3 * mean, 1e-3), 0.8), 0.45, 1.6),
  ]);
}
let shotsP = null;
export async function filmViews(H, L) {
  const out = [];
  try {
    const S = await (shotsP ||= import('../../../../shots.js'));
    const cam = S.filmCamera || S.shotCamera,
      list = S.FILM_SHOTS || S.SHOTS || [];
    const tgt = H.toWorld([L.mid, 0.4 * L.H, L.zl]);
    for (const s of list)
      for (let j = 0; j < 5; j++) {
        const t = mix(s.t0, s.t1, (j + 0.5) / 5),
          c = cam(t);
        if (!c?.position || !c.target) continue;
        const d = c.target.map((v, i) => v - c.position[i]),
          dl = Math.hypot(...d),
          v = tgt.map((q, i) => q - c.position[i]),
          dist = Math.hypot(...v);
        const f = d.map((q) => q / dl),
          zc = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
        if (zc < 5) continue;
        const rl = Math.hypot(f[0], f[2]) || 1,
          r = [-f[2] / rl, 0, f[0] / rl],
          u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
        const th = Math.tan(((c.fovY || 45) * Math.PI) / 360),
          sx = (v[0] * r[0] + v[2] * r[2]) / zc / th / 1.778,
          sy = (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) / zc / th;
        const size = L.H / zc / th / 2;
        if (Math.abs(sx) > 1 || Math.abs(sy) > 1 || size < 0.04) continue;
        const p = H.toLocal(c.position);
        if (p[2] < L.zl + 10) continue;
        out.push({ t, p, dist, size, shot: s.name });
      }
  } catch (e) {
    console.warn('plunge: no film cameras', e);
  }
  return out;
}
export function farRange(views, L) {
  if (!views.length) return [110, 220];
  const d = Math.min(...views.map((v) => Math.hypot(v.p[0] - L.mid, v.p[1] - 10, v.p[2] - L.zl - 15)));
  const b = cl(d * 0.95, 90, 320);
  return [b * 0.5, b];
}
export function wallsOf(M, H, L) {
  const T = H.ctx?.terrain,
    oy = H.frame.origin[1],
    P = M.plan,
    z0 = Math.min(...L.z) - 2,
    dz = 6 * cl(L.H / 32, 0.6, 1.4),
    res = [];
  const hAt = (x, z) => {
    const w = H.toWorld([x, 0, z]);
    let h = T.heightAt(w[0], w[2]);
    const r = T.rockTopAt?.(w[0], w[2]);
    if (Number.isFinite(r) && r > h) h = r;
    return h - oy;
  };
  for (let i = 0; i < NWALL; i++) {
    const z = z0 + i * dz;
    res.push(
      [-1, 1].map((sd) => {
        if (T?.heightAt) {
          let x = 4;
          for (; x < 80; x += 1.5) if (hAt(L.mid + sd * x, z) > 0.4 * L.H) break;
          return L.mid + sd * x;
        }
        if (!P?.room) return L.mid + sd * (L.hw + 15);
        const f = cl((z - L.zl) / 10, 0, 2.999),
          j = f | 0,
          o = sd < 0 ? 0 : 4;
        return mix(P.room[o + j], P.room[o + j + 1], f - j);
      }),
    );
  }
  const at = (sd, z) => {
    const f = cl((z - z0) / dz, 0, NWALL - 1.001),
      i = f | 0,
      c = sd < 0 ? 0 : 1;
    return mix(res[i][c], res[i + 1][c], f - i);
  };
  const clear = (a, b) => {
    if (!T?.heightAt) return 1;
    const n = 40;
    for (let i = 1; i < n; i++) {
      const u = (i / n) ** 1.6,
        x = mix(a[0], b[0], u),
        y = mix(a[1], b[1], u),
        z = mix(a[2], b[2], u);
      if (hAt(x, z) > y) return 0;
    }
    return 1;
  };
  return { z0, dz, res, at, clear };
}
