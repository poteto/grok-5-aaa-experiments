import { COMMON_WGSL } from '../../shaders/common.js';
import { SURFACE_WGSL } from '../../shaders/surface.js';
import { DEFAULT_VERTEX } from '../../shaders/materials.js';
import { shadowOn } from './shadow-fit.js';

const strip = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
const SAMPLERS = new Set(['shadowSamp', 'linSamp', 'repSamp', 'anisoSamp']);

function functions(src, out = new Map()) {
  const re = /\bfn\s+([A-Za-z_]\w*)\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    let i = src.indexOf('{', m.index),
      d = 0,
      j = i;
    for (; j < src.length; j++) {
      const c = src.charCodeAt(j);
      if (c === 123) d++;
      else if (c === 125 && --d === 0) break;
    }
    out.set(m[1], src.slice(m.index, j + 1));
    re.lastIndex = j;
  }
  return out;
}

let shared = null;
function sharedCode() {
  if (shared) return shared;
  const src = strip(COMMON_WGSL + SURFACE_WGSL);
  const bound = [...src.matchAll(/@group\(\s*0u?\s*\)\s*@binding\([^)]*\)\s*var(?:<[^>]*>)?\s+([A-Za-z_]\w*)/g)]
    .map((m) => m[1])
    .filter((n) => n !== 'F' && !SAMPLERS.has(n));
  return (shared = { fns: functions(src), bound: new Set(bound) });
}

function varies(fns, root) {
  const S = sharedCode(),
    seen = new Set(),
    todo = [root];
  if (!fns.has(root)) return true;
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const body = fns.get(f) ?? S.fns.get(f);
    if (body === undefined) continue;
    if (f === 'windOffset' && /^[^{]*\{\s*if \([^{]*\|\| F\.wind\.z <= 0\.0\) \{ return vec3f\(0\.0\); \}/.test(body))
      continue;
    if (/\.\s*v\b/.test(body) && /SurfaceIn/.test(body)) return true;
    for (const m of body.matchAll(/(?<![.\w])([A-Za-z_]\w*)(\s*\(|\s*\.\s*\w+(?:\s*\.\s*\w+)?)?/g)) {
      const id = m[1];
      if (id === 'F') {
        const a = (m[2] || '').replace(/\s/g, '');
        if (a !== '.camPos.w' && a !== '.sunDir' && !a.startsWith('.sunDir.')) return true;
      } else if (S.bound.has(id)) return true;
      else if (m[2] && m[2].trim() === '(' && (fns.has(id) || S.fns.has(id))) todo.push(id);
    }
  }
  return false;
}

const known = new WeakMap();
function steady(r, m) {
  const custom = m.kind === 'custom' || m.wgsl,
    vs = custom ? m.vertexWgsl : null,
    cut = m.alphaTest != null;
  if ((!vs || vs === DEFAULT_VERTEX) && !cut) return true;
  if (known.has(m)) return known.get(m);
  let ok = false;
  try {
    const src = strip(r._srcOf(m) + '\n' + (m.alphaWgsl || '')),
      fns = functions(src);
    ok =
      !/@group\(\s*0|\balias\b/.test(src) &&
      !(vs && vs !== DEFAULT_VERTEX && varies(fns, 'materialVertex')) &&
      !(cut && varies(fns, m.alphaWgsl ? 'materialAlpha' : 'materialSurface'));
  } catch (e) {
    ok = false;
  }
  known.set(m, ok);
  return ok;
}

export function viewShadows(r, all) {
  const S = r.shadows,
    view = r.objects;
  if (!shadowOn || !S?.casters || !all || all === view) return r._cachedShadows();
  r.objects = all;
  try {
    let ok = S.spdSteady;
    if (!ok || ok.n !== all.length || ok.key !== r._shadowKey || r.shadowDirty) {
      ok = S.spdSteady = {
        n: all.length,
        key: r._shadowKey,
        yes: S.casters().every((o) => o.ownPipeline || !o.material || steady(r, o.material)),
      };
    }
    if (ok.yes) return r._cachedShadows();
  } finally {
    r.objects = view;
  }
  return r._cachedShadows();
}

export function setFit(S, objs, fit) {
  if (shadowOn && S.folHeld && Object.getOwnPropertyDescriptor(S, 'fit')?.set && objs.some((o) => o.folFit)) {
    const f = {};
    S.fit = f;
    if (f.M === undefined) Object.assign(f, fit());
    return f;
  }
  return (S.fit = fit());
}
