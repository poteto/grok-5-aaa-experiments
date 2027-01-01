const ADAPTER_MS = 8000;

export const needsWebGpu = (scene) => {
  const api = String(scene.api || '').toLowerCase();
  return api.includes('webgpu') && !api.includes('webgl');
};
const needsWebGl2 = (scene) => /^webgl2$/i.test(String(scene.api || ''));

let adapter = null,
  adapterKnown = null;

function hasAdapter() {
  if (!adapter) {
    const ask = (o) =>
      Promise.resolve()
        .then(() => navigator.gpu.requestAdapter(o))
        .catch(() => null);
    adapter = Promise.race([
      ask({ powerPreference: 'high-performance' }).then((a) => a || ask()),
      new Promise((res) => setTimeout(() => res(true), ADAPTER_MS)),
    ]).then((a) => {
      adapterKnown = !!a;
      if (!a) adapter = null;
      return !!a;
    });
  }
  return adapter;
}

export function missingNow(scene) {
  if (needsWebGpu(scene)) {
    if (!navigator.gpu || typeof navigator.gpu.requestAdapter !== 'function') return 'webgpu';
    if (adapterKnown === false) return 'adapter';
  }
  if (needsWebGl2(scene) && typeof WebGL2RenderingContext === 'undefined') return 'webgl2';
  return null;
}

export async function missing(scene) {
  const now = missingNow(scene);
  if (now && now !== 'adapter') return now;
  if (needsWebGpu(scene) && !(await hasAdapter())) return 'adapter';
  return null;
}

export function forgetAdapter() {
  if (adapterKnown === false) adapterKnown = null;
}
