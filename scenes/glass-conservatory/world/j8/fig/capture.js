import { state } from '../../focus/motion/event/look.js';
import { place } from '../../physics/act.js';
import { inv, xf, xd } from './kit.js';

const v3 = (a) => [a[0], a[1], a[2]];
const flat = (P) => Float32Array.from(P.flat());

export function withSkeleton(make) {
  return async (opts = {}) => {
    const tap = {},
      prev = state.onBegin;
    const hook = (lk) => {
      prev?.(lk);
      if (!lk || lk.j8) return;
      lk.j8 = tap;
      const ran = lk.ran,
        wood = lk.wood,
        attach = lk.attach,
        drawFig = lk.drawFig;
      lk.ran = (r, w) => {
        tap.R = r;
        tap.W = w;
        return ran(r, w);
      };
      lk.attach = (b) => {
        tap.B = b;
        return attach(b);
      };
      lk.wood = (b, P, rad, o) => {
        if (!tap.twig && typeof b.bind === 'function' && P.length > 32) {
          tap.twig = { P: P.map(v3), v0: b.of('bark').n, seg: o?.seg || 10, bind: b.bind, col: o?.col, col1: o?.col1 };
        }
        return wood(b, P, rad, o);
      };
      lk.drawFig = (b, S, M, o = {}) => {
        if (o.hero) {
          tap.fig = { v0: b.of('skin').n, o: { ...o } };
          const e = drawFig(b, S, M, o);
          tap.fig.v1 = b.of('skin').n;
          return e;
        }
        return drawFig(b, S, M, o);
      };
    };
    state.onBegin = hook;
    let act;
    try {
      act = await make(opts);
    } finally {
      if (state.onBegin === hook) state.onBegin = prev;
    }
    if (act?.data?.pose && tap.W && tap.R && tap.twig && tap.fig) {
      try {
        act.data.j8fig = skeleton(opts, act, tap);
      } catch (e) {
        console.warn('j8 fig skeleton skipped: ' + e);
      }
    }
    return act;
  };
}

