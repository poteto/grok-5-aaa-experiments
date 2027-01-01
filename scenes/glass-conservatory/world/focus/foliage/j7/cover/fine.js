import { Sprays, LEAF_F, SPRAY_F } from '../../../../sprays/kit.js';
import { simulate } from './eco.js';
import { blur } from './site.js';
import { contact, canopyTop } from './phys.js';
import {
  rng,
  clamp,
  mix,
  ss,
  TAU,
  GOLD,
  UP,
  add,
  sub,
  mul,
  mad,
  nrm,
  len,
  dir,
  frame,
  fbm,
  hash,
  spine,
  along,
  tang,
} from './util.js';

function palettes(K) {
  const pal = (c, shape, gloss, trans, x = {}) =>
    K.palette({
      col: c,
      shape,
      gloss,
      trans,
      vary: 0.2,
      young: [c[0] * 1.4, c[1] * 1.25, c[2]],
      back: [c[0] * 1.15 + 0.003, c[1] * 1.1 + 0.003, c[2] * 1.15 + 0.003],
      ...x,
    });
  const set = (c, shape, gloss, trans, x) => [
    pal(c, shape, gloss, trans, x),
    pal([c[0] * 1.16, c[1] * 1.1, c[2] * 0.97], shape, gloss, trans, x),
    pal([c[0] * 0.86, c[1] * 0.9, c[2] * 1.04], shape, gloss, trans, x),
  ];
  return {
    sela: set([0.034, 0.07, 0.019], 'lobed', 0.25, 0.6, { cup: 0.12 }),
    sela2: set([0.042, 0.08, 0.02], 'lance', 0.25, 0.6, { cup: 0.12 }),
    creep: set([0.022, 0.05, 0.02], 'heart', 0.35, 0.5, { cup: -0.2 }),
    creepTip: pal([0.07, 0.075, 0.026], 'heart', 0.3, 0.6, { cup: 0.1 }),
    pilea: set([0.05, 0.094, 0.022], 'round', 0.25, 0.6, { cup: -0.15 }),
    oxalis: set([0.036, 0.076, 0.024], 'obovate', 0.22, 0.65, { cup: 0.2 }),
    sedge: set([0.036, 0.072, 0.022], 'strap', 0.3, 0.65, { cup: 0.3, veins: 0 }),
    fern: set([0.042, 0.084, 0.02], 'lance', 0.25, 0.7, { cup: 0.15 }),
    button: set([0.03, 0.064, 0.02], 'round', 0.35, 0.5, { cup: -0.15 }),
    moss: set([0.052, 0.072, 0.018], 'ovate', 0.1, 0.35, { cup: 0.3, veins: 0 }),
    seed: set([0.042, 0.086, 0.022], 'lance', 0.3, 0.75, { cup: 0.25 }),
    seed2: set([0.038, 0.078, 0.022], 'ovate', 0.3, 0.75, { cup: 0.2 }),
    under: pal([0.024, 0.05, 0.018], 'ovate', 0.25, 0.5, { cup: 0.1 }),
    stem: K.palette({ col: [0.05, 0.036, 0.024], shape: 'stem', gloss: 0.2, trans: 0 }),
    green: K.palette({ col: [0.04, 0.05, 0.02], shape: 'stem', gloss: 0.2, trans: 0 }),
    litter: [
      K.palette({
        col: [0.1, 0.062, 0.03],
        young: [0.1, 0.062, 0.03],
        back: [0.09, 0.06, 0.035],
        shape: 'ovate',
        gloss: 0.1,
        trans: 0,
        vary: 0.4,
      }),
      K.palette({
        col: [0.075, 0.05, 0.028],
        young: [0.075, 0.05, 0.028],
        back: [0.07, 0.05, 0.03],
        shape: 'lance',
        gloss: 0.1,
        trans: 0,
        vary: 0.4,
      }),
    ],
  };
}

const DENS = { sela: 7000, creep: 4500, pilea: 7000, sedge: 1200, fern: 5000, moss: 4500, seed: 600 };

