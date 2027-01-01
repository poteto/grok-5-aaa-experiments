import {
  TAU,
  PI,
  clamp,
  sat,
  lerp,
  sstep,
  rng,
  add,
  sub,
  mul,
  dot,
  cross,
  norm,
  noise3,
  ihash,
  MAT,
  grid,
} from '../gen/core.js';
import { SNOW_C } from '../gen/mesh.js';

export function frameAt(C, s) {
  const f = C.at(clamp(s, 0, C.L));
  if (s < 0 || s > C.L) f.p = add(f.p, f.d, s < 0 ? s : s - C.L);
  const side = norm([f.d[2], 0, -f.d[0]]);
  let up = cross(side, f.d);
  if (up[1] < 0) up = mul(up, -1);
  const th0 = Math.atan2(dot(up, f.v), dot(up, f.u)),
    tg = [0, 1, 2].map((c) => -f.u[c] * Math.sin(th0) + f.v[c] * Math.cos(th0));
  return { f, side, up, th0, sg: dot(side, tg) > 0 ? 1 : -1 };
}

export function support(C, surf, s0, s1) {
  const ds = 0.03,
    ns = Math.max(2, Math.ceil((s1 - s0) / ds)),
    na = 24,
    A = 2.4;
  const raw = new Float32Array((ns + 1) * (na + 1)),
    out = new Float32Array(raw.length);
  for (let i = 0; i <= ns; i++) {
    const s = clamp(s0 + i * ds, 0, C.L),
      F = frameAt(C, s);
    for (let k = 0; k <= na; k++) raw[i * (na + 1) + k] = surf(s, F.th0 + F.sg * ((k / na) * 2 - 1) * A);
  }
  const W = na + 1,
    tmp = new Float32Array(raw.length);
  for (let i = 0; i <= ns; i++)
    for (let k = 0; k <= na; k++) {
      let m = 0;
      for (let q = -2; q <= 2; q++) m += raw[i * W + clamp(k + q, 0, na)];
      tmp[i * W + k] = m / 5 + 0.006;
    }
  for (let i = 0; i <= ns; i++)
    for (let k = 0; k <= na; k++) {
      let m = 0,
        w = 0;
      for (let q = -8; q <= 8; q++) {
        const g = 9 - Math.abs(q);
        m += tmp[clamp(i + q, 0, ns) * W + k] * g;
        w += g;
      }
      out[i * W + k] = m / w;
    }
  return (s, an) => {
    const x = clamp((s - s0) / ds, 0, ns - 0.001),
      y = clamp((an / A + 1) * 0.5 * na, 0, na - 0.001),
      i = x | 0,
      k = y | 0,
      u = x - i,
      v = y - k,
      o = i * (na + 1) + k,
      W = na + 1;
    return (out[o] * (1 - v) + out[o + 1] * v) * (1 - u) + (out[o + W] * (1 - v) + out[o + W + 1] * v) * u;
  };
}

