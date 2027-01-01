const CODE = /* wgsl */ `
struct GU { a: vec4f, b: vec4f, s: array<vec4f, 8>, e: array<vec4f, 8> };
@in uniform G: GU;
@in tex gAux; @in depth gDepth;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  let z = textureLoad(gAux, px, 0).z;
  if (z < 8.0 || z >= 12.0) { discard; }
  let d = textureLoad(gDepth, px, 0);
  if (d <= 0.0) { discard; }
  var p = worldFromDepth(fc.xy * frame.invResolution, d);
  let fade = smoothstep(G.a.z, G.a.w, distance(p, G.b.xyz) * G.b.w);
  if (fade <= 0.0) { discard; }
  let r = normalize(p - frame.camPos);
  var h = p.y;
  for (var k = 0; k < 3; k++) {
    if (k > 0) { p += r * clamp((h - p.y) / min(r.y, -0.05), -20.0, 40.0); }
    h = terrainHeight(p.xz);
  }
  var m = 0.0;
  for (var i = 0; i < i32(G.a.x); i++) {
    let q = p.xz - G.s[i].xz; let e = G.e[i].xy;
    let t = saturate(dot(q, e) / max(dot(e, e), 1e-3));
    m = max(m, 1.0 - smoothstep(G.s[i].w, G.s[i].w + 2.0, length(q - e * t)));
  }
  if (m <= 0.01) { discard; }
  let q = vec3f(p.x, h + 0.6, p.z);
  var vis = 0.0;
  for (var k = 0; k < 2; k++) { vis += 0.5 * sunShadowFast(q + vec3f(0.18, 0.0, 0.12) * (f32(k) * 2.0 - 1.0)); }
  if (vis >= 0.99) { discard; }
  let s = z - 8.0;
  let share = select(min(s, 0.85), 0.75, s > 1.5);
  let k = (1.0 - vis) * share * fade * m * G.a.y;
  return vec4f(vec3f(1.0) - k * vec3f(1.0, 0.98, 0.9), 1.0);
}`;

export function compileGround(ctx, g) {
  if (!ctx.addPass || !ctx.sharedLayout || !ctx.formats || ctx.has?.('grass') === false) return Promise.resolve(null);
  return g
    .render('hero.ground', ctx.wgsl.shared + CODE, {
      group: 1,
      pre: [ctx.sharedLayout],
      depth: null,
      targets: [
        {
          format: ctx.formats.color,
          blend: { color: { srcFactor: 'zero', dstFactor: 'src' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
        },
      ],
    })
    .catch(() => null);
}

export function createGround(ctx, g, P, trees, cfg) {
  if (!P) return null;
  const dev = ctx.device,
    U = new Float32Array(72),
    bU = g.ubo(288),
    list = trees.slice(0, 8);
  let bg = null,
    key = null;
  function screenBox(F) {
    const m = F.viewProj,
      w = F.colorTexture?.width || F.width,
      h = F.colorTexture?.height || F.height;
    if (!m) return [0, 0, w, h];
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9;
    for (let i = 0; i < list.length; i++) {
      const t = list[i],
        r = t.r + 6,
        ex = U[40 + i * 4],
        ez = U[41 + i * 4];
      for (const [cx, cz] of [
        [t.x, t.z],
        [t.x + ex, t.z + ez],
      ])
        for (let k = 0; k < 8; k++) {
          const x = cx + (k & 1 ? r : -r),
            y = t.y + (k & 2 ? 14 : -6),
            z = cz + (k & 4 ? r : -r);
          const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
          if (cw < 0.1) return [0, 0, w, h];
          const sx = (((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw) * 0.5 + 0.5) * w,
            sy = (0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / cw) * 0.5) * h;
          x0 = Math.min(x0, sx);
          x1 = Math.max(x1, sx);
          y0 = Math.min(y0, sy);
          y1 = Math.max(y1, sy);
        }
    }
    x0 = Math.max(0, Math.floor(x0));
    y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(w, Math.ceil(x1));
    y1 = Math.min(h, Math.ceil(y1));
    return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
  }
  const hook = ctx.addPass({
    stage: 'afterOpaque',
    label: 'hero-groundshadow',
    run(enc, F) {
      if (cfg.hide || F.bake || !F.auxView || !F.depthView || !F.shared) return;
      const up = Math.min(1, Math.max(0, (F.camPos[1] - 12) / 16));
      if (up <= 0) return;
      let sc = Math.min(2, Math.max(0.15, F.lodScale || 1));
      if (sc < 1) sc = Math.pow(sc, 0.75);
      const eye = F.lodEye || F.camPos;
      const box = screenBox(F);
      if (!box) return;
      U.set([list.length, up * cfg.ground, 50, 110, eye[0], eye[1], eye[2], sc]);
      dev.queue.writeBuffer(bU, 0, U);
      if (key !== F.auxView) {
        key = F.auxView;
        bg = P.bind({ G: bU, gAux: F.auxView, gDepth: F.depthView });
      }
      const rp = enc.beginRenderPass({
        label: 'hero.ground',
        colorAttachments: [{ view: F.colorView, loadOp: 'load', storeOp: 'store' }],
      });
      rp.setPipeline(P.pipe);
      rp.setBindGroup(0, F.shared('lit'));
      rp.setBindGroup(1, bg);
      rp.setScissorRect(box[0], box[1], box[2], box[3]);
      rp.draw(3);
      rp.end();
    },
  });
  return {
    setSun(sun) {
      const sy = Math.max(sun[1], 0.2);
      list.forEach((t, i) => {
        U.set([t.x, t.y, t.z, t.r + 1.5], 8 + i * 4);
        U.set([(-sun[0] / sy) * t.h, (-sun[2] / sy) * t.h, 0, 0], 40 + i * 4);
      });
    },
    dispose() {
      hook.enabled = false;
      hook.run = () => {};
    },
  };
}
