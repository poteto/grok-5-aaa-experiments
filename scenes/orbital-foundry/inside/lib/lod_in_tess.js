import * as Gm from './lod_in_geo.js';
import { densify, interpolate } from './lod_in_densify.js';
import { tessWgsl, PATCH, CAGE, SRCW, JOB } from './lod_in_tessw.js';
import { oct, half, half2 } from './mesh_geom.js';
import { R, warn } from './lod_in_reg.js';
const cfg = R.cfg,
  TOP = 4;
export const nvOf = (l) => {
  const n = 1 << l;
  return ((n + 1) * (n + 2)) / 2;
};
const NVS = [3, 6, 15, 45, 153],
  PER = [0, 8, 4, 1, 1],
  LV = (c) => (c <= 1.02 ? 1 : c <= 2.02 ? 2 : c <= 3.02 ? 3 : 4);
const gidx = (i, j, n) => i * (n + 1) - (i * (i + 1)) / 2 + i + j;

const fns = [],
  libs = new Set(),
  taken = new Set(),
  bad = new Set();
let fnCode = '';
function addFn(d) {
  let code = String(d.wgsl || ''),
    lib = d.lib ? String(d.lib) : '';
  const key = lib + '\n' + code + '\n' + (d.entry || '');
  let i = fns.indexOf(key);
  if (i >= 0) return i + 1;
  i = fns.length;
  fns.push(key);
  const names = [...lib.matchAll(/\b(?:fn|const|struct|alias|var<private>)\s+(\w+)/g)].map((m) => m[1]);
  if (lib && !libs.has(lib) && names.some((n) => taken.has(n))) {
    const re = new RegExp(`\\b(${names.join('|')})\\b`, 'g'),
      to = `$1_l${i}`;
    lib = lib.replace(re, to);
    code = code.replace(re, to);
  } else for (const n of names) taken.add(n);
  if (lib && !libs.has(lib)) {
    libs.add(lib);
    fnCode += lib + '\n';
  }
  let call;
  const m = /fn\s+(\w+)\s*\(\s*\w+\s*:\s*LsIn\s*\)\s*->\s*(f32|vec[234]f)/.exec(code),
    o = /fn\s+(\w+)\s*\(\s*\w+\s*:\s*vec3f\s*,\s*\w+\s*:\s*vec3f\s*,\s*\w+\s*:\s*vec2f\s*,\s*\w+\s*:\s*f32\s*\)/.exec(
      code,
    );
  if (d.entry) {
    if (!libs.has(code)) {
      libs.add(code);
      fnCode += code + '\n';
    }
    call = d.entry;
  } else if (m) {
    if (!libs.has(code)) {
      libs.add(code);
      fnCode += code + '\n';
    }
    call = `${m[1]}(s)${m[2] === 'f32' ? '' : '.x'}`;
  } else if (o) {
    if (!libs.has(code)) {
      libs.add(code);
      fnCode += code + '\n';
    }
    call = `${o[1]}(s.p, s.n, s.uv, s.wear)`;
  } else call = null;
  fnCode += `fn lir_${i}(s: LsIn) -> f32 { ${call ? `return ${call};` : /\breturn\b/.test(code) ? code : `return ${code};`} }\n`;
  return i + 1;
}
export const canTess = (d) => cfg.gpu !== false;
/*                                                                                                          */
export function* fieldSteps(m, src, o) {
  const d = src.displace,
    layers = [d, ...(d.layers || [])].filter((L) => L.fn || L.map || L.height);
  const gpu = d.wgsl ? addFn(d) : 0,
    hasField = !!(gpu || layers.length);
  const smooth = d.smooth ?? (hasField ? 0 : 0.75);
  const edge = typeof d.edge === 'number' && d.edge > 0 ? d.edge : o.edge;
  let C = m,
    B = null;
  const lim = Math.max(edge, 0.001) * (1 << TOP) * 1.5;
  let long = false;
  {
    const P = m.positions,
      I = m.indices;
    for (let t = 0; t < I.length && !long; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3;
      if ((P[a] - P[b]) ** 2 + (P[a + 1] - P[b + 1]) ** 2 + (P[a + 2] - P[b + 2]) ** 2 > lim * lim * 2) long = true;
    }
  }
  if (long && o.room !== 0) {
    const D = densify(
      { positions: m.positions, normals: m.normals, indices: m.indices },
      { edge: lim * 1.6, maxTriangles: m.indices.length / 3 + (o.room || 60000), maxPasses: 8 },
    );
    C = { n: D.positions.length / 3, positions: D.positions, normals: D.normals, indices: D.indices };
    for (const k in Gm.CH) if (m[k]) C[k] = interpolate(D, m[k], Gm.CH[k][0], Gm.CH[k][0], 0, !!Gm.CH[k][1]);
    B = D.own;
    yield;
  }
  const n = C.n,
    P = C.positions,
    N = C.normals,
    I = C.indices,
    nT = I.length / 3;
  const W = Gm.weld({ positions: P, indices: I }),
    id = W.id,
    nw = W.count;
  const GN = new Float32Array(nw * 3),
    first = new Int32Array(nw).fill(-1),
    hard = new Uint8Array(nw);
  for (let i = 0; i < n; i++) {
    const g = id[i];
    if (first[g] < 0) first[g] = i;
    else {
      const f = first[g] * 3;
      if (N[f] * N[i * 3] + N[f + 1] * N[i * 3 + 1] + N[f + 2] * N[i * 3 + 2] < 0.8) hard[g] = 1;
    }
    for (let k = 0; k < 3; k++) GN[g * 3 + k] += N[i * 3 + k];
  }
  for (let g = 0; g < nw; g++) {
    const q = g * 3,
      l = Math.hypot(GN[q], GN[q + 1], GN[q + 2]);
    if (l > 1e-3) {
      GN[q] /= l;
      GN[q + 1] /= l;
      GN[q + 2] /= l;
    } else {
      const i = first[g] * 3;
      GN[q] = N[i];
      GN[q + 1] = N[i + 1];
      GN[q + 2] = N[i + 2];
    }
  }
  yield;
  const wt = new Float32Array(nw).fill(1),
    held = new Uint8Array(nw);
  if (o.lock && d.pinBorder !== false) for (let i = 0; i < m.n; i++) if (o.lock[i]) held[id[i]] = 1;
  if (d.pinBorder !== false) {
    const cnt = new Uint32Array(nw + 1);
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) cnt[Math.min(id[I[t + k]], id[I[t + ((k + 1) % 3)]]) + 1]++;
    for (let g = 0; g < nw; g++) cnt[g + 1] += cnt[g];
    const to = new Int32Array(I.length),
      fl = cnt.slice(0, nw);
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = id[I[t + k]],
          b = id[I[t + ((k + 1) % 3)]];
        to[fl[a < b ? a : b]++] = a < b ? b : a;
      }
    for (let g = 0; g < nw; g++) {
      const s = cnt[g],
        e = cnt[g + 1];
      if (e - s > 24) to.subarray(s, e).sort();
      for (let i = s; i < e; i++) {
        let c = 0;
        if (e - s > 24) c = (i > s && to[i - 1] === to[i]) || (i + 1 < e && to[i + 1] === to[i]) ? 2 : 1;
        else for (let j = s; j < e; j++) if (to[j] === to[i]) c++;
        if (c === 1) {
          held[g] = 1;
          held[to[i]] = 1;
        }
      }
    }
  }
  const dist = (a, b) => {
    a = first[a] * 3;
    b = first[b] * 3;
    return Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
  };
  let me = 0,
    cnt = 0;
  for (let t = 0; t < I.length; t += 21) {
    me += dist(id[I[t]], id[I[t + 1]]);
    cnt++;
  }
  me /= cnt || 1;
  let any = false;
  for (let g = 0; g < nw; g++)
    if (held[g]) {
      any = true;
      break;
    }
  if (any) {
    const fade = d.fade ?? Math.max(me * 1.2, 0.004),
      D2 = new Float32Array(nw).fill(fade);
    for (let g = 0; g < nw; g++) if (held[g]) D2[g] = 0;
    const rel = (a, b) => {
      if (D2[a] >= fade && D2[b] >= fade) return;
      const l = dist(a, b);
      if (D2[a] + l < D2[b]) D2[b] = D2[a] + l;
      else if (D2[b] + l < D2[a]) D2[a] = D2[b] + l;
    };
    for (let s = 0; s < 3; s++) {
      yield;
      for (let q = 0; q < I.length; q += 3) {
        const t = s & 1 ? I.length - 3 - q : q,
          a = id[I[t]],
          b = id[I[t + 1]],
          c = id[I[t + 2]];
        rel(a, b);
        rel(b, c);
        rel(c, a);
      }
    }
    for (let g = 0; g < nw; g++) {
      const x = D2[g] / fade;
      wt[g] = x * x * (3 - 2 * x);
    }
  }
  const at = { u: 0, v: 0, vertex: 0, edge, mask: 0, ao: 1, part: '' };
  const root = (i) => (m.map ? m.map[i < m.n ? i : 0] : i);
  const fill = (i) => {
    at.u = C.uvs[i * 2];
    at.v = C.uvs[i * 2 + 1];
    at.vertex = root(i);
    at.edge = edge;
    at.mask = C.edges ? C.edges[i] : 0;
    at.ao = C.ao[i];
    o.fill(at, C, i);
  };
  const hold = Gm.pinOf(d.pin ?? src.pin);
  const pinFn = typeof (d.pin ?? src.pin) === 'function' && !gpu;
  if (hold && !pinFn)
    for (let g = 0; g < nw; g++) {
      const i = first[g];
      if (typeof (d.pin ?? src.pin) === 'function') fill(i);
      wt[g] *= 1 - hold(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], at);
    }
  const baseOf = B || Int32Array.from({ length: nT }, (_, t) => t);
  const F = {
    src,
    d,
    m,
    C,
    B,
    id,
    nw,
    GN,
    wt,
    first,
    baseOf,
    nT,
    gpu,
    layers,
    edge,
    smooth,
    mode: o.mode,
    o,
    at,
    fill,
    hold: pinFn ? hold : null,
    hasField,
  };
  F.reach = d.depth ?? src.reach ?? o.reach;
  F.far = src.farError ?? F.reach;
  F.drive = d.drive || (d.layers || []).find((L) => L.drive)?.drive || null;
  F.top = Math.max(1, Math.min(TOP, d.maxLevel || TOP));
  F.cap = d.maxTriangles || src.maxTriangles || 0;
  return F;
}
const bc = [0, 0, 0];
function bary(m, t, x, y, z) {
  const P = m.positions,
    a = m.indices[t * 3] * 3,
    b = m.indices[t * 3 + 1] * 3,
    c = m.indices[t * 3 + 2] * 3;
  const ux = P[b] - P[a],
    uy = P[b + 1] - P[a + 1],
    uz = P[b + 2] - P[a + 2],
    vx = P[c] - P[a],
    vy = P[c + 1] - P[a + 1],
    vz = P[c + 2] - P[a + 2],
    wx = x - P[a],
    wy = y - P[a + 1],
    wz = z - P[a + 2];
  const d00 = ux * ux + uy * uy + uz * uz,
    d01 = ux * vx + uy * vy + uz * vz,
    d11 = vx * vx + vy * vy + vz * vz,
    d20 = wx * ux + wy * uy + wz * uz,
    d21 = wx * vx + wy * vy + wz * vz,
    den = d00 * d11 - d01 * d01 || 1e-30;
  bc[1] = (d11 * d20 - d01 * d21) / den;
  bc[2] = (d00 * d21 - d01 * d20) / den;
  bc[0] = 1 - bc[1] - bc[2];
  return bc;
}
/*                                                                                                    */
export function cluster(F, size) {
  const m = F.m,
    P = m.positions,
    I = m.indices,
    nb = I.length / 3,
    of = new Int32Array(nb),
    cells = new Map(),
    out = [];
  const maxP = 256,
    per = new Uint32Array(nb);
  for (let t = 0; t < F.nT; t++) per[F.baseOf[t]]++;
  for (let t = 0; t < nb; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    const k =
      (Math.floor((P[a] + P[b] + P[c]) / 3 / size) + 512) * 1048576 +
      (Math.floor((P[a + 1] + P[b + 1] + P[c + 1]) / 3 / size) + 512) * 1024 +
      Math.floor((P[a + 2] + P[b + 2] + P[c + 2]) / 3 / size) +
      512;
    let q = cells.get(k);
    if (!q || q.np + per[t] > maxP) {
      cells.set(k, (q = { tris: [], patches: [], np: 0 }));
      out.push(q);
    }
    q.tris.push(t);
    q.np += per[t];
  }
  out.forEach((q, i) => {
    for (const t of q.tris) of[t] = i;
  });
  for (let t = 0; t < F.nT; t++) out[of[F.baseOf[t]]].patches.push(t);
  return out;
}
class Arena {
  constructor(n) {
    this.n = n;
    this.free = [[0, n]];
    this.used = 0;
  }
  takeHigh(k) {
    for (let i = this.free.length - 1; i >= 0; i--) {
      const f = this.free[i];
      if (f[1] >= k) {
        f[1] -= k;
        const a = f[0] + f[1];
        if (!f[1]) this.free.splice(i, 1);
        this.used += k;
        return a;
      }
    }
    return -1;
  }
  take(k, lim = Infinity) {
    for (let i = 0; i < this.free.length; i++) {
      const f = this.free[i];
      if (f[0] + k > lim) break;
      if (f[1] >= k) {
        const a = f[0];
        f[0] += k;
        f[1] -= k;
        if (!f[1]) this.free.splice(i, 1);
        this.used += k;
        return a;
      }
    }
    return -1;
  }
  give(a, k) {
    if (!k) return;
    this.used -= k;
    const F = this.free;
    let i = 0;
    while (i < F.length && F[i][0] < a) i++;
    F.splice(i, 0, [a, k]);
    if (i + 1 < F.length && a + k === F[i + 1][0]) {
      F[i][1] += F[i + 1][1];
      F.splice(i + 1, 1);
    }
    if (i > 0 && F[i - 1][0] + F[i - 1][1] === a) {
      F[i - 1][1] += F[i][1];
      F.splice(i, 1);
    }
  }
}
export { Arena };
export const tessSize = (baseTris, sampleMB = 12) => {
  const P = Math.min(400000, Math.ceil(baseTris * 0.9) + 10000),
    C = Math.ceil(P * 0.7);
  return {
    P,
    C,
    S: Math.floor(sampleMB * 262144),
    bytes: (P * PATCH + C * CAGE + 81920) * 4 + sampleMB * 1048576 + 100000 * JOB * 4,
  };
};
export function makeTess(device, scene, stride, baseTris, sampleMB = 12) {
  const Q = device.queue,
    U = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
  const Z = tessSize(baseTris, sampleMB),
    MAXS = 512,
    MAXD = 1 << 16,
    MAXJ = 100000,
    nS = Z.S;
  let MAXP = Z.P,
    MAXC = Z.C;
  const oD = MAXS * SRCW,
    oC = oD + MAXD;
  let oP = oC + MAXC * CAGE,
    oS = oP + MAXP * PATCH;
  let buf = device.createBuffer({ label: 'lod tess', size: (oS + nS) * 4, usage: U });
  const jb = device.createBuffer({ label: 'lod tess jobs', size: MAXJ * JOB * 4, usage: U }),
    ub = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const J = new Uint32Array(MAXJ * JOB),
    J2 = new Uint32Array(MAXJ * JOB),
    UA = new ArrayBuffer(80),
    UU = new Uint32Array(UA),
    UF = new Float32Array(UA);
  const samples = new Arena(nS),
    baked = new Set();
  let nSrc = 0,
    nD = 0,
    nC = 0,
    nP = 0,
    nj = 0,
    pipe = null,
    bind = null,
    built = -1,
    pending = null,
    failed = false,
    anyBake = false;
  const T = {
    get bytes() {
      return buf.size + jb.size;
    },
    ok: () => !!pipe,
    get jobs() {
      return nj;
    },
  };
  T.compile = () => {
    if (built === fns.length) return pending;
    built = fns.length;
    const count = built;
    device.pushErrorScope('validation');
    const mod = device.createShaderModule({ label: 'lod tess', code: tessWgsl(fnCode, count) });
    device.popErrorScope().catch(() => {});
    const L = device.createBindGroupLayout({
        entries: [0, 1, 2, 3, 4, 5, 6].map((binding) => ({
          binding,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: !binding ? 'uniform' : binding < 5 ? 'storage' : 'read-only-storage' },
        })),
      }),
      layout = device.createPipelineLayout({ bindGroupLayouts: [L] });
    return (pending = Promise.all(
      [1, 2, 3, 4].map((i) =>
        device.createComputePipelineAsync({
          label: 'lod_tess' + i,
          layout,
          compute: { module: mod, entryPoint: 'lod_tess' + i },
        }),
      ),
    ).then(
      (p) => {
        if (built === count || !pipe) {
          pipe = p;
          pipe.L = L;
          bind = null;
        }
      },
      (e) => {
        warn('generated relief failed to compile', e);
        failed = true;
        if (count) {
          for (let i = 1; i <= count; i++) bad.add(i);
          fnCode = '';
          fns.length = 0;
          for (let i = 0; i < count; i++) {
            fns.push('x' + i);
            fnCode += `fn lir_${i}(s: LsIn) -> f32 { return 0.0; }\n`;
          }
          built = -1;
          return T.compile();
        }
      },
    ));
  };
  function grow(c, p) {
    const C2 = Math.max(MAXC, Math.ceil((nC + c) * 1.3)),
      P2 = Math.max(MAXP, Math.ceil((nP + p) * 1.3)),
      oP2 = oC + C2 * CAGE,
      oS2 = oP2 + P2 * PATCH;
    const nb = device.createBuffer({ label: 'lod tess', size: (oS2 + nS) * 4, usage: U }),
      enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(buf, 0, nb, 0, (oC + nC * CAGE) * 4);
    if (nP) enc.copyBufferToBuffer(buf, oP * 4, nb, oP2 * 4, nP * PATCH * 4);
    enc.copyBufferToBuffer(buf, oS * 4, nb, oS2 * 4, nS * 4);
    Q.submit([enc.finish()]);
    buf.destroy();
    buf = nb;
    MAXC = C2;
    MAXP = P2;
    oP = oP2;
    oS = oS2;
    bind = null;
  }
  /*                                            */
  T.steps = function* (F, size) {
    const { C, m, d, id, mode, o, fill } = F,
      P = C.positions,
      N = C.normals,
      I = C.indices;
    const split = !!F.B && mode === 0,
      nc = C.n;
    if (nSrc >= MAXS) {
      warn('generated relief: too many sources');
      return null;
    }
    if (nC + nc > MAXC || nP + F.nT > MAXP) grow(nc, F.nT);
    const c0 = nC,
      p0 = nP;
    nC += nc;
    nP += F.nT;
    const s = nSrc++,
      sb = new ArrayBuffer(SRCW * 4),
      su = new Uint32Array(sb),
      sfl = new Float32Array(sb);
    su[0] = F.gpu;
    su[1] = mode;
    sfl[2] = F.smooth;
    sfl[3] = d.gain ?? 1;
    sfl[4] = Math.max(d.maxOut || 0, d.maxIn || 0, (d.depth || F.reach) * 1.5, 1e-4);
    sfl[5] = d.normals ?? 1;
    const cv = d.gcav ?? d.ao ?? d.cavity;
    sfl[6] = typeof cv === 'number' ? cv : cv === true ? 0.5 : 0;
    {
      const K = d.params || d.k;
      if (K?.length) for (let i = 0; i < Math.min(4, K.length); i++) sfl[7 + i] = +K[i] || 0;
    }
    fill(0);
    if (F.at.extra) for (let i = 0; i < 4; i++) sfl[16 + i] = +F.at.extra[i] || 0;
    if (d.data?.length && nD + d.data.length <= MAXD) {
      su[12] = oD + nD;
      Q.writeBuffer(buf, (oD + nD) * 4, Float32Array.from(d.data));
      nD += d.data.length;
    }
    const flat = [].concat(F.src.flat || []);
    su[14] = (flat.includes('edges') || flat.includes('mask') ? 1 : 0) | (split ? 2 : 0);
    sfl[15] = F.edge * 0.5;
    Q.writeBuffer(buf, s * SRCW * 4, sb);
    const cl = cluster(F, size);
    const cbuf = new ArrayBuffer(nc * CAGE * 4),
      cu = new Uint32Array(cbuf),
      cf = new Float32Array(cbuf);
    const pbuf = new Uint32Array(F.nT * PATCH),
      pf = new Float32Array(pbuf.buffer);
    const put = (k, i, b9, aux) => {
      const w = k * CAGE,
        g = id[i];
      cf[w] = P[i * 3];
      cf[w + 1] = P[i * 3 + 1];
      cf[w + 2] = P[i * 3 + 2];
      cu[w + 3] = oct(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
      cf[w + 4] = C.uvs[i * 2];
      cf[w + 5] = C.uvs[i * 2 + 1];
      cf[w + 6] = mode === 2 ? aux : C.edges[i];
      cf[w + 7] = C.ao[i];
      cu[w + 8] = g;
      cu[w + 9] = b9;
      cu[w + 10] = oct(F.GN[g * 3], F.GN[g * 3 + 1], F.GN[g * 3 + 2]);
      cf[w + 11] = F.wt[g];
    };
    const mark = (f, i) => {
      if (f == null) return null;
      if (typeof f !== 'function') return f;
      F.fill(i);
      return f(F.at, i);
    };
    for (let i = 0; i < C.n; i++) {
      if (mode === 2) {
        const a = mark(d.aux, i);
        put(i, i, oct(C.tan[i * 3], C.tan[i * 3 + 1], C.tan[i * 3 + 2]), a ?? C.aux[i]);
      } else put(i, i, 0, 0);
    }
    F.cl = cl;
    F.c0 = c0;
    F.p0 = p0;
    F.s = s;
    F.pw = new Int32Array(F.nT * 3);
    F.plen = new Float32Array(F.nT);
    F.vc = new Float32Array(F.nw);
    F.vs = new Float32Array(F.nw);
    F.vn = new Uint16Array(F.nw);
    F.vz = new Uint8Array(F.nw);
    F.deg = new Uint16Array(F.nw);
    for (let t = 0; t < I.length; t++) F.deg[id[I[t]]]++;
    let k = 0;
    for (const q of cl) {
      q.F = F;
      q.k0 = k;
      q.n = q.patches.length;
      q.bl = 0;
      q.smp = -1;
      q.c = 0;
      q.job = null;
      q.seen = 0;
      let L = 0,
        live = 0;
      for (const t of q.patches) {
        const w = k * PATCH,
          bt = F.baseOf[t] * 3,
          a = I[t * 3];
        for (let e = 0; e < 3; e++) {
          const i = I[t * 3 + e];
          if (split) {
            const b = bary(m, bt / 3, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
            let x = Math.max(0, Math.min(1, b[1])),
              y = Math.max(0, Math.min(1 - x, b[2]));
            pbuf[w + 12 + e] = (Math.round(x * 65535) | (Math.round(y * 65535) << 16)) >>> 0;
          }
          pbuf[w + e] = c0 + i;
          pbuf[w + 3 + e] = mode === 2 ? 0 : o.v0 + m.map[m.indices[bt + e]];
          F.pw[k * 3 + e] = id[i];
        }
        pbuf[w + 6] = s;
        let user = 0;
        if (d.user != null) {
          F.fill(a);
          user = (typeof d.user === 'function' ? d.user(F.at) : d.user) | 0;
        }
        pbuf[w + 15] = user >>> 0;
        if (mode === 2) {
          const sl = mark(d.slot, a);
          pbuf[w + 9] = sl != null ? (C.tag[a] | ((sl & 1023) << 22)) >>> 0 : C.tag[a];
          pf[w + 10] = C.bext[a * 2];
          pf[w + 11] = C.bext[a * 2 + 1];
          if (F.gpu) {
            const mi = o.mat(C.tag[a] & 1023);
            pf[w + 12] = mi[0];
            pbuf[w + 13] = mi[1];
          }
        } else {
          pbuf[w + 9] = o.p0 + C.pid[a];
          pbuf[w + 10] = C.ext[a];
          pbuf[w + 11] = ((o.group?.[C.pid[a]] || 0) << 16) >>> 0;
        }
        const A = a * 3,
          B = I[t * 3 + 1] * 3,
          Cc = I[t * 3 + 2] * 3,
          ux = P[B] - P[A],
          uy = P[B + 1] - P[A + 1],
          uz = P[B + 2] - P[A + 2],
          vx = P[Cc] - P[A],
          vy = P[Cc + 1] - P[A + 1],
          vz = P[Cc + 2] - P[A + 2];
        const len = Math.sqrt(Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx));
        F.plen[k] = len;
        L += len;
        if (F.wt[F.pw[k * 3]] + F.wt[F.pw[k * 3 + 1]] + F.wt[F.pw[k * 3 + 2]] > 0) live++;
        k++;
      }
      q.len = L / Math.max(1, q.n);
      q.dead = !live;
      q.rec = pbuf.subarray(q.k0 * PATCH, k * PATCH);
      q.top = F.top;
      if ((k & 4095) < q.n) yield;
      if (F.cap > 0 && q.n) {
        const room = Math.max(F.cap * Math.min(1, Math.max(q.n / F.nT, (size / 0.45) ** 2)) * 1.5, q.n * 4);
        while (q.top > 1 && q.n * (1 << (2 * q.top)) > room) q.top--;
      }
    }
    Q.writeBuffer(buf, (oC + c0 * CAGE) * 4, cbuf);
    globalThis.__mf?.(cbuf);
    Q.writeBuffer(buf, (oP + p0 * PATCH) * 4, pbuf);
    F.order = new Int32Array(F.nT);
    k = 0;
    for (const q of cl) for (const t of q.patches) F.order[k++] = t;
    F.bake = !F.gpu && F.layers.length > 0;
    if (F.bake) anyBake = true;
    return cl;
  };
  function* bake(q, l, W = 1) {
    const F = q.F,
      C = F.C,
      P = C.positions,
      I = C.indices,
      n = 1 << l,
      nv = nvOf(l),
      at = F.at,
      d = F.d;
    let out = new Uint32Array(nv * q.n * W);
    const L = F.layers.map((x) => ({ fn: x.fn, S: x.map ? (x.__s ||= Gm.sampler(x.map)) : null, H: x.height }));
    const sh = d.ao,
      cvv = sh == null ? d.cavity : null,
      qq = sh ?? cvv,
      AS = qq?.data ? Gm.sampler(qq) : null,
      AF = typeof qq === 'function' ? qq : null,
      kk = qq === true ? 0.5 : typeof qq === 'number' ? qq : 0;
    const edge = q.len / n;
    let o = 0,
      peak = 0,
      low = 0;
    for (let z = 0; z < q.n; z++) {
      const t = F.order[q.k0 + z],
        a = I[t * 3],
        b = I[t * 3 + 1],
        c = I[t * 3 + 2],
        ga = F.id[a],
        gb = F.id[b],
        gc = F.id[c];
      const wa = F.wt[ga],
        wb = F.wt[gb],
        wc = F.wt[gc];
      if (wa + wb + wc <= 0) {
        o += nv * W;
        continue;
      }
      F.fill(a);
      at.edge = edge;
      const bt = F.baseOf[t] * 3,
        M = F.m;
      at.vertex = M.map ? M.map[M.indices[bt]] : M.indices[bt];
      let h0 = 0,
        h1 = 0,
        h2 = 0;
      for (const y of L)
        if (y.H) {
          const g = (e) => y.H[F.o.hmap[M.indices[bt + e]] - (F.o.hv0 || 0)] || 0;
          h0 += g(0);
          h1 += g(1);
          h2 += g(2);
        }
      const anyH = h0 || h1 || h2;
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const y = i / n,
            zz = j / n,
            x = 1 - y - zz,
            w = wa * x + wb * y + wc * zz;
          if (w <= 0) {
            o += W;
            continue;
          }
          const px = P[a * 3] * x + P[b * 3] * y + P[c * 3] * zz,
            py = P[a * 3 + 1] * x + P[b * 3 + 1] * y + P[c * 3 + 1] * zz,
            pz = P[a * 3 + 2] * x + P[b * 3 + 2] * y + P[c * 3 + 2] * zz;
          const G = F.GN;
          let nx = G[ga * 3] * x + G[gb * 3] * y + G[gc * 3] * zz,
            ny = G[ga * 3 + 1] * x + G[gb * 3 + 1] * y + G[gc * 3 + 1] * zz,
            nz = G[ga * 3 + 2] * x + G[gb * 3 + 2] * y + G[gc * 3 + 2] * zz;
          const nl = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
          nx *= nl;
          ny *= nl;
          nz *= nl;
          at.u = C.uvs[a * 2] * x + C.uvs[b * 2] * y + C.uvs[c * 2] * zz;
          at.v = C.uvs[a * 2 + 1] * x + C.uvs[b * 2 + 1] * y + C.uvs[c * 2 + 1] * zz;
          at.ao = C.ao[a] * x + C.ao[b] * y + C.ao[c] * zz;
          if (C.edges) at.mask = C.edges[a] * x + C.edges[b] * y + C.edges[c] * zz;
          let h = 0,
            ox = 0,
            oy = 0,
            oz = 0;
          if (anyH) {
            if (F.B) {
              const r = bary(M, bt / 3, px, py, pz);
              h = h0 * r[0] + h1 * r[1] + h2 * r[2];
            } else h = h0 * x + h1 * y + h2 * zz;
          }
          for (let e = 0; e < L.length; e++) {
            const Y = L[e];
            if (Y.S) h += Y.S(at.u, at.v);
            if (Y.fn) {
              const r = Y.fn(px, py, pz, nx, ny, nz, at);
              if (typeof r === 'number') h += r;
              else if (r) {
                ox += r[0] || 0;
                oy += r[1] || 0;
                oz += r[2] || 0;
                if (W === 1) return yield* bake(q, l, 2);
              }
            }
          }
          let ww = w;
          if (F.hold) ww *= 1 - F.hold(px, py, pz, at);
          h = (h || 0) * ww;
          if (W === 2) {
            ox = ox * ww + nx * h;
            oy = oy * ww + ny * h;
            oz = oz * ww + nz * h;
            h = ox * nx + oy * ny + oz * nz;
          }
          if (h > peak) peak = h;
          else if (-h > peak) peak = -h;
          if (h < low) low = h;
          let occ = 0;
          if (AF || AS) {
            const v = AS ? AS(at.u, at.v) : +AF(px, py, pz, nx, ny, nz, at);
            if (isFinite(v)) occ = Math.min(1, Math.max(0, cvv != null ? v : 1 - v)) * ww;
          } else if (kk && h < 0) occ = kk * Math.min(1, -h / Math.max(F.reach, 1e-5));
          if (W === 2) {
            out[o++] = half2(ox, oy);
            out[o++] = half2(oz, occ);
          } else out[o++] = half2(h, occ);
        }
      if ((z & 3) === 3) yield;
    }
    return { out, peak, W, low };
  }
  const free = (q) => {
    if (q.smp >= 0) samples.give(q.smp, q.ns);
    q.smp = -1;
    q.bl = 0;
    baked.delete(q);
  };
  const kept = new Map();
  let keptN = 0;
  const remember = (q, B) => {
    const C = (q.cache ||= []);
    if (C[B.lv]) return;
    C[B.lv] = B;
    kept.set(B, q);
    keptN += B.out.length;
    for (const [o, p] of kept) {
      if (keptN <= 8e6) break;
      kept.delete(o);
      keptN -= o.out.length;
      if (p.cache?.[o.lv] === o) p.cache[o.lv] = undefined;
    }
  };
  const place = (q, B, frame, strict) => {
    const { out, peak, W, low, lv } = B;
    free(q);
    let at = samples.take(out.length);
    if (at < 0 && strict) {
      for (const b of [...baked]) if (b.seen < frame) free(b);
      at = samples.take(out.length);
    }
    while (at < 0) {
      let old = null;
      for (const b of baked) if (b.seen < frame && (!old || b.seen < old.seen)) old = b;
      if (!old) break;
      free(old);
      at = samples.take(out.length);
    }
    if (at < 0) {
      q.full = true;
      return false;
    }
    q.full = false;
    q.smp = at;
    q.ns = out.length;
    q.bl = lv;
    q.peak = peak;
    q.low = low;
    baked.add(q);
    Q.writeBuffer(buf, (oS + at) * 4, out);
    const nv = nvOf(lv);
    for (let z = 0; z < q.n; z++) {
      q.rec[z * PATCH + 7] = at + z * nv * W;
      q.rec[z * PATCH + 8] = lv | 8 | (W === 2 ? 16 : 0);
    }
    Q.writeBuffer(buf, (oP + (q.F.p0 + q.k0) * PATCH) * 4, q.rec);
    return true;
  };
  const check = (q) => {
    if (q.F.gpu && bad.size && bad.has(q.F.gpu) && q.F.layers.length) {
      q.F.gpu = 0;
      q.F.bake = anyBake = true;
    }
  };
  /*                                                       */
  T.need = (q, l) => {
    check(q);
    return q.F.bake && !q.dead && !q.bad ? nvOf(l) * q.n * 2 : 0;
  };
  T.room = nS;
  T.size = (q, l) => nvOf(l) * q.n;
  /*                                                                                                   */
  T.keep = (q, l, frame) => {
    if (!T.prepare(q, l, Infinity, frame, true)) return false;
    if (q.cache?.[l]) q.kept = q.cache[l];
    return true;
  };
  T.show = (q, frame) => {
    const B = q.kept;
    if (!B) return !q.F.bake;
    q.seen = frame;
    return q.bl === B.lv || place(q, B, frame, true);
  };
  T.drop = (frame) => {
    for (const b of [...baked]) if (b.seen < frame) free(b);
  };
  T.clear = () => {
    for (const b of [...baked]) free(b);
  };
  /*                                                                                                                                          */
  T.prepare = (q, l, until, frame, strict) => {
    q.seen = frame;
    check(q);
    if (!q.F.bake || q.dead) return true;
    if (strict) {
      if (q.bad) return false;
      if (q.bl === l) return true;
      try {
        const C = (q.cache ||= []);
        let B = C[l];
        if (!B) {
          const it = bake(q, l);
          for (;;) {
            const r = it.next();
            if (r.done) {
              B = C[l] = { ...r.value, lv: l };
              break;
            }
          }
        }
        q.job = null;
        return place(q, B, frame, true);
      } catch (e) {
        warn(`${q.F.name || 'displace'} failed`, e);
        q.bad = true;
        q.job = null;
        return false;
      }
    }
    if (q.bl >= l || q.bad) return !q.bad;
    if (q.cache?.[l]) {
      q.job = null;
      return place(q, q.cache[l], frame);
    }
    if (!q.job) {
      const to = until === Infinity || (!q.bl && l <= 2) ? l : q.bl ? Math.min(l, q.bl + 1) : 1;
      if (performance.now() > until) return q.bl > 0;
      q.job = { l: to, it: bake(q, to) };
    }
    try {
      for (;;) {
        if (performance.now() > until) break;
        const r = q.job.it.next();
        if (!r.done) continue;
        const lv = q.job.l;
        q.job = null;
        const B = { ...r.value, lv };
        remember(q, B);
        if (!place(q, B, frame)) return false;
        break;
      }
    } catch (e) {
      warn(`${q.F.name || 'displace'} failed`, e);
      q.bad = true;
      q.job = null;
      return false;
    }
    return q.bl > 0;
  };
  T.begin = () => {
    nj = 0;
    same = false;
    sent = false;
  };
  let same = false,
    sent = false;
  T.again = () => {
    same = sent;
  };
  /*                                                        */
  T.level = (q, k, edgePx, T0) => {
    const F = q.F;
    if (q.dead) return 0;
    const b = F.src.bias || 1,
      vis = (F.far * k) / (T0 * b);
    if (vis <= 1 && !F.src.keep) return 0;
    const t = Math.max(F.edge, (edgePx * (b < 1 ? 0.4 + 0.6 * b : b)) / k);
    let c = Math.log2(q.len / t) + 0.35;
    if (!F.src.keep) c = Math.min(c, (vis - 1) * 2.5);
    return Math.max(0, Math.min(q.top, c));
  };
  T.tris = (q, c) => {
    const l = Math.ceil(c - 0.02);
    return l > 0 ? q.n * (1 << (2 * l)) : 0;
  };
  /*                                                                                                                         */
  T.emit = (F, list, alloc, drive) => {
    const { vc, vs, vn, pw } = F;
    for (const [q, c] of list)
      for (let e = q.k0 * 3, z = e + q.n * 3; e < z; e++) {
        const g = pw[e];
        vs[g] += c;
        vn[g]++;
      }
    for (const [q] of list)
      for (let e = q.k0 * 3, z = e + q.n * 3; e < z; e++) {
        const g = pw[e];
        vc[g] = vn[g] < F.deg[g] ? 0 : vs[g] / vn[g];
      }
    const out = [],
      dr = half(drive) << 16;
    for (const [q] of list) {
      let nv = 0,
        nt = 0,
        any = false;
      for (let p = q.k0; p < q.k0 + q.n; p++) {
        const c = Math.max(vc[pw[p * 3]], vc[pw[p * 3 + 1]], vc[pw[p * 3 + 2]]);
        if (c > 0.02) any = true;
        const l = LV(c);
        nv += NVS[l];
        nt += 1 << (2 * l);
      }
      const A = any && nj + q.n <= MAXJ ? alloc(nv, nt * 3) : null;
      if (!A) {
        out.push(null);
        continue;
      }
      let v = A[0],
        i = A[1];
      for (let p = q.k0; p < q.k0 + q.n; p++) {
        const a = vc[pw[p * 3]],
          b = vc[pw[p * 3 + 1]],
          c = vc[pw[p * 3 + 2]],
          l = LV(Math.max(a, b, c)),
          j = nj++ * JOB;
        J[j] = F.p0 + p;
        J[j + 1] = v;
        J[j + 2] = i;
        J[j + 3] = l;
        J[j + 4] = half2(a, b);
        J[j + 5] = (half(c) | dr) >>> 0;
        v += NVS[l];
        i += 3 << (2 * l);
      }
      out.push([A[1], nt * 3]);
    }
    for (const [q] of list)
      for (let e = q.k0 * 3, z = e + q.n * 3; e < z; e++) {
        const g = pw[e];
        vs[g] = 0;
        vn[g] = 0;
        vc[g] = 0;
      }
    return out;
  };
  T.encode = (enc, t) => {
    if (!nj || !pipe) {
      sent = false;
      return;
    }
    if (same && bind) {
      UF[8] = t || 0;
      Q.writeBuffer(ub, 32, UA, 32, 4);
      run(enc);
      return;
    }
    bind ||= device.createBindGroup({
      layout: pipe.L,
      entries: [ub, scene.bs[0], scene.bs[1], scene.bs[2], scene.prev, buf, jb].map((b, binding) => ({
        binding,
        resource: { buffer: b },
      })),
    });
    const cnt = [0, 0, 0, 0, 0],
      at = [0, 0, 0, 0, 0];
    for (let j = 0; j < nj; j++) cnt[J[j * JOB + 3]]++;
    for (let l = 1; l <= 4; l++) {
      at[l] = at[l - 1] + cnt[l - 1];
      UU[11 + l] = at[l];
      UU[15 + l] = cnt[l];
    }
    for (let j = 0; j < nj * JOB; j += JOB) {
      const o = at[J[j + 3]]++ * JOB;
      for (let k = 0; k < JOB; k++) J2[o + k] = J[j + k];
    }
    UU.set([scene.defBase, stride, 0, oC, oP, 0, oS, nj]);
    UF[8] = t || 0;
    UF[9] = anyBake ? 1 : 0;
    Q.writeBuffer(ub, 0, UA);
    Q.writeBuffer(jb, 0, J2, 0, nj * JOB);
    sent = true;
    run(enc);
  };
  const run = (enc) => {
    const p = enc.beginComputePass({ label: 'lod tess' });
    p.setBindGroup(0, bind);
    for (let l = 1; l <= 4; l++) {
      const c = UU[15 + l];
      if (!c) continue;
      const g = Math.ceil(c / PER[l]);
      p.setPipeline(pipe[l - 1]);
      p.dispatchWorkgroups(Math.min(g, 32768), Math.ceil(g / 32768));
    }
    p.end();
  };
  T.dispose = () => {
    buf.destroy();
    jb.destroy();
    ub.destroy();
  };
  T.register = (d) => {
    if (d?.wgsl) addFn(d);
  };
  return T;
}
/*                                                                             */
export function cpuMesh(m, src, o, most = 120000) {
  const it = fieldSteps(m, src, { ...o, room: 0 }),
    F = (() => {
      for (;;) {
        const r = it.next();
        if (r.done) return r.value;
      }
    })();
  const { C, id, GN, wt, at, d } = F,
    P = C.positions,
    I = C.indices,
    nT = I.length / 3;
  let len = 0;
  for (let t = 0; t < nT; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3;
    len += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
  }
  len /= nT || 1;
  let l = Math.max(1, Math.min(F.top, Math.round(Math.log2(len / F.edge))));
  while (l > 1 && nT * 4 ** l > most) l--;
  const n = 1 << l,
    nv = nvOf(l),
    N = nv * nT,
    L = F.layers.map((x) => ({ fn: x.fn, S: x.map ? Gm.sampler(x.map) : null, H: x.height }));
  const out = {
    n: N,
    positions: new Float32Array(N * 3),
    normals: new Float32Array(N * 3),
    uvs: new Float32Array(N * 2),
    ao: new Float32Array(N),
    edges: new Float32Array(N),
    pid: new Uint32Array(N),
    ext: new Uint32Array(N),
    indices: new Uint32Array(nT * n * n * 3),
    B: { tri: new Uint32Array(N * 3), bary: new Float32Array(N * 3) },
  };
  let io = 0;
  for (let t = 0; t < nT; t++) {
    const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]],
      o0 = t * nv;
    F.fill(v[0]);
    at.edge = len / n;
    const H = v.map((i) => L.reduce((s, y) => s + (y.H ? y.H[o.hmap[m.map[i]] - (o.hv0 || 0)] || 0 : 0), 0));
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const b = [(n - i - j) / n, i / n, j / n],
          q = o0 + gidx(i, j, n),
          mix = (A, s, k) => A[v[0] * s + k] * b[0] + A[v[1] * s + k] * b[1] + A[v[2] * s + k] * b[2];
        const p = [0, 1, 2].map((k) => mix(P, 3, k));
        let D = [0, 1, 2].map(
          (k) => GN[id[v[0]] * 3 + k] * b[0] + GN[id[v[1]] * 3 + k] * b[1] + GN[id[v[2]] * 3 + k] * b[2],
        );
        const dl = Math.hypot(...D) || 1;
        D = D.map((x) => x / dl);
        let w = wt[id[v[0]]] * b[0] + wt[id[v[1]]] * b[1] + wt[id[v[2]]] * b[2];
        at.u = mix(C.uvs, 2, 0);
        at.v = mix(C.uvs, 2, 1);
        at.ao = mix(C.ao, 1, 0);
        at.mask = mix(C.edges, 1, 0);
        if (F.hold && w > 0) w *= 1 - F.hold(p[0], p[1], p[2], at);
        let h = H[0] * b[0] + H[1] * b[1] + H[2] * b[2];
        const off = [0, 0, 0];
        if (w > 0)
          for (const y of L) {
            if (y.S) h += y.S(at.u, at.v);
            if (y.fn) {
              const r = y.fn(p[0], p[1], p[2], D[0], D[1], D[2], at);
              if (typeof r === 'number') h += r;
              else if (r) for (let k = 0; k < 3; k++) off[k] += r[k] || 0;
            }
          }
        for (let k = 0; k < 3; k++) {
          out.positions[q * 3 + k] = p[k] + (off[k] + D[k] * (h || 0)) * w * (d.gain ?? 1);
          out.normals[q * 3 + k] = mix(C.normals, 3, k);
          out.B.tri[q * 3 + k] = v[k];
          out.B.bary[q * 3 + k] = b[k];
        }
        out.uvs[q * 2] = at.u;
        out.uvs[q * 2 + 1] = at.v;
        out.ao[q] = at.ao;
        out.edges[q] = at.mask;
        out.pid[q] = C.pid[v[0]];
        out.ext[q] = C.ext[v[0]];
        if (i + j < n) {
          const a = q,
            c = o0 + gidx(i + 1, j, n);
          out.indices.set([a, c, a + 1], io);
          io += 3;
          if (i + j + 1 < n) {
            out.indices.set([c, c + 1, a + 1], io);
            io += 3;
          }
        }
      }
  }
  return out;
}
