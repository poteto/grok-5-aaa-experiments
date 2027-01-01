//
//
//
const f4 = (v) => (+v).toFixed(4);
const LEAD = 'let lx = (gp.x - seed.z * 2.5) * 0.4;';
const DECK = 'let lead = 0.26 * exp(-lx * lx) - 0.24;';
const SCALE = /let sc = ([0-9.]+);/;
const RIM = [
  ['exp(-h / 0.012)', 0.012],
  ['exp(-h / 0.04)', 0.04],
];

export function farVisor(all, { k = 1.8, rim = 0.6, cover = 0.1, sharp = 0.6 } = {}) {
  const a = all.indexOf('fn gm_sky(');
  if (a < 0) return null;
  const b = all.indexOf('\n}', a);
  if (b < 0) return null;
  const code = all.slice(a, b),
    m = SCALE.exec(code);
  if (!m || !code.includes(LEAD) || !code.includes(DECK)) return null;
  let s = code
    .replace(SCALE, `let sc = ${f4(m[1] * k)};`)
    .replace(LEAD, `let lx = (gp.x / ${f4(k)} - seed.z * 2.5) * 0.4;`)
    //
    .replace(DECK, `let lead = ${f4(0.26 - cover)} * exp(-lx * lx * 0.6) - ${f4(0.24 - cover)};`);
  s = s.replace('let fp = t * aa * sc / max(mu, 0.1);', `let fp = t * aa * sc * ${f4(sharp)} / max(mu, 0.1);`);
  for (const [a, v] of RIM) s = s.replace(a, `exp(-h / ${f4(v * rim)})`);
  return all.slice(0, a) + s + all.slice(b);
}

export function carryVisor(o) {
  const G = globalThis.__gearSurf;
  if (!G?.on) return false;
  const host = G.inner ? globalThis.__forgeSurf : globalThis.__surfFinish;
  if (!host) return false;
  if (host.lookVisor) {
    host.lookVisor = o;
    return true;
  }
  const d = Object.getOwnPropertyDescriptor(host, 'wgsl');
  if (!d?.get || !d.configurable || !farVisor(String(d.get.call(host)), o)) return false;
  host.lookVisor = o;
  Object.defineProperty(host, 'wgsl', {
    configurable: true,
    enumerable: true,
    set: d.set,
    get() {
      const w = d.get.call(host);
      return (host.lookVisor && farVisor(String(w), host.lookVisor)) || w;
    },
  });
  return true;
}
