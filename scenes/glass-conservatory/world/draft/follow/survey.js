import { shader, buffer } from '../../../engine/gpu.js';
import { lookAt } from '../../../engine/math.js';

const CELL = 8;

const READ = /* wgsl */ `
@group(0) @binding(0) var<uniform> O: vec4f;
@group(0) @binding(1) var half_: texture_depth_2d_array;
@group(0) @binding(2) var<storage, read_write> out_: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = u32(O.z); if (g.x >= n || g.y >= n) { return; }
  let dim = vec2i(textureDimensions(half_));
  var top = 1e9; var ground = 0.0; var cov = 0.0; var sum = 0.0;
  for (var j = 0; j < ${CELL}; j += 2) { for (var i = 0; i < ${CELL}; i += 2) {
      let q = clamp(vec2i(O.xy) + vec2i(g.xy) * ${CELL} + vec2i(i, j), vec2i(0), dim - 1);
      let solid = textureLoad(half_, q, 0, 0) * O.w; let first = textureLoad(half_, q, 1, 0) * O.w;
      ground += solid;
      if (first < solid - 0.08) { cov += 1.0; sum += first; top = min(top, first); }
    } }
  let m = ${(CELL / 2) ** 2}.0;
  out_[g.y * n + g.x] = vec4f(select(1e4, sum / max(cov, 1.0), cov > 0.0), ground / m, cov / m, min(top, 1e4));
}`;

let LUT = null;
function half(h) {
  if (!LUT) {
    LUT = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) {
      const e = (i >> 10) & 31,
        m = i & 1023;
      LUT[i] =
        (i & 0x8000 ? -1 : 1) * (e === 0 ? (m / 1024) * 2 ** -14 : e === 31 ? 60000 : (1 + m / 1024) * 2 ** (e - 15));
    }
  }
  return LUT[h];
}

export async function survey(r, S, wins, N, vw = 192, vh = 108) {
  const d = r.device,
    U = GPUTextureUsage,
    fit = S.fit,
    n = Math.ceil(N / CELL);
  const pipe = await d.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: shader(d, READ, 'follow.survey'), entryPoint: 'main' },
  });
  const row = Math.ceil((vw * 8) / 256) * 256,
    vb = row * vh,
    cb = n * n * 16,
    per = vb * 2 + cb;
  const t = d.createTexture({ size: [vw, vh], format: 'rgba16float', usage: U.RENDER_ATTACHMENT | U.COPY_SRC }),
    out = t.createView();
  const rd = d.createBuffer({ size: per * wins.length, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const st = d.createBuffer({ size: cb, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const tmp = [t, st];
  const dyn = r.dyn;
  r.dyn = null;
  try {
    wins.forEach((W, i) => {
      W.cams.forEach((c, j) => {
        r.renderView({
          position: c.position,
          target: c.target,
          up: c.up,
          fovY: c.fovY,
          fill: c.fill,
          out,
          w: vw,
          h: vh,
          time: c.time || 0,
        });
        const e = d.createCommandEncoder();
        e.copyTextureToBuffer({ texture: t }, { buffer: rd, offset: per * i + vb * j, bytesPerRow: row }, [vw, vh]);
        d.queue.submit([e.finish()]);
      });
      const ub = buffer(d, new Float32Array([W.x, W.y, n, fit.range]), GPUBufferUsage.UNIFORM);
      tmp.push(ub);
      const e = d.createCommandEncoder(),
        p = e.beginComputePass();
      p.setPipeline(pipe);
      p.setBindGroup(
        0,
        d.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: ub } },
            { binding: 1, resource: S.views[2] },
            { binding: 2, resource: { buffer: st } },
          ],
        }),
      );
      p.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8));
      p.end();
      e.copyBufferToBuffer(st, 0, rd, per * i + vb * 2, cb);
      d.queue.submit([e.finish()]);
    });
  } finally {
    r.dyn = dyn;
  }
  await rd.mapAsync(GPUMapMode.READ);
  const A = rd.getMappedRange();
  const res = wins.map((W, i) => {
    const cells = new Float32Array(A.slice(per * i + vb * 2, per * i + per));
    const pts = [];
    W.cams.forEach((c, j) => {
      const H = new Uint16Array(A, per * i + vb * j, vb / 2),
        V = lookAt(c.position, c.target, c.up || [0, 1, 0]),
        th = Math.tan(c.fovY / 2);
      for (let y = 0; y < vh; y++)
        for (let x = 0; x < vw; x++) {
          const q = (y * row) / 2 + x * 4,
            z = half(H[q + 3]);
          if (!(z > 0.05 && z < 40)) continue;
          const a = (((((x + 0.5) / vw) * 2 - 1) * th * vw) / vh) * z,
            b = (1 - ((y + 0.5) / vh) * 2) * th * z;
          const Y = 0.2126 * half(H[q]) + 0.7152 * half(H[q + 1]) + 0.0722 * half(H[q + 2]);
          pts.push(
            c.position[0] + V[0] * a + V[1] * b - V[2] * z,
            c.position[1] + V[4] * a + V[5] * b - V[6] * z,
            c.position[2] + V[8] * a + V[9] * b - V[10] * z,
            Y,
          );
        }
    });
    return { n, x: W.x, y: W.y, cells, pts: new Float32Array(pts) };
  });
  rd.destroy();
  for (const b of tmp) b.destroy();
  return res;
}

