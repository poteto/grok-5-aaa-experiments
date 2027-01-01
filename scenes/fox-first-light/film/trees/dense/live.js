import { vertexBuffer } from '../../../engine/gpu.js';
import { prepare as ready, choose, memo } from '../../lod/pick.js';
import { fill } from '../../lod/vis.js';
import { pack3 } from '../../lod/core.js';
import { COARSE, coarseCut } from '../../lod/sphook.js';
import * as BOLE from './bole.js';
import { on, wants, buildDense, preload } from './hook.js';

export const enabled = () => on();

export async function prepare(L, { lib, trees, N0, sunEl, libN }) {
  const reach = BOLE.reach ?? 0.012,
    V = L.views(4),
    best = new Map();
  for (let i = 0; i < N0; i++) {
    const t = trees[i],
      A = lib[t.a];
    if (t.a >= libN || A.stand || A.valley) continue;
    for (const v of V) {
      const a = t.x - v.eye[0],
        b = t.y + 1.5 - v.eye[1],
        c = t.z - v.eye[2],
        d = Math.hypot(a, b, c),
        m = (d * v.ty) / 540 / t.s;
      if (m > reach) continue;
      const f = a * v.fwd[0] + b * v.fwd[1] + c * v.fwd[2];
      if (f < 0.5) continue;
      if (Math.abs(a * v.right[0] + b * v.right[1] + c * v.right[2]) > f * v.tx + 2) continue;
      const top = (v.eye[1] + f * (v.fwd[1] + v.up[1] * v.ty) - t.y) / t.s + 0.5;
      let e = best.get(t.a);
      if (!e)
        best.set(
          t.a,
          (e = {
            idx: t.a,
            key: t.a,
            name: A.name,
            cls: A.cls,
            kind: A.kind,
            crown: !!A.crown,
            sunEl,
            mpp: m,
            top,
            count: 0,
            ids: new Set(),
          }),
        );
      e.mpp = Math.min(e.mpp, m);
      e.top = Math.max(e.top, top);
      e.ids.add(i);
    }
  }
  const all = [...best.values()]
    .map((e) => {
      const { ids, ...j } = e;
      j.count = ids.size;
      return j;
    })
    .sort((a, b) => a.mpp - b.mpp);
  all.forEach((j, k) => {
    j.rank = k;
    j.of = all.length;
  });
  L.stats.boleOffered = all.map((j) => `${j.name}:${(j.mpp * 1000).toFixed(1)}mm:${j.top.toFixed(1)}m:${j.count}`);
  const jobs = all.filter(wants);
  jobs.forEach((j, k) => {
    j.rank = k;
    j.of = jobs.length;
  });
  const out = [];
  if (!jobs.length) return out;
  const nw =
    typeof Worker === 'undefined'
      ? 0
      : Math.min(jobs.length, Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)));
  let next = 0;
  const fail = (e) => {
    console.error('[rlod] ' + e);
    (globalThis.__filmErrors ||= []).push(String(e));
  };
  if (!nw) {
    await preload();
    for (const j of jobs) {
      try {
        const d = buildDense(j);
        if (d) out.push(d);
      } catch (e) {
        fail(e.stack || e);
      }
    }
    return out;
  }
  await Promise.all(
    Array.from({ length: nw }, async () => {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      while (next < jobs.length) {
        const j = jobs[next++];
        const r = await new Promise((res) => {
          w.onmessage = (e) => res(e.data);
          w.onerror = (e) => res({ err: e.message || 'worker failed' });
          w.postMessage(j);
        });
        if (r.err) fail(r.err);
        else if (r.r) out.push(r.r);
      }
      w.terminate();
    }),
  );
  return out.sort((a, b) => a.key - b.key);
}

