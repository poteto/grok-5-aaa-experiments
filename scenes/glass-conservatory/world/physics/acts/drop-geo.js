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
  anyPerp,
  rotateAxis,
  makeRng,
  noise3,
} from '../../gen/plants-flora.js';
import { clamp, mix, ss, ap, ad } from './brush-rig.js';

const TAU = 6.283185,
  UP = [0, 1, 0];
const STRIDE = { position: 3, normal: 3, uv: 2, color: 4, extra: 4 };

export class Bin {
  constructor() {
    this.m = {};
    this.bind = [0, 0, 1];
  }
  of(mat) {
    return (this.m[mat] ||= { position: [], normal: [], uv: [], color: [], extra: [], bind: [], index: [], n: 0 });
  }
  v(o, p, n, u, w, c, ao, ex, b = this.bind) {
    o.position.push(p[0], p[1], p[2]);
    o.normal.push(n[0], n[1], n[2]);
    o.uv.push(u, w);
    o.color.push(c[0], c[1], c[2], ao);
    o.extra.push(ex[0], ex[1], ex[2], ex[3]);
    const k = typeof b === 'function' ? b(p) : b;
    o.bind.push(k[0], k[1], k[2]);
    return o.n++;
  }
  grid(mat, nu, nv, fn, ex, { wrap = false, hint } = {}) {
    const o = this.of(mat),
      W = nu + 1,
      G = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) G.push(fn(i / nu, j / nv));
    const P = (i, j) => G[clamp(j, 0, nv) * W + (wrap ? (i + nu) % nu : clamp(i, 0, nu))][0];
    const N = G.map((_, k) => {
      const i = k % W,
        j = (k / W) | 0;
      return cross(sub(P(i + 1, j), P(i - 1, j)), sub(P(i, j + 1), P(i, j - 1)));
    });
    const mid = (nv >> 1) * W + (nu >> 1),
      flip = hint && dot(N[mid], hint(G[mid][0])) < 0;
    const b = o.n;
    G.forEach(([p, c, ao = 1, uv], k) => {
      let n = N[k];
      if (len(n) < 1e-12) n = hint ? hint(p) : [0, 1, 0];
      n = norm(n);
      if (flip) n = scale(n, -1);
      this.v(o, p, n, uv ? uv[0] : (k % W) / nu, uv ? uv[1] : ((k / W) | 0) / nv, c, ao, ex);
    });
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = b + j * W + i,
          c = a + W;
        if (flip) o.index.push(a, c + 1, a + 1, a, c, c + 1);
        else o.index.push(a, a + 1, c + 1, a, c + 1, c);
      }
  }
  mesh(mat, m, v0 = 0, i0 = 0) {
    const o = this.of(mat),
      b = o.n,
      d = m.d;
    for (let v = v0; v < m.n; v++) {
      const q = v * 20;
      this.v(
        o,
        [d[q], d[q + 1], d[q + 2]],
        [d[q + 3], d[q + 4], d[q + 5]],
        d[q + 6],
        d[q + 7],
        [d[q + 8], d[q + 9], d[q + 10]],
        d[q + 11],
        [d[q + 16], d[q + 17], d[q + 18], d[q + 19]],
      );
    }
    for (let i = i0; i < m.ni; i++) o.index.push(b + m.idx[i] - v0);
  }
  parts(M) {
    return Object.entries(this.m)
      .filter((e) => e[1].index.length)
      .map(([mat, o]) => {
        const geometry = { index: Uint32Array.from(o.index), wind: new Float32Array(o.n * 4) };
        for (const ch in STRIDE) geometry[ch] = Float32Array.from(o[ch]);
        if (M)
          for (let v = 0; v < o.n * 3; v += 3) {
            const g = geometry.position,
              n = geometry.normal;
            g.set(ap(M, [g[v], g[v + 1], g[v + 2]]), v);
            n.set(ad(M, [n[v], n[v + 1], n[v + 2]]), v);
          }
        return {
          name: 'drop-' + mat,
          mat,
          geometry,
          skin: new Float32Array(o.n * 2).fill(-1),
          bind: Float32Array.from(o.bind),
          doubleSided: true,
          ...(mat === 'skin' ? { mat: 'matte', material: SKIN } : {}),
        };
      });
  }
}

