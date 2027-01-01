import { MAT, TAU, clamp, mix, ss, rng, h1, surf, simplify } from './mesh.js';

export function galleryShape(TW, P) {
  const r = TW.r(TW.neck),
    out = TW.deckR - r,
    n0 = TW.neck,
    top = TW.deck - 0.75,
    H = top - n0;
  const cove = (u) => (out - 0.25) * (1 - Math.sqrt(Math.max(0, 1 - u * u * 0.995))) * 0.85 + 0.15 * (out - 0.25) * u;
  const front = (u) => r + cove(u) + mix(0.08, 0.24, u) + (P.push || 0) * (0.4 + 0.6 * u);
  return { r, out, n0, top, H, cove, front, n: 20 };
}

export function damage(a, y, P) {
  let d = 0;
  for (const [c, w, k] of P.clusters) {
    const q = Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))) / w;
    if (q < 1) d = Math.max(d, k * (1 - q * q));
  }
  return clamp(d * P.chip);
}

export function corbelBay(g, TW, S, P, i, lv, e, stones) {
  const { cx, cz } = TW,
    n = S.n,
    a0 = (i / n) * TAU,
    span = TAU / n,
    W = span * (S.r + 0.6),
    H = S.H;
  const R = rng(900 + i);
  const hw = (W * P.corbelW) / 2,
    open = W / 2 - hw;
  const head = H - P.lintel,
    rise = Math.min(open * P.arch, H * 0.35),
    springY = head - rise;
  const depthAt = (y) => P.depth * mix(P.foot, 1.15, Math.pow(clamp(y / head), 0.9));
  const archY = (x) => {
    const q = clamp(Math.abs(x - W / 2) / open);
    return springY + rise * Math.sqrt(Math.max(0, 1 - q * q));
  };
  const st = (y) => stones[clamp(Math.floor((y / H) * 4), 0, 3)];
  const dmg = damage(a0 + span / 2, S.n0 + 1, P);
  const chips = [];
  for (let c = 0; c < 2; c++)
    if (dmg > 0.2 && R() < dmg)
      chips.push({
        x: R() < 0.5 ? hw : W - hw,
        y: R.r(0.5, H * 0.85),
        s: R.r(0.4, 0.6),
        d: R.r(0.16, 0.24) * Math.min(1.4, P.chip),
      });
  const chipAt = (x, y) => {
    if (lv > 1) return 0;
    let m = 0;
    for (const c of chips) {
      const q = (Math.abs(x - c.x) + Math.abs(y - c.y) * 0.8) / c.s;
      if (q < 1) m = Math.max(m, c.d * Math.min(1, (1 - q) * 1.7));
    }
    return m;
  };
  const at = (x, y, d) => {
    const a = a0 + (x / W) * span,
      rr = S.front(clamp(y / H)) - d;
    return [cx + Math.cos(a) * rr, S.n0 + y, cz + Math.sin(a) * rr];
  };
  const lift = P.lift,
    shade = P.shade;
  const bev = 0.07,
    inset = lv >= 2 ? 0.08 : 0.1;
  const nArc = rise < 0.05 ? [3, 2, 1, 1][lv] : [Math.max(6, Math.round((2 * open) / e)), 4, 3, 2][lv];
  const courses = 4,
    nc = lv >= 3 ? 1 : courses;
  const per = lv === 0 ? Math.max(3, Math.round(H / courses / e)) : lv === 1 ? 2 : lv === 2 ? 1 : 3;
  const ys = [];
  for (let c = 0; c < nc; c++) for (let k = 0; k <= per; k++) ys.push({ y: ((c + k / per) / nc) * H, c, f: k / per });
  const stepOff = (Y) => {
    if (nc === 1) return 0;
    const y0 = (Y.c / nc) * H,
      y1 = ((Y.c + 1) / nc) * H,
      f0 = S.front(y0 / H),
      f1 = S.front(y1 / H);
    const plumb = mix(f0, f1, 0.5) - S.front(Y.y / H);
    return plumb * P.step * (Y.c === nc - 1 ? 0.4 : 1);
  };
  for (const side of [1, -1]) {
    const X = (q) => (side > 0 ? q : W - q);
    const prof =
      lv === 0
        ? [
            [0, 0],
            [hw * 0.3, 0],
            [hw * 0.6, 0],
            [hw - bev, 0],
            [hw - bev * 0.3, bev * 0.3],
            [hw, bev],
          ]
        : lv === 1
          ? [
              [0, 0],
              [hw * 0.5, 0],
              [hw - bev, 0],
              [hw, bev],
            ]
          : [
              [0, 0],
              [hw, 0],
            ];
    const cols = [...prof.map(([q, d]) => ({ x: X(q), d })), { x: X(hw + inset), wall: 1 }];
    const id = (i + (side > 0 ? 0 : 1)) % n;
    surf(
      g,
      cols.length - 1,
      ys.length - 1,
      (ci, rj) => {
        const C = cols[ci],
          Y = ys[rj],
          y = Y.y,
          s = st(Math.min(H - 0.01, y));
        if (C.wall)
          return {
            p: at(C.x, y, depthAt(y) + 0.03),
            k: mix(shade, lift, 0.3),
            ao: mix(P.recAO, 1, 0.4),
            wear: s.wear,
            cav: 0,
            u: C.x,
            v: y,
          };
        const ch = chipAt(C.x, y),
          under = nc > 1 ? mix(0.82, 1.08, Y.f) : 1;
        const jit = (h1(id, nc > 1 ? Y.c : 9, 5) - 0.5) * (nc > 1 ? 0.1 : 0.05);
        return {
          p: at(C.x, y, C.d - stepOff(Y) + ch),
          k: lift * (1 + jit) * under * (ch > 0.02 ? 1.12 : 1),
          ao: 1,
          wear: ch > 0.02 ? 0.8 : s.wear,
          cav: 0,
          u: C.x,
          v: y,
        };
      },
      {
        flip: side > 0,
        crease: lv >= 2 ? 0.5 : 0.9,
        cell: (ci, rj) => {
          const s = nc > 1 ? stones[ys[rj].c] : stones[2];
          return { seed: s.seed, t: s.tint };
        },
      },
    );
  }
  const rx = [];
  for (let k = 0; k <= nArc; k++) rx.push(hw + (2 * open * k) / nArc);
  const nB = [Math.max(5, Math.round(head / e)), 3, 2, 1][lv];
  const recK = (y) => mix(mix(shade, lift, 0.3), shade, ss(0, 0.6, y / head));
  surf(
    g,
    nArc,
    nB + 1,
    (ci, rj) => {
      const x = rx[ci];
      if (rj === 0) {
        const s = stones[0];
        return { p: at(x, 0, 0.02), k: recK(0), ao: 1, cav: 0, t: s.tint, seed: s.seed, wear: s.wear, u: x, v: 0 };
      }
      const y = 0.06 + ((archY(x) - 0.06) * (rj - 1)) / nB,
        s = st(Math.min(y, H - 0.01));
      const c = (y / H) * 4,
        groove = lv === 0 ? 0.04 * (1 - ss(0, 0.25, Math.abs(c - Math.round(c)))) : 0;
      return {
        p: at(x, y, depthAt(y) + groove),
        k: recK(y) * (groove > 0.02 ? 0.92 : 1),
        ao: mix(mix(P.recAO, 1, 0.5), P.recAO, y / H),
        cav: 0.15,
        t: s.tint,
        seed: s.seed,
        wear: s.wear,
        u: x,
        v: y,
      };
    },
    { flip: true, crease: 0.6 },
  );
  const sp = [{ d: (y) => depthAt(y) + 0.03, dy: 0, k: shade, f: 0 }];
  if (lv < 2) {
    sp.push({ d: () => bev, dy: 0, k: mix(shade, lift, 0.5), f: 0 });
    sp.push({ d: () => 0, dy: bev, k: lift, f: 0 });
  } else sp.push({ d: () => 0, dy: 0, k: lift * 0.95, f: 0 });
  sp.push({ d: () => 0, dy: lv < 2 ? bev : 0, k: lift * 1.05, f: 1 });
  const s3 = stones[3];
  surf(
    g,
    nArc,
    sp.length - 1,
    (ci, rj) => {
      const x = rx[ci],
        Q = sp[rj],
        ya = Math.min(H - 0.02, archY(x) + Q.dy),
        y = mix(ya, H, Q.f);
      return {
        p: at(x, y, Q.d(y)),
        k: Q.k,
        ao: rj === 0 ? P.recAO : 1,
        t: s3.tint,
        seed: s3.seed,
        wear: s3.wear,
        cav: 0,
        u: x,
        v: y,
      };
    },
    { flip: true, crease: 0.8 },
  );
}

