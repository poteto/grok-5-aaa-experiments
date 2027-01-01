import { Kit } from '../core/kit.js';
import { qMul } from '../core/skeleton.js';
import { makeRng, hashString } from '../../../engine/rng.js';
import { buildDendro } from './dendro.js';
import { buildFan } from './fan.js';
import { buildCrinoid } from './crinoid.js';
import { sprayAtlas } from './sprays.js';
import { dendroMats, fanMats, crinoidMats } from './materials.js';
import { registerClasses } from './motion-classes.js';
import { CLASS_NAMES, CLASS_INDEX } from '../core/motion.js';
import { shadowSupport, norm } from './util.js';

const MATS = { dendro: dendroMats, fan: fanMats, crinoid: crinoidMats };
const VS = 20;

class RecKit extends Kit {
  constructor() {
    super({});
    this.slots = [];
  }
  material(name) {
    const slot = name.split('.').slice(0, 2).join('.');
    let i = this.slots.indexOf(slot);
    if (i < 0) {
      i = this.slots.length;
      this.slots.push(slot);
    }
    return i;
  }
}

const LEANS = [0, 0.5];
export function catalogue() {
  const L = [];
  const forms = ['glomerate', 'umbellate', 'divaricate', 'arborescent'];
  ['broad', 'lobed', 'twin', 'tall', 'cupped', 'swept'].forEach((form, i) =>
    L.push({ id: 'fan' + i, kind: 'fan', size: i < 4 ? 1.4 : 1.1, form }),
  );
  ['swept', 'cupped', 'tall', 'lobed'].forEach((form, i) =>
    L.push({ id: 'fanS' + i, kind: 'fan', size: 0.6, small: true, form }),
  );
  for (let i = 0; i < 5; i++)
    L.push({ id: 'dendroN' + i, kind: 'dendro', size: 0.5, form: forms[i % 4], lean: i % 2, near: true });
  for (let i = 0; i < 12; i++)
    L.push({ id: 'dendro' + i, kind: 'dendro', size: 0.45, form: forms[(i + (i >> 2)) % 4], lean: i % 2, near: false });
  for (let i = 0; i < 2; i++) L.push({ id: 'crinoid' + i, kind: 'crinoid', size: 1, arms: [20, 30][i] });
  return L;
}

const ANY = { dendro: 'rose', fan: 'red', crinoid: 'rust' };

export function generate(spec, seed) {
  registerClasses();
  shadowSupport.proxy = true;
  const kit = new RecKit();
  const rng = makeRng(hashString(spec.id) ^ seed);
  kit.organism({ pos: [0, 0, 0] });
  const mats = MATS[spec.kind](kit, ANY[spec.kind]);
  let info;
  if (spec.kind === 'fan') info = buildFan(kit, rng, { height: spec.size, mats, small: !!spec.small, form: spec.form });
  else if (spec.kind === 'dendro') {
    const a = LEANS[spec.lean];
    info = buildDendro(kit, rng, {
      height: spec.size,
      form: spec.form,
      mats,
      depth: 3,
      up: norm([-Math.sin(a), Math.cos(a), 0]),
      noNear: !spec.near,
    });
  } else info = buildCrinoid(kit, rng, { mats, arms: spec.arms, noNear: !spec.near });
  kit.endOrganism();
  const nodes = kit.skel.nodes.map(({ probe, ...rest }) => ({ ...rest, cls: CLASS_NAMES[rest.cls] }));
  const tiles = [];
  const meshes = kit.meshes.map((m) => {
    const card = !!(m.sheet && m.sheet.card);
    const V = m.verts,
      F = new Float32Array(V.length * VS);
    for (let i = 0; i < V.length; i++) {
      const v = V[i],
        o = i * VS;
      F[o] = v.p[0];
      F[o + 1] = v.p[1];
      F[o + 2] = v.p[2];
      F[o + 3] = v.n[0];
      F[o + 4] = v.n[1];
      F[o + 5] = v.n[2];
      F[o + 6] = v.uv ? v.uv[0] : 0;
      F[o + 7] = v.uv ? v.uv[1] : 0;
      F[o + 8] = v.node;
      F[o + 9] = v.node2 ?? v.node;
      F[o + 10] = v.w || 0;
      F[o + 11] = v.along ?? 0;
      F[o + 12] = v.ao ?? 1;
      F[o + 13] = v.var ?? 0.5;
      F[o + 14] = v.radMM ?? 3;
      F[o + 15] = v.mat ?? m.mat;
      if (card) F[o + 19] = v.alpha ?? 1;
      else if (v.thin) {
        F[o + 16] = v.thin[0];
        F[o + 17] = v.thin[1];
        F[o + 18] = v.thin[2];
        F[o + 19] = v.thinR || 1e-6;
      }
    }
    return {
      F,
      idx: Uint32Array.from(m.idx),
      mat: m.mat,
      lodMask: m.lodMask,
      shadow: m.shadow,
      sheetFade: m.sheetFade,
      sheet: packSheet(m.sheet, tiles),
    };
  });
  const cells = new Map(),
    CS = spec.kind === 'fan' ? 0.16 : spec.kind === 'dendro' ? 0.1 : 0.06;
  const addS = (x, y, z) => {
    const k = (Math.floor(x / CS) + 512) * 1048576 + (Math.floor(y / CS) + 512) * 1024 + Math.floor(z / CS) + 512;
    const c = cells.get(k);
    if (c) {
      c[0] += x;
      c[1] += y;
      c[2] += z;
      c[3]++;
    } else cells.set(k, [x, y, z, 1]);
  };
  let reach = 0;
  for (const m of meshes) {
    if (m.lodMask === 0) continue;
    if (spec.kind === 'dendro' && !(m.lodMask & 2)) continue;
    for (let o = 0; o < m.F.length; o += m.sheet ? VS : VS * 3) addS(m.F[o], m.F[o + 1], m.F[o + 2]);
  }
  const samples = new Float32Array(cells.size * 4);
  let k = 0;
  for (const c of cells.values()) {
    const x = c[0] / c[3],
      y = c[1] / c[3],
      z = c[2] / c[3];
    samples[k++] = x;
    samples[k++] = y;
    samples[k++] = z;
    samples[k++] = c[3];
    reach = Math.max(reach, Math.hypot(x, y, z));
  }
  return {
    id: spec.id,
    kind: spec.kind,
    size: spec.size,
    form: spec.form,
    slots: kit.slots,
    nodes,
    groups: kit.skel.groups,
    meshes,
    tiles,
    samples,
    cell: CS,
    reach,
    info,
  };
}

