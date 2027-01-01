//
import * as k from './kit.js';
import * as PR from './profile.js';
const {
  rad,
  tan,
  rod,
  tube,
  box,
  bar,
  collar,
  lerp,
  lerp3,
  add,
  madd,
  mul,
  norm,
  sub,
  cross,
  dot,
  neg,
  dist,
  clamp,
  smooth,
  PI,
  D2R,
  X,
  Y,
  Z,
  T,
  M,
  basis,
  sweep,
  cyl,
  lathe,
  frameY,
  arr,
  onHull,
  cb,
  loft,
  bezier,
  quadN,
  poly,
} = k;
const { radius, point, normalAt } = PR;

//
function samples(len, near0, near1, n) {
  const a = [0, ...near0.map((d) => d / len)],
    b = [...near1.map((d) => 1 - d / len), 1];
  const lo = a[a.length - 1],
    hi = b[0];
  for (let i = 1; i < n; i++) a.push(lerp(lo, hi, i / n));
  return [...a, ...b];
}
const rim = (r, n) => arr(n + 1, (t) => r * (1 - Math.cos((t * PI) / 2))).slice(1);

export function flaps(K) {
  for (const F of PR.FLAPS) {
    body(K, F);
    fairing(K, F);
  }
}

function body(K, F) {
  const big = F.xa < 0,
    [A, B, C, D] = F.outline;
  const gt = K.skin('flapTile', F.id, 'tile'),
    gr = F.rimTile ? K.skin('flapTile', F.id, 'tileRim') : gt,
    rk = F.rimTile ? PR.TILE.size / F.rimTile : 1,
    gs = K.skin('flapSteel', F.id, big ? 'flapSheet' : 'flapSheetF');
  const L0 = B[0] - A[0],
    L1 = C[0] - D[0],
    S0 = F.reach;
  //
  const T0 = F.thick / 2,
    T1 = T0 * F.tipK;
  const nr = K.n(7, 5);
  //
  const nMid = K.n(big ? 12 : 9, 6),
    nW = 2;
  const leLen = Math.hypot(C[0] - B[0], C[1] - B[1]);
  const l2 = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)],
    sq = (u, v) => l2(l2(A, D, v), l2(B, C, v), u);
  const rowU = (v) => {
    const p0 = sq(0, v),
      p1 = sq(1, v),
      len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const du = [(p1[0] - p0[0]) / len, (p1[1] - p0[1]) / len];
    //
    const sinA = Math.abs(du[0] * (C[1] - B[1]) - du[1] * (C[0] - B[0])) / leLen;
    const T = F.slab(...p1),
      r = T * 1.15;
    const back = [...rim(r, nr), lerp(r, F.wrapW, 0.5), F.wrapW].map((d) => d / sinA).reverse();
    const front = big ? [0.02, 0.07] : [0.008, 0.02, 0.04, 0.07];
    return samples(len, front, back, nMid);
  };
  //
  const colV = () => {
    const p0 = sq(0.3, 0),
      p1 = sq(0.3, 1),
      len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const tl = Math.hypot(D[0] - C[0], D[1] - C[1]);
    const sinA = Math.abs(((p1[0] - p0[0]) / len) * (D[1] - C[1]) - ((p1[1] - p0[1]) / len) * (D[0] - C[0])) / tl;
    const r = T1 * 1.15;
    const back = [...rim(r, nr), lerp(r, F.wrapW, 0.5), F.wrapW].map((d) => d / sinA).reverse();
    return samples(len, [0.15, 0.4], back, K.n(8, 5));
  };
  const V = colV(),
    U = V.map(rowU);
  const nu = U[0].length - 1,
    nv = V.length - 1,
    nRim = nr + nW;
  const vert = (g, i, j, face) => {
    const [s, c] = F.sc(U[j][i], V[j]);
    //
    const h = F.halfSC(s, c),
      T = F.slab(s, c),
      drop = (T - h) * 0.6;
    const e = F.fromEdge(s, c),
      e2 = F.fromEdge(s + 0.05, c) - e,
      e3 = F.fromEdge(s, c + 0.05) - e,
      el = Math.hypot(e2, e3) || 1;
    const uv =
      face > 0 && g === gs
        ? [F.seams && !k.SKIN ? F.fromTrail(s, c) : s, F.fromRoot(s, c)]
        : [s - (e2 / el) * drop, c - (e3 / el) * drop];
    if (g === gr && rk !== 1) {
      uv[0] *= rk;
      uv[1] *= rk;
    }
    return g.vert(...F.atSC(s, c, face), ...F.normalSC(s, c, face), uv[0], uv[1], 1, 0, 0);
  };
  const grid = (g, i0, i1, j0, j1, face) => {
    const b = g.nv,
      W = i1 - i0 + 1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) vert(g, i, j, face);
    for (let j = 0; j < j1 - j0; j++)
      for (let i = 0; i < i1 - i0; i++) {
        const q = b + j * W + i;
        g.quad(q, q + 1, q + W + 1, q + W);
      }
  };
  if (gr === gt) grid(gt, 0, nu, 0, nv, -1);
  else {
    grid(gt, 0, nu - nr, 0, nv - nr, -1);
    grid(gr, nu - nr, nu, 0, nv, -1);
    grid(gr, 0, nu - nr, nv - nr, nv, -1);
  }
  grid(gs, 0, nu - nRim, 0, nv - nRim, 1);
  grid(gr, nu - nRim, nu, 0, nv, 1);
  grid(gr, 0, nu - nRim, nv - nRim, nv, 1);
  //
  //
  const te = norm(cross(sub(F.pos(...D), F.pos(...A)), F.up)),
    teN = te[0] > 0 ? neg(te) : te;
  const gte = K.skin('flapSteel', F.id, 'flapEdge');
  if (big)
    for (let j = 0; j < nv; j++) {
      const p = F.sc(0, V[j]),
        q = F.sc(0, V[j + 1]);
      const g = j >= nv - nRim ? K.skin('flapTile', F.id, 'tileEdge') : gte;
      quadN(g, F.atSC(...p, 1), F.atSC(...q, 1), F.atSC(...q, -1), F.atSC(...p, -1), teN);
    }
  else {
    //
    const along = norm(sub(F.pos(...D), F.pos(...A)));
    const plate = (g, j0, j1) => {
      const b = g.nv,
        W = 5;
      for (let j = j0; j <= j1; j++) {
        const p = F.sc(0, V[j]),
          h = F.halfSC(...p),
          o = F.pos(...p);
        for (let i = 0; i < W; i++) {
          const w = 1 - (2 * i) / (W - 1),
            q = madd(madd(o, F.up, w * h), teN, 0.02 * (1 - w * w) * Math.min(1, h / 0.1));
          const n =
            Math.abs(w) > 0.99 ? norm(add(F.normalSC(...p, Math.sign(w)), teN)) : norm(madd(teN, F.up, w * 0.5));
          g.vert(...q, ...n, V[j] * F.span, w * h, ...along);
        }
      }
      for (let j = 0; j < j1 - j0; j++)
        for (let i = 0; i < W - 1; i++) {
          const q = b + j * W + i;
          g.quad(q, q + 1, q + W + 1, q + W);
        }
    };
    plate(gte, 0, nv - nRim);
    plate(K.skin('flapTile', F.id, 'tileEdge'), nv - nRim, nv);
  }
  //
  const fr = (v, w, o = 0.004) => {
    const [s, c] = F.sc(0, v);
    return madd(F.pos(s, c, w), teN, o);
  };
  const nse = big ? 5 : 0;
  for (let i = 1; i < nse; i++) {
    const v = (i / nse) * 0.9,
      h = F.half(0, v) * 0.96;
    quadN(K.g('gun'), fr(v, -h), fr(v + 0.004, -h), fr(v + 0.004, h), fr(v, h), teN);
    const w = v - 0.08,
      hh = 0.035;
    if (big) quadN(K.g('void'), fr(w, -hh), fr(w + 0.02, -hh), fr(w + 0.02, hh), fr(w, hh), teN);
  }
  //
  const hr = T0 * 1.02,
    H = (s) => madd(F.a, F.axis, s);
  const inb = norm(cross(F.axis, F.up)),
    inw = dot(inb, F.dir) > 0 ? neg(inb) : inb;
  const nseg = K.n(24, 14),
    sEnd = F.len - 0.25;
  const barrel = (g, a0, a1, n) =>
    loft(
      g,
      n,
      nseg,
      (i, j) => {
        const s = lerp(0, sEnd, j / nseg),
          a = lerp(a0, a1, i / n),
          r = hr * (s > sEnd - 0.8 ? lerp(1, 0.55, (s - sEnd + 0.8) / 0.8) : 1);
        return [...madd(madd(H(s), F.up, Math.cos(a) * r), inw, Math.sin(a) * r), s, a * hr];
      },
      (p, i, j) => sub(p, H(lerp(0, sEnd, j / nseg))),
    );
  const nb = big ? 5 : K.n(10, 6);
  barrel(K.skin('flapTile', F.id, 'tileS'), PI * 0.5, PI, nb);
  barrel(big ? K.g('ssD') : K.skin('coverSteel', F.id, 'sheet'), 0, PI * 0.5, nb);
  if (big)
    poly(
      gte,
      arr(13, (t) => madd(madd(H(0), F.up, Math.cos(t * PI) * hr), inw, Math.sin(t * PI) * hr)),
      neg(F.axis),
    );
  //
  else
    poly(
      gte,
      arr(nb * 2 + 1, (t) => madd(madd(H(0.05), F.up, Math.cos(t * PI) * hr), inw, Math.sin(t * PI) * hr)),
      neg(F.axis),
    );
}

