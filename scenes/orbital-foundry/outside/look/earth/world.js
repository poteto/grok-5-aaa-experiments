//
//
import { TILE0, TILE1, GEN, LIGHT, MIP16, GSLOTS } from './gen.js';
import { DRAW, ENV, PROBE, PROBE2, SSLOTS } from './sky.js';
import { D2R, dot, mad, norm, clamp, ss, perp } from '../util.js';

const GAT = Object.fromEntries(GSLOTS.map((n, i) => [n, i * 4])),
  SAT = Object.fromEntries(SSLOTS.map((n, i) => [n, i * 4]));
async function comp(device, code, ep) {
  const m = device.createShaderModule({ code, label: 'earth-' + ep });
  const e = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (e.length) {
    const L = code.split('\n');
    throw new Error(
      ep +
        ': ' +
        e
          .slice(0, 5)
          .map((x) => `${x.lineNum}: ${x.message} | ${L[x.lineNum - 1]}`)
          .join('\n'),
    );
  }
  const p = await device.createComputePipelineAsync({
    label: 'earth-' + ep,
    layout: 'auto',
    compute: { module: m, entryPoint: ep },
  });
  DEV.set(p, device);
  return p;
}
const DEV = new WeakMap();
const group = (device, p, list) =>
  device.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: list.map((resource, binding) => ({ binding, resource })),
  });
const run = (enc, p, list, x, y, z = 1) => {
  const c = enc.beginComputePass({ label: 'earth' });
  c.setPipeline(p);
  c.setBindGroup(0, Array.isArray(list) ? group(DEV.get(p), p, list) : list);
  c.dispatchWorkgroups(Math.ceil(x / 8), Math.ceil(y / 8), z);
  c.end();
};
const USE = () => GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING;
const lv = (t, m) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
const chain = (device, n, format) =>
  device.createTexture({ size: [n, n], format, mipLevelCount: Math.log2(n) + 1, usage: USE() });
function mips(enc, p, t) {
  for (let m = 1; m < t.mipLevelCount; m++) run(enc, p, [lv(t, m - 1), lv(t, m)], t.width >> m, t.width >> m);
}

const SHARED = new WeakMap();
export function prepareWorld(device, mip8, noise, low) {
  DEV.set(mip8, device);
  if (SHARED.has(device)) return SHARED.get(device);
  const p = (async () => {
    const [probe2, probe, t0, t1, gen, light, m16, draw, env] = await Promise.all([
      comp(device, PROBE2, 'probe2'),
      comp(device, PROBE, 'probe'),
      comp(device, TILE0, 'tile0'),
      comp(device, TILE1, 'tile1'),
      comp(device, GEN, 'gen'),
      comp(device, LIGHT, 'light'),
      comp(device, MIP16, 'mip16'),
      comp(device, DRAW, 'sky'),
      comp(device, ENV, 'env'),
    ]);
    const T0 = chain(device, 2048, 'rgba8unorm'),
      T1 = chain(device, 2048, 'rgba8unorm');
    const enc = device.createCommandEncoder();
    run(enc, t0, [lv(T0, 0)], 2048, 2048);
    mips(enc, mip8, T0);
    run(enc, t1, [lv(T1, 0)], 2048, 2048);
    mips(enc, mip8, T1);
    device.queue.submit([enc.finish()]);
    const F = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' };
    return {
      probe2,
      probe,
      gen,
      light,
      m16,
      mip8,
      draw,
      env,
      T0: T0.createView(),
      T1: T1.createView(),
      NT: noise.createView(),
      low,
      rep: device.createSampler({ ...F, addressModeU: 'repeat', addressModeV: 'repeat' }),
      cl: device.createSampler(F),
      aniso: device.createSampler({ ...F, maxAnisotropy: 8 }),
    };
  })();
  SHARED.set(device, p);
  p.catch(() => SHARED.delete(device));
  return p;
}

/*                                                     */
export function virtual(K, G) {
  const alt = K.altitude,
    td = Math.tan(G.dip),
    tt = Math.sqrt((K.radius + alt) ** 2 - K.radius ** 2) / K.radius;
  const t = td + (tt - td) * clamp(K.trueScale ?? 0.6),
    R = alt / (Math.sqrt(1 + t * t) - 1),
    dip = Math.atan(t);
  const md = Math.PI / 2 - G.dip,
    mv = Math.PI / 2 - dip,
    ex = md / mv,
    D = R + alt,
    cc = alt * (2 * R + alt);
  const hit = (d) => {
    const th = -Math.asin(clamp(d[1], -1, 1)) - G.dip;
    if (th <= 0) return null;
    const e = dip + mv * (1 - Math.pow(Math.max(1 - th / md, 0), ex)),
      l = Math.hypot(d[0], d[2]) || 1;
    const v = [(d[0] / l) * Math.cos(e), -Math.sin(e), (d[2] / l) * Math.cos(e)],
      b = D * v[1],
      s = cc / (-b + Math.sqrt(Math.max(b * b - cc, 0)));
    const n = norm([v[0] * s, D + v[1] * s, v[2] * s]),
      r = Math.hypot(n[0], n[2]),
      k = (Math.atan2(r, n[1]) * R) / Math.max(r, 1e-9);
    return { x: n[0] * k, y: n[2] * k, mv: -dot(n, v), t: s };
  };
  return { R, dip, ex, hit, reach: R * dip };
}

