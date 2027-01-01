//
//
//
//
import { SUN_DIR } from '../../layout.js';
import { MAT, SHAPE, rng, clamp, sstep, lerp, noise1, hash1 } from './kit.js';
import { BUILT, NOW, FS, ATLAS_W, weather } from './weather.js';

const LIFE = {
  decktie: 11,
  floor: 14,
  plank: 9,
  guard: 13,
  handrail: 12,
  railpost: 14,
  sill: 16,
  chock: 14,
  bolster: 17,
  cap: 22,
  stringer: 19,
  jack: 20,
  sway: 17,
  brace: 18,
  sash: 18,
  girt: 22,
  strut: 20,
  raker: 24,
  strain: 22,
  knee: 18,
  post: 28,
  batter: 26,
  endpost: 28,
  chord: 30,
  tie: 30,
  diagonal: 26,
  counter: 22,
  lateral: 22,
  swayframe: 24,
  thrust: 22,
  block: 18,
};
const MINOR = new Set(['sway', 'brace', 'sash', 'strut', 'girt', 'web']);
const HEAVY = new Set(['post', 'batter', 'endpost', 'cap', 'sill', 'bolster']);
const RUN = new Set(['chord', 'tie', 'stringer', 'jack']);
const TRAP = {
  sill: 0.35,
  cap: 0.3,
  bolster: 0.3,
  stringer: 0.2,
  chock: 0.25,
  decktie: 0.2,
  thrust: 0.25,
  strain: 0.25,
  tie: 0.1,
};
const YEARS = [1895, 1899, 1902, 1902, 1905, 1907];

