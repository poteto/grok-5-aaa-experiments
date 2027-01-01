//
import { ss, mix, sat, fbm, vn, rng } from './noise.js';
import { KINDS, K } from './shapes.js';
import { STRIDE } from './place.js';
import { patchAt } from './dress.js';

const VS = 16;

//
function weights(P, e, x, z) {
  const p1 = fbm(x / 9, z / 9, 2, 101),
    p2 = vn(x / 2.5, z / 2.5, 102);
  let burn = P.burnOf(e, x, z, p2);
  const lit = ss(0.15, 0.7, e.lit + e.can * 0.3);
  const grass = ss(-0.75, 0.2, p1 + 0.45 * p2 + 0.15 * (e.moist - 0.4)) * (1 - 0.7 * e.can) * (1 - 0.5 * burn);
  //
  if (P.floor) {
    burn = burn > 0 ? burn * ss(0.32, 0.5, vn(x / 5, z / 5, 140) + 0.5 * vn(x / 1.7, z / 1.7, 141)) : 0;
    return [0, 0, burn * 0.6];
  }
  if (P.turf) {
    burn = burn > 0 ? burn * ss(0.32, 0.5, vn(x / 5, z / 5, 140) + 0.5 * vn(x / 1.7, z / 1.7, 141)) : 0;
    return [0, lit * (1 - 0.6 * burn), burn * 0.85];
  }
  return [P.real ? grass * 0.6 : grass, lit * (1 - 0.6 * burn), burn * (P.real ? 0.85 : 1)];
}

