//
import { MAT } from '../mats.js';
import { xfT, xfRX, xfRY, xfRZ, xfMul, lerp, clamp, roundPath } from '../geo.js';
import { latheX, latheZ } from '../parts.js';
import { flapShape, flapBodies } from '../flap.js';
import { haveCovers } from './covers.js';
import { heroMachinery, heroSacks } from './cargo.js';
import { M, bx, rod, nut, rivet, bar, extrudeX, rng, shade, PI, TAU, chain } from './kit.js';

const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function vn(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b);
}
const cloth = (g, sub, c, seed = 0) => g.m(MAT.CLOTH, sub, seed).tint(c);

/*                                                                 */
function crate(g, xa, xb, y0, y1, za, zb, R, o = {}) {
  const tone = o.tone || shade([0.95, 0.85, 0.7], 0.7 + R() * 0.3),
    id = Math.floor(R() * 250);
  const slat = o.slat && g.lod < 2;
  M.bare(g, tone, 0, id);
  if (!slat) {
    bx(g, xa, y0, za + 0.02, xb, y1, zb - 0.02, 0.006);
    if (g.lod < 2) {
      M.bare(g, shade(tone, 0.85), 1, id + 1);
      for (const z of [za, zb - 0.025]) {
        for (const x of [xa, xb - 0.1]) bx(g, x, y0, z, x + 0.1, y1, z + 0.025, 0.004, { grain: 1 });
        for (const y of [y0, y1 - 0.1]) bx(g, xa + 0.1, y, z, xb - 0.1, y + 0.1, z + 0.025, 0.004, { grain: 0 });
      }
    }
    return;
  }
  const t = 0.022,
    bw = o.bw || 0.14,
    gap = o.gap ?? 0.09;
  for (const z of [za, zb - t]) {
    for (let y = y0, k = 0; y < y1 - 0.05; y += bw + gap, k++) {
      M.bare(g, shade(tone, 0.8 + R() * 0.25), 0, id + k);
      bx(g, xa, y, z, xb, Math.min(y1, y + bw), z + t, 0.004, { grain: 0 });
    }
    const zo = z === za ? za - 0.025 : zb;
    M.bare(g, shade(tone, 0.85), 1, id + 40);
    for (const x of [xa, xb - 0.09, (xa + xb) / 2 - 0.045])
      bx(g, x, y0, zo, x + 0.09, y1, zo + 0.025, 0.004, { grain: 1 });
    for (const y of [y0, y1 - 0.09]) bx(g, xa + 0.09, y, zo, xb - 0.09, y + 0.09, zo + 0.025, 0.004, { grain: 0 });
    g.beam([xa + 0.12, y0 + 0.12, zo + 0.012], [(xa + xb) / 2 - 0.08, y1 - 0.12, zo + 0.012], 0.08, 0.025, 0.004, {
      up: [0, 0, 1],
    });
    g.beam([xb - 0.12, y0 + 0.12, zo + 0.012], [(xa + xb) / 2 + 0.08, y1 - 0.12, zo + 0.012], 0.08, 0.025, 0.004, {
      up: [0, 0, 1],
    });
    if (g.lod === 0) {
      M.iron(g, 1);
      const f = z === za ? za - 0.03 : zb + 0.025;
      for (const x of [xa, xb - 0.15])
        for (const y of [y0, y1 - 0.15]) bx(g, x, y, f, x + 0.15, y + 0.15, f + 0.005, 0);
      for (const x of [xa + 0.045, xb - 0.045])
        for (let y = y0 + 0.07; y < y1; y += bw + gap) nut(g, [x, y, f], [0, 0, z === za ? -1 : 1], 0.008);
    }
  }
  for (const x of [xa, xb - t])
    for (let y = y0, k = 0; y < y1 - 0.05; y += bw + gap, k++) {
      M.bare(g, shade(tone, 0.8 + R() * 0.25), 0, id + k);
      bx(g, x, y, za + t, x + t, Math.min(y1, y + bw), zb - t, 0.004, { grain: 2 });
    }
  M.bare(g, tone, 0, id);
  bx(g, xa, y1 - t, za, xb, y1, zb, 0.004);
  bx(g, xa, y0, za, xb, y0 + 0.05, zb, 0.004);
}

function skids(g, xa, xb, y, w) {
  M.bare(g, [0.6, 0.55, 0.5], 1, 7);
  for (const z of [-w, 0, w]) bx(g, xa, y, z - 0.07, xb, y + 0.12, z + 0.07, 0.006, { grain: 0 });
}

/*                                                                            */
function machine(g, xa, xb, y0, h, w) {
  const cx = (xa + xb) / 2,
    l = xb - xa;
  M.paint(g, [0.17, 0.2, 0.18], 0);
  bx(g, xa + 0.08, y0 + 0.05, -w + 0.2, xb - 0.08, y0 + 0.3, w - 0.2, 0.02);
  bx(g, xa + 0.15, y0 + 0.3, -w + 0.3, xb - 0.2, y0 + h * 0.62, w - 0.55, 0.03);
  for (const s of [1, -1]) {
    M.paint(g, [0.2, 0.23, 0.2], 0);
    g.at(cx - l * 0.2, y0 + 0.3 + h * 0.25, s * (w - 0.42), () => {
      latheX(
        g,
        [
          [0, -0.4],
          [0.24, -0.4, 1],
          [0.26, -0.38, 1],
          [0.26, -0.33, 1],
          [0.22, -0.32],
          [0.22, 0.32],
          [0.26, 0.33, 1],
          [0.26, 0.38, 1],
          [0.24, 0.4, 1],
          [0, 0.4],
        ],
        20,
      );
      g.at(0, 0.15, 0, () => {
        g.cyl(0.07, 0, 0.35, 10);
        g.cyl(0.12, 0.3, 0.34, 12);
      });
    });
    //
    const r = Math.min(h * 0.42, l * 0.3),
      fx = cx + l * 0.2,
      fy = y0 + 0.1 + r;
    M.paint(g, [0.36, 0.14, 0.1], 2);
    g.at(fx, fy, s * (w - 0.2), () => {
      latheZ(
        g,
        [
          [r - 0.08, -0.05],
          [r, -0.05, 1],
          [r, 0.05, 1],
          [r - 0.08, 0.05, 1],
          [r - 0.08, -0.05],
        ],
        36,
      );
      latheZ(
        g,
        [
          [0, -0.1],
          [0.1, -0.1, 1],
          [0.1, 0.1, 1],
          [0, 0.1],
        ],
        14,
      );
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + 0.3;
        g.rod([0, 0, 0], [Math.cos(a) * (r - 0.05), Math.sin(a) * (r - 0.05), 0], 0.03, 6, { caps: false });
      }
    });
    g.m(MAT.STEEL, 1).tint(0.7, 0.7, 0.7);
    g.rod([cx - l * 0.2 + 0.4, y0 + 0.3 + h * 0.25, s * (w - 0.42)], [fx, fy + 0.15, s * (w - 0.3)], 0.03, 8);
    g.m(MAT.BRASS, 1).tint(1, 1, 1);
    g.at(cx - l * 0.3, y0 + 0.3 + h * 0.25 + 0.22, s * (w - 0.42), () => g.cyl(0.04, 0, 0.12, 10));
    g.m(MAT.GALV, 0).tint(0.7, 0.7, 0.7);
    g.pipe(
      [
        [xa + 0.3, y0 + h * 0.5, s * (w - 0.6)],
        [xa + 0.3, y0 + h * 0.78, s * (w - 0.4)],
        [cx + 0.3, y0 + h * 0.78, s * (w - 0.4)],
        [cx + 0.3, y0 + h * 0.6, s * (w - 0.6)],
      ],
      0.05,
      0.1,
      8,
    );
  }
}

