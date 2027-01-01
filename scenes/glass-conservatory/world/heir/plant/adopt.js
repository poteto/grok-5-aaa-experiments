export const adopted = (p) => !!(p && (p.botTag || p.atNew || p.botCarried || p.hrFol));

const SPANS = new WeakMap();
const keysOf = (g) => [g.uv, g.extra, g.position, g.normal];
export function noteSpans(g, S) {
  if (!g || !S) return;
  for (const k of keysOf(g)) if (k) SPANS.set(k, S);
}
export function spansOf(p) {
  const g = p?.geometry;
  if (!g?.position) return null;
  const n = g.position.length / 3;
  if (p.hrSpans?.n === n) return p.hrSpans;
  for (const k of keysOf(g)) {
    const S = k && SPANS.get(k);
    if (S && S.n === n) return S;
  }
  return null;
}

function pack(own, plants) {
  const list = [];
  let a = 0;
  for (let v = 1; v <= own.length; v++)
    if (v === own.length || own[v] !== own[a]) {
      list.push([a, v, plants[own[a]] || null]);
      a = v;
    }
  return { n: own.length, list, plants };
}
export function owners(S) {
  const own = new Int32Array(S.n).fill(-1),
    at = new Map(S.plants.map((q, i) => [q, i]));
  for (const [a, b, q] of S.list) if (q) own.fill(at.get(q), a, b);
  return own;
}

let serial = 0;

export function settleSpans(settle, list, ctx, name, ...more) {
  const out = settle(list, ctx, name, ...more);
  try {
    if (!Array.isArray(out)) return out;
    const L = [].concat(list),
      by = new Map(),
      plants = [];
    for (const e of L) {
      const q = {
        key: 's' + serial++,
        root: Array.from(e.at || [0, 0, 0]),
        kind: e.kind || e.hrKind,
        species: e.species || e.hrSpecies,
        name: String(name || ''),
      };
      plants.push(q);
      for (const p of [].concat(e.parts || [])) {
        const g = p?.geometry;
        if (!g?.position) continue;
        let B = by.get(p.mat);
        if (!B) by.set(p.mat, (B = { n: 0, list: [] }));
        const n = g.position.length / 3,
          last = B.list[B.list.length - 1];
        if (last && last[2] === q) last[1] += n;
        else B.list.push([B.n, B.n + n, q]);
        B.n += n;
      }
    }
    for (const p of out) {
      const B = by.get(p.mat),
        g = p.geometry;
      if (B && g?.position && B.n === g.position.length / 3) noteSpans(g, { n: B.n, list: B.list, plants });
    }
  } catch (e) {
    console.warn('foliage spans: ' + e);
  }
  return out;
}

export function subsetSpans(g, I, o) {
  const S = spansOf({ geometry: g });
  if (!S) return o;
  const own = owners(S),
    seen = new Uint8Array(S.n),
    next = new Int32Array(o.position.length / 3);
  let m = 0;
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (!seen[v]) {
      seen[v] = 1;
      next[m++] = own[v];
    }
  }
  noteSpans(o, pack(next, S.plants));
  return o;
}

export function pieces(list, R = {}, keep = true) {
  if (!keep) return Array.isArray(list) ? [] : {};
  if (!Array.isArray(list)) return list;
  const at = (q) => {
    const a = q?.at || q?.root || q?.c || q?.pos;
    return Array.isArray(a) ? (a.length > 2 ? [a[0], a[2]] : a) : null;
  };
  const is = (k, q, i) => {
    if (typeof k === 'number') return k === i;
    if (q?.name === k || q?.key === k) return true;
    const m = /^(-?[\d.]+),\s*(-?[\d.]+)$/.exec(k),
      a = m && at(q);
    return !!a && Math.hypot(a[0] - m[1], a[1] - m[2]) < 0.15;
  };
  const out = [];
  list.forEach((q, i) => {
    if ((R.drop || []).some((k) => is(k, q, i))) return;
    let o = q;
    for (const k in R.move || {}) if (is(k, q, i)) o = { ...o, ...R.move[k] };
    out.push(o);
  });
  return out;
}
