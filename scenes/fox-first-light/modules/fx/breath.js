import { BEATS, DURATION } from '../../world/layout.js';
import { rng, smoothstep, clamp } from '../../engine/math.js';
import { makeNoise } from '../../engine/noise.js';

export const AIR = { T: -12, RH: 0.8 };
const es = (T) => 1e5 * Math.exp(11.6834 - 3816.44 / (226.87 + T));

export function excessVapor(chi, Te, air = AIR) {
  const T = air.T + chi * (Te - air.T);
  const e = air.RH * es(air.T) + chi * (es(Te) - air.RH * es(air.T));
  return (Math.max(0, e - es(T)) / (461.5 * (T + 273.15))) * 1000;
}

export function exertion(t) {
  const post =
    smoothstep(BEATS.impact + 0.3, BEATS.emerge + 0.2, t) *
    (1 - 0.55 * smoothstep(BEATS.shakeEnd + 0.5, BEATS.restEnd + 1.5, t));
  const trot = 0.35 * smoothstep(BEATS.restEnd - 0.5, BEATS.restEnd + 1, t);
  return clamp(Math.max(post, trot), 0, 1);
}

function pulsesFromSignal(track) {
  const b = track.breath,
    n = track.n,
    hz = (n - 1) / DURATION;
  let mx = 0;
  for (let i = 0; i < n; i++) mx = Math.max(mx, b[i]);
  if (mx < 1e-3) return [];
  const out = [];
  const on = 0.12 * mx;
  for (let i = 0; i < n;) {
    if (b[i] > on) {
      let j = i,
        pk = 0;
      while (j < n && b[j] > on * 0.7) {
        pk = Math.max(pk, b[j]);
        j++;
      }
      if ((j - i) / hz > 0.08) out.push({ t: i / hz, duration: (j - i) / hz, strength: pk });
      i = j;
    } else i++;
  }
  return out;
}

function synthSchedule(seed) {
  const R = rng(seed * 7 + 3);
  const out = [];
  let t = 0.3 + R() * 0.4;
  while (t < DURATION) {
    const ex = exertion(t);
    const perMin = 27 + 25 * ex + R.range(-2.5, 2.5);
    const period = 60 / perMin;
    if (t > BEATS.launch - 0.3 && t < BEATS.emerge) {
      t = BEATS.emerge + 0.05;
      continue;
    }
    const dur = period * (0.4 + 0.06 * ex) * R.range(0.9, 1.1);
    out.push({ t, duration: dur, strength: (0.8 + 0.4 * ex) * R.range(0.85, 1.1), ex });
    t += period * R.range(0.92, 1.08);
  }
  return out;
}

function normaliseEvents(list) {
  const calm = list
    .filter((e) => e.t < BEATS.launch)
    .map((e) => e.strength ?? 1)
    .sort((a, b) => a - b);
  const all = list.map((e) => e.strength ?? 1).sort((a, b) => a - b);
  const ref = Math.max(calm.length ? calm[calm.length >> 1] : all[all.length >> 1] * 0.6, 1e-3);
  return list.map((e, i) => {
    const rel = clamp((e.strength ?? 1) / ref, 0.4, 3.2);
    const gap = i + 1 < list.length ? list[i + 1].t - e.t : 2;
    const rateEx = clamp((60 / Math.max(gap, 0.5) - 30) / 25, 0, 1);
    const ex =
      e.exertion ??
      clamp(
        Math.max((rel - 1.1) / 1.6, 0.6 * rateEx * smoothstep(BEATS.impact, BEATS.emerge, e.t), 0.5 * exertion(e.t)),
        0,
        1,
      );
    return { t: e.t, duration: e.duration || 0.6, strength: 0.8 * Math.pow(rel, 0.6), ex, mouth: e.mouth };
  });
}

export function breathSchedule(fox, track, seed) {
  if (Array.isArray(fox.breathEvents) && fox.breathEvents.length) {
    return { events: normaliseEvents(fox.breathEvents), source: 'breathEvents' };
  }
  const sig = pulsesFromSignal(track);
  if (sig.length >= 3) {
    const rate = (a, b) => sig.filter((e) => e.t >= a && e.t < b).length / (b - a);
    if (rate(BEATS.emerge, BEATS.restEnd) > rate(0, BEATS.stalkEnd) * 1.3)
      return { events: normaliseEvents(sig), source: 'breathSignal' };
  }
  return { events: synthSchedule(seed), source: 'synth' };
}

const ETA = (4 * Math.PI) / 3,
  ALPHA = 0.1;

export function puff(Q, ve, t) {
  const se = Math.cbrt(Q / ETA) / ALPHA;
  const te = Math.cbrt(Q) / (4 * ALPHA * ve * Math.cbrt(ETA));
  const s = se * Math.pow((t + te) / te, 0.25);
  return {
    travel: s - se,
    radius: ALPHA * s,
    chi: (se / s) ** 3,
    speed: (se / (4 * te)) * Math.pow((t + te) / te, -0.75),
  };
}

