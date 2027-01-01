//
//
//
//
import { mix, ss, ih, vn, fbm } from '../snoise.js';
import { GW, GH } from './view.js';

//
//
export const MASSES = { share: 0.6, n: 3, core: 0.9, stray: 0.68, part: 0.45, most: 0.85, one: 0.24 };

//
//
export function shownArea(l, trees, key, hide, near = 0) {
  const S = 2,
    W = GW * S,
    Hh = GH * S,
    Z = new Uint8Array(W * Hh);
  if (hide) for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) if (hide(i / S, j / S)) Z[j * W + i] = 1;
  const list = [];
  for (const t of trees) {
    t[key] = 0;
    if (t.alder) continue;
    const a = l.v.proj(t.x, t.y + t.h, t.z);
    if (!a || Math.abs(a.x) > 1.2 || Math.abs(a.y) > 1.4) continue;
    list.push([a.w, t, a]);
  }
  list.sort((p, q) => p[0] - q[0]);
  let tot = 0;
  for (const [w, t, a] of list) {
    const b = l.v.proj(t.x, t.y + t.h * 0.2, t.z);
    if (!b) continue;
    const X = (a.x + 1) * 0.5 * W,
      Y0 = (1 - a.y) * 0.5 * Hh,
      Y1 = (1 - b.y) * 0.5 * Hh,
      span = Math.max(1, Y1 - Y0),
      hw = ((t.h * 0.17) / (w * l.tw)) * W * 0.5;
    const j0 = Math.max(0, Math.floor(Y0 + 0.3)),
      j1 = Math.min(Hh - 1, Math.max(j0, Math.floor(Y1)));
    let n = 0;
    for (let j = j0; j <= j1; j++) {
      const e = Math.max(0.5, hw * Math.min(1, 0.3 + ((j + 0.5 - Y0) / span) * 1.1)),
        i0 = Math.max(0, Math.floor(X - e + 0.5)),
        i1 = Math.min(W - 1, Math.max(i0, Math.floor(X + e - 0.5)));
      for (let i = i0; i <= i1; i++) {
        const k = j * W + i;
        if (Z[k]) continue;
        if (l.D[(j >> 1) * GW + (i >> 1)] < w - 6 - w * 0.02) continue;
        Z[k] = 1;
        n++;
      }
    }
    t[key] = w < near ? 0 : n;
    tot += t[key];
  }
  return tot;
}

