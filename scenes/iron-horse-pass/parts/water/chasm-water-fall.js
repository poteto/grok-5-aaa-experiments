//
import { clamp, sat, ss, mix, smooth1, vnoise, rng } from './util.js';
import { sheetMap, MIST } from './chasm-water-sim.js';
import { pinSpan } from '../terrain/scarp4/mix-drop-span.js';
import { lowerFall, lowerSpan } from '../terrain/scarp4/mix-drop-fall.js';

export const FSTRIDE = 24; //
export const PSTRIDE = 16; //

export function ribbon(C) {
  const { NX, NZ, dx, W, fr } = C;
  const world = (a, s) => {
    const f = clamp(s / dx - 0.5, 0, NZ - 1.001),
      j = f | 0,
      t = f - j,
      o = 4 * j,
      p = o + 4;
    const cx = mix(fr[o], fr[p], t),
      cz = mix(fr[o + 1], fr[p + 1], t),
      fx = mix(fr[o + 2], fr[p + 2], t),
      fz = mix(fr[o + 3], fr[p + 3], t);
    return [cx + fz * a, cz - fx * a];
  };
  const A = (i) => (i + 0.5) * dx - W / 2,
    Z = (j) => (j + 0.5) * dx;
  const ci = (a) => clamp(Math.round((a + W / 2) / dx - 0.5), 0, NX - 1),
    cj = (s) => clamp(Math.round(s / dx - 0.5), 0, NZ - 1);
  const bil = (arr, a, s, st = 1, c = 0) => {
    const x = clamp((a + W / 2) / dx - 0.5, 0, NX - 1.001),
      y = clamp(s / dx - 0.5, 0, NZ - 1.001),
      i = x | 0,
      j = y | 0,
      k = j * NX + i;
    const g = (q) => arr[q * st + c];
    return mix(mix(g(k), g(k + 1), x - i), mix(g(k + NX), g(k + NX + 1), x - i), y - j);
  };
  const dir = (s) => {
    const j = cj(s);
    return [fr[4 * j + 2], fr[4 * j + 3]];
  };
  return { world, A, Z, ci, cj, bil, dir };
}

//
//
//
//
const PLANS = [
  //
  [
    [0.17, 0.78, 1.0, 0.3],
    ['t', 2.3, 1.3, 0.6],
    [0.34, 1.0, 4.0, 1.0],
    ['g', 0.2],
    [0.19, 0.88, 0.0, 0.45],
    ['t', 2.8, 1.9, 0.85],
    [0.3, 0.9, 2.6, 0.7],
  ],
  [
    [0.28, 0.8, 1.6, 0.5, 1.5],
    ['t', 3.2, 1.5, 1.0],
    [0.34, 1.0, 3.6, 1.0, 3.5],
    ['g', -0.3],
    [0.24, 0.86, 0.6, 0.8, 0.0],
    ['t', 2.4, 1.0, 0.8],
    [0.14, 0.72, 1.0, 0.3, 2.5],
  ],
];

