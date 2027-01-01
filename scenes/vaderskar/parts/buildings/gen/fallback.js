import { T, RY, chain, makeRng, norm, cross, scale3, toCol } from '../core/geo.js';
import { PAL, wall, gableRoof, foundation, rectWalls, deckBoards } from '../core/kit.js';

export function chapel(g, spec, ctx) {
  const w = (spec.w || 8) - 0.6,
    d = (spec.d || 9) - 0.6,
    e = spec.eaveH || 2.2,
    rise = (spec.h || 5) - e - 0.1;
  const col = [0.26, 0.05, 0.025],
    bg = { mat: 'siding', col, w: 0.25, double: true };
  g.in(RY(-Math.PI / 2), () => {
    foundation(g, -d / 2, -w / 2, d / 2, w / 2, 0, (x, z) => ctx.ground(-z, x), {});
    for (const W of rectWalls(-d / 2, -w / 2, d / 2, w / 2))
      g.in(W.m, () => {
        const gb = W.side === 'E' || W.side === 'W';
        wall(g, {
          w: W.w,
          h: e,
          top: gb
            ? [
                [0, e],
                [W.w / 2, e + rise],
                [W.w, e],
              ]
            : null,
          style: 'board',
          col,
          trim: null,
          age: 0.6,
          seed: 4,
        });
      });
    const r = gableRoof(g, -d / 2, -w / 2, d / 2, w / 2, e, {
      rise,
      col: [0.3, 0.17, 0.12],
      age: 0.9,
      lichen: 1,
      barge: bg,
      over: 0.3,
      overG: 0.3,
    });
    const p = spec.porch || { w: 2.8, d: 2.9, h: 3.3, eaveH: 1.9 },
      pr = p.h - p.eaveH;
    for (const W of rectWalls(d / 2, -p.w / 2, d / 2 + p.d, p.w / 2))
      if (W.side !== 'W')
        g.in(W.m, () =>
          wall(g, {
            w: W.w,
            h: p.eaveH,
            top:
              W.side === 'E'
                ? [
                    [0, p.eaveH],
                    [W.w / 2, p.eaveH + pr],
                    [W.w, p.eaveH],
                  ]
                : null,
            style: 'board',
            col,
            trim: null,
            age: 0.6,
            seed: 5,
            openings:
              W.side === 'E'
                ? [
                    {
                      x: W.w / 2,
                      y: 0.05,
                      w: 1,
                      h: 1.7,
                      kind: 'door',
                      style: 'hplank',
                      mat: 'wood',
                      col: [0.06, 0.05, 0.045],
                    },
                  ]
                : [],
          }),
        );
    gableRoof(g, d / 2 - 0.2, -p.w / 2, d / 2 + p.d, p.w / 2, p.eaveH, {
      rise: pr,
      col: [0.3, 0.17, 0.12],
      age: 0.9,
      lichen: 1,
      barge: bg,
      ext0: 0,
      noBarge0: true,
    });
    g.use('wood', PAL.greyWood);
    g.age = 0.8;
    g.bx(d / 2 + 0.2, r.ridgeY - 0.3, -0.06, d / 2 + 0.32, r.ridgeY + 1.3, 0.06);
    g.bx(d / 2 + 0.2, r.ridgeY + 0.8, -0.5, d / 2 + 0.32, r.ridgeY + 0.92, 0.5);
  });
  return { hero: true };
}
export function lighthouse(g, spec) {
  const seg = g.lod ? 12 : 32;
  g.use('concrete', [0.08, 0.075, 0.07]);
  g.cyl(1.72, 1.72, -1.5, 1, seg);
  g.use('enamel', [0.75, 0.75, 0.73], 0.4);
  g.age = 0.3;
  g.cyl(1.15, 1.15, 1, 3.6, seg);
  g.cyl(1.84, 1.84, 3.5, 3.62, seg);
  g.cyl(1.0, 1.0, 3.6, 5.8, 8);
  g.use('glass', [0.02, 0.02, 0.02], 0.1);
  g.lathe(
    [
      [1.0, 5.8],
      [1.0, 6.2],
    ],
    8,
  );
  g.use('enamel', [0.03, 0.25, 0.1], 0.4);
  g.lathe(
    [
      [1.0, 6.2],
      [1.32, 6.25],
      [0.1, 7.35],
      [0, 7.4],
    ],
    8,
  );
  g.cyl(0.05, 0.03, 7.3, 7.9, 6);
  g.use('enamel', [0.75, 0.75, 0.73], 0.4);
  const ring = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * 6.2832;
    ring.push([Math.cos(a) * 1.8, 4.7, Math.sin(a) * 1.8]);
    if (i % 2 === 0 && i < 24)
      g.bx(ring[i][0] - 0.02, 3.6, ring[i][2] - 0.02, ring[i][0] + 0.02, 4.7, ring[i][2] + 0.02);
  }
  g.tube(ring, 0.025, { seg: 4, caps: false });
  return { hero: true, lodDist: [80, 250] };
}
export function flag(g, spec, ctx) {
  const h = spec.h || 10,
    pen = spec.flag === 'pennant';
  g.use('trim', PAL.white, 0.5);
  g.lathe(
    [
      [0.08, -0.5],
      [0.07, 1],
      [0.035, h],
    ],
    g.lod ? 5 : 10,
  );
  g.use('plain', [0.8, 0.6, 0.2], 0.3, 1);
  g.blobAt(0, h + 0.08, 0, 0.09, 0.09, 0.09, 8, 6);
  const [dx, dz] = ctx.wind.dir,
    l = Math.hypot(dx, dz) || 1,
    ux = dx / l,
    uz = dz / l;
  const len = pen ? 3 : 1.8,
    hgt = pen ? 0.35 : 1.12,
    nu = 20,
    nv = pen ? 4 : 12,
    ph = ctx.seed % 100;
  g.addCloth({
    nu,
    nv,
    pattern: pen ? 'pennant' : 'flag',
    len,
    hgt,
    sample(t, o) {
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const u = i / (nu - 1),
            v = j / (nv - 1),
            hh = pen ? hgt * (1 - u * 0.92) : hgt;
          const wv = (Math.sin(u * 7 - t * 9 + ph + v) * 0.12 + Math.sin(u * 3.1 - t * 4.3 + ph) * 0.1) * u * len * 0.4;
          const k = (j * nu + i) * 3,
            s = u * len * 0.95;
          o[k] = ux * s - uz * wv;
          o[k + 2] = uz * s + ux * wv;
          o[k + 1] = h - 0.1 - (hgt - hh) / 2 - v * hh - u * u * 0.3;
        }
    },
  });
  return { noVolume: true, noFine: true };
}
export function sign(g, spec) {
  const w = (spec.w || 1) / 2,
    h = spec.h || 1.5;
  g.use('siding', PAL.falu);
  g.bx(-w, h - 0.8, -0.04, w, h, 0.04);
  for (const s of [-1, 1]) g.bx(s * w * 0.8 - 0.04, -0.4, -0.04, s * w * 0.8 + 0.04, h - 0.8, 0.04);
  g.use('sign', PAL.falu);
  g.quad(
    [-w + 0.08, h - 0.72, 0.045],
    [w - 0.08, h - 0.72, 0.045],
    [w - 0.08, h - 0.08, 0.045],
    [-w + 0.08, h - 0.08, 0.045],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  );
  return { noVolume: true };
}
export function jetty(g, spec, ctx) {
  const L = spec.len / 2,
    w = spec.w / 2,
    y = spec.y ?? 0.8;
  g.use('deck', [0.26, 0.25, 0.23]);
  g.age = 0.8;
  deckBoards(g, -L, -w, L, w, y, makeRng(ctx.seed), true);
  g.use('wood', [0.15, 0.14, 0.13]);
  for (const s of [-1, 1]) g.bx(-L, y - 0.25, s * (w - 0.05) - 0.04, L, y - 0.03, s * (w - 0.05) + 0.04);
  g.bx(-L, y - 0.2, -w, L, y - 0.06, w, { skip: 'Y' });
  for (let x = -L + 0.2; x <= L; x += 2.5)
    for (const s of [-1, 1]) {
      const gy = ctx.ground(x, s * w);
      if (gy < y - 0.3)
        g.bx(x - 0.08, gy - 0.3, s * (w - 0.1) - 0.08, x + 0.08, y - 0.2, s * (w - 0.1) + 0.08, { skip: 'yY' });
    }
}
export function prop(g, spec, ctx) {
  const w = (spec.w || 1) / 2,
    d = (spec.d || 1) / 2,
    h = spec.h || 0.8,
    R = makeRng(ctx.seed);
  if (/boat/.test(spec.kind)) {
    g.use(
      'enamel',
      R.pick([
        [0.7, 0.7, 0.68],
        [0.6, 0.6, 0.58],
        [0.1, 0.2, 0.35],
      ]),
      0.4,
    );
    const y0 = /afloat/.test(spec.kind) ? -0.15 : 0;
    g.surf(
      10,
      6,
      (s, t, o) => {
        const b = Math.sin(Math.PI * Math.min(1, s * 0.85 + 0.15)) ** 0.7,
          a = (t - 0.5) * Math.PI;
        o[0] = (s * 2 - 1) * w;
        o[2] = Math.sin(a) * d * b;
        o[1] = y0 + h * (1 - Math.cos(a) * 0.9) + s * s * 0.15;
      },
      { flip: true },
    );
  } else if (spec.kind === 'cellar') {
    g.use('plain', [0.12, 0.13, 0.06], 1);
    g.blobAt(0, -0.3, 0, w, h + 0.3, d, 14, 8, { lump: 0.1 });
    g.use('stone', PAL.granite);
    g.bx(-1, -0.3, d * 0.6, 1, 1.7, d * 0.85);
    g.use('wood', [0.1, 0.08, 0.06]);
    g.bx(-0.4, 0, d * 0.85, 0.4, 1.4, d * 0.85 + 0.03);
  } else if (spec.kind === 'bench') {
    g.use('wood', PAL.greyWood);
    g.bx(-w, 0.42, -d, w, 0.46, d);
    for (const s of [-0.8, 0.8]) g.bx(s * w - 0.03, -0.1, -d, s * w + 0.03, 0.42, d);
  }
  return { noVolume: true, noFine: true, maxDist: 400 };
}
