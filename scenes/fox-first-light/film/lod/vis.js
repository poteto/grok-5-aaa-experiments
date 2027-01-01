import { seenSets } from './seen.js';
import { prepare, choose } from './pick.js';

const WORK = 4e6;
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function segDist(p, a, b) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    z = b[2] - a[2],
    l = x * x + y * y + z * z;
  const u = l > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y + (p[2] - a[2]) * z) / l)) : 0;
  return Math.hypot(p[0] - a[0] - x * u, p[1] - a[1] - y * u, p[2] - a[2] - z * u);
}

export function makeVis(L) {
  const objs = [],
    paths = new Map(),
    st = (L.stats.vis = { ms: 0, sets: 0, kept: 1, mb: 0, shots: {}, parts: {}, gen: 0 });
  let running = null,
    again = false,
    gen = 0;
  function add(o) {
    prepare(o.h);
    o.sets = new Map();
    o.done = {};
    objs.push(o);
    return o;
  }
  function pathOf(s) {
    const V = s.views;
    let len = 0;
    for (let i = 1; i < V.length; i++) len += d3(V[i].eye, V[i - 1].eye);
    const n = len < 0.08 ? 1 : len < 0.8 ? 2 : 3;
    const pick =
      n === 1 ? [V[V.length >> 1]] : Array.from({ length: n }, (_, i) => V[Math.round((i * (V.length - 1)) / (n - 1))]);
    const old = paths.get(s.id);
    if (
      old &&
      V.every(
        (v, i) =>
          d3(v.eye, old.eyes[i]) < 0.02 &&
          d3(v.fwd, old.fwd[i]) < 0.01 * v.ty * 4 &&
          Math.abs(v.ty / old.ty[i] - 1) < 0.03,
      )
    )
      return old;
    return {
      id: s.id,
      eyes: V.map((v) => v.eye),
      fwd: V.map((v) => v.fwd),
      ty: V.map((v) => v.ty),
      pick,
      len,
      sig: ++gen,
      tol: 0.04 + Math.min(0.06, len * 0.03),
    };
  }
  async function build() {
    const t0 = performance.now();
    const shots = L.shots(9).map(pathOf);
    const jobs = [],
      want = [];
    for (const p of shots) {
      paths.set(p.id, p);
      const views = p.pick.map((q) => ({ q, by: {} }));
      for (const o of objs) {
        const thr = L.shotThreshold(p.id, o.part),
          was = o.done[p.id];
        if (was && was.sig === p.sig && Math.abs(thr / was.thr - 1) < 0.1) continue;
        o.done[p.id] = { sig: p.sig, thr };
        o.sets.delete(p.id);
        const V = views.map((w) => (w.by[o.part] ||= L.shotView(w.q, p.id, thr, 1.3)));
        for (const it of o.items) {
          const eyes = [];
          let most = 0;
          for (const v of V) {
            const b = it.bound;
            let vis = true;
            for (const q of v.planes)
              if (q[0] * b[0] + q[1] * b[1] + q[2] * b[2] + q[3] < -b[3]) {
                vis = false;
                break;
              }
            if (!vis) continue;
            const l = it.view(v);
            if (!l) continue;
            const e = {
              eye: [...l.eye],
              ppu: l.ppu,
              thr: l.threshold,
              planes: l.planes ? l.planes.map((q) => [...q]) : null,
              pad: l.pad || 0,
            };
            if (!most) most = choose(o.h, e, e.thr).triangles || 1;
            eyes.push(e);
          }
          if (!eyes.length || most < (o.least || 1500)) continue;
          want.push({ o, most, set: { key: [p.id, it.id], eyes } });
        }
      }
    }
    want.sort((a, b) => b.most - a.most);
    let work = 0;
    const per = new Map();
    for (const w of want) {
      work += w.most * w.set.eyes.length;
      if (work > WORK) break;
      let j = per.get(w.o);
      if (!j || j.load > 60000) {
        per.set(w.o, (j = { o: w.o, sets: [], load: 0 }));
        jobs.push(j);
      }
      j.sets.push(w.set);
      j.load += w.most * w.set.eyes.length;
    }
    if (!jobs.length) {
      tally();
      return;
    }
    const take = (o, r) => {
      for (const s of r) {
        let m = o.sets.get(s.key[0]);
        if (!m) o.sets.set(s.key[0], (m = new Map()));
        s.gen = ++gen;
        m.set(s.key[1], s);
      }
    };
    const opt = (o) => ({ off: o.off || 0, res: o.res || 512, tol: o.tol || 0 });
    const nw =
      typeof Worker === 'undefined'
        ? 0
        : Math.min(jobs.length, Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)));
    let next = 0;
    const local = (j) => {
      try {
        take(j.o, seenSets(j.o.h, j.o.P, 3, j.sets, { ...opt(j.o), hide: j.o.hide }));
      } catch (e) {
        console.warn('[rlod] visible sets: ' + e);
      }
    };
    if (!nw) for (const j of jobs) local(j);
    else
      await Promise.all(
        Array.from({ length: nw }, async () => {
          let w;
          try {
            w = new Worker(new URL('./seenworker.js', import.meta.url), { type: 'module' });
          } catch {
            while (next < jobs.length) local(jobs[next++]);
            return;
          }
          const sent = new Set();
          let dead = false;
          while (next < jobs.length) {
            const j = jobs[next++],
              id = objs.indexOf(j.o);
            if (dead) {
              local(j);
              continue;
            }
            if (!sent.has(id)) {
              sent.add(id);
              const h = j.o.h;
              w.postMessage({
                id,
                mesh: {
                  h: { count: h.count, data: h.data, indices: h.indices, near: h.near },
                  P: j.o.P,
                  hide: j.o.hide,
                },
              });
            }
            const r = await new Promise((res) => {
              w.onmessage = (e) => res(e.data);
              w.onerror = (e) => {
                e.preventDefault?.();
                dead = true;
                res({ err: e.message || 'worker failed' });
              };
              w.postMessage({ id, sets: j.sets, o: opt(j.o) });
            });
            if (r.err) {
              console.warn('[rlod] visible sets: ' + r.err);
              if (dead) local(j);
            } else {
              st.cpu = Math.round((st.cpu || 0) + (r.ms || 0));
              take(j.o, r.r);
            }
          }
          w.terminate();
        }),
      );
    st.ms += Math.round(performance.now() - t0);
    st.work = Math.round(work);
    tally();
  }
  function tally() {
    st.sets = 0;
    st.shots = {};
    st.parts = {};
    let by = 0,
      kept = 0,
      total = 0;
    for (const o of objs)
      for (const [id, m] of o.sets)
        for (const s of m.values()) {
          st.sets++;
          kept += s.kept;
          total += s.total;
          by += s.at.byteLength * 2 + s.I.byteLength;
          for (const q of [(st.shots[id] ||= [0, 0]), (st.parts[o.part] ||= [0, 0])]) {
            q[0] += s.kept;
            q[1] += s.total;
          }
        }
    for (const g of [st.shots, st.parts]) for (const id in g) g[id] = +(g[id][0] / g[id][1]).toFixed(2);
    st.kept = total ? +(kept / total).toFixed(2) : 1;
    st.mb = +(by / 1e6).toFixed(1);
    st.gen = ++gen;
  }
  function run() {
    if (!objs.length || !(L.params.cull > 0) || !(L.params.err > 0)) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        try {
          await build();
        } catch (e) {
          console.warn('[rlod] visible sets: ' + (e.stack || e));
        }
      } while (again);
      running = null;
    })();
    return running;
  }
  function pathFor(v) {
    if (!(L.params.cull > 0) || v.wide || v.full || v.shot == null) return null;
    const p = paths.get(v.shot);
    if (!p) return null;
    const E = p.eyes;
    if (p.len < 1e-4) return d3(v.eye, E[0]) <= p.tol ? p.id : null;
    for (let i = 1; i < E.length; i++) if (segDist(v.eye, E[i - 1], E[i]) <= p.tol) return p.id;
    return null;
  }
  const get = (o, path, id) => (path == null || !o ? null : o.sets.get(path)?.get(id) || null);
  return {
    add,
    run,
    pathFor,
    get,
    get count() {
      return objs.length;
    },
  };
}

export function fill(out, at, h, I, list, n, S) {
  const U = h.u32;
  if (!S) {
    for (let i = 0; i < n; i++) {
      const c = list[i] * 16,
        f = U[c + 14],
        k = U[c + 15];
      out.set(I.subarray(f, f + k), at);
      at += k;
    }
    return at;
  }
  const A = S.at,
    N = S.n,
    J = S.I;
  for (let i = 0; i < n; i++) {
    const c = list[i],
      a = A[c];
    if (a < 0) {
      const f = U[c * 16 + 14],
        k = U[c * 16 + 15];
      out.set(I.subarray(f, f + k), at);
      at += k;
    } else {
      const k = N[c];
      if (k) {
        if (k > 96) out.set(J.subarray(a, a + k), at);
        else for (let j = 0; j < k; j++) out[at + j] = J[a + j];
        at += k;
      }
    }
  }
  return at;
}
