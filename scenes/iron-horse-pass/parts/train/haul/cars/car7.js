//
//
//
import { buildFlat } from '../../model/cars/flat.js';
import {
  V,
  gain,
  tag,
  tagging,
  blocks,
  ties as tieTag,
  line,
  piece,
  K,
  MOVE,
  C,
  S,
  L,
  B,
  at,
  rot,
  begin,
  end,
  rod,
  torus,
  bolt,
  nutSq,
  rivet,
  chain,
  tail,
  strap,
  looseSheet,
  timber,
  chock,
  decal,
  sideDecal,
  endDecal,
  moving,
  ropeCoil,
  sheet,
  PI,
  TAU,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  dot,
  len,
  lerp,
  lerp3,
  clamp,
  sat,
  sstep,
  shade,
  mixc,
  rng,
  xfT,
  xfRZ,
  xfRX,
  xfRY,
  xfMul,
  roundPath,
  sagPath,
  hash,
  hash2,
  noise2,
  fbm,
  resample,
} from './loads-kit.js';
import { baulk, strapZ } from './loads-block.js';
import { propBays } from './loads-props.js';
import { drape, lashOver, canvasCol, sunFade } from './loads-tarp.js';

const F = 1.27;
const FRESH = [
  [0.732, 0.655, 0.557],
  [0.701, 0.617, 0.526],
  [0.765, 0.695, 0.604],
  [0.671, 0.587, 0.503],
  [0.723, 0.646, 0.562],
];
const GREYW = [
  [0.6, 0.58, 0.55],
  [0.54, 0.52, 0.5],
  [0.66, 0.63, 0.58],
  [0.5, 0.48, 0.46],
  [0.62, 0.57, 0.5],
];

//
const bun = (c, wear, endc, v = 0.1) => ({
  pal: [
    c,
    shade(c, 0.95),
    shade(mixc(c, [0.775, 0.705, 0.614], 0.12), 1.04),
    shade(c, 0.92),
    shade(mixc(c, [0.676, 0.606, 0.536], 0.1), 1.02),
  ],
  wear,
  endc,
  var: v,
});
const BUN_B = [
  bun([0.665, 0.623, 0.574], 0.75),
  bun([0.795, 0.725, 0.634], 0.25),
  bun([0.693, 0.616, 0.539], 0.4),
  bun([0.717, 0.682, 0.633], 0.7),
  bun([0.775, 0.705, 0.614], 0.25),
  bun([0.733, 0.656, 0.565], 0.3),
];
const BUN_C = [
  bun([0.528, 0.521, 0.514], 1, [0.562, 0.541, 0.513]),
  bun([0.733, 0.656, 0.565], 0.3, [0.77, 0.686, 0.581]),
  bun([0.598, 0.591, 0.584], 1, [0.612, 0.591, 0.563]),
  bun([0.642, 0.593, 0.53], 0.65, [0.66, 0.604, 0.534]),
  bun([0.675, 0.661, 0.64], 0.95, [0.67, 0.642, 0.607]),
];

