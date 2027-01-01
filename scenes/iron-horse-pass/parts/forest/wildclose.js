//
//
//
import { clamp, sat, mix, ss, ih, vn, fbm, rng, Field, blur } from './snoise.js';

const SPI = { larch: 0, fir: 1, spruce: 2, pine: 3 };
const key8 = (i, j) => (i + 4096) * 8192 + j + 4096;

//
const surv = (x, hc, hi) => Math.exp(-Math.pow(x / hc, 5.5)) / (1 + Math.pow(Math.max(0, x - 1.3) / hi, 1.28));
function table(hc, hi, lo, top) {
  const n = 64,
    T = new Float32Array(n + 1),
    a0 = surv(lo, hc, hi),
    a1 = surv(top, hc, hi);
  for (let i = 0; i <= n; i++) {
    const want = a0 - (a0 - a1) * (i / n);
    let a = lo,
      b = top;
    for (let k = 0; k < 28; k++) {
      const m = 0.5 * (a + b);
      if (surv(m, hc, hi) > want) a = m;
      else b = m;
    }
    T[i] = 0.5 * (a + b);
  }
  return T;
}
//
const COH = [
  table(1.3, 3, 1.0, 1.38),
  table(1.1, 2.2, 0.8, 1.2),
  table(1.25, 0.5, 0.55, 1.32),
  table(0.74, 3, 0.52, 0.86),
  table(0.6, 2, 0.4, 0.72),
];
function cohortH(kind, u) {
  const T = COH[kind],
    f = clamp(u, 0, 0.9999) * 64,
    i = f | 0;
  return T[i] + (T[i + 1] - T[i]) * (f - i);
}
//
const nq = (u) => {
  u = clamp(u, 1e-3, 0.999);
  const t = Math.sqrt(-2 * Math.log(u < 0.5 ? u : 1 - u)),
    z = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t * t * t);
  return u < 0.5 ? -z : z;
};
const tied = (fam, u, rho) => 1 / (1 + Math.exp(-1.702 * (rho * nq(fam) + Math.sqrt(1 - rho * rho) * nq(u))));

//
const CK = { kind: 1, a: 0, b: 0, c: 0, core: 0 };
export function cohort(clump, x, y, z) {
  const age = fbm(x / 70 + 5.3, (z + 0.7 * y) / 70 - 2.1, 2, 3101) + 0.25 * vn(x / 24, z / 24, 3102);
  const k = clump(x, z, 18, 2100),
    a = age + 0.5 * (k.a - 0.5);
  CK.kind = a > 0.32 ? 0 : a > -0.05 ? 1 : a > -0.38 ? 2 : k.a < 0.12 ? 4 : 3;
  if (k.a > 0.86 && CK.kind < 2) CK.kind = 2;
  CK.a = k.b;
  CK.b = k.c;
  CK.c = k.d;
  CK.core = k.core;
  return CK;
}
export function cohortFactor(F, u, u2) {
  const dome = 0.92 + 0.14 * ss(0, 0.8, F.core);
  if (F.kind >= 3 && u2 < 0.08) return 1.0 + 0.12 * u;
  return cohortH(F.kind, tied(F.a, u, F.kind === 2 ? 0.4 : 0.7)) * dome;
}

//
export function closedForm(F, isL, h, r, r2, r3, out) {
  const pick = (list) => list[Math.min(list.length - 1, (r * list.length) | 0)];
  let cls, w;
  if (isL) {
    cls =
      F.kind >= 3 || h < 12
        ? pick(['young', 'mid', 'open', 'mid'])
        : F.kind === 0
          ? pick(['old', 'open', 'mid', 'sparse', 'mid'])
          : pick(['mid', 'open', 'mid', 'stand', 'old', 'sparse', 'edge', 'mid']);
    w = 0.94 + 0.18 * r2;
  } else if (F.kind === 0) {
    cls = pick(['old', 'old', 'open', 'mid', 'stand', 'mid', 'edge']);
    w = r2 < 0.6 ? 1.15 : 0.94 + 0.08 * r3;
  } else if (F.kind === 1) {
    cls = pick(['stand', 'mid', 'mid', 'open', 'stand', 'old']);
    w = F.b < 0.35 ? 0.92 + 0.1 * r2 : 1.05 + 0.1 * r2;
  } else if (F.kind === 2) {
    cls = h < 11 ? pick(['young', 'open', 'mid']) : pick(['mid', 'open', 'stand', 'old', 'mid', 'edge', 'open']);
    w = r2 < 0.25 ? 0.92 + 0.08 * r3 : 1.02 + 0.13 * r2;
  } else {
    cls = h < 13 ? pick(['young', 'young', 'open', 'mid']) : pick(['open', 'mid', 'open']);
    w = 1.05 + 0.1 * r2;
  }
  out.cls = cls;
  out.w = w;
  out.lean = 0.01 + 0.07 * r3 * r3 * r3;
  out.tone = [-0.15, -0.04, 0.03, 0.12, 0.15][F.kind] + 0.4 * (F.c - 0.5);
  out.warm = (F.kind >= 3 ? 0.3 : F.kind === 0 ? -0.4 : 0) + 0.7 * (F.b - 0.5);
  return out;
}

//
function buckets(list) {
  const G = new Map();
  const put = (t) => {
    const k = key8(Math.floor(t.x / 8), Math.floor(t.z / 8));
    let l = G.get(k);
    if (!l) G.set(k, (l = []));
    l.push(t);
  };
  for (const t of list) put(t);
  return { put, G };
}
const NONE = [];

