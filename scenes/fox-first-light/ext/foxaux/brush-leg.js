import { ZONE, rnd, gauss } from './furlib.js';
import { ss, cl, mix, mix3, curve, noise, fbm, gs, lum } from './v3.js';
import { hyp, stock, scatter, rootOf, cell, lr, lg, beside, fibre, fitArea, skin, area } from './brush-util.js';
import { renorm } from './carry.js';

const NAMES = ['FR', 'FL', 'HR', 'HL'];
const DY = 0.01,
  NB = 26;

function measure(ctx) {
  const { m, n, spec } = ctx,
    B = spec.bones,
    P = m.pos,
    of = new Int8Array(n).fill(-1),
    wt = new Float32Array(n);
  const legs = NAMES.map((nm, i) => {
    const F = nm[0] === 'F',
      g = (k) => B.find((b) => b.name === nm + k);
    const up = g(F ? '_rad' : '_tib'),
      lo = g(F ? '_mc' : '_mt'),
      toe = g('_toe');
    return {
      i,
      nm,
      F,
      sg: Math.sign(toe.head[2]),
      top: up.head,
      jnt: lo.head,
      ball: toe.head,
      tip: toe.tail,
      x1: 0,
      y0: 1,
      zl: 1,
      zh: -1,
      x0: new Float64Array(NB).fill(9),
      x9: new Float64Array(NB).fill(-9),
      z0: new Float64Array(NB).fill(9),
      z9: new Float64Array(NB).fill(-9),
    };
  });
  const which = B.map((b) => {
    const k = NAMES.indexOf(b.name.slice(0, 2));
    return k >= 0 && /_(hum|fem|rad|tib|mc|mt|toe)/.test(b.name) ? k : -1;
  });
  for (let v = 0; v < n; v++) {
    if (ctx.part[v] || P[3 * v + 1] > NB * DY) continue;
    const acc = [0, 0, 0, 0];
    for (let j = 4 * v; j < 4 * v + 4; j++) {
      const k = which[m.boneIdx[j]];
      if (k >= 0) acc[k] += m.boneW[j];
    }
    let k = 0;
    for (let j = 1; j < 4; j++) if (acc[j] > acc[k]) k = j;
    if (acc[k] < 0.2) continue;
    of[v] = k;
    wt[v] = acc[k];
    if (acc[k] < 0.5) continue;
    const G = legs[k],
      x = P[3 * v],
      y = P[3 * v + 1],
      z = P[3 * v + 2],
      b = cl(Math.floor(y / DY), 0, NB - 1);
    if (x < G.x0[b]) G.x0[b] = x;
    if (x > G.x9[b]) G.x9[b] = x;
    if (z < G.z0[b]) G.z0[b] = z;
    if (z > G.z9[b]) G.z9[b] = z;
    if (y < 0.035) {
      const dx = x - G.ball[0];
      G.y0 = Math.min(G.y0, y);
      if (dx > 0.005) {
        G.x1 = Math.max(G.x1, dx);
        G.zl = Math.min(G.zl, z);
        G.zh = Math.max(G.zh, z);
      }
    }
  }
  for (const G of legs) {
    G.zc = (G.zl + G.zh) / 2;
    G.hw = Math.max(0.01, (G.zh - G.zl) / 2);
    let last = -1;
    for (let b = 0; b < NB; b++) {
      if (G.x0[b] > G.x9[b]) {
        const c = last >= 0 ? last : -1;
        if (c >= 0) {
          G.x0[b] = G.x0[c];
          G.x9[b] = G.x9[c];
          G.z0[b] = G.z0[c];
          G.z9[b] = G.z9[c];
        } else {
          G.x0[b] = G.x9[b] = G.ball[0];
          G.z0[b] = G.z9[b] = G.zc;
        }
      } else last = b;
    }
    for (const k of ['x0', 'x9', 'z0', 'z9']) {
      const a = G[k].slice();
      for (let b = 1; b < NB - 1; b++) G[k][b] = (a[b - 1] + 2 * a[b] + a[b + 1]) / 4;
    }
  }
  return { legs, of, wt };
}
const row = (A, y) => {
  const f = cl(y / DY - 0.5, 0, NB - 1.001),
    i = f | 0;
  return A[i] + (A[i + 1] - A[i]) * (f - i);
};