/*                                                                                                    */
function member(g, x0, x1, y0, y1, z0, z1, col, faces, o = {}) {
  const lod = g.lod,
    has = (f) => faces.includes(f),
    uo = o.uo || 0;
  const ch = lod === 0 && (o.ch ?? 0.008) >= 0.008 ? Math.min(o.ch ?? 0.008, (y1 - y0) * 0.2) : 0;
  S(g, o.kind ?? K.WOOD, col, o.wear ?? 0.12, o.ao ?? 1);
  const gr = o.grad,
    c0 = gr && g.col.slice(),
    gc = (x) => {
      const k = gr(x);
      g.col[0] = Math.min(255, c0[0] * k);
      g.col[1] = Math.min(255, c0[1] * k);
      g.col[2] = Math.min(255, c0[2] * k);
    };
  const q = (a, b, c, d, n, v0, v1, w = 0) => {
    const i = g.v(a, n, a[0] + uo, v0, w);
    g.v(b, n, b[0] + uo, v0, w);
    g.v(c, n, c[0] + uo, v1, w);
    g.v(d, n, d[0] + uo, v1, w);
    g.quad(i, i + 1, i + 2, i + 3);
  };
  const ct = has('t') ? ch : 0,
    cb = has('b') ? ch : 0,
    cl = has('l') ? ch : 0,
    cr = has('r') ? ch : 0;
  const nl = o.seg || 1;
  //
  const strip = (ya, za, yb, zb, n, v0, v1, w = 0) => {
    const i = g.nv;
    for (let s = 0; s <= nl; s++) {
      const x = lerp(x0, x1, s / nl);
      if (gr) gc(x);
      V(g, x, ya, za, n[0], n[1], n[2], x + uo, v0, w);
      V(g, x, yb, zb, n[0], n[1], n[2], x + uo, v1, w);
      if (s) {
        const k = i + s * 2;
        g.quad(k - 2, k, k + 1, k - 1);
      }
    }
  };
  if (has('t')) strip(y1, z0 + cl, y1, z1 - cr, [0, 1, 0], z0, z1);
  if (has('b')) strip(y0, z0 + cl, y0, z1 - cr, [0, -1, 0], z0, z1);
  if (has('l')) strip(y0 + cb, z0, y1 - ct, z0, [0, 0, -1], y0, y1);
  if (has('r')) strip(y0 + cb, z1, y1 - ct, z1, [0, 0, 1], y0, y1);
  if (ch)
    for (const [fy, sy, cy] of [
      ['t', 1, y1],
      ['b', -1, y0],
    ])
      for (const [fz, sz, cz] of [
        ['l', -1, z0],
        ['r', 1, z1],
      ])
        if (has(fy) && has(fz)) strip(cy - sy * ch, cz, cy, cz - sz * ch, [0, sy * 0.707, sz * 0.707], 0, ch, 0.6);
  if (gr) g.col = c0;
  if (has('f') || has('k')) {
    const ec = o.end || o.endc || shade(mixc(col, [0.73, 0.646, 0.548], 0.25), 0.95);
    if (o.end) {
      S(g, K.PWOOD, ec, 0.8, o.ao ?? 1);
      const d = o.wrap ?? 0.07,
        e = 0.003;
      if (d > 0)
        for (const [f, x, s] of [
          ['f', x1, 1],
          ['k', x0, -1],
        ])
          if (has(f)) {
            const xi = x - s * d;
            if (has('r')) q([xi, y0, z1 + e], [x, y0, z1 + e], [x, y1, z1 + e], [xi, y1, z1 + e], [0, 0, 1], y0, y1);
            if (has('l')) q([xi, y0, z0 - e], [x, y0, z0 - e], [x, y1, z0 - e], [xi, y1, z0 - e], [0, 0, -1], y0, y1);
            if (has('t')) q([xi, y1 + e, z0], [x, y1 + e, z0], [x, y1 + e, z1], [xi, y1 + e, z1], [0, 1, 0], z0, z1);
          }
    } else S(g, K.ENDGRAIN, ec, o.wear ?? 0.3, o.ao ?? 1);
    const py = (y0 + y1) / 2 + (o.py ?? 0.1),
      pz = (z0 + z1) / 2 + (o.pz ?? 0.05);
    for (const [f, x, s] of [
      ['f', x1, 1],
      ['k', x0, -1],
    ])
      if (has(f)) {
        const i = V(g, x, y0, z0, s, 0, 0, y0 - py, z0 - pz);
        V(g, x, y0, z1, s, 0, 0, y0 - py, z1 - pz);
        V(g, x, y1, z1, s, 0, 0, y1 - py, z1 - pz);
        V(g, x, y1, z0, s, 0, 0, y1 - py, z0 - pz);
        g.quad(i, i + 1, i + 2, i + 3);
      }
  }
}

/* 
                                                                                          
                                                                                                            
 */
