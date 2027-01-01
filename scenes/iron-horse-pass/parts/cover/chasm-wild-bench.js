//
//
//
import { bench } from '../forest/chasm-wild-bench.js';
import { clamp, mix, ss, vn, rng, gauss } from '../forest/snoise.js';
import { Mesh } from './shapes.js';
import { WPAL } from './wear/index.js';
import { topCover } from './chasm-wild-fall.js';

const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const Z3 = [0, 0, 0];
//
const BIG = 1.6;

//
//
function brush(seed, lod, dead = 4) {
  const R = rng(seed * 17 + 3),
    m = new Mesh(),
    far = lod > 1,
    per = far ? 2 : 4,
    lk = far ? 0.24 : 0.16,
    B = BIG;
  const g3 = () => (R() + R() + R() - 1.5) * 1.6,
    sc = (p) => [p[0] * B, p[1] * B, p[2] * B];
  const hearts = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.26 + R(),
      d = i ? 0.45 + 0.25 * R() : 0,
      r = i ? 0.42 + 0.16 * R() : 0.62,
      h = i ? 0.32 + 0.14 * R() : 0.5;
    hearts.push({
      c: [Math.cos(a) * d, i ? 0.3 + 0.2 * R() : 0.48, Math.sin(a) * d],
      r,
      h,
      tone: R(),
      part: R() < 0.22 ? 1 : 0,
    });
  }
  const S = far ? 6 : 8;
  for (const { c, r, h, tone, part } of hearts) {
    const k = far ? 1.0 : 0.85;
    const top = m.vert(sc([c[0], c[1] + h * k, c[2]]), Z3, nrm([c[0], 1, c[2]]), 0, 0.62, part, tone);
    let prev = -1;
    for (let q = 1; q <= 3; q++) {
      const base = m.n,
        el = [0, 0.8, 1.6, 2.6][q];
      for (let j = 0; j < S; j++) {
        const b = (j / S) * 6.283 + q,
          e = 0.8 + 0.4 * R(),
          n = [Math.cos(b) * Math.sin(el), Math.cos(el), Math.sin(b) * Math.sin(el)];
        m.vert(
          sc([c[0] + n[0] * r * e * k, c[1] + n[1] * h * k * (0.85 + 0.3 * R()), c[2] + n[2] * r * e * k]),
          Z3,
          nrm([n[0] + c[0], n[1] + 0.2, n[2] + c[2]]),
          0,
          [0, 0.55, 0.32, 0.1][q],
          part,
          R(),
        );
      }
      for (let j = 0; j < S; j++) {
        const j1 = (j + 1) % S;
        if (q === 1) m.tri(top, base + j1, base + j);
        else m.i.push(prev + j, prev + j1, base + j1, prev + j, base + j1, base + j);
      }
      prev = base;
    }
    //
    for (let j = 0; j < (far ? 7 : 11); j++) {
      const a = R() * 6.283,
        el = 0.1 + 1.7 * R(),
        o = [Math.cos(a) * Math.sin(el), Math.cos(el), Math.sin(a) * Math.sin(el)],
        st = R();
      const b = [c[0] + o[0] * r * 0.85, c[1] + o[1] * h * 0.85, c[2] + o[2] * r * 0.85],
        dir = nrm([o[0] + g3() * 0.5, o[1] * 0.6 + 0.6, o[2] + g3() * 0.5]);
      const lp = st < (part ? 0.7 : 0.12) ? 1 : 0,
        sl = 0.22 + 0.14 * R();
      for (let q = 0; q < per; q++) {
        const f = 0.15 + 0.85 * R(),
          w = R(),
          p = [
            b[0] + dir[0] * sl * f + g3() * 0.1,
            b[1] + dir[1] * sl * f + g3() * 0.07,
            b[2] + dir[2] * sl * f + g3() * 0.1,
          ];
        const out = nrm([p[0] + o[0] * 0.5, p[1] - 0.2 + o[1] * 0.4, p[2] + o[2] * 0.5]),
          len = lk * (0.75 + 0.5 * w) * B;
        m.leaf(
          sc(p),
          [dir[0] + g3() * 0.8, dir[1] + g3() * 0.6 - 0.1, dir[2] + g3() * 0.8],
          len,
          len * 0.36,
          [g3() * 0.8, 1, g3() * 0.8],
          {
            part: lp,
            rnd: clamp(tone * 0.4 + st * 0.3 + w * 0.3, 0, 1),
            flex: 0.3,
            ao: clamp(0.15 + 0.6 * p[1] + 0.25 * f + 0.25 * (st - 0.5), 0.1, 1),
            n: nrm([out[0] + g3() * 0.3, out[1] + 0.25, out[2] + g3() * 0.3]),
            simple: far || q > 1,
          },
        );
      }
    }
  }
  for (let i = 0; i < (far ? 0 : dead); i++) {
    const a = R() * 6.283,
      d = 0.4 + 0.6 * R(),
      h = 1.0 + 0.2 * R();
    m.strip(
      sc([Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1]),
      sc([Math.cos(a) * d * 0.4, h * 0.7, Math.sin(a) * d * 0.4]),
      sc([Math.cos(a) * d, h, Math.sin(a) * d]),
      0.014 * B,
      2,
      { part: 2, rnd: R(), ao: (t) => 0.4 + 0.6 * t, flex: (t) => 0.3 * t },
    );
  }
  return m;
}

