//
//
//
import { clamp, sat, ss, mix, vnoise, rng } from '../../water/util.js';
import { DEEP } from './scarp-alt-river.js';
import { LIP, KNOBS, ROPES, LEDGES, takeZ, sagAt, throwAt, ropeAt, ledgeZ } from './mix-drop-lip.js';

export const isLower = (F) => !!(DEEP.on && F && F.name === 'lower');
//
export const LIFT = { gain: 1.0, sun: 0.25, warm: 0.4 };

/*                                                           */
export function lowerSpan(C, j, i0, i1) {
  if (!DEEP.on) return [i0, i1];
  const o = 4 * j,
    cx = C.fr[o],
    fz = C.fr[o + 3];
  const col = (x) => clamp(Math.round(((x - cx) / fz + C.W / 2) / C.dx - 0.5), 1, C.NX - 2);
  return [col(LIP.x0), col(LIP.x1)];
}

export function lowerFall(F, Rb, C) {
  if (!isLower(F)) return null;
  const { world, cj } = Rb,
    { H, yTop, yBot } = F,
    span = F.a1 - F.a0,
    st = F.strands;
  const R = rng(5150);
  //
  const inv = (x, z, s) => {
    let a = 0;
    for (let k = 0; k < 3; k++) {
      const o = 4 * cj(s),
        dx = x - C.fr[o],
        dz = z - C.fr[o + 1],
        fx = C.fr[o + 2],
        fz = C.fr[o + 3];
      a = dx * fz - dz * fx;
      s = (cj(s) + 0.5) * C.dx + dx * fx + dz * fz;
    }
    return [a, s];
  };
  const sRef = (F.f.a + 0.5) * C.dx;
  const toA = (x) => inv(x, takeZ(x), sRef)[0];
  //
  if (st.length === ROPES.length)
    st.forEach((S, i) => {
      const [a, b, g, out, glass] = ROPES[i];
      Object.assign(S, { a0: toA(a), a1: toA(b), g, out, glass, lip: 0 });
      S.c = (S.a0 + S.a1) / 2;
      S.w = S.a1 - S.a0;
    });
  F.teeth.length = 0;
  for (const K of KNOBS) {
    const [a, s] = inv(K.x, takeZ(K.x), sRef);
    F.teeth.push({ a, w: K.r * 2, up: K.up, down: K.down, s });
  }
  F.groups = [[0], [1, 2], [3]]
    .filter((g) => st[g[g.length - 1]])
    .map((g) => {
      const a0 = st[g[0]].a0,
        a1 = st[g[g.length - 1]].a1;
      return { a0, a1, w: a1 - a0, c: (a0 + a1) / 2, g: st[g[0]].g };
    });
  const notch = (x) => sagAt(x) + 0.4 * vnoise(x / 2.5, 2.2, 611);
  const W3 = (x, z, y) => [x, y, z];
  return {
    jag: 0.5,
    take(take) {
      const n = take.length - 1;
      for (let c = 0; c <= n; c++) {
        const a = F.a0 + (span * c) / n,
          [x] = world(a, sRef);
        take[c] = inv(x, takeZ(x), sRef)[1];
      }
    },
    /*                                                                         */
    shape(S, si, rows, nPre, nc) {
      if (!ROPES[si]) return;
      const left = si === 0,
        right = si === st.length - 1,
        [, , , out, , kl, kr] = ROPES[si];
      const kT = 0.8 + 0.13 * out;
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r],
          mid = row[nc >> 1],
          u = mid.u < 0 ? mid.u / 30 : mid.u,
          h = Math.max(0, mid.u) * H;
        const [x0, x1] = ropeAt(si, u);
        const wobL = left ? (vnoise(u * 8, 4.1, 612) - 0.5) * 0.6 : 0,
          wobR = right ? (vnoise(u * 8, 9.1, 612) - 0.5) * 0.8 : 0;
        //
        let ms = 0;
        for (let c = 0; c <= nc; c++) ms += row[c].s;
        ms /= nc + 1;
        const pre = mid.u < 0 ? mid.u : 0;
        for (let c = 0; c <= nc; c++) {
          const q = row[c],
            m = q.m,
            t = m * 0.5 + 0.5;
          const x = mix(x0 + wobL, x1 + wobR, t);
          const xl = mix(ROPES[si][0], ROPES[si][1], t);
          let z = takeZ(mix(xl, x, 0.5)) + pre + throwAt(h, kT) + clamp(q.s - ms, -2.5, 3) * 1.15;
          const wl = left ? (1 - t) ** 1.5 : 0,
            wr = right ? t ** 1.5 : 0;
          if (left || right) {
            const sg = left ? -1 : 1,
              w = left ? wl : wr;
            //
            const ze = takeZ(ropeAt(si, 0)[left ? 0 : 1]) + pre + throwAt(h, 0.95) + ledgeZ(sg, u);
            z = mix(z + ledgeZ(sg, u) * 0.5 * (1 - t * (left ? 1 : 0) - (1 - t) * (right ? 1 : 0)), ze, w);
          }
          const [a, s] = inv(x, z, q.s);
          q.x = a;
          q.s = s;
          const along = q.u < 0 ? q.u : q.u * H,
            nk = ss(-6, 0, along) * (1 - ss(3, 16, along));
          q.y -= notch(x) * nk;
          q.y += 1.2 * (1 - Math.sqrt(Math.max(0, 1 - Math.abs(m) ** 3))) * ss(-5, 0, along) * (1 - ss(1, 10, along));
          const outer = m < 0 ? left : right,
            k = m < 0 ? kl : kr;
          q.edge =
            ((1 - Math.abs(m)) * (x1 - x0)) / 2 +
            (outer ? -0.2 : k >= 0 ? 1.5 * ss(KNOBS[k].down, KNOBS[k].down + 0.25, u) : 1.5);
          q.crown = Math.max(
            q.crown,
            0.3 + 0.15 * (1 - Math.abs(m)),
            0.95 * sat(sagAt(x) / 1.4) * (1 - ss(0.1, 0.4, u)),
          );
        }
      }
    },
    /*                                                                                           */
    spray(P) {
      const [fx, fz] = F.dir,
        sx = fz,
        sz = -fx;
      const put = (p, v, kind, size, life, str, aux) =>
        P.push(p[0], p[1], p[2], R(), v[0], v[1], v[2], kind, size, life, str, R(), fx, 0, fz, aux);
      for (const sg of [-1, 1]) {
        const S = sg < 0 ? st[0] : st[st.length - 1],
          ce = sg < 0 ? 0 : S.nc;
        for (const [lu] of LEDGES[sg]) {
          let r = S.nPre;
          while (r < S.rows.length - 1 && S.rows[r][ce].u < lu + 0.03) r++;
          const q = S.rows[r][ce];
          for (let n = 0; n < 6; n++) {
            const o = (R() * 2 - 0.5) * sg;
            put(
              [q.p[0] + sx * o + fx * 1.5, q.p[1] - 0.5, q.p[2] + sz * o + fz * 1.5],
              [fx * 2 + sx * sg * 1.5, 1 + 1.2 * R(), fz * 2 + sz * sg * 1.5],
              2,
              1.1 + 1.0 * R(),
              1.1 + 0.7 * R(),
              0.5,
              q.p[1] - 1.5,
            );
          }
        }
      }
      for (const K of KNOBS)
        for (let n = 0; n < (K.small ? 3 : 5); n++) {
          const sg = n % 2 ? 1 : -1,
            p = W3(K.x + sg * (K.r + 0.4), takeZ(K.x) - 2 + 2 * R(), yTop + 0.2);
          put(
            p,
            [fx * 3 + sx * sg * 0.8, 0.6 + 0.8 * R(), fz * 3 + sz * sg * 0.8],
            2,
            0.8 + 0.6 * R(),
            1.0 + 0.7 * R(),
            0.4,
            yTop - 1,
          );
        }
      //
      for (let n = 0; n < 12; n++) {
        const x = 9 + 5 * R(),
          p = W3(x, takeZ(x) - 14 - 26 * R(), yTop + 1 + 2 * R()),
          sp = 3 + 2 * R();
        put(p, [fx * sp, 0.3 + 0.6 * R(), fz * sp], 2, 2 + 1.8 * R(), 2.5 + 2 * R(), 0.1 + 0.08 * R(), yTop - 0.5);
      }
    },
    /*                                                        */
    finish(V, v0) {
      for (let o = v0; o < V.length; o += 24) {
        const n = vnoise(V[o] / 5, 1.3, 613),
          u = V[o + 3],
          sg = sat(sagAt(V[o]) / 1.8);
        //
        V[o + 19] = Math.min(1.8, V[o + 19] * (0.6 + 1.3 * sg + 0.3 * n));
        if (u > 0) V[o + 3] = u + 0.06 * (1 - sg) * (1 - ss(0.1, 0.5, u)) * ss(0, 0.03, u);
        V[o + 7] = Math.max(V[o + 7], 0.6);
        if (u < 0) V[o + 3] = u * (1.5 + 0.8 * n);
      }
    },
  };
}