function arena(dev, cap, most) {
  cap = Math.min(cap, most);
  const A = { cap, most, top: 0, cpu: new Uint32Array(cap), buf: null, users: [], dirty: [], frame: 0 };
  const mk = () =>
    dev.createBuffer({ size: A.cap * 4, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, label: 'lodTreeCut' });
  A.buf = mk();
  const size = (need) => Math.ceil((need * 1.3) / 3) * 3 + 768;
  A.room = (u, need) => {
    u.used = A.frame;
    if (u.cap >= need && (u.cap < need * 4 || u.cap < 60000)) return true;
    const c = size(need);
    if (A.top + c > A.cap) {
      let live = 0;
      for (const q of A.users) if (q !== u) live += q.cap;
      if (live + c > most * 0.8) {
        live = 0;
        for (const q of A.users)
          if (q !== u) {
            if (q.used < A.frame) {
              q.cap = q.n = 0;
              q.ok = false;
            } else live += q.cap;
          }
        A.users = A.users.filter((q) => q.cap);
      }
      if (live + c > most) return false;
      const nc = Math.min(most, Math.max(A.cap, Math.ceil(((live + c) * 1.5) / 3) * 3)),
        cpu = new Uint32Array(nc);
      let at = 0;
      for (const q of A.users)
        if (q !== u && q.cap) {
          cpu.set(A.cpu.subarray(q.at, q.at + q.n), at);
          q.at = at;
          at += q.cap;
        }
      A.cpu = cpu;
      A.top = at;
      A.dirty.length = 0;
      A.all = true;
      if (nc !== A.cap) {
        A.cap = nc;
        A.buf.destroy();
        A.buf = mk();
      }
      if (u.cap) {
        A.users = A.users.filter((q) => q !== u);
        u.cap = u.n = 0;
        u.ok = false;
      }
    }
    if (!u.cap) A.users.push(u);
    u.at = A.top;
    u.cap = c;
    A.top += c;
    return true;
  };
  A.flush = () => {
    if (A.all) {
      if (A.top) dev.queue.writeBuffer(A.buf, 0, A.cpu, 0, A.top);
      A.all = false;
    } else if (A.dirty.length > 24) {
      let a = Infinity,
        b = 0;
      for (const u of A.dirty) {
        a = Math.min(a, u.at);
        b = Math.max(b, u.at + u.n);
      }
      if (b > a) dev.queue.writeBuffer(A.buf, a * 4, A.cpu, a, b - a);
    } else for (const u of A.dirty) if (u.n) dev.queue.writeBuffer(A.buf, u.at * 4, A.cpu, u.at, u.n);
    A.dirty.length = 0;
  };
  return A;
}

