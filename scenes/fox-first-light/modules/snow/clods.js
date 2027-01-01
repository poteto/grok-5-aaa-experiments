import { COMMON_WGSL, SHADOW_PASS_WGSL } from '../../engine/common.js';
import { shader, indexBuffer, storageBuffer } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE, DEPTH_FORMAT } from '../../engine/renderer.js';
import { rng } from '../../engine/math.js';
import { CLUMP_FLOATS } from './sim.js';

function ico(sub) {
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ];
  let I = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2,
    3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ];
  const nz = (v) => {
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  };
  V = V.map(nz);
  for (let s = 0; s < sub; s++) {
    const m = new Map(),
      J = [];
    const mid = (a, b) => {
      const k = Math.min(a, b) * 99999 + Math.max(a, b);
      if (!m.has(k)) {
        m.set(k, V.length);
        V.push(nz(V[a].map((x, i) => x + V[b][i])));
      }
      return m.get(k);
    };
    for (let i = 0; i < I.length; i += 3) {
      const [a, b, c] = [I[i], I[i + 1], I[i + 2]],
        d = mid(a, b),
        e = mid(b, c),
        f = mid(c, a);
      J.push(a, d, f, d, b, e, f, e, c, d, e, f);
    }
    I = J;
  }
  return { V, I };
}

function shapes(NV, sub, seed) {
  const { V, I } = ico(sub),
    nv = V.length,
    out = new Float32Array(NV * nv * 8),
    idx = [];
  for (let s = 0; s < NV; s++) {
    const R = rng(seed * 31 + s * 7 + 1);
    let q0 = s * 977 + 13;
    const jit = () => {
      q0 = (Math.imul(q0, 1664525) + 1013904223) >>> 0;
      return q0 / 4294967296;
    };
    const rd = () => {
      const a = R() * 6.283,
        z = R() * 2 - 1,
        q = Math.sqrt(1 - z * z);
      return [q * Math.cos(a), z, q * Math.sin(a)];
    };
    const lobes = [[0, 0, 0, 0.62]];
    for (let q = 0; q < 7; q++) {
      const d = rd(),
        o = 0.35 + 0.3 * R();
      lobes.push([d[0] * o, d[1] * o * 0.8, d[2] * o, 0.3 + 0.25 * R()]);
    }
    const crumbs = Array.from({ length: 26 }, () => [...rd(), 0.06 + 0.12 * R(), 0.2 + 0.25 * R()]);
    const cuts = Array.from({ length: 3 }, () => [...rd(), 0.55 + 0.3 * R()]);
    const asp = [1.0 + 0.5 * R(), 0.75 + 0.25 * R(), 0.8 + 0.3 * R()];
    let rad = V.map((v) => {
      let r = 0.3;
      for (const [x, y, z, R2] of lobes) {
        const b = v[0] * x + v[1] * y + v[2] * z,
          disc = b * b - (x * x + y * y + z * z) + R2 * R2;
        if (disc > 0) {
          const t = b + Math.sqrt(disc);
          r = 0.5 * (r + t + Math.sqrt((r - t) ** 2 + 0.02));
        }
      }
      for (const [x, y, z, h] of cuts) {
        const d = v[0] * x + v[1] * y + v[2] * z;
        if (d > 0.2) {
          const lim = h / d;
          r = 0.5 * (r + lim - Math.sqrt((r - lim) ** 2 + 0.02));
        }
      }
      return r;
    });
    const mean = rad.reduce((x, y) => x + y) / rad.length;
    rad = rad.map((r) => Math.min(1.5, (r / mean) * 0.93));
    const cr = V.map((v) => {
      let h = 0;
      for (const [x, y, z, hh, w] of crumbs) {
        const d = 1 - (v[0] * x + v[1] * y + v[2] * z);
        h = Math.max(h, hh * Math.sqrt(Math.max(0, 1 - d / (w * w * 1.3))));
      }
      return h + (jit() - 0.5) * 0.04;
    });
    const P = V.map((v, i) => {
      const r = rad[i] + cr[i] - 0.03;
      return [v[0] * r * asp[0], v[1] * r * asp[1], v[2] * r * asp[2], (cr[i] - 0.05) * 1.5 + (rad[i] - 0.93) * 0.4];
    });
    const N = V.map(() => [0, 0, 0]);
    for (let i = 0; i < I.length; i += 3) {
      const [a, b, c] = [P[I[i]], P[I[i + 1]], P[I[i + 2]]];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) N[I[i + k]][q] += n[q];
    }
    P.forEach((p, i) => {
      const l = Math.hypot(...N[i]) || 1;
      const m3 = [0, 1, 2].map((k) => N[i][k] / l + V[i][k] * 0.15);
      const l2 = Math.hypot(...m3);
      out.set([p[0], p[1], p[2], p[3], m3[0] / l2, m3[1] / l2, m3[2] / l2, 0], (s * nv + i) * 8);
    });
  }
  return { data: out, idx: Uint32Array.from(I), nv };
}

