import * as k from './kit.js';
import { hash } from '../../core/mesh.js';
const {
  TAU,
  clamp,
  mix,
  sstep,
  T,
  sheet,
  tube,
  kids,
  find,
  as,
  tint,
  sub,
  add,
  mul,
  cross,
  norm,
  len,
  smoothPath,
  resample,
} = k;

function folder(seed, count, o = {}) {
  const F = [];
  for (let i = 0; i < count; i++)
    F.push({
      u: (i + 0.25 + 0.5 * hash(seed, i)) / count,
      w: (0.35 + 0.3 * hash(seed, i, 1)) / count,
      a: (i % 2 ? -1 : 1) * (0.6 + 0.4 * hash(seed, i, 2)),
      d: (hash(seed, i, 3) - 0.5) * (o.fan ?? 0.25),
      v0: hash(seed, i, 4) * 0.3,
      ph: hash(seed, i, 5) * 6,
    });
  return (u, v) => {
    let s = 0;
    for (const f of F) {
      const c = f.u + f.d * v + 0.015 * Math.sin(v * 5 + f.ph),
        w = f.w * (0.6 + 0.6 * v),
        q = (u - c) / w;
      if (q > 3 || q < -3) continue;
      const g = f.a > 0 ? Math.exp(-q * q) : Math.exp(-Math.abs(q) * 1.6);
      s += f.a * g * sstep(f.v0, f.v0 + 0.35, v);
    }
    return clamp(s, -1.2, 1.2);
  };
}

function axis(n, L, hem, F) {
  const e = F
    ? [0, 1.5, 3.5, hem - 3, hem - 1.5, hem, hem + 1.5].map((x) => x / L)
    : [0, 3, hem, hem + 2].map((x) => x / L);
  const a = e[e.length - 1];
  if (a > 0.3) return Array.from({ length: n + 1 }, (_, i) => i / n);
  const out = [...e];
  for (let i = 1; i < n; i++) out.push(mix(a, 1 - a, i / n));
  for (let i = e.length - 1; i >= 0; i--) out.push(1 - e[i]);
  return out;
}

function hemAt(d, hem, th) {
  if (d > hem + 1.6) return [0, 1];
  if (d < 1) return [-th * 0.6, 0.85];
  if (d < hem - 2) return [th, 1.04];
  if (d < hem + 0.5) return [th * 0.2, 0.78];
  return [0, 0.95];
}