const frontAt = (F, x, y) => {
  const dx = x - F.x,
    dy = y - F.y,
    s = (-dx * F.ny + dy * F.nx) / F.len,
    v = (dx * F.nx + dy * F.ny - F.bend * s * s * F.len) / F.w;
  return [v, (1 - ss(0.5, 1.3, Math.abs(s))) * F.k];
};
const deckOf = (v) => ss(0.35, -0.2, v) * ss(-1.8, -0.9, v);
const cellOf = (v, cc = 1) =>
  Math.max(ss(-1.0, -1.6, v) * ss(-3.2, -2.2, v) * 0.75 * cc, ss(-1.6, -2.4, v) * ss(-4.6, -3.2, v) * 0.25);
const preOf = (v) => ss(0.0, 0.4, v) * ss(2.8, 1.0, v);
//
function fieldOf(low, fk, off) {
  if (!low) return () => 0.5;
  const n = low.N,
    o = low.o,
    at = (u, v) => ((Math.floor((v - Math.floor(v)) * n) % n) * n + (Math.floor((u - Math.floor(u)) * n) % n)) * 4;
  return (x, y) => {
    const a = at((x + off[0]) / fk, (y + off[1]) / fk),
      k = (220 * fk) / 4200,
      qx = x + (o[a + 2] - 0.5) * k,
      qy = y + (o[a + 3] - 0.5) * k;
    const b = at(((0.8 * qx - 0.6 * qy + off[1]) / fk) * 4.3, ((0.6 * qx + 0.8 * qy + off[0]) / fk) * 4.3);
    return o[a] * 0.55 + o[b] * 0.45;
  };
}

/*                                                                                                        */
function hullTest(hull, subject) {
  let o, ax, r, x0, x1, at;
  if (hull && hull.o && hull.x && hull.r) {
    o = hull.o;
    ax = norm(hull.x);
    r = hull.r;
    x0 = hull.x0;
    x1 = hull.x1;
    at = hull.at;
  } else {
    const H = (subject || []).filter((p) => p[3] > 0.5);
    if (H.length < 2) return null;
    const a = H[0],
      b = H[H.length - 1],
      d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(...d);
    if (l < 1) return null;
    o = a;
    ax = d.map((v) => v / l);
    r = Math.max(...H.map((p) => p[3]));
    x0 = -2;
    x1 = l + 2;
  }
  return (p, d) => {
    //
    const w = [p[0] - o[0], p[1] - o[1], p[2] - o[2]],
      b = dot(d, ax),
      dd = dot(d, w),
      e = dot(ax, w),
      den = 1 - b * b;
    let s = den > 1e-6 ? (e - b * dd) / den : e;
    s = clamp(s, x0, x1);
    const t = Math.max(0, s * b - dd);
    s = clamp(e + t * b, x0, x1);
    const q = [w[0] + d[0] * t - ax[0] * s, w[1] + d[1] * t - ax[1] * s, w[2] + d[2] * t - ax[2] * s];
    const rr = at ? Math.max(at(s), 0.5) : r;
    return { gap: Math.hypot(...q) - rr, t };
  };
}

