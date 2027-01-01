import { carve, prune, air } from './carve.js';
import {
  INST,
  LEAF,
  TWIG,
  qrot,
  hash,
  sat,
  clamp,
  mix,
  norm,
  cross,
  sub,
  add,
  mul,
  dot,
  len,
  perp,
} from './gen/util.js';

function sideCover(list, R, H) {
  const cs = Math.max(0.35, Math.max(H, 2 * R) / 28),
    n = Math.ceil((2 * R) / cs) + 4,
    m = Math.ceil(H / cs) + 4;
  const views = [];
  for (let v = 0; v < 2; v++) {
    const G = new Float32Array(n * m),
      ca = v ? 0 : 1,
      sa = v ? 1 : 0;
    for (const e of list) {
      const fx = (e.p[0] * ca + e.p[2] * sa) / cs + n / 2,
        fy = e.p[1] / cs + 1,
        i = Math.floor(fx),
        j = Math.floor(fy),
        u = fx - i,
        w = fy - j,
        a = e.sil / (cs * cs);
      if (i < 0 || j < 0 || i >= n - 1 || j >= m - 1) continue;
      const k = j * n + i;
      G[k] += a * (1 - u) * (1 - w);
      G[k + 1] += a * u * (1 - w);
      G[k + n] += a * (1 - u) * w;
      G[k + n + 1] += a * u * w;
    }
    const S = new Float32Array(n * m);
    let mean = 0,
      cnt = 0;
    for (let j = 1; j < m - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i;
        let s = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += G[k + b * n + a];
        S[k] = s / 9;
        if (G[k] > 0) {
          mean += G[k];
          cnt++;
        }
      }
    mean /= Math.max(1, cnt);
    const cells = [];
    for (let k = 0; k < n * m; k++) if (S[k] > mean * 0.2) cells.push(G[k] * 0.6 + S[k] * 0.4);
    views.push(cells);
  }
  return (g) => {
    let s = 0,
      c = 0;
    for (const cells of views)
      for (const t of cells) {
        s += 1 - Math.exp(-t * g);
        c++;
      }
    return c ? s / c : 0;
  };
}
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

export const turn = (k) =>
  [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ][k];
const DIRS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0.58, 0.58, 0.58],
  [-0.58, 0.58, 0.58],
  [0.58, -0.58, 0.58],
  [0.58, 0.58, -0.58],
  [-0.58, -0.58, 0.58],
  [-0.58, 0.58, -0.58],
  [0.58, -0.58, -0.58],
  [-0.58, -0.58, -0.58],
];
export const TSTRIDE = 16;
export const WSTRIDE = 8;

