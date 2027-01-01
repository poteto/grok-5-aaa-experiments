import { Skeleton, qMul, qRot, qIdent, frameFromTangent } from './skeleton.js';
import { CLASS_INDEX } from './motion.js';
import { buildSheet } from './sheet.js';

export function packMaterial(m) {
  const base = m.base || [0.5, 0.5, 0.5],
    mid = m.mid || base,
    tip = m.tip || mid;
  const fl = m.fluor || [0, 0, 0],
    fe = m.fluorEff ?? 0.1;
  return [
    ...base,
    m.gradStart ?? 0.0,
    ...mid,
    m.gradEnd ?? 0.6,
    ...tip,
    m.tipStart ?? 0.8,
    m.trans ?? 0.6,
    m.rough ?? 0.5,
    m.spec ?? 0.03,
    m.thickMM ?? 1.5,
    fl[0] * fe,
    fl[1] * fe,
    fl[2] * fe,
    m.fluorTip ?? 1.0,
    ...(m.ldMM || [5.2, 3.9, 3.2]),
    m.wrap ?? 0.4,
    m.pattern ?? 0,
    m.patFreq ?? 8,
    m.patStrength ?? 0.3,
    m.thickTip ?? 0.7,
    m.sheen ?? 0.0,
    m.variation ?? 0.15,
    m.ao ?? 1.0,
    m.fluorExc ?? 0,
  ];
}

