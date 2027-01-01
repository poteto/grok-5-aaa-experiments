//
//
import { resolveWGSL, NVEC, PARAMS, TAPS } from './shader.js';

const halton = (i, b) => {
  let f = 1,
    r = 0;
  for (let k = 0; i > 0 && k < 64; k++) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};

function inv64(m) {
  const a = [];
  for (let r = 0; r < 4; r++) {
    a.push([m[r], m[4 + r], m[8 + r], m[12 + r], 0, 0, 0, 0]);
    a[r][4 + r] = 1;
  }
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c] || 1e-30;
    for (let k = 0; k < 8; k++) a[c][k] /= d;
    for (let r = 0; r < 4; r++)
      if (r !== c) {
        const f = a[r][c];
        if (f) for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k];
      }
  }
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r][4 + c];
  return o;
}
function mul64(a, b, o, off) {
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[off + c * 4 + r] =
        a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
}
const erf = (x) => {
  const t = 1 / (1 + 0.3275911 * x);
  return (
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)
  );
};
const PROBE = [0, 0, 0.01, 0, 0, 0.0005, 0.7, 0.7, 0.003, -0.7, -0.7, 0.003, 0.7, -0.7, 0.0005];
const same = (a, b) => {
  if (a === b) return true;
  for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > 2e-6 * Math.max(1, Math.abs(a[i]))) return false;
  return true;
};

const PIX = Object.fromEntries(PARAMS.map(([n], i) => [n, i]));
const KEYS = PARAMS.map(([n]) => 'resolve.' + n);
const M0 = NVEC * 4,
  NU = M0 + 44;

//
export const RESOLVE_OPAQUE = true;

