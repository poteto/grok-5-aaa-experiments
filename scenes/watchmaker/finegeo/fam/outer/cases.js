import { clamp, mix, hash, range, ID, isMetal, up, all, T, mm, inv, xp, DARK } from './lib.js';
import { soften, bore, plate } from './cut.js';
import { lathe } from './machined.js';
import { pageRows } from './soft.js';
import {
  onFace,
  sides,
  frameOn,
  block,
  roundTop,
  roundBot,
  seamAt,
  beadAt,
  plinth,
  flush,
  lidded,
  curl,
  leaf,
  quadLeaf,
} from './joinery.js';

const bbox = (P) => {
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const [x, z] of P) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [x0, z0, x1, z1];
};

function holesFor(O, B, y, inset) {
  if (!O.holes.length) return [];
  const n = O.lo ? 10 : 16;
  return O.holesOn(
    y,
    (x, z, r) => x - r > B[0] + inset && x + r < B[2] - inset && z - r > B[1] + inset && z + r < B[3] - inset,
  ).map((h) => ({ ...h, n }));
}
function drill(O, F, y, dep, wood) {
  for (const h of F.holes) {
    bore(O, h.x, y, h.z, h.r, dep, { n: h.n, step: h.r > 1.2 && !wood, sink: Math.min(h.r * 0.25, wood ? 0.8 : 0.5) });
    h.ref.done = true;
  }
}

function board(O, B, y0, y1, o = {}) {
  const thin = Math.min(B[2] - B[0], B[3] - B[1]),
    b = Math.min(o.b ?? thin * 0.45, thin * 0.48);
  const P = [[0, y0, 0.2, o.aoB ?? 0.75], ...(o.mid || []), ...roundTop(O, y1, b)];
  block(O, B, P, { r: Math.min(1, thin * 0.4), acc: o.acc });
  return sides(B, y0, y1).filter((s) => s.hw > thin);
}
const outward = (s, B) => {
  const cx = (B[0] + B[2]) / 2,
    cz = (B[1] + B[3]) / 2;
  return s.k === '+z' ? cz > 0 : s.k === '-z' ? cz < 0 : s.k === '+x' ? cx > 0 : cx < 0;
};

function card(O, B, y0, y1, lift, o = {}) {
  const [x0, z0, x1, z1] = B,
    W = x1 - x0,
    D = z1 - z0,
    cut = o.cut || 0;
  const n = O.lo ? 6 : clamp(Math.round(Math.max(W, D) / 10), 8, 14),
    m = Math.max(3, Math.round((n * D) / W));
  leaf(
    O,
    n,
    m,
    (u, v) => {
      const x = mix(x0, x1, u),
        e = x - x0,
        k = e < cut ? 1 - (cut - e) / (D / 2) : 1;
      return [x, y1 + lift(u, v), (z0 + z1) / 2 + (v - 0.5) * D * k];
    },
    { th: Math.max(0.3, y1 - y0), back: !O.lo, su: W, sv: D, ...o },
  );
}

