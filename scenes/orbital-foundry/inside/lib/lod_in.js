import { R, warn, list, recOf, sourcesOf, fromL2, srcs, directOf } from './lod_in_reg.js';
import * as Gm from './lod_in_geo.js';
import { MOVE, REC } from './lod_in_wgsl.js';
import { oct, half2 } from './mesh_geom.js';
import { liftPipes, makeLift } from './lod_in_lift.js';
export { liftOn, liftOff } from './lod_in_lift.js';
import { nvOf, cpuMesh, fieldSteps, makeTess, tessSize, canTess, Arena } from './lod_in_tess.js';
import { trackPose } from './lod_in_pose.js';
import { bayPipes, makeBay, packBay, FINE } from './lod_in_bay.js';
import * as RULES from '../works/lod-rules.js';
import { NAMES as BAYN, MATS as BAYM, K as BAYK } from '../works/bay/mats.js';
import * as __memInZ from './mem_in.js';
const G = globalThis,
  cfg = R.cfg,
  now = () => performance.now();
const MB = 1048576;

export const CURVE = {
  err: [2, 1.25, 0.5],
  reach: [4, 2, 0.75],
  cap: [6e4, 1.5e5, 5e6],
  film: [5e4, 1e5, 1.5e6],
  edge: [10, 7, 3.5],
  close: [8, 5, 2.2],
  share: [0.1, 0.2, 1],
  ...(cfg.curve || {}),
};
const curve = (c, q) => (q < 0 ? c[1] * (c[0] / c[1]) ** -q : c[1] * (c[2] / c[1]) ** q);
const ZOOM = cfg.zoom || 4;
function unOct(p, o, i) {
  const s = (v) => {
    v &= 0xffff;
    return Math.max(-1, (v > 32767 ? v - 65536 : v) / 32767);
  };
  let x = s(p),
    y = s(p >>> 16),
    z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const a = x;
    x = (1 - Math.abs(y)) * (a >= 0 ? 1 : -1);
    y = (1 - Math.abs(a)) * (y >= 0 ? 1 : -1);
  }
  const l = Math.hypot(x, y, z) || 1;
  o[i] = x / l;
  o[i + 1] = y / l;
  o[i + 2] = z / l;
}

let RULESET = null;
function rules() {
  return (RULESET ||= rules0());
}
function rules0() {
  const out = [];
  for (const k in RULES) if (Array.isArray(RULES[k])) out.push(...RULES[k]);
  out.push(...list(G.__lodRules), ...list(G.__l2?.rules), ...list(G.__l2?.lodRules));
  if (G.__lodAttach) for (const k in G.__lodAttach) out.push({ model: k, dense: G.__lodAttach[k] });
  return [...new Set(out)].filter((r) => r && r.dense);
}
const skipped = (o) =>
  o != null && (list(cfg.skip).includes(o) || (G.__l2 && (G.__cfg?.l2?.off || list(G.__cfg?.l2?.skip).includes(o))));

let bayG = null,
  dummy = null;
export function bayGpu(device, D) {
  if (cfg.on && bayG && bayG.D === D && bayG.device === device) {
    bayG.used = true;
    return bayG;
  }
  return null;
}
export function bayPos(device, g) {
  return (
    g.pos ||
    (dummy?.d === device
      ? dummy.b
      : (dummy = { d: device, b: device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE }) }).b)
  );
}
R.bayGpu = bayGpu;
const poolMB = () => cfg.mb || 250;
const isBayRule = (r) =>
  r.kind != null || r.bay || [].concat(r.model ?? []).some((m) => m === 'bay' || /^bay-main/.test(String(m)));
const bayWanted = (name, b) => name === 'bay-main0' && (b.recs.length > 0 || rules().some(isBayRule));
export function bayDraw(rp, g) {
  if (!g.calls) return false;
  const c = g.calls;
  for (let i = 0; i < c.length; i += 2) rp.draw(c[i + 1], 1, c[i]);
  return true;
}

function hostMesh(H, tris) {
  const I = H.I,
    map = new Map(),
    src = [],
    idx = new Uint32Array(tris.length * 3);
  for (let t = 0; t < tris.length; t++)
    for (let k = 0; k < 3; k++) {
      const v = I[tris[t] * 3 + k];
      let j = map.get(v);
      if (j === undefined) {
        map.set(v, (j = src.length));
        src.push(v);
      }
      idx[t * 3 + k] = j;
    }
  const n = src.length,
    m = {
      n,
      positions: new Float32Array(n * 3),
      normals: new Float32Array(n * 3),
      uvs: new Float32Array(n * 2),
      ao: new Float32Array(n),
      pid: new Uint32Array(n),
      indices: idx,
      map: H.back ? Uint32Array.from(src, (v) => H.back[v]) : Uint32Array.from(src),
    };
  if (H.bay) {
    const F = H.D.f,
      U = H.D.u;
    m.bext = new Float32Array(n * 2);
    m.tan = new Float32Array(n * 3);
    m.aux = new Float32Array(n);
    m.tag = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const o = src[i] * 16;
      for (let k = 0; k < 3; k++) {
        m.positions[i * 3 + k] = F[o + k];
        m.normals[i * 3 + k] = F[o + 3 + k];
        m.tan[i * 3 + k] = F[o + 10 + k];
      }
      m.uvs[i * 2] = F[o + 6];
      m.uvs[i * 2 + 1] = F[o + 7];
      m.bext[i * 2] = F[o + 8];
      m.bext[i * 2 + 1] = F[o + 9];
      m.ao[i] = F[o + 13];
      m.aux[i] = F[o + 14];
      m.tag[i] = U[o + 15];
      m.pid[i] = H.matPart[U[o + 15] & 1023];
    }
  } else {
    m.edges = new Float32Array(n);
    m.ext = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const v = src[i],
        o = v * 8;
      for (let k = 0; k < 3; k++) m.positions[i * 3 + k] = H.P[v * 3 + k];
      unOct(H.A[o + H.nOff], m.normals, i * 3);
      m.uvs[i * 2] = H.AF[o];
      m.uvs[i * 2 + 1] = H.AF[o + 1];
      m.edges[i] = H.AF[o + 2];
      m.pid[i] = H.pidOf(v);
      m.ext[i] = H.A[o + 5];
      m.ao[i] = (H.A[o + 6] & 0xffff) / 65535;
    }
  }
  return m;
}
function sphereOf(H, tris) {
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30],
    st = Math.max(1, Math.floor(tris.length / 3000));
  for (let t = 0; t < tris.length; t += st)
    for (let k = 0; k < 3; k++) {
      const o = H.I[tris[t] * 3 + k] * H.st;
      for (let c = 0; c < 3; c++) {
        const v = H.P[o + c];
        if (v < lo[c]) lo[c] = v;
        if (v > hi[c]) hi[c] = v;
      }
    }
  return [
    (lo[0] + hi[0]) / 2,
    (lo[1] + hi[1]) / 2,
    (lo[2] + hi[2]) / 2,
    Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2,
  ];
}
const cen = (H, t, c) =>
  (H.P[H.I[t * 3] * H.st + c] + H.P[H.I[t * 3 + 1] * H.st + c] + H.P[H.I[t * 3 + 2] * H.st + c]) / 3;
function toSphere(b) {
  if (!b) return null;
  if (b.sphere) return b.sphere;
  if (b.min)
    return [0, 1, 2]
      .map((k) => (b.min[k] + b.max[k]) / 2)
      .concat(Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2);
  if (b.center) return [...b.center, b.radius];
  return Array.from(b).slice(0, 4);
}
function inB(b, x, y, z) {
  if (b.min) return x >= b.min[0] && y >= b.min[1] && z >= b.min[2] && x <= b.max[0] && y <= b.max[1] && z <= b.max[2];
  const s = toSphere(b);
  return Math.hypot(x - s[0], y - s[1], z - s[2]) <= s[3];
}
/*                                                                             */
function cells(H, tris, size) {
  const key = (v) => {
    const o = v * H.st;
    return (
      (Math.round(H.P[o] * 2000) * 73856093) ^
      (Math.round(H.P[o + 1] * 2000) * 19349663) ^
      (Math.round(H.P[o + 2] * 2000) * 83492791)
    );
  };
  const par = new Int32Array(tris.length).map((_, i) => i),
    find = (a) => {
      while (par[a] !== a) {
        par[a] = par[par[a]];
        a = par[a];
      }
      return a;
    },
    seen = new Map();
  for (let i = 0; i < tris.length; i++)
    for (let k = 0; k < 3; k++) {
      const h = key(H.I[tris[i] * 3 + k]),
        j = seen.get(h);
      if (j === undefined) seen.set(h, i);
      else {
        const a = find(i),
          b = find(j);
        if (a !== b) par[a] = b;
      }
    }
  const box = new Map();
  for (let i = 0; i < tris.length; i++) {
    const r = (par[i] = find(i));
    let b = box.get(r);
    if (!b) box.set(r, (b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0]));
    for (let c = 0; c < 3; c++) {
      const v = cen(H, tris[i], c);
      if (v < b[c]) b[c] = v;
      if (v > b[c + 3]) b[c + 3] = v;
    }
    b[6]++;
  }
  const out = new Map();
  for (let i = 0; i < tris.length; i++) {
    const b = box.get(par[i]),
      big = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) > size * 1.6 || b[6] > 12000;
    const k =
      [0, 1, 2].map((c) => Math.floor((big ? cen(H, tris[i], c) : (b[c] + b[c + 3]) / 2) / size)).join() +
      (big ? 'b' : '');
    let L = out.get(k);
    if (!L) out.set(k, (L = { tris: [], cut: big }));
    L.tris.push(tris[i]);
  }
  return [...out.values()];
}

function gather(H, entries) {
  const nT = H.I.length / 3,
    taken = new Int32Array(nT).fill(-1);
  const add = (src, tris, name, extra = {}) => {
    if (skipped(src.owner ?? src.team)) return;
    if (src.pin === true) return;
    if (src.kind === 'chunks') {
      const { chunks, kind, ...o } = src;
      for (const c of chunks)
        for (const s of Gm.sources(c)) add({ ...o, ...s }, tris, c.name || name, { ...extra, chunk: true });
      return;
    }
    let sph = toSphere(src.bounds);
    if (extra.chunk || (src.bounds && !extra.exact)) {
      let b = src.bounds;
      if (!b) {
        const g = src.proxy || src.mesh || (src.levels && src.levels.find(Gm.isMesh));
        const m = g && Gm.toMesh(g);
        if (m) b = Gm.boundsOf(m.positions);
      }
      if (b) {
        sph = toSphere(b);
        if (!src.add) tris = tris.filter((t) => inB(b, cen(H, t, 0), cen(H, t, 1), cen(H, t, 2)));
      }
    }
    const addOn = !!src.add || (!tris.length && !!sph);
    if (!addOn) {
      tris = tris.filter((t) => taken[t] < 0);
      if (!tris.length) return;
    }
    const gpu =
      !addOn &&
      !R.headless &&
      (src.kind === 'displace' ? canTess(src.displace) : src.kind === 'build' && cfg.gpu !== false);
    if (src.kind === 'displace' && !gpu && !(R.headless && !addOn)) return;
    const u = {
      H,
      src,
      name,
      tris: addOn ? [] : tris,
      near: tris,
      add: addOn,
      id: H.units.length,
      cut: !!extra.cut,
      v0: src.__v0 || 0,
      state: 0,
      levels: null,
      ms: 0,
      tid: H.units.length,
      gpu,
      cell: src.cell || extra.cell,
    };
    u.sph = addOn ? sph || (tris.length ? sphereOf(H, tris) : [0, 0, 0, 1]) : sphereOf(H, tris);
    if (addOn && !sph) {
      const g = src.mesh || src.levels?.find(Gm.isMesh),
        m = g && Gm.toMesh(g);
      if (m) u.sph = Gm.boundsOf(m.positions).sphere;
    }
    u.far = src.far || (addOn ? 'none' : 'base');
    u.farError = src.farError ?? src.reach ?? guessReach(src);
    u.guess = src.farError == null && src.reach == null;
    u.far0 = u.g0 = u.farError;
    u.guess0 = u.guess && u.far !== 'last';
    if (u.far === 'last') u.farError = u.far0 = Infinity;
    u.gate0 = u.farError;
    u.gpu0 = gpu;
    u.bias0 = src.bias || 1;
    if (!addOn) for (const t of tris) taken[t] = u.id;
    H.units.push(u);
  };
  for (const e of entries)
    for (const s of Gm.sources(e.src)) {
      let tris = e.tris;
      if (!tris) {
        const f = e.filter || (() => true),
          m = Gm.matcher(s.parts);
        tris = [];
        for (let t = 0; t < nT; t++) {
          const p = H.tp[t];
          if (f(p) && (s.parts == null || H.partIs(m, p))) tris.push(t);
        }
      } else if (s.parts != null) {
        const m = Gm.matcher(s.parts);
        tris = tris.filter((t) => H.partIs(m, H.tp[t]));
      }
      if (s.part != null) {
        const m = Gm.matcher(s.part);
        const p = H.parts.findIndex((_, i) => H.partIs(m, i));
        if (p >= 0) s.__part = p;
      }
      try {
        add(s, tris, e.name || s.name || H.name, e.extra);
      } catch (err) {
        warn(`${H.name}: ${e.name || ''}`, err);
      }
    }
  H.taken = taken;
}
function guessReach(s) {
  if (s.kind === 'displace') {
    const d = s.displace;
    return (
      d.depth ?? (d.map?.scale ? Math.abs(d.map.scale) * 0.5 : d.fn || d.height || d.layers || d.wgsl ? 0.006 : 0.003)
    );
  }
  if (s.kind === 'levels') {
    const e = Math.max(0, ...s.levels.map((l) => +l?.error || 0));
    return e ? e * 2.5 : 0.01;
  }
  return 0.01;
}
function modelHost(H, model) {
  const rec = recOf(model),
    names = [model.name, ...(rec?.names || []), ...(H.names || [])].filter(Boolean);
  H.names = [...new Set(names)];
  if (model.name === 'bay-sat0') H.names.push('soft-sat', 'sat');
  H.mats = rec?.mats;
  H.item = H.names.find((n) => /^[ab]-/.test(n)) || H.names[1] || model.name;
  H.parts = model.parts || [];
  H.partIs = (m, p) => {
    const q = H.parts[p];
    return !!q && (m(q.name, q, p) || (rec?.mats?.[p] && m(rec.mats[p], q, p)));
  };
  const E = [];
  for (const { part, src } of sourcesOf(model)) {
    if (part >= 0) E.push({ src, filter: (p) => p === part, name: H.parts[part]?.name });
    else if (src.__range) E.push({ src, filter: (p) => p >= src.__range[0] && p < src.__range[1] });
    else E.push({ src });
  }
  rules().forEach((r, ri) => {
    r.__i = ri;
  });
  for (const r of rules()) {
    if (isBayRule(r)) continue;
    const m = Gm.matcher(r.model);
    if (r.model != null && !H.names.some((n) => m(n, model))) continue;
    if (r.soft != null && !!r.soft !== !!H.soft) continue;
    const info = {
      model: model.name,
      item: H.item,
      names: H.names,
      parts: H.parts,
      soft: !!H.soft,
      center: H.sph?.slice(0, 3),
      radius: H.sph?.[3],
    };
    if (r.where && !r.where(info)) continue;
    const d = typeof r.dense === 'function' ? r.dense(info) : r.dense;
    if (!d) continue;
    const pm = Gm.matcher(r.parts);
    E.push({
      src: typeof r.dense === 'function' || r.perItem ? d : srcs(d).map((x) => ({ ...x, __rule: r.__i + 1 })),
      filter: (p) => r.parts == null || H.partIs(pm, p),
      name: r.name,
      extra: { cell: r.cell },
    });
  }
  if (E.length) {
    E.sort((a, b) => (b.filter ? 1 : 0) - (a.filter ? 1 : 0));
    gather(H, E);
  }
}
function bayHost(H, b) {
  const E = [],
    D = H.D;
  for (const r of b.recs) {
    if (r.whole) {
      E.push({ src: r.src, name: 'bay' });
      continue;
    }
    let src = directOf(r);
    if (src && r.error != null && src.farError == null && src.reach == null)
      src = { ...src, reach: +[].concat(src.error ?? r.error)[0] || undefined };
    if (!src) {
      const { levels, range, center, radius, first, ...o } = r;
      src = fromL2({ ...o, levels });
    }
    if (r.pin != null) src = { ...src, pin: r.pin };
    const [s, c] = r.range || [0, 0],
      tris = [];
    for (let i = s / 3; i < (s + c) / 3; i++) tris.push(i);
    if (!c || r.add) src = { ...src, add: true, bounds: [...r.center, r.radius] };
    E.push({ src: { ...src, owner: src.owner ?? r.owner }, tris, name: r.name, extra: { exact: true } });
  }
  for (const r of rules()) {
    if (!isBayRule(r)) continue;
    const pm = Gm.matcher(r.parts),
      km = Gm.matcher(r.kind),
      ok = new Uint8Array(BAYN.length);
    BAYN.forEach((n, i) => {
      ok[i] = (r.parts == null || pm(n, n, i)) && (r.kind == null || km(BAYM.get(n)?.[0])) ? 1 : 0;
    });
    const tris = [];
    for (let t = 0; t < D.idx.length / 3; t++) if (ok[D.u[D.idx[t * 3] * 16 + 15] & 1023]) tris.push(t);
    if (!tris.length) continue;
    if (
      !r.where &&
      typeof r.dense === 'object' &&
      !Array.isArray(r.dense) &&
      r.dense.displace &&
      canTess(r.dense.displace)
    ) {
      E.push({
        src: r.dense,
        tris,
        name: r.name || 'bay:' + BAYN[D.u[D.idx[tris[0] * 3] * 16 + 15] & 1023],
        extra: { exact: true, cut: true, cell: r.cell },
      });
      continue;
    }
    for (const c of cells(H, tris, r.cell || 0.6)) {
      const s = sphereOf(H, c.tris),
        info = {
          model: 'bay',
          item: 'bay',
          part: BAYN[D.u[D.idx[c.tris[0] * 3] * 16 + 15] & 1023],
          center: s.slice(0, 3),
          radius: s[3],
          soft: false,
          tris: c.tris.length,
        };
      if (r.where && !r.where(info)) continue;
      const d = typeof r.dense === 'function' ? r.dense(info) : r.dense;
      if (!d) continue;
      E.push({ src: d, tris: c.tris, name: r.name || 'bay:' + info.part, extra: { exact: true, cut: c.cut } });
    }
  }
  if (E.length) gather(H, E);
}

