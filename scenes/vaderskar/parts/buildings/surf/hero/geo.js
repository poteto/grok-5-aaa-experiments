import { xfd } from '../../core/geo.js';
import { HEROES } from './looks.js';
import { wall, tiles, metal, metalLayout, metalHeight } from './compose.js';
import { wall2, tiles2, metal2, sheetLayout, sheetZ, rib2, lapAt, eaveAt } from './compose2.js';
import { cl, rnd } from './noise.js';
import * as extra from './glue-extra.js';

export const anywhere = true;
export const MAPS = new Map();
export const MAT_METAL = 128,
  MAT_IRON = 129,
  MAT_WOOD = 130,
  MAT_STONE = 131,
  MAT_ZINC = 132,
  MAT_PAINT = 133;

export function plan(P, spec) {
  if (!HEROES[spec.id]) return;
  P.dist = Math.min(P.dist, 20);
  P.obj = { ...(P.obj || {}), lodDist: [80, 160], hero: true };
  if (extra.plan) extra.plan(P, spec);
}

export const around = {
  gutter(next, g, I) {
    if (g.house && g.house.P && g.house.P.id === 'cottage-east')
      return next(g, { ...I, o: { ...I.o, gutter: true, downpipe: -1 } });
    return next(g, I);
  },
};
around.covering = function (next, g, I) {
  const name = (g.house && g.house.P && g.house.P.id) || (g.obj && g.obj.name),
    H = HEROES[name];
  if (!H || I.lod !== 0) return next(g, I);
  const N = xfd(g.m, [0, 0, 1]);
  const C = H.faces.find((f) => f.type === 'metal' && f.when({ ...I.P, N }));
  if (!C) return next(g, I);
  const v0 = g.nv,
    i0 = g.ni,
    st = g.state();
  next(g, I);
  g.nv = v0;
  g.ni = i0;
  g.restore(st);
  (C.v2 ? sheets2 : sheets)(g, I, C);
};

function sheets2(g, I, C) {
  const { w, h, sag } = I,
    Lo = sheetLayout({ w, h }, C);
  g.use(MAT_METAL, [0.3, 0.05, 0.04], 0.6, 0);
  g.panel = I.id;
  g.mode = 0;
  g.aux = 0;
  g.ao = 1;
  g.uo = g.vo = 0;
  g.x2 = 0;
  g.ext = 0;
  const bed = (x, y) => 0.03 + Math.max(sag(cl(x, 0, w), cl(y, 0, h)), -0.03);
  const fs = [0, 0.1, 0.2, 0.3, 0.5, 0.7, 0.8, 0.9];
  for (let up = 0; up < 2; up++)
    for (let s = 0; s < Lo.ns; s++) {
      const xa = s ? s * Lo.sw - Lo.pw * 0.3 : 0,
        xb = s < Lo.ns - 1 ? (s + 1) * Lo.sw + Lo.pw * 0.3 : w;
      const xs = [xa];
      for (let i = Math.floor(xa / Lo.pw); i * Lo.pw < xb; i++)
        for (const f of fs) {
          const x = (i + f) * Lo.pw;
          if (x > xa + 0.004 && x < xb - 0.004) xs.push(x);
        }
      xs.push(xb);
      const ya = up ? lapAt(Lo, s) : eaveAt(Lo, s),
        yb = up ? h : lapAt(Lo, s) + 0.1,
        m = 8,
        K = xs.length;
      const Z = (x, y) => bed(x, y) + sheetZ(Lo, s, up, x, y, C);
      const b = g.nv;
      g.aux = 0;
      g.ao = 1;
      for (let j = 0; j <= m; j++) {
        const y = ya + ((yb - ya) * j) / m;
        for (const x of xs) {
          const e = 0.006,
            nx = (-(rib2((x + e) / Lo.pw) - rib2((x - e) / Lo.pw)) / (2 * e)) * Lo.dep;
          g.vert(x, y, Z(x, y), nx, 0, 1, x, y);
        }
      }
      for (let j = 0; j < m; j++)
        for (let i = 0; i < K - 1; i++) {
          const a = b + j * K + i;
          g.quadI(a, a + 1, a + K + 1, a + K);
        }
      g.aux = up ? 0.25 : 1;
      g.ao = up ? 0.8 : 0.6;
      const th = up ? 0.014 : 0.012;
      for (let i = 0; i < K - 1; i++) {
        const p = xs[i],
          q = xs[i + 1],
          zp = Z(p, ya),
          zq = Z(q, ya);
        g.quad([p, ya, zp - th], [q, ya, zq - th], [q, ya, zq], [p, ya, zp]);
        if (!up) g.quad([p, 0.05, -0.01], [q, 0.05, -0.01], [q, ya, zq - th], [p, ya, zp - th]);
      }
    }
  const zc = 0.03 + Lo.dep + 0.012;
  for (let i = 0; i < Lo.ncap; i++) {
    const a = i * Lo.cl - (i ? 0.08 : 0),
      b = (i + 1) * Lo.cl,
      lift = i * 0.004 + (rnd(i, 3, 9) - 0.5) * 0.003;
    const at = (x, y, dz) => [x, y, bed(x, y) - 0.03 + zc + lift + dz];
    const y0 = Lo.capY,
      n = 4;
    for (let k = 0; k < n; k++) {
      const p = a + ((b - a) * k) / n,
        q = a + ((b - a) * (k + 1)) / n;
      g.aux = 0;
      g.ao = 1;
      g.quad(at(p, y0, 0), at(q, y0, 0), at(q, h - 0.04, 0), at(p, h - 0.04, 0));
      g.quad(at(p, h - 0.04, 0), at(q, h - 0.04, 0), at(q, h + 0.03, 0.012), at(p, h + 0.03, 0.012));
      g.aux = C.v3 ? 0.05 : 0.25;
      g.ao = C.v3 ? 0.95 : 0.8;
      g.quad(at(p, y0 - 0.008, -0.022), at(q, y0 - 0.008, -0.022), at(q, y0, 0), at(p, y0, 0));
    }
    for (const [x, sg] of [
      [a, -1],
      [b, 1],
    ]) {
      const P4 = [at(x, y0 - 0.008, -0.022), at(x, h + 0.03, -0.03), at(x, h + 0.03, 0.012), at(x, y0, 0)];
      if (C.v3) g.aux = 0.25;
      if (sg > 0) g.quad(...P4);
      else g.quad(P4[1], P4[0], P4[3], P4[2]);
    }
  }
  g.aux = 0;
  g.ao = 1;
}

