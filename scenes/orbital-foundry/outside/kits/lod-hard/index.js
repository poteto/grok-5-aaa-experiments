import * as __L1 from '../../../lib/l1snap.js';

import { assemble, bucketMesh, bounds, sub, dot, len, norm, cross, clamp, smooth } from './kit.js';
import { installShade, clay, installPaint, canMap } from './shade.js';
import { recordUnit, denseUnit } from './unit.js';
import { finish, options, whole, off, stats } from './finish.js';
import { x13dhardMain } from './x13dhard-tool.js';
export { stats };
export const study = async (m) => (await import('./tool.js')).study(m);
const AMP = 1.5,
  CAP = 74000;

const FORM = {
  close: {
    budget: 110000,
    detail: 0.8,
    rims: ['-x'],
    weight: { 'cush+z': 1.2, 'cush+y': 1.4, 'cloth+y': 1.2, 'cloth+x': 0.5, 'cush+x': 0.5 },
  },
  'work-2': {
    budget: 12000,
    detail: 0.6,
    far: true,
    plain: true,
    only: 'cush',
    faces: ['+y'],
    rims: ['+z'],
    weight: { 'cush+y': 1.4 },
  },
};
const FAR = 0.016;

const POSED = new Map();
/*                                                                                                            */
export function roomOf(C, it, lo, hi, o = {}) {
  const G = o.cell ?? 0.015,
    dim = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / G) + 1),
    [nx, ny, nz] = dim,
    idx = (i, j, k) => (k * ny + j) * nx + i;
  const { D, n, pins } = __L1.once('room', __L1.sig([C.shot, it.id, lo, hi, o.hz, o.margin]), () => {
    const D = new Float32Array(nx * ny * nz).fill(9);
    let n = 0;
    const pins = [];
    const mark = (x, y, z) => {
      const a = Math.round((x - lo[0]) / G),
        b = Math.round((y - lo[1]) / G),
        c = Math.round((z - lo[2]) / G);
      if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) return;
      const k = idx(a, b, c);
      if (D[k] > 0) {
        D[k] = 0;
        n++;
      }
    };
    const mid = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2),
      rad = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    const gloves = C.items.filter((g) => /glove/i.test(g.id) && g.model?.mesh?.positions);
    const steps = Math.ceil(C.duration * (o.hz ?? 12)),
      bufs = gloves.map((g) => new Float32Array(g.model.mesh.positions.length)),
      last = [],
      posed = POSED.get(C);
    const crew = C.crew?.joints ? C.crew.ids || [] : [];
    for (let s = 0; s <= steps; s++) {
      const t = (C.duration * s) / steps,
        m = C._world(it, t);
      if (!m) continue;
      const cw = [0, 1, 2].map((i) => m[i] * mid[0] + m[4 + i] * mid[1] + m[8 + i] * mid[2] + m[12 + i]);
      const off = (p) => Math.hypot(p[0] - cw[0], p[1] - cw[1], p[2] - cw[2]) - rad;
      gloves.forEach((g, gi) => {
        const gm = C._world(g, t);
        if (!gm) return;
        const who = /^astro\.(\w+)\.glove([LR])/.exec(g.id),
          J = who && C.crew?.joints?.(t, who[1]),
          hp = J?.['hand' + who?.[2]];
        if (hp && off(hp) > 0.25) return;
        if (hp) {
          const q = toL(m, hp),
            e = J['elbow' + who[2]] ? toL(m, J['elbow' + who[2]]) : q,
            L = last[gi];
          if (L && t - L.t < 0.5 && len(sub(q, L.q)) < 0.004 && len(sub(e, L.e)) < 0.01) return;
          last[gi] = { t, q, e };
        }
        const P0 = g.model.mesh.positions,
          fn = typeof g.o.deform === 'function' ? g.o.deform : g.o.deform?.fn,
          pk = gi + '|' + t;
        let P = posed?.get(pk);
        if (!P) {
          P = posed ? new Float32Array(P0.length) : bufs[gi];
          if (fn) fn(t, P, P0);
          else P.set(P0);
          posed?.set(pk, P);
        }
        const tx = gm[12] - m[12],
          ty = gm[13] - m[13],
          tz = gm[14] - m[14];
        for (let i = 0; i < P.length; i += 6) {
          const x = P[i],
            y = P[i + 1],
            z = P[i + 2];
          const wx = gm[0] * x + gm[4] * y + gm[8] * z + tx,
            wy = gm[1] * x + gm[5] * y + gm[9] * z + ty,
            wz = gm[2] * x + gm[6] * y + gm[10] * z + tz;
          mark(
            wx * m[0] + wy * m[1] + wz * m[2],
            wx * m[4] + wy * m[5] + wz * m[6],
            wx * m[8] + wy * m[9] + wz * m[10],
          );
        }
      });
      if (o.arms !== false && s % 2 === 0)
        for (const who of crew) {
          let J;
          try {
            J = C.crew.joints(t, who);
          } catch {
            continue;
          }
          if (!J) continue;
          for (const sd of ['L', 'R']) {
            const e = J['elbow' + sd],
              w = J['hand' + sd];
            if (!e || !w || (off(w) > 0.15 && off(e) > 0.15 && off(e.map((v, i) => (v + w[i]) / 2)) > 0.15)) continue;
            const A = toL(m, e),
              B = toL(m, w),
              L = len(sub(B, A)),
              ax = norm(sub(B, A)),
              u = norm(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
              v = cross(ax, u),
              r = 0.075;
            for (let d = 0; d <= L - 0.06; d += G * 1.5)
              for (let k = 0; k < 16; k++) {
                const an = (k / 16) * 6.2832,
                  c = Math.cos(an) * r,
                  q = Math.sin(an) * r;
                mark(
                  A[0] + ax[0] * d + u[0] * c + v[0] * q,
                  A[1] + ax[1] * d + u[1] * c + v[1] * q,
                  A[2] + ax[2] * d + u[2] * c + v[2] * q,
                );
              }
          }
        }
    }
    if (!n) return { D: null, n, pins };
    if (o.pin)
      for (let k = 0; k < D.length && pins.length < 24; k++)
        if (D[k] === 0) {
          const i = k % nx,
            j = ((k / nx) | 0) % ny,
            l = (k / (nx * ny)) | 0,
            p = [lo[0] + i * G, lo[1] + j * G, lo[2] + l * G];
          if (o.pin(p) && !pins.some((q) => len(sub(q, p)) < 0.06)) pins.push([...p.map((v) => +v.toFixed(3)), 0.04]);
        }
    const F = [];
    for (let l = -1; l <= 0; l++)
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const d = idx(i, j, l);
          if (d < 0) F.push(i, j, l, d, Math.hypot(i, j, l) * G);
        }
    for (const dir of [1, -1])
      for (let q = 0; q < D.length; q++) {
        const k = dir > 0 ? q : D.length - 1 - q;
        let best = D[k];
        if (best === 0) continue;
        const i = k % nx,
          j = ((k / nx) | 0) % ny,
          l = (k / (nx * ny)) | 0;
        for (let e = 0; e < 65; e += 5) {
          const x = i + F[e] * dir,
            y = j + F[e + 1] * dir,
            z = l + F[e + 2] * dir;
          if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
          const v = D[k + F[e + 3] * dir] + F[e + 4];
          if (v < best) best = v;
        }
        D[k] = best;
      }
    return { D, n, pins };
  });
  if (!n) return { clear: () => Infinity, n, pins };
  const margin = o.margin ?? 0.01;
  const clear = (p) => {
    const a = Math.round((p[0] - lo[0]) / G),
      b = Math.round((p[1] - lo[1]) / G),
      c = Math.round((p[2] - lo[2]) / G);
    if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) return Infinity;
    return Math.max(0, D[idx(a, b, c)] - margin);
  };
  return { clear, n, pins };
}
const tagged = (m, kind) => (m.meta?.contact ? m.meta : { ...(m.meta || {}), contact: { kind } });
/*                                                             */
async function mapReady() {
  const { atlas } = await import('./form.js'),
    A = atlas(),
    R = globalThis.__texkitReg;
  if (A.on) return !R?.sealed;
  try {
    const T = globalThis.__texkit || (await import('../../../lib/texkit.js'));
    if (!T?.textures || globalThis.__texkitReg?.sealed) return false;
    T.textures('lodhard', {
      form: {
        width: A.w,
        height: A.h,
        format: 'rgba8',
        wrap: 'clamp',
        compress: false,
        fallback: [0.5, 0.5, 0.78, 1],
        data: A.data,
      },
    });
    A.on = true;
    return true;
  } catch {
    return false;
  }
}
export function enabled(C) {
  const G = globalThis.__cfg || {};
  if (
    globalThis.__dense?.on === false ||
    off(G.dense) ||
    off(G.outside?.dense) ||
    off(C?.cfg?.dense) ||
    off(G.lod) ||
    off(G.lod?.dense) ||
    off(G.denseHard) ||
    off(G.lod?.on) ||
    off(G.lod?.enabled) ||
    G.lod?.off === true ||
    G.lod?.teams?.owner === false
  )
    return false;
  return true;
}
/*                                                                                                                      */
export const hasLod = (half) => !!(globalThis.__lodhardLive || globalThis[Symbol.for('of.lod')]?.halves?.[half]);
const toL = (m, p) => {
  const d = [p[0] - m[12], p[1] - m[13], p[2] - m[14]];
  return [
    d[0] * m[0] + d[1] * m[1] + d[2] * m[2],
    d[0] * m[4] + d[1] * m[5] + d[2] * m[6],
    d[0] * m[8] + d[1] * m[9] + d[2] * m[10],
  ];
};
const dirL = (m, d) => [
  d[0] * m[0] + d[1] * m[1] + d[2] * m[2],
  d[0] * m[4] + d[1] * m[5] + d[2] * m[6],
  d[0] * m[8] + d[1] * m[9] + d[2] * m[10],
];
/*                                                                         */
export function viewsOf(C, it, radius = 0.3) {
  const views = [];
  let pixel = Infinity,
    near = Infinity;
  for (let i = 0; i <= 8; i++) {
    const t = (C.duration * i) / 8,
      m = C._world(it, t);
    if (!m) continue;
    const c = C.cam(t),
      d = Math.max(0.2, len(sub(c.position, [m[12], m[13], m[14]])) - radius * 0.6);
    const px = (2 * d * Math.tan(((c.fovY || 45) * Math.PI) / 360)) / 1080;
    const pos = toL(m, c.position),
      fw = norm(dirL(m, sub(c.target, c.position))),
      rt = norm(cross(fw, dirL(m, c.up || [0, 1, 0]))),
      up = cross(rt, fw),
      ty = Math.tan(((c.fovY || 45) * Math.PI) / 360);
    const frame = (p, tight) => {
      const d = sub(p, pos),
        z = dot(d, fw);
      if (z < 0.05) return 0;
      const pad = (tight ? 0 : 0.2) / z / ty;
      const e = Math.max(Math.abs(dot(d, rt)) / ((z * ty * 16) / 9), Math.abs(dot(d, up)) / (z * ty)) - pad;
      return 1 - smooth(1.0, 1.2, e);
    };
    views.push({ t, m, pos, px, frame });
    if (px < pixel) {
      pixel = px;
      near = d;
    }
  }
  return { views, pixel, near };
}
let softMod;
async function loadSoft() {
  if (softMod !== undefined) return softMod;
  try {
    const [U, B, M, S] = await Promise.all(
      ['unit', 'bagmesh', 'mesh', 'shape'].map((f) => import(`../../soft/${f}.js`)),
    );
    softMod =
      U.unitMesh && B.bagMesh && M.Mesh && S.FACES
        ? { unitMesh: U.unitMesh, bagMesh: B.bagMesh, Mesh: M.Mesh, FACES: S.FACES }
        : null;
  } catch {
    softMod = null;
  }
  return softMod;
}
/*                                                                                                                    */
export function wantsMid(V, O) {
  if (O.mid !== undefined) return !!O.mid;
  const L = globalThis.__cfg?.lod;
  if (L?.cover === 'all' || L?.cull === false || L?.keep || globalThis.__dense?.cfg?.cover === 'all') return true;
  return V.views.some((v) => (v.px * (O.bias ?? 0.8)) / (L?.error > 0 ? 1 / L.error : 1) > 0.0022 * 0.6);
}
const model = (base, A, name) => ({
  ...base,
  _norm: undefined,
  name,
  mesh: A.mesh,
  parts: A.parts,
  bounds: bounds(A.mesh.positions),
  triangles: A.mesh.indices.length / 3,
  dense: undefined,
});
const clean = (m) => {
  const o = { ...m };
  delete o._norm;
  delete o.dense;
  return o;
};
/*                                                           */
function splitBase(built) {
  const { model: M, keys } = built,
    me = M.mesh,
    out = [];
  M.parts.forEach((p, pi) => {
    const by = new Map();
    for (let i = p.start; i < p.start + p.count; i += 3) {
      const k = keys[me.indices[i]],
        g = k?.mount != null ? 'h' + k.mount : k?.strap != null ? 'h' + k.strap : 'root';
      let e = by.get(g);
      if (!e)
        by.set(
          g,
          (e = {
            map: new Map(),
            g: { name: p.name, group: g, P: [], N: [], U: [], A: [], E: [], I: [], n: 0 },
            part: p,
          }),
        );
      for (let c = 0; c < 3; c++) {
        const v = me.indices[i + c];
        let w = e.map.get(v);
        if (w === undefined) {
          w = e.g.n++;
          e.map.set(v, w);
          const G = e.g;
          G.P.push(me.positions[v * 3], me.positions[v * 3 + 1], me.positions[v * 3 + 2]);
          G.N.push(me.normals[v * 3], me.normals[v * 3 + 1], me.normals[v * 3 + 2]);
          G.U.push(me.uvs[v * 2], me.uvs[v * 2 + 1]);
          G.A.push(me.ao[v]);
          G.E.push(0);
        }
        e.g.I.push(w);
      }
    }
    out.push(...by.values());
  });
  return out;
}

