import { wrap as xWrap, stage as xStage, hasAround as xHas } from './hooks.js';

import { buildBoards, doorPlanks, rubble } from './boards.js';
import {
  MAT,
  T,
  RY,
  RX,
  RZ,
  S,
  frame,
  chain,
  mul,
  xf,
  xfd,
  add,
  sub,
  mad,
  dot,
  cross,
  len,
  norm,
  scale,
  clamp,
  lerp,
  smooth,
  makeRng,
  hash1,
  noise2,
  fbm2,
  toCol,
  scale3,
  mix3,
  srgb,
} from './geo.js';

export const PANEL = { NONE: 0, WALLV: 1, WALLH: 2, TILE: 3, SEAM: 4, CORR: 5, FELT: 6, WINDOW: 7, PLAIN: 8, DECK: 9 };

export const MODE = { GEO: 0, DRAWN: 1, REVEAL: 2, TRIM: 3 };

export const PAL = {
  falu: [0.235, 0.04, 0.022],
  faluDark: [0.15, 0.03, 0.02],
  faluLight: [0.33, 0.068, 0.03],
  faluBrown: [0.15, 0.048, 0.03],
  ochre: [0.52, 0.33, 0.11],
  ochrePale: [0.56, 0.43, 0.22],
  white: [0.72, 0.71, 0.67],
  cream: [0.66, 0.61, 0.5],
  greyPaint: [0.3, 0.31, 0.3],
  green: [0.05, 0.11, 0.07],
  blue: [0.06, 0.11, 0.17],
  black: [0.03, 0.03, 0.03],
  greyWood: [0.2, 0.185, 0.165],
  brownWood: [0.16, 0.105, 0.065],
  tar: [0.045, 0.036, 0.03],
  clay: [0.33, 0.12, 0.06],
  clayBrown: [0.2, 0.1, 0.065],
  clayDark: [0.11, 0.075, 0.06],
  zinc: [0.42, 0.43, 0.44],
  redMetal: [0.3, 0.045, 0.03],
  blackMetal: [0.035, 0.036, 0.038],
  greenMetal: [0.06, 0.12, 0.08],
  felt: [0.045, 0.045, 0.047],
  feltRed: [0.16, 0.06, 0.045],
  feltGreen: [0.06, 0.085, 0.065],
  granite: [0.23, 0.215, 0.2],
  granitePink: [0.27, 0.215, 0.19],
  concrete: [0.3, 0.29, 0.27],
  brick: [0.26, 0.1, 0.06],
  iron: [0.04, 0.038, 0.036],
};

export function wallFrame(a, b, y = 0) {
  const d = norm([b[0] - a[0], 0, b[1] - a[1]]);
  const n = cross(d, [0, 1, 0]);
  return frame([a[0], y, a[1]], d, [0, 1, 0], n);
}

export function rectWalls(x0, z0, x1, z1, y = 0) {
  return [
    { side: 'S', a: [x0, z1], b: [x1, z1] },
    { side: 'E', a: [x1, z1], b: [x1, z0] },
    { side: 'N', a: [x1, z0], b: [x0, z0] },
    { side: 'W', a: [x0, z0], b: [x0, z1] },
  ].map((s) => {
    const m = wallFrame(s.a, s.b, y);
    return { ...s, m, w: Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), n: [m[8], m[9], m[10]] };
  });
}

export function cut(r, holes) {
  let out = [r];
  for (const [a, b, c, d] of holes)
    out = out.flatMap((q) => {
      const [x0, y0, x1, y1] = q;
      if (c <= x0 || a >= x1 || d <= y0 || b >= y1) return [q];
      const o = [],
        l = Math.max(a, x0),
        m = Math.min(c, x1);
      if (a > x0) o.push([x0, y0, a, y1]);
      if (c < x1) o.push([c, y0, x1, y1]);
      if (b > y0) o.push([l, y0, m, b]);
      if (d < y1) o.push([l, d, m, y1]);
      return o;
    });
  return out.filter((q) => q[2] - q[0] > 0.004 && q[3] - q[1] > 0.004);
}

function q4(g, x0, y0, x1, y1, z, vert = true) {
  const c = (x0 + x1) / 2,
    m = (y0 + y1) / 2;
  const V = (x, y) => (vert ? g.vert(x, y, z, 0, 0, 1, y, x - c) : g.vert(x, y, z, 0, 0, 1, x, y - m));
  const b = V(x0, y0);
  V(x1, y0);
  V(x1, y1);
  V(x0, y1);
  g.quadI(b, b + 1, b + 2, b + 3);
}
function face(g, P, n, uv) {
  const e = cross(sub(P[1], P[0]), sub(P[2], P[0]));
  const b = g.nv;
  for (let i = 0; i < P.length; i++)
    g.vert(P[i][0], P[i][1], P[i][2], n[0], n[1], n[2], uv ? uv[i][0] : P[i][0] + P[i][2], uv ? uv[i][1] : P[i][1]);
  const fw = dot(e, n) >= 0;
  for (let i = 1; i < P.length - 1; i++) fw ? g.tri(b, b + i, b + i + 1) : g.tri(b, b + i + 1, b + i);
}
export { face as faceN };

