import { pin as __pin } from '../forge-stable.js';
import { clamp, sat, mix, ss, ih, vn, Field, blur } from '../snoise.js';
import { extendReach } from './reach.js';
import { treeSeat, hasSeams } from '../seams.js';

export const COREFAR = {
  on: 1,
  cohort: 0.8,
  csize: 120,
  clump: 0.85,
  ksize: 30,
  gather: 0.18,
  mass: 0.4,
  loose: 0.0,
  regroup: 0.12,
  gaps: 0.02,
  gsize: 40,
  gapH: 0.55,
  tone: 0.75,
  hue: 1,
  dead: 0.25,
  slim: 0.85,
  tall: 0.95,
  stems: 1,
  dense: 1,
  perHa: 215,
  sub: 0.3,
  vol: 24,
  volEarly: 36,
  perShot: 1,
  cards: 0.7,
  reach: 1,
  cast: 0.5, //
  sky: 1,
  near: 250,
};

export function coreOpts(ctx) {
  const O = { ...COREFAR };
  for (const k in O) {
    const v = +(ctx.param?.('cf_' + k, O[k]) ?? O[k]);
    if (Number.isFinite(v)) O[k] = v;
  }
  return O;
}

const CELL = { i: 0, j: 0, e: 0, x: 0, z: 0 };
function cellAt(x, z, s, seed) {
  const fx = x / s,
    fz = z / s,
    ci = Math.floor(fx),
    cj = Math.floor(fz);
  let d1 = 1e9,
    d2 = 1e9;
  for (let j = cj - 1; j <= cj + 1; j++)
    for (let i = ci - 1; i <= ci + 1; i++) {
      const dx = i + 0.15 + 0.7 * ih(i, j, seed) - fx,
        dz = j + 0.15 + 0.7 * ih(i, j, seed + 1) - fz,
        d = dx * dx + dz * dz;
      if (d < d1) {
        d2 = d1;
        d1 = d;
        CELL.i = i;
        CELL.j = j;
        CELL.x = dx * s;
        CELL.z = dz * s;
      } else if (d < d2) d2 = d;
    }
  CELL.e = Math.sqrt(d2) - Math.sqrt(d1);
  return CELL;
}
export const NONE = [1, 0, 1, 0, 0, 0, 0.5];