export function growFine(S, o = {}) {
  const t0 = performance.now(),
    E = o.E || simulate(S, { seed: o.seed }),
    t1 = performance.now();
  const K = new Sprays('cover'),
    P = palettes(K);
  K.seed = 4711;
  if (o.phys) P.stalk = K.palette({ col: [0.026, 0.034, 0.014], shape: 'stem', gloss: 0.2, trans: 0 });
  const budget = o.budget || 420000;
  K.L.a = new Float32Array(LEAF_F * (1 << 19));
  K.S.a = new Float32Array(SPRAY_F * (1 << 15));
  let inSpray = 0,
    cur = null;
  const ph = !!o.phys,
    audit = { shoots: 0, floating: 0, tied: 0, bare: 0, stems: 0 };
  const later = [];
  const flush = () => {
    for (const [a, b, r0, r1, pl] of later) K.twig(a, b, r0, r1, pl);
    later.length = 0;
  };
  const hold = (a, b, draw, rad = 0.0012, pl = P.stalk, foot = a) => {
    const g = S.h(a[0], a[2]);
    audit.shoots++;
    if (b) {
      audit.bare++;
      if (ph && draw) {
        later.push([[a[0], g - 0.005, a[2]], b, rad, rad * 0.7, pl]);
        audit.stems++;
      }
      return;
    }
    if (a[1] - g > 0.025) {
      if (!ph) {
        audit.floating++;
        return;
      }
      audit.tied++;
      if (draw) {
        later.push([[foot[0], S.h(foot[0], foot[2]) - 0.005, foot[2]], a, rad, rad, pl]);
        audit.stems++;
      }
    }
  };
  const spray = (b, t, flex = 0.15, flutter = 0.3) => {
    if (later.length) flush();
    cur = [b, t, flex, flutter];
    K.spray(b, t, { flex, flutter });
    inSpray = 0;
  };
  const leaf = (p, d, up, l, w, pl, curl = 0.3, tone = 0.5, tw = 0) => {
    if (inSpray >= 120) spray(cur[0], cur[1], cur[2], cur[3]);
    let dx = d[0],
      dy = d[1],
      dz = d[2],
      m = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
    dx *= m;
    dy *= m;
    dz *= m;
    let ux = up[0],
      uy = up[1],
      uz = up[2];
    const t = ux * dx + uy * dy + uz * dz;
    ux -= dx * t;
    uy -= dy * t;
    uz -= dz * t;
    m = Math.sqrt(ux * ux + uy * uy + uz * uz);
    if (m < 1e-4) {
      ux = -dz;
      uy = 0;
      uz = dx;
      m = Math.sqrt(ux * ux + uz * uz);
      if (m < 1e-4) {
        ux = 1;
        m = 1;
      }
    }
    const i = K.L.need(LEAF_F),
      a = K.L.a;
    a[i] = p[0];
    a[i + 1] = p[1];
    a[i + 2] = p[2];
    a[i + 3] = l;
    a[i + 4] = dx;
    a[i + 5] = dy;
    a[i + 6] = dz;
    a[i + 7] = w;
    a[i + 8] = ux / m;
    a[i + 9] = uy / m;
    a[i + 10] = uz / m;
    a[i + 11] = pl;
    a[i + 12] = curl;
    a[i + 13] = tone < 0.25 ? 0.25 : tone > 0.95 ? 0.95 : tone;
    a[i + 14] = tw;
    a[i + 15] = 1;
    K.S.a[K.cur * SPRAY_F + 9]++;
    inSpray++;
  };
  let want = 0;
  for (const p of E.plants) {
    p.id = E.SP[p.s].id;
    p.imp = S.imp(p.x, p.z);
    const hid = ss(1.5, 4, S.f(S.low, p.x, p.z));
    p.w = clamp((p.imp - 0.05) / 0.25, 0.12, 1) * (1 - 0.4 * hid);
    p.full = DENS[p.id] * Math.PI * p.r * p.r * (0.75 + 0.35 * p.vig);
    want += p.full * p.w;
  }
  const sc = (budget * 0.9) / Math.max(want, 1);
  const counts = {};
  for (const p of E.plants) {
    const r = rng((hash(Math.round(p.x * 500), Math.round(p.z * 500), 7) * 4294967295) >>> 0);
    const f = clamp(p.w * sc, 0.06, 1.3),
      n = Math.max(6, Math.round(p.full * f)),
      k = clamp(1 / Math.sqrt(f), 0.9, 2.4);
    const dP = S.f(S.dPave, p.x, p.z);
    let out = null;
    if (dP < 0.7) {
      const g = S.grad(S.dPave, p.x, p.z, 0.15);
      out = Math.atan2(-g[1], -g[0]);
    }
    const mound = fbm(p.x * 1.4, p.z * 1.4, 21);
    const C = {
      S,
      r,
      x: p.x,
      z: p.z,
      y: S.h(p.x, p.z),
      R: p.r * 1.2,
      H: Math.min(S.room(p.x, p.z), Math.max(0.05, p.h) * (0.55 + 1.1 * mound) * (o.hk || 1)),
      n,
      k,
      out,
      near: f > 0.45,
      mid: f > 0.2,
      v: (p.clone * 3) | 0,
      alt: (p.clone * 17.3) % 1 < 0.45,
      ph: r() * TAU,
      dir: p.dir,
      spill: 0.04 + 0.14 * ss(0.35, 0.75, fbm(p.x * 1.2, p.z * 1.2, 91)),
      L: p.e.L,
    };
    C.phys = ph;
    C.hold = hold;
    const b = K.count;
    BUILD[p.id](C, P, leaf, spray, K);
    counts[p.id] = (counts[p.id] || 0) + K.count - b;
  }
  const cov = new Float32Array(S.N),
    A = K.L.a;
  for (let i = 0; i < K.L.n; i += LEAF_F) {
    if (A[i + 12] > 5) continue;
    const h = A[i + 3] * 0.5,
      c = S.cell(A[i] + A[i + 4] * h, A[i + 2] + A[i + 6] * h);
    if (c >= 0) cov[c] += (A[i + 3] * A[i + 7] * 0.65) / (S.c * S.c);
  }
  blur(cov, S.nx, S.nz, 1, 1);
  const G = 0.4,
    bins = new Map(),
    key = (x, z) => Math.floor(x / G) * 4096 + Math.floor(z / G);
  for (const p of E.plants) {
    const kk = key(p.x, p.z);
    let b = bins.get(kk);
    if (!b) bins.set(kk, (b = []));
    b.push(p);
  }
  const r = rng(4242),
    st = 0.1,
    target = o.lai ?? 2.2;
  let fill = 0;
  for (let z = S.z0; z < S.z0 + S.nz * S.c; z += st)
    for (let x = S.x0; x < S.x0 + S.nx * S.c; x += st) {
      const px = x + r() * st,
        pz = z + r() * st,
        c = S.cell(px, pz);
      if (c < 0 || S.mask[c] < 0.4) continue;
      const need = (target - cov[c]) * st * st;
      if (need <= 0.002) continue;
      let best = 81,
        nb = null;
      const k0 = key(px, pz);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const B = bins.get(k0 + a * 4096 + b);
          if (B)
            for (const q of B) {
              if (q.id === 'seed') continue;
              const dx = q.x - px,
                dz = q.z - pz,
                d = (dx * dx + dz * dz) / (q.r * q.r);
              if (d < best) {
                best = d;
                nb = q;
              }
            }
        }
      const w = clamp((S.imp(px, pz) - 0.05) / 0.25, 0.12, 1),
        f = clamp(w * sc, 0.08, 1.2),
        k = clamp(1 / Math.sqrt(f), 1, 3),
        l0 = 0.03 * k;
      const n = clamp(Math.round(need / (l0 * l0 * 0.75 * 0.65)), 2, 60),
        y = S.h(px, pz);
      const id = nb ? nb.id : 'creep',
        v = nb ? (nb.clone * 3) | 0 : 0,
        lacy = id === 'sela' || id === 'fern' || id === 'sedge';
      const pl =
        id === 'pilea'
          ? P.oxalis[2]
          : id === 'moss'
            ? P.moss[2]
            : id === 'sela'
              ? P.sela[2]
              : id === 'creep'
                ? P.creep[2]
                : lacy
                  ? P.fern[2]
                  : P.under;
      const h = Math.min(
        S.room(px, pz),
        (0.03 + 0.07 * fbm(px * 1.4, pz * 1.4, 21)) * (nb ? clamp(nb.h / 0.16, 0.6, 1.3) : 1),
      );
      spray([px, y, pz], [px, y + h, pz], 0.05, 0.15);
      if (lacy) {
        const ns = Math.max(1, Math.round(n / 8));
        for (let i = 0; i < ns; i++) {
          const a = r() * TAU,
            L = 0.1 * Math.sqrt(k) * r.u(0.8, 1.2),
            b = [px + r.j(st * 0.5), y + 0.01 + h * r(), pz + r.j(st * 0.5)],
            T = dir(a, r.u(0.1, 0.4)),
            [Sd, N] = frame(T, UP);
          hold(b, null, f > 0.6 && i === 0);
          for (let j = 0; j < 8; j++) {
            const u = j / 8,
              l = L * 0.4 * Math.sin(Math.PI * (0.25 + 0.7 * u));
            leaf(mad(b, T, L * u * 0.9), mad(mul(Sd, j & 1 ? 1 : -1), T, 0.9), N, l, l * 0.45, pl, 0.3, 0.35 + 0.3 * u);
          }
        }
      } else {
        const ns = Math.max(1, Math.round(n / 6)),
          per = Math.ceil(n / ns);
        for (let i = 0; i < ns; i++) {
          const a0 = r() * TAU,
            d = st * 0.6 * Math.sqrt(r()),
            sx = px + Math.cos(a0) * d,
            sz = pz + Math.sin(a0) * d,
            hh = h * r.u(0.6, 1.1),
            ph0 = r() * TAU;
          hold([sx, y, sz], [sx, y + 0.01 + hh * 0.8, sz], f > 0.6 && i === 0);
          for (let j = 0; j < per; j++) {
            const u = (j + r()) / per,
              l = l0 * r.u(0.8, 1.25) * (1.1 - 0.25 * u);
            leaf(
              [sx, y + 0.01 + hh * (0.2 + 0.8 * u), sz],
              dir(ph0 + j * GOLD, r.u(0.1, 0.55)),
              [r.g(0.4), 1, r.g(0.4)],
              l,
              l * 0.75,
              pl,
              0.35,
              0.3 + 0.3 * u,
            );
          }
        }
      }
      fill += n;
    }
  flush();
  const hit = S.solid ? contact(K, S, ph) : null;
  const left = ph && o.audit ? contact(K, S, false) : undefined;
  const lr = rng(99);
  let nl = 0;
  const rest = ph ? canopyTop(K, S) : null;
  for (const p of E.dead) {
    if (nl > 220) break;
    if (S.imp(p.x, p.z) < 0.13 || lr() > 0.6) continue;
    const x = p.x + lr.j(0.1),
      z = p.z + lr.j(0.1),
      y = S.h(x, z) + lr.u(0.03, 0.1),
      l = lr.u(0.05, 0.1);
    if (rest) {
      const a = lr() * TAU,
        ca = Math.cos(a) * l,
        sa = Math.sin(a) * l,
        y0 = rest(x, z),
        ym = rest(x + ca * 0.5, z + sa * 0.5),
        y1 = rest(x + ca, z + sa);
      let b0 = y0,
        sl = (y1 - y0) / l;
      sl = clamp(sl, -0.6, 0.6);
      const lift = Math.max(0, ym - (b0 + sl * l * 0.5), y1 - (b0 + sl * l));
      b0 += lift + 0.004;
      spray([x, b0, z], [x, b0 + 0.05, z], 0, 0);
      leaf([x, b0, z], [ca, sl * l, sa], UP, l, l * 0.5, P.litter[nl & 1], lr.u(-0.2, 0.1), 0.5, lr.g(0.2));
      nl++;
      continue;
    }
    spray([x, y, z], [x, y + 0.05, z], 0, 0);
    leaf(
      [x, y, z],
      dir(lr() * TAU, lr.u(-0.1, 0.3)),
      [lr.g(0.4), 1, lr.g(0.4)],
      l,
      l * 0.5,
      P.litter[nl & 1],
      lr.u(-0.4, 0.5),
      0.5,
      lr.g(0.5),
    );
    nl++;
  }
  const t2 = performance.now();
  const mean = bake(K, S, o);
  return {
    rec: { kind: 'sprays', leaves: K.L.a.subarray(0, K.L.n), sprays: K.S.a.subarray(0, K.S.n), pals: K.pals },
    E,
    stats: {
      plants: E.plants.length,
      leaves: K.count,
      sprays: K.sprays,
      counts,
      fill,
      litter: nl,
      audit,
      hit,
      left,
      sc: +sc.toFixed(2),
      mean: +mean.toFixed(2),
      ms: [t1 - t0, t2 - t1, performance.now() - t2].map(Math.round),
    },
  };
}

