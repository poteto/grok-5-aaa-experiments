//
//
//
import { wildSite, seamDist } from '../forest/chasm-wild-site.js';
import { standAt } from '../forest/chasm-wild.js';
import { clamp, sat, mix, ss, vn, fbm, rng, gauss } from '../forest/snoise.js';
import { Mesh } from './shapes.js';
import { WPAL } from './wear/index.js';
import { benchCover } from './chasm-wild-bench.js';

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

const bez = (a, b, c, t) => {
  const u = 1 - t;
  return [0, 1, 2].map((i) => u * u * a[i] + 2 * u * t * b[i] + t * t * c[i]);
};
const Z3 = [0, 0, 0];

//
function dome(
  m,
  R,
  c,
  rx,
  ry,
  rz,
  S,
  rings,
  { part = 0, rnd = 0.5, ao0 = 0.25, ao1 = 0.9, flex = 0, lump = 0.25, ctr },
) {
  const ph = R() * 6.28,
    edge = Array.from({ length: S }, () => 1 + (R() - 0.5) * 2 * lump);
  const N = (p, n) => (ctr ? nrm(add(n, nrm(sub(p, ctr)), 0.8)) : n);
  const top = [c[0], c[1] + ry, c[2]],
    t0 = m.vert(top, Z3, N(top, [0, 1, 0]), flex, ao1, part, rnd);
  let prev = -1;
  for (let k = 1; k <= rings; k++) {
    const f = k / rings,
      a = f * 1.75,
      base = m.n;
    for (let j = 0; j < S; j++) {
      const an = ph + (j / S) * 6.2832,
        e = edge[j] * (0.9 + 0.2 * R()),
        ca = Math.cos(an),
        sa = Math.sin(an),
        h = Math.sin(a);
      const p = [c[0] + ca * rx * h * e, c[1] + ry * Math.cos(a) * (0.85 + 0.3 * R()), c[2] + sa * rz * h * e];
      m.vert(
        p,
        Z3,
        N(p, nrm([ca * h, Math.cos(a) + 0.1, sa * h])),
        flex,
        mix(ao1, ao0, f),
        part,
        sat(rnd + (R() - 0.5) * 0.5),
      );
    }
    for (let j = 0; j < S; j++) {
      const j1 = (j + 1) % S;
      if (k === 1) m.tri(t0, base + j1, base + j);
      else m.i.push(prev + j, prev + j1, base + j1, prev + j, base + j1, base + j);
    }
    prev = base;
  }
}

//
function moss(seed, lod) {
  const R = rng(seed * 7 + 1),
    m = new Mesh(),
    n = [9, 7, 5][lod];
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28,
      d = i ? 0.5 + 1.3 * R() : 0,
      r = (i ? 0.45 + 0.5 * R() : 0.95) * (lod === 2 ? 1.2 : 1);
    dome(
      m,
      R,
      [Math.cos(a) * d, -0.08, Math.sin(a) * d * 0.8],
      r * 1.15,
      r * (0.16 + 0.14 * R()),
      r,
      [8, 7, 5][lod],
      [3, 2, 2][lod],
      { part: R() < 0.3 ? 1 : 0, rnd: R(), ao0: 0.3, ao1: 0.95, flex: 0.3, lump: 0.3 },
    );
  }
  return m;
}

