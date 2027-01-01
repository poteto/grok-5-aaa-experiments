//
//
//
import { clamp, mix, ss, norm, mix3, mul3, add, sub, project, n2, fbm, blur } from './util.js';
import { fragment, fracture, rest, emit } from './stone.js';

const GRASS = [
  [0.085, 0.095, 0.04],
  [0.12, 0.115, 0.05],
  [0.16, 0.13, 0.062],
];
//
const LEAF = [
  [
    [0.036, 0.056, 0.03],
    [0.05, 0.07, 0.036],
    [0.08, 0.09, 0.04],
  ],
  [
    [0.062, 0.085, 0.03],
    [0.09, 0.105, 0.036],
    [0.15, 0.12, 0.04],
  ],
  [
    [0.1, 0.095, 0.035],
    [0.14, 0.11, 0.04],
    [0.15, 0.075, 0.035],
  ],
  [
    [0.05, 0.07, 0.03],
    [0.075, 0.09, 0.034],
    [0.13, 0.11, 0.04],
  ],
];
const BARK = [0.1, 0.085, 0.07];

//
export function nearCams(S, cams) {
  return (cams || []).filter((C) => {
    let best = 1e9;
    for (let k = 0; k < S.N; k += 37)
      if (S.rock[k]) best = Math.min(best, Math.hypot(S.X(k) - C.e[0], S.H[k] - C.e[1], S.Z(k) - C.e[2]));
    return (best * C.t) / 540 < 0.11;
  });
}