//
//
//
export function closeCanopy(C) {
  const {
    O,
    live,
    others,
    R,
    gH,
    view,
    hill,
    foreQ,
    gorgeAt,
    fits,
    room,
    mk,
    clump,
    allowed,
    byLine,
    stats,
    cx,
    cz,
    shows,
    onFloor,
  } = C;
  const Q = R.Q,
    rnd = rng(8080),
    out = [];
  if (O.close <= 0 || !Q) return out;
  const B = buckets([...live.map((o) => o.t), ...others]);
  const tiles = new Map(),
    TS = 24;
  for (const o of live) {
    const t = o.t;
    if (Math.abs(t.x - cx) > 700 || Math.abs(t.z - cz) > 700 || o.fl > 0.5) continue;
    const i = Math.floor(t.x / TS),
      j = Math.floor(t.z / TS),
      k = key8(i, j);
    let e = tiles.get(k);
    if (!e) tiles.set(k, (e = { i, j, n: 0, h: 0, o }));
    e.n++;
    e.h += t.height;
  }
  const walk = new Map(tiles);
  for (const e of tiles.values())
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const k = key8(e.i + a, e.j + b);
        if (!walk.has(k)) walk.set(k, { i: e.i + a, j: e.j + b, n: 0, h: 0, o: e.o });
      }
  const S = 3.4,
    n = Math.round(TS / S),
    st = TS / n,
    cv = {};
  const cand = [];
  let nLow = 0,
    nMid = 0,
    nReg = 0;
  for (const e of walk.values()) {
    const mx = (e.i + 0.5) * TS,
      mz = (e.j + 0.5) * TS,
      v = view(mx, 0, mz);
    if (v.e < 26 && v.m < 60) continue;
    if (gorgeAt(mx, mz) > 0.5 || R.w(mx, mz) < 0.4) continue;
    let around = 0,
      hs = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const q = tiles.get(key8(e.i + a, e.j + b));
        if (q) {
          around += q.n;
          hs += q.h;
        }
      }
    if (around < 6) continue;
    const hm = hs / around,
      hl = hill(mx, mz),
      fq = foreQ(mx, mz);
    const weight = Math.max(ss(24, 42, v.e), 0.5 * ss(60, 120, v.m));
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = e.i * TS + (i + rnd()) * st,
          z = e.j * TS + (j + rnd()) * st,
          u = rnd(),
          u2 = rnd(),
          u3 = rnd();
        if (u3 > weight * Math.min(1, O.close) * (hl > 0.3 ? 1 : 0.7)) continue;
        cand.push({ x, z, u, u2, hm, hl, fq, v, o: e.o, key: rnd() - 0.5 * weight - 0.4 * hl });
      }
  }
  const look = (x, z) => {
    let gap = 12;
    const ci = Math.floor(x / 8),
      cj = Math.floor(z / 8);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const t of B.G.get(key8(ci + a, cj + b)) || NONE) {
          const g = Math.sqrt((t.x - x) ** 2 + (t.z - z) ** 2) - (0.4 + 0.15 * t.height);
          if (g < gap) gap = g;
        }
    return gap;
  };
  let w = 0;
  for (const c of cand) {
    const g = look(c.x, c.z);
    if (g < -1.0) continue;
    const s = shows(c.x, c.z);
    if (s <= 0 && c.u2 > 0.25) continue;
    c.key += -1.2 * s - 0.25 * Math.min(g, 4);
    cand[w++] = c;
  }
  cand.length = w;
  cand.sort((a, b) => a.key - b.key);
  const cap = Math.round(O.closeMax * Math.min(1.5, O.close));
  for (const c of cand) {
    if (out.length >= cap) break;
    const { x, z, u, u2 } = c;
    let gap = 20,
      near = null,
      nd = 1e9,
      top = 0,
      cnt = 0,
      stem = 20;
    const ci = Math.floor(x / 8),
      cj = Math.floor(z / 8);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const t of B.G.get(key8(ci + a, cj + b)) || NONE) {
          const d = Math.sqrt((t.x - x) ** 2 + (t.z - z) ** 2);
          if (d > 12) continue;
          const g = d - (0.4 + (t.under ? 0.22 : 0.15) * t.height);
          if (g < gap) gap = g;
          if (d < stem) stem = d;
          if (d < nd) {
            nd = d;
            near = t;
          }
          if (t.height > top) top = t.height;
          cnt++;
        }
    if (gap < -1.0 || stem < 2) continue;
    Object.assign(cv, R.cover(x, z));
    if (cv.w < 0.5 || cv.rock > 0.6 || cv.gravel > 0.35 || (cv.scree || 0) > 0.6) continue;
    if (gorgeAt(x, z) > 0.3 || R.backdrop(x, z) > 0.25) continue;
    const clear = R.clear(x, z),
      den = Q.densityAt ? Q.densityAt(x, z) : cv.forest;
    const y = gH(x, z);
    if (onFloor(x, y, z) > 0.5) continue;
    if (near && Math.abs(y - near.y) > nd * 2.5 + 3) continue;
    const fq = foreQ(x, z),
      hl = hill(x, z);
    const typ = clamp(Q.heightAt ? Q.heightAt(x, z) : c.hm, 8, 26),
      base = clamp(mix(c.hm, typ, 0.5), 8, 24);
    const F = cohort(clump, x, y, z);
    let h,
      low = false,
      reg = false;
    const open = clear > 0.35 || den < 0.3;
    if (open) {
      if (O.regrow <= 0 || fq > 0.4 || hl < 0.3) continue;
      const th = vn(x / 11, z / 11, 3201) + 0.5 * vn(x / 5, z / 5, 3202);
      const p = O.regrow * mix(0.95, 0.6, ss(0.4, 1, clear)) * ss(-0.9, 0.2, th);
      if (u > p || gap < -0.3) continue;
      h = clamp(base * (0.3 + 0.3 * sat(0.5 + 0.6 * th) + 0.2 * u2 * u2) * mix(1.25, 1, ss(0.3, 0.9, clear)), 4, 13);
      if (u2 > 0.94 && clear < 0.8) h = base * 0.8;
      reg = true;
    } else {
      const wide = gap > 0.4;
      let p = (wide ? 1 : 0.7) * ss(0.25, 0.6, den) * (F.kind === 4 ? 0.7 : 1);
      if (fq > 0.2 || (c.v.m > 100 && hl < 0.5)) p *= O.closeFore * (cnt >= 2 ? 1 : 0.5);
      if (u > p) continue;
      const ref = Math.min(base, Math.max(top, base * 0.8));
      if (wide && gap > 0.8 && u2 < 0.5) h = clamp(ref * Math.min(0.95, cohortFactor(F, rnd(), rnd())), 6, 21);
      else {
        h = clamp(ref * (wide ? 0.5 + 0.25 * rnd() : 0.4 + 0.3 * u2), 5.5, 14);
        low = true;
      }
    }
    h = Math.min(h, byLine(x, y, z, h, typ));
    const rm = room(x, y, z);
    if (rm < h) {
      if (rm < 3.5) continue;
      h = rm * (0.7 + 0.3 * u2);
      low = true;
    }
    if (!fits(x, y, z, h) || !allowed(x, y, z, h)) continue;
    const gx = (gH(x + 2, z) - gH(x - 2, z)) / 4,
      gz = (gH(x, z + 2) - gH(x, z - 2)) / 4,
      sl = Math.hypot(gx, gz);
    if (sl > (Q.maxSlope ? Q.maxSlope(x, z) : 1.8)) continue;
    const src = near && SPI[near.species] !== undefined ? near : c.o.t;
    const t = mk(src, x, y, z, h, c.v.cam);
    t.y = y - Math.max(0.4, Math.min(hl > 0.3 ? 2.2 : 1.4, sl * 0.6));
    if (t.species === 'pine' || (t.species !== 'larch' && u2 > 0.75)) t.species = rnd() < 0.55 ? 'fir' : 'spruce';
    if (low || reg) {
      t.under = 1;
    }
    B.put(t);
    out.push({ t, low, reg, v: c.v, f: cv.forest, hl });
    if (reg) nReg++;
    else if (low) nLow++;
    else nMid++;
  }
  for (const a of out) delete a.t.under;
  stats.close = [nMid, nLow, nReg];
  return out;
}

