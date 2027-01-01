const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  mix = (a, b, t) => a + (b - a) * t;
const CHUNK = 64,
  BCHUNK = 32,
  WCAP = 512;

export function hu(x) {
  let v = (Math.imul(x, 747796405) + 2891336453) >>> 0;
  v = Math.imul((v >>> ((v >>> 28) + 4)) ^ v, 277803737) >>> 0;
  return ((v >>> 22) ^ v) >>> 0;
}
const hash = (x) => hu(x >>> 0) / 4294967296;

function frustum(c, aspect, grow) {
  const P = c.position;
  let f = [c.target[0] - P[0], c.target[1] - P[1], c.target[2] - P[2]];
  const l = Math.hypot(f[0], f[1], f[2]) || 1;
  f = f.map((x) => x / l);
  const rl = Math.hypot(f[0], f[2]) || 1,
    r = [-f[2] / rl, 0, f[0] / rl],
    u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const ty = Math.tan(((c.fovY || 45) * Math.PI) / 360) * grow;
  return { P, f, r, u, ty, tx: ty * aspect };
}
function inside(F, x, y, z, R, k) {
  const a = x - F.P[0],
    b = y - F.P[1],
    c = z - F.P[2],
    d = a * F.f[0] + b * F.f[1] + c * F.f[2];
  if (d < -R) return false;
  return (
    Math.abs(a * F.r[0] + b * F.r[1] + c * F.r[2]) <= d * F.tx + R * k &&
    Math.abs(a * F.u[0] + b * F.u[1] + c * F.u[2]) <= d * F.ty + R * k
  );
}

const seen = (Fs, x, y, z, R, k) => {
  let b = 0;
  for (let i = 0; i < Fs.length; i++) if (inside(Fs[i], x, y, z, R, k)) b |= 1 << i;
  return b;
};

export function shotCams(shot, camera, n = 8) {
  const out = [shot.from, shot.mid, shot.to].filter((c) => c && c.position && c.target);
  if (camera && shot.t1 > shot.t0)
    for (let i = 1; i < n; i++) {
      const c = camera(shot.t0 + ((shot.t1 - shot.t0) * i) / n);
      if (c && c.position && c.target && (c.shotIndex === undefined || c.shotIndex === shot.index)) out.push(c);
    }
  return out;
}

function solve(cost, cap, top = 64) {
  if (cost(1) <= cap) return 1;
  let lo = 1,
    hi = 1.5;
  while (cost(hi) > cap && hi < top) {
    lo = hi;
    hi *= 1.5;
  }
  for (let i = 0; i < 12; i++) {
    const m = (lo + hi) / 2;
    if (cost(m) > cap) lo = m;
    else hi = m;
  }
  return hi;
}