/*                                                */
function sack(g, p, a, b, c, yaw, R, col, press = 0) {
  const id = Math.floor(R() * 250),
    ph = R() * 6;
  cloth(g, 4, shade(col, 0.8 + R() * 0.25), id);
  g.push(xfMul(xfT(...p), xfMul(xfRY(yaw), xfRZ((R() - 0.5) * 0.12))));
  const nu = g.lod ? 8 : 14,
    nv = g.lod ? 5 : 9;
  const f = (u, v) => {
    const th = u * TAU,
      ph2 = v * PI - PI / 2,
      e = 0.55,
      sp = (q, k) => Math.sign(q) * Math.abs(q) ** k;
    const cx = Math.cos(ph2);
    let x = sp(cx, e) * sp(Math.cos(th), e),
      z = sp(cx, e) * sp(Math.sin(th), e),
      y = sp(Math.sin(ph2), 0.7);
    const ends = sm(0.6, 1, Math.abs(x));
    y *= 1 - 0.55 * ends;
    y += 0.08 * Math.sin(x * 5 + ph) * (1 - ends);
    //
    const spread = 1 + (0.12 + 0.25 * press) * (1 - y * y) * (y < 0.3 ? 1 : 0.6);
    y = y < -0.45 ? -0.85 + (y + 1) * 0.35 * (0.6 - 0.4 * press) * 1.0 : y - press * 0.35 * Math.max(0, y - 0.4);
    return [x * a * (1 + 0.5 * (spread - 1)), y * b, z * c * (1 - 0.1 * Math.cos(x * 3)) * spread];
  };
  g.grid(nu, nv, f, { flip: true, uv: (u, v) => [u * a * 5, v * 0.8] });
  g.pop();
}

/*                                                                                              */
function taut(pts) {
  const h = [];
  for (let i = 0; i < pts.length; i++) {
    const c = pts[i];
    while (h.length >= 2 && i > 1) {
      const a = h[h.length - 2],
        b = h[h.length - 1];
      if ((b[2] - a[2]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[2] - a[2]) > 0) h.pop();
      else break;
    }
    h.push(c);
  }
  return h;
}

/* 
                                                                                                                 
                                                                                                            
                                                                                
                                                                                                        
 */
