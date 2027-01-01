//
//
//
//
import * as G from '../../../world/geo/ascent.js';
import { VIEWS } from '../../../world/geo/ascent-views.js';
import { seamDist, seamX } from '../../../world/geo/forge-seam.js';
import { clamp, sat, mix, ss, ih, vn, fbm, rng } from '../snoise.js';
import { GW, GH, landView, crownCells, corridor, cellOf } from './view.js';
import { gatherGold } from './masses.js';
import { riverSight, meadowStrip } from './river.js';
import { raggedSkyline } from './compose.js';
import { hillside } from './hill.js';
import { darkAccents, archGlow } from './accents.js';

export const LAYOUT = {
  reach: 1850, //
  h: 22.5, //
  clump: 14, //
  dens: 1,
  gold: 1, //
  masses: 3, //
  isles: 1, //
  meadow: 1, //
  open: 1, //
  width: 0.12, //
  allow: 0.35, //
  ceil: 1, //
  over: 0.45, //
  full: 6000,
  close: 1400,
  gilt: 340,
  closeC: 800,
  cut: 29, //
  memory: 1, //
  treeline: 400,
  grove: 1, //
  scale: 1, //
  rough: 1, //
  ragged: 1, //
  hill: 1, //
  accents: 10, //
  dark: 36, //
  cast: 1, //
  trim: 1, //
  river: 1, //
};

const { PLAN } = G;

//
//
export function heightOf(H0, age, u, v) {
  const k = 0.72 + 0.55 * age;
  let f;
  if (v < 0.2)
    f = 0.32 + 0.26 * u; //
  else if (v < 0.48)
    f = 0.58 + 0.3 * u; //
  else if (v < 0.89)
    f = 0.88 + 0.32 * u; //
  else f = 1.2 + 0.3 * u; //
  return H0 * k * f;
}

//
const stream = (a, b, s) => rng((ih(a, b, s) * 2147483647) | 0);
const idAt = (x, z, s) => 1 + ((ih(Math.round(x * 4), Math.round(z * 4), 977 + s) * 4e6) | 0);

