import { hnoise } from './util.js';
import { NB } from './grid.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};

export const F_T = 0,
  F_DT = 1,
  F_SC = 2,
  F_VG = 3,
  F_VREF = 4,
  F_FW = 5,
  F_FA = 6,
  F_FB = 7,
  F_FH = 8,
  F_TRIM = 9,
  F_TRIMB = 10;

const W5 = [0.35, 0.5, 0.33, 0.29];
export function locate(X) {
  const { n, P, S, LC, SP, ST, SC, ns, ids, fr, aA, aB, aH, lob, lo, ph, wx, ws, wy, FW, cfg, floorAt, hasF } = X;
  const fc_ = cfg[25] + 0.2,
    H_ = cfg[37];
  const t = fr[0],
    sC = fr[2],
    vg = fr[3],
    fW = fr[5],
    fA = fr[6],
    fB = fr[7],
    fH = fr[8];
  const wq = X.wq || W5,
    w0 = wq[2],
    w1 = wq[3];
  const invA = cfg[0],
    bendA = cfg[1],
    bp1 = cfg[2] + t * wq[0],
    bp2 = cfg[3] - t * wq[1],
    dr = cfg[4],
    flowD = cfg[5],
    fI = cfg[6];
  const ouA = cfg[7],
    ouB = cfg[8],
    key = X.key;
  let ma0 = 0,
    mb0 = 0,
    mb1 = 0;
  if (X.centre)
    for (let i = 0; i < n; i++) {
      ma0 += (dr * 1.8 * Math.sin(t * w0 + ph[i * 4])) / n;
      mb0 += (dr * Math.sin(t * w1 + ph[i * 4 + 1])) / n;
      const an = aA[i] * invA;
      mb1 += (bendA * (Math.sin(an * 2.6 + bp1) + 0.4 * Math.sin(an * 5.1 + bp2))) / n;
    }
  const adv = X.wq ? 0 : vg * 0.3 * fr[11],
    lim = ns - 1.001,
    dwK = cfg[42],
    dwA = cfg[43],
    dwP = cfg[42] * cfg[44] * fr[11];
  for (let i = 0; i < n; i++) {
    const px = P[i * 3],
      py = P[i * 3 + 1],
      pz = P[i * 3 + 2];
    let s = S[i];
    let x = s * ids;
    x = x < 0 ? 0 : x > lim ? lim : x;
    let k = x | 0,
      u = x - k,
      a = k * 3;
    let tx = ST[a] + (ST[a + 3] - ST[a]) * u,
      tz = ST[a + 2] + (ST[a + 5] - ST[a + 2]) * u;
    let gx = SP[a] + (SP[a + 3] - SP[a]) * u,
      gz = SP[a + 2] + (SP[a + 5] - SP[a + 2]) * u;
    s += clamp((px - gx) * tx + (pz - gz) * tz, -1.5, 1.5);
    x = s * ids;
    x = x < 0 ? 0 : x > lim ? lim : x;
    k = x | 0;
    u = x - k;
    a = k * 3;
    gx = SP[a] + (SP[a + 3] - SP[a]) * u;
    const gy = SP[a + 1] + (SP[a + 4] - SP[a + 1]) * u;
    gz = SP[a + 2] + (SP[a + 5] - SP[a + 2]) * u;
    tx = ST[a] + (ST[a + 3] - ST[a]) * u;
    tz = ST[a + 2] + (ST[a + 5] - ST[a + 2]) * u;
    const il = 1 / (Math.sqrt(tx * tx + tz * tz) || 1);
    tx *= il;
    tz *= il;
    s += clamp((px - gx) * tx + (pz - gz) * tz, -1.5, 1.5);
    S[i] = s;
    const bb = (px - gx) * tz - (pz - gz) * tx,
      hh = py - gy,
      aa = s - sC;
    wx[i] = wx[i] * ouA + (hnoise(i, key) - 0.5) * ouB;
    ws[i] = ws[i] * ouA + (hnoise(i, key + 1) - 0.5) * ouB;
    wy[i] = wy[i] * ouA + (hnoise(i, key + 2) - 0.5) * ouB;
    const rel = aa - adv;
    const f1 =
      Math.sin(FW[0] * rel + FW[1] * hh + FW[2] * bb + FW[4]) +
      0.6 * Math.sin(FW[5] * rel + FW[6] * hh + FW[7] * bb + FW[9]);
    const f2 =
      Math.sin(FW[10] * rel + FW[11] * hh + FW[12] * bb + FW[14]) +
      0.6 * Math.sin(FW[15] * rel + FW[16] * hh + FW[17] * bb + FW[19]);
    const f3 = Math.sin(FW[20] * rel + FW[21] * hh + FW[22] * bb + FW[24]);
    const l3 = lob[i] * 3,
      p4 = i * 4,
      an = aa * invA;
    let ta =
      aA[i] +
      lo[l3] +
      (dr * 1.8 * Math.sin(t * w0 + ph[p4]) - ma0) +
      f2 * flowD * 0.6 -
      dwA * Math.sin(dwK * (aA[i] + 0.4 * aB[i]) + dwP);
    let tb =
      aB[i] +
      lo[l3 + 1] +
      (dr * Math.sin(t * w1 + ph[p4 + 1]) - mb0) +
      bendA * (Math.sin(an * 2.6 + bp1) + 0.4 * Math.sin(an * 5.1 + bp2)) -
      mb1 +
      f1 * flowD;
    let th = aH[i] + lo[l3 + 2] + dr * 0.4 * Math.sin(t * w0 + ph[p4 + 2]) + f3 * flowD * 0.6;
    if (fW > 0) {
      const ex = fA - ta,
        ey = fH - th,
        ez = fB - tb;
      const pull = Math.min(0.6, 0.4 * fW) / (1 + (ex * ex + ey * ey + ez * ez) * fI);
      ta += ex * pull;
      th += ey * pull;
      tb += ez * pull;
    }
    const kap = SC[k];
    if (kap * tb > 0) tb /= Math.sqrt(1 + kap * tb * (kap * tb) * 1.6);
    LC[i * 10 + 9] = clamp(1 - kap * bb, 0.65, 1.35);
    if (hasF) {
      const fl_ = floorAt(gx + tz * tb, gz - tx * tb) + fc_ - gy;
      const intr = fl_ + 1.6 * H_;
      if (intr > 0) th += 0.75 * (intr < 1 ? 0.5 * intr * intr : intr - 0.5);
      if (th < fl_ + H_) th = th < fl_ - H_ ? fl_ : fl_ + ((th - (fl_ - H_)) * (th - (fl_ - H_))) / (4 * H_);
    }
    const c = i * 10;
    LC[c] = tx;
    LC[c + 1] = tz;
    LC[c + 2] = ST[a + 1];
    LC[c + 3] = ta - aa;
    LC[c + 4] = tb - bb;
    LC[c + 5] = th - hh;
    LC[c + 6] = f1;
    LC[c + 7] = f2;
    LC[c + 8] = f3;
  }
}