const CODE = /* wgsl */ `
@group(3) @binding(0) var<storage, read> CL: array<vec4f>;
@group(3) @binding(1) var<storage, read> LIST: array<u32>;
@group(3) @binding(2) var<storage, read> MESH: array<vec4f>;
struct Clod { c: vec3f, r: f32, m: mat3x3f, kind: f32, comp: f32, restK: f32, seed: f32, vel: vec3f };
fn flight(p0: vec3f, v0: vec3f, k: f32, a: f32) -> vec3f { let f = (1.0 - exp(-k * a)) / k; let vt = vec3f(0.0, -9.81 / k, 0.0); return p0 + vt * a + (v0 - vt) * f; }
fn rotm(ax: vec3f, an: f32) -> mat3x3f { let s = sin(an); let c = cos(an); let t = 1.0 - c; let x = ax.x; let y = ax.y; let z = ax.z;
  return mat3x3f(t*x*x+c, t*x*y+s*z, t*x*z-s*y, t*x*y-s*z, t*y*y+c, t*y*z+s*x, t*x*z+s*y, t*y*z-s*x, t*z*z+c); }
fn clodAt(id: u32, t: f32) -> Clod {
  let o = id * 5u; let A = CL[o]; let B = CL[o + 1u]; let C = CL[o + 2u]; let D = CL[o + 3u]; let E = CL[o + 4u];
  // layout: A=t0,tL,x,y B=z,r,vx,vy C=vz,k,seed,kind D=comp,spin,lx,ly E=lz,rest,gone
  let p0 = vec3f(A.zw, B.x); let v0 = vec3f(B.zw, C.x); let lp = vec3f(D.zw, E.x);
  let a = clamp(t - A.x, 0.0, max(A.y - A.x, 0.0));
  var c: Clod; c.seed = C.z; c.kind = C.w; c.comp = D.x; c.vel = v0;
  let hh = hash33(vec3f(C.z * 0.37, C.z * 1.3, 4.1) % 97.0);
  c.c = flight(p0, v0, C.y, a); c.r = B.y;
  let ax = normalize(hh - 0.5 + vec3f(0.01, 0.02, 0.03));
  let spin = (4.0 + 10.0 * hh.x) * sign(D.y + 0.001);
    c.m = rotm(ax, hh.y * 6.28 + spin * a);
    c.vel = (v0 + vec3f(0.0, 9.81 / C.y, 0.0)) * exp(-C.y * a) - vec3f(0.0, 9.81 / C.y, 0.0);
  if (t >= A.y) { c.vel = vec3f(0.0); }
  c.restK = 0.0;
  if (C.w > 3.5) { c.vel = vec3f(0.0); let g = smoothstep(0.0, 0.18, t - A.x); c.c = lp - vec3f(0.0, (1.0 - g) * B.y, 0.0); c.r = B.y * E.y * g; c.restK = 1.0; c.m = rotm(normalize(vec3f(hh.x - 0.5, 1.5, hh.z - 0.5)), hh.y * 6.28); }
  else if (t >= A.y) {
    if (E.y > 0.001) { let g = smoothstep(0.0, 0.07, t - A.y); c.c = mix(c.c, lp, g); c.r = B.y * mix(1.0, E.y, g); c.restK = g; }
    else { let g = saturate((t - A.y) / 0.1); c.c = lp - vec3f(0.0, g * B.y * 1.3, 0.0); c.r = B.y * (1.0 - g * 0.6) * step(g, 0.999); c.restK = g; }
  }
  c.r *= 1.0 - smoothstep(0.0, 0.08, t - E.z);
  return c;
}
struct ClV { wp: vec3f, n: vec3f, lp: vec3f, cav: f32 };
fn clodVert(c: Clod, id: u32, vi: u32) -> ClV {
  let s = ((id * 2654435761u) >> 7u) % NSH; let m = (s * (arrayLength(&MESH) / (NSH * 2u)) + vi) * 2u;
  let P = MESH[m]; let N = MESH[m + 1u].xyz;
  var q = c.m * P.xyz; var n = c.m * N;
  let sq = mix(1.0, 0.6, c.restK); q.y *= sq; n = normalize(vec3f(n.x, n.y / sq, n.z));
  // smear small fast clods along their path over the exposure
  let sp = length(c.vel); if (sp > 0.3) { let ax = c.vel / sp; let k = min(sp / 300.0 / max(c.r, 0.002), 0.9); q += ax * dot(q, ax) * k; q -= (q - ax * dot(q, ax)) * k * 0.2; }
  var o: ClV; o.wp = c.c + q * c.r * 1.12; o.n = n; o.lp = P.xyz * c.r; o.cav = P.w; return o;
}
struct CO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) lp: vec3f, @location(3) vel: vec2f, @location(4) @interpolate(flat) info: vec4f, @location(5) cav: f32, @location(6) @interpolate(flat) ctr: vec4f };
`;
const MAIN = (NV, NVER, NAME) => `
const NSH = ${NV}u;
fn Hl2(p: vec2f) -> f32 { return textureSampleLevel(fB, linearSmp, defUV(p), 1.0).z; }
@vertex fn ${NAME}(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> CO {
  let id = LIST[ii]; let t = frame.camPos.w;
  let c = clodAt(id, t); let w = clodVert(c, id, vi);
  let pc = clodAt(id, frame.misc.z).c;
  var o: CO; o.pos = frame.viewProj * vec4f(w.wp, 1.0); o.wp = w.wp; o.n = w.n; o.lp = w.lp + c.seed * 0.13; o.cav = w.cav;
  o.vel = velocityOf(frame.viewProjNJ * vec4f(w.wp, 1.0), frame.prevViewProjNJ * vec4f(w.wp + pc - c.c, 1.0));
  let uv = defUV(c.c.xz);
  var fv = vec3f(1.0, 1.0, 0.0);
  if (defInside(uv)) { let b = textureSampleLevel(fB, linearSmp, uv, 1.5); let cc = textureSampleLevel(fC, linearSmp, uv, 3.0); let a = textureSampleLevel(fA, linearSmp, uv, 0.0);
    let above = c.c.y - (baseH(c.c.xz) + a.r);
    let lift = smoothstep(c.r, c.r + 0.12, above);
    let up = Hl2(c.c.xz + normalize(frame.sunDir.xz) * c.r * 1.5);
    fv = mix(vec3f(max(b.z, up * 0.6), b.w, cc.b), vec3f(1.0, 1.0, 0.0), lift); }
  o.info = vec4f(fv, c.comp);
  o.ctr = vec4f((w.wp.y - c.c.y), c.r, c.restK, sunShadowCheap(c.c + vec3f(0.0, c.r * 1.5, 0.0) + frame.sunDir.xyz * c.r));
  return o;
}
@vertex fn ${NAME}S(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let id = LIST[ii]; return shadowPass.viewProj * vec4f(clodVert(clodAt(id, frame.camPos.w), id, vi).wp, 1.0);
}`;
const FS = /* wgsl */ `
@fragment fn clodFs(i: CO) -> GOut {
  let l = frame.sunDir.xyz; let E = frame.sunColor.rgb; let v = normalize(frame.camPos.xyz - i.wp);
  let n0 = normalize(i.n); let r = max(i.ctr.y, 0.003);
  let T = 0.3;
  let gx = dpdx(i.lp); let gy = dpdy(i.lp);
  let w = normalize(abs(n0) + 0.001);
  let s1 = textureSampleGrad(tRub, repSmp, i.lp.xy / T, gx.xy / T, gy.xy / T);
  let s2 = textureSampleGrad(tRub, repSmp, i.lp.zy / T + 0.5, gx.zy / T, gy.zy / T);
  let s3 = textureSampleGrad(tRub, repSmp, i.lp.xz / T + 0.3, gx.xz / T, gy.xz / T);
  var ww = w * w; ww /= (ww.x + ww.y + ww.z);
  let g = vec3f(s1.x, s1.y, 0.0) * ww.z + vec3f(0.0, s2.y, s2.x) * ww.x + vec3f(s3.x, 0.0, s3.y) * ww.y;
  let n = normalize(n0 - (g - n0 * dot(g, n0)) * 0.35);
  let comp = i.info.w * 0.5;
  let hz = textureSampleLevel(horizonTex, linearSmp, nearUV(i.wp.xz), 0.0).r;
  let vis = i.ctr.w * hz * i.info.x;
  let nl = dot(n, l);
  let fly = 1.0 - i.ctr.z;
  let air = fly;
  // wrap grows as the clod nears the diffusion length; torn loose snow in the air is porous
  let wr = clamp(optDiffuseRadius(comp).y * 1.6 / r + air * 0.3, 0.3, 0.9);
  let diff = max((nl + wr) / (1.0 + wr), 0.0) * 0.45;
  let nB = normalize(n + l * max(0.15 - nl, 0.0));
  let alb = TP.tune2.y;
  let ls = dot(E, vec3f(0.2126, 0.7152, 0.0722));
  let Ew = mix(E, vec3f(ls), 0.3 * air);
  let thru = optTrans(r * mix(1.6, 0.8, air), comp) * (1.0 - sat(nl + 0.2)) * (0.12 + 0.2 * air) * (0.7 + 1.2 * pow(max(dot(v, -l), 0.0), 3.0));
  var direct = Ew * vis * alb * (optBrdf(nB, l, v, comp, 0.8) * diff + thru);
  let V = clamp(i.info.y, 0.02, 1.0);
  let under = mix(0.86, 1.02, sat(i.ctr.x / r + 0.7) * (0.5 + 0.5 * sat(n.y + 0.6)));
  let occ = mix(1.05, under, i.ctr.z) * clamp(1.0 + i.cav * 0.5, 0.9, 1.08);
  let skyOpen = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let inCav = sat((1.0 - V) * 8.0);
  let form = mix(1.0, 0.72 + 0.32 * sat(n.y), TP.tune2.z);
  let skyL = mix(mix(skyIrradiance(n), skyOpen, 0.65), skyOpen * form * clamp(1.0 + 0.6 * dot(n - vec3f(0, 1, 0), normalize(vec3f(l.x, 0.9, l.z))), 0.65, 1.35), inCav);
  var amb = skyL * snowCavity(V, i.info.z, comp, TP.tune2.z) * optAlbedo(comp) * alb * occ;
  amb += snowBounce(E, comp) * optCavitySun(V, max(i.info.z, sqrt(1.0 / max(V, 0.03) - 1.0)), comp, l.y) * alb * l.y / PI * (1.0 - vis) * sunShadowCheap(i.wp + vec3f(0.0, 0.12, 0.0));
  // a torn aggregate inside a plume catches light scattered by its neighbours and the snowfield
  amb += skyOpen * 0.35 * air; direct += Ew * air * (0.025 + 0.03 * vis) * (0.5 + 0.5 * sunShadowCheap(i.wp + vec3f(0.0, 0.1, 0.0)));
  let col = direct + amb; setAmbientFraction(amb * snowAoShare(inCav) * mix(0.4, 1.0, i.ctr.z), col);
  return gOut(col, i.vel, normalize(n + v * max(0.1 - dot(n, v), 0.0)), 0.7, 1.0);
}`;

