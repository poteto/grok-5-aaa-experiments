import { createBuffer } from '../../engine/gpu.js';
import { mergedTune } from '../../core/teams.js';
import { MAT, IDENT, rasterHeights } from '../geo.js';
import { LAYOUT } from '../layout.js';
import { TRANSPORT_KNOBS, MAXW, MAXO, F_WIN, F_OCC, FIELD_VECS } from '../../teams/lighting/transport.js';
import { TRANSPORT_ON } from './light-transport.wgsl.js';

const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lum3 = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const sat = (x) => Math.min(1, Math.max(0, +x || 0));
const xf3 = (T, p) => [
  T[0] * p[0] + T[1] * p[1] + T[2] * p[2] + T[3],
  T[4] * p[0] + T[5] * p[1] + T[6] * p[2] + T[7],
  T[8] * p[0] + T[9] * p[1] + T[10] * p[2] + T[11],
];
const hash3 = (p) => {
  let h =
    Math.imul(Math.round(p[0] * 2), 0x85ebca6b) ^
    Math.imul(Math.round(p[1] * 2) + 101, 0xc2b2ae35) ^
    Math.imul(Math.round(p[2] * 2) + 7, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 8) / 16777216;
};
const OPTIC = 3.4;

function pieces(g) {
  let any = false;
  for (let v = 0, o = 24; v < g.nv; v++, o += 32)
    if ((g.b[o] & 31) === MAT.WINDOW) {
      any = true;
      break;
    }
  if (!any) return null;
  const par = [],
    pos = [],
    weld = new Map(),
    tri = [];
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  const id = (v) => {
    const x = g.f[v * 8],
      y = g.f[v * 8 + 1],
      z = g.f[v * 8 + 2],
      k = Math.round(x * 50) + ',' + Math.round(y * 50) + ',' + Math.round(z * 50);
    let r = weld.get(k);
    if (r === undefined) {
      r = par.length;
      weld.set(k, r);
      par.push(r);
      pos.push([x, y, z]);
    }
    return r;
  };
  for (let t = 0; t < g.ni; t += 3) {
    const a = g.idx[t];
    if ((g.b[a * 32 + 24] & 31) !== MAT.WINDOW) continue;
    const A = id(a),
      B = id(g.idx[t + 1]),
      C = id(g.idx[t + 2]);
    par[find(B)] = find(A);
    par[find(C)] = find(A);
    tri.push(A, B, C);
  }
  const comp = new Map();
  for (let t = 0; t < tri.length; t += 3) {
    const r = find(tri[t]),
      a = pos[tri[t]],
      b = pos[tri[t + 1]],
      c = pos[tri[t + 2]];
    let o = comp.get(r);
    if (!o) comp.set(r, (o = { lo: [...a], hi: [...a], area: 0 }));
    for (const p of [a, b, c])
      for (let k = 0; k < 3; k++) {
        if (p[k] < o.lo[k]) o.lo[k] = p[k];
        if (p[k] > o.hi[k]) o.hi[k] = p[k];
      }
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    o.area += 0.5 * Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]);
  }
  return [...comp.values()];
}
function worldBox(T, lo, hi) {
  const L = [1e9, 1e9, 1e9],
    H = [-1e9, -1e9, -1e9];
  for (let i = 0; i < 8; i++) {
    const p = xf3(T, [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]);
    for (let k = 0; k < 3; k++) {
      L[k] = Math.min(L[k], p[k]);
      H[k] = Math.max(H[k], p[k]);
    }
  }
  return [L, H];
}