export function centerFlow(X) {
  const { n, LC, fr, cfg } = X;
  const MO = X.MO;
  let a = 0,
    b = 0,
    c = 0,
    ea = 0,
    eb = 0,
    wsum = 0;
  for (let i = 0; i < n * 10; i += 10) {
    a += LC[i + 6];
    b += LC[i + 7];
    c += LC[i + 8];
    const w = 1 - MO[i + 9];
    ea += LC[i + 3] * w;
    eb += LC[i + 4] * w;
    wsum += w;
  }
  const k = 1 / n,
    fd = cfg[5];
  a *= k;
  b *= k;
  c *= k;
  for (let i = 0; i < n * 10; i += 10) {
    LC[i + 6] -= a;
    LC[i + 7] -= b;
    LC[i + 8] -= c;
    LC[i + 3] -= b * fd;
    LC[i + 4] -= a * fd;
    LC[i + 5] -= c * fd * 0.6;
  }
  const kw = wsum / n;
  fr[12] = (ea / (wsum + 1e-9) - b * fd) * kw * kw;
  fr[13] = (eb / (wsum + 1e-9) - a * fd) * kw * kw;
}

function profile(za, z0, zn, z1, zt) {
  if (za > z0) {
    const u = (za - z0) / zn;
    return u >= 1 ? 0 : 1 - u * u * (3 - 2 * u);
  }
  if (za > z1) return 1;
  const u = (z1 - za) / zt;
  return u >= 1 ? 0 : 1 - u * u * (3 - 2 * u);
}

function fold(d, R, W) {
  if (R <= 1e-4) return 0;
  const E = R + (W > 0.6 * R ? W : 0.6 * R);
  if (d >= E) return 0;
  const x = 1 - d / E;
  return R * x * (0.55 + 0.45 * x);
}