export function weatherGreat(W, E) {
  const t0 = performance.now(),
    K = E.K,
    D = K.D;
  const mem = W.parts.filter(
    (p) =>
      p.mat === MAT.WOOD &&
      p.role &&
      !p.track &&
      !p.lineside &&
      p.role !== 'proxy' &&
      p.role !== 'dap' &&
      p.shape !== SHAPE.BARREL,
  );
  const sl = Math.hypot(SUN_DIR[0], SUN_DIR[2]),
    sx = SUN_DIR[0] / sl,
    sz = SUN_DIR[2] / sl;
  const st = new Map();
  const station = (s) => {
    const k = Math.round(s);
    let q = st.get(k);
    if (!q) {
      const o = K.C(k, 0, 0),
        R = K.R_(k),
        g = [];
      for (let l = -20; l <= 20; l += 4) g.push(o[1] + K.G(k, l));
      st.set(k, (q = { o, R, g }));
    }
    return q;
  };
  const lift = W.frame?.lift ?? 1.2,
    hist = {};
  const cage = D.shade ?? 1;
  const R0 = K.R_((K.T0 + K.T1) / 2),
    sunSide = R0[0] * sx + R0[2] * sz >= 0 ? 1 : -1;
  //
  const trTo = K.T0 + (D.traceTo ?? 2),
    trDown = D.traceDown ?? 18;
  let traced = null;
  const inT = new Set();
  if (D.trace !== 0) {
    const inside = (p, pad = 0) => {
      const q = station(p.s);
      return p.s < trTo + pad && p.c[1] - q.o[1] > -trDown - pad;
    };
    const parts = [];
    for (const p of W.parts) {
      if (p.role === 'proxy' || p.role === 'dap' || p.lineside) continue;
      if (p.role === 'decktie' && ((p.s * 2.8) | 0) % 2) continue;
      if (inside(p)) {
        parts.push(p);
        if (p.mat === MAT.WOOD && p.role) inT.add(p);
      }
    }
    const boxes = W.solidsBoxes.filter((b) => K.proj(b.c)[0] < trTo && b.c[1] + b.hh > K.Y(K.T0) - trDown);
    if (inT.size > 20) traced = weather({ parts, solidsBoxes: boxes, site: W.site, frame: { lift, tone: 1 } });
  }
  for (const p of mem) {
    const q = station(p.s),
      c = p.c;
    const lat = (c[0] - q.o[0]) * q.R[0] + (c[2] - q.o[2]) * q.R[2],
      up = c[1] - q.o[1];
    const env = p.env;
    const hw = env ? env.hw(up) : 2;
    let inside = 0;
    if (env && up < -0.6)
      inside = sstep(hw + 0.6, hw - 1.4, Math.abs(lat)) * (env.truss ? 1 : lerp(1, 0.75, sstep(8, 30, -up)));
    else if (!env && up < -0.4 && Math.abs(lat) < 1.5) inside = 0.55 * sstep(1.5, 0.8, Math.abs(lat));
    if (p.inner) inside = Math.max(inside, 0.6);
    p.inside = inside;
    p.up = up;
    const F = [p.ay, p.az, [-p.ay[0], -p.ay[1], -p.ay[2]], [-p.az[0], -p.az[1], -p.az[2]]];
    p.enc = [0, 0, 0, 0];
    for (let f = 0; f < 4; f++) {
      const n = F[f],
        outw = (n[0] * q.R[0] + n[2] * q.R[2]) * Math.sign(lat || 1);
      let e = inside;
      if (up < -0.4) e = clamp(inside + (outw < -0.5 ? 0.4 : 0) - (outw > 0.5 ? 0.6 : 0));
      p.enc[f] = e;
    }
    let q4 = 0;
    for (let f = 0; f < 4; f++) q4 += Math.round(clamp(p.enc[f] * cage) * 31) << (f * 5);
    const tie = p.role === 'decktie' || p.role === 'floor',
      run = RUN.has(p.role);
    const back = env && D.backTone !== 1 ? lerp(D.backTone ?? 0.55, 1, sstep(-hw * 0.6, hw * 0.7, lat * sunSide)) : 1;
    const drift = 0.88 + 0.24 * noise1(p.s * 0.045 + p.up * 0.06 + 5);
    const gain = back * drift * lerp(1, p.tone || 1, 0.7) * (env?.tone || 1) * (env?.tower ? (D.towerTone ?? 1) : 1);
    const silv = (D.silver ?? -0.15) + 0.6 * ((p.silver || 0) + (env?.silver || 0));
    const spread = D.spread ?? 0.2;
    const heavy = HEAVY.has(p.role) || p.role === 'raker' || p.role === 'strain' || p.role === 'thrust';
    //
    const youngK = (D.young ?? 0.3) * (heavy ? 0 : 1),
      cap = heavy ? 1.2 : 1.35;
    if (traced && inT.has(p) && p.face) {
      p.traced = 1;
      hist[p.year] = (hist[p.year] || 0) + 1;
      if (!tie) {
        //
        const base = p.shade / lift;
        p.shade = Math.min(
          3.6,
          lift * Math.min(cap, Math.pow(base, (run ? spread * 1.5 : heavy ? spread * 0.7 : spread) / 0.5)) * gain,
        );
        p.young *= youngK;
        p.patina = clamp(lerp(p.patina, D.patina ?? 0.55, D.even ?? 0.55) + silv, 0.01, 1);
      }
      p.splash = -Math.max(1, q4);
      if (p.shape === SHAPE.TIE && !tie) p.cheap = 1;
      continue;
    }
    const gi = clamp(Math.round((lat + 20) / 4), 0, 10);
    p.gnd = q.g[gi];
    const yLow = Math.min(p.o[1], p.o[1] + p.ax[1] * p.L);
    p.hag = Math.max(0, yLow - p.gnd);
    p.depth = Math.max(0, -up);
    const open = 1 - 0.55 * inside;
    const gorge = 1 - 0.4 * sstep(6, 50, -up);
    p.face = new Float32Array(4);
    let sk = 0,
      su = 0;
    for (let f = 0; f < 4; f++) {
      const n = F[f],
        e = p.enc[f];
      const sky = (n[1] < -0.5 ? 0.4 : 0.62 + 0.15 * n[1]) * (1 - 0.6 * e) * (env ? 1 : up > 0.3 ? 1.35 : 0.95);
      const sun =
        (n[1] < -0.5 ? 0 : clamp(0.26 + 0.6 * (n[0] * sx + n[2] * sz) + Math.max(0, n[1]) * 0.7)) * (1 - 0.6 * e);
      p.face[f] = clamp((0.3 * sky + 1.15 * sun) * (n[1] < -0.5 ? 0.25 : 1)) * gorge;
      sk += sky / 4;
      su += sun / 4;
    }
    p.sky = sk;
    p.sun = su;
    p.splash = -Math.max(1, q4);
    const near = clamp(1 - p.hag / 2.5);
    p.damp = clamp(0.3 * (1.25 - su) * (0.6 + 0.4 * open) + 0.5 * near + (TRAP[p.role] || 0) * 0.7, 0, 1.3);
    p.wet = clamp(p.damp * 0.8);
    const H = rng(Math.floor(p.seed * 16777216) * 31 + 51077);
    let year = p.renew || (H() < (MINOR.has(p.role) ? 0.55 : 0.3) ? H.pick(YEARS) : BUILT);
    year = p.camp === 2 ? 1907 : p.camp === 1 ? 1902 : year > 1904 && H() < 0.6 ? 1902 : year;
    const damp = clamp(0.35 + 0.3 * sstep(10, 18, p.depth) + H.s(0.15)),
      lot = H();
    const op = clamp(0.35 + 0.7 * p.sky + (H.r(0.5, 0.9) - 0.7) * 0.5, 0.3, 1);
    const wj = H.s(0.15),
      wp = H.r(0.4, 1.2);
    p.year = year;
    p.years = NOW - year + 0.4;
    hist[year] = (hist[year] || 0) + 1;
    p.decay = ((NOW - year) * (0.4 + 0.6 * damp)) / (LIFE[p.role] || 20);
    if (tie) p.creo = year >= 1900 ? 1 : 0.35;
    else if (p.role === 'sill' && year >= 1905) p.creo = 0.6;
    p.age = 1 - Math.exp(-p.years / 5);
    p.wear = clamp(0.2 + p.years / 22 + wj);
    p.warp = clamp(p.years / 15) * wp;
    p.rot = clamp(p.decay * sstep(0.2, 0.8, damp));
    p.soot = clamp(Math.max(p.soot, 0.95 * Math.exp(-p.depth / 6) * 0.8)) * clamp(0.25 + p.years / 6);
    const pace = 0.25 + 2.2 * lot * lot;
    p.patina = clamp(
      1 -
        Math.exp((-p.years * pace * (0.45 + 0.75 * op)) / 9) -
        (HEAVY.has(p.role) ? 0.22 : 0) -
        0.25 * sstep(0.5, 1, damp) +
        0.05,
      0.01,
      1,
    );
    if (p.onto) p.patina = clamp(p.patina * 0.5, 0.01, 1);
    if (tie) continue;
    p.soot *= 0.55;
    p.young = (p.renew ? 1 : clamp((year - 1904) / 3.5)) * (run ? 0.4 : 1) * youngK;
    const Q = rng(Math.floor(p.seed * 1e7) + 3),
      u = Q(),
      z = (u + Q() + Q() - 1.5) * 2;
    const fs = D.farSpread ?? spread * 0.8;
    const f2 = heavy ? fs * 0.7 : fs;
    let sh = clamp(0.98 * Math.exp((run ? 0.15 : f2) * z + (run ? 0 : f2 * 0.5 * sstep(0.85, 1, u))), 0.7, cap);
    if (p.role === 'counter' || p.role === 'lateral' || p.role === 'swayframe') sh *= 0.82;
    p.shade = Math.min(3.6, sh * lift * gain);
    p.patina = clamp(
      lerp(
        p.patina + 0.15 * z + (p.role === 'diagonal' ? 0.1 : p.role === 'counter' ? -0.15 : 0),
        D.patina ?? 0.55,
        D.even ?? 0.55,
      ) + silv,
      0.01,
      1,
    );
    if (p.shape === SHAPE.TIE) p.cheap = 1;
  }
  //
  const TH = traced ? traced.h : 0;
  let ax = 0,
    ay = TH;
  const strips = [],
    shared = new Map();
  const alloc = (n) => {
    if (ax + n + 2 > ATLAS_W) {
      ax = 0;
      ay += FS * 4;
    }
    const uv = [ax + 1, ay, n, FS];
    ax += n + 2;
    return uv;
  };
  let area = 0;
  const own = [];
  for (const p of mem) {
    if (p.traced || p.role === 'decktie' || p.L < 0.7) continue;
    if (p.up > -(D.ownDepth ?? 24)) {
      const n = clamp(Math.ceil(p.L / 0.3), 6, 40);
      own.push([p, n]);
      area += (n + 2) * 16;
    }
  }
  const shrink = Math.min(1, (ATLAS_W * 1200) / Math.max(1, area));
  for (const [p, n0] of own) {
    p.uv = alloc(Math.max(4, Math.floor(n0 * shrink)));
    strips.push(p);
  }
  for (const p of mem) {
    if (p.traced || p.uv || p.role === 'decktie' || p.L < 0.7) continue;
    const key = [
      p.role,
      Math.round(p.inside * 2),
      p.ax[1] > 0.3 ? 1 : p.ax[1] < -0.3 ? 2 : 0,
      Math.round(p.face[0] * 4),
      Math.round(p.face[1] * 4),
      Math.round(p.face[2] * 4),
      Math.round(p.face[3] * 4),
      p.hag < 3 ? 1 : 0,
      Math.floor(p.seed * 3),
    ].join();
    let uv = shared.get(key);
    if (!uv) {
      uv = alloc(12);
      shared.set(key, uv);
      strips.push(p);
    }
    p.uv = uv;
  }
  const AH = ay + FS * 4,
    atlas = new Uint8Array(ATLAS_W * AH * 4);
  if (traced) atlas.set(traced.atlas, 0);
  const ao0 = D.ao ?? 0.85,
    gr0 = D.grime ?? 1.6;
  for (const p of strips) {
    const [u0, v0, n] = p.uv,
      L = p.L,
      stainK = clamp(0.15 + p.years / 10);
    const F = [p.ay, p.az, [-p.ay[0], -p.ay[1], -p.ay[2]], [-p.az[0], -p.az[1], -p.az[2]]];
    const upright = Math.abs(p.ax[1]) > 0.3,
      topAtEnd = p.ax[1] > 0;
    const sd = p.seed * 97;
    const joints = [0, L];
    if ((p.role === 'sway' || p.role === 'girt' || p.role === 'sash' || p.role === 'sill') && L > 3) {
      const m = Math.round(L / 3);
      for (let i = 1; i < m; i++) joints.push((L * i) / m);
    }
    if (RUN.has(p.role) && L > 4) {
      const m = Math.round(L / 4.5);
      for (let i = 1; i < m; i++) joints.push((L * i) / m);
    }
    if (p.role === 'brace' && L > 4) joints.push(L / 2);
    const gk = (0.5 + hash1(Math.floor(p.seed * 1e5))) * gr0;
    const packed = p.inner && p.cl === 5;
    for (let f = 0; f < 4; f++) {
      const nf = F[f],
        ac = f & 1 ? p.ay : p.az,
        e = p.enc[f];
      const vert = Math.abs(nf[1]) < 0.7;
      const base = ao0 - 0.2 * e - (packed ? 0.15 : 0);
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) / n) * L;
        let dj = 9,
          below = 9;
        for (const j of joints) {
          const d = Math.abs(t - j);
          if (d < dj) dj = d;
          const b = topAtEnd ? j - t : t - j;
          if (b >= 0 && b < below) below = b;
        }
        const nz = noise1(t * 1.3 + sd + f * 7.1);
        const con = (1 - sstep(0.1, 0.8, dj)) * (dj === t || dj === L - t ? 0.75 : 0.5);
        let g = 0;
        if (vert)
          g = upright
            ? (Math.exp(-below / (1.0 + 1.6 * stainK)) * 1.1 + 0.12) * gk * (0.4 + nz)
            : (con * 1.1 + 0.15 + 0.45 * sstep(0.35, 0.85, nz)) * gk;
        const hag = p.hag + (p.ax[1] > 0 ? t : L - t) * Math.abs(p.ax[1]);
        g += 0.6 * clamp(1 - hag / 1.8);
        if (p.foot && upright) g = Math.max(g, 0.6 * p.foot * (1 - sstep(0, 0.5 + 0.5 * p.foot, t)));
        const dose = p.face[f] * (1 - 0.6 * con) * (0.8 + 0.4 * nz);
        const ao = base * (1 - 0.8 * con);
        for (let j = 0; j < FS; j++) {
          const o = ((v0 + f * FS + j) * ATLAS_W + u0 + i) * 4;
          let gg = g;
          if (vert && !upright && Math.abs(ac[1]) > 0.5) {
            const fromTop = ac[1] > 0 ? (FS - 1 - j) / FS : j / FS;
            gg += 0.6 * gk * (1 - fromTop) * sstep(0.45, 0.8, nz);
          }
          atlas[o] = 255 * clamp(dose);
          atlas[o + 1] = 255 * clamp(gg * (0.3 + 0.7 * stainK));
          atlas[o + 2] = 0;
          atlas[o + 3] = 255 * clamp(ao);
        }
      }
      if (
        !p.bolts &&
        vert &&
        f === 0 &&
        (p.role === 'brace' || p.role === 'girt' || p.role === 'strut' || p.role === 'sway')
      )
        for (const j of joints) {
          const i0 = clamp(Math.floor((clamp(j, 0.4, L - 0.4) / L) * n), 0, n - 1),
            dirn = topAtEnd ? -1 : 1;
          for (let k = 0; k < (upright ? 3 : 1); k++) {
            const i = i0 + k * dirn;
            if (i < 0 || i >= n) break;
            for (let jj = 1; jj < 3; jj++)
              atlas[((v0 + f * FS + jj) * ATLAS_W + u0 + i) * 4 + 2] = 170 * (1 - k / 3) * stainK;
          }
        }
      if (p.bolts)
        for (const b of p.bolts) {
          const facing = b[3] * (f === 0 ? 1 : f === 2 ? -1 : 0) + b[4] * (f === 1 ? 1 : f === 3 ? -1 : 0);
          if (facing < 0.5) continue;
          const i0 = clamp(Math.floor((b[0] / L) * n), 0, n - 1),
            dirn = topAtEnd ? -1 : 1;
          for (let k = 0; k < (upright ? 4 : 1); k++) {
            const i = i0 + k * dirn;
            if (i < 0 || i >= n) break;
            for (let j = 1; j < 3; j++) {
              const o = ((v0 + f * FS + j) * ATLAS_W + u0 + i) * 4 + 2;
              atlas[o] = Math.max(atlas[o], 200 * (1 - k / 4) * (0.45 + 0.55 * stainK));
            }
          }
        }
    }
    for (let r = 0; r < FS * 4; r++) {
      const o = ((v0 + r) * ATLAS_W + u0) * 4;
      atlas.copyWithin(o - 4, o, o + 4);
      atlas.copyWithin(o + n * 4, o + n * 4 - 4, o + n * 4);
    }
  }
  for (const p of W.parts) {
    if (p.of) {
      const o = p.of;
      for (const k of [
        'age',
        'wear',
        'seed',
        'creo',
        'soot',
        'wet',
        'face',
        'sky',
        'rot',
        'gnd',
        'warp',
        'renew',
        'patina',
        'young',
        'shade',
        'splash',
      ])
        if (o[k] !== undefined) p[k] = o[k];
      p.warp = 0;
      if (o.still) p.still = 1;
      if (p.shape === SHAPE.TIE && p.shade) p.cheap = 1;
    }
    if (p.host) p.age = p.host.age;
  }
  for (const p of W.parts) if (p.env) p.env = null;
  return {
    atlas,
    h: AH,
    stats: {
      members: mem.length,
      years: hist,
      ms: Math.round(performance.now() - t0),
      strips: strips.length,
      atlasH: AH,
      traced: traced ? traced.stats.members : 0,
      traceMs: traced ? traced.stats.ms : 0,
    },
    mem,
  };
}