function stack(g, R, o) {
  let info;
  const solid = (p) => {
    const { lay, th, hw, w, across } = info;
    if (p[1] < info.y0 || p[1] > info.top || p[0] < o.x0 - 0.5 || p[0] > o.x1 + 0.5) return 0;
    let d = 0;
    for (const c of lay) {
      if (p[1] < c.y || p[1] > c.y + th) continue;
      const za = -hw + c.il * w + c.zs,
        zb = -hw + (across - c.ir) * w + c.zs;
      for (const m of c.ms) {
        const z = -hw + m.j * w + c.zs;
        if (p[2] < z || p[2] > z + w) continue;
        //
        d = Math.max(d, Math.min(p[0] - m.a, m.b - p[0], p[2] - za, zb - p[2], p[1] - info.y0, info.top - p[1]));
      }
    }
    return d;
  };
  tag(
    g,
    'load',
    o.name,
    () => {
      info = stackBody(g, R, o);
    },
    tagging && { solid },
  );
  return info;
}
function stackBody(g, R, o) {
  const lod = g.lod,
    { x0, x1, hw, th, wd, n, every, pal } = o,
    gap = o.gap ?? 0.035,
    jit = o.jit ?? 0.12;
  let y = F + (o.bear ?? 0.12);
  const across = Math.round((2 * hw) / wd),
    w = (2 * hw) / across;
  const bearX = o.bearX || [lerp(x0, x1, 0.14), lerp(x0, x1, 0.5), lerp(x0, x1, 0.86)];
  blocks('bearer', () => {
    for (const x of bearX) timber(g, R, x - 0.08, F, -hw - 0.06, x + 0.08, y, hw + 0.06, C.timberOld, { b: 0.01 });
  });
  const avg = pal[0],
    y00 = y,
    info = { courses: [], x0, x1, hw, y0: y };
  const heavy = th > 0.15;
  //
  const lay = [];
  for (let i = 0; i < n; i++) {
    const [il, ir] = o.inset ? o.inset(i, n) : [0, 0];
    const shift = (R() - 0.5) * (o.shift ?? 0.06),
      zs = (R() - 0.5) * 0.02;
    const ms = [];
    const bi = Math.floor(i / every),
      bun = o.bundles ? o.bundles[bi % o.bundles.length] : null,
      P_ = bun ? bun.pal : pal;
    for (let j = il; j < across - ir; j++) {
      const pull = R() < (o.stray ?? 0.06) ? (R() - 0.5) * 0.7 : 0;
      ms.push({
        j,
        a: x0 + shift + (R() - 0.3) * jit * 1.5 + pull,
        b: x1 + shift - (R() - 0.3) * jit * 1.5 + pull,
        col: shade(P_[Math.floor(R() * P_.length)], (bun ? 0.9 : 0.84) + R() * (bun ? 0.16 : 0.24)),
        dz: (R() - 0.5) * 0.012,
        py: (R() - 0.2) * 0.3,
        pz: (R() - 0.5) * 0.3,
        uo: R() * 20,
        paint: R(),
      });
    }
    lay.push({ y, ms, il, ir, zs, bun, bi, stick: (i + 1) % every === 0 && i < n - 1 });
    y += th;
    if (lay[i].stick) y += gap;
  }
  info.top = y;
  info.lay = lay;
  info.w = w;
  info.across = across;
  info.th = th;
  const zOf = (c, j) => -hw + j * w + c.zs;
  const endCol = (m) =>
    o.endPaint && m.paint < o.endPaint[1] ? shade(o.endPaint[0], 0.85 + m.paint * 0.3) : undefined;
  const W0 = { wear: o.wear ?? 0.12, endc: o.endc, wrap: o.wrap };
  //
  const WC = [];
  const Wof = (c) => {
    if (!c.bun) return W0;
    if (WC[c.bi]) return WC[c.bi];
    const s = c.bi * 3.7 + x0,
      k = c.bun.var ?? 0.14;
    return (WC[c.bi] = {
      ...W0,
      wear: c.bun.wear,
      endc: c.bun.endc || o.endc,
      seg: lod < 2 ? 3 : 2,
      grad: (x) => 1 + k * (noise2(x * 0.7 + s, s) - 0.5) * 2,
    });
  };
  const avgOf = (c) => (c.bun ? c.bun.pal[0] : avg);
  if (lod === 2) {
    //
    let i = 0;
    while (i < n) {
      let k = i;
      while (
        k + 1 < n &&
        lay[k + 1].il === lay[i].il &&
        lay[k + 1].ir === lay[i].ir &&
        (!heavy || k - i < 1) &&
        (heavy || k - i < 12) &&
        lay[k + 1].bi === lay[i].bi
      )
        k++;
      const c = lay[i],
        ya = c.y,
        yb = lay[k].y + th + (lay[k].stick ? gap : 0),
        za = zOf(c, c.il),
        zb = zOf(c, across - c.ir),
        sh = (hash(i + x0) - 0.5) * 0.15;
      member(g, x0 + 0.05 + sh, x1 - 0.05 + sh, ya, yb, za, zb, shade(avgOf(c), 0.92), 'tlrfk' + (i ? '' : 'b'), {
        ...Wof(c),
        kind: heavy ? K.WOOD : K.SLATS,
        end: o.endPaint && o.endPaint[1] > 0.5 ? o.endPaint[0] : undefined,
      });
      i = k + 1;
    }
    return info;
  }
  const stickX = o.stickX || bearX;
  for (let i = 0; i < n; i++) {
    const c = lay[i],
      up = lay[i + 1],
      dn = lay[i - 1],
      za = zOf(c, c.il),
      zb = zOf(c, across - c.ir);
    const openAbove = !up || c.stick,
      openBelow = !dn || dn.stick,
      W1 = Wof(c),
      W2 = { ...W1, seg: 1, grad: null };
    const covered = o.cover && o.cover(c.y); //
    //
    {
      S(g, K.WOOD, shade(avgOf(c), 0.4), 0.3, 0.5);
      const e = heavy ? 0.03 : 0.02;
      if (i === 0 || dn.stick || dn.il !== c.il || dn.ir !== c.ir) {
        let k = i;
        while (k + 1 < n && !lay[k].stick && lay[k + 1].il === c.il && lay[k + 1].ir === c.ir) k++;
        B(g, x0 + jit * 1.3 + 0.05, c.y + e, za + e + 0.01, x1 - jit * 1.3 - 0.05, lay[k].y + th - e, zb - e - 0.01, 0);
      }
    }
    const merge = lod === 1 && !heavy;
    if (merge) {
      //
      const m0 = c.ms[0],
        m1 = c.ms[c.ms.length - 1];
      const topOpen = !up,
        part = up && (up.il > c.il || up.ir < c.ir);
      let f = 'lrfk' + (topOpen || part || c.stick ? 't' : '') + (openBelow ? 'b' : '');
      if (covered && !topOpen) f = 'lrfk';
      const a = (m0.a + m1.a) / 2 + 0.03,
        b = (m0.b + m1.b) / 2 - 0.03;
      if (topOpen || part) {
        for (const m of c.ms) {
          const z = zOf(c, m.j);
          member(
            g,
            m.a,
            m.b,
            c.y,
            c.y + th - 0.004,
            z + 0.004,
            z + w - 0.004,
            m.col,
            'tlrfk' + (openBelow ? 'b' : ''),
            { ...W1, seg: 2, end: endCol(m), py: m.py, pz: m.pz },
          );
        }
      } else {
        member(g, a, b, c.y, c.y + th - 0.006, za + m0.dz, zb + m1.dz, m0.col, f, {
          ...W1,
          end: endCol(m0),
          py: m0.py,
          pz: m0.pz,
          uo: m0.uo,
        });
        for (const m of c.ms)
          if (m.a < a - 0.1 || m.b > b + 0.1) {
            const z = zOf(c, m.j);
            if (m.b > b + 0.1)
              member(g, b, m.b, c.y, c.y + th - 0.006, z + 0.005, z + w - 0.005, m.col, 'tblrf', {
                ...W2,
                end: endCol(m),
                py: m.py,
              });
            if (m.a < a - 0.1)
              member(g, m.a, a, c.y, c.y + th - 0.006, z + 0.005, z + w - 0.005, m.col, 'tblrk', {
                ...W2,
                end: endCol(m),
                py: m.py,
              });
          }
      }
    } else
      for (let k = 0; k < c.ms.length; k++) {
        const m = c.ms[k],
          z = zOf(c, m.j) + (k === 0 || k === c.ms.length - 1 ? m.dz : 0),
          g2 = heavy ? 0.012 : 0.004;
        const edgeL = k === 0,
          edgeR = k === c.ms.length - 1;
        const expT = !up || m.j < up.il || m.j >= across - up.ir;
        const mo = {
          ...W1,
          end: endCol(m),
          py: m.py,
          pz: m.pz,
          uo: m.uo,
          ch: 0.008,
          seg: edgeL || edgeR || expT ? W1.seg || 1 : 1,
          grad: edgeL || edgeR || expT ? W1.grad : null,
        };
        const zz0 = z + g2,
          zz1 = z + w - g2,
          yy1 = c.y + th - (heavy ? 0.004 : 0.003);
        if (edgeL || edgeR || expT || (heavy && lod === 0 && openAbove)) {
          let f =
            'fk' +
            (edgeL || heavy ? 'l' : '') +
            (edgeR || heavy ? 'r' : '') +
            (expT || openAbove ? 't' : '') +
            (openBelow ? 'b' : '');
          //
          member(g, m.a, m.b, c.y, yy1, zz0, zz1, m.col, f, mo);
        } else {
          //
          const d = jit * 1.3 + 0.45;
          const mo2 = { ...mo, ch: 0, seg: 1, grad: null };
          member(g, m.b - d, m.b, c.y, yy1, zz0, zz1, m.col, 'ftblr', mo2);
          member(g, m.a, m.a + d, c.y, yy1, zz0, zz1, m.col, 'ktblr', mo2);
        }
      }
    if (c.stick)
      for (const x of stickX) {
        const sx = x + (hash(i * 1.7 + x) - 0.5) * 0.05,
          ov = (o.ov ?? 0.03) + hash(i + x * 3) * (o.ov === 0 ? 0.01 : 0.06);
        S(g, K.WOOD, shade(o.stickC || [0.591, 0.507, 0.416], 0.8 + 0.3 * hash(i * 5 + x)), 0.4, 0.8);
        B(g, sx - 0.03, c.y + th - 0.004, za - ov, sx + 0.03, c.y + th + gap, zb + ov * 0.8, 0, {
          grain: 2,
          skip: lod ? '-y+y' : '',
        });
      }
  }
  void y00;
  info.across = across;
  info.th = th;
  return info;
}

