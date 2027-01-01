import { NEEDS, assemble, FACTORIES } from './gen/index.js';
import { codec, ahead } from '../core/codec.js';

const { unpackVerts, unpackIndex } = codec();

export const HOOKS = {};

const SUNS = {
  s2: [-0.5667193114228835, 0.3907310972669987, -0.7253677906337584],
  s8: [-0.743131892728585, 0.3583679577953351, -0.5650906094028034],
};
const BENCH = ['s2', 's5', 's8'],
  MACRO = ['s4', 's6', 's7'];
const STRIDE = 40;

function workerMain(NEEDS, assemble, F, codec) {
  self.onmessage = async ({ data }) => {
    try {
      const { base, blobs, opts, zurl } = data;
      globalThis.__wmBase = base;
      try {
        globalThis.WebGL2RenderingContext = undefined;
      } catch (e) {
        /* fixed */
      }
      globalThis.__wmBlobMap = blobs;
      globalThis.__wmImp = (u, from) => {
        const href = u instanceof URL ? u.href : new URL(u, from || base).href;
        if (href.startsWith(base)) {
          const rel = '/' + href.slice(base.length).split('?')[0].split('#')[0];
          if (blobs && blobs[rel]) return import(blobs[rel]);
        }
        return import(href);
      };
      try {
        const zm = await import(zurl || new URL('./fast/zstd.js', base).href);
        globalThis.__wmZstd = zm.zstdDecompress;
      } catch (e) {}
      const imp = (rel) => import(blobs && blobs['/' + rel] ? blobs['/' + rel] : new URL('./' + rel, base).href);
      const M = {};
      for (const k in NEEDS) M[k] = await imp(NEEDS[k]);
      M.codec = codec();
      const out = assemble(M, F, opts);
      const move = [];
      for (const g of out.groups) {
        for (const l of g.levels) move.push(l.z.bytes.buffer);
        move.push(g.base.buffer, g.ranges.buffer, g.info.buffer);
      }
      self.postMessage({ ok: true, out }, move);
    } catch (e) {
      self.postMessage({ ok: false, why: String((e && e.stack) || e) });
    }
  };
}

const HALVES = [
  ['watch', 'tools', 'barrel', 'loose-a', 'case'],
  ['train', 'loose-b', 'loose-c', 'loose-d', 'loose-e', 'punch', 'tray', 'jobtray', 'dish-l', 'dish-r', 'closed'],
];
let job = null;
function launch(opts = {}, split = false) {
  if (job) return job;
  if (!split || opts.only) return (job = one(opts));
  const J = HALVES.map((only) => one({ ...opts, only }));
  if (J.some((j) => !j)) return null;
  return (job = {
    t0: performance.now(),
    done: Promise.all(J.map((j) => j.done)).then((R) => {
      const bad = R.find((r) => !r.ok);
      if (bad) return bad;
      return {
        ok: true,
        out: {
          ...R[0].out,
          groups: R.flatMap((r) => r.out.groups),
          errs: R.flatMap((r) => r.out.errs),
          ms: Math.max(...R.map((r) => r.out.ms)),
        },
      };
    }),
  });
}
function one(opts = {}) {
  const G = globalThis;
  if (typeof Worker !== 'function' || !G.__wmBase || !G.__wmBlobMap) return null;
  try {
    const src = `(${workerMain})(${JSON.stringify(NEEDS)}, ${assemble}, {${Object.entries(FACTORIES)
      .map(([k, f]) => `${k}: ${f}`)
      .join(',\n')}}, ${codec});`;
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const w = new Worker(url, { type: 'module' });
    const J = { t0: performance.now() };
    J.done = new Promise((ok) => {
      const end = (v) => {
        clearTimeout(timer);
        w.terminate();
        URL.revokeObjectURL(url);
        ok(v);
      };
      const timer = setTimeout(() => end({ ok: false, why: 'timeout' }), opts.timeout || 30000);
      J.stop = () => end({ ok: false, why: 'stopped' });
      w.onmessage = (e) => end(e.data);
      w.onerror = (e) => {
        if (e.preventDefault) e.preventDefault();
        end({ ok: false, why: String(e.message) });
      };
      w.postMessage({
        base: G.__wmBase,
        blobs: G.__wmBlobMap,
        zurl: G.__wmZstdUrl || null,
        opts: { suns: opts.suns || SUNS, only: opts.only || null },
      });
    });
    return J;
  } catch (e) {
    return null;
  }
}