const groupsOf = (b) => (t) => {
  const r = b.rec,
    x = clamp(t * r.hz, 0, r.frames - 1),
    f0 = Math.min(r.frames - 2, x | 0),
    u = x - f0,
    out = {};
  b.straps.forEach((S, si) => {
    const n = S.pts.length * 3,
      A = b.srec[si],
      o = f0 * n,
      p = S.pts[0];
    out['h' + si] = new Float32Array([
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      ...[0, 1, 2].map((c) => A[o + c] + (A[o + n + c] - A[o + c]) * u - p[c]),
      1,
    ]);
  });
  return out;
};
async function unit(C, O, rep) {
  const sol = C.built.soft?.solution;
  if (!sol?.bags) return;
  for (const b of Object.values(sol.bags)) {
    if (!b.spec?.unit || !b.mesh || !b.shape?.layout) continue;
    const it = C.byId.get('soft.' + b.id);
    if (!it || Array.isArray(it.model)) continue;
    const V = viewsOf(C, it, 0.4);
    if (!V.views.length) continue;
    const F0 = O.form === false ? null : FORM[C.shot] || (O.form ? FORM.close : null);
    if (V.pixel > (O.maxPixel ?? (F0 ? 0.004 : 0.002)) && !O.all) {
      rep.unit = { skipped: 'far', pixel: V.pixel };
      continue;
    }
    const soft = await loadSoft();
    if (!soft) return;
    const t0 = performance.now();
    const mid = V.views[V.views.length >> 1],
      sunW = C.over?.sun?.dir || [0, 0, 1],
      sun = norm(dirL(mid.m, sunW));
    const h = b.spec.h;
    const inFrame0 = O.all
      ? undefined
      : (p, tight) => {
          let best = 0;
          for (const v of V.views) {
            best = Math.max(best, v.frame(p, tight));
            if (best >= 1) break;
          }
          return best;
        };
    const inFrame = inFrame0;
    const faceW = {};
    for (const F of soft.FACES) {
      let best = -1,
        fr = 0;
      for (const v of V.views) {
        const c = [0, 0, 0];
        c[F.a] = F.s * h[F.a];
        best = Math.max(best, norm(sub(v.pos, c))[F.a] * F.s);
      }
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++) {
          const c = [0, 0, 0];
          c[F.a] = F.s * h[F.a];
          c[F.u] = (i / 2.2) * h[F.u];
          c[F.v] = (j / 2.2) * h[F.v];
          fr = Math.max(fr, inFrame ? inFrame(c) : 1);
        }
      faceW[F.id] = O.all ? 1 : fr <= 0 ? 0 : best > 0.12 ? 1 : best > -0.1 ? 0.3 : 0;
    }
    const seen = (id) => faceW[id] ?? 1;
    let still = true;
    for (let i = 0; i < b.rec.D.length; i++)
      if (Math.abs(b.rec.D[i]) > 1e-5) {
        still = false;
        break;
      }
    for (let i = 0; still && i < b.rec.strain.length; i++) if (b.rec.strain[i] > 1e-4) still = false;
    if (!b.straps.every((s) => s.rooted)) still = false;
    const live = !O.inline && (still ? hasLod('core') || hasLod('soft') : hasLod('soft'));
    if (!still && (!live || O.deform === false)) {
      rep.unit = { skipped: 'deforming' };
      continue;
    }
    installShade(O.shade || {});
    let rec = recordUnit(soft, b);
    const base = it.model,
      byName = new Map(base.parts.map((p) => [p.name.replace(/^soft-/, ''), p]));
    const edge = (e) => (e > 4 ? e : clamp(e, 0, 1));
    const near = V.pixel < 0.0016 && still;
    const form = F0 ? { ...F0, ...(typeof O.form === 'object' ? O.form : {}) } : null;
    let room = null,
      was = null;
    if (form) {
      form.strength = +(globalThis.__cfg?.formStrength ?? 1) || 1;
      const painted = installPaint();
      form.map = painted && form.map !== false && canMap() && (await mapReady());
      if (form.map) installPaint({ map: true, ...(O.shade?.map || {}) });
    }
    const measure = () => {
      const lo = h.map((v) => -v - 0.14),
        hi = h.map((v) => v + 0.14);
      if (form.faces?.length === 1 && form.faces[0] === '+y') {
        lo[1] = h[1] - 0.12;
        if (form.only === 'cush') lo[2] = -0.02;
      }
      room = roomOf(C, it, lo, hi, {
        hz: still ? 10 : 8,
        margin: still ? 0.022 : 0.03,
        pin: (p) => Math.max(...p.map((v, i) => Math.abs(v) - h[i])) < 0.03,
      });
      form.clear = room.clear;
      form.room = room.n ? room.clear : null;
      form.x13clear = form.faces
        ? roomOf(
            C,
            it,
            h.map((v) => -v - 0.14),
            h.map((v) => v + 0.14),
            { hz: 6, margin: 0.03 },
          ).clear
        : room.clear;
    };
    let q = O.q ?? (form ? form.detail : near ? 1 : 0.6);
    const fields = {};
    const make = (qq, full, share = 1) =>
      denseUnit(soft, b, rec, {
        q: qq,
        full,
        live: live && !O.proof,
        fields,
        sun,
        seen,
        inFrame: form && inFrame ? (p) => 0.6 + 0.4 * inFrame(p) : inFrame,
        amp: O.amp ?? AMP,
        form,
        detail: qq,
        budget: form && (O.cap ?? form.budget) * share,
        was: form?.was,
        ...(O.cloth || {}),
      });
    const listOf = (K, merge) => {
      const L = [];
      const acc = new Map();
      for (const g of K.b.values()) {
        if (!g.I.length) continue;
        const part = byName.get(g.name);
        if (!part) continue;
        if (merge) {
          let a = acc.get(g.name);
          if (!a) {
            acc.set(
              g.name,
              (a = { g: { name: g.name, group: 'root', P: [], N: [], U: [], A: [], E: [], I: [], n: 0 }, part, edge }),
            );
            L.push(a);
          }
          const o = a.g.n;
          for (const k of ['P', 'N', 'U', 'A', 'E']) for (const v of g[k]) a.g[k].push(v);
          for (const i of g.I) a.g.I.push(i + o);
          a.g.n += g.n;
        } else L.push({ g, part, edge });
      }
      return L;
    };
    const count = (K) => [...K.b.values()].reduce((s, g) => s + (K.kept.has(g.name) ? 0 : g.I.length / 3), 0);
    const groups = groupsOf(b);
    const rigid = (target, m) => {
      const { deform, ...o } = target.o;
      target.o = { ...o, model: m, groups };
      target.model = C._model(m, target.id, target.o);
    };
    const key = (e) => e.g.group + '|' + e.part.name;
    const speck = (e) => {
      const [x, y, z] = e.g.P;
      return {
        ...e,
        g: {
          name: e.g.name,
          group: e.g.group,
          P: [x, y, z, x + 1e-5, y, z, x, y + 1e-5, z],
          N: [0, 0, 1, 0, 0, 1, 0, 0, 1],
          U: [0, 0, 0, 0, 0, 0],
          A: [1, 1, 1],
          E: [0, 0, 0],
          I: [0, 1, 2],
          n: 3,
        },
      };
    };
    const core = live && still && hasLod('core') && !O.proof;
    const build = (target, t1) => {
      if (form) {
        measure();
        form.was = was;
      }
      let K0 = make(q, !!form || near || q >= 0.75),
        tris = count(K0);
      const cap = O.cap ?? CAP;
      if (!form && tris > cap * 1.08 && !O.q) {
        q *= Math.max(0.6, Math.sqrt(cap / tris) * 0.95);
        K0 = make(q, near);
        tris = count(K0);
      }
      let mid1;
      if (O.proof) {
        const v = String(O.proof),
          isClay = /clay/.test(v),
          A = /^old/.test(v) ? assemble(splitBase(b.mesh)) : assemble(listOf(K0));
        const parts = A.parts.map((p) => (isClay ? clay(p) : p));
        if (isClay) A.mesh.ao.fill(1);
        rigid(it, clean(model(base, { mesh: A.mesh, parts }, 'lh-' + v)));
      } else if (live) {
        const zoom = globalThis.__lod?.zoom?.(C.shot) ?? 3;
        const K1 = form
          ? (O.mid ?? V.views.some((v) => v.px > 0.004))
            ? make(q * 0.6, true, 0.4)
            : null
          : near && wantsMid(V, O)
            ? make(q * 0.55, true)
            : null;
        if (K1) mid1 = count(K1);
        const attach = (m, L0, L1, cage) => {
          const a = new Map(L0.map((e) => [key(e), e])),
            c = L1 && new Map(L1.map((e) => [key(e), e]));
          m.parts.forEach((p) => {
            const k = (p.group || 'root') + '|' + p.name,
              e0 = a.get(k),
              e1 = c?.get(k);
            if (!e0 || K0.kept.has(e0.g.name)) return;
            const levels = [{ ...bucketMesh(e0.g, edge), error: 0 }];
            if (c) levels.push({ ...bucketMesh((e1 || speck(e0)).g, edge), error: form ? 0.005 : 0.0022 });
            p.dense = {
              levels,
              far: 'base',
              farError: 0.012,
              group: 'lodhard-unit',
              team: 'owner',
              shadow: O.shadow || 'same',
              bias: O.bias ?? 0.8,
              keepSmall: true,
              ...(cage ? { bind: 'cage' } : {}),
            };
            if (form)
              Object.assign(p.dense, {
                farError: FAR,
                zoom,
                hold: true,
                preserve: true,
                ...(room?.pins.length && /cloth|cush/.test(e0.g.name) ? { pin: room.pins } : {}),
              });
          });
        };
        if (core) {
          const L0 = listOf(K0),
            L1 = K1 && listOf(K1);
          if (target) attach(target, L0, L1);
          else {
            const B = splitBase(b.mesh),
              have = new Set(B.map(key));
            for (const e of [...L0, ...(L1 || [])])
              if (!have.has(key(e))) {
                have.add(key(e));
                B.push(speck(e));
              }
            const m = clean(model(base, assemble(B), base.name + '-lh'));
            attach(m, L0, L1);
            rigid(it, m);
          }
        } else attach(target || base, listOf(K0, true), K1 && listOf(K1, true), true);
      } else {
        rigid(it, clean(model(base, assemble(listOf(K0)), base.name + '-dense')));
      }
      const per = {};
      if (form)
        for (const g of K0.b.values())
          if (!K0.kept.has(g.name)) {
            const k = /^cush/.test(g.name)
              ? 'bumper'
              : /^cloth/.test(g.name)
                ? 'cover'
                : /web|band|trim|seam/.test(g.name)
                  ? 'webbing'
                  : /handle|grip/.test(g.name)
                    ? 'handles'
                    : 'fittings';
            per[k] = (per[k] || 0) + g.I.length / 3;
          }
      rep.unit = {
        form: form
          ? {
              strength: form.strength,
              map: !!K0.form.map,
              gloves: room?.n,
              held: K0.held || 0,
              late: !!target,
              tol: +(K0.tol * 1000).toFixed(2),
              per,
              mm: Object.fromEntries(
                Object.values(K0.form.panels)
                  .filter((P) => !P.rim)
                  .map((P) => [P.name, [Math.round(P.low * 1000), Math.round(P.top * 1000)]]),
              ),
            }
          : 0,
        faces: faceW,
        base: base.mesh.indices.length / 3,
        dense: tris,
        mid: mid1,
        q: +q.toFixed(2),
        still,
        live,
        pixel: +V.pixel.toFixed(5),
        ms: Math.round(pre + performance.now() - t1),
      };
    };
    let pre = 0;
    if (form && live && !O.proof) {
      let target = base;
      if (core) {
        const old = {},
          mk = (qq, full) =>
            denseUnit(soft, b, rec, {
              q: qq,
              full,
              bare: true,
              fields: old,
              sun,
              seen,
              inFrame,
              amp: O.amp ?? AMP,
              ...(O.cloth || {}),
            });
        let q0 = O.q ?? (near ? 1 : 0.6),
          W0 = mk(q0, near || q0 >= 0.75);
        const n0 = count(W0),
          cap = O.cap ?? CAP;
        if (n0 > cap * 1.08 && !O.q) {
          q0 *= Math.max(0.6, Math.sqrt(cap / n0) * 0.95);
          W0 = mk(q0, near);
        }
        const W1 = near && wantsMid(V, O) ? mk(q0 * 0.55, true) : null;
        was = W0;
        const L0 = listOf(W0),
          L1 = W1 && listOf(W1),
          B = splitBase(b.mesh),
          have = new Set(B.map(key));
        for (const e of [...L0, ...(L1 || [])])
          if (!have.has(key(e))) {
            have.add(key(e));
            B.push(speck(e));
          }
        const m = clean(model(base, assemble(B), base.name + '-lh'));
        m.meta = tagged(base, 'unit');
        const a = new Map(L0.map((e) => [key(e), e])),
          c = L1 && new Map(L1.map((e) => [key(e), e]));
        for (const p of m.parts) {
          const k = (p.group || 'root') + '|' + p.name,
            e0 = a.get(k),
            e1 = c?.get(k);
          if (!e0 || W0.kept.has(e0.g.name)) continue;
          const levels = [{ ...bucketMesh(e0.g, edge), error: 0 }];
          if (c) levels.push({ ...bucketMesh((e1 || speck(e0)).g, edge), error: 0.0022 });
          p.dense = {
            levels,
            far: 'base',
            farError: 0.012,
            group: 'lodhard-unit',
            team: 'owner',
            shadow: O.shadow || 'same',
            bias: O.bias ?? 0.8,
            keepSmall: true,
          };
        }
        rigid(it, m);
        target = it.model;
      } else base.meta = tagged(base, 'unit');
      pre = performance.now() - t0;
      const free = () => {
        rec = room = was = null;
        form.clear = form.room = form.was = null;
        for (const k in fields) delete fields[k];
      };
      defer(
        C,
        O,
        target,
        () => {
          try {
            if (core) for (const p of target.parts) delete p.dense;
            build(target, performance.now());
          } finally {
            free();
          }
        },
        (e) => {
          rep.unit = { error: String(e?.stack || e) };
        },
      );
    } else build(null, t0);
  }
}
/*                                                                                                         */
export function defer(C, O, m, f, fail) {
  const go = () => {
    try {
      f();
    } catch (e) {
      fail(e);
      console.warn('[outside] lodhard: ' + (e?.message || e));
    }
    f = fail = null;
  };
  if (O.late === false || !Array.isArray(C.later) || !C.later.length) return go();
  const p = m.parts.some((q) => q.dense) ? null : m.parts[0];
  if (p) p.dense = { levels: [], far: 'base', team: 'owner' };
  const run = () => {
    if (p) delete p.dense;
    go();
  };
  const L = C.later,
    K = Symbol.for('lodhard.last');
  if (L[K]) return void L[K].push(run);
  const Q = [],
    prev = L[Symbol.iterator],
    end = () => {
      POSED.set(C, new Map());
      try {
        while (Q.length) Q.shift()();
      } finally {
        POSED.delete(C);
      }
    };
  try {
    Object.defineProperty(L, '__afterHook', {
      configurable: true,
      value: () => {
        if (Q.length) return end();
      },
    }); /*fastiter*/
    Object.defineProperty(L, K, { value: Q });
    Q.push(run);
  } catch {
    L.push(run);
  }
}
/*                                                                              */
export async function attachDense(C, D) {
  if (!whole() || !C?.items) return;
  const O = options(C),
    rep = (stats.shots[C.shot] = {});
  const run = async (k, f) => {
    if (O[k] === false) return;
    try {
      await f(C, O, rep);
    } catch (e) {
      rep[k] = { error: String(e?.stack || e) };
      console.warn('[outside] lodhard ' + k + ': ' + (e?.message || e));
    }
  };
  const on = D?.on !== false && enabled(C);
  rep.dense = on;
  if (on && O.geometry !== false && (O.all || (O.shots || SHOTS).includes(C.shot))) {
    if (O.hideCrew)
      for (const it of C.items)
        if (/^astro/.test(it.id) && !/tool|socket/.test(it.id)) {
          it.o = { ...it.o, visible: () => false };
          it.moving = true;
        }
    await run('unit', unit);
    for (const k of EXTRA)
      await run(k, async (...a) =>
        (await import(`./${k}.js`)).apply(...a, { viewsOf, wantsMid, hasLod, model, clean, roomOf, tagged, defer }),
      );
  }
  if (on && O.geometry !== false && hasLod('core')) await x13dhardMain(C, O, viewsOf);
  await finish(C, O, { study });
}
const EXTRA = ['tool'],
  SHOTS = ['close', 'work-2'];
