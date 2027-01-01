import { v3, f } from './util.js';

export const STRIDE = 16;
export const INST = 16;

export function packInstance(out, o, it = {}) {
  if (it.matrix) {
    const m = it.matrix;
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 4; c++) out[o + r * 4 + c] = m.length === 16 ? m[c * 4 + r] : m[r * 4 + c];
  } else {
    const p = it.position || [it.x || 0, it.y || 0, it.z || 0],
      s = it.scale ?? 1,
      S = typeof s === 'number' ? [s, s, s] : s;
    let q = it.quat;
    if (!q) {
      const a = (it.rotY ?? it.yaw ?? 0) / 2;
      q = [0, Math.sin(a), 0, Math.cos(a)];
    }
    const [x, y, z, w] = q;
    out.set(
      [
        (1 - 2 * (y * y + z * z)) * S[0],
        2 * (x * y - z * w) * S[1],
        2 * (x * z + y * w) * S[2],
        p[0],
        2 * (x * y + z * w) * S[0],
        (1 - 2 * (x * x + z * z)) * S[1],
        2 * (y * z - x * w) * S[2],
        p[1],
        2 * (x * z - y * w) * S[0],
        2 * (y * z + x * w) * S[1],
        (1 - 2 * (x * x + y * y)) * S[2],
        p[2],
      ],
      o,
    );
  }
  const d = it.data || it.color;
  for (let k = 0; k < 4; k++) out[o + 12 + k] = d ? (d[k] ?? 1) : 1;
  return out;
}

export function interleave(g) {
  if (g.vertices && g.stride === STRIDE) return g.vertices;
  const P = g.positions || g.position;
  if (!P) throw new Error('geometry needs positions');
  const n = P.length / 3,
    V = new Float32Array(n * STRIDE);
  let N = g.normals || g.normal;
  const UV = g.uvs || g.uv,
    C = g.colors || g.color,
    E = g.extra;
  if (!N) {
    N = new Float32Array(n * 3);
    const I = g.indices;
    const cnt = I ? I.length : n;
    for (let t = 0; t < cnt; t += 3) {
      const a = (I ? I[t] : t) * 3,
        b = (I ? I[t + 1] : t + 1) * 3,
        c = (I ? I[t + 2] : t + 2) * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        N[k] += nx;
        N[k + 1] += ny;
        N[k + 2] += nz;
      }
    }
    for (let k = 0; k < n * 3; k += 3) {
      const l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1;
      N[k] /= l;
      N[k + 1] /= l;
      N[k + 2] /= l;
    }
  }
  const cs = C ? C.length / n : 0,
    es = E ? E.length / n : 0,
    cb = C instanceof Uint8Array ? 1 / 255 : 1;
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE;
    V[o] = P[i * 3];
    V[o + 1] = P[i * 3 + 1];
    V[o + 2] = P[i * 3 + 2];
    V[o + 3] = N[i * 3];
    V[o + 4] = N[i * 3 + 1];
    V[o + 5] = N[i * 3 + 2];
    if (UV) {
      V[o + 6] = UV[i * 2];
      V[o + 7] = UV[i * 2 + 1];
    }
    for (let k = 0; k < 4; k++) {
      V[o + 8 + k] = k < cs ? C[i * cs + k] * cb : 1;
      V[o + 12 + k] = k < es ? E[i * es + k] : 0;
    }
  }
  return V;
}

