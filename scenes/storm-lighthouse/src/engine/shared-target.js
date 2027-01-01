const pools = new WeakMap(),
  held = new WeakMap();
export function sharedTarget(dev, desc) {
  let P = pools.get(dev);
  if (!P) pools.set(dev, (P = new Map()));
  const key = [desc.label, desc.size, desc.format, desc.usage].join();
  let e = P.get(key);
  if (!e) {
    e = { t: dev.createTexture(desc), n: 0, P, key };
    P.set(key, e);
    held.set(e.t, e);
  }
  e.n++;
  return e.t;
}
export function releaseTarget(t) {
  const e = held.get(t);
  if (!e) return t.destroy();
  if (--e.n === 0) {
    e.P.delete(e.key);
    t.destroy();
  }
}
