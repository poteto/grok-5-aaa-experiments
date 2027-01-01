import * as W from '../../sunlayout.js';
import { SHOTS } from '../../shots.js';
import * as WING from '../../gen/arch-wing-plan.js';

export const TILE = 96,
  SUB = 2,
  ROW = 6,
  MAXL = 24;
const { clamp, ss, mix, noise } = W;
export const rng = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const seedOf = (s) => {
  let h = 7;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h | 0;
};

export function blur(src, n, sigma) {
  if (sigma < 0.4) return Float32Array.from(src);
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2)),
    k = 1 / (2 * r + 1);
  const a = Float32Array.from(src),
    b = new Float32Array(src.length);
  const pass = (s, d, sn, sm) => {
    for (let j = 0; j < n; j++) {
      const o = j * sm;
      let acc = 0;
      for (let i = 0; i <= Math.min(r, n - 1); i++) acc += s[o + i * sn];
      for (let i = 0; i < n; i++) {
        d[o + i * sn] = acc * k;
        if (i + r + 1 < n) acc += s[o + (i + r + 1) * sn];
        if (i - r >= 0) acc -= s[o + (i - r) * sn];
      }
    }
  };
  for (let p = 0; p < 3; p++) {
    pass(a, b, 1, n);
    pass(b, a, n, 1);
  }
  return a;
}

export function axes() {
  const S = unit(W.SUN_DIR);
  let U = W.SUN_U,
    V = W.SUN_V;
  if (!U || !V) {
    U = unit([-S[2], 0, S[0]]);
    V = [S[1] * U[2], S[2] * U[0] - S[0] * U[2], -S[1] * U[0]];
    if (V[1] < 0) V = V.map((v) => -v);
  }
  return { S, U, V };
}

function viewAxis(o, A) {
  let xx = 0,
    xy = 0,
    yy = 0,
    eye = null,
    bw = 0;
  const mid = o.at.map((v, k) => v + A.S[k] * 2);
  const own = SHOTS.find((s) => s && o.shot && s.name === o.shot && !s.staged);
  for (const s of own ? [own] : SHOTS) {
    if (!s?.p0 || !s.q0 || s.staged) continue;
    const e = s.p0.map((v, k) => (v + (s.p1 || s.p0)[k]) / 2),
      f = unit(s.q0.map((v, k) => v - e[k]));
    const d = mid.map((v, k) => v - e[k]),
      l = Math.hypot(...d),
      dn = d.map((v) => v / l);
    const face = dot(dn, f);
    if (!own && (face < 0.6 || l > 24)) continue;
    const a = dot(dn, A.U),
      b = dot(dn, A.V),
      w = own ? 1 : ss(0.6, 0.9, face) / (1 + l / 8);
    xx += w * a * a;
    xy += w * a * b;
    yy += w * b * b;
    if (w > bw) {
      bw = w;
      eye = e;
    }
  }
  const L = W.L || {},
    long = L.x1 - L.x0 > L.z1 - L.z0 ? [1, 0, 0] : [0, 0, 1];
  const a = dot(long, A.U),
    b = dot(long, A.V);
  xx += 0.05 * a * a;
  xy += 0.05 * a * b;
  yy += 0.05 * b * b;
  const t = 0.5 * Math.atan2(2 * xy, xx - yy);
  return [Math.cos(t), Math.sin(t), eye];
}

export const END = (() => {
  const E = W.CORRIDOR?.end;
  if (!E) return null;
  const D = WING.DOOR || {},
    hw = D.hw ?? 1.25,
    band = D.band ?? 0.4;
  const L = W.L || {},
    x0 = L.wx0 ?? E.x - 3,
    x1 = L.wx1 ?? E.x + 3,
    roof = (x) => (W.wingRoof ? W.wingRoof(x) : (L.wTop ?? 5));
  return {
    x: D.cx ?? E.x,
    z: E.z,
    hw: hw + band,
    out: (D.out ?? hw + 0.64) + 0.1,
    spring: D.spring ?? 2.15,
    rise: (D.rise ?? 1.05) + band,
    x0,
    x1,
    z1: L.wz1 ?? E.z + 18,
    zf: (W.CORRIDOR.shopZ ?? E.z + 8) - 0.17,
    roof,
    top: roof(x0),
    low: (W.CORRIDOR.staging?.top ?? 0.85) + 0.15,
  };
})();

export function endD(x, y) {
  const dx = Math.abs(x - END.x),
    dy = y - END.spring;
  const pier = Math.max(dx - END.out, dy - 0.25);
  const arch = (Math.hypot(dx / END.hw, Math.max(dy, 0) / END.rise) - 1) * END.hw;
  return Math.max(Math.min(pier, arch), -0.3 - y);
}

export function overEnd(eye, p) {
  if (!END || !eye) return 0;
  const dz = p[2] - eye[2];
  if (Math.abs(dz) < 0.3 || (END.z - eye[2]) * dz <= 0) return 0;
  const s = (END.z - eye[2]) / dz;
  if (s < 1) return 0;
  return 1 - ss(-0.1, 0.5, endD(eye[0] + (p[0] - eye[0]) * s, eye[1] + (p[1] - eye[1]) * s));
}