function readFace(S, seen, keep, Z, skip) {
  const tris = [];
  let sx = 0,
    sz = 0;
  for (const P of S.pieces) {
    const p = P.pos,
      I = P.idx,
      at = P.uv && P.atlas && P.atlas.w ? P.atlas : null;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3,
        x = p[a],
        y = p[a + 1],
        z = p[a + 2];
      const w = seen(x, y, z);
      if (w <= 0 || (skip && skip(x, y, z))) continue;
      const ux = p[b] - p[a],
        uy = p[b + 1] - p[a + 1],
        uz = p[b + 2] - p[a + 2],
        vx = p[c] - p[a],
        vy = p[c + 1] - p[a + 1],
        vz = p[c + 2] - p[a + 2];
      let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const ar = Math.hypot(n[0], n[1], n[2]);
      if (ar < 1e-6) continue;
      n = mul3(n, 1 / ar);
      if (P.nrm && n[0] * P.nrm[a] + n[1] * P.nrm[a + 1] + n[2] * P.nrm[a + 2] < 0) n = mul3(n, -1);
      let L = P.lit,
        A = P.aux,
        q = I[t] * 4,
        lq = q;
      if (at) {
        q =
          (clamp((P.uv[I[t] * 2 + 1] * at.h) | 0, 0, at.h - 1) * at.w +
            clamp((P.uv[I[t] * 2] * at.w) | 0, 0, at.w - 1)) *
          4;
        if (at.lit) {
          L = at.lit;
          lq = q;
        }
        if (at.aux) A = at.aux;
        else q = I[t] * 4;
      }
      sx += n[0] * ar;
      sz += n[2] * ar;
      tris.push({
        A: [x, y, z],
        B: [p[b], p[b + 1], p[b + 2]],
        C: [p[c], p[c + 1], p[c + 2]],
        n,
        w,
        cav: L ? L[lq + 1] / 255 : 1,
        sun: L ? L[lq + 2] / 255 : 0.5,
        fresh: A ? A[q] / 255 : 0,
        flow: A ? A[q + 1] / 255 : 0,
        turf: A ? A[q + 3] / 255 : 0,
      });
    }
  }
  if (tris.length < 50) return null;
  const l = Math.hypot(sx, sz) || 1,
    o = [sx / l, sz / l],
    u = [o[1], -o[0]];
  const U = (q) => q[0] * u[0] + q[2] * u[1],
    D = (q) => q[0] * o[0] + q[2] * o[1];
  let u0 = 1e9,
    u1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  for (const T of tris) {
    const a = U(T.A);
    if (a < u0) u0 = a;
    if (a > u1) u1 = a;
    if (T.A[1] < y0) y0 = T.A[1];
    if (T.A[1] > y1) y1 = T.A[1];
  }
  const c = Math.max(0.25 * Z, Math.sqrt(((u1 - u0) * (y1 - y0)) / 120000)),
    W = Math.ceil((u1 - u0) / c) + 2,
    Hh = Math.ceil((y1 - y0) / c) + 2,
    N = W * Hh;
  const dep = new Float32Array(N).fill(-1e9),
    id = new Int32Array(N).fill(-1);
  tris.forEach((T, ti) => {
    const ax = (U(T.A) - u0) / c,
      ay = (T.A[1] - y0) / c,
      bx = (U(T.B) - u0) / c,
      by = (T.B[1] - y0) / c,
      cx = (U(T.C) - u0) / c,
      cy = (T.C[1] - y0) / c;
    const da = D(T.A),
      db = D(T.B),
      dc = D(T.C),
      det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    const put = (k, d) => {
      if (d > dep[k]) {
        dep[k] = d;
        id[k] = ti;
      }
    };
    put(clamp(ay | 0, 0, Hh - 1) * W + clamp(ax | 0, 0, W - 1), da);
    if (Math.abs(det) < 1e-6) return;
    for (
      let j = Math.max(0, Math.floor(Math.min(ay, by, cy)));
      j <= Math.min(Hh - 1, Math.ceil(Math.max(ay, by, cy)));
      j++
    )
      for (
        let i = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
        i <= Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
        i++
      ) {
        const s = ((i - ax) * (cy - ay) - (cx - ax) * (j - ay)) / det,
          t = ((bx - ax) * (j - ay) - (i - ax) * (by - ay)) / det;
        if (s >= -0.05 && t >= -0.05 && s + t <= 1.05) put(j * W + i, da + (db - da) * s + (dc - da) * t);
      }
  });
  for (let pass = 0; pass < 2; pass++)
    for (let k = W; k < N - W; k++)
      if (id[k] < 0) {
        const a = id[k - W] >= 0 && id[k + W] >= 0 ? k - W : id[k - 1] >= 0 && id[k + 1] >= 0 ? k - 1 : -1;
        if (a >= 0) {
          dep[k] = dep[a];
          id[k] = id[a];
        }
      }
  const world = (i, j, d) => {
    const a = u0 + i * c;
    return [u[0] * a + o[0] * d, y0 + j * c, u[1] * a + o[1] * d];
  };
  const at = (i, j) => {
    i = Math.round(i);
    j = Math.round(j);
    return i < 0 || j < 0 || i >= W || j >= Hh ? -1 : j * W + i;
  };
  const dAt = (i, j, f) => {
    const k = at(i, j);
    return k < 0 || id[k] < 0 ? f : dep[k];
  };
  const F = dep.slice(),
    top = new Int32Array(W).fill(-1);
  for (let i = 0; i < W; i++) {
    let v = -1e9;
    for (let j = 0; j < Hh; j++) {
      const k = j * W + i;
      if (id[k] >= 0) {
        v = dep[k];
        top[i] = j;
      } else F[k] = v;
    }
    for (let j = Hh - 1; j >= 0; j--) {
      const k = j * W + i;
      if (F[k] > -1e8) v = F[k];
      else F[k] = v > -1e8 ? v : 0;
    }
  }
  const m = (v) => Math.max(1, Math.round((v * Z) / c));
  const B1 = blur(F, W, Hh, m(1.2));
  const tread = new Float32Array(N),
    joint = new Float32Array(N),
    ok = new Float32Array(N),
    e = m(0.6),
    e2 = m(1.5);
  for (let j = 1; j < Hh - 1; j++)
    for (let i = 1; i < W - 1; i++) {
      const k = j * W + i;
      if (id[k] < 0) continue;
      const T = tris[id[k]],
        d = dep[k],
        q = world(i, j, d);
      if (keep(q[0], q[1], q[2]) < 1.2 * Z + 0.5) continue;
      ok[k] = T.w;
      const up = dAt(i, j + e, d),
        dn = dAt(i, j - e, d);
      //
      tread[k] = clamp(((dn - up) / (2 * e * c)) * 0.9) * 0.6 + clamp((T.n[1] - 0.3) * 1.6) * 0.6;
      //
      const side = Math.max(
        Math.min(dAt(i - e2, j, d), dAt(i + e2, j, d)) - d,
        (Math.min(dAt(i - e, j, d), dAt(i + e, j, d)) - d) * 2,
      );
      joint[k] = clamp((side * 1.2 + (B1[k] - d) * 0.8) / Z + (1 - T.cav) * 0.5 + T.flow * 0.25);
    }
  return { tris, o, c, W, H: Hh, N, dep, id, world, at, dAt, top, tread, joint, ok, m };
}