function skeleton({ at = [0, 0, 0], yaw = 0, center, view }, act, { W, R, B, twig, fig }) {
  const D = act.data,
    site = center || [at[0], at[1] + 0.42, at[2]],
    G0 = [site[0], at[1], site[2]];
  const cam = view?.eye ? [view.eye[0] - G0[0], 0, view.eye[2] - G0[2]] : null;
  const F = place(G0, cam && Math.hypot(cam[0], cam[2]) > 1e-3 ? Math.atan2(cam[2], cam[0]) - Math.PI / 2 : yaw);
  const S = W.S,
    H = S.hero,
    shift = D.timing.release - D.start - R.tm.release;
  const g = B.m.skin;
  const body = (H, rec) => {
    const NT = 128,
      prof = new Float32Array((NT + 1) * 4);
    for (let i = 0; i <= NT; i++) {
      const t = i / NT,
        a = H.axis(t);
      prof.set([a[0], a[1], a[2], Math.max(0, H.rad(t))], i * 4);
    }
    const nu = rec.o.nu,
      nv = rec.o.nv,
      old = new Float32Array((nu + 1) * (nv + 1) * 8);
    for (let k = 0; k < (nu + 1) * (nv + 1); k++) {
      const v = rec.v0 + k;
      old.set(
        [
          g.position[v * 3],
          g.position[v * 3 + 1],
          g.position[v * 3 + 2],
          g.uv[v * 2 + 1],
          g.color[v * 4],
          g.color[v * 4 + 1],
          g.color[v * 4 + 2],
          g.color[v * 4 + 3],
        ],
        k * 8,
      );
    }
    const end = [H.top[0] + H.L[0] * 0.1 * H.R, H.top[1] + H.stalk, H.top[2] + H.L[2] * 0.1 * H.R];
    return {
      R: H.R,
      y0: H.y0,
      y1: H.y1,
      belly: H.belly,
      sq: H.sq,
      neck: H.neck,
      L: v3(H.L),
      prof,
      NT,
      end,
      old,
      nu,
      nv,
      sect: sectOf(H),
    };
  };
  const e = R.m.end,
    groundY = S.ground.height ? S.ground.height(e[0], e[2]) : 0;
  const bk = B.m.bark,
    n = twig.P.length - 1,
    W1 = twig.seg + 1,
    line = new Float32Array((n + 1) * 3),
    col = new Float32Array((n + 1) * 3),
    girth = new Float32Array(n + 1);
  for (let j = 0; j <= n; j++) {
    const c = [0, 0, 0],
      q = [0, 0, 0];
    for (let i = 0; i < twig.seg; i++) {
      const v = twig.v0 + j * W1 + i;
      for (let k = 0; k < 3; k++) {
        c[k] += bk.position[v * 3 + k] / twig.seg;
        q[k] += bk.color[v * 4 + k] / twig.seg;
      }
    }
    line.set(c, j * 3);
    col.set(q, j * 3);
    girth[j] = 0.5 * S.twigD(j / n);
  }
  const b0 = twig.bind(twig.P[0])[0],
    nT = S.twigP.length - 1;
  const grow = [
    ...S.riders.filter((q) => q.on >= 0).map((q) => ({ u: q.on, d: v3(q.d), fig: !!q.fig })),
    ...S.extra.map((q) => ({ u: q.u, d: v3(q.d), fig: false })),
  ];
  const old = act.parts.find((p) => p.name === 'drop-fern-leaf'),
    Mi = inv(F.M),
    byBone = new Map(),
    owner = new Map();
  for (const T of W.fronds) for (const G of T.G) for (const id of G.ids) owner.set(id + T.b0 - T.first, G);
  const area = new Map();
  if (old?.bind && old.geometry.extra) {
    const g = old.geometry,
      P = g.position;
    for (let v = 0; v < P.length / 3; v++) {
      const G = owner.get(old.bind[v * 3]);
      if (!G) continue;
      let L = byBone.get(G);
      if (!L) byBone.set(G, (L = { a: [], seed: g.extra[v * 4 + 2] }));
      L.a.push(
        ...xf(Mi, P.subarray(v * 3, v * 3 + 3)),
        ...xd(Mi, g.normal.subarray(v * 3, v * 3 + 3)),
        g.uv[v * 2],
        g.uv[v * 2 + 1],
        g.color[v * 4 + 1],
        g.color[v * 4 + 3],
      );
    }
    for (let t = 0; t < g.index.length; t += 3) {
      const G = owner.get(old.bind[g.index[t] * 3]);
      if (!G) continue;
      const a = g.index[t] * 3,
        b = g.index[t + 1] * 3,
        c = g.index[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        wx = P[c] - P[a],
        wy = P[c + 1] - P[a + 1],
        wz = P[c + 2] - P[a + 2];
      area.set(G, (area.get(G) || 0) + Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2);
    }
  }
  const fronds = W.fronds.map((T, fi) => {
    const tint = D.frondTint?.[fi],
      aoK = tint?.[5] || 1;
    const off = T.b0 - T.first,
      c = R.touch[T.tag];
    const pinnae = T.G.map((G) => {
      const half = new Float32Array(13);
      for (let i = 0; i <= 12; i++) half[i] = G.o.leaf.half(i / 12);
      let ao = 0,
        gr = 0,
        m = 0,
        dmg = 0;
      for (const l of G.list) {
        const C = l.part.geometry.color,
          E = l.part.geometry.extra;
        dmg = E[l.v0 * 4] - Math.floor(E[l.v0 * 4] + 0.005);
        for (let v = l.v0; v < l.v1; v++) {
          ao += C[v * 4 + 3];
          gr += C[v * 4 + 1];
          m++;
        }
      }
      let hit = -1;
      for (const id of G.ids)
        if (R.struck.has(id)) {
          const t = R.struck.get(id) + shift;
          if (hit < 0 || t < hit) hit = t;
        }
      const load = G.ids.reduce((s, id) => s + (W.fol.S.find((q) => q.i === id)?.hit || 0), 0);
      return {
        u: G.u,
        side: G.side,
        P: flat(G.P),
        n: G.n,
        ids: G.ids.map((i) => i + off),
        par: G.parent.ids[G.at] + off,
        base: v3(G.base),
        X: v3(G.X),
        pl: G.pl,
        up: v3(G.o.up),
        half,
        ao: m ? ao / m : 0.9,
        g: m ? gr / m : 0.03,
        dmg,
        hit,
        load,
        ...(() => {
          const L = byBone.get(G);
          if (!L) return {};
          const src = Float32Array.from(L.a);
          for (let i = 9; i < src.length; i += 10) src[i] = Math.min(1, src[i] / aoK);
          return { src, seed: L.seed, area: area.get(G) || 0 };
        })(),
      };
    });
    const K = T.stemK;
    return {
      L: T.L,
      b0: T.b0,
      bones: T.bones,
      n: T.n,
      ids: T.O.ids.map((i) => i + off),
      P: flat(T.P),
      N: v3(T.N),
      side: v3(T.up),
      r0: T.radius(0),
      r1: T.radius(1),
      rings: K ? flat(K.rings.map((r) => [r.u, ...r.c])) : null,
      stemAo: K ? K.rings.reduce((s, r) => s + r.col[3], 0) / K.rings.length : 0.86,
      stemSeed: K?.ex?.[2] ?? 256,
      pinnae,
      t0: c ? c.t0 + shift : -1,
      t1: c ? c.t1 + shift : -1,
    };
  });
  const force = new Float32Array(D.n * fronds.length),
    sh = Math.round(shift * D.fps);
  for (let f = 0; f < D.n; f++) {
    const q = R.trace[Math.min(R.trace.length - 1, Math.max(0, f - sh))];
    fronds.forEach((_, i) => (force[f * fronds.length + i] = q.by?.['f' + i] || 0));
  }
  return {
    M: Array.from(F.M),
    eye: cam ? [cam[0], view.eye[1] - G0[1], cam[2]] : null,
    fig: { ...body(H, fig), com: v3(W.F.com), pb0: D.free[1], NP: D.free.length - 1, groundY },
    twig: { line, col, girth, n, b0, nT, uT: S.uT, knot: v3(S.knot), hangEnd: v3(S.hangEnd), grow },
    fronds,
    force,
  };
}

function sectOf(H) {
  const x = H.sect(0, 0.5) - 1,
    z = H.sect(Math.PI / 2, 0.5) - 1;
  return [Math.hypot(x, z), Math.atan2(z, x)];
}
