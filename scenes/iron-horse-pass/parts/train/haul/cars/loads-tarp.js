//
//
import {
  K,
  MOVE,
  C,
  S,
  L,
  PI,
  sat,
  sstep,
  hash,
  noise2,
  fbm,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  len,
  lerp,
  lerp3,
  clamp,
  shade,
  mixc,
  rng,
  sheet,
  looseSheet,
  moveBy,
  torus,
  tail,
  moving,
  hull2,
} from './loads-kit.js';

/*                                       */
const ridge = (x) => {
  const f = x - Math.floor(x),
    a = Math.abs(f * 2 - 1);
  return 1 - 2 * Math.pow(a, 0.75);
};

/* 
                                                                                          
                                                                                    
 */
export function foldField(seed, ties, o = {}) {
  const R = rng(seed),
    amp = o.amp ?? 0.1,
    drop = o.drop ?? 1.5;
  const T = [...ties].sort((p, q) => p - q);
  const pleats = [];
  for (let c = (o.a0 ?? -20) + R() * 0.3; c < (o.a1 ?? 20); c += 0.38 + R() * 0.5)
    pleats.push({ c, w: 0.1 + R() * 0.13, k: 0.55 + R() * 0.8, lean: (R() - 0.5) * 0.7, s0: R() * 0.35, ph: R() * 6 });
  const fans = T.map((t) => {
    const F = [];
    const n = 5;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      F.push({
        ang: side * (0.35 + 0.32 * (i >> 1) + R() * 0.15),
        l: 0.7 + R() * 0.7,
        w: 0.035 + R() * 0.03,
        k: 0.6 + R() * 0.6,
      });
    }
    return { t, F, ph: R() * 6 };
  });
  return (a, d) => {
    let i = 0;
    while (i < T.length && T[i] < a) i++;
    const l = i > 0 ? T[i - 1] : (T[0] ?? a) - 1.6,
      r = i < T.length ? T[i] : (T[T.length - 1] ?? a) + 1.6;
    const td = Math.min(i > 0 ? a - l : 9, i < T.length ? r - a : 9);
    const slack = sstep(0.03, 0.4, td),
      span = r - l,
      u = sat((a - l) / span),
      mid = Math.sin(u * PI);
    const hang = sstep(0.02, 0.45, d),
      dn = sat(d / drop);
    let h = 0;
    //
    for (const p of pleats) {
      const x = a - p.c - p.lean * d * 0.5 - 0.05 * Math.sin(d * 2.5 + p.ph);
      if (Math.abs(x) > p.w * 4) continue;
      const w = p.w * (0.6 + 0.8 * dn),
        g = Math.exp(-(x * x) / (w * w));
      h += p.k * g * sstep(p.s0, p.s0 + 0.5, d) * (0.5 + 0.7 * dn);
    }
    h *= 0.25 + 0.75 * slack;
    //
    const inside = i > 0 && i < T.length ? 1 : 0.35;
    const sw = d - (0.15 + 0.45 * span) * mid - 0.08 * noise2(a * 2 + seed, d);
    const swag = ridge(sw * 2.3 + seed * 0.37) * (0.5 + 0.5 * noise2(a * 1.3 + seed, d * 1.1));
    h += 0.55 * swag * mid * inside * hang * (1 - 0.5 * dn);
    //
    h += 0.7 * mid * inside * Math.sin(Math.min(1, dn * 1.05) * PI) * slack;
    //
    let cr = 0;
    for (const f of fans) {
      const x = a - f.t;
      if (Math.abs(x) > 1.6) continue;
      for (const q of f.F)
        for (const e of [0, 1]) {
          const y = e ? drop - d : d;
          if (y < 0) continue;
          const ang = e ? -q.ang * 1.2 : q.ang,
            ca = Math.cos(ang),
            sa = Math.sin(ang);
          const al = x * sa + y * ca;
          if (al < 0 || al > q.l) continue;
          const pe = x * ca - y * sa,
            w = q.w * (1 + al * 1.5);
          if (Math.abs(pe) > w * 3) continue;
          cr += q.k * Math.exp(-(pe * pe) / (w * w)) * Math.sin(PI * Math.min(1, al / q.l)) * (e ? 0.8 : 1);
        }
    }
    h += cr * 0.75;
    //
    h += 0.25 * (fbm(a * 2.2 + seed, d * 2.2) - 0.5) * slack;
    return { h: h * amp * (0.15 + 0.85 * hang) * (0.2 + 0.8 * sstep(0, 0.12, td)), slack, lift: mid * inside, td };
  };
}

