import { FETCH, DIR, KB } from './plan.js';

export const ROOT = new URL('../../', import.meta.url);
export const CODE = /\.(html?|m?js|cjs|css|wasm|json|wgsl|glsl|vert|frag|txt|md|svg)$/i;
export const stored = (i, name) => DIR + String(i + 1).padStart(3, '0') + '-' + name;

export const PLAN = [];
const MOVED = new Map();
for (const [dir, names] of FETCH || [])
  for (let n of names) {
    let bg = false,
      worker = false,
      end = false;
    for (; n[0] === '~' || n[0] === '!' || n[0] === '='; n = n.slice(1))
      if (n[0] === '~') bg = true;
      else if (n[0] === '=') bg = end = true;
      else worker = true;
    const href = new URL(dir + n, ROOT).href,
      at = DIR ? new URL(stored(PLAN.length, n), ROOT).href : href;
    const e = { href, at, name: dir + n, bg, worker, end, kb: KB?.[PLAN.length] || 500 };
    PLAN.push(e);
    if (at !== href) MOVED.set(href, at);
  }

export function keyOf(input) {
  const s = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
  if (!s) return '';
  let h = s;
  if (!/^https?:/.test(h)) {
    try {
      h = new URL(h, location.href).href;
    } catch (e) {
      return '';
    }
  }
  const q = h.search(/[?#]/);
  return q < 0 ? h : h.slice(0, q);
}
export const movedTo = (href) => MOVED.get(href);
export function moved(input) {
  const to = MOVED.get(keyOf(input));
  if (!to) return input;
  const s = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const q = s.search(/[?#]/),
    u = to + (q < 0 ? '' : s.slice(q));
  return typeof Request !== 'undefined' && input instanceof Request ? new Request(u, input) : u;
}
export const isData = (href) => href.startsWith(ROOT.href) && !CODE.test(href);
