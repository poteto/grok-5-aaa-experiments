import { PI, sub, mul, madd, dot, cross, len, norm, lerp, clamp, sstep, X, Y, Z, xp, xd, rng, spline } from './geo.js';
import * as E from './equip-kit.js';
import * as FS from '../l2/feat-soft.js';
import * as C from './l2-cloth.js';
import * as TP from './l2-cloth-top.js';
const CLEAR = [-0.9, -0.45, 0.45, 0.9],
  FACES = [
    [2, 1, 0, 1],
    [2, -1, 0, 1],
    [0, 1, 2, 1],
    [0, -1, 2, 1],
    [1, 1, 0, 2],
    [1, -1, 0, 2],
  ],
  inv = (m) => {
    const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
    for (let k = 0; k < 3; k++) r[12 + k] = -(r[k] * m[12] + r[4 + k] * m[13] + r[8 + k] * m[14]);
    return r;
  };
function bag(g, B, build) {
  return C.piece(g, 'bag', build, (K) => {
    const X0 = { real: g.remap?.[B.mat] || B.mat },
      c = xp(K.m, [0, 0, 0]),
      rad = Math.hypot(B.w, B.h, B.d) / 2,
      S = C.sight(c, rad);
    if (S.d > 1e8) return null;
    const area = B.w * B.h,
      size = Math.sqrt(area) / S.px,
      dark = /bag[KDV]/.test(X0.real),
      hero = S.hero < 1e8 && !dark,
      T = B.only ? null : TP.top(c, rad * 0.8);
    if (size < (dark ? 120 : S.late ? 90 : 60) && !hero && !T) return null;
    const two = !B.only && (!!T || (!dark && (hero || (!S.late && size > 130)))),
      imp = clamp(size / 140, 0.7, 1.2) * (dark ? 0.8 : 1);
    let e1 = S.px * (hero ? 1.8 : (S.late ? 1.3 : 1.4) * imp),
      e2 = S.px * 0.95;
    ((K.B = { ...B, o: { ...B.o, r: null } }),
      (K.S = S),
      (K.c = c),
      (K.rad = rad),
      (K.T = T),
      (K.boost = dark ? 0.8 : hero ? 1.35 : S.late ? 1.15 : 1.2),
      (K.q = hero || (T && T.cap > 1e5) || (S.close && !S.late) ? 1 : S.late ? 0.75 : 0.9));
    let error = two ? [Math.max(e1, e2 * 1.15), e2] : [e1];
    return (
      T && ((e2 = Math.max(T.film * (hero ? 1.05 : 0.75), T.err * 1.6)), (error = [Math.max(e1, e2 * 1.3), e2, T.err])),
      { error, top: !!T, fine: build2 }
    );
  });
}
function build2(h, level, K) {
  const B = K.B,
    Q = K.ctx,
    fine = level > 1,
    hi = level > 2,
    { w, h: hh, d, o, mat, web, H, rad, straps, girth, sw, seed, surf, lv } = B,
    { marks, ca, swell, panel, crease, quilted, two, bind, real, gain, cav, ak } = Q,
    mn = Math.min(w, hh, d),
    sid = FS.seedId(seed),
    R = rng(sid * 7 + 13),
    STR = C.STR * (level > 2 ? lerp(1, K.boost, 0.6) : K.boost),
    kind = quilted ? 10 : 2,
    ex = FS.exOf(real),
    full = R.r(0.8, 1.3),
    wrink = R.r(0.75, 1.35),
    pitch = R.r(0.08, 0.11),
    reach = R.r(0.1, 0.16) * clamp(mn / 0.3, 0.6, 1.2),
    lean = R.r(-0.5, 0.5),
    foldK = (fine ? 0.35 : 0.8) * wrink * STR * (two ? 1.3 : 1.15),
    gA = Math.min(0.011, mn * 0.04) * wrink * STR * (fine ? 1.15 : 1.35),
    dep = Math.min(0.018, mn * 0.055),
    qK = (dep / 0.016) * (1 + 0.2 * full) * (1 + 0.3 * (STR - 1)) * (o.ties ? 1.1 : 1),
    zz = H[2] - Math.min(rad + 0.01, d * 0.3),
    zip = o.zip !== !1,
    c0 = sw * 0.5,
    over = [];
  {
    const im = inv(K.m);
    for (const O of C.OVER) {
      if ([0, 1, 2].some((k) => K.c[k] + K.rad < O.lo[k] || K.c[k] - K.rad > O.hi[k])) continue;
      const P = O.P.map((p2) => xp(im, p2));
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i],
          b = P[i + 1];
        Math.max(a[2], b[2]) < -H[2] * 0.5 ||
          Math.min(a[0], b[0]) > H[0] + 0.05 ||
          Math.max(a[0], b[0]) < -H[0] - 0.05 ||
          Math.min(a[1], b[1]) > H[1] + 0.05 ||
          Math.max(a[1], b[1]) < -H[1] - 0.05 ||
          over.push([a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], b[2] - a[2], O.w / 2 + 0.008]);
      }
    }
  }
  const loose = B.tail ? [straps[0], -hh * 0.24, B.tail.a * 0.09, -0.1] : null,
    held = (x, y) => {
      let c = 1;
      for (let k = 0; k < marks.length; k++) {
        const m = marks[k],
          q = Math.max(Math.abs(x - m[0]) - m[2], Math.abs(y - m[1]) - m[3]);
        q < 0.05 && (c = Math.min(c, sstep(0.004, 0.05, q)));
      }
      return c;
    },
    at = { kind, ex, sid, ext: [0, 0] },
    puff = quilted ? C.puffer(at) : null,
    TF = [];
  {
    const EX = [-H[0] + rad * 0.5, ...straps.slice().sort((a, b) => a - b), H[0] - rad * 0.5],
      EY = [-H[1] + rad * 0.5, ...girth.slice().sort((a, b) => a - b), H[1] - rad * 0.5];
    for (let i = 0; i < EX.length - 1; i++)
      for (let j = 0; j < EY.length - 1; j++) {
        const cw = EX[i + 1] - EX[i],
          ch = EY[j + 1] - EY[j];
        if (cw < 0.08 || ch < 0.08) continue;
        const fl = R() < 0.5,
          n = quilted ? 0 : 1 + R.i(2),
          amp = Math.min(0.014, Math.min(cw, ch) * 0.06) * wrink * STR;
        for (let k = 0; k < n; k++) {
          const o1 = R.r(0.05, 0.4),
            o2 = R.r(0.6, 0.95),
            sh = (k - (n - 1) / 2) * 0.22;
          let ax = EX[i] + cw * (o1 + sh * 0.5),
            ay = EY[j] + ch * clamp(o1 * 0.6 - sh, 0.03, 0.97),
            bx = EX[i] + cw * (o2 + sh * 0.3),
            by = EY[j] + ch * clamp(o2 - sh, 0.03, 0.97);
          fl && ((ax = EX[i] + EX[i + 1] - ax), (bx = EX[i] + EX[i + 1] - bx));
          const L = Math.hypot(bx - ax, by - ay);
          L < 0.05 ||
            TF.push([
              ax,
              ay,
              (bx - ax) / L,
              (by - ay) / L,
              L,
              clamp(Math.min(cw, ch) * R.r(0.11, 0.17), 0.024, 0.05),
              amp * (k === 1 ? -0.8 : 1) * R.r(0.7, 1.2),
              R.r(-0.12, 0.12) * L,
            ]);
        }
      }
  }
  const SF = [];
  if (!quilted)
    for (let k = 0; k < 2; k++) {
      const L2 = [],
        hw = H[k ? 0 : 1],
        hd = H[2];
      for (let x = -hw + 0.06; x < hw - 0.05; x += R.r(0.12, 0.22)) {
        const sk = R.r(-0.6, 0.6),
          ax = x,
          ay = -hd * R.r(0.5, 1),
          bx = x + sk * hd * 1.6,
          by = hd * R.r(0.4, 0.95),
          L = Math.hypot(bx - ax, by - ay);
        L2.push([
          ax,
          ay,
          (bx - ax) / L,
          (by - ay) / L,
          L,
          R.r(0.022, 0.036),
          Math.min(0.012, hd * 0.1) * wrink * STR * (R() < 0.4 ? -0.8 : 1),
          R.r(-0.15, 0.15) * L,
        ]);
      }
      SF.push(L2);
    }
  const tension = (x, y, TF0 = TF) => {
      let o2 = 0;
      for (let k = 0; k < TF0.length; k++) {
        const F = TF0[k],
          dx = x - F[0],
          dy = y - F[1],
          t = (dx * F[2] + dy * F[3]) / F[4];
        if (t <= 0 || t >= 1) continue;
        const e = 4 * t * (1 - t),
          c = (dy * F[2] - dx * F[3] - F[7] * e) / (F[5] * (0.6 + 0.5 * e));
        c > -2.2 && c < 2.2 && (o2 += C.fold(c) * e * F[6]);
      }
      return o2;
    },
    out = { d: 0, s: 0, ao: 1, aux: 0 };
  let floorAt = null;
  const disp = (p2, q, a, s, u, v, W, Hh, step2) => {
      const n = q.n,
        front = sstep(-0.2, 0.7, n[2]),
        pn = front > 0 ? panel(p2) : 0.5,
        e = Math.min(u, v, W - u, Hh - v);
      let ds = 1,
        along = 0,
        sk = 0,
        sc = 0,
        sa = 0;
      for (let k = 0; k < straps.length; k++) {
        const t = Math.abs(p2[0] - straps[k]) - c0;
        t < ds &&
          a !== 0 &&
          ((ds = t), (sc = straps[k]), (sa = 0), (along = p2[1] + p2[2]), (sk = k * 2 + (p2[0] > straps[k] ? 1 : 0)));
      }
      for (let k = 0; k < girth.length; k++) {
        const t = Math.abs(p2[1] - girth[k]) - c0;
        t < ds &&
          a !== 1 &&
          ((ds = t),
          (sc = girth[k]),
          (sa = 1),
          (along = p2[0] + p2[2]),
          (sk = 20 + k * 2 + (p2[1] > girth[k] ? 1 : 0)));
      }
      const fr = sstep(0.002, 0.03, ds);
      let zf = 1,
        dz = 1;
      zip && a !== 2 && ((dz = Math.abs(p2[2] - zz) - 0.011), (zf = sstep(0, 0.02, dz)));
      const edge = sstep(0.004, Math.max(0.03, rad * 0.5), e) * (n[2] < -0.5 ? 0.2 : 1);
      ((at.ext[0] = W), (at.ext[1] = Hh));
      const f = quilted ? null : FS.field(u, v, at),
        fh = f ? f[0] : 0,
        fc = f ? f[1] : 0;
      let ce, cc;
      if (quilted) ((cc = E.pillow(u, v)), (ce = (cc - 0.4) * dep * sstep(0, 0.035, ds) * sstep(0, rad * 0.8, e)));
      else {
        const k = crease(p2, n);
        ((ce = k * ca), (cc = clamp(0.6 + k * 0.5)));
      }
      const sh = pn > 0 ? Math.pow(pn, 0.8 + 0.3 * (full - 1)) : 0,
        b =
          (pn - 0.4) * swell * front * (quilted ? 0.7 : 1) +
          (sh - pn) * swell * front +
          (pn > 0.3
            ? (0.25 + (full - 1)) * swell * front * sstep(0.3, 1, pn) * (1 + (lean * p2[0]) / H[0]) * 0.6 * STR
            : 0),
        m = fr * zf * edge;
      let r, rc;
      const gw = ds < reach ? C.gather(along, ds, fine ? pitch : pitch * 1.25, reach, sid + sk * 31, step2 * 0.9) : 0,
        zw =
          zip && a !== 2 && dz < 0.07
            ? C.gather(a === 0 ? p2[1] : p2[0], dz, 0.05, 0.07, sid + 77 + a + (p2[2] > zz ? 5 : 0), step2 * 0.9) * 0.5
            : 0;
      if (quilted) {
        const pk = fine && m > 0 ? C.pinch(u, v, sid, Math.max(0.006, step2 * 0.8)) : 0;
        ((r = ((puff(u, v) * 1.03 - 0.62) * 0.017 + pk * 0.003) * qK * m + (gw * 0.5 + zw * 0.6) * gA * edge * zf),
          (rc = (Math.exp(-C.seamD(u, v) / 0.012) * 0.8 + Math.max(0, -pk) * 0.5) * m + Math.max(0, -gw) * 0.5));
      } else {
        const kc = ce;
        let tf = front > 0 ? tension(p2[0], p2[1]) * front * (fine ? 1.2 : two ? 1.7 : 1.5) : 0;
        (a !== 2 &&
          SF.length &&
          (tf += tension(a === 0 ? p2[1] : p2[0], p2[2] * s, SF[a]) * (1 - front * 0.5) * (fine ? 1.3 : 1.4)),
          (r = ((fh - 0.0012) * foldK + tf) * m + kc * zf + (gw + zw) * gA * (fine ? 0.7 : 1) * edge * zf),
          (rc = fc * m * 0.3 + Math.max(0, -gw - zw) * 0.7 + Math.max(0, -tf) * 60));
      }
      const d0 = floorAt(u, v);
      let dd = lerp(d0, b + r * 0.85, sstep(0, 0.04, e)),
        sh2 = r + b;
      if (ds < 0.06) {
        const cap = Math.min(d0, 0.004) + Math.max(0, ds - 0.004) * 0.8;
        dd > cap && ((sh2 -= (dd - cap) * 0.5), (dd = cap));
      }
      if (zip && a !== 2 && dz < 0.03) {
        const cap = Math.max(d0, 0.002 + Math.max(0, dz) * 0.8);
        dd > cap && (dd = cap);
      }
      if (p2[2] > 0 && front > 0) {
        const hd = held(p2[0], p2[1]);
        if (
          (hd < 1 &&
            ((dd = Math.min(lerp(d0, dd, hd), Math.max(d0, 0.0015) + hd * 0.03)),
            (sh2 = lerp(Math.min(sh2, 0.002), sh2, hd)),
            (rc *= hd)),
          loose)
        ) {
          const t = clamp(((p2[0] - loose[0]) * loose[2] + (p2[1] - loose[1]) * loose[3]) / (loose[2] ** 2 + 0.01)),
            dl = Math.hypot(p2[0] - loose[0] - loose[2] * t, p2[1] - loose[1] - loose[3] * t) - c0;
          dl < 0.04 && (dd = Math.min(dd, 0.006 + t * 0.015 + Math.max(0, dl)));
        }
        if (B.handle && Math.abs(p2[0]) < B.handle.hw && Math.abs(p2[1] - B.handle.hy) < 0.04) {
          const t = (p2[0] / B.handle.hw + 1) / 2;
          dd = Math.min(dd, 0.002 + Math.sin(t * PI) ** 0.8 * 0.03);
        }
      }
      for (let k = 0; k < over.length; k++) {
        const O = over[k],
          x = q.p[0] - O[0],
          y = q.p[1] - O[1],
          l2 = O[3] * O[3] + O[4] * O[4] || 1,
          t = clamp((x * O[3] + y * O[4]) / l2),
          dl = Math.hypot(x - O[3] * t, y - O[4] * t) - O[6];
        if (dl > 0.05) continue;
        const gap = O[2] + O[5] * t - q.p[2] - 0.006;
        if (gap < -0.03 || n[2] < 0.7) continue;
        const cap = Math.max(gap, Math.min(d0, 0) - 0.01) + Math.max(0, dl) * 0.7;
        dd > cap && (dd = cap);
      }
      const ao0 = lerp(two ? 0.65 : 0.85, 1, sstep(-H[2], H[2] * 0.3, p2[2])),
        low = (1 - pn) * front,
        contact = ds < 0.02 ? (1 - sstep(-0.004, 0.02, ds)) * 0.12 : 0;
      return (
        (out.d = dd),
        (out.s = b + (sh2 - b) * (quilted ? (fine ? 1 : 1.2) : fine ? 1.15 : 1.45)),
        (out.ao =
          ao0 *
          (1 - cav * (low * 0.8 + (1 - cc) * 0.5 * (quilted ? 0.4 : 0.6))) *
          (1 - contact - clamp(rc) * (quilted ? 0.06 : 0.16))),
        (out.aux = clamp(q.c * ak + (1 - cc) * (two ? 0.2 : 0.03))),
        out
      );
    },
    faces = (B.only || FACES).filter(([a, s]) => !(a === 2 && s < 0 && o.back === !1)),
    rel = K.segs.filter((s) => s.k === 'relief'),
    big = Math.max(w, hh);
  let step = hi
    ? clamp(big / 70, 0.008, 0.012)
    : fine
      ? clamp(big / 52, 0.01, 0.018)
      : clamp(big / 34, 0.015, 0.028) / K.q;
  quilted && (step = hi ? 0.01 : fine ? 0.0125 : big > 0.8 || K.q < 1 ? 0.025 : 0.02);
  const faceInfo = faces.map(([a, s, i, j], n) => {
      const nn = [0, 0, 0];
      nn[a] = s;
      const f = C.facing(xp(K.m, mul(nn, H[a])), xd(K.m, nn));
      let see = B.only ? !0 : (Q.vis[a + ':' + s] && f > -0.2) || (a === 2 && s > 0);
      return (
        hi && (see = dot(norm(sub(K.T.eye, xp(K.m, mul(nn, H[a])))), xd(K.m, nn)) > -0.15 || (a === 2 && s > 0)),
        { a, s, i, j, seg: rel[n], see, floor: rel[n] ? C.floorOf(rel[n]) : () => 0 }
      );
    }),
    axis = (k, st) => {
      const ex2 = [];
      for (const c of k === 0 ? straps : k === 1 ? girth : [])
        for (const t of [-c0 - 0.004, c0 + 0.004]) ex2.push(c + t + H[k]);
      if (k === 2 && zip) for (const t of [-0.014, 0.014]) ex2.push(zz + t + H[k]);
      return C.stations(H[k] * 2, st, ex2, 0, quilted);
    };
  let AX = [axis(0, step), axis(1, step), axis(2, quilted ? step : step * 1.3)],
    FX = AX,
    fst = step;
  if (hi) {
    let area = 0;
    for (const F of faceInfo) F.see && (area += 4 * H[F.i] * H[F.j]);
    ((fst = Math.max(K.T.edge, Math.sqrt((2 * area) / Math.min(K.T.cap * 0.85, 15e4)))),
      quilted && (fst = 0.2 / Math.max(8, Math.round(0.2 / fst))),
      fst > step * 0.8 && ((step = quilted ? 0.0125 : fst * 1.5), (AX = [axis(0, step), axis(1, step), axis(2, step)])),
      (FX = [axis(0, fst), axis(1, fst), axis(2, fst)]));
  }
  const p = [0, 0, 0],
    body = () => {
      for (const F of faceInfo) {
        const { a, s, i, j } = F,
          W = H[i] * 2,
          Hh = H[j] * 2,
          du = [0, 0, 0],
          dv = [0, 0, 0];
        ((du[i] = 1), (dv[j] = 1));
        const flip = cross(du, dv)[a] * s < 0;
        if (((p[a] = s * H[a]), !F.see)) {
          hidden(F, W, Hh, flip);
          continue;
        }
        let U = AX[i],
          V = AX[j],
          nu = U.length,
          n = nu * V.length,
          Bp = new Float32Array(n * 3),
          N = new Float32Array(n * 3),
          D = new Float32Array(n),
          S = new Float32Array(n),
          A = new Float32Array(n),
          X2 = new Float32Array(n);
        const G = baseGrid(a, s, i, j, W, Hh);
        floorAt = F.floor;
        const q = { p: [0, 0, 0], n: [0, 0, 0], c: 0 };
        for (let y = 0, k = 0; y < V.length; y++)
          for (let x = 0; x < nu; x++, k++) {
            const u = U[x],
              v = V[y];
            ((p[i] = u - H[i]), (p[j] = v - H[j]));
            const border = x === 0 || y === 0 || x === nu - 1 || y === V.length - 1;
            let qq = q;
            border ? (qq = surf(p)) : G(u, v, q);
            for (let c = 0; c < 3; c++) ((Bp[k * 3 + c] = qq.p[c]), (N[k * 3 + c] = qq.n[c]));
            const r = disp(p, qq, a, s, u, v, W, Hh, step);
            ((D[k] = border ? edgeD(p, qq) : r.d), (S[k] = border ? D[k] : r.s), (A[k] = r.ao), (X2[k] = r.aux));
          }
        if (hi) {
          const su = TP.sampler(U, FX[i]),
            sv = TP.sampler(V, FX[j]),
            ch = V.length,
            up = (x, st) => TP.upsample(x, nu, ch, su, sv, st);
          ((Bp = up(Bp, 3)),
            (N = up(N, 3)),
            ([D, S, A, X2] = [D, S, A, X2].map((x) => up(x))),
            (U = FX[i]),
            (V = FX[j]),
            (nu = U.length),
            (n = nu * V.length));
        }
        const BN = new Float32Array(n * 3);
        for (let y = 0; y < V.length; y++)
          for (let x = 0; x < nu; x++) {
            if (x && y && x < nu - 1 && y < V.length - 1) {
              x = nu - 2;
              continue;
            }
            const k = y * nu + x;
            ((p[i] = U[x] - H[i]), (p[j] = V[y] - H[j]));
            const qq = surf(p),
              t = borderN(p, qq);
            for (let c = 0; c < 3; c++) ((Bp[k * 3 + c] = qq.p[c]), (N[k * 3 + c] = qq.n[c]), (BN[k * 3 + c] = t[c]));
            D[k] = S[k] = edgeD(p, qq);
          }
        C.sheet(h, mat, U, V, Bp, N, D, S, A, X2, {
          ew: W,
          eh: Hh,
          flip,
          seed,
          gain: lerp(gain, 1, fine ? 0.35 : 0.1),
          normals: BN,
        });
      }
    },
    edgeD = (p2, q) => {
      const f = sstep(-0.2, 0.7, q.n[2]);
      return f <= 0 ? 0 : (panel(p2) - 0.4) * swell * f * (quilted ? 0.7 : 1);
    },
    bcache = new Map(),
    borderN = (p2, q0) => {
      const key =
        (Math.round(p2[0] * 2e3) + 4096) * 67108864 +
        (Math.round(p2[1] * 2e3) + 4096) * 8192 +
        Math.round(p2[2] * 2e3) +
        4096;
      let r = bcache.get(key);
      if (r) return r;
      const q = q0 || surf(p2),
        n = q.n,
        t1 = Math.abs(n[0]) < 0.8 ? norm(cross(n, X)) : norm(cross(n, Y)),
        t2 = cross(n, t1),
        e = 0.02,
        cl = (v) => [clamp(v[0], -H[0], H[0]), clamp(v[1], -H[1], H[1]), clamp(v[2], -H[2], H[2])],
        da = sub(surf(cl(madd(p2, t1, e))).p, surf(cl(madd(p2, t1, -e))).p),
        db = sub(surf(cl(madd(p2, t2, e))).p, surf(cl(madd(p2, t2, -e))).p);
      return (
        (r = cross(da, db)),
        len(r) < 1e-9 ? (r = n) : ((r = norm(r)), dot(r, n) < 0 && (r = mul(r, -1)), dot(r, n) < 0.5 && (r = n)),
        bcache.set(key, r),
        r
      );
    };
  function baseGrid(a, s, i, j, W, Hh) {
    const ni = Math.max(4, Math.ceil(W / 0.025)),
      nj = Math.max(4, Math.ceil(Hh / 0.025)),
      G = new Float32Array((ni + 1) * (nj + 1) * 7),
      pp = [0, 0, 0];
    pp[a] = s * H[a];
    for (let y = 0, k = 0; y <= nj; y++)
      for (let x = 0; x <= ni; x++, k += 7) {
        ((pp[i] = (x / ni) * W - H[i]), (pp[j] = (y / nj) * Hh - H[j]));
        const q = surf(pp);
        G.set([q.p[0], q.p[1], q.p[2], q.n[0], q.n[1], q.n[2], q.c], k);
      }
    return (u, v, q) => {
      const fx = clamp(u / W) * ni,
        fy = clamp(v / Hh) * nj,
        x = Math.min(ni - 1, fx | 0),
        y = Math.min(nj - 1, fy | 0),
        tx = fx - x,
        ty = fy - y,
        k = (y * (ni + 1) + x) * 7,
        k2 = k + (ni + 1) * 7,
        w00 = (1 - tx) * (1 - ty),
        w10 = tx * (1 - ty),
        w01 = (1 - tx) * ty,
        w11 = tx * ty;
      for (let c = 0; c < 6; c++) {
        const val = G[k + c] * w00 + G[k + 7 + c] * w10 + G[k2 + c] * w01 + G[k2 + 7 + c] * w11;
        c < 3 ? (q.p[c] = val) : (q.n[c - 3] = val);
      }
      const l = 1 / (Math.sqrt(q.n[0] ** 2 + q.n[1] ** 2 + q.n[2] ** 2) || 1);
      ((q.n[0] *= l),
        (q.n[1] *= l),
        (q.n[2] *= l),
        (q.c = G[k + 6] * w00 + G[k + 13] * w10 + G[k2 + 6] * w01 + G[k2 + 13] * w11));
    };
  }
  function hidden(F, W, Hh, flip) {
    const { a, s, i, j } = F,
      U = FX[i],
      V = FX[j],
      pp = [0, 0, 0];
    ((pp[a] = s * H[a]), h.use(mat, W, Hh, seed));
    const ring = [];
    for (let x = 0; x < U.length - 1; x++) ring.push([U[x], 0]);
    for (let y = 0; y < V.length - 1; y++) ring.push([W, V[y]]);
    for (let x = U.length - 1; x > 0; x--) ring.push([U[x], Hh]);
    for (let y = V.length - 1; y > 0; y--) ring.push([0, V[y]]);
    const vert = (u, v) => {
        ((pp[i] = u - H[i]), (pp[j] = v - H[j]));
        const q = surf(pp),
          ed = edgeD(pp, q);
        return (
          (h.ao = lerp(two ? 0.65 : 0.85, 1, sstep(-H[2], H[2] * 0.3, pp[2]))),
          (h.aux = q.c * ak),
          h.v(
            q.p[0] + q.n[0] * ed,
            q.p[1] + q.n[1] * ed,
            q.p[2] + q.n[2] * ed,
            q.n[0],
            q.n[1],
            q.n[2],
            u,
            v,
            du3[0],
            du3[1],
            du3[2],
          )
        );
      },
      du3 = [0, 0, 0];
    du3[i] = 1;
    const tri = (x, y, z) => (flip ? h.tri(x, z, y) : h.tri(x, y, z)),
      O = ring.map(([u, v]) => vert(u, v)),
      inner = [],
      idx = [];
    for (let k = 0; k < ring.length; k++) {
      const [u, v] = ring[k];
      (k % 6 === 0 || ((u === 0 || u === W) && (v === 0 || v === Hh))) &&
        (idx.push(k), inner.push(vert(lerp(u, W / 2, 0.3), lerp(v, Hh / 2, 0.3))));
    }
    const c = vert(W / 2, Hh / 2);
    for (let m = 0; m < idx.length; m++) {
      const k0 = idx[m],
        k1 = m + 1 < idx.length ? idx[m + 1] : ring.length,
        i0 = inner[m],
        i1 = inner[(m + 1) % idx.length];
      for (let k = k0; k < k1; k++) tri(O[k], O[(k + 1) % ring.length], i0);
      (tri(O[k1 % ring.length], i1, i0), tri(i0, i1, c));
    }
    ((h.ao = 1), (h.aux = 0));
  }
  if (B.only) {
    body();
    return;
  }
  const around = (ax, val, st, from = 0, to = 4) => {
      const [i, j] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1],
        Cn = [
          [1, 1],
          [-1, 1],
          [-1, -1],
          [1, -1],
        ],
        out2 = [];
      for (let c = from; c < to; c++) {
        const A = Cn[c % 4],
          Bq = Cn[(c + 1) % 4],
          k = A[0] !== Bq[0] ? i : j,
          n = Math.max(4, Math.ceil((H[k] * 2) / st));
        for (let m = 0; m < n; m++) {
          const e = (m / n) * 2 - 1,
            t = (Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.25) + 1) / 2,
            p3 = [0, 0, 0];
          ((p3[ax] = val), (p3[i] = lerp(A[0], Bq[0], t) * H[i]), (p3[j] = lerp(A[1], Bq[1], t) * H[j]), out2.push(p3));
        }
      }
      const E2 = Cn[to % 4],
        p2 = [0, 0, 0];
      return ((p2[ax] = val), (p2[i] = E2[0] * H[i]), (p2[j] = E2[1] * H[j]), out2.push(p2), out2);
    },
    lift = (P, l) => {
      const Qs = P.map(surf),
        pts = [],
        ns = [],
        m = Qs.length - 1;
      for (let i = 0; i <= m; i++) {
        const q = Qs[i];
        let n = q.n;
        const t = sub(Qs[Math.min(m, i + 1)].p, Qs[Math.max(0, i - 1)].p),
          tl = len(t);
        if (tl > 1e-6) {
          const r = madd(n, t, -dot(n, t) / (tl * tl)),
            rl = len(r);
          rl > 0.5 && (n = mul(r, 1 / rl));
        }
        (pts.push(madd(q.p, n, typeof l == 'function' ? l(P[i], i) : l)), ns.push(n));
      }
      return { pts, ns };
    },
    rich = hi && K.T.cap > 1e5,
    pst = rich ? 0.02 : fine ? 0.04 : 0.06,
    wl = fine ? 2 : 1,
    seen = (a, s) => faceInfo.some((f) => f.a === a && f.s === s && f.see),
    seams = () => {
      if (lv < 2) return;
      const pr = clamp(mn * 0.012, 0.003, 0.0045) * 1.1,
        run = (P) => {
          const Q2 = P.map((p2) => {
            const q = surf(p2);
            return madd(q.p, q.n, 0.0012 + edgeD(p2, q));
          });
          rich
            ? TP.twisted(h, bind, Q2, pr, { sides: 16, lay: 0.05, depth: 0.06, strands: 2, seed })
            : C.cord(h, bind, Q2, pr, fine ? 10 : 6, { seed });
        };
      run(around(2, H[2], pst));
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          ((lv > 2 && (Q.vis['0:' + a] || Q.vis['1:' + b])) || (fine && seen(0, a) && seen(1, b))) &&
            run(C.lin(H[2], -H[2], Math.ceil((H[2] * 2) / pst)).map((z) => [a * H[0], b * H[1], z]));
    },
    coarseAt = (p2) => {
      for (const F of faceInfo)
        if (Math.abs(p2[F.a] - F.s * H[F.a]) < 1e-6) return F.floor(p2[F.i] + H[F.i], p2[F.j] + H[F.j]);
      return 0;
    },
    clear = (p2, ax) => {
      const q = surf(p2);
      let need = coarseAt(p2);
      for (const t of CLEAR) {
        const e = p2.slice();
        e[ax] = clamp(p2[ax] + t * c0, -H[ax], H[ax]);
        const r = surf(e);
        need = Math.max(need, dot(sub(r.p, q.p), q.n) + coarseAt(e));
      }
      return clamp(need - 0.004, 0, 0.016) * 0.8;
    },
    im0 = inv(K.m),
    raise = (m) => {
      const l = xp(im0, [m[12], m[13], m[14]]);
      let best = 1,
        ax = 0,
        val = 0;
      for (const x of straps) Math.abs(l[0] - x) < best && ((best = Math.abs(l[0] - x)), (ax = 0), (val = x));
      for (const y of girth) Math.abs(l[1] - y) < best && ((best = Math.abs(l[1] - y)), (ax = 1), (val = y));
      if (best > 0.08) return 0;
      const p2 = [l[0], l[1], H[2]];
      return ((p2[ax] = val), clear(p2, ax));
    };
  let built = !1,
    runI = 0;
  const runs = [...straps.map((x) => [0, x, 0.007]), ...girth.map((y) => [1, y, 0.011])];
  C.replay(h, K, (s) => {
    const a = s.a;
    if (s.k === 'relief') return (built || ((built = !0), body(), seams()), !0);
    if (s.k === 'wire') return lv > 1 && runI === 0 && a[0] === bind && a[4]?.seed === seed;
    if (s.k === 'webbing') {
      const [m, P, wd, up, th, op = {}] = a;
      if (runI < runs.length && m === web && wd === sw && th === 0.004) {
        const [ax, val, l] = runs[runI++],
          path = o.back === !1 ? around(ax, val, pst, 3, 6) : around(ax, val, pst);
        let up2 = path.map((p2) => clear(p2, ax));
        const w2 = Math.max(1, Math.round(0.05 / pst));
        up2 = up2.map((_, i) => {
          let mx = 0;
          for (let k = -w2; k <= w2; k++) {
            const v = up2[clamp(i + k, 0, up2.length - 1)] * (1 - Math.abs(k) / (w2 + 2));
            v > mx && (mx = v);
          }
          return mx;
        });
        const L = lift(
          path,
          (p2, i) =>
            up2[i] +
            (ax === 1
              ? l -
                0.003 +
                0.0045 *
                  Math.max(0, ...straps.map((x) => 1 - sstep(c0, c0 + 0.03, Math.abs(p2[0] - x)))) *
                  (Math.abs(p2[2]) > H[2] - 1e-6 ? 1 : 0)
              : l),
        );
        return (
          C.webbing(h, m, L.pts, wd, (i) => L.ns[i], 0.004, { lv: wl, seed: op.seed ?? s.seed, skirt: 0.009 }),
          !0
        );
      }
      if (m === web && Math.abs(wd - sw * 0.95) < 1e-9) {
        if (P.length === 2) return !0;
        const S2 = spline(P, fine ? 4 : 2).map((q) => {
          let best = 1,
            ax = 0,
            val = 0;
          for (const x of straps) Math.abs(q[0] - x) < best && ((best = Math.abs(q[0] - x)), (ax = 0), (val = x));
          for (const y of girth) Math.abs(q[1] - y) < best && ((best = Math.abs(q[1] - y)), (ax = 1), (val = y));
          const pp = [q[0], q[1], H[2]];
          return ((pp[ax] = val), [q[0], q[1], q[2] + clear(pp, ax)]);
        });
        return (
          C.webbing(h, m, S2, wd, Z, 0.003, { lv: wl, seed: s.seed, skirt: 0.004 }),
          C.foldedEnd(h, m, S2, null, wd, 0.0026, fine, s.seed, 0.02),
          !0
        );
      }
      if (th === 0.002 && (wd === 0.022 || wd === 0.02)) {
        const L = lift(around(2, zz, pst), (p2) => {
          const q = surf(p2);
          return 0.0045 + (quilted ? 0 : crease(p2, q.n) * ca) + Math.max(0, edgeD(p2, q));
        });
        return (C.webbing(h, m, L.pts, wd, (i) => L.ns[i], 0.002, { lv: wl, seed: s.seed, skirt: 0.003 }), !0);
      }
      return !1;
    }
    const up3 = raise(s.m);
    return up3 <= 5e-4 ? !1 : (C.keep(h, K, s.i0, s.i1, [s.m[8] * up3, s.m[9] * up3, s.m[10] * up3]), !0);
  });
}
export { bag };