export function mantaField(X) {
  const { n, P, LC, MF, MO, FL, WP, FF, CO, lag, mem, cfg, fr, commit, commitU } = X;
  const mx = MF[0],
    my = MF[1],
    mz = MF[2],
    ax = MF[3],
    ay = MF[4],
    az = MF[5],
    qx = MF[6],
    qy = MF[7],
    qz = MF[8],
    ux = MF[9],
    uy = MF[10],
    uz = MF[11];
  const rq = MF[12],
    ru = MF[13],
    ra = MF[14],
    nose = MF[15],
    tail = MF[16],
    vc = MF[17],
    kq = MF[18],
    ku = MF[19],
    wide2 = MF[20];
  const rx = MF[21],
    ry = MF[22],
    rz = MF[23],
    bxr = MF[24],
    byr = MF[25],
    bzr = MF[26],
    fxr = MF[27],
    fyr = MF[28],
    fzr = MF[29];
  const er = MF[30],
    eu = MF[31],
    ef = MF[32],
    vref = MF[33],
    split = MF[34],
    roomD = MF[35],
    roomU = MF[36],
    rb = MF[37];
  const W = MF[38],
    aR0 = MF[39],
    aR1 = MF[40];
  const avoid = Math.min(cfg[9], 1),
    avoidG = cfg[9],
    bias = cfg[10],
    closeK = cfg[11],
    dt = fr[1];
  const z0 = ra * 0.35,
    zn = nose - z0,
    z1 = -ra * 0.6,
    zt = tail + z1;
  const lead = 0.25 * vc;
  const band = 1.5 - 1.4 * bias,
    vGain = clamp(1.6 - 1.6 * bias, 0, 1);
  const vmaxH = 1.3 * vref + 0.8,
    vmaxV = 1.2 * vref + 0.5,
    recH = 0.6 * vref;
  const kff = X.rk[17],
    gd = X.guard || 0.45;
  for (let i = 0; i < n; i++) {
    const o = i * 10,
      q = i * 3,
      c = i * 10;
    for (let j = 0; j < 10; j++) MO[o + j] = 0;
    const px = P[q] - mx,
      py = P[q + 1] - my,
      pz = P[q + 2] - mz;
    if (px * px + py * py + pz * pz > wide2) {
      WP[q] = 0;
      WP[q + 1] = 0;
      WP[q + 2] = 0;
      FF[q] = 0;
      FF[q + 1] = 0;
      FF[q + 2] = 0;
      commit[i] = 0;
      commitU[i] = 0;
      continue;
    }
    const tx = LC[c],
      tz = LC[c + 1],
      ea = LC[c + 3],
      eb = LC[c + 4],
      eh = LC[c + 5];
    const ex = tx * ea + tz * eb,
      ey = eh,
      ez = tz * ea - tx * eb;
    const dx = px + ex,
      dy = py + ey,
      dz = pz + ez;
    const za = dx * ax + dy * ay + dz * az;
    const zc = za > 0 ? za * za : 0;
    const cq = dx * qx + dy * qy + dz * qz - kq * zc,
      cu = dx * ux + dy * uy + dz * uz - ku * zc;
    const pa = profile(za - lead, z0, zn, z1, zt),
      pb = profile(za, z0, zn, z1, zt);
    const wob = 1 + 0.07 * LC[c + 6];
    const prof = (za > 0 ? (pa > pb ? pa : pb) : pb) * wob;
    let wxp = 0,
      wyp = 0,
      wzp = 0,
      eng = 0;
    const ka_ = CO[q],
      kb_ = CO[q + 1];
    const kx = tx * ka_ + tz * kb_,
      ky = CO[q + 2],
      kz = tz * ka_ - tx * kb_;
    const grpU = clamp((kx * ux + ky * uy + kz * uz) * 0.8, -0.45 * ru, 0.45 * ru),
      grpQ = clamp((kx * qx + ky * qy + kz * qz) * 0.8, -0.3 * rq, 0.3 * rq);
    const su0 = cu - split + grpU;
    const dist0 = Math.sqrt((cq / rq) * (cq / rq) + (cu / ru) * (cu / ru));
    if (prof > 0.01 && dist0 < 2.2) {
      if (commit[i] === 0) commit[i] = cq + grpQ >= 0 ? 1 : -1;
      if (commitU[i] === 0) commitU[i] = su0 >= 0 ? 1 : -1;
      eng = 1;
    } else {
      commit[i] = 0;
      commitU[i] = 0;
    }
    const sgq = eng ? commit[i] : cq >= 0 ? 1 : -1,
      sgu = eng ? commitU[i] : su0 >= 0 ? 1 : -1;
    const room = sgu > 0 ? roomU : roomD;
    const rqq = mix(rb, rq, room);
    if (eng) {
      const dq0 = Math.max(0, cq * sgq),
        du0 = cu * sgu;
      const aq = dq0 / rqq;
      const lat = sstep(band - 0.45, band + 0.35, aq);
      const wV = clamp((1 - lat) * vGain, 0, 1) * room;
      const up = sstep(0.35, 0.65, wV);
      const off = sgu * (split - grpU),
        tq = aq < 1 ? Math.cbrt(1 - aq * aq * aq) : 0;
      const Rv = Math.max(0, ru * tq - off) * prof;
      const mv = (fold(Math.max(0, du0 - off), Rv, W) + Math.max(0, off - du0) * Math.min(1, Rv * 4)) * up;
      const au = Math.abs(cu) / ru,
        tu = au < 1 ? Math.cbrt(1 - au * au * au) : 0;
      const Rl = (rb + (rqq - rb) * 0.3) * prof * tu;
      let ml = (fold(dq0, Rl, W * 1.3) + Math.max(0, -cq * sgq) * Math.min(1, Rl * 4)) * (1 - up);
      ml += (0.15 + 0.4 * bias) * mv * Math.min(1, aq);
      const mq = ml * sgq * avoid,
        mu = mv * sgu * avoid;
      wxp = qx * mq + ux * mu;
      wyp = qy * mq + uy * mu;
      wzp = qz * mq + uz * mu;
    }
    let ffx = (wxp - WP[q]) / dt,
      ffy = (wyp - WP[q + 1]) / dt,
      ffz = (wzp - WP[q + 2]) / dt;
    WP[q] = wxp;
    WP[q + 1] = wyp;
    WP[q + 2] = wzp;
    const wl = Math.sqrt(wxp * wxp + wyp * wyp + wzp * wzp);
    ffx = FF[q] += (clamp(ffx, -3, 3) - FF[q]) * kff;
    ffy = FF[q + 1] += (clamp(ffy, -3, 3) - FF[q + 1]) * kff;
    ffz = FF[q + 2] += (clamp(ffz, -3, 3) - FF[q + 2]) * kff;
    const engk = Math.max(sstep(0.02, 0.3, wl), mem[i]);
    mem[i] = Math.max(mem[i], sstep(0.05, 0.4, wl));
    let vx = ex + wxp - tx * ea,
      vy = ey + wyp,
      vz = ez + wzp - tz * ea;
    const g = (za > -ra * 0.5 && wl > 0.05 ? 2.4 : 2.0 * closeK) * (1 - 0.7 * X.TB[i]);
    vx = vx * g * lag[i] + ffx * 0.8;
    vy = vy * g * lag[i] + ffy * 0.8;
    vz = vz * g * lag[i] + ffz * 0.8;
    const lim_ = za > -ra * 0.5 && wl > 0.05 ? vmaxH : recH;
    const vh = Math.sqrt(vx * vx + vz * vz);
    if (vh > lim_) {
      vx *= lim_ / vh;
      vz *= lim_ / vh;
    }
    vy = clamp(vy, -vmaxV, vmaxV);
    const fq = clamp(cq / rq, -1, 1) * (0.4 + bias),
      fu = sgu * clamp(Math.abs(su0) / ru + 0.3, 0, 1) * (1.1 - bias) * room;
    const fl_ = 1 / Math.sqrt(fq * fq + fu * fu + 0.05);
    FL[q] = (qx * fq + ux * fu) * fl_;
    FL[q + 1] = (qy * fq + uy * fu) * fl_;
    FL[q + 2] = (qz * fq + uz * fu) * fl_;
    const fza = px * ax + py * ay + pz * az,
      fzc = fza > 0 ? fza * fza : 0;
    const fcq = px * qx + py * qy + pz * qz - kq * fzc,
      fcu = px * ux + py * uy + pz * uz - ku * fzc;
    const gq_ = fcq / (rb + 0.05),
      gu_ = fcu / (ru * 0.95);
    const e = Math.sqrt(gq_ * gq_ + gu_ * gu_) * 0.95;
    const fprof = profile(fza, z0, zn * 0.8, z1 - ra * 0.2, zt * 0.3);
    let inside = 0,
      rim = 0,
      ox = 0,
      oy = 0,
      oz = 0;
    if (fprof > 0 && e < fprof + 0.5) {
      inside = sstep(fprof + 0.05, fprof - 0.3, e);
      rim = sstep(fprof - 0.3, fprof, e) * (1 - sstep(fprof + 0.1, fprof + 0.5, e)) * fprof;
      if (inside > 0) {
        const sv = commitU[i] !== 0 && commitU[i] * fcu > -0.4 ? commitU[i] : fcu >= 0 ? 1 : -1;
        const sh = commit[i] !== 0 && commit[i] * fcq > -0.5 ? commit[i] : fcq >= 0 ? 1 : -1;
        const rm2 = sv > 0 ? roomU : roomD;
        const wV = clamp((1 - sstep(band - 0.6, band + 0.2, Math.abs(gq_))) * vGain, 0, 1) * rm2;
        const ahead = clamp((fza - ra * 0.2) / vc + 0.2, 0.45, 2.5);
        const lu = Math.max(0, fprof - gu_ * sv) * ru,
          lq = Math.max(0, fprof - gq_ * sh) * rb;
        const vu_ = Math.min(((lu * wV) / ahead) * 1.3, vmaxV) * inside * sv,
          vq_ = Math.min(((lq * (1 - wV)) / ahead) * 1.3, vmaxH) * inside * sh;
        ox = (qx * vq_ + ux * vu_) * avoidG;
        oy = (qy * vq_ + uy * vu_) * avoidG;
        oz = (qz * vq_ + uz * vu_) * avoidG;
      }
    }
    const bx = (px * rx + py * ry + pz * rz) / er,
      by = (px * bxr + py * byr + pz * bzr) / eu,
      bz = (px * fxr + py * fyr + pz * fzr) / ef;
    const k0 = Math.sqrt(bx * bx + by * by + bz * bz) + 1e-6,
      k1 = Math.sqrt((bx / er) ** 2 + (by / eu) ** 2 + (bz / ef) ** 2) + 1e-6;
    const sdf = (k0 * (k0 - 1)) / k1;
    if (sdf < gd) {
      const w = (gd - sdf) * 7 * avoidG,
        sh = fcq >= 0 ? 1 : -1,
        sv = fcu >= 0 ? 1 : -1,
        rm2 = sv > 0 ? roomU : roomD;
      const wl2 = Math.abs(gq_) > gu_ * gu_ * 0.5 + 0.3 || rm2 < 0.5 ? 1 : 0.3;
      ox += (qx * sh * wl2 + ux * sv * rm2) * w;
      oy += (qy * sh * wl2 + uy * sv * rm2) * w;
      oz += (qz * sh * wl2 + uz * sv * rm2) * w;
      inside = 1;
    }
    let sd = sdf;
    if (fza > ra) sd -= Math.min(0.9, zn * 0.3) * (1 - sstep(0.5, 1.2, e)) * (1 - sstep(0, zn, fza - ra) * 0.5);
    const direct = clamp((1 - sstep(aR0, aR1, sd)) * (fza < -ra ? 0.6 : 1) * avoidG, 0, 1);
    const kk = Math.max(engk, inside);
    MO[o] = ox;
    MO[o + 1] = oy;
    MO[o + 2] = oz;
    MO[o + 3] = vx;
    MO[o + 4] = vy;
    MO[o + 5] = vz;
    MO[o + 6] = direct;
    MO[o + 7] = inside;
    MO[o + 8] = Math.max(rim, Math.min(1, wl / ru));
    MO[o + 9] = kk;
  }
}