export function findOpenings(world, lamp) {
  const parts = [];
  let reach = OPTIC;
  for (const m of world.meshes || []) {
    const P = pieces(m.geo);
    if (!P) continue;
    const n = m.inst ? Math.min(m.inst.length / 16, 2000) : 1;
    for (let q = 0; q < n; q++) {
      const T = m.inst && m.inst.subarray(q * 16, q * 16 + 16);
      for (const o of P) {
        const [lo, hi] = T ? worldBox(T, o.lo, o.hi) : [o.lo, o.hi];
        const c = lo.map((x, k) => (x + hi[k]) / 2),
          r = d3(c, lamp);
        if (T && T[15] !== 0) {
          reach = Math.max(reach, r + d3(lo, hi) / 2 + 0.2);
          continue;
        }
        if (r < OPTIC || d3(c, LAYOUT.lamp) < OPTIC) continue;
        parts.push({ lo, hi, area: o.area });
      }
    }
  }
  parts.sort((a, b) => a.lo[0] - b.lo[0] || a.lo[1] - b.lo[1] || a.lo[2] - b.lo[2]);
  const all = [];
  for (const p of parts) {
    let cur = p;
    for (let i = all.length - 1; i >= 0 && all.length < 1500; i--) {
      const o = all[i];
      if (![0, 1, 2].every((k) => cur.lo[k] < o.hi[k] + 0.35 && cur.hi[k] > o.lo[k] - 0.35)) continue;
      const lo = o.lo.map((x, k) => Math.min(x, cur.lo[k])),
        hi = o.hi.map((x, k) => Math.max(x, cur.hi[k]));
      if (lo.some((x, k) => hi[k] - x > 6)) continue;
      all.splice(i, 1);
      cur = { lo, hi, area: o.area + cur.area };
      i = all.length;
    }
    all.push(cur);
  }
  for (const o of all) {
    o.c = o.lo.map((x, k) => (x + o.hi[k]) / 2);
    o.h = hash3(o.c);
  }
  const left = all,
    gap = all.map(() => 1e9),
    list = [];
  let i = 0,
    best = -1;
  left.forEach((o, j) => {
    const s = (0.5 + o.h) * Math.sqrt(o.area + 0.1);
    if (s > best) {
      best = s;
      i = j;
    }
  });
  while (left.length && list.length < MAXW) {
    const o = left.splice(i, 1)[0];
    gap.splice(i, 1);
    o.rank = list.length;
    list.push(o);
    best = -1;
    i = 0;
    for (let j = 0; j < left.length; j++) {
      gap[j] = Math.min(gap[j], d3(left[j].c, o.c));
      const s = Math.min(gap[j], 40) * (0.6 + 0.8 * left[j].h) * (0.8 + 0.2 * Math.min(left[j].area, 3));
      if (s > best) {
        best = s;
        i = j;
      }
    }
  }
  for (const o of list) {
    const j = o.rank,
      b = (0.41 + j * 0.618034) % 1,
      w = (0.23 + j * 0.754878) % 1;
    o.gain = 0.55 + 0.75 * b;
    const t = sat(0.6 * w + 0.45 * b),
      col = [1, 0.73 + 0.14 * t, 0.48 + 0.24 * t],
      l = lum3(col);
    o.col = col.map((x) => x / l);
  }
  return { list, all: [...list, ...left], total: list.length + left.length, reach: Math.min(reach, 12) };
}
function openingFor(O, pos, max = 3.5) {
  let best = null,
    bd = max;
  for (const o of O.all) {
    const e = Math.hypot(
      Math.max(o.lo[0] - pos[0], 0, pos[0] - o.hi[0]),
      Math.max(o.lo[1] - pos[1], 0, pos[1] - o.hi[1]),
      Math.max(o.lo[2] - pos[2], 0, pos[2] - o.hi[2]),
    );
    if (e < bd) {
      bd = e;
      best = o;
    }
  }
  return best;
}
export function windowPlan(O, src, k) {
  const on = sat(k.sparseWindows),
    vary = sat(k.windowVary),
    share = sat(k.windowsLit);
  if (on <= 0 || !O.total) return { n: 0, lights: src.map((s) => s.l), active: false };
  const n = Math.min(MAXW, share > 0 ? Math.max(1, Math.round(share * O.total)) : 0),
    gain = (o) => 1 + (o.gain - 1) * vary;
  const lights = [];
  for (const { l, win } of src) {
    if (!win) {
      lights.push(l);
      continue;
    }
    const g = 1 - on + on * (win.rank < n ? gain(win) : 0);
    if (g < 0.01) continue;
    const s = lum3(l.color),
      w = win.col ? vary * on : 0;
    lights.push({
      ...l,
      power: l.power * g,
      color: w ? l.color.map((x, i) => x + (win.col[i] * s - x) * w) : l.color,
      dir: [l.dir[0], l.dir[1], l.dir[2], (l.dir[3] > 0.5 ? 4 : 2) + w],
    });
  }
  return { n, lights, active: true, gain, vary };
}

