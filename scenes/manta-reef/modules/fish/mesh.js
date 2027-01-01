export const PART = { BODY: 0, EYE: 1, CAUDAL: 2, DORSAL: 3, ANAL: 4, PECT: 5, PELVIC: 6 };

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function curve(pts) {
  const n = pts.length;
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const d = [],
    m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) * 0.5;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i],
      b = m[i + 1] / d[i],
      s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i],
      t = (x - xs[i]) / h,
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
}

class Builder {
  constructor() {
    this.v = [];
    this.i = [];
    this.n = 0;
  }
  vert(p, uv, c, e) {
    this.v.push(p[0], p[1], p[2], 0, 0, 0, uv[0], uv[1], c[0], c[1], c[2], c[3], e[0], e[1], e[2], e[3]);
    return this.n++;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }
}

function knotScale(knots) {
  return (u) => {
    if (u <= knots[0][0]) return knots[0][1];
    for (let i = 0; i < knots.length - 1; i++) {
      const [u0, s0] = knots[i],
        [u1, s1] = knots[i + 1];
      if (u <= u1) return mix(s0, s1, sstep(u0, u1, u));
    }
    return knots[knots.length - 1][1];
  };
}
function measureBody(surf, sp) {
  const L = sp.bodyLen,
    gill = sp.gill ? sp.gill.u : 0.25;
  const ring = (u) => {
    let ymin = 1e9,
      ymax = -1e9,
      xmax = 0;
    for (let j = 0; j < 64; j++) {
      const p = surf(u, (j / 64) * TAU);
      ymin = Math.min(ymin, p[1]);
      ymax = Math.max(ymax, p[1]);
      xmax = Math.max(xmax, Math.abs(p[0]));
    }
    return { d: (ymax - ymin) / L, w: (2 * xmax) / L };
  };
  const r = { depth: 0, uD: 0.4, width: 0, uW: 0.4, pedD: 1e9, pedW: 1e9, uPD: 0.9, uPW: 0.9 };
  for (let i = 0; i <= 100; i++) {
    const u = i / 100,
      m = ring(u);
    if (u >= gill && m.d > r.depth) {
      r.depth = m.d;
      r.uD = u;
    }
    if (m.w > r.width) {
      r.width = m.w;
      r.uW = u;
    }
    if (u > 0.75 && u < 0.97) {
      if (m.d < r.pedD) {
        r.pedD = m.d;
        r.uPD = u;
      }
      if (m.w < r.pedW) {
        r.pedW = m.w;
        r.uPW = u;
      }
    }
  }
  r.head = ring(sp.eye.u).d;
  return r;
}

function bodySurface(sp) {
  if (!sp.fit) return rawBodySurface(sp, null);
  if (sp._fitSurf) return sp._fitSurf;
  const f = sp.fit;
  let dK = null,
    wK = null;
  const sd = { head: 1, depth: 1, ped: 1 },
    sw = { width: 1, ped: 1 };
  let bs = rawBodySurface(sp, null);
  for (let it = 0; it < 6; it++) {
    const m = measureBody(bs.surf, sp);
    sd.head *= f.head / m.head;
    sd.depth *= f.depth / m.depth;
    sd.ped *= f.pedD / m.pedD;
    sw.width *= f.width / m.width;
    sw.ped *= f.pedW / m.pedW;
    const uE = sp.eye.u,
      uD = Math.max(m.uD, uE + 0.08),
      uW = Math.max(m.uW, 0.2);
    dK = knotScale([
      [uE, sd.head],
      [uD, sd.depth],
      [Math.max(m.uPD, uD + 0.2), sd.ped],
    ]);
    wK = knotScale([
      [uW, sw.width],
      [Math.max(m.uPW, uW + 0.2), sw.ped],
    ]);
    bs = rawBodySurface(sp, { d: dK, w: wK });
  }
  Object.defineProperty(sp, '_fitSurf', { value: bs, enumerable: false });
  return bs;
}

