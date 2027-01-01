import { TAU, clamp, sat, lerp, sstep, rng, Out, wrapA, TOPV, FADE, tagWord, C_UPPER, un8 } from './bole-util.js';
import { Stem, form, burl, knot, bake, emit } from './bole-gen.js';
import { layout, carve } from './bole-crust.js';
import { slab, curl, flap, stub } from './bole-parts.js';
import { root, sheet, plaster, lump, scar } from './bole-bold.js';

export const on = true;

export const hierarchy = { errorScale: 1.5, dropSmall: 0.25 };

export const limit = 0.012;

export const BOLD = 1.0;

const LOOKS = {
  mature3: {
    err: 1.6,
    bold: 1.0,
    face: [0.13, -0.93, -1.85, 3.1],
    crust: 1.15,
    burl: [1, 2.3, 0.9],
    scar: 1,
    stubs: 2,
    curls: 1.0,
    q: 1.15,
  },
  mature5: {
    err: 1.7,
    bold: 1.0,
    face: [-2.92, 2.06],
    crust: 1.1,
    burl: [-1, 1.75, 1.1],
    stubs: 1,
    curls: 1.0,
    q: 1.2,
    girth: 1.6,
  },
  pole2: {
    err: 1.3,
    bold: 0.8,
    face: [-1.5, -0.88, 2.4, -0.74],
    crust: 1.15,
    burl: [-1, 0.95, 0.75],
    stubs: 1,
    curls: 1.0,
    q: 1.05,
    wander: 1.2,
  },
  clump1: {
    err: 1.2,
    bold: 0.9,
    clump: 1,
    face: [1.74, 1.06],
    crust: 1.05,
    burl: [1, 2.6, 0.85],
    scar: 1,
    stubs: 1,
    curls: 0.9,
    q: 1.0,
    girth: 1.35,
    wander: 1.2,
  },
  clump2: {
    err: 1.3,
    bold: 0.9,
    clump: 1,
    face: [-0.31, 1.45, 2.39],
    crust: 1.0,
    scar: 1,
    stubs: 1,
    curls: 0.9,
    q: 1.05,
    girth: 1.3,
  },
  veteran2: {
    err: 1.2,
    bold: 1.0,
    face: [2.58, 2.18, -1.5, -0.84],
    crust: 1.1,
    burl: [-1, 1.35, 1.15],
    scar: 1,
    stubs: 2,
    curls: 1.0,
    q: 1.05,
    girth: 1.2,
  },
  mature1: {
    err: 1.2,
    bold: 0.8,
    face: [2.51, -2.9, 0.8],
    crust: 1.0,
    plain: 1,
    stubs: 1,
    curls: 1.0,
    q: 1.0,
    wander: 1.2,
  },
  mature2: {
    err: 1.2,
    bold: 0.75,
    face: [1.98, -2.66, -1.84],
    crust: 1.0,
    burl: [1, 1.2, 1.2],
    stubs: 1,
    curls: 0.8,
    q: 1.05,
    girth: 1.8,
  },
  mature6: {
    err: 1.4,
    bold: 1.0,
    face: [-2.35, -0.6, -1.26],
    crust: 1.15,
    burl: [-1, 2.1, 1.0],
    stubs: 2,
    curls: 1.1,
    q: 1.1,
  },
  downy: { err: 1.2, bold: 0.8, face: [0.86, -1.0, 1.39], crust: 1.05, plain: 1, stubs: 1, curls: 0.9, q: 1.0 },
  pole1: {
    err: 1.1,
    bold: 0.5,
    face: [-2.41, 1.49, 1.95],
    crust: 0.9,
    plain: 1,
    stubs: 1,
    curls: 0.8,
    q: 0.9,
    wander: 1.1,
  },
  pole3: {
    err: 1.1,
    bold: 0.5,
    face: [2.38, 1.23, 1.7],
    crust: 0.8,
    plain: 1,
    stubs: 1,
    curls: 0.8,
    q: 0.9,
    wander: 1.2,
  },
};
export const ONLY = null;
export const wants = (info) => !!LOOKS[info.name] && (!ONLY || ONLY.includes(info.name));

