import { surgeState as __surgeState } from '../hooks.js';

const wrap = (t) => ((t % 24) + 24) % 24;
const rel = (t, t0) => wrap(t - t0 + 12) - 12;
const sdBox = (r, x, z) => {
  const dx = Math.max(r[0] - x, x - r[2]),
    dz = Math.max(r[1] - z, z - r[3]);
  return -(Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0));
};

export function findStrike(ctx, meta) {
  const r = meta.rect,
    t0 = meta.film0 + meta.simOffset,
    t1 = meta.film1 + meta.simOffset;
  const sp = ctx.module?.('spray');
  let best = null,
    merit = 1e9;
  const consider = (x, z, t) => {
    const a = rel(t, t0);
    if (a < -1.5 || a > t1 - t0) return;
    const d = -sdBox(r, x, z);
    if (d > 15) return;
    const sc_ = Math.hypot(x + 27.5, z + 6.6);
    if (sc_ < merit) {
      merit = sc_;
      best = { at: [x, z], t };
    }
  };
  for (const g of (sp &&
    Object.keys(sp)
      .filter((k) => /^__\w*greats$/i.test(k))
      .map((k) => sp[k])
      .find(Array.isArray)) ||
    sp?.plan?.greats ||
    [])
    if (!g.outer) consider(g.F.loop.x[g.i], g.F.loop.z[g.i], g.t);
  if (!best) for (const e of ctx.services?.impacts || []) consider(e.pos[0], e.pos[2], e.t + (e.delay || 0));
  return best || { at: [-27.5, -6.6], t: 7.0 };
}

export function muteSpray(ctx, meta, strike, cfg, isOn, whole = () => false) {
  const sp = ctx.module?.('spray');
  const G = sp?.G;
  if (!G?.chunks || !G.list || !sp.drawVolume) return null;
  const D = G.data,
    r = meta.rect,
    t0 = meta.film0 + meta.simOffset,
    span = meta.film1 - meta.film0;
  const muted = (x, z, t, big) =>
    Math.abs(rel(t, strike.t + 0.3)) < cfg.span &&
    Math.hypot(x - strike.at[0], z - strike.at[1]) < cfg.r &&
    big > cfg.big;
  const local = (x, z, t) => {
    const a = rel(t, t0);
    return cfg.small && a > -12 && a < span + 1 && sdBox(r, x, z) > -cfg.pad;
  };
  const drop = new Uint8Array(G.count);
  let n = 0;
  const full = (o, re) => {
    const k = Object.keys(o).find((k) => re.test(k) && Array.isArray(o[k]));
    return k ? o[k] : null;
  };
  const allC = full(sp, /^__\w*chunks$/i),
    allG = full(sp, /^__\w*greats$/i),
    all = allC || G.chunks;
  for (const c of all)
    for (let g = c.g0; g < c.g1; g++) {
      if (drop[g]) continue;
      const o = g * 32,
        x = D[o],
        z = D[o + 2];
      const hit =
        sdBox(r, x, z) > -cfg.pad &&
        (c.always ? cfg.collar : muted(x, z, c.tRef + D[o + 3], D[o + 16]) || local(x, z, c.tRef + D[o + 3]));
      if (hit) {
        drop[g] = 1;
        n++;
      }
    }
  const build = (src) => {
    const list = new Uint32Array(G.list.length);
    let w = 0;
    const copy = (a, b) => {
      const s = w;
      for (let i = a; i < b; i++) if (!drop[G.list[i] >>> 14]) list[w++] = G.list[i];
      return [s, w];
    };
    const chunks = [];
    for (const c of src) {
      const [h0, h1] = copy(c.h0, c.h1),
        [m0, m1] = copy(c.m0, c.m1),
        [l0, l1] = copy(c.l0, c.l1);
      const k = h1 - h0 + m1 - m0 + l1 - l0;
      if (k) chunks.push({ ...c, h0, h1, m0, m1, l0, l1, n: k });
    }
    return { ...G, list, chunks };
  };
  const memo = new WeakMap();
  const once = (src, f) => {
    if (!src) return src;
    let v = memo.get(src);
    if (!v) memo.set(src, (v = f(src)));
    return v;
  };
  const keep = (gs) => gs.filter((g) => !muted(g.F.loop.x[g.i], g.F.loop.z[g.i], g.t, 1));
  once(all, build);
  once(allG || sp.plan?.greats, keep);
  const orig = sp.drawVolume;
  sp.drawVolume = function (enc, fr, e) {
    if (!isOn()) return orig.call(this, enc, fr, e);
    const g0 = this.G,
      p0 = this.plan?.greats;
    const w = whole(),
      kept = once((w && p0 && allG) || p0, keep);
    this.G = once((w && allC) || g0.chunks, build);
    if (kept) this.plan.greats = kept;
    try {
      return orig.call(this, enc, fr, e);
    } finally {
      this.G = g0;
      if (kept) this.plan.greats = p0;
    }
  };
  const cs = ctx.module?.('cragspray');
  let undoC = () => {};
  if (cs?.events && cs.drawVolume) {
    const o2 = cs.drawVolume,
      keep = cs.events.filter((e) => sdBox(r, e.x, e.z) <= -cfg.pad);
    n += cs.events.length - keep.length;
    cs.drawVolume = function (enc, fr, e) {
      if (!isOn()) return o2.call(this, enc, fr, e);
      const a = this.events;
      this.events = keep;
      try {
        return o2.call(this, enc, fr, e);
      } finally {
        this.events = a;
      }
    };
    undoC = () => {
      cs.drawVolume = o2;
    };
  }
  return {
    count: n,
    undo: () => {
      sp.drawVolume = orig;
      undoC();
    },
  };
}