function clipTop(r, top, br) {
  const [x0, y0, x1, y1] = r;
  const xs = [x0, ...br.filter((x) => x > x0 + 1e-4 && x < x1 - 1e-4), x1];
  const ts = xs.map((x) => Math.min(y1, top(x)));
  if (ts.every((t) => t <= y0 + 1e-4)) return null;
  if (ts.every((t) => t >= y1 - 1e-4))
    return [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
  const pts = [];
  for (let i = 0; i < xs.length; i++) {
    const t = top(xs[i]);
    if (i > 0) {
      const tp = top(xs[i - 1]);
      if ((tp - y0) * (t - y0) < 0) {
        const f = (y0 - tp) / (t - tp);
        pts.push([lerp(xs[i - 1], xs[i], f), y0]);
      } else if ((tp - y1) * (t - y1) < 0) {
        const f = (y1 - tp) / (t - tp);
        pts.push([lerp(xs[i - 1], xs[i], f), y1]);
      }
    }
    if (t >= y0) pts.push([xs[i], Math.min(t, y1)]);
  }
  if (pts.length < 2) return null;
  const P = [[pts[0][0], y0], [pts[pts.length - 1][0], y0], ...pts.reverse()];
  return P.filter((p, i) => {
    const q = P[(i + P.length - 1) % P.length];
    return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 1e-5;
  });
}
function polyV(g, P, z, cx, tilt = 0, dz = null) {
  const b = g.nv,
    n = norm([tilt, 0, 1]);
  for (const p of P) g.vert(p[0], p[1], z + (dz ? dz(p[0], p[1]) : 0), n[0], n[1], n[2], p[1], p[0] - cx);
  for (let i = 1; i < P.length - 1; i++) g.tri(b, b + i, b + i + 1);
}
function polyH(g, P, z, cy) {
  const b = g.nv;
  for (const p of P) g.vert(p[0], p[1], z, 0, 0, 1, p[0], p[1] - cy);
  for (let i = 1; i < P.length - 1; i++) g.tri(b, b + i, b + i + 1);
}

function wall0(g, o) {
  const st = g.state();
  const w = o.w,
    R = makeRng(o.seed ?? 1);
  const topPts = o.top || [
    [0, o.h],
    [w, o.h],
  ];
  const top = topLine(topPts);
  const br = topPts.slice(1, -1).map((p) => p[0]);
  const H = Math.max(...topPts.map((p) => p[1]));
  const style = o.style || 'batten';
  const pitch0 = o.pitch || (style === 'lap' ? 0.24 : style === 'board' ? 0.22 : style === 'horiz' ? 0.14 : 0.19);
  const horiz = style === 'horiz';
  const nb = Math.max(1, Math.round((horiz ? H : w) / pitch0)),
    pitch = (horiz ? H : w) / nb;
  const bw = o.batten ?? (style === 'lap' ? pitch * 0.58 : style === 'board' ? 0.018 : 0.05);
  const dep = o.depth ?? (style === 'board' ? 0.02 : 0.022);
  const irr = o.rough && !horiz && style !== 'plain' ? o.rough : 0,
    bseed = Math.floor(((o.seed ?? 1) * 7919) % 60000) + 1;
  const styleId = { batten: 0, lap: 1, board: 2, horiz: 3, plain: 4 }[style] ?? 0;
  const col = toCol(o.col || PAL.falu),
    mat = o.mat || 'siding';
  const age = o.age ?? g.age;
  const ops = (o.openings || []).map((p) => ({
    kind: 'window',
    ...p,
    x0: p.x - p.w / 2,
    x1: p.x + p.w / 2,
    y0: p.y,
    y1: p.y + p.h,
  }));
  const holes = ops.map((p) => [p.x0, p.y0, p.x1, p.y1]);
  const seed = R();
  const trim = o.trim === null ? null : { mat: 'trim', col: PAL.white, w: 0.12, ...(o.trim || {}) };
  const id = g.addPanel({
    kind: style === 'plain' ? PANEL.PLAIN : horiz ? PANEL.WALLH : PANEL.WALLV,
    w,
    h: H,
    prof: [pitch, bw, dep, styleId],
    seed,
    col: trim ? toCol(trim.col) : col,
    top,
    topPts,
    ops,
    eave: o.eave ?? 0.35,
    style,
    paint: col,
    mat,
    trim,
    side: o.side,
    hEave: o.h,
    sun: o.sun,
    age,
    ground: o.ground ?? -0.4,
    marks: o.marks || [],
    wall: true,
    footAt: o.footAt,
    weather: o.weather,
    ...(irr ? { misc: [irr, bseed, o.tone ?? 1, o.gain ?? 1] } : {}),
  });
  g.panel = id;
  g.age = age;
  g.use(mat, col, 0.9, o.param || 0);
  g.x1 = seed;
  g.mode = MODE.GEO;
  g.aux = 0;
  const lod = g.lod;
  const full = [[0, 0], [w, 0], ...topPts.slice().reverse()];
  const fill = (rs, z) => {
    if (!o.footAt) {
      for (const r of rs) {
        const P = clipTop(r, top, br);
        if (P) polyV(g, P, z, w / 2);
      }
      return;
    }
    const n = Math.max(2, Math.ceil(w / (lod >= 2 ? 1.2 : 0.45))),
      cols = [];
    for (let i = 1; i < n; i++) cols.push((w * i) / n);
    for (const r of rs) {
      const xs = [r[0], ...cols.filter((x) => x > r[0] + 0.02 && x < r[2] - 0.02), r[2]];
      for (let i = 0; i < xs.length - 1; i++) {
        const a = xs[i],
          b = xs[i + 1],
          fa = r[1] > 0.001 ? r[1] : o.footAt(a),
          fb = r[1] > 0.001 ? r[1] : o.footAt(b);
        if (Math.max(fa, fb) >= r[3] - 0.005) continue;
        const P = clipTop([a, Math.max(fa, fb), b, r[3]], top, br);
        if (!P) continue;
        P[0][1] = fa;
        P[1][1] = fb;
        polyV(g, P, z, w / 2);
      }
    }
  };
  const xW =
    xHas('cladding') || xHas('wallTrim') || xHas('opening')
      ? {
          o,
          id,
          P: g.panels[id - 1],
          w,
          H,
          top,
          topPts,
          br,
          style,
          styleId,
          horiz,
          nb,
          pitch,
          bw,
          dep,
          irr,
          bseed,
          col,
          mat,
          age,
          ops,
          holes,
          seed,
          trim,
          lod,
          fill,
          cut,
          clipTop,
          face,
          polyV,
          polyH,
          q4,
        }
      : null;
  const cladding0 = () => {
    if (lod >= 2 || style === 'plain') {
      g.mode = style === 'plain' ? MODE.GEO : MODE.DRAWN;
      const rs = lod >= 2 ? null : cut([0, 0, w, H], holes);
      if (!rs && o.footAt) fill([[0, 0, w, H]], 0.01);
      else if (!rs) polyV(g, full, 0.01, w / 2);
      else fill(rs, 0);
      g.mode = MODE.GEO;
    } else if (horiz) {
      for (let k = 0; k < nb; k++) {
        g.x1 = R();
        const y0 = k * pitch,
          y1 = y0 + pitch;
        for (const r of cut([0, y0, w, y1], holes)) {
          const P = clipTop(r, top, br);
          if (!P) continue;
          g.ext = pitch / 2;
          if (lod === 0) {
            const b = g.nv,
              n = norm([0, (dep / pitch) * 1.5, 1]);
            for (const p of P)
              g.vert(p[0], p[1], dep * (1 - (p[1] - y0) / pitch), n[0], n[1], n[2], p[0], p[1] - (y0 + pitch / 2));
            for (let i = 1; i < P.length - 1; i++) g.tri(b, b + i, b + i + 1);
            if (r[1] === y0) {
              g.ao = 0.6;
              face(
                g,
                [
                  [P[0][0], y0, 0],
                  [P[1][0], y0, 0],
                  [P[1][0], y0, dep],
                  [P[0][0], y0, dep],
                ],
                [0, -1, 0],
              );
              g.ao = st.ao;
            }
          } else {
            g.mode = MODE.DRAWN;
            polyH(g, P, 0.01, y0 + pitch / 2);
            g.mode = MODE.GEO;
          }
        }
      }
      g.ext = 0;
    } else if (irr && lod === 0) {
      buildBoards(g, {
        w,
        H,
        nb,
        pitch,
        bw,
        dep,
        style,
        amt: irr,
        seed: bseed,
        holes,
        top,
        cut,
        face,
        foot: o.ragged ?? 0.015,
        battenFoot: o.battenFoot,
        footAt: o.footAt,
        ragged2: o.ragged2,
      });
      if (style === 'board') {
        g.use('dark', [0.02, 0.015, 0.012]);
        g.ext = 0;
        fill(cut([0, 0, w, H], holes), -0.002);
        g.use(mat, col, 0.9, o.param || 0);
      }
    } else if (lod === 1 && (style !== 'board' || irr)) {
      g.mode = MODE.DRAWN;
      fill(cut([0, 0, w, H], holes), 0.012);
      g.mode = MODE.GEO;
    } else {
      const jit = o.jitter ?? 1;
      for (let k = 0; k < nb; k++) {
        const x0 = k * pitch,
          x1 = x0 + pitch,
          cx = (x0 + x1) / 2;
        const r1 = R(),
          r2 = R(),
          r3 = R();
        g.x1 = r1;
        const foot = (o.ragged ?? 0.012) * r3 * jit;
        if (style === 'board') {
          const gap = bw * (0.6 + 0.8 * r2),
            d = (r2 - 0.5) * 0.012 * jit,
            tilt = (r1 - 0.5) * 0.06 * jit,
            cup = (r3 - 0.5) * 0.01 * jit;
          g.ext = (pitch - gap) / 2;
          for (const r of cut([x0 + gap / 2, -foot, x1 - gap / 2, H], holes)) {
            const P = clipTop(r, top, br);
            if (!P) continue;
            const z0 = dep + d;
            polyV(g, P, z0, cx, tilt, (x) => cup * ((x - cx) / (pitch / 2)) ** 2);
            if (lod === 0) {
              g.ao = 0.55;
              for (const [x, s] of [
                [r[0], -1],
                [r[2], 1],
              ]) {
                const t = Math.min(r[3], top(x));
                if (t > r[1])
                  face(
                    g,
                    [
                      [x, r[1], 0],
                      [x, r[1], z0 + cup],
                      [x, t, z0 + cup],
                      [x, t, 0],
                    ],
                    [s, 0, 0],
                    [
                      [r[1], 0],
                      [r[1], dep],
                      [t, dep],
                      [t, 0],
                    ],
                  );
              }
              g.ao = st.ao;
            }
          }
        } else {
          const d = (r2 - 0.5) * 0.006 * jit,
            tilt = (r1 - 0.5) * 0.05 * jit;
          g.ext = pitch / 2;
          for (const r of cut([x0, -foot, x1, H], holes)) {
            const P = clipTop(r, top, br);
            if (P) polyV(g, P, d, cx, tilt);
          }
        }
      }
      if (style === 'board') {
        g.use('dark', [0.02, 0.015, 0.012]);
        g.ext = 0;
        for (const r of cut([0, 0, w, H], holes)) {
          const P = clipTop(r, top, br);
          if (P) polyV(g, P, -0.002, w / 2);
        }
        g.use(mat, col, 0.9, o.param || 0);
      } else {
        for (let k = 1; k < nb; k++) {
          const cx = k * pitch + (R() - 0.5) * 0.006 * jit,
            hw = (bw / 2) * (0.94 + 0.12 * R()),
            d = dep * (0.9 + 0.25 * R());
          g.x1 = R();
          g.ext = hw;
          g.aux = 1;
          const foot = (o.battenFoot ?? 0.0) + (R() - 0.5) * 0.01 * jit;
          for (const r of cut([cx - hw, foot, cx + hw, H], holes)) {
            const P = clipTop(r, top, br);
            if (!P) continue;
            polyV(g, P, d, cx, (R() - 0.5) * 0.04);
            g.ao = 0.75;
            for (const [x, s] of [
              [r[0], -1],
              [r[2], 1],
            ]) {
              const t = Math.min(r[3], top(x));
              if (t > r[1])
                face(
                  g,
                  [
                    [x, r[1], -0.004],
                    [x, r[1], d],
                    [x, t, d],
                    [x, t, -0.004],
                  ],
                  [s, 0, 0],
                  [
                    [r[1], 0],
                    [r[1], d],
                    [t, d],
                    [t, 0],
                  ],
                );
            }
            g.ao = st.ao;
          }
        }
        g.aux = 0;
      }
      g.ext = 0;
    }
  };
  if (xW && xHas('cladding')) {
    xStage('cladding', g, xW, cladding0);
    g.panel = id;
    g.ext = 0;
    g.aux = 0;
    g.ao = st.ao;
  } else cladding0();
  g.mode = MODE.TRIM;
  const tz = dep + 0.022 + (irr ? 0.004 : 0);
  const tbox = (x0, y0, x1, y1, z1 = tz, z0 = -0.005) => {
    g.x1 = R();
    if (lod >= 2) {
      const v = y1 - y0 > x1 - x0;
      g.ext = (v ? x1 - x0 : y1 - y0) / 2;
      q4(g, x0, y0, x1, y1, z1, v);
      g.ext = 0;
    } else g.bx(x0, y0, z0, x1, y1, z1, { skip: 'z' });
  };
  const wallTrim0 = () => {
    if (trim) {
      g.use(trim.mat, trim.col, 0.55);
      g.age = trim.age ?? age;
      const cs = o.corners || [true, true],
        tw = trim.w,
        out = lod >= 2 ? 0 : 0.03;
      if (cs[0]) tbox(-out, o.footAt ? o.footAt(0) : 0, tw, Math.min(top(0), top(tw)) + (o.cornerUp || 0));
      if (cs[1]) tbox(w - tw, o.footAt ? o.footAt(w) : 0, w + out, Math.min(top(w), top(w - tw)) + (o.cornerUp || 0));
      if (o.band) tbox(0, o.band, w, o.band + 0.12, tz + 0.008);
      if (o.frieze) tbox(0, o.h - o.frieze, w, o.h + 0.05, tz + 0.004);
    }
    if (o.joint) {
      g.use(mat, scale3(col, 0.85), 0.8);
      g.age = age;
      const jy = o.joint,
        n = Math.max(1, Math.ceil(w / 0.5));
      let run = null;
      const emit = (a, b) => {
        for (const r of cut([a, jy, b, jy + 0.07], holes)) {
          if (lod >= 2) {
            tbox(r[0], r[1], r[2], r[3], tz);
            continue;
          }
          g.x1 = R();
          g.bx(r[0], r[1], -0.005, r[2], r[3], tz + 0.01, { skip: 'z', grain: 0 });
        }
      };
      for (let i = 0; i <= n; i++) {
        const x = (w * i) / n,
          ok = !o.footAt || o.footAt(x) < jy - 0.3;
        if (ok && run === null) run = x;
        if (run !== null && (!ok || i === n)) {
          const e = ok ? x : x - w / n;
          if (e - run > 0.6) emit(run, e);
          run = null;
        }
      }
    }
    if (o.skirt) {
      const sk = typeof o.skirt === 'object' ? o.skirt : {};
      g.use(sk.mat || (trim ? trim.mat : mat), sk.col || (trim ? trim.col : col), 0.6);
      for (const r of cut([-0.03, -0.06, w + 0.03, 0.1], holes)) tbox(r[0], r[1], r[2], r[3], tz + 0.012);
    }
  };
  if (xW && xHas('wallTrim')) {
    xW.tz = tz;
    xW.tbox = tbox;
    xStage('wallTrim', g, xW, wallTrim0);
    g.panel = id;
    g.mode = MODE.TRIM;
    g.ext = 0;
    g.aux = 0;
  } else wallTrim0();
  for (const p of ops)
    opening(g, p, {
      trim,
      col,
      mat,
      age,
      tz,
      R,
      wallId: id,
      depth: o.roomDepth,
      rough: irr ? (p.rough ?? o.doorRough ?? 1) : 0,
      W: xW,
    });
  g.restore(st);
  return id;
}

function opening0(g, p, C, inner) {
  const { x0, x1, y0, y1 } = p,
    lod = g.lod,
    R = C.R;
  const trim =
    p.trim === null
      ? null
      : { mat: 'trim', col: C.trim ? C.trim.col : C.col, w: 0.11, ...(C.trim || {}), ...(p.trim || {}) };
  const cw = p.casing ?? (trim ? trim.w : 0.08);
  const tmat = trim ? trim.mat : C.mat,
    tcol = toCol(trim ? trim.col : C.col);
  const rec = p.recess ?? (p.kind === 'window' ? 0.07 : 0.1);
  const st = g.state();
  g.mode = MODE.TRIM;
  const useT = () => {
    g.use(tmat, tcol, 0.55);
    g.age = (trim && trim.age) ?? C.age;
  };
  const box = (a, b, c, d, z0, z1) => {
    g.x1 = R();
    if (lod >= 2) {
      const v = d - b > c - a;
      g.ext = (v ? c - a : d - b) / 2;
      q4(g, a, b, c, d, Math.max(z1, 0.03), v);
      g.ext = 0;
    } else g.bx(a, b, z0, c, d, z1, { skip: 'z' });
  };
  const reveal = (z) => {
    if (lod >= 2) return;
    g.mode = MODE.REVEAL;
    g.ao = 0.7;
    face(
      g,
      [
        [x0, y0, 0.02],
        [x0, y0, -z],
        [x0, y1, -z],
        [x0, y1, 0.02],
      ],
      [1, 0, 0],
      [
        [y0, 0],
        [y0, z],
        [y1, z],
        [y1, 0],
      ],
    );
    face(
      g,
      [
        [x1, y0, 0.02],
        [x1, y0, -z],
        [x1, y1, -z],
        [x1, y1, 0.02],
      ],
      [-1, 0, 0],
      [
        [y0, 0],
        [y0, z],
        [y1, z],
        [y1, 0],
      ],
    );
    face(
      g,
      [
        [x0, y1, 0.02],
        [x1, y1, 0.02],
        [x1, y1, -z],
        [x0, y1, -z],
      ],
      [0, -1, 0],
      [
        [x0, 0],
        [x1, 0],
        [x1, z],
        [x0, z],
      ],
    );
    face(
      g,
      [
        [x0, y0, 0.02],
        [x1, y0, 0.02],
        [x1, y0, -z],
        [x0, y0, -z],
      ],
      [0, 1, 0],
      [
        [x0, 0],
        [x1, 0],
        [x1, z],
        [x0, z],
      ],
    );
    g.mode = MODE.TRIM;
    g.ao = 1;
  };
  const casing = (sill = true) => {
    if (cw <= 0) return;
    useT();
    const z = C.tz + 0.006;
    box(x0 - cw, y0, x0, y1, -0.005, z);
    box(x1, y0, x1 + cw, y1, -0.005, z);
    const hh = p.head ?? cw * 1.15;
    box(x0 - cw - 0.01, y1, x1 + cw + 0.01, y1 + hh, -0.005, z + 0.004);
    if (lod === 0 && p.cap !== false) box(x0 - cw - 0.04, y1 + hh, x1 + cw + 0.04, y1 + hh + 0.03, -0.005, z + 0.035);
    if (sill) {
      box(x0 - cw - 0.03, y0 - 0.04, x1 + cw + 0.03, y0 + 0.005, -rec, z + 0.04);
      if (p.apron !== false) box(x0 - cw, y0 - 0.04 - cw * 0.8, x1 + cw, y0 - 0.04, -0.005, z);
    }
  };
  if (!inner && C.W && xHas('opening')) {
    const xO = {
      p,
      C,
      W: C.W,
      trim,
      cw,
      tmat,
      tcol,
      rec,
      lod,
      useT,
      box,
      reveal,
      casing,
      face,
      q4,
      cols: p.cols ?? (p.w > 1.3 ? 3 : p.w > 0.65 ? 2 : 1),
      rows: p.rows ?? (p.h > 1.0 ? 3 : p.h > 0.6 ? 2 : 1),
      sash: toCol(p.sash || (trim ? tcol : PAL.white)),
    };
    xStage('opening', g, xO, () => opening0(g, p, C, true));
    g.restore(st);
    return;
  }
  if (p.kind === 'window') {
    const cols = p.cols ?? (p.w > 1.3 ? 3 : p.w > 0.65 ? 2 : 1),
      rows = p.rows ?? (p.h > 1.0 ? 3 : p.h > 0.6 ? 2 : 1);
    const sash = toCol(p.sash || (trim ? tcol : PAL.white));
    useT();
    reveal(rec);
    casing(true);
    glazing(g, x0, y0, x1, y1, lod >= 2 ? 0.02 : -rec, {
      cols,
      rows,
      sash,
      seed: p.seed ?? R(),
      room: p.room ?? 0,
      depth: p.depth ?? C.depth ?? 3.5,
      sill: p.sill ?? Math.min(1.0, Math.max(0.3, y0 % 2.7)),
      drawn: lod >= 1,
      recess: rec,
      curtain: p.curtain,
      ...(p.light != null ? { light: p.light } : {}),
    });
    if (lod === 0) {
      g.use('trim', sash, 0.45);
      g.age = C.age * 0.8;
      g.x1 = R();
      const s = 0.05,
        m = 0.014,
        z0 = -rec - 0.01,
        z1 = -rec + 0.035;
      const B = (a, b, c, d, e = z1) => g.bx(a, b, z0, c, d, e, { skip: 'z' });
      B(x0, y0, x0 + s, y1);
      B(x1 - s, y0, x1, y1);
      B(x0 + s, y0, x1 - s, y0 + s * 1.2);
      B(x0 + s, y1 - s, x1 - s, y1);
      for (let i = 1; i < cols; i++) {
        const x = lerp(x0, x1, i / cols),
          t = p.mullion ?? (cols === 2 || cols === 4 ? 0.035 : m);
        B(x - t, y0 + s, x + t, y1 - s);
      }
      for (let j = 1; j < rows; j++) {
        const y = lerp(y0, y1, j / rows);
        B(x0 + s, y - m, x1 - s, y + m, z1 - 0.012);
      }
    }
    if (p.shutters && lod < 2) {
      g.use('trim', p.shutters, 0.6);
      g.age = C.age;
      const sw = p.w / 2;
      for (const a of [x0 - cw - sw - 0.02, x1 + cw + 0.02]) {
        box(a, y0, a + sw, y1, C.tz - 0.02, C.tz + 0.01);
        if (lod === 0)
          for (const y of [y0 + 0.15, y1 - 0.23]) box(a + 0.02, y, a + sw - 0.02, y + 0.08, C.tz + 0.01, C.tz + 0.03);
      }
    }
  } else if (p.kind === 'door' || p.kind === 'gate') {
    const gate = p.kind === 'gate';
    const dcol = toCol(p.col || (gate ? C.col : PAL.green)),
      dmat = p.mat || (gate ? C.mat : 'trim');
    useT();
    reveal(rec);
    casing(false);
    const z = lod >= 2 ? 0.02 : -rec;
    g.use(dmat, dcol, 0.55);
    g.age = p.age ?? C.age;
    let style = p.style || (gate ? 'plank' : 'panel');
    if (style === 'glazed' && p.h < 1.5) style = 'panel';
    const leaves = p.leaves || (gate || p.w > 1.3 ? 2 : 1),
      lw = p.w / leaves;
    const gy = p.full ? 0.22 : 1.1,
      gr = p.full ? p.rows || 4 : 3,
      gx = p.full ? { room: 1, curtain: p.curtain ?? 3.6, cols: p.cols || (leaves > 1 ? 1 : 2) } : {},
      gs = p.full && leaves > 1 ? 0.09 : 0.12;
    if (p.open && lod < 2) {
      interior(g, x0, y0, x1, y1, p.depth || 3);
    }
    for (let l = 0; l < leaves; l++) {
      const a = x0 + l * lw,
        b = a + lw;
      const swing = p.open ? (Array.isArray(p.open) ? p.open[l] : p.open) : 0;
      let pushed = false;
      if (swing && lod < 2) {
        const hx = l === 0 ? a : b;
        g.push(chain(T(hx, 0, z + 0.03), RY(l === 0 ? -swing : swing), T(-hx, 0, -(z + 0.03))));
        g.panel = 0;
        g.mode = 0;
        pushed = true;
      }
      g.use(dmat, dcol, 0.55);
      g.age = p.age ?? C.age;
      g.x1 = R();
      const dseed = p.seed ?? hash1(Math.round(x0 * 100) + l, 77);
      if (lod >= 2) {
        g.ext = lw / 2;
        q4(g, a, y0, b, y1, z);
        g.ext = 0;
        if (style === 'glazed')
          glazing(g, a + gs, y0 + gy, b - gs, y1 - 0.12, z + 0.01, {
            cols: 2,
            rows: gr,
            sash: dcol,
            seed: dseed,
            depth: 3,
            sill: gy,
            drawn: true,
            recess: 0.02,
            ...gx,
          });
      } else if (style === 'plank' || style === 'hplank') {
        const hz = style === 'hplank',
          n = Math.max(3, Math.round((hz ? p.h : lw) / (p.plank || 0.14)));
        if (C.rough && !hz) {
          const DR = makeRng(Math.floor(dseed * 1e5) + 7);
          if (lod === 0) {
            doorPlanks(g, a, b, y0, y1, z, n, DR, pushed, 0.5 + 0.5 * Math.min(1, C.rough));
            g.use('dark', [0.02, 0.02, 0.02]);
            q4(g, a, y0, b, y1, z - 0.03);
            g.use(dmat, dcol, 0.55);
            if (p.brace !== false) {
              g.aux = 0.4 * Math.min(1, C.rough);
              for (const y of [y0 + 0.3, y1 - 0.4]) {
                g.x1 = DR();
                g.bx(a + 0.05, y, z, b - 0.05, y + 0.12, z + 0.03, { skip: 'z' });
              }
              const [u, v] = l === 0 ? [a + 0.12, b - 0.12] : [b - 0.12, a + 0.12];
              g.x1 = DR();
              g.beam([u, y0 + 0.42, z + 0.014], [v, y1 - 0.4, z + 0.014], 0.11, 0.024, [0, 0, 1], { skip: 'z' });
            }
            if (p.stile) {
              g.use('trim', p.stile, 0.55);
              g.aux = 0.2;
              g.bx(a, y0, z, a + 0.06, y1, z + 0.035, { skip: 'z' });
              g.bx(b - 0.06, y0, z, b, y1, z + 0.035, { skip: 'z' });
              g.bx(a + 0.06, y1 - 0.06, z, b - 0.06, y1, z + 0.035, { skip: 'z' });
            }
          } else {
            g.aux = 0.5 + 0.5 * Math.min(1, C.rough);
            for (let i = 0; i < n; i++) {
              g.x1 = DR();
              const u = lerp(a, b, i / n),
                v = lerp(a, b, (i + 1) / n),
                c = (u + v) / 2;
              g.ext = (v - u) / 2;
              const q = g.vert(u, y0, z, 0, 0, 1, 0, u - c);
              g.vert(v, y0, z, 0, 0, 1, 0, v - c);
              g.vert(v, y1, z, 0, 0, 1, y1 - y0, v - c);
              g.vert(u, y1, z, 0, 0, 1, y1 - y0, u - c);
              g.quadI(q, q + 1, q + 2, q + 3);
            }
            g.ext = 0;
            if (pushed) g.bx(a, y0, z - 0.04, b, y1, z, { skip: 'Z', grain: 1 });
            if (p.brace !== false && gate) {
              g.aux = 0.4 * Math.min(1, C.rough);
              for (const y of [y0 + 0.3, y1 - 0.4]) g.bx(a + 0.05, y, z, b - 0.05, y + 0.12, z + 0.03, { skip: 'z' });
              const [u, v] = l === 0 ? [a + 0.12, b - 0.12] : [b - 0.12, a + 0.12];
              g.beam([u, y0 + 0.42, z + 0.014], [v, y1 - 0.4, z + 0.014], 0.11, 0.024, [0, 0, 1], { skip: 'z' });
            }
            if (p.stile) {
              g.use('trim', p.stile, 0.55);
              g.aux = 0;
              g.ext = 0.03;
              q4(g, a, y0, a + 0.06, y1, z + 0.035);
              q4(g, b - 0.06, y0, b, y1, z + 0.035);
              g.ext = 0;
            }
          }
          g.aux = 0;
        } else if (lod === 0) {
          for (let i = 0; i < n; i++) {
            g.x1 = R();
            const j = R() * 0.006;
            if (hz)
              g.bx(a, lerp(y0, y1, i / n) + 0.004, z - 0.04, b, lerp(y0, y1, (i + 1) / n) - 0.004, z + j, {
                skip: pushed ? '' : 'z',
              });
            else
              g.bx(lerp(a, b, i / n) + 0.003, y0, z - 0.04, lerp(a, b, (i + 1) / n) - 0.003, y1, z + j, {
                skip: pushed ? '' : 'z',
              });
          }
          g.use('dark', [0.02, 0.02, 0.02]);
          q4(g, a, y0, b, y1, z - 0.03);
          g.use(dmat, dcol, 0.55);
          if (!hz && p.brace !== false) {
            for (const y of [y0 + 0.3, y1 - 0.4]) g.bx(a + 0.05, y, z, b - 0.05, y + 0.12, z + 0.025, { skip: 'z' });
            const [u, v] = l === 0 ? [a + 0.12, b - 0.12] : [b - 0.12, a + 0.12];
            g.beam([u, y0 + 0.42, z + 0.012], [v, y1 - 0.4, z + 0.012], 0.11, 0.024, [0, 0, 1], { skip: 'z' });
          }
        } else {
          g.bx(a, y0, z - 0.04, b, y1, z, { skip: pushed ? '' : 'z' });
        }
      } else {
        if (C.rough) g.aux = 0.2 * Math.min(1, C.rough);
        g.bx(a, y0, z - 0.04, b, y1, z, { skip: pushed ? '' : 'z', grain: 1 });
        if (lod === 1 && style === 'glazed')
          glazing(g, a + gs, y0 + gy, b - gs, y1 - 0.12, z + 0.006, {
            cols: 2,
            rows: gr,
            sash: dcol,
            seed: dseed,
            depth: 3,
            sill: gy,
            drawn: true,
            recess: 0.02,
            ...gx,
          });
        if (lod === 0) {
          const s = gs,
            e = z + 0.018,
            B = (c, d, f, h) => g.bx(c, d, z, f, h, e, { skip: 'z' });
          B(a, y0, a + s, y1);
          B(b - s, y0, b, y1);
          B(a + s, y0, b - s, y0 + 0.22);
          B(a + s, y1 - s, b - s, y1);
          if (!p.full) B(a + s, y0 + 0.95, b - s, y0 + 1.1);
          if (style === 'glazed') {
            const keep = g.state();
            glazing(g, a + s, y0 + gy, b - s, y1 - s, z + 0.004, {
              cols: 2,
              rows: gr,
              sash: dcol,
              seed: dseed,
              depth: 3,
              sill: gy,
              drawn: true,
              recess: 0.02,
              ...gx,
            });
            g.restore(keep);
          } else {
            B(a + s, y0 + 0.55, b - s, y0 + 0.65);
            const mx = (a + b) / 2;
            B(mx - 0.04, y0 + 1.1, mx + 0.04, y1 - s);
          }
        }
        g.aux = 0;
      }
      if (lod === 0) {
        g.use('iron', PAL.iron, 0.5);
        const hx = l === 0 ? b - 0.1 : a + 0.1;
        if (style === 'plank' || style === 'hplank') {
          const sx = l === 0 ? a : b,
            sg = l === 0 ? 1 : -1,
            e = C.rough ? 0.006 : 0;
          for (const y of [y0 + 0.36, y1 - 0.34])
            g.bx(sx, y - 0.02, z + 0.025 + e, sx + sg * Math.min(0.5, lw * 0.5), y + 0.02, z + 0.035 + e, {
              skip: 'z',
            });
        }
        if (l === 0) {
          g.bx(hx - 0.02, y0 + 0.95, z, hx + 0.02, y0 + 1.12, z + 0.05, { skip: 'z' });
          g.bx(hx - 0.12, y0 + 1.03, z + 0.05, hx + 0.02, y0 + 1.05, z + 0.07);
        }
      }
      if (pushed) {
        g.pop();
        g.mode = MODE.TRIM;
      }
    }
    if (lod < 2) {
      g.use('wood', PAL.greyWood, 0.8);
      g.bx(x0 - 0.02, y0 - 0.05, -rec, x1 + 0.02, y0 + 0.01, C.tz + 0.03, { skip: 'z' });
    }
    g.anchor(gate ? 'gate' : 'door', [p.x, y0, 0], [0, 0, 1], { w: p.w });
  } else if (p.kind === 'open') {
    useT();
    if (cw > 0 && p.casing !== 0) casing(false);
    if (lod >= 2) {
      g.use('dark', [0.02, 0.02, 0.02]);
      q4(g, x0, y0, x1, y1, 0.02);
    } else interior(g, x0, y0, x1, y1, p.depth || 3, p);
    g.anchor('gate', [p.x, y0, 0], [0, 0, 1], { w: p.w });
  } else if (p.kind === 'vent') {
    useT();
    reveal(0.05);
    g.use('dark', [0.02, 0.02, 0.02]);
    q4(g, x0, y0, x1, y1, lod >= 2 ? 0.02 : -0.05);
    useT();
    if (lod === 0)
      for (let y = y0 + 0.03; y < y1 - 0.03; y += 0.07) g.bx(x0, y, -0.04, x1, y + 0.035, -0.01, { skip: 'z' });
    if (cw > 0) {
      const c = Math.min(cw, 0.07);
      box(x0 - c, y0 - c, x0, y1 + c, 0, C.tz);
      box(x1, y0 - c, x1 + c, y1 + c, 0, C.tz);
      box(x0, y1, x1, y1 + c, 0, C.tz);
      box(x0, y0 - c, x1, y0, 0, C.tz);
    }
  }
  g.restore(st);
}

function interior0(g, x0, y0, x1, y1, depth = 3, o = {}) {
  const st = g.state();
  g.panel = 0;
  g.mode = 0;
  const ex = o.widen ?? 0.6,
    up = o.up ?? 0.4,
    a = x0 - ex,
    b = x1 + ex,
    t = y1 + up,
    z = -0.03;
  g.use('wood', [0.12, 0.09, 0.065], 0.9);
  g.age = 0.3;
  const F = (P, n, ao) => {
    const base = g.nv;
    const e = cross(sub(P[1], P[0]), sub(P[2], P[0]));
    P.forEach((p, i) => {
      g.ao = ao[i];
      g.vert(p[0], p[1], p[2], n[0], n[1], n[2], p[0] + p[2], p[1] + (n[1] ? p[2] : 0));
    });
    dot(e, n) >= 0 ? g.quadI(base, base + 1, base + 2, base + 3) : g.quadI(base, base + 3, base + 2, base + 1);
  };
  const A = [0.5, 0.5, 0.12, 0.12];
  F(
    [
      [a, y0, z],
      [b, y0, z],
      [b, y0, -depth],
      [a, y0, -depth],
    ],
    [0, 1, 0],
    A,
  );
  F(
    [
      [a, t, z],
      [b, t, z],
      [b, t, -depth],
      [a, t, -depth],
    ],
    [0, -1, 0],
    [0.25, 0.25, 0.08, 0.08],
  );
  F(
    [
      [a, y0, z],
      [a, t, z],
      [a, t, -depth],
      [a, y0, -depth],
    ],
    [1, 0, 0],
    [0.35, 0.3, 0.1, 0.1],
  );
  F(
    [
      [b, y0, z],
      [b, t, z],
      [b, t, -depth],
      [b, y0, -depth],
    ],
    [-1, 0, 0],
    [0.35, 0.3, 0.1, 0.1],
  );
  F(
    [
      [a, y0, -depth],
      [b, y0, -depth],
      [b, t, -depth],
      [a, t, -depth],
    ],
    [0, 0, 1],
    [0.14, 0.14, 0.1, 0.1],
  );
  F(
    [
      [a, y0, z],
      [x0, y0, z],
      [x0, t, z],
      [a, t, z],
    ],
    [0, 0, -1],
    [0.2, 0.2, 0.2, 0.2],
  );
  F(
    [
      [x1, y0, z],
      [b, y0, z],
      [b, t, z],
      [x1, t, z],
    ],
    [0, 0, -1],
    [0.2, 0.2, 0.2, 0.2],
  );
  F(
    [
      [x0, y1, z],
      [x1, y1, z],
      [x1, t, z],
      [x0, t, z],
    ],
    [0, 0, -1],
    [0.2, 0.2, 0.2, 0.2],
  );
  g.restore(st);
}

function glazing0(g, x0, y0, x1, y1, z = 0, o = {}) {
  const st = g.state();
  const w = x1 - x0,
    h = y1 - y0;
  const id = g.addPanel({
    kind: PANEL.WINDOW,
    x0,
    y0,
    z0: z,
    w,
    h,
    prof: [o.cols || 2, o.rows || 2, o.depth || 3.5, o.sill ?? 0.9],
    seed: o.seed ?? 0.5,
    col: toCol(o.sash || PAL.white),
    misc: [o.room || 0, o.recess ?? 0.07, o.curtain ?? -1, o.light ?? 1],
    win: o,
    drawn: !!o.drawn,
  });
  g.use('glass', [0.5, 0.5, 0.5], 0.05);
  g.panel = id;
  g.x1 = o.seed ?? 0.5;
  g.mode = o.drawn ? MODE.DRAWN : MODE.GEO;
  g.ext = 0;
  g.aux = 0;
  const b = g.vert(x0, y0, z, 0, 0, 1, 0, 0);
  g.vert(x1, y0, z, 0, 0, 1, w, 0);
  g.vert(x1, y1, z, 0, 0, 1, w, h);
  g.vert(x0, y1, z, 0, 0, 1, 0, h);
  g.quadI(b, b + 1, b + 2, b + 3);
  g.restore(st);
  return id;
}

export function tileProfile(f, waves = 1) {
  const t = (f * waves) % 1;
  return t < 0.62
    ? 0.18 * (1 - Math.sin((t / 0.62) * Math.PI)) + 0.0
    : 0.18 + 0.82 * Math.sin(((t - 0.62) / 0.38) * Math.PI);
}

export function panProfile(f, waves = 1) {
  let d = f * waves - 0.78;
  d -= Math.round(d);
  const a = Math.min(1, Math.abs(d) / (d < 0 ? 0.34 : 0.24)),
    r = 1 - a * a;
  return 0.75 * r * r + 0.25 * (0.5 + 0.5 * Math.cos(d * Math.PI * 2));
}

export const panButt = (p) => 0.032 * (1 - p);

function slope0(g, o) {
  const st = g.state(),
    R = makeRng(o.seed ?? 3),
    lod = g.lod;
  const kind = o.kind || 'tile',
    w = o.w,
    h = o.h,
    age = o.age ?? g.age;
  const isTile = kind === 'tile' || kind === 'tileprofile';
  const pk = isTile ? PANEL.TILE : kind === 'seam' ? PANEL.SEAM : kind === 'corr' ? PANEL.CORR : PANEL.FELT;
  const waves = o.waves || 2,
    vil = !!o.village && kind === 'tile';
  let pw =
    o.pitch ||
    (isTile ? (waves === 2 ? (vil ? 0.27 : 0.25) : 0.21) : kind === 'seam' ? 0.55 : kind === 'corr' ? 0.076 : 0.6);
  let ch = o.course || (isTile ? (vil ? 0.34 : 0.32) : kind === 'felt' ? 0.9 : h);
  const nx = Math.max(1, Math.round(w / pw));
  pw = w / nx;
  const ny = Math.max(1, Math.round(h / ch));
  ch = h / ny;
  const dep = vil
    ? waves === 2
      ? 0.028
      : 0.04
    : isTile
      ? 0.04
      : kind === 'seam'
        ? 0.028
        : kind === 'corr'
          ? 0.018
          : 0.02;
  const col = toCol(o.col || (isTile ? PAL.clay : kind === 'felt' ? PAL.felt : PAL.zinc));
  const mat = isTile ? (kind === 'tile' ? 'tile' : 'metal') : kind === 'felt' ? 'felt' : 'metal';
  const metal = o.metal ?? (kind === 'tileprofile' ? 0 : o.col ? 0 : 1);
  const seed = R();
  const id = g.addPanel({
    kind: pk,
    w,
    h,
    prof: [pw, ch, dep, isTile ? waves : o.battens ? 1 : 0],
    seed,
    col,
    age,
    marks: o.marks || [],
    roof: true,
    roofKind: kind,
    mat,
    metal,
    clip: o.clip,
    sagAmt: o.sag || 0,
    misc: [o.lichen ?? -1, o.moss ?? -1, vil ? 1 : 0, o.vary ?? 1],
  });
  const sagA = o.sag || 0,
    ph = R() * 10;
  const sag = (x, y) =>
    sagA
      ? -sagA * Math.sin(Math.PI * clamp(x / w)) * (0.45 + (0.55 * y) / h) -
        sagA * 0.25 * (noise2(x * 0.7 + ph, y * 0.7) - 0.5)
      : 0;
  const outline = o.clip || [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  g.panel = id;
  g.age = age;
  g.use(mat, col, isTile && kind === 'tile' ? 0.8 : kind === 'felt' ? 0.9 : 0.45, mat === 'metal' ? metal : 0);
  g.x1 = seed;
  g.ext = 0;
  g.aux = 0;
  const inside = (x, y) => {
    if (!o.clip) return true;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i],
        b = outline[(i + 1) % outline.length];
      if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false;
    }
    return true;
  };
  const clipPoly = (P) => {
    if (!o.clip) return P;
    let out = P;
    for (let i = 0; i < outline.length && out.length; i++) {
      const a = outline[i],
        b = outline[(i + 1) % outline.length];
      const sd = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      const res = [];
      for (let k = 0; k < out.length; k++) {
        const p = out[k],
          q = out[(k + 1) % out.length],
          dp = sd(p),
          dq = sd(q);
        if (dp >= 0) res.push(p);
        if (dp >= 0 !== dq >= 0) {
          const f = dp / (dp - dq);
          res.push([lerp(p[0], q[0], f), lerp(p[1], q[1], f)]);
        }
      }
      out = res;
    }
    return out;
  };
  const sheet = (z, mode, segs = 1) => {
    g.mode = mode;
    const n = sagA && lod < 2 ? Math.max(segs, Math.ceil(w / 1.5)) : segs;
    for (let i = 0; i < n; i++) {
      const P = clipPoly([
        [(w * i) / n, 0],
        [(w * (i + 1)) / n, 0],
        [(w * (i + 1)) / n, h],
        [(w * i) / n, h],
      ]);
      if (P.length < 3) continue;
      const b = g.nv;
      for (const p of P) g.vert(p[0], p[1], z + sag(p[0], p[1]), 0, 0, 1, p[0], p[1]);
      for (let k = 1; k < P.length - 1; k++) g.tri(b, b + k, b + k + 1);
    }
    g.mode = MODE.GEO;
  };
  const covering0 = () => {
    if (lod >= 2) sheet(dep * 0.5, MODE.DRAWN);
    else if (isTile) {
      const lift = 0.03;
      if (lod === 0 && vil && !o.clip) {
        const per = waves === 2 ? [0.0, 0.4, 0.62, 0.78, 0.91] : [0.0, 0.24, 0.46, 0.6, 0.7, 0.78, 0.9];
        const fs = [];
        for (let k = 0; k < waves; k++) for (const f of per) fs.push((k + f) / waves);
        const K = fs.length,
          n = nx * K,
          lf = 0.028,
          sid = (seed * 1e6) | 0;
        const P1 = fs.map((f) => panProfile(f, waves)),
          prof = P1.map((v) => v * dep),
          butt = P1.map(panButt);
        const e = 0.02 / waves;
        const nrm = fs.map((f) => ((-(panProfile(f + e, waves) - panProfile(f - e, waves)) / (2 * e)) * dep) / pw);
        const sagX = new Float32Array(n + 1);
        for (let q = 0; q <= n; q++) sagX[q] = (Math.floor(q / K) + fs[q % K]) * pw;
        const amp = 0.4 + age;
        const keepB = fs.map((f, k) => {
          const i = k % per.length;
          return waves === 2 ? i !== 4 : i !== 1 && i !== 4 && i !== 6;
        });
        for (let j = 0; j < ny; j++) {
          const y0 = j * ch,
            y1 = y0 + ch,
            ov = j === 0 ? 0.05 : 0;
          let b = g.nv;
          const yb = new Float32Array(n + 1),
            zb = new Float32Array(n + 1);
          for (let q = 0; q <= n; q++) {
            const i = Math.floor(q / K),
              k = q % K,
              x = sagX[q];
            const r = hash1(i * 131 + j * 7919, sid),
              r2 = hash1(i * 17 + j * 331, sid + 5),
              jz = (r - 0.5) * 0.012 * amp,
              jy = (r2 - 0.5) * 0.02 * amp;
            const s0 = sag(x, y0),
              s1 = sag(x, y1),
              y = y0 - ov - butt[k] + jy;
            yb[q] = y;
            zb[q] = prof[k] + lf + jz + s0;
            g.ao = 0.85 + 0.15 * P1[k];
            g.vert(x, y, zb[q], nrm[k], lf / ch, 1, x, y0);
            g.ao = 0.55 + 0.1 * P1[k];
            g.vert(x, y1 + 0.012, prof[k] + s1, nrm[k], lf / ch, 1, x, y1 - 0.001);
          }
          for (let q = 0; q < n; q++) g.quadI(b + q * 2, b + q * 2 + 2, b + q * 2 + 3, b + q * 2 + 1);
          b = g.nv;
          g.ao = 0.85;
          g.aux = 1;
          let cnt = 0;
          for (let q = 0; q <= n; q++) {
            if (j > 0 && !keepB[q % K]) continue;
            const x = sagX[q],
              lo = j === 0 ? zb[q] - 0.018 : zb[q] - lf - 0.016;
            g.vert(x, yb[q], zb[q], 0, -1, 0.35, x, y0 + 0.01);
            g.vert(x, yb[q] + 0.006, lo, 0, -1, 0.35, x, y0 + 0.03);
            cnt++;
          }
          for (let q = 0; q < cnt - 1; q++) g.quadI(b + q * 2, b + q * 2 + 1, b + q * 2 + 3, b + q * 2 + 2);
          if (j === 0) {
            b = g.nv;
            g.ao = 0.5;
            for (let q = 0; q <= n; q++) {
              const x = sagX[q];
              g.vert(x, yb[q] + 0.006, zb[q] - 0.018, 0, 0, -1, x, 0.01);
              g.vert(x, 0.03, zb[q] - 0.03, 0, 0, -1, x, 0.05);
            }
            for (let q = 0; q < n; q++) g.quadI(b + q * 2, b + q * 2 + 1, b + q * 2 + 3, b + q * 2 + 2);
          }
          g.aux = 0;
          g.ao = 1;
        }
      } else if (lod === 0 && o.detail === 'course' && !o.clip) {
        const fs = waves === 2 ? [0, 0.155, 0.31, 0.405, 0.5, 0.655, 0.81, 0.905] : [0, 0.31, 0.62, 0.81];
        const K = fs.length,
          n = nx * K;
        const prof = fs.map((f) => tileProfile(f, waves) * dep);
        const nrm = fs.map((f, i) => {
          const a = (i + K - 1) % K,
            b = (i + 1) % K;
          const fa = fs[a] - (i === 0 ? 1 : 0),
            fb = fs[b] + (i === K - 1 ? 1 : 0);
          return -(prof[b] - prof[a]) / ((fb - fa) * pw);
        });
        for (let j = 0; j < ny; j++) {
          const y0 = j * ch - (j === 0 ? 0.04 : 0),
            y1 = (j + 1) * ch;
          let b = g.nv;
          for (let q = 0; q <= n; q++) {
            const i = Math.floor(q / K),
              k = q % K,
              x = (i + fs[k]) * pw;
            const r = hash1(i * 131 + j * 7919, (seed * 1e6) | 0),
              jz = (r - 0.5) * 0.006 * (0.5 + age),
              jy = (r - 0.5) * 0.01 * age;
            const s0 = sag(x, y0),
              s1 = sag(x, y1);
            g.ao = 1;
            g.vert(x, y0 + jy, prof[k] + lift + jz + s0, nrm[k], 0.14, 1, x, y0 + 0.002);
            g.ao = 0.6;
            g.vert(x, y1 + 0.01, prof[k] + s1, nrm[k], 0.14, 1, x, y1 - 0.002);
          }
          for (let q = 0; q < n; q++) g.quadI(b + q * 2, b + q * 2 + 2, b + q * 2 + 3, b + q * 2 + 1);
          b = g.nv;
          g.ao = 0.8;
          g.aux = 1;
          const step = j === 0 ? 1 : 2;
          let cnt = 0;
          for (let q = 0; q <= n; q += step) {
            const i = Math.floor(q / K),
              k = q % K,
              x = (i + fs[k]) * pw;
            const r = hash1(i * 131 + j * 7919, (seed * 1e6) | 0),
              jz = (r - 0.5) * 0.006 * (0.5 + age),
              jy = (r - 0.5) * 0.01 * age,
              s0 = sag(x, y0);
            g.vert(x, y0 + jy, prof[k] + lift + jz + s0, 0, -1, 0.2, x, y0 + 0.002);
            g.vert(x, y0 + jy + 0.004, (j === 0 ? -0.005 : -0.008) + s0, 0, -1, 0.2, x, y0 + 0.03);
            cnt++;
          }
          for (let q = 0; q < cnt - 1; q++) g.quadI(b + q * 2, b + q * 2 + 1, b + q * 2 + 3, b + q * 2 + 2);
          g.aux = 0;
          g.ao = 1;
        }
      } else if (lod === 0) {
        const K = waves === 2 ? 8 : 5;
        const fs = waves === 2 ? [0, 0.15, 0.31, 0.405, 0.5, 0.65, 0.81, 0.905, 1] : [0, 0.3, 0.62, 0.81, 0.93, 1];
        const prof = fs.map((f) => tileProfile(Math.min(f, 0.9999), waves) * dep);
        const nrm = fs.map((f, i) => {
          const a = Math.max(0, i - 1),
            b = Math.min(fs.length - 1, i + 1);
          return -(prof[b] - prof[a]) / ((fs[b] - fs[a]) * pw);
        });
        if (o.clip) sheet(0.0, MODE.DRAWN);
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            const x0 = i * pw,
              y0 = j * ch - (j === 0 ? 0.04 : 0),
              y1 = (j + 1) * ch;
            if (
              o.clip &&
              !(
                inside(x0, y0 + 0.05) &&
                inside(x0 + pw, y0 + 0.05) &&
                inside(x0, y1 - 0.01) &&
                inside(x0 + pw, y1 - 0.01)
              )
            )
              continue;
            const r = hash1(i * 131 + j * 7919, (seed * 1e6) | 0),
              r2 = hash1(i * 17 + j * 331, 5);
            const jz = (r - 0.5) * 0.008,
              jy = (r2 - 0.5) * 0.012 * (0.5 + age),
              sk = (r2 - 0.5) * 0.01;
            const s0 = sag(x0 + pw / 2, y0),
              s1 = sag(x0 + pw / 2, y1);
            g.x1 = r;
            let b = g.nv;
            for (let k = 0; k < fs.length; k++) {
              const x = x0 + fs[k] * pw,
                n = norm([nrm[k], lift / ch + 0.05, 1]);
              g.ao = 1;
              g.vert(x + sk, y0 + jy, prof[k] + lift + jz + s0, n[0], n[1], n[2], x, y0);
              g.ao = 0.55;
              g.vert(x, y1 + 0.01, prof[k] + s1, n[0], n[1], n[2], x, y1);
            }
            for (let k = 0; k < fs.length - 1; k++) g.quadI(b + k * 2, b + k * 2 + 2, b + k * 2 + 3, b + k * 2 + 1);
            b = g.nv;
            g.ao = 0.8;
            g.aux = 1;
            for (let k = 0; k < fs.length; k++) {
              const x = x0 + fs[k] * pw + sk;
              g.vert(x, y0 + jy, prof[k] + lift + jz + s0, 0, -1, 0.2, x, y0);
              g.vert(x, y0 + jy + 0.004, s0 - 0.005, 0, -1, 0.2, x, y0 - 0.03);
            }
            for (let k = 0; k < fs.length - 1; k++) g.quadI(b + k * 2, b + k * 2 + 1, b + k * 2 + 3, b + k * 2 + 2);
            g.aux = 0;
            g.ao = 1;
          }
        void K;
      } else if (vil) {
        sheet(dep * 0.5, MODE.DRAWN);
      } else {
        const n = sagA ? Math.max(1, Math.ceil(w / 2)) : 1;
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < n; i++) {
            const y0 = j * ch,
              y1 = y0 + ch,
              P = clipPoly([
                [(w * i) / n, y0],
                [(w * (i + 1)) / n, y0],
                [(w * (i + 1)) / n, y1],
                [(w * i) / n, y1],
              ]);
            if (P.length < 3) continue;
            g.mode = MODE.DRAWN;
            g.aux = 0.5;
            const b = g.nv;
            for (const p of P) {
              const f = (p[1] - y0) / ch;
              g.vert(p[0], p[1], 0.015 + lift * (1 - f) + sag(p[0], p[1]), 0, 0.1, 1, p[0], p[1]);
            }
            for (let k = 1; k < P.length - 1; k++) g.tri(b, b + k, b + k + 1);
            g.mode = MODE.GEO;
            g.aux = 1;
            g.ao = 0.8;
            const xa = P[0][0],
              xb = P[1][0];
            face(
              g,
              [
                [xa, y0, sag(xa, y0)],
                [xb, y0, sag(xb, y0)],
                [xb, y0, 0.015 + lift + sag(xb, y0)],
                [xa, y0, 0.015 + lift + sag(xa, y0)],
              ],
              [0, -1, 0],
              [
                [xa, y0],
                [xb, y0],
                [xb, y0 + 0.03],
                [xa, y0 + 0.03],
              ],
            );
            g.aux = 0;
            g.ao = 1;
          }
      }
    } else if (kind === 'seam' || (kind === 'felt' && o.battens)) {
      sheet(0.005, lod === 0 ? MODE.GEO : MODE.DRAWN);
      if (lod === 0)
        for (let i = 1; i < nx; i++) {
          const x = i * pw;
          let ya = 0,
            yb = h;
          if (o.clip) {
            const P = clipPoly([
              [x - 0.01, 0],
              [x + 0.01, 0],
              [x + 0.01, h],
              [x - 0.01, h],
            ]);
            if (P.length < 3) continue;
            ya = Math.min(...P.map((p) => p[1]));
            yb = Math.max(...P.map((p) => p[1]));
          }
          const hw = kind === 'felt' ? 0.025 : 0.008,
            n = sagA ? 3 : 1;
          g.x1 = R();
          g.aux = 1;
          for (let k = 0; k < n; k++) {
            const a = lerp(ya, yb, k / n),
              b = lerp(ya, yb, (k + 1) / n),
              za = sag(x, a),
              zb = sag(x, b);
            face(
              g,
              [
                [x - hw, a, za + dep],
                [x + hw, a, za + dep],
                [x + hw, b, zb + dep],
                [x - hw, b, zb + dep],
              ],
              [0, 0, 1],
              [
                [x, a],
                [x + 0.02, a],
                [x + 0.02, b],
                [x, b],
              ],
            );
            face(
              g,
              [
                [x - hw, a, za],
                [x - hw, a, za + dep],
                [x - hw, b, zb + dep],
                [x - hw, b, zb],
              ],
              [-1, 0, 0],
              [
                [x, a],
                [x, a],
                [x, b],
                [x, b],
              ],
            );
            face(
              g,
              [
                [x + hw, a, za],
                [x + hw, a, za + dep],
                [x + hw, b, zb + dep],
                [x + hw, b, zb],
              ],
              [1, 0, 0],
              [
                [x, a],
                [x, a],
                [x, b],
                [x, b],
              ],
            );
          }
          g.aux = 0;
        }
    } else sheet(dep * 0.5, MODE.DRAWN);
    if (lod === 0 && isTile && !o.clip) {
      g.ao = 0.6;
      sheet(-0.012, MODE.DRAWN, sagA ? 6 : 1);
      g.ao = 1;
    }
  };
  if (xHas('covering')) {
    xStage(
      'covering',
      g,
      {
        o,
        id,
        P: g.panels[id - 1],
        kind,
        pk,
        w,
        h,
        age,
        isTile,
        waves,
        vil,
        pw,
        ch,
        nx,
        ny,
        dep,
        col,
        mat,
        metal,
        seed,
        lod,
        sag,
        outline,
        inside,
        clipPoly,
        sheet,
        face,
      },
      covering0,
    );
    g.ext = 0;
    g.aux = 0;
    g.ao = 1;
    g.mode = 0;
  } else covering0();
  const th = o.thick ?? 0.08;
  if (th > 0) {
    g.panel = 0;
    g.mode = 0;
    g.aux = 0;
    const un = o.under || {};
    g.use(un.mat || 'wood', un.col || [0.16, 0.12, 0.09], 0.85);
    g.ao = 0.6;
    const b = g.nv;
    for (const p of outline) g.vert(p[0], p[1], -th + sag(p[0], p[1]), 0, 0, -1, p[0], p[1]);
    for (let k = 1; k < outline.length - 1; k++) g.tri(b, b + k + 1, b + k);
    g.ao = 0.9;
    if (o.edge !== false)
      for (let i = 0; i < outline.length; i++) {
        const a = outline[i],
          c = outline[(i + 1) % outline.length],
          e = norm([c[1] - a[1], -(c[0] - a[0]), 0]);
        const keep = g.state();
        if (o.edge) g.use(o.edge.mat || 'trim', o.edge.col || PAL.white, 0.6);
        face(
          g,
          [
            [a[0], a[1], -th],
            [c[0], c[1], -th],
            [c[0], c[1], 0.01],
            [a[0], a[1], 0.01],
          ],
          e,
        );
        g.restore(keep);
      }
  }
  g.restore(st);
  return { id, sag, dep, w, h };
}