function stake(g, R, x, s, h) {
  const z = s * 1.48,
    lean = (R() - 0.5) * 0.08,
    top = F + h;
  S(g, K.WOOD, shade(mixc([0.5, 0.4, 0.3], [0.45, 0.42, 0.38], R() * 0.7), 0.85 + R() * 0.25), 0.6);
  const a = [x, F - 0.36, z],
    b = [x + lean, top, z + s * 0.03];
  blocks('stake', () =>
    piece(
      g,
      () =>
        g.sweep(
          g.lod ? [a, b] : [a, lerp3(a, b, 0.5), b],
          [
            [-0.08, -0.05],
            [0.08, -0.05],
            [0.08, 0.05],
            [-0.08, 0.05],
          ],
          { closedSec: true, up: [0, 0, 1], scale: (t) => [1 - t * 0.15, 1 - t * 0.1] },
        ),
      a,
    ),
  );
  if (g.lod < 2) {
    //
    S(g, K.WOOD, [0.66, 0.54, 0.4], 0.5);
    g.extrude(
      [
        [x + 0.08, F - 0.3],
        [x + 0.15, F + 0.08],
        [x + 0.08, F + 0.08],
      ],
      z - 0.04,
      z + 0.04,
    );
    strapZ(g, x + lean * 0.1, F + 0.02, F + Math.min(0.45, h - 0.05), z + s * 0.055, s, 0.08);
  }
  return b;
}

