//
import * as TL from '../../../world/timeline.js';
import { CANVAS_WGSL, clothWGSL, PER_PANEL as R } from './wgsl.js';
export const CLOTH_VERSION = 1;
/*                                                                                          */
export const canvasWGSL = () => CANVAS_WGSL;

const HZ = 30,
  HEAD = 4,
  MAXF = 3e6; //
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const param = (ctx, k, d) => {
  const v = ctx.param ? +ctx.param(k, d) : d;
  return Number.isFinite(v) ? v : d;
};
const ID = { position: [0, 0, 0], quaternion: [0, 0, 0, 1] };
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
//
function rows(P, o = new Float32Array(12)) {
  if (!P) P = ID;
  if (P.quaternion) {
    const [x, y, z, w] = P.quaternion,
      p = P.position;
    o[0] = 1 - 2 * (y * y + z * z);
    o[1] = 2 * (x * y - z * w);
    o[2] = 2 * (x * z + y * w);
    o[3] = p[0];
    o[4] = 2 * (x * y + z * w);
    o[5] = 1 - 2 * (x * x + z * z);
    o[6] = 2 * (y * z - x * w);
    o[7] = p[1];
    o[8] = 2 * (x * z - y * w);
    o[9] = 2 * (y * z + x * w);
    o[10] = 1 - 2 * (x * x + y * y);
    o[11] = p[2];
    return o;
  }
  if (P.length === 16) {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = P[c * 4 + r];
    return o;
  }
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = P[c * 3 + r];
  return o;
}
const toLocal = (m, x, y, z, out, o) => {
  x -= m[3];
  y -= m[7];
  z -= m[11];
  out[o] = m[0] * x + m[4] * y + m[8] * z;
  out[o + 1] = m[1] * x + m[5] * y + m[9] * z;
  out[o + 2] = m[2] * x + m[6] * y + m[10] * z;
};

function sharedWind(ctx) {
  if (ctx.physics?.wind?.velocity) return ctx.physics.wind;
  const W = ctx.physics?.core?.windTable;
  if (W?.length >= 3) return { velocity: [W[0] * W[2], 0, W[1] * W[2]] };
  if (TL.makeWind) {
    const sp = param(ctx, 'physWind', 0);
    return TL.makeWind(ctx.layout?.WIND, sp > 0 ? { speed: sp } : {});
  }
  return { velocity: ctx.layout?.WIND || [0, 0, 0] };
}

//
function freedom(spec, nu, nv, su, sv) {
  const pins = spec.pins,
    free = num(spec.freeCorner),
    pinned = new Uint8Array(nu * nv),
    names = Array.isArray(pins) ? pins.filter((p) => typeof p === 'string') : [];
  if (Array.isArray(pins))
    for (const p of pins)
      if (Array.isArray(p) && p.length) pinned[clamp(p[1] | 0, 0, nv - 1) * nu + clamp(p[0] | 0, 0, nu - 1)] = 1;
  for (let k = 0; k < nv; k++)
    for (let i = 0; i < nu; i++) {
      const on =
        (pins == null && free <= 0 && k === 0) ||
        names.some((e) =>
          e === 'top'
            ? k === 0
            : e === 'bottom'
              ? k === nv - 1
              : e === 'left'
                ? i === 0
                : e === 'right'
                  ? i === nu - 1
                  : e === 'all' && (k === 0 || i === 0 || k === nv - 1 || i === nu - 1),
        ) ||
        (free > 0 && (2 - i / (nu - 1) - k / (nv - 1)) / 2 > free - 1e-9);
      if (on) pinned[k * nu + i] = 1;
    }
  const P = [];
  for (let q = 0; q < nu * nv; q++) if (pinned[q]) P.push(q);
  const d = new Float32Array(nu * nv);
  let mx = 1e-3;
  const step = Math.max(1, P.length >> 8);
  for (let q = 0; q < nu * nv; q++) {
    if (pinned[q]) continue;
    let b = P.length ? 1e9 : 1;
    for (let j = 0; j < P.length; j += step) {
      const p = P[j];
      b = Math.min(
        b,
        Math.hypot((((q % nu) - (p % nu)) * su) / (nu - 1), ((((q / nu) | 0) - ((p / nu) | 0)) * sv) / (nv - 1)),
      );
    }
    d[q] = b;
    mx = Math.max(mx, b);
  }
  for (let q = 0; q < d.length; q++) d[q] /= Math.max(mx, 0.3);
  return d;
}
export function clothGridIndices(w, h) {
  const o = new Uint32Array((w - 1) * (h - 1) * 6);
  let n = 0;
  for (let k = 0; k < h - 1; k++)
    for (let i = 0; i < w - 1; i++) {
      const a = k * w + i,
        b = a + 1,
        c = a + w,
        d = c + 1;
      if ((i + k) % 2) o.set([a, b, c, b, d, c], n);
      else o.set([a, b, d, a, d, c], n);
      n += 6;
    }
  return o;
}

