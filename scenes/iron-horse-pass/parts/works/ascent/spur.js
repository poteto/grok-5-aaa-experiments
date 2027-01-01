//
//
import { M, K, add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, sstep, rng, n2, f2, h2, UP } from './geo.js';
import { face, ring } from './wall.js';
import { sweep } from './ctx.js';
import { rigid } from './body.js';

/* 
                                                                                                               
                                                                                                                 
 */
function joints(seed, w0, w1, h0, h1, span = 200) {
  const R = rng(seed),
    cols = [];
  let u = -span / 2;
  while (u < span / 2) {
    const w = lerp(w0, w1, R() ** 1.5),
      c = { u0: u, u1: u + w, off: R.s(0.7), lean: R.s(0.25), beds: [] };
    for (let v = -span / 2 + R() * h1; v < span / 2;) {
      const h = lerp(h0, h1, R() ** 1.3);
      c.beds.push({
        v0: v,
        v1: v + h,
        off: R.s(0.45),
        gu: R.s(0.9),
        gv: R.r(-0.2, 0.9),
        id: R(),
        ridge: R.r(0.3, 0.7),
        fold: R.s(0.5),
      });
      v += h;
    }
    cols.push(c);
    u += w;
  }
  const find = (L, x, k) => {
    let a = 0,
      b = L.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (L[m][k] <= x) a = m;
      else b = m - 1;
    }
    return L[a];
  };
  return (u, v) => {
    const c = find(cols, u + v * 0.12, 'u0'),
      b = find(c.beds, v + u * 0.15, 'v0');
    const fu = clamp((u + v * 0.12 - c.u0) / (c.u1 - c.u0)),
      fv = clamp((v + u * 0.15 - b.v0) / (b.v1 - b.v0));
    const e = Math.min(fu, 1 - fu) * (c.u1 - c.u0),
      e2 = Math.min(fv, 1 - fv) * (b.v1 - b.v0);
    return [
      c.off + b.off + (fu - 0.5) * b.gu + (0.5 - fv) * b.gv + (0.5 - Math.abs(fu - b.ridge)) * b.fold,
      b.id,
      Math.min(e, e2 * 1.5),
    ];
  };
}

