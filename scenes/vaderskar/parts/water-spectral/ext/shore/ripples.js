import { mipChain, runMips } from '../../fft.js';

const NBG = 20;
export const RIP = { N: 512, size: 12.8, cells: 10, per: 6 };

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GEN = /* wgsl */ `
struct Cfg { a: vec4f, b: vec4f };
struct Live { p: vec4f, q: vec4f, r: vec4f };
@group(0) @binding(0) var<uniform> C: Cfg;
@group(0) @binding(1) var<storage, read> Lv: array<Live>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
const G = ${RIP.cells}; const K = ${RIP.per}; const NN = ${RIP.N};
const CAP = 96;
var<workgroup> lp: array<vec4f, CAP>;
var<workgroup> lq: array<vec4f, CAP>;
var<workgroup> lr: array<vec4f, CAP>;
var<workgroup> mask: array<atomic<u32>, 3>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let S = C.a.y; let sh2 = C.a.z;
  let p = (vec2f(g.xy) + 0.5) / f32(NN) * S;
  let cs = S / f32(G);
  let c0 = vec2i(floor(p / cs));
  let lo = (vec2f(wg.xy) * 8.0 + 0.5) / f32(NN) * S; let hi = lo + 7.0 / f32(NN) * S;
  let cA = vec2i(floor(lo / cs)); let cB = vec2i(floor(hi / cs));
  let span = cB - cA + 3;
  let mid = 0.5 * (lo + hi); let rad = 4.96 / f32(NN) * S;
  let nc = span.x * span.y * K;
  for (var id0 = i32(li); id0 < nc; id0 += 64) {
    let cell = id0 / K; let k = id0 % K;
    let c = cA - 1 + vec2i(cell % span.x, cell / span.x); let w = (c + G) % G;
    let A = Lv[(w.y * G + w.x) * K + k];
    let ctr = A.p.xy + vec2f(c - w) * cs;
    let rel = mid - ctr; let d = A.p.zw;
    let e = max(abs(vec2f(dot(rel, d), dot(rel, vec2f(-d.y, d.x)))) - rad, vec2f(0.0)) * A.q.zw;
    if (dot(e, e) <= 3.0) { atomicOr(&mask[id0 >> 5], 1u << u32(id0 & 31)); }
  }
  workgroupBarrier();
  let m0 = atomicLoad(&mask[0]); let m1 = atomicLoad(&mask[1]); let m2 = atomicLoad(&mask[2]);
  let n0 = countOneBits(m0) + countOneBits(m1) + countOneBits(m2);
  for (var id0 = i32(li); id0 < nc; id0 += 64) {
    let wi = id0 >> 5; let bit = 1u << u32(id0 & 31);
    let mw = select(select(m0, m1, wi == 1), m2, wi == 2);
    if ((mw & bit) != 0u) {
      let o = countOneBits(mw & (bit - 1u)) + select(0u, countOneBits(m0), wi > 0) + select(0u, countOneBits(m1), wi > 1);
      let cell = id0 / K; let k = id0 % K;
      let c = cA - 1 + vec2i(cell % span.x, cell / span.x); let w = (c + G) % G;
      let A = Lv[(w.y * G + w.x) * K + k];
      lp[o] = vec4f(A.p.xy + vec2f(c - w) * cs, A.p.zw); lq[o] = A.q; lr[o] = vec4f(A.r.xy, vec2f(c));
    }
  }
  workgroupBarrier();
  var h = 0.0; var s = vec2f(0.0);
  for (var i = 0; i < ${NBG}; i++) {
    let A = Lv[G * G * K + i];
    let ev = A.q.xy; let ev2 = vec2f(-ev.y, ev.x);
    let ge = sin(dot(ev, p) + A.q.z) * sin(dot(ev2, p) + A.q.w);
    if (ge <= 0.0) { continue; }
    let th = dot(A.p.xy, p) + A.p.z;
    let env = A.p.w * smoothstep(0.0, 1.0, ge);
    let sn = sin(th); let cn = cos(th);
    let face = cn * (1.0 + sh2) / (1.0 + sh2 * abs(cn));
    h += env * sn * A.r.z;
    s += A.r.xy * env * (face + 0.5 * sh2 * sn * cn);
  }
  for (var i = 0u; i < n0; i++) {
    let R = lr[i];
    let dc = abs(vec2i(R.zw) - c0);
    if (dc.x > 1 || dc.y > 1) { continue; }
    let Ap = lp[i]; let Aq = lq[i];
    let rel = p - Ap.xy;
    let d = Ap.zw; let n = vec2f(-d.y, d.x);
    let x = dot(rel, d); let y = dot(rel, n);
    let ex = x * Aq.z; let ey = y * Aq.w;
    let e2 = ex * ex + ey * ey;
    if (e2 > 3.0) { continue; }
    let env = (exp(-e2 * 1.5) - 0.0111) * Aq.y;
    let kk = Aq.x;
    let th = kk * (x + R.y * y * y) + R.x;
    let sn = sin(th); let cn = cos(th);
    h += env * sn;
    let face = cn * (1.0 + sh2) / (1.0 + sh2 * abs(cn)) * (1.0 - 0.25 * sh2 * 0.5);
    let ds = env * (face + 0.3 * sh2 * sn * cn * 2.0) * kk;
    s += ds * (d + n * (2.0 * R.y * y));
  }
  textureStore(dst, g.xy, vec4f(h, s, dot(s, s)));
}`;