//
export function swapScrub(C) {
  const { O, trees, gone, add, R, gH, view, fits, room, mk, nearClose, byEye, classes, stats, hill, onFloor } = C;
  if (O.scrub <= 0) return;
  const rnd = rng(9090);
  let n = 0,
    m = 0;
  for (const t of trees) {
    if (!t.dress || t.skip || gone.has(t) || !(t.scrub || t.specimen === 'B1')) continue;
    gone.add(t);
    n++;
    const v = view(t.x, t.y, t.z);
    if (v.any <= 0 || nearClose(t.x, t.z)) continue;
    const y0 = gH(t.x, t.z),
      lead = 3 + 4.5 * rnd() * rnd() + t.height * 0.6,
      k = 1 + ((rnd() * 1.8 * O.scrub) | 0);
    const sp =
      t.species === 'larch' && rnd() < 0.5 && onFloor(t.x, y0, t.z) < 0.5 && R.backing(t.x, t.z) < 0.3
        ? 'larch'
        : rnd() < 0.55
          ? 'fir'
          : 'spruce';
    for (let i = 0; i < k; i++) {
      const a = rnd() * 6.2832,
        r = i ? 1.2 + 2.2 * rnd() : 0,
        x = t.x + Math.cos(a) * r,
        z = t.z + Math.sin(a) * r,
        y = i ? gH(x, z) : y0;
      let h = Math.min(i ? lead * (0.45 + 0.4 * rnd()) : lead, room(x, y, z));
      if (h < 2 || Math.abs(y - y0) > 5 || byEye(x, y, z, h)) continue;
      if (!fits(x, y, z, h) && (i || (R.Q?.blocked && R.Q.blocked(x, y, z, h)))) continue;
      const s = mk({ species: sp, crowd: 0.3, edge: 0.5 }, x, y, z, h, v.cam);
      s.y = y - (hill(x, z) > 0.3 ? 0.8 : 0.5);
      s.age = 0.15;
      s.form = 'normal';
      s.wild = 1;
      s.layer = 'regen';
      s.wide = 1.15;
      s.crowding = 0.4;
      s.tone = sp === 'larch' ? 0.9 + 0.2 * rnd() : 1.05 + 0.2 * rnd();
      if (h >= 5 && classes.has(sp + '/under')) {
        s.cls = 'under';
        s.wide = 1.05;
      } else if (h >= 7 && classes.has(sp + '/young')) s.cls = 'young';
      add.push(s);
      m++;
    }
  }
  stats.scrub = [n, m];
}

