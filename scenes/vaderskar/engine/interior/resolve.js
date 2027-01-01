const TAPS = [
  [2, 0],
  [-2, 0],
  [0, 2],
  [0, -2],
  [2, 2],
  [-2, 2],
  [2, -2],
  [-2, -2],
];

export function gatherCode(code) {
  const A = /(let iext = 1\.0 \/ \()sd( \* [^;\n]+;)/,
    B = /(clipTo\(past, m1, )sd( \*)/,
    C = /(clipTo\(H, m1, )sd( \*)/;
  if (
    ![
      A,
      B,
      C,
      /let slot0 = /,
      /var m2 = 0\.0;/,
      /let moving = /,
      /let cls = /,
      /let react = /,
      /fn clI\(/,
      /fn wk\(/,
    ].every((r) => r.test(code))
  )
    return null;
  const n = (9 + TAPS.length).toFixed(1);
  const taps = TAPS.map(
    ([x, y]) => `{ let y = wk(textureLoad(rC, clI(ip + vec2i(${x}, ${y})), slot0, 0).rgb); vkA += y; vkB += y * y; }`,
  ).join(' ');
  const wide = `var vkSd = sd; if (cls == 4 && !moving && react <= 0.0) { var vkA = m1 * 9.0; var vkB = m2; ${taps} vkA /= ${n}; vkSd = max(sd, 2.0 * sqrt(max(vkB / ${n} - vkA * vkA, 0.0)) + abs(vkA - m1)); }\n  `;
  return code
    .replace(A, (_, a, b) => `${wide}${a}vkSd${b}`)
    .replace(B, '$1vkSd$2')
    .replace(C, '$1vkSd$2');
}

export function stillCode(code) {
  const A =
    /let q = wk\(textureLoad\(tH, clO\(p \+ (vec2i\([^;]*?\))\), 0\)\.rgb\); if \(\(up && q > hi \+ mg\) \|\| \(!up && q < lo - mg\)\) \{ cnt\+\+; \}/;
  if (!A.test(code) || !/var tC: texture_2d<f32>/.test(code) || !/fn clI\(/.test(code)) return null;
  return code.replace(
    A,
    (_, o) =>
      `let vkO = ${o}; let q = wk(textureLoad(tH, clO(p + vkO), 0).rgb); let vkC = wk(textureLoad(tC, clI(ip + vkO), 0).rgb); if ((up && q > hi + mg && q > vkC + mg) || (!up && q < lo - mg && q < vkC - mg)) { cnt++; }`,
  );
}

const kindOf = (label) =>
  /^resolve\.gather/.test(label || '') ? gatherCode : /^resolve\.still/.test(label || '') ? stillCode : null;

export function watchResolve(device) {
  const codes = new WeakMap(),
    swap = new Map(),
    pending = [];
  const names = ['createShaderModule', 'createRenderPipelineAsync', 'createRenderPipeline'];
  const prev = {},
    mine = {};
  const put = (k, f) => {
    prev[k] = device[k];
    const o = prev[k];
    mine[k] = f((d) => o.call(device, d));
    device[k] = mine[k];
  };
  const variant = (d, pipe) => {
    const fix = kindOf(d?.label),
      code = fix && codes.get(d.fragment?.module);
    let src = null;
    try {
      src = code && fix(code);
    } catch {
      src = null;
    }
    if (!src) return;
    const label = 'interior.' + d.label,
      module = device.createShaderModule({ code: src, label });
    const v = {
      ...d,
      label,
      vertex: { ...d.vertex, module: d.vertex.module === d.fragment.module ? module : d.vertex.module },
      fragment: { ...d.fragment, module },
    };
    pending.push(
      prev.createRenderPipelineAsync.call(device, v).then(
        (p) => {
          swap.set(pipe, p);
        },
        (e) => console.warn(`[interior] ${label}: ${String(e.message || e).slice(0, 160)}`),
      ),
    );
  };
  put('createShaderModule', (o) => (d) => {
    const m = o(d);
    if (kindOf(d?.label)) codes.set(m, d.code);
    return m;
  });
  put('createRenderPipelineAsync', (o) => (d) => {
    const p = o(d);
    if (kindOf(d?.label)) {
      const q = p.then((pipe) => {
        variant(d, pipe);
        return pipe;
      });
      pending.push(q.catch(() => {}));
      return q;
    }
    return p;
  });
  put('createRenderPipeline', (o) => (d) => {
    const p = o(d);
    if (kindOf(d?.label)) variant(d, p);
    return p;
  });
  return {
    swap,
    async ready() {
      for (let i = 0; i < pending.length; i++) await pending[i];
      pending.length = 0;
      return swap.size;
    },
    run(enc, fn) {
      if (!swap.size) return fn();
      const br = enc.beginRenderPass,
        own = Object.hasOwn(enc, 'beginRenderPass');
      enc.beginRenderPass = function (d) {
        const rp = br.call(enc, d);
        if (d?.label === 'resolve') {
          const sp = rp.setPipeline;
          rp.setPipeline = function (p) {
            sp.call(rp, swap.get(p) || p);
          };
        }
        return rp;
      };
      try {
        return fn();
      } finally {
        if (own) enc.beginRenderPass = br;
        else delete enc.beginRenderPass;
      }
    },
  };
}
