const KEYS = ['wind', 'extra', 'color'];
const MIN = 16384;
const KEEP = 0.6;

let V = null,
  L = null;

function promising(U, n) {
  const S = 128,
    K = 12;
  let runs = 0;
  for (let k = 0; k < K; k++) {
    let q = Math.floor(((n - S) * k) / (K - 1)) * 4;
    for (let i = 4; i < S * 4; i++, q++) if (U[q + 4] !== U[q]) runs++;
  }
  return runs < K * S * 4 * KEEP;
}

export function fold(a) {
  const U = new Uint32Array(a.buffer, a.byteOffset, a.length),
    n = a.length >> 2;
  if (n < 128 || !promising(U, n)) return null;
  if (!L || L.length < n) {
    L = new Uint32Array(n + 1024);
    V = new Uint32Array(n * 4 + 4096);
  }
  const cnt = [0, 0, 0, 0],
    lim = Math.floor(a.length * KEEP);
  let o = 4;
  for (let c = 0; c < 4; c++) {
    const at = o,
      cap = n >> 1;
    let m = 0,
      i = 0;
    while (i < n && m < cap) {
      const x = U[i * 4 + c];
      let j = i + 1;
      while (j < n && U[j * 4 + c] === x) j++;
      V[at + m] = x;
      L[m++] = j - i;
      i = j;
    }
    if (i < n) {
      for (let j = 0; j < n; j++) V[at + j] = U[j * 4 + c];
      o += n;
    } else {
      V.set(L.subarray(0, m), at + m);
      cnt[c] = m;
      o += m * 2;
    }
    if (o > lim) return null;
  }
  V.set(cnt);
  return V.slice(0, o);
}

export function unfold(F, len) {
  const out = new Float32Array(len),
    U = new Uint32Array(out.buffer),
    n = len >> 2;
  let o = 4;
  for (let c = 0; c < 4; c++) {
    const m = F[c];
    let q = c;
    if (!m) {
      for (let j = 0; j < n; j++, q += 4) U[q] = F[o + j];
      o += n;
      continue;
    }
    for (let k = 0; k < m; k++) {
      const x = F[o + k],
        e = q + F[o + m + k] * 4;
      for (; q < e; q += 4) U[q] = x;
    }
    o += m * 2;
  }
  return out;
}

const put = (g, k, value) =>
  Object.defineProperty(g, k, { value, writable: true, enumerable: true, configurable: true });

const held = new WeakMap();
function hold(F, len, at) {
  let a = null;
  const get = () => {
    if (!a) {
      a = unfold(F, len);
      F = null;
      for (const [g, k] of at) if (Object.getOwnPropertyDescriptor(g, k)?.get === get) put(g, k, a);
      at = null;
    }
    return a;
  };
  const peek = () => F;
  peek.n = len >> 2;
  held.set(get, peek);
  for (const [g, k] of at)
    Object.defineProperty(g, k, {
      get,
      set: (v) => {
        put(g, k, v);
      },
      enumerable: true,
      configurable: true,
    });
}

const bits = new Uint32Array(1),
  real = new Float32Array(bits.buffer);

export function anyPositive(g, k, cs) {
  const get = g && Object.getOwnPropertyDescriptor(g, k)?.get,
    F = get && held.get(get)?.();
  if (!F) return null;
  const n = held.get(get).n;
  let o = 4;
  for (let c = 0; c < 4; c++) {
    const m = F[c],
      cnt = m || n;
    if (cs.includes(c))
      for (let j = 0; j < cnt; j++) {
        bits[0] = F[o + j];
        if (real[0] > 0) return true;
      }
    o += m ? m * 2 : n;
  }
  return false;
}

const plainObj = (o) =>
  o &&
  o.geometry &&
  !o.dynamic &&
  !o.dynamicShadow &&
  !o.dynShadow &&
  !o.soft &&
  !o.skin &&
  !o.dlod &&
  !o.dlodFast &&
  !o.dlodRest &&
  !o.air;

function geometries(engine, r) {
  const list = new Set(),
    off = new Set();
  const add = (o) => {
    if (!o?.geometry) return;
    if (plainObj(o)) {
      list.add(o.geometry);
      if (o.j8was?.geometry) list.add(o.j8was.geometry);
    } else off.add(o.geometry);
  };
  for (const o of r.objects) add(o);
  const skip = new Set();
  for (const g of off) for (const k of KEYS) if (g[k]?.buffer) skip.add(g[k].buffer);
  for (const L of Object.values(engine.objectsByGen || {})) for (const o of L) add(o);
  for (const m of engine.modules || []) for (const o of m.res?.objects || []) add(o);
  for (const p of engine.parts || []) if (p?.geometry && !p.air && !off.has(p.geometry)) list.add(p.geometry);
  return { list, skip };
}

export function folder(engine, r) {
  const { list, skip } = geometries(engine, r),
    seen = new Map();
  for (const g of list) {
    if (typeof g !== 'object' || Object.isFrozen(g)) continue;
    for (const k of KEYS) {
      const d = Object.getOwnPropertyDescriptor(g, k);
      if (!d || !d.configurable || !d.writable || !d.enumerable) continue;
      const a = d.value;
      if (
        !(a instanceof Float32Array) ||
        a.length < MIN ||
        a.length & 3 ||
        a.byteLength !== a.buffer.byteLength ||
        skip.has(a.buffer)
      )
        continue;
      let e = seen.get(a.buffer);
      if (!e) seen.set(a.buffer, (e = { a, at: [] }));
      if (e.a !== a) e.mixed = true;
      e.at.push([g, k]);
    }
  }
  const todo = [...seen.values()].filter((e) => !e.mixed);
  const step = (ms) => {
    const end = performance.now() + ms;
    while (todo.length && performance.now() < end) {
      const e = todo.pop(),
        at = e.at.filter(([g, k]) => Object.getOwnPropertyDescriptor(g, k)?.value === e.a);
      if (at.length !== e.at.length) continue;
      const F = fold(e.a);
      if (!F) continue;
      step.saved += e.a.byteLength - F.byteLength;
      hold(F, e.a.length, at);
    }
    if (!todo.length) V = L = null;
    return todo.length > 0;
  };
  step.saved = 0;
  return step;
}

const turn = () =>
  new Promise((r) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      r();
    };
    c.port2.postMessage(0);
  });

export function foldWhile(engine, r) {
  let step = null,
    over = false;
  const wait = async (p) => {
    if (over) return p;
    let done = false;
    const end = () => {
      done = true;
    };
    Promise.resolve(p).then(end, end);
    await turn();
    try {
      if (!done && !over) step ||= folder(engine, r);
      while (!done && !over) {
        if (!step(4)) wait.stop();
        else await turn();
      }
    } catch {
      wait.stop();
    }
    return p;
  };
  wait.stop = () => {
    over = true;
    step = null;
    V = L = null;
  };
  return wait;
}
