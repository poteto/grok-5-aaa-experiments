import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  lerp3,
  perp,
  rot,
  cone,
  ortho,
  mix,
  sat,
  ss,
  clamp,
  quatFrom,
  qrot,
  TreeBuilder,
  vnoise3,
  LEAF,
} from './util.js';
import { pipeRadii } from './conifer-common.js';

const UP = [0, 1, 0],
  TAU = 6.283185307;
export const profile = (xm, a, b) => (u) => {
  const x = clamp(1 - u, 0, 1);
  return x < xm ? Math.pow(x / xm, a) : 1 - b * Math.pow((x - xm) / (1 - xm), 1.5);
};
const jit = (R, d, a) => norm([d[0] + R.g() * a, d[1] + R.g() * a, d[2] + R.g() * a]);
const flat = (v) => {
  const l = Math.hypot(v[0], v[2]);
  return l < 1e-4 ? [1, 0, 0] : [v[0] / l, 0, v[2] / l];
};

const cache = new WeakMap();
export function modInfo(kit) {
  let I = cache.get(kit.modules);
  if (I) return I;
  I = kit.modules.map((m) => {
    const L = m.leaves;
    let a = 0,
      c = [0, 0, 0];
    const w = [];
    for (let i = 0; i < L.length; i += LEAF) {
      const s = kit.shapes[L[i + 10]] || kit.shapes[0],
        q = Math.hypot(L[i + 3], L[i + 4], L[i + 5]) * L[i + 9] * (s.fill ?? 0.7) + 1e-9;
      w.push(q);
      a += q;
      for (let k = 0; k < 3; k++) c[k] += (L[i + k] + L[i + 3 + k] / 2) * q;
    }
    c = c.map((v) => v / (a || 1));
    let r = 0;
    for (let i = 0, j = 0; i < L.length; i += LEAF, j++)
      r += w[j] * ((L[i] - c[0]) ** 2 + (L[i + 1] - c[1]) ** 2 + (L[i + 2] - c[2]) ** 2);
    return { area: a, c, r: Math.sqrt(r / (a || 1)) * 1.4, role: m.role || 'any' };
  });
  cache.set(kit.modules, I);
  return I;
}
export function roles(kit) {
  const o = {};
  modInfo(kit).forEach((m, i) => (o[m.role] ||= []).push(i));
  return o;
}

export function limbTo(R, a, b, o = {}) {
  const d = sub(b, a),
    L = len(d),
    n = clamp(Math.ceil(L / (o.seg || 0.35)), 3, o.maxN || 10),
    dn = mul(d, 1 / (L || 1));
  const side = ortho(R.dir(), dn),
    bow = o.bow ?? 0.1,
    wob = o.wob ?? 0.04,
    sw = (o.sw ?? 0.06) * R.g();
  const out = [];
  let w = [0, 0, 0];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      s = Math.sin(t * Math.PI);
    w = mad(mul(w, 0.5), R.dir(), wob * L * 0.5 + wob * 0.3);
    let p = mad(a, d, t);
    p = mad(p, UP, bow * L * s);
    p = mad(p, side, sw * L * s);
    if (i && i < n) p = mad(p, w, s);
    out.push([p[0], p[1], p[2], 0.02]);
  }
  return out;
}