export function rachis(B, S, K, seg = 8) {
  const o = B.of('leaf'),
    G = K.rings,
    n = G.length - 1,
    rows = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < 3; i++) {
      const f = i / 3;
      rows.push({
        u: mix(G[j].u, G[j + 1].u, f),
        c: mix3(G[j].c, G[j + 1].c, f),
        col: G[j].col.map((x, q) => mix(x, G[j + 1].col[q], f)),
      });
    }
  rows.push(G[n]);
  const m = rows.length - 1,
    base = o.n,
    Fr = [];
  let A = anyPerp(norm(sub(rows[1].c, rows[0].c)));
  rows.forEach((w, j) => {
    const T = norm(sub(rows[Math.min(m, j + 1)].c, rows[Math.max(0, j - 1)].c));
    A = norm(madd(A, T, -dot(A, T)));
    Fr.push([A, cross(T, A)]);
  });
  rows.forEach((w, j) => {
    const b = S.bind(w.u, S.b0),
      R = S.radius(w.u);
    for (let i = 0; i <= seg; i++) {
      const a = ((i % seg) / seg) * TAU,
        N = add(scale(Fr[j][0], Math.cos(a)), scale(Fr[j][1], Math.sin(a)));
      B.v(o, madd(w.c, N, R), N, i / seg, w.u, w.col, w.col[3], K.ex, b);
    }
  });
  for (let j = 0; j < m; j++)
    for (let i = 0; i < seg; i++) {
      const a = base + j * (seg + 1) + i,
        c = a + seg + 1;
      o.index.push(a, a + 1, c + 1, a, c + 1, c);
    }
}

