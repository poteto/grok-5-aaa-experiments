const ROOT = new URL('../../', import.meta.url).href;
const seen = new Map();
const hex = (b) => Array.from(new Uint8Array(b, 0, 8), (x) => x.toString(16).padStart(2, '0')).join('');
const one = ([f, h]) => {
  const k = f + '#' + h;
  let p = seen.get(k);
  if (!p)
    seen.set(
      k,
      (p = fetch(new URL(f, ROOT))
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((b) => b && crypto.subtle.digest('SHA-256', b))
        .then((d) => !!d && hex(d) === h)
        .catch(() => false)),
    );
  return p;
};

export function watchCode(code = {}) {
  const all = new Map(),
    t0 = performance.now();
  const check = (n, ms = 500) => {
    const e = all.get(n);
    if (!e) return Promise.resolve(false);
    if (e.v !== undefined) return Promise.resolve(e.v);
    let t;
    return Promise.race([
      e.p,
      new Promise((r) => {
        t = setTimeout(() => r(false), ms);
      }),
    ]).finally(() => clearTimeout(t));
  };
  check.ms = 0;
  for (const n of Object.keys(code)) {
    const L = code[n] || [],
      e = { v: undefined };
    try {
      e.p = L.length
        ? Promise.all(L.map(one)).then(
            (a) => a.every(Boolean),
            () => false,
          )
        : Promise.resolve(false);
    } catch {
      e.p = Promise.resolve(false);
    }
    e.p.then((v) => {
      e.v = v;
      check.ms = Math.round(performance.now() - t0);
    });
    all.set(n, e);
  }
  return check;
}