function views(ctx) {
  if (ctx.views) return ctx.views;
  const out = (ctx.views = []),
    { film, W, camAt } = ctx;
  if (!film) return out;
  film.shots.forEach((s, si) => {
    if (s.id === 'wide') return;
    for (let k = 0; k < 4; k++) {
      const t = s.start + (s.duration * (k + 0.5)) / 4,
        c = (camAt || film.cameraAt)(t);
      let f = [0, 1, 2].map((i) => c.target[i] - c.position[i]);
      const l = Math.hypot(...f);
      f = f.map((v) => v / l);
      out.push({
        pos: [...c.position],
        fwd: f,
        fov: c.fovY,
        tanY: Math.tan((c.fovY * Math.PI) / 360),
        shot: s.id,
        si,
        t: t - s.start,
        time: t,
        st: null,
        get state() {
          return (this.st ||= W.evaluate(W.fAt(t, si)));
        },
      });
    }
  });
  return out;
}
function localViews(H, ctx) {
  if (H.views) return H.views;
  const out = (H.views = []);
  for (const v of views(ctx))
    for (const I of H.insts || []) {
      let st;
      try {
        st = v.state;
      } catch {
        continue;
      }
      if (!st.vis[I.index]) continue;
      const m = st.root[I.index];
      if (!m) continue;
      const d = [v.pos[0] - m[12], v.pos[1] - m[13], v.pos[2] - m[14]],
        s2 = m[0] ** 2 + m[1] ** 2 + m[2] ** 2 || 1;
      const L = (q) => [0, 1, 2].map((c) => (m[c * 4] * q[0] + m[c * 4 + 1] * q[1] + m[c * 4 + 2] * q[2]) / s2);
      out.push({ pos: L(d), fwd: L(v.fwd), fov: v.fov, tanY: v.tanY, shot: v.shot, t: v.t, time: v.time });
    }
  return out;
}
function pixelAt(V, x, y, z, r) {
  let best = Infinity;
  for (const v of V) {
    const dx = x - v.pos[0],
      dy = y - v.pos[1],
      dz = z - v.pos[2],
      d = Math.hypot(dx, dy, dz),
      fz = dx * v.fwd[0] + dy * v.fwd[1] + dz * v.fwd[2];
    if (fz < -r || (d > r && fz / d < Math.cos(Math.min(1.5, Math.atan(v.tanY * 2.1) + Math.asin(Math.min(1, r / d))))))
      continue;
    best = Math.min(best, (Math.max(d - r, 0.1) * v.tanY) / 540);
  }
  return best;
}
function infoOf(u, base, ctx, hint) {
  hint = 0;
  const V = localViews(u.H, ctx),
    s = u.sph;
  let px = pixelAt(V, s[0], s[1], s[2], s[3] * 0.7),
    near = Infinity;
  for (const v of V)
    near = Math.min(near, Math.max(0.1, Math.hypot(v.pos[0] - s[0], v.pos[1] - s[1], v.pos[2] - s[2]) - s[3] * 0.7));
  if (!isFinite(px)) {
    px = hint ? hint * ZOOM : 0.004;
    near = isFinite(near) ? near : 3;
  }
  const close = Math.max(0.0002, Math.min(px / ZOOM, hint || Infinity));
  return {
    base,
    near,
    pixel: px,
    closePixel: close,
    zoom: ZOOM,
    edge: close * 4,
    budget: u.src.maxTriangles || 2e5,
    views: V,
    name: u.name,
    part: u.H.parts?.[u.p0 ?? u.H.tp?.[u.near[0]]]?.name,
    pixelAt: (x, y, z) => pixelAt(V, x, y, z, 0.1),
    closePixelAt: (x, y, z) => pixelAt(V, x, y, z, 0.1) / ZOOM,
  };
}
/*                                                                               */
function adopt(u, m, base, cage) {
  const H = u.H,
    s = u.src,
    n = m.n;
  let B = null;
  const bind = () =>
    (B ||= m.bind?.tri
      ? { tri: Uint32Array.from(m.bind.tri, (v) => cage.inv(v)), bary: Float32Array.from(m.bind.bary) }
      : Gm.bindTo(m, cage));
  const flat = new Set([].concat(s.flat || []));
  if (H.bay) {
    if (!m.tag) {
      const b = bind();
      m.tag = nearest(b, cage.tag);
      for (const [k, c] of [
        ['bext', 2],
        ['tan', 3],
        ['aux', 1],
      ])
        m[k] ||= Gm.carry(b, cage[k], c, k === 'bext');
    }
    m.pid = new Uint32Array(n);
    const fb = cage.pid[0];
    for (let i = 0; i < n; i++) {
      const p = H.matPart[m.tag[i] & 1023];
      m.pid[i] = p >= 0 ? p : fb;
    }
  } else {
    const fixed = s.__part ?? u.onePart ?? -1;
    m.pid = new Uint32Array(n).fill(0xffffffff);
    if (fixed >= 0 && (s.__part != null || !m.parts || m.parts.length <= 1)) m.pid.fill(fixed);
    else if (m.parts?.length) {
      const used = new Map();
      m.parts.forEach((p, i) => {
        const mat = typeof p.mat === 'string' ? p.mat : p.mat?.base || p.mat?.name || p.mat?.kind,
          nm = p.name || (mat ? 'crew-' + mat : null);
        let k = -1;
        if (nm != null) {
          const c = used.get(nm) || 0;
          used.set(nm, c + 1);
          const all = [];
          H.parts.forEach((q, j) => {
            if (q.name === nm && H.has[j]) all.push(j);
          });
          if (!all.length && mat)
            H.parts.forEach((q, j) => {
              if (H.has[j] && H.partIs(Gm.matcher(mat), j)) all.push(j);
            });
          if (all.length) k = all[Math.min(c, all.length - 1)];
        }
        if (k < 0 && m.parts.length === H.parts.length && H.has[i]) k = i;
        if (k >= 0 && p.count > 0) for (let j = p.start; j < p.start + p.count; j++) m.pid[m.indices[j]] = k;
      });
    } else if (m.partIds)
      for (let i = 0; i < n; i++) {
        const k = H.byId?.get(m.partIds[i]) ?? m.partIds[i];
        if (H.has[k]) m.pid[i] = k;
      }
    let miss = false;
    const I = m.indices;
    for (let i = 0; i < I.length; i++)
      if (m.pid[I[i]] === 0xffffffff) {
        miss = true;
        break;
      }
    if (miss) {
      const c = Gm.carry(bind(), cage.pid, 1, true);
      for (let i = 0; i < n; i++) if (m.pid[i] === 0xffffffff) m.pid[i] = c[i];
    } else for (let i = 0; i < n; i++) if (m.pid[i] === 0xffffffff) m.pid[i] = cage.pid[0];
    m.ext = H.anyExt ? extOf(H, m, cage) : new Uint32Array(n);
    if (!m.edges && !H.soft && cage.edges.every((v) => v === cage.edges[0]))
      m.edges = new Float32Array(n).fill(cage.edges[0]);
    if (!m.edges) m.edges = Gm.carry(bind(), cage.edges, 1, flat.has('edges') || flat.has('mask'));
  }
  if (!m.uvs) m.uvs = Gm.carry(bind(), cage.uvs, 2, flat.has('uvs'));
  if (!m.ao) m.ao = Gm.carry(bind(), cage.ao, 1);
  const hold = pinOf(s.pin);
  if (hold && !u.add) {
    const b = bind(),
      C = Gm.carry(b, cage.positions, 3),
      CN = Gm.carry(b, cage.normals, 3),
      at = { u: 0, v: 0, vertex: 0, edge: 0 };
    m.positions = Float32Array.from(m.positions);
    m.normals = Float32Array.from(m.normals);
    for (let i = 0; i < n; i++) {
      at.u = m.uvs[i * 2];
      at.v = m.uvs[i * 2 + 1];
      at.vertex = i;
      const w = hold(C[i * 3], C[i * 3 + 1], C[i * 3 + 2], at);
      if (w > 0)
        for (let k = 0; k < 3; k++) {
          m.positions[i * 3 + k] += (C[i * 3 + k] - m.positions[i * 3 + k]) * w;
          m.normals[i * 3 + k] += (CN[i * 3 + k] - m.normals[i * 3 + k]) * w;
        }
    }
  }
  if (H.soft) m.B = bind();
  return m;
}
const pinOf = Gm.pinOf;
/*                                                                                                      */
function extOf(H, m, cage) {
  const np = H.a.g.outParts.length,
    first = new Float64Array(np).fill(-1),
    mixed = new Uint8Array(np);
  for (let i = 0; i < cage.n; i++) {
    const p = cage.pid[i],
      v = cage.ext[i];
    if (first[p] < 0) first[p] = v;
    else if (first[p] !== v) mixed[p] = 1;
  }
  const out = new Uint32Array(m.n);
  let any = false;
  for (let p = 0; p < np; p++)
    if (mixed[p] || (H.a.g.islands && first[p] > 0 && !H.parts[p]?.extent?.[0])) {
      mixed[p] = 1;
      any = true;
    }
  for (let i = 0; i < m.n; i++) if (!mixed[m.pid[i]]) out[i] = Math.max(0, first[m.pid[i]]);
  if (any && m.uvs) Gm.fitIslands(m, mixed, out, half2);
  return out;
}
function nearest(b, A) {
  const n = b.tri.length / 3,
    o = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let k = 1; k < 3; k++) if (b.bary[i * 3 + k] > b.bary[i * 3 + m]) m = k;
    o[i] = A[b.tri[i * 3 + m]];
  }
  return o;
}
function cageOf(u) {
  const H = u.H,
    c = hostMesh(H, nearOf(u));
  let inv = null;
  c.inv = (v) => {
    if (!inv) {
      inv = new Map();
      c.map.forEach((h, i) => inv.set(H.orig ? H.orig(h) : h, i));
    }
    return inv.get(v + u.v0) ?? 0;
  };
  return c;
}
function nearOf(u) {
  const H = u.H;
  let tris = u.near;
  if (u.near2) return u.near2;
  if (u.add) {
    const s = u.sph,
      r = s[3] + 0.15;
    tris = [];
    const cand = u.near.length ? u.near : null,
      n = cand ? cand.length : H.I.length / 3;
    for (let i = 0; i < n; i++) {
      const t = cand ? cand[i] : i,
        o = H.I[t * 3] * H.st;
      if (Math.abs(H.P[o] - s[0]) < r && Math.abs(H.P[o + 1] - s[1]) < r && Math.abs(H.P[o + 2] - s[2]) < r)
        tris.push(t);
    }
    if (!tris.length) {
      let best = 0,
        bd = Infinity;
      for (let i = 0; i < n; i++) {
        const t = cand ? cand[i] : i,
          o = H.I[t * 3] * H.st,
          d = Math.hypot(H.P[o] - s[0], H.P[o + 1] - s[1], H.P[o + 2] - s[2]);
        if (d < bd) {
          bd = d;
          best = t;
        }
      }
      tris = [best];
    }
  }
  return tris;
}
/*                                                                                */
const rawOnly = (u) =>
  u.H.bay &&
  u.src.kind === 'levels' &&
  u.src.l2 &&
  !u.src.pin &&
  !u.guess &&
  u.src.levels.every((l) => l && l.error != null);

const freed = new WeakSet();
const own = (a) => (ArrayBuffer.isView(a) && freed.has(a.buffer) ? a.slice() : a);
/*                                                                                                                 */
function keepOwn(H) {
  const I = H.I,
    nT = I.length / 3;
  H.nI = I.length;
  if (!H.soft)
    for (const a of [H.I, H.P, H.A, H.D?.f, H.D?.u, H.a.g.P, H.a.g.idx, H.a.g.attr]) if (a?.buffer) freed.add(a.buffer);
  for (const u of H.units) {
    u.p0 = H.tp[u.near[0]];
    if (u.gpu) {
      u.E = H.E.slice(u.b0, u.b0 + u.bn);
      if (H.B) u.B = H.B.slice(u.b0, u.b0 + u.bn);
    }
  }
  globalThis.__mf?.(H.E, H.B);
  H.E = H.B = null;
  if (H.soft) {
    globalThis.__mf?.(H.tp);
    H.tp = null;
    return;
  }
  const map = new Int32Array(nT).fill(-1),
    keep = [];
  const want = (L) => {
    const o = new Uint32Array(L.length);
    for (let i = 0; i < L.length; i++) {
      const t = L[i];
      if (map[t] < 0) {
        map[t] = keep.length;
        keep.push(t);
      }
      o[i] = map[t];
    }
    return o;
  };
  for (const u of H.units) {
    if (u.state === 2 || u.cl) continue;
    if (u.gpu && !H.bay && u.src.displace?.pinBorder !== false) {
      u.cage ||= cageOf(u);
      u.lock = lockOf(u, u.cage);
    }
    if (rawOnly(u)) {
      u.raw = true;
      u.cage = null;
      u.tris = u.tris.length ? { length: u.tris.length } : [];
      u.near = u.tris;
      continue;
    }
    const N = want(nearOf(u));
    if (u.add) {
      u.near2 = N;
      u.near = N;
    } else {
      u.t0 = u.tris[0];
      u.tris = u.near = N;
    }
  }
  if (H.bay)
    for (const r of R.bays.get('bay-main0')?.recs || [])
      if (r.settle && r.range?.[1]) {
        const [s, c] = r.range,
          vm = new Map(),
          ix = new Uint32Array(c);
        for (let i = 0; i < c; i++) {
          const v = I[s + i];
          let k = vm.get(v);
          if (k === undefined) vm.set(v, (k = vm.size));
          ix[i] = k;
        }
        const U = new Uint32Array(vm.size * 16);
        for (const [v, k] of vm) U.set(H.D.u.subarray(v * 16, v * 16 + 16), k * 16);
        r.settle({
          u: U,
          f: new Float32Array(U.buffer),
          nv: vm.size,
          idx: new Proxy(ix, { get: (a, k) => (typeof k === 'string' && +k >= 0 ? a[k - s] : a[k]) }),
        });
      }
  const W = H.bay ? 16 : 8,
    src = H.bay ? H.D.u : H.A,
    vm = new Int32Array(src.length / W).fill(-1),
    I2 = new Uint32Array(keep.length * 3),
    back = [];
  for (let i = 0; i < keep.length; i++)
    for (let k = 0; k < 3; k++) {
      const v = I[keep[i] * 3 + k];
      if (vm[v] < 0) {
        vm[v] = back.length;
        back.push(v);
      }
      I2[i * 3 + k] = vm[v];
    }
  const A = new Uint32Array(back.length * W),
    P = H.bay ? null : new Float32Array(back.length * 3);
  for (let i = 0; i < back.length; i++) {
    const v = back[i];
    for (let k = 0; k < W; k++) A[i * W + k] = src[v * W + k];
    if (P) for (let k = 0; k < 3; k++) P[i * 3 + k] = H.P[v * 3 + k];
  }
  H.I = I2;
  H.back = Uint32Array.from(back);
  globalThis.__mf?.(H.tp, H.taken, map, vm);
  H.tp = H.taken = null;
  if (H.bay) {
    H.D = { u: A, f: new Float32Array(A.buffer), idx: I2, nv: back.length };
    H.P = H.D.f;
  } else {
    H.A = A;
    H.AF = new Float32Array(A.buffer);
    H.P = P;
    H.pidOf = (v) => A[v * 8 + 4];
  }
}
/*                                                       */
function lockOf(u, base) {
  const H = u.H;
  if (u.lock !== undefined) return u.lock;
  if (H.back || (!u.cut && (H.bay || u.near.length === H.I.length / 3))) return null;
  const key = (P, o) =>
    (Math.round(P[o] * 5000) * 73856093) ^
    (Math.round(P[o + 1] * 5000) * 19349663) ^
    (Math.round(P[o + 2] * 5000) * 83492791);
  const at = new Map();
  for (let i = 0; i < base.n; i++) {
    const k = key(base.positions, i * 3);
    const a = at.get(k);
    if (a === undefined) at.set(k, i);
    else at.set(k, [].concat(a, i));
  }
  const L = new Uint8Array(base.n),
    s = u.sph,
    r = s[3] + 0.05;
  let any = false;
  for (let t = 0; t < H.I.length / 3; t++) {
    if (H.taken[t] === (u.tid ?? u.id)) continue;
    const o = H.I[t * 3] * H.st;
    if (Math.abs(H.P[o] - s[0]) > r || Math.abs(H.P[o + 1] - s[1]) > r || Math.abs(H.P[o + 2] - s[2]) > r) continue;
    for (let k = 0; k < 3; k++) {
      const a = at.get(key(H.P, H.I[t * 3 + k] * H.st));
      if (a !== undefined) {
        any = true;
        if (typeof a === 'number') L[a] = 1;
        else for (const i of a) L[i] = 1;
      }
    }
  }
  return any ? L : null;
}
function resolveSrc(u, ctx, hint) {
  let s = u.src;
  for (let d = 0; s.kind === 'build' && d < 4; d++) {
    u.cage ||= cageOf(u);
    const r = s.build(infoOf(u, u.cage, ctx, hint));
    if (r && typeof r.then === 'function') {
      u.state = 3;
      r.then(
        (v) => {
          u.src = { ...s, build: () => v };
          u.state = 0;
        },
        (e) => {
          warn(u.name, e);
          u.state = 2;
        },
      );
      return false;
    }
    const q = Gm.sources(r)[0];
    if (!q) {
      u.state = 2;
      return false;
    }
    const { build, kind, ...o } = s;
    s = { ...o, ...q };
    if (u.gpu && q.kind === 'displace' && canTess(q.displace)) {
      u.src = s;
      if (q.farError != null || q.reach != null) {
        u.farError = u.far0 = q.farError ?? q.reach;
        u.guess = false;
      }
      return 'gpu';
    }
    if (q.farError != null) {
      u.farError = u.far0 = q.farError;
      u.guess = false;
    }
    if (q.far) {
      u.far = q.far;
      if (q.far === 'last') u.farError = u.far0 = Infinity;
    }
  }
  u.src = s;
  return true;
}
const shared = new Map();
const fillOf = (H) =>
  H.bay
    ? (at, o, i) => {
        const tg = o.tag[i];
        at.mat = BAYN[tg & 1023];
        at.kind = BAYM.get(at.mat)?.[0];
        at.part = at.mat;
        at.sid = (tg >>> 10) & 4095;
        at.seed = at.sid / 4095;
        at.ex = BAYM.get(at.mat)?.[5] || 0;
        at.slot = tg >>> 22;
        at.aux = o.aux[i];
        (at.ext ||= [0, 0])[0] = o.bext[i * 2];
        at.ext[1] = o.bext[i * 2 + 1];
      }
    : (at, o, i) => {
        const p = o.pid[i];
        at.part = H.parts[p]?.name || '';
        at.mat = H.mats?.[p] || at.part;
        at.extra = H.a.g.outParts[p]?.extra;
        at.item = H.item;
      };
