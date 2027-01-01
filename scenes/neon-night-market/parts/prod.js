import { PARTS } from './prod/parts.js';
import { LEVELS, FALLBACK } from './prod/levels.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => {
  const o = { ...a };
  for (const k in b || {}) o[k] = isObj(a?.[k]) && isObj(b[k]) ? merge(a[k], b[k]) : b[k];
  return o;
};
const isOff = (v) =>
  v === 0 || v === false || v === '0' || v === 'off' || v === 'none' || (isObj(v) && (v.off === 1 || v.off === true));
const norm = (q) => {
  q = String(q ?? '').toLowerCase();
  return /^(live|low|fast|realtime)$/.test(q) ? 'live' : /^(full|high|max)$/.test(q) ? 'full' : null;
};

function fromURL() {
  try {
    const l = globalThis.location;
    if (!l) return {};
    const q = new URLSearchParams(l.search || '');
    return { quality: q.get('quality'), stream: q.get('stream') };
  } catch (e) {
    return {};
  }
}

function own(n, mod, info, S, P) {
  const q = mod && mod.quality;
  if (typeof q === 'function') {
    const r = q('live', S, { stream: P.stream });
    return isObj(r) ? r : {};
  }
  if (isObj(q)) {
    const k = ['live', 'low', 'fast'].find((x) => q[x] !== undefined);
    if (k) return isObj(q[k]) ? q[k] : { quality: q[k] };
  }
  if (typeof q === 'string') return { quality: q };
  if (info.level !== undefined)
    return {
      ...(info.top ? {} : { quality: info.level }),
      ...(info.stream && (P.streamSet || (P.stream && !info.top)) ? { stream: P.stream ? 1 : 0 } : {}),
    };
  return null;
}

function give(o, n, v) {
  if (!v || !Object.keys(v).length) return;
  const u = o[n];
  if (u === undefined || u === null || u === 1 || u === true) o[n] = merge({}, v);
  else if (isObj(u)) o[n] = merge(v, u);
}

export function dispatch(S, ALL) {
  const o = S && S.opts;
  if (!o || S.prod || !S.layout || !Array.isArray(S.movers)) return;
  try {
    choose(S, o, ALL);
  } catch (e) {
    console.warn('prod: quality switch skipped', e);
  }
}

function choose(S, o, ALL) {
  const url = fromURL(),
    level = norm(o.quality) || norm(url.quality) || norm(LEVELS.default) || 'full';
  const user = isObj(o.prod) ? o.prod : {};
  const C = merge(LEVELS[level] || {}, user);
  const P = (S.prod = { quality: level, parts: {}, cfg: C, stream: false, waits: [] });
  Object.defineProperty(P, 'ready', {
    get: () =>
      Promise.all(
        P.waits.map((w) =>
          Promise.resolve()
            .then(() => (typeof w === 'function' ? w() : w))
            .catch(() => false),
        ),
      ).then(() => true),
  });
  if (isOff(o.prod) || o.clay || o.preview || typeof GPUBufferUsage === 'undefined') return;
  P.on = true;
  if (level !== 'live') {
    if (C.parity) {
      const L = LEVELS.live;
      for (const k of ['dof', 'coc', 'blur']) if (C[k] === undefined) C[k] = L[k];
      arm(S, P);
    }
    return;
  }
  if (o.quality !== 'live') o.quality = 'live';
  const want = user.stream ?? (url.stream !== null && url.stream !== undefined ? +url.stream : undefined);
  P.stream = want !== undefined ? !!want : !!C.stream && !o.capture && typeof window !== 'undefined';
  P.streamSet = want !== undefined || !C.stream;
  Object.defineProperty(P, 'opts', { value: o });
  const w = o.tracks ?? globalThis.process?.env?.TRACKS,
    sel = w === undefined || w === null ? null : String(w).split(',');
  const table = ALL || {};
  for (const n of new Set([...Object.keys(PARTS), ...Object.keys(table)])) {
    if (n === 'prod' || n === 'join' || (sel && !sel.includes(n))) continue;
    const mod = table[n],
      info = PARTS[n] || {};
    if (ALL && !mod) continue;
    if (!PARTS[n] && !(mod && mod.quality)) continue;
    if (isOff(o[n])) {
      P.parts[n] = 'off';
      continue;
    }
    try {
      let v = own(n, mod, info, S, P),
        how = 'own';
      if (!v) {
        how = 'fallback';
        const f = (C.parts || {})[n] ?? FALLBACK[n];
        v = typeof f === 'function' ? f(info, P) : f;
        if (!v && !(C.extra || {})[n]) {
          P.parts[n] = 'none';
          continue;
        }
      } else if (n === 'kitchen' && info.fire !== undefined && !info.forwards)
        v = merge(v, { fireOpts: { quality: info.fire, ...(P.stream && info.fireStream ? { stream: 1 } : {}) } });
      if (v && v.$top) {
        for (const k in v.$top) if (o[k] === undefined) o[k] = v.$top[k];
        v = { ...v };
        delete v.$top;
      }
      if ((C.extra || {})[n]) v = merge(v || {}, C.extra[n]);
      give(o, n, v);
      P.parts[n] = how;
    } catch (e) {
      console.warn(`prod: ${n} left as it is (${e.message})`);
      P.parts[n] = 'error';
    }
  }
  arm(S, P);
}

function arm(S, P) {
  (S.sceneExt ||= {}).prod = async (ctx) => {
    try {
      return await (await import('./prod/frame.js')).extend(ctx, P);
    } catch (e) {
      console.warn('prod: frame hooks skipped', e);
      return null;
    }
  };
}