function drape(O, P, o) {
  const F = O.fine,
    W = o.W,
    H = o.H,
    hem = o.hem || 14,
    th = o.th || 2.2;
  const sp = F ? o.sp || 7 : (o.sp || 7) * 2.2;
  const nu = clamp(Math.round(W / sp), 6, 90),
    nv = o.nv || clamp(Math.round(H / (sp * 1.6)), 4, 70);
  const U = o.U || (o.hem === 0 ? Array.from({ length: nu + 1 }, (_, i) => i / nu) : axis(nu, W, hem, F));
  const V = o.hem === 0 ? Array.from({ length: nv + 1 }, (_, i) => i / nv) : axis(nv, H, hem, F);
  const sg = o.flip ? -1 : 1,
    eps = 0.01;
  const nrm = (u, v) => {
    const a = P(clamp(u - eps), v),
      b = P(clamp(u + eps), v),
      c = P(u, clamp(v - eps)),
      d = P(u, clamp(v + eps));
    return mul(norm(cross(sub(b, a), sub(d, c))), sg);
  };
  const ed = o.edges || [1, 1, 1, 1];
  const at = (u, v) => {
    const p = P(u, v),
      n = nrm(u, v);
    const d = Math.min(ed[0] ? u * W : 1e9, ed[1] ? (1 - u) * W : 1e9, ed[2] ? v * H : 1e9, ed[3] ? (1 - v) * H : 1e9);
    const [hl, hs] = o.hem === 0 ? [0, 1] : hemAt(d, hem, th);
    const f = o.disp ? o.disp(u, v) : 0,
      off = f * (o.amp || 0) + hl + (o.off || 0);
    return { p: [p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off], f, hs, n };
  };
  const k0 = O.shadeK;
  O.shadeK = 0.2;
  const grid = [];
  for (let j = 0; j < V.length; j++) for (let i = 0; i < U.length; i++) grid.push(at(U[i], V[j]));
  const Wd = U.length;
  sheet(
    O,
    U.length - 1,
    V.length - 1,
    (i, j) => {
      const g = grid[j * Wd + i],
        u = U[i],
        v = V[j];
      const s = o.shade ? o.shade(u, v) : 1,
        ao = o.ao ? o.ao(u, v) : 1;
      const kk = s * g.hs * (0.9 + 0.16 * g.f) * (o.gain || 1);
      return [g.p[0], g.p[1], g.p[2], clamp(ao * (1 + 0.3 * Math.min(0, g.f)), 0.3, 1), kk, u * W, v * H];
    },
    { flip: o.flip, both: o.both },
  );
  if (o.hem !== 0 && o.both) {
    const edge = (list) => {
      let prev = null;
      for (const g of list) {
        const cur = [
          O.v(g.p[0], g.p[1], g.p[2], g.n[0], g.n[1] - 0.5, g.n[2], 0, 0, 0, 0.9, 0.85),
          O.v(
            g.p[0] - g.n[0] * th * 1.5,
            g.p[1] - g.n[1] * th * 1.5,
            g.p[2] - g.n[2] * th * 1.5,
            -g.n[0] * 0.3,
            -1,
            -g.n[2] * 0.3,
            0,
            3,
            0,
            0.8,
            0.8,
          ),
        ];
        if (prev) O.quad(prev[0], cur[0], cur[1], prev[1]);
        prev = cur;
      }
    };
    if (ed[3]) edge(U.map((_, i) => grid[(V.length - 1) * Wd + i]));
    if (ed[0]) edge(V.map((_, j) => grid[j * Wd]));
    if (ed[1]) edge(V.map((_, j) => grid[j * Wd + Wd - 1]));
  }
  O.shadeK = k0;
  O.dev(Math.max(4, (o.amp || 4) * 0.8));
  at.U = U;
  return at;
}

function gridOf(O, ch) {
  const g = ch.fn === 'K.grid' ? ch : kids(ch, 'K.grid')[0];
  if (!g) return null;
  const [nu, nv, P, o = {}] = g.a,
    s = O.surf(g);
  if (!s) return null;
  const sh = ch.fn === 'lt.folds' ? ch.a[3] : null;
  let surf = s;
  if (sh) {
    let m = 0,
      c = 0;
    for (let j = 0; j <= 6; j++)
      for (let i = 0; i <= 6; i++) {
        m += sh(i / 6, j / 6);
        c++;
      }
    surf = { ...s, c: tint(s.c, c / m) };
  }
  const W = o.su ?? len(sub(P(1, 0), P(0, 0))),
    H = o.sv ?? len(sub(P(0, 1), P(0, 0)));
  return { g, P, o, W, H, nu, nv, surf, shade: sh, ao: o.ao ? (u, v) => o.ao(u, v, P(u, v)) : null };
}

function tape(O, pts, w, o = {}) {
  const F = O.fine,
    P = resample(smoothPath(pts, 4, { crease: 150 }), F ? 32 : 12),
    N = P.length - 1;
  const tw = o.twist || 0;
  sheet(
    O,
    F ? 4 : 2,
    N,
    (i, j) => {
      const t = j / N,
        a = P[Math.max(0, j - 1)],
        b = P[Math.min(N, j + 1)],
        d = norm(sub(b, a));
      let s = norm(cross(d, [0, 0, 1]));
      const n = cross(s, d),
        ang = tw * Math.sin(t * 5 + (o.ph || 0)) * t;
      s = add(mul(s, Math.cos(ang)), mul(n, Math.sin(ang)));
      const q = (i / (F ? 4 : 2)) * 2 - 1,
        c = (1 - q * q) * 1.5;
      const p = P[j];
      return [
        p[0] + s[0] * q * w + n[0] * c,
        p[1] + s[1] * q * w + n[1] * c,
        p[2] + s[2] * q * w + n[2] * c,
        1,
        Math.abs(q) > 0.9 ? 0.88 : 1,
        t * 300,
        q * w,
      ];
    },
    { both: true },
  );
}