export function alarmStep(X) {
  const { n, nb, MO, wave, fl, refr, mem, thr, cfg, fr, rk } = X;
  const dt = fr[1],
    dw = rk[0],
    up1 = rk[1],
    up2 = rk[2],
    df = rk[3],
    dm = rk[4],
    flash = cfg[12];
  for (let i = 0; i < n; i++) {
    const direct = MO[i * 10 + 6],
      wm = nb[i * NB + 10];
    let wv = wave[i] * dw;
    const tgt = direct > wm ? direct : wm;
    if (tgt > wv) wv += (tgt - wv) * (direct >= wm ? up1 : up2);
    wave[i] = wv;
    refr[i] -= dt;
    fl[i] *= df;
    if (wv > thr[i] && refr[i] <= 0) {
      fl[i] = flash * (0.45 + 0.55 * wv + 0.3 * (thr[i] - 0.3));
      refr[i] = 3.5;
    }
    mem[i] *= dm;
    if (X.centre && mem[i] > 0.05 && Math.abs(X.LC[i * 10 + 5]) > 0.5 && mem[i] < 0.5)
      mem[i] = Math.min(0.5, mem[i] / dm);
  }
}

export function ripples(X, list, t) {
  const { n, P, rip, rsg } = X;
  rip.fill(0);
  for (const r of list) {
    const age = t - r.t;
    if (!r.set || age < 0) continue;
    const rad = age * r.c;
    if (rad > r.R + 0.8 * r.c) continue;
    for (let i = 0; i < n; i++) {
      const dx = P[i * 3] - r.x,
        dy = (P[i * 3 + 1] - r.y) * 1.5,
        dz = P[i * 3 + 2] - r.z,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r.R * r.R) continue;
      const d = Math.sqrt(d2),
        tau = (rad - d) / r.c;
      if (tau <= 0 || tau >= 0.8) continue;
      const w = r.amp * 6.25 * tau * (0.8 - tau) * (1 - (d / r.R) * (d / r.R));
      if (w > rip[i]) {
        rip[i] = w;
        rsg[i] = r.sign;
      }
    }
  }
}

