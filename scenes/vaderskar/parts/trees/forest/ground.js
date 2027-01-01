const MASK = 512;

const CODE = /* wgsl */ `
struct GU { a: vec4f, b: vec4f, c: vec4f };
@in uniform G: GU;
@in tex gAux; @in depth gDepth; @in tex gMask;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  let z = textureLoad(gAux, px, 0).z;
  if (z < 8.0 || z >= 12.0) { discard; }
  let d = textureLoad(gDepth, px, 0);
  if (d <= 0.0) { discard; }
  let uv = fc.xy * frame.invResolution;
  var p = worldFromDepth(uv, d);
  let fade = smoothstep(G.c.x, G.c.y, distance(p, G.b.xyz) * G.b.w);
  if (fade <= 0.0) { discard; }
  let r = normalize(p - frame.camPos);
  var h = p.y;
  for (var k = 0; k < 2; k++) {
    if (k > 0) { p += r * clamp((h - p.y) / min(r.y, -0.05), -20.0, 40.0); }
    h = terrainHeight(p.xz);
  }
  let m = textureSampleLevel(gMask, sLinear, (p.xz - G.a.xy) * G.a.z, 0.0).r;
  if (m <= 0.01) { discard; }
  let q = vec3f(p.x, h + 0.6, p.z);
  var vis = 0.0;
  for (var k = 0; k < 2; k++) { vis += 0.5 * sunShadowFast(q + vec3f(0.18, 0.0, 0.12) * (f32(k) * 2.0 - 1.0)); }
  if (vis >= 0.99) { discard; }
  let s = z - 8.0;
  let share = select(min(s, 0.85), 0.75, s > 1.5);
  let k = (1.0 - vis) * share * fade * m * G.a.w;
  return vec4f(vec3f(1.0) - k * vec3f(1.0, 0.98, 0.9), 1.0);
}`;

export async function createGroundShadow(ctx, g, cfg) {
  if (!ctx.addPass || !ctx.sharedLayout || !ctx.formats || ctx.has?.('grass') === false) return null;
  let P;
  try {
    P = await g.render('fx.ground', ctx.wgsl.shared + CODE, {
      group: 1,
      pre: [ctx.sharedLayout],
      depth: null,
      targets: [
        {
          format: ctx.formats.color,
          blend: { color: { srcFactor: 'zero', dstFactor: 'src' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
        },
      ],
    });
  } catch (e) {
    console.warn('trees: ground shadows unavailable', e.message);
    return null;
  }
  const dev = g.dev,
    mask = g.tex(MASK, MASK, 'r8unorm'),
    U = new Float32Array(12),
    bU = g.ubo(48);
  let org = [0, 0, 1],
    bg = null,
    key = null;
  const hook = ctx.addPass({
    stage: 'afterOpaque',
    label: 'groundshadow',
    run(enc, F) {
      const k = cfg.fGround ?? 1;
      if (k <= 0 || F.bake || !F.auxView || !F.depthView || !F.shared) return;
      const up = Math.min(1, Math.max(0, (F.camPos[1] - 12) / 16));
      if (up <= 0) return;
      let sc = Math.min(2, Math.max(0.15, F.lodScale || 1));
      if (sc < 1) sc = Math.pow(sc, 0.75);
      const eye = F.lodEye || F.camPos;
      U.set([org[0], org[1], 1 / org[2], k * up, eye[0], eye[1], eye[2], sc, 50, 110, 0, 0]);
      dev.queue.writeBuffer(bU, 0, U);
      if (key !== F.auxView) {
        key = F.auxView;
        bg = P.bind({ G: bU, gAux: F.auxView, gDepth: F.depthView, gMask: mask });
      }
      const rp = enc.beginRenderPass({
        label: 'trees.ground',
        colorAttachments: [{ view: F.colorView, loadOp: 'load', storeOp: 'store' }],
      });
      rp.setPipeline(P.pipe);
      rp.setBindGroup(0, F.shared('lit'));
      rp.setBindGroup(1, bg);
      rp.draw(3);
      rp.end();
    },
  });
  return {
    update(TD, N, models, sun) {
      const D = new Uint8Array(MASK * MASK);
      let x0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        z1 = -1e9;
      for (let i = 0; i < N; i++) {
        const x = TD[i * 16],
          z = TD[i * 16 + 2];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      if (!N) {
        x0 = z0 = 0;
        x1 = z1 = 1;
      }
      const size = Math.max(x1 - x0, z1 - z0) + 80;
      x0 -= 40;
      z0 -= 40;
      org = [x0, z0, size];
      const c = size / MASK,
        sy = Math.max(sun[1], 0.2);
      for (let i = 0; i < N; i++) {
        const o = i * 16,
          m = models[TD[o + 7] | 0],
          s = TD[o + 3],
          h = m.H * s,
          r = m.cr * s * TD[o + 6] + 1.5 + c;
        const ex = (-sun[0] / sy) * h,
          ez = (-sun[2] / sy) * h,
          n = Math.ceil(Math.hypot(ex, ez) / (r * 0.7)) + 1;
        for (let q = 0; q <= n; q++) {
          const cx = (TD[o] + (ex * q) / n - x0) / c,
            cz = (TD[o + 2] + (ez * q) / n - z0) / c,
            rc = r / c;
          for (let j = Math.max(0, Math.floor(cz - rc)); j <= Math.min(MASK - 1, Math.floor(cz + rc)); j++)
            for (let a = Math.max(0, Math.floor(cx - rc)); a <= Math.min(MASK - 1, Math.floor(cx + rc)); a++)
              D[j * MASK + a] = 255;
        }
      }
      dev.queue.writeTexture({ texture: mask }, D, { bytesPerRow: MASK }, [MASK, MASK]);
    },
    dispose() {
      hook.enabled = false;
      hook.run = () => {};
    },
  };
}
