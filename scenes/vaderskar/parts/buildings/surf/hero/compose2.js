import { rnd, cl, ss, mix, nz } from './noise.js';
import { pieces, move, raster, blur, shadow, floored } from './raster.js';
import { canvas, over, gain, inSun, topAt, fill, mean, total } from './compose.js';

function hold(M, target, mask) {
  if (!target) return;
  const { s, n } = total(M.add, M.ID, mask);
  if (!n) return;
  const g = s.map((v, a) => target[a] / Math.max(v / n, 1e-5));
  for (let k = 0; k < M.ID.length; k++) if (M.ID[k] >= 0) gain(M, k, g[0], g[1], g[2]);
}

function means(M, mask) {
  const m = [0, 0, 0],
    d = [0, 0, 0];
  let n = 0;
  for (let k = 0; k < M.ID.length; k++)
    if (M.ID[k] >= 0 && mask(k)) {
      n++;
      for (let a = 0; a < 3; a++) {
        m[a] += M.mul[k * 3 + a];
        d[a] += M.add[k * 3 + a];
      }
    }
  return { mul: m.map((v) => v / Math.max(n, 1)), add: d.map((v) => v / Math.max(n, 1)) };
}

const DAMP = [0.05, 0.038, 0.026];

export function wall2(g, pid, P, C, sun, base) {
  const S = pieces(g, pid, P, (m, md) => m === 1 && md === 0);
  const L = inSun(P, sun),
    lit = L[2] > 0.05,
    seed = C.seed || 1,
    maxFoot = C.maxFoot ?? 0.3;
  const B = [];
  for (const p of S.list) {
    if (p.z1 < -0.08 || p.z0 > 0.1 || p.cx < -0.05 || p.cx > P.w + 0.05 || p.w > 0.6) {
      p.skip = true;
      continue;
    }
    let b = B.find((b) => b.seed === p.seed && Math.abs(b.cx - p.cx) < 0.3 && p.y0 < b.y1 + 0.05 && p.y1 > b.y0 - 0.05);
    if (!b) {
      b = { seed: p.seed, ps: [], x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, cx: p.cx, cover: false };
      B.push(b);
    }
    b.ps.push(p);
    p.b = b;
    b.x0 = Math.min(b.x0, p.x0);
    b.x1 = Math.max(b.x1, p.x1);
    b.y0 = Math.min(b.y0, p.y0);
    b.y1 = Math.max(b.y1, p.y1);
    b.cx = (b.x0 + b.x1) / 2;
    if (p.aux > 0.9) {
      b.cover = true;
      b.f0 = Math.min(b.f0 ?? 9, p.x0);
      b.f1 = Math.max(b.f1 ?? -9, p.x1);
    }
  }
  B.sort((a, b) => a.cx - b.cx);
  const K = C.k ?? 1,
    R = C.relief ?? 1,
    pitch = (P.prof && P.prof[0]) || 0.2,
    nb = Math.max(1, Math.round(P.w / pitch));
  const G = [];
  for (let i = 0, gi = 0; i <= nb + 1; gi++) {
    const len = (C.glen || 3) + Math.floor(Math.pow(rnd(gi, 1, seed), 1.5) * (C.gspan || 7)),
      r = (k) => rnd(gi, k, seed + 100);
    const apart = r(2) < 0.45,
      v = apart ? (r(3) < 0.5 ? -1 : 1) * (0.6 + 0.4 * r(4)) : (r(4) - 0.5) * 0.7;
    const q = {
      v,
      hue: r(5) * 2 - 1,
      tilt: r(6) * 2 - 1,
      wet: 0.8 + 0.4 * r(7),
      j: 0.7 + 0.6 * r(8),
      shel: r(9) * 2 - 1,
    };
    for (let j = 0; j < len; j++) G[i++] = q;
  }
  {
    let s = 0;
    for (let i = 0; i < nb; i++) s += G[i].v;
    s /= nb;
    for (const q of new Set(G)) q.v -= s;
  }
  const wets = C.wet || [];
  const tall = new Set(wets.map((q, i) => Math.floor((q[0] + (rnd(i, 9, seed) - 0.5) * q[1]) / pitch)));
  const runs = (C.runs || []).slice();
  for (const o of P.ops || [])
    if (o.kind === 'window') {
      const s = C.sill ?? 0.7;
      runs.push([o.x0 - 0.02, o.y0, 1.0, s, 2], [o.x1 + 0.02, o.y0, 0.7, s * 0.6, 1]);
    }
  B.forEach((b, i) => {
    const r = (k) => rnd(i, k, seed),
      col = cl(Math.floor(b.cx / pitch), 0, nb),
      q = G[col];
    b.i = i;
    b.g = q;
    if (b.f0 === undefined) {
      b.f0 = b.x0;
      b.f1 = b.x1;
    }
    b.z = 0;
    b.reach = 0;
    for (const z of C.zones || []) {
      const rim = Math.min(b.cx - z[0], z[1] - b.cx);
      if (rim < -pitch * 0.5 || (rim < 0 && r(20) < 0.6)) continue;
      if (z[2] > b.z) {
        b.z = z[2];
        b.reach = (z[3] ?? 1.4) * (0.6 + 0.4 * cl(rim / 0.4)) * q.wet * (0.75 + 0.45 * r(21));
      }
    }
    const amp = 0.7 + 0.5 * b.z;
    b.tone = (q.v * (C.grp ?? 0.07) * amp + (r(1) - 0.5) * 2 * (C.own2 ?? 0.05) * amp) * K;
    b.fade = (q.v * 0.22 * amp + (r(2) - 0.5) * 0.3) * (C.fadeK ?? 1) + (b.cover ? 0.06 : 0);
    b.hue = q.hue * 0.6 + (r(22) - 0.5) * 0.8;
    b.worn = b.z > 0 ? (r(3) < 0.5 ? 0.7 + 0.3 * r(23) : 0.15 + 0.25 * r(23)) * b.z : 0;
    b.edgeW = (0.3 + 0.7 * r(24)) * (0.6 + 0.8 * b.z);
    b.tilt = (q.tilt * 0.5 + (r(4) - 0.5)) * (0.5 + 0.6 * b.z);
    b.shel = 0.35 + 0.15 * q.shel + 0.15 * r(25);
    let tide = (C.tide ?? 0.22) * (0.7 + 0.6 * r(6));
    for (const [c, hw, hh] of wets) {
      const d = Math.abs(b.cx - c) / hw;
      if (d < 1.4) tide = Math.max(tide, hh * (1 - 0.45 * d * d) * q.wet * (0.7 + 0.55 * r(26)));
    }
    if (tall.has(col) && !b.cover) tide = Math.max(tide, 0.4) * (C.tallK ?? 1.5);
    b.tide = Math.min(tide, Math.max(0.25, (b.y1 - b.y0) * 0.45));
    b.grey = (C.grey ?? 0.3) * (0.4 + 1.2 * r(27));
    for (const z of C.greys || [])
      if (b.cx >= z[0] && b.cx <= z[1]) b.grey = Math.max(b.grey, z[2] * (0.6 + 0.6 * r(28)));
    b.deep = cl(0.45 + 0.5 * r(8) * (0.5 + b.z)) * (C.jvar ?? 1) * q.j + (1 - (C.jvar ?? 1)) * 0.6;
    b.o = r(9) * 8;
    b.o2 = r(10) * 8;
    b.run = null;
    for (const [x, y, len, amt, cnt = 2] of runs) {
      const d = (b.cx - x) / pitch;
      if (d < -0.5 || d > cnt - 0.5) continue;
      const j = Math.max(0, Math.round(d)),
        l = len * (j ? 0.4 + 0.3 * r(29) : 1) * (b.cover ? 0.8 : 1);
      b.run = [y, l, amt * (j ? 0.75 : 1)];
    }
    if (b.cover) {
      let out = (r(11) - 0.5) * 0.004,
        kick = 0;
      if (r(13) < (0.03 + 0.25 * b.z) * (C.kick ?? 1)) {
        out += (0.005 + 0.008 * r(14)) * R;
        kick = (0.008 + 0.015 * r(15)) * R * b.z;
      }
      for (const pr of C.proud || [])
        if (Math.abs(b.cx - pr[0]) < 0.12) {
          out = pr[1];
          kick = pr[2] || 0;
        }
      const tw = (r(16) - 0.5) * 0.05 * (0.4 + b.z) * R;
      for (const p of b.ps)
        move(
          g,
          P,
          S,
          p,
          (o) => {
            const t = cl((o[1] - b.y0) / Math.max(b.y1 - b.y0, 0.1));
            o[2] += out + kick * (1 - t) * (1 - t) + (o[0] - b.cx) * tw;
          },
          -tw,
          0,
        );
    }
  });
  const M = canvas(P, C.ppm || 96);
  raster(g, S, M);
  const { w, h, ppm, Z, ID } = M;
  const foot = new Float32Array(w),
    head = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const x = M.x0 + (i + 0.5) / ppm;
    head[i] = topAt(P, x);
    if (P.footAt) foot[i] = P.footAt(cl(x, 0, P.w));
    else {
      for (let j = 0; j < h; j++)
        if (ID[j * w + i] >= 0) {
          foot[i] = M.y0 + j / ppm;
          break;
        }
      if (foot[i] > maxFoot) foot[i] = 0;
    }
  }
  const Zf = floored(Z, -0.02);
  const Ls = [L[0], L[1] * 0.6, Math.max(L[2], Math.abs(L[0]) / (C.maxSlope ?? 1.6))];
  const sh = lit ? shadow(Zf, w, h, ppm, Ls, 0.2, 0.004) : null;
  const slope = Math.abs(L[0]) / Math.max(L[2], 0.15);
  const tiltK = (lit ? cl(0.06 / Math.max(slope, 0.3), 0.02, 0.1) : 0.12) * R;
  const own = C.own,
    chalkC = C.chalkC,
    woodC = C.woodC,
    chalkK = C.chalk ?? 0.35,
    wearK = C.wear ?? 1,
    dampK = C.damp ?? 1;
  const e1 = Math.max(1, Math.round(0.02 * ppm)),
    edgeW = C.edgeW ?? 0.02,
    edgeK = C.edge ?? 0.5,
    wearA = C.wearA ?? 0.7,
    shelK = C.shelK ?? 1,
    runK = C.runK ?? 1,
    chkK = C.chkK ?? 1,
    gk = K * (C.grain ?? 1);
  const tmp = [0, 0, 0];
  const tint = (c, k) => {
    tmp[0] = c[0] * k;
    tmp[1] = c[1] * k;
    tmp[2] = c[2] * k;
    return tmp;
  };
  const paintRow = (j) => {
    const y = M.y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        id = ID[k];
      if (id < 0) continue;
      const b = S.list[id].b,
        x = M.x0 + (i + 0.5) / ppm;
      const bw = Math.max(b.f1 - b.f0, 0.03),
        u = cl((x - b.f0) / bw),
        edge = Math.min(u, 1 - u) * bw;
      const up = y - Math.max(foot[i], b.y0 > maxFoot ? foot[i] : b.y0),
        dn = head[i] - y;
      const fib = nz(0, x * 16 + b.o, y * 0.9 + b.o2),
        fib2 = nz(1, x * 30 + b.o2, y * 2.2 + b.o),
        slow = nz(2, x * 5 + b.o, y * 1.2 + b.o);
      const finger = nz(1, x * 22 + b.o * 2, b.o2);
      if (own) over(M, k, own, 1);
      const shelter = 1 - ss(b.shel * 0.5, b.shel * 1.5, dn + (finger - 0.5) * 0.25);
      const tone = 1 + b.tone,
        hk = (C.hue ?? 0.08) * b.hue;
      gain(
        M,
        k,
        tone * (1 - 0.08 * shelter * shelK),
        tone * (1 + hk) * (1 - 0.14 * shelter * shelK),
        tone * (1 + hk * 0.6) * (1 - 0.13 * shelter * shelK),
      );
      const open = ss(0.15, 0.9, up) * (1 - shelter);
      const ch = cl(
        chalkK * (0.35 + 0.8 * open) +
          b.fade * K * (0.4 + 0.6 * open) +
          b.z * 0.15 +
          (fib - 0.5) * 0.22 +
          (slow - 0.5) * 0.15,
      );
      over(M, k, chalkC, ch * 0.7);
      const f = fib * 0.45 + fib2 * 0.3 + slow * 0.25;
      let wa = b.worn * (1 - ss(b.reach * 0.35, b.reach, up + (finger - 0.5) * 0.4)) * 0.7;
      wa = Math.max(wa, b.grey * (1 - ss(0.02, 0.16 + 0.3 * b.grey, up + (finger - 0.5) * 0.22)));
      wa = cl(wa * wearK, 0, 0.9);
      let wm = 0;
      if (wa > 0.02) {
        const t = 1 - wa * 0.7;
        wm = ss(t - 0.08, t + 0.14, f) * wearA;
      }
      if (b.cover && edge < edgeW) {
        const seg = ss(0.4, 0.65, nz(2, b.o * 3 + (u > 0.5 ? 4 : 0), y * 1.4));
        wm = Math.max(
          wm,
          cl(edgeK * b.edgeW) *
            (1 - ss(edgeW * 0.3, edgeW, edge + (fib2 - 0.5) * edgeW * 0.6)) *
            seg *
            (0.6 + 0.6 * (1 - ss(0, 1.5, up))),
        );
      }
      if (wm > 0) over(M, k, tint(C.edgeC && wa < 0.1 ? C.edgeC : woodC, 0.85 + 0.3 * fib2), wm);
      gain(M, k, 1 + (fib - 0.5) * 0.12 * gk + (fib2 - 0.5) * 0.1 * gk);
      if (b.run) {
        const top = b.run[0] == null ? head[i] : b.run[0],
          d = top - y,
          len = b.run[1] * (0.7 + 0.5 * finger);
        if (d > -0.02 && d < len) {
          const st =
            b.run[2] *
            runK *
            (1 - ss(0, len, d)) *
            (b.run[0] == null ? 1 : ss(-0.02, 0.15, d)) *
            (0.55 + 0.7 * fib) *
            (0.5 + 0.5 * Math.sin(Math.PI * u));
          gain(M, k, 1 - 0.28 * st, 1 - 0.32 * st, 1 - 0.32 * st);
        }
      }
      const dh = b.tide * (0.8 + 0.4 * finger);
      const dm = (1 - ss(dh * 0.25, dh, up)) * Math.min(1.2, dampK);
      if (dm > 0) {
        const s = dm * (0.75 + 0.4 * fib);
        gain(M, k, 1 - 0.36 * s, 1 - 0.33 * s, 1 - 0.31 * s);
        over(M, k, DAMP, 0.14 * s);
      }
      if (bw > 0.08) {
        const seg = Math.floor((y + b.o) / 0.8),
          cf = (y + b.o) / 0.8 - seg;
        if (rnd(b.i, seg, seed + 40) < (0.04 + 0.35 * b.z) * chkK) {
          const cx = 0.25 + 0.5 * rnd(b.i, seg, seed + 41),
            len = 0.3 + 0.5 * rnd(b.i, seg, seed + 42),
            t = cf / len;
          if (t < 1) {
            const wd = 0.004 * Math.sin(t * Math.PI) + 0.002;
            const c = 1 - ss(wd * 0.5, wd + 0.007, Math.abs((u - cx) * bw + (fib - 0.5) * 0.006));
            gain(M, k, 1 - 0.35 * c);
            M.ao[k] *= 1 - 0.3 * c;
          }
        }
      }
      const run = Math.floor((y + b.o * 3) / (0.6 + 0.7 * rnd(b.i, 20, seed)));
      const jd = cl(b.deep * (0.6 + 0.75 * rnd(b.i, run, seed + 50)) * (0.78 + 0.45 * b.z), 0, 1.2) * R;
      M.sx[k] = b.tilt * tiltK + (fib - 0.5) * 0.05 * R * (0.5 + b.z);
      M.sy[k] = (nz(0, b.o2 * 3, y * 0.7) - 0.5) * tiltK;
      M.ex[k] = cl((C.j0 ?? 0.25) + 0.4 * jd);
      if (sh) M.sh[k] = 1 - (1 - sh[k]) * cl(jd) * (C.shK ?? 0.85);
      let near = 0;
      if (!b.cover)
        for (let d = 1; d <= e1; d++) {
          const a = i - d >= 0 ? ID[k - d] : -1,
            c = i + d < w ? ID[k + d] : -1;
          if ((a >= 0 && S.list[a].b.cover) || (c >= 0 && S.list[c].b.cover)) {
            near = 1 - (d - 1) / e1;
            break;
          }
        }
      M.ao[k] *= 1 - 0.4 * near * cl(jd);
      if (own) gain(M, k, 1 - (C.line ?? 0.25) * near * cl(jd));
    }
  };
  for (let j = 0; j < h; j++) paintRow(j);
  const open = (k) => M.y0 + (Math.floor(k / w) + 0.5) / ppm - foot[k % w] > 0.8;
  if (own) hold(M, C.hold, open);
  else if (C.keepMean) M.keep = { now: means(M, open), was: C.keepMean };
  mean(M);
  fill(M);
  M.kind = 1;
  M.boards = B;
  M.foot = foot;
  return M;
}