export function buildBreath(events, track, terrain, seed) {
  const R = rng(seed * 13 + 1);
  const N = makeNoise(seed * 3 + 11);
  const puffs = [];
  const span = track.shakeSpan;
  for (let ei = 0; ei < events.length; ei++) {
    const ev = events[ei];
    const ex = ev.ex ?? exertion(ev.t);
    const hot = Math.max(
      smoothstep(BEATS.impact, BEATS.impact + 0.5, ev.t),
      ev.t > BEATS.launch ? smoothstep(0.1, 0.5, ex) : 0,
    );
    const skip = span && ev.t > span[0] - 0.6 && ev.t < span[1] - 0.05;
    const mouthFrac = ev.mouth ?? smoothstep(0.5, 0.85, ex);
    const snort = clamp(ev.duration / 0.6, 0.45, 1);
    const Q = (45 + 20 * ex) * 1e-6 * (0.8 + 0.25 * (ev.strength - 0.8)) * (0.5 + 0.5 * snort);
    const ve = (1.25 + 0.2 * ex) * (0.85 + 0.15 * ev.strength);
    const Te = 26 + 7 * mouthFrac;
    const emit = Math.min(ev.duration * (0.6 + 0.4 * hot), 0.45 + 0.25 * hot);
    const nSub = Math.round(clamp(emit * 24, 8, 12) * (1 - hot) + clamp(emit * 44, 14, 26) * hot);
    const life = (1.25 + 0.25 * ex + 0.15 * R()) * clamp(0.45 + ev.duration, 0.7, 1.05) * (0.85 + 0.15 * hot);
    const roll = R() * 6.283,
      plume = R() * 50;
    const o = track.at('nose', ev.t);
    for (let k = 0; k < nSub; k++) {
      const u = (k + 0.5 * R() * (1 - 0.8 * hot)) / nSub;
      const te = ev.t + u * emit;
      const prof =
        0.35 +
        0.2 * hot +
        (0.65 - 0.2 * hot) * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(u * 0.95 + 0.05, 1), 0.6)), 0.7);
      const nose = track.at('nose', te),
        mouth = track.at('mouth', te);
      let f = [0, 0, 0];
      for (let j = -2; j <= 2; j++) {
        const fj = track.at('headFwd', te + j * 0.05);
        f = [f[0] + fj[0], f[1] + fj[1], f[2] + fj[2]];
      }
      const fl = Math.hypot(...f) || 1;
      f = f.map((v) => v / fl);
      let hx = f[0],
        hz = f[2];
      if (Math.hypot(hx, hz) < 0.3) {
        const rt = track.at('root', te),
          hd = track.at('head', te);
        hx = hd[0] - rt[0];
        hz = hd[2] - rt[2];
      }
      const hl = Math.hypot(hx, hz) || 1;
      hx /= hl;
      hz /= hl;
      f = [hx, clamp(f[1] * 0.3, -0.12, 0.12), hz];
      const sx = -hz,
        sz = hx;
      const pickM = R();
      const fromMouth = hot > 0.5 ? mouthFrac > 0.5 : pickM < mouthFrac;
      const nos = k & 1 ? 1 : -1;
      let p, d;
      if (fromMouth) {
        p = [mouth[0] + f[0] * 0.01, mouth[1] - 0.006, mouth[2] + f[2] * 0.01];
        const j = R.gauss() * 0.08;
        d = [f[0] + sx * j, f[1] - 0.05 + R.gauss() * 0.05, f[2] + sz * j];
      } else {
        p = [nose[0] + sx * 0.006 * nos, nose[1] - 0.006, nose[2] + sz * 0.006 * nos];
        const lat = nos * (0.12 + 0.05 * R());
        d = [f[0] + sx * lat + R.gauss() * 0.04, f[1] + 0.05 + R.gauss() * 0.04, f[2] + sz * lat + R.gauss() * 0.04];
      }
      const coh = 0.8 * hot;
      d = [d[0] + (f[0] - d[0]) * coh, d[1] + (f[1] - d[1]) * coh, d[2] + (f[2] - d[2]) * coh];
      const dl = Math.hypot(...d);
      d = d.map((v) => v / dl);
      if (skip || p[1] < terrain.height(p[0], p[2]) + 0.01) continue;
      const ha = track.at('nose', te - 0.15),
        hb = track.at('nose', te + 0.15);
      const hv = [(hb[0] - ha[0]) / 0.3, (hb[1] - ha[1]) / 0.3, (hb[2] - ha[2]) / 0.3];
      const q = Q * (fromMouth ? 1 : 0.8) * (1.15 - 0.4 * u);
      puffs.push({
        te,
        life: life * (1 + R.range(-0.15, 0.15) * (1 - 0.8 * hot)),
        p,
        d,
        side: [sx, 0, sz],
        Q: q,
        ve: ve * (0.55 + 0.6 * prof) * (1.1 - 0.3 * u),
        Te,
        hv,
        u,
        prof,
        mass: prof * (0.3 + 0.7 * snort),
        roll: roll + R.range(-0.4, 0.4) * (1 - hot),
        spin: 1 + R.range(-0.2, 0.2) * (1 - hot),
        seed: R(),
        plume,
        k,
        nSub,
        t0: ev.t,
        o,
        ei,
        lat: N.simplex3(plume, u * 1.2, 13.1),
        lat2: N.simplex3(plume, u * 1.2, 17.9),
        fromMouth,
        ex,
        hot,
        quiet: 1 - smoothstep(BEATS.stalkEnd - 1.0, BEATS.stalkEnd + 0.5, ev.t),
        wob: [N.simplex3(plume, k * 0.3, 1.7), N.simplex3(plume, k * 0.3, 5.1), N.simplex3(plume, k * 0.3, 9.3)],
      });
    }
  }
  return { puffs, noise: N };
}

