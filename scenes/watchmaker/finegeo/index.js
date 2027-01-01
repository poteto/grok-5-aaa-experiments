import { installClusters } from './core/runtime.js';
import { TUNING } from './tuning.js';

const mapLog = (q, a, b) => a * Math.pow(b / a, Math.min(1, Math.max(0, q)));
const breathe = (ms = 0) => new Promise((r) => setTimeout(r, ms));

export async function install(ctrl, options, job, parts, query) {
  const vl = ctrl.vlod;
  if (!vl || !vl.register) return;
  const t0 = performance.now();
  const later = job && job.begin ? job : null;
  const S = {
    rest: ['s4', 's6', 's7'],
    q: {},
    gain: {},
    missed: [],
    uploads: 0,
    tuning: TUNING,
    poolMB: +(query.get('fgpool') || 0) || TUNING.poolMB,
    maxTris: TUNING.maxTris,
    wideTris: TUNING.wideTris,
    freeTris: TUNING.freeTris,
    wideTau: TUNING.wideTau,
    lendMB: TUNING.lendMB,
    lendTau: TUNING.lendTau,
    matTau: TUNING.matTau,
  };
  const tune = (f) => ({ ...TUNING.default, ...(TUNING[f] || {}) });
  S.tau = (f) => {
    const q = S.q[f] ?? S.q.all ?? 1;
    if (S.force != null) return S.force;
    if (q <= 0.001) return Infinity;
    const T = tune(f);
    return mapLog(q, T.tau0, T.tau1);
  };
  S.reach = (f) => {
    const q = S.q[f] ?? 1;
    if (S.force != null) return Infinity;
    const T = tune(f);
    return mapLog(q, T.reach0, T.reach1);
  };
  const api = { S, imp: (rel) => globalThis.__wmImp('./' + rel), vlod: vl, opts: options, query };
  const fixed = query.get('q') !== null && isFinite(+query.get('q')) ? +query.get('q') : null;
  const consumers = [],
    installed = [],
    slots = new Map();
  let C = { live: [], bytes: 0 },
    dead = false;
  const slot = (n, h) => {
    let s = slots.get(n);
    if (!s) {
      const T = tune(n),
        own = TUNING[n] || {};
      s = { n, q: fixed ?? 1, put: null, wait: false };
      s.c = {
        name: 'geo.' + n,
        kind: 'geometry',
        cost: own.cost || (h && h.cost) || T.cost,
        weight: own.weight || (h && h.weight) || T.weight,
        min: 0,
        max: 1,
        apply(q) {
          s.q = q;
          if (s.put && !s.wait) s.put(q);
        },
      };
      slots.set(n, s);
      consumers.push(s.c);
    }
    return s;
  };
  const attach = (n, put, h) => {
    const s = slot(n, h);
    s.put = put;
    s.wait = !!(later && F.budget && F.budget.midShot && F.budget.midShot(n));
    put(s.wait ? 0 : s.q);
  };
  let turn = Promise.resolve();
  const spaced = (fn) => {
    if (!later) return fn();
    const t = turn.then(() => breathe(60)).then(fn);
    turn = t.catch(() => {});
    return t;
  };
  api.spaced = spaced;
  const part = async (p) => {
    try {
      const h = await (p.start ? p.install(ctrl, api) : spaced(() => p.install(ctrl, api)));
      if (!h) return;
      if (dead) {
        if (h.dispose) h.dispose();
        return;
      }
      installed.push(h);
      if (sharedN >= 0) S.share();
      if (h.ready) await h.ready();
      if (!dead) attach(h.name || 'part', (q) => h.apply(q), h);
    } catch (e) {
      console.warn('[finegeo] part: ' + ((e && e.message) || e));
    }
  };
  const clusters = async (j) => {
    const built = await j;
    if (dead) return;
    if (built && built.nodes) {
      for (const n of built.nodes) S.gain[n.fam] = tune(n.fam).gain || 1;
      C = await installClusters(ctrl, built, S);
      if (dead) {
        C.dispose();
        return;
      }
      for (const f of new Set(C.live.map((a) => a.N.fam)))
        attach(f, (q) => {
          S.q[f] = q;
        });
    } else if (built && built.error) console.warn('[finegeo] ' + built.error);
    F.C = C;
    F.live = C.live;
    F.reports = built && built.reports;
    F.genMs = built && built.genMs;
    F.wallMs = built && built.wallMs;
  };
  let shared,
    sharedN = -1;
  S.share = () => {
    const here = (vl.inner.pathShot && vl.inner.pathShot()) || null,
      n = installed.length;
    if (here === shared && n === sharedN) return here;
    shared = here;
    sharedN = n;
    for (const h of installed)
      if (h.share)
        try {
          h.share(here);
        } catch (e) {
          console.warn('[finegeo] share: ' + e.message);
        }
    return here;
  };
  const F = {
    S,
    api,
    consumers,
    reports: null,
    genMs: 0,
    wallMs: 0,
    waitMs: 0,
    live: C.live,
    C,
    parts: installed,
    ready: null,
    done: false,
    apply(q) {
      for (const s of slots.values()) s.wait = false;
      for (const c of consumers) c.apply(q);
    },
    lacking(ms) {
      let s = 0;
      for (const x of slots.values()) if (!x.put || x.wait) s += ms(x.n) || 0;
      return s;
    },
    admit() {
      for (const s of slots.values())
        if (s.wait) {
          s.wait = false;
          s.put(s.q);
        }
    },
    stats() {
      const o = {
        tris: 0,
        baseTris: 0,
        fine: 0,
        gpuMB: C.bytes / 1e6,
        clusters: 0,
        fams: {},
        missed: S.missed,
        uploads: S.uploads,
        cpuMB: (C.cpuBytes || 0) / 1e6,
        fit: S.fit,
        pool: C.pool ? { used: C.pool.used / C.pool.cap, sentMB: C.pool.sent / 1e6, evicted: C.pool.evicted } : null,
      };
      for (const a of C.live) {
        const f = (o.fams[a.N.fam] ||= { tris: 0, fine: 0, replaced: 0, hist: [0, 0, 0, 0] });
        f.tris += a.tris;
        f.fine += a.fine;
        f.replaced += a.baseT;
        o.tris += a.tris;
        o.fine += a.fine;
        o.baseTris += a.baseT;
        o.clusters += a.N.count;
        if (a.on) a.hist.forEach((h, i) => (f.hist[i] += h));
      }
      for (const h of installed) {
        const s = (h.stats && h.stats()) || {};
        o.fams[h.name || 'part'] = s;
        o.tris += s.tris || 0;
        o.gpuMB += s.gpuMB || 0;
        o.clusters += s.clusters || 0;
      }
      return o;
    },
  };
  if (later) {
    for (const f of later.fams) {
      S.q[f] = 0;
      slot(f);
    }
    for (const p of parts) slot(p.id);
  } else {
    const pending = parts.map(part);
    await clusters(job);
    await Promise.all(pending);
    F.done = true;
    F.ready = Promise.resolve();
  }
  let building = null;
  if (later) {
    const kick = () => {
      if (!dead)
        for (const p of parts)
          if (p.start)
            try {
              p.start(options, true);
            } catch (e) {}
    };
    let open;
    const gate = new Promise((ok) => (open = ok));
    const set = (
      later.patience > 0
        ? later.begin().then(async (b) => {
            await gate;
            kick();
            return clusters(b);
          })
        : breathe(30).then(() => clusters(later.begin()))
    ).catch((e) => console.warn('[finegeo] ' + e.message));
    F.join = async () => {
      open();
      if (later.patience > 0) await Promise.race([set, breathe(later.patience)]);
    };
    building = gate
      .then(() => breathe(30))
      .then(() => {
        if (dead) return null;
        kick();
        return Promise.all([set, ...parts.map(part)]).then(() => {
          F.done = true;
          F.readyMs = performance.now() - t0;
        });
      });
  }
  F.waitMs = performance.now() - t0;
  ctrl.finegeo = globalThis.__finegeo = F;
  try {
    const m = await import('./control.js');
    F.budget = await m.install(ctrl, options, F, query);
  } catch (e) {
    console.warn('[finegeo] control: ' + ((e && e.message) || e));
  }
  const probe = async () => {
    if (F.late) F.late();
    if (F.budget && F.budget.probe && !options.capture) await F.budget.probe();
  };
  if (ctrl.finetex || !globalThis.__ft) await probe();
  else {
    const r = ctrl.renderer,
      r0 = r.renderV2;
    let once = false;
    const go = () => {
      if (once || dead) return;
      once = true;
      if (r.renderV2 === mine) r.renderV2 = r0;
      if (F.late) F.late();
    };
    const mine = function (...a) {
      go();
      return r0.apply(this, a);
    };
    r.renderV2 = mine;
    (async () => {
      for (let i = 0; i < 200 && !ctrl.finetex && !once && !dead; i++) await breathe(25);
      if (!once && !dead) {
        once = true;
        if (r.renderV2 === mine) r.renderV2 = r0;
        await probe();
      }
    })();
  }
  if (later) {
    F.ready = building;
    await F.join();
  }
  const d0 = ctrl.dispose;
  ctrl.dispose = function (...a) {
    dead = true;
    try {
      if (F.budget && F.budget.dispose) F.budget.dispose();
      for (const h of installed) h.dispose && h.dispose();
      vl.clear('fine');
      if (C.dispose) C.dispose();
    } catch (e) {
      /* gone */
    }
    if (globalThis.__finegeo === F) globalThis.__finegeo = null;
    return d0.apply(this, a);
  };
  return F;
}
