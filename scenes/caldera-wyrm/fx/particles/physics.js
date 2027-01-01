import { clamp, sstep } from './rand.js';

const ok3 = (v) => v && Number.isFinite(v[0] + v[1] + v[2]);

const YIELD = {
  rock: 0.45,
  lava: 0,
  clinker: 0.6,
  talus: 0.65,
  scoria: 0.95,
  cinder: 1.05,
  ash: 1.3,
  snow: 1.15,
  sediment: 1.15,
};

export function physicsAdapter(E) {
  const P = E.physics;
  if (!P?.active) return null;
  const events = Array.isArray(P.events) ? P.events.filter((e) => e && ok3(e.position) && Number.isFinite(e.t)) : [];
  let washes = Array.isArray(P.washes)
    ? P.washes.filter((w) => w && Number.isFinite(w.t) && (ok3(w.hit) || ok3(w.position)))
    : null;
  if (!Array.isArray(P.washes) || !washes.length) {
    const we = events
      .filter((e) => e.kind === 'wash')
      .map((e) => ({
        t: e.t,
        duration: e.duration,
        position: e.position,
        hit: e.position,
        direction: e.velocity,
        speed: e.speed ?? (ok3(e.velocity) ? Math.hypot(...e.velocity) : 14),
        radius: e.radius,
        clearance: 0,
      }));
    washes = we;
  }
  const anyWash = !!washes?.length;
  washes = anyWash ? washes.filter((w) => w.hit !== null) : null;
  const impacts = [];
  let debris = [];
  for (const e of events) {
    const cls = typeof e.surface === 'string' ? e.surface : e.surface?.kind || e.surface?.cls;
    const y = YIELD[cls] ?? 0.9;
    if (y <= 0) continue;
    const E_ = Math.max(0, e.energy || 0),
      kg = e.displaced;
    const vel = ok3(e.velocity) ? e.velocity : null,
      sp = vel ? Math.hypot(vel[0], vel[1], vel[2]) : 0;
    const soft = (x, half) => x / (x + half);
    let s = soft(Math.pow(E_, 0.6), Math.pow(4000, 0.6));
    if (Number.isFinite(kg)) s = kg <= 0 ? s * 0.3 : E_ ? 0.4 * s + 0.6 * soft(kg, 250) : soft(kg, 250);
    if (!E_ && !Number.isFinite(kg)) s = sstep(0.5, 6, sp);
    const r = e.radius || 1;
    const base = {
      gentle: !!e.gentle,
      t: e.t,
      kind: e.kind,
      position: [e.position[0], e.position[1], e.position[2]],
      scale: clamp(r * 1.3, 0.6, 2.2),
      direction: vel,
      limb: typeof e.source === 'string' ? e.source.split('/').pop() : undefined,
      duration: e.duration,
      snow: cls === 'snow' ? 1 : cls ? 0 : undefined,
      yield: y,
      push: 0.35,
    };
    switch (e.kind) {
      case 'footfall':
        impacts.push({ ...base, strength: clamp(0.1 + 1.0 * s) });
        break;
      case 'pushoff':
        impacts.push({ ...base, strength: clamp(0.2 + 0.6 * s), push: 0.8 });
        break;
      case 'drag':
        impacts.push({
          ...base,
          strength: 0.55 * s * (vel ? sstep(0.5, 2.5, sp) : 0.7),
          push: 0.4,
          duration: clamp(e.duration || 1, 0.3, 3),
          scale: clamp(r, 0.6, 1.6),
        });
        break;
      case 'slide':
      case 'rockfall':
        if (s > 0.3 && (!E_ || E_ > 500))
          debris.push({
            ...base,
            strength: 0.25 + 0.75 * soft(e.mass || (E_ || 5000) / 30, 700),
            slide: e.kind === 'slide',
            push: e.kind === 'slide' ? 1 : 0.35,
            scale: clamp(r, 0.6, 4),
            duration: clamp(e.duration || 0.6, 0.3, 3),
          });
        break;
      case 'stone':
      case 'clinker':
      case 'cinder':
      case 'clod':
        if (E_ > 800 || (!E_ && s > 0.35))
          debris.push({
            ...base,
            strength: (0.15 + 0.6 * soft(E_ || 3000, 2500)) * (e.source === 'clods' ? 1.4 : 1),
            scale: clamp(r * 1.6, 0.8, 2.5),
          });
        break;
      case 'bomb':
        if (E_ > 2e5)
          debris.push({ ...base, strength: clamp(0.3 + 0.15 * Math.log10(E_ / 2e5)), scale: clamp(r * 3, 1.5, 5) });
        break;
    }
  }
  const anchors = [
    ...impacts.filter((e) => e.strength > 0.12),
    ...(washes || [])
      .filter((w) => (w.clearance ?? 0) < 14)
      .map((w) => ({ t: w.t + (w.delay || 0), position: w.hit || w.position })),
  ];
  const near = (a, b, m) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < m;
  const merged = [];
  for (const e of debris.sort((a, b) => a.t - b.t)) {
    if (!anchors.some((a) => e.t >= a.t - 0.05 && e.t - a.t < 2.5 && near(a.position, e.position, 24))) continue;
    const o = !e.slide && merged.find((m) => !m.slide && e.t - m.t < 0.6 && near(m.position, e.position, 5));
    if (o) o.strength = Math.min(0.8, 1 - (1 - o.strength) * (1 - 0.4 * e.strength));
    else merged.push({ ...e });
  }
  debris = [];
  for (const e of merged.sort((a, b) => b.strength - a.strength)) {
    const mates = debris.filter((m) => Math.abs(m.t - e.t) < 3 && near(m.position, e.position, 40));
    if (mates.length < 7 && (e.slide || mates.filter((m) => !m.slide).length < 3)) debris.push(e);
  }
  for (const e of debris) {
    const n = debris.filter((m) => Math.abs(m.t - e.t) < 3 && !!m.slide === !!e.slide).length;
    e.strength /= Math.sqrt(Math.max(1, n / 2.5));
  }
  let absolute = null;
  const drift =
    typeof P.drift === 'function'
      ? (p, t0, t1) => {
          const v = P.drift(p, t0, t1);
          if (!(v && Number.isFinite(v[0] + v[1] + v[2]))) return null;
          if (absolute === null) {
            const z = [p[0] + 1000, p[1] + 1000, p[2] + 1000],
              o = P.drift(z, t0, t0);
            absolute = !!o && Math.hypot(o[0] - z[0], o[1] - z[1], o[2] - z[2]) < 50;
          }
          return absolute ? [v[0] - p[0], v[1] - p[1], v[2] - p[2]] : [v[0], v[1], v[2]];
        }
      : null;
  const feet = impacts.sort((a, b) => b.strength - a.strength);
  const wind =
    typeof P.wind === 'function'
      ? (p, t) => {
          const v = P.wind(p, t);
          return ok3(v) ? v : [0, 0, 0];
        }
      : null;
  const surface = typeof P.surface === 'function' ? (x, z) => P.surface(x, z) : null;
  let src = '';
  try {
    if (P.wgsl) src = E.wgsl('physics');
  } catch {
    src = '';
  }
  const has = (n) => new RegExp(`fn\\s+${n}\\s*\\(`).test(src);
  const gpu = { wind: has('physicsWind'), drift: has('physicsDrift'), wash: has('physicsWash') };
  return {
    washes,
    impacts: feet.length ? feet : null,
    debris,
    wind,
    drift,
    surface,
    yieldOf: (k) => YIELD[k] ?? 0.9,
    gpu,
    parts: gpu.wind || gpu.drift || gpu.wash ? ['physics'] : [],
  };
}