export function compileTree(kit, mods, tree, sun, opt = {}) {
  const I = tree.inst,
    nI = I.length / INST;
  const ext = opt.ext ?? 1.0;
  let list = [];
  let B = tree.branches;
  const limbOf = new Int32Array(B.length);
  B.forEach((b, i) => {
    limbOf[i] = b.parent < 0 || b.order <= 1 ? i : limbOf[b.parent];
  });
  for (let i = 0; i < nI; i++) {
    const o = i * INST,
      m = mods[I[o + 8] | 0];
    if (!m) continue;
    const q = [I[o + 3], I[o + 4], I[o + 5], I[o + 6]],
      s = I[o + 7],
      bi = clamp(I[o + 9] | 0, 0, B.length - 1);
    for (const t of m.tufts) {
      const c = qrot(q, t.c);
      list.push({
        p: [I[o] + c[0] * s, I[o + 1] + c[1] * s, I[o + 2] + c[2] * s],
        q,
        s,
        t,
        tone: I[o + 10],
        flex: I[o + 11],
        limb: limbOf[bi] ?? 0,
        area: t.area * s * s,
        sil: t.sil * s * s,
      });
    }
  }
  let H = 0.5,
    R = 0.3;
  for (const e of list) {
    H = Math.max(H, e.p[1] + e.t.r * e.s);
    R = Math.max(R, Math.hypot(e.p[0], e.p[2]) + e.t.r * e.s);
  }
  for (const b of B)
    for (let i = 0; i < b.pts.length; i += 4) {
      H = Math.max(H, b.pts[i + 1]);
      R = Math.max(R, Math.hypot(b.pts[i], b.pts[i + 2]) + b.pts[i + 3]);
    }
  let cover0 = 0,
    gain = 1;
  if (list.length > 20 && opt.cover) {
    const cov = sideCover(list, R, H);
    cover0 = cov(1);
    const [lo, hi] = opt.cover,
      maxG = opt.maxGain || 3.5;
    if (cover0 < lo || cover0 > hi) {
      const tgt = cover0 < lo ? lo : hi;
      let a = 0.5,
        b = maxG;
      for (let i = 0; i < 14; i++) {
        const g = Math.sqrt(a * b);
        if (cov(g) < tgt) a = g;
        else b = g;
      }
      gain = Math.sqrt(a * b);
    }
    if (gain > 1.02) {
      const sc = Math.min(Math.sqrt(gain), 1.2),
        extra = gain / (sc * sc) - 1,
        n0 = list.length;
      for (const e of list) {
        e.s *= sc;
        e.sil *= sc * sc;
        e.area *= sc * sc;
      }
      const add = Math.min(Math.round(n0 * extra), Math.max(0, (opt.maxTufts || 2400) - n0));
      for (let i = 0; i < add; i++) {
        const e = list[Math.floor(hash(i, 17, opt.seed || 0) * n0)],
          r = Math.max(e.t.r * e.s, 0.15) * 1.5;
        const an = hash(i, 18) * 6.283,
          el = hash(i, 19) * 1.6 - 0.8,
          ce = Math.cos(el);
        const p = [
          e.p[0] * 0.97 + Math.cos(an) * ce * r,
          Math.max(0.3, e.p[1] + Math.sin(el) * r * 0.8),
          e.p[2] * 0.97 + Math.sin(an) * ce * r,
        ];
        const tw = (hash(i, 20) - 0.5) * 2.4;
        list.push({
          ...e,
          p,
          q: qmul([0, Math.sin(tw / 2), 0, Math.cos(tw / 2)], e.q),
          tone: sat(e.tone + (hash(i, 21) - 0.5) * 0.2),
        });
      }
      const rest = (1 + extra) / (1 + add / n0);
      if (rest > 1.02) {
        const s2 = Math.min(Math.sqrt(rest), 1.35);
        for (const e of list) {
          e.s *= s2;
          e.sil *= s2 * s2;
          e.area *= s2 * s2;
        }
      }
    } else if (gain < 0.98) {
      const sc = Math.sqrt(gain);
      for (const e of list) {
        e.s *= sc;
        e.sil *= gain;
        e.area *= gain;
      }
    }
  }
  let keep = null;
  if (opt.carve && list.length >= 60) {
    let cx = 0,
      cz = 0,
      cw = 0,
      cb = H;
    for (const e of list) {
      cx += e.p[0] * e.sil;
      cz += e.p[2] * e.sil;
      cw += e.sil;
      cb = Math.min(cb, e.p[1]);
    }
    if (cw > 0) {
      cx /= cw;
      cz /= cw;
      const ds = list.map((e) => Math.hypot(e.p[0] - cx, e.p[2] - cz) + e.t.r * e.s * 0.5).sort((a, b) => a - b);
      keep = { cx, cz, cr: ds[Math.floor(ds.length * 0.92)], cb, H, R };
      let tx = 0,
        tz = 0,
        tn = 0;
      for (const e of list)
        if (e.p[1] > H * 0.82) {
          tx += e.p[0];
          tz += e.p[2];
          tn++;
        }
      keep.tip = tn ? [tx / tn - cx, tz / tn - cz] : [0, 0];
    }
    const was = list;
    if (opt.carve.air) list = air(list, opt.carve.air, (opt.seed || 0) + 1);
    else {
      list = carve(list, opt.carve, (opt.seed || 0) + 1);
      if (keep && list !== was) B = prune(B, was, list, cb, opt.carve.prune || 0.35);
    }
    for (const e of list) R = Math.max(R, Math.hypot(e.p[0], e.p[2]) + e.t.r * e.s);
  }
  const cell = Math.max(H / 64, (2 * R) / 56, 0.1),
    nx = Math.ceil((2 * R) / cell) + 2,
    ny = Math.ceil((H + (keep ? 0.3 : 0)) / cell) + 2,
    half = (nx * cell) / 2;
  const D = new Float32Array(nx * ny * nx),
    sl = nx * nx;
  const idx = (x, y, z) => {
    const i = Math.floor((x + half) / cell),
      j = Math.floor(y / cell) + 1,
      k = Math.floor((z + half) / cell);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nx ? -1 : j * sl + k * nx + i;
  };
  const ca = cell * cell;
  let area = 0,
    sil = 0;
  const splat = (p, r, a) => {
    const n = r > cell * 0.6 ? 7 : 1;
    for (let k = 0; k < n; k++) {
      let x = p[0],
        y = p[1],
        z = p[2];
      const o = r * 0.55;
      if (k === 1) x += o;
      else if (k === 2) x -= o;
      else if (k === 3) y += o;
      else if (k === 4) y -= o;
      else if (k === 5) z += o;
      else if (k === 6) z -= o;
      const q = idx(x, y, z);
      if (q >= 0) D[q] += a / n / ca;
    }
  };
  for (const e of list) {
    splat(e.p, e.t.r * e.s, e.sil * 1.2);
    area += e.area;
    sil += e.sil;
  }
  for (const b of B) {
    const f = b.pts;
    for (let i = 4; i < f.length; i += 4) {
      const l = Math.hypot(f[i] - f[i - 4], f[i + 1] - f[i - 3], f[i + 2] - f[i - 2]);
      const n = Math.max(1, Math.ceil(l / cell));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n,
          q = idx(mix(f[i - 4], f[i], t), mix(f[i - 3], f[i + 1], t), mix(f[i - 2], f[i + 2], t));
        if (q >= 0) D[q] += ((l / n) * (f[i - 1] + f[i + 3])) / ca;
      }
    }
  }
  const E = new Float32Array(D.length);
  for (let j = 1; j < ny - 1; j++)
    for (let k = 1; k < nx - 1; k++)
      for (let i = 1; i < nx - 1; i++) {
        const q = j * sl + k * nx + i;
        E[q] = (D[q] * 6 + D[q - 1] + D[q + 1] + D[q - nx] + D[q + nx] + D[q - sl] + D[q + sl]) / 12;
      }
  let occ = 0,
    sum = 0;
  for (let i = 0; i < E.length; i++)
    if (E[i] > 0.03) {
      occ++;
      sum += E[i];
    }
  const thick = Math.max(2, Math.cbrt(occ)),
    mean = sum / Math.max(1, occ),
    depth = mean * thick;
  const kk = list.length ? clamp(clamp(depth, 3.4, 5.2) / Math.max(depth, 1e-3), 0.3, 3) * ext : 1;
  const grid = { E, cell, nx, ny, half, kk, fine: kit.shapes[0].kind === 'needle' ? 1 : 0 },
    march = marcher(grid);
  const sunL = localSuns(sun);
  const sky = [[0, 1, 0]];
  for (let i = 0; i < 8; i++) {
    const a = i * 2.39996,
      e = i < 4 ? 0.85 : 0.3;
    sky.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]);
  }
  const at = (x, y, z) => {
    const q = idx(x, y, z);
    return q < 0 ? 0 : E[q];
  };
  const skyVis = (p, st = 1) => {
    let a = 0,
      w = 0;
    const g = [0, 0, 0];
    for (const s of sky) {
      const v = Math.exp(-0.8 * march(p, s, st, 40)),
        ww = 0.4 + s[1];
      a += v * ww;
      w += ww;
      g[0] += s[0] * v;
      g[1] += s[1] * v;
      g[2] += s[2] * v;
    }
    return [a / w, g];
  };
  const maxT = opt.maxTufts || 2400;
  list.forEach((e, i) => (e.h = hash(i, 91, opt.seed || 0)));
  list.sort((a, b) => a.h - b.h);
  let grow = 1;
  if (list.length > maxT) {
    grow = Math.sqrt(list.length / maxT);
    list = list.slice(0, maxT);
  }
  const data = new Float32Array(list.length * TSTRIDE),
    du = new Uint32Array(data.buffer);
  const b8 = (v) => (sat(v) * 255 + 0.5) | 0,
    p4 = (a, b, c, d) => (b8(a) | (b8(b) << 8) | (b8(c) << 16) | (b8(d) << 24)) >>> 0;
  let cy = 0;
  for (const e of list) cy += e.p[1];
  cy = list.length ? cy / list.length : H * 0.6;
  let cb = H;
  for (const e of list) cb = Math.min(cb, e.p[1]);
  list.forEach((e, n) => {
    const o = n * TSTRIDE,
      p = e.p,
      r = e.t.r * e.s;
    const st = Math.max(0.8, (r / cell) * 0.9);
    const T4 = tuftSun(march, sunL, p, r, cell, grid.fine);
    const [ao, g] = skyVis(p, st);
    const e2 = Math.max(cell * 1.5, r);
    let gr = [
      at(p[0] - e2, p[1], p[2]) - at(p[0] + e2, p[1], p[2]),
      at(p[0], p[1] - e2, p[2]) - at(p[0], p[1] + e2, p[2]),
      at(p[0], p[1], p[2] - e2) - at(p[0], p[1], p[2] + e2),
    ];
    const rad = norm([p[0] / R, ((p[1] - cy) / Math.max(1, (H - cb) * 0.5)) * 0.8 + 0.2, p[2] / R]);
    const gl = len(g) || 1,
      grl = len(gr) || 1;
    let cl = [0, 0, 0];
    const cr2 = Math.max(cell * 2.5, 0.6);
    for (const d of DIRS) {
      const w =
        at(p[0] + d[0] * cr2, p[1] + d[1] * cr2, p[2] + d[2] * cr2) +
        at(p[0] + d[0] * cr2 * 0.5, p[1] + d[1] * cr2 * 0.5, p[2] + d[2] * cr2 * 0.5);
      cl[0] -= d[0] * w;
      cl[1] -= d[1] * w;
      cl[2] -= d[2] * w;
    }
    const cll = len(cl) || 1;
    const out = e.cn
      ? norm([0, 1, 2].map((k) => rad[k] * 0.4 + (g[k] / gl) * 0.4 + (cl[k] / cll) * 0.7 + e.cn[k] * (opt.cnK ?? 1.0)))
      : norm([0, 1, 2].map((k) => rad[k] * 0.45 + (g[k] / gl) * 0.45 + (cl[k] / cll) * 0.9 + (gr[k] / grl) * 0.2));
    data[o] = p[0];
    data[o + 1] = p[1];
    data[o + 2] = p[2];
    data[o + 3] = e.s * grow;
    data[o + 4] = e.q[0];
    data[o + 5] = e.q[1];
    data[o + 6] = e.q[2];
    data[o + 7] = e.q[3];
    du[o + 8] = p4(T4[0], T4[1], T4[2], T4[3]);
    du[o + 9] = p4(out[0] * 0.5 + 0.5, out[1] * 0.5 + 0.5, out[2] * 0.5 + 0.5, ao);
    const lb = B[e.limb],
      reach = lb && lb.order >= 1 ? Math.hypot(p[0] - lb.pts[0], p[1] - lb.pts[1], p[2] - lb.pts[2]) : 0;
    du[o + 10] = p4(e.tone, hash(e.limb, 5), sat(reach / 4), e.flex);
    du[o + 11] = e.t.id;
    data[o + 12] = grow;
    data[o + 13] = e.s;
    data[o + 14] = r;
    du[o + 15] = 0;
  });
  const wood = buildWood(
    B,
    limbOf,
    H,
    (p, r) => {
      const st = r / cell + 0.8;
      return [sunL.map((s) => Math.exp(-march(p, s, st))), skyVis(p, st)[0]];
    },
    { ...opt, thin: kit.species === 'birch' ? [0.016, 0.04] : [0.006, 0.016] },
  );
  let trunkR = 0;
  for (const b of B) if (b.parent < 0) trunkR = Math.max(trunkR, b.pts[Math.min(b.pts.length - 1, 11)]);
  let cx = 0,
    cz = 0,
    cw = 0;
  for (const e of list) {
    cx += e.p[0] * e.sil;
    cz += e.p[2] * e.sil;
    cw += e.sil;
  }
  let crr = Math.min(R, 1.5);
  if (cw > 0) {
    cx /= cw;
    cz /= cw;
    const ds = list.map((e) => Math.hypot(e.p[0] - cx, e.p[2] - cz) + e.t.r * e.s * 0.5).sort((a, b) => a - b);
    crr = ds[Math.floor(ds.length * 0.92)];
  } else {
    cx = cz = 0;
  }
  if (keep) {
    cx = keep.cx;
    cz = keep.cz;
    crr = keep.cr;
    cb = keep.cb;
  }
  const pts = [];
  let ms = 0,
    ma = 0;
  list.forEach((e, n) => {
    pts.push(e.p[0], e.p[1], e.p[2], e.t.R * e.s * grow * 0.8);
    const s4 = du[n * TSTRIDE + 8];
    ms += ((s4 & 255) + ((s4 >> 8) & 255) + ((s4 >> 16) & 255) + (s4 >>> 24)) / 1020;
    ma += (du[n * TSTRIDE + 9] >>> 24) / 255;
  });
  for (const s of wood.segs)
    pts.push(s.a[0], Math.max(0, s.a[1]), s.a[2], s.a[3], s.b[0], Math.max(0, s.b[1]), s.b[2], s.b[3]);
  const fw = [];
  for (const b of B) {
    const f = b.pts,
      n = f.length / 4;
    if (b.root) continue;
    for (let i = 0; i < n - 1; i++) {
      const o = i * 4,
        r = f[o + 3];
      if (r < 0.0025 && b.order > 0) break;
      const hm = sat(
        Math.max(f[o + 1] / H, b.order > 0 ? 0.25 + 0.75 * sat(1 - r / 0.08) * 0.6 + (f[o + 1] / H) * 0.5 : 0),
      );
      const th = kit.species === 'birch' ? [0.016, 0.04] : [0.006, 0.016];
      fw.push(
        f[o],
        f[o + 1],
        f[o + 2],
        r,
        f[o + 4],
        f[o + 5],
        f[o + 6],
        f[o + 7],
        hm,
        b.dead || 0,
        1 - sat((r - th[0]) / (th[1] - th[0])),
        0,
      );
    }
  }
  return {
    ...(keep ? { tip0: keep.tip } : {}),
    fine: new Float32Array(fw),
    ext,
    grid,
    data,
    count: list.length,
    H,
    R: keep ? keep.R : R,
    cx,
    cz,
    cr: crr,
    cover0,
    gain,
    pts: new Float32Array(pts),
    msun: ms / Math.max(1, list.length),
    mao: ma / Math.max(1, list.length),
    cb: Math.min(cb, H),
    cy,
    area,
    sil,
    wood,
    trunkR,
    species: tree.species,
    dead: tree.dead || 0,
  };
}

