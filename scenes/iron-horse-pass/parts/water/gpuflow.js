//
//
//
//
async function shaderModule(d, code, label) {
  const m = d.createShaderModule({ code, label });
  const e = (await m.getCompilationInfo()).messages.find((x) => x.type === 'error');
  if (e) throw new Error(e.message);
  return m;
}
function storageBuffer(d, a) {
  const b = d.createBuffer({ size: a.byteLength, usage: 128 | 4 | 8, mappedAtCreation: true });
  new Float32Array(b.getMappedRange()).set(a);
  b.unmap();
  return b;
}
const uniformBuffer = (d, size) => d.createBuffer({ size, usage: 64 | 8 });

const CS = /* wgsl */ `
struct U { n: vec4i, p: vec4f, q: vec4f };   // n: nx, nz   p: dt, dt/dx, dx, average weight   q: push gain, trim rate
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> A: array<vec4f>;     // h, hu, hv, bed
@group(0) @binding(2) var<storage, read_write> B: array<vec4f>;
@group(0) @binding(3) var<storage, read> C: array<vec4f>;     // drag, reference depth, reference level, target discharge
@group(0) @binding(4) var<storage, read_write> M: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> K: array<vec4f>; // per section: push, filtered discharge
const g = 9.81;
var<workgroup> red: array<vec4f, 64>;

// Flux out of cell L through the face toward R, in a frame where x is the face normal.
fn face(L: vec4f, R: vec4f) -> vec3f {
  if (R.w > L.w + L.x && R.x < 0.005) { return vec3f(0.0, 0.5 * g * L.x * L.x, 0.0); }
  let zt = max(L.w, R.w);
  let hl = max(0.0, L.x + L.w - zt); let hr = max(0.0, R.x + R.w - zt);
  let corr = 0.5 * g * (L.x * L.x - hl * hl);
  if (hl + hr < 1e-4) { return vec3f(0.0, corr, 0.0); }
  let vl = L.yz / max(L.x, 0.01); let vr = R.yz / max(R.x, 0.01);
  let cl = sqrt(g * hl); let cr = sqrt(g * hr);
  let s1 = min(vl.x - cl, vr.x - cr); let s2 = max(vl.x + cl, vr.x + cr);
  let fl = vec2f(hl * vl.x, hl * vl.x * vl.x + 0.5 * g * hl * hl);
  let fr = vec2f(hr * vr.x, hr * vr.x * vr.x + 0.5 * g * hr * hr);
  var f: vec2f;
  if (s1 >= 0.0) { f = fl; } else if (s2 <= 0.0) { f = fr; }
  else { f = (s2 * fl - s1 * fr + s1 * s2 * vec2f(hr - hl, hr * vr.x - hl * vl.x)) / (s2 - s1); }
  return vec3f(f.x, f.y + corr, f.x * select(vr.y, vl.y, f.x > 0.0));
}

@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_index) li: u32) {
  let nx = u.n.x; let nz = u.n.y; let j = i32(wid.x);
  let row = j * nx;
  // section totals
  var acc = vec4f(0.0); let k0 = K[j];
  for (var t = 0; t < 8; t++) {
    let i = i32(li) + t * 64; if (i >= nx) { break; }
    let s = A[row + i]; let c = C[row + i];
    acc.x += s.z * u.p.z; acc.y += select(s.x, c.y, j == 0) * u.p.z;
    if (c.y > 0.2 && s.x > 0.1) { acc.z += (s.x + s.w - c.z) * c.y; acc.w += c.y; }
  }
  red[li] = acc; workgroupBarrier();
  for (var w = 32u; w > 0u; w >>= 1u) { if (li < w) { red[li] += red[li + w]; } workgroupBarrier(); }
  let tot = red[0];
  let Qt = C[row].w;
  var push = k0.x; let qf = mix(k0.y, tot.x, 0.05);
  let err = clamp((Qt - qf) / max(tot.y, 1.0), -2.0, 2.0);
  push = clamp(push + err * u.q.x * u.p.x, -2.0, 1.5);
  if (li == 0u) { K[j] = vec4f(push, qf, 0.0, 0.0); }
  let accel = push + 0.5 * err;
  let trim = clamp(-tot.z / max(tot.w, 1e-3), -0.5, 0.5) * u.q.y * u.p.x;

  let mx = vec4f(1.0, -1.0, 1.0, 1.0);
  for (var t = 0; t < 8; t++) {
    let i = i32(li) + t * 64; if (i >= nx) { break; }
    let k = row + i; let s = A[k]; let c = C[k];
    if (i == 0 || i == nx - 1 || c.x <= 0.0) { continue; }
    var o = s;
    if (j == 0) {
      // inlet: reference level, discharge shared out by depth
      o = vec4f(c.y, 0.0, min(Qt * c.y / max(tot.y, 0.5), 5.0 * c.y), s.w);
    } else if (j == nz - 1) {
      o = vec4f(c.y, 0.0, max(A[k - nx].z, 0.0), s.w);
    } else {
      let fp = face(s, A[k + 1]);
      let fm = face(s * mx, A[k - 1] * mx);
      let lz = s.xzyw;
      let gp = face(lz, A[k + nx].xzyw);
      let gm = face(lz * mx, A[k - nx].xzyw * mx);
      var w = s.xyz - u.p.y * (vec3f(fp.x, fp.y, fp.z) + vec3f(fm.x, -fm.y, fm.z) + vec3f(gp.x, gp.z, gp.y) + vec3f(gm.x, gm.z, -gm.y));
      if (w.x < 0.004) { w = vec3f(max(w.x, 0.0), 0.0, 0.0); }
      else {
        if (w.x > 0.15) { w.x += trim; }
        var v = w.yz / max(w.x, 0.02);
        v.y += accel * u.p.x * smoothstep(0.05, 0.4, w.x);
        let sp = length(v);
        let hh = max(w.x, 0.08);
        // bed drag (Manning form), semi-implicit
        v /= 1.0 + u.p.x * c.x / (hh * pow(hh, 0.3333)) * sp;
        v *= min(1.0, 6.5 / max(length(v), 1e-4));
        w = vec3f(w.x, v * w.x);
      }
      o = vec4f(w, s.w);
    }
    B[k] = o;
    M[k] = mix(M[k], vec4f(o.xyz, 0.0), u.p.w);
  }
}`;