export function ringStone(g, TW, P, o) {
  const { cx, cz } = TW,
    { a0, a1, lv, e, attr, id } = o;
  const R = rng(id * 7 + 3);
  let prof = o.prof;
  const rMax = Math.max(...prof.map((p) => p[0])),
    L = (a1 - a0) * rMax;
  const ys = prof.map((p) => p[1]),
    yLo = Math.min(...ys),
    yHi = Math.max(...ys);
  const proud = (R() < 0.1 ? R.r(0.03, 0.05) * (R() < 0.5 ? -1 : 1) : 0) * P.k;
  const tone = 1 + (R() - 0.5) * 0.12 * P.k;
  const dmg = damage((a0 + a1) / 2, (yLo + yHi) / 2, P) * (o.chip ?? 1),
    cs = o.chipS ?? 1;
  const chips = [],
    nC = dmg > 0.6 ? 2 : dmg > 0.2 ? 1 : 0;
  for (let c = 0; c < nC; c++) {
    const corner = R() < 0.75;
    chips.push({
      s: corner ? (R() < 0.5 ? 0 : L) : R.r(0.3, 0.7) * L,
      y: R() < 0.6 ? yHi : yLo + (yHi - yLo) * R.r(0.15, 0.45),
      w: R.r(0.5, 0.8) * cs,
      h: R.r(0.3, 0.5) * cs,
      d: R.r(0.18, 0.28) * Math.min(1.5, P.chip) * cs,
    });
  }
  if (lv > 0) prof = simplify(prof, [0, 0.04, 0.09, 0.2][lv] * (o.tolK ?? 1), (p) => p[2] && p[2].keep && lv < 3);
  let PR = prof;
  if (lv === 0) {
    PR = [prof[0]];
    for (let i = 1; i < prof.length; i++) {
      const A = prof[i - 1],
        B = prof[i],
        d = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const n = Math.min(A[0], B[0]) > rMax - 0.5 ? Math.max(1, Math.ceil(d / (chips.length ? e : e * 2) - 0.2)) : 1;
      for (let k = 1; k <= n; k++) {
        const t = k / n,
          a = A[2] || {},
          b = B[2] || {};
        PR.push([
          mix(A[0], B[0], t),
          mix(A[1], B[1], t),
          { k: mix(a.k ?? 1, b.k ?? 1, t), ao: mix(a.ao ?? 1, b.ao ?? 1, t) },
        ]);
      }
    }
  }
  const jw = (o.joint ?? 0.07) * P.joint,
    jd = (o.jdepth ?? 0.1) * P.joint;
  let cols;
  if (lv >= 3)
    cols = [
      [0, 0],
      [L, 0],
    ];
  else {
    const nIn =
      lv === 0 ? Math.max(2, Math.round(L / (chips.length ? e : e * 1.6))) : lv === 1 ? (chips.length ? 4 : 2) : 1;
    cols = [[0, jd]];
    for (let k = 0; k <= nIn; k++) cols.push([jw + ((L - 2 * jw) * k) / nIn, 0]);
    cols.push([L, jd]);
  }
  const use = lv < 2 ? chips : [];
  const chipAt = (s, y) => {
    let m = 0;
    for (const c of use) {
      const q = Math.abs(s - c.s) / c.w + Math.abs(y - c.y) / c.h;
      if (q < 1) m = Math.max(m, c.d * Math.min(1, (1 - q) * 1.8));
    }
    return m;
  };
  const back = o.back ?? rMax - 0.6;
  surf(
    g,
    cols.length - 1,
    PR.length - 1,
    (ci, rj) => {
      const [s, j] = cols[ci],
        [r0, y, A = {}] = PR[rj];
      const ex = clamp((r0 - back) / Math.max(0.1, rMax - back)),
        ch = chipAt(s, y) * ex;
      const r = r0 + proud * ex - j * ex - ch,
        a = a0 + ((a1 - a0) * s) / L;
      return {
        p: [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r],
        k: (A.k ?? 1) * tone * (j > 0 ? 0.5 : 1) * (ch > 0.02 ? 1.15 : 1),
        ao: (A.ao ?? 1) * (j > 0 ? 0.65 : 1),
        cav: j > 0 ? 0.2 : 0,
        wear: ch > 0.02 ? 0.85 : attr.wear,
        u: s + id,
        v: y,
      };
    },
    { flip: true, crease: 0.9 },
  );
}

