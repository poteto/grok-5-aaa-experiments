import { makePatch, HERO, CAST } from '../core.js';
import { LEAVES, STRIPS, rng, clamp, mix, smooth } from './pa-atlas.js';
import { Mesh, add, sub, mul, mad, dot, cross, norm, len, rot, ortho, perp, vmix, UP } from './pa-mesh.js';
import { addLeaf, leafSpine } from './pa-leaf.js';
import { addHead, HUB } from './pa-flower.js';
import { PHYS, G, EI, segEI, stemMass, hinge, deflect, mode, beam, rayleigh } from './pa-mech.js';

const TAU = Math.PI * 2,
  DEG = Math.PI / 180;
const TRI_BUDGET = 116000,
  BONE_BUDGET = 236;

function path(ctrl, per = 10) {
  const P = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const a = ctrl[Math.max(0, i - 1)],
      b = ctrl[i],
      c = ctrl[i + 1],
      d = ctrl[Math.min(ctrl.length - 1, i + 2)];
    for (let s = 0; s < per; s++) {
      const t = s / per,
        t2 = t * t,
        t3 = t2 * t;
      P.push(
        [0, 1, 2].map(
          (q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 +
              (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3),
        ),
      );
    }
  }
  P.push(ctrl[ctrl.length - 1]);
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + len(sub(P[i], P[i - 1])));
  const L = S[S.length - 1];
  const at = (s) => {
    s = clamp(s, 0, L);
    let i = 1;
    while (i < S.length - 1 && S[i] < s) i++;
    return vmix(P[i - 1], P[i], (s - S[i - 1]) / (S[i] - S[i - 1] || 1));
  };
  return { L, at, dir: (s) => norm(sub(at(s + 0.005), at(s - 0.005))) };
}

function meander(P0, nodes, R, amt) {
  const L = P0.L,
    A = Math.min(0.012, L * 0.035) * amt,
    f1 = R.r(9, 16),
    f2 = R.r(11, 19),
    p1 = R.r(0, 6.28),
    p2 = R.r(0, 6.28);
  const d0 = norm(sub(P0.at(L), P0.at(0))),
    x = perp(d0),
    y = cross(d0, x);
  const ks = [0, ...[...nodes].filter((s) => s > 0.01 && s < L - 0.01).sort((a, b) => a - b), L];
  const ko = ks.map((s, i) => (i === 0 || i === ks.length - 1 ? [0, 0] : [R.s(0.0035) * amt, R.s(0.0035) * amt]));
  const at = (s) => {
    s = clamp(s, 0, L);
    let i = 1;
    while (i < ks.length - 1 && ks[i] < s) i++;
    const f = (s - ks[i - 1]) / (ks[i] - ks[i - 1] || 1),
      e = smooth(0, 0.08, s) * smooth(0, 0.06, L - s),
      ek = smooth(0, 0.03, s) * smooth(0, 0.02, L - s);
    const ox = A * e * Math.sin(s * f1 + p1) + ek * mix(ko[i - 1][0], ko[i][0], f),
      oy = A * e * Math.sin(s * f2 + p2) + ek * mix(ko[i - 1][1], ko[i][1], f);
    return mad(mad(P0.at(s), x, ox), y, oy);
  };
  return { L, at, dir: (s) => norm(sub(at(s + 0.005), at(s - 0.005))) };
}

const CANE = {
  free: 0.28,
  r0: 0.00285,
  taper: 0.58,
  rBase: 0.0054,
  rFork: 0.0042,
  Ebase: PHYS.Ewood,
  drop: 0.005,
  prof: [
    [0, 50],
    [0.3, 66],
    [0.6, 70],
    [0.8, 55],
    [1, 24],
  ],
};

function canePath(top, n, out, height, C, R) {
  const N = 30,
    ds = C.free / N,
    rel = [[0, 0, 0]];
  const raw = (u) => {
    const P = C.prof;
    let i = 1;
    while (i < P.length - 1 && P[i][0] < u) i++;
    return mix(P[i - 1][1], P[i][1], clamp((u - P[i - 1][0]) / (P[i][0] - P[i - 1][0])));
  };
  const ang = (u) => ((raw(u - 0.08) + 2 * raw(u) + raw(u + 0.08)) / 4) * DEG;
  const side = cross(out, UP),
    wob = R.s(0.08);
  const dirAt = (a) => mad(mul(UP, Math.cos(a)), out, Math.sin(a));
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N;
    let d = norm(vmix(dirAt(ang(u)), n, smooth(0.7, 1, u) * 0.6));
    d = norm(mad(d, side, wob * Math.sin(u * 4)));
    rel.push(mad(rel[i], d, ds));
  }
  const off = sub(top, rel[N]),
    upper = rel.map((p) => add(p, off)),
    foot = upper[0];
  const low = [foot],
    K = 8,
    bend = Math.min(0.16, (foot[1] + height) * 0.5),
    a0 = ang(0);
  for (let i = 0; i < K; i++) low.unshift(mad(low[0], dirAt(mix(a0, 4 * DEG, smooth(0, 1, (i + 0.5) / K))), -bend / K));
  const b = low[0],
    base = mad([b[0], -height, b[2]], out, -0.01);
  const ctrl = [base, vmix(base, b, 0.5)];
  for (let i = 0; i < K; i += 2) ctrl.push(low[i]);
  for (let i = 0; i <= N; i += 3) ctrl.push(upper[i]);
  return { ctrl, foot };
}