const STEP = /* wgsl */ `
struct Cfg { a: vec4f, b: vec4f };
struct Pk { p: vec4f, q: vec4f, r: vec4f };
@group(0) @binding(0) var<uniform> C: Cfg;
@group(0) @binding(1) var<storage, read> P: array<Pk>;
@group(0) @binding(2) var<storage, read_write> Lv: array<Pk>;
const G = ${RIP.cells}; const K = ${RIP.per};
fn hsh(v: vec3u) -> vec3f {
  var x = v * 1664525u + 1013904223u; x.x += x.y * x.z; x.y += x.z * x.x; x.z += x.x * x.y; x ^= x >> vec3u(16u);
  x.x += x.y * x.z; x.y += x.z * x.x; x.z += x.x * x.y; return vec3f(x >> vec3u(8u)) / 16777216.0;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let id = i32(g.x);
  if (id >= G * G * K) {
    if (id < G * G * K + ${NBG}) {
      let B = P[id]; let tb = C.a.x; let kb = length(B.p.xy);
      Lv[id] = Pk(vec4f(B.p.xy, B.p.w - B.p.z * tb, B.r.y * 1.3), vec4f(B.q.xy, B.q.w - B.q.z * tb, B.r.x - B.q.z * 0.3 * tb), vec4f(B.p.xy / kb, 1.0 / kb, 0.0));
    }
    return;
  }
  let cs = C.a.y / f32(G); let t = C.a.x;
  let A = P[id]; let cell = id / K; let c = vec2f(f32(cell % G), f32(cell / G));
  let ph = t / A.r.y + A.r.z; let cyc = floor(ph); let u = ph - cyc;
  let rn = hsh(vec3u(u32(id), u32(i32(cyc) + 100000), 7u));
  let ja = (rn.z - 0.5) * 0.7; let cj = cos(ja); let sj = sin(ja);
  let d = vec2f(A.p.z * cj - A.p.w * sj, A.p.z * sj + A.p.w * cj);
  let kk = A.q.x; let om = sqrt(9.81 * kk + 7.4e-5 * kk * kk * kk);
  let travel = min(0.5 * om / kk * A.r.y, cs * 0.4);
  let ctr = (c + 0.25 + 0.5 * rn.xy) * cs + d * (u - 0.5) * travel;
  Lv[id] = Pk(vec4f(ctr, d), vec4f(kk, 1.011 * sin(3.14159265 * u) * A.q.y, 1.0 / A.q.z, 1.0 / A.q.w), vec4f(A.r.x - (om * A.r.y - kk * travel) * u, A.r.w, 0.0, 0.0));
}`;

