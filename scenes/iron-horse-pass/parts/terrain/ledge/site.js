//
import * as L from '../../../layout.js';
import * as V from '../../../world/geo/vast.js';
import { vRiverX, vRiverY, vRiverHalf, vastWater } from '../vast.js';
import { edgeDist } from './edge.js';
import { clamp, sat, mix, ss, bil, blur, noise, JOINTS, PAL, norm } from './kit.js';

//
export const ZONE = { west: -62, up: 110, down: 130, east: 14, hold: 1.0, room: 12, side: 7, ceil: 3 };

//
const Q0 = -140,
  QN = 480,
  QX = new Float64Array(QN),
  QY = new Float64Array(QN),
  QZ = new Float64Array(QN),
  TX = new Float64Array(QN),
  TZ = new Float64Array(QN);
for (let i = 0; i < QN; i++) {
  const s = Q0 + i,
    p = L.trackPos(s),
    a = L.trackPos(s - 6),
    b = L.trackPos(s + 6),
    l = Math.hypot(b[0] - a[0], b[2] - a[2]);
  QX[i] = p[0];
  QY[i] = p[1];
  QZ[i] = p[2];
  TX[i] = (b[0] - a[0]) / l;
  TZ[i] = (b[2] - a[2]) / l;
}
const [AX, AZ] = L.STRAIGHT.dir;
const qi = (s) => clamp(Math.round(s - Q0), 0, QN - 1);
export const railY = (s) => QY[qi(s)];
export const trackXZ = (s, lat = 0) => {
  const i = qi(s),
    d = s - (Q0 + i);
  return [QX[i] + TX[i] * d - TZ[i] * lat, QY[i], QZ[i] + TZ[i] * d + TX[i] * lat];
};
const fr = [0, 0];
//
export function frame(x, z) {
  let s = x * AX + z * AZ,
    lat = 0;
  for (let it = 0; it < 8; it++) {
    const i = qi(s),
      rx = x - QX[i],
      rz = z - QZ[i];
    lat = -rx * TZ[i] + rz * TX[i];
    const st = rx * TX[i] + rz * TZ[i];
    const j = Math.min(i, QN - 2),
      curv = TX[j] * TZ[j + 1] - TZ[j] * TX[j + 1];
    s = Q0 + i + st / Math.max(0.35, 1 - curv * lat);
    if (Math.abs(st) < 0.3 || (i === 0 && st < 0) || (i === QN - 1 && st > 0)) break;
  }
  fr[0] = s;
  fr[1] = lat;
  return fr;
}

//
export const holdHalf = (depth) => {
  const m = V.CROSSING?.works?.maxHalf;
  return clamp(3.0 + 0.19 * depth, 4, m ? m + 0.8 : 12.5);
};

