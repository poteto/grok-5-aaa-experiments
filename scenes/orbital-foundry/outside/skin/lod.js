import { Buf, assemble, ownPart, K, user, GATE } from './mesh.js';
import { cellHash, r4 } from './tiles.js';
export const LOD_CORE = 8;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v);
const fn = (v) => typeof v === 'function';
const D2R = Math.PI / 180;
const MARK = 1 << 21;
const mark = (u) => (u ? [(u[0] | MARK) >>> 0, u[1]] : u);
/*                                                                              */
export function lodSettings(all = {}, ctx = {}) {
  const G = globalThis.__cfg || {},
    c = isObj(ctx?.cfg) ? ctx.cfg : {};
  const S = {
    on: true,
    strength: 1,
    error: 1,
    force: undefined,
    cover: undefined,
    debug: false,
    live: undefined,
    off: [],
  };
  const take = (v) => {
    if (v === undefined || v === null || typeof v === 'number') return;
    if (v === false || v === 'off') {
      S.on = false;
      return;
    }
    if (v === true) {
      S.on = true;
      return;
    }
    if (!isObj(v)) return;
    if (v.dense !== undefined) S.on = !!v.dense;
    if (v.on !== undefined) S.on = !!v.on;
    if (v.enabled === false || v.off === true) S.on = false;
    if (v.teams?.surface === false) S.on = false;
    for (const k of [
      'strength',
      'error',
      'force',
      'cover',
      'debug',
      'live',
      'reach',
      'maxTriangles',
      'views',
      'clay',
      'early',
      'margin',
      'cull',
      'onlyViews',
      'shade',
    ])
      if (v[k] !== undefined) S[k] = v[k];
    for (const k of ['tiles', 'steel', 'features', 'dense-tiles', 'dense-steel'])
      if (v[k] === false) S.off.push(k.replace(/^dense-/, ''));
    if (Array.isArray(v.off)) S.off.push(...v.off.map((k) => String(k).replace(/^dense-/, '')));
  };
  take(all.dense);
  take(isObj(all.lod) || all.lod === false ? all.lod : undefined);
  if (G.lodForce != null) S.force = G.lodForce;
  if (G.lodError != null) S.error = G.lodError;
  if (G.lodDebug != null) S.debug = G.lodDebug;
  take(G.config?.lod);
  take(G.outside?.lod);
  take(G.dense);
  take(G.lod);
  if (G.lod === 0 || G.dense === false) S.on = false;
  if (isObj(c.lod)) take(c.lod);
  if (S.force === 'base') S.on = false;
  SHADE = S.shade === false ? 1 : +S.shade || 0.5;
  return S;
}
export const denseOn = (S, name) => S.on && !S.off.includes(String(name).replace(/^dense-/, ''));
/*                                                                                                                 */
export function lodLive(S, installed) {
  if (S?.live !== undefined) return !!S.live;
  const R = globalThis[Symbol.for('of.lod')];
  if (R?.halves) {
    const h = Object.keys(R.halves);
    if (h.length) return h.some((k) => !/char|soft/i.test(k));
    return !!installed;
  }
  return !!(installed || globalThis.__lod);
}

/*                                                   */
export function inter(q) {
  if (!q) return null;
  if (q.mesh && !q.v && !q.positions) q = q.mesh;
  if (q.v && q.i) return { v: q.v, i: q.i, n: q.n ?? Math.floor(q.v.length / 10), m: q.m ?? q.i.length };
  const P = q.positions;
  if (!P) return null;
  const n = P.length / 3,
    v = new Float32Array(n * 10),
    i = q.indices ? Uint32Array.from(q.indices) : Uint32Array.from({ length: n }, (_, k) => k);
  const N = q.normals || faceNormals(P, i),
    U = q.uvs || q.uv,
    E = q.edges || (ArrayBuffer.isView(q.edge) ? q.edge : null);
  for (let k = 0; k < n; k++) {
    const o = k * 10;
    v[o] = P[k * 3];
    v[o + 1] = P[k * 3 + 1];
    v[o + 2] = P[k * 3 + 2];
    v[o + 3] = N[k * 3];
    v[o + 4] = N[k * 3 + 1];
    v[o + 5] = N[k * 3 + 2];
    if (U) {
      v[o + 6] = U[k * 2];
      v[o + 7] = U[k * 2 + 1];
    }
    v[o + 8] = E ? E[k] : 100;
    v[o + 9] = q.ao ? q.ao[k] : 1;
  }
  return { v, i, n, m: i.length };
}
function faceNormals(P, I) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      f = cross(
        [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]],
        [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]],
      );
    for (const k of [a, b, c]) {
      N[k] += f[0];
      N[k + 1] += f[1];
      N[k + 2] += f[2];
    }
  }
  for (let k = 0; k < N.length; k += 3) {
    const l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1;
    N[k] /= l;
    N[k + 1] /= l;
    N[k + 2] /= l;
  }
  return N;
}
/*                                        */
export const trim = (b) =>
  b instanceof Buf || (b?.v && b.i && b.n !== undefined && (b.v.length > b.n * 10 || b.i.length > b.m))
    ? { v: b.v.slice(0, b.n * 10), i: b.i.slice(0, b.m), ...(b.error !== undefined ? { error: b.error } : {}) }
    : b;
function push(b, k) {
  if (b.m + 1 > b.i.length) {
    const w = new Uint32Array(b.i.length * 2);
    w.set(b.i);
    b.i = w;
  }
  b.i[b.m++] = k;
}
function grab(model, list) {
  const M = model.mesh,
    P = M.positions,
    map = new Map(),
    b = new Buf(Math.max(64, list.length));
  for (const t of list)
    for (let e = 0; e < 3; e++) {
      const s = M.indices[t + e];
      let d = map.get(s);
      if (d === undefined) {
        d = b.vert(
          [P[s * 3], P[s * 3 + 1], P[s * 3 + 2]],
          M.normals ? [M.normals[s * 3], M.normals[s * 3 + 1], M.normals[s * 3 + 2]] : [0, 1, 0],
          M.uvs ? M.uvs[s * 2] : 0,
          M.uvs ? M.uvs[s * 2 + 1] : 0,
          M.edges ? M.edges[s] : 100,
          M.ao ? M.ao[s] : 1,
        );
        map.set(s, d);
      }
      push(b, d);
    }
  return b;
}
/*                                                                                                            */
export function partMesh(model, p, keep) {
  if (!p) return new Buf(4);
  const M = model.mesh,
    P = M.positions,
    L = [];
  for (let t = p.start; t < p.start + p.count; t += 3) {
    const A = M.indices[t] * 3,
      B = M.indices[t + 1] * 3,
      C = M.indices[t + 2] * 3;
    if (A === B) continue;
    if (
      keep &&
      !keep((P[A] + P[B] + P[C]) / 3, (P[A + 1] + P[B + 1] + P[C + 1]) / 3, (P[A + 2] + P[B + 2] + P[C + 2]) / 3)
    )
      continue;
    L.push(t);
  }
  return grab(model, L);
}
function sphere(q) {
  if (Array.isArray(q) || ArrayBuffer.isView(q)) return q;
  if (q?.sphere) return q.sphere;
  if (q?.min && q?.max) {
    const c = [0, 1, 2].map((k) => (q.min[k] + q.max[k]) / 2);
    return [...c, Math.hypot(q.min[0] - c[0], q.min[1] - c[1], q.min[2] - c[2])];
  }
  const g = inter(q);
  if (!g || !g.n) return [0, 0, 0, 0];
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let k = 0; k < g.n; k++)
    for (let a = 0; a < 3; a++) {
      const v = g.v[k * 10 + a];
      if (v < lo[a]) lo[a] = v;
      if (v > hi[a]) hi[a] = v;
    }
  const c = lo.map((v, k) => (v + hi[k]) / 2);
  return [...c, Math.hypot(hi[0] - c[0], hi[1] - c[1], hi[2] - c[2])];
}

const KINDS = ['mesh', 'levels', 'displace', 'build', 'chunks', 'instances'];
const isMesh = (m) => !!m && typeof m === 'object' && !!(m.positions || (m.v && m.i));
const isLevels = (a) =>
  Array.isArray(a) &&
  a.length > 0 &&
  a.every(
    (x) =>
      x &&
      (isMesh(x) || isMesh(x.mesh)) &&
      !KINDS.some((k) => k !== 'mesh' && x[k] != null) &&
      (isMesh(x) || x.error != null) &&
      !x.add &&
      !x.far,
  );
const lvl = (l) => {
  if (l?.mesh && !isMesh(l)) {
    const { mesh, ...r } = l;
    return { ...trim(mesh), ...r };
  }
  return trim(l);
};
const shapeOf = (s) =>
  Array.isArray(s)
    ? { levels: s.map(lvl) }
    : s?.levels
      ? { ...s, levels: s.levels.map(lvl) }
      : s?.mesh
        ? { ...s, mesh: trim(s.mesh) }
        : trim(s);