export function planShot(W, cfg, shot, cams, aspect, bias = 1) {
  const { TD, N, models, libs, IN, INu, PR, PRu, stride } = W;
  const eye = shot.lodEye || shot.mid.position,
    ty = Math.tan(((shot.mid.fovY || 45) * Math.PI) / 360);
  const ppu = (1080 / (2 * ty)) * bias;
  const Fs = cams.slice(0, 24).map((c) => frustum(c, aspect, 1.06)),
    acc = new Float64Array(Fs.length);
  const add = (mask, c) => {
    for (let i = 0; i < acc.length; i++) if (mask & (1 << i)) acc[i] += c;
  };
  const worst = () => {
    let m = 0;
    for (let i = 0; i < acc.length; i++) m = Math.max(m, acc[i]);
    acc.fill(0);
    return m;
  };
  const data = new Float32Array(Math.max(1, W.cap) * 4);
  const cut = cfg.farPx * (cfg.holdCut ?? 0.9),
    cutP = Math.min(cfg.heroPx ?? cfg.farPx, cfg.farPx) * (cfg.holdCut ?? 0.9);
  const keepOf = (m, px, prio) => {
    const q = (px / cfg.fullPx) * mix(1, 1.8, prio);
    return clamp(q * q * clamp(1200 / Math.max(m.count, 1), 0.6, 2.5), 0.25, 1);
  };
  const cand = [];
  for (let i = 0; i < N; i++) {
    const o = i * 16,
      s = TD[o + 3],
      mi = TD[o + 7] | 0,
      m = models[mi],
      h = m.H * s,
      w = TD[o + 6];
    const x = TD[o],
      y = TD[o + 1] + h * 0.5,
      z = TD[o + 2],
      R = Math.max(h * 0.55, m.R * s * w) + 0.5;
    const d = Math.max(Math.hypot(x - eye[0], y - eye[1], z - eye[2]), 0.5),
      px = (Math.max(h, m.cr * s * 2) / d) * ppu;
    const rear = !!(cfg.close && W.close && W.close[i] === shot.name + '+'),
      cl = rear || !!(cfg.close && W.close && W.close[i] && W.close[i] === shot.name);
    if (!cl && px < ((TD[o + 8] | 0) >> 2 ? cutP : cut)) continue;
    if (W.tier && W.tier[i] === 1) continue;
    const mask = seen(Fs, x, y, z, R + 1, 1.3);
    if (!mask) continue;
    const prio = (TD[o + 8] | 0) >> 2 ? 1 : 0;
    const fine = !!(m.v?.fine && cfg.bundles);
    const e = {
      i,
      m,
      mi,
      d,
      px,
      prio: cl ? 1 : prio,
      mask,
      fine,
      cl,
      rear,
      k: fine ? 1 : cl ? (rear ? (cfg.closeRear ?? 1) : cfg.closeTufts) : keepOf(m, px, prio),
      lod: fine || ((d - m.cr) * 1150) / ppu < cfg.woodDist ? 0 : 1,
    };
    cand.push(e);
  }
  const keepAt = (e, over) =>
    e.fine ? 1 : e.cl ? Math.fround(e.k) : Math.fround(Math.max(e.k / Math.pow(over, e.prio ? 0.2 : 0.6), 0.15));
  const tuftsAt = (e, over) => Math.min(e.m.count, Math.ceil(e.m.count * keepAt(e, over)));
  const chunksAt = (e, over) => Math.ceil(tuftsAt(e, over) / CHUNK);
  const capC = Math.min(
    Math.floor(cfg.maxChunks * 0.95),
    Math.floor(((cfg.holdCards ?? cfg.cardBudget ?? 1e9) * 1.2) / CHUNK),
  );
  const wood = new Uint16Array(models.length * 2);
  const over = solve((q) => {
    wood.fill(0);
    acc.fill(0);
    const lim = Math.sqrt(q);
    for (const e of cand)
      if (e.px >= (e.prio ? cutP : cut) * lim) {
        add(e.mask, chunksAt(e, q));
        if (++wood[e.mi * 2 + e.lod] > WCAP) return Infinity;
      }
    return worst();
  }, capC);
  cand.sort((a, b) => b.prio - a.prio || b.px - a.px || a.i - b.i);
  wood.fill(0);
  acc.fill(0);
  const near = [];
  for (const e of cand) {
    if (!e.cl && e.px < (e.prio ? cutP : cut) * Math.sqrt(over)) continue;
    const c = chunksAt(e, over),
      wi = e.mi * 2 + e.lod;
    if (wood[wi] >= WCAP || acc.some((u, j) => e.mask & (1 << j) && u + c > cfg.maxChunks)) continue;
    add(e.mask, c);
    wood[wi]++;
    e.n = tuftsAt(e, over);
    data.set([keepAt(e, over), e.n, e.cl ? (e.rear ? 3 : 2) : 1, e.lod], e.i * 4);
    near.push(e);
  }
  const used = worst();
  const fineLim = (nd) => cfg.blade * (nd ? 0.85 : 1);
  const geoLim = (nd, prio, ov, fo) =>
    nd
      ? fineLim(true) / fo
      : (cfg.sprig * mix(1, cfg.heroReach, prio)) / mix(Math.pow(ov, 0.7), 1 + (ov - 1) * 0.3, prio);
  const geoKeep = (mpp, ov) => clamp(Math.pow(0.012 / Math.max(mpp, 1e-4), 1.1), 0.55, 1) / Math.sqrt(ov);
  const G = [];
  for (const e of near) {
    const nd = !!libs[e.m.lib].needle && !e.fine,
      reach = (e.fine ? cfg.bundles : e.cl ? cfg.close : geoLim(nd, e.prio, 1, 1)) * 1.25 * ppu,
      o = e.i * 16,
      s = TD[o + 3],
      w = TD[o + 6];
    if (e.d - (e.m.R * w + e.m.H * 0.6) * s > reach) {
      data[e.i * 4 + 2] = 0;
      continue;
    }
    const cs = TD[o + 4],
      sn = TD[o + 5],
      lx = TD[o + 12],
      lz = TD[o + 13];
    const list = [];
    for (let k = 0; k < e.n; k++) {
      const ti = e.m.first + k,
        q = ti * stride,
        X = IN[q],
        Y = IN[q + 1],
        Z = IN[q + 2],
        ly = Math.max(Y, 0);
      const px = TD[o] + ((cs * X - sn * Z) * w + lx * ly) * s,
        py = TD[o + 1] + Y * s,
        pz = TD[o + 2] + ((sn * X + cs * Z) * w + lz * ly) * s;
      const d = Math.hypot(px - eye[0], py - eye[1], pz - eye[2]);
      if (d > reach) continue;
      const p = INu[q + 11] * 12,
        rad = PR[p] * IN[q + 3] * s;
      const mk = seen(Fs, px, py, pz, rad + 0.3, 1.5);
      if (!mk) continue;
      list.push(d / ppu, 0.75 + 0.5 * hash(Math.imul(ti, 31) + Math.imul(e.i, 7919)), PRu[p + 5], PRu[p + 9], mk);
    }
    if (list.length) G.push({ nd, prio: e.prio, list, fine: e.fine, cl: e.cl });
  }
  const nch = (cnt, keep) => Math.ceil(Math.max(1, Math.floor(cnt * clamp(keep, 0.05, 1))) / BCHUNK);
  const count = (ov, fo, blades) => {
    acc.fill(0);
    for (const g of G) {
      if (g.nd && !blades) continue;
      if (g.cl) {
        if (!blades)
          for (let j = 0; j < g.list.length; j += 5)
            if (g.list[j] < cfg.close) add(g.list[j + 4], nch(g.list[j + 3], cfg.closeKeep / Math.sqrt(ov)));
        continue;
      }
      if (g.fine) {
        if (!blades)
          for (let j = 0; j < g.list.length; j += 5)
            if (g.list[j] < cfg.bundles) add(g.list[j + 4], nch(g.list[j + 3], cfg.bundleKeep ?? 1));
        continue;
      }
      const lim = geoLim(g.nd, g.prio, ov, fo),
        fine = fineLim(g.nd) / fo,
        L = g.list,
        full = g.nd ? 0.25 : 0.5;
      for (let j = 0; j < L.length; j += 5) {
        const mpp = L[j],
          jit = L[j + 1];
        if (mpp >= lim * jit) continue;
        const isFine = g.nd || mpp < fine * jit;
        if (isFine !== blades) continue;
        const q = mpp / fine;
        add(
          L[j + 4],
          isFine
            ? nch(L[j + 2], (clamp((full * full) / Math.max(q * q, 1e-4), g.nd ? 0.12 : 0.35, 1) * cfg.bladeScale) / fo)
            : nch(L[j + 3], geoKeep(mpp, ov) * cfg.bladeScale),
        );
      }
    }
    return worst();
  };
  const capB = Math.floor(cfg.maxBladeChunks * 0.93),
    capS = Math.floor(Math.min(cfg.maxSprigChunks * 0.93, cfg.holdSprigs ?? 1e9));
  const fineOver = solve((q) => count(1, q, true), capB);
  const gOver = solve((q) => count(q, fineOver, false), capS);
  let b = count(gOver, fineOver, true),
    sp = count(gOver, fineOver, false);
  if (b > capB || sp > capS) {
    for (const e of near) data[e.i * 4 + 2] = 0;
    b = sp = 0;
  }
  return {
    data,
    over: gOver,
    fineOver,
    stats: {
      shot: shot.name,
      near: near.length,
      chunks: used,
      over: +over.toFixed(2),
      geoOver: +gOver.toFixed(2),
      fineOver: +fineOver.toFixed(2),
      bladeChunks: b,
      sprigChunks: sp,
    },
  };
}