export function planCap(slabs, H0, seed, cam, o = {}) {
  const R = rng(seed * 131 + 17),
    K = o.k ?? 1,
    secs = [],
    gaps = [],
    zs = clamp(H0 / 0.124, 0.8, 1.3),
    bk = (o.bold ?? 1) * K;
  const sorted = slabs.slice().sort((a, b) => a.s0 - b.s0);
  if (!sorted.length) return { secs, gaps, H0 };
  const along = (s, f) => {
    let v = 0,
      w = 0;
    for (const S of sorted) {
      const d = Math.max(0, S.s0 - s + 0.15, s - S.s1 + 0.15),
        k = Math.exp(-((d / 0.25) ** 2)) + 1e-4 / (1 + d);
      v += f(S) * k;
      w += k;
    }
    return v / w;
  };
  const s0 = sorted[0].s0 + (o.trim ?? 0),
    s1 = sorted[sorted.length - 1].s1 - (o.trim1 ?? 0);
  const spec = o.lens || [
    [0.2, 1.1, 0, 1.1, 0.1],
    [0.72, 1.0, 0, 1.0, 0.08],
    [1, 0.95, 0.3, 1.3, -0.1],
  ];
  const brkAt = o.brk ?? 0,
    g = (0.17 * zs * K * (o.gap ?? 1)) / 2,
    flat = o.flat ?? 0.5;
  let t0 = s0;
  const all = spec.map((q, i) => {
    const a = t0,
      b = i === spec.length - 1 ? s1 : lerp(s0, s1, q[0]);
    t0 = b;
    const mid = (a + b) / 2;
    return {
      a,
      b,
      dep:
        lerp(1, q[1], bk) *
        lerp(
          along(mid, (S) => S.d),
          1,
          o.even ?? 0.6,
        ),
      slide: cam * q[2] * bk,
      lip: lerp(1, q[3], bk),
      tilt: q[4] * bk,
      crown: R.range(0.3, 0.7),
      lean: cam * R.range(-0.15, 0.25) * bk,
      raw: q[2],
      sk: R.range(0.1, 0.16) * R.sign(),
    };
  });
  const runs = [];
  if (brkAt >= 0 && brkAt < all.length - 1) {
    const m = all[brkAt].b;
    all[brkAt].b = m - g;
    all[brkAt + 1].a = m + g;
    gaps.push({ s: m, s0: m - g, s1: m + g, dir: cam, fresh: 1 });
    runs.push(
      { lens: all.slice(0, brkAt + 1), e: ['round', 'snap'] },
      { lens: all.slice(brkAt + 1), e: ['snap', 'round'] },
    );
  } else runs.push({ lens: all, e: ['round', 'round'] });
  const calm = all.filter((L) => L.raw < 0.2).sort((p, q) => q.b - q.a - (p.b - p.a))[0];
  let prev = null;
  for (const P of runs) {
    const lens = P.lens,
      a = lens[0].a,
      b = lens[lens.length - 1].b;
    const cr = lerp(0.16, 0.06, flat);
    const dOf = (L, s) => {
      const t = sat((s - L.a) / (L.b - L.a)),
        c = t < L.crown ? t / L.crown : (1 - t) / (1 - L.crown);
      return L.dep * (1 + L.tilt * (t - 0.5)) * lerp(1, 1 - cr * 0.6 + cr * Math.sin((sat(c) * PI) / 2), bk);
    };
    const jw = 0.16 * zs;
    const mix = (s, f) => {
      let v = f(lens[0], s);
      for (let i = 1; i < lens.length; i++) {
        const k = sstep(-jw, jw, s - lens[i].a);
        if (k > 0) v = lerp(v, f(lens[i], s), k);
      }
      return v;
    };
    const sec = {
      s0: a,
      s1: b,
      role: 'run',
      sd: R() * 50,
      d: 1,
      lens,
      flat,
      dAt: (s) => mix(s, dOf),
      slideAt: (s) => mix(s, (L) => L.slide),
      lipAt: (s) => mix(s, (L) => L.lip),
      leanAt: (s) => mix(s, (L) => L.lean),
      w: [along((a + b) / 2, (S) => S.w[0]) * (o.wide ?? 1), along((a + b) / 2, (S) => S.w[1]) * (o.wide ?? 1)],
      slide: 0,
      rise: o.rise ?? 0,
      hangK: o.hang ?? 1,
      over: 0.6 + 0.5 * along((a + b) / 2, (S) => S.over),
      end: P.e,
      skew: [R.gauss() * 0.05, R.gauss() * 0.05],
      bites: [],
      cracks: [],
      lumps: [],
      lobes: [[], []],
      sags: [],
    };
    if (prev && P.e[0] === 'snap') sec.skew[0] = prev.skew[1];
    lens.forEach((L, i) => {
      const ll = L.b - L.a;
      if (i)
        sec.cracks.push({
          s: L.a,
          sk: 0.02,
          w: 0.08 * zs,
          dep: (o.crease ?? 0.16) * bk,
          from: -1.2,
          dir: cam,
          drop: 0,
        });
      if (L === calm && o.chip !== 0)
        sec.bites.push({
          s: lerp(L.a, L.b, o.chip ?? R.range(0.55, 0.75)),
          l: R.range(0.2, 0.26) * zs,
          dir: cam,
          dep: 0.3 * bk,
        });
      const ncl = ll > 0.45 ? Math.max(1, Math.round(ll / 1.3)) : 0;
      for (let c = 0; c < ncl; c++) {
        const cs = clamp(
            lerp(L.a + 0.15, L.b - 0.15, (c + R.range(0.2, 0.8)) / ncl),
            Math.min(a + 0.35, (a + b) / 2),
            Math.max(b - 0.35, (a + b) / 2),
          ),
          cu = R.range(-0.3, 0.3),
          big = R.range(0.1, 0.14) * zs;
        sec.lumps.push({
          s: cs,
          u: cu,
          rx: big * R.range(1.2, 1.7),
          ry: big,
          h: big * R.range(0.2, 0.28) * K * (o.clump ?? 1),
          rot: R() * 3,
          sd: R() * 50,
        });
        if (R() < 0.6) {
          const r = big * R.range(0.5, 0.65);
          sec.lumps.push({
            s: cs + R.sign() * big * 1.3,
            u: clamp(cu + R.gauss() * 0.35, -0.8, 0.8),
            rx: r * 1.2,
            ry: r,
            h: r * 0.4 * K * (o.clump ?? 1),
            rot: R() * 3,
            sd: R() * 50,
          });
        }
      }
    });
    for (const L of sec.lobes)
      for (let t = a + R.range(0.25, 0.45); t < b - 0.15;) {
        const big = R() < 0.55,
          r = (big ? R.range(0.2, 0.3) : R.range(0.12, 0.16)) * zs;
        L.push([t, r, big ? R.range(1.1, 1.6) : R.range(0.5, 0.9)]);
        t += r + R.range(0.4, 0.8) * zs;
      }
    secs.push(sec);
    prev = sec;
  }
  return { secs, gaps, H0 };
}

