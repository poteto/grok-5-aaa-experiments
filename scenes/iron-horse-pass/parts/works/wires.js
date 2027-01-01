//
const SEG = 16;
const CODE = /* wgsl */ `
struct WkWire { a: vec4f, b: vec4f };
@group(1) @binding(0) var<storage, read> wkWires: array<WkWire>;
struct WkWO { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) e: f32 };
fn wkWireAt(g: WkWire, t: f32, i: f32) -> vec3f {
  let k = 4.0 * t * (1.0 - t);
  let sw = frame.wind.xyz * (0.012 * min(g.b.w, 1.5) * k * sin(frameTime() * 1.9 + i * 0.61));
  return mix(g.a.xyz, g.b.xyz, t) - vec3f(0.0, g.b.w * k, 0.0) + sw;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> WkWO {
  let g = wkWires[ii];
  var tri = array<u32, 6>(0u, 1u, 2u, 2u, 1u, 3u);
  let c = tri[vi % 6u];
  let t = (f32(vi / 6u) + f32(c >> 1u)) / ${SEG}.0;
  let side = f32(c & 1u) * 2.0 - 1.0;
  let id = floor(g.a.x * 0.37);
  let w = wkWireAt(g, t, id);
  let T = normalize(wkWireAt(g, t + 0.01, id) - wkWireAt(g, t - 0.01, id));
  let V = w - frame.camPos.xyz;
  let m = frame.viewProj; let fs = length(vec3f(m[0].y, m[1].y, m[2].y));
  let cw = max((m * vec4f(w, 1.0)).w, 0.2);
  let px = cw * 2.0 / (fs * frame.res.y);
  let hw = max(g.a.w + px * 0.5, px);
  var o: WkWO;
  o.pos = m * vec4f(w + normalize(cross(T, V) + vec3f(0.0, 1e-5, 0.0)) * side * hw, 1.0);
  let ct = dot(T, frame.sunDir.xyz);
  let lit = frame.sunE.rgb * sqrt(max(1.0 - ct * ct, 0.0)) * 0.4 * sunVisVolume(w) * sunAtt(w);
  let col = applyFog(vec3f(0.07, 0.068, 0.066) * (ambientAvg(w) * 0.9 + lit), w);
  let cov = min(1.3, 2.0 * g.a.w / hw * 2.2) * (1.0 - smoothstep(300.0, 600.0, length(V)));
  o.c = vec4f(col, cov); o.e = side;
  return o;
}
@fragment fn fs(i: WkWO) -> @location(0) vec4f {
  let a = clamp(i.c.a * clamp(1.6 - 1.6 * abs(i.e), 0.0, 1.0), 0.0, 1.0);
  return vec4f(i.c.rgb * a, a);
}`;
export function addWires(ctx, wires) {
  if (!wires.length) return null;
  const d = ctx.device,
    buf = ctx.buffer(new Float32Array(wires.flatMap((w) => [...w.a, w.r, ...w.b, w.sag])), GPUBufferUsage.STORAGE);
  const bgl = d.createBindGroupLayout({
    entries: [{ binding: 0, visibility: 1, buffer: { type: 'read-only-storage' } }],
  });
  ctx.addDrawable({
    label: 'works.wires',
    layer: ctx.features?.particles ? 'particles' : 'transparent',
    code: CODE,
    bindGroupLayout: bgl,
    bindGroup: d.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: buf } }] }),
    draw: (p) => p.draw(SEG * 6, wires.length),
  });
  return { dispose: () => buf.destroy() };
}
