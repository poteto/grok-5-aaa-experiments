import { OPAQUE_TARGETS, DEPTH_STATE } from '../../engine/renderer.js';
import { indexBuffer } from '../../engine/gpu.js';
import * as S from './shade.js';
const { MAXC, ATW } = S;
import * as C from '../../engine/compile.js';
import * as O from './one.js';
const { merged, BAKE } = O;

const pipe = (dev, d) => GPUDevice.prototype.createRenderPipelineAsync.call(dev, d);

function twoPass(r, make, code, snow, rows, n, buf) {
  const dev = r.device,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const mod = make({ code, label: 'pwcrumb' });
  const e0 = { binding: 0, visibility: VF, buffer: { type: 'read-only-storage' } };
  const LB = dev.createBindGroupLayout({
    entries: [e0, { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'storage' } }],
  });
  const LD = dev.createBindGroupLayout({
    entries: [e0, { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }],
  });
  const T3 = [0, 1, 2].map(() => ({ format: 'rgba16float', writeMask: 0 }));
  const ready = Promise.all([
    pipe(dev, {
      label: 'pwcrumbBake',
      layout: r.pipelineLayout([snow.layout, LB]),
      vertex: { module: mod, entryPoint: 'pcrBakeV' },
      fragment: { module: mod, entryPoint: 'pcrBakeF', targets: T3 },
    }),
    pipe(dev, {
      label: 'pwcrumb',
      layout: r.pipelineLayout([snow.layout, LD]),
      vertex: { module: mod, entryPoint: 'cv' },
      fragment: { module: mod, entryPoint: 'clodFs', targets: OPAQUE_TARGETS },
      depthStencil: DEPTH_STATE,
      primitive: { cullMode: 'back' },
    }),
  ]);
  const lit = dev.createBuffer({
    size: Math.max(1, n) * 12 * 16,
    usage: GPUBufferUsage.STORAGE,
    label: 'pwcrumbLight',
  });
  const views = T3.map(() =>
    dev
      .createTexture({
        size: [ATW * 2, rows * 2],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
        label: 'pwcrumbBake',
      })
      .createView(),
  );
  return {
    ready,
    gb: dev.createBindGroup({
      layout: LB,
      entries: [
        { binding: 0, resource: { buffer: buf } },
        { binding: 1, resource: { buffer: lit } },
      ],
    }),
    gd: dev.createBindGroup({
      layout: LD,
      entries: [
        { binding: 0, resource: { buffer: buf } },
        { binding: 2, resource: { buffer: lit } },
      ],
    }),
    pass: {
      colorAttachments: views.map((view) => ({ view, loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 0] })),
    },
  };
}

function onePass(r, make, code, snow, rows, buf) {
  const dev = r.device,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    W = ATW * 2,
    half = W * rows * 2;
  if (
    OPAQUE_TARGETS.length !== 3 ||
    OPAQUE_TARGETS[0].format !== 'rgba16float' ||
    OPAQUE_TARGETS[2].format !== 'rgba16float' ||
    OPAQUE_TARGETS.some((t) => t.blend || (t.writeMask ?? 15) !== 15) ||
    (W * 8) % 256
  )
    return null;
  const one = merged(code, half, ATW);
  if (!one) return null;
  const mod = make({ code: one, label: 'pwcrumb' });
  const L1 = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
    ],
  });
  const layout = r.pipelineLayout([snow.layout, L1]);
  const ready = pipe(dev, {
    label: 'pwcrumb',
    layout,
    vertex: { module: mod, entryPoint: 'cv' },
    fragment: { module: mod, entryPoint: 'clodFs', targets: OPAQUE_TARGETS },
    depthStencil: DEPTH_STATE,
    primitive: { cullMode: 'back' },
  }).then((p) => [p, p]);
  const hb = dev.createBuffer({
    size: half * 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'pwcrumbLight',
  });
  const g = dev.createBindGroup({
    layout: L1,
    entries: [
      { binding: 0, resource: { buffer: buf } },
      { binding: 2, resource: { buffer: hb } },
    ],
  });
  const tex = (format, u = 0) =>
    dev.createTexture({
      size: [W, rows * 2],
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | u,
      label: 'pwcrumbBake',
    });
  const T = OPAQUE_TARGETS.map((t, i) => tex(t.format, i === 1 ? 0 : GPUTextureUsage.COPY_SRC));
  return {
    ready,
    gb: g,
    gd: g,
    first: BAKE,
    pass: {
      colorAttachments: T.map((t, i) => ({
        view: t.createView(),
        loadOp: 'clear',
        storeOp: i === 1 ? 'discard' : 'store',
        clearValue: [0, 0, 0, 0],
      })),
      depthStencilAttachment: {
        view: tex(DEPTH_STATE.format).createView(),
        depthClearValue: 0,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
      },
    },
    after: (enc, h) => {
      for (let j = 0; j < 2; j++)
        enc.copyTextureToBuffer({ texture: T[j * 2] }, { buffer: hb, offset: j * half * 8, bytesPerRow: W * 8 }, [
          W,
          h,
        ]);
    },
  };
}

