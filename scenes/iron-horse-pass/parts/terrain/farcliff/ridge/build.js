import { clamp, sat, mix, sstep, blur, coarseField } from '../../range/rutil.js';
import { wrapChart } from './chart.js';
import { tiles, tb } from './tiles.js';
import { sculptHero } from './hero.js';
import { bake } from './bake.js';
import { buildSlope } from './slope.js';
import { GEO } from './geology.js';
const F32 = (n) => new Float32Array(n);
const e8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export const LOOK = {
  rake: 0.75,
  diff: 1.5,
  lift: 0.25,
  reach: 60,
  gain: 1.0,
  con: 1.0,
  tone: 0.14,
  coat: 1.0,
  fresh: 0.06,
  streak: 0.58,
  line: 0.25,
  alb: 1.0,
  cav: 0.7,
  turf: 1.0,
  dev: 0.15,
  geo: 0.8,
  tal: 1.1,
  rel: 0.12,
  nstr: 1,
  grain: 0.05,
  broad: 0.2,
  wash: 0.11,
  drape: 0.12,
  rim: 1,
  apron: 0,
  iron: 1,
  acon: 1.15,
  lift2: 0.55,
  sharp: 0.5,
  swid: 1.3,
  sheets: 3.5,
  block: 5.5,
  blocks: 1,
  bgain: 1,
  hchips: 15,
  hfine: 70,
  hflake: 60,
  shl: 0.95,
  hmacro: 1.9,
  hexag: 1.8,
  hfloor: 0.45,
  hmed: 2,
  hcl: 0.6,
  hgap: 9,
  hrel: 0.85,
  brec: 0.4,
  toeL: 0.15,
  toeH: 0.4,
  farE: 0.15,
  sage: 0.02,
};
export function buildChart(S, data, sunDir, P = LOOK, keep = false) {
  if (S.slope) return buildSlope(S, data, sunDir, P, keep);
  const C = wrapChart(S, data),
    { nu, nv, NN, cell, cu, cv, cs, cc, CN, K } = C;
  const sc = S.scale || 1,
    Q = S.hero;
  const G = sculptHero(C, sunDir, P),
    { D, tone, warm, age, dmg, gap, R, nA, nB, each, kAt } = G;
  const rr = (a, b) => a + (b - a) * R();
  const T = tiles();
  const screeC = C.up(K.scree),
    rockC = C.up(K.rock),
    nyC = C.up(K.ny),
    stripC = C.up(K.strip);
  const fl = F32(CN).fill(1),
    Dsm = C.cblur(C.D, cc);
  for (let r = cv - 1; r > 0; r--)
    for (let c = 1; c < cu - 1; c++) {
      const k = r * cu + c,
        b = k - cu;
      let lo = b;
      if (Dsm[b - 1] < Dsm[lo] - 0.2) lo = b - 1;
      if (Dsm[b + 1] < Dsm[lo] - 0.2) lo = b + 1;
      fl[lo] += fl[k] * 0.7;
      fl[b] += fl[k] * 0.3;
    }
  for (let k = 0; k < CN; k++) fl[k] = sat(Math.log(fl[k]) / 3.5 - 0.25);
  const flowC = C.up(C.cblur(fl, cc));
  const tal = F32(NN),
    TD = F32(NN),
    tfr = F32(NN),
    tdn = F32(NN),
    rill = F32(NN),
    srcT = new Uint8Array(NN),
    fans = [];
  const cone = (u, v, len, spread, hgt, fr = 0, w0 = 2, big = 0, irr = 1) => {
    const ph = R() * 200,
      dr = rr(-0.08, 0.08);
    fans.push({ u, v, len, spread, big, fr });
    const ext = len * (spread * 1.5 + 0.1) + w0 + 10;
    each(u - ext, v - len * 1.2, u + ext, v + 5, (k, U, V) => {
      const dy = v - V;
      if (dy < 0) return;
      const x = U - u - dr * dy - 5 * sc * nA(ph, V, 80),
        hw = (w0 + dy * spread * (0.8 + (0.4 * dy) / len)) * (1 + 0.18 * nA(U * 0.3 + ph + (x > 0 ? 100 : 0), V, 45));
      const r = Math.abs(x) / hw;
      if (r > 1.5) return;
      const along = dy / len,
        an = (U - u - dr * dy) / (dy + 30 * sc);
      const rl = tb(T.s2, an * 260 + ph, (dy / sc) * 0.5) * 0.8 + tb(T.s, an * 140 + ph, (dy / sc) * 0.8) * 0.4,
        lobe = tb(T.a, an * 260 + ph, 30);
      const m =
        sstep(1.1, 0.85, r + irr * (0.15 * nA(U + ph, V, 30) + 0.1 * rl) + (irr - 1) * 0.25 * nB(U + ph, V, 14)) *
        (1 - sstep(0.75, 1.0, along + 0.25 * r * r + 0.1 * lobe + 0.05 * rl)) *
        sstep(0, 0.05, along);
      if (m > tal[k]) {
        tal[k] = m;
        tfr[k] = fr;
        tdn[k] = along;
        rill[k] = irr > 2 ? rl * 0.5 : rl;
      }
      const d =
        hgt *
        Math.max(0, 1 - r * r * 0.7) *
        Math.min(1, (irr > 1 ? 0.1 : 0.2) + along * (irr > 1 ? 2 : 3)) *
        (1 - sstep(0.5, 1.05, along));
      if (d > TD[k]) TD[k] = d;
    });
  };
  const chute = (u, v0, v1, w, fr) => {
    const ph = R() * 200;
    each(u - w * 3 - 10, v1, u + w * 3 + 10, v0, (k, U, V) => {
      const t = (v0 - V) / Math.max(1, v0 - v1),
        x = (U - u - 3 * sc * nA(ph, V, 60)) / (w * mix(1.4, 0.7, t));
      const rl = tb(T.s, (U / sc) * 1.5 + ph, (V / sc) * 1.5),
        m = sstep(1.2, 0.3, Math.abs(x) + 0.5 * rl) * mix(0.4, 1, t);
      if (m > tal[k]) {
        tal[k] = m;
        tfr[k] = fr;
        tdn[k] = 0.1;
        rill[k] = rl;
      }
    });
  };
  for (const c of G.cuts)
    if ((c.kind === 'gully' || c.kind === 'cleft') && c.talus !== 0 && !S.band) {
      const f0 = G.footAt(c.u),
        h = G.topAt(c.u) - f0;
      if (h < 40) continue;
      const o = c.talus || {};
      const v = o.v ?? f0 + h * (o.q ?? (c.kind === 'gully' ? rr(0.18, 0.3) : rr(0.12, 0.2)));
      cone(
        G.cutAt(c, v),
        v,
        o.len ?? rr(100, 140) * sc,
        o.sp ?? rr(0.4, 0.55),
        o.h ?? rr(6, 9),
        o.fr ?? 0.25,
        o.w0 ?? 3 * sc,
        o.big ?? 2,
      );
    }
  for (const s of G.scars) {
    const o = s.talus || (S.band ? { len: 60 * sc, sp: 0.45, h: 3 } : {}),
      f0 = G.footAt(s.u);
    const v = o.v != null ? o.v : o.q != null ? G.vq(s.u, o.q) : Math.min(s.v + 8, f0 + 45 * sc);
    if (s.v > v + 12) chute(s.u, s.v + 6, v - 10, s.w * 0.3, 0.6);
    cone(
      s.u,
      v,
      o.len ?? rr(100, 140) * sc,
      o.sp ?? rr(0.5, 0.65),
      o.h ?? rr(7, 10),
      o.fr ?? 0.5,
      o.w0 ?? s.w * 0.25,
      5,
      o.irr ?? 1.6,
    );
  }
  for (const c of G.cors)
    if (c.talus) {
      const o = c.talus,
        v = G.vq(c.u, o.q ?? 0.2);
      cone(
        c.u + (c.lean ?? G.lean) * (v - G.vq(c.u, c.q0)),
        v,
        o.len ?? 110,
        o.sp ?? 0.45,
        o.h ?? 6,
        o.fr ?? 0.3,
        3,
        2,
      );
    }
  if (!S.band && P.apron > 0)
    for (let i = 0; i < nu; i++) {
      const u = i * cell,
        f0 = G.footAt(u),
        h = G.topAt(u) - f0;
      if (h < 60) continue;
      const top = f0 + h * P.apron * (0.02 + 0.12 * nA(u + 300, 10, 90) + 0.04 * nB(u, 5, 25));
      if (top < f0 - 20) continue;
      for (let j = Math.max(0, ((f0 - 60) / cell) | 0); j < Math.min(nv, top / cell); j++) {
        const k = j * nu + i,
          v = j * cell,
          rl = tb(T.s, (u / sc) * 1.2, (v / sc) * 1.5);
        const m = sstep(0, 10, top - v + 6 * rl) * sstep(f0 - 60, f0 - 30, v) * sstep(0.35, 0.5, nyC[k]) * 0.9;
        if (m > tal[k]) {
          tal[k] = m;
          tfr[k] = 0;
          tdn[k] = 0.6;
          rill[k] = rl;
        }
      }
    }
  const alC = C.up(C.cblur(K.al, 8)),
    Mb = C.up(C.cblur(C.down(G.M0), 12));
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = j * nu + i,
        u = i * cell,
        v = j * cell;
      const s0 = sstep(0.3, 0.65, screeC[k] - rockC[k] * 0.5 + 0.1 * nA(u, v, 30));
      if (s0 > tal[k]) {
        tal[k] = s0;
        tdn[k] = 0.5;
        rill[k] = tb(T.s, (u / sc) * 1.2, (v / sc) * 1.5);
        srcT[k] = 1;
      }
      tal[k] *= (1 - stripC[k]) * sstep(0.4, 0.65, alC[k]);
      if (tal[k] > 0) {
        const gr = tb(T.c, u * 0.8, v * 0.8),
          ch = tdn[k] <= 0.1 && TD[k] <= 0.5;
        const bury = ch ? tal[k] * 0.4 : tal[k];
        D[k] = mix(D[k], Mb[k] + TD[k] + (0.25 * rill[k] + 0.08 * gr) * sc, bury);
        gap[k] *= 1 - bury;
        G.line[k] *= 1 - bury;
        tone[k] = mix(tone[k], 0.5 * rill[k] + 0.4 * gr + 0.3 * nA(u + 50, v, 40), tal[k]);
      }
    }
  const own = F32(NN);
  for (let k = 0; k < NN; k++) own[k] = srcT[k] ? 0 : tal[k];
  const block = (u, v, r, tn) => {
    const k0 = kAt(u, v),
      an = R() * 3.14,
      ca = Math.cos(an),
      sa = Math.sin(an),
      asp = rr(0.6, 1),
      h = r * rr(0.15, 0.28),
      d0 = D[k0];
    each(u - r * 1.5, v - r * 1.5, u + r * 1.5, v + r * 1.5, (k, U, V) => {
      const x = ((U - u) * ca + (V - v) * sa) / r,
        y = (-(U - u) * sa + (V - v) * ca) / (r * asp);
      const q = Math.max(Math.abs(x), Math.abs(y), (Math.abs(x) + Math.abs(y)) * 0.75);
      if (q > 1) return;
      const d = d0 + h * (1 - q * q * 0.6) + 0.4 * h * x;
      if (d > D[k]) {
        D[k] = d;
        tone[k] = tn;
      }
    });
  };
  let talA = 0;
  for (let k = 0; k < NN; k += 7) talA += tal[k];
  talA *= 7 * cell * cell;
  const nb = Math.min(4000, talA / (200 * sc * sc));
  for (let n = 0, tries = 0; n < nb && tries < nb * 20; tries++) {
    const u = R() * nu * cell,
      v = R() * nv * cell,
      k0 = kAt(u, v);
    if (tal[k0] < 0.5 || R() > 0.25 + tdn[k0] + 0.3 * rill[k0]) continue;
    n++;
    block(u, v, Math.max(cell * 1.2, (0.7 + 2.4 * R() ** 3 * (0.3 + tdn[k0])) * sc), rr(-1, 1));
  }
  for (const f of fans)
    for (let n = 0; n < f.big; n++) {
      const t = 0.45 + (0.4 * (n + R())) / f.big,
        dy = t * f.len;
      block(f.u + rr(-0.6, 0.6) * dy * f.spread, f.v - dy, (1.8 + 1.5 * t) * sc, rr(-0.5, 1));
    }
  const wc = F32(CN),
    gc = F32(CN),
    edgeM = S.edge || 30;
  for (let r = 0; r < cv; r++)
    for (let c = 0; c < cu; c++) {
      const k = r * cu + c,
        t = tal[Math.min(nv - 1, r * cs) * nu + Math.min(nu - 1, c * cs)];
      wc[k] =
        Math.max(sat((K.rock[k] + K.scree[k]) * 1.3), sstep(0.8, 0.6, K.ny[k]) * (S.steepRock ?? 0.8), t) * K.seen[k];
    }
  const wb = C.cblur(wc, 10),
    alB = C.cblur(K.al, 16);
  for (let r = 0; r < cv; r++)
    for (let c = 0; c < cu; c++) {
      const k = r * cu + c,
        e = Math.min(c, r, cu - 1 - c, cv - 1 - r) * cc;
      const lim = sstep(cc, edgeM, e) * K.seen[k] * C.hit[k] * (S.band ? sstep(0.35, 0.6, alB[k]) : 1);
      wc[k] = sstep(0.08, 0.4, wb[k]) * lim;
      gc[k] = lim;
    }
  const wgt = C.up(wc),
    lim = C.up(gc);
  const dev = C.up(C.cblur(C.dev, 10));
  const geoC = C.cblur(C.down(S.hero ? G.M0 : D), cc * 2),
    gw = C.cblur(wc, 16);
  for (let k = 0; k < CN; k++) geoC[k] = 9.5 * Math.tanh((geoC[k] * P.geo) / 9.5) * sstep(0.2, 0.9, gw[k]) * gc[k];
  const H = F32(NN),
    Mc = F32(NN);
  for (let k = 0; k < NN; k++) {
    H[k] = D[k] + dev[k] * P.dev;
    Mc[k] = mix(G.M0[k], TD[k], tal[k] * 0.8);
  }
  const nc = C.cblur(wc, S.reach ?? (S.hand ? 60 : 40));
  if (S.hand) {
    const nyB = C.cblur(K.ny, 12);
    for (let r = 0; r < cv; r++)
      for (let c = 0; c < cu; c++) {
        const k = r * cu + c,
          above = r * cc - G.topAt(c * cc);
        nc[k] *= 1 - sstep(45, 90, above) * sstep(0.55, 0.7, nyB[k]);
      }
  }
  const near = C.up(nc);
  for (let k = 0; k < NN; k++) near[k] = sstep(0.0, 0.12, near[k]) * lim[k];
  const B = bake(
    C,
    H,
    Mc,
    { sunDir },
    S.hero ? { ...P, macro: P.hmacro, exag: P.hexag, floor: P.hfloor, toe: 1 } : P,
    near,
  );
  const topC = F32(nu);
  for (let i = 0; i < nu; i++) topC[i] = G.topAt(i * cell);
  const ribC = C.up(C.cblur(C.down(G.M0), 10));
  const ribAt = F32(nu);
  for (let i = 0; i < nu; i++) ribAt[i] = clamp((G.M0[kAt(i * cell, topC[i] - 25 * sc)] - 2) / 6, -1.2, 1.2);
  const ribS = blur(ribAt, nu, 1, Math.max(1, Math.round(6 / cell)), 2);
  const gulAt = F32(nu);
  for (const c of G.cuts)
    if (c.kind === 'gully' || c.kind === 'cleft') {
      const uc = G.cutAt(c, G.topAt(c.u)),
        w = (c.kind === 'gully' ? c.width * 1.6 : 10) * (c.spill ?? 1);
      for (let i = 0; i < nu; i++) gulAt[i] = Math.max(gulAt[i], sat(1 - Math.abs(i * cell - uc) / w));
    }
  const jag = F32(nu);
  {
    let x = 0,
      y = 0;
    while (x < nu) {
      const l = Math.max(2, ((4 + 30 * R() ** 1.8) * sc) / cell),
        y1 = clamp(y * 0.5 + rr(-1, 1) * 12, -18, 18);
      for (let q = 0; q < l && x + q < nu; q++) jag[(x + q) | 0] = y + ((y1 - y) * q) / l;
      x = Math.floor(x + l);
      y = y1 + (R() < 0.5 ? rr(-10, 10) : 0);
    }
  }
  const rimC = F32(cu).fill(-1);
  for (let c = 0; c < cu; c++) {
    const t = G.topAt(c * cc);
    for (let r = Math.min(cv - 1, ((t + 20) / cc) | 0); r > (t - 120) / cc && r > 0; r--) {
      const k = r * cu + c;
      if (K.ny[k] < 0.62 && K.rock[k] > 0.5) {
        rimC[c] = r * cc;
        break;
      }
    }
    if (rimC[c] < 0) rimC[c] = t;
  }
  const rimB = blur(rimC, cu, 1, 3, 2),
    rimAt2 = F32(nu);
  const RK = Q.rim || [];
  const rimK = (u) => {
    if (!RK.length) return 0;
    if (u <= RK[0][0]) return RK[0][1];
    for (let i = 1; i < RK.length; i++)
      if (u <= RK[i][0])
        return mix(RK[i - 1][1], RK[i][1], (u - RK[i - 1][0]) / Math.max(0.1, RK[i][0] - RK[i - 1][0]));
    return RK[RK.length - 1][1];
  };
  for (let i = 0; i < nu; i++) {
    const f = Math.min(cu - 1.001, i / cs),
      c = f | 0;
    rimAt2[i] = mix(rimB[c], rimB[c + 1], f - c);
  }
  const rimO = F32(nu);
  for (let i = 0; i < nu; i++)
    rimO[i] = (rimK(i * cell) + jag[i] * (Q.jag ?? 0.6) + 8 * ribS[i] - 25 * gulAt[i]) * P.rim;
  const strk = F32(NN),
    iron = F32(NN);
  const streak = (u, v, len, w, s, out = strk) => {
    const ph = R() * 200,
      drift = rr(-0.04, 0.04);
    let x = u;
    const j1 = Math.min(nv - 1, (v / cell) | 0),
      j0 = Math.max(0, ((v - len) / cell) | 0);
    for (let j = j1; j >= j0; j--) {
      const t = (j1 - j) / Math.max(1, j1 - j0),
        V = j * cell;
      x += drift * cell + 0.12 * cell * nB(ph, V, 30);
      const kc = kAt(x, V);
      if (kc > 2 && kc < NN - 2) x -= clamp((H[kc + 2] - H[kc - 2]) / (4 * cell), -1, 1) * 0.12 * cell;
      const hw = Math.max(Math.max(cell, 0.6) * 0.8, w * (1.1 - 0.6 * t) * (1 + 0.3 * nB(ph + 50, V, 15)));
      const a = s * (1 - t * t * t) * sstep(0, 0.05, t + 0.01) * sat(0.8 + 0.4 * nB(ph + 90, V, 25));
      for (let i = Math.max(0, Math.floor((x - hw * 1.7) / cell)); i <= Math.min(nu - 1, (x + hw * 1.7) / cell); i++) {
        const k = j * nu + i,
          q = Math.abs(i * cell - x) / hw;
        const c = a * sstep(1.3, 0.7, q);
        if (c > out[k]) out[k] = c;
      }
    }
  };
  const bundle = (u, v, len, w, s = 1, out = strk) => {
    w *= P.swid;
    streak(u, v, len * 0.8, w * 0.5, s * 0.35, out);
    streak(u + rr(-0.3, 0.3) * w, v, len, w * 0.25, s, out);
    const n = 6 + ((R() * 6) | 0);
    for (let q = 0; q < n; q++) {
      const o = (R() + R() - 1) * w * 1.8;
      streak(u + o, v - rr(0, 8) * sc, len * rr(0.3, 1), w * rr(0.1, 0.3), s * rr(0.5, 1), out);
    }
    if (out === strk)
      for (let q = 0; q < 14; q++) {
        const o = (R() + R() - 1) * w * 2.4;
        streak(u + o, v - rr(0, 12) * sc, len * rr(0.2, 0.9), rr(0.7, 1.3) * sc, s * rr(0.4, 0.9), out);
      }
  };
  const srcs = [];
  const rimAt = (u, v) => {
    if (!S.band) {
      const i = clamp((u / cell) | 0, 0, nu - 1);
      return rimAt2[i] + Math.min(rimO[i], 15) + 6;
    }
    let w = v + 20;
    while (w > v - 120 && (rockC[kAt(u, w)] < 0.6 || nyC[kAt(u, w)] > 0.6)) w -= 2;
    return w + 6;
  };
  for (const s of Q.streaks || []) {
    const v = s.v ?? G.vq(s.u, s.q ?? 1);
    srcs.push({ u: s.u, v: s.v == null && (s.q ?? 1) > 0.9 ? rimAt(s.u, v) : v, len: s.len, w: s.w, s: s.s ?? 1 });
  }
  const cand = [];
  for (const l of G.ledges)
    if (G.onRock(l.u, l.v - 10) > 0.5)
      cand.push({ u: l.u, v: l.v + 1, len: rr(50, 120) * sc, w: rr(5, 11) * sc, s: rr(0.6, 1), pr: R() + l.d * 0.1 });
  for (let u = 20; u < nu * cell - 20; u += 6) {
    const v = G.topAt(u);
    if (v < G.topAt(u - 18) && v <= G.topAt(u + 18) && G.onRock(u, v - 15) > 0.5)
      cand.push({
        u,
        v: rimAt(u, v),
        len: rr(60, 150) * sc,
        w: rr(6, 13) * sc,
        s: rr(0.7, 1),
        pr: R() + 0.5 + flowC[kAt(u, v + 10)],
      });
  }
  for (let u = 30; u < nu * cell - 30; u += rr(25, 60) * sc) {
    const v = G.topAt(u);
    if (G.onRock(u, v - 15) > 0.5)
      cand.push({ u, v: rimAt(u, v), len: rr(50, 130) * sc, w: rr(5, 11) * sc, s: rr(0.5, 0.9), pr: R() });
  }
  cand.sort((a, b) => b.pr - a.pr);
  const want = srcs.length + Math.round((Q.nstr ?? Math.max(3, G.rockA * 1.3)) * P.nstr);
  for (const c of cand) {
    if (srcs.length >= want) break;
    if (srcs.some((s) => Math.abs(s.u - c.u) < 24 * sc) || stripC[kAt(c.u, c.v - 20)] > 0.05) continue;
    srcs.push(c);
  }
  for (const s of srcs) bundle(s.u, s.v, s.len, s.w, s.s);
  for (const s of G.scars)
    for (let n = 0; n < 2; n++) {
      const y = n ? rr(0.4, 0.8) : 1.05,
        u = s.u + s.ln * y * s.h + rr(-0.3, 0.3) * s.w;
      for (let q = 0; q < 6; q++)
        streak(u + (R() + R() - 1) * 6, s.v + y * s.h - rr(0, 6), s.h * rr(0.25, 0.7), rr(0.8, 2.2), rr(0.3, 0.7));
    }
  let niron = 0,
    nseep = 0;
  for (const s of Q.iron || []) {
    niron++;
    bundle(s.u, s.v ?? G.vq(s.u, s.q), s.len, s.w, s.s ?? 1, iron);
  }
  for (const t of G.F.traces)
    if (t.kind !== 0 && t.len > 15 * sc) {
      const k = kAt(t.u, t.v - 5);
      if (stripC[k] > 0.05) continue;
      if (age[k] > 0.6 && R() < 0.3 * P.nstr) {
        nseep++;
        streak(t.u + rr(-0.3, 0.3) * t.len, t.v, rr(15, 45) * sc, rr(1, 2.2) * sc, rr(0.35, 0.7));
      } else if (age[k] > 0.3 && age[k] < 0.85 && R() < 0.2 * P.iron) {
        niron++;
        streak(t.u + rr(-0.3, 0.3) * t.len, t.v, rr(20, 60) * sc, rr(4, 9) * sc, rr(0.5, 1), iron);
      }
    }
  const strkB = blur(strk, nu, nv, 1, 1),
    ironB = blur(iron, nu, nv, Math.round(2 / cell), 1);
  for (let k = 0; k < NN; k++) strkB[k] = 0.5 * (strkB[k] + strk[k]);
  const A = new Uint8Array(NN * 4),
    Bm = new Uint8Array(NN * 4);
  const cavC = C.up(K.cav);
  let sumE = 0,
    sumA = 0,
    cntE = 0;
  const albA = F32(NN),
    covA = F32(NN),
    wetA = F32(NN),
    warmA = F32(NN);
  const midC = C.up(C.cblur(C.down(H), 20)),
    loc = blur(H, nu, nv, Math.max(1, Math.round((5 * sc) / cell)), 1);
  const lw = Math.max(1, Math.round((2.5 * sc) / cell));
  const sr = Math.max(1, Math.round((4 * sc) / cell));
  const age0 = F32(NN);
  for (let k = 0; k < NN; k++) age0[k] = G.scarM[k] ? 0.6 : age[k];
  const scarS = blur(G.scarM, nu, nv, Math.max(1, Math.round(1.5 / cell)), 1);
  const ageS = blur(age0, nu, nv, sr, 2),
    toneS = blur(tone, nu, nv, Math.max(1, sr >> 1), 1);
  const dmgS = blur(dmg, nu, nv, sr, 1);
  const b0c = C.cblur(
      Float32Array.from(K.rock, (v, k) => sat(v + K.scree[k])),
      18,
    ),
    b0 = C.up(b0c);
  const steepC = C.up(
    C.cblur(
      Float32Array.from(K.ny, (v) => sstep(0.78, 0.6, v)),
      12,
    ),
  );
  const wash = (u, v) =>
    tb(T.s2, (u / sc) * 0.7 + 90, (v / sc) * 0.9) * 0.7 + tb(T.s, (u / sc) * 0.5 + 20, (v / sc) * 1.2) * 0.5;
  const cf = (m, f) => coarseField(nu, nv, Math.max(1, Math.round(m / cell)), (i, j) => f(i * cell, j * cell));
  const brF = cf(8, (u, v) => nA(u + 700, v + 300, 110 * sc)),
    wmF = cf(8, (u, v) => nA(u + 100, v + 900, 90 * sc)),
    wsF = cf(2, wash),
    stF = cf(2, (u, v) => tb(T.s2, (u / sc) * 0.9 + 40, (v / sc) * 0.7));
  const dr1 = F32(nu),
    dr2 = F32(nu);
  for (let i = 0; i < nu; i++) {
    dr1[i] = 1 / ((60 + 50 * nA(i * cell, 400, 70)) * sc);
    dr2[i] = 0.5 * nA(i * cell, 900, 120);
  }
  const AG = F32(257);
  for (let i = 0; i <= 256; i++) AG[i] = mix(GEO.fresh, GEO.old, Math.pow(i / 256, 0.8)) / GEO.mean;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = j * nu + i;
      if (near[k] <= 0) continue;
      const u = i * cell,
        v = j * cell,
        sm = G.scarM[k];
      const ag = sm ? mix(age[k], ageS[k], 0.5 * (1 - scarS[k])) : mix(ageS[k], age[k], 0.3),
        old = sstep(0.2, 0.9, ag);
      const st = sat(strkB[k] * 1.3) * (1 - tal[k]) * sstep(0.9, 0.7, nyC[k]) * (1 - 0.5 * sm) * (1 - stripC[k]);
      const ir = sat(ironB[k]) * (1 - tal[k]) * (1 - stripC[k]) * (1 - 0.3 * sm);
      const rl = clamp((H[k] - loc[k]) / (2.5 * sc), -1.5, 1.5),
        rel = clamp((H[k] - midC[k]) / 6, -1.5, 1.5);
      const aged = AG[(sat(ag) * 256) | 0];
      const tn = tal[k] > 0.5 ? tone[k] : mix(toneS[k], tone[k], 0.35);
      const ws = wsF[k],
        br = brF[k];
      let a =
        (1 + (aged - 1) * P.coat) *
        (1 + P.fresh * sm * G.fresh[k]) *
        Math.max(0.5, 1 + P.tone * tn + P.rel * rl + 0.06 * rel);
      a *=
        1 +
        P.broad * br * (1 - 0.4 * sm) +
        P.wash * (sm ? 1.1 : old) * ws * (S.band ? 0.7 : 1) +
        P.grain * tb(T.b, (u / sc) * 1.3, (v / sc) * 1.3);
      const drape = S.band
        ? 0
        : sstep(0, 1, 1 - (topC[i] - v) * dr1[i]) * sstep(-0.3, 1, ws + dr2[i]) * old * (1 - stripC[k]) * (1 - sm);
      a *= 1 - P.streak * st - P.drape * drape * (1 - st);
      a *= 1 - 0.15 * ir;
      a *= 1 - P.line * G.line[k];
      a *= 1 - 0.3 * sat(cavC[k]) * (1 - 0.5 * sm);
      a *= 1 + 0.12 * sat(-cavC[k]);
      a *= 1 - 0.15 * gap[k];
      a = Math.max(0.3, a);
      if (tal[k] > 0)
        a = mix(
          a,
          ((P.tal * mix(GEO.scree, GEO.screeFresh, tfr[k])) / GEO.mean) * (1 + 0.18 * tone[k]) * (1.08 - 0.15 * tdn[k]),
          tal[k] * (tdn[k] <= 0.1 && TD[k] <= 0.5 ? 0.5 : 1),
        );
      albA[k] = a;
      const mid = sat(1 - Math.abs(ag - 0.55) * 3);
      warmA[k] =
        0.5 + 0.18 * mid + 0.1 * warm[k] + 0.1 * wmF[k] + 0.4 * ir - 0.12 * sstep(0.7, 1, ag) - 0.1 * st - 0.04 * sm;
      const ku = Math.min(nv - 1, j + lw) * nu + i,
        kd = Math.max(0, j - lw) * nu + i;
      const up = -(D[ku] - D[kd]) / (2 * lw * cell);
      const strip = stF[k];
      const base = Math.max(mix(sat(rockC[k] + screeC[k]), b0[k], S.band ? 0.4 : 0.7), steepC[k] * 0.75);
      const ek = 0.3 + 0.7 * sat(4 * base * (1 - base) * 1.5);
      let c =
        base +
        ek *
          (0.25 * rel +
            0.1 * rl +
            0.2 * G.brnd[k] +
            0.14 * strip -
            0.4 * flowC[k] +
            0.15 * sat(-cavC[k]) -
            0.2 * sat(cavC[k]));
      if (!S.band) {
        const dv0 = v - rimAt2[i],
          dv = dv0 / sc,
          band = dv > -110 && dv < 90 ? sstep(-110, -80, dv) * sstep(90, 60, dv) * (1 - sm) * (1 - stripC[k]) : 0;
        if (band > 0) {
          const ii = clamp(Math.round(i - (G.lean * 0.6 * clamp(dv0, -80, 60)) / cell), 0, nu - 1);
          const e = (rimO[ii] - dv0) / sc + 7 * G.brnd[k] + 5 * rel + 4 * rl + 5 * nB(u, v, 14) + 6 * strip;
          const r = 0.5 + e / 10;
          c = mix(c, dv < -30 ? Math.min(c + 0.2, r) : r, band * (Q.rimK ?? 0.9));
        }
      }
      const tread = up > 0.6 ? sstep(0.6, 1.1, up) * sstep(0.5, 1.0, G.brnd[k] * 0.5 + nA(u, v + 99, 70)) * old : 0;
      const tf = Math.max(
        G.ledge[k] > 0 ? G.ledge[k] * sstep(-0.6, 0.2, nA(u, v, 40) + 0.4 * G.brnd[k]) : 0,
        tread * 0.8,
        G.gul[k] * sstep(0.5, 0.68, nyC[k] + 0.1 * strip),
      );
      c -= P.turf * tf * 0.9 * (1 - sm);
      covA[k] = Math.max(
        c,
        tal[k] * 1.3 - (1 - tfr[k]) * 0.5 * sat(0.4 + 0.6 * strip + 0.5 * tdn[k] - 0.3) * (1.3 - tal[k] * 0.8),
      );
      wetA[k] = sat(
        0.4 +
          0.6 * flowC[k] +
          0.4 * tf -
          0.25 * rel +
          0.25 * strip +
          0.15 * G.brnd[k] +
          0.3 * gulAt[i] * (S.band ? 0 : 1) -
          0.1 * clamp(ribC[k] / 6, -1, 1),
      );
      if (wgt[k] > 0.8 && rockC[k] > 0.6 && tal[k] < 0.2) {
        sumE += B.E[k];
        sumA += a;
        cntE++;
      }
    }
  const mE = cntE ? sumE / cntE : 1,
    mA = cntE ? sumA / cntE : 1;
  const con = P.con * (S.con ?? (S.far ? 0.7 : 1));
  if (P.sharp > 0) {
    const r1 = Math.max(1, Math.round(0.8 / cell)),
      e1 = blur(B.E, nu, nv, r1, 1),
      a1 = blur(albA, nu, nv, r1, 1);
    for (let k = 0; k < NN; k++)
      if (near[k] > 0) {
        B.E[k] = Math.max(0, B.E[k] + P.sharp * clamp(B.E[k] - e1[k], -0.3, 0.3));
        albA[k] += P.sharp * clamp(albA[k] - a1[k], -0.25, 0.25);
      }
  }
  let shade = 0,
    freshA = 0;
  const slift = G.scars[0]?.lift || 0;
  const rb = Math.max(1, Math.round(4 / cell)),
    EB = blur(B.E, nu, nv, rb, 2),
    AB = blur(albA, nu, nv, rb, 2);
  const ease = (x, lo, hi) =>
    x < 1 ? 1 - (1 - x) / (1 + P.toeL * (1 - x) * lo) : 1 + (x - 1) / (1 + P.toeH * (x - 1) * hi);
  for (let k = 0; k < NN; k++) {
    const o = k * 4,
      w = near[k];
    if (w <= 0) {
      A[o] = 102;
      A[o + 1] = 170;
      A[o + 2] = 102;
      A[o + 3] = 128;
      Bm[o] = 128;
      continue;
    }
    const eb = Math.max(0, 1 + (EB[k] / mE - 1) * con);
    let e = Math.max(0, 1 + (B.E[k] / mE - 1) * con + ease(eb, 2.5, 3) - eb) * P.gain;
    if (scarS[k] > 0) e = mix(e, 1.2 + slift + 0.9 * clamp(e - 0.85, -0.5, 0.6), sat(P.lift2 + slift) * scarS[k]);
    if (tal[k] > 0) e = mix(e, 1.0 + 0.7 * (e - 1), 0.6 * tal[k]);
    if (wgt[k] > 0.8 && rockC[k] > 0.6 && tal[k] < 0.2) {
      if (B.E[k] / mE < 0.45) shade++;
      if (age[k] < 0.3) freshA++;
    }
    const ao = clamp(mix(1, B.ao[k] * 1.2, P.cav * con) * (1 + 0.7 * B.sky[k] * con) * (1 - 0.15 * gap[k]), 0.38, 1.5);
    A[o] = e8(e / 2.5);
    A[o + 1] = e8(ao / 1.5);
    const am = mix(mA, 1, tal[k]),
      ab = 1 + (AB[k] / am - 1) * P.acon;
    A[o + 2] = e8((Math.max(0.25, 1 + (albA[k] / am - 1) * P.acon + ease(ab, 2, 4) - ab) * P.alb) / 2.5);
    A[o + 3] = e8(mix(warmA[k], 0.6, tal[k]));
    Bm[o] = e8(covA[k]);
    Bm[o + 1] = e8(tal[k]);
    Bm[o + 2] = e8(w);
    Bm[o + 3] = e8(
      mix(
        wetA[k],
        mix(
          Math.max(sstep(0.12, 0.7, dmgS[k]), 0.35 * sstep(6 * sc, 0, G.edge[k]), 0.1 * G.brnd[k]) *
            (1 - 0.2 * G.scarM[k]),
          1,
          tal[k],
        ),
        sstep(0.4, 0.7, covA[k]),
      ),
    );
  }
  const covC = C.cblur(C.down(Float32Array.from(covA, sat)), cc),
    talC = C.down(own),
    clrC = F32(CN);
  for (let k = 0; k < CN; k++) {
    const u = (k % cu) * cc,
      v = ((k / cu) | 0) * cc;
    clrC[k] = Math.max(
      talC[k],
      v > G.footAt(u) - 10 && v < G.topAt(u) - 20 && K.ny[k] < 0.7 && K.forest[k] < 0.5 && covC[k] > 0.4 && wc[k] > 0.6
        ? 1
        : 0,
    );
  }
  const sh = G.F.share,
    tot = sh.reduce((a, b) => a + b, 0) || 1;
  const out = {
    A,
    Bm,
    geoC,
    covC,
    talC,
    clrC,
    wc,
    gc: C.down(near),
    key: B.key,
    mE,
    mA,
    shade: cntE ? shade / cntE : 0,
    count: {
      faces: G.F.leaves.length,
      joints: G.F.traces.length,
      chips: G.nchip,
      fine: G.nfine,
      flakes: G.ncarve,
      scars: G.scars.length,
      arches: G.arches.length,
      streaks: srcs.length,
      seeps: nseep,
      iron: niron,
      ledges: G.ledges.length,
      fans: fans.length,
      fresh: +(cntE ? freshA / cntE : 0).toFixed(3),
      mode: G.mode,
      share: G.geo.traces.map((t, i) => 'ABCD'[t.set] + Math.round((100 * sh[i]) / tot)).join(' '),
    },
  };
  if (keep) Object.assign(out, { C, G, B, H, tal, covA, strk, iron, fans, srcs });
  return out;
}