function lumpAt(list, s, x, span) {
  let up = 0,
    dn = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i],
      ds = s - c.s;
    if (ds > 0.35 || ds < -0.35) continue;
    const dx = x - c.u * span,
      ca = Math.cos(c.rot),
      sa = Math.sin(c.rot);
    const a = (ds * ca + dx * sa) / c.rx,
      b = (-ds * sa + dx * ca) / c.ry;
    let q = a * a + b * b;
    if (q > 2.2) continue;
    q = Math.sqrt(q) * (1 + 0.28 * noise3(a * 1.1 + c.sd, b * 1.1, c.sd));
    if (q >= 1.25) continue;
    if (c.h > 0) {
      const core = Math.sqrt(Math.max(0, 1 - q * q)),
        skirt = 0.3 * sstep(1.25, 0.6, q);
      const v = c.h * Math.max(Math.pow(core, 0.8) * 0.9 + skirt * 0.4, skirt);
      up = Math.max(up, v) + 0.25 * Math.min(up, v);
    } else dn = Math.min(dn, c.h * sstep(1.1, 0.2, q));
  }
  return up + dn;
}

function facet(x, y, sd) {
  const cx = Math.floor(x),
    cy = Math.floor(y);
  let b1 = 9,
    b2 = 9,
    v = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const px = cx + i + ihash(cx + i, cy + j, sd),
        py = cy + j + ihash(cx + i, cy + j, sd + 7),
        d = Math.hypot(px - x, py - y);
      if (d < b1) {
        b2 = b1;
        b1 = d;
        v = ihash(cx + i, cy + j, sd + 3) - 0.5 + (x - px) * (ihash(cx + i, cy + j, sd + 5) - 0.5);
      } else if (d < b2) b2 = d;
    }
  return v - 0.25 * sstep(0.15, 0, b2 - b1);
}

export function snowV(M, rec, p, b, core, th, lip, ao, form, brk, u, v) {
  const i = M.v(p[0], p[1], p[2], SNOW_C[0], SNOW_C[1], SNOW_C[2], 0.6, ao, MAT.SNOW, u, v, th, 0, 0, 0);
  rec.base.push(b[0], b[1], b[2]);
  rec.th.push(th);
  rec.lip.push(lip);
  rec.core.push(core[0], core[1], core[2]);
  rec.form.push(form);
  rec.brk.push(brk);
  return i;
}

