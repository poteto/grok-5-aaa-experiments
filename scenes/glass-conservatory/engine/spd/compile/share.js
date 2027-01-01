import { mergeable, mergeMaterials } from '../../shader-merge.js';
import { COMMON_WGSL } from '../../shaders/common.js';
import { SURFACE_WGSL } from '../../shaders/surface.js';
import { DEFAULT_VERTEX } from '../../shaders/materials.js';
import { quietly } from '../../pipeline-loader.js';
import { FORMAT, ID_FORMAT } from '../../perf/compact.js';
import { joinFamily, wrapperOf } from '../../up/load/family.js';
import { fragmentOf, joinFragments, needed, openShade } from './join.js';
import { holdResolves } from './later.js';
import { joinLayered, LAYERED } from './layered.js';
import { fastShaders, shadowsAhead } from '../../../fast/shaders/index.js';
import { figFamilies, joinsFig } from '../../../fast/shaders/family.js';
import { GUESTS, JOINED, guestOf } from '../../../fast/shaders/guests.js';
import { joinPaving } from '../../../fast/shaders/paving.js';

export const SHARE = { tris: 400, size: 160000, n: 12 };
const MAT = 'struct Mat { p: array<vec4f, 4>, q: array<vec4f, 4> };',
  MAT2 = 'struct Mat { p: array<vec4f, 4>, q: array<vec4f, 4>, mergedSel: vec4f };';
const DIAG = 'diagnostic(off, derivative_uniformity);\n';
const opaque = (m, layer) =>
  !(layer === 'glass' || layer === 'water' || layer === 'particle') && m.alphaTest == null && !m.depthWrite;
const known = (vf) => !vf || vf === FORMAT || vf === ID_FORMAT;
export const nameOf = (m) => m.name || m.kind || '';

function assemble(src, shade, own, vs = DEFAULT_VERTEX + '\n', raw) {
  let code = DIAG + COMMON_WGSL + SURFACE_WGSL.replace(MAT, MAT2).replace('//__MATERIAL__', () => vs + src);
  if ((own || raw) && !(code = openShade(code, raw))) return null;
  if (shade)
    code = code
      .replace('struct FOut', () => shade + '\nstruct FOut')
      .replace('let c = shade(si, s);', 'let c = xShade(si, s);');
  return code;
}

function vertexCode(vf, m) {
  const vs = m.kind === 'custom' || m.wgsl ? m.vertexWgsl || DEFAULT_VERTEX : DEFAULT_VERTEX;
  let extra = '';
  if (vs !== DEFAULT_VERTEX) {
    const N = needed(m.wgsl, vs);
    extra = N
      ? N.filter((d) => d.name !== 'materialSurface')
          .map((d) => d.text)
          .join('\n')
      : m.wgsl;
  }
  const S = vf ? (vf === ID_FORMAT ? FORMAT : vf).patch(SURFACE_WGSL) : SURFACE_WGSL;
  return DIAG + COMMON_WGSL + S.replace('//__MATERIAL__', () => vs + '\n' + extra).replace(/struct FOut[\s\S]*$/, '');
}

const helpOf = (m) =>
  m.vertexWgsl
    ? (needed(m.vertexWgsl, m.wgsl + '\n' + (m.shadeWgsl || '')) || [{ text: null }]).map((d) => d.text).join('\n')
    : '';
const sameHelp = (xs, vx) => {
  const h = helpOf(vx.m);
  return xs.every((x) => x === vx || !x.m.vertexWgsl || helpOf(x.m) === h) && (!h || xs.every((x) => x.m.vertexWgsl));
};

function splitHard(srcs, G) {
  const size = srcs.reduce((a, s) => a + s.length, 0),
    n = Math.max(Math.ceil(srcs.length / G.n), Math.ceil(size / G.size)),
    per = size / n,
    out = [];
  let cur = [],
    acc = 0;
  for (const s of srcs) {
    if (cur.length && out.length < n - 1 && acc + s.length / 2 > per) {
      out.push(cur);
      cur = [];
      acc = 0;
    }
    cur.push(s);
    acc += s.length;
  }
  if (cur.length) out.push(cur);
  return out;
}

