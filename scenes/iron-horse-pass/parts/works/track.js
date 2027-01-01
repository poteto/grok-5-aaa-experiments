//
import { TRACK_S_MIN, TRACK_S_MAX, TRESTLE } from '../../layout.js';
import { IN } from './eng.js';
import {
  RAIL_H,
  RAIL_C,
  RAIL_LEN,
  TIE_TOP,
  RAIL_HALF,
  RAIL_HALF_MID,
  JOINT_PHASE,
  PLATE,
  DROP as FORMATION_DROP,
  BALLAST_HALF,
} from './dims.js';
import { CROSS, seen } from './site.js';
import { MAT, SHAPE, CL, add, mul, mad, nrm, clamp, sstep, rng, noise1, UP } from './kit.js';
import { emitGrid } from './masonry.js';
import { RAIL_FINE } from './way.js';
import { deckBed as ascentBed, inGap as ascentGap } from './ascent/bed.js';

export const CHUNK = 40;
const TIE_W = 9 * IN,
  TIE_H = 7 * IN,
  TIE_L = 2.6;
export const PITCH = 0.56;
const SHOULDER = BALLAST_HALF - 0.62,
  SLOPE = 0.68;
const CROWN = TIE_TOP - 0.035;

export const chunkKey = (s) => 't' + Math.floor(s / CHUNK);
function onBridge(s) {
  return s > CROSS.s0 && s < CROSS.s1;
}
//
const wob = (s) => 0;

/*                              */
function at(f, l, dy) {
  return [f.p[0] + f.R[0] * l + f.U[0] * dy, f.p[1] + f.U[1] * dy, f.p[2] + f.R[2] * l + f.U[2] * dy];
}
function lr(f, l) {
  return [f.p[0] + f.R[0] * l, f.p[1], f.p[2] + f.R[2] * l];
}

export function ballastY(l, s) {
  const a = Math.abs(l),
    side = l < 0 ? 0 : 37;
  const sh = SHOULDER - 0.05 + 0.3 * (noise1(s * 0.23 + side) - 0.5) + 0.2 * (noise1(s * 1.3 + side + 5) - 0.5);
  //
  const crown =
    CROWN -
    0.012 +
    0.05 * (noise1(s * 0.9 + l * 1.7 + side) - 0.5) +
    0.03 * (noise1(s * 3.1 + l * 5 + side) - 0.5) -
    0.025 * (1 - sstep(0, 0.5, a));
  if (a <= sh) return Math.min(crown, TIE_TOP - 0.02);
  const run = a - sh,
    k = SLOPE * 0.85 * (0.7 + 0.6 * noise1(s * 0.7 + side + 11));
  const fall = run * k * (1 - 0.25 * Math.min(1, run / 0.8));
  return crown - fall - 0.07 * (noise1(s * 2.9 + a + side) - 0.5) * Math.min(1, run * 3);
}