//
function tuftN(F, r, p, out, s, col, n, hang, Z) {
  const sd = [-out[1], out[0]],
    k0 = r.range(0.85, 1.15),
    lean = r.g() * 0.5;
  if (Z > 1) {
    //
    for (let i = 0; i < n; i++) {
      const w = r.g() * 1.2,
        b = [p[0] + sd[0] * w * s * 0.5, p[1] + r.g() * s * 0.25, p[2] + sd[1] * w * s * 0.5];
      const d = norm([out[0] * 0.4 + sd[0] * w, mix(0.7, -0.8, hang) + r.g() * 0.5, out[1] * 0.4 + sd[1] * w]),
        l = s * r.range(0.5, 0.9);
      F.spray(
        add(b, d, -l * 0.3),
        d,
        [out[0] + r.g() * 0.5, 0.6, out[1] + r.g() * 0.5],
        l,
        l * 0.4,
        norm([out[0] + sd[0] * w * 0.5, 0.9, out[1] + sd[1] * w * 0.5]),
        col,
        k0 * r.range(0.75, 1.2),
        clamp(0.6 + r.g() * 0.3),
      );
    }
    return;
  }
  for (let i = 0; i < n; i++) {
    const w = r.g() * 0.8 + lean,
      L = s * r.range(0.35, 0.85),
      k = k0 * r.range(0.75, 1.25);
    const b = [
      p[0] + sd[0] * w * s * 0.3 + out[0] * r() * 0.2,
      p[1] + r.g() * s * 0.1,
      p[2] + sd[1] * w * s * 0.3 + out[1] * r() * 0.2,
    ];
    const lift = mix(0.9, -0.3, hang) + r.g() * 0.35,
      o = r.range(0.25, 0.75);
    const m = [
      b[0] + (out[0] * o + sd[0] * w) * L * 0.5,
      b[1] + lift * L * 0.6,
      b[2] + (out[1] * o + sd[1] * w) * L * 0.5,
    ];
    const t = [
      b[0] + (out[0] * o * 1.1 + sd[0] * w * 1.2) * L,
      b[1] + (lift - 0.6 - hang * 0.6) * L,
      b[2] + (out[1] * o * 1.1 + sd[1] * w * 1.2) * L,
    ];
    const nn = norm([out[0] + sd[0] * w, 0.9, out[1] + sd[1] * w]),
      wd = 0.04 + s * 0.1,
      R = F.R(nn, 0.8);
    const v = F.put(b[0] - sd[0] * wd, b[1], b[2] - sd[1] * wd, nn[0], nn[1], nn[2], col, k * 0.6, R * 0.5, 0.65);
    F.put(b[0] + sd[0] * wd, b[1], b[2] + sd[1] * wd, nn[0], nn[1], nn[2], col, k * 0.6, R * 0.5, 0.65);
    F.put(m[0] - sd[0] * wd * 0.8, m[1], m[2] - sd[1] * wd * 0.8, nn[0], nn[1], nn[2], col, k, R, 1);
    F.put(m[0] + sd[0] * wd * 0.8, m[1], m[2] + sd[1] * wd * 0.8, nn[0], nn[1], nn[2], col, k, R, 1);
    F.put(t[0], t[1], t[2], nn[0], nn[1], nn[2], col, k * 1.2, R * 1.2, 1.2);
    F.G.q(v, v + 1, v + 3, v + 2);
    F.G.t(v + 2, v + 3, v + 4);
  }
}