/*                                                                                                                             */
export function layout(K, G, V, cams, subject, crewAt, id, hull, low) {
  let hs = (K.seed ?? 1) * 7919;
  for (const ch of String(id)) hs = (hs * 31 + ch.charCodeAt(0)) % 1000003;
  let seed = (hs % 2147483646) + 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5; i++) rnd();
  const S = [],
    test = hullTest(hull, subject);
  const CW = cams.map((_, i) => (i < 2 ? 1 : 0.6)); //
  cams.forEach((B, ci) => {
    const tx = (B.ty * 16) / 9,
      w = CW[ci];
    const crew = crewAt ? crewAt[ci] || [] : (subject || []).filter((p) => p[3] <= 0.5);
    const discs = crew
      .map((p) => {
        const d = [p[0] - B.p[0], p[1] - B.p[1], p[2] - B.p[2]],
          z = dot(d, B.f);
        return z > 0.1 ? [dot(d, B.r) / z / tx, dot(d, B.u) / z / B.ty, p[3] / z / B.ty] : null;
      })
      .filter(Boolean);
    const NX = 28,
      NY = 16;
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const x = ((i + 0.5) / NX) * 2 - 1,
          y = ((j + 0.5) / NY) * 2 - 1;
        const dw = norm(mad(mad(B.f, B.r, x * tx), B.u, y * B.ty));
        const q = V.hit(G.toE(dw));
        if (!q || q.mv < 0.1) continue;
        let near = 0,
          cr = 0;
        if (test) {
          const h = test(B.p, dw);
          if (h.gap < 0 && h.t > 0) continue;
          near = 0.4 * (1 - clamp(h.gap / Math.max(h.t, 0.5) / B.ty / 0.2));
        }
        for (const c of discs) {
          const e = Math.hypot(((x - c[0]) * 16) / 9, y - c[1]) - c[2];
          cr = Math.max(cr, 1 - clamp(e / 0.4));
        }
        S.push({
          ...q,
          sx: x,
          sy: y,
          near: Math.max(near, cr),
          crew: cr,
          w: w * (0.5 + 0.5 * ss(0.12, 0.35, q.mv)),
          ci,
        });
      }
  });
  const L = G.toE(G.L),
    ll = Math.hypot(L[0], L[2]) || 1,
    sun = [L[0] / ll, L[2] / ll];
  let cx = 0,
    cy = -800,
    ext = 600,
    x0 = -800,
    x1 = 800,
    y0 = -1600,
    y1 = 0;
  const staged = S.length > 12;
  const W = S.reduce((a, s) => a + s.w, 0) || 1;
  const avg = (k) => S.reduce((a, s) => a + s[k] * s.w, 0) / W;
  //
  let vext = ext;
  if (staged) {
    cx = avg('x');
    cy = avg('y');
    ext = clamp(Math.sqrt(S.reduce((a, s) => a + ((s.x - cx) ** 2 + (s.y - cy) ** 2) * s.w, 0) / W), 250, 1400);
    const one = S.filter((s) => s.ci === 0).length > 10 ? S.filter((s) => s.ci === 0) : S,
      ow = one.reduce((a, s) => a + s.w, 0);
    const mx = one.reduce((a, s) => a + s.x * s.w, 0) / ow,
      my = one.reduce((a, s) => a + s.y * s.w, 0) / ow;
    vext = clamp(Math.sqrt(one.reduce((a, s) => a + ((s.x - mx) ** 2 + (s.y - my) ** 2) * s.w, 0) / ow), 250, 1200);
    const q = (k, f) => {
      const a = S.map((s) => s[k]).sort((m, n) => m - n);
      return a[Math.floor(f * (a.length - 1))];
    };
    x0 = q('x', 0.02);
    x1 = q('x', 0.98);
    y0 = q('y', 0.02);
    y1 = q('y', 0.98);
  }
  const want = K.compose ?? 0.3,
    sc = K.frontScale ?? 1,
    aim = want * (K.composeK ?? 1),
    lead = K.deckLead,
    cc = K.closedCells * K.cells;
  let best = {
    merit: -1e9,
    off: [rnd() * 5000, rnd() * 5000],
    F: { x: cx + ext, y: cy, nx: -1, ny: 0, w: ext * 0.5, len: ext * 2, bend: 0.2, k: staged ? 1 : 0 },
  };
  if (staged) {
    const step = Math.max(1, Math.floor(S.length / 600)),
      sub = S.filter((_, i) => i % step === 0);
    const NC = cams.length,
      tw = new Float64Array(NC),
      nw = new Float64Array(NC),
      mx0 = new Float64Array(NC),
      my0 = new Float64Array(NC);
    for (const s of sub) {
      tw[s.ci] += s.w;
      nw[s.ci] += s.near * s.w;
      mx0[s.ci] += s.sx * s.w;
      my0[s.ci] += s.sy * s.w;
    }
    const acc = new Float64Array(NC * 8);
    let off, fv;
    const evalF = (F) => {
      acc.fill(0);
      for (let i = 0; i < sub.length; i++) {
        const s = sub[i],
          f = frontAt(F, s.x, s.y),
          d = deckOf(f[0]) * f[1] * K.deck;
        const body = d > 0.02 ? ss(-0.07, 0.14, fv[i] - (0.5 + (0.5 - d) * lead) + 0.015) * ss(0, 0.15, d) : 0;
        const cl = cellOf(f[0], cc) * f[1],
          c0 = Math.max(body, cl),
          c = c0 * s.w,
          o = s.ci * 8;
        acc[o] += c;
        acc[o + 1] += c * c0;
        acc[o + 2] += c * s.near;
        acc[o + 3] += c * s.sx;
        acc[o + 4] += c * s.sy;
        acc[o + 5] += body * s.w;
        acc[o + 6] += (cl + preOf(f[0]) * f[1] * 0.3) * s.w;
        if (c0 < 0.1) acc[o + 7] += s.w;
      }
      let tot = 0,
        wt = 0,
        worst = 1e9,
        mean = 0;
      for (let k = 0; k < NC; k++) {
        if (tw[k] < 4) continue;
        const o = k * 8,
          T = tw[k],
          sum = acc[o],
          m = sum / T,
          sd = Math.sqrt(Math.max(0, acc[o + 1] / T - m * m));
        const o2 = sum > 0 ? Math.hypot(acc[o + 3] / sum - mx0[k] / T, acc[o + 4] / sum - my0[k] / T) : 0;
        let sc1 =
          -8 * Math.abs(m - aim) -
          6 * Math.max(0, aim * 0.7 - m) +
          2 * sd +
          0.6 * Math.min(o2, 0.35) +
          4 * Math.min(acc[o + 5] / T, aim * 0.8) +
          3 * Math.min(acc[o + 6] / T, 0.1) +
          1.0 * Math.min(acc[o + 7] / T, 0.4);
        //
        if (nw[k] > 0.5)
          sc1 -=
            (K.clearSubject ?? 2.5) * (1 - 0.7 * ss(0.25, 0.6, nw[k] / T)) * Math.max(0, acc[o + 2] / nw[k] - m * 0.4);
        tot += sc1 * CW[k];
        wt += CW[k];
        mean += m * CW[k];
        if (k < 2) worst = Math.min(worst, sc1);
      }
      if (!wt) return { merit: 0, mean: 0 };
      let below = 0;
      for (let i = 0; i < 8; i++) {
        const f = frontAt(F, Math.cos(i * 0.785) * 500, Math.sin(i * 0.785) * 500);
        below += (Math.max(deckOf(f[0]), cellOf(f[0], cc)) * f[1]) / 8;
      }
      let merit = tot / wt + (worst < 1e9 ? 0.7 * worst : 0) - 0.5 * Math.max(0, below - 0.35);
      merit += 0.15 * (F.nx * sun[0] + F.ny * sun[1]);
      //
      merit += 0.25 * Math.abs(F.ny);
      return { merit, mean: mean / wt };
    };
    const picks = sub.filter((s) => s.ci < 2),
      P = picks.length > 5 ? picks : sub;
    for (let it = 0; it < 800; it++) {
      if (it % 160 === 0) {
        off = [rnd() * 5000, rnd() * 5000];
        const fo = fieldOf(low, K.fieldKm, off);
        fv = sub.map((s) => fo(s.x, s.y));
      }
      const a = rnd() * Math.PI * 2,
        al = (rnd() - 0.5) * ext;
      const nx = Math.cos(a),
        ny = Math.sin(a),
        pick = P[Math.floor(rnd() * P.length)];
      const F = {
        x: pick.x - ny * al,
        y: pick.y + nx * al,
        nx,
        ny,
        w: clamp(vext * (0.5 + 0.5 * rnd()), 220, 700) * sc,
        len: Math.max(ext, vext) * (1.8 + 1.2 * rnd()),
        bend: (rnd() - 0.5) * 0.8,
        k: 1,
      };
      const r = evalF(F);
      if (r.merit > best.merit) best = { ...r, F, off };
    }
    //
    {
      const fo = fieldOf(low, K.fieldKm, best.off);
      fv = sub.map((s) => fo(s.x, s.y));
    }
    for (let it = 0; it < 150; it++) {
      const b = best.F,
        a = Math.atan2(b.ny, b.nx) + (rnd() - 0.5) * 0.4,
        j = vext * 0.3;
      const F = {
        ...b,
        x: b.x + (rnd() - 0.5) * j,
        y: b.y + (rnd() - 0.5) * j,
        nx: Math.cos(a),
        ny: Math.sin(a),
        w: clamp(b.w * (0.9 + 0.2 * rnd()), 200 * sc, 750 * sc),
      };
      const r = evalF(F);
      if (r.merit > best.merit) best = { ...r, F, off: best.off };
    }
  }
  if (K.front) {
    //
    const [fx, fy, fa, fw] = K.front,
      a = fa * D2R;
    best.F = {
      x: cx + fx * vext,
      y: cy + fy * vext,
      nx: Math.cos(a),
      ny: Math.sin(a),
      w: (fw || 0.7) * vext,
      len: vext * 3,
      bend: K.front[4] ?? 0.2,
      k: 1,
    };
  }
  const F = best.F;
  const a2 = rnd() * 6.283,
    r2 = V.reach * 0.5;
  const F2 = {
    x: Math.cos(a2) * r2,
    y: Math.abs(Math.sin(a2)) * r2 * (cy < 0 ? 1 : -1),
    nx: Math.cos(a2 + 1),
    ny: Math.sin(a2 + 1),
    w: 350,
    len: 1500,
    bend: 0.3,
    k: 0.8,
  };
  //
  const MN = 128,
    span = Math.max(x1 - x0, y1 - y0) * 1.6 + 500,
    ox = (x0 + x1) / 2 - span / 2,
    oy = (y0 + y1) / 2 - span / 2;
  const acc = new Float32Array(MN * MN * 2);
  if (staged)
    for (const s of S) {
      const i = clamp(Math.floor(((s.x - ox) / span) * MN), 0, MN - 1),
        j = clamp(Math.floor(((s.y - oy) / span) * MN), 0, MN - 1),
        k = (j * MN + i) * 2;
      acc[k] = Math.max(acc[k], Math.max(s.crew, s.near * 0.5) * (s.ci ? 0.7 : 1));
      acc[k + 1] = 1;
    }
  const blur = (ch, r, r2) => {
    let A = new Float32Array(MN * MN);
    for (let i = 0; i < MN * MN; i++) A[i] = acc[i * 2 + ch];
    const pass = (src, dx, dy, mx, r) => {
      const o = new Float32Array(MN * MN);
      for (let j = 0; j < MN; j++)
        for (let i = 0; i < MN; i++) {
          let v = 0;
          for (let k = -r; k <= r; k++) {
            const a = clamp(i + k * dx, 0, MN - 1),
              b = clamp(j + k * dy, 0, MN - 1),
              s = src[b * MN + a];
            v = mx ? Math.max(v, s) : v + s / (2 * r + 1);
          }
          o[j * MN + i] = v;
        }
      return o;
    };
    A = pass(pass(A, 1, 0, true, r), 0, 1, true, r);
    A = pass(pass(A, 1, 0, false, r2), 0, 1, false, r2);
    return pass(pass(A, 1, 0, false, r2), 0, 1, false, r2);
  };
  const calm = blur(0, 2, 4),
    seen = blur(1, 9, 6);
  const calmK = 1 - 0.6 * ss(0.2, 0.5, staged ? avg('crew') : 0);
  //
  const cus = [];
  let ci = null,
    cis = -1;
  if (staged) {
    for (let k = 0; k < Math.min(cams.length, 3); k++) {
      let cu = null,
        cs = -1;
      for (const s of S) {
        if (s.ci !== k) continue;
        const f = frontAt(F, s.x, s.y),
          jit = 0.6 + 0.4 * Math.sin(s.x * 0.01 + s.y * 0.013 + hs),
          edge = 1 - 0.5 * ss(0.7, 1, Math.abs(s.sx));
        const sc2 = (1 - s.near) * (f[0] > 0.6 || f[1] < 0.3 ? 1 : 0.15) * jit * edge * (s.mv > 0.2 ? 1 : 0.4);
        if (sc2 > cs) {
          cs = sc2;
          cu = s;
        }
        const sc3 = (1 - s.near * 0.8) * Math.exp(-((f[0] - 0.3) ** 2) * 2) * jit * edge;
        if (sc3 > cis) {
          cis = sc3;
          ci = s;
        }
      }
      if (cu) cus.push(cu);
    }
  }
  const mask = new Uint8Array(MN * MN * 4),
    R2 = vext * vext * 0.4;
  for (let j = 0; j < MN; j++)
    for (let i = 0; i < MN; i++) {
      const k = j * MN + i,
        x = ox + ((i + 0.5) / MN) * span,
        y = oy + ((j + 0.5) / MN) * span;
      const border = ss(0, 12, Math.min(i, j, MN - 1 - i, MN - 1 - j));
      let c = 0;
      for (const u of cus) c = Math.max(c, Math.exp(-((x - u.x) ** 2 + (y - u.y) ** 2) / R2));
      const d = ci ? Math.exp(-((x - ci.x) ** 2 + (y - ci.y) ** 2) / R2) : 0;
      mask[k * 4] = 255 * clamp(calm[k] * 1.2) * calmK * border;
      mask[k * 4 + 1] = 255 * (1 - clamp(seen[k] * 1.5) * border);
      mask[k * 4 + 2] = 255 * c * 0.8 * border;
      mask[k * 4 + 3] = 255 * d * border;
    }
  //
  const near = S.slice()
    .sort((a, b) => a.t - b.t)
    .slice(0, Math.max(1, Math.floor(S.length * 0.6)));
  let n0 = [cx, cy],
    s0 = 1400;
  if (staged) {
    const q = (k, f) => {
      const a = near.map((s) => s[k]).sort((m, n) => m - n);
      return a[Math.floor(f * (a.length - 1))];
    };
    const ax = q('x', 0.02),
      bx = q('x', 0.98),
      ay = q('y', 0.02),
      by = q('y', 0.98);
    n0 = [(ax + bx) / 2, (ay + by) / 2];
    s0 = clamp(Math.max(bx - ax, by - ay) * 1.25 + 100, 500, 2400);
  }
  const s2 = V.reach * 2.1,
    s1 = Math.min(s2, clamp(Math.max(Math.max(x1 - x0, y1 - y0) * 1.3, s0 * 2.2), 1600, V.reach * 1.6));
  const rect = (c, s) => [c[0] - s / 2, c[1] - s / 2, s];
  const wa = Math.atan2(F.nx, -F.ny) + (rnd() - 0.5) * 0.8 + (K.windTurn || 0) * D2R; //
  return {
    F,
    F2,
    sun,
    mask,
    MN,
    staged,
    mrect: [ox, oy, span],
    casc: [rect(n0, s0), rect([(x0 + x1) / 2, (y0 + y1) / 2], s1), rect([0, 0], s2)],
    reach: staged
      ? Math.max(
          vext * 1.3,
          Math.max(...S.filter((s) => s.mv > 0.2).map((s) => Math.hypot(s.x - cx, s.y - cy)), 0) * 0.9,
        )
      : 1500,
    wind: [Math.cos(wa), Math.sin(wa)],
    off: best.off,
    mean: best.mean,
    ext: vext,
    n: S.length,
    c: [cx, cy],
  };
}