export function buildDrape(ctx, P) {
  const T = ctx.terrain,
    R = [],
    I = [],
    idx = new Map(),
    CH = 32,
    chunks = [],
    E1 = P.E1;
  //
  const occG = new Float32Array(E1 * E1),
    occS = new Float32Array(E1 * E1),
    occH = new Float32Array(E1 * E1),
    shad = new Float32Array(E1 * E1);
  const sun = ctx.layout.SUN_DIR || [0, 1, 0],
    hl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / hl,
    sz = sun[2] / hl,
    len = Math.min(3, hl / Math.max(0.1, sun[1]));
  const splat = (F, x, z, r, a) => {
    const fx = x - P.X0,
      fz = z - P.Z0,
      n = Math.ceil(r);
    for (let j = Math.max(0, Math.floor(fz) - n); j <= Math.min(E1 - 1, Math.ceil(fz) + n); j++)
      for (let i = Math.max(0, Math.floor(fx) - n); i <= Math.min(E1 - 1, Math.ceil(fx) + n); i++) {
        const d = ((i - fx) ** 2 + (j - fz) ** 2) / (r * r);
        if (d < 2) F[j * E1 + i] += a * Math.exp(-1.5 * d);
      }
  };
  const D = P.data;
  for (let i = 0; i < P.n; i++) {
    const o = i * STRIDE,
      k = KINDS[D[o + 7] >> 2],
      x = D[o],
      z = D[o + 2],
      s = D[o + 3];
    if (k.i === K.litter || k.grit || (P.turf && k.mass)) continue;
    if (k.i === K.limb || k.i === K.bole) {
      const c = Math.cos(D[o + 4]),
        q = -Math.sin(D[o + 4]);
      for (let u = -0.4; u <= 0.41; u += 0.2)
        splat(occS, x + c * s * u, z + q * s * u, 0.8, k.i === K.bole ? 0.5 : 0.15);
    } else if (!P.turf && (k.mass || (k.i === K.stone && s > 0.4))) {
      const h = D[o + 5] * (k.i === K.hummock ? 0.35 : k.i === K.heath ? 0.18 : 0.4),
        L2 = h * len;
      if (k.i === K.heath) {
        const c = Math.cos(D[o + 4]),
          q = -Math.sin(D[o + 4]);
        for (const u of [-0.7, 0, 0.7]) splat(occH, x + c * s * u, z + q * s * u, s * 0.6, 0.9);
      } else splat(occG, x, z, s * 0.8, 1.2);
      for (let u = 0.3; u <= 1; u += 0.35)
        splat(shad, x - sx * (s * 0.5 + L2 * u), z - sz * (s * 0.5 + L2 * u), Math.max(0.7, s * 0.7), 0.5);
      if (k.solid) splat(occS, x, z, 0.7 + s, 0.6);
    } else if (k.solid) {
      if (s > 0.1) splat(occS, x, z, 0.7 + s, P.turf ? 0.0 : 0.6);
    } else splat(occG, x, z, 0.8 + (k.cast ? 0.3 : 0), k.cast ? 0.5 : 0.3 * Math.min(1.5, s * 2.5));
  }
  const R2 = [0, 0];
  const vert = (i, j) => {
    const key = j * E1 + i;
    const hit = idx.get(key);
    if (hit !== undefined) return hit;
    const x = P.X0 + i,
      z = P.Z0 + j,
      e = P.at(x, z);
    let w = [0, 0, 0],
      rich = 0,
      cov = 0,
      gx = 0,
      gz = 0,
      hue = 0.5;
    const y = e ? e.y : T.heightAt(x, z);
    if (e && e.dense > 0) {
      const cc = (j >> 2) * P.M + (i >> 2),
        t = P.track(x, z),
        dist = P.imp[cc];
      rich = P.turf ? 0 : ss(240, 200, P.seen[cc]);
      const bed = !P.bridge(t.s, y - t.y);
      const occ = t.d < 40 || e.occ > 0 ? Math.max(ctx.works?.footprintAt?.(x, z) || 0, e.occ > 0.99 ? 1 : 0) : 0;
      cov =
        e.dense *
        ss(0.5, 0.15, e.rock) *
        ss(0.75, 0.5, Math.hypot(e.gx, e.gz)) *
        (1 - sat(occ * 2)) *
        (bed && Math.abs(y - t.y) < 4 ? ss(P.toe, P.toe + 1.2, t.d) : 1) *
        Math.max(ss(110, 55, dist), rich);
      if (rich > 0)
        cov = Math.max(
          cov,
          rich *
            e.dense *
            ss(0.6, 0.25, e.rock) *
            ss(0.85, 0.6, Math.hypot(e.gx, e.gz)) *
            mix(1, ss(0.45, 0.25, Math.hypot(e.gx, e.gz)), ss(40, 80, P.seen[cc])) *
            (1 - sat(occ * 2)) *
            (bed && Math.abs(y - t.y) < 4 ? ss(P.toe, P.toe + 1.2, t.d) : 1),
        );
      w = weights(P, e, x, z);
      gx = e.gx;
      gz = e.gz;
      if (rich > 0) {
        const pa = patchAt(x, z, gx, gz, e.moist);
        const open = 1 - 0.8 * e.can;
        w = [w[0] + ((0.6 + 0.4 * pa.tuft) * open - w[0]) * rich, w[1], w[2] * (1 - 0.8 * rich)];
        R2[0] = rich * open;
        R2[1] = sat(1 - Math.exp(-occH[key]) + 0.5 * pa.mat * open * rich * ss(90, 40, P.seen[cc]));
      }
      hue = sat(0.55 - 0.9 * fbm(x / 7, z / 7, 2, 106));
    }
    const k = R.length / VS,
      c = key;
    if (rich <= 0 || cov <= 0) {
      R2[0] = R2[1] = 0;
    }
    R.push(
      x,
      y,
      z,
      1 - Math.exp(-occS[c]) * Math.exp(-0.35 * occG[c]),
      gx,
      gz,
      hue,
      1 - Math.exp(-occG[c]),
      w[0],
      w[1],
      w[2],
      cov * 1.25 - 0.25,
      R2[0],
      R2[1],
      1 - Math.exp(-shad[c]),
      0,
    );
    idx.set(key, k);
    return k;
  };
  for (let cj = 0; cj < E1 / CH; cj++)
    for (let ci = 0; ci < E1 / CH; ci++) {
      const start = I.length;
      let lo = 1e9,
        hi = -1e9;
      for (let j = 0; j < CH; j += 4)
        for (let i = 0; i < CH; i += 4) {
          const gi = ci * CH + i,
            gj = cj * CH + j;
          const cc = (gj >> 2) * P.M + (gi >> 2),
            far = !P.turf && P.seen[cc] < 240;
          if ((P.imp[cc] > 110 && !far) || gi < 4 || gj < 4 || gi > E1 - 8 || gj > E1 - 8) continue;
          for (let b = 0; b < 4; b++)
            for (let a = 0; a < 4; a++) {
              const p = vert(gi + a, gj + b),
                q = vert(gi + a + 1, gj + b),
                r = vert(gi + a + 1, gj + b + 1),
                s = vert(gi + a, gj + b + 1);
              if (
                P.turf &&
                Math.max(
                  R[p * VS + 9],
                  R[p * VS + 10],
                  R[q * VS + 9],
                  R[q * VS + 10],
                  R[r * VS + 9],
                  R[r * VS + 10],
                  R[s * VS + 9],
                  R[s * VS + 10],
                ) < 0.02
              )
                continue;
              const m = Math.max(R[p * VS + 11], R[q * VS + 11], R[r * VS + 11], R[s * VS + 11]);
              if (m <= 0 || Math.min(R[p * VS + 11], R[q * VS + 11], R[r * VS + 11], R[s * VS + 11]) < 0) continue;
              const y0 = R[p * VS + 1],
                y1 = R[q * VS + 1],
                y2 = R[r * VS + 1],
                y3 = R[s * VS + 1];
              if (Math.max(y0, y1, y2, y3) - Math.min(y0, y1, y2, y3) > (far ? 1.2 : 1.0)) continue;
              lo = Math.min(lo, y0);
              hi = Math.max(hi, y0);
              //
              if (Math.abs(y0 - y2) < Math.abs(y1 - y3)) I.push(p, r, q, p, s, r);
              else I.push(p, s, q, q, s, r);
            }
        }
      if (I.length > start)
        chunks.push({
          start,
          n: I.length - start,
          lo: [P.X0 + ci * CH, lo - 1, P.Z0 + cj * CH],
          hi: [P.X0 + (ci + 1) * CH, hi + 2, P.Z0 + (cj + 1) * CH],
        });
    }
  return { V: new Float32Array(R), I: new Uint32Array(I), chunks };
}

