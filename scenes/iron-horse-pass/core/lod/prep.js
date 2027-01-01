//
import { prepare } from './mesh.js';
import { footprint } from './seen.js';
import { occluders, depthMap } from './occl.js';

//
export function prepJob(J, views) {
  const { F, I, nv, W, box, o, seen, any } = J;
  const M = prepare(F, I, nv, W, box, { ...o, seen: seen ? (X, N, n) => footprint(views, X, N, n, seen) : null });
  if (M.seen < 0.01 && J.drop) return null;
  let lmax = 0,
    full = 0;
  for (let c = 0; c < M.nc; c++) {
    lmax = Math.max(lmax, M.cls[c]);
    full += M.count[c] * 4 ** Math.max(0, Math.ceil(M.cls[c] - M.lmin[c]));
  }
  const tl = M.ties ? M.ties.length : 0,
    dat = any ? new Uint32Array(M.ext.length + M.idx.length + M.tri.length + tl) : new Uint32Array(4);
  if (any) {
    dat.set(M.ext);
    dat.set(M.idx, M.ext.length);
    dat.set(M.tri, M.ext.length + M.idx.length);
    if (tl) dat.set(M.ties, dat.length - tl);
  }
  const G = 32,
    ng = Math.ceil(M.nc / G),
    gs = new Float32Array(ng * 4),
    gj = new Uint8Array(ng),
    gm = new Uint8Array(ng);
  for (let i = 0; i < ng; i++) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let c = i * G; c < Math.min(M.nc, (i + 1) * G); c++) {
      gj[i] = Math.max(gj[i], M.cls[c]);
      gm[i] |= M.cm[c];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], M.sph[c * 4 + k] - M.sph[c * 4 + 3]);
        hi[k] = Math.max(hi[k], M.sph[c * 4 + k] + M.sph[c * 4 + 3]);
      }
    }
    gs.set(
      [
        (lo[0] + hi[0]) / 2,
        (lo[1] + hi[1]) / 2,
        (lo[2] + hi[2]) / 2,
        Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2,
      ],
      i * 4,
    );
  }
  const idxOff = M.ext.length,
    triOff = M.ext.length + M.idx.length;
  M.ext = M.tri = M.src = M.ties = null;
  return { M, lmax, full, tl, dat, G, ng, gs, gj, gm, idxOff, triOff };
}

const cat = (a, b) => {
  const o = new Float32Array(a.length + b.length);
  o.set(a);
  o.set(b, a.length);
  return o;
};
export { cat };

//
export function occlusion({ ms, gnd, views }) {
  let rock = occluders(ms, null);
  for (let i = 0; i < 3 && rock.length > 9 * 30000; i++) {
    for (const m of ms) m.cell *= 1.5;
    rock = occluders(ms, null);
  }
  const OCC = cat(rock, gnd),
    keys = depthKeys(views),
    D = [];
  keys.forEach((k, i) => {
    if (k === i) {
      const v = views[i];
      D[i] = depthMap(OCC, { ...v, tx: v.tx * 1.15, ty: v.ty * 1.15 }, 160, 90);
      D[i].V = null;
    }
  });
  return { rock, OCC, D };
}
//
function depthKeys(views) {
  let last = -1;
  return views.map((v, i) => {
    if (last < 0 || views[last].shot !== v.shot || i % 2 === 0 || views[i + 1]?.shot !== v.shot) last = i;
    return last;
  });
}
export function giveDepth(views, D) {
  const got = [];
  depthKeys(views).forEach((k, i) => {
    const v = views[i];
    if (k === i) got[i] = { ...D[i], V: { ...v, tx: v.tx * 1.15, ty: v.ty * 1.15 } };
    v.depth = got[k];
  });
}

const bufs = (L) => L.map((a) => a.buffer);

//
export function prepPool(n) {
  const W = [];
  let views = [],
    id = 0,
    dead = !(n > 0) || typeof Worker === 'undefined';
  const close = () => {
    for (const w of W) w.w.terminate();
    W.length = 0;
  };
  const here = (j) => {
    try {
      j.res(j.here());
    } catch (e) {
      j.rej(e);
    }
  };
  const fail = (e) => {
    if (dead) return;
    dead = true;
    console.warn('lod: preparing meshes without workers:', e);
    const left = W.flatMap((w) => [...w.jobs.values()]).sort((a, b) => a.id - b.id);
    close();
    left.forEach(here);
  };
  const grow = () => {
    const w = { w: new Worker(new URL('./prepw.js', import.meta.url), { type: 'module' }), jobs: new Map(), load: 0 };
    w.w.onmessage = ({ data }) => {
      const j = w.jobs.get(data.id);
      if (!j) return;
      w.jobs.delete(data.id);
      w.load -= j.cost;
      if (data.err) {
        if (j.hub) fail(data.err);
        else {
          console.warn('lod: worker:', data.err);
          here(j);
        }
      } else j.res(data.r);
    };
    w.w.onerror = (e) => {
      e.preventDefault?.();
      fail(e.message || 'worker failed');
    };
    w.w.onmessageerror = () => fail('worker message lost');
    W.push(w);
    return w;
  };
  if (!dead)
    try {
      grow();
    } catch (e) {
      dead = true;
    }
  const more = () => {
    if (W.length < n)
      try {
        const w = grow();
        if (views.length) w.w.postMessage({ views });
        return w;
      } catch (e) {
        n = W.length;
      }
    return null;
  };
  //
  const pick = () => {
    if (W.every((w) => w.jobs.size)) {
      const w = more();
      if (w) return w;
    }
    let b = W[0];
    for (const w of W) if (w.load < b.load) b = w;
    return b;
  };
  const task = (cost, msg, local, hub) =>
    new Promise((res, rej) => {
      const j = { id: ++id, cost, here: local, res, rej, hub };
      if (dead) return here(j);
      const w = hub ? W[0] : pick();
      try {
        const [m, tr] = msg();
        w.w.postMessage({ id: j.id, ...m }, tr);
        w.jobs.set(j.id, j);
        w.load += cost;
      } catch (e) {
        if (hub) fail(e.message || e);
        here(j);
      }
    });
  return {
    set(v) {
      views = v;
      for (const w of W) w.w.postMessage({ views: v });
    },
    //
    occlusion(ms, gnd, list) {
      const local = () => {
        const r = occlusion({ ms: ms.map((m) => ({ ...m })), gnd, views: list });
        giveDepth(list, r.D);
        return r;
      };
      const p = task(
        1.5e6,
        () => {
          while (more());
          const ports = W.slice(1).map((w) => {
            const c = new MessageChannel();
            w.w.postMessage({ from: c.port2 }, [c.port2]);
            return c.port1;
          });
          const c = ms.map((m) => ({ F: m.F.slice(), st: m.st, I: m.I.slice(), cell: m.cell }));
          return [{ occ: { ms: c, gnd }, ports }, [...bufs(c.flatMap((m) => [m.F, m.I])), ...ports]];
        },
        local,
        true,
      );
      return p.then((r) => {
        if (list.length && !list[0].depth) giveDepth(list, r.D);
        return r;
      });
    },
    run(job) {
      return task(
        job.I.length + 1,
        () => {
          const F = job.F.slice(),
            I = job.I.slice();
          return [{ job: { ...job, F, I } }, bufs([F, I])];
        },
        () => prepJob(job, views),
      );
    },
    end() {
      dead = true;
      close();
    },
  };
}