//
//
export function landField(C, half = 1024, n = 128) {
  const { gAt, R, cx, cz, sun } = C;
  const H = new Field(n, half, 0, cx, cz);
  for (let k = 0; k < n * n; k++) H.d[k] = gAt(H.cx(k), H.cz(k));
  const wide = blur(H.d, n, 2),
    c = H.c,
    F = new Field(n, half, 0, cx, cz);
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i,
        gx = (H.d[k + 1] - H.d[k - 1]) / (2 * c),
        gz = (H.d[k + n] - H.d[k - n]) / (2 * c),
        gl = Math.hypot(gx, gz) || 1;
      const spur = Math.tanh((H.d[k] - wide[k]) / 8),
        asp = (-(gx * sun[0] + gz * sun[1]) / gl) * ss(0.05, 0.3, gl);
      const cv = R.cover(H.cx(k), H.cz(k));
      F.d[k] = 0.8 * spur - 0.8 * clamp(cv.cav || 0, -1, 1) + 0.3 * asp - 0.6 * ((cv.moist ?? 0.5) - 0.5);
    }
  F.d = blur(F.d, n, 1);
  const mean = blur(F.d, n, 4),
    vr = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) {
    F.d[k] -= mean[k];
    vr[k] = F.d[k] ** 2;
  }
  const sd = blur(vr, n, 6);
  for (let k = 0; k < n * n; k++) F.d[k] = Math.tanh(F.d[k] / (1.3 * Math.sqrt(sd[k]) + 0.05));
  return { at: (x, z) => (F.inside(x, z) ? F.at(x, z) : 0) };
}

//
export function seedDraw(clump, t, size = 11, m = 0.68, g) {
  const k = g ?? clump(t.x, t.z, size, 3300).a;
  return m * k + (1 - m) * ih(t.id, 7, 99);
}