/*                                                                         */
function open(u, ctx, hint) {
  if (u.state) return u.state === 1;
  const t0 = now();
  try {
    const rs = resolveSrc(u, ctx, hint);
    if (rs === 'gpu') return false;
    if (!rs && u.state === 3) return false;
    u.gpu = false;
    if (!rs) return false;
    const s = u.src,
      H = u.H;
    const cage = u.raw ? null : (u.cage ||= cageOf(u));
    u.onePart = cage && cage.pid.every((p) => p === cage.pid[0]) ? cage.pid[0] : -1;
    if (s.kind === 'displace') {
      if (!R.headless) {
        u.state = 2;
        return false;
      }
      const d = s.displace,
        m = cpuMesh(cage, s, {
          mode: H.soft ? 0 : 1,
          fill: fillOf(H),
          lock: lockOf(u, cage),
          edge: 0.003,
          reach: u.far0,
          hv0: u.v0,
          hmap: H.orig && d.height ? Uint32Array.from(cage.map, H.orig) : cage.map,
        });
      u.tier = { cur: 0 };
      u.levels = [{ mesh: m, indices: m.indices, nv: m.n, error: 0, tris: m.indices.length / 3 }];
    } else if (s.kind === 'levels') {
      let L = s.levels
        .filter(Boolean)
        .map((l) => ({
          error: l.error,
          top: !!l.top,
          make: typeof l.build === 'function' ? l.build : () => (l.mesh && !l.positions && !l.parts ? l.mesh : l),
          lazy: typeof l.build === 'function',
          tris: Gm.isMesh(l)
            ? ((l.indices || l.idx || l.i || l.mesh?.indices)?.length || 0) / 3
            : +(l.tris ?? l.triangles ?? (s.l2 ? 0 : [].concat(s.tris ?? [])[s.levels.indexOf(l)])) || 0,
        }));
      if (!s.l2 && L.length > 1) {
        const a = L[0],
          b = L[L.length - 1];
        if (
          (a.error != null && b.error != null && a.error > b.error) ||
          (a.error == null && a.tris && b.tris && a.tris < b.tris)
        )
          L.reverse();
      }
      u.levels = L;
      if (L.some((l, i) => i && l.error == null) || (u.guess && H.bay)) u.src = { ...u.src, l2keep: true };
      if (L.some((l, i) => i && l.error == null)) {
        for (let i = 0; i < L.length; i++) level(u, i, ctx, hint);
        L = u.levels = L.filter((l) => l.mesh);
        for (let i = 1; i < L.length; i++) L[i].error ??= Gm.measureError(L[0].mesh, L[i].mesh, 600);
      }
      let prev = 0;
      L.forEach((l, i) => {
        l.error = prev = i ? Math.max(+l.error || 0, prev * 1.05 + 1e-6) : 0;
        l.t0 = l.tris;
        if (!l.tris) {
          l.guess = true;
          l.est = Math.max(500, u.tris.length * 2.5 ** (L.length - i) * 0.8);
        }
      });
      if (u.guess && u.far !== 'last') {
        if (L.every((l) => l.mesh)) settleFar(u);
        else u.farError = Math.max(prev * 2.5, L.length > 1 ? 0 : 0.006);
      }
      if (u.far !== 'last') u.farError = Math.max(u.farError, prev);
    } else if (s.kind === 'mesh') {
      const m = adopt(u, Gm.toMesh(s.mesh), cage, cage);
      u.levels = Gm.reduce(m, s, u.tris.length).map((l) => ({
        mesh: m,
        indices: l.indices,
        nv: m.n,
        error: l.error,
        tris: l.indices.length / 3,
      }));
      if (u.guess && u.far !== 'last') settleFar(u);
    } else {
      u.state = 2;
      return false;
    }
    if (!u.levels.length) {
      u.state = 2;
      return false;
    }
    if (u.far !== 'last') u.farError = Math.max(u.farError, u.levels[u.levels.length - 1].error);
    u.state = 1;
  } catch (e) {
    warn(`${u.name} failed`, e);
    R.stack ||= String(e?.stack);
    u.state = 2;
  }
  u.ms += now() - t0;
  ctx.buildMs += now() - t0;
  return u.state === 1;
}
function settleFar(u) {
  const L = u.levels,
    last = L[L.length - 1].error;
  if (u.add || u.far === 'none') {
    const b = Gm.boundsOf(L[0].mesh.positions);
    u.farError = Math.max(last * 2, Math.min(0.01, Math.min(...[0, 1, 2].map((k) => b.max[k] - b.min[k]))), 0.001);
  } else
    u.farError = Math.max(
      last * 1.2,
      Gm.measureError({ positions: L[0].mesh.positions, indices: L[0].indices }, u.cage, 600),
      2e-4,
    );
  u.guess = false;
}
/*                                                                             */
function twinKey(u, i) {
  const H = u.H,
    s = u.src;
  if (H.bay || H.soft || !s.l2 || s.perItem || !s.name) return null;
  const C = u.cage,
    P = C.positions,
    q = C.n * 3;
  return [
    s.name,
    s.owner,
    H.name,
    u.tris.length,
    u.t0 ?? u.tris[0],
    C.n,
    P[0],
    P[q >> 1],
    P[q - 1],
    H.parts.length,
    u.levels.length,
    i,
    u.levels[i].error,
  ].join('|');
}
function level(u, i, ctx, hint) {
  const l = u.levels[i];
  if (l.mesh || l.bad) return l.mesh ? l : null;
  if (u.__memIn) {
    u.cage ||= cageOf(u);
    u.__memIn = false;
  }
  const t0 = now();
  const key = l.lazy && !R.strict ? twinKey(u, i) : null,
    tw = key && shared.get(key);
  if (tw) {
    l.vpt = tw.n / Math.max(1, tw.indices.length / 3);
    l.key = key;
    l.mesh = tw;
    l.indices = tw.indices;
    l.nv = tw.n;
    l.tris = tw.indices.length / 3;
    return l;
  }
  try {
    let r = l.make(
      u.H.bay && !u.src.l2
        ? infoOf(u, u.cage, ctx, hint)
        : l.lazy && !u.src.l2
          ? infoOf(u, u.cage, ctx, hint)
          : undefined,
    );
    if (r && typeof r.then === 'function') {
      if (!l.wait) {
        l.wait = true;
        r.then(
          (v) => {
            l.make = () => v;
            l.wait = false;
          },
          (e) => {
            l.bad = true;
            warn(u.name, e);
          },
        );
      }
      return null;
    }
    if (u.H.bay && r && !u.src.pin && !u.src.l2keep) {
      const D = typeof r.data === 'function' ? r.data() : r.mesh && Gm.isBay(r.mesh) ? r.mesh : r;
      if (Gm.isBay(D)) {
        if (!D.idx.length) {
          l.bad = true;
          return null;
        }
        l.ms = now() - t0;
        l.indices = own(D.idx);
        l.mesh = { raw: D, n: D.nv ?? (D.f || D.u).length / 16, indices: l.indices };
        l.nv = l.mesh.n;
        l.tris = D.idx.length / 3;
        u.ms += now() - t0;
        ctx.buildMs += now() - t0;
        return l;
      }
    }
    if (u.raw) {
      l.bad = true;
      return null;
    }
    const m = Gm.toMesh(r);
    if (m) for (const k in m) m[k] = own(m[k]);
    if (!m || !m.indices.length) {
      l.bad = true;
      return null;
    }
    l.mesh = adopt(u, m, u.cage, u.cage);
    l.ms = now() - t0;
    l.indices = m.indices;
    l.nv = m.n;
    l.tris = m.indices.length / 3;
    if (key) {
      shared.set(key, m);
      l.key = key;
    }
  } catch (e) {
    warn(`${u.name} level ${i} failed`, e);
    l.bad = true;
  }
  u.ms += now() - t0;
  ctx.buildMs += now() - t0;
  return l.mesh ? l : null;
}

function packRaw(D) {
  const n = D.nv ?? (D.f || D.u).length / 16,
    F = D.f || new Float32Array(D.u.buffer, D.u.byteOffset, D.u.length),
    U = D.u || new Uint32Array(F.buffer, F.byteOffset, F.length);
  const P = new Float32Array(n * 3),
    ab = new ArrayBuffer(n * 32),
    A = new Uint32Array(ab),
    AF = new Float32Array(ab);
  if (n > (D.idx.length / 3) * 1.2) {
    const map = new Int32Array(n).fill(-1),
      I = new Uint32Array(D.idx.length);
    let m = 0;
    for (let i = 0; i < I.length; i++) {
      const v = D.idx[i];
      if (map[v] < 0) {
        map[v] = m;
        packBay(F, U, v * 16, P, m * 3, A, AF, m * 8);
        m++;
      }
      I[i] = map[v];
    }
    return { n: m, P: P.subarray(0, m * 3), A: A.subarray(0, m * 8), idx: I, rec: null };
  }
  for (let i = 0; i < n; i++) packBay(F, U, i * 16, P, i * 3, A, AF, i * 8);
  return { n, P, A, idx: D.idx, rec: null };
}
function pack(u, l, S) {
  const H = u.H,
    m = l.mesh,
    I = l.indices;
  if (m.raw) return packRaw(m.raw);
  if (H.bay) {
    const U = Gm.toBay(m);
    return packRaw({ u: U, f: new Float32Array(U.buffer), nv: m.n, idx: I });
  }
  if (!H.soft && I.length >= m.n * 2.4) {
    const n = m.n,
      ab = new ArrayBuffer(n * 32),
      A = new Uint32Array(ab),
      AF = new Float32Array(ab),
      N = m.normals,
      uv = m.uvs,
      E = m.edges,
      ao = m.ao,
      pid = m.pid,
      ext = m.ext;
    for (let i = 0; i < n; i++) {
      const o = i * 8,
        p = pid[i],
        q = ao[i];
      AF[o] = uv[i * 2];
      AF[o + 1] = uv[i * 2 + 1];
      AF[o + 2] = E[i];
      A[o + 3] = oct(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
      A[o + 4] = H.p0 + p;
      A[o + 5] = ext[i];
      A[o + 6] = (Math.round(q < 0 ? 0 : q > 1 ? 65535 : q * 65535) | ((H.group[p] || 0) << 16)) >>> 0;
    }
    return { n, P: m.positions.length === n * 3 ? m.positions : m.positions.subarray(0, n * 3), A, idx: I, rec: null };
  }
  const remap = new Int32Array(m.n).fill(-1),
    used = [];
  const idx = new Uint32Array(I.length);
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (remap[v] < 0) {
      remap[v] = used.length;
      used.push(v);
    }
    idx[i] = remap[v];
  }
  const n = used.length,
    P = new Float32Array(n * 3),
    ab = new ArrayBuffer(n * 32),
    A = new Uint32Array(ab),
    AF = new Float32Array(ab),
    N = l.N || m.normals;
  const moving = H.soft;
  const rb = moving ? new ArrayBuffer(n * REC * 4) : null,
    RU = rb && new Uint32Array(rb),
    RF = rb && new Float32Array(rb);
  const C = u.__memIn ? ((u.__memIn = false), (u.cage ||= cageOf(u))) : u.cage,
    CP = C.positions,
    CN = C.normals;
  for (let i = 0; i < n; i++) {
    const v = used[i],
      o = i * 8,
      j = v * 3,
      pid = m.pid[v];
    P[i * 3] = m.positions[j];
    P[i * 3 + 1] = m.positions[j + 1];
    P[i * 3 + 2] = m.positions[j + 2];
    AF[o] = m.uvs[v * 2];
    AF[o + 1] = m.uvs[v * 2 + 1];
    AF[o + 2] = m.edges ? m.edges[v] : 100;
    A[o + 3] = oct(N[j], N[j + 1], N[j + 2]);
    A[o + 4] = H.p0 + pid;
    A[o + 5] = m.ext ? m.ext[v] : 0;
    A[o + 6] = (Math.round(Math.max(0, Math.min(1, m.ao[v])) * 65535) | ((H.group?.[pid] || 0) << 16)) >>> 0;
    if (H.soft) A[o + 7] = A[o + 3];
    if (!moving) continue;
    const r = i * REC,
      to = l.to || m.positions,
      toN = l.toN || N;
    if (H.soft) {
      const B = m.B;
      let a = B.tri[j],
        b = B.tri[j + 1],
        c = B.tri[j + 2],
        wa = B.bary[j],
        wb = B.bary[j + 1],
        wc = B.bary[j + 2];
      const d2 = (x, y) =>
        (CP[x * 3] - CP[y * 3]) ** 2 + (CP[x * 3 + 1] - CP[y * 3 + 1]) ** 2 + (CP[x * 3 + 2] - CP[y * 3 + 2]) ** 2;
      const e0 = d2(a, b),
        e1 = d2(b, c),
        e2 = d2(c, a);
      if (e1 > e0 && e1 >= e2) {
        [a, b, c] = [b, c, a];
        [wa, wb, wc] = [wb, wc, wa];
      } else if (e2 > e0 && e2 > e1) {
        [a, b, c] = [c, a, b];
        [wa, wb, wc] = [wc, wa, wb];
      }
      const qa = Math.round(wa * 65535),
        qb = Math.min(65535 - qa, Math.round(wb * 65535));
      wa = qa / 65535;
      wb = qb / 65535;
      wc = Math.max(0, 1 - wa - wb);
      RU[r] = H.v0 + C.map[a];
      RU[r + 1] = H.v0 + C.map[b];
      RU[r + 2] = H.v0 + C.map[c];
      RU[r + 3] = (qa | (qb << 16)) >>> 0;
      a *= 3;
      b *= 3;
      c *= 3;
      const cx = CP[a] * wa + CP[b] * wb + CP[c] * wc,
        cy = CP[a + 1] * wa + CP[b + 1] * wb + CP[c + 1] * wc,
        cz = CP[a + 2] * wa + CP[b + 2] * wb + CP[c + 2] * wc;
      let nx = CN[a] * wa + CN[b] * wb + CN[c] * wc,
        ny = CN[a + 1] * wa + CN[b + 1] * wb + CN[c + 1] * wc,
        nz = CN[a + 2] * wa + CN[b + 2] * wb + CN[c + 2] * wc,
        L = Math.hypot(nx, ny, nz);
      if (L < 1e-10) {
        nx = 0;
        ny = 1;
        nz = 0;
      } else {
        nx /= L;
        ny /= L;
        nz /= L;
      }
      let ex = CP[b] - CP[a],
        ey = CP[b + 1] - CP[a + 1],
        ez = CP[b + 2] - CP[a + 2];
      const dd = ex * nx + ey * ny + ez * nz;
      ex -= nx * dd;
      ey -= ny * dd;
      ez -= nz * dd;
      if (ex * ex + ey * ey + ez * ez < 1e-14) {
        const ux = Math.abs(ny) > 0.9 ? 1 : 0,
          uy = 1 - ux;
        ex = -nz * uy;
        ey = nz * ux;
        ez = nx * uy - ny * ux;
      }
      L = Math.hypot(ex, ey, ez) || 1;
      ex /= L;
      ey /= L;
      ez /= L;
      const bx = ny * ez - nz * ey,
        by = nz * ex - nx * ez,
        bz = nx * ey - ny * ex;
      const put = (k, x, y, z) => {
        RF[r + k] = x * ex + y * ey + z * ez;
        RF[r + k + 1] = x * bx + y * by + z * bz;
        RF[r + k + 2] = x * nx + y * ny + z * nz;
      };
      const pn = (Q) => {
        const x = Q[j],
          y = Q[j + 1],
          z = Q[j + 2];
        return oct(x * ex + y * ey + z * ez, x * bx + y * by + z * bz, x * nx + y * ny + z * nz);
      };
      put(4, P[i * 3] - cx, P[i * 3 + 1] - cy, P[i * 3 + 2] - cz);
      put(7, to[j] - cx, to[j + 1] - cy, to[j + 2] - cz);
      RU[r + 10] = pn(N);
      RU[r + 11] = pn(toN);
    } else {
      for (let k = 0; k < 3; k++) {
        RF[r + 4 + k] = P[i * 3 + k];
        RF[r + 7 + k] = to[j + k];
      }
      RU[r + 10] = A[o + 3];
      RU[r + 11] = oct(toN[j], toN[j + 1], toN[j + 2]);
    }
  }
  return { n, P, A, idx, rec: RU };
}

