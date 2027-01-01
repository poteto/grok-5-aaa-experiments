import {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  norm,
  mix3,
  anyPerp,
  makeRng,
  rotateAxis,
  UP,
  TAU,
  GOLD,
  clamp,
  mix,
  ss,
  noise,
} from './plants-flora.js';
import {
  packer,
  seekPost,
  used,
  room,
  stalk,
  lodTris,
  normOr,
  rej,
  jit3,
  NVAR,
  leafForm,
  ctx,
  startCount,
  node,
  setupKeep,
  clearOut,
  grad,
  emitLeaf,
  leafTip,
  stem,
  tubeTris,
  path3,
  smoothPath,
  swag,
  thin,
  rope,
  hostInfo,
  unionHost,
  cylSupport,
  seekWall,
  wallSupport,
  field,
  fit,
  leafLook,
} from './plants-climbform-core.js';
import { costOf } from './plants-cat.js';
const DOWN = [0, -1, 0];
const len = (v) => Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
const dist = (a, b) => {
  const x = a[0] - b[0],
    y = a[1] - b[1],
    z = a[2] - b[2];
  return Math.sqrt(x * x + y * y + z * z);
};
const WOOD = [0.115, 0.085, 0.06],
  WOOD2 = [0.095, 0.075, 0.055],
  GREENW = [0.06, 0.075, 0.035],
  PCOL = [0.05, 0.068, 0.026];
function begin(B, S, name) {
  const C = ctx(B, S, costOf(name, S.h || 2, S.q ?? 0.5));
  startCount(C);
  C.K = makeRng(((S.seed | 0) * 7919 + name.length * 131) >>> 0 || 3);
  C.segs = C.cap > 30000 ? 6 : C.cap > 10000 ? 5 : 4;
  if (C.cap > 15000) room(C.leaf, Math.ceil(C.cap * 0.75), Math.ceil(C.cap * 3.1));
  return C;
}
const pick = (C, shape, lod) => leafForm(shape, lod, Math.floor(C.R() * NVAR));
function strand(pts, o) {
  const P = path3(pts),
    w0 = o.w0 ?? 0,
    w1 = o.w1 ?? 0.1;
  const st = { P, w0, w1, wf: o.wf || ((t) => mix(w0, w1, t)), parent: -1, col: GREENW, ...o, id: -1 };
  st.wAt = (s) => st.wf(clamp(s / (P.L || 1)));
  return st;
}
function strandGeom(C, st) {
  if (st.hide) return 0;
  const woody = st.r0 > 0.012,
    seg = st.seg || (woody ? C.segs : 3);
  const step = st.step || (woody ? mix(0.22, 0.09, C.q) : mix(0.25, 0.13, C.q));
  const pts = st.P.L > 1e-4 ? st.P.sub(0, st.P.L, step) : null;
  st.gp = pts;
  st.gs = seg;
  return pts ? tubeTris(pts.length, seg) : 0;
}
function emitStrand(C, st) {
  if (st.hide) {
    st.id = node(C, 0, 'stem', thin(st.P.pts, 6), { r: [st.r0, st.r1] });
    return;
  }
  if (!st.gp) {
    st.id = typeof st.parent === 'object' ? st.parent.id : st.parent;
    return;
  }
  const par = typeof st.parent === 'number' ? st.parent : st.parent.id;
  st.id = st.nonode ? (C.B.bind(par), par) : node(C, par, 'stem', thin(st.gp, 8), { r: [st.r0, st.r1] });
  const L = st.P.L,
    knot = st.knot || 0,
    sd = C.R() * 50,
    r0 = st.r0,
    r1 = st.r1;
  const rf = (t) => {
    let r = mix(r0, r1, t ** 0.8);
    if (knot)
      r *=
        1 + knot * (noise(t * L * 9 + sd, 1.5, 5) - 0.5) * 2 + knot * 0.5 * Math.max(0, Math.sin(t * L * 38 + sd)) ** 6;
    if (st.loop) r = mix(r0, r1, Math.sin(Math.PI * t));
    else if (t > 0.85) r *= mix(1, 0.5, (t - 0.85) / 0.15);
    if (st.flare) r *= 1 + st.flare * Math.exp((-t * L) / 0.15);
    return r;
  };
  stem(C, C.bark, st.gp, rf, st.gs, st.wf, {
    col: st.col,
    col2: st.col2 || st.col,
    cmix: st.cmix,
    ex: [st.r0 > 0.014 ? 0 : 3, st.moss ?? 0, 0.1 + 0.25 * C.moist, C.R()],
    bump: st.bump,
  });
}
function build(C, strands, cands, o) {
  let sc = 0;
  const share = o.share;
  for (const s of strands) sc += strandGeom(C, s);
  for (let it = 0; it < 4 && sc > C.cap * share; it++) {
    sc = 0;
    for (const s of strands) {
      s.step = (s.step || (s.r0 > 0.012 ? mix(0.22, 0.09, C.q) : mix(0.25, 0.13, C.q))) * 1.5;
      if (it > 1) s.seg = Math.max(3, s.gs - 1);
      sc += strandGeom(C, s);
    }
  }
  const seat = C.q < 0.8;
  for (const c of cands)
    if (c.free && seat && c.pet) {
      c.pet = false;
      c.p = c.st.P.at(c.s);
    }
  const petN = (c) => (!c.pet ? 0 : c.L > 0.24 && C.q > 0.85 ? 3 : c.L > 0.16 && C.q > 0.3 ? 2 : c.L > 0.18 ? 1 : 0.5);
  const petCost = (c) => petN(c) * 6;
  const F = fit(cands, (C.cap - sc) * (o.fill ?? 0.98), o.want, o.lo, o.hi, petCost);
  room(C.leaf, Math.ceil(F.sum * 0.8) + 64, Math.ceil(F.sum) * 3 + 64);
  room(C.bark, Math.ceil(sc * 1.3) + 2000, Math.ceil(sc) * 4 + 6000);
  for (const s of strands) emitStrand(C, s);
  const grow = Math.min(1.2, (1 / Math.max(F.frac, 0.3)) ** 0.38);
  const by = new Map();
  for (const c of F.list) {
    let l = c.st.list;
    if (!l) {
      l = c.st.list = [];
      let g = by.get(c.st.id);
      if (!g) by.set(c.st.id, (g = []));
      g.push(l);
    }
    l.push(c);
  }
  const bigs = F.list
    .filter((c) => c.big)
    .sort((a, b) => b.L - a.L)
    .slice(0, Math.max(0, Math.min(o.bigNodes ?? 20, C.maxNodes - C.B.nodes.length)));
  const bigSet = new Set(bigs),
    lk = { tr: o.tr, amt: o.amt };
  for (const [id, lists] of by)
    for (const list of lists) {
      if (C.B.cur !== id) C.B.bind(id);
      for (const c of list) {
        lk.tr = c.tr ?? o.tr;
        lk.dead = c.vi !== undefined ? 0.08 : 0.2;
        const look = leafLook(C, c.base || o.base, c.age, lk);
        const form = c.vi !== undefined ? leafForm(c.shape, c.lod, c.vi) : pick(C, c.shape, c.lod),
          L = c.L * (c.vi !== undefined ? Math.min(grow, 1.05) : grow);
        const w0 = c.st.wAt(c.s);
        let w = w0;
        if (c.shade && look.dmg < 0.9) look.col = scale(look.col, c.shade);
        const lf = {
          ...look,
          p: c.p,
          F: c.F,
          N: c.N,
          L,
          form,
          ao: c.ao ?? 0.96,
          fl: c.fl ?? 0.6,
          wk: c.wk ?? 0.02 + L * 0.12,
          lim: c.lim,
          gap: c.gap,
          floor: c.floor,
          wid: c.vi !== undefined ? 1 : 0.92 + 0.16 * C.R(),
        };
        if (o.vary && form.nv > 40 && look.dmg === 0) {
          lf.vary = o.vary * (c.vk ?? 1);
          lf.vcol = o.vcol;
        }
        if (bigSet.has(c)) {
          const tip = leafTip(lf),
            mid = mix3(c.p, tip, 0.5);
          node(C, id, 'leaf', [c.p, mid, tip], { up: c.N, w: [L * 0.15, form.hw * L, L * 0.05], fill: 0.7 });
        }
        const pn = petN(c);
        if (pn) {
          const a = c.st.P.at(c.s),
            dl = dist(a, c.p);
          w = w0 + dl * 0.05;
          const col = PCOL;
          const e = madd(c.p, c.F, 0.006),
            pr = clamp(L * 0.015, 0.0018, 0.008);
          if (pn < 1) stalk(C, a, e, pr * 1.6, col, w0, w);
          else {
            let pp = [a, e];
            if (pn > 1) {
              const k1 = madd(madd(a, UP, dl * 0.45), sub(c.p, a), 0.45);
              pp = [a];
              for (let i = 1; i < pn; i++) {
                const t = i / pn;
                pp.push(mix3(mix3(a, k1, t), mix3(k1, e, t), t));
              }
              pp.push(e);
            }
            stem(C, C.bark, pp, [pr * 1.2, pr * 0.8], 3, [w0, w], { col, ex: [3, 0, 0.2, 0.3] });
          }
        }
        lf.w = w;
        emitLeaf(C, lf);
        if (bigSet.has(c)) C.B.bind(id);
      }
    }
  return F;
}
function orient(D, U) {
  D = normOr(D, DOWN);
  let N = rej(U, D);
  if (len(N) < 0.05) N = anyPerp(D);
  return [D, norm(N)];
}
function onSurf(C, S, uv, d0, d1 = d0, cut = true) {
  const out = [],
    keep = [];
  for (let i = 0; i < uv.length; i++) {
    const [u, v, e = 0] = uv[i],
      a = S.at(u, v),
      d = mix(d0, d1, i / Math.max(1, uv.length - 1)) + e,
      p = madd(a.p, a.n, d);
    if (cut && i > 2 && (!a.ok || C.ko(p[0], p[1], p[2]) < 0)) break;
    out.push(p);
    keep.push(uv[i]);
  }
  return { pts: out, uv: keep };
}
function line2(fn, n) {
  const o = [];
  for (let i = 0; i <= n; i++) o.push(fn(i / n));
  return o;
}
function otherSupport(C, p, S, lo, hi) {
  let best = null;
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU,
      d = [Math.cos(a), 0.05, Math.sin(a)];
    if (S.cyl === false && dot(d, S.N) < 0.3) continue;
    let t = 0.35,
      prev = C.senv(p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t);
    if (prev < 0.05) continue;
    for (let k = 0; k < 30 && t < hi; k++) {
      t += Math.max(prev, 0.04);
      const q = madd(p, d, t);
      const e = C.senv(...q);
      if (S.cyl && S.hd(...q) < 0.3 && t > 0.8) break;
      if (e < 0.03) {
        if (t >= lo && C.ko(...mix3(p, q, 0.5)) > 0 && C.ko(...mix3(p, q, 0.25)) > 0 && C.ko(...mix3(p, q, 0.75)) > 0) {
          if (!best || t < best.t) best = { t, q: madd(q, d, e - 0.01) };
        }
        break;
      }
      prev = e;
    }
  }
  return best;
}