//
export function gatherOld(C) {
  const {
    trees,
    O,
    clump,
    setH,
    setSp,
    gone,
    closeC,
    midC,
    endC,
    px,
    view,
    classes,
    stats,
    E,
    gH,
    trackD,
    mine,
    seenIn,
    R,
    live,
    toConifer,
    leftSide,
    gorgeAt,
    onFloor,
  } = C;
  const K = O.old;
  if (K <= 0) return;
  const list = [];
  for (const t of trees) {
    if (
      t.dress ||
      t.skip ||
      t.hero ||
      t.framing ||
      t.sheds ||
      t.seat ||
      t.scrub ||
      t.specimen ||
      t.name ||
      gone.has(t) ||
      SPI[t.species] === undefined
    )
      continue;
    if (!mine(t)) continue;
    const v = view(t.x, t.y, t.z);
    if (Math.max(v.e, v.m) < 8) continue;
    let big = 0;
    for (const c of closeC) big = Math.max(big, px(c, t.x, t.y, t.z, t.height, 1.15));
    if (big > 300) continue;
    list.push({ t, w: K * (1 - ss(150, 300, big)) });
  }
  stats.old = list.length;
  if (!list.length) return;
  const G = new Map();
  for (const t of trees) {
    if (t.dress || SPI[t.species] === undefined || t.height < 6 || Math.abs(t.x) > 1500 || Math.abs(t.z) > 1500)
      continue;
    const k = key8(Math.floor(t.x / 24), Math.floor(t.z / 24));
    let g = G.get(k);
    if (!g) G.set(k, (g = [0, 0, 0]));
    g[0]++;
    if (t.species === 'larch') g[1]++;
    g[2] += t.height;
  }
  const around = (x, z) => {
    let n = 0,
      l = 0,
      h = 0;
    const i = Math.floor(x / 24),
      j = Math.floor(z / 24);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const g = G.get(key8(i + a, j + b));
        if (g) {
          n += g[0];
          l += g[1];
          h += g[2];
        }
      }
    return [n ? l / n : 0, n ? h / n : 15, n];
  };
  const sees = (c) => {
    let n = 0;
    for (let i = 0; i < list.length; i += 8) {
      const t = list[i].t,
        q = c.proj(t.x, t.y + 8, t.z);
      if (q && Math.abs(q.x) < 1 && Math.abs(q.y) < 1) n++;
    }
    return n;
  };
  const cam =
    midC[1] && midC[1].p[1] > (E.L?.trackPos?.(0)?.[1] ?? 0) - 5 && sees(midC[1]) > 0.4 * sees(endC[1])
      ? midC[1]
      : endC[1];
  if (O.oldLarch > 0) {
    const pool = list.map((o) => o.t);
    for (const o of live) {
      const t = o.t;
      if (
        !leftSide(t) ||
        onFloor(t.x, t.y, t.z) > 0.5 ||
        R.backdrop(t.x, t.z) > 0.2 ||
        R.backing(t.x, t.z) > 0.4 ||
        gorgeAt(t.x, t.z) > 0.4
      )
        continue;
      const q = cam.proj(t.x, t.y + t.height * 0.6, t.z);
      if (q && Math.abs(q.x) < 1.3 && q.y > (cam === endC[1] ? -0.6 : 0.1) && q.y < 1.3 && q.w < 1400) pool.push(t);
    }
    const inPool = new Set(pool),
      gmap = new Map(live.filter((o) => o.g).map((o) => [o.t, o.g]));
    const all = trees.filter((t) => !gone.has(t) && Math.abs(t.x - cam.p[0]) < 1800 && Math.abs(t.z - cam.p[2]) < 1800);
    const S1 = seenIn(cam, all),
      S2 = seenIn(endC[1], all);
    const GW = 32,
      GH = 32,
      cellOf = (q) =>
        clamp((((q.y + 1) / 2.2) * GH) | 0, 0, GH - 1) * GW + clamp((((q.x + 1.2) / 2.4) * GW) | 0, 0, GW - 1);
    const soft = (M) => {
      const o = new Float32Array(M.length);
      for (let j = 0; j < GH; j++)
        for (let i = 0; i < GW; i++) {
          let v = 0;
          for (let b = -3; b <= 3; b++)
            for (let a = -3; a <= 3; a++) {
              const ii = i + a,
                jj = j + b;
              if (ii >= 0 && jj >= 0 && ii < GW && jj < GH)
                v += M[jj * GW + ii] * (4 - Math.max(Math.abs(a), Math.abs(b)));
            }
          o[j * GW + i] = v;
        }
      return o;
    };
    const leanIn = (c, S) => {
      const A = new Float32Array(GW * GH),
        Bq = new Float32Array(GW * GH);
      let sa = 0,
        sb = 0;
      for (const [t, s] of S) {
        if (inPool.has(t) || SPI[t.species] === undefined || s.w > 2000) continue;
        const k = cellOf(s);
        A[k] += s.a;
        sa += s.a;
        if (t.species === 'larch') {
          Bq[k] += s.a;
          sb += s.a;
        }
      }
      const As = soft(A),
        Bs = soft(Bq),
        mean = sa > 0 ? sb / sa : 0.4;
      return (t, out) => {
        const q = c.proj(t.x, t.y + 8, t.z);
        if (!q || Math.abs(q.x) > 1.2) return;
        const k = cellOf(q);
        if (As[k] < 5) return;
        const w = ss(5, 60, As[k]);
        out[0] += w * (Bs[k] / As[k]);
        out[1] += w * (Bs[k] / As[k] - mean);
        out[2] += w;
      };
    };
    const L1 = leanIn(cam, S1),
      L2 = leanIn(endC[1], S2),
      acc = [0, 0, 0];
    const merit = (t, i) => {
      acc[0] = acc[1] = acc[2] = 0;
      L1(t, acc);
      L2(t, acc);
      const lean = acc[2] > 0 ? clamp((acc[1] / acc[2]) * 4, -1.2, 1.2) * sat(acc[2]) : 0;
      loc[i] = acc[2] > 0 ? acc[0] / acc[2] : 0.3;
      const q = cam.proj(t.x, t.y + 8, t.z);
      if (!q) return fbm(t.x / 120, t.z / 120, 2, 3401) * 2 + lean;
      const X = q.x * 960,
        Y = q.y * 540 + 0.25 * q.w;
      const wx = X + 80 * vn(X / 260, Y / 160, 3402),
        wy = Y + 50 * vn(X / 220 + 9, Y / 140, 3403);
      return (
        1.4 * fbm(wx / 320 + 3.3, wy / 160, 2, 3404) +
        0.3 * vn(wx / 70, wy / 50, 3405) +
        0.2 * vn(t.x / 30, t.z / 30, 3406) +
        0.9 * lean
      );
    };
    const n = pool.length,
      loc = new Float32Array(n),
      sc = new Float32Array(n),
      dr = new Float32Array(n),
      wt = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = pool[i];
      sc[i] = merit(t, i);
      dr[i] = seedDraw(clump, t, 16, 0.75, gmap.get(t)?.b);
      const a = S1.get(t),
        b = S2.get(t);
      wt[i] = (a ? a.a : 0) + (b ? 0.7 * b.a : 0);
    }
    stats.oldLarch = [];
    for (const [i0, i1] of [
      [0, list.length],
      [list.length, n],
    ]) {
      let was = 0,
        tot = 1e-9,
        near = 0;
      for (let i = i0; i < i1; i++) {
        tot += wt[i];
        near += wt[i] * loc[i];
        if (pool[i].species === 'larch') was += wt[i];
      }
      if (i1 <= i0 || tot < 1) continue;
      const target = clamp((i0 ? Math.max(was / tot, (0.85 * near) / tot) : was / tot) * O.oldLarch, 0.15, 0.5);
      const hi = O.oldMax,
        sf = 0.4,
        f = (s, th) => hi * ss(th - sf, th + sf, s);
      let lo = -4,
        up = 4;
      for (let it = 0; it < 22; it++) {
        const th = (lo + up) / 2;
        let m = 0;
        for (let i = i0; i < i1; i++) if (wt[i] > 0 && dr[i] < f(sc[i], th)) m += wt[i];
        if (m / tot > target) lo = th;
        else up = th;
      }
      const th = (lo + up) / 2;
      let now = 0;
      for (let i = i0; i < i1; i++) {
        const t = pool[i];
        if (dr[i] < f(sc[i], th)) {
          now += wt[i];
          if (t.species !== 'larch') {
            const o = t.species;
            setSp(t, 0);
            if (!t.dress && !mine(t)) setSp(t, SPI[o]);
          }
        } else if (t.species === 'larch') {
          if (t.dress) toConifer(t);
          else {
            setSp(t, clump(t.x, t.z, 30, 3410).b < 0.5 ? 1 : 2);
            if (!mine(t)) setSp(t, 0);
          }
        }
      }
      stats.oldLarch.push(+(was / tot).toFixed(2), +(now / tot).toFixed(2), i1 - i0);
    }
  }
  const form = {};
  for (const o of list) {
    const t = o.t,
      w = o.w,
      r = ih(t.id, 83, 3),
      r2 = ih(t.id, 84, 3),
      r3 = ih(t.id, 85, 3),
      r4 = ih(t.id, 86, 3);
    const [, hm] = around(t.x, t.z);
    const F = cohort(clump, t.x, t.y, t.z),
      isL = t.species === 'larch';
    if (t.height > 6) {
      let sky = 0;
      const q = cam.proj(t.x, t.y, t.z);
      if (q && Math.abs(q.x) < 1.3) sky = vn(q.x * 5, q.w / 120, 2211) * 1.3 + 0.5 * vn(q.x * 12, q.w / 70, 2212);
      const base = mix(t.height, hm, 0.5);
      let h = mix(t.height, base * cohortFactor(F, r, r2) * 1.06 * (1 + 0.12 * clamp(sky, -1.2, 1.2)), w);
      h = clamp(h, Math.max(4, t.height * 0.6), Math.min(Math.max(t.height, 28), t.height * 1.25 + 2));
      if (h > t.height) {
        const rm = E.hardRoom ? E.hardRoom(t.x, gH(t.x, t.z), t.z) - 0.5 : 1e5;
        h = Math.max(t.height, Math.min(h, rm, trackD(t) < 25 ? t.height : 99));
        const h0 = t.height;
        t.height = h;
        if (!mine(t)) h = h0;
        t.height = h0;
      }
      setH(t, h);
    }
    closedForm(F, isL, t.height, r3, r2, r4, form);
    t.wide = mix(1, form.w, w);
    t.tone = isL ? clamp(0.82 + 0.36 * r2 + 0.25 * (F.c - 0.5), 0.6, 1.3) : clamp(1 + form.tone * w, 0.75, 1.3);
    t.warm = (F.c - 0.5) * 1.6;
    if (isL) t.hue = clamp(mix(t.hue ?? 0.45, 0.45 + 0.6 * (r - 0.5) + 0.4 * (F.a - 0.5), w), 0.1, 0.8);
    if (r4 > 0.3) {
      t.lean = form.lean * w;
      t.leanYaw = r * 6.2832;
    }
    if (t.height > 8 && (t.form || 'normal') === 'normal' && classes.has(t.species + '/' + form.cls)) t.cls = form.cls;
    else if (t.cls && !classes.has(t.species + '/' + t.cls)) delete t.cls;
  }
  return list;
}