//
function thicket(seed, lod, o = {}) {
  const R = rng(seed * 13 + 5),
    m = new Mesh(),
    crowns = o.crowns || 3,
    tall = o.tall || 1.8,
    wide = o.wide || 1.5;
  const S = [7, 6, 5][lod],
    rings = [3, 2, 2][lod],
    leaves = [160, 110, 24][lod],
    lk = [0.8, 1.05, 1.9][lod];
  for (let c = 0; c < crowns; c++) {
    const a = c * 2.4 + R(),
      d = c ? wide * (0.5 + 0.4 * R()) : 0,
      k = c ? 0.55 + 0.35 * R() : 1,
      cx = Math.cos(a) * d,
      cz = Math.sin(a) * d;
    const H = tall * k * (0.85 + 0.3 * R()),
      W = wide * 0.62 * k,
      tone = R(),
      part = R() < 0.3 ? 1 : 0,
      ctr = [cx, H * 0.25, cz];
    m.stem = [cx, cz, tone];
    const lobes = lod === 2 ? 3 : 6;
    for (let l = 0; l < lobes; l++) {
      const b = l * 2.4 + R() * 1.2,
        u = l / lobes,
        e = l ? W * (0.45 + 0.3 * R()) : 0,
        y = H * (l ? 0.25 + 0.35 * (1 - u) * R() + 0.1 : 0.5);
      const p = [cx + Math.cos(b) * e, y, cz + Math.sin(b) * e],
        r = W * (l ? 0.5 + 0.2 * R() : 0.7) * (lod === 2 ? 1.15 : 1);
      const lp = R() < 0.2 ? 1 - part : part,
        lt = sat(tone * 0.6 + R() * 0.4);
      const core = lod === 2 ? 0.75 : 0.55;
      dome(m, R, p, r * core, Math.max(r * core, (H * 0.3 * core) / 0.8), r * core, S, rings, {
        part: lp,
        rnd: lt,
        ao0: 0.1,
        ao1: 0.5,
        flex: 0.35,
        lump: 0.4,
        ctr,
      });
      //
      const nl = Math.ceil(leaves / lobes);
      for (let i = 0; i < nl; i++) {
        const an = R() * 6.28,
          el = -0.2 + 1.6 * R(),
          dir = [Math.cos(an) * Math.cos(el), Math.sin(el), Math.sin(an) * Math.cos(el)];
        const rr = 0.45 + 0.45 * R(),
          q = add(p, [dir[0] * r * rr, dir[1] * Math.max(r * 0.9, H * 0.36) * rr, dir[2] * r * rr]);
        const dd = nrm(add(dir, [gauss(R) * 0.6, 0.3 + gauss(R) * 0.4, gauss(R) * 0.6])),
          len = (0.16 + 0.12 * R()) * lk * (wide / 1.5);
        const out = nrm(sub(q, ctr));
        m.leaf(q, dd, len, len * 0.4, [gauss(R), 1, gauss(R)], {
          part: lp,
          rnd: sat(lt + (R() - 0.5) * 0.4),
          flex: 0.5,
          ao: clamp(0.2 + 0.5 * (q[1] / H) + 0.6 * (rr - 0.45) + 0.2 * R(), 0.2, 1),
          n: nrm(add(out, dir, 0.8)),
          simple: lod === 2,
        });
      }
    }
    if (lod < 2)
      for (let i = 0; i < 4; i++) {
        const b = R() * 6.28;
        m.strip(
          [cx, -0.2, cz],
          [cx + Math.cos(b) * W * 0.2, H * 0.3, cz + Math.sin(b) * W * 0.2],
          [cx + Math.cos(b) * W * 0.6, H * 0.6, cz + Math.sin(b) * W * 0.6],
          0.03,
          2,
          { part: 2, rnd: tone, ao: () => 0.3, flex: () => 0.1 },
        );
      }
  }
  return m;
}

//
function fern(seed, lod) {
  const R = rng(seed * 5 + 3),
    m = new Mesh(),
    n = [14, 11, 8][lod],
    sg = [4, 3, 2][lod];
  for (let c = 0; c < 3; c++) {
    const a0 = c * 2.1 + R(),
      d = c ? 0.8 : 0,
      cx = Math.cos(a0) * d,
      cz = Math.sin(a0) * d,
      k = c ? 0.7 + 0.3 * R() : 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + R() * 0.5,
        L = (0.8 + 0.5 * R()) * k,
        ca = Math.cos(a),
        sa = Math.sin(a),
        rise = 0.5 + 0.6 * R(),
        tone = R(),
        part = R() < 0.2 ? 1 : 0;
      const p0 = [cx, -0.05, cz],
        p1 = [cx + ca * L * 0.3, L * rise * 1.2, cz + sa * L * 0.3],
        p2 = [cx + ca * L, L * rise * 0.45, cz + sa * L];
      m.stem = [cx, cz, tone];
      const side = nrm([-sa, (R() - 0.5) * 0.6, ca]),
        w = [0.1, 0.11, 0.14][lod] * k;
      let prev = -1;
      for (let s = 0; s <= sg; s++) {
        const t = s / sg,
          p = bez(p0, p1, p2, t),
          hw = w * Math.sin(Math.PI * Math.min(0.97, 0.12 + t * 0.88)),
          nn = nrm([ca * 0.6, 1, sa * 0.6]),
          ao = 0.25 + 0.75 * Math.min(1, t * 1.6);
        const v = m.vert(
          p,
          side.map((x) => -x * hw),
          nn,
          0.2 + 0.5 * t,
          ao,
          part,
          tone,
        );
        m.vert(
          p,
          side.map((x) => x * hw),
          nn,
          0.2 + 0.5 * t,
          ao,
          part,
          tone,
        );
        if (s) m.i.push(prev, prev + 1, v + 1, prev, v + 1, v);
        prev = v;
      }
    }
  }
  return m;
}