function apron(O, c) {
  const G = c.kids.filter((q) => q.fn === 'lt.folds'),
    tubes = kids(c, 'K.tube');
  if (!G.length) return false;
  const body = gridOf(O, G[0]);
  if (!body) return false;
  const seed = body.surf.seed,
    f1 = folder(seed, 7, { fan: 0.3 }),
    f2 = folder(seed + 3, 13, { fan: 0.2 });
  const disp = (u, v) =>
    (f1(u, v) * (0.4 + 0.6 * v) + (O.fine ? 0.35 * f2(u, v) : 0) + 0.2) * (0.3 + 0.7 * Math.sin(Math.PI * u));
  O.s = body.surf;
  const amp = 10;
  const at = drape(O, body.P, {
    W: body.W,
    H: body.H,
    amp,
    disp,
    shade: body.shade,
    ao: body.ao,
    flip: true,
    both: true,
    hem: 16,
    sp: 7,
  });
  const pk = [
    [0.22, 0.56, 0.52, 0.18],
    [0.3, 0.4, 0.1, 0.1],
  ];
  G.slice(1).forEach((g, i) => {
    const q = gridOf(O, g),
      m = pk[i];
    if (!q || !m) return;
    O.s = q.surf;
    const P = (u, v) => {
      const a = at(m[0] + u * m[1], m[2] + v * m[3]);
      const open = (1 - v) * (1 - v) * Math.sin(Math.PI * u) * 5;
      return add(a.p, mul(a.n, 1.5 + 1.5 * Math.sin(Math.PI * u) + open));
    };
    drape(O, P, {
      W: q.W,
      H: q.H,
      amp: 0,
      disp: (u, v) => disp(m[0] + u * m[1], m[2] + v * m[3]),
      shade: q.shade,
      ao: q.ao,
      flip: true,
      both: true,
      hem: 8,
      th: 1.2,
      sp: 7,
      gain: 0.97,
    });
  });
  for (const ch of c.kids) {
    if (ch.fn === 'lt.folds') continue;
    if (ch.fn === 'K.tube' && ch.st.id === 44) {
      O.use(ch);
      const neck = ch === tubes[1];
      let pts = ch.a[0].map((p) => p.slice());
      if (!neck) {
        const side = pts[0][0] > 0 ? 1 : 0,
          a = at(side, 0.37).p,
          d = sub(a, pts[0]);
        pts = pts.map((p, i) => add(p, mul(d, 1 - (i / pts.length) * 0.7)));
      } else {
        const a = at(0.06, 0.015).p,
          b = at(0.94, 0.015).p;
        pts[0] = a;
        pts[pts.length - 1] = b;
      }
      tape(O, pts, neck ? 9 : 8, { twist: neck ? 0.3 : 0.8, ph: ch.id });
      continue;
    }
    if (ch.fn === 'K.lathe') {
      O.at(T(0, 0, 8), () => {
        const M = k.mm(O.M, O.rel(ch));
        const keep = O.M;
        O.M = M;
        O.use(ch);
        const p = ch.a[0],
          r = p[1][0],
          L = p[2][1];
        k.turn(
          O,
          [
            [0, 0],
            [r, 0],
            [r, L * 0.85, 0.5],
            [r * 0.3, L],
            [0, L],
          ],
          { n: 6, cav: 0 },
        );
        O.M = keep;
      });
      continue;
    }
    O.keep(ch);
  }
}

