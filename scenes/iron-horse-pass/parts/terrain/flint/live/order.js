//
//
//
//
//

//
//
const LATE = ['wall', 'talus'];
//
const PINNED = [];

const SELF = import.meta.url.split('?')[0];
let C = null;

//
function caller() {
  const lim = Error.stackTraceLimit;
  if (lim !== undefined) Error.stackTraceLimit = 20;
  const st = String(new Error().stack || '');
  if (lim !== undefined) Error.stackTraceLimit = lim;
  for (const m of st.matchAll(/((?:https?|file):\/\/[^\s()@]*?\.m?js)(?:\?[^\s:)]*)?:\d+/g)) {
    const u = m[1];
    if (u === SELF) continue;
    const p = u.includes('/parts/') ? u.slice(u.lastIndexOf('/parts/') + 7) : u.split('/').pop();
    const o = /^terrain\/flint\/([^/]+)\//.exec(p);
    return o ? o[1] : p;
  }
  return '';
}
const stem = (k) => k.replace(/(Spots|Hook)$/, '');
function rank(n) {
  const pin = PINNED.indexOf(n);
  if (pin >= 0) return pin;
  const i = C.owners.indexOf(n);
  return i < 0 ? 3000 : (LATE.includes(n) ? 2000 : 1000) + i;
}
const cmp = (a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);

function link() {
  const L = { next: null, fn: null, name: '', from: '', pre: [] };
  //
  L.inner = function (...a) {
    return (L.next || chain()).apply(this, a);
  };
  C.all.add(L.inner);
  return L;
}

function chain() {
  const c = C,
    F = c.F,
    keys = Object.keys(F);
  c.links.forEach((L, i) => {
    const end = c.links[i + 1]?.at;
    const k = L.from
      ? null
      : [...L.pre, ...keys.filter((k) => !L.at.has(k) && (!end || end.has(k)))].find((k) => /(Spots|Hook)$/.test(k));
    L.name = L.from || (k ? stem(k) : '?');
  });
  const sorted = c.links.slice();
  if (PINNED[0] !== 'keep') sorted.sort((a, b) => cmp(a.name, b.name));
  let f = c.root;
  for (const L of sorted) {
    L.next = f;
    f = L.fn;
  }
  //
  const extra = keys.filter((k) => !c.own.has(k)).map((k) => [k, Object.getOwnPropertyDescriptor(F, k)]);
  if (PINNED[0] !== 'keep' && extra.every(([, d]) => d.configurable)) {
    extra.sort((a, b) => cmp(stem(a[0]), stem(b[0])) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    for (const [k] of extra) delete F[k];
    for (const [k, d] of extra) Object.defineProperty(F, k, d);
  }
  const seen = c.links.map((L) => L.name).join(','),
    now = sorted.map((L) => L.name).join(',');
  globalThis.__flintHooks = now;
  if (!c.told && c.links.length) {
    c.told = true;
    console.log(`flint: forest hooks in order ${now} (installed ${seen})`);
  }
  return f;
}

/*                                                                                     */
export function catchHooks(F, owners) {
  if (!F || typeof F.init !== 'function' || Object.isFrozen(F)) return;
  if (C && C.F === F) {
    C.owners = owners;
    C.told = false;
    return;
  }
  const d = Object.getOwnPropertyDescriptor(F, 'init');
  if (!d || !d.configurable || !('value' in d)) return;
  const c = (C = {
    F,
    root: F.init,
    owners,
    links: [],
    all: new Set(),
    own: new Set(Object.keys(F)),
    known: new Set(Object.keys(F)),
    fresh: null,
    told: false,
  });
  c.open = link();
  Object.defineProperty(F, 'init', {
    configurable: true,
    enumerable: d.enumerable,
    //
    get: () => (c.fresh && caller() === c.fresh.from ? c.fresh.fn : c.open.inner),
    set: (v) => {
      if (typeof v !== 'function' || c.all.has(v) || v === c.root) return;
      const from = caller();
      if (c.fresh && from === c.fresh.from) {
        c.fresh.fn = v;
        return;
      } //
      const L = c.open,
        keys = Object.keys(F);
      L.fn = v;
      L.from = from;
      L.at = new Set(keys);
      L.pre = keys.filter((k) => !c.known.has(k) && /(Spots|Hook)$/.test(k));
      c.known = L.at;
      c.links.push(L);
      c.open = link();
      c.fresh = L;
      queueMicrotask(() => {
        if (c.fresh === L) c.fresh = null;
      });
    },
  });
}
