//
export const TAU = Math.PI * 2;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const dist = (a, b) => len(sub(a, b));
export const norm = (a, d = [0, 1, 0]) => {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : d;
};
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
export const perp = (v, ax) => mad(v, ax, -dot(v, ax));
export const anyPerp = (ax) => norm(perp(Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], ax));
export const gauss = (x) => Math.exp(-x * x);

export function rng(seed = 1) {
  let a = (Math.imul(seed | 0, 2654435761) + 12345) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = (i, j, k = 0) => {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(i, j, s),
    b = hash(i + 1, j, s),
    c = hash(i, j + 1, s),
    d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y, s = 0) =>
  noise(x, y, s) * 0.57 + noise(x * 2.1 + 5.3, y * 2.1, s + 1) * 0.29 + noise(x * 4.3, y * 4.3 + 1.7, s + 2) * 0.14;

/*                                                                              */
export function samples(a, b, step, forced = [], gap = step * 0.45) {
  const n = Math.max(1, Math.round((b - a) / step)),
    out = [];
  const F = forced.filter((v) => v > a + gap * 0.5 && v < b - gap * 0.5).sort((x, y) => x - y);
  out.push(a);
  for (let i = 1; i < n; i++) {
    const v = a + ((b - a) * i) / n;
    if (!F.some((f) => Math.abs(f - v) < gap)) out.push(v);
  }
  let last = -1e9;
  for (const f of F)
    if (f - last > gap * 0.4) {
      out.push(f);
      last = f;
    }
  out.push(b);
  return out.sort((x, y) => x - y);
}

export class Kit {
  constructor(q = 1) {
    this.b = new Map();
    this.q = q;
    this.group = 'root';
    this.tag = null;
  }
  /*                                   */
  n(v, lo = 3) {
    return Math.max(lo, Math.round(v * this.q));
  }
  g(name) {
    const k = this.group + '|' + name;
    let g = this.b.get(k);
    if (!g) this.b.set(k, (g = { name, group: this.group, P: [], N: [], U: [], A: [], E: [], I: [], n: 0 }));
    return g;
  }
  v(g, p, n, u = 0, w = 0, ao = 1, e = 0) {
    g.P.push(p[0], p[1], p[2]);
    g.N.push(n[0], n[1], n[2]);
    g.U.push(u, w);
    g.A.push(ao);
    g.E.push(e);
    return g.n++;
  }
  /*                                                                       */
  grid(name, nu, nv, f, o = {}) {
    const g = this.g(name),
      base = g.n,
      W = nu + 1;
    let calc = false;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const r = f(i, j);
        if (!r[1]) calc = true;
        this.v(g, r[0], r[1] || [0, 0, 0], r[2] ?? 0, r[3] ?? 0, r[4] ?? 1, r[5] ?? 0);
      }
    const P = g.P,
      N = g.N,
      at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    let s = 0;
    const ref = o.out;
    for (let k = 0; k < 9; k++) {
      const i = Math.min(nu - 1, (((k * 0.37 + 0.3) % 1) * nu) | 0),
        j = Math.min(nv - 1, (((k * 0.61 + 0.4) % 1) * nv) | 0),
        a = base + j * W + i;
      const c = cross(sub(at(a + W + 1), at(a)), sub(at(a + W), at(a + 1)));
      const nn = calc
        ? typeof ref === 'function'
          ? ref(at(a))
          : ref || [0, 0, 0]
        : [N[a * 3], N[a * 3 + 1], N[a * 3 + 2]];
      s += dot(c, nn);
    }
    const flip = s < 0;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * W + i,
          b = a + 1,
          c = a + W + 1,
          d = a + W;
        if (!flip) g.I.push(a, b, c, a, c, d);
        else g.I.push(a, c, b, a, d, c);
      }
    if (calc) {
      const sg = flip ? -1 : 1;
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          let i0 = i - 1,
            i1 = i + 1;
          if (o.wrap) {
            if (i0 < 0) i0 = nu - 1;
            if (i1 > nu) i1 = 1;
          } else {
            i0 = Math.max(0, i0);
            i1 = Math.min(nu, i1);
          }
          const j0 = Math.max(0, j - 1),
            j1 = Math.min(nv, j + 1);
          let du = sub(at(base + j * W + i1), at(base + j * W + i0));
          if (len(du) < 1e-9) {
            const jj = j === 0 ? 1 : j - 1;
            du = sub(at(base + jj * W + i1), at(base + jj * W + i0));
          }
          const dv = sub(at(base + j1 * W + i), at(base + j0 * W + i));
          const n = mul(
              norm(cross(du, dv), (typeof ref === 'function' ? ref(at(base + j * W + i)) : ref) || [0, 1, 0]),
              sg,
            ),
            a = (base + j * W + i) * 3;
          N[a] = n[0];
          N[a + 1] = n[1];
          N[a + 2] = n[2];
        }
    }
    return { g, base, W };
  }
  tri(g, a, b, c) {
    g.I.push(a, b, c);
  }
  /*                                                                         */
  tube(name, pts, r, n = 12, o = {}) {
    const fr = frames(pts, o.up),
      S = [0];
    for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + dist(pts[i], pts[i - 1]));
    const R = typeof r === 'function' ? r : () => r,
      L = S[S.length - 1] || 1,
      flat = o.flat || 1;
    const calc = typeof r === 'function' && o.calc !== false;
    return this.grid(
      name,
      n,
      pts.length - 1,
      (i, j) => {
        const a = ((i % n) / n) * TAU,
          [u, v] = fr[j],
          c = Math.cos(a),
          s = Math.sin(a),
          rr = R(S[j], a, j);
        const d = add(mul(u, c), mul(v, s * flat));
        const nn = norm(add(mul(u, c * flat), mul(v, s)));
        const ao = o.ao ? o.ao(S[j], a, j) : 1;
        return [
          mad(pts[j], d, rr),
          calc ? null : nn,
          o.swap ? (i / n) * TAU * rr : S[j],
          o.swap ? S[j] : (i / n) * TAU * rr,
          ao,
          o.e ? o.e(S[j], a) : 0,
        ];
      },
      calc
        ? {
            wrap: true,
            out: (p) => {
              let best = 0,
                bd = 1e9;
              for (let j = 0; j < pts.length; j++) {
                const d = dist(p, pts[j]);
                if (d < bd) {
                  bd = d;
                  best = j;
                }
              }
              return sub(p, pts[best]);
            },
          }
        : {},
    );
  }
  /*                                                                                              */
  lathe(name, c, ax, prof, n = 24, o = {}) {
    ax = norm(ax);
    const u = o.u0 ? norm(perp(o.u0, ax)) : anyPerp(ax),
      v = cross(ax, u);
    const m = prof.length,
      sn = [];
    for (let k = 0; k < m - 1; k++) {
      const da = prof[k + 1][0] - prof[k][0],
        dr = prof[k + 1][1] - prof[k][1],
        l = Math.hypot(da, dr) || 1;
      sn.push([-dr / l, da / l]);
    }
    const rmax = Math.max(...prof.map((p) => p[1]));
    const shape = o.shape; //
    let run = 0;
    const acc = [0];
    for (let k = 1; k < m; k++) acc.push((run += Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1])));
    const nAt = (k, side) => {
      //
      const a = sn[side],
        b = sn[side === k ? k - 1 : k];
      if (b && a[0] * b[0] + a[1] * b[1] > (o.crease ?? 0.75)) {
        const x = a[0] + b[0],
          y = a[1] + b[1],
          l = Math.hypot(x, y);
        return [x / l, y / l];
      }
      return a;
    };
    //
    let k0 = 0;
    while (k0 < m - 1) {
      let k1 = k0 + 1;
      while (k1 < m - 1 && sn[k1 - 1][0] * sn[k1][0] + sn[k1 - 1][1] * sn[k1][1] > (o.crease ?? 0.75)) k1++;
      const ph = o.phase || 0;
      this.grid(
        name,
        n,
        k1 - k0,
        (i, j) => {
          const k = k0 + j,
            t = (i / n) * TAU + ph,
            d = add(mul(u, Math.cos(t)), mul(v, Math.sin(t)));
          const [a, r0, ao = 1] = prof[k],
            r = shape ? r0 * shape(t, k, a) : r0;
          const [na, nr] = nAt(k, j === 0 ? k : k - 1);
          return [
            mad(mad(c, ax, a), d, r),
            shape ? null : norm(add(mul(ax, na), mul(d, nr))),
            t * rmax,
            acc[k],
            ao,
            o.e || 0,
          ];
        },
        shape
          ? {
              wrap: true,
              out: (p) => {
                const mid = prof[(k0 + k1) >> 1],
                  s0 = sn[k0];
                const rad = norm(perp(sub(p, c), ax), u);
                return add(mul(ax, s0[0]), mul(rad, s0[1]));
              },
            }
          : {},
      );
      k0 = k1;
    }
  }
  /*                                        */
  knurl(name, c, ax, a0, a1, r, teeth = 24, depth = 0.0008, o = {}) {
    ax = norm(ax);
    const u = anyPerp(ax),
      v = cross(ax, u),
      per = this.q < 0.6 ? 2 : 4,
      n = teeth * per;
    const rows = o.diamond && this.q >= 0.6 ? Math.max(2, Math.round(((a1 - a0) / ((TAU * r) / teeth)) * 2)) : 1;
    const L = a1 - a0;
    this.grid(
      name,
      n,
      rows,
      (i, j) => {
        const t = ((i % n) / n) * TAU,
          d = add(mul(u, Math.cos(t)), mul(v, Math.sin(t))),
          ph = i / per;
        let h;
        if (rows > 1) {
          const A = Math.abs(((ph + j * 0.5) % 1) - 0.5) * 2,
            B = Math.abs(((ph - j * 0.5 + 1000) % 1) - 0.5) * 2;
          h = Math.min(A, B);
        } else
          h = per === 2 ? i % 2 : [0, 0.5, 1, 0.5][i % 4] * (o.square ? 0 : 1) + (o.square ? [0, 1, 1, 0][i % 4] : 0);
        const rr = r - depth * (1 - h);
        return [
          mad(mad(c, ax, a0 + (L * j) / rows), d, rr),
          null,
          (i / n) * TAU * r,
          a0 + (L * j) / rows,
          0.55 + 0.45 * h,
          (1 - h) * 0.5,
        ];
      },
      { wrap: true, out: (p) => perp(sub(p, c), ax) },
    );
  }
  /*                  */
  thread(name, c, ax, a0, a1, r, pitch = 0.003, depth = 0.001, o = {}) {
    ax = norm(ax);
    const u = anyPerp(ax),
      v = cross(ax, u),
      n = this.n(o.n || 24, 10),
      L = a1 - a0,
      rows = Math.max(2, Math.round((L / pitch) * (this.q < 0.6 ? 2 : 3)));
    const sg = o.inside ? -1 : 1;
    this.grid(
      name,
      n,
      rows,
      (i, j) => {
        const t = ((i % n) / n) * TAU,
          d = add(mul(u, Math.cos(t)), mul(v, Math.sin(t))),
          a = a0 + (L * j) / rows;
        const ph = (((a / pitch - i / n) % 1) + 1) % 1,
          h = 1 - Math.abs(ph - 0.5) * 2,
          end = smooth(0, pitch * 0.6, Math.min(a - a0, a1 - a));
        const rr = r - sg * depth * (1 - h) * end;
        return [mad(mad(c, ax, a), d, rr), null, (i / n) * TAU * r, a, (0.5 + 0.5 * h) * (o.ao ?? 1), (1 - h) * 0.5];
      },
      { wrap: true, out: (p) => mul(perp(sub(p, c), ax), sg) },
    );
  }
  /*                                                                                              */
  bolt(name, c, ax, r, h, o = {}) {
    const n = this.n(r > 0.008 ? 12 : 6, 6),
      wash = o.washer || name,
      dark = o.dark || name;
    if (this.q < 0.4) {
      this.lathe(
        name,
        c,
        ax,
        [
          [0, r],
          [h, r],
          [h, 0],
        ],
        6,
      );
      return;
    }
    const wh = h * 0.22;
    this.lathe(
      wash,
      c,
      ax,
      [
        [-0.0005, r * 1.18, 0.6],
        [wh, r * 1.14],
        [wh, r * 0.9, 0.7],
      ],
      n,
    );
    const hr = r * 0.95;
    if (o.hex) {
      const hex = (t) =>
        Math.cos(Math.PI / 6) / Math.cos((((t % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3)) - Math.PI / 6);
      this.lathe(
        name,
        c,
        ax,
        [
          [wh, hr * 1.05, 0.7],
          [h * 0.82, hr * 1.05],
          [h, hr * 0.88],
          [h, 0],
        ],
        r > 0.006 ? 12 : 6,
        { shape: (t, k) => (k < 2 ? hex(t) : k === 2 ? 1 : 1), crease: 0.5 },
      );
    } else {
      this.lathe(
        name,
        c,
        ax,
        [
          [wh, hr, 0.7],
          [h * 0.8, hr],
          [h, hr * 0.82],
          [h, hr * 0.5],
        ],
        n,
      );
      this.lathe(
        dark,
        c,
        ax,
        [
          [h, hr * 0.52, 0.7],
          [h * 0.45, hr * 0.5, 0.3],
          [h * 0.45, 0, 0.3],
        ],
        6,
        { e: 0.6 },
      );
    }
  }
  /*               */
  rbox(
    name,
    c,
    hs,
    ch,
    E = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    o = {},
  ) {
    ch = Math.min(ch, hs[0] * 0.95, hs[1] * 0.95, hs[2] * 0.95);
    const seg = o.seg ?? (this.q < 0.6 ? 1 : ch > 0.004 ? 3 : 2);
    const W = (p) => [0, 1, 2].map((i) => c[i] + E[0][i] * p[0] + E[1][i] * p[1] + E[2][i] * p[2]),
      D = (p) => [0, 1, 2].map((i) => E[0][i] * p[0] + E[1][i] * p[1] + E[2][i] * p[2]);
    //
    const S = hs.map((v) => {
      const out = [];
      for (let i = seg; i >= 0; i--) out.push(-(v - ch) - ch * Math.tan(((i / seg) * Math.PI) / 4));
      for (let i = 0; i <= seg; i++) out.push(v - ch + ch * Math.tan(((i / seg) * Math.PI) / 4));
      return out;
    });
    for (let a = 0; a < 3; a++)
      for (const s of [-1, 1]) {
        if (o.skip && o.skip(a, s)) continue;
        const b = (a + 1) % 3,
          d = (a + 2) % 3;
        this.grid(name, S[b].length - 1, S[d].length - 1, (i, j) => {
          const q = [0, 0, 0];
          q[a] = s * hs[a];
          q[b] = S[b][i];
          q[d] = S[d][j];
          const k = q.map((v, m) => clamp(v, -hs[m] + ch, hs[m] - ch)),
            n = norm(sub(q, k));
          return [W(mad(k, n, ch)), D(n), q[b], q[d], o.ao ?? 1, 0];
        });
      }
  }
  /* 
                                                                                    
                                                                                
                                                                      
   */
  plate(name, F, hw, hh, ht, o = {}) {
    const ch = Math.min(o.ch ?? 0.002, ht * 0.8, hw * 0.3, hh * 0.3),
      cr = Math.max(o.r ?? ch * 1.5, ch * 1.05);
    const W = (x, y, z) => [0, 1, 2].map((i) => F.c[i] + F.x[i] * x + F.y[i] * y + F.z[i] * z),
      D = (x, y, z) => [0, 1, 2].map((i) => F.x[i] * x + F.y[i] * y + F.z[i] * z);
    const cs = this.q < 0.6 || o.pockets?.length > 2 ? 2 : 3;
    const outline = (w, h, r, cx = 0, cy = 0) => {
      const out = [];
      r = Math.min(r, w, h);
      for (let k = 0; k < 4; k++) {
        const sx = k === 0 || k === 3 ? 1 : -1,
          sy = k < 2 ? 1 : -1;
        for (let i = 0; i <= cs; i++) {
          const a = ((k + i / cs) * Math.PI) / 2;
          out.push([
            cx + sx * (w - r) + Math.cos(a) * r,
            cy + sy * (h - r) + Math.sin(a) * r,
            Math.cos(a),
            Math.sin(a),
          ]);
        }
      }
      out.push(out[0]);
      return out;
    };
    //
    const bs = this.q < 0.6 ? 1 : 2,
      rings = [[0, -ht, 0]];
    for (let i = 0; i <= bs; i++) {
      const a = ((i / bs) * Math.PI) / 2;
      rings.push([ch * (1 - Math.cos(a)), ht - ch + ch * Math.sin(a), a]);
    }
    const R = rings.map(([ins]) => outline(hw - ins, hh - ins, cr - ins));
    this.grid(name, R[0].length - 1, rings.length - 1, (i, j) => {
      const p = R[j][i],
        a = rings[j][2];
      return [
        W(p[0], p[1], rings[j][1]),
        D(p[2] * Math.cos(a), p[3] * Math.cos(a), Math.sin(a)),
        i * 0.01 + p[0],
        rings[j][1] + p[1] * 0.5,
        j === 0 ? 0.7 : 1,
      ];
    });
    const top = R[R.length - 1];
    const pk = (o.pockets || []).filter((p) => p.w > 0.002 && p.h > 0.002);
    if (!pk.length || this.q < 0.4) {
      this.fan(name, top, W, D(0, 0, 1), ht);
      return;
    }
    //
    const tw = hw - ch,
      th = hh - ch,
      tr = Math.max(cr - ch, 0.0003);
    const g = this.g(name),
      up = D(0, 0, 1);
    const quad = (pts, z = ht, ao = 1) => {
      const ids = pts.map((p) => this.v(g, W(p[0], p[1], z), up, p[0], p[1], ao));
      this.poly(g, ids, up);
    };
    //
    const iw = tw - tr,
      ih = th - tr;
    //
    const ys = [-ih, ih];
    for (const p of pk) ys.push(clamp(p.y - p.h, -ih, ih), clamp(p.y + p.h, -ih, ih));
    const Y = [...new Set(ys.map((v) => +v.toFixed(6)))].sort((a, b) => a - b);
    //
    quad([
      [-iw, ih],
      [iw, ih],
      [iw, th],
      [-iw, th],
    ]);
    quad([
      [-iw, -th],
      [iw, -th],
      [iw, -ih],
      [-iw, -ih],
    ]);
    quad([
      [iw, -ih],
      [tw, -ih],
      [tw, ih],
      [iw, ih],
    ]);
    quad([
      [-tw, -ih],
      [-iw, -ih],
      [-iw, ih],
      [-tw, ih],
    ]);
    for (let k = 0; k < 4; k++) {
      const sx = k === 0 || k === 3 ? 1 : -1,
        sy = k < 2 ? 1 : -1;
      quad([[sx * iw, sy * ih], ...top.slice(k * (cs + 1), (k + 1) * (cs + 1))]);
    }
    for (let r = 0; r < Y.length - 1; r++) {
      const y0 = Y[r],
        y1 = Y[r + 1],
        ym = (y0 + y1) / 2;
      if (y1 - y0 < 1e-6) continue;
      const row = pk.filter((p) => p.y - p.h < ym && p.y + p.h > ym).sort((a, b) => a.x - b.x);
      let x = -iw;
      for (const p of row) {
        const x0 = Math.max(x, p.x - p.w);
        if (x0 > x + 1e-6)
          quad([
            [x, y0],
            [x0, y0],
            [x0, y1],
            [x, y1],
          ]);
        x = Math.max(x, p.x + p.w);
      }
      if (iw > x + 1e-6)
        quad([
          [x, y0],
          [iw, y0],
          [iw, y1],
          [x, y1],
        ]);
    }
    for (const p of pk) {
      const r = Math.min(p.r ?? Math.min(p.w, p.h) * 0.5, p.w, p.h),
        d = Math.min(p.d ?? 0.003, ht * 1.8),
        b = Math.min(0.0008, d * 0.4, r * 0.5);
      const O = outline(p.w, p.h, r, p.x, p.y);
      for (let k = 0; k < 4; k++) {
        const sx = k === 0 || k === 3 ? 1 : -1,
          sy = k < 2 ? 1 : -1;
        quad([[p.x + sx * p.w, p.y + sy * p.h], ...O.slice(k * (cs + 1), (k + 1) * (cs + 1))]);
      }
      const fl = Math.min(b * 1.5, r * 0.6, d * 0.4);
      const L = [
        [O, ht, 0.7, 1, 0],
        [outline(p.w - b, p.h - b, Math.max(r - b, 0.0002), p.x, p.y), ht - b, 0.2, 0.8, 0.2],
        [outline(p.w - b, p.h - b, Math.max(r - b, 0.0002), p.x, p.y), ht - d + fl, 0.2, 0.5, 0.5],
        [outline(p.w - b - fl, p.h - b - fl, Math.max(r - b - fl, 0.0002), p.x, p.y), ht - d, 0.9, 0.55, 0.45],
      ];
      const look = p.look || name;
      this.grid(look, O.length - 1, 3, (i, j) => {
        const [Q, z, nz, ao, e] = L[j],
          q = Q[i],
          s = Math.sqrt(1 - nz * nz);
        return [W(q[0], q[1], z), D(-q[2] * s, -q[3] * s, nz), q[0] + z, q[1] + z * 0.7, ao, e];
      });
      this.fan(look, L[3][0], W, up, ht - d, p.ao ?? 0.72, p.e ?? 0.3, [p.x, p.y]);
    }
  }
  fan(name, O, W, n, z, ao = 1, e = 0, c = [0, 0]) {
    const g = this.g(name),
      m = this.v(g, W(c[0], c[1], z), n, c[0], c[1], ao, e),
      ids = O.slice(0, -1).map((p) => this.v(g, W(p[0], p[1], z), n, p[0], p[1], ao, e));
    const P = (i) => [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]];
    const fl = dot(cross(sub(P(ids[0]), P(m)), sub(P(ids[1]), P(m))), n) < 0;
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i],
        b = ids[(i + 1) % ids.length];
      fl ? g.I.push(m, b, a) : g.I.push(m, a, b);
    }
  }
  poly(g, ids, n) {
    const P = (i) => [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]];
    let s = 0;
    for (let i = 1; i < ids.length - 1; i++)
      s += dot(cross(sub(P(ids[i]), P(ids[0])), sub(P(ids[i + 1]), P(ids[0]))), n);
    for (let i = 1; i < ids.length - 1; i++)
      s >= 0 ? g.I.push(ids[0], ids[i], ids[i + 1]) : g.I.push(ids[0], ids[i + 1], ids[i]);
  }
  /*                                            */
  bundle(looks, pts, r, count = 5, o = {}) {
    const P = resample(pts, o.step || 0.012 / Math.max(this.q, 0.5)),
      fr = frames(P, o.up),
      S = [0];
    for (let i = 1; i < P.length; i++) S.push(S[i - 1] + dist(P[i], P[i - 1]));
    const cr = r * 0.42,
      ring = r - cr,
      twist = o.twist ?? 6;
    for (let k = 0; k < count; k++) {
      const look = looks[k % looks.length],
        rr = cr * (0.8 + 0.35 * hash(k, 7));
      const Q = P.map((p, j) => {
        const a = (k / count) * TAU + S[j] * twist;
        return mad(mad(p, fr[j][0], Math.cos(a) * ring), fr[j][1], Math.sin(a) * ring);
      });
      this.tube(look, Q, rr, this.n(8, 5), { up: o.up });
    }
    if (o.tie)
      for (let s = (o.every || 0.08) / 2; s < S[S.length - 1]; s += o.every || 0.08) {
        const j = S.findIndex((v) => v >= s);
        if (j < 0) break;
        this.lathe(
          o.tie,
          P[j],
          fr[j][2],
          [
            [-0.003, r * 0.9],
            [-0.003, r * 1.12],
            [0.003, r * 1.12],
            [0.003, r * 0.9],
          ],
          this.n(12, 6),
        );
      }
  }
}

