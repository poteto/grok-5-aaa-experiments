import { VF } from '../../core/geo.js';

const HOSTS = {
  'boathouse-h1': [2.6, 4.8, -2.4, 2.4, -0.04],
  'boathouse-h2': [-4.3, 4.3, 0.8, 5.1, 0.05],
  jetty4: [-3.6, 5.3, -1.9, 1.9, 0.76],
  'walk-h2': [-3, 3, -0.7, 0.7, 0.71],
};
const CELL = 0.1;

export function noteDeck(g, ctx, name) {
  if (!g.obj || g.obj.level !== 0 || !g.nv) return;
  if (/^boat-afloat/.test(name)) {
    const seen = new Set(),
      P = [];
    for (let k = 0; k < g.nv; k++) {
      const o = k * VF,
        x = g.v[o],
        y = g.v[o + 1],
        z = g.v[o + 2],
        key = Math.round(x * 10) + ',' + Math.round(y * 10) + ',' + Math.round(z * 10);
      if (!seen.has(key)) {
        seen.add(key);
        P.push(x, y, z);
      }
    }
    ctx.harbourBoat = P;
    return;
  }
  const R = HOSTS[name];
  if (!R) return;
  const [x0, x1, z0, z1, y0] = R,
    nx = Math.ceil((x1 - x0) / CELL),
    nz = Math.ceil((z1 - z0) / CELL);
  const H = new Float32Array(nx * nz).fill(-9),
    V = g.v,
    I = g.i;
  for (let t = 0; t < g.ni; t += 3) {
    const a = I[t] * VF,
      b = I[t + 1] * VF,
      c = I[t + 2] * VF;
    if (V[a + 4] < 0.9 || Math.abs(V[a + 1] - y0) > 0.12) continue;
    const ax = V[a],
      az = V[a + 2],
      bx = V[b],
      bz = V[b + 2],
      cx = V[c],
      cz = V[c + 2];
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / CELL)),
      i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / CELL));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / CELL)),
      j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / CELL));
    if (i0 > i1 || j0 > j1) continue;
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-9) continue;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * CELL,
          pz = z0 + (j + 0.5) * CELL;
        const u = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d,
          v = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d,
          w = 1 - u - v;
        if (u < -0.05 || v < -0.05 || w < -0.05) continue;
        const y = u * V[a + 1] + v * V[b + 1] + w * V[c + 1],
          k = j * nx + i;
        if (y > H[k]) H[k] = y;
      }
  }
  ctx.harbourDeck = { x0, z0, nx, nz, y0, H };
}

const CAST = /* wgsl */ `
@group(0) @binding(0) var<uniform> M: array<vec4f, 3>;
@vertex fn vs(@location(0) p: vec3f) -> @builtin(position) vec4f {
  let q = vec4f(p, 1.0);
  let c = vec3f(dot(M[0], q), dot(M[1], q), dot(M[2], q));
  return vec4f(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, max(c.z, 0.0), 1.0);
}`;

export function watchFine(dev) {
  const got = { view: null };
  try {
    const own = Object.prototype.hasOwnProperty.call(dev, 'createTexture'),
      make = dev.createTexture;
    const undo = () => {
      if (own) dev.createTexture = make;
      else delete dev.createTexture;
    };
    dev.createTexture = function (d) {
      const t = make.call(dev, d);
      if (d && d.label === 'bld.fine') {
        undo();
        const cv = t.createView;
        t.createView = function (o) {
          const v = cv.call(t, o);
          got.view ||= v;
          return v;
        };
      }
      return t;
    };
    got.undo = undo;
  } catch {}
  return got;
}