//
function sapling(seed, lod) {
  const R = rng(seed * 31 + 7),
    m = new Mesh(),
    W = lod > 1 ? 7 : 10,
    k = lod > 1 ? 1.8 : 1.3,
    B = 2.5,
    sc = (p) => [p[0] * B, p[1] * B, p[2] * B];
  const top = m.vert(sc([0, 0.95, 0]), Z3, [0, 1, 0], 0, 0.5, 0, 0.5),
    base = m.n;
  for (let j = 0; j < 7; j++) {
    const a = (j / 7) * 6.283;
    m.vert(sc([Math.cos(a) * 0.2, 0.08, Math.sin(a) * 0.2]), Z3, nrm([Math.cos(a), 0.3, Math.sin(a)]), 0, 0.2, 0, R());
  }
  for (let j = 0; j < 7; j++) m.tri(top, base + ((j + 1) % 7), base + j);
  m.strip(sc([0, -0.1, 0]), sc([0.01, 0.5, 0]), sc([0, 1.04, 0]), 0.02 * k * B, 1, {
    part: 2,
    tipW: 0.2,
    flex: (t) => t * 0.3,
  });
  for (let w = 0; w < W; w++) {
    const t = 0.1 + (0.88 * w) / W,
      n = lod > 1 ? 5 : 7,
      len = 0.32 * (1 - t * 0.88) * (0.85 + 0.3 * R()) + 0.03;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + w * 0.7 + R() * 0.5,
        q = R(),
        c = Math.cos(a),
        s = Math.sin(a),
        l = len * (0.8 + 0.4 * R());
      m.strip(
        sc([0, t, 0]),
        sc([c * l * 0.5, t - 0.02, s * l * 0.5]),
        sc([c * l, t + l * 0.2 + 0.05 * t, s * l]),
        (0.05 + 0.04 * (1 - t)) * k * B,
        lod > 1 ? 1 : 2,
        {
          side: [-s, 0.5, c],
          part: q < 0.25 ? 1 : 0,
          rnd: q,
          taper: 0.6,
          flex: (u) => t * 0.3 + u * 0.2,
          ao: (u) => 0.3 + 0.55 * u + 0.15 * t,
          centre: sc([0, t - 0.25, 0]),
        },
      );
      if (lod < 2)
        for (let j = 0; j < 2; j++) {
          const u = 0.3 + 0.6 * R(),
            b = a + (j % 2 ? 0.7 : -0.7);
          m.leaf(
            sc([c * l * u, t + 0.01, s * l * u]),
            [Math.cos(b), 0.25, Math.sin(b)],
            (l * 0.5 + 0.04) * B,
            0.04 * B,
            [0, 1, 0],
            { rnd: q, flex: t * 0.3, ao: 0.5 + 0.4 * u, n: nrm([c, 0.7, s]), simple: true },
          );
        }
    }
  }
  return m;
}

const TW = [0.07, 0.064, 0.058],
  BK = [0.08, 0.065, 0.05];
