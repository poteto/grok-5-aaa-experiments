//

function fnBody(src, name) {
  const m = new RegExp(`\\bfn\\s+${name}\\s*\\(`).exec(src);
  if (!m) return null;
  let j = src.indexOf('{', m.index),
    d = 0;
  for (; j < src.length; j++) {
    if (src[j] === '{') d++;
    else if (src[j] === '}' && --d === 0) break;
  }
  return src.slice(m.index, j + 1);
}

export const NOCLOUD = 'fn gtCloud(p: vec3f) -> vec2f { return vec2f(1.0, 1.0); }';

//
export async function cloudCode(common) {
  try {
    const { FOG_WGSL } = await import('../post.js');
    //
    const at = FOG_WGSL.indexOf('fn bd_cloud(');
    const src = FOG_WGSL.slice(Math.max(0, FOG_WGSL.lastIndexOf('fn bk_on(', at))).replace(/\/\/[^\n]*/g, '');
    const PU = FOG_WGSL.match(/struct PU \{[^}]*\}/)?.[0];
    if (!PU || !fnBody(src, 'bd_cloud')) return null;
    const seen = new Set(),
      fns = [],
      vars = new Set();
    const take = (n) => {
      if (seen.has(n)) return;
      seen.add(n);
      if (new RegExp(`\\bfn\\s+${n}\\s*\\(`).test(common)) return;
      const f = fnBody(src, n);
      if (!f) return;
      for (const m of f.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) if (m[1] !== n) take(m[1]);
      for (const m of f.matchAll(/\b[A-Za-z_]\w*\b/g)) vars.add(m[0]);
      fns.push(f);
    };
    take('bd_cloud');
    take('bk_shade');
    take('bk_on');
    take('bk_sun');
    let top = src;
    for (let k = 0; k < 16 && /\{[^{}]*\}/.test(top); k++) top = top.replace(/\{[^{}]*\}/g, ';');
    const decl = [];
    for (const m of top.matchAll(/((?:var<private>|const|alias|override)\s+(\w+)\b[^;]*;)/g))
      if (vars.has(m[2])) decl.push(m[1]);
    for (const m of src.matchAll(/struct\s+(\w+)\s*\{[^}]*\}/g))
      if (vars.has(m[1]) && m[1] !== 'PU') decl.unshift(m[0] + ';');
    const k = (n) => (fnBody(src, n) ? `${n}()` : '1.0');
    return `${PU};\n@group(1) @binding(5) var<uniform> pu: PU;\n${decl.join('\n')}\n${fns.join('\n')}
fn gtCloud(p: vec3f) -> vec2f {
  let s = saturate(bd_cloud(p) * ${k('bk_shade')} * ${k('bk_on')});
  let v = 1.0 - s * 0.92;
  var e = v * mix(${k('bk_sun')}, 1.0, s);
  ${vars.has('bmBoost') ? 'e *= exp2(clamp(bmBoost, -2.0, 1.5));' : ''}
  return vec2f(v, e);
}`;
  } catch (e) {
    return null;
  }
}
