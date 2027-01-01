import { ZONE, rnd, gauss, hash } from './furlib.js';
import { ss, cl, mix, mix3, curve, noise, fbm, lum, rng } from './v3.js';
import { hyp, diffuse, stock, scatter, rootOf, beside, fibre, fitArea, skin, area } from './brush-util.js';

function frame(F) {
  const N = 160,
    t0 = -0.25,
    t1 = 1.6,
    ax = F.tailAxis,
    n = ax.length,
    TL = F.tailLen;
  const X = new Float64Array(N + 1),
    Y = new Float64Array(N + 1),
    DX = new Float64Array(N + 1),
    DY = new Float64Array(N + 1);
  const d0 = [ax[1][0] - ax[0][0], ax[1][1] - ax[0][1]],
    d1 = [ax[n - 1][0] - ax[n - 2][0], ax[n - 1][1] - ax[n - 2][1]],
    l0 = hyp(d0[0], d0[1]),
    l1 = hyp(d1[0], d1[1]);
  for (let i = 0; i <= N; i++) {
    const t = mix(t0, t1, i / N);
    if (t < 0) {
      X[i] = ax[0][0] + (d0[0] / l0) * t * TL;
      Y[i] = ax[0][1] + (d0[1] / l0) * t * TL;
    } else if (t > 1) {
      X[i] = ax[n - 1][0] + (d1[0] / l1) * (t - 1) * TL;
      Y[i] = ax[n - 1][1] + (d1[1] / l1) * (t - 1) * TL;
    } else {
      const p = F.tailAt(t);
      X[i] = p[0];
      Y[i] = p[1];
    }
  }
  for (let it = 0; it < 6; it++) {
    const x = X.slice(),
      y = Y.slice();
    for (let i = 2; i < N - 1; i++) {
      X[i] = (x[i - 2] + x[i - 1] + x[i] + x[i + 1] + x[i + 2]) / 5;
      Y[i] = (y[i - 2] + y[i - 1] + y[i] + y[i + 1] + y[i + 2]) / 5;
    }
  }
  for (let i = 0; i <= N; i++) {
    const a = Math.max(0, i - 1),
      b = Math.min(N, i + 1),
      dx = X[b] - X[a],
      dy = Y[b] - Y[a],
      l = hyp(dx, dy);
    DX[i] = dx / l;
    DY[i] = dy / l;
  }
  const st = (t1 - t0) / N;
  const at = (t, o) => {
    const f = cl((t - t0) / st, 0, N - 1e-6),
      i = f | 0,
      w = f - i;
    o[0] = X[i] + (X[i + 1] - X[i]) * w;
    o[1] = Y[i] + (Y[i + 1] - Y[i]) * w;
    o[2] = DX[i] + (DX[i + 1] - DX[i]) * w;
    o[3] = DY[i] + (DY[i + 1] - DY[i]) * w;
    return o;
  };
  const o = [0, 0, 0, 0];
  const proj = (x, y, out) => {
    let best = 1e9,
      bi = 0;
    for (let i = 0; i <= N; i += 4) {
      const d = (X[i] - x) ** 2 + (Y[i] - y) ** 2;
      if (d < best) {
        best = d;
        bi = i;
      }
    }
    for (let i = Math.max(0, bi - 4), e = Math.min(N, bi + 4); i <= e; i++) {
      const d = (X[i] - x) ** 2 + (Y[i] - y) ** 2;
      if (d < best) {
        best = d;
        bi = i;
      }
    }
    let t = t0 + bi * st;
    for (let k = 0; k < 2; k++) {
      at(t, o);
      t += ((x - o[0]) * o[2] + (y - o[1]) * o[3]) / TL;
    }
    at(t, o);
    out[0] = t;
    out[1] = (x - o[0]) * o[3] - (y - o[1]) * o[2];
    return out;
  };
  return { at, proj, TL };
}