//
const mat = (seed, lod) => thicket(seed, lod, { crowns: 4, tall: 0.8, wide: 1.8 });

const TW = [0.09, 0.07, 0.055];
//
const PAL = {
  //
  cwmoss: [[0.05, 0.047, 0.026], [0.036, 0.037, 0.022], [0.058, 0.048, 0.028], [0.04, 0.04, 0.025], TW, TW],
  cwfern: [[0.065, 0.08, 0.036], [0.045, 0.07, 0.034], [0.1, 0.08, 0.044], [0.055, 0.075, 0.037], TW, TW],
  cwwet: [[0.085, 0.1, 0.04], [0.055, 0.082, 0.038], [0.12, 0.11, 0.045], [0.068, 0.09, 0.04], TW, TW],
  cwred: [[0.13, 0.068, 0.042], [0.12, 0.088, 0.045], [0.115, 0.092, 0.046], [0.1, 0.095, 0.042], TW, TW],
  cwgold: [[0.155, 0.125, 0.055], [0.12, 0.112, 0.05], [0.14, 0.1, 0.048], [0.1, 0.105, 0.044], TW, TW],
  cwmat: [[0.14, 0.075, 0.042], [0.08, 0.092, 0.04], [0.14, 0.11, 0.05], [0.068, 0.086, 0.04], TW, TW],
};
const memo = new Map();
const once = (k, f) => {
  let v = memo.get(k);
  if (!v) memo.set(k, (v = f()));
  return v;
};

function kinds(K, KINDS) {
  if (K.cwmoss !== undefined) return;
  const def = (name, make, nv, tall, sh, o = {}) => {
    WPAL[name] = PAL[name];
    const k = {
      name,
      nv,
      make: (s, l) => once(name + s + l, () => make(s, Math.max(1, l))),
      lodD: [0, 90, 620],
      flex: 0.15,
      drape: 0.6,
      pal: name,
      mass: 1,
      tall,
      wear: 1,
      sh,
      i: KINDS.length,
      ...o,
    };
    KINDS.push(k);
    K[name] = k.i;
  };
  def('cwmoss', moss, 3, 0.4, [0.8, 0.6, 1.0, 0.03, 0.4], { drape: 1, flex: 0.02 });
  def('cwfern', fern, 2, 0.8, [0.7, 1.2, 1.15, 0.03, 0.8], { drape: 0.8, flex: 0.3 });
  def('cwwet', (s, l) => thicket(s, l), 3, 1.8, [1.1, 1.1, 1.15, 0.02, 1.8]);
  def('cwred', (s, l) => thicket(s, l, { tall: 1.6 }), 3, 1.6, [1.1, 1.1, 1.05, 0.01, 1.6]);
  def('cwgold', (s, l) => thicket(s, l, { tall: 2.6, wide: 1.4 }), 3, 2.6, [1.1, 1.1, 1.05, 0.01, 2.6], { drape: 0.4 });
  def('cwmat', mat, 3, 0.8, [0.9, 1.0, 1.05, 0.01, 0.8], { drape: 1 });
}

export function chasmCover(ctx, P, ST, K, KINDS) {
  try {
    return cover(ctx, P, ST, K, KINDS);
  } catch (e) {
    console.warn('chasm-wild cover:', e?.stack || e);
    ctx.chasmCover = { error: String(e) };
  }
}

