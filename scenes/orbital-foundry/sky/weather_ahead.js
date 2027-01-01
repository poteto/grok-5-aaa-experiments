import { nullWeather as giNullWeather } from '../outside/gi/save/sky.js';

export async function weatherAhead(device, base, seed, region, opts, layout) {
  if (device.giSaveNull) return giNullWeather(device);
  if (typeof Worker === 'undefined') return null;
  const E = globalThis.__weatherEarly;
  let early = null;
  if (E) {
    globalThis.__weatherEarly = null;
    if (E.key === JSON.stringify({ base: String(base), seed, region, opts })) early = await E.p;
    else E.stop();
  }
  const r =
    early ||
    (await new Promise((ok) => {
      let w;
      const end = (v) => {
        w?.terminate();
        ok(v);
      };
      try {
        w = new Worker(new URL('./weather_worker.js', import.meta.url), { type: 'module' });
        w.onmessage = (e) => end(e.data.error ? null : e.data);
        w.onerror = w.onmessageerror = (e) => {
          e.preventDefault?.();
          end(null);
        };
        w.postMessage({ base: String(base), seed, region, opts });
      } catch {
        end(null);
      }
    }));
  if (!r) return null;
  const made = [],
    owned = [];
  const dec = (v) =>
    v === null || typeof v !== 'object' || ArrayBuffer.isView(v)
      ? v
      : v.ref !== undefined
        ? made[v.ref]
        : Array.isArray(v)
          ? v.map(dec)
          : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)]));
  for (const [to, name, args] of r.ops) {
    const t = to === 'q' ? device.queue : to < 0 ? device : made[to];
    const o = name === 'createBindGroupLayout' && layout ? layout : t[name](...dec(args));
    if (name === 'createTexture' || name === 'createBuffer') owned.push(o);
    made.push(o);
  }
  if (globalThis.wxDebug && r.dbg) globalThis.wxDebug(r.dbg);
  return {
    bindLayout: dec(r.layout),
    bindGroup: dec(r.group),
    deferred: dec(r.deferred),
    dispose() {
      owned.forEach((o) => o.destroy());
    },
  };
}
