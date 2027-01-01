const BIND = 53;
const over = (near) => /* wgsl */ `
@group(1) @binding(${BIND}) var rfxLayer: texture_2d<f32>;
fn rfxOver(c: vec3f, uv: vec2f) -> vec3f {
  var g = textureSampleLevel(rfxLayer, linearSmp, uv, 0.0);
  if (g.a <= 0.0) { return c; }
  ${near ? 'if (U.g.w > 0.5) { g *= 1.0 - saturate(textureSampleLevel(dofNear, linearSmp, uv, 0.0).a); }' : ''}
  return max(c, vec3f(0.0)) * (1.0 - saturate(g.a)) + g.rgb;
}
`;
export function patch(code) {
  if (
    typeof code !== 'string' ||
    !code.includes('dofComposite') ||
    code.includes('rfxOver') ||
    code.includes(`@binding(${BIND})`)
  )
    return null;
  const at = code.search(/@fragment\s+fn\s+fsMain\s*\(\s*i\s*:\s*FSOut\s*\)/);
  if (at < 0) return null;
  const head = code.slice(0, at),
    body = code.slice(at);
  const near =
    /var dofNear\s*:\s*texture_2d<f32>/.test(head) &&
    /var<uniform> U\s*:\s*PostU/.test(head) &&
    head.includes('if (U.g.w < 0.5) { return vec4f(c0, 0.0); }');
  const ins = (i) => head + over(near) + body.slice(0, i) + '\n  c = rfxOver(c, i.uv);\n  ' + body.slice(i);
  if (/var c\s*(:\s*vec3f\s*)?=/.test(body))
    for (const re of [/c = \(c \+ add\) \*/, /c \*= U\.a\.x;/]) {
      const m = re.exec(body);
      if (m) return ins(m.index);
    }
  const m = /var c = dc\.rgb;/.exec(body);
  return m ? ins(m.index + m[0].length) : null;
}
export function install(st) {
  const prev = globalThis.__perfTiles;
  if (prev?.rfx) {
    prev.rfx.st = st;
    return;
  }
  const box = { st };
  const hook = (r, make, label, code, entries, targets) => {
    const build = (c, e) => (prev ? prev(r, make, label, c, e, targets) : make(r, label, c, e, targets));
    let src = null;
    try {
      if (Array.isArray(entries) && !entries.some((e) => e.binding === BIND)) src = patch(code);
    } catch {
      src = null;
    }
    if (!src) return build(code, entries);
    const P = build(src, [
      ...entries,
      { binding: BIND, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
    ]);
    box.st.hooked.push(label);
    const kept = new Map();
    return {
      ...P,
      bind(res) {
        const S = box.st,
          g = P.bind({ ...res, [BIND]: S.view(r) });
        kept.set(g, { res, gen: S.gen, g });
        if (kept.size > 64) kept.delete(kept.keys().next().value);
        return g;
      },
      run(enc, g, views, load) {
        const S = box.st,
          k = kept.get(g);
        S.seen = true;
        try {
          S.draw?.(enc);
        } catch (e) {
          console.error('[rfx]', e?.stack || e);
          S.draw = null;
        }
        if (k && k.gen !== S.gen) {
          k.g = P.bind({ ...k.res, [BIND]: S.view(r) });
          k.gen = S.gen;
        }
        return P.run(enc, k ? k.g : g, views, load);
      },
    };
  };
  hook.rfx = box;
  globalThis.__perfTiles = hook;
}