export function config(l, look, info, si = 0) {
  const r0 = l.r0,
    g = look.girth || 1,
    age = sat((r0 - 0.04) / 0.1),
    sg = Math.sqrt(g);
  const k = clamp(r0 / 0.09, 0.7, 1.8),
    bold = (look.bold || 0) * BOLD;
  const own = [1, 0.75, 1.2][si % 3];
  const crustH = Math.min(1.6, clamp(0.18 + (r0 - 0.03) * 9.5, 0.28, 1.4) * look.crust * own);
  const du = clamp(0.005 + r0 * 0.025, 0.006, 0.0095) / sg / look.q;
  const top = Math.min(look.top || 5.0, l.p[l.p.length - 1][1] - 0.5);
  const fineTop = Math.min(3.6, crustH * 1.5 + 0.2);
  return {
    k,
    g,
    bold,
    top,
    fadeLen: FADE,
    y0: -0.12,
    ground: 0.05,
    du,
    face: look.face[0],
    rowAt: (y) => (y < fineTop ? 0.012 : y < 3.8 ? 0.015 : 0.028) / look.q,
    wander: (look.wander || 1.0) * (1 + 0.2 * bold),
    roots: r0 > 0.07 ? 5 : 4,
    flare: ((0.8 + 0.3 * age) / g) * (look.clump ? 0.75 : 1) * (1 + 0.6 * bold),
    crustH,
    reach: 1.8,
    flank: 0.35,
    plateW: ((0.028 + r0 * 0.4) * (1 + 0.35 * bold)) / sg,
    aspect: 2.6 * sg,
    depth: ((0.016 + r0 * 0.17) * (1 + 0.5 * bold)) / Math.sqrt(sg),
    fissW: ((0.01 + r0 * 0.09) * (1 + 0.6 * bold)) / sg,
    bevel: 0.004 + r0 * 0.02,
    under: (0.005 + r0 * 0.035) * (1 + 0.5 * bold),
    slabMin: 0.05,
    proud: 0.22,
    slabStep: 0.018 / look.q,
    slabAcross: 5,
    curlSeg: 10,
    flapLift: (0.014 + r0 * 0.1) * (1 + 0.5 * bold),
    stubSides: 8,
  };
}

