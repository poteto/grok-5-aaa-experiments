import {
  rng,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  clamp,
  sstep,
  jitter,
  rotAxis,
  rotV,
  noise3,
} from './util.js';
import { frameFrom, jointSets, geoFrame } from './geo.js';
import { H1 } from './field.js';
import { Mesh, VS } from './mesh.js';

function clipPoly(P, n, d) {
  const out = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length],
      sa = dot(a, n) - d,
      sb = dot(b, n) - d;
    if (sa <= 0) out.push(a);
    if (sa < 0 !== sb < 0 && sa !== 0 && sb !== 0) out.push(mad(a, sub(b, a), sa / (sa - sb)));
  }
  return out;
}

function solid(cuts, R) {
  const faces = [];
  for (let i = 0; i < cuts.length; i++) {
    const c = cuts[i],
      n = c.n,
      t = norm(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)),
      b = cross(n, t),
      o = mul(n, c.d);
    let P = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]) => mad(mad(o, t, u * R), b, v * R));
    for (let j = 0; j < cuts.length && P.length > 2; j++)
      if (j !== i) P = clipPoly(P, cuts[j].n, cuts[j].d + (j < i ? 0 : 1e-7));
    P = P.filter((p, k) => len(sub(p, P[(k + 1) % P.length])) > R * 1e-5);
    if (P.length < 3) continue;
    let C = [0, 0, 0],
      A = 0;
    for (const p of P) C = add(C, p);
    C = mul(C, 1 / P.length);
    for (let k = 0; k < P.length; k++) A += len(cross(sub(P[k], C), sub(P[(k + 1) % P.length], C))) / 2;
    if (A > R * R * 1e-7) faces.push({ ...c, P, C, A });
  }
  return faces;
}

const oct = (n) => {
  const l = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]);
  let x = n[0] / l,
    z = n[2] / l;
  if (n[1] < 0) {
    const a = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1),
      b = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1);
    x = a;
    z = b;
  }
  return [Math.round((x * 0.5 + 0.5) * 255), Math.round((z * 0.5 + 0.5) * 255)];
};
const unoct = (a, b) => {
  let x = (a / 255) * 2 - 1,
    z = (b / 255) * 2 - 1;
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) {
    const p = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1),
      q = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1);
    x = p;
    z = q;
  }
  return norm([x, y, z]);
};

export function faceFrame(n, G) {
  const N = [G[3], G[4], G[5]];
  let t = cross(n, N);
  if (len(t) < 0.35) t = sub([G[0], G[1], G[2]], mul(n, dot([G[0], G[1], G[2]], n)));
  t = norm(t);
  return [t, cross(n, t)];
}

const BK = { v: 0, edge: 0, id: 0, open: 0 };
function cell1(x, k) {
  const i = Math.floor(x),
    b0 = i + (H1(i, k, 1) - 0.5) * 0.6,
    b1 = i + 1 + (H1(i + 1, k, 1) - 0.5) * 0.6;
  let c = i,
    lo = b0,
    hi = b1;
  if (x < b0) {
    c = i - 1;
    hi = b0;
    lo = i - 1 + (H1(i - 1, k, 1) - 0.5) * 0.6;
  } else if (x >= b1) {
    c = i + 1;
    lo = b1;
    hi = i + 2 + (H1(i + 2, k, 1) - 0.5) * 0.6;
  }
  CF[0] = (x - lo) / (hi - lo);
  CF[1] = hi - lo;
  return c;
}
const CF = [0, 0];
function block(n, s, d, T, k, saw) {
  n /= T;
  s = s / T + 0.22 * n;
  d = d / T - 0.22 * n + 0.25 * s;
  const i = cell1(n, k),
    fn = CF[0],
    wn = CF[1];
  const j = cell1(s / 2.2 + H1(i, k, 2) * 50, k + i * 7 + 3),
    fs = CF[0],
    ws = CF[1] * 2.2;
  const l = cell1(d / 1.6 + H1(i, j, k) * 50, k + i * 13 + j * 31 + 5),
    fd = CF[0],
    wd = CF[1] * 1.6;
  const h = H1(i, j, l + k * 101),
    h2 = H1(j, l, i + 977),
    h3 = H1(l, i, j + 555);
  BK.v = (h - 0.5) * 1.2 + (h2 - 0.5) * (fs - 0.5) + (h3 - 0.5) * (fd - 0.5) + saw * (fn - 0.5);
  BK.edge = Math.min(Math.min(fn, 1 - fn) * wn, Math.min(fs, 1 - fs) * ws, Math.min(fd, 1 - fd) * wd) * T;
  const e0 = Math.min(fn, 1 - fn) * wn,
    e1 = Math.min(fs, 1 - fs) * ws,
    e2 = Math.min(fd, 1 - fd) * wd,
    mid = e0 + e1 + e2 - Math.min(e0, e1, e2) - Math.max(e0, e1, e2);
  BK.meet = 1 - sstep(0, 0.4, mid);
  BK.id = h2;
  BK.open = h3;
}