//
function detail(dev) {
  const N = 512,
    M = N - 1,
    R = rng(4711),
    out = new Uint8Array(N * N * 4);
  const strands = (ch, count, len, base, tone) => {
    for (let i = 0; i < N * N; i++) out[i * 4 + ch] = base + R() * 20;
    for (let i = 0; i < count; i++) {
      let x = R() * N,
        y = R() * N,
        a = R() * 6.283;
      const L = len * (0.5 + R()),
        bend = (R() - 0.5) * 0.02,
        v = tone[0] + (255 - tone[0]) * ((0.3 * i) / count + 0.7 * R());
      for (let s = 0; s < L; s++) {
        out[(((y | 0) & M) * N + ((x | 0) & M)) * 4 + ch] = v * (s < L - 2 ? 1 : 0.85);
        x = (x + Math.cos(a) + N) % N;
        y = (y + Math.sin(a) + N) % N;
        a += bend;
      }
    }
  };
  strands(0, 5000, 34, 50, [90]);
  strands(1, 14000, 11, 60, [80]);
  const per = (u, v, f, s) => {
    //
    const x = (u * f) / N,
      y = (v * f) / N,
      i = Math.floor(x),
      j = Math.floor(y);
    let a = x - i,
      b = y - j;
    a = a * a * (3 - 2 * a);
    b = b * b * (3 - 2 * b);
    const h = (p, q) => tab[((p % f) * 31 + (q % f) * 17 + s * 101) & 65535];
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  };
  const tab = Float32Array.from({ length: 65536 }, R);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const o = (y * N + x) * 4,
        v = per(x, y, 8, 1) * 0.35 + per(x, y, 24, 2) * 0.35 + per(x, y, 64, 3) * 0.3;
      out[o + 3] = Math.max(0, Math.min(255, (v - 0.5) * 420 + 128));
      out[o + 2] = 100 + per(x, y, 48, 4) * 50 + R() * 30;
    }
  for (let i = 0; i < 2200; i++) {
    //
    const cx = (R() * N) | 0,
      cy = (R() * N) | 0,
      r = 1 + R() ** 3 * 5,
      rx = r * (1 + R()),
      v = R() < 0.35 ? 50 + R() * 50 : 150 + R() * 70;
    for (let j = -6; j <= 6; j++)
      for (let k = -10; k <= 10; k++)
        if ((k / rx) ** 2 + (j / r) ** 2 < 1)
          out[(((cy + j) & M) * N + ((cx + k) & M)) * 4 + 2] = Math.min(255, v * (1 - j * 0.03));
  }
  const levels = 10,
    tex = dev.createTexture({ size: [N, N], format: 'rgba8unorm', mipLevelCount: levels, usage: 6 });
  let cur = out;
  for (let l = 0, n = N; l < levels; l++, n >>= 1) {
    dev.queue.writeTexture({ texture: tex, mipLevel: l }, cur, { bytesPerRow: n * 4 }, [n, n]);
    if (n === 1) break;
    const h = n >> 1,
      nx = new Uint8Array(h * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < h; x++)
        for (let c = 0; c < 4; c++) {
          const o = (y * 2 * n + x * 2) * 4 + c;
          nx[(y * h + x) * 4 + c] = (cur[o] + cur[o + 4] + cur[o + n * 4] + cur[o + n * 4 + 4] + 2) >> 2;
        }
    cur = nx;
  }
  return { tex, mean: [cur[0] / 255, cur[1] / 255, cur[2] / 255, cur[3] / 255] };
}

