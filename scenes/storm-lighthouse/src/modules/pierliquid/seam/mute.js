import { SITE, builtDist, SITE_WGSL } from './site.js';

const wrap = (t) => ((t % 24) + 24) % 24;
const rel = (t, t0) => wrap(t - t0 + 12) - 12;
const sdBox = (r, x, z) => {
  const dx = Math.max(r[0] - x, x - r[2]),
    dz = Math.max(r[1] - z, z - r[3]);
  return -(Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0));
};

const full = (o, re) => {
  const k = o && Object.keys(o).find((k) => re.test(k) && Array.isArray(o[k]));
  return k ? o[k] : null;
};
const memo = () => {
  const M = new WeakMap();
  return (src, f) => {
    if (!src) return src;
    let v = M.get(src);
    if (!v) M.set(src, (v = f(src)));
    return v;
  };
};

export function findStrike(ctx, meta) {
  const r = meta.rect,
    t0 = meta.film0 + meta.simOffset,
    t1 = meta.film1 + meta.simOffset;
  const sp = ctx.module?.('spray');
  let best = null,
    merit = 1e9;
  const consider = (x, z, t, bias = 0) => {
    const a = rel(t, t0);
    if (a < -1.5 || a > t1 - t0) return;
    const d = -sdBox(r, x, z);
    if (d > 15) return;
    const k = Math.hypot(x - SITE.strike.at[0], z - SITE.strike.at[1]) + Math.abs(rel(t, SITE.strike.t)) * 5 + bias;
    if (k < merit) {
      merit = k;
      best = { at: [x, z], t };
    }
  };
  for (const e of ctx.services?.impacts || [])
    consider(e.pos[0], e.pos[2], e.t + (e.delay || 0), e.id === SITE.strike.id ? -100 : 0);
  for (const g of full(sp, /^__\w*greats$/i) || sp?.plan?.greats || [])
    if (!g.outer) consider(g.F.loop.x[g.i], g.F.loop.z[g.i], g.t, 10);
  if (best) return best;
  return sdBox(r, ...SITE.strike.at) > -15
    ? { at: SITE.strike.at.slice(), t: SITE.strike.t }
    : { at: [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2], t: t0 + 1.5 };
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
    return cfg.small && a > -9 && a < span + 1 && (sdBox(r, x, z) > -cfg.pad || builtDist(x, z) < cfg.pad);
  };
  const drop = new Uint8Array(G.count);
  let n = 0;
  const allC = full(sp, /^__\w*chunks$/i),
    allG = full(sp, /^__\w*greats$/i),
    all = allC || G.chunks;
  for (const c of all)
    for (let g = c.g0; g < c.g1; g++) {
      if (drop[g]) continue;
      const o = g * 32,
        x = D[o],
        z = D[o + 2];
      const hit = c.always
        ? cfg.collar && (sdBox(r, x, z) > 0 || builtDist(x, z) < cfg.pad)
        : muted(x, z, c.tRef + D[o + 3], D[o + 16]) || local(x, z, c.tRef + D[o + 3]);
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
  const once = memo();
  const keep = (gs) => gs.filter((g) => !muted(g.F.loop.x[g.i], g.F.loop.z[g.i], g.t, 1));
  once(all, build);
  once(allG || sp.plan?.greats, keep);
  const orig = sp.drawVolume;
  sp.drawVolume = function (enc, fr, e) {
    if (!isOn()) return orig.call(this, enc, fr, e);
    const g0 = this.G,
      p0 = this.plan?.greats,
      w = whole();
    const kept = once((w && p0 && allG) || p0, keep);
    this.G = once((w && allC) || g0.chunks, build);
    if (kept) this.plan.greats = kept;
    try {
      return orig.call(this, enc, fr, e);
    } finally {
      this.G = g0;
      if (kept) this.plan.greats = p0;
    }
  };
  return {
    count: n,
    undo: () => {
      sp.drawVolume = orig;
    },
  };
}