export function slopeFrame(a, b, upDir) {
  const X = norm(sub(b, a));
  const Y = norm(mad(upDir, X, -dot(upDir, X)));
  const Z = cross(X, Y);
  return frame(a, X, Y, Z);
}

function gableRoof0(g, x0, z0, x1, z1, y, o = {}) {
  const st = g.state(),
    R = makeRng(o.seed ?? 7),
    lod = g.lod;
  const half = (z1 - z0) / 2,
    zc = (z0 + z1) / 2;
  const rise = o.rise ?? half * Math.tan(((o.pitch ?? 35) * Math.PI) / 180),
    k = rise / half;
  const over = o.over ?? 0.35,
    og = o.overG ?? 0.3,
    th = o.thick ?? 0.1;
  const lift = th / Math.cos(Math.atan(k));
  const xa = x0 - (o.ext0 ?? og),
    xb = x1 + (o.ext1 ?? og),
    W = xb - xa;
  const run = half + over,
    L = run * Math.hypot(1, k);
  const yE = y - over * k + lift,
    yR = y + rise + lift;
  const slopes = [];
  for (const s of [1, -1]) {
    if (o.skip && o.skip[s > 0 ? 0 : 1]) continue;
    const a = s > 0 ? [xa, yE, zc + run] : [xb, yE, zc - run],
      b = s > 0 ? [xb, yE, zc + run] : [xa, yE, zc - run];
    const m = slopeFrame(a, b, [0, k, -s]);
    const marks = (o.marks || [])
      .filter((q) => (q.z - zc) * s > -0.3)
      .map((q) => ({ ...q, x: s > 0 ? q.x - xa : xb - q.x, y: (run - Math.abs(q.z - zc)) * Math.hypot(1, k) }));
    g.push(m);
    const r = slope(g, {
      ...o,
      w: W,
      h: L,
      seed: (o.seed ?? 7) + (s > 0 ? 1 : 2),
      thick: th,
      marks,
      clip: undefined,
      edge: o.edge ?? false,
    });
    slopes.push({ m, w: W, h: L, side: s, ...r });
    const eave0 = () => {
      const bg = o.barge === null ? null : { mat: 'trim', col: PAL.white, w: 0.2, ...(o.barge || {}) };
      if (bg && o.village) {
        g.use(bg.mat, bg.col, 0.55);
        g.age = bg.age ?? o.age ?? g.age;
        g.x1 = R();
        const ends = s > 0 ? [o.noBarge0, o.noBarge1] : [o.noBarge1, o.noBarge0];
        const board = (xa2, xb2, y0, z0b, z1b, cap) => {
          const yA = (z) => y0 + z * k,
            yB = (z) => L + z * k,
            zm = (z0b + z1b) / 2;
          const P = (x) => [
            [x, yA(z0b), z0b],
            [x, yB(z0b), z0b],
            [x, yB(z1b), z1b],
            [x, yA(z1b), z1b],
          ];
          const A = P(xa2),
            B = P(xb2),
            uv = (Q) => Q.map((p) => [p[1], p[2] - zm]);
          g.ext = (z1b - z0b) / 2;
          face(g, A, [-1, 0, 0], uv(A));
          face(g, B, [1, 0, 0], uv(B));
          g.ext = (xb2 - xa2) / 2;
          const uv2 = (Q) => Q.map((p) => [p[1], p[0] - (xa2 + xb2) / 2]);
          let Q = [A[0], B[0], B[1], A[1]];
          face(g, Q, [0, 0, -1], uv2(Q));
          Q = [A[3], B[3], B[2], A[2]];
          face(g, Q, [0, 0, 1], uv2(Q));
          Q = [A[0], B[0], B[3], A[3]];
          face(g, Q, norm([0, -1, k]), uv(Q));
          if (cap) {
            Q = [A[1], B[1], B[2], A[2]];
            face(g, Q, norm([0, 1, -k]), uv(Q));
          }
          g.ext = 0;
        };
        for (const e of [0, 1]) {
          if (ends[e]) continue;
          const x = e ? W : 0,
            sg = e ? 1 : -1,
            top = r.dep + 0.025,
            lo2 = (a, b) => [Math.min(a, b), Math.max(a, b)];
          const [p, q] = lo2(x, x + sg * 0.03);
          board(p, q, -0.04, top - bg.w, top);
          if (bg.double && lod < 2) {
            const [p2, q2] = lo2(x + sg * 0.03, x + sg * 0.055);
            board(p2, q2, -0.04, top - bg.w * 0.5, top + 0.012);
          }
          if (lod === 0 && (o.kind || 'tile') !== 'tile') {
            const [p2, q2] = lo2(x - sg * 0.1, x + sg * 0.04);
            board(p2, q2, -0.04, top, top + 0.02);
          }
        }
      } else if (bg) {
        g.use(bg.mat, bg.col, 0.55);
        g.age = bg.age ?? o.age ?? g.age;
        g.x1 = R();
        const ends = s > 0 ? [o.noBarge0, o.noBarge1] : [o.noBarge1, o.noBarge0];
        for (const e of [0, 1]) {
          if (ends[e]) continue;
          const x = e ? W : 0,
            sg = e ? 1 : -1,
            top = r.dep + 0.03;
          g.bx(x, -0.03, top - bg.w, x + sg * 0.03, L + 0.02, top, { grain: 1 });
          if (bg.double && lod < 2)
            g.bx(x + sg * 0.03, -0.03, top - bg.w * 0.55, x + sg * 0.055, L + 0.02, top + 0.01, { grain: 1 });
          if (lod === 0 && (o.kind || 'tile') !== 'tile')
            g.bx(x - sg * 0.1, -0.03, top, x + sg * 0.04, L, top + 0.02, { grain: 1 });
        }
      }
      const fa = o.fascia === undefined ? bg : o.fascia;
      if (fa) {
        g.use(fa.mat || 'trim', fa.col || PAL.white, 0.55);
        g.x1 = R();
        g.bx(0, -0.025, -th - 0.06, W, 0.005, 0.0, { grain: 0 });
      } else {
        g.use('wood', [0.14, 0.11, 0.08]);
        g.bx(0, -0.01, -th, W, 0.01, 0, { grain: 0 });
      }
      if (lod === 0 && o.rafters !== false && over > 0.15) {
        g.use(o.rafterMat || 'wood', o.rafterCol || [0.16, 0.12, 0.09], 0.8);
        g.ao = 0.7;
        const n = Math.max(2, Math.round((x1 - x0) / 0.9)),
          ol = over * Math.hypot(1, k);
        for (let i = 0; i <= n; i++) {
          const x = x0 - xa + 0.1 + ((x1 - x0 - 0.2) * i) / n;
          g.bx(x - 0.025, 0.03, -th - 0.12, x + 0.025, ol + 0.05, -th, { grain: 1, skip: 'ZY' });
        }
        g.ao = 1;
      }
    };
    if (xHas('eave')) {
      xStage(
        'eave',
        g,
        {
          o,
          r,
          m,
          s,
          W,
          L,
          k,
          th,
          over,
          og,
          x0,
          x1,
          xa,
          xb,
          lod,
          R,
          face,
          ends: s > 0 ? [o.noBarge0, o.noBarge1] : [o.noBarge1, o.noBarge0],
        },
        eave0,
      );
      g.ext = 0;
      g.ao = 1;
      g.panel = 0;
    } else eave0();
    g.pop();
    const gutter0 = () => {
      if (o.gutter && lod < 2) {
        g.use('metal', o.gutter === true ? PAL.zinc : o.gutter, 0.4, o.gutter === true ? 1 : 0);
        const gz = zc + s * (run + 0.07);
        if (o.village) {
          const gy = yE - 0.07,
            gzz = zc + s * (run + 0.06),
            rr = 0.06,
            seg = lod ? 3 : 6;
          const ga = xa + (o.noBarge0 ? o.ext0 + 0.3 : 0.02),
            gb = xb - (o.noBarge1 ? o.ext1 + 0.3 : 0.02);
          for (let i = 0; i < seg; i++) {
            const a0 = (Math.PI * i) / seg,
              a1 = (Math.PI * (i + 1)) / seg,
              am = (a0 + a1) / 2;
            const P = (a) => [gy - Math.sin(a) * rr, gzz + Math.cos(a) * rr];
            const [y0, z0g] = P(a0),
              [y1, z1g] = P(a1),
              Q = [
                [ga, y0, z0g],
                [gb, y0 - 0.02, z0g],
                [gb, y1 - 0.02, z1g],
                [ga, y1, z1g],
              ];
            face(g, Q, [0, -Math.sin(am), Math.cos(am)]);
            if (lod === 0) face(g, Q, [0, Math.sin(am), -Math.cos(am)]);
          }
          if (o.downpipe !== false) {
            const px = (o.downpipe ?? 1) > 0 ? x1 - 0.22 : x0 + 0.22,
              wz = zc + s * (half + 0.1),
              pr = 0.04,
              seg2 = lod ? 4 : 8;
            const pts = [
              [px, gy - 0.05, gzz],
              [px, gy - 0.15, gzz],
              [px, gy - 0.15 - (run + 0.06 - half - 0.1) * 0.9, wz],
              [px, (o.foot ?? 0) + 0.25, wz],
              [px, (o.foot ?? 0) + 0.12, wz + s * 0.12],
            ];
            g.tube(pts, pr, { seg: seg2, caps: false });
          }
        } else g.beam([xa, yE - 0.06, gz], [xb, yE - 0.08, gz], 0.1, 0.12, [0, 0, 1]);
      }
    };
    if (o.gutter && xHas('gutter'))
      xStage('gutter', g, { o, s, zc, run, half, yE, xa, xb, x0, x1, lod, face }, gutter0);
    else gutter0();
  }
  const ridge0 = () => {
    const kind = o.kind || 'tile';
    if (o.ridge !== false) {
      const rc = o.ridgeCol || o.col || (kind === 'tile' ? PAL.clay : kind === 'felt' ? PAL.felt : PAL.zinc);
      g.age = o.age ?? g.age;
      g.panel = 0;
      if (kind === 'tile' && o.village) {
        g.use('tile', scale3(toCol(rc), 0.95), 0.8, 1);
        g.age = o.age ?? g.age;
        const rr = 0.115,
          n = lod === 0 ? Math.max(1, Math.round(W / 0.38)) : lod === 1 && o.sag ? 4 : 1,
          seg = lod === 0 ? 6 : 4;
        const yc = (x) =>
          yR -
          0.035 -
          (o.sag ? o.sag * Math.sin(Math.PI * clamp((x - xa) / W)) : 0) -
          (o.noBarge0 ? 0.16 * (1 - smooth(0, 0.5, x - xa)) : 0) -
          (o.noBarge1 ? 0.16 * (1 - smooth(0, 0.5, xb - x)) : 0);
        const arc = (x, rad, y0) => {
          const b = g.nv;
          for (let i = 0; i <= seg; i++) {
            const a = lerp(-1.75, 1.75, i / seg),
              c = Math.cos(a),
              sn = Math.sin(a);
            g.vert(x, y0 + c * rad, zc + sn * rad * 1.15, 0, c, sn, x, a * rr);
          }
          return b;
        };
        const join = (a, b) => {
          for (let i = 0; i < seg; i++) g.quadI(a + i, a + i + 1, b + i + 1, b + i);
        };
        if (lod === 0)
          for (let i = 0; i < n; i++) {
            g.x1 = R();
            const a = xa + (W * i) / n,
              b = xa + (W * (i + 1)) / n + 0.02,
              y0 = yc(a),
              y1 = yc(b);
            g.ao = 0.6;
            const A = arc(a, rr * 0.86, y0);
            g.ao = 1;
            const B = arc(a + 0.012, rr * 1.1, y0);
            g.ao = 0.85;
            const C = arc(b, rr * 0.9, y1);
            g.ao = 1;
            join(A, B);
            join(B, C);
          }
        else {
          let prev = arc(xa, rr, yc(xa));
          for (let i = 1; i <= n; i++) {
            const x = xa + (W * i) / n,
              cur = arc(x, rr, yc(x));
            join(prev, cur);
            prev = cur;
          }
        }
        for (const [x, sg] of [
          [xa, -1],
          [xb + (lod === 0 ? 0.02 : 0), 1],
        ]) {
          if (sg < 0 ? o.noBarge0 : o.noBarge1) continue;
          const P = [];
          for (let i = 0; i <= seg; i++) {
            const a = lerp(-1.75, 1.75, i / seg);
            P.push([x, yc(x) + Math.cos(a) * rr, zc + Math.sin(a) * rr * 1.15]);
          }
          face(g, P, [sg, 0, 0]);
        }
      } else if (kind === 'tile') {
        g.use('tile', scale3(toCol(rc), 0.95), 0.8);
        const rr = 0.13,
          seg = lod === 0 ? 0.38 : W,
          n = Math.max(1, Math.round(W / seg));
        for (let i = 0; i < n; i++) {
          g.x1 = R();
          const a = xa + (W * i) / n,
            b = xa + (W * (i + 1)) / n + (lod === 0 ? 0.03 : 0);
          const sg = o.sag ? -o.sag * Math.sin((Math.PI * (i + 0.5)) / n) : 0;
          g.push(chain(T(a, yR - 0.03 + sg, zc), RZ(-Math.PI / 2)));
          const pr =
            lod === 0
              ? [
                  [rr * 0.9, 0],
                  [rr * 1.08, 0.005],
                  [rr, b - a],
                ]
              : [
                  [rr, 0],
                  [rr, b - a],
                ];
          if (i === 0) pr.unshift([0, 0]);
          if (i === n - 1) pr.push([0, b - a]);
          g.lathe(pr, lod === 0 ? 6 : 4, null, Math.PI * 0.5 - 0.3, Math.PI * 1.5 + 0.3);
          g.pop();
        }
      } else {
        g.use(kind === 'felt' ? 'felt' : 'metal', rc, 0.45, kind === 'felt' || o.col ? 0 : 1);
        for (const s of [1, -1]) {
          if (o.weather && kind !== 'felt') {
            const S2 = slopes.find((q) => q.side === s);
            if (S2) {
              g.panel = S2.id;
              g.mode = MODE.DRAWN;
            }
          }
          face(
            g,
            [
              [xa, yR + 0.05, zc],
              [xb, yR + 0.05, zc],
              [xb, yR + 0.04 - 0.16 * k, zc + s * 0.16],
              [xa, yR + 0.04 - 0.16 * k, zc + s * 0.16],
            ],
            norm([0, 1, s * k]),
          );
        }
        g.panel = 0;
        g.mode = 0;
      }
    }
  };
  if (o.ridge !== false && xHas('ridge')) {
    xStage('ridge', g, { o, kind: o.kind || 'tile', xa, xb, W, zc, yR, k, slopes, lod, R, face }, ridge0);
    g.panel = 0;
    g.mode = 0;
    g.aux = 0;
    g.ao = 1;
  } else ridge0();
  g.restore(st);
  return { ridgeY: yR, rise, k, yAt: (x, z) => y + rise - Math.abs(z - zc) * k + lift, slopes, zc };
}