/*                                                                                                             */
export function softFolds(seed, ties, o = {}) {
  const R = rng(seed),
    amp = o.amp ?? 0.1,
    drop = o.drop ?? 1.5;
  const T = [...ties].sort((p, q) => p - q),
    folds = [];
  for (const t of T)
    for (const sd of [-1, 1])
      folds.push({
        c: t + sd * (0.12 + R() * 0.1),
        lean: sd * (0.12 + R() * 0.22),
        w: 0.1 + R() * 0.06,
        k: 0.7 + R() * 0.5,
        ph: R() * 6,
      });
  for (const [c, sd] of o.corners || [])
    for (let i = 0; i < 2; i++)
      folds.push({
        c: c + sd * (0.08 + i * 0.22),
        lean: sd * (0.1 + i * 0.25 + R() * 0.1),
        w: 0.12 + R() * 0.05,
        k: 1.0 - i * 0.3,
        ph: R() * 6,
      });
  return (a, d) => {
    let i = 0;
    while (i < T.length && T[i] < a) i++;
    const l = i > 0 ? T[i - 1] : (T[0] ?? a) - 1.6,
      r = i < T.length ? T[i] : (T[T.length - 1] ?? a) + 1.6;
    const td = Math.min(i > 0 ? a - l : 9, i < T.length ? r - a : 9);
    const slack = sstep(0.03, 0.45, td),
      span = r - l,
      u = sat((a - l) / span),
      mid = Math.sin(u * PI);
    const hang = sstep(0.0, 0.4, d),
      dn = sat(d / drop),
      inside = i > 0 && i < T.length ? 1 : 0.4;
    let h = 0;
    for (const f of folds) {
      const x = a - f.c - f.lean * d - 0.03 * Math.sin(d * 2 + f.ph),
        w = f.w * (0.7 + 1.0 * dn);
      if (x < 3 * w && x > -3 * w) h += f.k * Math.exp(-(x * x) / (w * w)) * (0.6 + 0.6 * dn);
    }
    const sw = d - (0.25 + 0.4 * span) * mid;
    h += 0.5 * Math.exp(-(sw * sw) / 0.03) * mid * inside;
    h += 0.7 * mid * inside * Math.sin(Math.min(1, dn * 1.05) * PI) * slack;
    h += 0.3 * (noise2(a * 1.2 + seed, d * 1.0) - 0.5) * slack;
    return { h: h * amp * (0.15 + 0.85 * hang) * (0.25 + 0.75 * sstep(0, 0.2, td)), slack, lift: mid * inside, td };
  };
}

/*                           */
export function canvasCol(base, x, y, dn, edge, seed = 0, fade = 0.25) {
  const n1 = fbm(x * 0.7 + 3 + seed, y * 0.7);
  let c = mixc(base, shade(mixc(base, [0.6, 0.58, 0.52], fade), 1.18), sstep(0.4, 0.7, n1) * 0.8);
  c = mixc(
    c,
    [0.24, 0.2, 0.15],
    sstep(0.55, 1.1, dn) * 0.4 + sstep(0.58, 0.78, fbm(x * 1.8 + 9 + seed, y * 1.8)) * 0.3,
  );
  if (edge < 0.08) c = shade(c, 0.8);
  return c;
}