function cover(ctx, P, ST, K, KINDS) {
  const S = wildSite(ctx);
  if (!S || !P?.data || !P.where) return;
  const t0 = performance.now(),
    T = ctx.terrain,
    C = S.C,
    H = S.H,
    R = rng(7717),
    src = P.data,
    out = [],
    where = [];
  const dense = +(ctx.param?.('cw.cover', 1) ?? 1);
  if (!(dense > 0)) return;
  kinds(K, KINDS);
  const st = { n: 0, hid: 0, moss: 0, fern: 0, wet: 0, scrub: 0, shelf: 0, stones: 0 };
  const own = S.works.footAt || (() => 0),
    prev = ctx.works?.footprintAt || (() => 0),
    footAt = (x, z) => Math.max(own(x, z), prev(x, z)),
    [ox, oy, oz] = S.o,
    F = S.F;
  //
  const wood = new Map(),
    key = (x, z) => (Math.floor(x / 4) + 2000) * 4000 + Math.floor(z / 4) + 2000;
  //
  for (const t of ctx.forest?.trees || []) {
    if (t.skip || !F.inside(t.x, t.z) || t.height < 4) continue;
    const r = t.height > 14 ? 4 : 0;
    for (let a = -r; a <= r; a += 4)
      for (let b = -r; b <= r; b += 4) {
        const k = key(t.x + a, t.z + b);
        wood.set(k, (wood.get(k) || 0) + (a || b ? 0.4 : 1));
      }
  }
  const woodAt = (x, z) => wood.get(key(x, z)) || 0;
  //
  for (let i = 0; i < P.n; i++) {
    const o = i * ST,
      x = src[o],
      z = src[o + 2];
    if (src[o + 3] <= 0 || !F.inside(x, z) || seamDist(x, z) < 3) continue;
    const w = S.water(x, z);
    if (
      own(x, z) > 0.4 ||
      (((w != null && w > src[o + 1] + 0.2) || Math.abs(src[o + 1] - H(x, z)) > 2.5) &&
        !S.seenEarly(x, src[o + 1], z, 3))
    ) {
      src[o + 1] -= 2000;
      src[o + 3] = 0;
      src[o + 5] = 0;
      st.hid++;
    }
  }
  //
  const G = { x: 0, y: 0, z: 0, gx: 0, gz: 0, sl: 0, s: 0, lat: 0, d: 0, rail: 0 };
  const ground = (x, z, maxSl = 1.2, e = 1.2) => {
    if (seamDist(x, z) < 3 || !F.inside(x, z)) return null;
    const y = H(x, z);
    if (S.seenEarly(x, y, z, 5)) return null;
    const w = S.water(x, z);
    if (w != null && w > y - 0.2) return null;
    if (footAt(x, z) > 0.25 || (S.creek && S.creekD(x, z) < 6)) return null;
    const t = S.track(x, z);
    if (t.d < (P.toe ?? 2.1) + 1.2 && y > t.y - 6) return null;
    if (t.s > C.s0 && t.s < C.s1 && t.d < 3.5 && y > t.y - 8) return null;
    const a = H(x + e, z),
      b = H(x - e, z),
      c = H(x, z + e),
      d = H(x, z - e);
    G.gx = (a - b) / (2 * e);
    G.gz = (c - d) / (2 * e);
    G.sl = Math.hypot(G.gx, G.gz);
    if (G.sl > maxSl) return null;
    G.x = x;
    G.z = z;
    G.y = y + Math.min(0, (a + b + c + d) / 4 - y) * 0.7;
    G.s = t.s;
    G.lat = t.lat;
    G.d = t.d;
    G.rail = t.y;
    return G;
  };
  const put = (name, sc, sy, tint, sink = 0.1, dark = 0, flag = 0) => {
    const k = K[name];
    if (k === undefined) return;
    const seed = (((R() * 5) | 0) + 0.3 + 0.6 * R()) / 5.77;
    out.push(
      G.x,
      G.y - sink * sc,
      G.z,
      sc,
      R() * 6.283,
      sy,
      seed,
      k * 4 + ((R() * KINDS[k].nv) | 0),
      G.gx,
      G.gz,
      clamp(tint, 0, 0.99) + 2 * flag,
      dark,
    );
    where.push(G.s, G.lat);
    st.n++;
  };
  //
  //
  const cushion = (sc, sy, tint, sink) => {
    if (K.cwmoss === undefined) return;
    put('cwmoss', sc * 0.55, sy * 0.6, tint / 0.6, sink);
    if (G.sl > 0.4 || tint > 0.3) {
      out.length -= 12;
      where.length -= 2;
      st.n--;
    } else st.moss++;
  };
  const stone = (b, sink = 0.4) => {
    const k = K.stone;
    if (k === undefined) return;
    out.push(
      G.x,
      G.y - b * sink,
      G.z,
      b * 1.25,
      R() * 6.283,
      b * 1.25 * (0.65 + 0.35 * R()),
      R(),
      k * 4 + ((R() * KINDS[k].nv) | 0),
      G.gx,
      G.gz,
      0.5 + 0.5 * R(),
      0,
    );
    where.push(G.s, G.lat);
    st.n++;
    st.stones++;
  };
  const flint = (x, z) => T.flintTopAt?.(x, z) != null;
  const seen = (x, y, z) => !S.seenEarly(x, y, z, 5) && S.wide.some((c) => S.px(c, x, y, z, 6, 1.15) > 0);
  const patch = (x, z, s, f = 12) => fbm(x / f + 0.6 * vn(x / 20, z / 20, s + 1), z / f, 2, s);
  //
  for (const f of S.falls) {
    const k = clamp(f.drop / 30, 0.5, 1),
      reach = 95 * k,
      step = 2.6 / Math.sqrt(dense);
    for (let z = f.foot[2] - reach * 0.7; z < f.foot[2] + reach * 1.3; z += step)
      for (let x = f.foot[0] - reach - f.halfWidth; x < f.foot[0] + reach + f.halfWidth; x += step) {
        const xx = x + R() * step,
          zz = z + R() * step,
          y = S.gAt(xx, zz),
          w = S.spray(xx, y, zz);
        if (w < 0.08 || S.shore(xx, zz) <= 0) continue;
        const n = patch(xx, zz, 801, 9);
        if (R() > w * ss(-0.5, 0.2, n) * 0.95) continue;
        if (!ground(xx, zz, 1.9, 1.5)) continue;
        const q = R(),
          flatK = 1 - ss(0.7, 1.8, G.sl),
          sc = 0.8 + 0.8 * R();
        cushion(sc * 1.1, sc * (0.8 + 0.6 * R()), R(), 0.12 + 0.1 * G.sl);
        if (q < 0.4 * flatK) {
          const s2 = 0.5 + 0.4 * R();
          put('cwfern', s2, s2, 0.5 + 0.5 * R(), 0.1);
          if (G.sl > 1.0) {
            out.length -= 12;
            where.length -= 2;
            st.n--;
          } else st.fern++;
        } else if (q > 1 - 0.5 * (0.3 + 0.7 * flatK) * ss(-0.4, 0.3, patch(xx, zz, 811, 14)) && woodAt(xx, zz) < 1.5) {
          const s2 = 0.45 + 0.5 * R() * w;
          put(patch(xx, zz, 813, 20) > 0.4 ? 'cwgold' : 'cwwet', s2, s2 * (0.8 + 0.4 * R()), 0.4 + 0.6 * R(), 0.2);
          if (G.sl > 1.3) {
            out.length -= 12;
            where.length -= 2;
            st.n--;
          } else st.wet++;
        }
      }
  }
  //
  for (let z = oz - 40; z < oz + 280; z += 3)
    for (const sd of [-1, 1]) {
      const x = S.riverX(z) + sd * (S.riverHalf(z) + R() * 22 - 4),
        y = S.gAt(x, z);
      if (S.scour(x, y, z) > 0.3 || patch(x, z, 821, 16) < -0.1 || R() > 0.7 * dense) continue;
      if (!ground(x, z, 1.3) || G.y - S.level(x, z) > 10 || !seen(x, y, z)) continue;
      const s2 = 0.8 + 0.8 * R(),
        q = R();
      if (q < 0.35) {
        cushion(s2, s2, R(), 0.1);
      } else if (q < 0.55) {
        put('cwfern', s2 * 0.65, s2 * 0.65, R());
        st.fern++;
      } else if (q < 0.85) {
        put(q < 0.72 ? 'cwwet' : 'cwgold', s2, s2, R(), 0.2);
        st.wet++;
      }
    }
  //
  const hue = (x, z) => patch(x, z, 831, 30) + (R() - 0.5) * 0.2;
  const pick = (v) => (v > 0.38 ? 'cwgold' : v > 0.12 ? 'cwred' : 'cwwet');
  const group = (x, z, n, big, kind, spread = 3) => {
    const tone = R();
    for (let i = 0; i < n; i++) {
      const px = x + (i ? gauss(R) * spread : 0),
        pz = z + (i ? gauss(R) * spread : 0);
      if (!ground(px, pz, 1.6, 1.5)) continue;
      const s2 = big * (i ? 0.5 + 0.5 * R() : 1),
        nm = i && R() < 0.3 ? 'cwmat' : kind;
      put(nm, s2 * (nm === 'cwmat' ? 1.3 : 1), s2 * (0.8 + 0.4 * R()), tone * 0.7 + R() * 0.3, 0.2, 0, 2);
      st.scrub++;
    }
  };
  const step = 5 / Math.sqrt(dense);
  for (let z = oz - 160; z < oz + 300; z += step)
    for (let x = ox - 120; x < ox + 300; x += step) {
      const xx = x + R() * step,
        zz = z + R() * step,
        u = R();
      if (seamDist(xx, zz) < 5) continue;
      const y = S.gAt(xx, zz);
      if (!seen(xx, y, zz)) continue;
      const wd = woodAt(xx, zz);
      if (wd > 1.2 || S.scour(xx, y, zz) > 0.3) continue;
      const t = S.track(xx, zz);
      if (t.s < C.s0 + 10 && t.d < 60 && y > t.y - 8) continue;
      if (t.lat < 0) continue; //
      if (S.kept(xx, zz, -2, true)) continue;
      //
      const n = patch(xx, zz, 841, 24),
        edge = 1 - Math.abs(standAt(xx, zz) - 0.5) * 2,
        rd = S.ravineD(xx, zz);
      if (rd < -2) continue;
      if (u > 0.95 * ss(-0.05, 0.4, n + 0.25 * edge + (rd < 12 ? 0.3 : 0)) * (flint(xx, zz) ? 0.4 : 1)) continue;
      if (!ground(xx, zz, 1.5, 1.5)) continue;
      const v = hue(xx, zz),
        s2 = (1.0 + 1.0 * R()) * mix(1, 0.6, ss(0.6, 1.2, G.sl));
      if (R() < 0.4) {
        put('cwmat', s2 * 1.5, s2 * 1.2, 0.6 - v, 0.15, 0, 2);
        st.scrub++;
      } else group(xx, zz, 2 + ((R() * 4) | 0), s2, rd < 12 && v < 0.3 ? 'cwwet' : pick(v), 3.5);
    }
  //
  {
    const R0 = C.ruin || { lat: 36, s0: 100, s1: 175 };
    for (let i = 0; i < 70 * dense; i++) {
      const u = R(),
        v = R(),
        p =
          i % 2
            ? S.at(mix(R0.s0 - 10, R0.s1 + 20, u), mix(R0.lat - 4, R0.lat + 28, v))
            : S.at(C.s1 + 30 * u, 18 + 66 * v);
      const x = p[0],
        z = p[2];
      if (patch(x, z, 845, 14) < -0.25 || S.ravineD(x, z) < -2 || woodAt(x, z) > 1.5 || !ground(x, z, 1.5, 1.5))
        continue;
      const h = hue(x, z);
      group(x, z, 2 + ((R() * 3) | 0), 0.9 + 0.8 * R(), h > 0.3 ? 'cwred' : 'cwwet', 3);
    }
  }
  //
  const shelf = (s0, s1, l0, l1, amt) => {
    for (let s = s0; s < s1; s += 1.6)
      for (let l = l0; l < l1; l += 1.6) {
        const p = S.at(s + R() * 1.6, l + R() * 1.6),
          x = p[0],
          z = p[2],
          d = Math.abs(l);
        if (d < 3.5 || seamDist(x, z) < 3 + 6 * R()) continue;
        const n = patch(x, z, 851, 7),
          v = hue(x, z);
        if (R() > amt * dense * ss(-0.45, 0.3, n) * ss(3.5, 7, d)) continue;
        if (!ground(x, z, 1.1, 0.8) || woodAt(x, z) > 1.5) continue;
        if (flint(x, z) && G.sl > 0.5) continue;
        //
        const cap = Math.min(3, 0.4 + 0.3 * (G.d - 3.5));
        const q = R(),
          s2 = 0.45 + 0.5 * R();
        if (q < 0.45) {
          put('cwmat', s2 * 1.1, Math.min(s2 * 1.2, cap / 0.8), 0.5 - v * 1.2, 0.1);
        } else if (q < 0.7) {
          const nm = pick(v),
            hh = nm === 'cwgold' ? 2.6 : 1.7,
            k2 = Math.min(s2 * 1.2, cap / hh);
          put(nm, k2 * 1.2, k2, R(), 0.15);
        } else if (q < 0.82) put('cwfern', s2 * 1.2, s2 * 1.2, R() * 0.6, 0.1);
        else if (q < 0.92) stone(0.15 + 0.4 * R() ** 2);
        else if (K.hummock !== undefined)
          put('hummock', 1 + 0.6 * R(), Math.min(cap, 0.5 + 0.4 * R()) / 0.55, R(), 0.04);
        st.shelf++;
      }
  };
  shelf(C.s1 - 30, C.s1 + 32, -50, 45, 0.4);
  //
  for (let i = 0; i < 30; i++) {
    const p = S.at(C.s1 - 30 + R() * 50, (R() < 0.6 ? 1 : -1) * (6 + R() * 30)),
      b = 0.35 + 0.5 * R();
    for (let j = 0; j < 6; j++)
      if (ground(p[0] + (j ? gauss(R) * 1.5 : 0), p[2] + (j ? gauss(R) * 1.5 : 0), 0.9, 0.8) && !flint(G.x, G.z))
        stone(j ? b * (0.25 + 0.4 * R()) : b);
  }
  //
  for (const [cx, cz, r, low = 1] of S.works.skirts || [])
    for (let i = 0; i < r * 9; i++) {
      const a = R() * 6.283,
        d = r * (0.7 + 0.8 * R()),
        x = cx + Math.cos(a) * d,
        z = cz + Math.sin(a) * d;
      if (patch(x, z, 861, 5) < -0.1 || !ground(x, z, 1.3, 0.8) || G.d < 6) continue;
      const s2 = (0.4 + 0.45 * R()) * low,
        q = R();
      if (q < 0.4) put('cwmat', s2 * 1.2, s2, R(), 0.1);
      else if (q < 0.85) put(q < 0.7 ? 'cwwet' : 'cwred', s2, s2 * 0.9, R(), 0.15);
      else stone(0.2 + 0.3 * R());
      st.shelf++;
    }
  try {
    st.bench = benchCover(ctx, S, P, K, KINDS, out, where, ST);
  } catch (e) {
    console.warn('chasm-wild bench:', e?.stack || e);
    st.bench = String(e);
  }
  insert(P, ST, out, where);
  st.ms = Math.round(performance.now() - t0);
  ctx.chasmCover = st;
  return st;
}