function rawBodySurface(sp, scale) {
  const top0 = curve(sp.top),
    bot0 = curve(sp.bot),
    wid0 = curve(sp.wid);
  const keel = sp.keel ? curve(sp.keel) : () => 0;
  let top = top0,
    bot = bot0,
    wid = wid0;
  if (scale) {
    top = (u) => {
      const t = top0(u),
        b = bot0(u),
        c = (t + b) * 0.5;
      return c + (t - c) * scale.d(u);
    };
    bot = (u) => {
      const t = top0(u),
        b = bot0(u),
        c = (t + b) * 0.5;
      return c + (b - c) * scale.d(u);
    };
    wid = (u) => wid0(u) * scale.w(u);
  }
  const L = sp.bodyLen,
    z0 = 0.5;
  const nTop = sp.nTop || 2.2,
    nBot = sp.nBot || 2.0;
  const egg = sp.egg || 0;
  const surf = (u, th) => {
    const yt = top(u),
      yb = bot(u),
      w = wid(u);
    const yc = (yt + yb) * 0.5 + (sp.mid || 0) * (yt - yb);
    const c = Math.cos(th),
      s = Math.sin(th);
    const upper = c >= 0;
    const n = mix(nBot, nTop, sstep(-0.35, 0.35, c));
    const e = 2 / n;
    let x = w * Math.sign(s) * Math.pow(Math.abs(s), e);
    let y = upper ? (yt - yc) * Math.pow(Math.abs(c), e) : (yc - yb) * Math.pow(Math.abs(c), e);
    const hN = c;
    x *= 1 - egg * hN;
    const k = keel(u);
    if (k > 0) x *= 1 + k * Math.exp(-(c * c) / 0.02);
    let z = z0 - u * L;
    x *= 1 - 0.85 * sstep(0.93, 1.0, u);
    let px = x,
      py = yc + (upper ? y : -y),
      pz = z;
    if (sp.gill) {
      const g = sp.gill;
      const side = Math.abs(s);
      const gu = g.u + g.bulge * (1 - c * c) - (g.slant || 0) * c;
      const du = u - gu;
      const vert = sstep(g.lo ?? -0.85, (g.lo ?? -0.85) + 0.3, c) * (1 - sstep((g.hi ?? 0.75) - 0.3, g.hi ?? 0.75, c));
      const plate = du < 0 ? Math.exp(-(du * du) / (g.w * g.w * 6)) : Math.exp(-(du * du) / (g.w * g.w * 0.15));
      const relief = g.amp * plate * vert * side;
      px += Math.sign(s) * relief * w;
    }
    if (sp.mouth) {
      const m = sp.mouth;
      const my = m.y;
      const d = c - my - (m.slope || 0) * u;
      const along = 1 - sstep(m.len * 0.6, m.len, u);
      const notch = Math.exp(-(d * d) / 0.004) * along * m.depth;
      px *= 1 - notch;
    }
    return [px, py, pz];
  };
  return { surf, top, bot, wid, L, z0 };
}

function sampleU(n, bias) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = bias ?? 0.35;
    out.push(mix(t, 0.5 - 0.5 * Math.cos(Math.PI * t), a));
  }
  return out;
}

function buildBody(B, sp, bs, lod) {
  const nu = lod.bodyU,
    nv = lod.bodyV;
  const us = sampleU(nu, 0.45);
  const ids = [];
  for (let i = 0; i <= nu; i++) {
    const u = us[i];
    const row = [];
    for (let j = 0; j <= nv; j++) {
      const t0 = (j / nv) * TAU;
      const th = t0 - (sp.ridgeBias ?? 0.35) * Math.sin(2 * t0) * 0.5;
      const p = bs.surf(u, th);
      row.push(B.vert(p, [u, th / TAU], [Math.sin(th), Math.cos(th), 0], [PART.BODY, 0, 0, 0]));
    }
    ids.push(row);
  }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = ids[i][j],
        b = ids[i][j + 1],
        c = ids[i + 1][j + 1],
        d = ids[i + 1][j];
      B.quad(a, b, c, d);
    }
  return ids;
}

function membrane(B, na, nb, fn, part, side, opts = {}) {
  const ids = [];
  for (let i = 0; i <= na; i++) {
    const a = i / na;
    const row = [];
    for (let j = 0; j <= nb; j++) {
      const b = j / nb;
      const p = fn(a, b);
      const ray = a * (opts.rays || 12);
      row.push(
        B.vert(
          p,
          [a, b],
          [ray, opts.soft ?? 1, opts.aux ? opts.aux(a, b) : 0, 1],
          [part, Math.pow(b, opts.flexPow || 1.3) * (opts.flexScale ? opts.flexScale(a) : 1), side, opts.w ?? 0],
        ),
      );
    }
    ids.push(row);
  }
  for (let i = 0; i < na; i++)
    for (let j = 0; j < nb; j++) {
      const a = ids[i][j],
        b = ids[i + 1][j],
        c = ids[i + 1][j + 1],
        d = ids[i][j + 1];
      if (opts.flip) B.quad(a, d, c, b);
      else B.quad(a, b, c, d);
    }
  return ids;
}

