import { Geo, VF, MAT, T, RY, mul, xf, xfd, norm, sub, cross, dot, clamp, lerp, hashStr, ident, toCol } from './geo.js';
import { each as xEach, isCut as xCut } from './hooks.js';
import { readOpenings, clearOpenings, clearable, mismatch } from './openings.js';
import { Atlas, paintPanel, skyVolume, VSTRIDE, packVerts, PSTRIDE, packPanel } from './bake.js';

export const OSTRIDE = 64;

const cut = (m) => m === MAT.net || (m >= 32 && xCut(m));

function sortIndices(g, ib, q, e, vAt, drop, later) {
  const I = g.i,
    V = g.v,
    n = g.ni;
  for (let k = 0; k < n; k += 3) {
    const a = I[k];
    let at;
    if (drop && drop[k / 3]) {
      later.push(k);
      continue;
    }
    if (cut(V[a * VF + 11])) at = e -= 3;
    else {
      at = q;
      q += 3;
    }
    ib[at] = a + vAt;
    ib[at + 1] = I[k + 1] + vAt;
    ib[at + 2] = I[k + 2] + vAt;
  }
  return [q, e];
}

export class World {
  constructor(layout, o = {}) {
    this.layout = layout;
    this.objs = [];
    this.o = o;
    this.sun = norm(layout.sun?.dir || [0.4, 0.7, 0.5]);
    this.wind = layout.wind || { dir: [1, 0], speed: 5 };
  }
  add(name, build, spec, place, o = {}) {
    const L = this.layout;
    const y = place.y ?? L.height(place.x, place.z),
      rot = place.rotY || 0;
    const m = mul(T(place.x, y, place.z), RY(rot));
    const c = Math.cos(rot),
      s = Math.sin(rot);
    const fromW = (p) => {
      const dx = p[0] - place.x,
        dz = p[2] - place.z;
      return [dx * c - dz * s, p[1] - y, dx * s + dz * c];
    };
    const fromD = (d) => [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
    const toW = (p) => xf(m, p);
    const wd = fromD([this.wind.dir[0], 0, this.wind.dir[1]]);
    const views = {};
    for (const [k, v] of Object.entries(L.views || {}))
      if (v && v.position)
        views[k] = {
          pos: fromW(v.position),
          target: fromW(v.target),
          fovY: v.fovY,
          ...(v.sun && v.sun.dir ? { sun: fromD(v.sun.dir) } : {}),
        };
    const ctx = {
      seed: o.seed ?? hashStr(spec.id ?? name) % 100000,
      ground: (x, z) => L.height(m[0] * x + m[4] * 0 + m[8] * z + m[12], m[2] * x + m[6] * 0 + m[10] * z + m[14]) - y,
      cover: (x, z) => {
        const p = toW([x, 0, z]);
        return L.cover ? L.cover(p[0], p[2]) : {};
      },
      sun: fromD(this.sun),
      wind: { dir: [wd[0], wd[2]], speed: this.wind.speed },
      views,
      toWorld: toW,
      fromWorld: fromW,
      layout: L,
      y,
      ...(o.ctx || {}),
    };
    const lods = o.lods || [0, 1, 2];
    const geos = [];
    let info = {};
    const t0 = performance.now();
    for (const l of lods) {
      const g = new Geo(l === 0 ? 16384 : 2048);
      g.lod = l;
      g.obj = { name, spec, ctx, o, level: geos.length };
      const r = build(g, spec, ctx);
      if (o.house) g.house = { P: spec.plan, spec, ctx };
      xEach('object', g, spec, ctx, r || info, name);
      g.house = null;
      if (g.stack.length) {
        console.warn(name + ': unbalanced push/pop');
      }
      if (r && !geos.length) info = r;
      geos.push(g);
    }
    const ob = { name, spec, m, c, s, y, rot, ctx, geos, lods, info: { ...info, ...o }, ms: performance.now() - t0 };
    this.objs.push(ob);
    return ob;
  }
  bake(o = {}) {
    const t0 = performance.now();
    const objs = this.objs.filter((b) => b.geos.some((g) => g.nv || g.cloths.length));
    this.objs = objs;
    let area = 0;
    for (const b of objs)
      for (const P of b.geos[0].panels) if (P.wall || P.roof) area += (P.w + 0.4) * (P.h + 0.4) * (b.info.hero ? 6 : 1);
    const size = o.atlas || 2048,
      ppm = clamp(Math.sqrt((size * size * 0.6) / Math.max(area, 1)), 4, 32);
    const A = new Atlas(size);
    let nv = 0,
      ni = 0,
      np = 1;
    for (const b of objs)
      for (const g of b.geos) {
        nv += g.nv;
        ni += g.ni;
        np += g.panels.length;
      }
    const nv0 = nv,
      ni0 = ni;
    for (const b of objs)
      if (b.info.openings) {
        b.openings = readOpenings(b.geos[0]);
        if (b.spec.exact) {
          const bad = mismatch(b.openings.windows);
          if (bad.length && this.o.warn)
            this.o.warn(`${b.name}: openings differ from the agreed ones: ${bad.join('; ')}`);
        }
        const all = clearable(b.openings);
        b.cleared = b.geos.map((g) => clearOpenings(g, all));
        for (const c of b.cleared) {
          nv += c.extra.nv;
          ni += c.rest.length;
        }
      }
    let xv = nv0,
      xi = ni0;
    const vb = new ArrayBuffer(Math.max(nv, 1) * VSTRIDE),
      ib = new Uint32Array(Math.max(ni, 3)),
      pb = new Float32Array(np * PSTRIDE);
    const obuf = new Float32Array(Math.max(objs.length, 1) * OSTRIDE);
    let vAt = 0,
      iAt = 0,
      pAt = 0;
    const vols = [],
      xPanels = [];
    let tPaint = 0,
      tVol = 0;
    const order = objs.map((b, i) => i).sort((a, b) => (objs[b].info.hero ? 1 : 0) - (objs[a].info.hero ? 1 : 0));
    const painted = new Map();
    for (const i of order) {
      const b = objs[i],
        map = new Map();
      painted.set(b, map);
      const t1 = performance.now();
      const all = b.geos.flatMap((g) => g.panels).sort((p, q) => q.h - p.h);
      for (const P of all) {
        if (!P.wall && !P.roof) continue;
        const key = P.kind + ':' + P.w.toFixed(2) + ':' + P.h.toFixed(2) + ':' + P.o.map((v) => v.toFixed(1)).join(',');
        let Q = map.get(key);
        if (!Q) {
          Q = { ...P, N: xfd(b.m, P.N) };
          paintPanel(A, Q, b.info.hero ? Math.min(ppm * 2.5, 64) : ppm, this.sun);
          map.set(key, Q);
        }
        P.rect = Q.rect;
        P.facing = Q.facing;
        P.key = key;
      }
      tPaint += performance.now() - t1;
    }
    objs.forEach((b, i) => {
      b.index = i;
      b.ranges = [];
      for (const g of b.geos) {
        packVerts(g, b.m, vb, vAt, pAt, i);
        let q = iAt,
          e = iAt + g.ni;
        const C = b.cleared && b.cleared[b.ranges.length],
          later = [];
        [q, e] = sortIndices(g, ib, q, e, vAt, C ? C.drop : null, later);
        let open = null;
        if (C) {
          const keep = q - iAt,
            cutAt = e - iAt;
          for (const k of later) {
            const a = g.i[k];
            let at;
            if (cut(g.v[a * VF + 11])) at = e -= 3;
            else {
              at = q;
              q += 3;
            }
            ib[at] = a + vAt;
            ib[at + 1] = g.i[k + 1] + vAt;
            ib[at + 2] = g.i[k + 2] + vAt;
          }
          packVerts(C.extra, b.m, vb, xv, pAt, i);
          const map = (j) => (j < g.nv ? j + vAt : j - g.nv + xv);
          const isC = (j) => cut(C.extra.v[(j - g.nv) * VF + 11]);
          let xq = xi,
            xe = xi + C.rest.length;
          for (let k = 0; k < C.rest.length; k += 3) {
            let at;
            if (isC(C.rest[k])) at = xe -= 3;
            else {
              at = xq;
              xq += 3;
            }
            ib[at] = map(C.rest[k]);
            ib[at + 1] = map(C.rest[k + 1]);
            ib[at + 2] = map(C.rest[k + 2]);
          }
          open = {
            first: iAt,
            count: g.ni,
            solid: q - iAt,
            keep,
            cutAt,
            more: { first: xi, count: C.rest.length, solid: xq - xi },
          };
          xv += C.extra.nv;
          xi += C.rest.length;
        }
        for (const P of g.panels) {
          const Q = { ...P, o: xf(b.m, P.o), U: xfd(b.m, P.U), V: xfd(b.m, P.V), N: xfd(b.m, P.N) };
          packPanel(Q, pb, ++pAt);
          Q.id = pAt;
          Q.obj = b;
          Q.lod = g.lod;
          Q.level = b.ranges.length;
          Q.key = i + ':' + (P.key || pAt);
          Q.lo = P.o;
          Q.lU = P.U;
          Q.lV = P.V;
          Q.lN = P.N;
          xPanels.push(Q);
        }
        b.ranges.push({ first: iAt, count: g.ni, solid: q - iAt, ...(open ? { open } : {}) });
        vAt += g.nv;
        iAt += g.ni;
      }
      b.cleared = null;
      const g0 = b.geos[0];
      const bb = g0.nv ? g0.bounds() : { lo: [-1, 0, -1], hi: [1, 1, 1] };
      b.bb = bb;
      const cl = [0, 1, 2].map((k) => (bb.lo[k] + bb.hi[k]) / 2);
      b.center = xf(b.m, cl);
      b.radius = Math.hypot(bb.hi[0] - bb.lo[0], bb.hi[1] - bb.lo[1], bb.hi[2] - bb.lo[2]) / 2;
      const O = i * OSTRIDE;
      obuf.set([b.m[12], b.m[13], b.m[14], b.c], O);
      const t1 = performance.now();
      const src = b.geos[Math.min(1, b.geos.length - 1)];
      const host = b.info.under && vols.find((v) => v.b.name === b.info.under);
      const vol = host
        ? host.vol
        : b.info.noVolume || o.noVolume
          ? null
          : skyVolume(src, (x, z) => Math.max(b.ctx.ground(x, z), -b.y));
      tVol += performance.now() - t1;
      if (host) host.guests.push(b);
      if (vol) {
        if (!host) vols.push({ b, vol, guests: [] });
        obuf.set([b.s, vol.cell, 1, 0], O + 4);
        obuf.set([...vol.lo, 0], O + 8);
        obuf.set([...vol.n, 0], O + 12);
      } else obuf.set([b.s, 1, 0, 0], O + 4);
      obuf[O + 7] = b.info.weather || 0;
      const hz = [],
        wt = [];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2,
          dx = Math.cos(a),
          dz = Math.sin(a);
        let top = 0.02,
          water = 0,
          n = 0;
        const ey = b.center[1];
        for (let d = 12; d < 400; d *= 1.35) {
          const x = b.center[0] + dx * d,
            z = b.center[2] + dz * d,
            h = this.layout.height(x, z);
          if (d < 120) {
            n++;
            if (h < 0) water++;
          }
          let e = h;
          if (h > 0 && this.layout.cover && d > 20) {
            const cv = this.layout.cover(x, z) || {};
            e += (cv.forest || 0) * 12 + (cv.shrub || 0) * 1.5;
          }
          top = Math.max(top, (e - ey) / Math.hypot(d, e - ey));
        }
        hz.push(Math.min(top, 0.6));
        wt.push(n ? water / n : 0);
      }
      obuf.set(hz, O + 36);
      obuf.set(wt, O + 44);
      let bc = b.info.bounce;
      if (!bc) {
        bc = [0, 0, 0];
        let n = 0;
        for (let k = 0; k < g0.nv; k += 7) {
          bc[0] += g0.v[k * VF + 6];
          bc[1] += g0.v[k * VF + 7];
          bc[2] += g0.v[k * VF + 8];
          n++;
        }
        bc = bc.map((v) => (v / Math.max(n, 1)) * 0.6 + 0.05);
      }
      obuf.set([...bc, 1], O + 52);
      obuf.set([1, 0, 0, 0], O + 56);
      const wg = b.info.wallGain || [1, 1, 1],
        rg = b.info.roofGain || [1, 1, 1];
      obuf.set(wg, O + 57);
      obuf.set([...rg, b.info.house ? 1 : 0], O + 60);
      b.anchors = g0.anchors.map((a) => ({ ...a, p: xf(b.m, a.p), n: xfd(b.m, a.n) }));
    });
    let vol = { dim: [4, 4, 4], data: new Uint8Array(64).fill(255) };
    if (vols.length) {
      const total = vols.reduce((a, v) => a + v.vol.data.length, 0);
      const maxD = Math.max(...vols.map((v) => Math.max(v.vol.n[0], v.vol.n[2])));
      const W = Math.max(maxD, Math.min(512, Math.ceil(Math.cbrt(total) * 1.6)));
      vols.sort((a, b) => b.vol.n[1] - a.vol.n[1]);
      let x = 0,
        z = 0,
        y = 0,
        rowD = 0,
        slab = 0;
      for (const v of vols) {
        const [X, Y, Z] = v.vol.n;
        if (x + X > W) {
          x = 0;
          z += rowD;
          rowD = 0;
        }
        if (z + Z > W) {
          x = 0;
          z = 0;
          y += slab;
          slab = 0;
          rowD = 0;
        }
        v.at = [x, y, z];
        x += X;
        rowD = Math.max(rowD, Z);
        slab = Math.max(slab, Y);
      }
      const H = y + slab,
        data = new Uint8Array(W * H * W).fill(255);
      for (const v of vols) {
        const [X, Y, Z] = v.vol.n,
          [ax, ay, az] = v.at;
        for (let k = 0; k < Z; k++)
          for (let j = 0; j < Y; j++)
            data.set(v.vol.data.subarray((k * Y + j) * X, (k * Y + j + 1) * X), ax + (ay + j) * W + (az + k) * W * H);
        for (const b of [v.b, ...v.guests]) obuf.set([ax, ay, az, 0], b.index * OSTRIDE + 16);
      }
      vol = { dim: [W, H, W], data };
    }
    const shSize = o.shadowSize ?? 4096;
    const anyFine = fitFine(objs, obuf, o.sun ? norm(o.sun) : this.sun, shSize, o.fineTexel);
    const cloths = [];
    for (const b of objs) {
      const g = b.geos.find((g) => g.cloths.length);
      if (g) for (const c of g.cloths) cloths.push({ ...c, m: mul(b.m, c.m), obj: b });
    }
    this.baked = {
      surf: { panels: xPanels, objs, np, no: Math.max(objs.length, 1) },
      sun: this.sun,
      sunNow: o.sun ? norm(o.sun) : this.sun,
      layout: this.layout,
      vb,
      ib,
      pb,
      obuf,
      atlas: A,
      vol,
      shSize: anyFine ? shSize : 0,
      fineTexel: o.fineTexel,
      cloths,
      objs,
      stats: {
        objects: objs.length,
        verts: nv,
        tris: ni0 / 3,
        panels: np,
        ppm: +ppm.toFixed(1),
        atlasFull: A.full,
        vol: vol.dim.join('x'),
        genMs: Math.round(objs.reduce((a, b) => a + b.ms, 0)),
        paintMs: Math.round(tPaint),
        volMs: Math.round(tVol),
        bakeMs: Math.round(performance.now() - t0),
        lodTris: [0, 1, 2].map((l) =>
          objs.reduce((a, b) => a + b.ranges[Math.min(l, b.ranges.length - 1)].count / 3, 0),
        ),
      },
    };
    if (!o.keep) for (const b of objs) b.geos = null;
    return this.baked;
  }
}