function pothos(B, S0) {
  const C = begin(B, S0, 'pothos'),
    K = C.K;
  let H = hostInfo(C),
    S;
  const good = H && H.near < Math.max(...H.r) + 1.5;
  if (good && H.kind !== 'wall' && Math.max(...H.r) > 0.01) S = cylSupport(C, H, C.h);
  else if (good && H.kind === 'wall') S = wallSupport(C, seekWall(C, 2), 1.0, C.h);
  else if ((H = seekPost(C))) S = cylSupport(C, H, C.h);
  else {
    const q = add(C.p, [0, 0.8, 0]);
    if (C.senv(...q) < 0.8 && len(rej(grad(C.senv, q, 0.1), UP)) > 0.5) S = wallSupport(C, seekWall(C, 2), 1.0, C.h);
    else {
      const r = 0.12,
        c = sub(C.p, [r, 0, 0]);
      S = cylSupport(C, { kind: 'trunk', pts: [c, add(c, [0, C.h, 0])], r: [r, r], L: C.h, s0: 0 }, C.h);
    }
  }
  let Hh = S.v1;
  for (let v = 0.3; v <= S.v1; v += 0.2) {
    const a = S.at(0, v),
      q = madd(a.p, a.n, 0.15);
    if ((!a.ok && S.cyl && !S.at(S.circ / 2, v).ok) || (C.env.roof && q[1] > C.env.roof(q[0], q[2]) - 0.25)) {
      Hh = Math.max(0.3, v - 0.2);
      break;
    }
  }
  {
    const a = S.at(0, Math.min(0.5, Hh / 2));
    C.rootProbe = madd(a.p, a.n, 0.1);
  }
  setupKeep(C, S);
  const philo = K() < 0.4,
    shape = philo ? 'philo' : 'pothos';
  const base = philo ? [0.031, 0.06, 0.022] : [0.037, 0.064, 0.019];
  const vary = philo ? 0 : clamp(K.range(0.2, 0.9) * (0.5 + C.I));
  const hr = S.cyl ? S.Rref : 0.4;
  const sizeK =
    clamp(C.r / 0.45, 0.65, 1.15) * mix(0.72, 1.15, C.age) * mix(1.08, 0.75, C.stress) * mix(1.1, 0.92, C.I);
  const Lmax =
    clamp(0.16 + 0.045 * Hh, 0.14, 0.4) *
    clamp(Hh / 1.3, 0.4, 1) *
    sizeK *
    (S.cyl ? clamp(0.75 + hr * 1.5, 0.85, 1.1) : 1);
  const halfW = S.cyl ? S.circ / 2 : Math.max(0.35, C.r * 1.3);
  const strands = [],
    cands = [];
  const g0 = C.ground(C.p[0], C.p[2]),
    rooted = C.p[1] - g0 < 0.25;
  const hand = K() < 0.8 ? 1 : -1,
    pitch = clamp(1.0 + hr * 5, 1.4, 3.0) * K.range(0.85, 1.2),
    wob = K() * 50;
  const top = Hh * K.range(0.86, 0.94);
  const spire = (v) =>
    S.cyl
      ? (hand * S.circ * v) / pitch + (noise(v * 0.9 + wob, 0.3, C.ns) - 0.5) * S.circ * 0.3
      : (noise(v * 0.7 + wob, 0.3, C.ns) - 0.5) * halfW * 1.2;
  const thick = clamp(mix(0.012, 0.034, C.age) * clamp(Hh / 4, 0.6, 1.3), 0.008, Math.max(0.009, hr * 0.17));
  const nb = clamp(Math.round(2 + C.age * 3 + (Hh > 3 ? 0.5 : 0)), 2, 5);
  const sway = (v) => 0.04 * (v / Hh);
  let main = null;
  const sink = (pts) => {
    if (rooted && pts.length) {
      const p = pts[0];
      pts.unshift([p[0], Math.min(p[1], C.ground(p[0], p[2])) - 0.06, p[2]]);
    }
    return pts;
  };
  for (let b = 0; b < nb; b++) {
    const end = b === 0 ? top : top * K.range(0.7, 1.0),
      ph = (b / nb) * TAU,
      rr = thick * (b ? K.range(0.5, 0.9) : 1);
    const stray = b === nb - 1 && nb > 2 ? K.range(0.25, 0.45) : 0,
      bw = 0.015 + thick * nb * 0.7,
      bp = K.range(0.9, 1.4);
    const n = Math.ceil(end / 0.07);
    const uv = line2((t) => {
      const v = t * end,
        a = (v / bp) * TAU + ph,
        sp = bw * (1 - 0.6 * t) * (1 + 0.8 * noise(v * 1.3 + wob, 3, 4));
      const flare = rooted ? (1 - ss(0, 0.5, v)) * (b - nb / 2) * 0.05 : 0;
      return [
        spire(v) + Math.cos(a) * sp + flare + stray * Math.sin(Math.PI * ss(0.15, 0.6, t)) * (S.cyl ? S.circ * 0.5 : 1),
        v,
        (Math.sin(a) * 0.5 + 0.5) * rr * 2.2 * (1 - 0.5 * t),
      ];
    }, n);
    const g = onSurf(C, S, uv, rr * 0.8, 0.012);
    if (g.pts.length < 3) {
      if (b === 0) {
        const g2 = onSurf(C, S, uv.slice(0, Math.max(3, n >> 2)), thick);
        g.pts = g2.pts;
      } else continue;
    }
    const wc = scale(mix3(WOOD, GREENW, 0.35 * (1 - C.age) + K() * 0.2), K.range(0.85, 1.1));
    const len0 = (end * g.pts.length) / uv.length;
    const st = strand(sink(g.pts), {
      r0: rr,
      r1: rr * 0.45,
      w0: 0,
      w1: sway(len0),
      knot: 0.18,
      flare: rooted ? 0.5 : 0,
      col: wc,
      col2: GREENW,
      cmix: (t) => ss(mix(0.3, 0.8, C.age), 1, t),
      moss: 0.3 * C.moist * C.age * (b === 0),
      step: mix(0.2, 0.06, C.q),
      bump: C.q > 0.7 ? (s, a) => 1 + 0.1 * Math.sin(a * 3 + s * 8) : null,
    });
    st.end = len0;
    strands.push(st);
    main ||= st;
  }
  if (main.end < top) Hh = Math.max(0.3, main.end * 1.05);
  const Fm = field(C, S),
    nM = clamp(Math.round(Hh / 1.05), 1, 7),
    turn = K() * S.circ,
    masses = [];
  const litU = S.cyl && S.lightAmt > 0.15 ? S.uOf(C.L, Hh / 2) : null;
  const offDir = [C.off[0], 0, C.off[2]],
    offLen = len(offDir),
    offAmt = clamp(offLen);
  const fillK = mix(1.1, 0.68, C.stress) * mix(0.8, 1.12, C.age);
  const horiz = S.cyl ? 1 - Math.abs(S.at(0, Hh / 2).t[1]) : 0;
  const upU = S.cyl ? S.uOf(UP, Hh / 2) : 0;
  for (let i = 0; i < nM; i++) {
    const t = (i + 0.55 + (K() - 0.5) * 0.55) / nM,
      v = mix(0.15 * Math.min(1, Hh), Hh * 0.9, t);
    let u = S.cyl ? turn + i * GOLD * S.Rref + (K() - 0.5) * 0.15 * S.circ : spire(v) + (K() - 0.5) * halfW;
    if (litU !== null) u += S.wrap(litU - u) * 0.1 * S.lightAmt;
    if (horiz > 0.4) u += S.wrap(upU + (i % 2 ? 0.5 : -0.5) * S.circ * 0.22 - u) * 0.7;
    const dom = i === (nM >> 1) + (nM > 3 ? 1 : 0) ? 1.4 : K.range(0.6, 1.15);
    const rv = clamp((Hh / nM) * (S.cyl ? 0.52 : 0.6), 0.2, 0.8) * dom * fillK,
      ru = S.cyl ? S.circ * clamp(0.62 * dom * fillK, 0.5, 0.72) : halfW * 0.8 * dom * fillK;
    const mass = { u, v, ru, rv: Math.min(rv, Hh * 0.45), dom };
    masses.push(mass);
    if (!S.cyl) Fm.blobs.push(mass);
    else
      for (let k = -1; k <= 1; k++)
        Fm.blobs.push({
          u: u + ((k * S.circ) / 3) * hand,
          v: clamp(v + k * mass.rv * (nM > 1 ? 0.5 : 0.2), 0.1, Hh),
          ru: ru * 0.58,
          rv: mass.rv * (k ? 0.8 : 1.05),
          dom,
        });
    if (i > 0)
      Fm.holes.push({
        u: u + S.circ * (0.5 + (K() - 0.5) * 0.3),
        v: v + (K() - 0.5) * rv,
        ru: S.cyl ? S.circ * mix(0.1, 0.15, 1 - C.age) : 0.01,
        rv: rv * 0.55,
      });
    Fm.holes.push({
      u: u + (K() < 0.5 ? -1 : 1) * Math.min(ru * 0.5, S.circ * 0.25),
      v: v - rv * 0.65,
      ru: clamp(ru * 0.25, 0.07, Math.min(0.25, S.circ * 0.13)),
      rv: rv * 0.35,
    });
  }
  for (let i = 0; i < Math.max(1, nM >> 1); i++) {
    const v = Hh * (0.18 + (0.6 * (i + K() * 0.6)) / Math.max(1, nM >> 1));
    Fm.holes.push({ u: spire(v), v, ru: Math.min(0.12 + Lmax * 0.5, S.circ * 0.14), rv: 0.22 + Hh * 0.04 });
  }
  const sizeAt = (v) => Lmax * mix(0.62, 1, ss(0, 0.7, v / Hh)) * mix(1, 0.8, ss(0.85, 1, v / Hh));
  const reach = clamp(C.r, 0.15, 0.6),
    bH = Math.min(reach * 0.3, Lmax * 0.28) * mix(1.1, 0.6, C.care);
  const bulge = (u, v) => {
    let m = 0;
    for (const b of Fm.blobs) {
      const e = 1 - (S.wrap(u - b.u) / b.ru) ** 2 - ((v - b.v) / b.rv) ** 2;
      if (e * b.dom > m) m = e * b.dom;
    }
    return m * bH;
  };
  const d0 = thick * 1.6 + 0.03 + Lmax * 0.1,
    sh = packer(Lmax * 1.1, d0, d0 + Lmax * 0.6 + bH),
    sideShoots = [];
  const us = S.cyl ? S.Rref / (S.Rref + d0 + Lmax * 0.3) : 1;
  const surfLeaf = (st, s, u, v, L, ang, lift, age, o = {}) => {
    const a = S.at(u, v);
    if (!a.ok) return false;
    let hang = rej(DOWN, a.n);
    const vert = len(hang);
    hang = vert > 0.25 ? norm(hang) : normOr(rej(a.s, a.n), a.s);
    const side = cross(a.n, hang);
    let D = add(scale(hang, Math.cos(ang)), scale(side, Math.sin(ang)));
    const out = o.out ?? 0.25;
    D = normOr(
      add(add(scale(D, mix(1, 0.6, horiz)), scale(a.n, out + horiz * 0.4)), [
        (offDir[0] * 0.2) / (1 + offLen),
        -horiz * 0.6,
        (offDir[2] * 0.2) / (1 + offLen),
      ]),
    );
    let p = madd(a.p, a.n, lift || d0);
    const vi = Math.floor(K() * NVAR);
    let U = add(add(a.n, scale(C.L, 0.2 + 0.2 * C.I)), [0, 0.3 + 0.6 * (o.up || 0) + horiz, 0]);
    U = rotateAxis(add(U, scale(a.n, o.lay ? 0.4 : 0.9)), D, (K() - 0.5) * (o.lay ? 0.7 : 0.45));
    let [F, N] = orient(D, U);
    const fl = Math.max(C.ground(p[0], p[2]), C.water);
    if (p[1] < fl + L * 0.45) return false;
    if (p[1] + F[1] * L * 1.05 < fl + 0.04) {
      [F, N] = orient(
        add(scale(side, Math.sign(ang) || 1), madd(scale(a.n, 0.3), UP, -0.2)),
        add(scale(a.n, 1), scale(UP, 0.5)),
      );
    }
    if (o.lay !== undefined) {
      lift = d0 + bulge(u, v) * 0.8 + K() * Lmax * 0.12 + o.lay * Lmax * 0.22;
      p = madd(a.p, a.n, lift);
    }
    let c = madd(p, F, L * 0.45);
    const tip = madd(p, F, L * 1.05);
    if (C.ko(c[0], c[1], c[2]) < 0 || (lift > 0.08 && C.solid(c[0], c[1], c[2]) < 0.01)) return false;
    if (dot(F, a.n) > 0.3 && C.solid(tip[0], tip[1], tip[2]) < -0.02) return false;
    if (o.lay !== undefined) {
      lift = sh.place(a.p, a.n, F, N, L, shape, vi, lift, 1, 0.18);
      if (lift < 0) return false;
      p = madd(a.p, a.n, lift);
    } else if (!sh.add(p, F, N, L, shape, vi, 0.6)) return false;
    cands.push({
      st,
      s,
      p,
      F,
      N,
      L,
      vi,
      shape,
      age,
      lim: lift < L * 0.5 ? a.n : null,
      gap: Math.max(0.004, lift - 0.01),
      pet: true,
      prio: o.prio ?? K(),
      dk: L > Lmax * 0.8 ? 1 : L > Lmax * 0.55 ? 0 : -1,
      big: L > 0.2,
      ao: mix(0.9, 1, clamp(lift / 0.3)),
      vk: K(),
      floor: fl + 0.005,
      ...o.x,
    });
    return true;
  };
  const nearS = (st, p) => {
    let b = 1e9,
      bs = 0;
    const n = Math.ceil(st.P.L / 0.1);
    for (let i = 0; i <= n; i++) {
      const s = (st.P.L * i) / n,
        d = dist(st.P.at(s), p);
      if (d < b) {
        b = d;
        bs = s;
      }
    }
    return bs;
  };
  const dens = mix(1.15, 0.45, C.stress);
  const cover = (S.cyl ? S.circ / us : halfW * 1.6) * Hh,
    budgetN = Math.min(cover / (Lmax * Lmax * 0.5), costOf('pothos', C.h, 0.75) / 175) * mix(1.05, 0.6, C.stress);
  const sites = [];
  for (const m of masses) {
    const half = S.cyl ? S.circ / 2 : m.ru,
      nSh = Math.round(clamp((2 * half) / us / (Lmax * 0.7), 4, 7));
    const m0 = sites.length;
    for (let k = 0; k < nSh; k++) {
      const off = (k + 0.5 - nSh / 2) / (nSh / 2);
      const vb = clamp(m.v - m.rv * K.range(0.6, 0.85), 0.02, main.end),
        ub = spire(vb),
        swirl = S.cyl ? hand * S.circ * K.range(0.08, 0.18) : 0;
      let du = S.wrap(m.u - ub) + off * half * (S.cyl ? 1 : 0.85) + (K() - 0.5) * 0.1;
      if (S.cyl) du = S.wrap(du - swirl * 0.6);
      const ve = Math.min(Hh, m.v + m.rv * K.range(0.5, 0.9)),
        bow = 0.02 + thick;
      const nn = Math.max(6, Math.ceil(Math.hypot(Math.abs(du) + Math.abs(swirl), ve - vb) / 0.08)),
        kk = K() * 20;
      const uv = line2((t) => {
        const uu = ub + du * ss(0, 0.4, t) + swirl * t + (noise(t * 3 + kk, 1, 7) - 0.5) * 0.1,
          vv = mix(vb, ve, t);
        return [uu, vv, (bow + bulge(uu, vv) * 0.6) * Math.sin(Math.PI * t) ** 0.5];
      }, nn);
      const g = onSurf(C, S, uv, 0.012);
      if (g.pts.length < 3) continue;
      g.pts[0] = main.P.at(nearS(main, g.pts[0]));
      const st = strand(g.pts, {
        parent: main,
        r0: clamp(thick * 0.5, 0.005, 0.012),
        r1: 0.004,
        w0: sway(vb),
        w1: sway(ve) + 0.03,
        col: mix3(WOOD2, GREENW, 0.5),
        col2: GREENW,
        knot: 0.15,
        nonode: sideShoots.length > 24 || k % 2 === 1,
      });
      strands.push(st);
      sideShoots.push(st);
      st.uvEnd = g.uv[g.uv.length - 1];
      const n0 = g.uv.length - 1;
      let acc = K() * 0.1,
        sg = K() < 0.5 ? 1 : -1,
        i = 1,
        tries = 0;
      const cum = [0];
      for (let j = 1; j <= n0; j++) cum.push(cum[j - 1] + dist(g.pts[j], g.pts[j - 1]));
      while (acc < st.P.L && tries++ < 120) {
        while (i < n0 && cum[i] < acc) i++;
        const f = clamp((acc - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)),
          u = mix(g.uv[i - 1][0], g.uv[i][0], f),
          v = mix(g.uv[i - 1][1], g.uv[i][1], f);
        const mk = Fm.mask(u, v, 0.45);
        if (mk > -0.08 && acc > 0.04)
          for (let lay = 0; lay < 2; lay++) {
            const core = clamp(mk * 3 + 0.3);
            if (lay && K() > core * 1.1 * dens) continue;
            sites.push({ st, s: acc, u, v, t: acc / st.P.L, core, lay, sg: lay ? -sg : sg, o: K() + lay * 0.5 });
          }
        sg = -sg;
        acc += sizeAt(v) * K.range(0.25, 0.38);
      }
    }
    const part = sites.splice(m0).sort((x, y) => x.o - y.o),
      budgetM = cands.length + Math.ceil(((budgetN * m.dom) / nM) * 1.15);
    let fails = 0;
    for (const z of part) {
      if (cands.length >= budgetM || fails > 40) break;
      for (let tr = 0; tr < 2; tr++) {
        const L = sizeAt(z.v) * K.range(0.78, 1.15) * mix(0.8, 1.05, z.core) * (z.t > 0.85 ? 0.8 : 1) * (tr ? 0.85 : 1);
        const sgn = tr ? -z.sg : z.sg,
          du2 = sgn * L * (0.08 + K() * 0.18) * us,
          dv2 = L * (0.15 + 0.15 * z.lay) + (K() - 0.5) * L * (tr ? 0.7 : 0.3);
        const ang =
          ((sgn * K.range(0.25, 0.9)) / (1 + 0.5 * C.stress)) * (S.cyl ? mix(0.7, 1, ss(0.1, 0.3, hr)) : 1) +
          (noise(z.u * 2, z.v * 2, 5) - 0.5) * 0.6;
        if (
          surfLeaf(z.st, z.s, z.u + du2, z.v + dv2, L, ang, 0, mix(0.7, 0.25, z.t) + (z.lay ? -0.05 : 0.1), {
            lay: z.lay,
            out: z.lay
              ? K.range(0.35, 0.6) * mix(1.15, 0.75, C.care) * (1 - 0.5 * C.stress) + offAmt * 0.15
              : K.range(0.15, 0.28),
            up: z.lay,
            x: { shade: z.lay ? 1.05 : 0.95 },
          })
        )
          break;
        fails++;
      }
    }
  }
  for (let s = 0.15; s < main.P.L; s += K.range(0.12, 0.4)) {
    const v = (s / main.P.L) * main.end;
    if (v / Hh > 0.35 && K() < 0.8) continue;
    const sg = K() < 0.5 ? 1 : -1;
    surfLeaf(main, s, spire(v) + sg * 0.06, v, sizeAt(v) * 0.85, sg * 0.9, 0, 0.6, { lay: 0 });
  }
  const nT = Math.round(mix(4, 1.5, C.care)) + (Hh > 3 ? 1 : 0);
  for (let i = 0; i < nT; i++) {
    const src = i ? sideShoots[Math.floor(sideShoots.length * K.range(0.5, 1))] || main : main;
    const uv0 = src.uvEnd || [spire(main.end), main.end];
    const L = K.range(0.4, 1.0) * clamp(Hh / 3, 0.5, 1.3) * mix(1, 0.6, C.care),
      dir = (K() < 0.5 ? -1 : 1) * K.range(0.2, 0.9) * (S.cyl ? clamp(hr * 3, 0.35, 1) : 1);
    const ve = Math.min(S.v1, Math.max(Hh * 1.02, uv0[1] + 0.2), uv0[1] + L);
    const n = 12,
      kk = K() * 30;
    if (i && (Math.min(Hh, ve) - uv0[1] < 0.25 || Fm.mask(uv0[0] + dir * L, Math.min(Hh, ve), 0) > 0.1)) continue;
    tongue(
      C,
      S,
      K,
      src,
      uv0,
      [uv0[0] + dir * L, Math.min(Hh, ve)],
      n,
      kk,
      strands,
      (st, s, u, v, t, sg) =>
        surfLeaf(st, s, u, v, Lmax * mix(0.55, 0.28, t), sg * 1.3, 0.03, 0.12, {
          out: 0.3,
          prio: K() * 0.6,
          x: { dk: -2 },
        }),
      Lmax * 0.32,
    );
  }
  const hangLeaf = (st, s, L, az, age, tilt = 0.5, o = {}) =>
    trailLeaf(C, K, cands, st, s, L, az, age, tilt, { shape, pack: sh, ...o });
  const wild = clamp(0.35 + C.shag * 0.8) * mix(0.4, 1.1, C.age);
  if (Hh > 1.8 && sideShoots.length) {
    const ups = sideShoots.filter((s) => s.P.at(s.P.L)[1] > C.p[1] + 1.3 || horiz > 0.5);
    const pool = ups.length ? ups : sideShoots;
    let src = pool[Math.floor(pool.length * 0.75)],
      a = src.P.at(src.P.L * 0.7);
    const oth = C.age > 0.3 && C.care < 0.8 ? otherSupport(C, a, S, 0.8, 2.6) : null;
    if (oth) {
      oth.q[1] -= 0.1;
      const pts = swag(a, oth.q, oth.t * K.range(0.22, 0.32), 24);
      const st = strand(pts, {
        parent: src,
        r0: thick * 0.6 + 0.004,
        r1: 0.008,
        loop: true,
        wf: (t) => 0.04 + 0.2 * Math.sin(Math.PI * t),
        col: mix3(WOOD, GREENW, 0.4),
        knot: 0.15,
      });
      strands.push(st);
      clumpAlong(C, K, st, Lmax * 0.55, (s, z) => hangLeaf(st, s, z, K() * TAU, mix(0.6, 0.2, s / st.P.L), 0.8), {
        gap: 0.4,
      });
    }
    const nF = Math.round(K.range(0.8, 2.4) * wild * (Hh > 3 ? 1.2 : 0.6));
    for (let i = 0, made = 0; made < nF && i < nF * 6; i++) {
      const A = pool[Math.floor(K() * pool.length)],
        Bq = sideShoots[Math.floor(K() * sideShoots.length)];
      if (A === Bq) continue;
      const pa = A.P.at(A.P.L * 0.8),
        pb = Bq.P.at(Bq.P.L * 0.6),
        ma = A.uvEnd,
        mb = Bq.uvEnd,
        du = S.wrap(mb[0] - ma[0]);
      const span = dist(pa, pb);
      if (span < 0.35 || span > 2.2) continue;
      const sag = clamp(span * K.range(0.3, 0.5), 0.2, 0.7),
        bow = clamp(Math.max(reach * 0.8, d0 + Lmax), 0.15, 0.55);
      const chord = swag(pa, pb, sag, 18);
      const pts = chord.map((p, j) => {
        const t = j / 18;
        const q = S.at(ma[0] + du * t, clamp(mix(ma[1], mb[1], t) - sag * 4 * t * (1 - t) * (1 - horiz), 0.05, Hh));
        const bowp = madd(q.p, q.n, bow * Math.sin(Math.PI * t));
        const r = mix3(p, bowp, Math.sin(Math.PI * t) * 0.8);
        return j === 0 || j === 18 ? p : clearOut(C, r, 0.04);
      });
      if (pts.some((p, j) => j > 1 && j < 17 && C.ko(...p) < 0) || sh.cuts(pts) > (i < nF * 4 ? 2 : 4)) continue;
      made++;
      const st = strand(smoothPath(pts, 3), {
        parent: A,
        r0: 0.009,
        r1: 0.007,
        loop: true,
        wf: (t) => A.wAt(A.P.L * 0.8) + 0.18 * Math.sin(Math.PI * t),
        col: mix3(WOOD2, GREENW, 0.6),
      });
      strands.push(st);
      clumpAlong(C, K, st, Lmax * 0.5, (s, z) => hangLeaf(st, s, z, K() * TAU, 0.45, 0.7), { gap: 0.45 });
    }
    const nD = Math.round(K.range(1.2, 3) * wild * clamp(Hh / 4, 0.5, 1.2));
    for (let i = 0, made = 0; made < nD && i < nD * 4; i++) {
      const A = pool[Math.floor(K() * pool.length)],
        s = A.P.L * K.range(0.8, 1),
        pa = A.P.at(s),
        nn = S.at(A.uvEnd[0], A.uvEnd[1]).n;
      const pts = rope(C, pa, add(add(nn, scale(offDir, 0.5)), [0, 0.3, 0]), Math.min(2.2, Hh * K.range(0.18, 0.4)), {
        lam: Math.max(0.15, Lmax * 0.6) * K.range(0.8, 1.3),
        pad: Math.max(0.15, Lmax * 0.9),
        gap: 0.25,
      });
      if (pts.length < 5 || (i < nD * 3 && sh.cuts(pts.slice(3)) > 2)) continue;
      made++;
      const L = path3(pts).L;
      const st = strand(pts, {
        parent: A,
        r0: 0.007,
        r1: 0.0025,
        w0: A.wAt(s),
        w1: A.wAt(s) + Math.min(0.4, L * 0.25),
        col: mix3(WOOD2, GREENW, 0.6),
        col2: GREENW,
      });
      strands.push(st);
      let az = Math.atan2(nn[2], nn[0]);
      clumpAlong(
        C,
        K,
        st,
        Lmax * 0.6,
        (s2, z, k) => {
          const a2 = az + (k % 2 ? 1 : -1) * K.range(0.4, 1.0);
          hangLeaf(st, s2, z, a2, mix(0.55, 0.1, s2 / L), 0.5, { prio: K() * 0.4 });
        },
        { gap: 0.45, sparse: 0.6, start: Lmax },
      );
    }
  }
  if (C.age > 0.4 && C.cap > 6000)
    for (let i = 0; i < 4 * C.age * C.shag && horiz < 0.5; i++) {
      const s = main.P.L * K.range(0.1, 0.6),
        p = main.P.at(s),
        n = S.at(spire((s / main.P.L) * main.end), (s / main.P.L) * main.end).n;
      const pts = rope(C, p, n, K.range(0.4, Math.max(0.6, Math.min(1.6, p[1] - g0))), {
        lam: 0.04,
        pad: 0.015,
        gap: -0.03,
        wa: 0.03,
      });
      if (pts.length > 4)
        strands.push(
          strand(pts, {
            parent: main,
            nonode: true,
            r0: 0.004,
            r1: 0.002,
            w0: main.wAt(s),
            w1: 0.12,
            col: [0.09, 0.065, 0.045],
            step: 0.2,
          }),
        );
    }
  if (cands.length < 6)
    for (let s = 0.05; s < main.P.L; s += 0.08) {
      const v = (s / main.P.L) * main.end,
        p = main.P.at(s),
        n = S.at(spire(v), v).n;
      const [F, N] = orient(add(n, [0.3 * Math.sin(s * 40), -0.5, 0.3 * Math.cos(s * 40)]), add(n, UP));
      cands.push({ st: main, s, p, F, N, L: Lmax * 0.7, shape, age: 0.4, prio: K() });
    }
  build(C, strands, cands, {
    base,
    tr: 0.68,
    want: mix(0.85, 0.95, C.q),
    lo: C.q > 0.8 ? 6 : C.q > 0.55 ? 5 : C.q > 0.3 ? 4 : 3,
    hi: 8,
    vary,
    vcol: [0.085, 0.1, 0.03],
    share: 0.18,
    maxGrow: 1.2,
  });
  if (sideShoots.length && Fm.blobs.length) {
    const b0 = cands[Math.floor(cands.length * 0.6)];
    if (b0 && b0.L > 0.25) {
      C.B.bind(b0.st.id);
      C.B.anchor('perch', b0.p, b0.N, b0.L * 0.3, b0.st.wAt(b0.s));
    }
  }
}
function tongue(C, S, K, src, a, b, n, kk, strands, put, step) {
  const sp = Math.min(1, Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.2),
    uv = line2(
      (t) => [
        mix(a[0], b[0], t) +
          ((noise(t * 3 + kk, 2, 9) - 0.5) * 0.4 * t + Math.sin(t * 3.14) * 0.12 * ((kk % 2) - 1)) * sp,
        mix(a[1], b[1], t),
      ],
      n,
    );
  const g = onSurf(C, S, uv, 0.008, 0.005);
  if (g.pts.length < 4) return null;
  g.pts[0] = src.P.at(src.P.L);
  const st = strand(g.pts, {
    parent: src,
    r0: 0.005,
    r1: 0.002,
    w0: src.wAt(src.P.L),
    w1: src.wAt(src.P.L) + 0.04,
    col: GREENW,
  });
  strands.push(st);
  const cum = [0];
  for (let i = 1; i < g.pts.length; i++) cum.push(cum[i - 1] + dist(g.pts[i], g.pts[i - 1]));
  let i = 1,
    sg = 1;
  for (let s = step * 0.5; s <= st.P.L; s += step * mix(1, 0.75, s / st.P.L) * K.range(0.8, 1.2)) {
    while (i < cum.length - 1 && cum[i] < s) i++;
    const f = clamp((s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1));
    put(st, s, mix(g.uv[i - 1][0], g.uv[i][0], f), mix(g.uv[i - 1][1], g.uv[i][1], f), s / st.P.L, sg);
    sg = -sg;
  }
  return st;
}
function clumpAlong(C, K, st, L0, put, o = {}) {
  const L = st.P.L;
  let s = K() * L0 * 0.5 + (o.start || 0),
    k = 0;
  while (s < L) {
    const cl = L0 * K.range(1.5, 5),
      end = Math.min(L, s + cl),
      cz = K.range(0.8, 1.25);
    while (s <= end) {
      const t = s / L,
        mid = 1 - Math.abs((end - s) / cl - 0.5);
      put(s, L0 * cz * mix(0.75, 1.1, mid) * (st.loop ? 0.9 : mix(1.15, 0.55, t ** 1.3)) * K.range(0.8, 1.15), k++);
      s += L0 * (o.gap ?? 0.24) * K.range(0.6, 1.4);
    }
    const gapL = L0 * K.range(1.2, 3.6) * (o.sparse ?? 1) * mix(1, 1.7, C.stress);
    if (K() < 0.5 && s + gapL / 2 < L) put(s + gapL / 2, L0 * 0.6, k++);
    s += gapL;
  }
  if (!st.loop && L > 0) put(L, L0 * 0.45, k);
}
function trailLeaf(C, K, cands, st, s, L, az, age, tilt, o) {
  const a = st.P.at(s),
    rad = [Math.cos(az), 0, Math.sin(az)];
  let R = rad;
  const sd = C.solid(a[0], a[1], a[2]);
  let N0 = null;
  if (sd < L * 1.2) {
    N0 = grad(C.solid, a);
    if (dot(R, N0) < 0) R = normOr(add(rej(R, N0), scale(N0, 0.3)), N0);
  }
  const stalk = L * K.range(0.06, 0.28),
    p = add(madd(a, R, stalk), [0, stalk * K.range(-0.6, 0.3), 0]);
  const D = add(add(scale(R, tilt * K.range(0.6, 1.4)), [0, -1, 0]), scale(rej(C.L, UP), 0.3));
  const [F, N] = orient(D, jit3(K, add(add(scale(R, 1.0), [0, 0.6, 0]), scale(rej(C.L, UP), 0.5)), 0.8));
  const c = madd(p, F, L * 0.5);
  if (s > 0.3 && C.ko(c[0], c[1], c[2]) < 0) return;
  if (sd < 0.0) return;
  const fl = Math.max(C.ground(p[0], p[2]), C.water);
  if (p[1] - L * 0.8 < fl) return;
  let vi;
  if (o.pack) {
    vi = Math.floor(K() * NVAR);
    if (!o.pack.add(C.q < 0.8 ? a : p, F, N, L, o.shape, vi, 0.7)) return;
  }
  cands.push({
    st,
    s,
    p,
    F,
    N,
    L,
    vi,
    free: true,
    shape: o.shape,
    base: o.base,
    age,
    pet: o.pet ?? L > 0.07,
    prio: o.prio ?? K(),
    dk: o.dk ?? -1,
    lim: N0,
    gap: Math.max(0.005, sd + dot(sub(p, a), N0 || UP) - 0.01),
    wk: 0.03,
    fl: 0.8,
    ao: 0.97,
    vk: K(),
    floor: fl + 0.01,
    ...(L <= 0.07 && !o.pet ? { p: a } : {}),
  });
}