//
//
//
export function hillDrifts(C) {
  const {
    O,
    list,
    camA,
    camM,
    camB,
    SA,
    SM,
    SB,
    gateOf,
    siteOk,
    gAt,
    land,
    hint,
    lit,
    clump,
    setSp,
    toConifer,
    stats,
    gOf,
  } = C;
  const n = list.length,
    gate = new Float32Array(n),
    V = [
      [camB, SB],
      [camM, SM],
      [camA, SA],
    ].map(([c, S]) => ({ c, S, w: new Float32Array(n), tot: 1e-9 }));
  const [VB, VM, VA] = V;
  let was = 0;
  for (let i = 0; i < n; i++) {
    const t = list[i];
    for (const v of V) {
      const q = v.S.get(t);
      if (q) {
        v.w[i] = q.a;
        v.tot += q.a;
        if (t.species === 'larch') was += q.a;
      }
    }
    gate[i] = gateOf(t, i);
  }
  const sites = [];
  const pick = (v, count, sep, ok, bonus = () => 0) => {
    const GW = 32,
      GH = 18,
      A = new Float32Array(GW * GH),
      cell = (q) => clamp((((q.y + 1) / 2) * GH) | 0, 0, GH - 1) * GW + clamp((((q.x + 1) / 2) * GW) | 0, 0, GW - 1);
    const cs = [];
    for (let i = 0; i < n; i++) {
      const q = v.S.get(list[i]);
      if (!q) continue;
      A[cell(q)] += v.w[i] * gate[i];
      if (
        gate[i] > 0.6 &&
        q.v > 0.25 &&
        Math.abs(q.x) < 0.92 &&
        q.y > -0.88 &&
        q.y < 0.4 &&
        siteOk(list[i]) &&
        ok(list[i], q, i)
      )
        cs.push({ i, q });
    }
    const mass = (q) => {
      const k = cell(q),
        ci = k % GW,
        cj = (k / GW) | 0;
      let m = 0;
      for (let b = -2; b <= 2; b++)
        for (let a = -3; a <= 3; a++) {
          const x = ci + a,
            y = cj + b;
          if (x >= 0 && y >= 0 && x < GW && y < GH) m += A[y * GW + x];
        }
      return m;
    };
    let top = 1;
    for (const c of cs) {
      c.m = mass(c.q);
      top = Math.max(top, c.m);
    }
    for (const c of cs) {
      const t = list[c.i];
      c.s =
        (2 * c.m) / top +
        0.6 * hint(t.x, t.z) +
        0.4 * land.at(t.x, t.z) +
        0.5 * lit(t.x, t.y, t.z) +
        0.3 * ih(t.id, 31, 77) -
        0.8 * ss(0.75, 0.92, Math.abs(c.q.x)) -
        0.8 * ss(-0.7, -0.88, c.q.y) +
        bonus(t, c.q, c.i);
    }
    cs.sort((a, b) => b.s - a.s);
    for (let k = 0; k < count; k++) {
      let best = null,
        bs = -1e9;
      for (let j = 0; j < Math.min(cs.length, 1500); j++) {
        const c = cs[j],
          t = list[c.i];
        let d = 9;
        for (const F of sites) {
          if (Math.hypot(F.x - t.x, F.z - t.z) < 80) {
            d = 0;
            break;
          }
          if (F.c === v.c) d = Math.min(d, Math.hypot((F.qx - c.q.x) * 960, (F.qy - c.q.y) * 540) / sep);
        }
        if (d < 1) continue;
        const s = c.s + 0.8 * Math.min(d, 2);
        if (s > bs) {
          bs = s;
          best = c;
        }
      }
      if (!best) break;
      const F = makeHillDrift(v.c, list[best.i], gAt, sites.length * 7 + 3, k);
      F.v = v;
      F.th = 0;
      sites.push(F);
    }
  };
  const inView = (c, t) => {
    const q = c.proj(t.x, t.y + 10, t.z);
    return q && Math.abs(q.x) < 0.95 && Math.abs(q.y) < 0.95 ? 1 : 0;
  };
  pick(
    VB,
    2,
    260,
    (t, q) => q.w < 650,
    (t, q) => 0.5 * inView(camM, t) + 0.5 * inView(camA, t) - 0.8 * ss(-0.5, -0.75, q.y),
  );
  const sc = new Float32Array(n).fill(-9),
    dr = new Float32Array(n),
    own = new Int8Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (gate[i] <= 0.02) continue;
    const t = list[i];
    let s = -9;
    for (let j = 0; j < sites.length; j++) {
      const v = hillMerit(sites[j], t.x, t.y, t.z);
      if (v > s) {
        s = v;
        own[i] = j;
      }
    }
    if (s < -6) continue;
    sc[i] =
      s +
      0.3 * land.at(t.x, t.z) +
      0.45 * fbm(t.x / 40, (t.z + t.y) / 40, 2, 3501) +
      0.2 * vn(t.x / 12, t.z / 12, 3502) +
      0.3 * (hint(t.x, t.z) - 0.3) -
      1.5 * (1 - gate[i]);
    dr[i] = seedDraw(clump, t, 12, 0.75, gOf?.(t));
  }
  const hi = O.larchMax,
    soft = O.larchSoft,
    prof = (s, th) => hi * ss(th - soft, th + soft, s);
  const isL = (i) => sc[i] > -6 && dr[i] < prof(sc[i], sites[own[i]].th);
  let lo = -8,
    up = 5;
  for (let it = 0; it < 22; it++) {
    const th = (lo + up) / 2;
    let m = 0;
    for (let i = 0; i < n; i++) if (VB.w[i] > 0 && sc[i] > -6 && dr[i] < prof(sc[i], th)) m += VB.w[i];
    if (m > O.larch * VB.tot) lo = th;
    else up = th;
  }
  for (const F of sites) F.th = clamp((lo + up) / 2, -1.4, 1.5);
  const now = V.map(() => 0);
  for (let i = 0; i < n; i++) {
    if (isL(i)) {
      V.forEach((v, j) => (now[j] += v.w[i]));
      setSp(list[i], 0);
    } else toConifer(list[i]);
  }
  stats.larch = [VA, VM, VB].map((v) => +(now[V.indexOf(v)] / v.tot).toFixed(3));
  stats.larchWas = +(was / (VA.tot + VM.tot + VB.tot)).toFixed(3);
  return sites;
}