export class Kit {
  constructor(ctx) {
    this.ctx = ctx;
    this.skel = new Skeleton();
    this.materials = [];
    this.matIndex = new Map();
    this.strands = [];
    this.meshes = [];
    this.orgs = [];
    this.probes = [];
  }
  material(name, desc) {
    if (this.matIndex.has(name)) return this.matIndex.get(name);
    const i = this.materials.length;
    this.materials.push(packMaterial(desc));
    this.matIndex.set(name, i);
    return i;
  }
  probeAt(p) {
    const key = `${Math.round(p[0] / 6)},${Math.round(p[1] / 4)},${Math.round(p[2] / 6)}`;
    let i = this.probes.findIndex((q) => q.key === key);
    if (i < 0) {
      i = this.probes.length;
      this.probes.push({ key, p: [p[0], p[1] + 0.3, p[2]], bed: p[1] });
    }
    return i;
  }
  organism(o) {
    const org = {
      index: this.orgs.length,
      pos: o.pos.slice(),
      rot: o.rot || qIdent(),
      radius: o.radius || 0.5,
      center: o.center || [0, o.radius ? o.radius * 0.5 : 0.25, 0],
      shadow: o.shadow ?? true,
      lod: o.lod || [6, 16],
      kind: o.kind || 'soft',
      probe: this.probeAt(o.pos),
      strands: [],
      meshes: [],
      groupStart: this.skel.groups.length,
      nodeStart: this.skel.nodes.length,
      maxDist: o.maxDist || 60,
      scale: o.scale || 1,
      swayScale: o.swayScale ?? 1,
    };
    org.centerW = this.toWorld(org, org.center);
    this.orgs.push(org);
    this.cur = org;
    return org;
  }
  endOrganism() {
    const org = this.cur;
    org.groupCount = this.skel.groups.length - org.groupStart;
    org.nodeCount = this.skel.nodes.length - org.nodeStart;
    this.cur = null;
    return org;
  }
  toWorld(org, p) {
    const r = qRot(org.rot, [p[0] * org.scale, p[1] * org.scale, p[2] * org.scale]);
    return [r[0] + org.pos[0], r[1] + org.pos[1], r[2] + org.pos[2]];
  }
  dirToWorld(org, d) {
    return qRot(org.rot, d);
  }
  beginGroup() {
    this.skel.beginGroup();
  }
  endGroup() {
    this.skel.endGroup();
  }
  _xf(o) {
    const org = this.cur;
    const r = { ...o };
    if (r.autoAxis) r.autoAxis = this.dirToWorld(org, r.autoAxis);
    if (r.cls !== undefined && typeof r.cls === 'string') r.cls = CLASS_INDEX[r.cls];
    if (r.probe === undefined) r.probe = org.probe;
    if (r.radius !== undefined) r.radius *= org.scale;
    return r;
  }
  node(parent, p, rot, o = {}) {
    const org = this.cur;
    return this.skel.node(parent, this.toWorld(org, p), qMul(org.rot, rot), this._xf(o));
  }
  chain(parent, pts, o = {}) {
    const org = this.cur;
    const wp = pts.map((p) => this.toWorld(org, p));
    const oo = { ...o };
    if (o.side)
      oo.side =
        typeof o.side === 'function'
          ? (i, t) => this.dirToWorld(org, o.side(i, qRot([-org.rot[0], -org.rot[1], -org.rot[2], org.rot[3]], t)))
          : this.dirToWorld(org, o.side);
    else oo.side = this.dirToWorld(org, [1, 0, 0]);
    oo.params = this._xf(o.params || {});
    if (o.perPoint) {
      const f = o.perPoint;
      oo.perPoint = (i, v, s) => this._xf(f(i, v, s));
    }
    if (oo.params.probe === undefined) oo.params.probe = org.probe;
    return this.skel.chain(parent, wp, oo);
  }
  strand(ids, mat, o = {}) {
    const org = this.cur;
    for (let i = 2; i < ids.length; i++)
      if (ids[i] !== ids[i - 1] + 1) throw new Error('strand nodes must be contiguous');
    const s = {
      org: org.index,
      base: ids[0],
      first: ids[1],
      count: ids.length - 1,
      mat,
      seed: o.seed ?? 0,
      radScale: o.radScale ?? 1,
      cap: o.cap ?? 1,
      colorVar: o.colorVar ?? 0.5,
      aoScale: o.aoScale ?? 1,
      len: o.len ?? 0.1,
      kind: o.kind ?? 0,
      opacity: o.opacity ?? 1,
      noShadow: !!o.noShadow,
      lodBias: o.lodBias ?? 1,
      minPx: o.minPx ?? 0,
      shadowAlways: !!o.shadowAlways,
    };
    let L = 0;
    const N = this.skel.nodes;
    for (let i = 1; i < ids.length; i++)
      L += Math.hypot(
        N[ids[i]].p[0] - N[ids[i - 1]].p[0],
        N[ids[i]].p[1] - N[ids[i - 1]].p[1],
        N[ids[i]].p[2] - N[ids[i - 1]].p[2],
      );
    s.len = L;
    let rmax = 0;
    for (const id of ids) rmax = Math.max(rmax, N[id].radius);
    s.rmax = rmax * s.radScale;
    org.strands.push(this.strands.length);
    this.strands.push(s);
    return s;
  }
  mesh(verts, idx, mat, o = {}) {
    const org = this.cur;
    const m = {
      org: org.index,
      verts,
      idx,
      mat,
      lodMask: o.lodMask ?? 7,
      shadow: o.shadow ?? true,
      kind: o.kind ?? 0,
      sheetFade: !!o.sheetFade,
    };
    org.meshes.push(this.meshes.length);
    this.meshes.push(m);
    return m;
  }
  sheet(o, mat) {
    const sh = buildSheet(o);
    const m = this.mesh(sh.verts, sh.idx, mat, { lodMask: 7, shadow: false });
    m.sheet = { mips: sh.mips, spacing: sh.spacing, vein: sh.vein };
    return m;
  }
  cards(verts, idx, mat, o = {}) {
    const m = this.mesh(verts, idx, mat, { lodMask: o.lodMask ?? 7, shadow: false });
    m.sheet = {
      mips: o.mips || null,
      spacing: 1e-5,
      card: true,
      edge: o.edge || 0,
      flip: !!o.flip,
      dark: !!o.dark,
      order: o.order || 0,
      vein: o.vein || null,
    };
    return m;
  }
}

export { qMul, qRot, qIdent, frameFromTangent };