function shedRoof0(g, x0, z0, x1, z1, yHigh, yLow, o = {}) {
  const st = g.state(),
    k = (yHigh - yLow) / (z1 - z0),
    over = o.over ?? 0.25,
    og = o.overG ?? 0.2,
    th = o.thick ?? 0.08;
  const lift = th * Math.hypot(1, k),
    W = x1 - x0 + 2 * og,
    L = (z1 - z0 + over + (o.back ?? over * 0.6)) * Math.hypot(1, k);
  const m = slopeFrame(
    [x0 - og, yLow - over * k + lift, z1 + over],
    [x1 + og, yLow - over * k + lift, z1 + over],
    [0, k, -1],
  );
  g.push(m);
  const bg = o.barge === null ? null : { mat: 'trim', col: PAL.white, ...(o.barge || {}) };
  const r = slope(g, { ...o, w: W, h: L, thick: th, edge: bg || {} });
  if (bg && g.lod < 2) {
    g.use(bg.mat, bg.col, 0.55);
    g.bx(-0.03, 0, -th - 0.05, 0, L, 0.05, { grain: 1 });
    g.bx(W, 0, -th - 0.05, W + 0.03, L, 0.05, { grain: 1 });
    g.bx(0, -0.025, -th - 0.05, W, 0, 0.0, { grain: 0 });
  }
  g.pop();
  g.restore(st);
  return { ...r, m, yAt: (x, z) => yHigh - (z - z0) * k + lift };
}