export function tiles2(g, pid, P, C, sun, base) {
  const S = pieces(g, pid, P, (m, md) => m === 4 && md === 0);
  const seed = C.seed || 3,
    [pw, chh] = P.prof;
  const nx = Math.round(P.w / pw),
    ny = Math.round(P.h / chh);
  const T = [];
  const st = C.st ?? 1;
  const ds = C.ds ?? 1,
    drift = (x0, y) => {
      const x = x0 / st;
      return (
        nz(2, x * 1.1 * ds + seed * 1.7, y * 1.0 * ds + seed) * 0.55 +
        nz(0, x * 2.6 * ds + seed, y * 2.3 * ds + 3) * 0.45
      );
    };
  const colony = (x, y) => {
    let z = 0;
    for (const [a, b, r, k] of C.patches || [])
      z = Math.max(
        z,
        k *
          (1 -
            ss(
              r * 0.25,
              r,
              Math.hypot((x - a * P.w) / st, (y - b * P.h) * 1.15) + (nz(2, x * 1.8, y * 1.8 + 9) - 0.5) * r * 0.9,
            )),
      );
    return z;
  };
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * pw,
        y = (j + 0.5) * chh,
        r = (k) => rnd(i, j, seed * 31 + k);
      const col = colony(x, y),
        loose = r(7) < (C.loose ?? 0.3) * col;
      const odd = r(16) < (C.odd ?? 0.03);
      T.push({
        i,
        j,
        odd,
        vary: (r(1) - 0.5) * (C.vary ?? 0.14) - (odd ? (C.oddK ?? 0.3) : 0),
        tone: (r(8) - 0.5) * (C.con ?? 0.12),
        hue: r(9) - 0.5,
        tu: r(10) - 0.5,
        tv: r(11) - 0.5,
        lift: loose ? 0.01 + 0.015 * r(12) : 0.004 * r(12),
        slip: (r(14) - 0.5) * 0.012 + (loose && r(13) < 0.3 ? 0.03 : 0),
        jd: 0.6 + 0.5 * rnd(Math.floor((i + j * 2) / 3), j, seed + 9),
        o: r(15) * 8,
      });
    }
  const R = C.relief ?? 1;
  for (const p of S.list) {
    const i = cl(Math.floor(p.u / pw), 0, nx - 1),
      j = cl(Math.floor(p.v / chh), 0, ny - 1),
      t = T[j * nx + i];
    p.t = t;
    if (p.aux === 0) t.y0 = p.y0;
  }
  for (const p of S.list) {
    const t = p.t,
      y0 = t.y0 ?? t.j * chh,
      cx = (t.i + 0.5) * pw;
    const lift = t.lift * R,
      slip = (t.j > 0 ? t.slip : Math.min(t.slip, 0.02)) * R,
      tw = t.tu * 0.05 * R;
    move(g, P, S, p, (o) => {
      const f = cl((o[1] - y0) / chh);
      o[2] += lift * (1 - f) + (o[0] - cx) * tw;
      o[1] -= slip * (1 - f * 0.7);
    });
  }
  const M = canvas(P, C.ppm || 96);
  raster(g, S, M);
  const { w, h, ppm, Z, ID } = M;
  const Zf = floored(Z, 0);
  const B1 = blur(Zf, w, h, 0.08 * ppm),
    B2 = blur(Zf, w, h, 0.2 * ppm);
  const keep = C.keep ?? 0.05,
    clay = C.clayC,
    paleC = C.paleC,
    skinC = C.skinC,
    skin2 = C.skin2 || C.skinC,
    lichC = C.lichC,
    lich2 = C.lich2 || C.lichC;
  const fs = C.fine ?? 1,
    soft = C.soft ?? 0.1,
    skinA = C.skinA ?? 0.85,
    lichK = C.lich ?? 0.3,
    lichA = C.lichA ?? 0.7;
  const c = [0, 0, 0];
  if (C.v3) {
    const run = C.run ?? 2;
    for (const t of T) {
      const x = (t.i + 0.5) * pw,
        y = (t.j + 0.5) * chh,
        r = (k) => rnd(t.i, t.j, seed * 31 + k);
      const gi = Math.floor((t.i + Math.floor(rnd(t.j, 0, seed + 78) * run)) / run);
      const grp = rnd(gi, t.j, seed + 77) - 0.5;
      const d = (drift(x, y) - 0.5) * 1.7;
      t.skin = cl(
        C.cover + d * (C.drift ?? 0.25) + grp * (C.grp ?? 0.4) + t.vary + (1 - ss(0, 0.5, y / P.h)) * (C.low ?? 0.06),
        0.05,
        0.95,
      );
      t.la = cl(lichK * ((C.lich0 ?? 0.12) + 1.2 * colony(x, y)) * (0.3 + 1.4 * rnd(gi, t.j, seed + 79)));
      t.pl = cl(0.5 * r(21) + 0.5 * rnd(gi, t.j, seed + 80));
      t.tone += (rnd(gi, t.j, seed + 81) - 0.5) * (C.con ?? 0.12);
      t.sp = r(22);
      t.flow = (rnd(gi, t.j, seed + 82) - 0.35) * 0.9;
    }
  }
  const paintRow = (j) => {
    const y = M.y0 + (j + 0.5) / ppm,
      low = 1 - ss(0.0, 0.5, y / P.h);
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        id = ID[k];
      if (id < 0) continue;
      const t = S.list[id].t,
        x = M.x0 + (i + 0.5) / ppm;
      const pan = cl(0.5 - (Zf[k] - B1[k]) / 0.035),
        f = cl((y - (t.y0 ?? t.j * chh) + t.slip * R) / chh);
      const qx = x / st;
      if (C.v3) {
        const n1 = nz(2, qx * 6 + t.o * 3, y * 8 + t.o),
          n2 = nz(1, qx * 13 + t.o, y * 16 + t.o * 2),
          n3 = nz(3, qx * 5 + t.o, y * 6 + 2);
        const tn = (1 + t.tone) * (0.9 + 0.2 * n2);
        for (let a = 0; a < 3; a++) c[a] = mix(clay[a], paleC[a], t.pl * 0.8) * tn;
        c[1] *= 1 + 0.12 * t.hue;
        const ord =
          0.5 + (n1 * 0.5 + n2 * 0.3 + n3 * 0.2 - 0.5) * 1.7 + (C.panK ?? 0.1) * (pan - 0.5) + t.flow * (0.5 - f);
        const sk = ss(1 - t.skin - soft, 1 - t.skin + soft, ord) * skinA;
        const sv = 1 + (n1 - 0.5) * (C.sv ?? 0.28) + t.tone;
        for (let a = 0; a < 3; a++) c[a] = mix(c[a], mix(skinC[a], skin2[a], t.sp) * sv, sk);
        if (t.la > 0.02) {
          const lf = 0.5 + (n3 * 0.5 + n1 * 0.3 + n2 * 0.2 - 0.5) * 1.7 + 0.08 * (0.5 - pan);
          const lc = ss(1 - t.la - 0.08, 1 - t.la + 0.12, lf);
          for (let a = 0; a < 3; a++) c[a] = mix(c[a], mix(lichC[a], lich2[a], t.pl) * (0.9 + 0.2 * n2), lc * lichA);
          M.ex[k] = lc * 0.6;
        }
      } else {
        const n1 = nz(2, qx * 7 * fs + seed, y * 6.5 * fs + 1.3),
          n2 = nz(1, qx * 15 * fs + 4, y * 14 * fs + t.o * 0.3),
          n3 = nz(3, qx * 5 * fs + 2, y * 5 * fs);
        const d = (drift(x, y) - 0.5) * 1.7;
        const skin = cl(C.cover + d * (C.drift ?? 0.4) + t.vary + low * (C.low ?? 0.06));
        const pl = ss(0.3, 0.75, nz(0, qx * 3.5 + 6, y * 3.5 + seed) + t.hue * 0.4);
        const tn = (1 + t.tone) * (0.9 + 0.2 * n2);
        for (let a = 0; a < 3; a++) c[a] = mix(clay[a], paleC[a], pl * 0.8) * tn;
        c[1] *= 1 + 0.15 * t.hue;
        const ord = 0.5 + (n1 * 0.5 + n2 * 0.28 + n3 * 0.22 - 0.5) * 1.8 + (C.panK ?? 0.1) * (pan - 0.5);
        const sk = ss(1 - skin - soft, 1 - skin + soft, ord) * skinA;
        const sv = 1 + (n1 - 0.5) * (C.sv ?? 0.28),
          sp2 = ss(0.35, 0.65, nz(1, qx * 2.2 + 8, y * 2.2));
        for (let a = 0; a < 3; a++) c[a] = mix(c[a], mix(skinC[a], skin2[a], sp2) * sv, sk);
        const col = colony(x, y),
          la = cl(lichK * ((C.lich0 ?? 0.12) + 1.5 * col)) * (t.odd ? 0.3 : 1);
        if (la > 0.02) {
          const lf = nz(3, qx * 5 * fs + 5, y * 5 * fs + 2) * 0.5 + n1 * 0.2 + nz(0, qx * 8 * fs + 1, y * 8 * fs) * 0.3;
          const lc = ss(1 - la - 0.08, 1 - la + 0.12, 0.5 + (lf - 0.5) * 1.7 + 0.06 * (0.5 - pan));
          const sp = ss(0.4, 0.6, nz(0, qx * 2.5 + 5, y * 2.5));
          for (let a = 0; a < 3; a++) c[a] = mix(c[a], mix(lichC[a], lich2[a], sp) * (0.88 + 0.24 * n2), lc * lichA);
          M.ex[k] = lc * 0.6;
        }
      }
      over(M, k, c, 1 - keep);
      const amp = (C.tilt ?? 0.08) * R;
      M.sx[k] = t.tu * amp;
      M.sy[k] = t.tv * amp;
      const cav = cl((B2[k] - Zf[k]) / 0.03 + (B1[k] - Zf[k]) / 0.03);
      M.ao[k] = 1 - cl((0.4 * cav + 0.35 * ss(0.7, 1.0, f)) * t.jd * (C.occ ?? 0.7), 0, 0.7);
    }
  };
  for (let j = 0; j < h; j++) paintRow(j);
  hold(M, C.hold);
  if (C.amp) {
    mean(M);
    const mu = M.mean;
    for (let k = 0; k < ID.length; k++)
      if (ID[k] >= 0)
        for (let a = 0; a < 3; a++) M.add[k * 3 + a] = Math.max(0, mu[a] + (M.add[k * 3 + a] - mu[a]) * C.amp);
  }
  mean(M);
  fill(M);
  M.kind = 2;
  return M;
}

