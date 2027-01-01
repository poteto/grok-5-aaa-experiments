import * as k from './kit.js';
import { hash } from '../../core/mesh.js';
const { clamp, mix, sstep, T, RX, RY, RZ, mm, chain, turn, sheet, box, as, tint, kids, find, near, printOf } = k;

export function volume(O, t, h, d, o) {
  const F = O.fine,
    seed = o.seed || 1;
  const bt = o.bt || clamp(t * 0.1, 1.4, 3.5),
    sq = o.soft ? 0.6 : clamp(h * 0.018, 2.5, 4);
  const bulge = o.bulge ?? clamp(t * 0.2, 2, 8);
  const z0 = -bulge * 0.6;
  const prof = (u) => {
    const x = u * 2 - 1;
    return o.round === false
      ? Math.sin(Math.PI * u) * 0.9 + 0.1 * (1 - x * x)
      : Math.sqrt(Math.max(0, 1 - x * x * 0.8));
  };
  const p0 = prof(0);
  const zAt = (u) => z0 + (bulge * (prof(u) - p0)) / (1 - p0);
  const bands = o.bands || [],
    bh = o.bandH || clamp(t * 0.07, 1.2, 3),
    bw = o.bandW || clamp(h * 0.02, 2.6, 5);
  const rows = [
    [0, -0.6, 0.9],
    [F ? 1.5 : 2, o.soft ? 0 : bh * 0.5, 1],
  ];
  if (!o.soft) rows.push([5, 0, 1]);
  for (const v of bands) {
    const y = v * h;
    if (F)
      rows.push(
        [y - bw * 1.8, 0, 1],
        [y - bw, 0, 0.8],
        [y - bw * 0.6, bh * 0.75, 1],
        [y, bh, 1],
        [y + bw * 0.6, bh * 0.75, 1],
        [y + bw, 0, 0.8],
        [y + bw * 1.8, 0, 1],
      );
    else
      rows.push(
        [y - bw * 2, 0, 1],
        [y - bw * 1.1, 0, 0.85],
        [y - bw * 0.4, bh, 1],
        [y + bw * 0.4, bh, 1],
        [y + bw * 1.1, 0, 0.85],
        [y + bw * 2, 0, 1],
      );
  }
  if (!bands.length) rows.push([h / 2, 0, 1]);
  if (!o.soft) rows.push([h - 5, 0, 1]);
  rows.push([h - (F ? 1.5 : 2), o.soft ? 0 : bh * 0.5, 1], [h, -0.6, 0.85]);
  rows.sort((a, b) => a[0] - b[0]);
  const nu = F ? (t > 24 ? 10 : 6) : 4;
  const lift = (y) => {
    for (let i = 1; i < rows.length; i++)
      if (y <= rows[i][0]) {
        const a = rows[i - 1],
          b = rows[i];
        return mix(a[1], b[1], (y - a[0]) / (b[0] - a[0] || 1));
      }
    return 0;
  };
  const surfZ = (u, y) => zAt(u) + lift(y) * (0.35 + 0.65 * Math.sin(Math.PI * clamp(u)));
  const spine = (u0, u1, y0, y1, off, uvf, n = nu) => {
    const R = [[y0, lift(y0), 1], ...rows.filter((r) => r[0] > y0 + 0.3 && r[0] < y1 - 0.3), [y1, lift(y1), 1]];
    sheet(O, n, R.length - 1, (i, j) => {
      const u = mix(u0, u1, i / n),
        [y, l, ao] = R[j],
        e = 0.35 + 0.65 * Math.sin(Math.PI * u);
      const q = uvf(i / n, (y - y0) / (y1 - y0), u, y);
      return [
        u * t,
        y,
        zAt(u) + l * e + off,
        mix(1, ao, 0.6) * (i === 0 || i === n ? 0.92 : 1),
        o.lift || 1,
        q[0],
        q[1],
        l > bh * 0.5
          ? 0.55
          : (o.wear ?? 0.1) + (o.wear ? 0.8 * clamp((Math.abs(u * 2 - 1) - 0.55) / 0.45) : 0.3 * Math.abs(u * 2 - 1)),
      ];
    });
  };
  O.s = o.cover;
  if (o.print) {
    const m = o.print.m ?? 0.06,
      my = o.print.my ?? 3;
    as(O, o.print.surf, () => spine(m, 1 - m, my, h - my, 0.15, (a, b) => o.print.at(a, b)));
    for (const [a, b] of [
      [0, m + 0.02],
      [1 - m - 0.02, 1],
    ])
      spine(a, b, 0, h, 0, (s, r, u, y) => [y, u * t], 1);
    for (const [a, b] of [
      [0, my + 0.5],
      [h - my - 0.5, h],
    ])
      spine(0, 1, a, b, 0, (s, r, u, y) => [y, u * t], nu);
  } else spine(0, 1, 0, h, 0, (s, r, u, y) => [u * t, y]);
  for (const L of o.labels || [])
    as(O, L.surf, () => {
      const n = F ? 8 : 4,
        m = F ? 3 : 1;
      sheet(O, n, m, (i, j) => {
        const a = i / n,
          b = j / m,
          u = mix(L.u0, L.u1, a),
          y = mix(L.y0, L.y1, b),
          q = L.at ? L.at(a, b) : [u * t, y];
        const vi = O.b.n;
        if (L.W) (L.fix ||= []).push([vi, (a * 2 - 1) * L.W[2], (b * 2 - 1) * L.W[3]]);
        return [u * t, y, surfZ(u, y) + (L.off || 0.5), 1, 1, q[0], q[1]];
      });
      if (L.fix) {
        for (const [vi, x, y] of L.fix) {
          O.b.W[vi * 4] = x;
          O.b.W[vi * 4 + 1] = y;
        }
        L.fix = null;
      }
    });
  O.s = o.cover;
  const zb = z0 + 0.5;
  for (const s of [0, 1]) {
    const xo = s ? t : 0,
      sg = s ? 1 : -1,
      xi = xo - sg * bt;
    if (o.sides === false && !F) {
      const q = [
        [xo, 0, zb],
        [xo, h, zb],
        [xo, h, -d],
        [xo, 0, -d],
      ].map(([x, y, z]) => O.v(x, y, z, sg, 0, 0, y, z, 0.2, 0.9));
      O.quad(...q);
    } else if (F && !o.soft && t > 16) {
      const g = clamp(d * 0.06, 6, 12);
      const sec = [
        [0, zb],
        [0, zb - g * 0.6],
        [0.9, zb - g * 0.8, 0.7],
        [0.9, zb - g, 0.7],
        [0, zb - g * 1.25],
        [0, -d + 1.2],
        [0.8, -d],
      ];
      sheet(
        O,
        sec.length - 1,
        1,
        (i, j) => [xo - sg * sec[i][0], j * h, sec[i][1], sec[i][2] || 1, 1, j * h, sec[i][1], i >= 5 ? 0.8 : 0.1],
        { flip: s === 0 },
      );
    } else {
      const q = [
        [xo, 0, zb],
        [xo, h, zb],
        [xo, h, -d],
        [xo, 0, -d],
      ].map(([x, y, z]) => O.v(x, y, z, sg, 0, 0, y, z, 0.2, 1));
      O.quad(...q);
    }
    const edge = (ya, yb, za, zb2, n) => {
      const q = [
        [xo, ya, za],
        [xi, ya, za],
        [xi, yb, zb2],
        [xo, yb, zb2],
      ].map(([x, y, z]) => O.v(x, y, z, n[0], n[1], n[2], y + z, x, 0.7, 1));
      O.quad(...q);
    };
    edge(h, h, zb, -d, [0, 1, 0]);
    if (o.bottom !== false) edge(0, 0, zb, -d, [0, -1, 0]);
    edge(0, h, -d, -d, [0, 0, -1]);
    if (!o.soft) {
      const q = [
        [xi, h, zb],
        [xi, h, -d],
        [xi, h - sq, -d],
        [xi, h - sq, zb],
      ].map(([x, y, z]) => O.v(x, y, z, -sg, 0, 0, z, y, 0, 0.7));
      O.quad(...q);
      if (o.bottom !== false) {
        const q2 = [
          [xi, 0, zb],
          [xi, 0, -d],
          [xi, sq, -d],
          [xi, sq, zb],
        ].map(([x, y, z]) => O.v(x, y, z, -sg, 0, 0, z, y, 0, 0.7));
        O.quad(...q2);
      }
      const q3 = [
        [xi, 0, -d],
        [xi, h, -d],
        [xi, h, -d + sq + bulge],
        [xi, 0, -d + sq + bulge],
      ].map(([x, y, z]) => O.v(x, y, z, -sg, 0, 0, z, y, 0, 0.7));
      O.quad(...q3);
    }
  }
  O.s = o.pages;
  const pt = t - 2 * bt,
    ng = F ? clamp(Math.round(pt / 2.6), 3, 14) : clamp(Math.round(pt / 8), 2, 4);
  const cols = [];
  for (let g = 0; g < ng; g++) {
    const a = g / ng,
      b = (g + 1) / ng,
      j = hash(seed, g) * (o.soft ? 0.7 : 0.6),
      tone = 0.95 + 0.09 * hash(seed, g, 3);
    if (F)
      cols.push([a, j + 0.35, 0.88, tone * 0.95], [mix(a, b, 0.2), j, 1, tone], [mix(a, b, 0.85), j + 0.05, 1, tone]);
    else cols.push([a, j + 0.3, 0.92, tone], [mix(a, b, 0.5), j, 1, tone]);
  }
  cols.push([1, 0.6, 0.8, 1]);
  const X = (f) => bt + f * pt,
    fore = (f) => -d + sq + bulge * 0.35 * Math.sin(Math.PI * f);
  const ya = sq,
    yb = h - sq;
  const nc = cols.length - 1;
  sheet(
    O,
    nc,
    1,
    (i, j) => {
      const [f, r, ao, tn] = cols[i];
      return [X(f), j ? yb : ya, fore(f) + r, ao * (i === 0 || i === nc ? 0.8 : 1), tn, j * h, f * pt];
    },
    { flip: true },
  );
  for (const [y, s] of o.bottom === false
    ? [[yb, 1]]
    : [
        [yb, 1],
        [ya, -1],
      ]) {
    sheet(
      O,
      nc,
      1,
      (i, j) => {
        const [f, r, ao, tn] = cols[i],
          u = X(f) / t;
        const z = j ? zAt(u) - 1 : fore(f) + r;
        return [X(f), y - s * r * 0.6, z, ao * (i === 0 || i === nc ? 0.8 : 1), tn, z, f * pt];
      },
      { flip: s > 0 },
    );
  }
  O.s = o.cover;
  for (const [y, s] of o.bottom === false
    ? [[h, 1]]
    : [
        [h, 1],
        [0, -1],
      ]) {
    const n = F ? 6 : 3;
    sheet(
      O,
      n,
      1,
      (i, j) => {
        const u = i / n;
        return [u * t, y - s * (j ? sq : 0.3), zAt(u) - (j ? 2.2 : 0.3), j ? 0.6 : 0.9, 1, u * t, j * 3, 0.5];
      },
      { flip: s < 0 },
    );
    if (F && !o.soft && t > 20 && o.head !== false)
      as(
        O,
        {
          ...o.pages,
          id: 44,
          c: o.pages.c.map((v, i) => v * (hash(seed, 9) > 0.5 ? [0.6, 0.3, 0.28] : [0.75, 0.7, 0.55])[i]),
          x: 1.5,
          W: null,
        },
        () => {
          const pts = [];
          for (let i = 0; i <= 6; i++) {
            const u = mix(0.12, 0.88, i / 6);
            pts.push([u * t, y - s * (sq - 0.6), zAt(u) - 2.6]);
          }
          k.tube(O, pts, 1.3, { n: 5, caps: false });
        },
      );
  }
  O.dev(Math.max(3, bulge * 0.7));
}