function block0(g, hx, hy, hz, R, o = {}) {
  const lod = g.lod;
  if (lod >= 1) {
    g.bx(-hx, -hy, -hz, hx, hy, hz, { skip: 'zy' });
    return;
  }
  const m = Math.min(hx, hy),
    c = m * (o.round ?? 0.22),
    sd = R() * 100,
    amp = (o.rough ?? 0.16) * Math.min(hx, hy, hz * 2);
  const ring = [];
  const cs = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (let i = 0; i < 4; i++) {
    const [a, b] = cs[i],
      [pa, pb] = cs[(i + 3) % 4],
      [na, nb] = cs[(i + 1) % 4];
    const k1 = c * (0.3 + 1.6 * R()),
      k2 = c * (0.3 + 1.6 * R());
    const jx = (R() - 0.5) * m * 0.12,
      jy = (R() - 0.5) * m * 0.12;
    ring.push(
      [a * hx + ((pa - a) / 2) * k1 + jx, b * hy + ((pb - b) / 2) * k1 + jy],
      [a * hx + ((na - a) / 2) * k2 + jx, b * hy + ((nb - b) / 2) * k2 + jy],
    );
  }
  const i0 = g.ni,
    b = g.nv,
    tx = (R() - 0.5) * 0.25,
    ty = (R() - 0.5) * 0.25;
  for (const p of ring) {
    g.ao = 0.4;
    g.vert(p[0] * 1.02, p[1] * 1.02, -hz, 0, 0, 1, p[0] + sd, p[1] - hz);
  }
  for (const p of ring) {
    g.ao = 0.85;
    g.vert(p[0], p[1], hz - c * 0.5 + p[0] * tx + p[1] * ty, 0, 0, 1, p[0] + sd, p[1]);
  }
  for (const p of ring) {
    g.ao = 1;
    const q = 0.5 + R() * 0.8;
    g.vert(
      p[0] * (1 - (c * q) / hx),
      p[1] * (1 - (c * q) / hy),
      hz + p[0] * tx + p[1] * ty + (R() - 0.5) * amp,
      0,
      0,
      1,
      p[0] * 0.8 + sd,
      p[1] * 0.8,
    );
  }
  g.vert((R() - 0.5) * hx * 0.8, (R() - 0.5) * hy * 0.6, hz + amp * (0.3 + R()), 0, 0, 1, sd, 0);
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 8; i++) {
      const a = b + r * 8 + i,
        d = b + r * 8 + ((i + 1) % 8);
      g.quadI(a, d, d + 8, a + 8);
    }
  for (let i = 0; i < 8; i++) g.tri(b + 16 + i, b + 16 + ((i + 1) % 8), b + 24);
  g.ao = 1;
  g.smoothNormals(b, g.nv, i0, g.ni);
}