export function context(c) {
  R.ctx = c;
}

export function mode(f, target, profile, probe) {
  const b = G.__budget;
  if (target) R.live = true;
  R.mode = probe ? 2 : b?.capture === true && (!b.warming || G.__inCoverRecord) && !target && !profile ? 1 : 0;
}
export const ready = (p) => (R.sys?.ready ? Promise.all([p, R.sys.ready()]).then((a) => a[0]) : p);
let pipeP = null,
  pipe = null,
  pipeDev = null;
function pipeline(device) {
  if (pipeDev === device) return pipeP;
  pipeDev = device;
  pipe = null;
  const mod = device.createShaderModule({ label: 'lod move', code: MOVE });
  return (pipeP = device
    .createComputePipelineAsync({ label: 'lod_move', layout: 'auto', compute: { module: mod, entryPoint: 'lod_move' } })
    .then(
      (p) => (pipe = p),
      (e) => {
        warn('pipeline failed', e);
      },
    ));
}
/*                                                                                   */
export function plan(device, assets, deformers, chars, frameBuf) {
  shared.clear();
  R.headless = !frameBuf;
  if (!cfg.on) return null;
  const t0 = now(),
    ctx = Object.assign(R.ctx || {}, { buildMs: 0, views: null });
  const hosts = [],
    byAsset = new Map(),
    softAssets = new Set(),
    catalog = [];
  const instOf = new Map();
  for (const I of ctx.W?.instances || [])
    for (const e of Object.values(I.assets || {})) {
      if ((I.shots && I.shots.every((x) => x === 'wide')) || /crew-wide:/.test(String(I.id))) continue;
      if (!instOf.has(e.a)) instOf.set(e.a, []);
      instOf.get(e.a).push(I);
    }
  for (const h of deformers) {
    const a = h.desc?.softGeom?.asset;
    if (!a || !h.soft?.rest || (h.ch && !h.ch.exact)) continue;
    softAssets.add(a);
    const g = a.g,
      model = g.model;
    if (!model || (ctx.W && !instOf.has(a))) continue;
    const A = h.au,
      owner = h.ch ? h.ch.C.owner : h.soft.parts;
    const H = {
      name: model.name,
      soft: true,
      h,
      a,
      P: h.soft.rest,
      st: 3,
      I: h.idx.subarray(0, h.indexCount),
      A,
      AF: new Float32Array(A.buffer, A.byteOffset, A.length),
      nOff: 7,
      pidOf: (v) => owner[v],
      units: [],
      insts: instOf.get(a),
      byId: g.byId,
      names: [
        String(h.id)
          .replace(/:soft$/, '')
          .replace(/^.*:/, '')
          .replace(/\d+$/, ''),
      ],
    };
    const Gm2 = h.soft.G;
    if (Gm2?.src) {
      const back = new Int32Array(h.nV).fill(-1),
        M = model.mesh.positions,
        key = (P, o) => P[o] + ',' + P[o + 1] + ',' + P[o + 2];
      let done = false;
      H.orig = (v) => {
        if (!done) {
          done = true;
          const mm = new Map();
          for (let i = M.length / 3 - 1; i >= 0; i--) mm.set(key(M, i * 3), i);
          for (let i = 0; i < h.nV; i++) back[i] = mm.get(key(H.P, i * 3)) ?? 0;
        }
        return back[v];
      };
    }
    prepHost(H, g);
    catalog.push(H);
    try {
      modelHost(H, model);
    } catch (e) {
      warn(model.name, e);
    }
    if (H.units.length) {
      hosts.push(H);
      if (cfg.posed !== false && frameBuf)
        try {
          H.pose = trackPose(device, h);
        } catch (e) {
          warn('posed bounds unavailable', e);
        }
    }
  }
  for (const a of assets) {
    const g = a.g,
      model = g.model;
    if (!model || softAssets.has(a) || !g.ranges?.length || g.ranges[0].set >= 0) continue;
    const b = R.bays.get(model.name);
    if (b) {
      if (!bayWanted(model.name, b)) continue;
      const D = b.D,
        matPart = new Int32Array(1024).fill(-1);
      g.outParts.forEach((p, i) => {
        const k = BAYN.indexOf(String(p.name).replace(/^bay-/, ''));
        if (k >= 0) matPart[k] = i;
      });
      const H = {
        name: 'bay',
        bay: true,
        D,
        a,
        P: D.f,
        st: 16,
        I: D.idx,
        matPart,
        units: [],
        insts: instOf.get(a),
        parts: g.outParts,
        names: ['bay'],
      };
      H.tp = new Int32Array(D.idx.length / 3);
      for (let t = 0; t < H.tp.length; t++) H.tp[t] = matPart[D.u[D.idx[t * 3] * 16 + 15] & 1023];
      H.partIs = (m, p) => m(String(g.outParts[p]?.name).replace(/^bay-/, ''), g.outParts[p], p);
      catalog.push(H);
      try {
        bayHost(H, b);
      } catch (e) {
        warn('bay', e);
      }
      if (H.units.length) hosts.push(H);
      continue;
    }
    if (/^bay-main/.test(model.name || '')) continue;
    const H = {
      name: model.name,
      a,
      P: g.P,
      st: 3,
      I: g.idx.subarray(0, g.ranges[0].count),
      A: g.attr,
      AF: new Float32Array(g.attr.buffer, g.attr.byteOffset, g.attr.length),
      nOff: 3,
      pidOf: (v) => g.attr[v * 8 + 4],
      units: [],
      insts: instOf.get(a),
      byId: g.byId,
      sph: g.spheres?.[0],
    };
    if (!(instOf.get(a) || []).length && ctx.W) continue;
    prepHost(H, g);
    catalog.push(H);
    try {
      modelHost(H, model);
    } catch (e) {
      warn(model.name, e);
    }
    if (H.units.length) hosts.push(H);
  }
  if (!hosts.length) {
    for (const H of catalog) {
      H.nI = H.I.length;
      H.I = H.P = H.A = H.AF = H.D = H.tp = H.taken = H.pidOf = null;
    }
    R.sys = { stats: () => ({ on: true, units: 0, warnings: R.warnings }), list: () => listing(catalog), dirty() {} };
    return null;
  }
  if (!frameBuf) for (let i = hosts.length - 1; i >= 0; i--) if (hosts[i].bay) hosts.splice(i, 1);
  if (hosts.some((h) => h.bay)) bayPipes(device);
  pipeline(device);
  if (frameBuf && cfg.lift !== false) liftPipes(device);
  ctx.frameBuf = frameBuf;
  return makeSystem(
    device,
    hosts,
    ctx,
    catalog,
    !!chars,
    now() - t0,
    deformers.some((h) => h.ch && !h.ch.exact),
  );
}
const listing = (cat) =>
  cat.map((H) => ({
    names: H.names,
    soft: !!H.soft,
    tris: (H.nI ?? H.I.length) / 3,
    units: H.units.length,
    parts: [...new Set((H.parts || []).map((p) => p.name))],
  }));