export function buildGallery(E) {
  const { TW, P, ctx, piece } = E;
  const S = galleryShape(TW, P),
    { cx, cz, deck } = TW,
    { r, out, n0, top, n } = S,
    K = P.k;
  const ang = (s) => (Math.atan2(s.M[8], s.M[0]) + TAU) % TAU;
  const by = { neck: [], cove: [], cornice: [], kerb: [] };
  for (const s of ctx.stones) {
    if (s.src !== 'tower') continue;
    const m = /^tw-(neck|cove|cornice|kerb)/.exec(s.name || '');
    if (m) by[m[1]].push(s);
  }
  const def = { mat: MAT.DRESSED, seed: 0.5, wear: 0.35, tint: [0.88, 0.88, 0.88] };
  const slot = (a) => Math.floor(((a + 2e-3) / TAU) * n) % n;
  const bays = Array.from({ length: n }, (_, i) => ({ i, hide: [], cove: [], cornice: [], kerb: [], neck: [] }));
  for (const k in by) for (const s of by[k]) bays[slot(ang(s))][k].push(s);
  const cons = ctx.mesh('tw-console');
  if (cons && cons.inst)
    for (let k = 0; k < cons.inst.length / 16; k++)
      bays[slot((Math.atan2(cons.inst[k * 16 + 11] - cz, cons.inst[k * 16 + 3] - cx) + TAU) % TAU)].hide.push({
        mesh: cons,
        inst: k,
      });
  const c = (dr, y, k = 1, ao = 1, keep) => [r + out + dr, y, { k: k * P.stone, ao, keep }];
  const pr = P.over + P.push * 0.6;
  const ck = P.corona;
  const cornice = [
    c(-2.2, top, 0.5, 0.6),
    c(-0.4, top, 0.55, 0.6),
    c(0.1 + pr * 0.4, top, 0.7, 0.7, 1),
    c(0.12 + pr * 0.4, top + 0.03, 0.8, 0.8),
    c(0.12 + pr * 0.4, top + 0.2, 0.8, 0.8),
    c(0.06 + pr * 0.4, top + 0.25, 0.5, 0.6, 1),
    c(0.25 + pr, top + 0.28, 1.0, 1),
    c(0.28 + pr, top + 0.32, ck, 1, 1),
    c(0.28 + pr, deck - 0.12, ck, 1, 1),
    c(0.16 + pr, deck, ck * 1.1, 1, 1),
    c(-0.4, deck + 0.01, 1.0, 1),
    c(-3.4, deck + 0.06, 0.9, 0.9),
  ];
  const kh = 0.31 + 0.06 * K;
  const kerb = [
    c(0.13, deck - 0.02, 1.0, 0.95),
    c(0.13, deck + kh - 0.04, 1.25, 1),
    c(0.09, deck + kh, 1.35, 1, 1),
    c(-0.33, deck + kh, 1.1, 1, 1),
    c(-0.37, deck + kh - 0.04, 0.9, 0.9),
    c(-0.37, deck, 0.7, 0.7),
  ];
  const nk = (dr, y, k = 1, ao = 1, keep) => [r + dr, y, { k: k * P.stone, ao, keep }];
  const np = 0.3 + 0.12 * K + P.push;
  const neck = [
    nk(-0.5, n0 - 0.55, 0.5, 0.6),
    nk(0.05, n0 - 0.55, 0.55, 0.6),
    nk(np * 0.8, n0 - 0.46, 0.9, 0.9),
    nk(np, n0 - 0.32, 1.6, 1, 1),
    nk(np, n0 - 0.14, 1.7, 1, 1),
    nk(np * 0.7, n0 - 0.03, 1.8, 1),
    nk(0.1, n0 + 0.06, 1.05, 0.95),
    nk(-0.6, n0 + 0.08, 0.8, 0.8),
  ];
  E.kerbTop = deck + kh;
  const fps = bays.map((B) => {
    const am = ((B.i + 0.5) / n) * TAU;
    return ctx.seen(TW.at(am, r + out * 0.6, n0 + 1.6), [Math.cos(am), 0, Math.sin(am)], 2.6);
  });
  for (const B of bays) {
    const am = ((B.i + 0.5) / n) * TAU,
      N = [Math.cos(am), 0, Math.sin(am)];
    const fp = fps[B.i] || fps[(B.i + 1) % n] || fps[(B.i + n - 1) % n];
    if (!fp) continue;
    const hide = [...B.hide, ...[...B.cove, ...B.cornice, ...B.kerb, ...B.neck].map((s) => s.hide)];
    if (!hide.length) continue;
    const stones = [0, 1, 2, 3].map(
      (b) => (B.cove.find((s) => s.name === 'tw-cove' + b) || B.cove[0] || { attr: def }).attr,
    );
    piece(
      {
        name: 'gallery',
        fp,
        c: TW.at(am, r + out * 0.6, n0 + 1.6),
        r: 2.6,
        n: N,
        hide,
        inst: true,
        occ: [1, 1, 0.95, 0.85],
        fine: 0.45,
        bias: 0.7,
      },
      (g, lv, e) => {
        const setA = (A) => g.mat_(A.mat || MAT.DRESSED, { seed: A.seed, wear: A.wear, tint: A.tint });
        setA(stones[0]);
        if (B.cove.length) corbelBay(g, TW, S, P, B.i, lv, e, stones);
        const run = (key, prof, o) => {
          for (const s of B[key]) {
            const a = ang(s),
              h = Math.PI / by[key].length;
            setA(s.attr);
            ringStone(g, TW, P, { a0: a - h, a1: a + h, lv, e, attr: s.attr, id: s.id, prof, ...o });
          }
        };
        run('cornice', cornice, { back: r + out - 0.3, joint: 0.08, jdepth: 0.16 });
        run('kerb', kerb, { back: r + out - 0.4, joint: 0.05, jdepth: 0.1, chipS: 0.75, tolK: 0.7 });
        run('neck', neck, { back: r - 0.1, joint: 0.05, jdepth: 0.08, chipS: 0.7, chip: 0.6, tolK: 0.8 });
      },
    );
  }
}