function dress(S, look, si) {
  const { R, cfg, C, l, r0 } = S,
    X = (th) => ((((th / TAU) % 1) + 1) % 1) * C;
  const faces = look.face,
    yHi = Math.min(3.7, S.top - FADE - 0.2),
    sg = Math.sqrt(cfg.g);
  const pick = () => faces[Math.min(faces.length - 1, Math.floor(R() * R() * faces.length * 1.4))];
  const aim = (spread = 1.2, edge = 0) => {
    const f = pick();
    return R() < 0.15
      ? R() * TAU
      : f + (edge && R() < edge ? (R() < 0.5 ? -1 : 1) * R.r(1.15, 1.75) : R.g() * spread * 0.6);
  };
  const taken = [];
  const free = (x, y, d) =>
    taken.every((t) => {
      let dx = Math.abs(x - t[0]) % C;
      dx = Math.min(dx, C - dx);
      return Math.hypot(dx * 1.6, y - t[1]) > (d + t[2]) * 0.7;
    });
  for (const kd of l.kids) {
    const c = kd.c,
      p0 = c.p[0],
      p1 = c.p[1];
    if (p0[1] > S.top - FADE + 0.1) continue;
    const th = Math.atan2(p1[2] - p0[2], p1[0] - p0[0]),
      el = (p1[1] - p0[1]) / Math.max(1e-3, Math.hypot(p1[0] - p0[0], p1[2] - p0[2]));
    const rr = S.sampR(S.rr, p0[1]),
      y = p0[1] + Math.min(0.3, el * rr),
      x = X(th),
      cr = c.r[0];
    if (c.leader) {
      taken.push([x, p0[1] + 0.3, 0.35]);
      continue;
    }
    const w = Math.min(C * 0.13, Math.max(cr * 1.3, 0.018) / sg);
    knot(S, x, y, w, w * 1.1 * cfg.g, r0 * 0.16, { stub: 1, brow: R.r(0.6, 1.1) });
    taken.push([x, y, w * 2]);
    if (c.stub && S.ownStubs.has(c)) {
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]),
        ox = S.sampR(S.wx, y),
        oz = S.sampR(S.wz, y);
      stub(
        S,
        x,
        y,
        c.p.map((p) => [p[0] + ox, p[1], p[2] + oz]),
        Math.max(cr, 0.014) * 1.15,
        Math.max(c.r[c.r.length - 1], 0.01),
        { emerge: clamp(rr / (len * 2), 0.1, 0.6) },
      );
    }
  }
  const yLo = Math.min(1.3, cfg.crustH * 0.6 + 0.3);
  if (look.burl && !si) {
    const [sd, y, sz] = look.burl,
      x = X(faces[0] + sd * R.r(1.05, 1.3));
    const w = Math.min(C * 0.2, r0 * 0.78 * (1 + 0.35 * cfg.bold) * sz);
    burl(S, x, y, w, w * R.r(1.1, 1.4) * cfg.g, (r0 * 0.55 * (1 + 0.7 * cfg.bold) * sz) / (sg * Math.sqrt(sg)));
    taken.push([x, y, w * 1.8]);
  }
  if (look.scar && si === (look.clump ? 1 : 0)) {
    const sd = look.burl ? -look.burl[0] : 1,
      x = X(faces[0] + sd * R.r(0.3, 0.7)),
      y = R.r(1.5, 2.3),
      len = R.r(0.45, 0.7);
    scar(S, x, y, len, (0.015 + r0 * 0.3) / sg, 0.012 + r0 * 0.12, sd);
    taken.push([x, y, len * 0.5]);
  }
  let side = R() < 0.5 ? -1 : 1;
  const ns = si || look.plain ? Math.max(0, look.stubs - 1) : look.stubs;
  for (let s = 0, tries = 0; s < ns && tries < 40; tries++) {
    const f = faces[s % Math.min(2, faces.length)],
      th = f + side * R.r(1.1, 1.9),
      x = X(th);
    const y = lerp(yLo + 0.1, yHi - 0.3, (s + R.r(0.1, 0.9)) / ns);
    if (!free(x, y, 0.18)) continue;
    side = -side;
    const cr = clamp(r0 * R.r(0.18, 0.26), 0.014, 0.04),
      len = ((0.06 + r0 * 1.0) * R.r(0.6, 1.3)) / sg,
      el = R.r(0.3, 0.8);
    knot(S, x, y, Math.min(C * 0.11, (cr * 1.5) / sg), cr * 1.6 * sg, r0 * 0.18, {
      stub: 1,
      brow: R.r(0.6, 1.1),
      drop: R.r(0.6, 1.0),
    });
    const rr = S.samp(S.rad, x, y),
      c0 = [S.sampR(S.cx, y), y - Math.tan(el) * rr, S.sampR(S.cz, y)];
    const d = [Math.cos(th) * Math.cos(el), Math.sin(el), Math.sin(th) * Math.cos(el)],
      L1 = rr / Math.cos(el);
    const bend = R.r(-0.3, 0.3),
      p1 = c0.map((v, a) => v + d[a] * L1),
      d2 = [Math.cos(th + bend) * Math.cos(el), Math.sin(el + R.r(-0.2, 0.25)), Math.sin(th + bend) * Math.cos(el)];
    const p2 = p1.map((v, a) => v + d2[a] * len * 0.5),
      p3 = p2.map((v, a) => v + d[a] * len * 0.5);
    stub(S, x, y, [c0, p1, p2, p3], cr, cr * 0.7, { emerge: L1 / (L1 + len) });
    (S.stubs ||= []).push({ x, y, p1, p3, cr });
    taken.push([x, y, 0.15]);
    s++;
  }
  const nk = look.plain ? 2 : Math.round(2 + 1.5 * cfg.k);
  let placed = 0,
    cl = R.r(yLo, yHi);
  for (let t = 0; t < 120 && placed < nk; t++) {
    const big = placed < (look.plain ? 0 : 2);
    if (R() < 0.35) cl = R.r(yLo, yHi);
    const x = X(
      big ? faces[placed % Math.min(2, faces.length)] + (placed % 2 ? -1 : 1) * R.r(1.0, 1.7) : aim(1.3, 0.3),
    );
    const y = big ? lerp(yLo, yHi - 0.1, (placed + R()) / 2) : clamp(cl + R.g() * 0.5, 0.6, yHi);
    const w = Math.min(C * 0.13, ((0.012 + r0 * 0.2) / sg) * (big ? R.r(1.0, 1.25) : R.r(0.6, 0.9)));
    if (!free(x, y, w * 3)) continue;
    knot(S, x, y, w, w * R.r(0.8, 1.2) * cfg.g, r0 * (big ? R.r(0.18, 0.24) * (1 + 0.4 * cfg.bold) : 0.1), {
      brow: !big && R() < 0.35 ? 0.2 : R.r(0.6, 1.2),
      drop: R.r(0.6, 1.1),
    });
    taken.push([x, y, w * 2.5]);
    placed++;
  }
  S.taken = taken;
  S.free = free;
  S.aim = aim;
  S.X = X;
}