function tarp(g, o) {
  const lod = g.lod,
    sd = o.seed || 1,
    R = rng(sd * 31 + 7);
  const rc = o.round ?? 0.3,
    crown = o.crown ?? 0.1,
    amp = o.amp ?? 0.11;
  const A0 = o.xa + rc,
    A1 = o.xb - rc,
    Bw = o.hw - rc,
    L = A1 - A0,
    Cm = 2 * (L + 2 * Bw);
  const topAt = (x) => o.top(clamp(x, o.xa, o.xb));
  const crownY = (x, z) => topAt(x) - crown * (z / Bw) ** 2;
  const ties = o.ties.map((x) => ({ x, pull: 0.5 + R() * 0.7, lean: (R() - 0.5) * 0.45, ph: R() * 6 }));
  //
  const perim = (x, z, du, dv) => {
    if (dv > 0 && !du) return x - A0;
    if (du > 0 && !dv) return L + (Bw - z);
    if (dv < 0 && !du) return L + 2 * Bw + (A1 - x);
    if (du < 0 && !dv) return 2 * L + 2 * Bw + (z + Bw);
    const q = Math.atan2(Math.abs(du), Math.abs(dv)) / (PI / 2); //
    const [base, sg] = du > 0 ? (dv > 0 ? [L, 1] : [L + 2 * Bw, -1]) : dv < 0 ? [2 * L + 2 * Bw, 1] : [Cm, -1];
    return base + sg * (q - 0.5) * 0.5;
  };
  const wrap = (d) => {
    d = (d + Cm / 2) % Cm;
    return (d < 0 ? d + Cm : d) - Cm / 2;
  };
  //
  const pleats = [];
  for (let c = R() * 0.4; c < Cm - 0.3; c += 0.55 + R() * 0.9)
    pleats.push({ c, w: 0.13 + R() * 0.2, a: 0.6 + R() * 1.0, lean: (R() - 0.5) * 0.9, s0: R() * 0.5, ph: R() * 6 });
  for (const c of [0, L, L + 2 * Bw, 2 * L + 2 * Bw])
    for (const k of [-0.22, 0.05, 0.28])
      pleats.push({
        c: c + k * (1.0 + R() * 0.8),
        w: 0.14 + R() * 0.1,
        a: 0.8 + R() * 0.5,
        lean: k * 1.2,
        s0: 0.1 + R() * 0.3,
        ph: R() * 6,
      });
  //
  const crisp = o.crisp || 0,
    Q = rng(sd * 53 + 11),
    pulls = [];
  const ridge = (e) => {
    const a = Math.max(0, 1 - Math.abs(e));
    return a * a * (1.6 - 0.6 * a) - 0.3 * Math.exp(-(((e - 1.3) / 0.6) ** 2));
  };
  if (crisp) {
    const anchors = [];
    for (const t of ties) anchors.push([t.x - A0, 1], [L + 2 * Bw + (A1 - t.x), 1]);
    for (const c of [0, L, L + 2 * Bw, 2 * L + 2 * Bw]) anchors.push([c, 0]);
    for (const [c, foot] of anchors)
      for (const s of [-1, 1])
        for (let i = 0; i < 3; i++)
          pulls.push({
            c: c + s * (0.05 + Q() * 0.08),
            foot: i === 2 ? 1 - foot : foot,
            s: s * (0.35 + i * 0.4 + Q() * 0.25),
            len: 0.55 + Q() * 0.5,
            w: 0.07 + Q() * 0.05,
            a: 0.6 + Q() * 0.6,
          });
  }
  const tieC = ties.flatMap((t) => [
    { c: t.x - A0, ...t },
    { c: L + 2 * Bw + (A1 - t.x), ...t },
  ]);
  const nearTie = (x) => {
    let d = 9,
      t = null;
    for (const q of ties) {
      const e = Math.abs(q.x - x);
      if (e < d) {
        d = e;
        t = q;
      }
    }
    return [d, t];
  };
  const bay = (x) => {
    let a = A0 - 0.3,
      b = A1 + 0.3;
    for (const q of ties) {
      if (q.x <= x) a = Math.max(a, q.x);
      else {
        b = Math.min(b, q.x);
        break;
      }
    }
    return [(x - a) / (b - a), b - a];
  };
  let topMax = 0;
  for (let i = 0; i <= 20; i++) topMax = Math.max(topMax, topAt(lerp(A0, A1, i / 20)));
  const E = (rc * PI) / 2 + topMax - rc - o.floor - 0.3;
  const O = o.open;
  //
  const clear = (x, side) => (!O || side <= 0 ? 1 : sm(0, 0.5, Math.max(O.xa - x, x - O.xb)));
  //
  const ropes = ties.map((t, n) => ({
    over: !!O && t.x > O.xa && t.x < O.xb,
    skip: !!O && !(t.x > O.xa && t.x < O.xb) && t.x > O.xa - 0.4 && t.x < O.xb + 0.4,
    pull: t.pull,
    ph: t.ph,
    X: (V) => t.x + ((t.lean * 0.6 + (n % 3 === 2 && !(O && t.x > O.xa && t.x < O.xb) ? 0.25 : 0)) * V) / (Bw + E),
  }));
  const give = o.give ?? 0.07; //
  //
  const load = (U, V) => {
    let d = 9,
      q = null,
      sdn = 0;
    for (const r of ropes) {
      if (r.skip) continue;
      const e = U - r.X(V);
      if (Math.abs(e) < d) {
        d = Math.abs(e);
        q = r;
        sdn = e;
      }
    }
    if (!q) return [0, 0];
    const av = Math.abs(V),
      bear = Math.exp(-(((av - Bw - rc * 0.7) / 0.9) ** 2)) * 0.8 + 0.45;
    const rise = 1 - Math.exp(-d / 0.28),
      ang = Math.atan2(av - Bw, d + 0.02);
    const wr =
      Math.sin(ang * 11 + q.ph) *
      Math.exp(-d / 0.55) *
      sm(0.03, 0.18, d) *
      sm(1.3, 0.2, Math.abs(av - Bw)) *
      (sdn > 0 ? 1 : 0.7);
    if (crisp) {
      const cw =
        ridge(Math.sin(ang * 9 + q.ph) * 1.4) *
        Math.exp(-d / 0.6) *
        sm(0.03, 0.15, d) *
        sm(1.3, 0.2, Math.abs(av - Bw)) *
        (sdn > 0 ? 1 : 0.8);
      return [
        -give * q.pull * bear * (1 - rise) + give * 0.2 * q.pull * sm(0.2, 0.9, d) + cw * 0.03,
        (1 - rise) * q.pull,
      ];
    }
    return [
      -give * q.pull * bear * (1 - rise) + give * 0.25 * q.pull * sm(0.2, 0.9, d) + wr * 0.016,
      (1 - rise) * q.pull,
    ];
  };
  const P = (U, V, lift = 0) => {
    const cx = clamp(U, A0, A1),
      cz = clamp(V, -Bw, Bw),
      du = U - cx,
      dv = V - cz,
      r = Math.hypot(du, dv);
    const y0 = crownY(cx, cz);
    const [u, w] = bay(cx),
      [td, tq] = nearTie(cx),
      sag = Math.sin(PI * clamp(u, 0, 1));
    //
    const nz = vn(U * 0.9 + sd * 7, V * 1.3) - 0.5;
    const diag = Math.sin((U * 1.1 + V * 2.3) * 2.2 + vn(U * 0.6, sd) * 5);
    let k =
      -(o.sag ?? 0.07) * sag * Math.min(1, w / 1.5) * (1 - 0.5 * Math.abs(cz / Bw)) +
      nz * 0.07 +
      diag * 0.018 * sm(0.3, 0.7, vn(U * 0.7 + 3, V * 0.8 + sd));
    if (o.bumps) k += o.bumps(U, V);
    let rd = 2;
    for (const q of ropes) if (!q.skip) rd = Math.min(rd, Math.abs(U - q.X(V)));
    let slack = sm(0.08, 0.9, rd) * sm(0, 0.45, Bw - Math.abs(cz)) * sm(0, 0.5, Math.min(cx - A0, A1 - cx)) * 0.7;
    let x = cx,
      y = y0,
      z = cz,
      nx = 0,
      ny = 1,
      nzv = 0,
      hd = 3,
      valley = 0;
    if (r > 1e-6) {
      const ox = du / r,
        oz = dv / r,
        arc = (rc * PI) / 2;
      const c = perim(cx, cz, du, dv);
      const side = oz >= 0 ? 1 : -1;
      //
      const cornerK = du && dv ? 1 - Math.abs(Math.abs(ox) - Math.abs(oz)) : 0;
      const hemBase =
        o.hem(cx + cz * 0.7 * Math.abs(ox), side) +
        (vn(c * 0.8, sd + 11) - 0.5) * 0.22 +
        (tq ? 0.1 * tq.pull * Math.exp(-((td / 0.4) ** 2)) * Math.abs(oz) : 0) -
        0.12 * cornerK;
      const maxR = arc + Math.max(0.2, y0 - rc - hemBase);
      //
      const rr = (Math.max(Math.abs(du), Math.abs(dv)) / E) * maxR;
      hd = maxR - rr;
      let out, down, an;
      if (rr < arc) {
        an = rr / rc;
        out = rc * Math.sin(an);
        down = rc * (1 - Math.cos(an));
      } else {
        an = PI / 2;
        out = rc;
        down = rc + rr - arc;
      }
      x = cx + ox * out;
      z = cz + oz * out;
      y = y0 - down;
      nx = ox * Math.sin(an);
      nzv = oz * Math.sin(an);
      ny = Math.cos(an);
      //
      const h = Math.max(0, rr - arc * 0.4),
        f = h / Math.max(0.5, maxR - arc * 0.4);
      let fold = 0,
        pinch = 0,
        fan = 0;
      for (const p of pleats) {
        const d = wrap(c - (p.c + p.lean * h + 0.08 * Math.sin(h * 3 + p.ph)));
        if (d > 1 || d < -1) continue;
        const wd = p.w * (0.6 + 0.8 * f),
          e = d / wd;
        //
        fold +=
          p.a *
          sm(p.s0, p.s0 + 0.7, h + 0.3 * f) *
          (crisp ? 1.15 * ridge(e / 1.35) : Math.exp(-e * e) - 0.35 * Math.exp(-(((e - 1.6) / 0.9) ** 2)));
      }
      let pull = 0;
      if (crisp && lod < 2)
        for (const p of pulls) {
          const a = p.foot ? 1 - f : f;
          if (a > p.len) continue;
          const e = wrap(c - (p.c + p.s * a * 1.5)) / (p.w * (0.8 + 1.2 * a));
          if (e > 2.5 || e < -2.5) continue;
          pull += p.a * ridge(e) * sm(p.len, p.len * 0.35, a) * sm(0, 0.08, a);
        }
      for (const t of tieC) {
        const d = wrap(c - t.c);
        if (Math.abs(d) > 1.6) continue;
        const ad = Math.abs(d);
        pinch = Math.max(pinch, t.pull * Math.exp(-((ad / 0.22) ** 2)));
        //
        const s = ad - 0.15 - (1 - f) * 0.9;
        fan += t.pull * (crisp ? ridge(s / 0.2) : Math.exp(-((s / 0.16) ** 2))) * sm(1.5, 0.4, ad);
      }
      const swell = 0.6 * Math.sin(PI * Math.min(1, f * 0.75)) * (0.4 + vn(c * 0.7, sd + 5));
      let fk =
        amp *
          (fold * (1 - 0.8 * Math.min(1, pinch)) +
            0.6 * fan +
            (crisp ? 0.35 : 1) * swell * sm(0, 0.5, h) +
            crisp * 0.45 * pull * (1 - 0.6 * Math.min(1, pinch))) +
        0.03 * sm(0.6, 1, f) * vn(c * 1.5, sd + 2);
      valley = clamp(0.45 - fold - 0.5 * pull + 0.8 * pinch, 0, 1) * sm(0, 0.6, h);
      k = lerp(k, fk - 0.02 * Math.min(1, pinch), sm(0, arc * 1.2, rr));
      //
      const hold =
        Math.abs(du) > Math.abs(dv)
          ? sm(0.3, 1.1, Math.abs(cz - Math.sign(cz || 1) * 0.5) + (1 - f))
          : sm(0.1, 0.9, rd);
      slack = hold * sm(arc * 0.8, maxR * 0.85, rr) * (1 - 0.5 * cornerK);
      if (O && crisp) {
        const c0 = clear(x, oz);
        slack *= c0;
        //
        const dx = Math.max(O.xa - x, x - O.xb),
          below = sm(O.cut + 0.05, O.cut - 0.25, y) * (oz > 0 ? 1 : 0);
        const tieY = lerp(O.cut, o.floor + 0.2, x < O.xa + 0.1 ? 0.55 : 0.42),
          hit = Math.exp(-(((y - tieY) / 0.22) ** 2)) * sm(0.45, 0, dx);
        const gath = 0.035 * (0.5 + 0.5 * ridge(Math.sin(dx * 26 + (y - tieY) * 2.5) * 1.4)) * sm(0.5, 0.1, dx) * below;
        k = lerp(Math.min(k, 0.05) * 0.6 + gath, k, c0) * (1 - 0.8 * hit * below);
        x +=
          (x < (O.xa + O.xb) / 2 ? -1 : 1) * (0.05 * hit + 0.02 * sm(O.cut, o.floor + 0.3, y)) * sm(0.4, 0, dx) * below;
      } else if (O) {
        const c0 = clear(x, oz);
        slack *= c0;
        k = lerp(Math.min(k, 0.01) * 0.3, k, c0);
      }
      if (o.tuck) k -= o.tuck * sm(0.3, 1, f) * (O ? clear(x, oz) : 1);
      //
      x -= ox * 0.05 * cornerK * f;
      z -= oz * 0.05 * cornerK * f;
    }
    let press = 0;
    if (lod < 2 && give > 0) {
      const [dk, pr] = load(U, V);
      press = pr;
      const fade = O
        ? crisp
          ? Math.max(clear(x, z / o.hw), 0.7 * sm(O.cut + 0.05, O.cut + 0.3, y))
          : clear(x, z / o.hw)
        : 1;
      k = k * (1 - 0.7 * Math.min(1, pr) * fade) + dk * fade;
      valley = Math.max(valley, Math.min(1, pr * fade));
    }
    k += lift;
    if (lod === 2) k *= 0.4;
    let yy = y + ny * k;
    if (o.rest && ny > 0.2) yy = Math.max(yy, Math.min(y + lift, o.rest(x, z) + lift));
    return [x + nx * k, yy, z + nzv * k, valley, hd, lod < 2 ? slack * (o.slack ?? 1) : 0];
  };
  //
  const step = (lod === 0 ? 0.075 : lod === 1 ? 0.2 : 0.6) * (o.dens ?? 1);
  const lines = (a, b, ext, cuts = []) => {
    const out = [];
    const span = (p, q, s) => {
      const n = Math.max(lod === 2 ? 1 : 2, Math.round((q - p) / s));
      for (let i = 0; i < n; i++) out.push(lerp(p, q, i / n));
    };
    span(a - ext, a - rc * 1.57, step * 1.1);
    span(a - rc * 1.57, a, (rc * 1.57) / (lod === 0 ? 6 : lod === 1 ? 3 : 1));
    const inner = [a, ...cuts.filter((c) => c > a + 0.02 && c < b - 0.02), b];
    for (let i = 0; i < inner.length - 1; i++) span(inner[i], inner[i + 1], step);
    span(b, b + rc * 1.57, (rc * 1.57) / (lod === 0 ? 6 : lod === 1 ? 3 : 1));
    span(b + rc * 1.57, b + ext, step * 1.1);
    out.push(b + ext);
    return out;
  };
  let Us = lines(A0, A1, E, O ? [O.xa, O.xb] : []);
  const Vs = lines(-Bw, Bw, E);
  if (lod === 0 && give > 0) {
    const near = ropes
      .filter((r) => !r.skip)
      .flatMap((r) => [-0.12, -0.06, 0, 0.06, 0.12].map((d) => r.X(0) + d))
      .filter((u) => u > A0 + 0.05 && u < A1 - 0.05);
    Us = Us.filter((u) => near.every((n) => Math.abs(n - u) > 0.03))
      .concat(near)
      .sort((a, b) => a - b);
  }
  cloth(g, 0, o.col, Math.floor(sd * 17) & 255);
  const nU = Us.length,
    nV = Vs.length,
    S = new Float32Array(nU * nV * 6);
  for (let j = 0; j < nV; j++) for (let i = 0; i < nU; i++) S.set(P(Us[i], Vs[j]), (j * nU + i) * 6);
  const base = g.nv;
  const at = (i, j) => (clamp(j, 0, nV - 1) * nU + clamp(i, 0, nU - 1)) * 6;
  //
  let jcut = -1,
    jend = -1,
    jst = -1;
  const VV = new Float32Array(nU * nV);
  for (let j = 0; j < nV; j++) VV.fill(Vs[j], j * nU, (j + 1) * nU);
  if (O) {
    jcut = Vs.findIndex(
      (v, j) =>
        v > Bw &&
        S[
          at(
            Us.findIndex((u) => u > (O.xa + O.xb) / 2),
            Math.min(nV - 1, j + 1),
          ) + 1
        ] <
          O.cut - 0.02,
    );
    jend = Math.min(nV - 1, jcut + (lod ? 2 : 5));
    jst = Math.max(0, jcut - (lod ? 1 : 3));
    for (let i = 0; i < nU; i++) {
      const x = Us[i];
      if (x < O.xa + 1e-3 || x > O.xb - 1e-3) continue;
      const p = at(i, jst),
        y0 = S[p + 1],
        z0 = S[p + 2],
        on = sm(O.fa - 0.25, O.fa, x),
        e = sm(0, 0.12, Math.min(x - O.xa, O.xb - x));
      const by = lerp(O.y1 + 0.05, O.y1 - 0.012, on),
        bz = lerp(O.z - 0.03, O.z + 0.006, on);
      for (let j = jst + 1; j < nV; j++) {
        const q = at(i, j),
          v = Math.min(1, (j - jst) / (jend - jst));
        S[q] = x;
        S[q + 1] = lerp(y0, by, v);
        S[q + 2] = lerp(z0, lerp(o.hw, bz, e), sm(0.2, 1, v));
        S[q + 3] = S[p + 3];
        S[q + 4] = Math.max(0.6, S[p + 4] - v * 0.2);
        S[q + 5] = 0;
        VV[j * nU + i] = Vs[jst] + (y0 - S[q + 1]) * 1.1;
      }
    }
  }
  for (let j = 0; j < nV; j++)
    for (let i = 0; i < nU; i++) {
      const cutE = O && j > jst,
        a = at(cutE && Math.abs(Us[i] - O.xb) < 1e-3 ? i : i - 1, j),
        b = at(cutE && Math.abs(Us[i] - O.xa) < 1e-3 ? i : i + 1, j),
        c = at(i, j - 1),
        d = at(i, j + 1),
        q = at(i, j);
      const ex = S[b] - S[a],
        ey = S[b + 1] - S[a + 1],
        ez = S[b + 2] - S[a + 2],
        fx = S[d] - S[c],
        fy = S[d + 1] - S[c + 1],
        fz = S[d + 2] - S[c + 2];
      //
      g.a2 = [Math.max(0.001, Math.min(S[q + 4], 3)), S[q + 3]];
      g.mat[2] = Math.round(S[q + 5] * 255);
      g.v([S[q], S[q + 1], S[q + 2]], [fy * ez - fz * ey, fz * ex - fx * ez, fx * ey - fy * ex], Us[i], VV[j * nU + i]);
    }
  g.a2 = [0, 0];
  g.mat[2] = 0;
  for (let j = 0; j < nV - 1; j++)
    for (let i = 0; i < nU - 1; i++) {
      const k = base + j * nU + i;
      if (O && Us[i] > O.xa - 1e-4 && Us[i + 1] < O.xb + 1e-4 && Vs[j] > Bw && j >= jend) continue;
      g.quad(k, k + nU, k + nU + 1, k + 1);
    }
  //
  if (lod === 0) {
    const hem = [];
    cloth(g, 6, crisp ? shade(o.col, 0.8) : o.col, Math.floor(sd * 17) & 255);
    const flush = () => {
      if (hem.length > 2) {
        const h0 = g.nv;
        g.tube(
          hem.map((p) => p.slice(0, 3)),
          crisp ? 0.009 : 0.022,
          crisp ? 4 : 5,
          { caps: false },
        );
        //
        for (let v = h0; v < g.nv; v++) {
          let b = hem[0],
            bd = 1e9;
          for (const p of hem) {
            const d = (p[0] - g.P[v * 3]) ** 2 + (p[1] - g.P[v * 3 + 1]) ** 2 + (p[2] - g.P[v * 3 + 2]) ** 2;
            if (d < bd) {
              bd = d;
              b = p;
            }
          }
          g.M[v * 4 + 2] = Math.round(b[4] * 255);
          const l = Math.hypot(g.N[b[3]], g.N[b[3] + 2]) || 1;
          g.A2[v * 2] = g.N[b[3]] / l;
          g.A2[v * 2 + 1] = g.N[b[3] + 2] / l;
        }
      }
      hem.length = 0;
    };
    const edge = (i, j) => {
      const q = at(i, j);
      if (O && Vs[j] > 0 && Us[i] > O.xa - 0.01 && Us[i] < O.xb + 0.01) flush();
      else hem.push([S[q], S[q + 1], S[q + 2], base * 3 + q / 2, S[q + 5]]);
    };
    for (let i = 0; i < nU; i += 2) edge(i, nV - 1);
    for (let j = nV - 1; j >= 0; j -= 2) edge(nU - 1, j);
    for (let i = nU - 1; i >= 0; i -= 2) edge(i, 0);
    for (let j = 0; j < nV; j += 2) edge(0, j);
    flush();
    cloth(g, 0, o.col, Math.floor(sd * 17) & 255);
  }
  if (O) {
    //
    //
    const i0 = Us.findIndex((u) => Math.abs(u - O.xa) < 1e-3),
      i1 = Us.findIndex((u) => Math.abs(u - O.xb) < 1e-3);
    const rx0 = O.xa - 0.05,
      rx1 = O.xb + 0.05,
      rz = O.z + 0.05,
      ry = O.y1 + 0.075;
    const held = ropes.filter((r) => r.over).map((r) => r.X(Bw + rc));
    const squeeze = (x) => held.reduce((m, h) => Math.max(m, Math.exp(-(((x - h) / 0.09) ** 2))), 0);
    const yc = (x) => ry - 0.012 * (1 - squeeze(x)) + 0.006 * Math.sin(x * 3.1);
    const rad = (x) =>
      (0.036 + 0.004 * Math.sin(x * 5.3)) *
      (1 - 0.22 * squeeze(x)) *
      (0.7 + 0.3 * sm(0, 0.25, Math.min(x - rx0, rx1 - x)));
    g.a2 = [0.6, 0.2];
    const roll = (u, v) => {
      const x = lerp(rx0, rx1, u),
        r = rad(x),
        an = lerp(-1.2, PI * 1.9 - 1.2, v);
      return [x, yc(x) + r * Math.cos(an), rz + r * Math.sin(an)];
    };
    g.grid(lod ? 16 : 56, lod ? 6 : 12, roll, { flip: true, uv: (u, v) => [lerp(O.xa, O.xb, u), Bw + 0.3 + v * 0.25] });
    O.rollAt = (x) => [yc(x), rz, rad(x)];
    g.a2 = [0.6, 0.3];
    //
    for (const [x0, s, i] of [
      [O.xa, -1, i0],
      [O.xb, 1, i1],
    ]) {
      const jA = jend,
        edge = (v) => {
          const f = lerp(jA, nV - 1, v),
            j = Math.min(nV - 2, Math.floor(f)),
            w = f - j,
            p = at(i, j),
            q = at(i, j + 1);
          return [0, 1, 2].map((k) => lerp(S[p + k], S[q + k], w));
        };
      g.grid(
        lod ? 2 : 4,
        lod ? 8 : 24,
        (u, v) => {
          const p = edge(v),
            an = u * PI * 0.6;
          return [p[0] - s * 0.035 * Math.sin(an), p[1], p[2] - 0.035 * (1 - Math.cos(an)) - 0.1 * u * u];
        },
        { flip: s < 0, uv: (u, v) => [x0 + u * 0.1, v * 2] },
      );
      if (lod < 2) {
        cloth(g, 5, [1, 1, 1]);
        g.a2 = [0, 0];
        const p = edge(s < 0 ? 0.55 : 0.42),
          y = p[1],
          xa_ = p[0] - s * 0.045,
          zf = p[2];
        for (const d of lod ? [0] : [-0.011, 0.011])
          g.tube(
            [
              [xa_ + s * 0.08, y + d, zf - 0.16],
              [xa_, y + d, zf - 0.05],
              [xa_ + s * 0.06, y + d + 0.01, zf + 0.02],
              [x0 + s * 0.16, y + d - 0.01, Math.max(zf, o.hw + 0.06) + 0.03],
              [x0 + s * 0.3, y + d - 0.03, o.hw + 0.06],
              [x0 + s * 0.4, y + d - 0.05, o.hw - 0.12],
            ],
            lod ? 0.014 : 0.01,
            5,
          );
      }
      cloth(g, 0, o.col, Math.floor(sd * 17) & 255);
      g.a2 = [0.6, 0.3];
    }
    g.a2 = [0, 0];
  }
  //
  if (lod < 2) {
    cloth(g, 5, [1, 1, 1]);
    const nseg = lod ? 24 : 64,
      rr = lod ? 0.018 : crisp ? 0.012 : 0.014;
    ties.forEach((t, n) => {
      const { skip, X, over } = ropes[n];
      const pts = [];
      if (over) {
        //
        const [yy, zz, r] = O.rollAt(X(Bw + rc)),
          xe = X(Bw + rc);
        for (let k = 0; k <= nseg; k++) {
          const V = lerp(-Bw - E, Bw + E, k / nseg),
            p = P(X(V), V, lod ? 0.025 : 0.014).slice(0, 3);
          if (V > Vs[jst]) break;
          pts.push(p);
        }
        g.tube(taut([[pts[0][0] + 0.1, o.floor - 0.15, -1.47], ...pts, [xe, yy + r + 0.008, zz]]), rr, lod ? 3 : 6, {
          minSeg: 3,
        });
        g.tube(
          Array.from({ length: 13 }, (_, k) => {
            const a = (k / 12) * TAU;
            return [xe, yy + (r + 0.008) * Math.cos(a), zz + (r + 0.008) * Math.sin(a)];
          }),
          rr,
          5,
          { caps: false },
        );
        return;
      }
      for (let k = 0; k <= nseg; k++) {
        const V = lerp(-Bw - E, Bw + E, k / nseg);
        pts.push(P(X(V), V, lod ? 0.025 : 0.016).slice(0, 3));
      }
      const g0 = [pts[0][0] + 0.1, o.floor - 0.15, -1.47],
        g1 = [pts[nseg][0] - 0.12 + t.lean, o.floor - 0.15, 1.47];
      if (skip) g.rod(pts[0], g0, rr, 5);
      else g.tube(taut([g0, ...pts, g1]), rr, lod ? 3 : 6, { minSeg: 3 });
      if (!lod && !skip && n % 3 !== 1 && !(O && crisp && n === 0))
        for (const s of n % 2 ? [1] : [-1, 1]) {
          const p = s < 0 ? pts[0] : pts[nseg],
            kn = [p[0], p[1] + 0.12, p[2] + s * 0.05];
          g.tube(
            Array.from({ length: 9 }, (_, k) => {
              const a = (k / 8) * 9;
              return [kn[0] + Math.cos(a) * 0.025, kn[1] + k * 0.007 - 0.03, kn[2] + Math.sin(a) * 0.025];
            }),
            0.012,
            4,
          );
          //
          const v0 = g.nv,
            len = Math.min(kn[1] - o.floor + 0.25, 0.3 + 0.25 * ((t.ph * 0.37) % 1));
          g.tube(
            Array.from({ length: 9 }, (_, k) => {
              const u = k / 8;
              return [
                kn[0] - u * u * 0.22 + 0.03 * Math.sin(u * 5 + t.ph),
                kn[1] - u * len,
                kn[2] + s * (0.02 + Math.max(0.1, 1.62 - Math.abs(kn[2])) * Math.sqrt(u)),
              ];
            }),
            0.011,
            5,
          );
          for (let v = v0; v < g.nv; v++) {
            const u = clamp((kn[1] - g.P[v * 3 + 1]) / len, 0, 1);
            g.M[v * 4 + 2] = Math.round(255 * u ** 1.3);
            g.A2[v * 2] = -0.94;
            g.A2[v * 2 + 1] = s * 0.34;
          }
        }
    });
    //
    for (const [dir, U] of [
      [-1, A0 - E],
      [1, A1 + E],
    ])
      for (const s of [-1, 1]) {
        const p = P(U, s * 0.5).slice(0, 3);
        g.rod(p, [p[0] + dir * (o.guy ?? 0.35), o.floor - 0.1, s * 1.45], rr, 5);
      }
  }
  return P;
}
//

