export const STRONGER = 1.6;
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : undefined);
const fromForm = (v) => (num(v) === undefined ? undefined : v >= 1 ? 1 + ((v - 1) / 0.5) * (STRONGER - 1) : v);
export function tileStrength(env) {
  const G = globalThis.__cfg || {},
    c = env?.ctx?.cfg || {};
  const k =
    num(G.tileStrength) ??
    num(c.tileStrength) ??
    num(G.outside?.tileStrength) ??
    fromForm(G.formStrength) ??
    fromForm(c.formStrength) ??
    fromForm(G.outside?.formStrength) ??
    num(env?.all?.tileStrength) ??
    num(G['dense-tiles']?.strength) ??
    num(G.lod?.strength) ??
    num(c.lod?.strength) ??
    num(env?.lod?.strength) ??
    1;
  return Math.max(0, Math.min(2.5, k));
}
/*                                              */
export const stronger = (k) => Math.max(0, (k - 1) / (STRONGER - 1));

export function tileRich(env) {
  const G = globalThis.__cfg || {},
    c = env?.ctx?.cfg || {};
  for (const o of [
    G,
    G.denseTiles && { 'dense-tiles': G.denseTiles },
    G.lod?.tiles && { 'dense-tiles': G.lod.tiles },
    c,
    G.outside,
    G.outside?.parts,
    G.skin,
    env?.all,
  ]) {
    if (!o || typeof o !== 'object') continue;
    const v = num(o['dense-tiles']?.rich) ?? num(o.tiles?.rich);
    if (v !== undefined) return Math.max(0, Math.min(2, v));
  }
  return Math.max(0, Math.min(2, num(env?.cfg?.rich) ?? 1));
}
/*                                                                                                                  */
export function tileMacro(env) {
  const G = globalThis.__cfg || {},
    c = env?.ctx?.cfg || {};
  for (const o of [
    G,
    G.denseTiles && { 'dense-tiles': G.denseTiles },
    G.lod?.tiles && { 'dense-tiles': G.lod.tiles },
    c,
    G.outside,
    G.outside?.parts,
    G.skin,
    env?.all,
  ]) {
    if (!o || typeof o !== 'object') continue;
    const v = num(o['dense-tiles']?.macro) ?? num(o.tiles?.macro);
    if (v !== undefined) return Math.max(0, Math.min(2, v));
  }
  return Math.max(0, Math.min(2, num(env?.cfg?.macro) ?? 1));
}
/*                                                                                                               */
export function richShoulder(rich) {
  const k = Math.min(1, rich),
    mix = (a, b) => a + (b - a) * k;
  return {
    w: mix(1, 0.6),
    d: mix(1, 0.66),
    wLo: mix(0.75, 0.6),
    wHi: mix(1, 1.25),
    dLo: mix(0.7, 0.6),
    dHi: mix(1, 1.2),
    sLo: mix(0.8, 0.65),
    tLo: mix(0.75, 0.6),
    lift: mix(1, 1.3),
    open: mix(1, 0.45),
  };
}
/*                                                                                                           */
export function tileMid(env) {
  const G = globalThis.__cfg || {},
    c = env?.ctx?.cfg || {};
  return Math.max(
    0,
    Math.min(
      2,
      1.7 *
        (num(G.midStrength) ?? num(c.midStrength) ?? num(G.outside?.midStrength) ?? num(env?.all?.midStrength) ?? 1),
    ),
  );
}
