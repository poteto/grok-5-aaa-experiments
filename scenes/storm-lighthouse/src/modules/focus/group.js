const G = 9.81,
  DEPTH = 30,
  NC = 10;
const f = (x) => (+x).toFixed(5);

export const FOCUS = { scale: 1 };
export function setWaveScale(v) {
  FOCUS.scale = Number.isFinite(+v) && +v > 0 ? Math.min(2, Math.max(0.3, +v)) : 1;
  return FOCUS.scale;
}

function kOf(w) {
  let k = (w * w) / G;
  for (let i = 0; i < 12; i++) {
    const th = Math.tanh(k * DEPTH);
    k -= (G * k * th - w * w) / (G * (th + k * DEPTH * (1 - th * th)));
  }
  return k;
}

const SPEC = [
  {
    id: 'crag',
    at: [-27.5, -6.6],
    t: 7.3,
    amp: 10.0,
    period: 12,
    lead: 2.0,
    half: 200,
    off: -60,
    seed: 1.7,
    burst: 41.4,
  },
  {
    id: 'mole2',
    at: [-19.3, -20.7],
    t: 13.8,
    amp: 11.0,
    period: 12,
    lead: 2.0,
    half: 230,
    off: -30,
    seed: 3.4,
    burst: 39.1,
  },
];
const PHASE = 0.45;

function build(S) {
  const fp = 1 / S.period,
    C = [];
  for (let i = 0; i < NC; i++) {
    const fr = fp * (0.72 + (1.3 * i) / (NC - 1)),
      sg = fr <= fp ? 0.07 : 0.09;
    const E =
      fr ** -5 * Math.exp(-1.25 * (fr / fp) ** -4) * 1.3 ** Math.exp(-((fr - fp) ** 2) / (2 * sg * sg * fp * fp));
    const w = 2 * Math.PI * fr,
      k = kOf(w);
    C.push({ a: E, w, k, th: Math.tanh(k * DEPTH) });
  }
  const sum = C.reduce((s, c) => s + c.a, 0);
  for (const c of C) c.a /= sum;
  const lin = (x, t) => C.reduce((s, c) => s + c.a * Math.cos(c.k * x - c.w * t + PHASE), 0);
  const vel = (x, t) => C.reduce((s, c) => s + (c.a * c.w * Math.cos(c.k * x - c.w * t + PHASE)) / c.th, 0);
  const peak = (t, g, r = 30) => {
    let b = -1e9,
      bx = g;
    for (let x = g - r; x <= g + r; x += 0.5) {
      const e = lin(x, t);
      if (e > b) {
        b = e;
        bx = x;
      }
    }
    return bx;
  };
  const wp = 2 * Math.PI * fp,
    cp = wp / kOf(wp);
  const x0 = peak(0, 0, 60),
    x1 = peak(S.lead, x0 + cp * S.lead),
    xm = peak(-3, x0 - 3 * cp);
  const c = (x1 - xm) / (S.lead + 3);
  return { ...S, C, lin, vel, c, x0, xf: -x1 };
}
export const GROUPS = SPEC.map(build);

const shoal = (al) => Math.min(60, 14 + Math.max(0, -al) * 0.35);
const skew = (e) => (e > 0 ? e * (1 + 0.015 * e) : e * 0.75);

export function groupState(i, scale = FOCUS.scale) {
  const g = GROUPS[i],
    A = g.amp * scale;
  let tb = 0.5;
  for (let tau = -8; tau <= 0.5; tau += 0.05) {
    const al = g.c * tau,
      x = al - g.xf,
      tt = tau + g.lead,
      e = A * g.lin(x, tt),
      d = shoal(al);
    const B = ((A * g.vel(x, tt)) / g.c) * (1 + 0.03 * e) * (1 + 0.6 * Math.max(0, 1 - d / 45));
    if (B > 0.85 || (1.7 * e) / d > 0.8) {
      tb = tau;
      break;
    }
  }
  let hi = -1e9,
    lo = 1e9;
  for (let tau = -7; tau < 1; tau += 0.05) {
    const e = skew(A * g.lin(-20 - g.xf, tau + g.lead));
    hi = Math.max(hi, e);
    lo = Math.min(lo, e);
  }
  return { ...g, A, tb, crest: hi, H: hi - lo };
}

export function focusUniform(scale = FOCUS.scale) {
  const a = groupState(0, scale),
    b = groupState(1, scale);
  return [a.A, a.tb, b.A, b.tb];
}