//
export function growLayout(env) {
  const { H, L, O } = env,
    st = {
      clumps: 0,
      cleared: 0,
      capped: 0,
      guard: 0,
      crest: 0,
      pier: 0,
      arch: 0,
      ledge: 0,
      seam: 0,
      line: 0,
      isle: 0,
      alder: 0,
      leafy: 0,
      wet: 0,
      river: 0,
    };
  let R = rng(1);
  const V = PLAN.viaduct,
    GA = PLAN.gallery,
    mouth = L.trackPos(PLAN.crossing?.s ?? (V.s0 + V.s1) / 2);
  const sun = L.SUN_DIR,
    sl = Math.hypot(sun[0], sun[2]),
    sx = sun[0] / sl,
    sz = sun[2] / sl,
    rise = sun[1] / sl;
  const ceilAt = G.crownCeil || (() => 1e9),
    tEnd = G.TORRENT_END ?? 1e9;
  //
  const uMax = O.reach;
  const owns = (x, z) => {
    const d = -seamDist(x, z);
    if (d < 3) return 0;
    const r = Math.hypot(x - mouth[0], z - mouth[2]);
    if (r > uMax + 250) return 0;
    return ss(3, 10, d) * (1 - ss(uMax, uMax + 250, r + 120 * vn(x / 150, z / 150, 71)));
  };
  //
  const shots = [...new Set(VIEWS.map((v) => v.shot))].map((s) => VIEWS.filter((v) => v.shot === s));
  const pickV = (l, n) => Array.from({ length: n }, (_, i) => l[Math.round(((i + 0.5) / n) * (l.length - 1))]);
  //
  //
  const wideAll = shots.filter((l) => Math.hypot(l[0].p[0] - l[0].loco[0], l[0].p[2] - l[0].loco[2]) > 10);
  const wide = wideAll.length > 2 ? wideAll.slice(0, -1) : wideAll,
    spare = wideAll.length > 2 ? wideAll[wideAll.length - 1] : null;
  const views = (wide.length ? wide : shots).flatMap((l) => pickV(l, 3));
  const LV = views.map((v) => landView(v, H));
  if (spare) {
    const l = landView(spare[spare.length >> 1], H);
    l.spare = true;
    LV.push(l);
  }
  const eye = G.EYE || views[views.length >> 1].p;
  //
  const ahead = G.valleyXZ(700, 0);
  const upValley = (v) => {
    const dx = ahead[0] - v.p[0],
      dz = ahead[1] - v.p[2];
    return (dx * v.d[0] + dz * v.d[2]) / (Math.hypot(dx, dz) * Math.hypot(v.d[0], v.d[2]) || 1) > 0.5;
  };
  for (const l of LV) l.up = upValley(l.v);
  //
  const C = 10,
    x0 = Math.floor((mouth[0] - uMax - 300) / C) * C,
    z0 = Math.floor((mouth[2] - 1600) / C) * C,
    nx = Math.ceil((-40 - x0) / C),
    nz = 240;
  const N = nx * nz,
    GH0 = new Float32Array(N).fill(NaN);
  const gi = (x, z) => {
    const i = clamp(Math.round((x - x0) / C), 0, nx - 1),
      j = clamp(Math.round((z - z0) / C), 0, nz - 1);
    return j * nx + i;
  };
  const gh = (k) => {
    let v = GH0[k];
    if (v !== v) v = GH0[k] = H(x0 + (k % nx) * C, z0 + ((k / nx) | 0) * C);
    return v;
  };
  const gAt = (x, z) => gh(gi(x, z));
  const SUNF = new Float32Array(N).fill(-1);
  //
  const lit = (x, z) => {
    const k = gi(x, z);
    if (SUNF[k] >= 0) return SUNF[k];
    const cx = x0 + (k % nx) * C,
      cz = z0 + ((k / nx) | 0) * C,
      y = gh(k) + 12;
    let m = 1e9;
    for (let r = 10; r < 500; r += 10 + r * 0.12) {
      const e = y + r * rise - gAt(cx + sx * r, cz + sz * r);
      if (e < m) m = e;
      if (m < -10) break;
    }
    return (SUNF[k] = ss(-6, 8, m));
  };
  const slopeAt = (x, z, e = 3) => Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
  //
  const relief = (x, z, r = 20) =>
    gAt(x, z) -
    (gAt(x + r, z) +
      gAt(x - r, z) +
      gAt(x, z + r) +
      gAt(x, z - r) +
      gAt(x + r * 0.7, z + r * 0.7) +
      gAt(x - r * 0.7, z - r * 0.7) +
      gAt(x + r * 0.7, z - r * 0.7) +
      gAt(x - r * 0.7, z + r * 0.7)) /
      8;
  //
  const spurs = (G.SPURS || []).map((P, i) => {
    const K =
      P.crest?.length > 1
        ? P.crest
        : [
            [P.x0, P.a, P.z0],
            [P.x1, P.b, P.z1],
          ];
    const seg = [];
    let len = 0;
    for (let j = 0; j < K.length - 1; j++) {
      const a = K[j],
        b = K[j + 1],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      seg.push({ a, b, l, s: len, ux: (b[0] - a[0]) / l, uz: (b[2] - a[2]) / l });
      len += l;
    }
    const ext = Math.max(P.w || 40, (K[0][1] - K[K.length - 1][1]) * 1.6 + 60);
    return {
      i,
      K,
      seg,
      len,
      side: P.side || 1,
      w: P.w || 40,
      ext,
      u: P.u || 0,
      bb: [
        Math.min(...K.map((p) => p[0])) - ext * 2,
        Math.min(...K.map((p) => p[2])) - ext * 2,
        Math.max(...K.map((p) => p[0])) + ext * 2,
        Math.max(...K.map((p) => p[2])) + ext * 2,
      ],
    };
  });
  const SP = { i: -1, d: 1e9, t: 0, top: 0, side: 0, k: 0 };
  const spurAt = (x, y, z) => {
    SP.i = -1;
    SP.d = 1e9;
    SP.k = 0;
    SP.side = 0;
    SP.top = 0;
    SP.t = 0;
    for (const P of spurs) {
      if (x < P.bb[0] || z < P.bb[1] || x > P.bb[2] || z > P.bb[3]) continue;
      for (const g of P.seg) {
        const px = x - g.a[0],
          pz = z - g.a[2],
          u = clamp(px * g.ux + pz * g.uz, 0, g.l),
          d = Math.hypot(px - g.ux * u, pz - g.uz * u);
        const top = mix(g.a[1], g.b[1], u / g.l),
          reachD = Math.max(P.w, (top - y) * 1.5 + 25);
        const k = 1 - ss(reachD * 0.6, reachD * 1.3, d);
        if (k > SP.k || (k === SP.k && d < SP.d && k > 0)) {
          SP.i = P.i;
          SP.d = d;
          SP.k = k;
          SP.side = P.side;
          SP.top = top;
          SP.t = (g.s + u) / P.len;
        }
      }
    }
    return SP;
  };
  //
  //
  const WIN = G.WINDOW;
  const winAt = (x, z) => {
    if (!WIN) return 0;
    let a = Math.atan2(z - eye[2], x - eye[0]) * 57.2958;
    if (a > 90) a -= 360;
    return ss(WIN.az0 - 4, WIN.az0 + 6, a) * (1 - ss(WIN.az1 - 6, WIN.az1 + 4, a));
  };
  const skyline = (x, y, z) => {
    const dx = x - eye[0],
      dz = z - eye[2],
      r = Math.hypot(dx, dz) || 1;
    let el = (y - eye[1]) / r;
    for (let e = 6; e < 110; e += 8) {
      const q = (H(x + (dx / r) * e, z + (dz / r) * e) - eye[1]) / (r + e);
      if (q > el) el = q;
    }
    return eye[1] + el * r;
  };
  const room = (x, y, z, kind) => {
    if (O.ceil <= 0) return 1e9;
    let c = ceilAt(x, z) - y;
    if (c > 60) return 1e9;
    c += (1 - O.ceil) * 30;
    if (c > 30) return c;
    const S = spurAt(x, y, z);
    if (S.k > 0.3 && S.top - ceilAt(x, z) > -5) {
      //
      const toe = ss(0.55, 1, S.t);
      if (kind === 'crest') return Math.max(c, 40 * (1 - toe) + 6);
      return Math.max(c, skyline(x, y, z) - y + O.h * O.over * (1 - toe) * S.k);
    }
    return c;
  };
  //
  const seg = [];
  for (const v of VIEWS) {
    for (let d = -26; d <= 2; d += 4) seg.push([v.p, L.trackAt(v.front + d, 1.5, 0.2), 2.5]);
  }
  for (const v of views) for (let d = -110; d < -26; d += 12) seg.push([v.p, L.trackAt(v.front + d, 1.5, 1.5), 1.5]);
  const f0 = Math.min(...VIEWS.map((v) => v.front)) - 30,
    f1 = Math.max(...VIEWS.map((v) => v.front)) + 5;
  for (let s = f0; s <= f1; s += 4) {
    const p = L.trackAt(s, 1, 0.5);
    seg.push([p, [p[0] + sx * 200, p[1] + rise * 200, p[2] + sz * 200], 4]);
  }
  for (const a of env.areas || []) for (const c of a.to) seg.push([a.from, c, a.r]);
  const gb = [1e9, 1e9, -1e9, -1e9];
  for (const [o, p] of seg)
    for (const q of [o, p]) {
      gb[0] = Math.min(gb[0], q[0]);
      gb[1] = Math.min(gb[1], q[2]);
      gb[2] = Math.max(gb[2], q[0]);
      gb[3] = Math.max(gb[3], q[2]);
    }
  const guard = (x, y, z, r) => {
    let top = 1e9;
    if (x < gb[0] - 10 || z < gb[1] - 10 || x > gb[2] + 10 || z > gb[3] + 10) return top;
    for (let i = 0; i < seg.length; i++) {
      const [o, p, m] = seg[i],
        dx = p[0] - o[0],
        dz = p[2] - o[2],
        u = ((x - o[0]) * dx + (z - o[2]) * dz) / (dx * dx + dz * dz || 1);
      if (u < -0.02 || u > 1) continue;
      const ex = x - o[0] - dx * u,
        ez = z - o[2] - dz * u;
      if (ex * ex + ez * ez < (r + m) * (r + m)) top = Math.min(top, o[1] + (p[1] - o[1]) * u - y - 1);
    }
    for (const v of VIEWS)
      if (Math.abs(x - v.p[0]) < 14 && Math.abs(z - v.p[2]) < 14 && Math.hypot(x - v.p[0], z - v.p[2]) < r + 6)
        top = Math.min(top, v.p[1] - y - 4);
    return top;
  };
  //
  const far10 = (v) => Math.hypot(v.p[0] - v.loco[0], v.p[2] - v.loco[2]) > 10,
    sideOf = (v) => ({ v, side: Math.sign(G.frame(v.p[0], v.p[2]).lat) });
  const fores = VIEWS.filter(far10).map(sideOf);
  const inFore = (x, y, z, h) => {
    for (const { v, side } of fores) {
      if (Math.abs(x - v.p[0]) > 60 || Math.abs(z - v.p[2]) > 60 || G.frame(x, z).lat * side < 0) continue;
      const q = v.proj(x, y + h, z);
      if (q && q.w < 40 && Math.abs(q.x) < 1.2 && q.y > -1.05) return true;
    }
    return false;
  };
  const onWorks = (x, z, r) => {
    if (x < -800) return false;
    const { s, lat } = G.frame(x, z),
      a = Math.abs(lat);
    //
    if (s > -112 && lat > 13) return true;
    if (s > V.s0 - 4 && s < V.s1 + 4) {
      if (a < V.deckHalf + 3 + r) return true;
    } else if (GA && s > GA.s0 - 5 && s < GA.s1 + 5) {
      if (lat > -(GA.back || 6) - 2 - r * 0.5 && lat < (GA.front || 4) + 3 + r) return true;
    } else if (s > -900 && a < (PLAN.clear?.halfWidth || 3) + 4 + r) return true;
    for (const Y of [PLAN.yard, PLAN.westYard])
      if (Y && s > Y.s0 - 3 && s < Y.s1 + 3 && lat < Y.lat0 + 3 && lat > Y.lat1 - 3 - r * 0.5) return true;
    return !!(env.works && env.works(x, z) > 0.2);
  };
  //
  const path = [];
  for (let u = 80; u < uMax + 400; u += 20 + u * 0.05) {
    const [x, z] = G.valleyXZ(u, 0);
    path.push([x, H(x, z) + 4, z]);
  }
  //
  const trackShot = (wide.length ? wide : shots).at(-1)[0].shot,
    isTrack = (v) => v.shot === trackShot;
  for (const l of LV) {
    const train = [];
    for (let d = 0; d > -114; d -= 3) train.push(L.trackAt(l.v.front + d, 0, 4.2));
    l.high = 0;
    corridor(l, path, O.width * (isTrack(l.v) ? 1 : 0.8), train);
    l.k = (isTrack(l.v) ? 1 : l.spare ? 0.3 : 0.7) * O.open;
    if (!l.up) l.W.fill(0);
  }
  function mids0() {
    const m = [];
    for (let i = 1; i < LV.length; i += 3) if (!LV[i].spare && LV[i].up) m.push(LV[i]);
    return m.sort((a, b) => isTrack(b.v) - isTrack(a.v));
  }
  const hill = hillside(eye, H, O.hill);
  //
  //
  const TP = G.torrentPath ? G.torrentPath(Math.min(tEnd, 2000), -160, 3) : [];
  const TB = new Map(),
    TC = 24,
    tk = (i, j) => (i + 4000) * 8000 + j + 4000;
  TP.forEach((p, i) => {
    p.y = H(p[0], p[2]);
    p.u = Math.min(tEnd, 2000) - i * 3;
    for (let a = Math.floor((p[0] - 60) / TC); a <= Math.floor((p[0] + 60) / TC); a++)
      for (let b = Math.floor((p[2] - 60) / TC); b <= Math.floor((p[2] + 60) / TC); b++) {
        const k = tk(a, b);
        let l = TB.get(k);
        if (!l) TB.set(k, (l = []));
        l.push(p);
      }
  });
  //
  const WD = { d: 1e9, p: null },
    BED = 1.8;
  const waterD = (x, z) => {
    WD.d = 1e9;
    WD.p = null;
    const l = TB.get(tk(Math.floor(x / TC), Math.floor(z / TC)));
    if (!l) return WD;
    let b = 1e9;
    for (const p of l) {
      const d = (p[0] - x) ** 2 + (p[2] - z) ** 2;
      if (d < b) {
        b = d;
        WD.p = p;
      }
    }
    WD.d = Math.sqrt(b) - WD.p[3] * BED;
    return WD;
  };
  //
  const RS = riverSight(
    O.river > 0 ? TP : [],
    wide.flatMap((l) => pickV(l, 5)),
    H,
    { skip: (p) => p.u < 15 || p.u > tEnd - 90 || p.y - p[1] > 7 },
  );
  const riverRoom = (x, y, z, r) => RS.ceil(x, z, r) - y - 0.5;
  const strip = O.meadow > 0 ? meadowStrip(G, H, (a, b) => vn(a, b, 851), { width: O.meadow }) : () => 1e9;
  const meadowD = (x, z) => {
    const F = G.valley(x, z);
    return strip(F.u, F.v) + 5 * vn(x / 18, z / 18, 852);
  };
  const torrentD = (x, z) => {
    const w = waterD(x, z);
    return w.p ? w.d + 30 * ss(tEnd - 80, tEnd, w.p.u) : 1e9;
  };
  //
  const FL = G.FALL,
    fl = FL ? Math.hypot(FL.dir[0], FL.dir[1]) || 1 : 1,
    fdx = FL ? FL.dir[0] / fl : 0,
    fdz = FL ? FL.dir[1] / fl : 0;
  const fallClear = (x, z) => {
    if (!FL) return -1e9;
    const px = x - FL.lip[0],
      pz = z - FL.lip[2];
    if (px * px + pz * pz > 500 * 500) return -1e9;
    const s = px * fdx + pz * fdz,
      c = Math.abs(-px * fdz + pz * fdx),
      W = FL.width || 120,
      hw = FL.halfWidth || 10,
      drop = FL.drop || 100;
    const n = 14 * vn(x / 30, z / 30, 761),
      q = s - 0.003 * c * c;
    //
    const face = Math.min(W * 0.6 - c, q + 8, drop * 0.9 - q);
    const foot = Math.min(mix(W * 0.4, hw * 2.2, ss(drop * 0.7, drop * 1.8, s)) - c, s, drop * 1.9 - s);
    const feed = Math.min(hw * 2 - c, s + 160, 20 - s);
    return Math.max(face, foot, feed) + n;
  };
  //
  const fseg = [];
  if (FL)
    for (const v of views)
      if (upValley(v))
        for (const f of [0.15, 0.4, 0.65, 0.9]) {
          const o = v.p,
            p = [
              FL.lip[0] + fdx * 30 * f,
              mix(FL.lip[1], FL.foot ?? FL.lip[1] - FL.drop, f) + 8,
              FL.lip[2] + fdz * 30 * f,
            ];
          //
          let clear = true;
          for (let u = 0.1; u < 0.95 && clear; u += 0.01)
            if (H(mix(o[0], p[0], u), mix(o[2], p[2], u)) > mix(o[1], p[1], u)) clear = false;
          if (clear) fseg.push([o, p]);
        }
  const fallGuard = (x, y, z, r) => {
    let top = 1e9;
    for (const [o, p] of fseg) {
      const dx = p[0] - o[0],
        dz = p[2] - o[2],
        u = ((x - o[0]) * dx + (z - o[2]) * dz) / (dx * dx + dz * dz);
      if (u < 0.5 || u > 1) continue;
      const m = (FL.halfWidth || 10) * 1.2 * u + r,
        ex = x - o[0] - dx * u,
        ez = z - o[2] - dz * u;
      if (ex * ex + ez * ez < m * m) top = Math.min(top, o[1] + (p[1] - o[1]) * u - y - 2);
    }
    return top;
  };
  const site = (x, z) => {
    const y = H(x, z),
      F = G.valley(x, z),
      S = { x, y, z, u: F.u, v: F.v, fy: F.y, fw: F.w, up: y - F.y };
    S.tv = torrentD(x, z);
    const fr = G.frame(x, z);
    S.s = fr.s;
    S.lat = fr.lat;
    S.rail = fr.rail;
    S.dist = Math.hypot(x - eye[0], z - eye[2]);
    const P = spurAt(x, y, z);
    S.sp = P.k;
    S.side = P.side;
    S.spt = P.t;
    S.spd = P.d;
    S.spi = P.i;
    //
    S.right = Math.max(ss(-20, 60, S.v) * ss(40, 150, S.u), P.side > 0 ? P.k : 0) * (P.side < 0 ? 1 - 0.7 * P.k : 1);
    return S;
  };
  //
  const ava = (u, v, up) => {
    if (u < 250) return 0;
    const side = v > 0 ? 1 : 0,
      per = 170 + 0.12 * u,
      q = (u + 25 * vn(up / 60, side * 7, 611) + up * 0.25) / per,
      i = Math.floor(q),
      f = q - i;
    if (ih(i, side, 612) < 0.5) return 0;
    const c = 0.3 + 0.4 * ih(i, side, 613),
      w = ((9 + 12 * ih(i, side, 614) + 0.01 * u) / per) * (1 + 0.8 * ss(60, 0, up));
    return (1 - ss(w * 0.6, w * 1.3, Math.abs(f - c) + 0.02 * vn(up / 15, i, 615))) * ss(8, 30, up);
  };
  //
  const stand = (x, z) => {
    const w = 30 * vn(x / 120, z / 120, 621);
    return fbm((x + w) / 100, (z - w) / 120, 2, 622) + 0.3 * vn(x / 35, z / 35, 623);
  };
  //
  //
  const GR = { id: 0, core: 0, a: 0, b: 0, c: 0 };
  const grove = (x, z) => {
    const dx = x - eye[0],
      dz = z - eye[2],
      r = Math.max(60, Math.hypot(dx, dz)),
      az = Math.atan2(dz, dx);
    //
    const sz = 0.11,
      dep = 0.22;
    const u = az / sz + 0.5 * vn(x / 40, z / 40, 691) + 0.2 * vn(x / 12, z / 12, 692),
      v = Math.log(r) / dep + 0.4 * vn(x / 50, z / 50, 693);
    const ci = Math.floor(u),
      cj = Math.floor(v);
    let d1 = 9,
      d2 = 9,
      bi = 0,
      bj = 0;
    for (let j = cj - 1; j <= cj + 1; j++)
      for (let i = ci - 1; i <= ci + 1; i++) {
        const ex = i + 0.15 + 0.7 * ih(i, j, 694) - u,
          ez = j + 0.15 + 0.7 * ih(i, j, 695) - v,
          d = ex * ex + ez * ez;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          bi = i;
          bj = j;
        } else if (d < d2) d2 = d;
      }
    GR.core = sat((Math.sqrt(d2) - Math.sqrt(d1)) * 2.2);
    GR.a = ih(bi, bj, 696);
    GR.b = ih(bi, bj, 697);
    GR.c = ih(bi, bj, 698);
    GR.id = (bi + 500) * 1000 + bj + 500;
    return GR;
  };
  const lateW = (x, y, z) => {
    let b = 0;
    for (const c of env.late) {
      const q = c.proj(x, y + 10, z);
      if (q && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.1)
        b = Math.max(b, (1 - ss(0.85, 1.1, Math.abs(q.x))) * (1 - ss(900, 1500, q.w)));
    }
    return b;
  };
  //
  const goldAt = (s, lt) =>
    clamp(
      (0.27 +
        0.5 * fbm(s.x / 80 + 3, s.z / 65, 2, 631) +
        0.27 * s.right +
        (s.side > 0 ? 0.08 * s.sp : 0) +
        0.1 * (lt - 0.5) +
        0.1 * ss(10, 120, s.up) -
        0.1 * ss(0, -80, s.u) -
        (s.lat > 0 && s.s < -200 ? 0.1 : 0)) *
        O.gold,
      0.08,
      0.85,
    );
  //
  const memAt = (x, y, z, right = 0.5) => {
    const drift = fbm(x / 80 + 3, z / 65, 2, 631),
      g = clamp((0.25 + 0.5 * drift + 0.25 * right) * O.gold, 0.08, 0.8);
    if (!env.memory) return g;
    const w = lateW(x, y, z) * O.memory;
    if (w <= 0) return g;
    const m = env.memory(x, z);
    return mix(
      g,
      clamp(Math.max(m[0] * 1.15, g * mix(0.6, 0.85, right)) + 0.04, 0.05, 0.85),
      w * mix(0.75, 0.4, ss(450, 150, Math.hypot(x - eye[0], z - eye[2]))),
    );
  };
  //
  const clumps = [];
  //
  //
  const sized = (x, y, z, h, extra) => {
    const d = Math.min(Math.hypot(x - mouth[0], z - mouth[2]), Math.hypot(x - eye[0], z - eye[2]) + 40);
    let k = mix(0.7, 0.84, ss(100, 350, d)) + 0.17 * ss(350, 1000, d);
    if (d < 400) {
      const f = G.frame(x, z),
        B = PLAN.buttress;
      if (B && f.s > B.s0 - 60 && f.s < B.s1 + 10 && f.lat < 10 && f.lat > -160)
        k = mix(k, 0.66, ss(0, 15, y - f.rail) * (1 - ss(90, 160, -f.lat)));
    }
    k = Math.min(1.08, k * extra);
    //
    const w = ss(5, 16, h),
      q = h * mix(0.95, k * O.scale, w),
      top = O.h * 1.1 * k * O.scale;
    return q > top ? top + (q - top) * 0.6 : q;
  };
  const mkTree = (c, x, z, h, gold) => {
    const y = H(x, z);
    if (owns(x, z) <= 0) return null;
    const qx = Math.round(x * 8),
      qz = Math.round(z * 8),
      tr = (k) => ih(qx, qz, 1100 + k);
    const low = c.kind === 'isle' || c.kind === 'alder',
      alder = typeof gold === 'string',
      own = c.kind === 'hill';
    if (!low && !own)
      h = sized(
        x,
        y,
        z,
        h,
        c.kind === 'pier' || c.kind === 'arch' ? 1.2 : c.kind === 'lining' ? 1.2 : c.lining ? 1.1 : 1,
      );
    if (c.md < 30 && meadowD(x, z) < -4) return null;
    let rm = low || own ? c.cap : room(x, y, z, c.kind);
    //
    if (c.kind === 'lining') rm = Math.max(rm, c.tall);
    if (!low && !own && x > -400) {
      const f = G.frame(x, z),
        B = PLAN.buttress;
      //
      if (f.lat > 0 && f.lat < 70 && f.s > V.s0 - 40 && f.s < V.s1) rm = Math.min(rm, (f.rail - y) * 0.4);
      //
      if (B && f.s > B.s0 && f.s < B.s1 + 10 && f.lat < 0 && f.lat > -60 && y - f.rail > 22) rm = Math.min(rm, 7);
    }
    if (h > rm) {
      //
      const nh = rm * (0.6 + 0.4 * tr(0));
      if (nh < (c.kind === 'stand' ? 5 : low ? 2.5 : 4)) {
        st.capped++;
        return null;
      }
      h = nh;
    }
    const r = gold === 'alder' ? h * 0.7 : alder ? h * 0.25 : h * 0.16;
    if (onWorks(x, z, r * 0.8)) return null;
    //
    const wd = waterD(x, z);
    if (
      wd.p &&
      wd.d <
        (alder ? 1.5 + r * 0.6 : low ? 3 + r : 3 + r * 0.8) +
          (wd.p.u > tEnd - 60 ? -20 * ss(tEnd - 60, tEnd, wd.p.u) : 0)
    ) {
      st.wet++;
      return null;
    }
    if (fallClear(x, z) > -r) {
      st.wet++;
      return null;
    }
    if (env.water && env.water(x, z)) return null;
    const fg = fallGuard(x, y, z, r);
    if (h > fg && fg > 7 && !low) h = fg * (0.7 + 0.3 * tr(1));
    const rr = c.kind === 'pier' ? 1e9 : riverRoom(x, y, z, r * 0.8);
    if (h > rr) {
      //
      const nh = rr * (0.6 + 0.4 * tr(2));
      if (gold === 'alder' || nh < (low ? 3 : 5)) {
        st.river++;
        return null;
      }
      h = nh;
    }
    if (h > guard(x, y, z, r) || h > fg || inFore(x, y, z, h)) {
      st.guard++;
      return null;
    }
    //
    if (alder && seenPx(x, y, z, h) > (gold === 'alder' ? 55 : 110)) return null;
    const t = { x, y, z, h, gold: false, c, r1: tr(3), r2: tr(4), r3: tr(5), key: idAt(x, z, 1) };
    if (alder) t.alder = gold === 'alder' ? 3 : gold === 'birch' ? 4 : 5;
    if (env.seat) {
      const sy = env.seat(t);
      if (sy == null) return null;
      t.sy = sy;
    }
    c.t.push(t);
    return t;
  };
  const newClump = (x, z, o) => {
    const c = { id: idAt(x, z, 0), x, z, y: H(x, z), t: [], ...o };
    clumps.push(c);
    return c;
  };
  const occ = new Map(),
    ok = (i, j) => (i + 5000) * 10000 + j + 5000;
  const free = (x, z, d) => {
    const i = Math.floor(x / 4),
      j = Math.floor(z / 4);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const l = occ.get(ok(i + a, j + b));
        if (l) for (const t of l) if ((t.x - x) ** 2 + (t.z - z) ** 2 < d * d) return false;
      }
    return true;
  };
  const mark = (t) => {
    if (!t) return t;
    const k = ok(Math.floor(t.x / 4), Math.floor(t.z / 4));
    const l = occ.get(k);
    if (l) l.push(t);
    else occ.set(k, [t]);
    return t;
  };
  const seenPx = (x, y, z, h) => {
    let b = 0,
      bi = -1;
    for (let i = 0; i < LV.length; i++) {
      const l = LV[i],
        q = l.v.proj(x, y + h * 0.7, z);
      if (!q || Math.abs(q.x) > 1.12 || Math.abs(q.y) > 1.2) continue;
      const k = cellOf({ x: clamp(q.x, -0.999, 0.999), y: clamp(q.y, -0.999, 0.999) });
      if (l.D[k] < q.w - 15 - q.w * 0.04) continue;
      const p = ((h * 540) / (l.v.th * q.w)) * (l.spare ? 0.5 : 1);
      if (p > b) {
        b = p;
        bi = i;
      }
    }
    seenPx.i = bi;
    return b;
  };
  //
  const span = (V.s1 - V.s0) / (V.spans || 6);
  for (let i = 1; i < (V.spans || 6); i++) {
    R = stream(i, 0, 1201);
    const s = V.s0 + i * span + (R() - 0.5) * 4;
    for (const side of [-1, 1]) {
      if (R() < (side < 0 ? 0.3 : 0.8)) continue;
      const off = V.deckHalf + 7 + 8 * R() + (side < 0 ? 6 : 0),
        p = L.trackAt(s + (R() - 0.5) * 6, side * off, 0);
      const y = H(p[0], p[2]),
        gap = L.trackPos(s)[1] - y;
      if (gap < 12 || slopeAt(p[0], p[2], 2) > 1.8) continue;
      const c = newClump(p[0], p[2], { kind: 'pier', keep: 2, age: 0.5 });
      const h = Math.min(heightOf(O.h, 0.4 + 0.5 * R(), R(), 0.4 + 0.5 * R()), side > 0 ? gap * 0.9 : gap + 8);
      if (h < 9) continue;
      const gold = R() < 0.6;
      if (mark(mkTree(c, p[0], p[2], h, gold))) {
        st.pier++;
        if (R() < 0.8)
          mark(
            mkTree(
              c,
              p[0] + (R() - 0.5) * 7,
              p[2] + side * (3 + 3 * R()),
              h * (0.5 + 0.3 * R()),
              R() < 0.4 ? gold : !gold,
            ),
          );
      }
    }
  }
  //
  for (let s = V.s0 + 4, i = 0; s < V.s1 - 8; s += 4 + 5 * ih(i++, 0, 1202))
    for (let o = 16, j = 0; o < 95; o += 7 + 7 * ih(i, ++j, 1203)) {
      R = stream(i, j, 1204);
      const ss_ = s + (R() - 0.5) * 9,
        off = o + R() * 8,
        p = L.trackAt(ss_, -off, 0),
        x = p[0],
        z = p[2];
      if (vn(x / 22, z / 22, 671) < -0.35 + 0.3 * ss(60, 100, off) || slopeAt(x, z, 2.5) > 1.7) continue;
      if (torrentD(x, z) < 4) continue;
      const c = newClump(x, z, { kind: 'arch', keep: 0.7, age: 0.5, md: 0, fs: (ss_ - V.s0) / (V.s1 - V.s0), off }),
        n = 3 + ((R() * 5) | 0),
        gold = R() < 0.7;
      const lead = heightOf(O.h, 0.5 + 0.5 * R(), R(), 0.5 + 0.5 * R());
      for (let i = 0; i < n; i++) {
        const tx = x + (i ? (R() - 0.5) * 10 : 0),
          tz = z + (i ? (R() - 0.5) * 10 : 0);
        if (free(tx, tz, 3) && mark(mkTree(c, tx, tz, i ? lead * (0.45 + 0.55 * R()) : lead, R() < 0.7 ? gold : !gold)))
          st.arch++;
      }
    }
  //
  for (const P of spurs) {
    if (P.u > uMax + 200) continue;
    const r0 = Math.hypot(P.K[0][0] - eye[0], P.K[0][2] - eye[2]);
    for (let d = P.len * 0.08, i = 0; d < P.len * 0.95; d += (12 + r0 * 0.035) * (0.5 + 1.3 * ih(P.i, i++, 1205))) {
      R = stream(P.i, i, 1206);
      const g = P.seg.find((q) => d <= q.s + q.l) || P.seg[P.seg.length - 1],
        u = d - g.s;
      //
      let bx = 0,
        bz = 0,
        by = -1e9;
      const w = Math.min(40, P.w * 0.6 + 12);
      for (let o = -w; o <= w; o += 3) {
        const x = g.a[0] + g.ux * u - g.uz * o,
          z = g.a[2] + g.uz * u + g.ux * o,
          y = H(x, z) - Math.abs(o) * 0.1;
        if (y > by) {
          by = y;
          bx = x;
          bz = z;
        }
      }
      if (by > O.treeline + 60 * R() || slopeAt(bx, bz, 4) > 1.8) continue;
      const s = site(bx, bz),
        gs = 0.3;
      if (hill(bx, s.y, bz)?.layer === 1) continue;
      const c = newClump(bx, bz, {
        kind: 'crest',
        keep: 1,
        age: 0.6,
        right: s.right,
        drift: goldAt(s, lit(bx, bz)) + 0.1,
      });
      const h = heightOf(O.h, 0.45 + 0.55 * R(), R(), 0.45 + 0.55 * R());
      if (mark(mkTree(c, bx, bz, h, R() < gs))) {
        st.crest++;
        if (R() < 0.4)
          mark(
            mkTree(
              c,
              bx + g.ux * 5 + (R() - 0.5) * 3,
              bz + g.uz * 5 + (R() - 0.5) * 3,
              h * (0.55 + 0.3 * R()),
              R() < gs,
            ),
          );
      }
    }
  }
  //
  //
  const z0s = L.trackPos(PLAN.s1 ?? -80)[2];
  for (let z = z0s - 25, k = 0; z > z0s - 300; z -= 6 + 7 * ih(k++, 0, 1207)) {
    R = stream(k, 0, 1208);
    const x0e = seamX(z),
      top = H(x0e - 2, z);
    let best = 0,
      bo = 0;
    for (let o = 8; o < 70; o += 3) {
      const f = H(x0e - o + 5, z) - H(x0e - o - 5, z);
      if (f > best) {
        best = f;
        bo = o;
      }
    }
    if (best < 4) continue;
    const x = x0e - bo - 4 - 6 * R(),
      s = site(x, z);
    if (s.lat > -24) continue;
    const c = newClump(x, z, { kind: 'seam', keep: 0.8, age: 0.5, drift: 0.7 * O.gold }),
      n = 2 + ((R() * 3) | 0),
      gold = R() < 0.5;
    for (let i = 0; i < n; i++) {
      const tx = x - i * 3 - R() * 4,
        tz = z + (R() - 0.5) * 9,
        y = H(tx, tz);
      const h = Math.min(heightOf(O.h, 0.4, R(), 0.15 + 0.75 * R()), Math.max(9, top - y + 6 + 8 * R()));
      if (free(tx, tz, 3) && mark(mkTree(c, tx, tz, h, R() < 0.75 ? gold : !gold))) st.seam++;
    }
  }
  //
  if (strip.edge) {
    for (const sd of [1, -1])
      for (let u = (sd > 0 ? 150 : 320) + 10, k = 0; u < 700; u += 7 + 9 * ih(k++, sd, 1209) + u * 0.01) {
        if (vn(u / 60, sd * 7, 853) < (sd > 0 ? -0.55 : -0.35)) continue;
        R = stream(k, sd, 1210);
        const v = strip.edge(u, sd) + sd * (5 + 12 * R() - 10 * ss(480, 650, u)),
          [x, z] = G.valleyXZ(u, v);
        if (owns(x, z) < 1 || slopeAt(x, z, 4) > 1.2) continue;
        const hp = hill(x, H(x, z), z);
        if (hp && hp.w > 0.5 && hp.layer < 3) continue;
        const s = site(x, z),
          lt = lit(x, z);
        //
        const gi = vn(u / 45, sd * 11, 854) < -0.3 ? 0.3 : 0.88;
        const c = newClump(x, z, {
          kind: 'lining',
          keep: sd > 0 ? 0.9 : 0.8,
          age: 0.7,
          lt,
          right: s.right,
          lining: true,
          gi,
          tall: 13 + 6 * R() + 5 * ss(200, 420, u),
          drift: Math.max(0.6, goldAt(s, lt) + 0.15),
        });
        const n = 5 + ((R() * 7) | 0),
          A = G.axisAt(u),
          lead = Math.min(17 + 7 * ss(150, 420, u), heightOf(O.h, 0.5 + 0.45 * R(), R(), 0.6 + 0.38 * R()));
        for (let i = 0; i < n; i++) {
          const al = (R() - 0.5) * 18,
            ac = sd * (i ? 12 * R() * R() : 0),
            tx = x + A.dx * al - A.dz * ac,
            tz = z + A.dz * al + A.dx * ac,
            f = 0.35 + 0.65 * R();
          if (free(tx, tz, 2.4) && mark(mkTree(c, tx, tz, i ? lead * f : lead, false)))
            st.lining = (st.lining || 0) + 1;
        }
      }
  }
  //
  //
  if (O.hill > 0) {
    st.hill = 0;
    for (const [r0, r1, cs, per] of [
      [115, 370, 6, 6],
      [370, 760, 10, 7.5],
    ]) {
      for (let r = r0, i = 0; r < r1; r += cs, i++) {
        const da = (cs / r) * 57.2958;
        for (let az = -150, j = 0; az < -116; az += da, j++) {
          R = stream(i, j, 1300 + cs);
          const a = (az + R() * da) / 57.2958,
            rr = r + R() * cs,
            x = eye[0] + Math.cos(a) * rr,
            z = eye[2] + Math.sin(a) * rr;
          if (owns(x, z) < 1) continue;
          const y = H(x, z),
            P = hill(x, y, z);
          if (!P || P.layer > 2 || ih(i, j, 1301 + cs) > P.w) continue;
          const { id, dens, h, gold, stage, shade, core, layer, chute, top } = P;
          const q = R(),
            age = R();
          //
          const lone = dens < 0.15;
          if (lone ? q > (chute > 0.5 ? 0.03 : 0.08) || (layer === 1 && rr < 200) : q > 0.35 + 0.75 * dens) continue;
          if (slopeAt(x, z, 3) > 1.5) continue;
          const lt = lit(x, z);
          //
          const rm = room(x, y, z, 'stand'),
            cap =
              layer === 1
                ? Math.min(
                    Math.max(rm, mix(10, 22, ss(-141, -133, a * 57.2958)) * mix(0.6, 1, ss(130, 200, rr))),
                    Math.max(6, top - y),
                  )
                : Math.max(rm, 16);
          const c = newClump(x, z, {
            kind: 'hill',
            keep: 2,
            age: lone ? 0.1 : age,
            lt,
            lw: lateW(x, y, z),
            right: 1,
            cap,
            gi: Math.min(0.97, (lone ? 0.6 : gold) * O.gold),
            stage,
            shade,
            stand: id,
            layer,
            edge: lone ? 1 : 1 - core,
            big: layer === 1 ? 1 : 0.5,
            md: 0,
          });
          const n = lone
            ? 1 + ((R() * 2) | 0)
            : Math.max(1, Math.round(per * (0.4 + 0.8 * dens) * (0.5 + R()) * O.dens));
          //
          const lead = lone ? h * (0.35 + 0.5 * R()) : h * (0.7 + 0.4 * core) * (0.75 + 0.5 * age) * O.scale;
          for (let k = 0; k < n; k++) {
            const b = R() * 6.283,
              d = k ? Math.sqrt(R()) * cs * 0.75 : 0,
              tx = x + Math.cos(b) * d,
              tz = z + Math.sin(b) * d,
              u = R(),
              e = R();
            const th = k
              ? lead * (e < 0.22 ? 0.38 + 0.25 * u : e < 0.88 ? 0.65 + 0.38 * u : 1.03 + 0.2 * u)
              : lead * (e > 0.85 ? 1.25 : 1);
            if (k && !lone) {
              const Q = hill(tx, y, tz);
              if (Q && Q.chute > 0.6) continue;
            }
            if (free(tx, tz, clamp(th * 0.17, 1.3, 3)) && mark(mkTree(c, tx, tz, Math.max(3, th), false))) st.hill++;
          }
        }
      }
    }
  }
  //
  const CS = O.clump,
    RK = O.rough,
    r5b = (i, j) => ih(i, j, 15);
  //
  //
  const knot = (x, z) => {
    const w = 10 * vn(x / 50, z / 50, 801);
    return vn((x + w) / 26, (z - w) / 32, 802) + 0.55 * vn(x / 11, z / 13, 803);
  };
  for (let gz = z0; gz < z0 + nz * C; gz += CS)
    for (let gx = x0; gx < -60; gx += CS) {
      const ci = Math.round(gx / CS),
        cj = Math.round(gz / CS);
      let x = gx + ih(ci, cj, 1) * CS,
        z = gz + ih(ci, cj, 2) * CS;
      if (RK > 0) {
        const e = 6,
          kx = knot(x + e, z) - knot(x - e, z),
          kz = knot(x, z + e) - knot(x, z - e),
          kl = Math.hypot(kx, kz) || 1,
          mv = Math.min(1, kl * 2.5) * 6 * RK;
        x += (kx / kl) * mv + (ih(ci, cj, 11) - 0.5) * 6 * RK;
        z += (kz / kl) * mv + (ih(ci, cj, 12) - 0.5) * 6 * RK;
      }
      const own = owns(x, z);
      if (own <= 0 || ih(ci, cj, 3) > own) continue;
      const y0 = H(x, z);
      if (y0 > O.treeline + 80) continue;
      R = stream(ci, cj, 1220);
      //
      let hp = hill(x, y0, z);
      if (hp && hp.layer < 3) {
        if (ih(ci, cj, 16) < hp.w) continue;
        hp = null;
      } else if (hp) hp = { ...hp };
      const px = seenPx(x, y0, z, O.h),
        lw = lateW(x, y0, z);
      const dist = Math.hypot(x - eye[0], z - eye[2]);
      //
      const unseen = px <= 0 && lw <= 0 && dist > 350;
      if (unseen && ih(ci, cj, 4) < 0.6) continue;
      const s = site(x, z);
      const slope = slopeAt(x, z, 4),
        cv = env.cover ? env.cover(x, z) : null,
        cw = cv ? (cv.w ?? 1) : 0;
      const rock = cv ? (cv.rock || 0) * cw : 0,
        scree = cv ? (cv.scree || 0) * cw : 0,
        cava = cv ? (cv.ava || 0) * cw : 0;
      const r1 = ih(ci, cj, 5),
        r2 = ih(ci, cj, 6),
        r3 = ih(ci, cj, 7);
      const near = s.s > -420 && s.s < -80 && Math.abs(s.lat) < 160;
      //
      if (slope > 1.35 || rock > 0.8) {
        if (slope < 2.8 && r1 < (near ? 0.85 : 0.25)) {
          let best = null,
            bs = 1.4;
          for (let k = 0; k < 8; k++) {
            const tx = x + (R() - 0.5) * CS,
              tz = z + (R() - 0.5) * CS,
              q = slopeAt(tx, tz, 2);
            if (q < bs) {
              bs = q;
              best = [tx, tz];
            }
          }
          if (best) {
            const c = newClump(best[0], best[1], { kind: 'ledge', age: 0.2, drift: 0.5 * O.gold });
            const h = 7 + 10 * R() * R();
            if (mark(mkTree(c, best[0], best[1], h, R() < 0.4))) {
              st.ledge++;
              for (let k = 0; k < (near ? 2 : 1); k++)
                if (R() < 0.6)
                  mark(
                    mkTree(c, best[0] + (R() - 0.5) * 6, best[1] + (R() - 0.5) * 6, h * (0.5 + 0.3 * R()), R() < 0.35),
                  );
            }
          }
        }
        continue;
      }
      const rm = room(x, y0, z, 'stand');
      if (rm < 5) {
        st.capped++;
        continue;
      }
      const floor = (1 - ss(3, 22 + s.u * 0.02, s.up)) * (1 - s.sp),
        inValley = s.u > -20 && Math.abs(s.v) < s.fw * 1.6 + 40;
      const av = Math.max(ava(s.u, s.v, s.up), cava);
      let d = 0.62 + 0.85 * stand(x, z) + 0.2 * s.sp * (s.side > 0 ? 1 : 0.4);
      //
      const steep = sat(ss(0.45, 1.0, slope) * 0.7 + ss(60, 220, s.up) * 0.5 + scree);
      const gx2 = H(x + 6, z) - H(x - 6, z),
        gz2 = H(x, z + 6) - H(x, z - 6),
        gl = Math.hypot(gx2, gz2) || 1,
        ux = gx2 / gl,
        uz = gz2 / gl;
      const rel = relief(x, z, 20 + s.dist * 0.02),
        hollow = ss(0.5, -4, rel);
      const across = -x * uz + z * ux,
        along = x * ux + z * uz;
      const lines =
        vn((s.u + 0.3 * s.up) / (16 + s.dist * 0.012), s.up / 90 + (s.v > 0 ? 9 : 0), 681) +
        0.5 * vn(across / 22, along / 80, 682);
      d += steep * (0.55 * lines + 0.35 * (hollow - 0.4) - 0.12);
      d +=
        0.25 * ss(0.08, 0.25, scree) * (1 - ss(0.35, 0.6, scree)) + 0.2 * ss(0.05, 0.2, av) * (1 - ss(0.3, 0.45, av));
      //
      if (inValley)
        d -=
          floor *
          mix(s.u < 90 ? 0.4 : 0.8, 0.4, ss(200, 1200, s.u)) *
          (0.7 + 0.6 * sat(0.5 + vn(s.u / 80, s.v / 50, 641)));
      d -= 1.2 * (1 - ss(4, 10 + Math.min(s.u, 600) * 0.05 + 8 * vn(s.u / 40, 3, 642), s.tv));
      d -= 0.9 * ss(0.3, 0.7, scree) + 0.35 * rock;
      d -= 1.1 * ss(O.treeline - 120, O.treeline + 60, s.y + 50 * vn(x / 60, z / 60, 643));
      //
      if (s.dist < 500) d -= 0.35 * winAt(x, z) * (1 - s.sp) * (1 - ss(350, 500, s.dist));
      //
      if (s.s > -130 && s.lat < 0) d -= 0.6 * (1 - ss(20, 50, -s.lat));
      //
      if (s.sp > 0) d -= 0.3 * (1 - ss(4, 14 + s.dist * 0.015, s.spd));
      const g0 = { ...grove(x, z) },
        gk = O.grove * (1 - ss(900, 1500, s.dist));
      //
      //
      const big = ss(50, 110, px),
        kn = knot(x, z),
        rk = RK * (1 - 0.5 * ss(1000, 1800, s.dist)) * (1 + 0.3 * big);
      //
      const md = inValley || s.u > 40 ? strip(s.u, s.v) : 1e9,
        lining = ss(-4, 8, md) * (1 - ss(25, 60, md)) * (s.v > 0 ? 1 : ss(300, 380, s.u));
      d -= 1.6 * (1 - ss(-14, 4, md));
      d += (s.v > 0 ? 0.4 : 0.35) * lining;
      const open0 = inValley ? 1 - 0.8 * floor * (1 - lining) : 1;
      d += 0.1 * rk * open0 + 0.08 * big * open0 + 0.4 * rk * kn * (kn > 0 ? open0 : 1);
      d +=
        (0.08 + gk * 0.12) * open0 +
        gk *
          (-0.12 +
            0.12 +
            0.25 * (g0.core - 0.55) -
            (g0.c < 0.1 ? 0.35 : 0) -
            0.2 * (1 - ss(0, 0.3, g0.core)) * (g0.a < 0.6 ? 1 : 0.3));
      if (lw > 0 && env.memory) {
        const m = env.memory(x, z);
        d = mix(d, d * 0.6 + 0.25 + 0.5 * sat(m[1] * 1.5), lw * 0.5 * (1 - floor * 0.7) * (1 - 0.6 * s.sp));
      }
      if (hp) d = mix(d, hp.chute > 0.4 ? -1 : Math.max(d, 0.55 * hp.dens), hp.w);
      d *= O.dens;
      const lt = lit(x, z),
        g = 0.3;
      const age = sat(mix(0.5 + 1.1 * vn(x / 110, z / 110, 651), g0.a, 0.6 * gk) + 0.5 * (r2 - 0.5));
      const alt = 1 - 0.4 * ss(O.treeline - 150, O.treeline + 60, s.y);
      const edgeK = ss(0.25, 0.75, d);
      if (av > 0.4 || r3 > ss(0.2, 0.6, d) || rm < 9) {
        //
        if ((av > 0.4 ? r2 < 0.35 : d > 0.05 && r2 < 0.4) && s.tv > 5 && s.dist < 900 && md > 6) {
          const c = newClump(x, z, {
              kind: 'regen',
              age: 0.1,
              lt,
              lw,
              right: s.right,
              drift: goldAt(s, lt) + 0.15,
              md,
            }),
            n = 2 + ((R() * 4) | 0),
            gold = R() < Math.min(0.9, g + 0.2);
          for (let i = 0; i < n; i++)
            mark(mkTree(c, x + (R() - 0.5) * 10, z + (R() - 0.5) * 10, 4 + 7 * R(), R() < 0.8 ? gold : !gold));
        }
        continue;
      }
      const c = newClump(x, z, {
        kind: 'stand',
        age,
        edge: 1 - edgeK,
        lt,
        lw,
        px,
        big,
        right: s.right,
        keep: Math.max(s.side > 0 ? 0.4 * s.sp : 0, 0.3 * lining),
        g: g0,
        slope,
        lining: lining > 0.5,
        md,
        drift: goldAt(s, lt) + 0.1 * (1 - ss(0.3, 0.8, d)) * (0.5 + s.right) + 0.25 * lining,
      });
      if (hp) Object.assign(c, { stage: hp.stage, shade: hp.shade, stand: hp.id, hg: hp.gold, hw: hp.w });
      st.clumps++;
      const dome = 1 + gk * 0.3 * (g0.core - 0.6) + 0.12 * rk * clamp(kn, -1, 1) + 0.2 * big * (r5b(ci, cj) - 0.5);
      //
      const r4 = ih(ci, cj, 13),
        r5 = ih(ci, cj, 14),
        many = mix(1, 0.3 + 1.9 * r4 * r4 + 0.25, sat(rk)) * mix(1.3, 1, ss(200, 700, s.dist));
      const gold = r1 < g,
        n = Math.max(
          1,
          Math.round((unseen ? 3 : (5 + 6 * edgeK * (0.6 + 0.6 * r2)) * many) * mix(1, 0.75, ss(800, 1400, s.dist))),
        );
      const rad = (3.5 + 4.5 * edgeK + 2 * R()) * mix(1, (0.55 + 0.5 * r5) * Math.sqrt(0.4 + 0.6 * many), sat(rk)),
        lead = heightOf(O.h, mix(age, 0.8, lining * 0.6), R(), 0.5 + 0.5 * R()) * alt * dome,
        a0 = R() * 6.283;
      //
      const subs = [[0, 0]];
      if (rk > 0 && n > 7)
        for (let k = 0; k < (n > 13 ? 2 : 1); k++) {
          const a = R() * 6.283,
            q = rad * (0.7 + 0.6 * R());
          subs.push([Math.cos(a) * q, Math.sin(a) * q]);
        }
      //
      const str = 1 + 0.6 * sat(slope) + 1.3 * steep * (0.4 + 0.8 * r2),
        nar = 1 - 0.45 * steep;
      if (str > 2) st.line++;
      if (free(x, z, 3)) mark(mkTree(c, x, z, lead, gold));
      for (let i = 1; i < n; i++) {
        const sb = subs[i % subs.length],
          a = a0 + i * 2.4 + 2 * R(),
          rr = rad * (subs.length > 1 ? 0.7 : 1) * Math.pow(R(), 0.5 + 0.3 * rk),
          ox = (sb[0] + Math.cos(a) * rr) * nar,
          oz = (sb[1] + Math.sin(a) * rr) * nar,
          al = (ox * ux + oz * uz) * (str / nar - 1);
        const tx = x + ox + ux * al,
          tz = z + oz + uz * al;
        //
        let u = R() * (1 - 0.35 * Math.min(1, rr / rad));
        if (lining > 0.5) u = 0.3 + 0.7 * u;
        else if (big > 0.3) u = i % 3 === 1 ? 0.1 + 0.3 * u : i % 3 === 2 ? 0.55 + 0.45 * u : u;
        const h = Math.min(lead * 1.1, heightOf(O.h, age, R(), u) * alt * dome);
        if (!free(tx, tz, clamp(h * 0.14, 1.8, 3))) continue;
        mark(mkTree(c, tx, tz, h, gold));
      }
    }
  //
  const live = clumps.filter((c) => c.t.length);
  for (const c of live) {
    c.d = Math.hypot(c.x - eye[0], c.z - eye[2]);
    c.pri = (c.keep || 0) * 2 + ih(c.id, 9, 77) + 0.8 * vn(c.x / 45, c.z / 45, 661) + 0.3 * (c.lt ?? 0.5);
  }
  live.sort((a, b) => b.pri - a.pri);
  const BW = 16,
    BH = 9,
    bs = GW / BW;
  for (const l of LV) {
    l.tot = new Float32Array(BW * BH);
    l.hid = new Float32Array(BW * BH);
    for (let k = 0; k < GW * GH; k++) l.tot[((k / GW / bs) | 0) * BW + (((k % GW) / bs) | 0)] += l.W[k];
  }
  const cost = new Float32Array(BW * BH),
    touched = [];
  for (const c of live) {
    if (O.open <= 0 || c.d > 1500) continue;
    let drop = false;
    const marks = [];
    for (const l of LV) {
      touched.length = 0;
      let area = 0,
        hid = 0;
      const cells = [];
      for (const t of c.t)
        area += crownCells(l, t.x, t.y, t.z, t.h, t.h * 0.15, (k, w) => {
          const W = l.W[k];
          if (W <= 0.02 || l.used[k]) return;
          const back = ss(mix(1.15, 1.12, l.high), mix(1.6, 1.45, l.high), l.D[k] / w);
          if (back <= 0) return;
          const b = ((k / GW / bs) | 0) * BW + (((k % GW) / bs) | 0),
            e = W * back;
          if (!cost[b]) touched.push(b);
          cost[b] += e;
          hid += e;
          cells.push(k);
        });
      let over = 0;
      for (const b of touched) {
        const cap = l.tot[b] * mix(1, O.allow, sat(l.k)) * (1 + 0.8 * Math.min(1, c.keep || 0));
        if (l.hid[b] + cost[b] > cap) over += l.hid[b] + cost[b] - cap;
      }
      if (
        hid > 0.5 &&
        (over > Math.max(1, hid * 0.3) ||
          (!c.keep && hid / Math.max(1, area) > mix(1.2, 0.45, sat(l.k)) + 0.3 * ih(c.id, 3, 78)))
      )
        drop = true;
      marks.push([l, touched.map((b) => [b, cost[b]]), cells]);
      for (const b of touched) cost[b] = 0;
      if (drop) break;
    }
    if (drop) {
      c.gone = true;
      st.cleared++;
      continue;
    }
    for (const [l, bl, cells] of marks) {
      for (const [b, e] of bl) l.hid[b] += e;
      for (const k of cells) l.used[k] = 1;
    }
  }
  //
  const cviews = mids0().map((l) => ({
    l,
    k: 1,
    s: 0.8,
    open: (q) => {
      const k = cellOf({ x: clamp(q.x, -0.999, 0.999), y: clamp(q.y, -0.999, 0.999) });
      return l.D[k] > q.w - 15 - q.w * 0.04 && ((k / GW) | 0) < l.roof[k % GW] + 3;
    },
  }));
  const limit = (t) =>
    Math.min(
      t.c.kind === 'hill' ? t.c.cap : room(t.x, t.y, t.z, t.c.kind),
      guard(t.x, t.y, t.z, t.h * 0.18),
      fallGuard(t.x, t.y, t.z, t.h * 0.18),
      riverRoom(t.x, t.y, t.z, t.h * 0.15),
      inFore(t.x, t.y, t.z, t.h * 1.2) ? 0 : 1e9,
    );
  st.ragged = raggedSkyline(
    live.filter((c) => !c.gone && c.d < 700).flatMap((c) => c.t),
    cviews,
    limit,
    O.ragged,
  );
  //
  const out = [];
  for (const c of live) {
    if (c.gone) continue;
    for (const t of c.t) {
      t.px = seenPx(t.x, t.y, t.z, t.h);
      t.view = seenPx.i >= 0 ? LV[seenPx.i].v : null;
      t.lt = c.lt ?? lit(t.x, t.z);
      out.push(t);
    }
  }
  for (const t of out) t.vis = 0;
  for (const l of LV) {
    const Z = new Uint8Array(GW * GH),
      list = out
        .filter((t) => t.px > 12)
        .map((t) => [Math.hypot(t.x - l.v.p[0], t.z - l.v.p[2]), t])
        .sort((a, b) => a[0] - b[0]);
    for (const [, t] of list) {
      let n = 0;
      const a = crownCells(l, t.x, t.y, t.z, t.h, t.h * 0.15, (k) => {
        if (!Z[k]) {
          Z[k] = 1;
          n++;
        }
      });
      t.vis = Math.max(t.vis, a ? n / a : 0.3);
    }
  }
  //
  const mids = mids0();
  const mainL = mids[0] || LV[0];
  //
  if (O.isles > 0) {
    let IR = rng(4711);
    const kept = out.filter((t) => t.c.d < 900),
      KB = new Map(),
      kk = (x, z) => (Math.floor(x / 16) + 4000) * 8000 + Math.floor(z / 16) + 4000;
    const put = (t) => {
      const k = kk(t.x, t.z);
      let l = KB.get(k);
      if (!l) KB.set(k, (l = []));
      l.push(t);
    };
    kept.forEach(put);
    const crowdAt = (x, z, r) => {
      let n = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (const t of KB.get(kk(x + a * 16, z + b * 16)) || []) if ((t.x - x) ** 2 + (t.z - z) ** 2 < r * r) n++;
      return n;
    };
    const seenIn = (l, x, y, z) => {
      const q = l.v.proj(x, y + 2, z);
      if (!q || Math.abs(q.x) > 0.97 || Math.abs(q.y) > 0.95) return null;
      const k = cellOf(q);
      if (k < 0 || l.D[k] < q.w - 12 - q.w * 0.05 || ((k / GW) | 0) > l.roof[k % GW] - 1) return null;
      return q;
    };
    const add = (c) => {
      for (const t of c.t) {
        t.px = seenPx(t.x, t.y, t.z, t.h);
        t.view = seenPx.i >= 0 ? LV[seenPx.i].v : mainL.v;
        t.lt = c.lt;
        t.vis = 1;
        out.push(t);
        put(t);
      }
      c.d = Math.hypot(c.x - eye[0], c.z - eye[2]);
    };
    const uEnd = Math.min(tEnd, 700);
    //
    const cand = [];
    const near = spurs.filter((P) => P.side > 0).sort((a, b) => a.u - b.u)[0];
    for (let u = 90; u < uEnd + 60; u += 9) {
      const A = G.axisAt(u);
      for (let v = -A.w * 1.3; v < A.w * 1.9; v += 9) {
        IR = stream(u, Math.round(v), 1401);
        const [x, z] = G.valleyXZ(u + IR() * 9, v + IR() * 9),
          y = H(x, z);
        if (owns(x, z) < 1) continue;
        let q = seenIn(mainL, x, y, z),
          wq = 1;
        if (!q)
          for (const l of mids.slice(1)) {
            q = seenIn(l, x, y, z);
            if (q) {
              wq = 0.4;
              break;
            }
          }
        if (!q || q.w > 650) continue;
        const wd = waterD(x, z).d;
        if (wd < 14 || riverRoom(x, y, z, 5) < 5) continue;
        const md = strip(u, v);
        const sl = slopeAt(x, z, 4);
        if (sl > 0.95 || crowdAt(x, z, 13) > 0) continue;
        if (hill(x, y, z)?.w > 0.5) continue;
        const P = spurAt(x, y, z),
          onSpur = near && P.i === near.i && P.k > 0.3;
        const up = y - A.y;
        if (!onSpur && (up > 14 || md < -12)) continue;
        const cv = env.cover ? env.cover(x, z) : null;
        if (cv && (cv.rock || 0) * (cv.w ?? 1) > 0.5) continue;
        const rel = relief(x, z, 20);
        //
        const sc =
          wq * (0.4 + 0.6 * lit(x, z)) +
          0.25 * clamp(rel / 3, -1, 1) +
          0.5 * IR() +
          (onSpur ? 0.2 : 0.25 * ss(0.3, 0.9, Math.abs(v) / A.w)) +
          0.3 * ss(14, 30, wd) * (1 - ss(40, 70, wd));
        cand.push({ x, y, z, q, sc, onSpur, u });
      }
    }
    cand.sort((a, b) => b.sc - a.sc);
    const isles = [],
      nM = Math.round(1 * O.isles),
      nS = Math.round(2 * O.isles);
    let cm = 0,
      cs = 0;
    for (const c of cand) {
      if (c.onSpur ? cs >= nS : cm >= nM) continue;
      if (
        isles.some(
          (o) =>
            Math.hypot(o.x - c.x, o.z - c.z) < 22 + c.q.w * 0.08 ||
            Math.hypot(o.q.x - c.q.x, (o.q.y - c.q.y) * 1.2) < 0.13,
        )
      )
        continue;
      IR = stream(Math.round(c.x), Math.round(c.z), 1402);
      //
      const cap = clamp(c.q.w * 0.026, 5, 10) * (c.onSpur ? 1.15 : 1),
        lead = cap * (0.75 + 0.25 * IR());
      const cl = {
        id: idAt(c.x, c.z, 2),
        x: c.x,
        y: c.y,
        z: c.z,
        t: [],
        kind: 'isle',
        cap,
        age: 0.1,
        lt: lit(c.x, c.z),
        lw: 0,
        right: 0.5,
        gi: c.onSpur ? 0.7 : 0.5,
      };
      const gx = H(c.x + 5, c.z) - H(c.x - 5, c.z),
        gz = H(c.x, c.z + 5) - H(c.x, c.z - 5),
        gl = Math.hypot(gx, gz) || 1;
      const A = G.axisAt(c.u),
        ux = c.onSpur ? gx / gl : A.dx,
        uz = c.onSpur ? gz / gl : A.dz;
      const n = 6 + ((IR() * 7) | 0),
        rad = 4 + c.q.w * 0.012;
      for (let i = 0; i < n * 2 && cl.t.length < n; i++) {
        const f = i ? Math.sqrt(IR()) : 0,
          a = IR() * 6.283,
          al = Math.cos(a) * f * rad * 1.7,
          ac = Math.sin(a) * f * rad * 0.8;
        const tx = c.x + ux * al - uz * ac,
          tz = c.z + uz * al + ux * ac;
        if (cl.t.some((t) => (t.x - tx) ** 2 + (t.z - tz) ** 2 < 5)) continue;
        mkTree(cl, tx, tz, i ? Math.max(2.6, lead * (0.95 - 0.6 * f) * (0.7 + 0.4 * IR())) : lead, false);
      }
      if (cl.t.length < 3) continue;
      //
      if (IR() < 0.5) {
        const a = IR() * 6.283;
        for (let i = 0; i < 3; i++)
          mkTree(
            cl,
            c.x + Math.cos(a + i * 0.5) * rad * 1.1,
            c.z + Math.sin(a + i * 0.5) * rad * 1.1,
            2.6 + 1.4 * IR(),
            'alder',
          );
      }
      isles.push(c);
      if (c.onSpur) cs++;
      else cm++;
      st.isle++;
      add(cl);
    }
    //
    for (let i = 4; i < TP.length - 4; i++) {
      const p = TP[i];
      if (p.u < 40 || p.u > tEnd - 70 || p.y - p[1] > 6) continue;
      const a = TP[i - 3],
        b = TP[i + 3],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
        ux = (b[0] - a[0]) / l,
        uz = (b[2] - a[2]) / l;
      for (const sd of [-1, 1]) {
        IR = stream(i, sd, 1403);
        const run = vn(p.u / 26, sd * 5, 771) + 0.4 * vn(p.u / 9, sd * 3, 772);
        //
        const fb = RS.far(i, sd);
        if (RS.seen(i) && fb < 0.5) continue;
        if (run < 0.5 - 0.2 * ss(0.5, 0.8, fb) - 0.3 * (O.isles - 1) || IR() < 0.3) continue;
        const off = p[3] * BED + 4 + 5 * IR() * IR() + 3 * sat(run),
          x = p[0] - uz * sd * off,
          z = p[2] + ux * sd * off,
          y = H(x, z);
        if (Math.abs(y - p.y) > 6 || slopeAt(x, z, 2) > 0.9 || crowdAt(x, z, 3.2) > 0 || hill(x, y, z)?.layer === 1)
          continue;
        const apx = seenPx(x, y, z, 4);
        if (apx < 9 || apx > 60) continue;
        const cl = {
          id: idAt(x, z, 2),
          x,
          y,
          z,
          t: [],
          kind: 'alder',
          cap: 6,
          age: 0.1,
          lt: lit(x, z),
          lw: 0,
          gi: 0.3,
        };
        const h = 2.6 + 1.8 * IR() * (0.5 + sat(run));
        if (mkTree(cl, x, z, Math.min(5, h), 'alder')) st.alder++;
        if (IR() < 0.5) {
          const o2 = off + 3 + 3 * IR();
          if (mkTree(cl, p[0] - uz * sd * o2 + ux * 2, p[2] + ux * sd * o2 + uz * 2, h * 0.8, 'alder')) st.alder++;
        }
        if (IR() < 0.12) mkTree(cl, p[0] - uz * sd * (off + 6), p[2] + ux * sd * (off + 6), 4 + 2 * IR(), false);
        add(cl);
      }
    }
    //
    const groupsL = [];
    for (let i = 6; i < TP.length - 6; i += 2) {
      const p = TP[i];
      if (p.u < -60 || p.u > tEnd - 60 || p.y - p[1] > 8) continue;
      IR = stream(i, 0, 1404);
      const a = TP[i - 3],
        b = TP[i + 3],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
        ux = (b[0] - a[0]) / l,
        uz = (b[2] - a[2]) / l,
        sd = IR() < 0.5 ? -1 : 1;
      const off = p[3] * BED + 7 + 22 * IR() * IR(),
        x = p[0] - uz * sd * off,
        z = p[2] + ux * sd * off,
        y = H(x, z);
      if (
        groupsL.some((g) => Math.hypot(g[0] - x, g[1] - z) < 80) ||
        IR() < 0.4 ||
        meadowD(x, z) < -15 ||
        (RS.seen(i) && RS.far(i, sd) < 0.45)
      )
        continue;
      if (Math.abs(y - p.y) > 14 || slopeAt(x, z, 3) > 1.1 || seenPx(x, y, z, 10) < 22 || hill(x, y, z)?.layer === 1)
        continue;
      const kind = IR() < 0.6 ? 'birch' : 'grey',
        dist = Math.hypot(x - eye[0], z - eye[2]);
      //
      const cap = clamp(Math.max(room(x, y, z, 'stand'), dist * 0.035), 6, kind === 'birch' ? 13 : 10);
      const cl = { id: idAt(x, z, 2), x, y, z, t: [], kind: 'alder', cap, age: 0.3, lt: lit(x, z), lw: 0, gi: 0.3 },
        n = 2 + ((IR() * 4) | 0),
        lead = cap * (0.75 + 0.25 * IR());
      for (let k = 0; k < n * 2 && cl.t.length < n; k++) {
        const al = (IR() - 0.5) * 16,
          ac = (IR() - 0.3) * 8,
          tx = x + ux * al - uz * sd * ac,
          tz = z + uz * al + ux * sd * ac;
        if (crowdAt(tx, tz, 2) > 0 || cl.t.some((t) => (t.x - tx) ** 2 + (t.z - tz) ** 2 < 6)) continue;
        if (
          mkTree(
            cl,
            tx,
            tz,
            Math.max(4, k ? lead * (0.5 + 0.5 * IR()) : lead),
            IR() < 0.85 ? kind : kind === 'birch' ? 'grey' : 'birch',
          )
        )
          st.leafy++;
      }
      if (cl.t.length < 2) {
        st.leafy -= cl.t.length;
        continue;
      }
      groupsL.push([x, z]);
      add(cl);
    }
    //
    for (const c of live) {
      if (c.gone || c.kind !== 'regen' || c.d > 600) continue;
      IR = stream(c.id, 0, 1405);
      if (IR() > 0.3 * O.isles) continue;
      const cl = {
        id: idAt(c.x, c.z, 2),
        x: c.x,
        y: c.y,
        z: c.z,
        t: [],
        kind: 'alder',
        cap: 5,
        age: 0.1,
        lt: c.lt,
        lw: 0,
      };
      for (let i = 0; i < 3; i++) {
        const x = c.x + (IR() - 0.5) * 14,
          z = c.z + (IR() - 0.5) * 14;
        if (slopeAt(x, z, 2) < 1 && crowdAt(x, z, 3) === 0 && mkTree(cl, x, z, 2.6 + 1.6 * IR(), 'alder')) st.alder++;
      }
      add(cl);
    }
  }
  //
  const aspect = (x, z) => {
    const e = 15,
      gx = gAt(x + e, z) - gAt(x - e, z),
      gz = gAt(x, z + e) - gAt(x, z - e),
      gl = Math.hypot(gx, gz) || 1;
    return sat(0.5 - ((0.8 * (gx * sx + gz * sz)) / gl) * ss(1, 8, gl));
  };
  const gviews = mids.map((l, i) => ({
    l,
    k: i ? 0.6 : 1,
    share: mix(isTrack(l.v) ? 1.06 : 1.12, 0.92, l.high),
    hide: (a, b) => b > l.roof[a | 0],
    near: 60,
  }));
  for (const c of live)
    if (!c.gone) {
      c.lwv = env.memory ? lateW(c.x, c.y, c.z) * O.memory : 0;
      c.mem = c.lwv * (env.memory ? env.memory(c.x, c.z)[0] : 0);
    }
  const crestD = (P, x, z) => {
    let b = 1e9;
    for (const g of P.seg) {
      const px = x - g.a[0],
        pz = z - g.a[2],
        u = clamp(px * g.ux + pz * g.uz, -P.w, g.l + P.w * 0.5);
      b = Math.min(b, Math.hypot(px - g.ux * u, pz - g.uz * u));
    }
    return b;
  };
  const gold = gatherGold({
    trees: out,
    views: gviews,
    spurs,
    eye,
    O,
    lit,
    aspect,
    layerOf: (c, layers) => {
      if (c.d < 110) return -1;
      const P = spurAt(c.x, c.y, c.z);
      if (P.side < 0 && P.k > 0.4) return -1;
      let bi = -1,
        bd = 1e9;
      layers.forEach((Ly, i) => {
        const d = crestD(Ly.P, c.x, c.z) / (Ly.r * 0.55 + 60);
        if (d < 1 && d < bd) {
          bd = d;
          bi = i;
        }
      });
      if (bi >= 0 && G.valley(c.x, c.z).v < -G.valley(c.x, c.z).w * 0.6) return -1;
      return bi;
    },
    fixed: (c) => {
      //
      if (c.kind === 'arch')
        return (
          0.5 +
          0.45 * Math.max(1 - ss(0.1, 0.25, Math.abs(c.fs - 0.28)), 0.8 * (1 - ss(0.06, 0.16, Math.abs(c.fs - 0.72))))
        );
      if (c.kind === 'pier') return 0.65;
      if (c.kind === 'isle' || c.kind === 'alder') return c.gi ?? 0;
      if (c.kind === 'lining') return c.gi;
      //
      if (c.kind === 'hill') return Math.max(c.gi, 0.5 * ss(0.55, 0.9, c.mem || 0));
      return null;
    },
    //
    late: (c) => {
      let m = 0;
      for (const l of LV) {
        if (!l.up) continue;
        const q = l.v.proj(c.x, c.y + 12, c.z);
        if (!q) continue;
        const k = cellOf({ x: clamp(q.x, -0.999, 0.999), y: clamp(q.y, -0.999, 0.999) });
        if (l.D[k] < q.w - 20 - q.w * 0.05) continue;
        m = Math.max(m, (1 - ss(0.95, 1.25, Math.abs(q.x))) * ss(50, 110, q.w));
      }
      return [1 - m, m < 1 ? memAt(c.x, c.y, c.z, c.right ?? 0.4) : 0];
    },
    avoid: (x, z) => (FL ? 1 - ss(10, 90, -fallClear(x, z)) : 0),
    //
    //
    lean: (Ly, c, i, qx) =>
      i === 0
        ? 2.5 * ss(0.35, 0.65, qx)
        : i === 1
          ? 3 * (1 - ss(0.3, 0.5, qx))
          : 2.5 * ss(0.3, 0.5, qx) * (1 - ss(0.65, 0.8, qx)) + 2 * ss(0.2, 0.45, c.sc[0]),
  });
  st.masses = gold;
  st.accents = darkAccents(out, gviews, O.accents, limit);
  const hidden = archGlow(
    out,
    (wide[0] || shots[0]).filter((v, i, l) => i < l.length * 0.6),
    G,
    L,
    H,
  );
  if (hidden.size) {
    let w = 0;
    for (const t of out) if (!hidden.has(t)) out[w++] = t;
    out.length = w;
  }
  st.glow = out.reduce((n, t) => n + (t.glow ? 1 : 0), 0);
  return {
    gviews,
    limit,
    eye,
    track: (wide.length ? wide : shots).at(-1),
    trees: out,
    owns,
    LV,
    st,
    lateW,
    guard,
    onWorks,
    seenPx,
    lit,
    room,
    riverRoom,
    wet: (x, z) => waterD(x, z).d < 3 || fallClear(x, z) > 0,
  };
}