/*                                                      */
function girth(g, st, x, w, kind, col, o = {}) {
  const lod = g.lod,
    e = o.e ?? 0.012,
    i0 = o.i0 ?? 0,
    i1 = o.i1 ?? st.lay.length - 1;
  const zA = (c) => -st.hw + c.il * st.w,
    zB = (c) => st.hw - c.ir * st.w;
  S(g, kind, col, o.wear ?? 0.4);
  if (o.worn && lod < 2) {
    //
    for (let i = i0; i <= i1; i++) {
      const c = st.lay[i],
        ya = c.y,
        yb = c.y + st.th,
        za = zA(c) - e - 0.012,
        zb = zB(c) + e + 0.012,
        nx = i < i1 ? st.lay[i + 1] : null;
      for (const [z, s] of [
        [za, -1],
        [zb, 1],
      ]) {
        const h1 = hash2(i * 3.1 + x, s),
          h2 = hash2(i * 7.7 + x, s * 2),
          wearK = noise2(i * 0.35 + x, s * 5);
        if (h1 < 0.12 + 0.3 * sstep(0.55, 0.8, wearK)) continue;
        S(g, kind, mixc(shade(col, 0.9 + h2 * 0.2), o.worn, 0.15 + 0.5 * wearK * h1 + 0.2 * h2), o.wear ?? 0.9);
        const a = x - w / 2 + (h1 - 0.5) * 0.06,
          b = x + w / 2 + (h2 - 0.5) * 0.06 - (h2 > 0.8 ? w * 0.4 : 0);
        g.face(
          [a, ya + 0.004, z],
          [b, ya + 0.004, z],
          [b + 0.01, yb - 0.008, z],
          [a - 0.005, yb - 0.008, z],
          [0, 0, s],
        );
      }
      const top = (a, b) => {
        for (let q = a; q < b - 0.02; q += st.w) {
          const h1 = hash2(q * 9 + x, i);
          if (h1 < 0.15) continue;
          S(g, kind, mixc(col, o.worn, 0.2 + 0.5 * h1), o.wear ?? 0.9);
          const q1 = Math.min(b, q + st.w),
            d = (h1 - 0.5) * 0.05;
          g.face(
            [x - w / 2 + d, yb + e, q],
            [x + w / 2 - d, yb + e, q],
            [x + w / 2 - d, yb + e, q1],
            [x - w / 2 + d, yb + e, q1],
            [0, 1, 0],
          );
        }
      };
      if (!nx) top(za, zb);
      else {
        top(za, zA(nx));
        top(zB(nx), zb);
      }
    }
    return;
  }
  //
  let i = i0;
  while (i <= i1) {
    let k = i;
    while (k < i1 && st.lay[k + 1].il === st.lay[i].il && st.lay[k + 1].ir === st.lay[i].ir) k++;
    const c = st.lay[i],
      ya = c.y - (i === i0 ? e : 0),
      yb = st.lay[k].y + st.th + e,
      za = zA(c) - e - 0.012,
      zb = zB(c) + e + 0.012;
    const nx = k < i1 ? st.lay[k + 1] : null;
    for (const [z, s] of [
      [za, -1],
      [zb, 1],
    ])
      g.face([x - w / 2, ya, z], [x + w / 2, ya, z], [x + w / 2, yb, z], [x - w / 2, yb, z], [0, 0, s]);
    const top = (a, b) => {
      if (b - a > 0.01)
        g.face([x - w / 2, yb, a], [x + w / 2, yb, a], [x + w / 2, yb, b], [x - w / 2, yb, b], [0, 1, 0]);
    };
    if (nx) {
      top(za, zA(nx));
      top(zB(nx), zb);
    } else top(za, zb);
    if (o.seal && lod < 2)
      for (const s of [-1, 1]) {
        const z = s > 0 ? zb : za;
        B(g, x - w * 0.7, ya + 0.5, z, x + w * 0.7, ya + 0.62, z + s * 0.015, 0);
      }
    i = k + 1;
  }
}

//
const CANVAS = [0.14, 0.148, 0.145]; //
/*                                                                           */
function flapTail(g, T, o) {
  const lod = g.lod,
    { t0, t1, length } = o;
  const nu = L(g, 24, 12, 5),
    nv = L(g, 16, 9, 4);
  const f = (u, v) => {
    const t = lerp(t0, t1, v),
      r = T.at(T.xa + 0.02, t),
      p = r.p;
    //
    const k = Math.sin(PI * clamp(0.08 + v * 0.84, 0, 1)) * (0.75 + 0.35 * v);
    const len = length * (0.45 + 0.55 * k) * (1 + 0.06 * Math.sin(v * 23) + 0.04 * Math.sin(v * 9 + 1));
    const e = u * len,
      free = u * u * (3 - 2 * u) * 0.6 + u * 0.4;
    const wave = (Math.sin(e * 3.6 - v * 3.5) * 0.13 + Math.sin(e * 7.5 + v * 7) * 0.04) * free;
    const curl = 0.1 * Math.sin(v * PI) * free;
    return [
      p[0] - e * (1 - 0.12 * u),
      p[1] + 0.01 + (o.rise ?? 0.32) * Math.pow(u, 1.3) + wave + curl - 0.1 * Math.sin(u * PI),
      p[2] + (0.5 - v) * 0.35 * free + 0.12 * free + 0.05 * Math.sin(e * 4 + v * 5) * free,
    ];
  };
  S(g, K.CANVAS, CANVAS, 0.5);
  looseSheet(g, MOVE.FLUTTER, nu, nv, f, (u, v) => u * (o.amp ?? 1), {
    flip: false,
    uv: (u, v) => [-u * length * 0.5, lerp(t0, t1, v) * 0.6],
    back: 0.85,
    phase: o.phase ?? 0.4,
    nfix: (n) => norm([n[0] * 0.6, Math.max(Math.abs(n[1]), 0.75) * (n[1] < 0 ? -1 : 1), n[2] * 0.6]),
    col: (u, v) => [
      ...sunFade(
        canvasCol(
          CANVAS,
          -u * length,
          lerp(t0, t1, v),
          0.3 * u,
          Math.min((1 - u) * length, v * 2, (1 - v) * 2),
          3,
          0.05,
        ),
        T.xa - u * length,
        lerp(t0, t1, v),
        0.55,
      ),
      1,
    ],
  });
}
/*                                                                   */
function skirt(g, T, o) {
  const { s, x, d0, d1, length } = o,
    nu = L(g, 16, 9, 4),
    nv = L(g, 10, 6, 3);
  const f = (u, v) => {
    const d = lerp(d0, d1, v),
      p = T.at(x, s * (T.hw + d), 0.01).p;
    const len = length * (0.55 + 0.45 * v),
      e = u * len,
      free = u * (0.4 + 0.6 * v);
    const wave = Math.sin(e * 4.5 - v * 3) * 0.08 * free;
    return [
      p[0] - e,
      p[1] + 0.25 * free * v + 0.05 * Math.sin(e * 5 + v * 4) * free,
      p[2] + s * (0.02 + 0.1 * free + wave * 0.6 + 0.04),
    ];
  };
  S(g, K.CANVAS, CANVAS, 0.5);
  looseSheet(g, MOVE.FLUTTER, nu, nv, f, (u, v) => u * (0.5 + 0.5 * v) * (o.amp ?? 0.9), {
    uv: (u, v) => [-u * length, s * (T.hw + lerp(d0, d1, v)) * 0.3],
    back: 0.85,
    phase: o.phase ?? 0.7,
    nfix: (n) => norm([n[0] * 0.5, n[1] * 0.5, (n[2] < 0 ? -1 : 1) * Math.max(0.8, Math.abs(n[2]))]),
    col: (u, v) => [
      ...sunFade(
        canvasCol(CANVAS, -u * length + 3, v, 0.4 + 0.5 * v, Math.min((1 - u) * length, 1 - v), 3, 0.05),
        x - u * length,
        s * (T.hw + lerp(d0, d1, v)),
        0.6 * (1 - sstep(0.0, 0.7, lerp(d0, d1, v))),
      ),
      1,
    ],
  });
}