const comp = (g, n) =>
  `fn fg${n}(x: f32, t: f32) -> f32 { var e = 0.0;\n${g.C.map((c) => `  e += ${f(c.a)} * cos(${f(c.k)} * x - ${f(c.w)} * t + ${f(PHASE)});`).join('\n')}\n  return e; }`;

export const FOCUS_WGSL =
  GROUPS.map(comp).join('\n') +
  /* wgsl */ `
fn fgLin(i: i32, x: f32, t: f32) -> f32 { if (i == 0) { return fg0(x, t); } return fg1(x, t); }
fn fgSkew(e: f32) -> f32 { return select(e * 0.75, e * (1.0 + 0.015 * e), e > 0.0); }
fn fgProf(i: i32, al: f32, tau: f32, m: vec4f, A: f32, steep: f32) -> f32 {
  let u = al - m.x * tau;
  let k = 1.0 + 1.0 * steep;
  var uw = u;
  if (u > 0.0 && u < 120.0) { uw = select(24.0 * k + (u - 24.0) * (1.0 - 24.0 * (k - 1.0) / 96.0), u * k, u < 24.0); }
  let x = m.x * tau + uw - m.y;
  let win = smoothstep(-120.0, -50.0, u) * (1.0 - smoothstep(60.0, 130.0, u));
  return fgSkew(A * fgLin(i, x, tau + m.z)) * win;
}
fn fgAdd(g0: Guide, i: i32, p: vec2f, t: f32, coast: f32, q: vec4f, m: vec4f, off: f32, s: vec2f, full: bool) -> Guide {
  var g = g0;
  var tau = t - q.z; tau = tau - 24.0 * floor((tau + 12.0) / 24.0);
  let life = smoothstep(-11.5, -8.0, tau) * (1.0 - smoothstep(2.0, 7.0, tau));
  if (life <= 0.0) { return g; }
  let r = p - q.xy;
  let al0 = dot(r, WIND); let ac = dot(r, ACROSS) - off;
  if (abs(ac) > m.w * 1.5) { return g; }
  let bendA = 10.0 * sin(ac * 0.024 + q.w) + 5.0 * sin(ac * 0.057 + 2.0 * q.w + 1.0) + 0.0012 * ac * ac;
  let al = al0 + bendA * smoothstep(0.0, 60.0, abs(ac) + 20.0);
  let u = al - m.x * tau;
  if (u > 160.0 || u < -200.0) { return g; }
  let aq = ac / m.w; let aq2 = aq * aq; let lat = exp(-aq2 * aq2);
  let spent = 1.0 - smoothstep(60.0, 200.0, al0);
  let K = life * lat * spent;
  let home = 1.0 - smoothstep(60.0, 110.0, length(p - vec2f(0.0, 5.0)));
  let near = mix(1.0, smoothstep(2.0, 45.0, coast), home);
  let A = s.x * K * mix(0.6, 1.0, near) * (0.9 + 0.1 * sin(ac * 0.035 + q.w * 3.0));
  let steep = smoothstep(-7.0, -1.0, tau);
  if (full && u < 130.0 && u > -120.0) {
    let h = fgProf(i, al, tau, m, A, steep);
    let dh = (fgProf(i, al + 2.0, tau, m, A, steep) - h) / 2.0;
    g.h += h; g.s += WIND * dh; g.vy -= m.x * dh * 0.5;
  }
  let eq = u / select(80.0, 70.0, u > 0.0);
  g.env = max(g.env, exp(-eq * eq * select(0.6, 1.0, u > 0.0)) * K);
  let vis = K * mix(1.0, smoothstep(0.0, 25.0, coast), home);
  let size = saturate(s.x / 10.0);
  let seg = aNoise(vec2f(ac / 32.0 + q.w * 5.0, tau * 0.2), 91u);
  let lob = aNoise(vec2f(ac / 12.0 + q.w, tau * 0.6), 92u);
  let onset = s.y + max(abs(ac) - 30.0, 0.0) / 90.0 + (seg - 0.5) * 1.6;
  let brk = smoothstep(onset - 0.8, onset + 1.2, tau);
  let grow = smoothstep(onset - 0.5, onset + 3.5, tau);
  let reach = mix(6.0, 8.0 + 1.4 * s.x, grow) * (0.65 + 0.7 * lob);
  let body = (1.0 - smoothstep(reach - 5.0, reach + 3.0, u)) * smoothstep(-16.0 - 10.0 * seg, -3.0, u);
  let segK = mix(0.4 + 0.75 * smoothstep(0.3, 0.7, seg), 1.05, 0.4 * grow) * (1.0 - 0.5 * smoothstep(90.0, 200.0, abs(ac)));
  let live = 1.0 - smoothstep(0.5, 3.0, tau);
  let face = select(0.0, 1.0 - smoothstep(22.0, 50.0, u), u > -3.0) * smoothstep(-4.0, 1.0, u);
  let lq = (u - 8.0) / 10.0;
  let part = 0.5 + 0.5 * sin(ac * 0.045 + q.w * 2.3 + 1.3 * sin(ac * 0.11 + q.w));
  let brkV = mix(0.25, 1.1, smoothstep(0.15, 0.8, part));
  g.face = max(g.face, face * vis * brkV);
  g.lip = max(g.lip, exp(-lq * lq) * mix(0.5, 0.9, steep) * vis * min(brkV, 1.0) * (1.0 - 0.5 * grow));
  g.k = max(g.k, body * brk * segK * vis * live * (0.8 + 0.4 * size));
  let since = max(-u, 0.0) / m.x;
  let wasB = smoothstep(onset, onset + 1.5, tau - since);
  g.back = max(g.back, wasB * smoothstep(2.0, 10.0, -u) * exp(-since / 2.2) * vis * (0.5 + 0.6 * aNoise(p / 16.0, 93u)));
  let rq = (u + 12.0) / select(60.0, 26.0, u > -12.0);
  let arrive = smoothstep(-3.5, -1.0, tau) * (1.0 - smoothstep(1.0, 4.5, tau));
  let wrapR = (1.0 - smoothstep(10.0, 55.0, coast)) * home;
  let cq0 = ac / 90.0;
  g.rush = max(g.rush, arrive * K * wrapR * exp(-rq * rq) * exp(-cq0 * cq0) * mix(0.6, 1.0, size));
  let cq1 = (u - 4.0) / 12.0;
  g.rush = max(g.rush, 0.6 * body * brk * segK * K * exp(-cq1 * cq1 * 0.6) * live * (1.0 - smoothstep(60.0, 140.0, coast)));
  return g;
}
`;
export const focusCalls = (S) =>
  GROUPS.map((g, i) =>
    i > 0
      ? ''
      : `  g = fgAdd(g, ${i}, p, t, coast, vec4f(${f(g.at[0])}, ${f(g.at[1])}, ${f(g.t)}, ${f(g.seed)}), vec4f(${f(g.c)}, ${f(g.xf)}, ${f(g.lead)}, ${f(g.half)}), ${f(g.off)}, ${S}.${i ? 'zw' : 'xy'}, full);`,
  ).join('\n');

