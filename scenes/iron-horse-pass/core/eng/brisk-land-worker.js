//
import { bk } from './brisk-land-rt.js';
import { expand, skipCells, standIn } from './brisk-land-codec.js';

const bufs = (v, l = new Set()) => {
  if (ArrayBuffer.isView(v)) l.add(v.buffer);
  else if (v && typeof v === 'object') for (const k in v) bufs(v[k], l);
  return l;
};
let J = null,
  P = null;
const skip = {},
  cut = {},
  warmed = new Set();

async function init(m) {
  J = await import(m.jobs);
  P = m.plan;
  bk.warm = P.warm || null;
  for (const gi in m.skip || {}) skip[gi] = { ...m.skip[gi], n: P.grids[gi], mask: skipCells(m.skip[gi], P.grids[gi]) };
  for (const gi in m.cut || {}) cut[gi] = skipCells(m.cut[gi], P.grids[gi]);
  J.onEarly((r) => postMessage({ early: r }));
}

//
function warmRows(j) {
  const c = P.rows?.[j.gi];
  if (!c || warmed.has(j.gi)) return;
  warmed.add(j.gi);
  for (let q = 1; q <= c; q++) {
    const r = Math.floor(((q * 0.618034) % 1) * P.grids[j.gi]);
    J.runJob({ ...j, j0: r, j1: r + 1 });
  }
}

function run(j, x) {
  if (j.k === 'range' && x) {
    let st = expand(x);
    bk.ck = () => {
      const v = st;
      st = null;
      bk.ck = null;
      return v;
    };
    try {
      return J.runJob(j);
    } finally {
      bk.ck = null;
    }
  }
  if (j.k === 'shape') {
    const K = skip[j.gi];
    bk.skip = K ? K.mask : null;
    try {
      warmRows(j);
      const r = J.runJob(j);
      if (K) for (let q = 0, k = j.j0 * K.n; q < r.H.length; q++, k++) if (K.mask[k]) r.H[q] = standIn(K, K.n, k);
      return r;
    } finally {
      bk.skip = null;
    }
  }
  if (j.k === 'incise') {
    bk.gi = j.gi;
    bk.pre = x || null;
    bk.cut = cut[j.gi] || null;
    try {
      const r = J.runJob(j);
      if (bk.pre) throw new Error('stored incision unused');
      return r;
    } finally {
      bk.pre = null;
      bk.cut = null;
      bk.gi = -1;
    }
  }
  return J.runJob(j);
}

//
let ready = null;
self.onmessage = async ({ data }) => {
  if (data.init) {
    ready = init(data.init);
    ready.catch(() => {});
    return;
  }
  const { id, job, x } = data;
  try {
    await ready;
    const r = run(job, x);
    postMessage({ id, r }, [...bufs(r)]);
  } catch (e) {
    postMessage({ id, err: String(e?.stack || e) });
  }
};