export function grow(seed = 1, opts = {}) {
  const height = opts.height ?? HERO.height,
    eye = opts.eye ?? HERO.eye,
    sun = norm(opts.sun ?? HERO.sun);
  const detail = clamp(typeof opts.detail === 'number' ? opts.detail : 1, 0.3, 1);
  const R = rng((Number(seed) || 0) * 131 + 17);
  const M = new Mesh();
  const compact = !!opts.compact;
  const toCam = Math.abs(eye[0]) < 0.12 * eye[2] ? [0, 0, 1] : norm([eye[0], 0, eye[2]]),
    camR = cross(UP, toCam);
  const W = (x, y, z) => [camR[0] * x + toCam[0] * z, y, camR[2] * x + toCam[2] * z];
  const loc = (p) => [dot(p, camR), p[1], dot(p, toCam)];
  const view = norm(mad(eye, camR, -dot(eye, camR))),
    vUp = cross(view, camR);
  const dist = len(eye);
  const scr = (p) => {
    const s = dist / Math.max(0.3, dist - dot(p, view));
    return [dot(p, camR) * s, dot(p, vUp) * s];
  };
  const tilt = (deg, yaw) => {
    const h = rot(toCam, UP, yaw * DEG);
    return norm(mad(mul(UP, Math.cos(deg * DEG)), h, Math.sin(deg * DEG)));
  };
  const C0 = CANE;
  const heroes = [
    {
      id: 'main',
      pos: [0, 0, 0],
      n: tilt(16, 10),
      fwd: W(1, 0, 0.3),
      R: 0.039,
      count: 22,
      arms: 6,
      stage: 0.76,
      span: 0.6,
      out: norm(W(0.58, 0, 0.81)),
      cane: C0,
      extra: [
        ['bud', 4],
        ['spent', 2],
        ['gone', 3],
      ],
      irr: 1.1,
      flat: 0.35,
      bias: 0.12,
      biasDir: W(-1, 0, 0.3),
      gap: 0.82,
      notch: 0.22,
      clump: 0.5,
      budK: 0.2,
      oldK: 0.6,
      splay: 0.8,
      hab: { ws: 1.06, cup: 0.8, curl: -0.15 },
      set: [
        [0.07, 25, 0.062, -0.3, 0.7],
        [0.13, -120, 0.08, 0.25, 0.75],
        [0.2, 120, 0.09, -0.3, 0.85],
        [0.26, 200, 0.095, 0.2, 0.9],
      ],
    },
    {
      id: 'second',
      pos: W(0.152, -0.026, -0.04),
      n: tilt(18, -16),
      fwd: W(-0.9, 0, 0.45),
      R: 0.035,
      count: 20,
      arms: 5,
      stage: 0.45,
      span: 0.6,
      out: norm(W(0.4, 0, 0.92)),
      cane: {
        ...C0,
        free: 0.27,
        drop: 0.005,
        prof: [
          [0, 45],
          [0.35, 64],
          [0.62, 70],
          [0.82, 54],
          [1, 24],
        ],
      },
      extra: [
        ['bud', 6],
        ['spent', 1],
      ],
      irr: 1.3,
      flat: 0.6,
      bias: 0.14,
      biasDir: W(1, 0, -0.2),
      gap: 0.84,
      notch: 0.26,
      clump: 0.5,
      budK: 0.7,
      oldK: 0,
      splay: 0.85,
      lobe: 0.97,
      hab: { ws: 1.0, cup: 1.4, curl: 0.12 },
      set: [
        [0.065, 40, 0.06, -0.25, 0.75],
        [0.125, -50, 0.08, 0.1, 0.8],
        [0.19, 110, 0.09, -0.3, 0.85],
        [0.25, 170, 0.095, 0.15, 0.9],
      ],
    },
  ];
  for (const h of heroes) h.hub = mad(h.pos, h.n, -HUB);
  const windows = [];
  const hides = (p, m, own) => {
    if (!windows.length) return false;
    const [x, y] = scr(p),
      d = dot(p, view);
    for (const w of windows)
      if (d > w[2] - (own ? -0.005 : 0.01) && Math.hypot(x - w[0], y - w[1]) < w[3] * (own ? 0.5 : 1) + m) return true;
    return false;
  };
  const blocked = (p, m = 0, own = null) => {
    for (const h of heroes) {
      const rel = sub(p, h.pos),
        q = loc(rel),
        dh = Math.hypot(q[0], q[2]),
        below = -dot(rel, h.n);
      if (h === own) {
        if (below < 0.05 + Math.max(0, dh - 0.03) * 0.2 || q[1] > -0.052) return true;
        continue;
      }
      if (dh < 0.05 + m && q[1] > -0.06 - m) return true;
      if (dh < 0.1 + m && q[1] > -0.065 - m + Math.max(0, dh - 0.05) * 0.3 && q[1] < 0.2) return true;
      const along = dot(rel, view);
      if (along > -0.02) {
        const lat = len(mad(rel, view, -along));
        if (lat < 0.075 + m + along * 0.05) return true;
      }
    }
    if (!own) {
      const a = loc(p);
      if (a[0] > -0.13 && a[0] < 0.28 && a[2] > -0.2 && a[1] > -0.05 - m) return true;
    }
    return hides(p, own ? 0 : m, own);
  };
  const shoots = [];
  function stem(
    ctrl,
    parent,
    { cuts, rAt, EAt = () => PHYS.E, lod = 1, nodes = [], wood = 0, wander = 0.6, Pa0 = null },
  ) {
    const Pa = meander(Pa0 || path(ctrl), nodes, R, wander),
      bones = [],
      segs = cuts.length - 1;
    let par = parent;
    for (let i = 0; i < segs; i++) {
      const a = cuts[i],
        b = cuts[i + 1],
        l = b - a,
        e = l * 0.002,
        r0 = rAt(a + e),
        r1 = rAt(b - e),
        E = EAt((a + b) / 2),
        ei = segEI(r0, r1, E);
      par = M.bone(par, Pa.at(a), Pa.at(b), 'stem', stemMass(r0, r1, l), 3, PHYS.damp, (r0 + r1) * l);
      const lo = i ? (cuts[i - 1] + a) / 2 : a,
        hi = i < segs - 1 ? (a + b) / 2 : b;
      let c = 0;
      for (let q = 0; q < 8; q++) {
        const s = lo + ((hi - lo) * (q + 0.5)) / 8;
        c += (hi - lo) / 8 / EI(rAt(s), EAt(s));
      }
      if (segs < 4) {
        let w = 0;
        for (let q = 0; q < 12; q++) {
          const s = a + (l * (q + 0.5)) / 12;
          w += ((l / 12) * (Pa.L - s) ** 2) / EI(rAt(s), EAt(s));
        }
        c = w / (Pa.L - a) ** 2;
      }
      Object.assign(M.bones[par], { r: [r0, r1], E, EI: ei, k: 1 / c });
      bones.push(par);
    }
    const seg = (s) => {
      let i = 0;
      while (i < segs - 1 && s >= cuts[i + 1]) i++;
      return i;
    };
    const boneAt = (s) => bones[seg(s)];
    const st = { Pa, bones, cuts, boneAt, rAt, EAt, nodes, lod, top: bones[segs - 1] };
    shoots.push(st);
    const step = [0.012, 0.025, 0.05][lod],
      ss = [0, Pa.L, ...cuts];
    for (let s = step; s < Pa.L - step * 0.4; s += lod === 0 && s < Pa.L - 0.42 ? 0.04 : step) ss.push(s);
    if (lod === 0)
      for (const s of cuts)
        if (s > 0 && Math.abs(rAt(s - 0.001) - rAt(s + 0.001)) > 0.0003) ss.push(s - 0.004, s + 0.004);
    if (lod < 2)
      for (const s of nodes) {
        ss.push(s);
        if (lod === 0 && s > Pa.L - 0.42) ss.push(Math.max(0, s - 0.005), Math.min(Pa.L, s + 0.005));
      }
    const list = [0];
    for (const s of ss.sort((a, b) => a - b)) if (s - list[list.length - 1] > 0.002 && Pa.L - s > 0.002) list.push(s);
    list.push(Pa.L);
    const swell = (s) => {
      if (lod) return 1;
      let m = 0;
      for (const q of nodes) m = Math.max(m, 1 - Math.abs(q - s) / 0.005);
      return 1 + 0.18 * m;
    };
    const rp = R.r(0, 6.28),
      tintS = lod === 0 ? 1.05 : R.r(0.7, 0.9),
      red = R.r(0, 0.15);
    const draw = (A, T, cap) => {
      if (A.length < 2) return;
      M.mat(2, 0.7, T === STRIPS.wood ? 0.2 : 0.5, 0.3);
      const vAt = (i) => {
        const q = (A[i] / (lod ? 0.12 : 0.06)) % 2;
        return q < 1 ? q : 2 - q;
      };
      M.tube(A.map(Pa.at), [8, 5, 4][lod], (f, i) => rAt(A[i]) * swell(A[i]), T, {
        vAt,
        cap,
        lobe: lod === 0 ? 0.05 : 0,
        lobes: 4,
        hook: (f, i) => {
          const s = A[i],
            j = seg(s),
            u = (s - cuts[j]) / (cuts[j + 1] - cuts[j]),
            pb = M.bones[bones[j]].parent;
          M.bind(bones[j], pb < 0 ? bones[j] : pb, pb < 0 ? 1 : 0.5 + 0.5 * smooth(0, 0.5, u));
          const m = 0.5 + 0.5 * Math.sin(s * 23 + rp),
            g = tintS * (0.8 + 0.15 * m);
          M.col(g + red * 0.3, g - red * m, g * 0.95 - red * 0.5 * m);
          M.ao = 0.9;
        },
      });
    };
    const k = wood ? list.findIndex((s) => s > wood) : -1;
    if (k > 0) {
      draw(list.slice(0, k + 1), STRIPS.wood, false);
      draw(list.slice(k), STRIPS.stem, true);
    } else draw(list, STRIPS.stem, true);
    return st;
  }
  const even = (L, n) => Array.from({ length: n + 1 }, (_, i) => (L * i) / n);
  const taper =
    (L, r0, r1, pw = 1) =>
    (s) =>
      r1 + (r0 - r1) * Math.pow(1 - clamp(s / L), pw);
  const nodesFrom = (L, first, gap, stop) => {
    const out = [];
    let i = 0;
    for (let d = first; d < L - stop; d += gap * R.r(0.7, 1.35) * mix(0.85, 1.2, clamp(i++ / 5))) out.push(L - d);
    return out;
  };
  const placed = new Map();
  const key = (p) =>
    ((Math.floor(p[0] / 0.05) + 50) * 100 + Math.floor(p[1] / 0.05) + 50) * 100 + Math.floor(p[2] / 0.05) + 50;
  const crowded = (p, d) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const c = placed.get(key([p[0] + i * 0.05, p[1] + j * 0.05, p[2] + k * 0.05]));
          if (c) for (const q of c) if (len(sub(q, p)) < d) return true;
        }
    return false;
  };
  const mark = (p) => {
    const k = key(p);
    if (!placed.has(k)) placed.set(k, []);
    placed.get(k).push(p);
  };
  let heroLeaves = 0,
    leafBones = 0;
  const gauss = () => (R() + R() + R() - 1.5) * 2;
  const lodAt = (p) => {
    const [x, y] = scr(p),
      z = dot(p, toCam);
    if (Math.abs(x) > 0.8 || y < -0.5) return 2;
    if (detail > 0.6 && (compact || (Math.abs(x - 0.05) < 0.36 && y > -0.3 && z > -0.25))) return 0;
    return Math.abs(x) < 0.75 && z > -0.5 && detail > 0.4 ? 1 : 2;
  };
  const habit = (o = {}) => ({
    tone: 0.85,
    warm: 0,
    cool: 0,
    pitch: 0.4,
    droop: 0.6,
    curl: 0.15,
    wear: 0.25,
    ws: 1,
    ...o,
  });
  const plain = habit();
  function leaf(st, s, az, L, o_ = {}) {
    const { pitch = 0.35, age = 0.5, own = null, rig = 0, force = false, H = plain } = o_;
    const node = st.Pa.at(s),
      parent = st.boneAt(s);
    for (let tries = 0; tries < (own ? 12 : 6); tries++) {
      const a = az + (tries ? R.s(0.4) * tries : R.s(0.25)),
        pt = clamp(pitch - tries * 0.08 + gauss() * (own ? 0.12 : 0.22), -0.9, 1.2);
      const LL =
        clamp(L * Math.exp(gauss() * (own ? 0.12 : 0.2)), 0.025, own ? 0.115 : 0.14) *
        (1 - tries * (own ? 0.025 : 0.05));
      const dir = [Math.cos(a) * Math.cos(pt), Math.sin(pt), Math.sin(a) * Math.cos(pt)];
      const worn = o_.worn ?? (age > 0.4 && R() < H.wear);
      const tile = age < 0.28 ? R.pick([2, 2, 4]) : worn ? R.pick([3, 5, 1]) : R.pick([0, 4, 1, 0, 4, 2, 5]);
      const sg = R() < 0.5 ? -1 : 1;
      const o = {
        node,
        base: mad(node, dir, LL * R.r(0.05, 0.16)),
        dir,
        L: LL,
        tile,
        ws: H.ws * R.r(0.82, 1.2),
        age,
        droop: o_.droop ?? Math.max(-0.3, H.droop + gauss() * 0.35 + (age - 0.5) * 0.6),
        droop2: R.r(-0.2, 0.55),
        arch: R.s(0.25),
        curve: R.s(0.5),
        twist: sg * (R() < 0.25 ? R.r(0.6, 1.1) : R.r(0.05, 0.45)),
        roll: clamp(gauss() * (own ? 0.45 : 0.42), -0.9, 0.9),
        fold: Math.max(-0.08, mix(0.35, 0.06, age) + gauss() * 0.1),
        up: norm(add(UP, mul(sun, 0.3))),
      };
      const u = R();
      if (u < H.curl) {
        o.curlS = R() < 0.65 ? R.r(0.5, 1.0) : -R.r(0.4, 0.8);
        o.curlSide = R() < 0.5 ? sg : 0;
        o.fold *= 0.4;
        o.twist *= 0.5;
      } else if (u < H.curl + 0.15) {
        o.asym = sg * R.r(0.15, 0.28);
        o.skewT = R.s(0.08);
        o.foldA = sg * R.r(0.15, 0.3);
        o.bow = -sg * R.r(0.1, 0.2);
        o.curve = -sg * R.r(0.4, 0.8);
      } else if (u < H.curl + 0.21 && age > 0.4) o.kink = [(4 + ((R() * 5) | 0)) / 12, R.r(0.25, 0.5)];
      o.spine = leafSpine(o, 12);
      const pts = o.spine.pts,
        hw = LL * 0.18;
      const bad = (p, i) => {
        if (i < 2) return false;
        if (p[1] < -height + 0.01 || blocked(p, 0.01, own)) return true;
        return (
          i > 2 &&
          i < 12 &&
          i % 2 === 0 &&
          (blocked(mad(p, o.spine.sides[i], hw), 0, own) || blocked(mad(p, o.spine.sides[i], -hw), 0, own))
        );
      };
      if (!force && pts.some(bad)) continue;
      const mid = pts[6];
      if (!force && tries < 3 && (crowded(mid, LL * 0.2) || crowded(pts[10], LL * 0.16))) continue;
      mark(mid);
      mark(pts[10]);
      o.lod = o_.lod ?? lodAt(mid);
      o.parent = parent;
      if (o.lod === 0 && (LL < 0.06 || heroLeaves >= (compact ? 40 : 36))) o.lod = 1;
      if (o.lod === 0) heroLeaves++;
      if (o.lod === 1 && (M.ni > 3 * (TRI_BUDGET - 15000) || LL < 0.04)) o.lod = 2;
      const area = LL * LL * LEAVES[tile].aspect * 0.64 * o.ws,
        mass = area * PHYS.leaf;
      const ei = PHYS.EIleaf * (LL / 0.1) ** 2.7 * R.r(0.75, 1.3),
        damp = PHYS.dampLeaf * R.r(0.75, 1.4);
      if (rig && leafBones < 80 && M.bones.length < BONE_BUDGET) {
        if (rig > 1) {
          o.b0 = M.bone(parent, node, pts[6], 'leaf', mass * 0.6, 5, damp, area * 0.6);
          o.b1 = M.bone(o.b0, pts[6], pts[12], 'leaf', mass * 0.4, 7, damp, area * 0.4);
          leafBones += 2;
          const B0 = hinge(M.bones[o.b0], ei, LL, mass * LL * LL * 0.3),
            B1 = hinge(M.bones[o.b1], ei * 0.4, LL * 0.5, mass * 0.4 * (LL * 0.5) ** 2 * 0.3);
          B0.k *= 1.25;
          B1.hz = B0.hz;
        } else {
          o.b0 = M.bone(parent, node, pts[12], 'leaf', mass, 5, damp, area);
          hinge(M.bones[o.b0], ei, LL, mass * LL * LL * 0.3);
          leafBones++;
        }
      } else {
        o.b0 = parent;
        const B = M.bones[parent];
        B.mass += mass;
        B.area += area;
      }
      const g = clamp(H.tone * (1 + gauss() * 0.13) * mix(1.1, 0.92, age), 0.45, 1.2) / 1.2,
        y = H.warm + gauss() * 0.1 + (age - 0.5) * 0.2;
      o.tint = [g * (0.95 + y), g, g * (0.95 - y * 0.8 + H.cool)];
      o.trans = mix(1.25, 0.9, age) * R.r(0.85, 1.15);
      o.rough = mix(0.84, 0.9, age) + R.s(0.02);
      o.sheen = 0;
      if (o.lod < 2 && age > 0.3) {
        const lam = (worn ? 1.2 : 0.5) * H.wear * 1.6;
        let ev = 0;
        for (let q = Math.exp(-lam), u = R(); u > q && ev < 3; u *= R()) ev++;
        if (ev) {
          o.bites = [];
          const sd = R() < 0.5 ? -1 : 1,
            t = R.r(0.3, 0.8),
            e = 1 - 14 / 9,
            lo = 0.01 ** e,
            hi = 0.12 ** e;
          for (let i = 0; i < ev; i++) {
            const phi = (lo + R() * (hi - lo)) ** (1 / e),
              w = Math.sqrt(phi) * 0.45;
            o.bites.push([sd, t + i * 0.12, w, Math.min(0.6, w * 4)]);
          }
        }
      }
      addLeaf(M, o, R);
      return o;
    }
    return null;
  }
  function foliage(
    st,
    nodes,
    az0,
    Lmax,
    {
      skip = 0.12,
      rig = 0,
      own = null,
      young = 0.2,
      old = 0.9,
      H = plain,
      pitch = H.pitch,
      tip = false,
      small = 0.5,
    } = {},
  ) {
    let drift = 0;
    nodes.forEach((s, i) => {
      drift += R.s(0.35);
      const f = nodes.length > 1 ? i / (nodes.length - 1) : 0.3,
        az = az0 + (i * Math.PI) / 2 + drift;
      const L = Lmax * mix(small, 1.15, smooth(0, 0.55, f)) * mix(1, 0.85, smooth(0.8, 1, f)),
        age = clamp(mix(young, old, f) + R.s(0.12));
      const big = R() < 0.5 ? 0 : 1,
        ratio = R.r(0.55, 0.95),
        open = Math.PI + R.s(0.55),
        lean = R.s(0.25);
      for (const j of [0, 1]) {
        if (R() < skip && i > 0) continue;
        const hang = age > 0.55 && R() < 0.14;
        leaf(st, s, az + j * open, L * (j === big ? 1.08 : ratio), {
          pitch: hang ? R.r(-0.6, -0.25) : mix(pitch + 0.25, pitch - 0.3, f) + (j ? lean : -lean),
          age: clamp(age + R.s(0.1)),
          own,
          H,
          rig: typeof rig === 'function' ? rig(i) : rig,
        });
      }
    });
    if (tip)
      for (const j of [0, Math.PI])
        leaf(st, st.Pa.L, az0 - 1.57 + j, Lmax * R.r(0.25, 0.38), { pitch: 1.1, age: 0.05, H, droop: 0.1 });
  }
  const azOf = (v) => Math.atan2(v[2], v[0]);
  const perches = [],
    canes = [];
  heroes.forEach((h, i) => {
    const C = { ...h.cane, free: h.cane.free * Math.min(1, height / 0.7) };
    const { ctrl } = canePath(mad(h.hub, h.n, 0.001), h.n, h.out, height, C, R);
    const P0 = path(ctrl, 8),
      L = P0.L,
      s0 = Math.max(0.05, L - C.free);
    const EAt = (s) => (s >= s0 ? PHYS.E : PHYS.E * (C.Ebase / PHYS.E) ** smooth(s0, s0 - 0.07, s));
    const prof = (r0) => (s) =>
      s >= s0
        ? r0 * (C.taper + (1 - C.taper) * (1 - (s - s0) / (L - s0)))
        : mix(r0, Math.max(r0, C.rFork + (C.rBase - C.rFork) * (1 - s / s0)), smooth(s0, s0 - 0.14, s));
    const pts = Array.from({ length: 121 }, (_, j) => P0.at((L * j) / 120)),
      F = [0, -CAST.swallowtail.mass * G, 0];
    let r0 = C.r0;
    for (let it = 0; it < 6; it++) {
      const f = prof(r0),
        u = beam(
          pts,
          (j) => {
            const s = (L * (j + 0.5)) / 120;
            return EI(f(s), EAt(s));
          },
          h.pos,
          F,
        ).u;
      r0 = clamp(r0 * (-u[1] / C.drop) ** 0.3, C.r0 * 0.75, C.r0 * 1.3);
    }
    const rAt = prof(r0);
    const cuts = [0, s0 * 0.4, s0 * 0.75];
    for (let j = 0; j <= 7; j++) cuts.push(s0 + ((L - s0) * j) / 7);
    const nodes = h.set.map((e) => L - (e[0] / (i ? 0.28 : 0.3)) * (L - s0));
    const st = stem(ctrl, -1, {
      cuts,
      rAt,
      EAt,
      lod: detail > 0.6 ? 0 : 1,
      nodes,
      wood: s0 * 0.8,
      wander: 0.2,
      Pa0: P0,
    });
    st.hero = h;
    st.s0 = s0;
    st.fit = r0 / C.r0;
    canes.push(st);
    for (let d = 0.01; d < (i ? 0.13 : 0.18); d += 0.015) {
      const p = st.Pa.at(L - d),
        [x, y] = scr(p);
      windows.push([x, y, dot(p, view), (i ? 0.022 : 0.03) * (1 - d * 2)]);
    }
    const H = addHead(M, R, {
      ...h,
      parent: st.top,
      lod: detail > 0.6 ? 0 : 1,
      rig: 2.4,
      hero: true,
      rTip: r0 * C.taper,
    });
    perches.push({
      id: h.id,
      kind: 'flower',
      bone: H.head,
      pos: [...h.pos],
      normal: h.n,
      fwd: H.f,
      radius: h.R,
      nectar: H.nectar,
      keep: new Set([H.head, ...H.groups]),
    });
    st.H = H;
  });
  const heroHabit = habit({ tone: 0.9, curl: 0.1, wear: 0.3, droop: 0.75 });
  canes.forEach((st, i) => {
    st.hero.set.forEach(([d, hd, L, pitch, k2], j) => {
      const s = st.nodes[j],
        az = azOf(W(Math.cos(hd * DEG), 0, Math.sin(hd * DEG))),
        age = 0.3 + j * 0.15;
      leaf(st, s, az, L, { pitch, age, own: st.hero, H: heroHabit, rig: 2, worn: j === 1 && !i ? true : undefined });
      if (k2)
        leaf(st, s, az + Math.PI + R.s(0.5), L * k2, {
          pitch: pitch + R.s(0.35),
          age: age + 0.05,
          own: st.hero,
          H: heroHabit,
          rig: j < 3 ? 2 : 1,
        });
    });
  });
  const FORMS = {
    bloom: [0.66, 22, 6, 0.033, [['bud', 4]]],
    half: [0.42, 22, 5, 0.03, [['bud', 5]]],
    young: [0.2, 20, 5, 0.026, [['bud', 4]]],
    buds: [-0.12, 22, 5, 0.02, []],
    loose: [
      0.9,
      16,
      5,
      0.034,
      [
        ['gone', 6],
        ['spent', 3],
      ],
    ],
    spent: [1.4, 14, 4, 0.024, []],
  };
  const el = Math.asin(clamp(view[1], -1, 1)),
    follow = compact ? 0 : 0.8 * (Math.tan(clamp(el, 0.05, 0.5)) - Math.tan(10 * DEG));
  const at = (x, y, z) => W(x, Math.max(-height + 0.15, (y + z * follow) * Math.min(1, height / 0.6)), z);
  const others = [];
  function shoot(
    tip,
    n,
    {
      lod = 2,
      r0 = 0.005,
      r1 = 0.0014,
      gap = 0.06,
      first = 0.03,
      depth = 0.3,
      segs = 2,
      from = null,
      crown = null,
      bow = 0.1,
    } = {},
  ) {
    let a,
      parent = -1;
    if (from) {
      a = from.st.Pa.at(from.s);
      parent = from.st.boneAt(from.s);
      from.st.kids++;
    } else a = add(vmix(crown, [tip[0], -height, tip[2]], 0.3), [R.s(0.025), 0, R.s(0.025)]);
    const out = norm([tip[0] - a[0] + 1e-4, 0, tip[2] - a[2]]),
      d = len(sub(tip, a));
    const ctrl = [
      a,
      mad(vmix(a, tip, 0.4), out, -bow * d),
      mad(add(vmix(a, tip, 0.72), [R.s(0.02), 0, R.s(0.02)]), out, 0.4 * bow * d),
      mad(tip, n, -Math.min(0.08, d * 0.2)),
      tip,
    ];
    const P0 = path(ctrl, 6),
      L = P0.L,
      nodes = nodesFrom(L, first, gap, Math.max(0.02, L - depth));
    const st = stem(ctrl, parent, {
      cuts: even(L, segs),
      rAt: taper(L, r0, r1, 0.7),
      EAt: (s) => mix(PHYS.Eold, PHYS.E, smooth(L - 0.3, L - 0.15, s)),
      lod,
      nodes,
      wood: from ? 0 : L * 0.45,
      Pa0: P0,
    });
    st.kids = 0;
    others.push(st);
    return st;
  }
  canes.forEach((c, i) => {
    c.kids = 0;
    const side = cross(c.hero.out, UP);
    for (const [j, sg] of [[3, i ? 1 : -1]]) {
      const s = c.nodes[j];
      if (s === undefined) continue;
      const a = c.Pa.at(s),
        o = norm(mad(mul(side, sg), c.hero.out, 0.5)),
        tip = mad(mad(a, o, R.r(0.04, 0.055)), UP, R.r(0.0, 0.02));
      const st = shoot(tip, norm(mad(o, UP, 0.6)), {
        from: { st: c, s },
        segs: 1,
        r0: c.rAt(s) * Math.sqrt(1 / 6),
        r1: 0.0007,
        first: 0.003,
        gap: 0.025,
        lod: 1,
        bow: 0.05,
      });
      foliage(st, st.nodes, azOf(o) + 1.4, 0.06, {
        young: 0.1,
        old: 0.35,
        H: heroHabit,
        rig: 1,
        own: c.hero,
        skip: 0,
        small: 0.7,
        pitch: 0.3,
      });
    }
    const sb = c.s0 - 0.07,
      a = c.Pa.at(sb),
      o = norm(mad(mul(c.hero.out, -0.7), side, i ? 0.7 : -0.7)),
      tip = mad(mad(a, o, R.r(0.06, 0.08)), UP, R.r(0.08, 0.11));
    const st = shoot(tip, norm(mad(UP, o, 0.5)), {
      from: { st: c, s: sb },
      segs: 1,
      r0: c.rAt(sb) * Math.sqrt(0.2),
      r1: 0.001,
      first: 0.004,
      gap: 0.04,
      lod: 1,
      bow: 0.1,
    });
    foliage(st, st.nodes, R() * TAU, 0.08, { young: 0.15, old: 0.6, H: heroHabit, rig: 1, tip: true });
    foliage(
      c,
      [c.s0 - 0.03, c.s0 - 0.1, c.s0 - 0.17, c.s0 - 0.25].filter((s) => s > 0.1),
      R() * TAU,
      0.1,
      { young: 0.55, H: heroHabit, small: 0.9, pitch: 0.25, skip: 0.15 },
    );
  });
  const clumps = compact
    ? [
        {
          c: [-0.12, -0.22, -0.08],
          rad: 0.06,
          n: 1,
          L: 0.095,
          H: habit({ tone: 0.85, pitch: 0.4, droop: 0.7, wear: 0.35 }),
          heads: [[-0.08, 0.08, 0.1, 'young', 0.9]],
        },
        {
          c: [0.1, -0.25, -0.1],
          rad: 0.04,
          n: 0,
          L: 0.09,
          H: habit({ tone: 0.95, warm: 0.05, pitch: 0.5, wear: 0.15 }),
          heads: [[0.08, 0.08, 0.05, 'buds', 1.05]],
        },
      ]
    : [
        {
          c: [-0.3, -0.15, -0.2],
          rad: 0.14,
          n: 9,
          L: 0.1,
          H: habit({ tone: 0.85, warm: 0.0, pitch: 0.4, droop: 0.6, wear: 0.3 }),
          heads: [
            [0.07, 0.09, 0.07, 'bloom', 0.95],
            [-0.02, 0.13, -0.03, 'young', 0.9],
            [0.02, 0.06, 0.14, 'buds', 1.0],
          ],
        },
        {
          c: [-0.2, -0.25, 0.12],
          rad: 0.12,
          n: 6,
          L: 0.11,
          H: habit({ tone: 0.76, warm: -0.05, cool: 0.1, pitch: 0.25, droop: 0.8, curl: 0.25, wear: 0.45, ws: 1.08 }),
          heads: [],
        },
        {
          c: [0.38, -0.2, -0.12],
          rad: 0.11,
          n: 6,
          L: 0.095,
          H: habit({ tone: 0.92, warm: 0.12, pitch: 0.3, droop: 0.85, curl: 0.25, wear: 0.5, ws: 0.92 }),
          heads: [
            [0.03, 0.09, 0.0, 'loose', 0.9],
            [0.09, 0.05, 0.07, 'buds', 0.9],
          ],
        },
        {
          c: [0.06, -0.25, -0.24],
          rad: 0.14,
          n: 7,
          L: 0.09,
          H: habit({ tone: 0.9, warm: 0.03, pitch: 0.5, droop: 0.5, curl: 0.12, wear: 0.12 }),
          young: 0.2,
          heads: [],
        },
        {
          c: [0.22, -0.28, 0.15],
          rad: 0.1,
          n: 4,
          L: 0.1,
          H: habit({ tone: 0.8, warm: 0.05, pitch: 0.35, droop: 0.7, curl: 0.2, wear: 0.35 }),
          heads: [],
        },
      ];
  for (const K of clumps) {
    const [cx, cy, cz] = K.c;
    K.crown = W(cx * 0.85, -height, cz * 0.9);
    K.mine = [];
    for (const [dx, dy, dz, form, sc] of K.heads) {
      const tip = at(cx + dx + R.s(0.012), cy + dy + R.s(0.01), cz + dz + R.s(0.012));
      const [stage, count, arms, rad, extra] = FORMS[form];
      const out = norm(W(dx + 1e-3, 0, dz));
      const hd = rot(norm(add(out, mul(toCam, R.r(0.4, 1.1)))), UP, R.s(0.5)),
        an = R.r(15, 45) * DEG,
        n = norm(mad(mul(UP, Math.cos(an)), hd, Math.sin(an)));
      const st = shoot(mad(tip, n, -HUB * sc), n, {
        crown: K.crown,
        lod: 1,
        segs: 3,
        first: R.r(0.03, 0.05),
        depth: compact ? 0.3 : 0.26,
        gap: compact ? 0.05 : 0.065,
        r0: compact ? 0.0036 : 0.0045,
        bow: compact ? 0.16 : 0.1,
      });
      K.mine.push(st);
      addHead(M, R, {
        pos: tip,
        n,
        fwd: W(R.s(), 0, R.s() + 0.01),
        R: rad * sc,
        k: sc,
        parent: st.top,
        lod: detail > 0.6 ? 1 : 2,
        count: Math.round(count * Math.max(0.7, detail)),
        arms,
        stage: stage + R.s(0.05),
        extra,
        irr: R.r(1.1, 1.8),
        flat: R.r(0.3, 0.8),
        bias: R.r(0.1, 0.3),
        clump: R.r(0.4, 0.6),
        gap: R.r(0.8, 1.0),
        rTip: 0.0014,
      });
      foliage(st, st.nodes, R() * TAU, K.L * R.r(0.85, 1.1), { H: K.H, rig: (j) => (j < 2 ? 1 : 0) });
    }
  }
  for (let i = 0; i < 16; i++)
    for (const K of clumps) {
      if (i >= K.n || M.ni > 3 * (TRI_BUDGET - 2500) || M.bones.length > BONE_BUDGET) continue;
      const [cx, cy, cz] = K.c;
      const a = i * 2.4 + R.s(0.6),
        d = K.rad * Math.sqrt((i + R()) / K.n) * R.r(0.7, 1.2);
      const ox = Math.cos(a) * d,
        oz = Math.sin(a) * d;
      const tip = at(cx + ox, cy + R.s(0.04) - (0.5 * d * d) / K.rad, cz + oz);
      const n = norm(add(UP, W((ox / K.rad) * 0.8, 0, (oz / K.rad) * 0.8)));
      let from = null,
        best = 0.25;
      if (R() < 0.6 && !compact)
        for (const o of K.mine) {
          if (o.Pa.L < 0.3 || o.kids >= 2) continue;
          const s = o.Pa.L - R.r(0.1, 0.25),
            q = o.Pa.at(s),
            dd = len(sub(q, tip));
          if (q[1] < tip[1] - 0.04 && dd < best) {
            best = dd;
            from = { st: o, s };
          }
        }
      const st = shoot(tip, n, {
        from,
        crown: K.crown,
        segs: from || i > 3 ? 1 : 2,
        r0: from ? 0.0022 : 0.0042,
        r1: 0.0011,
        first: 0.004,
        gap: R.r(0.045, 0.07),
        depth: compact ? 0.3 : R.r(0.16, 0.28),
        bow: R.r(0.05, 0.2),
      });
      if (!from) K.mine.push(st);
      foliage(st, st.nodes, R() * TAU, K.L * R.r(0.75, 1.2), {
        H: K.H,
        young: (K.young ?? 0.1) + R.r(0, 0.3),
        tip: R() < 0.6,
        small: R.r(0.4, 0.65),
        rig: i < 2 ? (j) => (j < 2 ? 1 : 0) : 0,
      });
    }
  const B = M.bones;
  for (const st of shoots) {
    const set = new Set(st.bones),
      root = st.bones[0];
    if (st.hero) {
      const p = st.hero.pos,
        F = [0, -CAST.swallowtail.mass * G, 0],
        pts = [],
        N = 200;
      for (let i = 0; i <= N; i++) pts.push(st.Pa.at((st.Pa.L * i) / N));
      const cont = beam(
        pts,
        (i) => {
          const s = (st.Pa.L * (i + 0.5)) / N;
          return EI(st.rAt(s), st.EAt(s));
        },
        p,
        F,
      );
      const disc = deflect(B, set, st.top, p, F),
        fix = len(disc.u) / len(cont.u);
      for (const b of st.bones) B[b].k *= fix;
      const ry = rayleigh(B, root, set, st.top, p, F),
        d = ry.u;
      const m1 = mode(B, root, set, norm(cross(UP, norm([d[0], 0, d[2]]))));
      for (const b of st.bones) {
        B[b].hz = ry.hz;
        B[b].damp = PHYS.damp;
      }
      const pc = perches.find((q) => q.id === st.hero.id);
      pc.mech = {
        loadKg: CAST.swallowtail.mass,
        heldMm: len(cont.u) * 1e3,
        downMm: -cont.u[1] * 1e3,
        disp: cont.u,
        tiltDeg: len(cont.th) / DEG,
        stiffness: F[1] / cont.u[1],
        stiffnessAlong: dot(F, cont.u) / dot(cont.u, cont.u),
        hz: ry.hz,
        hzLow: m1.hz,
        damp: PHYS.damp,
        massKg: ry.mass,
        meffKg: ry.meff,
        headKg: st.H.mass,
        length: st.Pa.L,
        free: st.Pa.L - st.s0,
        reach: Math.hypot(p[0] - B[root].head[0], p[2] - B[root].head[2]),
        chain: st.bones,
        hingeFix: fix,
        fit: st.fit,
      };
    } else {
      const m1 = mode(B, root, set, norm([1, 0.3, 0.4]));
      for (const b of st.bones) B[b].hz = m1 ? m1.hz : 3;
    }
  }
  M.finish();
  occlude(M, height);
  const { geometry, skin } = M.build();
  for (const p of perches) {
    p.patch = fillPatch(
      makePatch(geometry, skin, p, { n: 41, size: 0.1, depth: 0.04, keep: (b) => p.keep.has(b) }),
      p.radius,
    );
    delete p.keep;
  }
  return {
    name: 'pa',
    look: { dry: 1 },
    atlas: { color: 'pa_c.jpg', data: 'pa_d.jpg' },
    geometry,
    skin,
    bones: M.bones,
    perches,
  };
}