export async function createDraw(r, make, code, snow, list, meshes, opt = {}) {
  const dev = r.device;
  const n = Math.min(list.length, MAXC),
    rows = Math.max(1, Math.ceil(n / ATW));
  const L = new Uint32Array(MAXC + 4),
    lo = new Uint32Array(n);
  const buf = dev.createBuffer({
    size: L.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'pwcrumbList',
  });
  const ib = meshes.map((m) => ({ b: indexBuffer(dev, Uint32Array.from(m.I)), n: m.I.length }));
  let P = null,
    pb = null,
    pd = null;
  const own = () => {
    let Q = null;
    if (opt.one !== false)
      try {
        Q = onePass(r, make, code, snow, rows, buf);
      } catch {
        Q = null;
      }
    const take = (q) =>
      q.ready.then((p) => {
        P = q;
        [pb, pd] = p;
      });
    const two = () => take(twoPass(r, make, code, snow, rows, n, buf));
    return Q
      ? take(Q).catch((e) => {
          console.warn('[pwcrumb] ' + String(e?.message || e).slice(0, 300));
          return two();
        })
      : two();
  };
  let lend = null;
  const lender = opt.lend !== false && globalThis.__spfold?.lend;
  if (typeof lender === 'function')
    try {
      lend = lender({
        r,
        code,
        parts: () => O.parts(code),
        opt: { spare: [S.GRID0 - (MAXC - n) * S.PER, S.GRID0] },
        snow,
        n,
        L,
        buf,
        ib,
        targets: OPAQUE_TARGETS,
        depth: DEPTH_STATE,
        own,
      });
    } catch (e) {
      console.warn('[pwcrumb] ' + String(e?.message || e).slice(0, 300));
      lend = null;
    }
  const ready = lend ? lend.ready : own();
  const api = {
    ready,
    on: true,
    hi: 0,
    cnt: 0,
    lodR: 0.0,
    get one() {
      return P ? (P.after ? 'one' : 'two') : lend ? 'lent' : '';
    },
  };
  api.update = (f, k, amount, size) => {
    api.cnt = api.hi = 0;
    if (!api.on || !(pb || lend?.live()) || k <= 0) return;
    const M = f.viewProj,
      t = f.time;
    let hi = 0,
      nl = 0;
    for (let i = 0; i < n; i++) {
      const c = list[i];
      if (c.t > t || c.rank >= amount) continue;
      const x = c.x,
        y = c.y,
        z = c.z,
        rad = c.r * size * 1.3;
      const w = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (w < -0.2) continue;
      const m = w + (rad * 2 + 0.1) * Math.abs(f.proj[5]);
      if (Math.abs(M[0] * x + M[4] * y + M[8] * z + M[12]) > m || Math.abs(M[1] * x + M[5] * y + M[9] * z + M[13]) > m)
        continue;
      if (c.r > api.lodR) L[hi++] = i;
      else lo[nl++] = i;
    }
    L.set(lo.subarray(0, nl), hi);
    api.hi = hi;
    api.cnt = hi + nl;
    if (!api.cnt) return;
    L[MAXC] = api.cnt;
    L[MAXC + 1] = hi;
    dev.queue.writeBuffer(buf, 0, L, 0, api.cnt);
    dev.queue.writeBuffer(buf, MAXC * 4, L, MAXC, 2);
    if (!pb) lend.update(f, api);
  };
  api.bake = (enc) => {
    if (!api.cnt) return;
    if (!pb) {
      lend.bake(enc, api);
      return;
    }
    const p = enc.beginRenderPass(P.pass);
    p.setPipeline(pb);
    p.setBindGroup(0, r.frameBG);
    p.setBindGroup(1, r.emptyBG);
    p.setBindGroup(2, snow.bg);
    p.setBindGroup(3, P.gb);
    const h = Math.ceil(api.cnt / ATW) * 2;
    p.setScissorRect(0, 0, ATW * 2, h);
    p.draw(3, 1, 0, P.first || 0);
    p.end();
    P.after?.(enc, h);
  };
  api.draw = (p) => {
    if (!api.cnt) return;
    if (!pb) {
      lend.draw(p, api);
      return;
    }
    p.setPipeline(pd);
    p.setBindGroup(1, r.emptyBG);
    p.setBindGroup(2, snow.bg);
    p.setBindGroup(3, P.gd);
    if (api.hi) {
      p.setIndexBuffer(ib[1].b, 'uint32');
      p.drawIndexed(ib[1].n, api.hi, 0, 0, 0);
    }
    if (api.cnt > api.hi) {
      p.setIndexBuffer(ib[0].b, 'uint32');
      p.drawIndexed(ib[0].n, api.cnt - api.hi, 0, 0, api.hi);
    }
  };
  opt.started?.();
  if (C.deferLoad && Object.hasOwn(dev, 'createRenderPipeline')) {
    const w = ready.catch(() => {});
    w.compilesOnly = true;
    C.deferLoad(w);
  } else await ready;
  return api;
}

export function beforeOpaque(enc, fn) {
  const own = Object.hasOwn(enc, 'beginRenderPass'),
    begin = enc.beginRenderPass;
  enc.beginRenderPass = function (d) {
    if ((d?.colorAttachments?.length ?? 0) !== 3 || !d.depthStencilAttachment) return begin.call(this, d);
    if (own) enc.beginRenderPass = begin;
    else delete enc.beginRenderPass;
    fn(enc);
    return begin.call(this, d);
  };
}