export function buildTrack(W, opts) {
  const site = W.site,
    R = rng(77),
    [L0, L1] = opts.line,
    skipTie = opts.skipTie || (() => false);
  const [b0, b1] = opts.ballastGap; //
  const gap = (s) => s > b0 && s < b1;
  const ties = (opts.ties = new Map());
  //
  const joints = [[], []];
  for (let k = 0; k < 2; k++)
    for (let s = Math.ceil((L0 - JOINT_PHASE[k]) / RAIL_LEN) * RAIL_LEN + JOINT_PHASE[k]; s < L1; s += RAIL_LEN)
      joints[k].push(s);
  for (let c0 = Math.floor(L0 / CHUNK) * CHUNK; c0 < L1; c0 += CHUNK) {
    const c1 = Math.min(L1, c0 + CHUNK),
      key = chunkKey(c0 + 1),
      a0 = Math.max(L0, c0);
    const near = Math.abs(c0) < 700;
    //
    const lods = near ? [0, 1, 2] : [1, 2];
    for (const lod of lods) {
      const M = W.mesh(key, lod, lod < 2);
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1;
        //
        const cuts = [a0, ...[CROSS.s0, CROSS.s1].filter((x) => x > a0 && x < c1), c1];
        for (let q = 0; q + 1 < cuts.length; q++) {
          const a = cuts[q],
            b = cuts[q + 1],
            br = onBridge((a + b) / 2);
          const step = lod === 0 ? (br ? 1.0 : 2.5) : lod === 1 ? (br ? 2.5 : 8) : 20;
          if (lod === 0) {
            const js = [a, ...joints[k].filter((x) => x > a + 0.05 && x < b - 0.05), b];
            const g = opts.fine ? 0.008 : 0.005;
            for (let j = 0; j + 1 < js.length; j++) {
              const ra = js[j] + (j ? g : 0),
                rb = js[j + 1] - (j + 2 < js.length ? g : 0);
              railRun(
                M,
                site,
                ra,
                rb,
                () => side * RAIL_C,
                side,
                step,
                opts.fine && ra > -160 && ra < -40 ? RAIL_FINE : RAIL_HALF,
                br,
                1,
              );
              if (opts.fine) {
                if (j) railEnd(M, site, ra, side, -1, br);
                if (j + 2 < js.length) railEnd(M, site, rb, side, 1, br);
              }
            }
          } else railRun(M, site, a, b, () => side * RAIL_C, side, step, lod === 1 ? RAIL_HALF_MID : null, br, 1);
        }
      }
      //
      const runs = [];
      if (c1 <= b0 || a0 >= b1) runs.push([a0, c1]);
      else {
        if (a0 < b0) runs.push([a0, b0]);
        if (c1 > b1) runs.push([b1, c1]);
      }
      const av0 = M.n,
        ai0 = M.i.length; //
      for (const [a, b] of runs) ballastRun(W, M, a, b, lod, opts);
      ascentBed(W, M, av0, ai0, lod);
    }
    //
    for (let i = Math.ceil(a0 / PITCH); i * PITCH < c1; i++) {
      let s = i * PITCH;
      if (skipTie(s)) continue;
      if (gap(s) || (s > b0 - 0.15 && s < b1 + 0.15)) continue;
      //
      for (let k = 0; k < 2; k++) {
        const ph = ((((s - JOINT_PHASE[k]) % RAIL_LEN) + RAIL_LEN * 1.5) % RAIL_LEN) - RAIL_LEN / 2;
        if (Math.abs(ph) < 0.2) s += (ph < 0 ? -0.24 : 0.24) - ph;
      }
      const f = site.F(s + R.s(0.05));
      const L = TIE_L + R.r(-0.14, 0.16) + (R() < 0.06 ? 0.22 : 0),
        off = R.s(0.09),
        yaw = R.s(R() < 0.12 ? 0.09 : 0.035);
      const roll = R.s(0.05),
        dir = nrm(mad(mad(f.R, f.H, yaw), UP, R.s(0.006)));
      const w = TIE_W * R.r(0.8, 1.3),
        h = TIE_H * R.r(0.9, 1.25);
      const c = add(lr(f, off), [0, TIE_TOP - h / 2 - R.r(0, 0.01), 0]);
      const o = mad(c, dir, -L / 2);
      const flip = R() < 0.5,
        d2 = flip ? mul(dir, -1) : dir,
        o2 = flip ? mad(c, dir, L / 2) : o;
      //
      const renew = noise1(s * 0.05 + 9),
        u = R();
      const fresh = u < 0.06 + 0.25 * renew,
        bare = !fresh && R() < 0.4;
      const part = W.part(SHAPE.TIE, MAT.WOOD, o2, d2, nrm(mad(UP, f.H, roll)), L, h / 2, w / 2, {
        cl: CL.MID,
        s,
        track: true,
        creo: bare ? R.r(0.3, 0.55) : R.r(0.75, 1),
        age: fresh ? R.r(0.05, 0.3) : R.r(0.45, 1),
        soot: 0.2 + 0.5 * noise1(s * 0.08) * R.r(0.5, 1.2),
        wear: R.r(0.5, 1),
        gnd: c[1] - 0.1,
        off: flip ? -off : off,
      });
      ties.set(i, { p: part, s: f.s, hw: w / 2, end: L / 2, off, yaw, top: TIE_TOP - 0.005 });
      const ds = f.s,
        plate = Math.abs(ds) < 400;
      if (plate)
        for (const sd of [-1, 1]) {
          const pc = add(mad(lr(f, sd * RAIL_C), f.H, sd * RAIL_C * yaw), [0, TIE_TOP - PLATE / 2 - 0.002, 0]);
          W.part(SHAPE.TIE, MAT.IRON, mad(pc, f.R, -0.14), f.R, UP, 0.28, PLATE / 2 + 0.002, 0.095, {
            cl: CL.TINY,
            keep: [0.05, 0.8],
            s,
            track: true,
            shadow: false,
            small: 1,
          });
        }
      if (plate)
        for (const sd of [-1, 1])
          for (const io of [-1, 1]) {
            const p = mad(
              mad(lr(f, sd * RAIL_C + io * 0.072), f.H, io * 0.05 + sd * RAIL_C * yaw),
              UP,
              TIE_TOP + PLATE + 0.004,
            );
            W.part(SHAPE.SPIKE, MAT.IRON, p, UP, f.H, 0.022, 0.018, 0.018, {
              cl: CL.TINY,
              s,
              track: true,
              shadow: false,
            });
          }
    }
    for (let k = 0; k < 2; k++)
      for (const s of joints[k]) if (s >= a0 && s < c1 && near && !skipTie(s)) jointBar(W, s, k ? 1 : -1);
  }
  //
  const g0 = CROSS.s0 - (opts.guard0 ?? 12),
    g1 = CROSS.s1 + (opts.guard1 ?? 12),
    gl = RAIL_C - 0.0318 - 0.25 - 0.0318;
  const conv = (s) => {
    const d = Math.min(s - g0, g1 - s);
    return d < 5 ? 0.05 + (gl - 0.05) * sstep(0, 5, d) : gl;
  };
  const cuts = [g0, g0 + 5, CROSS.s0, CROSS.s1, g1 - 5, g1];
  for (let q = 0; q < cuts.length - 1; q++) {
    const br = q === 2;
    for (const lod of [0, 1]) {
      for (const a0 of rangeCuts(cuts[q], cuts[q + 1])) {
        const M = W.mesh(br ? 'bridgeRail' : chunkKey((a0[0] + a0[1]) / 2), lod, true);
        for (const side of [-1, 1])
          railRun(
            M,
            site,
            a0[0],
            a0[1],
            (s) => side * conv(s),
            side,
            q === 0 || q === 4 ? 0.8 : 2,
            lod ? RAIL_HALF_MID : RAIL_HALF,
            br,
            0,
          );
      }
    }
  }
  if (!opts.noPebbles) pebbles(W, opts);
  return { joints, ties };
}
function rangeCuts(a, b) {
  const r = [];
  let x = a;
  while (x < b - 1e-6) {
    const n = Math.min(b, (Math.floor(x / CHUNK + 1e-6) + 1) * CHUNK);
    r.push([x, n]);
    x = n;
  }
  return r;
}