/*                                                                                                 */
export function tieMist(plans) {
  const up = plans.find((p) => p.F.name === 'great'),
    lo = plans.find((p) => isLower(p.F));
  if (!up || !lo) return plans;
  const loc = (pl, w) => {
    const dx = w[0] - pl.F.foot[0],
      dz = w[2] - pl.F.foot[2];
    return [dx * pl.fz - dz * pl.fx, w[1] - pl.F.foot[1], dx * pl.fx + dz * pl.fz];
  };
  const add = (pl, o) =>
    pl.P.push({
      bend: [0, 0, 0],
      st: [1, 1, 1],
      jit: 0.35,
      kind: 0,
      grp: 2,
      drag: 0,
      fade: 0.5,
      ...o,
      id: 200 + pl.P.length + pl.F.idx * 50,
    });
  const L = lo.F,
    lip = loc(up, L.top),
    hw = L.span / 2;
  //
  for (const q of lo.P)
    if (q.kind === 2) {
      q.dens *= 0.45;
      q.spine = q.spine.map((p, i) => [p[0] + Math.sign(p[0]) * (3 + 3 * i), p[1], p[2]]);
    }
  //
  {
    const life = 8,
      run = lip[2] - 30;
    add(up, {
      src: [-15, 3, 16],
      vel: [(lip[0] - hw - 2 + 15) / life, 0.3, run / life],
      life,
      n: 3,
      r0: 4,
      r1: 6,
      dens: 0.04,
      st: [1.2, 0.7, 1.6],
      fade: 0.5,
    });
  }
  //
  const top = loc(lo, L.top);
  for (const [m, k, s] of [
    [-1.25, 1, -1],
    [1.25, 0.7, 1],
  ]) {
    add(lo, {
      src: [top[0] + m * hw, top[1] + 4, top[2] - 10],
      vel: [0.8 * s, 0.2, 3.0],
      bend: [0, -0.7, 0],
      life: 4.5,
      n: 3,
      r0: 3.5,
      r1: 5.5,
      dens: 0.05 * k,
      st: [1.2, 0.9, 1.2],
      fade: 0.4,
    });
  }
  return plans;
}

/*                                                                              */
export const liftWGSL = DEEP.on
  ? `
  if (p.y < ${(LIP.y0 + 3).toFixed(1)} && p.z > 10.0) { l.sky = mix(l.sky, vec3f(lum(l.sky)) * vec3f(1.04, 1.0, 0.95), ${LIFT.warm.toFixed(2)}) * ${LIFT.gain.toFixed(2)}; l.sun = max(l.sun, ${LIFT.sun.toFixed(2)} * smoothstep(0.05, 0.3, u)); }`
  : '';