const localSuns = (sun) =>
  [0, 1, 2, 3].map((k) => {
    const [c, s] = turn(k);
    return [c * sun[0] + s * sun[2], sun[1], -s * sun[0] + c * sun[2]];
  });
function marcher({ E, cell, nx, ny, half, kk }) {
  const sl = nx * nx;
  return (p, d, start, maxN = 64, near = 0) => {
    let s = 0;
    for (let n = 0; n < maxN; n++) {
      const t = (start + n) * cell,
        i = Math.floor((p[0] + d[0] * t + half) / cell),
        j = Math.floor((p[1] + d[1] * t) / cell) + 1,
        k = Math.floor((p[2] + d[2] * t + half) / cell);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nx) break;
      s += E[j * sl + k * nx + i] * (near && t < 1.2 ? 1 + near : 1);
    }
    return s * kk;
  };
}

function tuftSun(march, sunL, p, r, cell, fine) {
  const st = Math.max(0.7, (r / cell) * 0.8),
    o = r * 0.6;
  if (fine) {
    const a = Math.round(p[0] * 97),
      b = Math.round(p[1] * 89),
      c = Math.round(p[2] * 83),
      h1 = (hash(a, b, c) - 0.5) * 2,
      h2 = (hash(c, a, b + 3) - 0.5) * 2;
    return sunL.map((s) => {
      const q = [p[0] - s[2] * o * h1, p[1] + o * h2, p[2] + s[0] * o * h1];
      return 0.7 * Math.exp(-march(q, s, st * 0.6, 64, 1.0)) + 0.3 * Math.exp(-march(p, s, st, 64, 1.0));
    });
  }
  return sunL.map((s) => {
    const sx = -s[2] * o,
      sz = s[0] * o;
    return (
      (Math.exp(-march([p[0] + sx, p[1] + o * 0.4, p[2] + sz], s, st, 64, 1.0)) +
        Math.exp(-march([p[0] - sx, p[1] + o * 0.4, p[2] - sz], s, st, 64, 1.0)) +
        Math.exp(-march([p[0], p[1] - o * 0.5, p[2]], s, st, 64, 1.0))) /
      3
    );
  });
}