const PRINTED = [0.13, 0.45, 0.58, 0.7, 0.905];

function faceOf(c) {
  return c.fn === 'K.face' ? c : find(c, 'K.face')[0];
}

function book(O, c, w = 160, d = 230, t = 30) {
  const B = kids(c, 'K.box'),
    pq = kids(c, 'p.printQuad')[0];
  if (B.length < 4 || !pq) return false;
  const f = faceOf(pq),
    pr = printOf(O, f);
  const M = [0, 0, -1, -w / 2 + 1.5, 1, 0, 0, 0, 0, -1, 0, d / 2];
  O.at(M, () =>
    volume(O, t, d, w - 1.5, {
      cover: O.surf(B[0]),
      pages: O.surf(B[3]),
      print: { surf: O.surf(f), at: pr.at, m: 0.05, my: 2 },
      bands: PRINTED,
      bt: 3,
      seed: O.surf(B[0]).seed,
      bulge: clamp(t * 0.2, 3, 7),
      bandH: clamp(t * 0.08, 1.6, 3.2),
    }),
  );
}

function gvolume(O, c, t, h, d) {
  const B = kids(c, 'K.box'),
    G = kids(c, 'K.grid');
  if (B.length < 3 || !G.length) return false;
  const cover = O.surf(G[0]),
    pages = O.surf(B[2]);
  const bands = G.slice(1).map((g) => g.a[2](0.5, 0.5)[1] / h);
  const labels = [];
  for (const ch of c.kids) {
    if (ch.fn === 'join.card') {
      const [, x0, y0, x1, y1] = ch.a,
        s = O.surf(ch);
      if (s) labels.push({ surf: s, u0: x0 / t, u1: x1 / t, y0, y1, W: s.W, off: 0.5 });
    } else if (ch.fn === 'p.printQuad') {
      const f = faceOf(ch),
        pr = printOf(O, f),
        r = O.rel(f);
      labels.push({
        surf: O.surf(f),
        at: pr.at,
        u0: (r[3] - pr.w / 2) / t,
        u1: (r[3] + pr.w / 2) / t,
        y0: r[7] - pr.h / 2,
        y1: r[7] + pr.h / 2,
        off: 0.6,
      });
    } else if (ch.fn === 'K.box' && ch.st.id === 2) {
      const [cx, cy, , sx, sy] = ch.a;
      labels.push({
        surf: O.surf(ch),
        u0: (cx - sx / 2) / t,
        u1: (cx + sx / 2) / t,
        y0: cy - sy / 2,
        y1: cy + sy / 2,
        off: 0.9,
      });
    }
  }
  const lying = Math.abs(c.M[5]) < 0.5;
  O.at(T(0, 0, 0), () =>
    volume(O, t, h, d, {
      cover,
      pages,
      bands,
      labels,
      seed: cover.seed,
      bulge: clamp(t * 0.16, 2.5, 7),
      round: false,
      bandH: clamp(t * 0.08, 2, 3.6),
      bottom: lying,
      wear: 0.05,
    }),
  );
}