function peel(S, look) {
  const { R, cfg, C, r0 } = S,
    yHi = Math.min(3.8, S.top - FADE - 0.15),
    sc = 0.8 + 0.5 * cfg.k;
  let nf = 0;
  const want = Math.round(1.5 * cfg.k * look.curls);
  for (let t = 0; t < 80 && nf < want; t++) {
    const k = R.i(0, S.K - 1),
      y = R.r(cfg.crustH * 0.7, S.crustTop - 0.2),
      x = S.seam(k, y),
      cv = S.cover(x, y);
    if (cv > 0.1 || S.open(k, y) < 0.5 || S.samp(S.bed, x, y) > 0.3) continue;
    flap(S, x, y, R.r(0.12, 0.3) * sc, Math.min(S.cw * 0.8, R.r(0.03, 0.055) * sc), R() < 0.5 ? 1 : -1);
    nf++;
  }
  const groups = look.plain ? 1 : 1 + (look.curls > 1 ? 1 : 0),
    yLo = Math.min(1.7, cfg.crustH * 0.9 + 0.2);
  let side = R() < 0.5 ? -1 : 1;
  for (let gI = 0; gI < groups; gI++) {
    const f = look.face[gI % Math.min(2, look.face.length)];
    const gy = lerp(yLo, yHi - 0.3, (gI + R.r(0.1, 0.8)) / groups),
      gx = S.X(f + side * R.r(1.0, 1.5));
    const n = R.i(1, 2),
      dir = side;
    side = R() < 0.7 ? -side : side;
    let y = gy;
    for (let c = 0; c < n; c++) {
      const big = c === 0,
        len = Math.min(C * 0.45, (big ? R.r(0.11, 0.16) : R.r(0.06, 0.1)) * sc),
        hgt = (big ? R.r(0.07, 0.12) : R.r(0.035, 0.06)) * sc;
      const x = gx + R.g() * 0.02;
      if (y < yHi && S.samp(S.dark, x, y) < 0.4 && S.samp(S.burlF, x, y) < 0.1 && S.samp(S.knotF, x, y) < 0.3)
        curl(S, x, y, len / Math.sqrt(cfg.g), hgt, dir, {
          roll: big ? R.r(2.5, 4.5) : R.r(2.5, 5),
          lift: R.r(0.5, 0.85),
        });
      y += hgt + R.r(0.02, 0.12);
    }
  }
}