export async function shareDecks(ctx, { R, B }, got) {
  got.undo && got.undo();
  const dev = ctx.device,
    decks = {};
  for (const b of B.objs) {
    const D = b.ctx && b.ctx.harbourDeck;
    if (!D) continue;
    const m = Array.from(b.m);
    decks[b.name] = {
      m,
      toWorld: (x, y, z) => [m[12] + m[0] * x + m[8] * z, m[13] + y, m[14] + m[2] * x + m[10] * z],
      at(x, z, r = 0.15) {
        let y = -9;
        const n = Math.ceil(r / CELL),
          ci = Math.floor((x - D.x0) / CELL),
          cj = Math.floor((z - D.z0) / CELL);
        for (let j = cj - n; j <= cj + n; j++)
          for (let i = ci - n; i <= ci + n; i++)
            if (i >= 0 && j >= 0 && i < D.nx && j < D.nz) y = Math.max(y, D.H[j * D.nx + i]);
        return y < -8 ? D.y0 : y;
      },
    };
  }
  const casters = [];
  let pipe = null;
  const draw = () => {
    if (!pipe || !got.view || !casters.length || !B.shSize) return;
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: got.view, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    pass.setPipeline(pipe);
    for (const c of casters)
      for (const t of c.tiles) {
        const b = t.b;
        if (!b.tile) continue;
        dev.queue.writeBuffer(t.ub, 0, B.obuf, b.index * 64 + 20, 12);
        pass.setViewport(b.tile[0], b.tile[1], b.tile[2], b.tile[2], 0, 1);
        pass.setScissorRect(b.tile[0], b.tile[1], b.tile[2], b.tile[2]);
        pass.setBindGroup(0, t.bg);
        pass.setVertexBuffer(0, c.vb);
        pass.setIndexBuffer(c.ib, 'uint32');
        pass.drawIndexed(c.n);
      }
    pass.end();
    dev.queue.submit([enc.finish()]);
  };
  if (got.view && B.shSize) {
    const mod = dev.createShaderModule({ code: CAST, label: 'harbour.cast' });
    pipe = await dev.createRenderPipelineAsync({
      label: 'harbour.cast',
      layout: 'auto',
      vertex: {
        module: mod,
        entryPoint: 'vs',
        buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
      },
      primitive: { cullMode: 'none' },
      depthStencil: {
        format: 'depth32float',
        depthWriteEnabled: true,
        depthCompare: 'less',
        depthBias: 2,
        depthBiasSlopeScale: 1.5,
      },
    });
    for (const k of ['setSun', 'setOpen']) {
      const f = R[k];
      R[k] = (...a) => {
        const r = f(...a);
        draw();
        return r;
      };
    }
  }
  const buf = (d, u) => {
    const b = dev.createBuffer({ size: Math.max(16, d.byteLength), usage: u | GPUBufferUsage.COPY_DST });
    dev.queue.writeBuffer(b, 0, d);
    return b;
  };
  const cast = (pos, idx, centre, radius) => {
    if (!pipe) return false;
    const tiles = B.objs
      .filter((b) => b.tile && Math.hypot(b.center[0] - centre[0], b.center[2] - centre[2]) < b.radius + radius + 2)
      .map((b) => {
        const ub = dev.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        return {
          b,
          ub,
          bg: dev.createBindGroup({
            layout: pipe.getBindGroupLayout(0),
            entries: [{ binding: 0, resource: { buffer: ub } }],
          }),
        };
      });
    casters.push({ vb: buf(pos, GPUBufferUsage.VERTEX), ib: buf(idx, GPUBufferUsage.INDEX), n: idx.length, tiles });
    draw();
    return true;
  };
  const boats = [];
  for (const b of B.objs) {
    const P = b.ctx && b.ctx.harbourBoat;
    if (!P) continue;
    b.ctx.harbourBoat = null;
    if (Math.hypot(b.center[0] - 88, b.center[2] + 88) > 40) continue;
    const m = b.m,
      W = new Float32Array(P.length);
    for (let k = 0; k < P.length; k += 3) {
      W[k] = m[12] + m[0] * P[k] + m[8] * P[k + 2];
      W[k + 1] = m[13] + P[k + 1];
      W[k + 2] = m[14] + m[2] * P[k] + m[10] * P[k + 2];
    }
    boats.push({ name: b.name, c: b.center, r: b.radius, pts: W });
  }
  ctx.share && ctx.share('buildings.harbour', { decks, cast, boats });
  return {
    dispose() {
      for (const c of casters) {
        c.vb.destroy();
        c.ib.destroy();
        for (const t of c.tiles) t.ub.destroy();
      }
    },
  };
}
