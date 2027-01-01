import { LT_MATH, LT_TRACE, LT_UNIF, LT_ENV, LT_CACHE } from '../../lighting/wgsl.js';
export const PN = 128,
  PL = 4;
const BAKE =
  LT_MATH +
  LT_UNIF +
  LT_TRACE(0, 1) +
  LT_CACHE(0, 3) +
  LT_ENV(0, 5) +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> ltU: LtU;
//                                                                                                    
@group(0) @binding(7) var<uniform> reflect_B: array<vec4f, 4>;
@group(0) @binding(8) var<storage, read_write> reflect_O: array<vec4f>;
@group(0) @binding(9) var<storage, read> reflect_R: array<vec4f>;

@compute @workgroup_size(64) fn reflect_place(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i * 2u + 1u >= arrayLength(&reflect_R)) { return; }
  let a = reflect_R[i * 2u]; let d = reflect_R[i * 2u + 1u].xyz;
  let h = ltTrace(a.xyz, d, a.w, false);
  reflect_O[i] = vec4f(h.t, select(1.0, 0.0, h.id == 0xffffffffu), select(0.0, 1.0, ltInside(a.xyz)), 0.0);
}
@compute @workgroup_size(8, 8) fn reflect_bake(@builtin(global_invocation_id) gid: vec3u) {
  let o = reflect_B[0].xyz; let reach = reflect_B[0].w; let sun = reflect_B[1].rgb; let skip = reflect_B[1].w;
  var acc = vec3f(0); var sky = vec3f(0); var dist = 0.0; var hit = 0.0;
  for (var i = 0; i < 4; i++) {
    let d = ltUnoct((vec2f(gid.xy) + vec2f(0.25) + 0.5 * vec2f(f32(i & 1), f32(i >> 1))) / ${PN}.0);
    let ro = o + d * skip;
    let h = ltTrace(ro, d, reach, false);
    if (h.id == 0xffffffffu) { sky += ltEnvL(d, 0) * 0.25; dist += reach * 0.25; continue; }
    let pr = ltPrims[h.id]; let n = select(h.n, -h.n, dot(h.n, d) > 0.0); let q = ro + d * h.t;
    let pk = unpack4x8unorm(pr.alb); let al = max(pk.rgb, vec3f(0.12));
    var L = al * ltIrr1(q, n) * reflect_B[2].y;
    let c = dot(n, ltU.sun.xyz);
    if (c > 0.0) {
      let vis = ltVis(q + n * 0.4 + ltU.sun.xyz * 0.2, ltU.sun.xyz, reach);
      let hv = normalize(ltU.sun.xyz - d + n * 1e-3); let nh = max(dot(n, hv), 0.0);
      let a2 = 0.06; let dd = nh * nh * (a2 - 1.0) + 1.0; let sp = min(a2 / (3.14159 * dd * dd) * 0.25, 3.0);
      L += sun * (c * vis) * (al / 3.14159 + al * sp * 0.5);
    }
    acc += L * 0.25; dist += (h.t + skip) * 0.25; hit += 0.25;
  }
  let k = (gid.y * ${PN}u + gid.x) * 2u;
  reflect_O[k] = vec4f(acc, dist); reflect_O[k + 1u] = vec4f(sky, hit);
}`;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const len = (a) => Math.hypot(a[0], a[1], a[2]),
  nrm = (a) => {
    const l = len(a) || 1;
    return a.map((v) => v / l);
  };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
function h16(v) {
  F32[0] = v;
  const x = U32[0];
  const e = ((x >> 23) & 255) - 112;
  if (e <= 0) return 0;
  if (e >= 31) return 0x7bff;
  return (e << 10) | ((x >> 13) & 1023);
}

function blur(src, n, rad) {
  if (rad < 1) return src;
  const w = [];
  let ws = 0;
  const sg = rad * 0.6;
  for (let i = -rad; i <= rad; i++) {
    const v = Math.exp((-i * i) / (2 * sg * sg));
    w.push(v);
    ws += v;
  }
  const fold = (i) => (i < 0 ? -i - 1 : i >= n ? 2 * n - i - 1 : i);
  let a = src;
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float32Array(a.length);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let r = 0,
          g = 0,
          bl = 0,
          al = 0;
        for (let i = -rad; i <= rad; i++) {
          let xx = pass ? x : x + i,
            yy = pass ? y + i : y;
          if (xx < 0 || xx >= n) {
            xx = fold(xx);
            yy = n - 1 - yy;
          }
          if (yy < 0 || yy >= n) {
            yy = fold(yy);
            xx = n - 1 - xx;
          }
          const o = (yy * n + xx) * 4,
            k = w[i + rad];
          r += a[o] * k;
          g += a[o + 1] * k;
          bl += a[o + 2] * k;
          al += a[o + 3] * k;
        }
        const o = (y * n + x) * 4;
        b[o] = r / ws;
        b[o + 1] = g / ws;
        b[o + 2] = bl / ws;
        b[o + 3] = al / ws;
      }
    a = b;
  }
  return a;
}
export async function createBaker(device, core) {
  const X = core.reflectX,
    gpu = core.gpu,
    mod = gpu.mod(BAKE, 'reflect_bake');
  const [pP, pB] = await Promise.all([
    gpu.build('reflect_place', 'auto', mod, BAKE),
    gpu.build('reflect_bake', 'auto', mod, BAKE),
  ]);
  const ub = gpu.buf(64, 'u'),
    ob = gpu.buf(PN * PN * 32);
  const run = async (p, list, x, y) => {
    const e = device.createCommandEncoder(),
      c = e.beginComputePass();
    c.setPipeline(p);
    c.setBindGroup(0, gpu.bind(p, list));
    c.dispatchWorkgroups(x, y);
    c.end();
    device.queue.submit([e.finish()]);
  };
  return {
    async cast(rays) {
      const d = new Float32Array(rays.length * 8);
      rays.forEach((r, i) => d.set([...r.o, r.t, ...r.d, 0], i * 8));
      const rb = gpu.buf(d);
      await run(
        pP,
        [
          [1, X.bN],
          [2, X.bP],
          [8, ob],
          [9, rb],
        ],
        Math.ceil(rays.length / 64),
        1,
      );
      const out = new Float32Array(await core.readback(ob, rays.length * 16));
      rb.destroy();
      return rays.map((_, i) => ({ t: out[i * 4], hit: out[i * 4 + 1] > 0.5, inside: out[i * 4 + 2] > 0.5 }));
    },
    async bake(sun, o, reach, skip, sunC, ind) {
      const s = core.suns[sun];
      device.queue.writeBuffer(ub, 0, new Float32Array([...o, reach, ...sunC, skip, 0, ind, 0, 0, 0, 0, 0, 0]));
      await run(
        pB,
        [
          [0, s.ub],
          [1, X.bN],
          [2, X.bP],
          [3, X.bTab],
          [4, s.cells],
          [5, core.env.view],
          [6, core.env.smp],
          [7, ub],
          [8, ob],
        ],
        PN / 8,
        PN / 8,
      );
      return new Float32Array(await core.readback(ob));
    },
  };
}
/*                                                                                  */
export async function placeProbes(B, s, count) {
  const c = s.info.camera,
    f = nrm(sub(c.target, c.position)),
    r = nrm(cross(f, c.up || [0, 1, 0])),
    u = cross(r, f);
  const ty = Math.tan((c.fovY * Math.PI) / 360),
    tx = (ty * 16) / 9,
    D = len(sub(c.target, c.position));
  const GX = 16,
    GY = 9,
    rays = [];
  for (let j = 0; j < GY; j++)
    for (let i = 0; i < GX; i++)
      rays.push({
        o: c.position,
        d: nrm(add(add(f, r, (((i + 0.5) / GX) * 2 - 1) * tx), u, (1 - ((j + 0.5) / GY) * 2) * ty)),
        t: D * 4,
      });
  const hits = await B.cast(rays);
  const ts = hits
    .filter((h) => h.hit)
    .map((h) => h.t)
    .sort((a, b) => a - b);
  const med = ts.length ? ts[ts.length >> 1] : D,
    span = med * ty;
  const cols = Math.max(1, Math.min(4, Math.round(count))),
    out = [];
  for (let k = 0; k < cols; k++) {
    const i0 = Math.floor((k * GX) / cols),
      i1 = Math.floor(((k + 1) * GX) / cols),
      L = [];
    for (let j = 0; j < GY; j++)
      for (let i = i0; i < i1; i++) {
        const h = hits[j * GX + i];
        if (h.hit && h.t < med * 2) L.push({ t: h.t, d: rays[j * GX + i].d });
      }
    if (L.length < 4) continue;
    L.sort((a, b) => a.t - b.t);
    const t = L[Math.floor(L.length * 0.3)].t,
      d = nrm(L.reduce((a, q) => add(a, q.d), [0, 0, 0]));
    out.push({ d, t });
  }
  if (!out.length) out.push({ d: f, t: D });
  const tries = [0.35, 0.55, 0.8, 1.2].map((m) => m * span);
  const probe = await B.cast(
    out.flatMap((q) => tries.map((m) => ({ o: add(c.position, q.d, Math.max(0, q.t - m)), d: q.d, t: span * 4 }))),
  );
  const P = out.map((q, i) => {
    let j = tries.findIndex((m, j) => {
      const h = probe[i * 4 + j];
      return !h.inside && h.t > span * 0.12;
    });
    if (j < 0) j = 3;
    return { c: add(c.position, q.d, Math.max(0, q.t - tries[j])), at: add(c.position, q.d, q.t) };
  });
  return { P, span, med };
}
function unoct(i) {
  const x = (((i % PN) + 0.5) / PN) * 2 - 1,
    z = ((((i / PN) | 0) + 0.5) / PN) * 2 - 1;
  let d = [x, 1 - Math.abs(x) - Math.abs(z), z];
  const t = Math.max(-d[1], 0);
  d[0] += d[0] >= 0 ? -t : t;
  d[2] += d[2] >= 0 ? -t : t;
  return nrm(d);
}
const DIRS = Array.from({ length: PN * PN }, (_, i) => unoct(i));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const band = (x, c, w, e) => 1 - sm(w - e, w + e, Math.abs(x - c));
/* 
                                                                                     
                                                                                                        
 */
function frameOf(raws, back, sun, camUp) {
  let pc = [0, 0, 0],
    pw = 0,
    pt = [0, 0, 0],
    lc = [0, 0, 0],
    lt = [0, 0, 0];
  for (const R of raws)
    for (let i = 0; i < PN * PN; i += 2) {
      const o = i * 8,
        d = DIRS[i];
      const ks = lum(R[o + 4], R[o + 5], R[o + 6]),
        ss = lum(R[o], R[o + 1], R[o + 2]);
      pc = add(pc, d, ks);
      pw += ks;
      lc = add(lc, d, ss);
      for (let c = 0; c < 3; c++) {
        pt[c] += R[o + 4 + c];
        lt[c] += R[o + c];
      }
    }
  const flat = (a) => add(a, back, -dot(a, back));
  let up = nrm(flat(camUp));
  if (pw > 0 && len(pc) / pw > 0.3) {
    const away = flat(nrm(pc).map((v) => -v));
    if (len(away) > 0.3) up = nrm(add(up, nrm(away), 0.6));
  }
  let side = nrm(cross(up, back));
  if (dot(side, sun) < 0) side = side.map((v) => -v);
  const tint = (t, k) => {
    const y = lum(...t);
    return y > 1e-9 ? t.map((v) => Math.max(0.4, Math.min(1.8, 1 + (v / y - 1) * k))) : [1, 1, 1];
  };
  return { up, side, back, planet: tint(pt, 0.8), lit: tint(lt, 0.6) };
}

function masses(F, d) {
  const h = dot(d, F.up),
    s = dot(d, F.side),
    b = dot(d, F.back);
  const hh = h - 0.12 * b;
  const ground = sm(0.03, -0.03, hh + 0.22);
  const g = ground * (0.35 + 1.1 * Math.exp(-Math.max(0, -0.22 - hh) * 3.0));
  const gap = band(hh, -0.02, 0.2, 0.04);
  const key = band(hh, 0.42, 0.13, 0.05) * (0.55 + 0.45 * sm(-0.6, 0.5, s));
  const rim = band(hh, 0.86, 0.06, 0.04) * 0.6;
  const key2 = band(s + 0.25 * h, 0.5, 0.1, 0.05) * sm(-0.5, 0.0, hh + 0.3);
  const gap2 = band(s + 0.25 * h, 0.18, 0.16, 0.05);
  const key3 = band(s - 0.2 * h, -0.62, 0.07, 0.04);
  const dark = Math.max(gap, gap2 * 0.8);
  const base = 0.42 * (1 - 0.85 * dark);
  const hot = key * 3.6 + key2 * 3.0 + key3 * 1.6 + rim * 1.5;
  return { g, hot, base, dark };
}
export function shapeProbes(raws, k, span, reach, back = [0, 0, 1], sun = [0, 1, 0], camUp = [0, 1, 0], low = false) {
  const n = PN * PN;
  let ss = 0,
    sn = 0;
  const kv = [];
  for (const R of raws)
    for (let i = 0; i < n; i++) {
      const o = i * 8,
        h = R[o + 7];
      if (h > 0.5) {
        ss += lum(R[o], R[o + 1], R[o + 2]) / h;
        sn++;
      } else if ((i & 7) === 0) kv.push(lum(R[o + 4], R[o + 5], R[o + 6]) / (1 - h));
    }
  kv.sort((a, b) => a - b);
  const sMean = sn ? ss / sn : 1,
    kHi = kv.length ? kv[Math.floor(kv.length * 0.9)] : 0;
  const kGain = kHi > 1e-7 ? (k.sky * 2.0 * Math.max(sMean, 1e-4)) / kHi : 0;
  const F = frameOf(raws, back, sun, camUp);
  const M = DIRS.map((d) => masses(F, d));
  const W = DIRS.map((d) => 0.15 + Math.max(0, 0.4 + dot(d, back)));
  const out = raws.map((R) => {
    let a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const o = i * 8;
      for (let c = 0; c < 3; c++) a[i * 4 + c] = R[o + c] + R[o + 4 + c] * kGain;
      a[i * 4 + 3] = span / Math.max(Math.min(R[o + 3], span * 6), span * 0.3);
    }
    a = blur(a, PN, 1);
    const Y = new Float32Array(n);
    for (let i = 0; i < n; i++) Y[i] = lum(a[i * 4], a[i * 4 + 1], a[i * 4 + 2]);
    const idx = Array.from({ length: n }, (_, i) => i).sort((i, j) => Y[i] - Y[j]);
    const rk = new Float32Array(n);
    for (let j = 0; j < n;) {
      let e = j;
      while (e + 1 < n && Y[idx[e + 1]] <= Y[idx[j]] * 1.0001 + 1e-12) e++;
      const v = (j + e) / 2 / (n - 1);
      for (let q = j; q <= e; q++) rk[idx[q]] = v;
      j = e + 1;
    }
    let m2 = 0,
      w2 = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 4,
        y = Math.max(Y[i], 1e-9),
        r = rk[i],
        m = M[i];
      const cap = 0.1 + 0.9 * r * r + 3.2 * Math.pow(r, 8);
      const mod = 0.55 + 0.9 * r;
      const ms = m.base * mod + m.g * mod + m.hot * (0.75 + 0.5 * r);
      const v = cap + (ms - cap) * k.bands;
      for (let c = 0; c < 3; c++) {
        const tc = Y[i] > 1e-8 ? Math.max(0.3, Math.min(2, 1 + (a[o + c] / y - 1) * k.chroma)) : 1;
        const tm = (m.g * F.planet[c] + (m.hot + m.base) * F.lit[c]) / Math.max(m.g + m.hot + m.base, 1e-4);
        a[o + c] = v * (tc + (tm * (0.6 + 0.4 * tc) - tc) * k.bands * 0.8);
      }
      m2 += W[i] * lum(a[o], a[o + 1], a[o + 2]);
      w2 += W[i];
    }
    m2 = Math.max(m2 / w2, 1e-6);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) a[i * 4 + c] /= m2;
    const l1 = blur(a, PN, 2),
      l2 = blur(l1, PN, 5),
      l3 = blur(blur(l2, PN, 8), PN, 8);
    return [a, l1, l2, l3].map((L, j) => {
      const s = 1 << j,
        m = PN >> j,
        h = new Uint16Array(m * m * 4);
      for (let y = 0; y < m; y++)
        for (let x = 0; x < m; x++) {
          const t = [0, 0, 0, 0];
          for (let c = 0; c < 4; c++) {
            let v = 0;
            for (let q = 0; q < s; q++) for (let p = 0; p < s; p++) v += L[((y * s + q) * PN + x * s + p) * 4 + c];
            t[c] = v / (s * s);
          }
          if (low) {
            const Y = Math.max(lum(t[0], t[1], t[2]), 1e-3);
            for (let c = 0; c < 3; c++) t[c] /= Y;
            t[3] = Math.min(6, Math.max(0.1, Math.pow(Y, k.shape)));
          }
          for (let c = 0; c < 4; c++) h[(y * m + x) * 4 + c] = h16(t[c]);
        }
      return h;
    });
  });
  return { out, frame: F, stats: { sMean, kHi, kGain, cover: sn / (n * raws.length), up: F.up, side: F.side } };
}