function packSheet(S, tiles) {
  if (!S) return null;
  const { mips, vein, ...rest } = S;
  if (S.card && mips === sprayAtlas()) return { ...rest, tile: 'spray' };
  const at = (t) => {
    let i = tiles.indexOf(t);
    if (i < 0) i = tiles.push(t) - 1;
    return i;
  };
  return { ...rest, tile: at(mips), vein: vein ? at(vein) : -1 };
}

export function transfers(v) {
  const t = [v.samples.buffer];
  for (const m of v.meshes) t.push(m.F.buffer, m.idx.buffer);
  for (const mips of v.tiles) for (const d of mips) t.push(d.buffer);
  return t;
}

function sortCards(F, I, eye) {
  const n = I.length / 6,
    key = new Float32Array(n),
    ord = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const a = I[i * 6] * VS,
      b = I[i * 6 + 2] * VS;
    key[i] = Math.hypot(
      (F[a] + F[b]) / 2 - eye[0],
      (F[a + 1] + F[b + 1]) / 2 - eye[1],
      (F[a + 2] + F[b + 2]) / 2 - eye[2],
    );
    ord[i] = i;
  }
  ord.sort((p, q) => key[q] - key[p]);
  const out = new Uint32Array(I.length);
  for (let i = 0; i < n; i++) out.set(I.subarray(ord[i] * 6, ord[i] * 6 + 6), i * 6);
  return out;
}