function families(K, raw, fig) {
  const out = [],
    used = new Set();
  if (fig)
    for (const J of figFamilies(K)) {
      const sub = (s) => s && s.replaceAll('M.mergedSel.x', 'M.mergedSel.y');
      const F = fragmentOf({ wgsl: sub(J.src), shadeWgsl: sub(J.shade) });
      if (!F) continue;
      for (const [k] of J.parts) used.add(k);
      out.push({ F, w: J.parts[0][0].w, parts: J.parts, fig: J });
    }
  if (fig && !raw) {
    const a = K.find((k) => nameOf(k.m) === 'pave'),
      b = K.find((k) => nameOf(k.m) === 'j8n_flags');
    let J = null;
    if (a && b)
      try {
        J = joinPaving(a.m, b.m);
      } catch (e) {
        J = null;
      }
    if (J) {
      used.add(a);
      used.add(b);
      out.push({
        F: { size: 0 },
        w: 0,
        parts: [
          [a, 0],
          [b, 1],
        ],
        fig: J,
      });
    }
  }
  for (const a of [...K].sort((x, y) => (x.m.wgsl || '').length - (y.m.wgsl || '').length)) {
    if (used.has(a)) continue;
    let b = null,
      J = null;
    if (!a.m.shadeWgsl && a.m.wgsl)
      for (const c of K) {
        if (c === a || used.has(c) || !wrapperOf(a.m.wgsl, c.m.wgsl)) continue;
        try {
          const P = [{ src: a.m.wgsl }, { src: c.m.wgsl, shade: c.m.shadeWgsl }];
          J = joinFamily(P) || (raw ? joinLayered(P) : null);
        } catch (e) {
          J = null;
        }
        if (J) {
          b = c;
          break;
        }
      }
    if (J) {
      const sub = (s) => s && s.replaceAll('M.mergedSel.x', 'M.mergedSel.y');
      const F = fragmentOf({ wgsl: sub(J.src), shadeWgsl: sub(J.shade) });
      if (F) {
        used.add(a);
        used.add(b);
        out.push({
          F,
          w: a.w + b.w,
          parts: [
            [a, 0],
            [b, 1],
          ],
        });
        continue;
      }
    }
    used.add(a);
    out.push({ F: a.F, w: a.w, parts: [[a, 0]] });
  }
  return out.sort((x, y) => K.indexOf(x.parts[0][0]) - K.indexOf(y.parts[0][0]));
}