function instOf(I) {
  const o = { ...I, shapes: (I.shapes || []).map(shapeOf) };
  if (I.regions)
    o.regions = Object.fromEntries(
      Object.entries(I.regions).map(([k, r]) => [k, r.proxy ? { ...r, proxy: trim(r.proxy) } : r]),
    );
  return o;
}
const inner = (s, held) => {
  const { team, ...r } = norm(s, {}, held);
  return r;
};
let SHADE = 0.5;
/*                                                                                                            */
export function norm(s, more = {}, held = false) {
  if (!s) return null;
  if (fn(s)) s = { build: s };
  else if (Array.isArray(s)) s = { levels: s };
  else if (isMesh(s)) s = { mesh: s };
  const o = { team: 'surface', ...more, ...s };
  delete o.kind;
  if (o.mesh) o.mesh = trim(o.mesh);
  if (o.proxy) o.proxy = trim(o.proxy);
  if (o.levels) o.levels = o.levels.map(lvl);
  if (o.instances) o.instances = instOf(o.instances);
  if (o.shaded !== undefined) {
    if (o.shaded) o.bias = (o.bias || 1) * (typeof o.shaded === 'number' ? o.shaded : SHADE < 1 ? SHADE : 0.5);
    delete o.shaded;
    held = true;
  } else if (!held && o.bias === undefined && SHADE < 1 && carriesShade(o)) o.bias = SHADE;
  held ||= o.bias !== undefined;
  if (o.chunks) o.chunks = o.chunks.filter(Boolean).map((c) => inner(c, held));
  if (fn(o.build)) {
    const b = o.build;
    o.build = async (info) => {
      const r = await b(info);
      if (!r) return r;
      const L = many(r).map((c) => inner(c, held));
      return L.length === 1 ? L[0] : L;
    };
  }
  return o;
}
function carriesShade(o) {
  if (o.mesh) return varies(o.mesh);
  if (o.levels) return o.levels.length > 1 && varies(o.levels[0]);
  if (o.instances)
    return o.instances.shapes
      .slice(0, 6)
      .some((q) => (q?.mesh ? varies(q.mesh) : q?.levels ? q.levels.length > 1 && varies(q.levels[0]) : false));
  return false;
}
/*                                                           */
function varies(m) {
  if (m?.mesh && !m.v && !m.positions) m = m.mesh;
  const g = m?.v && m.i ? m : null,
    n = g ? (g.n ?? g.v.length / 10) : m?.ao?.length || 0;
  if (n < 8) return false;
  let lo = 1,
    hi = 0;
  const st = Math.max(1, Math.floor(n / 800));
  for (let k = 0; k < n; k += st) {
    const a = g ? g.v[k * 10 + 9] : m.ao[k];
    if (a < lo) lo = a;
    if (a > hi) hi = a;
  }
  return hi - lo > 0.25;
}
const many = (s) => (!s ? [] : Array.isArray(s) && !isLevels(s) ? s.flatMap(many) : [s]);
const join = (a, b) => {
  const L = [...many(a), ...many(b)];
  return L.length === 1 ? L[0] : L;
};

const r3 = (a) => Array.from(a).map((v) => Math.round(v * 1000) / 1000);
/*                                                                                   */
export function camPath(ctx) {
  const out = [];
  try {
    const d = ctx?.duration || 5;
    if (fn(ctx?.cam))
      for (let k = 0; k <= 8; k++) {
        const c = ctx.cam((d * k) / 8);
        if (c?.position)
          out.push([
            ...r3(c.position),
            ...r3(c.target || [0, 0, 0]),
            ...r3(c.up || [0, 1, 0]),
            +(+(c.fovY ?? c.fov ?? 50)).toFixed(2),
          ]);
      }
  } catch {}
  return out;
}
export const camMoved = (a, b) =>
  a.length !== b.length ||
  a.some(
    (p, k) =>
      Math.hypot(p[0] - b[k][0], p[1] - b[k][1], p[2] - b[k][2]) > 0.25 ||
      Math.abs(p[9] - b[k][9]) > 2 ||
      Math.hypot(p[3] - b[k][3], p[4] - b[k][4], p[5] - b[k][5]) > 0.5,
  );
/*                                                      */
export function clearance(at, dur, R = 4.5) {
  let b = Infinity;
  try {
    for (let k = 0; k <= 20; k++) {
      const p = at(((dur || 5) * k) / 20)?.position;
      if (p) b = Math.min(b, Math.hypot(p[1], p[2]) - R);
    }
  } catch {}
  return b;
}
/*                                                                                        */
export function wideComesClose(ctx, R = 4.5) {
  const C = ctx?.cameras || globalThis.__filmCameras;
  if (C)
    for (const [id, c] of Object.entries(C))
      if (/^wide/.test(id) && fn(c?.at)) return clearance((t) => c.at(t), c.duration, R) < 3;
  return /^wide/.test(String(ctx?.shot ?? '')) && fn(ctx?.cam) && clearance((t) => ctx.cam(t), ctx.duration, R) < 3;
}
/*                                                                                              */
export function tourCtx(ctx, S) {
  const X = extraViews(ctx, S);
  if (!X.length || !ctx) return ctx;
  const d = ctx.duration || 5,
    own = fn(ctx.cam) && !S.onlyViews ? ctx.cam.bind(ctx) : null,
    c = Object.create(ctx);
  const E = X.map((q) => ({
    position: q.position,
    target: q.target || [0, 0, 0],
    up: q.up || [0, 1, 0],
    fovY: q.fov ?? q.fovY ?? 45,
    fov: q.fov ?? q.fovY ?? 45,
  }));
  const N = Math.max(9, E.length + (own ? 3 : 0)),
    slots = [];
  for (let k = 0; k < N; k++)
    slots.push(own && k >= E.length ? own((d * (k - E.length)) / Math.max(1, N - E.length - 1)) : E[k % E.length]);
  if (N > 9 && own) {
    const A = slots.slice(0, E.length),
      B = slots.slice(E.length);
    for (let k = 0; k < N; k++) slots[k] = (k % 4 === 3 && B.length) || !A.length ? B.shift() : A.shift();
  }
  c.cam = (t) => slots[Math.min(N - 1, Math.round(Math.min(1, Math.max(0, t / d)) * (N - 1)))];
  return c;
}
export function camCtx(ctx, path) {
  const d = ctx.duration || 5,
    c = Object.create(ctx);
  c.cam = (t) => {
    const u = Math.min(1, Math.max(0, t / d)) * (path.length - 1),
      i = Math.min(path.length - 2, Math.floor(u)),
      f = u - i,
      q = path[i].map((v, k) => v + (path[i + 1][k] - v) * f);
    return { position: q.slice(0, 3), target: q.slice(3, 6), up: q.slice(6, 9), fovY: q[9] };
  };
  return c;
}
/*                                                                                   */
export const extraViews = (ctx, S) =>
  []
    .concat(S?.views || [], globalThis.__lod?.views || [])
    .filter((c) => c?.position && (c.shot == null || !ctx?.shot || c.shot === ctx.shot));
export function viewsOf(ctx, S) {
  const out = [],
    add = (c, t) => {
      const pos = c?.position || c?.pos;
      if (!pos) return;
      const f = unit(c.fwd || (c.target ? [0, 1, 2].map((i) => c.target[i] - pos[i]) : [1, 0, 0])),
        fov = c.fovY ?? c.fov ?? 50;
      let r = c.up ? cross(f, c.up) : null;
      if (r && Math.hypot(...r) < 1e-6) r = null;
      if (r) r = unit(r);
      out.push({
        pos: Array.from(pos),
        fwd: f,
        fov,
        shot: ctx?.shot,
        t,
        tanY: Math.tan((fov * D2R) / 2),
        right: r,
        up: r && cross(r, f),
      });
    };
  const X = extraViews(ctx, S);
  try {
    const d = ctx?.duration || 5;
    if (fn(ctx?.cam) && !(S?.onlyViews && X.length))
      for (let k = 0; k <= 12; k++) add(ctx.cam((d * k) / 12), (d * k) / 12);
  } catch {}
  for (const c of X) add({ ...c, fovY: c.fov ?? c.fovY ?? 45 }, c.t ?? 0);
  return out;
}
function sight(views, S, pr) {
  const all = S.cover === 'all' || !views.length,
    open = all || typeof S.force === 'number';
  const near = (x, y, z, r = 0) => {
    let b = Infinity;
    for (const v of views) b = Math.min(b, Math.max(0, Math.hypot(v.pos[0] - x, v.pos[1] - y, v.pos[2] - z) - r));
    return b;
  };
  const pixelAt = (x, y, z, r = 0) => {
    let b = Infinity;
    for (const v of views) {
      const dx = x - v.pos[0],
        dy = y - v.pos[1],
        dz = z - v.pos[2],
        d = Math.hypot(dx, dy, dz) || 1e-3;
      const along = dx * v.fwd[0] + dy * v.fwd[1] + dz * v.fwd[2],
        half = v.tanY;
      if (along < -r) continue;
      if (v.right) {
        const lim = Math.max(along, 0) * half * 1.2,
          pad = r * 1.5 + 0.15;
        if (
          Math.abs(dx * v.right[0] + dy * v.right[1] + dz * v.right[2]) > (lim * 16) / 9 + pad ||
          Math.abs(dx * v.up[0] + dy * v.up[1] + dz * v.up[2]) > lim + pad
        )
          continue;
      } else if (Math.sqrt(Math.max(0, d * d - along * along)) > Math.max(along, 0) * half * 2.1 + r + 0.3) continue;
      const rr = Math.hypot(y, z) || 1;
      if (x < pr.x1 && rr < pr.R + 0.5 && (y * -dy + z * -dz) / rr < -r - 0.2) continue;
      b = Math.min(b, (2 * Math.max(d - r, 0.05) * half) / 1080);
    }
    return all ? Math.min(b, S.pixel || 0.0015) : b;
  };
  const tau = S.error || 1,
    gain = S.margin || 1;
  const seen = (x, y, z, reach, r = 0.2, bias = 1) => open || (reach * gain) / pixelAt(x, y, z, r) > tau * bias;
  return { near, pixelAt, seen, open };
}
/*                                                                                    */
export function sightOf(ctx, S, pr) {
  const views = viewsOf(ctx, S),
    G = sight(views, S, pr);
  return {
    views,
    near: G.near,
    pixelAt: G.pixelAt,
    edgeAt: (x, y, z, r = 0.1) => 4 * G.pixelAt(x, y, z, r),
    seen: (p, reach = 0.005, r = 0.2) => G.seen(p[0], p[1], p[2], reach, r),
    seenAt: (x, th, reach = 0.005, r = 0.2) => {
      const p = pr.point(x, th, 0);
      return G.seen(p[0], p[1], p[2], reach, r);
    },
    seenBox: (reach = 0.005) => seenBox(G, views, S, pr, reach),
  };
}
function seenBox(G2, views, S, pr, reach) {
  if (G2.open) return { x0: pr.x0, x1: pr.x1, th0: 0, th1: 360, pixel: 0.0015 };
  const far = Math.min(
    40,
    (((reach * (S.margin || 1)) / (S.error || 1)) * 540) / Math.min(...views.map((v) => v.tanY)),
  );
  let x0 = 1e9,
    x1 = -1e9,
    px = Infinity;
  const cols = new Set(),
    lo = Math.max(pr.x0, Math.min(...views.map((v) => v.pos[0])) - far),
    hi = Math.min(pr.x1, Math.max(...views.map((v) => v.pos[0])) + far);
  const step = Math.max(0.5, (hi - lo) / 60);
  for (let x = lo; x <= hi; x += step)
    for (let th = 0; th < 360; th += 5) {
      const p = pr.point(x, th, 0),
        q = G2.pixelAt(p[0], p[1], p[2], step * 0.6);
      if ((reach * (S.margin || 1)) / q > (S.error || 1)) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        px = Math.min(px, G2.pixelAt(p[0], p[1], p[2], 0));
        cols.add(th);
      }
    }
  if (!cols.size) return null;
  const C = [...cols].sort((a, b) => a - b);
  let gap = -1,
    at = 0;
  C.forEach((c, k) => {
    const g = (C[(k + 1) % C.length] - c + 360) % 360 || 360;
    if (g > gap) {
      gap = g;
      at = k;
    }
  });
  const th0 = C[(at + 1) % C.length] - 5,
    th1 = Math.min(th0 + 360, th0 + 360 - gap + 10);
  return { x0: x0 - step, x1: x1 + step, th0, th1, pixel: isFinite(px) ? px : reach };
}

