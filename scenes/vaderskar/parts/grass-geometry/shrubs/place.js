import { rng, clamp, mix, ss, fbm, vnoise, ihash } from './util.js';
import { FORMS, VIEW_SCATTER } from './forms.js';

const MASSES = {
  jun: { forms: ['ragged', 'spire', 'bushy', 'ragged', 'spire'], step: 0.8, wide: 1.15 },
  dark: { forms: ['spire', 'column', 'ragged', 'spire'], step: 0.8, wide: 1.1, tone: 0.85 },
  mix: { forms: ['bushy', 'thicket', 'ragged', 'leafy', 'thicket'], step: 1.4, wide: 1.0 },
  leaf: { forms: ['thicket', 'thicket', 'leafy', 'thicket'], step: 1.6, wide: 0.95 },
  scrub: { forms: ['thicket', 'thicket', 'bramble', 'bushy', 'ragged'], step: 1.3, wide: 1.1 },
  broad: { forms: ['thicket', 'bramble', 'thicket'], step: 1.1, wide: 1.4, stay: 1 },
  merge: { forms: ['bank', 'thicket', 'bank'], step: 2.0, wide: 1.2, k: 0.45 },
  low: { forms: ['bramble', 'mat', 'young', 'thicket', 'bramble'], step: 1.8, wide: 1.2 },
  heath: { forms: ['patch', 'heath', 'patch'], step: 1.5, wide: 1.3, yard: 1 },
  green: { forms: ['scrub', 'scrub', 'bramble', 'heath'], step: 1.5, wide: 1.2, yard: 1 },
};

