import {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  clamp,
  mix,
  ss,
  DOWN,
  DEG,
  perp,
  curve,
  tagOfTile,
  tileFor,
  template,
  frameOf,
} from './form.js';
import { POSES } from './specimens.js';
import { track, plen } from './phys.js';

const jit = (r, a) => (r() * 2 - 1) * a;
const rv = (r, a) => [jit(r, a), jit(r, a), jit(r, a)];
const horiz = (v, alt = [0, 0, 1]) => {
  const h = [v[0], 0, v[2]],
    l = len(h);
  return l < 1e-3 ? alt : scale(h, 1 / l);
};
const safe = (v, alt) => (len(v) < 1e-4 ? alt : norm(v));

export function facing(pl, p, face) {
  const o = pl.o,
    eye = o.eye ? norm(sub(o.eye, p)) : face || o.face || [0, 0, 1];
  let w = norm(add(add(scale(face || eye, 0.6), scale(eye, o.turn ?? 0.6)), [0, o.sky ?? 0.7, 0]));
  const S = pl.env.sun;
  if (S && o.sun) {
    let s = S;
    if (o.sun < 0 && dot(S, eye) < 0) s = norm([-S[0], Math.max(0.15, -S[1] * 0.3 + 0.45), -S[2]]);
    w = norm(mix3(w, s, Math.abs(o.sun)));
  }
  return w;
}

export const AGES = {
  y: {
    col: [1.3, 1.28, 0.93],
    tr: 1.45,
    gloss: 2,
    age: 0.2,
    poses: ['open', 'arch', 'lift', 'cup'],
    droop: 0.35,
    size: 0.9,
  },
  m: {
    col: [0.97, 0.98, 1.02],
    tr: 0.95,
    gloss: 0,
    age: 0.42,
    poses: ['arch', 'dome', 'open', 'hang', 'cup'],
    droop: 0.6,
    size: 1,
  },
  o: {
    col: [0.86, 0.84, 1.02],
    tr: 0.72,
    gloss: 1,
    age: 0.62,
    poses: ['hang', 'arch', 'curl', 'dome'],
    droop: 0.85,
    size: 1.08,
  },
};
export function character(pl, k, o = {}) {
  const r = pl.r,
    key = k || ((x) => (x < 0.25 ? 'y' : x < 0.78 ? 'm' : 'o'))(r()),
    A = AGES[key] || AGES.m,
    w = pl.o.ages ?? 1;
  const p0 = r.pick(A.poses),
    p1 = r.pick(A.poses);
  return {
    key,
    A,
    col: A.col.map((c) => mix(1, c, w)),
    tr: mix(1, A.tr, w),
    gloss: o.gloss ?? A.gloss,
    poses: [p0, p0, p1],
    rnd: r(),
    tone: (o.tone ?? 1) * (0.94 + 0.12 * r()),
  };
}

