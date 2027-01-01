import { Rng, noise, clamp, sat, mix, sstep, TAU, frameOf } from '../corals/util.js';
import { Site, K, G, H, O_R, O_G, O_L, O_O, STRIDE, COS, SIN } from '../corals/site.js';
import { SPECIES, SP } from '../corals/species.js';
import { growBody } from '../corals/massive.js';
import { growBranches } from '../corals/branch.js';
import { growCorymb } from '../corals/corymb.js';
import { growWhorl } from '../corals/plates.js';
import { shadeColony } from '../corals/shade.js';
import { recoverGrowth } from '../material/coral/growth.js';

export const MASSIF = {
  sp: 'platygyra',
  parts: 12,
  tip: 0.5,
  gain: 1.0,
  w: 0,
  fit: () => 0,
  massif: true,
  shades: [2, 1, 4, 0],
};

const GROW = { massive: growBody, bush: growBranches, corymb: growCorymb, whorl: growWhorl };

const FOOT = [
  ['corymbose', 0.36, 0.3],
  ['favites', 0.3, 0.25],
  ['pocillopora', 0.26, 0.28],
  ['turbinaria', 0.32, 0.25],
  ['corymbose', 0.3, 0.26],
  ['porites', 0.3, 0.24],
];

function labyrinth(rng, n) {
  const A = new Float32Array(n * n),
    W = 28;
  for (let w = 0; w < W; w++) {
    const a = (w / W) * Math.PI + rng.sym(0.05),
      f = (TAU / 6.3) * rng.range(0.9, 1.1),
      cx = Math.cos(a) * f,
      cy = Math.sin(a) * f,
      p = rng.range(0, TAU),
      g = Math.sqrt(2 / W);
    const dc = Math.cos(cx),
      ds = Math.sin(cx);
    for (let y = 0, i = 0; y < n; y++) {
      let c = Math.cos(y * cy + p),
        s = Math.sin(y * cy + p);
      for (let x = 0; x < n; x++, i++) {
        A[i] += g * s;
        const t = c * dc - s * ds;
        s = s * dc + c * ds;
        c = t;
      }
    }
  }
  return (x, y) => {
    x = clamp(x + n / 2, 0, n - 1.001);
    y = clamp(y + n / 2, 0, n - 1.001);
    const i = x | 0,
      j = y | 0,
      u = x - i,
      k = j * n + i;
    return mix(mix(A[k], A[k + 1], u), mix(A[k + n], A[k + n + 1], u), y - j);
  };
}

const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};