export function cascade(X, list) {
  const { n, P, fl, cas, cfg, fr, MO, Cas } = X;
  const dt = fr[1],
    flash = cfg[12],
    reach = cfg[35],
    speed = cfg[36],
    dec = X.rk[13];
  for (let i = 0; i < n; i++) cas[i] *= dec;
  for (const c of list) {
    c.age += dt;
    const rad = 0.4 + c.age * speed,
      fade = 1 - rad / reach;
    if (fade <= 0) continue;
    const R2 = rad * rad;
    for (let i = 0; i < n; i++) {
      if (Cas[i] === c.id) continue;
      const dx = P[i * 3] - c.x,
        dy = P[i * 3 + 1] - c.y,
        dz = P[i * 3 + 2] - c.z,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > R2) continue;
      Cas[i] = c.id;
      if (MO[i * 10 + 7] > 0.6) continue;
      const a = (0.25 + 0.55 * fade) * (1.2 - 0.5 * X.thr[i]) * flash;
      if (a > cas[i]) cas[i] = a;
      if (a * 0.6 > fl[i]) fl[i] = a * 0.6;
    }
  }
}

export function steer(X) {
  const { n, LC, nb, MO, D, fr, cfg, gain, wave, fl, wx, ws, wy, FL, hx, hz, rip, rsg, ph, lag, TB } = X;
  const t = fr[0],
    vg = fr[3],
    vref = fr[4],
    trim = fr[9],
    trimB = fr[10];
  const follow = cfg[13],
    wander = cfg[14],
    flow = cfg[15],
    kA = cfg[16],
    kC = cfg[17],
    kS = cfg[18],
    esc = cfg[19],
    avoid = cfg[9],
    drx = cfg[20],
    drz = cfg[21];
  const kc0 = (kC * vref * 2) / cfg[22],
    coh = cfg[23],
    idsep = 1 / cfg[24],
    roam = cfg[39],
    wb = X.wb || 0,
    sw = X.sway || 1;
  for (let i = 0; i < n; i++) {
    const c = i * 10,
      b = i * NB,
      m = i * 10,
      q = i * 3;
    const tx = LC[c],
      tz = LC[c + 1],
      f1 = LC[c + 6],
      f2 = LC[c + 7];
    let ea = LC[c + 3],
      eb = LC[c + 4];
    const eh = LC[c + 5];
    const hhx = hx[i],
      hhz = hz[i];
    const nn = nb[b + 9],
      mx = nb[b + 6],
      my = nb[b + 7],
      mz = nb[b + 8];
    const wv = wave[i],
      ins = MO[m + 7],
      rim = MO[m + 8],
      eng = MO[m + 9],
      f = fl[i];
    const gF = follow * gain[i];
    if (roam > 0) {
      const e2 = ea * ea + eb * eb,
        soft = (e2 + roam * 0.45) / (e2 + roam);
      ea *= soft * 1.15;
      eb *= soft * 1.15;
    }
    const burst = Math.sin(t * (wb ? Math.round((0.8 + 0.6 * lag[i]) / wb) * wb : 0.8 + 0.6 * lag[i]) + ph[i * 4 + 3]);
    let va = vg * LC[c + 9] + trim + clamp(ea * (0.6 + 0.3 * eng) * gF, -0.45 * vref, 0.5 * vref);
    va += vref * ((0.07 * ws[i] + 0.05 * burst) * wander * (1 - 0.5 * eng) + 0.07 * f2 * flow);
    va += clamp((mx * hhx + mz * hhz) * idsep * 0.15, -0.2, 0.2) * vref * coh;
    const lmax = 0.55 * vref + 0.15;
    const rec = X.mem[i] * (1 - TB[i]);
    let vl = clamp(eb * (0.65 + rec) * gF, -lmax, lmax) + trimB,
      vu = clamp(eh * (0.6 + rec) * gF, -0.3 * vref - 0.3 * rec, 0.3 * vref + 0.3 * rec);
    let hxv = tz * vl,
      hzv = -tx * vl;
    if (eng > 0) {
      hxv += (MO[m + 3] - hxv) * eng;
      vu += (MO[m + 4] - vu) * eng;
      hzv += (MO[m + 5] - hzv) * eng;
    }
    const calmN = 1 - 0.7 * eng;
    vl = (0.07 * wx[i] * wander * sw + 0.09 * f1 * flow * sw) * vref * calmN;
    vu += (0.025 * wy[i] * wander + 0.05 * LC[c + 8] * flow) * vref * calmN + LC[c + 2] * vg;
    const drf = 0.5 * f1;
    let dx = tx * va + hxv + tz * vl + drx * drf,
      dy = vu,
      dz = tz * va + hzv - tx * vl + drz * drf;
    if (nn > 0) {
      const wa = Math.min(0.8, kA * Math.min(1, nn * 0.25)) * (1 + 0.2 * eng);
      dx += (nb[b + 3] - dx) * wa;
      dy += (nb[b + 4] - dy) * wa * 0.7 * (1 - 0.5 * eng);
      dz += (nb[b + 5] - dz) * wa;
      const kc = kc0 * (nn < 6 ? 1.8 : nn > 24 ? 0.5 : 1);
      dx += mx * kc;
      dy += my * kc * 0.6;
      dz += mz * kc;
    }
    const tight = Math.max(ins, rim);
    const sx = nb[b],
      sy = nb[b + 1],
      sz = nb[b + 2],
      sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
    const ks = kS * vref * (sl > 1.0 ? 1.0 / sl : 1) * (1 - 0.55 * Math.max(tight, wv * 0.6));
    const sf = sx * hhx + sz * hhz,
      lx_ = (sx - sf * hhx) * 0.75 + sf * hhx,
      lz_ = (sz - sf * hhz) * 0.75 + sf * hhz;
    dx += lx_ * ks;
    dy += sy * ks * 0.5;
    dz += lz_ * ks;
    if (wv > 0.005 || tight > 0 || f > 0.01) {
      const fo = 0.4 * f * (1 - 0.5 * tight) * vref * Math.min(avoid, 1.5);
      let gx = dx,
        gz = dz;
      const gl = Math.sqrt(gx * gx + gz * gz);
      if (gl > 0.3 * vref) {
        gx = (gx / gl) * 0.5 + tx * 0.5;
        gz = (gz / gl) * 0.5 + tz * 0.5;
      } else {
        gx = tx;
        gz = tz;
      }
      const boost = (esc - 1) * (0.25 * tight + 0.3 * wv + 0.12 * f) * vref;
      const add = clamp((va > 0.6 * vref ? va : 0.6 * vref) + boost - gl, 0, boost);
      dx += MO[m] + FL[q] * fo + gx * add;
      dy += MO[m + 1] + FL[q + 1] * fo * 0.6;
      dz += MO[m + 2] + FL[q + 2] * fo + gz * add;
    }
    const rp = rip[i] * (1 - eng);
    if (rp > 0) {
      const w = rp * rsg[i] * 0.7 * vref;
      dx += tz * w + tx * rp * 0.4 * vref;
      dz += -tx * w + tz * rp * 0.4 * vref;
    }
    const d = i * 4;
    D[d] = dx;
    D[d + 1] = dy;
    D[d + 2] = dz;
    D[d + 3] = Math.min(1, Math.max(ins * 0.8, 0.35 * eng + 0.3 * rim, wv * 0.5, f * 0.5, TB[i] * 0.6));
  }
}