/*                                      */
function both(g) {
  if (!g || !g.v || g.positions) return g;
  const n = g.n ?? g.v.length / 10,
    o = { v: g.v, i: g.i, n, m: g.m ?? g.i.length };
  const cut = (off, w) => {
    let a;
    return {
      get() {
        if (!a) {
          a = new Float32Array(n * w);
          for (let k = 0; k < n; k++) for (let c = 0; c < w; c++) a[k * w + c] = g.v[k * 10 + off + c];
        }
        return a;
      },
    };
  };
  Object.defineProperties(o, {
    positions: cut(0, 3),
    normals: cut(3, 3),
    uvs: cut(6, 2),
    edges: cut(8, 1),
    ao: cut(9, 1),
    indices: { value: o.i.subarray ? o.i.subarray(0, o.m) : o.i },
  });
  return o;
}
function pickLevel(L, px, tau) {
  let k = 0;
  for (let j = 1; j < L.length; j++) if ((L[j].error ?? 0) / px <= tau) k = j;
  return k;
}
function emit(b, g, M, o = {}) {
  const base = b.n,
    V = g.v,
    U = o.uvMap,
    du = o.uvOffset?.[0] || 0,
    dv = o.uvOffset?.[1] || 0,
    ao = o.ao ?? 1;
  if ((b.n + g.n) * 10 > b.v.length) {
    const w = new Float32Array(Math.max(b.v.length * 2, (b.n + g.n) * 10));
    w.set(b.v);
    b.v = w;
  }
  const W = b.v;
  for (let k = 0; k < g.n; k++) {
    const s = k * 10,
      t = (base + k) * 10;
    let x = V[s],
      y = V[s + 1],
      z = V[s + 2],
      nx = V[s + 3],
      ny = V[s + 4],
      nz = V[s + 5],
      u = V[s + 6],
      v = V[s + 7];
    if (M) {
      W[t] = M[0] * x + M[4] * y + M[8] * z + M[12];
      W[t + 1] = M[1] * x + M[5] * y + M[9] * z + M[13];
      W[t + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
      const a = M[0] * nx + M[4] * ny + M[8] * nz,
        c = M[1] * nx + M[5] * ny + M[9] * nz,
        e = M[2] * nx + M[6] * ny + M[10] * nz,
        l = Math.hypot(a, c, e) || 1;
      nx = a / l;
      ny = c / l;
      nz = e / l;
    } else {
      W[t] = x;
      W[t + 1] = y;
      W[t + 2] = z;
    }
    W[t + 3] = nx;
    W[t + 4] = ny;
    W[t + 5] = nz;
    if (U) {
      const u0 = u;
      u = U[0] * u0 + U[1] * v + U[4];
      v = U[2] * u0 + U[3] * v + U[5];
    }
    W[t + 6] = u + du;
    W[t + 7] = v + dv;
    W[t + 8] = o.edge ?? V[s + 8];
    W[t + 9] = V[s + 9] * ao;
  }
  b.n += g.n;
  if (b.m + g.m > b.i.length) {
    const w = new Uint32Array(Math.max(b.i.length * 2, b.m + g.m));
    w.set(b.i);
    b.i = w;
  }
  const flip =
    M &&
    M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5]) < 0;
  for (let k = 0; k < g.m; k += 3) {
    b.i[b.m++] = g.i[k] + base;
    b.i[b.m++] = g.i[k + (flip ? 2 : 1)] + base;
    b.i[b.m++] = g.i[k + (flip ? 1 : 2)] + base;
  }
}
function* instances(I) {
  if (I.list) {
    yield* I.list;
    return;
  }
  const n = (I.matrix?.length || 0) / 16,
    sl = (a, w, k) =>
      a ? Array.from(a.subarray ? a.subarray(k * w, k * w + w) : a.slice(k * w, k * w + w)) : undefined;
  for (let k = 0; k < n; k++)
    yield {
      shape: I.shape?.[k] ?? 0,
      matrix: I.matrix.slice(k * 16, k * 16 + 16),
      uvOffset: sl(I.uvOffset, 2, k),
      uvMap: sl(I.uvMap, 6, k),
      edge: I.edge?.[k],
      ao: I.ao?.[k],
      data: sl(I.data, 4, k),
      region: I.region?.[k],
    };
}
const chain = (s) => (s.levels ? s.levels : [{ ...(s.mesh ? { mesh: s.mesh } : s), error: 0 }]);
/*                                                                                                                 */
function displace(g, D, px) {
  const edge = fn(D.edge) ? D.edge(g.v[0], g.v[1], g.v[2]) : D.edge || Math.max(0.002, px * 4);
  let b = new Buf(g.n);
  emit(b, g);
  for (let pass = 0; pass < 6 && b.m < 1.2e6; pass++) {
    const mid = new Map(),
      I = b.i.slice(0, b.m);
    let any = false;
    b.m = 0;
    const len = (p, q) =>
      Math.hypot(b.v[p * 10] - b.v[q * 10], b.v[p * 10 + 1] - b.v[q * 10 + 1], b.v[p * 10 + 2] - b.v[q * 10 + 2]);
    const half = (p, q) => {
      const k = p < q ? p * 4194304 + q : q * 4194304 + p;
      let m = mid.get(k);
      if (m !== undefined) return m;
      const a = Array.from(b.v.subarray(p * 10, p * 10 + 10)),
        c = Array.from(b.v.subarray(q * 10, q * 10 + 10)),
        h = a.map((v, i) => (v + c[i]) / 2);
      m = b.vert(h, unit(h.slice(3, 6)), h[6], h[7], a[8], h[9]);
      mid.set(k, m);
      any = true;
      return m;
    };
    for (let t = 0; t < I.length; t += 3) {
      const A = I[t],
        B = I[t + 1],
        C = I[t + 2];
      if (Math.max(len(A, B), len(B, C), len(C, A)) <= edge * 1.4) {
        push(b, A);
        push(b, B);
        push(b, C);
        continue;
      }
      const ab = half(A, B),
        bc = half(B, C),
        ca = half(C, A);
      for (const k of [A, ab, ca, ab, B, bc, ca, bc, C, ab, bc, ca]) push(b, k);
    }
    if (!any) break;
  }
  const M = D.map,
    V = b.v;
  const sample = (u, v) => {
    if (M.rect) {
      u = (u - M.rect[0]) / (M.rect[2] - M.rect[0]);
      v = (v - M.rect[1]) / (M.rect[3] - M.rect[1]);
    }
    if (M.repeat) {
      u -= Math.floor(u);
      v -= Math.floor(v);
    }
    const x = Math.min(M.width - 1, Math.max(0, Math.round(u * (M.width - 1)))),
      y = Math.min(M.height - 1, Math.max(0, Math.round(v * (M.height - 1))));
    const q = M.data[y * M.width + x] / (M.data instanceof Uint8Array ? 255 : 1);
    return (q - (M.bias || 0)) * (M.scale ?? 1);
  };
  for (let k = 0; k < b.n; k++) {
    const o = k * 10,
      r = fn(D.fn)
        ? D.fn(V[o], V[o + 1], V[o + 2], V[o + 3], V[o + 4], V[o + 5], { u: V[o + 6], v: V[o + 7], vertex: k, edge })
        : M
          ? sample(V[o + 6], V[o + 7])
          : 0;
    if (typeof r === 'number') {
      V[o] += V[o + 3] * r;
      V[o + 1] += V[o + 4] * r;
      V[o + 2] += V[o + 5] * r;
    } else if (r) {
      V[o] += r[0];
      V[o + 1] += r[1];
      V[o + 2] += r[2];
    }
  }
  const P = new Float32Array(b.n * 3);
  for (let k = 0; k < b.n; k++) {
    P[k * 3] = V[k * 10];
    P[k * 3 + 1] = V[k * 10 + 1];
    P[k * 3 + 2] = V[k * 10 + 2];
  }
  const N = faceNormals(P, b.i.subarray(0, b.m));
  for (let k = 0; k < b.n; k++) {
    V[k * 10 + 3] = N[k * 3];
    V[k * 10 + 4] = N[k * 3 + 1];
    V[k * 10 + 5] = N[k * 3 + 2];
  }
  return b;
}
/*                                                                                                                       */
async function bake(src, C, out, cut, base, whole) {
  const { S, sight: G } = C,
    tau = (S.error || 1) * (src.bias || 1),
    far = src.far || (src.add ? 'none' : 'base');
  const forced = typeof S.force === 'number' ? S.force : null;
  let cached;
  const B = () => (cached === undefined ? (cached = base ? base() : null) : cached);
  const info = (sp) => {
    let px = G.pixelAt(...sp);
    if (!isFinite(px)) px = 0.0015;
    return {
      base: both(B()),
      near: G.near(...sp),
      pixel: px,
      edge: px * 4,
      pixelAt: (x, y, z) => G.pixelAt(x, y, z, 0.1),
      views: C.views,
      budget: src.maxTriangles || C.left,
    };
  };
  const one = async (s, sp, top) => {
    sp ||= s.bounds ? sphere(s.bounds) : null;
    const tau = (S.error || 1) * (s.bias || src.bias || 1);
    if (fn(s.build)) {
      const at = sp || (B()?.m ? sphere(B()) : [0, 0, 0, 30]),
        px = G.pixelAt(...at),
        reach = s.reach ?? src.reach ?? s.farError ?? src.farError ?? 0.02;
      if (forced === null && S.cover !== 'all' && (px === Infinity || reach / px < tau)) return false;
      let any = false;
      for (const r of many(await s.build(info(at)))) any = (await one({ ...s, ...r, build: null }, sp, top)) || any;
      return any;
    }
    if (s.chunks) {
      let any = false;
      for (const c of s.chunks) any = (await one(c, null, false)) || any;
      return any;
    }
    if (s.instances) {
      const I = s.instances,
        sh = I.shapes.map((q) => chain(q).map((l) => ({ g: inter(l), error: l.error || 0 }))),
        rad = sh.map((L) => sphere(L[0].g)[3]);
      const groups = new Map();
      for (const it of instances(I)) {
        const M = it.matrix,
          r = (rad[it.shape || 0] ?? 0.2) * (Math.hypot(M[0], M[1], M[2]) || 1),
          key = whole ? 0 : (it.region ?? `${Math.floor(M[12])},${Math.floor(M[13])},${Math.floor(M[14])}`);
        (groups.get(key) || groups.set(key, []).get(key)).push({ it, r, px: G.pixelAt(M[12], M[13], M[14], r) });
      }
      let any = false;
      for (const [key, L] of groups) {
        const R = I.regions?.[key] || {},
          err = R.error ?? I.regionError ?? src.farError ?? 0.003;
        let px = Infinity;
        for (const q of L) px = Math.min(px, q.px);
        if (forced === null && far !== 'last' && err / px <= tau) {
          if (R.proxy && !src.add && !whole) {
            emit(out, inter(R.proxy));
            for (const q of L) cut(q.it.matrix, q.r);
          }
          continue;
        }
        for (const { it, r, px: p } of L) {
          const ch = sh[it.shape || 0];
          if (!ch) continue;
          const g = ch[forced !== null ? Math.min(forced, ch.length - 1) : pickLevel(ch, p, tau)].g;
          if (C.left < g.m / 3 && !whole) continue;
          C.left -= g.m / 3;
          emit(out, g, it.matrix, it);
          if (!src.add) cut(it.matrix, r);
          any = true;
        }
      }
      return any;
    }
    if (s.displace) {
      const g0 = B();
      if (!g0?.m) return false;
      sp ||= sphere(g0);
      const px = G.pixelAt(...sp),
        fe = src.farError ?? src.reach ?? 0.004;
      if (forced === null && far !== 'last' && fe / px <= tau) return false;
      const g = displace(g0, s.displace, isFinite(px) ? px : 0.0015);
      C.left -= g.m / 3;
      emit(out, g);
      if (!src.add) cut(sp, 0, null, true);
      return true;
    }
    const ch = chain(s),
      g0 = inter(ch[0]);
    if (!g0?.m) return false;
    sp ||= sphere(g0);
    const px = G.pixelAt(...sp),
      fe =
        s.farError ??
        src.farError ??
        s.reach ??
        src.reach ??
        (ch.length > 1 ? Math.max(0.001, (ch[ch.length - 1].error || 0.001) * 2) : 0.003);
    if (forced === null && far !== 'last' && fe / px <= tau) {
      if (s.proxy && !top && !src.add) {
        emit(out, inter(s.proxy));
        cut(sp, 0, s.bounds);
      }
      return false;
    }
    const g = inter(ch[forced !== null ? Math.min(forced, ch.length - 1) : pickLevel(ch, px, tau)]);
    if (C.left < g.m / 3) return false;
    C.left -= g.m / 3;
    emit(out, g);
    if (!src.add) cut(sp, 0, s.bounds, top);
    return true;
  };
  return one(src, null, true);
}

