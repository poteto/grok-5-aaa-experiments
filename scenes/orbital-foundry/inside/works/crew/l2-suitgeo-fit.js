import '../../join-share/files.js';
import * as SK from './skel.js';
import { fittings } from './gear/fittings.js';
import { buildHelmet } from './gear/helmet.js';
import { loadBody, body } from './gear/fit.js';
import { Kit, sub, cross, len, norm, lerp, clamp, ss, TAU, frame, spline, rrect } from './gear/geo.js';
const P = Kit.prototype,
  NAMES = ['n', 'grid', 'lathe', 'cyl', 'ring', 'ball', 'box', 'slab', 'prism', 'sweep'],
  O = Object.fromEntries(NAMES.map((k) => [k, P[k]])),
  raw = (K, k, ...a) => O[k].apply(K, a);
function recapture(build, q, hook, names2) {
  let depth = 0;
  const ids = new Map(),
    wrap = (k) =>
      function (...a) {
        if (depth) return raw(this, k, ...a);
        depth++;
        try {
          names2 && !ids.has(this) && ids.set(this, names2[ids.size] || '');
          const c = { K: this, k, m: a[0], a, name: ids.get(this), orig: () => denser(this, k, a, q) };
          hook(c) || c.orig();
        } finally {
          depth--;
        }
        return this;
      };
  for (const k of NAMES) P[k] = wrap(k);
  P.n = function (k, min = 4) {
    return this.lod ? O.n.call(this, k, min) : Math.max(min, Math.round(k * q));
  };
  try {
    return build();
  } finally {
    Object.assign(P, O);
  }
}
const seg = (s, r, q) =>
  s === 6 ? 6 : Math.min(128, Math.max(s, Math.round(clamp((r * TAU) / 0.003, 16, Math.max(s * 1.5, 48)))));