function creeper(B, S0) {
  const C = begin(B, S0, 'creeper'),
    K = C.K;
  let H = hostInfo(C),
    S;
  const good = H && H.near < Math.max(...H.r) + 2;
  if (good && H.kind !== 'wall' && Math.max(...H.r) > 0.01) S = cylSupport(C, H, C.h);
  else if (!good && (H = seekPost(C))) S = cylSupport(C, H, C.h);
  else {
    let n = seekWall(C, 2);
    if (good && H.kind === 'wall' && len(rej(C.S.n || UP, UP)) < 0.3 && C.senv(...add(C.p, [0, 0.6, 0])) > 2)
      n = normOr(cross(norm(sub(H.pts[H.pts.length - 1], H.pts[0])), UP), [1, 0, 0]);
    S = wallSupport(C, n, C.r * 1.15, C.h * 1.05);
  }
  let Hh = Math.min(S.v1, C.h);
  const Hw = S.cyl ? S.circ / 2 : C.r;
  if (C.env.roof)
    for (let v = 0.3; v <= Hh; v += 0.2) {
      const q = S.at(0, v).p;
      if (q[1] > C.env.roof(q[0], q[2]) - 0.2) {
        Hh = Math.max(0.4, v - 0.2);
        break;
      }
    }
  {
    const a = S.at(0, Math.min(0.8, Hh / 2));
    C.rootProbe = madd(a.p, a.n, 0.1);
  }
  setupKeep(C, S);
  const cu = S.cyl ? 0 : clamp(dot(C.off, S.Uu), -Hw * 0.5, Hw * 0.5);
  const lean = S.cyl ? 0 : dot(C.L, S.Uu) * 0.25 * Hw;
  const F = field(C, S),
    sz = Math.min(Hw, Hh),
    skew = K() < 0.5 ? -1 : 1;
  const fillK = mix(0.78, 1.05, C.age) * mix(1, 0.75, C.stress),
    rag = mix(0.75, 0.4, C.care);
  const W = Hw * 0.86 * fillK,
    top = Hh * 0.8;
  const peak = cu + (S.cyl ? 0 : skew * W * K.range(0.1, 0.4)) + lean;
  const nPl = S.cyl ? 3 : Math.round(clamp(2 + W * 0.8, 3, 4));
  const plumes = [];
  F.blobs.push({ u: cu, v: 0.1 * Hh, ru: S.cyl ? S.circ : W * 0.85, rv: Math.max(0.36 * Hh * fillK, 0.2), dep: 0.9 });
  F.blobs.push({ u: (cu + peak) / 2, v: top * 0.4, ru: S.cyl ? S.circ * 0.4 : W * 0.5, rv: top * 0.3, dep: 0.8 });
  for (let i = 0; i < nPl; i++) {
    const x = (i / (nPl - 1)) * 2 - 1,
      u = S.cyl ? (i / nPl) * S.circ : cu + x * W * 0.55 + (K() - 0.5) * 0.2 * W;
    const nearP = Math.abs(S.wrap(u - peak)) / (W + 1e-3),
      hgt = top * clamp(1.05 - 0.45 * nearP + (K() - 0.5) * 0.35, 0.45, 1.04) * mix(0.9, 1.05, C.age);
    const wdt = (S.cyl ? (S.circ / nPl) * 0.75 : Math.max(0.2, (W / nPl) * K.range(1.6, 2.1))) * mix(0.9, 1.08, C.age),
      dr = (K() - 0.5) * wdt * 1.4 + lean * 0.5 + (S.cyl ? 0 : x * 0.18 * W);
    const dep = K.range(0.7, 1.3),
      wob = K() * 9,
      pathU = (t) => u + dr * t * t + Math.sin(t * 4 + wob) * wdt * 0.3 * t;
    plumes.push({ u: pathU(1), v: hgt, w: wdt, at: pathU });
    const nseg = 4;
    for (let k = 0; k < nseg; k++) {
      const t = (k + 0.6) / nseg;
      F.blobs.push({
        u: pathU(t),
        v: hgt * t * 0.92,
        ru: wdt * mix(1.35, 0.75, t) * K.range(0.8, 1.2),
        rv: Math.max(0.2, (hgt / nseg) * K.range(1.0, 1.4)),
        dep: dep * K.range(0.6, 1.2),
      });
    }
  }
  const hk = mix(1, 1.35, C.stress);
  for (let i = 0; i + 1 < nPl; i++) {
    const A = plumes[i],
      Bq = plumes[i + 1],
      lo = Math.min(A.v, Bq.v),
      v = lo * K.range(0.85, 1.05);
    if ((nPl < 4 || i === 1 - Math.sign(skew) * 1 || K() < 0.3) && K() < 0.9)
      F.holes.push({
        u: (A.at(clamp((v * 0.9) / A.v)) + Bq.at(clamp((v * 0.9) / Bq.v))) / 2,
        v,
        ru: (A.w + Bq.w) * K.range(0.15, 0.2) * hk,
        rv: lo * K.range(0.25, 0.4),
      });
  }
  const nH = clamp(Math.round(3 + (W * Hh) / 2), 3, 7),
    holes = [];
  for (let i = 0, tries = 0; i < nH && tries < 60; tries++) {
    const r = clamp(sz * K.range(i < 3 ? 0.15 : 0.11, i < 3 ? 0.2 : 0.16), 0.1, 0.42) * hk;
    const u = S.cyl ? K() * S.circ : cu + (i < 3 && tries < 30 ? ((i + K()) / 3) * 2 - 1 : K() * 2 - 1) * W * 0.9,
      v = Hh * mix(0.12, 0.5, K() ** 1.2);
    if (
      F.mask(u, v, 0) < 0.35 ||
      [
        [1, 0],
        [-1, 0],
        [0, 1.3],
      ].some(([a, b]) => F.mask(u + a * r * 1.9, v + b * r * 1.9, 0) < 0.1) ||
      holes.some((h) => Math.hypot(S.wrap(h.u - u), h.v - v) < (h.ru + r) * 2.0)
    )
      continue;
    const h = { u, v, ru: r * K.range(0.8, 1.25), rv: r * K.range(1.0, 1.6) };
    holes.push(h);
    F.holes.push(h);
    i++;
    if (K() < 0.6) F.holes.push({ u: u + (K() - 0.5) * r * 1.6, v: v + r * 0.8, ru: h.ru * 0.6, rv: h.rv * 0.6 });
  }
  const tw0 = clamp(sz * 0.13, 0.1, 0.26),
    tl = clamp(Hh / 3.5, 0.6, 1.5) * mix(1.25, 0.65, C.care);
  const addT = (u, v, du, dv, w) => {
    if (v + dv > Hh * 0.97) dv = Hh * 0.97 - v;
    if (dv <= 0.05) return;
    if (!S.cyl) du = clamp(u + du, -Hw * 1.08, Hw * 1.08) - u;
    if (Math.hypot(du, dv) < 0.15) return;
    F.tongues.push({ u0: u, v0: v, u1: u + du, v1: v + dv, w: tw0 * w, bend: (K() - 0.5) * 0.25 * tl, dep: 0.15 });
  };
  const nper = Math.round((mix(3.4, 1.8, C.care) * 4) / nPl);
  for (const pl of plumes)
    for (let k = 0; k < nper; k++) {
      const x = ((k + K()) / nper) * 2 - 1,
        u = pl.at(0.8) + x * pl.w * 0.9;
      let v = -1;
      for (let y = pl.v * 0.5; y < Hh; y += 0.08) if (F.mask(u, y, 0) > 0.12) v = y;
      if (v < 0) continue;
      const L = K.range(0.3, 0.85) * tl * (k === 1 ? 1.2 : 1),
        an = x * 0.4 + (K() - 0.5) * 0.6;
      addT(u, v - 0.15, Math.sin(an) * L, Math.cos(an) * L + 0.1, K.range(0.7, 1.4));
    }
  if (!S.cyl)
    for (let i = 0; i < 3 + Math.round(4 * C.shag); i++) {
      const sg = i % 2 ? 1 : -1,
        v = Hh * mix(0.08, 0.5, ((i >> 1) + K()) / (1.5 + 2 * C.shag));
      let u = null;
      for (let d = 0; d < Hw * 1.05; d += 0.08) if (F.mask(cu + sg * d, v, 0) > 0.15) u = cu + sg * d;
      if (u === null) continue;
      const L = K.range(0.35, 0.75) * tl;
      addT(u - sg * 0.15, v, sg * L * 0.85, L * K.range(0.35, 1.0), K.range(0.8, 1.3));
    }
  for (const h of holes)
    if (K() < 0.3) addT(h.u + (K() - 0.5) * h.ru, h.v - h.rv * 1.2, (K() - 0.5) * h.ru, h.rv * 1.1, 0.6);
  const cs = Math.max(0.05, Math.max(2 * Hw, Hh) / 56),
    gu0 = S.cyl ? 0 : -Hw * 1.1,
    gu1 = S.cyl ? S.circ : Hw * 1.1,
    nu = Math.ceil((gu1 - gu0) / cs),
    nv = Math.ceil(Hh / cs),
    GW = nu + 1;
  const { M: G, who } = F.bake(gu0, cs, nu, nv, rag),
    DP = new Float32Array(G.length);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = gu0 + i * cs,
        v = j * cs;
      let m = G[j * GW + i];
      if (m < -0.5) continue;
      if (!S.cyl) {
        const e = Hw * 1.12 - Math.abs(u),
          ew = 0.2 * Hw + 0.05;
        if (!who[j * GW + i]?.w && e < ew * 3)
          m = Math.min(m, e / ew - 0.2 - 1.3 * noise(v * 1.8, u > 0 ? 1 : 5, C.ns));
      } else m = Math.min(m, 1);
      m = Math.min(m, (Hh * 0.95 - v) / 0.3);
      if (m > -0.1) {
        const a = S.at(u, v),
          q = madd(a.p, a.n, 0.06),
          ko = C.ko(q[0], q[1], q[2]),
          gd = S.cyl || j < 4 ? C.ground(q[0], q[2]) : -1e9;
        if (!a.ok || q[1] < gd - 0.02 || ko < 0) m = -1;
        else if (!S.cyl && ko < 1) m = Math.min(m, ko * 2 - 0.2 + (noise(u * 3, v * 3, C.ns + 1) - 0.5) * 1.4);
      }
      G[j * GW + i] = m;
      const b = who[j * GW + i];
      DP[j * GW + i] = (b ? b.dep : 1) * (0.4 + 1.2 * noise(u * 2.2 + 9, v * 2.2, C.ns + 5));
    }
  {
    const lab = new Int32Array(G.length),
      stk = new Int32Array(G.length),
      size = [0],
      low = [0];
    const visit = (d, id) => {
      if (d >= 0 && d < G.length && !lab[d] && G[d] >= 0) {
        lab[d] = id;
        stk[sp++] = d;
      }
    };
    let sp = 0,
      mx = 0;
    for (let k = 0; k < G.length; k++) {
      if (lab[k] || G[k] < 0) continue;
      const id = size.length;
      let n = 0;
      visit(k, id);
      while (sp) {
        const c = stk[--sp],
          i = c % GW;
        n++;
        if (i) visit(c - 1, id);
        if (i < nu) visit(c + 1, id);
        visit(c - GW, id);
        visit(c + GW, id);
      }
      size.push(n);
      low.push(k < GW * 3);
      if (n > mx) mx = n;
    }
    for (let k = 0; k < G.length; k++) {
      const id = lab[k];
      if (id && size[id] < (low[id] ? mx * 0.25 : mx)) G[k] = -1;
    }
  }
  const fine = [0.031, 0.057, 0.02];
  const strands = [],
    cands = [];
  const Lf = 0.085 * clamp(Hh / 1.5, 0.5, 1);
  const big = K() < 0.5 ? 'trained' : 'philo',
    bigCol = big === 'trained' ? [0.042, 0.07, 0.019] : [0.036, 0.066, 0.024];
  const Lb =
    clamp(0.19 + 0.014 * Hh, 0.19, 0.26) *
    mix(0.93, 1.05, C.age) *
    mix(1, 0.92, C.stress) *
    (S.cyl ? 0.85 : 1) *
    clamp(Hh / 1.5, 0.4, 1);
  const u0 = cu - skew * W * (S.cyl ? 0 : K.range(0.1, 0.45)),
    kb = K() * 40;
  const trunkU = (v) =>
    u0 + (peak - u0) * (v / Hh) * 0.5 + (noise(v * 0.8 + kb, 1, 3) - 0.5) * 0.35 * mix(1.3, 0.6, C.care);
  const tw = clamp(0.012 + 0.006 * Hh, 0.012, 0.04) * mix(0.6, 1.2, C.age),
    dW = Math.min(0.1, Hh * 0.08);
  const rooted = C.p[1] - C.ground(C.p[0], C.p[2]) < 0.3;
  const tTop = Hh * 0.9;
  const mk = (uv, d, o) => {
    const g = onSurf(C, S, uv, d, d * 0.9);
    if (g.pts.length < 3) return null;
    const cum = [0];
    for (let i = 1; i < g.pts.length; i++) cum.push(cum[i - 1] + dist(g.pts[i], g.pts[i - 1]));
    let pre = 0;
    if (o.root && rooted) {
      const p = g.pts[0];
      g.pts.unshift([p[0], C.ground(p[0], p[2]) - 0.06, p[2]]);
      pre = Math.max(0, p[1] - g.pts[0][1]);
    }
    const st = strand(g.pts, {
      w0: 0,
      w1: 0.05,
      col: WOOD,
      col2: GREENW,
      cmix: (t) => ss(0.5, 1, t),
      knot: 0.15,
      ...o,
    });
    st.uvAt = (s) => {
      s = clamp(s - pre, 0, cum[cum.length - 1]);
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1),
        A = g.uv[i - 1],
        Bq = g.uv[i];
      return [mix(A[0], Bq[0], f), mix(A[1], Bq[1], f), Bq[0] - A[0], Bq[1] - A[1]];
    };
    st.sAtV = (v) => {
      for (let i = 0; i < g.uv.length; i++) if (g.uv[i][1] >= v) return cum[i] + pre;
      return st.P.L;
    };
    strands.push(st);
    return st;
  };
  let trunk = mk(
    line2((t) => [trunkU(t * tTop), t * tTop, 0.01 * Math.sin(t * 9)], Math.ceil(tTop / 0.1) + 2),
    tw,
    { r0: tw, r1: 0.006, root: 1, flare: 0.5, moss: 0.3 * C.moist },
  );
  if (!trunk) {
    const a = S.at(0, 0);
    trunk = strand([madd(a.p, a.n, 0.02), madd(S.at(0, Hh * 0.3).p, a.n, 0.02)], { r0: 0.01, r1: 0.005 });
    trunk.uvAt = (s) => [0, s, 0, 1];
    trunk.sAtV = (v) => Math.min(v, trunk.P.L);
    strands.push(trunk);
  }
  if (C.age > 0.4)
    for (let b = 0; b < 2; b++)
      mk(
        line2(
          (t) => {
            const v = t * tTop * (0.6 - b * 0.2),
              a = v * 7 + b * 3;
            return [trunkU(v) + Math.cos(a) * tw * 1.6, v, (Math.sin(a) + 1) * tw * 0.8];
          },
          Math.ceil((tTop * 0.6) / 0.07) + 2,
        ),
        tw * 0.8,
        { r0: tw * 0.6, r1: 0.005, parent: trunk, root: 1, col: WOOD2, step: mix(0.25, 0.1, C.q) },
      );
  const sh = packer(Lb * 1.2, dW + 0.04 + Lb * 0.08, dW + 0.04 + Lb * 0.5, 0.05),
    arms = [],
    nBmax = (costOf('creeper', C.h, 0.8) * 0.38) / 135,
    cover = new Float32Array(G.length);
  let forced = false;
  const bigLeaf = (st, s, u, v, L, ang, lift, age, out = 0.25) => {
    if (!S.cyl && Math.abs(u) > Hw * 1.1) return;
    if (!forced)
      for (const h of holes) if (Math.hypot(S.wrap(u - h.u) / h.ru, (v - L * 0.4 - h.v) / h.rv) < 1.5) return;
    const a = S.at(u, clamp(v, 0, S.v1));
    if (!a.ok) return;
    let hang = normOr(rej(DOWN, a.n), a.t);
    const sd = normOr(cross(a.n, hang), a.s);
    const D = norm(
      add(add(scale(hang, Math.cos(ang)), scale(sd, Math.sin(ang))), scale(a.n, out * (1 - 0.5 * C.stress))),
    );
    const p = madd(a.p, a.n, dW),
      [Fd, N] = orient(D, rotateAxis(add(add(a.n, [0, 0.3, 0]), scale(C.L, 0.25)), D, (K() - 0.5) * 0.4));
    const c = madd(p, Fd, L * 0.5);
    if ((c[1] < C.p[1] + 1.5 && c[1] < C.ground(p[0], p[2]) + Math.min(0.08, Hh * 0.1)) || C.ko(c[0], c[1], c[2]) < 0)
      return;
    const vi = Math.floor(K() * NVAR),
      pk = sh.place(
        a.p,
        a.n,
        Fd,
        N,
        L,
        big,
        vi,
        dW + 0.03 + Lb * (lift ? 0.45 : 0.12) + K() * 0.04,
        forced ? 0.8 : 1,
        0.22,
      );
    if (pk < 0) return false;
    lift = pk;
    const cu_ = u + dot(Fd, a.s) * L * 0.4,
      cv_ = v - L * 0.2,
      rr = Math.ceil((L * 0.5) / cs),
      ci = Math.round(((S.cyl ? cu_ - S.circ * Math.floor(cu_ / S.circ) : cu_) - gu0) / cs),
      cj = Math.round(cv_ / cs);
    for (let j = Math.max(0, cj - rr); j <= Math.min(nv, cj + rr); j++)
      for (let i = ci - rr; i <= ci + rr; i++) {
        const ii = S.cyl ? (i + 10 * nu) % nu : i;
        if (ii >= 0 && ii <= nu) cover[j * GW + ii] = 1;
      }
    cands.push({
      st,
      s,
      vi,
      p: madd(a.p, a.n, lift),
      F: Fd,
      N,
      L,
      shape: big,
      base: bigCol,
      tr: 0.75,
      age,
      lim: a.n,
      gap: lift - 0.02,
      pet: lift > dW + 0.08 || C.q > 0.3,
      prio: forced ? -1 : 0.5 * noise(u * 1.5, v * 1.5, 31) + K() * 0.5,
      dk: 4,
      ao: 0.98,
      big: L > 0.22,
      wk: 0.05,
    });
    return true;
  };
  const nA = clamp(Math.round(Hh / 0.55), 3, 10),
    loose = mix(0.8, 0.3, C.care);
  for (let i = 0; i < nA; i++) {
    const t = (i + 1) / (nA + 0.5),
      sg = i % 2 ? 1 : -1,
      vb = mix(0.12, 0.85, t) * Hh + (K() - 0.5) * 0.15,
      ub = trunkU(vb),
      s0 = trunk.sAtV(vb);
    if (s0 >= trunk.P.L - 0.05) continue;
    const span = S.cyl
      ? S.circ * K.range(0.3, 0.7)
      : Math.max(0.4, (Hw * 0.95 - sg * ub * 0.9) * K.range(0.65, 0.95) * mix(0.95, 0.65, t));
    const rise = span * (mix(0.5, 0.15, C.care) * K.range(0.6, 1.3)) * (i % 3 === 0 ? 1.5 : 0.7),
      ve = Math.min(Hh * 0.97, vb + rise);
    const sagA = span * K.range(0.04, 0.1) * (1.4 - C.care),
      ka = K() * 50;
    const tiers = Math.max(1, Math.round(span / 0.8));
    const uv = line2(
      (q) => {
        const e = ss(0, 1, q);
        return [
          ub + sg * span * q ** 1.25 + (noise(q * 2.5 + ka, 0, 2) - 0.5) * 0.25 * loose * e,
          mix(vb, ve, q) +
            Math.min(0.3, span * 0.2) * Math.sin(Math.PI * q) -
            sagA * Math.sin(Math.PI * q * tiers) ** 2 +
            (noise(q * 2.5 + ka, 5, 2) - 0.5) * 0.3 * loose * e,
          0.015 * Math.sin(q * 6 + ka) - (dW - tw) * (1 - ss(0, 0.25 / span, q)),
        ];
      },
      Math.ceil(span / 0.1) + 3,
    );
    const arm = mk(uv, dW, {
      parent: trunk,
      r0: clamp(tw * 0.6, 0.008, 0.02),
      r1: 0.004,
      w0: trunk.wAt(s0),
      w1: 0.08,
      col: WOOD2,
    });
    if (!arm) continue;
    arms.push(arm);
    const kz = K() * 40;
    let s = Lb * 0.5,
      alt = 1;
    const cap = cands.length + (nBmax / nA) * 1.5,
      thinK = clamp(nBmax / nA / ((arm.P.L / (Lb * 0.45)) * 1.6), 0.35, 1);
    while (s < arm.P.L) {
      const [u, v, du, dv] = arm.uvAt(s),
        q = s / arm.P.L,
        mz = noise(s * 1.1 + kz, 1, 8) + 0.1 + 0.18 * ss(0.1, 0.6, q) + (C.care - 0.4) * 0.15 - C.stress * 0.2;
      const dl = Math.hypot(du, dv) || 1;
      for (let l = 0; l < 3; l++) {
        if (mz < 0.4 + l * 0.13 || cands.length > cap) break;
        if (K() > thinK) continue;
        const side = l === 1 ? -alt : alt,
          off = Lb * (l === 2 ? 0.45 : 0.3) * K.range(0.6, 1.1);
        const ou = (-dv / dl) * side * off + (K() - 0.5) * Lb * 0.4,
          ov = (du / dl) * side * off + Lb * 0.2;
        const dirAng = Math.atan2(S.cyl ? -ou : ou, -ov);
        const ang = clamp(dirAng * 0.35 + (K() - 0.5) * 0.6, -1.1, 1.1);
        const Lz = Lb * K.range(0.9, 1.1) * mix(1, 0.88, q * q),
          ag = mix(0.7, 0.2, q) + (l ? 0 : 0.1),
          ot = l === 1 ? 0.35 : 0.18;
        if (!bigLeaf(arm, s, u + ou, v + ov, Lz, ang, l, ag, ot) && l < 2)
          bigLeaf(arm, s, u + ou + (K() - 0.5) * Lb * 0.6, v + ov + (K() - 0.3) * Lb * 0.6, Lz, ang * 0.6, 1, ag, ot);
      }
      alt = -alt;
      s += Lb * 0.45;
    }
    for (let k = 0; k < 5; k++) {
      const e = Math.max(0, arm.P.L - k * Lb * 0.4),
        [u, v] = arm.uvAt(e);
      forced = k < 2;
      if (k > 2 && cands.length > cap) break;
      bigLeaf(arm, e, u, v + 0.02, Lb * (0.8 + 0.03 * k), (k % 2 ? 1 : -1) * 0.6, k % 2, 0.15 + k * 0.05, 0.3);
    }
    forced = false;
  }
  for (let s = 0.3 * Hh; s < trunk.P.L; s += Lb * 0.8) {
    const [u, v] = trunk.uvAt(s);
    if (noise(s, 3, 77) > 0.4 || s > trunk.P.L - Lb * 1.5)
      bigLeaf(trunk, s, u + (K() - 0.5) * Lb, v, Lb, (K() - 0.5) * 2, 0, 0.6);
  }
  const nF = Math.round(clamp(arms.length * 0.35, 1, 4) * mix(1.2, 0.7, C.care));
  for (let i = 0, tries = 0; i < nF && tries < 20 && arms.length > 2; tries++) {
    const A = arms[2 + Math.floor(K() * (arms.length - 2))],
      Bq = arms[Math.floor(K() * arms.length)];
    const ua = A.uvAt(A.P.L * 0.9),
      ub = Bq.uvAt(Bq.P.L * 0.8);
    if (Math.abs(ua[0] - ub[0]) < 0.6) continue;
    const pa = A.P.at(A.P.L * 0.9),
      pb = Bq.P.at(Bq.P.L * 0.8),
      span = dist(pa, pb);
    if (span < 0.7 || span > 3.5) continue;
    const nn = S.at(...ua.slice(0, 2)).n;
    let pts = swag(pa, pb, clamp(span * K.range(0.22, 0.35), 0.2, 0.9), 20, scale(nn, S.cyl ? 0.28 : 0.36));
    if (S.cyl) pts = pts.map((p, j) => (j % 20 ? clearOut(C, p, 0.15) : p));
    if (pts.some((p) => p[1] < C.p[1] + 0.3 || C.ko(...p) < 0) || sh.cuts(pts) > (tries < 12 ? 1 : 3)) continue;
    const st = strand(pts, {
      parent: A,
      r0: 0.007,
      r1: 0.006,
      loop: true,
      wf: (t) => A.wAt(A.P.L * 0.9) + 0.18 * Math.sin(Math.PI * t),
      col: mix3(WOOD2, GREENW, 0.5),
    });
    strands.push(st);
    i++;
    clumpAlong(
      C,
      K,
      st,
      Lb * 1.0,
      (s, z) =>
        s > 0.25 &&
        s < st.P.L - 0.25 &&
        trailLeaf(C, K, cands, st, s, clamp(z, Lb * 0.8, Lb), Math.atan2(nn[2], nn[0]) + (K() - 0.5) * 2.4, 0.35, 0.8, {
          shape: big,
          base: bigCol,
          dk: 4,
          prio: K() * 0.8,
          pet: true,
          pack: sh,
        }),
      { gap: 0.8 },
    );
  }
  for (let i = 0; i < arms.length && i < 6 * C.shag; i += 1) {
    if (C.shag < 0.4 || i > 2) break;
    const A = arms[Math.floor(K() * arms.length)];
    if (A.P.at(A.P.L)[1] < C.p[1] + 1) continue;
    const [u, v] = A.uvAt(A.P.L * 0.7),
      n = S.at(u, v).n,
      pts = rope(C, A.P.at(A.P.L * 0.7), add(n, [0, 0.6, 0]), K.range(0.5, 1.3) * clamp(Hh / 4, 0.6, 1.2), {
        lam: 0.22,
        pad: 0.34,
        gap: 0.3,
      });
    if (pts.length < 5 || sh.cuts(pts.slice(2)) > 2) continue;
    const st = strand(pts, { parent: A, r0: 0.005, r1: 0.002, w0: A.wAt(A.P.L * 0.7), w1: 0.35 });
    strands.push(st);
    clumpAlong(
      C,
      K,
      st,
      Lb * 0.6,
      (s, z) =>
        trailLeaf(
          C,
          K,
          cands,
          st,
          s,
          clamp(z * 1.5, Lb * 0.8, Lb * 0.95),
          Math.atan2(n[2], n[0]) + (K() - 0.5) * 2.6,
          mix(0.4, 0.1, s / st.P.L),
          0.6,
          { shape: big, base: bigCol, dk: 3, pet: false, pack: sh },
        ),
      { gap: 1.2 },
    );
  }
  const carriers = [];
  for (const pl of plumes) {
    const b = { u: pl.u, v: pl.v * 0.6, rv: 0 },
      su = S.cyl ? b.u : cu + (b.u - cu) * 0.7,
      kb2 = K() * 20,
      nRoot = carriers.length < 2;
    const st = mk(
      line2((t) => [mix(su, b.u, t) + (noise(t * 5 + kb2, 1, 1) - 0.5) * 0.3, mix(0, b.v + b.rv * 0.5, t)], 14),
      0.012,
      { r0: 0.008, r1: 0.003, root: 1, col: WOOD2, w1: 0.02, step: 0.3, seg: 3 },
    );
    if (st) {
      st.hide = !nRoot;
      carriers.push({ st, b });
    }
  }
  if (!carriers.length) {
    carriers.push({ st: trunk, b: { u: 0, v: Hh / 2 } });
  }
  const putT = (st, s, uu, vv, t, sg) => {
    if (t > 0.25 && t < 0.9 && K() < 0.2) return;
    const a = S.at(uu, vv);
    if (!a.ok) return;
    const T = st.P.tan(s),
      sd = normOr(cross(T, a.n), a.s);
    const [Fd, N] = orient(
      add(add(scale(T, K.range(0.5, 1.3)), scale(sd, sg * K.range(0.6, 1.2))), scale(a.n, 0.2)),
      rotateAxis(a.n, T, (K() - 0.5) * 0.8),
    );
    cands.push({
      st,
      s,
      p: madd(a.p, a.n, 0.01),
      F: Fd,
      N,
      L: Lf * mix(1.05, 0.85, t) * K.range(0.9, 1.1),
      shape: 'fig',
      base: fine,
      tr: 0.7,
      age: 0.1 + 0.15 * (1 - t),
      prio: K() * 0.7,
      dk: 1,
      lim: a.n,
      gap: 0.006,
      ao: 1,
      wk: 0.01,
    });
  };
  const every = Math.ceil(F.tongues.length / 6);
  F.tongues.forEach((g, i) => {
    if (i % every || g.v1 < 0.1 * Hh || g.w < tw0 * 0.65) return;
    const gi = Math.round((g.u0 + (g.u1 - g.u0) * 0.5 - gu0) / cs),
      gj = Math.round(mix(g.v0, g.v1, 0.5) / cs);
    if (!S.cyl && !(G[clamp(gj, 0, nv) * GW + clamp(gi, 0, nu)] > 0)) return;
    const q0 = S.at(mix(g.u0, g.u1, 0.6), mix(g.v0, g.v1, 0.6)),
      host = { P: { L: 0, at: () => madd(q0.p, q0.n, 0.008) }, wAt: () => 0.02 };
    const c = carriers.reduce((m, c) => (Math.abs(S.wrap(c.b.u - g.u0)) < Math.abs(S.wrap(m.b.u - g.u0)) ? c : m)).st;
    const ua = mix(g.u0, g.u1, 0.6),
      va = mix(g.v0, g.v1, 0.6),
      L = K.range(0.25, 0.5) * tl,
      gl = Math.hypot(g.u1 - g.u0, g.v1 - g.v0),
      ub = g.u1 + ((g.u1 - g.u0) / gl) * L * 0.7 + (K() - 0.5) * 0.15,
      vb = Math.min(Hh, g.v1 + Math.max(0.5, (g.v1 - g.v0) / gl) * L);
    const st = tongue(C, S, K, host, [ua, va], [ub, vb], 12, K() * 30, strands, putT, Lf * 0.8);
    if (!st) return;
    st.parent = c;
    st.step = 0.15;
    for (let k = 0; k < 1; k++) {
      const f = 0.5,
        s = st.P.L * f,
        q = st.P.at(s),
        fk = { P: { L: 0, at: () => q }, wAt: () => st.wAt(s) },
        sg = K() < 0.5 ? 1 : -1,
        fu = mix(ua, ub, f),
        fv = mix(va, vb, f);
      const st2 = tongue(
        C,
        S,
        K,
        fk,
        [fu, fv],
        [fu + (ub - ua) * 0.4 + sg * K.range(0.12, 0.22), Math.min(Hh, fv + K.range(0.2, 0.35))],
        6,
        K() * 30,
        strands,
        putT,
        Lf * 0.8,
      );
      if (st2) {
        st2.parent = st;
        st2.nonode = true;
      }
    }
  });
  let sc = 0;
  for (const st of strands) sc += strandGeom(C, st);
  sc = Math.min(sc, C.cap * 0.16);
  const bigs = cands.filter((c) => c.dk >= 2),
    smalls = cands.filter((c) => !(c.dk >= 2)),
    bud = C.cap - sc;
  splitFit(bigs, bud * 0.45, C.q > 0.85 ? 3 : C.q > 0.6 ? 2 : C.q > 0.35 ? 1 : -2, 4, (c) =>
    c.pet && c.L > 0.16 ? 12 : c.pet ? 3 : 0,
  );
  splitFit(smalls, (bud - usedEst(bigs)) * 0.25, C.q > 0.6 ? 1 : 0, 3, null);
  build(C, strands, bigs.concat(smalls), {
    base: fine,
    tr: 0.6,
    want: 1.0,
    lo: 0,
    hi: 0,
    share: 0.16,
    bigNodes: 12,
    fill: 1.0,
    amt: 0.12,
  });
  const left = C.cap * 0.97 - used(C),
    keepK = 1 - 0.3 * C.stress,
    WT = new Float32Array(G.length);
  if (left < 20) return;
  let totalWant = 0;
  const perCell = ((cs * cs) / (Lf * Lf * 0.52)) * keepK;
  for (let k = 0; k < G.length; k++)
    if (G[k] >= 0) {
      WT[k] =
        perCell *
        mix(0.85, 1, ss(0, 0.2, G[k])) *
        mix(1, 0.6, ss(0.3, 0.75, G[k])) *
        (cover[k] ? 0.4 : 1) *
        (0.75 + 0.5 * Math.min(1, DP[k]));
      totalWant += WT[k];
    }
  totalWant = Math.max(1, totalWant);
  let lod = 0;
  while (lod < 6 && lodTris(lod + 1) * Math.min(2200, totalWant) <= left) lod++;
  const per = lodTris(lod),
    want = Math.max(1, Math.min(2200, totalWant, Math.floor(left / per))),
    up = clamp((left - want * per) / ((lodTris(lod + 1) - per) * want)),
    gk = Math.min(1.2, Math.sqrt(totalWant / want));
  const rnd = makeRng(((S0.seed | 0) * 977 + 13) >>> 0 || 5);
  const outK = mix(0.4, 0.15, C.care),
    thK = 0.04 * mix(1.2, 0.7, C.care);
  const forms = [0, 1].map((e) => Array.from({ length: NVAR }, (_, i) => leafForm('fig', lod + e, i)));
  const looks = [];
  for (let i = 0; i < 96; i++) looks.push(leafLook(C, fine, 0.2 + (i >> 4) * 0.12, { tr: 0.7, amt: 0.12 }));
  room(C.leaf, Math.ceil(left * 0.9) + 64, Math.ceil(left) * 3 + 400);
  const col = [0, 0, 0],
    P = [0, 0, 0],
    Fd = [0, 0, 0],
    N = [0, 0, 0],
    lo = {
      p: P,
      F: Fd,
      N,
      col,
      lim: null,
      wk: 0.01,
      fl: 0.3,
      gap: 0,
      floor: -1e9,
      age: 0,
      dmg: 0,
      tr: 0,
      ao: 1,
      w: 0,
      L: 0,
      form: null,
    };
  const deal = carriers.map(() => []);
  for (let k = 0; k < G.length; k++) {
    if (!WT[k]) continue;
    const c = Math.floor((WT[k] * want) / totalWant + rnd());
    if (!c) continue;
    const u = gu0 + (k % GW) * cs,
      v = ((k / GW) | 0) * cs;
    let bd = 1e9,
      ci = 0;
    for (let i = 0; i < carriers.length; i++) {
      const q = carriers[i].b,
        d = Math.abs(S.wrap(q.u - u)) + 0.3 * Math.abs(q.v - v);
      if (d < bd) {
        bd = d;
        ci = i;
      }
    }
    deal[ci].push([k, c]);
  }
  deal.forEach((D, ci) => {
    C.B.bind(carriers[ci].st.id);
    for (const [k, c_] of D) {
      const u = gu0 + (k % GW) * cs,
        v = Math.max(((k / GW) | 0) * cs, Lf * (0.7 + 0.5 * rnd()) + cs * 0.4),
        a = S.at(u, v),
        n = a.n;
      let h = rej(DOWN, n);
      h = len(h) < 0.1 ? a.t : norm(h);
      const sd = cross(n, h),
        core = Math.min(1, G[k] / 0.3),
        dp = Math.min(1, DP[k]);
      const fu = S.cyl ? Math.cos(u / S.Rref) * S.Rref + v * 0.7 : u;
      const flow = (noise(fu * 1.5, v * 1.5, C.ns + 9) - 0.5) * 2.2,
        patch = noise(fu * 2.5, v * 2.5, C.ns + 4),
        sv = Math.min(1, v / Hh),
        row = clamp(Math.round((0.05 + 0.35 * core + 0.12 * (1 - sv) + 0.25 * (patch - 0.5)) / 0.12), 0, 5) << 4;
      lo.w = 0.02 * sv;
      const Lk = Lf * gk * (0.93 + 0.12 * core);
      for (let c = 0; c < c_; c++) {
        const lay = rnd(),
          ju = (rnd() - 0.5) * cs,
          jv = (rnd() - 0.5) * cs;
        const lift = 0.01 + lay * core * (0.02 + thK * dp),
          ang = flow + (rnd() - 0.5) * 1.5,
          ca = Math.cos(ang),
          sa = Math.sin(ang);
        const out = 0.15 + lay * core * outK + rnd() * 0.12,
          roll = (rnd() - 0.5) * 0.7,
          il = 1 / Math.sqrt(1 + out * out);
        for (let e = 0; e < 3; e++) {
          P[e] = a.p[e] + a.s[e] * ju + a.t[e] * jv + n[e] * lift;
          Fd[e] = (h[e] * ca + sd[e] * sa + n[e] * out) * il;
          N[e] = n[e] + (sd[e] * ca - h[e] * sa) * roll;
        }
        N[1] += 0.3 * lay;
        const L = looks[row + ((rnd() * 16) | 0)],
          sh = L.dmg > 0.9 ? 1 : (0.9 + 0.2 * lay) * (0.9 + 0.2 * patch);
        col[0] = L.col[0] * sh;
        col[1] = L.col[1] * sh;
        col[2] = L.col[2] * sh;
        lo.age = L.age;
        lo.dmg = L.dmg;
        lo.tr = L.tr;
        lo.ao = 0.9 + 0.1 * lay;
        lo.L = Lk * (0.88 + 0.24 * rnd());
        lo.form = forms[lay > 1 - up ? 1 : 0][(rnd() * NVAR) | 0];
        emitLeaf(C, lo);
      }
    }
  });
}
const usedEst = (l) => l.reduce((s, c) => s + lodTris(c.dk) + (c.pet && c.L > 0.16 ? 12 : c.pet ? 3 : 0), 0);
function splitFit(list, budget, lo, hi, extra) {
  const F = fit(list, budget, extra ? 0.85 : 0.95, lo, hi, extra || undefined, !extra),
    g = Math.min(extra ? 1.08 : 1.15, (1 / Math.max(F.frac, 0.3)) ** 0.5);
  list.length = 0;
  for (const c of F.list) {
    c.dk = c.lod;
    c.L *= g;
    list.push(c);
  }
}