export function treeLive(L, r, built, { lib, ID, IW, trees, N0, TX, TY, TZ, TR }) {
  if (!built.length) return null;
  const dev = r.device;
  let nw = 0;
  for (const d of built) nw += d.v.length;
  const V = new Uint32Array(nw),
    H = new Map();
  let at = 0,
    source = 0,
    base = 0,
    ms = 0,
    bytes = nw * 4;
  for (const d of built) {
    V.set(new Uint32Array(d.v.buffer, d.v.byteOffset, d.v.length), at);
    const h = { ...d.h, u32: new Uint32Array(d.h.data.buffer, d.h.data.byteOffset, d.h.data.length), off: at / 8 };
    const S = ready(h),
      I = new Uint32Array(h.indices.length);
    for (let i = 0; i < I.length; i++) I[i] = h.indices[i] + h.off;
    h.I = I;
    h.P = pack3(d.v, 8);
    h.items = [];
    const bx = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < h.P.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const q = h.P[i + k];
        if (q < bx[k]) bx[k] = q;
        if (q > bx[k + 3]) bx[k + 3] = q;
      }
    h.bx = bx;
    h.bound = S.bound;
    h.base = d.base || 0;
    h.D = L.density ? L.density(h, h.base) : null;
    H.set(d.key, h);
    at += d.v.length;
    source += h.sourceTriangles;
    base += d.base;
    ms = Math.max(ms, d.ms);
    bytes += h.indices.byteLength + h.data.byteLength;
    d.v = null;
  }
  const vb = vertexBuffer(dev, V, 'lodTreeV');
  const limit0 = BOLE.limit ?? 0.03;
  const PAD = 0.4;
  const local = (v, i, thr, o) => {
    const q = i * IW,
      s = ID[q + 3],
      c = ID[q + 4],
      sn = ID[q + 5],
      g = ID[q + 10] || 1,
      x = ID[q],
      y = ID[q + 1],
      z = ID[q + 2];
    const tx = ID[q + 6],
      tz = ID[q + 7],
      dy = v.eye[1] - y,
      hh = Math.max(dy, 0),
      dx = v.eye[0] - x - tx * hh,
      dz = v.eye[2] - z - tz * hh;
    o.eye[0] = (c * dx + sn * dz) / (s * g);
    o.eye[1] = dy / s;
    o.eye[2] = (-sn * dx + c * dz) / (s * g);
    const pl = v.planes;
    if (pl) {
      while (o.pl.length < pl.length) o.pl.push([0, 0, 0, 0]);
      o.pl.length = pl.length;
      for (let k = 0; k < pl.length; k++) {
        const p = pl[k],
          w = o.pl[k],
          a = (c * p[0] + sn * p[2]) * s * g,
          b = (p[1] + p[0] * tx + p[2] * tz) * s,
          cc = (-sn * p[0] + c * p[2]) * s * g,
          l = Math.sqrt(a * a + b * b + cc * cc) || 1;
        w[0] = a / l;
        w[1] = b / l;
        w[2] = cc / l;
        w[3] = (p[0] * x + p[1] * y + p[2] * z + p[3]) / l;
      }
    }
    o.planes = pl ? o.pl : null;
    o.ppu = v.ppu;
    o.threshold = thr;
    return o;
  };
  const mkLocal = () => ({ eye: [0, 0, 0], pl: [], planes: null, ppu: 1, ortho: false, threshold: 1, pad: PAD });
  const distOf = (v, i) => {
    const o = i * IW;
    const y = Math.min(Math.max(v.eye[1], ID[o + 1]), ID[o + 1] + ID[o + 16]);
    const a = v.eye[0] - ID[o],
      b = v.eye[1] - y,
      c = v.eye[2] - ID[o + 2];
    return Math.max(0.5, Math.sqrt(a * a + b * b + c * c));
  };
  const lim = () => limit0 * (L.params.far ?? 1);
  const takes = (v, i, d) => d / v.ppu / ID[i * IW + 3] < lim();
  const shows = (h, o) => {
    const b = h.bx,
      x = (b[0] + b[3]) / 2,
      y = (b[1] + b[4]) / 2,
      z = (b[2] + b[5]) / 2,
      hx = (b[3] - b[0]) / 2 + PAD,
      hy = (b[4] - b[1]) / 2 + PAD,
      hz = (b[5] - b[2]) / 2 + PAD;
    if (o.planes)
      for (const p of o.planes)
        if (p[0] * x + p[1] * y + p[2] * z + p[3] < -(Math.abs(p[0]) * hx + Math.abs(p[1]) * hy + Math.abs(p[2]) * hz))
          return false;
    return true;
  };
  const thrOf = (v, h, i, d) => {
    const t = v.threshold * L.soft(v, d);
    return h.D ? t * L.below(h.D, v, d, t, ID[i * IW + 3]) : t;
  };
  const cand = [],
    of = new Array(N0).fill(null);
  for (let i = 0; i < N0; i++) {
    const h = H.get(trees[i].a);
    if (h) {
      cand.push(i);
      of[i] = h;
      h.items.push({
        id: i,
        bound: [TX[i], TY[i], TZ[i], TR[i]],
        view: (v) => {
          const d = distOf(v, i);
          return takes(v, i, d) ? local(v, i, thrOf(v, h, i, d), mkLocal()) : null;
        },
      });
    }
  }
  const tmp = mkLocal();
  L.part('bole', {
    cost: (v) => {
      let n = 0;
      for (const i of cand) {
        let vis = true;
        for (const p of v.planes)
          if (p[0] * TX[i] + p[1] * TY[i] + p[2] * TZ[i] + p[3] < -TR[i]) {
            vis = false;
            break;
          }
        if (!vis) continue;
        const d = distOf(v, i);
        if (takes(v, i, d)) n += choose(of[i], local(v, i, thrOf(v, of[i], i, d), tmp), tmp.threshold).triangles;
      }
      return n;
    },
  });
  L.report('bole', {
    source,
    base,
    buildMs: ms,
    mb: +(bytes / 1e6).toFixed(1),
    items: built.map((d) => `${lib[d.key].name}:${d.h.sourceTriangles}`),
  });
  for (const h of H.values()) {
    h.vis = L.vis.add({ part: 'bole', h, P: h.P, off: h.off, items: h.items, res: 512, tol: 0.005, least: 800 });
    h.P = null;
  }
  const most = Math.floor(Math.min(128 * 1048576, (dev.limits?.maxBufferSize || 268435456) / 2) / 12) * 3,
    room = most / 3 / 1.35;
  const A = arena(dev, 900000 * 3, most);
  const U = new Array(N0).fill(null);
  let view = null,
    draws = [],
    nd = 0,
    tris = 0,
    culled = 0,
    cl = 0,
    t0 = 0,
    dbg = false,
    sets = null,
    wrote = 0,
    held = 0,
    over = 0,
    was = 0;
  const emit = (u, i0, n, s0, i = -1) => {
    const d = (draws[nd] ||= { u: null, i0: 0, n: 0, s0: 0, i: -1 });
    d.i = i;
    d.u = u;
    d.i0 = i0;
    d.n = n;
    d.s0 = s0;
    nd++;
  };
  return {
    begin(f) {
      view = L.on('bole') ? L.view(f, 'bole') : null;
      nd = 0;
      tris = culled = cl = wrote = held = over = was = 0;
      A.frame++;
      dbg = L.mode() === 1;
      sets = view && !dbg ? view.path : null;
      t0 = 0;
      return !!view;
    },
    take(i, push) {
      const h = view && of[i];
      if (!h) return false;
      const d = distOf(view, i);
      if (!takes(view, i, d)) return false;
      const ta = performance.now();
      const o = local(view, i, thrOf(view, h, i, d), tmp);
      if (!shows(h, o)) {
        t0 += performance.now() - ta;
        return true;
      }
      const u = (U[i] ||= { m: memo(h), at: 0, cap: 0, n: 0, set: null, dbg: false, runs: null, ok: false });
      const m = u.m.get(o, o.threshold, null, 0);
      if (!m.tris) {
        t0 += performance.now() - ta;
        return true;
      }
      if (held + m.tris > room * 0.8) {
        let t = Math.max(o.threshold, 0.25);
        for (let k = 0; k < 8 && held + m.tris > room * 0.8; k++) {
          t *= 2;
          m.get(o, t, null, 0);
        }
        over++;
        if (held + m.tris > room) {
          t0 += performance.now() - ta;
          return false;
        }
      }
      u.t = m.k < Infinity ? o.ppu / m.k : 0;
      const S = sets != null ? L.vis.get(h.vis, sets, i) : null;
      u.used = A.frame;
      if (m.changed || !u.ok || S !== u.set || dbg !== u.dbg) {
        if (!A.room(u, m.tris * 3)) {
          over++;
          t0 += performance.now() - ta;
          return false;
        }
        u.set = S;
        u.dbg = dbg;
        u.ok = true;
        u.runs = null;
        if (dbg) {
          const list = Uint32Array.from(m.buf.subarray(0, m.n)).sort((a, b) => h.level[a] - h.level[b] || a - b);
          let w = 0,
            q = null;
          u.runs = [];
          for (const c of list) {
            const f = h.u32[c * 16 + 14],
              k = h.u32[c * 16 + 15],
              l = Math.min(7, h.level[c]);
            if (!q || q.l !== l) u.runs.push((q = { l, i0: w, n: 0 }));
            A.cpu.set(h.I.subarray(f, f + k), u.at + w);
            w += k;
            q.n += k;
          }
          u.n = w;
        } else u.n = fill(A.cpu, u.at, h, h.I, m.buf, m.n, S) - u.at;
        A.dirty.push(u);
        wrote++;
      }
      held += m.tris;
      was += h.base;
      tris += u.n / 3;
      culled += m.tris - u.n / 3;
      cl += m.n;
      if (u.runs) for (const q of u.runs) emit(u, q.i0, q.n, push(i, q.l));
      else if (u.n) emit(u, 0, u.n, push(i, 0), i);
      t0 += performance.now() - ta;
      return true;
    },
    end() {
      const ta = performance.now();
      A.flush();
      L.report('bole', {
        drawn: tris,
        was,
        cutMB: Math.round((A.cap * 4) / 1048576),
        culled,
        clusters: cl,
        draws: nd,
        rewrote: wrote,
        over,
        thr: view ? +view.threshold.toFixed(2) : 0,
        ms: +(t0 + performance.now() - ta).toFixed(2),
      });
      return tris;
    },
    clear() {
      nd = 0;
    },
    draw(p, pipe, bg) {
      if (!nd) return;
      p.setPipeline(pipe);
      p.setBindGroup(2, bg);
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(A.buf, 'uint32');
      if (COARSE.k > 1 && view && view.threshold > 0 && !dbg) {
        let cur = A.buf;
        for (let k = 0; k < nd; k++) {
          const d = draws[k];
          COARSE.was += d.n / 3;
          if (d.i >= 0) {
            const h = of[d.i],
              o = local(view, d.i, (d.u.t || thrOf(view, h, d.i, distOf(view, d.i))) * COARSE.k, tmp);
            const Q = (d.u.q ||= coarseCut(dev, h, h.I));
            Q.get(o, o.threshold, d.u.set);
            if (Q.n && Q.n < d.n) {
              COARSE.tris += Q.n / 3;
              p.setIndexBuffer((cur = Q.buf), 'uint32');
              p.drawIndexed(Q.n, 1, 0, 0, d.s0);
              continue;
            }
          }
          COARSE.tris += d.n / 3;
          if (cur !== A.buf) p.setIndexBuffer((cur = A.buf), 'uint32');
          p.drawIndexed(d.n, 1, d.u.at + d.i0, 0, d.s0);
        }
        return;
      }
      for (let k = 0; k < nd; k++) {
        const d = draws[k];
        p.drawIndexed(d.n, 1, d.u.at + d.i0, 0, d.s0);
      }
    },
  };
}