//
const KINDS_ = [
  //
  ['cwbrush', brush, [[0.016, 0.034, 0.018], [0.013, 0.028, 0.02], [0.034, 0.04, 0.02], [0.02, 0.036, 0.022], TW, TW]],
  //
  ['cwsage', brush, [[0.026, 0.042, 0.036], [0.02, 0.036, 0.034], [0.05, 0.056, 0.036], [0.03, 0.044, 0.038], TW, TW]],
  //
  ['cwwillow', brush, [[0.026, 0.046, 0.018], [0.02, 0.04, 0.02], [0.07, 0.06, 0.024], [0.032, 0.048, 0.022], TW, TW]],
  //
  ['cwrust', brush, [[0.085, 0.036, 0.026], [0.075, 0.044, 0.028], [0.095, 0.06, 0.03], [0.04, 0.044, 0.024], TW, TW]],
  ['cwsap', sapling, [[0.018, 0.036, 0.026], [0.015, 0.03, 0.026], [0.03, 0.046, 0.028], [0.022, 0.04, 0.028], BK, BK]],
];
const memo = new Map();
function kinds(K, KINDS) {
  for (const [name, make, pal] of KINDS_) {
    if (K[name] !== undefined) continue;
    WPAL[name] = pal;
    const sap = make === sapling,
      b = sap ? 2.5 : BIG;
    const form = (s, l) => {
      l = Math.max(1, l);
      const v = s % 10,
        q = make.name + v + l;
      let m = memo.get(q);
      if (!m) memo.set(q, (m = make(v + 3, l)));
      return m;
    };
    const k = {
      name,
      nv: 2,
      make: form,
      lodD: [0, 75, 260],
      flex: 0.2,
      drape: sap ? 0.1 : 0.5,
      pal: name,
      mass: 1,
      cast: 1,
      tall: b,
      wear: 1,
      sh: [1.4, 0.45, 0.72, 0.006, b],
      i: KINDS.length,
    };
    KINDS.push(k);
    K[name] = k.i;
  }
}
const WD = { cwwillow: 0.85 };