export function weigh(S, G) {
  const fit = S.fit,
    { n, cells, pts } = G,
    Wm = fit.W / 2,
    Hm = fit.H / 2;
  const pr = (w, x, y, z) => w[0] * x + w[1] * y + w[2] * z + w[3];
  const cu = (x, y, z) => (pr(fit.rowU, x, y, z) * Wm - G.x) / CELL,
    cv = (x, y, z) => (pr(fit.rowV, x, y, z) * Hm - G.y) / CELL;
  const seen = new Float32Array(n * n),
    deep = new Float32Array(n * n).fill(-1),
    lit = new Float32Array(n * n);
  const ys = [];
  for (let i = 3; i < pts.length; i += 16) ys.push(pts[i]);
  ys.sort((a, b) => a - b);
  const hi = ys[Math.floor(ys.length * 0.9)] || 1;
  for (let i = 0; i < pts.length; i += 4) {
    const x = pts[i],
      y = pts[i + 1],
      z = pts[i + 2],
      a = Math.floor(cu(x, y, z)),
      b = Math.floor(cv(x, y, z));
    if (a < 0 || b < 0 || a >= n || b >= n) continue;
    const k = b * n + a,
      dz = pr(fit.rowZ, x, y, z) * fit.range;
    seen[k] += 1;
    lit[k] += Math.min(1.5, pts[i + 3] / hi);
    if (dz > deep[k]) deep[k] = dz;
  }
  const blur = (src, R) => {
    const o = new Float32Array(n * n),
      m = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let q = Math.max(0, i - R); q <= Math.min(n - 1, i + R); q++) s += src[j * n + q];
        m[j * n + i] = s;
      }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let q = Math.max(0, j - R); q <= Math.min(n - 1, j + R); q++) s += m[q * n + i];
        o[j * n + i] = s / (2 * R + 1) ** 2;
      }
    return o;
  };
  const cov = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) cov[k] = cells[k * 4 + 2];
  const covB = blur(cov, 3),
    seenB = blur(seen, 2),
    litB = blur(lit, 3);
  const imp = new Float32Array(n * n),
    far = new Float32Array(n * n).fill(-1);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let f = -1;
      for (let b = Math.max(0, j - 2); b <= Math.min(n - 1, j + 2); b++)
        for (let a = Math.max(0, i - 2); a <= Math.min(n - 1, i + 2); a++) f = Math.max(f, deep[b * n + a]);
      far[k] = f;
      const c = covB[k],
        edge = 0.15 + 4 * c * (1 - c);
      const rim = Math.max(Math.abs((i / n) * 2 - 1), Math.abs((j / n) * 2 - 1)),
        fade = 1 - Math.min(1, Math.max(0, (rim - 0.75) / 0.2));
      imp[k] = Math.min(seenB[k], 6) * edge * (0.2 + litB[k] / Math.max(seenB[k], 0.05)) * fade;
    }
  const cm = CELL * fit.texel * 2;
  return (x, y, z, rad) => {
    const a = cu(x, y, z),
      b = cv(x, y, z),
      dz = pr(fit.rowZ, x, y, z) * fit.range,
      R = Math.max(0.7, rad / cm);
    const i0 = Math.max(0, Math.floor(a - R)),
      i1 = Math.min(n - 1, Math.floor(a + R)),
      j0 = Math.max(0, Math.floor(b - R)),
      j1 = Math.min(n - 1, Math.floor(b + R));
    const step = Math.max(1, Math.floor((i1 - i0) / 6));
    let s = 0;
    for (let j = j0; j <= j1; j += step)
      for (let i = i0; i <= i1; i += step) {
        const k = j * n + i;
        if (imp[k] <= 0) continue;
        if (dz - rad * 0.5 > far[k]) continue;
        const under = dz - rad * 0.5 - cells[k * 4 + 3];
        s += imp[k] * (under <= 0.3 ? 1 : Math.exp(-(under - 0.3) / 1.2));
      }
    return s * step * step;
  };
}