function foundation0(g, x0, z0, x1, z1, top, ground, o = {}) {
  const st = g.state(),
    R = makeRng(o.seed ?? 11),
    lod = g.lod,
    kind = o.kind || 'stone';
  const ins = o.inset ?? 0.03;
  const col = toCol(o.col || (kind === 'concrete' ? PAL.concrete : PAL.granite));
  g.age = o.age ?? 0.6;
  g.panel = 0;
  const walls = rectWalls(x0 + ins, z0 + ins, x1 - ins, z1 - ins, 0);
  for (const W of walls) {
    const gAt = (u) => {
      const p = xf(W.m, [u, 0, 0.1]);
      return ground(p[0], p[2]);
    };
    const n = Math.max(2, Math.ceil(W.w / 0.5)),
      gs = [];
    let lo = top;
    for (let i = 0; i <= n; i++) {
      const v = gAt((W.w * i) / n);
      gs.push(v);
      lo = Math.min(lo, v);
    }
    const gI = (u) => gs[clamp(Math.round((u / W.w) * n), 0, n)];
    g.push(W.m);
    if (kind === 'piers') {
      g.use('dark', [0.03, 0.028, 0.025]);
      for (let i = 0; i < n; i++) {
        const a = (W.w * i) / n,
          b = (W.w * (i + 1)) / n;
        face(
          g,
          [
            [a, gs[i] - 0.3, -0.5],
            [b, gs[i + 1] - 0.3, -0.5],
            [b, top, -0.5],
            [a, top, -0.5],
          ],
          [0, 0, 1],
        );
      }
      g.use('wood', [0.1, 0.08, 0.06], 0.9);
      g.bx(-0.02, top - 0.18, -0.15, W.w, top, 0.0, { skip: 'zY' });
      const np = Math.max(1, Math.round(W.w / 2.2));
      for (let i = 0; i < np; i++) {
        const u = 0.2 + ((W.w - 0.4) * i) / np,
          gb = gI(u) - 0.3;
        let y = top - 0.18;
        g.use(o.pierMat || 'stone', col, 0.9);
        if (lod >= 1 || o.pierMat === 'concrete') {
          g.x1 = R();
          g.bx(u - 0.18, gb, -0.36, u + 0.18, y, 0.0, { skip: 'y' });
          continue;
        }
        while (y > gb) {
          const hh = 0.18 + R() * 0.14;
          g.x1 = R();
          g.col = scale3(col, 0.8 + 0.4 * R());
          g.push(chain(T(u + R.jit(0.03), y - hh / 2, -0.18), RY(R.jit(0.2))));
          g.bx(-0.2 - R() * 0.05, -hh / 2, -0.2, 0.2 + R() * 0.05, hh / 2, 0.2);
          g.pop();
          y -= hh;
        }
      }
      g.pop();
      continue;
    }
    const flat = kind === 'concrete' || lod >= 1;
    g.use(
      kind === 'concrete' ? 'concrete' : flat ? 'masonry' : 'stone',
      flat ? col : scale3(col, o.rugged ? 0.5 : 0.35),
      0.9,
    );
    g.x1 = R();
    const zb = flat ? 0 : o.rugged ? -0.05 : -0.12;
    g.ao = flat ? 1 : o.rugged ? 0.7 : 0.5;
    for (let i = 0; i < n; i++) {
      const a = (W.w * i) / n,
        b = (W.w * (i + 1)) / n,
        ya = Math.min(gs[i], top) - 0.4,
        yb = Math.min(gs[i + 1], top) - 0.4;
      const v = g.nv;
      const ao0 = g.ao;
      g.ao = ao0 * 0.6;
      g.vert(a, ya, zb, 0, 0, 1, a, ya);
      g.vert(b, yb, zb, 0, 0, 1, b, yb);
      g.ao = ao0;
      g.vert(b, top, zb, 0, 0, 1, b, top);
      g.vert(a, top, zb, 0, 0, 1, a, top);
      g.ao = ao0;
      g.quadI(v, v + 1, v + 2, v + 3);
    }
    g.ao = 1;
    if (kind === 'concrete' && lod === 0 && o.vents !== false) {
      for (let u = 1.2 + R(); u < W.w - 1; u += 2.5 + R() * 1.5)
        if (top - gI(u) > 0.4) {
          g.use('dark', [0.02, 0.02, 0.02]);
          q4(g, u, top - 0.28, u + 0.2, top - 0.13, 0.005);
        }
    }
    if (!flat && o.rugged) {
      g.use('stone', col, 0.9);
      let y = top,
        row = 0;
      const stone = (a, b, y0, y1) => {
        const c = (a + b) / 2;
        if (b - a < 0.08 || y1 < Math.min(gI(a), gI(b)) - 0.05) return;
        g.x1 = R();
        const t = R();
        g.col = scale3(mix3(col, [col[0] * 1.15, col[1] * 0.98, col[2] * 0.9], t), 0.82 + 0.36 * R());
        g.push(chain(T(c, (y0 + y1) / 2, -0.11 + R() * 0.035), RZ(R.jit(0.02))));
        rubble(g, (b - a) / 2 - 0.006, (y1 - y0) / 2 - 0.006, 0.14, R);
        g.pop();
      };
      while (y > lo - 0.25 && row < 14) {
        const ch = (o.course || 0.3) * (0.8 + 0.45 * R()) * (1 + row * 0.08);
        let u = -R() * 0.3 - 0.05;
        while (u < W.w) {
          const l = ch * (1.2 + 1.6 * R()),
            a = Math.max(u, -0.04),
            b = Math.min(u + l, W.w + 0.04);
          u += l;
          const j = R.jit(0.015);
          if (b - a > 0.4 && R() < 0.18) {
            const ym = y - ch * (0.4 + 0.2 * R());
            stone(a, b, ym, y + j);
            stone(a, b, y - ch, ym);
          } else stone(a, b, y - ch + j, y + (row ? j : 0));
        }
        y -= ch;
        row++;
      }
    } else if (!flat) {
      g.use('stone', col, 0.9);
      let y = top,
        row = 0;
      while (y > lo - 0.25 && row < 14) {
        const ch = (o.course || 0.3) * (0.7 + 0.7 * R()) * (1 + row * 0.1);
        let u = -R() * 0.3 - 0.05;
        while (u < W.w) {
          const l = ch * (1.1 + 2.2 * R()),
            a = Math.max(u, -0.04),
            b = Math.min(u + l, W.w + 0.04);
          u += l;
          const c = (a + b) / 2;
          if (b - a < 0.08) continue;
          if (y < Math.min(gI(a), gI(b)) - 0.05) continue;
          g.x1 = R();
          const t = R();
          g.col = scale3(mix3(col, PAL.granitePink, t * t * 0.8), 0.72 + 0.5 * R());
          const hh = ch * (0.9 + 0.25 * R());
          g.push(chain(T(c, y - ch / 2 + R.jit(0.03) - (row ? 0 : 0.02), -0.1 + R() * 0.07), RZ(R.jit(0.05))));
          block(g, (b - a) / 2 - 0.004, hh / 2 - 0.004, 0.14, R);
          g.pop();
        }
        y -= ch;
        row++;
      }
    }
    g.pop();
  }
  g.restore(st);
}