export function leaf(pl, a, out, N, s, o = {}) {
  const H = pl.H,
    r = pl.r,
    E = pl.env,
    age = o.age ?? 0.4;
  const C = o.ch,
    shape = o.shape || (age < 0.25 ? H.young : r.pick(H.shapes)),
    pose = o.pose || (C ? r.pick(C.poses) : r.pick(H.poses));
  let lod = pl.o.lod ?? E.lod(a, s);
  if (o.hero) lod = Math.max(0, lod - 1);
  const T = template(shape, pose, lod, 0),
    bend = curve((POSES[pose] || POSES.arch).bend, 0.5) * 0.75;
  const stalk = (o.stalk ?? H.stalk) * s * (0.75 + 0.5 * r()),
    scatter = o.scatter ?? pl.o.scatter ?? 0.5;
  let Z = norm(add(N, rv(r, scatter))),
    d = safe(perp(out, Z), safe(perp(DOWN, Z), anyPerp(Z)));
  d = norm(add(d, scale(Z, jit(r, 0.3))));
  let p, F;
  for (let k = 0; k < 3; k++) {
    p = madd(madd(a, d, stalk * (1 - k * 0.3)), Z, stalk * 0.4);
    const [X, F0, Z0] = frameOf(d, Z);
    F = add(scale(F0, Math.cos(-bend)), scale(Z0, Math.sin(-bend)));
    const Z1 = cross(X, F),
      W = (q) => add(p, add(add(scale(X, q[0] * s), scale(F, q[1] * s)), scale(Z1, q[2] * s)));
    const tip = W(T.tip),
      mid = W(T.midp);
    if (E.free(mid) < 0 || E.free(tip) < -s * 0.3) return null;
    if (
      !E.hits ||
      !(E.hits(a, p) || E.hits(p, tip) || E.hits(mid, W(T.edge)) || E.hits(mid, W([-T.edge[0], T.edge[1], T.edge[2]])))
    )
      break;
    if (k === 2) return null;
    const q = E.near(mid, s);
    d = norm(add(rotateAxis(d, Z, (r() < 0.5 ? 1 : -1) * 0.9), q ? scale(q.n, 0.5) : [0, 0, 0]));
    s *= 0.9;
  }
  const young = 1 - ss(0.1, 0.45, age),
    v = (C ? 0.96 + 0.08 * r() : 0.93 + 0.14 * r()) * (o.tone ?? 1) * pl.tone,
    along = o.along ?? 0.5;
  const col = C
    ? mix3(H.col, H.fresh, young * 0.35).map((c, i) => c * C.col[i] * v * mix(0.93, 1.06, along))
    : scale(mix3(H.col, H.fresh, young * 0.8), v);
  const trv = C
    ? (H.tr * (o.tr ?? 1) * C.tr + young * 0.05 + jit(r, 0.02)) * mix(0.92, 1.08, along)
    : H.tr * (o.tr ?? 1) + young * 0.1 + jit(r, 0.04);
  const rnd = C ? clamp(C.rnd * 0.8 + r() * 0.2) : r(),
    tile = tileFor(shape, pl.n),
    tv = C ? 4 + C.gloss * 4 + ((pl.n++ >> 2) & 3) : (pl.n++ >> 2) & 3;
  return pl.O.leaf({
    p,
    d: F,
    u: Z,
    roll: 0,
    s,
    shape,
    pose,
    lod,
    flip: r() < 0.5 ? 1 : 0,
    wide: 0.9 + 0.2 * r(),
    col,
    age,
    dmg: 0,
    mode: H.mode ?? 1,
    tr: clamp(trv * (pl.o.tr ?? 1), 0.3, C ? 1.25 : 1.1),
    ao: o.ao ?? 0.9,
    rnd,
    id: o.id ?? pl.id,
    tag: tagOfTile(tile, tv),
    sway: o.sway || 0,
    ph: 0,
    flut: 0.12 + 0.1 * r(),
    from: stalk > 0.004 ? a : null,
    nrm: N,
    nk: o.nk ?? 0.25,
    hero: o.hero,
  });
}