export function massif(M, S, rng, res) {
  const gy = (x, z) => S.gy(x, z),
    ph = rng.range(0, 90);
  let R = clamp(S.R * 0.75, 0.9, 1.7);
  let cx = S.p[0],
    cz = S.p[2],
    best = 1e9;
  for (let k = 0; k < 13; k++) {
    const a = k * 2.4,
      r = k ? S.R * (k < 7 ? 0.2 : 0.35) : 0,
      x = S.p[0] + Math.cos(a) * r,
      z = S.p[2] + Math.sin(a) * r,
      g = gy(x, z);
    let lo = g,
      hi = g;
    for (let q = 0; q < 8; q++) {
      const h = gy(x + Math.cos(q * 0.785) * R * 0.8, z + Math.sin(q * 0.785) * R * 0.8);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    const sc = hi - lo + r * 0.5 + (S.free(x, z) < 0.5 ? 9 : 0);
    if (sc < best) {
      best = sc;
      cx = x;
      cz = z;
    }
  }
  if (best > 2.2) R *= clamp(1 - (best - 2.2) * 0.15, 0.8, 1);
  const g0 = gy(cx, cz),
    gc = (x, z) => clamp(gy(x, z), g0 - 1.6, g0 + 0.8);
  let sx = 0,
    sz = 0,
    gm = 0;
  for (let q = 0; q < 12; q++) {
    const a = (q / 12) * TAU,
      d = clamp(gy(cx + Math.cos(a) * R * 0.8, cz + Math.sin(a) * R * 0.8) - g0, -1.5, 1.5);
    sx += (d * Math.cos(a)) / (R * 0.8) / 6;
    sz += (d * Math.sin(a)) / (R * 0.8) / 6;
    gm += d / 12;
  }
  const base = (u, v) => g0 + Math.max(gm, -0.15) + 0.5 * (sx * u + sz * v);
  let room = 9;
  for (let q = 0; q < 7; q++) {
    const a = q * 1.047,
      r = q ? R * 0.5 : 0,
      u = Math.cos(a) * r,
      v = Math.sin(a) * r;
    room = Math.min(room, S.ceil(cx + u, cz + v) - base(u, v));
  }
  const Ht = clamp(Math.min(R * rng.range(0.78, 0.86), room + 0.3), Math.min(0.75, R * 0.7), 1.3);
  const ea = rng.range(0, TAU),
    turn = rng.chance(0.5) ? 1 : -1,
    L = [];
  L.push([-Math.cos(ea) * R * 0.1, -Math.sin(ea) * R * 0.1, R * 0.86, Ht, 1.1, ea]);
  const nl = R > 1.1 ? 2 : 1;
  for (let k = 0; k < nl; k++) {
    const a = ea + turn * ([0.1, 2.2, -1.9][k] + rng.sym(0.3)),
      r = R * [0.66, 0.54, 0.45][k] * rng.range(0.92, 1.08),
      d = R * 1.18 - r * 0.78;
    L.push([
      Math.cos(a) * d,
      Math.sin(a) * d,
      r,
      Ht * [0.74, 0.6, 0.5][k] * rng.range(0.92, 1.08),
      rng.range(1.0, 1.15),
      a + 1.2,
    ]);
  }
  for (const l of L) {
    l.push(Math.cos(l[5]), Math.sin(l[5]));
  }
  const pe = rng.range(2.1, 2.4);
  const field = (u, h, v) => {
    let m = -9;
    for (const l of L) {
      const du = u - l[0],
        dv = v - l[1],
        x = (du * l[6] + dv * l[7]) / (l[2] * l[4]),
        z = (-du * l[7] + dv * l[6]) / l[2],
        y = Math.max(0, h) / l[3];
      const q = Math.pow(Math.pow(Math.hypot(x, z), pe) + Math.pow(y, pe), 1 / pe);
      m = smax(m, (1 - q) * l[2], 0.14 * R);
    }
    return -m;
  };
  const warp = (u, h, v) =>
    R * (0.09 * noise(u * 0.8 + ph, h * 0.8, v * 0.8) + 0.03 * noise(u * 1.9, h * 1.9 + ph, v * 1.9));
  const F = (u, h, v) => field(u, h, v) - warp(u, h, v);
  const e = clamp(S.d * 0.0024, 0.02, 0.032),
    na = clamp(Math.round((TAU * R) / e / 4) * 4, 160, 320),
    nr = clamp(Math.round((R * 1.5) / e), 48, 96);
  const N = 1 + na * nr,
    P = new Float32Array(N * 3),
    D = new Float32Array(N * 3),
    hc = Ht * 0.12;
  const hit = (k, dx, dy, dz) => {
    let t = R * 1.8 + 0.3;
    for (let i = 0; i < 60; i++) {
      const f = F(dx * t, hc + dy * t, dz * t);
      if (f < 0.004 || t < 0.05) break;
      t -= Math.max(f * 0.7, 0.01);
    }
    P[k * 3] = dx * t;
    P[k * 3 + 1] = hc + dy * t;
    P[k * 3 + 2] = dz * t;
    D[k * 3] = dx;
    D[k * 3 + 1] = dy;
    D[k * 3 + 2] = dz;
  };
  const thMax = Math.PI * 0.5 + 0.12;
  hit(0, 0, 1, 0);
  for (let j = 1; j <= nr; j++)
    for (let i = 0; i < na; i++) {
      const th = (j / nr) * thMax,
        a = (i / na) * TAU,
        s = Math.sin(th);
      hit(1 + (j - 1) * na + i, Math.cos(a) * s, Math.cos(th), Math.sin(a) * s);
    }
  const pitch = Math.max(0.1, e * 4.2),
    arc = new Float32Array(N),
    ls = 6.3 / pitch;
  let far = 0;
  for (let i = 0; i < na; i++)
    for (let j = 1; j <= nr; j++) {
      const k = 1 + (j - 1) * na + i,
        q = j > 1 ? k - na : 0;
      arc[k] = arc[q] + Math.hypot(P[k * 3] - P[q * 3], P[k * 3 + 1] - P[q * 3 + 1], P[k * 3 + 2] - P[q * 3 + 2]);
      far = Math.max(far, arc[k]);
    }
  const lab = labyrinth(rng, Math.ceil(far * ls * 2) + 8),
    B = new Float32Array(N),
    amp = pitch * 0.1;
  for (let k = 0; k < N; k++) {
    const a = k ? (((k - 1) % na) / na) * TAU : 0;
    B[k] = sstep(-1.5, 0.9, lab(Math.cos(a) * arc[k] * ls, Math.sin(a) * arc[k] * ls));
  }
  const id = (i, j) => (j === 0 ? 0 : 1 + (j - 1) * na + ((i + na) % na));
  const W = new Float32Array(N * 3),
    up = new Float32Array(N);
  let top = -1e9;
  for (let k = 0; k < N; k++) {
    const j = k ? Math.floor((k - 1) / na) + 1 : 0,
      f = j / nr,
      fade = 1 - sstep(0.86, 1, f),
      o = (B[k] - 0.55) * amp * fade;
    const u = P[k * 3] + D[k * 3] * o,
      h = P[k * 3 + 1] + D[k * 3 + 1] * o,
      v = P[k * 3 + 2] + D[k * 3 + 2] * o;
    const g = gc(cx + u, cz + v),
      b = base(u, v);
    let y = b + h;
    const low = sstep(0.6, 1, f);
    y = mix(y, Math.min(y, g + h * 0.6), low * 0.8);
    y = Math.max(y, Math.min(g + 0.03, b + h + 0.25));
    if (j === nr) y = Math.min(g, b) - 0.3;
    W[k * 3] = cx + u;
    W[k * 3 + 1] = y;
    W[k * 3 + 2] = cz + v;
    up[k] = y - g;
    top = Math.max(top, y);
  }
  const crease = new Float32Array(N);
  for (let j = 2; j < nr; j++)
    for (let i = 0; i < na; i++) {
      const k = id(i, j),
        w = Math.max(2, Math.round(0.3 / e)),
        a = id(i - w, j),
        b = id(i + w, j),
        c = id(i, Math.max(0, j - w)),
        d = id(i, Math.min(nr - 1, j + w));
      let s = 0;
      for (let q = 0; q < 3; q++)
        s += (P[k * 3 + q] - 0.25 * (P[a * 3 + q] + P[b * 3 + q] + P[c * 3 + q] + P[d * 3 + q])) * D[k * 3 + q];
      crease[k] = s;
    }
  res.partSp = ['platygyra'];
  M.col = S.col;
  const mid = base(0, 0) + Ht * 0.4;
  res.recs.push(cx, mid, cz, R * 1.2, 0, 1, 0, 1, cx, g0 - R * 0.6, cz, R * 0.3);
  M.mat = 3;
  M.uvs = 1 / 0.3;
  M.extra = 1;
  M.canopy = 0;
  M.fade = 0;
  M.soft = 0;
  const v0 = M.nv,
    i0 = M.ni;
  for (let k = 0; k < N; k++) {
    const j = k ? Math.floor((k - 1) / na) + 1 : 0,
      f = j / nr,
      b = sat(B[k]);
    const ao = clamp(
      mix(0.88, 1.0, b) * clamp(1 + crease[k] * 5, 0.62, 1.05) * mix(0.6, 1, sstep(0, 0.4, up[k])),
      0.4,
      1,
    );
    M.soft = sstep(0.93, 1, f) * 0.5;
    M.v(
      W[k * 3],
      W[k * 3 + 1],
      W[k * 3 + 2],
      0,
      1,
      0,
      0,
      0,
      ao,
      0.06 * sstep(0.6, 1, b) + 0.25 * sstep(0.9, 0.97, f),
      0,
      sat(0.3 + 0.4 * b),
    );
  }
  M.soft = 0;
  M.extra = 0;
  for (let i = 0; i < na; i++) {
    M.tri(v0, v0 + id(i + 1, 1), v0 + id(i, 1));
    for (let j = 1; j < nr; j++) {
      const a = v0 + id(i, j),
        b = v0 + id(i + 1, j),
        c = v0 + id(i + 1, j + 1),
        d = v0 + id(i, j + 1);
      M.tri(a, b, c);
      M.tri(a, c, d);
    }
  }
  M.finish(v0, i0);
  for (let k = 0; k < N; k++) M.setQ(v0 + k, D[k * 3], D[k * 3 + 1] + 0.2, D[k * 3 + 2]);
  const foot = (a) => {
    const k = id(Math.round((a / TAU) * na), nr - 2);
    return Math.hypot(P[k * 3], P[k * 3 + 2]);
  };
  const clear = (x, z, r) => {
    for (let u = -r; u <= r; u += 0.4)
      for (let v = -r; v <= r; v += 0.4)
        if (u * u + v * v <= r * r + 0.01)
          res.discs.push(x + u, Math.max(gy(x + u, z + v), g0) + 1.5, z + v, 0.3, 0, 0);
  };
  for (let u = -R * 1.8; u <= R * 1.8; u += 0.4)
    for (let v = -R * 1.8; v <= R * 1.8; v += 0.4)
      if (Math.hypot(u, v) < foot(Math.atan2(v, u)) + 0.2)
        res.discs.push(cx + u, Math.max(gy(cx + u, cz + v), g0) + 1.5, cz + v, 0.3, 0, 0);
  for (const l of L) {
    const x = cx + l[0],
      z = cz + l[1],
      b = base(l[0], l[1]);
    res.colonies.push({
      base: [x, b, z],
      axis: [0, 1, 0],
      slabs: [
        [-0.3, l[3] * 0.5, l[2] * 0.8],
        [l[3] * 0.5, l[3] * 0.85, l[2] * 0.55],
      ],
      solid: 1,
    });
  }
  res.tint.push(cx, g0, cz, R, 0.3, 0.22, 0.14);
  res.H = top - g0;
  const placed = [],
    want = R > 1.1 ? 11 : 8,
    a0 = rng.range(0, TAU),
    k0 = rng.int(0, 6);
  for (let q = 0; q < 120 && placed.length < want; q++) {
    const [sp, r0, h0] = FOOT[(k0 + placed.length) % FOOT.length],
      Fm = SPECIES[SP[sp]],
      r = r0 * rng.range(1.0, 1.35);
    const a = a0 + q * 2.4 + rng.sym(0.2),
      reach = Fm.form === 'massive' ? 0.85 : 1.25,
      d = foot(a) + r * reach + rng.range(0.02, 0.25);
    const x = cx + Math.cos(a) * d,
      z = cz + Math.sin(a) * d,
      g = gy(x, z);
    if (
      Math.abs(g - g0) > 1.4 ||
      S.free(x, z) < 0.2 ||
      placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < (p[2] + r) * 0.8)
    )
      continue;
    const gx = (gy(x + 0.3, z) - gy(x - 0.3, z)) / 0.6,
      gz = (gy(x, z + 0.3) - gy(x, z - 0.3)) / 0.6;
    if (Math.hypot(gx, gz) > 1.6) continue;
    placed.push([x, z, r]);
    const tl = (Fm.tilt * 0.7) / Math.max(1, Math.hypot(gx, gz));
    let ax = -gx * tl,
      ay = 1,
      az = -gz * tl;
    const l = Math.hypot(ax, ay, az);
    ax /= l;
    ay /= l;
    az /= l;
    const fr = frameOf(ax, ay, az),
      Dd = new Float32Array(STRIDE),
      set = (k, v) => (Dd[H[k]] = v),
      part = res.partSp.length;
    Dd.set([x, g, z, ax, ay, az, ...fr]);
    set('sp', SP[sp]);
    set('seed', S.seed + 31 * q + 7);
    set('age', 25);
    set('R', r);
    set('dist', Math.max(S.d, 9));
    set('light', 1);
    set('expo', 0.7);
    set('ao', 0.9);
    set('hmax', h0 * 1.2);
    set('id', S.col + part);
    set('nx', ax);
    set('ny', ay);
    set('nz', az);
    set('vigor', 1);
    set('life', 0.7);
    set('lx', fr[1]);
    set('ly', ay);
    set('lz', fr[4]);
    for (let k = 0; k < K; k++) {
      const dx = fr[0] * COS[k] + fr[3] * SIN[k],
        dy = fr[1] * COS[k] + fr[4] * SIN[k],
        dz = fr[2] * COS[k] + fr[5] * SIN[k];
      Dd[O_R + k] = r;
      Dd[O_L + k] = 0.9;
      for (let m = 0; m < G; m++) {
        const s = (r * m) / (G - 1);
        Dd[O_G + k * G + m] = clamp((gy(x + dx * s, z + dz * s) - (g + dy * s)) * ay, -0.25, 0.25);
      }
    }
    Dd.set(
      [cx + Math.cos(a) * foot(a) * 0.6, base(0, 0) + Ht * 0.35, cz + Math.sin(a) * foot(a) * 0.6, R * 0.55, 0.8],
      O_O,
    );
    const s = new Site(Dd, 0),
      rr = new Rng(s.seed);
    M.col = S.col + part;
    M.mat = Fm.pat;
    M.uvs = 1 / Fm.tile;
    M.canopy = 0;
    M.fade = 0;
    M.extra = 0;
    M.soft = 0;
    const w0 = M.nv,
      j0 = M.ni;
    const out = GROW[Fm.form](M, s, Fm, rr, { clean: true });
    shadeColony(M, s, w0);
    recoverGrowth(M, w0, M.nv, j0, M.ni, s, Fm.form);
    if (Fm.form !== 'massive') for (let i = w0; i < M.nv; i++) M.U[i * 32 + 21] *= 0.7;
    M.canopy = 0;
    M.extra = 0;
    M.soft = 0;
    M.fade = 0;
    const h = out.H || h0;
    res.partSp.push(sp);
    res.recs.push(
      x + ax * h * 0.5,
      g + ay * h * 0.5,
      z + az * h * 0.5,
      Math.hypot(r, r, h * 0.5),
      ax,
      ay,
      az,
      1,
      x - ax * (r * 0.7 - h * 0.6),
      g - ay * (r * 0.7 - h * 0.6),
      z - az * (r * 0.7 - h * 0.6),
      r * 0.7 + h * 0.35,
    );
    clear(x, z, r);
  }
}

