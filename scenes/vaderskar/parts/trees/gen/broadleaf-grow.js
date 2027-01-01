import {
  rng,
  hash,
  clamp,
  sat,
  mix,
  ss,
  vnoise3,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  perp,
  rot,
  cone,
  ortho,
  lerp3,
  quatFrom,
  TreeBuilder,
} from './util.js';
import { UP, DOWN, TAU, GOLD, jit } from './broadleaf-leaf.js';

export function seedOf(variant, seed) {
  let h = 2166136261;
  const s = String(variant.id ?? '') + ':' + String(seed ?? 1);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h | 0;
}
export function resolveVariant(list, v) {
  if (v == null) return { ...list[0] };
  if (typeof v === 'number') return { ...list[((v % list.length) + list.length) % list.length] };
  if (typeof v === 'string') return { ...(list.find((x) => x.id === v) || list[0]) };
  const base = list.find((x) => x.id === v.id) || {};
  const o = { height: 8, age: 0.6, exposure: 0.2, crowd: 0.2, ...base, ...v };
  if (v.h != null && v.height == null) o.height = v.h;
  if (v.r != null && v.radius == null) o.radius = v.r;
  return o;
}

export function toward(d, t, ang) {
  const c = clamp(dot(d, t), -1, 1),
    a = Math.acos(c);
  if (a < 1e-5 || ang === 0) return d;
  let k = cross(d, t);
  const kl = len(k);
  k = kl < 1e-6 ? perp(d) : mul(k, 1 / kl);
  return norm(rot(d, k, ang > 0 ? Math.min(ang, a) : ang));
}

export class Skeleton {
  constructor(R) {
    this.R = R;
    this.B = [];
    this.sites = [];
    this.npts = 0;
  }
  add(pts, parent = -1, t = 0, order = 0, o = {}) {
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + len(sub(pts[i], pts[i - 1])));
    const b = {
      i: this.B.length,
      pts,
      acc,
      len: acc[acc.length - 1],
      parent,
      t,
      order,
      dead: 0,
      kids: [],
      loads: [],
      ...o,
    };
    this.B.push(b);
    this.npts += pts.length;
    if (parent >= 0) this.B[parent].kids.push(b);
    return b;
  }
  at(b, t) {
    const s = sat(t) * b.len;
    let i = 0;
    const n = b.acc.length;
    while (i < n - 2 && b.acc[i + 1] < s) i++;
    const u = sat((s - b.acc[i]) / (b.acc[i + 1] - b.acc[i] || 1));
    return { p: lerp3(b.pts[i], b.pts[i + 1], u), d: norm(sub(b.pts[i + 1], b.pts[i])) };
  }
  tAtY(b, y) {
    for (let i = 1; i < b.pts.length; i++)
      if (b.pts[i][1] >= y) {
        const a = b.pts[i - 1][1],
          c = b.pts[i][1],
          u = sat((y - a) / (c - a || 1));
        return (b.acc[i - 1] + u * (b.acc[i] - b.acc[i - 1])) / b.len;
      }
    return 1;
  }
  truncate(b, t) {
    const s = t * b.len,
      e = this.at(b, t).p;
    const pts = [],
      acc = [];
    for (let i = 0; i < b.pts.length && b.acc[i] < s - 1e-3; i++) {
      pts.push(b.pts[i]);
      acc.push(b.acc[i]);
    }
    pts.push(e);
    acc.push(s);
    this.npts -= b.pts.length - pts.length;
    b.pts = pts;
    b.acc = acc;
    b.len = s;
  }
}

export function path(p0, d0, L, seg, steer, maxN = 40) {
  const n = clamp(Math.ceil(L / seg), 2, maxN),
    ds = L / n,
    pts = [p0];
  let p = p0,
    d = norm(d0);
  for (let i = 1; i <= n; i++) {
    d = norm(steer((i - 0.5) / n, d, p, ds, i));
    p = mad(p, d, ds);
    pts.push(p);
  }
  return pts;
}

export function sagPath(pts, amt, pw = 1.5) {
  const out = [pts[0]],
    n = pts.length - 1;
  for (let i = 1; i <= n; i++) {
    let s = sub(pts[i], pts[i - 1]);
    const l = len(s);
    if (l < 1e-6) {
      out.push(out[i - 1]);
      continue;
    }
    s = toward(mul(s, 1 / l), DOWN, amt * Math.pow(i / n, pw));
    out.push(mad(out[i - 1], s, l));
  }
  return out;
}