export function growTail(ctx, F, O) {
  const { m, n, K } = ctx,
    V = F.v,
    pal = F.pal,
    A = frame(F),
    TL = A.TL,
    q2 = [0, 0],
    f4 = [0, 0, 0, 0];
  const L0 = F.list(ZONE.tail);
  if (!L0.length) return null;
  const area0 = fibre(ctx.C, L0);
  const NB = beside(
    ctx,
    F,
    (v) => V.tail[v] > 0.02 || (m.pos[3 * v] < -0.17 && m.pos[3 * v + 1] > 0.22 && V.hind[v] < 0.6),
  );
  const vt = new Float32Array(n),
    vr = new Float32Array(n),
    vu = new Float32Array(n);
  const BIN = 24,
    core0 = new Float64Array(BIN + 1),
    cn = new Float64Array(BIN + 1);
  for (let v = 0; v < n; v++) {
    if (ctx.part[v] || V.tail[v] <= 0) continue;
    A.proj(m.pos[3 * v], m.pos[3 * v + 1], q2);
    vt[v] = q2[0];
    vu[v] = q2[1];
    vr[v] = hyp(q2[1], m.pos[3 * v + 2]);
    if (V.tail[v] > 0.5) {
      const b = Math.round(cl(q2[0]) * BIN);
      core0[b] += vr[v];
      cn[b]++;
    }
  }
  for (let b = 0; b <= BIN; b++) core0[b] = cn[b] ? core0[b] / cn[b] : b ? core0[b - 1] : 0.04;
  const tab = (T) => (t) => {
    const f = cl(t) * BIN,
      i = Math.min(BIN - 1, f | 0);
    return mix(T[i], T[i + 1], f - i);
  };
  const c0 = tab(core0);
  const coreK = curve(O.core);
  let d = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    if (ctx.part[v] || V.tail[v] <= 0.25) continue;
    const t = vt[v],
      r = c0(t),
      want = Math.min(r, coreK(t));
    d[v] = Math.max(0, (r - want) * O.sink) * ss(0.35, 0.85, V.tail[v]) * cl(vr[v] / Math.max(r, 0.01), 0.6, 1.3);
  }
  d = diffuse(ctx, d, 1, 3, 0.5).S;
  for (let v = 0; v < n; v++) if (V.tail[v] <= 0.25 || d[v] < 1e-5) d[v] = 0;
  F.sink(d);
  const core1 = new Float64Array(BIN + 1);
  cn.fill(0);
  for (let v = 0; v < n; v++) {
    if (ctx.part[v] || V.tail[v] <= 0.5) continue;
    A.proj(m.pos[3 * v], m.pos[3 * v + 1], q2);
    const b = Math.round(cl(q2[0]) * BIN);
    core1[b] += hyp(q2[1], m.pos[3 * v + 2]);
    cn[b]++;
  }
  for (let b = 0; b <= BIN; b++) core1[b] = cn[b] ? core1[b] / cn[b] : b ? core1[b - 1] : 0.04;
  const c1 = tab(core1);
  const L = stock(ctx, F, ZONE.tail, O.tailN * F.dense),
    C = ctx.C,
    R = F.rec,
    P = C.pos,
    CC = C.color;
  scatter(
    ctx,
    F,
    L,
    ZONE.tail,
    (v) => {
      const t = vt[v];
      return (
        cl(c0(t) / Math.max(c1(t), 0.012), 1, 2.2) * (1 + O.tipDens * ss(0.7, 0.95, t)) * mix(0.8, 1, ss(0, 0.15, t))
      );
    },
    300,
  );
  const env = curve(O.env),
    lenC = curve(O.len);
  const E = (t) => env(t) * O.girth;
  const S = L.length;
  const R_ = rng(F.coat === 'b' ? 977 : 613),
    G_ = () => (R_() + R_() + R_() - 1.5) * 2;
  const TAU = 2 * Math.PI,
    wrap = (a) => a - TAU * Math.round(a / TAU);
  const ground = mix3(mix3(pal.tail, pal.buff, O.buff), pal.tick, O.pale);
  const deep = mix3(pal.tail, pal.under, 0.45);
  const lowC = O.lowPale > 0 ? mix3(pal.buff, pal.tick, 0.4) : deep;
  const rumpTop = pal.back,
    rumpSide = mix3(pal.haunch, pal.flank, 0.3);
  const bandC = mix3(pal.tick, pal.buff, O.bandWarm),
    bandL = lum(bandC),
    tipL = lum(pal.tip);
  const whiteC = [
    pal.tailTip[0] * (1 + 0.04 * O.whiteWarm),
    pal.tailTip[1] * (1 - 0.02 * O.whiteWarm),
    pal.tailTip[2] * (1 - 0.16 * O.whiteWarm),
  ].map((v) => Math.min(0.95, v * O.whiteGain));
  const FT = 40,
    FA = 24,
    RR = 0.045,
    fields = new Float32Array(2 * (FT + 1) * FA);
  for (let i = 0; i <= FT; i++)
    for (let j = 0; j < FA; j++) {
      const a = (i / FT) * 1.25 * TL,
        th = (j / FA) * TAU,
        u = Math.cos(th) * RR,
        z = Math.sin(th) * RR;
      fields[2 * (i * FA + j)] = fbm(a * 22, u * 25 + 9, z * 25);
      fields[2 * (i * FA + j) + 1] = noise(a * 14, u * 16 + 3, z * 16);
    }
  const fld = (t, th, c) => {
    const fi = cl(t / 1.25) * (FT - 1e-6),
      i = fi | 0,
      wi = fi - i;
    let fj = (th / TAU) * FA;
    fj = ((fj % FA) + FA) % FA;
    const j = (fj | 0) % FA,
      j2 = (j + 1) % FA,
      wj = fj - (fj | 0);
    const g = (a, b) => fields[2 * (a * FA + b) + c];
    return mix(mix(g(i, j), g(i, j2), wj), mix(g(i + 1, j), g(i + 1, j2), wj), wi);
  };
  const side = (up) => 1 + O.hang * Math.max(0, -up) - O.flatTop * Math.max(0, up);
  const DT = 256,
    DC = new Float32Array(DT + 1),
    DE = new Float32Array(DT + 1),
    DA = [0, 0];
  for (let i = 0; i <= DT; i++) {
    const t = (i / DT) * 1.4 - 0.1;
    DC[i] = c1(Math.min(t, 1)) * (1 - ss(0.98, 1.12, t));
    DE[i] = E(t);
  }
  const depthAt = (t) => {
    const i = Math.round(cl((t + 0.1) / 1.4) * DT);
    DA[0] = DC[i];
    DA[1] = DE[i];
    return DA;
  };
  const rows = Math.max(8, Math.round((TL * 1.05) / (O.lock * O.lockLong))),
    cols = Math.max(8, Math.round((TAU * RR) / O.lock));
  const NL = rows * cols,
    LK = [];
  const NW = O.wisps,
    WS = [];
  for (let i = 0; i < NW; i++) {
    const mid = i === 0,
      th = ((i - 1) / (NW - 1)) * TAU + 0.4 * R_() + 0.4;
    const far = i & 1;
    WS.push({
      th,
      end: O.reach - (mid ? 0 : far ? 0.02 + 0.04 * R_() : 0.07 + 0.05 * R_()),
      r: mid ? 0.004 : O.wispSpread * (far ? 0.6 + 0.4 * R_() : 1.0 + 0.5 * R_()),
      turn: 0.3 * G_(),
      white: R_(),
      tone: G_(),
    });
  }
  const NTA = O.tufts,
    NTL = O.tuftsL,
    colW = TAU / cols,
    rowL = 1.05 / rows;
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const t = ((i + 0.15 + 0.7 * R_()) / rows) * 1.05 - 0.03,
        th = ((j + 0.5 * (i & 1) + 0.15 + 0.7 * R_()) / cols) * TAU;
      const up = Math.cos(th),
        sd = Math.sin(th),
        r0 = c1(t);
      const tipZ = ss(O.fan0, 0.97, t);
      const len = lenC(t) * O.length * Math.exp(O.lockLen * G_());
      const rel = G_();
      const odd = R_() < O.uneven ? (R_() < 0.6 ? 1 : -1) : 0;
      const q = O.fill + O.relief * cl(rel, -1.8, 1.3) + O.lump * 1.6 * fld(t, th, 1) + O.oddK * odd;
      let tt = t + (len * 0.85) / TL,
        h = 0,
        da = 0;
      for (let k = 0; k < 2; k++) {
        const [cr, out] = depthAt(tt);
        h = cl(cr + (out * side(up) - cr) * q - r0, -0.4 * len, O.maxRise * len);
        da = Math.sqrt(len * len - h * h) * 0.97;
        tt = t + da / TL;
      }
      let sw = len * (O.swing * G_() + O.swing * 1.2 * fld(t + 0.3, th + 1, 1) + O.drift * sd * (1 - tipZ));
      let wi = 0,
        best = 9;
      for (let w = 1; w < NW; w++) {
        const d = Math.abs(wrap(WS[w].th - th)) + 0.3 * R_();
        if (d < best) {
          best = d;
          wi = w;
        }
      }
      if (t > 0.95 || (t > 0.88 && R_() < 0.25)) wi = 0;
      const W = WS[wi];
      let th1 = th + sw / Math.max(r0 + h, 0.03),
        t1 = tt,
        r1 = r0 + h;
      if (tipZ > 0) {
        const e = W.end + 0.025 * G_();
        t1 = mix(tt, cl(e, t + 0.08, t + O.tipRun), tipZ * tipZ * (3 - 2 * tipZ));
        const [cr, out] = depthAt(t1),
          part = ss(1.0, O.reach - 0.04, t1) * O.wispPart,
          re = cr + (out * side(up) - cr) * q;
        r1 = mix(r1, mix(re, W.r * (0.6 + 0.8 * R_()), part), tipZ);
        th1 = th + wrap((wi ? W.th : th) + W.turn - th) * tipZ * (0.25 + 0.5 * part) + (1 - tipZ) * (th1 - th);
      }
      const tv = t + 0.75 * (t1 - t);
      const sub = [];
      for (let a = 0; a < NTA; a++)
        for (let b = 0; b < NTL; b++)
          sub.push({
            ca: ((a + 0.5) / NTA - 0.5 + (0.3 * (R_() - 0.5)) / NTA) * colW,
            ct: ((b + 0.5) / NTL - 0.5 + (0.3 * (R_() - 0.5)) / NTL) * rowL,
            o: G_(),
            tone: G_(),
            type: R_(),
            kind: R_(),
            shift: R_(),
            len: G_(),
            h: G_(),
            st: R_(),
            up: R_(),
            loose: R_() < O.loose ? 1 : 0,
          });
      LK.push({
        t,
        th,
        r0,
        t1,
        r1,
        th1,
        len,
        rel: rel + odd,
        odd,
        tipZ,
        wi,
        arch: mix(O.arch, 1.4, tipZ) * (0.85 + 0.3 * R_()),
        pull: Math.min(0.95, O.clump * (0.6 + 0.8 * R_()) * (odd > 0 ? 1 + 0.5 * O.crisp : 1)),
        tone: G_(),
        hue: G_(),
        type: R_(),
        kind: R_(),
        shift: R_(),
        tv,
        wob: fld(tv, th, 0),
        sub,
      });
    }
  const lockAt = (t, th, jit) => {
    const fi = ((t + 0.03) / 1.05) * rows;
    let best = 1e9,
      id = 0;
    for (let di = -1; di <= 1; di++) {
      const i = Math.floor(fi) + di;
      if (i < 0 || i >= rows) continue;
      const fj = Math.floor(((((th / TAU) % 1) + 1) % 1) * cols - 0.5 * (i & 1));
      for (let dj = -1; dj <= 1; dj++) {
        const j = (((fj + dj) % cols) + cols) % cols,
          k = LK[i * cols + j];
        const d =
          (((k.t - t) * TL) / O.lockLong) ** 2 +
          (wrap(k.th - th) * RR) ** 2 +
          jit * O.lock * O.lock * 0.3 * hash(i * 131 + j + ((jit * 1e4) | 0));
        if (d < best) {
          best = d;
          id = i * cols + j;
        }
      }
    }
    return id;
  };
  const ro = new Float64Array(6),
    nb = new Float64Array(11),
    col = new Float64Array(15),
    mean = [0, 0, 0];
  let mw = 0;
  const keep = new Float32Array(S);
  const [pU, pC, pG] = O.layers,
    VW = [0, 0.05, 0.3, 0.4, 0.25];
  const TN = [0, 0.15, 0.45, 1, 1].map((v) => 1 - O.tipTone * (1 - v)),
    LL = [0, O.underLen, O.coverLen, O.guardLen, O.strayLen],
    LH = [0, O.underH, O.coverH, O.guardH, O.strayH];
  const rise = new Float64Array(5),
    U = O.along;
  const set = (k, r, g, b) => {
    col[3 * k] = r;
    col[3 * k + 1] = g;
    col[3 * k + 2] = b;
  };
  const mixk = (k, r, g, b, w) => {
    col[3 * k] += (r - col[3 * k]) * w;
    col[3 * k + 1] += (g - col[3 * k + 1]) * w;
    col[3 * k + 2] += (b - col[3 * k + 2]) * w;
  };
  for (let i = 0; i < S; i++) {
    const s = L[i];
    F.take(s);
    rootOf(ctx, s, ro);
    const x = ro[0],
      y = ro[1],
      z = ro[2];
    A.proj(x, y, q2);
    const t = q2[0],
      u = q2[1],
      r0 = hyp(u, z),
      th = Math.atan2(z, u),
      up = Math.cos(th),
      sd = Math.sin(th);
    const tw = F.at(V.tail, s);
    const pick = rnd(s, 11);
    let lay = pick < pU ? 1 : pick < pU + pC ? 2 : pick < pU + pC + pG ? 3 : 4;
    if (lay === 4 && O.crisp > 0 && rnd(s, 39) < O.crisp * (0.25 + 0.5 * ss(0.2, -0.8, up))) lay = 3;
    const id = lockAt(t, th, rnd(s, 12) * O.overlap),
      k = LK[id];
    const la = wrap(th - k.th),
      lt = t - k.t;
    const ia = cl(Math.floor((la / colW + 0.5) * NTA + 0.5 * (rnd(s, 13) - 0.5)), 0, NTA - 1),
      ib = cl(Math.floor((lt / rowL + 0.5) * NTL + 0.5 * (rnd(s, 35) - 0.5)), 0, NTL - 1);
    const sb = k.sub[ia * NTL + ib];
    const tipZ = k.tipZ;
    let edge = 0;
    if (t < O.rootBlend + 0.06) {
      const nw = NB.at(s, nb);
      if (nw > 0.02) edge = (1 - ss(0.0, O.rootBlend, t + 0.03 * gauss(s, 14))) * O.match;
    }
    let fl = LL[lay] * Math.exp(O.lenVar * gauss(s, 15) + 0.1 * sb.len);
    let fh = LH[lay] * (1 + 0.03 * gauss(s, 16) + O.tuftH * sb.h);
    const loose = sb.loose && lay > 1 && rnd(s, 38) < 0.5;
    if (loose) {
      fl *= 1.15;
      fh *= 1.22;
      lay = 4;
    }
    const arch = k.arch * (1 + O.archVar * (sb.up - 0.5));
    let dt = (k.t1 - k.t) * fl,
      dr = (k.r1 - k.r0) * fh,
      dth = k.th1 - k.th;
    if (O.cap > 0 && lay < 4 && dr > 0 && k.odd <= 0) {
      const [cr, out] = depthAt(t + dt),
        lim = cr + (out * side(up) - cr) * O.cap - r0;
      if (dr > lim) dr = lim + (dr - lim) * 0.25 * (1 - 0.6 * O.crisp);
    }
    if (O.close > 0 && t + dt > 0.55) {
      const [cr, out] = depthAt(t + dt),
        lim = cr + (out * side(up) - cr) * (lay === 4 ? 1.2 : k.odd > 0 ? 1.1 : 1.0) - r0;
      if (dr > lim) dr = mix(dr, lim + (dr - lim) * 0.15, O.close * ss(0.55, 0.75, t + dt));
    }
    const tp = lay === 4 && !loose ? 0 : O.tuftPull * (lay === 1 ? 0.4 : 1) * (1 - tipZ);
    dt += cl(sb.ct - lt, -rowL, rowL) * tp * 0.6 + cl(-lt, -rowL, rowL) * k.pull * 0.3 * (1 - tipZ);
    if (tipZ > 0) {
      const g = tipZ * O.wispK * (lay === 4 ? 0.4 : 1);
      const endT = k.t + dt + (t - k.t),
        endR = r0 + dr,
        endA = th + dth;
      const sp = 0.005 * (0.5 + rnd(s, 17));
      dt = mix(endT, k.t + dt, g * 0.6) - t;
      dr = mix(endR, k.r1 + sp * gauss(s, 18), g) - r0;
      dth = mix(0, wrap(k.th1 - endA), g) + dth;
    }
    if (edge > 0 && nb[0] > 0.01) {
      const sc = mix(1, cl(nb[0] / k.len, 0.6, 1.4), edge * 0.8);
      dt *= sc;
      dr = mix(dr, Math.max(nb[1], 0.012) * fh * (lay === 1 ? 1.1 : 1.05), edge * 0.6);
    }
    const len = hyp(dt * TL, dr);
    const off = wrap(k.th - th),
      pull = lay === 4 && !loose ? 0 : k.pull * (lay === 1 ? 0.5 : lay === 3 ? 0.7 : 1) * (0.75 + 0.5 * rnd(s, 19));
    const jit =
        len * (lay === 4 && !loose ? 0.25 : lay === 1 ? 2 * O.jitter : O.jitter) * gauss(s, 20) + sb.o * O.lock * 0.25,
      toff = cl(sb.ca - la, -colW, colW) * tp;
    let fx = 0,
      fy = 0,
      fz = 0;
    if (edge > 0) {
      const l = hyp(nb[5], nb[6], nb[7]) || 1;
      fx = (nb[5] / l) * len;
      fy = (nb[6] / l) * len;
      fz = (nb[7] / l) * len;
    }
    const o = 3 * K * s,
      sag = len * O.sag * (lay === 1 ? 0.5 : 1);
    A.at(t, f4);
    const ex = x - (f4[0] + f4[3] * u),
      ey = y - (f4[1] - f4[2] * u);
    P[o] = x;
    P[o + 1] = y;
    P[o + 2] = z;
    for (let j = 1; j < K; j++) {
      const w = U[j],
        rs = (rise[j] = (1 - Math.pow(1 - w, arch)) * (1 - (dr > 0 ? O.droop * w * w * w * (1 - tipZ) : 0))),
        cw = w * w;
      let rk = Math.max(0.002, r0 + dr * rs);
      const ak =
        th +
        dth * w +
        off * pull * cw * (1 - tipZ) +
        toff * w * (1 - 0.5 * pull * cw) +
        (jit * cw) / Math.max(rk, 0.03);
      if (O.close > 0 && t + dt * w > 0.7 && j < K - 1) {
        const out = depthAt(t + dt * w)[1] * side(up) * (lay === 4 ? 1.2 : 1.05);
        if (rk > out) rk = Math.max(Math.min(rk, r0), mix(rk, out, O.close * ss(0.7, 0.9, t + dt * w) * w));
      }
      A.at(t + dt * w, f4);
      const uk = rk * Math.cos(ak);
      let px = f4[0] + f4[3] * uk + ex,
        py = f4[1] - f4[2] * uk + ey - sag * cw,
        pz = rk * Math.sin(ak);
      if (edge > 0) {
        const e = edge * 0.6,
          b = 0.15 * len * w * (1 - w);
        px = mix(px, x + fx * w + ro[3] * b, e);
        py = mix(py, y + fy * w + ro[4] * b, e);
        pz = mix(pz, z + fz * w + ro[5] * b, e);
      }
      P[o + 3 * j] = px;
      P[o + 3 * j + 1] = py;
      P[o + 3 * j + 2] = pz;
    }
    const real = area(C, s);
    {
      A.at(t, f4);
      const back = 0.15 + 0.7 * tipZ;
      let nx = f4[3] * up + f4[2] * back,
        ny = -f4[2] * up + f4[3] * back,
        nz = sd;
      if (tw < 0.9) {
        const e = 1 - ss(0.4, 0.9, tw);
        nx = mix(nx, ro[3], e);
        ny = mix(ny, ro[4], e);
        nz = mix(nz, ro[5], e);
      }
      const l = hyp(nx, ny, nz) || 1;
      C.nrm[3 * s] = nx / l;
      C.nrm[3 * s + 1] = ny / l;
      C.nrm[3 * s + 2] = nz / l;
    }
    const tv = t + 0.75 * dt,
      wob = k.wob,
      top = ss(-0.5, 0.8, up),
      low = ss(0.1, -0.8, up);
    const griz = cl(mix(O.grizLow, O.griz, top) * (0.75 + 0.5 * ss(0.05, 0.3, tv)) + 0.2 * wob);
    const spotD = hyp((tv - O.spotAt + 0.03 * wob) / O.spotLen, (th - 0.08) / O.spotW),
      spot = spotD < 1.4 ? O.spot * (1 - ss(0.3, 1.4, spotD)) : 0;
    const W = WS[k.wi];
    const whiteW =
      tv > O.white - 0.3
        ? ss(
            O.white - O.whiteSoft,
            O.white + O.whiteSoft,
            tv + 0.04 * wob + O.whiteLow * low + 0.05 * (W.white - 0.5) * tipZ,
          )
        : 0;
    const shared = rnd(s, 21) < O.share;
    const isW =
      whiteW > 0 && (rnd(s, 36) < 0.6 ? (rnd(s, 37) < 0.3 ? k.type : sb.type) : rnd(s, 22)) < whiteW * O.whiteMax;
    let g0 = ground[0],
      g1 = ground[1],
      g2 = ground[2];
    {
      let m_ = O.topDeep * top;
      g0 += (deep[0] - g0) * m_;
      g1 += (deep[1] - g1) * m_;
      g2 += (deep[2] - g2) * m_;
      if (O.dorsal > 0) {
        const dk = 1 - O.dorsal * ss(-0.15, 0.85, up + 0.15 * wob) * (1 - 0.4 * ss(0.75, 1.0, tv));
        g0 *= dk;
        g1 *= dk;
        g2 *= dk;
      }
      m_ = Math.abs(O.lowPale) * low;
      g0 += (lowC[0] - g0) * m_;
      g1 += (lowC[1] - g1) * m_;
      g2 += (lowC[2] - g2) * m_;
      if (O.preWhite > 0) {
        m_ = O.preWhite * ss(O.white - 0.3, O.white, tv);
        g0 += (bandC[0] - g0) * m_;
        g1 += (bandC[1] - g1) * m_;
        g2 += (bandC[2] - g2) * m_;
      }
      if (O.fringe > 0) {
        m_ = O.fringe * ss(-0.6, -0.95, up);
        g0 += (deep[0] * 0.6 - g0) * m_;
        g1 += (deep[1] * 0.6 - g1) * m_;
        g2 += (deep[2] * 0.6 - g2) * m_;
      }
      m_ = 1 - ss(0.02, O.carry, tv + 0.05 * wob);
      if (m_ > 0) {
        g0 += (mix(rumpSide[0], rumpTop[0], top) - g0) * m_;
        g1 += (mix(rumpSide[1], rumpTop[1], top) - g1) * m_;
        g2 += (mix(rumpSide[2], rumpTop[2], top) - g2) * m_;
      }
    }
    const hv = Math.exp(
      O.vary * gauss(s, 23) + O.tuftTone * sb.tone + O.lockTone * k.tone + O.reliefTone * (k.rel + 0.7 * sb.h),
    );
    const hue = 0.05 * k.hue + 0.03 * gauss(s, 24);
    let dark = 0;
    if (isW) {
      const v = Math.exp(0.06 * gauss(s, 25) + 0.08 * W.tone + 0.06 * k.tone) * (lay === 1 ? 0.88 : 1),
        warm = (1 - whiteW) * 0.6 * O.whiteMix;
      for (let j = 0; j < 5; j++) {
        const e = v * (1 - O.whiteDeep * [1, 0.8, 0.4, 0.1, 0][j]);
        set(j, whiteC[0] * e, whiteC[1] * e, whiteC[2] * e);
        mixk(j, g0 * 1.4, g1 * 1.4, g2 * 1.4, warm * (1 - j / 5));
      }
      keep[i] = 1;
    } else {
      const r_ = g0 * hv,
        g_ = g1 * hv * (1 + hue),
        b_ = g2 * hv * (1 + 1.4 * hue),
        gl = 0.2126 * r_ + 0.7152 * g_ + 0.0722 * b_;
      const bs = (gl * O.bandGain) / bandL,
        ts = Math.max(0.6, (gl * O.tipGain) / tipL);
      const B0 = bandC[0] * bs,
        B1 = bandC[1] * bs,
        B2 = bandC[2] * bs,
        tg = O.tipGain * 1.1,
        T0 = mix(pal.tip[0] * ts, r_ * tg * 1.1, O.deepHue),
        T1 = mix(pal.tip[1] * ts, g_ * tg * 0.97, O.deepHue),
        T2 = mix(pal.tip[2] * ts, b_ * tg * 0.95, O.deepHue);
      for (let j = 0; j < 5; j++) {
        const e = ((lay === 1 ? 0.85 : 1) * (1 - O.underDark * (1 - j / 4) * 0.6) * (1 + (hv - 1) * TN[j])) / hv;
        set(j, r_ * e, g_ * e, b_ * e);
      }
      const useL = rnd(s, 26) < O.lockShare;
      const r = shared ? (useL ? k.type : sb.type) : rnd(s, 27),
        kind = shared ? sb.kind : rnd(s, 28),
        shift = shared ? (useL ? k.shift : sb.shift) : rnd(s, 29);
      const pBand = griz * [0, 0, O.coverBand, O.guardBand, O.guardBand][lay];
      if (spot > 0 && (shared ? 0.5 * sb.kind + 0.5 * rnd(s, 30) : rnd(s, 30)) < spot * (lay === 1 ? 0.7 : 0.95)) {
        dark = 0.8;
        for (let j = 1; j < 5; j++)
          mixk(
            j,
            pal.tip[0] * 1.2,
            pal.tip[1] * 1.2,
            pal.tip[2] * 1.2,
            [0, 0.4, 0.7, 0.85, 0.95][j] * (0.75 + 0.25 * rnd(s, 34)),
          );
        keep[i] = 1;
      } else if (r < pBand) {
        const st = Math.min(1, (0.8 + 0.25 * rnd(s, 31)) * (0.85 + 0.3 * sb.st));
        if (kind < O.allDark * (1 + O.dorsal * 2 * (top - 0.5))) {
          dark = 0.6;
          const q = 1 - O.tipTone;
          mixk(1, T0, T1, T2, 0.3 * st * q);
          mixk(2, T0, T1, T2, (0.65 - 0.4 * O.tipTone) * st);
          mixk(3, T0, T1, T2, (0.9 - 0.25 * O.tipTone) * st);
          mixk(4, T0, T1, T2, st);
        } else if (shift < O.shortTip) {
          dark = 0.3;
          mixk(2, B0, B1, B2, 0.35 * st);
          mixk(3, B0, B1, B2, st);
          mixk(4, T0, T1, T2, st);
        } else if (shift < 0.5 + 0.5 * O.shortTip) {
          dark = 0.35;
          mixk(2, B0, B1, B2, 0.85 * st);
          mixk(3, B0, B1, B2, 0.7 * st);
          mixk(3, T0, T1, T2, 0.4 * st);
          mixk(4, T0, T1, T2, st);
        } else {
          dark = 0.4;
          mixk(1, B0, B1, B2, 0.5 * st);
          mixk(2, B0, B1, B2, st);
          mixk(3, T0, T1, T2, 0.85 * st);
          mixk(4, T0, T1, T2, st);
        }
      } else if (lay > 1 && r > 1 - O.paleHairs * (0.5 + griz)) {
        for (let j = 2; j < 5; j++) mixk(j, B0, B1, B2, 0.25 * j - 0.3);
      } else if (lay > 1 && O.dust > 0) {
        mixk(3, T0, T1, T2, 0.4 * O.dust * griz);
        mixk(4, T0, T1, T2, cl(O.dust * griz * 1.2));
      }
      if (edge > 0 && nb[2] > 0) {
        for (let j = 0; j < 5; j++)
          mixk(j, nb[2] * hv, nb[3] * hv, nb[4] * hv, edge * 0.7 * (j === 4 && dark ? 0.5 : 1));
        keep[i] = Math.max(keep[i], edge);
      }
      if (tv > 0.25 && tv < O.white - (O.preWhite > 0 ? 0.25 : 0.1)) {
        const w = (1 - keep[i]) * (lay === 1 ? 0.4 * O.underW : lay === 3 ? O.guardW : O.coverW);
        for (let c = 0; c < 3; c++) {
          let a = 0;
          for (let j = 1; j < 5; j++) a += col[3 * j + c] * VW[j];
          mean[c] += w * a;
        }
        mw += w;
      }
    }
    for (let j = 0; j < 15; j++) CC[o + j] = col[j];
    const tt = t + dt,
      [crt, outt] = depthAt(tt),
      depth = Math.max(0.01, outt - crt),
      cr0 = c1(t);
    const open = cl(0.5 + O.openK * (k.rel + 0.5 * sb.h) + [0, -0.25, 0, 0.15, 0.4][lay]);
    for (let j = 0; j < K; j++) {
      const w = j / (K - 1),
        hk = cl((r0 + dr * rise[j] - mix(cr0, crt, w)) / depth);
      let ao = mix(O.ao0, O.ao1, Math.pow(cl(0.6 * hk + 0.4 * w), 0.8)) * (1 + O.reliefAo * (open - 0.5) * w);
      if (tipZ > 0) ao = mix(ao, Math.max(ao, 0.6 + 0.35 * w), tipZ * 0.7);
      if (edge > 0) ao = mix(ao, mix(nb[8], nb[9], w), edge * 0.6);
      C.ao[K * s + j] = cl(ao, 0.1, 1);
    }
    C.width[s] =
      [0, O.underW, O.coverW, O.guardW, O.guardW * O.strayW][lay] *
      (0.85 + 0.3 * rnd(s, 32)) *
      (isW ? O.whiteW : 1) *
      1e-4;
    C.opacity[s] = 1;
    C.gloss[s] = [0, 0.25, 0.6, 0.9, 0.9][lay] * (0.85 + 0.3 * rnd(s, 33));
    R.layer[s] = lay;
    R.lock[s] = 3000000 + (O.tuftId ? id * 16 + ia * NTL + ib : id);
    R.white[s] = isW ? O.whiteRec : 0;
    R.dark[s] = dark > 0.7 ? 0.5 : 0;
    R.griz[s] = isW ? 0 : griz * O.grizRec;
    R.depth[s] = depth;
    R.len[s] = real;
    R.open[s] = open;
    R.tone[s] = cl((0.5 * k.tone + 0.6 * sb.tone) * O.toneK, -1, 1);
  }
  const want = O.level * lum(pal.tail),
    got = mw ? lum(mean.map((v) => v / mw)) : want,
    g = cl(want / got, 0.45, 2.4);
  let tint = O.tint;
  if (O.meanHue && mw) {
    const ml = lum(mean),
      hl = lum(O.meanHue);
    tint = tint.map((v, c) => (v * (O.meanHue[c] / hl)) / Math.max(mean[c] / ml, 1e-3));
  }
  const tl = mw ? lum(mean.map((v, c) => v * tint[c])) / lum(mean) : 1,
    TN3 = tint.map((v) => v / tl);
  for (let i = 0; i < S; i++) {
    const k = mix(g, 1, keep[i]),
      ch = mix(O.chroma, 1, keep[i]),
      o = 3 * K * L[i],
      t0 = mix(TN3[0], 1, keep[i]) * k,
      t1 = mix(TN3[1], 1, keep[i]) * k,
      t2 = mix(TN3[2], 1, keep[i]) * k;
    for (let j = 0; j < 15; j += 3) {
      const r = CC[o + j],
        gg = CC[o + j + 1],
        b = CC[o + j + 2],
        l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
      CC[o + j] = cl((l + (r - l) * ch) * t0, 0, 0.95);
      CC[o + j + 1] = cl((l + (gg - l) * ch) * t1, 0, 0.95);
      CC[o + j + 2] = cl((l + (b - l) * ch) * t2, 0, 0.95);
    }
  }
  const a1 = fitArea(C, L, area0 * O.tailArea, R.len);
  skin(ctx, F, L, ZONE.tail, 0.75);
  return {
    n: S,
    locks: NL,
    area0: +area0.toFixed(3),
    area: +a1.toFixed(3),
    gain: +g.toFixed(2),
    core: +c1(0.5).toFixed(3),
    beside: +NB.grown.toFixed(2),
  };
}