/*                                                                                           */
export function buildSpur(C, o) {
  const { g, T } = C,
    R = C.seed('spur'),
    { hw, crown, rise, spring, out, eave } = o;
  const s0 = o.s,
    LEN = Math.min(48, s0 - C.S0 - 6),
    sW = s0 - LEN;
  const wall = out + 0.5,
    roof = eave + 0.8;
  const top = C.site.T?.shelfRock?.topAt;
  const gnd = (d, l) => {
    const p = T.P(s0 - d, l, 0),
      t = top?.(p[0], p[2]),
      h = C.site.gh(p[0], p[2]);
    return (Number.isFinite(t) ? clamp(t, h - 4, h + 10) : h) - p[1];
  };
  let cl = -26,
    ch = -1e9;
  for (let l = -14; l > -44; l -= 2) {
    const h = (gnd(10, l) + gnd(22, l)) / 2;
    if (h > ch) {
      ch = h;
      cl = l;
    }
  }
  ch = clamp(ch, eave + 16, eave + 34);
  //
  const wOut = out + 1.2,
    wIn = -hw - 5;
  const headTop = (l) => eave + 0.9 + Math.max(0, wOut - l) * 0.28;
  //
  const k = LEN / 48;
  const rim = [
    [-16, cl + 5, null],
    [-10, -19, null],
    [-4, -12, eave + 8],
    [1.6, -6, headTop(-6) + 2.2],
    [1.8, 0, headTop(0) + 1.0],
    [2.0, wOut + 0.5, headTop(wOut) + 0.5],
    [6, wOut + 3, eave + 2.5],
    [14, wOut + 5, eave + 4.5],
    [23, wOut + 4.5, eave + 4],
    [31, wOut + 1, eave + 1],
    [38, -2, eave - 2],
    [45, -11, null],
    [50, cl + 6, null],
  ].map(([d, l, y]) => {
    d *= k;
    return [d, l, y ?? gnd(d, l) + 0.5];
  });
  const rimAt = (t) => {
    const n = rim.length - 1,
      f = clamp(t) * n,
      i = Math.min(n - 1, Math.floor(f)),
      u = f - i,
      p = (k) => rim[clamp(k, 0, n)];
    return [0, 1, 2].map((c) => {
      const a = p(i - 1)[c],
        b = p(i)[c],
        q = p(i + 1)[c],
        e = p(i + 2)[c];
      return 0.5 * (2 * b + (q - a) * u + (2 * a - 5 * b + 4 * q - e) * u * u + (3 * b - a - 3 * q + e) * u * u * u);
    });
  };
  const W = (d, l, y) => T.P(s0 - d, l, y);
  const J1 = joints(11, 5, 13, 7, 16),
    J2 = joints(23, 1.8, 4.5, 2.5, 6);
  const NA = 160,
    NV = 90,
    P = [],
    A = [];
  let arc = -60,
    prev = null;
  for (let i = 0; i <= NA; i++) {
    const t = i / NA,
      [rd, rl, ry] = rimAt(t);
    if (prev) arc += Math.hypot(rd - prev[0], rl - prev[1]);
    prev = [rd, rl];
    const sd = lerp(8, 30, t) * k,
      sl = cl - 2;
    let od = rd - sd,
      ol = rl - sl;
    const L = Math.hypot(od, ol);
    od /= L;
    ol /= L;
    const crest = Math.max(gnd(sd, sl), ch - 4) + 1;
    const overBore = sstep(-10, -7, rl) * (1 - sstep(wOut - 0.5, wOut + 1.5, rl)) * (1 - sstep(4, 8, rd));
    //
    let run = 0.5,
      drop = 2;
    for (; run < 22; run += 1) {
      drop = Math.max(2, ry - gnd(rd + od * run, rl + ol * run));
      if (run > drop * 0.38 + 0.5) break;
    }
    const foot = lerp(ry - drop - 6, roof - 3, overBore),
      spread = (run + 0.5) * (1 - overBore);
    const edge = sstep(0, 0.12, t) * sstep(1, 0.88, t);
    for (let j = 0; j <= NV; j++) {
      const v = j / NV,
        K0 = 0.55;
      let d, l, y, nd, nl, up, along;
      if (v <= K0) {
        const q = v / K0,
          e = spread * (1 - q) ** 1.4;
        d = rd + od * e;
        l = rl + ol * e;
        y = lerp(foot, ry, q);
        nd = od;
        nl = ol;
        up = 0.35;
        along = y - ry;
      } else {
        const q = (v - K0) / (1 - K0);
        d = lerp(rd, sd, q);
        l = lerp(rl, sl, q);
        //
        const prof = 0.45 * sstep(0, 0.3, q) + 0.55 * sstep(0.4, 0.85, q);
        y = lerp(ry, Math.max(crest, ry), 0.6 * prof + 0.4 * q) + 2 * f2(d * 0.08, l * 0.08, 311) * sstep(0, 0.3, q);
        if (q > 0.82) y = lerp(y, gnd(d, l) - 2.5, sstep(0.82, 1, q));
        nd = od * (1 - q);
        nl = ol * (1 - q);
        up = 0.5 + q;
        along = q * L;
      }
      const n = nrm(T.D(s0 - d, -nd, nl, up));
      //
      const onB = v > K0 + 0.04,
        ju = onB ? d * 0.9 + l * 0.4 : arc,
        jv = onB ? l * 0.9 - d * 0.4 + 40 : along;
      const [o1, id1, e1] = J1(ju, jv),
        [o2, id2] = J2(ju, jv);
      const nearHead = (1 - sstep(2, 7, d)) * sstep(-12, -8, l) * (1 - sstep(wOut, wOut + 3, l));
      const amp = edge * sstep(1, 0.75, v) * (1 - 0.7 * nearHead) * (0.4 + 0.6 * sstep(0, 0.15, v));
      const p = mad(W(d, l, y), n, (o1 * (onB ? 2.4 : 3.2) + o2 * 0.8 + 1.0 - 0.5 * (1 - sstep(0, 0.8, e1))) * amp);
      p[1] -= 4 * (1 - edge);
      P.push(p);
      A.push({ id: id1 * 0.75 + id2 * 0.25, d, l, v, n });
    }
  }
  const at = (i, j) => clamp(i, 0, NA) * (NV + 1) + clamp(j, 0, NV);
  //
  const ao = new Float32Array(P.length),
    NS = [];
  for (let i = 0; i <= NA; i++)
    for (let j = 0; j <= NV; j++) {
      const k = at(i, j),
        p = P[k];
      let n = nrm(cross(sub(P[at(i + 2, j)], P[at(i - 2, j)]), sub(P[at(i, j + 2)], P[at(i, j - 2)])));
      if (dot(n, A[k].n) < 0) n = mul(n, -1);
      NS.push(n);
      let acc = 0;
      for (const r of [3, 8]) {
        const m = mul(add(add(P[at(i + r, j)], P[at(i - r, j)]), add(P[at(i, j + r)], P[at(i, j - r)])), 0.25);
        acc += dot(sub(m, p), A[k].n) / r;
      }
      ao[k] = clamp(0.95 - acc * 1.5, 0.4, 1);
    }
  C.part(() => {
    C.reset({ mat: M.CLIFF });
    const cur = g.cur,
      nn = [0, 0, 0];
    for (const q of A) q.grow = n2(q.d * 0.1, q.l * 0.1, 77);
    const put = (k, n) => {
      const q = A[k],
        m = NS[k],
        x = n[0] + (m[0] - n[0]) * 0.2,
        y = n[1] + (m[1] - n[1]) * 0.2,
        z = n[2] + (m[2] - n[2]) * 0.2,
        l = Math.hypot(x, y, z) || 1;
      nn[0] = x / l;
      nn[1] = y / l;
      nn[2] = z / l;
      cur.s = s0 - q.d;
      cur.l = q.l;
      cur.tone = q.id;
      cur.ao = ao[k];
      cur.grow = q.grow;
      return g.vert(P[k], nn, 0, 0);
    };
    const tri = (a, b, c) => {
      let n = nrm(cross(sub(P[b], P[a]), sub(P[c], P[a])));
      if (dot(n, add(NS[a], NS[b])) < 0) {
        n = mul(n, -1);
        [b, c] = [c, b];
      }
      g.tri(put(a, n), put(b, n), put(c, n));
    };
    for (let i = 0; i < NA; i++)
      for (let j = 0; j < NV; j++) {
        const a = at(i, j),
          b = at(i + 1, j),
          c = at(i + 1, j + 1),
          d = at(i, j + 1);
        if (len(sub(P[a], P[c])) < len(sub(P[b], P[d]))) {
          tri(a, b, c);
          tri(a, c, d);
        } else {
          tri(a, b, d);
          tri(b, c, d);
        }
      }
  });
  //
  const bEnd = sW + 14;
  C.part(() => {
    const prof = [
      [-hw, -1.5],
      [-hw, spring],
    ];
    for (let k = 1; k < 12; k++) {
      const t = (Math.PI * k) / 12;
      prof.push([-hw * Math.cos(t), spring + rise * Math.sin(t)]);
    }
    prof.push([hw, spring], [hw, -1.5]);
    C.reset({ mat: M.SOFF, tone: 0.3 });
    const n = 8;
    g.grid(prof.length - 1, n, (i, j) => {
      const [w, y] = prof[i],
        s = lerp(s0 + 0.3, bEnd, j / n);
      return [
        T.P(s, w, y),
        s,
        i,
        { s, l: w, depth: 30, soot: 2, ao: lerp(0.8, 0.2, j / n) },
        nrm(T.D(s, 0, -w, y > spring ? -(y - spring) : 0)),
      ];
    });
    C.reset({ mat: M.HOLE, s: bEnd });
    g.poly(
      prof.map(([w, y]) => T.P(bEnd + 6, w, y)),
      T.H(bEnd),
    );
    const wx = (s, l, p) => ({
      depth: roof - (p[1] - T.rail(s)),
      hag: p[1] - C.gA(s, wall + 1),
      soot: 0.8,
      damp: 0.2,
      grow: 0.1,
    });
    C.reset({ mat: M.ASH, tone: 0.42 });
    sweep(
      C,
      bEnd,
      s0 - 1,
      1,
      [
        [wall + 0.6, -6],
        [wall, -0.5],
        [wall, roof],
        [-hw - 3, roof],
        [-hw - 3, -2],
      ],
      { wx, step: 3 },
    );
    //
    const F = rigid(C, s0),
      y0 = T.rail(s0),
      fr = 1.0,
      th = 2.4,
      lo = -5;
    const P3 = (u, w, y) => F.P(u, w, y0 + y);
    const an = C.annex(20, s0);
    C.curtain(1, 0, an - 9, an + 9, (q) => y0 + headTop(q - an), 3, 0.5, 9);
    C.run(1, 2, an + hw + 1, y0 + headTop(hw + 1), 12, 1.5, 0.9);
    C.run(1, 1, an - 1, y0 + headTop(-1) - 1, 5, 1.2, 0.8);
    const at = (w, y, e) => ({
      ...C.across(an + w),
      depth: headTop(w) - y,
      hag: y + 2,
      soot: 0.6,
      lime: 0.12,
      damp: 0.1,
      grow: 0.15,
      ao: 1,
      ...e,
    });
    C.reset({ mat: M.ASH, tone: 0.45 });
    const cols = [];
    for (let w = wOut; w > wIn - 0.01; w -= (wOut - wIn) / 16) cols.push(w);
    const strip = (cs, low) =>
      g.grid(cs.length - 1, 4, (i, j) => {
        const w = cs[i],
          y = lerp(low(w), headTop(w), j / 4);
        return [P3(fr, w, y), w, y, at(w, y), F.H];
      });
    strip([wOut, (wOut + hw) / 2, hw], () => lo);
    strip(
      Array.from({ length: 13 }, (_, i) => lerp(hw, -hw, i / 12)),
      (w) => spring + rise * Math.sqrt(Math.max(0, 1 - (w / hw) ** 2)),
    );
    strip([-hw, (-hw + wIn) / 2, wIn], () => lo);
    //
    g.grid(1, 4, (i, j) => {
      const y = lerp(lo, headTop(wOut), j / 4);
      return [P3(fr - i * th, wOut, y), i * th, y, at(wOut, y, { l: wOut, s: s0 + fr - i * th }), F.R];
    });
    //
    g.poly(
      [
        P3(fr + 0.5, wOut + 0.5, lo),
        P3(fr - th, wOut + 0.5, lo),
        P3(fr - th, wOut + 0.3, 0.6),
        P3(fr + 0.3, wOut + 0.3, 0.6),
      ],
      F.R,
      null,
      at(wOut, 0, { l: wOut, s: s0 }),
    );
    g.poly(
      [
        P3(fr + 0.5, out - 0.2, lo),
        P3(fr + 0.5, wOut + 0.5, lo),
        P3(fr + 0.3, wOut + 0.3, 0.6),
        P3(fr + 0.3, out - 0.2, 0.6),
      ],
      F.H,
      null,
      at(wOut, 0),
    );
    C.reset({ mat: M.DRESS, aux: 1.1, tone: 0.5 });
    g.poly(
      [P3(fr + 0.3, wOut + 0.3, 0.6), P3(fr - th, wOut + 0.3, 0.6), P3(fr - th, wOut, 1.0), P3(fr, wOut, 1.0)],
      F.D(0, 1, 1),
      null,
      at(wOut, 1),
    );
    g.poly(
      [P3(fr + 0.3, out - 0.2, 0.6), P3(fr + 0.3, wOut + 0.3, 0.6), P3(fr, wOut, 1.0), P3(fr, out - 0.2, 1.0)],
      F.D(1, 0, 1),
      null,
      at(wOut, 1),
    );
    //
    const a = P3(fr - th / 2 + 0.1, wOut + 0.15, headTop(wOut)),
      b = P3(fr - th / 2 + 0.1, -hw - 1, headTop(-hw - 1) - 0.3);
    g.bar(a, b, 0.22, th / 2 + 0.05, UP, at(0, 0, { depth: 0.5, soot: 1.2, grow: 0.3, damp: 0.3 }));
    //
    const f = face({ out: F.H, P: (w, y) => P3(fr, w, y), wx: (w, y) => at(w, y) });
    ring(g, f, 0, spring, hw, 0.9, { R, ry: rise, w: 0.55, d: 0.18, alt: 1.2, tone: 0.6 });
  });
  //
  for (let k = 0; k < P.length; k += 23)
    if (NS[k][1] > 0.7 && A[k].v > 0.3 && A[k].v < 0.85 && R() < 0.4) {
      const p = P[k];
      C.plant(R() < 0.7 ? 'shrub' : 'grass', [p[0], p[1] - 0.3, p[2]], R.r(1.2, 2.8), {
        s: s0 - A[k].d,
        dry: R.r(0.1, 0.8),
      });
    }
  for (let s = sW + 10; s < s0; s += 6) C.foot(s, -2, 3.2, 11);
  C.info.tunnel = { s0: bEnd, s1: s0 };
  return { s0: sW, s1: s0 };
}