export function ranks(pl, P, o = {}) {
  const H = pl.H,
    r = pl.r,
    tr = track(P),
    L = tr.L;
  if (L < 0.03) return;
  const s0 = o.s ?? pl.size,
    gap = (o.gap ?? H.gap * 1.0) * s0,
    mid = tr.at(L / 2).p;
  const C = o.ch || (pl.o.ages && !o.follow ? character(pl) : null);
  let N0 = norm(add(o.N || facing(pl, mid, o.face), rv(r, o.tilt ?? 0.4)));
  const id = o.id ?? (pl.id + (pl.sprays = (pl.sprays || 0) + 1) * 7) & 31;
  const tone = C ? C.tone : (o.tone ?? 1) * (0.9 + 0.2 * r()),
    dens = o.dens || (() => 1),
    sizeAt = o.sizeAt || ((t) => mix(1.05, 0.55, t * t));
  let side = r() < 0.5 ? 1 : -1;
  for (
    let s = (o.t0 ?? 0.08) * L + gap * r() * 0.5;
    s < (o.t1 ?? 1) * L;
    s += gap * (0.7 + 0.6 * r()) * mix(1, 0.75, s / L)
  ) {
    const t = s / L;
    side = -side;
    if (r() > dens(t)) continue;
    const { p, T } = tr.at(s),
      N = o.follow ? norm(mix3(N0, facing(pl, p, o.face), 0.6)) : N0;
    const lat = safe(cross(T, o.plane || N), anyPerp(T)),
      sz = s0 * sizeAt(t) * (C ? C.A.size * (0.84 + 0.32 * r()) : 0.78 + 0.44 * r());
    for (let c = 0; c < (H.pair ? 2 : 1); c++) {
      const sd = c ? -side : side;
      const out = norm(
        add(
          add(scale(lat, sd * (o.spread ?? 1)), scale(T, o.fwd ?? 0.55)),
          add([0, -(o.droop ?? (C ? C.A.droop : 0.6)), 0], rv(r, 0.3)),
        ),
      );
      const age = o.age ? o.age(t) : C ? C.A.age - 0.12 * t : mix(0.45, 0.12, t);
      leaf(pl, p, out, N, sz, {
        age: clamp(age + jit(r, C ? 0.03 : 0.06)),
        id,
        tone,
        sway: o.sway ? o.sway(t) : 0,
        ao: o.ao ?? 0.9,
        tr: o.tr,
        stalk: o.stalk,
        scatter: o.scatter,
        ch: C,
        along: t,
        hero: o.hero,
        nk: o.nk,
      });
    }
  }
  if (o.tip !== false && (o.t1 ?? 1) >= 1) {
    const { p, T } = tr.at(L);
    leaf(pl, p, T, N0, s0 * 0.45, {
      age: 0.1,
      id,
      tone,
      sway: o.sway ? o.sway(1) : 0,
      pose: 'young',
      stalk: 0.2,
      ch: C,
      along: 1,
      hero: o.hero,
    });
  }
}

function stem(pl, P, r0, r1, sway, o = {}) {
  const st = pl.stem(P, r0, r1, { woody: o.woody ?? 0.3, seg: o.seg });
  st.sway = st.pts.map((_, i) => sway(i / (st.pts.length - 1)));
  return st;
}

export function posed(pl, P, o = {}) {
  const r = pl.r,
    real = plen(P);
  if (P.length < 2 || real < 0.05) return P;
  const C = o.ch || character(pl, o.age, o),
    s = (o.s ?? pl.size) * (o.k ?? 1),
    rad = o.r ?? clamp(0.0025 + real * 0.0018, 0.0028, 0.006);
  const b = o.base || 0,
    top = o.sway ?? clamp(0.1 + real * 0.28, 0.1, 0.65),
    sway = (t) => b + top * Math.pow(t, 1.2);
  stem(pl, P, rad, rad * 0.4, sway, { woody: o.woody ?? (real > 1.2 ? 0.5 : 0.25) });
  const id = (pl.id + (pl.sprays = (pl.sprays || 0) + 1) * 7) & 31,
    plane = o.plane || horiz(o.face || [0, 0, 1]);
  const N = o.N || norm(add(facing(pl, P[P.length >> 1], o.face), rv(r, 0.3)));
  const sizeAt =
    o.sizeAt ||
    ((t) =>
      curve(
        [
          [0, 0.85],
          [0.25, 1.12],
          [0.6, 1],
          [1, 0.45],
        ],
        t,
      ));
  const common = {
    ch: C,
    id,
    N,
    plane,
    tilt: 0,
    face: o.face,
    gap: o.gap ?? pl.H.gap * 1.05,
    tr: o.tr,
    ao: o.ao,
    droop: o.droop,
    scatter: o.scatter ?? 0.35,
    hero: o.hero,
    nk: o.nk ?? 0.35,
    stalk: o.stalk,
    fwd: o.fwd,
    spread: o.spread,
  };
  ranks(pl, P, { ...common, s, sway, t0: o.t0 ?? 0.06, dens: o.dens, sizeAt });
  let kids = o.kids ?? (real > 0.6 ? Math.round(real * 2) : 0);
  if (typeof kids === 'number') {
    const n = kids;
    let sd = r() < 0.5 ? 1 : -1;
    kids = [];
    for (let k = 0; k < n; k++) {
      sd = -sd;
      kids.push([mix(0.15, 0.72, (k + 0.2 + 0.6 * r()) / n), sd, (o.kid ?? 0.38) * (0.75 + 0.5 * r())]);
    }
  }
  const tr = track(P);
  for (const [t, sd, share, ang] of kids) {
    const q = tr.at(t * tr.L),
      lat = safe(cross(q.T, plane), anyPerp(q.T)),
      L = real * share * (Array.isArray(o.kids) ? 1 : 1.15 - t * 0.6);
    const a = (ang ?? (o.ang ?? 58) + jit(r, 12)) * DEG;
    let d = norm(add(scale(q.T, Math.cos(a)), scale(lat, sd * Math.sin(a))));
    const n = Math.max(6, Math.round(L / 0.04)),
      K = [q.p],
      give = (o.give ?? 0.7) * (0.04 + 0.05 * L),
      off = jit(r, 0.25) + (o.out ?? 0.08);
    let p = q.p;
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      d = norm(add(d, add(scale(DOWN, give * (0.5 + u)), scale(plane, off * 0.15 * (1 - u)))));
      if (u > 0.85) d = norm(add(d, scale(lat, sd * 0.12)));
      const nx = pl.env.push(madd(p, d, L / n), 0.03);
      if (i > 2 && pl.env.free(nx) < 0) break;
      K.push(nx);
      p = nx;
    }
    if (K.length < 3) continue;
    const b0 = sway(t),
      ks = (u) => b0 + 0.15 * u;
    stem(pl, K, rad * 0.65, rad * 0.3, ks, { woody: 0.2 });
    ranks(pl, K, { ...common, N: norm(add(N, rv(r, 0.18))), s: s * 0.9, sway: ks, t0: 0.12 });
  }
  return P;
}