function shingles(g, R, x, y, z, yaw) {
  const lod = g.lod,
    col = shade([0.558, 0.476, 0.408], 0.85 + R() * 0.3);
  rot(g, x, y, z, xfRY(yaw), () => {
    const l = 0.42,
      w = 0.5,
      h = 0.26;
    if (lod) {
      S(g, K.SLATS, col, 0.2);
      B(g, -l / 2, 0, -w / 2, l / 2, h, w / 2, 0, { grain: 0, skip: '-y' });
    } else {
      const n = 9;
      for (let i = 0; i < n; i++) {
        const yy = (i * h) / n,
          o = (R() - 0.5) * 0.02,
          d = i % 2 ? 1 : -1;
        let zz = -w / 2;
        while (zz < w / 2 - 0.02) {
          const ww = Math.min(w / 2 - zz, 0.14 + R() * 0.16);
          S(g, K.WOOD, shade(col, 0.8 + R() * 0.35), 0.2);
          const a = d > 0 ? h / n : (h / n) * 0.45,
            b = d > 0 ? (h / n) * 0.45 : h / n;
          g.extrude(
            [
              [-l / 2 + o, yy],
              [l / 2 + o, yy],
              [l / 2 + o, yy + b],
              [-l / 2 + o, yy + a],
            ],
            zz + 0.002,
            zz + ww - 0.002,
            0,
          );
          zz += ww;
        }
      }
    }
    if (lod < 2) {
      S(g, K.WOOD, [0.64, 0.57, 0.47], 0.3);
      for (const k of [-0.12, 0.12]) {
        B(g, k - 0.02, h, -w / 2, k + 0.02, h + 0.015, w / 2, 0);
        S(g, K.IRON, C.iron);
        B(g, k - 0.006, 0, -w / 2 - 0.006, k + 0.006, h + 0.02, w / 2 + 0.006, 0, { skip: '-x+x-y' });
        S(g, K.WOOD, [0.64, 0.57, 0.47], 0.3);
      }
    }
  });
}