export function coreStands(ctx, src, E, O) {
  const t0 = performance.now(),
    T = ctx.terrain,
    H = T?.baseHeightAt || T?.heightAt;
  const ext = extendReach(ctx, src, E, O);
  const all = src.map((t) => ({ ...t, src: t, cf: NONE }));
  for (const t of ext) {
    t.cf = NONE;
    all.push(t);
  }
  if (!H) return all;
  const Q = ctx.forest?.valley || null;
  const HALF = 5760,
    N = 576;
  const mk = () => new Field(N, HALF);
  const G = mk(),
    D = mk(),
    NR = mk(),
    CN = mk();
  for (const t of all)
    if (D.inside(t.x, t.z)) {
      const k = D.idx(t.x, t.z);
      D.d[k] += (t.radius * t.radius * 3.14) / (D.c * D.c);
      CN.d[k]++;
    }
  const CA = mk();
  CA.d.set(CN.d);
  const LF = mk();
  for (const t of all) if (t.species === 'larch' && LF.inside(t.x, t.z)) LF.d[LF.idx(t.x, t.z)]++;
  LF.d = blur(LF.d, N, 2);
  for (const t of ctx.forest?.trees || [])
    if (!t.skip && !t.scrub && t.height > 4 && NR.inside(t.x, t.z)) {
      const k = NR.idx(t.x, t.z);
      CA.d[k]++;
      if (t.height > 8) NR.d[k] += 1;
    }
  CA.d = blur(CA.d, N, 1);
  NR.d = blur(NR.d, N, 3);
  const D1 = mk(),
    D2 = mk();
  D1.d = blur(D.d, N, 1);
  D2.d = blur(D.d, N, 6);
  const M = blur(D2.d, N, 12);
  for (let k = 0; k < N * N; k++) G.d[k] = M[k] > 1e-5 ? H(G.cx(k), G.cz(k)) : 0;
  const G1 = mk(),
    G2 = mk(),
    G3 = mk();
  G1.d = blur(G.d, N, 1);
  G2.d = blur(G.d, N, 4);
  G3.d = blur(G.d, N, 10);
  const out = [];
  const st = { n: all.length, reach: ext.length, gap: 0, dead: 0, young: 0, old: 0, stems: 0, loose: 0, moved: 0 };
  const sun = ctx.layout?.SUN_DIR || [0, 1, 1],
    sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl;
  const G0 = Q?.groundAt || H,
    seat = hasSeams(ctx);
  const CN1 = mk();
  CN1.d = blur(CN.d, N, 1);
  const CN2 = mk();
  CN2.d = blur(CN.d, N, 2);
  const gapF = (x, z, s) => vn(x / s, z / s, 811) + 0.45 * vn(x / (s * 0.4), z / (s * 0.4), 812);
  const samp = [];
  for (let i = 0; i < all.length; i += 97) samp.push(gapF(all[i].x, all[i].z, O.gsize));
  samp.sort((a, b) => a - b);
  const gth = __pin(
    'gth',
    O.gaps > 0 && samp.length ? samp[Math.floor((1 - Math.min(0.9, O.gaps)) * (samp.length - 1))] : 9,
  );
  for (const t of all) {
    let x = t.x,
      z = t.z;
    const id = t.id | 0,
      dist = Math.hypot(x, z);
    const w = D.inside(x, z) ? ss(O.near, O.near + 200, dist) : 0;
    if (w <= 0) {
      if (t.reach) t.cf = [1, 0, 1, 0, 2, 0, 0.5];
      out.push(t);
      continue;
    }
    const r1 = ih(id, 1, 901),
      r2 = ih(id, 2, 901),
      r3 = ih(id, 3, 901),
      r4 = ih(id, 4, 901),
      r5 = ih(id, 5, 901);
    const g1 = G1.at(x, z),
      spur = Math.tanh((g1 - G2.at(x, z)) / 10),
      spur2 = Math.tanh((G2.at(x, z) - G3.at(x, z)) / 30);
    const den = D1.at(x, z),
      full = Math.max(0.2, D2.at(x, z)),
      closed = sat(den / full);
    const mixed = ss(0.3, 2, NR.at(x, z));
    const k = w * (1 - 0.7 * mixed);
    let c = null,
      tl = 400,
      back = 0;
    if (Q) {
      c = Q.coverAt(x, z);
      if (c.w < 0.5) c = null;
      else {
        tl = Q.treeline(x, z) - t.y;
        back = Q.backdropAt ? Q.backdropAt(x, z) : 0;
      }
    }
    const moist = c ? c.moist : 0.45;
    const cs = O.csize * (dist > 2400 ? 1.7 : 1);
    const wx = x + 0.4 * cs * vn(x / cs, z / cs, 701) + 0.5 * g1,
      wz = z + 0.4 * cs * vn(x / cs, z / cs, 702);
    let C = cellAt(wx, wz, cs, 710);
    const ci = C.i,
      cj = C.j,
      ce = C.e;
    const ca = ih(ci, cj, 711),
      cb = ih(ci, cj, 712),
      cc = ih(ci, cj, 713);
    const age = sat(0.5 + 1.25 * (ca - 0.5) - 0.12 * spur + 0.3 * (moist - 0.45));
    const young = ss(0.38, 0.12, age) * O.cohort,
      old = ss(0.62, 0.88, age) * O.cohort;
    const ks = O.ksize * (dist > 2600 ? 2 : dist > 1500 ? 1.4 : 1);
    const kx = x + 0.35 * ks * vn(x / ks, z / ks, 718),
      kz = z + 0.35 * ks * vn(x / ks, z / ks, 719);
    C = cellAt(kx, kz, ks, 720);
    const ka = ih(C.i, C.j, 721),
      kb = ih(C.i, C.j, 722),
      kc = ih(C.i, C.j, 723),
      kd = ih(C.i, C.j, 724),
      ke = ih(C.i, C.j, 725),
      core = ss(0, 0.7, C.e);
    const ox = C.x,
      oz = C.z;
    const kk = k * O.clump * (0.6 + 0.8 * cc);
    if ((O.loose > 0 || O.regroup > 0) && !t.hero && t.species !== 'pine') {
      const q = w * (1 - 0.6 * mixed),
        u = ih(id, 31, 903),
        g = O.regroup * q;
      if (t.species === 'larch') {
        const p = O.loose * q * (1 - 0.6 * back) + (kd < 0.5 ? g * (1.2 - 0.4 * core) : 0.25 * g * (1 - core));
        if (u < p) {
          t.species = ke < 0.55 ? 'fir' : 'spruce';
          t.hue = ih(id, 32, 903);
          st.loose++;
        }
      } else if (kd >= 0.5 && g > 0 && t.y > -60) {
        const s = clamp(LF.at(x, z) / Math.max(CN2.at(x, z), 0.05), 0, 0.8);
        if (u < ((1.5 * g * s) / (1 - s)) * (0.6 + 0.8 * core) && !(Q?.darkAt?.(x, z) > 0.3)) {
          t.species = 'larch';
          t.hue = 0.3 + 0.4 * ih(id, 32, 903);
          st.loose--;
        }
      }
    }
    const larch = t.species === 'larch';
    let h = t.height * mix(1, O.tall, w),
      wd = 1,
      tone = 1,
      warm = 0,
      dead = 0,
      low = 0;
    const ck = k * Math.min(1.5, O.cohort);
    h *= 1 + ck * (0.02 + 0.26 * (age - 0.5) - 0.15 * sat(young) + 0.06 * sat(old) - 0.04 * (1 - ss(0, 0.2, ce)));
    h *= 1 + kk * (0.4 * (ka - 0.5) + 0.3 * (core - 0.55));
    h *= 1 - k * 0.06 * spur;
    wd *= mix(1, (0.86 + 0.28 * r2) * (1 + 0.24 * (ke - 0.5) * O.clump) * (1 - 0.08 * young) * (1 + 0.1 * old), k);
    const side = clamp(-(ox * sx + oz * sz) / (0.4 * ks), -1, 1);
    const mass = clamp(kk * O.mass * (side * (1.1 - 0.6 * core) + 0.7 * (core - 0.5) + 0.6 * (ka - 0.5)), -0.6, 0.6);
    if (young > 0.4) {
      st.young++;
      if (r3 < 0.07) h = t.height * 1.05;
    }
    if (old > 0.4) st.old++;
    const free = k > 0.5 && back < 0.3;
    if (free && O.gather > 0 && t.dress && !t.reach && c && Q.fits && closed > 0.4) {
      const g = Math.min(0.6, O.gather * k * (0.5 + ke)),
        nx = x + ox * g,
        nz = z + oz * g,
        g0 = G0(x, z),
        g1n = G0(nx, nz);
      if (Math.abs(g1n - g0) < 6 && Q.fits(nx, g1n, nz, t.height) && (!Q.densityAt || Q.densityAt(nx, nz) > 0.3)) {
        let ny = t.y + g1n - g0;
        if (seat) ny = treeSeat(ctx, { x: nx, y: g1n - 1, z: nz, height: t.height });
        if (ny != null) {
          t.x = x = nx;
          t.z = z = nz;
          t.y = ny;
          st.moved++;
        }
      }
    }
    if (free && closed > 0.5 && O.gaps > 0) {
      const g = gapF(x, z, O.gsize) + 0.2 * old - 0.3 * young + 0.1 * spur2 - gth;
      if (g > -0.2) {
        low = ss(-0.2, 0.15, g);
        if (low > 0.6) st.gap++;
      }
      if (kd > 1 - 0.5 * O.gaps * (0.4 + 1.5 * old)) {
        low = Math.max(low, 0.5 + 0.5 * core);
        st.gap++;
      }
    }
    const hiT = ss(160, 20, tl);
    if (free && hiT > 0) low = Math.max(low, hiT * (1 - core) * (ka < 0.6 ? 1 : 0.3));
    if (low > 0 && r5 > 0.06) {
      if (low > 0.6 && O.gapH <= 0) continue;
      h *= mix(1, Math.max(0.2, O.gapH) * (0.7 + 0.6 * r1), low);
      warm += 0.4 * low;
    }
    const tk = O.tone;
    if (larch) {
      tone = 1 + tk * (0.3 * (r1 - 0.5) + 0.5 * (kb - 0.5) + 0.3 * (cb - 0.5));
      warm += tk * (0.5 * (r2 - 0.5) + 1.3 * (kc - 0.5) + 0.9 * (cc - 0.5) + 0.3 * hiT - 0.4 * young);
      t.hue = clamp(
        mix(t.hue, 0.47 + (t.hue - 0.47) * 1.2 + 0.3 * (r3 - 0.5) + 0.3 * (kc - 0.5), sat(O.hue) * w),
        0.02,
        0.98,
      );
      if (r4 > 0.985 || (low > 0.1 && low < 0.7 && r4 > 1 - 0.08 * O.dead)) {
        dead = 0.6;
        st.dead++;
      }
    } else {
      tone = 1 + tk * (0.3 * (r1 - 0.5) + 0.6 * (kb - 0.5) + 0.4 * (cb - 0.5) + 0.3 * young - 0.15 * old);
      warm += tk * (0.5 * (r2 - 0.5) + 0.7 * (kc - 0.5) + 0.7 * (cc - 0.5) + 0.7 * young - 0.4 * old + 0.3 * spur);
      if (
        O.dead > 0 &&
        free &&
        ((ke > 1 - 0.035 * O.dead * (0.4 + 1.6 * old) && r4 < 0.6) ||
          r4 < O.dead * (0.008 + 0.1 * (low > 0.05 ? 1 : 0)))
      ) {
        dead = r1 < 0.35 ? 1 : 0.5;
        st.dead++;
        if (dead < 1) {
          wd *= 0.6;
          h *= 0.8 + 0.25 * r3;
        }
      }
    }
    const sky = clamp(1 + O.sky * (0.25 * spur + 0.2 * spur2 + 0.15 * (core - 0.5)), 0.6, 1.5);
    const spc = D.c / Math.sqrt(Math.max(0.05, CN1.at(x, z))),
      cover = c && Q.densityAt ? Q.densityAt(x, z) : closed;
    const stems = O.stems * k * ss(0.3, 0.6, Math.max(cover, closed * 0.9)) * ss(5.5, 8.5, spc) * (1 - low);
    const grp = t.reach ? 2 : dead !== 0.5 && ih(id, 12, 901) < stems * (0.6 + 1.0 * core) ? (spc > 10 ? 2 : 1) : 0;
    if (grp) st.stems++;
    if (h > 26) h = mix(h, 26 + (h - 26) * 0.45, w);
    if (h > t.height && c) h = Math.max(t.height, Math.min(h, Q.roomAt(x, t.y, z)));
    h = clamp(h, Math.min(4, t.height), Math.max(34, t.height));
    t.radius = (t.radius || t.height * 0.2) * Math.pow(h / t.height, 0.6) * wd * mix(1, O.slim, w);
    t.height = h;
    if (t.reach && larch) tone *= 0.85;
    t.cf = [
      mix(1, clamp(tone, 0.6, 1.5), w),
      clamp(warm, -1, 1) * w,
      mix(1, sky, w),
      w > 0.5 ? dead : 0,
      grp,
      mass + 0.06 - 0.25 * low,
      mix(0.5, core * (1 - low), k),
    ];
    out.push(t);
  }
  st.dense = 0;
  if (O.dense > 0 && Q?.fits) {
    const n0 = out.length;
    for (let i = 0; i < n0; i++) {
      const t = out[i],
        id = t.id | 0;
      if (!t.dress || t.reach || t.height < 9 || t.cf[3] || !D.inside(t.x, t.z)) continue;
      const dist = Math.hypot(t.x, t.z),
        w = ss(O.near, O.near + 200, dist) * (1 - ss(0.5, 3, NR.at(t.x, t.z)));
      if (w <= 0) continue;
      const ha = (CA.at(t.x, t.z) * 1e4) / (D.c * D.c),
        want = O.perHa * (0.85 + 0.3 * t.cf[6]) * (1 - 0.25 * ss(1800, 3200, dist));
      const u = ih(id, 21, 902);
      if (
        u >
        O.dense *
          w *
          ss(60, 110, ha) *
          Math.min(0.7, Math.max(0, want / Math.max(ha, 1) - 1) * 1.2) *
          (0.3 + 1.4 * t.cf[6])
      )
        continue;
      const den = Q.densityAt(t.x, t.z);
      if (den < 0.45) continue;
      const spc = clamp(D.c / Math.sqrt(Math.max(0.05, CN1.at(t.x, t.z))), 5, 14);
      const a = ih(id, 22, 902) * 6.2832,
        d = spc * (0.35 + 0.2 * ih(id, 23, 902)),
        x = t.x + Math.cos(a) * d,
        z = t.z + Math.sin(a) * d;
      const g = G0(x, z),
        y = g + (t.y - G0(t.x, t.z));
      if (!(Math.abs(y - t.y) < 8)) continue;
      if (Q.densityAt(x, z) < 0.35) continue;
      const h = Math.min(30, t.height * (0.75 + 0.28 * ih(id, 24, 902)));
      if (!Q.fits(x, g, z, h)) continue;
      const sp = t.species === 'larch' && ih(id, 27, 902) < O.loose * 0.5 ? 'fir' : t.species;
      const e = {
        x,
        y,
        z,
        id: id + 5e6,
        species: sp,
        height: h,
        radius: t.radius * Math.pow(h / t.height, 0.7) * 0.95,
        hue: clamp(t.hue + 0.2 * (ih(id, 25, 902) - 0.5), 0.02, 0.98),
        s2f: t.s2f,
        fill: t.fill,
        skip: true,
        dress: 1,
        src: t.src || t,
        cf: [t.cf[0] * (0.88 + 0.2 * ih(id, 26, 902)), t.cf[1], t.cf[2], 0, 0, t.cf[5], t.cf[6]],
      };
      if (seat) {
        e.y = g - 1;
        const s = treeSeat(ctx, e);
        if (s == null) continue;
        e.y = s;
      }
      out.push(e);
      st.dense++;
    }
  }
  st.kept = out.length;
  st.ms = Math.round(performance.now() - t0);
  if (ctx.forest) ctx.forest.coreFar = st;
  if (globalThis.__cfKeep) globalThis.__cfKeep = out;
  return out;
}