export function bounds(X) {
  const { n, P, D, hx, hz, spd, floorAt, cfg, fr, cclear, hasF } = X;
  const vref = fr[4],
    fc = cfg[25],
    cc = cfg[26],
    band = cfg[27];
  for (let i = 0; i < n; i++) {
    const d = i * 4,
      px = P[i * 3],
      py = P[i * 3 + 1],
      pz = P[i * 3 + 2];
    let dy = D[d + 1];
    if (hasF) {
      const la = spd[i] * 1.3,
        a = floorAt(px, pz),
        b = floorAt(px + hx[i] * la, pz + hz[i] * la);
      const gap = py - (a > b ? a : b) - fc;
      if (gap < band) {
        const w = clamp((band - gap) / band, 0, 2.5);
        dy = Math.max(dy, -0.2 * vref) + w * w * 0.45 * vref + (gap < 0 ? -gap : 0);
        if (gap < -0.1) {
          const gx = floorAt(px + 0.6, pz) - floorAt(px - 0.6, pz),
            gz = floorAt(px, pz + 0.6) - floorAt(px, pz - 0.6),
            gl = Math.sqrt(gx * gx + gz * gz);
          if (gl > 0.3) {
            const k = (Math.min(1, -gap) * vref * 0.6) / gl;
            D[d] -= gx * k;
            D[d + 2] -= gz * k;
          }
        }
      }
    }
    const top = X.ceil0 !== null ? X.ceil0 : X.ceilAt(px, pz);
    X.top[i] = top - cclear;
    const gap = top - cc - py;
    if (gap < band) {
      const w = clamp((band - gap) / band, 0, 2.5);
      dy = Math.min(dy, 0.2 * vref) - w * w * 0.45 * vref - (gap < 0 ? -gap : 0);
    }
    D[d + 1] = dy;
  }
}