export function finish(S, kit, species, chosen, o) {
  const B = S.B,
    ex = o.exp || 2.3;
  for (const c of chosen) c.b.loads.push([c.t, kit.modules[c.mod].area * c.scale * c.scale + 0.002]);
  const tipW = o.tipW ?? 0.01;
  for (const b of B) {
    b.w = new Float32Array(b.pts.length);
  }
  const addLoad = (b, t, w) => {
    const s = t * b.len + 1e-4;
    for (let i = 0; i < b.pts.length; i++) {
      if (b.acc[i] <= s) b.w[i] += w;
      else break;
    }
  };
  for (let i = B.length - 1; i >= 0; i--) {
    const b = B[i];
    const self = (b.selfW ?? tipW) * (b.dead ? 0.6 : 1);
    for (let k = 0; k < b.pts.length; k++)
      b.w[k] += self + (b.len - b.acc[k]) * (o.lenW ?? 0.01) * (b.dead ? b.deadW || 1 : 1);
    if (b.extraW)
      for (let k = 0; k < b.pts.length; k++) b.w[k] += b.extraW * (b.broken ? 1 : 1 - (0.7 * b.acc[k]) / b.len);
    for (const [t, w] of b.loads) addLoad(b, t, w);
    if (b.parent >= 0) addLoad(B[b.parent], b.t, b.w[0]);
  }
  let rootW = 0;
  for (const b of B) if (b.parent < 0) rootW += b.w[Math.min(b.w.length - 1, 2)];
  const nSt = B.filter((b) => b.parent < 0).length;
  const K = Math.pow(o.rBase, ex) / (rootW || 1);
  const rMin = o.rMin || 0.004;
  const tb = new TreeBuilder(species);
  const map = new Int32Array(B.length).fill(-1);
  for (const b of B) {
    if (b.drop) continue;
    const pts = b.pts.map((p, k) => {
      let r = Math.max(rMin * (k === b.pts.length - 1 && !b.broken ? 0.6 : 1), Math.pow(b.w[k] * K, 1 / ex));
      if (b.order === 0) {
        const y = Math.max(0, p[1]);
        r *= 1 + (o.flare ?? 0.45) * Math.exp(-y / (o.flareH || 0.35));
        r *= 1 + (o.bole ?? 0.12) * Math.pow(sat(1 - y / Math.max(o.crownBase || 2, 0.5)), 2);
        if (p[1] < 0) r *= 1.1;
      } else if (k === 0) r *= o.collar ?? 1.25;
      return [p[0], p[1], p[2], r];
    });
    if (b.parent >= 0 && map[b.parent] >= 0) {
      const pr = tb.at(map[b.parent], b.t).r * (o.maxRatio ?? 0.85);
      if (pts[1] && pts[1][3] > pr) {
        const f = pr / pts[1][3];
        for (const q of pts) q[3] = Math.max(rMin * 0.6, q[3] * f);
      }
      if (pts[0][3] > pr * 1.15) pts[0][3] = pr * 1.15;
    }
    for (let k = 1; k < pts.length - 1; k++)
      if (b.order > 0 || k > 2)
        pts[k][3] = Math.min(
          pts[k - 1][3],
          ((pts[k - 1][3] + pts[k][3] * 2 + pts[k + 1][3]) / 4) * (k === 1 && b.order > 0 ? 0.97 : 1),
        );
    for (let k = 1; k < pts.length; k++) if (pts[k][3] > pts[k - 1][3]) pts[k][3] = pts[k - 1][3];
    map[b.i] = tb.branch(
      pts,
      b.parent >= 0 ? map[b.parent] : -1,
      b.order,
      b.root ? { dead: b.dead, root: true } : { dead: b.dead },
    );
  }
  let area = 0;
  for (const c of chosen) {
    const q = quatFrom(c.dir, c.up || UP, c.roll || 0);
    tb.place(c.mod, c.p, q, c.scale, map[c.b.i], sat(c.tone ?? 0.5), sat(c.flex ?? 0.7));
    area += kit.modules[c.mod].area * c.scale * c.scale;
  }
  return tb.build({ leafArea: area, ...(o.extra || {}) });
}

export function pruneBare(S, chosen, keepP = 0.1) {
  const live = new Uint8Array(S.B.length);
  for (const c of chosen) live[c.b.i] = 1;
  for (let i = S.B.length - 1; i >= 0; i--) {
    const b = S.B[i];
    if (b.keep || b.dead || b.order === 0) live[i] = 1;
    if (!live[i]) {
      if (S.R() < keepP && b.order <= 2) {
        b.dead = 1;
        live[i] = 1;
      } else b.drop = true;
    }
    if (live[i] && b.parent >= 0) live[b.parent] = 1;
  }
}

export function stemPath(R, base, H, o = {}) {
  const lean = o.lean || [0, 0],
    az = o.az || 0,
    out = o.out || 0,
    rec = o.recover || 3;
  const wx = o.windX || 0;
  let d = norm([Math.cos(az) * out + lean[0] + wx * 1.3, 1, Math.sin(az) * out + lean[1]]);
  const target = norm([lean[0] * 0.6 + wx * 0.6, 1, lean[1] * 0.6]);
  const ph = R() * TAU,
    ph2 = R() * TAU,
    sw = o.sway ?? 0.03,
    fr = o.freq || 1.3;
  let w = [0, 0, 0];
  const L = (H + 0.3) * (1 + out * out * 0.3 + (o.windX || 0) ** 2 * 0.5);
  const pts = path(
    [base[0], -0.3, base[2]],
    d,
    L,
    o.seg || Math.max(0.25, H / 28),
    (t, d, p, ds) => {
      w = mad(mul(w, 0.8), [R.g(), 0, R.g()], o.wob ?? 0.02);
      const goal = norm(
        add(target, [Math.sin(t * fr * TAU + ph) * sw + w[0], 0, Math.cos(t * fr * 0.8 * TAU + ph2) * sw + w[2]]),
      );
      const g = goal;
      return toward(d, g, (ds / rec) * (o.recK || 0.25) + 0.0);
    },
    40,
  );
  const top = pts[pts.length - 1][1],
    f = H / top;
  return pts.map((p) => [base[0] + (p[0] - base[0]) * f, p[1] * f, base[2] + (p[2] - base[2]) * f]);
}