export function platesMesh(seed, S, geo, e, ground, depth, o = {}) {
  const r = rng(seed * 6151 + 29);
  const sun = norm(o.sun || [o.lit || 1, 0.1, -0.1]),
    lit = o.lit || (sun[0] >= 0 ? 1 : -1);
  const F = norm(geo.n);
  const G = frameFrom(F, 0),
    [J1, J2] = jointSets(geo, F);
  const sets = [F, J1, J2];
  const hunt = !!o.hunt,
    one = !!o.one && !hunt;
  const H = S * (o.height ?? (hunt ? 0.34 : one ? 0.48 : 0.3));
  const dir = (a, up) => [Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up)];
  const aSun = Math.abs(Math.atan2(sun[0], sun[2]));
  const aLit = clamp(aSun - (o.open ?? 1.15), 0.45, hunt ? 0.85 : 1.0) * lit;
  const pick = (want, pull = 0.5, jit = 0.06) => {
    let best = want,
      bd = -2,
      set = -1;
    sets.forEach((s, i) => {
      for (const sg of [1, -1]) {
        const n = mul(s, sg),
          d = dot(n, want);
        if (d > bd) {
          bd = d;
          best = n;
          set = i;
        }
      }
    });
    const k = Math.max(pull, 1 - 0.26 / Math.max(0.26, Math.acos(clamp(bd, -1, 1))));
    return { n: jitter(norm(add(mul(best, 1 - k), mul(want, k))), r, jit), set };
  };
  const { S: SA, D: DA } = geoFrame(F),
    T0 = S * 0.09,
    sp = T0 * 6;
  const c0 = [lit * S * r.range(0.0, 0.15), H * 0.55, S * 0.2],
    n0 = dot(F, c0),
    s0 = dot(J1, [lit * S * -0.3, H * 0.5, S * 0.15]);
  const band = (x, per, w) => {
    const f = Math.abs(x) / per / w;
    return 1 - sstep(0.11, 0.22, f);
  };
  const dmgAt = (p) => {
    const br = sstep(-0.45, -0.1, noise3(dot(SA, p) / (T0 * 8.5) + seed, dot(DA, p) / (T0 * 8.5), 4.4));
    const a = band(dot(F, p) - n0, sp, 0.6) * br;
    return one ? a : Math.max(a, band(dot(J1, p) - s0, sp, 0.6) * 0.9);
  };
  const masses = [];
  const mass = (x, z, rx, rz, h, k = {}) => {
    x *= lit;
    let lo = ground(x, z),
      hi = lo;
    for (let i = 0; i < 8; i++) {
      const g = ground(x + Math.cos(i * 0.785) * rx * 0.8, z + Math.sin(i * 0.785) * rz * 0.8);
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
    const g0 = mix(ground(x, z), hi, 0.4),
      c = [x, g0 + h * 0.35, z],
      hy = h * 0.65,
      M = Math.min(rx, rz, h);
    const cuts = [],
      age0 = k.age ?? r.range(0.65, 0.95);
    const cut = (n, u, v, w, tag = {}) => {
      n = norm(n);
      const p = [c[0] + u * rx, c[1] + v * hy, c[2] + w * rz];
      cuts.push({ n, d: Math.max(dot(n, p), dot(n, c) + M * 0.3), age: clamp(age0 + r.range(-0.15, 0.15)), ...tag });
    };
    const side = (a, up, q, v = 0.2, pull = 0.55, tag) => {
      const s = pick(dir(a, up), pull, k.jit ?? 0.07);
      cut(s.n, Math.sin(a) * q, v, Math.cos(a) * q, { set: s.set, ...tag });
    };
    const roof = pick(norm([-lit * (k.dip ?? 0.3), 1, -0.05]), k.roofPull ?? 0.8, 0.04);
    cut(roof.n, 0, 1, 0, { set: roof.set, roof: true });
    const al = aLit + (k.turn || 0) * lit,
      as = -lit * r.range(0.3, 0.55) + (k.turn || 0) * lit,
      cx = ((k.corner ?? r.range(-0.35, 0)) - (hunt ? 0.25 : 0)) * lit;
    const f1 = pick(dir(al, 0.08), 0.6, 0.04),
      f2 = pick(dir(as, 0.1), 0.5, 0.04);
    cut(f1.n, cx, 0.1, 1.15, { set: f1.set, main: 1, age: k.age1 ?? age0 });
    cut(f2.n, cx, 0.1, 1.15, { set: f2.set, main: 2, age: k.age2 ?? age0 });
    side(lit * r.range(1.6, 1.9), 0.1, 1.0);
    side(-lit * r.range(1.4, 1.8), 0.2, 1.0);
    side(Math.PI + r.range(-0.4, 0.4), 0.3, 1.0);
    side(lit * 2.4, 0.2, 1.05);
    side(-lit * 2.4, 0.25, 1.05);
    side(al + lit * r.range(0.5, 0.9), r.range(0.5, 0.7), r.range(0.85, 1.0), 0.85, 0.45);
    if (hunt && !k.small) {
      side(al + lit * r.range(0.1, 0.5), r.range(0.55, 0.75), 0.85, 0.6, 0.5);
      side(-lit * r.range(0.2, 0.6), r.range(0.5, 0.7), 0.9, 0.6, 0.5);
      side(lit * 1.3, 0.45, 0.85, 0.5, 0.5);
      side(-lit * 1.5, 0.4, 0.85, 0.5, 0.5);
    }
    side(-lit * r.range(0.9, 1.4), r.range(0.45, 0.65), r.range(0.75, 0.95), 0.8, 0.4);
    side(Math.PI + r.range(-1, 1), 0.6, 0.85, 0.8, 0.4);
    for (const q of k.cuts || []) cut([q[0] * lit, q[1], q[2]], q[3] * lit, q[4], q[5], q[6] || {});
    cuts.push({ n: [0, -1, 0], d: -(lo - 0.15 - h * 0.25), bottom: true });
    const R = (rx + rz + h + (hi - lo)) * 4;
    let faces = solid(cuts, R);
    const nch = k.small ? 3 : 5;
    for (let i = 0, t = 0; i < nch && t < 40; t++) {
      const f = faces[Math.floor(r() * faces.length)];
      if (f.bottom || f.n[2] < -0.4) continue;
      const j = Math.floor(r() * f.P.length),
        a = f.P[j],
        b = f.P[(j + 1) % f.P.length],
        p = mad(a, sub(b, a), r() < 0.5 ? 0 : r());
      if (p[1] < g0 + h * 0.25) continue;
      const n = jitter(norm(add(norm(sub(p, c)), mul(f.n, 0.4))), r, 0.2),
        dep = M * r.range(0.05, 0.16);
      cuts.push({ n, d: dot(n, p) - dep, age: r.range(0.3, 0.8), chip: true });
      i++;
    }
    faces = solid(cuts, R);
    let parts = [{ cuts, faces }];
    if (k.split) parts = part(cuts, faces, R, c, M, h, g0, k.split);
    let first = null;
    for (const pt of parts) {
      const mm = finish(pt, k, c, M, h, g0, x, z);
      first ||= mm;
    }
    return first;
  };
  const extent = (faces, n, g0) => {
    let a = 1e9,
      b = -1e9;
    for (const f of faces)
      for (const p of f.P)
        if (p[1] > g0 - 0.05) {
          const d = dot(n, p);
          a = Math.min(a, d);
          b = Math.max(b, d);
        }
    return [a, b];
  };
  const part = (cuts, faces, R, c, M, h, g0, sp_) => {
    const out = [];
    const P0 =
      F[2] > 0.15
        ? [J1, J2].reduce((p, q) => (Math.abs(q[1]) < Math.abs(p[1]) ? q : p))
        : F[2] > -0.45
          ? norm([F[0], 0.12, F[2]])
          : F;
    const [a, b] = extent(faces, P0, g0),
      np = sp_.n || 3;
    const front = (Math.abs(P0[2]) > 0.3 ? P0[2] : -P0[0] * lit) < 0 ? -1 : 1;
    const wts = [];
    let tot = 0;
    for (let i = 0; i < np; i++) {
      wts.push(r.range(0.75, 1.25) * ((front < 0 ? i : np - 1 - i) === (sp_.top ?? 1) ? 1.5 : 1));
      tot += wts[i];
    }
    let acc = a;
    const alt = F[2] > 0.15,
      X = alt ? norm([F[0], 0.15, F[2]]) : Math.abs(J1[0]) > Math.abs(J2[0]) ? J1 : J2;
    for (let i = 0; i < np; i++) {
      const lo = acc,
        hi = acc + ((b - a) * wts[i]) / tot;
      acc = hi;
      const rank = front < 0 ? i : np - 1 - i;
      const gap = -M * 0.004;
      const slabC = [];
      if (i > 0) slabC.push({ n: mul(P0, -1), d: -(lo + gap), age: r.range(0.3, 0.8), set: 0, inner: true });
      if (i < np - 1) slabC.push({ n: P0, d: hi - gap, age: r.range(0.3, 0.8), set: 0, inner: true });
      const top = sp_.top ?? 1;
      const drop =
        (rank === top ? 0 : rank < top ? (top - rank) * r.range(0.2, 0.3) : r.range(0.1, 0.2)) * h * (sp_.k ?? 1);
      const back = rank === top ? 0 : M * r.range(0.06, 0.2) * (sp_.k ?? 1);
      let pieces = [[]];
      if (sp_.x && rank === top) {
        const sf = solid([...cuts, ...slabC], R);
        if (sf.length < 4) continue;
        const [xa, xb] = extent(sf, X, g0);
        const at = mix(xa, xb, X[0] * lit > 0 ? r.range(0.25, 0.4) : r.range(0.6, 0.75));
        pieces = [
          [{ n: X, d: at - gap, age: r.range(0.3, 0.7), set: 1, inner: true }],
          [{ n: mul(X, -1), d: -(at + gap), age: r.range(0.3, 0.7), set: 1, inner: true }],
        ];
      }
      const keepI = alt ? (X[2] > 0 ? 0 : 1) : X[0] * lit > 0 ? 1 : 0;
      pieces.forEach((pc, j) => {
        const ex = j === keepI ? 0 : 1,
          dr = drop + ex * h * r.range(0.12, 0.2) * (sp_.k ?? 1),
          bk = back + ex * M * r.range(0.08, 0.16) * (sp_.k ?? 1);
        const ageS = r.range(-0.15, 0.1) * (dr > 0 ? 1 : 0);
        const cc = cuts
          .map((q) => {
            if (q.bottom) return q;
            const up = sstep(0.4, 0.9, q.n[1]),
              sh = dr * up + bk * (1 - up) * r.range(0.5, 1.3);
            const n = sh > 0 ? jitter(q.n, r, 0.05) : q.n;
            return {
              ...q,
              n,
              d: q.d - sh + dot(n, c) - dot(q.n, c),
              age: q.scar ? q.age : clamp(q.age + ageS, 0.2, 1),
            };
          })
          .concat(slabC, pc);
        if (rank === top && !ex) {
          const sf = solid(cc, R);
          let hiP = null;
          for (const f of sf) for (const p of f.P) if (!hiP || p[1] > hiP[1]) hiP = p;
          if (hiP) {
            const o3 = norm([hiP[0] - c[0], 0, hiP[2] - c[2]]),
              s3 = pick(norm([o3[0], 0.9, o3[2]]), 0.6, 0.08);
            cc.push({ n: s3.n, d: dot(s3.n, hiP) - h * r.range(0.08, 0.14), age: r.range(0.4, 0.9), set: s3.set });
          }
        }
        const ff = solid(cc, R);
        if (ff.length >= 4 && ff.some((f) => f.P.some((p) => p[1] > g0 + h * 0.1))) out.push({ cuts: cc, faces: ff });
      });
    }
    return out.length ? out : [{ cuts, faces }];
  };
  const finish = ({ cuts, faces }, k, c, M, h, g0, x, z) => {
    const m = { ...k, faces, cuts, c, M, h, g0, small: !!k.small, x, z, chips: [] };
    if (!k.small)
      for (const f of faces) {
        if (f.bottom || f.n[2] < -0.3 || (depth > 0 && f.n[1] > 0.7)) continue;
        for (let j = 0; j < f.P.length; j++) {
          const a = f.P[j],
            b = f.P[(j + 1) % f.P.length],
            L = len(sub(b, a));
          if (L < e * 4 || r() < 0.72) continue;
          let s = r();
          const cnt = r.int(1, 4);
          for (let i = 0; i < cnt; i++) {
            s = (s + r.range(0.05, 0.3)) % 1;
            const p = mad(a, sub(b, a), s);
            if (p[1] < g0 + h * 0.15) continue;
            if (depth > 0 && faces.some((q) => q.n[1] > 0.7 && Math.abs(dot(q.n, p) - q.d) < M * 0.08)) continue;
            const R = clamp(M * (0.04 + 0.12 * r() ** 2) * (0.7 + dmgAt(p)), e * 2.5, M * 0.25);
            m.chips.push({ p, R, dep: R * r.range(0.35, 0.55), n: norm(sub(c, p)) });
          }
        }
      }
    masses.push(m);
    return m;
  };
  const scar = { age: 0.05, scar: true };
  if (one) {
    mass(0, 0, S * 0.52, S * 0.4, H, {
      split: { n: 2, top: 1, k: 0.8, x: true },
      dip: 0.35,
      cuts: [
        [0.6, 0.6, 0.8, 0.6, 0.6, 0.7, scar],
        [-0.8, 0.7, 0.2, -0.7, 0.55, 0.1, {}],
        [0.1, 0.8, -0.7, 0, 0.7, -0.7, {}],
      ],
    });
    if (o.companions !== false) {
      mass(S * 0.55, S * 0.2, S * 0.14, S * 0.12, H * 0.4, { small: true, age: 0.4, dip: 0.7, jit: 0.2 });
      mass(-S * 0.55, S * 0.25, S * 0.09, S * 0.08, H * 0.25, { small: true, dip: 0.7, jit: 0.2 });
    }
  } else {
    const W = hunt ? 0.85 : 1;
    const lean = [-F[0] * lit, F[1], F[2]];
    mass(S * 0.06, -S * 0.05, S * 0.46, S * 0.33, H, {
      corner: -0.35,
      age1: 0.9,
      age2: 0.75,
      dip: hunt ? 0.4 : 0.25,
      split: hunt ? { n: 2, top: 1, x: true, k: 1.1 } : { n: 3, top: 1, x: true, k: 0.8 },
      cuts: [
        [0.8, 0.4, 0.8, 0.78, 0.68, 0.78, scar],
        [-1, 0.45 + lean[1] * 0.2, lean[2] * 0.3, -0.85, 0.6, 0, { age: 0.8 }],
      ],
    });
    mass(-S * (hunt ? 0.36 : 0.42), S * 0.06, S * 0.24, S * 0.21, H * r.range(0.62, 0.72), {
      turn: -0.2,
      corner: 0.0,
      age: 0.95,
      dip: 0.3,
      split: hunt ? null : { n: 2, top: 1, k: 0.6 },
      cuts: [[1, 0.25, 0.1, 0.7, 0, 0, { age: 0.45 }]],
    });
    if (!hunt)
      mass(-S * 0.05, S * 0.24, S * 0.18, S * 0.13, H * 0.4, { turn: 0.2, corner: -0.2, age: 0.55, dip: 0.15 });
    const nf = hunt ? 3 : 9;
    for (let i = 0; i < nf; i++) {
      const f = S * (i === 0 ? (hunt ? 0.09 : 0.11) : 0.025 + 0.06 * r() ** 2.2),
        a = r.range(0.5, 1.3),
        d = S * r.range(0.3, 0.42) * W + f;
      mass(S * 0.08 + Math.sin(a) * d, Math.cos(a) * d * 0.75, f * 1.3, f, f * r.range(0.9, 1.3), {
        small: true,
        age: r.range(0.3, 0.8),
        turn: r.range(-0.5, 0.5),
        jit: 0.15,
        dip: r.range(0.35, 0.65),
      });
    }
    if (!hunt)
      for (let i = 0; i < 3; i++) {
        const f = S * (0.03 + 0.06 * r() ** 2);
        mass(-S * r.range(0.5, 0.7), S * r.range(0.05, 0.3), f * 1.3, f, f * 1.2, {
          small: true,
          turn: r.range(-0.5, 0.5),
          jit: 0.2,
        });
      }
  }
  const inside = (m, p, eps) => {
    for (const c of m.cuts) if (c.n[0] * p[0] + c.n[1] * p[1] + c.n[2] * p[2] - c.d > -eps) return false;
    return true;
  };
  const mesh = new Mesh(),
    pos = [],
    tri = [];
  const unit = S / 4;
  const U = Math.max(0.35, Math.sqrt(unit));
  for (const m of masses)
    for (const f of m.faces) {
      if (f.bottom) continue;
      const [oa, ob] = oct(f.n),
        nq = unoct(oa, ob),
        [T, B] = faceFrame(nq, G);
      const id = Math.floor(r() * 255) / 255;
      const P2 = f.P.map((p) => [dot(p, T), dot(p, B)]);
      let ar = 0;
      for (let i = 0; i < P2.length; i++) {
        const a = P2[i],
          b = P2[(i + 1) % P2.length];
        ar += a[0] * b[1] - b[0] * a[1];
      }
      if (ar < 0) P2.reverse();
      let u0 = 1e9,
        u1 = -1e9,
        v0 = 1e9,
        v1 = -1e9;
      for (const p of P2) {
        u0 = Math.min(u0, p[0]);
        u1 = Math.max(u1, p[0]);
        v0 = Math.min(v0, p[1]);
        v1 = Math.max(v1, p[1]);
      }
      const ext = Math.sqrt(f.A),
        off = dot(f.n, f.C),
        tn = dot(T, f.n),
        bn = dot(B, f.n),
        qn = dot(nq, f.n);
      const at3 = (u, v) => {
        const w = (off - u * tn - v * bn) / qn;
        return [T[0] * u + B[0] * v + nq[0] * w, T[1] * u + B[1] * v + nq[1] * w, T[2] * u + B[2] * v + nq[2] * w];
      };
      const E = P2.map((a, i) => {
        const b = P2[(i + 1) % P2.length],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
          nx = -(b[1] - a[1]) / l,
          ny = (b[0] - a[0]) / l;
        return [nx, ny, nx * a[0] + ny * a[1], a, b, l];
      });
      const edgeD = (u, v) => {
        let d = 1e9;
        for (const q of E) d = Math.min(d, q[0] * u + q[1] * v - q[2]);
        return d;
      };
      const back = f.n[2] < -0.55 && !o.round,
        hidden = f.n[1] < -0.5;
      let ee = e * (back || hidden ? 3 : m.small ? 1.2 : 1);
      ee = Math.max(ee, Math.max(u1 - u0, v1 - v0) / 90);
      const nu = Math.max(1, Math.ceil((u1 - u0) / ee)),
        nv = Math.max(1, Math.ceil((v1 - v0) / ee)),
        su = (u1 - u0) / nu,
        sv = (v1 - v0) / nv;
      let du = -T[1],
        dv = -B[1];
      const dl = Math.hypot(du, dv) || 1;
      du /= dl;
      dv /= dl;
      const steep = 1 - Math.abs(f.n[1]);
      const traces = sets
        .map((s) => {
          const a = dot(s, T),
            b = dot(s, B),
            l = Math.hypot(a, b);
          return l > 0.4 ? [a / l, b / l] : null;
        })
        .filter(Boolean);
      const rnd = () => {
        for (let t = 0; t < 20; t++) {
          const u = r.range(u0, u1),
            v = r.range(v0, v1);
          if (edgeD(u, v) > 0) return [u, v];
        }
        return [dot(f.C, T), dot(f.C, B)];
      };
      const detail = !back && !hidden && ext > ee * 5;
      const age = f.age ?? 0.7,
        fresh = 1 - age;
      const saw = clamp((F[0] * f.n[0] + F[2] * f.n[2]) * 1.4, -1, 1) * 0.8;
      const hold = depth > 0 ? sstep(0.3, 0.65, f.n[1]) : 0;
      const seams = hold > 0.5 && !f.inner && !f.chip && ext > ee * 10 ? m.cuts.filter((q) => q.inner) : [],
        seamW = Math.max(ee * 1.8, m.M * 0.09);
      const flakes = [],
        joints = [],
        streaks = [];
      if (detail) {
        const nF = Math.round(clamp(f.A / (0.12 * U * U), 1, 24));
        for (let i = 0; i < nF * 3 && flakes.length < nF; i++) {
          const [u, v] = rnd(),
            dm = dmgAt(at3(u, v)),
            nearE = 1 - sstep(0, ext * 0.2, edgeD(u, v));
          if (r() > 0.01 + dm * 0.9 + nearE * 0.08) continue;
          const R = Math.min(ext * 0.3, (0.06 + 0.4 * r() ** 2.5) * U * (0.7 + 0.6 * dm));
          if (R < ee * 1.5) continue;
          const pl = [],
            asp = r.range(1.5, 3);
          for (const t of traces)
            for (const sg of [1, -1])
              pl.push([t[0] * sg, t[1] * sg, R * r.range(0.5, 1.1) * mix(asp * 0.6, (1 / asp) * 1.3, Math.abs(t[1]))]);
          for (let k = pl.length; k < 6; k++) {
            const a = r() * 6.283;
            pl.push([Math.cos(a), Math.sin(a), R * r.range(0.6, 1.2) * (Math.abs(Math.cos(a)) * 0.8 + 0.5)]);
          }
          flakes.push({
            u,
            v,
            pl,
            R: R * 2.2,
            dep: R * r.range(0.08, 0.2),
            tu: r.gauss() * 0.08,
            tv: r.gauss() * 0.08,
            fr: r.range(0.4, 0.8),
          });
        }
        if (!m.small && steep > 0.4 && ext > T0 * 3 && r() < 0.75) {
          let at = null;
          for (let t = 0; t < 12; t++) {
            const [u, v] = rnd();
            if (dmgAt(at3(u, v)) > 0.5 || (t === 11 && f.scar)) {
              at = [u, v];
              break;
            }
          }
          let R = Math.min(ext * 0.28, T0 * 1.3),
            rot = r() * 6.283;
          for (let w = 0; at && w < 3 && R > ee * 2.5; w++) {
            const pl = [0, 1, 2].map((i) => {
              const a = rot + i * 2.094 + r.range(-0.35, 0.35);
              return [Math.cos(a), Math.sin(a), R * r.range(0.45, 0.65)];
            });
            flakes.push({
              u: at[0],
              v: at[1],
              pl,
              R: R * 2.4,
              dep: R * 0.3,
              wedge: true,
              tu: 0,
              tv: 0,
              fr: r.range(0.6, 0.9),
            });
            const j = r.range(-0.6, 0.6) * R;
            at = [at[0] - du * R * 0.9 - dv * j, at[1] - dv * R * 0.9 + du * j];
            R *= 0.65;
            rot += r.range(-0.5, 0.5);
          }
        }
        const nJ = f.scar ? 1 : Math.round(clamp(ext / (0.8 * U), 1, 2));
        for (let i = 0, t = 0; i < nJ && t < 30 && traces.length; t++) {
          const [u, v] = rnd(),
            dm = dmgAt(at3(u, v));
          if (r() > 0.06 + dm) continue;
          i++;
          const tr = traces[Math.floor(r() * traces.length)],
            L = ext * r.range(0.15, 0.35);
          joints.push({
            u,
            v,
            a: tr[0],
            b: tr[1],
            L,
            w: Math.max(ee * 1.2, r.range(0.015, 0.03) * U),
            dep: r.range(0.02, 0.04) * U,
            step: r.range(-0.015, 0.015) * U,
            kink: r.range(-0.15, 0.15),
            snow: hold > 0.2 && r() < 0.8 * hold,
          });
        }
        if (steep > 0.35 && age > 0.35) {
          const top = P2.map((p, i) => ({ p, i, h: -(p[0] * du + p[1] * dv) })).sort((a, b) => b.h - a.h);
          const src = [];
          for (const q of E) {
            if (q[0] * du + q[1] * dv < 0.3) continue;
            for (let s = 0.1; s < 1; s += 0.1) {
              const u = mix(q[3][0], q[4][0], s),
                v = mix(q[3][1], q[4][1], s);
              if (dmgAt(at3(u, v)) > 0.6 && src.every((w) => Math.hypot(w[0] - u, w[1] - v) > 0.25 * U))
                src.push([u, v]);
            }
            const ha = q[3][0] * du + q[3][1] * dv,
              hb = q[4][0] * du + q[4][1] * dv;
            if (q[5] > 0.3 * U && r() < 0.8) {
              const s = ha > hb ? 0.12 : 0.88;
              src.push([mix(q[3][0], q[4][0], s), mix(q[3][1], q[4][1], s)]);
            }
          }
          for (const j of joints) if (r() < 0.7) src.push([j.u, j.v]);
          if (!src.length && top.length) src.push(top[0].p);
          for (const [u, v] of src.slice(0, 3)) {
            const k = r.int(1, 2);
            for (let i = 0; i < k; i++)
              streaks.push({
                u: u - dv * (i - (k - 1) / 2) * 0.07 * U,
                v: v + du * (i - (k - 1) / 2) * 0.07 * U,
                L: ext * r.range(0.35, 1.1),
                w: Math.max(ee * 1.1, r.range(0.03, 0.09) * U),
                a: r.range(0.4, 0.85),
                ph: r() * 50,
              });
          }
        }
      }
      const near = back
        ? []
        : m.chips.filter((c) => Math.abs(dot(c.p, f.n) - off) < c.R && edgeD(dot(c.p, T), dot(c.p, B)) > -c.R);
      const map = new Map(),
        V = [],
        I = [],
        qz = 1 / (ee * 0.02);
      const vert = (u, v) => {
        const key = Math.round((u - u0) * qz) * 100000 + Math.round((v - v0) * qz);
        let i = map.get(key);
        if (i === undefined) {
          i = V.length / 2;
          V.push(u, v);
          map.set(key, i);
        }
        return i;
      };
      const gid = new Int32Array((nu + 1) * (nv + 1)).fill(-1);
      const gv = (i, j) => {
        const q = j * (nu + 1) + i;
        if (gid[q] < 0) gid[q] = vert(u0 + i * su, v0 + j * sv);
        return gid[q];
      };
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const a = u0 + i * su,
            b = v0 + j * sv;
          const cd = edgeD(a + su / 2, b + sv / 2),
            cr_ = (su + sv) * 0.5;
          if (cd < -cr_) continue;
          if (cd > cr_) {
            const p0 = gv(i, j),
              p1 = gv(i + 1, j),
              p2 = gv(i + 1, j + 1),
              p3 = gv(i, j + 1);
            I.push(p0, p1, p2, p0, p2, p3);
            continue;
          }
          let Q = [
            [a, b],
            [a + su, b],
            [a + su, b + sv],
            [a, b + sv],
          ];
          for (const q of E) {
            let out = 0;
            for (const p of Q) if (q[0] * p[0] + q[1] * p[1] - q[2] < 0) out++;
            if (out === 4) {
              Q = [];
              break;
            }
            if (!out) continue;
            const O = [];
            for (let k = 0; k < Q.length; k++) {
              const p = Q[k],
                w = Q[(k + 1) % Q.length],
                sp = q[0] * p[0] + q[1] * p[1] - q[2],
                sw = q[0] * w[0] + q[1] * w[1] - q[2];
              if (sp >= 0) O.push(p);
              if (sp >= 0 !== sw >= 0) {
                const t = sp / (sp - sw);
                O.push([p[0] + (w[0] - p[0]) * t, p[1] + (w[1] - p[1]) * t]);
              }
            }
            Q = O;
            if (Q.length < 3) break;
          }
          if (Q.length < 3) continue;
          const ids = Q.map((p) => vert(p[0], p[1]));
          for (let k = 1; k + 1 < ids.length; k++)
            if (ids[0] !== ids[k] && ids[k] !== ids[k + 1] && ids[0] !== ids[k + 1]) I.push(ids[0], ids[k], ids[k + 1]);
        }
      const others = masses.filter((o2) => o2 !== m && o2.cuts.every((c) => f.P.some((p) => dot(p, c.n) - c.d < 0)));
      const n = V.length / 2,
        P0 = new Float32Array(n * 3),
        P = new Float32Array(n * 3),
        A = new Float32Array(n * 6),
        keep = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const u = V[i * 2],
          v = V[i * 2 + 1],
          p = at3(u, v);
        let hid = p[1] - ground(p[0], p[2]) < -0.12 - ee;
        if (!hid)
          for (const o2 of others)
            if (inside(o2, p, ee * 1.5)) {
              hid = true;
              break;
            }
        P0[i * 3] = p[0];
        P0[i * 3 + 1] = p[1];
        P0[i * 3 + 2] = p[2];
        if (hid) {
          P[i * 3] = p[0];
          P[i * 3 + 1] = p[1];
          P[i * 3 + 2] = p[2];
          A[i * 6] = depth > 0 && p[1] < m.g0 ? 1 : 0;
          A[i * 6 + 1] = fresh;
          A[i * 6 + 2] = -0.3;
          continue;
        }
        const ed = Math.max(0, edgeD(u, v));
        const dm = dmgAt(p);
        let d = 0,
          cav = 0,
          cr = 0,
          fr = fresh,
          st = 0,
          js = 0;
        if (detail) {
          d += noise3((u / ext) * 1.5 + id * 90, (v / ext) * 1.5, 3.7) * ext * 0.012;
          if (!m.small) {
            const gn = dot(F, p),
              gs = dot(SA, p),
              gd = dot(DA, p);
            let T = T0,
              act = 1,
              amp = T0 * 0.2 * ((hunt ? 0.4 : 0.25) + 1.0 * dm);
            for (let o = 0; o < 3 && T > ee * 3; o++) {
              block(gn + 20, gs + 20, gd + 20, T, 7 + o * 101, saw);
              const e1 = sstep(0, ee * 1.2, BK.edge);
              d += (BK.v - 0.4) * amp * act * (0.4 + 0.6 * e1) - (1 - e1) * amp * 0.3 * act;
              if (o === 0 && hold > 0 && BK.open > 1 - 0.7 * hold)
                js = Math.max(js, 1 - sstep(ee * 0.3, ee * (0.9 + BK.meet * 0.8), BK.edge));
              if (o === 0 && Math.abs(dot(F, f.n)) < 0.8 && BK.open < 0.1 + 0.35 * dm)
                cr = Math.max(cr, (1 - sstep(0, ee * 0.8, BK.edge)) * act * 0.8);
              cav -= (1 - e1) * (0.08 + 0.2 * dm) * act;
              if (o === 0) fr = clamp(fr + (BK.id - 0.5) * 0.2 * dm);
              act *= BK.id < 0.15 + 0.7 * dm ? 1 : 0;
              if (!act) break;
              T *= 0.5;
              amp *= 0.6;
            }
          }
          for (const k of flakes) {
            const x = u - k.u,
              y = v - k.v;
            if (Math.abs(x) > k.R || Math.abs(y) > k.R) continue;
            let s = -1e9;
            for (const q of k.pl) s = Math.max(s, x * q[0] + y * q[1] - q[2]);
            if (s > ee) continue;
            if (k.wedge) {
              const w = clamp(-s / (k.R * 0.22));
              d = Math.min(d, -k.dep * w);
              fr = Math.max(fr, k.fr * sstep(0, ee, -s));
              cav -= 0.4 * w;
              continue;
            }
            const w = 1 - sstep(-ee * 0.8, ee * 0.4, s),
              dd = -(k.dep + k.tu * x + k.tv * y) * w;
            if (dd < d) d = Math.min(d, dd);
            else d += dd * 0.3;
            fr = Math.max(fr, k.fr * w);
            cav -= 0.35 * w * (1 - sstep(0, ee * 2.5, -s));
          }
          for (const k of joints) {
            const x = u - k.u,
              y = v - k.v,
              al = -x * k.b + y * k.a;
            if (Math.abs(al) > k.L) continue;
            const s = x * k.a + y * k.b - (al > 0 ? k.kink * al : 0),
              end = 1 - sstep(k.L * 0.5, k.L, Math.abs(al));
            const g = Math.max(0, 1 - Math.abs(s) / (k.w * (0.4 + 0.6 * end))) * end;
            d -= k.dep * g;
            d += k.step * sstep(-k.w, k.w, s) * end * (1 - sstep(0, ext * 0.4, Math.abs(s)));
            cr = Math.max(cr, sstep(0.2, 0.8, g) * 0.8);
            if (k.snow) js = Math.max(js, sstep(0.1, 0.6, g));
            cav -= 0.3 * (1 - sstep(0, k.w * 3, Math.abs(s))) * end;
          }
          d *= sstep(0, ee * 1.5, ed) * (1 - sstep(0.7, 0.85, f.n[1]) * (depth > 0 ? 0.9 : 0));
          for (const k of streaks) {
            const x = u - k.u,
              y = v - k.v,
              al = x * du + y * dv;
            if (al < -k.w || al > k.L) continue;
            const t = Math.max(0, al / k.L),
              ac = -x * dv + y * du + noise3(al / (0.4 * U), k.ph, 1.3) * k.w * 0.8;
            const w = k.w * (0.7 + 0.8 * t);
            st = Math.max(st, k.a * (1 - sstep(w * 0.3, w, Math.abs(ac))) * (1 - t) ** 0.8 * sstep(-k.w, 0, al));
          }
        }
        let px = p[0] + f.n[0] * d,
          py = p[1] + f.n[1] * d,
          pz = p[2] + f.n[2] * d;
        for (const c of near) {
          const dx = p[0] - c.p[0],
            dy = p[1] - c.p[1],
            dz = p[2] - c.p[2],
            q = (dx * dx + dy * dy + dz * dz) / (c.R * c.R);
          if (q >= 1) continue;
          const w = 1 - q;
          px += c.n[0] * c.dep * w;
          py += c.n[1] * c.dep * w;
          pz += c.n[2] * c.dep * w;
          fr = Math.max(fr, 0.6 * sstep(0, 0.3, w));
        }
        P[i * 3] = px;
        P[i * 3 + 1] = py;
        P[i * 3 + 2] = pz;
        const above = py - ground(px, pz);
        const bank = depth > 0 ? m.h * 0.12 + 0.03 * U + noise3(px / (0.8 * U), 2.2, pz / (0.8 * U)) * m.h * 0.12 : -1;
        let sn = depth > 0 ? clamp(0.5 + (bank - above) / Math.max(0.04, m.h * 0.12)) : 0;
        if (hold > 0)
          for (const q of seams) {
            const sd = q.d - dot(q.n, p);
            if (sd < seamW * 2)
              js = Math.max(
                js,
                (1 - sstep(seamW * 0.4, seamW * (1 + 0.6 * noise3(px / (0.4 * U), 3.3, pz / (0.4 * U))), sd)) * hold,
              );
          }
        if (js > 0) {
          sn = Math.max(
            sn,
            js * 0.85 * sstep(-0.5, 0.1, noise3(px / (0.5 * U), py / (0.5 * U) + seed, pz / (0.5 * U))),
          );
        }
        if (depth > 0 && f.n[1] > 0.6) {
          const q = 1 / (S * 0.12);
          sn = Math.max(
            sn,
            clamp(
              0.42 +
                (f.n[1] - 0.8) * 1.2 +
                noise3(px * q + seed, 8.1, pz * q) * 0.7 -
                (1 - sstep(0, S * 0.04, ed)) * 0.3,
            ),
          );
        }
        A.set(
          [sn, clamp(fr), clamp(cav + (d / (0.05 * U)) * 0.3, -1, 1), clamp(st * sstep(0.35, 0.7, age)), clamp(cr), dm],
          i * 6,
        );
        keep[i] = above < -0.12 ? 0 : 1;
      }
      const nt = I.length / 3,
        FN = new Float32Array(nt * 3),
        VN = new Float32Array(n * 3),
        live = [];
      for (let t = 0; t < nt; t++) {
        const a = I[t * 3],
          b = I[t * 3 + 1],
          c = I[t * 3 + 2];
        if (!keep[a] && !keep[b] && !keep[c]) continue;
        const ux = P[b * 3] - P[a * 3],
          uy = P[b * 3 + 1] - P[a * 3 + 1],
          uz = P[b * 3 + 2] - P[a * 3 + 2],
          vx = P[c * 3] - P[a * 3],
          vy = P[c * 3 + 1] - P[a * 3 + 1],
          vz = P[c * 3 + 2] - P[a * 3 + 2];
        const x = uy * vz - uz * vy,
          y = uz * vx - ux * vz,
          z = ux * vy - uy * vx;
        FN[t * 3] = x;
        FN[t * 3 + 1] = y;
        FN[t * 3 + 2] = z;
        for (const w of [a, b, c]) {
          VN[w * 3] += x;
          VN[w * 3 + 1] += y;
          VN[w * 3 + 2] += z;
        }
        live.push(t);
      }
      const out = new Int32Array(n).fill(-1),
        base = pos.length / 3;
      const emitV = (i, nx, ny, nz) => {
        const q = i * 6,
          k = mesh.vert(
            P[i * 3],
            P[i * 3 + 1],
            P[i * 3 + 2],
            nx,
            ny,
            nz,
            1,
            A[q],
            A[q + 1],
            A[q + 2],
            id,
            A[q + 3],
            A[q + 4],
            0,
          ),
          M_ = mesh.v.a;
        M_[k * VS + 14] = A[q + 5];
        M_[k * VS + 16] = oa;
        M_[k * VS + 17] = 10 + ob;
        return k;
      };
      for (let i = 0; i < n; i++) {
        const l = Math.hypot(VN[i * 3], VN[i * 3 + 1], VN[i * 3 + 2]);
        if (l > 0) {
          VN[i * 3] /= l;
          VN[i * 3 + 1] /= l;
          VN[i * 3 + 2] /= l;
        } else {
          VN[i * 3] = f.n[0];
          VN[i * 3 + 1] = f.n[1];
          VN[i * 3 + 2] = f.n[2];
        }
        pos.push(P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]);
      }
      for (const t of live) {
        const l = Math.hypot(FN[t * 3], FN[t * 3 + 1], FN[t * 3 + 2]) || 1,
          fx = FN[t * 3] / l,
          fy = FN[t * 3 + 1] / l,
          fz = FN[t * 3 + 2] / l,
          o3 = [];
        for (let k = 0; k < 3; k++) {
          const i = I[t * 3 + k];
          if (fx * VN[i * 3] + fy * VN[i * 3 + 1] + fz * VN[i * 3 + 2] < 0.8) o3.push(emitV(i, fx, fy, fz));
          else {
            if (out[i] < 0) out[i] = emitV(i, VN[i * 3], VN[i * 3 + 1], VN[i * 3 + 2]);
            o3.push(out[i]);
          }
          tri.push(base + i);
        }
        mesh.tri(o3[0], o3[1], o3[2]);
      }
    }
  return { mesh, pos: new Float32Array(pos), tri: new Uint32Array(tri), G };
}