export function fitFalls(C, B, declared) {
  const { NX, NZ, dx } = C,
    Rb = ribbon(C),
    { A, Z, ci, cj, world } = Rb,
    out = [];
  const lv = (i, j) => {
    j = clamp(j, 0, NZ - 1);
    return C.level[j] + C.dl[j * NX + i];
  };
  const wet = (i, j) => B.extra[4 * (clamp(j, 0, NZ - 1) * NX + clamp(i, 0, NX - 1))] > 0.05;
  const cells = (m) => Math.max(1, Math.round(m / dx));
  for (const f of C.falls) {
    if (f.ramp || f.D < 4) continue;
    const [mx, mz] = world(0, Z((f.a + f.b) >> 1));
    const dec = (declared || []).find((d) => d.lip && Math.hypot(d.lip[0] - mx, d.lip[2] - mz) < 30);
    if (declared?.length && !dec) continue;
    const ja = Math.max(2, f.a - cells(4)),
      jb = Math.min(NZ - 3, f.b + cells(6));
    const med = (j, fn) => {
      const v = [];
      for (let i = 0; i < NX; i++) if (wet(i, j)) v.push(fn(i, j));
      v.sort((p, q) => p - q);
      return v.length ? v[v.length >> 1] : C.level[j];
    };
    const yTop = med(ja, (i, j) => B.surface[j * NX + i]),
      yBot = med(jb, (i, j) => B.surface[j * NX + i]),
      H = yTop - yBot;
    if (H < 3) continue;
    //
    const crest = new Float64Array(NX).fill(NaN),
      open = new Uint8Array(NX);
    for (let i = 0; i < NX; i++) {
      let j0 = -1;
      for (let j = ja; j < jb; j++)
        if (C.bed[j * NX + i] < yTop - Math.max(2.6, 0.25 * H) && lv(i, j) < yTop - 0.1 * H) {
          j0 = j;
          break;
        }
      if (j0 < 0) continue;
      //
      let j1 = j0;
      while (j1 > ja && C.bed[(j1 - 1) * NX + i] < yTop - Math.min(2.4, 0.2 * H + 1.2) && lv(i, j1 - 1) < yTop - 0.3)
        j1--;
      let jl = ja;
      while (jl < jb && lv(i, jl) > yTop - 0.6) jl++;
      crest[i] = Z(jl);
      const ju = Math.max(ja, jl - cells(3));
      const deep = C.bed[Math.min(jb, j0 + cells(6)) * NX + i] < yBot + 1.5 || C.bed[jb * NX + i] < yBot + 0.5;
      let w = 0;
      for (let q = 0; q < 6; q++) {
        const jj = Math.max(0, ju - q * cells(1.5));
        if (wet(i, jj) && C.bed[jj * NX + i] < yTop - 0.1) w++;
      }
      open[i] = w >= 2 && deep ? 1 : 0;
    }
    //
    let best = null,
      st = -1,
      last = -1;
    for (let i = 0; i <= NX + cells(3); i++) {
      if (i < NX && open[i]) {
        if (st < 0) st = i;
        last = i;
      } else if (st >= 0 && i - last > cells(2.5)) {
        if (!best || last - st > best[1] - best[0]) best = [st, last];
        st = -1;
      }
    }
    if (!best || (best[1] - best[0]) * dx < 4) continue;
    let [i0, i1] = best;
    if (dec?.halfWidth) {
      //
      const c = (i0 + i1) / 2,
        hw = Math.min((i1 - i0) / 2, (dec.halfWidth + 2.5) / dx);
      i0 = Math.round(c - hw);
      i1 = Math.round(c + hw);
    }
    if (dec?.name === 'great') [i0, i1] = pinSpan(C, f.a, i0, i1, 'curtain');
    if (dec?.name === 'lower') [i0, i1] = lowerSpan(C, f.a, i0, i1);
    for (let i = i0; i <= i1; i++)
      if (isNaN(crest[i])) {
        let q = 1;
        while (isNaN(crest[clamp(i - q, 0, NX - 1)]) && isNaN(crest[clamp(i + q, 0, NX - 1)]) && q < NX) q++;
        crest[i] = isNaN(crest[clamp(i - q, 0, NX - 1)])
          ? crest[clamp(i + q, 0, NX - 1)]
          : crest[clamp(i - q, 0, NX - 1)];
      }
    for (let i = 0; i < NX; i++)
      if (i < i0) crest[i] = crest[i0];
      else if (i > i1) crest[i] = crest[i1];
    const cr = smooth1(smooth1(crest, cells(1.5)), cells(1.5));
    const idx = out.length;
    out.push({
      idx,
      f,
      ja,
      jb,
      yTop,
      yBot,
      H,
      i0,
      i1,
      a0: A(i0),
      a1: A(i1),
      crest: cr,
      name: dec?.name || 'fall' + idx,
      big: Math.min(ss(8, 28, H), dec?.big ?? 1),
      plan: dec?.plan,
    });
  }
  return out;
}

//
function flight(H, U, vt) {
  const dt = 1 / 120,
    T = [],
    S = [],
    D = [];
  let h = 0,
    s = 0,
    v = 0.8,
    u = U,
    t = 0;
  const k = 9.81 / (vt * vt);
  T.push(0);
  S.push(0);
  D.push(0);
  while (h < H + 3 && t < 8) {
    v += (9.81 - k * v * v) * dt;
    u -= k * 0.6 * u * u * dt;
    h += v * dt;
    s += u * dt;
    t += dt;
    T.push(t);
    S.push(s);
    D.push(h);
  }
  const at = (arr, t) => {
    const x = clamp(t / dt, 0, arr.length - 1.001),
      i = x | 0;
    return mix(arr[i], arr[i + 1], x - i);
  };
  const tOf = (h) => {
    let lo = 0,
      hi = D.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (D[m] < h) lo = m;
      else hi = m;
    }
    return T[lo] + dt * sat((h - D[lo]) / Math.max(1e-6, D[hi] - D[lo]));
  };
  return { s: (t) => at(S, t), h: (t) => at(D, t), tOf, end: tOf(H) };
}

