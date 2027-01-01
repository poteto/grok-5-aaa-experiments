import { MAT, SHAPE, CL, sub, mul, mad, dot, cross, len, nrm, mix, clamp, UP, noise1, rng } from './kit.js';
function offsetPoly(poly, d) {
  const n = poly.length,
    out = [];
  for (let i = 0; i < n; i++) {
    const a = poly[(i + n - 1) % n],
      b = poly[i],
      c = poly[(i + 1) % n];
    const e0 = nrm2([b[0] - a[0], b[1] - a[1]]),
      e1 = nrm2([c[0] - b[0], c[1] - b[1]]);
    const n0 = [e0[1], -e0[0]],
      n1 = [e1[1], -e1[0]];
    const k = 1 / Math.max(0.45, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
    out.push([b[0] + (n0[0] + n1[0]) * k * d, b[1] + (n0[1] + n1[1]) * k * d]);
  }
  return out;
}
const nrm2 = (v) => {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
};
const area = (p) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i],
      r = p[(i + 1) % p.length];
    a += q[0] * r[1] - r[0] * q[1];
  }
  return a / 2;
};
export function prism(
  W,
  {
    o,
    U,
    V,
    poly,
    top,
    batter = 1 / 10,
    embed = 1.3,
    course = 0.42,
    coping = 0.3,
    relief = true,
    water = -1e4,
    key = 'bridge',
    minDepth = 0.6,
    noCoping = false,
    skip = null,
    s,
    depth = 0,
    keep,
    weeps = 0,
    stains = [],
    calm = 0,
    rough = 0,
  },
) {
  const site = W.site,
    R = W.R;
  if (area(poly) < 0) poly = poly.slice().reverse();
  const wp = (q, y) => [o[0] + U[0] * q[0] + V[0] * q[1], y, o[2] + U[2] * q[0] + V[2] * q[1]];
  const sure = key === 'bridge',
    low = (x, z) => (sure ? site.gLow(x, z) : site.gh(x, z));
  const gAt = (q) => {
    const p = wp(q, 0);
    return low(p[0], p[2]);
  };
  let bottom = top - (depth || minDepth);
  for (let it = 0; it < (depth ? 0 : 3); it++) {
    const fp = offsetPoly(poly, (top - bottom) * batter);
    let lo = 1e9;
    for (let i = 0; i < fp.length; i++)
      for (let t = 0; t < 1; t += 0.2) {
        const a = fp[i],
          b = fp[(i + 1) % fp.length];
        lo = Math.min(lo, gAt([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]));
      }
    bottom = Math.min(top - minDepth, lo - embed);
    if (top - bottom > 18) {
      bottom = top - 18;
      break;
    }
  }
  const seed = R();
  const capH = noCoping ? 0 : coping;
  const y0 = top - capH;
  s ??= W.sAt(o);
  const so = { course, water, R, s, keep, sure, weeps, calm, rough, dress: sure || String(key).startsWith('portal') };
  for (const q of stains) {
    const p = wp(q.at, top);
    (W.stains ||= []).push({ p, w: q.w || 0.6, len: q.len || 4, rust: q.rust, k: q.k ?? 0.9 });
  }
  if (!noCoping) {
    const cp = offsetPoly(poly, 0.06);
    const core = offsetPoly(poly, 0.04);
    body(W, key, core, top - 0.012, y0, 0, wp, water, -course, seed, 0);
    cap(W, key, core, top - 0.012, wp, water, seed, course);
    cap(W, key, core, y0, wp, water, seed, course, true);
    layFace(W, cp, top, so, wp, { only: capH, depth: 0.6, proj: 0.03, long: 2.0 });
  } else cap(W, key, poly, top, wp, water, seed, course);
  body(
    W,
    key,
    poly,
    y0 + (noCoping ? 0 : 0.01),
    bottom,
    batter,
    wp,
    water,
    course,
    seed,
    rough ? [2, rough] : relief === 1 || relief === true ? 1 : 0,
  );
  if (relief) layFace(W, poly, y0, { ...so, quoinOnly: relief === 2 }, wp, { batter, bottom, skip });
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  for (const q of poly) {
    u0 = Math.min(u0, q[0]);
    u1 = Math.max(u1, q[0]);
    v0 = Math.min(v0, q[1]);
    v1 = Math.max(v1, q[1]);
  }
  W.solidsBoxes.push({
    c: wp([(u0 + u1) / 2, (v0 + v1) / 2], (top + bottom) / 2),
    U,
    V,
    hu: (u1 - u0) / 2,
    hv: (v1 - v0) / 2,
    hh: (top - bottom) / 2,
  });
  const L = Math.max(u1 - u0, v1 - v0),
    Wd = Math.min(u1 - u0, v1 - v0),
    nSeg = Math.max(1, Math.ceil(L / Math.max(Wd, 1)));
  for (let i = 0; i < nSeg; i++) {
    const t = (i + 0.5) / nSeg,
      q = u1 - u0 > v1 - v0 ? [u0 + (u1 - u0) * t, (v0 + v1) / 2] : [(u0 + u1) / 2, v0 + (v1 - v0) * t];
    const p = wp(q, top);
    W.solids.push(p[0], top, p[2], Math.max(0.6, Wd / 2));
  }
  return { top, bottom };
}
function body(W, key, poly, ya, yb, batter, wp, water, course, seed, rel) {
  const head = Array.isArray(rel) ? rel[1] : ya;
  if (Array.isArray(rel)) rel = rel[0];
  const M = W.mesh(key, 0, true),
    site = W.site;
  let acc = seed * 10;
  const rows = Math.max(1, Math.ceil((ya - yb) / 1.0));
  const rings = [];
  for (let r = 0; r <= rows; r++) {
    const y = ya + ((yb - ya) * r) / rows;
    rings.push({ y, p: offsetPoly(poly, (ya - y) * batter) });
  }
  const cc = poly.reduce((a, q) => [a[0] + q[0] / poly.length, a[1] + q[1] / poly.length], [0, 0]);
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length,
      L = Math.hypot(poly[j][0] - poly[i][0], poly[j][1] - poly[i][1]);
    const cols = Math.max(1, Math.ceil(L / 1.2));
    const grid = [];
    const e = sub(wp(poly[j], 0), wp(poly[i], 0)),
      mid = mix(wp(poly[i], 0), wp(poly[j], 0), 0.5);
    let out = nrm([-e[2], 0, e[0]]);
    if (dot(out, sub(mid, wp(cc, 0))) < 0) out = mul(out, -1);
    const n = nrm([out[0], batter, out[2]]);
    const pa = wp(rings[rows].p[i], 0),
      pb = wp(rings[rows].p[j], 0),
      L2 = len(sub(pb, pa));
    for (let r = 0; r <= rows; r++) {
      const rg = rings[r],
        A = wp(rg.p[i], rg.y),
        B = wp(rg.p[j], rg.y),
        ln = len(sub(B, A));
      for (let c = 0; c <= cols; c++) {
        const p = mix(A, B, c / cols),
          g = site.gh(p[0] + out[0] * 0.3, p[2] + out[2] * 0.3);
        const hag = p[1] - g;
        grid.push(
          M.vert(
            p,
            n,
            acc + (c / cols - 0.5) * ln + L2 / 2,
            head - rg.y,
            [MAT.MASONRY, hag, Math.min(60, p[1] - water), course],
            [seed, 0.6 + 0.4 * clamp(hag / 1.2), rel],
          ),
        );
      }
    }
    emitGrid(M, grid, rows, cols, out);
    acc += L2 + 3.1;
  }
}
export function emitGrid(M, grid, rows, cols, out) {
  const P = (k) => [M.v[k * 16], M.v[k * 16 + 1], M.v[k * 16 + 2]];
  const a = grid[0],
    b = grid[1],
    c = grid[cols + 1];
  const flip = dot(cross(sub(P(c), P(a)), sub(P(b), P(a))), out) < 0;
  for (let r = 0; r < rows; r++)
    for (let c2 = 0; c2 < cols; c2++) {
      const i0 = grid[r * (cols + 1) + c2],
        i1 = grid[r * (cols + 1) + c2 + 1],
        i2 = grid[(r + 1) * (cols + 1) + c2],
        i3 = grid[(r + 1) * (cols + 1) + c2 + 1];
      if (flip) M.quad(i0, i1, i3, i2);
      else M.quad(i0, i2, i3, i1);
    }
}
function cap(W, key, poly, y, wp, water, seed, course, down = false) {
  const M = W.mesh(key, 0, true),
    n = [0, down ? -1 : 1, 0];
  const P = poly.map((q) => wp(q, y));
  const pts = P.map((p) => p);
  let ax = [1, 0, 0],
    best = 0;
  for (let i = 0; i < P.length; i++) {
    const e = sub(P[(i + 1) % P.length], P[i]),
      l = len(e);
    if (l > best + 1e-3) {
      best = l;
      ax = mul(e, 1 / l);
    }
  }
  M.face(
    pts,
    n,
    P.map((p) => [p[0] * ax[0] + p[2] * ax[2], p[2] * ax[0] - p[0] * ax[2]]),
    [MAT.MASONRY, 5, Math.min(60, y - water), -course],
    [seed, 1, 0],
  );
}
function ashlar(p, head, coping, yc) {
  const Q = rng(Math.floor(p.seed * 1e6) + 5),
    u = Q();
  p.rough = 1;
  p.below = head;
  p.wear = coping ? 0.6 : 1;
  p.tone = coping ? 0.8 + 0.3 * u : (0.7 + 0.75 * u) * (0.85 + 0.3 * noise1(yc * 1.9 + 3));
}
export function layFace(
  W,
  poly,
  ya,
  o,
  wp,
  { batter = 0, bottom = ya - 1, only = 0, depth = 0.45, proj = 0.06, long = 1, skip } = {},
) {
  const R = o.R || W.R,
    site = W.site,
    n = poly.length,
    gp = 0.022;
  let draws = null;
  const cc = poly.reduce((a, q) => [a[0] + q[0] / n, a[1] + q[1] / n], [0, 0]);
  let y = ya,
    row = 0;
  const yEnd = only ? ya - only : bottom;
  const put = (A, ax, out, up, t, l, yc, h, scale = 1) => {
    const R = draws || o.R || W.R;
    const lift = yc - A[1];
    const a = mad(mad([A[0], yc, A[2]], ax, t + gp), out, -lift * batter);
    let g = 1e9;
    for (let k = 0; k <= 3 && g > yc + h / 2 - 1; k++) {
      const m = mad(a, ax, (l * k) / 3);
      g = Math.min(g, site.gh(m[0] + out[0] * 0.2, m[2] + out[2] * 0.2));
    }
    if (o.sure && yc - h / 2 < g + 1)
      for (const k of [0.15, 0.85]) {
        const m = mad(mad(a, ax, l * k), out, 0.2);
        g = Math.min(g, site.gLow(m[0], m[2]));
      }
    if (yc + h / 2 < g - 0.1) return;
    const cm = o.calm ? 0.55 : 1;
    const pr = only ? 0.04 : (proj + 0.03) * R.r(0.1, 2.0) * scale * cm;
    const jit = nrm(
        mad(mad(ax, UP, R.s((only ? 0.006 : 0.035 * cm) / Math.max(l, 0.6))), out, R.s(only ? 0.006 : 0.05 * cm)),
      ),
      jg = o.calm ? gp * 0.6 : gp;
    W.part(
      SHAPE.BLOCK,
      MAT.STONE,
      mad(a, out, pr - depth / 2),
      jit,
      up,
      l - 2 * jg,
      h / 2 - (only ? 0.004 : jg),
      depth / 2,
      {
        cl: CL.DETAIL,
        keep: o.keep,
        flex: null,
        s: o.s,
        gnd: g,
        water: o.water,
        below: only ? undefined : ya,
        wear: only ? 0.3 : R.r(0.7, 1),
        shadow: false,
        tone: R.r(0.82, 1.12) * (0.92 + 0.16 * noise1(yc * 1.7)),
      },
    );
    {
      const b = W.parts[W.parts.length - 1];
      if (o.dress) {
        b.out = out;
        b.coping = !!only;
      }
    }
    if (o.rough) ashlar(W.parts[W.parts.length - 1], o.rough, only, yc);
  };
  while (y > yEnd + 0.05) {
    const grow = 1 + 0.45 * clamp((ya - y) / 5);
    const h = only || o.course * grow * R.r(0.6, 1.45);
    const ym = y - h / 2,
      ring = offsetPoly(poly, (ya - ym) * batter);
    for (let i = 0; i < n; i++) {
      if (skip && skip(i)) continue;
      const j = (i + 1) % n,
        A = wp(ring[i], ym),
        B = wp(ring[j], ym);
      const L = len(sub(B, A));
      if (L < 0.2) continue;
      const ax = nrm(sub(B, A));
      let out = [-ax[2], 0, ax[0]];
      if (dot(out, sub(mix(A, B, 0.5), wp(cc, ym))) < 0) out = mul(out, -1);
      const up = nrm(mad(UP, out, -batter));
      const odd = (row + i) & 1;
      let t = 0,
        end = L;
      if (L >= 1.3) {
        const lip = o.calm ? 0.02 : 0.05;
        const tuck = o.calm ? 0.02 : 0.05;
        t = odd ? -lip : depth - tuck;
        end = odd ? L + lip : L - depth + tuck;
      }
      let first = true;
      while (t < end - 0.08) {
        let l = h * R.r(1.2, 2.8) * long;
        if (first && odd && !only) l = h * 1.9 + 0.2;
        if (end - (t + l) < h * 1.1) l = end - t;
        const edge = first || t + l >= end - 1e-6;
        const weep = !only && o.weeps && !edge && (row === 3 || row === 7) && l > 0.5 && R() < o.weeps;
        if (weep) {
          const c0 = mad(mad([A[0], ym, A[2]], ax, t + 0.09), out, 0.01);
          W.part(SHAPE.BLOCK, MAT.HOLE, c0, ax, UP, 0.16, Math.min(0.13, h / 2 - 0.03), 0.03, {
            cl: CL.MID,
            flex: null,
            s: o.s,
            shadow: false,
            weep: 1,
            gnd: ym - 5,
          });
          (W.stains ||= []).push({
            p: mad(c0, ax, 0.09),
            w: R.r(0.3, 0.5),
            len: R.r(2.2, 4.5),
            k: R.r(0.7, 1),
            far: 1,
          });
          t += 0.18;
          l -= 0.18;
        }
        if (!o.quoinOnly || only || edge || R() < 0.12) {
          if (!only && !edge && h > 0.42 && R() < 0.3) {
            const n0 = W.parts.length;
            const k = R.r(0.4, 0.6);
            put(A, ax, out, up, t, l, y - (h * k) / 2, h * k, 0.6);
            const m = l * R.r(0.35, 0.65);
            if (l > 0.9) {
              put(A, ax, out, up, t, m, y - (h * (1 + k)) / 2, h * (1 - k));
              put(A, ax, out, up, t + m, l - m, y - (h * (1 + k)) / 2, h * (1 - k));
            } else put(A, ax, out, up, t, l, y - (h * (1 + k)) / 2, h * (1 - k));
            if (o.rough) {
              const first1 = W.parts[n0];
              W.parts.length = n0;
              if (first1) {
                const held = W.R;
                draws = W.R = rng(Math.floor(first1.seed * 1e6));
                put(A, ax, out, up, t, l, ym, h);
                draws = null;
                W.R = held;
              }
            }
          } else put(A, ax, out, up, t, l, only ? ym + 0.008 : ym, h, edge ? 1.2 : 1);
        }
        t += l;
        first = false;
      }
    }
    y -= h;
    row++;
    if (only) break;
  }
}
