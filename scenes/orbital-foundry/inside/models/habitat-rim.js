//
import * as C from './core.js';
import { lin } from './habitat-kit.js';
import { TYPES } from './habitat-layout.js';
const { add, sub, mul, madd, cross, norm, mix, clamp, TAU } = C,
  PI = Math.PI;

//
export const dirOf = (a) => [Math.cos(a), 0, -Math.sin(a)];
export const tanOf = (a) => [-Math.sin(a), 0, -Math.cos(a)];
export const at = (a, R, y = 0) => [R * Math.cos(a), y, -R * Math.sin(a)];

//
function frame(m, R) {
  const c = (m.a0 + m.a1) / 2,
    h = (m.a1 - m.a0) / 2,
    curved = m.type === 'gallery';
  if (curved) {
    const L = 2 * h * R;
    return {
      L,
      curved,
      c,
      D: (s) => dirOf(m.a0 + s / R),
      T: (s) => tanOf(m.a0 + s / R),
      f: (s, u, v) => at(m.a0 + s / R, R + u, v),
    };
  }
  const L = 2 * R * Math.sin(h),
    d = dirOf(c),
    t = tanOf(c),
    o = mul(d, R * Math.cos(h));
  return {
    L,
    curved,
    c,
    D: () => d,
    T: () => t,
    f: (s, u, v) => [o[0] + t[0] * (s - L / 2) + d[0] * u, v, o[2] + t[2] * (s - L / 2) + d[2] * u],
  };
}