function localBox(m) {
  const v = m.verts,
    n = m.count,
    st = Math.max(1, Math.floor(n / 2000)),
    L = [1e9, 1e9, 1e9],
    H = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i += st)
    for (let k = 0; k < 3; k++) {
      const x = v[i * 8 + k];
      if (x < L[k]) L[k] = x;
      if (x > H[k]) H[k] = x;
    }
  return [L, H];
}
function fitCapsule([lo, hi]) {
  const c = lo.map((x, k) => (x + hi[k]) / 2),
    e = lo.map((x, k) => Math.max(0, (hi[k] - x) / 2));
  const ax = [0, 1, 2].sort((i, j) => e[j] - e[i]);
  const r = Math.max(0.02, Math.min(e[ax[1]], 0.5 * (e[ax[1]] + e[ax[2]]) + 0.15 * e[ax[1]]) * 0.9),
    h = Math.max(0, e[ax[0]] - r);
  const a = [...c],
    b = [...c];
  a[ax[0]] -= h;
  b[ax[0]] += h;
  return [{ a, b, r }];
}

const THIN = new Set([MAT.GRASS, MAT.ROPE, MAT.WEED, MAT.GLASS, MAT.LENS]);
function voxelJobs(d, world) {
  const made = [],
    mk = (a) => {
      const b = createBuffer(d, a, GPUBufferUsage.STORAGE);
      made.push(b);
      return b;
    };
  let nI = 1;
  const use = [];
  for (const m of world.meshes) {
    const g = m.geo;
    if (!g.ni || !g.nv) continue;
    let thin = 0,
      seen = 0;
    const st = Math.max(1, (g.nv / 2000) | 0);
    for (let v = 0; v < g.nv; v += st) {
      seen++;
      if (THIN.has(g.b[v * 32 + 24] & 31)) thin++;
    }
    if (thin > seen / 2) continue;
    if (m.inst) {
      let spin = false;
      for (let i = 15; i < m.inst.length; i += 16)
        if (m.inst[i] !== 0) {
          spin = true;
          break;
        }
      if (spin) continue;
      nI += m.inst.length / 16;
    }
    use.push(m);
  }
  const inst = new Float32Array(nI * 16);
  inst.set([...IDENT, -1, -1, 0, 0]);
  const vox = [];
  let ii = 1;
  for (const m of use) {
    const g = m.geo,
      page = { vb: mk(g.b.subarray(0, g.nv * 32)), ib: mk(g.idx.subarray(0, g.ni)) };
    if (!m.inst) {
      vox.push({ page, first: 0, count: g.ni, base: 0, inst: 0, n: 1, size: 1e9 });
      continue;
    }
    const [lo, hi] = g.bounds(),
      n = m.inst.length / 16,
      T = m.inst;
    let s = 0;
    for (let i = 0; i < n; i++)
      s = Math.max(
        s,
        Math.hypot(T[i * 16], T[i * 16 + 4], T[i * 16 + 8]),
        Math.hypot(T[i * 16 + 1], T[i * 16 + 5], T[i * 16 + 9]),
      );
    inst.set(T, ii * 16);
    vox.push({
      page,
      first: 0,
      count: g.ni,
      base: 0,
      inst: ii,
      n,
      size: s * Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]),
    });
    ii += n;
  }
  return { vox, instBuf: mk(inst), free: () => made.forEach((b) => b.destroy()) };
}