export async function createResolve(device, env = {}) {
  const rd =
    typeof env.param === 'function'
      ? (k, d) => {
          const v = +env.param(k, d);
          return Number.isFinite(v) ? v : d;
        }
      : (k, d) => d;
  const compile = env.shader || ((code, label) => Promise.resolve(device.createShaderModule({ code, label })));
  const F = GPUShaderStage.FRAGMENT,
    T = (binding, sampleType = 'float') => ({ binding, visibility: F, texture: { sampleType } });
  const bgl = device.createBindGroupLayout({
    label: 'resolve',
    entries: [
      { binding: 0, visibility: F, buffer: {} },
      T(1),
      T(2),
      T(3, 'depth'),
      T(4),
      { binding: 5, visibility: F, sampler: {} },
      { binding: 6, visibility: F, sampler: { type: 'non-filtering' } },
      T(7),
    ],
  });
  const smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
    snp = device.createSampler();
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const mk = async (up, fast) => {
    const label = up ? 'resolve-up' : fast ? 'resolve' : 'resolve-any',
      module = await compile(resolveWGSL(up, fast), label);
    return device.createRenderPipelineAsync({
      label,
      layout,
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float' }, { format: 'r8unorm' }] },
    });
  };
  //
  const V = [[false], [true], [false, true]];
  const pipes = await Promise.all(V.map((v, i) => (env.up === undefined || (i === 1) === !!env.up ? mk(...v) : null)));
  const pipeAt = (i) =>
    (pipes[i] ||= (() => {
      const [up, fast] = V[i],
        label = up ? 'resolve-up' : fast ? 'resolve' : 'resolve-any',
        module = device.createShaderModule({ code: resolveWGSL(up, fast), label });
      return device.createRenderPipeline({
        label,
        layout,
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float' }, { format: 'r8unorm' }] },
      });
    })());
  for (let i = 0; i < PARAMS.length; i++) rd(KEYS[i], PARAMS[i][1]);
  const ub = device.createBuffer({
    label: 'resolve',
    size: NU * 4,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const U = new Float32Array(NU);
  let G = null,
    lastK = -1;
  const drop = () => {
    if (G) for (const t of G.wt) t.destroy();
    G = null;
  };
  const P = (n) => U[20 + PIX[n]];
  const R = {
    //
    jitter(i, inW, inH, outW = inW, outH = inH) {
      const r = Math.max(1, Math.min(2.5, outW / Math.max(1, inW)));
      const n = Math.max(4, Math.min(64, Math.round(rd('resolve.phases', 16) * r * r)));
      const j = ((((Math.floor(+i) || 0) % n) + n) % n) + 1;
      return [halton(j, 2) - 0.5, halton(j, 3) - 0.5];
    },
    resize({ inW, inH, outW, outH, color, velocity, depth, out }) {
      lastK = -1;
      drop();
      const wt = [0, 1].map(() =>
        device.createTexture({
          label: 'resolve.weight',
          size: [outW, outH],
          format: 'r8unorm',
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        }),
      );
      G = { inW, inH, outW, outH, out, up: inW !== outW || inH !== outH, wt, wv: wt.map((t) => t.createView()) };
      R.rebind(color, velocity, depth);
    },
    //
    rebind(color, velocity, depth) {
      G.bg = [0, 1].map((k) =>
        device.createBindGroup({
          layout: bgl,
          entries: [{ buffer: ub }, color, velocity, depth, G.out[1 - k], smp, snp, G.wv[1 - k]].map(
            (resource, binding) => ({ binding, resource }),
          ),
        }),
      );
    },
    encode(enc, f) {
      if (!G) return;
      const { inW, inH, outW, outH, up } = G,
        k = f.k ? 1 : 0;
      const reset = !!f.reset || f.age === 0 || lastK !== 1 - k;
      lastK = k;
      for (let i = 0; i < PARAMS.length; i++) U[20 + i] = rd(KEYS[i], PARAMS[i][1]);
      const cur = f.viewProj,
        hv = f.histViewProj || f.prevViewProj || cur,
        pv = f.prevViewProj || hv;
      const vdt = f.velDt ?? 1 / 60,
        hdt = Math.abs(f.histDt ?? vdt);
      let mode = 1,
        ratio = 1,
        hs = up ? P('upN') : 1,
        lock = 0;
      if (!reset) {
        if (hdt < 1e-6 && same(cur, hv)) mode = 0;
        else {
          const I = inv64(cur);
          mul64(hv, I, U, M0);
          //
          let cs = 0;
          for (let i = 0; i < PROBE.length; i += 3) {
            const x = PROBE[i],
              y = PROBE[i + 1],
              z = PROBE[i + 2],
              o = M0;
            const w = U[o + 3] * x + U[o + 7] * y + U[o + 11] * z + U[o + 15];
            cs = Math.max(
              cs,
              Math.hypot(
                ((U[o] * x + U[o + 4] * y + U[o + 8] * z + U[o + 12]) / w - x) * outW,
                ((U[o + 1] * x + U[o + 5] * y + U[o + 9] * z + U[o + 13]) / w - y) * outH,
              ) * 0.5 || 0,
            );
          }
          if (hdt > 1e-6) lock = Math.max(0, Math.min(1, 1.25 - (cs * 5) / Math.max(0.25, Math.min(4, hdt * 60)))); //
          ratio = vdt > 1e-7 ? Math.min(4, hdt / vdt) : 0;
          if (ratio < 1e-4) mode = 3;
          else {
            hs /= Math.pow(Math.max(0.5, Math.min(2, hdt * 60)), P('rate'));
            if (Math.abs(ratio - 1) < 0.03 && same(pv, hv)) ratio = 1;
            else {
              mode = 2;
              mul64(pv, I, U, M0 + 16);
            }
          }
        }
      }
      const jx = f.jitter ? f.jitter[0] : 0,
        jy = f.jitter ? f.jitter[1] : 0;
      const rad = Math.max(0.5, Math.min(P('upRadius'), Math.max(1, outW / inW))),
        wide = 20 + PIX.wide;
      U[wide] = Math.max(0.3, Math.min(2.5, U[wide]));
      U[20 + PIX.grainHi] = Math.max(P('grainHi'), P('grainLo') + 0.01);
      U[20 + PIX.keep] = Math.max(0.1, P('keep'));
      U[20 + PIX.nFrozen] = Math.min(62, P('nFrozen'));
      let fs = 0;
      for (let i = 0; i < 9; i++) {
        const x = TAPS[i][0] - jx,
          y = TAPS[i][1] + jy,
          q = Math.max(0, 1 - (x * x + y * y) * U[wide] * 0.3333);
        fs += U[M0 + 32 + i] = q * q * q;
      }
      for (let i = 0; i < 9; i++) U[M0 + 32 + i] /= fs;
      //
      const jw = Math.max(0, Math.min(8, P('jw')));
      U[M0 + 42] = lock;
      U[M0 + 43] =
        Math.exp(-jw * (jx * jx + jy * jy)) * (jw > 1e-3 ? jw / (Math.PI * erf(0.5 * Math.sqrt(jw)) ** 2) : 1);
      U.set([
        inW,
        inH,
        1 / inW,
        1 / inH,
        outW,
        outH,
        1 / outW,
        1 / outH,
        outW / inW,
        outH / inH,
        inW / outW,
        inH / outH,
        //
        -jx,
        jy,
        reset ? 1 : 0,
        Math.max(1e-3, f.exposure || 1),
        mode,
        ratio,
        3 / (rad * rad),
        hs,
      ]);
      device.queue.writeBuffer(ub, 0, U);
      const p = enc.beginRenderPass({
        label: 'resolve',
        colorAttachments: [
          { view: G.out[k], loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
          { view: G.wv[k], loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
        ],
        timestampWrites: (f.timing && f.timing('')) || undefined,
      });
      p.setPipeline(pipeAt(up ? 1 : mode === 1 && !reset && lock <= 0 ? 2 : 0));
      p.setBindGroup(0, G.bg[k]);
      p.draw(3);
      p.end();
    },
    dispose() {
      drop();
      ub.destroy();
    },
  };
  return R;
}
