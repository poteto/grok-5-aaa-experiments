// Per-frame scratch shared by the effect passes of every shot. Each pass fills it and reads it back within one

const held = new WeakMap();
/** Returns { o, drop() }. The resource lives until its last holder drops it. */
export function scratch(device, T, kind, make) {
  let m = held.get(T);
  if (!m) held.set(T, (m = {}));
  const e = (m[kind] ||= { o: make(), n: 0 });
  e.n++;
  let gone = false;
  const h = {
    o: e.o,
    createView: () => e.o.createView(),
    destroy() {
      if (gone) return;
      gone = true;
      if (--e.n === 0) {
        e.o.destroy();
        if (m[kind] === e) delete m[kind];
      }
    },
  };
  return h;
}