export function frames(pts, up) {
  const n = pts.length,
    out = [];
  let u = null;
  for (let i = 0; i < n; i++) {
    const t = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    u = norm(perp(u || up || anyPerp(t), t), anyPerp(t));
    out.push([u, cross(t, u), t]);
  }
  return out;
}
export function resample(pts, step) {
  const S = [0];
  for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + dist(pts[i], pts[i - 1]));
  const L = S[S.length - 1],
    n = Math.max(1, Math.ceil(L / step)),
    out = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (k < pts.length - 2 && S[k + 1] < s) k++;
    out.push(mix(pts[k], pts[k + 1], clamp((s - S[k]) / (S[k + 1] - S[k] || 1))));
  }
  return out;
}

/*                                                                         */
export function assemble(list) {
  let nv = 0,
    ni = 0;
  for (const { g } of list) {
    nv += g.n;
    ni += g.I.length;
  }
  const M = {
    positions: new Float32Array(nv * 3),
    normals: new Float32Array(nv * 3),
    uvs: new Float32Array(nv * 2),
    edges: new Float32Array(nv),
    ao: new Float32Array(nv),
    partIds: new Uint32Array(nv),
    indices: new Uint32Array(ni),
  };
  let vo = 0,
    io = 0;
  const parts = list.map(({ g, part, edge }, k) => {
    M.positions.set(g.P, vo * 3);
    M.normals.set(g.N, vo * 3);
    M.uvs.set(g.U, vo * 2);
    M.ao.set(g.A, vo);
    M.partIds.fill(k, vo, vo + g.n);
    for (let i = 0; i < g.n; i++) M.edges[vo + i] = edge ? edge(g.E[i]) : 100;
    for (let i = 0; i < g.I.length; i++) M.indices[io + i] = g.I[i] + vo;
    const p = {
      ...part,
      id: k,
      group: g.group || 'root',
      start: io,
      count: g.I.length,
      bounds: bounds(M.positions, vo, vo + g.n),
    };
    delete p.dense;
    vo += g.n;
    io += g.I.length;
    return p;
  });
  return { mesh: M, parts };
}
export function bucketMesh(g, edge) {
  return {
    positions: Float32Array.from(g.P),
    normals: Float32Array.from(g.N),
    uvs: Float32Array.from(g.U),
    ao: Float32Array.from(g.A),
    edges: Float32Array.from(g.E, (e) => (edge ? edge(e) : 100)),
    indices: Uint32Array.from(g.I),
  };
}
export function bounds(P, a = 0, b = P.length / 3) {
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30];
  for (let i = a * 3; i < b * 3; i++) {
    const k = i % 3;
    if (P[i] < lo[k]) lo[k] = P[i];
    if (P[i] > hi[k]) hi[k] = P[i];
  }
  return { min: lo, max: hi };
}
