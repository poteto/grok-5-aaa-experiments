import {
  Organs,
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
  makeRng,
  clamp,
  mix,
  ss,
  UP,
  DOWN,
  TAU,
  DEG,
  dist,
  perp,
  curve,
  tileFor,
  tagOfTile,
  template,
  frameOf,
} from './form.js';
import { CLUSTERS, STRANDS, POSES } from './specimens.js';
import { track, even, shoot, bendLength, braid, smoothPath, plen, catmull } from './phys.js';

export const HABIT = {
  pothos: {
    surf: 'pothos',
    shapes: ['pothos', 'pothos', 'pothosY'],
    young: 'pothosY',
    poses: ['arch', 'hang', 'open', 'arch', 'curl'],
    size: 0.16,
    gap: 0.4,
    stalk: 0.45,
    col: [0.028, 0.058, 0.021],
    fresh: [0.048, 0.088, 0.024],
    tr: 0.6,
    stem: [0.05, 0.062, 0.026],
    wood: [0.075, 0.06, 0.04],
    r: 0.011,
    turn: 0.55,
    pitch: -45,
    lift: 35,
    spread: 65,
    jit: 16,
    clusters: ['fan', 'shingle', 'solo', 'reach', 'crown'],
  },
  philo: {
    surf: 'philo',
    shapes: ['philo'],
    young: 'philo',
    poses: ['hang', 'arch', 'open', 'curl'],
    more: ['cup', 'twist'],
    size: 0.11,
    gap: 0.5,
    stalk: 0.5,
    col: [0.03, 0.062, 0.022],
    fresh: [0.056, 0.095, 0.026],
    tr: 0.7,
    stem: [0.05, 0.07, 0.025],
    wood: [0.06, 0.06, 0.03],
    r: 0.004,
    turn: 0.45,
    pitch: -50,
    lift: 25,
    spread: 60,
    jit: 18,
    clusters: ['shingle', 'fan', 'solo'],
  },
  cling: {
    surf: 'philo',
    shapes: ['philo', 'pothosY'],
    young: 'pothosY',
    poses: ['open', 'arch', 'dome', 'curl', 'arch'],
    size: 0.09,
    gap: 0.42,
    stalk: 0.32,
    col: [0.026, 0.056, 0.021],
    fresh: [0.045, 0.085, 0.024],
    tr: 0.62,
    stem: [0.045, 0.06, 0.024],
    wood: [0.07, 0.058, 0.04],
    r: 0.006,
    turn: 0.45,
    pitch: -55,
    lift: 20,
    spread: 62,
    jit: 20,
    clusters: ['shingle', 'fan', 'solo'],
  },
  cissus: {
    surf: 'twiner',
    shapes: ['cissus', 'cissus', 'arrow'],
    young: 'cissus',
    poses: ['arch', 'dome', 'open', 'curl', 'hang'],
    more: ['cup', 'twist', 'lift'],
    size: 0.12,
    gap: 0.45,
    stalk: 0.5,
    col: [0.04, 0.072, 0.021],
    fresh: [0.07, 0.11, 0.026],
    tr: 0.75,
    stem: [0.07, 0.06, 0.03],
    wood: [0.085, 0.068, 0.05],
    r: 0.006,
    turn: 0.3,
    pitch: -35,
    lift: 30,
    spread: 65,
    jit: 25,
    clusters: ['fan', 'reach', 'solo', 'crown'],
  },
  passi: {
    surf: 'passi',
    shapes: ['passi'],
    young: 'passi',
    poses: ['arch', 'open', 'curl', 'hang'],
    size: 0.13,
    gap: 0.5,
    stalk: 0.45,
    col: [0.036, 0.07, 0.024],
    fresh: [0.064, 0.108, 0.028],
    tr: 0.75,
    stem: [0.055, 0.07, 0.028],
    wood: [0.08, 0.066, 0.048],
    r: 0.005,
    pitch: -35,
    lift: 30,
    spread: 65,
    jit: 25,
    clusters: ['fan', 'reach', 'solo'],
  },
  arrow: {
    surf: 'twiner',
    shapes: ['arrow'],
    young: 'arrow',
    poses: ['arch', 'hang', 'dome', 'open'],
    size: 0.1,
    gap: 0.42,
    stalk: 0.45,
    pair: 1,
    col: [0.042, 0.076, 0.022],
    fresh: [0.072, 0.115, 0.028],
    tr: 0.78,
    stem: [0.06, 0.07, 0.03],
    wood: [0.08, 0.066, 0.048],
    r: 0.004,
    pitch: -40,
    lift: 25,
    spread: 70,
    jit: 22,
    clusters: ['fan', 'reach'],
  },
  pumila: {
    surf: 'pumila',
    shapes: ['pumila'],
    young: 'pumila',
    poses: ['flat', 'dome', 'open'],
    size: 0.055,
    gap: 0.5,
    stalk: 0.12,
    col: [0.036, 0.07, 0.02],
    fresh: [0.075, 0.12, 0.026],
    tr: 0.6,
    stem: [0.08, 0.05, 0.03],
    wood: [0.07, 0.055, 0.04],
    r: 0.003,
    pitch: 0,
    lift: 10,
    spread: 60,
    jit: 15,
    flat: 1,
  },
  lance: {
    surf: 'lance',
    shapes: ['lance'],
    young: 'lance',
    poses: ['arch', 'curl', 'open'],
    size: 0.09,
    gap: 0.4,
    stalk: 0.05,
    mode: 0,
    col: [0.04, 0.075, 0.026],
    fresh: [0.07, 0.115, 0.03],
    tr: 0.75,
    stem: [0.07, 0.06, 0.04],
    wood: [0.07, 0.06, 0.04],
    r: 0.0035,
    pitch: -30,
    lift: 20,
    spread: 60,
    jit: 20,
  },
};