function manual(O, c, t, h, d) {
  const [bx, top, sp] = c.kids;
  if (!sp) return false;
  const f = faceOf(sp),
    cover = O.surf(bx),
    pages = O.surf(top);
  const o = {
    cover,
    pages,
    seed: cover.seed,
    bottom: false,
    sides: false,
    bt: clamp(t * 0.08, 1, 2.5),
    bulge: clamp(t * 0.18, 1.5, 7),
  };
  if (sp.fn === 'p.printQuad') {
    const pr = printOf(O, f);
    o.print = { surf: O.surf(f), at: pr.at, m: 0.05, my: 3 };
    o.bands = t > 22 ? PRINTED : [0.13, 0.7, 0.905];
    o.bandH = clamp(t * 0.06, 1.2, 2.4);
  } else {
    o.labels = [{ surf: O.surf(f), u0: 2 / t, u1: 1 - 2 / t, y0: h * 0.6, y1: h * 0.85 }];
    o.soft = true;
  }
  volume(O, t, h, d, o);
}

function ledgers(O, c) {
  const L = c.kids;
  for (let i = 0; i + 1 < L.length; i += 2) {
    const [cx, cy, cz, t, h, d] = L[i].a,
      f = L[i + 1],
      pr = printOf(O, f),
      cover = O.surf(L[i]);
    O.in(L[i], () =>
      O.at(T(cx - t / 2, cy - h / 2, cz + d / 2), () =>
        volume(O, t, h, d, {
          cover: { ...cover, id: 7, wear: 0.6, pol: 0.3 },
          pages: { ...cover, id: 49, c: tint([0.5, 0.45, 0.36], 1.1), W: null },
          print: { surf: O.surf(f), at: pr.at },
          bands: PRINTED,
          seed: cover.seed,
          bottom: false,
        }),
      ),
    );
  }
}