export function muteSurf(ctx, meta, strike, cfg, isOn) {
  if (cfg.surf === false) return null;
  const r = meta.rect,
    undo = [],
    out = { count: 0, undo: () => undo.forEach((u) => u()) };
  const inside = (x, z) => sdBox(r, x, z) > -cfg.pad || builtDist(x, z) < cfg.pad;
  const wrapF = (o, k, make) => {
    const f = o[k],
      own = Object.hasOwn(o, k);
    if (typeof f !== 'function') return;
    const w = make(f);
    o[k] = w;
    undo.push(() => {
      if (o[k] === w) {
        if (own) o[k] = f;
        else delete o[k];
      }
    });
  };
  const cs = ctx.module?.('cragspray');
  if (Array.isArray(cs?.events) && cs.drawVolume) {
    const once = memo(),
      keep = (E) => E.filter((e) => !inside(e.x, e.z));
    out.count += cs.events.length - once(cs.events, keep).length;
    wrapF(
      cs,
      'drawVolume',
      (f) =>
        function (...a) {
          if (!isOn()) return f.apply(this, a);
          const e0 = this.events;
          this.events = once(e0, keep);
          try {
            return f.apply(this, a);
          } finally {
            this.events = e0;
          }
        },
    );
  }
  const sf = ctx.services?.surf || ctx.module?.('surf');
  if (!sf?.prepare) return out;
  let mask = null,
    posts = null,
    cols = null;
  const once = memo(),
    keep = (B) => B.filter((b) => !inside(b.x ?? b.st?.x, b.z ?? b.st?.z));
  const setup = () => {
    mask = [];
    posts = [];
    cols = [];
    (sf.shore?.list || []).forEach((s, i) => {
      if (inside(s.x, s.z)) mask.push(i);
    });
    (sf.posts || []).forEach((s) => {
      if (inside(s.x, s.z) && typeof s.patch === 'number') posts.push(s);
    });
    (sf.collarSt || []).forEach((s, i) => {
      if (inside(s.x, s.z)) cols.push(i);
    });
    out.count +=
      mask.length +
      posts.length +
      cols.length +
      (Array.isArray(sf.all) ? sf.all.length - once(sf.all, keep).length : 0);
  };
  wrapF(
    sf,
    'updateStates',
    (f) =>
      function (...a) {
        const o = f.apply(this, a);
        if (mask && isOn()) for (const i of mask) this.states.set([-20, 0, 0, 0, -20, 0, 0, 0], i * 8);
        return o;
      },
  );
  wrapF(
    sf,
    'updateCollar',
    (f) =>
      function (...a) {
        const o = f.apply(this, a);
        if (cols && isOn()) for (const i of cols) this.cData[i * 8 + 5] = 0;
        return o;
      },
  );
  wrapF(
    sf,
    'prepare',
    (f) =>
      function (...a) {
        if (!this.ready || !isOn()) return f.apply(this, a);
        if (!mask) setup();
        const a0 = this.all,
          k0 = posts.map((s) => s.patch);
        if (Array.isArray(a0)) this.all = once(a0, keep);
        for (const s of posts) s.patch = 0;
        try {
          return f.apply(this, a);
        } finally {
          this.all = a0;
          posts.forEach((s, i) => {
            s.patch = k0[i];
          });
        }
      },
  );
  if (sf.ready) setup();
  return out;
}