/*                                                                                                        */
export function sunFade(c, s, t, k) {
  if (k <= 0.01) return c;
  const n = fbm(s * 0.8 + 21, t * 0.9 + 5),
    bolt = hash(Math.floor(s / 0.9) + 3.1);
  const f = sat(k * (0.45 + 0.9 * (n - 0.35) + 0.3 * (bolt - 0.5)));
  return mixc(c, [0.31, 0.32, 0.32], f * 0.75);
}

/* 
                                                                                                              
                                                                                                                    
                                                                 
 */
export function drape(g, o) {
  const lod = g.lod,
    { xa, xb, hw } = o,
    rc = o.rc ?? 0.08,
    amp = o.amp ?? 0.1,
    gap = o.gap ?? 0.03,
    seed = o.seed ?? 3;
  const top = typeof o.top === 'function' ? o.top : () => o.top;
  const drop = o.drop ?? 1.5,
    dA = o.dropA ?? 0,
    dB = o.dropB ?? 0;
  const ties = o.ties || [],
    tiesE = o.tiesE || [-hw * 0.55, hw * 0.5];
  const soft = !!o.soft,
    cs = [...(dA ? [[xa, 1]] : []), ...(dB ? [[xb, -1]] : [])],
    ce = [
      [-hw, 1],
      [hw, -1],
    ];
  const FS = soft
    ? {
        1: softFolds(seed, ties, { amp, drop, corners: cs }),
        '-1': softFolds(seed + 7, ties, { amp, drop, corners: cs }),
      }
    : {
        1: foldField(seed, ties, { amp, drop, a0: xa - 1, a1: xb + 1 }),
        '-1': foldField(seed + 7, ties, { amp, drop, a0: xa - 1, a1: xb + 1 }),
      };
  const FE = soft
    ? {
        1: softFolds(seed + 13, tiesE, { amp: amp * 0.9, drop: dB || 1, corners: ce }),
        '-1': softFolds(seed + 17, tiesE, { amp: amp * 0.9, drop: dA || 1, corners: ce }),
      }
    : {
        1: foldField(seed + 13, tiesE, { amp: amp * 0.9, drop: dB || 1, a0: -hw - 1, a1: hw + 1 }),
        '-1': foldField(seed + 17, tiesE, { amp: amp * 0.9, drop: dA || 1, a0: -hw - 1, a1: hw + 1 }),
      };
  const hemF = o.hem || ((x, sg) => drop * (1 + 0.06 * Math.sin(x * 2.3 + sg * 2)));
  const arcL = (rc * PI) / 2;
  //
  const R = rng(seed * 3 + 1),
    TC = [];
  if (soft)
    for (const t of ties)
      for (const sg of [-1, 1])
        TC.push({ x: t + 0.1, z: sg * hw, ang: (R() - 0.5) * 0.8, sg, l: 0.9 + R() * 0.5, w: 0.14 + R() * 0.05 });
  else
    for (const t of ties)
      for (const sg of [-1, 1])
        for (let k = 0; k < 3; k++)
          TC.push({
            x: t,
            z: sg * hw,
            ang: (k - 1) * 0.7 + (R() - 0.5) * 0.3,
            sg,
            l: 0.8 + R() * 0.9,
            w: 0.05 + R() * 0.04,
          });
  for (const c of TC) {
    c.ca = Math.cos(c.ang);
    c.sa = Math.sin(c.ang);
  }
  const topH = (x, z) => {
    let h = 0.012 + 0.025 * fbm(x * 1.3 + seed, z * 1.3);
    for (const c of TC) {
      const dx = x - c.x,
        dz = (c.z - z) * c.sg,
        ca = c.ca,
        sa = c.sa,
        al = dx * sa + dz * ca;
      if (al < 0 || al > c.l) continue;
      const pe = dx * ca - dz * sa,
        w = c.w * (1 + al);
      if (pe > 3 * w || pe < -3 * w) continue;
      h += amp * 0.45 * Math.exp(-(pe * pe) / (w * w)) * Math.sin((PI * al) / c.l);
    }
    let td = 9;
    for (const t of ties) td = Math.min(td, Math.abs(x - t));
    const sl = sstep(0.05, 0.6, td);
    h += sl * (o.puff ?? 0.06) * (0.6 + 0.6 * noise2(x * 0.9 + seed, z * 0.8)) * (1 - 0.6 * (z / hw) ** 4);
    if (!soft)
      h +=
        amp *
        0.3 *
        sl *
        Math.max(0, ridge(x * 1.1 + z * 0.7 + noise2(x, z + seed) * 1.5)) *
        sstep(0.4, 0.7, noise2(x * 0.8, z * 0.8 + 4));
    return h * (0.4 + 0.6 * sl);
  };
  const at = (s, t, extra = 0) => {
    const sg = t < 0 ? -1 : 1,
      at_ = Math.abs(t);
    const ex = s > xb ? 1 : s < xa ? -1 : 0,
      es = ex > 0 ? s - xb : ex < 0 ? xa - s : 0,
      et = Math.max(0, at_ - hw);
    const x = clamp(s, xa, xb),
      z = sg * Math.min(at_, hw);
    const down = Math.max(es, et) + 0.0 * Math.min(es, et),
      corner = Math.min(es, et);
    let ox = es,
      oz = et;
    const ol = Math.hypot(ox, oz) || 1;
    ox = (ox / ol) * ex;
    oz = (oz / ol) * sg;
    const ang = Math.min(down, arcL) / rc,
      fall = Math.max(0, down - arcL);
    const y0 = top(x, z) + gap;
    const th = topH(x, z);
    let d = th,
      lift = 0,
      slack = 0,
      fold = 0;
    if (down > 0) {
      const wE = es / (es + et);
      const a = et > 0 ? FS[sg](x, down) : null,
        b = es > 0 ? FE[ex](z, down) : null;
      fold = (a ? a.h * (1 - wE) : 0) + (b ? b.h * wE : 0);
      lift = (a ? a.lift * (1 - wE) : 0) + (b ? b.lift * wE : 0);
      slack = (a ? a.slack * (1 - wE) : 0) + (b ? b.slack * wE : 0);
      let dd = gap + Math.max(-gap * 0.6, fold + amp * 0.25 * slack * sstep(0.05, 0.4, down));
      if (o.maxOut) dd = o.maxOut * Math.tanh(dd / o.maxOut);
      //
      if (corner > 0) {
        const q = Math.atan2(et, es);
        dd += Math.min(corner, 0.6) * 0.2 * (0.55 + 0.45 * (soft ? Math.sin(q * 8 + seed) : ridge(q * 3.2 + seed)));
      }
      d = lerp(th, dd, sstep(0, 0.25, down));
    }
    const ca = Math.cos(ang),
      sa = Math.sin(ang),
      n = [ox * sa, ca, oz * sa];
    const out = rc * sa,
      dd = d + extra;
    const hemD = es > et ? (ex > 0 ? dB : dA) : hemF(x, sg);
    const up = (o.scallop ?? 0.12) * lift * sstep(hemD * 0.4, hemD, down);
    return {
      p: [x + ox * out + n[0] * dd, y0 - rc * (1 - ca) - fall + n[1] * dd + up, z + oz * out + n[2] * dd],
      n,
      d,
      fold,
      down,
      slack,
    };
  };
  const s0 = xa - dA,
    s1 = xb + dB;
  const map = (u, v) => {
    const s = lerp(s0, s1, u),
      sg = v < 0.5 ? -1 : 1;
    return [s, sg * Math.abs(v * 2 - 1) * (hw + hemF(clamp(s, xa, xb), sg))];
  };
  const lenU = s1 - s0,
    lenV = 2 * (hw + drop),
    cell = o.cell || [0.055, 0.11, 0.45];
  const nu = Math.max(4, Math.round(lenU / cell[lod])),
    nv = Math.max(4, Math.round(lenV / cell[lod]));
  const cache = new Array((nu + 1) * (nv + 1)),
    get = (u, v) => {
      const k = Math.round(u * nu) * (nv + 1) + Math.round(v * nv);
      let r = cache[k];
      if (!r) {
        const [s, t] = map(u, v);
        r = at(s, t);
        r.s = s;
        r.t = t;
        cache[k] = r;
      }
      return r;
    };
  const base = o.col;
  S(g, K.CANVAS, base, o.wear ?? 0.5);
  const col = (u, v) => {
    const r = get(u, v),
      edge = Math.min(r.s - s0, s1 - r.s, hw + hemF(clamp(r.s, xa, xb), r.t < 0 ? -1 : 1) - Math.abs(r.t));
    let c = canvasCol(base, r.s, r.t, r.down / drop, edge, seed, o.fade);
    if (o.sun)
      c = sunFade(
        c,
        r.s,
        r.t,
        o.sun * (1 - sstep(-0.1, 0.75, r.down + (noise2(r.s * 1.3 + 4, r.t * 1.3) - 0.5) * 0.5)),
      );
    if (o.patch) c = o.patch(c, r.s, r.t);
    const k = r.down > 0.1 ? sat(0.5 + r.fold / (amp * 1.3)) : sat(0.45 + r.d / 0.12);
    return [...shade(c, 0.78 + 0.3 * k), 0.55 + 0.45 * k];
  };
  //
  const emit = () =>
    sheet(g, nu, nv, (u, v) => get(u, v).p, {
      flip: true,
      uv: soft
        ? (u, v) => {
            const [s, t] = map(u, v);
            return [s * 1.0, t * 0.3];
          }
        : (u, v) => map(u, v),
      col,
      two: lod < 2 && o.two !== false,
      back: 0.7,
    });
  if (o.billow && lod < 2) {
    const W = nv + 1,
      cnt = (nu + 1) * W;
    moveBy(
      g,
      MOVE.BILLOW,
      emit,
      (i) => {
        const k = i % cnt,
          r = get(Math.floor(k / W) / nu, (k % W) / nv);
        return o.billow * r.slack * sstep(0.2, 0.8, r.down) * sstep(0.75, 0.95, Math.abs(r.n[2]));
      },
      o.phase ?? 0.3,
    );
  } else emit();
  return { at, hemF, hw, xa, xb, s0, s1, ties, tiesE, dA, dB };
}

/*                                                              */
export function lashOver(g, T, x, o = {}) {
  const lod = g.lod;
  if (lod === 2 && !o.far) return null;
  const N = L(g, 36, 20, 10),
    P = [],
    r = o.r || 0.02,
    ay = o.ay ?? 1.15,
    az = o.az ?? 1.47,
    sk = o.skew || 0;
  const h0 = T.hw + T.hemF(x, -1),
    h1 = T.hw + T.hemF(x, 1);
  P.push([x - sk + 0.04, ay, -az]);
  for (let k = 0; k <= N; k++) {
    const t = lerp(-h0, h1, k / N);
    P.push(T.at(x + (sk * t) / h1, t, r * 0.8).p);
  }
  P.push([x + sk - 0.04, ay, az]);
  S(g, o.kind ?? K.ROPE, o.col || C.rope, o.wear);
  g.tube(P, lod ? r * 1.5 : r, 5, { minSeg: 3, caps: false });
  if (!lod && !o.kind)
    for (const p of [P[0], P[P.length - 1]])
      for (let k = 0; k < 3; k++)
        torus(g, [p[0], p[1] + 0.14 + k * 0.035, p[2] * 0.99], [0, 1, 0], r * 1.6, r * 0.7, 8, 4);
  return P;
}
