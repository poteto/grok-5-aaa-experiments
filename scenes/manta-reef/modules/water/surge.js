const G = 9.81;

export const SURGE_COMPONENTS = [
  { n: 3, a: 0.22, dHeading: 0, phase: 0.0 },
  { n: 4, a: 0.12, dHeading: 8, phase: 1.3 },
  { n: 5, a: 0.08, dHeading: -12, phase: 4.1 },
  { n: 6, a: 0.06, dHeading: 20, phase: 2.2 },
  { n: 1, a: 0.03, dHeading: 0, phase: 0.6 },
];

export const SURGE_DEFAULTS = {
  heading: 0.35,
  refDepth: 15,
  skew: 0.1,
  current: { speed: 0.06, heading: 0.35 + Math.PI / 6, z0: 0.02 },
  surfaceScale: 0.6,
};

export function waveNumber(omega, h) {
  const mu = (omega * omega * h) / G;
  let kh = (mu + Math.pow(mu, 1.986) * Math.exp(-1.863 - 1.198 * Math.pow(mu, 1.366))) / Math.sqrt(Math.tanh(mu));
  for (let i = 0; i < 3; i++) kh = (kh * kh + mu * Math.cosh(kh) ** 2) / (kh + 0.5 * Math.sinh(2 * kh));
  let k = kh / h;
  for (let i = 0; i < 4; i++) {
    const t = Math.tanh(k * h);
    const f = k * t - mu / h;
    const df = t + k * h * (1 - t * t);
    k -= f / df;
  }
  return k;
}

export function createSurge(duration, opts = {}, bottomAt = () => -15) {
  const P = { ...SURGE_DEFAULTS, ...opts };
  const comps = SURGE_COMPONENTS.map((c) => {
    const omega = (2 * Math.PI * c.n) / duration;
    const head = P.heading + (c.dHeading * Math.PI) / 180;
    return {
      ...c,
      omega,
      k: waveNumber(omega, P.refDepth),
      dir: [Math.cos(head), Math.sin(head)],
      period: duration / c.n,
    };
  });
  const cur = P.current;
  const curDir = [Math.cos(cur.heading), Math.sin(cur.heading)];
  function localDepth(x, z) {
    return Math.min(Math.max(-bottomAt(x, z), 2.0), 40);
  }
  function evalAt(p, t, wantDisp) {
    const h = localDepth(p[0], p[2]);
    const zb = Math.min(Math.max(p[1] + h, 0), h);
    const v = [0, 0, 0],
      d = [0, 0, 0];
    for (let j = 0; j < comps.length; j++) {
      const c = comps[j];
      const kl = waveNumber(c.omega, h);
      const psi = c.omega * t - c.k * (p[0] * c.dir[0] + p[2] * c.dir[1]) + c.phase;
      const sh = Math.sinh(kl * h);
      const ch = Math.cosh(kl * zb) / sh,
        sv = Math.sinh(kl * zb) / sh;
      let cs = Math.cos(psi),
        sn = Math.sin(psi);
      let dcs = sn / c.omega,
        dsn = -cs / c.omega;
      let hc = cs,
        hsn = sn,
        ihc = sn / c.omega,
        ihs = cs / c.omega;
      if (j === 0 && P.skew) {
        hc += P.skew * Math.cos(2 * psi);
        hsn += P.skew * Math.sin(2 * psi);
        ihc += (P.skew * Math.sin(2 * psi)) / (2 * c.omega);
        ihs += (P.skew * Math.cos(2 * psi)) / (2 * c.omega);
      }
      const aw = c.a * c.omega;
      v[0] += aw * ch * hc * c.dir[0];
      v[2] += aw * ch * hc * c.dir[1];
      v[1] += -aw * sv * hsn;
      d[0] += aw * ch * ihc * c.dir[0];
      d[2] += aw * ch * ihc * c.dir[1];
      d[1] += aw * sv * ihs;
    }
    const prof = Math.log((zb + cur.z0) / cur.z0) / Math.log((1 + cur.z0) / cur.z0);
    const uc = cur.speed * Math.min(prof, 1.6);
    v[0] += uc * curDir[0];
    v[2] += uc * curDir[1];
    return wantDisp ? d : v;
  }
  return {
    params: {
      components: comps.map((c) => ({
        n: c.n,
        period: c.period,
        omega: c.omega,
        amplitude: c.a,
        k: c.k,
        dir: c.dir,
        phase: c.phase,
      })),
      heading: P.heading,
      refDepth: P.refDepth,
      skew: P.skew,
      current: { speed: cur.speed, dir: curDir, z0: cur.z0 },
      loop: duration,
      notes: 'velocity m/s; displacement m (zero-mean, periodic, excludes mean current). Local depth from macroHeight.',
    },
    comps,
    P,
    curDir,
    velocity: (p, t) => evalAt(p, t, false),
    displacement: (p, t) => evalAt(p, t, true),
    surface(x, z, t) {
      let h = 0,
        sx = 0,
        sz = 0;
      for (const c of comps) {
        const psi = c.omega * t - c.k * (x * c.dir[0] + z * c.dir[1]) + c.phase;
        const a = c.a * P.surfaceScale;
        h += a * Math.cos(psi);
        sx += a * Math.sin(psi) * c.k * c.dir[0];
        sz += a * Math.sin(psi) * c.k * c.dir[1];
      }
      return [h, sx, sz];
    },
  };
}
