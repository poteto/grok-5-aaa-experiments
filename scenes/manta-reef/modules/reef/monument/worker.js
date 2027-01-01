import { transfer } from '../lib/pool.js';
import { packVerts, VBYTES } from '../terrain/gen.js';
import { growBatch, IW } from '../corals/grow.js';
import { STRIDE, H } from '../corals/site.js';
import { SPECIES } from '../corals/species.js';
import { XW } from '../grown/plan.js';
import { LW, packLook } from '../grown/looks.js';
import { Rng, sat } from '../corals/util.js';
import { buildFormation, fieldOf, SW } from './build.js';
import { Seats, costOf } from './seat.js';
import * as DR from './dress.js';
const dress = DR.dress;
import { groundAt } from './ground.js';
import { makeView } from './view.js';
import { packField } from './field.js';
import { landCoarse } from './land-build.js';

export function run({ site, cams, budget, split, job }) {
  if (job) return runGroups(job);
  const t0 = performance.now();
  const B = buildFormation(site),
    { V, I, nv } = B;
  const verts = packVerts(V, nv, 1, null),
    U = new Uint32Array(verts),
    U8 = new Uint8Array(verts);
  const e = (c) => Math.round(sat(c) * 31);
  const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let v = 0; v < nv; v++) {
    for (let k = 0; k < 3; k++) {
      const a = V[v * 13 + k];
      if (a < box[k]) box[k] = a;
      if (a > box[k + 3]) box[k + 3] = a;
    }
    U8[v * VBYTES + 22] = 0;
    U[v * 8 + 6] &= 0xfff00000;
    if (B.stain) {
      const s = B.stain,
        o = v * 6;
      U8[v * VBYTES + 22] = Math.round(sat(s[o + 4]) * 255);
      U8[v * VBYTES + 21] = Math.round(sat(s[o + 5]) * 255);
      U[v * 8 + 6] |= e(s[o]) | (e(s[o + 1]) << 5) | (e(s[o + 2]) << 10) | (e(s[o + 3]) << 15);
    }
  }
  const t1 = performance.now();
  const out = { nv, verts, idx: I, box, ms: t1 - t0, growMs: 0, n: 0, chunks: [] };
  out.field = packField(B.G);
  const tr = [verts, I.buffer, out.field.D.buffer];
  if (budget > 0) {
    const rock = fieldOf(B.G),
      seats = new Seats(rock),
      { view, seen } = makeView(cams);
    dress({
      site,
      samples: B.samples,
      SW,
      rock,
      seats,
      rng: new Rng(site.seed * 31 + 7),
      view,
      seen,
      ground: groundAt,
      budget,
    });
    const { D, X, n } = seats.pack();
    out.D = D;
    out.n = n;
    tr.push(D.buffer);
    const groups = new Map();
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE,
        k = `${Math.floor(D[o] / 5)},${Math.floor(D[o + 1] / 5)},${Math.floor(D[o + 2] / 5)}`;
      let g = groups.get(k);
      if (!g) groups.set(k, (g = []));
      g.push(i);
    }
    if (split > 1) splitGroups([...groups.values()], split, D, X, seats.list, site, rock, B.G, out, tr);
    else
      for (const list of groups.values()) {
        const c = growOne(
            list,
            D,
            X,
            list.map((i) => seats.list[i]),
            site,
            rock,
          ),
          r = c.r;
        out.chunks.push(c);
        tr.push(r.v, r.i.buffer, r.info.buffer, r.seen.buffer, r.looks.buffer);
      }
    out.growMs = performance.now() - t1;
  }
  if (split > 1 && !out.jobs) out.jobs = [];
  return transfer(out, tr);
}

const buffers = ({ r }) => [r.v, r.i.buffer, r.info.buffer, r.seen.buffer, r.looks.buffer];
function growOne(list, D, X, seats, site, rock) {
  const d = new Float32Array(list.length * STRIDE),
    x = new Float32Array(list.length * XW);
  list.forEach((i, m) => {
    d.set(D.subarray(i * STRIDE, (i + 1) * STRIDE), m * STRIDE);
    x.set(X.subarray(i * XW, (i + 1) * XW), m * XW);
  });
  return growPacked(list, d, x, seats, site, rock);
}
function growPacked(list, d, x, seats, site, rock) {
  const r = DR.growGroup ? DR.growGroup(d, x, seats, growBatch, { site, rock }) : growBatch({ D: d, X: x });
  seats.forEach((c, m) => {
    const l = c.look;
    if (l) mergeLook(r.looks, m, l);
  });
  let nx = 0,
    ny = 0,
    nz = 0;
  for (let q = 0; q < list.length; q++) {
    nx += d[q * STRIDE + H.nx];
    ny += d[q * STRIDE + H.ny];
    nz += d[q * STRIDE + H.nz];
  }
  return { list, r, n: [nx / list.length, ny / list.length, nz / list.length] };
}

