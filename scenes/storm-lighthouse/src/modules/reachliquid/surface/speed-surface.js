const OFFS = ['speedSurface', 'speedSurfaceExit'];
const seen = new WeakMap();
export const stats = { rewritten: [], failed: [] };

const isOff = (ctx) =>
  OFFS.some(
    (k) =>
      ctx?.engine?.off?.has(k) ||
      String(ctx?.options?.off || '')
        .split(',')
        .includes(k),
  );
const clean = (s) => s.replace(/\/\/[^\n]*/g, '');

function close(s, i) {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === '{') d++;
    else if (s[k] === '}' && --d === 0) return k;
  }
  return -1;
}

export function earlyExit(src, entry, additive) {
  if (typeof src !== 'string' || !/\bdiscard\b/.test(src) || src.includes('sx_body')) return null;
  const code = clean(src);
  if (/\b(dpdx\w*|dpdy\w*|fwidth\w*|textureSample|textureSampleBias|textureSampleCompare)\b\s*\(/.test(code))
    return null;
  const re = new RegExp(`@fragment\\s+fn\\s+${entry}\\s*\\(([^)]*(?:\\([^)]*\\)[^)]*)*)\\)\\s*->\\s*([^{]+?)\\s*\\{`);
  const m = code.match(re);
  if (!m) return null;
  const open = m.index + m[0].length - 1,
    end = close(code, open);
  if (end < 0) return null;
  const body = code.slice(open + 1, end),
    rest = code.slice(0, m.index) + code.slice(end + 1);
  if (!/\bdiscard\s*;/.test(body) || /\bdiscard\b/.test(rest)) return null;
  const args = m[1]
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
    .map((a) => a.match(/(\w+)\s*:\s*([^:]+)$/));
  if (args.some((a) => !a)) return null;
  const ret = m[2].trim(),
    type = ret.replace(/@location\(\s*\d+\s*\)/, '').trim();
  if (!/^\w+$/.test(type)) return null;
  const sig = args.map((a) => `${a[1]}: ${a[2].trim()}`).join(', '),
    call = `sx_body(${args.map((a) => a[1]).join(', ')})`;
  const head = `@fragment fn ${entry}(${m[1]}) -> ${ret}`;
  let out;
  if (additive) {
    if (/frag_depth|sample_mask/.test((code.match(new RegExp(`struct\\s+${type}\\s*\\{[^}]*\\}`)) || [''])[0]))
      return null;
    out = `fn sx_none() -> ${type} { var z: ${type}; return z; }\nfn sx_body(${sig}) -> ${type} {${body.replace(/\bdiscard\s*;/g, 'return sx_none();')}}\n${head} { return ${call}; }`;
  } else {
    out = `var<private> sx_gone: bool;\nfn sx_none() -> ${type} { sx_gone = true; var z: ${type}; return z; }\nfn sx_body(${sig}) -> ${type} {${body.replace(/\bdiscard\s*;/g, 'return sx_none();')}}\n${head} { let sx_o = ${call}; if (sx_gone) { discard; } return sx_o; }`;
  }
  return code.slice(0, m.index) + out + code.slice(end + 1);
}

export function shader(ctx, code, label) {
  const mod = ctx.shader(code, label);
  try {
    if (typeof code === 'string' && code.includes('discard') && code.includes('@fragment') && !isOff(ctx))
      seen.set(mod, { ctx, code, label });
  } catch {}
  return mod;
}

const isAdd = (t) =>
  t?.blend &&
  ['color', 'alpha'].every(
    (k) =>
      t.blend[k]?.srcFactor === 'one' && t.blend[k]?.dstFactor === 'one' && (t.blend[k].operation || 'add') === 'add',
  );

export function pipeline(dev, desc) {
  let fast = null,
    s = null;
  try {
    s = desc?.fragment?.module && seen.get(desc.fragment.module);
    if (s && desc.fragment.entryPoint && !desc.multisample) {
      const T = [...(desc.fragment.targets || [])].filter(Boolean);
      const add = T.length > 0 && T.every(isAdd) && !desc.depthStencil;
      const full = s.ctx.lib?.resolve ? s.ctx.lib.resolve(s.code) : null;
      const code = earlyExit(full ?? s.code, desc.fragment.entryPoint, add);
      if (code) {
        const mod = full != null ? dev.createShaderModule({ code, label: s.label }) : s.ctx.shader(code, s.label);
        fast = {
          ...desc,
          vertex: desc.vertex.module === desc.fragment.module ? { ...desc.vertex, module: mod } : desc.vertex,
          fragment: { ...desc.fragment, module: mod },
        };
      }
    }
  } catch {
    fast = null;
  }
  if (!fast) return dev.createRenderPipelineAsync(desc);
  const back = (e) => {
    stats.failed.push(desc.label);
    console.warn('[speedSurface] kept the original shader for', desc.label, e?.message || e);
    return dev.createRenderPipelineAsync(desc);
  };
  try {
    return dev.createRenderPipelineAsync(fast).then((p) => {
      stats.rewritten.push(desc.label);
      return p;
    }, back);
  } catch (e) {
    return back(e);
  }
}
