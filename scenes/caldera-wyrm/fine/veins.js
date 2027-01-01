const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const angTo = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rng = (s) => {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

function smooth(xy, it) {
  for (let k = 0; k < it; k++) {
    const o = xy.map((p) => [p[0], p[1]]);
    for (let i = 1; i < xy.length - 1; i++) {
      xy[i][0] = (o[i - 1][0] + 2 * o[i][0] + o[i + 1][0]) / 4;
      xy[i][1] = (o[i - 1][1] + 2 * o[i][1] + o[i + 1][1]) / 4;
    }
  }
  return xy;
}

export function veinTree(F, C, id, path, rad, o = {}) {
  const { Ly, at2, flowAt } = C,
    p = Ly.P[id],
    D0 = o.depth ?? 3;
  const R = (F.vr ||= rng(Math.round(rad * 1e5 + path(0.5)[0] * 7919 + path(0.5)[1] * 104729)));
  const rr = (a, b) => a + (b - a) * R();
  const grow = (xy, r0, gen, gap, blen, spread, a0) => {
    const n = xy.length - 1,
      cum = [0];
    for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + dist(xy[i], xy[i - 1]));
    const L = cum[n];
    if (L < 0.2) return;
    const me = F.id();
    F.mark(xy, me);
    const depth = D0 - gen;
    const taper =
      gen === 0 ? (t) => (1 - 0.7 * Math.pow(t, 1.2)) * (1 - 0.85 * ss(0.7, 1, t)) : (t) => 1 - 0.9 * Math.pow(t, 1.15);
    const kids = [];
    if (depth > 0 && L > 0.3) {
      let s = gap * rr(0.5, 1.1) + (gen === 0 ? o.skip || 0 : 0.06),
        sg = R() < 0.5 ? 1 : -1;
      while (s < L * 0.82) {
        const side = o.side && gen === 0 && R() < 0.85 ? o.side : sg;
        kids.push([s, side, rr(0.6, 0.78)]);
        if (R() < 0.8) sg = -sg;
        s += gap * rr(0.7, 1.4);
      }
    }
    const pts = [];
    let k = 0,
      cut = 1;
    for (let i = 0; i <= n; i++) {
      const t = cum[i] / L;
      while (k < kids.length && kids[k][0] <= cum[i]) {
        const [, , share] = kids[k++];
        kids[k - 1].push(i, r0 * taper(t) * cut * share * 1.1);
        cut *= 0.975;
      }
      const rt = r0 * taper(t) * cut;
      pts.push([xy[i][0], xy[i][1], Math.max(rt, 0.0015), a0 * (1 - 0.85 * ss(gen ? 0.6 : 0.8, 1, t))]);
    }
    pts.curved = true;
    F.out.push(pts);
    for (const [s, side, , i, rc] of kids) {
      if (i === undefined) continue;
      F.Q.push(() => {
        const t = s / L,
          P0 = xy[i],
          P1 = xy[Math.min(n, i + 2)],
          len = blen * (1 - 0.45 * t) * rr(0.7, 1.25);
        const o1 = at2(P0[0], P0[1]);
        if (o1 < 0 || Ly.K[o1] !== id) return;
        const a00 = angTo(xy[Math.max(0, i - 1)], P1),
          open = spread * rr(0.75, 1.15);
        const st = Math.min(0.05, len / 14),
          m = Math.max(10, Math.round(len / st)),
          q = [[P0[0], P0[1]]];
        const back = rr(0.35, 0.9) * open,
          ph = R() * 6.28,
          wf = rr(3, 6),
          wa = rr(0.12, 0.3);
        let x = P0[0],
          y = P0[1],
          goal = flowAt(Ly, o1, o.gdu || 0, 1),
          drift = 0;
        const steer = (o.steer ?? 0.04) * (gen === 0 ? 0.7 : 0.35) * (st / 0.05);
        const free = (px, py, j) => {
          const oo = at2(px, py);
          return (
            oo >= 0 &&
            Ly.K[oo] === id &&
            (j * st < 0.2 || (Ly.E[oo] > 0.12 && Ly.S[oo] > 0.1)) &&
            !F.hit(px, py, me, j * st < 0.4, gen === 0 && j * st > 0.3 ? 1 : 0)
          );
        };
        for (let j = 1; j <= m; j++) {
          const u = j / m;
          let ang =
            a00 +
            side * (open * (0.35 + 0.65 * ss(0, 0.18, u)) - back * u * u * (1.6 - 0.6 * u)) +
            wa * Math.sin(u * wf + ph) * ss(0, 0.3, u);
          drift += wrapA(goal - (ang + drift)) * steer;
          ang += drift;
          const la = Math.min(0.25, len * 0.25);
          if (j * st > 0.25 && !free(x + Math.cos(ang) * la, y + Math.sin(ang) * la, j)) {
            const l = free(x + Math.cos(ang + 0.5) * la, y + Math.sin(ang + 0.5) * la, j),
              r = free(x + Math.cos(ang - 0.5) * la, y + Math.sin(ang - 0.5) * la, j);
            if (l !== r) {
              const d = (l ? 1 : -1) * 0.07 * (st / 0.05 + 0.3);
              drift += d;
              ang += d;
            }
          }
          x += Math.cos(ang) * st;
          y += Math.sin(ang) * st;
          if (!free(x, y, j)) break;
          if (j % 8 === 0) goal = flowAt(Ly, at2(x, y), o.gdu || 0, 1);
          q.push([x, y]);
        }
        if (q.length * st > Math.max(0.2, len * 0.2))
          grow(smooth(q, 3), rc, gen + 1, Math.max(0.17, gap * 0.65), len * 0.5, spread, a0 * 0.95);
      });
    }
  };
  const n = Math.max(o.n ?? 90, 40),
    xy = [];
  for (let i = 0; i <= n; i++) {
    const [u, v] = path(i / n);
    xy.push(p.q(u, v));
  }
  grow(smooth(xy, 6), rad, 0, (o.gap ?? 0.55) * 0.95, o.blen ?? 2.5, o.spread ?? 0.8, 1);
}

export function veinStroke(q) {
  if (!q.curved) {
    const a = q[0],
      b = q[q.length - 1],
      L = dist(a, b) || 1,
      nx = -(b[1] - a[1]) / L,
      ny = (b[0] - a[0]) / L,
      bow = (((a[0] * 7.3 + a[1] * 3.1) % 1) - 0.5) * 0.5 * L,
      out = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12,
        e = Math.sin(Math.PI * t);
      out.push([a[0] + (b[0] - a[0]) * t + nx * bow * e, a[1] + (b[1] - a[1]) * t + ny * bow * e, 0.011, 0.3 * e]);
    }
    return out;
  }
  return q.map((p) => [p[0], p[1], p[2] * 1.4 + 0.0045, p[3] * cl(0.42 + p[2] * 36)]);
}