export function fitFine(objs, obuf, L, shSize, fineTexel) {
  const R = norm(cross(Math.abs(L[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], L)),
    U = cross(L, R);
  const cands = objs
    .filter((b) => b.ranges[0].count && !b.info.noFine && !b.info.under)
    .map((b) => {
      let lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let k = 0; k < 8; k++) {
        const p = xf(b.m, [
          k & 1 ? b.bb.hi[0] : b.bb.lo[0],
          k & 2 ? b.bb.hi[1] : b.bb.lo[1],
          k & 4 ? b.bb.hi[2] : b.bb.lo[2],
        ]);
        const q = [dot(p, R), dot(p, U), -dot(p, L)];
        for (let a = 0; a < 3; a++) {
          lo[a] = Math.min(lo[a], q[a]);
          hi[a] = Math.max(hi[a], q[a]);
        }
      }
      const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1]) + 0.4;
      return { b, lo, hi, ext, w: (b.info.hero ? 2.5 : 1) * Math.min(ext, 30) };
    });
  if (shSize && cands.length) {
    let k = 1 / (fineTexel || 0.012);
    for (let it = 0; it < 30; it++) {
      for (const c of cands) c.px = clamp(Math.round((c.w * k) / 32) * 32, 64, 2048);
      cands.sort((a, b) => b.px - a.px);
      let x = 0,
        y = 0,
        row = 0,
        ok = true;
      for (const c of cands) {
        if (x + c.px > shSize) {
          x = 0;
          y += row;
          row = 0;
        }
        if (y + c.px > shSize) {
          ok = false;
          break;
        }
        c.at = [x, y];
        x += c.px;
        row = Math.max(row, c.px);
      }
      if (ok) break;
      k *= 0.9;
    }
    for (const c of cands) {
      const O = c.b.index * OSTRIDE,
        e = c.ext,
        cx = (c.lo[0] + c.hi[0]) / 2,
        cy = (c.lo[1] + c.hi[1]) / 2,
        d0 = c.lo[2] - 0.5,
        dr = c.hi[2] - c.lo[2] + 1;
      obuf.set([R[0] / e, R[1] / e, R[2] / e, 0.5 - cx / e], O + 20);
      obuf.set([-U[0] / e, -U[1] / e, -U[2] / e, 0.5 + cy / e], O + 24);
      obuf.set([-L[0] / dr, -L[1] / dr, -L[2] / dr, -d0 / dr], O + 28);
      obuf.set([c.at[0] / shSize, c.at[1] / shSize, c.px / shSize, e / c.px], O + 32);
      obuf[O + 19] = 1;
      obuf[O + 56] = dr;
      c.b.tile = [c.at[0], c.at[1], c.px];
      c.b.guests = null;
    }
  }
  if (shSize && cands.length)
    for (const b of objs) {
      const h = b.info.under && objs.find((q) => q.name === b.info.under);
      if (!h || !h.tile) continue;
      const O = b.index * OSTRIDE,
        Q = h.index * OSTRIDE;
      obuf.set(obuf.subarray(Q + 19, Q + 36), O + 19);
      obuf[O + 56] = obuf[Q + 56];
      (h.guests || (h.guests = [])).push(b);
    }
  return !!(shSize && cands.length);
}