export async function compileFlow(device) {
  const S = GPUShaderStage.COMPUTE;
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: S, buffer: {} },
      ...['read-only-storage', 'storage', 'read-only-storage', 'storage', 'storage'].map((type, i) => ({
        binding: i + 1,
        visibility: S,
        buffer: { type },
      })),
    ],
  });
  const pipe = await device.createComputePipelineAsync({
    label: 'riverFlow',
    layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
    compute: { module: await shaderModule(device, CS, 'riverFlow'), entryPoint: 'main' },
  });
  return { device, bgl, pipe };
}

export async function runFlow(F, C, P, seconds = 30) {
  const { device, bgl, pipe } = F,
    { NX, NZ, dx } = C,
    N = NX * NZ;
  if (NX > 512 || NZ > 8192) throw new Error('flow grid too large');
  const ref = C.level[NZ >> 1];
  const A = new Float32Array(N * 4),
    Kb = new Float32Array(N * 4),
    R0 = new Float32Array(NZ * 4);
  for (let j = 0; j < NZ; j++) {
    R0[4 * j + 1] = P.rowQ[j];
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      A[4 * k] = P.h[k];
      A[4 * k + 2] = P.q0[k];
      A[4 * k + 3] = P.solid[k] - ref;
      Kb[4 * k] = P.active[k] ? P.cf[k] : 0;
      Kb[4 * k + 1] = P.h[k];
      Kb[4 * k + 2] = C.level[j] + C.dl[k] - ref;
      Kb[4 * k + 3] = P.rowQ[j];
    }
  }
  const dt = (0.45 * dx) / 10;
  const total = Math.min(3200, Math.ceil(seconds / dt) & ~1);
  const mk = (avg, gain, trim) => {
    const b = new ArrayBuffer(48);
    new Int32Array(b, 0, 4).set([NX, NZ, 0, 0]);
    new Float32Array(b, 16, 8).set([dt, dt / dx, dx, avg, gain, trim, 0, 0]);
    const ub = uniformBuffer(device, 48);
    device.queue.writeBuffer(ub, 0, b);
    return ub;
  };
  const u1 = mk(0.02, 0.8, 0.25),
    u2 = mk(Math.min(1, dt / 3), 0.2, 0.08);
  const bufs = [A, A, Kb, A, R0].map((d) => storageBuffer(device, d));
  const [a, b, c, m, r] = bufs;
  const bg = (ub, s, d) =>
    device.createBindGroup({
      layout: bgl,
      entries: [ub, s, d, c, m, r].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
  const G1 = [bg(u1, a, b), bg(u1, b, a)],
    G2 = [bg(u2, a, b), bg(u2, b, a)];
  for (let s = 0; s < total; s += 250) {
    const enc = device.createCommandEncoder(),
      pass = enc.beginComputePass();
    pass.setPipeline(pipe);
    for (let t = s; t < Math.min(total, s + 250); t++) {
      pass.setBindGroup(0, (t < total * 0.7 ? G1 : G2)[t & 1]);
      pass.dispatchWorkgroups(NZ);
    }
    pass.end();
    device.queue.submit([enc.finish()]);
  }
  const rb = device.createBuffer({ size: N * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const enc = device.createCommandEncoder();
  enc.copyBufferToBuffer(m, 0, rb, 0, N * 16);
  device.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const R = new Float32Array(rb.getMappedRange().slice(0));
  rb.unmap();
  for (const x of [...bufs, u1, u2, rb]) x.destroy();
  const h = new Float32Array(N),
    u = new Float32Array(N),
    v = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const d = R[4 * k];
    if (!(d > 0.01) || d > 50) continue;
    h[k] = d;
    const e = 1 / Math.max(d, 0.04);
    u[k] = R[4 * k + 1] * e;
    v[k] = R[4 * k + 2] * e;
  }
  return { h, u, v, steps: total };
}