function buildCaudal(B, sp, bs, lod) {
  const cf = sp.caudal;
  const zp = bs.z0 - bs.L;
  const yt = bs.top(1),
    yb = bs.bot(1);
  const yc = (yt + yb) * 0.5,
    hp = (yt - yb) * 0.5;
  const len = cf.len,
    span = cf.span;
  const edge = curve(cf.edge);
  const yEdge = cf.yEdge ? curve(cf.yEdge) : (s) => s;
  const na = lod.finA * 2,
    nb = lod.finB;
  const fn = (a, b) => {
    const s = a * 2 - 1;
    const as = Math.abs(s);
    let L = len * edge(as);
    if (cf.scallop && lod.detail) L *= 1 - cf.scallop * (0.5 + 0.5 * Math.cos(a * TAU * (cf.rays || 16) * 0.5)) * 0.5;
    const yTip = yc + Math.sign(s) * span * yEdge(as) * (s > 0 ? (cf.upper ?? 1) : (cf.lower ?? 1));
    const yRoot = yc + s * hp * 0.92;
    const bow = (cf.bow || 0) * Math.sin(Math.PI * b) * as * as;
    const bb = b;
    let y = mix(yRoot, yTip, Math.pow(bb, cf.spreadPow || 0.85)) + Math.sign(s) * bow * span;
    if (cf.lyre) y -= Math.sign(s) * cf.lyre * span * Math.pow(as, 6) * bb * bb;
    const z = zp + hp * 0.6 - (L + hp * 0.6) * bb;
    const x = (cf.camber || 0) * Math.sin(Math.PI * b) * (1 - as);
    return [x, y, z];
  };
  membrane(B, na, nb, fn, PART.CAUDAL, 0, { rays: cf.rays || 18, flexPow: 1.2, soft: cf.soft ?? 1 });
}

function buildMedian(B, sp, bs, lod, f, dir, part) {
  const h = curve(f.h);
  const na = Math.max(3, Math.round(lod.finA * (f.seg || 1))),
    nb = Math.max(1, Math.round(lod.finB * 0.75));
  const fn = (a, b) => {
    const u = mix(f.u0, f.u1, a);
    const yb = dir > 0 ? bs.top(u) : bs.bot(u);
    const zb = bs.z0 - u * bs.L;
    let H = h(a) * (sp.finScale ?? 0.95);
    if (f.round) {
      const lead = dir < 0 ? 0.35 : 0.08;
      H *= 0.25 + 0.75 * Math.sin((Math.PI / 2) * clamp(a / lead, 0, 1));
      const rd = Math.min(0.5, f.round * 1.4),
        t = clamp((a - (1 - rd)) / rd, 0, 1);
      H *= Math.sqrt(Math.max(0, 1 - t * t)) * 0.9 + 0.1 * (1 - t);
    }
    if (f.spines && lod.detail) {
      const sm = f.spineMask ? f.spineMask(a) : 1;
      const saw = Math.abs(((a * f.spines) % 1) - 0.5) * 2;
      H *= 1 - (f.notch || 0.15) * 0.45 * sm * (1 - saw) * (1 - saw);
    }
    const tilt = mix(f.tilt0 ?? 0.3, f.tilt1 ?? 0.9, a) + (f.round ? 0.08 : 0);
    const len = H * b;
    const bend = (f.curl || (f.round ? 0.15 : 0)) * b * b;
    const ang = tilt + bend;
    const y = yb - dir * (f.sink ?? (sp.hero ? 0.02 : 0.006)) + dir * len * Math.cos(ang);
    const z = zb - len * Math.sin(ang);
    return [0, y, z];
  };
  membrane(B, na, nb, fn, part, 0, { rays: f.rays || f.spines || 14, flexPow: 1.4, soft: f.soft ?? 1, w: dir });
}

