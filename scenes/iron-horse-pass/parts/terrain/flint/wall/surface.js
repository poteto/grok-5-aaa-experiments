import { PAL } from '../kit.js';
import { SUN } from './frame.js';
import { clamp, sat, mix, sstep, rng, hash, vnoise, fbm, blur, pl } from './util.js';
import { fracture, fineNet } from './fracture.js';
import { JOINTS } from './geology.js';
export const SETS = [
  [JOINTS.a.sets[0][0], 1.0],
  [JOINTS.a.sets[1][0], 0.5],
  [JOINTS.a.sets[2][0], 0.4],
];
const LEAN = Math.tan(SETS[0][0] - 1.5708);
export function generate(F, site, opts = {}) {
  const { G, C } = F,
    { w, h, n, cell } = G,
    inv = 1 / cell,
    D0 = F.D;
  const f32 = () => new Float32Array(n);
  const uMin = G.u0,
    uMax = G.u0 + (w - 1) * cell;
  const K = (u, y) => clamp(Math.round((y - G.y0) * inv), 0, h - 1) * w + clamp(Math.round((u - G.u0) * inv), 0, w - 1);
  const top = F.top || ((u) => site.rim(u)),
    bot = F.bot || (() => -92);
  const TOP = new Float32Array(w),
    BOT = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    TOP[i] = top(G.U(i));
    BOT[i] = bot(G.U(i));
  }
  const vis = (u, r = 12) => u > uMin - r && u < uMax + r;
  const t0 = performance.now(),
    ms = {};
  let tl = t0;
  const lap = (k) => {
    const t = performance.now();
    ms[k] = Math.round(t - tl);
    tl = t;
  };
  const cs = 0.5,
    cw = Math.ceil((w * cell) / cs) + 1,
    ch = Math.ceil((h * cell) / cs) + 1,
    cn = cw * ch;
  const FL = F.fall,
    cF = new Float32Array(cn),
    cH = new Float32Array(cn);
  const cD = new Float32Array(cn),
    cE = new Float32Array(cn),
    cS = new Float32Array(cn),
    cT = new Float32Array(cn),
    cDen = new Float32Array(cn),
    cCalm = new Float32Array(cn);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      const u = uMin + i * cs;
      cD[j * cw + i] = D0[K(u, clamp(G.y0 + j * cs, bot(u), top(u)))];
    }
  const cB = blur(cD, cw, ch, 6, 2),
    cB1 = blur(cD, cw, ch, 2, 1);
  const brokenAt = (u, y) => {
    let b = 0;
    for (const z of C.broken) {
      const dx = (u - z[0]) / z[2],
        dy = (y - z[1]) / z[3],
        q = dx * dx + dy * dy;
      if (q < 2.5) b = Math.max(b, z[4] * (1 - sstep(0.3, 1.6, q + 0.5 * vnoise(u / 6, y / 6))));
    }
    return b;
  };
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      const q = j * cw + i,
        u = uMin + i * cs,
        y = G.y0 + j * cs,
        k = K(u, y),
        m = F.masses[F.id[k]];
      const l = cB1[j * cw + Math.max(0, i - 3)],
        r = cB1[j * cw + Math.min(cw - 1, i + 3)],
        b = cB1[Math.max(0, j - 3) * cw + i],
        t = cB1[Math.min(ch - 1, j + 3) * cw + i];
      const gx = (r - l) / 3,
        gy = (t - b) / 3,
        il = 1 / Math.sqrt(gx * gx + gy * gy + 1),
        nl = (-gx * SUN[0] - gy * SUN[1] + SUN[2]) * il;
      cE[q] = Math.abs(cD[q] - cB[q]);
      cS[q] = 1 - sstep(0.05, 0.3, nl);
      cT[q] = sstep(0.45, 0.8, -gy * il);
      const bz = brokenAt(u, y),
        slab = m.slab || 0,
        nz = fbm(u / 12 + 3, y / 18, 2);
      cCalm[q] = slab * (1 - sstep(0.2, 0.7, bz)) * (1 - 0.6 * cS[q]) * (1 - cT[q]) * (1 - 0.6 * sstep(0.05, 0.4, nz));
      cDen[q] =
        sat(
          (0.5 - 0.45 * m.calm) * (1 - slab) +
            slab * (0.2 + 0.4 * sstep(0.05, 0.4, nz)) +
            1.0 * bz +
            (0.25 - 0.2 * slab) * sstep(0.6, 2.2, cE[q]) +
            0.12 * cS[q] +
            0.15 * cT[q] +
            0.15 * (1 - slab) * sstep(6, 1, top(u) - y) +
            (0.8 - 0.5 * slab) * nz +
            (F.cutM ? 0.6 * F.cutM[k] : 0),
        ) *
        (1 - 0.4 * F.cleft[k]);
      if (FL) {
        const fv = FL.at(u, y);
        cH[q] = FL.halo(u, y);
        if (fv > 0) {
          cF[q] = 1;
          cDen[q] = 0.3 + 0.35 * sat(nz + 0.1);
          cCalm[q] = 0.6;
        }
      }
    }
  const cEs = blur(cE, cw, ch, 5, 2),
    cDenS = blur(cDen, cw, ch, 4, 1),
    cCalmS = blur(cCalm, cw, ch, 3, 1);
  const cAt = (A, u, y) =>
    A[clamp(Math.round((y - G.y0) / cs), 0, ch - 1) * cw + clamp(Math.round((u - uMin) / cs), 0, cw - 1)];
  lap('read');
  const seams = C.seams || [],
    nr = seams.length + 1,
    lists = Array.from({ length: nr }, () => new Int32Array(n)),
    cnt = new Int32Array(nr);
  for (let j = 0; j < h; j++) {
    const y = G.Y(j),
      sb = seams.map((s) => pl(s, y));
    for (let i = 0; i < w; i++) {
      const u = uMin + i * cell;
      if (y > TOP[i] + 4 || y < BOT[i] - 3) continue;
      let r = 0;
      while (r < sb.length && u > sb[r]) r++;
      lists[r][cnt[r]++] = j * w + i;
    }
  }
  const S = opts.scale || 5,
    hero = opts.hero ? 1 : 0;
  const Fr = fracture({
    w,
    h,
    t: cell,
    scale: S,
    seed: 11,
    sets: SETS,
    amp: 0.028,
    cap: 3,
    tilt: 0.034,
    tiltY: 0.7,
    min: hero ? 0.16 : 0.19,
    max: 2.2,
    steepFirst: 4.5,
    crossK: 0.9,
    crossMax: 2.0,
    longMax: 3.2,
    quietTo: 4,
    keep: 0.2,
    keepR: 8,
    scatter: 0.12,
    drift: 0.03,
    elong: 0.9,
    wob: 0.025,
    jag: 0.8,
    open: 0.2,
    openK: 0.6,
    part: 0.8,
    tone: 0.05,
    young: 0.35,
    iron: 0,
    ironP: 0.0,
    halo: 0.06,
    chips: 0.5,
    wav: 0.6,
    wavOct: 2,
    wear: 0.6,
    dens: (x, y) => cAt(cDenS, x + uMin, y + G.y0),
    groups: hero ? [10, 5, 2.8, 1.4] : [14, 7, 4, 2.2],
    roots: lists.map((L, r) => ({
      L: L.subarray(0, cnt[r]),
      seed: 101 + r * 17 + (opts.seed || 0),
      age: 0.78,
      sets: SETS.map(([a, wt], i) => [
        a + (i ? (r % 2 ? 0.08 : -0.05) : (((r * 7) % 5) - 2) * 0.03),
        wt * (i ? 0.7 + 0.6 * hash(r, i, 3) : 1),
      ]),
    })),
  });
  const { hgt: R, age, tone, iron, crack, jd, cid } = Fr,
    [g0, g1, g2, g3] = Fr.grp,
    NG = Fr.ngroups;
  const Ff = fineNet(w, h, cell, 23 + (opts.seed || 0), {
    sets: SETS,
    min: hero ? 0.45 : Math.max(0.55, cell * 4),
    max: hero ? 2.2 : 2.6,
    amp: 0.07,
    tile: Math.round(14 / cell),
    dens: (x, y) => sat(0.4 + 0.6 * cAt(cDenS, x + uMin, y + G.y0) + 0.6 * vnoise(x / 6, y / 8 + 40)),
    skip: (i, j) => {
      const y = G.y0 + j * cell;
      return y > TOP[i] + 4 || y < BOT[i] - 3;
    },
  });
  lap('fracture');
  const gU = new Float32Array(NG),
    gY = new Float32Array(NG),
    gN = new Float32Array(NG),
    gE = new Float32Array(NG),
    gS = new Float32Array(NG),
    gT = new Float32Array(NG),
    gC = new Float32Array(NG),
    gK = new Int32Array(NG);
  for (let j = 0; j < h; j += 2)
    for (let i = 0; i < w; i += 2) {
      const k = j * w + i,
        u = uMin + i * cell,
        y = G.y0 + j * cell;
      if (y > TOP[i] + 6 || y < BOT[i] - 4) continue;
      const q = clamp(Math.round((j * cell) / cs), 0, ch - 1) * cw + clamp(Math.round((i * cell) / cs), 0, cw - 1);
      for (let l = 0; l < 4; l++) {
        const g = Fr.grp[l][k];
        gU[g] += u;
        gY[g] += y;
        gN[g]++;
        gE[g] = Math.max(gE[g], cEs[q]);
        gS[g] += cS[q];
        gT[g] += cT[q];
        gC[g] += F.cw[k];
      }
    }
  for (let g = 0; g < NG; g++) {
    const c = gN[g] || 1;
    gU[g] /= c;
    gY[g] /= c;
    gS[g] /= c;
    gT[g] /= c;
    gC[g] /= c;
    gK[g] = K(gU[g], gY[g]);
  }
  const gFall = new Float32Array(NG),
    gHang = new Float32Array(NG);
  const gDu = new Float32Array(NG),
    gDy = new Float32Array(NG),
    gOff = new Float32Array(NG),
    gRoof = new Float32Array(NG),
    gAge = new Float32Array(NG).fill(9),
    gTan = new Float32Array(NG),
    gCoat = new Float32Array(NG),
    gTx = new Float32Array(NG),
    gTy = new Float32Array(NG);
  const inZone = (Z, g, jit) => {
    const dx = (gU[g] + LEAN * (gY[g] - Z[1]) - Z[0]) / Z[2],
      dy = (gY[g] - Z[1]) / Z[3];
    return Math.max(Math.abs(dx), Math.abs(dy)) * 0.6 + Math.hypot(dx, dy) * 0.4 + jit;
  };
  for (let g = 0; g < NG; g++) {
    if (!gN[g]) continue;
    const r = rng(g * 7 + 3),
      u = gU[g],
      y = gY[g];
    const lvl = Fr.glevel[g];
    gCoat[g] = r.g();
    if (FL && (lvl === 2 || lvl === 3)) {
      const fv = FL.at(u, y);
      if (fv > 0) {
        gFall[g] = fv;
        gAge[g] = FL.age + r.r(0, 0.08);
      } else if (fv < 0) gHang[g] = 1;
    }
    if (lvl >= 1) {
      const calm = cAt(cCalmS, u, y),
        cluster = sstep(0.05, 0.4, vnoise(u / 9 + 17, y / 13));
      const pick = lvl === 1 ? 0.3 : lvl === 2 ? 0.3 : 0.12,
        mag = lvl === 1 ? 1.2 : lvl === 2 ? 0.9 : 0.5;
      const e =
        (hero ? 0.25 : 1) * sstep(0.6, 2.0, gE[g]) * cluster * (1 - 0.7 * calm) * (1 - 0.5 * F.cleft[gK[g]]) * 0.9;
      if (e > 0.05 && r() < pick) {
        const big = mag * (0.4 + 0.9 * r() * r());
        gDu[g] = r.r(-2.2, 2.2) * e * big;
        gDy[g] = r.r(-1.4, 1.4) * e * big;
        gOff[g] = (r() < 0.75 ? -r.r(0.4, 1.1) : r.r(0.2, 0.5)) * e * big;
      }
      if (lvl === 2 && gT[g] > 0.3) gOff[g] += r.r(-0.6, 0.6) * gT[g] * (hero ? 0.3 : 1);
      const sh = gS[g] * mag;
      if (lvl >= 2 && sh > 0.2 && r() < (hero ? 0.5 : 0.35)) {
        gTx[g] = r.r(hero ? -0.2 : 0.05, 0.25) * sh;
        gTy[g] = r.r(-0.25, 0.05) * sh;
      }
    }
    if (lvl === 1 || lvl === 2) {
      for (const Z of C.scars) {
        const q = inZone(Z, g, r.g() * 0.35);
        if (q < (lvl === 1 ? 0.75 : 1.05) && (lvl === 1 || r() < 0.8)) {
          gAge[g] = Math.min(gAge[g], Z[5] + r.r(0, 0.12));
          gOff[g] -= Z[4] * (lvl === 1 ? 0.3 : 0.3);
        }
      }
    }
    if (lvl === 1 || lvl === 2)
      for (const Z of C.tan || []) {
        const q = inZone(Z, g, r.g() * 0.4);
        if (q < 1) gTan[g] = Math.max(gTan[g], Z[4] * r.r(0.6, 1.1) * (lvl === 1 ? 1 : 0.8));
      }
    if (F.roof && (lvl === 2 || lvl === 3 || lvl === 1)) {
      const c = F.roof(u + r.g() * 2.5, y + r.g() * 3);
      if (c > 0.15) gRoof[g] = c * (lvl === 1 ? r.r(0.5, 1.2) : r.r(0.2, 1.3));
    }
  }
  const fresh = f32();
  const D = f32(),
    roof = f32(),
    scar = f32(),
    tan = f32(),
    coatG = f32(),
    shadeA = f32();
  const fine = Ff.val,
    fine2 = Ff.val2,
    calmA = f32();
  for (let j = 0; j < h; j++) {
    const y = G.Y(j),
      cj = clamp(Math.round((j * cell) / cs), 0, ch - 1) * cw;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        u = uMin + i * cell;
      if (y > TOP[i] + 5 || y < BOT[i] - 3.5) {
        D[k] = D0[k];
        continue;
      }
      const a = g0[k],
        b = g1[k],
        c = g2[k],
        d = g3[k],
        q = cj + clamp(Math.round((i * cell) / cs), 0, cw - 1),
        m = F.masses[F.id[k]],
        cwt = F.cw[k];
      const du = gDu[b] + gDu[c] + gDu[d],
        dy = gDy[b] + gDy[c] + gDy[d],
        calm = cCalmS[q],
        den = cDenS[q];
      let base = D0[k];
      if (du || dy) {
        const ii = clamp(Math.round(i + du * inv), 0, w - 1),
          jj = clamp(Math.round(clamp(y + dy, BOT[ii], TOP[ii]) * inv - G.y0 * inv), 0, h - 1);
        base = clamp(D0[jj * w + ii], base - 3.5, base + 2.5);
      }
      let fd = 0;
      if (FL) {
        const f2 = gFall[c],
          f3 = gFall[d];
        if (cF[q] > 0 || f2 > 0 || f3 > 0 || gHang[c]) {
          if ((f3 > 0 && (f2 > 0 || hash(d, 4) < 0.6)) || (f2 > 0 && !gHang[d] && hash(d, 3) < 0.5)) {
            const fv = FL.at(u, y);
            fd = (fv > 0 ? fv : f3 || f2) + 0.12 * gCoat[c];
            fresh[k] = sat(
              (FL.top - y < FL.ht * 0.7 ? 1 : 1 - (FL.top - y - FL.ht * 0.7) / (FL.ht * 0.3) + 0.3 * gCoat[d]) *
                (0.7 + 0.45 * hash(c, 17)),
            );
            base = D0[k];
          } else if (gHang[c]) base = D0[k] + 1.2;
        }
      }
      const rf = gRoof[b] > 0 ? gRoof[b] * (0.75 + 0.25 * Math.min(1, gRoof[c])) : gRoof[c] * 0.35;
      roof[k] = Math.max(0, rf) * (1 - cwt);
      const ag = Math.min(gAge[b], gAge[c]);
      let A = clamp(age[k] + (m.age - 0.72) * 0.6, 0.3, 1);
      if (ag < 2) {
        A = Math.min(A, ag + 0.08 + (age[k] - 0.75) * 0.5);
        scar[k] = 1;
      }
      if (roof[k] > 0.2) A -= 0.14;
      if (fresh[k] > 0) {
        A = mix(A, Math.max(0.12, gAge[c] < 2 ? gAge[c] + 0.1 : 0.3) + (age[k] - 0.75) * 0.3, fresh[k]);
        scar[k] = 1;
      }
      age[k] = A;
      tone[k] += m.tone || 0;
      tan[k] = Math.max(gTan[b], gTan[c]) * (0.75 + 0.5 * hash(cid[k], 5)) * (1 - 0.6 * fresh[k]);
      coatG[k] = 0.5 * gCoat[a] + 0.6 * gCoat[b] + 0.45 * gCoat[c] + 0.25 * gCoat[d];
      shadeA[k] = cS[q];
      calmA[k] = calm;
      let rel = 1.2 * Math.tanh(R[k] / 1.2) * (0.95 + 0.7 * den) * (1 - 0.05 * calm) * (1 + 0.4 * cS[q]);
      if (scar[k]) rel *= fresh[k] > 0 ? 0.7 : 0.7;
      if (hero) rel *= 0.55;
      if (!fresh[k])
        rel +=
          clamp(gTx[c] * (u - gU[c]) + gTy[c] * (y - gY[c]), -0.9, 0.9) +
          clamp(gTx[d] * (u - gU[d]) + gTy[d] * (y - gY[d]), -0.5, 0.5);
      rel += clamp(Ff.hgt[k], -0.12, 0.12) * (1.0 + 0.6 * den + 0.8 * cS[q]);
      let off = (gOff[b] + gOff[c] + gOff[d]) * (1 - 0.3 * cwt);
      const bn = F.bench ? F.bench[k] : 0;
      rel *= (1 - 0.35 * bn * (F.cutM && F.cutM[k] > 0.2 ? 0 : 1)) * (1 - 0.25 * F.cleft[k]);
      off *= 1 - 0.5 * bn;
      if (F.cutM) rel *= 1 + 0.5 * F.cutM[k];
      const lip = sstep(0, 2, TOP[i] - y);
      let dd = mix(D0[k], base, lip) + rel * (0.6 + 0.4 * lip) + off * lip * (1 - fresh[k]) - roof[k] - fd;
      if (cwt > 0) {
        const lm = Math.min(1.45, F.lim[k * 2] + 0.15);
        dd = mix(dd, clamp(dd, F.T[k] - lm, F.T[k] + lm), cwt);
      }
      D[k] = dd;
    }
  }
  if (opts.shape) opts.shape(D);
  lap('compose');
  const flow = f32(),
    Ds = blur(D, w, h, Math.max(1, 0.8 * inv), 1),
    Dm = blur(D, w, h, Math.max(1, 2 * inv), 1),
    Df = blur(D, w, h, Math.max(1, 0.4 * inv), 1);
  const trace = (r, u, y, str, len, wid) => {
    const sd = r() * 100;
    if (!vis(u, 8)) return;
    let fi = (u - uMin) * inv,
      j = Math.min(h - 2, Math.round((y - G.y0) * inv)),
      air = -1e9;
    const L = len * inv,
      fi0 = fi;
    for (let run = 0; j > 0 && run < L; j--, run++) {
      const i = clamp(Math.round(fi), 4, w - 5),
        k = j * w + i,
        s = run / L,
        rm = run * cell;
      fi -= clamp((Ds[k + 3] - Ds[k - 3]) * 0.12, -0.12, 0.12);
      fi += (fi0 - fi) * 0.004;
      const d = Ds[k];
      if (d < air - 4) {
        air -= cell * 1.2;
        continue;
      }
      air = Math.max(d, air - cell * 2);
      const wd = wid * (0.8 + 0.5 * s) * (1 - 0.6 * sstep(0.55, 1, s)) * (0.85 + 0.3 * vnoise(rm * 0.3, sd)),
        rc = Math.ceil(wd * 1.8 * inv),
        ic = Math.round(fi);
      const a = str * (1 - sstep(0.6, 1, s)) * sstep(0, 0.8, rm + 0.2) * (0.85 + 0.25 * vnoise(rm * 0.12, sd + 9));
      for (let e = -rc; e <= rc; e++) {
        const ii = ic + e;
        if (ii < 0 || ii >= w) continue;
        const kk = j * w + ii,
          uu = uMin + ii * cell,
          yy = G.y0 + j * cell;
        const jog = (hash(g2[kk], 91) - 0.5) * 0.5 * Math.min(1.5, wid);
        const x =
          Math.abs((ii - fi) * cell + jog) / wd -
          0.35 * vnoise(uu / 0.5 + sd, yy / 3) -
          0.2 * vnoise(uu / 0.25, yy / 0.8 + sd);
        const v = a * sstep(1.1, 0.72, x);
        if (v > flow[kk]) flow[kk] = v;
      }
    }
  };
  C.seeps.forEach(([u, y, str, len, spr = 1.8], i) => {
    const r = rng(900 + i),
      y0 = y === null ? top(u) + 0.5 : y;
    trace(r, u, y0, str * 1.5, len * 1.2, r.r(1.6, 2.3) * str);
    const m = 7 + ((r() * 6) | 0);
    for (let c = 0; c < m; c++) {
      const o = r.g() * spr * 1.6;
      trace(
        r,
        u + o,
        y0 - r.r(0, 1.5),
        str * r.r(0.8, 1.2),
        len * r.r(0.35, 1.1) * (1 - Math.min(0.5, Math.abs(o) / (spr * 5))),
        r.r(0.2, 0.55),
      );
    }
  });
  const seepF = f32();
  {
    const r = rng(606),
      o2 = Math.round(1.5 * inv) * w;
    for (let i = 0; i < 900; i++) {
      const u = r.r(-120, 115),
        y = r.r(-95, -6),
        q = rng((r() * 1e7) | 0);
      if (!vis(u, 0)) continue;
      const k = K(u, y);
      if (k < o2 || k >= n - o2) continue;
      const lip = Ds[k - o2] - Ds[k + o2] > 1.2;
      if (!lip && !(crack[k] > 0.3 && q() < 0.5)) continue;
      const len = q.r(2, 9) * inv,
        wd = q.r(0.12, 0.35) * inv,
        st = q.r(0.3, 0.7),
        i0 = k % w,
        j0 = (k / w) | 0;
      for (let s = 0; s < len && j0 - s > 0; s++)
        for (let e = -Math.ceil(wd); e <= wd; e++) {
          const ii = i0 + e;
          if (ii < 0 || ii >= w) continue;
          const kk = (j0 - s) * w + ii,
            v = st * (1 - s / len) * sstep(wd + 0.5, wd - 0.5, Math.abs(e));
          if (v > seepF[kk]) seepF[kk] = v;
        }
    }
  }
  lap('water');
  const alb = new Float32Array(n * 3),
    rough = f32(),
    wet = f32(),
    aux = new Float32Array(n * 4);
  const o1 = Math.max(1, Math.round(1.5 * inv)),
    FRESH = [0.285, 0.285, 0.283];
  const cCoat = new Float32Array(cn),
    cLich = new Float32Array(cn),
    cVeg = new Float32Array(cn),
    cWarm = new Float32Array(cn),
    cDrape = new Float32Array(cn),
    cBand = new Float32Array(cn);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      const u = uMin + i * cs,
        y = G.y0 + j * cs,
        q = j * cw + i;
      cCoat[q] = fbm(u / 7 + 11, y / 10, 3);
      cWarm[q] = fbm(u / 14 + 90, y / 20, 2);
      cBand[q] = fbm(u / 5 + 120, y / 30, 2);
      cDrape[q] = fbm((u + y * 0.5) / 16 + 50, (y - u * 0.4) / 7, 2);
      cLich[q] = fbm(u / 10 + 70, y / 12, 2);
      let gr = 0;
      for (const g of C.groves || []) {
        const dx = (u - g[0]) / (g[2] * 1.1),
          dy = (y - g[1]) / 4,
          e = 1 - dx * dx - dy * dy;
        if (e > gr) gr = e;
      }
      cVeg[q] = fbm(u / 6 + 30, y / 6, 2) + gr * 0.7;
    }
  const cBil = (A, i, j) => {
    const fi = Math.min(cw - 1.001, (i * cell) / cs),
      fj = Math.min(ch - 1.001, (j * cell) / cs),
      a = fi | 0,
      b = fj | 0,
      x = fi - a,
      y = fj - b,
      q = b * cw + a;
    return (A[q] * (1 - x) + A[q + 1] * x) * (1 - y) + (A[q + cw] * (1 - x) + A[q + cw + 1] * x) * y;
  };
  let mean = 0,
    mc = 0;
  const b0 = (g) => g;
  for (let j = 0; j < h; j++) {
    const y = G.Y(j);
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        u = uMin + i * cell,
        below = TOP[i] - y;
      if (below < -3 || y < BOT[i] - 3) {
        alb[k * 3] = alb[k * 3 + 1] = alb[k * 3 + 2] = 0.15;
        rough[k] = 0.9;
        continue;
      }
      const kl = i >= o1 ? k - o1 : k,
        kr = i < w - o1 ? k + o1 : k,
        kb = j >= o1 ? k - o1 * w : k,
        kt = j < h - o1 ? k + o1 * w : k;
      const gy = (Dm[kt] - Dm[kb]) / 3,
        gx = (Dm[kr] - Dm[kl]) / 3,
        il = 1 / Math.sqrt(gx * gx + gy * gy + 1),
        up = -gy * il;
      const q0 = clamp(Math.round((j * cell) / cs), 0, ch - 1) * cw + clamp(Math.round((i * cell) / cs), 0, cw - 1);
      const A = sat(age[k]),
        sc = scar[k],
        sh = shadeA[k],
        f1 = fine[k] - 0.5,
        f2 = fine2[k] - 0.5;
      const mid = vnoise(u / 2.2 + 7, y / 3) * 0.6 + vnoise(u / 1.1, y / 1.3 + 4) * 0.4;
      const gs = hero ? 0.5 : 1,
        grain =
          vnoise(u / (0.32 * gs) + 3, y / (0.36 * gs)) * 0.7 +
          vnoise(u / (0.7 * gs), y / (0.8 * gs) + 9) * 0.5 +
          (hash(i, j, 2) - 0.5) * (hero ? 0.9 : 0.7);
      const g0v =
        1 +
        tone[k] * 0.8 +
        (0.13 * f1 + 0.05 * f2) * (0.8 + 0.4 * A + 0.5 * sh) +
        0.21 * grain * (0.7 + A * 0.5) +
        0.05 * mid;
      let r = FRESH[0] * g0v,
        g = FRESH[1] * g0v,
        b = FRESH[2] * g0v;
      const rind = sstep(0.2, 0.6, A);
      const fe = sat(tan[k] * (0.85 + 0.5 * f1 + 0.3 * mid)) * (0.5 + 0.5 * rind);
      r *= mix(1, 1.02, fe);
      g *= mix(1, 0.86, fe);
      b *= mix(1, 0.68, fe);
      const fe2 = sat(iron[k] * (0.6 + 0.6 * mid)) * rind * 0.6;
      r *= mix(1, 0.92, fe2);
      g *= mix(1, 0.78, fe2);
      b *= mix(1, 0.64, fe2);
      const base = mix(0.86, 0.66, sstep(0.3, 0.9, A));
      const cf =
        cBil(cCoat, i, j) * 1.8 +
        coatG[k] * 0.45 +
        0.22 * f1 +
        0.08 * f2 +
        0.45 * mid +
        0.25 * grain +
        0.2 * vnoise(u / 0.6, y / 2.5 + 8) +
        (A - 0.75) * 1.5 -
        0.5 * fe +
        0.9 * cH[q0];
      const coat = sstep(-0.03, 0.15, cf) * (0.75 + 0.25 * sstep(0.1, 0.6, cf));
      const cm = base * mix(1.12, 0.62, coat) * (1 - 0.22 * cH[q0]);
      const wm = clamp(cBil(cWarm, i, j) * 2.2 + gCoat[b0(g1[k])] * 0.5 + (F.masses[F.id[k]].warm - 0.4), -1, 1);
      r *= 1 + 0.045 * wm;
      b *= 1 - 0.07 * wm;
      r *= cm * mix(1, 0.97, coat);
      g *= cm;
      b *= cm * mix(1, 1.05, coat);
      const sf = seepF[k] * rind * (1 - 0.7 * sc);
      const sfm = 1 - 0.3 * sf;
      r *= sfm;
      g *= sfm;
      b *= sfm;
      let fl = flow[k];
      if (fl > 0) {
        const fing = vnoise(u / 0.35 + 50, y / 5) * 0.5 + vnoise(u / 0.9, y / 8 + 20) * 0.5;
        fl =
          sat(sstep(0.2, 0.55, fl + 0.25 * fing + 0.15 * f2) * (0.75 + 0.3 * fl) * (0.85 + 0.3 * fing)) *
          mix(1, fresh[k] > 0 ? 0.55 : 0.4, sc);
      }
      const sm = mix(1, 0.36, fl);
      r *= sm;
      g *= sm;
      b *= sm * mix(1, 0.98, fl);
      const band = sstep(0.05, 0.3, cBil(cBand, i, j) + 0.15 * coatG[k]);
      const drift = sat((A - 0.4) * 3) * (1 - fl) * sat(0.3 + 1.1 * cBil(cLich, i, j) + 0.55 * band + 0.15 * sh);
      let la = 0;
      if (drift > 0.05) {
        const m1 = vnoise(u / 0.45 + 20, y / 0.55) + 0.6 * vnoise(u / 1.3, y / 1.7 + 30) + 0.4 * grain + 0.5 * f2;
        const dk = sstep(0.8 - drift * 0.8, 0.9 - drift * 0.8, m1) * drift;
        const pl2 = sstep(0.75 - drift * 0.6, 0.85 - drift * 0.6, -m1 + 0.3 * mid) * drift;
        const dk2 = dk * (0.55 + 0.2 * band);
        r = mix(r, PAL.lichenDark[0], dk2);
        g = mix(g, PAL.lichenDark[1], dk2);
        b = mix(b, PAL.lichenDark[2], dk2);
        r = mix(r, 0.24, pl2 * 0.5);
        g = mix(g, 0.25, pl2 * 0.5);
        b = mix(b, 0.2, pl2 * 0.5);
        la = Math.max(dk, pl2);
      }
      const fr = fresh[k];
      if (fr > 0) {
        const v =
            (1 + 0.16 * grain + 0.22 * f1 + 0.1 * mid + 0.1 * coatG[k] + 0.1 * vnoise(u / 0.8, y / 6)) *
            0.235 *
            mix(1, 0.55, fl),
          t = fr * 0.85,
          oc = sstep(0.1, 0.5, cBil(cWarm, i, j) + 0.3 * mid) * 0.6;
        r = mix(r, v * 1.02, t);
        g = mix(g, v * (1 - 0.1 * oc), t);
        b = mix(b, v * (0.97 - 0.22 * oc), t);
      }
      const e1 = D[k] - Df[k],
        e2 = D[k] - Dm[k];
      const ed = 1 + 0.12 * sstep(0.03, 0.2, e1) - 0.15 * sstep(0.03, 0.25, -e1);
      const cr = Math.max(crack[k] * (1 - 0.1 * calmA[k]), Ff.crack[k] * 0.75) * (1 - 0.2 * fr);
      const crm = ed * (1 - 0.48 * cr);
      r *= crm;
      g *= crm;
      b *= crm;
      let tf = 0;
      const cmk = F.cutM ? F.cutM[k] : 0;
      if (cmk > 0.2) {
        const gm = cBil(cVeg, i, j) * 1.5 + coatG[k] * 0.3 + 0.25 * mid + 0.3 * grain;
        tf = cmk * sstep(0.5, 0.65, up + 0.15 * gm) * sstep(0.0, 0.12, gm + 0.35 * sstep(4, 0, below));
      } else if (below > 3) {
        const gm = cBil(cVeg, i, j) + coatG[k] * 0.25 + (F.masses[F.id[k]].turf ? 0.15 : -0.2);
        if (F.bench && F.bench[k] > 0.3) tf = sstep(0.45, 0.6, up) * sstep(-0.08, 0.0, gm + 0.1 * f1);
        const dr = cBil(cDrape, i, j);
        if (dr > 0.25) {
          const hold =
            dr * 1.6 -
            0.6 +
            0.5 * sstep(0.1, 0.5, up) +
            0.25 * cr +
            0.3 * sstep(0.02, 0.2, -e1) +
            0.35 * mid +
            0.3 * grain +
            0.3 * f1 -
            0.3 * calmA[k];
          tf = Math.max(tf, sstep(0.3, 0.45, hold));
        }
      }
      tf *= 1 - sat(fr * 2);
      if (hero) tf = 0;
      else if (u > 56) tf *= sstep(62, 56, u);
      alb[k * 3] = r;
      alb[k * 3 + 1] = g;
      alb[k * 3 + 2] = b;
      rough[k] = mix(0.8, 0.92, rind);
      aux[k * 4] = 1 - A;
      aux[k * 4 + 1] = hero ? sstep(0.6, 0.38, il) : sstep(0.75, 0.45, il);
      aux[k * 4 + 2] = hero ? 0.6 : 0.5 * sstep(50, 62, u);
      aux[k * 4 + 3] = tf;
      if (fr < 0.3) {
        mean += g;
        mc++;
      }
    }
  }
  const gain = clamp((opts.mean || 0.165) / (mean / Math.max(1, mc)), 0.75, 1.7);
  for (let k = 0; k < n * 3; k++) alb[k] *= gain;
  lap('colour');
  return { G, D, alb, rough, wet, aux, gain, ms, cells: Fr.cells, calm: calmA, falls: C.falls };
}