function place(G, x, y, z, o) {
  const x0 = row(G.x0, y),
    x9 = row(G.x9, y),
    z0 = row(G.z0, y),
    z9 = row(G.z9, y);
  const f = cl((x - (x0 + x9) / 2) / Math.max(0.006, (x9 - x0) / 2), -1.2, 1.2),
    u = cl((z - (z0 + z9) / 2) / Math.max(0.006, (z9 - z0) / 2), -1.2, 1.2) * G.sg;
  o[0] = f;
  o[1] = u;
  o[2] = Math.atan2(u, f);
  return o;
}

function paw(G, x, y, z, o) {
  const t = (x - G.ball[0]) / G.x1,
    h = y - G.y0,
    w = (z - G.zc) / G.hw,
    aw = Math.abs(w);
  o[0] = t;
  o[1] = h;
  o[2] = w;
  o[3] = ss(0.3, 0.75, t) * (1 - ss(0.022, 0.036, h)) * (1 - ss(0.85, 1.05, aw));
  o[4] = ss(0.1, 0.8, 0.5 - 0.5 * Math.cos(cl(w, -1, 1) * Math.PI * 4));
  return o;
}

export function growLegs(ctx, F, O) {
  const { m, n, K } = ctx,
    V = F.v,
    pal = F.pal;
  const L0 = F.list(ZONE.leg);
  if (!L0.length) return null;
  const area0 = fibre(ctx.C, L0);
  const { legs, of, wt } = measure(ctx);
  const P0 = m.pos.slice(),
    I = m.index;
  const NBH = beside(ctx, F, (v) => of[v] >= 0 && P0[3 * v + 1] < 0.22, 12);
  const pl = [0, 0, 0],
    pw = [0, 0, 0, 0, 0];
  const sockTop = (G, x, y, z, p) => {
    const S = G.F ? O.fore : O.hind,
      a = p[2] - S[4] * 1,
      c = Math.cos(a),
      sn = Math.sin(p[2]);
    const fr = Math.pow(cl(c), S[3]),
      bk = cl(-c);
    let top = S[1] + (S[0] - S[1]) * fr + (S[2] - S[1]) * bk * bk;
    top -= S[5] * cl(-sn);
    top += (G.sg > 0 ? 1 : -1) * 0.004;
    const q = G.i * 3.7;
    top += O.wander * fbm(x * 45 + q, 1.3, z * 45);
    return top;
  };
  const sockW = (G, x, y, z, p) => {
    const top = sockTop(G, x, y, z, p);
    return 1 - ss(top - O.edge, top + O.edge, y);
  };
  const TOP = new Float32Array(n).fill(-1),
    NS = 96,
    ST = new Float32Array(4 * NS * 8);
  for (let v = 0; v < n; v++) {
    const k = of[v];
    if (k < 0) continue;
    const x = P0[3 * v],
      y = P0[3 * v + 1],
      z = P0[3 * v + 2];
    TOP[v] = sockTop(legs[k], x, y, z, place(legs[k], x, y, z, pl));
  }
  for (let g = 0; g < 4; g++)
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < NS; i++) {
        const a = (i / NS) * 2 * Math.PI;
        ST[(g * 8 + j) * NS + i] =
          O.streak *
          (1.6 * noise(Math.cos(a) * 3.2 + g * 7, j * 0.8, Math.sin(a) * 3.2) +
            O.teeth * noise(Math.cos(a) * 7 + g * 5, j * 0.5 + 3, Math.sin(a) * 7));
      }
  const topAt = (s, g, a, y) => {
    const t = 3 * ctx.C.tri[s];
    if (of[I[t]] < 0 || of[I[t + 1]] < 0 || of[I[t + 2]] < 0) return -1;
    const fi = ((a / (2 * Math.PI) + 1) % 1) * NS,
      i = (fi | 0) % NS,
      i2 = (i + 1) % NS,
      fj = cl(y / 0.03, 0, 6.999),
      j = fj | 0,
      o = (g * 8 + j) * NS,
      wi = fi - (fi | 0);
    return F.at(TOP, s) + mix(mix(ST[o + i], ST[o + i2], wi), mix(ST[o + NS + i], ST[o + NS + i2], wi), fj - j);
  };
  const NF = 26,
    FG = new Float32Array(4 * NF),
    FW = new Float32Array(4 * NF);
  for (let i = 0; i < 4 * NF; i++) {
    FG[i] = (lr(i + 7001, 3) - 0.5) * 2 * (0.5 + 0.7 * lr(i + 7001, 4));
    FW[i] = 0.25 + 0.5 * lr(i + 7001, 5);
  }
  const finger = (g, a, y) => {
    const f = ((a / (2 * Math.PI) + 1 + 0.004 * Math.sin(y * 60 + g)) % 1) * NF,
      i = (f | 0) % NF,
      c = g * NF + i,
      d = Math.abs(f - (f | 0) - FW[c]);
    return [c, FG[c] * (1 - 0.5 * cl(d * 2))];
  };
  const d = new Float32Array(n),
    moved = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    const k = of[v];
    if (k < 0 || V.brush[v] < 0.99) continue;
    const G = legs[k],
      x = P0[3 * v],
      y = P0[3 * v + 1],
      z = P0[3 * v + 2];
    paw(G, x, y, z, pw);
    const up = ss(-0.6, 0.1, m.nrm[3 * v + 1]);
    let s = O.groove * pw[3] * (1 - pw[4]) * up * ss(0.004, 0.012, pw[1]);
    s += O.slim * gs(y, G.F ? 0.05 : 0.07, G.F ? 0.014 : 0.025) * ss(0.03, 0.04, y);
    if (s > 1e-5) {
      d[v] = s;
      moved[v] = 1;
    }
  }
  F.sink(d);
  if (O.groove > 0) renorm(ctx, (v) => moved[v] && P0[3 * v + 1] < 0.04);
  const L = stock(ctx, F, ZONE.leg, O.legN * F.dense),
    C = ctx.C,
    R = F.rec,
    P = C.pos,
    CC = C.color;
  scatter(
    ctx,
    F,
    L,
    ZONE.leg,
    (v) =>
      of[v] < 0
        ? 0
        : (m.nrm[3 * v + 1] < -0.6 && P0[3 * v + 1] < 0.015 ? 0.3 : 1) * (P0[3 * v + 1] < 0.04 ? O.pawDens : 1),
    400,
  );
  const lenF = curve(O.legLen),
    D2R = Math.PI / 180;
  const soot = pal.leg.map((v) => v * O.soot),
    umber = mix3(pal.leg, pal.under, 0.6),
    toeC = mix3(pal.leg, mix3(pal.under, pal.buff, 0.35), O.toeBrown);
  const foreC = mix3(pal.shoulder, pal.flank, O.legFlank),
    hindC = mix3(pal.haunch, pal.flank, O.hindFlank);
  const ro = new Float64Array(6),
    nb = new Float64Array(11),
    cc = [0, 0, 0],
    col = new Float64Array(15);
  const G_ = C.groom,
    fill =
      O.legFill > 0 && G_?.on && G_.d && G_.len && G_.width && G_.w && G_.gw && G_.rel && G_.d.length === 12 * C.count;
  let carried = 0;
  const grown = NBH.grown > 0.5;
  for (let i = 0; i < L.length; i++) {
    const s = L[i];
    F.take(s);
    rootOf(ctx, s, ro);
    const x = ro[0],
      y = ro[1],
      z = ro[2],
      nx = ro[3],
      ny = ro[4],
      nz = ro[5];
    const t3 = 3 * C.tri[s];
    let li = of[I[t3]];
    if (li < 0) li = of[I[t3 + 1]];
    if (li < 0) li = of[I[t3 + 2]];
    if (li < 0) li = (x > 0 ? 0 : 2) + (z > 0 ? 0 : 1);
    const G = legs[li];
    place(G, x, y, z, pl);
    paw(G, x, y, z, pw);
    const fr = pl[0],
      out = pl[1],
      foot = 1 - ss(0.022, 0.05, pw[1]),
      toe = pw[3],
      crown = pw[4],
      groove = toe * (1 - crown);
    const pick = rnd(s, 41),
      lay = pick < 0.3 ? 1 : pick < 0.8 ? 2 : pick < 0.995 ? 3 : 4;
    const lock = cell(x / 0.003, y / 0.006, z / 0.003, 31, cc);
    const share = F.at(V.brush, s),
      hasN = NBH.at(s, nb) > 0.02;
    const yb = G.F ? 0.185 : 0.165;
    const edge = hasN ? ss(yb - 0.07, yb - 0.01, y + 0.01 * gauss(s, 42)) * O.match : 0;
    let fx = 0.12,
      fy = -1,
      fz = 0;
    if (!G.F && y > G.jnt[1] - 0.01) {
      const k = ss(G.jnt[1] - 0.01, G.jnt[1] + 0.03, y);
      fx = mix(fx, -0.75, k);
      fy = mix(fy, -0.66, k);
    }
    fx -= 0.25 * Math.abs(out) * (1 - foot);
    fx = mix(fx, 1, foot);
    fy = mix(fy, -0.35, foot);
    if (foot > 0) {
      const front = ss(0.7, 1.0, pw[0]);
      fy = mix(fy, -1, front * foot);
      fx = mix(fx, 0.5, front * foot);
    }
    const tc = (Math.floor(cl(pw[2], -0.999, 0.999) * 2) + 0.5) / 2,
      tow = (tc - pw[2]) * 2;
    fz += toe * tow * 0.7 + foot * pw[2] * 0.15;
    let dd = fx * nx + fy * ny + fz * nz;
    fx -= nx * dd;
    fy -= ny * dd;
    fz -= nz * dd;
    let l = hyp(fx, fy, fz);
    if (l < 1e-3) {
      fx = 1;
      fy = 0;
      fz = 0;
      dd = nx;
      fx -= nx * dd;
      fy -= ny * dd;
      fz -= nz * dd;
      l = hyp(fx, fy, fz) || 1;
    }
    fx /= l;
    fy /= l;
    fz /= l;
    if (edge > 0) {
      let gx = nb[5],
        gy = nb[6],
        gz = nb[7];
      dd = gx * nx + gy * ny + gz * nz;
      gx -= nx * dd;
      gy -= ny * dd;
      gz -= nz * dd;
      l = hyp(gx, gy, gz);
      if (l > 1e-6) {
        const e = edge * 0.6;
        fx = mix(fx, gx / l, e);
        fy = mix(fy, gy / l, e);
        fz = mix(fz, gz / l, e);
        l = hyp(fx, fy, fz) || 1;
        fx /= l;
        fy /= l;
        fz /= l;
      }
    }
    const bx = ny * fz - nz * fy,
      by = nz * fx - nx * fz,
      bz = nx * fy - ny * fx;
    const back = cl(-fr),
      joint = gs(y, G.jnt[1], 0.014);
    let len = lenF(y) * O.legLength * (G.F ? 1 : 1.05);
    len *= 1 + O.feather * back * (1 - foot) * (G.F ? 1 : 0.6) * (1 - 0.6 * joint) - 0.12 * cl(fr) * (1 - foot);
    len *= 1 - 0.15 * joint;
    len *= 1 + toe * (0.25 * crown - 0.1 * (1 - crown));
    len *= [0, 0.7, 1, 1.15, 1.3][lay] * Math.exp(0.17 * gauss(s, 43) + 0.08 * lg(lock, 1));
    if (edge > 0 && nb[0] > 0.004)
      len = Math.exp(mix(Math.log(len), Math.log(nb[0] * [0, 0.75, 1, 1.18, 1.4][lay]), edge * 0.8));
    let lace = 0,
      laceD = false;
    if (O.lace > 0 && foot < 0.5) {
      const tp = topAt(s, li, pl[2], y - 0.01),
        [fc, fv] = finger(li, pl[2] + 0.02 * gauss(s, 60), y),
        dz0 = y - 0.01 - tp;
      if (Math.abs(dz0) < 0.06) {
        lace = Math.min(1, O.lace * (1 - ss(0.03, 0.06, Math.abs(dz0))));
        const sh = (fv * (G.F ? 0.024 : 0.032) + 0.006) * O.lace + 0.012 * O.lace * gauss(s, 61);
        laceD = (rnd(s, 62) < 0.75 ? lr(fc + 7001, 8) : rnd(s, 63)) < 1 - ss(-0.012, 0.012, dz0 - sh);
        len *= 1 + lace * (laceD ? 0.1 : (G.F ? 0.25 : 0.4) + 0.3 * lr(fc + 7001, 9)) * (lay === 1 ? 0.3 : 1);
      }
    }
    len = cl(len, 0.003, 0.045);
    let lift =
      (O.legLift +
        6 * ss(0.1, 0.18, y) +
        5 * back * (1 - foot) +
        [0, 5, 0, 3, 10][lay] +
        4 * gauss(s, 44) +
        3 * lg(lock, 2)) *
      D2R;
    lift += toe * (8 * crown - 6 * (1 - crown)) * D2R - 4 * joint * D2R;
    if (edge > 0 && nb[0] > 0.004)
      lift = mix(lift, Math.asin(cl(nb[1] / nb[0], 0.1, 0.7)) * [0, 0.9, 1, 1.15, 1.5][lay], edge * 0.7);
    if (lace > 0) lift += lace * (laceD ? 0 : G.F ? 5 : 8) * D2R;
    lift = cl(lift, 0.06, 0.9);
    const sw = (O.legSwing * gauss(s, 45) + 0.6 * O.legSwing * lg(lock, 3)) * (lay === 4 ? 2.5 : 1);
    const lx = cc[0] * 0.003 - x,
      ly = cc[1] * 0.006 - y,
      lz = cc[2] * 0.003 - z,
      pull = (lx * bx + ly * by + lz * bz) * O.legClump * (0.5 + lr(lock, 4));
    const o = 3 * K * s,
      hgt = len * Math.sin(lift),
      run = len * Math.cos(lift);
    const cs = Math.cos(sw),
      sn = Math.sin(sw),
      dx = fx * cs + bx * sn,
      dy = fy * cs + by * sn,
      dz = fz * cs + bz * sn;
    const bend = ((0.5 * run * run) / 0.03) * (1 - 0.5 * foot);
    for (let k = 0; k < K; k++) {
      const w = k / (K - 1),
        hh = Math.max(0.0003 * w, hgt * (1 - (1 - w) ** 1.5) - bend * w * w * 0.5),
        a = run * w,
        p = pull * w * w;
      P[o + 3 * k] = x + dx * a + nx * hh + bx * p;
      P[o + 3 * k + 1] = y + dy * a + ny * hh + by * p;
      P[o + 3 * k + 2] = z + dz * a + nz * hh + bz * p;
    }
    {
      let qx = nx,
        qy = ny,
        qz = nz - toe * tow * 0.45;
      l = hyp(qx, qy, qz) || 1;
      C.nrm[3 * s] = qx / l;
      C.nrm[3 * s + 1] = qy / l;
      C.nrm[3 * s + 2] = qz / l;
    }
    const yv = y + dy * run * 0.6;
    const top = topAt(s, li, pl[2], yv);
    let w = 1 - ss(top - O.edge, top + O.edge, yv);
    if (grown && hasN && nb[10] > 0.1) w = Math.max(w, ss(0.2, 0.55, nb[10] + 0.2 * (lr(lock, 9) - 0.5)) * O.follow);
    const r = rnd(s, 46) < O.legShare ? lr(lock, 5) : rnd(s, 57);
    const fleck = O.fleck * ss(0.03, 0.08, y) * (G.F ? 1 : 1.3);
    let isD = r < w * (1 - fleck) + (w < 0.02 ? O.stray * ss(top + 0.05 + O.edge, top, yv) : 0);
    if (lace > 0 && rnd(s, 64) < lace && !(grown && hasN && nb[10] > 0.4))
      isD = laceD || (w < 0.02 && rnd(s, 65) < O.stray * ss(top + 0.06, top, yv));
    const hv = Math.exp(O.legVary * gauss(s, 47) + 0.06 * lg(lock, 6));
    let c;
    const near = 1 - ss(0, 0.05, Math.abs(yv - top));
    if (isD) {
      c = mix3(soot, umber, cl(near * 0.5 * rnd(s, 48) + O.brown * rnd(s, 49)));
      if (O.legForm > 0) {
        const fm =
          O.legForm *
          (0.55 * cl(out * 0.8 + fr * 0.5, -1, 1) * (1 - foot) +
            0.5 * joint +
            0.6 * foot * ss(0.0, 0.6, ny) * (1 - groove) -
            0.3 * back * (1 - foot));
        c = [c[0] * (1 + fm), c[1] * (1 + fm), c[2] * (1 + fm)];
      }
      if (foot > 0) c = mix3(c, toeC, foot * ss(0.2, 0.8, pw[0]) * (0.35 + 0.65 * crown) * (0.5 + 0.7 * rnd(s, 50)));
    } else {
      c = G.F ? foreC : hindC;
      c = mix3(c, pal.buff, cl(O.inner * cl(-out) + O.backBuff * back * (G.F ? 1 : 0.7)));
      if (!G.F) c = mix3(c, pal.buff, O.hindBuff);
      c = mix3(c, umber, near * O.smudge * rnd(s, 51) * (1 - 0.6 * lace));
      if (hasN && lum([nb[2], nb[3], nb[4]]) > 0.08)
        c = mix3(c, [nb[2], nb[3], nb[4]], grown ? Math.max(0.6 * O.match, edge * 0.9) : edge * 0.6);
    }
    const griz = G.F ? O.legGriz * 0.4 : O.legGriz,
      banded = !isD && lay >= 2 && rnd(s, 52) < griz;
    const sheen = isD && lay >= 3 && rnd(s, 53) < O.sheen;
    const gv = 1 - (0.2 + 0.4 * O.legForm) * groove;
    for (let k = 0; k < 5; k++) {
      const u = k / 4;
      let g = hv * gv * (0.9 + 0.14 * u) * (lay === 1 ? 0.92 : 1);
      let r0 = c[0] * g,
        g0 = c[1] * g,
        b0 = c[2] * g;
      if (banded) {
        if (k === 3) {
          r0 = mix(r0, pal.tick[0] * 0.8, 0.5);
          g0 = mix(g0, pal.tick[1] * 0.8, 0.5);
          b0 = mix(b0, pal.tick[2] * 0.8, 0.5);
        }
        if (k === 4) {
          r0 = mix(r0, pal.tip[0], 0.7);
          g0 = mix(g0, pal.tip[1], 0.7);
          b0 = mix(b0, pal.tip[2], 0.7);
        }
      }
      if (sheen && k >= 3) {
        const e = k === 4 ? 1.7 : 1.35;
        r0 *= e;
        g0 *= e;
        b0 *= e;
      }
      CC[o + 3 * k] = r0;
      CC[o + 3 * k + 1] = g0;
      CC[o + 3 * k + 2] = b0;
    }
    const aoK = 1 - 0.25 * groove - 0.1 * cl(-out) * ss(0.1, 0.18, y);
    for (let k = 0; k < K; k++) {
      const u = k / (K - 1);
      let ao = mix(0.6, lay >= 3 ? 0.9 : 0.82, u) * aoK;
      if (edge > 0) ao = mix(ao, mix(nb[8], nb[9], u), edge * 0.6);
      C.ao[K * s + k] = ao;
    }
    C.width[s] =
      [0, 1.2, 1, 0.95, 0.8][lay] * (0.8 + 0.4 * rnd(s, 54)) * 2.5e-4 * (1 + 0.5 * lace * (isD ? 0.6 : G.F ? 1 : 1.6));
    C.opacity[s] = 1;
    C.gloss[s] = [0, 0.25, 0.65, 0.95, 0.9][lay] * (0.85 + 0.3 * rnd(s, 55));
    const real = area(C, s);
    R.layer[s] = lay;
    R.lock[s] = 5000000 + (lock & 0xfffff);
    R.white[s] = 0;
    R.dark[s] = isD ? 1 : 0;
    R.griz[s] = isD ? 0 : griz;
    R.depth[s] = Math.max(0.001, lenF(y) * O.legLength * Math.sin(O.legLift * D2R + 0.05));
    R.len[s] = real;
    R.open[s] = cl(
      [0, 0.35, 0.5, 0.65, 0.9][lay] +
        (0.15 + 0.3 * O.legForm) * toe * (crown - 0.5) +
        0.05 * lg(lock, 2) +
        O.legForm * 0.4 * (out * 0.6 - back * 0.5 + joint),
    );
    R.tone[s] = cl(lg(lock, 6) * 0.6, -1, 1);
    if (fill && isD) {
      const q = 12 * s;
      for (let j = 0; j < 12; j++) G_.d[q + j] = 0;
      G_.d[q + 5] = cl(
        O.legFill * (0.55 + 0.2 * lg(lock, 10) + 0.15 * gauss(s, 56) + 0.3 * toe * (crown - 0.5)),
        0.05,
        1,
      );
      G_.d[q + 6] = 1;
      G_.on[s] = 1;
      G_.w[s] = 0;
      G_.gw[s] = 0;
      G_.rel[s] = 0;
      G_.len[s] = real;
    }
  }
  const a1 = fitArea(C, L, area0 * O.legArea, R.len);
  if (fill) for (const s of L) if (G_.on[s]) G_.width[s] = C.width[s];
  skin(ctx, F, L, ZONE.leg, 0.75);
  if (O.carryUp > 0)
    for (let s = 0; s < C.count; s++) {
      if (R.zone[s] !== ZONE.body) continue;
      const v = I[3 * C.tri[s]],
        li = of[v];
      if (li < 0 || wt[v] < 0.6) continue;
      const o = 3 * K * s,
        x = P[o],
        y = P[o + 1],
        z = P[o + 2];
      if (y > 0.25) continue;
      if (TOP[v] < y - 0.06) continue;
      place(legs[li], x, y, z, pl);
      const tp = topAt(s, li, pl[2], y),
        w = (1 - ss(tp - O.edge, tp + O.edge, y - 0.008)) * O.carryUp;
      let on =
        w > 0 &&
        (rnd(s, 58) < O.legShare ? lr(cell(x / 0.003, y / 0.006, z / 0.003, 31, cc), 5) : rnd(s, 46)) <
          w * (1 - O.fleck);
      if (O.lace > 0 && O.carryUp >= 1) {
        const dz0 = y - 0.01 - tp,
          [fc, fv] = finger(li, pl[2] + 0.02 * gauss(s, 60), y),
          lace = Math.min(1, O.lace * (1 - ss(0.03, 0.06, Math.abs(dz0))));
        if (lace > 0 && rnd(s, 64) < lace)
          on =
            (rnd(s, 62) < 0.65 ? lr(fc + 7001, 8) : rnd(s, 63)) <
            1 - ss(-0.012, 0.012, dz0 - (fv * 0.024 + 0.006) * O.lace - 0.012 * O.lace * gauss(s, 61));
      }
      if (!on) continue;
      const c = mix3(soot, umber, 0.05 + 0.3 * rnd(s, 48)),
        hv = Math.exp(O.legVary * gauss(s, 47));
      for (let k = 0; k < K; k++) for (let j = 0; j < 3; j++) CC[o + 3 * k + j] = c[j] * hv * (0.9 + 0.035 * k);
      if (s < ctx.nc0) ctx.own[s] = 1;
      R.dark[s] = 1;
      carried++;
    }
  F.brush = {
    ...(F.brush || {}),
    sock: (x, y, z) => {
      const G = legs[(x > 0 ? 0 : 2) + (z > 0 ? 0 : 1)],
        p = place(G, x, y, z, [0, 0, 0]);
      return sockW(G, x, y, z, p);
    },
  };
  return { n: L.length, area0: +area0.toFixed(3), area: +a1.toFixed(3), carried, beside: +NBH.grown.toFixed(2) };
}