export const FOCUS_CAP_WGSL = /* wgsl */ `
fn fgCap1(p: vec2f, t: f32, q: vec4f, m: vec4f, off: f32, s: vec2f) -> f32 {
  var tau = t - q.z; tau = tau - 24.0 * floor((tau + 12.0) / 24.0);
  if (tau < s.y - 1.5 || tau > 3.0) { return 0.0; }
  let r = p - q.xy; let al0 = dot(r, WIND); let ac = dot(r, ACROSS) - off;
  let bendA = 10.0 * sin(ac * 0.024 + q.w) + 5.0 * sin(ac * 0.057 + 2.0 * q.w + 1.0) + 0.0012 * ac * ac;
  let u = al0 + bendA * smoothstep(0.0, 60.0, abs(ac) + 20.0) - m.x * tau;
  if (u > 30.0 || u < -20.0) { return 0.0; }
  let aq = ac / m.w; let aq2 = aq * aq; let lat = exp(-aq2 * aq2);
  let seg = aNoise(vec2f(ac / 32.0 + q.w * 5.0, tau * 0.2), 91u);
  let onset = s.y + max(abs(ac) - 30.0, 0.0) / 90.0 + (seg - 0.5) * 1.6;
  let brk = smoothstep(onset - 0.8, onset + 1.2, tau);
  return brk * lat * (1.0 - smoothstep(6.0, 16.0, u)) * smoothstep(-10.0, -2.0, u) * (1.0 - smoothstep(0.5, 3.0, tau)) * (1.0 - smoothstep(30.0, 140.0, al0));
}
fn fgCap(p: vec2f, t: f32, S: vec4f) -> f32 {
  return (${GROUPS.slice(0, 1)
    .map(
      (g, i) =>
        `fgCap1(p, t, vec4f(${f(g.at[0])}, ${f(g.at[1])}, ${f(g.t)}, ${f(g.seed)}), vec4f(${f(g.c)}, ${f(g.xf)}, ${f(g.lead)}, ${f(g.half)}), ${f(g.off)}, S.${i ? 'zw' : 'xy'})`,
    )
    .join(', ')});
}`;