//
export function railRun(M, site, a, b, lat, side, step, half, br, polish) {
  const n = Math.max(1, Math.ceil((b - a) / step - 1e-6));
  const fs = Array.from({ length: n + 1 }, (_, i) => {
    const s = a + ((b - a) * i) / n;
    return [s, site.F(s), lat(s) + (br ? 0 : wob(s))];
  });
  let prof;
  if (!half)
    prof = [
      [
        { x: -0.045, y: 0, nx: -0.7, ny: 0.7 },
        { x: -0.035, y: RAIL_H, nx: -0.5, ny: 0.85 },
        { x: 0.035, y: RAIL_H, nx: 0.5, ny: 0.85 },
        { x: 0.045, y: 0, nx: 0.7, ny: 0.7 },
      ],
    ];
  else {
    //
    const full = [...half.slice(0, -1).map(([x, y]) => [-x, y]), ...half.slice().reverse()];
    prof = [];
    let cur = [];
    for (let i = 0; i + 1 < full.length; i++) {
      const p = full[i],
        q = full[i + 1],
        dx = q[0] - p[0],
        dy = q[1] - p[1],
        l = Math.hypot(dx, dy),
        nx = -dy / l,
        ny = dx / l;
      const last = cur[cur.length - 1];
      if (last && last.nx * nx + last.ny * ny > 0.75) {
        const m = Math.hypot(last.nx + nx, last.ny + ny);
        last.nx = (last.nx + nx) / m;
        last.ny = (last.ny + ny) / m;
      } else {
        if (cur.length) prof.push(cur);
        cur = [{ x: p[0], y: p[1], nx, ny }];
      }
      cur.push({ x: q[0], y: q[1], nx, ny });
    }
    prof.push(cur);
  }
  for (const strip of prof) {
    const grid = [];
    for (const [s, f, l] of fs)
      for (const v of strip) {
        const x = v.x,
          h = v.y / RAIL_H;
        const nn = [f.R[0] * v.nx * side + f.U[0] * v.ny, f.U[1] * v.ny, f.R[2] * v.nx * side + f.U[2] * v.ny];
        const ao = !half ? 1 : h < 0.74 ? 0.65 + 0.3 * clamp(Math.abs(x) / 0.06) - (h > 0.66 ? 0.2 : 0) : 1;
        grid.push(
          M.vert(
            at(f, l + x * side, -RAIL_H + v.y),
            nn,
            s,
            x,
            [MAT.RAIL, h, polish, side],
            [ao, br ? 1 : 0, half ? 0 : 1, br ? s : -1e4],
          ),
        );
      }
    //
    const v0 = strip[0],
      v1 = strip[1],
      f = fs[0][1];
    const mx = -(v1.y - v0.y) * side,
      my = v1.x - v0.x;
    const out = half ? [f.R[0] * mx, my, f.R[2] * mx] : [f.R[0] * v0.nx * side, v0.ny, f.R[2] * v0.nx * side];
    emitGrid(M, grid, n, strip.length - 1, out);
  }
}