//
export function makeSite(src) {
  const C = V.CROSSING || { s0: -50, s1: 210, span: [0, 44, 6], riverS: 22 };
  const s0 = C.works?.s0 ?? C.s0,
    s1 = C.works?.s1 ?? C.s1;
  const gc = (2 * src.half) / src.n,
    cell = 0.5;
  //
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (let s = s0; s <= s1 + ZONE.east; s += 10)
    for (const l of [-ZONE.up, ZONE.down]) {
      const p = trackXZ(s, l);
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      z0 = Math.min(z0, p[2]);
      z1 = Math.max(z1, p[2]);
    }
  const lim = src.half - 40;
  x0 = Math.max(x0, ZONE.west - 8);
  x1 = Math.min(x1, lim);
  z0 = Math.max(z0, -lim);
  z1 = Math.min(z1, lim);
  const i0 = Math.floor((x0 + src.half) / gc),
    j0 = Math.floor((z0 + src.half) / gc);
  const nx = Math.floor((x1 + src.half) / gc) - i0,
    nz = Math.floor((z1 + src.half) / gc) - j0,
    N = nx * nz;
  const G = { nx, nz, x0: -src.half + (i0 + 0.5) * gc, z0: -src.half + (j0 + 0.5) * gc, cell, i0, j0 };
  const F = () => new Float32Array(N);
  const cut = (A) => {
    const o = F();
    if (A) for (let j = 0; j < nz; j++) o.set(A.subarray((j + j0) * src.n + i0, (j + j0) * src.n + i0 + nx), j * nx);
    return o;
  };
  const H0 = cut(src.H);
  const S = F(),
    Lat = F(),
    Rail = F(),
    E = F(),
    WY = F(),
    W = F().fill(-1e4),
    Hold = F(),
    Allow = F(),
    Up = F(),
    Down = F(),
    Room = F();
  //
  const st = 8,
    cx = Math.ceil(nx / st) + 1,
    cz = Math.ceil(nz / st) + 1,
    cs = new Float32Array(cx * cz),
    cl = new Float32Array(cx * cz);
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) {
      const q = frame(G.x0 + i * st * cell, G.z0 + j * st * cell);
      cs[j * cx + i] = q[0];
      cl[j * cx + i] = q[1];
    }
  const river = [];
  //
  const course = (z) => {
    let a = 0;
    for (let d = -24; d <= 24; d += 6) a += vRiverX(z + d);
    return a / 9;
  };
  const ccs = new Float32Array(nz + 1);
  for (let j = 0; j <= nz; j += 8) {
    const z = G.z0 + j * cell;
    ccs[j] = 1 / Math.hypot(1, (course(z + 20) - course(z - 20)) / 40);
  }
  for (let j = 0; j < nz; j++) {
    const z = G.z0 + j * cell,
      rx = vRiverX(z),
      ry = vRiverY(z),
      rh = vRiverHalf(z),
      jb = j & ~7,
      cc = mix(ccs[jb], ccs[Math.min(jb + 8, (nz >> 3) << 3)], (j - jb) / 8);
    river.push(rx, ry, rh, cc);
    const fj = j / st,
      b = fj | 0,
      v = fj - b;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = G.x0 + i * cell,
        fi = i / st,
        a = fi | 0,
        u = fi - a,
        o = b * cx + a;
      const s = (cs[o] * (1 - u) + cs[o + 1] * u) * (1 - v) + (cs[o + cx] * (1 - u) + cs[o + cx + 1] * u) * v;
      const l = (cl[o] * (1 - u) + cl[o + 1] * u) * (1 - v) + (cl[o + cx] * (1 - u) + cl[o + cx + 1] * u) * v;
      S[k] = s;
      Lat[k] = l;
      Rail[k] = railY(s);
      const e = Math.abs(x - rx) * cc - rh;
      E[k] = e;
      WY[k] = ry;
      if (e < 6) {
        const w = vastWater(x, z);
        if (w > -1e8) {
          WY[k] = w;
          if (w > H0[k]) W[k] = w;
        }
      }
    }
  }
  //
  const P0 = Math.floor(s0) - 20,
    PN = Math.ceil(s1 - s0) + 60,
    prof = new Float32Array(PN),
    half = new Float32Array(PN);
  const at = (A, x, z) => bil(G, A, x, z);
  for (let i = 0; i < PN; i++) {
    const p = trackXZ(P0 + i);
    prof[i] = at(H0, p[0], p[2]);
  }
  //
  const Wk = C.works,
    fit = Wk && Wk.fit !== 0 && Wk.batterFixed === undefined,
    bat = new Float32Array(PN),
    dep = new Float32Array(PN);
  let tall = 10;
  for (let i = 0; i < PN; i++) {
    dep[i] = railY(P0 + i) - prof[i];
    if (P0 + i > s0 && P0 + i < s1) tall = Math.max(tall, dep[i] - 3);
  }
  const BAT =
    Wk?.batterFixed ??
    Math.min(Wk?.batter ?? 1 / 5.5, Math.max(0.08, ((Wk?.maxHalf ?? 11.5) - 1.75) / Math.min(tall, 70)));
  const gAt = (s, l) => {
    const p = trackXZ(s, l);
    return at(H0, p[0], p[2]);
  };
  for (let i = 0; i < PN; i++) {
    bat[i] = BAT;
    const s = P0 + i,
      h = dep[i] - 3;
    if (!fit || h < 8 || s < s0 - 5 || s > s1 + 5) continue;
    const g0 = Math.max(gAt(s, -1), gAt(s, 1));
    let lim = 1e9,
      cliff = 0;
    for (const sd of [-1, 1]) {
      let prev = g0;
      for (let l = 2; l <= 1.75 + BAT * h + 1.5; l += 0.75) {
        const g = Math.min(gAt(s - 0.8, sd * l), gAt(s + 0.8, sd * l));
        if ((g0 - g > 5 && prev - g > 0.9) || g0 - g > 8) {
          lim = Math.min(lim, l - 1.6);
          if (g0 - gAt(s, sd * (l + 2)) > 12) cliff = 1;
          break;
        }
        prev = Math.max(g, prev - 0.5);
      }
    }
    bat[i] = clamp((lim - 1.75) / h, Math.min(BAT, 0.09), BAT);
  }
  for (let i = 0; i < PN; i++) {
    let m = 0,
      b = BAT;
    for (let d = -4; d <= 4; d++) m = Math.max(m, dep[clamp(i + d, 0, PN - 1)]);
    if (fit) {
      for (let d = -30; d <= 30; d++) b = Math.min(b, bat[clamp(i + d, 0, PN - 1)] + Math.abs(d) * 0.0024);
      half[i] = clamp(3.0 + b * m, 4, 12.5);
    } else half[i] = Wk?.batterFixed !== undefined ? clamp(1.75 + BAT * Math.max(0, m - 2) + 1.6, 4, 13) : holdHalf(m);
  }
  const profAt = (s) => prof[clamp(Math.round(s - P0), 0, PN - 1)],
    halfAt = (s) => half[clamp(Math.round(s - P0), 0, PN - 1)];
  const nz1 = noise(9071);
  const H4 = blur(H0, nx, nz, 6, 2),
    H12 = blur(H0, nx, nz, 20, 2),
    H1 = blur(H0, nx, nz, 3, 1);
  const ce = new Float32Array(cx * cz),
    cw = new Float32Array(cx * cz);
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) {
      const x = G.x0 + i * st * cell,
        z = G.z0 + j * st * cell;
      ce[j * cx + i] = x < 10 ? -edgeDist(x, z) : 40;
      cw[j * cx + i] = nz1.n2(x / 45, z / 45);
    }
  const cq = (A, i, j) => {
    const fi = i / st,
      fj = j / st,
      a = fi | 0,
      b = fj | 0,
      u = fi - a,
      v = fj - b,
      o = b * cx + a;
    return (A[o] * (1 - u) + A[o + 1] * u) * (1 - v) + (A[o + cx] * (1 - u) + A[o + cx + 1] * u) * v;
  };
  const Edge = F(),
    Lap = F(),
    falls = (V.SILL_FALLS || []).filter((f) => f && f.lip && f.foot);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = G.x0 + i * cell,
        z = G.z0 + j * cell,
        s = S[k],
        l = Lat[k],
        al = Math.abs(l),
        h = H0[k];
      const wob = cq(cw, i, j),
        ed = (Edge[k] = cq(ce, i, j));
      //
      //
      const lap = ss(-52, -47, x + 1.5 * wob) * (1 - ss(40, 52, z + 4 * wob)) * ss(4, 8, z);
      Lap[k] = lap * (1 - ss(-1, 3, ed));
      let a =
        Math.max(0.15 * ss(-6, -1, ed) + 0.85 * ss(-3, 6, ed + 1.5 * wob), lap * ss(-7, -4, ed + 1.5 * wob)) *
        (1 - ss(s1 - 6, s1 + ZONE.east, s + 8 * wob)) *
        Math.max(ss(s0 - 10, s0 - 2, s + 4 * wob), ss(30, 45, -l), lap);
      //
      a *=
        l > 0
          ? 1 - ss(ZONE.down - 50, ZONE.down - 8, l + 20 * wob)
          : Math.max(
              1 - ss(35, 65, -l + 12 * wob),
              (1 - ss(ZONE.up - 40, ZONE.up - 8, -l + 15 * wob)) * (1 - ss(30, 60, E[k] + 10 * wob)),
            );
      a *= ss(2, 14, Math.min(i, j, nx - 1 - i, nz - 1 - j) * cell);
      //
      for (const f of falls) {
        const dz = Math.max(f.lip[2] - 4 - z, z - f.foot[2] - 3, 0),
          dx = Math.max(Math.abs(x - f.lip[0]) - f.halfWidth, 0);
        a *= ss(0, 6, Math.hypot(dx, dz));
      }
      Allow[k] = a;
      //
      const hw = halfAt(s),
        on = ss(s0 - 6, s0 - 2, s) * (1 - ss(s1 + 2, s1 + 8, s));
      //
      const sp = C.works?.span || C.span || [0, 0];
      const open = ss(sp[0] + 2, sp[0] + 7, s) * (1 - ss(sp[1] - 7, sp[1] - 2, s));
      //
      const below = ss(
        fit ? 5 : 8,
        fit ? 11 : 16,
        profAt(s < (sp[0] + sp[1]) / 2 ? Math.min(s, sp[0] - 2) : Math.max(s, sp[1] + 2)) - h,
      );
      const hd = (1 - ss(hw, hw + 3, al)) * on * (1 - open) * (1 - below);
      Hold[k] = hd;
      const free = sat(Math.max(ss(hw, hw + 5, al), 1 - on, open, below));
      Room[k] = mix(0.6, ZONE.side, free) * a * ss(-1.5, 2.5, E[k]);
      //
      const ia = clamp(i, 4, nx - 5),
        ja = clamp(j, 4, nz - 5),
        kk = ja * nx + ia,
        sl = Math.hypot(H1[kk + 4] - H1[kk - 4], H1[kk + 4 * nx] - H1[kk - 4 * nx]) / (8 * cell);
      //
      const room =
        mix(ZONE.hold, Math.max(ZONE.room, ZONE.side * Math.min(sl, 4)), free) *
        a *
        ss(-0.5, 3, E[k]) *
        ss(-3.5, 0, ed);
      //
      const ceil = Math.max(h, Rail[k] - ZONE.ceil - 0.25 * Math.max(0, al - hw));
      Up[k] = Math.max(0, Math.min(room, ceil - h));
      Down[k] = Math.max(0, Math.min(room, h - (WY[k] + 0.4) + 50 * ss(15, 40, E[k])));
    }
  const site = {
    ...G,
    N,
    H0,
    H4,
    H12,
    S,
    Lat,
    Rail,
    E,
    WY,
    W,
    Hold,
    Allow,
    Up,
    Down,
    Room,
    Edge,
    Lap,
    rock0: cut(src.rock),
    scree0: cut(src.scree),
    forest0: cut(src.forest),
    grav0: cut(src.grav),
    river: Float32Array.from(river),
    cross: {
      s0,
      s1,
      span: (C.works?.span || C.span || [0, 44]).slice(0, 2),
      riverS: C.riverS ?? 20,
      waterY: C.waterY ?? vRiverY(0),
    },
    P0,
    prof,
    half,
    sun: norm(L.SUN_DIR),
  };
  return site;
}

