//
//
//
//
import { clamp, sat, mix, ss, ih, vn, fbm, rng, gauss } from '../../../forest/snoise.js';
import { K, Mesh } from '../../../cover/shapes.js';
import { WPAL } from '../../../cover/wear/index.js';
import { site, param } from './site.js';

export function groveCover(ctx, P, ST, KINDS) {
  if (!ctx.terrain || !P?.data || !P.where || !(param(ctx, 'on', 1) > 0)) return 0;
  try {
    return cover(ctx, P, ST, KINDS) || 0;
  } catch (e) {
    console.warn('p4grove cover:', e?.stack || e);
    ctx.p4groveCover = { error: String(e) };
    return 0;
  }
}

const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const Z3 = [0, 0, 0],
  B = 1.6;
//
function tuft(seed, lod) {
  const R = rng(seed * 29 + 1),
    m = new Mesh(),
    far = lod > 1,
    sc = (p) => [p[0] * B, p[1] * B, p[2] * B];
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4 + R(),
      d = i ? 0.35 + 0.4 * R() : 0,
      cx = Math.cos(a) * d,
      cz = Math.sin(a) * d,
      H = i ? 0.55 + 0.4 * R() : 1,
      tone = R(),
      part = R() < 0.3 ? 1 : 0;
    m.stem = [cx * B, cz * B, tone];
    const top = m.vert(sc([cx, H * (far ? 0.6 : 0.35), cz]), Z3, [0, 1, 0], 0.2, 0.5, part, tone),
      base = m.n,
      rr = far ? 0.4 : 0.22;
    for (let j = 0; j < 5; j++) {
      const b = (j / 5) * 6.283 + a;
      m.vert(
        sc([cx + Math.cos(b) * rr, -0.1, cz + Math.sin(b) * rr]),
        Z3,
        nrm([Math.cos(b), 0.8, Math.sin(b)]),
        0.05,
        0.25,
        part,
        tone,
      );
    }
    for (let j = 0; j < 5; j++) m.tri(top, base + ((j + 1) % 5), base + j);
    for (let j = 0; j < (far ? 8 : 30); j++) {
      const b = R() * 6.283,
        bx = Math.cos(b),
        bz = Math.sin(b),
        L = H * (0.6 + 0.6 * R()),
        o = L * (0.25 + 0.6 * R()),
        q = R(),
        tw = b + 1.57 + (q - 0.5) * 1.5;
      m.strip(
        sc([cx + bx * 0.08, -0.05, cz + bz * 0.08]),
        sc([cx + bx * o * 0.35, L * 1.15, cz + bz * o * 0.35]),
        sc([cx + bx * o, L * (0.55 + 0.4 * q), cz + bz * o]),
        (far ? 0.08 : 0.026) * B,
        far ? 1 : 2,
        {
          side: [Math.cos(tw), 0.3, Math.sin(tw)],
          part: q < 0.2 ? 1 - part : part,
          rnd: sat(tone * 0.6 + q * 0.4),
          ao: (t) => 0.25 + 0.75 * t,
          flex: (t) => 0.1 + 0.6 * t,
          taper: 0.7,
          centre: sc([cx, -0.4, cz]),
        },
      );
    }
  }
  return m;
}