function prepHost(H, g) {
  const nT = H.I.length / 3;
  H.tp = new Int32Array(nT);
  H.has = new Uint8Array(g.outParts.length);
  for (let t = 0; t < nT; t++) {
    const p = H.pidOf(H.I[t * 3]);
    H.tp[t] = p;
    H.has[p] = 1;
  }
  H.group = H.soft ? null : g.outParts.map((p) => p.groupIndex || 0);
  H.anyExt = false;
  for (let i = 5; i < H.A.length; i += 8)
    if (H.A[i]) {
      H.anyExt = true;
      break;
    }
}
function makeSystem(device, hosts, ctx, catalog, chars, planMs, realChars) {
  const gt0 = hosts.flatMap((h) => h.units).filter((u) => u.gpu),
    gBase = gt0.reduce((s, u) => s + u.tris.length, 0),
    sMB = cfg.sampleMB || (gt0.some((u) => !u.src.displace?.wgsl) ? 16 : gt0.some((u) => u.src.displace?.fn) ? 8 : 1),
    NREC = cfg.recVerts || (R.headless ? 2e6 : 200000);
  const authoredSoft = hosts.some((h) => h.soft && h.units.some((u) => !u.gpu));
  const Q = device.queue,
    total = poolMB() * MB - (gt0.length ? tessSize(gBase, sMB).bytes : 0) - (authoredSoft ? NREC * 48 : 0) - 4 * MB;
  const bh = hosts.find((h) => h.bay),
    hasS = hosts.some((h) => h.soft),
    hasO = hosts.some((h) => !h.soft);
  const blk = chars ? 64 : 32,
    use = realChars ? 64 : 32,
    rb = REC * 4,
    IPR = cfg.ipr || 4.5;
  const softShare = !hasS ? 0 : hasO ? (cfg.softShare ?? 0.75) : 1;
  const per = 44 + IPR * 4 + use * softShare;
  let nv = Math.floor(total / per);
  nv -= nv % 4;
  const lim = Math.floor((device.limits.maxStorageBufferBindingSize * 0.6) / 32);
  if (nv > lim) nv = lim - (lim % 4);
  let softV = Math.floor(nv * softShare);
  softV -= softV % 4;
  const ni = Math.floor((nv * IPR) / 3) * 3,
    va = new Arena(nv),
    ia = new Arena(ni),
    res = new Set();
  const nrec = authoredSoft ? Math.min(nv, NREC) : 0,
    recA = new Arena(nrec);
  let copy = 0;
  for (const H of hosts) if (H.soft && !H.h.ch) copy += H.I.length;
  const nProxy = bh ? bh.a.g.outParts.length : 0,
    bayI = bh ? bh.I.length : 0;
  const S = { softV, hosts, byBatch: new Map() };
  let units = hosts.flatMap((h) => h.units),
    posing = null;
  let sc = null,
    recB = null,
    jobB = null,
    bind = null,
    frameNo = 0,
    bytes = 0,
    tess = null,
    i0 = 0;
  const MAXJ = 8192,
    jobA = new ArrayBuffer(MAXJ * 32),
    JU = new Uint32Array(jobA),
    JF = new Float32Array(jobA);
  const st = {
    tris: 0,
    extra: 0,
    active: 0,
    switches: 0,
    maxPop: 0,
    late: 0,
    evicted: 0,
    q: 0,
    err: 1,
    reach: 2,
    scale: 1,
    cpuMs: 0,
    maxCpu: 0,
    frames: 0,
    peak: 0,
    warmMs: 0,
    built: 0,
    cap: 0,
    gen: 0,
    zoom: 1,
  };
  S.grow = (l, size) =>
    l === 'pos'
      ? nv * 12
      : l === 'attr'
        ? (nv + 2 + (bh ? bh.D.nv * 2 : 0)) * 32
        : l === 'idx'
          ? (copy + 6 + ni + nProxy * 3 + bayI) * 4
          : l === 'prev'
            ? softV
              ? (size / blk + softV) * use - size
              : 0
            : 0;
  S.commit = (scene, nV, nI, idx) => {
    sc = scene;
    S.nV = nV;
    S.nI = nI;
    S.stride = nV - scene.defBase + softV;
    let cAt = nI;
    i0 = nI + copy;
    i0 += (3 - (i0 % 3)) % 3;
    const pI = i0 + ni,
      bI = pI + nProxy * 3;
    for (const H of hosts) {
      const o = H.h || H.a;
      H.v0 = o.v0;
      H.p0 = H.a.p0;
      H.kind = H.bay ? 'bay' : H.soft ? 'soft' : 'rigid';
      H.batch = H.h ? H.h.batch : H.a.r[0].batch;
      const nT = H.I.length / 3,
        order = new Uint32Array(nT);
      let n = 0;
      for (let t = 0; t < nT; t++) if (H.taken[t] < 0) order[n++] = t;
      H.rest = n * 3;
      for (const u of H.units) {
        u.b0 = n * 3;
        for (const t of u.tris) order[n++] = t;
        u.bn = u.tris.length * 3;
      }
      const E = (H.E = new Uint32Array(nT * 3));
      if (H.bay) {
        const g = H.a.g,
          fill = new Uint32Array(nProxy),
          cnt = new Uint32Array(nProxy),
          at = new Uint32Array(nT);
        for (let t = 0; t < nT; t++) cnt[H.tp[t]]++;
        for (let p = 1; p < cnt.length; p++) fill[p] = fill[p - 1] + cnt[p - 1];
        const prox = new Uint32Array(nProxy * 3);
        for (let p = 0; p < nProxy; p++) for (let k = 0; k < 3; k++) prox[p * 3 + k] = idx[H.a.i0 + fill[p] * 3 + k];
        for (let t = 0; t < nT; t++) at[t] = fill[H.tp[t]]++;
        const slot = (nV + nv + 1) & ~1,
          B = (H.B = new Uint32Array(nT * 3));
        for (let i = 0; i < nT; i++) {
          const t = order[i],
            e = at[t] * 3;
          for (let k = 0; k < 3; k++) {
            E[i * 3 + k] = idx[H.a.i0 + e + k];
            B[i * 3 + k] = H.I[t * 3 + k] + slot / 2;
          }
        }
        Q.writeBuffer(scene.bs[1], slot * 32, H.D.u.buffer, H.D.u.byteOffset, H.D.nv * 64);
        Q.writeBuffer(scene.bs[2], bI * 4, B);
        Q.writeBuffer(scene.bs[2], pI * 4, prox);
        globalThis.__mf?.(at, prox);
        const table = new Uint32Array(1024);
        for (let k = 0; k < 1024; k++) table[k] = Math.max(0, H.matPart[k]);
        S.lift = ctx.frameBuf ? makeLift(device, ctx.frameBuf, scene, i0 / 3) : null;
        H.bI = bI;
        H.gpu = bayG = {
          device,
          D: H.D,
          vb: scene.bs[1],
          ib: scene.bs[2],
          pos: scene.bs[0],
          n: nT * 3,
          calls: [bI, nT * 3],
          select() {},
          lod: true,
        };
        S.bay = makeBay(device, ctx.frameBuf, scene, table, pI / 3, nProxy, S.lift);
        H.i0 = H.a.i0;
      } else {
        for (let i = 0; i < nT; i++) for (let k = 0; k < 3; k++) E[i * 3 + k] = H.I[order[i] * 3 + k] + H.v0;
        if (H.soft && !H.h.ch) {
          H.i0 = cAt;
          cAt += E.length;
        } else H.i0 = o.i0;
      }
      Q.writeBuffer(scene.bs[2], H.i0 * 4, E);
      globalThis.__mf?.(order);
      S.byBatch.set(H.batch, H);
      H.state = new Map();
    }
    if (ctx.frameBuf && !S.lift) S.lift = makeLift(device, ctx.frameBuf, scene, i0 / 3);
    const U = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    if (nrec) {
      recB = device.createBuffer({ label: 'lod rec', size: nrec * rb, usage: U });
      jobB = device.createBuffer({ label: 'lod jobs', size: MAXJ * 32, usage: U });
    }
    bytes = nv * 44 + ni * 4 + nrec * rb + (scene.prev.size - (nV - scene.defBase) * blk);
    const gt = units.filter((u) => u.gpu);
    if (gt.length) {
      tess = makeTess(device, scene, S.stride, gBase, sMB);
      for (const u of gt) tess.register(u.src.displace);
      tess.compile();
      bytes += tess.bytes;
    }
    posing = Promise.all(
      hosts.map((H) =>
        H.pose?.load(device).catch((e) => {
          H.pose = null;
          warn('posed bounds unavailable', e);
        }),
      ),
    );
    for (const H of hosts)
      if (R.headless) {
        H.nI = H.I.length;
        H.pool = { res };
      } else keepOwn(H);
    for (const H of catalog)
      if (!H.units.length) {
        H.nI = H.I.length;
        H.I = H.P = H.A = H.AF = H.D = H.tp = H.taken = H.pidOf = null;
      }
    register();
    const leanLog = G[Symbol.for('of.lockgeo.idx')]?.log;
    leanLog?.skip?.([i0, i0 + ni]);
    try {
      warm();
    } catch (e) {
      R.strict = false;
      warming = false;
      warn('warm-up failed', e);
      R.stack ||= String(e?.stack);
    }
    leanLog?.skip?.(null);
    for (const v of ctx.views || []) v.st = null;
    if (!R.headless && !G.__keepSpent) __memInTrim();
  };
  let knob = null,
    qv = null;
  const fixedQ = () => {
    const c = cfg.q ?? G.__cfg?.l2?.q ?? G.__cfg?.q;
    const v = typeof c === 'number' ? c : (c?.['lod.in'] ?? c?.['*']);
    return typeof v === 'number' ? v : null;
  };
  function register() {
    const b = G.__budget;
    if (!b?.add || knob) return;
    try {
      knob = b.add({
        name: 'lod.in',
        kind: 'geometry',
        cost: cfg.cost || COST,
        weight: 1.2,
        min: -1,
        max: 1,
        onCut: true,
        apply: (v) => {
          qv = v;
        },
        stats: () => ({
          triangles: st.tris,
          trianglesMax: trisMax(),
          extra: st.extra,
          covered: +coverage().toFixed(3),
          gpuMB: Math.round(bytes / MB),
        }),
      });
    } catch (e) {
      warn('budget refused lod.in', e);
    }
  }
  const quality = () => {
    const f = cfg.q ?? (knob ? (qv ?? knob.q) : (fixedQ() ?? G.__budget?.q?.() ?? 0.7));
    return Math.max(-1, Math.min(1, +f || 0));
  };
  const baseTris = catalog.reduce((s, H) => s + H.I.length / 3, 0),
    covTris = units.reduce((s, u) => s + Math.max(u.tris.length, u.add ? 1 : 0), 0);
  const coverage = () => (baseTris ? covTris / baseTris : 0);
  const trisMax = () =>
    units.reduce(
      (s, u) =>
        s +
        (u.cl
          ? tess.tris(u.cl, tess.level(u.cl, 1e9, 1, 1e-9))
          : u.levels
            ? u.levels[0].tris || u.levels[0].est || 0
            : 0),
      0,
    );
  const spare = new Map();
  let spareN = 0;
  function drop(r) {
    va.give(r.v, r.n);
    ia.give(r.i, r.ni);
    if (r.moving) recA.give(r.rec, r.n);
    res.delete(r);
    r.l.res = null;
    if (r.l.keepK) r.l.packed = r.l.keepK;
    else if (r.K) {
      r.l.packed = r.K;
      spare.set(r.l, r.ni / 3);
      spareN += r.ni / 3;
      for (const [l, n] of spare) {
        if (spareN <= (cfg.spareTris || 2.5e6)) break;
        spare.delete(l);
        spareN -= n;
        l.packed = null;
      }
    }
  }
  function evict(keep) {
    let old = null;
    for (const r of res) if (r.seen < keep && (!r.pin || R.strict || unpin) && (!old || r.seen < old.seen)) old = r;
    if (!old) return false;
    drop(old);
    st.evicted++;
    return true;
  }
  function take(n, k, soft, most = 1e9) {
    let old = null;
    for (;;) {
      const v = soft ? va.take(n, softV) : va.takeHigh(n);
      if (v >= 0) {
        const i = ia.take(k);
        if (i >= 0) return [v, i];
        va.give(v, n);
      }
      old ||= [...res]
        .filter((r) => r.seen < frameNo && (!r.pin || R.strict || unpin))
        .sort(
          (a, b) =>
            (unpin ? (b.pin ? 1 : 0) - (a.pin ? 1 : 0) : 0) ||
            (b.seen >> 5) - (a.seen >> 5) ||
            (b.K ? 1 : 0) - (a.K ? 1 : 0) ||
            b.seen - a.seen,
        );
      if (!old.length || most-- <= 0) return null;
      for (let got = 0; old.length && got < n / 4;) {
        const r = old.pop();
        got += r.n;
        drop(r);
        st.evicted++;
      }
    }
  }
  let miss = false,
    unpin = false,
    warming = false;
  const VPT = { bay: 0.8, rigid: 1, soft: 0.8 },
    held = [],
    vpt = { ...VPT };
  let heldN = 0;
  function resident(u, l) {
    if (l.res) return l.res;
    const H = u.H;
    const __memInK = (l.packed ||= (!l.mesh && l.keepK) || pack(u, l, S)),
      K = __memInK.open ? __memInK.open() : __memInK;
    if (K.n > (H.soft ? softV : nv) || K.idx.length > ni) {
      l.bad = true;
      l.packed = null;
      warn(`${u.name}: level of ${K.idx.length / 3} triangles exceeds the pool`);
      return null;
    }
    let A = take(K.n, K.idx.length, H.soft);
    if (!A && R.strict) {
      for (const r of [...res]) if (r.seen < frameNo) drop(r);
      A = take(K.n, K.idx.length, H.soft);
    }
    if (!A) {
      l.packed = (!l.mesh && l.keepK) || null;
      miss = true;
      return null;
    }
    const [v, i] = A;
    let rec = -1;
    if (K.rec) {
      rec = recA.take(K.n);
      while (rec < 0 && H.soft && evict(frameNo)) rec = recA.take(K.n);
      if (rec < 0 && H.soft) {
        miss = true;
        l.packed = (!l.mesh && l.keepK) || null;
        va.give(v, K.n);
        ia.give(i, K.idx.length);
        return null;
      }
    }
    const gv = S.nV + v,
      gi = i0 + i;
    Q.writeBuffer(sc.bs[0], gv * 12, K.P.buffer, K.P.byteOffset, K.n * 12);
    Q.writeBuffer(sc.bs[1], gv * 32, K.A);
    if (rec >= 0) Q.writeBuffer(recB, rec * rb, K.rec);
    const X = new Uint32Array(K.idx.length),
      add = H.bay ? (gv | FINE) >>> 0 : gv;
    for (let j = 0; j < X.length; j++) X[j] = K.idx[j] + add;
    Q.writeBuffer(sc.bs[2], gi * 4, X);
    l.vpt = (l.nv || K.n) / Math.max(1, K.idx.length / 3);
    if (K.idx.length > 3000) {
      const r = Math.min(3, l.vpt),
        o = H.kind + u.src.owner;
      u.vpt = r;
      vpt[H.kind] += (r - vpt[H.kind]) * 0.1;
      vpt[o] = vpt[o] ? vpt[o] + (r - vpt[o]) * 0.2 : r;
    }
    const r = {
      l,
      u,
      v,
      i,
      n: K.n,
      ni: K.idx.length,
      gv,
      gi,
      rec,
      moving: rec >= 0,
      seen: frameNo,
      w: H.soft ? -1 : 0,
      K: l.lazy && !R.strict && (l.ms > 8 || l.tris > 50000) ? __memInK : null,
    };
    if (warming && l.lazy) l.keepK = K;
    res.add(r);
    l.res = r;
    st.built++;
    globalThis.__mf?.(X);
    if (r.K !== K && l.keepK !== K) {
      globalThis.__mf?.(K.A, K.rec);
    }
    l.packed = null;
    if (spare.has(l)) {
      spareN -= spare.get(l);
      spare.delete(l);
    }
    hold(l);
    return r;
  }
  let __memInOn = false;
  function __memInTrim() {
    __memInOn = true;
    let n = 0,
      z = 0;
    const used = new Set();
    if (filmSet)
      for (const s of filmSet.values())
        for (const [, L] of s.by)
          for (const [u, A] of L)
            if (!u.cl) for (let i = 1; i < A.length; i += 2) if (u.levels?.[A[i]]) used.add(u.levels[A[i]]);
    for (const H of hosts)
      for (const u of H.units) {
        if (!u.levels) continue;
        for (const l of u.levels)
          if (l.keepK) {
            if (l.mesh) {
              if (l.held) {
                heldN -= l.tris;
                l.held = false;
              }
              l.mesh = l.indices = null;
              if (l.key) shared.delete(l.key);
              n++;
            }
            if (filmSet && !used.has(l) && !l.res) {
              globalThis.__mf?.(l.keepK.A);
              l.keepK = l.packed = null;
              continue;
            }
            {
              const __k = l.keepK;
              l.keepK = __memInZ.packLevel(__k);
              if (l.keepK !== __k && l.res?.K !== __k && (!l.res || l.packed !== __k)) {
                globalThis.__mf?.(__k.A);
              }
            }
            z += l.keepK?.z || 0;
            if (!l.res) l.packed = l.keepK;
          }
        if (
          H.kind === 'rigid' &&
          u.state === 1 &&
          u.cage &&
          u.src.l2 &&
          u.src.kind === 'levels' &&
          !u.gpu &&
          u.levels.every((l) => l.lazy)
        ) {
          u.cage = null;
          u.__memIn = true;
        }
      }
    for (let i = held.length - 1; i >= 0; i--) if (!held[i].held) held.splice(i, 1);
    __memInZ.done();
    G.__memIn = { levels: n, packedMB: Math.round(z / 1048576) };
  }
  function hold(l) {
    if (l.res?.K || (l.keepK && !warming && __memInOn)) {
      l.mesh = l.indices = null;
      if (l.key) shared.delete(l.key);
      return;
    }
    if (l.lazy && !l.held && l.mesh) {
      l.held = true;
      held.push(l);
      heldN += l.tris;
      while (heldN > (cfg.cpuTris || (R.mode === 1 || R.strict || G.M?.vgroup ? 8e6 : 4e5)) && held.length > 1) {
        const o = held.shift();
        heldN -= o.tris;
        o.held = false;
        o.mesh = o.indices = null;
        if (o.key) shared.delete(o.key);
      }
    }
  }
  function openField(u, until = Infinity) {
    const t0 = now();
    try {
      u.steps ||= fieldJob(u);
      for (;;) {
        const r = u.steps.next();
        if (r.done) {
          u.steps = null;
          break;
        }
        if (now() > until) break;
      }
    } catch (e) {
      warn(`${u.name} failed`, e);
      R.stack ||= String(e?.stack);
      u.state = 2;
      u.steps = null;
    }
    ctx.buildMs += now() - t0;
    u.ms += now() - t0;
    return u.state === 4;
  }
  function* fieldJob(u) {
    const H = u.H;
    {
      if (u.src.kind === 'build') {
        if (!open(u, ctx, 0) && !u.gpu) return;
        if (u.src.kind !== 'displace') return;
        yield;
      }
      const cage = u.cage || cageOf(u),
        info = infoOf(u, cage, ctx, 0),
        d = u.src.displace;
      u.cage = null;
      yield;
      const F = yield* fieldSteps(cage, u.src, {
        mode: H.bay ? 2 : H.soft ? 0 : 1,
        v0: H.v0,
        p0: H.p0,
        group: H.group,
        fill: fillOf(H),
        lock: H.bay || d.pinBorder === false ? null : lockOf(u, cage),
        mat: (i) => {
          const M = BAYM.get(BAYN[i]);
          return [M?.[5] || 0, BAYK?.[M?.[0]] || 0];
        },
        edge: Math.max(info.closePixel * 2.5, 0.0006),
        reach: u.far0 === Infinity ? 0.006 : u.far0,
        hv0: u.v0,
        room: 60000,
        hmap: H.orig && (d.height || d.layers?.some((L) => L.height)) ? Uint32Array.from(cage.map, H.orig) : cage.map,
      });
      F.name = u.name;
      F.H = H;
      const size = Math.min(u.cell || 1, H.bay ? 0.5 : H.soft ? (u.sph[3] < 0.3 ? 0.06 : 0.2) : 0.3);
      tess.compile();
      const cl = yield* tess.steps(F, size);
      if (!cl) {
        u.state = 2;
        return false;
      }
      const E = new Uint32Array(u.bn),
        B = u.B && new Uint32Array(u.bn),
        src = u.E,
        bs = u.B;
      let o = 0;
      const subs = [];
      for (const q of cl) {
        const s = {
          H,
          src: u.src,
          name: u.name,
          tris: q.tris.map((t) => u.tris[t]),
          id: 0,
          state: 1,
          levels: [],
          ms: 0,
          cl: q,
          F,
          up: u,
          far: 'base',
          farError: u.farError,
          far0: u.far0,
          b0: u.b0 + o,
          bn: q.tris.length * 3,
        };
        s.near = s.tris;
        s.sph = sphereOf(H, s.tris);
        for (const t of q.tris)
          for (let k = 0; k < 3; k++) {
            E[o] = src[t * 3 + k];
            if (B) B[o] = bs[t * 3 + k];
            o++;
          }
        subs.push(s);
      }
      Q.writeBuffer(sc.bs[2], (H.i0 + u.b0) * 4, E);
      if (B) Q.writeBuffer(sc.bs[2], (H.bI + u.b0) * 4, B);
      if (subs[0]) subs[0].ms = u.ms;
      H.units.splice(H.units.indexOf(u), 1, ...subs);
      H.units.forEach((x, i) => {
        x.id = i;
      });
      H.state.clear();
      H.held = null;
      memo = null;
      units = hosts.flatMap((h) => h.units);
      u.state = 4;
      u.subs = subs;
    }
  }
  const need = (u, k, E, F, may) => u.state === 1 || (may() && open(u, ctx, F != null ? 0 : (E / k) * 2));
  function forced() {
    let f = cfg.force;
    if (f === 'max' || f === 'fine') return 0;
    if (f != null) return f;
    const l = G.__cfg?.l2?.level;
    if (l == null) return null;
    return l === 'max' ? 0 : l === 0 ? 'base' : { l2: l };
  }
  /*                                                              */
  function choose(u, k, E, T, prev, F) {
    const L = u.levels,
      n = L.length;
    if (F != null) return F === 'base' ? n : typeof F === 'object' ? Math.max(0, n - F.l2) : Math.min(n - 1, F | 0);
    if (u.src.l2) E = T;
    const s = k / (E * (u.src.bias || 1)),
      hy = prev >= 0 ? 0.85 : 1;
    const keep = u.src.keep && st.q >= 0;
    const far = (u.farError * k) / (T * (u.src.bias || 1));
    if (!keep && far <= (prev >= 0 && prev < n ? hy : 1)) return n;
    let l = 0;
    while (l + 1 < n && L[l + 1].error * s <= (prev >= 0 && prev <= l ? hy : 1)) l++;
    return l;
  }
  const wants = (u, k, T, F) =>
    F != null ? F !== 'base' : u.src.keep || (u.farError * k) / (T * (u.src.bias || 1)) > (u.guess ? 0.5 : 1);
  let near = 0;
  const edgePx = (q) =>
    cfg.edgePx ? cfg.edgePx * 0.7 : (curve(CURVE.edge, q) * (1 - near) + curve(CURVE.close, q) * near) * cfg.error;
  const driveOf = (dv, f) => {
    if (!dv) return 1;
    let x = 1;
    try {
      x = typeof dv === 'function' ? dv(f.local, f.shot?.id) : dv.value ? dv.value(f.local, f.shot?.id) : 1;
    } catch {}
    x = Math.max(0, Math.min(1, +x || 0));
    return (dv.min || 0) + (1 - (dv.min || 0)) * x;
  };
  const clLevel = (u, k, q, m, F, g = m) =>
    F != null
      ? F === 'base' || u.cl.dead
        ? 0
        : typeof F === 'number'
          ? Math.max(1, Math.min(u.cl.top, Math.ceil(tess.level(u.cl, 1e9, 1, 1e-9)) - F))
          : u.cl.top
      : fade(
          tess.level(
            u.cl,
            k,
            (q === cq
              ? ce
              : ((cq = q), (cr = Math.max(curve(CURVE.reach, q), curve(CURVE.err, q)) * cfg.error), (ce = edgePx(q)))) *
              g,
            cr * m,
          ),
          q,
        );
  const fade = (c, q) => {
    if (c <= 0 || q >= 0.4 || near >= 1 || cfg.floor === false) return c;
    const w = Math.max(near, (q - 0.05) / 0.35);
    return w <= 0 ? 0 : c * w * w * (3 - 2 * w);
  };
  let cq = NaN,
    ce = 0,
    cr = 0;
  const rate = {};
  const rk = (u) => u.H.kind + (u.src.owner || '') + (u.H.bay ? '' : u.H.name);
  function guessMs(u, l) {
    const L = u.levels[l];
    if (L.res || L.mesh || L.packed || !L.lazy) return 0;
    const n = L.tris || L.est || 0;
    let ms = n * Math.min(0.003, rate[rk(u)] || (u.H.bay ? 0.0003 : 0.0015));
    for (let j = l + 1; j < u.levels.length; j++) {
      const o = u.levels[j];
      if (o.ms > 0 && o.tris) {
        ms = Math.max(o.ms, o.ms * Math.max(1, (L.tris || o.tris * 3) / o.tris));
        break;
      }
    }
    if (!u.H.bay && /#\d+$/.test(u.name) && !L.tris) ms = Math.max(ms, l === 0 && u.levels.length > 2 ? 400 : 30);
    return ms;
  }
  function learn(u, l) {
    const L = u.levels[l];
    if (L.ms > 0 && L.tris > 2000 && !L.learnt) {
      L.learnt = true;
      const k = rk(u),
        r = L.ms / L.tris;
      rate[k] = rate[k] ? rate[k] * 0.7 + r * 0.3 : r;
    }
  }
  const build = (u, l) => {
    const r = level(u, l, ctx, 0);
    learn(u, l);
    return r;
  };
  let filmSet = null;
  const EST = { field: 0.002, sample: 0.0008, bay: 0.0004, rigid: 0.001, soft: 0.002, ...(cfg.est || {}) };
  function warm() {
    if (cfg.warm === false || !ctx.film || R.headless) return;
    const t0 = now(),
      q = cfg.filmQ ?? 1;
    let lim = cfg.warmMs ?? 1490,
      E = curve(CURVE.err, q) * cfg.error,
      T = Math.max(E, curve(CURVE.reach, q) * cfg.error);
    let cap = Math.min(cfg.cap ?? curve(CURVE.film, q), (ni / 3) * 0.6),
      vcap = nv * 0.5,
      scap = Math.min(softV, nv) * 0.5,
      more = false,
      most = lim * 0.2;
    const was = R.strict;
    R.strict = true;
    warming = true;
    near = 0;
    cq = NaN;
    frameNo = 1;
    st.q = q;
    const shots = new Map(),
      heap = [],
      leanBake = new Set();
    let ord = 0,
      spent = 0,
      smp = 0,
      pool = 0;
    const less = (a, b) => a.s > b.s || (a.s === b.s && a.o < b.o);
    const push = (x) => {
      x.o = ord++;
      let i = heap.push(x) - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (!less(heap[i], heap[p])) break;
        [heap[i], heap[p]] = [heap[p], heap[i]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0],
        z = heap.pop();
      if (heap.length) {
        heap[0] = z;
        for (let i = 0; ;) {
          let m = i;
          const a = 2 * i + 1,
            b = a + 1;
          if (a < heap.length && less(heap[a], heap[m])) m = a;
          if (b < heap.length && less(heap[b], heap[m])) m = b;
          if (m === i) break;
          [heap[i], heap[m]] = [heap[m], heap[i]];
          i = m;
        }
      }
      return top;
    };
    const area = (u, k) => Math.min(600, Math.max(4, u.sph[3] * k));
    const gain = (u, k, e0, e1) => Math.max(0, Math.min(12, e0 * k) - Math.min(12, e1 * k)) * area(u, k);
    const kOf = (u, V, pad) => {
      const px = pixelAt(V, u.sph[0], u.sph[1], u.sph[2], u.sph[3] * 0.7 + pad);
      return isFinite(px) ? 1 / px : 0;
    };
    const grp = new Map(),
      gk = (u) => {
        const m = /^(.+)#[^#]+$/.exec(u.name || '');
        return m ? u.H.kind + '|' + u.H.name + '|' + m[1] : null;
      };
    for (const H of hosts)
      for (const u of H.units) {
        const g = gk(u);
        if (g && !u.gpu) {
          const G0 = grp.get(g) || grp.set(g, { n: 0, paid: new Set() }).get(g);
          G0.n += Math.max(u.tris.length, 20);
          u.grp = G0;
        }
      }
    const one = new Map();
    for (const H of hosts)
      for (const u of H.units) {
        const g = !u.H.bay && !u.gpu && gk(u);
        if (g) {
          const key = g + '|' + (u.grp1 = hosts.indexOf(H));
          const G1 = one.get(key) || one.set(key, { n: 0, paid: new Set() }).get(key);
          G1.n += u.tris.length;
          u.grp1 = G1;
        } else u.grp1 = null;
      }
    const sizeOf = (u, l) => {
      const L = u.levels[l];
      if (L.tris) return L.tris;
      const n = u.levels.length;
      for (let j = l + 1; j < n; j++) if (u.levels[j].tris && u.levels[j].lazy) return u.levels[j].tris * 3 ** (j - l);
      return Math.max(200, u.tris.length * 2.5 ** (n - l) * 0.8);
    };
    const costOf = (u, l) => {
      const L = u.levels[l];
      if (L.res || L.mesh || !L.lazy) return 0.02;
      let n = sizeOf(u, l);
      const G0 = u.grp;
      if (G0) {
        if (G0.paid.has(l)) return 0.1 + n * 0.00005;
        n = n * Math.min(12, G0.n / Math.max(u.tris.length, 20));
      }
      return 0.3 + n * EST[u.H.kind] * (L.top ? 2 : 1);
    };
    const cost2 = (u, l) => {
      const L = u.levels[l];
      if (L.res || L.mesh || !L.lazy) return 0.02;
      const n = u.levels.length,
        G1 = u.grp1;
      if (G1) return G1.paid.has(l) ? 0.2 + u.tris.length * 0.0003 : 2 + G1.n * 2.2 ** (n - l) * 0.0004;
      return 0.3 + sizeOf(u, l) * (u.H.bay ? 0.0007 : 0.001) * (L.top ? 2 : 1);
    };
    const offer2 = (c) => {
      const u = c.u,
        n = u.levels.length;
      let l = c.l - 1;
      c.w = Math.max(0, c.w);
      while (
        l >= c.w &&
        (u.levels[l].bad || (!u.levels[l].lazy && u.levels[l].tris <= u.tris.length && u.far !== 'last'))
      )
        l--;
      if (l < c.w || (u.levels[l].top && u.H.kind !== 'bay')) return;
      const cost = cost2(u, l);
      if (cost > most) return;
      const e0 = c.l < n ? u.levels[c.l].error : Math.min(u.farError, u.levels[n - 1].error * 2 + 0.004);
      const g =
        (gain(u, c.k, e0, u.levels[l].error) + 0.5 * gain(u, c.k, u.levels[l].error, u.levels[c.w].error)) *
        (u.H.bay ? 1.5 : 4);
      if (g > 0) push({ t: 0, c, l, cost, s: g / (cost + 0.5 + (u.grp1 ? 0 : sizeOf(u, l) * 0.00005)) });
    };
    const offerA = (c) => {
      if (more) return offer2(c);
      const u = c.u,
        n = u.levels.length;
      let l = c.l - 1;
      while (
        l >= c.w &&
        (u.levels[l].bad || (!u.levels[l].lazy && u.levels[l].tris <= u.tris.length && u.far !== 'last'))
      )
        l--;
      if (l < c.w) return;
      const cost = costOf(u, l);
      if (cost > lim * 0.2) return;
      const e0 = c.l < n ? u.levels[c.l].error : Math.min(u.farError, u.levels[n - 1].error * 2 + 0.004),
        g = gain(u, c.k, e0, u.levels[l].error) * (u.H.bay ? 1 : 3) + (c.l === n && u.far === 'last' ? 1 : 0);
      if (g > 0) push({ t: 0, c, l, cost, s: g / (cost + 0.3 + sizeOf(u, l) * 0.00002) });
    };
    const had0 = (s, u, d) => {
      const A = more && s.by.get(u.H)?.get(u);
      return A ? A[A.length - 1] : d;
    };
    const addA = (s, u, k) => {
      if (u.cl || !open(u, ctx, 0)) return;
      const w = choose(u, k, E, T, -1, null),
        l = had0(s, u, u.levels.length);
      if (w < l) offerA({ s, u, k, w, l });
    };
    const offerC = (c) => {
      const u = c.u,
        q0 = u.cl;
      if (c.c >= c.max - 0.02) return;
      const l = Math.min(4, Math.floor(c.c + 0.02) + 1),
        to = Math.min(c.max, l);
      const cost = !u.F.bake || (q0.kept && q0.kept.lv >= l) ? 0.02 : 0.1 + nvOf(l) * q0.n * EST.sample;
      const n = tess.tris(q0, to),
        g = gain(u, c.k, Math.min(u.F.far, (q0.len * 0.25) / (1 << (l - 1))), (q0.len * 0.25) / (1 << l)) * 8 + 2;
      push({ t: 1, c, l, to, cost, s: g / (cost + 0.05 + n * 0.00002) / (more ? 6 : 1) });
    };
    const addF = (s, u, k, V) => {
      for (const x of u.subs || []) {
        if (x.cl.dead) continue;
        const kk = kOf(x, V, x.H.soft ? 0.5 : 0.1) || (x.H.soft ? k * 0.8 : 0);
        if (!kk) continue;
        const max = more ? Math.min(3, clLevel(x, kk, q, 0.8, null)) : Math.min(3, clLevel(x, kk, q, 1, null)),
          c = had0(s, x, 0);
        if (max > c + 0.02) offerC({ s, u: x, k: kk, max, c });
      }
    };
    const seed = (only) => {
      for (const H of hosts) {
        const by = new Map();
        for (const v of localViews(H, ctx)) {
          if (!by.has(v.shot)) by.set(v.shot, []);
          by.get(v.shot).push(v);
        }
        for (const [id, V] of by) {
          if (only && id !== only) continue;
          let s = shots.get(id);
          if (!s) shots.set(id, (s = { id, used: 0, v: 0, sv: 0, by: new Map() }));
          for (const u of H.units) {
            const k = kOf(u, V, H.soft ? 0.6 : 0.1);
            if (!k || !wants(u, k, T, null)) continue;
            if (u.gpu) {
              const cost = 1 + u.tris.length * EST.field,
                g = gain(u, k, Math.min(u.farError, 0.02), 0) * 8 * (u.src.displace?.wgsl ? 2 : 1);
              push({ t: 2, u, k, V, cost, s: g / (cost + 1), sh: s });
            } else addA(s, u, k);
          }
        }
      }
    };
    seed();
    const mark = (s, u, val) => {
      let M = s.by.get(u.H);
      if (!M) s.by.set(u.H, (M = new Map()));
      let A = M.get(u);
      if (!A) M.set(u, (A = []));
      A.push(s.used, val);
    };
    const fits = (s, u, dx, dv) =>
      s.used + dx <= cap &&
      s.v + dv <= vcap &&
      (!u.H.soft || s.sv + dv <= scap) &&
      pool + dx <= (ni / 3) * (more ? 0.8 : 0.7);
    const use = (s, u, dx, dv, fresh) => {
      s.used += dx;
      s.v += dv;
      if (u.H.soft) s.sv += dv;
      if (fresh) pool += dx;
    };
    const run = () => {
      while (heap.length) {
        const x = pop();
        if (!more && x.t === 0 && x.c.u.H.kind === 'rigid') continue;
        if (x.t === 2) {
          const u = x.u,
            cost = u.state === 0 ? x.cost : 0;
          if (spent + cost > lim) continue;
          spent += cost;
          if (u.state === 0) openField(u);
          if (u.state === 4) addF(x.sh, u, x.k, x.V);
          else if (u.state === 1) addA(x.sh, u, x.k);
          continue;
        }
        const c = x.c,
          u = c.u,
          s = c.s;
        if (x.t === 0) {
          const L = u.levels[x.l],
            cost = more ? cost2(u, x.l) : costOf(u, x.l);
          if (spent + cost > lim) continue;
          const had = c.l < u.levels.length ? u.levels[c.l].tris : u.tris.length,
            hv = c.l < u.levels.length ? u.levels[c.l].res?.n || 0 : 0;
          if (!fits(s, u, Math.max(0, sizeOf(u, x.l) - had), 0)) continue;
          spent += cost;
          u.grp?.paid.add(x.l);
          u.grp1?.paid.add(x.l);
          const fresh = !L.res,
            B = L.res ? L : level(u, x.l, ctx, 0);
          if (!B) {
            if (L.bad) offerA(c);
            continue;
          }
          const r = resident(u, B);
          if (!r) continue;
          const dx = Math.max(0, B.tris - had);
          r.pin = true;
          if (!fits(s, u, dx, r.n - hv)) {
            if (fresh) drop(r);
            continue;
          }
          use(s, u, dx, r.n - hv, fresh);
          c.l = x.l;
          mark(s, u, x.l);
          offerA(c);
          continue;
        }
        const q0 = u.cl,
          n0 = tess.tris(q0, c.c),
          n1 = tess.tris(q0, x.to),
          dx = Math.max(0, n1 - Math.max(n0, u.tris.length)),
          dv = (n1 - n0) * 0.8;
        if (!fits(s, u, dx, dv)) continue;
        if (u.F.bake && !(q0.kept && q0.kept.lv >= x.l)) {
          const m = nvOf(x.l) * q0.n * 2,
            m0 = q0.kept ? nvOf(q0.kept.lv) * q0.n * 2 : 0;
          if (spent + x.cost > lim || smp + m - m0 > tess.room * (more ? 1.2 : 0.9)) continue;
          spent += x.cost;
          if (q0.dead || q0.bad) continue;
          q0.kept = { lv: x.l };
          leanBake.add(q0);
          smp += m - m0;
        }
        use(s, u, dx, dv, false);
        c.c = x.to;
        mark(s, u, x.to);
        offerC(c);
      }
    };
    run();
    for (const [id, ms] of Object.entries(cfg.filmMore ?? { work: 550 })) {
      const s = shots.get(id);
      if (!s || !(ms > 0)) continue;
      s.base = s.used;
      more = true;
      heap.length = 0;
      lim = spent + ms;
      most = ms * 0.25;
      E *= 0.6;
      T *= 0.6;
      cap = cfg.cap ?? Math.min(2.2e6, (ni / 3) * 0.65);
      vcap = nv * 0.7;
      scap = Math.min(softV, nv) * 0.7;
      seed(id);
      run();
    }
    for (const q0 of leanBake) {
      const l = q0.kept.lv;
      q0.kept = null;
      tess.keep(q0, l, frameNo);
    }
    for (const H of hosts) for (const u of H.units) if (u.cl) u.cl.cache = null;
    for (const s of shots.values())
      for (const [H, M] of s.by)
        s.by.set(
          H,
          [...M].sort((a, b) => a[0].id - b[0].id),
        );
    filmSet = shots;
    st.filmEst = spent;
    R.strict = was;
    warming = false;
    st.warmMs = now() - t0;
  }
  /*                                                     */
  const filmPick = (A, cap) => {
    let v = -1;
    for (let i = 0; i < A.length && A[i] <= cap; i += 2) v = A[i + 1];
    return v;
  };
  let items = [],
    draws = new Map(),
    jobs = 0,
    gen = [],
    lastT = 0;
  function viewOf(f) {
    const c = f.camera,
      tanY = c.tanHalfY || Math.tan((c.fovY * Math.PI) / 360);
    return { eye: c.position, f: c.forward, r: c.right, u: c.up, tanY, asp: c.aspect || 16 / 9, ppu: 540 / tanY };
  }
  /*                                                        */
  function zoomOf(f) {
    if (f.authored !== false || !ctx.film) return 1;
    try {
      const c = (ctx.camAt || ctx.film.cameraAt)(f.t);
      return Math.max(1, Math.tan((c.fovY * Math.PI) / 360) / Math.tan((f.camera.fovY * Math.PI) / 360));
    } catch {
      return 1;
    }
  }
  const idle = (H) => {
    if (H.gpu) H.gpu.calls = [H.bI, H.nI];
  };
  S.frame = (f, anchor, X) => {
    if (R.mode !== 2) last = [f, anchor, X];
    try {
      let d = frame(f, anchor, X);
      if (R.strict && miss) {
        release();
        for (const r of [...res]) drop(r);
        tess?.clear();
        d = frame(f, anchor, X);
      }
      return d;
    } catch (e) {
      warn('frame failed', e);
      S.err ||= String(e.stack || e);
      release();
      hosts.forEach(idle);
      S.bay?.clear();
      S.lift?.begin();
      jobs = 0;
      tess?.begin();
      return null;
    }
  };
  function release() {
    for (const g of gen) {
      va.give(g[0], g[2]);
      ia.give(g[1], g[3]);
    }
    gen = [];
  }
  const frame = (f, anchor, X) => {
    const t0 = now();
    miss = false;
    unpin = false;
    R.strict = false;
    draws = new Map();
    jobs = 0;
    items = [];
    S.lift?.begin();
    S.bay?.clear();
    lastT = f.t;
    for (let i = 0; i < X.items; i++) {
      const H = S.byBatch.get(X.itBatch[i]);
      if (!H) continue;
      if (H.bay && !(H.gpu.used && S.bay.ok())) continue;
      const o = X.itInst[i] * 4;
      items.push({
        H,
        i,
        F: X.F.f,
        xf: X.F.u[o] * 4,
        key: X.F.u[o + 5],
        inst: X.itInst[i],
        two: X.itFlags[i] & 1,
        posed: !!H.pose?.update(),
      });
    }
    hosts.forEach(idle);
    if (!items.length || !sc) {
      release();
      tess?.begin();
      memo = null;
      return draws;
    }
    const probe = R.mode === 2,
      plan = !probe && !!G.M?.vgroup && !!G.M.group,
      strict = !probe && (R.mode === 1 || !!cfg.sync || settling || next),
      exact = strict || plan,
      F = forced(),
      keepIt = !strict && plan;
    R.strict = strict;
    unpin = !strict && !probe && f.authored === false && G.__budget?.capture !== true;
    frameNo++;
    const q = (st.q = quality()),
      E0 = curve(CURVE.err, q) * cfg.error,
      T0 = Math.max(curve(CURVE.reach, q) * cfg.error, E0);
    const V = viewOf(f),
      reset = f.reset || exact;
    const FS =
      filmSet && F == null && f.authored !== false && !cfg.hold
        ? filmSet.get(ctx.film.shots[f.shotIndex]?.id) || EMPTY
        : null;
    const film = !!FS || (!exact && (f.authored !== false || G.__budget?.capture === true) && cfg.liveFilm !== true);
    const budget = exact
      ? Infinity
      : f.reset
        ? (cfg.cutMs ?? 12)
        : (cfg.sliceMs ?? Math.max(1.5, Math.min(3, G.__budget?.left?.() ?? 2.5)));
    let until = probe || film ? 0 : t0 + budget;
    if (FS && !probe) R.strict = true;
    const off = [anchor[0] - V.eye[0], anchor[1] - V.eye[1], anchor[2] - V.eye[2]];
    const emitDraws = (it, o) => {
      const H = it.H;
      if (o.lift.length) {
        const ls = S.lift.slot(it.F, it.xf, off[0], off[1], off[2]);
        for (let j = 0; j < o.lift.length; j += 2) S.lift.add(ls, o.lift[j], o.lift[j + 1]);
      }
      if (o.bo) {
        H.gpu.calls = o.bo;
        S.bay.set(it.F, it.xf, off, it.inst, it.F[it.inst * 4 + 13], o.fine, it.two);
      }
      draws.set(it.i, o.out);
    };
    const M = memo,
      still = FS
        ? !settling &&
          !probe &&
          M?.fs === FS &&
          frameNo - M.f < M.n &&
          q === M.q &&
          M.items.length === items.length &&
          items.every((it, i) => it.H === M.items[i].H && it.key === M.items[i].key)
        : (!reset || (plan && !f.reset) || (M?.kept && !f.reset && !cfg.sync)) &&
          !probe &&
          M &&
          F == null &&
          frameNo - M.f < M.n &&
          Math.abs(q - M.q) < 0.02 &&
          M.items.length === items.length &&
          Math.abs(V.tanY - M.tanY) < M.tanY * 0.02 &&
          Math.hypot(V.eye[0] - M.eye[0], V.eye[1] - M.eye[1], V.eye[2] - M.eye[2]) < 0.05 &&
          V.f[0] * M.fw[0] + V.f[1] * M.fw[1] + V.f[2] * M.fw[2] > 0.9997 &&
          items.every((it, i) => it.H === M.items[i].H && it.key === M.items[i].key);
    if (still) {
      next = false;
      items.forEach((it, i) => {
        const o = M.items[i];
        it.pick = o.pick;
        if (o.o) emitDraws(it, o.o);
      });
      jobs = M.jobs;
      tess?.again();
      st.frames++;
      st.cpuMs += (now() - t0 - st.cpuMs) * 0.1;
      return draws;
    }
    release();
    tess?.begin();
    memo = null;
    pend = 0;
    if (FS) return filmFrame(FS, f, q, emitDraws, probe, t0);
    let heavy = 0,
      busy = false;
    const canBuild = () => !probe && now() < until;
    const canHeavy = () => exact || (canBuild() && !heavy && frameNo >= pause);
    const afford = (u, l) => exact || F != null || guessMs(u, l) <= (cfg.liveMs ?? 100);
    const runHeavy = (fn) => {
      const a = now();
      const r = fn();
      const d = now() - a;
      if (d > 2) {
        heavy++;
        if (!exact) pause = frameNo + Math.min(20, Math.floor(d / 8));
      }
      return r;
    };
    {
      const zoom = (st.zoom = zoomOf(f));
      near = Math.max(0, Math.min(1, (zoom - 1.3) / 1.2));
      cq = NaN;
    }
    const gate = (u, k) =>
      F != null ? F !== 'base' : u.src.keep || (u.gate0 * k) / (T0 * u.bias0) > (u.guess0 ? 0.5 : 1);
    if (tess && (exact || tess.ok()))
      for (const it of items)
        for (const u of (it.H.pend ||= it.H.units.filter((u) => u.gpu)))
          if (u.gpu && u.state === 0) {
            if (probe || film || (F == null && fade(1, q) <= 0 && !(strict && u.src.kind === 'build'))) continue;
            const k = seen(it, u, V, anchor, true);
            if (k && (strict ? gate(u, k) : u.steps || wants(u, k, T0, F))) {
              if (canBuild()) openField(u, until);
              if (u.gpu && u.state === 0) {
                pend++;
                busy = true;
              }
            }
          }
    const cand = [];
    for (const it of items) {
      const H = it.H;
      let S8 = H.state.get(it.key);
      if (!S8) H.state.set(it.key, (S8 = new Int16Array(H.units.length).fill(-1)));
      it.S = S8;
      it.held = H.held?.get(it.key);
      it.pick = new Array(H.units.length).fill(null);
      it.K = new Float32Array(H.units.length);
      for (const u of H.units) {
        if (u.state === 2 || u.gpu) continue;
        let k = (it.K[u.id] = seen(it, u, V, anchor));
        if (!k) {
          if (!probe) S8[u.id] = -1;
          continue;
        }
        if (film && !u.cl && u.fk?.[f.shot?.id] > k) k = u.fk[f.shot.id];
        if (strict && u.gpu0 && !u.cl && !gate(u, seen(it, u, V, anchor, true) || 0)) continue;
        if (u.cl && strict && F == null) {
          const p = u.up;
          if (p.gkF !== frameNo || p.gkI !== it) {
            p.gkF = frameNo;
            p.gkI = it;
            const pk = fade(1, q) > 0 && seen(it, p, V, anchor, true);
            p.gk = !!pk && gate(p, pk);
          }
          if (!p.gk) continue;
        }
        if (u.cl) {
          if (
            u.cl.dead ||
            (film && u.F.bake && !u.cl.bl) ||
            (F == null && !u.src.keep && (u.F.far * k) / (T0 * (u.src.bias || 1)) <= 1) ||
            F === 'base'
          )
            continue;
          cand.push({ it, ii: it.ii, u, k, g: true });
          continue;
        }
        if (film && u.state !== 1) continue;
        if (strict ? !u.gpu0 && !gate(u, k) : u.state !== 1 && !wants(u, k, T0, F)) continue;
        const was = u.levels;
        if (u.seenF !== frameNo || u.state !== 1) {
          const light = u.src.kind === 'levels';
          if (
            !need(u, k, E0, F, () => (light ? canBuild() : canHeavy() && (runHeavy(() => 0), heavy++, true)), !reset)
          ) {
            if (!probe && u.state === 0) {
              st.late++;
              pend++;
              busy = true;
            }
            continue;
          }
          u.seenF = frameNo;
        }
        cand.push({ it, ii: it.ii, u, k, cen: offAxis, prev: reset || (was && was !== u.levels) ? -1 : S8[u.id] });
      }
    }
    if (reset || q >= hq) hq = q;
    else if (q < hq - 0.05) {
      hq = q;
      for (const H of hosts) for (const A of H.state.values()) A.fill(-1);
      for (const c of cand) c.prev = -1;
    }
    const size = strict
      ? (u, l) => {
          const L = u.levels[l];
          return L && !L.bad ? L.t0 || L.tris || L.est || 0 : 0;
        }
      : (u, l) => (l < u.levels.length ? u.levels[l].tris || u.levels[l].est || 0 : 0);
    const gv = (l) => (l > 2.5 ? 0.64 : l > 1.5 ? 0.74 : l > 0.5 ? 0.95 : 1.5),
      av = (u, l) =>
        strict ? VPT[u.H.kind] : u.levels[l]?.vpt || u.vpt || vpt[(u.vk ||= u.H.kind + u.src.owner)] || vpt[u.H.kind];
    const pick = (qq, m, E, T, keep, g = m) => {
      let sum = 0,
        all = 0,
        soft = 0,
        idx = 0,
        gen = 0;
      for (const c of cand) {
        let n, x, v;
        if (c.g) {
          let l = clLevel(c.u, c.k, qq, m, F, g);
          if (film && c.u.F.bake) l = Math.min(l, c.u.cl.bl);
          if (keep) c.c = l;
          n = tess.tris(c.u.cl, l);
          x = n ? n - c.u.tris.length : 0;
          v = n * gv(l);
          gen += v;
        } else {
          let l = choose(c.u, c.k, E * m, T * m, keep ? c.prev : -1, F);
          if (!exact) while (l < c.u.levels.length && (film ? !c.u.levels[l].res : !afford(c.u, l))) l++;
          if (keep) {
            c.l = l;
            c.m = m;
          }
          n = size(c.u, l);
          x = Math.max(0, n - c.u.tris.length);
          v = n ? n * av(c.u, l) : 0;
        }
        sum += x;
        all += v;
        idx += n;
        if (c.u.H.soft) soft += v;
      }
      return [sum, Math.max(all, (idx * 3) / IPR), soft, gen];
    };
    const room = nv * (exact ? 0.95 : 0.9),
      sroom = softV * (exact ? 0.95 : 0.9);
    const zoom = (st.zoom = zoomOf(f));
    near = Math.max(0, Math.min(1, (zoom - 1.3) / 1.2));
    cq = NaN;
    let cap = cfg.cap ?? curve(CURVE.cap, q);
    if (cfg.cap == null) {
      const fc = curve(CURVE.film, q);
      cap = fc + (cap - fc) * near;
    }
    if (F == null && cfg.cap == null && zoom > 1.3 && q < 1 && cand.length) {
      const full = Math.min(
        pick(1, 1, CURVE.err[2] * cfg.error, Math.max(CURVE.err[2], CURVE.reach[2]) * cfg.error, false)[0],
        CURVE.cap[2],
        room * 1.2,
      );
      const w = near,
        rel = Math.max(full, 1e5) * curve(CURVE.share, q);
      if (rel < cap) cap += (rel - cap) * w;
    }
    let scale = 1,
      gs = 1,
      tries = 0,
      fit = null,
      steady = false;
    const over = (r) => Math.max(r[0] / cap, r[1] / room, sroom ? r[2] / sroom : 0);
    if (!reset && F == null && Math.abs(q - lastQ) < 0.05 && lastS > 1) {
      const r = pick(q, lastS, E0, T0, true, lastG),
        o = over(r);
      if (o <= 1.02 && o > 0.6) {
        scale = lastS;
        gs = lastG;
        fit = r;
        steady = true;
      } else if (o > 1.02) {
        scale = lastS;
        gs = lastG;
      }
    }
    for (let pass = 0; pass < 40 && !steady && !(exact && F == null && !keepIt); pass++) {
      fit = pick(q, scale, E0, T0, true, gs);
      if (F != null) break;
      const o = over(fit);
      if (o <= 1) break;
      if (pass < 12 && (exact || (tries < 2 && canHeavy()))) {
        tries++;
        let learnt = false;
        for (const c of cand
          .filter((c) => !c.g && c.u.levels[c.l]?.guess && !c.u.levels[c.l].tris && !c.u.levels[c.l].bad)
          .sort((a, b) => b.u.levels[b.l].est - a.u.levels[a.l].est)) {
          if (!canHeavy()) break;
          const L = c.u.levels[c.l];
          if (L.tris) continue;
          if (runHeavy(() => level(c.u, c.l, ctx, 1 / c.k))) {
            learnt = true;
            learn(c.u, c.l);
          } else if (!L.wait) L.est = 0;
          if (!exact) break;
        }
        if (learnt) continue;
      }
      const up = Math.max(1.06, Math.min(2, Math.pow(o, 0.45)));
      if (fit[3] > 0 && sroom && fit[2] / sroom > Math.max(fit[0] / cap, fit[1] / room)) gs *= up;
      else {
        scale *= up;
        gs *= up;
      }
    }
    if (exact && F == null && !keepIt) {
      for (const c of cand)
        if (!c.g) {
          const w = choose(c.u, c.k, E0, T0, -1, F);
          for (let l = w; l < c.u.levels.length; l++) {
            const L = c.u.levels[l];
            if (!L.guess || L.tris || L.bad) continue;
            if (!level(c.u, l, ctx, 0)) {
              if (!L.wait) L.est = 0;
              continue;
            }
            hold(L);
          }
        }
      scale = gs = 1;
      for (let pass = 0; pass < 40; pass++) {
        fit = pick(q, scale, E0, T0, true, gs);
        const o = over(fit);
        if (o <= 1) break;
        const up = Math.max(1.06, Math.min(2, Math.pow(o, 0.45)));
        if (fit[3] > 0 && sroom && fit[2] / sroom > Math.max(fit[0] / cap, fit[1] / room)) gs *= up;
        else {
          scale *= up;
          gs *= up;
        }
      }
    }
    if (!steady && scale > 1 && F == null && fit[3] > 0 && over(fit) < 0.97) {
      const lim = (1 + over(fit)) / 2;
      for (let g2 = Math.max(1, gs / 1.6); g2 < gs * 0.99; g2 *= exact ? 1.07 : 1.15)
        if (over(pick(q, scale, E0, T0, false, g2)) <= lim) {
          gs = g2;
          fit = pick(q, scale, E0, T0, true, gs);
          break;
        }
    }
    if (scale > 1 && F == null) {
      let [sum, all, soft] = fit;
      const back = [];
      for (const c of cand) {
        if (c.g) continue;
        const w = choose(c.u, c.k, E0, T0, c.prev, F);
        if (w < c.l) {
          c.w = w;
          c.p =
            (c.u.levels[c.l]?.error ?? c.u.farError) *
            c.k *
            (c.u.src.l2 ? 1 : 1.5) *
            (c.prev >= 0 && c.prev < c.l ? 2 : 1) *
            (c.cen ?? 1);
          back.push(c);
        }
      }
      back.forEach((c, i) => {
        c.o = i;
        c.p = Math.min(c.p, 1e9);
      });
      back.sort((a, b) => b.p - a.p || a.o - b.o);
      for (const c of back) {
        const u = c.u,
          n0 = size(u, c.l),
          x0 = Math.max(0, n0 - u.tris.length),
          v0 = n0 ? Math.max(n0 * av(u, c.l), (n0 * 3) / IPR) : 0;
        for (let l = c.w; l < c.l; l++) {
          const L = u.levels[l];
          if (L.bad || (film && !L.res) || !afford(u, l)) continue;
          if (!exact && L.guess && !L.tris) {
            if (canHeavy() && !L.wait) {
              if (!runHeavy(() => level(u, l, ctx, 1 / c.k)) && !L.wait) {
                L.est = 0;
                continue;
              }
              learn(u, l);
            } else {
              pend++;
              continue;
            }
          }
          if (L.guess && !L.tris && exact && !L.wait) {
            if (!level(u, l, ctx, 1 / c.k) && !L.wait) {
              L.est = 0;
              continue;
            }
          }
          const n = size(u, l),
            dx = Math.max(0, n - u.tris.length) - x0,
            dv = Math.max(n * av(u, l), (n * 3) / IPR) - v0;
          if (sum + dx > cap || all + dv > room || (u.H.soft && soft + dv > sroom)) continue;
          sum += dx;
          all += dv;
          if (u.H.soft) soft += dv;
          c.l = l;
          c.m = 1;
          break;
        }
      }
    }
    lastS = scale;
    lastG = gs;
    lastQ = q;
    st.scale = scale;
    st.err = E0 * scale;
    st.reach = T0 * scale;
    st.cap = cap;
    cand.forEach((c, i) => {
      c.o = i;
      c.s = Math.min(c.u.farError, 1e3) * c.k;
    });
    cand.sort((a, b) => b.s - a.s || a.o - b.o);
    for (const c of cand)
      if (!c.g) {
        const L = c.u.levels[c.l];
        if (L?.res) L.res.seen = frameNo;
      }
    let tris = 0,
      extra = 0,
      act = 0,
      gt = 0,
      smp = 0;
    if (unpin && budget > 0) until = Math.max(until, now() + (cfg.sliceMs ?? cfg.buildMs ?? 3));
    const fields = new Map();
    for (const c of cand) {
      const { u, it } = c;
      if (c.g) {
        if (c.c <= 0.02) continue;
        const want = Math.min(4, Math.ceil(c.c - 0.02));
        let ok = true;
        if (strict) {
          const m = tess.need(u.cl, want);
          if (m && u.cl.seen !== frameNo) {
            if (smp + m > tess.room) continue;
            smp += m;
          }
          if (m && u.cl.seen === frameNo && u.cl.bl > want) {
            /*                                 */
          } else ok = tess.prepare(u.cl, want, Infinity, frameNo, true);
          if (!ok) {
            if (u.cl.full) miss = true;
            continue;
          }
        } else if (film) u.cl.seen = frameNo;
        else if (u.cl.bl < want || !u.F.bake) {
          const a = now();
          ok = tess.prepare(u.cl, want, until, frameNo);
          const d = now() - a;
          if (d > 0.05) {
            ctx.buildMs += d;
            u.ms += d;
          }
          if (u.cl.job || (u.F.bake && u.cl.bl < want && !u.cl.bad && !u.cl.full)) {
            busy = true;
            pend++;
          }
        } else u.cl.seen = frameNo;
        if (!ok) {
          if (!probe && !u.cl.bad) st.late++;
          continue;
        }
        let cc = c.c;
        if (u.F.bake) cc = Math.min(cc, u.cl.bl + (exact ? 0 : 0.0));
        if (!exact && !film && !f.reset && u.F.bake) {
          const p = u.cl.shown ?? 0;
          if (cc > p + 0.34) {
            cc = p + 0.34;
            busy = true;
          }
        }
        u.cl.shown = cc;
        let M = fields.get(it);
        if (!M) fields.set(it, (M = new Map()));
        let L = M.get(u.F);
        if (!L) M.set(u.F, (L = []));
        L.push([u.cl, cc, u]);
        continue;
      }
      const n = u.levels.length;
      let l = c.l,
        r = null;
      if (film && c.prev >= 0 && c.prev !== l && !f.reset && (c.prev >= n || u.levels[c.prev]?.res)) l = c.prev;
      if (cfg.hold && it.held?.[u.id] >= 0) l = it.held[u.id];
      if (l < n) {
        if (
          !exact &&
          !film &&
          !u.levels[l].res &&
          !u.levels[l].mesh &&
          !u.levels[l].packed &&
          !u.levels[l].bad &&
          l < n - 1
        ) {
          let have = -1,
            low = l;
          for (let j = l + 1; j < n; j++) {
            const L = u.levels[j];
            if (L.res || L.mesh || L.packed) {
              have = j;
              break;
            }
            if (!L.bad) low = j;
          }
          const to = have < 0 ? low : have - 1;
          if (to > l && !u.levels[to].bad) {
            l = to;
            busy = true;
            pend++;
          }
        }
        for (; l < n; l++) {
          const L = u.levels[l];
          if (L.res) {
            r = L.res;
            break;
          }
          if (L.bad) continue;
          if (film) continue;
          if (probe || (!L.mesh && !L.packed && !canHeavy())) {
            if (!probe) {
              st.late++;
              busy = true;
              pend++;
            }
            continue;
          }
          if (
            (L.mesh || L.packed || (runHeavy(() => level(u, l, ctx, 1 / c.k)) && (learn(u, l), true))) &&
            (r = resident(u, L))
          )
            break;
        }
      }
      if (!probe) {
        if (c.prev >= 0 && c.prev !== l && !f.reset) {
          st.switches++;
          if (!u.morph) {
            const e = (l < n && c.prev < n ? u.levels[Math.max(l, c.prev)].error : u.farError) * c.k;
            if (isFinite(e)) st.maxPop = Math.max(st.maxPop, e);
          }
        }
        it.S[u.id] = l;
      }
      if (!r) continue;
      r.seen = frameNo;
      it.pick[u.id] = r;
      it.any = true;
      act++;
      tris += r.ni / 3;
      extra += Math.max(0, r.ni / 3 - u.tris.length);
      if (r.moving) {
        const w = 0;
        if (r.jf === frameNo) {
          if (w < r.w) {
            r.w = w;
            for (let j = r.j0; j < r.j1; j++) JF[j * 8 + 4] = w;
          }
          continue;
        }
        r.jf = frameNo;
        r.j0 = r.j1 = jobs;
        if (!u.H.soft && r.w === w) continue;
        r.w = w;
        for (let o = 0; o < r.n && jobs < MAXJ; o += 256) {
          const j = jobs++ * 8;
          JU[j] = r.rec + o;
          JU[j + 1] = Math.min(256, r.n - o);
          JU[j + 2] = u.H.soft ? 0 : 1;
          JU[j + 3] = o;
          JF[j + 4] = w;
          JU[j + 5] = sc.defBase;
          JU[j + 6] = S.stride;
          JU[j + 7] = (r.gv - r.rec) >>> 0;
        }
        r.j1 = jobs;
      }
    }
    let full = false,
      driven = false;
    if (tess && (tess.ok() || exact))
      for (const [it, M] of fields) {
        for (const [Fd, L] of M) {
          let est = 0;
          for (const [q, c] of L) est += tess.tris(q, Math.min(4, c + 0.5));
          const bv = Math.ceil(est * 1.1) + 256,
            bi = est * 3,
            A0 = take(bv, bi, it.H.soft, 400),
            B = A0 ? A0[0] : -1,
            BI = A0 ? A0[1] : -1;
          let uv = 0,
            ui = 0;
          const alloc = (n, k) => {
            if (BI >= 0 && uv + n <= bv && ui + k <= bi) {
              const r = [S.nV + B + uv, i0 + BI + ui];
              uv += n;
              ui += k;
              return r;
            }
            if (full) return null;
            const A = take(n, k, it.H.soft);
            if (!A) {
              full = true;
              miss = true;
              return null;
            }
            gen.push([A[0], A[1], n, k]);
            return [S.nV + A[0], i0 + A[1]];
          };
          if (Fd.drive) driven = true;
          const out = tess.emit(Fd, L, alloc, driveOf(Fd.drive, f));
          if (BI >= 0) {
            va.give(B + uv, bv - uv);
            ia.give(BI + ui, bi - ui);
            gen.push([B, BI, uv, ui]);
          }
          out.forEach((o, j) => {
            if (!o) return;
            const u = L[j][2];
            it.pick[u.id] = { gi: o[0], ni: o[1] };
            it.any = true;
            act++;
            tris += o[1] / 3;
            gt += o[1] / 3;
            extra += Math.max(0, o[1] / 3 - u.tris.length);
          });
        }
      }
    if (!probe) {
      st.tris = tris;
      st.extra = extra;
      st.gen = gt;
      st.active = act;
      st.peak = Math.max(st.peak, extra);
      st.frames++;
    }
    for (const it of items) {
      const H = it.H;
      if (!it.any && !(strict && H.soft && !H.h.ch)) continue;
      const out = [],
        bo = H.gpu ? [] : null,
        fine = [],
        lift = [];
      let run = 0,
        len = H.rest;
      const flush = () => {
        if (len) {
          out.push(H.i0 + run, len);
          bo?.push(H.bI + run, len);
        }
        len = 0;
      };
      const U = H.units;
      for (let j = 0; j < U.length; j++) {
        const u = U[j],
          r = it.pick[j];
        if (u.bn) {
          if (r && u.far !== 'keep') {
            flush();
            run = u.b0 + u.bn;
            if (S.lift && u.src.lift !== false && lifts(u, it)) lift.push(H.i0 + u.b0, u.bn);
          } else len += u.bn;
        }
        if (r) {
          const L = bo ? fine : out,
            m = L.length;
          if (m && L[m - 2] + L[m - 1] === r.gi) L[m - 1] += r.ni;
          else L.push(r.gi, r.ni);
        }
      }
      flush();
      if (bo) {
        for (let j = 0; j < fine.length; j++) bo.push(fine[j]);
        if (!out.length) out.push(H.i0, 0);
      }
      emitDraws(it, (it.o = { out, bo, fine, lift }));
    }
    if (!probe) next = false;
    if ((!exact || keepIt) && !probe && F == null && !cfg.hold && !driven)
      memo = {
        kept: keepIt,
        f: frameNo,
        n: keepIt ? 600 : busy ? (unpin && budget > 0 ? 1 : 2) : 8,
        q,
        items,
        jobs,
        tanY: V.tanY,
        eye: [...V.eye],
        fw: [...V.f],
      };
    if (!probe) {
      const d = now() - t0;
      st.cpuMs += (d - st.cpuMs) * 0.1;
      if (d > st.maxCpu) st.maxCpu = d;
    }
    return draws;
  };
  const EMPTY = { by: new Map(), used: 0 };
  function filmFrame(FS, f, q, emitDraws, probe, t0) {
    near = 0;
    cq = NaN;
    st.zoom = 1;
    const cap =
      cfg.cap ??
      (q >= (cfg.filmQ ?? 1)
        ? Infinity
        : curve(CURVE.film, q) *
          (FS.base && q > 0
            ? 1 +
              (FS.used / Math.max(FS.base, curve(CURVE.film, 1)) - 1 > 0
                ? FS.used / Math.max(FS.base, curve(CURVE.film, 1)) - 1
                : 0) *
                q
            : 1));
    st.cap = isFinite(cap) ? cap : FS.used;
    let tris = 0,
      extra = 0,
      act = 0,
      gt = 0,
      full = false,
      driven = false;
    const lists = items.map((it) => {
      it.pick = new Array(it.H.units.length).fill(null);
      it.K = null;
      return FS.by.get(it.H) || [];
    });
    items.forEach((it, i) => {
      for (const [u, A] of lists[i]) {
        const v = filmPick(A, cap);
        if (v >= 0 && !u.cl && u.levels[v].res) u.levels[v].res.seen = frameNo;
      }
    });
    items.forEach((it, i) => {
      const fields = new Map();
      for (const [u, A] of lists[i]) {
        const v = filmPick(A, cap);
        if (v < 0) continue;
        if (u.cl) {
          const c = fade(v, q);
          if (c <= 0.02 || !tess.show(u.cl, frameNo)) continue;
          let L = fields.get(u.F);
          if (!L) fields.set(u.F, (L = []));
          L.push([u.cl, c, u]);
          continue;
        }
        const L = u.levels[v];
        let r = L.res;
        if (!r) {
          if (L.packed || L.mesh || level(u, v, ctx, 0)) r = resident(u, L);
          if (!r) continue;
          r.pin = true;
        }
        r.seen = frameNo;
        it.pick[u.id] = r;
        it.any = true;
        act++;
        tris += r.ni / 3;
        extra += Math.max(0, r.ni / 3 - u.tris.length);
        if (r.moving && r.jf !== frameNo) {
          r.jf = frameNo;
          for (let o = 0; o < r.n && jobs < MAXJ; o += 256) {
            const j = jobs++ * 8;
            JU[j] = r.rec + o;
            JU[j + 1] = Math.min(256, r.n - o);
            JU[j + 2] = 0;
            JU[j + 3] = o;
            JF[j + 4] = 0;
            JU[j + 5] = sc.defBase;
            JU[j + 6] = S.stride;
            JU[j + 7] = (r.gv - r.rec) >>> 0;
          }
        }
      }
      for (const [Fd, L] of fields) {
        let est = 0;
        for (const [c0, c] of L) est += tess.tris(c0, Math.min(4, c + 0.5));
        const bv = Math.ceil(est * 1.1) + 256,
          bi = est * 3,
          A0 = take(bv, bi, it.H.soft, 400),
          B = A0 ? A0[0] : -1,
          BI = A0 ? A0[1] : -1;
        let uv = 0,
          ui = 0;
        const alloc = (n, k) => {
          if (BI >= 0 && uv + n <= bv && ui + k <= bi) {
            const r = [S.nV + B + uv, i0 + BI + ui];
            uv += n;
            ui += k;
            return r;
          }
          if (full) return null;
          const A = take(n, k, it.H.soft);
          if (!A) {
            full = true;
            miss = true;
            return null;
          }
          gen.push([A[0], A[1], n, k]);
          return [S.nV + A[0], i0 + A[1]];
        };
        if (Fd.drive) driven = true;
        const out = tess.emit(Fd, L, alloc, driveOf(Fd.drive, f));
        if (BI >= 0) {
          va.give(B + uv, bv - uv);
          ia.give(BI + ui, bi - ui);
          gen.push([B, BI, uv, ui]);
        }
        out.forEach((o, j) => {
          if (!o) return;
          const u = L[j][2];
          it.pick[u.id] = { gi: o[0], ni: o[1] };
          it.any = true;
          act++;
          tris += o[1] / 3;
          gt += o[1] / 3;
          extra += Math.max(0, o[1] / 3 - u.tris.length);
        });
      }
    });
    if (!probe) {
      st.tris = tris;
      st.extra = extra;
      st.gen = gt;
      st.active = act;
      st.peak = Math.max(st.peak, extra);
      st.frames++;
    }
    for (const it of items) {
      const H = it.H;
      if (!it.any && !(H.soft && !H.h.ch)) continue;
      const out = [],
        bo = H.gpu ? [] : null,
        fine = [],
        lift = [];
      let run = 0,
        len = H.rest;
      const flush = () => {
        if (len) {
          out.push(H.i0 + run, len);
          bo?.push(H.bI + run, len);
        }
        len = 0;
      };
      const U = H.units;
      for (let j = 0; j < U.length; j++) {
        const u = U[j],
          r = it.pick[j];
        if (u.bn) {
          if (r && u.far !== 'keep') {
            flush();
            run = u.b0 + u.bn;
            if (S.lift && u.src.lift !== false && (u.cl ? !(u.cl.low > -0.001) : true)) {
              const m = lift.length;
              if (m && lift[m - 2] + lift[m - 1] === H.i0 + u.b0) lift[m - 1] += u.bn;
              else lift.push(H.i0 + u.b0, u.bn);
            }
          } else len += u.bn;
        }
        if (r) {
          const L = bo ? fine : out,
            m = L.length;
          if (m && L[m - 2] + L[m - 1] === r.gi) L[m - 1] += r.ni;
          else L.push(r.gi, r.ni);
        }
      }
      flush();
      if (bo) {
        for (let j = 0; j < fine.length; j++) bo.push(fine[j]);
        if (!out.length) out.push(H.i0, 0);
      }
      emitDraws(it, (it.o = { out, bo, fine, lift }));
    }
    if (!probe) {
      next = false;
      if (!driven && !settling) memo = { fs: FS, f: frameNo, n: 120, q, items, jobs };
      const d = now() - t0;
      st.cpuMs += (d - st.cpuMs) * 0.1;
      if (d > st.maxCpu) st.maxCpu = d;
    }
    return draws;
  }
  let pause = 0,
    hq = 0,
    memo = null,
    lastS = 1,
    lastG = 1,
    lastQ = 0,
    pend = 0,
    last = null,
    settling = false,
    next = false;
  const lifts = (u, it) => {
    const k = it.K[u.id];
    return u.cl
      ? !(u.cl.low > -0.001) && u.sph[3] * k > 8
      : u.sph[3] * k > 16 && (u.src.lift === true || u.farError * k > 2);
  };
  let offAxis = 1;
  /*                                                           */
  function seen(it, u, V, anchor, wide) {
    const H = it.H,
      M = it.F,
      o = it.xf,
      sc3 = (it.sc3 ||= Math.hypot(M[o], M[o + 4], M[o + 8]) || 1),
      hs = H.soft ? H.h.sphere : null;
    const ps = it.posed && !u.add ? H.pose.sphere(u, H.I) : null,
      s = ps || u.sph;
    let x = M[o] * s[0] + M[o + 1] * s[1] + M[o + 2] * s[2] + M[o + 3] + anchor[0] - V.eye[0],
      y = M[o + 4] * s[0] + M[o + 5] * s[1] + M[o + 6] * s[2] + M[o + 7] + anchor[1] - V.eye[1],
      z = M[o + 8] * s[0] + M[o + 9] * s[1] + M[o + 10] * s[2] + M[o + 11] + anchor[2] - V.eye[2];
    let r = s[3] * sc3,
      rr = r * 0.7;
    if (ps) {
      if (wide) r += 0.2;
      rr = Math.max(0, r - H.pose.pad) * 0.7;
    } else if (hs) {
      const hx = hs[0] - V.eye[0],
        hy = hs[1] - V.eye[1],
        hz = hs[2] - V.eye[2];
      if (wide || H.units.length === 1 || Math.hypot(x - hx, y - hy, z - hz) > hs[3]) {
        x = hx;
        y = hy;
        z = hz;
        r = Math.max(r, hs[3] * (wide || H.units.length === 1 ? 1 : 0.6));
        rr = r * 0.5;
      } else if (u.cl) {
        r = r + hs[3] * 0.35;
        rr = s[3] * sc3 + hs[3] * 0.15;
      } else {
        r = r * 1.25 + 0.05;
        rr = r * 0.7;
      }
    }
    const fz = x * V.f[0] + y * V.f[1] + z * V.f[2],
      pad = r * 1.05 + 0.02,
      ty = Math.max(fz, 0) * V.tanY;
    if (
      fz < -pad ||
      Math.abs(x * V.r[0] + y * V.r[1] + z * V.r[2]) > ty * V.asp + pad * 1.05 ||
      Math.abs(x * V.u[0] + y * V.u[1] + z * V.u[2]) > ty + pad
    )
      return 0;
    {
      const ax = Math.max(0, Math.abs(x * V.r[0] + y * V.r[1] + z * V.r[2]) - r * 0.5) / (ty * V.asp + 1e-6),
        ay = Math.max(0, Math.abs(x * V.u[0] + y * V.u[1] + z * V.u[2]) - r * 0.5) / (ty + 1e-6);
      offAxis = 1 / (1 + 2 * Math.max(ax, ay) ** 2);
    }
    return (V.ppu / Math.max(Math.hypot(x, y, z) - rr, 0.1)) * sc3;
  }
  S.encode = (enc, T, vis) => {
    S.lift?.target(T, vis);
    tess?.encode(enc, lastT);
    if (!jobs || !pipe) return;
    bind ||= device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [recB, jobB, sc.bs[0], sc.bs[1], sc.prev].map((b, binding) => ({ binding, resource: { buffer: b } })),
    });
    Q.writeBuffer(jobB, 0, jobA, 0, jobs * 32);
    const p = enc.beginComputePass({ label: 'lod move' });
    p.setPipeline(pipe);
    p.setBindGroup(0, bind);
    p.dispatchWorkgroups(4, Math.min(jobs, 32768), 1);
    p.end();
    jobs = 0;
  };
  S.draw = (pass) => {
    try {
      S.bay?.draw(pass);
    } catch (e) {
      warn('bay draw failed', e);
    }
  };
  S.fix = (enc, T, vis) => {
    try {
      S.bay?.fix(enc, T, vis);
    } catch (e) {
      warn('bay fix failed', e);
    }
  };
  S.ready = () =>
    Promise.all([
      pipeP,
      ctx.frameBuf && cfg.lift !== false ? liftPipes(device) : null,
      bh ? bayPipes(device) : null,
      tess?.compile(),
      posing,
    ]);
  S.pending = () => pend + (last && Math.abs(quality() - st.q) >= 0.02 ? 1 : 0);
  /*                                                                */
  S.settle = async () => {
    await S.ready();
    if (last)
      for (let i = 0; i < 3; i++) {
        memo = null;
        settling = true;
        try {
          S.frame(...last);
        } finally {
          settling = false;
        }
        if (!units.some((u) => u.state === 3)) break;
        await new Promise((r) => setTimeout(r, 20));
      }
    memo = null;
    release();
    tess?.begin();
    jobs = 0;
    next = true;
    return pend;
  };
  S.dirty = () => {
    memo = null;
    lastS = lastG = 1;
    for (const H of hosts) H.state.clear();
    st.maxCpu = 0;
  };
  S.list = () => listing(catalog);
  S.hold = (on) => {
    cfg.hold = on;
    for (const H of hosts) H.held = on ? new Map([...H.state].map(([k, v]) => [k, v.slice()])) : null;
  };
  S.stats = (full) => {
    const kinds = {};
    for (const H of hosts) {
      const k = (kinds[H.kind] ||= { hosts: 0, units: 0, built: 0, base: 0, drawn: 0, active: 0 });
      k.hosts++;
      for (const u of H.units) {
        k.units++;
        k.base += u.tris.length;
        if (u.state === 1) k.built++;
      }
      for (const it of items)
        if (it.H === H && it.pick)
          for (const r of it.pick)
            if (r) {
              k.drawn += r.ni / 3;
              k.active++;
            }
    }
    const o = {
      on: true,
      q: +st.q.toFixed(3),
      errorPx: +st.err.toFixed(2),
      reachPx: +st.reach.toFixed(2),
      cap: Math.round(st.cap),
      zoom: +st.zoom.toFixed(2),
      units: units.length,
      active: st.active,
      triangles: st.tris,
      extra: st.extra,
      generated: st.gen,
      peakExtra: st.peak,
      trianglesMax: trisMax(),
      covered: +coverage().toFixed(3),
      coveredBase: covTris,
      totalBase: baseTris,
      gpuMB: +(bytes / MB).toFixed(1),
      pool: {
        posed: hosts.filter((H) => H.pose).length,
        capTris: Math.round(ni / 3),
        usedTris: Math.round(ia.used / 3),
        capVerts: nv,
        usedVerts: va.used,
        softVerts: softV,
      },
      kinds,
      lifted: S.lift?.tris || 0,
      pending: pend,
      switches: st.switches,
      maxSwitchPx: +st.maxPop.toFixed(2),
      late: st.late,
      evicted: st.evicted,
      planMs: Math.round(planMs),
      warmMs: Math.round(st.warmMs),
      filmEst: Math.round(st.filmEst || 0),
      filmSet: filmSet ? Object.fromEntries([...filmSet].map(([k, s]) => [k, Math.round(s.used)])) : null,
      buildMs: Math.round(ctx.buildMs),
      cpuMs: +st.cpuMs.toFixed(2),
      maxCpuMs: +st.maxCpu.toFixed(1),
      warnings: R.warnings.slice(),
      ...(S.err || R.stack ? { stack: S.err || R.stack } : {}),
    };
    if (full)
      o.list = units.map((u) => ({
        host: u.H.name,
        name: u.name,
        kind: u.cl ? 'gpu' : u.src.kind,
        state: u.state,
        base: u.tris.length,
        far: +(u.farError * 1000).toFixed(2),
        levels: u.cl
          ? [[tess.tris(u.cl, u.cl.shown || 0), 0]]
          : u.levels?.map((l) => [l.tris || 0, +(l.error * 1000).toFixed(2)]),
        ms: Math.round(u.ms),
        sph: u.sph.map((v) => +v.toFixed(2)),
      }));
    return o;
  };
  S.dispose = () => {
    S.lift?.dispose();
    S.bay?.dispose();
    tess?.dispose();
    recB?.destroy();
    jobB?.destroy();
    if (bh && bayG === bh.gpu) bayG = null;
    if (R.sys === S) R.sys = null;
  };
  R.sys = S;
  return S;
}
const COST = {
  work: [
    [-1, 0],
    [0, 0],
    [0.5, 0.75],
    [1, 2.1],
  ],
  work2: [
    [-1, 0],
    [0, 0],
    [0.5, 0.85],
    [1, 2.1],
  ],
  '*': [
    [-1, 0],
    [0, 0],
    [0.5, 0.8],
    [1, 2.1],
  ],
};