export function growClumps(kit, R, P) {
  const tb = new TreeBuilder(kit.species),
    info = modInfo(kit),
    H = P.H,
    ns = R.i(1, 999);
  const stems = P.stems.map((s) => {
    const a = [s.base[0], -0.35, s.base[1]],
      b = s.top,
      n = clamp(Math.round(b[1] / 0.5), 6, 22),
      pts = [];
    const ph = R() * TAU,
      wig = P.wig ?? 0.03;
    let k = [0, 0];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        e = 1 - Math.pow(1 - t, s.rec ?? 1.6);
      if (R() < 0.3) k = [R.g() * wig * H * 0.5, R.g() * wig * H * 0.5];
      const env = Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.8);
      pts.push([
        mix(a[0], b[0], e) + (k[0] + Math.sin(t * 5 + ph) * wig * H * 0.4) * env * (i ? 1 : 0),
        mix(a[1], b[1], t),
        mix(a[2], b[2], e) + (k[1] + Math.cos(t * 4 + ph) * wig * H * 0.4) * env * (i ? 1 : 0),
        0.1,
      ]);
    }
    for (let it = 0; it < (P.smooth ?? 2); it++)
      for (let i = 1; i < n; i++)
        for (const q of [0, 2]) pts[i][q] = (pts[i - 1][q] + 2 * pts[i][q] + pts[i + 1][q]) / 4;
    const bi = tb.branch(pts, -1, 0, { minR: s.r, dead: P.dead || 0 });
    return { ...s, bi, pts };
  });
  const onStem = (s, y) => {
    const t = sat((y + 0.35) / (s.top[1] + 0.35));
    return tb.at(s.bi, t).p;
  };
  const axis = (y) => {
    let x = 0,
      z = 0,
      w = 0;
    for (const s of stems) {
      if (y > s.top[1] + 0.5 && stems.length > 1) continue;
      const p = onStem(s, y);
      x += p[0];
      z += p[2];
      w++;
    }
    if (!w) return onStem(stems[0], y);
    return [x / w, y, z / w];
  };
  const base = P.base,
    top = H,
    ch = top - base;
  const asymA = P.asymA ?? R() * TAU,
    asym = P.asym ?? 0.15,
    nz = P.noise ?? 0.25;
  const reach = (a, u) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    let k = 1 + asym * Math.cos(a - asymA) + nz * 2 * (vnoise3(c * 1.2 + 3, s * 1.2 + 3, u * 2.2, ns) - 0.5);
    if (P.wind) k *= c > 0 ? 1 + P.wind * 0.5 * c : 1 + P.wind * 0.75 * c;
    return clamp(k, 0.3, 1.6);
  };
  const C = [];
  for (const e of P.extra || []) C.push({ c: [e[0], e[1], e[2]], r: e[3], ry: e[4] ?? e[3], k: e[5] ?? 1, fixed: 1 });
  const want = P.clumps,
    sep = P.sep ?? 1.0;
  for (let i = 0, tries = 0; i < want && tries < want * 40; tries++) {
    const u = mix(P.u0 ?? 0.06, P.u1 ?? 0.94, R()),
      a = R() * TAU;
    const env = P.env(u) * P.rad * reach(a, u);
    let r = mix(P.clumpR[0], P.clumpR[1], R()) * (P.clumpScale ? P.clumpScale(u) : 1);
    r = Math.max(0.2, Math.min(r, env * 0.9 + 0.15));
    const ry = r * (P.clumpY ?? 0.8) * R.r(0.85, 1.15);
    const y = base + ry * 0.3 + u * Math.max(0.1, ch - ry * 0.9);
    const d = Math.max(0, env - r * (P.inset ?? 0.8)) * (P.fill ? mix(P.fill, 1, Math.sqrt(R())) : 1);
    const ax = axis(y),
      c = [ax[0] + Math.cos(a) * d, y, ax[2] + Math.sin(a) * d];
    if (P.roof && y + ry * 0.5 > P.roof(c[0], c[2])) continue;
    if (P.skip && P.skip(c, u, a)) continue;
    const relax = tries > want * 20 ? 0.75 : 1;
    if (
      C.some(
        (q) =>
          Math.hypot(
            (q.c[0] - c[0]) / ((q.r + r) * 0.5),
            (q.c[1] - c[1]) / ((q.ry + ry) * 0.5),
            (q.c[2] - c[2]) / ((q.r + r) * 0.5),
          ) <
          sep * relax,
      )
    )
      continue;
    C.push({ c, r, ry, k: 1 });
    i++;
  }
  if (P.tips !== false)
    for (const s of stems) {
      const r = (P.tipR ?? 0.4) * (s.tipK ?? 1);
      if (r > 0)
        C.push({
          c: [s.top[0], s.top[1] - r * (P.tipY ?? 1.2) * 0.6, s.top[2]],
          r,
          ry: r * (P.tipY ?? 1.2),
          k: P.tipK ?? 1,
          tip: s,
        });
    }
  C.sort((a, b) => a.c[1] - b.c[1]);
  const limbs = [];
  for (const q of C) {
    const ax = axis(q.c[1]);
    q.u = sat((q.c[1] - base) / ch);
    q.out = flat(sub(q.c, ax));
    if (q.tip) {
      q.bi = q.tip.bi;
      q.from = onStem(q.tip, q.c[1] - q.ry);
      q.stem = q.tip;
      continue;
    }
    let st = stems[0],
      bd = 1e9;
    for (const s of stems) {
      const p = onStem(s, q.c[1]);
      const d = Math.hypot(p[0] - q.c[0], p[2] - q.c[2]) + Math.max(0, q.c[1] - s.top[1]) * 3;
      if (d < bd) {
        bd = d;
        st = s;
      }
    }
    q.stem = st;
    const end = mad(mad(q.c, q.out, q.r * (P.through ?? -0.15)), UP, -q.ry * (P.under ?? 0.3));
    const sp = onStem(st, q.c[1]),
      hd = Math.hypot(end[0] - sp[0], end[2] - sp[2]);
    let parent = null,
      from = null,
      order = 1;
    if (P.share)
      for (const l of limbs) {
        if (l.order > 1) continue;
        const m = tb.at(l.bi, 0.55).p,
          dd = len(sub(m, end));
        if (dd < P.share && end[1] > m[1] - 0.6 && dot(flat(sub(m, sp)), flat(sub(end, sp))) > 0.6) {
          parent = l.bi;
          from = m;
          order = 2;
          break;
        }
      }
    if (!from) {
      const rise = (typeof P.rise === 'function' ? P.rise(q.u) : (P.rise ?? 0.6)) * R.r(0.8, 1.2);
      from = onStem(st, clamp(end[1] - hd * rise, Math.max(0.3, base * 0.6), st.top[1] - 0.3));
      parent = st.bi;
    }
    const L = len(sub(end, from));
    q.from = from;
    if (L < 0.25) {
      q.bi = parent;
      continue;
    }
    const bow = typeof P.bow === 'function' ? P.bow(q.u) : (P.bow ?? 0.08);
    q.bi = tb.branch(limbTo(R, from, end, { bow: bow * R.r(0.5, 1.5), wob: P.wob ?? 0.05 }), parent, order, {
      minR: (P.limbK ?? 0.018) * L + 0.008,
      dead: P.dead || 0,
    });
    limbs.push({ bi: q.bi, order, q });
  }
  if (P.shape) P.shape(C);
  const omega = P.omega ?? 0.35,
    sc0 = P.scale ?? 1;
  let total = 0;
  const plan = C.map((q) => {
    const A = Math.PI * q.r * (q.r + q.ry) * 0.5;
    const depth = (typeof P.depth === 'function' ? P.depth(q) : P.depth) * q.k * R.r(0.85, 1.15);
    return { q, area: (depth * A) / omega };
  });
  const avg = (P.avgArea || info.reduce((s, m) => s + m.area, 0) / info.length) * sc0 * sc0;
  for (const p of plan) total += p.area / avg;
  const cap = P.maxInst || 900,
    boost = total > cap ? Math.sqrt(total / cap) : 1;
  if (!P.dead)
    for (const { q, area } of plan) {
      const stretch = q.tip ? 1 : (P.stretch ?? 1),
        side = [-q.out[2], 0, q.out[0]];
      const at3 = (o) => {
        const a = dot(o, q.out) * stretch,
          b = dot(o, side) / Math.sqrt(stretch);
        return [
          q.c[0] + (q.out[0] * a + side[0] * b) * q.r,
          q.c[1] + o[1] * q.ry,
          q.c[2] + (q.out[2] * a + side[2] * b) * q.r,
        ];
      };
      const bl = tb.branches[q.bi].len,
        t0 = q.tip ? 0 : sat(1 - (q.r * 1.3) / Math.max(bl, 0.1));
      const nk = clamp(Math.round(q.r * 5), 3, P.kids || 7),
        kids = [];
      for (let k = 0; k < nk; k++) {
        const a = (k / nk) * TAU + R(),
          dir = norm([Math.cos(a) + q.out[0] * 0.6, R.r(-0.3, 0.5), Math.sin(a) + q.out[2] * 0.6]);
        const tgt = at3(mul(dir, P.kidR ?? 0.75));
        const f = q.tip ? onStem(q.tip, tgt[1] - q.ry * 0.6) : tb.at(q.bi, mix(t0, 0.85, R())).p;
        if (len(sub(tgt, f)) < 0.2) continue;
        kids.push({
          bi: tb.branch(limbTo(R, f, tgt, { bow: 0.06, wob: 0.08, seg: 0.3, maxN: 4 }), q.bi, q.tip ? 1 : 2, {
            minR: 0.006,
          }),
          tgt,
          f,
        });
      }
      if (!q.tip && tb.branches[q.bi].order > 0) kids.push({ bi: q.bi, f: tb.at(q.bi, t0).p, tgt: tb.at(q.bi, 1).p });
      const tone0 = (P.tone ?? 0.5) + R.g() * (P.toneVar ?? 0.08) + (q.u - 0.5) * 0.15;
      const sub3 = Array.from({ length: P.subs || 4 }, () => {
        const d = R.dir();
        return [d[0] * 0.5, Math.abs(d[1]) * 0.5 - 0.1, d[2] * 0.5];
      });
      let got = 0,
        guard = 0;
      while (got < area && guard++ < 200) {
        let d = R.dir();
        if (d[1] < 0 && R() < (P.hollow ?? 0.5)) d[1] = -d[1] * 0.6;
        const sh = 1 - (P.shell ?? 0.5) * R() * R();
        let o = mul(d, sh);
        if (R() < (P.lump ?? 0.5)) {
          const s = R.pick(sub3),
            e = R.dir();
          const sr = P.subR ?? 0.5;
          o = [s[0] + e[0] * sr, s[1] + e[1] * sr, s[2] + e[2] * sr];
        }
        if (!q.tip && dot(o, q.out) < -0.3 && R() < (P.inner ?? 0.5)) continue;
        const p = at3(o);
        p[1] = Math.max(P.minY ?? 0.4, p[1]);
        const n = norm([o[0], o[1] * 1.2 + 0.15, o[2]]);
        const ctx = { q, p, n, o, u: q.u, outer: len(o), out: norm(add(q.out, mul(n, 0.8))) };
        const pl = P.place(ctx, R),
          m = info[pl.mod];
        const s = sc0 * boost * R.r(0.82, 1.18) * (pl.s || 1) * clamp(q.r / (m.r * sc0 * 1.3), 0.65, 1);
        const dir = jit(R, pl.dir, pl.j ?? 0.25),
          qt = quatFrom(dir, pl.up || UP, pl.roll ?? R.g() * 0.3);
        const off = qrot(qt, m.c);
        let org = mad(p, off, -s),
          bi = q.bi,
          bd = 1e9,
          near = null;
        for (const k of kids) {
          const e = sub(k.tgt, k.f),
            t = sat(dot(sub(org, k.f), e) / (dot(e, e) || 1)),
            c = mad(k.f, e, t),
            dd = len(sub(c, org));
          if (dd < bd) {
            bd = dd;
            bi = k.bi;
            near = c;
          }
        }
        const slack = P.slack ?? 0.12;
        if (near && bd > slack) org = lerp3(org, near, (1 - slack / bd) * (P.tie ?? 0.7));
        tb.place(pl.mod, org, qt, s, bi, sat(tone0 + o[1] * 0.12 + (pl.tone || 0) + R.g() * 0.07), pl.flex ?? 0.8);
        got += m.area * s * s;
      }
    }
  if (P.wood) P.wood(tb, stems, onStem, C, R);
  pipeRadii(tb, { tip: P.tipRad ?? 0.005, k: P.pipe ?? 0.008, exp: 2.4, flare: P.flare ?? 0.35 });
  return tb.build({ dead: P.dead || 0 });
}
