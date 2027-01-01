export function airLater(X, ctx) {
  if (
    ctx.query?.get('swift.air') === '0' ||
    ctx.baking ||
    ctx.quality === 'ref' ||
    ctx.engine?.isolate ||
    !X ||
    X.ready
  )
    return { on() {}, kept() {}, off() {} };
  return {
    on() {
      X.swLater = true;
    },
    kept() {
      if (X.swFirst) (globalThis.__swiftStats ||= {}).air = { skipped: 1 };
      X.swFirst = null;
    },
    off() {
      X.swLater = false;
      const f = X.swFirst;
      X.swFirst = null;
      f?.();
    },
  };
}