export function move(X) {
  const {
    n,
    P,
    V,
    D,
    MO,
    LC,
    fr,
    cfg,
    rk,
    WF,
    TB,
    ph,
    yaw,
    yr,
    pit,
    spd,
    hx,
    hz,
    side,
    lag,
    slip,
    al,
    wave,
    fl,
    rip,
    ws,
    top,
    floorTop: floorAt,
    hasF,
    outV,
  } = X;
  const dt = fr[1],
    vg = fr[3],
    vref = fr[4];
  const t0r = cfg[28],
    t1r = cfg[29],
    p0 = cfg[30],
    p1 = cfg[31],
    esc = cfg[19],
    amb0 = cfg[32],
    hardF = cfg[33],
    vminK = cfg[34];
  const vmin = 0.4 * Math.min(vref, Math.max(vg, 0.6 * vminK)),
    vmaxB = Math.max(vref, 0.7 * vminK);
  for (let i = 0; i < n; i++) {
    const d = i * 4,
      dx = D[d],
      dy = D[d + 1],
      dz = D[d + 2],
      urg = D[d + 3];
    const hs = Math.sqrt(dx * dx + dz * dz),
      sp = spd[i];
    const maxT = mix(t0r, t1r, urg);
    let desR = 0;
    if (hs > 1e-4) {
      let da = Math.atan2(-dz, dx) - yaw[i];
      da -= TAU * Math.round(da / TAU);
      if (da > 2.9 || da < -2.9) da = (yr[i] > 0.2 ? 1 : yr[i] < -0.2 ? -1 : side[i]) * Math.abs(da);
      desR = clamp(da * mix(2.5, 6, urg) * lag[i], -maxT, maxT);
    }
    const tb = TB[i];
    if (tb > 0.01) desR += tb * 5 * Math.sin(fr[0] * (5 + 3 * lag[i]) + ph[i * 4]) * side[i];
    yr[i] += (desR - yr[i]) * mix(rk[5], rk[6], urg);
    const yw = (yaw[i] += yr[i] * dt);
    const ts = clamp(hs, vmin, vmaxB * (1.7 + (esc - 1) * 1.2 * urg));
    spd[i] += (ts - sp) * (ts > sp ? mix(rk[7], rk[8], urg) : mix(rk[9], rk[10], urg));
    let mp = mix(p0, p1, urg);
    const gs = Math.abs(LC[i * 10 + 2]) + 0.1;
    if (gs > mp) mp = gs < 0.7 ? gs : 0.7;
    let tp = Math.atan2(dy, hs > 0.3 * vref ? hs : 0.3 * vref);
    if (tb > 0.01) tp += tb * 0.45 * Math.sin(fr[0] * 4.3 + ph[i * 4 + 1]) + WF[i * 3 + 1] * 0.5;
    if (tb * 0.55 > mp) mp = tb * 0.55;
    pit[i] += (clamp(tp, -mp, mp) - pit[i]) * mix(rk[11], rk[8], urg);
    const cx = Math.cos(yw),
      cz = -Math.sin(yw),
      cp = Math.cos(pit[i]);
    hx[i] = cx;
    hz[i] = cz;
    const vx = cx * cp * spd[i],
      vy = Math.sin(pit[i]) * spd[i],
      vz = cz * cp * spd[i];
    const m = i * 10,
      ins = MO[m + 7],
      q = i * 3;
    let lx = 0,
      ly = 0,
      lz = 0;
    const eng = MO[m + 9];
    if (eng > 0.05) {
      ly = clamp(dy - vy, -1.3, 1.3) * eng * 0.6;
      if (ins > 0.2) {
        const k = (ins - 0.2) * 0.6;
        if (MO[m] * vx + MO[m + 2] * vz < MO[m] * MO[m] + MO[m + 2] * MO[m + 2]) {
          lx = clamp(MO[m] - vx, -2.5, 2.5) * k;
          lz = clamp(MO[m + 2] - vz, -2.5, 2.5) * k;
        }
        if (MO[m + 1] * vy < MO[m + 1] * MO[m + 1])
          ly = clamp(MO[m + 1] + dy * 0.3 - vy, -1.5, 1.5) * Math.min(1, k * 1.6);
      }
    }
    const ksm = rk[12];
    slip[q] += (lx - slip[q]) * ksm;
    slip[q + 1] += (ly - slip[q + 1]) * ksm;
    slip[q + 2] += (lz - slip[q + 2]) * ksm;
    const wx_ = vx + slip[q] + WF[q],
      wy_ = vy + slip[q + 1] + WF[q + 1],
      wz_ = vz + slip[q + 2] + WF[q + 2];
    const nx = P[q] + wx_ * dt,
      nz = P[q + 2] + wz_ * dt;
    let ny = P[q + 1] + wy_ * dt;
    V[q] = wx_;
    V[q + 1] = wy_;
    V[q + 2] = wz_;
    if (hasF) {
      const fy = floorAt(nx, nz) + hardF;
      if (ny < fy) {
        ny = fy;
        V[q + 1] = Math.max(V[q + 1], 0);
      }
    }
    if (ny > top[i]) ny = top[i];
    P[q] = nx;
    P[q + 1] = ny;
    P[q + 2] = nz;
    let ox = vx + slip[q] * 0.6 + WF[q] * 0.5,
      oy = vy + slip[q + 1] * 0.6 + WF[q + 1] * 0.7,
      oz = vz + slip[q + 2] * 0.6 + WF[q + 2] * 0.5;
    if (ox * cx + oz * cz < 0.5 * sp * cp) {
      ox = vx;
      oz = vz;
    }
    const oh = Math.sqrt(ox * ox + oz * oz),
      lim = oh * rk[16],
      tanp = Math.abs(vy) / (spd[i] * cp + 1e-9);
    const lim2 = lim > oh * tanp ? lim : oh * tanp;
    outV[q] = ox;
    outV[q + 1] = clamp(oy, -lim2, lim2);
    outV[q + 2] = oz;
    const wv = wave[i];
    let ta = amb0 * (0.7 + 0.5 * LC[i * 10 + 7] + 0.4 * ws[i]);
    const ex = spd[i] / vref - 1.4;
    if (ex > 0) ta += ex * 0.3;
    const w2 = Math.max(wv * (0.55 + 0.5 * wv) + fl[i] * 0.12 * wv, X.cas[i], tb * 0.4);
    if (w2 > ta) ta = w2;
    if (rip[i] * 0.7 > ta) ta = rip[i] * 0.7;
    ta = clamp(ta, 0, 1);
    al[i] += (ta - al[i]) * (ta > al[i] ? rk[14] : rk[15]);
  }
}