//
function railEnd(M, site, s, side, dir, br) {
  const f = site.F(s),
    n = mul(f.T, dir),
    l = side * RAIL_C;
  for (const [y0, y1, w0, w1] of [
    [0, 0.02, 0.0635, 0.02],
    [0.02, 0.092, 0.008, 0.008],
    [0.092, 0.126, 0.0315, 0.026],
  ]) {
    const P = [
      [-w0, y0],
      [w0, y0],
      [w1, y1],
      [-w1, y1],
    ];
    M.face(
      P.map(([x, y]) => at(f, l + x * side, -RAIL_H + y)),
      n,
      P.map(([x, y]) => [s + y * 0.01, x]),
      P.map(([x, y]) => [MAT.RAIL, Math.min(0.9, y / RAIL_H), 0, side]),
      [0.4, br ? 1 : 0, 0, br ? s : -1e4],
    );
  }
}
function jointBar(W, s, side) {
  const i0 = W.parts.length;
  jointBar0(W, s, side);
  for (let i = i0; i < W.parts.length; i++) W.parts[i].joint = 1;
}
function jointBar0(W, s, side) {
  const f = W.site.F(s),
    br = onBridge(s),
    flex = br ? [-1e3, 1] : null,
    l = side * RAIL_C;
  const L = 0.61;
  for (const io of [-1, 1]) {
    const c = at(f, l + io * 0.02, -RAIL_H + 0.058);
    W.beam(mad(c, f.T, -L / 2), mad(c, f.T, L / 2), 0.062, 0.024, UP, {
      mat: MAT.IRON,
      cl: CL.DETAIL,
      s,
      flex,
      track: !br,
      small: 1,
    });
    const c2 = at(f, l + io * 0.04, -RAIL_H + 0.024);
    W.beam(mad(c2, f.T, -L / 2), mad(c2, f.T, L / 2), 0.012, 0.05, nrm(mad(UP, f.R, io * 0.25)), {
      mat: MAT.IRON,
      cl: CL.DETAIL,
      s,
      flex,
      track: !br,
      small: 1,
    });
    const n = mul(f.R, io);
    for (const d of [-0.22, -0.075, 0.075, 0.22])
      W.part(SHAPE.NUT, MAT.IRON, mad(mad(c, f.T, d), n, 0.011), n, UP, 0.03, 0.024, 0.024, {
        cl: CL.TINY,
        s,
        flex,
        track: !br,
      });
  }
}

//
export const foulAt = (s, line = [-1e4, 1e4]) =>
  Math.min(
    1,
    0.5 * noise1(s * 0.04 + 3) +
      0.5 * noise1(s * 0.31 + 7) +
      0.5 * (1 - sstep(10, 80, Math.min(s - line[0], line[1] - s))),
  );