export function casework(O, c, poly, y0, y1, ch, o, B, rect) {
  const id = c.st.id,
    th = y1 - y0,
    who = up(c),
    W = B[2] - B[0],
    D = B[3] - B[1],
    size = Math.max(W, D),
    thin = Math.min(W, D),
    seed = c.st.seed;
  const cx = (B[0] + B[2]) / 2,
    cz = (B[1] + B[3]) / 2,
    owner = who === 'h.slab' ? up(c.up) : who;
  const done = (d) => {
    O.dev(d);
    O.loss(d * 0.3);
    return true;
  };
  if ((id === ID.paper || (id === ID.stone && who === 's.underlay')) && th < 1.6 && size > 20) {
    if (who === 's.workMat' || who === 's.underlay') {
      card(O, B, y0, y1, curl(seed, clamp(size * 0.035, 3, 6), { reach: 0.3, edge: 0.25 }));
      return done(3);
    }
    if (who === 's.gearSet' || who === 's.gearNest') {
      card(
        O,
        B,
        y0,
        y1,
        curl(seed, clamp(size * 0.06, 2, 3.5), {
          corner: [1, 1],
          corner2: [1, 0],
          reach: 0.32,
          second: 0.5,
          edge: 0.1,
        }),
      );
      return done(2);
    }
  }
  if (who === 'f.packet' && id === ID.paper) {
    const lift = curl(seed, 1.6, { reach: 0.35, edge: 0.2, second: 0.6 });
    card(O, B, y0, y1, lift, { th, back: false, edgeK: 1.15 });
    return done(1.2);
  }
  if (who === 'f.cardFile') {
    if (id === ID.weave) {
      if (th < 4) return false;
      const S = board(O, B, y0, y1, { aoB: 0.7, mid: [...beadAt(O, y0 + 3, 3, 0.7)] });
      for (const s of S)
        if (outward(s, B))
          O.at(s.M, () => {
            if (s.k === '+z') {
              frameOn(O, 23, 9.5, 1.8, 1.2);
              for (const q of [-1, 1]) O.at(T(q * 36, 0, 0), () => frameOn(O, 8, s.hh - 4.5, 1.8, 1.2));
            } else frameOn(O, s.hw - 4, s.hh - 4.5, 2.2, 1.4, { field: 0.9, gap: 1.4 });
          });
      return done(1.5);
    }
    if (id === ID.paper && th > 20) {
      const last = c.up.kids.some((q) => q.fn === 'K.face' && q.a[0][2] < 5 && Math.abs(q.a[2][1] - (y1 - 2)) < 1e-3);
      const k = O.lo ? 2 : 3,
        t = (D + 0.4) / k;
      for (let i = 0; i < k; i++) {
        const z1 = B[3] - i * t,
          front = i === 0 && last;
        const dx = front ? 0 : (hash(seed, i) - 0.5) * 2,
          dy = front ? 0.05 : 0.05 + i * (0.5 / k) + hash(seed, i + 9) * 0.2,
          tone = [1.06, 0.98, 1.1][(i + Math.floor(hash(seed, 4) * 3)) % 3];
        O.with({ c: O.s.c.map((v) => v * tone) }, () =>
          block(
            O,
            [B[0] + dx, z1 - t, B[2] + dx, z1],
            [
              [0, y0, 0.1, 0.5],
              [0, y1 + dy - 0.15, 0.5],
              [0.15, y1 + dy, 0.6],
            ],
            { r: 0.6, k: 2, crease: 70 },
          ),
        );
      }
      return done(1.5);
    }
    if (id === ID.paper) {
      O.at(onFace([cx, y0, cz], [0, 0, 1], [1, 0, 0]), () =>
        plate(
          O,
          soften(
            [
              [-W / 2, 0],
              [W / 2, 0],
              [W / 2 - 2, -th],
              [-W / 2 + 2, -th],
            ],
            { rad: 1.5, k: 2 },
          ),
          -D / 2,
          D / 2,
          { ch: 0.2, k: 1, bottom: true },
        ),
      );
      return done(1);
    }
  }
  if (who === 'f.strapTray' && th > 4) {
    for (const s of board(O, B, y0, y1, { aoB: 0.7 }))
      if (outward(s, B)) O.at(s.M, () => frameOn(O, s.hw - 3, s.hh - 2, 0.8, 0.5));
    return done(0.8);
  }
  if (who === 's.cardBox' && rect) {
    if (y0 > 1) {
      block(
        O,
        B,
        [
          [1.2, y0, 0, 0.6, 0.8],
          [-0.8, y0 + 0.5, 0.8],
          [-0.8, y0 + 2.2, 0.8],
          [0, y0 + 3, 0.3, 0.88, 0.95],
          ...roundTop(O, y1, 1.6),
        ],
        { r: 2.5 },
      );
      O.at(T(cx, y1, cz), () => frameOn(O, W / 2 - 2.6, D / 2 - 2.6, 1.6, 0.6, { r: 2 }));
    } else
      block(
        O,
        B,
        [
          [0.5, y0, 0.2, 0.7],
          [0.05, y0 + 0.8, 0.6, 0.85],
          [0.05, y1 - 5, 0.3],
          [0.5, y1 - 2, 0, 0.65, 0.8],
          [0.5, y1, 0, 0.6, 0.8],
        ],
        { r: 1.5, top: false },
      );
    return done(1.2);
  }
  if (who === 's.tin' && rect) {
    if (id === ID.cast && th > 20) {
      block(
        O,
        B,
        [
          [0.5, y0, 0.3, 0.7],
          [-0.8, y0 + 0.8, 0.9],
          [-0.8, y0 + 2.4, 0.9],
          [0.05, y0 + 3.4, 0.3, 0.8],
          [0.05, y1 - 13, 0.3],
          [0.7, y1 - 10, 0, 0.55, 0.7],
          [0.7, y1, 0, 0.5],
        ],
        { r: 6, top: false },
      );
      for (const s of sides(B, y0, y1))
        if (s.k[0] === '-') O.at(mm(s.M, T(0, 0, 3)), () => frameOn(O, s.hw - 9, s.hh - 11, 2.2, 1.2, { r: 5 }));
      return done(1.2);
    }
    if (isMetal(id) && th > 6) {
      block(
        O,
        B,
        [
          [1.5, y0, 0.3, 0.8],
          [-0.7, y0 + 0.6, 0.9],
          [-0.7, y0 + 2.2, 0.9],
          [0, y0 + 3, 0.3, 0.9, 0.85],
          [0, y0 + 3.6, 0.3, 0.95, 0.9],
          [0, y0 + 4.4, 0.3],
          [0, y1 - 1.8, 0.6],
          [1.8, y1, 1],
        ],
        { r: 7, crease: 30 },
      );
      O.at(T(cx, y1, cz), () => frameOn(O, W / 2 - 3.5, D / 2 - 3.5, 1.6, 0.7, { r: 5 }));
      return done(1);
    }
  }
  if (who === 's.papers' && rect) {
    if (id === ID.paper) {
      plate(O, poly, y0, y1, { ch: 0, wall: pageRows(th, seed, O.lo, { amp: 0.7 }) });
      return done(0.7);
    }
    block(O, B, [[0, y0, 0.2, 0.7], ...roundTop(O, y1, 1.2)], { r: 1 });
    return done(1);
  }
  if (who === 's.sundry' && rect) {
    if (id === ID.paper && th > 8 && Math.abs(W - 26) < 0.1) {
      block(
        O,
        [B[0], B[1] - 0.2, B[2], B[3] + 0.2],
        [[0.3, y0, 0.2, 0.75], [-0.3, y0 + 0.6, 0.5], [0, y0 + 1.5, 0.2], ...roundTop(O, y1, 1.2)],
        { r: 0.8 },
      );
      for (const x of [B[0] + 0.6, B[2] - 0.6])
        block(O, [x - 0.6, B[1] - 0.6, x + 0.6, B[3] + 0.6], [[0, y0, 0.3, 0.8], ...roundTop(O, y1 + 0.3, 0.5)], {
          r: 0.5,
        });
      return done(0.8);
    }
    if (id === ID.paper && th > 8) {
      if (th < 14) block(O, B, lidded(O, y0, y1, 0.62, { d: 0.9, b: 1.2, g: 0.8 }), { r: 1.5 });
      else
        block(
          O,
          B,
          [[0, y0, 0.2, 0.7], ...seamAt(y0 + 2.4, 0.5, 1.2), ...seamAt(y1 - 3.2, 0.5, 1.2), ...roundTop(O, y1, 1)],
          { r: 1 },
        );
      return done(1);
    }
    if ((id === ID.stone || id === ID.rubber) && th > 6 && y0 < 1) {
      block(
        O,
        B,
        [...roundBot(O, y0, 1.5), ...seamAt(y0 + th * 0.45, 0.6, 2), ...roundTop(O, y1, Math.min(3, th * 0.25))],
        { r: 3 },
      );
      return done(1.5);
    }
    if (id === ID.stone && th > 6) {
      block(O, B, [[0, y0, 0.2], ...roundTop(O, y1, 0.6)], { r: 0.5 });
      return done(0.6);
    }
    if (id === ID.wood && th > 6) {
      block(O, B, [...roundBot(O, y0, 1.5), ...seamAt(y0 + th * 0.45, 1, 2.4), ...roundTop(O, y1, 2)], { r: 6 });
      O.at(T(cx, y1, cz), () => frameOn(O, W / 2 - 5, D / 2 - 5, 3, 0.8, { r: 6 }));
      return done(1);
    }
  }
  if (who === 'x.oilstone' && rect) {
    const m = y1 - 4.2;
    block(
      O,
      B,
      [
        [0, y0, 0, 0.7],
        [0, y1 - 8, 0.1, 0.8, 0.82],
        [0, m - 0.7, 0.2, 1, 0.84],
        [0.7, m, 0, 0.7, 0.75],
        [0, m + 0.7, 0.4],
        ...roundTop(O, y1, 2),
      ],
      { r: 2, top: false },
    );
    const x0 = B[0] + 2,
      x1 = B[2] - 2,
      z0 = B[1] + 2,
      z1 = B[3] - 2;
    leaf(
      O,
      O.lo ? 8 : 16,
      O.lo ? 4 : 8,
      (u, v) => {
        const q = Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
        return [mix(x0, x1, u), y1 - 0.9 * q * q, mix(z0, z1, v), 1, 1 - 0.08 * q];
      },
      { th: 0 },
    );
    return done(1);
  }
  if (who === 's.offcuts' && id === ID.wood) {
    plate(O, soften(poly, { rad: 1, k: 2 }), y0, y1, {
      ch: 2.5,
      k: 1,
      wall: [
        [0, 0],
        [0.4, 0, 1, 0.3],
        [0.45, 1.2, 0.6, 0, 0.75],
        [0.55, 1.2, 0.6, 0, 0.75],
        [0.6, 0, 1, 0.4],
        [1, 0, 1, 0.3],
      ],
    });
    return done(1.5);
  }
  if (owner === 'h.demagnetiser' && id === ID.cast) {
    if (th > 20) {
      block(
        O,
        B,
        [
          [0, y0 + 6, 0, 0.7],
          [0, y0 + 8.6, 0.3, 0.85],
          ...seamAt(y0 + 10.4, 1, 2.4),
          [0, y1 - 5.5, 0.5],
          [0.6, y1 - 4.4, 0.9],
          [4.4, y1 - 0.6, 0.9],
          [5.5, y1, 0.5],
        ],
        { r: 12, crease: 30 },
      );
      for (const s of sides(B, y0, y1))
        if (s.k[1] === 'z') O.at(mm(s.M, T(0, 0, -0.5)), () => frameOn(O, 25, 11, 2, 1.3, { r: 3 }));
      return done(1.8);
    }
    block(O, B, [...roundBot(O, y0, 1.5), ...roundTop(O, y1, 2)], { r: 10, bottom: true });
    return done(1);
  }
  if (owner === 'h.press' && id === ID.cast) {
    if (y0 < 1) {
      block(O, B, [[0, y0, 0.2, 0.75], ...roundTop(O, y1, 2)], { r: 10 });
      return done(1.6);
    }
    block(O, B, [...roundBot(O, y0, 3), ...roundTop(O, y1, 3)], { r: 5, bottom: true });
    for (const s of sides(B, y0, y1))
      if (s.k[1] === 'x') O.at(s.M, () => frameOn(O, s.hw - 6, s.hh - 4.5, 2, 1.4, { r: 4 }));
    return done(1.5);
  }
  if (owner === 'x.latheMachine' && id === ID.cast) {
    block(O, B, [...roundBot(O, y0, 3), ...seamAt(y0 + th * 0.3, 1.2, 3), ...roundTop(O, y1, 3.5)], {
      r: 6,
      bottom: true,
    });
    for (const s of sides(B, y0, y1))
      if (s.hw > 25 && s.hh > 10) O.at(mm(s.M, T(0, 0, -2)), () => frameOn(O, s.hw - 10, s.hh - 8, 2.4, 1.6, { r: 4 }));
    return done(1.8);
  }
  if (owner === 'h.indicator' && isMetal(id) && who === 'h.slab') {
    block(O, B, flush(O, y0, y1, { h: 1.2, f: 1.3, b: 1.2 }), { r: 4 });
    return done(1.5);
  }
  if (who === 'h.winder' && isMetal(id) && th > 20) {
    O.at(onFace([B[0], y0, cz], [1, 0, 0], [0, 0, -1]), () => {
      const hw = D / 2,
        r = 4.5,
        q = O.lo ? 3 : 5,
        arc = (s) =>
          range(q + 1, (i) => {
            const a = (((s > 0 ? i : q - i) / q) * Math.PI) / 2;
            return [s * (hw - r + r * Math.cos(a)), -th + r - r * Math.sin(a)];
          });
      const P = [[-hw, 0], [hw, 0], ...arc(1), ...arc(-1)];
      plate(O, P, 0, W, { ch: 1.1, k: 2, flat: true, both: true, bottom: true });
    });
    return done(2);
  }
  if (who === 'x.poisingTool' && isMetal(id) && th >= 10 && thin > 20) {
    block(
      O,
      B,
      [
        [1.4, y0, 0.6],
        [0, y0 + 1.4, 0.8],
        [0, y0 + 3.6, 0.4],
        [0.7, y0 + 4.3, 0.1, 0.85, 0.95],
        [0.7, y0 + 5.7, 0.1, 0.9, 0.97],
        [0, y0 + 6.4, 0.5],
        [0, y1 - 1.5, 0.8],
        [1.5, y1, 0.8],
      ],
      { r: 2.5, bottom: true, crease: 30 },
    );
    return done(1);
  }
  if (who === 'x.poisingTool' && isMetal(id) && th > 12) {
    block(
      O,
      B,
      [
        [0, y0, 0.2, 0.8],
        [0, y1 - 1, 0.7],
        [1, y1, 0.8],
      ],
      { r: 0.8, crease: 30 },
    );
    for (const s of sides(B, y0, y1))
      if (s.k[1] === 'z' && outward(s, B)) O.at(s.M, () => frameOn(O, s.hw - 3, s.hh - 3, 1.5, 0.6, { r: 1.5 }));
    return done(0.8);
  }
  if (who === 'h.stake' && isMetal(id) && th > 5 && th < 10) {
    block(
      O,
      B,
      [
        [-0.6, y0, 0.4, 0.8],
        [-0.6, y0 + 1.8, 0.9],
        [0.8, y0 + 3, 0.4, 0.9],
        [0.8, y1 - 1.5, 0.4, 0.85],
        [0, y1, 0.3, 0.75],
      ],
      { r: 1.5, top: false },
    );
    return done(1);
  }
  if (who === 'h.stake' && isMetal(id) && th < 1) {
    const holes = holesFor(O, B, y1, 0.5);
    if (!holes.length) return false;
    block(
      O,
      B,
      [
        [0, y0, 0.3],
        [0, y1, 0.6],
      ],
      { r: 0.5 },
    );
    for (const h of holes)
      O.at(T(h.x, y1, h.z), () => {
        const r = h.r,
          n = O.lo ? 12 : 20;
        lathe(
          O,
          [
            [r + 0.7, 0, 0.4],
            [r + 0.45, 0.3, 0.9],
            [r, 0.1, 0.6, 0.8],
          ],
          n,
        );
        O.with(DARK, () =>
          lathe(
            O,
            [
              [r + 0.02, 0.1],
              [0, 0.1],
            ],
            n,
          ),
        );
      });
    return done(0.5);
  }
  if (who === 's.loupe' && th > 20) {
    block(
      O,
      B,
      [
        [0, y0, 0.3],
        [0, y1, 0.6],
      ],
      { r: 0.4 },
    );
    for (const s of sides(B, y0, y1))
      if (s.k[1] === 'x')
        O.at(s.M, () =>
          O.with({ c: O.s.c.map((v) => v * 1.1) }, () =>
            frameOn(O, s.hw - 0.6, s.hh - 1, 2.6, 1.1, { r: 2, field: 0.8, gap: 2 }),
          ),
        );
    return done(1);
  }
  if (owner === 'h.stake' && isMetal(id) && th >= 10) {
    block(
      O,
      B,
      [[1, y0, 0.5], [0, y0 + 1, 0.8], ...seamAt(y0 + th * 0.5, 1, 2.6), [0, y1 - 1.2, 0.8], [1.2, y1, 0.8]],
      { r: 3, bottom: true, crease: 30 },
    );
    return done(1);
  }
  if (who === 's.oilBottle' && rect && th > 20) {
    block(
      O,
      B,
      [
        [1, y0, 0.3, 0.8],
        [-0.5, y0 + 1, 0.6],
        [-0.5, y0 + 3, 0.6],
        [0, y0 + 4, 0.2],
        [0, y1 - 6, 0.2],
        [-0.5, y1 - 5, 0.6],
        ...roundTop(O, y1, 3.5, -0.5, 0.5),
      ],
      { r: 4.5, k: 5, crease: 60 },
    );
    return done(1);
  }
  if (who === 's.brush' && id === ID.wood) {
    block(O, B, [...roundBot(O, y0, 3), ...roundTop(O, y1, 3)], { r: 5, k: 5, bottom: true });
    for (const s of sides(B, y0, y1))
      if (s.k === '-z') O.at(s.M, () => frameOn(O, s.hw - 5, s.hh - 5, 2.2, 1.2, { r: 5 }));
    return done(1.2);
  }
  if (who === 'x.watchStand' && id === ID.wood && o.bottom) {
    block(
      O,
      B,
      [
        [1.5, y0, 0.4, 0.8],
        [0, y0 + 1.2, 0.7],
        [-0.8, y0 + 2.4, 0.8],
        [0, y0 + 3.8, 0.1, 0.85, 0.94],
        [0, y1 - 6, 0.2],
        [-1, y1 - 5, 0.5],
        [-1.8, y1 - 3.5, 0.8],
        ...roundTop(O, y1, 2.2, -1.8),
      ],
      { r: 2, bottom: true },
    );
    return done(1.8);
  }
  if (who === 'x.toolRest' && id === ID.wood && poly.length > 20) {
    const P = poly,
      x0 = P[0][0],
      x1 = P[P.length - 1][0],
      s = Math.sign(x1 - x0);
    const g = (x, d) => [
      [x, 1.2],
      [x + d * 1.1, 2.2],
      [x + d * 1.1, 3],
      [x, 4],
    ];
    const Q = [P[0], ...g(x0, s), ...P.slice(1, -1), ...g(x1, -s).reverse(), P[P.length - 1]];
    plate(O, soften(Q, { crease: 50, rad: 0.6, k: 2, step: O.lo ? 6 : 2 }), y0, y1, {
      ch: 1.4,
      k: 3,
      both: true,
      bottom: true,
    });
    return done(1.2);
  }
  if (
    id === ID.wood &&
    rect &&
    th >= 8 &&
    thin > 14 &&
    !o.bottom &&
    /^(h\.|x\.|f\.strop)/.test(owner) &&
    who !== 'x.stakingSet'
  ) {
    const d = clamp(th * 0.13, 1.1, 2.6),
      b = clamp(Math.max(ch, th * 0.13), 1.2, 3.2);
    const holes = holesFor(O, B, y1, b + 0.3);
    const labelled = who === 'h.slab';
    let prof = labelled
      ? flush(O, y0, y1, owner === 'h.punchBlock' ? { f: 4.6, h: 1.2 } : { f: 1.1, h: 1.1, b: 1 })
      : plinth(O, y0, y1, { d, b });
    if (owner === 'h.viceRack' && y0 > 1)
      prof = [[0, y0, 0, 0.75], ...seamAt(y0 + th * 0.4, 0.9, 2.2), ...roundTop(O, y1, b)];
    const F = block(O, B, prof, {
      r: who === 'h.slab' ? clamp(c.up.a[3] ?? 4, 2, 10) : who === 'x.latheMachine' || who === 'x.watchStand' ? 8 : 2.5,
      holes,
      swap: o.swap,
    });
    drill(O, F, y1, Math.min(th * 0.85, 6), true);
    if (who === 'x.latheMachine' || who === 'x.watchStand')
      O.at(T(cx, y1, cz), () => frameOn(O, W / 2 - 7, D / 2 - 7, 4, 1.3, { r: 6 }));
    if (size > 150 && th >= 14)
      for (const s of sides(B, y0, y1))
        if (s.hw > 30) {
          const k = Math.max(1, Math.round((s.hw * 2) / 110)),
            pw = (s.hw * 2 - 16) / k;
          for (let i = 0; i < k; i++)
            O.at(mm(s.M, T(-s.hw + 8 + pw * (i + 0.5), -d, 0.3)), () =>
              frameOn(O, pw / 2 - 5, Math.max(3, s.hh - 5), 1.2, 1),
            );
        }
    return done(d);
  }
  if (id === ID.wood && rect && th >= 12 && thin <= 14 && size > 30) {
    for (const s of board(O, B, y0, y1, { b: 2, mid: seamAt(y1 - 7, 0.8, 2) }))
      if (who !== 'x.shelfBottles' || s.k !== '-z')
        O.at(mm(s.M, T(0, 0, 3)), () => frameOn(O, s.hw - 6, s.hh - 8, 2.2, 1.3, { field: 0.8 }));
    return done(1.5);
  }
  if (who === 'x.toolRack' && poly.length === 9) {
    const g = (z, y, d) => [
      [z - d * 0.6, y - 1.6],
      [z, y - 0.8],
      [z, y + 0.8],
      [z - d * 0.6, y + 1.6],
    ];
    const P = [
      [-30, 0],
      [-30, 70],
      [-27, 73],
      [0, 73],
      [2, 70],
      [2, 66],
      ...g(2, 63, 1.5).reverse(),
      [2, 48],
      [28, 48],
      [31, 45],
      [31, 41],
      ...g(31, 38, 1.8).reverse(),
      ...g(31, 12, 1.8).reverse(),
      [31, 0],
    ];
    plate(O, soften(P, { rad: 0.8, k: 2 }), y0, y1, { ch: 2.2, k: 3, both: true, bottom: true });
    for (const [y, f] of [
      [y1, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]],
      [y0, [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0]],
    ])
      O.at(mm(T(0, y, 22), f), () => frameOn(O, 24, 15, 3, 1.8, { field: 1.2 }));
    return done(2);
  }
  return false;
}