export function buildFalls(C, B, falls) {
  const { NX, NZ, dx } = C,
    Rb = ribbon(C),
    { world, A, Z, ci, cj, bil, dir } = Rb;
  const V = [],
    I = [],
    SV = [],
    SI = [],
    P = [],
    teeth = [];
  const bed = (a, s) => bil(C.bed, a, s);
  for (const F of falls) {
    const R = rng(4001 + F.idx * 97),
      { H, yTop, yBot, big } = F,
      span = F.a1 - F.a0,
      sc = clamp(span / 38, 0.5, 1.4),
      hs = clamp(H / 30, 0.35, 1.3);
    const crestAt = (a) => bil1(F.crest, (a + C.W / 2) / dx - 0.5);
    const plan = F.plan || PLANS[Math.min(F.idx, PLANS.length - 1)];
    const isGap = (e) => typeof e[0] === 'string';
    const gapW = plan.reduce((q, e) => q + (isGap(e) ? e[1] * sc : 0), 0),
      share = plan.reduce((q, e) => q + (isGap(e) ? 0 : e[0]), 0);
    const U0 = mix(3.2, 3.4, big),
      vt = 24;
    const strands = (F.strands = []);
    F.teeth = [];
    let a = F.a0;
    for (const e of plan) {
      if (e[0] === 't') {
        const w = e[1] * sc;
        F.teeth.push({ a: a + w / 2, w, up: e[2] * mix(0.7, 1.2, big), down: e[3], s: crestAt(a + w / 2) });
        a += w;
        continue;
      }
      if (e[0] === 'g') {
        a += e[1] * sc;
        continue;
      }
      const w = ((span - gapW) * e[0]) / share;
      strands.push({
        a0: a,
        a1: a + w,
        c: a + w / 2,
        w,
        g: e[1],
        out: e[2],
        glass: e[3],
        lip: e[4] || 0,
        ph: R() * 40,
        n: strands.length,
      });
      a += w;
    }
    //
    F.groups = [];
    let grp = null;
    for (const S of strands) {
      if (!grp || F.teeth.some((t) => t.a > grp.a1 && t.a < S.a0)) F.groups.push((grp = { a0: S.a0, a1: S.a1, gw: 0 }));
      grp.a1 = S.a1;
      grp.gw += S.g * S.w;
    }
    for (const q of F.groups) {
      q.w = q.a1 - q.a0;
      q.c = (q.a0 + q.a1) / 2;
      q.g = q.gw / q.w;
    }
    const [fx, fz] = dir(Z(F.f.a));
    F.dir = [fx, fz];
    //
    const fl = strands.map((S) => flight(H, U0 * (0.8 + 0.17 * S.out), vt + 6 * S.g));
    //
    const NC = Math.ceil(span / 0.5),
      need = new Float64Array(NC + 1),
      f0 = flight(H, U0, vt);
    for (let c = 0; c <= NC; c++) {
      const x = F.a0 + (span * c) / NC,
        s0 = crestAt(x);
      let o = s0 - 0.5;
      for (let s = s0 - 2; s < s0 + 14; s += 0.4) {
        const h = yTop - Math.max(bed(x, s), bed(x - 0.8, s), bed(x + 0.8, s)) - 0.5;
        if (h > H - 1) break;
        if (h < 0.3) continue;
        o = Math.max(o, s - f0.s(f0.tOf(h)) + 0.4);
      }
      need[c] = Math.min(o, s0 + 6);
    }
    const env = Float64Array.from(need, (_, c) => {
      let m = -1e9;
      for (let q = -3; q <= 3; q++) m = Math.max(m, need[clamp(c + q, 0, NC)]);
      return m;
    });
    const take = smooth1(smooth1(env, 3), 3);
    //
    const LF = lowerFall(F, Rb, C, bed),
      jag = LF ? LF.jag : 1 - big,
      v0LF = V.length;
    const step = new Float64Array(NC + 1);
    for (let c = 0; c <= NC; c++) {
      const x = F.a0 + (span * c) / NC;
      let w = 0,
        o = 0;
      for (const S of strands) {
        const k = Math.exp(-((Math.max(0, Math.abs(x - S.c) - S.w * 0.3) / 1.5) ** 2)) + 1e-4;
        w += k;
        o += k * S.lip;
      }
      step[c] =
        o / w + mix(0.8, 2.5, jag) * sat(1.3 * vnoise(x / 9, 3.7 + F.idx, 81) + 0.6 * vnoise(x / 3.5, 1.1, 82) - 0.6);
    }
    const stp = smooth1(step, 2);
    for (let c = 0; c <= NC; c++) take[c] += stp[c];
    if (LF) LF.take(take);
    const takeAt = (F.takeAt = (x) => bil1(take, clamp((x - F.a0) / span, 0, 1) * NC));
    F.crestAt = crestAt;
    const nPre = jag > 0.5 ? 12 : 8,
      nPost = Math.round(mix(26, 64, big)),
      pre = jag > 0.5 ? 10 : mix(5, 9, big);
    F.land = [];
    const later = [];
    strands.forEach((S, si) => {
      const fl_ = fl[si],
        left = si === 0,
        right = si === strands.length - 1;
      //
      const nl = Math.max(1, Math.round(S.w / 5.5)),
        lobes = [];
      for (let l = 0; l < nl; l++)
        lobes.push({
          c: ((l + 0.5 + (R() - 0.5) * 0.5) / nl) * 2 - 1,
          w: (0.7 + 0.6 * R()) / nl,
          h: 0.6 + 0.5 * R(),
          o: R() - 0.5,
        });
      if (nl > 1) lobes[Math.floor(nl * (0.35 + 0.3 * R()))].h = 1.25;
      const lobe = (m) => {
        let e = 0,
          o = 0,
          ws = 0;
        for (const L of lobes) {
          const q = Math.exp(-(((m - L.c) / L.w) ** 2));
          e = Math.max(e, L.h * q);
          o += L.o * q;
          ws += q;
        }
        return [e, o / (ws + 0.2)];
      };
      const thick = mix(1.4, 4.6, big) * (0.4 + 0.7 * S.g) * clamp(S.w / 7, 0.7, 1.25);
      //
      const apron = S.g > 0.95 ? big * 0.6 : 0,
        ua = 0.72;
      const nc = clamp(Math.round(S.w / 0.5), 10, 40),
        rows = [];
      const tEnd = fl_.tOf(H + 1.5);
      const margin = mix(0.8, 1.4, big);
      //
      const free = [-1, 1].map((sg) => {
        if (!(sg < 0 ? left : right)) return null;
        const xe = S.c + (sg * S.w) / 2,
          a = new Float64Array(17);
        for (let i = 0; i <= 16; i++) {
          const h = (H * i) / 16,
            s = takeAt(xe) + fl_.s(fl_.tOf(h)) + 2;
          let o = 0;
          while (o < 12 && bed(xe + sg * o, s) < yTop - h + 0.5) o += 0.5;
          a[i] = o;
        }
        return smooth1(smooth1(a, 2), 2);
      });
      for (let r = 0; r <= nPre + nPost; r++) {
        const row = [];
        for (let c = 0; c <= nc; c++) {
          const m = (c / nc) * 2 - 1,
            am = Math.abs(m);
          let t, h, ds, u;
          if (r < nPre) {
            const l = pre * (1 - r / nPre);
            t = -l / (U0 * 0.85);
            h = 0;
            ds = -l;
            u = -l;
          } else {
            const q = (r - nPre) / nPost;
            t = tEnd * q;
            h = fl_.h(t);
            ds = fl_.s(t);
            u = h / H;
          }
          const uu = sat(u),
            [lb, lo] = lobe(m);
          //
          const grow = ss(0, 0.5, uu),
            side = m < 0 ? left : right;
          const fan = apron * ss(ua - 0.06 + 0.05 * lo, 1.1, uu);
          let spread =
            (side ? mix(1.4, 1.9, big) : 1.0) * hs * (0.6 + 0.6 * S.g) * (0.3 * grow + 0.9 * uu * uu) +
            margin * 0.5 * grow -
            0.4 * hs * Math.sin(Math.min(1, uu * 2.2) * 3.14) +
            1.8 * fan * (m < 0 ? 1 : 0.7);
          if (side) {
            const fr = bil1(free[m < 0 ? 0 : 1], uu * 16);
            spread = mix(
              spread,
              Math.min(spread, Math.max(0.3, fr - mix(3.5, 1.5, big) * hs)),
              ss(0.05, 0.3, uu) * (1 - ss(0.75, 1, uu) * 0.5),
            );
          }
          ds += 3.0 * fan * fan;
          const lean =
            (vnoise(uu * 2 + S.ph, 3.3, 11) - 0.5) * 1.6 * uu * hs +
            (vnoise(uu * 3.5 + S.ph, m < 0 ? 1.3 : 7.3, 12) - 0.5) * 1.6 * grow * hs * m;
          const x0 = S.c + m * (S.w / 2 + 0.3),
            x = x0 + m * spread + lean;
          //
          const s0 =
            takeAt(x0) +
            (lo * 1.2 +
              (lb - 0.6) * 1.0 +
              (S.out - 1.8) * 0.4 -
              (side ? 0.4 : 0.8) * (1 - Math.sqrt(Math.max(0, 1 - am ** 3)))) *
              hs;
          //
          const sec = Math.sqrt(Math.max(0, 1 - am ** 3 * 0.96));
          const crown = 0.6 * sec + 0.6 * lb * (0.4 + 0.6 * sec);
          const off =
            thick *
              (crown - 0.45 + (side ? 0.3 * (1 - sec) : 0)) *
              ss(-3, 0.1 * H + 1, u < 0 ? u : h) *
              (1 - 0.4 * fan) +
            lo * 1.4 * hs * grow +
            (vnoise(x / 3 + S.ph, uu * 3, 5) - 0.5) * 0.6 * grow * hs;
          //
          const ta = Math.max(0, t - 0.05),
            tb = t + 0.05;
          let ns = 0,
            ny = 1;
          if (t > 0) {
            const d1 = fl_.s(tb) - fl_.s(ta),
              d2 = fl_.h(tb) - fl_.h(ta),
              l = Math.hypot(d1, d2) || 1;
            ns = d2 / l;
            ny = d1 / l;
          }
          let y = yTop + 0.12 - h;
          if (t <= 0) {
            const ys = bil(B.surface, x0, s0 + ds);
            y =
              mix(yTop + 0.12, clamp(ys, yTop - 0.5, yTop + 0.6) + 0.06, ss(0, pre * 0.7, -ds)) -
              0.25 * ss(pre * 0.6, pre, -ds);
          }
          //
          y -= 0.35 * S.g * ss(-4, 0, u < 0 ? u : 0) * (1 - ss(0, 0.2, uu)) * 0.6;
          //
          y -= (0.4 + 1.0 * S.g) * hs * (1 - sec) * ss(-5, 0, u < 0 ? u : 0) * (1 - ss(0.05, 0.4, uu));
          //
          const roll = (0.5 + 1.0 * S.g) * hs,
            rr = u < 0 ? ss(-2.5 * roll - 1, 0, u) : 1 - ss(0, 3 * roll + 1, h);
          y -= roll * 0.6 * rr * rr;
          let s = s0 + ds + ns * off + roll * 0.5 * rr;
          y += ny * off * (t > 0 ? 1 : 0.3);
          if (jag > 0.5) {
            //
            const ys = clamp(bil(B.surface, x0, s0 - 8), yTop - 0.5, yTop + 0.8) + 0.12,
              along = u < 0 ? u : fl_.s(t);
            const nz = vnoise(x0 / 6, 7.3, 83),
              L0 = 3 + 5 * nz,
              q = sat((along + L0) / (L0 + 2.5));
            y =
              ys -
              (0.3 + 1.4 * nz + 0.3 * S.g) * q * q -
              h -
              0.4 * (1 - sec) * ss(-4, 0, along) * (1 - ss(0.1, 0.6, uu)) +
              ny * off * ss(0, 3, h);
            s = s0 + ds + ns * off;
          }
          const g = sat(S.g * (0.75 + 0.35 * lb) * (0.7 + 0.3 * sec));
          row.push({
            x,
            s,
            y,
            t,
            u,
            m,
            g,
            crown: sat(crown / 1.1),
            x0,
            edge: (1 - am) * (S.w / 2 + Math.max(0, spread)),
            fan,
          });
        }
        rows.push(row);
      }
      if (LF) LF.shape(S, si, rows, nPre, nc);
      //
      const push = rows.map((r) => r.map(() => 0));
      if (!LF)
        for (let c = 0; c <= nc; c++) {
          let e = 0;
          for (let r = nPre + 2; r < rows.length; r++) {
            const q = rows[r][c];
            if (q.y > yBot + 0.5) {
              e = Math.max(0, e - 0.05);
              while (e < 4 && bed(q.x, q.s + e) > q.y - 0.4) e += 0.25;
            }
            push[r][c] = e;
          }
        }
      for (let it = 0; it < 6; it++)
        for (let r = nPre + 1; r < rows.length - 1; r++)
          for (let c = 1; c < nc; c++)
            push[r][c] = Math.max(
              push[r][c] * 0.98,
              0.25 * (push[r][c - 1] + push[r][c + 1] + push[r - 1][c] + push[r + 1][c]),
            );
      const P3 = rows.map((row, r) =>
        row.map((q, c) => {
          q.s += push[r][c];
          const [wx, wz] = world(q.x, q.s);
          return (q.p = [wx, q.y, wz]);
        }),
      );
      S.rows = rows;
      S.nPre = nPre;
      S.nc = nc;
      S.fl = fl_;
      let rl = nPre;
      while (rl < rows.length - 1 && rows[rl][nc >> 1].u < 1) rl++;
      S.rl = rl;
      for (let c = 0; c <= nc; c += 2) {
        const q = rows[rl][c];
        F.land.push([q.x, q.s, q.g]);
      }
      later.push(() => {
        const smap = sheetMap(S.w, S.g, (si + F.idx) % 2 === 1);
        const emit = (VV, II, layer) => {
          const base = VV.length / FSTRIDE,
            nr = rows.length,
            r0 = layer ? nPre + 2 : 0;
          for (let r = r0; r < nr; r++)
            for (let c = 0; c <= nc; c++) {
              const q = rows[r][c],
                pa = P3[Math.max(0, r - 1)][c],
                pb = P3[Math.min(nr - 1, r + 1)][c],
                pc = P3[r][Math.max(0, c - 1)],
                pd = P3[r][Math.min(nc, c + 1)];
              const T = nrm(sub(pb, pa)),
                Sd = nrm(sub(pd, pc));
              let N = nrm(crs(T, Sd));
              if (N[0] * fx + N[2] * fz + N[1] < 0) N = N.map((v) => -v);
              const dt = rows[Math.min(nr - 1, r + 1)][c].t - rows[Math.max(0, r - 1)][c].t,
                sp = Math.hypot(...sub(pb, pa)) / Math.max(dt, 1e-3);
              const uu = sat(q.u);
              let p = q.p,
                m = q.m;
              if (layer) {
                const o = (0.5 + 1.2 * uu) * hs + 0.3;
                const w = q.m * (0.3 + 0.9 * uu) * hs;
                p = [p[0] + fx * o + fz * w, p[1] + N[1] * o, p[2] + fz * o - fx * w];
              }
              VV.push(
                p[0],
                p[1],
                p[2],
                q.u,
                N[0],
                N[1],
                N[2],
                q.occ,
                smap(q.x0 - S.c),
                q.t,
                m,
                q.edge,
                T[0] * sp,
                T[1] * sp,
                T[2] * sp,
                q.crown,
                S.ph,
                layer,
                H,
                S.glass,
                Sd[0],
                Sd[2],
                0,
                S.g + ((q.m < 0 ? left : right) ? 2 : 0),
              );
              if (r > r0 && c) {
                const w = nc + 1,
                  v4 = base + (r - r0) * w + c,
                  v0 = v4 - w - 1;
                II.push(v0, v0 + w, v0 + 1, v0 + 1, v0 + w, v4);
              }
            }
        };
        emit(V, I, 0);
        if (S.g > 0.8) emit(SV, SI, 1);
        //
        for (const sg of [-1, 1]) {
          if (!(sg < 0 ? left : right)) continue;
          const R2 = rng(977 + F.idx * 31 + sg),
            fn = 10,
            fr0 = nPre + 1,
            base = SV.length / FSTRIDE,
            ce = sg < 0 ? 0 : nc,
            ci2 = sg < 0 ? Math.min(nc, 3) : Math.max(0, nc - 3);
          const clear = (x, s, y) => {
            let e = 0;
            if (y > yBot + 0.5) while (e < 7 && bed(x, s + e) > y - 0.3) e += 0.5;
            return e;
          };
          const lift = rows.map((row) => {
            const q = row[ce];
            return clear(q.x + sg * 3.0 * hs, q.s + 1, q.y);
          });
          for (let it = 0; it < 8; it++)
            for (let r = fr0 + 1; r < rows.length - 1; r++)
              lift[r] = Math.max(lift[r] * 0.95, (lift[r - 1] + lift[r + 1]) / 2);
          const sx0 = 20 + 7 * (sg + 1) + F.idx * 5;
          for (let r = fr0; r < rows.length; r++) {
            const q = rows[r][ce],
              qi = rows[r][ci2],
              uu = sat(q.u),
              sp = Math.max(3, Math.sqrt(2 * 9.81 * Math.max(uu * H, 0.5)) * 0.9);
            const reach = (1.6 + 3.2 * uu) * hs + 1;
            for (let c = 0; c <= fn; c++) {
              const m = c / fn,
                o = mix(-2.0 * hs - 0.5, reach, m);
              const [wx, wz] = world(
                q.x + sg * o,
                mix(qi.s, q.s, sat(m * 2)) + 1.0 * hs + 0.6 + lift[r] * ss(0.1, 0.6, m),
              );
              SV.push(
                wx,
                q.y,
                wz,
                q.u,
                fx,
                0.15,
                fz,
                0.5,
                sx0 + o,
                q.t,
                m,
                o,
                fx * 2,
                -sp,
                fz * 2,
                0.5,
                S.ph + 3.1,
                2,
                H,
                clamp(q.s / dx, 0, NZ - 1) / NZ,
                fz,
                -fx,
                0,
                S.g,
              );
              if (r > fr0 && c) {
                const w = fn + 1,
                  v4 = base + (r - fr0) * w + c,
                  v0 = v4 - w - 1;
                SI.push(v0, v0 + w, v0 + 1, v0 + 1, v0 + w, v4);
              }
            }
          }
          //
          const ns = LF ? 0 : 2;
          for (let k = 0; k < ns; k++) {
            const f = (k + 0.3 + 0.5 * R2()) / ns,
              jw = mix(1.8, 1.0, f) * (0.8 + 0.4 * R2()) * mix(0.7, 1.15, big),
              jn = 4,
              b0 = SV.length / FSTRIDE;
            const o0 = mix(-0.6, 0.6, f) * hs,
              o1 = mix(1.5, 4.8, f) * hs * (0.8 + 0.4 * R2()) + 0.5,
              u0 = mix(0.03, 0.35, 0.5 * f * R2() + 0.5 * f),
              fwd = (0.4 + 1.6 * R2()) * hs + 0.5,
              ph = R2() * 40,
              str = mix(0.95, 0.6, f);
            for (let r = fr0; r < rows.length; r++) {
              const q = rows[r][ce],
                uu = sat(q.u),
                sp = Math.max(3, Math.sqrt(2 * 9.81 * Math.max(uu * H, 0.5)) * 0.9),
                on = ss(u0, u0 + 0.15, uu);
              const o = mix(o0, o1, Math.pow(uu, 0.8)) + (vnoise(uu * 3 + ph, 1.7, 4) - 0.5) * 0.8;
              for (let c = 0; c <= jn; c++) {
                const m = (c / jn) * 2 - 1,
                  hw = (jw / 2) * (0.7 + 0.6 * uu);
                const [wx, wz] = world(q.x + sg * o + m * hw, q.s + fwd + lift[r] * sat(o / 3));
                SV.push(
                  wx,
                  q.y,
                  wz,
                  q.u,
                  fx,
                  0.15,
                  fz,
                  str * on,
                  sx0 + 3 * k + m * hw,
                  q.t,
                  m,
                  (1 - Math.abs(m)) * hw,
                  fx * 2,
                  -sp,
                  fz * 2,
                  0.5,
                  ph,
                  3,
                  H,
                  clamp(q.s / dx, 0, NZ - 1) / NZ,
                  fz,
                  -fx,
                  0,
                  S.g,
                );
                if (r > fr0 && c) {
                  const w = jn + 1,
                    v4 = b0 + (r - fr0) * w + c,
                    v0 = v4 - w - 1;
                  SI.push(v0, v0 + w, v0 + 1, v0 + 1, v0 + w, v4);
                }
              }
            }
          }
        }
      });
    });
    //
    const nr = nPre + nPost + 1;
    for (const S of strands) {
      const nb = strands.filter((o) => o !== S && Math.abs(o.c - S.c) < 0.5 * (o.w + S.w) + 14);
      for (let r = 0; r < nr; r++) {
        const row = S.rows[r];
        for (let c = 0; c <= S.nc; c++) {
          const q = row[c];
          let hid = 0;
          for (const o of nb) {
            const O = o.rows[r],
              e = o.c > S.c ? O[Math.round(o.nc * 0.2)] : O[Math.round(o.nc * 0.8)];
            const dx = Math.max(Math.abs(e.x - q.x), 0.5),
              dz = e.s - q.s + 0.5;
            if (dz > 0) hid += dz / Math.sqrt(dz * dz + dx * dx);
          }
          for (const t of F.teeth) {
            const dx = Math.abs(t.a - q.x) - t.w / 2;
            if (dx < 8 && q.u < t.down)
              hid += 0.3 * Math.exp(-Math.max(dx, 0) / 2.5) * (1 - ss(t.down * 0.5, t.down, q.u));
          }
          q.occ = clamp(1 - 0.6 * hid * ss(-2, 0.1, q.u), 0.5, 1);
        }
      }
    }
    for (const fn of later) fn();
    if (LF) LF.finish(V, v0LF);
    //
    const ls =
      F.land.reduce((q, l) => q + l[1] * l[2], 0) /
      Math.max(
        1e-3,
        F.land.reduce((q, l) => q + l[2], 0),
      );
    F.landS = ls;
    const [lx, lz] = world((F.a0 + F.a1) / 2, ls),
      [tx, tz] = world((F.a0 + F.a1) / 2, takeAt((F.a0 + F.a1) / 2));
    F.foot = [lx, yBot, lz];
    F.top = [tx, yTop, tz];
    F.span = span;
    F.landAt = (x) => {
      let w = 0,
        s = 0,
        g = 0;
      for (const l of F.land) {
        const d = (l[0] - x) / 2.5,
          k = Math.exp(-d * d);
        w += k;
        s += k * l[1];
        g = Math.max(g, k * l[2]);
      }
      return w > 0.05 ? [s / w, g] : [ls, 0];
    };
    //
    const cliffAt = (x, s) => (d) => {
      let o = -6;
      while (o < 16 && bed(x, s + o) > yTop - d) o += 0.5;
      return o;
    };
    const path = (d) => f0.s(f0.tOf(d));
    for (const t of LF ? [] : F.teeth) {
      const s = takeAt(t.a),
        [x, z] = world(t.a, s);
      const th = {
        x,
        z,
        y: yTop + t.up,
        yTop,
        yBot,
        r: t.w * 0.6,
        down: t.down >= 1 ? H + 2 : t.down * H,
        fx,
        fz,
        seed: Math.floor(R() * 1e6),
        path,
        cliff: cliffAt(t.a, s),
      };
      t.rock = th;
      teeth.push(th);
    }
    //
    for (const [x, sg] of LF
      ? []
      : [
          [F.a0, -1],
          [F.a1, 1],
        ]) {
      const s = takeAt(x) - 0.5,
        [wx, wz] = world(x + sg * 1.5, s);
      teeth.push({
        x: wx,
        z: wz,
        y: yTop + 1.6 * hs + 0.6,
        yTop,
        yBot,
        r: 2.4 * sc + 0.6,
        down: H * 0.45,
        fx,
        fz,
        seed: Math.floor(R() * 1e6),
        path: (d) => path(d) * 0.6 - 1.5 * hs * ss(0, 6, d),
        cliff: cliffAt(x, s),
        side: sg,
      });
    }
    emitSpray(F, P, R, Rb, C);
    if (LF) LF.spray(P);
  }
  return {
    V: new Float32Array(V),
    I: new Uint32Array(I),
    SV: new Float32Array(SV),
    SI: new Uint32Array(SI),
    P: new Float32Array(P),
    teeth,
  };
}

