import { finalShader } from '../../engine/slim.js';
import { deferAsync } from '../../engine/compile.js';

const close = (s, o) => {
  let i = o + 1,
    d = 1;
  while (d && i < s.length) {
    const c = s.charCodeAt(i++);
    if (c === 123) d++;
    else if (c === 125) d--;
  }
  return d ? -1 : i;
};
const blank = (s) => s.replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));

function blocks(s, test) {
  const out = [],
    re = /\bif\s*\(/g;
  let m;
  while ((m = re.exec(s))) {
    let i = re.lastIndex,
      d = 1;
    while (d && i < s.length) {
      const c = s[i++];
      if (c === '(') d++;
      else if (c === ')') d--;
    }
    const cond = s.slice(re.lastIndex, i - 1).trim();
    if (!test(cond)) continue;
    const o = s.indexOf('{', i);
    if (o < 0 || s.slice(i, o).trim()) continue;
    const e = close(s, o);
    if (e < 0 || /^\s*else/.test(s.slice(e, e + 12))) return null;
    out.push([m.index, e, cond]);
    re.lastIndex = e;
  }
  return out;
}
const cut = (s, B) => {
  let o = '',
    p = 0;
  for (const [a, b] of B) {
    o += s.slice(p, a);
    p = b;
  }
  return o + s.slice(p);
};

export function splitSnow(code) {
  const S = blank(code);
  const head = 'fn shade(i: VOut) -> GOut {',
    at = S.indexOf(head);
  if (at < 0 || S.indexOf(head, at + 1) >= 0 || /\bdiscard\b|frag_depth/.test(S)) return null;
  const o = at + head.length - 1,
    end = close(S, o);
  if (end < 0) return null;
  if (!/@fragment fn fs\(i: VOut\) -> GOut \{\s*return shade\(i\);\s*\}/.test(S)) return null;
  if (!/var<private> gVol: f32 = 0\.0;/.test(S) || /\bgVol\s*=[^=]/.test(S)) return null;
  const body = S.slice(o + 1, end - 1);
  const pre =
    /^\s*let wp = i\.wp; let p = i\.gp;\s*let toC = frame\.camPos\.xyz - wp; let dist = length\(toC\); let v = toC \/ dist;\s*(let l = frame\.sunDir\.xyz; let E = frame\.sunColor\.rgb;)\s*(let pxw = [^;]*;)\s*var dpx = [^;]*; var dpy = [^;]*; var dwx = [^;]*; var dwy = [^;]*;\s*(let uv = defUV\(p\); let inside = defInside\(uv\);)\s*(let lod0 = [^;]*;)\s*(var a = vec4f\(0\.0\); var b = vec4f\(0\.0, 0\.0, 1\.0, 1\.0\); var c = vec4f\(0\.0\);)\s*(var wideD = 0\.0; var wide = 0\.0; var efade = 1\.0; var reach = 0\.0;)\s*if \(inside\) \{/.exec(
      body,
    );
  if (!pre) return null;
  const bo = pre[0].length - 1,
    be = close(body, bo);
  if (be < 0) return null;
  const read = body.slice(bo + 1, be - 1);
  const C = 'c = textureSampleLevel(fC, linearSmp, uv, lod0);',
    EB = 'let eb = min(uv, 1.0 - uv) / TP.deform.zw; let ef = smoothstep(0.0, 0.15, min(eb.x, eb.y));',
    EC = 'c = mix(vec4f(c.r, 0.0, 0.0, 0.0), c, ef);';
  if (
    ![C, EB, EC, 'if (ef < 1.0) {'].every((t) => read.includes(t)) ||
    (read.match(/(?<![.\w])c(\.\w+)?\s*[-+*\/%]?=[^=]/g) || []).length !== 2
  )
    return null;
  if (/\b(E|v|dpx|dpy|dwx|dwy)\b/.test(read.replace(/\.\w+/g, ''))) return null;
  for (const m of read.matchAll(/(?<![.\w])([A-Za-z_]\w*)(\.\w+)?\s*[-+*\/%]?=[^=]/g))
    if (!/^(a|b|c|wideD|wide|efade|reach)$/.test(m[1]) && !new RegExp(`(let|var) ${m[1]}\\b`).test(read)) return null;
  let rest = body.slice(be);
  const R = 'reach = max(reach, gVol);';
  const ri = rest.indexOf(R);
  if (ri < 0) return null;
  if (/(?<![.\w])reach\s*[-+*\/%]?=[^=]/.test(rest.slice(ri + R.length))) return null;
  const and = (cond, t) => !cond.includes('||') && cond.split('&&').some((q) => q.trim() === t);
  const dead = (cond) =>
    and(cond, 'reach > 0.0') ||
    cond === 'gVol > 0.0' ||
    cond === 'inside && (reach > 0.0 || wideD > 0.0) && pwk > 0.0' ||
    cond === 'wk > 0.0 && inside';
  const B = blocks(rest, dead);
  if (!B || !B.length) return null;
  const row = B.some((b) => b[2] === 'wk > 0.0 && inside');
  if (
    row &&
    (!rest.includes('{ let wk = ft_wide(dist); if (wk > 0.0 && inside) {') ||
      !/fn ft_row\(p: vec2f[^]*?let L = ft_cells\(p\);/.test(S))
  )
    return null;
  rest = cut(rest, B);
  for (const [v, z] of [
    ['cb_k', '0.0'],
    ['ft_rowK', '0.0'],
    ['cb_s', 'vec4f(0.0)'],
    ['cb_m', '0.0'],
    ['cb_in', '0.0'],
    ['ft_in', '0.0'],
  ]) {
    const sets = rest.match(new RegExp(`(?<![.\\w])${v}(\\.\\w+)?\\s*[-+*/%]?=[^=;]*;`, 'g')) || [];
    if (sets.some((q) => q.replace(/\s/g, '') !== `${v}=${z};`)) continue;
    const D = blocks(rest, (cond) => and(cond, `${v} > 0.0`) || (v === 'cb_s' && and(cond, 'cb_s.x > 0.0')));
    if (D) rest = cut(rest, D);
  }
  const bare = rest.replace(/\.\w+/g, '');
  if (/\b(inside|fA|fB|fC)\b/.test(bare)) return null;
  if (
    /(?<![.\w])(a|b|wide|wideD|dist01)(\.\w+)?\s*[-+*\/%]?=[^=]/.test(
      rest.replace('var dist01 = a.a; if (a.a > 0.0 &&', 'if (').replace('dist01 *= mix(', '('),
    )
  )
    return null;
  if (/(?<![.\w])efade\b/.test(rest)) return null;
  const fns = new Map();
  for (const m of S.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    const q = S.indexOf('{', m.index);
    fns.set(m[1], S.slice(q, close(S, q)));
  }
  const seen = new Set(),
    todo = [rest];
  while (todo.length)
    for (const [, f] of todo.pop().matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)) {
      if (seen.has(f) || !fns.has(f)) continue;
      seen.add(f);
      const t = fns.get(f);
      if (/texture\w*\(\s*f[ABC]\b/.test(t)) return null;
      todo.push(t);
    }
  rest = rest.replace(R, 'reach = 0.0;');
  const top = body.slice(0, bo - 'if (inside) '.length);
  const lean = `${top}if (inside) { ${C} ${EB} if (ef < 1.0) { ${EC} } }${rest}`;
  const inv = (s) =>
    s.replace(
      'struct VOut { @builtin(position) pos: vec4f,',
      'struct VOut { @builtin(position) @invariant pos: vec4f,',
    );
  if (!S.includes('struct VOut { @builtin(position) pos: vec4f,')) return null;
  const mark = `
@fragment fn fsMark(i: VOut) -> GOut {
  let wp = i.wp; let p = i.gp;
  let toC = frame.camPos.xyz - wp; let dist = length(toC);
  ${pre[1]} ${pre[2]} ${pre[3]} ${pre[4]} ${pre[5]} ${pre[6]}
  var full = false;
  if (inside) {${read}
    full = any(a != vec4f(0.0)) || any(b != vec4f(0.0, 0.0, 1.0, 1.0)) || reach > 0.0 || wide > 0.0 || wideD > 0.0;
    ${row ? 'if (!full && ft_wide(dist) > 0.0) { full = any(ft_cells(p) > vec4f(0.0)); }' : ''}
  }
  if (!full) { discard; }
  var o: GOut; return o;
}
`;
  return { full: inv(code) + mark, lean: inv(code.slice(0, o + 1) + lean + code.slice(end - 1)) };
}

function overField(cache) {
  const x0 = cache.x0,
    z0 = cache.z0,
    x1 = x0 + cache.nx * cache.cell,
    z1 = z0 + cache.nz * cache.cell;
  return (x, z, s) => {
    const e = s / 16 + 0.05;
    return x + s + e > x0 && x - e < x1 && z + s + e > z0 && z - e < z1;
  };
}

export function snowSplit(device, mod, desc, cache, count, stride, maxNodes, keep) {
  const F = finalShader(mod);
  if (!F || !(cache?.nx > 0 && cache.cell > 0)) return null;
  let K = null;
  try {
    K = splitSnow(F.code);
  } catch (e) {
    console.warn('[snowSplit]', e);
  }
  if (!K) return null;
  const full = F.make({ code: K.full, label: 'snowSurface' }),
    lean = F.make({ code: K.lean, label: 'snowOpen' });
  const vertex = { module: full, entryPoint: 'vs' };
  const api = { on: true, n: 0, busy: 0 };
  let base = null;
  const whole = () => (base ||= device.createRenderPipeline(desc));
  if (keep) whole();
  const mk = (label, module, entryPoint, targets, ds) =>
    deferAsync(
      device,
      {
        ...desc,
        label,
        vertex,
        fragment: { ...desc.fragment, module, entryPoint, targets },
        depthStencil: { ...desc.depthStencil, ...ds },
      },
      false,
      (e) => {
        api.on = false;
        console.warn('[snowSplit] off:', e.message);
        return whole();
      },
    );
  const T = desc.fragment.targets;
  const pMark = mk(
    'snowMark',
    full,
    'fsMark',
    T.map((t) => ({ format: t.format, writeMask: 0 })),
    {},
  );
  if (!pMark) return null;
  const pLean = mk('snowOpen', lean, 'fs', T, {}),
    pFill = mk('snowFill', full, 'fs', T, { depthCompare: 'equal', depthWriteEnabled: false });
  const busy = overField(cache),
    tmp = new Float32Array(stride * maxNodes);
  api.order = (sel, n) => {
    let a = 0,
      b = n;
    for (let i = 0; i < n; i++) {
      const o = i * stride,
        q = busy(sel[o], sel[o + 1], sel[o + 2]) ? a++ : --b;
      tmp.set(sel.subarray(o, o + stride), q * stride);
    }
    sel.set(tmp.subarray(0, n * stride));
    api.n = n;
    api.busy = a;
  };
  api.draw = (pass, n) => {
    if (!api.on || n !== api.n) {
      pass.setPipeline(whole());
      pass.drawIndexed(count, n);
      return;
    }
    const m = api.busy;
    if (m) {
      pass.setPipeline(pMark);
      pass.drawIndexed(count, m);
      pass.setPipeline(pFill);
      pass.drawIndexed(count, m);
    }
    pass.setPipeline(pLean);
    pass.drawIndexed(count, n);
  };
  return api;
}