function buildPaired(B, sp, bs, lod, f, part) {
  for (const side of [1, -1]) {
    const na = Math.max(3, Math.round(lod.finA * 0.6)),
      nb = Math.max(1, Math.round(lod.finB * 0.8));
    const base = pairedBase(sp, bs, f, side);
    const shape = curve(f.shape);
    const fn = (a, b) => {
      const r = f.len * shape(a) * (1 - 0.25 * a * a) * b;
      const ang = mix(f.a0, f.a1, a * 0.92);
      const out = Math.sin(f.open),
        back = Math.cos(f.open);
      const ca = Math.cos(ang),
        sa = Math.sin(ang);
      let dx = side * out * ca,
        dz = -back * ca,
        dy = -sa;
      const along = (a - 0.5) * f.baseLen;
      let px = base[0] + dx * r + side * (f.baseTilt || 0) * along;
      let py = base[1] + dy * r - along;
      let pz = base[2] + dz * r + (f.baseSlant || 0) * along;
      px += side * (f.cup || 0) * Math.sin(Math.PI * a) * b * f.len;
      return [px, py, pz];
    };
    membrane(B, na, nb, fn, part, side, { rays: f.rays || 12, flexPow: 1.2, soft: f.soft ?? 1, flip: side < 0 });
  }
}

export function pairedBase(sp, bs, f, side) {
  const th = f.th;
  const p = bs.surf(f.u, side > 0 ? th : TAU - th);
  return [p[0] * (f.inset ?? 0.97), p[1], p[2]];
}

function buildEyes(B, sp, bs, lod) {
  const e = sp.eye;
  const nr = lod.eyeR,
    ns = lod.eyeS;
  for (const side of [1, -1]) {
    const th = side > 0 ? e.th : TAU - e.th;
    const c = bs.surf(e.u, th);
    const p1 = bs.surf(e.u + 0.01, th),
      p2 = bs.surf(e.u, th + 0.02 * side);
    const du = [p1[0] - c[0], p1[1] - c[1], p1[2] - c[2]],
      dv = [p2[0] - c[0], p2[1] - c[1], p2[2] - c[2]];
    let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
    let l = Math.hypot(...n);
    n = n.map((v) => v / l);
    if (n[0] * side < 0) n = n.map((v) => -v);
    n = [n[0] + 0, n[1] + (e.up || 0), n[2] + (e.fwd || 0.15)];
    l = Math.hypot(...n);
    n = n.map((v) => v / l);
    let t1 = [-n[2], 0, n[0]];
    l = Math.hypot(...t1);
    t1 = t1.map((v) => v / l);
    const t2 = [n[1] * t1[2] - n[2] * t1[1], n[2] * t1[0] - n[0] * t1[2], n[0] * t1[1] - n[1] * t1[0]];
    const R = e.r,
      bulge = (e.bulge ?? 0.45) * 0.8;
    const ctr = [
      c[0] - n[0] * R * (1 - bulge) * 0.9,
      c[1] - n[1] * R * (1 - bulge) * 0.9,
      c[2] - n[2] * R * (1 - bulge) * 0.9,
    ];
    const ids = [];
    const maxA = e.cover || 1.25;
    for (let i = 0; i <= nr; i++) {
      const ra = (i / nr) * maxA;
      const row = [];
      for (let j = 0; j <= ns; j++) {
        const ph = (j / ns) * TAU;
        const sx = Math.sin(ra) * Math.cos(ph),
          sy = Math.sin(ra) * Math.sin(ph),
          sz = Math.cos(ra);
        const flat = 1 - (e.flat || 0.2) * sz * sz;
        const p = [0, 1, 2].map((k) => ctr[k] + (t1[k] * sx + t2[k] * sy + n[k] * sz * flat) * R);
        row.push(B.vert(p, [sx / Math.sin(maxA), sy / Math.sin(maxA)], [sx, sy, sz, 1], [PART.EYE, 0, side, i / nr]));
      }
      ids.push(row);
    }
    for (let i = 0; i < nr; i++)
      for (let j = 0; j < ns; j++) {
        const a = ids[i][j],
          b = ids[i][j + 1],
          cc = ids[i + 1][j + 1],
          d = ids[i + 1][j];
        B.quad(a, d, cc, b);
      }
  }
}