export function evalPuff(P, a, wind, terrain, N, out) {
  const s = puff(P.Q, P.ve, a);
  const hot = P.hot || 0,
    calm = 1 - hot;
  const mix = (c, h) => c * calm + h * hot;
  const r =
    (0.013 +
      (0.033 + 0.003 * P.ex) * (0.7 + 0.4 * P.prof) * (1 - Math.exp(-a / mix(0.2, 0.35))) +
      0.014 * Math.sqrt(a)) *
    mix(0.74, 0.85);
  const buoy = mix(
    0.055 * (a - 0.25 * (1 - Math.exp(-a / 0.25))) * (1.2 - 0.6 * P.u),
    0.025 * (a - 0.4 * (1 - Math.exp(-a / 0.4))),
  );
  const hk = 0.4 * (1 - Math.exp(-a / 0.4));
  const w = mix(0.028 * a * smoothstep(0.0, 0.5, a), 0.03 * a * smoothstep(0.1, 0.8, a));
  const q = P.k * 0.15 * calm + P.u * 1.2 * hot;
  const nx = N.simplex3(P.plume + a * 0.5, q, 0.3),
    ny = N.simplex3(P.plume, q + a * 0.5, 4.1),
    nz = N.simplex3(P.plume + 7.7, q, a * 0.5);
  const head = 1 - smoothstep(0.0, mix(0.7, 0.9), P.u);
  const ringA =
    mix((0.6 + 2.6 * head) * (1 - Math.exp(-a / 0.45)), (0.4 + 3.4 * head) * (1 - Math.exp(-a / 0.6))) * P.spin;
  const ringR = r * mix(0.6 * smoothstep(0.05, 0.4, a), 1.0 * smoothstep(0.1, 0.6, a));
  const curlF = Math.sin(ringA) * ringR,
    curlU = (1 - Math.cos(ringA)) * ringR * mix(0.8, 0.6);
  const curlS =
    Math.sin(P.roll + ringA * 0.8) * ringR * 0.6 +
    hot * Math.sin(P.roll * 1.7 + P.u * 5 + a * 2) * r * 0.5 * smoothstep(0.1, 0.6, a);
  const reach = mix(0.08, 0.11) + 0.015 * P.ex;
  const travel =
    reach * (1 - Math.exp((-s.travel / reach) * mix(1, 0.6))) * mix(1.1 - 0.8 * P.u, 1.1 - 0.85 * P.u) + curlF;
  const wa = 0.35 * (a - 0.25 * (1 - Math.exp(-a / 0.25)));
  const lat = P.lat * r * mix(0.9, 0.4) + curlS;
  let x = P.p[0] + P.d[0] * travel + P.hv[0] * hk + wind[0] * wa + nx * w + P.side[0] * lat;
  let y = P.p[1] + P.d[1] * travel + P.hv[1] * hk + buoy + curlU + ny * w * 0.6 + P.lat2 * r * mix(0.6, 0.3);
  let z = P.p[2] + P.d[2] * travel + P.hv[2] * hk + wind[2] * wa + nz * w + P.side[2] * lat;
  const gy = terrain.height(x, z) + r * 0.6;
  if (y < gy) y = gy + (gy - y) * 0.1;
  const ex = excessVapor(s.chi, P.Te);
  const life = a / P.life;
  const fade = smoothstep(0.0, 0.06, a) * (1 - smoothstep(0.4, 1.0, life));
  out.x = x;
  out.y = y;
  out.z = z;
  out.r = r;
  out.chi = s.chi;
  out.excess = ex * fade;
  out.speed = s.speed;
  out.life = life;
  out.ring = ringA;
  return out;
}