export function selectClods(cache, O = {}) {
  const C = cache.clumps.slice(),
    S = CLUMP_FLOATS,
    keep = [],
    air = O.clodAir ?? 0,
    restK = O.clodRest ?? 0.9;
  for (let i = 0; i < cache.count; i++) {
    const o = i * S,
      kind = C[o + 11],
      rad = C[o + 5],
      u = (C[o + 10] * 7.31) % 1,
      rest = C[o + 17] > 0;
    if (kind < 0.5 || rad < 0.006) continue;
    if (u > (rest ? restK : air)) continue;
    if (rest) {
      const x = C[o + 14],
        z = C[o + 16],
        t = C[o + 1] + 0.5,
        e = 0.018,
        at = (a, b) => cache.offset(x + a, z + b, t);
      const sl = Math.hypot(at(e, 0) - at(-e, 0), at(0, e) - at(0, -e)) / (2 * e);
      if (sl > 1.3) {
        if (kind > 2.5 || u > air * 0.5) continue;
        C[o + 17] = 0;
      } else C[o + 15] -= rad * C[o + 17] * 0.2;
    }
    if (rad > 0.012) C[o + 5] = 0.012 * Math.sqrt(rad / 0.012);
    if (!air) {
      C[o + 11] = 4;
      C[o] = C[o + 1];
    }
    keep.push(...C.subarray(o, o + S));
  }
  return Float32Array.from(keep);
}
export function createClods(r, cache, layout, sharedWGSL, seed, O) {
  const device = r.device,
    C = selectClods(cache, O),
    S = CLUMP_FLOATS,
    n = C.length / S;
  const buf = storageBuffer(device, n ? C : new Float32Array(S));
  const mk = (sub, nv) => {
    const sh = shapes(nv, sub, seed * 13 + 5);
    const list = new Uint32Array(Math.max(4, n)),
      lb = device.createBuffer({ size: list.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const L3 = (LOD.L3 ||= device.createBindGroupLayout({
      entries: [0, 1, 2].map((b) => ({ binding: b, visibility: 1, buffer: { type: 'read-only-storage' } })),
    }));
    const mb = storageBuffer(device, sh.data);
    const bg = device.createBindGroup({
      layout: L3,
      entries: [buf, lb, mb].map((b, i) => ({ binding: i, resource: { buffer: b } })),
    });
    const mod = (LOD.mod ||= shader(
      device,
      COMMON_WGSL + SHADOW_PASS_WGSL + sharedWGSL + CODE + MAIN(nv, sh.nv, 'cv') + FS,
      'clods',
    ));
    const pipe = (LOD.pipe ||= device.createRenderPipeline({
      layout: r.pipelineLayout([layout, L3]),
      vertex: { module: mod, entryPoint: 'cv' },
      fragment: { module: mod, entryPoint: 'clodFs', targets: OPAQUE_TARGETS },
      depthStencil: DEPTH_STATE,
      primitive: { cullMode: 'back' },
    }));
    const spipe = (LOD.spipe ||= device.createRenderPipeline({
      layout: r.pipelineLayout([layout, L3], true),
      vertex: { module: mod, entryPoint: 'cvS' },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'greater' },
      primitive: { cullMode: 'none' },
    }));
    return { list, lb, bg, pipe, spipe, ib: indexBuffer(device, sh.idx), ni: sh.idx.length, cnt: 0 };
  };
  const LOD = {};
  const lods = !n && O.perfLoad ? [] : [mk(1, 10), mk(2, 10)];
  const api = {
    on: true,
    update(f) {
      for (const L of lods) L.cnt = 0;
      if (!api.on) return;
      const t = f.time,
        cp = f.cam.position,
        k = r.height / (2 * Math.tan(f.cam.fovY / 2));
      const fw = f.fwd;
      for (let i = 0; i < n; i++) {
        const o = i * S;
        if (C[o] > t || t > C[o + 18] + 0.08) continue;
        const rest = t >= C[o + 1];
        if (rest && C[o + 17] === 0 && t > C[o + 1] + 0.1) continue;
        if (C[o + 5] < 0.005) continue;
        const x = rest ? C[o + 14] : C[o + 2],
          y = rest ? C[o + 15] : C[o + 3],
          z = rest ? C[o + 16] : C[o + 4];
        const dx = x - cp[0],
          dy = y - cp[1],
          dz = z - cp[2],
          d = dx * fw[0] + dy * fw[1] + dz * fw[2];
        if (d < (rest ? -1 : -2)) continue;
        const px = (C[o + 5] * k) / Math.max(d, 0.1);
        if (px < 0.4) continue;
        const L = lods[px > 5 ? 1 : 0];
        L.list[L.cnt++] = i;
      }
      for (const L of lods) if (L.cnt) device.queue.writeBuffer(L.lb, 0, L.list, 0, L.cnt);
    },
    draw(pass, bg, shadow) {
      for (const L of lods) {
        if (!L.cnt) continue;
        pass.setPipeline(shadow ? L.spipe : L.pipe);
        if (!shadow) pass.setBindGroup(1, r.emptyBG);
        pass.setBindGroup(2, bg);
        pass.setBindGroup(3, L.bg);
        pass.setIndexBuffer(L.ib, 'uint32');
        pass.drawIndexed(L.ni, L.cnt);
      }
    },
  };
  return api;
}
