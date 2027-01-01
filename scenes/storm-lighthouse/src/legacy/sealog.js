import { writeFrameState } from '../state.js';
import { LOOP } from '../core/world.js';

export const SEA = { n: 112, half: 168, ticks: 144, loop: LOOP };

const sharedCode = (hasVel, hasFoam) => /* wgsl */ `
@group(1) @binding(0) var<storage, read_write> o: array<u32>;
@group(1) @binding(1) var<storage, read> sp: array<vec4f>;
@group(1) @binding(2) var<uniform> tk: vec4u;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= tk.y) { return; }
  let mode = tk.z;
  if (mode == 0u) {
    let s = sp[g.x * 2u]; let off = sp[g.x * 2u + 1u].x;
    let a = s.xy + s.zw * off; let b = s.xy + s.zw * (off * 2.5 + 4.0);
    ${hasVel ? 'let v = oceanVelocityAt(b).xz;' : 'let v = vec2f(0.0);'}
    let d = (tk.x * tk.y + g.x) * 4u;
    o[d] = bitcast<u32>(oceanHeightAt(a));
    o[d + 1u] = bitcast<u32>(oceanHeightAt(b));
    o[d + 2u] = bitcast<u32>(-dot(v, s.zw));
    o[d + 3u] = bitcast<u32>(dot(v, vec2f(-s.w, s.z)));
  } else if (mode == 1u) {
    let s = sp[g.x];
    let near = s.xy + s.zw * 2.5; let off = s.xy + s.zw * 9.0;
    ${hasVel ? 'let v = oceanVelocityAt(off);' : 'let v = vec3f(0.0);'}
    let d = (tk.x * tk.y + g.x) * 4u;
    o[d] = bitcast<u32>(oceanHeightAt(near));
    o[d + 1u] = bitcast<u32>(oceanHeightAt(off));
    o[d + 2u] = bitcast<u32>(-dot(v.xz, s.zw));
    o[d + 3u] = bitcast<u32>(${hasFoam ? 'oceanFoamAt(near)' : '0.0'});
  } else if (mode == 2u) {
    o[tk.x * tk.y + g.x] = bitcast<u32>(oceanDisplaceAt(sp[g.x].xy).y);
  } else {
    let n = ${SEA.n}u;
    let ix = g.x % n; let iy = g.x / n;
    let xz = (vec2f(f32(ix), f32(iy)) + 0.5) / f32(n) * ${2 * SEA.half}.0 - ${SEA.half}.0;
    ${hasVel ? 'let v = oceanVelocityAt(xz);' : 'let v = vec3f(0.0);'}
    let h = oceanHeightAt(xz);
    let d = (tk.x * tk.y + g.x) * 4u;
    o[d] = pack2x16float(vec2f(h, v.y));
    o[d + 1u] = pack2x16float(v.xz);
    o[d + 2u] = 0u;
    o[d + 3u] = 0u;
  }
}`;

export function getSharedSeaLog(ctx, kit) {
  const E = ctx.engine;
  if (!E._sharedSeaLogP) {
    E._sharedSeaLogP = (async () => {
      const inc = ctx.lib.resolve('// #include oceansample');
      const hasVel = inc.includes('fn oceanVelocityAt');
      const hasFoam = inc.includes('fn oceanFoamAt');
      const layout = kit.layout(['w', 'r', 'u']);
      const pipe = await kit.compute('sharedSeaLog', sharedCode(hasVel, hasFoam), layout, true);
      const dummy = kit.dev.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE });
      return { pipe, layout, dummy };
    })();
  }
  return E._sharedSeaLogP;
}

export async function logSeaGrid(ctx, kit, ocean) {
  const { dev, eng } = kit,
    { n, ticks, loop } = SEA;
  const { pipe, layout: L, dummy } = await getSharedSeaLog(ctx, kit);
  const nn = n * n;
  const out = kit.buffer(nn * ticks * 16),
    tk = kit.uniform(16),
    bg = kit.group(L, [out, dummy, tk]);
  const keep = eng.frame.f32.slice(),
    cam = { position: [0, 50, 110], target: [0, 30, 0], fovY: 0.8 },
    dt = loop / ticks;
  for (let k = 0; k < ticks; k++) {
    const t = k * dt;
    eng.frame.set4('camPos', 0, 50, 110, t);
    eng.frame.views.params[1] = loop;
    if (eng.timeline) writeFrameState(eng.frame, eng, eng.timeline.evaluate(t), t);
    dev.queue.writeBuffer(eng.frameBuffer, 0, eng.frame.f32);
    dev.queue.writeBuffer(tk, 0, Uint32Array.of(k, nn, 3, 0));
    const e = dev.createCommandEncoder();
    ocean.prepare(e, { t, dt, cam, frame: eng.frame, index: k, historyValid: false, width: 1920, height: 1080 });
    const p = kit.computePass(e);
    p.setPipeline(pipe);
    p.setBindGroup(1, bg);
    p.dispatchWorkgroups(Math.ceil(nn / 64));
    p.end();
    dev.queue.submit([e.finish()]);
  }
  eng.frame.f32.set(keep);
  dev.queue.writeBuffer(eng.frameBuffer, 0, keep);
  const raw = new Uint16Array((await kit.read(out)).buffer);
  out.destroy();
  const lut = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1,
      e = (h >> 10) & 31,
      f = h & 1023;
    lut[h] = e === 0 ? s * 5.960464477539063e-8 * f : e === 31 ? 0 : s * 2 ** (e - 15) * (1 + f / 1024);
  }
  const cnt = n * n * ticks,
    data = new Float32Array(cnt * 4);
  for (let i = 0; i < cnt; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = lut[raw[i * 8 + c]];
  return makeSea(data);
}

export function makeSea(data) {
  const { n, half, ticks, loop } = SEA,
    cell = (2 * half) / n,
    rate = ticks / loop;
  const at = (x, z, t, c = 0) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x + half) / cell - 0.5)),
      fz = Math.min(n - 1.001, Math.max(0, (z + half) / cell - 0.5));
    let ft = (t * rate) % ticks;
    if (ft < 0) ft += ticks;
    const i = fx | 0,
      j = fz | 0,
      k = Math.min(ticks - 1, ft | 0),
      u = fx - i,
      v = fz - j,
      w = ft - k;
    const o0 = (k * n * n + j * n + i) * 4 + c,
      o1 = (((k + 1) % ticks) * n * n + j * n + i) * 4 + c,
      r = n * 4;
    const a = (data[o0] * (1 - u) + data[o0 + 4] * u) * (1 - v) + (data[o0 + r] * (1 - u) + data[o0 + r + 4] * u) * v;
    const b = (data[o1] * (1 - u) + data[o1 + 4] * u) * (1 - v) + (data[o1 + r] * (1 - u) + data[o1 + r + 4] * u) * v;
    return a + (b - a) * w;
  };
  return { data, at, cell, rate, ...SEA };
}