const jit = (r, k) => [r.g(k), 1, r.g(k)];
function heading(C, i, pull = 0.4) {
  const a = C.ph + i * GOLD + C.r.g(0.35);
  if (C.out === null) return a;
  return Math.atan2(
    Math.sin(a) * (1 - pull) + Math.sin(C.out) * pull * 1.3,
    Math.cos(a) * (1 - pull) + Math.cos(C.out) * pull * 1.3,
  );
}
function root(C, s = 0.8) {
  const a = C.r() * TAU,
    d = C.R * s * Math.sqrt(C.r()),
    x = C.x + Math.cos(a) * d,
    z = C.z + Math.sin(a) * d;
  return [x, C.S.h(x, z), z];
}
const free = (C, x, z, extra = 0) => {
  const c = C.S.cell(x, z);
  return c >= 0 && C.S.dSoil[c] <= C.spill + extra && C.S.kind[c] !== 5;
};
function reach(C, p, a, L) {
  for (let i = 0; i < 3; i++) {
    if (free(C, p[0] + Math.cos(a) * L, p[2] + Math.sin(a) * L, 0.06)) return L;
    L *= 0.7;
  }
  return L;
}
function drape(C, P, lift = 0.012) {
  for (let i = 1; i < P.length; i++) {
    const q = P[i],
      g = C.S.h(q[0], q[2]) + lift;
    if (q[1] < g) q[1] = g;
  }
  return P;
}