function fillPatch(P, radius) {
  const { n, size, h, b } = P,
    st = size / (n - 1);
  let filled = 0,
    real = 0;
  for (const v of h) if (v > -0.99) real++;
  for (let pass = 0; pass < 1; pass++) {
    const H = h.slice(),
      B = b.slice();
    for (let i = 1; i < n - 1; i++)
      for (let j = 1; j < n - 1; j++) {
        const k = i * n + j;
        if (H[k] > -0.99) continue;
        if (Math.hypot(i - (n - 1) / 2, j - (n - 1) / 2) * st > radius * 0.75) continue;
        let s = 0,
          c = 0,
          best = -1;
        for (let di = -1; di <= 1; di++)
          for (let dj = -1; dj <= 1; dj++) {
            const q = k + di * n + dj;
            if (H[q] > -0.99) {
              s += H[q];
              c++;
              if (best < 0 || H[q] > H[best]) best = q;
            }
          }
        if (c >= 5) {
          h[k] = s / c - 0.0005;
          b[k] = B[best];
          filled++;
        }
      }
  }
  P.filled = filled / Math.max(1, real + filled);
  return P;
}

function occlude(M, height) {
  const cs = 0.035,
    N = 56,
    NY = Math.ceil((height + 0.3) / cs),
    G = new Float32Array(N * N * NY),
    o = (-N * cs) / 2,
    oy = -height - 0.05;
  const { P, I, C } = M;
  const cell = (x, y, z) => {
    const i = ((x - o) / cs) | 0,
      j = ((y - oy) / cs) | 0,
      k = ((z - o) / cs) | 0;
    return i < 0 || j < 0 || k < 0 || i >= N || j >= NY || k >= N ? -1 : (j * N + k) * N + i;
  };
  for (let t = 0; t < M.ni; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const ar = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const q = cell(
      (P[a] + P[b] + P[c]) / 3,
      (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
      (P[a + 2] + P[b + 2] + P[c + 2]) / 3,
    );
    if (q >= 0) G[q] += ar / (cs * cs);
  }
  const dirs = [[0, 1, 0]];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU,
      e = i % 2 ? 0.35 : 0.9;
    dirs.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]);
  }
  const Vis = new Float32Array(G.length).fill(-1);
  const vis = (q) => {
    if (Vis[q] >= 0) return Vis[q];
    const i = q % N,
      k = ((q / N) | 0) % N,
      j = (q / (N * N)) | 0;
    let tot = 0;
    for (const d of dirs) {
      let acc = 0;
      for (let s = 1; s < 10; s++) {
        const x = Math.round(i + d[0] * s),
          y = Math.round(j + d[1] * s),
          z = Math.round(k + d[2] * s);
        if (x < 0 || z < 0 || x >= N || z >= N || y >= NY) break;
        acc += G[(y * N + z) * N + x];
      }
      tot += Math.exp(-acc * 0.9);
    }
    return (Vis[q] = tot / dirs.length);
  };
  const samp = (x, y, z) => {
    const fx = (x - o) / cs - 0.5,
      fy = (y - oy) / cs - 0.5,
      fz = (z - o) / cs - 0.5,
      i = Math.floor(fx),
      j = Math.floor(fy),
      k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= N - 1 || j >= NY - 1 || k >= N - 1) return 1;
    const u = fx - i,
      v = fy - j,
      w = fz - k,
      q = (j * N + k) * N + i,
      L = N * N;
    return mix(
      mix(mix(vis(q), vis(q + 1), u), mix(vis(q + N), vis(q + N + 1), u), w),
      mix(mix(vis(q + L), vis(q + L + 1), u), mix(vis(q + L + N), vis(q + L + N + 1), u), w),
      v,
    );
  };
  for (let i = 0; i < M.n; i++)
    C[i * 4 + 3] = clamp(C[i * 4 + 3] * (0.35 + 0.65 * samp(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])), 0.05, 1);
}