export function drawDrape(ctx, D, pal, M, wind) {
  if (!D.I.length) return null;
  const d = ctx.device,
    v3 = (c) => `vec3f(${c.map((x) => (+x).toFixed(4)).join(',')})`;
  const A = (k, df) => M?.ALBEDO?.[k] || df;
  const vb = ctx.buffer(D.V, 32),
    ib = ctx.buffer(D.I, 16),
    { tex, mean } = detail(d);
  const smp = d.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 4,
  });
  const wb = wind?.farWGSL ? wind.bindings : [];
  const lay = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, texture: {} },
      { binding: 1, visibility: 2, sampler: {} },
      ...wb.map((b) => ({ binding: b.binding, ...b.layout })),
    ],
  });
  const grp = d.createBindGroup({
    layout: lay,
    entries: [
      { binding: 0, resource: tex.createView() },
      { binding: 1, resource: smp },
      ...wb.map((b) => ({ binding: b.binding, resource: b.resource })),
    ],
  });
  const code = /*wgsl*/ `
@group(1) @binding(0) var cdT: texture_2d<f32>;
@group(1) @binding(1) var cdS: sampler;
${wind?.farWGSL ? wind.farWGSL : 'fn cdGust(p: vec3f) -> f32 { return 1.0; }'}
struct DV { @builtin(position) pos: vec4f, @location(0) w: vec4f, @location(1) g: vec4f, @location(2) m: vec4f, @location(3) far: f32, @location(4) r: vec4f };
fn cdK(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x) * (1.0 - 0.23 * (1.0 - x)); }
// single-scatter response of a rough vegetated layer, relative to Lambert
fn cdRough(mi: f32, mo: f32, c: f32, q: f32, k: f32) -> f32 {
  let H = 1.0 + 0.8 / (1.0 + sqrt(max(2.0 - 2.0 * c, 0.0)) / 0.12); let u = 1.0 - mi;
  let raw = (cdK(c) * H + q * cdK(-c)) / (mi + mo + 0.15);
  return mix(1.0, raw / (0.265 + 0.055 * u * u + 0.021 + q * (0.03 + 0.30 * u * sqrt(u))), k);
}
@vertex fn vs(@location(0) p: vec4f, @location(1) g: vec4f, @location(2) m: vec4f, @location(3) r: vec4f) -> DV {
  let d = distance(p.xyz, frame.camPos.xyz); let n = normalize(vec3f(-g.x, 1.0, -g.y));
  // clear small mismatches with the terrain mesh without hiding what lies on top
  let w = p.xyz + n * (0.015 + d * (0.0015 + 0.0015 * r.x));
  let k = max(0.0, (d - (0.006 + d * 0.003)) / max(d, 0.01));
  let pb = frame.camPos.xyz + (w - frame.camPos.xyz) * k;
  return DV(frame.viewProj * vec4f(pb, 1.0), vec4f(w, p.w), vec4f(g.xyz, mix(1.0, cdGust(w), m.x)), m, g.w, r);
}
@fragment fn fs(i: DV) -> GOut {
  let q = i.w.xz; let V = frame.camPos.xyz - i.w.xyz; let L = frame.sunDir.xyz;
  let a = noise3(vec3f(q / 9.0, 0.3));
  let wq = q;
  let t0 = textureSample(cdT, cdS, wq * 0.55); let t1 = textureSample(cdT, cdS, vec2f(0.8 * wq.x - 0.6 * wq.y, 0.6 * wq.x + 0.8 * wq.y) * 0.13 + 0.37);
  let t3 = textureSample(cdT, cdS, vec2f(0.28 * wq.x + 0.96 * wq.y, 0.28 * wq.y - 0.96 * wq.x) * 0.037);
  let big = noise3(vec3f(q / 37.0, 0.1)).x;
  let grit = t0.z / ${mean[2].toFixed(3)} * 0.5; let fib = t0.x / ${mean[0].toFixed(3)} * 0.5; let ndl = t0.y / ${mean[1].toFixed(3)} * 0.5;
  let mid = (t1.w - 0.5) * 0.9 + (t3.w - 0.5) * 1.1 + (a.x - 0.5) * 1.2 + (t0.w - 0.5) * 0.4;
  let gs = smoothstep(0.25, 0.6, i.m.x + 0.1 + mid * 0.8 + i.far * 0.4 + (fib - 0.5) * 0.3);
  let ls = smoothstep(0.3, 0.7, i.m.y + mid * 0.6 + (ndl - 0.5) * 0.4);
  let bs = smoothstep(0.3, 0.65, i.m.z + mid * 0.9 + (t0.w - 0.5) * 0.5) * (1.0 - 0.55 * gs);
  let rich = i.r.x;
  let gs2 = max(gs, smoothstep(0.35, 0.6, rich * 0.62 + mid * 0.8 + (fib - 0.5) * 0.4) * step(0.05, rich));
  let cov = max(max(gs2, ls), bs) * saturate(i.m.w * 1.3 - mid * 0.6 * (1.0 - i.m.w));
  if (cov < 0.35 + (t0.w - 0.5) * 0.6 + (fib - 0.5) * 0.5 + (grit - 0.5) * 0.3) { discard; }
  let thatch = mix(${v3(pal.turf[1])} * 0.85, ${v3(pal.turf[0])} * 0.72, saturate(i.g.z * 0.8 + (big - 0.5) * 1.5 + (t1.w - 0.5))) * (0.45 + 1.1 * fib) * (0.75 + 0.5 * t1.x / ${(mean[0] * 2).toFixed(3)});
  let needles = mix(${v3(pal.litter[2])}, ${v3(pal.litter[0])} * 0.85, saturate(0.5 + mid + (t0.w - 0.5))) * (0.5 + ndl);
  let soil = mix(${v3(A('burn', [0.06, 0.056, 0.052]))}, ${v3(A('soil', [0.115, 0.092, 0.07]))} * 1.1, saturate(0.45 + mid * 1.3)) * (0.25 + 1.5 * grit) * (0.5 + t1.z / ${(mean[2] * 2).toFixed(3)}) * (0.6 + 0.8 * t0.w) * mix(0.8, 1.15, saturate((ndl - 0.5) * 3.0 + 0.5));
  var col = mix(thatch, needles, ls * (1.0 - 0.5 * gs)); col = mix(col, soil, bs);
  var occ = 1.0 - 0.6 * saturate(i.w.w); var cav = 1.0;
  // tussock relief at two scales: the slope of the clump height facing the sun is lit, hollows behind clumps are shaded
  let lh = normalize(L.xz + vec2f(1e-4, 0.0));
  let fp = fwidth(q).x + fwidth(q).y;
  let sA = 0.22; let sB = 0.11;
  let aC = textureSample(cdT, cdS, q * sA).w; let aS = textureSample(cdT, cdS, q * sA + lh * 0.07).w;
  let bq = q.yx * sB + 0.3;
  let bC = textureSample(cdT, cdS, bq).w; let bS = textureSample(cdT, cdS, bq + lh.yx * 0.08).w;
  if (rich > 0.0) {
    let fine = 1.0 - smoothstep(0.05, 0.2, fp);
    let gC = mix(bC, aC, fine); let gS = mix(bS, aS, fine);
    let hC = mix(bC, 0.6 * aC + 0.4 * bC, fine);
    let amp = mix(0.55, 1.0, smoothstep(0.008, 0.03, fp));
    let lit = clamp(1.02 + amp * ((bC - bS) * 0.8 + (gC - gS) * 1.6 + (hC - 0.5) * 0.7), 0.45, 1.35) * mix(0.7 + 0.6 * fib, 1.0, saturate(amp * 2.2 - 1.2));
    cav = mix(1.0, lit * (1.0 - 0.4 * i.r.z) * (1.0 - 0.3 * i.far), rich);
    occ *= mix(1.0, 0.65 + 0.6 * hC, rich);
    let heath = smoothstep(0.3, 0.6, i.r.y + (bC - 0.5) * 1.0 + (aC - 0.5) * 0.8) * rich;
    col = mix(col, mix(${v3(pal.hummock[2])} * 0.75 * (0.5 + fib), mix(${v3(pal.hummock[1])}, ${v3(pal.hummock[0])}, 0.4 + 0.6 * i.g.z) * 0.78 * (0.6 + 0.8 * fib), saturate(0.25 + hC * 1.1 + fine * (t0.x - 0.4))), rich * (1.0 - ls * 0.7));
    col = mix(col, mix(${v3(pal.heath[0])}, ${v3(pal.heath[1])}, t3.x) * (0.5 + 0.9 * ndl), heath);
  }
  let gn = normalize(vec3f(-i.g.x, 1.0, -i.g.y));
  let n = normalize(gn + vec3f(t0.w - 0.5 + (t1.w - 0.5) * 0.6, 0.0, t0.z - ${mean[2].toFixed(3)} + (a.y - 0.5) * 0.4) * 0.5);
  let v = normalize(V); let mi = max(dot(gn, L), 0.03);
  let veg = 1.0 - bs;
  let r = cdRough(mi, max(dot(gn, v), 0.03), dot(v, L), mix(0.05, 0.5, veg * gs2), 0.6);
  let sun = frame.sunE.rgb * max(dot(n, L), 0.0) * r * groundSun(i.w.xyz, gn) * mix(occ, cav, saturate(rich * 2.0)) * i.g.w;
  return makeOut(col * (groundAmbient(i.w.xyz, gn, gn) * trainOcc(i.w.xyz, gn) * occ + sun), i.w.xyz, i.w.xyz);
}`;
  ctx.addDrawable({
    label: 'cover-drape',
    code,
    bindGroupLayout: lay,
    bindGroup: grp,
    vertexBuffers: [
      {
        arrayStride: VS * 4,
        attributes: [0, 1, 2, 3].map((j) => ({ shaderLocation: j, offset: j * 16, format: 'float32x4' })),
      },
    ],
    draw(pass, v) {
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      for (const c of D.chunks) {
        if (
          v.planes &&
          !v.planes.every(
            (p) =>
              p[0] * (p[0] > 0 ? c.hi[0] : c.lo[0]) +
                p[1] * (p[1] > 0 ? c.hi[1] : c.lo[1]) +
                p[2] * (p[2] > 0 ? c.hi[2] : c.lo[2]) +
                p[3] >
              0,
          )
        )
          continue;
        pass.drawIndexed(c.n, 1, c.start);
      }
    },
  });
  return () => {
    vb.destroy();
    ib.destroy();
    tex.destroy();
  };
}

//
export function traceDrape(D, pal) {
  if (!D.I.length) return null;
  const n = D.V.length / VS,
    P = new Float32Array(n * 3),
    Nn = new Float32Array(n * 3),
    C = new Float32Array(n * 3),
    O = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * VS,
      V = D.V,
      g = V[o + 8],
      l = V[o + 9],
      b = V[o + 10] * (1 - 0.5 * g),
      s = g + l + b + 1e-3,
      gx = V[o + 4],
      gz = V[o + 5],
      il = 1 / Math.hypot(gx, 1, gz);
    P.set([V[o], V[o + 1] + 0.04, V[o + 2]], i * 3);
    Nn.set([-gx * il, il, -gz * il], i * 3);
    for (let c = 0; c < 3; c++) {
      const base = (pal.turf[0][c] * 0.6 * g + pal.litter[2][c] * 1.1 * l + 0.07 * b) / s;
      C[i * 3 + c] = base + (pal.heath[0][c] - base) * V[o + 13];
    }
    O[i] = sat(Math.max(g, l, b, V[o + 12] * 0.8) * V[o + 11] * 1.2 - 0.1);
  }
  return { positions: P, normals: Nn, indices: D.I, albedo: C, coverage: O };
}