export function orient(M, v0, i0, rec, n0) {
  M.smooth(v0, i0);
  let s = 0;
  for (let i = v0; i < M.n; i += 3) {
    const o = (i - n0) * 3;
    s +=
      M.N[i * 3] * (M.P[i * 3] - rec.core[o]) +
      M.N[i * 3 + 1] * (M.P[i * 3 + 1] - rec.core[o + 1]) +
      M.N[i * 3 + 2] * (M.P[i * 3 + 2] - rec.core[o + 2]);
  }
  if (s < 0) {
    for (let i = v0 * 3; i < M.n * 3; i++) M.N[i] = -M.N[i];
    for (let i = i0; i < M.ni; i += 3) {
      const t = M.I[i + 1];
      M.I[i + 1] = M.I[i + 2];
      M.I[i + 2] = t;
    }
  }
}

export function buildSection(M, rec, n0, C, rad, sec, H0, edge, K = 1) {
  const L = sec.s1 - sec.s0,
    sd = sec.sd,
    r0 = C.at((sec.s0 + sec.s1) / 2).r;
  let Hm = 0;
  for (let i = 0; i < 16; i++) Hm += (H0 * sec.dAt(lerp(sec.s0, sec.s1, (i + 0.5) / 16))) / 16;
  const nose = [0, 1].map((e) => Math.min(L * 0.25, sec.end[e] === 'round' ? Hm * 0.9 : Hm * 0.3));
  const taper = Math.min(L * 0.35, Hm * 2.0);
  const b0 = sec.s0 + nose[0],
    b1 = sec.s1 - nose[1];
  const ns = Math.max(6, Math.ceil((b1 - b0) / edge));
  const span = r0 * (sec.w[0] + sec.w[1]) * 0.5;
  const nT = clamp(Math.round((span * 3.2) / edge / 2) * 2, 12, 90),
    nL = clamp(Math.round((Hm * 1.0) / edge), 5, 12),
    nU = 3;
  const half = nT / 2,
    per = half + nL + nU,
    W = per * 2 + 1;
  const rowAt = (s) => {
    const t = sat((s - sec.s0) / L),
      F = frameAt(C, s);
    const swell = 1 + (0.12 * noise3(s * 1.3, sd, 1) + 0.05 * noise3(s * 3.5, sd, 4)) * (1 - 0.5 * sec.flat);
    let slide = sec.slideAt(s),
      sg = sat(Math.abs(slide) / 0.35);
    for (const q of sec.sags) {
      const d = (s - q.s) / q.l,
        k = sstep(-0.95, -0.65, d) * sstep(1.5, 0.2, d);
      slide += q.k * k;
      sg = Math.max(sg, k);
    }
    let H = H0 * lerp(sec.d, 1, sat(t * 2)) * sec.dAt(s) * swell;
    const lean = sec.leanAt(s),
      lipK = sec.lipAt(s);
    const w = [0, 0],
      lob = [0, 0],
      cut = [0, 0];
    for (let j = 0; j < 2; j++) {
      const dir = j ? 1 : -1;
      let l = 0;
      for (const [c, r, a] of sec.lobes[j]) {
        const d = (s - c) / r;
        if (d > -2.5 && d < 2.5) l += a * Math.exp(-d * d * 1.2);
      }
      lob[j] = (1 - Math.exp(-l * 1.2)) * Math.min(K, 1.3);
      let b = 0;
      for (const q of sec.bites)
        if (q.dir === dir) {
          const d = Math.abs(s - q.s) / q.l;
          b = Math.max(b, q.dep * sstep(1.2, 0.0, d * (s > q.s ? 0.8 : 1.4)));
        }
      cut[j] = b;
      w[j] = sec.w[j] * (0.95 + 0.1 * noise3(s * 2, sd + j * 7, 9)) + 0.14 * lob[j];
    }
    let ek = 1;
    for (let e = 0; e < 2; e++)
      if (sec.end[e] === 'round') {
        const d = e ? b1 - s : s - b0,
          k = sat(1 - d / taper);
        ek = Math.min(ek, 1 - 0.15 * k * k);
      }
    H *= ek;
    return { s, F, H, slide, w, lob, cut, ek, sg, lean, lipK };
  };
  const prof = new Float32Array(W * 8);
  const profile = (row) => {
    const { s, H, slide, w, lob, cut } = row;
    const rotA = slide * 0.5,
      cs_ = Math.cos(rotA),
      sn_ = Math.sin(rotA),
      shift = Math.sin(slide) * 0.5;
    const rc = rad(s, slide),
      top = rc * Math.cos(slide * 0.5) + H,
      ox = rc * shift;
    for (let j = 0; j < 2; j++) {
      const dir = j ? 1 : -1,
        lower = (dir * slide > 0 ? 1 : -0.5) * row.sg;
      const brk = sstep(0.0, 0.4, cut[j]) * 0.5;
      const ae = clamp(w[j], 0.5, 1.4),
        re = rad(s, slide + dir * ae),
        al = ae + dir * slide * 0.5;
      const ex = Math.sin(al) * re - dir * ox,
        ey = Math.cos(al) * re;
      const over =
        Hm *
        row.ek *
        row.ek *
        (0.25 + 0.22 * sec.over) *
        (0.6 + 1.0 * lob[j]) *
        row.lipK *
        lerp(0.5, 1, sat(K)) *
        (1 - 0.9 * brk) *
        (1 + 0.4 * Math.max(0, lower));
      let rho = clamp(lerp(H, Hm, 0.5) * (0.42 + 0.25 * lob[j]), 0.015, 0.12);
      rho = lerp(rho, rho * 0.7, brk);
      const xo = (ex + over) * (1 - cut[j] * 0.7) * lerp(0.7, 1, row.ek);
      const hang = (0.35 * lob[j] + 0.35 * Math.max(0, lower)) * Hm * (1 - brk) * sec.hangK - sec.rise * Hm;
      const bx = xo - rho * 0.8,
        xw = xo + dir * ox,
        wy = Math.sqrt(Math.max(0, re * re - xw * xw));
      const by = Math.min(
        top - 0.03,
        Math.max(
          top - H - 0.05 * Hm - hang + brk * 0.1 * H,
          Math.max(ey + rho * (0.9 - 0.8 * Math.min(1, (lob[j] + Math.max(0, lower)) * sec.hangK)), wy + rho * 0.7),
        ),
      );
      const put = (k, x, y, lip, form, b) => {
        const X = x * dir + ox,
          an = clamp(Math.atan2(X, y), -1.6, 1.6),
          rr = rad(s, rotA + an) * 0.96;
        const qx = Math.sin(an) * rr,
          qy = Math.cos(an) * rr;
        const c = (j ? per + k : per - k) * 8;
        prof[c] = X * cs_ + y * sn_;
        prof[c + 1] = y * cs_ - X * sn_;
        prof[c + 2] = qx * cs_ + qy * sn_;
        prof[c + 3] = qy * cs_ - qx * sn_;
        prof[c + 4] = Math.hypot(X - qx, y - qy);
        prof[c + 5] = lip;
        prof[c + 6] = form;
        prof[c + 7] = b;
      };
      const ax_ = bx + rho * 0.8,
        ay_ = top - by,
        pw = lerp(lerp(0.8, 0.6, sec.flat), 0.6, brk);
      for (let k = j ? 1 : 0; k <= half; k++) {
        const t = k / half,
          ph = (t * PI) / 2;
        const sx = Math.pow(Math.sin(ph), pw),
          sy = Math.pow(Math.max(0, Math.cos(ph)), pw);
        let x = ax_ * sx + dir * row.lean * H * 0.6 * sy * sy,
          y = by + ay_ * sy;
        let nx = Math.sin(ph) / ax_,
          ny = Math.cos(ph) / ay_;
        const nl = Math.hypot(nx, ny) || 1;
        nx /= nl;
        ny /= nl;
        const xm = dir * t * span;
        let lm =
          lumpAt(sec.lumps, s, xm, span) * (1 - sstep(0.4, 0.85, t)) +
          0.06 * H * K * noise3(s * 2.5, xm * 2.5, sd + 5) * (1 - t * 0.6);
        lm += 0.003 * noise3(s * 10, xm * 10, sd) * K * (1 - t * 0.7);
        let cr = 0,
          drop = 0;
        for (const c of sec.cracks) {
          const d = s - c.s - (c.sk * xm) / span - 0.015 * noise3(xm * 12, sd, 21),
            reach = sstep(c.from - 0.3, c.from + 0.3, dir * t * c.dir);
          const cw = c.w * (1 + 0.5 * noise3(xm * 6, c.s * 10, 5)),
            g = sat(1 - Math.abs(d) / (cw * (d > 0 ? 1.8 : 1.1))) * reach;
          cr = Math.max(cr, g * c.dep);
          drop = Math.max(drop, c.drop * reach * sstep(-c.w, c.w * 2, d) * sstep(0.6, 0.1, d));
        }
        const off = lm - cr * H * (1 - 0.6 * sstep(0.5, 1, t)) - drop * H * (1 - t);
        put(k, x + nx * off, y + ny * off, sstep(0.55, 1, t) * 0.8, off, sat(cr * 2));
      }
      const sweep = lerp(2.1, 1.2, brk);
      let lx = ax_,
        ly = by;
      const yb = Math.sqrt(Math.max(0.0004, re * re - Math.min(Math.abs(ax_ + dir * ox), re * 0.97) ** 2));
      for (let k = 1; k <= nL; k++) {
        const c = k / nL,
          ph = c * sweep;
        const wob = 1 + 0.06 * K * noise3(s * 10, c * 2 + j * 5, sd + 8) * Math.sin(c * PI);
        let x = bx + Math.cos(ph) * rho * 0.8 * wob,
          y = by - Math.sin(ph) * rho * wob * (1 + 0.35 * lob[j]);
        if (brk > 0) {
          const f = facet(s * 10, c * 2, (sd * 10) | 0) * 0.02 * K * Math.sin(c * PI);
          x = lerp(x, ax_ + f - 0.01 * c, brk);
          y = lerp(y, lerp(by, Math.min(by - 0.01, Math.max(yb, ey)), c), brk);
        }
        put(half + k, x, y, 1, -c * 0.02, brk);
        lx = x;
        ly = y;
      }
      const a2 = Math.min(al, Math.atan2(lx + dir * ox, ly)) - 0.1,
        r2 = rad(s, rotA + dir * a2) - 0.03,
        ux = Math.sin(a2) * r2 - dir * ox,
        uy = Math.cos(a2) * r2;
      for (let k = 1; k <= nU; k++) {
        const c = k / nU;
        put(half + nL + k, lerp(lx, ux, c), lerp(ly, uy, c), 1, -0.03, brk);
      }
    }
  };
  const v0 = M.n,
    i0 = M.ni;
  const nE = [0, 1].map((e) => clamp(Math.round((sec.end[e] === 'round' ? nose[e] * 1.7 : Hm * 1.2) / edge), 5, 18));
  const rows = [];
  for (let i = 0; i <= ns; i++) rows.push(rowAt(lerp(b0, b1, i / ns)));
  const emit = (row, c, e) => {
    const { F, s } = row,
      out = e ? 1 : -1,
      snap = sec.end[e] === 'snap';
    const rc = rad(s, row.slide),
      mx = Math.sin(row.slide) * rc * 0.8,
      my = Math.cos(row.slide) * rc * 0.8;
    for (let k = 0; k < W; k++) {
      const q = k * 8;
      let x = prof[q],
        y = prof[q + 1];
      const bx = prof[q + 2],
        by = prof[q + 3];
      let lip = prof[q + 5],
        form = prof[q + 6],
        brk = prof[q + 7];
      const u = (k - per) / half;
      let ax = 0;
      for (let m = 1; m < sec.lens.length; m++) {
        const J = sec.lens[m],
          d = (s - J.a) / 0.35;
        if (d > -2.5 && d < 2.5) ax += J.sk * clamp(u, -1.2, 1.2) * Math.exp(-d * d);
      }
      for (let m = 0; m < 2; m++) {
        const d = m ? b1 - s : s - b0,
          fall = sat(1 - d / Math.min(0.3, (b1 - b0) * 0.5 + 1e-3));
        if (fall > 0)
          ax +=
            fall *
            (sec.skew[m] * clamp(u, -1.2, 1.2) +
              (sec.end[m] !== 'round' ? 0.015 : 0.02) * noise3(u * 2.2, sd + m * 9, 11) * K);
      }
      if (c > 0) {
        const tm = snap ? 0.5 : 0.15,
          tx = lerp(bx, mx, tm) * 0.94,
          ty = lerp(by, my, tm) * 0.94,
          dist = Math.hypot(x - tx, y - ty),
          reach = sat(dist / (row.H * 0.8));
        if (!snap) {
          const a = (c * PI) / 2,
            kk = Math.cos(a);
          ax += out * Math.min(nose[e] * 1.3, dist * 1.3 + 0.02) * Math.sin(a);
          const bump = 0.004 * K * noise3(u * 5, c * 3, sd + e) * Math.sin(c * PI);
          x = tx + (x - tx) * kk;
          y = ty + (y - ty) * kk + bump;
        } else {
          const ar = sat(c / 0.3),
            wall = sat((c - 0.3) / 0.7);
          const kk = 1 - 0.2 * (1 - Math.cos((ar * PI) / 2)) - 0.8 * wall;
          const f =
            facet(x * 12, y * 12 + wall * 2, ((sd * 13) | 0) + e) *
            0.025 *
            K *
            sstep(0, 0.25, wall) *
            (1 - sstep(0.8, 1, wall));
          ax +=
            out *
            ((nose[e] * 0.8 * Math.sin((ar * PI) / 2) + nose[e] * 0.9 * Math.sqrt(wall)) * (0.5 + 0.5 * reach) +
              f * reach);
          x = tx + (x - tx) * kk;
          y = ty + (y - ty) * kk;
          brk = Math.max(brk, sstep(0.15, 0.45, c));
        }
        lip = Math.max(lip, c * 0.8);
        form -= c * 0.01;
      }
      const p = [
        F.f.p[0] + F.side[0] * x + F.up[0] * y + F.f.d[0] * ax,
        F.f.p[1] + F.side[1] * x + F.up[1] * y + F.f.d[1] * ax,
        F.f.p[2] + F.side[2] * x + F.up[2] * y + F.f.d[2] * ax,
      ];
      const b = [
        F.f.p[0] + F.side[0] * bx + F.up[0] * by + F.f.d[0] * ax,
        F.f.p[1] + F.side[1] * bx + F.up[1] * by + F.f.d[1] * ax,
        F.f.p[2] + F.side[2] * bx + F.up[2] * by + F.f.d[2] * ax,
      ];
      snowV(M, rec, p, b, F.f.p, Math.hypot(x - bx, y - by), lip, 1, form, brk, s + ax, u * span);
    }
  };
  profile(rows[0]);
  for (let i = nE[0]; i > 0; i--) emit(rows[0], i / nE[0], 0);
  for (let i = 0; i <= ns; i++) {
    if (i) profile(rows[i]);
    emit(rows[i], 0, 0);
  }
  for (let i = 1; i <= nE[1]; i++) emit(rows[ns], i / nE[1], 1);
  const nr = (M.n - v0) / W;
  for (let i = 0; i < nr - 1; i++)
    for (let k = 0; k < W - 1; k++) {
      const a = v0 + i * W + k;
      M.quad(a, a + 1, a + W + 1, a + W);
    }
  orient(M, v0, i0, rec, n0);
  return { v0, W, nr };
}