export async function muteSurge(ctx, meta, strike, cfg, isOn, back) {
  const sg = ctx.services?.surge || ctx.module?.('surge');
  if (!sg?.ready || !sg.prepare) return null;
  const r = meta.rect;
  const inside = (x, z) => sdBox(r, x, z) > -cfg.pad || Math.hypot(x - strike.at[0], z - strike.at[1]) < cfg.r;
  const within = (x, z) => sdBox(r, x, z) > 0;
  const swap = [];
  let n = 0;
  if (sg.P?.data && sg.buckets) {
    const P = sg.P.data,
      st = P.length / Math.max(1, sg.P.count);
    const drop = new Uint8Array(sg.P.count);
    for (let i = 0; i < sg.P.count; i++)
      if (inside(P[i * st + 12], P[i * st + 14])) {
        drop[i] = 1;
        n++;
      }
    swap.push([sg, 'buckets', sg.buckets.map((b) => b.filter((i) => !drop[i]))]);
  }
  const SH = sg.SH;
  if (SH?.act && SH.cdata) {
    const NS = SH.act.length,
      ncol = SH.cdata.length / 8,
      st = SH.data.length / Math.max(1, SH.nodes || 1);
    const drop = new Uint8Array(ncol),
      late = new Float32Array(ncol).fill(2);
    for (let i = 0; i < ncol; i++) {
      let x = SH.cdata[i * 8 + 4],
        z = SH.cdata[i * 8 + 6];
      for (let s = 0; s < NS; s++) {
        const k = SH.index[i * NS + s];
        if (k >= 0) {
          x = SH.data[k * st + 4];
          z = SH.data[k * st + 6];
          break;
        }
      }
      const drain = SH.cdata[i * 8 + 3] > 0.5;
      if (drain ? within(x, z) : inside(x, z)) {
        drop[i] = 1;
        n++;
        if (drain && back) {
          const h = ((i * 2654435761) >>> 0) / 4294967296;
          if (h < cfg.falls) late[i] = h / Math.max(cfg.falls, 1e-3);
        }
      }
    }
    const f = (a, s) => {
      const t = meta.film0 + rel((s / NS) * 24, meta.film0 + meta.simOffset);
      const u = back ? (t - back[0]) / (back[1] - back[0]) : 0;
      return a.filter((w) => !drop[w >> 8] || late[w >> 8] < u);
    };
    swap.push([SH, 'act', SH.act.map(f)]);
    if (sg.calm?.a) swap.push([sg.calm, 'a', sg.calm.a.map(f)]);
  }
  const T = await __surgeState(sg);
  let buf = null;
  if (T?.code && cfg.grid > 0) {
    const a1 = 'if (m.y >= 0) { s = st(u32(m.y)); }';
    if (T.code.includes(a1)) {
      const f = (v) => v.toFixed(2);
      const code = T.code.replace(
        a1,
        `${a1}
  { let q = ORG + (vec2f(g.xy) + 0.5) * CELL; let lo = vec2f(${f(r[0])}, ${f(r[1])}); let hi = vec2f(${f(r[2])}, ${f(r[3])});
    let e = max(lo - q, q - hi); let d = length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0);
    let wob = 3.0 * sin(q.x * 0.31 + q.y * 0.23) + 1.5 * sin(q.y * 0.7 - q.x * 0.5);
    let near = d + wob * 0.6;
    let m9 = ${f(cfg.grid)} * (1.0 - smoothstep(-6.0, 1.0, near));
    let ft = ${f(meta.film0)} + fract((u.a.x - ${f(meta.film0 + meta.simOffset)} + 12.0) / 24.0) * 24.0 - 12.0;
    let bk = ${back ? `${f(cfg.back)} * smoothstep(${f(back[0])}, ${f(back[1])}, ft + wob * 0.08)` : '0.0'};
    let k = 1.0 - m9 * (1.0 - bk);
    s.h *= 1.0 - m9 * (1.0 - bk * ${f(cfg.backH)}); s.f *= k; s.g *= k; s.w *= mix(1.0, k, ${f(cfg.wet)}); }`,
      );
      try {
        const pipe = await sg.kit.compute('seamSurgeState', code, T.layout);
        swap.push([sg, 'pSt', pipe]);
      } catch (e) {
        console.warn('[seam] surge mask unavailable', e);
      }
    }
  }
  const orig = sg.prepare;
  sg.prepare = function (enc, fr) {
    if (!isOn()) return orig.call(this, enc, fr);
    const old = swap.map(([o, k, v]) => {
      const p = o[k];
      o[k] = v;
      return p;
    });
    try {
      return orig.call(this, enc, fr);
    } finally {
      swap.forEach(([o, k], i) => {
        o[k] = old[i];
      });
    }
  };
  return {
    count: n,
    grid: swap.some((s) => s[1] === 'pSt'),
    undo: () => {
      sg.prepare = orig;
      buf?.destroy();
    },
  };
}