function portable(c) {
  if (c.part)
    return {
      custom: true,
      part: true,
      dist: c.dist,
      rec: c.rec,
      look: c.look,
      mesh: c.mesh ? { v: c.mesh.v, i: c.mesh.i, ms: { giant: c.mesh.ms.giant } } : null,
    };
  if (!c.custom)
    return {
      custom: false,
      gd: c.gd,
      tall: c.tall,
      form: c.F.form,
      dist: c.dist,
      x: c.x,
      y: c.y,
      z: c.z,
      ax: c.ax,
      ay: c.ay,
      az: c.az,
      hmax: c.hmax,
      hh: c.hh,
      look: c.look,
    };
  const { F, ...rest } = c;
  return { ...rest, form: F.form, sp: c.sp };
}
function restore(c) {
  if (c.part) return c;
  if (!c.custom) return { ...c, F: { form: c.form } };
  return { ...c, F: SPECIES[c.sp] };
}

function splitGroups(lists, split, D, X, seats, site, rock, G, out, tr) {
  const todo = [];
  lists.forEach((list, k) => {
    let cost = 0;
    for (const i of list) {
      const c = seats[i];
      if (!c.part) cost += c.custom ? (c.grow.kind === 'tables' ? 3000 : 1000) : costOf(c.gd || c.dist, c.R, c.F.form);
    }
    if (!cost) {
      const c = growOne(
        list,
        D,
        X,
        list.map((i) => seats[i]),
        site,
        rock,
      );
      out.chunks.push(c);
      tr.push(...buffers(c));
      return;
    }
    out.chunks.push(null);
    todo.push({ k, list, cost });
  });
  todo.sort((a, b) => b.cost - a.cost || a.k - b.k);
  const jobs = [];
  for (let q = 0; q < Math.min(Math.ceil(split), todo.length); q++) jobs.push({ site, groups: [], G: null, cost: 0 });
  const { F, S, NY, h, ox, oy, oz, SI, SJ, far } = G,
    plain = { F, S, NY, h, ox, oy, oz, SI, SJ, far: !!far };
  for (const { k, list, cost } of todo) {
    let job = jobs[0];
    for (const j of jobs) if (j.cost < job.cost) job = j;
    const d = new Float32Array(list.length * STRIDE),
      x = new Float32Array(list.length * XW);
    list.forEach((i, m) => {
      d.set(D.subarray(i * STRIDE, (i + 1) * STRIDE), m * STRIDE);
      x.set(X.subarray(i * XW, (i + 1) * XW), m * XW);
    });
    const ss = list.map((i) => portable(seats[i]));
    for (const c of ss) {
      if (c.custom && !c.part) job.G = plain;
      if (c.mesh) tr.push(c.mesh.v, c.mesh.i.buffer);
    }
    tr.push(d.buffer, x.buffer);
    job.groups.push({ k, list, d, x, seats: ss });
    job.cost += cost;
  }
  out.jobs = jobs;
}
function runGroups({ site, groups, G }) {
  const t0 = performance.now();
  const rock = G ? fieldOf({ ...G, far: G.far ? landCoarse(site) : null }) : null,
    tr = [];
  const chunks = groups.map(({ k, list, d, x, seats }) => {
    const c = growPacked(list, d, x, seats.map(restore), site, rock);
    tr.push(...buffers(c));
    return { k, c };
  });
  return transfer({ chunks, growMs: performance.now() - t0 }, tr);
}

export function join(out, results) {
  for (const r of results) {
    for (const { k, c } of r.chunks) out.chunks[k] = c;
    out.growMs += r.growMs;
  }
  delete out.jobs;
  return out;
}

function mergeLook(L, m, l) {
  const o = m * LW;
  if (!L[o]) {
    packLook(L, m, l);
    return;
  }
  L[o + 1] *= l.gain ?? 1;
  L[o + 2] += l.warm ?? 0;
  L[o + 3] += l.cool ?? 0;
  L[o + 4] *= l.tip ?? 1;
  L[o + 5] *= l.relief ?? 1;
  L[o + 6] *= l.occ ?? 1;
  if (l.extra) l.extra.forEach((v, k) => (L[o + 8 + k] = v));
}