//
export function gatherGold(env) {
  const { trees, views, O } = env,
    M = { ...MASSES, share: MASSES.share * O.gold, n: O.masses ?? MASSES.n };
  const clumps = [...new Set(trees.map((t) => t.c))],
    goal = views.map((V) => Math.min(0.9, M.share * (V.share || 1)));
  for (const c of clumps) {
    c.w = 0;
    c.w0 = 0;
    c.area = 0;
    c.wv = views.map(() => 0);
  }
  const tots = views.map((V, i) => shownArea(V.l, trees, 'a' + i, V.hide, V.near));
  const ksum = views.reduce((s, V, i) => s + (tots[i] > 0 ? V.k : 0), 0) || 1;
  for (const t of trees) {
    const c = t.c;
    if (t.alder) continue;
    views.forEach((V, i) => {
      if (tots[i] > 0) {
        const e = t['a' + i] / tots[i];
        c.w += (V.k / ksum) * e;
        c.wv[i] += e;
      }
    });
    if (tots[0] > 0) c.w0 += t.a0 / tots[0];
    c.area += t.h * t.h;
  }
  const main = views[0]?.l.v;
  const scr = (x, y, z) => {
    const q = main?.proj(x, y, z);
    return q ? [q.x, (q.y * 9) / 16] : [9, 9];
  };
  //
  const layers = env.spurs
    .filter((P) => P.side > 0)
    .map((P) => {
      const a = P.K[0],
        b = P.K[P.K.length - 1],
        l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return {
        P,
        ux: (b[0] - a[0]) / l,
        uz: (b[2] - a[2]) / l,
        r: Math.hypot((a[0] + b[0]) / 2 - env.eye[0], (a[2] + b[2]) / 2 - env.eye[2]),
        list: [],
        w: 0,
      };
    })
    .sort((p, q) => p.r - q.r);
  for (const c of clumps) {
    c.fix = env.fixed(c);
    c.lay = -1;
    if (c.fix != null) continue;
    const i = env.layerOf(c, layers);
    c.lay = i;
    if (i >= 0) {
      layers[i].list.push(c);
      layers[i].w += c.w;
    }
  }
  //
  //
  const usable = layers
    .map((L, i) => ({ L, i }))
    .filter((o) => o.L.w > 0.04)
    .sort((p, q) => q.L.w - p.L.w)
    .slice(0, M.n)
    .sort((p, q) => p.i - q.i);
  const sets = [];
  for (const { L, i } of usable) {
    const R = 0.16 * L.r + 20,
      cand = L.list.filter((c) => c.w0 > 0 && c.kind === 'stand');
    for (const c of L.list) {
      c.sun = env.lit(c.x, c.z) * (0.55 + 0.45 * env.aspect(c.x, c.z));
      c.sc = scr(c.x, c.y + 10, c.z);
    }
    //
    const byX = L.list.filter((c) => c.w0 > 0).sort((p, q) => p.sc[0] - q.sc[0]),
      tot = byX.reduce((s, c) => s + c.w0, 0) || 1;
    let acc = 0;
    for (const c of byX) {
      c.qx = (acc + c.w0 / 2) / tot;
      acc += c.w0;
    }
    const opts = [],
      step = Math.max(1, Math.floor(cand.length / 240));
    for (let n = 0; n < cand.length; n += step) {
      const c = cand[n];
      if (c.qx < 0.2 || c.qx > 0.8 || Math.abs(c.sc[0]) > 0.8 || c.sc[1] < 0 || env.avoid(c.x, c.z) > 0.2) continue;
      let w = 0,
        s = 0,
        m = 0,
        mw = 0;
      for (const o of L.list) {
        const d = Math.hypot(o.x - c.x, o.z - c.z);
        if (d > R) continue;
        const f = 1 - d / R;
        w += o.w * f;
        s += o.sun * f;
        mw += f;
        m += (o.mem || 0) * f;
      }
      opts.push({
        c,
        sc: c.sc,
        qx: c.qx,
        lay: i,
        L,
        R,
        s:
          0.8 * Math.sqrt(w / L.w) +
          (0.8 * s) / (mw || 1) +
          (0.6 * m) / (mw || 1) -
          0.6 * env.avoid(c.x, c.z) -
          1.5 * ss(0.6, 0.8, Math.abs(c.sc[0])) +
          env.lean(L, c, sets.length, c.qx),
      });
    }
    opts.sort((p, q) => q.s - p.s);
    const top = [];
    for (const o of opts) if (top.length < 12 && top.every((p) => Math.abs(p.qx - o.qx) > 0.06)) top.push(o);
    if (top.length) sets.push(top);
  }
  let hearts = [],
    bs = -1e9;
  const apart = (p, q) => Math.hypot(p.sc[0] - q.sc[0], (p.sc[1] - q.sc[1]) * 1.3);
  const tryAll = (k, cur, s) => {
    if (k === sets.length) {
      if (s > bs) {
        bs = s;
        hearts = cur.slice();
      }
      return;
    }
    for (const o of sets[k]) {
      let e = o.s;
      const p = cur[cur.length - 1];
      if (p) e -= 3 * (1 - ss(0.1, M.part, apart(p, o))) + 1.5 * (1 - ss(0.15, 0.4, Math.abs(p.qx - o.qx)));
      for (const q of cur.slice(0, -1)) e -= 1.5 * (1 - ss(0.1, 0.35, Math.abs(q.sc[0] - o.sc[0])));
      cur.push(o);
      tryAll(k + 1, cur, s + e);
      cur.pop();
    }
  };
  tryAll(0, [], 0);
  hearts.forEach((h, k) => (h.k = k));
  //
  for (const h of hearts) {
    const { L, R } = h,
      c0 = h.c;
    for (const c of L.list) {
      const dx = c.x - c0.x,
        dz = c.z - c0.z,
        al = dx * L.ux + dz * L.uz,
        ac = -dx * L.uz + dz * L.ux;
      //
      const sc = R * 0.7,
        warp =
          fbm(c.x / sc, c.z / sc, 2, 711 + h.k) * 0.45 +
          0.25 * vn(al / (R * 0.28), ac / (R * 1.1), 721 + h.k) +
          0.12 * (ih(c.id, 5, 731) - 0.5);
      //
      const dw = Math.hypot(al / 1.2, ac / 1.0, (c.y - c0.y) / 0.9) / R,
        ds = Math.min(3, Math.hypot((c.sc[0] - h.sc[0]) / 0.24, (c.sc[1] - h.sc[1]) / 0.14));
      let d = 0.55 * dw + 0.55 * ds + 1.2 * ss(1.5, 3.2, dw) + warp + 0.4 * (1 - c.sun) + 1.5 * env.avoid(c.x, c.z);
      //
      c.belt = 0;
      for (const o of hearts)
        if (o !== h && apart(h, o) < 0.7 && Math.hypot(c.sc[0] - o.sc[0], c.sc[1] - o.sc[1]) < 0.45) {
          const a = Math.hypot(c.sc[0] - h.sc[0], (c.sc[1] - h.sc[1]) * 1.3),
            b = Math.hypot(c.sc[0] - o.sc[0], (c.sc[1] - o.sc[1]) * 1.3),
            gap = apart(h, o);
          //
          const e =
            (b - a) / Math.max(0.2, gap) +
            0.25 * vn(c.sc[0] * 9, c.sc[1] * 9, 733) +
            (0.8 * (o.L.w - L.w)) / (o.L.w + L.w) +
            0.12;
          c.belt = Math.max(c.belt, (1 - ss(0.05, 0.3, e)) * (1 - ss(0.25, 0.4, b)) * ss(0.8, 1.4, dw));
        }
      c.cost = d + 3 * c.belt;
      c.heart = h;
    }
    h.order = L.list.slice().sort((p, q) => p.cost - q.cost);
    h.n = 0;
    h.got = 0;
    h.gotV = views.map(() => 0);
  }
  //
  //
  const raw = (c) => vn(c.x / 22, c.z / 22, 743) + 0.6 * (ih(c.id, 17, 741) - 0.5),
    ranked = clumps.map((c) => [raw(c), c]).sort((p, q) => p[0] - q[0]);
  ranked.forEach(([, c], i) => (c.draw = c.fix != null ? ih(c.id, 17, 741) : (i + 0.5) / ranked.length));
  const draw = (c) => c.draw;
  let outside = 0;
  for (const c of clumps) {
    let g;
    if (c.fix != null) g = c.fix;
    else {
      const grp =
        ss(0.0, 0.4, fbm(c.x / 75 + 3, c.z / 60, 2, 761)) * 0.7 + 0.3 * ss(-0.1, 0.5, vn(c.x / 32, c.z / 32, 762));
      const drift = c.drift ?? (0.25 + 0.27 * (c.right ?? 0.4)) * O.gold;
      g = Math.min(0.9, M.stray * drift * (0.7 + 0.9 * grp) * (c.lining ? 1.1 : 1));
      if (c.hw) g = mix(g, Math.min(0.95, c.hg * O.gold), c.hw * 0.7);
      const [lw, lg] = env.late(c);
      c.lw2 = lw;
      c.lg = lg;
      g = mix(g, lg, lw);
      //
      c.keepG = (c.lay < 0 ? 0.6 : 0.4) * ss(0.55, 0.9, c.mem || 0);
      c.g00 = g;
      g = Math.max(g, c.keepG);
    }
    c.g0 = g;
    c.gs = g;
    outside += c.w * (c.g00 ?? g) * (c.heart ? 0.3 : 1);
  }
  //
  const want = Math.max(0, M.share - outside),
    wsum = hearts.reduce((s, h) => s + Math.pow(h.L.w, 0.6), 0) || 1;
  for (const h of hearts) {
    h.cap = h.L.w * M.most * M.core;
    h.want = Math.min(h.cap, (want * Math.pow(h.L.w, 0.6)) / wsum);
  }
  const grow = (h, lim) => {
    lim = Math.min(lim, h.cap);
    while (h.got < lim && h.n < h.order.length) {
      const c = h.order[h.n];
      //
      if (c.cost > 12 || h.gotV.some((g, i) => g > M.one * (views[i].share || 1))) {
        h.n = h.order.length;
        h.lim = c.cost;
        break;
      }
      if (c.belt > 0.7) {
        h.n++;
        continue;
      }
      h.n++;
      h.lim = c.cost;
      const kept = M.core * 0.92;
      h.got += c.w * kept;
      c.wv.forEach((e, i) => (h.gotV[i] += e * kept));
    }
  };
  for (const h of hearts) grow(h, h.want);
  for (let it = 0; it < 3; it++) {
    const got = hearts.reduce((s, h) => s + h.got, 0),
      open = hearts.filter((h) => h.n < h.order.length && h.got < h.cap);
    if (got > want - 0.005 || !open.length) break;
    for (const h of open) grow(h, h.got + (want - got) / open.length);
  }
  for (const h of hearts) {
    const lim = h.lim ?? 0;
    for (const c of h.L.list) {
      const e = (lim - c.cost) / 0.35;
      //
      c.rim = ss(-4, -0.6, e) * (1 - ss(0.5, 0.9, c.belt));
      //
      c.in =
        ss(-0.6, 0.8, e) * (1 - ss(0.5, 0.9, c.belt)) * (1 - 0.7 * ss(0.45, 0.65, vn(c.x / 24 + 5, c.z / 30, 735)));
      //
      const rest = (c.g0 * 0.9 + 0.1 * ss(-2, -0.6, e) * (1 - (c.lw2 || 0))) * (1 - 0.6 * c.belt * (1 - (c.lw2 || 0)));
      //
      c.gs = Math.max(
        mix(mix(rest, M.core, c.in), Math.min(0.95, (c.hg || 0) * O.gold), (c.hw || 0) * 0.6),
        mix(0, c.lg || 0, c.lw2 || 0),
        c.keepG,
      );
    }
  }
  //
  //
  for (const c of clumps) {
    const s = c.wv.reduce((a, b) => a + b, 0);
    c.wvN = s > 0 ? c.wv.map((e) => e / s) : null;
  }
  const bias = views.map(() => 1),
    gotV = views.map(() => 0);
  const settle = () => {
    gotV.fill(0);
    for (const c of clumps) {
      let b = 1;
      if (c.wvN) {
        b = 0;
        c.wvN.forEach((e, i) => (b += e * bias[i]));
      }
      const grow2 = c.rim ? Math.max(c.gs, mix(c.gs, M.core, c.rim * ss(1, 2, b) * (1 - (c.lw2 || 0)))) : c.gs;
      const g =
          c.fix != null
            ? c.gs
            : Math.min(0.95, Math.max(c.keepG, grow2 * mix(Math.min(b, 2), 1, Math.max(c.lw2 || 0, c.in || 0)))),
        isG = draw(c) < g;
      c.gold = isG;
      c.t.forEach((t, i) => {
        if (t.alder) {
          t.gold = false;
          return;
        }
        const u = ih(c.id, i, 751),
          v = ih(c.id, i, 752);
        //
        t.gold = u < 0.72 ? isG : v < g;
        if (t.gold) for (let k = 0; k < views.length; k++) gotV[k] += t['a' + k] || 0;
      });
    }
  };
  //
  for (let it = 0; it < 8; it++) {
    settle();
    views.forEach((_, i) => {
      if (tots[i] > 0)
        bias[i] = Math.min(2.4, Math.max(0.6, bias[i] * Math.pow(goal[i] / Math.max(0.05, gotV[i] / tots[i]), 1.6)));
    });
  }
  settle();
  const share = (i) => {
    let g = 0;
    for (const t of trees) if (t.gold) g += t['a' + i] || 0;
    return +(g / (tots[i] || 1)).toFixed(3);
  };
  return {
    hearts: hearts.map((h) => ({
      x: Math.round(h.c.x),
      z: Math.round(h.c.z),
      spur: h.L.P.i,
      at: h.sc.map((v) => +v.toFixed(2)),
      got: +h.got.toFixed(3),
      lay: +h.L.w.toFixed(3),
    })),
    share: views.map((_, i) => share(i)),
    trim: bias.map((b) => +b.toFixed(2)),
  };
}