export function relight(m, sun) {
  const { cell } = m.grid,
    march = marcher(m.grid),
    sunL = localSuns(sun);
  const b8 = (v) => (sat(v) * 255 + 0.5) | 0,
    p4 = (a) => (b8(a[0]) | (b8(a[1]) << 8) | (b8(a[2]) << 16) | (b8(a[3]) << 24)) >>> 0;
  const d = m.data,
    du = new Uint32Array(d.buffer, d.byteOffset, d.length);
  let ms = 0;
  for (let i = 0; i < m.count; i++) {
    const o = i * TSTRIDE,
      T = tuftSun(march, sunL, [d[o], d[o + 1], d[o + 2]], d[o + 14], cell, m.grid.fine);
    du[o + 8] = p4(T);
    ms += (T[0] + T[1] + T[2] + T[3]) / 4;
  }
  m.msun = ms / Math.max(1, m.count);
  const cache = new Map(),
    q = Math.max(cell, 0.25);
  const wood = (x, y, z, st) => {
    const k = (Math.floor(x / q) + 512) * 1048576 + (Math.floor(y / q) + 512) * 1024 + Math.floor(z / q) + 512;
    let v = cache.get(k);
    if (v === undefined) {
      v = p4(sunL.map((s) => Math.exp(-march([x, y, z], s, st))));
      cache.set(k, v);
    }
    return v;
  };
  if (m.segs) {
    const s = m.segs,
      su = new Uint32Array(s.buffer, s.byteOffset, s.length);
    for (let i = 0; i < m.nseg; i++) {
      const o = i * TSTRIDE;
      su[o + 8] = wood(s[o], s[o + 1], s[o + 2], s[o + 3] / cell + 0.8);
    }
  }
  for (const l of m.wood.lods) {
    const v = l.v,
      vu = new Uint32Array(v.buffer, v.byteOffset, v.length);
    for (let i = 0; i < l.nv; i++) {
      const o = i * WSTRIDE;
      vu[o + 6] = wood(v[o], v[o + 1], v[o + 2], 1.2);
    }
  }
}

