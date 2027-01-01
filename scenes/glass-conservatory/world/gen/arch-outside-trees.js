import {
  L,
  SITE,
  EYE,
  X,
  Mesh,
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
  noise,
  clearD,
  headroom,
  inSunShaft,
  topUnderShafts,
} from './arch-outside-core.js';
const GOLD = 2.39996;
const vary = (c, r, a) => {
  const v = (r() - 0.5) * 2 * a;
  return [c[0] * (1 + v * 1.1), c[1] * (1 + v * 0.9), c[2] * (1 + v * 0.3 + (r() - 0.5) * 0.15)];
};

function clump(k, lf, sprays, coreK, tone, o = {}) {
  const r = makeRng(170 + k),
    m = new Mesh(4096);
  m.wind = [0, 0, 0, 1];
  m.lf = lf;
  const dense = o.dense,
    dim = o.dim || 0,
    lobes = [[0.05, -0.02, 0, 0.4]];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283 + r(),
      d = r.range(0.22, 0.38) * (dense ? 0.8 : 1);
    lobes.push([r.range(-0.2, 0.12), Math.sin(a) * d * 0.85, Math.cos(a) * d * 1.1, r.range(0.2, 0.3)]);
  }
  const lim = (v) => {
    const l = len(v);
    return l > 0.76 ? scale(v, 0.76 / l) : v;
  };
  m.ex = [3, 0, r(), 0.05];
  for (const [bx, by, bz, br] of lobes)
    for (let i = 0; i < (o.fine ? 6 : o.cheap ? 6 : dense ? 10 : 7); i++) {
      const sp = br * (o.fine ? 0.42 : 0.35 * Math.min(coreK, 1.3)),
        c = [bx + 0.12, by + r.gauss() * sp, bz + r.gauss() * sp],
        sz = br * coreK * r.range(0.35, 0.6),
        a = r() * 6,
        tilt = r.range(-0.4, 0.4);
      m.col = scale(vary(tone, r, 0.2), 0.6);
      m.ao = Math.max(0.15, 0.42 - dim);
      if (o.fine) {
        const mid = m.v(c[0], c[1], c[2], -0.958, 0.287, 0),
          v = [];
        for (let j = 0; j < 6; j++) {
          const t = a + j * 1.047,
            q = sz * r.range(0.6, 1.15),
            zz = Math.cos(t) * q;
          v.push(m.v(c[0] + zz * tilt, c[1] + Math.sin(t) * q, c[2] + zz, -0.958, 0.287, 0));
        }
        for (let j = 0; j < 6; j++) m.tri(mid, v[j], v[(j + 1) % 6]);
        continue;
      }
      const v = [0, 1.57, 3.14, 4.71].map((t) => {
        const q = sz * r.range(0.8, 1.2),
          zz = Math.cos(a + t) * q;
        return m.v(c[0] + r.gauss() * 0.03 + zz * tilt, c[1] + Math.sin(a + t) * q, c[2] + zz, -0.958, 0.287, 0);
      });
      m.quad(v[0], v[3], v[2], v[1]);
    }
  for (let t = 0; t < sprays; t++) {
    const [bx, by, bz, br] = lobes[t % 5 === 0 ? 0 : 1 + (t % 6)];
    let d = r.onSphere();
    if (d[0] > 0.1) d = [-d[0] * 0.6, d[1], d[2]];
    const reach = dense ? 0.95 + 0.25 * r() : 0.8 + 0.55 * r() * (0.5 + noise(d[1] * 2 + k, d[2] * 2 + r() * 0.3));
    const c = lim(madd([bx, by, bz], d, br * reach)),
      out = norm(c),
      dir = norm(add(add(d, out), [0, 0.15, 0]));
    m.ex = [3, 0, r(), 0.1];
    m.ao = clamp(0.66 + (len(c) - 0.5) * 1.0 + d[1] * 0.15 + r.range(-0.12, 0.12) - dim, 0.45 - dim, 1 - dim);
    m.col = vary(tone, r, 0.22);
    const n = r.int(3, 6),
      sd = anyPerp(dir),
      sp = lf * 0.9;
    for (let l = 0; l < n; l++) {
      const q = madd(madd(c, rotateAxis(sd, dir, l * GOLD), sp * r()), dir, (l / n - 0.5) * lf * 1.6);
      const L2 = lf * r.range(0.7, 1.3),
        G = norm(add([-0.9, 0.7, 0], scale(r.onSphere(), 0.55)));
      let T = add(scale(rotateAxis(anyPerp(G), G, r() * 6.28), 0.8), dir);
      T = norm(madd(T, G, -dot(T, G)));
      const S = cross(G, T);
      const N = norm(madd(out, G, 0.4)),
        a = m.v(...madd(q, T, -L2 * 0.5), ...N, 0.5, 0),
        b = m.v(...madd(q, S, -L2 * 0.36), ...N, 0, 0.5),
        e = m.v(...madd(madd(q, T, L2 * 0.5), G, -L2 * 0.15), ...N, 0.5, 1);
      m.tri(a, b, e);
      if (l % 2 === 0) m.tri(a, e, m.v(...madd(q, S, L2 * 0.36), ...N, 1, 0.5));
    }
  }
  return m;
}
const TONES = [
  [0.026, 0.042, 0.014],
  [0.033, 0.046, 0.015],
  [0.021, 0.037, 0.019],
  [0.024, 0.037, 0.016],
  [0.022, 0.033, 0.014],
];