export function stamp(kit, v, o) {
  const org = kit.cur;
  const remap = [];
  const S = o.shape;
  MATS[v.kind](
    {
      material: (name, desc) => {
        const i = v.slots.indexOf(name.split('.').slice(0, 2).join('.'));
        const id = kit.material(name, desc);
        if (i >= 0) remap[i] = id;
        return id;
      },
    },
    o.color,
  );
  const N = kit.skel.nodes;
  const base = N.length;
  const delay = o.delay || 0,
    sc = org.scale;
  for (const [st, cnt] of v.groups) {
    kit.beginGroup();
    for (let i = st; i < st + cnt; i++) {
      const n = v.nodes[i];
      N.push({
        ...n,
        cls: CLASS_INDEX[n.cls],
        parent: n.parent >= 0 ? base + n.parent : -1,
        p: kit.toWorld(org, S ? S.map(n.p[0], n.p[1], n.p[2], [0, 0, 0]) : n.p),
        rot: qMul(org.rot, n.rot),
        autoAxis: kit.dirToWorld(org, n.autoAxis),
        probe: org.probe,
        delay: n.delay + delay,
        radius: n.radius * sc,
        gain: n.gain * (o.calm ?? 1),
        autoAmp: n.autoAmp * (o.calm ?? 1),
      });
    }
    kit.endGroup();
  }
  const keep = o.lods ?? 7;
  const have = v.meshes.reduce((a, m) => a | (m.sheet || m.sheetFade ? 0 : m.lodMask), 0);
  for (const m of v.meshes) {
    let mask = m.lodMask;
    const card = !!(m.sheet && m.sheet.card);
    if (mask === 0) {
      if (o.shadow === false) continue;
    } else if ((!m.sheet || card) && !m.sheetFade) {
      mask &= keep;
      if (!mask) continue;
      const kept = have & keep;
      const lo = kept & -kept,
        hi = kept & 4 ? 4 : kept & 2 ? 2 : 1;
      if (mask & lo) mask |= lo - 1;
      if (mask & hi) mask |= 7 & ~(hi * 2 - 1);
    }
    const F = m.F,
      n = F.length / VS,
      verts = new Array(n);
    const contact = o.contact && mask ? o.contact : null,
      lim = contact ? contact.lim : 0;
    const whole = card && v.kind === 'dendro',
      sh = [0, 0, 0];
    for (let i = 0, q = 0; i < n; i++, q += VS) {
      const tr = F[q + 19];
      const vert = {
        p: [F[q], F[q + 1], F[q + 2]],
        n: [F[q + 3], F[q + 4], F[q + 5]],
        uv: [F[q + 6], F[q + 7]],
        node: base + F[q + 8],
        node2: base + F[q + 9],
        w: F[q + 10],
        along: F[q + 11],
        ao: contact && F[q + 1] < lim ? F[q + 12] * contact(F[q], F[q + 1], F[q + 2]) : F[q + 12],
        var: F[q + 13],
        radMM: F[q + 14],
        mat: remap[F[q + 15]],
        thin: null,
        thinR: 0,
      };
      if (card) vert.alpha = tr;
      else if (tr !== 0) {
        vert.thin = [F[q + 16], F[q + 17], F[q + 18]];
        vert.thinR = tr;
      }
      if (S) {
        const p = vert.p;
        if (vert.thin && S.girth !== 1) {
          const t = vert.thin,
            g = S.girth;
          S.map(F[q] - t[0], F[q + 1] - t[1], F[q + 2] - t[2], p);
          t[0] *= g;
          t[1] *= g;
          t[2] *= g;
          vert.thinR = tr * g;
          p[0] += t[0];
          p[1] += t[1];
          p[2] += t[2];
        } else if (whole) {
          if ((i & 3) === 0) {
            const mx = (F[q] + F[q + 2 * VS]) / 2,
              my = (F[q + 1] + F[q + 1 + 2 * VS]) / 2,
              mz = (F[q + 2] + F[q + 2 + 2 * VS]) / 2;
            S.map(mx, my, mz, sh);
            sh[0] -= mx;
            sh[1] -= my;
            sh[2] -= mz;
          }
          p[0] += sh[0];
          p[1] += sh[1];
          p[2] += sh[2];
        } else S.map(F[q], F[q + 1], F[q + 2], p);
        const nn = S.nrm(F[q], F[q + 1], F[q + 2], vert.n, vert.n),
          l = 1 / (Math.sqrt(nn[0] * nn[0] + nn[1] * nn[1] + nn[2] * nn[2]) || 1);
        nn[0] *= l;
        nn[1] *= l;
        nn[2] *= l;
      }
      verts[i] = vert;
    }
    if (card) {
      const S = m.sheet;
      kit.cards(verts, o.eye ? sortCards(F, m.idx, o.eye) : m.idx, remap[m.mat], {
        mips: S.tile === 'spray' ? sprayAtlas() : v.tiles[S.tile],
        lodMask: mask,
        edge: S.edge,
        flip: S.flip,
        dark: S.dark,
        order: S.order,
        vein: S.vein >= 0 ? v.tiles[S.vein] : null,
      });
      continue;
    }
    const out = kit.mesh(verts, m.idx, remap[m.mat], { lodMask: mask, shadow: m.shadow, sheetFade: m.sheetFade });
    if (m.sheet) out.sheet = { mips: v.tiles[m.sheet.tile], spacing: m.sheet.spacing };
  }
  return base;
}

export class Variants {
  constructor(seed, pending) {
    this.seed = seed;
    this.list = catalogue();
    this.pending = pending || new Map();
    this.cache = new Map();
    this.used = new Map();
    this.waitMs = 0;
  }
  peek(want, cost = () => 0) {
    const u = (s) => this.used.get(s.id) || 0;
    const L = this.list
      .filter(want)
      .map((s) => [cost(s) + u(s), s])
      .filter((e) => e[0] < Infinity);
    if (!L.length) return null;
    L.sort((a, b) => a[0] - b[0]);
    return this.get(L[0][1]);
  }
  use(v) {
    this.used.set(v.id, (this.used.get(v.id) || 0) + 1);
  }
  async get(spec) {
    let v = this.cache.get(spec.id);
    if (!v) {
      const p = this.pending.get(spec.id);
      if (p) {
        const t = performance.now();
        v = await p;
        this.waitMs += performance.now() - t;
      }
      if (!v) v = generate(spec, this.seed);
      this.cache.set(spec.id, v);
    }
    return v;
  }
}