export function tag(O, c, i, w, d) {
  const P = all(c, 'prism')[0],
    F = all(c, 'K.face')[0];
  if (!P || !F || !O.trisOf(P).length || !O.trisOf(F).length) return false;
  const B = bbox(P.a[0]),
    W = B[2] - B[0],
    D = B[3] - B[1],
    cut = P.a[0][0][0] - B[0];
  const amp = clamp(W * 0.05, 1.2, 2.2),
    side = hash(c.st1.seed || i, 2) < 0.5 ? 1 : -1;
  const lift = (x, z) => {
    const u = clamp((x - B[0]) / W),
      v = (z / D) * side;
    const t = Math.max(0, (u - 0.3) / 0.7);
    return amp * t * t * (0.75 + 0.5 * v);
  };
  O.use(P);
  card(O, B, 0, P.a[2], (u, v) => lift(mix(B[0], B[2], u), mix(B[1], B[3], v)), { cut });
  const off = xp(mm(inv(P.M), F.M), 0, 0, 0),
    Q = F.a.slice(0, 4),
    o = F.a[4];
  O.use(F);
  quadLeaf(
    O,
    O.lo ? 6 : 10,
    O.lo ? 3 : 5,
    Q,
    o.uv,
    (u, v) => {
      const x = mix(Q[0][0], Q[1][0], u) + off[0],
        z = mix(Q[0][2], Q[3][2], v) + off[2];
      return lift(x, z) + 0.12;
    },
    { n: o.n, th: 0 },
  );
  for (const k of c.kids) if (k !== P && k !== F) O.sub(k);
  O.dev(amp * 0.6);
  O.loss(0.5);
}

