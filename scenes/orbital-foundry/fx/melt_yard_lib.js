//
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const len = (a) => Math.hypot(a[0], a[1], a[2]),
  norm = (a) => mul(a, 1 / (len(a) || 1));
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const fl = (x) => (+x).toFixed(5),
  v3 = (a) => `vec3f(${Array.from(a, fl).join(',')})`;

/*                                                                                                                     */
export function yardShots(ctx, shots, sets, C, take = () => true) {
  const Y = ctx.scene?.yard,
    L = Y?.local;
  if (!Y?.matrix || !L?.castRuns?.length || !L.castFrame || !Array.isArray(L.liveMelt)) return null;
  const O = typeof C.yardMelt === 'object' && C.yardMelt ? C.yardMelt : {};
  const on = shots.map(
    (info) =>
      L.liveMelt.includes(info.shot?.id) &&
      (!ctx.scene.visibleAt || ctx.scene.visibleAt(Y.id, (info.t0 + info.t1) / 2) !== false),
  );
  if (!on.some(Boolean)) return null;
  const m = Array.from(Y.matrix),
    id = String(Y.id ?? 'yard-main');
  const inv = (p) => {
    const d = sub(p, [m[12], m[13], m[14]]);
    return [0, 4, 8].map((o) => d[0] * m[o] + d[1] * m[o + 1] + d[2] * m[o + 2]);
  };
  const streams = [],
    has = shots.map(() => false);
  sets.forEach((S, i) => {
    if (!on[i]) return;
    S.melts = S.melts.filter((q) => {
      const k = String(q.id);
      if (
        !k.startsWith(id + ':') ||
        q.kind !== 'stream' ||
        typeof q.a !== 'object' ||
        q.a?.length !== 3 ||
        q.b?.length !== 3
      )
        return true;
      if (!take(q)) return true;
      if (!streams.some((s) => s.id === k))
        streams.push({ id: k, name: k.slice(id.length + 1), a: inv(q.a), b: inv(q.b), radius: q.radius || 2.5 });
      has[i] = true;
      return false;
    });
  });
  const F = L.castFrame,
    along = sub(F.b, F.a);
  const at = (s, y = 0, z = 0) => add(add(add(F.a, mul(along, s / F.length)), mul(F.up, y)), mul(F.across, z));
  const GLSL = `const YM=mat3x3f(${v3(m.slice(0, 3))},${v3(m.slice(4, 7))},${v3(m.slice(8, 11))});
fn ydir(p:vec3f)->vec3f{return YM*p;}
fn yrel(p:vec3f)->vec3f{return YM*p+(${v3(m.slice(12, 15))}-OF.cam.xyz);}
`;
  return {
    O,
    on,
    has,
    streams,
    F,
    runs: L.castRuns.filter((r) => (L.castHotSkip || []).includes(r.id)),
    at,
    GLSL,
    //
    clock: (i, t) => (shots[i].shot?.clock ?? shots[i].t0) + t - shots[i].t0,
  };
}

/*                                                                                              */
export async function yardMesh(device, ctx, V, I, code, n, nv) {
  const src = code;
  const mk = (a, u) => {
    const b = device.createBuffer({ size: a.byteLength, usage: u | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(b, 0, a);
    return b;
  };
  const vb = mk(new Float32Array(V), GPUBufferUsage.VERTEX),
    ib = mk(new Uint32Array(I), GPUBufferUsage.INDEX);
  const data = new Float32Array(nv * 4),
    ub = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const Lo = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: 3, buffer: {} }] }),
    bg = device.createBindGroup({ layout: Lo, entries: [{ binding: 0, resource: { buffer: ub } }] });
  const g = await ctx.fxGeometry.create({
    code: `@group(1) @binding(0) var<uniform> U:array<vec4f,${nv}>;\n` + src,
    layouts: [Lo],
    buffers: [
      {
        arrayStride: n * 16,
        attributes: Array.from({ length: n }, (_, i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
      },
    ],
  });
  return {
    data,
    draw(f, count, first) {
      if (count <= first) return;
      device.queue.writeBuffer(ub, 0, data);
      g.draw(f, (p) => {
        p.setBindGroup(1, bg);
        p.setVertexBuffer(0, vb);
        p.setIndexBuffer(ib, 'uint32');
        p.drawIndexed(count - first, 1, first);
      });
    },
    dispose() {
      vb.destroy();
      ib.destroy();
      ub.destroy();
    },
  };
}
