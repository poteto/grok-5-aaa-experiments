import { mergeable, mergeMaterials } from '../../shader-merge.js';
import { COMMON_WGSL } from '../../shaders/common.js';
import { SURFACE_WGSL } from '../../shaders/surface.js';
import { joinFamily, wrapperOf } from './family.js';
import { spdGroups } from '../../spd/compile/index.js';

export const GROUP = { one: 32000, size: 110000, n: 24 };
const MAT = 'struct Mat { p: array<vec4f, 4>, q: array<vec4f, 4> };',
  MAT2 = 'struct Mat { p: array<vec4f, 4>, q: array<vec4f, 4>, mergedSel: vec4f };';
const opaque = (m, layer) => !(layer === 'glass' || layer === 'water' || layer === 'particle') && m.alphaTest == null;
const isHard = (m, src) => !m.shadeWgsl && !m.vertexWgsl && !m.noMerge && src.length < GROUP.one && mergeable(src);
const isLeafy = (m) => (m.wgsl || '').length > 4000;

function assemble(vfmt, src, shade) {
  let code =
    'diagnostic(off, derivative_uniformity);\n' +
    COMMON_WGSL +
    (vfmt ? vfmt.patch(SURFACE_WGSL) : SURFACE_WGSL).replace(MAT, MAT2).replace('//__MATERIAL__', () => src);
  if (shade)
    code = code
      .replace('struct FOut', () => shade + '\nstruct FOut')
      .replace('let c = shade(si, s);', 'let c = xShade(si, s);');
  return code;
}

export function installGroups(r, until) {
  if (spdGroups(r, until, GROUP)) return;
  if (!SURFACE_WGSL.includes(MAT) || !SURFACE_WGSL.includes('let c = shade(si, s);')) return;
  const { get, start, build } = (r._groupBase ||= {
    get: r._getPipeline,
    start: r.startPipelines,
    build: r._buildPipelines,
  });
  const held = [];
  let open = true;
  r._getPipeline = function (m, layer, vfmt) {
    if (!open || !this.pipeLoader.on || this.opts.mergeMaterials === false || !opaque(m, layer))
      return get.call(this, m, layer, vfmt);
    const key = this._pipelineKey(m, layer) + (vfmt ? '|' + vfmt.key : '') + '|' + (m.shadeWgsl || '');
    if (this.pipelines.has(key)) return this.pipelines.get(key);
    const src = this._srcOf(m),
      hard = isHard(m, src);
    if (!hard && !isLeafy(m)) return get.call(this, m, layer, vfmt);
    const was = this.opts;
    this._buildPipelines = (pl, mm, k) => {
      held.push({ pl, m: mm, key: k, src, vfmt, hard });
    };
    this.opts = { ...was, mergeMaterials: false };
    try {
      return get.call(this, m, layer, vfmt);
    } finally {
      this.opts = was;
      delete this._buildPipelines;
    }
  };
  const flush = (self) => {
    open = false;
    const list = held.splice(0);
    const select = (x, k) => {
      x.pl.sel[0] = k;
      for (const o of self.objects) if (o.pl === x.pl) self.device.queue.writeBuffer(o.mbuf, 128, x.pl.sel);
    };
    const alone = (x) => build.call(self, x.pl, x.m, x.key, null);
    const byFmt = new Map();
    for (const x of list)
      if (x.hard) {
        const k = x.vfmt ? x.vfmt.key : '';
        if (!byFmt.has(k)) byFmt.set(k, []);
        byFmt.get(k).push(x);
      }
    for (const L of byFmt.values()) {
      const srcs = [...new Set(L.map((x) => x.src))],
        size = srcs.reduce((a, s) => a + s.length, 0);
      const n = Math.max(Math.ceil(srcs.length / GROUP.n), Math.ceil(size / GROUP.size)),
        per = size / n;
      let cur = [],
        acc = 0,
        made = 0;
      const emit = () => {
        const g = L.filter((x) => cur.includes(x.src));
        const src = cur.length > 1 ? mergeMaterials(cur, 'M.mergedSel.x', ['materialVertex', 'materialSurface']) : null;
        const group = src && { id: self.mergeGroups++, src, mods: {} };
        for (const x of g) {
          if (group) select(x, cur.indexOf(x.src));
          build.call(self, x.pl, x.m, x.key, group);
        }
        cur = [];
        acc = 0;
        made++;
      };
      for (const s of srcs) {
        if (cur.length && made < n - 1 && acc + s.length / 2 > per) emit();
        cur.push(s);
        acc += s.length;
      }
      if (cur.length) emit();
    }
    const kinds = new Map();
    for (const x of list)
      if (!x.hard) {
        const k = x.m.wgsl + '\0' + (x.m.shadeWgsl || '');
        if (!kinds.has(k)) kinds.set(k, []);
        kinds.get(k).push(x);
      }
    const K = [...kinds.values()],
      used = new Set();
    for (const a of K) {
      if (used.has(a) || a[0].m.shadeWgsl) continue;
      const b = K.find((b) => b !== a && !used.has(b) && wrapperOf(a[0].m.wgsl, b[0].m.wgsl));
      if (!b) continue;
      let J = null;
      try {
        J = joinFamily([{ src: a[0].m.wgsl }, { src: b[0].m.wgsl, shade: b[0].m.shadeWgsl }]);
      } catch (e) {}
      if (!J) continue;
      used.add(a);
      used.add(b);
      const id = self.mergeGroups++,
        G = new Map();
      for (const [mem, k] of [
        [a, 0],
        [b, 1],
      ])
        for (const x of mem) {
          const vs = x.src.slice(0, x.src.length - x.m.wgsl.length),
            gk = vs + '\0' + (x.vfmt ? x.vfmt.key : '');
          if (!G.has(gk))
            G.set(gk, {
              id: `${id}.${G.size}`,
              src: vs + J.src,
              mods: {},
              code: assemble(x.vfmt, vs + J.src, J.shade),
            });
          select(x, k);
          build.call(self, x.pl, x.m, x.key, G.get(gk));
        }
    }
    for (const k of K) if (!used.has(k)) k.forEach(alone);
  };
  r.startPipelines = function (mod, all) {
    if (open && (all || mod === until)) flush(this);
    return start.call(this, mod, all);
  };
}