export function scatter(G, L, seed, heroes, opt = {}) {
  let r = rng(seed * 977 + 13);
  const reseed = (a, b, c) => {
    r = rng((ihash(Math.round(a * 16), Math.round(b * 16), seed * 31 + c) * 2147483647) | 0);
  };
  const n = G.n,
    cell = G.size / n,
    Hh = G.height;
  const FC = G.fineCover || { n, data: G.cover },
    fn = FC.n,
    fc = G.size / fn,
    C = FC.data;
  const refined = !!G.refined;
  const core = L.coreBounds || { minX: G.minX, maxX: G.minX + G.size, minZ: G.minZ, maxZ: G.minZ + G.size };
  const inCore = (x, z) => x > core.minX && x < core.maxX && z > core.minZ && z < core.maxZ;
  const idx = (x, z) => clamp(((z - G.minZ) / cell) | 0, 0, n - 1) * n + clamp(((x - G.minX) / cell) | 0, 0, n - 1);
  const fi = (x, z) => (clamp(((z - G.minZ) / fc) | 0, 0, fn - 1) * fn + clamp(((x - G.minX) / fc) | 0, 0, fn - 1)) * 8;
  const at = (x, z, c) => C[fi(x, z) + c] / 255;
  const hAt = (x, z) => Hh[idx(x, z)];
  const ring = (x, z, c, e) => {
    let s = at(x, z, c);
    for (let q = 0; q < 6; q++) s += at(x + Math.cos(q * 1.047) * e, z + Math.sin(q * 1.047) * e, c);
    return s / 7;
  };
  const occ = new Map(),
    OC = 4;
  const key = (i, j) => (i + 4096) * 8192 + j + 4096;
  const put = (x, z, rad, hard) => {
    const k = key(Math.floor(x / OC), Math.floor(z / OC));
    let a = occ.get(k);
    if (!a) occ.set(k, (a = []));
    a.push([x, z, rad, hard]);
  };
  const free = (x, z, rad, k = 0.62) => {
    const i0 = Math.floor(x / OC),
      j0 = Math.floor(z / OC);
    for (let j = j0 - 2; j <= j0 + 2; j++)
      for (let i = i0 - 2; i <= i0 + 2; i++) {
        const a = occ.get(key(i, j));
        if (!a) continue;
        for (const o of a) {
          const d = Math.hypot(o[0] - x, o[1] - z);
          if (d < (o[3] ? o[2] + rad * 0.8 : (o[2] + rad) * k)) return false;
        }
      }
    return true;
  };
  for (const h of heroes)
    put(
      h.x,
      h.z,
      (h.r || 1) * (h.form === 'bramble' || h.form === 'thicket' || h.form === 'twiggy' ? 0.75 : 1) + 0.3,
      true,
    );
  const zone = opt.only;
  for (const t of G.trees || L.trees || []) put(t.x, t.z, 1.2, true);
  for (const v of Object.values(L.views || {}))
    if (v.position && v.position[1] - hAt(v.position[0], v.position[2]) < 6) put(v.position[0], v.position[2], 3, true);
  for (const s of opt.shots || []) {
    const a = s.from?.position,
      b = s.to?.position;
    if (!a || !b) continue;
    const n = Math.min(20, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2));
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 0,
        x = mix(a[0], b[0], t),
        z = mix(a[2], b[2], t);
      if (mix(a[1], b[1], t) - hAt(x, z) < 4) put(x, z, 3, true);
    }
  }
  const clearAt = G.clearAt
    ? (x, z) => G.clearAt(x, z)
    : (x, z) => {
        const c = L.clearance?.(x, z);
        return c < 1e6 ? Math.max(0, c - G.heightAt(x, z)) : 99;
      };
  const chapels = (L.buildings || []).filter((b) => b.kind === 'chapel');
  const bDist = typeof L.buildingDist === 'function' ? (x, z) => L.buildingDist(x, z) : null;
  const nearWall = (x, z, rad) => {
    if (!bDist) return false;
    const d = bDist(x, z);
    if (d < rad + 0.5) return true;
    for (const b of chapels) if (d < rad + 5 && Math.hypot(x - b.x, z - b.z) < 20) return true;
    return false;
  };
  const capAt = G.capAt || (() => 99);
  const blocked = (x, z, rad, hand, seam, yard) => {
    if (hAt(x, z) < 0.6) return true;
    if (zone && !zone(x, z)) return true;
    if (G.narrowPaths && G.trackAt) {
      const t = G.trackAt(x, z);
      if (t && t.d < (t.track.tread || 0) / 2 + rad * 0.7 + 0.3) return true;
    }
    if (nearWall(x, z, rad)) return true;
    if (capAt(x, z) < (yard ? 0.4 : 90)) return true;
    const k = fi(x, z);
    if (C[k + 7] > 20 || C[k + 5] > 80 || C[k + 6] > 110) return true;
    if (!seam && C[k] > (refined ? 110 : 160)) return true;
    const e = Math.max(0.8, rad * 0.8);
    if (hand) {
      let rk = 0;
      for (let q = 0; q < 6; q++) rk += C[fi(x + Math.cos(q * 1.047) * e * 0.7, z + Math.sin(q * 1.047) * e * 0.7)];
      if (rk / 6 > (refined ? 120 : 160)) return true;
    }
    for (let q = 0; q < 8; q++) {
      const a = q * 0.785,
        kk = fi(x + Math.cos(a) * e, z + Math.sin(a) * e);
      if (C[kk + 7] > 60 || C[kk + 5] > 150) return true;
    }
    return false;
  };
  const hollow = (x, z) => {
    const e = 4,
      h = hAt(x, z);
    return clamp(((hAt(x + e, z) + hAt(x - e, z) + hAt(x, z + e) + hAt(x, z - e)) / 4 - h) * 2.5, -1, 1);
  };
  const rockN = (x, z) => ring(x, z, 0, 2.5);
  const crack = (x, z) => {
    const u = (x * 0.8 + z * 0.6) / 9 + vnoise(x / 20, z / 20, 5) * 1.5,
      v = (-x * 0.6 + z * 0.8) / 14 + vnoise(x / 25, z / 25, 6) * 1.5;
    return Math.max(
      1 - ss(0.3, 1.5, Math.abs(u - Math.round(u)) * 9),
      0.7 * (1 - ss(0.3, 1.5, Math.abs(v - Math.round(v)) * 14)),
    );
  };
  const out = [];
  const density = opt.density ?? 1;
  const choose = (x, z, age, lead) => {
    const dry = at(x, z, 2),
      rock = rockN(x, z),
      forest = at(x, z, 4),
      hol = hollow(x, z),
      sh = ring(x, z, 3, 3);
    const moist = clamp(1 - dry + hol * 0.4);
    let fam = lead;
    if (!fam || r() < 0.25) {
      const reg = fbm(x / 40, z / 40, seed + 3);
      const wj = Math.max(0.1, 2.4 + rock * 1.5 + dry * 0.8 - moist),
        wl = Math.max(0.05, 0.15 + moist * 1.2 + (reg - 0.5) * 1.0 + forest * 0.4 + sh * 0.3);
      const wb = Math.max(0.05, 0.25 + moist * 0.8 + sh * 0.5 + (0.5 - reg)),
        wt = 0.06 + dry * 0.08;
      let t = r() * (wj + wl + wb + wt);
      fam = (t -= wj) < 0 ? 'jun' : (t -= wl) < 0 ? 'leaf' : (t -= wb) < 0 ? 'bram' : 'twig';
    }
    const q = r();
    if (fam === 'jun') {
      if (age < 0.3) return q < 0.85 ? 'young' : 'mat';
      if (hol > 0.3) return q < 0.35 ? 'bushy' : q < 0.6 ? 'column' : q < 0.85 ? 'ragged' : 'spire';
      if (rock > 0.4 || hol < -0.4) return q < 0.15 ? 'mat' : q < 0.55 ? 'spire' : q < 0.9 ? 'ragged' : 'bushy';
      return q < 0.4 ? 'spire' : q < 0.75 ? 'ragged' : q < 0.88 ? 'bushy' : q < 0.95 ? 'column' : 'mat';
    }
    if (fam === 'leaf') return q < 0.5 ? 'leafy' : q < 0.75 ? 'willow' : 'alder';
    if (fam === 'bram') return q < 0.55 ? 'thicket' : 'bramble';
    return 'twiggy';
  };
  const zones = [],
    views = [],
    opens = [];
  if (opt.authored && typeof L.project === 'function')
    for (const v in VIEW_SCATTER) {
      const cam = L.views?.[v];
      if (!cam) continue;
      const S = VIEW_SCATTER[v];
      for (const z of S.clear || []) zones.push([v, cam.position, ...z]);
      for (const z of S.open || []) opens.push([v, cam.position, ...z]);
      views.push([v, cam, S]);
    }
  const ledges = [];
  const findLedge = (v, l) => {
    if (typeof L.unproject !== 'function') return l;
    const out = [];
    let hits = 0;
    for (const [u, top, foot] of l) {
      let best = null,
        run = null;
      for (let w = top - 0.04; w <= foot + 0.04; w += 0.006) {
        const c = L.unproject(v, u, w, 90),
          rk = c && at(c[0], c[2], 0) > 0.5;
        if (rk) {
          if (!run) run = [w, w];
          else run[1] = w;
        }
        if ((!rk || w + 0.006 > foot + 0.04) && run) {
          if (!best || run[1] - run[0] > best[1] - best[0]) best = run;
          run = null;
        }
      }
      if (best && best[1] - best[0] > 0.015) {
        hits++;
        out.push([u, best[0], best[1] + 0.004]);
      } else out.push([u, top, foot]);
    }
    return hits >= l.length / 2 ? out : l;
  };
  for (const [v, cam, S] of views) for (const l of S.ledges || []) ledges.push([v, cam.position, findLedge(v, l)]);
  const ledgeAt = (l, u) => {
    if (u < l[0][0] || u > l[l.length - 1][0]) return null;
    let i = 0;
    while (i < l.length - 2 && l[i + 1][0] < u) i++;
    const t = (u - l[i][0]) / (l[i + 1][0] - l[i][0]);
    return [mix(l[i][1], l[i + 1][1], t), mix(l[i][2], l[i + 1][2], t)];
  };
  const ledgeRoom = (x, z, rad) => {
    let room = -1;
    for (const [v, c, l] of ledges) {
      if (Math.abs(x - c[0]) > 80 || Math.abs(z - c[2]) > 80) continue;
      const g = G.heightAt(x, z),
        p = L.project(v, [x, g, z]);
      if (p[2] <= 0 || p[2] > 80) continue;
      const q = L.project(v, [x, g + 1, z]),
        perM = Math.max(1e-3, p[1] - q[1]);
      const du = rad * 0.6 * perM * 0.56;
      for (const u of [p[0] - du, p[0], p[0] + du]) {
        const e = ledgeAt(l, u);
        if (!e) continue;
        const [top, foot] = e;
        let lim = 99;
        if (p[1] > top - 0.004 && p[1] < foot) lim = 0;
        else if (p[1] >= foot && p[1] < foot + 0.12) lim = Math.max(0, (p[1] - foot + (foot - top) * 0.2) / perM);
        if (lim < 99) room = room < 0 ? lim : Math.min(room, lim);
      }
    }
    return room;
  };
  const zoneAt = (x, z, skip) => {
    for (const [v, c, u0, v0, u1, v1, keep, maxH, far, farH] of zones) {
      if (v === skip) continue;
      if (Math.abs(x - c[0]) > 160 || Math.abs(z - c[2]) > 160) continue;
      const p = L.project(v, [x, hAt(x, z), z]);
      if (p[2] > 0 && p[0] > u0 && p[0] < u1 && p[1] > v0 && p[1] < v1)
        return [keep, skip && far && (p[2] > far || (p[0] < -0.03 && p[2] > 10)) ? farH : maxH];
    }
    return null;
  };
  const inOpen = (x, z, rad, h) => {
    for (const [v, c, u0, v0, u1, v1, far = 120] of opens) {
      if (Math.abs(x - c[0]) > far || Math.abs(z - c[2]) > far) continue;
      const g = hAt(x, z),
        p = L.project(v, [x, g, z]);
      if (p[2] <= 0 || p[2] > far) continue;
      const perM = Math.max(1e-3, p[1] - L.project(v, [x, g + 1, z])[1]),
        du = rad * 0.6 * perM * 0.56;
      if (p[0] + du > u0 && p[0] - du < u1 && p[1] > v0 && p[1] - h * perM * 0.5 < v1) return true;
    }
    return false;
  };
  const lowForm = (fam) =>
    fam === 'jun' ? (r() < 0.4 ? 'mat' : 'young') : fam === 'twig' ? 'twiggy' : fam === 'heath' ? 'heath' : 'bramble';
  const plant = (x, z, form, age, o = {}) => {
    const cv = o.cv ?? ss(0.1, 0.7, ring(x, z, 3, 2.5));
    const fam = FORMS[form].fam;
    if (!o.h && cv < 0.3 && r() < 0.5) form = lowForm(fam);
    const F = FORMS[form];
    const k = (form === 'young' ? r.range(0.7, 1.5) : mix(0.5, 1.2, age) * r.range(0.85, 1.15)) * mix(0.8, 1.05, cv);
    let h = o.h || Math.min(F.h * k, 2.6),
      rad = o.r || F.r * k * r.range(0.8, 1.25);
    if (o.maxH && h > o.maxH) {
      h = o.maxH * r.range(0.7, 1);
    }
    if (!free(x, z, rad, o.k) || blocked(x, z, rad, o.hand, o.seam, o.yard)) return null;
    if (opens.length && !o.stay && inOpen(x, z, rad, h)) return null;
    let cl = clearAt(x, z);
    if (cl < 99) {
      const e = rad * 0.6;
      cl = Math.min(cl, clearAt(x + e, z), clearAt(x - e, z), clearAt(x, z + e), clearAt(x, z - e));
    }
    if (ledges.length) {
      const room = ledgeRoom(x, z, rad);
      if (room >= 0) cl = Math.min(cl, room);
    }
    if (cl < h) {
      if (cl < (o.minH || 0.35) || (o.hand && cl < Math.max(o.minH || 0.45, h * 0.55))) return null;
      if (cl < h * 0.6) {
        if (fam === 'jun') {
          form = cl > 0.7 ? 'squat' : 'mat';
          rad = Math.min(1.6, rad * 1.2);
        } else if (fam !== 'twig' && fam !== 'heath') form = 'bramble';
      }
      h = Math.min(h, cl * 0.95);
    }
    const p = { x, z, h, r: rad, form, seed: (r() * 1e9) | 0, core: inCore(x, z), clear: cl, tone: o.tone };
    if (o.hand) p.hand = true;
    put(x, z, rad, false);
    out.push(p);
    return p;
  };
  let curView = null;
  const mass = (cx, cz, fx, fz, half, H, kind, depth) => {
    reseed(cx, cz, 1);
    const K = MASSES[kind] || MASSES.mix,
      tone = (K.tone || 1) * r.range(0.95, 1.05);
    const n = clamp(Math.round(((half * 2) / (H * K.step)) * (1 + depth / 6)), 1, 14);
    const order = Array.from({ length: n }, (_, i) =>
      n === 1 ? 0 : K.k ? ((i + 0.5) / n) * 2 - 1 : (i / (n - 1)) * 2 - 1,
    ).sort((a, b) => Math.abs(a) - Math.abs(b));
    const wob = r() * 50;
    let nth = 0;
    for (const q of order) {
      const form = K.k ? K.forms[nth++ % K.forms.length] : r.pick(K.forms),
        F = FORMS[form];
      const env =
        n === 1
          ? 1
          : K.k
            ? mix(1.1, 0.7, Math.abs(q)) * r.range(0.85, 1.15)
            : mix(1.08, 0.65, Math.pow(Math.abs(q), 1.6)) * (0.75 + 0.5 * vnoise(q * 3.5 + wob, 3.3, 41));
      const h0 = H * env * r.range(0.9, 1.12) * (F.kind === 'bed' ? 0.95 : 1.1),
        wk = (F.r / F.h) * (K.wide || 1) * r.range(0.85, 1.2);
      const cand = [];
      for (let t = 0; t < 10; t++) {
        const w = K.stay ? 0.3 : K.k ? 0.5 : 1,
          b = (r() - 0.5) * depth + r.g() * t * 0.4 * w,
          a = q * Math.max(0, half - (K.stay ? 1.5 : K.k ? 0 : 0.8)) + r.g() * (0.4 + t * 0.3) * w;
        const x = cx - fz * a + fx * b,
          z = cz + fx * a + fz * b,
          rk = rockN(x, z);
        cand.push([
          x,
          z,
          b,
          (1 - Math.min(1, Math.abs(rk - 0.3) * 3)) * 0.8 + hollow(x, z) * 0.4 - at(x, z, 0) * 2 - t * 0.06,
        ]);
      }
      cand.sort((p, o) => o[3] - p[3]);
      for (const [x, z, b] of cand) {
        let h = clamp(h0 * (b < 0 ? 0.93 : 1), 0.45, Math.min(3.4, F.h * 1.8)),
          f2 = form;
        const zn = zoneAt(x, z, curView);
        if (zn && h > zn[1]) {
          if (K.k && zn[1] > 1.2) h = zn[1] * r.range(0.85, 1);
          else {
            h = zn[1] * r.range(0.7, 1);
            f2 = 'bramble';
          }
        }
        const rad = clamp(h * (f2 === form ? wk : 2), 0.45, Math.min(K.k ? 4.5 : 3, F.r * 1.7));
        if (
          plant(x, z, f2, 0.8, {
            h,
            r: rad,
            tone: tone * r.range(0.92, 1.08),
            k: K.k || (K.stay ? 0.45 : 0.85),
            hand: 1,
            cv: 1,
            stay: K.stay,
            seam: K.k,
          })
        )
          break;
      }
    }
  };
  const frameOf = (cam, x, z) => {
    const fx = x - cam.position[0],
      fz = z - cam.position[2],
      l = Math.hypot(fx, fz) || 1;
    return [fx / l, fz / l, l];
  };
  for (const [v, cam, S] of views) {
    if (typeof L.unproject !== 'function') break;
    curView = v;
    const tanY = Math.tan((cam.fovY * Math.PI) / 360),
      tanX = tanY * (cam.aspect || 16 / 9);
    for (const [u0, u1, vf, vt, kind, depth = 3] of S.masses || []) {
      const c = L.unproject(v, (u0 + u1) / 2, vf, 220);
      if (!c) continue;
      const [fx, fz] = frameOf(cam, c[0], c[2]);
      const p = L.project(v, [c[0], c[1], c[2]]),
        q = L.project(v, [c[0], c[1] + 1, c[2]]);
      const H = clamp((vf - vt) / Math.max(1e-3, p[1] - q[1]), 0.5, 3.2);
      const back = Math.min(depth * 0.5, 2);
      mass(c[0] + fx * back, c[2] + fz * back, fx, fz, (u1 - u0) * tanX * p[2], H, kind, depth);
    }
    for (const [id, a, b, half, H, kind, depth = 3] of S.near || []) {
      const B = (L.buildings || []).find((q) => q.id === id);
      if (!B) continue;
      const [fx, fz] = frameOf(cam, B.x, B.z);
      mass(B.x - fz * a + fx * b, B.z + fx * a + fz * b, fx, fz, half, H, kind, depth);
    }
    for (const [lv, , l] of ledges) {
      if (lv !== v) continue;
      const u0 = l[0][0],
        u1 = l[l.length - 1][0];
      for (const [u, where, half, H, kind] of S.lining || []) {
        const uu = clamp(u, u0, u1),
          [top, foot] = ledgeAt(l, uu);
        const c = L.unproject(v, u, where > 0 ? top - 0.008 : foot + 0.012, 120);
        if (!c) continue;
        const [fx, fz] = frameOf(cam, c[0], c[2]);
        let x = c[0] + fx * where * 1.5,
          z = c[2] + fz * where * 1.5;
        for (let s = 0; s <= 4; s += 0.5) {
          let hit = false;
          for (const sg of [1, -1]) {
            const px = x + fx * s * sg,
              pz = z + fz * s * sg;
            if (
              at(px, pz, 0) < 0.35 &&
              at(px - fx * where * 2, pz - fz * where * 2, 0) > 0.6 &&
              at(px - fx * where * 3, pz - fz * where * 3, 0) > 0.5
            ) {
              x = px + fx * where * 0.8;
              z = pz + fz * where * 0.8;
              hit = true;
              break;
            }
          }
          if (hit) break;
        }
        mass(x, z, fx, fz, half, H, kind, 1.5);
      }
    }
  }
  const single = (x, z, h, form, tone, o = {}) => {
    const F = FORMS[form],
      rad = o.r || F.r * (h / F.h) * (o.wide || 1) * r.range(0.9, 1.15);
    for (let t = 0; t < (o.tries || 12); t++) {
      const a = t * 2.4,
        d = t * (o.reach || 0.3),
        px = x + Math.cos(a) * d,
        pz = z + Math.sin(a) * d;
      const zn = zoneAt(px, pz, o.view);
      if (zn && h > zn[1]) continue;
      const p = plant(px, pz, form, 0.8, {
        h,
        r: rad,
        tone,
        k: o.k || 1.0,
        hand: 1,
        cv: 1,
        minH: o.minH,
        seam: o.seam,
        yard: o.yard,
        stay: o.stay,
      });
      if (p) return p;
    }
    return null;
  };
  for (const [v, cam, S] of views) {
    if (typeof L.unproject !== 'function') break;
    for (const [u, vf, h, form, tone = 1, q] of S.singles || []) {
      reseed(u * 100, vf * 100, 2);
      const c = L.unproject(v, u, vf, 220);
      if (c)
        single(c[0], c[2], h, form, tone, {
          view: v,
          k: 0.7,
          wide: form === 'column' ? 0.75 : 1.1,
          ...(h < 0.7 && { minH: 0.2, tries: 8, reach: 0.25 }),
          ...(form === 'bank' && { k: 0.4, seam: 1, wide: 1, reach: 0.4 }),
          ...q,
        });
    }
    for (const [id, dx, dz, h, form, tone = 1] of S.around || []) {
      const B = (L.buildings || []).find((q) => q.id === id);
      if (!B) continue;
      reseed(B.x + dx, B.z + dz, 3);
      single(B.x + dx, B.z + dz, h, form, tone, { view: v, k: 1.3, reach: 0.4, seam: 1 });
    }
    for (const [u0, u1, v0, v1, cnt, h0, h1, kind] of S.drifts || []) {
      reseed(u0 * 100 + u1, v0 * 100, 4);
      const K = MASSES[kind] || MASSES.low;
      for (let i = 0, got = 0; i < cnt * 4 && got < cnt; i++) {
        const c = L.unproject(v, mix(u0, u1, r()), mix(v0, v1, r()), 200);
        if (!c) continue;
        const form = r.pick(K.forms),
          h = Math.min(mix(h0, h1, r()), K.yard ? capAt(c[0], c[2]) * 0.9 : 9);
        if (h < 0.25) continue;
        if (
          single(c[0], c[2], h, form, r.range(0.9, 1.08), {
            view: v,
            k: K.yard ? 0.75 : 1.2,
            tries: 5,
            minH: 0.25,
            wide: form === 'young' ? 1.3 : 1,
            yard: K.yard,
          })
        )
          got++;
      }
    }
  }
  const GC = 8,
    gn = Math.ceil(G.size / GC),
    cells = [];
  const sub = 4,
    sa = (GC / sub) ** 2;
  const sparse = (opt.sparse ?? 0.0065) * GC * GC;
  for (let j = 0; j < gn; j++)
    for (let i = 0; i < gn; i++) {
      const x0 = G.minX + i * GC,
        z0 = G.minZ + j * GC;
      if (Hh[idx(x0 + 4, z0 + 4)] < -1) continue;
      if (
        zone &&
        !zone(x0 + 4, z0 + 4) &&
        !zone(x0, z0) &&
        !zone(x0 + 8, z0 + 8) &&
        !zone(x0, z0 + 8) &&
        !zone(x0 + 8, z0)
      )
        continue;
      let want = 0,
        best = 0,
        land = 0,
        wood = 0;
      for (let b = 0; b < sub; b++)
        for (let a = 0; a < sub; a++) {
          const x = x0 + ((a + 0.5) * GC) / sub,
            z = z0 + ((b + 0.5) * GC) / sub,
            k = fi(x, z),
            s = C[k + 3] / 255;
          if (Hh[idx(x, z)] < 0.6) continue;
          if (C[k + 6] < 110 && C[k + 7] < 20) land++;
          wood += C[k + 4] / 255;
          if (s < 0.06) continue;
          want += s * mix(0.55, 1.15, ss(0.08, 0.6, s)) * sa * (1 - (0.5 * C[k + 4]) / 255);
          if (s > best) best = s;
        }
      if (!land) continue;
      cells.push({
        i,
        j,
        x0,
        z0,
        want: want * density * (inCore(x0, z0) ? 1.0 : 0.8),
        best,
        land: (land / 16) * (1 - (0.7 * wood) / 16),
        q: ihash(i, j, seed + 5),
      });
    }
  cells.sort((a, b) => a.q - b.q);
  const maxN = opt.max || 9000;
  const merit = (x, z) => {
    const rk = rockN(x, z);
    return (
      at(x, z, 3) * 1.4 +
      (1 - Math.min(1, Math.abs(rk - 0.35) * 2.5)) * 0.6 +
      hollow(x, z) * 0.5 +
      (refined ? 0 : crack(x, z) * 0.5 * rk) -
      at(x, z, 0) * 0.5
    );
  };
  const blds = (L.buildings || []).filter((b) => Number.isFinite(b.x));
  const lawn = (x, z) => {
    let n = 0;
    for (const b of blds) if (Math.abs(b.x - x) < 25 && Math.abs(b.z - z) < 25) n++;
    return n;
  };
  for (const c of cells) {
    if (out.length >= maxN) break;
    reseed(c.i, c.j, 7);
    const host = fbm(c.x0 / 22, c.z0 / 22, seed + 11, 2);
    let budget = c.want * mix(0.4, 1.3, ss(0.35, 0.65, host)) * (refined ? 1 : 0.9);
    let guard = 0;
    while (budget > 0.8 && guard++ < 3) {
      let bx = 0,
        bz = 0,
        bs = -1e9;
      for (let t = 0; t < 10; t++) {
        const tx = c.x0 + r() * GC,
          tz = c.z0 + r() * GC;
        if (at(tx, tz, 3) < 0.06) continue;
        const sc = merit(tx, tz) + r() * 0.3;
        if (sc > bs) {
          bs = sc;
          bx = tx;
          bz = tz;
        }
      }
      if (bs < -1e8) break;
      const zn = zones.length ? zoneAt(bx, bz) : null;
      if (zn && r() > zn[0]) break;
      const cv = ss(0.1, 0.7, Math.max(c.best * 0.8, ring(bx, bz, 3, 2.5)));
      const tone = r.range(0.85, 1.12),
        o = { cv, tone, k: 0.85, maxH: zn?.[1] };
      const age = r.range(0.6, 1);
      let lead = plant(
        bx,
        bz,
        zn ? lowForm(r() < 0.5 ? 'jun' : 'bram') : choose(bx, bz, budget < 2 ? age * 0.5 : age),
        age,
        o,
      );
      if (!lead) {
        budget -= 3;
        continue;
      }
      const fam = FORMS[lead.form].fam;
      budget -= Math.max(3, Math.PI * lead.r * lead.r * 1.3);
      const gsize = zn ? 2 : 1 + Math.floor(r() * r() * 5 + Math.min(2, budget / 6));
      const e = 3,
        gx = hAt(bx + e, bz) - hAt(bx - e, bz),
        gz = hAt(bx, bz + e) - hAt(bx, bz - e);
      const rx = at(bx + e, bz, 0) - at(bx - e, bz, 0),
        rz = at(bx, bz + e, 0) - at(bx, bz - e, 0);
      let ang =
        Math.hypot(rx, rz) > 0.3 ? Math.atan2(rx, -rz) : Math.hypot(gx, gz) > 0.3 ? Math.atan2(gx, -gz) : r() * 3.14;
      const members = [lead];
      for (let i = 1; i < Math.min(6, gsize) && budget > -1.5; i++)
        for (let t = 0; t < 5; t++) {
          const from = members[(r() * members.length) | 0];
          const a = ang + (r() < 0.5 ? 0 : Math.PI) + r.g() * 0.8,
            d = from.r + r.range(0.8, 2.6);
          const px = from.x + Math.cos(a) * d,
            pz = from.z + Math.sin(a) * d;
          if (at(px, pz, 3) < 0.04 && r() < (refined ? 0.6 : 0.6)) continue;
          if (!zn && zones.length && zoneAt(px, pz)) continue;
          const ag = Math.pow(r(), 1.3) * 0.95;
          const p = plant(px, pz, zn ? lowForm(fam) : choose(px, pz, ag, fam), ag, o);
          if (p) {
            members.push(p);
            budget -= Math.max(2.5, Math.PI * p.r * p.r * 1.3);
            ang += r.g() * 0.3;
            break;
          }
        }
    }
    reseed(c.i, c.j, 9);
    const nb = lawn(c.x0 + 4, c.z0 + 4);
    const expect =
      sparse *
      density *
      c.land *
      mix(0.5, 1.5, ss(0.3, 0.7, fbm(c.x0 / 40, c.z0 / 40, seed + 23, 2))) *
      (nb > 3 ? 0.3 : nb > 1 ? 0.6 : 1) *
      (c.want > 6 ? 0.3 : 1);
    let n = Math.floor(expect + r());
    for (let q = 0; q < n; q++) {
      let bx = 0,
        bz = 0,
        bs = -1e9;
      for (let t = 0; t < 8; t++) {
        const tx = c.x0 + r() * GC,
          tz = c.z0 + r() * GC,
          rk = rockN(tx, tz);
        if (hAt(tx, tz) < 1.2 || at(tx, tz, 6) > 0.3) continue;
        const sc = 1 - Math.min(1, Math.abs(rk - 0.45) * 2.2) + hollow(tx, tz) * 0.6 - at(tx, tz, 0) * 0.4 + r() * 0.4;
        if (sc > bs) {
          bs = sc;
          bx = tx;
          bz = tz;
        }
      }
      if (bs < -1e8) continue;
      const zn = zones.length ? zoneAt(bx, bz) : null;
      if (zn && r() > zn[0] * 2) continue;
      const o = {
        cv: 0.7,
        tone: r.range(0.85, 1.1),
        k: 1.1,
        maxH: zn?.[1],
        seam: rockN(bx, bz) < 0.8 && hollow(bx, bz) > -0.3,
      };
      const age = r.range(0.5, 1);
      const lead = plant(bx, bz, zn ? lowForm(r() < 0.6 ? 'jun' : 'bram') : choose(bx, bz, age), age, o);
      if (!lead) continue;
      const fam = FORMS[lead.form].fam,
        more = r() < 0.4 ? 1 + Math.floor(r() * r() * 3) : 0;
      for (let m = 0; m < more; m++) {
        const a = r() * 6.28,
          d = lead.r + r.range(1.0, 2.5),
          px = bx + Math.cos(a) * d,
          pz = bz + Math.sin(a) * d,
          ag = r.range(0.2, 0.8);
        if (!zn && zones.length && zoneAt(px, pz)) continue;
        plant(px, pz, zn ? lowForm(fam) : choose(px, pz, ag, fam), ag, o);
      }
    }
  }
  return out;
}