export function benchCover(ctx, S, P, K, KINDS, out, where, ST = 12) {
  const B = bench(S, ctx);
  if (!B) return 0;
  kinds(K, KINDS);
  let give = null;
  try {
    give = topCover(ctx, S, P, K, KINDS, out, where, ST);
  } catch (e) {
    console.warn('chasm-wild top:', e?.stack || e);
  }
  const R = rng(7718),
    H = B.H,
    n0 = where.length,
    amt = Math.sqrt(+(ctx.param?.('cw.bench', 1) ?? 1));
  const stems = [],
    mid = S.at((B.s0 + B.s1) / 2, 0);
  for (const t of ctx.forest?.trees || [])
    if (!t.skip && t.height > 1.5 && Math.abs(t.x - mid[0]) < 75 && Math.abs(t.z - mid[2]) < 75) {
      const q = S.track(t.x, t.z);
      if (q.s > B.s0 - 3 && q.s < B.s1 + 3 && q.lat > B.l0 - 3 && q.lat < B.l1 + 3)
        stems.push([t.x, t.z, 0.5 + t.height * 0.05]);
    }
  //
  const rows = [];
  for (let s = B.s0; s <= B.s1; s++) {
    const c = S.at(s, 0),
      e = S.at(s, 10);
    rows.push([c[0], c[2], (e[0] - c[0]) / 10, (e[2] - c[2]) / 10]);
  }
  const G = {};
  const ground = (s, l, maxSl = 1.0, any) => {
    if (!any && !B.free(s, l)) return null;
    const f = clamp(s - B.s0, 0, rows.length - 1.001),
      i = f | 0,
      u = f - i,
      A = rows[i],
      C = rows[i + 1];
    const x = mix(A[0] + A[2] * l, C[0] + C[2] * l, u),
      z = mix(A[1] + A[3] * l, C[1] + C[3] * l, u);
    if (!any) for (const t of stems) if ((t[0] - x) ** 2 + (t[1] - z) ** 2 < t[2] * t[2]) return null;
    const e = 0.7,
      y = H(x, z);
    G.gx = (H(x + e, z) - y) / e;
    G.gz = (H(x, z + e) - y) / e;
    G.sl = Math.hypot(G.gx, G.gz);
    if (G.sl > maxSl) return null;
    G.x = x;
    G.z = z;
    G.y = y;
    G.s = s;
    G.l = l;
    G.cap = B.capAt(s, l);
    return G;
  };
  const emit = (k, y, sc, sy, tint, dark = 0, seed) => {
    out.push(
      G.x,
      y,
      G.z,
      sc,
      R() * 6.283,
      sy,
      seed ?? (((R() * 5) | 0) + 0.25 + 0.65 * R()) / 5.77,
      k * 4 + ((R() * KINDS[k].nv) | 0),
      G.gx,
      G.gz,
      KINDS[k].wear ? clamp(tint, 0, 0.99) + 4 : tint,
      dark,
    );
    where.push(G.s, G.l);
  };
  //
  const put = (name, sc, h, tint, sink = 0.08, dark = 0) => {
    const k = K[name];
    if (k === undefined) return false;
    if (
      give &&
      G.l > 4 &&
      give(G.s, G.l, Math.min(1.5, sc * 0.9)) > 0.3 + 0.5 * Math.abs((G.x * 7.31 + G.z * 3.17) % 1)
    )
      return false;
    const cap = Math.min(G.cap, B.lane(G.s, G.l)),
      sap = name === 'cwsap',
      b = sap ? 2.5 : BIG;
    //
    const top = cap / (sap ? 1.05 : 1.18);
    if (h > top) {
      if (top < h * 0.3) return false;
      sc *= Math.max(sap ? 0.6 : 0.85, Math.sqrt(top / h));
      h = top;
    }
    if (h < 0.15) return false;
    emit(k, G.y - sink * sc - G.sl * sc * 0.3, (sc * (WD[name] || 1)) / b, h / b, tint, dark);
    return true;
  };
  const stone = (b, sink = 0.25, tall = 0.85) => {
    const k = K.stone;
    if (k === undefined) return;
    b = Math.min(b, Math.max(0.1, G.cap * 1.1));
    if (b < 0.06) return;
    emit(k, G.y - b * sink, b * 1.25, b * 1.25 * tall * (0.85 + 0.3 * R()), 2.0 + 0.8 * R(), 0, R());
  };
  //
  const grey = () => {
    for (;;) {
      const s = R(),
        f = (((s * 3.7) % 1) * 5.3) % 1;
      if (f > 0.8) return s;
    }
  };
  const kindAt = (s, l) => {
    const v = vn(s / 8, l / 8, 881) + (R() - 0.5) * 0.5;
    return v > 0.6 ? 'cwrust' : v < -0.6 ? 'cwsage' : 'cwbrush';
  };
  //
  //
  const island = (s, l, size, n, kind, sp = 2, tall = 0.9, fill = 0) => {
    const tone = R(),
      an = (R() - 0.5) * 0.6,
      ca = Math.cos(an),
      sa = Math.sin(an);
    for (let i = 0; i < n; i++) {
      const a = i ? gauss(R) * sp * 1.3 : 0,
        b = i ? gauss(R) * sp * 0.7 : 0,
        d = Math.min(1.4, Math.hypot(a / 1.3, b / 0.7) / sp);
      if (!ground(s + a * ca - b * sa, l + a * sa + b * ca) || !B.clear(G.s, G.l, -0.5)) continue;
      const k = size * (1.15 - 0.35 * d) * (0.85 + 0.3 * R()),
        nm = i && R() < 0.12 ? kindAt(s + 30, l) : kind;
      const h = fill
        ? Math.min(G.cap * fill * (1.05 - 0.25 * d), k * 1.8) * (0.9 + 0.15 * R())
        : k * tall * (nm === 'cwwillow' ? 1.3 : 1) * (0.85 + 0.3 * R());
      put(nm, k, h, tone * 0.7 + R() * 0.3, 0.06, 0.15 * R());
    }
    for (let i = 0; i < 2; i++) {
      const a = R() * 6.283;
      if (ground(s + Math.cos(a) * sp * 1.8, l + Math.sin(a) * sp) && B.clear(G.s, G.l, 0))
        put(kind, size * 0.8, 0.6 + 0.25 * R(), tone, 0.1);
    }
  };
  const saps = (s, l, n, h0, h1) => {
    for (let i = 0; i < n; i++)
      if (ground(s + (i ? gauss(R) * 1.3 : 0), l + (i ? gauss(R) * 1.1 : 0))) {
        const h = mix(h0, h1, i ? R() * 0.7 : 1);
        put('cwsap', h * 1.2, h, R(), 0.02);
      }
  };
  for (const it of B.items) {
    const kind = kindAt(it.s, it.l);
    if (it.kind === 'rock') {
      for (let i = 0; i < 6; i++) {
        const a = R() * 6.283,
          d = it.size * (1.5 + 1.5 * R());
        if (ground(it.s + Math.cos(a) * d, it.l + Math.sin(a) * d)) stone(it.size * (0.15 + 0.25 * R() ** 1.5));
      }
      //
      const a0 = it.l > 0 ? 3.0 : 0;
      for (let i = 0; i < 12; i++) {
        const a = a0 + 3.4 * R(),
          d = it.size * (1.4 + 1.0 * R());
        if (ground(it.s + Math.cos(a) * d, it.l + Math.sin(a) * d)) {
          const k = 1.0 + 0.6 * R();
          put(
            R() < 0.8 ? kind : 'cwwillow',
            k,
            it.l > 0 ? G.cap * (0.7 + 0.3 * R()) : it.size * (0.7 + 0.6 * R()),
            R(),
          );
        }
      }
    } else if (it.kind === 'log') {
      const A = { ...S.track(it.a[0], it.a[2]) },
        C = { ...S.track(it.b[0], it.b[2]) };
      for (let i = 0; i < 10; i++) {
        const u = R(),
          o = (R() < 0.8 ? -1 : 1) * Math.sign(it.l) * (1.2 + R());
        if (ground(mix(A.s, C.s, u) + gauss(R) * 0.4, mix(A.lat, C.lat, u) + o)) {
          const k = 0.9 + 0.5 * R();
          put(kind, k, k * 1.1, R());
        }
      }
    } else if (it.kind === 'stump') {
      const k = R() < 0.3 && K.stub !== undefined ? K.stub : K.stump;
      if (k !== undefined) {
        ground(it.s, it.l, 9, true);
        emit(k, G.y - 0.05, it.rad, it.h * (k === K.stub ? 0.8 : 1), R(), 0, R() < 0.6 ? grey() : R());
      }
      for (let i = 0; i < 3; i++) {
        const a = R() * 6.283,
          d = it.rad + 0.8;
        if (ground(it.s + Math.cos(a) * d, it.l + Math.sin(a) * d)) put('cwbrush', 0.8, 0.4 + 0.2 * R(), R());
      }
    }
  }
  //
  const MIX = ['cwbrush', 'cwwillow', 'cwbrush', 'cwrust', 'cwbrush', 'cwsage', 'cwbrush', 'cwwillow', 'cwbrush'];
  let mi = 0;
  for (let s = B.s0 + 1; s < B.s1; s += 3.0 / amt)
    for (let l = 9; l < B.l1; l += 4.5 / amt) {
      const ss_ = s + R() * 2.5,
        ll = l + R() * 4;
      if (!B.free(ss_, ll) || !B.clear(ss_, ll, -0.3)) continue;
      const p = S.at(ss_, ll),
        rim = ss(9, 0, B.rimAt(ss_) - ll),
        w = B.thick(p[0], p[2]) + 0.4 * rim;
      if (R() > 0.8 + 0.4 * w) continue;
      if (R() < 0.13 && B.capAt(ss_, ll) > 1.3) saps(ss_, ll, 4, 1.2, 2.4);
      else
        island(
          ss_,
          ll,
          1.3 + 0.4 * R() + 0.2 * rim,
          7 + ((R() * 4) | 0),
          MIX[(mi++ * 4 + ((R() * 2) | 0)) % MIX.length],
          1.6 + 0.7 * R(),
          1,
          1.0,
        );
    }
  //
  for (let s = B.s0; s < B.s1; s += 1.2)
    for (let l = 4; l < B.l1; l += 1.5) {
      const ss_ = s + R() * 1.2,
        ll = l + R() * 1.5;
      if (!B.free(ss_, ll)) continue;
      const fan = vn(ss_ / 5, ll / 6, 891),
        q = R();
      if (ll < 14 && fan > 0.05 && q < 0.4) {
        if (ground(ss_, ll)) stone(0.2 + 0.45 * R() ** 2);
      } else if (q > 0.975 && B.clear(ss_, ll, 0.5) && ground(ss_, ll)) stone(0.5 + 0.4 * R(), 0.2, 1);
    }
  //
  for (let s = B.s0 + 1; s < B.s1; s += 3.6 / amt)
    for (let l = -7; l > B.l0 + 2; l -= 5 / amt) {
      const ss_ = s + R() * 3,
        ll = l - R() * 4;
      if (!B.free(ss_, ll) || !B.clear(ss_, ll, -0.3) || B.rel(ss_, ll) < -4) continue;
      const p = S.at(ss_, ll);
      if (R() > 0.75 + 0.4 * B.thick(p[0], p[2])) continue;
      const q = R(),
        far = ss(10, 24, -ll);
      if (q < 0.35) saps(ss_, ll, 4, 2 + 2 * far, 2.8 + 3.6 * far);
      else
        island(
          ss_,
          ll,
          1.5 + 1.0 * far + 0.4 * R(),
          6 + ((R() * 4) | 0),
          q < 0.7 ? 'cwwillow' : MIX[mi++ % MIX.length],
          2.2,
          1.2 + 0.6 * far,
        );
    }
  return (where.length - n0) / 2;
}
