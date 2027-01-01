import { MAT, SHAPE, CL, add, sub, mul, mad, nrm, clamp, lerp, rng, UP } from './kit.js';
import { prism, emitGrid } from './masonry.js';
import { PORTALS } from './site.js';
export const GALLERY = 4.0;
const opt = (s, o) => ({ s, lineside: true, flex: null, ...o });
export function buildPortals(W, line) {
  const list = [],
    info = [];
  PORTALS.slice(0, 4).forEach((t, i) => {
    if (!Number.isFinite(t?.s) || t.s < line[0] - 20 || t.s > line[1] + 20) return;
    const dir = t.dir || (t.s > 0 ? 1 : -1);
    if (t.kind === 'tunnel') {
      const p = portal(W, { ...t, out: -dir }, i);
      list.push(p);
      W.anchors[i && list.length > 1 ? 'portal' + i : 'portal'] = p.o;
      info.push({
        name: t.name,
        kind: 'tunnel',
        s: p.s,
        mouth: p.mouth,
        dir,
        pos: p.o,
        halfWidth: p.hw,
        height: p.hgt,
      });
    } else if (t.kind === 'snowshed') info.push(shed(W, { ...t, dir }, i));
  });
  W.gloom = list;
  return info;
}
function portal(W, t, idx) {
  const site = W.site,
    R = rng(900 + idx);
  const hw = t.halfWidth || 2.8,
    hgt = t.height || 6.8,
    spring = Math.max(1, hgt - hw);
  const f = site.F(t.s),
    O = mul(f.H, t.out),
    Rt = f.R,
    y0 = f.p[1];
  const P = (d, l, y) => [f.p[0] + O[0] * d + Rt[0] * l, y0 + y, f.p[2] + O[2] * d + Rt[2] * l];
  const G = (d, l) => {
    const p = P(d, l, 0);
    return site.gh(p[0], p[2]) - y0;
  };
  const S = (d) => t.s + t.out * d;
  const clearAt = (d) => {
    let m = -1e9;
    for (let l = -hw + 0.2; l <= hw - 0.19; l += 0.25) m = Math.max(m, G(d, l));
    return m;
  };
  let back = 0;
  for (let d = 10; d > -6; d -= 0.1)
    if (clearAt(d) > 0.3) {
      back = d + 0.6;
      break;
    }
  const front = back + GALLERY,
    rear = Math.min(back - 4, -3);
  const top = hgt + 1.5,
    side = hw + 2.2,
    key = 'portal' + idx,
    course = 0.55;
  const box = (d0, d1, l0, l1, h, o = {}) =>
    prism(W, {
      o: P(0, 0, 0),
      U: O,
      V: Rt,
      poly: [
        [d0, l0],
        [d1, l0],
        [d1, l1],
        [d0, l1],
      ],
      top: y0 + h,
      batter: 0,
      course,
      coping: 0.45,
      s: S((d0 + d1) / 2),
      key,
      embed: 1.2,
      ...o,
    });
  for (const sd of [-1, 1]) {
    prism(W, {
      o: P(0, 0, 0),
      U: O,
      V: Rt,
      poly: [
        [rear, sd * (hw + 0.08)],
        [front, sd * (hw + 0.08)],
        [front, sd * side],
        [rear, sd * side],
      ],
      top: y0 + top,
      batter: 0,
      course,
      coping: 0.45,
      s: S((rear + front) / 2),
      key,
      embed: 1.2,
      relief: 2,
    });
    const steps = 3;
    for (let i = 0; i < steps; i++) {
      const d1 = front - 0.4 - i * 1.6,
        l0 = side - 0.3,
        l1 = side + 0.7 + i * 0.8,
        h = top - 3.6 + i * 1.3;
      if (G(d1, sd * l1) < h - 0.5)
        prism(W, {
          o: P(0, 0, 0),
          U: O,
          V: Rt,
          poly: [
            [rear, sd * l0],
            [d1, sd * l0],
            [d1, sd * l1],
            [rear, sd * l1],
          ],
          top: y0 + h,
          batter: 1 / 10,
          course,
          coping: 0.4,
          s: S(d1),
          key,
          embed: 1.2,
          relief: i ? 2 : true,
        });
    }
    box(front - 1.3, front + 0.25, sd * (side - 1.1), sd * (side + 0.15), top + 0.1);
  }
  box(front - 1.1, front + 0.01, -hw - 0.5, hw + 0.5, top + 0.02, { depth: top - hgt });
  box(rear, front - 1.0, -hw - 0.5, hw + 0.5, top - 0.7, {
    depth: top - 0.7 - hgt - 0.1,
    noCoping: true,
    relief: false,
  });
  const M = W.mesh(key, 0, true),
    seed = R();
  const mas = (d, l, y, n, u, v, ao = 1) =>
    M.vert(P(d, l, y), n, u, v, [MAT.MASONRY, y + 0.8, 60, course], [seed, ao, 0]);
  const prof = [
    [-hw, -1.2, 1, 0],
    [-hw, spring * 0.5, 1, 0],
  ];
  const NA = 16;
  for (let i = 0; i <= NA; i++) {
    const a = Math.PI * (1 - i / NA);
    prof.push([hw * Math.cos(a), spring + hw * Math.sin(a), -Math.cos(a), -Math.sin(a)]);
  }
  prof.push([hw, spring * 0.5, -1, 0], [hw, -1.2, -1, 0]);
  const N3 = (nl, ny) => [Rt[0] * nl, ny, Rt[2] * nl];
  let grid = [],
    arc = [0];
  for (let i = 1; i < prof.length; i++)
    arc.push(arc[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  const shell = (dd) =>
    dd.forEach((d) => prof.forEach((q, i) => grid.push(mas(d, q[0], q[1], N3(q[2], q[3]), d, arc[i] + top - hgt))));
  shell([front, front - 1.5, back + 1.5, back - 0.05]);
  for (let i = 0; i + 1 < prof.length; i++) {
    const n = N3(prof[i][2] + prof[i + 1][2], prof[i][3] + prof[i + 1][3]);
    emitGrid(
      M,
      [0, 1, 2, 3].flatMap((r) => [grid[r * prof.length + i], grid[r * prof.length + i + 1]]),
      3,
      1,
      n,
    );
  }
  const yS = hgt + 0.3;
  grid = [];
  for (let i = 0; i <= NA; i++) {
    const q = prof[i + 2];
    grid.push(mas(front, q[0], q[1], O, q[0], top - q[1]), mas(front, q[0], yS, O, q[0], top - yS));
  }
  emitGrid(M, grid, NA, 1, O);
  const stone = (l0, yb, l1, yt, pr, o = {}) => {
    if (l1 - l0 < 0.18 || yt - yb < 0.1) return;
    const dep = 0.5;
    W.part(
      SHAPE.BLOCK,
      MAT.STONE,
      P(front + pr - dep / 2, l0 + 0.012, (yb + yt) / 2),
      Rt,
      UP,
      l1 - l0 - 0.024,
      (yt - yb) / 2 - 0.012,
      dep / 2,
      opt(S(front), {
        out: O,
        cl: CL.MID,
        gnd: y0 - 0.8,
        below: y0 + top,
        wear: R.r(0.6, 1),
        tone: R.r(0.8, 1.05),
        shadow: false,
        ...o,
      }),
    );
  };
  const ring = 0.85,
    outer = hw + ring,
    lim = side - 1.1;
  const sootT = (l, y) => 1 - 0.6 * clamp(1 - Math.abs(l) / 2.4) * clamp((y - 3) / 3);
  for (let y = -0.6, r = 0; y < spring - 0.05; r++) {
    const h = Math.min(spring - y, spring - y < 1.0 ? spring - y : R.r(0.5, 0.7));
    for (const sd of [-1, 1]) {
      const w = (r % 2 ? 0.95 : 0.6) + R.s(0.05);
      const put = (a, b, pr) => (sd > 0 ? stone(a, y, b, y + h, pr) : stone(-b, y, -a, y + h, pr));
      put(hw - 0.03, hw + w, 0.14 + R.r(0, 0.05));
      put(hw + w, lim, R.r(0.02, 0.08));
    }
    y += h;
  }
  const NV = 17;
  for (let i = 0; i < NV; i++) {
    const a = (Math.PI * (i + 0.5)) / NV,
      rad = N3(Math.cos(a), Math.sin(a)),
      keyst = i === 8;
    const L = keyst ? 1.1 : ring * (i % 2 ? 0.85 : 1.05),
      wdt = (Math.PI * (hw + 0.35)) / NV;
    const l = (hw + L / 2) * Math.cos(a),
      y = spring + (hw + L / 2) * Math.sin(a),
      dep = 0.7;
    W.part(
      SHAPE.BLOCK,
      MAT.STONE,
      P(
        front + (keyst ? 0.26 : 0.12 + R.r(0, 0.06)) - dep / 2,
        (hw - 0.04) * Math.cos(a),
        spring + (hw - 0.04) * Math.sin(a),
      ),
      rad,
      O,
      L,
      dep / 2,
      wdt / 2 - 0.01,
      opt(S(front), {
        out: O,
        vous: 1,
        cl: CL.MAIN,
        gnd: y0 - 0.8,
        below: y0 + top,
        wear: 0.8,
        tone: sootT(l, y) * R.r(0.85, 1.05),
        shadow: false,
      }),
    );
  }
  for (let y = spring; y < top - 0.5;) {
    const h = Math.min(top - 0.45 - y, course * R.r(0.85, 1.15));
    if (h < 0.15) break;
    const dy = y + h * 0.3 - spring,
      rr = outer - 0.05,
      cutL = dy < rr ? Math.sqrt(rr * rr - dy * dy) : 0;
    for (const sd of [-1, 1])
      for (let x = cutL; x < lim - 0.1;) {
        let n = x + h * R.r(1.3, 2.6);
        if (lim - n < 0.4) n = lim;
        const tn = sootT(x + (n - x) / 2, y) * R.r(0.85, 1.05);
        if (sd > 0) stone(x, y, n, y + h, R.r(0.02, 0.07), { tone: tn });
        else stone(-n, y, -x, y + h, R.r(0.02, 0.07), { tone: tn });
        x = n;
      }
    y += h;
  }
  grid = [];
  const nr = 8,
    nc = 10;
  for (let i = 0; i <= nr; i++) {
    const d = lerp(front - 1.05, rear, i / nr),
      u = clamp((front - 1.05 - d) / (front - back + 0.5));
    for (let j = 0; j <= nc; j++) {
      const l = lerp(-hw - 0.6, hw + 0.6, j / nc),
        edge = Math.abs((j / nc) * 2 - 1);
      const y = top - 0.6 + (0.4 + 2.5 * u * u) * (1 - 0.75 * edge ** 3) * clamp(u * 5 + 0.2) + R.s(0.08);
      grid.push(
        M.vert(P(d, l, y), nrm(add(UP, mul(O, 0.1 + 0.8 * u))), l, d, [MAT.SOIL, 2, 1 - 0.3 * u, 0], [1, 0, 0]),
      );
    }
  }
  emitGrid(M, grid, nr, nc, UP);
  const B = W.mesh('bore' + idx, 0, true);
  grid = [];
  const A4 = [MAT.BORE, -O[0], -O[2], GALLERY],
    B4 = [hw, spring, t.out];
  const rows = [prof[0], prof[1], ...prof.slice(2, 2 + NA / 2 + 1)];
  for (const q of rows) {
    const x = -q[0] + 0.06;
    for (const sg of [-1, 1]) grid.push(B.vert(P(back, sg * x, q[1] + 0.06), O, sg * x, q[1] + 0.06, A4, B4));
  }
  emitGrid(B, grid, rows.length - 1, 1, O);
  for (const sd of [-1, 1]) (W.stains ||= []).push({ p: P(front, sd * (hw + 0.6), top), w: 0.8, len: 6, k: 0.8 });
  (W.stains ||= []).push({ p: P(front, 0, hgt + 1.2), w: 1.6, len: 1.6, k: 0.9 });
  W.foot.push({ c: P((rear + front) / 2, 0, 0), U: O, V: Rt, hu: (front - rear) / 2, hv: side + 1.5 });
  for (let i = 0; i < 26; i++) {
    const sd = i % 2 ? 1 : -1,
      d = front + 3 + R() * 22,
      l = sd * R.r(3.6, 6),
      r = R.r(0.12, 0.5),
      p = P(d, l, G(d, l)),
      ax = nrm([R.s(0.7), 1, R.s(0.7)]);
    W.part(
      r > 0.2 ? SHAPE.CHUNK : SHAPE.LUMP,
      MAT.ROCK,
      mad(p, ax, -r * 0.5),
      ax,
      [R.s(), 0.2, 1.1],
      r * 1.2,
      r,
      r * 1.2,
      opt(S(d), { cl: CL.MID, gnd: p[1] - 0.3, tone: R.r(0.65, 0.95) }),
    );
  }
  return {
    s: t.s,
    out: t.out,
    o: P(front, 0, 0),
    in: mul(O, -1),
    hw,
    hgt,
    spring,
    len: GALLERY,
    mouth: S(front),
    backS: S(back),
  };
}
function shed(W, t, idx) {
  const site = W.site,
    R = rng(1500 + idx),
    hw = (t.halfWidth || 3.2) + 0.15,
    H = t.height || 6.8,
    len_ = t.length || 50,
    dir = t.dir;
  const S = (d) => t.s + dir * d,
    P = (d, l, y) => site.P(S(d), l, y),
    G = (d, l) => site.g(S(d), l) - site.rail(S(d));
  const up = -1,
    n = Math.max(2, Math.round(len_ / 2.4)),
    step = len_ / n,
    pitch = 0.3,
    roof = (l) => H + 0.4 + (hw + l * up) * pitch;
  let lot = R.r(0.7, 1);
  const T = (d, a, b, w, dd = w, hint = UP, o = {}) =>
    W.beam(
      a,
      b,
      w,
      dd,
      hint,
      opt(S(d), {
        age: clamp(lot + R.s(0.15)),
        wear: R.r(0.5, 1),
        warp: 0.4,
        gnd: a[1] - 3,
        soot: 0.25,
        sky: 0.75,
        ...o,
      }),
    );
  const inner = { sky: 0.3, soot: 0.6 };
  const tail = 2.2;
  for (let i = 0; i <= n; i++) {
    const d = i * step,
      f = site.F(S(d));
    if (i % 5 === 0) lot = R() < 0.2 ? 0.45 : R.r(0.7, 1);
    for (const sd of [-1, 1]) {
      const g = Math.min(G(d, sd * hw), H - 2);
      T(d, P(d, sd * hw, g - 1.2), P(d, sd * hw, roof(sd * hw) - 0.3), 0.3, 0.3, f.H, { gnd: f.p[1] + g, ...inner });
      T(d, P(d, sd * hw, H - 1.8), P(d, sd * (hw - 1.5), roof(sd * (hw - 1.5)) - 0.4), 0.2, 0.2, f.H, {
        ...inner,
        cl: CL.MID,
      });
    }
    T(
      d,
      P(d, -up * (hw + 0.9), roof(-up * (hw + 0.9)) - 0.2),
      P(d, up * (hw + tail + 0.3), roof(up * (hw + tail + 0.3)) - 0.2),
      0.4,
      0.3,
      UP,
      { soot: 0.5, sky: 0.5 },
    );
    const lt = up * (hw + tail),
      gt = Math.min(G(d, lt), roof(lt) - 1.2);
    T(d, P(d, lt, gt - 1.2), P(d, lt, roof(lt) - 0.35), 0.3, 0.3, f.H, { cl: CL.MID, ...inner });
  }
  for (let i = 0; i < n; i += 2) {
    const d0 = i * step,
      d1 = Math.min(n, i + 2) * step,
      f = site.F(S(d0));
    for (const l of [-hw, hw, up * (hw + tail)])
      T(d0, P(d0, l, roof(l) - 0.55), P(d1, l, roof(l) - 0.55), 0.3, 0.3, UP, inner);
    for (let k = 0; k < 5; k++) {
      const a = lerp(-up * (hw + 1.0), up * (hw + tail + 0.4), k / 5),
        b = lerp(-up * (hw + 1.0), up * (hw + tail + 0.4), (k + 1) / 5),
        m = (a + b) / 2;
      const hint = nrm(add(UP, mul(f.R, -up * pitch)));
      const lift = R() * 0.03;
      T(
        d0,
        P(d0 - (i ? 0 : 0.4) - R() * 0.1, m, roof(m) + 0.07 + lift),
        P(d1 + (i + 2 >= n ? 0.4 : 0.05), m, roof(m) + 0.07 + lift),
        0.14,
        Math.abs(b - a) * Math.hypot(1, pitch) - 0.03,
        hint,
        { age: R.r(0.6, 1), warp: 0.2, sky: 1, wear: 0.9 },
      );
    }
    prism(W, {
      o: f.p,
      U: mul(f.H, dir),
      V: mul(f.R, up),
      poly: [
        [0, hw + 0.5],
        [d1 - d0, hw + 0.5],
        [d1 - d0, hw + tail],
        [0, hw + tail],
      ],
      top: f.p[1] + 2.2,
      batter: 0,
      course: 0.5,
      noCoping: true,
      relief: false,
      key: 'shed' + idx,
      s: S(d0),
      embed: 1.5,
    });
    if (i === 0 || i + 2 >= n)
      for (let y = 2.6; y < H; y += 0.9)
        T(d0, P(i ? d1 : d0, up * (hw + 0.3), y), P(i ? d1 : d0, up * (hw + tail), y), 0.25, 0.25);
    for (const l of [-hw, hw])
      W.part(
        SHAPE.BLOCK,
        MAT.STONE,
        mad(P(d0, l, G(d0, l) - 0.4), f.H, -0.35),
        f.H,
        UP,
        0.7,
        0.6,
        0.35,
        opt(S(d0), { cl: CL.MID, gnd: f.p[1] + G(d0, l), wear: 0.9 }),
      );
    for (let y = -1.0; y < roof(up * hw) - 0.6; y += 0.62)
      T(d0, P(d0, up * (hw + 0.3), y), P(d1, up * (hw + 0.3), y), y > 5 ? 0.4 : 0.6, 0.3, UP, {
        ...inner,
        gnd: f.p[1] - 0.6,
      });
    for (const y of [0.3, 0.85, 1.4])
      if (R() > 0.06)
        T(d0, P(d0, -up * (hw + 0.2), y), P(d1, -up * (hw + 0.2), y + R.s(0.03)), 0.5, 0.08, UP, { age: R.r(0.55, 1) });
    const fl = (i / 2) % 2;
    T(d0, P(fl ? d0 : d1, -up * hw, 1.6), P(fl ? d1 : d0, -up * hw, H - 0.5), 0.2, 0.25, f.R, { cl: CL.MID });
    W.foot.push({ c: P((d0 + d1) / 2, up, 0), U: f.H, V: f.R, hu: (d1 - d0) / 2, hv: hw + 1.6 });
  }
  (W.sheds ||= []).push({ s0: Math.min(S(0), S(len_)), s1: Math.max(S(0), S(len_)) });
  return {
    name: t.name,
    kind: 'snowshed',
    s: t.s,
    dir,
    length: len_,
    pos: P(0, 0, 0),
    end: P(len_, 0, 0),
    halfWidth: hw - 0.15,
    height: H,
  };
}
