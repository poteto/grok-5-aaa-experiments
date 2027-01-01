import { GEO_KEYS, ranks, heroPlan, heroCrop } from './world.js';
import { boxBlur } from './util.js';

const WAIT = 60000;

export function startBands(count) {
  const BandWorker =
    (globalThis.__vkLoad && globalThis.__vkLoad.jobs && globalThis.__vkLoad.jobs.real) || globalThis.Worker;
  const N = count || Math.min(4, ((globalThis.navigator && navigator.hardwareConcurrency) || 4) - 1);
  if (typeof BandWorker !== 'function' || N < 2) return null;
  const lanes = [];
  let id = 0,
    dead = null;
  const stop = (why) => {
    dead = dead || why || new Error('stopped');
    for (const l of lanes) {
      try {
        l.w.terminate();
      } catch {}
      for (const p of l.wait.values()) p.no(dead);
      l.wait.clear();
    }
  };
  try {
    for (let i = 0; i < N; i++) {
      const w = new BandWorker(new URL('./bands-worker.js', import.meta.url), { type: 'module' }),
        l = { w, wait: new Map(), load: 0 };
      lanes.push(l);
      w.onmessage = ({ data }) => {
        const p = l.wait.get(data.id);
        if (!p) return;
        l.wait.delete(data.id);
        l.load--;
        if (data.err !== undefined) {
          p.no(new Error(data.err));
          stop(new Error(data.err));
        } else p.ok(data.r);
      };
      w.onerror = (e) => {
        if (e && e.preventDefault) e.preventDefault();
        stop(new Error((e && e.message) || 'worker failed'));
      };
      w.onmessageerror = () => stop(new Error('worker message lost'));
      l.run = (job, arg, move = []) => {
        const p = new Promise((ok, no) => {
          if (dead) return no(dead);
          const t = setTimeout(() => stop(new Error('worker timed out')), WAIT),
            k = ++id;
          l.wait.set(k, {
            ok: (v) => {
              clearTimeout(t);
              ok(v);
            },
            no: (e) => {
              clearTimeout(t);
              no(e);
            },
          });
          l.load++;
          try {
            w.postMessage({ id: k, job, arg }, move);
          } catch (e) {
            stop(e);
          }
        });
        p.catch(() => {});
        return p;
      };
    }
  } catch (e) {
    stop(e);
    return null;
  }
  const unused = setTimeout(() => stop(new Error('unused')), 120000);
  return {
    lanes,
    stop,
    used: () => clearTimeout(unused),
    idle: (from = 0) => lanes.slice(from).reduce((a, b) => (b.load < a.load ? b : a)),
  };
}

const join = (parts, n, T, w = 1) => {
  const A = new T(n * n * w);
  for (const [j0, a] of parts) A.set(a, j0 * n * w);
  return A;
};
const cat = (list) => {
  const A = new Float32Array(list.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of list) {
    A.set(a, o);
    o += a.length;
  }
  return A;
};

function split(base, n, count, { x0, z0, size }, skip) {
  const rows = new Float64Array(n),
    cell = size / n;
  let all = 0;
  for (let j = 0; j < n; j++) {
    let c = 0;
    const z = z0 + (j + 0.5) * cell;
    for (let i = 0; i < n; i += 4) if (base[j * n + i] >= -3 && !(skip && skip(x0 + (i + 0.5) * cell, z))) c++;
    rows[j] = c + 1;
    all += c + 1;
  }
  const out = [];
  let j0 = 0,
    acc = 0;
  for (let j = 0; j < n; j++) {
    acc += rows[j];
    if ((j + 1) % 4 === 0 && j + 1 < n && out.length < count - 1 && acc >= (all * (out.length + 1)) / count) {
      out.push([j0, j + 1]);
      j0 = j + 1;
    }
  }
  out.push([j0, n]);
  return out;
}