export function sheetLayout(P, C) {
  const ns = Math.max(3, Math.round(P.w / 1.0)),
    sw = P.w / ns,
    per = 5,
    pw = sw / per;
  const lap = P.h * 0.56,
    cap = 0.22,
    ncap = Math.max(1, Math.round(P.w / 2));
  const rows = [0.1, lap * 0.5, lap + 0.07, (lap + P.h - cap) / 2, P.h - cap - 0.14];
  if (C.v3) rows.pop();
  return { ns, sw, per, pw, lap, cap, capY: P.h - cap, ncap, cl: P.w / ncap, dep: C.dep ?? 0.009, over: 0.07, rows };
}

export const rib2 = (f) => {
  const d = Math.abs(f - Math.round(f));
  return 1 - ss(0.1, 0.3, d);
};
export const lapAt = (Lo, s) => Lo.lap + (rnd(s, 1, 7) - 0.5) * 0.02;
export const eaveAt = (Lo, s) => -Lo.over + (rnd(s, 2, 7) - 0.5) * 0.012;
export function sheetZ(Lo, s, up, x, y, C) {
  const u = (x - s * Lo.sw) / Lo.sw,
    key = s * 2 + up;
  let z = rib2(x / Lo.pw) * Lo.dep;
  if (s > 0) z += 0.007 * (1 - ss(0, 0.45, u));
  if (up) z += 0.004 + 0.009 * (1 - ss(Lo.lap, Lo.lap + 1.0, y));
  z += (nz(0, x * 1.2 + key * 3.1, y * 1.0 + key) - 0.5) * 0.005 * Math.sin(Math.PI * cl(u));
  for (const [dx, dy, r, d] of C.dents || []) {
    if (Math.abs(x - dx) > r * 1.7) continue;
    const q = Math.hypot(x - dx, (y - dy) * 1.3) / r;
    if (q < 1.6) z -= d * Math.exp(-q * q * 1.5);
  }
  return z;
}

