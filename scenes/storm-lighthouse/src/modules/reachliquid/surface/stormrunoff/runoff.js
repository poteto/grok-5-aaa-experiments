import { unpackAB } from '../../../../engine/zstd.js';

import { KNOBS, FLOW, WET, SPRAY } from './shaders.js';
import { META as BAKED } from './meta.js';
const META = { ...BAKED };

async function liveView(shot) {
  const mid = (S) => (S && S.p0 && S.p0.length >= 3 ? [0, 1, 2].map((i) => (S.p0[i] + (S.p1 || S.p0)[i]) / 2) : null);
  const find = (L) => (Array.isArray(L) ? mid(L.find((S) => S && S.id === shot)) : null);
  const alt = find(globalThis.ALTCUT?.api?.SHOT_LIST);
  if (alt) return alt;
  try {
    const base = new URL('../../../../', import.meta.url),
      src = await (await fetch(new URL('scene.js', base))).text();
    const m = /import\s*\{[^}]*\bSHOT_LIST\b[^}]*\}\s*from\s*['"](\.[^'"]+)['"]/.exec(src);
    if (m) return find((await import(new URL(m[1], base).href)).SHOT_LIST);
  } catch {}
  return null;
}
async function chooseView(shot) {
  if (!META.alts?.length || !META.view || META.chosen) return;
  META.chosen = true;
  const v = await liveView(shot);
  if (!v) return;
  const c = META.centre || [0, 0],
    ang = (p) => Math.atan2(p[2] - c[1], p[0] - c[0]);
  const off = (p) => Math.abs(Math.atan2(Math.sin(ang(p) - ang(v)), Math.cos(ang(p) - ang(v))));
  let best = null,
    bo = off(META.view);
  if (bo < 0.35) return;
  for (const a of META.alts) {
    const o = a.view ? off(a.view) : 0.8;
    if (o < bo - 0.1) {
      bo = o;
      best = a;
    }
  }
  if (best) Object.assign(META, best, { liveView: v });
}
import { Film, FILM_LOOK } from './film.js';
import { runoffDry as __runoffDry } from '../../../speed-trim/runoff.js';

export const LOOK = {
  width: 1.15,
  flow: 2.5,
  white: 0.78,
  bright: 4.5,
  glass: 1.4,
  clump: 2.5,
  crisp: 0.12,
  gap: 1.1,
  gloss: 1.0,
  split: 0.5,
  spray: 1.0,
  boil: 1.0,
  lace: 1.0,
  wet: 1.2,
  bulge: 1.0,
  debug: 0,
  lobes: 0.6,
  form: 1.0,
  stretch: 2.4,
  alpha: 1.0,
  body: 0.0,
  strands: 1.0,
  bend: 1.0,
  rank: 1.0,
  x1: 1.0,
  x2: 1.0,
  x3: 1.0,
  x4: 1.0,
  clear: 1.0,
  sprays: 1800,
};
const NOSEAM = 'fn seamActive() -> f32 { return 0.0; }\nfn seamHeight(xz: vec2f) -> f32 { return 0.0; }\n';
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

async function load(name) {
  const r = await fetch(new URL('../../../../../assets/' + name, import.meta.url));
  if (!r.ok) throw new Error('missing ' + name);
  let b = await r.arrayBuffer();
  const u = new Uint8Array(b, 0, 2);
  b = await unpackAB(b);
  return new Float32Array(b);
}

class Edits {
  constructor(a) {
    this.a = a;
    this.T = a.packed ? Float32Array : a.constructor;
    this.at = new Uint32Array(1 << 16);
    this.v = new this.T(1 << 16);
    this.n = 0;
  }
  put(i, x) {
    if (this.n === this.at.length) {
      const at = new Uint32Array(this.n * 2),
        v = new this.T(this.n * 2);
      at.set(this.at);
      v.set(this.v);
      this.at = at;
      this.v = v;
    }
    this.at[this.n] = i;
    this.v[this.n++] = x;
  }
  done() {
    this.at = this.at.slice(0, this.n);
    this.v = this.v.slice(0, this.n);
    if (this.a.packed && this.a.edit(this.at, this.v)) this.at = this.v = null;
    return this;
  }
  swap() {
    if (!this.at) return this.a.swap();
    const { a, at, v, n } = this;
    for (let k = 0; k < n; k++) {
      const i = at[k],
        t = a[i];
      a[i] = v[k];
      v[k] = t;
    }
  }
}