function buildWood(B, limbOf, H, light, opt) {
  const b8 = (v) => (sat(v) * 255 + 0.5) | 0,
    p4 = (a, b, c, d) => (b8(a) | (b8(b) << 8) | (b8(c) << 16) | (b8(d) << 24)) >>> 0;
  const lods = [];
  const cache = B.map((b) => {
    const f = b.pts,
      n = f.length / 4,
      out = [];
    for (let i = 0; i < n; i++)
      out.push(
        f[i * 4 + 3] > 0.004 || i === 0 ? light([f[i * 4], f[i * 4 + 1], f[i * 4 + 2]], f[i * 4 + 3]) : out[i - 1],
      );
    return out;
  });
  for (const lod of [0, 1]) {
    const V = [],
      Vu = [],
      Ix = [];
    let nv = 0;
    const rmin = lod ? Math.max(0.012, H * 0.0022) : 0.0035;
    B.forEach((b, bi) => {
      const f = b.pts,
        n = f.length / 4;
      if (n < 2 || f[3] < rmin) return;
      if (lod && b.root) return;
      const r0 = f[Math.min(7, f.length - 1)];
      const sides = lod
        ? r0 > 0.08
          ? 6
          : r0 > 0.03
            ? 4
            : 3
        : r0 > 0.1
          ? 14
          : r0 > 0.05
            ? 9
            : r0 > 0.02
              ? 6
              : r0 > 0.01
                ? 4
                : 3;
      const step = lod ? (r0 > 0.08 ? 2 : 3) : 1;
      const lb = B[limbOf[bi]],
        ph = hash(limbOf[bi], 5);
      let t = norm([f[4] - f[0], f[5] - f[1], f[6] - f[2]]),
        nr = perp(t),
        vacc = hash(bi, 3) * 3;
      const circ = Math.max(1, Math.round((2 * Math.PI * r0) / 0.6));
      const ring = [];
      for (let i = 0; i < n; i += step) {
        ring.push(i);
        if (f[i * 4 + 3] < rmin * 0.6) break;
      }
      if (ring[ring.length - 1] !== n - 1 && f[(n - 1) * 4 + 3] >= rmin * 0.6) ring.push(n - 1);
      const base = nv;
      ring.forEach((i, ri) => {
        const p = [f[i * 4], f[i * 4 + 1], f[i * 4 + 2]],
          r = f[i * 4 + 3];
        const a = ring[Math.max(0, ri - 1)] * 4,
          c = ring[Math.min(ring.length - 1, ri + 1)] * 4;
        const t2 = norm([f[c] - f[a], f[c + 1] - f[a + 1], f[c + 2] - f[a + 2]]);
        if (ri) {
          const q = ring[ri - 1] * 4;
          vacc += Math.hypot(p[0] - f[q], p[1] - f[q + 1], p[2] - f[q + 2]);
        }
        nr = norm(sub(nr, mul(t2, dot(nr, t2))));
        const bt = cross(t2, nr);
        const [T4, ao] = cache[bi][i];
        const reach =
          lb.order >= 1 && !b.root ? sat(Math.hypot(p[0] - lb.pts[0], p[1] - lb.pts[1], p[2] - lb.pts[2]) / 4) : 0;
        const s4 = p4(T4[0], T4[1], T4[2], T4[3]);
        const hm = sat(
          Math.max(p[1] / H, b.order > 0 && !b.root ? 0.25 + 0.75 * sat(1 - r / 0.08) * 0.6 + (p[1] / H) * 0.5 : 0),
        );
        for (let k = 0; k <= sides; k++) {
          const an = (k / sides) * Math.PI * 2,
            cs = Math.cos(an),
            sn = Math.sin(an);
          const d = [nr[0] * cs + bt[0] * sn, nr[1] * cs + bt[1] * sn, nr[2] * cs + bt[2] * sn];
          let rr = r;
          if (b.parent < 0 && p[1] < 1.2 && !lod) rr *= 1 + 0.18 * Math.sin(an * 5 + bi) * sat(1 - p[1] / 1.2);
          V.push(p[0] + d[0] * rr, p[1] + d[1] * rr, p[2] + d[2] * rr);
          Vu.push([
            nv,
            p4(d[0] * 0.5 + 0.5, d[1] * 0.5 + 0.5, d[2] * 0.5 + 0.5, hm),
            s4,
            p4(
              ao,
              ph,
              reach,
              (b.dead || 0) > 0.5 ? 1 : 0.45 * (1 - sat((r - opt.thin[0]) / (opt.thin[1] - opt.thin[0]))),
            ),
          ]);
          V.push((k / sides) * circ, vacc);
          nv++;
        }
      });
      for (let ri = 0; ri < ring.length - 1; ri++)
        for (let k = 0; k < sides; k++) {
          const a = base + ri * (sides + 1) + k,
            c = a + sides + 1;
          Ix.push(a, a + 1, c, a + 1, c + 1, c);
        }
    });
    const buf = new Float32Array(nv * WSTRIDE),
      bu = new Uint32Array(buf.buffer);
    for (let i = 0; i < nv; i++) {
      const o = i * WSTRIDE;
      buf[o] = V[i * 5];
      buf[o + 1] = V[i * 5 + 1];
      buf[o + 2] = V[i * 5 + 2];
      bu[o + 3] = Vu[i][1];
      buf[o + 4] = V[i * 5 + 3];
      buf[o + 5] = V[i * 5 + 4];
      bu[o + 6] = Vu[i][2];
      bu[o + 7] = Vu[i][3];
    }
    lods.push({ v: buf, i: new Uint32Array(Ix), nv });
  }
  const segs = [];
  B.forEach((b, bi) => {
    const f = b.pts,
      n = f.length / 4;
    if (f[3] < Math.max(0.012, H * 0.0018) || b.root) return;
    const step = f[3] > 0.06 ? 1 : 2;
    for (let i = 0; i < n - 1; i += step) {
      const j = Math.min(n - 1, i + step);
      segs.push({
        a: [f[i * 4], f[i * 4 + 1], f[i * 4 + 2], f[i * 4 + 3]],
        b: [f[j * 4], f[j * 4 + 1], f[j * 4 + 2], f[j * 4 + 3]],
        L: cache[bi][i],
        dead: b.dead || 0,
        hm: sat(
          Math.max(
            f[i * 4 + 1] / H,
            b.order > 0 ? 0.25 + 0.75 * sat(1 - f[i * 4 + 3] / 0.08) * 0.6 + (f[i * 4 + 1] / H) * 0.5 : 0,
          ),
        ),
        thin: 1 - sat((f[i * 4 + 3] - opt.thin[0]) / (opt.thin[1] - opt.thin[0])),
      });
    }
  });
  return { lods, segs };
}
