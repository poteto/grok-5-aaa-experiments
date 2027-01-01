//
//
//
//
import { clamp, mix, ss, ih } from '../snoise.js';

export const COMPOSE = { from: 40, full: 85, up: 0.16, down: 0.28, notch: 0.12, top: 21, cut: 0.35 };

//
function groupsOf(trees, views, ok) {
  const per = views.map(() => new Map());
  for (const t of trees) {
    if (!ok(t)) continue;
    let bi = -1,
      bp = COMPOSE.from,
      bq = null;
    views.forEach((V, i) => {
      const q = V.l.v.proj(t.x, t.y + t.h * 0.6, t.z);
      if (!q || Math.abs(q.x) > 1.08 || Math.abs(q.y) > 1.2 || !V.open(q)) return;
      const p = ((t.h * 540) / (V.l.v.th * q.w)) * V.k;
      if (p > bp) {
        bp = p;
        bi = i;
        bq = q;
      }
    });
    if (bi < 0) continue;
    const key = t.c.id * 4 + ((Math.floor(t.x / 9) + Math.floor(t.z / 9)) & 1);
    let g = per[bi].get(key);
    if (!g) per[bi].set(key, (g = { key, t: [], x: 0, y: 0, w: 0, p: 0, h: 0 }));
    g.t.push(t);
    g.x += bq.x;
    g.y += bq.y;
    g.w += bq.w;
    g.p = Math.max(g.p, bp);
    g.h = Math.max(g.h, t.h);
  }
  return per.map((m, i) => {
    const l = [...m.values()],
      v = views[i].l.v;
    for (const g of l) {
      const n = g.t.length;
      g.x /= n;
      g.y /= n;
      g.w /= n;
      g.hs = g.h / (v.th * g.w);
      g.ws = g.hs * 0.2 + 0.02 * Math.sqrt(n);
      g.t.sort((a, b) => b.h - a.h);
    }
    return l.sort((a, b) => a.w - b.w || a.key - b.key);
  });
}

//
const over = (a, b) =>
  Math.max(0, 1 - Math.abs(a.x - b.x) / (a.ws + b.ws)) * Math.max(0, 1 - Math.abs(a.y - b.y) / ((a.hs + b.hs) * 0.9));

//
function teeth(seed) {
  const T = [];
  let x = -1.3,
    i = 0,
    up = ih(seed, 0, 841) < 0.5;
  while (x < 1.3) {
    const w = 0.035 + 0.07 * ih(seed, i, 842) ** 1.5,
      a = 0.5 + 0.5 * ih(seed, i, 843);
    T.push([x, x + w, (up ? 1 : -1) * a]);
    x += w;
    i++;
    if (ih(seed, i, 844) < 0.85) up = !up;
  }
  return (x) => {
    for (const [a, b, v] of T)
      if (x < b) {
        const u = ((x - a) / (b - a)) * 2 - 1;
        return v * (v > 0 ? 1 - 0.8 * Math.abs(u) : 1 - 0.5 * u * u);
      }
    return 0;
  };
}

//
export function raggedSkyline(trees, views, limit, K = 1) {
  const C = COMPOSE;
  let n = 0;
  if (K <= 0) return 0;
  const set = (t, h) => {
    h = Math.max(Math.min(t.h, 5), h);
    if (h > t.h) h = Math.max(t.h, Math.min(h, C.top, limit(t)));
    t.h = h;
  };
  groupsOf(
    trees,
    views,
    (t) => (t.c.kind === 'stand' && !t.c.lining) || t.c.kind === 'seam' || t.c.kind === 'crest' || t.c.kind === 'hill',
  ).forEach((list, vi) => {
    const done = [],
      K0 = K;
    K = K0 * (views[vi].s ?? 1);
    for (const g of list) {
      const r = ih(g.key, 1, 811),
        r2 = ih(g.key, 2, 811),
        k = K * ss(C.from, C.full, g.p);
      let push = 0,
        ws = 0,
        front = 0;
      for (const o of done) {
        const e = over(g, o);
        if (e <= 0) continue;
        const near = 1 - ss(60, 160, g.w - o.w);
        push += o.s * e * near;
        ws += e * near;
        front += e;
      }
      //
      let s = ws > 0.25 ? clamp((-push / ws) * 1.3 + (r - 0.5) * 1.1, -1, 1) : (r < 0.65 ? -1 : 1) * (0.5 + 0.5 * r2);
      s = (s < 0 ? -1 : 1) * Math.max(Math.abs(s), 0.45 + 0.4 * r2);
      if (r2 < C.notch && front < 1.5) s = -1.4;
      if (g.t[0].c.kind === 'crest') s = 1;
      g.s = clamp(s, -1, 1);
      done.push(g);
      g.t.forEach((t, i) => {
        const u = t.r1,
          lead = i === 0 || (i === 1 && g.t.length > 6);
        const f =
          s > 0
            ? lead
              ? 1 + C.up * s
              : 1 - 0.05 - 0.25 * u //
            : 1 - C.down * -s * (lead ? 0.8 : 1) * (0.85 + 0.3 * u); //
        t.rank = lead && s > 0 ? 1 : s < 0 ? -1 : 0;
        set(t, t.h * mix(1, f, k));
        n++;
      });
    }
    //
    const v = views[vi].l.v,
      NC = 80,
      sky = new Float32Array(NC).fill(-9),
      hs = new Float32Array(NC),
      all = [];
    for (const g of list)
      for (const t of g.t) {
        const a = v.proj(t.x, t.y + t.h, t.z);
        if (!a) continue;
        const c = clamp((((a.x + 1.1) / 2.2) * NC) | 0, 0, NC - 1),
          e = t.h / (v.th * a.w);
        all.push([t, a, c, e, K * ss(C.from, C.full, g.p)]);
        if (a.y > sky[c]) {
          sky[c] = a.y;
          hs[c] = e;
        }
      }
    const tooth = teeth(vi + 1);
    for (const [t, a, c, e, k] of all) {
      let top = -9,
        te = e;
      for (let d = -2; d <= 2; d++) {
        const j = c + d;
        if (j >= 0 && j < NC && sky[j] > top) {
          top = sky[j];
          te = hs[j];
        }
      }
      const q = tooth(a.x);
      if (q >= 0 || t.c.kind === 'crest') continue;
      const cap = top + q * C.cut * te * k * (0.8 + 0.4 * t.r2);
      if (a.y > cap) {
        set(t, t.h * Math.max(0.55, 1 - (a.y - cap) / e));
        t.rank = -1;
      }
    }
    K = K0;
  });
  return n;
}