function soft(O, w, t, d, cover, pages, seed) {
  const F = O.fine,
    ct = clamp(t * 0.1, 0.7, 1.4);
  const M = [0, 1, 0, -w / 2, 1, 0, 0, 0, 0, 0, -1, -d / 2];
  O.at(M, () =>
    volume(O, t, w, d, { cover, pages, soft: true, bt: ct, bulge: Math.min(t * 0.25, 3), seed, sides: false }),
  );
  O.s = cover;
  void F;
}

function catalogues(O, c, w = 200, d = 150) {
  const L = c.kids;
  for (let i = 0; i < L.length; i++) {
    const ch = L[i];
    if (ch.fn === 'K.box' && L[i + 1] && L[i + 1].fn === 'K.face') {
      const [, , , ww, t, dd] = ch.a,
        cover = O.surf(ch),
        pages = O.surf(L[i + 1]);
      O.in(ch, () => soft(O, ww, t, dd, cover, pages, cover.seed));
      i++;
      continue;
    }
    if (ch.fn === 'K.box' && ch.st.id === 0) {
      tie(O, ch);
      continue;
    }
    O.keep(ch);
  }
}

export function tie(O, ch) {
  const [cx, cy, cz, sx, sy, sz] = ch.a,
    F = O.fine;
  const alongZ = sx < sz,
    r = Math.min(sx, sz, sy) / 2,
    A = (alongZ ? sz : sx) / 2 - r,
    B = sy / 2 - r;
  if (sy < Math.min(sx, sz)) return O.keep(ch);
  O.in(ch, () => {
    const pts = [],
      q = Math.min(5, B * 0.5),
      n = F ? 3 : 1;
    for (const [sa, sb, a0] of [
      [1, 1, 0],
      [-1, 1, 90],
      [-1, -1, 180],
      [1, -1, 270],
    ])
      for (let i = 0; i <= n; i++) {
        const a = ((a0 + (90 * i) / n) * Math.PI) / 180,
          u = sa * (A - q) + q * Math.cos(a),
          v = sb * (B - q) + q * Math.sin(a);
        pts.push(alongZ ? [cx, cy + v, cz + u] : [cx + u, cy + v, cz]);
      }
    pts.push(pts[0]);
    const P = F ? k.resample(pts, Math.min(160, Math.round((A + B) / 2.5))) : pts;
    k.tube(O, P, r * 1.05, {
      n: F ? 6 : 4,
      closed: true,
      up: alongZ ? [1, 0, 0] : [0, 0, 1],
      disp: F
        ? (t, a, s) => {
            const w = Math.sin(a * 2 + s * 0.9);
            return [0.18 * w, 0.85 + 0.15 * w];
          }
        : null,
    });
  });
  O.dev(2.5);
}

