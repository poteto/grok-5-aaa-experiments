import { makeView, boxVisible, allowed, inRange, pick, cutTree } from './select.js';
import { instScale, xformBox } from './mesh.js';
import { THIN_KEEP } from './thin.js';

export const PLAIN = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, -1, 0, 0];
const MAXPAGE = 6_000_000;

function upload(d, data, usage, label) {
  const b = d.createBuffer({
    label,
    size: Math.max(64, Math.ceil(data.byteLength / 4) * 4),
    usage: usage | GPUBufferUsage.COPY_DST,
    mappedAtCreation: true,
  });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
}

export class Builder {
  constructor() {
    this.pages = [];
    this.items = [];
    this.idx = [];
    this.ni = 0;
    this.limit = MAXPAGE;
  }
  alloc(nv) {
    let p = this.pages.length - 1;
    if (p < 0 || this.pages[p].ext || (this.pages[p].nv + nv > this.limit && this.pages[p].nv)) {
      this.pages.push({ nv: 0, parts: [] });
      p = this.pages.length - 1;
    }
    const base = this.pages[p].nv;
    this.pages[p].nv += nv;
    return { page: p, base };
  }
  put(page, base, M) {
    this.pages[page].parts.push({ base, b: M.b.subarray(0, M.nv * 32) });
  }
  external(vb) {
    this.pages.push({ ext: vb, nv: 0, parts: [] });
    return this.pages.length - 1;
  }
  addIdx(I, off) {
    const A = new Uint32Array(I.length);
    for (let i = 0; i < I.length; i++) A[i] = I[i] + off;
    const first = this.ni;
    this.idx.push(A);
    this.ni += A.length;
    return first;
  }
}

