const CODE = /* wgsl */ `
@group(0) @binding(0) var<storage, read> K: array<u32>;
@group(0) @binding(1) var<storage, read> I: array<u32>;
@group(0) @binding(2) var<storage, read_write> O: array<u32>;
@compute @workgroup_size(64) fn lod_pose(@builtin(global_invocation_id) g: vec3u) {
  let n = I[0]; if (g.x >= n) { return; }
  let s = (I[4u + n + g.y] * I[1] + I[4u + g.x]) * 2u; let d = (g.y * n + g.x) * 2u; O[d] = K[s]; O[d + 1u] = K[s + 1u];
}`;
let pipe = null,
  dev = null;
function pipeline(device) {
  if (dev !== device) {
    dev = device;
    const module = device.createShaderModule({ label: 'lod pose', code: CODE });
    pipe = device
      .createComputePipelineAsync({ label: 'lod_pose', layout: 'auto', compute: { module, entryPoint: 'lod_pose' } })
      .catch(() => null);
  }
  return pipe;
}
/*                                                             */
export function trackPose(device, h) {
  const R = h.ch;
  if (!R) return h.pos && h.pos !== h.soft?.rest ? make(h, null, null, 'cpu') : null;
  if (!R.S || !R.G?.rest || !(R.mBase > 0)) return null;
  const at = Uint32Array.from(R.S.subarray(R.mBase, R.mBase + h.nV));
  if (R.mode === 'bake') {
    if (!R.cache?.pt) return null;
    pipeline(device);
    return make(h, R, at, 'bake');
  }
  if (R.mode === 'live' || (R.mode === 'skin' && R.sk?.J && R.sk?.W)) return make(h, R, at, R.mode);
  return null;
}
function make(h, R, at, mode) {
  const rest = h.soft.rest,
    n = h.nV;
  if (n < 64) return null;
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n * 3; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = rest[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  const cell = Math.max(0.03, Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 18);
  const of = new Int32Array(n),
    cells = new Map(),
    rep = [];
  for (let i = 0; i < n; i++) {
    const k =
      Math.floor((rest[i * 3] - lo[0]) / cell) * 4096 +
      Math.floor((rest[i * 3 + 1] - lo[1]) / cell) * 64 +
      Math.floor((rest[i * 3 + 2] - lo[2]) / cell);
    let c = cells.get(k);
    if (c === undefined) {
      cells.set(k, (c = rep.length));
      rep.push(i);
    }
    of[i] = c;
  }
  const m = rep.length,
    cur = new Float32Array(m * 3);
  let table = null,
    frames = null,
    stamp = null,
    gen = 0,
    ok = mode !== 'bake';
  const T = { pad: cell * 1.3 + (mode === 'skin' ? Math.min(R.pad || 0, 0.05) : 0) + 0.02, gen: 0 };
  T.load = async (device) => {
    if (mode !== 'bake') return;
    const C = R.cache,
      j = C.jf;
    for (let w = 0; j && !j.fin && w < 400; w++) {
      if (!j.stored) return;
      await new Promise((r) => setTimeout(r, 10));
    }
    if (j && !j.fin) return;
    const p = await pipeline(device);
    if (!p || !R.kb2) return;
    const step = Math.max(1, Math.round((C.fps || 30) / 10)),
      F = [];
    for (let f = 0; f < C.frames; f += step) F.push(f);
    if (F[F.length - 1] !== C.frames - 1) F.push(C.frames - 1);
    const I = new Uint32Array(4 + m + F.length);
    I[0] = m;
    I[1] = C.np;
    for (let i = 0; i < m; i++) I[4 + i] = C.pt[at[rep[i]]];
    I.set(F, 4 + m);
    const U = GPUBufferUsage,
      size = m * F.length * 8;
    const ib = device.createBuffer({ size: I.byteLength, usage: U.STORAGE | U.COPY_DST }),
      ob = device.createBuffer({ size, usage: U.STORAGE | U.COPY_SRC }),
      rb = device.createBuffer({ size, usage: U.MAP_READ | U.COPY_DST });
    device.queue.writeBuffer(ib, 0, I);
    const enc = device.createCommandEncoder(),
      pass = enc.beginComputePass();
    pass.setPipeline(p);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [R.kb2, ib, ob].map((buffer, binding) => ({ binding, resource: { buffer } })),
      }),
    );
    pass.dispatchWorkgroups(Math.ceil(m / 64), F.length);
    pass.end();
    enc.copyBufferToBuffer(ob, 0, rb, 0, size);
    device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const q = new Int16Array(rb.getMappedRange()),
      out = new Float32Array(m * F.length * 3),
      G = R.G.rest;
    for (let f = 0, o = 0, s = 0; f < F.length; f++)
      for (let i = 0; i < m; i++, s += 4) {
        const g = at[rep[i]] * 3;
        for (let k = 0; k < 3; k++) out[o++] = G[g + k] + C.mid[k] + (q[s + k] / 32767) * C.sc[k];
      }
    rb.unmap();
    rb.destroy();
    ob.destroy();
    ib.destroy();
    table = out;
    frames = { F, step };
    ok = true;
  };
  /*                                                  */
  T.update = () => {
    if (!ok) return false;
    if (mode === 'bake') {
      const a = R.a;
      if (!a) return false;
      const f = R.cache.still ? 0 : a.t < 0.5 ? a.b : a.c,
        i = Math.min(frames.F.length - 1, Math.round(f / frames.step));
      if (i !== stamp) {
        stamp = i;
        cur.set(table.subarray(i * m * 3, (i + 1) * m * 3));
        T.gen = ++gen;
      }
      return true;
    }
    if (mode === 'skin') {
      const a = R.a;
      if (!a?.M) return false;
      const key = a.key + a.M[3] + a.M[7];
      if (key === stamp) return true;
      stamp = key;
      const { J, W } = R.sk,
        G = R.G.rest,
        M = a.M;
      for (let i = 0; i < m; i++) {
        const g = at[rep[i]],
          x = G[g * 3],
          y = G[g * 3 + 1],
          z = G[g * 3 + 2];
        let X = 0,
          Y = 0,
          Z = 0;
        for (let q = 0; q < 4; q++) {
          const w = W[g * 4 + q];
          if (!w) continue;
          const b = J[g * 4 + q] * 12;
          X += w * (M[b] * x + M[b + 1] * y + M[b + 2] * z + M[b + 3]);
          Y += w * (M[b + 4] * x + M[b + 5] * y + M[b + 6] * z + M[b + 7]);
          Z += w * (M[b + 8] * x + M[b + 9] * y + M[b + 10] * z + M[b + 11]);
        }
        cur[i * 3] = X;
        cur[i * 3 + 1] = Y;
        cur[i * 3 + 2] = Z;
      }
      T.gen = ++gen;
      return true;
    }
    const P = mode === 'live' ? R.a?.P : h.pos;
    if (!P) return false;
    const key = mode === 'live' ? R.a.key : null;
    if (key && key === stamp) return true;
    stamp = key;
    for (let i = 0; i < m; i++) {
      const g = (at ? at[rep[i]] : rep[i]) * 3;
      cur[i * 3] = P[g];
      cur[i * 3 + 1] = P[g + 1];
      cur[i * 3 + 2] = P[g + 2];
    }
    T.gen = ++gen;
    return true;
  };
  /*                                   */
  T.sphere = (u, I) => {
    let s = u.ps;
    if (!s) {
      const set = new Set(),
        L = u.tris,
        st = Math.max(1, L.length >> 10);
      for (let i = 0; i < L.length; i += st) for (let k = 0; k < 3; k++) set.add(of[I[L[i] * 3 + k]] * 3);
      s = u.ps = { c: Int32Array.from(set), g: -1, s: [0, 0, 0, 0] };
    }
    if (!s.c.length) return null;
    if (s.g !== gen) {
      let x0 = 1e9,
        y0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        y1 = -1e9,
        z1 = -1e9;
      for (const c of s.c) {
        const x = cur[c],
          y = cur[c + 1],
          z = cur[c + 2];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      s.s[0] = (x0 + x1) / 2;
      s.s[1] = (y0 + y1) / 2;
      s.s[2] = (z0 + z1) / 2;
      s.s[3] = Math.max(Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2, u.sph[3] * 0.8) + T.pad;
      s.g = gen;
      if (!isFinite(s.s[0] + s.s[1] + s.s[2])) {
        s.c = [];
        return null;
      }
    }
    return s.s;
  };
  return T;
}