const FIRST = ['long', 'hook', 'full', 'whip', 'cross', 'tuft'];
export const OPEN = {
  push: (p) => p,
  near: () => null,
  free: () => 9,
  lod: () => 1,
  light: () => [0.3, 0.9, 0.3],
  eye: () => null,
};

const jit = (r, a) => (r() * 2 - 1) * a;
const rv = (r, a) => [jit(r, a), jit(r, a), jit(r, a)];
const horiz = (v, alt = [1, 0, 0]) => {
  const h = [v[0], 0, v[2]],
    l = len(h);
  return l < 1e-3 ? alt : scale(h, 1 / l);
};
const dirP = (h, pitch) => [h[0] * Math.cos(pitch), Math.sin(pitch), h[2] * Math.cos(pitch)];
const tilt = (d, u, a) => {
  const [X, F, Z] = frameOf(d, u);
  return add(scale(F, Math.cos(a)), scale(Z, Math.sin(a)));
};

export class Plant {
  constructor(kind, { seed = 1, env = OPEN, ...o } = {}) {
    this.H = { ...HABIT[kind], ...(o.habit || {}) };
    if (o.ages && this.H.more) this.H.poses = [...this.H.poses, ...this.H.more];
    this.kind = kind;
    this.r = makeRng(seed * 7919 + 13);
    this.env = env;
    this.o = o;
    this.O = new Organs();
    this.id = o.id ?? Math.floor(this.r() * 32);
    this.k = o.scale ?? 1;
    this.tone = o.tone ?? 1;
    this.n = 0;
  }
  phase() {
    return Math.round(this.r() * 4000) / 4096 + 0.0001;
  }
  get size() {
    return (this.o.size ?? this.H.size) * this.k;
  }
  blade(
    a,
    h,
    {
      lift,
      pitch,
      s,
      stalk,
      pose,
      roll = 0,
      age = 0.4,
      sway = 0,
      ph = 0,
      ao = 0.9,
      id,
      up,
      shape,
      tone = 1,
      tr = 1,
      dmg = 0,
      nrm,
      nk,
      hero,
      keep: up0,
    } = {},
  ) {
    const H = this.H,
      r = this.r,
      E = this.env;
    shape ||= age < 0.25 ? H.young : r.pick(H.shapes);
    pose ||= r.pick(H.poses);
    let lod = E.lod(a, s);
    if (hero) lod = Math.max(0, lod - 1);
    if (this.o.lod != null) lod = this.o.lod;
    const T = template(shape, pose, lod, 0);
    let d, p, u;
    const bend = curve((POSES[pose] || POSES.arch).bend, 0.5) * 0.75,
      jitU = rv(r, 0.22);
    const eye = this.o.eye ? norm(sub(this.o.eye, a)) : this.o.face;
    for (let tries = 0; tries < 4; tries++) {
      const k = 1 - tries * 0.2;
      p = madd(a, dirP(h, lift), stalk * k);
      d = dirP(h, pitch);
      u = up || norm(add(add(UP, scale(h, 0.6)), jitU));
      if (eye && !up0) {
        const tk = (this.o.turn ?? H.turn ?? 0.4) * (0.6 + 0.8 * r()),
          want = norm(add(add(eye, [0, this.o.sky ?? 0.6, 0]), add(scale(h, 0.5), scale(jitU, 1.8))));
        let Z = frameOf(d, u, roll)[2];
        const Z2 = norm(
          mix3(
            Z,
            this.o.sun && E.sun
              ? norm(
                  mix3(
                    want,
                    this.o.sun < 0 && dot(E.sun, eye) < 0 ? norm([-E.sun[0], 0.3, -E.sun[2]]) : E.sun,
                    Math.abs(this.o.sun),
                  ),
                )
              : want,
            tk,
          ),
        );
        let d2 = perp(d, Z2);
        d2 = len(d2) < 0.05 ? perp(DOWN, Z2) : norm(d2);
        d = norm(mix3(d2, perp(DOWN, Z2), 0.25 * tk));
        u = Z2;
      }
      d = tilt(d, u, -bend);
      const [X, F, Z] = frameOf(d, u, roll),
        W = (q) => add(p, add(add(scale(X, q[0] * s), scale(F, q[1] * s)), scale(Z, q[2] * s)));
      const tip = W(T.tip),
        mid = W(T.midp),
        e1 = W(T.edge),
        e2 = W([-T.edge[0], T.edge[1], T.edge[2]]);
      if (E.free(mid) < 0 || E.free(tip) < -s * 0.3) {
        if (tries === 3 || (!hero && tries > 1)) return null;
        s *= 0.8;
        continue;
      }
      if (!E.hits || !(E.hits(a, p) || E.hits(p, tip) || E.hits(p, mid) || E.hits(mid, e1) || E.hits(mid, e2))) break;
      if (tries === 3) return null;
      const q = E.near(mid, s);
      if (q) {
        const out = horiz(q.n, h);
        h = norm(mix3(h, out, 0.6));
      }
      pitch *= 0.7;
      lift += 0.15;
    }
    const young = 1 - ss(0.1, 0.45, age),
      v = (0.9 + 0.2 * r()) * tone * this.tone;
    const col = scale(mix3(H.col, H.fresh, young * 0.8), v);
    return this.O.leaf({
      p,
      d,
      u,
      roll,
      s,
      shape,
      pose,
      lod,
      flip: r() < 0.5 ? 1 : 0,
      wide: 0.92 + 0.16 * r(),
      col,
      age,
      dmg,
      mode: H.mode ?? 1,
      tr: clamp((H.tr * tr + young * 0.12 + jit(r, 0.05)) * (this.o.tr ?? 1), 0.3, 1.1),
      ao,
      rnd: r(),
      id: id ?? this.id,
      tag: tagOfTile(tileFor(shape, this.n), (this.n++ >> 2) & 3),
      sway,
      ph,
      flut: H.flat ? 0.05 : 0.12 + 0.1 * r(),
      from: stalk > 0.004 ? a : null,
      nrm,
      nk,
      hero,
    });
  }
  stem(pts, r0, r1, o = {}) {
    const H = this.H,
      mid = pts[pts.length >> 1],
      lod = this.o.lod ?? this.env.lod(mid, 0.3);
    const woody = o.woody ?? ss(0.006, 0.016, r0);
    const seg = o.seg || (r0 > 0.012 ? (lod < 2 ? 7 : 5) : r0 > 0.005 ? (lod < 2 ? 5 : 4) : lod < 1 ? 4 : 3);
    const step = o.step || clamp(r0 * 6, 0.03, 0.1) * (lod > 1 ? 1.6 : 1);
    const P = o.raw ? pts : even(pts, step);
    return this.O.stem({
      pts: P,
      r: o.rs || [r0, r1],
      col: scale(mix3(H.stem, H.wood, woody), this.tone),
      col1: scale(mix3(H.stem, H.wood, woody * 0.4), this.tone),
      seg,
      sway: o.sway ?? 0,
      ph: o.ph || 0,
      ao: o.ao ?? 0.8,
      id: this.id,
      kind: woody > 0.5 ? 2 : 0,
      nodes: o.nodes,
      flute: r0 > 0.012 ? 0.12 : 0,
      twist: r0 > 0.012 ? 0.25 : 0,
    });
  }
  cluster(
    a,
    out,
    name,
    {
      s = this.size,
      along = UP,
      mirror = 1,
      turn = 0,
      sway = 0,
      ph = 0,
      ao = 0.9,
      age = 0.4,
      track: tr,
      at = 0,
      hero,
      tone = 1,
    } = {},
  ) {
    const C = CLUSTERS[name] || CLUSTERS.fan,
      r = this.r,
      h0 = rotateAxis(horiz(out), UP, turn * DEG),
      id = (this.id + (this.n >> 3)) & 31;
    const ctone = tone * (0.93 + 0.14 * r());
    for (const [al, yaw, lift, pitch, sz, st, pose, roll] of C) {
      const node = tr ? tr.at(at + al * s * 0.6).p : madd(a, along, al * s * 0.6);
      const h = rotateAxis(h0, UP, (yaw * mirror + jit(r, 8)) * DEG),
        size = s * sz * (0.92 + 0.16 * r());
      this.blade(node, h, {
        lift: (lift + jit(r, 6)) * DEG,
        pitch: (pitch + jit(r, 7)) * DEG,
        s: size,
        stalk: st * size * (this.H.stalk / 0.8),
        pose,
        roll: (roll * mirror + jit(r, 8)) * DEG,
        age: clamp(age - al * 0.08 + (pose === 'young' ? -0.25 : pose === 'old' ? 0.2 : 0)),
        sway,
        ph,
        ao: ao * (0.94 + 0.08 * clamp(st)),
        id,
        tone: ctone,
        hero,
        nrm: norm(add(h0, [0, 0.6, 0])),
        nk: 0.25,
      });
    }
  }
  dress(path, o = {}) {
    const H = this.H,
      r = this.r,
      tr = track(path.pts),
      L = tr.L;
    if (L < 0.02) return;
    const s0 = o.s ?? this.size,
      gap = (o.gap ?? H.gap) * s0,
      dens = o.dens ?? (() => 1),
      sizeAt = o.sizeAt ?? (() => 1);
    let side = r() < 0.5 ? 1 : -1,
      spin = r() * TAU,
      id = (this.id + Math.floor(r() * 8)) & 31,
      grp = 1;
    for (
      let s = (o.t0 ?? 0) * L + gap * r() * 0.5;
      s <= (o.t1 ?? 1) * L;
      s += gap * (0.75 + 0.5 * r()) * mix(1, 0.7, (s / L) * (o.free ? 1 : 0))
    ) {
      const t = s / L,
        D = dens(t);
      if (r() > D) continue;
      if (r() < 0.12) {
        id = (id + 1) & 31;
        grp = 0.92 + 0.16 * r();
      }
      const { p, T, i } = tr.at(s),
        size = s0 * sizeAt(t) * (0.8 + 0.4 * r()) * mix(0.75, 1, clamp(D));
      const N = path.nrm ? path.nrm[i] : null,
        sway = o.sway ? o.sway(t) : 0,
        age = o.age ? o.age(t) : mix(0.5, 0.15, t);
      const count = H.pair ? 2 : 1;
      side = -side;
      for (let c = 0; c < count; c++) {
        const sd = c ? -side : side;
        if (H.flat && N) {
          this.flatLeaf(p, T, N, sd, size, { age, id, tone: grp, ao: o.ao ?? 0.88, stand: o.stand });
          continue;
        }
        let h, lift, pitch;
        if (N && !o.free) {
          const out = horiz(N, o.face || [1, 0, 0]);
          let lat = cross(N, T);
          lat = len(lat) < 1e-3 ? anyPerp(T) : norm(lat);
          let dir = add(add(scale(N, 0.8), scale(lat, sd * Math.tan(H.spread * DEG) * 0.5)), rv(r, 0.3));
          if (o.face) dir = madd(dir, o.face, o.faceK ?? 0.5);
          h = horiz(dir, out);
          lift = (H.lift + jit(r, 15) + (N[1] > 0.5 ? 20 : 0)) * DEG;
          pitch = ((o.pitch ?? H.pitch) + jit(r, H.jit)) * DEG;
        } else {
          spin += 2.4 + jit(r, 0.6);
          let dir = [Math.cos(spin), 0, Math.sin(spin)];
          if (o.face) {
            const f = horiz(o.face),
              lat = cross(UP, f);
            dir = norm(add(add(scale(lat, sd * 0.9), scale(f, 0.35 + jit(r, 0.5))), rv(r, 0.35)));
          }
          h = horiz(dir);
          lift = (H.lift * 0.6 + jit(r, 20)) * DEG;
          pitch = ((o.pitch ?? H.pitch) - 8 + jit(r, H.jit)) * DEG;
        }
        const up = norm(add(add([0, 1, 0], scale(h, 0.6)), o.face ? scale(o.face, o.turn ?? 0.8) : [0, 0, 0]));
        this.blade(p, h, {
          lift,
          pitch,
          s: size,
          stalk: (o.stalk ?? H.stalk) * size * (0.7 + 0.6 * r()),
          roll: jit(r, 0.4),
          age: clamp(age + jit(r, 0.08)),
          sway,
          ph: o.ph || 0,
          ao: (o.ao ?? 0.9) + jit(r, 0.04),
          id,
          tone: grp,
          up: add(up, rv(r, 0.3)),
          tr: o.tr ?? 1,
          nrm: o.face ? norm(add(o.face, [0, 0.7, 0])) : null,
          nk: o.nk ?? 0.2,
        });
      }
    }
  }
  flatLeaf(p, T, N, sd, s, { age, id, tone, ao, stand = 0.25 }) {
    const H = this.H,
      r = this.r,
      lat = norm(cross(N, T));
    const d = norm(add(add(scale(T, 0.55), scale(lat, sd * 0.85)), add(scale(N, stand * (0.5 + r())), [0, -0.25, 0])));
    const lod = this.o.lod ?? this.env.lod(p, s),
      q = madd(p, N, 0.004 + s * 0.08);
    if (this.env.free(madd(q, d, s * 0.6)) < 0) return;
    const young = 1 - ss(0.1, 0.4, age);
    this.O.leaf({
      p: q,
      d,
      u: norm(add(add(N, [0, 0.35, 0]), rv(r, 0.3))),
      roll: jit(r, 0.25),
      s,
      shape: 'pumila',
      pose: r.pick(H.poses),
      lod: Math.max(lod, 1),
      flip: sd > 0 ? 1 : 0,
      wide: 0.9 + 0.2 * r(),
      col: scale(mix3(H.col, H.fresh, young * 0.8), (0.88 + 0.24 * r()) * tone * this.tone),
      age,
      tr: H.tr * (this.o.tr ?? 1),
      ao,
      rnd: r(),
      id,
      tag: tagOfTile(tileFor('pumila', this.n), (this.n++ >> 2) & 3),
      sway: 0,
      ph: 0,
      flut: 0.04,
      nrm: N,
      nk: 0.3,
    });
  }
  strand(a, d, L, o = {}) {
    const r = this.r,
      H = this.H,
      names = this.o.ages ? Object.keys(STRANDS) : FIRST,
      S = STRANDS[o.kind] || STRANDS[r.pick(names)],
      sg = o.mirror ?? (r() < 0.5 ? 1 : -1);
    const rad = o.r ?? H.r * 0.7,
      ph = o.ph ?? this.phase(),
      amp = o.amp ?? 1,
      wob = r() * 10;
    const P =
      o.pts ||
      shoot(a, d, L, {
        lb: o.lb ?? bendLength(rad) * (o.stiff ?? 1),
        env: this.env,
        r: o.clear ?? 0.03,
        curl: (o.curl ?? S.curl) * 0.8,
        side: o.side,
        drift: (t) => (curve(S.sway, t) * sg * amp + 0.012 * Math.sin(t * 9 + wob)) * L,
        drift2: (t) => 0.015 * Math.sin(t * 5 + wob * 2) * L * t,
        rest: o.rest,
      });
    if (P.length < 3) return P;
    const real = plen(P),
      top = o.sway ?? clamp(0.25 + real * 0.3, 0.25, 0.8),
      base = o.base ?? 0,
      sway = (t) => base + (top - base * 0.5) * Math.pow(t, 1.2) * (o.base ? 0.6 : 1);
    const st = this.stem(P, rad, rad * 0.45, { ph, woody: o.woody ?? 0.2 });
    st.sway = st.pts.map((_, i) => sway(i / (st.pts.length - 1)));
    const s = o.s ?? this.size,
      gapd = (t) => (S.gaps.some((g) => t > g[0] && t < g[1]) ? 0.15 : 1),
      loose = o.loose ?? 0;
    this.dress(
      { pts: P },
      {
        free: 1,
        s,
        gap: (o.gap ?? H.gap) * (1 + loose * 0.4),
        stalk: o.stalk,
        face: o.face,
        ph,
        sway,
        sizeAt: (t) => curve(S.size, t) * (o.sizeAt ? o.sizeAt(t) : 1),
        dens: (t) => gapd(t) * (o.dens ?? 1) * (1 - loose * 0.5 * t),
        age: (t) => mix(o.age ?? 0.45, 0.12, t),
        ao: o.ao ?? 0.92,
        tr: o.tr ?? 1.05,
        t0: o.t0 ?? 0.02,
        pitch: o.pitch,
      },
    );
    if (!o.sub) {
      const tr = track(P);
      for (const [t, sd, k] of o.forks ?? S.forks) {
        if (loose && r() < loose * 0.7) continue;
        const q = tr.at(t * tr.L),
          lat = o.face ? cross(UP, horiz(o.face)) : anyPerp(q.T);
        const dd = norm(add(add(scale(horiz(lat), sd * sg), [0, -0.3, 0]), o.face ? scale(o.face, 0.3) : [0, 0, 0]));
        this.strand(q.p, dd, real * k * (0.8 + 0.4 * r()), {
          ...o,
          pts: null,
          kind: null,
          sub: 1,
          ph,
          base: sway(t),
          sway: top,
          s: s * 0.85,
          r: rad * 0.7,
          age: 0.35,
        });
      }
    }
    return P;
  }
  shoots(path, o = {}) {
    const r = this.r,
      tr = track(path.pts),
      n = o.n ?? Math.round(tr.L * 3);
    for (let k = 0; k < n; k++) {
      const t = o.ts ? o.ts[k] : mix(o.t0 ?? 0.1, o.t1 ?? 0.95, (k + r()) / n);
      if (o.dens && r() > o.dens(t)) continue;
      const { p, T, i } = tr.at(t * tr.L),
        N = path.nrm?.[i] || o.face || UP;
      const d = norm(
        add(
          add(scale(N, 1), scale(T, 0.5 * jit(r, 1.5))),
          add([0, o.rise ?? 0.4, 0], add(rv(r, 0.5), o.face ? scale(o.face, 0.4) : [0, 0, 0])),
        ),
      );
      const L = (o.len ?? 0.35) * (0.6 + 0.8 * r()),
        rad = this.H.r * 0.6,
        ph = this.phase();
      const P = shoot(p, d, L, { lb: bendLength(rad) * (o.stiff ?? 1.6), env: this.env, r: 0.03, curl: 0.4 });
      if (P.length < 3) continue;
      const sway = (u) => 0.05 + 0.2 * u;
      this.stem(P, rad, rad * 0.5, { ph, sway: [0.05, 0.25], woody: 0.3 });
      this.dress(
        { pts: P },
        {
          free: 1,
          s: (o.s ?? this.size) * 0.9,
          face: o.face || horiz(N),
          ph,
          sway,
          sizeAt: (u) => mix(1.05, 0.6, u),
          age: (u) => mix(0.4, 0.15, u),
          t0: 0.15,
          gap: o.gap,
        },
      );
    }
  }
  mass(a, out, o = {}) {
    const r = this.r,
      H = this.H,
      f = horiz(out),
      lat = cross(UP, f),
      [ex, ey, ez] = o.ext || [0.35, 0.35, 0.25];
    const s = o.s ?? this.size,
      n = o.n ?? Math.round(4 + (ex + ey) * 10),
      ph = o.ph ?? this.phase(),
      id = (this.id + Math.floor(r() * 16)) & 31;
    const c = add(madd(a, f, ez * 0.6), [0, o.lift || 0, 0]),
      tone = 0.94 + 0.12 * r(),
      droop = o.droop ?? 0.4;
    for (let k = 0; k < n; k++) {
      const az = k * 2.4 + r(),
        el = mix(-1, 0.9, (k + r()) / n),
        ring = Math.sqrt(1 - el * el),
        shell = 0.65 + 0.4 * r();
      const q = add(
        c,
        add(
          add(scale(lat, Math.cos(az) * ring * ex * shell), scale(f, (Math.sin(az) * 0.7 + 0.3) * ring * ez * shell)),
          [0, el * ey * shell - droop * ey * Math.max(0, -el), 0],
        ),
      );
      const mid = madd(mix3(a, q, 0.5), UP, 0.06 + 0.1 * dist(a, q));
      let P = catmull([a, mid, q], 0.05);
      if (this.env.push) P = P.map((p, i) => (i ? this.env.push(p, 0.02) : p));
      if (this.env.free(q) < 0) continue;
      const rad = Math.min(H.r, 0.008) * 0.6,
        sway = (u) => (o.base || 0) + 0.15 * u;
      this.stem(P, rad, rad * 0.5, { ph, sway: [sway(0), sway(1)], woody: 0.3, seg: 3 });
      const outD = norm(sub(q, madd(c, f, -ez)));
      this.dress(
        { pts: P },
        {
          free: 1,
          s,
          gap: o.gap ?? H.gap * 0.9,
          face: norm(mix3(horiz(outD, f), f, 0.5)),
          ph,
          sway,
          t0: o.t0 ?? 0.35,
          sizeAt: (u) => mix(0.85, 1.05, u),
          age: (u) => mix(0.5, 0.2, u),
          ao: 0.86 + 0.08 * shell,
          pitch: o.pitch,
          tr: o.tr,
        },
      );
    }
  }
  roots(path, o = {}) {
    const r = this.r,
      tr = track(path.pts);
    for (let k = 0; k < (o.n ?? 4); k++) {
      const t = mix(o.t0 ?? 0.3, o.t1 ?? 0.9, r()),
        { p, i } = tr.at(t * tr.L),
        N = path.nrm?.[i] || [0, 0, 0];
      const ground = o.ground != null && k % 3 !== 2,
        L = ground ? p[1] - o.ground + 0.1 : (o.len ?? 1) * (0.4 + 0.8 * r()),
        w = r() * 9;
      const P = shoot(p, norm(add(scale(N, 1), [0, -0.5, 0])), L, {
        lb: 0.03,
        env: ground && this.env.free ? { push: this.env.push } : this.env,
        r: 0.012,
        drift: (u) => 0.015 * Math.sin(u * 7 + w) * L,
      });
      if (P.length > 2)
        this.O.stem({
          pts: even(P, 0.1),
          r: [o.r ?? 0.004, ground ? (o.r ?? 0.004) : 0.002],
          col: [0.07, 0.05, 0.032],
          col1: [0.09, 0.07, 0.045],
          seg: 3,
          sway: ground ? 0 : [0, 0.15],
          ph: this.phase(),
          ao: 0.8,
          id: this.id,
          kind: 3,
        });
    }
  }
  trunk(path, o = {}) {
    const r0 = o.r0 ?? this.H.r * 1.5,
      r1 = o.r1 ?? r0 * 0.4,
      n = o.braid ?? 1;
    const st = this.stem(path.pts, r0, r1, { woody: o.woody ?? 0.8, sway: o.sway ?? 0, ph: o.ph || 0, nodes: o.nodes });
    for (let k = 1; k < n; k++) {
      const cut = Math.floor(path.pts.length * (0.55 + 0.4 * this.r()));
      if (cut < 4) continue;
      const P = braid(even(path.pts.slice(0, cut), 0.05), (u) => r0 * (1.3 - 0.6 * u), o.pitch ?? 0.7, k * 2.4);
      this.stem(this.env.push ? P.map((p) => this.env.push(p, r0 * 0.6)) : P, r0 * 0.7, r0 * 0.3, {
        woody: 0.9,
        step: 0.06,
      });
    }
    return st;
  }
}