function computeNormals(B) {
  const v = B.v,
    F = 16;
  const acc = new Float32Array(B.n * 3);
  for (let t = 0; t < B.i.length; t += 3) {
    const a = B.i[t] * F,
      b = B.i[t + 1] * F,
      c = B.i[t + 2] * F;
    const e1 = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]],
      e2 = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const o of [B.i[t], B.i[t + 1], B.i[t + 2]]) {
      acc[o * 3] += n[0];
      acc[o * 3 + 1] += n[1];
      acc[o * 3 + 2] += n[2];
    }
  }
  const key = (o) =>
    `${Math.round(v[o * F] * 1e5)},${Math.round(v[o * F + 1] * 1e5)},${Math.round(v[o * F + 2] * 1e5)},${v[o * F + 12]}`;
  const groups = new Map();
  for (let k = 0; k < B.n; k++) {
    if (v[k * F + 12] !== PART.BODY && v[k * F + 12] !== PART.EYE) continue;
    const kk = key(k);
    let g = groups.get(kk);
    if (!g) groups.set(kk, (g = []));
    g.push(k);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    let x = 0,
      y = 0,
      z = 0;
    for (const k of g) {
      x += acc[k * 3];
      y += acc[k * 3 + 1];
      z += acc[k * 3 + 2];
    }
    for (const k of g) {
      acc[k * 3] = x;
      acc[k * 3 + 1] = y;
      acc[k * 3 + 2] = z;
    }
  }
  for (let k = 0; k < B.n; k++) {
    let x = acc[k * 3],
      y = acc[k * 3 + 1],
      z = acc[k * 3 + 2];
    const l = Math.hypot(x, y, z) || 1;
    v[k * F + 3] = x / l;
    v[k * F + 4] = y / l;
    v[k * F + 5] = z / l;
  }
}

export const LODS = [
  { bodyU: 34, bodyV: 22, finA: 12, finB: 5, eyeR: 5, eyeS: 16, detail: true, paired: true },
  { bodyU: 22, bodyV: 18, finA: 8, finB: 3, eyeR: 3, eyeS: 10, detail: false, paired: true },
  { bodyU: 10, bodyV: 8, finA: 5, finB: 1, eyeR: 0, eyeS: 0, detail: false, paired: true },
  { bodyU: 6, bodyV: 8, finA: 3, finB: 1, eyeR: 0, eyeS: 0, detail: false, paired: false },
];

export function buildFish(sp, lodIndex) {
  const lod =
    sp.hero && lodIndex === 0
      ? { bodyU: 48, bodyV: 32, finA: 14, finB: 6, eyeR: 5, eyeS: 18, detail: true, paired: true }
      : LODS[lodIndex];
  const B = new Builder();
  const bs = bodySurface(sp);
  buildBody(B, sp, bs, lod);
  const bodyIndexCount = B.i.length;
  if (lod.eyeR > 0) buildEyes(B, sp, bs, lod);
  const eyeEnd = B.i.length;
  buildCaudal(B, sp, bs, lod);
  for (const f of sp.dorsal || []) buildMedian(B, sp, bs, lod, f, 1, PART.DORSAL);
  for (const f of sp.anal || []) buildMedian(B, sp, bs, lod, f, -1, PART.ANAL);
  if (lod.paired) {
    if (sp.pect) buildPaired(B, sp, bs, lod, sp.pect, PART.PECT);
    if (sp.pelvic) buildPaired(B, sp, bs, lod, sp.pelvic, PART.PELVIC);
  }
  computeNormals(B);
  return {
    vertices: new Float32Array(B.v),
    indices: B.n > 65535 ? new Uint32Array(B.i) : new Uint16Array(B.i),
    indexCount: B.i.length,
    bodyIndexCount,
    opaqueIndexCount: eyeEnd,
    vertexCount: B.n,
    info: fishInfo(sp, bs),
  };
}

export function fishInfo(sp, bs = bodySurface(sp)) {
  const pb = sp.pect ? pairedBase(sp, bs, sp.pect, 1) : [0, 0, 0];
  const vb = sp.pelvic ? pairedBase(sp, bs, sp.pelvic, 1) : [0, 0, 0];
  const e = sp.eye;
  const ec = bs.surf(e.u, e.th);
  let hd = 0,
    hw = 0,
    cy = 0;
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const d = (bs.top(u) - bs.bot(u)) * 0.5;
    if (d > hd) {
      hd = d;
      cy = (bs.top(u) + bs.bot(u)) * 0.5;
    }
    hw = Math.max(hw, bs.wid(u));
  }
  return {
    pectBase: pb,
    pelvicBase: vb,
    eye: ec,
    eyeR: e.r,
    gillU: sp.gill ? sp.gill.u : 0.25,
    peduncleZ: bs.z0 - bs.L,
    bodyLen: bs.L,
    halfDepth: hd,
    halfWidth: hw,
    centerY: cy,
    pectLen: sp.pect ? sp.pect.len : 0,
  };
}