export function pillow(O, c, w, d, t, bulge) {
  const G = all(c, 'K.grid');
  if (G.length < 5) return false;
  const f = G[0].a[2],
    o = G[0].a[3] || {},
    env = c.up,
    stack = env && env.up && env.up.fn === 'f.envStack' ? env.up : null;
  const top = !stack || stack.kids[stack.kids.length - 1] === env,
    tied = env && env.fn === 'f.packet';
  const seed = G[1].st.seed,
    amp = tied ? 1.5 : top ? clamp(w * 0.07, 4, 7) : 2.2;
  const lift = curl(seed, amp, { corner: [0, 1], corner2: [1, 0], reach: 0.4, second: top ? 0.55 : 0.7, edge: 0.12 });
  const at = (u, v) => {
    const p = f(u, v),
      l = lift(u, v);
    return [p[0], p[1] + l, p[2], l];
  };
  const nu = O.lo ? 8 : 18,
    nv = O.lo ? 6 : 12;
  O.use(G[0]);
  leaf(O, nu, nv, (u, v) => at(u, v).slice(0, 3), { uvr: o.uvr, flip: true, th: 0, su: w, sv: d });
  O.use(G[1]);
  const loop = [];
  const g = (n) =>
    range(n, (i) => {
      const s = i / n;
      return mix(s, 0.5 - 0.5 * Math.cos(Math.PI * s), 0.6);
    });
  for (const s of g(nu)) loop.push([s, 0, 0, -1]);
  for (const s of g(nv)) loop.push([1, s, 1, 0]);
  for (const s of g(nu)) loop.push([1 - s, 1, 0, 1]);
  for (const s of g(nv)) loop.push([0, 1 - s, -1, 0]);
  let prev = null,
    first = null,
    acc = 0;
  const R = O.lo
    ? [
        [0, 0.4, 0.7, 0.9],
        [0.5, -0.3, 1, 1.03],
        [1, 0, 1, 1.05],
      ]
    : [
        [0, 0.5, 0.65, 0.88],
        [0.3, -0.35, 0.95, 1.02],
        [0.5, 0.4, 0.7, 0.86],
        [0.75, -0.3, 1, 1.04],
        [1, 0, 1, 1.06],
      ];
  for (const [u, v, nx, nz] of loop) {
    const p = at(u, v),
      base = Math.max(0, p[3] - 0.3) * 0.85;
    const cur = R.map(([s, ins, ao, k]) =>
      O.v(p[0] - nx * ins, mix(base, p[1], s), p[2] - nz * ins, nx, 0.25, nz, acc, s * 3, 0, ao, k),
    );
    acc += 4;
    O.strip(prev, cur);
    prev = cur;
    first ||= cur;
  }
  O.strip(prev, first);
  if (!O.lo)
    leaf(
      O,
      6,
      4,
      (u, v) => {
        const p = at(u, v);
        return [p[0], Math.max(0, p[3] - 0.3) * 0.85, p[2]];
      },
      { flip: false, th: 0 },
    );
  O.dev(amp * 0.6);
  O.loss(0.6);
}