class Runoff {
  constructor(m, ctx) {
    this.m = m;
    this.ctx = ctx;
    this.dev = ctx.device;
    this.shot = META.shot;
    this.ctl = {
      on: !META.off,
      strength: META.runoff ?? 1,
      wet: META.wet ?? 1,
      keepOwn: !!META.keepOwn,
      look: { ...LOOK, ...FILM_LOOK, ...(META.look || {}) },
      stats: META.stats,
      view: META.view,
      layer: this,
    };
  }
  async init() {
    const { ctx, dev, m } = this,
      M = META;
    const data = await load(M.file);
    const cut = (k) => data.subarray(M.at[k][0], M.at[k][0] + M.at[k][1]);
    this.map = cut('map');
    this.samp = cut('samp');
    this.q = cut('q');
    this.lvl = cut('lvl');
    const verts = cut('verts'),
      idx = new Uint32Array(data.buffer, data.byteOffset + M.at.idx[0] * 4, M.at.idx[1]);
    this.nIdx = idx.length;
    const B = GPUBufferUsage;
    const buf = (arr, usage) => {
      const b = dev.createBuffer({
        size: Math.max(16, Math.ceil(arr.byteLength / 16) * 16),
        usage: usage | B.COPY_DST,
      });
      dev.queue.writeBuffer(b, 0, arr.buffer, arr.byteOffset, arr.byteLength);
      return b;
    };
    this.owned = [];
    const own = (b) => (this.owned.push(b), b);
    this.nS = M.streams.length;
    this.sd = new Float32Array(this.nS * 16 + Math.ceil(this.q.length / 4) * 4);
    this.sd.set(this.q, this.nS * 16);
    M.streams.forEach((s, i) =>
      this.sd.set([s.s0, s.ns, this.nS * 16 + i * M.nq, M.nq, s.width, s.qmax, s.seed, s.tLip], i * 16),
    );
    this.uf = new Float32Array(12 + Math.ceil(KNOBS.length / 4) * 4);
    const ub = own(buf(this.uf, B.UNIFORM)),
      sdb = own(buf(this.sd, B.STORAGE)),
      mb = own(buf(this.map, B.STORAGE)),
      spb = own(buf(this.samp, B.STORAGE));
    Object.assign(this, { ub, sdb, vb: own(buf(verts, B.VERTEX)), ib: own(buf(idx, B.INDEX)) });
    const seam = m.seam && m.seam.wgsl && m.seam.layoutEntry ? m.seam : null;
    const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const entries = [0, 1, 2, 3].map((binding) => ({
      binding,
      visibility: V,
      buffer: binding ? { type: 'read-only-storage' } : {},
    }));
    if (seam) entries.push(seam.layoutEntry(4));
    const lay = dev.createBindGroupLayout({ entries });
    const be = [ub, sdb, mb, spb].map((buffer, binding) => ({ binding, resource: { buffer } }));
    if (seam) be.push(seam.bindEntry(4));
    this.bg = dev.createBindGroup({ layout: lay, entries: be });
    const layout = ctx.pipelineLayout(ctx.sceneInputLayout, lay, false);
    const PRE = '// #include common\n// #include sceneinputs\n';
    const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    const blend = { color: over, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
    const mod = async (code, label) => {
      const s = ctx.shader(PRE + code, label);
      const e = (await s.getCompilationInfo()).messages.find((x) => x.type === 'error');
      if (e) throw new Error(`${label}: ${e.message} @${e.lineNum}`);
      return s;
    };
    const [mf, ms] = await Promise.all([
      mod(FLOW(seam ? seam.wgsl(2, 4) + '\n' : NOSEAM), 'runoffFlow'),
      mod(SPRAY, 'runoffSpray'),
    ]);
    const pipe = (label, module, o) =>
      dev.createRenderPipelineAsync({
        label,
        layout,
        vertex: { module, entryPoint: 'vs', ...(o.buffers ? { buffers: o.buffers } : {}) },
        fragment: {
          module,
          entryPoint: 'fs',
          targets: [
            { format: ctx.HDR_FORMAT, blend },
            { format: ctx.VELOCITY_FORMAT, writeMask: o.vel ? GPUColorWrite.ALL : 0 },
          ],
        },
        primitive: { topology: o.topology || 'triangle-list', cullMode: 'none' },
        depthStencil: { format: ctx.DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'always' },
      });
    [this.pF, this.pS] = await Promise.all([
      pipe('runoffFlow', mf, {
        vel: true,
        buffers: [
          {
            arrayStride: 80,
            attributes: [0, 1, 2, 3, 4].map((k) => ({ shaderLocation: k, offset: k * 16, format: 'float32x4' })),
          },
        ],
      }),
      pipe('runoffSpray', ms, { topology: 'triangle-strip' }),
    ]);
    this.pW = null;
    if (META.film)
      try {
        this.film = new Film(this, ctx, META, cut('film'));
        await this.film.init();
        this.ctl.wetAt = (x, z, t) => this.film.wetAt?.(x, z, t ?? this.m.state?.time ?? 0) ?? 0;
        this.ctl.film = this.film;
      } catch (e) {
        console.warn('[stormRunoff] film: ' + (e.message || e));
        this.film = null;
      }
    if (!this.film) {
      const mw = await mod(WET, 'runoffWet');
      this.pW = await pipe('runoffWet', mw, {});
    }
    this.ownCtl = typeof m.look?.runoff === 'number' && !(this.ctl.look.forceClear > 0);
    if (!this.ownCtl) this.buildClear();
    if ((this.ctl.look.crown ?? 1) > 0)
      try {
        this.wetGrid = this.buildGrid();
        this.ctl.wetGrid = this.wetGrid;
        if (this.ctl.on && !globalThis.crownWetInput?.storm) this.publish(true);
      } catch (e) {
        console.warn('[stormRunoff] wet grid: ' + e.message);
      }
  }
  buildGrid() {
    const F = META.film,
      g = F && F.nx && F.cell ? F : META.grid,
      st = Math.max(1, Math.round(1 / g.cell)),
      cell = g.cell * st;
    const nx = Math.max(2, Math.floor(g.nx / st)),
      nz = Math.max(2, Math.floor(g.nz / st)),
      n = nx * nz;
    const data = new Float32Array(n),
      arrive = new Float32Array(n),
      top = new Float32Array(n),
      rel = new Float32Array(n);
    const t0 = Math.max(0, Math.min(META.span[0], F?.t0 ?? 0)),
      t1 = META.span[1] + 1.5,
      NS = 16;
    const at = this.film?.wetAt
      ? (x, z, t) => this.film.wetAt(x, z, t)
      : (x, z, t) => this.mapAt(x, z, 1) * ss(this.mapAt(x, z, 3), this.mapAt(x, z, 3) + 0.6, t);
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const c = k * nx + i,
          x = g.x0 + (i + 0.5) * cell,
          z = g.z0 + (k + 0.5) * cell;
        let pk = 0;
        for (let s = 0; s <= 4; s++) pk = Math.max(pk, +at(x, z, t0 + ((t1 - t0) * s) / 4) || 0);
        top[c] =
          (this.film?.heightAt
            ? Math.max(
                this.film.heightAt(x, z),
                this.film.heightAt(x + 1, z),
                this.film.heightAt(x - 1, z),
                this.film.heightAt(x, z + 1),
                this.film.heightAt(x, z - 1),
              )
            : this.mapAt(x, z, 2)) + 4;
        rel[c] = META.t0;
        if (pk < 0.03) continue;
        let a = t1;
        for (let s = 0; s <= NS; s++) {
          const t = t0 + ((t1 - t0) * s) / NS;
          if (at(x, z, t) >= pk * 0.4) {
            a = t;
            break;
          }
        }
        data[c] = Math.min(1, pk);
        rel[c] = a - 0.2;
      }
    this.wetGrid = {
      x0: g.x0,
      z0: g.z0,
      cell,
      nx,
      nz,
      data,
      arrive,
      top,
      hold: this.ctl.look.crownHold ?? 6,
      decay: this.ctl.look.crownDecay ?? 10,
      gain: this.ctl.look.crown ?? 1,
      loop: false,
    };
    this.rel = rel;
    this.clock(META.sim0);
    return this.wetGrid;
  }
  clock(sim0) {
    const A = this.wetGrid.arrive;
    this.sim0 = sim0;
    let o = sim0;
    const mid = o + (META.span[0] + META.span[1]) / 2;
    o -= 24 * Math.floor(mid / 24);
    for (let c = 0; c < A.length; c++) A[c] = this.rel[c] + o;
  }
  publish(on) {
    const G = (globalThis.crownWetInput ||= {});
    const wk = this.wetK(this.eng || this.ctx.engine);
    if (on && this.wetGrid && wk > 0) {
      const gain = (this.ctl.look.crown ?? 1) * wk;
      if (this.wetGrid.gain !== gain) this.wetGrid.gain = gain;
      this.wetGrid.version = (this.wetGrid.version || 0) + 1;
      if (G.storm !== this.wetGrid) G.storm = this.wetGrid;
    } else if (this.wetGrid && G.storm === this.wetGrid) delete G.storm;
  }
  crowned(engine) {
    return (
      !!this.wetGrid &&
      !!(engine?.services?.crownWet || this.ctx.services?.crownWet || globalThis.crownWet) &&
      !engine?.off?.has('crownwet')
    );
  }
  mapAt(x, z, k) {
    const g = META.grid;
    const i = Math.min(g.nx - 1, Math.max(0, Math.floor((x - g.x0) / g.cell))),
      j = Math.min(g.nz - 1, Math.max(0, Math.floor((z - g.z0) / g.cell)));
    return this.map[(j * g.nx + i) * 4 + k];
  }
  buildClear() {
    const m = this.m,
      h = m.h,
      g = META.grid,
      amt = this.ctl.look.clear ?? 1;
    if (!h || !m.data || amt <= 0) return;
    const bodyK = this.ctl.look.clearBody ?? 1,
      decked = Number.isFinite(h.deck);
    const dur = META.clearDur,
      sea = META.sea,
      f0 = Math.max(0, Math.floor((META.t0 - 0.1) * h.fps));
    const ci = (x, z) =>
      (Math.min(g.nz - 1, Math.max(0, Math.floor((z - g.z0) / g.cell))) * g.nx +
        Math.min(g.nx - 1, Math.max(0, Math.floor((x - g.x0) / g.cell)))) *
      4;
    const M = this.map;
    const full = (a) => (a?.packed ? a.all() : a),
      KC = full(m.core),
      KS = full(m.sunk);
    const orig = { data: m.data, core: m.core, sunk: m.sunk, attr: m.sheets?.S?.attr, live: m.sheets?.S?.live };
    const mod = { ...orig };
    const cm = h.core,
      edits = (this.edits = []);
    if (cm && m.core) {
      const ct = cm.nx * cm.nz,
        E = new Edits(m.core);
      edits.push(E);
      const cells = [];
      for (let c = 0; c < ct; c++) {
        const x = cm.x0 + ((c % cm.nx) + 0.5) * cm.cell,
          z = cm.z0 + (((c / cm.nx) | 0) + 0.5) * cm.cell,
          o = ci(x, z);
        let r = M[o + 2];
        const gF = m.coreF
          ? m.coreF.length === ct
            ? m.coreF[c]
            : m.coreF.length === ct * 8
              ? m.coreF[c * 8 + 4]
              : -1000
          : -1000;
        if (gF > -900) r = Math.min(r, gF);
        const k = ss(sea + 0.5, sea + 2.5, M[o + 2]) * amt * bodyK;
        if (k > 0.01) cells.push([c, r, M[o], k]);
      }
      for (let f = f0; f < h.frames; f++) {
        const t = f / h.fps;
        for (const [c, r, t0, k] of cells) {
          const w = ss(t0, t0 + dur, t) * k;
          if (w <= 0) continue;
          const o = (f * ct + c) * 4,
            y = KC[o];
          if (y < -500) continue;
          const low = r - 2.5;
          E.put(o, w > 0.97 ? -1000 : y + (Math.min(y, low) - y) * w);
        }
      }
    }
    const n = h.count,
      D = m.data,
      ED = new Edits(D);
    edits.push(ED);
    const up0 = (this.ctl.look.clearUp ?? 7) * META.KL,
      up1 = up0 * 1.57;
    const ns = m.sheets?.S?.ns || 0;
    if (orig.attr) {
      mod.attr = orig.attr.slice();
      if (orig.live) mod.live = orig.live.slice();
    }
    for (let f = f0; f < h.frames; f++) {
      const t = f / h.fps;
      let live = 0;
      for (let k = 0; k < n; k++) {
        const o = (f * n + k) * 4,
          v = D[o + 3],
          w = (v >> 8) & 63;
        const so = k < ns && orig.attr ? (f * ns + k) * 4 : -1,
          sv = so >= 0 ? orig.attr[so] : 0;
        if (!w && !sv) continue;
        const x = h.lo[0] + D[o] * h.qs,
          y = h.lo[1] + D[o + 1] * h.qs,
          z = h.lo[2] + D[o + 2] * h.qs,
          c = ci(x, z);
        const r = M[c + 2],
          up = y - r;
        let keep = 1;
        const land = ss(sea + 0.5, sea + 2.5, r);
        if (land > 0) keep = 1 - ss(M[c], M[c] + dur, t) * land * amt * bodyK * (1 - ss(up0, up1, up));
        if (w && keep < 1) ED.put(o + 3, (v & ~0x3f00) | (Math.round(w * keep) << 8));
        if (sv) {
          const run = (orig.attr[so + 1] >> 4) & 1;
          const skin = decked && run && orig.attr[so + 1] >> 5 === 1;
          const ks = skin
            ? keep
            : run
              ? 1 - amt * (1 - (this.ctl.look.keepOld || 0)) * ss(META.t0 - 0.6, META.t0 + 0.4, t)
              : 1 - (1 - keep) * (this.ctl.look.clearThrown ?? 0);
          const nv = Math.round(sv * ks);
          mod.attr[so] = nv;
          if (nv) live++;
        }
      }
      if (mod.live && mod.live !== orig.live) mod.live[f] = live;
    }
    if (orig.attr)
      for (let f = Math.max(0, Math.floor((META.t0 - 0.6) * h.fps)); f < f0; f++) {
        const ks = 1 - amt * (1 - (this.ctl.look.keepOld || 0)) * ss(META.t0 - 0.6, META.t0 + 0.4, f / h.fps);
        for (let k = 0; k < ns; k++) {
          const so = (f * ns + k) * 4;
          if ((orig.attr[so + 1] >> 4) & 1 && !(decked && orig.attr[so + 1] >> 5 === 1))
            mod.attr[so] = Math.round(orig.attr[so] * ks);
        }
      }
    const fix = (this.ctl.handoff = { flights: 0, early: 0, samples: 0 });
    if (orig.attr && cm && m.core && (this.ctl.look.handoff ?? 1) > 0) {
      const ct = cm.nx * cm.nz,
        A = orig.attr,
        O = mod.attr;
      for (let k = 0; k < ns; k++) {
        let lastT = 0,
          lastA = 0,
          lastF = 0,
          since = 99,
          high = false,
          hit = false;
        for (let f = 0; f < h.frames; f++) {
          const so = (f * ns + k) * 4,
            v = A[so];
          if (!v) {
            since++;
            continue;
          }
          const o = (f * n + k) * 4,
            y = h.lo[1] + D[o + 1] * h.qs;
          if (!((A[so + 1] >> 4) & 1)) {
            lastT = v;
            lastF = A[so + 1];
            lastA = A[so + 2];
            since = 0;
            if (y > 18) high = true;
            continue;
          }
          if (!lastT || since > 3) {
            lastT = 0;
            continue;
          }
          const x = h.lo[0] + D[o] * h.qs,
            z = h.lo[2] + D[o + 2] * h.qs,
            over = y - Math.max(M[ci(x, z) + 2], -5);
          const i = Math.floor((x - cm.x0) / cm.cell),
            j = Math.floor((z - cm.z0) / cm.cell);
          let top = -100;
          if (i >= 0 && j >= 0 && i < cm.nx && j < cm.nz) {
            const q = f * ct + j * cm.nx + i;
            if (KC[q * 4] > -500) top = KC[q * 4] + (KS ? KS[q] : 0);
          }
          if (over > 3 && y - top > 2) {
            if (high && !hit && over > 5 && y - top > 3) {
              hit = true;
              fix.early++;
            }
            if (!O[so] && mod.live && mod.live !== orig.live) mod.live[f]++;
            O[so] = lastT;
            O[so + 1] = (A[so + 1] & ~16) | 0;
            O[so + 2] = lastA;
            since = 0;
            fix.samples++;
          } else lastT = 0;
        }
        if (high) fix.flights++;
      }
    }
    for (const e of edits) {
      e.done();
      if (e.a.packed && e.at) e.a = orig.core = mod.core = m.core = KC;
    }
    this.orig = orig;
    this.mod = mod;
    this.cleared = false;
  }
  setClear(on) {
    if (!this.mod || this.cleared === on) return;
    const m = this.m,
      s = on ? this.mod : this.orig;
    this.cleared = on;
    for (const e of this.edits) e.swap();
    m.data = s.data;
    if (s.core) m.core = s.core;
    m.loaded = -1;
    if (m.feed && 'f' in m.feed) m.feed.f = -1;
    if (s.attr) {
      m.sheets.S.attr = s.attr;
      if (s.live) m.sheets.S.live = s.live;
      m.sheets.loaded = -1;
    }
  }
  handover(on, engine) {
    if (this.burst === undefined) {
      const id = String(this.m.constructor?.id || this.m.id || '').replace(/surface/, 'burst');
      const pre = id.replace(/burst.*$/, ''),
        own = ['pour', 'runoff', 'runoffK', 'runoffGain', 'ownRunoff', ...(META.own || [])];
      this.burst = [];
      this.ownWet = [];
      const svcs = this.ctx.services || engine?.services || {};
      const svc = Object.values(svcs).find((s) => s && typeof s === 'object' && s.surface?.module === this.m);
      const gc = [svc?.gain, svc?.controls].find((c) => c && typeof c.runoff === 'number');
      if (gc) this.burst.push([gc, 'runoff', gc.runoff]);
      const wc = [svc?.controls, svc?.gain].find((c) => c && typeof (c.wet ?? c.rockWet) === 'number');
      if (wc) {
        const k = typeof wc.wet === 'number' ? 'wet' : 'rockWet';
        this.ownWet.push([wc, k, wc[k]]);
      } else
        for (const k of ['rockWet', 'wetFilm', 'ownWet', 'wetK'])
          if (typeof this.m.look?.[k] === 'number') this.ownWet.push([this.m.look, k, this.m.look[k]]);
      if (this.burst.length) own.length = 0;
      const part = (o) => (o && o.look ? o : o?.module?.look ? o.module : null),
        knob = (L) => ['strength', 'amount', 'gain', 'runoff', 'pour'].find((k) => typeof L[k] === 'number');
      if (svc) {
        const po = part(svc.pour) || part(svc.runoff),
          we = part(svc.wet) || part(svc.wetFilm);
        if (po && !(gc && gc === svc.controls) && po !== this.m && !this.burst.some(([L]) => L === po.look)) {
          const k = knob(po.look);
          if (k) this.burst.push([po.look, k, po.look[k]]);
        }
        if (we && !wc && we !== this.m && !this.ownWet.some(([L]) => L === we.look)) {
          const k = knob(we.look);
          if (k) this.ownWet.push([we.look, k, we.look[k]]);
        }
      }
      for (const b of engine?.modules || []) {
        const bid = String(b.constructor?.id || b.id || '');
        if (!b.look || !bid.startsWith(pre)) continue;
        if (bid.split('.').length !== id.split('.').length || bid.split('.')[2] !== id.split('.')[2]) continue;
        for (const k of own)
          if (typeof b.look[k] === 'number' && (k !== 'pour' || b !== this.m)) this.burst.push([b.look, k, b.look[k]]);
      }
    }
    if (META.landed) {
      if (this.lb === undefined) {
        const svc = Object.values(this.ctx.services || engine?.services || {}).find(
          (s) => s && typeof s === 'object' && s.surface?.module === this.m,
        );
        const b = svc?.burst?.look ? svc.burst : svc?.burst?.module;
        this.lb =
          b?.look && typeof b.look[META.landed] === 'number' ? [b.look, META.landed, b.look[META.landed]] : null;
      }
      if (this.lb) {
        const [L, k, v] = this.lb,
          a = on ? Math.min(1, Math.max(0, this.ctl.look.landed ?? 1)) : 0;
        L[k] = a > 0 ? -a : v;
      }
    }
    const t = this.m.state?.time ?? 0,
      keep = this.ctl.look.keepPour ?? 0,
      f = on ? 1 - (1 - keep) * (this.ctl.look.clear ?? 1) * ss(META.t0 - 0.2, META.t0 + 0.8, t) : 1;
    for (const [L, k, v] of this.burst) L[k] = v * f;
    const wOn = this.active(engine) && this.wetK(engine) > 0 && !this.ctl.keepOwn && this.sw(engine, 'stormClear');
    for (const [L, k, v] of this.ownWet) L[k] = v * (wOn ? (this.ctl.look.keepOwnWet ?? 0) : 1);
  }
  sw(engine, n) {
    const off = engine?.off;
    return !(off && (off.has(n) || off.has(n + '-' + this.shot)));
  }
  active(engine) {
    return !!this.ctl.on && this.sw(engine, 'stormRunoff');
  }
  flowK(engine) {
    return this.sw(engine, 'stormFlow') ? Math.max(0, this.ctl.strength ?? 1) : 0;
  }
  wetK(engine) {
    return this.sw(engine, 'stormWet') ? Math.max(0, this.ctl.wet ?? 1) : 0;
  }
  clearOn(engine) {
    return this.active(engine) && this.flowK(engine) > 0 && !this.ctl.keepOwn && this.sw(engine, 'stormClear');
  }
  draw(enc, fr, engine) {
    const m = this.m,
      st = m.state;
    if (!st || !st.active) return;
    const t = st.time;
    if (!(t >= META.t0 - 1.5) && !(this.film && t >= (META.film.t0 ?? 0))) return;
    const L = this.ctl.look,
      M = META,
      g = M.grid;
    const qi = (arr, i, tt) => {
      const x = Math.min(M.nq - 1.001, Math.max(0, tt * 10)),
        a = Math.floor(x),
        o = i * M.nq + a;
      return arr[o] + (arr[o + 1] - arr[o]) * (x - a);
    };
    M.streams.forEach((s, i) => {
      const lv = qi(this.lvl, i, t);
      let k = s.lip;
      const S = this.samp,
        at = (j) => (s.s0 + j) * 12;
      if (s.toSea) while (k < s.ns - 1 && S[at(k) + 1] > lv) k++;
      else {
        k = Math.min(s.ns - 1, s.lip + 1);
        while (k < s.ns - 1 && S[at(k) + 11] > 0) k++;
      }
      const a = at(Math.max(0, k - 1)),
        b = at(k),
        f = s.toSea ? Math.min(1, Math.max(0, (S[a + 1] - lv) / Math.max(1e-3, S[a + 1] - S[b + 1]))) : 1,
        fy = s.toSea ? lv : S[b + 1];
      const tt = S[a + 3] + (S[b + 3] - S[a + 3]) * f;
      const sx = S[b + 4],
        sz = S[b + 6];
      this.sd.set(
        [
          S[a] + (S[b] - S[a]) * f,
          fy,
          S[a + 2] + (S[b + 2] - S[a + 2]) * f,
          tt,
          -sz,
          sx,
          qi(this.q, i, t - (tt - s.tLip)) / s.qmax,
          s.toSea ? lv : -100,
        ],
        i * 16 + 8,
      );
    });
    this.uf.set([t, st.fade ?? 1, M.sea, M.KL, g.x0, g.z0, g.cell, this.nS, g.nx, g.nz, M.clearDur, 0]);
    const sk = this.flowK(engine),
      wk = this.wetK(engine);
    this.k = { flow: sk, wet: wk };
    KNOBS.forEach((k, i) => {
      let v = L[k] ?? LOOK[k] ?? 0;
      if (sk !== 1) {
        if (k === 'flow') v *= sk;
        else if (k === 'width') v *= Math.sqrt(Math.max(sk, 0));
        else if (k === 'alpha') v *= Math.min(1, sk * 2);
      }
      if (k === 'wet') v *= wk;
      this.uf[12 + i] = v;
    });
    this.dev.queue.writeBuffer(this.ub, 0, this.uf);
    this.dev.queue.writeBuffer(this.sdb, 0, this.sd, 0, this.nS * 16);
    const T = engine.targets,
      size = [engine.width, engine.height];
    enc.copyTextureToTexture({ texture: T.color }, { texture: T.colorCopy }, size);
    enc.copyTextureToTexture({ texture: T.depth }, { texture: T.depthCopy }, size);
    if (this.wetGrid && Number.isFinite(fr?.t)) {
      let dd = fr.t - t - this.sim0;
      dd -= 24 * Math.round(dd / 24);
      if (Math.abs(dd) > 0.05) {
        this.clock(fr.t - t);
        this.wetGrid = { ...this.wetGrid };
        this.ctl.wetGrid = this.wetGrid;
        this.publish(true);
      }
    }
    const crowned = this.crowned(engine);
    if (this.film) {
      this.film.crowned = crowned ? 1 - Math.min(1, Math.max(0, L.withCrown ?? 1)) : 0;
      this.film.update?.(t, st.fade ?? 1, L, fr, engine);
    }
    const rp = enc.beginRenderPass({
      label: 'stormRunoff',
      colorAttachments: [engine.views.color, engine.views.velocity].map((view) => ({
        view,
        loadOp: 'load',
        storeOp: 'store',
      })),
      depthStencilAttachment: { view: engine.views.depth, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    rp.setBindGroup(0, engine.globalBG);
    rp.setBindGroup(1, engine.sceneInputBG);
    rp.setBindGroup(2, this.bg);
    if (this.film) {
      this.film.draw(rp, t, L, fr, engine);
      rp.setBindGroup(2, this.bg);
    } else if (L.wet * wk > 0) {
      rp.setPipeline(this.pW);
      rp.draw(3);
    }
    const dry_ = sk > 0 && __runoffDry(this, t, M.nq, engine);
    if (sk > 0 && !dry_) {
      rp.setPipeline(this.pF);
      rp.setVertexBuffer(0, this.vb);
      rp.setIndexBuffer(this.ib, 'uint32');
      rp.drawIndexed(this.nIdx);
    }
    const nsp = Math.floor((L.sprays ?? 900) * this.nS);
    if (sk > 0 && !dry_ && L.spray > 0 && nsp > 0) {
      rp.setPipeline(this.pS);
      rp.draw(4, nsp);
    }
    rp.end();
    enc.copyTextureToTexture({ texture: T.color }, { texture: T.colorCopy }, size);
  }
  dispose() {
    this.publish(false);
    this.setClear(false);
    for (const [L, k, v] of [...(this.burst || []), ...(this.ownWet || []), ...(this.lb ? [this.lb] : [])]) L[k] = v;
    this.film?.dispose?.();
    this.owned?.forEach((b) => b.destroy());
    this.dead = true;
  }
}

export function stormRunoffHook(Cls) {
  const P = Cls?.prototype;
  if (!P || !P.init || P.init.stormRunoff) return;
  const init = P.init;
  P.init = async function (ctx, ...rest) {
    const r = await init.call(this, ctx, ...rest);
    try {
      if (this.ready !== false && this.h) {
        if (this.asmShot) META.shot = this.asmShot;
        await chooseView(META.shot);
        const R = new Runoff(this, ctx);
        await R.init();
        this.stormRunoff = R;
        (globalThis.stormRunoff ||= {})[R.shot] = R.ctl;
      }
    } catch (e) {
      console.warn('[stormRunoff] ' + (e.message || e));
    }
    return r;
  };
  P.init.stormRunoff = true;
  const key = ['drawVolume', 'drawWater', 'draw'].find((k) => typeof P[k] === 'function');
  if (!key) return;
  const draw = P[key];
  P[key] = function (enc, fr, engine, ...rest) {
    const R = this.stormRunoff;
    if (!R || R.dead) return draw.call(this, enc, fr, engine, ...rest);
    const on = R.active(engine || this.ctx.engine),
      clr = R.clearOn(engine || this.ctx.engine);
    R.setClear(clr);
    if (R.ownCtl || R.ownWet?.length || R.burst === undefined) R.handover(clr, engine || this.ctx.engine);
    R.eng = engine || this.ctx.engine;
    if (R.wetGrid) {
      const sid = fr?.shot?.id,
        mine = !META.gated || !sid || sid === R.shot;
      if (mine || !on) R.publish(on && mine);
    }
    const r = draw.call(this, enc, fr, engine, ...rest);
    const sid = fr?.shot?.id;
    R.handover(clr, engine || this.ctx.engine);
    if (on && this.state?.active && !(META.gated && sid && sid !== R.shot)) {
      if (R.outer) R.pending = true;
      else R.draw(enc, fr, engine || this.ctx.engine);
    }
    return r;
  };
  const prep = P.prepare;
  P.prepare = function (...a) {
    const R0 = this.stormRunoff;
    if (R0 && !R0.dead && (R0.ownCtl || R0.ownWet?.length)) {
      const e = this.ctx.engine;
      R0.handover(R0.clearOn(e), e);
    }
    const r = prep ? prep.apply(this, a) : undefined;
    const R = this.stormRunoff;
    if (R && !R.dead && R.wetGrid) {
      const sid = a[1]?.shot?.id,
        on = R.active(this.ctx.engine);
      if (!on || sid) R.publish(on && (!META.gated || !sid || sid === R.shot));
    }
    if (R && !R.dead && Object.prototype.hasOwnProperty.call(this, key) && this[key] !== R.outerFn) {
      const w = this[key],
        self = this;
      const fn = function (enc, fr, engine, ...rest) {
        R.outer = true;
        R.pending = false;
        if (R.ownCtl) {
          const e = engine || self.ctx.engine;
          R.handover(R.clearOn(e), e);
        }
        try {
          return w.call(this, enc, fr, engine, ...rest);
        } finally {
          R.outer = false;
          if (R.pending) {
            R.pending = false;
            R.draw(enc, fr, engine || self.ctx.engine);
          }
        }
      };
      Object.assign(fn, w);
      fn.liquidOuter = true;
      fn.pierliquidOuter = true;
      fn.reachliquidOuter = true;
      R.outerFn = this[key] = fn;
    }
    return r;
  };
  const disp = P.dispose;
  if (disp)
    P.dispose = function (...a) {
      this.stormRunoff?.dispose();
      return disp.apply(this, a);
    };
}