export function besideEnd(eye, p) {
  if (!END || !eye) return 0;
  const dz = p[2] - eye[2];
  if (Math.abs(dz) < 0.3 || (END.z - eye[2]) * dz <= 0) return 0;
  const s = (END.z - eye[2]) / dz;
  if (s < 1) return 0;
  const x = eye[0] + (p[0] - eye[0]) * s,
    y = eye[1] + (p[1] - eye[1]) * s;
  const d = Math.max(
    END.out - 0.2 - Math.abs(x - END.x),
    END.x0 - x,
    x - (END.x1 - 0.2),
    END.low + 0.4 - y,
    y - (END.roof(x) - 0.2),
  );
  return 1 - ss(-0.1, 0.35, d);
}

function fountainAt(o) {
  const F = W.FONT,
    Q = W.FONT_PTS;
  if (!F?.pier || !Q?.bowl) return null;
  if (Math.hypot(o.at[0] - F.pier[0], o.at[2] - F.pier[1]) > F.pierR + 1.5) return null;
  const mid = (Q.bowl[1] + F.pierH) / 2;
  const on = (x, y, z) => {
    const d = Math.min(
      Math.hypot(x - F.pier[0], z - F.pier[1]) - F.pierR,
      Math.hypot(x - Q.bowl[0], z - Q.bowl[2]) - Q.bowlR,
    );
    return (1 - ss(0.15, 0.45, d)) * ss(0.1, 0.5, y) * (1 - ss(F.pierH + 0.2, F.pierH + 0.6, y));
  };
  on.mid = (Q.bowl[1] + (Q.spout || [0, mid])[1]) / 2;
  return on;
}

function fan({ N, R, cell, C_, A_, raw, env, s0, P, K, R_, len, on, sm1, toward }) {
  const n2 = N * N,
    NB = N,
    bin = (c) => clamp(Math.floor((c + R) / cell), 0, NB - 1),
    at_ = (b) => (b + 0.5) * cell - R;
  const hit = new Float32Array(n2),
    prof = new Float32Array(NB),
    hy = new Float32Array(NB);
  let total = 0;
  for (let q = 0; q < n2; q++) {
    if (env[q] <= 0 || raw[q] <= 0) continue;
    const u = ((q % N) + 0.5) * cell - R,
      v = (((q / N) | 0) + 0.5) * cell - R,
      p = P(u, v, s0[q]);
    hit[q] = raw[q] * env[q] * on(p[0], p[1], p[2]);
    prof[bin(C_[q])] += hit[q] * cell;
    hy[bin(C_[q])] += hit[q] * cell * p[1];
    total += hit[q] * cell * cell;
  }
  if (total < 0.15) return null;
  const fine = sm1(prof, 0.035),
    wide = sm1(prof, 0.25),
    fmax = Math.max(...fine);
  const seg = sm1(prof, 0.05),
    hyS = sm1(hy, 0.08),
    pS = sm1(prof, 0.08),
    smax = Math.max(...seg);
  const merit = seg.map((v, b) => {
    if (v < Math.max(0.03, smax * 0.06)) return 0;
    const face = Math.exp(-(((hyS[b] / Math.max(pS[b], 1e-6) - on.mid) / 0.7) ** 2));
    return Math.pow(v / smax, 0.4) * (0.3 + 0.7 * face) * clamp(0.6 + (0.5 * v) / Math.max(wide[b], 0.05), 0.6, 1.4);
  });
  const rays = [];
  for (let i = 0; i < K.fanRays; i++) {
    let best = -1,
      bs = 0.05;
    for (let b = 0; b < NB; b++) {
      const s = merit[b];
      if (s <= bs) continue;
      if (rays.some((t, j) => Math.abs(t.c - at_(b)) < (j === 0 ? t.sp * 1.25 : t.sp))) continue;
      bs = s;
      best = b;
    }
    if (best < 0) break;
    let l = best,
      r = best;
    while (l > 0 && fine[l - 1] > fine[best] * 0.5) l--;
    while (r < NB - 1 && fine[r + 1] > fine[best] * 0.5) r++;
    const w = (r - l + 1) * cell;
    rays.push({
      c: at_(best),
      w,
      sp: K.fanPitch * (0.8 + 0.5 * R_()),
      g: i === 0 ? 1 : i === 1 ? 0.8 : (0.4 + 0.35 * R_()) * clamp(0.5 + (bs / rays[0].s) * 0.6, 0.6, 1),
      s: bs,
      hw: i === 0 ? clamp(w * 0.45, 0.1, 0.13) : clamp(Math.min(w * 0.45, 0.1) * (0.6 + 0.5 * R_()), 0.055, 0.11),
    });
  }
  const core = new Float32Array(n2),
    soft = new Float32Array(n2),
    b0 = new Float32Array(n2),
    b1 = new Float32Array(n2).fill(len * 1e-4),
    ws = new Float32Array(n2).fill(1e-4);
  const tmp = new Float32Array(n2);
  rays.forEach((r, i) => {
    const Ap = new Float32Array(NB),
      st = [];
    for (let q = 0; q < n2; q++) {
      const d = (C_[q] - r.c) / Math.max(r.hw, 0.08);
      if (Math.abs(d) > 2 || hit[q] <= 0) continue;
      Ap[bin(A_[q])] += hit[q] * Math.exp(-d * d) * (1 + 0.5 * clamp(A_[q] * toward, -1, 1));
    }
    const As = sm1(Ap, 0.3);
    let a = 0,
      ab = 0;
    for (let b = 0; b < NB; b++)
      if (As[b] > ab) {
        ab = As[b];
        a = at_(b);
      }
    for (let q = 0; q < n2; q++)
      if (hit[q] > 0 && Math.abs(C_[q] - r.c) < Math.max(r.hw, 0.08) * 1.2 && Math.abs(A_[q] - a) < 0.6) st.push(s0[q]);
    st.sort((x, y) => x - y);
    r.a = a;
    r.land = st.length ? clamp(st[st.length >> 1], -1.2, 1.5) : 0;
    const run = Math.min(len, K.fanLen) * (i === 0 ? 1 : 0.6 + 0.4 * R_());
    r.b0 = r.land + 0.15 + (i < 3 ? 0 : R_() * 0.6);
    r.b1 = r.land + run;
    tmp.fill(0);
    const proj = new Float32Array(NB),
      hd = 0.8;
    for (let q = 0; q < n2; q++) {
      const dc = (C_[q] - r.c) / r.hw,
        da = (A_[q] - r.a) / hd,
        d = Math.hypot(dc * 0.5, da);
      if (d > 4) continue;
      const near = 1 / (1 + d * d * d * d);
      ws[q] += near;
      b0[q] += near * r.b0;
      b1[q] += near * r.b1;
      if (Math.abs(dc) > 4) continue;
      const along = 1 - ss(0.6, 1.6, Math.abs(da)),
        b = bin(C_[q]);
      const real = clamp(0.3 + (0.8 * fine[b]) / Math.max(wide[b], 0.1), 0.3, 1.6);
      const shape =
        i === 0
          ? Math.max(1 - ss(0.3, 0.85, Math.abs(dc + 0.4)), 0.6 * (1 - ss(0.15, 0.6, Math.abs(dc - 0.75))))
          : 1 - ss(0.4, 1.4, Math.abs(dc));
      tmp[q] = shape * real * along * (0.3 + 0.7 * ss(0, 0.5, hit[q] / Math.max(raw[q], 1e-3)));
      proj[b] += tmp[q] * raw[q] * cell;
      soft[q] += Math.exp(-dc * dc * 0.1) * along * r.g * 0.35;
    }
    const pk = Math.max(1e-3, ...sm1(proj, 0.05)),
      g = r.g / Math.max(pk, 0.04);
    const body_ = new Float32Array(NB);
    for (let b = 0; b < NB; b++) body_[b] = (proj[b] * g) / (hd * 1.8);
    for (let q = 0; q < n2; q++) {
      const dc = (C_[q] - r.c) / r.hw;
      if (Math.abs(dc) > 1.5) continue;
      const da = (A_[q] - r.a) / hd;
      core[q] += body_[bin(C_[q])] * (1 - ss(0.5, 1.3, Math.abs(da)));
    }
  });
  const land = new Float32Array(n2),
    lw = new Float32Array(n2).fill(1e-4);
  for (const r of rays)
    for (let q = 0; q < n2; q++) {
      const d = (C_[q] - r.c) / 0.1,
        w = Math.exp(-d * d);
      land[q] += w * r.land;
      lw[q] += w;
    }
  for (let q = 0; q < n2; q++) {
    b0[q] /= ws[q];
    b1[q] /= ws[q];
    land[q] /= lw[q];
  }
  return { core, soft, b0, b1, land, rays };
}