function bolden(S, look, si) {
  const { R, cfg, C, r0, X } = S,
    b = cfg.bold,
    f = look.face[0],
    sg = Math.sqrt(cfg.g);
  if (b <= 0) return;
  const wind = f + 1.0;
  if (!si && !look.clump)
    for (const r of S.roots) {
      const th = (r.x / C) * TAU,
        rel = wrapA(th - f);
      if (Math.abs(rel) > 2.4) continue;
      const len = (((0.06 + r0 * 1.3) * b * R.r(0.7, 1.2)) / cfg.g) * (look.clump ? 0.7 : 1),
        rr = r0 * R.r(0.45, 0.6);
      const cr = root(S, r.x, len, rr);
      if (R() < 0.4) {
        const p = cr[5],
          q = cr[8];
        lump(
          S,
          [p[0], p[1] - rr * 0.3, p[2]],
          [q[0] - p[0], (q[1] - p[1]) * 0.7, q[2] - p[2]],
          rr * 1.6,
          rr * 0.8,
          rr * 0.6 * cfg.g,
          r.x,
          0.2,
        );
      }
    }
  const ns = look.plain ? 0 : Math.round((si ? 1.2 : 2.4) * b),
    yLo = Math.min(1.5, cfg.crustH * 0.9 + 0.25),
    yHi = Math.min(3.0, S.top - 1.2);
  let side = R() < 0.5 ? -1 : 1;
  const yc = R.r(yLo + 0.2, yHi - 0.3);
  for (let s = 0; s < ns; s++) {
    const y = clamp(yc + (s - (ns - 1) / 2) * R.r(0.35, 0.7), yLo, yHi),
      x = X(f + side * R.r(0.85, 1.15));
    const len = Math.min(0.34, (0.1 + r0 * 1.6) * b * R.r(0.85, 1.15)) / cfg.g,
      hgt = Math.min(0.2, (0.06 + r0 * 0.9) * b * R.r(0.8, 1.25));
    if (S.samp(S.burlF, x, y) < 0.1 && S.samp(S.burlF, x + side * len * 0.5, y) < 0.1) sheet(S, x, y, len, hgt, side);
    if (R() < 0.6) side = -side;
  }
  const wx = X(wind),
    np = Math.round(2 * b + 0.2);
  for (let s = 0; s < np; s++) {
    const y = s === 0 ? R.r(0.25, 0.4) : R.r(0.7, 2.2),
      h = (s === 0 ? 0.24 : R.r(0.1, 0.2)) * (0.6 + 0.5 * b);
    plaster(
      S,
      wx + R.g() * C * 0.05,
      y,
      Math.min(C * 0.11, (0.025 + r0 * 0.45) * R.r(0.7, 1.1)),
      h,
      ((0.018 + r0 * 0.2) * b) / sg,
    );
  }
  for (const u of S.burls || []) {
    plaster(S, u.x, u.y + u.h * 0.85, u.w * 0.5, u.h * 0.22, u.rise * 0.2);
  }
  for (const s of S.stubs || []) {
    if (R() < 0.3) continue;
    const c = s.p1.map((v, a) => lerp(v, s.p3[a], 0.45) + (a === 1 ? s.cr * 0.8 : 0)),
      d = s.p3.map((v, a) => v - s.p1[a]),
      L = Math.hypot(d[0], d[2]);
    lump(S, c, d, L * 0.45, s.cr * 1.0, s.cr * 0.8 * cfg.g, s.x, s.y);
  }
}

export function buildStem(info, l, o, look, si, ownStubs) {
  const cfg = config(l, look, info, si);
  const S = new Stem(info, l, o, cfg, Math.floor(l.seed * 1e6) + 101);
  S.ownStubs = ownStubs;
  cfg.vOff = TOPV - S.ss[S.nv - 1];
  form(S);
  dress(S, look, si);
  layout(S);
  carve(S);
  for (const p of S.plates) slab(S, p);
  peel(S, look);
  bolden(S, look, si);
  for (let j = 0; j < S.nv; j++) {
    const f = S.fade(S.ys[j]);
    if (f >= 1) continue;
    for (let i = 0; i < S.nu; i++) {
      const q = j * S.nu + i;
      S.rad[q] = lerp(S.rad0[q], S.rad[q], f);
      S.h[q] *= f;
    }
  }
  bake(S);
  return S;
}

