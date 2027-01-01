import { add, sub, mul, mad, dot, cross, len, dist, norm, lerp, clamp, perp, anyPerp, TAU } from './kit.js';
import { slab, turn, block, screw } from './machined.js';
import { MADE_E } from './form.js';
export function dress(K, { spec, shape, ops, form, o, plain, seen, foot }) {
  const { h, core, z0, bay, H: HS } = shape.layout;
  if (Math.abs(h[0] - 0.35) > 0.01 || Math.abs(h[1] - 0.25) > 0.01) return;
  const clear = o.form.x13clear || o.form.clear || (() => 0);
  const st = ((globalThis.__x13cargoUnit ||= {})[plain ? 'far' : 'near'] = { tris: 0, parts: {}, skipped: 0 });
  const q0 = K.q,
    d0 = K.detail;
  K.q = plain ? 0.7 : 1;
  K.detail = plain ? 0.7 : 1.1;
  K.group = 'root';
  const LOOKS = ['metal', 'anod', 'dark', 'gold', 'blue', ...(plain ? [] : ['plate', 'yellow'])];
  if (plain)
    for (const name of LOOKS) {
      const g = K.g(name);
      g.P = [];
      g.N = [];
      g.U = [];
      g.A = [];
      g.E = [];
      g.I = [];
      g.n = 0;
      K.kept.delete(name);
      for (const op of ops) {
        if (op.name !== name || !op.src) continue;
        const { g: S, i0, i1 } = op.src,
          map = new Map();
        for (let i = i0; i < i1; i++) {
          const v = S.I[i];
          let w = map.get(v);
          if (w === undefined)
            map.set(
              v,
              (w = K.v(
                g,
                [S.P[v * 3], S.P[v * 3 + 1], S.P[v * 3 + 2]],
                [S.N[v * 3], S.N[v * 3 + 1], S.N[v * 3 + 2]],
                S.U[v * 2],
                S.U[v * 2 + 1],
                S.A[v] ?? 1,
                100,
              )),
            );
          g.I.push(w);
        }
      }
    }
  const mark = () => LOOKS.map((n) => [K.g(n).n, K.g(n).I.length]);
  let cur = '';
  const part = (name, c, rad, fn, gap = 0.03) => {
    for (const d of [
      [0, 0, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ])
      if (clear(mad(c, d, rad)) < gap) {
        st.skipped++;
        return false;
      }
    const m0 = mark();
    cur = name;
    fn();
    LOOKS.forEach((n, i) => {
      const g = K.g(n);
      for (let v = m0[i][0]; v < g.n; v++) if (g.E[v] < 4) g.E[v] = MADE_E(Math.max(g.E[v], (1 - g.A[v]) * 0.9));
      const t = (g.I.length - m0[i][1]) / 3;
      st.tris += t;
      st.parts[cur] = (st.parts[cur] || 0) + t;
    });
    return true;
  };
  const N = (n) => Math.max(8, Math.round(n * K.q));
  const frame = (c, z, x) => {
    z = norm(z);
    x = norm(perp(x, z), anyPerp(z));
    return { c, x, y: cross(z, x), z };
  };
  const at = (F, x, y, z) => mad(mad(mad(F.c, F.x, x), F.y, y), F.z, z);
  const tube = (look, pts, r, n = 10) => K.tube(look, pts, r, N(n), { e: () => 84 });
  const surf = (id, a, b) => {
    const front = id === '+z',
      ax = front ? 2 : id[1] === 'x' ? 0 : 1,
      s = id[0] === '+' ? 1 : -1,
      ka = ax === 0 ? 1 : 0,
      kb = front ? 1 : 2;
    const p = [0, 0, 0];
    p[ax] = s * h[ax];
    p[ka] = a;
    p[kb] = b;
    const P = form.panels[(front || b > core ? 'cush' : 'cloth') + id];
    let lift = 0;
    if (P) {
      const q = P.q(0, 0),
        x = clamp(a - q[ka], 0, P.W),
        y = clamp(b - q[kb], 0, P.Hh);
      lift = P.Fd.at(x, y) + (P.Fd.CALM ? P.Fd.at(x, y, P.Fd.CALM) : 0);
    }
    return shape.at(p, lift);
  };
  const free = (id, a, b, r) => {
    const F = id === '+z' ? [0, 1] : id[1] === 'x' ? [2, 1] : [0, 2],
      p = [0, 0, 0];
    if (id === '+z') {
      p[0] = a;
      p[1] = b;
    } else if (id[1] === 'x') {
      p[1] = a;
      p[2] = b;
    } else {
      p[0] = a;
      p[2] = b;
    }
    return !(foot[id] || []).some((f) => Math.abs(p[F[0]] - f.u) < f.hu + r && Math.abs(p[F[1]] - f.v) < f.hv + r);
  };
  const stud = (id, a, b, r = 0.011, rot = 0.6) => {
    if (seen(id) < 0.5) return;
    const S0 = surf(id, a, b),
      n = S0.n;
    let up = 0;
    for (const [da, db] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      up = Math.max(up, dot(sub(surf(id, a + da * r, b + db * r).p, S0.p), n));
    const p = mad(S0.p, n, Math.min(up, 0.012) * 0.8);
    part('fasteners', p, r, () => {
      turn(
        K,
        'anod',
        p,
        n,
        [
          [-0.016, r * 1.35, 0.5],
          [0.0015, r * 1.35, 0.8],
          [0.003, r * 1.2],
          [0.003, r * 0.95, 0.6],
        ],
        28,
      );
      turn(
        K,
        'metal',
        p,
        n,
        [
          [0.002, r * 0.95, 0.6],
          [0.0045, r * 0.95],
          [0.006, r * 0.82],
          [0.0068, r * 0.55],
          [0.007, 0],
        ],
        28,
      );
      const u = anyPerp(n),
        v = cross(n, u),
        x = add(mul(u, Math.cos(rot)), mul(v, Math.sin(rot)));
      block(K, 'dark', mad(p, n, 0.0066), [r * 0.62, r * 0.13, 0.0008], 0.0003, [x, cross(n, x), n]);
    });
  };
  const loop = (c, n, x, w = 0.024, hgt = 0.026) =>
    part('tether-loops', mad(c, n, hgt / 2), w + 0.01, () => {
      const F = frame(c, n, x);
      slab(K, 'anod', { ...F, c: at(F, 0, 0, -0.002) }, w + 0.016, 0.014, 0.006, { ch: 0.0015, r: 0.008 });
      for (const s of [-1, 1]) {
        turn(
          K,
          'metal',
          at(F, s * w, 0, 0.003),
          F.z,
          [
            [0, 0.008, 0.6],
            [0.004, 0.008],
            [0.006, 0.006],
            [0.006, 0],
          ],
          20,
        );
        screw(K, 'metal', at(F, s * (w + 0.011), 0, 0.004), F.z, 0.0035, 0.0025);
      }
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const t = (i / 24) * Math.PI,
          ca = Math.cos(t),
          sa = Math.sin(t);
        pts.push(at(F, w * Math.sign(ca) * Math.abs(ca) ** 0.6, 0, 0.006 + hgt * sa ** 0.6));
      }
      tube('gold', pts, 0.0045, 14);
    });
  const latch = (c, n, x, L = 0.04) =>
    part('latches', c, L, () => {
      const F = frame(c, n, x);
      slab(K, 'anod', { ...F, c: at(F, -L * 0.3, 0, 0) }, L * 0.6, 0.016, 0.005, { ch: 0.0015, r: 0.005 });
      slab(K, 'anod', { ...F, c: at(F, L * 0.75, 0, 0) }, L * 0.25, 0.014, 0.005, { ch: 0.0015, r: 0.004 });
      for (const s of [-1, 1])
        block(K, 'metal', at(F, -L * 0.3, s * 0.012, 0.009), [L * 0.45, 0.002, 0.005], 0.001, [F.x, F.y, F.z]);
      turn(
        K,
        'metal',
        at(F, -L * 0.55, -0.016, 0.011),
        F.y,
        [
          [0, 0],
          [0, 0.0035],
          [0.032, 0.0035],
          [0.032, 0],
        ],
        14,
      );
      slab(K, 'gold', { ...F, c: at(F, -L * 0.25, 0, 0.013) }, L * 0.62, 0.0095, 0.003, {
        ch: 0.0012,
        r: 0.006,
        pockets: [{ x: -L * 0.2, y: 0, w: L * 0.22, h: 0.004, r: 0.004, d: 0.004, look: 'dark' }],
      });
      const pts = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const a = t * TAU;
        pts.push(
          at(
            F,
            L * 0.4 + L * 0.45 * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5,
            0.011 * Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.5,
            0.011 - 0.003 * Math.cos(a),
          ),
        );
      }
      tube('metal', pts, 0.0025, 10);
      block(K, 'metal', at(F, L * 0.8, 0, 0.009), [0.005, 0.008, 0.005], 0.0015, [F.x, F.y, F.z]);
    });
  const cap = (c, ax, r, a1, look, anchor) =>
    part('connector-caps', mad(c, ax, a1), r, () => {
      K.knurl(look, c, ax, a1 - 0.009, a1 + 0.001, r * 1.12, plain ? 14 : 24, 0.0016, { square: true });
      turn(
        K,
        look,
        c,
        ax,
        [
          [a1 - 0.011, r * 0.98, 0.6],
          [a1 - 0.009, r * 1.1],
        ],
        32,
      );
      turn(
        K,
        look,
        c,
        ax,
        [
          [a1 + 0.001, r * 1.1],
          [a1 + 0.003, r * 1.0],
          [a1 + 0.003, r * 0.7],
          [a1 + 0.0015, r * 0.62, 0.6],
          [a1 + 0.0015, 0, 0.7],
        ],
        32,
      );
      turn(
        K,
        'metal',
        c,
        ax,
        [
          [a1 + 0.001, r * 0.25],
          [a1 + 0.006, r * 0.25],
          [a1 + 0.007, r * 0.18],
          [a1 + 0.007, 0],
        ],
        14,
      );
      if (anchor) {
        const s0 = mad(c, ax, a1 + 0.006),
          pts = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          pts.push(mad(add(mul(s0, 1 - t), mul(anchor, t)), ax, 0.008 * Math.sin(Math.PI * t)));
        }
        tube('metal', pts, 0.0016, 8);
        screw(K, 'metal', anchor, ax, 0.004, 0.003);
      }
    });
  const near = !plain && seen('+z') > 0.5;
  if (near) closeUp();
  function closeUp() {
    const ax = (id) => (id[1] === 'x' ? 0 : id[1] === 'y' ? 1 : 2);
    const seat = (id, a, b, ha, hb, x, sink = 0.002) => {
      const k = ax(id),
        n = [0, 0, 0];
      n[k] = 1;
      const c = surf(id, a, b).p;
      let hi = c[k],
        sum = 0,
        m = 0;
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++) {
          const v = surf(id, a + (i * ha) / 2, b + (j * hb) / 2).p[k];
          hi = Math.max(hi, v);
          sum += v;
          m++;
        }
      const p = [...c];
      p[k] = Math.max(hi - 0.006, lerp(sum / m, hi, 0.6)) - sink;
      return frame(p, n, x || (k === 0 ? [0, 0, 1] : [1, 0, 0]));
    };
    const pl = (look, F, x, y, z, hw, hh, ht, o) => slab(K, look, { ...F, c: at(F, x, y, z) }, hw, hh, ht, o);
    const bx = (look, F, x, y, z, a, b, c, ch = 0.001) =>
      block(K, look, at(F, x, y, z), [a, b, c], ch, [F.x, F.y, F.z]);
    const sc = (F, x, y, z, r = 0.0035, look = 'metal') =>
      screw(K, look, at(F, x, y, z), F.z, r, r * 0.7, { washer: look === 'anod' ? 'metal' : 'anod' });
    const corners = (F, x, y, z, r) => {
      for (const i of [-1, 1]) for (const j of [-1, 1]) sc(F, i * x, j * y, z, r);
    };
    const bez = (A, B, C, D, n = 20) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n,
          u = 1 - t;
        return [0, 1, 2].map((k) => u * u * u * A[k] + 3 * u * u * t * B[k] + 3 * u * t * t * C[k] + t * t * t * D[k]);
      });
    const hoop = (look, c, u, v, R, r, n = 24) =>
      tube(
        look,
        Array.from({ length: n + 1 }, (_, i) =>
          mad(mad(c, u, Math.cos((i / n) * TAU) * R), v, Math.sin((i / n) * TAU) * R),
        ),
        r,
        8,
      );
    const rod = (look, a, b, r, n = 14) => {
      const d = sub(b, a),
        l = len(d);
      turn(
        K,
        look,
        a,
        mul(d, 1 / l),
        [
          [0, 0],
          [0, r * 0.8],
          [r * 0.2, r],
          [l - r * 0.2, r],
          [l, r * 0.8],
          [l, 0],
        ],
        n,
      );
    };
    const base = (F, hw, hh, look = 'plate') => {
      pl(look, F, 0, 0, 0.001, hw, hh, 0.004, { ch: 0.0015, r: 0.006 });
      pl('anod', F, 0, 0, -0.012, hw - 0.004, hh - 0.004, 0.01, { ch: 0.001, r: 0.005, cs: 3 });
    };
    const conn = (F, x, y, z, r, look, capped = true) => {
      const c = at(F, x, y, z);
      pl('metal', F, x, y, z + 0.0015, r * 1.25, r * 1.25, 0.0015, { ch: 0.0006, r: 0.003, cs: 3 });
      for (const i of [-1, 1])
        for (const j of [-1, 1])
          turn(
            K,
            'anod',
            at(F, x + i * r, y + j * r, z + 0.003),
            F.z,
            [
              [0, 0.0022],
              [0.0015, 0.0022],
              [0.002, 0.0016],
              [0.002, 0],
            ],
            10,
          );
      turn(
        K,
        'metal',
        c,
        F.z,
        [
          [0.003, r * 0.95, 0.6],
          [0.009, r * 0.95],
          [0.009, r * 0.85, 0.6],
        ],
        32,
      );
      if (capped) {
        K.knurl(look, c, F.z, 0.008, 0.008 + r * 0.9, r * 1.05, 20, 0.0013, { square: true });
        const t = 0.008 + r * 0.9;
        turn(
          K,
          look,
          c,
          F.z,
          [
            [0.007, r * 0.9, 0.6],
            [0.008, r],
          ],
          32,
        );
        turn(
          K,
          look,
          c,
          F.z,
          [
            [t, r * 1.03],
            [t + 0.002, r * 0.92],
            [t + 0.002, r * 0.65],
            [t + 0.0005, r * 0.58, 0.6],
            [t + 0.0005, 0, 0.7],
          ],
          32,
        );
        turn(
          K,
          'metal',
          c,
          F.z,
          [
            [t, r * 0.22],
            [t + 0.005, r * 0.22],
            [t + 0.006, r * 0.15],
            [t + 0.006, 0],
          ],
          12,
        );
        return mad(c, F.z, t + 0.005);
      }
      K.knurl(look, c, F.z, 0.008, 0.016, r * 1.05, 20, 0.0013, { square: true });
      turn(
        K,
        look,
        c,
        F.z,
        [
          [0.007, r * 0.9, 0.6],
          [0.008, r],
        ],
        32,
      );
      turn(
        K,
        look,
        c,
        F.z,
        [
          [0.016, r * 1.03],
          [0.017, r * 0.95],
          [0.017, r * 0.8],
        ],
        32,
      );
      turn(
        K,
        'metal',
        c,
        F.z,
        [
          [0.017, r * 0.8, 0.7],
          [0.022, r * 0.75],
          [0.03, r * 0.45],
          [0.034, r * 0.4],
          [0.034, 0],
        ],
        24,
      );
      return mad(c, F.z, 0.032);
    };
    const lanyard = (a, b, n, sag = 0.006) => {
      const L = dist(a, b);
      tube(
        'metal',
        bez(a, mad(add(mul(a, 0.7), mul(b, 0.3)), n, sag + L * 0.1), mad(add(mul(a, 0.3), mul(b, 0.7)), n, sag), b, 14),
        0.0012,
        8,
      );
      turn(
        K,
        'metal',
        b,
        n,
        [
          [-0.002, 0.0035],
          [0.002, 0.0035],
          [0.003, 0.0025],
          [0.003, 0],
        ],
        12,
      );
    };
    const vent = (F, hw, hh, n) =>
      part('vent-louvres', F.c, Math.max(hw, hh), () => {
        pl('anod', F, 0, 0, -0.014, hw - 0.004, hh - 0.004, 0.008, { ch: 0.001, r: 0.005, cs: 3 });
        pl('plate', F, 0, 0, 0.0, hw, hh, 0.007, {
          ch: 0.0015,
          r: 0.006,
          pockets: [{ x: 0, y: 0, w: hw - 0.011, h: hh - 0.011, r: 0.004, d: 0.01, look: 'dark' }],
        });
        const t = norm(add(F.y, mul(F.z, 0.8))),
          u = cross(F.x, t),
          span = hh - 0.014,
          pitch = (2 * span) / n;
        for (let i = 0; i < n; i++)
          block(K, 'metal', at(F, 0, -span + (i + 0.5) * pitch, 0.002), [hw - 0.012, pitch * 0.62, 0.001], 0.0004, [
            F.x,
            t,
            u,
          ]);
        bx('anod', F, 0, 0, 0.004, 0.002, hh - 0.011, 0.002, 0.0006);
        corners(F, hw - 0.0055, hh - 0.0055, 0.007, 0.0032);
      });
    const foldRing = (F, w = 0.02, L = 0.03, tilt = 0.35) =>
      part('tether-loops', F.c, w + 0.012, () => {
        base(F, w + 0.012, 0.013, 'anod');
        for (const s of [-1, 1]) {
          bx('metal', F, s * w * 0.55, 0, 0.01, 0.005, 0.007, 0.006, 0.0015);
          sc(F, s * (w + 0.007), 0, 0.005, 0.0032);
        }
        rod('metal', at(F, -w - 0.003, 0, 0.011), at(F, w + 0.003, 0, 0.011), 0.003);
        const pts = [];
        for (let i = 0; i <= 28; i++) {
          const a = (i / 28) * Math.PI,
            ca = Math.cos(a),
            sa = Math.sin(a),
            d = L * sa ** 0.7;
          pts.push(at(F, w * Math.sign(ca) * Math.abs(ca) ** 0.7, d * Math.cos(tilt), 0.011 + d * Math.sin(tilt)));
        }
        tube('gold', pts, 0.0038, 12);
      });
    const pin = (F) =>
      part('release-pins', F.c, 0.025, () => {
        base(F, 0.026, 0.014, 'anod');
        for (const s of [-1, 1]) bx('metal', F, -0.006 + s * 0.009, 0, 0.011, 0.004, 0.008, 0.007, 0.0015);
        rod('metal', at(F, -0.024, 0, 0.013), at(F, 0.012, 0, 0.013), 0.0035);
        turn(
          K,
          'yellow',
          at(F, 0.008, 0, 0.013),
          F.x,
          [
            [0, 0],
            [0, 0.006],
            [0.007, 0.006],
            [0.008, 0.005],
            [0.008, 0],
          ],
          20,
        );
        const u = norm(add(F.x, mul(F.z, 0.25))),
          v = norm(add(F.y, mul(F.z, 0.5)));
        hoop('gold', at(F, 0.027, 0, 0.016), u, v, 0.011, 0.0022);
        lanyard(at(F, 0.027, 0.01, 0.02), at(F, -0.02, 0.01, 0.005), F.z, 0.004);
        sc(F, 0.018, -0.008, 0.005, 0.003);
      });
    const cable = (name, pts, r, look) => {
      for (const p of pts)
        if (clear(p) < 0.03 + r) {
          st.skipped++;
          return false;
        }
      return part(name, pts[0], r, () => {
        tube(look, pts, r, 12);
      });
    };
    const small = (id, a, b, rot) => {
      const S0 = surf(id, a, b),
        k = ax(id),
        n = norm(
          add(
            S0.n,
            [0, 1, 2].map((i) => (i === k ? 1 : 0)),
          ),
        ),
        r = 0.0065;
      let up = 0;
      for (const [da, db] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        up = Math.max(up, dot(sub(surf(id, a + da * r, b + db * r).p, S0.p), n));
      const p = mad(S0.p, n, Math.min(up, 0.006) * 0.7);
      part('fasteners', p, r, () => {
        turn(
          K,
          'anod',
          p,
          n,
          [
            [-0.008, r * 1.3, 0.5],
            [0.0008, r * 1.3, 0.8],
            [0.0016, r * 1.18],
            [0.0016, r * 0.95, 0.6],
          ],
          24,
        );
        turn(
          K,
          'metal',
          p,
          n,
          [
            [0.001, r * 0.95, 0.6],
            [0.0025, r * 0.95],
            [0.0035, r * 0.8],
            [0.004, r * 0.5],
            [0.0042, 0],
          ],
          24,
        );
        const u = anyPerp(n),
          v = cross(n, u),
          x = add(mul(u, Math.cos(rot)), mul(v, Math.sin(rot)));
        block(K, 'dark', mad(p, n, 0.004), [r * 0.65, r * 0.14, 0.0005], 0.0002, [x, cross(n, x), n]);
      });
    };
    const top = (x, y, z) => frame([x, y, z], [0, 1, 0], [1, 0, 0]);
    const zc = -h[2] + 0.025,
      yc = h[1] + 0.003;
    small('+z', -0.28, 0.18, 0.4);
    small('+z', 0.28, 0.18, 1.3);
    small('+z', -0.1, 0.2, 0.9);
    small('+z', 0.28, -0.18, 0.2);
    small('+z', -0.28, -0.18, 1.0);
    if (seen('+y') > 0.5) {
      for (const x of [-0.135, -0.045, 0.045, 0.135]) {
        const c = [x, yc, zc];
        part('collar-bolts', c, 0.01, () => screw(K, 'anod', c, [0, 1, 0], 0.006, 0.005, { washer: 'metal' }));
      }
      loop([0.0, yc, zc], [0, 1, 0], [1, 0, 0], 0.018, 0.018);
      const F = seat('+y', 0.296, -0.062, 0.016, 0.045, [0, 0, 1], 0.006);
      let lead = null;
      part('service-panel', F.c, 0.05, () => {
        base(F, 0.052, 0.021);
        corners(F, 0.046, 0.015, 0.005, 0.003);
        lead = conn(F, -0.024, 0, 0.005, 0.0105, 'gold', false);
        const t = conn(F, 0.02, 0, 0.005, 0.0095, 'blue');
        lanyard(t, at(F, 0.043, 0, 0.005), F.z);
        bx('yellow', F, -0.002, 0, 0.0055, 0.003, 0.016, 0.0006, 0.0003);
      });
      if (lead) {
        const end = [0.3, yc + 0.006, zc],
          mid = [0.305, lead[1] - 0.012, -0.14];
        if (
          cable(
            'cable-runs',
            bez(lead, mad(lead, [0, 1, 0], 0.018), [mid[0], mid[1] + 0.004, mid[2] + 0.01], end, 24),
            0.0045,
            'dark',
          )
        )
          part('cable-runs', end, 0.012, () => {
            const G = top(0.3, yc, zc);
            pl('anod', G, 0, 0, 0.003, 0.014, 0.014, 0.005, { ch: 0.0012, r: 0.004 });
            turn(
              K,
              'metal',
              end,
              norm(sub(lead, end)),
              [
                [0, 0.008],
                [0.008, 0.008],
                [0.01, 0.006],
                [0.01, 0],
              ],
              20,
            );
          });
      }
      const G = seat('+y', 0.17, -0.075, 0.014, 0.03, [0, 0, 1]);
      part('bond-strap', G.c, 0.02, () => {
        base(G, 0.026, 0.014, 'anod');
        turn(
          K,
          'metal',
          at(G, 0, 0, 0.005),
          G.z,
          [
            [0, 0.008],
            [0.003, 0.008],
            [0.003, 0.004],
          ],
          20,
        );
        turn(
          K,
          'gold',
          at(G, 0, 0, 0.008),
          G.z,
          [
            [0, 0.0065],
            [0.005, 0.0065],
            [0.006, 0.0055],
            [0.006, 0],
          ],
          6,
          { crease: 2 },
        );
        sc(G, -0.018, 0, 0.005, 0.003);
        sc(G, 0.018, 0, 0.005, 0.003);
      });
      {
        const a = at(G, 0, 0, 0.008),
          b = [0.09, yc + 0.004, zc + 0.004],
          y = Math.max(a[1], surf('+y', 0.16, -0.125).p[1] + 0.006);
        const pts = bez(a, [0.178, y + 0.004, -0.13], [0.16, y + 0.002, -0.14], b, 24);
        if (cable('bond-strap', pts, 0.0028, 'gold'))
          part('bond-strap', b, 0.01, () => {
            const H = top(b[0], yc, b[2]);
            pl('metal', H, 0, 0, 0.002, 0.012, 0.009, 0.003, { ch: 0.001, r: 0.004 });
            sc(H, -0.005, 0, 0.005, 0.0035);
          });
      }
      pin(seat('+y', 0.06, -0.128, 0.026, 0.012, [1, 0, 0]));
      {
        const { p } = shape.at([0.62 * h[0], h[1], lerp(z0, core, 0.6)], 0.008);
        latch(p, [0, 1, 0], [0, 0, 1], 0.03);
      }
      for (const x of [0.15, 0.3]) {
        const { p } = shape.at([x, h[1], lerp(z0, core, 0.78)], 0.013);
        part('strap-keepers', p, 0.025, () => {
          const K2 = frame(p, [0, 1, 0], [1, 0, 0]);
          for (const s of [-1, 1]) {
            bx('metal', K2, 0, s * 0.024, 0.0, 0.014, 0.0035, 0.006, 0.0015);
            bx('metal', K2, s * 0.011, 0, 0.004, 0.003, 0.026, 0.0028, 0.0012);
          }
          rod('gold', at(K2, 0, -0.024, 0.005), at(K2, 0, 0.024, 0.005), 0.004);
        });
      }
      for (const x of [0.145, 0.29]) {
        const { p } = shape.at([x, h[1], core], 0.008);
        part('band-clips', p, 0.02, () => {
          const K2 = frame(p, [0, 1, 0], [0, 0, 1]);
          pl('anod', K2, 0, 0, 0.001, 0.022, 0.012, 0.004, { ch: 0.0015, r: 0.005 });
          bx('metal', K2, -0.012, 0, 0.006, 0.005, 0.009, 0.0025);
          sc(K2, 0.008, 0, 0.005, 0.005);
        });
      }
      foldRing(seat('+y', 0.215, 0.128, 0.03, 0.012, [-1, 0, 0], 0.003), 0.019, 0.03, 0.3);
      small('+y', 0.3, 0.15, 0.5);
      for (const [x, y, z] of [
        [0.338, 0.256, 0.07],
        [0.336, 0.256, -0.186],
      ])
        part('corner-bolts', [x, y, z], 0.01, () => {
          const H = top(x, y, z);
          pl('metal', H, 0, 0, -0.004, 0.011, 0.013, 0.002, { ch: 0.0008, r: 0.004 });
          screw(K, 'gold', at(H, 0, 0, -0.002), H.z, 0.006, 0.005, { washer: 'anod' });
        });
    }
    if (seen('+x') > 0.5) {
      const n = [1, 0, 0],
        by = (bay.y0 + bay.y1) / 2,
        bz = (bay.z0 + bay.z1) / 2,
        bw = (bay.z1 - bay.z0) / 2,
        f = h[0] + 0.006;
      const end = (y, z, x = h[0] + 0.004) => frame([x, y, z], n, [0, 1, 0]);
      cap([f, by, bz + 0.4 * bw], n, 0.016, 0.023, 'blue', [f + 0.002, by + 0.022, bz + 0.005]);
      for (const y of [0.035, 0.105, 0.185]) {
        const c = [h[0] + 0.004, y, zc];
        part('collar-bolts', c, 0.01, () => screw(K, 'anod', c, n, 0.006, 0.005, { washer: 'metal' }));
      }
      vent(seat('+x', 0.102, -0.08, 0.04, 0.046, [0, 1, 0], -0.001), 0.04, 0.047, 8);
      {
        const G = seat('+x', 0.195, -0.085, 0.016, 0.04);
        latch(G.c, n, [0, 0, 1], 0.036);
      }
      foldRing(seat('+x', 0.12, 0.012, 0.03, 0.014, [0, 1, 0]), 0.02, 0.028, 0.3);
      pin(seat('+x', 0.15, 0.152, 0.026, 0.014, [0, 1, 0], 0.003));
      small('+x', 0.07, 0.15, 0.7);
      for (const z of [0.078, -0.18]) {
        const G = end(0.234, z, h[0] + 0.01);
        part('corner-bolts', G.c, 0.01, () => screw(K, 'gold', G.c, n, 0.006, 0.005, { washer: 'metal' }));
      }
    }
  }
  if (!near && seen('+y') > 0.5) {
    const zc = -h[2] + 0.025;
    for (const x of [-0.135, -0.045, 0.045, 0.135]) {
      const c = [x, h[1] + 0.003, zc];
      part('collar-bolts', c, 0.012, () => {
        turn(
          K,
          'anod',
          c,
          [0, 1, 0],
          [
            [-0.009, 0.011, 0.5],
            [0.001, 0.011, 0.8],
            [0.002, 0.01],
            [0.002, 0, 0.6],
          ],
          24,
        );
        screw(K, 'metal', mad(c, [0, 1, 0], 0.002), [0, 1, 0], 0.0075, 0.006);
      });
    }
    const zs = lerp(z0, core, 0.78);
    for (const x of [-0.12, 0.14]) {
      const { p } = shape.at([x, h[1], zs], 0.011);
      part('strap-keepers', p, 0.03, () => {
        const F = frame(p, [0, 1, 0], [1, 0, 0]);
        for (const s of [-1, 1]) {
          block(K, 'metal', at(F, 0, s * 0.024, 0.0), [0.014, 0.004, 0.007], 0.0015, [F.x, F.y, F.z]);
          block(K, 'metal', at(F, s * 0.011, 0, 0.005), [0.0035, 0.026, 0.003], 0.0012, [F.x, F.y, F.z]);
        }
        turn(
          K,
          'gold',
          at(F, 0, -0.024, 0.006),
          F.y,
          [
            [0, 0.0045],
            [0.048, 0.0045],
          ],
          18,
        );
      });
    }
    for (const s of [1, -1]) {
      const { p } = shape.at([s * 0.62 * h[0], h[1], lerp(z0, core, 0.6)], 0.008);
      latch(p, [0, 1, 0], [0, 0, 1], 0.03);
    }
    loop([0.0, h[1] + 0.003, zc], [0, 1, 0], [1, 0, 0], 0.02, 0.02);
    for (const x of [-0.3, -0.1, 0.03, 0.15, 0.3]) {
      const { p } = shape.at([x, h[1], core], 0.007);
      part(
        'band-clips',
        p,
        0.02,
        () => {
          const F = frame(p, [0, 1, 0], [0, 0, 1]);
          slab(K, 'anod', { ...F, c: at(F, 0, 0, 0.002) }, 0.022, 0.013, 0.004, { ch: 0.0015, r: 0.005 });
          block(K, 'metal', at(F, -0.012, 0, 0.007), [0.006, 0.01, 0.0025], 0.001, [F.x, F.y, F.z]);
          screw(K, 'metal', at(F, 0.008, 0, 0.006), F.z, 0.0065, 0.005);
        },
        0.02,
      );
    }
    for (const [x, z] of [
      [-0.15, -0.004],
      [-0.06, -0.004],
      [0.3, -0.08],
      [-0.3, -0.08],
    ])
      if (free('+y', x, z, 0.004)) stud('+y', x, z, 0.01, x * 9);
  }
  for (const s of [1, -1]) {
    const id = s > 0 ? '+x' : '-x';
    if (near || seen(id) < 0.5) continue;
    const n = [s, 0, 0],
      by = (bay.y0 + bay.y1) / 2,
      bz = (bay.z0 + bay.z1) / 2,
      bw = (bay.z1 - bay.z0) / 2,
      f = s * (h[0] + 0.006);
    for (const y of [-0.09, 0.02, 0.12, 0.19])
      if (free(id, y, z0 + 0.036, 0.012)) stud(id, y, z0 + 0.036, 0.011, y * 7);
    for (const y of [-0.1, 0.0]) if (free(id, y, core - 0.035, 0.012)) stud(id, y, core - 0.035, 0.011, y * 5 + 1);
    cap([f, by, bz + 0.4 * bw], n, 0.016, 0.023, 'blue', [f + s * 0.002, by + 0.022, bz + 0.005]);
    const spots = [
      [0.1, -0.06],
      [0.08, -0.05],
      [0.14, -0.07],
      [0.06, -0.03],
    ].filter(
      ([y, z]) =>
        free(id, y, z, 0.03) &&
        !HS.some((U) => U.face === id && U.feet.some((q) => Math.hypot(q[1] - y, q[2] - z) < 0.08)),
    );
    if (spots[0]) {
      const { p } = surf(id, ...spots[0]);
      loop(p, n, [0, 1, 0]);
    }
    for (const [y, z] of [
      [-0.1, -0.04],
      [-0.1, -0.07],
      [0.03, -0.06],
    ])
      if (free(id, y, z, 0.02)) {
        const { p } = surf(id, y, z);
        if (latch(p, n, [0, 0, 1], 0.035)) break;
      }
  }
  if (seen('-z') > 0.5) {
    const zf = -h[2] - 0.004,
      back = [0, 0, -1];
    for (const s of [-1, 1]) {
      const look = s > 0 ? 'gold' : 'blue';
      cap([s * 0.15 + 0.032, 0.04, zf - 0.012], back, 0.024, 0.02, look, [s * 0.15, 0.04 - 0.04, zf - 0.014]);
      const vc = [s * 0.14, -0.124, zf - 0.006];
      part('vent-louvres', vc, 0.06, () => {
        const F = frame(vc, back, [1, 0, 0]);
        for (const k of [-1, 1]) {
          block(K, 'metal', at(F, 0, k * 0.054, 0.002), [0.068, 0.004, 0.005], 0.0015, [F.x, F.y, F.z]);
          block(K, 'metal', at(F, k * 0.065, 0, 0.002), [0.004, 0.057, 0.005], 0.0015, [F.x, F.y, F.z]);
        }
        const t = norm(add(F.y, mul(F.z, 0.7))),
          u = cross(F.x, t);
        for (let i = 0; i < 9; i++)
          block(K, 'anod', at(F, 0, -0.044 + i * 0.011, 0.002), [0.062, 0.006, 0.0012], 0.0005, [F.x, t, u]);
        for (const a of [-1, 1])
          for (const b of [-1, 1]) screw(K, 'metal', at(F, a * 0.065, b * 0.054, 0.007), back, 0.004, 0.003);
      });
      for (const y of [-0.12, -0.04, 0.04, 0.12]) {
        const c = [s * (h[0] - 0.022), y, zf];
        part('flange-bolts', c, 0.01, () => screw(K, 'anod', c, back, 0.009, 0.006, { washer: 'metal' }));
      }
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const c = [s * 0.15 + a * 0.06, 0.04 + b * 0.04, zf - 0.014];
          part('flange-bolts', c, 0.006, () => screw(K, 'anod', c, back, 0.005, 0.004));
        }
      latch([s * 0.15, 0.17, zf - 0.004], back, [s, 0, 0], 0.04);
    }
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * TAU,
        c = [Math.cos(a) * 0.052, -0.1 + Math.sin(a) * 0.052, zf - 0.003];
      part('flange-bolts', c, 0.006, () => screw(K, 'metal', c, back, 0.0055, 0.005));
    }
  }
  K.q = q0;
  K.detail = d0;
}