//
function fairing(K, F) {
  const big = F.xa < 0,
    side = F.side,
    T0 = F.thick / 2;
  const gc = K.skin('coverTile', F.id, 'tileS'),
    gcs = K.skin('coverSteel', F.id, 'sheet');
  const x0 = F.xa - F.aft,
    x1 = F.xb + F.fore;
  //
  const hOff = (x) => {
    const q = F.hinge(clamp(x, F.xa, F.xb));
    return Math.hypot(q[1], q[2]) - radius(clamp(x, F.xa, F.xb));
  };
  const centre = (x) => {
    if (x >= F.xa && x <= F.xb) return F.hinge(x);
    const e = clamp(x, F.xa, F.xb),
      q = F.hinge(e),
      th = Math.atan2(q[2], q[1]),
      r = radius(x) + hOff(e);
    return [x, r * Math.cos(th), r * Math.sin(th)];
  };
  const thAt = (x) =>
    Math.atan2(
      ...(() => {
        const q = centre(x);
        return [q[2], q[1]];
      })(),
    ) / D2R;
  //
  const sc = (x) => (x > F.xb ? Math.max(0, 1 - ((x - F.xb) / F.fore) ** 1.6) ** 0.8 : 1);
  const inb = norm(cross(F.axis, F.up)),
    outw = dot(inb, F.dir) > 0 ? inb : neg(inb);
  const foot = (x, w, h = -0.03) => {
    const r = Math.max(1, radius(x));
    return point(x, thAt(x) - (side * w) / r / D2R, h);
  }; //
  //
  const half = (x, sgn, n) => {
    const k1 = sc(x),
      c = centre(x),
      W = (sgn < 0 ? F.cover : F.lee) * (0.35 + 0.65 * k1);
    const base = foot(x, 0, 0),
      nrm = normalAt(x, thAt(x));
    const cc = lerp3(madd(base, nrm, -0.05), c, k1);
    const r = (T0 + (big ? 0.07 : 0.05)) * Math.max(0.05, k1);
    const S = mul(F.up, sgn);
    const f0 = foot(x, sgn * W);
    const lip = madd(madd(cc, S, r), outw, (sgn < 0 ? 0.15 : 0.04) * k1);
    const c1 = madd(lerp3(f0, base, sgn < 0 ? 0.5 : 0.3), nrm, sgn < 0 ? 0.05 : 0.12 * k1);
    const c2 = madd(madd(cc, S, r * 1.1), outw, -0.3 * k1 - 0.03);
    return bezier(f0, c1, c2, lip, n);
  };
  const xs = [];
  const na = big ? 1 : 0,
    nf = K.n(10, 6),
    nm = K.n(big ? 24 : 20, 12);
  for (let i = 0; i < na; i++) xs.push(lerp(x0, F.xa, 1 - Math.cos(((i / na) * PI) / 2)));
  for (let i = 0; i <= nm; i++) xs.push(lerp(F.xa, F.xb, i / nm));
  for (let i = 1; i <= nf; i++) xs.push(lerp(F.xb, x1, Math.sin(((i / nf) * PI) / 2)));
  const nh = big ? K.n(10, 6) : K.n(16, 8);
  const strip = (g, list, sgn, i0, i1, skip) => {
    const S = list.map((x) => half(x, sgn, nh));
    loft(
      g,
      i1 - i0,
      list.length - 1,
      (i, j) => {
        let acc = 0;
        for (let q = 1; q <= i + i0; q++) acc += dist(S[j][q - 1], S[j][q]);
        return [...S[j][i + i0], list[j], acc];
      },
      (p, i, j) => add(sub(p, foot(list[j], 0, -0.6)), mul(F.up, sgn * 0.3)),
      { skip },
    );
    return S;
  };
  //
  strip(gc, xs, -1, 0, nh);
  //
  const mid = xs.filter((x) => x >= F.xa - 1e-6 && x <= F.xb + 1e-6);
  const holes = big ? [0.1, 0.36, 0.62, 0.86] : [];
  const isHole = (i, j) => {
    const t = (j + 0.5) / nm;
    return i >= nh * 0.4 && i < nh * 0.8 && holes.some((h) => Math.abs(t - h) < (big ? 0.03 : 0.05));
  };
  const inCap = big ? [] : mid.filter((x) => x >= PR.TILE.capX - 0.2);
  const SL = strip(gcs, inCap.length ? mid.filter((x) => x <= inCap[0]) : mid, 1, 0, nh, isHole);
  if (inCap.length > 1) strip(gc, inCap, 1, 0, nh);
  //
  for (let j = 0; j < nm; j++)
    for (let i = 0; i < nh; i++)
      if (isHole(i, j)) {
        const q = [SL[j][i], SL[j][i + 1], SL[j + 1][i + 1], SL[j + 1][i]];
        const inn = q.map((p, e) => lerp3(p, foot(mid[j + (e > 1 ? 1 : 0)], 0.1, -0.1), 0.45));
        quadN(K.g('void'), ...inn, F.up);
        const nb = [
          [i, j - 1, 0, 1],
          [i + 1, j, 1, 2],
          [i, j + 1, 2, 3],
          [i - 1, j, 3, 0],
        ];
        const cen = mul(q.reduce(add), 0.25);
        for (const [a, b, e, f] of nb) if (!isHole(a, b)) quadN(K.g('gun'), q[e], q[f], inn[f], inn[e], sub(cen, q[e]));
      }
  //
  for (const sgn of [-1, 1])
    loft(
      K.g('dark'),
      1,
      nm,
      (i, j) => {
        const p = half(mid[j], sgn, nh)[nh],
          c = centre(mid[j]);
        return [...(i ? madd(madd(c, F.up, sgn * T0 * 0.8), outw, -0.05) : p), mid[j], i * 0.1];
      },
      () => outw,
    );
  //
  const cap = (list) => {
    if (list.length < 2) return;
    const full = list.map((x) => {
      const a = half(x, -1, nh),
        b = half(x, 1, nh),
        k1 = sc(x),
        c = lerp3(foot(x, 0, -0.05), centre(x), k1);
      const top = madd(c, outw, big ? (T0 + 0.1) * k1 * 1.1 : T0 * 0.3 * k1);
      const arc = bezier(a[nh], lerp3(a[nh], top, 0.9), lerp3(b[nh], top, 0.9), b[nh], 8);
      return [...a, ...arc.slice(1, -1), ...b.reverse()];
    });
    const m = full[0].length - 1,
      cut = nh + 5;
    const part = (g, i0, i1) =>
      loft(
        g,
        i1 - i0,
        list.length - 1,
        (i, j) => [...full[j][i + i0], list[j], (i + i0) * 0.12],
        (p, i, j) => sub(p, foot(list[j], 0, -0.8)),
      );
    if (big) {
      part(gc, 0, cut);
      part(gcs, cut, m);
    } else part(gc, 0, m);
    return full;
  };
  const fore = cap(xs.filter((x) => x >= F.xb - 1e-6));
  //
  const aft = xs.filter((x) => x <= F.xa + 1e-6);
  //
  const step = (sec, n) => poly(K.g('ssD'), sec.slice(nh - 2, sec.length - nh + 2), n);
  step(fore[0], neg(X));
  if (big) {
    strip(gc, aft, -1, 0, nh);
    strip(gcs, aft, 1, 0, nh);
    const endS = [...half(x0, -1, nh), madd(centre(x0), outw, -T0 * 0.5), ...half(x0, 1, nh).reverse()];
    const g = K.g('ssD'),
      c0 = foot(x0, 0, -0.1);
    for (let i = 0; i < endS.length - 1; i++) poly(g, [c0, endS[i], endS[i + 1]], neg(X));
  } else {
    //
    //
    const x = F.xa,
      O = foot(x, 0, 0),
      up = normalAt(x, thAt(x));
    const acr = norm(cross(X, up)),
      back = [-1, 0, 0];
    const to2 = (p) => {
      const r = sub(p, O);
      return [dot(r, acr), dot(r, up), O[0] - p[0]];
    };
    const a = half(x, -1, nh),
      b = half(x, 1, nh),
      c = centre(x),
      na2 = 16;
    //
    const ta = norm(sub(a[nh], a[nh - 1])),
      tb = norm(sub(b[nh], b[nh - 1]));
    const arc = bezier(a[nh], madd(a[nh], ta, 0.05), madd(b[nh], tb, 0.07), b[nh], na2);
    const raw = [...a, ...arc.slice(1, -1), ...b.slice().reverse()],
      m = raw.length - 1;
    const A2 = raw.map(to2);
    //
    let B2 = A2.map((p) => p.slice());
    for (let it = 0; it < 16; it++)
      B2 = B2.map((p, i) =>
        i === 0 || i === m ? p : [0, 1, 2].map((e) => (B2[i - 1][e] + 2 * p[e] + B2[i + 1][e]) / 4),
      );
    const midU = 0,
      midV = to2(c)[1] * 0.4;
    const n2 = B2.map((p, i) => {
      const u = B2[Math.max(0, i - 1)],
        v = B2[Math.min(m, i + 1)],
        d = [v[0] - u[0], v[1] - u[1]],
        l = Math.hypot(...d) || 1;
      let n = [d[1] / l, -d[0] / l];
      if (n[0] * (p[0] - midU) + n[1] * (p[1] - midV) < 0) n = [-n[0], -n[1]];
      return n;
    });
    const nj = K.n(14, 8),
      depth = 0.32;
    const footV = (u) => {
      const r = radius(x);
      return Math.sqrt(Math.max(0, r * r - u * u)) - r - 0.08;
    };
    const Q = [];
    for (let j = 0; j <= nj; j++) {
      const e = ((j / nj) * PI) / 2,
        s = Math.sin(e),
        f = Math.max(0, Math.cos(e)),
        bl = smooth(0, 0.35, s);
      Q.push(
        A2.map((p, i) => {
          const q = [0, 1, 2].map((k2) => lerp(p[k2], B2[i][k2], bl));
          const u = lerp(midU, q[0], 1 - 0.15 * s),
            fv = Math.min(footV(u), q[1]);
          return [u, fv + (q[1] - fv) * f, q[2] + depth * s];
        }),
      );
    }
    const W3 = (q) => madd(madd(madd(O, acr, q[0]), up, q[1]), back, q[2]);
    const N3 = (i, j) => {
      const du = sub(W3(Q[j][Math.min(m, i + 1)]), W3(Q[j][Math.max(0, i - 1)])),
        dv = sub(W3(Q[Math.min(nj, j + 1)][i]), W3(Q[Math.max(0, j - 1)][i]));
      const hint = norm(add(mul(back, 0.1 + (j / nj) * 1.5), add(mul(acr, n2[i][0]), mul(up, n2[i][1]))));
      let n = cross(du, dv);
      if (k.len(n) < 1e-10) return hint;
      n = norm(n);
      return dot(n, hint) < 0 ? neg(n) : n;
    };
    //
    const cutI = nh + na2 / 2;
    const piece = (g, i0, i1) => {
      const b0 = g.nv,
        W = i1 - i0 + 1;
      for (let j = 0; j <= nj; j++)
        for (let i = i0; i <= i1; i++) {
          const q = Q[j][i],
            sh = depth - (q[2] - A2[i][2]);
          g.vert(...W3(q), ...N3(i, j), q[0] + n2[i][0] * 0.5 * sh, q[1] + 0.6 * sh, ...acr);
        }
      for (let j = 0; j < nj; j++)
        for (let i = 0; i < W - 1; i++) {
          const q = b0 + j * W + i;
          g.quad(q, q + 1, q + W + 1, q + W);
        }
    };
    piece(gc, 0, cutI);
    piece(K.skin('flapSteel', F.id, 'flapEdge'), cutI, m);
  }
  //
  if (big) for (let x = F.xa + 0.9; x < F.xb - 0.3; x += 1.83) tube(K.g('ssD'), half(x, 1, nh).slice(1), 0.008, 4);
  //
  if (big) {
    const x = lerp(F.xa, F.xb, holes[1]),
      c = centre(x);
    k.ram(K, foot(x, F.lee * 0.5, -0.1), madd(c, F.up, T0 * 0.9), big ? 0.07 : 0.05, 'gun', 'alu');
  }
  //
  if (big)
    for (const t of [0.1, 0.62, 0.86]) {
      const x = lerp(F.xa, F.xb, t),
        c = centre(x);
      collar(K.g('ti'), c, F.axis, T0 * 1.08, 0.3, 16);
      bar(K.g('ssD'), foot(x, 0.3, -0.05), c, 0.12, 0.2, F.axis);
    }
  //
  if (big) {
    for (const w of [F.lee + 0.12, F.lee + 0.26]) {
      const path = arr(8, (t) => foot(lerp(F.xa + 0.5, F.xb + 2.5, t), w, 0.07));
      tube(K.g('pipe'), path, 0.045, 8, { caps: true });
      for (let x = F.xa + 1; x < F.xb + 2; x += 1.83)
        bar(K.g('ssD'), foot(x, w, -0.02), foot(x, w, 0.13), 0.05, 0.13, X);
    }
    const th = thAt(F.xa) - (side * (F.lee + 0.2)) / 4.5 / D2R;
    K.at(onHull(F.xa + 0.45, th), () => {
      cb(K, 'ssD', 0.5, 0.24, 0.5, [0, 0.1, 0], 0.04);
      for (const [d, p] of [
        [
          [0, 1, 0],
          [0, 0.22, 0],
        ],
        [
          [-1, 0, 0],
          [-0.25, 0.12, 0.1],
        ],
        [
          [-1, 0, 0],
          [-0.25, 0.12, -0.1],
        ],
        [
          [0, 0.3, -side],
          [0, 0.12, -side * 0.25],
        ],
      ])
        K.at(frameY(norm(d), p, Math.abs(d[0]) ? Y : X), () => {
          lathe(
            K.g('ti'),
            [
              [0.05, -0.02],
              [0.08, 0.1],
              [0.07, 0.1],
            ],
            12,
          );
          lathe(
            K.g('void'),
            [
              [0.072, 0.095],
              [0, 0.03],
            ],
            12,
          );
        });
    });
  }
}