function denser(K, k, a, q) {
  const [m, F] = a;
  if (k === 'cyl') {
    const [, , r, h0, h1, o = {}] = a;
    return turned(K, m, F, r, h0, h1, { ...o, seg: seg(o.seg ?? 32, r, q) });
  }
  if (k === 'ring') {
    const [, , r0, r1, h0, h1, o = {}] = a;
    return raw(K, k, m, F, r0, r1, h0, h1, { ...o, seg: seg(o.seg ?? 32, r1, q) });
  }
  if (k === 'lathe') {
    const [, , prof, o = {}] = a,
      r = Math.max(...prof.map((p) => p[0]));
    return raw(K, k, m, F, prof, { ...o, seg: o.mod ? o.seg : seg(o.seg ?? 32, r, q) });
  }
  if (k === 'ball') {
    const [, , r, o = {}] = a;
    return raw(K, k, m, F, r, { ...o, seg: (o.seg ?? 20) * 2, k: (o.k ?? 10) * 2 });
  }
  if (k === 'slab') {
    const [, , hw, hh, rc, z0, z1, b, o = {}] = a;
    return raw(K, k, m, F, hw, hh, rc, z0, z1, b, { ...o, k: 8 });
  }
  if (k === 'sweep') {
    const [, path, sec, o = {}] = a,
      fine = path.length > 4 && path.length < 30 ? spline(path, 2, !!o.closed) : path;
    return raw(K, k, m, fine, sec, typeof sec == 'number' ? { ...o, k: 14 } : o);
  }
  return raw(K, k, ...a);
}
function turned(K, m, F, r, h0, h1, o = {}) {
  const c = Math.min(o.c ?? r * 0.12, (h1 - h0) * 0.4, r * 0.4),
    r1 = o.r1 ?? r,
    s = o.seg ?? 32;
  if (s === 6)
    return raw(
      K,
      'lathe',
      m,
      F,
      [
        [0, h0],
        [r, h0],
        [r, h1 - c * 1.4],
        [r * 0.86, h1],
        [0, h1],
      ],
      { ...o, seg: 6, crease: 30 },
    );
  const prof = o.cap0 === !1 ? [] : [[0, h0]];
  return (
    prof.push(
      [r - c, h0],
      [r - c * 0.3, h0 + c * 0.3],
      [r, h0 + c],
      [r1, h1 - c],
      [r1 - c * 0.3, h1 - c * 0.3],
      [r1 - c, h1],
    ),
    o.cap1 !== !1 && prof.push([0, h1]),
    raw(K, 'lathe', m, F, prof, { ...o, seg: s, crease: 50 })
  );
}
const lathe = (K, m, F, prof, o) => raw(K, 'lathe', m, F, prof, o);
function knurl(K, m, F, r, h0, h1, n, depth, o = {}) {
  const per = o.per ?? 4,
    c = Math.min(depth * 1.5, (h1 - h0) * 0.25),
    sx = o.sx ?? 1,
    sy = o.sy ?? 1,
    rows = [
      [h0, -c, 0],
      [h0 + c, 0, 1],
      [h1 - c, 0, 1],
      [h1, -c, 0],
    ],
    tooth = (i) => {
      const t = (i % per) / per;
      return per === 4 ? [0, 0, 1, 1][i % 4] : Math.min(1, Math.max(0, 1.6 * Math.abs(t * 2 - 1) - 0.3));
    },
    cut = o.cut || (() => 1);
  raw(
    K,
    'grid',
    m,
    n * per,
    rows.length - 1,
    (u, v, i, j) => {
      const a = u * TAU,
        [h, off, k] = rows[j],
        rr = r + off - depth * tooth(i) * k * cut(a);
      return F.p(Math.cos(a) * rr * sx, Math.sin(a) * rr * sy, h);
    },
    {
      cu: !0,
      uv: o.uv ? (u, v, p, i, j) => o.uv(u * TAU, rows[j][0]) : (u, v, p, i, j) => [u * TAU * r, rows[j][0] - h0],
      ao: (u, v, p, i, j) => 1 - 0.35 * tooth(i) * rows[j][2] * cut(u * TAU),
    },
  );
}
function thread(K, m, F, r, h0, h1, pitch, depth, s = 32) {
  const nv = Math.max(4, Math.round(((h1 - h0) / pitch) * 4));
  raw(
    K,
    'grid',
    m,
    s,
    nv,
    (u, v) => {
      const a = u * TAU,
        h = lerp(h0, h1, v),
        t = ((h - h0) / pitch - u) % 1,
        w = 1 - Math.abs(((t + 1) % 1) * 2 - 1),
        rr = r - depth * (1 - w) * ss(0, 0.15, Math.min(v, 1 - v)) - depth * 0.5 * (1 - ss(0, 0.1, Math.min(v, 1 - v)));
      return F.p(Math.cos(a) * rr, Math.sin(a) * rr, h);
    },
    { cu: !0 },
  );
}
function screw(K, F, r, m = 'steel', dark = m) {
  const h = r * 0.6;
  (raw(
    K,
    'lathe',
    m,
    F,
    [
      [r * 1.35, -0.001],
      [r * 1.35, h * 0.15],
      [r, h * 0.2],
      [r, h * 0.8],
      [r * 0.85, h],
      [r * 0.5, h],
    ],
    { seg: 14, crease: 35 },
  ),
    raw(
      K,
      'lathe',
      dark,
      F,
      [
        [r * 0.52, h],
        [r * 0.45, h * 0.45],
        [0, h * 0.45],
      ],
      { seg: 6, crease: 30, ao: 0.4 },
    ));
}
const rbox = (K, ...a) => raw(K, 'box', ...a),
  slab = (K, m, F, hw, hh, rc, z0, z1, b = 0.002, o = {}) =>
    raw(K, 'slab', m, F, hw, hh, rc, z0, z1, b, { k: 8, ...o }),
  sweep = (K, m, path, sec, o) => raw(K, 'sweep', m, path, sec, o),
  grid = (K, ...a) => raw(K, 'grid', ...a),
  ring = (K, ...a) => raw(K, 'ring', ...a);