//
function cling(F, r, p, out, S, pal, droop, Z) {
  const O = [out[0], 0, out[1]],
    A = [-out[1], 0, out[0]],
    G = F.G,
    far = Z > 1;
  const main = mix3(pal[0], pal[1], r()),
    tone = r.range(0.9, 1.15),
    C = add(add(p, O, S * 0.4), [0, 1, 0], S * (0.3 - droop * 0.6));
  const ns = far ? 6 : 7 + ((S * 2) | 0),
    bias = r.g() * 0.7,
    spread = r.range(1.6, 3.2),
    flat = r.range(0.5, 1.1);
  for (let i = 0; i < ns; i++) {
    const a = (r() - 0.5) * spread + bias,
      len = S * (i ? r.range(0.35, 1.1) : 1.35);
    let d = norm(
      add(add(mul3(O, r.range(0.4, 1.1)), A, Math.sin(a) * 1.2), [0, 1, 0], r.range(0.2, 1.4) * flat - droop),
    );
    const pts = [add(p, O, -0.15 * Z)];
    let q = pts[0];
    for (let s = 0; s < 5; s++) {
      d = norm(add(d, [r.g() * 0.3, 0.05 - droop * 0.3 - s * 0.04, r.g() * 0.3]));
      q = add(q, d, len / 5);
      pts.push(q);
    }
    if (!far) {
      G.bn[0] = O[0];
      G.bn[1] = 0.6;
      G.bn[2] = O[2];
      G.tube(pts, [0.025 * S + 0.01, 0.02 * S, 0.015 * S, 0.012, 0.01, 0.005], BARK, 3, 0.6, 1.4);
    }
    const col = r() < 0.15 ? mix3(main, pal[2], 0.7) : mix3(main, r() < 0.5 ? pal[0] : pal[1], r() * 0.7);
    const n = far ? 16 : Math.round(50 + len * 70),
      full = r.range(0.5, 1.2);
    for (let e = 0; e < n; e++) {
      const f = 0.3 + 0.7 * Math.sqrt(r()),
        g = Math.min(4.99, f * 5),
        gi = g | 0,
        ctr = mix3(pts[gi], pts[gi + 1], g - gi);
      const rad = S * (far ? 0.2 : 0.24) * full * Math.sin(f * 2.8) + 0.05 * Z;
      const dir = norm([r.g(), r.g() * 0.6 + 0.15, r.g()]),
        b = add(ctr, dir, rad * r.range(0.2, 1.1));
      const rel = norm(sub(b, C)),
        nn = norm(add(add(rel, dir, 0.6), [0, 0.5, 0]));
      const ex = clamp(0.25 + f * 0.5 + dir[1] * 0.4 + r.g() * 0.2),
        l = far ? S * r.range(0.22, 0.38) : r.range(0.14, 0.28) * clamp(S * 0.6, 0.85, 1.3);
      const ld = norm(add(add(dir, d, 0.7), [0, -0.15 - droop * 0.4, 0]));
      F.spray(
        b,
        ld,
        add(dir, [r.g(), 0.7, r.g()], 0.6),
        l,
        l * (far ? 0.45 : 0.36),
        nn,
        col,
        tone * mix(0.65, 1.3, ex) * r.range(0.85, 1.15),
        ex,
      );
    }
  }
}