/*                                              */
export function duskOf(K, G) {
  const el = G.el / D2R,
    auto = K.duskAuto === false ? 0 : 1 - ss(12, 22, el);
  return clamp(Math.max(+K.dusk || 0, auto));
}

export function buildWorld(device, W, { K, G, cams, subject, crewAt, id, gain, keep, env, envN, hull }) {
  const V = virtual(K, G),
    Lo = layout(K, G, V, cams, subject, crewAt, id, hull, W.low),
    dk = duskOf(K, G);
  const tmp = [],
    T = (x) => (tmp.push(x), x);
  const ubuf = (a, hold = keep) => {
    const b = hold(
      device.createBuffer({ size: a.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
    );
    device.queue.writeBuffer(b, 0, a);
    return { buffer: b };
  };
  const mk = T(
    device.createTexture({
      size: [Lo.MN, Lo.MN],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    }),
  );
  device.queue.writeTexture({ texture: mk }, Lo.mask, { bytesPerRow: Lo.MN * 4 }, [Lo.MN, Lo.MN]);
  const mkv = mk.createView();
  const N0 = Lo.staged ? K.mapSize || 2048 : 512,
    sizes = [N0, N0, Math.min(N0, 1024)];
  const el = Math.max(G.el, 0),
    slope = clamp(Math.tan(el), K.minSlope ?? 0.05, 3);
  const m1 = (a, b) => a + (b - a) * dk,
    mix = (a, b) => a.map((v, i) => v + (b[i] - v) * dk);
  const enc = device.createCommandEncoder();
  const fr = (F) => [
    [F.x, F.y, F.nx, F.ny],
    [F.w, F.len, F.bend, F.k],
  ];
  const cal = {
    buffer: keep(
      device.createBuffer({
        size: 16,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
      }),
    ),
  };
  const genU = (r, N, dk0 = dk) => {
    const m1 = (a, b) => a + (b - a) * dk0;
    const U = new Float32Array(GSLOTS.length * 4),
      set = (k, v) => U.set(v, GAT[k]);
    set('rect', [r[0], r[1], r[2], r[2] / N]);
    set('sun', [Lo.sun[0], Lo.sun[1], dk0 === dk ? slope : Math.max(slope, 0.53), m1(K.depth, K.duskDepth)]);
    set('wind', [Lo.wind[0], Lo.wind[1], K.streetKm, K.cloudScale]);
    set('f0', fr(Lo.F)[0]);
    set('f1', fr(Lo.F)[1]);
    set('f2', fr(Lo.F2)[0]);
    set('f3', fr(Lo.F2)[1]);
    set('amt', [K.cumulus, K.cells, K.cirrusAmt, K.deck]);
    set('amt2', [K.worldDry, clamp(K.calm), K.towers, K.fieldKm]);
    set('mask', [Lo.mrect[0], Lo.mrect[1], 1 / Lo.mrect[2], 0]);
    set('seed', [Lo.off[0], Lo.off[1], K.streets, K.regime || 0]);
    set('lit', [m1(K.shadeFill, K.duskFill), m1(K.reliefK, K.duskRelief), dk0, K.shadowLen]);
    set('more', [K.deckLead, K.cellKm, K.cumulusKm, K.closedCells]);
    set('more2', [K.convection, K.speckle, K.shield, 0]);
    return ubuf(U, T);
  };
  const scratch = (N) => ({
    N,
    g0: T(chain(device, N, 'rgba16float')),
    g1: T(device.createTexture({ size: [N, N], format: 'rgba8unorm', usage: USE() })),
  });
  const bake = (S, ub, a, b) => {
    run(enc, W.gen, [ub, W.rep, W.T0, W.T1, W.cl, mkv, lv(S.g0, 0), S.g1.createView(), W.NT, cal], S.N, S.N);
    mips(enc, W.m16, S.g0);
    run(enc, W.light, [ub, W.cl, S.g0.createView(), S.g1.createView(), lv(a, 0), lv(b, 0)], S.N, S.N);
    mips(enc, W.mip8, a);
    mips(enc, W.mip8, b);
  };
  //
  const mu = Math.max(Math.sin(G.el), 0),
    Ec = mu + (Math.sqrt(mu) * 0.75 - mu) * 0.45;
  //
  const expo = K.meter > 0 ? K.meter / 0.75 : clamp(Ec / 0.55, 0.08, 1.5);
  const U = new Float32Array(SSLOTS.length * 4),
    set = (k, v, w = 0) => {
      U.set(v, SAT[k]);
      if (v.length === 3) U[SAT[k] + 3] = w;
    };
  const B0 = cams[0];
  set('bx', G.bx, K.altitude);
  set('by', G.by, G.R);
  set('bz', G.bz, gain);
  set('sun', G.toE(G.L), G.dip);
  set('sunT', G.toE(G.L0), K.sunDisc);
  set('geo', [V.R, V.dip, V.ex, K.parallax]);
  Lo.casc.forEach((r, i) => set('c' + i, [r[0], r[1], 1 / r[2], Math.log2(sizes[i] / r[2])]));
  const t0 = G.toE(perp([1, 0, 0], G.by));
  set('drift', [0, 0, K.seaShadow, K.cirrusGain]);
  const cl = m1(K.cloudLight, K.duskLight);
  set('sunc', [cl * 0.99, cl, cl * 1.02], m1(K.seaLight, K.duskSea));
  set('ambc', mix(K.skyLight, K.duskSky), m1(K.seaSheen, K.duskSheen));
  set('sea', K.water, K.glint * m1(K.glintGain, K.duskGlint));
  set('sea2', K.water2, K.waterVar);
  set('air', [K.airHaze, K.airExt, K.airLimb, K.airThick]);
  set('airc', K.airColor, K.airGrey);
  set('limb', K.limbTint, K.twilight);
  set('tone', [expo * K.level, K.sat, K.knee, K.debug ? 1 : 0]);
  set('dusk', [dk, K.duskWarmth, m1(0.3, K.terminator), m1(0.6, 1.2)]);
  set('misc', [K.envGain ?? 1, K.glintRough, K.airAbove, K.parallax > 0 ? 1 : 0]);
  set('haze2', [K.aerosol, K.airNear, (K.limbBlend * B0.ty) / 0.4, K.limbBlendK]);
  set('veil', mix(K.airVeilColor, K.duskVeil), K.layered ? K.airVeil : 0);
  set('veil2', [K.airVeilReach * B0.ty * 2, K.cloudCool, K.duskAir, K.duskFloor]);
  //
  const cl0 = Math.hypot(Lo.c[0], Lo.c[1]) || 1,
    ang = cl0 / V.R;
  const nc = [(Lo.c[0] / cl0) * Math.sin(ang), Math.cos(ang), (Lo.c[1] / cl0) * Math.sin(ang)];
  //
  const span = Math.max(Lo.ext / V.R, 0.02);
  set('anchor', [dot(nc, G.toE(G.L)), K.termSpan / span, 0, 0]);
  set('dusk2', [K.duskTops, K.duskForward, K.duskFollow, K.termSpan * 1.3]);
  set('dusk3', K.duskHaze, 0);
  set('dusk4', [Lo.c[0], Lo.c[1], Lo.reach, K.duskAway]);
  set('dusk5', [0, 1, 1, 0]);
  //
  //
  const target = K.fillTarget > 0 && !K.regime ? (K.fillTarget / gain) * (K.meter > 0 ? K.meter / 0.75 : 1) : 0;
  if (target > 0) {
    const PN = 512,
      span = Math.min(V.reach * 1.3, 3600),
      pr = [-span / 2, -span / 2, span];
    const S = scratch(PN),
      a = T(chain(device, PN, 'rgba8unorm')),
      b = T(chain(device, PN, 'rgba8unorm'));
    const P = U.slice();
    //
    P.set([K.cloudLight, K.cloudLight, K.cloudLight, K.seaLight], SAT.sunc);
    P.set([...K.skyLight, K.seaSheen], SAT.ambc);
    P[SAT.dusk] = 0;
    P[SAT.dusk + 2] = 0.3;
    P[SAT.dusk + 3] = 0.6;
    P[SAT.sea + 3] = 0;
    P[SAT.tone] = expo * K.level;
    P.set([...K.airVeilColor, K.layered ? K.airVeil : 0], SAT.veil);
    P.set([1e6, 1e6, 1, 0], SAT.c0);
    P.set([1e6, 1e6, 1, 0], SAT.c1);
    P.set([pr[0], pr[1], 1 / span, Math.log2(PN / span)], SAT.c2);
    P.set([0, 0, target, K.fillPull ?? 1], SAT.anchor);
    const pu = ubuf(P, T),
      gu = genU(pr, PN, dk > 0 ? 0 : dk),
      av = a.createView(),
      bv = b.createView();
    for (let it = 0; it < 5; it++) {
      bake(S, gu, a, b);
      run(enc, W.probe, [pu, W.aniso, av, av, av, bv, bv, bv, cal], 8, 8);
    }
  }
  const A = [],
    B = [],
    scr = {};
  Lo.casc.forEach((r, i) => {
    const N = sizes[i],
      S = (scr[N] ||= scratch(N));
    const a = keep(chain(device, N, 'rgba8unorm')),
      b = keep(chain(device, N, 'rgba8unorm'));
    bake(S, genU(r, N), a, b);
    A.push(a.createView());
    B.push(b.createView());
  });
  const ub = ubuf(U);
  const views = [ub, W.aniso, ...A, ...B];
  //
  let bal = null;
  if (dk > 0 && K.duskBalance > 0) {
    bal = keep(
      device.createBuffer({
        size: 16,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
      }),
    );
    device.queue.writeBuffer(bal, 0, new Float32Array([0, 1, 1, 0]));
    const P = U.slice();
    P[SAT.anchor + 2] = (K.duskBalance / gain) * expo;
    const pu = ubuf(P, T);
    for (let it = 0; it < 5; it++) {
      run(enc, W.probe2, [pu, W.aniso, ...A, ...B, { buffer: bal }], 8, 8);
      enc.copyBufferToBuffer(bal, 0, pu.buffer, SAT.dusk5 * 4, 16);
    }
    enc.copyBufferToBuffer(bal, 0, ub.buffer, SAT.dusk5 * 4, 16);
  }
  if (env)
    run(
      enc,
      W.env,
      [...views, env.createView({ dimension: '2d-array', baseMipLevel: 0, mipLevelCount: 1 })],
      envN,
      envN,
      6,
    );
  //
  {
    const wd = T(device.createTexture({ size: [8, 8], format: 'r32float', usage: GPUTextureUsage.TEXTURE_BINDING }));
    const wo = T(device.createTexture({ size: [8, 8], format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING }));
    const P = U.slice();
    P.set([...B0.r, B0.ty], 0);
    P.set([...B0.u, B0.ty], 4);
    P.set([...B0.f, 0.1], 8);
    P.set([8, 8, 0, 0], 12);
    P[SAT.tone + 3] = 1;
    run(enc, W.draw, [ubuf(P, T), ...views.slice(1), wd.createView(), wo.createView()], 8, 8);
  }
  device.queue.submit([enc.finish()]);
  device.queue.onSubmittedWorkDone().then(() => tmp.forEach((x) => x.destroy()));
  const cache = new WeakMap();
  const savings = {
    bakedClouds: true,
    bakedShadows: true,
    skipHidden: !K.debug,
    cascades: sizes,
    steadyFill: target > 0,
    warmed: true,
  };
  (globalThis.__earthSavings ||= {})[id] = savings;
  return {
    Lo,
    V,
    dusk: dk,
    U,
    savings,
    async calibration(which) {
      const src = which && bal ? bal : cal.buffer;
      const rb = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
        e = device.createCommandEncoder();
      e.copyBufferToBuffer(src, 0, rb, 0, 16);
      device.queue.submit([e.finish()]);
      await rb.mapAsync(1);
      const r = Array.from(new Float32Array(rb.getMappedRange()));
      rb.destroy();
      return r;
    },
    render(enc, f, t) {
      const c = f.camera,
        w = f.width,
        h = f.height,
        ty = c.tanHalfY ?? Math.tan((c.fovY * D2R) / 2),
        Tg = f.targets;
      U.set(c.right, 0);
      U[3] = ty * (c.aspect || w / h);
      U.set(c.up, 4);
      U[7] = ty;
      U.set(c.forward, 8);
      U[11] = (2 * ty) / h;
      U[12] = w;
      U[13] = h;
      U[14] = c.jitter ? (-c.jitter[0] * 2) / w : 0;
      U[15] = c.jitter ? (c.jitter[1] * 2) / h : 0;
      U[SAT.drift] = t0[0] * K.speed * t;
      U[SAT.drift + 1] = t0[2] * K.speed * t;
      device.queue.writeBuffer(ub.buffer, 0, U, 0, SAT.drift + 4);
      let g = cache.get(Tg);
      if (!g) {
        g = group(device, W.draw, [...views, Tg.views.depth, Tg.views.hdr]);
        cache.set(Tg, g);
      }
      run(enc, W.draw, g, w, h);
    },
  };
}
