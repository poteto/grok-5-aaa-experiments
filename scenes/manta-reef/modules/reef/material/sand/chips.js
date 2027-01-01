import { frustumPlanes } from '../../lib/instancer.js';
import { v3, nums } from './floor.wgsl.js';

const SIDES = 6;

const INDEX = [];
for (let f = 0; f < SIDES; f++) {
  const a = f * 2,
    b = ((f + 1) % SIDES) * 2;
  INDEX.push(a, a + 1, b + 1, a, b + 1, b, a + 1, 2 * SIDES, b + 1);
}

export function chipsWGSL(P) {
  const C = P.chips,
    K = nums(C);
  return `
struct SmChip { p: vec4f, s: vec4f, c: vec4f };
@group(2) @binding(0) var<storage, read> smChips: array<SmChip>;
struct SmOut {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(perspective, centroid) w: vec3f,
  @location(1) @interpolate(perspective, centroid) n: vec3f,
  @location(2) @interpolate(perspective, centroid) c: vec4f,
  @location(3) @interpolate(perspective, centroid) l: vec4f,
};
fn smH(x: f32) -> f32 { var h = bitcast<u32>(x) * 0x9e3779b1u; h = (h ^ (h >> 15u)) * 0x85ebca6bu; return f32((h ^ (h >> 13u)) & 0xffffu) / 65535.0; }

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SmOut {
  let I = smChips[ii];
  let d = distance(I.p.xyz, frame.camPos.xyz);
  //
  let grow = 1.0 - smoothstep(I.p.w * ${K.far} * 0.6, I.p.w * ${K.far}, d);
  var o: SmOut;
  if (grow <= 0.0) { o.clip = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let side = f32(vi >> 1u); let r = select(vi & 1u, 2u, vi == ${2 * SIDES}u);
  let sd = I.c.w;
  let a = (side + 0.4 * smH(sd + side)) * (6.2832 / ${SIDES}.0);
  let jit = 0.78 + 0.4 * smH(sd * 1.7 + side * 3.1 + f32(r));
  var rr = select(1.0, 0.68, r == 1u) * jit; var y = select(-0.35, 0.72 + 0.2 * smH(sd + side * 7.0), r == 1u);
  if (r == 2u) { rr = 0.0; y = 1.0; }
  let dir = vec2f(cos(a), sin(a));
  //
  let sq = dir / mix(1.0, max(abs(dir.x), abs(dir.y)), 0.45);
  let loc = vec3f(sq.x * rr * I.s.x, y * I.s.y, sq.y * rr * I.s.z) * I.p.w * grow;
  let ca = cos(I.s.w); let sa = sin(I.s.w); let M = mat2x2f(ca, sa, -sa, ca);
  let tilt = vec2f(smH(sd + 3.3), smH(sd + 5.1)) - 0.5;
  let w = M * loc.xz;
  let near = 1.0 - smoothstep(3.0, 6.0, d);
  //
  let sink = near * (0.18 + 0.9 * step(smH(sd + 9.9), 0.45) * near);
  o.w = I.p.xyz + vec3f(w.x, loc.y - sink * I.p.w + dot(w, tilt) * 0.5 - (1.0 - grow) * I.p.w * 0.3, w.y);
  o.clip = frame.viewProj * vec4f(o.w, 1.0);
  let nl = vec2f(dir.x / I.s.x, dir.y / I.s.z);
  let nw = M * nl;
  o.n = select(vec3f(nw.x, (select(0.5, 1.4, r == 1u)) / I.s.y, nw.y), vec3f(tilt.x, 1.0 / I.s.y, tilt.y), r == 2u);
  o.c = vec4f(I.c.rgb, near);
  o.l = vec4f(loc / I.p.w + sd, y);
  return o;
}
@fragment fn fs(i: SmOut) -> @location(0) vec4f {
  var n = normalize(i.n + vec3f(0.0, 1e-4, 0.0));
  let cr = cross(dpdx(i.w), dpdy(i.w)); let cl = length(cr);
  if (cl > 1e-12) { let fn_ = cr / cl; n = normalize(mix(n, fn_ * select(1.0, -1.0, dot(fn_, n) < 0.0), 0.2)); }
  let y = clamp(i.l.w, -0.4, 1.2);
  let m = vnoise3(i.l.xyz * 2.5); let near = saturate(i.c.a);
  let up = smoothstep(-0.05, 0.4, y);
  var alb = i.c.rgb * (0.85 + 0.3 * m);
  alb = mix(alb, ${v3(C.sand)}, (1.0 - up) * 0.6);
  if (near > 0.0) {
    let q = i.l.xyz * 7.0; let e3 = vec3f(vnoise3(q), vnoise3(q + 11.3), vnoise3(q + 5.7)) - 0.5;
    let crust = vnoise3(i.l.xyz * 1.7 + 3.0);
    alb *= 1.0 + near * (e3.x * 0.7 - 0.12 - 0.2 * smoothstep(0.45, 0.7, crust));
    n = normalize(n + e3 * near * 0.9);
  }
  alb *= mix(${K.foot}, 1.08, smoothstep(0.0, 0.9, y));
  var s = defaultSurface(clamp(alb, vec3f(0.0), vec3f(1.0)), n);
  s.roughness = 0.9; s.specular = 0.05; s.ao = mix(0.6, 1.0, smoothstep(0.0, 0.8, y));
  let away = 1.0 - saturate(dot(n, frame.sunDir.xyz));
  s.emission = s.albedo * ambientIrradiance(i.w, vec3f(0.0, 1.0, 0.0)) * (0.35 * away * s.ao / PI);
  return vec4f(shadeSurface(s, i.w), 1.0);
}
`;
}