function chimney0(g, x, z, y0, y1, o = {}) {
  const st = g.state(),
    lod = g.lod,
    kind = o.kind || 'brick',
    R = makeRng(o.seed ?? 5);
  const w = (o.w || 0.55) / 2,
    d = (o.d || o.w || 0.55) / 2;
  g.panel = 0;
  g.age = o.age ?? 0.6;
  g.x1 = R();
  if (kind === 'pipe') {
    g.use('metal', o.col || [0.05, 0.05, 0.05], 0.5, 0.3);
    g.tr(x, 0, z);
    g.lathe(
      [
        [0.09, y0],
        [0.09, y1],
        [0.07, y1],
      ],
      lod ? 6 : 12,
    );
    if (lod < 2) {
      g.lathe(
        [
          [0.0, y1 + 0.1],
          [0.16, y1 + 0.1],
          [0.02, y1 + 0.2],
        ],
        lod ? 6 : 12,
      );
      g.lathe(
        [
          [0.2, y0 + 0.1],
          [0.1, y0 + 0.5],
        ],
        8,
      );
    }
    g.pop();
    g.restore(st);
    return;
  }
  const mat = kind === 'brick' ? 'brick' : kind === 'render' ? 'plaster' : 'metal';
  const col = o.col || (kind === 'brick' ? PAL.brick : kind === 'render' ? [0.6, 0.58, 0.54] : [0.04, 0.04, 0.04]);
  g.use(mat, col, kind === 'metal' ? 0.5 : 0.9);
  g.bx(x - w, y0, z - d, x + w, y1, z + d, { keepUV: true, skip: 'yY' });
  if (lod < 2) {
    g.bx(x - w - 0.05, y1 - 0.16, z - d - 0.05, x + w + 0.05, y1, z + d + 0.05, { keepUV: true });
    if (kind !== 'metal') {
      g.use('concrete', [0.25, 0.24, 0.23], 0.9);
      g.bx(x - w - 0.07, y1, z - d - 0.07, x + w + 0.07, y1 + 0.05, z + d + 0.07);
    }
    g.use('dark', [0.01, 0.01, 0.01]);
    face(
      g,
      [
        [x - w * 0.6, y1 + 0.055, z - d * 0.6],
        [x + w * 0.6, y1 + 0.055, z - d * 0.6],
        [x + w * 0.6, y1 + 0.055, z + d * 0.6],
        [x - w * 0.6, y1 + 0.055, z + d * 0.6],
      ],
      [0, 1, 0],
    );
    if (o.hood) {
      g.use('metal', [0.05, 0.05, 0.05], 0.5);
      const hh = 0.16;
      for (const [i, j] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ])
        g.bx(
          x + i * (w - 0.03) - 0.015,
          y1,
          z + j * (d - 0.03) - 0.015,
          x + i * (w - 0.03) + 0.015,
          y1 + hh,
          z + j * (d - 0.03) + 0.015,
        );
      const e = 0.07,
        yb = y1 + hh,
        C4 = [
          [x - w - e, yb, z + d + e],
          [x + w + e, yb, z + d + e],
          [x + w + e, yb, z - d - e],
          [x - w - e, yb, z - d - e],
        ];
      for (let i = 0; i < 4; i++) {
        const a = C4[i],
          b = C4[(i + 1) % 4],
          c = [x, yb + 0.13, z];
        face(g, [a, b, c], norm(cross(sub(b, a), sub(c, a))));
      }
      face(g, C4, [0, -1, 0]);
    }
    if (o.flash !== false && o.roofY) {
      g.use('metal', [0.06, 0.06, 0.06], 0.5, 0.2);
      const e = 0.1,
        f = 0.015;
      const P = (i, j, s, dy) => [x + i * (w + s), o.roofY(x + i * (w + s), z + j * (d + s)) + dy, z + j * (d + s)];
      const cs = [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ];
      for (let i = 0; i < 4; i++) {
        const [a, b] = cs[i],
          [c, dd] = cs[(i + 1) % 4];
        const n = [(a + c) / 2, 0, (b + dd) / 2];
        face(g, [P(a, b, f, -0.1), P(c, dd, f, -0.1), P(c, dd, f, 0.2), P(a, b, f, 0.2)], n);
        face(g, [P(a, b, e, 0.05), P(c, dd, e, 0.05), P(c, dd, f, 0.09), P(a, b, f, 0.09)], [0, 1, 0]);
      }
    }
  } else
    face(
      g,
      [
        [x - w, y1, z - d],
        [x + w, y1, z - d],
        [x + w, y1, z + d],
        [x - w, y1, z + d],
      ],
      [0, 1, 0],
    );
  g.restore(st);
}