export function rim(K, G) {
  const { b, on, L: lod3 } = K,
    lod = K.lod,
    { R, r, mods } = G,
    k = r / 12;
  const NS = lod3(40, 20, 10);
  mods.forEach((m, idx) => {
    const F = frame(m, R),
      ty = TYPES[m.type],
      rnd = C.rng(1000 + Math.floor(m.var * 1e6));
    const next = mods[(idx + 1) % mods.length];
    K.scope('s' + m.span);
    const gap = 2.4 * k,
      gapOf = (md) => (md.type === 'node' ? gap : md.chained ? 0.9 * k : gap),
      g0 = gapOf(m),
      g1 = gapOf(next),
      shK = (g) => (g < gap ? 0.45 : 1);
    const neck = 6.2 * k;
    const hu = ty.hu * r,
      hv = ty.hv * r;
    //
    const e = { node: 2.6, quarters: 2.15, gallery: 2.2, store: 3.2, thermal: 2 }[m.type];
    const sec = (p, off = 0, sc = 1, blend = 0) => {
      const c = Math.cos(p),
        s = Math.sin(p),
        q = 2 / e;
      let u = hu * sc * Math.sign(c) * Math.abs(c) ** q,
        v = hv * sc * Math.sign(s) * Math.abs(s) ** q;
      if (blend > 1) {
        u = 0;
        v = 0;
      } else if (blend) {
        u = mix(u, neck * c, blend);
        v = mix(v, neck * s, blend);
      }
      if (off) {
        //
        const nu = (Math.sign(c) * Math.abs(c) ** (2 - q)) / hu,
          nv = (Math.sign(s) * Math.abs(s) ** (2 - q)) / hv,
          l = Math.hypot(nu, nv) || 1;
        u += (off * nu) / l;
        v += (off * nv) / l;
      }
      return [u, v];
    };
    const P = (s, p, off = 0) => {
      const [u, v] = sec(p, off);
      return F.f(s, u, v);
    };
    const N = (s, p) => norm(sub(P(s, p, 1), P(s, p, 0)));
    const S0 = g0,
      S1 = F.L - g1,
      sh = Math.min(F.L * 0.16, (m.type === 'gallery' ? 7 : m.type === 'store' ? 3 : 3.8) * k),
      sh0 = sh * shK(g0),
      sh1 = sh * shK(g1);
    const B0 = S0 + sh0,
      B1 = S1 - sh1,
      BL = B1 - B0;
    const nAx = F.curved ? Math.max(2, Math.round(BL / lod3(4, 14, 30))) : 1;
    const phis = NS;
    const ring = (s, sc = 1, bl = 0, off = 0, n = phis) =>
      Array.from({ length: n }, (_, i) => {
        const [u, v] = sec((i / n) * TAU, off, sc, bl);
        return F.f(s, u, v);
      });
    //
    const dome = m.type !== 'store' && m.type !== 'thermal';
    const nsh = lod3(4, 2, 1);
    const st = [[S0, 1.5]];
    for (let i = 0; i <= nsh; i++) {
      const t = i / nsh;
      st.push([S0 + sh0 * (dome ? 1 - Math.cos((t * PI) / 2) : t), dome ? 1 - Math.sin((t * PI) / 2) : 1 - t]);
    }
    for (let i = 1; i < nAx; i++) st.push([mix(B0, B1, i / nAx), 0]);
    for (let i = nsh; i >= 0; i--) {
      const t = i / nsh;
      st.push([S1 - sh1 * (dome ? 1 - Math.cos((t * PI) / 2) : t), dome ? 1 - Math.sin((t * PI) / 2) : 1 - t]);
    }
    const shellMat = { node: 'shellG', quarters: 'shell', gallery: 'shell', store: 'under', thermal: 'mli' }[m.type];
    st.push([S1, 1.5]);
    on(shellMat, () =>
      b.loft(
        st.map(([s, bl]) => ring(s, 1, bl)),
        { crease: 0.75, caps: false },
      ),
    );
    //
    const patch = (key, s0, s1, p0, p1, o0, o1, nt, ns = nAx) => {
      const n1 = Math.max(1, nt ?? Math.round(((p1 - p0) / TAU) * phis)),
        n0 = F.curved ? Math.max(1, Math.round(((s1 - s0) / BL) * ns)) : 1;
      on(key, () => K.slab(K.grid(P, s0, s1, p0, p1, n0, n1, o1), K.grid(P, s0, s1, p0, p1, n0, n1, o0), 0.75, false));
    };
    const band = (key, s, w, off) => {
      if (lod === 2) {
        w = Math.max(w, 0.8 * k);
        s = clamp(s, B0 + w, B1 - w);
      }
      on(key, () => {
        const bp =
          lod === 2
            ? [
                [-w, off],
                [w, off],
              ]
            : [
                [-w, -1.5 * k],
                [-w * 0.8, off],
                [w * 0.8, off],
                [w, -1.5 * k],
              ];
        b.loft(
          bp.map(([d, o]) => ring(s + d, 1, 0, o)),
          { crease: 0.75, caps: false },
        );
      });
    };
    //
    const sbox = (key, s, p, ls, lp, h, lift = 0) => {
      const n = N(s, p),
        t = F.T(s),
        w = cross(n, t),
        c = madd(P(s, p), n, lift + h / 2);
      on(key, () => K.obox(c, mul(t, ls / 2), mul(w, lp / 2), mul(n, h / 2), lift <= 0));
    };
    const squad = (key, s, p, ls, lp, lift) => {
      const n = N(s, p),
        t = mul(F.T(s), ls / 2),
        w = mul(cross(n, F.T(s)), lp / 2),
        c = madd(P(s, p), n, lift);
      if (lod > 0) {
        const dp = (lift + 0.3) / 2;
        on(key, () => K.obox(madd(c, n, -dp), t, w, mul(n, dp), true));
        return;
      }
      on(key, () =>
        K.quad(
          [
            madd(madd(c, t, -1), w, -1),
            madd(madd(c, t, 1), w, -1),
            madd(madd(c, t, 1), w, 1),
            madd(madd(c, t, -1), w, 1),
          ],
          n,
        ),
      );
    };
    //
    const pAtU = (side, u) => {
      const x = clamp(Math.abs(u) / hu, 0, 0.98),
        c = x ** (e / 2),
        p = Math.acos(c);
      const q = u < 0 ? PI - p : p;
      return side > 0 ? q : TAU - q;
    };
    //
    const cluster = (s, side, u, count) => {
      const lit = rnd(),
        tone = rnd(),
        pitch = 1.5,
        wh = 0.75,
        ww = 1.1;
      const p = pAtU(side, u),
        len = count * pitch,
        frac = lit < 0.1 ? 0 : 0.65 + 0.35 * rnd();
      const bits = Array.from({ length: count }, () => rnd());
      const key = tone < 0.7 ? 'win' : tone < 0.88 ? 'win2' : 'win3';
      if (lod === 2) {
        if (frac > 0.75) squad(key === 'win3' ? 'winFar3' : 'winFar', s + len / 2, p, len, 2.6, 0.6 * k + 0.2);
        return;
      }
      if (lod === 0) sbox('shellG', s + len / 2, p, len + 0.4, ww + 0.6, 0.5, -0.42);
      else squad('recess', s + len / 2, p, len + 0.5, ww + 0.7, 0.2);
      if (lod === 1) {
        if (frac === 0) {
          return;
        }
        //
        for (let i = 0; i < count; i += 3) {
          const n2 = Math.min(3, count - i);
          if (bits[i] < frac + 0.1) squad(key + 'm', s + (i + n2 / 2) * pitch, p, n2 * pitch - 0.9, 1.3, 0.3);
        }
        return;
      }
      for (let i = 0; i < count; i++) squad(bits[i] < frac ? key : 'glass', s + (i + 0.5) * pitch, p, wh, ww, 0.13);
    };
    const decks = (ds, s0 = B0 + 2, s1 = B1 - 2, dens = 1, sides = [1, -1]) => {
      for (const side of sides)
        for (const u of ds) {
          let s = s0 + rnd() * 3;
          while (s < s1 - 5.9) {
            const cnt = Math.min(5 + Math.floor(rnd() * 6), Math.floor((s1 - s) / 1.5)),
              adv = cnt * 1.5;
            if (cnt < 3) break;
            if (rnd() < dens) cluster(s, side, u, cnt);
            s += adv + 2 + rnd() * 3.5;
          }
        }
    };
    //
    const conduit = (p, rad, key = 'steel', off = 0.5) =>
      on(key, () => {
        const n = F.curved ? Math.max(2, nAx) : 1;
        const path = lin(n, (t) => P(mix(B0 + 0.5, B1 - 0.5, t), p, off * k));
        if (n === 1) K.rod(path[0], path[1], rad * k, rad * k, lod3(8, 6, 4), true);
        else b.sweep(path, C.circle(rad * k, lod3(8, 6, 4)), { crease: 1.6 });
      });
    if (m.type === 'quarters') {
      const nb = Math.max(2, Math.round(BL / (11 * k))),
        bw = BL / nb;
      for (let i = 0; i <= nb; i++)
        if (lod === 0 || (lod === 1 && (i % 2 === 0 || i === nb)) || (lod === 2 && i === 0))
          band(
            i === 0 || i === nb ? 'alloy' : 'shellG',
            mix(B0, B1, i / nb),
            (i === 0 || i === nb ? 0.7 : 0.35) * k,
            (i === 0 || i === nb ? 0.45 : 0.25) * k,
          );
      //
      patch('shellG', B0 + 0.8 * k, B1 - 0.8 * k, -0.34, 0.34, -0.1, 0.5 * k);
      if (lod === 0)
        for (let i = 1; i < nb; i++)
          patch('under', mix(B0, B1, i / nb) - 0.12, mix(B0, B1, i / nb) + 0.12, -0.32, 0.32, 0.3 * k, 0.54 * k, 4);
      const rows = m.seed < 0.5 ? [-7, -3.5, 0, 3.5, 7] : [-5.2, -1.7, 1.8, 5.3];
      decks(
        rows.map((x) => x * Math.max(k, 1)).filter((x) => Math.abs(x) < hu * 0.75),
        B0 + 1.5,
        B1 - 1,
        0.9,
      );
      if (lod < 2) {
        conduit(PI - 0.28, 0.4, 'steel', 0.35);
        conduit(PI - 0.16, 0.3, 'alloy', 0.3);
        for (let i = 0; i < nb; i++) {
          if ((i + idx) % 2 === 0)
            sbox(
              i % 3 ? 'mli' : 'shellG',
              B0 + (i + 0.5) * bw,
              PI + 0.22 + (idx % 2) * 0.05,
              bw * 0.7,
              4.2 * k,
              1.3 * k,
              -0.2 * k,
            );
        }
        if (idx % 3 === 0 && lod === 0) {
          const s = B0 + bw * 0.5,
            p = PI + 0.7;
          on('alloy', () => {
            const c = P(s, p),
              n = N(s, p);
            K.rod(madd(c, n, -1), madd(c, n, 1.4), 2.1, 2.1, 16, true);
            K.rod(madd(c, n, 1.4), madd(c, n, 1.7), 2.35, 2.35, 16, true);
          });
        }
      }
      if (lod < 1)
        for (const side of [1, -1]) {
          //
          for (const a of [2.45])
            patch('shellG', B0, B1, side > 0 ? a : TAU - a - 0.05, side > 0 ? a + 0.05 : TAU - a, -0.1, 0.18, 1);
        }
    }
    if (m.type === 'gallery') {
      //
      const gA = m.seed < 0.5 ? 1.4 : 1.6,
        gB = TAU - gA;
      const nb = Math.max(3, Math.round(BL / (6.5 * k))),
        bw = BL / nb;
      band('alloy', B0, 0.9 * k, 0.8 * k);
      band('alloy', B1, 0.9 * k, 0.8 * k);
      patch('shellG', B0 + 1, B1 - 1, -0.55, 0.55, -0.1, 0.7 * k, lod3(8, 4, 3));
      //
      const louvered = m.seed > 0.3 && m.seed < 0.7,
        hall = 4 + (Math.floor(m.seed * 7) % 3);
      const solid = (i) => nb > 6 && (i + 2) % hall === 0 && i < nb - 1 && i > 0;
      const nr = Math.max(5, Math.round(((gB - gA) * hv) / 3.0)),
        dp = (gB - gA) / nr,
        perM = 1 / ((hu + hv) / 2);
      const runs = [];
      for (let i = 0; i < nb; i++) {
        if (solid(i)) continue;
        if (i === 0 || solid(i - 1)) runs.push([i, i + 1, rnd()]);
        else runs[runs.length - 1][1] = i + 1;
      }
      //
      const ribbon = (key, s0, s1, p0, p1, lift) => {
        const n0 = Math.max(1, Math.ceil((s1 - s0) / lod3(8, 12, 16)));
        on(key, () =>
          K.slab(
            K.grid(P, s0, s1, p0, p1, n0, 1, lift),
            K.grid(P, s0, s1, p0, p1, n0, 1, -2),
            1.2,
            lod === 2 ? 'rim' : true,
          ),
        );
      };
      const wr = C.rng(77 + idx);
      for (const [i0, i1, st8] of runs) {
        const s0 = B0 + i0 * bw + 1.0 * k,
          s1 = B0 + i1 * bw - 1.0 * k,
          tone = st8 < 0.15 ? 'gal2' : 'gal';
        for (let j = 0; j < nr; j++) {
          const pc = gA + (j + 0.5) * dp,
            on1 = wr();
          const key = on1 < 0.15 ? 'gal2' : tone;
          if (lod === 2) {
            if (j % 2 === 0) ribbon(key, s0, s1, pc - dp * 0.35, pc + dp * (j + 1 < nr ? 1.25 : 0.4), 0.75 * k);
            continue;
          }
          const hw = 0.75 * perM;
          if (lod === 1) {
            for (let i = i0; i < i1; i++)
              ribbon(
                key,
                B0 + i * bw + 0.9,
                B0 + (i + 1) * bw - 0.9,
                pc - 0.8 * perM,
                pc + 0.8 * perM,
                0.45 * k + 0.15,
              );
            continue;
          }
          ribbon('recess', s0 - 0.3, s1 + 0.3, pc - hw * 1.3, pc + hw * 1.3, 0.12);
          const nw = Math.max(1, Math.round((s1 - s0) / 1.6)),
            st9 = (s1 - s0) / nw;
          for (let w = 0; w < nw; w++)
            squad(wr() < 0.9 ? key : 'gal2', s0 + (w + 0.5) * st9, pc, st9 - 0.55, 1.45, 0.2);
        }
      }
      for (let i = 0; i < nb; i++) {
        const s0 = B0 + i * bw,
          s1 = s0 + bw;
        if (solid(i)) {
          patch('shellG', s0, s1, gA - 0.05, gB + 0.05, -1 * k, (lod === 2 ? 1.1 : 0.6) * k + 0.1, lod3(20, 10, 6));
          continue;
        }
        if (i > 0 && lod < 2 && !solid(i - 1) && (lod === 0 || i % 2 === 0))
          patch(
            'shell',
            s0 - 0.45 * k,
            s0 + 0.45 * k,
            gA - 0.05,
            gB + 0.05,
            -0.5,
            (lod ? 1.0 : 0.75) * k + 0.1,
            lod3(16, 8, 6),
          );
        if (louvered && lod === 0)
          for (const side of [1, -1]) {
            const a = 2.0; //
            const p0 = side > 0 ? a : TAU - a,
              p1 = side > 0 ? a - 0.22 : TAU - a + 0.22;
            on('shellG', () => {
              const q = [
                [s0 + 0.6, p0, 0.4 * k],
                [s0 + 0.6, p1, 1.6 * k],
                [s0 + 0.6, p1, 1.85 * k],
                [s0 + 0.6, p0, 0.65 * k],
              ];
              K.hex(
                q.map((x) => P(...x)),
                q.map((x) => P(s1 - 0.6, x[1], x[2])),
              );
            });
          }
      }
      //
      for (const a of [gA, TAU - gA])
        patch('shell', B0, B1, a - 0.08, a + 0.08, -0.8 * k, 1.1 * k + 0.1 + (lod === 2 ? 0.5 * k : 0), 1);
      decks(
        [1.2, 4.4].map((u) => u + 3 * k).filter((u) => u < hu * 0.75),
        B0 + 2,
        B1 - 2,
        0.95,
      );
      G.lightsAt.push({ p: F.f(F.L / 2, 0, hv + 14 * k), big: BL > 60 });
    }
    if (m.type === 'store') {
      //
      const nc = Math.max(2, Math.round(BL / (9 * k))),
        cw = BL / nc;
      const cuts =
        lod === 2
          ? [-1.0, 1.0, TAU - 1.0]
          : [-0.45, 0.45, 1.15, 2.0, 2.6, TAU - 2.6, TAU - 2.0, TAU - 1.15, TAU - 0.45];
      const heavy = m.seed;
      for (let i = 0; i < (lod === 2 ? 1 : nc); i++)
        for (let j = 0; j < cuts.length - 1; j++) {
          const s0 = lod === 2 ? B0 : B0 + i * cw + 0.15,
            s1 = lod === 2 ? B1 : B0 + (i + 1) * cw - 0.15;
          const mid = (cuts[j] + cuts[j + 1]) / 2,
            outer = Math.cos(mid);
          const th = (outer > 0.3 ? 1.25 : outer > -0.5 ? 0.95 : 0.6) * k;
          const key = outer > 0.3 ? 'shield' : (j === 2 || j === 5) && heavy > 0.55 ? 'shield2' : 'shield';
          patch(
            key,
            s0,
            s1,
            cuts[j] + (lod === 2 ? 0 : 0.012),
            cuts[j + 1] - (lod === 2 ? 0 : 0.012),
            -0.1,
            th,
            lod === 0 ? 5 : lod === 1 ? 3 : Math.max(2, Math.round(((cuts[j + 1] - cuts[j]) / TAU) * 12)),
          );
        }
      band('steel', B0, 0.8 * k, 1.45 * k);
      band('steel', B1, 0.8 * k, 1.45 * k);
      if (lod < 1) for (let i = 1; i < nc; i += 2) band('steel', B0 + i * cw, 0.4 * k, 1.5 * k);
      //
      if (heavy < 0.55) {
        for (const side of [1, -1]) {
          const tl = Math.min(BL * 0.62, 30 * k),
            tr = 3.6 * k,
            u = -hu - tr * 0.35,
            v = side * 6.2 * k,
            sm = (B0 + B1) / 2 + (heavy - 0.5) * 6 * k;
          tank(K, F.f(sm - tl / 2, u, v), F.f(sm + tl / 2, u, v), tr, heavy < 0.5 ? 'mliG' : 'mliS');
          for (const d of [-0.3, 0.3])
            on('steel', () =>
              K.beam(
                F.f(sm + d * tl, u + 2 * k, v * 0.8),
                F.f(sm + d * tl, -hu * 0.7, v * 0.7),
                1.4 * k,
                3.5 * k,
                F.T(sm),
              ),
            );
        }
      } else {
        const sm = (B0 + B1) / 2;
        for (const side of [1, -1]) {
          sbox('shell', sm, (side * PI) / 2, 12 * k, 7 * k, 1.6 * k, 0.6 * k);
          sbox('safety', sm, (side * PI) / 2, 10 * k, 0.9 * k, 0.3, 2.1 * k);
          if (lod < 2) sbox('lamp', sm + 8 * k, (side * PI) / 2, 0.8, 0.8, 0.6, 0.9 * k);
        }
        //
        for (const side of [1, -1]) {
          const p = pAtU(side, 5.6 * k);
          for (let i = 0; i < 2; i++) {
            const s = B0 + 3 + i * (BL - 14);
            if (lod === 2) squad('winFar', s + 4, p, 9, 2.4, 1.8 * k);
            else for (let w = 0; w < 6; w++) sbox('win', s + w * 1.5, p, 0.8, 1.1, 0.8 * k, 0.6 * k);
          }
        }
      }
      G.zonesAt.push(['handling', F.f((B0 + B1) / 2, 0, hv), 14 * k, 0.5]);
    }
    if (m.type === 'thermal') {
      //
      //
      const np = Math.max(3, Math.round(BL / (9 * k)));
      const uo = hu + 1.0 * k,
        ui = -r - 9 * k,
        rowsN = lod === 2 ? 1 : 3,
        segs = lod === 2 ? 1 : np;
      for (const side of [1, -1]) {
        const v = side * (hv + 2.6 * k),
          th = lod === 2 ? 0.5 : 0.2 * Math.max(1, k);
        for (let i = 0; i < segs; i++)
          for (let j = 0; j < rowsN; j++) {
            const gp = lod === 2 ? 0 : 0.3;
            const s0 = mix(B0 - 1.5 * k, B1 + 1.5 * k, i / segs) + gp,
              s1 = mix(B0 - 1.5 * k, B1 + 1.5 * k, (i + 1) / segs) - gp;
            const u0 = mix(uo, ui, j / rowsN) - gp,
              u1 = mix(uo, ui, (j + 1) / rowsN) + (lod === 2 ? 0 : 1.0 * k) + gp * 0.5;
            //
            const lean = j === 0 && lod < 2 ? -side * 2.4 * k : 0,
              Xd = madd(mul(F.D(0), (u0 - u1) / 2), [0, 1, 0], lean / 2),
              c = F.f((s0 + s1) / 2, (u0 + u1) / 2, v + lean / 2);
            on('rad', () => K.obox(c, mul(F.T(0), (s1 - s0) / 2), Xd, [0, th, 0]));
            if (lod === 0)
              for (let f = 1; f < 6; f++)
                on('rad2', () =>
                  K.obox(madd(c, F.T(0), (f / 6 - 0.5) * (s1 - s0)), mul(F.T(0), 0.09), mul(Xd, 0.95), [
                    0,
                    th + 0.07,
                    0,
                  ]),
                );
          }
        const sa = B0 - 1.8 * k,
          sb = B1 + 1.8 * k;
        //
        on(lod === 2 ? 'collar' : 'steel', () => {
          for (let j = 1; j <= rowsN; j++) {
            const u = mix(uo, ui, j / rowsN) + 0.5 * k;
            K.rod(
              F.f(sa, u, v),
              F.f(sb, u, v),
              (j === rowsN ? 0.75 : 0.55) * k + (lod === 2 ? 0.3 : 0),
              (j === rowsN ? 0.75 : 0.55) * k + (lod === 2 ? 0.3 : 0),
              lod3(10, 6, 4),
              true,
            );
          }
          if (lod < 2) K.beam(F.f(sa, uo, v - side * 2.4 * k), F.f(sb, uo, v - side * 2.4 * k), 0.8 * k, 0.9 * k);
          for (const t of lod === 2 ? [0.2, 0.8] : [0.1, 0.5, 0.9]) {
            const s = mix(B0, B1, t);
            K.beam(
              F.f(s, lod < 2 ? mix(uo, ui, 1 / 3) : uo, v - side * 0.9 * k),
              F.f(s, ui + 0.5, v - side * 0.9 * k),
              1.1 * k,
              1.3 * k,
            );
            K.beam(F.f(s, hu * 0.3, side * hv * 0.7), F.f(s, hu * 0.5, v - side * 0.9 * k), 1.2 * k, 1.4 * k);
            K.beam(F.f(s, -hu * 0.4, side * hv * 0.7), F.f(s, -hu, v - side * 0.9 * k), 1.2 * k, 1.4 * k);
            if (side > 0) K.beam(F.f(s, ui + 1.5 * k, -v), F.f(s, ui + 1.5 * k, v), 1.0 * k, 1.0 * k, F.T(0));
          }
        });
        if (lod < 1)
          for (let i = 0; i < 3; i++) {
            const t = i / 2;
            on('steel', () =>
              K.rod(
                F.f(mix(sa, sb, t), -hu * 0.8, 0),
                F.f(mix(sa, sb, t), ui + 1.5 * k, v - side),
                0.7 * k,
                0.7 * k,
                lod3(8, 5, 4),
                true,
              ),
            );
          }
      }
      //
      if (lod < 2)
        for (let i = 0; i < np; i += 2)
          sbox(i % 4 ? 'shellG' : 'alloy', B0 + ((i + 0.5) * BL) / np, 0, (BL / np) * 0.8, 6 * k, 2.4 * k, -1.2 * k);
      G.zonesAt.push(['heat', F.f((B0 + B1) / 2, -hu, 0), BL * 0.5, 0.35]);
    }
    if (m.type === 'node') {
      band('steel', B0, 1 * k, 0.8 * k);
      band('steel', B1, 1 * k, 0.8 * k);
      for (const d of [-0.22, 0.22]) band('steel', mix(B0, B1, 0.5 + d), 0.7 * k, 0.7 * k);
      //
      const sm = F.L / 2;
      patch('shell', B0 + 1.2 * k, B1 - 1.2 * k, -0.7, 0.7, -0.2, 1.1 * k, lod3(8, 5, 3));
      for (const side of [1, -1]) {
        const tr = 4.3 * k,
          tl = BL * 1.15,
          v = side * (hv + tr * 0.55);
        tank(K, F.f(sm - tl / 2, 1 * k, v), F.f(sm + tl / 2, 1 * k, v), tr, 'mli');
        for (const d of [-0.25, 0.25])
          on('steel', () =>
            K.beam(F.f(sm + d * tl, 1 * k, v), F.f(sm + d * tl, 1 * k, side * hv * 0.8), 6 * k, 1.6 * k, F.T(sm)),
          );
      }
      decks([-6.2 * k, 6.4 * k], B0 + 1, B1 - 1, 1);
      //
      const ub = hu + 2.2 * k;
      on('dark', () => K.obox(F.f(sm, hu + 1.5 * k, 0), mul(F.T(sm), 4.5 * k), [0, 5 * k, 0], mul(F.D(sm), 1.3 * k)));
      for (const sd of [1, -1])
        for (const vv of [3.2, -3.2]) {
          const a = F.f(sm + sd * 4.3 * k, ub - 0.3 * k, vv * k),
            d = norm(madd(mul(F.T(sm), sd), F.D(sm), 0.18)),
            c = madd(a, d, 2.6 * k);
          if (lod < 2 || vv > 0) on('alloy', () => K.rod(a, c, 0.55 * k, 1.15 * k, lod3(12, 8, 5), true));
          if (vv > 0) G.thr.push([c, d, F.D(sm)]);
        }
      G.zonesAt.push(['soot', F.f(sm, ub, 0), 12 * k, 0.4]);
    }
    //
    const F2 = frame(next, R);
    const pA = F.f(S1, 0, 0),
      tA = F.T(S1),
      pB = F2.f(g1, 0, 0),
      tB = F2.T(g1);
    const nr = neck * 1.08;
    const gall = !!next.chained;
    const collarKey = gall ? 'steel' : 'collar';
    K.scope('');
    on(collarKey, () => {
      const n = lod3(32, 12, 8),
        up = [0, 1, 0];
      const rg = (p, t, rr) => {
        const o = norm(cross(up, t));
        return Array.from({ length: n }, (_, i) => {
          const q = (i / n) * TAU;
          return madd(madd(p, o, rr * Math.cos(q)), up, rr * Math.sin(q));
        });
      };
      const mid = mix(pA, pB, 0.5),
        tm = norm(add(tA, tB)),
        Ln = C.dist(pA, pB);
      const fl = nr + 1.1 * k,
        fw = Math.min(0.7 * k, Ln * 0.3);
      const S =
        lod === 2
          ? [rg(madd(pA, tA, -0.5), tA, nr), rg(madd(pB, tB, 0.5), tB, nr)]
          : [
              rg(madd(pA, tA, -1.2 * k), tA, nr),
              rg(madd(pA, tA, -1.2 * k), tA, fl),
              rg(madd(pA, tA, fw), tA, fl),
              rg(madd(pA, tA, fw), tA, nr),
              rg(madd(pB, tB, -fw), tB, nr),
              rg(madd(pB, tB, -fw), tB, fl),
              rg(madd(pB, tB, 1.2 * k), tB, fl),
              rg(madd(pB, tB, 1.2 * k), tB, nr),
            ];
      b.loft(
        lod === 0 && !gall
          ? [
              ...S.slice(0, 4),
              rg(madd(mid, tm, -0.35), tm, nr),
              rg(madd(mid, tm, -0.25), tm, nr + 0.5 * k),
              rg(madd(mid, tm, 0.25), tm, nr + 0.5 * k),
              rg(madd(mid, tm, 0.35), tm, nr),
              ...S.slice(4),
            ]
          : S,
        { crease: 0.75, caps: false },
      );
      m.joint = { mid, tm, nr };
    });
    if (lod === 0 && !gall)
      on('steel', () => {
        //
        const { mid, tm, nr: q } = m.joint,
          o = norm(cross([0, 1, 0], tm));
        for (let i = 0; i < 12; i++) {
          const an = ((i + 0.5) / 12) * TAU,
            d = madd(mul(o, Math.cos(an)), [0, 1, 0], Math.sin(an));
          K.obox(madd(mid, d, q + 0.35 * k), mul(tm, gap * 0.75), mul(cross(d, tm), 0.4 * k), mul(d, 0.45 * k));
        }
      });
    m.F = F;
    m.hu = hu;
    m.hv = hv;
  });
  K.scope('');
}

export function tank(K, a, c, r, key) {
  const { on } = K,
    L = C.dist(a, c),
    d = norm(sub(c, a)),
    n = K.L(18, 12, 8),
    h = Math.min(r * 0.8, L * 0.25);
  const steps = K.L(4, 2, 1),
    prof = [];
  for (let i = 0; i <= steps; i++) {
    const t = ((i / steps) * PI) / 2;
    prof.push([h * (1 - Math.cos(t)), r * Math.sin(t)]);
  }
  const full = [
    ...prof,
    ...prof
      .slice()
      .reverse()
      .map(([s, q]) => [L - s, q]),
  ];
  on(key, () => K.rev(a, d, full, n, { crease: 1.1 }));
  if (K.lod < 2)
    on('steel', () => {
      for (const t of [0.25, 0.75])
        K.rod(madd(a, d, L * t - r * 0.12), madd(a, d, L * t + r * 0.12), r * 1.04, r * 1.04, n);
    });
}