function hcat(O, c, w = 170, d = 230, t = 14) {
  const [a, b] = c.kids;
  if (!b) return false;
  const cover = O.surf(a);
  const M = [0, 0, -1, -w / 2 + 1, 1, 0, 0, 0, 0, -1, 0, d / 2];
  O.at(M, () =>
    volume(O, t, d, w, {
      cover,
      pages: O.surf(b),
      soft: true,
      bt: clamp(t * 0.12, 1, 2),
      bulge: t * 0.25,
      seed: cover.seed,
    }),
  );
}

function bundle(O, c) {
  const F = O.fine;
  for (const ch of c.kids) {
    if (ch.fn === 'K.box' && (ch.st.id === 0 || ch.st.id === 44)) {
      tie(O, ch);
      continue;
    }
    if (ch.fn === 'K.box') {
      const [cx, cy, cz, sx, sy, sz] = ch.a;
      O.in(ch, () => {
        const n = F ? 2 : 1,
          x0 = cx - sx / 2,
          x1 = cx + sx / 2,
          y0 = cy - sy / 2,
          z0 = cz - sz / 2,
          z1 = cz + sz / 2;
        const sec = [];
        for (let i = 0; i < n; i++) {
          const a = y0 + (sy * i) / n,
            b = y0 + (sy * (i + 1)) / n,
            j = hash(O.s.seed, i) * 1.2;
          sec.push([a, j + 0.8, 0.88], [(a + b) / 2, j, 1]);
        }
        sec.push([y0 + sy, 0.8, 0.95]);
        const ring = [
          [x0, z1],
          [x1, z1],
          [x1, z0],
          [x0, z0],
          [x0, z1],
        ];
        for (let s = 0; s < 4; s++) {
          const A = ring[s],
            B = ring[s + 1],
            L = Math.hypot(B[0] - A[0], B[1] - A[1]),
            nx = -(B[1] - A[1]) / L,
            nz = (B[0] - A[0]) / L;
          sheet(
            O,
            1,
            sec.length - 1,
            (i, j) => {
              const P = i ? B : A,
                [y, r, ao] = sec[j];
              const ox = P[0] === x0 ? r : -r,
                oz = P[1] === z0 ? r : -r;
              return [P[0] + ox, y, P[1] + oz, ao, 1, i * L, y];
            },
            { flip: false },
          );
          void nx;
          void nz;
        }
        const q = [
          [x0 + 0.8, y0 + sy, z0 + 0.8],
          [x1 - 0.8, y0 + sy, z0 + 0.8],
          [x1 - 0.8, y0 + sy, z1 - 0.8],
          [x0 + 0.8, y0 + sy, z1 - 0.8],
        ].map(([x, y, z]) => O.v(x, y, z, 0, 1, 0, x, z, 0.3, 1));
        O.quad(...q);
      });
      O.dev(2);
      continue;
    }
    O.keep(ch);
  }
}

export const books = {
  'p.book': book,
  'goods.volume': gvolume,
  'more.manual': manual,
  'lt.ledgers': ledgers,
  'more.catalogues': catalogues,
  'ho.catalogue': hcat,
  'more.bundle': bundle,
  'ho.bundle': bundle,
};