function finish(K, name, keep) {
  for (const m of [...K.b.keys()]) keep && !keep(m) && K.b.delete(m);
  const M = K.mesh(name, (m) => m);
  return (delete M.weights, (M.edges = M.mask), M);
}
function kitNames(build) {
  const order = [],
    into = new Map(),
    merge = P.merge;
  for (const k of NAMES)
    k !== 'n' &&
      (P[k] = function () {
        return (order.includes(this) || order.push(this), this);
      });
  P.merge = function (o) {
    return (into.set(o, this), this);
  };
  let list;
  try {
    list = build();
  } finally {
    (Object.assign(P, O), (P.merge = merge));
  }
  const name = new Map(list.map((e) => [e.K, e.name]));
  return order.map((K) => {
    for (; into.has(K);) K = into.get(K);
    return name.get(K) || '';
  });
}
await loadBody();
const FIXN = 'x13clip-in-suit-gear',
  here = new URL('./gear/index.js', import.meta.url),
  hasFix =
    here.protocol === 'file:' ||
    (await fetch(here)
      .then((r) => r.text())
      .then(
        (t) => t.includes(FIXN),
        () => !1,
      )),
  FIX = hasFix ? await import(new URL(`./${FIXN}.js`, import.meta.url).href).catch(() => null) : null,
  is = (a, b) => Math.abs(a - b) < 1e-6,
  around = (F, n, r, h, f, a0 = 0) => {
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU;
      f(F.at(Math.cos(a) * r, Math.sin(a) * r, h), a, i);
    }
  };
