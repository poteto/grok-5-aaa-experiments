import { fieldOn } from '../eng/open-spread-cull.js';
//
import { lod, BUDGET, filmPath } from './core.js';
import { edgeOf } from './mesh.js';
import { prepPool, cat } from './prep.js';
import { MAXL, NV, NS, VWORDS } from './gen.js';
import { kernels } from './pipes.js';
import { patch, patchKnobs, EXTRA, streamsOf, debugWGSL } from './patch.js';
import { filmViews } from './seen.js';
import { regions, jobOf, workers } from './coarse.js';
import { patchGorge, farView } from './gorge.js';
import { occluders, depthMap, anyVisible, groundNear, basisOf } from './occl.js';

const LEAFY = /plant|scrub|grass|shrub|turf|soil|moss|veg|bush|fern|tree|twig|branch|log|wood|snow|water|(^|[-_ ])ice/i;
const STONY = /stone|talus|rubble|block|boulder|scree|debris|gravel|grit|fall|fan|cobble|pebble/i;
export function defaultWeight(info) {
  if (LEAFY.test(info.name || '')) return 0;
  if (info.role === 'close' || info.role === 'wall') return STONY.test(info.name || '') ? 0 : 1;
  if (STONY.test((info.name || '') + ' ' + (info.owner || ''))) return 0;
  return info.tris > 15000 && info.cull !== 'none' ? 1 : 0;
}

const mk = (d, data, usage, label) => {
  const b = d.createBuffer({ label, size: Math.max(16, (data.byteLength + 3) & ~3), usage, mappedAtCreation: true });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
};
const buf = (d, size, usage, label) => d.createBuffer({ label, size: Math.max(16, Math.ceil(size / 16) * 16), usage });

//
function buddy(total, unit) {
  let top = 0;
  while (unit << top < total) top++;
  const free = Array.from({ length: top + 1 }, () => new Set());
  free[top].add(0);
  const cls = (n) => {
    let c = 0;
    while (unit << c < n) c++;
    return c;
  };
  return {
    size: unit << top,
    used: 0,
    reset() {
      for (const f of free) f.clear();
      free[top].add(0);
      this.used = 0;
    },
    cost(n) {
      return unit << cls(n);
    },
    alloc(n) {
      const c = cls(n);
      let k = c;
      while (k <= top && !free[k].size) k++;
      if (k > top) return null;
      const at = free[k].values().next().value;
      free[k].delete(at);
      while (k > c) {
        k--;
        free[k].add(at + (unit << k));
      }
      this.used += unit << c;
      return { at, c };
    },
    free(b) {
      let { at, c } = b;
      this.used -= unit << c;
      while (c < top) {
        const o = at ^ (unit << c);
        if (!free[c].delete(o)) break;
        at = Math.min(at, o);
        c++;
      }
      free[c].add(at);
    },
  };
}

const fromHalf = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023,
    s = h & 0x8000 ? -1 : 1;
  return s * (e ? (1 + m / 1024) * 2 ** (e - 15) : (m / 1024) * 2 ** -14);
};
function halves(cur) {
  const n = cur.length,
    out = new Uint16Array(n),
    U = new Uint32Array(cur.buffer, cur.byteOffset, n);
  for (let i = 0; i < n; i++) {
    const x = U[i];
    if (x === 0) continue;
    const s = (x >>> 16) & 0x8000,
      e = ((x >>> 23) & 0xff) - 112;
    out[i] = e <= 0 ? s : e >= 31 ? s | 0x7bff : s | (e << 10) | ((x >>> 13) & 0x3ff);
  }
  return out;
}
function shrinkF(cur, cw, chh, nw, nh, layers, ch) {
  const nx = new Float32Array(nw * nh * layers * ch);
  let o = 0;
  for (let z = 0; z < layers; z++)
    for (let y = 0; y < nh; y++) {
      const r0 = (z * chh + Math.min(chh - 1, y * 2)) * cw * ch,
        r1 = (z * chh + Math.min(chh - 1, y * 2 + 1)) * cw * ch;
      for (let x = 0; x < nw; x++) {
        const x0 = Math.min(cw - 1, x * 2) * ch,
          x1 = Math.min(cw - 1, x * 2 + 1) * ch,
          a = r0 + x0,
          b = r0 + x1,
          c = r1 + x0,
          e = r1 + x1;
        for (let k = 0; k < ch; k++) nx[o++] = 0.25 * (cur[a + k] + cur[b + k] + cur[c + k] + cur[e + k]) + 0;
      }
    }
  return nx;
}
function shrinkB(cur, cw, chh, nw, nh, layers) {
  const nx = new Uint8Array(nw * nh * layers * 4);
  let o = 0;
  for (let z = 0; z < layers; z++)
    for (let y = 0; y < nh; y++) {
      const r0 = (z * chh + Math.min(chh - 1, y * 2)) * cw * 4,
        r1 = (z * chh + Math.min(chh - 1, y * 2 + 1)) * cw * 4;
      for (let x = 0; x < nw; x++) {
        const x0 = Math.min(cw - 1, x * 2) * 4,
          x1 = Math.min(cw - 1, x * 2 + 1) * 4,
          a = r0 + x0,
          b = r0 + x1,
          c = r1 + x0,
          e = r1 + x1;
        nx[o] = (cur[a] + cur[b] + cur[c] + cur[e] + 2) >> 2;
        nx[o + 1] = (cur[a + 1] + cur[b + 1] + cur[c + 1] + cur[e + 1] + 2) >> 2;
        nx[o + 2] = (cur[a + 2] + cur[b + 2] + cur[c + 2] + cur[e + 2] + 2) >> 2;
        nx[o + 3] = (cur[a + 3] + cur[b + 3] + cur[c + 3] + cur[e + 3] + 2) >> 2;
        o += 4;
      }
    }
  return nx;
}
function reliefTexture(d, T, into) {
  if (T.view) return T;
  const w = T.w,
    h = T.h,
    layers = T.layers || 1,
    fmt = T.format || 'rgba8unorm',
    ch = fmt === 'r16float' ? 1 : 4,
    isF = fmt !== 'rgba8unorm';
  let src = T.data;
  if (!ArrayBuffer.isView(src)) src = new Uint8Array(src);
  const levels = T.mips === false ? 1 : Math.floor(Math.log2(Math.max(w, h))) + 1,
    n0 = w * h * layers * ch;
  const tex =
    into ||
    d.createTexture({ label: 'lod-relief', size: [w, h, layers], format: fmt, mipLevelCount: levels, usage: 4 | 2 });
  let cur = !isF
    ? new Uint8Array(src.buffer, src.byteOffset, n0)
    : src instanceof Float32Array
      ? src
      : Float32Array.from(new Uint16Array(src.buffer, src.byteOffset, n0), fromHalf);
  let cw = w,
    chh = h;
  for (let l = 0; l < levels; l++) {
    d.queue.writeTexture(
      { texture: tex, mipLevel: l },
      isF ? halves(cur) : cur,
      { bytesPerRow: cw * ch * (isF ? 2 : 1), rowsPerImage: chh },
      [cw, chh, layers],
    );
    if (l + 1 === levels) break;
    const nw = Math.max(1, cw >> 1),
      nh = Math.max(1, chh >> 1);
    cur = isF ? shrinkF(cur, cw, chh, nw, nh, layers, ch) : shrinkB(cur, cw, chh, nw, nh, layers);
    cw = nw;
    chh = nh;
  }
  return { tex, view: tex.createView({ dimension: '2d-array' }) };
}

export function infoOf(g, P) {
  return {
    gorge: !!P.gorge,
    owner: g.s.owner || '',
    role: g.s.role || 'free',
    name: P.name || '',
    edge: edgeOf(P.pos, P.idx),
    tris: P.idx.length / 3,
    box: P.box,
    atlas: !!(P.uv && P.atlas),
    shots: P.shots,
    cull: g.cull,
  };
}