const SKIN = {
  kind: 'custom',
  name: 'drop-skin',
  noMerge: true,
  doubleSided: true,
  wgsl: /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let d1 = dpdx(si.wp); let d2 = dpdy(si.wp); let u1 = dpdx(si.uv); let u2 = dpdy(si.uv);
  let a = si.uv.x * 6.283185; let t = si.uv.y;
  let rp = si.extra.y; let rk = si.extra.z;
  let ring = vec3f(cos(a), t * 2.2, sin(a));
  let p = ring + vec3f(si.extra.w * 40.0);
  let n1 = vnoise3(p * vec3f(6.0, 1.5, 6.0)); let n2 = vnoise3(p * 14.0); let n3 = vnoise3(p * 34.0);
  let env = smoothstep(0.03, 0.14, t) * (1.0 - smoothstep(0.8, 0.97, t));
  let ph = si.extra.x * a + rp + 0.5 * sin(3.0 * a + rp) + 0.6 * sin(t * 4.0 + rp) + (n1 - 0.5) * 2.2;
  let w = 0.5 + 0.5 * cos(ph);
  let crest = smoothstep(0.6, 1.0, w) * env * rk * (0.1 + 1.4 * n1) * (0.5 + n2);
  let groove = (1.0 - smoothstep(0.0, 0.6, w)) * env * rk;
  let fine = vnoise3(p * vec3f(22.0, 2.5, 22.0));
  var c = si.col.rgb * (0.8 + 0.4 * n1) * (0.88 + 0.24 * fine) * (1.0 - 0.2 * groove * (0.5 + n2));
  c = mix(c, c * vec3f(1.9, 1.7, 1.6) + vec3f(0.0015, 0.001, 0.0012), saturate(crest) * 0.6);
  c = mix(c, c * 1.25 + vec3f(0.002, 0.002, 0.0035), smoothstep(0.5, 0.85, n2) * 0.5);
  c = mix(c, vec3f(0.08, 0.065, 0.065), smoothstep(0.8, 0.9, n3) * 0.45 * env);
  let e = t + (n2 - 0.5) * 0.008;
  let halo = 1.0 - smoothstep(0.025, 0.05, e);
  let lip = 1.0 - smoothstep(0.016, 0.023, e);
  let hole = 1.0 - smoothstep(0.006, 0.012, e + 0.003 * cos(3.0 * a));
  c = mix(c, c * vec3f(1.5, 1.1, 0.9), halo * 0.6);
  c = mix(c, vec3f(0.05, 0.022, 0.018) * (0.7 + 0.5 * (0.5 + 0.5 * cos(7.0 * a))), lip);
  c = mix(c, vec3f(0.006, 0.003, 0.003), hole);
  let c2 = cross(d2, si.n); let c1 = cross(si.n, d1); let sg = select(1.0, -1.0, dot(d1, c2) < 0.0);
  let T = (c2 * u1.x + c1 * u2.x) * sg;
  let g = -sin(ph) * 0.22 * env * rk;
  s.n = normalize(si.n - T * (inverseSqrt(max(dot(T, T), 1e-30)) * g));
  s.albedo = c;
  s.roughness = 0.75; s.specular = -0.3; s.ao = si.col.a;
  return s;
}`,
};

export function wood(
  B,
  P,
  rad,
  {
    col = [0.13, 0.115, 0.095],
    style = 3,
    seg = 10,
    seed = 1,
    moss = 0,
    cap = true,
    mat = 'bark',
    ex,
    col1,
    grain = 1,
    rough = 0,
  } = {},
) {
  const n = P.length - 1,
    F = [],
    acc = [0];
  let A = anyPerp(norm(sub(P[1], P[0])));
  for (let j = 0; j <= n; j++) {
    const T = norm(sub(P[Math.min(n, j + 1)], P[Math.max(0, j - 1)]));
    A = norm(madd(A, T, -dot(A, T)));
    F.push([T, A, cross(T, A)]);
    if (j) acc.push(acc[j - 1] + len(sub(P[j], P[j - 1])));
  }
  const dir = (j, u) => {
    const a = (u % 1) * TAU;
    return add(scale(F[j][1], Math.cos(a)), scale(F[j][2], Math.sin(a)));
  };
  const circ = TAU * rad(0.3, 0),
    E = ex || [style, moss, 0.05, (seed * 0.618) % 1];
  const rows = cap ? n + 2 : n;
  B.grid(
    mat,
    seg,
    rows,
    (u, v) => {
      const r = Math.round(v * rows),
        j = Math.min(n, r),
        t = j / n,
        N = dir(j, u);
      let R = rad(t, u * TAU),
        off = P[j];
      if (rough) {
        const s_ = acc[j],
          fade = ss(0, 0.05, t) * ss(1, 0.95, t);
        R *=
          1 +
          rough *
            (0.3 * (noise3(N[0] * 1.2 + seed, s_ * 22 + N[1], N[2] * 1.2, 5) - 0.5) +
              0.25 * (noise3(seed, s_ * 7, 1.5, 9) - 0.5) +
              0.07 * Math.sin(3 * u * TAU + s_ * 9));
        off = madd(
          madd(off, F[j][1], rough * fade * R * 0.9 * (noise3(seed, s_ * 9, 3.5, 4) - 0.5)),
          F[j][2],
          rough * fade * R * 0.9 * (noise3(seed, s_ * 9, 8.5, 6) - 0.5),
        );
      }
      const k =
        0.78 +
        0.44 * noise3(N[0] * 1.5 + seed, acc[j] * 9, N[2] * 1.5, 7) +
        0.25 * (noise3(N[0] * 3 + seed, acc[j] * 40, N[2] * 3, 11) - 0.5);
      const tip = r > n ? (r - n) / 2 : 0,
        p = madd(madd(off, N, R * Math.cos(tip * 1.5)), F[j][0], R * 0.8 * tip);
      const kk = rough ? k * (0.75 + 0.5 * noise3(N[0] * 2 + seed, acc[j] * 14, N[2] * 2, 17)) : k;
      return [
        p,
        scale(col1 ? mix3(col, col1, ss(0.3, 1, t)) : col, kk),
        0.8 + 0.2 * clamp(N[1] * 0.5 + 0.5),
        mat === 'bark' ? [u * circ * grain, (acc[j] + tip * R) * grain] : [u, t],
      ];
    },
    E,
    {
      wrap: true,
      hint: (p) => {
        let b = P[0],
          d = 1e9;
        for (const q of P) {
          const e = len(sub(p, q));
          if (e < d) {
            d = e;
            b = q;
          }
        }
        return sub(p, b);
      },
    },
  );
  if (mat === 'bark' && seed === 8 && n === 64) dressTwig(B, P, col);
}

export const TWIG_LEAVES = [
  [0.1, 0.5, 0.9, -0.5, 0.1],
  [0.28, -0.3, 1, -0.6, 0.09],
  [0.46, 0.7, 0.8, -0.6, 0.085],
  [0.64, -0.1, 0.8, -1, 0.085],
  [0.97, 0.7, 0.7, -0.5, 0.075],
];

function dressTwig(B, P, col) {
  const keep = B.bind,
    n = P.length - 1,
    at = (u) => P[Math.round(u * n)],
    s = Math.sign(P[n][0] - P[0][0]) || 1,
    r = makeRng(808);
  const on = (q) => {
    B.bind = typeof keep === 'function' ? keep(q) : keep;
  };
  for (const [u, x, y, z, L] of TWIG_LEAVES) {
    const q = at(u);
    on(q);
    leaf(B, r, q, [s * x, y, z], [0, 0.6, 1], L, {
      age: r.range(0.3, 0.5),
      fine: 0.7,
      pet: 0.35,
      lift: true,
      ok: (c) => c[1] > q[1] + 0.01 && c[2] < q[2],
    });
  }
  for (const [u, x, y, z, L] of [
    [0.16, 0.7, 0.7, 0.3, 0.012],
    [0.36, 0.8, -0.4, 0.5, 0.01],
    [0.68, 0.7, 0.7, 0.4, 0.011],
    [1, 1, 0.4, 0, 0.014],
  ]) {
    const q = at(u),
      e = norm([s * x, y, z]);
    on(q);
    wood(B, [q, madd(q, e, L * 0.5), madd(q, e, L)], (t) => 0.003 * (1 - 0.6 * t) * (1 + 0.3 * Math.sin(t * 3)), {
      col: mix3(col, [0.06, 0.07, 0.025], 0.6),
      seg: 6,
      mat: 'leaf',
      ex: [3, 0.4, 0.3, 0.1],
    });
  }
  B.bind = keep;
}

export const TONES = {
  bronze: {
    green: [0.03, 0.036, 0.012],
    body: [0.016, 0.0078, 0.0115],
    blush: [0.012, 0.0055, 0.0115],
    bruise: [0.009, 0.005, 0.007],
    fleck: [0.09, 0.075, 0.07],
    bloom: [0.019, 0.014, 0.023],
  },
  plum: {
    green: [0.08, 0.095, 0.026],
    body: [0.085, 0.04, 0.06],
    blush: [0.05, 0.022, 0.048],
    bruise: [0.026, 0.014, 0.02],
    fleck: [0.16, 0.14, 0.15],
    bloom: [0.1, 0.09, 0.12],
  },
  ochre: {
    green: [0.065, 0.082, 0.024],
    body: [0.12, 0.095, 0.042],
    blush: [0.09, 0.055, 0.035],
    bruise: [0.04, 0.026, 0.016],
    fleck: [0.17, 0.15, 0.1],
    bloom: [0.13, 0.12, 0.08],
  },
};

export function figShape(R, seed) {
  const r = makeRng(seed),
    ph = r() * 50,
    lg = r.range(1.6, 1.8),
    lean = r.range(0.1, 0.22),
    la = r() * TAU,
    neck = r.range(0.17, 0.21),
    ribs = r.int(11, 14),
    sq = r.range(0.92, 0.98),
    belly = r.range(0.27, 0.31);
  const y0 = -0.82 * R,
    y1 = lg * R,
    L = [Math.cos(la), 0, Math.sin(la)];
  const rad = (t) => {
    if (t < belly) {
      const u = (belly - t) / belly;
      return R * Math.sqrt(Math.max(0, 1 - u ** 2.3));
    }
    const u = (t - belly) / (1 - belly),
      e = Math.sqrt(Math.max(0, 1 - Math.min(1, u * 1.15) ** 2)),
      c = (1 - u) ** 2.0;
    return R * (neck + (1 - neck) * mix(e, c, ss(0.05, 0.75, u)));
  };
  const axis = (t) => {
    const y = t < belly ? y0 * (1 - t / belly) : (y1 * (t - belly)) / (1 - belly);
    return madd([0, y + (t < 0.05 ? 0.08 * R * (1 - t / 0.05) : 0), 0], L, lean * R * ss(0.3, 1, t) ** 1.3);
  };
  return { R, ph, y0, y1, L, rad, axis, ribs, sq, top: axis(1), stalk: 0.25 * R, belly, neck };
}

export function fig(
  B,
  S,
  M,
  { ripe = 1, worn = 0, tone = TONES.bronze, nu = 28, nv = 20, mat = 'skin', mode = 5, vary = 1, form } = {},
) {
  const r = makeRng((S.ph * 1000) | 0),
    R = S.R,
    ph = S.ph,
    cheek = norm([r.range(-1, 1), r.range(-0.6, 0.1), r.range(-1, 1)]);
  const spots = Array.from({ length: 2 + Math.round(worn * 4) }, () => ({
    d: norm([r.range(-1, 1), r.range(-0.8, 0.6), r.range(-1, 1)]),
    s: r.range(0.9, 0.96) - worn * 0.1,
  }));
  const v2 = makeRng(((S.ph * 7919) | 0) + 17),
    hero = !form;
  let [wide, tall, full] = form || [1.0, 1, 0.1];
  if (form && !worn) {
    wide = 1 + (wide - 1) * 1.2;
    tall = 1 + (tall - 1) * 1.2;
    full *= 1.1;
  }
  if (worn) full *= 1.2;
  const ribs = hero ? 13 : 12 + Math.floor(v2() * 5),
    rp = v2() * TAU,
    ribK = hero ? 0.3 : v2.range(0.25, 0.4);
  const ex = mat === 'leaf' ? [mode, 0.5, r(), mode === 4 ? 0.04 : 0.0] : [ribs, rp, ribK, r()];
  const neck = S.neck * (hero ? 0.85 : v2.range(0.75, 1.05)),
    pw = 1.9 - 1.0 * full,
    reach = clamp(1.0 + 0.2 * full, 0.9, 1.15);
  const rad = (t) => {
    if (t < S.belly) return S.rad(t);
    const u = (t - S.belly) / (1 - S.belly),
      w = Math.min(1, u / reach);
    return R * (neck * (1 - 0.15 * u) + (1 - neck) * (1 - w * w * (1.5 - 0.5 * w)) ** pw);
  };
  const amp = hero ? 0.6 : 1.0;
  const lop = amp * v2.range(0.06, 0.11),
    lopA = v2() * TAU,
    flat = amp * v2.range(0.02, 0.07),
    bend = (hero ? 0.08 : v2.range(0.08, 0.2)) * R,
    bendA = v2() * TAU;
  const hue = hero ? 0 : v2.range(-1, 1),
    gain = hero ? 1 : v2.range(0.85, 1.2);
  const body = scale(
      [tone.body[0] * (1 + 0.15 * hue), tone.body[1] * (1 - 0.1 * hue), tone.body[2] * (1 + 0.2 * hue)],
      gain,
    ),
    blush = scale(tone.blush, gain);
  const nz = (d, f, s) => noise3(d[0] * f + ph, d[1] * f + s, d[2] * f, s) - 0.5;
  B.grid(
    mat,
    nu,
    nv,
    (u, v) => {
      const t = v < 0.5 ? 0.5 * (v * 2) ** 1.6 : 0.5 + 0.5 * ((v - 0.5) * 2),
        a = (u % 1) * TAU,
        rd = [Math.cos(a), 0, Math.sin(a)];
      const d = norm([rd[0], (t - 0.3) * 2.4, rd[2]]),
        m = nz(d, 1.6, 3),
        f = nz(d, 4.5, 5);
      const streak = nz([rd[0] * 1.6, t * 0.8, rd[2] * 1.6], 4, 21);
      const env = ss(0.02, 0.12, t) * (1 - ss(0.8, 0.97, t)),
        rib = Math.cos(ribs * a + rp + 0.5 * Math.sin(3 * a + rp) + 0.6 * Math.sin(t * 4 + rp)) * env;
      let dent = 0;
      for (const s of spots) dent = Math.max(dent, ss(s.s - 0.06, s.s + 0.04, dot(d, s.d) + 0.3 * f));
      const hold = 1 - ss(0.75, 1, t);
      const build =
        1 +
        hold *
          (wide -
            1 +
            lop * Math.cos(a - lopA) * Math.sin(Math.PI * t) -
            flat * Math.max(0, -Math.cos(a - lopA - 1.3)) ** 3);
      const k =
        build *
        (1 + 0.05 * m + 0.01 * f + 0.015 * ribK * rib - (0.02 + 0.1 * worn) * dent) *
        (t > 0.97 ? 1 - (t - 0.97) * 20 : 1);
      const ax = S.axis(t),
        q = Math.max(0.0004, rad(t) * k),
        bow = bend * Math.sin(Math.PI * clamp((t - 0.35) / 0.65)) ** 1.5;
      const pit = 0.06 * R * ss(0.02, 0.0, t);
      const p = [
        ax[0] + rd[0] * q + Math.cos(bendA) * bow,
        S.y1 + (ax[1] + pit - S.y1) * tall,
        ax[2] + rd[2] * q * S.sq + Math.sin(bendA) * bow,
      ];
      const ripen = clamp(
        ripe * 1.5 + 0.1 - (ripe < 0.3 ? 0.5 : 0) + 0.6 * m + 0.3 * streak + 0.05 * rib - 1.0 * ss(0.62, 0.98, t),
      );
      let c = mix3(tone.green, body, ripen);
      c = mix3(
        c,
        blush,
        clamp(ripe * 1.3 - 0.2) * ss(-0.8, 0.6, 0.6 * dot(d, cheek) + 1.4 * m + 0.8 * streak + 0.8 * (0.5 - t)),
      );
      c = mix3(c, tone.bloom, 0.4 * ripen * ss(0.0, 0.35, f + 0.4 * m));
      c = mix3(c, tone.bruise, dent * (0.4 + 0.4 * worn));
      if (worn) c = scale(mix3(c, tone.bruise, 0.2 * worn), 1 + 0.9 * worn);
      return [
        ap(M, p),
        c,
        0.95 - 0.25 * ss(0.88, 1, t) - 0.04 * Math.max(0, -rib),
        mat === 'skin' ? [u, t] : [0.02 + 0.55 * u, 0.05 + 0.5 * v],
      ];
    },
    ex,
    { wrap: true, hint: (p) => sub(p, ap(M, [0, 0, 0])) },
  );
  const top = S.top,
    end = figEnd(S);
  const P = [madd(top, [0, -1, 0], 0.2 * R), top, mix3(top, end, 0.5), end].map((p) => ap(M, p));
  wood(B, P, (t) => R * mix(0.15, 0.11, ss(0, 0.5, t)) * (t > 0.9 ? 1.3 : 1), {
    col: mix3([0.05, 0.055, 0.02], [0.045, 0.03, 0.018], worn),
    seg: 7,
    mat: 'leaf',
    ex: [3, 0.4, 0.3, 0.1],
  });
  return ap(M, end);
}
export const figEnd = (S) => add(S.top, [S.L[0] * 0.1 * S.R, S.stalk, S.L[2] * 0.1 * S.R]);

const LEAF_TAG = 7;

export function leaf(
  B,
  r0,
  p,
  d,
  up,
  L,
  { age = 0.4, fine = 1, col = [0.01, 0.026, 0.007], pet = 0.3, hang = 0.5, ok, lift = false } = {},
) {
  r0.range(0, 1);
  r0.range(0, 1);
  r0.gauss();
  r0();
  if (r0() < 0.2) r0.range(0, 1);
  r0.range(0, 1);
  r0.range(0, 1);
  r0.gauss();
  r0();
  r0.range(0, 1);
  const m0 = r0() < 0.8 ? 5 : 3;
  r0.range(0, 1);
  r0.range(0, 1);
  r0.range(0, 1);
  for (let i = 0; i < m0; i++) {
    r0.gauss();
    r0.range(0, 1);
  }
  const r = makeRng(
    ((Math.abs(Math.sin(p[0] * 127.1 + p[1] * 311.7 + p[2] * 74.7 + d[0] * 19.3) * 43758.5453) % 1) * 1e9) | 0,
  );
  d = norm(d);
  const d0 = d,
    L0 = L;
  L = L0 * r.range(0.85, 1.12);
  pet *= r.range(0.8, 1.3);
  hang = r.range(0.15, 1.0);
  if (lift) hang *= 0.3;
  for (let i = 0; i < 6; i++) {
    const e = norm(add(d0, [r.gauss() * 0.45, r.gauss() * 0.4, r.gauss() * 0.45]));
    if (!ok || ok(madd(p, e, L * 0.8), L)) {
      d = e;
      break;
    }
  }
  const st = madd(madd(p, d, L * pet), UP, L * 0.07);
  wood(
    B,
    [p, madd(mix3(p, st, 0.5), UP, L * 0.035), madd(st, d, 0.004)],
    (t) => Math.max(0.0016, L * mix(0.02, 0.014, t)),
    { col: [0.045, 0.058, 0.02], seg: 5, mat: 'leaf', ex: [3, 0.4, 0.3, 0.2], cap: false },
  );
  const k = r.range(0.75, 1.25),
    y = r.range(-0.15, 0.15) + 0.4 * Math.max(0, age - 0.5),
    c = [col[0] * k * (1 + y), col[1] * k, col[2] * k * (1 - y)];
  const T = norm(madd(d, UP, -hang)),
    up2 = add(up, [r.gauss() * 0.6, r.gauss() * 0.25, 0.2 + Math.abs(r.gauss()) * 0.5]);
  let N = madd(up2, T, -dot(up2, T));
  N = len(N) < 0.05 ? anyPerp(T) : norm(N);
  N = rotateAxis(N, T, r.gauss() * 0.25);
  if (N[2] + 0.3 * N[1] < 0) N = scale(N, -1);
  const S = cross(N, T);
  const rnd = LEAF_TAG + r() * 0.99,
    dmg = r() < 0.2 ? r.range(0.1, 0.22) : 0,
    droop = r.range(0.4, 1.4) * (lift ? 0.5 : 1),
    cup = r.range(-0.15, 0.35),
    tw = r.gauss() * 0.35,
    ph = r() * 6;
  const ex = [1 + dmg, age * 0.8, rnd, r.range(0.3, 0.4)];
  const five = r() < 0.7,
    sp = r.range(0.75, 1.1),
    palm = r.range(0.32, 0.44),
    wid = r.range(0.27, 0.35);
  const lobes = (
    five
      ? [
          [-sp - 0.95, 0.56],
          [-sp, 0.86],
          [0, 1],
          [sp, 0.86],
          [sp + 0.95, 0.56],
        ]
      : [
          [-sp * 0.95, 0.84],
          [0, 1],
          [sp * 0.95, 0.84],
        ]
  ).map(([a, l]) => [a + r.gauss() * 0.07, l * r.range(0.88, 1.08)]);
  const edge = (ang) => {
    const dx = Math.cos(ang),
      dy = Math.sin(ang);
    let best = L * palm * (1 - 0.6 * ss(2.0, 2.9, Math.abs(ang)));
    for (const [b, m] of lobes) {
      const cb = Math.cos(b),
        sb = Math.sin(b),
        ux = dx * cb + dy * sb,
        uy = dy * cb - dx * sb;
      const A_ = 0.42 * m * L,
        B_ = wid * m * L * (1.2 - 0.25 * m),
        cx = -0.58 * m * L,
        qa = (ux / A_) ** 2 + (uy / B_) ** 2,
        qb = (2 * cx * ux) / A_ ** 2,
        qc = (cx / A_) ** 2 - 1,
        disc = qb * qb - 4 * qa * qc;
      if (disc > 0) best = Math.max(best, (-qb + Math.sqrt(disc)) / (2 * qa));
    }
    return best;
  };
  const span = 2.75,
    nu = fine > 0.8 ? 12 : fine > 0.5 ? 8 : 4,
    nv = fine > 0.8 ? 9 : fine > 0.5 ? 6 : 3;
  const vein = [c[0] * 2.0 + 0.012, c[1] * 1.6 + 0.014, c[2] * 1.5 + 0.003];
  const near = (ang, rn) => {
    let dv = 9,
      vl = 1;
    for (const [b, m] of lobes) {
      const e = Math.abs(Math.sin(ang - b)) * rn + (Math.cos(ang - b) < 0 ? 9 : 0);
      if (e < dv) {
        dv = e;
        vl = m;
      }
    }
    return [dv, vl];
  };
  const at = (f, lat) => {
    const rn = Math.hypot(f, lat) / L,
      ang = Math.atan2(lat, f),
      [dv] = near(ang, rn);
    const bulge = 0.03 * ss(0, 0.14, dv) * ss(0.05, 0.4, rn);
    const h =
      L *
      (cup * rn * rn -
        0.15 * rn * rn * rn +
        tw * (lat / L) * (f / L) +
        0.03 * Math.sin(ang * 8 + ph) * rn * rn +
        bulge);
    const sag = 0.5 * droop * L * Math.max(0, f / L + 0.1) ** 2 + 0.35 * droop * L * (lat / L) ** 2;
    return add(madd(madd(madd(st, T, f), S, lat), N, h), [0, -sag, 0]);
  };
  const o = B.of('leaf'),
    n0 = o.n,
    e2 = 0.002 * L,
    keys = [];
  lobes.forEach(([b, m], i) => {
    const lo = i ? (b - lobes[i - 1][0]) / 2 : b + span,
      hi = i < lobes.length - 1 ? (lobes[i + 1][0] - b) / 2 : span - b;
    const A = Array.from({ length: nu + 1 }, (_, j) => {
      const q0 = (j / nu) * 2 - 1,
        q = Math.sign(q0) * Math.abs(q0) ** 1.3;
      return [q, b + q * (q < 0 ? lo : hi)];
    });
    const E = A.map(([, ang]) => edge(ang)),
      base = o.n;
    B.grid(
      'leaf',
      nu,
      nv,
      (u, v) => {
        const j = Math.round(u * nu),
          [q, ang] = A[j],
          rr = Math.max(0.0015, E[j] * v),
          f = Math.cos(ang) * rr,
          lat = Math.sin(ang) * rr,
          rn = rr / L;
        const onV = j === nu / 2 ? 1 : 0;
        const cc = scale(
          mix3(c, vein, 0.55 * onV * (1 - 0.6 * v)),
          0.88 + 0.24 * noise3(f * 30 + ph, lat * 30, 0.5, 3),
        );
        keys.push([f, lat]);
        return [
          at(f, lat),
          cc,
          0.86 + 0.08 * ss(0, 0.5, rn),
          [0.5 + 0.36 * q * (0.4 + 0.6 * v), clamp(0.15 + (0.75 * rn) / m)],
        ];
      },
      ex,
      { hint: () => N },
    );
    for (let k2 = base; k2 < o.n; k2++) {
      const [f, lat] = keys[k2 - n0],
        P = at(f, lat);
      let n = norm(cross(sub(at(f, lat + e2), P), sub(at(f + e2, lat), P)));
      if (dot(n, N) < 0) n = scale(n, -1);
      o.normal[k2 * 3] = n[0];
      o.normal[k2 * 3 + 1] = n[1];
      o.normal[k2 * 3 + 2] = n[2];
    }
  });
  return madd(st, T, L * 0.45);
}
