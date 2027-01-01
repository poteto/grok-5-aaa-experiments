import { accreteReef } from './accrete.js';
import { genChunk } from './gen.js';
import { binColonies, warmGrain } from './volume.js';
import { smoothNormals, calmCreases } from './prep.js';

let P = null,
  lists = null;

async function settle({ verts, ib, draws, grids, seats, colonies, macro, seed }) {
  const [{ growthEnv, settleChunk }, { makeQuery }, { makeFar }, { seatField }] = await Promise.all([
    import('./settle.js'),
    import('./query.js'),
    import('./far.js'),
    import('../lib/seatfield.js'),
  ]);
  const Q = makeQuery(P, grids, () => 0, makeFar(P).height);
  const env = growthEnv(new Uint8Array(verts), ib, Q.rockSdf, seatField(seats), colonies, macro, seed);
  for (let k = 0; k < draws.length; k += 4) {
    const out = draws.slice(k, k + 4).map((d) => settleChunk(env, d));
    self.postMessage(
      { k, out },
      out.flatMap((r) => [r.count.buffer, r.W.buffer, r.form.buffer, r.free.buffer]),
    );
  }
}

self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.warm !== undefined) warmGrain(m.warm);
    else if (m.plan !== undefined) {
      P = accreteReef(m.plan);
      self.postMessage({ plan: P });
      lists = binColonies(P);
    } else if (m.prep) {
      const { verts, idx, nv } = m.prep,
        vf = new Float32Array(verts),
        vs8 = new Int8Array(verts);
      smoothNormals(vf, vs8, nv);
      calmCreases(vf, vs8, nv, idx, idx.length);
      self.postMessage({ verts }, [verts]);
    } else if (m.settle) settle(m.settle).catch((err) => self.postMessage({ error: String(err.stack || err) }));
    else if (m.set) {
      P = m.set;
      lists = binColonies(P);
    } else {
      const res = m.ids.map((id) => genChunk(P, P.chunks[id], lists[id]));
      const tr = [];
      for (const r of res)
        tr.push(r.verts, r.idx.buffer, r.cl.buffer, r.samples.buffer, r.query.data.buffer, r.query.top.buffer);
      self.postMessage({ res }, tr);
    }
  } catch (err) {
    self.postMessage({ error: String(err.stack || err) });
  }
};
