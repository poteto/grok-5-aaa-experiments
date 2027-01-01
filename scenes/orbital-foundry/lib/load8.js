//
//
//
//
//
//
//

const G = globalThis;
const KINDS = [
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
];
const PROTOS = new Set(KINDS.map((C) => C.prototype));
const ITER = Symbol.iterator,
  arrIter = Array.prototype[ITER],
  taIter = Object.getPrototypeOf(Float32Array.prototype)[ITER];
const st = (G.__load8 = { on: true, active: ['copies'], copies: 0 });

function copier(C) {
  return {
    from(src, map, self) {
      if (st.on && src !== null && typeof src === 'object' && (map === undefined || typeof map === 'function')) {
        const p = Object.getPrototypeOf(src);
        const typed = PROTOS.has(p) && src[ITER] === taIter;
        if (typed || (p === Array.prototype && Array.isArray(src) && src[ITER] === arrIter)) {
          st.copies++;
          const n = src.length;
          if (map === undefined) {
            if (typed) return new C(src);
            const out = new C(n);
            out.set(src);
            return out;
          }
          //
          const vals = typed ? new p.constructor(src) : src.slice(),
            out = new C(n);
          for (let i = 0; i < n; i++) out[i] = self === undefined ? map(vals[i], i) : map.call(self, vals[i], i);
          return out;
        }
        if (
          map !== undefined &&
          p === Object.prototype &&
          src[ITER] === undefined &&
          Number.isInteger(src.length) &&
          src.length >= 0 &&
          Object.keys(src).length === 1
        ) {
          st.copies++;
          const n = src.length,
            out = new C(n);
          for (let i = 0; i < n; i++) out[i] = self === undefined ? map(undefined, i) : map.call(self, undefined, i);
          return out;
        }
      }
      return C.from.apply(C, arguments);
    },
  };
}
/*                                                                     */
export const L8 = Object.fromEntries(KINDS.map((C) => [C.name, copier(C)]));

/*                                              */
export function startLoad8(config) {
  const c = G.__cfg || {},
    v = { ...(config?.perfConfig || {}), ...(c.config?.perfConfig || {}), ...(c.perfConfig || {}) }.load8;
  st.on = !(v === false || v === 'off' || v === 0);
  st.active = st.on ? ['copies'] : [];
  st.copies = 0;
  return (G.__load8 = st);
}

/*                                                                                          */
export const onlyLoad8 = (k, v) => {
  const one = (o) => !!o && typeof o === 'object' && Object.keys(o).length === 1 && 'load8' in o;
  return k === 'perfConfig'
    ? one(v)
    : k === 'config'
      ? !!v && typeof v === 'object' && Object.keys(v).length === 1 && one(v.perfConfig)
      : false;
};
