export function parts(D) {
  const { AT } = D.atlas;
  const { TAU, D2R, clamp, mix, sstep, hash, noise, ID, isMetal, scaleOf, T, RY, RZ, mm, circle, range, deep } = D.mesh;
  const { read, refine, spin, turn, knurl, flutes, thread, slotted, screw, cheese, rmaxOf } = D.turn;
  const {
    soften,
    plate,
    gear,
    spoke,
    stations,
    sweep,
    rsec,
    csec,
    ribbon,
    pipe,
    inside,
    edgeDist,
    bore,
    mould,
    rows,
    ringOf,
    rrRing,
    fill,
    cap,
  } = D.cut;
  const { has, all, holesOn, take } = D.record;
  const { jewel, head, hollow, coined, blade, dial } = D.forms;
  const { watch } = D.watch;
  const B = {};
  const LV = D.L,
    pk = (a, b) => (LV.fine ? a : b);
  const polished = (s) => ({ ...s, id: ID.metal, c: s.c.map((v) => Math.min(1, v * 1.15)), x: 0.16, pol: 1 });
  const flat = (n, o) => ({ n, uv: 'flat', ...o });
  const lathes = (c) => all(c, 'lathe');
  const BOLD = { root: 0.1, lean: 1.6, tilt: 1.3, glint: 0.8, low: 0.4, high: 1.35 };
  function crisp(P, g = 0.8, dark = 0.6) {
    for (const p of P) {
      if (p.out > 0.25) {
        p.g = g;
        p.k *= 1.08;
      } else if (p.out < -0.25) p.k *= dark;
    }
    return P;
  }
  const grain = (swap, H = 0) =>
    swap ? (x, y, z) => [z + (H - y) * 0.3, x + (H - y) * 0.8] : (x, y, z) => [x + (H - y) * 0.3, z + (H - y) * 0.8];
  const chips =
    (seed, k = 1) =>
    (x, z) => {
      const v = noise(x * 0.22 + seed, z * 0.22);
      return v > 0.78 ? (v - 0.78) * 5 * k : 0;
    };
  const grooves =
    (dep = 0.22, w = 0.5, min = 1.6) =>
    (a, b, i, L) => {
      if (L < min || Math.abs(b.r - a.r) > L * 0.3 || Math.min(a.r, b.r) < 1.2) return null;
      const d = Math.min(dep, a.r * 0.1),
        e = Math.min(0.9, L * 0.3) / L,
        g = (w * 1.8) / L;
      return L > 6
        ? [
            [e, d, w],
            [e + g, d, w],
            [1 - e - g, d, w],
            [1 - e, d, w],
          ]
        : L > 3
          ? [
              [e, d, w],
              [1 - e, d, w],
            ]
          : [[0.5, d, w]];
    };
  B.lathe = (O, c, prof, n = 24, o = {}) => {
    if (o.flat || prof.length < 2) return false;
    const R = rmaxOf(prof),
      id = c.st.id,
      S = R * scaleOf(O.M);
    if (S < 0.3 || (O.lo && S < 6 && !has(c, /^near/))) return false;
    const a0 = (o.a0 || 0) * D2R,
      a1 = (o.a1 ?? 360) * D2R,
      uv = o.uv || 'around';
    const N = Math.max(Math.min(n, O.lo ? 24 : 32), O.seg(R, 8, 64));
    let P0 = read(
      prof.map((p) => p.slice(0, 4)),
      o.crease ?? 35,
    );
    if (P0.length < 2) return false;
    const H = O.hero && isMetal(id);
    if (o.lobes) {
      flutes(O, refine(P0, { round: 0, step: 0.7, kmax: 3 }), {
        count: o.lobes,
        dep: R * (o.amp || 0.07) * 1.6,
        crest: 0.3,
        ...(H ? { ...BOLD, dark: 0.45 } : {}),
        mask: (p) => (p.r > R * 0.55 ? 1 : 0),
      });
      return;
    }
    if (id === ID.flute) {
      const P = refine(P0, { round: 0.1, step: 1.5, fk: 1 });
      flutes(O, P, { ...(H ? BOLD : {}), mask: (p, j) => (j === 0 || j === P.length - 1 ? 0.2 : 1) });
      return;
    }
    if (id === ID.thread || id === ID.knurl) {
      const k = P0.findIndex((p, i) => i < P0.length - 1 && Math.abs(P0[i + 1].r - p.r) < 0.2 && P0[i + 1].y - p.y > 1);
      if (k >= 0) {
        const a = P0[k],
          b = P0[k + 1];
        O.with({ id: ID.metal }, () => {
          spin(O, P0.slice(0, k + 1), { n: N, rmax: R });
          spin(O, P0.slice(k + 1), { n: N, rmax: R });
        });
        if (id === ID.knurl) knurl(O, a.r, a.y, b.y, H ? { bold: true, pitch: 1.4, dep: 0.5 } : {});
        else thread(O, a.r, a.y, b.y, 0.8, { n: 16 });
        return;
      }
    }
    const L = P0.length,
      top = P0[L - 1],
      rim = P0[L - 2];
    if (top.r === 0 && rim.y === top.y && O.holes.length) {
      const holes = holesOn(O, top.y, (x, z, r) => Math.hypot(x, z) + r < rim.r - 0.3);
      if (holes.length) {
        const th = top.y - P0[0].y;
        const F = fill(
          circle(rim.r, N),
          holes.map((h) => ({ ...h, n: O.hero ? 24 : 16 })),
        );
        cap(O, F, top.y);
        for (const h of F.holes)
          bore(O, h.x, top.y, h.z, h.r, Math.min(th * 0.85, 2), { n: O.hero ? 24 : 16, step: h.r > 1.2 });
        take(F.holes);
        P0 = P0.slice(0, -1);
      }
    }
    const tool = has(c, /^t\.(driverUp|pinViseUp|handle|toolUp|oilerUp|crownStem|caseMiddle|loupe)|^h\.|^s\.loupe/);
    const cuts = tool && (isMetal(id) || has(c, /loupe/)) && !O.lo ? grooves() : null;
    if (H) crisp(P0, 0.7, 0.7);
    const P = O.lo
      ? P0
      : refine(P0, {
          round: clamp(R * 0.06, 0.04, 0.3) * (H ? 1.4 : 1),
          step: clamp(R * 0.15, 0.4, 2) / O.q,
          fk: R > 8 && !H && !has(c, /^near/) ? 2 : 1,
          share: has(c, /^near/) ? (H ? 0.22 : 0.15) : 0.4,
          kmax: O.hero ? 5 : 3,
          cuts,
          ck: H ? 0.5 : 1,
        });
    LV.mark(0.03, 0.03);
    spin(O, P, { n: N, uv, rmax: R, a0, a1, keep: true });
  };
  B.knurl = (O, c, col, r, y0, y1, n = 24, id = ID.knurl) => {
    if (O.lo) return false;
    O.s = c.st1;
    if (id === ID.flute) {
      const ch = Math.min(0.4, (y1 - y0) / 4);
      flutes(
        O,
        read([
          [r * 0.94, y0, 0.6],
          [r, y0 + ch, 1],
          [r, y1 - ch, 1],
          [r * 0.94, y1, 0.6],
        ]),
        { count: Math.min(120, Math.round((TAU * r) / 0.9)), ...(O.hero ? BOLD : {}) },
      );
      return;
    }
    if (r > 12) return false;
    knurl(O, r, y0, y1, O.hero ? { bold: true, pitch: 1.4, dep: 0.5 } : {});
  };
  B.prism = (O, c, poly, y0, y1, ch = 0.3, o = {}) => {
    const id = c.st.id,
      th = y1 - y0;
    if (poly.length < 3 || th <= 0 || id === ID.print) return false;
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (const [x, z] of poly) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    const size = Math.max(x1 - x0, z1 - z0),
      thin = Math.min(x1 - x0, z1 - z0);
    if (size * scaleOf(O.M) < (O.lo ? 8 : 1.2)) return false;
    const metal = isMetal(id),
      wood = id === ID.wood;
    const edge = o.ch ? O.state(c.n1 - 1, c.st) : null;
    const bev = Math.min(
      Math.max(ch, metal ? (O.hero ? 0.22 : 0.15) : wood ? 0.4 : 0.05) * (metal ? 1.15 : 1),
      th * 0.4,
      thin * 0.25,
    );
    const big = wood && size > 20 && !O.lo && !o.bottom;
    const P = O.lo
      ? poly
      : soften(poly, {
          crease: o.crease ?? 40,
          rad: wood ? 0.6 : 0.3,
          step: clamp(size / 20, 0.6, 3) / O.q,
          long: big ? 2.5 : 0,
          k: O.hero ? 3 : 2,
        });
    const H = holesOn(O, y1, (x, z, r) => inside(P, x, z) && edgeDist(P, x, z) > r * 0.8 + bev + 0.05);
    const go = () =>
      plate(O, P, y0, y1, {
        ch: bev,
        k: size > 6 ? 2 : 1,
        flat: metal || big,
        both: o.both,
        bottom: o.bottom,
        swap: o.swap,
        ao: o.ao,
        aoB: o.aoB,
        edge: edge || (O.hero && metal && size > 4 ? polished(c.st) : null),
        wide: O.hero && metal ? clamp((thin * 0.2) / bev, 1, has(c, /calibre/) ? 1.8 : 1.35) : 1,
        chip: big ? chips(c.st.seed) : null,
        wall: O.wall,
        holes: H.map((h) => ({
          ...h,
          r: Math.min(h.r, edgeDist(P, h.x, h.z) - bev - 0.1),
          dep: Math.min(th * 0.85, wood ? 5 : 2.5),
          step: h.r > 0.9 && metal,
          sink: Math.min(h.r * 0.25, wood ? 0.6 : 0.3),
        })),
      });
    let F;
    if (big) O.uv(grain(o.swap, y1), () => (F = go()));
    else F = go();
    take(F.holes);
  };
  B.bar = (O, c, st, o = {}) => {
    if (O.lo || st.length < 2 || st.some((s) => s.up)) return false;
    if (O.hero && isMetal(c.st.id)) {
      sweep(
        O,
        stations(st, st.length > 2 ? 1.5 : 1e9),
        (s) => csec(s.w / 2, s.h / 2, Math.max(o.ch ?? 0.25, 0.15) * 1.3),
        { up: o.up },
      );
      return;
    }
    sweep(
      O,
      stations(st, st.length > 2 ? 3 / O.q : 1e9),
      (s) => rsec(s.w / 2, s.h / 2, Math.max(o.ch ?? 0.25, 0.12) * 1.3, 2, s.e ?? 0.05),
      { up: o.up },
    );
  };
  B.printDisc = (O, c, name, R, y, n, o = {}) => {
    const q = AT[name];
    if (O.lo || !q || !/^dial/.test(name)) return false;
    O.s = c.st1;
    const dome = o.dome || 0.3,
      su = (q[2] - q[0]) / 2 / R,
      sv = (q[3] - q[1]) / 2 / R;
    dial(O, R, o.dome ? y : y - dome, dome, +name.slice(4) % 2 === 0, (x, z) => [
      (q[0] + q[2]) / 2 + x * su,
      (q[1] + q[3]) / 2 + z * sv,
    ]);
  };
  B['t.teeth'] = (O, c, r, n, th, ri, y0 = 0, o = {}) => {
    const dep = Math.min(r * 0.12, ((TAU * r) / n) * 0.42),
      leaf = r < 2.5 && th > r,
      esc = has(c, /calPart/) && o.ratchet;
    gear(O, r, n, leaf ? Math.max(dep, r * 0.3) : dep * 1.15, ri, y0, y0 + th, {
      kind: o.ratchet ? 'wolf' : leaf ? 'leaf' : 'gear',
      recess: o.ratchet && r > (O.hero ? 3.5 : 4) && !esc ? 0.2 : 0,
      inner: !!esc,
      bv: O.hero ? Math.min(0.14, r * 0.025) : Math.min(0.1, r * 0.02),
    });
  };
  B['n.rim'] = (O, c, r, n, ri, y0, y1, saw) =>
    gear(O, r, n, Math.min(r * 0.13, ((TAU * r) / n) * 0.5), ri, y0, y1, {
      kind: saw ? 'wolf' : 'gear',
      shift: saw ? 0 : 0.1,
      recess: saw ? 0.15 : 0,
      inner: !saw,
      tilt: 0.3,
      e: 0.5,
      aoB: 0.5,
      bv: 0.15,
    });
  const spokes = (O, c, a, b, wa, wb, flare, o) => {
    for (const k of all(c, 'prism')) {
      O.take(k);
      spoke(O, a, b, wa, wb, k.a[1], k.a[2], flare, o);
    }
    O.kids(c);
  };
  B['t.wheel'] = (O, c, r) => {
    if (O.lo) return false;
    spokes(O, c, r * 0.18, r * 0.74, r * 0.075, r * 0.06, 1.9);
  };
  B['near.wheel'] = (O, c, r) => spokes(O, c, r * 0.25, r * 0.7 + 0.3, r * 0.09, r * 0.065, 1.8, { ao: 0.85 });
  B['n.arbor'] = (O, c, r, y, top) => {
    if (O.lo) return false;
    const q = Math.max(0.9, r * 0.2),
      mid = y + (top - y) * 0.55;
    O.s = c.st1;
    if (mid - y > 0.3) {
      spin(
        O,
        read([
          [q * 1.2, 0, 0, 0.6],
          [q * 1.2, y],
        ]),
        flat(12),
      );
      gear(O, q * 1.3, O.hero ? 10 : 8, q * 0.4, q * 0.5, y, mid, { kind: 'leaf', bv: O.hero ? 0.06 : 0 });
    } else
      turn(
        O,
        [
          [q * 1.25, 0, 0, 0.6],
          [q * 1.25, mid, 1],
          [q * 0.6, mid],
        ],
        flat(16),
      );
    if (O.hero) {
      spin(
        O,
        read(
          [
            [q * 0.75, mid, 0.5, 0.8, 0.7],
            [q * 0.75, mix(mid, top, 0.3), 1, 1, 1, 1],
            [q * 0.55, mix(mid, top, 0.42), 1, 1, 1, 1],
            [q * 0.45, mix(mid, top, 0.45), 0, 0.8, 0.7],
            [q * 0.4, top - 0.08, 1, 1, 1.1, 1],
            [q * 0.3, top, 1, 1, 1.2, 1],
            [0, top - 0.1, 0, 0.5, 0.6],
          ],
          30,
        ),
        flat(20),
      );
      return;
    }
    turn(
      O,
      [
        [q * 0.6, mid, 0.5, 0.8],
        [q * 0.5, top, 1],
        [q * 0.2, top],
        [0, top - 0.15, 0, 0.5],
      ],
      flat(12),
    );
  };
  B['n.strip'] = (O, c, path, w, y0, y1) => {
    if (c.st.id === ID.weave) {
      const r = w * 0.5,
        h = (y1 - y0) / 2;
      pipe(
        O,
        path.map((p) => [p[0], y0 + h, p[1]]),
        r,
        {
          twist: !O.lo,
          n: O.lo ? 4 : O.hero ? 10 : 6,
          sy: Math.min(1, h / r),
          step: O.hero && !O.lo ? 0.45 : 0.7,
          max: O.hero && !O.lo ? 120 : 70,
        },
      );
      return;
    }
    ribbon(O, path, w, y0, y1, O.hero && !O.lo ? { step: 0.8, max: 260 } : { step: 1.3 });
  };
  B['t.screw'] = (O, c, s = 1, col, up = false) => {
    const L = lathes(c);
    if (O.lo || L.length < 2) return false;
    O.use(L[0]);
    screw(O, 0.5 * s, 0, 2.2 * s, cheese(s, 2.2 * s, 0.6 * s, O.hero), {
      w: 0.32 * s,
      dep: 0.36 * s,
      shank: !up,
      n: O.hero ? 12 : 16,
    });
  };
  B['near.screws'] = (O, c) => {
    if (O.lo) return false;
    for (const k of lathes(c)) {
      O.use(k);
      const p = k.a[0];
      screw(O, p[1][0], p[1][1], p[3][1], cheese(p[3][0], p[3][1], p[5][1] - p[3][1], O.hero), { n: 12 });
    }
  };
  B['t.jewel'] = (O, c, x, y, z, r = 1.1) => {
    const L = lathes(c);
    if (O.lo || L.length < 2) return false;
    O.use(L[0]);
    jewel(O, r, r * 1.6, 0.25, 0.22, () => O.use(L[1]));
  };
  const nearJewel = (O, c) => {
    const L = lathes(c);
    L.forEach((k, i) => {
      if (k.st.id === ID.glaze && L[i - 1] && !O.lo) {
        const g = L[i - 1];
        O.take(g);
        O.skip.add(k);
        O.at(T(0, g.a[0][0][1] - 0.05, 0), () => jewel(O, k.a[0][0][0], g.a[0][0][0], 0.12, 0.14, () => (O.s = k.st)));
      }
    });
    O.kids(c);
  };
  B['near.bridge'] = B['near.plate'] = nearJewel;
  B['t.sink'] = (O, c, x, y, z, r) => {
    const L = lathes(c)[0];
    if (O.lo || !L) return false;
    O.take(L);
    if (O.hero)
      spin(
        O,
        read(
          [
            [r * 1.5, -0.1, 0, 0.7, 0.6],
            [r * 1.45, 0.06, 1, 1, 1.1, 1],
            [r * 1.3, 0.14, 0.8, 1, 1.1, 1],
            [r * 1.18, 0.14, 0.6, 1, 1, 0.6],
            [r, -0.02, 0.3, 0.7, 0.45],
          ],
          30,
        ),
        flat(O.seg(r * 1.4, 16, 28)),
      );
    else
      spin(
        O,
        read(
          [
            [r * 1.35, -0.1, 0, 0.7],
            [r * 1.35, 0.04, 1],
            [r * 1.25, 0.1, 0.8],
            [r * 1.15, 0.1, 0.6],
            [r, 0, 0.3, 0.8],
          ],
          30,
        ),
        flat(O.seg(r * 1.35, 16, 28)),
      );
    O.kids(c);
  };
  B['t.barrel'] = (O, c, r = 8) => {
    const L = lathes(c),
      h = r * 0.38;
    if (L.length < 3) return false;
    const n = O.seg(r, 32, 56),
      y = h - 0.2;
    if (O.hero) {
      const d = deep(0.8, 1.6),
        R9 = r * 0.9,
        R8 = r * 0.8;
      O.take(L[0]);
      spin(
        O,
        read(
          [
            [R9, 0, 0, 0.6, 0.6],
            [R9, h * 0.45],
            [R9 - 0.25 * d, h * 0.52, 0, 0.5, 0.4],
            [R9, h * 0.6, 0.6],
            [R9, h - 0.2, 1, 1, 1.1, 1],
            [R9 - 0.4, h + 0.2, 1, 1, 1.15, 1],
            [R8 + 0.2, h + 0.2, 0.6, 1, 1, 0.8],
            [R8, h, 0.8, 1, 1, 0.8],
            [R8, h - 0.5, 0, 0.4, 0.4],
          ],
          30,
        ),
        { n },
      );
      O.take(L[1]);
      const g = 0.2 * d;
      spin(
        O,
        read(
          [
            [R8, y - g, 0, 0.4, 0.55],
            [R8 - 0.3, y - g, 0, 0.5, 0.6],
            [R8 - 0.5, y, 0.8, 1, 1.05, 0.5],
            [r * 0.44, y],
            [r * 0.44 - 0.2, y - g, 0, 0.6, 0.65],
            [r * 0.44 - 0.45, y - g, 0, 0.6, 0.65],
            [r * 0.44 - 0.65, y + 0.1, 0.8, 1, 1.05, 0.5],
            [0, y + 0.1],
          ],
          30,
        ),
        flat(n),
      );
      O.kids(c);
      return;
    }
    O.take(L[0]);
    turn(
      O,
      [
        [r * 0.9, 0],
        [r * 0.9, h * 0.5],
        [r * 0.9 - 0.15, h * 0.55, 0, 0.7],
        [r * 0.9, h * 0.6],
        [r * 0.9, h - 0.1, 1],
        [r * 0.9 - 0.3, h + 0.2, 0.8],
        [r * 0.8 + 0.15, h + 0.2, 0.6],
        [r * 0.8, h + 0.05, 0.5],
        [r * 0.8, h - 0.35, 0, 0.5],
      ],
      { n, round: 0.08, fk: 1 },
    );
    O.take(L[1]);
    spin(
      O,
      read(
        [
          [r * 0.8, y - 0.15, 0, 0.5],
          [r * 0.8 - 0.25, y - 0.15, 0, 0.6],
          [r * 0.8 - 0.4, y, 0.8],
          [r * 0.4, y],
          [r * 0.4 - 0.2, y - 0.15, 0, 0.7],
          [r * 0.4 - 0.45, y - 0.15, 0, 0.7],
          [r * 0.4 - 0.6, y + 0.1, 0.8],
          [0, y + 0.1],
        ],
        30,
      ),
      flat(n),
    );
    O.kids(c);
  };
  B['t.hand'] = B['near.hands'] = (O, c) => {
    if (O.lo) return false;
    for (const k of all(c, 'prism')) {
      O.take(k);
      blade(O, ...k.a.slice(0, 3));
    }
    O.kids(c);
  };
  B['near.back'] = (O, c, r) => {
    const [a, b] = lathes(c),
      H = a.a[0][2][1],
      n = O.seg(r, 32, 64);
    O.use(a);
    if (O.hero)
      spin(
        O,
        read(
          [
            [r * 0.8, 0, 0, 0.6, 0.6],
            [r * 0.88, H * 0.15, 0],
            [r * 0.94, H * 0.35, 0],
            [r * 0.985, H * 0.55, 0.3],
            [r, H * 0.75, 0.6, 1, 1, 0.8],
            [r - 0.25, H, 1, 1, 1.1, 1],
            [r * 0.9, H, 0.6, 1, 1, 0.8],
          ],
          40,
        ),
        flat(n),
      );
    else
      turn(
        O,
        [
          [r * 0.8, 0, 0, 0.6],
          [r * 0.93, H * 0.3],
          [r, H * 0.7, 1],
          [r, H, 1],
          [r * 0.9, H, 0.6],
        ],
        flat(n, { crease: 40, round: 0.12, fk: 1 }),
      );
    O.use(b);
    const Q = b.a[0],
      R = r * 0.9,
      y = (t) => {
        const q = t * R;
        let i = 0;
        while (i < Q.length - 2 && Q[i + 1][0] > q) i++;
        const s = (q - Q[i + 1][0]) / (Q[i][0] - Q[i + 1][0]);
        return mix(Q[i + 1][1], Q[i][1], s);
      };
    hollow(O, R, y, { n, d: 0.1, ao1: 0.7, w: 0.2, mark: 0.4, ring: 0.72 });
  };
  B['near.bezel'] = (O, c, r) => {
    const k = lathes(c)[0],
      H = k.a[0][2][1];
    O.use(k);
    const P = read(
      [
        [r, 0, 0, 0.6],
        [r, H * 0.5, 1],
        [r - 0.8, H, 0.6],
        [r - 1.2, H, 0.3],
        [r - 1.4, H - 0.2, 0, 0.6, 0.7],
        [r - 1.6, H, 0.3],
        [r - 2.2, H, 0.6],
        [r - 2.4, H - 0.3, 0.3, 0.8],
        [r - 2.8, H - 0.3, 0.5, 0.8],
        [r - 2.8, 0, 0, 0.7],
      ],
      30,
    );
    if (O.hero) crisp(P, 0.9, 0.55);
    if (O.lo || H < 0.8) spin(O, P, flat(O.seg(r, 32, 56)));
    else coined(O, P, 0.1, H * 0.5, flat(O.seg(r, 32, 56), { dep: 0.18, pitch: 1.6 }));
  };
  B['near.gasket'] = (O, c, r) => {
    const k = lathes(c)[0],
      p = k.a[0],
      H = p[2][1],
      w = r - p[5][0];
    O.use(k);
    const P =
      k.st.id === ID.paper
        ? [
            [r, 0, 0, 0.6],
            [r, H * 0.8],
            [r - 0.15, H],
            [r - w + 0.15, H],
            [r - w, H * 0.8],
            [r - w, 0, 0, 0.6],
          ]
        : [
            [r - w * 0.2, 0, 0, 0.6],
            ...range(O.lo ? 5 : O.hero ? 12 : 8, (i) => {
              const a = -0.3 + (i / (O.lo ? 4 : O.hero ? 11 : 7)) * 3.74;
              return [
                r - w / 2 + (w / 2) * Math.cos(a),
                H * 0.45 + H * 0.55 * Math.sin(a),
                0,
                0.7 + 0.3 * Math.max(0, Math.sin(a)),
              ];
            }),
          ];
    spin(O, read(P, 80), { n: O.seg(r, 28, 56) });
  };
  B['near.balance'] = (O, c, r) => {
    const P = all(c, 'prism');
    P.forEach((k, i) => {
      if (O.lo && i >= 3) return;
      O.take(k);
      const H = k.a[2];
      if (i < 3) spoke(O, 0, r * 0.87, 0.6, 0.45, 0, H, 1.7);
      else {
        const q = Math.min(0.6, H * 0.6);
        O.at(mm(T(r - 0.1, H - q, 0), RZ(-90)), () => {
          spin(
            O,
            read([
              [q * 0.6, 0, 0, 0.6],
              [q * 0.6, 0.3, 0, 0.7],
            ]),
            { n: 6 },
          );
          head(O, q, 0.3, 0.7, { n: 10, under: true, uv: 'flat' });
        });
      }
    });
    O.kids(c);
  };
  B['near.tag'] = (O, c, r, v) => {
    if (O.lo) return false;
    const w = r * 2,
      d = r,
      cx = -w * 0.12 + (v % 3),
      tilt = 0.25 * (v % 2 ? -1 : 1);
    const fd = deep(O.hero ? 0.45 : 0.3, 1.6),
      fold = (x, z) => {
        const u = (x - cx - z * tilt) / 1.3;
        return Math.abs(u) < 1 ? fd * (1 - Math.abs(u)) : 0;
      };
    for (const k of all(c, 'grid')) {
      const [nu, nv, f, o] = k.a;
      O.take(k);
      if (nv !== 2) {
        O.copyc(k.m0, k.m1);
        continue;
      }
      const x0 = f(0, 0)[0],
        x1 = f(1, 0)[0],
        U = range(pk(33, 17), (i) => i / pk(32, 16));
      for (let s = -3; s <= 3; s += 1) {
        const u = (cx + s - x0) / (x1 - x0);
        if (u > 0 && u < 1) U.push(u);
      }
      U.sort((a, b) => a - b);
      const NV = pk(14, 8),
        G = range(NV + 1, (j) =>
          U.map((u) => {
            const p = f(u, j / NV);
            return [p[0], p[1] - fold(p[0], p[2]), p[2], fold(p[0], p[2])];
          }),
        );
      let prev = null;
      G.forEach((row, j) => {
        const cur = row.map((p, i) => {
          const a = row[Math.max(0, i - 1)],
            b = row[Math.min(U.length - 1, i + 1)],
            e = G[Math.max(0, j - 1)][i],
            g = G[Math.min(NV, j + 1)][i];
          const sx = (b[1] - a[1]) / (b[0] - a[0] || 1),
            sz = (g[1] - e[1]) / (g[2] - e[2] || 1),
            q = o.uvr,
            u = U[i],
            t = j / NV;
          return O.v(
            p[0],
            p[1],
            p[2],
            -sx,
            1,
            -sz,
            q ? mix(q[0], q[2], u) : u * w,
            q ? mix(q[1], q[3], t) : t * d,
            0,
            1 - p[3],
            1 - p[3] * 0.8,
          );
        });
        O.strip(prev, cur);
        prev = cur;
      });
    }
    const e = lathes(c)[0],
      y = e.a[0][0][1];
    O.take(e);
    if (O.hero)
      spin(
        O,
        read(
          [
            [2.5, y - 0.02, 0, 0.7, 0.6],
            [2.35, y + 0.08, 0.5, 1, 1, 0.6],
            [2.1, y + 0.14, 0.5, 1, 1.1, 1],
            [1.6, y + 0.14, 0.5, 1, 1.1, 1],
            [1.3, y + 0.08, 0.5, 1, 1, 0.6],
            [1.1, y - 0.05, 0, 0.6, 0.5],
          ],
          60,
        ),
        flat(40),
      );
    else
      spin(
        O,
        read(
          [
            [2.4, y - 0.02, 0, 0.8],
            [2.3, y + 0.08],
            [1.3, y + 0.1],
            [1.1, y, 0, 0.7],
          ],
          60,
        ),
        flat(24),
      );
    O.kids(c);
  };
  B['near.dial'] = (O, c, r) => {
    if (O.lo) return false;
    const k = lathes(c)[0],
      th = k.a[0][1][1];
    O.take(k);
    spin(
      O,
      read([
        [r, 0, 0, 0.6],
        [r, th - 0.3, 1],
      ]),
      { n: O.seg(r, 32, 64) },
    );
    O.kids(c);
  };
  B['t.driverUp'] = (O, c, i = 0, L = 100) => {
    const r = 2.5 + (i % 9) * 0.13,
      K = c.kids || [];
    if (K.length < 10) return false;
    const n = pk(O.hero ? 72 : 48, O.hero ? 44 : 32),
      use = (k) => O.take(K[k]),
      hero = O.hero,
      key = hero ? O.key() : [0, 1, 0];
    const collar = (P) =>
      hero
        ? spin(O, D.turn0.refine(crisp(read(P, 30), 0.9, 0.45), { round: 0.06, fk: pk(3, 1), step: 1 }), {
            n,
            keep: true,
          })
        : turn(O, P, { n, round: 0.12, fk: 1 });
    use(0);
    const H = [
      [0.01, 0.25],
      [r * 0.5, 0.25],
      [r * 0.6, 0.05],
      [r * 1.45, 0.3],
      [r * 1.85, 1.2],
      [r * 1.85, 1.9],
      [r * (hero ? 1.7 : 1.78), 2.2],
      [r * 1.85, 2.5],
      [r * 1.85, 3.2],
      [r * 1.5, 4],
      [r * 0.5, 4.4],
    ];
    const oct = [];
    for (let f = 0; f < 8; f++)
      for (const s of [0.08, 0.92]) {
        const a = (f / 8) * TAU,
          b = a + TAU / 8;
        oct.push([mix(Math.cos(a), Math.cos(b), s), mix(Math.sin(a), Math.sin(b), s)]);
      }
    for (let f = 0; f < 16; f++) {
      const A = oct[f],
        C = oct[(f + 1) % 16],
        mx = (A[0] + C[0]) / 2,
        mz = (A[1] + C[1]) / 2,
        l = Math.hypot(mx, mz);
      for (let j = 0; j < H.length - 1; j++) {
        const p = H[j],
          q = H[j + 1],
          dr = q[0] - p[0],
          dy = q[1] - p[1];
        const groove = j === 5 || j === 6,
          kk = !hero ? 1 : groove ? 0.5 : clamp(1 + 0.5 * ((mx * key[0] + mz * key[2]) / l), 0.7, 1.4);
        O.g = hero && !groove && (f & 1 || j === 3 || j === 8) ? 0.7 : 0;
        const V = (v, D) =>
          O.v(
            v[0] * D[0],
            v[1],
            v[0] * D[1],
            (dy * mx) / l,
            -dr,
            (dy * mz) / l,
            f * r,
            v[1],
            f & 1 || j === 4 || j === 7 ? 1 : 0.4,
            groove ? 0.75 : 1,
            kk,
          );
        O.quad(V(p, A), V(p, C), V(q, C), V(q, A));
        O.g = 0;
      }
    }
    if (!O.lo) {
      use(1);
      thread(O, r * 0.45, 4, 8.2, hero ? 0.8 : 0.6, { n: hero ? 20 : 12 });
    }
    use(2);
    collar([
      [r * 0.4, 8],
      [r * 0.9, 8.5, 0.8],
      [r, 9.2, 1],
      [r, 9.7],
      [r - deep(hero ? 0.35 : 0.25, 1.5), 9.95, 0, 0.6],
      [r, 10.2],
      [r, 11],
    ]);
    use(3);
    if (hero) {
      const nb = pk(10, 6),
        bead = (a, b) =>
          range(nb + 1, (j) => {
            const t = j / nb;
            return [
              r * (0.96 + 0.08 * Math.sqrt(Math.sin(t * Math.PI))),
              mix(a, b, t),
              0.3,
              j % nb ? 1 : 0.6,
              j % nb ? 1.05 : 0.55,
            ];
          });
      spin(O, read([...bead(11, 13.65), ...bead(13.75, 16.4)], 50), { n });
    } else
      turn(
        O,
        [
          [r * 0.97, 11, 0, 0.7],
          [r * 1.04, 11.5, 0.5],
          [r * 1.04, 13.5],
          [r, 13.7, 0, 0.7],
          [r * 1.04, 13.9],
          [r * 1.04, 15.9, 0.5],
          [r * 0.97, 16.4, 0, 0.7],
        ],
        { n, round: 0.15, fk: 1 },
      );
    use(4);
    const nk = hero ? r * (1 - deep(0.2, 1.5)) : r * 0.86;
    collar([
      [r * 0.97, 16.4],
      [r * 1.03, 16.7, 1],
      [r * 1.03, 17.2, 1],
      [r, 17.4],
      [r, 18, 1],
      [nk, 18.4, 0, 0.6],
      [nk, 19.5, 0, 0.6],
      [r, 19.9, 1],
      [r, 20],
    ]);
    if (hero) {
      const st = use(5).st1,
        a = 20,
        b = L * 0.56,
        m = mix(a, b, 0.62),
        o = { bold: true, pitch: 1.5, dep: 0.55, wear: 0.25 };
      O.s = st;
      knurl(O, r * 1.02, a, m - 1.4, o);
      knurl(O, r * 1.02, m + 1.4, b, o);
      O.s = K[5].st.id === ID.metal ? K[5].st : { ...st, id: ID.metal };
      collar([
        [r * 0.9, m - 1.4, 0, 0.6],
        [r * 0.9, m - 1.0, 0, 0.6],
        [r * 1.02, m - 0.6, 1],
        [r * 1.02, m + 0.6, 1],
        [r * 0.9, m + 1.0, 0, 0.6],
        [r * 0.9, m + 1.4, 0, 0.6],
      ]);
    } else if (!O.lo) {
      O.s = use(5).st1;
      knurl(O, r * 1.02, 20, L * 0.56, { dep: 0.36, wear: 0.25 });
    }
    use(6);
    const gd = deep(hero ? 0.35 : 0.25, 1.5);
    collar([
      [r, L * 0.56],
      [r, L * 0.57],
      [r - gd, L * 0.573, 0, 0.6],
      [r, L * 0.576],
      [r, L * 0.582],
      [r - gd, L * 0.585, 0, 0.6],
      [r, L * 0.588],
      [r, L * 0.6, 1],
      [r * 0.8, L * 0.61, 0.5, 0.7],
    ]);
    use(7);
    const cnt = Math.max(12, Math.round((TAU * r * 0.95) / (hero ? 1.3 : 0.9) / 3) * 3);
    if (hero) {
      const P = read([
        [r * 0.85, L * 0.61],
        [r * 0.93, L * 0.615, 0.6],
        [r * 0.97, L * 0.622, 1],
        [r * 0.97, L * 0.665, 1],
        [r * 0.93, L * 0.675, 0.8],
        [r * 0.82, L * 0.69],
        [r * 0.7, L * 0.705],
        [r * 0.58, L * 0.72],
        [0.5 * r * 0.9, L * 0.732],
        [1.0, L * 0.74],
      ]);
      flutes(O, P, {
        ...BOLD,
        count: cnt,
        dep: 0.5,
        crest: 0.3,
        slit: (k) => (k % (cnt / 3) === 0 ? 1.0 : 0),
        mask: (p, j) => [0.2, 0.8, 1, 1, 1, 0.9, 0.75, 0.55, 0.3, 0][j],
      });
    } else
      flutes(
        O,
        read([
          [r * 0.85, L * 0.61],
          [r * 0.95, L * 0.62, 1],
          [r * 0.95, L * 0.67, 1],
          [r * 0.72, L * 0.7],
          [r * 0.5, L * 0.73],
          [1.0, L * 0.74],
        ]),
        {
          count: cnt,
          dep: 0.3,
          slit: (k) => (k % (cnt / 3) === 0 ? 0.8 : 0),
          mask: (p, j) => [0.3, 1, 1, 0.8, 0.5, 0][j],
        },
      );
    if (!O.lo) {
      use(8);
      turn(
        O,
        [
          [0.95, L * 0.73],
          [0.95, L * 0.78],
          [0.8, L * 0.8],
          [0.8, L * 0.84],
          [0.92, L * 0.86],
          [0.9, L * 0.93],
        ],
        { n: hero ? 20 : 12, crease: 20, fk: 1 },
      );
      use(9);
      const tw = 1.2 + (i % 9) * 0.15;
      sweep(
        O,
        range(7, (j) => {
          const t = j / 6;
          return {
            p: [0, L * (0.92 + 0.08 * t), 0],
            w: mix(1.8, tw, sstep(0, 0.6, t)),
            h: mix(1.6, 0.25, 1 - (1 - t) * (1 - t)),
            s: t * 8,
          };
        }),
        (s) => (hero ? csec(s.w / 2, s.h / 2, 0.2) : rsec(s.w / 2, s.h / 2, 0.12, 1, 0.3)),
        { up: [0, 0, 1] },
      );
    }
    O.kids(c);
  };
  B['t.tweezers'] = (O, c, L = 120, col, o = {}) => {
    const bars = all(c, 'bar');
    if (bars.length < 2 || o.flat) return false;
    const hero = O.hero,
      pitch = hero ? 1.6 : 1.3,
      cut = deep(hero ? 0.6 : 0.45, 1.4);
    bars.forEach((k, bi) => {
      O.take(k);
      const st = k.a[0],
        at = [],
        cutAt = [],
        len = stations(st, (l) => [0, l])[1].s;
      const add = (s, d = 0, f = 0) => {
        at.push(s);
        cutAt.push(Math.max(d, f * 0.8));
      };
      const a = len * 0.3,
        nc = Math.floor((len * 0.26) / pitch),
        f0 = len * 0.15,
        f1 = a - 2;
      add(0);
      add(f0 - 0.6);
      add(f0, 0, 1);
      add(f1, 0, 1);
      add(f1 + 0.6);
      for (let j = 0; j < nc; j++) {
        const s = a + j * pitch;
        add(s);
        if (LV.fine) {
          add(s + pitch * 0.15, 0.4);
          add(s + pitch * 0.25, 1);
          add(s + pitch * 0.6, 1);
          add(s + pitch * 0.72, 0.4);
          add(s + pitch * 0.85);
        } else {
          add(s + pitch * 0.25, 1);
          add(s + pitch * 0.6, 1);
          add(s + pitch * 0.85);
        }
      }
      for (let s = a + nc * pitch; s < len - 1; s += pk(1.2, hero ? 2.5 : 4)) add(s);
      add(len);
      const S = stations(st, () => at);
      S.forEach((s, j) => (s.cut = cutAt[j] !== cutAt[j - 1] || cutAt[j] !== cutAt[j + 1]));
      sweep(O, S, (s, j) => {
        const w = s.w / 2,
          h = s.h / 2,
          d = Math.min(cut, w * 0.9) * cutAt[j];
        const f = mix(hero ? 0.7 : 0.5, Math.min(hero ? 1.8 : 1.6, h * 0.7), sstep(0.56, 0.85, s.t)),
          fw = Math.min(w * 0.9, (hero ? 0.45 : 0.35) + f * 0.3);
        const g = Math.max(0.05, Math.min(h - f - 0.2, h * 0.7)),
          ao = d ? (hero ? 0.6 : 0.7) : 1,
          kk = d ? (hero ? 0.6 : 0.85) : hero ? 1.12 : 1.1,
          e = 0.9;
        const q = [
          [w - d, -g - 0.2, 1, 0.05, ao, kk],
          [w - d, g, 1, 0.05, ao, kk],
          [w, g + 0.2, 1, 0.1],
          [w, h - f, 1, 0.2],
          [w - fw, h, 1, e],
          [-w + 0.2, h, 1, e],
          [-w, h - 0.2, 1, 0.2, 0.8],
          [-w, -h, 1, 0.05, 0.6],
          [w, -h, 1, 0.3, 0.7],
        ];
        if (hero) {
          q[3] = [w, h - f, 1, 0.8, 1, 1.05, 0.5];
          q[4] = [w - fw, h, 1, e, 1, 1.05, 0.5];
          q[5] = [-w + 0.2, h, 1, e, 1, 1, 0.3];
          q[6] = [-w, h - 0.2, 1, 0.2, 0.8, 0.8];
          q[7] = [-w, -h, 1, 0.05, 0.6, 0.7];
        }
        return bi ? q : q.map((v) => [-v[0], ...v.slice(1)]).reverse();
      });
    });
    const pr = all(c, 'prism')[0];
    if (pr && !O.lo) {
      O.take(pr);
      const [, y0, y1] = pr.a,
        x = -L / 2 + 6;
      plate(O, soften(pr.a[0], { rad: 1.2, k: 3 }), y0, y1 - 0.3, {
        ch: 0.5,
        k: 2,
        both: true,
        bottom: true,
        flat: true,
        wall: [
          [0, 0],
          [0.45, 0],
          [0.5, 0.25, 0.6],
          [0.55, 0],
          [1, 0],
        ],
      });
      const dome = () =>
        spin(
          O,
          read(
            [
              [1.1, 0, 0, 0.6],
              [1.0, 0.12],
              [0.6, 0.26],
              [0, 0.3],
            ],
            80,
          ),
          { n: 12 },
        );
      O.with(polished(pr.st), () => {
        for (const dx of [-3, 3]) {
          for (const s of [-1, 1]) O.at([1, 0, 0, x + dx, 0, 0, -s, (y0 + y1) / 2, 0, s, 0, s * 1.6], dome);
          O.at(T(x + dx, y1 - 0.3, 0), dome);
        }
      });
    }
    O.kids(c);
  };
  B['x.dish'] = (O, c, r = 16, h = 6, col, kind = 'glaze') => {
    const k = lathes(c)[0];
    if (!k || kind !== 'metal') return false;
    O.use(k);
    const f = h * 0.25,
      fine = O.hero,
      n = pk(160, fine ? 88 : 64),
      seed = k.st.seed + r,
      lip = fine ? Math.min(0.7, r * 0.055) : Math.min(0.55, r * 0.042),
      m = pk(14, fine ? 10 : 8);
    const outer = [
      [r * 0.8, 0, 0, 0.8, 0.9],
      [r * 0.92, h * 0.2, 0, 0.95],
      [r * 0.955, h * 0.48, 0],
      [r - lip * 0.8, h - lip * 2.5, 0, 0.95, 0.95],
      [r - lip * 1.05, h - lip * 2.05, 0, 0.75, 0.75],
    ];
    const roll = range(m + 1, (i) => {
      const a = -1.7 + (i / m) * 4.9,
        up = Math.sin(a);
      return [
        r - lip + lip * Math.cos(a),
        h - lip + lip * up,
        up > -0.2 ? 1 : 0.3,
        up > -0.5 ? 1 : 0.8,
        up > 0 ? 1.1 : up > -0.6 ? 1 : 0.75,
        up > 0.4 ? 0.5 : 0,
      ];
    });
    const bowl = [
      [r - lip * 1.95, h - lip * 1.6, 0, 0.85, 0.85],
      [r * 0.905, h * 0.7, 0, 0.95, 1.05],
      [r * 0.86, h * 0.42, 0, 0.85, 1.05],
      [r * 0.8, h * 0.32, 0, 0.86, 1.08],
      [r * 0.72, f + 0.03, 0, 0.9, 1.1],
      [r * 0.6, f, 0, 0.93, 1.12],
      [0, f, 0, 0.95, 1.12],
    ];
    if (bowl[1][1] > bowl[0][1] - 0.3)
      bowl[1] = [mix(bowl[0][0], bowl[2][0], 0.5), mix(bowl[0][1], bowl[2][1], 0.5), 0, 0.9, 1];
    if (O.lo) {
      O.lit(-1, () => spin(O, read(outer, 60), flat(n, { rmax: r })));
      O.with(fine ? { id: ID.metal, x: 0.26, pol: 0.8 } : {}, () =>
        spin(O, read([outer[4], ...roll, bowl[0]], 60), flat(n, { rmax: r })),
      );
      O.lit(-1, () => spin(O, read(bowl.slice(0, 4), 60), flat(n, { rmax: r })));
      spin(O, read(bowl.slice(3), 60), flat(n, { rmax: r }));
      return;
    }
    const step = pk(0.4, fine ? 0.7 : 1.0),
      kmax = pk(10, fine ? 5 : 3);
    const P = [
      ...refine(read(outer, 60), { round: 0, step, kmax }).slice(0, -1),
      ...read([outer[4], ...roll, bowl[0]], 60),
      ...refine(read(bowl, 60), { round: 0, step, kmax }).slice(1),
    ];
    const count = 3;
    const K = range(count, (i) => {
      const onLip = i !== 1,
        w = (onLip ? 2.0 : 3.0) * (0.8 + hash(seed, i + 9) * 0.5);
      return [
        ((i + 0.25 + hash(seed, i) * 0.5) / count) * TAU,
        w / r,
        deep((onLip ? 0.45 : 0.55) * (0.8 + hash(seed, i + 5) * 0.4), 1.8),
        onLip ? h : h * 0.6,
        onLip ? h * 0.5 : h * 0.4,
      ];
    });
    const ang = range(n, (i) => (i / n) * TAU).filter((t) => K.every(([a, w]) => Math.abs(t - a) > w * 1.15));
    const cols = pk(10, fine ? 6 : 4);
    for (const [a, w] of K)
      for (let i = -cols; i <= cols; i++) {
        const t = a + (w * i) / cols;
        if (t > 0 && t < TAU) ang.push(t);
      }
    ang.sort((a, b) => a - b);
    ang.push(TAU);
    const dent = (rr, y, t) => {
      let d = 0;
      for (const [a, w, dep, yc, hh] of K) {
        const q = ((t - a) / w) ** 2 + ((y - yc) / hh) ** 2;
        if (q < 1) d = Math.max(d, dep * (1 - q) ** 1.5);
      }
      return d * sstep(r * 0.7, r * 0.85, rr);
    };
    const key = O.key ? O.key() : [0, 1, 0];
    const disp = (rr, y, t, nr, ny) => {
      const d = dent(rr, y, t);
      return nr < -0.3 && y < h - lip * 1.7 ? -d * 0.8 : d;
    };
    const shade = (d, nx, ny, nz, x0, y0, z0) => {
      if (!d) return 1;
      const l = Math.hypot(nx, ny, nz) || 1,
        dn = (nx / l - x0) * key[0] + (ny / l - y0) * key[1] + (nz / l - z0) * key[2];
      return clamp(1 + 2 * dn, 0.65, 1.5) * (1 - 0.2 * clamp(Math.abs(d) / 0.5));
    };
    const i0 = P.findIndex((p) => p.y >= h - lip * 2.06),
      i1 = P.findIndex((p, i) => i > i0 + m && p.y <= bowl[0][1] + 1e-6);
    const o = flat(n, { rmax: r, ang, disp, shade });
    O.lit(-1, () => spin(O, P.slice(0, i0 + 1), o));
    if (fine) O.with({ id: ID.metal, x: 0.26, pol: 0.8 }, () => spin(O, P.slice(i0, i1 + 1), o));
    else spin(O, P.slice(i0, i1 + 1), o);
    const i2 = P.findIndex((p, i) => i > i1 && p.r < r * 0.8);
    O.lit(-1, () => spin(O, P.slice(i1, i2 + 1), o));
    spin(O, P.slice(i2), o);
  };
  B['h.punch'] = (O, c, L, r, kind) => {
    const k = lathes(c)[0],
      p = k.a[0],
      tip = kind % 4,
      n = pk(36, 20),
      y = L * 0.72;
    O.take(k);
    const g = (t, d = 0.2) => [
      [r, t - 0.3, 0.6],
      [r - d, t, 0, 0.55, 0.7],
      [r, t + 0.3, 0.6],
    ];
    const body = O.lo
      ? [
          [r, 0],
          [r, y, 0.4],
        ]
      : [
          [r, 0, 0, 0.5],
          [r, L * 0.2],
          [r * 0.8, L * 0.2],
          [r * 0.8, L * 0.45],
          [r, L * 0.45],
          ...g(L * 0.54),
          ...g(L * 0.67, 0.3),
          [r, y, 0.6],
        ];
    const end = [
      [
        [r * 0.8, L * 0.78],
        [r * 0.55, L * 0.82],
        [r * 0.45, L * 0.86],
        [r * 0.42, L - 0.15, 1],
        [r * 0.36, L, 0.8],
        [r * 0.15, L],
        [0, L - 0.3, 0, 0.4, 0.5],
      ],
      [
        [r * 0.75, L * 0.79],
        [r * 0.7, L * 0.81],
        [r * 0.7, L - 0.2, 1],
        [r * 0.62, L, 0.8],
        [r * 0.4, L, 0.5],
        [r * 0.35, L - 0.2, 0, 0.6, 0.6],
        [r * 0.35, L - 1.2, 0, 0.3, 0.3],
        [0, L - 1.2, 0, 0.3, 0.3],
      ],
      [
        [r * 1.02, L * 0.8],
        [r * 1.25, L * 0.9, 0.8],
        [r * 1.25, L * 0.94],
        [r * 1.18, L * 0.95, 0, 0.6],
        [r * 1.25, L * 0.96],
        [r * 1.25, L - 0.3, 1],
        [r * 1.1, L, 0.8],
        [r * 0.5, L],
        [r * 0.4, L - 0.25, 0, 0.7],
        [0, L - 0.25, 0, 0.8],
      ],
      [
        [r * 0.75, L * 0.8],
        [r * 0.45, L * 0.9],
        [0.3, L, 0.8],
        [0, L],
      ],
    ][tip];
    spin(O, D.turn0.refine(read([...body, ...end], 50), { round: 0.06, fk: pk(3, 2), step: pk(1, 2), kmax: 3 }), {
      n,
      keep: true,
    });
    O.kids(c);
  };
  B['h.punchBlock'] = (O, c) => {
    const body = all(c, 'prism')[1];
    if (!O.lo && body) {
      const H = body.a[2],
        t = 4.6 / (H - 1.4);
      O.wall = [
        [0, 0],
        [t, 0],
        [t + 0.03, 0.35, 0.6],
        [t + 0.06, 0],
        [1, 0],
      ];
      O.take(body);
      B.prism(O, body, ...body.a);
      O.wall = null;
    }
    O.kids(c);
  };
  B['h.strap'] = (O, c) => {
    if (O.lo) return false;
    for (const k of lathes(c)) {
      O.take(k);
      slotted(
        O,
        [
          [1.4, 0],
          [1.35, 0.3, 1],
          [1.0, 0.62],
          [0.5, 0.78],
          [0, 0.8],
        ],
        { under: false, n: 16 },
      );
    }
    O.kids(c);
  };
  B['x.skirt'] = (O, c, P, prof) => {
    if (c.st.id !== ID.wood || prof.length < 4) return false;
    const Q = prof.map((p) => p.slice());
    const i = Q.findIndex((p, j) => j && p[0] === 0 && Q[j - 1][0] === 0 && p[1] - Q[j - 1][1] > 1.5);
    if (i > 0) {
      const y = mix(Q[i - 1][1], Q[i][1], 0.4),
        w = Math.min(0.5, (Q[i][1] - Q[i - 1][1]) * 0.3);
      Q.splice(i, 0, [0, y - w, 0.5], [w * 0.8, y, 0, 0.55, 0.75], [0, y + w, 0.5]);
    }
    const R = rows(Q, 80),
      H = prof[prof.length - 1][1],
      ch = chips(c.st.seed, 1.2);
    const ring = ringOf(soften(P, { step: O.lo ? 6 : 2, long: O.lo ? 0 : 3, rad: 0 }));
    O.uv(grain(0, H), () =>
      mould(O, ring, R, {
        out: 1,
        mod: O.lo
          ? null
          : (x, z, j, d, y) => {
              const v = ch(x, z) * sstep(H - 3, H - 0.5, y) * (1 - sstep(1.5, 2.5, d));
              return [v, -v * 0.6];
            },
      }),
    );
  };
  function well(O, ring, H, dep, cove, lip, lining, inner, cx, cz, col = lip * 1.6) {
    const fy = H - dep,
      K = pk(7, 4),
      top = [
        [-col, H, col > lip * 2 ? 0.5 : 0.3],
        [-lip, H, 0.85],
      ];
    for (let i = 1; i <= K; i++) {
      const a = ((i / K) * Math.PI) / 2;
      top.push([-lip + lip * Math.sin(a), H - lip + lip * Math.cos(a), 0.8 - (0.3 * i) / K, 0.95]);
    }
    top.push([0, fy + cove, 0, 0.7]);
    const bot = range(K + 2, (i) => {
      const a = ((i / (K + 1)) * Math.PI) / 2;
      return [
        cove * (1 - Math.cos(a)),
        fy + cove * (1 - Math.sin(a)),
        (0.2 * i) / (K + 1),
        0.65 + (0.07 * i) / (K + 1),
      ];
    });
    bot.push([inner, fy, 0.7, 0.92]);
    O.uv(grain(0, H), () => mould(O, ring, rows(top, 60), { out: 1 }));
    O.with(lining || {}, () => {
      const R = mould(O, ring, rows(bot, 80), { out: 1 }),
        m = O.v(cx, fy, cz, 0, 1, 0, cx, cz, 0.9, 1);
      R.forEach((v, i) => O.t(m, v, R[(i + 1) % R.length]));
    });
  }
  B.pocketTile = (O, c, t, H, o = {}) => {
    const { x0, z0, x1, z1 } = t,
      cx = t.cx ?? (x0 + x1) / 2,
      cz = t.cz ?? (z0 + z1) / 2,
      m = o.wall ?? 2.2;
    const hw = t.hw ?? (x1 - x0) / 2 - m,
      hd = t.hd ?? (z1 - z0) / 2 - m,
      r = Math.min(t.r ?? Math.min(hw, hd) * 0.6, hw, hd),
      dep = t.depth ?? H * 0.6;
    const lip = Math.min(0.9, m / 1.7),
      ring = rrRing(cx, cz, hw, hd, r, pk(12, 8), 1, 1);
    O.uv(grain(0, H), () =>
      cap(
        O,
        fill(
          [
            [x0, z0],
            [x1, z0],
            [x1, z1],
            [x0, z1],
          ],
          [{ ring: ring(-lip * 1.6) }],
        ),
        H,
        1,
        1,
        (x, z) => (Math.abs(x - cx) > hw + m * 0.9 || Math.abs(z - cz) > hd + m * 0.9 ? 0.15 : 0.3),
      ),
    );
    well(
      O,
      ring,
      H,
      dep,
      Math.min(o.cove ?? 2.5, dep * 0.8, r * 0.9),
      lip,
      o.lining && O.state(c.n1 - 1, c.st),
      Math.min(o.cove ?? 2.5, dep * 0.8, r * 0.9) + 1.5,
      cx,
      cz,
    );
  };
  B['x.fittedBoard'] = (O, c, W, D, H, outline, wells, o = {}) => {
    const sk = all(c, 'x.skirt')[0];
    if (!sk) return false;
    const st = sk.st,
      lining = O.state(c.n1 - 1, st),
      dep = o.depth ?? 4;
    O.copyc(c.m0, sk.m0);
    B['x.skirt'](O.use(sk), sk, ...sk.a);
    for (const w of wells) {
      const R =
        w.hw === undefined
          ? rrRing(w.x, w.z, w.r, w.r, w.r, pk(20, 12))
          : rrRing(w.x, w.z, w.hw, w.hd, w.hd - (w.ring(0)[0][1] - w.z), pk(10, 6), 1, 1);
      const dp = w.d ?? dep,
        cove = Math.min(2.4, dp * 0.7);
      O.s = st;
      well(O, R, H + 0.02, dp, cove, 0.7, lining, Math.min(w.r * 0.6, cove + 4), w.x, w.z, (o.step ?? 1.5) * 1.6);
    }
  };
  const cased = (O, c, r, ya, yb, crown) => {
    const L = lathes(c);
    if (!L.length) return false;
    O.take(L[0]);
    const o = { n: O.seg(r, 40, 64), rmax: r };
    if (O.hero && crown < 0) {
      const h = L[0].a[0].reduce((m, p) => Math.max(m, p[1]), 0),
        q = r / 23,
        v = h / 8,
        d = deep(0.35, 1.6);
      const P = read(
        [
          [19.8 * q, 0.5 * v, 0, 0.6],
          [21.4 * q, 0, 0.6, 0.7, 0.7],
          [22.2 * q, 0.9 * v, 0],
          [22.7 * q, 1.8 * v, 0],
          [22.85 * q, 2.1 * v, 1],
          [22.85 * q - d, 2.45 * v, 0, 0.6, 0.65],
          [23.05 * q, 2.8 * v, 1],
          [23.2 * q, 4 * v, 1],
          [23.05 * q, 5.2 * v, 1],
          [22.85 * q - d, 5.55 * v, 0, 0.6, 0.65],
          [22.8 * q, 5.9 * v, 1],
          [22.45 * q, 6.5 * v, 0.3],
          [22.08 * q, 7 * v, 0.4],
          [21.7 * q, 7.6 * v, 0.6, 1, 1, 0.8],
          [21.3 * q, 8 * v, 1, 1, 1.1, 0.8],
          [20.7 * q, 8 * v, 0.6, 1, 1, 0.6],
          [20.45 * q, 7.7 * v, 0, 0.6, 0.5],
          [20.2 * q, 7.7 * v, 0.6, 0.8, 0.9, 0.6],
          [20.0 * q, 6.8 * v, 0, 0.7, 0.6],
          [19.3 * q, 6.6 * v, 0, 0.7, 0.7],
          [19.3 * q, 1 * v, 0, 0.5, 0.5],
        ],
        30,
      );
      coined(O, O.lo ? P : refine(P, { round: 0, step: 0.6, kmax: 3 }), 2.8 * v, 5.2 * v, {
        ...o,
        dep: 0.22,
        pitch: O.lo ? 2 : 1.4,
        dark: 0.2,
        calm: true,
      });
      O.kids(c);
      return;
    }
    const P = refine(read(L[0].a[0], 50), { round: 0.2, step: 1.5, kmax: 3, fk: 1 });
    if (O.lo || yb <= ya) spin(O, P, o);
    else coined(O, P, ya, yb, { ...o, dep: 0.22, pitch: 1.2, dark: 0.12 });
    const k = L[crown];
    if (k && !O.lo) {
      O.take(k);
      const R = rmaxOf(k.a[0]);
      flutes(O, refine(read(k.a[0], 60), { round: 0, step: 0.8, kmax: 3 }), {
        count: 22,
        dep: 0.35,
        crest: 0.25,
        dark: 0.15,
        mask: (p) => sstep(R * 0.5, R * 0.8, p.r),
      });
    }
    O.kids(c);
  };
  B['t.caseMiddle'] = (O, c, r = 24, col, h = 8) => cased(O, c, r, h * 0.35, h * 0.65, -1);
  B['h.taggedWatch'] = (O, c, v, r = 21) => cased(O, c, r, 4.6, c.a[2] === false ? 0 : 6.8, v % 2 ? 3 : 2);
  B['t.calibre'] = (O, c) => {
    const L = (c.kids || []).filter((k) => k.fn === 'lathe');
    if (!O.hero || L.length < 3) return false;
    const n = pk(128, 80);
    O.take(L[0]);
    O.with({ gain: 0.72 }, () =>
      spin(
        O,
        read(
          [
            [19.2, 0, 0, 0.5],
            [19.2, 1.1, 1],
            [18.9, 1.4, 0.5],
            [0, 1.4],
          ],
          30,
        ),
        flat(n),
      ),
    );
    O.take(L[1]);
    spin(
      O,
      crisp(
        read(
          [
            [19.2, 1.4, 0, 0.6],
            [19.2, 3.1, 1],
            [18.9, 3.4, 0.8],
            [18.5, 3.4, 0.8],
            [18.2, 3.1, 1],
            [18.2, 1.4, 0, 0.5, 0.5],
          ],
          30,
        ),
        0.9,
      ),
      flat(n),
    );
    O.take(L[2]);
    if (!O.lo) gear(O, 8.2, 60, 0.6, 7, 1.4, 2.1, { bv: 0.1 });
    spin(
      O,
      crisp(
        read(
          [
            [7.7, O.lo ? 1.4 : 2.0, 0, 0.6, 0.6],
            [7.7, 3.1, 1],
            [7.4, 3.4, 0.8],
            [0, 3.4],
          ],
          30,
        ),
        0.8,
      ),
      flat(O.lo ? 28 : 64),
    );
    O.kids(c);
  };
  B['t.balance'] = (O, c, r = 7.4) => {
    const L = lathes(c),
      S = all(c, 'prism');
    if (!O.hero || L.length < 2 || !S.length) return false;
    const p = L[0].a[0],
      ri = p[0][0],
      y0 = p[0][1],
      y1 = Math.max(...p.map((q) => q[1])),
      ch = 0.3;
    O.take(L[0]);
    spin(
      O,
      crisp(
        read(
          [
            [ri, y0, 0, 0.6],
            [r, y0, 0, 0.6, 0.6],
            [r, y1 - ch, 1],
            [r - ch, y1, 0.8],
            [ri + ch, y1, 0.8],
            [ri, y1 - ch, 1],
            [ri, y0, 0, 0.6, 0.6],
          ],
          30,
        ),
        1,
      ),
      flat(pk(96, 72)),
    );
    for (let i = 0; i < (O.lo ? 0 : 12); i++)
      O.at(mm(mm(RY(i * 30 + 15), T(r - 0.15, (y0 + y1) / 2, 0)), RZ(-90)), () => {
        spin(
          O,
          read([
            [0.25, 0, 0, 0.6, 0.6],
            [0.25, 0.3, 0, 0.7, 0.7],
          ]),
          { n: 6 },
        );
        head(O, 0.45, 0.3, 0.5, { n: 8, under: true, uv: 'flat' });
      });
    for (const k of S) {
      O.take(k);
      spoke(O, 0.3, ri + 0.2, 0.5, 0.38, k.a[1], k.a[2], 1.8);
    }
    O.use(L[1]);
    O.M = c.M;
    const path = range(141, (i) => {
      const t = i / 140,
        a = t * 5 * TAU,
        q = r * (0.18 + 0.5 * t);
      return [q * Math.cos(a), q * Math.sin(a)];
    });
    O.with({ c: [0.26, 0.3, 0.42], x: 0.3 }, () =>
      ribbon(O, path, 0.3, 2.2, 2.55, { step: 0.8, max: O.lo ? 120 : 260 }),
    );
    O.take(L[1]);
    if (B.lathe(O, L[1], ...L[1].a) === false) O.copyc(L[1].m0, L[1].m1);
  };
  B['k.emit'] = watch;
  return { B };
}