export function line(pl, P, o = {}) {
  const H = pl.H,
    r = pl.r,
    tr = track(P),
    L = tr.L;
  if (L < 0.03) return;
  const s0 = o.s ?? pl.size,
    gap = o.gap ?? 0.6,
    dens = o.dens || (() => 1),
    sizeAt = o.sizeAt || (() => 1);
  const segs = (o.segs || [[0, o.age || 'm']]).map(([t, k, tone]) => ({
    t,
    C: character(pl, k, { tone }),
    id: (pl.id + (pl.sprays = (pl.sprays || 0) + 1) * 7) & 31,
    tilt: rv(r, o.tilt ?? 0.2),
  }));
  const eyeAt = (p) => (pl.o.eye ? norm(sub(pl.o.eye, p)) : norm(o.face || pl.o.face || [0, 0, 1]));
  const [runN, skip] = o.runs || [5, 0.7];
  let side = r() < 0.5 ? 1 : -1,
    left = 2 + Math.floor(r() * runN),
    s = (o.t0 ?? 0) * L + gap * s0 * r() * 0.5;
  const end = (o.t1 ?? 1) * L;
  while (s <= end) {
    const t = s / L,
      { p, T, i } = tr.at(s),
      eye = eyeAt(p),
      sz = s0 * sizeAt(t) * (0.86 + 0.28 * r());
    const fore = Math.max(o.fore ?? 0.45, len(perp(T, eye)));
    let step = ((gap * sz) / fore) * (0.8 + 0.4 * r());
    if (--left < 0) {
      step += ((skip * sz) / fore) * (0.6 + 0.8 * r());
      left = Math.max(1, Math.round(runN * (0.6 + 0.8 * r())));
    }
    s += step;
    if (r() > dens(t)) continue;
    side = -side;
    let g = segs[0];
    for (const q of segs) if (q.t <= t) g = q;
    const C = g.C,
      host = o.nrm ? o.nrm[i] : null;
    let N = norm(add(o.N || facing(pl, p, o.face), g.tilt));
    if (host) N = norm(mix3(N, norm(add(host, [0, 0.5, 0])), o.hostK ?? 0.45));
    const Tv = safe(perp(T, eye), DOWN);
    let lat = safe(cross(Tv, eye), anyPerp(Tv));
    const level = 1 - Math.abs(Tv[1]);
    let sd = side;
    if (level > 0.5 && o.under != null) {
      const below = lat[1] < 0 ? 1 : -1;
      sd = r() < o.under ? below : -below;
    }
    let out = norm(
      add(
        add(scale(lat, sd * (o.spread ?? 1)), scale(Tv, o.fwd ?? 0.45)),
        add([0, -(o.droop ?? C.A.droop), 0], rv(r, o.jit ?? 0.22)),
      ),
    );
    if (host) out = norm(madd(out, host, o.stand ?? 0.35));
    const lo = {
      age: clamp(C.A.age + jit(r, 0.04)),
      id: g.id,
      tone: C.tone,
      sway: o.sway ? o.sway(t) : 0,
      ao: o.ao ?? 0.9,
      tr: o.tr,
      stalk: o.stalk,
      scatter: o.scatter ?? 0.35,
      ch: C,
      along: t,
      hero: o.hero,
      nk: o.nk ?? 0.3,
    };
    leaf(pl, p, out, N, sz * C.A.size, lo);
    if (o.back && r() < o.back)
      leaf(pl, p, norm(add(add(scale(lat, -sd), scale(Tv, 0.3)), add([0, -0.6, 0], scale(eye, -0.5)))), N, sz * 0.85, {
        ...lo,
        stalk: (o.stalk ?? H.stalk) * 0.8,
      });
  }
}