//
const spill = (s, sd) => {
  const o = sd < 0 ? 91 : 13;
  return (
    clamp((noise1(s * 0.17 + o) - 0.3) * 2.2) * 0.55 +
    clamp((noise1(s * 0.8 + o) - 0.4) * 2.5) * 0.3 +
    0.25 * noise1(s * 2.3 + o)
  );
};
function bedAt(f, g, l, s, wall) {
  if (wall && Math.abs(l) < 2.8) g = Math.max(g, -FORMATION_DROP + 0.02);
  const base = wall ? Math.max(g, -FORMATION_DROP) : clamp(g, -FORMATION_DROP - 1.0, -FORMATION_DROP + 0.12);
  let y = ballastY(l, s),
    cess = 0;
  if (y < base + 0.05) {
    cess = clamp((base + 0.05 - y) / 0.14);
  }
  return { y, base, cess };
}
function ballastRun(W, M, a, b, lod, opts) {
  const site = W.site,
    step = [0.4, 2.5, 10][lod],
    B = BALLAST_HALF,
    S = SHOULDER;
  const half =
    lod === 0
      ? [0.4, 0.8, 1.15, 1.35, S + 0.05, S + 0.22, S + 0.4, B - 0.05, B + 0.2, B + 0.6, B + 1.1, B + 1.7]
      : lod === 1
        ? [0.5, 1.25, S, S + 0.3, B - 0.02, B + 0.5, B + 1.5]
        : [1.28, S, B + 0.05, B + 0.6];
  const cols = [
      ...half
        .slice()
        .reverse()
        .map((v) => -v),
      ...(lod ? [] : [0]),
      ...half,
    ],
    E = half[half.length - 1] - 0.01;
  const n = Math.max(1, Math.ceil((b - a) / step - 1e-6)),
    grid = [];
  for (let i = 0; i <= n; i++) {
    const s = a + ((b - a) * i) / n,
      f = site.F(s),
      foul = Math.min(1, foulAt(s, opts.line) + (opts.foul?.(s) || 0));
    const sp = [spill(s, -1), spill(s, 1)];
    for (const l0 of cols) {
      const sd = l0 < 0 ? -1 : 1,
        outer = sstep(S, B + 0.3, Math.abs(l0));
      const l = l0 + sd * outer * (sp[sd > 0 ? 1 : 0] - 0.25) * 0.9,
        al = Math.abs(l),
        q = lr(f, l);
      let g = site.gh(q[0], q[2]) - f.p[1];
      const wall = opts.walled && opts.walled(s, sd);
      if (wall && al < 2.9) g = Math.max(g, -FORMATION_DROP + 0.02);
      let { y, base, cess } = bedAt(f, g, l - sd * outer * (sp[sd > 0 ? 1 : 0] - 0.3) * 0.4, s, wall);
      y += lod > 0 ? 0.012 : 0;
      const other = opts.beside?.(s, l);
      //
      const lift = 0.04 + lod * 0.05;
      if ((y < base + lift && cess > 0) || y < base) y = (wall || g < base - 0.01 ? base : g) + lift;
      if (Math.abs(l0) > B) cess = Math.max(cess, clamp((Math.abs(l0) - B) / (E - B)));
      else cess *= 0.4;
      if (other) cess *= 0.2;
      if (Math.abs(l0) > E) {
        y -= 0.01;
        cess = 1;
      }
      if (g < base - 0.05 && al > B - 0.1) y = Math.min(y, Math.max(g, base - 3)) - 0.1;
      const e = clamp((al - S) / (B - S));
      const sl = al > S && cess < 0.2 ? sd * SLOPE : 0;
      let nn = nrm([f.R[0] * sl, 1, f.R[2] * sl]);
      if (cess > 0.1 && site.T.normalAt) nn = Array.from(site.T.normalAt(q[0], q[2]));
      grid.push(M.vert([q[0], f.p[1] + y, q[2]], nn, s, l, [MAT.BALLAST, e, foul, cess], [1, lod === 2 ? 1 : 0, 0]));
    }
  }
  emitGrid(M, grid, n, cols.length - 1, UP);
}