function eyeFor(x, z) {
  return [x > L.wx1 && z < L.wz1 ? mix(L.wx1 - 2.5, EYE[0], 0.4) : EYE[0], mix(clamp(z, L.wz0 + 5, L.z1 - 2), 2, 0.35)];
}
const toEye = (x, z) => {
  const e = eyeFor(x, z);
  return norm([e[0] - x, 0, e[1] - z]);
};
export class Woods {
  constructor(O, budget = 270000) {
    this.O = O;
    this.r = makeRng(99);
    this.bark = O.get('bark');
    this.left = budget;
    const bank = (name, ...a) => O.bank(name, 'leaf', clump(...a));
    this.K = [
      bank('leaves-0', 0, 0.105, 80, 0.8, TONES[0]),
      bank('leaves-1', 1, 0.11, 80, 0.8, TONES[1]),
      bank('leaves-2', 2, 0.1, 80, 0.8, TONES[2]),
      bank('leaves-3', 3, 0.09, 72, 0.8, TONES[3]),
      bank('leaves-4', 4, 0.15, 24, 1.4, TONES[4]),
      bank('leaves-5', 5, 0.16, 28, 1.2, scale(TONES[1], 0.85)),
      bank('leaves-dark', 6, 0.1, 60, 0.9, [0.016, 0.027, 0.012], { dim: 0.26 }),
    ];
    this.N = bank('leaves-near', 9, 0.075, 120, 0.7, TONES[0], { fine: 1 });
    this.Y = bank('evergreen', 8, 0.12, 50, 1.25, [0.017, 0.03, 0.013], { dense: 1 });
    this.B = bank('border', 10, 0.13, 26, 1.15, [0.019, 0.033, 0.013], { dense: 1, dim: 0.16, cheap: 1 });
  }
  put(k, c, s, sy = 1, sz, yaw) {
    const r = this.r;
    let B = typeof k === 'number' ? this.K[k] : k;
    const near = clearD(c[0], c[2]) - 0.6 * s;
    if (near < (B === this.B ? 0.3 : 0.8) || inSunShaft(c[0], c[1], c[2], (B === this.K[6] ? 0.75 : 0.7) * s))
      return false;
    const leaf = B.mesh.lf * s;
    if (B !== this.N && B !== this.B && c[2] < L.wz1 - 2 && near < 11 && leaf > 0.018 * (near + 3)) {
      const t = toEye(c[0], c[2]),
        side = [-t[2], 0, t[0]],
        n = s > 2.4 ? 2 : 1,
        q = Math.min(n === 1 ? s : s * 0.8, 2.6);
      for (let i = 0; i < n; i++) {
        const p = madd(c, side, (i - (n - 1) / 2) * s * 0.6);
        this.one(this.N, p, q, sy, sz, yaw);
      }
      return true;
    }
    if (B !== this.N && B !== this.B && B !== this.K[6] && c[2] > L.wz1 - 4 && near < 34) {
      const t = toEye(c[0], c[2]),
        side = [-t[2], 0, t[0]],
        kept = this.left;
      this.left -= B.mesh.tris;
      const after = this.left;
      const n = s > 3 ? 6 : s > 1.8 ? 4 : 2,
        q = s * (n === 6 ? 0.55 : n === 4 ? 0.66 : 0.85);
      for (let i = 0; i < n; i++) {
        const an = i * 2.39996 + c[0],
          rr = Math.sqrt((i + 0.5) / n) * s * 0.5;
        this.one(this.N, madd(madd(c, side, Math.cos(an) * rr), [0, 1, 0], Math.sin(an) * rr * sy), q, 1, 1.1, yaw);
      }
      this.left = after;
      return true;
    }
    if (B !== this.K[6] && near < 18 && leaf > Math.max(0.3, 0.022 * (near + 3))) B = this.K[near < 14 ? 0 : 3];
    this.one(B, c, s, sy, sz, yaw);
    return true;
  }
  one(B, c, s, sy, sz, yaw) {
    const r = this.r,
      e = eyeFor(c[0], c[2]);
    this.left -= B.mesh.tris;
    B.list.push({
      xf: X.trs(c, (yaw ?? -Math.atan2(c[2] - e[1], c[0] - e[0])) + r.range(-0.3, 0.3), [
        s,
        s * sy,
        s * (sz ?? r.range(1, 1.25)),
      ]),
      p: [r(), B === this.K[6] ? 0.3 + r() * 0.5 : r(), 0, 0],
    });
  }
  limb(pts, r0, r1, seg = 4) {
    const m = this.bark,
      n = pts.length - 1,
      b = m.n;
    let N = anyPerp(norm(sub(pts[1], pts[0]))),
      run = 0;
    m.col = [0.018, 0.017, 0.014];
    m.ex = [0, 0, 0, 0.4];
    m.ao = 0.5;
    for (let i = 0; i <= n; i++) {
      const T = norm(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
      N = norm(madd(N, T, -dot(N, T)));
      const B = cross(T, N),
        rr = mix(r0, r1, i / n);
      if (i) run += len(sub(pts[i], pts[i - 1]));
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * 6.2832,
          d = add(scale(N, Math.cos(a)), scale(B, Math.sin(a)));
        m.vp(madd(pts[i], d, rr), d, (k / seg) * 6.28 * rr, run);
      }
    }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < seg; k++) {
        const a = b + i * (seg + 1) + k;
        m.quad(a, a + 1, a + seg + 2, a + seg + 1);
      }
  }
  fit(x, z, h, w) {
    if (x > L.wx0 - 3 && x < L.wx1 + 4 && z > SITE.gz - 0.3 && z < L.z1 + 4) return 0;
    if (clearD(x, z) < w * 0.6 + 3) return 0;
    const cap = Math.min(headroom(x, z, w * 0.5), topUnderShafts(x, z, w * 0.6 + 1)) - this.O.H(x, z) - w * 0.3;
    return cap < h * 0.6 ? 0 : Math.min(h, cap);
  }
  crown(x, z, h, w) {
    this.O.sh.blob(x, z, h * 0.65, w * 1.1, h * 0.3, 0.8);
  }
  tree(x, z, h, w, tier = 0, limbs = 4, amt = 3) {
    const r = this.r,
      h0 = h;
    h = this.fit(x, z, h, w);
    if (!h || this.left < 0) return false;
    w *= Math.max(0.8, h / h0);
    const g = this.O.H(x, z),
      k = [r.int(0, 2), 3, 5][tier],
      fork = [x + r.gauss() * 0.4, g + h * r.range(0.3, 0.42), z + r.gauss() * 0.4];
    if (tier < 2)
      this.limb(
        [[x, g - 0.6, z], mix3([x, g, z], fork, 0.5), madd(fork, [0, 1, 0], h * 0.1)],
        h * 0.017,
        h * 0.006,
        tier ? 4 : 5,
      );
    const toH = toEye(x, z),
      a0 = r() * 6;
    for (let i = 0; i <= limbs; i++) {
      const a = a0 + (i / limbs) * 6.283 + r(),
        top = i === limbs,
        rr = top ? w * 0.2 : w * r.range(0.55, 1.1);
      const e = [fork[0] + Math.cos(a) * rr, g + h * (top ? 0.92 : r.range(0.55, 0.85)), fork[2] + Math.sin(a) * rr];
      if (dot(sub(e, fork), toH) < -w * 0.5) continue;
      if (i % 2 === 0 && !top && tier < 2)
        this.limb([fork, add(mix3(fork, e, 0.45), [0, h * 0.04, 0]), mix3(fork, e, 0.85)], h * 0.009, h * 0.003, 3);
      const n = tier === 0 ? amt : tier === 1 ? 2 : 1,
        sp = w * (tier > 1 ? 0.35 : 0.45);
      for (let j = 0; j < n; j++) {
        const u = j / n,
          o = r.onSphere();
        const s =
          tier === 0
            ? r.range(1.7, 2.6) * (j < 2 ? 1.1 : 0.9 - u * 0.3)
            : tier === 1
              ? clamp(w * 0.68, 3.2, 4.6) * r.range(0.9, 1.1) * (j < 2 ? 1.1 : 0.85)
              : clamp(w * 0.8, 4.5, 7.5) * r.range(0.85, 1.1);
        this.put(k, [e[0] + o[0] * sp, e[1] + (o[1] - 0.2) * sp * 0.7, e[2] + o[2] * sp], s, r.range(0.7, 1.05));
      }
    }
    if (tier > 1) this.put(k, [fork[0], g + h * 0.6, fork[2]], clamp(w * 1.05, 5, 8), 0.95);
    else
      for (let j = 0; j < (tier ? 1 : 2); j++)
        this.put(
          tier || j ? 6 : 3,
          madd([fork[0], g + h * (0.62 + j * 0.13), fork[2]], toH, -1.2),
          clamp(w * 0.85, 2, 6),
        );
    this.crown(x, z, h, w);
    return true;
  }
  nearTree(x, z, h, w) {
    const r = this.r;
    h = this.fit(x, z, h, w);
    if (!h) return false;
    const g = this.O.H(x, z),
      fork = [x + 0.2, g + h * 0.36, z],
      toH = toEye(x, z),
      a0 = r() * 6;
    this.limb(
      [[x, g - 0.5, z], [x, g + 1, z], mix3([x, g + 1, z], fork, 0.6), fork, [fork[0], fork[1] + h * 0.12, z]],
      h * 0.02,
      h * 0.006,
      7,
    );
    for (let i = 0; i <= 5; i++) {
      const a = a0 + (i / 5) * 6.283 + r() * 0.8,
        rr = i === 5 ? 0.3 : w * r.range(0.6, 1);
      const e = [fork[0] + Math.cos(a) * rr, g + h * (i === 5 ? 0.92 : r.range(0.55, 0.82)), z + Math.sin(a) * rr];
      this.limb([fork, add(mix3(fork, e, 0.5), [0, 0.4, 0]), e], h * 0.01, h * 0.003, 4);
      if (dot(sub(e, fork), toH) < -w * 0.5) continue;
      for (let j = 0; j < 3; j++) {
        const o = r.onSphere();
        this.put(
          this.N,
          [e[0] + o[0] * w * 0.45, e[1] + (o[1] - 0.2) * w * 0.32, e[2] + o[2] * w * 0.45],
          j < 2 ? r.range(1.9, 2.4) : r.range(1.3, 1.8),
          r.range(0.75, 1),
        );
      }
    }
    this.crown(x, z, h, w);
    return true;
  }
  oak(x, z, h) {
    const r = this.r,
      w = h * 0.55,
      g = this.O.H(x, z);
    h = this.fit(x, z, h, w);
    if (!h) return false;
    const fork = [x + r.gauss() * 0.5, g + h * 0.27, z + r.gauss() * 0.5],
      toH = toEye(x, z),
      a0 = Math.atan2(toH[2], toH[0]) + 1.57;
    this.limb(
      [[x, g - 0.8, z], [x, g + 0.6, z], mix3([x, g + 0.6, z], fork, 0.5), fork, [fork[0], fork[1] + 1.5, fork[2]]],
      h * 0.045,
      h * 0.02,
      7,
    );
    [
      [0, 1.0, 0.45],
      [3.0, 0.85, 0.52],
      [1.4, 0.6, 0.58],
      [4.7, 0.65, 0.6],
      [0.5, 0.6, 0.76],
      [3.6, 0.5, 0.8],
      [2, 0.12, 0.9],
    ].forEach(([da, rd, hh], i) => {
      const a = a0 + da + r.range(-0.3, 0.3),
        q = w * rd * r.range(0.8, 1.0),
        e = [fork[0] + Math.cos(a) * q, g + h * (hh + r.range(-0.04, 0.04)), fork[2] + Math.sin(a) * q];
      this.limb(
        [
          fork,
          add(mix3(fork, e, 0.4), [r.gauss() * 0.4, h * 0.08, r.gauss() * 0.4]),
          add(mix3(fork, e, 0.75), [r.gauss() * 0.4, h * 0.02, r.gauss() * 0.4]),
          e,
        ],
        h * 0.02,
        h * 0.004,
        5,
      );
      for (let j = 0; j < 4; j++) {
        const o = r.onSphere(),
          sp = w * 0.26;
        this.put(
          i % 3 === 2 ? 2 : 0,
          [e[0] + o[0] * sp, e[1] + o[1] * sp * 0.6, e[2] + o[2] * sp],
          clamp(w * 0.4, 2.6, 3.4) * r.range(0.85, 1.1),
          r.range(0.75, 0.95),
        );
      }
      this.put(3, madd(e, toH, -1.2), w * 0.6, 0.85);
    });
    this.crown(x, z, h, w);
    return true;
  }
  screen(o, a0, a1, near, top, s = 5) {
    const r = this.r,
      D = Math.PI / 180;
    for (let az = a0; az < a1; az += 4.2) {
      const A = (az + r.range(-1.5, 1.5)) * D,
        f = [Math.sin(A), 0, -Math.cos(A)],
        crest = top(az) + r.range(-2.5, 2.5),
        front = r() < 0.5;
      for (let el = 4; el < crest; el += 3.6)
        for (let k = 0; k < 6; k++) {
          const d = near + el * 0.6 + k * 4 + r() * 2,
            x = o[0] + f[0] * d,
            z = o[2] + f[2] * d,
            q = s * (1 + k * 0.06) * r.range(0.85, 1.1) * (el + 4 > crest ? 0.8 : 1);
          if (clearD(x, z) < 15 || (x < L.wx1 + 6 && z > SITE.gz - 4)) continue;
          const y = Math.max(this.O.H(x, z) + q * 0.3, o[1] + Math.tan((el + r()) * D) * d);
          if (
            this.put(front && el + 5 > crest ? 3 : 6, [x, y, z], q, r.range(0.9, 1.05), 1.15, -Math.atan2(f[2], f[0]))
          ) {
            if (el === 5) this.crown(x, z, y * 2, q);
            break;
          }
        }
    }
  }
  scrub(a, b, top, o = {}) {
    const r = this.r,
      D = Math.hypot(b[0] - a[0], b[1] - a[1]),
      step = o.step ?? (o.deep ? 5 : 3.5),
      bank = o.deep ? 5 : 4;
    for (let s = r() * step * 0.4; s < D; s += step * r.range(0.8, 1.2)) {
      if (this.left < 0) break;
      const u = s / D,
        x = mix(a[0], b[0], u) + r.gauss() * 0.7,
        z = mix(a[1], b[1], u) + r.gauss() * 0.7;
      const g = this.O.H(x, z),
        H = Math.min(
          top * (0.7 + 0.7 * noise(s * 0.12, a[0] + a[1])),
          Math.min(headroom(x, z), topUnderShafts(x, z, 3)) - g,
        ),
        K = o.deep ? 1.5 : 1.05,
        dy = 2.7 * K;
      for (let y = 0.8 * K; y < H; y += dy)
        this.put(bank, [x + r.gauss() * 0.5, g + y + r() * 0.6, z + r.gauss() * 0.5], r.range(3.7, 4.5) * K);
      if (!o.cheap)
        this.put(o.deep ? 5 : 3, [x + r.gauss() * 0.5, g + H - 0.4, z + r.gauss() * 0.6], r.range(2.8, 3.6) * K, 0.85);
      this.O.sh.blob(x, z, H * 0.5, 3 * K, H * 0.5, 0.7);
      for (let i = 0; i < (o.fine || 0); i++)
        this.put(
          r.int(0, 2),
          madd([x + r.gauss() * 0.6, g + r.range(1.4, Math.max(1.8, H)), z + r.gauss() * 0.6], toEye(x, z), 2.2),
          r.range(1.7, 2.6),
          0.85,
        );
    }
  }
  row(a, b, gap, h0, h1, tier, o = {}) {
    const r = this.r,
      D = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = r() * gap * 0.5; s < D; s += gap * r.range(0.8, 1.25)) {
      const u = s / D,
        j = o.jit ?? 2,
        x = mix(a[0], b[0], u) + r.range(-j, j),
        z = mix(a[1], b[1], u) + r.range(-j, j);
      const h = mix(h0, h1, r());
      this.tree(x, z, h, h * r.range(0.32, 0.4), tier, 4, o.amt ?? 3);
    }
  }
  thicket(x, z, R, h, bank = this.Y, n = 5) {
    const r = this.r;
    for (let i = 0; i < n; i++) {
      const a = i * GOLD + r(),
        d = i ? R * r.range(0.4, 0.8) : 0,
        q = h * (1 - (0.4 * d) / R) * r.range(0.85, 1.15),
        px = x + Math.cos(a) * d,
        pz = z + Math.sin(a) * d;
      const s = Math.max(q * 1.25, R * 0.65),
        sy = clamp(q / s, 0.6, 1.1);
      this.put(typeof bank === 'function' ? bank(i) : bank, [px, this.O.H(px, pz) + s * sy * 0.22, pz], s, sy);
    }
    this.O.sh.blob(x, z, h * 0.45, R, h * 0.45, 0.75);
  }
  border(f, length, h = 0.7) {
    const r = this.r;
    for (let s = 0; s < length; s += (h + 0.2) * r.range(0.75, 0.95)) {
      const u = s / length,
        [x, z] = f(u),
        g = this.O.H(x, z);
      const q = h * (0.55 + 1.0 * noise(s * 0.45, 7.7, 4)) * (0.6 + 0.4 * ss(0, 1.5, Math.min(s, length - s))),
        sz = Math.max(0.95 * (q + 0.3), 0.9),
        sy = clamp((q * 1.05) / sz, 0.7, 1.2);
      this.put(
        this.B,
        [x + r.gauss() * 0.22, g + sz * sy * 0.12, z + r.gauss() * 0.22],
        sz,
        sy,
        1.3,
        -Math.atan2(z - clamp(z, L.wz0 + 4, L.z1), x + 1 - clamp(x, L.x0 + 2, 0)),
      );
      this.O.sh.blob(x, z, q * 0.4, sz * 0.6, q * 0.4, 0.6);
    }
  }
}
