import { sub, dot, norm, clamp } from '../lib.js';
import { DEF, Buf, plan, emit } from './leaf.js';
import { SKIN, retune } from './skin.js';

function visible(leaves, c, W = 320, H = 180) {
  const Z = new Float32Array(W * H).fill(1e9),
    ID = new Int16Array(W * H).fill(-1),
    th = (c.tv * 16) / 9;
  leaves.forEach((l, li) => {
    const P = l.geo.position,
      I = l.geo.index,
      n = P.length / 3,
      S = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) {
      const a = P[v * 3] - c.e[0],
        b = P[v * 3 + 1] - c.e[1],
        d = P[v * 3 + 2] - c.e[2],
        q = a * c.f[0] + b * c.f[1] + d * c.f[2];
      S[v * 3] = (0.5 + (0.5 * (a * c.r[0] + b * c.r[1] + d * c.r[2])) / (q * th)) * W;
      S[v * 3 + 1] = (0.5 - (0.5 * (a * c.u[0] + b * c.u[1] + d * c.u[2])) / (q * c.tv)) * H;
      S[v * 3 + 2] = q;
    }
    for (const t of l.blade) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        e = I[t + 2] * 3;
      if (S[a + 2] < 0.05 || S[b + 2] < 0.05 || S[e + 2] < 0.05) continue;
      const ax = S[a],
        ay = S[a + 1],
        bx = S[b],
        by = S[b + 1],
        cx = S[e],
        cy = S[e + 1];
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
        x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))),
        y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
        y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
      if (x0 > x1 || y0 > y1) continue;
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(det) < 1e-9) continue;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5 - ax,
            py = y + 0.5 - ay,
            u = (px * (cy - ay) - (cx - ax) * py) / det,
            v = ((bx - ax) * py - px * (by - ay)) / det;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = S[a + 2] * (1 - u - v) + S[b + 2] * u + S[e + 2] * v,
            q = y * W + x;
          if (z < Z[q]) {
            Z[q] = z;
            ID[q] = li;
          }
        }
    }
  });
  const out = new Float32Array(leaves.length);
  for (let i = 0; i < ID.length; i++) if (ID[i] >= 0) out[ID[i]] += 1 / (W * H);
  return out;
}

export function skinOf(k) {
  if (!k('skin', 1)) return null;
  const o = {};
  for (const n in SKIN) o[n] = k(n, SKIN[n]);
  return (material) => {
    const w = retune(material?.wgsl, o);
    return w ? { ...material, wgsl: w } : null;
  };
}
const VIEWS = [
  ['v-foliage', 1],
  ['v-fig', 0.7],
];

export default {
  async build(K) {
    const p = K.get('ev-fig');
    if (!p?.leaves?.length) return;
    const t0 = performance.now(),
      o = {};
    for (const k in DEF) o[k] = K.k(k, DEF[k]);
    if (!K.k('skin', 1) || K.k('noskin', 0)) {
      o.vein = K.k('vein', 1);
      o.comp = 1 + 0.1 * o.form;
    }
    const budget = K.k('budget', 135000),
      closeB = K.k('close', 100000),
      most = K.k('leaves', 36),
      least = K.k('least', 0.0006);
    const L = p.leaves,
      cams = [21.6, 23, 24.6].map((t) => K.cam(t));
    const live = L.filter((l) => K.footprint(...l.center, { close: true, margin: 0.25 }) < Infinity);
    const vis = new Float32Array(live.length),
      near = new Float32Array(live.length);
    for (const c of cams) {
      const v = visible(live, c, 256, 144);
      for (let i = 0; i < v.length; i++) vis[i] += v[i] / cams.length;
    }
    for (const [name, w] of VIEWS) {
      if (!K.paths?.[name]) continue;
      for (const s of [0.5, 2.5]) {
        const v = visible(live, K.close(name, s), 160, 90);
        for (let i = 0; i < v.length; i++) near[i] += (w * v[i]) / 2;
      }
    }
    const items = live
      .map((l, i) => ({ l, vis: vis[i], near: near[i], merit: vis[i] + 0.15 * near[i] }))
      .filter((it) => it.merit > least)
      .sort((a, b) => b.merit - a.merit)
      .slice(0, most);
    const use = [];
    for (const it of items) {
      it.F = plan(it.l, o);
      if (it.F) use.push(it);
    }
    if (!use.length) return;
    const t1 = performance.now();
    const rest = L.reduce((s, l) => s + l.tris, 0) - use.reduce((s, it) => s + it.l.tris, 0);
    const avail = Math.max(30000, budget - rest),
      wsum = use.reduce((s, it) => s + Math.sqrt(it.merit), 0);
    const top = use
        .filter((it) => it.near > 0.004)
        .sort((a, b) => b.near - a.near)
        .slice(0, 14),
      csum = top.reduce((s, it) => s + Math.sqrt(it.near), 0);
    for (const it of use) {
      it.t1 = clamp((avail * Math.sqrt(it.merit)) / wsum, Math.max(700, it.l.tris), 6000);
      it.t0 = it.t1;
      it.t2 = Math.max(300, Math.min(it.l.tris, it.t1 * 0.4));
    }
    for (const it of top) it.t0 = Math.min(16000, it.t1 + (closeB * Math.sqrt(it.near)) / csum);
    const bufs = [150000, 90000, 40000].map((n) => new Buf(n)),
      eye = cams[1].e,
      done = new Set(),
      report = [];
    for (const it of use) {
      const { l, F } = it,
        under = dot(l.normal, norm(sub(eye, l.center))) < -0.1,
        n = bufs.map((b) => b.ni);
      emit(F, bufs[0], it.t0, { under, rim: it.t0 > it.t1 });
      emit(F, bufs[1], it.t1, { under });
      emit(F, bufs[2], it.t2, { under });
      done.add(l.i);
      report.push([l.i, l.tris, ...bufs.map((b, i) => (b.ni - n[i]) / 3)]);
    }
    for (const l of L) if (!done.has(l.i)) for (const b of bufs) b.copy(l.geo);
    const err = [0, 0.0003, 0.0011];
    const levels = bufs.map((b, i) => ({ err: err[i], geo: b.done() }));
    K.replace(p, { levels, film: 1 }, { cut: false, skin: skinOf(K.k) });
    K.stat({
      fig: {
        leaves: use.length,
        fitMs: Math.round(t1 - t0),
        genMs: Math.round(performance.now() - t1),
        top: report.slice(0, 5),
      },
    });
    if (K.offline)
      globalThis.figReport = {
        report,
        use: use.map((it) => [
          it.l.i,
          +it.vis.toFixed(4) + '/' + +it.near.toFixed(3),
          it.l.twig,
          +it.l.seen.toFixed(2),
        ]),
        rest,
      };
  },
};