export function dryAt(x, z) {
  const C = W.CORRIDOR;
  if (!C?.end || C.shopZ == null || !W.inWing?.(x, clamp(z, W.L.wz0 + 0.1, W.L.wz1 - 0.1), -0.5)) return 0;
  const f = (z - C.shopZ) / (C.end.z - C.shopZ);
  return ss(-0.1, 0.6, f);
}

export function endAt(x, z) {
  const E = W.CORRIDOR?.end;
  if (!E || !W.inWing?.(x, clamp(z, W.L.wz0 + 0.1, W.L.wz1 - 0.1), -0.5)) return 0;
  return 1 - ss(1.5, 5.5, Math.abs(z - E.z));
}

const rank = (o) => o.beam + (o.role === 'key' ? 1 : 0);

export function plan(K) {
  const A = axes();
  const list = (W.OPENINGS || [])
    .filter((o) => o.beam > 0 && o.at && o.w > 0 && o.h > 0)
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, MAXL);
  const shape = K.shape >= 0 ? K.shape : Number.isFinite(W.SHAPE) ? Math.max(W.SHAPE, 0.6) : 1,
    loose = ss(0.9, 0.3, shape);
  const quiet = (W.OPENINGS || [])
    .filter((o) => !(o.beam > 0) && o.at && o.w > 0 && o.h > 0 && W.openD)
    .map((o) => ({ u: dot(o.at, A.U), v: dot(o.at, A.V), r: Math.max(o.w, o.h), d: (p) => W.openD(o, ...p, 0) }));
  for (const o of W.THINNED || [])
    if (!(o.beam > 0) && o.at)
      for (const [x, z, a, b] of o.gaps || []) {
        const p = [x, o.at[1], z],
          u = dot(p, A.U),
          v = dot(p, A.V),
          h = Math.max(b * A.S[1], 0.05),
          w = Math.max(a, 0.05);
        quiet.push({
          u,
          v,
          r: Math.max(w, h),
          d: (q) => (Math.hypot((dot(q, A.U) - u) / w, (dot(q, A.V) - v) / h) - 1) * Math.min(w, h),
        });
      }
  const F = W.FONT,
    Q = W.FONT_PTS;
  const fp =
    F?.pier && Q?.bowl && F.dir
      ? [
          (F.pier[0] + Q.bowl[0]) / 2 + F.dir[0] * 0.4,
          (Q.bowl[1] + F.pierH) / 2 - 0.4,
          (F.pier[1] + Q.bowl[2]) / 2 + F.dir[1] * 0.4,
        ]
      : null;
  const near = (o) => Math.hypot(dot(fp, A.U) - dot(o.at, A.U), dot(fp, A.V) - dot(o.at, A.V));
  const host = fp && list.filter((o) => o.role !== 'event').sort((a, b) => near(a) - near(b))[0];
  return list.map((o) => {
    const c = o.c ?? Math.cos(((o.rot || 0) * Math.PI) / 180),
      s = o.s ?? Math.sin(((o.rot || 0) * Math.PI) / 180);
    const eu = Math.hypot(o.w * c, o.h * s),
      ev = Math.hypot(o.w * s, o.h * c),
      big = Math.max(eu, ev);
    const wide = ss(K.wide0, K.wide1, big);
    const R = Math.min(big, K.wide0) * 1.15 + K.ring * 1.3;
    let at = o.at,
      fanOK = true;
    if (wide > 0 && fp && K.fan > 0) {
      const du = dot(fp, A.U) - dot(o.at, A.U),
        dv = dot(fp, A.V) - dot(o.at, A.V);
      if (
        o === host &&
        Math.hypot((du * c + dv * s) / o.w, (dv * c - du * s) / o.h) < 0.9 &&
        Math.abs(dot(fp, A.S) - dot(o.at, A.S)) < 6
      )
        at = fp;
      else fanOK = false;
    }
    let top = 0;
    const up = (t) => at.map((v, k) => v + A.S[k] * t);
    while (top < 16 && W.inside(...up(top + 0.2).map((v, k) => (k === 1 ? Math.max(v, 0.3) : v)), 0)) top += 0.2;
    top = Math.max(top, 1.5);
    const u0 = dot(at, A.U),
      v0 = dot(at, A.V);
    const hush = quiet.filter((q) => Math.hypot(q.u - u0, q.v - v0) < R + q.r);
    return {
      o,
      id: o.id,
      at,
      R,
      top,
      cell: (2 * R) / TILE,
      u0,
      v0,
      t0: dot(at, A.S),
      c,
      s,
      wide,
      loose,
      hush,
      du: u0 - dot(o.at, A.U),
      dv: v0 - dot(o.at, A.V),
      fanOK,
    };
  });
}