export function sleeve(pl, at, H, o = {}) {
  const r = pl.r,
    n = o.stems ?? 4,
    s = o.s ?? pl.size,
    steps = Math.max(8, Math.ceil(H / 0.05)),
    paths = [];
  const turn = o.turn || ((t) => t * 5),
    width = o.width || ((t) => 0.5 + 0.6 * t),
    mass = o.mass || (() => 1),
    grow = o.grow || (() => 1);
  for (let k = 0; k < n; k++) {
    const lane = n === 1 ? 0 : (k / (n - 1)) * 2 - 1,
      main = k === n >> 1;
    const t0 = main ? 0 : (o.from ?? 0.15) + r() * 0.25,
      t1 = main ? 1 : (o.to ?? 0.8) + r() * (1 - (o.to ?? 0.8));
    const w = r() * 9,
      pts = [],
      nrm = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (t < t0 - 1e-6 || t > t1) continue;
      const open = main ? 1 : ss(t0, t0 + 0.12, t) * (1 - 0.6 * ss(t1 - 0.1, t1, t));
      const q = at(t, turn(t) + lane * width(t) * open + 0.12 * Math.sin(t * H * 4 + w));
      pts.push(q.p);
      nrm.push(q.n);
    }
    if (pts.length < 3) continue;
    const path = { pts: smoothPath(pts, 2), nrm };
    paths.push(path);
    const r0 = (o.r ?? pl.H.r * 2) * (main ? 1 : 0.55);
    if (main) pl.trunk(path, { r0, r1: r0 * 0.45, braid: o.braid ?? 2 });
    else pl.stem(path.pts, r0, r0 * 0.5, { woody: 0.6 });
    const T = (u) => mix(t0, t1, u);
    pl.dress(path, {
      s: s * (main ? 1 : 0.92),
      gap: o.gap ?? pl.H.gap,
      stalk: o.stalk,
      face: o.face,
      faceK: o.faceK ?? 0.2,
      pitch: o.pitch,
      dens: (u) => mass(T(u)) * (main ? 1 : 1 - 0.4 * Math.abs(lane) * 0.5),
      sizeAt: (u) => grow(T(u)) * (main ? 1 : mix(1, 0.7, ss(0.85, 1, u))),
      age: (u) => mix(0.55, 0.2, T(u)),
    });
    if (main) paths.main = path;
  }
  return paths;
}