export function hasScrew(Lo, ci, r) {
  return r === 0 || r === 2 ? true : (ci + r) % 2 === 0;
}

export function metal2(P, C, sun) {
  const Lo = sheetLayout(P, C),
    M = canvas(P, C.ppm || 128, 0.12);
  const { w, h, ppm } = M,
    n = w * h;
  M.Z = new Float32Array(n);
  M.ID = new Int32Array(n);
  const paint = C.paint,
    faded = C.faded,
    grime = C.grime || [0.5, 0.09, 0.06],
    rust = C.rust || [0.55, 0.13, 0.05];
  const W = C.wx ?? 1,
    c = [0, 0, 0];
  const put = (col, t) => {
    if (t <= 0) return;
    t = cl(t);
    c[0] = mix(c[0], col[0], t);
    c[1] = mix(c[1], col[1], t);
    c[2] = mix(c[2], col[2], t);
  };
  const dirtL = C.dirt || [],
    runL = C.runs || [],
    screwC = [0.2, 0.05, 0.04],
    capC = [0.25, 0.06, 0.045];
  const colS = new Int32Array(w),
    colI = new Int32Array(w),
    colL = new Float64Array(w),
    colR = new Float64Array(w);
  for (let i = 0; i < w; i++) {
    const x = M.x0 + (i + 0.5) / ppm;
    colS[i] = cl(Math.floor((x + Lo.pw * 0.3) / Lo.sw), 0, Lo.ns - 1);
    colL[i] = lapAt(Lo, colS[i]);
    colI[i] = Math.floor(x / Lo.pw);
    colR[i] = rib2(x / Lo.pw);
  }
  const nk = Lo.ns * 2,
    kF = [],
    kX = [],
    kY = [];
  for (let key = 0; key < nk; key++) {
    kF.push((C.fade && C.fade[key]) ?? rnd(key, 3, 5));
    kX.push((rnd(key, 5, 3) - 0.5) * (C.tilt ?? 0.012));
    kY.push((rnd(key, 6, 3) - 0.5) * (C.tilt ?? 0.012));
  }
  const paintRow = (j) => {
    const y = M.y0 + (j + 0.5) / ppm;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        x = M.x0 + (i + 0.5) / ppm;
      const s = colS[i],
        lapY = colL[i],
        up = y > lapY ? 1 : 0;
      const ci = colI[i],
        rb = colR[i],
        pan = 1 - rb,
        key = s * 2 + up;
      const streak = nz(0, x * 6 + key, y * 0.4 + key * 1.7),
        broad = nz(2, x * 0.8 + key * 2.3, y * 0.6),
        fine = nz(1, x * 12, y * 12);
      const toCap = Lo.capY - y;
      let rough = 0.66,
        ao = 1,
        sx = 0,
        sy = 0,
        dk = 1;
      if (toCap < 0) {
        const e = -toCap,
          seg = cl(Math.floor(x / Lo.cl), 0, Lo.ncap - 1),
          cs = x - seg * Lo.cl;
        const fd = 0.5 + (rnd(seg, 5, 9) - 0.5) * 0.3;
        for (let a = 0; a < 3; a++) c[a] = mix(paint[a], faded[a], fd) * (0.98 + 0.04 * fine);
        dk *= 1 + (C.v3 ? 0.02 : 0.08) * (1 - ss(0, 0.03, e));
        if (seg > 0) dk *= 1 - (C.v3 ? 0.15 : 0.3) * (1 - ss(0.004, 0.016, cs));
        const fx = (Math.floor(x / (Lo.pw * 2)) + 0.5) * Lo.pw * 2,
          d = Math.hypot(x - fx, e - 0.06);
        put(capC, (1 - ss(0.01, 0.02, d)) * (C.v3 ? 0.25 : 0.6));
        sy = (rnd(seg, 6, 9) - 0.5) * (C.v3 ? 0.04 : 0.02);
      } else {
        const fd = kF[key];
        const ch = cl(0.45 + (fd - 0.5) * (C.fadeK ?? 0.5) + (broad - 0.5) * 0.15 + (streak - 0.5) * 0.06 + rb * 0.05);
        for (let a = 0; a < 3; a++) c[a] = mix(paint[a], faded[a], ch) * (0.98 + 0.04 * fine);
        rough = mix(0.62, 0.72, ch);
        const chan = rnd(ci, up, 21),
          edgeD = up ? y - lapY : y + Lo.over;
        let dirt = (1 - ss(0, 0.25 + 0.5 * chan, edgeD)) * pan * (0.1 + 0.2 * chan) * (0.6 + 0.6 * streak);
        for (let n = 0; n < dirtL.length; n++) {
          const D = dirtL[n],
            dx = D[0],
            hw = D[1],
            len = D[2],
            kk = D[3];
          dirt +=
            kk *
            (1 - ss(hw * 0.3, hw, Math.abs(x - dx))) *
            (1 - ss(0, len * (0.5 + chan), y)) *
            (0.3 + 0.7 * pan) *
            (0.6 + 0.6 * streak);
        }
        put(grime, cl(dirt) * 0.4 * W);
        rough = mix(rough, 0.8, cl(dirt) * 0.5);
        let ru = 0;
        for (let n = 0; n < runL.length; n++) {
          const Q = runL[n],
            rx = Q[0],
            r = Q[1],
            len = Q[2],
            kk = Q[3];
          const ry = r < 0 ? Lo.capY : r > 9 ? lapY : Lo.rows[r],
            d = ry - y;
          if (d < -0.02 || d > len) continue;
          const fx = r > 9 ? Math.round(rx / Lo.sw) * Lo.sw + Lo.pw * 0.5 : (Math.floor(rx / Lo.pw) + 0.5) * Lo.pw;
          const wd = 0.035 + (0.04 * d) / len,
            e = Math.abs(x - fx + (streak - 0.5) * 0.03);
          ru = Math.max(ru, kk * (1 - ss(wd * 0.2, wd, e)) * (1 - ss(len * 0.1, len, d)) * (0.6 + 0.6 * streak));
        }
        put(rust, ru * 0.8 * W);
        for (let r = 0; r < Lo.rows.length; r++) {
          const dy = y - Lo.rows[r];
          if (Math.abs(dy) > 0.08) continue;
          dk *= 1 - 0.025 * (1 - ss(0, 0.06, Math.abs(dy)));
          if (!hasScrew(Lo, ci, r)) continue;
          const d = Math.hypot(x - (ci + 0.5) * Lo.pw, dy);
          dk *= 1 - 0.08 * (1 - ss(0.02, 0.06, d));
          put(screwC, (1 - ss(0.014, 0.026, d)) * 0.7);
        }
        const le = x - (s * Lo.sw + Lo.pw * 0.32);
        if (s > 0) {
          const ln = 1 - ss(0.008, 0.026, Math.abs(le)),
            sk = 1 - ss(0, 0.1, Math.abs(le - 0.04));
          dk *= 1 - (C.lapK ?? 0.28) * ln - 0.08 * sk;
          ao *= 1 - 0.15 * ln;
          sx -= 0.05 * (1 - ss(0, 0.03, Math.abs(le)));
        }
        // end lap
        const el = lapY - y;
        if (el >= 0) {
          const ln = 1 - ss(0.004, 0.02, el);
          dk *= 1 - (C.lapK ?? 0.28) * ln - 0.05 * (1 - ss(0, 0.07, el));
          ao *= 1 - 0.15 * ln;
        } else dk *= 1 + 0.06 * (1 - ss(0, 0.02, -el));
        const un = 1 - ss(0, 0.08, toCap);
        if (C.v3) {
          dk *= 1 - 0.05 * un - 0.06 * (1 - ss(0.005, 0.03, toCap));
          ao *= 1 - 0.12 * un;
        } else {
          dk *= 1 - 0.12 * un - 0.15 * (1 - ss(0.005, 0.03, toCap));
          ao *= 1 - 0.3 * un;
        }
        dk *= 1 - 0.06 * (1 - ss(0, 0.05, y + Lo.over));
        sx += kX[key];
        sy += kY[key];
        if (C.v3) {
          const SH = C.sheets[key % C.sheets.length],
            tn = SH[0],
            shn = SH[1];
          const u = cl((x - s * Lo.sw) / Lo.sw),
            v = up ? cl((y - lapY) / (Lo.capY - lapY)) : cl(y / lapY);
          dk *= 1 + tn * C.toneK;
          c[1] *= 1 + tn * 0.05;
          c[2] *= 1 + tn * 0.02;
          rough = mix(C.rough[1], C.rough[0], cl(0.5 + 0.5 * shn)) + (broad - 0.5) * 0.06 + (streak - 0.5) * 0.03;
          const wave = Math.sin(v * Math.PI * (1 + (key % 2)) + key * 1.7) * Math.sin(u * Math.PI);
          sy = (sy + tn * C.seat + wave * C.wave) * 4;
          sx = (sx + (u - 0.5) * shn * C.seat) * 4;
        }
        ao *= 1 - 0.02 * pan;
      }
      for (let a = 0; a < 3; a++) {
        M.mul[k * 3 + a] = 0;
        M.add[k * 3 + a] = c[a] * dk;
      }
      M.ex[k] = rough;
      M.ao[k] = ao;
      M.sx[k] = sx;
      M.sy[k] = sy;
    }
  };
  for (let j = 0; j < h; j++) paintRow(j);
  hold(M, C.hold);
  mean(M);
  M.kind = 3;
  return M;
}
