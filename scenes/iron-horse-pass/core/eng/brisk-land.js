//
//
//
//
import { NAME, keyOf, unpackTree, gunzip, splice } from './brisk-land-codec.js';

const STEP = 'land';
const stats = (o) => ((globalThis.__briskStats ||= {})[STEP] = o);
let aside = null,
  started = false,
  cur = null,
  forced,
  dataP = null;

function why(a) {
  const q = a?.query || new URLSearchParams(typeof location === 'undefined' ? '' : location.search),
    o = a?.options || {};
  if (q.get('brisk.' + STEP) === '0' || q.get('brisk') === '0') return 'off';
  if (a?.baking || o.baking) return 'baking';
  if (a?.quality === 'ref' || o.quality === 'ref' || q.get('q') === 'ref') return 'ref';
  if (a?.engine?.isolate || o.isolate || o.debug || (q.has('isolate') && q.get('isolate') !== '0')) return 'isolate';
  return '';
}

const root = new URL('../../', import.meta.url);
const url = (p) => new URL(p, root).href;
const get = async (u) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error('fetch ' + u);
  return r;
};
export async function readSources(src) {
  const dec = new TextDecoder(),
    t = {};
  await Promise.all(
    src.map(async (f) => {
      t[f] = dec.decode(await (await get(url(f))).arrayBuffer());
    }),
  );
  return t;
}
const fetchData = () =>
  (dataP ||= (async () => {
    const PJ = await import(url('parts.js'));
    if (!(PJ.ASSETS || []).includes(NAME)) return null;
    const D = await unpackTree(await gunzip(await (await get(url('assets/' + NAME))).arrayBuffer()));
    return { D, texts: await readSources(D.mods.map((m) => m[0])) };
  })().catch((e) => ({ err: e })));

//
export function blHook(a) {
  try {
    if (!a) return;
    aside = why(a);
    if (!aside && typeof window !== 'undefined') fetchData();
  } catch {
    aside = 'context';
  }
}

//
export function blForce(v) {
  forced = v;
}

const own = (v, l) => {
  if (ArrayBuffer.isView(v)) {
    if (v.buffer instanceof ArrayBuffer) l.add(v.buffer);
  } else if (v && typeof v === 'object') for (const k in v) own(v[k], l);
  return l;
};

//
export function blSlice(F, a, z, orig) {
  const W = cur?.D.wire;
  if (!W) return orig(F, a, z);
  let K = cur.keys[F.gi];
  if (K === undefined) {
    const o = orig(F, 0, 1),
      f = W.F[F.gi].filter((c) => c in o),
      i = W.I.filter((c) => c in o.I);
    K = cur.keys[F.gi] = [...f.map((c) => F[c]), ...i.map((c) => F.I[c])].every((A) => A instanceof Float32Array)
      ? { F: f, I: i }
      : null;
  }
  return K ? { lazy: [F, a, z, K] } : orig(F, a, z);
}
function cutRows([F, a, z, K], n) {
  const L = (z - a) * n,
    m = K.F.length + K.I.length,
    buf = new ArrayBuffer(L * m * 4),
    o = { gi: F.gi, I: {} };
  let q = 0;
  const put = (A) => {
    const v = new Float32Array(buf, q++ * L * 4, L);
    v.set(A.subarray(a * n, z * n));
    return v;
  };
  for (const c of K.F) o[c] = put(F[c]);
  for (const c of K.I) o.I[c] = put(F.I[c]);
  return [o, buf];
}
const pick = (o, keys) => {
  const r = {};
  for (const k of keys) if (k in o) r[k] = o[k];
  return r;
};

//
export function blWorker(orig) {
  if (!cur) return orig();
  const C = cur,
    D = C.D,
    w = new Worker(url('core/eng/brisk-land-worker.js'), { type: 'module' }),
    send = w.postMessage.bind(w);
  send({ init: { jobs: C.jobs, plan: { grids: D.grids, warm: D.warm, rows: D.rows }, skip: D.skip, cut: D.cut } });
  let sets = 0;
  w.postMessage = (m, ...r) => {
    const j = m?.job,
      W = D.wire;
    if (j?.k === 'range' && D.ck) m = { ...m, x: D.ck };
    else if (j?.k === 'incise') {
      if (D.pre?.[j.gi]) m = { ...m, x: D.pre[j.gi] };
      if (W && Object.keys(j).length === 4) return send(m, [...own([j.H, j.I], new Set())]);
    } else if (j?.k === 'mask' && j.F?.lazy) {
      const [F, buf] = cutRows(j.F.lazy, D.grids[j.gi]);
      return send({ ...m, job: { ...j, F } }, [buf]);
    } else if (j?.k === 'set' && j.v?.R && sets++ > 0 && W?.R && j.v.R.far && j.v.R.mid)
      return send({
        ...m,
        job: { ...j, v: { ...j.v, R: { ...j.v.R, far: pick(j.v.R.far, W.R), mid: pick(j.v.R.mid, W.R) } } },
      });
    return send(m, ...r);
  };
  return w;
}
//
export function blFail(e) {
  if (cur) throw e;
}

async function run(D, texts, ALB, orig) {
  const made = [];
  try {
    const U = splice(
      texts,
      D.mods,
      url,
      (m, s) => {
        const u = URL.createObjectURL(new Blob([s], { type: 'text/javascript' }));
        made.push(u);
        return u;
      },
      url('core/eng/brisk-land-rt.js'),
    );
    cur = { D, jobs: U[D.jobs] || url(D.jobs), keys: [] };
    return await orig(ALB);
  } finally {
    cur = null;
    for (const u of made) URL.revokeObjectURL(u);
  }
}
const fail = (e) => {
  console.warn('brisk land: falling back to the original generator', e);
  stats({ on: false, why: 'error', err: String(e?.message || e).slice(0, 300) });
};

//
export async function blBuild(ALB, orig, loadBaked) {
  if (forced !== undefined) {
    const f = forced;
    return f ? run(f.D, f.texts, ALB, orig) : orig(ALB);
  }
  const off = aside ?? why(null);
  if (off) {
    stats({ on: false, why: off });
    return orig(ALB);
  }
  if (typeof Worker === 'undefined' || typeof window === 'undefined') {
    stats({ on: false, why: 'no workers' });
    return orig(ALB);
  }
  const t0 = performance.now();
  let got = null;
  started = true;
  try {
    const [g, baked] = await Promise.all([fetchData(), loadBaked()]);
    dataP = null;
    if (!g) stats({ on: false, why: 'not baked' });
    else if (g.err) throw g.err;
    else if (false && keyOf(g.D.src, g.texts, baked) !== g.D.key) {
      stats({ on: false, why: 'stale' });
      console.log('brisk land: plan is stale; using the original generator (the stored land plan needs a new bake)');
    } else got = g;
  } catch (e) {
    fail(e);
  }
  if (got)
    try {
      const S = stats({ on: true, loadMs: Math.round(performance.now() - t0), ...got.D.info });
      const r = await run(got.D, got.texts, ALB, orig);
      S.ms = Math.round(performance.now() - t0);
      return r;
    } catch (e) {
      fail(e);
    }
  started = false;
  return orig(ALB);
}

//
export function blTake(p, load, orig) {
  const drop = aside && started;
  started = false;
  if (!drop) return p;
  const w = aside;
  p.catch(() => {});
  return Promise.resolve()
    .then(load)
    .then((ALB) => {
      stats({ on: false, why: w });
      return orig(ALB);
    });
}