export function attachTransport(ctx, gi, { lights, lamp }) {
  const E = ctx.engine,
    d = ctx.device,
    S = ctx.services.station;
  if (!S || !E?.renderShadows) return;
  const look = S.look,
    K = (n) => look[n] ?? TRANSPORT_KNOBS[n];
  const on = TRANSPORT_ON,
    U = new Float32Array(FIELD_VECS * 4);
  let F = null;
  const authored = S.world?.lights || [];
  const O = findOpenings(on ? S.world || {} : {}, lamp);
  const src = lights.map((l, i) => ({
    l,
    win:
      openingFor(O, l.pos) ||
      (lights.length >= authored.length && authored[i] && d3(authored[i].pos, l.pos) < 4
        ? openingFor(O, authored[i].pos)
        : null),
  }));
  const knobs = () => ({ sparseWindows: K('sparseWindows'), windowVary: K('windowVary'), windowsLit: K('windowsLit') });
  const base = { ...TRANSPORT_KNOBS, ...mergedTune().station, ...(ctx.options?.surfaceLook || {}) };
  if (on) gi.lights = windowPlan(O, src, base).lights;
  const live = S.surface?.liveLights || lights;
  const api = {
    rebakes: 0,
    busy: false,
    occluders: [],
    get openings() {
      return O.total;
    },
    windowsLit: O.total,
  };
  ctx.services.transport = gi.transport = api;
  let sigW = '',
    occN = 0;
  function syncWindows() {
    const k = knobs(),
      s = `${k.sparseWindows},${k.windowVary},${k.windowsLit}`;
    if (s === sigW) return;
    sigW = s;
    const plan = windowPlan(O, src, k);
    U.set([plan.n, 0, occN, plan.active ? 1 : 0, lamp[0], lamp[1], lamp[2], O.reach], 0);
    for (let i = 0; i < plan.n; i++) {
      const o = O.list[i],
        p = 0.12;
      U.set(
        [
          o.lo[0] - p,
          o.lo[1] - p,
          o.lo[2] - p,
          plan.gain(o),
          o.hi[0] + p,
          o.hi[1] + p,
          o.hi[2] + p,
          0,
          ...o.col,
          plan.vary,
        ],
        (F_WIN + i * 3) * 4,
      );
    }
    F.write('lighting', U.subarray(0, (F_WIN + plan.n * 3) * 4), 0);
    live.length = 0;
    for (const l of plan.lights) live.push(l);
    api.windowsLit = plan.active ? plan.n : O.total;
  }
  api.addOccluder = (o) => {
    const q = { strength: 1, shadow: true, enabled: true, ...o };
    q.remove = () => {
      const i = api.occluders.indexOf(q);
      if (i >= 0) api.occluders.splice(i, 1);
    };
    api.occluders.push(q);
    return q;
  };
  api.attach = (mesh, spec = true) => {
    mesh.contact = spec;
    return mesh;
  };
  const fits = new WeakMap();
  function syncOccluders(fr) {
    const D = E.dynamic,
      list = D?.list || [];
    if (!occN && !api.occluders.length && !list.length) return;
    const out = [],
      auto = K('dynContactAuto') > 0.5;
    if (K('dynContact') > 0) {
      for (const m of list) {
        const spec = m.contact ?? (auto && m.shadow);
        if (!spec || !D.on(m)) continue;
        let f = fits.get(m);
        if (!f || m._dirty) {
          const box = localBox(m);
          f = { box, caps: fitCapsule(box) };
          fits.set(m, f);
        }
        const T = m.matrix,
          sc = (Math.hypot(T[0], T[4], T[8]) + Math.hypot(T[1], T[5], T[9]) + Math.hypot(T[2], T[6], T[10])) / 3;
        const custom = Array.isArray(spec),
          k = typeof spec === 'number' ? spec : 1,
          [lo, hi] = worldBox(T, ...f.box);
        for (const q of custom ? spec : f.caps)
          out.push({
            a: xf3(T, q.a || q.c),
            b: xf3(T, q.b || q.a || q.c),
            r: q.r * sc,
            k,
            half: custom ? null : lo.map((x, i) => (hi[i] - x) / 2 + 0.05),
          });
      }
      for (const o of api.occluders) {
        o.update?.(fr.t, o, fr);
        if (o.enabled === false || !(o.r > 0)) continue;
        const a = o.a || o.c;
        out.push({
          a,
          b: o.b || a,
          r: o.r,
          k: (o.shadow ? -1 : 1) * Math.max(0.001, o.strength ?? 1),
          half: o.half || null,
        });
      }
    }
    if (!out.length && !occN) return;
    let use = out;
    if (use.length > MAXO)
      use = out
        .map((q, i) => [q, i])
        .sort((x, y) => y[0].r - x[0].r || x[1] - y[1])
        .slice(0, MAXO)
        .map((x) => x[0]);
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    let cast = 0;
    use.forEach((q, i) => {
      const h = q.half || [0, 0, 0];
      if (q.k < 0) cast = 1;
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], Math.min(q.a[k], q.b[k]) - 8 * q.r);
        hi[k] = Math.max(hi[k], Math.max(q.a[k], q.b[k]) + 8 * q.r);
      }
      U.set([...q.a, q.r, ...q.b, q.k, ...h, 0], (F_OCC + i * 3) * 4);
    });
    occN = use.length;
    U[2] = occN;
    if (occN) {
      U.set([...lo, cast, ...hi, 0], 8);
      F.write('lighting', U.subarray(F_OCC * 4, (F_OCC + occN * 3) * 4), F_OCC * 16);
    }
    F.write('lighting', U.subarray(0, 16), 0);
  }
  let pending = null,
    job = null,
    building = 0,
    chain = Promise.resolve(),
    legacy = null,
    sig = null,
    seen = null,
    still = 0,
    age = 0,
    envN = 0,
    hooked = false;
  const skyBusy = () => E.modules.some((m) => m.busy && m.renderEnv);
  const signature = (fr) => {
    const f = fr.frame.views;
    return { dir: Array.from(f.keyDir.slice(0, 3)), col: Array.from(f.keyColor), env: envN };
  };
  const differs = (a, b) =>
    a.env !== b.env ||
    a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1] + a.dir[2] * b.dir[2] < 0.9995 ||
    a.col.some((x, i) => Math.abs(x - b.col[i]) > 0.05 * Math.max(Math.abs(x), Math.abs(b.col[i]), 0.05));
  const free = (b) => d.queue.onSubmittedWorkDone().then(() => b.forEach((x) => x.destroy()));
  const flag = () => {
    api.busy = !!(pending || job || building);
  };
  const drop = () => {
    if (!job) return [];
    const j = job;
    job = null;
    free(j.bufs);
    return j.waits;
  };
  gi.onBake = (o) => {
    if (!o.keep && job && !o.own) {
      const w = drop();
      if (w.length) queue({}, w);
    }
  };
  function shadows(o, geo) {
    if (E.budget?.cache) E.budget.cache.mat = null;
    if (o.height && ctx.services.world) ctx.services.world.height = o.height;
    const s = E.lookModule?.shadows;
    if (!s) return;
    s.keyDone = false;
    s.flashEv = null;
    if (geo || o.height) {
      const old = s.hTex;
      s.tried = false;
      s.hTex = null;
      old && free([old]);
    }
  }
  function queue(o, waits = []) {
    pending ||= { waits: [], spread: o.spread || 0, waitSky: o.waitSky !== false, held: 0 };
    if (!o.spread) pending.spread = 0;
    if (o.waitSky === false) pending.waitSky = false;
    pending.waits.push(...waits);
    flag();
    return pending;
  }
  const ask = (o) => new Promise((r) => queue(o, [r]));
  function rebake(o) {
    o = o && typeof o === 'object' ? (o.meshes ? { geometry: o } : o) : {};
    if (o.immediate) {
      legacy?.();
      return Promise.resolve(0);
    }
    if (!o.geometry) {
      shadows(o, false);
      return ask(o);
    }
    building++;
    flag();
    const run = chain
      .catch(() => {})
      .then(async () => {
        const g = o.geometry,
          w = g.meshes ? g : null,
          jobs = w ? voxelJobs(d, w) : g.vox ? g : undefined;
        const w0 = drop();
        if (w0.length) queue({}, w0);
        try {
          await gi.revoxelize(jobs, o.rockHeight);
        } finally {
          if (w) jobs.free();
        }
        let height = o.height;
        if (w && !height) {
          const gr = o.rockHeight || ((x, z) => (S.ground ? S.ground.at(x, z) : -50));
          const top = rasterHeights(w, gr, Math.min(1024, Math.round((LAYOUT.ext || 128) * 4)), LAYOUT.ext || 128);
          height = (x, z) => top.at(x, z);
        }
        shadows({ height }, true);
      });
    chain = run;
    return run.then(
      () => {
        building--;
        return ask({ ...o, spread: 0 });
      },
      (e) => {
        building--;
        flag();
        throw e;
      },
    );
  }
  api.rebake = gi.rebake = rebake;
  function step(enc, j, n) {
    for (let k = 0; k < n && j.i < j.steps.length; k++) {
      const c = enc.beginComputePass();
      j.steps[j.i++](c);
      c.end();
    }
    if (j.i < j.steps.length) return;
    if (job === j) job = null;
    api.rebakes++;
    flag();
    free(j.bufs);
    d.queue.onSubmittedWorkDone().then(() => {
      const ms = Math.round(performance.now() - j.t);
      if (S.surface?.times) S.surface.times.bake = ms;
      j.waits.forEach((r) => r(ms));
    });
  }
  function tickBake(enc, fr) {
    const auto = Math.round(+K('autoRebake') || 0);
    if (auto > 0) {
      if (!hooked && E.envLight?.update) {
        hooked = true;
        const up = E.envLight.update.bind(E.envLight);
        E.envLight.update = (...a) => {
          if (!E.modules.some((m) => m.envEveryFrame)) envN++;
          return up(...a);
        };
      }
      const now = signature(fr);
      sig ||= now;
      seen ||= now;
      if (differs(sig, now)) {
        still = differs(seen, now) ? 0 : still + 1;
        seen = now;
        age++;
        if ((still >= 4 || age > 45) && !api.busy && !skyBusy()) queue({ spread: auto });
      } else age = still = 0;
    } else sig = seen = null;
    if (!pending && !job) return;
    if (pending && !building) {
      if (pending.waitSky && pending.held < 900 && skyBusy()) pending.held++;
      else {
        const q = pending;
        pending = null;
        const waits = [...drop(), ...q.waits];
        sig = seen = auto > 0 ? signature(fr) : null;
        age = still = 0;
        if (E.budget?.cache) E.budget.cache.mat = null;
        if (E.lookModule?.shadows) E.lookModule.shadows.keyDone = false;
        const j = { t: performance.now(), bufs: [], waits, steps: [], i: 0, n: q.spread };
        if (F) gi.lights = windowPlan(O, src, base).lights;
        gi.bake((fn) => j.steps.push(fn), { keep: q.spread > 0 && gi.baked, track: j.bufs, own: true });
        if (q.spread > 0) {
          job = j;
          flag();
        } else {
          step(enc, j, j.steps.length);
          return;
        }
      }
    }
    if (job) step(enc, job, job.n);
  }
  if (S.surface)
    Object.defineProperty(S.surface, 'rebake', {
      configurable: true,
      enumerable: true,
      get: () => rebake,
      set: (f) => {
        if (f !== rebake) legacy = f;
      },
    });
  const inner = E.renderShadows.bind(E);
  E.renderShadows = (enc, fr) => {
    inner(enc, fr);
    if (fr !== E.currentFrame) return;
    if (on) {
      F ||= ctx.services.fields;
      if (F?.buffers?.lighting) {
        syncWindows();
        syncOccluders(fr);
      }
    }
    tickBake(enc, fr);
  };
  api.legacyRebake = () => legacy?.();
}