const m4 = (X, Y, Z, o, s = 1) =>
  new Float32Array([
    X[0] * s,
    X[1] * s,
    X[2] * s,
    0,
    Y[0] * s,
    Y[1] * s,
    Y[2] * s,
    0,
    Z[0] * s,
    Z[1] * s,
    Z[2] * s,
    0,
    o[0],
    o[1],
    o[2],
    1,
  ]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/*                                                                                       */
export function layoutOf(m, env, name) {
  if (!m || m.legacy) return null;
  if (name === 'tiles' && env.tileLayout) return env.tileLayout;
  if (name === 'features' && globalThis.__skinFeatures?.layout && m.layout === m.placements)
    return globalThis.__skinFeatures.layout;
  for (const k of ['layout', 'getLayout', 'welds', 'cells', 'placements', 'features', 'LAYOUT', 'marks'])
    if (m[k] !== undefined) {
      const l = fn(m[k]) ? m[k](env) : m[k];
      if (Array.isArray(l)) {
        const o = l.slice();
        o[k] = fn(m[k]) ? (q) => m[k](env, q) : l;
        if (fn(m.marks) && k !== 'marks') o.marks = (q) => m.marks(env, q);
        return o;
      }
      return l;
    }
  return null;
}
const kindOf = (p) => (p?.user && p.user[0] >>> 24 === GATE ? p.user[0] & 15 : 0);
const tagOf = (p) => (p.user[0] >>> 4) & 0xffff;
/*                                                                                         */
function roleOf(p) {
  const k = kindOf(p),
    n = p.name || '';
  if (k === K.steel || k === K.ownSteel || k === K.psteel) return 'steel';
  if (k === K.ownFeature || k === K.ownFeatureSteel) return 'feature';
  if (k === K.shell || k === K.solid || k === K.edge || k === K.ownTiles) return 'face';
  if (k === K.felt) return 'felt';
  if (k === K.wall) return /chip/.test(n) ? 'chip' : /rim/.test(n) ? 'rim' : 'wall';
  if (k === K.cap) return 'cap';
  return 'other';
}
const ROLES = ['face', 'felt', 'wall', 'chip', 'rim'];
const ALIAS = {
  tiles: (p) => roleOf(p) === 'face',
  joints: (p) => ['felt', 'wall', 'chip', 'rim'].includes(roleOf(p)),
  steel: (p) => roleOf(p) === 'steel',
  features: (p) => roleOf(p) === 'feature',
  felt: (p) => roleOf(p) === 'felt',
  walls: (p) => roleOf(p) === 'wall',
};
const match = (t) =>
  fn(t)
    ? t
    : t instanceof RegExp
      ? (p) => t.test(p.name || '')
      : Array.isArray(t)
        ? (
            (L) => (p) =>
              L.some((f) => f(p))
          )(t.map(match))
        : isObj(t)
          ? (p) => p === t || p.name === t.name
          : typeof t === 'string' && t.includes('*')
            ? (
                (re) => (p) =>
                  re.test(p.name || '')
              )(new RegExp('^' + t.split('*').join('.*') + '$'))
            : (p) => p.name === t || (!!ALIAS[t] && ALIAS[t](p));
const fields = (p) => {
  const { id, start, count, bounds, dense, ...r } = p;
  return r;
};
const inBox = (b) =>
  fn(b)
    ? b
    : (c) => {
        const th = ((c.th % 360) + 360) % 360,
          a = b.th0 ?? -1e9,
          z = b.th1 ?? 1e9,
          ok = (t) => t > a && t < z;
        return (
          c.x > (b.x0 ?? -1e9) &&
          c.x < (b.x1 ?? 1e9) &&
          (ok(th) || (a < 0 && ok(th - 360)) || (z > 360 && ok(th + 360)))
        );
      };
function inPoly(poly, u, v) {
  let s = 0;
  for (let k = 0; k < poly.length; k++) {
    const A = poly[k],
      B = poly[(k + 1) % poly.length],
      c = (B[0] - A[0]) * (v - A[1]) - (B[1] - A[1]) * (u - A[0]);
    if (Math.abs(c) < 1e-9) continue;
    if (!s) s = Math.sign(c);
    else if (c * s < 0) return false;
  }
  return true;
}
let serial = 0;
/*                                                                                        */
let INDEX = new WeakMap();
const leanCells = [];
(globalThis.__leanMem ||= []).push([
  'skin',
  () => {
    INDEX = new WeakMap();
    for (const f of leanCells.splice(0)) f();
  },
]);
function tileIndex(model) {
  const M = model.mesh,
    P = M.positions,
    N = M.normals,
    J = M.indices;
  let X = INDEX.get(P);
  if (X && X.role.length === model.parts.length) return X;
  const Q = 0.25,
    role = model.parts.map(roleOf),
    seeds = new Set();
  let n = 0;
  model.parts.forEach((p, i) => {
    if (ROLES.includes(role[i])) n += p.count / 3;
    if (role[i] === 'face') seeds.add(p.user[1]);
  });
  X = { Q, role, seeds, grid: new Map(), C: new Float32Array(n * 3), T: new Uint32Array(n), P: new Uint32Array(n) };
  n = 0;
  model.parts.forEach((p, i) => {
    const r = role[i];
    if (!ROLES.includes(r)) return;
    const back = r === 'wall' || r === 'rim' ? 0.0006 : 0;
    for (let t = p.start; t < p.start + p.count; t += 3) {
      const A = J[t] * 3,
        B = J[t + 1] * 3,
        C = J[t + 2] * 3;
      if (A === B) continue;
      for (let a = 0; a < 3; a++) X.C[n * 3 + a] = (P[A + a] + P[B + a] + P[C + a]) / 3 - N[A + a] * back;
      X.T[n] = t;
      X.P[n] = i;
      const k =
        (Math.floor(X.C[n * 3] / Q) + 512) * 1048576 +
        (Math.floor(X.C[n * 3 + 1] / Q) + 512) * 1024 +
        Math.floor(X.C[n * 3 + 2] / Q) +
        512;
      (X.grid.get(k) || X.grid.set(k, []).get(k)).push(n++);
    }
  });
  INDEX.set(P, X);
  return X;
}
/* 
                                                                                 
                                           
 */
export async function applyDense(model, G, hooks, o) {
  const { S, pr, ctx, live, layouts } = o;
  const views = viewsOf(ctx, S),
    G2 = sight(views, S, pr);
  const out = { ...model, parts: model.parts.map((p) => ({ ...p })) };
  const todo = [],
    ship = [],
    stats = { live, sources: 0, baked: 0, skipped: 0, by: {}, ms: 0, msBy: {} },
    t0 = performance.now();
  const cull = S.cull !== false && !G2.open;
  const needed = (s, base, top = s) => {
    if (!cull || s.far === 'last' || top.far === 'last' || s.proxy || s.keep || top.keep) return true;
    if (s.chunks || s.instances?.regions) return true;
    const reach = Math.max(s.reach ?? top.reach ?? 0, s.farError ?? top.farError ?? 0, s.instances?.regionError ?? 0);
    if (!(reach > 0) || !isFinite(reach)) return true;
    const sp = extent(s, base);
    if (!sp) return true;
    return G2.seen(sp[0], sp[1], sp[2], reach * 1.1, sp[3], s.bias || top.bias || 1);
  };
  const sift = (s, base) => {
    if (s.chunks && cull) {
      const ch = s.chunks.filter((c) => needed(c, null, s));
      stats.skipped += s.chunks.length - ch.length;
      return ch.length ? { ...s, chunks: ch } : null;
    }
    if (needed(s, base)) return s;
    stats.skipped++;
    return null;
  };
  const TL = layouts.tiles?.bands ? layouts.tiles : null;
  const bands = (G?.bands || []).map((bd) => {
    const lb = TL?.bands.find((b) => b.idx === bd.idx);
    if (!lb) return bd;
    const b = Object.create(lb);
    Object.defineProperties(
      b,
      Object.getOwnPropertyDescriptors({
        ...bd,
        ...Object.fromEntries(
          Object.entries(Object.getOwnPropertyDescriptors(lb))
            .filter(([, q]) => 'value' in q)
            .map(([k, q]) => [k, q.value]),
        ),
        extra: bd.extra,
        layout: lb,
      }),
    );
    Object.defineProperty(b, 'cells', { get: () => lb.cells, enumerable: true, configurable: true });
    return b;
  });
  const bandOf = (c) => (typeof c.band === 'number' ? bands[c.band] : (c.band && bands[c.band.idx]) || c.band);
  const wrapCell = (c, bd) => {
    if (c.layoutBand !== undefined || c.raw) return c;
    if (TL)
      return Object.assign({}, c, {
        band: bd,
        layoutBand: c.band,
        near: c.solid,
        seed: bd.seed,
        th: ((c.th % 360) + 360) % 360,
      });
    return c;
  };
  const rawCells = (bd) =>
    bd.cells.map((c) => {
      const j = bd.full ? ((((c.j + (bd.N >> 1)) % bd.N) + bd.N) % bd.N) - (bd.N >> 1) : c.j,
        h = cellHash(c.i, j, bd.seed);
      let mask = 0;
      for (let k = 0; k < 6; k++) if (bd.nb(c, k)) mask |= 1 << k;
      if (mask !== 63) mask |= 64;
      return {
        i: c.i,
        j,
        u: c.u,
        v: c.v,
        x: c.x,
        th: (((pr.centre + c.a) % 360) + 360) % 360,
        poly: c.poly,
        cut: c.cut,
        full: !c.cut && c.poly.length === 6,
        near: c.solid,
        solid: c.solid,
        mask,
        code: mask + 1,
        rnd: r4(h),
        rnd2: r4(h ^ 0x51ed27),
        seed: bd.seed,
        band: bd,
        raw: c,
        height: () => bd.top,
      };
    });
  let cells = null;
  leanCells.push(() => {
    cells = null;
  });
  const allCells = () =>
    (cells ||= bands.flatMap((bd) =>
      TL ? (bd.layout ? bd.layout.cells.map((c) => wrapCell(c, bd)) : []) : rawCells(bd),
    ));
  const cellsIn = (b) => {
    if (Array.isArray(b)) return b.map((c) => wrapCell(c, bandOf(c)));
    const t = inBox(b);
    if (TL && fn(TL.where) && !cells)
      return TL.where((x, th) => fn(b) || t({ x, th }))
        .map((c) => wrapCell(c, bandOf(c)))
        .filter(t);
    return allCells().filter(t);
  };
  const centre = (c) => {
    const bd = bandOf(c);
    return bd.pt(Math.min(bd.u1, Math.max(0, c.u)), c.v, bd.top);
  };
  const tileFrame = (c, h, s, lean) => {
    const bd = bandOf(c),
      u = Math.min(bd.u1, Math.max(0, c.u)),
      [T, B] = bd.dirOf(u, c.v);
    h ??= fn(c.height) ? c.height([u, c.v]) : bd.top;
    s ??= bd.sc;
    let Z = unit(bd.nm(u, c.v));
    let X = unit(cross(B, Z));
    if (dot(X, T) < 0) X = X.map((v) => -v);
    let Y = cross(Z, X);
    const sg = dot(Y, B) < 0 ? -1 : 1;
    const L = lean === true ? c.geoLean : lean;
    if (L) {
      Z = unit([0, 1, 2].map((k) => Z[k] - X[k] * L[0] - Y[k] * L[1] * sg));
      Y = unit(cross(Z, X));
      X = cross(Y, Z);
    }
    const M = m4(X, Y, Z, bd.pt(u, c.v, h), s);
    M.flip = sg;
    M.at = [u, c.v];
    return M;
  };
  const instance = (c, more = {}) => {
    const { h, lean, ...rest } = more,
      matrix = tileFrame(c, h, undefined, lean);
    return { shape: 0, matrix, uvMap: [1, 0, 0, matrix.flip, matrix.at[0], matrix.at[1]], edge: c.code, ...rest };
  };
  let I = null;
  const idx = () => (I ||= (out.mesh = { ...out.mesh, indices: out.mesh.indices.slice() }).indices);
  const drop = (L) => {
    const J = idx();
    for (const t of L) J[t + 1] = J[t + 2] = J[t];
  };
  const liftTiles = (list) => {
    const X = tileIndex(out),
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9],
      Q = X.Q,
      grid = new Map();
    const key = (x, y, z) =>
      (Math.floor(x / Q) + 512) * 1048576 + (Math.floor(y / Q) + 512) * 1024 + Math.floor(z / Q) + 512;
    for (const c of list) {
      const bd = bandOf(c),
        cu = Math.min(bd.u1, Math.max(0, c.u)),
        [T, B] = bd.dirOf(cu, c.v),
        O = bd.pt(cu, c.v, bd.top),
        r = bd.P * bd.sc * 0.65;
      const e = { c, bd, O, T, B, cu, r };
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], O[a] - r);
        hi[a] = Math.max(hi[a], O[a] + r);
      }
      for (let x = Math.floor((O[0] - r) / Q); x <= Math.floor((O[0] + r) / Q); x++)
        for (let y = Math.floor((O[1] - r) / Q); y <= Math.floor((O[1] + r) / Q); y++)
          for (let z = Math.floor((O[2] - r) / Q); z <= Math.floor((O[2] + r) / Q); z++) {
            const k = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
            if (!X.grid.has(k)) continue;
            (grid.get(k) || grid.set(k, []).get(k)).push(e);
          }
    }
    const M = out.mesh,
      J = M.indices,
      C = X.C,
      per = new Map(),
      seeds = X.seeds;
    for (const [k, E] of grid)
      for (const n of X.grid.get(k)) {
        const t = X.T[n];
        if (J[t] === J[t + 1]) continue;
        const x = C[n * 3],
          y = C[n * 3 + 1],
          z = C[n * 3 + 2];
        if (x < lo[0] || x > hi[0]) continue;
        const pi = X.P[n],
          p = out.parts[pi],
          role = X.role[pi];
        for (const e of E) {
          if (role === 'face' && bands.length > 1 && p.user[1] !== e.bd.seed >>> 0 && seeds.has(e.bd.seed >>> 0))
            continue;
          const dx = x - e.O[0],
            dy = y - e.O[1],
            dz = z - e.O[2];
          if (dx * dx + dy * dy + dz * dz > e.r * e.r) continue;
          let u = e.cu + (dx * e.T[0] + dy * e.T[1] + dz * e.T[2]) / e.bd.sc,
            v = e.c.v + (dx * e.B[0] + dy * e.B[1] + dz * e.B[2]) / e.bd.sc;
          if ((role === 'face' || role === 'felt') && M.uvs) {
            const a = J[t] * 2,
              b = J[t + 1] * 2,
              c = J[t + 2] * 2,
              U = (M.uvs[a] + M.uvs[b] + M.uvs[c]) / 3,
              V = (M.uvs[a + 1] + M.uvs[b + 1] + M.uvs[c + 1]) / 3;
            if (Math.abs(U - u) < 0.02 && Math.abs(V - v) < 0.02) {
              u = U;
              v = V;
            }
          }
          if (
            inPoly(e.c.poly, u, v) ||
            (role === 'felt' && inPoly(e.c.poly, u + (e.c.u - u) * 0.004, v + (e.c.v - v) * 0.004))
          ) {
            const g = per.get(pi) || per.set(pi, { L: [], own: new Set(), band: e.bd }).get(pi);
            g.L.push(t);
            g.own.add(e.c);
            break;
          }
        }
      }
    return [...per]
      .sort((a, b) => a[0] - b[0])
      .map(([pi, g]) => {
        g.L.sort((a, b) => a - b);
        return { part: out.parts[pi], role: X.role[pi], band: g.band, own: g.own, tris: g.L, base: grab(out, g.L) };
      });
  };
  /*                                                                          */
  const tilePart = (role, bd, name) => {
    if (TL && G) {
      const n = G.list.length;
      try {
        if (role === 'face' && bd?.layout?.part) bd.layout.part(name || 'dense');
        else if (role !== 'face' && TL.part) TL.part(role, name || 'dense');
      } catch {}
      const q = G.list.splice(n)[0];
      if (q) return { ...q.part };
    }
    const same = out.parts.find((p) => roleOf(p) === role && (role !== 'face' || !bd || p.user[1] === bd.seed >>> 0));
    if (same) return { ...fields(same), name: `dense-${role}-${name || serial}` };
    if (role === 'face') return ownPart('tiles', { name: `dense-tiles-${name || serial}`, band: bd });
    return {
      name: `dense-${role}-${name || serial}`,
      user: user(role === 'felt' ? K.felt : K.wall),
      extra: [G?.thick ?? 0.035, 0, 0, 0],
      fxSurface: false,
      skin: 'tiles',
    };
  };
  const n0 = G?.list?.length || 0;
  for (const H of hooks) {
    const mine = [],
      th0 = performance.now();
    const onShip = (t, src) => {
      ship.push({ t, src, H });
    };
    const shipApi = (t, src) => onShip(t, src);
    for (const k of Object.keys(H.env.ship || {}))
      try {
        shipApi[k] = H.env.ship[k];
      } catch {}
    const find = (t) => {
      const P = out.parts.filter(match(t));
      return P.length || !(t instanceof RegExp) || !/skin-tiles/.test(t.source) ? P : out.parts.filter(ALIAS.tiles);
    };
    const d = {
      ...(G || {}),
      ...H.env,
      cfg: H.cfg,
      name: H.name,
      model: out,
      parts: out.parts,
      Buf,
      K,
      user,
      ownPart,
      assemble,
      bands,
      geo: G,
      strength: H.name === 'dense-steel' ? 1 : (H.cfg?.strength ?? S.strength),
      lod: H.name === 'dense-steel' ? { ...S, strength: 1 } : S,
      live,
      views,
      near: G2.near,
      pixelAt: G2.pixelAt,
      trim,
      roleOf,
      /*                                                                                                           */
      seen: (p, reach = 0.005, r = 0.2) => G2.seen(p[0], p[1], p[2], reach, r),
      /*                             */
      seenAt: (x, th, reach = 0.005, r = 0.2) => {
        const p = pr.point(x, th, 0);
        return G2.seen(p[0], p[1], p[2], reach, r);
      },
      /*                                                                                                      */
      edgeAt: (x, y, z, r = 0.1) => 4 * G2.pixelAt(x, y, z, r),
      /*                                                                                            */
      seenBox: (reach = 0.005) => seenBox(G2, views, S, pr, reach),
      /*                                                                                                             */
      seenCells(reach = 0.005, where) {
        const box = where || d.seenBox(reach);
        if (!box) return [];
        const out = [];
        for (const c of cellsIn(box)) {
          const p = centre(c),
            q = G2.pixelAt(p[0], p[1], p[2], 0.15);
          if (G2.seen(p[0], p[1], p[2], reach, 0.15)) {
            c.pixel = isFinite(q) ? q : 0.0015;
            out.push(c);
          }
        }
        return out;
      },
      layout: layouts,
      layouts,
      welds: (q) => {
        const m = H.env.mods?.steel;
        return fn(m?.welds)
          ? m.welds(o.envs?.steel || H.env, q)
          : Array.isArray(layouts.steel)
            ? layouts.steel
            : layouts.steel?.welds
              ? fn(layouts.steel.welds)
                ? layouts.steel.welds(q)
                : layouts.steel.welds
              : [];
      },
      marks: (q) => {
        const m = H.env.mods?.steel;
        return fn(m?.marks) ? m.marks(o.envs?.steel || H.env, q) : [];
      },
      get cells() {
        return allCells();
      },
      cellsIn,
      find,
      mesh: (p, keep) => partMesh(out, isObj(p) ? p : find(p)[0], keep),
      /*                                                                                           */
      frame(x, th, h = 0, turn = 0, s = 1) {
        const Z = unit(pr.normal(x, th)),
          t = th * D2R;
        let Y = unit(cross(Z, [1, 0, 0]));
        if (Y[1] * -Math.sin(t) + Y[2] * Math.cos(t) < 0) Y = Y.map((v) => -v);
        let X = cross(Y, Z);
        if (turn) {
          const c = Math.cos(turn),
            q = Math.sin(turn);
          [X, Y] = [X.map((v, k) => v * c + Y[k] * q), Y.map((v, k) => v * c - X[k] * q)];
        }
        return m4(X, Y, Z, pr.point(x, th, h), s);
      },
      /*                                                                                                                        */
      tileFrame,
      instance,
      /*                                                                                                      */
      tilePart: (role = 'face', band, name) =>
        tilePart(
          role,
          typeof band === 'number'
            ? bands[band]
            : band?.layout
              ? band
              : band?.band !== undefined
                ? bandOf(band)
                : band
                  ? bands[band.idx] || band
                  : bands[0],
          name,
        ),
      /*                                                                                                                           */
      attach(t, src) {
        const P = find(t);
        if (!P.length) {
          console.warn(`skin/${H.name}: attach found no part ${t}`);
          return P;
        }
        for (const s of many(src))
          mine.push(
            P.length === 1
              ? { part: P[0], src: norm(s) }
              : { whole: true, parts: P, src: norm(s, { parts: P.map((p) => p.name) }) },
          );
        return P;
      },
      /*                                                                                                          */
      add(kind, src, opt = {}) {
        const { base, like, ...rest } = opt;
        let part;
        const from = like ? (isObj(like) ? like : find(like)[0]) : isObj(kind) ? kind : null;
        if (from) part = { ...fields(from), name: `dense-${H.name}-${mine.length}`, ...rest };
        else if (['felt', 'wall', 'chip', 'rim'].includes(kind)) part = { ...tilePart(kind, null), ...rest };
        else if (kind === 'tiles' && TL && rest.band && rest.tag === undefined) {
          const { band, ...r } = rest;
          part = { ...tilePart('face', typeof band === 'number' ? bands[band] : bands[band.idx] || band), ...r };
        } else {
          part = ownPart(kind, { name: `dense-${H.name}-${mine.length}`, ...rest });
          delete part.keepOwn;
          if ((kind === 'steel' || kind === K.steel) && !rest.keepOwn && opt.hull !== false) {
            part.user = user(K.steel, 0, part.user[1]);
            part.mirror ??= 'hull';
          }
          if (kind === 'own')
            part = { ...ownPart('feature', { tag: 100, name: part.name, ...rest }), mirror: rest.mirror ?? false };
        }
        part.user = mark(part.user);
        for (const s of many(src))
          mine.push({
            part,
            fresh: true,
            base: base && inter(base),
            src: norm(s, base ? {} : { add: true, far: 'none' }),
          });
        return part;
      },
      /* 
                                                                                                                               
                                                                                                                                           
       */
      replace(which, src, opt = {}) {
        const list = cellsIn(which);
        if (!list.length) return [];
        const by = isObj(src) && !isMesh(src) && !KINDS.some((k) => src[k] != null) ? src : { face: src };
        const { name, keep, ...common } = opt,
          group = common.group || `${H.name}-${++serial}`;
        const more = { group, farError: 0.004, flat: ['edges'], ...common };
        if (cull && !keep && more.far !== 'last') {
          const own = Object.values(by).filter(isObj),
            reach = Math.max(
              more.reach ?? more.farError,
              ...own.map((s) => s.reach ?? s.farError ?? s.instances?.regionError ?? 0),
            );
          const bias =
              Math.min(more.bias || 1, ...own.map((s) => s.bias || 1)) *
              (more.shaded || own.some((s) => s.shaded) ? 0.5 : 1),
            st = Math.max(1, Math.floor(list.length / 60));
          let hit = own.some((s) => s.far === 'last' || s.proxy);
          for (let k = 0; k < list.length && !hit; k += st) {
            const p = centre(list[k]);
            hit = G2.seen(p[0], p[1], p[2], reach * 1.1, st > 1 ? 0.8 : 0.2, bias);
          }
          if (!hit) {
            stats.skipped++;
            return [];
          }
        }
        const got = liftTiles(list),
          made = [],
          first = mine.length;
        for (const role of ROLES) {
          const want = by[role];
          if (want === undefined || want === null) continue;
          let pieces = got.filter((q) => q.role === role).sort((a, b) => b.base.m - a.base.m);
          if (!pieces.length) {
            if (want === false) continue;
            pieces = [
              { part: tilePart(role, bandOf(list[0]), group), role, band: bandOf(list[0]), tris: [], base: null },
            ];
          }
          pieces.forEach((q, k) => {
            let cellsHere = list;
            if (role === 'face' && pieces.length > 1) {
              cellsHere = list.filter(
                (c) =>
                  Math.max(
                    0,
                    pieces.findIndex((w) => w.own.has(c)),
                  ) === k,
              );
            }
            let s = fn(want)
              ? want({ role, base: q.base, part: q.part, band: q.band, cells: cellsHere, index: k })
              : k === 0
                ? want
                : false;
            if (s === undefined || s === null) return;
            const part = { ...fields(q.part), name: `${name || 'dense-' + group}-${role}-${k}` };
            drop(q.tris);
            if (s === false) {
              if (q.base)
                mine.push({
                  part,
                  fresh: true,
                  base: q.base,
                  whole1: true,
                  hide: true,
                  src: norm({ levels: [{ ...hidden(q.base), error: 0 }] }, { ...more, far: 'base' }),
                });
              return;
            }
            many(s).forEach((one, j) => {
              const n = norm(one, q.base && !j ? more : { ...more, add: true, far: 'none' });
              if (n.instances && n.instances.regionError === undefined) n.instances.regionError = n.farError;
              mine.push({ part, fresh: true, base: j ? null : q.base, whole1: true, src: n });
            });
            made.push(part);
          });
        }
        const G3 = mine.slice(first);
        if (live && G3.length) linkGroup(G3);
        return made;
      },
      /*                                                                      */
      tileBase(which) {
        const r = {};
        for (const q of liftTiles(cellsIn(which)))
          (r[q.role] ||= []).push({ part: q.part, band: q.band, mesh: q.base });
        return r;
      },
      /*                                                                                                                                          */
      patch(t, where, src, opt = {}) {
        const keep = fn(where) ? where : (x, y, z) => Math.hypot(x - where[0], y - where[1], z - where[2]) <= where[3];
        const M = out.mesh,
          P = M.positions,
          made = [];
        for (const p of find(t)) {
          const L = [],
            J = M.indices;
          for (let k = p.start; k < p.start + p.count; k += 3) {
            const A = J[k] * 3,
              B = J[k + 1] * 3,
              C = J[k + 2] * 3;
            if (
              A !== B &&
              keep((P[A] + P[B] + P[C]) / 3, (P[A + 1] + P[B + 1] + P[C + 1]) / 3, (P[A + 2] + P[B + 2] + P[C + 2]) / 3)
            )
              L.push(k);
          }
          if (!L.length) continue;
          const base = grab(out, L),
            s = fn(src) ? src({ base, part: p }) : src;
          if (!s) continue;
          drop(L);
          const { name, ...common } = opt,
            part = { ...fields(p), name: name || `${p.name}-patch-${++serial}` };
          many(s).forEach((one, j) =>
            mine.push({
              part,
              fresh: true,
              base: j ? null : base,
              whole1: true,
              src: norm(one, j ? { ...common, add: true, far: 'none' } : common),
            }),
          );
          made.push(part);
        }
        return made;
      },
      /*                                                          */
      hide(t) {
        for (const p of find(t)) {
          const L = [];
          for (let k = p.start; k < p.start + p.count; k += 3) L.push(k);
          drop(L);
        }
      },
      /*                                                                                                               */
      onShip,
      ship: shipApi,
    };
    try {
      const r = await H.dense(d);
      for (const s of many(r)) d.attach(() => true, s);
      for (const q of mine) {
        if (!q.whole1) {
          q.src = sift(q.src, q.base || (q.part && !q.fresh ? q.part.bounds : null));
          if (!q.src) {
            if (q.base) todo.push({ part: q.part, fresh: true, plain: q.base, H });
            continue;
          }
        }
        todo.push({ ...q, H });
      }
    } catch (e) {
      H.fail(e);
    }
    stats.msBy[H.name] = Math.round(performance.now() - th0);
  }
  const late = [...(G?.pending || []), ...(G?.list || []).splice(n0)].filter((q) => q.b.m || q.b.dense || q.part.dense);
  for (const q of late) {
    const { dense, ...part } = q.part,
      src = [...many(dense), ...(q.b.dense === dense ? [] : many(q.b.dense))].map((s) => norm(s)),
      H = { fail: o.fail, name: 'skin' };
    if (q.b.m) {
      if (src.length)
        src.forEach((s, k) =>
          todo.push({ part, fresh: true, base: k ? null : q.b, src: k ? { add: true, ...s } : s, H }),
        );
      else todo.push({ part, fresh: true, plain: q.b, H });
    } else
      for (const s of src)
        todo.push({
          part: { ...part, user: mark(part.user) },
          fresh: true,
          src: norm(s, { add: true, far: 'none' }),
          H,
        });
  }
  for (const p of out.parts)
    if (p.dense) {
      const owner = roleOf(p) === 'steel' || roleOf(p) === 'feature' ? 'steel' : 'tiles';
      if (denseOn(S, owner))
        for (const s of many(p.dense))
          todo.push({ part: p, src: norm(s), H: { fail: o.fail, name: 'dense-' + owner } });
      delete p.dense;
    }
  if (out.dense) {
    for (const s of many(out.dense))
      todo.push({ whole: true, parts: out.parts, src: norm(s), H: { fail: o.fail, name: 'skin' } });
    delete out.dense;
  }
  for (let k = todo.length - 1; k >= 0; k--) {
    const q = todo[k];
    if (q.plain || q.whole1 || (q.H.name !== 'skin' && q.H.cfg)) continue;
    q.src = sift(q.src, q.base || (q.part && !q.fresh ? q.part.bounds : null));
    if (!q.src) {
      if (q.base) todo[k] = { part: q.part, fresh: true, plain: q.base, H: q.H };
      else todo.splice(k, 1);
    }
  }
  stats.sources = todo.length;
  for (const q of todo) stats.by[q.H.name] = (stats.by[q.H.name] || 0) + 1;
  const extra = [];
  if (live) {
    for (const q of todo) {
      if (q.plain) extra.push({ b: q.plain, part: q.part });
      else if (q.whole) out.dense = join(out.dense, q.src);
      else if (q.fresh) {
        if (!q.base) {
          extra.push({ b: anchor(q.src), part: { ...q.part, dense: q.src } });
        } else extra.push({ b: q.base, part: { ...q.part, dense: q.src } });
      } else q.part.dense = join(q.part.dense, q.src);
    }
  } else {
    const C = { S, sight: G2, views, left: S.maxTriangles || 2.5e6 },
      cuts = new Map(),
      groups = new Map();
    for (const q of [...todo.filter((q) => !q.hide), ...todo.filter((q) => q.hide)]) {
      if (q.plain) {
        extra.push({ b: q.plain, part: q.part });
        continue;
      }
      if (q.hide) {
        if (!groups.get(q.src.group)) extra.push({ b: q.base, part: q.part });
        continue;
      }
      const b = new Buf(4096),
        targets = q.whole ? q.parts : q.fresh ? [] : [q.part];
      let all = false;
      const cut = (a, r, box, top) => {
        if (top) all = true;
        const sp = a.length === 16 ? [a[12], a[13], a[14], r] : a;
        for (const p of targets) (cuts.get(p) || cuts.set(p, []).get(p)).push(top ? 'all' : box?.min ? box : sp);
      };
      try {
        const any = await bake(q.src, C, b, cut, () => (targets[0] ? partMesh(out, targets[0]) : q.base), q.whole1);
        if (q.src.group && any) groups.set(q.src.group, true);
        stats.baked += b.m / 3;
        if (q.base) {
          const part = { ...q.part };
          if (!b.m || q.src.add) extra.push({ b: q.base, part });
          else if (!all && !q.whole1) {
            const rest = cutBuf(q.base, q.src);
            if (rest.m) extra.push({ b: rest, part });
          }
          if (b.m) extra.push({ b, part: { ...part, user: mark(part.user), name: part.name + '-dense' } });
          continue;
        }
        if (!b.m) continue;
        const part = fields(q.part || targets[0] || ownPart('steel'));
        extra.push({
          b,
          part: { ...part, user: mark(part.user), name: (part.name || 'skin') + (q.fresh ? '' : '-dense') },
        });
      } catch (e) {
        q.H.fail(e);
        if (q.base) extra.push({ b: q.base, part: q.part });
      }
    }
    if (cuts.size) {
      idx();
      cutBase(out, cuts);
    }
  }
  if (extra.length) {
    const m = assemble(out.name + '-dense', extra);
    m.meta = { skin: { dense: ++serial } };
    out.extra = [...(out.extra || []), { id: 'skin-dense', model: m }];
  }
  stats.ms = Math.round(performance.now() - t0);
  (globalThis.__skinDense ||= { shots: {} }).shots[ctx?.shot || 'skin'] = stats;
  if (globalThis.__skinMods) {
    const T = (globalThis.__skinMods.ms ||= {});
    T.dense = (T.dense || 0) + stats.ms;
  }
  if (!I && !extra.length && !todo.length && !ship.length) return model;
  out.meta = { ...out.meta, skin: { ...out.meta?.skin, dense: { ...stats, id: ++serial } } };
  Object.defineProperty(out, 'denseShip', { value: ship, enumerable: false, configurable: true });
  Object.defineProperty(out, 'denseCtx', { value: { S, sight: G2, views }, enumerable: false, configurable: true });
  return out;
}
function hidden(g) {
  const b = new Buf(4),
    c = [g.v[0], g.v[1], g.v[2]];
  for (let k = 0; k < 3; k++)
    b.vert([c[0] + (k === 1 ? 1e-5 : 0), c[1] + (k === 2 ? 1e-5 : 0), c[2]], [0, 1, 0], g.v[6], g.v[7], g.v[8]);
  b.tri(0, 1, 2);
  return trim(b);
}
/*                                                                                                       */
function anchor(src) {
  const pts = [];
  const of = (s) => {
    if (s.bounds) pts.push(sphere(s.bounds));
    else if (s.chunks) for (const c of s.chunks) of(c);
    else if (s.instances) {
      let k = 0;
      for (const it of instances(s.instances))
        if (k++ % 16 === 0) pts.push([it.matrix[12], it.matrix[13], it.matrix[14], 0]);
    } else if (!s.build) {
      const g = inter(chain(s)[0]);
      if (g?.n) {
        const st = Math.max(1, Math.floor(g.n / 24));
        for (let k = 0; k < g.n; k += st) pts.push([g.v[k * 10], g.v[k * 10 + 1], g.v[k * 10 + 2], 0]);
      }
    }
  };
  of(src);
  if (!pts.length) pts.push([0, 0, 0, 0]);
  const b = new Buf(4),
    c = pts[pts.length >> 1],
    a = b.vert(c, [0, 1, 0], 0, 0);
  b.vert(c, [0, 1, 0], 0, 0);
  b.vert(c, [0, 1, 0], 0, 0);
  b.tri(a, a + 1, a + 2);
  return b;
}
const own = (I) => !!(I.data || I.list?.some((q) => q.data) || I.regions);
const unchainable = (s) => s.chunks || s.displace || s.bounds || s.proxy || (s.instances && own(s.instances));
/*                                                                                                                                          */
function linkGroup(G3) {
  if (G3.length < 2 || G3.some((q) => unchainable(q.src))) return;
  const flat = (r) =>
    r?.instances && !own(r.instances) ? (({ instances, ...o }) => ({ ...o, levels: merge(instances) }))(r) : r;
  for (const q of G3) {
    const { instances, build, ...rest } = q.src;
    if (instances) q.src = { ...rest, levels: merge(instances) };
    else if (build)
      q.src = {
        reduce: 'levels',
        ...rest,
        reach: Infinity,
        build: async (info) => {
          const r = await build(info);
          return Array.isArray(r) ? r.map(flat) : flat(r);
        },
      };
    else q.src = { reduce: 'levels', ...rest };
  }
}
/*                                                              */
function extent(s, base) {
  if (s.bounds) return sphere(s.bounds);
  if (s.instances) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    let any = false;
    for (const it of instances(s.instances)) {
      any = true;
      for (let a = 0; a < 3; a++) {
        const v = it.matrix[12 + a];
        if (v < lo[a]) lo[a] = v;
        if (v > hi[a]) hi[a] = v;
      }
    }
    if (!any) return null;
    const b = sphere({ min: lo, max: hi });
    b[3] += 0.5;
    return b;
  }
  if (s.levels || s.mesh) {
    const g = inter(chain(s)[0]);
    return g?.n ? sphere(g) : null;
  }
  if (base) {
    const b = sphere(base);
    return b[3] > 0 ? b : null;
  }
  return null;
}
function merge(I) {
  const sh = I.shapes.map((q) => chain(q).map((l) => ({ g: inter(l), error: l.error || 0 }))),
    L = [...instances(I)];
  const E = [...new Set(sh.flatMap((c) => c.map((l) => l.error)))].sort((a, b) => a - b);
  return E.map((e) => {
    const b = new Buf(1024);
    for (const it of L) {
      const c = sh[it.shape || 0];
      if (!c) continue;
      let k = 0;
      while (k + 1 < c.length && c[k + 1].error <= e) k++;
      emit(b, c[k].g, it.matrix, it);
    }
    return { ...trim(b), error: e };
  });
}
function cutBuf(g, src) {
  const L = (src.chunks || [])
    .map((c) => (c.bounds ? sphere(c.bounds) : c.levels || c.mesh ? sphere(chain(c)[0]) : null))
    .filter(Boolean);
  if (!L.length) return g;
  const b = new Buf(g.n);
  emit(b, g);
  for (let t = 0; t < b.m; t += 3) {
    const A = b.i[t] * 10,
      B = b.i[t + 1] * 10,
      C = b.i[t + 2] * 10,
      V = b.v,
      x = (V[A] + V[B] + V[C]) / 3,
      y = (V[A + 1] + V[B + 1] + V[C + 1]) / 3,
      z = (V[A + 2] + V[B + 2] + V[C + 2]) / 3;
    if (L.some((c) => Math.hypot(x - c[0], y - c[1], z - c[2]) <= c[3])) b.i[t + 1] = b.i[t + 2] = b.i[t];
  }
  return b;
}
function cutBase(out, cuts) {
  const M = out.mesh,
    I = M.indices,
    P = M.positions;
  for (const [p, L0] of cuts) {
    if (L0.includes('all')) {
      for (let t = p.start; t < p.start + p.count; t += 3) I[t + 1] = I[t + 2] = I[t];
      continue;
    }
    const grid = new Map(),
      big = [];
    for (const c of L0) {
      if (c.min || c[3] > 3) {
        big.push(c);
        continue;
      }
      for (let x = Math.floor(c[0] - c[3]); x <= Math.floor(c[0] + c[3]); x++)
        for (let y = Math.floor(c[1] - c[3]); y <= Math.floor(c[1] + c[3]); y++)
          for (let z = Math.floor(c[2] - c[3]); z <= Math.floor(c[2] + c[3]); z++) {
            const k = (x + 64) * 16384 + (y + 64) * 128 + z + 64;
            (grid.get(k) || grid.set(k, []).get(k)).push(c);
          }
    }
    const inside = (c, x, y, z) =>
      c.min
        ? x >= c.min[0] && x <= c.max[0] && y >= c.min[1] && y <= c.max[1] && z >= c.min[2] && z <= c.max[2]
        : Math.hypot(x - c[0], y - c[1], z - c[2]) <= c[3];
    for (let t = p.start; t < p.start + p.count; t += 3) {
      const A = I[t] * 3,
        B = I[t + 1] * 3,
        C = I[t + 2] * 3,
        x = (P[A] + P[B] + P[C]) / 3,
        y = (P[A + 1] + P[B + 1] + P[C + 1]) / 3,
        z = (P[A + 2] + P[B + 2] + P[C + 2]) / 3;
      const g = grid.get((Math.floor(x) + 64) * 16384 + (Math.floor(y) + 64) * 128 + Math.floor(z) + 64);
      if (g?.some((c) => inside(c, x, y, z)) || big.some((c) => inside(c, x, y, z))) I[t + 1] = I[t + 2] = I[t];
    }
  }
}
/*                                                                                             */
export async function applyShip(model, ctx) {
  const L = model?.denseShip,
    more = [];
  if (!L?.length) return more;
  const live = model.meta?.skin?.dense?.live;
  for (const it of ctx.items || []) {
    const m = it.model;
    if (!m?.parts || m === model || (it.slot && it.slot !== 'ship') || /^skin/.test(it.id || '') || it.moving) continue;
    let parts = null;
    const extra = [],
      cuts = new Map();
    for (let k = 0; k < m.parts.length; k++) {
      const p = m.parts[k];
      if (!p.count) continue;
      for (const { t, src, H } of L) {
        try {
          const hit = fn(t)
            ? t(p, m)
            : t instanceof RegExp
              ? t.test(p.name || '') || t.test(m.name || '')
              : p.shipSkin === t || p.shipSkinOf === t || p.name === t || m.name === t || it.id === t;
          if (!hit) continue;
          const s = many(await (fn(src) ? src(p, m, (keep) => partMesh(m, p, keep)) : src)).map((q) => norm(q));
          if (!s.length) continue;
          if (live) {
            parts ||= m.parts.slice();
            parts[k] = { ...parts[k], dense: join(parts[k].dense, s) };
            continue;
          }
          for (const q of s) {
            const b = new Buf(4096);
            await bake(
              q,
              { ...model.denseCtx, left: 1e6 },
              b,
              (a, r, box, top) =>
                (cuts.get(p) || cuts.set(p, []).get(p)).push(
                  top ? 'all' : box?.min ? box : a.length === 16 ? [a[12], a[13], a[14], r] : a,
                ),
              () => partMesh(m, p),
            );
            if (b.m) {
              const f = fields(p);
              if (kindOf(p)) f.user = mark(f.user);
              extra.push({ b, part: { ...f, name: p.name + '-dense' } });
            }
          }
        } catch (e) {
          H.fail(e);
        }
      }
    }
    if (parts) it.model = { ...m, parts, meta: { ...m.meta, skinDense: ++serial } };
    if (cuts.size) {
      const c = {
        ...m,
        mesh: { ...m.mesh, indices: m.mesh.indices.slice() },
        meta: { ...m.meta, skinDense: ++serial },
      };
      cutBase(c, cuts);
      it.model = c;
    }
    if (extra.length) {
      const e = assemble(m.name + '-dense', extra);
      e.meta = { skin: { dense: ++serial } };
      more.push({ id: `skin-dense-${it.id}`, model: e });
    }
  }
  return more;
}
/*                                                                                     */
export function carry(model, on) {
  for (const md of [].concat(model || [])) {
    if (!md || typeof md !== 'object') continue;
    const fix = (h) => {
      if (!h?.dense) return;
      if (!on) {
        delete h.dense;
        return;
      }
      const L = many(h.dense).map((s) => norm(s));
      if (L.length) h.dense = L.length === 1 ? L[0] : L;
      else delete h.dense;
    };
    fix(md);
    for (const p of md.parts || []) fix(p);
  }
}