export function imbue(pl, leaves, k, o = {}) {
  const C = character(pl, k, o),
    id = (pl.id + (pl.sprays = (pl.sprays || 0) + 1) * 7) & 31,
    H = pl.H;
  if (!leaves.length) return C;
  const lean = o.lean || rv(pl.r, o.tilt ?? 0.5),
    share = o.share ?? 0.3;
  let avg = 0;
  for (const l of leaves) avg += l.col[1];
  avg /= leaves.length;
  for (const l of leaves) {
    const calm = mix(1, avg / (l.col[1] || avg), o.calm ?? 0.5);
    l.col = l.col.map((c, i) => c * C.col[i] * C.tone * calm);
    l.tr = clamp(mix(l.tr, H.tr * (pl.o.tr ?? 1), 0.5) * C.tr, 0.3, 1.2);
    l.age = clamp(mix(l.age, C.A.age, 0.6));
    l.rnd = clamp(C.rnd * 0.8 + l.rnd * 0.2);
    l.id = id;
    l.tag = TAG_OF(l.tag, 4 + C.gloss * 4 + ((l.tag - 1500) & 3));
    if (o.k) l.s *= o.k;
    const Z = frameOf(l.d, l.u, l.roll || 0)[2];
    l.u = norm(add(Z, scale(lean, share)));
    l.roll = 0;
    if (l.nrm) {
      l.nrm = norm(add(l.nrm, scale(lean, 0.8)));
      l.nk = Math.max(l.nk || 0, o.nk ?? 0.3);
    }
  }
  return C;
}
const TAG_OF = (tag, v) => tagOfTile(Math.floor((tag - 1500) / 20), v);

