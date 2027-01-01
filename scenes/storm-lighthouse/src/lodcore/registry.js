export const extraProviders = () => (globalThis.LODCORE_PROVIDERS ||= []);
export function registerProvider(p) {
  const L = extraProviders();
  if (p && !L.includes(p)) L.push(p);
  return p;
}