export function source(base, info) {
  const look = LOOKS[info.name || info.spec.name];
  if (!look) return null;
  hierarchy.errorScale = look.err;
  const out = new Out(1 << 17);
  const stems = info.limbs.filter((e) => e.l.stem);
  const own = new Set();
  for (const { l } of stems) {
    const top = config(l, look, info).top;
    for (const k of l.kids) if (k.c.stub && k.c.p[0][1] < top - FADE - 0.2) own.add(k.c);
  }
  const built = stems.map(({ l, o }, si) => buildStem(info, l, o, look, si, own));
  for (const S of built) emit(S, out);
  // the rest of the tree from the old mesher; stems continue above the dense part
  const rest = info.mesh((l, o) =>
    own.has(l)
      ? null
      : l.leader && l.p[0][1] < 6
        ? { ...o, sides: 20, fine: 0.05, fineTop: 7 }
        : !l.stem && !l.leader && l.p[0][1] < 6
          ? { ...o, sides: Math.max(o.sides, 8) }
          : o,
  );
  const U = new Uint32Array(rest.v.buffer, rest.v.byteOffset, rest.v.length),
    F = rest.v;
  const b8 = (w, k) => ((w >>> (k * 8)) & 255) / 255;
  const carry = (v, off) => {
    const k = out.copy(U, v),
      m0 = U[v * 8 + 6],
      m1 = U[v * 8 + 7];
    out.f[k * 8 + 5] += off;
    out.u[k * 8 + 6] = un8(1, b8(m0, 0), 0, b8(m0, 3));
    out.u[k * 8 + 7] = tagWord(C_UPPER, 0, (m1 >>> 8) & 255, (m1 >>> 16) & 255);
    return k;
  };
  for (const r of rest.ranges) {
    const S = built.find((s) => s.l === r.l);
    if (!S) {
      const b = out.n,
        lead = r.l.leader && r.l.p[0][1] < 7 && (U[r.v0 * 8 + 7] & 255) === 0;
      const off = lead ? TOPV - 5.0 + r.l.p[0][1] : 0;
      for (let v = r.v0; v < r.v1; v++) lead ? carry(v, off) : out.copy(U, v);
      for (let t = r.i0; t < r.i1; t += 3)
        out.tri(rest.i[t] - r.v0 + b, rest.i[t + 1] - r.v0 + b, rest.i[t + 2] - r.v0 + b);
      continue;
    }
    const W = r.o.sides + 1;
    let q0 = r.v0;
    while (q0 + W < r.v1 && F[q0 * 8 + 1] < S.top + 0.02) q0 += W;
    const b = out.n;
    for (let v = q0; v < r.v1; v++) carry(v, S.cfg.vOff);
    const skip = ((q0 - r.v0) / W) * r.o.sides * 6;
    for (let t = r.i0 + skip; t < r.i1; t += 3)
      out.tri(rest.i[t] - q0 + b, rest.i[t + 1] - q0 + b, rest.i[t + 2] - q0 + b);
    const j = S.nv - 1,
      ring = out.n,
      step = Math.max(1, Math.round(S.nu / r.o.sides)),
      m = [];
    for (let i = 0; i <= S.nu; i += step) m.push(Math.min(i, S.nu));
    if (m[m.length - 1] !== S.nu) m.push(S.nu);
    for (const i of m) {
      const ii = i % S.nu,
        rad = S.rad[j * S.nu + ii],
        src = q0 + Math.round((i / S.nu) * r.o.sides);
      const k = carry(src, 0);
      out.f[k * 8] = S.cx[j] + S.cos[ii] * rad;
      out.f[k * 8 + 1] = S.ys[j] - 0.01;
      out.f[k * 8 + 2] = S.cz[j] + S.sin[ii] * rad;
      out.f[k * 8 + 4] = i / S.nu;
      out.f[k * 8 + 5] = S.ss[j] + S.cfg.vOff;
    }
    let a = 0,
      c = 0;
    const na = m.length - 1,
      nc = r.o.sides;
    while (a < na || c < nc) {
      const ua = a < na ? m[a + 1] / S.nu : 2,
        uc = c < nc ? (c + 1) / nc : 2;
      if (ua <= uc) {
        out.tri(ring + a, b + c, ring + a + 1);
        a++;
      } else {
        out.tri(ring + a, b + c, b + c + 1);
        c++;
      }
    }
  }
  globalThis.__boleBuilt && globalThis.__boleBuilt.push(...built);
  return out.done();
}
export { baked } from './bole-baked.js'; // added by bake.mjs