function knob(K, m, F, r, h0, h1, n, core = m) {
  const d = Math.min(9e-4, r * 0.11),
    c = r * 0.1;
  (lathe(
    K,
    m,
    F,
    [
      [r * 0.8, h0],
      [r - c, h0],
      [r - d * 0.5, h0 + c],
      [r - d, h0 + c * 1.2],
      [r - d, h1 - c * 1.2],
      [r - c * 0.4, h1 - c * 0.6],
      [r - c, h1],
      [r * 0.62, h1],
      [r * 0.55, h1 - c],
      [0, h1 - c],
    ],
    { seg: 40, crease: 40 },
  ),
    knurl(K, m, F, r, h0 + c, h1 - c, n, d),
    turned(K, core, F, r * 0.4, h1 - c * 1.2, h1 - c * 0.2, { seg: 6, c: r * 0.06, cap0: !1 }));
}
function connector(K, m, F, r, h0, h1, ins = 'dark', pin = 'steel') {
  const H = h1 - h0;
  (turned(K, m, F, r, h0, h0 + H * 0.4, { seg: 6, c: r * 0.1, cap0: !1 }),
    thread(K, m, F, r * 0.8, h0 + H * 0.35, h1 - H * 0.1, Math.max(0.0012, H * 0.16), r * 0.08, 28),
    lathe(
      K,
      m,
      F,
      [
        [r * 0.78, h1 - H * 0.12],
        [r * 0.74, h1],
        [r * 0.6, h1],
        [r * 0.58, h1 - H * 0.3],
      ],
      { seg: 28 },
    ),
    lathe(
      K,
      ins,
      F,
      [
        [r * 0.6, h1 - H * 0.28],
        [0, h1 - H * 0.28],
      ],
      { seg: 20, ao: 0.6 },
    ),
    around(F, 5, r * 0.33, h1 - H * 0.3, (G) => turned(K, pin, G, r * 0.08, 0, H * 0.24, { seg: 8, cap0: !1 })));
}
const smallScrew = (c, dark) => {
    if (c.k === 'cyl' && c.m === 'steel' && c.a[2] < 0.003 && is(c.a[3], -0.001))
      return (screw(c.K, c.a[1], c.a[2], 'steel', dark), !0);
  },
  HOOKS = {
    chest(c) {
      const { K, k, m, a } = c,
        F = a[1];
      if (smallScrew(c, 'dark')) return !0;
      if (k === 'ring' && m === 'metal') {
        const [, , r0, r1, h0, h1] = a;
        return (
          lathe(
            K,
            m,
            F,
            [
              [r0, h0],
              [r1 - 0.001, h0],
              [r1 - 0.001, h1 - 0.0015],
              [r1 - 6e-4, h1 - 8e-4],
              [r1 - 0.0014, h1],
              [r0 + 8e-4, h1],
              [r0, h1 - 0.001],
              [r0, h0],
            ],
            { seg: 72 },
          ),
          knurl(K, m, F, r1, 5e-4, h1 - 0.0012, 48, 9e-4),
          !0
        );
      }
      if (k === 'grid' && m === 'dial') {
        c.orig();
        const o = a[3](0, 0),
          x = norm(sub(a[3](0, 1), o)),
          y = norm(sub(a[3](0.25, 1), o)),
          G = frame(o, cross(x, y), y),
          r = len(sub(a[3](0, 1), o));
        for (let i = 0; i <= 10; i++) {
          const t = ((225 - i * 27) * Math.PI) / 180,
            L = i % 5 ? 0.0014 : 0.0024;
          rbox(
            K,
            'dark',
            G.at(Math.cos(t) * (r - 0.004), Math.sin(t) * (r - 0.004), 2e-4).rot('z', t),
            L,
            5e-4,
            5e-4,
            2e-4,
          );
        }
        return (
          rbox(K, 'dark', G.at(0, 0, 8e-4).rot('z', 1.1).at(0.004, 0, 0), 0.008, 7e-4, 4e-4, 2e-4),
          turned(K, 'steel', G, 0.0022, 0, 0.0018, { seg: 16 }),
          !0
        );
      }
      if (k === 'box' && m === 'metal') {
        const [, , hx, hy, hz] = a,
          P2 = spline(
            [
              [0, -hy, -hz],
              [0, -hy, hz * 0.5],
              [0, -hy * 0.7, hz],
              [0, hy * 0.7, hz],
              [0, hy, hz * 0.5],
              [0, hy, -hz],
            ].map((p) => F.p(...p)),
            5,
          );
        sweep(K, m, P2, hx * 1.15, { k: 12, up: F.x });
        for (const s of [-1, 1]) turned(K, m, F.at(0, s * hy, -hz + 0.001), hx * 1.9, 0, 0.0025, { seg: 14, cap0: !1 });
        return !0;
      }
      if (k === 'cyl' && m === 'dark')
        return (
          turned(K, 'steel', F, a[2] * 1.15, a[3], a[4] - 8e-4, { seg: 6, c: 5e-4, cap0: !1 }),
          lathe(
            K,
            m,
            F,
            [
              [a[2] * 0.8, a[4] - 0.001],
              [a[2] * 0.7, a[4] + 0.001],
              [a[2] * 0.45, a[4] + 0.0015],
              [0, a[4] + 0.0015],
            ],
            { seg: 20 },
          ),
          !0
        );
      if (k === 'sweep') {
        const [p, q] = a[1],
          L = len(sub(q, p)),
          G = frame(p, sub(q, p)),
          r = a[2];
        return (
          lathe(
            K,
            m,
            G,
            [
              [r * 0.7, 0],
              [r * 0.6, L * 0.4],
              [r * 1.05, L * 0.85],
              [r * 1.05, L],
              [r * 0.7, L + r * 0.6],
              [0, L + r * 0.8],
            ],
            { seg: 20, crease: 60 },
          ),
          !0
        );
      }
      if (k === 'cyl' && m === 'anodG') return (knob(K, m, F, ...a.slice(2, 5), 20, 'steel'), !0);
      if (k === 'cyl' && m === 'anodB2') return (knob(K, m, F, ...a.slice(2, 5), 24, 'steel'), !0);
      if (k === 'cyl' && m === 'steel') return (connector(K, m, F, a[2], a[3] - 0.001, a[4] + 5e-4), !0);
    },
    umbilical(c) {
      const { K, k, m, a } = c,
        F = a[1];
      if (smallScrew(c, 'steel')) return !0;
      if (k === 'lathe' && m === 'anodB2') {
        const p = a[2],
          r = p[1][0] + 5e-4;
        return (
          lathe(
            K,
            m,
            F,
            [
              [p[0][0], p[0][1]],
              [r - 0.0012, p[1][1]],
              [r - 0.0012, p[2][1]],
              [p[3][0], p[3][1]],
            ],
            { seg: 72 },
          ),
          knurl(K, m, F, r, p[1][1] - 5e-4, p[2][1] + 5e-4, 48, 0.0012),
          !0
        );
      }
      if (k === 'lathe' && m === 'trim') {
        const p = a[2],
          q = [p[0], p[1]];
        for (let i = 0; i < 5; i++) {
          const h = p[1][1] + 0.002 + i * 0.004;
          q.push([p[1][0], h], [p[1][0] - 0.0012, h + 0.001], [p[1][0] - 0.0012, h + 0.002], [p[1][0], h + 0.003]);
        }
        return (lathe(K, m, F, [...q, p[2], p[3]], { seg: 56 }), !0);
      }
      if (k === 'cyl' && m === 'anodG') return (knob(K, m, F, ...a.slice(2, 5), 16, 'steel'), !0);
      if (k === 'cyl' && m === 'dark') return (connector(K, m, F, ...a.slice(2, 5), 'dark', 'anodG'), !0);
    },
    tether(c) {
      const { K, k, m, a } = c,
        F = a[1];
      if (k === 'slab' && m === 'dark') {
        c.orig();
        for (const x of [-1, 1])
          for (const y of [-1, 1])
            screw(
              K,
              F.at(x * (a[2] - 0.007), y * (a[3] - 0.0055), a[6]),
              0.0024,
              a[2] < 0.03 ? 'dark' : 'steel',
              'dark',
            );
        if (a[2] < 0.03) {
          for (const x of [-1, 1]) rbox(K, 'dark', F.at(x * 0.014, 0, a[6] + 0.002), 0.003, 0.008, 0.003, 0.001);
          turned(K, 'dark', frame(F.p(-0.017, 0, a[6] + 0.004), F.x), 0.0028, 0, 0.034, { seg: 16 });
        }
        return !0;
      }
      if (k === 'lathe' && /^anod/.test(m)) {
        const p = a[2],
          r = p[1][0],
          h0 = p[1][1],
          h1 = p[2][1];
        return (
          lathe(K, m, F, [p[0], [r - 8e-4, h0], [r - 8e-4, h1], p[3]], { seg: 24 }),
          knurl(K, m, F, r + 2e-4, h0, h1, 14, 9e-4),
          !0
        );
      }
      if (k === 'sweep' && a[3]?.closed && a[2] > 0.0038) {
        c.orig();
        const P2 = a[1],
          n = P2.length,
          up = a[3].up;
        for (const t of [0.3, 0.42]) {
          const p = P2[Math.round(n * t)];
          turned(K, 'steel', frame(p, up), 0.0018, -0.0046, 0.0046, { seg: 12 });
        }
        return !0;
      }
    },
    helmet(c) {
      const { K, k, m, a } = c,
        F = a[1];
      if (k === 'grid') return m !== 'trim';
      if (k === 'ball' || (k === 'cyl' && (m === 'shell' || m === 'led')) || (k === 'slab' && m === 'lamp')) return !0;
      if (k === 'slab' && m === 'dark') {
        c.orig();
        for (let i = -1; i <= 1; i++) rbox(K, m, F.at(0, i * 0.003 - 0.002, a[6]), a[2] * 0.75, 6e-4, 5e-4, 25e-5);
        return !0;
      }
      if (k === 'slab' && m === 'trim' && is(a[2], 0.0065)) {
        c.orig();
        const O2 = rrect(a[2] + 8e-4, a[3] + 8e-4, 0.0028, 6).map((q) => F.p(q[0], q[1], a[6]));
        return (sweep(K, 'dark', O2, 8e-4, { closed: !0, k: 8, up: F.z }), !0);
      }
      if (k === 'ring' && m === 'metal') {
        const [, , r0, r1, h0, h1] = a,
          rm = (r0 + r1) / 2;
        return (
          lathe(
            K,
            m,
            F,
            [
              [rm + 3e-4, h0],
              [r1, h0],
              [r1, h1 - 5e-4],
              [r1 - 4e-4, h1],
              [rm + 5e-4, h1],
              [rm + 3e-4, h1 - 4e-4],
            ],
            { seg: 64 },
          ),
          lathe(
            K,
            m,
            F,
            [
              [rm - 3e-4, h1 - 6e-4],
              [rm - 5e-4, h1 - 2e-4],
              [r0 + 3e-4, h1 - 2e-4],
              [r0, h1 - 6e-4],
              [r0, h0],
            ],
            { seg: 64 },
          ),
          lathe(
            K,
            'trim',
            F,
            [
              [rm + 4e-4, h1 - 0.001],
              [rm - 4e-4, h1 - 0.001],
            ],
            { seg: 48 },
          ),
          !0
        );
      }
      if (k === 'cyl' && m === 'steel' && a[5]?.seg === 6 && a[2] > 0.003) {
        const [, , r, h0, h1] = a;
        return (
          lathe(
            K,
            m,
            F,
            [
              [r, h0],
              [r, h1 - 7e-4],
              [r * 0.86, h1],
              [r * 0.5, h1],
            ],
            { seg: 6, crease: 30 },
          ),
          lathe(
            K,
            'dark',
            F,
            [
              [r * 0.52, h1],
              [r * 0.45, h1 - 0.001],
              [0, h1 - 0.001],
            ],
            { seg: 6, crease: 30, ao: 0.5 },
          ),
          !0
        );
      }
      if (k === 'cyl' && m === 'trim' && is(a[2], 0.006)) {
        lathe(
          K,
          m,
          F,
          [
            [a[2], a[3]],
            [a[2], a[4] - 6e-4],
            [a[2] - 6e-4, a[4] + 4e-4],
            [a[2] - 0.0016, a[4] + 4e-4],
            [a[2] - 0.002, a[4] - 6e-4],
            [0, a[4] - 6e-4],
          ],
          { seg: 40 },
        );
        for (let i = -1; i <= 1; i++)
          rbox(K, 'dark', F.at(0, i * 0.002, a[4]), 0.0036 - Math.abs(i) * 8e-4, 5e-4, 5e-4, 2e-4);
        return !0;
      }
      if (k === 'cyl' && m === 'dark' && is(a[2], 0.0034)) return !0;
      if (k === 'ring' && m === 'dark') {
        const [, , r0, r1, h0, h1] = a;
        return (
          lathe(
            K,
            m,
            F,
            [
              [r1, h0],
              [r1, h1 - 8e-4],
              [r1 - 4e-4, h1],
              [r0 + 8e-4, h1],
              [r0 + 6e-4, h1 - 6e-4],
              [r0, h1 - 8e-4],
              [r0, h0],
            ],
            { seg: 48 },
          ),
          !0
        );
      }
      if (k === 'slab' && m === 'polymer') {
        c.orig();
        const w = a[8].warp;
        for (const x of [-1, 1])
          for (const y of [-1, 1])
            screw(K, F.at(...w([x * (a[2] - 0.005), y * (a[3] - 0.006), a[6]])), 0.0018, 'dark', 'trim');
        return !0;
      }
      if (k === 'lathe' && m === 'metal' && a[3]?.sy) {
        const p = a[2],
          r0 = p[1][0] - 0.003,
          o = { ...a[3], seg: 128 };
        lathe(
          K,
          m,
          F,
          [
            p[0],
            p[1],
            [r0 + 0.0045, -0.0112],
            p[2],
            [r0 + 0.005, -0.0088],
            [r0 + 0.0042, -0.0084],
            [r0 + 0.0042, -0.0076],
            [r0 + 0.005, -0.0072],
            p[3],
            p[4],
            p[5],
            p[6],
            [r0 + 0.0058, -0.002],
            p[7],
            [r0 + 0.006, 0.0026],
            [r0 + 0.0056, 0.0034],
            ...p.slice(8),
          ],
          o,
        );
        for (let i = 0; i < 4; i++) {
          const t = ((i + 0.5) / 4) * TAU,
            cs = Math.cos(t),
            sn = Math.sin(t),
            G = frame(F.p(cs * (r0 + 0.005), sn * (r0 + 0.005) * o.sy, -0.008), norm(F.d(cs, sn / o.sy, 0)), F.z);
          (rbox(K, m, G, 0.009, 0.0022, 0.0016, 7e-4),
            turned(K, 'steel', frame(G.p(-0.006, 0, 0.0014), G.x), 0.0011, 0, 0.012, { seg: 10 }));
        }
        return !0;
      }
    },
  },
  HELMET = ['trim', 'dark', 'steel', 'metal', 'polymer'];
