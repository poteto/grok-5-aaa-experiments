import { strandOne } from '../../engine/slim.js';

export function compactStrand(code, M, K) {
  const R = [
    ['var P: array<vec3f, 16>', `var P: array<vec3f, ${M}>`],
    ['var taus: array<f32, 16>; var vs: array<vec2f, 16>;', `var taus: array<f32, ${M}>; var vs: array<vec2f, ${M}>;`],
    ['let Mm = min(M, 16u);', `let Mm = min(M, ${M}u);`],
    ['k < 16u', `k < ${M}u`],
    ['let K = min((j0.w >> 8u) & 255u, 32u);', `let K = ${K}u;`],
    ['let whisk = ((h2.w >> 8u) & 255u) == 1u;', 'let whisk = false;'],
    ['smoothC = M > K;', 'smoothC = false;'],
  ];
  if (M > K || M < 2) return null;
  for (const [a, b] of R) {
    if (!code.includes(a)) return null;
    code = code.replace(a, b);
  }
  return code;
}

export const JOB_SLACK = 16;
export function prepareStrands(ctx, code, M, K, { LL, Lstr, bufs, jobIndex, ju }) {
  if (ctx.options.strandSplit === false) return null;
  const src = compactStrand(code, M, K);
  if (!src) return null;
  const r = ctx.renderer,
    dev = r.device,
    groups = new Map();
  let cut = -1;
  const group = (at) => {
    let g = groups.get(at);
    if (g) return g;
    if (groups.size > 64) groups.clear();
    g = dev.createBindGroup({
      layout: Lstr,
      entries: bufs.map((buffer, binding) => ({
        binding,
        resource: binding === jobIndex ? { buffer, offset: at * 32 } : { buffer },
      })),
    });
    groups.set(at, g);
    return g;
  };
  const api = {
    pipe: null,
    fits: (m, k, whisk) => m <= M && k === K && !whisk,
    reset() {
      cut = -1;
    },
    start(nj) {
      if (cut >= 0) return nj;
      const a = Math.ceil(nj / 8) * 8;
      ju.fill(0, nj * 8, a * 8);
      cut = a;
      return a;
    },
    encode(c, full, gFull, nj) {
      if (!api.pipe) {
        c.setPipeline(full);
        c.setBindGroup(3, gFull);
        c.dispatchWorkgroups(nj);
        return;
      }
      const n0 = cut < 0 ? nj : cut;
      if (n0) {
        c.setPipeline(api.pipe);
        c.setBindGroup(3, gFull);
        c.dispatchWorkgroups(n0);
      }
      if (cut >= 0 && nj > cut) {
        c.setPipeline(full);
        c.setBindGroup(3, group(cut));
        c.dispatchWorkgroups(nj - cut);
      }
    },
    done: dev
      .createComputePipelineAsync({
        label: 'heroStrand',
        layout: r.pipelineLayout([LL, Lstr]),
        compute: {
          module: dev.createShaderModule({ code: r.commonWGSL + src, label: 'heroStrand' }),
          entryPoint: 'main',
        },
      })
      .then(
        (p) => {
          api.pipe = p;
        },
        (e) => console.warn('[strandSplit] off:', e.message),
      ),
  };
  return api;
}

export function oneStrand(ctx, code, M, K, longest) {
  strandOne(null);
  if (ctx.options.strandSplit !== undefined || longest >= 16 || longest < M || !compactStrand(code, M, K)) return null;
  const o = { M: longest, fit: M, K, done: false };
  return strandOne(o) ? o : null;
}