const TW = [0.07, 0.062, 0.054];
//
const KINDS_ = [
  [
    'g4olive',
    'cwbrush',
    'cwwet',
    [
      [0.03, 0.056, 0.02],
      [0.024, 0.048, 0.02],
      [0.07, 0.07, 0.024],
      [0.034, 0.056, 0.022],
    ],
  ],
  [
    'g4sage',
    'cwsage',
    'cwwet',
    [
      [0.04, 0.055, 0.042],
      [0.034, 0.048, 0.04],
      [0.065, 0.07, 0.048],
      [0.042, 0.055, 0.044],
    ],
  ],
  [
    'g4rust',
    'cwrust',
    'cwred',
    [
      [0.13, 0.07, 0.026],
      [0.11, 0.075, 0.028],
      [0.15, 0.1, 0.03],
      [0.06, 0.066, 0.026],
    ],
  ],
  [
    'g4mat',
    'cwmat',
    'cwmat',
    [
      [0.04, 0.062, 0.026],
      [0.034, 0.056, 0.026],
      [0.09, 0.075, 0.03],
      [0.04, 0.06, 0.028],
    ],
  ],
  [
    'g4moss',
    'cwmoss',
    'cwmoss',
    [
      [0.07, 0.072, 0.045],
      [0.058, 0.062, 0.042],
      [0.085, 0.078, 0.052],
      [0.064, 0.068, 0.046],
    ],
  ],
  [
    'g4fern',
    'cwfern',
    'cwfern',
    [
      [0.065, 0.078, 0.045],
      [0.055, 0.07, 0.044],
      [0.1, 0.085, 0.055],
      [0.062, 0.074, 0.046],
    ],
  ],
  [
    'g4sap',
    'cwsap',
    'cwsap',
    [
      [0.02, 0.04, 0.026],
      [0.017, 0.034, 0.026],
      [0.034, 0.05, 0.028],
      [0.024, 0.044, 0.028],
    ],
  ],
  [
    'g4tuft',
    null,
    null,
    [
      [0.15, 0.13, 0.085],
      [0.1, 0.105, 0.062],
      [0.12, 0.105, 0.07],
      [0.085, 0.092, 0.056],
    ],
  ],
];
const SIZE = {
  cwbrush: [1.6, 1.6],
  cwsage: [1.6, 1.6],
  cwrust: [1.6, 1.6],
  cwwet: [1.9, 1.8],
  cwred: [1.9, 1.6],
  cwmat: [2.3, 0.8],
  cwmoss: [2.2, 0.3],
  cwfern: [1.8, 0.8],
  cwsap: [2.1, 2.5],
};
const memo = new Map(),
  DIM = {};
function kinds(KINDS) {
  for (const [name, a, b, pal] of KINDS_) {
    const src = a && (K[a] !== undefined ? a : b);
    if (a && K[src] === undefined) continue;
    DIM[name] = a ? SIZE[src] : [B, B];
    if (K[name] !== undefined) continue;
    WPAL[name] = [...pal, TW, TW];
    let k;
    if (a) {
      const o = KINDS[K[src]],
        off = (KINDS.length - o.i) * 10;
      k = {
        ...o,
        name,
        pal: name,
        lodD: [0, 80, 900],
        cast: 0,
        ...(src === 'cwbrush' || src === 'cwsage' || src === 'cwrust' ? { sh: [1.1, 0.8, 1.0, 0.01, B] } : {}),
        make: (s, l) => o.make(s - off, l),
      };
    } else
      k = {
        name,
        nv: 2,
        make: (s, l) => {
          const q = (s % 10) + '_' + l;
          let m = memo.get(q);
          if (!m) memo.set(q, (m = tuft((s % 10) + 3, Math.max(1, l))));
          return m;
        },
        lodD: [0, 60, 600],
        flex: 0.4,
        drape: 0.9,
        pal: name,
        mass: 1,
        cast: 0,
        tall: B,
        wear: 1,
        sh: [0.8, 0.8, 0.95, 0.01, B],
      };
    k.i = K[name] = KINDS.length;
    KINDS.push(k);
  }
}