export const car = {
  kind: 'lumber',
  height: 4.2,
  params: [0.55, 0.15, 0.35, 0.4, 0, 1, 0],
  build(g, lod, D, spec) {
    buildFlat(g, lod, D, {
      spec,
      seed: 8,
      num: 'laNum7',
      load: (g, c) => {
        begin(g, 71, [{ seg: 0.8, bev: 0.014 }, { seg: 0.45, bev: 0.02 }, null][lod]);
        const gv = g.nv;
        const R = rng(707),
          SX = c.stakeX; //
        const ink = [0.14, 0.12, 0.11];
        const YEL = [0.56, 0.5, 0.4],
          BLU = [0.42, 0.44, 0.45],
          REDP = [0.5, 0.36, 0.3];
        //
        const A = propBays(g, 707, -4.3, -0.55, F, 2.25);
        //
        const Bs = stack(g, R, {
          name: 'boards',
          x0: -8.6,
          x1: -4.75,
          hw: 1.08,
          th: 0.06,
          wd: 0.216,
          n: 33,
          every: 6,
          gap: 0.05,
          pal: FRESH,
          bundles: BUN_B,
          jit: 0.08,
          stray: 0.02,
          wear: 0.05,
          ov: 0,
          endPaint: [REDP, 0.85],
          wrap: 0.06,
        });
        girth(g, Bs, -8.3, 0.07, K.IRON, [0.16, 0.16, 0.17], { seal: true });
        //
        const Cs = stack(g, R, {
          name: 'planks',
          x0: -12.25,
          x1: -9.0,
          hw: 1.3,
          th: 0.1,
          wd: 0.26,
          n: 19,
          every: 4,
          gap: 0.06,
          pal: GREYW,
          bundles: BUN_C,
          jit: 0.16,
          stray: 0.08,
          wear: 0.85,
          endc: [0.62, 0.56, 0.48],
          stickC: [0.655, 0.585, 0.508],
          inset: (i) => (i < 16 ? [0, 0] : [0, 3]),
        });
        for (const x of [-11.3, -10.2])
          girth(g, Cs, x, 0.24, K.PWOOD, lod === 2 ? mixc(BLU, GREYW[0], 0.4) : BLU, {
            e: 0.016,
            wear: 1,
            worn: GREYW[0],
          });
        for (const x of [-11.95, -9.3]) girth(g, Cs, x, 0.07, K.IRON, [0.16, 0.16, 0.17], { seal: true });
        //
        const ch = () => S(g, K.IRON, [0.22, 0.2, 0.19], 0.5),
          Q = rng(31);
        for (const x of [SX[4], SX[5]]) for (const s of [-1, 1]) stake(g, R, x, s, 0.6);
        for (const x of [SX[0], SX[1]]) {
          const y16 = Cs.lay[16].y,
            zr = 1.3 - 3 * Cs.w;
          const a = stake(g, R, x, -1, Cs.top - F + 0.25),
            b = stake(g, R, x, 1, y16 - F + 0.3);
          //
          blocks('packing', () => {
            for (const [s, y] of [
              [-1, Cs.top - 0.35],
              [1, y16 - 0.4],
            ])
              baulk(g, Q, x - 0.07, y, s * 1.335, x + 0.07, y + 0.25, s * 1.445);
          });
          const over =
            x > -10
              ? [
                  [x, Cs.top + 0.04, 0.1],
                  [x, Cs.top + 0.15, 0.22],
                  [x, Cs.top + 0.15, 0.46],
                ]
              : [];
          ch();
          tieTag('plank chain', () =>
            chain(
              g,
              [
                [x, a[1] - 0.12, -1.46],
                [x, Cs.top + 0.04, -1.32],
                ...over,
                [x, Cs.top + 0.04, zr + 0.03],
                [x, y16 + 0.04, 1.32],
                [x, b[1] - 0.12, 1.46],
              ],
              0.17,
            ),
          );
        }
        stake(g, R, SX[2], -1, 1.0);
        stake(g, R, SX[3], -1, 1.0);
        ch();
        tieTag('board chain', () =>
          chain(
            g,
            [
              [-8.0, F - 0.1, -1.46],
              [-8.0, Bs.top + 0.04, -1.1],
              [-8.0, Bs.top + 0.04, 1.1],
              [-8.0, F - 0.1, 1.46],
            ],
            0.16,
          ),
        );
        tail(g, [A.xm, A.cap[1] - 0.06, 1.32], 1.5, { phase: 0.6, dz: 0.14, size: 0.18, far: true });
        tail(g, [SX[1] - 0.16, Cs.lay[16].y + 0.08, 1.5], 1.2, { phase: 0.25, dz: 0, size: 0.18 });
        tail(g, [A.xm, A.cap[1] - 0.06, -1.32], 1.4, { phase: 0.85, dz: -0.14, size: 0.18 });
        tail(g, [SX[0] - 0.16, Cs.top + 0.08, -1.5], 1.2, { phase: 0.45, dz: 0, size: 0.18 });
        //
        const xa = -7.35,
          xf = -4.66,
          hw = 1.13;
        const top = (x, z) => Bs.top + 0.16 * Math.max(0, 1 - Math.abs(z) / 0.9) * sstep(xf + 0.1, xf - 0.5, x) + 0.0;
        const ties = [-7.2, -6.05, -5.0];
        const T = drape(g, {
          xa,
          xb: xf,
          hw,
          top,
          drop: 1.55,
          dropB: 1.5,
          ties,
          tiesE: [-0.6, 0.55],
          rc: 0.1,
          amp: 0.15,
          gap: 0.035,
          maxOut: 0.2,
          col: CANVAS,
          fade: 0.05,
          soft: true,
          sun: 0.6,
          cell: [0.07, 0.16, 0.4],
          seed: 3,
          puff: 0.07,
          scallop: 0.16,
          billow: 0.8,
          hem: (x, s) => (s > 0 ? 1.55 : 1.4) * (0.85 + 0.15 * sstep(xa, xa + 1.0, x)) + 0.05 * Math.sin(x * 3 + s),
          patch: (c, s, t) =>
            (s > -5.85 && s < -5.3 && t > 1.75 && t < 2.25) || (s > -6.9 && s < -6.4 && t > -2.3 && t < -1.9)
              ? mixc(c, [0.22, 0.22, 0.21], 0.4)
              : c,
        });
        //
        blocks('dunnage', () => {
          for (const z of [-0.3, 0, 0.3])
            piece(
              g,
              () =>
                member(
                  g,
                  xa + 0.05,
                  xf - 0.5,
                  Bs.top,
                  Bs.top + (z ? 0.1 : 0.15),
                  z - 0.12,
                  z + 0.12,
                  FRESH[1],
                  'tlrkb',
                ),
              [xa, Bs.top, z],
            );
        });
        const ropeC = [0.55, 0.51, 0.45];
        ties.forEach((x, i) => {
          line(g, 'lashing', lashOver(g, T, x, { r: 0.022, col: ropeC, far: true }));
          if (i === 1) tail(g, [x - 0.04, F - 0.1, 1.5], 0.7, { rope: true, phase: 0.3, col: ropeC });
          if (i === 2) tail(g, [x + 0.04, F - 0.1, -1.5], 0.7, { rope: true, phase: 0.8, col: ropeC });
        });
        if (lod < 2) {
          for (const sg of [-1, 1]) {
            const n = 6,
              G = [];
            for (let k = 0; k <= n; k++) {
              const s = lerp(xa + 0.15, xf - 0.1, k / n);
              G.push(T.at(s, sg * (hw + T.hemF(s, sg) - 0.05), 0.012).p);
            }
            if (!lod) {
              S(g, K.METAL, [0.5, 0.45, 0.36], 0.9);
              for (const p of G) torus(g, p, [0, 0, 1], 0.025, 0.009, 8, 3);
            }
            S(g, K.ROPE, shade(ropeC, 0.9));
            const Z = [];
            G.forEach((p, k) => {
              Z.push(p);
              if (k < n) Z.push([(p[0] + G[k + 1][0]) / 2, F + 0.02, sg * 1.4]);
            });
            g.tube(line(g, 'zigzag', Z), lod ? 0.02 : 0.013, 3, { minSeg: 3, caps: false });
          }
          S(g, K.ROPE, ropeC);
          for (const z of [-0.6, 0.55]) {
            const P = [];
            for (let k = 0; k <= 8; k++) P.push(T.at(lerp(xf - 0.34, xf + 1.5, k / 8), z, 0.02).p);
            P.push([Math.min(xf + 0.2, -4.5), F + 0.02, z * 1.2]);
            g.tube(line(g, 'end rope', P), lod ? 0.026 : 0.017, 5, { minSeg: 3, caps: false });
          }
        }
        flapTail(g, T, { t0: -0.75, t1: 1.13, length: 2.1, amp: 1, rise: 0.22 });
        skirt(g, T, { s: 1, x: xa + 0.05, d0: 0.1, d1: 1.3, length: 1.5, amp: 0.85 });
        skirt(g, T, { s: -1, x: xa + 0.05, d0: 0.15, d1: 1.1, length: 1.1, amp: 0.8, phase: 0.2 });
        //
        {
          const y = Cs.top,
            y2 = Cs.lay[16].y;
          tag(g, 'load', 'top load', () => {
            shingles(g, R, -11.2, y, -0.85, 0.05);
            shingles(g, R, -11.18, y, -0.3, -0.04);
            shingles(g, R, -10.7, y, -0.82, 0.1);
            shingles(g, R, -11.05, y + 0.275, -0.6, 1.45);
            shingles(g, R, -10.6, y2, 0.92, 1.57);
            shingles(g, R, -11.15, y2, 0.94, 1.5);
            ropeCoil(g, -10.12, y, -0.22, 0.3, 4, 3, 0.024);
            for (let i = 0; i < 2; i++)
              rot(g, -10.45 + i * 0.08, y + i * 0.05, 0.34 - i * 0.03, xfRY(0.02 - i * 0.04), () =>
                member(g, -1.15, 1.2, 0, 0.05, -0.1, 0.1, shade(FRESH[i], 0.95), 'tlrfkb'),
              );
          });
        }
        //
        strap(g, [-9.3, Cs.lay[16].y + 0.02, 1.33], 1.1, {
          w: 0.07,
          col: [0.2, 0.2, 0.22],
          kind: K.IRON,
          side: 1,
          back: 0.5,
          phase: 0.5,
        });
        strap(g, [A.xm + 0.05, A.H - 0.9, 1.46], 1.0, { w: 0.12, col: YEL, wear: 0.9, side: 1, back: 0.5, phase: 0.1 });
        strap(g, [-4.2, A.cap[0] - 0.06, -1.26], 1.2, {
          w: 0.12,
          col: YEL,
          wear: 0.9,
          side: -1,
          back: 0.5,
          phase: 0.75,
        });
        //
        if (lod < 2) {
          for (const s of [1, -1]) {
            const c = Cs.lay[5],
              m = s > 0 ? c.ms[c.ms.length - 1] : c.ms[0];
            sideDecal(
              D,
              s,
              -10.75,
              c.y + 0.05,
              0.6,
              0.1,
              1.3 + s * (c.zs + m.dz) - 0.004,
              'laGrade',
              ink,
              false,
              0.012,
            );
          }
        }
        gain(g, gv, [0.965, 0.98, 0.94][lod]);
        end(g);
        (g.deck ||= []).push([-4.3, -0.6, 1.25], [-8.5, -4.8, 1.2], [-12.1, -9.0, 1.25]);
      },
    });
  },
};
