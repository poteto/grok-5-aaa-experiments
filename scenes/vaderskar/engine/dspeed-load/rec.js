export function hash(s) {
  let a = 0x811c9dc5 | 0,
    b = 0x9e3779b9 | 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + s.length.toString(36);
}
export const canon = (v) => {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object') return typeof v === 'bigint' ? Number(v) : v;
  if (Array.isArray(v)) return v.map(canon);
  if (v instanceof Map) v = Object.fromEntries(v);
  if (typeof v[Symbol.iterator] === 'function' && Object.getPrototypeOf(v) !== Object.prototype)
    return Array.from(v, canon);
  const o = {};
  for (const k of Object.keys(v).sort()) if (k !== 'label' && v[k] !== undefined) o[k] = canon(v[k]);
  return o;
};
export async function readRec(buf) {
  let u = new Uint8Array(buf);
  if (u[0] === 0x1f && u[1] === 0x8b)
    u = new Uint8Array(
      await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
  return JSON.parse(new TextDecoder().decode(u));
}
export function unpacker(M) {
  const lines = M.text.split('\n'),
    ix = M.ix,
    at = new Map(M.mods.map(([h, a, n]) => [h, [a, n]])),
    lays = M.lays || [];
  const code = (h) => {
    const r = at.get(h);
    if (!r) return null;
    const L = [];
    for (let i = r[0]; i < r[0] + r[1]; i += 2) for (let j = 0; j < ix[i + 1]; j++) L.push(lines[ix[i] + j]);
    return L.join('\n');
  };
  const expand = (v) =>
    v && typeof v === 'object'
      ? v.$l !== undefined
        ? lays[v.$l]
        : Array.isArray(v)
          ? v.map(expand)
          : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, expand(x)]))
      : v;
  return { code, expand };
}

export const REC = { p: null, M: null };

export function watchRec(edit) {
  const f0 = globalThis.fetch;
  globalThis.fetch = function (u, ...a) {
    const r = f0.call(this, u, ...a);
    if (REC.p || REC.off) return r;
    const s = String(u?.url || u);
    if (!/\/load\/data\/pipes\.bin$/.test(s)) return r;
    const got = r
      .then((x) => {
        if (!x.ok) throw new Error('recording ' + x.status);
        return x.clone().arrayBuffer();
      })
      .then(readRec);
    REC.p = got.then(
      (M) => (REC.M = M && M.v === 1 && Array.isArray(M.pipes) ? M : null),
      () => null,
    );
    if (!edit) return r;
    return r.then(async (x) => {
      try {
        const M = await REC.p;
        if (!M) return x;
        const out = edit(M);
        return out ? new Response(JSON.stringify(out), { status: 200 }) : x;
      } catch {
        return x;
      }
    });
  };
}