//
export function live(site) {
  const { nx, nz, x0, z0, cell } = site;
  site.at = (A, x, z) => bil(site, A, x, z);
  site.k = (x, z) => clamp(Math.round((z - z0) / cell), 0, nz - 1) * nx + clamp(Math.round((x - x0) / cell), 0, nx - 1);
  site.near = (A, x, z) => A[site.k(x, z)];
  site.inside = (x, z) => x > x0 + 1 && z > z0 + 1 && x < x0 + (nx - 2) * cell && z < z0 + (nz - 2) * cell;
  site.X = (i) => x0 + i * cell;
  site.Z = (j) => z0 + j * cell;
  site.frame = frame;
  site.trackXZ = trackXZ;
  site.railY = railY;
  site.profAt = (s) => site.prof[clamp(Math.round(s - site.P0), 0, site.prof.length - 1)];
  site.halfAt = (s) => site.half[clamp(Math.round(s - site.P0), 0, site.half.length - 1)];
  //
  site.riverAt = (z) => {
    const j = clamp(Math.round((z - z0) / cell), 0, nz - 1) * 4,
      r = site.river;
    return [r[j], r[j + 1], r[j + 2], r[j + 3]];
  };
  site.grad = (A, x, z, e = 1) => [
    (bil(site, A, x + e, z) - bil(site, A, x - e, z)) / (2 * e),
    (bil(site, A, x, z + e) - bil(site, A, x, z - e)) / (2 * e),
  ];
  site.normal = (A, x, z, e = 1) => {
    const g = site.grad(A, x, z, e);
    return norm([-g[0], 1, -g[1]]);
  };
  site.joints = JOINTS;
  site.pal = PAL;
  return site;
}
export function plain(o) {
  const r = {};
  for (const k in o) if (typeof o[k] !== 'function' && k !== 'joints' && k !== 'pal') r[k] = o[k];
  return r;
}