/*
 */
function cargoBay(g, x0, x1, f, y1, O, R, side) {
  const lod = g.lod,
    B = flapBodies(O),
    wall = B.wall,
    k = B.k;
  const ext = (b) => ({ a: b.center.map((c, i) => c - b.half[i]), b: b.center.map((c, i) => c + b.half[i]) });
  const timber = [0.66, 0.59, 0.51],
    old = [0.56, 0.51, 0.46],
    fresh = [0.8, 0.72, 0.62],
    shell = [0.2, 0.205, 0.21];
  const grain = (a, b, c) => (a > b ? (a > c ? 0 : 2) : b > c ? 1 : 2);
  const wood = (a, b, c, d, e, h, t = timber, bev = 0.006, sub = 1) => {
    M.bare(g, shade(t, 0.78 + R() * 0.3), sub, Math.floor(R() * 250));
    bx(g, a, b, c, d, e, h, bev, { grain: grain(d - a, e - b, h - c) });
  };
  const iron = (c = 0.9, sub = 1) => M.iron(g, sub === 1 ? 3 : 4, [c, c * 0.97, c * 0.95]);
  const tank = (c = 1) => g.m(MAT.PAINT, 5, 41).tint(shade(shell, c));
  const back = wall - 1.0,
    X = (u) => x0 + (x1 - x0) * u;
  //
  wood(x0 - 0.08, f, -0.8, x1 + 0.08, y1 + 0.02, back - 0.03, shade(old, 0.8), 0, 0);
  wood(x0 - 0.08, f, back - 0.05, x0, y1 - 0.2, O.z - 0.1, old, 0, 0);
  wood(x0 - 0.08, y1 - 0.2, back - 0.05, x0, y1, O.z - 0.35, old, 0, 0);
  wood(x1, f, back - 0.05, x1 + 0.08, y1 - 0.2, side - 0.12, old, 0, 0);
  wood(x1, y1 - 0.2, back - 0.05, x1 + 0.08, y1, O.z - 0.35, old, 0, 0);
  wood(x0 - 0.04, y1, back - 0.05, x1 + 0.04, y1 + 0.04, O.z - 0.3, old, 0, 0);
  if (lod === 0) {
    for (let y = f + 0.3, i = 0; y < y1 - 0.12; i++, y += 0.17) {
      wood(x0, y, back - 0.03, x1, y + 0.158, back, shade(fresh, 0.85), 0.003, 0);
      wood(x1 - 0.025, y, back, x1, y + 0.158, y > y1 - 0.4 ? O.z - 0.35 : side - 0.14, shade(fresh, 0.9), 0.003, 0);
    }
    for (let z = back + 0.02; z < O.z - 0.45; z += 0.2) wood(x0, y1 - 0.02, z, x1, y1, z + 0.19, fresh, 0.003, 0);
  }
  //
  const PS = ext(B.post),
    px = PS.b[0] - 0.07,
    pz = Math.min(PS.b[2] - 0.005, wall);
  wood(px - 0.06, f, pz - 0.13, px + 0.06, O.y1 + 0.02, pz, timber, 0.01);
  const fx = O.xb + 0.03,
    fz = wall + 0.06; //
  wood(fx, f, fz - 0.13, fx + 0.12, O.y1 + 0.02, fz, timber, 0.01);
  const hy = O.y1 + 0.03,
    hz = O.z - 0.035; //
  wood(px - 0.06, hy - 0.02, hz - 0.17, fx + 0.1, hy + 0.04, hz - 0.04, timber, 0.01);
  for (const x of [px, fx + 0.04]) {
    wood(x - 0.05, hy - 0.1, back, x + 0.05, hy, hz - 0.06, old);
    wood(x - 0.05, f, back, x + 0.05, f + 0.12, pz - 0.12, old);
  }
  if (lod < 2) {
    //
    M.bare(g, timber, 1, 77);
    bar(g, [px + 0.05, hy - 0.42, pz - 0.08], [px + 0.45, hy + 0.02, pz - 0.08], 0.08, 0.07);
    iron(0.8);
    for (const x of [px, fx + 0.06]) {
      const zz = (x === px ? pz : fz) + 0.008;
      bx(g, x - 0.035, hy - 0.24, zz - 0.01, x + 0.035, hy, zz, 0);
      for (const y of [hy - 0.19, hy - 0.08]) nut(g, [x, y, zz], [0, 0, 1], 0.014);
    }
    M.bare(g, old, 1, 78);
    bar(g, [X(0.08), f + 0.5, back + 0.04], [X(0.45), hy - 0.15, back + 0.04], 0.1, 0.05);
    bar(g, [X(0.92), f + 0.5, back + 0.04], [X(0.55), hy - 0.15, back + 0.04], 0.1, 0.05);
    wood(X(0.5) - 0.05, f, back, X(0.5) + 0.05, y1, back + 0.07, old);
  }
  //
  const { a, b, radius } = B.drum,
    L = b[0] - a[0],
    cy = a[1],
    cz = a[2],
    inner = cz - radius;
  const deckY = f + 0.14;
  //
  const sx = [a[0] + 0.22 * k, b[0] - 0.22 * k];
  const BR = ext(B.bearer),
    bzf = BR.b[2] - 0.008,
    btop = BR.b[1] - 0.008;
  wood(x0 + 0.05, f, back + 0.1, x1 - 0.05, deckY, back + 0.26, old);
  wood(BR.a[0] + 0.01, f, BR.a[2] + 0.01, BR.b[0] - 0.01, f + 0.16, BR.a[2] + 0.17, old, 0.01);
  wood(BR.a[0] + 0.01, f, bzf - 0.16, BR.b[0] - 0.01, f + 0.16, bzf, timber, 0.01);
  wood(x0 + 0.05, f, inner - 0.25, x1 - 0.05, deckY, inner - 0.09, old);
  const lowY = cy - radius - 0.13 * k; //
  for (const x of sx) {
    wood(x - 0.1, f, back + 0.26, x + 0.1, deckY, BR.a[2] + 0.01, old);
    for (let i = 0, n = 2; i < n; i++) {
      const h = (lowY - (f + 0.16)) / n,
        y = f + 0.16 + i * h;
      if (i % 2) wood(x - 0.2, y, bzf - 0.5, x + 0.2, y + h - 0.003, bzf - 0.01, shade(timber, 0.9), 0.01);
      else
        for (const d of [-0.1, 0.1]) wood(x + d - 0.08, y, inner - 0.2, x + d + 0.08, y + h - 0.003, bzf, timber, 0.01);
    }
    //
    const rs = radius - 0.012,
      zs0 = cz - 0.3 * k,
      zs1 = bzf - 0.005,
      sec = [
        [zs0, lowY],
        [zs1, lowY],
      ];
    const yAt = (z) => cy - Math.sqrt(Math.max(0, rs * rs - (z - cz) ** 2));
    const zIn = Math.max(zs0, cz - Math.sqrt(rs * rs - (cy - (cy - 0.16)) ** 2));
    sec.push([zs1, Math.min(btop, yAt(zs1))]);
    for (let i = 1; i <= 8; i++) {
      const z = lerp(zs1, zIn, i / 8);
      sec.push([z, Math.min(i < 3 ? btop : 9, yAt(z) + 0.004)]);
    }
    if (zIn > zs0) sec.push([zs0, cy - 0.16]);
    M.bare(g, shade(fresh, 0.85 + R() * 0.15), 1, 90 + Math.round((x * 7) & 31));
    extrudeX(g, sec, x - 0.11, x + 0.11, 0);
    if (lod < 2) {
      //
      iron(0.85);
      const zz = bzf - 0.008;
      bx(g, x - 0.04, lowY - 0.16, bzf - 0.016, x + 0.04, lowY + 0.08, bzf - 0.006, 0);
      nut(g, [x, lowY - 0.1, zz], [0, 0, 1], 0.012);
      nut(g, [x, lowY + 0.04, zz], [0, 0, 1], 0.016);
    }
  }
  //
  const m0 = sx[0] + 0.2,
    m1 = sx[1] - 0.2;
  wood(
    BR.a[0] + 0.02,
    f + 0.16,
    BR.a[2] + 0.01,
    BR.b[0] - 0.02,
    cy - radius - 0.02,
    BR.a[2] + 0.12,
    shade(old, 0.8),
    0.005,
    0,
  );
  if (lod === 2) wood(m0, f + 0.16, BR.a[2] + 0.1, m1, cy - radius - 0.02, bzf - 0.04, timber, 0);
  else
    crate(g, m0 + 0.06, m1 - 0.1, f, cy - radius - 0.08, BR.a[2] + 0.12, bzf - 0.05, R, { tone: [0.74, 0.66, 0.55] });
  wood(m0 + 0.02, cy - radius - 0.08, BR.a[2] + 0.2, m1 - 0.04, cy - radius - 0.02, bzf - 0.1, old);
  //
  const r = radius - 0.012,
    cx = (a[0] + b[0]) / 2,
    sg = lod === 2 ? 20 : lod ? 26 : 44;
  //
  const hB = r,
    e0 = -L / 2,
    e1 = L / 2,
    dA = 0.78 * r;
  const head = (e, d, rr, t, sgn) => [rr * Math.sin(t), e + sgn * d * Math.cos(t)];
  g.at(cx, cy, cz, () => {
    const n = lod ? 4 : 10,
      A = [],
      Bh = [];
    A.push([0, e0 - dA]);
    for (let i = 1; i <= n; i++) A.push(head(e0, dA, r, ((i / n) * PI) / 2, -1));
    for (let i = n; i >= 1; i--) Bh.push(head(e1, hB, r, ((i / n) * PI) / 2, 1));
    Bh.push([0, e1 + hB]);
    tank(0.95);
    latheX(g, [...A, ...Bh], sg);
    if (lod === 2) return;
    const cut = [e0 + 0.03, e0 + L * 0.36, e0 + L * 0.69, e1 - 0.03];
    //
    tank(1.12);
    for (const [i, o] of cut.entries()) {
      const w = 0.035,
        rr = r + 0.006;
      latheX(
        g,
        [
          [r - 0.002, o - w - 0.004, 1],
          [rr, o - w, 1],
          [rr, o + w, 1],
          [r - 0.002, o + w + 0.004, 1],
        ],
        sg,
      );
      if (!lod)
        for (const d of [-0.018, 0.018])
          for (let j = 0; j < 34; j++) {
            const t = ((j + (d > 0 ? 0.5 : 0) + i * 0.2) / 34) * TAU;
            rivet(g, [o + d, Math.cos(t) * rr, Math.sin(t) * rr], [0, Math.cos(t), Math.sin(t)], 0.011);
          }
    }
    //
    for (let i = 0; i < 3; i++) {
      const t = [0.95, 1.45, 1.1][i]; //
      g.push(xfRX(t));
      tank(1.08);
      bx(g, cut[i] + 0.037, r - 0.012, -0.04, cut[i + 1] - 0.037, r + 0.004, 0.04, 0);
      g.pop();
      if (!lod)
        for (const d of [-0.022, 0.022])
          for (let o = cut[i] + 0.07; o < cut[i + 1] - 0.05; o += 0.06) {
            const tt = t + d / r;
            rivet(
              g,
              [o, Math.cos(tt) * (r + 0.004), Math.sin(tt) * (r + 0.004)],
              [0, Math.cos(tt), Math.sin(tt)],
              0.01,
            );
          }
    }
    //
    const hn = 0.075 * k,
      hf = 0.125 * k,
      hx = e0 - dA;
    tank(1.05);
    latheX(
      g,
      [
        [0, hx - 0.065],
        [hf - 0.006, hx - 0.065, 1],
        [hf, hx - 0.058, 1],
        [hf, hx - 0.025, 1],
        [hn, hx - 0.022, 1],
        [hn, hx + 0.05],
      ],
      24,
    );
    latheX(
      g,
      [
        [hn, hx - 0.012],
        [hn + 0.035, hx - 0.004],
        [hn + 0.06, hx + 0.022],
        [hn + 0.065, hx + 0.05],
      ],
      24,
    );
    for (let i = 0; i < 8; i++) {
      const t = (i / 8) * TAU + 0.2;
      nut(g, [hx - 0.065, Math.cos(t) * (hf - 0.024), Math.sin(t) * (hf - 0.024)], [-1, 0, 0], 0.012, false);
    }
    //
    for (const x of sx) {
      const o = x - cx;
      iron(0.45, 0);
      latheX(
        g,
        [
          [r - 0.004, o - 0.03, 1],
          [r + 0.009, o - 0.027, 1],
          [r + 0.009, o + 0.027, 1],
          [r - 0.004, o + 0.03, 1],
        ],
        sg,
      );
    }
    //
    g.push(xfMul(xfT(e0 + 0.2 * k, 0, 0), xfRX(-0.95)));
    tank(1.0);
    g.lathe(
      [
        [0.17, r - 0.07],
        [0.15, r - 0.005, 1],
        [0.15, r + 0.03, 1],
        [0.17, r + 0.035, 1],
        [0.17, r + 0.06, 1],
        [0.13, r + 0.065],
        [0.07, r + 0.085],
        [0, r + 0.09],
      ],
      28,
      { sx: 1.2 },
    );
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * TAU;
      nut(g, [Math.cos(t) * 0.18, r + 0.06, Math.sin(t) * 0.15], [0, 1, 0], 0.011, false);
    }
    g.pop();
    for (const o of [0.25 * L, -0.05 * L])
      g.at(o, 0, 0, () => {
        g.push(xfRX(-0.7));
        tank(1.05);
        g.cyl(0.05, r - 0.03, r + 0.1, 14);
        g.cyl(0.085, r + 0.09, r + 0.125, 16);
        wood(-0.06, r + 0.125, -0.06, 0.06, r + 0.15, 0.06, fresh, 0.004); //
        g.pop();
      });
  });
  //
  if (lod < 2)
    for (const x of sx) {
      iron(0.95);
      bx(g, x - 0.03, f + 0.05, inner - 0.011, x + 0.03, cy, inner + 0.002, 0);
      wood(x - 0.06, deckY, inner - 0.2, x + 0.06, cy - 0.2, inner - 0.015, old);
    }
  //
  const gz0 = back + 0.1,
    gz1 = inner - 0.08,
    gy = Math.max(deckY + 0.5, cy + 0.22);
  crate(g, x0 + 0.08, X(0.47), deckY, gy, gz0, gz1 - 0.03, R, { tone: [1, 0.9, 0.74] });
  crate(g, X(0.49), x1 - 0.1, deckY, gy - 0.1, gz0, gz1 - 0.06, R, { tone: [0.92, 0.83, 0.7] });
  wood(X(0.5), gy - 0.1, gz0, x1 - 0.12, gy, gz1 - 0.08, old);
  for (const u of [0.25, 0.75]) wood(X(u) - 0.06, gy, gz0, X(u) + 0.06, gy + 0.07, gz1, old);
  const pr = 0.062,
    gw = gz1 - gz0;
  const rows = lod === 2 ? [] : lod ? [3, 2, 1] : [4, 3, 2, 1],
    rr = lod ? 0.085 : pr,
    zm = (gz0 + gz1) / 2;
  if (lod === 2) {
    tank(1.2);
    bx(g, x0 + 0.1, gy + 0.07, gz0 + 0.05, x1 - 0.15, gy + 0.38, gz1 - 0.05, 0);
  }
  rows.forEach((n, j) => {
    for (let i = 0; i < n; i++) {
      const nr = Math.min(rr, gw / (rows[0] * 2)),
        z = zm + (i - (n - 1) / 2) * nr * 2.02,
        y = gy + 0.07 + nr + j * nr * 1.75,
        pa = x0 + 0.12 + R() * 0.15,
        pb = x1 - 0.12 - R() * 0.1;
      g.at(pa, y, z, () => {
        g.m(MAT.PAINT, 5, 50 + j * 5 + i).tint(shade([0.3, 0.3, 0.3], 0.85 + R() * 0.3));
        latheX(
          g,
          lod
            ? [
                [0, 0],
                [nr, 0, 1],
                [nr, pb - pa, 1],
                [0, pb - pa],
              ]
            : [
                [nr * 0.78, 0.2],
                [nr * 0.78, 0, 1],
                [nr, 0, 1],
                [nr, 0.09, 1],
                [nr * 0.93, 0.1],
                [nr * 0.93, pb - pa, 1],
                [0, pb - pa],
              ],
          12,
        );
        if (!lod) {
          g.m(MAT.SOOT, 0).tint(1, 1, 1);
          latheX(
            g,
            [
              [0, 0.15],
              [nr * 0.8, 0.15],
            ],
            8,
          );
        }
      });
    }
  });
  if (lod < 2) {
    iron(0.9);
    for (const u of [0.25, 0.75]) {
      const t = gy + 0.07 + (lod ? 0.085 * 5.5 : pr * 7.25) + 0.005,
        w0 = lod ? 0.085 * 3 : pr * 4;
      g.tube(
        [
          [X(u), gy + 0.07, zm - w0],
          [X(u), gy + 0.07 + (t - gy - 0.07) * 0.25, zm - w0],
          [X(u), t - 0.1, zm - w0 * 0.5],
          [X(u), t, zm],
          [X(u), t - 0.1, zm + w0 * 0.5],
          [X(u), gy + 0.07 + (t - gy - 0.07) * 0.25, zm + w0],
          [X(u), gy + 0.07, zm + w0],
        ],
        0.012,
        4,
      );
    }
    //
    cloth(g, 5, [0.9, 0.9, 0.9]);
    g.a2 = [0, 0];
    const ccx = x1 - 0.07,
      ccy = Math.max(cy + 0.55, 2.6),
      ccz = 0.55;
    for (let i = 0; i < (lod ? 1 : 4); i++)
      g.tube(
        Array.from({ length: 14 }, (_, j) => {
          const t = (j / 14) * TAU;
          return [
            ccx - i * 0.018 + 0.01 * Math.sin(t * 2),
            ccy - 0.02 - i * 0.012 + (0.2 - i * 0.01) * Math.cos(t) - 0.1,
            ccz + (0.13 + i * 0.008) * Math.sin(t) * (0.75 - 0.25 * Math.cos(t)),
          ];
        }),
        lod ? 0.03 : 0.014,
        5,
        { closed: true },
      );
    iron(0.8);
    g.rod([x1, ccy + 0.05, ccz], [ccx - 0.1, ccy + 0.08, ccz], 0.015, 6);
  }
  //
  const h = O.y1 - O.y0;
  if (O.lead > 0.05 && lod < 2) {
    cloth(g, 5, [1, 1, 1]);
    g.a2 = [0, 0];
    const len = h * O.lead,
      n = Math.max(2, Math.round(len / 0.32));
    g.rod([O.xb, O.y1, O.z], [O.xb, O.y1 - len, O.z], 0.01, 5);
    for (let i = 1; i <= n; i++) {
      const y = O.y1 - (len * i) / n + 0.03;
      g.tube(
        [
          [O.xb - 0.01, y, O.z],
          [fx + 0.02, y + 0.01, O.z + 0.005],
          [fx + 0.13, y, fz],
          [fx + 0.13, y - 0.01, fz - 0.14],
          [fx - 0.01, y - 0.015, fz - 0.14],
        ],
        0.01,
        4,
        { caps: false },
      );
    }
  }
}
export function machineryLoad(g, c) {
  if (haveCovers) return heroMachinery(g, c);
  const R = rng(88),
    f = c.fy;
  const O = g.flap || flapShape();
  //
  skids(g, -2.75, -0.85, f, 0.8);
  machine(g, -2.7, -0.9, f + 0.12, 1.15, 1.2);
  crate(g, -2.7, -0.9, f + 0.12, f + 1.35, -1.2, 1.2, R, { slat: true, tone: [0.92, 0.83, 0.7] });
  M.iron(g, 1, [0.8, 0.75, 0.7]);
  for (const x of [-1.3, -2.3])
    chain(
      g,
      [
        [x, f - 0.15, -1.47],
        [x, f + 1.37, -1.22],
        [x, f + 1.37, 1.22],
        [x, f - 0.15, 1.47],
      ],
      0.09,
      0.01,
    );
  //
  const B = flapBodies(O),
    ra = Math.max(-12.15, Math.min(-11.75, B.open - 0.85)),
    rb = O.xb + 0.9,
    rt = O.y1 + 0.42;
  //
  const fa = rb + 0.42,
    fb = -3.15,
    mid = lerp(fa, fb, 0.45);
  const H1 = (x) => 2.95 + 0.38 * sm(mid - 0.6, mid + 0.35, x) + 0.06 * Math.sin(x * 1.3);
  const core = (a, b, y, w, R2) => {
    crate(g, a, b, f, y, -w, w, R2, { tone: [0.62, 0.56, 0.48] });
  };
  core(fa + 0.3, mid - 0.4, 2.55, 0.9, R);
  core(mid + 0.3, fb - 0.3, 2.9, 0.9, R);
  core(mid - 0.5, mid + 0.4, 2.5, 0.88, R);
  const t1 = [];
  for (let x = fa + 0.9; x < fb - 0.5; x += 1.05 + R() * 0.75) t1.push(x);
  tarp(g, {
    xa: fa,
    xb: fb,
    hw: 1.13,
    floor: f,
    top: H1,
    ties: t1,
    seed: 3,
    col: [1, 0.97, 0.93],
    round: 0.4,
    crown: 0.16,
    amp: 0.14,
    sag: 0.06,
    guy: 0.25,
    give: 0.08,
    crisp: 1,
    dens: 0.85,
    hem: (x, s) => f + 0.16 + 0.12 * vn(x * 0.8, s * 3),
  });
  (g.deck ||= []).push([fa, fb, 1.1]);
  const side = O.z + 0.04,
    x0 = B.open - 0.2,
    x1 = O.xb + 0.22,
    cutX = O.xb + 0.2;
  const ceil = O.y1 + 0.1;
  cargoBay(g, x0, x1, f, ceil, O, R, side);
  if (x0 - 0.1 > ra + 0.4) core(ra + 0.35, x0 - 0.08, O.y1 - 0.45, side - 0.35, R);
  if (rb - 0.3 > x1 + 0.15) core(x1 + 0.08, rb - 0.35, O.y1 - 0.5, side - 0.35, R);
  //
  const W = O.xb - O.xa,
    inBay = (x) => 1 - clamp(Math.max(x0 + 0.35 - x, x - x1 + 0.35, 0) / 1.2, 0, 1);
  const H2 = (x) =>
    lerp(O.y1 + 0.1, rt, inBay(x)) +
    0.08 * sm(O.xa - 0.6, O.xa + 0.7, x) * sm(O.xb + 0.4, O.xb - 0.8, x) +
    0.03 * Math.sin(x * 1.7);
  tarp(g, {
    xa: ra,
    xb: rb,
    hw: side,
    floor: f,
    top: H2,
    ties: [B.open - 0.45, O.xa + 0.22 * W, O.xa + 0.72 * W, cutX + 0.45],
    seed: 9,
    col: [0.93, 0.93, 0.92],
    round: 0.36,
    crown: 0.12,
    amp: 0.14,
    tuck: 0.05,
    sag: 0.04,
    guy: 0.2,
    give: 0.04,
    crisp: 1.2,
    dens: 0.85,
    rest: (x, z) => ceil + 0.08 - 0.5 * Math.max(0, x0 - 0.1 - x, x - x1 - 0.1) - 0.3 * Math.max(0, Math.abs(z) - 0.8),
    open: { xa: B.open, xb: cutX, y1: O.y1, z: O.z, fa: O.xa, cut: O.y1 + 0.12 },
    hem: (x, s) => f + 0.14 + 0.1 * vn(x, s + 7),
  });
  (g.deck ||= []).push([ra, rb, 1.2], [-2.75, -0.85, 1.15]);
}