function makeHillDrift(c, t, gAt, seed, k) {
  const e = 30,
    gx = (gAt(t.x + e, t.z) - gAt(t.x - e, t.z)) / (2 * e),
    gz = (gAt(t.x, t.z + e) - gAt(t.x, t.z - e)) / (2 * e),
    gl = Math.hypot(gx, gz) || 1;
  const q0 = c.proj(t.x, t.y + 10, t.z),
    m = (q0.w * c.th) / 540;
  let ang = 0;
  const q1 = c.proj(t.x - (gz / gl) * 40, t.y + 10, t.z + (gx / gl) * 40);
  if (q1 && gl > 0.1) {
    let dx = (q1.x - q0.x) * 960,
      dy = (q1.y - q0.y) * 540;
    if (dx < 0) {
      dx = -dx;
      dy = -dy;
    }
    if (dx > 5) ang = clamp(Math.atan2(dy, dx), -0.6, 0.6);
  }
  ang += (ih(seed, 1, 3) - 0.5) * 0.4;
  const L = k === 0 ? 200 : 160 + 30 * ih(seed, 2, 3);
  return {
    c,
    x: t.x,
    y: t.y,
    z: t.z,
    qx: q0.x,
    qy: q0.y,
    ca: Math.cos(ang),
    sa: Math.sin(ang),
    L,
    W: L * 0.6,
    reach: Math.max(220, L * m * 4),
    seed,
    tongue: (ih(seed, 4, 3) - 0.5) * 1.2,
  };
}
//
function hillMerit(F, x, y, z) {
  const dx = x - F.x,
    dz = z - F.z;
  if (Math.abs(dx) > F.reach || Math.abs(dz) > F.reach) return -9;
  const q = F.c.proj(x, y + 10, z);
  if (!q) return -9;
  const X = (q.x - F.qx) * 960 + 40 * vn(x / 60, z / 60, 3600 + F.seed),
    Y = (q.y - F.qy) * 540 + 30 * vn(x / 60 + 7, z / 60, 3700 + F.seed);
  const a = (X * F.ca + Y * F.sa) / F.L;
  let b = (-X * F.sa + Y * F.ca) / F.W - 0.6 * vn(a * 1.3 + F.seed, 0.5, 3800);
  b /= 0.75 + 0.5 * sat(0.5 + vn(a * 1.7, F.seed, 3801));
  let d = Math.hypot(a, b);
  const ta = -Y / (F.L * 0.9),
    tb = X / (F.W * 0.7) - F.tongue;
  if (ta > -0.2) d = Math.min(d, Math.hypot(ta, tb) + 0.3);
  d += 3 * ss(0.6 * F.reach, F.reach, Math.hypot(dx, dz));
  return 1.6 - 1.6 * d;
}