export function compile(device, B) {
  let bytes = 0;
  const vbs = B.pages.map((p) => {
    if (p.ext) return p.ext;
    const all = new Uint8Array(p.nv * 32);
    for (const q of p.parts) all.set(q.b, q.base * 32);
    p.parts = null;
    bytes += all.byteLength;
    return upload(device, all, GPUBufferUsage.VERTEX, 'lodVerts');
  });
  const IDX = new Uint32Array(B.ni);
  let at = 0;
  for (const a of B.idx) {
    IDX.set(a, at);
    at += a.length;
  }
  B.idx = null;
  const batches = [],
    byKey = new Map(),
    instItems = [];
  let cap = 0,
    nInst = 0;
  for (const it of B.items) {
    if (it.inst) {
      instItems.push(it);
      continue;
    }
    const key = it.page + '|' + it.cull + '|' + (it.rest ? 'r' : '') + '|' + Array.from(it.rec).join(',');
    let b = byKey.get(key);
    if (!b) {
      b = {
        page: it.page,
        cull: it.cull,
        rest: !!it.rest,
        rec: Float32Array.from(it.rec),
        items: [],
        slot: batches.length,
      };
      byKey.set(key, b);
      batches.push(b);
    }
    b.items.push(it);
    cap += it.tree ? it.tree.cap : Math.max(...it.levels.map((l) => l.count));
  }
  let sIdx = null;
  if (instItems.length) {
    let n = 0;
    for (const it of instItems) for (const l of it.levels) n += l.count;
    const S = new Uint32Array(n);
    n = 0;
    for (const it of instItems) {
      for (const l of it.levels) {
        S.set(IDX.subarray(l.first, l.first + l.count), n);
        l.gfirst = n;
        n += l.count;
      }
      const c = (it.n = it.inst.length / 16);
      nInst += c;
      it.boxes = new Float32Array(c * 6);
      it.scales = new Float32Array(c);
      it.all = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      it.rank = new Float32Array(c);
      it.pickd = new Int8Array(c);
      for (let i = 0; i < c; i++) {
        xformBox(it.inst, i * 16, it.lo, it.hi, it.boxes, i * 6, it.pad + 0.6 * Math.max(0, it.inst[i * 16 + 14]));
        it.scales[i] = Math.max(1e-6, instScale(it.inst, i * 16));
        it.rank[i] = it.thin ? it.thin[i] : 0;
        for (let a = 0; a < 3; a++) {
          it.all[a] = Math.min(it.all[a], it.boxes[i * 6 + a]);
          it.all[a + 3] = Math.max(it.all[a + 3], it.boxes[i * 6 + 3 + a]);
        }
      }
    }
    sIdx = upload(device, S, GPUBufferUsage.INDEX, 'lodIdx');
    bytes += S.byteLength;
  }
  for (const it of B.items) if (!it.tree) it.err = Float32Array.from(it.levels, (l) => l.error);
  const fixed = batches.length * 8;
  const views = new Map();
  const getView = (name) => {
    let V = views.get(name);
    if (V) return V;
    V = {
      key: null,
      cmds: [],
      tris: 0,
      restTris: 0,
      perLevel: new Float64Array(8),
      perItem: new Float64Array(nItems),
      sig: new Int32Array(0),
      sigN: -1,
      cpu: new Uint32Array(Math.max(4, cap)),
      ib: cap
        ? device.createBuffer({
            label: 'lodCut.' + name,
            size: cap * 4,
            usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
          })
        : null,
      inst: new Float32Array((fixed + nInst) * 16 + 16),
      ms: 0,
    };
    V.instBuf = device.createBuffer({
      label: 'lodInst.' + name,
      size: V.inst.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    for (const b of batches)
      for (let l = 0; l < 8; l++) {
        V.inst.set(b.rec, (b.slot * 8 + l) * 16);
        if (l) V.inst[(b.slot * 8 + l) * 16 + 15] = l - 1;
      }
    if (fixed) device.queue.writeBuffer(V.instBuf, 0, V.inst, 0, fixed * 16);
    bytes += V.instBuf.size + (V.ib ? V.ib.size : 0);
    views.set(name, V);
    return V;
  };
  const nItems = B.items.length,
    pickOf = new Int32Array(nItems);
  let sig = new Int32Array(4096),
    ns = 0;
  const push = (x) => {
    if (ns === sig.length) {
      const n = new Int32Array(ns * 2);
      n.set(sig);
      sig = n;
    }
    sig[ns++] = x;
  };
  function select(V, spec) {
    const t0 = performance.now();
    const W = makeView(spec.matrix, spec.height, spec.error, spec);
    const dbg = !!spec.debug,
      sh = !!spec.shadow;
    V.cmds.length = 0;
    V.tris = 0;
    V.restTris = 0;
    V.perLevel.fill(0);
    V.perItem.fill(0);
    const count = (it, l, n) => {
      if (it.rest) {
        V.restTris += n;
        return;
      }
      V.tris += n;
      V.perLevel[l < 7 ? l : 7] += n;
      V.perItem[it.id] += n;
    };
    const ok = (it) => (!sh || it.shadow) && (it.rest ? spec.live(it, sh) : it.src.P.on);
    ns = 0;
    let nb = 0;
    for (const b of batches) {
      let any = false;
      for (const it of b.items) {
        pickOf[it.id] = -1;
        if (
          !ok(it) ||
          (!sh && it.mx?.hide) /*geofx-masonry*/ ||
          !boxVisible(W, it.box) ||
          (it.maxDist && !inRange(W, it.box, 0, it.maxDist))
        )
          continue;
        const k = W.k * (sh ? it.sbias : it.bias);
        if (it.tree) {
          const T = it.tree,
            out = (T.out[spec.name] ||= new Uint32Array(T.count));
          if (!cutTree(T, W, k, out)) continue;
          T.cur = out;
          T.curN = T.n;
          pickOf[it.id] = 0;
          any = true;
          push(it.id);
          push(T.n);
          for (let i = 0; i < T.n; i++) {
            const c = out[i],
              n = T.U[c * 16 + 15] / 3;
            push(c);
            if (it.rest) V.restTris += n;
            else {
              V.tris += n;
              V.perLevel[T.col[c]] += n;
              V.perItem[it.id] += n;
            }
          }
        } else {
          const l = k > 0 && it.err.length > 1 ? pick(it.err, allowed(W, it.box, 0, k)) : 0,
            c = it.levels[l].count;
          if (!c) continue;
          pickOf[it.id] = l;
          any = true;
          push(it.id);
          push(l);
          count(it, l, c / 3);
        }
      }
      b.any = any;
    }
    push(dbg ? 1 : 0);
    let same = V.sigN === ns;
    if (same)
      for (let i = 0; i < ns; i++)
        if (V.sig[i] !== sig[i]) {
          same = false;
          break;
        }
    if (!same) {
      if (V.sig.length < ns) V.sig = new Int32Array(ns * 2);
      V.sig.set(sig.subarray(0, ns));
      V.sigN = ns;
      V.static = [];
      const emit = (first, n) => {
        V.cpu.set(IDX.subarray(first, first + n), nb);
        nb += n;
      };
      for (const b of batches) {
        if (!b.any) continue;
        const passes = dbg && !b.rest ? 7 : 1;
        for (let pass = 0; pass < passes; pass++) {
          const start = nb,
            want = passes > 1 ? pass : -1;
          for (const it of b.items) {
            const l = pickOf[it.id];
            if (l < 0) continue;
            if (!it.tree) {
              if (want < 0 || Math.min(6, l) === want) emit(it.levels[l].first, it.levels[l].count);
            } else {
              const T = it.tree,
                out = T.cur;
              for (let j = 0; j < T.curN; j++) {
                const c = out[j];
                if (want < 0 || T.col[c] === want) emit(T.U[c * 16 + 14], T.U[c * 16 + 15]);
              }
            }
          }
          if (nb > start)
            V.static.push({
              page: b.page,
              cull: b.rest && dbg ? -1 : b.cull,
              ib: 0,
              first: start,
              count: nb - start,
              n: 1,
              inst: b.slot * 8 + (want < 0 ? 0 : want + 1),
            });
        }
      }
      if (nb) device.queue.writeBuffer(V.ib, 0, V.cpu, 0, nb);
    }
    for (const c of V.static) V.cmds.push(c);
    let cur = fixed;
    for (const it of instItems) {
      if (!ok(it) || !boxVisible(W, it.all) || !inRange(W, it.all, 0, it.maxDist)) continue;
      const k = W.k * (sh ? it.sbias : it.bias),
        nL = it.err.length,
        cnt = new Int32Array(nL),
        off = new Int32Array(nL);
      for (let i = 0; i < it.n; i++) {
        const o = i * 6;
        if (!boxVisible(W, it.boxes, o) || !inRange(W, it.boxes, o, it.maxDist)) {
          it.pickd[i] = -1;
          continue;
        }
        const l = k > 0 && nL > 1 ? pick(it.err, allowed(W, it.boxes, o, k) / it.scales[i]) : 0;
        if ((it.thin && l && it.rank[i] >= THIN_KEEP[l]) || !it.levels[l].count) {
          it.pickd[i] = -1;
          continue;
        }
        it.pickd[i] = l;
        cnt[l]++;
      }
      for (let l = 0; l < nL; l++) {
        off[l] = cur;
        if (!cnt[l]) continue;
        const L = it.levels[l];
        V.cmds.push({
          page: it.page,
          cull: it.rest && dbg ? -1 : it.cull,
          ib: 1,
          first: L.gfirst,
          count: L.count,
          n: cnt[l],
          inst: cur,
        });
        count(it, l, (L.count / 3) * cnt[l]);
        cur += cnt[l];
      }
      for (let i = 0; i < it.n; i++) {
        const l = it.pickd[i];
        if (l < 0) continue;
        const q = off[l]++ * 16,
          s = i * 16,
          D = V.inst,
          S = it.inst;
        for (let j = 0; j < 16; j++) D[q + j] = S[s + j];
        if (dbg && !it.rest) D[q + 15] = Math.min(6, l);
      }
    }
    if (cur > fixed) device.queue.writeBuffer(V.instBuf, fixed * 64, V.inst, fixed * 16, (cur - fixed) * 16);
    V.cmds.sort((a, b) => a.cull - b.cull || a.page - b.page || a.ib - b.ib);
    V.ms = performance.now() - t0;
  }
  const api = {
    vbs,
    perSource(V) {
      const m = new Map();
      for (const it of B.items)
        if (!it.rest && V.perItem[it.id]) m.set(it.src, (m.get(it.src) || 0) + V.perItem[it.id]);
      return m;
    },
    get bytes() {
      return bytes;
    },
    views,
    update(name, spec, version) {
      const V = getView(name),
        m = spec.matrix;
      const K = V.key || (V.key = new Float64Array(22).fill(NaN));
      const tail = [
        spec.error,
        spec.height,
        spec.cull === false ? 0 : 1,
        version,
        spec.debug ? 1 : 0,
        spec.eye ? spec.eye[0] + spec.eye[1] * 7 + spec.eye[2] * 13 : 0,
      ];
      let same = true;
      for (let i = 0; i < 22; i++) {
        const x = i < 16 ? m[i] : tail[i - 16];
        if (K[i] !== x) {
          K[i] = x;
          same = false;
        }
      }
      if (!same) {
        spec.name = name;
        select(V, spec);
      }
      return V;
    },
    invalidate() {
      for (const V of views.values()) V.key = null;
    },
    draw(pass, V, bind) {
      if (!V.cmds.length) return;
      pass.setVertexBuffer(1, V.instBuf);
      let c0 = null,
        p0 = -1,
        i0 = -1;
      for (const c of V.cmds) {
        if (c.cull !== c0) {
          c0 = c.cull;
          bind?.(pass, c0);
        }
        if (c.page !== p0) {
          p0 = c.page;
          pass.setVertexBuffer(0, vbs[p0]);
        }
        if (c.ib !== i0) {
          i0 = c.ib;
          pass.setIndexBuffer(i0 ? sIdx : V.ib, 'uint32');
        }
        pass.drawIndexed(c.count, c.n, c.first, 0, c.inst);
      }
    },
  };
  return api;
}