//
export function sackLoad(g, c) {
  if (haveCovers) return heroSacks(g, c, sack);
  const R = rng(31),
    f = c.fy,
    col = [1, 0.95, 0.88];
  const xa = -10.6,
    xb = -1.3;
  const H = (x) => 3.3 - 0.45 * sm(-8.8, -10.6, x) - 0.3 * sm(-2.6, -1.3, x) + 0.05 * Math.sin(x * 1.3);
  //
  cloth(g, 4, [0.45, 0.43, 0.4]);
  bx(g, xa + 0.5, f, -0.95, xb - 0.5, 2.2, 0.95, 0);
  if (g.lod < 2)
    for (const s of [-1, 1])
      for (let r = 0; r < 1; r++)
        for (let x = xa + 0.7; x < xb - 0.6; x += 0.75 + R() * 0.15)
          if (R() < 0.8) sack(g, [x, f + 0.11, s * 0.98], 0.4, 0.13, 0.2, (R() - 0.5) * 0.12, R, col, 1);
  const ties = [xa + 0.9, -8.3, -6.9, -5.9, -4.2, -2.9, xb - 0.8];
  tarp(g, {
    xa,
    xb,
    hw: 1.14,
    floor: f,
    top: H,
    ties,
    seed: 5,
    col: [0.95, 0.97, 0.95],
    round: 0.5,
    crown: 0.2,
    amp: 0.12,
    sag: 0.02,
    dens: 1.25,
    give: 0.11,
    guy: 0.3,
    hem: (x, s) => f + 0.12 + 0.2 * vn(x * 0.9, s + 1),
    bumps: (x, v) => {
      const row = Math.floor(v / 0.55),
        u = x / 0.85 + row * 0.5,
        w = v / 0.55;
      return 0.05 * Math.sin((u - Math.floor(u)) * PI) * Math.sin((w - Math.floor(w)) * PI);
    },
  });
  (g.deck ||= []).push([xa, xb, 1.15], [-11.7, -10.8, 1.25]);
  //
  if (g.lod < 2)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < (r < 3 ? 5 : 3); k++)
        sack(
          g,
          [
            -11.25 + (r % 2) * 0.05 + (R() - 0.5) * 0.1,
            f + 0.11 + r * 0.225,
            (k - (r < 3 ? 2 : 1)) * 0.52 + (R() - 0.5) * 0.05,
          ],
          0.42,
          0.14,
          0.26,
          (R() - 0.5) * 0.25,
          R,
          col,
          1 - r / 3,
        );
  else {
    cloth(g, 4, col);
    bx(g, -11.65, f, -1.25, -10.85, f + 0.8, 1.25, 0);
  }
  cloth(g, 5, [1, 1, 1]);
  for (const x of [-11.45, -11.05])
    g.tube(
      roundPath(
        [
          [x, f - 0.15, -1.47],
          [x, f + 0.66, -1.33],
          [x, f + 0.92, -0.74],
          [x, f + 0.92, 0.74],
          [x, f + 0.66, 1.33],
          [x, f - 0.15, 1.47],
        ],
        0.1,
        3,
      ),
      0.013,
      5,
    );
}
