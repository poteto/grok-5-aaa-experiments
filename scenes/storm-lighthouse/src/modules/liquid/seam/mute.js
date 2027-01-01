const wrap = (t) => ((t % 24) + 24) % 24;
const rel = (t, t0) => wrap(t - t0 + 12) - 12;

const guarded = (meta, x, z) => !!meta.guard && sdBox(meta.guard, x, z) > -4 && sdBox(meta.rect, x, z) < 0;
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
    if (d < merit) {
      merit = d;
      best = { at: [x, z], t };
    }
  };
  for (const g of sp?.plan?.greats || []) if (!g.outer) consider(g.F.loop.x[g.i], g.F.loop.z[g.i], g.t);
  if (!best) for (const e of ctx.services?.impacts || []) consider(e.pos[0], e.pos[2], e.t + (e.delay || 0));
  return best || { at: [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2], t: t0 + 1.5 };
}

export function muteSpray(ctx, meta, strike, cfg, isOn) {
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
    big > cfg.big &&
    !guarded(meta, x, z);
  const local = (x, z, t) => {
    const a = rel(t, t0);
    return cfg.small && a > -9 && a < span && sdBox(r, x, z) > -cfg.pad && !guarded(meta, x, z);
  };
  const drop = new Uint8Array(G.count);
  let n = 0;
  for (const c of G.chunks)
    for (let g = c.g0; g < c.g1; g++) {
      if (drop[g]) continue;
      const o = g * 32,
        x = D[o],
        z = D[o + 2];
      const hit = c.always
        ? cfg.collar && sdBox(r, x, z) > 0
        : muted(x, z, c.tRef + D[o + 3], D[o + 16]) || local(x, z, c.tRef + D[o + 3]);
      if (hit) {
        drop[g] = 1;
        n++;
      }
    }
  const list = new Uint32Array(G.list.length);
  let w = 0;
  const copy = (a, b) => {
    const s = w;
    for (let i = a; i < b; i++) if (!drop[G.list[i] >>> 14]) list[w++] = G.list[i];
    return [s, w];
  };
  const chunks = [];
  for (const c of G.chunks) {
    const [h0, h1] = copy(c.h0, c.h1),
      [m0, m1] = copy(c.m0, c.m1),
      [l0, l1] = copy(c.l0, c.l1);
    const k = h1 - h0 + m1 - m0 + l1 - l0;
    if (k) chunks.push({ ...c, h0, h1, m0, m1, l0, l1, n: k });
  }
  const mine = { ...G, list, chunks };
  const greats = sp.plan?.greats,
    kept = greats?.filter((g) => !muted(g.F.loop.x[g.i], g.F.loop.z[g.i], g.t, 1));
  const orig = sp.drawVolume;
  sp.drawVolume = function (enc, fr, e) {
    if (!isOn()) return orig.call(this, enc, fr, e);
    const g0 = this.G,
      p0 = this.plan?.greats;
    this.G = mine;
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

export async function muteSurge(ctx, meta, strike, cfg, isOn, back) {
  const sg = ctx.services?.surge || ctx.module?.('surge');
  if (!sg?.ready || !sg.prepare) return null;
  const r = meta.rect;
  if (!(cfg.back > 0) && !(cfg.falls > 0)) back = null;
  const inside = (x, z) =>
    (sdBox(r, x, z) > -cfg.pad || Math.hypot(x - strike.at[0], z - strike.at[1]) < cfg.r) && !guarded(meta, x, z);
  const within = (x, z) => sdBox(r, x, z) > -(cfg.edge || 0) && !guarded(meta, x, z);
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
  const T = sg.liquidSeam || sg.reachSurge || (await surgeState(sg));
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
        .replace(head, (m) => noise + m)
        .replace(
          a1,
          `${a1}
  { let q = ORG + (vec2f(g.xy) + 0.5) * CELL; let lo = vec2f(${f(r[0])}, ${f(r[1])}); let hi = vec2f(${f(r[2])}, ${f(r[3])});
    let e = max(lo - q, q - hi); let d = length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0);
    let wob = 3.0 * sin(q.x * 0.31 + q.y * 0.23) + 1.5 * sin(q.y * 0.7 - q.x * 0.5);
    let near = d + wob * 0.6;
    var m9 = ${f(cfg.grid)} * (1.0 - smoothstep(${f(-4 + (cfg.edge || 0))}, ${f(1 + (cfg.edge || 0))}, near));
${meta.guard ? `    { let ge = max(vec2f(${f(meta.guard[0])}, ${f(meta.guard[1])}) - q, q - vec2f(${f(meta.guard[2])}, ${f(meta.guard[3])})); m9 *= 1.0 - (1.0 - smoothstep(0.0, 6.0, max(ge.x, ge.y))) * smoothstep(-1.0, 2.0, d); }` : ''}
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
  return {
    count: n,
    grid: swap.some((s) => s[1] === 'pSt'),
    undo: () => {
      sg.prepare = orig;
      buf?.destroy();
    },
  };
}

async function surgeState(sg) {
  try {
    const S = await import('../../../station/surge/shaders.js');
    if (!S.UBI || !S.STATE || !sg.D || !sg.V || !sg.kit?.layout) return null;
    return {
      layout: sg.kit.layout(['u', 'r', 'r', 's2', 's2'], GPUShaderStage.COMPUTE),
      code: S.UBI(sg.D, sg.V) + S.STATE,
    };
  } catch {
    return null;
  }
}

export function muteSurf(ctx, meta, cfg, isOn) {
  const sf = ctx.services?.surf || ctx.module?.('surf');
  const A = sf?.shore?.list;
  if (!sf?.updateStates || !A?.length || !(cfg.film > 0)) return null;
  const k = Float32Array.from(A, (s) => {
    const d = sdBox(meta.rect, s.x, s.z);
    return guarded(meta, s.x, s.z) ? 0 : cfg.film * Math.min(1, Math.max(0, (d + 2) / 8));
  });
  const n = k.reduce((a, v) => a + (v > 0 ? 1 : 0), 0);
  if (!n) return null;
  const orig = sf.updateStates,
    own = Object.hasOwn(sf, 'updateStates');
  const wrapped = function (t, ...rest) {
    const out = orig.call(this, t, ...rest);
    const S = this.states;
    if (S && isOn())
      for (let i = 0; i < k.length; i++)
        if (k[i] > 0) {
          const m = 1 - k[i],
            o = i * 8;
          S[o + 1] *= m;
          S[o + 5] *= m;
          S[o + 6] *= m;
        }
    return out;
  };
  sf.updateStates = wrapped;
  return {
    count: n,
    undo: () => {
      if (sf.updateStates === wrapped) {
        if (own) sf.updateStates = orig;
        else delete sf.updateStates;
      }
    },
  };
}
