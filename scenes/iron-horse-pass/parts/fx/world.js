//
import { add, sub, mad, dot, len, norm, qrot, clamp, isV3 } from './util.js';

export function makeWorld(ctx) {
  const L = ctx.layout,
    T = ctx.terrain,
    ph = ctx.physics,
    core = ph.core,
    desc = ph.desc || {};
  const drop = L.TRESTLE?.formationDrop ?? 0.6;
  const terr = (x, z) => {
    let h = (T?.surfaceAt || T?.heightAt)?.call(T, x, z);
    if (!Number.isFinite(h)) h = -1e4;
    const w = T?.waterAt?.(x, z);
    return w && w.y > h ? w.y : h;
  };
  const tr = desc.trestle || {},
    bents = (tr.bents || []).slice().sort((a, b) => a.s - b.s);
  const s0 = bents.length ? bents[0].s : (L.TRESTLE?.sStart ?? 1e9),
    s1 = bents.length ? bents[bents.length - 1].s : (L.TRESTLE?.sEnd ?? -1e9);
  const spans = [];
  if (bents.length)
    bents.slice(0, -1).forEach((b, i) => {
      const sp = tr.spans?.[i] || {};
      const l = bents[i + 1].s - b.s;
      if (sp.kind === 'truss' || l > 12)
        spans.push({ s0: b.s, s1: bents[i + 1].s, depth: sp.depth || core.meta?.spans?.[i]?.depth || l / 8 });
    });
  else for (const sp of L.SPANS || []) spans.push({ ...sp });
  const deck = ctx.works?.deck || {};
  const num = (v, d, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : d);
  const pitch = num(deck.ties?.pitch, 0.42, 0.2, 1.2),
    tw = num(deck.ties?.width, pitch * 0.57, 0.05, pitch);
  const W = {
    terr,
    bents,
    spans,
    s0,
    s1,
    drop,
    deckHalf: num(deck.halfWidth, tr.deckHalfWidth ?? 1.6, 0.8, 6),
    deckTop:
      Number.isFinite(deck.top) && Math.abs(deck.top) < 1 ? -Math.abs(deck.top) : -Math.abs(tr.deckDepth ?? 0.14),
    deckDepth: num(deck.thickness, 0.22, 0.05, 1.5),
    porosity: deck.ties ? 1 - tw / pitch : (tr.porosity ?? 0.4),
    pitch,
    stringers:
      Array.isArray(deck.stringers) && deck.stringers.length >= 2 && deck.stringers.flat().every(Number.isFinite)
        ? ((v) => [Math.min(...v), Math.max(...v)])(deck.stringers.flat().map(Math.abs))
        : [0.45, 1.15],
    onDeck: (s) => s > s0 && s < s1,
    spanAt: (s) => spans.find((p) => s > p.s0 && s < p.s1),
  };
  //
  W.frame = (s) => {
    if (core.trackAt) {
      const f = core.trackAt(s);
      if (isV3(f?.position) && isV3(f.forward) && isV3(f.right))
        return { p: Array.from(f.position), f: Array.from(f.forward), r: Array.from(f.right) };
    }
    const p = L.trackPos(s),
      f = norm(L.trackTangent(s));
    return { p, f, r: norm([-f[2], 0, f[0]]) };
  };
  W.at = (s, lat, up = 0) => {
    const f = W.frame(s);
    return [f.p[0] + f.r[0] * lat, f.p[1] + up, f.p[2] + f.r[2] * lat];
  };
  W.locate = (p) => {
    const q = core.locate?.(p[0], p[1], p[2]);
    if (q) return [q.s, q.lateral];
    return L.trackProject ? L.trackProject(p[0], p[2]) : [0, 0];
  };
  const bh = num(ctx.works?.track?.ballastHalf, 2.1, 1, 5);
  W.ground = (p, f) => {
    //
    let h = terr(p[0], p[2]);
    if (h < -9e3) h = f.p[1] - drop;
    const d = sub(p, f.p),
      lat = Math.abs(dot(d, f.r)),
      rail = f.p[1] + (d[0] * f.f[0] + d[2] * f.f[2]) * f.f[1];
    const crown = rail + W.deckTop - 0.05 - Math.max(0, lat - (bh - 0.62)) * 0.68;
    return lat < bh + 0.1 ? Math.max(h, Math.min(crown, rail)) : h;
  };
  //
  //
  {
    const lw = L.WIND || [0, 0, 1],
      l = Math.hypot(lw[0], lw[2]) || 1,
      wd = desc.wind;
    W.wind = isV3(ph.wind?.mean)
      ? Array.from(ph.wind.mean)
      : wd?.direction
        ? [wd.direction[0] * wd.speed, 0, wd.direction[1] * wd.speed]
        : [(lw[0] / l) * 3.5, 0, (lw[2] / l) * 3.5];
  }
  W.airAt = (p, t, h) => {
    let v = null;
    try {
      v = ph.wind?.at ? ph.wind.at(p[0], p[1], p[2], t, h) : core.air?.(p[0], p[1], p[2], Math.max(0, t - 2));
    } catch (e) {
      v = null;
    }
    return isV3(v) ? [v[0], 0, v[2]] : W.wind.slice();
  };
  const caps = [];
  const mem = (ctx.works?.members || []).filter((m) => m && isV3(m.a) && isV3(m.b));
  if (mem.length > 8)
    for (const m of mem) {
      const sz = Array.isArray(m.size) || ArrayBuffer.isView(m.size) ? Math.max(m.size[0], m.size[1] ?? 0) : +m.size;
      const r = num(sz / 2, 0.18, 0.02, 3);
      if (r >= 0.1) caps.push({ a: Array.from(m.a), b: Array.from(m.b), r });
    }
  else
    for (const o of desc.solids || []) {
      if (o.carrier != null && o.carrier >= 0) continue;
      if (isV3(o.a) && isV3(o.b)) caps.push({ a: Array.from(o.a), b: Array.from(o.b), r: o.radius || 0.2 });
      else if (isV3(o.center) && isV3(o.half)) {
        const h = o.half,
          q = o.quaternion || [0, Math.sin((o.yaw || 0) / 2), 0, Math.cos((o.yaw || 0) / 2)];
        const k = h[0] >= h[1] && h[0] >= h[2] ? 0 : h[1] >= h[2] ? 1 : 2,
          r = (h[(k + 1) % 3] + h[(k + 2) % 3]) / 2;
        const e = [0, 0, 0];
        e[k] = Math.max(0, h[k] - r * 0.5);
        const v = qrot(q, e);
        caps.push({ a: sub(o.center, v), b: add(o.center, v), r });
      }
    }
  const mid = W.frame(Number.isFinite(s0) && s0 < 1e8 ? (s0 + s1) / 2 : 0),
    ext = Math.min(200, Math.max(0, s1 - s0) / 2 + 15);
  const near = caps.filter((c) => {
    const m = sub(mad(c.a, sub(c.b, c.a), 0.5), mid.p);
    return Math.abs(dot(m, mid.r)) < 12 && Math.abs(dot(m, mid.f)) < ext + 20 && m[1] > -14;
  });
  if (near.length < 4) {
    //
    for (const b of bents)
      if (b.height > 2.5) {
        near.push({ a: W.at(b.s, -1.8, -1.1), b: W.at(b.s, 1.8, -1.1), r: 0.2, s: b.s });
        for (const g of [-1, 1])
          near.push({ a: W.at(b.s, g * 1.4, -1.2), b: W.at(b.s, g * (1.4 + b.height / 5), -b.height), r: 0.2, s: b.s });
      }
  }
  for (const c of near) {
    c.ab = sub(c.b, c.a);
    c.l2 = Math.max(1e-6, dot(c.ab, c.ab));
  }
  W.caps = near;
  W.capDist = (c, p) => {
    const u = clamp(dot(sub(p, c.a), c.ab) / c.l2, 0, 1);
    return len(sub(p, mad(c.a, c.ab, u))) - c.r;
  };
  W.capsNear = (p, R, n = 3) =>
    near
      .map((c) => [W.capDist(c, p), c])
      .filter((x) => x[0] < R)
      .sort((a, b) => a[0] - b[0])
      .slice(0, n)
      .map((x) => x[1]);
  return W;
}