const BUILD = {
  sela(C, P, leaf, spray, K) {
    const { r, k } = C,
      pl = (C.alt ? P.sela2 : P.sela)[C.v],
      per = C.near ? 26 : C.mid ? 14 : 8,
      ns = Math.max(3, Math.round(C.n / per));
    for (let i = 0; i < ns; i++) {
      const tier = (i + r()) / ns,
        b = root(C, 0.6),
        a = heading(C, i, 0.3);
      const L = reach(C, b, a, clamp(C.R * r.u(0.7, 1.1), 0.12, 0.3) * (1.1 - 0.2 * tier));
      const g0 = b[1];
      b[1] += 0.01 + tier * C.H * 0.6;
      const Sp = drape(
        C,
        spine(b, a, L, mix(0.3, 0.95, tier) * clamp(C.H / 0.16, 0.6, 1.2) + r.g(0.1), r.u(5, 11), 5, r.g(0.4)),
      );
      const up = nrm(jit(r, 0.3));
      spray(Sp[0], Sp[5], 0.2, 0.3);
      C.hold(b, null, (C.near && i % 2 === 0) || (C.mid && i % 4 === 0), 0.0014, P.stalk, [
        b[0] - Math.cos(a) * (b[1] - g0) * 0.6,
        0,
        b[2] - Math.sin(a) * (b[1] - g0) * 0.6,
      ]);
      if (C.near) K.stem([Sp[0], Sp[2], Sp[4]], 0.0015, 0.0008, P.green);
      const m = C.near ? 5 : Math.max(3, per >> 1);
      for (let j = 0; j < m * 2; j++) {
        const sd = j & 1 ? 1 : -1,
          u = (j + r() * 0.5) / (m * 2),
          t = mix(0.15, 0.9, u),
          q = along(Sp, t),
          T = tang(Sp, t),
          [Sd, N] = frame(T, up);
        const l = L * 0.38 * Math.sin(Math.PI * (0.28 + 0.7 * u)) * r.u(0.85, 1.15),
          D = nrm(mad(mad(mul(Sd, sd), T, 0.8 + 0.5 * u), N, r.g(0.1) - 0.05)),
          tn = 0.35 + 0.3 * tier * 0.6 + 0.35 * u;
        if (C.near && l > 0.04) {
          const [S2, N2] = frame(D, N);
          leaf(q, D, N, l, l * 0.3, pl, 0.3, tn);
          for (const s2 of [1, -1])
            leaf(
              mad(q, D, l * (s2 > 0 ? 0.3 : 0.45)),
              mad(mad(D, S2, s2 * 1.0), N2, r.g(0.12)),
              N2,
              l * 0.5,
              l * 0.2,
              pl,
              0.3,
              tn + 0.05,
            );
        } else leaf(q, D, N, l, l * Math.min(0.6, 0.4 * Math.sqrt(k)), pl, 0.3, tn);
      }
      leaf(along(Sp, 0.82), tang(Sp, 0.85), up, L * 0.22, L * 0.09, pl, 0.3, 0.85);
    }
  },
  creep(C, P, leaf, spray, K) {
    const { r, k, S } = C,
      pl = P.creep[C.v],
      l0 = 0.034 * k,
      step = l0 * 0.5,
      L0 = C.R * 1.4;
    const runs = clamp(Math.round(C.n / (L0 / step)), 3, 40);
    for (let i = 0; i < runs; i++) {
      let a = C.out !== null ? C.out + r.g(1.1) : C.dir + r.g(1.6);
      const L = L0 * r.u(0.7, 1.3),
        lift = C.H * r.u(0.4, 1.4),
        n = Math.max(4, Math.round(L / step));
      let x = C.x - Math.cos(a) * C.R * 0.7 + r.j(C.R * 0.5),
        z = C.z - Math.sin(a) * C.R * 0.7 + r.j(C.R * 0.5),
        y = S.h(x, z) + lift * 0.5;
      const pts = [];
      for (let j = 0; j <= n; j++) {
        const t = j / n,
          g = S.h(x, z),
          c = S.cell(x, z),
          onPave = c >= 0 && S.dSoil[c] > 0.02;
        y = Math.max(g + 0.012, mix(y, g + 0.012 + (onPave ? 0.005 : lift * Math.sin(Math.PI * (0.2 + 0.8 * t))), 0.5));
        pts.push([x, y, z]);
        a += r.g(0.2);
        x += Math.cos(a) * step;
        z += Math.sin(a) * step;
        if (!free(C, x, z) || Math.abs(S.h(x, z) - g) > 0.07) break;
      }
      if (pts.length < 3) continue;
      spray(pts[0], pts[pts.length - 1], 0.05, 0.25);
      C.hold(pts[0], null, C.near, 0.0014, P.stem, [
        pts[0][0] - (pts[2][0] - pts[0][0]) * 1.5,
        0,
        pts[0][2] - (pts[2][2] - pts[0][2]) * 1.5,
      ]);
      if (C.near)
        K.stem(
          pts.filter((_, j) => j % 3 === 0),
          0.0016,
          0.001,
          P.stem,
        );
      for (let j = 1; j < pts.length; j++) {
        const t = j / (pts.length - 1),
          T = nrm(sub(pts[j], pts[j - 1])),
          [Sd] = frame(T, UP),
          sd = j & 1 ? 1 : -1,
          yng = ss(0.7, 1, t);
        const l = l0 * r.u(0.8, 1.2) * (1.1 - 0.45 * yng);
        leaf(
          pts[j],
          add(mad(mul(Sd, sd), T, r.u(0.3, 0.9)), [0, r.u(0.05, 0.4), 0]),
          jit(r, 0.4),
          l,
          l * 0.78,
          yng > 0.7 && r() < 0.35 ? P.creepTip : pl,
          r.u(0.2, 0.6),
          0.35 + 0.5 * t,
          r.g(0.3),
        );
      }
    }
  },
  pilea(C, P, leaf, spray, K) {
    const { r, k, S } = C,
      tre = C.alt,
      pl = (tre ? P.oxalis : P.pilea)[C.v],
      per = tre ? 3 : 8,
      ns = Math.max(3, Math.round(C.n / per)),
      l0 = (tre ? 0.024 : 0.026) * k;
    spray([C.x, C.y, C.z], [C.x, C.y + C.H, C.z], 0.12, 0.35);
    for (let i = 0; i < ns; i++) {
      const a0 = C.ph + i * GOLD + r.g(0.3),
        e = Math.sqrt((i + 0.5) / ns),
        d = C.R * e,
        x = C.x + Math.cos(a0) * d,
        z = C.z + Math.sin(a0) * d;
      if (!free(C, x, z)) continue;
      const y = S.h(x, z),
        h = C.H * (1.1 - 0.65 * e * e) * r.u(0.65, 1.2),
        top = [x + Math.cos(a0) * h * 0.4 * e, y + h, z + Math.sin(a0) * h * 0.4 * e],
        ph = r() * TAU;
      if (i % 12 === 11) spray([x, y, z], top, 0.12, 0.35);
      C.hold(
        [x, y, z],
        [mix(x, top[0], 0.9), mix(y, top[1], 0.9), mix(z, top[2], 0.9)],
        C.near && i % (tre ? 5 : 3) === 0,
        0.001,
      );
      if (tre) {
        const up = nrm([Math.cos(a0) * e * 0.6 + r.g(0.2), 1, Math.sin(a0) * e * 0.6 + r.g(0.2)]),
          [A, B] = frame(up, [1, 0, 0]),
          l = l0 * r.u(0.8, 1.25);
        for (let j = 0; j < 3; j++) {
          const t = ph + j * 2.094;
          leaf(
            top,
            add(mad(mul(A, Math.cos(t)), B, Math.sin(t)), mul(up, 0.15)),
            up,
            l,
            l * 1.05,
            pl,
            0.35,
            r.u(0.4, 0.75),
          );
        }
      } else
        for (let j = 0; j < per; j++) {
          const u = j / (per - 1),
            az = ph + (j >> 1) * 1.57 + (j & 1) * Math.PI + r.g(0.3),
            l = l0 * (1.15 - 0.4 * u) * r.u(0.85, 1.15),
            s = 0.35 + 0.65 * u;
          leaf(
            [mix(x, top[0], s), mix(y, top[1], s), mix(z, top[2], s)],
            dir(az, mix(0.1, 0.55, u) + r.g(0.15)),
            jit(r, 0.35),
            l,
            l * 0.8,
            pl,
            r.u(0.2, 0.6),
            0.35 + 0.5 * u,
            r.g(0.2),
          );
        }
    }
  },
  sedge(C, P, leaf, spray) {
    const { r, k } = C,
      pl = P.sedge[C.v],
      H = clamp(C.H, 0.1, 0.2),
      tufts = 2 + ((r() * 2) | 0),
      n = Math.max(8, Math.round(C.n / tufts));
    for (let t = 0; t < tufts; t++) {
      const o = root(C, 0.5),
        hh = H * r.u(0.75, 1.15);
      spray(o, [o[0], o[1] + hh, o[2]], 0.3, 0.3);
      for (let i = 0; i < n; i++) {
        const age = r(),
          a = heading(C, i, 0.25),
          b = [o[0] + r.j(0.025), o[1] - 0.005, o[2] + r.j(0.025)],
          L = reach(C, b, a, hh * r.u(1.0, 1.5)),
          el = mix(1.3, 0.7, age) + r.g(0.1);
        leaf(
          b,
          dir(a, el),
          dir(a + Math.PI, 1.57 - el),
          L,
          0.011 * Math.sqrt(k) * r.u(0.8, 1.2),
          pl,
          mix(0.7, 1, age),
          0.45 + 0.3 * (1 - age),
          r.g(0.4),
        );
      }
    }
  },
  fern(C, P, leaf, spray, K) {
    const { r, k } = C,
      btn = C.alt,
      pl = (btn ? P.button : P.fern)[C.v],
      pairs = C.near ? 11 : C.mid ? 8 : 5,
      nf = clamp(Math.round(C.n / (pairs * 2)), 4, 14);
    for (let i = 0; i < nf; i++) {
      const age = 1 - i / nf,
        a = heading(C, i, 0.35),
        b = [C.x + Math.cos(a) * 0.03 + r.j(0.03), C.y - 0.005, C.z + Math.sin(a) * 0.03 + r.j(0.03)];
      const L = reach(C, b, a, clamp(Math.max(C.R * 1.2, C.H * 1.2), 0.15, 0.4) * r.u(0.8, 1.15) * (0.75 + 0.3 * age));
      const Sp = drape(
          C,
          spine(b, a, L, mix(1.4, 0.8, age) + r.g(0.1), mix(2.5, 9, age) * r.u(0.8, 1.3), 6, r.g(0.3)),
          0.02,
        ),
        up = nrm(jit(r, 0.3));
      spray(Sp[0], Sp[6], 0.35, 0.4);
      C.hold(b, null, false);
      if (C.mid) K.stem([Sp[0], Sp[2], Sp[4], Sp[6]], 0.0018, 0.0007, btn ? P.stem : P.green);
      for (let j = 0; j < pairs * 2; j++) {
        const sd = j & 1 ? 1 : -1,
          u = j / (pairs * 2),
          t = mix(0.2, 0.97, u),
          q = along(Sp, t),
          T = tang(Sp, t),
          [Sd, N] = frame(T, up);
        const gap = (L * 0.8) / pairs,
          l = btn
            ? Math.max(gap * 1.1, L * 0.09) * (1 - 0.4 * u)
            : L * 0.24 * Math.sin(Math.PI * (0.15 + 0.85 * u)) ** 0.8;
        leaf(
          q,
          mad(mad(mul(Sd, sd), T, 0.35 + 0.5 * u), N, 0.12 + r.g(0.1)),
          N,
          l,
          btn ? l * 0.85 : Math.max(l * 0.32, gap * 0.8),
          pl,
          0.3 + 0.3 * age,
          0.75 - 0.4 * age + 0.15 * u,
          r.g(0.15),
        );
      }
    }
  },
  moss(C, P, leaf, spray) {
    const { r, k, S } = C,
      pl = P.moss[C.v],
      nc = 3 + ((r() * 3) | 0),
      per = Math.max(6, Math.round(C.n / nc)),
      lean = r() * TAU;
    for (let i = 0; i < nc; i++) {
      const b = i ? root(C, 0.7) : [C.x, C.y, C.z];
      if (!free(C, b[0], b[2])) continue;
      const R = C.R * (i ? r.u(0.35, 0.6) : 0.7),
        H = Math.min(0.07, R * 0.4) * r.u(0.8, 1.3);
      spray(b, [b[0], b[1] + H, b[2]], 0, 0);
      for (let j = 0; j < per; j++) {
        const a = j * GOLD + r.g(0.3),
          u = Math.sqrt((j + 0.5) / per),
          x = b[0] + Math.cos(a) * R * u,
          z = b[2] + Math.sin(a) * R * u,
          y = S.h(x, z) + H * Math.sqrt(1 - u * u * 0.95) * r.u(0.8, 1.1);
        const l = 0.016 * k * r.u(0.8, 1.3);
        leaf(
          [x, y, z],
          dir((u > 0.4 ? a : lean) + r.g(0.8), 0.7 - 0.6 * u),
          [Math.cos(a) * u + r.g(0.3), 1, Math.sin(a) * u + r.g(0.3)],
          l,
          l * 0.7,
          pl,
          0.4,
          0.75 - 0.45 * u + r.j(0.1),
        );
      }
    }
  },
  seed(C, P, leaf, spray, K) {
    const { r } = C,
      pl = (C.alt ? P.seed2 : P.seed)[C.v],
      H = Math.max(0.12, C.H),
      Sp = spine([C.x, C.y - 0.01, C.z], r() * TAU, H, 1.45 - r() * 0.3, 1.5, 4, r.g(0.5));
    spray(Sp[0], Sp[4], 0.4, 0.5);
    C.hold(Sp[0], null, false);
    K.stem(Sp, 0.0022, 0.0012, P.green);
    const n = 5 + ((r() * 4) | 0),
      ph = r() * TAU;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1),
        l = (0.06 + H * 0.2) * (1.1 - 0.45 * u) * r.u(0.85, 1.15);
      leaf(
        along(Sp, 0.5 + 0.5 * u),
        dir(ph + i * GOLD, mix(0.2, 0.75, u) + r.g(0.1)),
        jit(r, 0.25),
        l,
        l * (C.alt ? 0.55 : 0.36),
        pl,
        r.u(0.4, 0.8),
        0.4 + 0.5 * u,
        r.g(0.3),
      );
    }
  },
};