export async function composeBands(B, L, surf, ctl, n, P) {
  const X = surf.spread,
    sh = X.share();
  if (!sh) throw new Error('not supported');
  const v4 = L.views && L.views.v4,
    lay = X.paths ? { paths: L.paths, views: v4 ? { v4: { position: v4.position } } : {} } : null;
  for (const l of B.lanes) l.run('init', { ...sh, lay });
  const skip = surf.core ? 1 : 0;
  const prep = (x0, z0, size, isCore) => {
    const base = surf.baseGrid(x0, z0, size, n),
      { gn, cn, salt } = X.plan(size, n, isCore),
      copy = isCore ? null : X.copyTest();
    const G = (isCore ? B.lanes[0] : B.idle(skip)).run('geo', {
      x0,
      z0,
      size,
      n: gn,
      base: X.geoBase(base, n, gn),
      outer: !isCore,
      blur: isCore && X.hasSlabs,
    });
    const cb = X.coverBase(x0, z0, size, n, base, cn, copy);
    return {
      x0,
      z0,
      size,
      base,
      isCore,
      G,
      CF: B.idle(skip).run('cover', { x0, z0, size, cn, cb, grain: P.grain, salt }),
      PT: X.paths ? B.idle(skip).run('paths', { x0, z0, size, n }) : null,
    };
  };
  const c = surf.core,
    pc = c ? prep(c.x0, c.z0, c.size, true) : null,
    po = prep(ctl.x0, ctl.z0, ctl.size, false);
  const cut = (A, j0, j1) => A.slice(j0 * n, j1 * n);
  const begin = async ({ x0, z0, size, base, isCore, ...q }) => {
    const [G, CF, PT] = await Promise.all([q.G, q.CF, q.PT]);
    const L2 = isCore || B.lanes.length < 3 ? B.lanes : B.lanes.slice(skip);
    const parts = split(base, n, L2.length, { x0, z0, size }, isCore ? null : X.copyTest()).map(([j0, j1], i) => ({
      j0,
      j1,
      l: L2[i],
    }));
    const key = isCore ? 'core' : 'outer';
    const first = await Promise.all(
      parts.map(({ j0, j1, l }) => {
        const b = cut(base, j0, j1),
          move = [b.buffer],
          own = (A, je = j1) => {
            const a = cut(A, j0, je);
            move.push(a.buffer);
            return a;
          };
        const band = {
          j0,
          j1,
          CF,
          G,
          PT: PT && !PT.none ? { val: own(PT.val), verge: own(PT.verge), slab: own(PT.slab) } : PT,
        };
        if (isCore) {
          band.G = {};
          for (const k of GEO_KEYS) band.G[k] = own(G[k]);
          if (G.bk) {
            const je = Math.min(n, j1 + 1);
            band.bk = own(G.bk, je);
            band.edge = cut(base, j1, je);
          }
        }
        return l.run('begin', { key, x0, z0, size, n, base: b, band }, move);
      }),
    );
    const OFF = join(
      parts.map((p, i) => [p.j0, first[i].OFF]),
      n,
      Float32Array,
    );
    const next = async (from) => {
      const all = (f) => Promise.all(parts.map(f));
      if (!isCore && from) X.fillCopied(OFF, x0, z0, size, n, base, from);
      const cell = size / n,
        far = L2[L2.length - 1].run('blur', { A: OFF, n, r: 0.8 / cell, it: 1 }),
        OB = boxBlur(OFF, n, 3 / cell, 2),
        OB2 = await far;
      const second = await all(({ j0, j1, l }) => {
        const a = cut(OB, j0, j1),
          b = cut(OB2, j0, j1);
        return l.run('rank', { key, OB: a, OB2: b }, [a.buffer, b.buffer]);
      });
      const E = { key };
      for (const k of ['AC', 'RK', 'TN']) E[k] = ranks(cat(second.map((s) => s[k])));
      const third = await all(({ l }) => l.run('end', E));
      const g = {
        H: join(
          parts.map((p, i) => [p.j0, third[i].H]),
          n,
          Float32Array,
        ),
      };
      for (const k of ['M0', 'M1', 'M2'])
        g[k] = join(
          parts.map((p, i) => [p.j0, third[i][k]]),
          n,
          Uint8Array,
          4,
        );
      if (isCore) g.OFF = OFF;
      return {
        OFF,
        done: () =>
          X.complete(
            g,
            x0,
            z0,
            size,
            n,
            base,
            isCore,
            parts.map((p, i) => ({ j0: p.j0, ...third[i].later })),
          ),
      };
    };
    next.OFF = OFF;
    return next;
  };
  const bc = pc && begin(pc),
    bo = begin(po);
  bo.catch(() => {});
  const fc = bc ? await bc : null;
  const [a, b] = await Promise.all([fc ? fc() : null, bo.then((f) => f(fc && fc.OFF))]);
  if (a) a.done();
  return b.done();
}

export async function prepareBands(B, L, surf, ctl, n, P, keep = false) {
  if (!B) return false;
  B.used();
  try {
    surf.ready = await composeBands(B, L, surf, ctl, n, P);
    if (!keep) B.stop();
    return true;
  } catch (e) {
    surf.ready = null;
    surf.release();
    B.stop();
    return false;
  }
}

export async function heroBands(B, L, hero, x0, z0, size, n, parent) {
  try {
    if (!B || !hero.state || !parent.M2) return null;
    const cell = size / n,
      { hab0, act } = heroPlan(L, x0, z0, size, n, parent, hero.apply),
      tn = Math.ceil(n / 64),
      crop = heroCrop(parent, z0, size);
    const cost = [];
    let all = 0;
    for (let t = 0; t < tn; t++) {
      let c = 1;
      for (let i = 0; i < tn; i++) c += act[t * tn + i] * 8;
      cost.push(c);
      all += c;
    }
    const N = B.lanes.length,
      parts = [];
    let t0 = 0,
      acc = 0;
    for (let t = 0; t < tn; t++) {
      acc += cost[t];
      if (t === tn - 1 || (parts.length < N - 1 && acc >= (all * (parts.length + 1)) / N)) {
        parts.push([t0 * 64, Math.min(n, (t + 1) * 64)]);
        t0 = t + 1;
      }
    }
    const res = await Promise.all(
      parts.map(([j0, j1], p) => {
        const base = new Float64Array((j1 - j0) * n);
        let c = 0;
        for (let j = j0; j < j1; j++) {
          const z = z0 + (j + 0.5) * cell;
          for (let i = 0; i < n; i++) if (act[(j >> 6) * tn + (i >> 6)]) base[c++] = L.height(x0 + (i + 0.5) * cell, z);
        }
        return B.lanes[p].run('hero', { x0, z0, size, n, parent: crop, state: hero.state, hab0, act, j0, j1, base }, [
          base.buffer,
        ]);
      }),
    );
    const g = {
      x0,
      z0,
      size,
      n,
      cell,
      H: join(
        parts.map((p, i) => [p[0], res[i].H]),
        n,
        Float32Array,
      ),
    };
    for (const k of ['M0', 'M1', 'M2'])
      g[k] = join(
        parts.map((p, i) => [p[0], res[i][k]]),
        n,
        Uint8Array,
        4,
      );
    return g;
  } catch {
    return null;
  } finally {
    if (B) B.stop();
  }
}