/*                                                           */
function pebbles(W, opts) {
  const site = W.site,
    R = rng(4242),
    px = seen(),
    [L0, L1] = opts.line,
    B = BALLAST_HALF,
    skipTie = opts.skipTie || (() => false);
  const max = opts.ref ? 90000 : opts.fine ? 32000 : 30000,
    rate = opts.ref ? 2.6 : opts.fine ? 1.2 : 1;
  const cells = [];
  for (let s = Math.floor(L0); s < L1; s++) {
    if (s > opts.ballastGap[0] - 1 && s < opts.ballastGap[1] + 1) continue;
    if (ascentGap(s)) continue;
    for (const l of [-2.2, -1.2, 0, 1.2, 2.2]) {
      const k = px(site.P(s + 0.5, l, -0.3), 0.05);
      if (k > (opts.ref ? 3.5 : 5)) cells.push({ s, l, k });
    }
  }
  cells.sort((a, b) => b.k - a.k);
  let count = 0;
  for (const c of cells) {
    if (count > max) break;
    const f = site.F(c.s + 0.5),
      w = c.l === 0 ? 0.7 : 0.5,
      n = Math.round(w * 2 * (Math.abs(c.l) > 2 ? 110 : 150) * rate * clamp(c.k / 10, 0.4, 1));
    for (let i = 0; i < n; i++) {
      let s = c.s + R(),
        al = Math.abs(c.l) > 2 ? 1.7 + Math.pow(R(), 1.3) * 1.9 : Math.abs(c.l + R.s(w)),
        l = c.l === 0 ? R.s(w) : Math.sign(c.l) * al;
      if (skipTie(s) && al < 1.6) continue;
      //
      let lean = 0;
      if (al < 1.8) {
        const i0 = Math.round(s / PITCH);
        let hit = false;
        for (let k = i0 - 1; k <= i0 + 1; k++) {
          const t = opts.ties.get(k);
          if (!t) continue;
          const du = s - t.s - t.yaw * (l - t.off),
            dl = l - t.off,
            gu = Math.abs(du) - t.hw,
            gl = Math.abs(dl) - t.end;
          if (Math.max(gu, gl) > 0.01) continue;
          if (hit || (c.l === 0 && R() < 0.6)) {
            hit = true;
            lean = 0;
            break;
          }
          hit = true;
          lean = 0.4 + 0.6 * noise1(t.s * 1.9 + l * 2.7);
          if (gl > -0.25 && gl > gu - 0.1) {
            l = t.off + Math.sign(dl) * (t.end + 0.012 + R() * 0.1);
            al = Math.abs(l);
            lean *= 1.4;
          } else s += Math.sign(du || 1) * (0.012 + R() * 0.05 - gu);
        }
        if (hit && !lean) continue;
      }
      const q = [f.p[0] + f.H[0] * (s - f.s) + f.R[0] * l, 0, f.p[2] + f.H[2] * (s - f.s) + f.R[2] * l];
      const rail = f.p[1] + (f.T[1] / Math.hypot(f.T[0], f.T[2])) * (s - f.s),
        g = site.gh(q[0], q[2]) - rail;
      const wall = opts.walled && opts.walled(s, l < 0 ? -1 : 1);
      const bd = bedAt(f, g, l, s, wall);
      if ((bd.y < bd.base && wall) || (al > 1.6 && g < bd.base - 0.1)) continue;
      const spillK = al > B - 0.1 ? clamp(1 - (al - B + 0.1) / (0.6 + 2.0 * spill(s, l))) : 1;
      if (R() > spillK * (0.3 + 0.9 * noise1(s * 2.3 + l * 3))) continue;
      const y = rail + Math.max(bd.y, al > 1.5 ? g + 0.0 : bd.y);
      //
      const r =
        (0.021 + 0.016 * R() ** 1.4 + (al > 1.8 ? 0.01 * R() : 0)) * (R() < 0.04 ? 1.35 : 1) * (opts.fine ? 1.3 : 1);
      const ang = R() * 6.283,
        ax = nrm([Math.cos(ang), R.s(0.5), Math.sin(ang)]);
      W.part(
        SHAPE.PEBBLE,
        MAT.BALLAST,
        [q[0] - ax[0] * r, y + r * 0.15 + 0.018 * lean - ax[1] * r, q[2] - ax[2] * r],
        ax,
        [R.s(0.5), 1, R.s(0.5)],
        r * 2.2,
        r * 0.75,
        r,
        {
          cl: CL.TINY,
          keep: [0.085, 0.9],
          s,
          track: true,
          shadow: false,
          gnd: y - r * 0.3 + 0.02 * lean,
          lat: l,
          foul: foulAt(s, opts.line),
          edge: clamp((al - SHOULDER) / (B - SHOULDER)) * 0.8,
          seed: R(),
        },
      );
      count++;
    }
  }
}