export function sprigs(pl, P, o = {}) {
  const r = pl.r,
    tr = track(P),
    n = o.n ?? Math.round(tr.L * 3),
    s = o.s ?? pl.size;
  const eyeAt = (p) => (pl.o.eye ? norm(sub(pl.o.eye, p)) : norm(o.face || pl.o.face || [0, 0, 1]));
  const segs = o.segs || [[0, 'm']];
  for (let k = 0; k < n; k++) {
    const t = mix(o.t0 ?? 0.05, o.t1 ?? 0.95, (k + 0.15 + 0.7 * r()) / n);
    if (o.dens && r() > o.dens(t)) continue;
    const { p, T } = tr.at(t * tr.L),
      eye = eyeAt(p),
      Tv = safe(perp(T, eye), DOWN),
      lat = safe(cross(Tv, eye), anyPerp(Tv));
    const below = lat[1] < 0 ? lat : scale(lat, -1),
      up = r() < (o.up ?? 0.25);
    let key = segs[0][1];
    for (const q of segs) if (q[0] <= t) key = q[1];
    if (r() < 0.3) key = r.pick(['y', 'm']);
    const L = (o.len ?? 0.35) * (0.6 + 0.8 * r()) * (up ? 0.7 : 1),
      m = 8,
      K = [p];
    let d = norm(
        add(add(scale(Tv, o.trail ?? 0.8), scale(below, up ? -0.9 : 0.7)), add(scale(eye, jit(r, 0.4)), rv(r, 0.25))),
      ),
      q = p;
    for (let i = 1; i <= m; i++) {
      d = norm(add(d, scale(DOWN, (o.give ?? 0.16) * (0.5 + i / m))));
      const nx = pl.env.push(madd(q, d, L / m), 0.03);
      if (i > 2 && pl.env.free(nx) < 0) break;
      K.push(nx);
      q = nx;
    }
    if (K.length < 4) continue;
    const b = o.sway ? o.sway(t) : 0;
    posed(pl, K, {
      age: key,
      s: s * (o.sizeAt ? o.sizeAt(t) : 1) * 0.9,
      kids: 0,
      base: b,
      sway: 0.12,
      face: horiz(eye),
      plane: horiz(eye),
      gap: o.gap ?? 0.5,
      tr: o.tr,
      t0: 0.15,
      droop: o.droop ?? 0.7,
      scatter: o.scatter ?? 0.4,
      r: 0.003,
      sizeAt: (u) =>
        curve(
          [
            [0, 0.9],
            [0.3, 1.05],
            [1, 0.55],
          ],
          u,
        ),
      N: norm(add(facing(pl, p, o.face), rv(r, 0.3))),
    });
  }
}

export function drape(pl, P, o = {}) {
  const r = pl.r,
    tr = track(P),
    open = o.open,
    kinds =
      o.kinds ||
      (open ? ['long', 'trail', 'hook', 'cross', 'whip', 'trail'] : ['long', 'trail', 'full', 'hook', 'cross', 'rope']);
  for (const [t, w, L, n, age] of o.groups) {
    const l0 = pl.O.leaves.length,
      lead = Math.floor(r() * n);
    for (let i = 0; i < n; i++) {
      const x = n > 1 ? (i + 0.2 + 0.6 * r()) / n : 0.5,
        u = clamp(t + ((x - 0.5) * w) / tr.L, 0.005, 0.995),
        q = tr.at(u * tr.L);
      const len1 =
          i === lead
            ? L
            : open
              ? L * (0.4 + 0.45 * r()) * (1 - (0.45 * Math.abs(i - lead)) / n)
              : L * (0.35 + 0.5 * r()) * (1 - 0.5 * Math.abs(x - 0.5) * 2 * 0.8),
        f = o.faceAt ? o.faceAt(q.p) : horiz(o.face || [0, 0, 1]),
        N = o.nrm?.[q.i] || f;
      const d = norm(
        add(add(horiz(N, f), scale(f, o.out ?? 0.4)), [(r() - 0.5) * 0.7, o.rise ?? 0.15, (r() - 0.5) * 0.7]),
      );
      const l1 = pl.O.leaves.length;
      pl.strand(q.p, d, len1, {
        kind: len1 < (open ? 0.3 : 0.55) ? 'tuft' : r.pick(kinds),
        s: (o.s ?? pl.size) * (0.92 + 0.16 * r()),
        face: f,
        gap: o.gap,
        loose: o.loose ?? (open ? 0.5 : 0.3),
        r: o.r ?? 0.0045,
        stalk: o.stalk,
        tr: o.tr,
        clear: o.clear,
        base: o.sway ? o.sway(u) : 0,
        pitch: o.pitch,
      });
      if (o.ages !== 0 && !age)
        imbue(pl, pl.O.leaves.slice(l1), i === lead ? r.pick(['m', 'o']) : r.pick(['y', 'm', 'm', 'o']), o.imbue || {});
    }
    if (age) imbue(pl, pl.O.leaves.slice(l0), age, o.imbue || {});
  }
}
