import { compilePlan, makeView, Selector } from './select.js';
import { buildPlan, runJob } from './build.js';

function upload(d, data, usage, label) {
  const b = d.createBuffer({
    label,
    size: Math.max(16, Math.ceil(data.byteLength / 4) * 4),
    usage: usage | GPUBufferUsage.COPY_DST,
    mappedAtCreation: true,
  });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
}

function openPool(n) {
  const pool = Array.from({ length: n }, () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));
  return {
    run(jobs) {
      const res = new Array(jobs.length),
        ord = jobs.map((_, i) => i).sort((a, b) => jobs[b].idx.length - jobs[a].idx.length);
      let cur = 0;
      return Promise.all(
        pool.map(
          (w) =>
            new Promise((ok, no) => {
              const feed = () => {
                if (cur >= ord.length) return ok();
                const ids = [];
                let load = 0;
                while (cur < ord.length && load < 45000) {
                  ids.push(ord[cur]);
                  load += jobs[ord[cur++]].idx.length;
                }
                const batch = ids.map((i) => jobs[i]);
                w.onmessage = (e) => {
                  if (e.data.error) return no(new Error(e.data.error));
                  e.data.res.forEach((r, k) => (res[ids[k]] = r));
                  feed();
                };
                w.postMessage(
                  batch,
                  batch.flatMap((j) => [
                    j.bytes.buffer,
                    j.idx.buffer,
                    ...(j.base ? [j.base.buffer, j.lock.buffer] : []),
                  ]),
                );
              };
              w.onerror = (e) => {
                e.preventDefault?.();
                no(new Error(e.message || 'worker failed'));
              };
              feed();
            }),
        ),
      ).then(() => res);
    },
    close() {
      pool.forEach((w) => w.terminate());
    },
  };
}

export async function build(meshes, { workers, ...options } = {}) {
  const n = workers ?? Math.max(1, Math.min(6, (globalThis.navigator?.hardwareConcurrency || 4) - 1));
  if (n > 1 && typeof Worker !== 'undefined') {
    let pool;
    try {
      pool = openPool(n);
      return await buildPlan(meshes, options, (j) => pool.run(j));
    } catch (e) {
      console.warn('[geometry] parallel LOD build failed, using the main thread:', e.message);
    } finally {
      pool?.close();
    }
  }
  return buildPlan(meshes, options);
}
export { runJob };

export function createScene(
  device,
  plan,
  { vertexBuffers, sharedIndices = [], bind, restore, instSlot = 1, vertSlot = 0, stride = 16, identity } = {},
) {
  const rank = (it) => (it.mesh.vb || 0) * 1024 + (it.mesh.group || 0);
  const items = plan.items.slice().sort((a, b) => rank(a) - rank(b));
  const C = compilePlan({ items }, { stride, identity }),
    sel = new Selector(C),
    S = stride * 4;
  const ib = upload(device, C.index, GPUBufferUsage.INDEX, 'geoIdx'),
    nIdx = C.index.byteLength;
  C.index = null;
  for (const g of C.groups) g.mesh.bytes = g.mesh.idx = null;
  const views = new Map();
  const api = {
    compiled: C,
    selector: sel,
    lod: true,
    version: 0,
    bytes: nIdx,
    draw(pass, name, spec) {
      let V = views.get(name);
      if (!V) {
        V = {
          buf: device.createBuffer({
            label: 'geoInst.' + name,
            size: Math.max(16, C.n * S),
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
          }),
          key: new Float64Array(22).fill(NaN),
          cmds: new Int32Array(0),
          n: 0,
          tris: 0,
        };
        device.queue.writeBuffer(V.buf, 0, sel.perm);
        views.set(name, V);
        api.bytes += V.buf.size;
      }
      const m = spec.matrix,
        K = V.key,
        sc = api.lod ? (spec.scale ?? 1) : 0;
      const tail = [
        spec.error ?? 1,
        spec.height,
        spec.cull === false ? 0 : 1,
        sc,
        api.version,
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
        sel.run(
          makeView(m, spec.height, spec.error ?? 1, {
            cull: spec.cull !== false,
            far: !!spec.far,
            eye: spec.eye || null,
          }),
          { shadow: !!spec.shadow, filter: spec.filter, scale: sc, distScale: spec.distScale },
        );
        if (sel.used > sel.fixedN)
          device.queue.writeBuffer(
            V.buf,
            sel.fixedN * S,
            sel.out,
            sel.fixedN * stride,
            (sel.used - sel.fixedN) * stride,
          );
        if (V.cmds.length < sel.nd * 7) V.cmds = new Int32Array(sel.nd * 10);
        const c = V.cmds;
        let n = 0;
        V.tris = sel.tris;
        for (let i = 0; i < sel.nd; i++) {
          const d = sel.draws[i],
            g = d.g,
            L = d.L;
          if (
            n &&
            d.n === 1 &&
            c[n - 4] === 1 &&
            c[n - 1] === d.first &&
            c[n - 7] === g.group &&
            c[n - 6] === g.vb * 4 + L.fmt &&
            c[n - 3] + c[n - 5] === L.first
          ) {
            c[n - 5] += L.count;
            continue;
          }
          c[n++] = g.group;
          c[n++] = g.vb * 4 + L.fmt;
          c[n++] = L.count;
          c[n++] = d.n;
          c[n++] = L.first;
          c[n++] = 0;
          c[n++] = d.first;
        }
        V.n = n;
      }
      pass.setVertexBuffer(instSlot, V.buf);
      const c = V.cmds;
      let grp = -1,
        bf = -1;
      for (let i = 0; i < V.n; i += 7) {
        if (c[i] !== grp) {
          grp = c[i];
          if (bind) bind(pass, grp, spec);
        }
        if (c[i + 1] !== bf) {
          const b = c[i + 1],
            vb = b >> 2,
            f = b & 3;
          if (vb !== bf >> 2) pass.setVertexBuffer(vertSlot, vertexBuffers[vb]);
          if (bf < 0 || f !== (bf & 3) || f === 1) pass.setIndexBuffer(f ? sharedIndices[vb] : ib, 'uint32');
          bf = b;
        }
        pass.drawIndexed(c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6]);
      }
      if (restore) restore(pass, spec);
      return { drawn: V.tris, calls: V.n / 7 };
    },
    dispose() {
      ib.destroy();
      for (const V of views.values()) V.buf.destroy();
      views.clear();
    },
  };
  return api;
}