export function createRipples(device, cpipe, seed, mss = 0.006) {
  const { N, size, cells, per } = RIP,
    cs = size / cells,
    r = rng(seed * 977 + 5);
  const data = new Float32Array((cells * cells * per + NBG) * 12);
  const cl = Array.from({ length: 7 }, () => [r() * size, r() * size, 1.5 + r() * 2.5, 0.6 + r() * 1.2]);
  const energy = (x, y) => {
    let e = 0.4;
    for (const [cx, cy, rad, a] of cl) {
      let dx = Math.abs(x - cx),
        dy = Math.abs(y - cy);
      dx = Math.min(dx, size - dx);
      dy = Math.min(dy, size - dy);
      e += a * Math.exp(-(dx * dx + dy * dy) / (rad * rad));
    }
    return e;
  };
  let var2 = 0;
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++)
      for (let k = 0; k < per; k++) {
        const o = ((j * cells + i) * per + k) * 12;
        const fam = k % 3;
        const lam = fam === 0 ? 0.3 * 3.0 ** (r() ** 1.2) : fam === 1 ? 0.2 * 3.0 ** r() : 0.13 + r() * 0.16;
        const ang = fam === 0 ? (r() - 0.5) * 1.0 : fam === 1 ? 0.9 + (r() - 0.5) * 1.2 : (r() - 0.5) * 2.6;
        const kk = (2 * Math.PI) / lam;
        const along = Math.min(cs * 0.45, lam * (0.8 + r() * 0.6)),
          across = Math.min(cs * 0.55, lam * (1.4 + r() * 2.4));
        const steep =
          (0.3 + 1.6 * r() ** 2) * energy((i + 0.5) * cs, (j + 0.5) * cs) * (fam === 2 ? 0.6 : fam === 1 ? 0.8 : 1);
        const amp = steep / kk;
        var2 += (0.5 * steep * steep * ((Math.PI * along * across) / 3) * 0.5) / (size * size);
        data.set(
          [
            0,
            0,
            Math.cos(ang),
            Math.sin(ang),
            kk,
            amp,
            along,
            across,
            r() * 6.283,
            3 + r() * 4,
            r() * 10,
            (r() - 0.5) * 0.3,
          ],
          o,
        );
      }
  const sc = Math.sqrt((mss * 0.7) / var2);
  for (let i = 0; i < cells * cells * per; i++) data[i * 12 + 5] *= sc;
  const dk = (2 * Math.PI) / size;
  let bv = 0;
  const bg = [];
  for (let i = 0; i < NBG; i++) {
    const lam = 0.25 * Math.pow(5, (i + r()) / NBG);
    const ang = (i % 4 === 3 ? 1.2 : 0) + (r() + r() - 1) * 0.9;
    const n = size / lam;
    const kx = Math.round(Math.cos(ang) * n) * dk,
      ky = Math.round(Math.sin(ang) * n) * dk,
      kk = Math.hypot(kx, ky);
    const om = Math.sqrt(9.81 * kk + 7.4e-5 * kk ** 3);
    const en = Math.max(1, Math.round(n / (5 + r() * 4)));
    const ex = Math.round(Math.cos(ang) * en) * dk,
      ey = Math.round(Math.sin(ang) * en) * dk;
    const a = (0.7 + 0.6 * r()) * (i % 4 === 3 ? 0.7 : 1);
    bv += 0.5 * a * a * 0.2;
    bg.push([
      kx,
      ky,
      om,
      r() * 6.283,
      ex,
      ey,
      ((0.5 * om) / kk) * Math.hypot(ex, ey),
      r() * 6.283,
      r() * 6.283,
      a,
      0,
      0,
    ]);
  }
  const bs = Math.sqrt((mss * 0.3) / bv);
  bg.forEach((b, i) => {
    b[9] *= bs;
    data.set(b, (cells * cells * per + i) * 12);
  });
  const pb = device.createBuffer({ size: data.byteLength, usage: 128 | 8 });
  device.queue.writeBuffer(pb, 0, data);
  const ub = device.createBuffer({ size: 32, usage: 64 | 8 });
  const mips = 8;
  const tex = device.createTexture({ size: [N, N], format: 'rgba16float', mipLevelCount: mips, usage: 4 | 8 | 1 });
  const v = (m) => tex.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const np = cells * cells * per,
    lb = device.createBuffer({ size: (np + NBG) * 48, usage: 128 });
  const A = cpipe(device, GEN, 'w.srRip'),
    St = cpipe(device, STEP, 'w.srRipStep');
  const ga = A.group([ub, lb, v(0)]),
    gs = St.group([ub, pb, lb]),
    gb = mipChain(device)(tex, mips, N);
  const U = new Float32Array(8);
  return {
    view: tex.createView(),
    mss,
    update(enc, t, sharp) {
      U[0] = t;
      U[1] = size;
      U[2] = sharp;
      device.queue.writeBuffer(ub, 0, U);
      const p = enc.beginComputePass();
      p.setPipeline(St.pipe);
      p.setBindGroup(0, gs);
      p.dispatchWorkgroups(Math.ceil((np + NBG) / 64));
      p.setPipeline(A.pipe);
      p.setBindGroup(0, ga);
      p.dispatchWorkgroups(N / 8, N / 8);
      runMips(p, gb);
      p.end();
    },
    dispose() {
      tex.destroy();
      pb.destroy();
      lb.destroy();
      ub.destroy();
    },
  };
}