export function massifRecords(recs, TM, G, r, CW, src, gain) {
  const one = new Float32Array(24);
  one[15] = 0.55;
  for (let k = 0; k < r.nrec; k++) {
    const b = (G.col + k) * CW,
      s = k * 12;
    if (k) {
      const vals = {
        x: r.recs[s],
        y: r.recs[s + 1],
        z: r.recs[s + 2],
        sp: SP[r.partSp[k]],
        seed: G.seed + k * 101,
        expo: G.expo,
        dist: G.d,
      };
      TM.colonyRecord(recs, G.col + k, (q) => vals[q] ?? 0, one, {
        stray: 0,
        jit: 0.08,
        ljit: 0.04,
        gain: 0.9 * gain,
        spread: 1.2,
        du: 0.02,
        dv: 0.04,
        tipC: 0.5,
        tipTint: 0,
        accent: 0,
      });
    } else {
      recs.set(src, b);
      if (CW === 32) {
        recs[b + 27] *= 1.5;
        for (const q of [8, 12]) {
          recs[b + q] *= 0.93;
          recs[b + q + 2] *= 1.1;
        }
      }
    }
    recs.set(r.recs.subarray(s, s + 8), b);
    recs.set(r.recs.subarray(s + 8, s + 12), b + 28);
    recs[b + 7] *= (0.6 + 0.45 * G.ao) * (0.9 + 0.1 * G.light);
  }
}