//
export function dressFace(E) {
  const { S, r, FO, RG, look } = E,
    Z = E.Z || 1,
    far = Z > 1;
  const M = readFace(S, E.seen, E.keep, Z, E.skip);
  if (!M) return null;
  const { c, W, N, dep, id, world, at, dAt, top, tread, joint, ok, m, o } = M;
  const T = (k) => M.tris[id[k]],
    P = (k, off = 0) => world(k % W, (k / W) | 0, dep[k] + off * Z);
  const start = FO.G.m,
    spent = () => (FO.G.m - start) / 3 / E.budget;
  const info = { shrubs: 0, tufts: 0, stones: 0, trees: 0, sites: [] };
  const hold = new Float32Array(N),
    patch = new Float32Array(N),
    cand = [];
  const below = (k) => (top[k % W] - ((k / W) | 0)) * c;
  let area = 0;
  for (let k = 0; k < N; k++) {
    if (ok[k] < 0.2) continue;
    area += c * c;
    const t = T(k),
      x = ((k % W) * c) / Z,
      y = (((k / W) | 0) * c) / Z;
    patch[k] = fbm(x / 9 + 3.1, y / 7 + x / 20, 3);
    hold[k] = far
      ? clamp(tread[k] * 1.1 + joint[k] * 0.9 + t.turf * 0.5 + t.flow * 0.2 - t.fresh * 0.4)
      : clamp(ss(0.35, 0.8, tread[k]) + ss(0.35, 0.9, joint[k]) * 0.9 + t.turf * 0.3 - t.fresh * 0.4);
  }
  const holdB = blur(hold, W, M.H, m(2));
  for (let k = 0; k < N; k += 2)
    if (ok[k] > 0.6 && hold[k] > 0.35)
      cand.push([
        ok[k] * hold[k] * (0.4 + holdB[k] * 2) * (0.6 + 0.8 * r()) * (1 + patch[k]) * (0.8 + 0.4 * T(k).sun),
        k,
      ]);
  cand.sort((a, b) => b[0] - a[0]);
  const dist = (a, b) => Math.hypot(((a % W) - (b % W)) * c, (((a / W) | 0) - ((b / W) | 0)) * c * 0.8);
  const hubs = [],
    nh = E.hubs || clamp(Math.round(area / 320), 3, 4),
    gap = E.gap || 11;
  for (const [, k] of cand) {
    if (hubs.length >= nh) break;
    if (hubs.some((h) => dist(h.k, k) < gap)) continue;
    const first = hubs.length < nh * 0.35;
    hubs.push({
      k,
      rad: (first ? r.range(2.6, 3.6) : r.range(1.4, 2.6)) * Z,
      pal: LEAF[[1, 0, 3, 2, 0, 1, 3, 2][hubs.length % 8]],
      big: (first ? r.range(2.6, 3.4) : r.range(1.6, 2.5)) * (far ? Z * 0.7 : 1),
    });
  }
  const around = (k, rad, sy = 1) => at((k % W) + (r.g() * rad) / c, ((k / W) | 0) + (r.g() * rad * sy) / c);
  const grass = (k) => {
    const x = ((k % W) * c) / Z,
      y = (((k / W) | 0) * c) / Z,
      v = n2(x / 4, y / 4 + 9);
    return mix3(mix3(GRASS[0], GRASS[1], r()), GRASS[2], clamp(v + 0.2) * 0.8);
  };
  const outAt = (k) => {
    const n = T(k).n,
      l = Math.hypot(n[0], n[2]);
    if (l < 0.3) return o;
    const a = o[0] + (n[0] / l) * 0.7,
      b = o[1] + (n[2] / l) * 0.7,
      q = Math.hypot(a, b) || 1;
    return [a / q, b / q];
  };
  const veg = E.veg ?? 1,
    nb = far ? 5 : 16,
    gs = far ? Z * 0.8 : 1;
  const tuft = (q, s, col, hang) => {
    tuftN(FO, r, P(q, 0.05), outAt(q), s * gs, col || grass(q), nb, hang ?? (tread[q] > 0.6 ? 0.15 : 0.6), Z);
    info.tufts++;
  };
  const shrub = (q, s, pal) => {
    const p = P(q);
    if (!far) {
      if (tread[q] < 0.4) return;
      s *= 0.8;
    }
    s = Math.min(s, E.keep(p[0], p[1], p[2]) / 1.3);
    if (s < 0.5 * Z) return;
    cling(FO, r, P(q), outAt(q), s, pal, tread[q] > 0.6 ? r.range(0, 0.3) : r.range(0.4, 1), Z);
    info.shrubs++;
  };
  //
  const stone = (k, R) => {
    const p = T(k).A;
    if (E.keep(p[0], p[1], p[2]) < R + 1) return false;
    const H = (x, z) => {
      const g = S.h(x, z);
      return Math.abs(g - p[1]) > 1.5 ? p[1] - 0.2 : g;
    };
    const s = rest(r, fragment(r, r.pick(['slab', 'wedge', 'block']), 0.45, 1), R, p[0], p[2], H, {
      sink: 0.3,
      tilt: [r.g() * 0.3, r.g() * 0.3],
      roll: 0.2,
    });
    RG.sky = 0.9;
    RG.bent0 = norm([o[0] * 0.6, 1, o[1] * 0.6]);
    const tone = r.range(0.85, 1.15),
      age = r.range(0.3, 0.7);
    if (far || R < 0.5) emit(RG, r, s, look, { age, tone });
    else for (const f of fracture(r, s.F, R > 0.7 ? 3 : 2)) emit(RG, r, { ...s, F: f }, look, { age, tone, rich: R });
    info.stones++;
    return true;
  };
  const flats = [];
  for (let k = 0; k < N; k++)
    if (ok[k] > 0.5 && T(k).n[1] > 0.75 && tread[k] > 0.5) flats.push([r() * (0.5 + joint[k] + holdB[k]), k]);
  flats.sort((a, b) => b[0] - a[0]);
  const piles = [];
  for (const [, k] of flats) {
    if (piles.length >= (far ? 12 : 6)) break;
    if (piles.some((q) => dist(q, k) < gap * 0.7)) continue;
    piles.push(k);
    stone(k, r.range(0.8, 1.4));
    for (let t = 0, n = 0; t < 40 && n < 5; t++) {
      const q = around(k, 1.8 * Z, 0.4);
      if (q >= 0 && ok[q] > 0 && T(q).n[1] > 0.6 && stone(q, r.range(0.25, 0.7) * (far ? 1.4 : 1))) n++;
    }
  }
  if (veg <= 0) return info;
  //
  const run = (k, len, wid, col) => {
    let i = k % W,
      j = (k / W) | 0,
      on = 4 + ((r() * 6) | 0);
    const st = m(far ? 0.35 : 0.25),
      steps = Math.round((len * Z * (far ? 1 : 0.6)) / (st * c));
    for (let s = 0; s < steps; s++) {
      j -= st;
      let bi = i,
        bv = -1e9;
      for (let a = -2; a <= 2; a++) {
        const q = at(i + a, j);
        if (q < 0 || ok[q] <= 0) continue;
        const v = joint[q] + hold[q] * 0.3 - Math.abs(a) * 0.12;
        if (v > bv) {
          bv = v;
          bi = i + a;
        }
      }
      if (bv < -1e8) break;
      i = bi;
      const q = at(i, j),
        f = s / steps;
      if (!far) {
        if (hold[q] < 0.3) {
          if (--on < 2) break;
          continue;
        }
        tuft(q, wid * 1.2 * (1 - 0.5 * f) * r.range(0.8, 1.2), mix3(col, grass(q), 0.5), 0.55);
        continue;
      }
      if (on-- <= 0) {
        if (on < -2 - f * 5) on = 2 + ((r() * 5) | 0);
        continue;
      }
      if (hold[q] < 0.2 && r() < 0.85) continue;
      tuft(q, wid * (1 - 0.5 * f) * r.range(0.7, 1.2), mix3(col, grass(q), 0.5), 0.6);
    }
  };
  //
  const along = (k, sd, len, wid, col, pal) => {
    let i = k % W,
      j = (k / W) | 0;
    const st = m(far ? 0.4 : 0.25),
      steps = Math.round((len * Z * (far ? 1 : 0.8)) / (st * c));
    for (let s = 0; s < steps; s++) {
      i += sd * st;
      let bj = -1,
        bv = 0.2;
      for (let a = -3; a <= 3; a++) {
        const q = at(i, j + a);
        if (q < 0 || ok[q] <= 0) continue;
        const v = tread[q] + joint[q] * 0.5 - Math.abs(a) * 0.08;
        if (v > bv) {
          bv = v;
          bj = j + a;
        }
      }
      if (bj < 0) break;
      j = bj;
      const q = at(i, j),
        f = s / steps;
      if (!far && hold[q] < 0.3) break;
      if (r() < f * (far ? 0.6 : 0.3)) continue;
      tuft(q, wid * (1 - 0.5 * f) * r.range(0.7, 1.3), mix3(col, grass(q), 0.6), 0.25);
      if (r() < (far ? 0.12 : 0.06)) run(q, r.range(1, 3), wid * 0.8, col);
      if (pal && s > 3 && r() < 0.07) shrub(q, (0.8 + 0.8 * (1 - f)) * gs, pal);
    }
  };
  //
  const tree = (k, h, sp) => {
    if (!E.tree || info.trees >= E.trees) return false;
    for (let t = 0; t < 30; t++) {
      const q = t ? around(k, 3 * Z) : k;
      if (q < 0 || ok[q] <= 0 || tread[q] < 0.5) continue;
      const i = q % W,
        j = (q / W) | 0,
        th = h * r.range(0.7, 1.1),
        back = dep[q] - dAt(i, j + (th * 0.6) / c, -1e9);
      if (back < th * 0.12 || below(q) < th * 0.8) continue;
      const p = world(i, j, dep[q] + 0.3);
      if (E.tree(p, outAt(q), th, sp)) {
        info.trees++;
        return true;
      }
    }
    return false;
  };
  FO.open = far ? 1.05 : 1.15;
  //
  if (E.rim)
    for (let i = m(r.range(1, 6)); i < W - 2; i += m(r.range(4, 13) * (far ? 1 : 1.6))) {
      if (top[i] < 0) continue;
      const k = Math.max(0, top[i] - 2) * W + i;
      if (ok[k] < 0.4) continue;
      const col = mix3(GRASS[1], GRASS[2], r() * 0.6),
        n = 2 + ((r() * 5) | 0),
        big = r.range(0.6, 1.2);
      for (let t = 0; t < n; t++) {
        const ii = clamp(i + Math.round(r.g() * m(1.5)), 0, W - 1),
          q = Math.max(0, top[ii] - 2) * W + ii;
        if (ok[q] <= 0) continue;
        tuft(q, 0.8 * big, col, 0.3);
        run(q, r.range(1.5, 6) * big, 0.8 * big, col);
      }
      if (r() < 0.5) {
        const q = at(i, top[i] - m(r.range(0.5, 2)));
        if (q >= 0 && ok[q] > 0) shrub(q, r.range(1.2, 2.2) * gs * 0.8, r.pick(LEAF));
      }
    }
  hubs.forEach((h, hi) => {
    const cap = 0.15 + ((hi + 1) / hubs.length) * 0.7,
      col = mix3(h.pal[1], GRASS[1], 0.5);
    info.sites.push(P(h.k).map(Math.round));
    if (E.tree && r() < 0.8) {
      const sp = r() < 0.3 ? 'larch' : r() < 0.6 ? 'spruce' : 'fir';
      if (tree(h.k, r.range(7, 12), sp) && r() < 0.6) tree(h.k, r.range(4, 7), sp);
    }
    shrub(h.k, h.big, h.pal);
    const more = (far ? 3 : 1) + ((r() * (far ? 3 : 2)) | 0);
    for (let t = 0, n = 0; t < 60 && n < more; t++) {
      const q = around(h.k, h.rad * 0.8, 0.7);
      if (q < 0 || ok[q] < 0.3 || hold[q] < 0.35 || dist(q, h.k) < 1.2 * Z) continue;
      shrub(q, h.big * r.range(0.4, 0.7), h.pal);
      n++;
    }
    for (const sd of [-1, 1]) if (r() < 0.85) along(h.k, sd, (h.rad / Z) * r.range(0.8, 2.4), 0.65, col, h.pal);
    for (let t = 0; t < 2; t++) {
      const q = t ? around(h.k, h.rad * 0.7, 0.4) : h.k;
      if (q >= 0 && ok[q] > 0) run(q, r.range(3, 10), r.range(0.6, 0.9), col);
    }
    for (let t = 0, n = 0; t < (far ? 400 : 900) && n < (h.rad / Z) ** 2 * (far ? 5 : 14) * veg && spent() < cap; t++) {
      const q = around(h.k, h.rad * (far ? 0.9 : 0.75), far ? 0.9 : 0.6);
      if (q < 0 || ok[q] < 0.2) continue;
      if (
        far
          ? hold[q] + patch[q] * 0.8 + r.g() * 0.2 < 0.55
          : hold[q] < 0.4 || hold[q] + patch[q] * 0.6 - (dist(q, h.k) / h.rad) * 0.5 < 0.35
      )
        continue;
      tuft(q, r.range(0.45, 0.9) * (far ? 1 : 1.5 - 0.6 * clamp(dist(q, h.k) / h.rad)), r() < 0.3 ? col : null);
      n++;
    }
  });
  //
  const lone = [];
  for (let k = 0; k < N; k += 3)
    if (ok[k] > 0.7 && (far ? joint[k] > 0.25 || tread[k] > 0.3 : hold[k] > 0.6))
      lone.push([r() + joint[k] + tread[k] - holdB[k], k]);
  lone.sort((a, b) => b[0] - a[0]);
  const loners = [];
  for (const [, k] of lone) {
    if (loners.length >= nh * (far ? 0.25 : 0) || spent() > 0.95) break;
    if (hubs.some((h) => dist(h.k, k) < gap * 0.8) || loners.some((q) => dist(q, k) < gap * 0.9)) continue;
    loners.push(k);
    shrub(k, r.range(1.1, 2) * gs, r.pick(LEAF));
    run(k, r.range(2, 5), 0.6, grass(k));
    for (let t = 0; t < (far ? 5 : 30); t++) {
      const w = around(k, 0.8 * Z, 0.5);
      if (w >= 0 && ok[w] > 0 && (far || hold[w] > 0.3)) tuft(w, far ? 0.6 : 0.8, null, 0.4);
    }
  }
  //
  if (far)
    for (let t = 0, n = 0; t < 8000 && n < nh * 20 * veg && spent() < 1; t++) {
      const q = (r() * N) | 0;
      if (ok[q] < 0.4) continue;
      if (!(T(q).turf > 0.5 ? r() < 0.4 : hold[q] > 0.65 && patch[q] > 0.1)) continue;
      tuft(q, r.range(0.4, 0.8));
      n++;
      if (n % 30 === 0) run(q, r.range(2, 5), 0.6, grass(q));
    }
  FO.open = 1;
  info.area = Math.round(area);
  return info;
}