//
export function thicken(C) {
  const {
    O,
    live,
    others,
    R,
    gH,
    gAt,
    view,
    hill,
    foreQ,
    gorgeAt,
    fits,
    room,
    mk,
    allowed,
    byLine,
    stats,
    cx,
    cz,
    midC,
    onFloor,
  } = C;
  const Q = R.Q,
    rnd = rng(7070),
    out = [];
  if (O.thick <= 0) return out;
  const B = buckets([...live.map((o) => o.t), ...others]);
  const free = (x, z, r) => {
    const ci = Math.floor(x / 8),
      cj = Math.floor(z / 8);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const t of B.G.get(key8(ci + a, cj + b)) || NONE) {
          const rr = r + 0.08 * t.height;
          if ((t.x - x) ** 2 + (t.z - z) ** 2 < rr * rr) return false;
        }
    return true;
  };
  const cv = {};
  const plant = (src, x, y, z, h, v, o) => {
    if (onFloor(x, y, z) > 0.5) return false;
    const rm = room(x, y, z);
    if (rm < h) {
      if (rm < 5) return false;
      h = rm * (0.75 + 0.25 * rnd());
    }
    if (!fits(x, y, z, h) || !allowed(x, y, z, h)) return false;
    const sl = Math.hypot(gH(x + 2, z) - gH(x - 2, z), gH(x, z + 2) - gH(x, z - 2)) / 4;
    if (sl > (Q.maxSlope ? Q.maxSlope(x, z) : 1.8)) return false;
    const t = mk(src, x, y, z, h, v.cam);
    t.y = y - Math.max(0.4, Math.min(1.8, sl * 0.6));
    t.form = 'normal';
    if (t.species === 'pine' || (t.species !== 'larch' && rnd() < 0.25)) t.species = rnd() < 0.5 ? 'fir' : 'spruce';
    B.put(t);
    out.push({ t, v, f: 0.6, hl: hill(x, z), low: h < 11, reg: false, ...o });
    return true;
  };
  const soil = (x, z) => {
    Object.assign(cv, R.cover(x, z));
    return cv.w > 0.5 && cv.rock < 0.5 && cv.gravel < 0.3 && (cv.scree || 0) < 0.5 && cv.ava < 0.6;
  };
  let nf = 0;
  if (O.thick > 0) {
    const seeds = [];
    for (const o of live) {
      const t = o.t;
      if (o.fl > 0.5 || t.height < 8 || gorgeAt(t.x, t.z) > 0.3 || R.backdrop(t.x, t.z) > 0.25) continue;
      const near6 = ss(70, 120, o.v.m),
        near7 = ss(45, 70, o.v.e) * ss(0.2, 0.6, hill(t.x, t.z));
      const w = Math.max(near6, near7) * (o.v.c > 60 ? 0.3 : 1);
      if (w < 0.1) continue;
      seeds.push({ o, w, k: rnd() - w });
    }
    seeds.sort((a, b) => a.k - b.k);
    for (const { o, w } of seeds) {
      if (nf >= O.thickMax) break;
      const t = o.t,
        n = Math.floor(O.thick * (o.v.m > 90 ? 2.4 : O.gorge > 0 ? 2.4 : 1.6) * w + rnd());
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.2832,
          r = 2.2 + 5 * rnd(),
          x = t.x + Math.cos(a) * r,
          z = t.z + Math.sin(a) * r,
          u = rnd();
        if (!free(x, z, 1.3)) continue;
        if (!soil(x, z) && !(o.v.m > 90 && cv.w > 0.5 && cv.gravel < 0.3 && cv.rock < 0.75)) continue;
        const y = gH(x, z);
        if (Math.abs(y - t.y) > r * 2 + 3) continue;
        const typ = clamp(Q.heightAt ? Q.heightAt(x, z) : 18, 10, 22);
        let h = Math.min(Math.max(t.height, 0.8 * typ), typ * 1.1) * (0.45 + 0.5 * u * (0.6 + 0.4 * u));
        h = clamp(byLine(x, y, z, h, typ), 5, 21);
        if (plant(t, x, y, z, h, o.v, { thick: true })) nf++;
      }
    }
    if (midC.length) {
      const c = midC[1];
      for (let i = 0; i < 1500 && nf < O.thickMax * 1.25; i++) {
        const x = cx + (rnd() - 0.5) * 500,
          z = cz + (rnd() - 0.5) * 500;
        if (foreQ(x, z) < 0.4) continue;
        const y = gAt(x, z);
        if (onFloor(x, y, z) > 0.5) continue;
        const q = c.proj(x, y + 8, z);
        if (!q || Math.abs(q.x) > 1.1 || q.y > -0.3 || q.y < -1.4) continue;
        if (vn(x / 30, z / 30, 4001) < -0.1 || !soil(x, z)) continue;
        const v = view(x, y, z),
          lead = 12 + 8 * rnd(),
          src = { species: rnd() < 0.5 ? 'fir' : 'spruce', crowd: 0.5 };
        for (let m = 0; m < 7; m++) {
          const a = m * 2.4 + rnd(),
            r = m ? 2.5 + 2 * Math.sqrt(m) : 0,
            px = x + Math.cos(a) * r,
            pz = z + Math.sin(a) * r;
          if (!free(px, pz, 1.2) || !soil(px, pz)) continue;
          if (plant(src, px, gH(px, pz), pz, m ? lead * (0.45 + 0.45 * rnd()) : lead, v, { thick: true })) nf++;
        }
      }
    }
  }
  stats.thick = nf;
  return out;
}