export function chunk(M, rec, n0, p, size, R, n = 20, o = {}) {
  const rx = size * R.range(1.0, 1.5),
    ry = size * R.range(0.55, 0.8),
    rz = size * R.range(0.8, 1.1);
  const yaw = o.yaw ?? R() * TAU,
    pitch = R.gauss() * 0.25,
    roll = R.gauss() * 0.25,
    sd = R() * 60;
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  const cuts = [];
  for (let i = 0; i < 3; i++) {
    const a = R() * TAU,
      e = R.range(-0.2, 0.9);
    cuts.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), R.range(0.62, 0.85)]);
  }
  const v0 = M.n,
    i0 = M.ni,
    nv = Math.max(6, n >> 1),
    core = [p[0], p[1] - ry * 0.3, p[2]];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= n; i++) {
      const a = ((i % n) / n) * TAU,
        b = (lerp(-0.5, 1, j / nv) * PI) / 2;
      let x = Math.cos(a) * Math.cos(b),
        y = Math.sin(b),
        z = Math.sin(a) * Math.cos(b);
      const k = 1 + 0.16 * noise3(x * 1.4 + sd, y * 1.4, z * 1.4) + 0.06 * noise3(x * 4, y * 4 + sd, z * 4);
      const sq = 1 / Math.pow(Math.pow(Math.abs(x), 3) + Math.pow(Math.abs(y), 3) + Math.pow(Math.abs(z), 3), 1 / 3);
      let m = lerp(1, sq, 0.6) * k,
        brk = 0;
      for (const c of cuts) {
        const d = (x * c[0] + y * c[1] + z * c[2]) * m;
        if (d > c[3]) {
          const over = d - c[3];
          m -= (over * 0.8) / Math.max(0.3, d / m);
          brk = Math.max(brk, sat(over * 6));
        }
      }
      m += brk * facet(x * 3 + z, y * 3, sd | 0) * 0.12;
      let X = x * m * rx,
        Y = y * m * ry,
        Z = z * m * rz;
      [Y, Z] = [Y * cr - Z * sr, Y * sr + Z * cr];
      [X, Y] = [X * cp - Y * sp, X * sp + Y * cp];
      [X, Z] = [X * cy - Z * sy, X * sy + Z * cy];
      const q = [p[0] + X, p[1] + Y, p[2] + Z];
      snowV(
        M,
        rec,
        q,
        [p[0] + X * 0.5, p[1] - ry * 0.6, p[2] + Z * 0.5],
        core,
        ry * 1.5,
        0.6,
        lerp(0.75, 1, sat((j / nv) * 2)),
        0,
        brk,
        a * size,
        b * size,
      );
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < n; i++) {
      const a = v0 + j * (n + 1) + i;
      M.quad(a, a + 1, a + n + 2, a + n + 1);
    }
  orient(M, v0, i0, rec, n0);
  for (let j = 0; j <= nv; j++) {
    const a = (v0 + j * (n + 1)) * 3,
      b = a + n * 3;
    const nn = norm([M.N[a] + M.N[b], M.N[a + 1] + M.N[b + 1], M.N[a + 2] + M.N[b + 2]]);
    M.N.set(nn, a);
    M.N.set(nn, b);
  }
}

