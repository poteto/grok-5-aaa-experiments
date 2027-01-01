import { add, sub, scale, madd, dot, cross, len, norm, mix3 } from '../../../gen/plants-flora.js';
import { chainFreq } from './tree.js';

const UP = [0, 1, 0];
export const along = (P, u) => {
  const f = Math.min(1, Math.max(0, u)) * (P.length - 1),
    i = Math.min(P.length - 2, f | 0);
  return mix3(P[i], P[i + 1], f - i);
};
export const plen = (P) => {
  let s = 0;
  for (let i = 1; i < P.length; i++) s += len(sub(P[i], P[i - 1]));
  return s;
};
export const EI = (E, r) => (E * Math.PI * r ** 4) / 4;

export function organ(tree, fol, P, n, o) {
  const L = plen(P),
    pts = Array.from({ length: n + 1 }, (_, i) => along(P, i / n)),
    links = [];
  const O = { P, pts, n, L, links: [], ids: [], o, kids: [], tag: o.tag, carried: new Float64Array(n) };
  let up = o.up || UP;
  for (let i = 0; i < n; i++) {
    const a = pts[i],
      b = pts[i + 1],
      d = sub(b, a),
      l = len(d),
      x = scale(d, 1 / l),
      u = (i + 0.5) / n;
    let y = madd(up, x, -dot(up, x));
    if (len(y) < 1e-4) y = cross(x, [1, 0, 0]);
    y = norm(y);
    up = y;
    const r = o.radius(u),
      ei = (o.ei ? o.ei(u) : EI(o.E, r)) * (o.kScale ?? 1);
    let m = o.rho * Math.PI * r * r * l,
      area = 0,
      hw = 0;
    if (o.leaf) {
      for (let s = 0; s < 4; s++) {
        const w = o.leaf.half((i + (s + 0.5) / 4) / n);
        area += (2 * w * l) / 4;
        hw = Math.max(hw, w);
      }
      m += area * o.leaf.areal;
    }
    const span = i === 0 ? (o.base ?? 0.5) * l : l,
      k = ei / span,
      an = o.aniso ?? 1;
    const iz = (m * l * l) / 12,
      ix = m * (hw ? (hw * hw) / 3 : (r * r) / 2) + 1e-10;
    const link = {
      parent: i ? tree.L.length - 1 : (o.parent ?? -1),
      o: a,
      x,
      y,
      len: l,
      mass: m,
      com: mix3(a, b, 0.5),
      inertia: [ix, iz + (hw ? (m * hw * hw) / 3 : 0), iz],
      k: [k / (o.gamma ?? 5), k * an, k],
      zeta: o.zeta ?? 0.12,
      alpha: o.alpha,
      area: area || 2 * r * l,
      hard: o.hard ?? 0.5,
      ei,
      r,
      hw,
      kappa: o.kappa || 0,
      back: o.back || 0,
      qref: (o.qref || 0.3) / n,
    };
    if (i === 0 && o.k0) link.k = link.k.map((v) => v * o.k0);
    O.ids.push(tree.add(link));
    links.push(link);
    if (fol && o.collide !== false) {
      if (o.leaf) {
        const w0 = o.leaf.half(i / n) * (o.fill ?? 1),
          w1 = o.leaf.half((i + 1) / n) * (o.fill ?? 1);
        fol.plate(link.i, a, x, y, l, Math.max(w0, 0.002), Math.max(w1, 0.001), o.tag, o.cup || 0);
      } else fol.stem(link.i, a, b, r, o.tag);
    }
  }
  O.links = links;
  O.mass = links.reduce((s, l) => s + l.mass, 0);
  O.seg = (u) => Math.min(n - 1, Math.max(0, (u * n) | 0));
  O.id = (u) => O.ids[O.seg(u)];
  return O;
}

export function tune(O) {
  for (const c of O.kids) {
    tune(c);
    O.carried[c.at] += c.total;
  }
  O.total = O.mass + O.carried.reduce((a, b) => a + b, 0);
  const ch = O.links.map((l, i) => ({ o: l.o, com: l.com, mass: l.mass + O.carried[i], k: l.k }));
  if (ch.length === 1) {
    const l = ch[0];
    O.w = Math.sqrt(l.k[2] / ((l.mass * O.L * O.L) / 3));
  } else O.w = chainFreq(ch);
  for (const l of O.links) l.w = O.w;
  return O;
}
export function attach(parent, u, child) {
  child.at = parent.seg(u);
  child.parent = parent;
  parent.kids.push(child);
  return child;
}

export function bindAt(O, u, b0, rootBone) {
  const f = Math.min(1, Math.max(0, u)) * O.n - 0.5,
    i = Math.floor(f);
  if (i < 0) {
    const pb = O.parent ? b0 + O.parent.ids[O.at] : rootBone;
    return [b0 + O.ids[0], pb, Math.min(1, f + 1 + (O.parent ? 0.3 : 0))];
  }
  if (i >= O.n - 1) return [b0 + O.ids[O.n - 1], b0 + O.ids[O.n - 1], 1];
  return [b0 + O.ids[i + 1], b0 + O.ids[i], f - i];
}

export function sizeBySafety(O, SF) {
  let c = 0;
  const n = O.n,
    s = O.links.map((l, i) => {
      let a = 0;
      for (let j = 0; j < i; j++) a += O.links[j].len;
      return a;
    });
  for (let i = 0; i < n; i++) {
    let M = 0;
    for (let j = i; j < n; j++) M += O.links[j].mass * 9.81 * (s[j] + O.links[j].len / 2 - s[i]);
    c += (M / O.links[i].k[2]) * (O.L - s[i]);
  }
  const f = c / (O.L / SF ** 3);
  for (const l of O.links) {
    l.k = l.k.map((v) => v * f);
    l.ei *= f;
  }
  O.SF = SF;
  return f;
}