let built = null,
  names = null;
const kitOrder = () => (names ||= kitNames(() => fittings(SK, 0)));
function fineFit(name, who = 'b') {
  if (name === 'helmet') {
    const H = recapture(() => buildHelmet(SK, { lod: 0, collarW: () => [['head', 1]] }), 1, HOOKS.helmet);
    return finish(H.K, 'crew-helmet', (m) => HELMET.includes(m));
  }
  if (!built) {
    built = {};
    for (const e2 of recapture(
      () => fittings(SK, 0),
      1.5,
      (c) => {
        const h = HOOKS[c.name];
        return h ? h(c) : !0;
      },
      kitOrder(),
    ))
      built[e2.name] = e2;
  }
  const { K, ...e } = built[name],
    model = finish(K, 'crew-' + name, (m) => m !== 'label' && m !== 'check');
  return (FIX?.gearFix && FIX.gearFix([{ ...e, model }], who, SK, body(SK)), model);
}
function wristHook(c) {
  const { K, k, m, a } = c,
    F = a[1];
  if (k === 'lathe' && /^anod/.test(m)) {
    const p = a[2],
      r = p[2][0],
      u0 = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) + Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]),
      uv = (t, h) => [u0 + h - p[2][1], t * r],
      prof = [
        p[0],
        p[1],
        [r - 4e-4, 0.0018],
        [r, 0.003],
        [r, 0.004],
        [r - 0.001, 0.0045],
        [r - 0.001, 0.0115],
        [r, 0.012],
        [r, 0.017],
        [r - 4e-4, 0.0185],
        p[4],
        p[5],
      ],
      L = [0];
    for (let i = 1; i < prof.length; i++)
      L.push(L[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
    const off = u0 - L[3];
    for (let i = 0; i < prof.length - 1; i++)
      grid(
        K,
        m,
        96,
        1,
        (u, v, _, j) => {
          const q = prof[i + j];
          return F.p(Math.cos(u * TAU) * q[0], Math.sin(u * TAU) * q[0], q[1]);
        },
        { cu: !0, uv: (u, v, _, __, j) => [L[i + j] + off, u * TAU * r], ao: i === 5 ? 0.7 : 1 },
      );
    const near = (t) => Math.min(...[0.4, 2.5, 4.6].map((b) => Math.abs(Math.atan2(Math.sin(t - b), Math.cos(t - b)))));
    return (knurl(K, m, F, r, 0.0042, 0.0118, 84, 0.0011, { uv, cut: (t) => ss(0.14, 0.2, near(t)) }), !0);
  }
  if (k === 'lathe' && m === 'metal') {
    const p = a[2],
      r = p[1][0] - 0.003,
      L = p[7][1],
      q = [
        [r - 0.004, 0.019],
        [r + 0.0025, 0.02],
        [r + 0.003, 0.0206],
        [r + 0.003, 0.0222],
        [r + 0.0024, 0.0226],
        [r + 0.0024, 0.0232],
        [r + 0.003, 0.0236],
        [r + 0.003, 0.024],
        [r + 0.0012, 0.025],
        [r + 0.0012, 0.027],
        [r + 0.0035, 0.028],
        [r + 0.0035, L - 0.0032],
        [r + 0.0028, L - 0.0028],
        [r + 0.0028, L - 0.0022],
        [r + 0.0032, L - 0.0018],
        [r + 0.001, L],
        [r - 0.006, L],
      ];
    lathe(K, m, F, q, { seg: 96 });
    for (let i = 0; i < 40; i++) {
      const t = (i / 40) * TAU,
        G = frame(
          F.p(Math.cos(t) * (r + 0.0012), Math.sin(t) * (r + 0.0012), 0.026),
          F.d(Math.cos(t), Math.sin(t), 0),
          F.z,
        );
      lathe(
        K,
        m,
        G,
        [
          [0.0011, -2e-4],
          [9e-4, 5e-4],
          [5e-4, 9e-4],
          [0, 0.001],
        ],
        { seg: 8, crease: 80 },
      );
    }
    return !0;
  }
  if (k === 'box' && m === 'steel') {
    const [, , hx, hy, hz] = a;
    (slab(K, m, F, hx, hy, 0.002, -hz, hz * 0.4, 6e-4),
      slab(K, m, F.at(0, -hy * 0.15, 0), hx * 0.62, hy * 0.7, 0.0015, hz * 0.2, hz * 1.3, 6e-4),
      turned(K, m, frame(F.p(-hx * 0.85, hy * 0.62, hz * 0.7), F.x), 0.0012, 0, hx * 1.7, { seg: 12 }));
    for (const s of [-1, 1]) rbox(K, m, F.at(0, -hy * 0.45 + s * 0.0013, hz * 1.3), hx * 0.45, 4e-4, 35e-5, 15e-5);
    return !0;
  }
  return k === 'grid';
}
function controlHook(c) {
  const { K, k, m, a } = c,
    F = a[1];
  if (k === 'slab' && m === 'webbingLight') {
    const [, , hw, hh, rc, z0, z1] = a;
    for (let i = 0; i < 4; i++) {
      const t = (z1 - z0) / 4,
        o = (i % 2) * 5e-4;
      slab(K, m, F.at(o, -o * 0.6, 0), hw - o, hh, rc, z0 + i * t, z0 + (i + 1) * t, 35e-5);
    }
    return !0;
  }
  if (k === 'ring' && m === 'steel') {
    const [, , r0, r1] = a,
      r = (r0 + r1) / 2;
    return (
      sweep(
        K,
        m,
        Array.from({ length: 20 }, (_, i) => F.p(Math.cos((i / 20) * TAU) * r, Math.sin((i / 20) * TAU) * r, 0)),
        (r1 - r0) / 2,
        { closed: !0, k: 8, up: F.z },
      ),
      !0
    );
  }
  return (k === 'slab' && m === 'polymer' && c.orig(), !0);
}
const WORN = ['anodR', 'anodB', 'metal', 'steel', 'polymer', 'webbingLight'];
function fineWorn() {
  const K = new Kit(0),
    mine = new Map(),
    all = recapture(
      () => fittings(SK, 0),
      1,
      (c) => {
        const h = /^wrist/.test(c.name) ? wristHook : c.name === 'control' ? controlHook : null;
        return (h && mine.set(c.K, h), h ? h(c) : !0);
      },
      kitOrder(),
    );
  for (const e of all)
    if (mine.has(e.K)) {
      for (const b of e.K.b.values()) b.w = [];
      K.merge(e.K);
    }
  return finish(K, 'crew-body', (m) => WORN.includes(m));
}
const boxOf = (P2, I) => {
  const b = [9, 9, 9, -9, -9, -9];
  for (let i = 0; i < I.length; i++)
    for (let k = 0; k < 3; k++) {
      const v = P2[I[i] * 3 + k];
      (v < b[k] && (b[k] = v), v > b[k + 3] && (b[k + 3] = v));
    }
  return b;
};
function fitted(M, base) {
  const a = boxOf(M.positions, M.indices),
    b = boxOf(base.positions, base.indices);
  return a.every((v, i) => Math.abs(v - b[i]) < 0.012) ? { ...M } : null;
}
export { HELMET, WORN, fineFit, fineWorn, fitted };