export function carry(X) {
  const { n, WT, WF, AD, TB, WM, cfg, rk, mem } = X;
  const gainK = cfg[40],
    kc = rk[18],
    kad = rk[19],
    kt = rk[15],
    sens = cfg[41];
  for (let i = 0; i < n; i++) {
    const q = i * 3;
    const x = WT[q],
      y = WT[q + 1],
      z = WT[q + 2];
    AD[q] += (x - AD[q]) * kad;
    AD[q + 1] += (y - AD[q + 1]) * kad;
    AD[q + 2] += (z - AD[q + 2]) * kad;
    const tx = (x - 0.6 * AD[q]) * gainK,
      ty = (y - 0.6 * AD[q + 1]) * gainK,
      tz = (z - 0.6 * AD[q + 2]) * gainK;
    WF[q] += (tx - WF[q]) * kc;
    WF[q + 1] += (ty - WF[q + 1]) * kc;
    WF[q + 2] += (tz - WF[q + 2]) * kc;
    const jx = x - AD[q],
      jy = y - AD[q + 1],
      jz = z - AD[q + 2];
    const s = Math.sqrt(jx * jx + jy * jy + jz * jz) * sens;
    const e = sstep(0.12, 0.8, s) * WM[i];
    TB[i] = e > TB[i] ? TB[i] + (e - TB[i]) * 0.25 * Math.min(1, kc * 4) : TB[i] * (1 - kt * 0.6);
    if (TB[i] * 0.8 > mem[i]) mem[i] = TB[i] * 0.8;
  }
}