//
function insert(P, ST, out, where) {
  const n = where.length / 2;
  if (!n) return;
  const sets = P.sets,
    k0 = sets ? sets.kept : P.n,
    W = P.wear;
  if (W && W.a < k0) return;
  const data = new Float32Array((P.n + n) * ST),
    wh = new Float32Array((P.n + n) * 2);
  data.set(P.data.subarray(0, k0 * ST));
  data.set(out, k0 * ST);
  data.set(P.data.subarray(k0 * ST, P.n * ST), (k0 + n) * ST);
  wh.set(P.where.subarray(0, k0 * 2));
  wh.set(where, k0 * 2);
  wh.set(P.where.subarray(k0 * 2, P.n * 2), (k0 + n) * 2);
  P.data = data;
  P.where = wh;
  P.n += n;
  if (sets) P.sets = { ...sets, kept: k0 + n, split: sets.split + n };
  if (W) {
    const a = (W.a += n),
      b = (W.b += n),
      c = (W.c += n),
      bind = W.bind;
    W.skips = (Q, S_, NT) => {
      const u = [new Uint8Array(NT).fill(1), new Uint8Array(NT).fill(1)];
      for (let i = 0; i < Q.n; i++) {
        const t = Q.data[i * S_ + 7] * 3;
        for (let l = 0; l < 3; l++) {
          if (i < b || i >= c) u[0][t + l] = 0;
          if (i < a || i >= b) u[1][t + l] = 0;
        }
      }
      return u;
    };
    W.bind = (c2) => {
      const r = bind(c2);
      r.test = `\n  if (wvU.x > 0.5) { if (g.x >= ${a}u && g.x < ${b}u) { return; } } else if (g.x >= ${b}u && g.x < ${c}u) { return; }`;
      return r;
    };
  }
}
