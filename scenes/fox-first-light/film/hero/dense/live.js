import { vertexBuffer, indexBuffer } from '../../../engine/gpu.js';
import { castCut, pack3 } from '../../lod/core.js';
import { prepare, choose } from '../../lod/pick.js';
import * as FINE_ from '../fine/index.js';
import { VSTRIDE, XSTRIDE } from '../pack.js';
import * as TXM_ from '../../rfx/mesh.js';

export const wrapH = (h) => ({ ...h, u32: new Uint32Array(h.data.buffer, h.data.byteOffset, h.data.length) });

export function heroLive(L, r, live) {
  const dev = r.device,
    items = live.filter((it) => it.dense?.solid);
  if (!items.length) return null;
  let nv = 0;
  for (const it of items) nv += it.dense.solid.nv;
  const VB = new Uint8Array(nv * VSTRIDE),
    XB = new Uint8Array(nv * XSTRIDE);
  let ov = 0;
  const D = [];
  const byPart = {};
  const distOf = (v, d) =>
    Math.max(0.5, Math.hypot(d.c[0] - v.eye[0], d.c[1] - v.eye[1], d.c[2] - v.eye[2]) - d.r * 0.5);
  const thrOf = (v, d) => {
    const q = distOf(v, d),
      t = v.threshold * L.soft(v, q);
    return d.D ? t * L.below(d.D, v, q, t) : t;
  };
  for (const it of items) {
    const s = it.dense.solid,
      h = wrapH(s.h);
    VB.set(new Uint8Array(s.vb, 0, s.nv * VSTRIDE), ov * VSTRIDE);
    if (s.xb) XB.set(new Uint8Array(s.xb, 0, s.nv * XSTRIDE), ov * XSTRIDE);
    const c = s.lo.map((v, k) => (v + s.hi[k]) / 2),
      rad = Math.hypot(s.hi[0] - s.lo[0], s.hi[1] - s.lo[1], s.hi[2] - s.lo[2]) / 2;
    const d = { it, h, part: s.part, c, r: rad, off: ov, base: s.base, sh: new Map() };
    prepare(h);
    d.D = L.density ? L.density(h, s.base) : null;
    d.size = Math.max(s.hi[0] - s.lo[0], s.hi[1] - s.lo[1], s.hi[2] - s.lo[2]);
    const U = new Uint32Array(s.vb, 0, s.nv * 10),
      X = s.xb ? new Uint32Array(s.xb, 0, s.nv * 8) : null,
      hide = new Uint8Array(s.nv);
    for (let i = 0; i < s.nv; i++) {
      const m = U[i * 10 + 3] >>> 24;
      if (m === 3 || m === 4 || m === 5 || (X && X[i * 8 + 3] >>> 24 !== 0)) hide[i] = m === 5 ? 3 : 1;
    }
    const vis = L.vis.add({
      part: s.part,
      h,
      P: pack3(new Float32Array(s.vb, 0, s.nv * 10), 10),
      hide,
      off: ov,
      items: [{ id: 0, bound: [c[0], c[1], c[2], rad], view: (v) => ({ ...v, pad: 0.05, threshold: thrOf(v, d) }) }],
    });
    d.cut = L.cut(h, { offset: ov, label: 'lodHeroCut', vis });
    it.dl = d;
    D.push(d);
    FINE_.keep([d]);
    ov += s.nv;
    s.vb = s.xb = null;
    const q = (byPart[s.part] ||= { source: 0, base: 0, ms: 0, bytes: 0, list: [], sh: [0, 0, 0, 0] });
    q.source += h.sourceTriangles;
    q.base += s.base;
    q.ms = Math.max(q.ms, s.ms);
    q.bytes += s.nv * 72 + h.indices.byteLength + h.data.byteLength;
    q.list.push(d);
  }
  const vb = vertexBuffer(dev, VB, 'lodHeroV'),
    xb = vertexBuffer(dev, XB, 'lodHeroX');
  TXM_.attach(L, r, D, vb, xb);
  const seen = (v, d) => {
    if (v.planes)
      for (const p of v.planes) if (p[0] * d.c[0] + p[1] * d.c[1] + p[2] * d.c[2] + p[3] < -d.r) return false;
    return true;
  };
  for (const k in byPart) {
    const q = byPart[k];
    L.part(k, {
      weight: k === 'trunk' ? 1.3 : 1.1,
      cost: (v) => {
        let n = 0;
        for (const d of q.list) if (seen(v, d)) n += choose(d.h, v, thrOf(v, d)).triangles;
        return n;
      },
    });
    L.report(k, {
      source: q.source,
      base: q.base,
      buildMs: q.ms,
      mb: +(q.bytes / 1e6).toFixed(1),
      items: q.list.map((d) => `${d.it.kind}${d.it.seed}:${d.h.sourceTriangles}`),
    });
  }
  const castFor = (d, e) => {
    let s = d.sh.get(e);
    if (!s) {
      const I = castCut(d.h, e, Math.max(20000, Math.min(80000, Math.max(d.base * 2, d.h.sourceTriangles * 0.1))));
      for (let j = 0; j < I.length; j++) I[j] += d.off;
      d.sh.set(e, (s = { n: I.length, buf: I.length ? indexBuffer(dev, I, 'lodHeroS') : null }));
    }
    return s;
  };
  FINE_.attach(L, r, D, vb, xb);
  const active = [];
  return {
    has: (it) => !!it.dl && L.on(it.dl.part),
    key: () =>
      D.reduce((s, d, i) => s + (L.on(d.part) ? 1000 + i : 0), 0) +
      Math.round(L.params.shadow * 100) * 100000 +
      Math.round((L.params.cast ?? 0.5) * 100) * 7 +
      Math.round((L.params.speck ?? 2) * 10) * 0.01,
    update(f) {
      active.length = 0;
      const dbg = L.mode() === 1;
      let all = 0;
      for (const k in byPart) {
        const q = byPart[k],
          t0 = performance.now();
        let tris = 0,
          cl = 0,
          dr = 0,
          cu = 0,
          was = 0;
        if (L.on(k)) {
          const v = L.view(f, k, 0.05);
          for (const d of q.list) {
            if (!seen(v, d)) {
              d.cut.clear();
              continue;
            }
            d.cut.update(v, { threshold: thrOf(v, d), debug: dbg });
            cu += d.cut.culled;
            if (d.cut.n) {
              active.push(d);
              was += d.base;
              tris += d.cut.tris;
              cl += d.cut.clusters;
              dr++;
            }
          }
          all += tris;
          L.report(k, {
            drawn: tris,
            was,
            culled: cu,
            clusters: cl,
            draws: dr,
            thr: +v.threshold.toFixed(2),
            ms: +(performance.now() - t0).toFixed(2),
          });
        } else {
          q.sh.fill(0);
          L.report(k, { drawn: 0, was: 0, culled: 0, clusters: 0, draws: 0, shadow: 0, ms: 0 });
        }
      }
      return all;
    },
    clear() {
      active.length = 0;
    },
    reaches: (vis) => D.some((d) => L.on(d.part) && vis(d)),
    draw(p) {
      if (!active.length) return;
      p.setVertexBuffer(0, vb);
      p.setVertexBuffer(1, xb);
      for (const d of active) d.cut.draw(p);
    },
    drawShadow(p, c, vis) {
      const k0 = L.params.cast ?? 0.5,
        e = L.castErr(c, k0);
      if (!e) return;
      let set = false;
      for (const k in byPart) byPart[k].sh[c] = 0;
      let small = 0;
      for (const d of D) {
        if (!L.on(d.part) || !vis(d)) continue;
        if (L.casts && !L.casts(c, d.size)) {
          small++;
          continue;
        }
        const s = castFor(d, e);
        if (!s.n) continue;
        if (!set) {
          set = true;
          p.setVertexBuffer(0, vb);
          p.setVertexBuffer(1, xb);
        }
        p.setIndexBuffer(s.buf, 'uint32');
        p.drawIndexed(s.n, 1, 0);
        byPart[d.part].sh[c] += s.n / 3;
      }
      (L.stats.saved.specks ||= [0, 0, 0, 0])[c] = small;
      for (const k in byPart) L.report(k, { shadow: byPart[k].sh.reduce((a, b) => a + b, 0) });
    },
  };
}