export function installShare(r, until, plan, G) {
  if (
    !SURFACE_WGSL.includes(MAT) ||
    !SURFACE_WGSL.includes('let c = shade(si, s);') ||
    !SURFACE_WGSL.includes('struct FOut')
  )
    return false;
  const { get, start, build } = (r._groupBase ||= {
    get: r._getPipeline,
    start: r.startPipelines,
    build: r._buildPipelines,
  });
  const held = [],
    idle = new Set(plan.noDefer || []),
    lim = { ...SHARE, ...(plan.lim || {}) };
  if (r.opts.tune?.spd_tris != null) lim.tris = +r.opts.tune.spd_tris;
  const canOwn = !!openShade(SURFACE_WGSL);
  LAYERED.on = r.opts.tune?.hrfol_share !== 0;
  const canRaw = LAYERED.on && canOwn && !!openShade(SURFACE_WGSL, true);
  let open = true;
  const fig = fastShaders(r);
  const weight = (m) => plan.weight?.[nameOf(m)] ?? (fig && GUESTS.has(nameOf(m)) ? 10 : undefined);
  const isHard = (m, src) => !m.shadeWgsl && !m.vertexWgsl && !m.noMerge && src.length < G.one && mergeable(src);
  const light = (m, pl) => {
    const w = weight(m);
    return (
      w != null &&
      w <= lim.tris &&
      (pl.translucent || m.vertexWgsl || (m.wgsl || '').length < G.one || w <= lim.tris / 4)
    );
  };
  const H = holdResolves(r),
    guests = [];
  r.fastGroups = fig
    ? {
        open: () => open && r.pipeLoader.on && r.opts.mergeMaterials !== false,
        accepts: (m, layer) => opaque(m, layer) && held.some((x) => joinsFig(x.m, m)),
        guests,
      }
    : null;
  r._getPipeline = function (m, layer, vfmt) {
    if (vfmt && idle.has(nameOf(m)) && this.pipeLoader.on) return H.offer(this, () => take.call(this, m, layer, vfmt));
    return take.call(this, m, layer, vfmt);
  };
  function take(m, layer, vfmt) {
    if (!this.pipeLoader.on || this.opts.mergeMaterials === false || !opaque(m, layer) || !known(vfmt))
      return get.call(this, m, layer, vfmt);
    if (!open) return get.call(this, m, layer, vfmt);
    const key = this._pipelineKey(m, layer) + (vfmt ? '|' + vfmt.key : '') + '|' + (m.shadeWgsl || '');
    if (this.pipelines.has(key)) return this.pipelines.get(key);
    const src = this._srcOf(m),
      hard = isHard(m, src);
    if (!hard && (m.wgsl || '').length <= 4000 && !(weight(m) <= lim.tris) && !(fig && GUESTS.has(nameOf(m))))
      return get.call(this, m, layer, vfmt);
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
  }
  const flush = (self) => {
    open = false;
    const list = held.splice(0),
      d = self.device,
      L = self.pipeLoader,
      vmods = new Map();
    const select = (x, k, sub = 0) => {
      x.pl.sel[0] = k;
      x.pl.sel[1] = sub;
      for (const o of self.objects) if (o.pl === x.pl) self.device.queue.writeBuffer(o.mbuf, 128, x.pl.sel);
      for (const o of guests) if (o.pl === x.pl) self.device.queue.writeBuffer(o.mbuf, 128, x.pl.sel);
    };
    const alone = (x) => build.call(self, x.pl, x.m, x.key, null);
    const shared = (code) => ({
      id: 'spd' + self.mergeGroups++,
      code,
      mod: quietly(d, () => d.createShaderModule({ code, label: 'spd-share' })),
      v: new Map(),
    });
    const use = (S, x) => {
      const vc = vertexCode(x.vfmt, x.m);
      let g = S.v.get(vc);
      if (!g) {
        if (!vmods.has(vc))
          vmods.set(
            vc,
            quietly(d, () => d.createShaderModule({ code: vc, label: 'spd-vertex' })),
          );
        S.v.set(vc, (g = { id: `${S.id}.${S.v.size}`, src: '', mods: { main: vmods.get(vc) }, code: vc }));
      }
      const own = Object.prototype.hasOwnProperty.call(L, 'create'),
        create = L.create;
      L.create = (desc, key, fb, rs) =>
        create.call(
          L,
          desc.fragment?.module === g.mods.main ? { ...desc, fragment: { ...desc.fragment, module: S.mod } } : desc,
          key,
          fb,
          rs,
        );
      try {
        build.call(self, x.pl, x.m, x.key, g);
      } finally {
        if (own) L.create = create;
        else delete L.create;
      }
    };
    const byFmt = new Map();
    for (const x of list)
      if (x.hard) {
        const k = x.vfmt ? x.vfmt.key : '';
        if (!byFmt.has(k)) byFmt.set(k, []);
        byFmt.get(k).push(x);
      }
    const order = [...byFmt.values()].sort((a, b) => b.length - a.length).flat();
    const home = new Map();
    for (const srcs of splitHard([...new Set(order.map((x) => x.src))], G)) {
      const src = srcs.length > 1 ? mergeMaterials(srcs, 'M.mergedSel.x', ['materialVertex', 'materialSurface']) : null;
      const S = src && shared(assemble(src, null, false, ''));
      srcs.forEach((s, k) => home.set(s, S ? { S, k } : null));
    }
    const rest = [];
    for (const x of list) {
      const h = !x.m.shadeWgsl && x.m.wgsl ? home.get(DEFAULT_VERTEX + '\n' + x.m.wgsl) : null;
      if (h) {
        select(x, h.k);
        use(h.S, x);
      } else if (x.hard && home.has(x.src) && !light(x.m, x.pl)) alone(x);
      else rest.push(x);
    }
    const kinds = new Map();
    for (const x of rest) {
      const k = x.m.wgsl + '\0' + (x.m.shadeWgsl || '');
      if (!kinds.has(k)) kinds.set(k, { m: x.m, xs: [], w: weight(x.m) });
      kinds.get(k).xs.push(x);
    }
    const K = [...kinds.values()],
      pool = [],
      heavy = [],
      loose = [],
      per = {};
    for (const k of K) per[nameOf(k.m)] = (per[nameOf(k.m)] || 0) + 1;
    for (const k of K) if (k.w != null) k.w /= per[nameOf(k.m)];
    const follow = new Map();
    if (fig)
      for (const J of figFamilies(K)) {
        const a = J.parts[0][0];
        if (a.xs.every((x) => light(x.m, x.pl)))
          for (const [k] of J.parts.slice(1)) {
            follow.set(k, a);
            k.w ??= 0;
          }
      }
    for (const k of follow.size ? [...K.filter((k) => !follow.has(k)), ...follow.keys()] : K) {
      const vx = k.xs.find((x) => x.m.vertexWgsl) || k.xs[0];
      if (fig && GUESTS.has(nameOf(k.m))) {
        let F = null;
        try {
          F = fragmentOf(guestOf(vx.m));
          if (F && !sameHelp(k.xs, vx)) F = null;
        } catch (e) {
          F = null;
        }
        if (F) {
          k.F = F;
          k.w = 0;
          loose.push(k);
          continue;
        }
      }
      let F = null;
      if (k.xs.every((x) => light(x.m, x.pl)) || (follow.has(k) && pool.includes(follow.get(k))))
        try {
          F = fragmentOf(vx.m);
          if (F && !sameHelp(k.xs, vx)) F = null;
        } catch (e) {
          F = null;
        }
      if (F && (!F.own || canOwn) && (!F.raw || canRaw)) {
        k.F = F;
        pool.push(k);
      } else heavy.push(k);
    }
    const bins = [];
    const us = families(pool, canRaw, fig).sort((a, b) => a.w - b.w),
      size = fig ? Math.min(lim.size, JOINED) : lim.size;
    const fu = fig && us.find((u) => u.fig),
      lu = fig && us.find((u) => nameOf(u.parts[0][0].m) === 'leaf');
    if (fu && lu) bins.push({ w: fu.w + lu.w, size: fu.F.size + lu.F.size, u: [lu, fu] });
    for (const u of us) {
      if (fu && lu && (u === fu || u === lu)) continue;
      let B = bins.find((b) => b.w + u.w <= lim.tris && b.size + u.F.size <= size && b.u.length < lim.n);
      if (!B) bins.push((B = { w: 0, size: 0, u: [] }));
      B.w += u.w;
      B.size += u.F.size;
      B.u.push(u);
    }
    if (loose.length) bins.push({ w: 0, size: 0, u: loose.map((k) => ({ F: k.F, w: 0, parts: [[k, 0]] })) });
    for (const B of bins) {
      B.u.sort((a, b) => b.w - a.w);
      const J = joinFragments(B.u.map((u) => u.F)),
        code = J && assemble(J.src, J.shade, J.own, undefined, J.raw);
      if (!code) {
        for (const u of B.u) for (const [k] of u.parts) k.xs.forEach(alone);
        continue;
      }
      const S = shared(code);
      B.u.forEach((u, i) => {
        for (const [k, sub] of u.parts)
          for (const x of k.xs) {
            select(x, i, sub);
            use(S, x);
          }
      });
    }
    for (const u of families(
      heavy.map((k) => Object.assign(k, { F: { size: 0 }, w: 0 })),
      false,
      fig,
    )) {
      const xs = u.parts.flatMap(([k]) => k.xs);
      if (u.fig) {
        const S = shared(assemble(u.fig.src, u.fig.shade));
        for (const [k, sub] of u.parts)
          for (const x of k.xs) {
            select(x, sub);
            use(S, x);
          }
      } else if (u.parts.length === 2) {
        const [a, b] = u.parts.map((p) => p[0].m),
          J = joinFamily([{ src: a.wgsl }, { src: b.wgsl, shade: b.shadeWgsl }]),
          S = shared(assemble(J.src, J.shade));
        for (const [k, sub] of u.parts)
          for (const x of k.xs) {
            select(x, sub);
            use(S, x);
          }
      } else if (xs.length > 1 && xs[0].m.wgsl) {
        const vx = xs.find((x) => x.m.vertexWgsl) || xs[0],
          N = vx.m.vertexWgsl ? needed(vx.m.vertexWgsl, vx.m.wgsl + '\n' + (vx.m.shadeWgsl || '')) : [];
        if (!N || N.some((n) => n.name === 'materialVertex') || !sameHelp(xs, vx)) {
          xs.forEach(alone);
          continue;
        }
        const S = shared(assemble(N.map((n) => n.text).join('\n') + '\n' + vx.m.wgsl, vx.m.shadeWgsl));
        xs.forEach((x) => use(S, x));
      } else xs.forEach(alone);
    }
  };
  r.startPipelines = function (mod, all) {
    if (open && (all || mod === until)) flush(this);
    H.settle(!!all);
    const out = start.call(this, mod, all);
    if (fig && all) shadowsAhead(this);
    return out;
  };
  return true;
}