export function start(opts, split) {
  try {
    launch(opts || {}, split);
  } catch (e) {}
}

const idle = (why) => ({
  name: 'near',
  apply() {},
  stats: () => ({ tris: 0, baseTris: 0, gpuMB: 0, clusters: 0, off: why }),
  dispose() {},
});

export async function install(ctrl, api = {}) {
  try {
    return await setup(ctrl, api);
  } catch (e) {
    return idle(String((e && e.message) || e));
  }
}

async function setup(ctrl, api) {
  const opts = api.opts || {},
    V = api.vlod || ctrl.vlod;
  if (!V || !V.inner || !V.inner.D) return idle('no vlod');
  const I = V.inner,
    S = I.S,
    D = I.D,
    r = I.r || ctrl.renderer,
    gl = r.gl;
  const assets = new Map();
  for (const A of V.assets)
    if (A.desc && /^props-/.test(A.desc.id || '') && A.gpu && A.lists && !A.dead) assets.set(A.desc.id.slice(6), A);
  if (!assets.size) return idle('no props');
  const t0 = performance.now();
  const J = launch(opts);
  if (!J) return idle('no worker');
  const res = await J.done;
  job = null;
  if (!res || !res.ok) return idle((res && res.why) || 'failed');
  const waitMs = performance.now() - t0;
  const cfg = {
    tau: 0.5,
    reach: opts.reach ?? 10,
    budget: (opts.gpuMB ?? 36) * 1048576,
    film: opts.filmTris ?? 600000,
    most: opts.maxTris ?? 1500000,
    ...opts.tune,
  };
  const budget0 = cfg.budget,
    film0 = cfg.film;
  const st = {
    q: opts.q ?? 1,
    dead: false,
    frame: -1,
    tris: 0,
    base: 0,
    bytes: 0,
    peak: 0,
    uploads: 0,
    force: null,
    tick: 0,
    active: 0,
  };
  const proto = Object.getPrototypeOf(assets.values().next().value.gpu);
  let serial = 0;
  const pre = ahead();
  function upload(g, l) {
    const L = g.levels[l];
    r.state.bindVAO(null);
    const got = pre.take(g.id + l);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      got ? got.V : unpackVerts(L.z, new Uint32Array(L.nv * (STRIDE / 4))),
      gl.STATIC_DRAW,
    );
    const vao = gl.createVertexArray();
    r.state.bindVAO(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    const at = (loc, n, type, norm, off) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, type, norm, STRIDE, off);
    };
    at(0, 3, gl.FLOAT, false, 0);
    at(3, 2, gl.FLOAT, false, 12);
    at(4, 2, gl.FLOAT, false, 20);
    at(1, 4, gl.INT_2_10_10_10_REV, true, 28);
    at(2, 4, gl.UNSIGNED_BYTE, true, 32);
    at(5, 4, gl.UNSIGNED_BYTE, true, 36);
    const idx = got ? got.I : unpackIndex(L.z, L.wide ? new Uint32Array(L.ni) : new Uint16Array(L.ni));
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    r.state.bindVAO(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const src = g.A.gpu,
      m = Object.create(proto);
    const keys = ['positions', 'normals', 'tangents', 'uvs', 'uvs2', 'colors'];
    Object.assign(m, {
      gl,
      id: 9e6 + serial++,
      name: `near.${g.id}.${l}`,
      data: {},
      dynamic: false,
      vertexCount: L.nv,
      indexCount: L.ni,
      bounds: src.bounds,
      buffers: Object.fromEntries(
        keys.map((k, i) => [k, { buf: vb, loc: i, size: src.buffers[k] ? src.buffers[k].size : 3, type: 'packed' }]),
      ),
      attributes: new Set(keys),
      indexType: L.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      indexBuffer: ib,
      vao,
      instVAOs: new Map(),
      morph: null,
      drawRange: null,
      version: 0,
      vlod: true,
    });
    const bytes = L.bytes;
    st.bytes += bytes;
    st.uploads++;
    st.peak = Math.max(st.peak, st.bytes);
    return (g.gpu[l] = { m, vb, ib, vao, bytes, idx, used: st.tick, cut: null });
  }
  function evict(g, l) {
    const G = g.gpu[l];
    if (!G) return;
    dropCut(G);
    gl.deleteBuffer(G.vb);
    gl.deleteBuffer(G.ib);
    gl.deleteVertexArray(G.vao);
    st.bytes -= G.bytes;
    g.gpu[l] = null;
    g.key = '';
  }
  function dropCut(G) {
    if (G && G.cut) {
      gl.deleteBuffer(G.cut.buf);
      st.bytes -= G.cut.bytes;
      G.cut = null;
    }
  }
  let cutList = new Uint32Array(0);
  function cutOf(holder, mesh, src, ranges, n, pick, l) {
    let count = 0,
      first = -1,
      last = 0;
    for (let i = 0; i < n; i++)
      if (pick[i] === l) {
        const c = ranges[i * 6 + l * 2 + 1];
        if (!c) continue;
        if (first < 0) first = ranges[i * 6 + l * 2];
        last = ranges[i * 6 + l * 2] + c;
        count += c;
      }
    if (!count) return null;
    if (l < 2 && last - first === count) return D.over(mesh, null, first, count);
    let C = holder.cut;
    if (!C) {
      C = holder.cut = { buf: gl.createBuffer(), bytes: src.length * 4 };
      st.bytes += C.bytes;
      r.state.bindVAO(null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, C.buf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, C.bytes, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    }
    if (cutList.length < count) cutList = new Uint32Array(Math.ceil(count * 1.25));
    let at = 0;
    for (let i = 0; i < n; i++)
      if (pick[i] === l) {
        const a = ranges[i * 6 + l * 2],
          c = ranges[i * 6 + l * 2 + 1];
        if (c) {
          cutList.set(src.subarray(a, a + c), at);
          at += c;
        }
      }
    r.state.bindVAO(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, C.buf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cutList, gl.DYNAMIC_DRAW, 0, at);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    return D.over(mesh, C.buf, 0, at);
  }
  const groups = [],
    byMesh = new Map();
  for (const g of res.out.groups) {
    const A = assets.get(g.id);
    if (!A || A.lists[0] !== A.gpu || A.gpu.indexCount !== g.baseIdx) continue;
    Object.assign(g, {
      A,
      gpu: [null, null],
      use: [-1, -1],
      pick: new Uint8Array(g.n).fill(2),
      err: new Float32Array(g.n),
      key: '',
      draws: null,
      old: { cut: null },
      plans: new Map(),
      tris0: 0,
    });
    groups.push(g);
    byMesh.set(A.gpu, g);
    if (A.lists.length > 2) byMesh.set(A.lists[1], g);
  }
  if (!groups.length) return idle('props differ');
  const total = groups.reduce((s, g) => s + g.n, 0);
  const cuts = I.cuts || [];
  const cutAt = (t) => {
    for (const k of cuts) if (t < k.t1) return k;
    return cuts[cuts.length - 1];
  };
  const isMacro = (k) => !!k && (k.subject === 'macro' || MACRO.includes(k.id));
  const L2 = api.S || {};
  let shotNow = null;
  const tauNow = () => ((L2.lendTau && L2.lendTau[shotNow || 'free']) || cfg.tau) * Math.pow(cfg.reach, 1 - st.q);
  const lend = (here) => {
    if (here === shotNow) return;
    shotNow = here;
    const mb = L2.lendMB && L2.lendMB[here || 'free'];
    cfg.budget = mb ? mb * 1048576 : budget0;
    cfg.film = mb ? 1.5e6 : film0;
    st.frame = -1;
    if (st.bytes > cfg.budget) for (const g of groups) evict(g, 0);
  };
  const sel = I.sel;
  function sees(lens, x, y, z, rad) {
    const P = lens.planes;
    for (let k = 0; k < 20; k += 4) if (P[k] * x + P[k + 1] * y + P[k + 2] * z + P[k + 3] < -rad) return false;
    return true;
  }
  function foot(lens, f, i) {
    const x = f[i],
      y = f[i + 1],
      z = f[i + 2],
      rad = f[i + 3],
      E = lens.eye,
      W = lens.fwd;
    const d = Math.hypot(x - E[0], y - E[1], z - E[2]);
    const near = Math.max(d - rad * 0.6, 1);
    let mm = lens.ortho ? 1 / lens.ppu : near / lens.ppu;
    if (lens.blur && sel && sel.blurGain) {
      const zz = (x - E[0]) * W[0] + (y - E[1]) * W[1] + (z - E[2]) * W[2];
      mm *= sel.blurGain(lens.blur, zz, Math.min(rad, Math.max(0, zz - near)));
    }
    return mm;
  }
  const choose = (f, i, allowed) => (f[i + 5] <= allowed ? 2 : f[i + 4] <= allowed ? 1 : 0);
  const usable = (g) => {
    const A = g.A;
    return (
      !A.dead &&
      !A.idle &&
      !A.stale &&
      !A.outside &&
      A.level < A.lists.length - 1 &&
      (A.now === A.lists[0] || A.now === A.lists[1])
    );
  };
  function plan(k) {
    if (groups[0].plans.has(k.id)) return;
    const lenses = [];
    for (let i = 0; i < 5; i++) {
      const t = k.t0 + (k.t1 - k.t0) * (0.02 + (0.96 * i) / 4),
        c = I.camAt(t);
      const L = sel.lensOf(c, { height: S.view.height || 1080, grow: 0.03 });
      try {
        L.blur = I.blurOf(c, t);
      } catch (e) {
        L.blur = null;
      }
      lenses.push(L);
    }
    for (const g of groups) {
      const mm = new Float32Array(g.n).fill(Infinity);
      for (let i = 0; i < g.n; i++) {
        const f = g.info,
          o = i * 8;
        for (const L of lenses)
          if (sees(L, f[o], f[o + 1], f[o + 2], f[o + 3] * 1.05 + 1)) mm[i] = Math.min(mm[i], foot(L, f, o));
      }
      g.plans.set(k.id, mm);
    }
  }
  function frame() {
    st.frame = S.frame;
    st.tick++;
    st.tris = 0;
    st.base = 0;
    st.active = 0;
    st.seen = 0;
    for (const g of groups) g.on = false;
    if (!(st.q > 0) || !S.view) return;
    const k = cutAt(S.t);
    const here = L2.share ? L2.share() : I.pathShot ? I.pathShot() : null;
    st.frame = S.frame;
    if (isMacro(k)) return;
    if (here && !BENCH.includes(here)) return;
    if (V.cfg && (V.cfg.level != null || V.cfg.mode === 'full')) return;
    const lens = S.view.lens;
    if (here) plan(k);
    const live = [];
    for (const g of groups) {
      if (!g.A.outside) st.base += g.A.drawn || 0;
      if (!usable(g)) {
        if (!g.A.outside) st.tris += g.A.drawn || 0;
        continue;
      }
      live.push(g);
      if (here) g.err.set(g.plans.get(k.id));
      else
        for (let i = 0; i < g.n; i++) {
          const f = g.info,
            o = i * 8;
          g.err[i] = sees(lens, f[o], f[o + 1], f[o + 2], f[o + 3] * 1.05 + 1) ? foot(lens, f, o) : -1;
        }
    }
    let tau = tauNow();
    const cap = here ? cfg.film : cfg.most;
    const run = (t) => {
      let add = 0;
      for (const g of live)
        for (let i = 0; i < g.n; i++) {
          const e = g.err[i];
          let l;
          if (st.force != null) l = e > 0 ? st.force : 3;
          else if (e < 0) l = 3;
          else if (e === Infinity) l = 2;
          else l = choose(g.info, i * 8, e * t);
          g.pick[i] = l;
          if (l < 2) add += (g.ranges[i * 6 + l * 2 + 1] - g.ranges[i * 6 + 5]) / 3;
        }
      return add;
    };
    let add = run(tau);
    for (let i = 0; i < 12 && add > cap && st.force == null; i++) {
      tau *= 1.25;
      add = run(tau);
    }
    st.tau = tau;
    const size = (g, l) => g.levels[l].bytes;
    const cutSize = (g, l) => g.levels[l].ni * 4;
    let want = 0;
    const asks = [];
    for (const g of live) {
      let n0 = 0,
        need1 = false,
        need2 = false,
        urge = 0;
      const E = lens.eye,
        W = lens.fwd,
        f = g.info;
      for (let i = 0; i < g.n; i++) {
        const l = g.pick[i];
        if (l === 0) {
          const o = i * 8,
            x = f[o] - E[0],
            y = f[o + 1] - E[1],
            z = f[o + 2] - E[2],
            c = (x * W[0] + y * W[1] + z * W[2]) / (Math.hypot(x, y, z) || 1);
          n0++;
          urge = Math.max(urge, (f[o + 4] / g.err[i]) * Math.pow(Math.max(c, 0.01), 24));
        } else if (l === 1) need1 = true;
        else if (l === 2) need2 = true;
      }
      if (!n0 && !need1) continue;
      if (need2) want += g.base.length * 4;
      const mid = size(g, 1) + cutSize(g, 1);
      want += mid;
      if (n0)
        asks.push([g, urge * (g.gpu[0] ? 1.1 : 1), size(g, 0) + (n0 < g.n ? cutSize(g, 0) : 0) - (need1 ? 0 : mid)]);
    }
    asks.sort((x, y) => y[1] - x[1]);
    for (const [g, , c] of asks) {
      if (want + c <= cfg.budget) want += c;
      else for (let i = 0; i < g.n; i++) if (g.pick[i] === 0) g.pick[i] = 1;
    }
    for (const g of live) {
      let any = false;
      for (let i = 0; i < g.n; i++) {
        const l = g.pick[i];
        if (l < 2) {
          any = true;
          g.use[l] = st.tick;
        }
      }
      g.on = any;
    }
    const room = (bytes) => {
      if (st.bytes + bytes <= cfg.budget) return;
      const old = [];
      for (const g of groups)
        for (let l = 0; l < 2; l++) if (g.gpu[l] && g.use[l] < st.tick) old.push([g, l, g.gpu[l].used + l * 1e6]);
      old.sort((x, y) => x[2] - y[2]);
      for (const [g, l] of old) {
        if (st.bytes + bytes <= cfg.budget) break;
        evict(g, l);
      }
      if (st.bytes + bytes > cfg.budget)
        for (const g of groups)
          if (!g.on && g.old.cut) {
            dropCut(g.old);
            g.key = '';
          }
    };
    for (const g of live) {
      let key = '',
        need0 = false,
        need1 = false;
      for (let i = 0; i < g.n; i++) {
        const l = g.pick[i];
        key += l;
        if (l === 0) need0 = true;
        if (l === 1) need1 = true;
      }
      for (let i = 0; i < g.n; i++) if (g.err[i] > 0 && g.err[i] < Infinity) st.seen += g.ranges[i * 6 + 5] / 3;
      if (!g.on) {
        st.tris += g.A.drawn || 0;
        continue;
      }
      for (let l = 0; l < 2; l++)
        if (l ? need1 : need0) {
          if (!g.gpu[l]) {
            room(size(g, l));
            upload(g, l);
          }
          g.gpu[l].used = st.tick;
        }
      if (key !== g.key) {
        room(
          g.base.length * 4 +
            (need0 && !g.gpu[0].cut ? g.levels[0].ni * 4 : 0) +
            (need1 && !g.gpu[1].cut ? g.levels[1].ni * 4 : 0),
        );
        g.key = key;
        g.draws = [];
        g.tris0 = 0;
        for (let l = 0; l < 2; l++)
          if (l ? need1 : need0) {
            const G = g.gpu[l],
              m = cutOf(G, G.m, G.idx, g.ranges, g.n, g.pick, l);
            if (m) g.draws.push(m);
          }
        const m = cutOf(g.old, g.A.gpu, g.base, g.ranges, g.n, g.pick, 2);
        if (m) g.draws.push(m);
        for (const d of g.draws) g.tris0 += d.indexCount / 3;
      }
      for (let i = 0; i < g.n; i++) if (g.pick[i] < 2) st.active++;
      st.tris += g.tris0;
    }
    st.peak = Math.max(st.peak, st.bytes);
    if (cutList.length) cutList = new Uint32Array(0);
    r.state.reset();
  }
  const draw0 = D.draw;
  const draw = function (next, self, it, m, mat, pass, lis, morph) {
    if (st.dead || pass === 'shadow' || !(st.q > 0)) return draw0.call(this, next, self, it, m, mat, pass, lis, morph);
    const g = byMesh.get(m);
    if (!g) return draw0.call(this, next, self, it, m, mat, pass, lis, morph);
    if (st.frame !== S.frame) {
      try {
        frame();
      } catch (e) {
        st.dead = true;
        st.why = String(e && e.message);
        r.state.reset();
        return draw0.call(this, next, self, it, m, mat, pass, lis, morph);
      }
    }
    if (!g.on || m !== g.A.now) return draw0.call(this, next, self, it, m, mat, pass, lis, morph);
    if (S.stats) {
      S.stats[pass] = (S.stats[pass] || 0) + g.tris0 - m.indexCount / 3;
      S.stats.draws += g.draws.length - 1;
    }
    let out;
    for (const d of g.draws) out = draw0.call(this, next, self, it, d, mat, pass, lis, null);
    return out;
  };
  D.draw = draw;
  let preFor = null,
    preTimer = 0;
  const prepare = (here) => {
    const at = cuts.findIndex((k) => k.id === here);
    if (at < 0 || !(st.q > 0) || st.force != null) return;
    let k = null;
    for (let i = 1; i < cuts.length && !k; i++)
      if (BENCH.includes(cuts[(at + i) % cuts.length].id)) k = cuts[(at + i) % cuts.length];
    if (!k || !S.view) return;
    plan(k);
    const mb = L2.lendMB && L2.lendMB[k.id],
      room = mb ? mb * 1048576 : budget0,
      tau = ((L2.lendTau && L2.lendTau[k.id]) || cfg.tau) * Math.pow(cfg.reach, 1 - st.q);
    const asks = [];
    for (const g of groups) {
      const mm = g.plans.get(k.id);
      let l0 = 2,
        urge = 0;
      for (let i = 0; i < g.n; i++) {
        if (mm[i] === Infinity) continue;
        const l = choose(g.info, i * 8, mm[i] * tau);
        if (l < l0) l0 = l;
        urge = Math.max(urge, g.info[i * 8 + 4] / mm[i]);
      }
      if (l0 < 2) asks.push({ g, l: l0, urge });
    }
    asks.sort((a, b) => a.l - b.l || b.urge - a.urge);
    const jobs = [];
    let used = 0;
    for (let { g, l } of asks) {
      if (l === 0 && used + g.levels[0].bytes > room) l = 1;
      const L = g.levels[l];
      used += L.bytes;
      if (used > room) break;
      if (!g.gpu[l])
        jobs.push({
          id: g.id + l,
          mesh: true,
          S: L.z.bytes.slice(),
          split: L.z.split,
          n: L.nv,
          W: STRIDE / 4,
          m: L.ni,
          wide: L.wide,
        });
    }
    pre.ask(jobs);
  };
  const follow = (here) => {
    clearTimeout(preTimer);
    preFor = here;
    if (!here) {
      pre.stop();
      return;
    }
    const k = cuts.find((q) => q.id === here);
    if (!k) {
      pre.clear();
      return;
    }
    const wait = () => {
      if (st.dead || preFor !== here) return;
      pre.clear();
      if (S.t < k.t0 + (k.t1 - k.t0) * 0.4 || S.t >= k.t1) {
        preTimer = setTimeout(wait, 250);
        return;
      }
      try {
        prepare(here);
      } catch (e) {
        pre.clear();
      }
    };
    preTimer = setTimeout(wait, 250);
  };
  return {
    name: 'near',
    share(here) {
      if (!st.dead) {
        for (const g of groups) g.on = false;
        if (here !== shotNow) follow(here);
        lend(here);
      }
    },
    apply(q) {
      q = +q;
      st.q = Number.isFinite(q) ? Math.max(-1, Math.min(1, q)) : 0;
      st.frame = -1;
      if (!(st.q > 0)) {
        st.tris = st.base = 0;
        st.active = 0;
      }
    },
    stats() {
      let tris = st.tris,
        base = st.base;
      if (!(st.q > 0) || st.dead || st.frame !== S.frame) {
        tris = base = 0;
        for (const g of groups) if (!g.A.outside) base += g.A.drawn || 0;
        tris = base;
      }
      return {
        tris,
        baseTris: base,
        gpuMB: +(st.bytes / 1048576).toFixed(1),
        clusters: total,
        refined: st.q > 0 && st.frame === S.frame ? st.active : 0,
        inViewBase: st.q > 0 && st.frame === S.frame ? st.seen : 0,
        q: st.q,
        ...(st.dead ? { off: st.why } : {}),
      };
    },
    dispose() {
      st.dead = true;
      clearTimeout(preTimer);
      pre.stop();
      if (D.draw === draw) D.draw = draw0;
      for (const g of groups) {
        evict(g, 0);
        evict(g, 1);
        dropCut(g.old);
        g.levels = null;
        g.base = null;
      }
      groups.length = 0;
      byMesh.clear();
    },
    info: {
      waitMs: Math.round(waitMs),
      buildMs: res.out.ms,
      faults: res.out.errs.slice(0, 5),
      groups: groups.map((g) => ({
        id: g.id,
        clusters: g.n,
        tris: g.tris,
        mb: g.levels.map((l) => +(l.z.bytes.byteLength / 1048576).toFixed(2)),
      })),
    },
    debug: { st, cfg, groups },
  };
}
