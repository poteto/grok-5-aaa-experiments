import { movedBox } from '../../core/eng/open-spread-cull.js';
//
import { cascadeShader, cascadeSpray } from './cascadewgsl.js';
import { sceneCode, fogHook, lightCode, surfaceCode, fallCode, apronCode, sprayCode, farCode } from './shader.js';

function planes(m) {
  const r = (i) => [m[i], m[i + 4], m[i + 8], m[i + 12]],
    W = r(3);
  const c = (b, s) => {
    const p = W.map((v, i) => v + s * b[i]),
      l = Math.hypot(p[0], p[1], p[2]) || 1;
    return p.map((v) => v / l);
  };
  return [c(r(0), 1), c(r(0), -1), c(r(1), 1), c(r(1), -1)];
}
//
function rect(chunks, m, w, h, cam) {
  let x0 = 1,
    y0 = 1,
    x1 = -1,
    y1 = -1,
    any = false,
    full = false,
    v0 = 1,
    v1 = 0,
    near = 1e9,
    w0 = 1,
    w1 = 1,
    w2 = -1,
    w3 = -1,
    wfull = false,
    wany = false;
  for (const c of chunks) {
    const b = movedBox(c.b);
    let a0 = 1e9,
      b0 = 1e9,
      a1 = -1e9,
      b1 = -1e9,
      behind = 0;
    let out = 31;
    for (let k = 0; k < 8; k++) {
      const pd = c.far ? 0 : c.tall ? 12 : 5,
        x = b[k & 1 ? 3 : 0] + (k & 1 ? pd : -pd),
        y = b[k & 2 ? 4 : 1] + (k & 2 ? pd : -Math.min(pd, 2)),
        z = b[k & 4 ? 5 : 2] + (k & 4 ? pd : -pd);
      const X = m[0] * x + m[4] * y + m[8] * z + m[12],
        Y = m[1] * x + m[5] * y + m[9] * z + m[13],
        W = m[3] * x + m[7] * y + m[11] * z + m[15];
      out &= (X < -W ? 1 : 0) | (X > W ? 2 : 0) | (Y < -W ? 4 : 0) | (Y > W ? 8 : 0) | (W < 0 ? 16 : 0);
      if (W < 0.2) {
        behind++;
        continue;
      }
      a0 = Math.min(a0, X / W);
      a1 = Math.max(a1, X / W);
      b0 = Math.min(b0, Y / W);
      b1 = Math.max(b1, Y / W);
    }
    if (out) continue;
    any = true;
    if (!c.far) {
      v0 = Math.min(v0, c.v0);
      v1 = Math.max(v1, c.v1);
      const dd = Math.hypot(
        Math.max(b[0] - cam[0], 0, cam[0] - b[3]),
        Math.max(b[1] - cam[1], 0, cam[1] - b[4]),
        Math.max(b[2] - cam[2], 0, cam[2] - b[5]),
      );
      near = Math.min(near, dd);
      if (dd < 300) {
        wany = true;
        if (behind) wfull = true;
        w0 = Math.min(w0, a0);
        w1 = Math.min(w1, b0);
        w2 = Math.max(w2, a1);
        w3 = Math.max(w3, b1);
      }
    }
    if (behind) {
      full = true;
      continue;
    }
    x0 = Math.min(x0, a0);
    x1 = Math.max(x1, a1);
    y0 = Math.min(y0, b0);
    y1 = Math.max(y1, b1);
  }
  if (!any) return null;
  const cl = (v, n) => Math.max(0, Math.min(n, v));
  const px = (x0, y0, x1, y1) => {
    const X0 = cl(Math.floor((x0 * 0.5 + 0.5) * w) - 2, w),
      X1 = cl(Math.ceil((x1 * 0.5 + 0.5) * w) + 2, w),
      Y0 = cl(Math.floor((0.5 - y1 * 0.5) * h) - 2, h),
      Y1 = cl(Math.ceil((0.5 - y0 * 0.5) * h) + 2, h);
    return X1 > X0 && Y1 > Y0 ? [X0, Y0, X1 - X0, Y1 - Y0] : null;
  };
  const r = full ? [0, 0, w, h] : px(x0, y0, x1, y1);
  return r && Object.assign(r, { v0, v1, near, wet: !wany ? null : wfull ? [0, 0, w, h] : px(w0, w1, w2, w3) });
}