export async function muteSurge(ctx, meta, strike, cfg, isOn, back) {
  const sg = ctx.services?.surge || ctx.module?.('surge');
  if (!sg?.ready || !sg.prepare) return null;
  const r = meta.rect;
  const onBuilt = (x, z) => cfg.built > 0 && builtDist(x, z) < cfg.built;
  const inside = (x, z) =>
    sdBox(r, x, z) > -cfg.pad || Math.hypot(x - strike.at[0], z - strike.at[1]) < cfg.r || onBuilt(x, z);
  const within = (x, z) => sdBox(r, x, z) > 0 || onBuilt(x, z);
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
  const T = sg.pierliquidSeam || __pierSurge(sg);
  let buf = null;
  if (T?.code && cfg.grid > 0) {
    const a1 = 'if (m.y >= 0) { s = st(u32(m.y)); }';
    const head = '@compute @workgroup_size(8, 8) fn main';
    if (T.code.includes(a1) && T.code.includes(head)) {
      const f = (v) => v.toFixed(2);
      const noise = `fn seamHn(p: vec2f) -> f32 { var q = fract(p * vec2f(0.1031, 0.1030)); q += dot(q, q.yx + 33.33); return fract((q.x + q.y) * q.x); }
fn seamVn(p: vec2f) -> f32 { let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(seamHn(i), seamHn(i + vec2f(1.0, 0.0)), w.x), mix(seamHn(i + vec2f(0.0, 1.0)), seamHn(i + vec2f(1.0, 1.0)), w.x), w.y); }
`;
      const code = T.code
        .replace(head, (m) => noise + SITE_WGSL + m)
        .replace(
          a1,
          `${a1}
  { let q = ORG + (vec2f(g.xy) + 0.5) * CELL; let lo = vec2f(${f(r[0])}, ${f(r[1])}); let hi = vec2f(${f(r[2])}, ${f(r[3])});
    let e = max(lo - q, q - hi); let d = length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0);
    let wob = 3.0 * sin(q.x * 0.31 + q.y * 0.23) + 1.5 * sin(q.y * 0.7 - q.x * 0.5);
    let near = min(d, ${cfg.built > 0 ? `seamBuilt(q) - ${f(cfg.built)}` : '1e4'}) + wob * 0.6;
    let m9 = ${f(cfg.grid)} * (1.0 - smoothstep(-6.0, 1.0, near));
    let ft = ${f(meta.film0)} + fract((u.a.x - ${f(meta.film0 + meta.simOffset)} + 12.0) / 24.0) * 24.0 - 12.0;
    let bk = ${back ? `${f(cfg.back)} * smoothstep(${f(back[0])}, ${f(back[1])}, ft + wob * 0.08)` : '0.0'};
    if (m9 > 0.0) {
      let away = vec2f(${f(-(meta.dir?.[0] ?? 0.97))}, ${f(-(meta.dir?.[1] ?? 0.22))});
      let lane = seamVn(q / 5.0) * 0.65 + seamVn(q / 2.2 + 7.0) * 0.35;
      let pulse = seamVn((q - away * ft * 3.0) / 3.0 + 3.0);
      let brk = smoothstep(0.34, 0.6, lane * 0.6 + pulse * 0.4 + (bk - 0.5) * 0.3) * min(bk * 2.0, 1.0);
      let mov = smoothstep(0.3, 2.5, length(s.v));
      let k = 1.0 - m9 * (1.0 - brk * ${f(Math.min(1, cfg.back * 1.8))});
      s.h *= 1.0 - m9 * (1.0 - brk * ${f(cfg.backH)} * (0.5 + 0.5 * mov));
      s.f *= k * mix(1.0, 0.5 + 0.5 * mov, m9); s.g *= k;
      s.w *= mix(1.0, 1.0 - m9 * (1.0 - saturate(bk * 2.0)), ${f(cfg.wet)});
    } }`,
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
  let undoC = () => {};
  const C = sg.collar,
    F = sg.R?.outfalls;
  if (cfg.collar && C?.draw && Array.isArray(F)) {
    const T2 = F.filter((o) => !o.landed && o.table),
      runs = [];
    T2.forEach((o, i) => {
      if (within(o.x - o.dz * o.mid, o.z + o.dx * o.mid)) {
        n++;
        return;
      }
      const l = runs[runs.length - 1];
      if (l && l[0] + l[1] === i) l[1]++;
      else runs.push([i, 1]);
    });
    const d0 = C.draw;
    C.draw = function (p) {
      if (!isOn()) return d0.call(this, p);
      if (!runs.length) return;
      return d0.call(this, {
        setPipeline: (x) => p.setPipeline(x),
        setBindGroup: (...a) => p.setBindGroup(...a),
        draw: (v, k, ...a) => {
          if (k !== T2.length) return p.draw(v, k, ...a);
          for (const [i, m] of runs) p.draw(v, m, 0, i);
        },
      });
    };
    undoC = () => {
      C.draw = d0;
    };
  }
  return {
    count: n,
    grid: swap.some((s) => s[1] === 'pSt'),
    undo: () => {
      sg.prepare = orig;
      undoC();
      buf?.destroy();
    },
  };
}

import { pierSurgeState as __pierSurge } from '../hooks.js';