function cover(ctx, P, ST, KINDS) {
  const W = site(ctx);
  if (!W) return 0;
  const t0 = performance.now(),
    S = W.S,
    C = S.C,
    src = P.data,
    out = [],
    where = [],
    amt = param(ctx, 'cover', 1);
  const st = { hid: 0, moved: 0, pockets: 0, n: 0 };
  let R = rng(4601);
  const flag = P.wear ? 4 : 0;
  //
  const NX = ctx.flint?.state?.split?.N,
    close = (x, z) => x > -110 && x < -30 && z > 10 && z < 80;
  const H = (x, z) => {
    if (NX && close(x, z)) {
      const t = NX.topAt(x, z);
      if (t != null && t > -20) return t;
    }
    return W.H(x, z);
  };
  //
  //
  for (let i = 0; i < P.n; i++) {
    const o = i * ST,
      x = src[o],
      z = src[o + 2];
    if (x < -100 || x > -40 || z < 12 || z > 50 || src[o + 3] <= 0) continue;
    const y = H(x, z);
    if (src[o + 1] - y > 0.15 && ctx.terrain.heightAt(x, z) - y > 0.15) {
      src[o + 1] = y - 0.04;
      st.moved++;
    }
  }
  if (W.moved || W.owners.length) {
    for (let i = 0; i < P.n; i++) {
      const o = i * ST;
      if (src[o + 3] <= 0) continue;
      const x = src[o],
        z = src[o + 2],
        k = W.idx(x, z);
      if (k < 0 || W.chD[k] > 4) continue;
      const y = H(x, z),
        dy = y - src[o + 1],
        kd = KINDS[src[o + 7] >> 2] || {};
      if (Math.abs(dy) < 0.6 && !W.OWN[k]) continue;
      const e = 0.8,
        gx = (H(x + e, z) - H(x - e, z)) / (2 * e),
        gz = (H(x, z + e) - H(x, z - e)) / (2 * e),
        sl = Math.hypot(gx, gz);
      const long = kd.name === 'bole' || kd.name === 'limb' || /cwfall|cwtangle|cwsnag/.test(kd.name || '');
      if (sl < 1.0 && !W.wet(x, y, z) && !(long && Math.abs(dy) > 1) && W.scarAt(x, z) < 0.5 && Math.abs(dy) < 25) {
        src[o + 1] = y - 0.06;
        if (!long) {
          src[o + 8] = clamp(gx, -1, 1);
          src[o + 9] = clamp(gz, -1, 1);
        }
        st.moved++;
      } else {
        src[o + 1] -= 2000;
        src[o + 3] = 0;
        src[o + 5] = 0;
        st.hid++;
      }
    }
    if (P.at) {
      const at0 = P.at;
      P.at = (x, z) => {
        const k = W.idx(x, z);
        const e = at0(x, z);
        if (e && k >= 0 && ((W.FACE[k] && W.CH[k]) || Math.abs(W.D[k]) > 3)) {
          e.dense = -1;
          e.occ = 1;
        }
        return e;
      };
    }
  }
  if (!(amt > 0)) {
    ctx.p4groveCover = st;
    return st;
  }
  kinds(KINDS);
  const stems = new Map(),
    key = (i, j) => (i + 2000) * 4000 + j + 2000;
  for (const t of ctx.forest?.trees || []) {
    if (t.skip || t.height < 2 || W.idx(t.x, t.z) < 0) continue;
    const k = key(Math.floor(t.x / 8), Math.floor(t.z / 8));
    let l = stems.get(k);
    if (!l) stems.set(k, (l = []));
    l.push(t);
  }
  const nearTree = (x, z) => {
    let b = 99;
    const i = Math.floor(x / 8),
      j = Math.floor(z / 8);
    for (let a = -1; a <= 1; a++)
      for (let c = -1; c <= 1; c++)
        for (const t of stems.get(key(i + a, j + c)) || []) b = Math.min(b, Math.hypot(t.x - x, t.z - z));
    return b;
  };
  const ring = (x, z, r) => (H(x + r, z) + H(x - r, z) + H(x, z + r) + H(x, z - r)) / 4;
  const hollow = (x, z, y = H(x, z)) => ring(x, z, 1.2) - y;
  const basin = (x, z, y = H(x, z)) => ring(x, z, 5) - y;
  const slope = (x, z, e = 0.8) => Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
  const life = (x, z) => {
    const y = H(x, z),
      sl = slope(x, z),
      d = nearTree(x, z);
    let v = 0.25 + 0.75 * ss(-0.2, 0.4, fbm(x / 18, z / 18, 2, 4602));
    v *= 0.4 + 1.1 * ss(-0.05, 0.35, hollow(x, z, y)) + 0.6 * ss(0.2, 2.5, basin(x, z, y));
    v *= 1 - ss(0.5, 1.0, sl);
    if (d < 99) v += 0.5 * (1 - ss(2, 12, d)) * (1 - ss(0.7, 1.1, sl));
    return v * (1 - W.scarAt(x, z));
  };
  const settle = (x, z, r = 1) => {
    let b = [x, z],
      s = -1e9;
    for (let i = 0; i < 6; i++) {
      const qx = x + (R() - 0.5) * 2 * r,
        qz = z + (R() - 0.5) * 2 * r,
        v = Math.min(hollow(qx, qz), 0.4) - slope(qx, qz, 0.6) * 0.8;
      if (v > s) {
        s = v;
        b = [qx, qz];
      }
    }
    return b;
  };
  const free = (x, y, z) => {
    if (W.wet(x, y, z) || S.shore(x, z) < 2 || W.footAt(x, z) > 0.25 || W.ravD(x, z) < -2 || S.scour(x, y, z) > 0.5)
      return false;
    const t = S.track(x, z);
    if (t.d < 5 && y > t.y - 8) return false;
    if (t.s > C.s0 && t.s < C.s1 && t.d < S.bridgeHalf(t.s, y) + 0.5 && y > t.y - 70) return false;
    return true;
  };
  //
  const cells = [];
  for (let k = 0; k < W.N; k++) {
    const x = W.cx(k),
      z = W.cz(k);
    if ((W.chD[k] <= 6 && !W.LOOSE[k]) || (W.ZN[k] && W.fD[k] < 12) || (close(x, z) && NX?.has(x, z))) cells.push(k);
  }
  const crowd = (x, z, r) => {
    let n = 0;
    const i = Math.floor(x / 8),
      j = Math.floor(z / 8);
    for (let a = -1; a <= 1; a++)
      for (let c = -1; c <= 1; c++)
        for (const t of stems.get(key(i + a, j + c)) || []) if (Math.hypot(t.x - x, t.z - z) < r) n++;
    return n;
  };
  const cand = [],
    dressed = !!NX;
  const offer = (x, z, bonus, grove) => {
    const l = life(x, z) + bonus;
    if (l < 0.15) return;
    [x, z] = settle(x, z, 1.2);
    const y = H(x, z);
    if (!free(x, y, z) || nearTree(x, z) < 1.2) return;
    const k = W.idx(x, z);
    if (k < 0) return;
    if (Math.abs(W.D[k]) < 3 && W.seenEarly(x, y, z, 3)) return;
    //
    const f = W.faces.find((f) => f.zn === (W.ON[k] || W.ZN[k])),
      fp = f?.look(x, z);
    if (fp && !grove && W.ON[k] && fp.core > 0.8) return;
    if (!grove && ((W.CEIL[k] < 9e3 && y < W.CEIL[k] - 8) || crowd(x, z, 6) > 2)) return;
    if (W.summit?.(x, y, z) > 0.1 || (!grove && close(x, z) && (y > -34 || dressed))) return;
    //
    if (W.grown.some((g) => Math.hypot(g.x - x, g.z - z) < 14) || (!grove && W.floorAt(x, z) !== null)) return;
    //
    const shelf = W.G[k] - W.DN[k] > 8 && W.UP[k] - W.G[k] > 6 && W.fD[k] < 8;
    cand.push({
      x,
      y,
      z,
      grove,
      s: l * (0.5 + R()),
      far: l * (0.5 + R()) * (shelf ? 2.5 : 0.4) * (0.3 + S.lit(x, y + 2, z)),
    });
  };
  for (const l of W.groups || []) offer(l.x + W.DX[l.k] * 1.5, l.z + W.DZ[l.k] * 1.5, 1.2, true);
  for (const l of W.ledges) if (Number.isFinite(l.y) && Math.abs(H(l.x, l.z) - l.y) < 4) offer(l.x, l.z, 0.8, false);
  for (let i = 0; i < 7000 && cells.length; i++) {
    const k = cells[(R() * cells.length) | 0],
      x = W.cx(k) + (R() - 0.5) * 3,
      z = W.cz(k) + (R() - 0.5) * 3;
    if (W.rock(x, z) || W.fD[k] < 8 || close(x, z)) offer(x, z, 0, false);
  }
  cand.sort((a, b) => b.s - a.s);
  const sites = [],
    per = Math.max(1, Math.round(4 * amt));
  const views = [W.hero, W.camAt(28), dressed ? null : W.pick(17.3), W.pick(25.8)].filter(Boolean);
  const seen = (m, x, y, z) => {
    const dx = m.p[0] - x,
      dz = m.p[2] - z,
      l = Math.hypot(dx, dz);
    if (W.hidden(m.p, x + (dx / l) * 3, y + 2.5, z + (dz / l) * 3, 2)) return false;
    //
    for (let s = 8; s < Math.min(l, 200); s += 6) {
      const u = s / l,
        px = x + dx * u,
        pz = z + dz * u,
        py = y + 1 + (m.p[1] - y) * u;
      if (s < 100)
        for (const t of stems.get(key(Math.floor(px / 8), Math.floor(pz / 8))) || [])
          if (t.y < py && t.y + t.height > py && Math.hypot(t.x - px, t.z - pz) < 4.5) return false;
      const t = S.track(px, pz);
      if (t.s > C.s0 && t.s < W.mouth && t.d < 5 && py < t.y + 4) return false;
    }
    return true;
  };
  const inV = (p) => p && Math.abs(p.x) < 0.88 && Math.abs(p.y) < 0.85;
  const farC = cand.slice().sort((a, b) => b.far - a.far);
  for (const m of views) {
    const on = [];
    for (const q of sites) {
      const p = m.proj(q.x, q.y + 1, q.z);
      if (inV(p) && seen(m, q.x, q.y, q.z)) on.push(p);
    }
    for (const c of m.t > 18 ? farC : cand) {
      if (on.length >= per) break;
      if (c.used) continue;
      const p = m.proj(c.x, c.y + 1, c.z);
      if (!inV(p) || on.some((o) => Math.hypot((o.x - p.x) * 1.78, (o.y - p.y) * 1.5) < 0.6)) continue;
      if (sites.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 12) || !seen(m, c.x, c.y, c.z)) continue;
      //
      const mpp = (p.w * m.th) / 540;
      c.used = true;
      sites.push({ ...c, k: clamp(mpp / 0.05, 1.2, 5.5) });
      on.push(p);
    }
  }
  //
  for (const c of cand)
    if (c.grove && !c.used && sites.length < 18 * amt && !sites.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 10))
      sites.push({ ...c, k: 3 });
  //
  const G = {};
  const ground = (x, z, y0, tol, maxSl = 1.3) => {
    const y = H(x, z);
    if (Math.abs(y - y0) > tol) return false;
    const e = 0.6,
      a = H(x + e, z),
      b = H(x - e, z),
      c = H(x, z + e),
      d = H(x, z - e);
    G.gx = (a - b) / (2 * e);
    G.gz = (c - d) / (2 * e);
    G.sl = Math.hypot(G.gx, G.gz);
    if (G.sl > maxSl) return false;
    G.x = x;
    G.z = z;
    G.y = y + Math.min(0, (a + b + c + d) / 4 - y) * 0.7;
    G.cap = Math.min(W.cap(x, z) - y, 9);
    const t = S.track(x, z);
    G.s = t.s;
    G.lat = t.lat;
    if (t.d < 14 && y > t.y - 6) G.cap = Math.min(G.cap, 0.4 + 0.25 * (t.d - 4));
    return true;
  };
  const put = (name, r, h, tint, dark = 0) => {
    const k = K[name];
    if (k === undefined) return;
    h = Math.min(h, G.cap);
    if (h < 0.1) return;
    const [w, t] = DIM[name] || [B, B];
    out.push(
      G.x,
      G.y - 0.08 * r - Math.min(G.sl, 1.5) * Math.min(r, 2.5) * 0.25,
      G.z,
      r / w,
      R() * 6.283,
      h / t,
      (((R() * 5) | 0) + 0.25 + 0.65 * R()) / 5.77,
      k * 4 + ((R() * KINDS[k].nv) | 0),
      clamp(G.gx, -1, 1),
      clamp(G.gz, -1, 1),
      clamp(tint, 0, 0.99) + flag,
      dark,
    );
    where.push(G.s, G.lat);
    st.n++;
  };
  sites.forEach(({ x, y, z, k, grove }, n) => {
    R = rng(4700 + ((ih(x | 0, z | 0, 4603) * 1e6) | 0));
    st.pockets++;
    const far = k > 2,
      size = (1.8 + Math.pow(R(), 1.3) * 1.2) * k,
      kind = grove || far ? 0.5 + 0.3 * R() * (n % 3 ? 0 : 1) : [0.5, 0.1, 0.6, 0.96][n % 4];
    const q = W.idx(x, z),
      ca = -W.DZ[q],
      sa = W.DX[q],
      tol = 1.5 + size * 0.8,
      tone = R();
    const at = (px, pz, sl = far ? 1.8 : 1.3) => ground(px, pz, y, tol, far ? Math.max(sl, 1.6) : sl);
    const subs = [[x, z]];
    for (let i = 0; i < 40 && subs.length < (far ? 10 : 6) + (size / k) * 2; i++) {
      const a = gauss(R) * size * 1.0,
        b = gauss(R) * size * 0.45,
        s = settle(x + ca * a - sa * b, z + sa * a + ca * b, 0.5 * k);
      if (at(s[0], s[1])) subs.push(s);
    }
    const kid = (s = 1) => {
      const p = subs[(R() * subs.length) | 0];
      return [p[0] + gauss(R) * 0.45 * k * s, p[1] + gauss(R) * 0.45 * k * s];
    };
    const fall = (p) => Math.max(0.55, 1 - Math.hypot(p[0] - x, p[1] - z) / (size * 2.5));
    const N = Math.round((40 + (size / k) * 30) * (far ? 0.3 : 0.8)),
      big = (0.34 + R() * 0.1) * k * (grove ? 1.2 : 1);
    const tufts = (m, f = 1) => {
      for (let i = 0; i < m; i++) {
        const p = kid();
        if (at(p[0], p[1])) {
          const h = big * f * fall(p) * (0.7 + R() * 0.45);
          put('g4tuft', h * 1.3, h, tone * 0.6 + R() * 0.4);
        }
      }
    };
    const shrub = (p, h, sp) => {
      if (at(p[0], p[1])) put(sp, h * 1.25, h, tone * 0.7 + R() * 0.3, 0.1 * R());
    };
    const cushion = (p, r) => {
      if (at(p[0], p[1], 0.9)) put('g4moss', r, r * 0.3, R());
    };
    const sp = far
      ? ['g4olive', 'g4rust', 'g4olive', 'g4sage'][n % 4]
      : ['g4olive', 'g4olive', 'g4sage', 'g4rust'][(R() * 4) | 0];
    //
    for (const p of subs)
      if (at(p[0], p[1], 1.0)) put('g4mat', 0.9 * Math.min(k, 3.5) * fall(p), 0.3 * Math.min(k, 3.5), R());
    if (kind < 0.3) {
      tufts(N);
      for (let i = 0; i < 5; i++) cushion(kid(), (0.25 + R() * 0.2) * k);
      shrub([x, z], 0.45 * k, 'g4olive');
    } else if (kind < 0.9) {
      const tall = (grove ? 1.25 : 1.1) * Math.min(k, 4.2);
      shrub([x, z], (0.7 + R() * 0.2) * tall, sp);
      if (far && !grove)
        for (let i = 0; i < 6; i++) {
          const p = kid(1.2),
            h = (0.9 + 0.6 * R()) * Math.min(k, 4.5) * fall(p);
          if (at(p[0], p[1])) put('g4sap', h, h, R());
        }
      for (let i = 1; i < subs.length * (far ? 3 : 2) + 6; i++) {
        const p = subs[i] || kid(1.4);
        shrub(p, (0.4 + R() * 0.3) * (0.7 + 0.4 * fall(p)) * tall, R() < 0.85 ? sp : 'g4olive');
      }
      tufts(N * 0.7, 0.9);
    } else {
      for (let i = 0; i < N * 0.3; i++) {
        const p = kid(0.8);
        if (at(p[0], p[1])) put('g4fern', 0.5 * k * fall(p), 0.4 * k * fall(p), R());
      }
      tufts(N * 0.5, 0.85);
    }
  });
  //
  const fill = param(ctx, 'bench', 0);
  if (fill > 0 && K.cwbrush !== undefined) {
    R = rng(4801);
    const n0 = st.n,
      Bn = S.bench,
      low = param(ctx, 'benchLow', 0.45);
    const had = new Map(),
      hk = (x, z) => key(Math.floor(x / 2), Math.floor(z / 2));
    for (let i = 0; i < P.n; i++) {
      const o = i * ST,
        x = src[o],
        z = src[o + 2];
      if (x < -100 || x > -45 || z < 12 || z > 48 || src[o + 3] <= 0) continue;
      const kd = KINDS[src[o + 7] >> 2];
      if (/^cw(brush|willow|sage|rust)/.test(kd?.name) && src[o + 5] * B > 0.6)
        had.set(hk(x, z), (had.get(hk(x, z)) || 0) + 1);
    }
    const MIX = ['cwbrush', 'cwwillow', 'cwbrush', 'cwsage', 'cwbrush', 'cwrust', 'cwwillow', 'cwbrush'];
    const spot = (x, z) => {
      if (!ground(x, z, 0, 1e3, 2.2)) return false;
      const t = S.track(x, z),
        s = t.s,
        l = t.lat;
      if (l < 6.5 || s > C.s0 - 3 || G.y < t.y - 13 || W.footAt(x, z) > 0.2) return false;
      if (l < 9.5 && s > -71 && s < -56) return false; //
      if (Bn && !Bn.clear(s, l, -0.3)) return false;
      //
      G.cap = Math.min(
        1.8,
        Math.max(low, (W.cap(x, z) - G.y) / 1.15),
        0.45 + 0.15 * (l - 6),
        Bn ? Bn.lane(s, l) + 0.3 : 9,
      );
      return true;
    };
    const sp = 2.0 / Math.sqrt(fill);
    for (let z = 18; z < 44; z += sp)
      for (let x = -94; x < -49; x += sp) {
        const cx = x + R() * sp,
          cz = z + R() * sp,
          n = vn(cx / 7, cz / 7, 4802) + 0.4 * vn(cx / 2.5, cz / 2.5, 4803),
          u = R();
        if (u > 0.55 + 1.1 * n || (had.get(hk(cx, cz)) || 0) > 3 || !spot(cx, cz)) continue;
        const kind = MIX[(ih(Math.floor(cx / 5), Math.floor(cz / 5), 4804) * MIX.length) | 0],
          tone = R(),
          y0 = G.y;
        for (let i = 0; i < 7; i++) {
          const a = i ? gauss(R) * 1.3 : 0,
            b = i ? gauss(R) * 1.0 : 0;
          if (!spot(cx + a, cz + b) || Math.abs(G.y - y0) > 2.5) continue;
          const w = (1.1 + 0.6 * R()) * (i ? 0.9 : 1.15);
          put(
            R() < 0.85 ? kind : 'cwbrush',
            w,
            Math.min(G.cap, 1.0 + 0.8 * R() + 0.4 * n) * (0.8 + 0.2 * R()),
            tone * 0.7 + R() * 0.3,
            0.12 * R(),
          );
        }
        for (let i = 0; i < 3; i++)
          if (spot(cx + gauss(R) * 1.6, cz + gauss(R) * 1.6)) put('g4tuft', 0.7, 0.35 + 0.25 * R(), R());
      }
    st.bench = st.n - n0;
  }
  //
  const floorFill = param(ctx, 'floor', 1);
  if ((floorFill > 0 && W.floorAt(100, 40) !== null) || (floorFill > 0 && W.floorAt(120, 30) !== null)) {
    R = rng(4901);
    const n0 = st.n,
      sp = 2.1 / Math.sqrt(floorFill),
      fore = W.faces.find((f) => f.zn === 1);
    for (let z = -10; z < 80; z += sp)
      for (let x = 56; x < 150; x += sp) {
        const cx = x + R() * sp,
          cz = z + R() * sp,
          u = R(),
          v = R();
        if (W.floorAt(cx, cz) === null) continue;
        const k = W.idx(cx, cz),
          n = fbm(cx / 12, cz / 12, 2, 4902),
          room = W.roomAt(cx, cz),
          cd = S.creekD(cx, cz);
        if (cd < 2.5 || W.SL[k] > 2.2 || (room < 0 && W.SL[k] > 1.1)) continue;
        const fp = fore?.look(cx, cz),
          core = fp ? fp.core : 0;
        //
        const want = mix(1.3, 0.3, Math.max(core, room < 4 ? 0.7 : 0)) + 0.5 * n + (nearTree(cx, cz) < 5 ? 0.3 : 0);
        if (
          u > want ||
          !ground(cx, cz, 0, 1e3, 2.4) ||
          W.wet(cx, G.y, cz) ||
          S.shore(cx, cz) < 3 ||
          W.footAt(cx, cz) > 0.3
        )
          continue;
        G.cap = Math.max(1.2, Math.min(3.2, room, W.openTop(cx, cz) - G.y + 1.5, W.STREAM[k] - G.y + 1.5));
        const kind = ['g4olive', 'g4olive', 'g4sage', 'g4rust', 'g4olive'][
          (ih(Math.floor(cx / 9), Math.floor(cz / 9), 4903) * 5) | 0
        ];
        put('g4mat', 2.6 + R(), 0.7 + 0.4 * R(), R());
        const h = (1.3 + 1.5 * v) * (1 + 0.3 * n);
        put(kind, h * 1.3, h, R(), 0.1 * R());
        if (v > 0.5 && ground(cx + 1.2, cz + 0.8, G.y, 4, 2.4)) {
          G.cap = Math.max(1, Math.min(3, room));
          put('g4olive', h * 1.1, h * 0.8, R());
        }
      }
    st.floor = st.n - n0;
  }
  insert(P, ST, out, where);
  st.cand = cand.length;
  st.ms = Math.round(performance.now() - t0);
  st.at = sites
    .slice(0, 12)
    .map((s) => [s.x | 0, s.y | 0, s.z | 0].join(','))
    .join(' ');
  ctx.p4groveCover = st;
  console.log('p4grove cover: ' + JSON.stringify(st));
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
