//
//
//

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const fn = (v) =>
  typeof v === 'function'
    ? v
    : v && v.values && v.values.length
      ? (t) => {
          const V = v.values,
            n = typeof V[0] === 'number' ? (V.length / 3) | 0 : V.length,
            g = (i) => (typeof V[0] === 'number' ? [V[3 * i], V[3 * i + 1], V[3 * i + 2]] : V[i]);
          const x = clamp((t - (v.t0 || 0)) / (v.dt || 1 / 60), 0, n - 1),
            i = Math.max(0, Math.min(n - 2, x | 0)),
            A = g(i),
            B = g(Math.min(n - 1, i + 1)),
            u = x - i;
          return [0, 1, 2].map((k) => A[k] + (B[k] - A[k]) * u);
        }
      : () => v;
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

//
export function recoil(t, period = 3.2, damping = 0.45) {
  if (t <= 0) return 0;
  const w = (2 * Math.PI) / period,
    wd = w * Math.sqrt(1 - damping * damping),
    tp = Math.acos(damping) / wd;
  const f = (x) => Math.exp(-damping * w * x) * Math.sin(wd * x);
  return f(t) / f(tp);
}

const fin = (...v) => v.find((x) => typeof x === 'number' && isFinite(x));
export const isLaunch = (d) =>
  d.kind === 'launch' ||
  ((d.kind === 'stream' || !d.kind) && d.pool && d.pool !== false && fin(d.impact, d.contact, d.t0) != null);

/*                                                               */
export function launchTimes(d) {
  let speed = d.speed || 8 * (d.radius || 2.5),
    t0 = fin(d.t0),
    contact = fin(d.impact, d.contact);
  const A = fn(d.a ?? d.from)(contact ?? t0 ?? 0),
    B = fn(d.b ?? d.to)(contact ?? t0 ?? 0);
  const R = d.radius || 2.5,
    L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
  if (t0 != null && contact != null && contact > t0 + 0.05) speed = L / (contact - t0);
  else if (contact != null) t0 = contact - L / speed;
  else {
    t0 ??= 0;
    contact = t0 + L / speed;
  }
  const t1 = t0 + Math.max(0.2, d.feed ?? (d.t1 != null ? d.t1 - t0 : (1.5 * L) / speed));
  return { t0, contact, t1, end: contact + (t1 - t0), speed, length: L, R };
}

/*                                                                              */
export function expandLaunch(d) {
  const T = launchTimes(d),
    R = T.R,
    a = fn(d.a ?? d.from),
    b0 = fn(d.b ?? d.to),
    id = String(d.id ?? d.name ?? 'launch');
  const A0 = [...a(T.contact)],
    B0 = [...b0(T.contact)];
  const dir = nrm([B0[0] - A0[0], B0[1] - A0[1], B0[2] - A0[2]]);
  const kick = typeof d.recoil === 'number' ? d.recoil : 0;
  const b = kick
    ? (t) => {
        const p = b0(t),
          k = kick * recoil(t - T.contact);
        return [p[0] + dir[0] * k, p[1] + dir[1] * k, p[2] + dir[2] * k];
      }
    : typeof (d.b ?? d.to) === 'object' && !(d.b ?? d.to).values
      ? B0
      : b0;
  const slug = d.slug ?? 0.45,
    feed = T.t1 - T.t0;
  const common = {
    kelvin: d.kelvin,
    intensity: d.intensity,
    crust: d.crust,
    light: d.light,
    seed: d.seed,
    churn: d.churn,
  };
  const stream = {
    ...common,
    id,
    kind: 'stream',
    a: typeof (d.a ?? d.from) === 'function' || (d.a ?? d.from).values ? a : A0,
    b,
    radius: R,
    speed: T.speed,
    t0: T.t0,
    t1: T.t1,
    slug,
    taper: d.taper ?? 1,
    coils: d.coils,
    pinch: d.pinch,
    clearance: d.clearance ?? 3 * R,
    instability: d.instability,
    cooling: d.cooling,
    embed: d.embed ?? 0.5 * R,
    impact: T.contact,
    flare: 1.6,
  };
  if (d.launchDepth != null) stream.launchDepth = d.launchDepth;
  if (d.bore != null) stream.bore = d.bore;
  if (typeof d.mouth === 'function') {
    stream.mouth = d.mouth;
    stream.bore ??= 1.3 * R;
  }
  stream.launch = { end: T.end, splash: d.splash, spatter: d.spatter }; //
  if (typeof d.flow === 'function') stream.launch.flow = Object.assign((t) => d.flow(t), { span: T.end - T.contact });
  if (d.pool === false) return [stream];
  //
  const P = typeof d.pool === 'object' ? d.pool : {};
  const V = Math.PI * R * R * T.speed * feed * 0.8 + (4 / 3) * Math.PI * (R * (1 + slug)) ** 3;
  const keep = P.keep ?? 0.6;
  let Rp = P.radius || Math.cbrt((3 * V * keep) / (4 * Math.PI));
  const flat = P.spread ?? 0.3;
  const maxR = (P.limit || 3.4 * R) * Math.cbrt(flat);
  Rp = Math.min(Rp, maxR);
  const dur = T.end - T.contact;
  const own = (t) => {
    const x = t - T.contact;
    if (x <= 0) return 0;
    return 0.3 * ss(0, Math.min(0.35, dur), x) + 0.7 * clamp(x / dur, 0, 1) ** 0.9 * ss(0, 0.2, x);
  };
  //
  const fill =
    typeof d.fed === 'function'
      ? (t) => {
          const x = t - T.contact;
          return x <= 0
            ? 0
            : 0.3 * ss(0, Math.min(0.35, dur), x) +
                0.7 * (0.5 * clamp(x / dur, 0, 1) ** 0.9 + 0.5 * clamp(d.fed(t), 0, 1) ** 0.8) * ss(0, 0.2, x);
        }
      : own;
  const into = d.normal ? nrm(fn(d.normal)(T.contact).map((v) => -v)) : dir;
  const pool = {
    ...common,
    ...P,
    id: id + ':pool',
    kind: 'charge',
    center: b,
    axis: into,
    radius: Rp,
    churn: d.churn ?? 1.6,
    pooled: { fill, t: T.contact, end: T.end, flat, cool: P.cool ?? 160, sink: P.sink ?? 0.5, kick: P.kick ?? 1 },
  };
  delete pool.keep;
  delete pool.limit;
  delete pool.spread;
  pool.launch = stream.launch;
  stream.launch.pool = pool;
  return [stream, pool];
}

/*                                                                                            */
export function poolState(Q, t, out = {}) {
  const x = t - Q.t,
    f = Q.fill(t),
    after = Math.max(0, t - Q.end);
  out.fill = f;
  out.size = f > 0 ? Math.max(0.05, Math.cbrt(f)) : 0;
  //
  out.ring =
    x > 0
      ? Q.kick * (Math.exp(-x * 1.3) * ss(0, 0.15, x) + 0.45 * (1 - ss(Q.end - 0.2, Q.end + 1.8, t)) * ss(0, 0.3, x))
      : 0;
  const wob = x > 0 ? 0.16 * Math.exp(-x * 1.1) * Math.sin(x * 6.5) * ss(0, 0.1, x) : 0;
  out.stretch = clamp(Q.flat * (1 + 0.6 * Math.exp(-Math.max(x, 0) * 6) + wob), 0.2, 1.2);
  out.dT = 90 * (1 - ss(0, 1.2, Math.max(0, t - Q.end))) - Q.cool * (1 - Math.exp(-after / 5));
  return out;
}