function steps0(g, x, y, w, groundAt, o = {}) {
  const st = g.state(),
    R = makeRng(o.seed ?? 9),
    lod = g.lod;
  g.panel = 0;
  g.age = o.age ?? 0.6;
  const land = o.landing ?? 0.9,
    tread = 0.28;
  let gy = groundAt(x, land + 0.6),
    n = Math.max(1, Math.round((y - gy) / 0.18));
  gy = groundAt(x, land + n * tread);
  n = clamp(Math.round((y - gy) / 0.18), 1, 14);
  const rh = (y - gy) / n,
    hw = w / 2;
  if (o.kind === 'stone') {
    g.use(o.mat || 'concrete', o.col || PAL.concrete, 0.9);
    for (let i = 0; i < n; i++) {
      g.x1 = R();
      g.bx(x - hw, gy - 0.4, i ? land + (i - 1) * tread : 0, x + hw, y - i * rh, land + i * tread, { skip: 'yz' });
    }
  } else {
    g.use('deck', o.col || PAL.greyWood, 0.85);
    const lw = o.landW ? o.landW / 2 : hw;
    deckBoards(g, x - lw, 0.02, x + lw, land, y, R);
    g.use('wood', o.col || PAL.greyWood, 0.85);
    g.bx(x - lw, y - 0.2, land - 0.04, x + lw, y - 0.03, land, { skip: 'Y' });
    for (const s of [-1, 1]) {
      const px = x + s * (lw - 0.08);
      g.bx(px - 0.05, Math.min(groundAt(px, land - 0.1), y) - 0.3, land - 0.15, px + 0.05, y - 0.03, land - 0.05, {
        skip: 'yY',
      });
      g.bx(px - 0.02, y - 0.2, 0, px + 0.02, y - 0.03, land);
    }
    for (let i = 1; i < n; i++) {
      g.use('deck', o.col || PAL.greyWood, 0.85);
      g.x1 = R();
      const z = land + (i - 1) * tread;
      g.bx(x - hw, y - i * rh - 0.04, z, x + hw, y - i * rh, z + tread + 0.02, { grain: 0 });
    }
    g.use('wood', o.col || PAL.greyWood, 0.85);
    if (n > 1)
      for (const s of [-1, 1])
        g.beam(
          [x + s * (hw - 0.05), y - 0.12, land - 0.05],
          [x + s * (hw - 0.05), gy - 0.05, land + (n - 0.6) * tread],
          0.2,
          0.045,
          [1, 0, 0],
        );
    if (o.rail && lod < 2) {
      g.use(o.railMat || 'trim', o.railCol || PAL.white, 0.6);
      for (const s of [-1, 1]) {
        const px = x + s * (lw - 0.04);
        railing(g, [px, y, 0.05], [px, y, land - 0.04], 0.9);
        if (lw > hw + 0.2) railing(g, [px, y, land - 0.04], [x + s * hw, y, land - 0.04], 0.9);
      }
    }
  }
  g.restore(st);
  return { n, run: land + (n - 1) * tread };
}

function deckBoards0(g, x0, z0, x1, z1, y, R = makeRng(1), alongZ = false, bw = 0.145, worn = 0) {
  const st = g.state();
  if (g.mat !== MAT.deck && g.mat !== MAT.wood) g.use('deck', PAL.greyWood, 0.85);
  const span = alongZ ? x1 - x0 : z1 - z0,
    n = Math.max(1, Math.round(span / bw)),
    p = span / n;
  if (g.lod >= 1) {
    const mm = alongZ
      ? frame([x1, y, z1], [0, 0, -1], [-1, 0, 0], [0, 1, 0])
      : frame([x0, y, z1], [1, 0, 0], [0, 0, -1], [0, 1, 0]);
    const L = alongZ ? z1 - z0 : x1 - x0;
    g.push(mm);
    g.panel = g.addPanel({
      kind: PANEL.DECK,
      w: L,
      h: span,
      prof: [p, 0.008, 0.03, 0],
      seed: R(),
      col: g.col,
      age: g.age,
      marks: [],
    });
    g.mode = MODE.DRAWN;
    g.ext = 0;
    const b = g.vert(0, 0, 0, 0, 0, 1, 0, 0);
    g.vert(L, 0, 0, 0, 0, 1, L, 0);
    g.vert(L, span, 0, 0, 0, 1, L, span);
    g.vert(0, span, 0, 0, 0, 1, 0, span);
    g.quadI(b, b + 1, b + 2, b + 3);
    g.pop();
    g.restore(st);
    return;
  }
  for (let i = 0; i < n; i++) {
    g.x1 = R();
    const gp = 0.004 + (worn ? worn * 0.006 * R() : 0),
      a = i * p + gp,
      b = (i + 1) * p - gp,
      j = R.jit(0.003 + worn * 0.006),
      e0 = R() * (0.015 + worn * 0.05),
      e1 = R() * (0.015 + worn * 0.05);
    if (alongZ) g.bx(x0 + a, y - 0.03 + j, z0 + e0, x0 + b, y + j, z1 - e1, { grain: 2, skip: 'y' });
    else g.bx(x0 + e0, y - 0.03 + j, z0 + a, x1 - e1, y + j, z0 + b, { grain: 0, skip: 'y' });
  }
  g.restore(st);
}

function railing0(g, a, b, h = 0.9, o = {}) {
  const L = len(sub(b, a));
  if (L < 0.1) return;
  const up = (p, d) => [p[0], p[1] + d, p[2]];
  g.beam(up(a, h), up(b, h), 0.045, 0.1, [0, 1, 0]);
  g.beam(up(a, 0.1), up(b, 0.1), 0.07, 0.045, [0, 1, 0]);
  const np = Math.max(1, Math.round(L / 1.8));
  for (let i = 0; i <= np; i++) {
    const p = mad(a, sub(b, a), i / np);
    g.bx(p[0] - 0.045, p[1], p[2] - 0.045, p[0] + 0.045, p[1] + h, p[2] + 0.045, { skip: 'yY' });
  }
  if (g.lod === 0 && o.balusters !== false) {
    const n = Math.floor(L / (o.gap || 0.14));
    for (let i = 1; i < n; i++) {
      const p = mad(a, sub(b, a), i / n);
      g.bx(p[0] - 0.018, p[1] + 0.1, p[2] - 0.018, p[0] + 0.018, p[1] + h, p[2] + 0.018, { skip: 'yY' });
    }
  } else if (g.lod >= 1) g.beam(up(a, h / 2), up(b, h / 2), 0.05, 0.03, [0, 1, 0]);
}

export const wall = xWrap('wall', wall0);
const opening = opening0;
export const interior = xWrap('interior', interior0);
export const glazing = xWrap('glazing', glazing0);
export const slope = xWrap('slope', slope0);
export const gableRoof = xWrap('gableRoof', gableRoof0);
export const shedRoof = xWrap('shedRoof', shedRoof0);
export const block = xWrap('block', block0);
export const foundation = xWrap('foundation', foundation0);
export const chimney = xWrap('chimney', chimney0);
export const steps = xWrap('steps', steps0);
export const deckBoards = xWrap('deckBoards', deckBoards0);
export const railing = xWrap('railing', railing0);

function topLine(topPts) {
  return (x) => {
    for (let i = 0; i < topPts.length - 1; i++) {
      const a = topPts[i],
        b = topPts[i + 1];
      if (x <= b[0] || i === topPts.length - 2)
        return lerp(a[1], b[1], clamp((x - a[0]) / Math.max(b[0] - a[0], 1e-6)));
    }
    return topPts[0][1];
  };
}