const MAX_CHIPS = 60000;

export function scatterChips(F, mb, P) {
  const C = P.chips,
    { nx, nz, cell, minX, minZ } = F;
  let s = 0x2545f491;
  const R = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [],
    tiles = [],
    T = 16;
  const view = F.view;
  for (let tj = 0; tj < nz - 1; tj += T)
    for (let ti = 0; ti < nx - 1; ti += T) {
      const first = out.length / 12;
      let lo = 1e9,
        hi = -1e9;
      for (let j = Math.max(tj, 8); j < Math.min(tj + T, nz - 9); j++)
        for (let i = Math.max(ti, 8); i < Math.min(ti + T, nx - 9); i++) {
          const k = j * nx + i,
            dens = mb[k * 4 + 2] / 255;
          if (dens < 0.08 || (F.occ && F.occ[k]) || out.length >= MAX_CHIPS * 12) continue;
          let n = C.density * dens * Math.sqrt(dens) * cell * cell;
          const x0 = minX + i * cell,
            z0 = minZ + j * cell;
          if (view?.camDist) {
            const dc = view.camDist(x0, z0);
            if (dc > 26) n *= 0.25;
          }
          const gx = (F.height[k + 1] - F.height[k - 1]) / (2 * cell),
            gz = (F.height[k + nx] - F.height[k - nx]) / (2 * cell);
          if (gx * gx + gz * gz > 0.5) continue;
          const gx0 = x0 + R() * cell,
            gz0 = z0 + R() * cell;
          while (R() < n) {
            n -= 1;
            const spread = R() < 0.6;
            const x = spread ? gx0 + (R() + R() - 1) * 0.2 : x0 + R() * cell,
              z = spread ? gz0 + (R() + R() - 1) * 0.2 : z0 + R() * cell;
            const u = R(),
              r = C.size * (0.55 + 1.0 * u * u) * (0.75 + 0.4 * dens);
            const y = F.surfaceAt ? F.surfaceAt(x, z) : F.height[k];
            const stub = R() < C.stubs;
            const sx = stub ? 1.5 + R() * 0.9 : 1.0 + R() * 0.4,
              sy = stub ? 0.55 + R() * 0.2 : 0.55 + R() * 0.4,
              sz = stub ? 0.55 + R() * 0.15 : 0.75 + R() * 0.25;
            const t = R(),
              ao = F.ao ? 0.55 + 0.45 * F.ao[k] : 1,
              v = (0.92 + R() * 0.16) * ao;
            out.push(
              x,
              y - r * 0.1,
              z,
              r,
              sx,
              sy,
              sz,
              R() * 6.2832,
              ...[0, 1, 2].map((c) => (C.a[c] + (C.b[c] - C.a[c]) * t) * v),
              R() * 90,
            );
            if (y < lo) lo = y;
            if (y > hi) hi = y;
          }
        }
      const count = out.length / 12 - first;
      if (count)
        tiles.push({
          first,
          count,
          x: minX + (ti + T / 2) * cell,
          z: minZ + (tj + T / 2) * cell,
          y: (lo + hi) / 2,
          r: T * cell * 0.75 + (hi - lo) / 2 + 0.3,
        });
    }
  return { data: new Float32Array(out), tiles };
}

export function chipsPipeline(engine, P) {
  const bgl = engine.device.createBindGroupLayout({
    label: 'sandChips',
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }],
  });
  return {
    bgl,
    pipe: engine.createPipeline({
      label: 'sandChips',
      wgsl: chipsWGSL(P),
      bindGroupLayouts: [bgl],
      buffers: [],
      cullMode: 'back',
    }),
  };
}

export function createChips(engine, pl, F, mb, P) {
  const { data, tiles } = scatterChips(F, mb, P);
  const { device } = engine;
  const buf = device.createBuffer({
    label: 'sandChips',
    size: Math.max(48, data.byteLength),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  if (data.byteLength) device.queue.writeBuffer(buf, 0, data);
  const bg = device.createBindGroup({ layout: pl.bgl, entries: [{ binding: 0, resource: { buffer: buf } }] });
  const ib = device.createBuffer({
    size: (INDEX.length * 2 + 4) & ~3,
    usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
  });
  const idx = new Uint16Array(ib.size / 2);
  idx.set(INDEX);
  device.queue.writeBuffer(ib, 0, idx);
  const maxD = P.chips.size * 1.8 * P.chips.far,
    vis = [],
    planes = new Float32Array(24);
  return {
    count: data.length / 12,
    buf: {
      destroy() {
        buf.destroy();
        ib.destroy();
      },
    },
    update(cam) {
      vis.length = 0;
      frustumPlanes(engine.viewProj, planes);
      for (const t of tiles) {
        const lim = maxD + t.r;
        if ((t.x - cam[0]) ** 2 + (t.y - cam[1]) ** 2 + (t.z - cam[2]) ** 2 > lim * lim) continue;
        let ok = true;
        for (let p = 0; p < 24; p += 4)
          if (planes[p] * t.x + planes[p + 1] * t.y + planes[p + 2] * t.z + planes[p + 3] < -t.r) {
            ok = false;
            break;
          }
        if (!ok) continue;
        const L = vis.length;
        if (L && vis[L - 2] + vis[L - 1] === t.first) vis[L - 1] += t.count;
        else vis.push(t.first, t.count);
      }
    },
    draw(pass) {
      if (!vis.length) return;
      pass.setPipeline(pl.pipe);
      pass.setBindGroup(2, bg);
      pass.setIndexBuffer(ib, 'uint16');
      for (let q = 0; q < vis.length; q += 2) pass.drawIndexed(INDEX.length, vis[q + 1], 0, 0, vis[q]);
    },
  };
}