function bake(K, S, o) {
  const A = K.L.a,
    nl = K.count,
    c = 0.03,
    dy = 0.015,
    NY = 24,
    x0 = S.x0 - 0.5,
    z0 = S.z0 - 0.5;
  const nx = Math.ceil((S.nx * S.c + 1) / c),
    nz = Math.ceil((S.nz * S.c + 1) / c),
    idx = new Int32Array(nx * nz).fill(-1);
  let cap = 1 << 17,
    cols = new Float32Array(cap * NY),
    where = new Int32Array(cap),
    top = new Uint8Array(cap),
    used = 0;
  const ci = new Int32Array(nl),
    cl = new Uint8Array(nl),
    inv = 0.65 / (c * c),
    H = S.H,
    sc = 1 / S.c,
    ic = 1 / c,
    idy = 1 / dy;
  for (let i = 0; i < nl; i++) {
    const b = i * LEAF_F;
    if (A[b + 12] > 5) {
      ci[i] = -1;
      continue;
    }
    const L = A[b + 3],
      h = L * 0.5,
      X = A[b] + A[b + 4] * h,
      Y = A[b + 1] + A[b + 5] * h,
      Z = A[b + 2] + A[b + 6] * h;
    let gi = ((X - x0) * ic) | 0,
      gj = ((Z - z0) * ic) | 0;
    gi = gi < 2 ? 2 : gi > nx - 3 ? nx - 3 : gi;
    gj = gj < 2 ? 2 : gj > nz - 3 ? nz - 3 : gj;
    const g = gj * nx + gi;
    let q = idx[g];
    if (q < 0) {
      q = idx[g] = used++;
      if (used > cap) {
        cap *= 2;
        const t = new Float32Array(cap * NY);
        t.set(cols);
        cols = t;
        const w = new Int32Array(cap);
        w.set(where);
        where = w;
        const u = new Uint8Array(cap);
        u.set(top);
        top = u;
      }
      where[q] = g;
    }
    const si = ((X - S.x0) * sc) | 0,
      sj = ((Z - S.z0) * sc) | 0,
      gy = si >= 0 && sj >= 0 && si < S.nx && sj < S.nz ? H[sj * S.nx + si] : 0;
    let l = ((Y - gy) * idy) | 0;
    l = l < 0 ? 0 : l > NY - 1 ? NY - 1 : l;
    cols[q * NY + l] += L * A[b + 7] * inv;
    if (l > top[q]) top[q] = l;
    ci[i] = q;
    cl[i] = l;
  }
  const kx = o.k ?? 0.9,
    EX = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) EX[i] = Math.exp((-kx * i) / 128);
  for (let q = 0; q < used; q++) {
    let s = 0;
    const o0 = q * NY;
    for (let l = top[q]; l >= 0; l--) {
      const v = cols[o0 + l],
        e = (s * 128) | 0;
      cols[o0 + l] = e < 1024 ? EX[e] : 0;
      s += v;
    }
  }
  const V = new Float32Array(used * NY),
    D = [1, nx, -1, -nx, 2 + nx, -2 - nx, 2 * nx - 1, -2 * nx + 1],
    E = [1, 1, 1, 1, 2, 2, 2, 2];
  for (let q = 0; q < used; q++) {
    const o0 = q * NY,
      T = top[q];
    for (let l = 0; l <= T; l++) V[o0 + l] = cols[o0 + l] * 2;
    for (let d = 0; d < 8; d++) {
      const n = idx[where[q] + D[d]],
        e = E[d],
        lim = n < 0 ? -1 : Math.min(T, top[n] - e),
        o1 = n * NY + e;
      for (let l = 0; l <= lim; l++) V[o0 + l] += cols[o1 + l];
      for (let l = lim < 0 ? 0 : lim + 1; l <= T; l++) V[o0 + l] += 1;
    }
  }
  let sum = 0,
    cnt = 0;
  for (let i = 0; i < nl; i++)
    if (ci[i] >= 0) {
      sum += V[ci[i] * NY + cl[i]];
      cnt++;
    }
  const mean = sum / 10 / Math.max(1, cnt),
    g = o.gain ?? 1.4;
  const LUT = new Float32Array(1025);
  for (let i = 0; i <= 1024; i++) LUT[i] = clamp((i / 1024 / mean) ** g * 0.78, 0.25, 1);
  let acc = 0;
  for (let i = 0; i < nl; i++) {
    if (ci[i] < 0) continue;
    const v = V[ci[i] * NY + cl[i]] * 0.1,
      s = LUT[(v * 1024) | 0];
    A[i * LEAF_F + 15] = s;
    acc += s * v;
  }
  const lift = (o.lift ?? 0.85) / (acc / Math.max(sum * 0.1, 1e-6));
  for (const p of K.pals)
    if (p.trans > 0) {
      p.col = mul(p.col, lift);
      p.young = mul(p.young, lift);
      p.back = mul(p.back, lift);
    }
  return mean;
}