//
function emitSpray(F, P, R, Rb, C) {
  const { H, big, yBot, yTop } = F,
    [fx, fz] = F.dir,
    sx = fz,
    sz = -fx,
    hs = clamp(H / 30, 0.4, 1.3);
  const put = (p, v, kind, size, life, str, ph, ax, aux) =>
    P.push(p[0], p[1], p[2], R(), v[0], v[1], v[2], kind, size, life, str, ph, ax[0], ax[1], ax[2], aux);
  for (const S of F.strands) {
    const fl = S.fl,
      T = fl.end;
    //
    const nC = Math.round(S.w * mix(0.6, 1.0, big) * (0.3 + 1.2 * S.g));
    for (let n = 0; n < nC; n++) {
      const c = clamp(Math.round(R() * S.nc), 0, S.nc),
        r0 = Math.min(S.rows.length - 1, S.nPre + 1),
        q = S.rows[r0][c],
        e = S.rows[S.rl][c];
      const U = (e.s - q.s) / Math.max(0.1, e.t - q.t),
        da = (e.x - q.x) / Math.max(0.1, e.t - q.t);
      const o = 0.4 + 0.8 * R() * hs;
      const p = [q.p[0] + fx * o, q.p[1], q.p[2] + fz * o];
      const edge = Math.abs(q.m);
      put(
        p,
        [fx * U + sx * da, 0, fz * U + sz * da],
        0,
        mix(0.9, 1.9, R()) * mix(0.7, 1.25, big) * (0.7 + 0.5 * q.g),
        T,
        0.5 + 0.5 * q.g + 0.2 * edge,
        R(),
        [fx, 0, fz],
        yBot,
      );
    }
    //
    for (const sg of [-1, 1]) {
      if (S !== (sg < 0 ? F.strands[0] : F.strands[F.strands.length - 1])) continue;
      const c = sg < 0 ? 0 : S.nc,
        q = S.rows[S.nPre + 1][c],
        e = S.rows[S.rl][c],
        dt = Math.max(0.1, e.t - q.t);
      for (let n = 0; n < Math.round(mix(8, 18, big)); n++) {
        const U = (e.s - q.s) / dt,
          da = (e.x - q.x) / dt + sg * (0.2 + 1.4 * R()) * hs,
          o = 0.6 + 1.5 * R() * hs;
        put(
          [q.p[0] + fx * o, q.p[1], q.p[2] + fz * o],
          [fx * U + sx * da, 0, fz * U + sz * da],
          0,
          mix(0.8, 1.8, R()) * mix(0.7, 1.3, big),
          T,
          0.8,
          R(),
          [fx, 0, fz],
          yBot,
        );
      }
      //
      for (let n = 0; n < Math.round(mix(6, 16, big)); n++) {
        const r = Math.round(mix(S.nPre + 0.15 * (S.rl - S.nPre), S.rl - 0.2 * (S.rl - S.nPre), R())),
          w = S.rows[r][c];
        const out = sg * (1.0 + 3.0 * R()) * hs,
          dn = -(5 + 6 * R()) * mix(0.6, 1, big),
          fw = 1 + 3 * R();
        put(
          [w.p[0] + fx * 1.5, w.p[1], w.p[2] + fz * 1.5],
          [fx * fw + sx * out, dn, fz * fw + sz * out],
          5,
          mix(1.6, 3.0, R()) * mix(0.6, 1.2, big),
          mix(1.2, 2.0, R()),
          0.5,
          R(),
          [fx, 0, fz],
          yBot,
        );
      }
    }
    //
    const nB = Math.max(1, Math.round(S.w / mix(2.2, 2.6, big)));
    for (let b = 0; b < nB; b++) {
      const c = clamp(Math.round(((b + R()) / nB) * S.nc), 0, S.nc),
        q = S.rows[S.rl][c],
        ph = R(),
        life = mix(1.6, 2.6, R()) * mix(0.8, 1.1, big);
      const k = (0.5 + 0.7 * q.g) * mix(0.55, 1, big),
        cnt = Math.round(mix(7, 12, big));
      //
      const per = MIST.tracks / 16,
        cl = Math.floor(R() * 16),
        turn = (R() - 0.5) * 0.8 - q.m * 0.3,
        ct = Math.cos(turn),
        st = Math.sin(turn);
      const dx = fx * ct + sx * st,
        dz = fz * ct + sz * st;
      for (let n = 0; n < cnt; n++) {
        const j = (R() - 0.5) * 2.5,
          sc = k * (0.7 + 0.35 * R());
        put(
          [q.p[0] + sx * j + fx * 0.8, yBot + 0.3, q.p[2] + sz * j + fz * 0.8],
          [dx * sc, sc, dz * sc],
          4,
          mix(0.7, 1.6, R()) * mix(0.7, 1.3, big),
          life,
          0.5 + 0.5 * q.g,
          ph,
          [cl * per + (n % per), R() * 0.1, 0],
          yBot,
        );
      }
    }
    //
    const nW = Math.round(S.w * mix(1.6, 2.0, big));
    for (let n = 0; n < nW; n++) {
      const c = clamp(Math.round(R() * S.nc), 0, S.nc),
        q = S.rows[S.rl][c],
        d = R() ** 1.5 * mix(5, 12, big) - 0.5,
        k = 1 - 0.6 * sat(d / mix(5, 12, big));
      const sp = 2 + 3 * R(),
        l = (R() - 0.5) * 3;
      put(
        [q.p[0] + fx * d, yBot + 0.2, q.p[2] + fz * d],
        [fx * sp + sx * l, (1.2 + 3.0 * R()) * k * mix(0.6, 1.1, big), fz * sp + sz * l],
        2,
        mix(1.6, 3.2, R()) * mix(0.65, 1.15, big) * (0.6 + 0.5 * k),
        mix(1.4, 2.6, R()),
        (0.55 + 0.45 * q.g) * k,
        R(),
        [fx, 0, fz],
        yBot,
      );
    }
  }
}

function bil1(a, x) {
  x = clamp(x, 0, a.length - 1.001);
  const i = x | 0;
  return a[i] + (a[i + 1] - a[i]) * (x - i);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