export function buildField(tiles, stop, K) {
  const A = axes(),
    N = TILE,
    M = N * SUB,
    n2 = N * N;
  const rows = Math.max(1, Math.ceil(tiles.length / ROW)),
    AW = N * ROW,
    AH = N * rows;
  const t0 = new Float32Array(AW * AH * 4),
    t1 = new Float32Array(AW * AH * 4);
  const taken = [],
    out = [];
  const floorY = (x, z) => {
    const g = W.groundH ? W.groundH(x, z) : 0;
    return Number.isFinite(g) ? Math.max(g, -0.3) : 0;
  };
  tiles.forEach((T, ti) => {
    const { o, R, cell, top } = T,
      R_ = rng(seedOf(o.id) + K.seed),
      st = stop[ti];
    const at = T.at,
      wide = T.wide || 0,
      loose = T.loose || 0,
      airy = Math.max(wide, loose);
    const P = (u, v, s = 0) => [0, 1, 2].map((k) => at[k] + A.U[k] * u + A.V[k] * v + A.S[k] * s);
    const [ax, ay, eye] = viewAxis(at === o.at ? o : { ...o, at }, A),
      cx = -ay,
      cy = ax;
    const ref = Math.min(K.reachAt, top * 0.4);
    const k = new Float32Array(n2),
      env = new Float32Array(n2),
      reach = new Float32Array(n2),
      s0 = new Float32Array(n2),
      s1 = new Float32Array(n2),
      mid = new Float32Array(n2);
    const tmp = new Float32Array(SUB * SUB);
    let kmax = 1e-3,
      open = 0,
      area = 0,
      hushed = 0;
    const G = N / 3,
      gc = (2 * R) / G,
      gk = new Float32Array((G + 1) ** 2),
      gd = new Float32Array((G + 1) ** 2).fill(9);
    for (let j = 0; j <= G; j++)
      for (let i = 0; i <= G; i++) {
        const u = i * gc - R,
          v = j * gc - R,
          uu = u + T.du,
          vv = v + T.dv,
          e = Math.hypot((uu * T.c + vv * T.s) / o.w, (vv * T.c - uu * T.s) / o.h);
        if (e > 1.8) continue;
        const p = P(u, v);
        gk[j * (G + 1) + i] = W.shaftK ? Math.max(0, W.shaftK(o, ...p)) : Math.max(0, 1 - e);
        gd[j * (G + 1) + i] = W.openD ? W.openD(o, ...p, 0.6) : (e - 1) * Math.min(o.w, o.h);
      }
    const gs = (g, i, j) => {
      const x = (i + 0.5) / 3,
        y = (j + 0.5) / 3,
        a = x | 0,
        b = y | 0,
        fx = x - a,
        fy = y - b,
        q = b * (G + 1) + a;
      return mix(mix(g[q], g[q + 1], fx), mix(g[q + G + 1], g[q + G + 2], fx), fy);
    };
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = j * N + i,
          u = (i + 0.5) * cell - R,
          v = (j + 0.5) * cell - R;
        let r = 0;
        for (let b = 0; b < SUB; b++)
          for (let a = 0; a < SUB; a++) {
            const d = clamp(st[(j * SUB + b) * M + i * SUB + a], -3, 30);
            tmp[b * SUB + a] = d;
            r += 1 - ss(ref * 0.5, ref * 1.5, d);
          }
        tmp.sort();
        reach[q] = r / tmp.length;
        s0[q] = tmp[Math.floor(tmp.length * 0.2)];
        s1[q] = tmp[Math.floor(tmp.length * 0.6)];
        const uu = u + T.du,
          vv = v + T.dv,
          ea = (uu * T.c + vv * T.s) / o.w,
          eb = (vv * T.c - uu * T.s) / o.h,
          e = Math.hypot(ea, eb);
        if (e > 1.5) continue;
        k[q] = gs(gk, i, j);
        const d = gs(gd, i, j);
        env[q] = 1 - ss(-0.12, 0.15, d);
        mid[q] = Math.exp(-e * e * 3.0);
        if (wide > 0) {
          const w_ = Math.hypot(u, v) / K.wide0;
          env[q] *= mix(1, 1 - ss(0.85, 1.05, w_), wide);
          mid[q] = mix(mid[q], Math.exp(-w_ * w_ * 3.0), wide);
        }
        if (T.hush?.length && K.hush > 0 && e < 1) {
          const p = P(u, v);
          let h_ = 0;
          for (const q2 of T.hush) h_ = Math.max(h_, 1 - ss(-0.2, 0.2, q2.d(p)));
          hushed += h_;
        }
        if (k[q] > kmax) kmax = k[q];
        if (e < 1) {
          area++;
          open += reach[q];
        }
      }
    open /= Math.max(area, 1);
    hushed = Math.min(1, (2 * hushed) / Math.max(area, 1));
    const raw = Float32Array.from(reach);
    const rs = blur(reach, N, 0.07 / cell);
    for (let q = 0; q < n2; q++) reach[q] = mix(reach[q], ss(0.12, 0.55, rs[q]), 0.7);
    let crowd = 0;
    for (const t of out) {
      const dist = Math.hypot(t.at[0] - at[0], t.at[2] - at[2]);
      crowd += Math.min(1.5, t.o.beam / Math.max(o.beam, 0.3)) * (1 - ss(1.5, 6, dist));
    }
    const dry = endAt(at[0], at[2]),
      inW = !!W.inWing?.(at[0], at[2], -0.5),
      key = o.role === 'key' || (!o.role && o.beam >= 1.4),
      minor = o.role === 'event' || o.role === 'far' || (!o.role && o.beam < 1.0);
    const fleck = o.fleck ?? 0.2;
    const C_ = new Float32Array(n2),
      A_ = new Float32Array(n2);
    for (let q = 0; q < n2; q++) {
      const u = ((q % N) + 0.5) * cell - R,
        v = (((q / N) | 0) + 0.5) * cell - R;
      C_[q] = u * cx + v * cy;
      A_[q] = u * ax + v * ay;
    }
    const NB = N,
      bin = (c) => clamp(Math.floor((c + R) / cell), 0, NB - 1),
      at_ = (b) => (b + 0.5) * cell - R;
    const Lp = new Float32Array(NB),
      Kp = new Float32Array(NB),
      Mp = new Float32Array(NB);
    for (let q = 0; q < n2; q++) {
      if (env[q] <= 0) continue;
      const b = bin(C_[q]);
      Lp[b] += reach[q] * env[q] * cell;
      Kp[b] += k[q] * cell;
      Mp[b] = Math.max(Mp[b], mid[q]);
    }
    const sm1 = (a, s) => {
      const r = Math.ceil((s * 2.5) / cell),
        kk = Array.from({ length: 2 * r + 1 }, (_, j) => Math.exp(-0.5 * (((j - r) * cell) / s) ** 2));
      return a.map((_, i) => {
        let v = 0,
          w = 0;
        for (let j = -r; j <= r; j++) {
          const g = kk[j + r];
          w += g;
          if (a[i + j] != null) v += g * a[i + j];
        }
        return v / w;
      });
    };
    const Ls = sm1(Lp, 0.08),
      Ks = sm1(Kp, 0.25);
    const lmax = Math.max(1e-3, ...Ls),
      kbm = Math.max(1e-3, ...Ks);
    let c0 = 1e9,
      c1 = -1e9;
    for (let b = 0; b < NB; b++)
      if (Ls[b] > Math.max(0.12, lmax * 0.2)) {
        c0 = Math.min(c0, at_(b));
        c1 = Math.max(c1, at_(b));
      }
    const span = Math.max(0, c1 - c0);
    let want = Math.min(Math.round(span / (K.gap * 1.1)) + 1, Math.max(2, o.cols || 1), K.most);
    if (minor || crowd > 0.8 || dry > 0.4) want = Math.min(want, 2);
    if (!key && K.guard > 0 && inW) want = 1;
    if (o.beam < 0.5 || crowd > 2.2 || o.role === 'event') want = 1;
    want = Math.max(1, want);
    let crowdN = 0;
    for (const t of taken) if (Math.hypot(t.at[0] - at[0], t.at[2] - at[2]) < 8) crowdN += t.n || 0;
    if (airy > 0.5) want = Math.min(want, key ? (wide > 0.5 && !inW ? K.most : 2) : 1);
    const budget = Math.round(mix(K.budget, K.budgetWide, airy));
    if (crowdN >= budget) want = key ? 1 : 0;
    else want = Math.min(want, budget - crowdN);
    const absC = T.u0 * cx + T.v0 * cy;
    const lean = (b) => 1 - K.lean * clamp((at_(b) * cy) / clamp(o.h, 0.5, K.wide0), -1, 1);
    const merit = Ls.map(
      (l, b) =>
        Math.pow(l / lmax, 0.5) *
        ss(0.12, 0.45, l) *
        (1 - K.follow + (K.follow * Ks[b]) / kbm) *
        (1 - K.centre + K.centre * Mp[b]) *
        lean(b),
    );
    const len = Math.min(top, K.len);
    const guard = !!(eye && K.guard > 0 && END && inW);
    const W3 = (a, c, s) => P(a * ax + c * cx, a * ay + c * cy, s);
    const over = (a, c, s0_, s1_) => {
      let v = 0;
      for (let i = 0; i < 10; i++) v += overEnd(eye, W3(a, c, mix(s0_, s1_, (i + 0.5) / 10)));
      return v / 10;
    };
    const Ap0 = new Float32Array(NB);
    if (guard) {
      for (let q = 0; q < n2; q++) if (env[q] > 0) Ap0[bin(C_[q])] += reach[q] * env[q] * cell * A_[q];
      for (let b = 0; b < NB; b++)
        if (merit[b] > 0.02) merit[b] *= 1 - K.guard * over(Ap0[b] / Math.max(Lp[b], 1e-3), at_(b), 0.3, len * 0.9);
    }
    for (const t of taken) {
      const dist = Math.hypot(t.at[0] - at[0], t.at[2] - at[2]);
      if (dist > 10) continue;
      const tc = t.u * cx + t.v * cy - absC;
      if (Math.abs(tc) > R + 1) continue;
      const w = K.share * t.w * (1 - ss(5, 10, dist));
      for (let b = 0; b < NB; b++) {
        const d = (at_(b) - tc) / (K.gap * 0.8);
        merit[b] *= 1 - w * Math.exp(-d * d);
      }
    }
    const strands = [];
    const gap = Math.min(K.gap, Math.max(0.5, (span / want) * 0.9));
    const on = K.fan > 0 && T.fanOK !== false ? fountainAt({ at }) : null;
    const F_ =
      on &&
      fan({
        N,
        R,
        cell,
        C_,
        A_,
        raw,
        env,
        s0,
        P,
        K,
        R_,
        len,
        on,
        sm1,
        toward: eye ? Math.sign((dot(eye, A.U) - T.u0) * ax + (dot(eye, A.V) - T.v0) * ay) : 0,
      });
    for (let n = 0; n < (F_ ? 0 : want); n++) {
      let best = -1,
        bs = 0.05;
      for (let b = 0; b < NB; b++) {
        let s = merit[b];
        if (s <= bs) continue;
        for (const t of strands) {
          const d = Math.abs(at_(b) - t.c);
          if (d < gap) {
            s = 0;
            break;
          }
          s *= 0.6 + 0.4 * ss(gap, gap * 1.6, d);
        }
        if (s > bs) {
          bs = s;
          best = b;
        }
      }
      if (best < 0) break;
      const lead = n === 0;
      let c = at_(best);
      const w = (lead ? 1 : (n === 1 ? 0.7 : 0.45) * (0.85 + 0.3 * R_())) * (0.8 + (0.2 * Ks[best]) / kbm);
      const hw =
        K.width *
        (lead ? (key ? 1.25 : 1.05) : 0.6 + 0.3 * R_()) *
        clamp(0.6 + len * 0.08, 0.8, 1.1) *
        (1 - 0.2 * dry) *
        (1 - 0.15 * airy);
      if (guard && lead && K.aside > 0) {
        const meanA = (b) => Ap0[b] / Math.max(Lp[b], 1e-3);
        const cross = (b) => {
          let v = 0;
          const a_ = meanA(b);
          for (let i = 0; i < 16; i++) {
            const s_ = mix(0.6, len * 0.8, (i + 0.5) / 16);
            for (const o_ of [-0.6, 0, 0.6]) v += besideEnd(eye, W3(a_, at_(b) + o_ * hw, s_));
          }
          return v / 16;
        };
        const x0_ = cross(best);
        if (x0_ > 0.3) {
          let bb = best,
            bv = x0_;
          for (let b = 0; b < NB; b++) {
            const dc = Math.abs(at_(b) - c);
            if (dc > K.aside || merit[b] < bs * 0.35) continue;
            const v = cross(b) + (0.3 * dc) / K.aside + 0.2 * (1 - merit[b] / bs);
            if (v < bv) {
              bv = v;
              bb = b;
            }
          }
          best = bb;
          c = at_(best);
        }
      }
      let sa = 0,
        sw = 0,
        s2 = 0,
        sstop = [];
      for (let q = 0; q < n2; q++) {
        const d = (C_[q] - c) / hw;
        if (Math.abs(d) > 1.5) continue;
        const g = reach[q] * env[q] * Math.exp(-d * d) * (0.3 + mid[q]);
        sa += g * A_[q];
        s2 += g * A_[q] ** 2;
        sw += g;
        if (reach[q] > 0.5) sstop.push(s0[q]);
      }
      const sd = sw > 0 ? Math.sqrt(Math.max(0, s2 / sw - (sa / sw) ** 2)) : 0.3;
      const Ap = new Float32Array(NB);
      for (let q = 0; q < n2; q++) {
        const d = (C_[q] - c) / hw;
        if (Math.abs(d) < 1.5) Ap[bin(A_[q])] += reach[q] * env[q] * Math.exp(-d * d) * (0.4 + mid[q]);
      }
      const As = sm1(Ap, K.deep * 0.6);
      let a = 0,
        ab = 0;
      for (let b = 0; b < NB; b++)
        if (As[b] > ab) {
          ab = As[b];
          a = at_(b);
        }
      sstop.sort((x, y) => x - y);
      const t = {
        c,
        a,
        w,
        hw,
        hd: clamp(sd * 1.2, K.deep * 0.7, K.deep * 1.1),
        seed: R_() * 100,
        ph: R_(),
        land: sstop.length ? clamp(sstop[(sstop.length / 3) | 0], -0.8, 1.5) : 0,
        b0: lead ? 0 : K.spread * 3 * R_() * Math.min(1, len / 5),
        b1: len * (lead ? 1 : 1 - K.spread * (0.3 + 0.7 * R_())),
      };
      if (guard) {
        let s = t.b0;
        while (s < t.b1 - 1.8 && overEnd(eye, W3(a, c, s + 0.3)) > 0.5) s += 0.15;
        if (s > t.b0 && overEnd(eye, W3(a, c, s + 0.3)) <= 0.5) t.b0 = s + 0.3;
        if (!lead) t.w *= 1 - 0.4 * K.guard * over(a, c, t.b0 + 0.3, t.b1 * 0.9 + t.b0 * 0.1);
      }
      strands.push(t);
      taken.push({
        at,
        n: 1,
        u: T.u0 + t.a * ax + t.c * cx,
        v: T.v0 + t.a * ay + t.c * cy,
        w: w * Math.min(1, o.beam),
      });
    }
    const core = new Float32Array(n2),
      soft = new Float32Array(n2),
      body = new Float32Array(n2),
      b0 = new Float32Array(n2),
      b1 = new Float32Array(n2),
      ph = new Float32Array(n2);
    const carry = new Float32Array(n2),
      land = new Float32Array(n2),
      ws_ = new Float32Array(n2).fill(1e-4);
    const gy = floorY(at[0], at[2]);
    const highAt = (v) => (gy + K.high - (at[1] + A.V[1] * v)) / Math.max(A.S[1], 0.3);
    b1.fill(len * 1e-4);
    ph.fill(0.5e-4);
    const tmpc = new Float32Array(n2),
      tmps = new Float32Array(n2);
    const pool = blur(reach, N, 0.18 / cell),
      held_ = Float32Array.from(pool, (v, q) => K.carry * ss(0.1, 0.5, v) * env[q]);
    const grain = Math.min(1, K.grain * (0.85 + 0.6 * fleck));
    for (const t of strands) {
      tmpc.fill(0);
      tmps.fill(0);
      const proj = new Float32Array(NB);
      const nr = clamp(Math.round(t.hw / 0.075), 1, 4),
        rays = [];
      for (let i = 0; i < nr; i++)
        rays.push({
          c: nr === 1 ? 0 : (((i + 0.5) / nr) * 2 - 1) * 0.85 + (R_() - 0.5) * 0.4,
          w: nr === 1 ? 0.9 : ((0.5 + 0.5 * R_()) / nr) * 1.5,
          g: i === nr >> 1 ? 1 : 0.45 + 0.5 * R_(),
          b: R_() * K.spread * 2.5 * Math.min(1, len / 5),
        });
      const bundle = new Float32Array(NB),
        reachOf = new Float32Array(NB);
      for (let b = 0; b < NB; b++) {
        const dc = (at_(b) - t.c) / t.hw;
        if (Math.abs(dc) > 3) continue;
        let v = 0,
          s = 1e-4,
          o_ = 0;
        for (const r of rays) {
          const x = Math.abs(dc - r.c) / r.w,
            p = r.g * (1 - ss(1 - K.edge, 1 + K.edge, x));
          v = Math.max(v, p) + 0.25 * Math.min(v, p);
          s += p;
          o_ += p * r.b;
        }
        const whole = 1 - ss(1 - K.edge, 1 + K.edge * 0.7, Math.abs(dc));
        bundle[b] = mix(whole, v, nr === 1 ? 0 : grain) * (0.85 + 0.3 * noise(at_(b) * 13 + t.seed, 2.5, 3));
        reachOf[b] = o_ / s;
      }
      for (let q = 0; q < n2; q++) {
        const dc = (C_[q] - t.c) / t.hw,
          da = (A_[q] - t.a) / t.hd,
          d = Math.hypot(dc, da);
        if (d > 5) continue;
        const near = 1 / (1 + d * d * d * d);
        ws_[q] += near;
        b0[q] += near * (t.b0 + reachOf[bin(C_[q])]);
        b1[q] += near * t.b1;
        ph[q] += near * t.ph;
        land[q] += near * t.land;
        if (d > 3) continue;
        const held = reach[q] + (1 - reach[q]) * held_[q];
        if (d < 2.5) carry[q] = Math.max(carry[q], held_[q] * (1 - ss(1.5, 2.5, d)));
        const along_ = 1 - ss(0.5, 1.3, Math.abs(da));
        tmpc[q] = bundle[bin(C_[q])] * along_;
        tmps[q] = Math.exp(-dc * dc * 0.3) * (1 - ss(2, 3, Math.abs(dc))) * along_;
        proj[bin(C_[q])] += tmpc[q] * held * cell;
      }
      const pk = Math.max(1e-3, ...sm1(proj, 0.06)),
        g = t.w / Math.max(pk, t.hd * 0.3),
        gs_ = t.w / Math.max(t.hd * 1.6, 0.3);
      for (let q = 0; q < n2; q++) {
        core[q] += tmpc[q] * g;
        soft[q] += tmps[q] * gs_;
      }
    }
    if (F_)
      for (let q = 0; q < n2; q++) {
        core[q] = F_.core[q];
        soft[q] = F_.soft[q];
        b0[q] = F_.b0[q] * 1e-4;
        b1[q] = F_.b1[q] * 1e-4;
      }
    for (let q = 0; q < n2; q++) {
      const u = ((q % N) + 0.5) * cell - R,
        v = (((q / N) | 0) + 0.5) * cell - R;
      const edge = 1 - ss(0.8, 0.97, Math.max(Math.abs(u), Math.abs(v)) / R);
      core[q] *= edge;
      soft[q] *= edge;
      body[q] = Math.pow(k[q] / kmax, 1.5) * env[q] * edge;
      let end = Math.min(b1[q] / ws_[q], top);
      end = Math.min(end, Math.max(highAt(v) + 1.5, Math.min(top, 3)));
      b0[q] /= ws_[q];
      b1[q] = Math.max(end, b0[q] + 1.5);
      ph[q] /= ws_[q];
      land[q] /= ws_[q];
    }
    const project = (f) => {
      const B = new Float32Array(NB);
      for (let q = 0; q < n2; q++) B[bin(C_[q])] += f[q] * reach[q] * cell;
      return Math.max(...B);
    };
    const pb = project(body),
      gb = pb > 1e-3 ? clamp(1 / pb, 0.2, 3) : 0;
    for (let q = 0; q < n2; q++) body[q] *= gb;
    const lit = Float32Array.from(core, (v, q) => v * (F_ ? 1 : reach[q] + (1 - reach[q]) * carry[q]));
    const around = blur(lit, N, K.ring / cell);
    const gain =
      (((F_ ? K.fan : 1) *
        (1 - K.wideCut * wide) *
        (1 - K.hush * hushed) *
        (o.beam > 1 ? Math.pow(Math.min(o.beam, 2.5), K.beamP) : Math.pow(o.beam, 1.2)) *
        (o.role === 'key' ? K.key : 1)) /
        (1 + K.crowd * crowd)) *
      (1 - K.dryCut * dry) *
      mix(1, ss(0.03, 0.3, open), K.gate) *
      (inW ? K.wingShaft : 1);
    const bodyK = K.body * (1 - airy) * (1 - 0.3 * hushed) * (F_ || want > 0 ? 1 : 0),
      softK = (1 - 0.5 * airy) * (1 - 0.2 * hushed);
    if (F_) for (let i = 0; i < 3; i++) taken.push({ at, n: 1, u: 1e9, v: 1e9, w: 0 });
    const lo = new Float32Array(n2);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let m = 1e9,
          s = 0;
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const v = s0[clamp(j + b, 0, N - 1) * N + clamp(i + a, 0, N - 1)];
            m = Math.min(m, v);
            s += v;
          }
        lo[j * N + i] = mix(s / 9, m, 0.6);
      }
    let bound = 0,
      end = 0,
      low = -1.2;
    const ox = (ti % ROW) * N,
      oy = ((ti / ROW) | 0) * N;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = j * N + i,
          d = ((oy + j) * AW + ox + i) * 4,
          u = (i + 0.5) * cell - R,
          v = (j + 0.5) * cell - R;
        const edge = 1 - ss(0.75, 0.97, Math.max(Math.abs(u), Math.abs(v)) / R);
        const held =
          carry[q] > 0.01 ? mix(lo[q], Math.min(lo[q], land[q]), ss(0, Math.max(K.carry, 0.01), carry[q])) : lo[q];
        t0[d] = core[q];
        t0[d + 1] = soft[q] * softK * (1 - 0.5 * dry) + body[q] * bodyK * (1 - 0.7 * dry) * reach[q];
        t0[d + 2] = held;
        t0[d + 3] = mix(s1[q], lo[q], 0.3);
        if (F_) {
          t0[d + 1] = soft[q] * 0.6 + body[q] * bodyK * 0.4 * raw[q];
          t0[d + 2] = F_.land[q] - 0.2;
          t0[d + 3] = raw[q] > 0.5 ? mix(F_.land[q], s0[q], 0.6) : F_.land[q];
        } else if (guard) t0[d + 1] *= 0.8;
        t1[d] = around[q] * edge;
        t1[d + 1] = b0[q];
        t1[d + 2] = b1[q];
        t1[d + 3] = ph[q];
        if (lit[q] + t0[d + 1] * 0.4 + t1[d] > 0.01) {
          bound = Math.max(bound, Math.hypot(u, v) + cell);
          end = Math.max(end, b1[q]);
          if (F_) low = Math.min(low, b0[q] - 0.5);
        }
      }
    if (F_) for (const r of F_.rays) strands.push({ c: r.c, a: r.a, w: r.g, hw: r.hw, b0: r.b0, b1: r.b1 });
    out.push({
      ...T,
      gain,
      open,
      len,
      dry,
      bound,
      end,
      low,
      fan: F_ ? 1 : 0,
      ...(() => {
        const w_ =
          !eye || o.role === 'event' ? 0.5 : (T.u0 - dot(eye, A.U)) * ax + (T.v0 - dot(eye, A.V)) * ay < 0 ? -1 : 1;
        return { ax: ax * w_, ay: ay * w_ };
      })(),
      seed: R_(),
      strands: strands.map((t) => ({
        at: P(t.a * ax + t.c * cx, t.a * ay + t.c * cy),
        w: t.w,
        hw: t.hw,
        b0: t.b0,
        b1: t.b1,
      })),
    });
  });
  return { list: out, t0, t1, AW, AH, A };
}