//
export async function attach(ctx, H, sources) {
  const d = ctx.device,
    E = ctx.engine,
    host = H.host,
    st = lod(ctx),
    t0 = performance.now();
  const P = (k, v) => +ctx.param('lod.sys.' + k.replace(/^rock\./, ''), v);
  const sun = H.sun,
    trash = [];
  const knob = {
    err: 1.25,
    shadow: 0.85,
    occ: 0.6,
    tilt: 1,
    tone: 1,
    gain: 1.04,
    smooth: 0.5,
    band: 0.6,
    cap: 1,
    shade: 1,
    amb: 1,
    rest: 1,
    strength: 1,
    coarse: 0,
    form: 1,
    own: 1,
  };
  const look = { amb: knob.amb, calm: P('calm', 0.55), key: P('key', 1), cs: P('cs', 0.35), lift: P('lift', 0.5) };
  const GB = H.gorge || [],
    ALL = GB.length ? [...host.batches, ...GB] : host.batches;
  let dirty = true,
    rebuild = false;
  for (const k in knob)
    ctx.watch('lod.sys.' + k, knob[k], (v) => {
      if (knob[k] !== +v) {
        knob[k] = +v;
        dirty = true;
        if (!['err', 'cap', 'band', 'coarse'].includes(k)) rebuild = true;
      }
    });
  const K = kernels(ctx),
    { L1, LR, L2 } = K;
  const buildPipes = async (s, wgsl) => {
    [s.pipe, s.settle] = await K.of(s.name, wgsl);
  };
  const emitP = K.emit();
  emitP.catch((e) => console.error('lod:', e.message || e));
  const viewsP = P('rock.everywhere', 0) ? [] : filmViews(H.shotAt, 0.5);
  viewsP.catch?.(() => {});
  const pool = prepPool(P('workers', Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 2))));
  const clampS = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const repS = d.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const white = d.createTexture({ size: [1, 1, 1], format: 'rgba8unorm', usage: 6 });
  d.queue.writeTexture({ texture: white }, new Uint8Array([255, 255, 255, 255]), {}, [1, 1, 1]);
  const wv = white.createView(),
    wa = white.createView({ dimension: '2d-array' });
  const none = buf(d, 64, 128);
  for (const s of sources) {
    const R = s.R;
    s.edge = +ctx.param('lod.sys.' + s.name + 'Spacing', 0) || R.edge || 0.04;
    s.amp = R.amp || 0.3;
    s.err = R.err || 0.3;
    s.pipeP = buildPipes(s, R.wgsl).catch((e) => {
      s.error = String(e.message || e);
      console.error('lod: relief of ' + s.name + ' failed\n' + s.error);
    });
    const prm = new Float32Array(16);
    if (R.params) prm.set(Array.from(R.params).slice(0, 16));
    s.prm = prm;
    s.ub = mk(d, prm, 64 | 8);
    const tv = (R.textures || []).slice(0, 3).map((T) => {
      const t = reliefTexture(d, T);
      if (!T.view) trash.push(t.tex);
      (s.tx ||= []).push(t.tex);
      return t.view;
    });
    s.tv = tv;
    s.bg = d.createBindGroup({
      layout: LR,
      entries: [
        { binding: 0, resource: { buffer: s.ub } },
        { binding: 1, resource: repS },
        ...[0, 1, 2].map((i) => ({ binding: 2 + i, resource: tv[i] || wa })),
      ],
    });
  }
  const reach = P('rock.far', 0.7);
  const views = await viewsP;
  let OCC = null,
    OCC2 = null,
    occP = null;
  pool.set(views);
  if (P('rock.occl', 1) > 0)
    try {
      const lo = [1e9, 1e9],
        hi = [-1e9, -1e9],
        ms = [];
      for (const g of ALL) {
        if (!g.M || (LEAFY.test(g.P.name || '') && !/soil/.test(g.P.name)) || (g.mask !== 0xfe && g.mask !== 0xff))
          continue;
        ms.push({ F: new Float32Array(g.M.buf), st: 7, I: g.M.idx, cell: STONY.test(g.P.name || '') ? 8 : 4.5 });
        lo[0] = Math.min(lo[0], g.box.lo[0]);
        lo[1] = Math.min(lo[1], g.box.lo[2]);
        hi[0] = Math.max(hi[0], g.box.hi[0]);
        hi[1] = Math.max(hi[1], g.box.hi[2]);
      }
      for (const v of views) {
        lo[0] = Math.min(lo[0], v.p[0]);
        lo[1] = Math.min(lo[1], v.p[2]);
        hi[0] = Math.max(hi[0], v.p[0]);
        hi[1] = Math.max(hi[1], v.p[2]);
      }
      const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1]);
      //
      const LG = GB[0]?.gorge.G,
        c0 = H.world?.covered,
        world =
          LG && H.world
            ? {
                heightAt: H.world.heightAt,
                covered: (x, z) =>
                  LG.onRock(x, z) ||
                  LG.onRock(x + 4, z) ||
                  LG.onRock(x - 4, z) ||
                  LG.onRock(x, z + 4) ||
                  LG.onRock(x, z - 4)
                    ? 0
                    : c0
                      ? c0(x, z)
                      : null,
              }
            : H.world;
      const gnd = occluders(
        [],
        world?.heightAt && ext > 0
          ? { heightAt: world.heightAt, covered: world.covered, lo, hi, cell: Math.max(8, ext / 80) }
          : null,
      );
      const near = groundNear(
        ALL.filter((g) => g.M && !LEAFY.test(g.P.name || '')).map((g) => g.box),
        world,
      );
      //
      occP = pool.occlusion(ms, gnd, views).then(
        (r) => {
          OCC = r.OCC;
          OCC2 = cat(r.rock, near);
        },
        (e) => {
          console.warn('lod: occlusion skipped', e);
          OCC = null;
        },
      );
    } catch (e) {
      console.warn('lod: occlusion skipped', e);
      OCC = null;
    }
  const pipes = new Map(),
    EXTRA2 = { ...EXTRA, attributes: EXTRA.attributes.map((a, i) => ({ ...a, shaderLocation: 9 + i })) };
  const drawableOf = (g) => {
    if (g.gorge) return g.gorge.dr;
    const si = H.order.indexOf(g.s),
      gi = host.batches.filter((x) => x.s === g.s).indexOf(g);
    return H.sets[si]?.drawables[gi];
  };
  const compile = (desc) => {
    const o = E.owner;
    E.owner = 'terrain';
    let r;
    try {
      r = E.addDrawable({ ...desc, draw() {} });
    } finally {
      E.owner = o;
    }
    const i = E.drawables.indexOf(r);
    if (i >= 0) E.drawables.splice(i, 1);
    const j = E.pending.indexOf(r.job);
    if (j >= 0) E.pending[j] = r.job.catch(() => {});
    return r;
  };
  const E_ = (binding, buffer) => ({ binding, resource: { buffer } });
  const T2 = (binding) => ({ binding, visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } });
  const drawn = (label, code, dr, L3, extra) =>
    ctx
      .shader(ctx.commonWGSL + code, label)
      .then((mod) =>
        d.createRenderPipelineAsync({
          label,
          layout: d.createPipelineLayout({ bindGroupLayouts: [E.bgl, dr.bindGroupLayout, L3] }),
          vertex: { module: mod, entryPoint: 'vs', buffers: [...dr.vertexBuffers, extra] },
          fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }, { format: 'rg16float' }] },
          primitive: { topology: 'triangle-list', cullMode: dr.cullMode || 'none' },
          depthStencil: { format: 'depth32float', depthCompare: 'greater-equal', depthWriteEnabled: true },
        }),
      )
      .then((pp) => {
        E.warmPipe?.(pp);
        return pp;
      });
  //
  const L3 = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, buffer: {} },
      { binding: 1, visibility: 2, sampler: {} },
      T2(2),
      T2(3),
      T2(4),
      { binding: 5, visibility: 2, buffer: {} },
    ],
  });
  const pixelOf = (s, edge) => {
    const R = s.R;
    return {
      ...look,
      ...(R.look || {}),
      shared: true,
      pixel: {
        wgsl: R.wgsl,
        edge: s.edge * 0.75,
        base: edge,
        gain: R.gain ?? knob.gain,
        depth: R.formDepth || Math.max(0.05, Math.min(s.amp, 1.5) * 0.6),
        form: knob.form * (R.form ?? 1),
      },
    };
  };
  const pixelPipe = (dr, o) => {
    const code = patch(dr.code, o);
    if (!code) return null;
    const key = dr.cullMode + code;
    let pp = pipes.get(key);
    if (!pp) {
      pipes.set(key, (pp = drawn('lod-px-' + dr.label, code, dr, L3, EXTRA)));
      pp.catch(() => {});
    }
    return pp;
  };
  const gorgeOf = (s) => {
    if (s.gp) return s.gp;
    const dr = GB[0].gorge.dr,
      code = patchGorge(dr.code, { ...look, ...(s.R.look || {}), map: s.R.map, form: knob.form * (s.R.form ?? 1) });
    if (!code) throw new Error('gorge shader not recognised');
    const LG = d.createBindGroupLayout({
      entries: [{ binding: 0, visibility: 2, buffer: {} }, { binding: 1, visibility: 2, sampler: {} }, T2(2), T2(3)],
    });
    const bg = d.createBindGroup({
      layout: LG,
      entries: [
        E_(0, s.ub),
        { binding: 1, resource: clampS },
        { binding: 2, resource: s.tv[0] || wa },
        { binding: 3, resource: s.tv[1] || wa },
      ],
    });
    const pp = drawn('lod-gorge', code, dr, LG, EXTRA2);
    pp.catch(() => {});
    return (s.gp = { pp, bg });
  };
  const plainPipe = (g, s, dr) => {
    const sm = g.gorge ? [0] : streamsOf(dr.vertexBuffers),
      code =
        sm &&
        (g.gorge
          ? patchGorge(dr.code, { ...look, calm: P('gcalm', 0.85), ...(s.R.look || {}) })
          : patch(dr.code, { ...look, ...(s.R.look || {}) }));
    if (!code) return null;
    const key = dr.cullMode + code;
    let r = pipes.get(key);
    if (!r)
      pipes.set(
        key,
        (r = compile({
          label: 'lod-' + dr.label,
          code,
          bindGroupLayout: dr.bindGroupLayout,
          vertexBuffers: [...dr.vertexBuffers, g.gorge ? EXTRA2 : EXTRA],
          cullMode: dr.cullMode,
        })),
      );
    return { r, sm };
  };
  const canMap = !!(ctx.commonWGSL && ctx.shader);
  //
  const early = (g, s, edge) => {
    if (!canMap) return;
    try {
      if (g.gorge) {
        if (s.R.map) gorgeOf(s);
        return;
      }
      //
      const dr = drawableOf(g);
      if (dr && !Object.getOwnPropertyDescriptor(dr, 'job')?.get)
        Promise.resolve(dr.job)
          .then(() => {
            if (!streamsOf(dr.vertexBuffers)) return;
            if (!s.R.perPixel || !pixelPipe(dr, pixelOf(s, edge))) plainPipe(g, s, dr)?.r.job.catch(() => {});
          })
          .catch(() => {});
    } catch (e) {}
  };
  const only = st.only ?? ctx.query?.get?.('lod.only');
  const B = [];
  let bytes = 0;
  const coarseOn = P('rock.coarse', 0) > 0 && !st.ref,
    WP = coarseOn ? workers(Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 2))) : null;
  const pending = [];
  //
  const closeOn = P('rock.close', 0) > 0;
  const todo = [];
  for (const g of ALL) {
    if (!g.M) continue;
    const list = g.plist || g.list,
      W = new Float32Array(g.nv);
    let v0 = 0,
      src = null,
      any = false,
      FN = null;
    for (let i = 0; i < list.length; i++) {
      const pc = list[i],
        n = pc.pos.length / 3,
        info = infoOf(g, g.list[i] || pc);
      if (!g.list[i]?.lodGroup && (!only || new RegExp(only).test(info.owner + '/' + info.name)))
        for (const s of sources) {
          if (src && src !== s) continue;
          if (g.gorge ? !s.R.gorge : s.name === 'gorge') continue;
          if (!closeOn && s.name === 'rock' && info.role === 'close') continue;
          let w = 0;
          try {
            w = s.R.weight ? +s.R.weight(info) || 0 : s.name === 'rock' ? defaultWeight(info) : 0;
          } catch (e) {
            console.warn('lod: weight', e);
          }
          if (g.list[i]?.lodRelief !== undefined) {
            const q = g.list[i].lodRelief;
            w = s.name === (q.part || 'rock') ? (q.w ?? 1) : 0;
          }
          if (!(w > 0)) continue;
          src = s;
          any = true;
          let m = null;
          try {
            m = s.R.mask ? s.R.mask(pc, info) : null;
          } catch (e) {
            console.warn('lod: mask', e);
          }
          if (s.R.fine)
            try {
              const q = s.R.fine(pc, info);
              if (q) {
                FN ||= new Uint8Array(g.nv).fill(1);
                for (let k = 0; k < n; k++) FN[v0 + k] = q[k] > 0.5 ? 1 : 0;
              }
            } catch (e) {
              console.warn('lod: fine', e);
            }
          for (let k = 0; k < n; k++)
            W[v0 + k] = Math.min(1, w * (m ? m[k] : 1) * (pc.room && !s.R.ownRoom ? pc.room[k] : 1));
          break;
        }
      v0 += n;
    }
    if (!any && !coarseOn && !(g.gorge && sources.some((s) => s.R.gorge))) continue;
    const F = new Float32Array(g.M.buf),
      edge = edgeOf(F, g.M.idx, 7),
      nt0 = g.M.idx.length / 3;
    const wantC =
      coarseOn &&
      !g.gorge &&
      nt0 > 60000 &&
      edge < 0.3 &&
      !LEAFY.test(g.P.name || '') &&
      !g.list.some((q) => q.lodGroup) &&
      (!only || g.list.some((q) => new RegExp(only).test((g.s.owner || '') + '/' + q.name)));
    if (!any) {
      if (!wantC && !(g.gorge && sources.some((s) => s.R.gorge))) continue;
      src = sources[0];
    }
    const RG = wantC ? regions(F, 7, g.M.idx, g.nv, g.box, 20000) : null;
    const cjobs = RG
      ? RG.parts.map((_, r) =>
          WP.run(
            jobOf(F, 7, g.M.xb ? new Float32Array(g.M.xb) : null, RG, r, { uv: !!(g.P.uv && g.P.atlas && g.T.lit) }),
          ),
        )
      : null;
    let flip = false;
    {
      const pc = list[0];
      if (pc.nrm) {
        let f = 0,
          c = 0;
        const I = pc.idx,
          p = pc.pos,
          N = pc.nrm;
        for (let t = 0; t < I.length; t += 3 * Math.max(1, (I.length / 3000) | 0)) {
          const a = I[t] * 3,
            b = I[t + 1] * 3,
            q = I[t + 2] * 3;
          const ux = p[b] - p[a],
            uy = p[b + 1] - p[a + 1],
            uz = p[b + 2] - p[a + 2],
            vx = p[q] - p[a],
            vy = p[q + 1] - p[a + 1],
            vz = p[q + 2] - p[a + 2];
          if ((uy * vz - uz * vy) * N[a] + (uz * vx - ux * vz) * N[a + 1] + (ux * vy - uy * vx) * N[a + 2] < 0) f++;
          c++;
        }
        flip = f > c / 2;
      }
    }
    const drop = !RG && !g.gorge;
    //
    if (drop) {
      let some = false;
      for (let k = 0; k < W.length; k++)
        if (!(W[k] <= 0.01)) {
          some = true;
          break;
        }
      if (!some) continue;
    }
    const seen =
      views.length && any ? { mask: g.mask, twoSided: g.cull === 'none', cell: Math.max(1, edge * 2) } : null;
    const o = {
      e0: src.edge,
      jmax: MAXL,
      flip,
      ppe: P('rock.px', 0.4) / src.err,
      slack: 1,
      reach: Math.log2((src.R.reach || reach) / src.edge),
      fade: src.R.fade ?? P('rock.fade', 1),
      fadeW: src.R.fadeW ?? Math.min(3, Math.max(0.6, src.amp * 3)),
      rings: any ? 3 : 0,
      ties: !any ? 0 : edge < 0.15 ? P('rock.ties', 1) : P('rock.tiesFar', 0),
      reg: RG?.reg,
      chunks: g.chunks && Array.from(g.chunks, (c) => ({ first: c.first, count: c.count, mask: c.mask })),
      fine: FN,
    };
    if (any) early(g, src, edge);
    todo.push({
      g,
      list,
      src,
      any,
      edge,
      RG,
      cjobs,
      flip,
      job: {
        F,
        I: g.M.idx,
        nv: g.nv,
        W,
        box: { lo: Array.from(g.box.lo), hi: Array.from(g.box.hi) },
        o,
        seen,
        any,
        drop,
      },
    });
  }
  let done, up;
  const soon = {
    B,
    sources,
    ready: new Promise((r) => {
      up = r;
    }),
  };
  //
  st.rock = soon;
  try {
    done = new Array(todo.length);
    await Promise.all([
      occP,
      ...todo
        .map((t, i) => i)
        .sort((a, b) => todo[b].job.I.length - todo[a].job.I.length)
        .map((i) => {
          const j = todo[i].job;
          todo[i].job = null;
          return pool.run(j).then((r) => {
            done[i] = r;
          });
        }),
    ]);
  } catch (e) {
    st.rock = null;
    up();
    throw e;
  } finally {
    pool.end();
  }
  for (let ti = 0; ti < todo.length; ti++) {
    if (!done[ti]) continue;
    const { g, list, src, any, edge, RG, cjobs, flip } = todo[ti],
      { M, lmax, full, tl, dat, G, ng, gs, gj, gm, idxOff, triOff } = done[ti];
    done[ti] = null;
    const at = g.P.uv && g.P.atlas ? g.P.atlas : null;
    let texel = 1;
    if (at) {
      const pc = list[0];
      let a3 = 0,
        a2 = 0;
      const I = pc.idx,
        p = pc.pos,
        uv = pc.uv;
      for (let t = 0; t < I.length; t += 3 * Math.max(1, (I.length / 6000) | 0)) {
        const a = I[t],
          b = I[t + 1],
          c = I[t + 2];
        const ux = p[b * 3] - p[a * 3],
          uy = p[b * 3 + 1] - p[a * 3 + 1],
          uz = p[b * 3 + 2] - p[a * 3 + 2],
          vx = p[c * 3] - p[a * 3],
          vy = p[c * 3 + 1] - p[a * 3 + 1],
          vz = p[c * 3 + 2] - p[a * 3 + 2];
        a3 += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        a2 +=
          Math.abs(
            (uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) -
              (uv[c * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1]),
          ) *
          at.w *
          at.h;
      }
      if (a2 > 0) texel = Math.sqrt(a3 / a2);
    }
    const b = {
      g,
      src,
      M,
      edge,
      lmax,
      full,
      texel,
      gs,
      gj,
      gm,
      ng,
      G,
      id: B.length,
      flipd: flip,
      triOff,
      tieOff: dat.length - tl,
      ties: tl / 4,
      idxOff,
      dat: mk(d, dat, 128, 'lod-dat'),
      ib: mk(d, M.idx, 16, 'lod-ib'),
      bare: !any,
      u1: buf(d, 160, 64 | 8),
      u2: buf(d, 160, 64 | 8),
      rest: buf(d, any ? g.nv * 16 : 16, 128 | 4, 'lod-rest'),
      rext: any ? buf(d, g.nv * 16, 128 | 32, 'lod-rext') : null,
      lev: new Uint8Array(M.nc),
      blocks: new Map(),
      reach: Math.log2((src.R.reach || reach) / src.edge),
      runs: [],
      fine: [],
      i0: 0,
      iN: 0,
      settled: !any,
    };
    if (RG) {
      const R = Array.from({ length: RG.n }, () => ({
        c0: -1,
        c1: 0,
        lo: [1e9, 1e9, 1e9],
        hi: [-1e9, -1e9, -1e9],
        L: [],
        top: -1,
        off: false,
      }));
      for (let c = 0; c < M.nc; c++) {
        const q = R[M.creg[c]];
        if (q.c0 < 0) q.c0 = c;
        q.c1 = c + 1;
        q.n = (q.n || 0) + M.count[c];
        for (let k = 0; k < 3; k++) {
          q.lo[k] = Math.min(q.lo[k], M.sph[c * 4 + k] - M.sph[c * 4 + 3]);
          q.hi[k] = Math.max(q.hi[k], M.sph[c * 4 + k] + M.sph[c * 4 + 3]);
        }
        q.m = (q.m || 0) | M.cm[c];
        if (M.cls[c]) q.top = Math.max(q.top, Math.min(M.cls[c], b.reach));
      }
      //
      b.ck = g.T.lit ? 1 : 0.5;
      pending.push(
        Promise.all(cjobs).then((res) => {
          let n = 0;
          for (const L of res) for (const l of L || []) n += l.idx.length;
          const all = new Uint32Array(n);
          let at = 0;
          res.forEach((L, r) => {
            for (const l of L || []) {
              all.set(l.idx, at);
              R[r].L.push([at, l.idx.length, l.err, l.shade]);
              at += l.idx.length;
            }
          });
          b.cib = mk(d, all, 16, 'lod-cib');
          trash.push(b.cib);
          bytes += n * 4;
          b.R = R;
          dirty = true;
        }),
      );
    }
    bytes += dat.byteLength + M.idx.byteLength + (any ? g.nv * 32 : 0);
    trash.push(b.dat, b.ib, b.rest);
    if (any) trash.push(b.rext);
    B.push(b);
  }
  const msPrep = performance.now() - t0;
  (st.load ||= {}).prep = Math.round(msPrep);
  if (!B.length) {
    st.rock = null;
    up();
    return null;
  }
  let tieP = null;
  const tieK = B.some((b) => b.ties)
    ? K.tie().then(
        (p) => {
          tieP = p;
        },
        (e) => console.error('lod: ties', e.message || e),
      )
    : null;
  const ref = st.ref;
  const capT = Math.round((ref ? 4e6 : Math.max(0.7e6, ...sources.map((s) => s.R.pool || 0))) * P('rock.pool', 1)),
    cap0 = ref ? capT : capT * 0.7;
  const capV = Math.ceil((capT * 1.2) / 64) * 64;
  const A = buddy(ref ? 1 << 23 : 1 << Math.max(20, Math.min(23, Math.round(Math.log2(capT * 3)))), 256);
  const smpB = buf(d, A.size * 16, 128, 'lod-samples'),
    ovB = buf(d, capV * VWORDS * 4, 128 | 32, 'lod-verts'),
    oiB = buf(d, capT * 12, 128 | 16, 'lod-idx');
  const SO = [0, 7, 10, 14, 16].map((w) => w * capV * 4),
    SS = [7, 3, 4, 2, 4].map((w) => w * capV * 4);
  bytes += A.size * 16 + capV * VWORDS * 4 + capT * 12;
  trash.push(smpB, ovB, oiB);
  let j1 = null,
    j2 = null,
    j1n = 0,
    j2n = 0;
  const jobsFor = (which, n) => {
    if (which === 1 ? n <= j1n : n <= j2n) return;
    const m = Math.max(4096, 2 ** Math.ceil(Math.log2(n)));
    if (which === 1) {
      j1?.destroy();
      j1 = buf(d, m * 16, 128 | 8);
      j1n = m;
    } else {
      j2?.destroy();
      j2 = buf(d, m * 16, 128 | 8);
      j2n = m;
    }
    for (const b of B) b[which === 1 ? 'bg1' : 'bg2'] = null;
  };
  jobsFor(1, 4096);
  jobsFor(2, 8192);
  const bg1 = (b) =>
    (b.bg1 ||= d.createBindGroup({
      layout: L1,
      entries: [
        E_(0, b.u1),
        E_(1, b.g.vb),
        E_(2, b.g.xb || none),
        E_(3, b.dat),
        E_(4, j1),
        E_(5, smpB),
        ...['col', 'lit', 'nrm', 'aux'].map((k, i) => ({ binding: 6 + i, resource: b.g.T[k]?.view || wv })),
        { binding: 10, resource: clampS },
        E_(11, b.rest),
        E_(12, b.rext),
      ],
    }));
  const bg2 = (b) =>
    (b.bg2 ||= d.createBindGroup({
      layout: L2,
      entries: [
        E_(0, b.u2),
        E_(1, b.g.vb),
        E_(2, b.g.xb || none),
        E_(3, b.dat),
        E_(4, j2),
        E_(5, smpB),
        E_(6, b.g.lb || none),
        E_(7, b.g.nb || none),
        E_(8, ovB),
        E_(9, oiB),
        E_(10, b.rest),
      ],
    }));
  const U = new Float32Array(40),
    UU = new Uint32Array(U.buffer);
  function uniforms(b, ub, cam, D0, force, n, n0) {
    const g = b.g,
      s = b.src,
      R = s.R;
    const fl =
      (g.gorge ? 384 : 0) |
      (g.xb ? 1 : 0) |
      (g.T.col ? 2 : 0) |
      (g.T.lit ? 4 : 0) |
      (g.T.nrm ? 8 : 0) |
      (g.T.aux ? 16 : 0) |
      (g.lb ? 32 : 0) |
      (g.nb ? 64 : 0);
    U.set([
      sun[0],
      sun[1],
      sun[2],
      s.amp,
      s.edge,
      knob.rest * (R.rest ?? 1),
      (R.smooth ?? 1) * knob.smooth,
      b.texel,
      fl,
      b.idxOff,
      knob.shadow * (R.shadow ?? 1),
      knob.occ * (R.occ ?? 1),
      knob.tilt * (R.tilt ?? 1),
      knob.tone,
      R.gain ?? knob.gain,
      R.restAmp || s.amp,
      b.triOff,
      R.detail ?? 1,
      knob.shade * (R.shade ?? 1),
      s.edge * 0.75,
      cam[0],
      cam[1],
      cam[2],
      D0,
      knob.band,
      force,
      n0,
      n,
    ]);
    UU[28] = capV;
    UU[29] = g.nv;
    UU[30] = b.tieOff;
    UU[31] = b.ties;
    U.set(
      [
        R.occR || s.amp * 3,
        R.shadowReach || s.amp * 8,
        knob.strength,
        Math.log2((R.reach || reach) / s.edge),
        knob.form * (R.form ?? 1),
        R.formDepth || Math.max(0.05, Math.min(s.amp, 1.5) * 0.6),
        knob.own,
        b.map ? 1 : 0,
      ],
      32,
    );
    d.queue.writeBuffer(ub, 0, U);
  }
  const grid = (cp, n) => cp.dispatchWorkgroups(Math.min(n, 32768), Math.ceil(n / 32768));
  function settle() {
    const todo = B.filter((b) => !b.settled && b.src.settle);
    if (!todo.length) return;
    const enc = d.createCommandEncoder(),
      cp = enc.beginComputePass({ label: 'lod-settle' });
    for (const b of todo) {
      uniforms(b, b.u1, [0, 0, 0], 1, 0, 0, 0);
      cp.setPipeline(b.src.settle);
      cp.setBindGroup(1, b.src.bg);
      cp.setBindGroup(0, bg1(b));
      grid(cp, Math.ceil(b.g.nv / 64));
      if (b.ties && tieP) {
        cp.setPipeline(tieP);
        grid(cp, Math.ceil(b.ties / 64));
      }
      b.settled = true;
    }
    cp.end();
    d.queue.submit([enc.finish()]);
  }
  const ready = (async () => {
    await H.ready0;
    const tp = performance.now(),
      jobs = [];
    const plain = async (b, dr) => {
      const q = plainPipe(b.g, b.src, dr);
      if (!q) {
        console.warn('lod: host shader of ' + dr.label + ' not recognised');
        return;
      }
      await q.r.job;
      b.sm = q.sm;
      b.pipe = q.r.pipe;
      dirty = true;
    };
    //
    const lead = B.find((b) => b.g.gorge && !b.bare && b.src.R.map && canMap);
    const shares = (b) => lead && b.g.gorge && b.bare && (b.src.R.look?.post || 0) === (lead.src.R.look?.post || 0);
    for (const b of B) {
      const dr = drawableOf(b.g);
      if (!dr) continue;
      b.dr = dr;
      if (shares(b)) continue;
      jobs.push(
        Promise.resolve(b.g.gorge ? null : dr.job)
          .then(async () => {
            if (b.g.gorge && !b.bare && b.src.R.map && canMap)
              try {
                const G2 = gorgeOf(b.src);
                b.pipe = await G2.pp;
                b.map = G2.bg;
                b.sm = [0];
                dirty = true;
                return;
              } catch (e) {
                console.warn('lod: per-pixel relief shading off', e.message || e);
                b.pipe = null;
              }
            if (!b.g.gorge && !b.bare && b.src.R.perPixel && canMap)
              try {
                const s = b.src,
                  sm = streamsOf(dr.vertexBuffers),
                  o = pixelOf(s, b.edge),
                  pp = sm && pixelPipe(dr, o);
                if (pp) {
                  const kb = mk(d, patchKnobs(o), 64 | 8);
                  trash.push(kb);
                  const bg = d.createBindGroup({
                    layout: L3,
                    entries: [
                      E_(0, s.ub),
                      { binding: 1, resource: repS },
                      ...[0, 1, 2].map((i) => ({ binding: 2 + i, resource: s.tv[i] || wa })),
                      E_(5, kb),
                    ],
                  });
                  s.L3 = L3;
                  s.bg3 ||= bg;
                  b.pipe = await pp;
                  b.map = bg;
                  b.sm = sm;
                  dirty = true;
                  return;
                }
              } catch (e) {
                console.warn('lod: per-pixel relief shading off for ' + dr.label, e.message || e);
                b.pipe = null;
              }
            await plain(b, dr);
          })
          .catch((e) => console.error('lod: pipeline for ' + dr.label, e.message || e)),
      );
    }
    if (lead) {
      const first = Promise.all(jobs);
      for (const b of B)
        if (shares(b) && b.dr)
          jobs.push(
            first
              .then(async () => {
                if (lead.map) {
                  b.pipe = lead.pipe;
                  b.map = lead.map;
                  b.sm = [0];
                  dirty = true;
                } else await plain(b, b.dr);
              })
              .catch((e) => console.error('lod: pipeline for ' + b.dr.label, e.message || e)),
          );
    }
    await Promise.all([...jobs, emitP.then((p) => (api.emit = p)), ...sources.map((s) => s.pipeP), tieK, ...pending]);
    WP?.end();
    settle();
    dirty = true;
    st.load.pipes = Math.round(performance.now() - tp);
  })();
  ready.catch((e) => console.error('lod:', e));
  const dbgL = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: 3, buffer: {} }] }),
    dbgU = buf(d, 16, 64 | 8);
  const dbgG = d.createBindGroup({ layout: dbgL, entries: [E_(0, dbgU)] });
  const wantDbg = !!(ctx.dev && ctx.param('lod.sys.debug', 0));
  const dbgA = wantDbg
    ? compile({
        label: 'lod-debug',
        code: debugWGSL,
        bindGroupLayout: dbgL,
        vertexBuffers: [
          { arrayStride: 28, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] },
          { arrayStride: 16, attributes: [{ shaderLocation: 1, offset: 0, format: 'float16x4' }] },
        ],
      })
    : { pipe: null, job: Promise.resolve() };
  const dbgB =
    wantDbg && GB.length
      ? compile({
          label: 'lod-debug32',
          code: debugWGSL,
          bindGroupLayout: dbgL,
          vertexBuffers: [
            { arrayStride: 32, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] },
            { arrayStride: 16, attributes: [{ shaderLocation: 1, offset: 0, format: 'float16x4' }] },
          ],
        })
      : null;
  if (dbgB) dbgB.job.catch(() => {});
  let dbgMode = -1;
  const zero = buf(d, Math.max(...B.map((b) => b.g.nv)) * 16, 32);
  trash.push(zero);
  bytes += zero.size;
  //
  for (const b of B)
    if (!b.rext) {
      const X = new Uint32Array(b.g.nv * 4);
      for (let i = 0; i < b.g.nv; i++) {
        X[i * 4 + 1] = 0x3c00 << 16;
        X[i * 4 + 3] = 0x80ff;
      }
      b.rext = mk(d, X, 32, 'lod-rext');
      trash.push(b.rext);
      bytes += b.g.nv * 16;
    }
  const inPlace = P('inplace', 0) > 0;
  function drawOne(p, b, dbg) {
    const g = b.g,
      base = [g.gorge ? g.gorge.raw : g.vb, g.xb || zero, g.lb || zero, g.nb || zero, b.rext];
    if (dbg && dbgA.pipe) {
      p.setPipeline(dbgA.pipe);
      p.setBindGroup(1, dbgG);
      if (st.debug === 4) {
        p.setVertexBuffer(0, g.vb);
        p.setVertexBuffer(1, zero);
        p.setIndexBuffer(g.ib, 'uint32');
        p.drawIndexed(g.count, 1, 0, 0, 5);
        return;
      }
      if (b.runs.length) {
        p.setVertexBuffer(0, g.vb);
        p.setVertexBuffer(1, b.rext);
        p.setIndexBuffer(b.ib, 'uint32');
        for (let i = 0; i < b.runs.length; i += 2) p.drawIndexed(b.runs[i + 1], 1, b.runs[i], 0, 5);
      }
      if (b.cruns?.length) {
        p.setVertexBuffer(0, g.vb);
        p.setVertexBuffer(1, b.rext);
        p.setIndexBuffer(b.cib, 'uint32');
        for (let i = 0; i < b.cruns.length; i += 3)
          p.drawIndexed(b.cruns[i + 1], 1, b.cruns[i], 0, Math.min(7, 5 + b.cruns[i + 2]));
      }
      if (b.iN) {
        if (g.gorge) {
          if (!dbgB.pipe) return;
          p.setPipeline(dbgB.pipe);
          p.setVertexBuffer(0, ovB, 0, capV * 32);
        } else p.setVertexBuffer(0, ovB, SO[0], SS[0]);
        p.setVertexBuffer(1, ovB, SO[4], SS[4]);
        p.setIndexBuffer(oiB, 'uint32');
        for (const r of b.fine) p.drawIndexed(r[1], 1, r[0], 0, Math.min(7, r[2]));
      }
      return;
    }
    if (!b.runs.length && !b.iN && !b.cruns?.length) return;
    p.setPipeline(b.pipe);
    p.setBindGroup(1, b.dr.bindGroup);
    if (b.map) p.setBindGroup(2, b.map);
    if (b.iN) {
      if (g.gorge) p.setVertexBuffer(0, ovB, 0, capV * 32);
      else b.sm.forEach((s, i) => p.setVertexBuffer(i, ovB, SO[s], SS[s]));
      p.setVertexBuffer(b.sm.length, ovB, SO[4], SS[4]);
      p.setIndexBuffer(oiB, 'uint32');
      p.drawIndexed(b.iN, 1, b.i0);
    }
    if (b.runs.length) {
      b.sm.forEach((s, i) => p.setVertexBuffer(i, base[s]));
      p.setVertexBuffer(b.sm.length, b.rext);
      p.setIndexBuffer(b.ib, 'uint32');
      for (let i = 0; i < b.runs.length; i += 2) p.drawIndexed(b.runs[i + 1], 1, b.runs[i]);
    }
    if (b.cruns?.length) {
      if (!b.runs.length) {
        b.sm.forEach((s, i) => p.setVertexBuffer(i, base[s]));
        p.setVertexBuffer(b.sm.length, b.rext);
      }
      p.setIndexBuffer(b.cib, 'uint32');
      for (let i = 0; i < b.cruns.length; i += 3) p.drawIndexed(b.cruns[i + 1], 1, b.cruns[i]);
    }
  }
  const isDbg = () => st.debug === 1 || st.debug === 2 || st.debug === 4;
  const ownJob = Promise.all([dbgA.job, ready])
    .then(() => {
      own.pipe = dbgA.pipe || B.find((b) => b.pipe)?.pipe || B.find((b) => b.dr?.pipe)?.dr?.pipe;
    })
    .catch(() => {});
  E.pending.push(ownJob);
  const own = {
    label: 'lod-rock',
    layer: 'opaque',
    owner: 'terrain',
    readsScene: false,
    flint: true,
    bindGroup: dbgG,
    job: ownJob,
    topology: 'triangle-list',
    draw(p, v) {
      if (v.kind !== 'main' || host.hidden || !st.on) return;
      frame(v);
      if (inPlace) return;
      const dbg = isDbg();
      for (const b of B) if (b.shown && !b.g.gorge && !b.dr.hidden && !b.g.lodH?.hidden) drawOne(p, b, dbg);
    },
  };
  //
  const place = () => {
    const i0 = E.drawables.indexOf(own);
    if (i0 >= 0) E.drawables.splice(i0, 1);
    if (inPlace) return;
    const at = Math.max(-1, ...B.filter((b) => !b.g.gorge).map((b) => E.drawables.indexOf(drawableOf(b.g))));
    if (at >= 0) E.drawables.splice(at + 1, 0, own);
    else E.drawables.push(own);
  };
  place();
  ready.then(place, () => {});
  const undo = [];
  if (inPlace)
    ready
      .then(() => {
        if (api.dead) return;
        for (const b of B) {
          const dr = b.dr;
          if (!dr || b.g.gorge) continue;
          const d0 = dr.draw;
          undo.push(() => (dr.draw = d0));
          dr.draw = function (p, v) {
            if (v.kind === 'main' && st.on && own.pipe && !host.hidden && !b.g.lodH?.hidden) {
              frame(v);
              if (b.shown) {
                drawOne(p, b, isDbg());
                return;
              }
            }
            return d0.call(this, p, v);
          };
        }
      })
      .catch(() => {});
  //
  const GBs = B.filter((b) => b.g.gorge),
    gdr = GBs[0]?.g.gorge.dr;
  if (gdr) {
    //
    let d0 = gdr.lodDraw || gdr.draw;
    gdr.lodDraw = d0;
    //
    let outer = null,
      inside = false;
    const pass = function (p, v) {
      if (!outer) return d0.call(this, p, v);
      inside = true;
      try {
        return outer.call(this, p, v);
      } finally {
        inside = false;
      }
    };
    const wrap = function (p, v) {
      if (inside) return d0.call(this, p, v);
      if (v?.kind === 'main' && st.on && own.pipe && !api.dead) {
        frame(v);
        if (GBs.every((b) => b.shown)) {
          const dbg = isDbg();
          for (const b of GBs) drawOne(p, b, dbg);
          return;
        }
      }
      return pass.call(this, p, v);
    };
    wrap.toString = () => String(d0);
    Object.defineProperty(gdr, 'draw', {
      configurable: true,
      enumerable: true,
      get: () => wrap,
      set: (f) => {
        if (f !== wrap) outer = f;
      },
    });
    undo.push(() => {
      Object.defineProperty(gdr, 'draw', {
        configurable: true,
        enumerable: true,
        writable: true,
        value: outer ? pass : d0,
      });
      gdr.lodDraw = null;
    });
  }
  let tick = 0,
    lastKey = '';
  const stats = { built: 0 };
  const inF = (pl, x, y, z, r) => {
    for (let i = 0; i < pl.length; i++) {
      const q = pl[i];
      if (q[0] * x + q[1] * y + q[2] * z + q[3] < -r) return false;
    }
    return true;
  };
  const drop = (b, c) => {
    const k = b.blocks.get(c);
    if (k) {
      A.free(k.a);
      b.blocks.delete(c);
    }
  };
  const clear = () => {
    A.reset();
    for (const b of B) b.blocks.clear();
  };
  const count = (b, c) => b.M.count[c];
  const live = P('rock.occl', 1) > 0 && P('rock.cull', 1) > 0,
    cullK = P('rock.cullK', 0.8),
    cullMin = P('rock.cullMin', 1500);
  const keyed = views.filter((v) => v.depth?.V.p === v.p);
  //
  function nearMap(v, bs) {
    let best = null,
      bd = 1e9;
    const cam = v.camPos;
    for (const k of keyed) {
      if (Math.abs(k.t - v.t) > 1.5) continue;
      const d = Math.hypot(k.p[0] - cam[0], k.p[1] - cam[1], k.p[2] - cam[2]);
      if (d < bd && d < 8 && k.f[0] * bs.f[0] + k.f[1] * bs.f[1] + k.f[2] * bs.f[2] > 0.97) {
        bd = d;
        best = k;
      }
    }
    return best && { D: best.depth, sl: cullK + 1.5 + bd };
  }
  function hidden(DM, b, c, sl) {
    const V = DM.V,
      f = V.f,
      S4 = b.M.sph,
      N = b.M.NSMP,
      cr = S4[c * 4 + 3],
      zf = (S4[c * 4] - V.p[0]) * f[0] + (S4[c * 4 + 1] - V.p[1]) * f[1] + (S4[c * 4 + 2] - V.p[2]) * f[2];
    return zf > 1 && !anyVisible(DM, b.M.smp, c * N * 3, N, Math.min(cr, Math.max(0.3, cr * 0.15)), sl);
  }
  //
  function gather(v, list) {
    const cam = v.camPos,
      pl = v.planes,
      bit = 1 << H.shotAt(v.t),
      tau = st.limit('rock'),
      cb = v.basis ? bit : host.free ? 0xff : bit;
    const dmOn = live && OCC && !fieldOn() && (v.viewProj || v.basis);
    let nc = 0;
    const gfar = gdr ? farView(GBs[0].g.gorge.G, gdr, { ...v, kind: 'main' }) || !GBs.some((b) => !b.bare) : false;
    for (const b of B) {
      b.cand = [];
      b.shown = !!(b.g.mask & bit) && !!b.pipe && !!b.src.pipe && !!api.emit && b.settled && !(b.g.gorge && gfar);
      if (!b.shown) continue;
      b.D0 = (b.src.edge * (v.pxScale || 1400) * b.src.err) / (Math.max(st.ref ? 1 : tau, 0.02) * knob.err);
      const pad = b.src.amp,
        S4 = b.M.sph,
        C4 = b.M.cone,
        back = b.g.cull === 'back' && !b.flipd;
      for (let i = 0; i < b.ng; i++) {
        if (!b.gj[i] || !(b.gm[i] & cb)) continue;
        const x = b.gs[i * 4],
          y = b.gs[i * 4 + 1],
          z = b.gs[i * 4 + 2],
          r = b.gs[i * 4 + 3],
          R = st.ref ? 1e9 : b.D0 * 2 ** Math.min(b.gj[i], b.reach);
        if (Math.hypot(x - cam[0], y - cam[1], z - cam[2]) - r > R || !inF(pl, x, y, z, r + pad)) continue;
        for (let c = i * b.G, e = Math.min(b.M.nc, c + b.G); c < e; c++) {
          const J = b.M.cls[c];
          if (!J || !(b.M.cm[c] & cb)) continue;
          const cx = S4[c * 4],
            cy = S4[c * 4 + 1],
            cz = S4[c * 4 + 2],
            cr = S4[c * 4 + 3];
          const dx = cx - cam[0],
            dy = cy - cam[1],
            dz = cz - cam[2],
            dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3,
            dist = Math.max(dl - cr, 0.05);
          const lam = Math.log2(dist / b.D0),
            top = Math.min(J, b.reach);
          if ((!st.ref && lam >= top) || !inF(pl, cx, cy, cz, cr + Math.min(pad, 1.5))) continue;
          if (back) {
            const md = C4[c * 4 + 3];
            if (
              md > 0.2 &&
              (dx * C4[c * 4] + dy * C4[c * 4 + 1] + dz * C4[c * 4 + 2]) / dl > Math.sqrt(1 - md * md) + 0.25 + cr / dl
            ) {
              b.cand.push(c, NaN);
              continue;
            }
          }
          b.cand.push(c, lam);
          nc++;
        }
      }
      list.push(b);
    }
    //
    if (dmOn && nc > cullMin) {
      const bs = v.basis || basisOf(v.viewProj, cam),
        q = nearMap(v, bs) || { D: depthMap(OCC2 || OCC, bs, 192, 108), sl: cullK };
      for (const b of list) {
        const C = [];
        for (let i = 0; i < b.cand.length; i += 2) {
          const c = b.cand[i],
            l = b.cand[i + 1];
          if (l === l && hidden(q.D, b, c, q.sl)) continue;
          C.push(c, l);
        }
        b.cand = C;
      }
    }
    return list;
  }
  const levelAt = (b, c, lam, s) => {
    const J = b.M.cls[c];
    let q = Math.max(s === -Infinity ? 0 : Math.max(0, lam + s), b.M.lmin[c]);
    if (q >= b.reach) return 0;
    return q >= J ? 0 : Math.min(J, Math.ceil(J - q));
  };
  function over(list, s, cap) {
    let t = 0,
      vv = 0,
      ss = 0;
    for (const b of list)
      for (let i = 0; i < b.cand.length; i += 2) {
        const q = b.cand[i + 1];
        if (q !== q) continue;
        const c = b.cand[i],
          l = levelAt(b, c, q, s);
        if (l) {
          const n = b.M.count[c];
          t += n << (2 * l);
          vv += n * NV[l];
          ss += A.cost(n * NS[l]);
          if (t > cap || vv > capV || ss > A.size * 0.8) return true;
        }
      }
    return false;
  }
  function fitShift(list, extra = 0) {
    const cap = Math.min(capT, (cap0 + extra) * knob.cap),
      s0 = st.ref ? -Infinity : 0;
    if (!over(list, s0, cap)) return s0;
    let lo = st.ref ? -4 : 0,
      hi = lo + 1;
    for (let i = 0; i < 16 && over(list, hi, cap); i++) {
      lo = hi;
      hi += 1;
    }
    for (let i = 0; i < 6; i++) {
      const q = (lo + hi) / 2;
      if (over(list, q, cap)) lo = q;
      else hi = q;
    }
    return hi;
  }
  function choose(list, s) {
    const want = [];
    let need = 0;
    for (const b of list) {
      b.lev.fill(0);
      b.sel = [];
      for (let i = 0; i < b.cand.length; i += 2) {
        const c = b.cand[i],
          q = b.cand[i + 1];
        if (q !== q) {
          b.lev[c] = 255;
          continue;
        }
        const l = levelAt(b, c, q, s);
        if (!l) continue;
        let o = b.blocks.get(c);
        if (o && (o.l < l || o.l > l + 1)) {
          drop(b, c);
          o = null;
        }
        if (o) o.t = tick;
        else need += A.cost(count(b, c) * NS[l]);
        want.push({ b, c, l, o, k: b.M.cls[c] - l });
      }
    }
    if (A.used + need > A.size * 0.9) for (const b of B) for (const [c, k] of b.blocks) if (k.t < tick) drop(b, c);
    let build = new Map();
    for (let pass = 0; pass < 2; pass++) {
      let fail = false;
      for (const w of want)
        if (!w.o) {
          const a = A.alloc(count(w.b, w.c) * NS[w.l]);
          if (!a) {
            fail = true;
            break;
          }
          w.o = { a, l: w.l, t: tick };
          w.b.blocks.set(w.c, w.o);
          let L = build.get(w.b);
          if (!L) build.set(w.b, (L = []));
          L.push(w);
        }
      if (!fail || pass) break;
      clear();
      build = new Map();
      for (const w of want) w.o = null;
    }
    for (const w of want)
      if (w.o) {
        w.b.lev[w.c] = w.l;
        w.b.sel.push(w);
      }
    return build;
  }
  function buildJobs(build, v, s, force) {
    let nb = 0;
    for (const L of build.values()) for (const w of L) nb += Math.ceil((count(w.b, w.c) * NS[w.l]) / 64);
    if (!nb) return null;
    jobsFor(1, nb);
    const J1 = new Uint32Array(nb * 4);
    let i1 = 0;
    const disp = [];
    for (const [b, bl] of build) {
      const s1 = i1 / 4;
      for (const w of bl) {
        const n = count(b, w.c),
          N = n * NS[w.l];
        for (let q = 0; q < N; q += 64) {
          J1[i1++] = b.M.first[w.c];
          J1[i1++] = w.o.a.at;
          J1[i1++] = w.l | (n << 8);
          J1[i1++] = q;
        }
      }
      uniforms(b, b.u1, v.camPos, 1, force, i1 / 4, s1);
      stats.built += bl.length;
      disp.push([b, i1 / 4 - s1]);
    }
    d.queue.writeBuffer(j1, 0, J1);
    return {
      nb,
      run(cp) {
        for (const [b, n] of disp) {
          cp.setPipeline(b.src.pipe);
          cp.setBindGroup(1, b.src.bg);
          cp.setBindGroup(0, bg1(b));
          grid(cp, n);
        }
      },
    };
  }
  //
  const starts = views.filter((v, i) => !i || views[i - 1].shot !== v.shot);
  let ahead = -1;
  function prepareNext(t) {
    const i = starts.findIndex((v) => v.t > t);
    if (i < 0 || i === ahead || starts[i].t - t > 1.2) return;
    ahead = i;
    const V = starts[i],
      pl = [];
    const side = (a, k, sg) => {
      const n = [0, 1, 2].map((j) => V.f[j] * k + sg * a[j]),
        l = Math.hypot(...n);
      const m = n.map((x) => x / l);
      pl.push([...m, -(m[0] * V.p[0] + m[1] * V.p[1] + m[2] * V.p[2])]);
    };
    side(V.r, V.tx, 1);
    side(V.r, V.tx, -1);
    side(V.u, V.ty, 1);
    side(V.u, V.ty, -1);
    const keep = B.map((b) => [b.shown, b.D0, b.cand, b.sel, b.lev.slice()]);
    const v = { camPos: V.p, planes: pl, pxScale: V.ps, t: V.t, basis: V };
    const list = gather(v, []),
      s = fitShift(list);
    let need = 0;
    for (const b of list)
      for (let j = 0; j < b.cand.length; j += 2) {
        const q = b.cand[j + 1];
        if (q === q) {
          const l = levelAt(b, b.cand[j], q, s);
          if (l && !b.blocks.has(b.cand[j])) need += A.cost(count(b, b.cand[j]) * NS[l]);
        }
      }
    let cur = 0;
    for (const b of B) for (const k of b.blocks.values()) if (k.t === tick) cur += 256 << k.a.c;
    if (cur + need < A.size * 0.8) {
      const J = buildJobs(choose(list, s), v, s, 0);
      if (J) {
        const enc = d.createCommandEncoder(),
          cp = enc.beginComputePass({ label: 'lod-ahead' });
        J.run(cp);
        cp.end();
        d.queue.submit([enc.finish()]);
      }
    }
    B.forEach((b, j) => {
      [b.shown, b.D0, b.cand, b.sel] = keep[j];
      b.lev.set(keep[j][4]);
    });
  }
  function frame(v) {
    if (!v.planes || !v.camPos) return;
    const m = v.viewProj,
      key = `${v.camPos[0]},${v.camPos[1]},${v.camPos[2]},${m ? m[0] + ',' + m[5] + ',' + m[10] + ',' + m[12] : ''},${v.pxScale},${H.shotAt(v.t)},${host.free},${st.tau},${st.ref},${st.debug}`;
    if (key === lastKey && !dirty) return;
    lastKey = key;
    dirty = false;
    tick++;
    //
    for (const b of B)
      if (b.g.lodBake) {
        b.g.lodBake();
        break;
      }
    const ts = performance.now();
    if (rebuild) {
      rebuild = false;
      clear();
      ahead = -1;
      for (const b of B) b.settled = b.bare;
    }
    settle();
    if (st.debug !== dbgMode) {
      dbgMode = st.debug;
      d.queue.writeBuffer(dbgU, 0, new Float32Array([st.debug, 1, 0, 0]));
    }
    const list = gather(v, []);
    //
    const cb = host.free ? 0xff : 1 << H.shotAt(v.t);
    let gain = 0;
    if (knob.coarse > 0)
      for (const b of list)
        if (b.R) {
          const k = (st.limit('rock') * knob.coarse * b.ck) / (v.pxScale || 1400),
            cam = v.camPos;
          for (const q of b.R) q.busy = false;
          for (let i = 0; i < b.cand.length; i += 2)
            if (b.cand[i + 1] === b.cand[i + 1]) b.R[b.M.creg[b.cand[i]]].busy = true;
          for (const q of b.R) {
            if (!q.L.length || q.busy || !(q.m & cb)) continue;
            const dx = Math.max(q.lo[0] - cam[0], 0, cam[0] - q.hi[0]),
              dy = Math.max(q.lo[1] - cam[1], 0, cam[1] - q.hi[1]),
              dz = Math.max(q.lo[2] - cam[2], 0, cam[2] - q.hi[2]),
              a = k * Math.sqrt(dx * dx + dy * dy + dz * dz);
            let l = -1;
            while (l + 1 < q.L.length && q.L[l + 1][2] <= a) l++;
            if (l >= 0 && inF(v.planes, (q.lo[0] + q.hi[0]) / 2, (q.lo[1] + q.hi[1]) / 2, (q.lo[2] + q.hi[2]) / 2, 10))
              gain += q.n - q.L[l][1] / 3;
          }
        }
    const s = fitShift(list, gain * 0.5),
      force = s === -Infinity ? 1 : 0;
    let saved = 0;
    for (const b of list) {
      b.cruns = [];
      if (!b.R) continue;
      const k = (st.limit('rock') * knob.coarse * b.ck) / (v.pxScale || 1400),
        cam = v.camPos;
      for (const q of b.R) q.busy = false;
      for (let i = 0; i < b.cand.length; i += 2) {
        const q = b.cand[i + 1];
        if (q === q && levelAt(b, b.cand[i], q, s)) b.R[b.M.creg[b.cand[i]]].busy = true;
      }
      for (const q of b.R) {
        q.off = false;
        if (!(q.m & cb)) {
          q.off = true;
          continue;
        }
        if (q.busy || !q.L.length || !(k > 0)) continue;
        const dx = Math.max(q.lo[0] - cam[0], 0, cam[0] - q.hi[0]),
          dy = Math.max(q.lo[1] - cam[1], 0, cam[1] - q.hi[1]),
          dz = Math.max(q.lo[2] - cam[2], 0, cam[2] - q.hi[2]),
          dist = Math.max(0.05, Math.sqrt(dx * dx + dy * dy + dz * dz));
        let l = -1;
        while (l + 1 < q.L.length && q.L[l + 1][2] <= k * dist) l++;
        if (l < 0) continue;
        q.off = true;
        let ins = true;
        for (const pl of v.planes)
          if (
            pl[0] * (pl[0] > 0 ? q.hi[0] : q.lo[0]) +
              pl[1] * (pl[1] > 0 ? q.hi[1] : q.lo[1]) +
              pl[2] * (pl[2] > 0 ? q.hi[2] : q.lo[2]) +
              pl[3] <
            -b.src.amp
          ) {
            ins = false;
            break;
          }
        if (ins) {
          b.cruns.push(q.L[l][0], q.L[l][1], l + 1);
          saved += b.M.first[q.c1 - 1] + b.M.count[q.c1 - 1] - b.M.first[q.c0] - q.L[l][1] / 3;
        }
      }
      const C = [];
      for (let i = 0; i < b.cand.length; i += 2) if (!b.R[b.M.creg[b.cand[i]]].off) C.push(b.cand[i], b.cand[i + 1]);
      b.cand = C;
    }
    const BJ = buildJobs(choose(list, s), v, s, force);
    let ne = 0;
    for (const b of list)
      for (const w of b.sel) ne += Math.ceil((count(b, w.c) * Math.max(NV[w.l], 1 << (2 * w.l))) / 64);
    jobsFor(2, ne * 2);
    const J2 = new Uint32Array(ne * 8);
    let i2 = 0,
      vo = 0,
      io = 0;
    const disp = [];
    const levels = new Array(8).fill(0);
    let drawn = 0,
      edgeSum = 0,
      ncl = 0,
      before = 0,
      replaced = 0;
    for (const b of list) {
      const D0 = force ? b.D0 : b.D0 / 2 ** s,
        s2 = i2 / 8,
        S4 = b.M.sph;
      b.sel.sort((x, y) => x.k - y.k || x.c - y.c);
      b.fine = [];
      b.i0 = io;
      for (const w of b.sel) {
        const n = count(b, w.c),
          V = n * NV[w.l],
          Q = n << (2 * w.l),
          N = Math.max(V, Q),
          z = w.l | (n << 8) | (w.o.l << 4),
          f0 = b.M.first[w.c];
        for (let q = 0; q < N; q += 64) {
          J2[i2] = f0;
          J2[i2 + 1] = w.o.a.at;
          J2[i2 + 2] = z;
          J2[i2 + 3] = q;
          J2[i2 + 4] = vo;
          J2[i2 + 5] = io;
          i2 += 8;
        }
        const r = b.fine[b.fine.length - 1];
        if (r && r[2] === w.k) r[1] += Q * 3;
        else b.fine.push([io, Q * 3, w.k]);
        vo += V;
        io += Q * 3;
        levels[Math.min(6, w.k)] += Q;
        drawn += Q;
        ncl++;
        replaced += n;
        const c4 = w.c * 4,
          dist = Math.max(0.3, Math.hypot(S4[c4] - v.camPos[0], S4[c4 + 1] - v.camPos[1], S4[c4 + 2] - v.camPos[2]));
        edgeSum += (Q * b.src.edge * (1 << w.k) * v.pxScale) / dist;
      }
      b.iN = io - b.i0;
      if (b.iN) {
        uniforms(b, b.u2, v.camPos, D0, force, i2 / 8, s2);
        disp.push([b, i2 / 8 - s2]);
      }
      b.runs = [];
      let a = -1,
        e = 0;
      const pl = v.planes;
      const flush = () => {
        if (a >= 0) {
          b.runs.push(a * 3, (e - a) * 3);
          drawn += e - a;
          levels[7] += e - a;
          a = -1;
        }
      };
      for (let i = 0; i < b.ng; i++) {
        if (!(b.gm[i] & cb) || !inF(pl, b.gs[i * 4], b.gs[i * 4 + 1], b.gs[i * 4 + 2], b.gs[i * 4 + 3] + b.src.amp)) {
          flush();
          continue;
        }
        for (let c = i * b.G, z = Math.min(b.M.nc, c + b.G); c < z; c++) {
          const t = b.M.first[c];
          if (b.lev[c] || !(b.M.cm[c] & cb) || (b.R && b.R[b.M.creg[c]].off)) {
            flush();
            continue;
          }
          if (!inF(pl, S4[c * 4], S4[c * 4 + 1], S4[c * 4 + 2], S4[c * 4 + 3] + b.src.amp)) {
            if (a >= 0 && e === t && count(b, c) < 64 && e - a < 2000) e = t + count(b, c);
            else flush();
            continue;
          }
          if (a >= 0 && e === t && e - a < 24000) e = t + count(b, c);
          else {
            flush();
            a = t;
            e = t + count(b, c);
          }
        }
      }
      flush();
      for (let i = 0; i < b.cruns.length; i += 3) {
        drawn += b.cruns[i + 1] / 3;
        levels[7] += b.cruns[i + 1] / 3;
      }
      for (const c of b.g.chunks) {
        if (!((c.mask ?? 0xff) & cb)) continue;
        let ins = true;
        for (const q of pl)
          if (
            q[0] * (q[0] > 0 ? c.hi[0] : c.lo[0]) +
              q[1] * (q[1] > 0 ? c.hi[1] : c.lo[1]) +
              q[2] * (q[2] > 0 ? c.hi[2] : c.lo[2]) +
              q[3] <
            0
          ) {
            ins = false;
            break;
          }
        if (ins) before += c.count / 3;
      }
    }
    const tsel = performance.now() - ts;
    if (BJ || ne) {
      if (ne) d.queue.writeBuffer(j2, 0, J2);
      const enc = d.createCommandEncoder(),
        cp = enc.beginComputePass({ label: 'lod' });
      if (BJ) BJ.run(cp);
      cp.setPipeline(api.emit);
      for (const [b, n2] of disp) {
        cp.setBindGroup(0, bg2(b));
        grid(cp, n2);
      }
      cp.end();
      d.queue.submit([enc.finish()]);
    }
    let held = 0,
      src = 0;
    for (const b of B) {
      held += b.M.nt;
      src += b.full;
      for (const [c, o] of b.blocks) held += count(b, c) << (2 * o.l);
    }
    const fine = io / 3;
    st.report('rock', {
      drawn,
      fine,
      replaced,
      saved,
      held,
      source: src,
      before,
      clusters: ncl,
      levels,
      edgePx: fine ? +(edgeSum / fine).toFixed(2) : 0,
      MB: +(bytes / 1e6).toFixed(1),
      scale: force ? 0 : +(2 ** s).toFixed(2),
      built: BJ ? BJ.nb : 0,
      ms: { select: +tsel.toFixed(2), prep: Math.round(msPrep) },
    });
    if (!st.ref && list.length) prepareNext(v.t);
  }
  for (const b of B)
    b.g.lod = {
      draw(p, v) {
        if (!st.on || !own.pipe) return false;
        frame(v);
        return b.shown;
      },
    };
  const api = {
    B,
    sources,
    ready,
    stats,
    knob,
    own,
    frame,
    views,
    OCC,
    OCC2,
    invalidate() {
      dirty = true;
      rebuild = true;
    },
    //
    setMap(name, i, data) {
      const s = sources.find((s) => s.name === name) || sources[0],
        T = s.R.textures[i];
      T.data = data;
      reliefTexture(d, T, s.tx[i]);
      dirty = rebuild = true;
    },
    setParams(name, arr) {
      const s = sources.find((s) => s.name === name) || sources[0];
      s.prm.set(arr);
      d.queue.writeBuffer(s.ub, 0, s.prm);
      dirty = rebuild = true;
    },
    async setRelief(name, wgsl) {
      const s = sources.find((s) => s.name === name) || sources[0];
      await buildPipes(s, wgsl);
      s.R.wgsl = wgsl;
      dirty = rebuild = true;
      return 'ok';
    },
    dispose() {
      api.dead = true;
      for (const u of undo) u();
      const i = E.drawables.indexOf(own);
      if (i >= 0) E.drawables.splice(i, 1);
      for (const b of B) b.g.lod = null;
      for (const t of trash) t.destroy();
    },
  };
  st.rock = api;
  up(ready.catch(() => {}));
  return api;
}