function towel(O, c, o = {}) {
  const G = c.kids.filter((q) => q.fn === 'lt.folds' || q.fn === 'K.grid');
  if (G.length < 3) return false;
  const A = gridOf(O, G[0]),
    B = gridOf(O, G[1]),
    C = gridOf(O, G[2]);
  const seed = A.surf.seed,
    f1 = folder(seed, 5, { fan: 0.35 }),
    f2 = folder(seed + 5, 9, { fan: 0.3 });
  const disp = (u, v) => (f1(u, v) + (O.fine ? 0.35 * f2(u, v) : 0)) * sstep(0, 0.3, v) + 0.3 * v;
  const amp = o.heavy ? 8 : 7;
  O.s = A.surf;
  const at = drape(O, A.P, {
    W: A.W,
    H: A.H,
    amp,
    disp,
    shade: A.shade,
    ao: A.ao,
    flip: true,
    both: true,
    hem: 14,
    th: 2.6,
    edges: [1, 1, 0, 1],
    sp: 6,
  });
  O.s = B.surf;
  drape(O, B.P, {
    W: B.W,
    H: B.H,
    amp: 3,
    disp: (u, v) => -Math.abs(f1(1 - u, v)) * 0.5,
    shade: B.shade,
    ao: B.ao,
    flip: true,
    both: true,
    hem: 12,
    edges: [1, 1, 0, 1],
    sp: 12,
  });
  O.s = C.surf;
  drape(O, C.P, { W: A.W, H: 30, hem: 0, flip: true, both: true, sp: 8 });
  const U = at.U;
  G.slice(3).forEach((g, i) => {
    const q = gridOf(O, g),
      v0 = [0.82, 0.9][i] || 0.85;
    O.s = q.surf;
    const P = (u, v) => {
      const a = at(u, v0 + v * 0.035);
      return add(a.p, mul(a.n, 1.5));
    };
    drape(O, P, {
      W: A.W,
      H: 12,
      hem: 0,
      disp: (u, v) => disp(u, v0 + v * 0.035),
      flip: true,
      both: true,
      sp: 6,
      U,
      nv: 1,
    });
  });
  for (const ch of kids(c, 'K.tube')) {
    if (ch.st.id === 44) {
      O.use(ch);
      tape(O, ch.a[0], 6);
    } else O.keep(ch);
  }
}

function hangDrape(O, c, w = 180, L = 260, col, back = 120) {
  const G = kids(c, 'K.grid');
  if (!G.length) return false;
  const A = gridOf(O, G[0]),
    tot = L + back,
    f1 = folder(A.surf.seed, 5, { fan: 0.3 }),
    f2 = folder(A.surf.seed + 2, 9);
  const v0 = back / tot;
  const P = (u, v) => {
    const s = v * tot - back;
    if (Math.abs(s) < 12) {
      const a = A.P(u, (back - 12) / tot),
        b = A.P(u, (back + 12) / tot),
        t = (s + 12) / 24,
        m = [(a[0] + b[0]) / 2, a[1] + 2, b[2] + 2];
      const q = (i) => (1 - t) * (1 - t) * a[i] + 2 * t * (1 - t) * m[i] + t * t * b[i];
      return [q(0), q(1), q(2)];
    }
    return A.P(u, v);
  };
  O.s = A.surf;
  drape(O, P, {
    W: w,
    H: tot,
    amp: 7,
    disp: (u, v) => {
      const t = clamp((v - v0) / (1 - v0));
      return f1(u, 0.3 + 0.7 * t) * t + (O.fine ? 0.3 * f2(u, t) * t : 0);
    },
    flip: true,
    both: true,
    hem: 10,
    sp: 6,
  });
}

function folded(O, c) {
  const F = O.fine;
  for (const ch of kids(c, 'K.grid'))
    O.in(ch, () => {
      const P = ch.a[2],
        o = ch.a[3] || {},
        W = o.su || 150,
        D = (o.sv || 200) / 2;
      const top = P(0.5, 0.25),
        t = top[1];
      const nu = F ? 20 : 8,
        nv = F ? 28 : 12,
        seed = O.s.seed;
      sheet(
        O,
        nu,
        nv,
        (i, j) => {
          const u = i / nu,
            v = j / nv,
            a = v * TAU;
          const e = Math.sin(Math.PI * Math.min(0.5, Math.min(u, 1 - u) * 6));
          const cz = Math.cos(a),
            sy = Math.sin(a);
          const z = Math.sign(cz) * Math.pow(Math.abs(cz), 0.4) * (D / 2);
          let y = Math.sign(sy) * Math.pow(Math.abs(sy), 0.6) * (t / 2) * (0.55 + 0.45 * e);
          const crease = Math.exp(-((sy * 5) ** 2)) * (cz > 0 ? 1 : 0.5);
          const wav = 1.5 * Math.sin(u * 9 + seed);
          return [
            (u - 0.5) * W,
            t / 2 + y + wav,
            z - Math.sign(cz) * crease * t * 0.25,
            1 - 0.45 * crease,
            1 - 0.15 * crease,
            u * W,
            v * D * 2,
          ];
        },
        { flip: true, both: false },
      );
    });
  O.dev(4);
}

export const cloth = { 'lt.apron': apron, 'lt.towel': towel, 'ho.drape': hangDrape, 'lt.folded': folded };