function hanging(B, S0) {
  const C = begin(B, S0, 'hanging'),
    K = C.K;
  let H = hostInfo(C);
  const good = H && H.near < Math.max(...H.r) + 1.0 && H.kind !== 'wall' && Math.max(...H.r) > 0.01;
  const Hh = C.h,
    kind = K();
  const shape = kind < 0.45 ? 'trail' : kind < 0.8 ? 'fig' : 'strap',
    base = shape === 'trail' ? [0.035, 0.064, 0.022] : shape === 'fig' ? [0.043, 0.072, 0.019] : [0.033, 0.062, 0.03];
  const L0 =
    clamp(0.07 + 0.022 * Hh, 0.05, 0.14) *
    (shape === 'strap' ? 1.5 : shape === 'fig' ? 0.85 : 1) *
    mix(1.1, 0.85, C.I) *
    mix(1, 0.78, C.stress) *
    clamp(C.r / (0.1 * Hh + 1e-6), 0.8, 1.3) *
    clamp(Hh / 0.5, 0.5, 1);
  let axis,
    nA = normOr(C.S.n || DOWN, DOWN),
    anchors = [];
  const spread = clamp(Math.max(C.r, 0.12) * mix(1, 1.25, C.age), 0.1, 0.8);
  const strands = [],
    cands = [];
  if (good) unionHost(C, H);
  let at;
  let half = spread,
    rad = 0.1,
    vertical = false;
  if (good) {
    const path = path3(H.pts);
    const T0 = path.tan(H.s0);
    axis = T0;
    vertical = Math.abs(T0[1]) > 0.7;
    const rAt = (s) => {
      let i = 1;
      while (i < H.cum.length - 1 && H.cum[i] < s) i++;
      return mix(H.r[i - 1], H.r[i], clamp((s - H.cum[i - 1]) / (H.cum[i] - H.cum[i - 1])));
    };
    rad = rAt(H.s0);
    const over = clamp(H.s0, Math.min(spread, H.L / 2), Math.max(H.L / 2, H.L - spread));
    at = (v, a) => {
      const s = clamp(over + v, 0, H.L),
        c = path.at(s),
        T = path.tan(s);
      let e1 = normOr(rej(UP, T), anyPerp(T));
      if (vertical) e1 = anyPerp(T);
      const n = norm(rotateAxis(e1, T, a));
      let p = madd(c, n, rAt(s));
      if (C.senv(...p) < -0.005 && C.senv(...p) > -0.1) p = clearOut(C, p, 0);
      return { p, n, c };
    };
  } else {
    rad = 0.06;
    const q = C.p;
    const d = C.senv(...q);
    let n = nA;
    if (Math.abs(nA[1]) > 0.7 && d < 1.0 && d > -0.5) {
      const g = grad(C.senv, madd(q, nA, 0.05));
      if (Math.abs(g[1]) < 0.7 || d > 0.1) n = g;
    }
    nA = n;
    const flat = Math.abs(n[1]) < 0.7;
    let o = q.slice();
    if (d < 0.6) o = flat ? madd(q, n, -d) : q.slice();
    axis = flat ? norm(cross(UP, n)) : normOr(rej(C.off, UP), rotateAxis([1, 0, 0], UP, K() * TAU));
    const side = cross(axis, UP);
    at = (v, a) => {
      if (flat) {
        const p = add(madd(o, axis, v), [0, Math.cos(a) * 0.08, 0]);
        const e = C.solid(...madd(p, n, 0.02));
        return { p: Math.abs(e) < 0.2 && d < 0.6 ? madd(p, n, -e + 0.02) : p, n };
      }
      const nn = norm([side[0] * Math.sin(a), -Math.abs(Math.cos(a)) * 0.6 - 0.2, side[2] * Math.sin(a)]);
      return { p: add(madd(o, axis, v), scale([0, Math.cos(a) * 0.03, 0], 1)), n: nn };
    };
  }
  C.rootProbe = add(madd(C.p, nA, 0.15), [0, -0.2, 0]);
  setupKeep(C, good ? { u0: 0, u1: TAU, v0: -spread, v1: spread, hd: C.hd, at: (u, v) => at(v, u) } : null);
  const clumpS = clamp(C.r, 0.08, 0.5);
  let collar;
  const turns = good ? (vertical ? 1.5 : K.range(1.2, 2.2)) : 1;
  const cpts = line2((t) => {
    const a = at(mix(-half, half, t), t * TAU * turns + (good ? 0 : 1));
    return madd(a.p, a.n, 0.008);
  }, 30);
  collar = strand(cpts, { r0: 0.009, r1: 0.007, loop: true, w0: 0, w1: 0.01, col: mix3(WOOD, GREENW, 0.4) });
  strands.push(collar);
  const nC = Math.round(clamp(14 + 120 * clumpS, 14, 60) * mix(1, 0.6, C.stress));
  for (let i = 0; i < nC; i++) {
    const v = (K() + K() - 1) * half,
      a = good ? (vertical ? K() * TAU : (K() - 0.5) * TAU * 0.95) : K() * TAU,
      q = at(v, a);
    const lift = K.range(0.01, 0.35) * clumpS + 0.012,
      p = madd(q.p, q.n, lift);
    const D = jit3(K, add(add(scale(q.n, 0.6), [0, -0.6, 0]), scale(axis, Math.sign(v) * 0.5)), 1.2);
    const [F, N] = orient(D, jit3(K, add(add(q.n, [0, 0.8, 0]), scale(C.L, 0.4)), 0.8));
    let sN = 0,
      bd = 1e9;
    for (let j = 0; j <= 30; j++) {
      const e = dist(cpts[j], q.p);
      if (e < bd) {
        bd = e;
        sN = (j / 30) * collar.P.L;
      }
    }
    cands.push({
      st: collar,
      s: sN,
      p,
      F,
      N,
      L: L0 * K.range(0.9, 1.35),
      shape,
      age: 0.55,
      lim: q.n,
      gap: lift,
      pet: lift > 0.04 && L0 > 0.07,
      prio: K() * 0.9,
      dk: 0,
      ao: mix(0.9, 1, lift / 0.08),
      wk: 0.03,
    });
  }
  const nS = clamp(
    Math.round((4 + Hh * 2.6) * mix(0.75, 1.2, C.age) * mix(1.1, 0.75, C.care) * mix(1, 0.7, C.stress)),
    4,
    18,
  );
  const lead = (K() - 0.5) * 1.0,
    lead2 = lead > 0 ? lead - 0.7 : lead + 0.7,
    drift = add(scale(C.off, 0.3), scale(rej(C.L, UP), 0.08));
  const wmax = clamp(0.12 + Hh * 0.13, 0.15, 0.5);
  for (let i = 0; i < nS; i++) {
    let x = ((i + K.range(0.1, 0.9)) / nS) * 2 - 1;
    x = mix(x, lead, 0.15);
    const env1 = Math.max(1 - Math.abs(x - lead) * 0.75, 0.8 - Math.abs(x - lead2) * 0.8, 0.35);
    let L = Hh * 0.95 * env1 * (K() < 0.3 ? K.range(0.4, 0.6) : K.range(0.75, 1.25));
    L = Math.max(0.2, Math.min(L, Hh));
    if (i === Math.round(((lead + 1) / 2) * (nS - 1))) L = Hh * 0.97;
    const sg = i % 2 ? 1 : -1,
      a = good && !vertical ? sg * K.range(1.4, 2.9) : K() * TAU + i * GOLD,
      q = at(x * half, a);
    let out = normOr([q.n[0], 0, q.n[2]], [Math.cos(i), 0, Math.sin(i)]);
    out = jit3(K, add(out, scale(axis, x * 0.4)), 0.8);
    if (!good && Math.abs(nA[1]) > 0.7) out = normOr([Math.cos(i * GOLD), 0, Math.sin(i * GOLD)]);
    const pts = rope(C, madd(q.p, q.n, 0.005), [out[0], K.range(-0.6, 0.3), out[2]], L, {
      lam: K.range(0.03, 0.08) + clumpS * 0.15 * (vertical || !good ? 1.5 : 1),
      wa: K.range(0.04, 0.1) * mix(1.2, 0.7, C.care),
      drift,
      pad: 0.04,
      gap: 0.1,
    });
    if (pts.length < 3) continue;
    const pl = path3(pts).L;
    const st = strand(pts, {
      parent: collar,
      r0: 0.0045,
      r1: 0.0018,
      w0: 0.01,
      w1: 0.01 + wmax * (pl / Hh) ** 1.2,
      col: mix3(WOOD2, GREENW, 0.55),
      col2: GREENW,
      step: mix(0.3, 0.18, C.q),
    });
    strands.push(st);
    let az = Math.atan2(out[2], out[0]) + K();
    const dens = K.range(0.16, 0.26) * (shape === 'strap' ? 0.7 : 1) * mix(1, 1.4, C.stress),
      sparse = K.range(0.7, 1.5),
      zk = K.range(0.85, 1.15);
    clumpAlong(
      C,
      K,
      st,
      L0 * zk,
      (s, z) => {
        az += GOLD * K.range(0.7, 1.3);
        trailLeaf(C, K, cands, st, s, z, az, mix(0.6, 0.1, s / pl), 0.75, { shape, pet: C.cap > 2000, dk: 0 });
      },
      { gap: dens, sparse },
    );
    anchors.push(st);
  }
  if (Hh > 1 && anchors.length > 3 && K() < 0.8) {
    const A = at(-half, 2.2),
      Bq = at(half * 0.9, -2.2);
    const ax2 = normOr(rej(add(Bq.n, [0.2, 0, 0.1]), UP), [1, 0, 0]);
    const b2 = good ? madd(at(half, vertical ? 2 : 2.2).p, [0, 0, 0], 0) : Bq.p;
    const pa = good ? at(-half, 2.2).p : A.p;
    const sag = Hh * K.range(0.3, 0.5),
      pts = swag(pa, b2, sag, 20, scale(good ? normOr(rej(A.n, UP), ax2) : nA, clumpS * 0.8 + (vertical ? 0.3 : 0)));
    if (
      pts.every((p, j) => j < 2 || j > 18 || (C.ko(...p) > 0 && C.solid(...p) > 0 && p[1] > C.ground(p[0], p[2]) + 0.1))
    ) {
      const st = strand(pts, {
        parent: collar,
        r0: 0.004,
        r1: 0.0035,
        loop: true,
        wf: (t) => 0.01 + ((0.25 * wmax) / 0.5) * Math.sin(Math.PI * t),
      });
      strands.push(st);
      clumpAlong(C, K, st, L0 * 0.95, (s, z, k) =>
        trailLeaf(C, K, cands, st, s, z, k * GOLD, 0.4, 0.9, { shape, pet: C.cap > 2000, dk: 0 }),
      );
    }
  }
  build(C, strands, cands, {
    base,
    tr: 0.65,
    want: 0.8,
    lo: C.q > 0.75 ? 2 : C.q > 0.4 ? 1 : 0,
    hi: 6,
    share: 0.18,
    vary: shape === 'trail' ? 0.4 * C.I : 0,
    vcol: [0.085, 0.1, 0.045],
  });
}
export const CATALOG = {
  pothos: { kind: 'vine', stiff: 0.6, build: pothos },
  creeper: { kind: 'vine', stiff: 0.7, build: creeper },
  hanging: { kind: 'vine', stiff: 0.25, build: hanging },
};