const MSCALE = 2;
//
const joined = (c) =>
  c.replace(
    /@fragment fn fs\(([^]*?)\) -> @location\(0\) vec4f \{/,
    (_, arg) =>
      `@fragment fn fs(${arg}) -> GOut { return GOut(wFs(${arg.match(/(\w+):/)[1]}), vec2f(0.0)); }\nfn wFs(${arg.replace(/@builtin\(\w+\) /, '')}) -> vec4f {`,
  );
const FS = `@group(0) @binding(0) var wSrc: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 { return textureLoad(wSrc, vec2i(p.xy), 0); }`;

const attrs = (n, inst) => [
  {
    arrayStride: 16 * n,
    stepMode: inst ? 'instance' : 'vertex',
    attributes: Array.from({ length: n }, (_, i) => ({ shaderLocation: i, offset: 16 * i, format: 'float32x4' })),
  },
];
export { attrs };
export function waterLayout(dev) {
  const V = 3;
  return dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V, buffer: {} },
      ...[1, 2, 3].map((binding) => ({ binding, visibility: V, texture: { viewDimension: '2d-array' } })),
      { binding: 4, visibility: V, sampler: {} },
      { binding: 5, visibility: V, sampler: {} },
      { binding: 6, visibility: V, buffer: { type: 'read-only-storage' } },
      { binding: 7, visibility: V, texture: { viewDimension: '2d-array' } },
    ],
  });
}
export const KINDS = (ref) => [
  ...(ref
    ? []
    : [
        {
          label: 'water-mirror',
          mk: (p) => surfaceCode(false, true, true),
          vb: attrs(3),
          kind: 'mirror',
          cullMode: 'back',
          postOnly: true,
        },
      ]),
  {
    label: 'water-surface',
    mk: (p) => cascadeShader(surfaceCode(ref, p, false, !ref && p)),
    trim: !ref,
    vb: attrs(3),
    kind: 'solid',
    cullMode: 'back',
  },
  { label: 'water-far', mk: farCode, vb: attrs(2), kind: 'solid', cullMode: 'none' },
  { label: 'water-falls', mk: fallCode, vb: attrs(5), kind: 'solid', cullMode: 'none' },
  { label: 'water-wet', mk: apronCode, vb: [], kind: 'wet', cullMode: 'none' },
  {
    label: 'water-fallsoft',
    mk: (p) => fallCode(p, 2),
    vb: attrs(5),
    kind: 'spray',
    cullMode: 'none',
    postOnly: true,
    group: 'water-falls',
  },
  { label: 'water-spray', mk: (p) => cascadeSpray(sprayCode(p)), vb: attrs(2, true), kind: 'spray', cullMode: 'none' },
];
//
//
export async function compilePass(ctx, dev, bgl, lists, later = null) {
  const V = 3;
  const sbgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V, texture: {} },
      { binding: 1, visibility: V, texture: { sampleType: 'depth' } },
    ],
  });
  const layout = dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, bgl, sbgl] });
  const hasM = lists.some((l) => l.kind === 'mirror');
  const mbgl =
    hasM &&
    dev.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: V, texture: {} },
        { binding: 1, visibility: V, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: 2, texture: {} },
      ],
    });
  const mlayout = hasM && dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, bgl, mbgl] });
  const mdesc = (n) => ({
    label: 'water-mirror',
    layout,
    vertex: { module: mods[n], entryPoint: 'vs', buffers: lists[n].vb },
    primitive: { topology: 'triangle-list', cullMode: 'back' },
    fragment: { module: mods[n], entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
    depthStencil: { format: 'depth32float', depthCompare: 'greater-equal', depthWriteEnabled: true },
  });
  const compile = (c, l) =>
    ctx.shader ? ctx.shader(c, l) : Promise.resolve(dev.createShaderModule({ code: c, label: l }));
  const held = lists.map((l) => !!later?.(l));
  const modOf = (l) =>
    compile(
      ctx.commonWGSL +
        sceneCode +
        fogHook(ctx.commonWGSL) +
        (l.kind === 'wet' || l.kind === 'spray' ? joined(l.mk(true)) : l.mk(true)),
      l.label,
    );
  const mods = await Promise.all(lists.map((l, n) => (held[n] ? null : modOf(l))));
  const lbgl = dev.createBindGroupLayout({
    entries: [{ binding: 0, visibility: 2, buffer: { type: 'read-only-storage' } }],
  });
  const lpipe = compile(ctx.commonWGSL + fogHook(ctx.commonWGSL) + lightCode, 'water-light').then((lmod) =>
    dev.createRenderPipelineAsync({
      label: 'water-light',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, lbgl] }),
      vertex: { module: lmod, entryPoint: 'vs' },
      fragment: { module: lmod, entryPoint: 'fs', targets: [0, 1, 2].map(() => ({ format: 'rgba16float' })) },
    }),
  );
  const cmod = dev.createShaderModule({ code: FS });
  const over = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  };
  //
  const desc = (l, n, f) => {
    const solid = l.kind === 'solid';
    if (l.kind === 'mirror') return mdesc(n);
    return {
      label: l.label,
      layout: hasM && l.label === 'water-surface' ? mlayout : layout,
      vertex: { module: mods[n], entryPoint: 'vs', buffers: l.vb },
      primitive: { topology: 'triangle-list', cullMode: l.cullMode },
      fragment: {
        module: mods[n],
        entryPoint: 'fs',
        targets: solid
          ? [{ format: f.c }, { format: f.v }]
          : [
              { format: f.c, blend: over },
              { format: f.v, writeMask: 0 },
            ],
      },
      depthStencil: { format: f.d, depthCompare: 'greater-equal', depthWriteEnabled: solid },
    };
  };
  const cdesc = (f) => ({
    layout: 'auto',
    vertex: { module: cmod, entryPoint: 'vs' },
    fragment: { module: cmod, entryPoint: 'fs', targets: [] },
    depthStencil: { format: f.d, depthCompare: 'always', depthWriteEnabled: true },
  });
  let fmt = { c: 'rgba16float', v: 'rg16float', d: 'depth32float' },
    key = 'rgba16float|rg16float|depth32float';
  let lp;
  [lists.pipes, lists.copy, lp] = await Promise.all([
    Promise.all(lists.map((l, n) => (held[n] ? null : dev.createRenderPipelineAsync(desc(l, n, fmt))))),
    dev.createRenderPipelineAsync(cdesc(fmt)),
    lpipe,
  ]);
  const make = (...a) => makePass({ ctx, dev, lists, sbgl, mbgl, lpipe: lp, lbg0: lbgl, desc, cdesc, fmt, key }, ...a);
  const asked = [];
  make.need = (want) =>
    Promise.all(
      lists.map((l, n) =>
        !held[n] || !want(l)
          ? null
          : (asked[n] ||= modOf(l)
              .then((m) => {
                mods[n] = m;
                return dev.createRenderPipelineAsync(desc(l, n, fmt));
              })
              .then((p) => {
                lists.pipes[n] = p;
              })),
      ),
    );
  return make;
}
function makePass(S, bind, U, chunks, lit) {
  const { ctx, dev, lists, sbgl, mbgl, lpipe, desc, cdesc } = S;
  let { fmt, key } = S;
  const lbg = dev.createBindGroup({ layout: S.lbg0, entries: [{ binding: 0, resource: { buffer: lit.buf } }] });
  const latt = [0, 1, 2].map((i) => ({
    view: lit.tex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
    loadOp: 'clear',
    storeOp: 'store',
    clearValue: [0, 0, 0, 0],
  }));
  let T = null;
  const free = () => {
    T?.own?.destroy();
    T?.m?.c.destroy();
    T?.m?.d.destroy();
  };
  const targets = (tg) => {
    const f = {
        c: tg.format || tg.color?.format || 'rgba16float',
        v: tg.velocity?.format || tg.velocityFormat || 'rg16float',
        d: tg.depth?.format || 'depth32float',
      },
      k = `${f.c}|${f.v}|${f.d}`;
    if (k !== key) {
      key = k;
      fmt = f;
      lists.pipes = lists.map((l, n) => (lists.pipes[n] ? dev.createRenderPipeline(desc(l, n, f)) : null));
      lists.copy = dev.createRenderPipeline(cdesc(f));
    }
    free();
    //
    const direct = !!tg.depthCopyView,
      src = direct ? tg.depthCopyView : tg.depthView;
    const own = direct ? null : dev.createTexture({ size: [tg.width, tg.height], format: fmt.d, usage: 16 | 4 });
    const ov = direct ? tg.depthView : own.createView(),
      cb = (v) =>
        dev.createBindGroup({ layout: lists.copy.getBindGroupLayout(0), entries: [{ binding: 0, resource: v }] });
    let m = null;
    if (mbgl) {
      const w = Math.ceil(tg.width / MSCALE),
        h = Math.ceil(tg.height / MSCALE);
      const c = dev.createTexture({ size: [w, h], format: 'rgba16float', usage: 16 | 4 }),
        d = dev.createTexture({ size: [w, h], format: 'depth32float', usage: 16 }),
        cv = c.createView();
      m = {
        w,
        h,
        c,
        d,
        att: {
          colorAttachments: [{ view: cv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
          depthStencilAttachment: {
            view: d.createView(),
            depthClearValue: 0,
            depthLoadOp: 'clear',
            depthStoreOp: 'discard',
          },
        },
        bg: dev.createBindGroup({
          layout: mbgl,
          entries: [
            { binding: 0, resource: tg.colorCopyView },
            { binding: 1, resource: src },
            { binding: 2, resource: cv },
          ],
        }),
      };
    }
    return (T = {
      m,
      key: tg.depthView,
      ck: tg.colorCopyView,
      w: tg.width,
      h: tg.height,
      own,
      ov,
      toOwn: direct ? null : cb(tg.depthView),
      back: direct ? null : cb(ov),
      scene: dev.createBindGroup({
        layout: sbgl,
        entries: [
          { binding: 0, resource: tg.colorCopyView },
          { binding: 1, resource: src },
        ],
      }),
    });
  };
  const draw = (pass, kind, view) =>
    lists.forEach((l, n) => {
      if (!l.draw || l.kind !== kind || ctx.engine?.skip?.has(l.label) || ctx.engine?.skip?.has(l.group)) return;
      const mr = T.m && l.label === 'water-surface';
      pass.setPipeline(lists.pipes[n]);
      pass.setBindGroup(1, bind);
      if (mr) pass.setBindGroup(2, T.m.bg);
      l.draw(pass, view);
      if (mr) pass.setBindGroup(2, T.scene);
    });
  //
  //
  let warmed = false;
  const warm = () => {
    const fb = ctx.engine?.mainView?.bg;
    if (warmed || !fb || ctx.baking || ctx.quality === 'ref') return;
    warmed = true;
    const mk = (format) => dev.createTexture({ size: [8, 8], format, usage: 16 | 4 }),
      tx = [fmt.c, fmt.v, fmt.d, 'rgba16float', 'depth32float'].map(mk),
      [c, v, d, sc, sd] = tx.map((t) => t.createView());
    const scene = dev.createBindGroup({
      layout: sbgl,
      entries: [
        { binding: 0, resource: sc },
        { binding: 1, resource: sd },
      ],
    });
    const mbg =
      mbgl &&
      dev.createBindGroup({
        layout: mbgl,
        entries: [
          { binding: 0, resource: sc },
          { binding: 1, resource: sd },
          { binding: 2, resource: sc },
        ],
      });
    const att = (view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }),
      dep = { view: d, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' };
    const view = { kind: 'main', own: true, camPos: [0, 0, 0], planes: null, pxScale: 1000 },
      enc = dev.createCommandEncoder();
    const lp = enc.beginRenderPass({ colorAttachments: latt });
    lp.setPipeline(lpipe);
    lp.setBindGroup(0, fb);
    lp.setBindGroup(1, lbg);
    lp.setScissorRect(0, 0, 8, 4);
    lp.draw(3);
    lp.end();
    const go = (atts, mirror) => {
      const p = enc.beginRenderPass({ colorAttachments: atts, depthStencilAttachment: dep });
      p.setBindGroup(0, fb);
      let left = 0;
      const one = {
        setVertexBuffer: (...a) => p.setVertexBuffer(...a),
        setIndexBuffer: (...a) => p.setIndexBuffer(...a),
        draw: (n, i = 1, f = 0, g = 0) => {
          if (left-- > 0) p.draw(Math.min(n, 96), 1, f, g);
        },
        drawIndexed: (n, i = 1, f = 0) => {
          if (left-- > 0) p.drawIndexed(Math.min(n, 96), 1, f);
        },
      };
      lists.forEach((l, n) => {
        if (!l.draw || (l.kind === 'mirror') !== mirror) return;
        left = 1;
        p.setPipeline(lists.pipes[n]);
        p.setBindGroup(1, bind);
        p.setBindGroup(2, mbg && l.label === 'water-surface' ? mbg : scene);
        l.draw(one, view);
      });
      p.end();
    };
    if (mbgl) go([att(c)], true);
    go([att(c), att(v)], false);
    dev.queue.submit([enc.finish()]);
    dev.queue.onSubmittedWorkDone().then(
      () => tx.forEach((t) => t.destroy()),
      () => {},
    );
  };
  return {
    warm,
    lpipe,
    lbg0: S.lbg0,
    run(enc, tg) {
      const fr = tg.fr;
      if (!fr || !tg.depthView || !tg.colorCopyView || !tg.velocityView || !tg.frameBG) return;
      //
      if (!T || T.key !== tg.depthView || T.ck !== tg.colorCopyView || T.w !== tg.width) {
        targets(tg);
        if (T.m) enc.beginRenderPass(T.m.att).end();
      }
      const m = tg.viewProj || fr.viewProj,
        R = rect(chunks, m, tg.width, tg.height, fr.camPos);
      if (!R) return;
      tg.need?.();
      const farOnly = R.v1 === 0,
        r0 = farOnly ? 0 : Math.max(0, Math.floor(R.v0 * 256) - 4),
        r1 = farOnly ? 4 : Math.min(256, Math.ceil(R.v1 * 256) + 4);
      const fov = ((tg.lens?.fovY || fr.cam?.fovY || 40) * Math.PI) / 180;
      const view = {
        kind: 'main',
        own: true,
        camPos: fr.camPos,
        planes: planes(m),
        pxScale: tg.height / (2 * Math.tan(fov / 2)),
      };
      const ts = (n) => {
        try {
          return ctx.timing?.(n) || undefined;
        } catch {
          return undefined;
        }
      };
      const col = { view: tg.colorView, loadOp: 'load', storeOp: 'store' };
      const copy = (v, bg) => {
        const p = enc.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: { view: v, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        p.setPipeline(lists.copy);
        p.setBindGroup(0, bg);
        p.draw(3);
        p.end();
      };
      const begin = (atts, depth, name) => {
        const d = { colorAttachments: atts, depthStencilAttachment: depth };
        const t = ts(name);
        if (t) d.timestampWrites = t;
        const p = enc.beginRenderPass(d);
        p.setScissorRect(...R);
        p.setBindGroup(0, tg.frameBG);
        p.setBindGroup(2, T.scene);
        return p;
      };
      if (!farOnly) {
        const p = enc.beginRenderPass({ colorAttachments: latt });
        p.setPipeline(lpipe);
        p.setBindGroup(0, tg.frameBG);
        p.setBindGroup(1, lbg);
        p.setScissorRect(0, r0, 8, r1 - r0);
        p.draw(3);
        p.end();
      }
      if (T.toOwn) copy(T.ov, T.toOwn);
      if (T.m && !farOnly) {
        const q = enc.beginRenderPass(T.m.att);
        q.setBindGroup(0, tg.frameBG);
        q.setBindGroup(2, T.scene);
        draw(q, 'mirror', view);
        q.end();
      }
      const p = begin(
        [col, { view: tg.velocityView, loadOp: 'load', storeOp: 'store' }],
        { view: T.ov, depthLoadOp: 'load', depthStoreOp: 'store' },
        'water',
      );
      if (U[13] > 0 && !farOnly && R.wet) {
        p.setScissorRect(...R.wet);
        draw(p, 'wet', view);
        p.setScissorRect(...R);
      }
      draw(p, 'solid', view);
      if (!farOnly && R.near < 560) draw(p, 'spray', view);
      p.end();
      if (T.back) {
        const q = enc.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: { view: tg.depthView, depthLoadOp: 'load', depthStoreOp: 'store' },
        });
        q.setScissorRect(...R);
        q.setPipeline(lists.copy);
        q.setBindGroup(0, T.back);
        q.draw(3);
        q.end();
      }
    },
    dispose: free,
  };
}
