const url = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
const fromUrl = (k) => {
  const v = url?.get(k);
  return v == null || v === '' ? undefined : +v;
};
export const SX_OPTS = { skipOld: true, debug: fromUrl('sxDebug') ?? false, ...(globalThis.STREAMTEX_OPTS || {}) };