function sheets(g, I, C) {
  const { w, h, sag } = I,
    Lo = metalLayout({ w, h });
  g.use(MAT_METAL, [0.3, 0.05, 0.04], 0.6, 0);
  g.panel = I.id;
  g.mode = 0;
  g.aux = 0;
  g.ao = 1;
  g.uo = g.vo = 0;
  g.x2 = 0;
  const fs = [0, 0.3, 0.6, 0.69, 0.78, 0.84, 0.92];
  const xs = [];
  for (let i = 0; i < Lo.ns * Lo.per; i++) for (const f of fs) xs.push((i + f) * Lo.pw);
  xs.push(w);
  const ys = [];
  const over = 0.07;
  for (let y = -over; y < h; y += 0.12) ys.push(y);
  ys.push(Lo.lap - 0.03, Lo.lap + 0.03, h);
  ys.sort((a, b) => a - b);
  const Z = (x, y) => 0.03 + Math.max(sag(cl(x, 0, w), cl(y, 0, h)), -0.03) + metalHeight(Lo, cl(x, 0, w - 1e-3), y, C);
  const b = g.nv,
    i0 = g.ni,
    K = xs.length;
  for (const y of ys) for (const x of xs) g.vert(x, y, Z(x, y), 0, 0, 1, x, y);
  for (let j = 0; j < ys.length - 1; j++)
    for (let i = 0; i < K - 1; i++) {
      const a = b + j * K + i;
      g.quadI(a, a + 1, a + K + 1, a + K);
    }
  g.smoothNormals(b, g.nv, i0, g.ni);
  g.aux = 1;
  g.ao = 0.6;
  for (let i = 0; i < K - 1; i++) {
    const xa = xs[i],
      xb = xs[i + 1],
      za = Z(xa, -over),
      zb = Z(xb, -over);
    g.quad([xa, -over, za - 0.012], [xb, -over, zb - 0.012], [xb, -over, zb], [xa, -over, za]);
    g.quad([xa, 0.05, -0.01], [xb, 0.05, -0.01], [xb, -over, zb - 0.012], [xa, -over, za - 0.012]);
  }
  g.aux = 0;
  g.ao = 1;
}

export function object(g, spec, ctx, info, name) {
  const H = HEROES[name];
  if (!H) {
    if (extra.other) extra.other(g, spec, ctx, info, name);
    return;
  }
  if (g.lod !== 0) return;
  const o = g.obj.o || {},
    wg = o.wallGain || [1, 1, 1],
    rg = o.roofGain || [1, 1, 1];
  const done = [];
  g.panels.forEach((P, i) => {
    const C = H.faces.find((f) => f.when(P));
    if (!C) return;
    const col = P.paint || P.col || [0.3, 0.1, 0.05];
    let M;
    if (C.type === 'wall')
      M = (C.v2 ? wall2 : wall)(
        g,
        i + 1,
        P,
        C,
        ctx.sun,
        col.map((v, a) => v * wg[a]),
      );
    else if (C.type === 'tiles')
      M = (C.v2 ? tiles2 : tiles)(
        g,
        i + 1,
        P,
        C,
        ctx.sun,
        col.map((v, a) => v * rg[a]),
      );
    else M = (C.v2 ? metal2 : metal)(P, C, ctx.sun);
    M.C = C;
    M.P = P;
    M.pid = i + 1;
    P.heroMap = M;
    done.push(M);
  });
  MAPS.set(name, done);
  if (extra.dress) {
    const st = g.state();
    g.panel = 0;
    g.mode = 0;
    g.aux = 0;
    g.ao = 1;
    g.ext = 0;
    g.x2 = 0;
    g.uo = g.vo = 0;
    extra.dress(g, name, ctx, done, spec);
    g.restore(st);
  }
}