export function cascade(pl, at, span, o = {}) {
  const r = pl.r,
    s = o.s ?? pl.size,
    lobes = o.lobes || [
      [0.35, 0.3, 1.5],
      [0.8, 0.15, 0.8],
    ],
    kinds =
      o.kinds ||
      (pl.o.ages
        ? ['long', 'full', 'cross', 'hook', 'trail', 'rope', 'whip']
        : ['long', 'full', 'cross', 'hook', 'long', 'whip']);
  const prof = (u) => {
    let m = o.base ?? 0.15;
    for (const [c, w, L] of lobes) {
      const x = (u - c) / w;
      m = Math.max(m, L * Math.exp(-x * x * 1.2) * (x > 0 ? 1 : 0.92));
    }
    return m;
  };
  const n = o.n ?? Math.round(span / (o.pitch ?? s * 0.9));
  for (let i = 0; i < n; i++) {
    const u = clamp((i + 0.2 + 0.6 * r()) / n),
      L0 = prof(u);
    if (L0 < 0.2) continue;
    const L = L0 * (i % 3 === 0 ? 1 : 0.55 + 0.4 * r()),
      q = at(u),
      f = o.face || horiz(q.n);
    const d = norm(
      add(add(scale(horiz(q.n, f), 0.8), scale(f, 0.3)), [(r() - 0.5) * 0.5, o.rise ?? 0.1, (r() - 0.5) * 0.5]),
    );
    const kind = L < 0.6 ? 'tuft' : r.pick(kinds);
    pl.strand(q.p, d, L, {
      kind,
      s: s * (0.9 + 0.2 * r()),
      face: f,
      gap: o.gap,
      loose: o.loose ?? 0.35,
      r: o.r ?? Math.min(0.005, pl.H.r * 0.7),
      stalk: o.stalk,
      tr: o.tr,
      pitch: o.pitch,
      clear: o.clear,
      stiff: o.stiff,
    });
  }
  return prof;
}