/*                                                                                                   */
export function getCloth(ctx, opts) {
  return (ctx[opts?.cpuOnly ? '__clothCpu' : '__cloth'] ??= createCloth(ctx, opts));
}

/* 
                                                                                                       
                                                                                                                                                                                    
                                                                     
 */
export function createCloth(ctx, opts = {}) {
  const P = ctx.baking ? null : ctx.physics,
    core = P?.core,
    live = !!core;
  const list = live ? P.cloth || core.meta?.cloth || [] : [];
  let src = list.map((c, i) => ({
    c,
    i: c.index ?? i,
    name: c.name ?? `cloth${i}`,
    spec: c.spec || P.desc?.cloth?.[i] || {},
  }));
  if (opts.only) src = src.filter((s) => opts.only.includes(s.i) || opts.only.includes(s.name));
  const nvh = live ? Math.max(1, core.meta?.vehicles?.length || 0) : 1;
  const dur = live ? num(core.meta?.duration, num(P.desc?.duration, TL.DURATION || 35)) : 0;
  const stride = Math.max(
      1,
      src.reduce((a, s) => a + s.c.nu * s.c.nv, 0),
    ),
    keys = src.length ? Math.floor(dur * HZ + 1e-6) + 1 : 1;
  //
  const cap = stride * 4 * keys <= num(opts.maxKeyFloats, MAXF) ? keys : Math.min(keys, 64),
    full = cap === keys;
  const pr = HEAD,
    vr = pr + Math.max(1, src.length) * R,
    kr = vr + nvh * R;
  const D = new Float32Array((kr + cap * stride) * 4);
  D.set([0, 0, src.length, nvh, pr, vr, kr, stride], 0);
  D[11] = opts.smooth === 'linear' ? 0 : 1;
  D[9] = HZ;
  let first = 0;
  const cpuOnly = !!opts.cpuOnly,
    sub0 = clamp(Math.round(opts.subdivide ?? (cpuOnly ? 1 : 3)), 1, 8);
  const panels = src.map((s, n) => {
    const { nu, nv } = s.c,
      sp = s.spec,
      carrier = num(s.c.carrier, -1),
      U = sp.u || [-1, 0, 0],
      V = sp.v || [0, -1, 0],
      O = sp.origin || [0, 0, 0];
    const su = Math.hypot(...U) || 1,
      sv = Math.hypot(...V) || 1,
      sub = clamp(Math.round(sp.subdivide ?? sub0), 1, 8),
      w = (nu - 1) * sub + 1,
      h = (nv - 1) * sub + 1;
    const p = {
      index: n,
      source: s.i,
      name: s.name,
      carrier,
      nu,
      nv,
      subdivide: sub,
      width: w,
      height: h,
      count: w * h,
      vertexCount: (w - 1) * (h - 1) * 6,
      spec: sp,
      first,
      from: s.c.first,
      indices: clothGridIndices(w, h),
    };
    first += nu * nv;
    p.free = freedom(sp, nu, nv, su, sv);
    const r = (pr + n * R) * 4;
    p.r = r;
    D.set([nu, nv, sub, p.first], r);
    const N0 = unit([U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]);
    if (sp.back) {
      const b = unit(sp.back);
      D.set([...b, b[0] * O[0] + b[1] * O[1] + b[2] * O[2] - num(sp.backGap, 0.01) + num(opts.clearance)], r + 4);
    } else D.set([0, 0, 0, -1e9], r + 4);
    D.set([su, sv, num(opts.flutter, 0.008), 0], r + 8);
    //
    const air = carrier >= 0 ? [-1, 0, 0] : sharedWind(ctx).velocity;
    let fu = (air[0] * U[0] + air[1] * U[1] + air[2] * U[2]) / su,
      fv = (air[0] * V[0] + air[1] * V[1] + air[2] * V[2]) / sv,
      fl = Math.hypot(fu, fv);
    if (fl < 0.2 * (Math.hypot(...air) || 1)) {
      fu = 1;
      fv = 0.3;
      fl = Math.hypot(fu, fv);
    }
    D.set([fu / fl, fv / fl, 0, 0], r + 60);
    p.normal = N0;
    return p;
  });
  const m = new Float64Array(12);
  const corePose = (i, t) => core.bodyAt(i, clamp(t, -num(P.preroll ?? P.desc?.train?.preroll), dur));
  function grab(k, slot) {
    const t = k / HZ;
    core.evaluate(t, P.MASK?.cloth ?? 128);
    const Q = core.out.cloth;
    for (const p of panels) {
      rows(p.carrier >= 0 ? corePose(p.carrier, t) : ID, m);
      for (let q = 0; q < p.nu * p.nv; q++) {
        const a = (p.from + q) * 8,
          o = (kr + slot * stride + p.first + q) * 4;
        toLocal(m, Q[a], Q[a + 1], Q[a + 2], D, o);
        D[o + 3] = p.free[q];
      }
    }
  }
  const restore = () => {
    if (live && core.evaluate && core.out) core.evaluate(Number.isFinite(P.t) && P.t >= 0 ? P.t : 0);
  };
  //
  const relax = clamp(num(opts.relax, 0.5), 0, 1),
    passes = relax > 0 ? 2 : 0,
    tmp = new Float32Array(stride * 4);
  function soften(p, o) {
    const { nu, nv } = p,
      px = D[p.r + 4],
      py = D[p.r + 5],
      pz = D[p.r + 6],
      pw = D[p.r + 7],
      lam = 0.5 * relax;
    for (let it = 0; it < passes; it++) {
      for (let j = 0, L = nu * nv * 4; j < L; j++) tmp[j] = D[o + j];
      const S = 4 * nu;
      for (let k = 0; k < nv; k++)
        for (let i = 0; i < nu; i++) {
          const q = k * nu + i;
          if (p.free[q] === 0) continue;
          const eu = i === 0 || i === nu - 1,
            ev = k === 0 || k === nv - 1;
          if (eu && ev) continue; //
          const a = q * 4;
          for (let c = 0; c < 3; c++) {
            const b = a + c,
              m2 = ev
                ? 0.5 * (tmp[b - 4] + tmp[b + 4])
                : eu
                  ? 0.5 * (tmp[b - S] + tmp[b + S])
                  : 0.25 * (tmp[b - 4] + tmp[b + 4] + tmp[b - S] + tmp[b + S]);
            D[o + b] = tmp[b] + (m2 - tmp[b]) * lam;
          }
          const w = o + a,
            d = px * D[w] + py * D[w + 1] + pz * D[w + 2] - pw;
          if (d < 0) {
            D[w] -= px * d;
            D[w + 1] -= py * d;
            D[w + 2] -= pz * d;
          }
        }
    }
  }
  let k0 = 0;
  const fill = (from) => {
    k0 = clamp(from, 0, keys - cap);
    for (let j = 0; j < cap; j++) {
      grab(k0 + j, j);
      if (relax > 0) for (const p of panels) soften(p, (kr + j * stride + p.first) * 4);
    }
    D[8] = k0;
    D[10] = cap;
    restore();
  };
  const t0 = performance.now();
  if (panels.length) fill(0);
  else {
    D[8] = 0;
    D[10] = 1;
  }
  //
  const sh = 20,
    ns = Math.ceil(dur * sh) + 2,
    spd = new Float32Array(ns),
    acc = new Float32Array(ns),
    sst = new Float32Array(ns);
  if (live && core.meta?.vehicles?.length)
    for (let i = 0; i < ns; i++) {
      const q = core.trainAt(Math.min(dur, i / sh));
      spd[i] = num(q.speed);
      acc[i] = num(q.accel);
      sst[i] = num(q.s);
    }
  const samp = (A, t) => {
    const x = clamp(t * sh, 0, ns - 1.001),
      i = x | 0;
    return A[i] + (A[i + 1] - A[i]) * (x - i);
  };
  const wind = live ? sharedWind(ctx) : { velocity: [0, 0, 0] };
  let run = 0;
  const trainLen = (P?.desc?.train?.vehicles || []).map((v) => {
    const c = run + num(v.length, 13) / 2;
    run += num(v.length, 13) + num(v.coupling?.gap);
    return c;
  });
  const railLen = num(P?.desc?.track?.railLength, 10.06);
  const rigOf = () => opts.rig || ctx.train?.rig || null;
  const poseAt = (i, t) => {
    if (i < 0) return ID;
    if (opts.pose) return opts.pose(i, t);
    const rg = rigOf();
    if (rg?.pose) return rg.pose(i, t);
    return live && core.meta?.vehicles?.[i] ? corePose(i, t) : ctx.train?.pose?.(i, t) || ID;
  };
  const g0 = num(opts.gain, 1),
    flut0 = num(opts.flutter, 0.008),
    smoothT = D[11] > 0.5;
  let gain = param(ctx, 'cloGain', g0);
  const tmpW = [0, 0, 0];
  /*                                                                          */
  const fh = 10,
    nf = Math.ceil(dur * fh) + 2,
    flow = [];
  if (live)
    for (let i = 0; i < (core.meta?.vehicles?.length || 0); i++) {
      const F = (flow[i] = new Float32Array(nf * 3));
      for (let k = 0; k < nf; k++) {
        const t = Math.min(dur, k / fh);
        rows(corePose(i, t), m);
        const W = wind.atHeight ? wind.atHeight(m[3], m[11], 3, t, tmpW) : wind.velocity;
        for (let c = 0; c < 3; c++) F[k * 3 + c] = m[c] * W[0] + m[4 + c] * W[1] + m[8 + c] * W[2];
      }
    }
  function driveAt(i, t, out = new Float32Array(12), o = 0) {
    if (!live) {
      out.fill(0, o, o + 12);
      return out;
    }
    t = clamp(t, -5, dur);
    const carried = i >= 0 && !!flow[i];
    const v = carried ? samp(spd, t) : 0;
    if (!carried) out.fill(0, o, o + 4);
    else {
      const x = clamp(t * fh, 0, nf - 1.001),
        k = x | 0,
        u = x - k,
        F = flow[i];
      for (let c = 0; c < 3; c++) out[o + c] = F[k * 3 + c] + (F[k * 3 + 3 + c] - F[k * 3 + c]) * u;
      out[o] -= v;
      out[o + 3] = v;
    }
    const rg = rigOf(),
      S = !carried ? null : opts.secondary ? opts.secondary(i, t) : rg?.secondaryAt?.(i, t);
    if (S) {
      out[o + 4] = num(S.swingX);
      out[o + 5] = num(S.swingZ);
      out[o + 6] = num(S.jolt);
      out[o + 7] = num(S.tremor);
      out[o + 8] = num(S.sway);
      out[o + 9] = num(S.roll);
      out[o + 10] = num(S.heave);
    } else if (carried) {
      //
      const s = samp(sst, t) - num(trainLen[i]),
        r = clamp(Math.abs(v) / 8, 0, 1.5),
        vs = Math.max(Math.abs(v), 1),
        j = (x) => Math.exp(-(((x % railLen) + railLen) % railLen) / vs / 0.25);
      out[o + 4] = -0.001 * v * v - 0.15 * samp(acc, t - 0.3);
      out[o + 5] = 0.07 * r * Math.sin(t * 5.1 + i * 1.7) * Math.sin(t * 1.3 + i);
      out[o + 6] = 0.05 * r + 0.3 * r * Math.max(j(s + 4), 0.8 * j(s - 4));
      out[o + 7] = 0.18 * r;
      out[o + 8] = 0.004 * r * Math.sin(t * 6.3 + i);
      out[o + 9] = 0.004 * r * Math.sin(t * 5.0 + i * 2);
      out[o + 10] = 0.003 * r * (0.3 - j(s + 4));
    } else {
      out.fill(0, o + 4, o + 11);
      const W = wind.velocity || [0, 0, 0];
      out[o] = W[0];
      out[o + 1] = W[1];
      out[o + 2] = W[2];
    }
    out[o + 11] = gain;
    return out;
  }
  let buf = null;
  const dev = cpuOnly ? null : ctx.device;
  const ensure = () => {
    if (!buf && dev) {
      buf = dev.createBuffer({ label: 'cloth', size: D.byteLength, usage: 128 | 8, mappedAtCreation: true });
      new Float32Array(buf.getMappedRange()).set(D);
      buf.unmap();
    }
    return buf;
  };
  let lt = NaN,
    lp = NaN,
    lr = null,
    lg = NaN;
  function update(t, fr) {
    gain = param(ctx, 'cloGain', g0);
    if (cpuOnly) return;
    const tp = typeof fr === 'number' ? fr : (fr?.prevT ?? t - (fr?.dt ?? 1 / 60)),
      rg = rigOf();
    if (t === lt && tp === lp && rg === lr && gain === lg) return;
    lt = t;
    lp = tp;
    lr = rg;
    lg = gain;
    D[0] = t;
    D[1] = tp;
    if (!full) {
      const k = Math.floor(clamp(Math.min(t, tp), 0, dur) * HZ);
      if ((k < k0 + 1 && k0 > 0) || (k > k0 + cap - 4 && k0 < keys - cap)) {
        fill(k - 16);
        if (buf) dev.queue.writeBuffer(buf, kr * 16, D, kr * 4, cap * stride * 4);
      }
    }
    for (let w = 0; w < 2; w++)
      for (let i = 0; i < nvh; i++) {
        const T = w ? tp : t,
          o = (vr + i * R) * 4;
        driveAt(i, clamp(T, 0, dur), D, o + 12 * w);
        D.set(rows(live && flow[i] ? poseAt(i, T) : ID, m), o + 24 + 12 * w);
      }
    for (const p of panels)
      for (let w = 0; w < 2; w++) {
        const T = w ? tp : t,
          vo = (vr + p.carrier * R + 6 + 3 * w) * 4;
        if (flow[p.carrier]) D.copyWithin(p.r + 12 + 12 * w, vo, vo + 12);
        else D.set(rows(poseAt(p.carrier, T), m), p.r + 12 + 12 * w);
        if (p.carrier >= 0 && p.carrier < nvh) {
          const d0 = (vr + p.carrier * R + 3 * w) * 4;
          D.copyWithin(p.r + 36 + 12 * w, d0, d0 + 12);
        } else driveAt(-1, T, D, p.r + 36 + 12 * w);
        D[p.r + 10] = num(opts.flutter, 0.008) * gain;
      }
    if (buf) dev.queue.writeBuffer(buf, 0, D, 0, kr * 4);
  }
  /*                                                                                                            */
  const streamed = (p, q, t) => {
    t = clamp(t, 0, dur);
    core.evaluate(t, P.MASK?.cloth ?? 128);
    const Q = core.out.cloth,
      a = (p.from + q) * 8,
      M2 = rows(p.carrier >= 0 ? corePose(p.carrier, t) : ID, new Float64Array(12)),
      o = [0, 0, 0];
    toLocal(M2, Q[a], Q[a + 1], Q[a + 2], o, 0);
    restore();
    return o;
  };
  //
  const KA = new Int32Array(4),
    KW = new Float64Array(4);
  function keyAt(first, t) {
    const ft = clamp(t * HZ - k0, 0, cap - 1),
      k = Math.min(Math.floor(ft), Math.max(cap - 2, 0)),
      u = ft - k;
    for (let j = 0; j < 4; j++) KA[j] = (kr + clamp(k + j - 1, 0, cap - 1) * stride + first) * 4;
    if (smoothT) {
      const u2 = u * u,
        u3 = u2 * u;
      KW[0] = -0.5 * u3 + u2 - 0.5 * u;
      KW[1] = 1.5 * u3 - 2.5 * u2 + 1;
      KW[2] = -1.5 * u3 + 2 * u2 + 0.5 * u;
      KW[3] = 0.5 * u3 - 0.5 * u2;
    } else {
      KW[0] = 0;
      KW[1] = 1 - u;
      KW[2] = u;
      KW[3] = 0;
    }
  }
  const outside = (k) => (k < k0 + 1 && k0 > 0) || (k > k0 + cap - 4 && k0 < keys - cap);
  function localAt(n, q, t) {
    if (!full && outside(Math.floor(clamp(t, 0, dur) * HZ))) return streamed(panels[n], q, t);
    keyAt(panels[n].first + q, t);
    const o = [0, 0, 0];
    for (let j = 0; j < 4; j++) for (let c = 0; c < 3; c++) o[c] += D[KA[j] + c] * KW[j];
    return o;
  }
  const find = (k) =>
    typeof k === 'number' ? panels[k] : typeof k === 'string' ? byName.get(k) : k ? panels[k.index] : undefined;
  const byName = new Map();
  for (const p of panels) if (!byName.has(p.name)) byName.set(p.name, p);
  const G = new Float32Array(stride * 3);
  function flowAt(i, t) {
    //
    if (!(i >= 0 && flow[i])) {
      const W = wind.velocity;
      return live && W ? Math.sqrt(W[0] * W[0] + W[1] * W[1] + W[2] * W[2]) : 0;
    }
    t = clamp(t, -5, dur);
    const x = clamp(t * fh, 0, nf - 1.001),
      k = (x | 0) * 3,
      u = x - (x | 0),
      F = flow[i];
    const a = F[k] + (F[k + 3] - F[k]) * u - samp(spd, t),
      b = F[k + 1] + (F[k + 4] - F[k + 1]) * u,
      c = F[k + 2] + (F[k + 5] - F[k + 2]) * u;
    return Math.sqrt(a * a + b * b + c * c);
  }
  //
  function flutter(p, t, out, amp0) {
    const { nu, nv, r, free } = p,
      N = nu * nv,
      load = amp0 * clamp(flowAt(p.carrier >= 0 && p.carrier < nvh ? p.carrier : -1, t) / 8, 0, 1.5);
    if (!(load > 0)) return;
    const px = D[r + 4],
      py = D[r + 5],
      pz = D[r + 6],
      pw = D[r + 7],
      su = D[r + 8],
      sv = D[r + 9],
      fu = D[r + 60],
      fv = D[r + 61],
      S = nu * 3;
    for (let j = 0; j < N * 3; j++) G[j] = out[j];
    for (let k = 0, o = 0, q = 0; k < nv; k++)
      for (let i = 0; i < nu; i++, q++, o += 3) {
        const fr = free[q];
        if (fr <= 0) continue;
        const a = i > 0 ? o - 3 : o,
          b = i < nu - 1 ? o + 3 : o,
          c = k > 0 ? o - S : o,
          d = k < nv - 1 ? o + S : o;
        const ux = G[b] - G[a],
          uy = G[b + 1] - G[a + 1],
          uz = G[b + 2] - G[a + 2],
          vx = G[d] - G[c],
          vy = G[d + 1] - G[c + 1],
          vz = G[d + 2] - G[c + 2];
        const nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx;
        const mu = (i / (nu - 1)) * su,
          mv = (k / (nv - 1)) * sv,
          mx = mu * fu + mv * fv,
          my = -mu * fv + mv * fu;
        const h =
          ((Math.sin(mx * 8 - t * 26 + 1.3 * Math.sin(my * 4 + t * 3.1)) * 0.7 +
            Math.sin(mx * 12.5 + my * 4.5 - t * 37) * 0.3) *
            load *
            fr *
            fr *
            (0.7 + 0.3 * Math.sin(t * 2.3 + mx))) /
          Math.max(Math.sqrt(nx * nx + ny * ny + nz * nz), 1e-9);
        let x = G[o] + nx * h,
          y = G[o + 1] + ny * h,
          z = G[o + 2] + nz * h;
        const w = px * x + py * y + pz * z - pw;
        if (w < 0) {
          x -= px * w;
          y -= py * w;
          z -= pz * w;
        }
        out[o] = x;
        out[o + 1] = y;
        out[o + 2] = z;
      }
  }
  /* 
                                                                                                                  
                                                                                                                         
                                                                               
   */
  function sample(panel, t, out, flutter_) {
    const p = find(panel);
    if (!p) return out;
    const N = p.nu * p.nv;
    out ??= new Float32Array(N * 3);
    if (!full) {
      const k = Math.floor(clamp(t, 0, dur) * HZ);
      if (outside(k)) {
        fill(k - 16);
        lt = NaN;
        if (buf) dev.queue.writeBuffer(buf, 0, D, 0, (kr + cap * stride) * 4);
      }
    }
    keyAt(p.first, t);
    const a0 = KA[0],
      a1 = KA[1],
      a2 = KA[2],
      a3 = KA[3],
      w0 = KW[0],
      w1 = KW[1],
      w2 = KW[2],
      w3 = KW[3];
    for (let q = 0, o = 0; q < N * 4; q += 4, o += 3) {
      out[o] = D[a0 + q] * w0 + D[a1 + q] * w1 + D[a2 + q] * w2 + D[a3 + q] * w3;
      out[o + 1] = D[a0 + q + 1] * w0 + D[a1 + q + 1] * w1 + D[a2 + q + 1] * w2 + D[a3 + q + 1] * w3;
      out[o + 2] = D[a0 + q + 2] * w0 + D[a1 + q + 2] * w1 + D[a2 + q + 2] * w2 + D[a3 + q + 2] * w3;
    }
    if (flutter_) {
      if (cpuOnly) gain = param(ctx, 'cloGain', g0);
      flutter(p, t, out, (typeof flutter_ === 'number' ? flutter_ : flut0) * gain);
    }
    return out;
  }
  const clean = panels.map((p) => {
    const { r, first: f, from, ...pub } = p;
    return pub;
  }); //
  update(0, -1 / 60);
  ensure();
  return {
    version: CLOTH_VERSION,
    active: live,
    panels: clean,
    panel: (k) => (typeof k === 'string' ? clean.find((p) => p.name === k) || null : clean[k] || null),
    loadMs: performance.now() - t0,
    wgsl: (binding = 0, group = 1) => clothWGSL(binding, group),
    bindings: (binding = 0) =>
      cpuOnly
        ? []
        : [
            {
              binding,
              layout: { visibility: 7, buffer: { type: 'read-only-storage' } },
              resource: { buffer: ensure() },
            },
          ],
    cpuOnly,
    update,
    driveAt: (i, t, out, o) => driveAt(i, t, out, o),
    sample,
    localAt,
    poseAt,
    /*                                        */
    worldAt(n, q, t) {
      const a = localAt(n, q, t),
        M = rows(poseAt(panels[n].carrier, t), new Float64Array(12));
      return [0, 4, 8].map((r) => M[r] * a[0] + M[r + 1] * a[1] + M[r + 2] * a[2] + M[r + 3]);
    },
    dispose() {
      buf?.destroy();
      buf = null;
      if (ctx.__cloth?.update === update) delete ctx.__cloth;
      if (ctx.__clothCpu?.update === update) delete ctx.__clothCpu;
    },
  };
}