function sphereOf(V) {
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30];
  for (let i = 0; i < V.length; i += STRIDE)
    for (let k = 0; k < 3; k++) {
      const v = V[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  if (!V.length) return [0, 0, 0, 0];
  const c = lo.map((v, k) => (v + hi[k]) / 2);
  let r = 0;
  for (let i = 0; i < V.length; i += STRIDE) r = Math.max(r, Math.hypot(V[i] - c[0], V[i + 1] - c[1], V[i + 2] - c[2]));
  return [...c, r];
}

const LAYOUT = [
  {
    arrayStride: STRIDE * 4,
    attributes: [
      [0, 0, 'float32x3'],
      [1, 12, 'float32x3'],
      [2, 24, 'float32x2'],
      [3, 32, 'float32x4'],
      [4, 48, 'float32x4'],
    ].map(([shaderLocation, offset, format]) => ({ shaderLocation, offset, format })),
  },
];

const has = (code, fn) => new RegExp(`\\bfn\\s+${fn}\\s*\\(`).test(code || '');

function meshCode(m, code, o) {
  const tex = (t) => (t ? `textureSample(vk_map, ${o.clampMap ? 'sLinear' : 'sAniso'}, i.uv)` : 'vec4f(1.0)');
  const deform = has(code, 'deform');
  return /* wgsl */ `
struct vk_Inst { r0: vec4f, r1: vec4f, r2: vec4f, data: vec4f };
@group(1) @binding(0) var<storage, read> vk_inst: array<vk_Inst>;
@group(1) @binding(1) var<storage, read> vk_vis: array<u32>;
@group(1) @binding(2) var<uniform> vk_mat: array<vec4f, 8>;
${o.map ? '@group(1) @binding(3) var vk_map: texture_2d<f32>;' : ''}
${o.normalMap ? '@group(1) @binding(4) var vk_nmap: texture_2d<f32>;' : ''}
struct Vertex {
  pos: vec3f, normal: vec3f, local: vec3f, origin: vec3f, uv: vec2f, color: vec4f, extra: vec4f, inst: vec4f, id: u32
};
struct Frag {
  pos: vec3f, normal: vec3f, local: vec3f, origin: vec3f, uv: vec2f, color: vec4f, extra: vec4f, inst: vec4f, id: u32, front: bool, view: vec3f, dist: f32
};
fn material(k: i32) -> vec4f { return vk_mat[4 + k]; }
${o.map ? 'fn sampleMap(uv: vec2f) -> vec4f { return textureSample(vk_map, sAniso, uv); }\nfn sampleMapLevel(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(vk_map, sAniso, uv, lod); }' : ''}
${code || ''}
${deform ? '' : 'fn deform(v: Vertex, t: f32) -> Vertex { return v; }'}
${has(code, 'surface') ? '' : 'fn surface(i: Frag, s: Surface) -> Surface { return s; }'}
struct vk_VO {
  @builtin(position) clip: vec4f, @location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) uv: vec2f, @location(3) col: vec4f, @location(4) ext: vec4f,
  @location(5) @interpolate(flat) inst: vec4f, @location(6) loc: vec3f, @location(7) prev: vec3f, @location(8) @interpolate(flat) org: vec3f, @location(9) @interpolate(flat) id: u32
};
fn vk_vert(p: vec3f, n: vec3f, uv: vec2f, c: vec4f, e: vec4f, ii: u32) -> Vertex {
  let id = vk_vis[ii]; let I = vk_inst[id]; let q = vec4f(p, 1.0);
  var v: Vertex; v.pos = vec3f(dot(I.r0, q), dot(I.r1, q), dot(I.r2, q));
  v.normal = normalize(vec3f(dot(I.r0.xyz, n), dot(I.r1.xyz, n), dot(I.r2.xyz, n)) + vec3f(0.0, 1e-7, 0.0));
  v.local = p; v.origin = vec3f(I.r0.w, I.r1.w, I.r2.w); v.uv = uv; v.color = c; v.extra = e; v.inst = I.data;
  v.id = id; return v;
}
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) c: vec4f, @location(4) e: vec4f, @builtin(instance_index) ii: u32) -> vk_VO {
  let b = vk_vert(p, n, uv, c, e, ii); let v = deform(b, frame.time);
  var o: vk_VO; o.clip = toClip(v.pos); o.pos = v.pos; o.nrm = v.normal; o.uv = v.uv; o.col = v.color; o.ext = v.extra;
  o.inst = v.inst; o.loc = v.local; o.org = v.origin; o.id = v.id;
  o.prev = ${deform ? 'deform(b, frame.prevTime).pos' : 'v.pos'}; return o;
}
fn vk_frag(i: vk_VO, front: bool) -> Frag {
  var g: Frag; g.pos = i.pos; g.normal = normalize(i.nrm); ${o.doubleSided && o.flipBack !== false ? 'if (!front) { g.normal = -g.normal; }' : ''}
  g.local = i.loc; g.origin = i.org; g.uv = i.uv; g.color = i.col; g.extra = i.ext; g.inst = i.inst; g.id = i.id;
  g.front = front;
  let d = frame.camPos - i.pos; g.dist = length(d); g.view = d / max(g.dist, 1e-5); return g;
}
fn vk_surf(i: Frag, g0: vk_VO) -> Surface {
  var s = makeSurface(i.pos, i.normal); s.prevPos = g0.prev;
  let t = ${tex(o.map)};
  s.albedo = vk_mat[0].rgb * i.color.rgb * t.rgb ${o.instanceColor ? '* i.inst.rgb' : ''};
  s.alpha = vk_mat[0].a * i.color.a * t.a;
  s.roughness = vk_mat[1].x; s.metalness = vk_mat[1].y; s.specular = vk_mat[1].z; s.wrap = vk_mat[1].w;
  s.transmission = vk_mat[2].rgb; s.sheen = vk_mat[2].w; s.emission = vk_mat[3].rgb; s.shadowOffset = vk_mat[3].w;
  ${
    o.normalMap
      ? `{ let nm = textureSample(vk_nmap, sAniso, i.uv).xyz * 2.0 - 1.0;
    let dp1 = dpdx(i.pos); let dp2 = dpdy(i.pos); let du1 = dpdx(i.uv); let du2 = dpdy(i.uv);
    let p2 = cross(dp2, i.normal); let p1 = cross(i.normal, dp1);
    let T = p2 * du1.x + p1 * du2.x; let B = p2 * du1.y + p1 * du2.y; let k = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
    s.normal = normalize(mat3x3f(T * k, B * k, i.normal) * nm); }`
      : ''
  }
  return surface(i, s);
}
@fragment fn fs(i: vk_VO, @builtin(front_facing) front: bool) -> SurfaceOut {
  let g = vk_frag(i, front);
  ${has(code, 'alpha') ? 'let a0 = alpha(g); alphaClip(a0, g.pos); var s = vk_surf(g, i); s.alpha = a0; return shade(s);' : 'return shade(vk_surf(g, i));'}
}
${o.alphaMode ? `@fragment fn fsShadow(i: vk_VO, @builtin(front_facing) front: bool) { let g = vk_frag(i, front); alphaClip(${has(code, 'alpha') ? 'alpha(g)' : 'vk_surf(g, i).alpha'}, g.pos); }` : ''}
`;
}

export function createMeshes(E) {
  const d = E.device,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    layouts = new Map();
  const layoutFor = (map, nmap) => {
    const k = `${!!map}${!!nmap}`;
    if (!layouts.has(k))
      layouts.set(
        k,
        d.createBindGroupLayout({
          entries: [
            { binding: 0, visibility: VF, buffer: { type: 'read-only-storage' } },
            { binding: 1, visibility: VF, buffer: { type: 'read-only-storage' } },
            { binding: 2, visibility: VF, buffer: { type: 'uniform' } },
            ...(map ? [{ binding: 3, visibility: VF, texture: {} }] : []),
            ...(nmap ? [{ binding: 4, visibility: VF, texture: {} }] : []),
          ],
        }),
      );
    return layouts.get(k);
  };
  const geoCache = new WeakMap();
  const upload = (g) => {
    if (geoCache.has(g)) return geoCache.get(g);
    const V = g.interleaved || interleave(g),
      n = V.length / STRIDE;
    const I = g.indices
      ? g.indices instanceof Uint32Array
        ? g.indices
        : Uint32Array.from(g.indices)
      : Uint32Array.from({ length: n }, (_, i) => i);
    const vb = d.createBuffer({
      size: Math.max(64, V.byteLength),
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    d.queue.writeBuffer(vb, 0, V);
    const ib = d.createBuffer({
      size: Math.max(16, I.byteLength),
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
    });
    d.queue.writeBuffer(ib, 0, I);
    const r = { vb, ib, count: I.length, sphere: g.sphere || sphereOf(V) };
    geoCache.set(g, r);
    return r;
  };
  const view = (t) => (!t ? null : t instanceof GPUTexture ? t.createView() : t.view || t);
  return function addMesh(ctx, o) {
    const lods = (o.lods || [{ geometry: o.geometry || o.mesh || o, distance: 0 }]).map((l, i) => ({
      ...upload(l.geometry || l.mesh || l),
      distance: i ? l.distance : 0,
    }));
    let inst;
    if (o.instances instanceof Float32Array) inst = o.instances;
    else {
      const list = o.instances || [
        o.transform || { position: o.position, rotY: o.rotY, scale: o.scale, quat: o.quat, matrix: o.matrix },
      ];
      inst = new Float32Array(list.length * INST);
      list.forEach((it, i) => packInstance(inst, i * INST, it));
    }
    const count = inst.length / INST,
      sp = o.sphere || lods[0].sphere,
      pad = o.boundsPad ?? (has(o.code, 'deform') ? 0.5 : 0);
    const spheres = new Float32Array(count * 4);
    const fill = () => {
      for (let i = 0; i < count; i++) {
        const m = i * INST;
        for (let r = 0; r < 3; r++)
          spheres[i * 4 + r] =
            inst[m + r * 4] * sp[0] + inst[m + r * 4 + 1] * sp[1] + inst[m + r * 4 + 2] * sp[2] + inst[m + r * 4 + 3];
        spheres[i * 4 + 3] =
          sp[3] *
            Math.max(
              Math.hypot(inst[m], inst[m + 4], inst[m + 8]),
              Math.hypot(inst[m + 1], inst[m + 5], inst[m + 9]),
              Math.hypot(inst[m + 2], inst[m + 6], inst[m + 10]),
            ) +
          pad;
      }
    };
    fill();
    const m = o.material || {};
    const mat = new Float32Array(32);
    const setMat = (q) => {
      Object.assign(m, q);
      mat.set([
        ...(m.albedo || m.color || [0.5, 0.5, 0.5]).slice(0, 3),
        m.opacity ?? 1,
        m.roughness ?? 0.7,
        m.metalness ?? 0,
        m.specular ?? 0.04,
        m.wrap ?? 0,
        ...(m.transmission || [0, 0, 0]),
        m.sheen ?? 0,
        ...(m.emission || [0, 0, 0]),
        m.shadowOffset ?? 0,
      ]);
      (m.params || []).forEach((p, i) =>
        mat.set(typeof p === 'number' ? [p, 0, 0, 0] : [0, 1, 2, 3].map((k) => p[k] ?? 0), 16 + i * 4),
      );
    };
    setMat({});
    const ibuf = d.createBuffer({
      size: Math.max(64, inst.byteLength),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    if (count) d.queue.writeBuffer(ibuf, 0, inst);
    const ubuf = d.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ubuf, 0, mat);
    const map = view(m.map),
      nmap = view(m.normalMap),
      bgl = layoutFor(map, nmap);
    const alpha = o.alpha || m.alpha || (m.alphaTest !== undefined ? 'cutout' : 'opaque');
    const pass = o.pass || 'opaque';
    const cull = E.culler.create({
      spheres,
      lods: lods.map((l) => ({ count: l.count, distance: l.distance })),
      maxDistance: o.maxDistance,
      minDistance: o.minDistance,
      shadowDistance: o.shadowDistance,
      shadowLod: o.shadowLod,
      shadowLodBias: o.shadowLodBias,
      reflectionDistance: o.reflectionDistance,
      owner: ctx.name,
    });
    const groups = new Map();
    const group = (v, l) => {
      const k = v.key + l;
      let g = groups.get(k);
      if (!g) {
        g = d.createBindGroup({
          layout: bgl,
          entries: [
            { binding: 0, resource: { buffer: ibuf } },
            { binding: 1, resource: cull.indices(v, l) },
            { binding: 2, resource: { buffer: ubuf } },
            ...(map ? [{ binding: 3, resource: map }] : []),
            ...(nmap ? [{ binding: 4, resource: nmap }] : []),
          ],
        });
        groups.set(k, g);
      }
      return g;
    };
    const doubleSided = o.doubleSided ?? m.doubleSided ?? alpha !== 'opaque';
    const code = meshCode(m, o.code || m.code, {
      map,
      normalMap: nmap,
      doubleSided,
      flipBack: o.flipBack ?? m.flipBack,
      instanceColor: o.instanceColor,
      clampMap: m.clampMap,
      alphaMode: alpha !== 'opaque' && pass === 'opaque',
    });
    const dr = ctx.addDraw({
      label: o.label || 'mesh',
      code,
      pass,
      alpha,
      cutoff: o.cutoff ?? m.cutoff ?? m.alphaTest ?? 0.5,
      layouts: [bgl, ...(o.layouts || [])],
      buffers: LAYOUT,
      cull: doubleSided ? 'none' : o.cull || 'back',
      shadow: o.shadow ?? o.castShadow ?? (pass === 'opaque' ? 'static' : false),
      shadowCull: 'none',
      reflect: o.reflect,
      order: o.order,
      noise: o.noise ?? true,
      blend: o.blend,
      cullSet: cull,
      bake: o.bake,
      contactClass: o.contactClass,
      maxCascade: o.maxCascade,
      visible: o.visible,
      depthBias: o.depthBias,
      depthBiasSlopeScale: o.depthBiasSlopeScale,
      draw(p, v) {
        (o.bindGroups || []).forEach((g, i) => p.setBindGroup(2 + i, typeof g === 'function' ? g(v) : g));
        for (let l = 0; l < lods.length; l++) {
          if (l < 4 && !cull.any(v, l)) continue;
          p.setBindGroup(1, group(v, l));
          p.setVertexBuffer(0, lods[l].vb);
          p.setIndexBuffer(lods[l].ib, 'uint32');
          cull.draw(p, v, l);
        }
      },
    });
    dr.instances = inst;
    dr.count = count;
    dr.update = (arr) => {
      if (arr && arr !== inst) {
        if (arr instanceof Float32Array) inst.set(arr);
        else arr.forEach((it, i) => packInstance(inst, i * INST, it));
      }
      d.queue.writeBuffer(ibuf, 0, inst);
      fill();
      cull.update(spheres);
      if (dr.shadow === 'static') E.invalidateShadows();
    };
    dr.setMaterial = (q) => {
      setMat(q);
      d.queue.writeBuffer(ubuf, 0, mat);
    };
    return dr;
  };
}
