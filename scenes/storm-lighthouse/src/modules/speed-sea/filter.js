import { holdLoad, variantPass, liveOff } from './wrap.js';

export const SOFT_LAYERS = ['macroW', 'patchW', 'groupW', 'cw', 'cw2', 'rowW', 'irr', 'Sv', 'o1', 'o2'];

function fnText(src, name) {
  const i = src.search(new RegExp(`\\bfn ${name}\\(`));
  if (i < 0) return null;
  let k = src.indexOf('{', i),
    d = 0;
  for (; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1);
  }
  return null;
}

export function lightFilter(src, binding = 10, layers = SOFT_LAYERS) {
  if (!/@group\(2\)\s*@binding\(1\)\s*var rep: sampler;/.test(src) || /\bsoftSmp\b/.test(src)) return null;
  let code = src,
    n = 0,
    fns = '';
  for (const f of ['driftWeb', 'stillWeb']) {
    const body = fnText(src, f);
    if (!body || !/textureSampleGrad\(\s*webT\s*,\s*rep\s*,/.test(body)) continue;
    let used = 0;
    for (const v of layers)
      code = code.replace(new RegExp(`(?<![\\w.])(${v}\\s*=\\s*)${f}\\(`, 'g'), (m, a) => {
        used++;
        return `${a}${f}Soft(`;
      });
    if (used) {
      fns +=
        body.replace(`fn ${f}(`, `fn ${f}Soft(`).replace(/(textureSampleGrad\(\s*webT\s*,\s*)rep\b/g, '$1softSmp') +
        '\n';
      n += used;
    }
  }
  code = code.replace(/(textureSampleGrad\(\s*slopeT\s*,\s*)rep\b/g, (m, a) => {
    n++;
    return a + 'softSmp';
  });
  if (!n) return null;
  code = code.replace(
    /(@group\(2\)\s*@binding\(1\)\s*var rep: sampler;)/,
    (m) => `${m}\n@group(2) @binding(${binding}) var softSmp: sampler;\n${fns}`,
  );
  return { code, count: n };
}

export function softFilter({ aniso = 4 } = {}) {
  return {
    name: 'filter',
    attach(S) {
      const { sea, dev, engine, ctx, src, desc } = S;
      if (!src || !desc?.fragment || desc.fragment.module !== desc.vertex.module || !sea.drawBG || S.ext) return null;
      const given = desc.vertex.module?.__src;
      if (given !== undefined && given !== ctx.lib.resolve(src)) return null;
      if (!lightFilter(src)) return null;
      if (
        (ctx.lib.resolve(src).match(/var\s+\w+\s*:\s*sampler/g) || []).length >=
        (dev.limits.maxSamplersPerShaderStage || 16)
      )
        return null;
      const smp = dev.createSampler({
        minFilter: 'linear',
        magFilter: 'linear',
        mipmapFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        addressModeW: 'repeat',
        maxAnisotropy: aniso,
      });
      const X = S.extend(2, sea.drawBG, [{ entry: { sampler: {} }, resource: smp }]);
      if (!X) return null;
      const L = lightFilter(src, X.first),
        lean = S.lean && lightFilter(S.lean.code, X.first);
      let v = null,
        asked = false;
      const build = () => {
        asked = true;
        const module = dev.createShaderModule({ label: 'parcelSurfaceSoft', code: ctx.lib.resolve(L.code) });
        holdLoad(
          sea,
          dev
            .createRenderPipelineAsync({
              ...desc,
              layout: X.layout,
              label: 'parcelSurfaceSoft',
              vertex: { ...desc.vertex, module },
              fragment: { ...desc.fragment, module },
            })
            .then(
              (pipe) => {
                v = { pipe, group: X.group };
                h.active = true;
              },
              () => {},
            ),
        );
      };
      const ext = (S.ext = {
        code: lean ? lean.code : L.code,
        full: lean ? L.code : null,
        layout: X.layout,
        group: X.group,
        on: () => !liveOff(engine, 'filter'),
        taken: false,
        alone: () => {
          if (!ext.on()) return null;
          if (!asked) build();
          return v;
        },
      });
      const h = { count: L.count, shared: false };
      h.start = () => {
        if (ext.taken) {
          h.shared = true;
          return;
        }
        build();
        const V = variantPass(S, () => v);
        h.pass = V.pass;
        h.drawn = V.drawn;
      };
      return h;
    },
  };
}