export function limbBeads(M, rec, n0, B, plan, amt, edge, K = 1) {
  const C = B.C;
  for (const q of plan.runs) {
    const R = rng(((q.sd * 1000) | 0) + 3),
      L = q.s1 - q.s0;
    let s = q.s0;
    while (s < q.s1 - 0.06) {
      let l = R.range(0.6, 1.3);
      if (q.s1 - s - l < 0.4) l = q.s1 - s;
      const a = s,
        b = s + l;
      s = b + R.range(0.12, 0.25);
      const f0 = C.at((a + b) / 2),
        H = Math.min(0.04, f0.r * 0.8) * Math.max(0.5, plan.depth((a + b) / 2)) * amt * R.range(0.8, 1.2);
      if (H < 0.006) continue;
      const ns = clamp(Math.ceil(l / edge), 8, 90),
        nc = 12,
        v0 = M.n,
        i0 = M.ni,
        sd = R() * 40;
      for (let i = 0; i <= ns; i++) {
        const t = 0.5 - 0.5 * Math.cos((PI * i) / ns),
          F = frameAt(C, lerp(a, b, t)),
          r = F.f.r;
        const e = Math.sqrt(sat((Math.min(t, 1 - t) * l) / 0.12)) * (1 + 0.2 * noise3(t * l * 3, sd, 1) * K);
        const hw = r * 0.98 + H * 0.4 * e,
          hh = H * e,
          cy = r * 0.4;
        for (let k = 0; k <= nc; k++) {
          const u = (k / nc) * 2 - 1,
            ph = u * 2.3,
            x = Math.sin(ph) * hw * lerp(0.7, 1, e),
            y = cy + (Math.cos(ph) > 0 ? Math.cos(ph) * (r * 0.62 + hh) : Math.cos(ph) * r * 0.5);
          const xx = k === 0 || k === nc || i === 0 || i === ns ? x * 0.6 : x,
            yy = i === 0 || i === ns ? cy : y;
          const p = add(add(F.f.p, F.side, xx), F.up, yy);
          snowV(
            M,
            rec,
            p,
            add(F.f.p, F.up, r * 0.3),
            F.f.p,
            Math.max(0.005, hh),
            Math.abs(u),
            lerp(1, 0.8, Math.abs(u)),
            0,
            0,
            t * l,
            u * 0.05,
          );
        }
      }
      for (let i = 0; i < ns; i++)
        for (let k = 0; k < nc; k++) {
          const v = v0 + i * (nc + 1) + k;
          M.quad(v, v + 1, v + nc + 2, v + nc + 1);
        }
      orient(M, v0, i0, rec, n0);
    }
  }
}
