export const CYCLE = [
  {
    id: 'crag',
    at: [-27, -8],
    t: 6.9,
    flood: [-30, 22],
    floodR: 62,
    crest: 2.2,
    level: 6.3,
    hold: 1.0,
    land: [-16, 4],
    landT: 9.2,
    landR: 24,
    dose: 1.2,
    apron: [-34, 6],
    apronR: 34,
    runEnd: 4.6,
  },
  {
    id: 'mole2',
    at: [-20, -21],
    t: 13.4,
    flood: [-28, 16],
    floodR: 66,
    crest: 5.0,
    level: 6.8,
    hold: 1.2,
    land: [-12, -8],
    landT: 16.2,
    landR: 26,
    dose: 1.3,
    apron: [-32, -14],
    apronR: 38,
    runEnd: 6.5,
  },
];

const f = (x) => (+x).toFixed(3);
const v4 = (a) => `vec4f(${a.map(f).join(', ')})`;

export const CYCLE_WGSL = /* wgsl */ `
struct Cyc { h: f32, lift: f32, level: f32, foam: f32, cap: f32 };
fn cycT(t: f32, t0: f32) -> f32 { let a = t - t0; return a - 24.0 * floor((a + 10.0) / 24.0); }
fn cycAdd(c0: Cyc, p: vec2f, t: f32, coast: f32, A: vec4f, B: vec4f, C: vec4f) -> Cyc {
  var c = c0;
  let a = cycT(t, A.z);
  if (a < -6.0 || a > 12.0) { return c; }
  let r = p - A.xy;
  let al = dot(r, WIND); let ac = dot(r, ACROSS);
  let u = al - 12.0 * (a + 0.3) + 6.0 * sin(ac * 0.05 + A.z);
  let w = select(30.0, 15.0, u > 0.0);
  let q = u / w;
  let lat = exp(-(ac - 15.0) * (ac - 15.0) / 4900.0);
  let env = smoothstep(-6.0, -3.5, a) * (1.0 - smoothstep(0.0, 1.8, a)) * lat;
  let cr = exp(-q * q) * env;
  let tq = (u - 40.0) / 26.0;
  c.h += A.w * (cr - 0.15 * exp(-tq * tq) * env);
  let cq = (u - 3.0) / 7.0;
  c.cap = max(c.cap, exp(-cq * cq) * env * smoothstep(-4.5, -2.0, a));
  let fr = p - B.xy;
  let d = length(fr * vec2f(1.0, 0.85)) / B.z;
  let front = 1.0 - smoothstep(-10.0, 25.0, al - 22.0 * (a + 0.3) - 10.0);
  let rise = smoothstep(-0.9, 0.7, a) * (1.0 - smoothstep(C.w, C.w + 1.8, a));
  let near = 1.0 - smoothstep(6.0, 38.0, coast);
  let lift = rise * front * (1.0 - smoothstep(0.55, 1.15, d)) * near;
  if (lift > c.lift) { c.lift = lift; c.level = B.w; }
  let rush = rise * front * (1.0 - smoothstep(0.6, 1.2, d)) * (1.0 - smoothstep(12.0, 50.0, coast));
  let b = a - 1.4;
  var ap = 0.0;
  if (b > 0.0) {
    let ar = p - C.xy - WIND * (b * 1.8);
    let aq = vec2f(dot(ar, WIND) / 1.25, dot(ar, ACROSS));
    let R = C.z * (0.35 + 0.65 * (1.0 - exp(-b / 2.0)));
    let m = length(aq) / R;
    ap = (1.0 - smoothstep(0.55, 1.15, m)) * smoothstep(0.0, 1.0, b) * (1.0 - smoothstep(4.0, 9.5, b));
    ap = max(ap, 0.6 * (1.0 - smoothstep(0.5, 1.1, d)) * (1.0 - smoothstep(6.0, 16.0 + 4.0 * b, coast)) * smoothstep(0.0, 1.0, b) * (1.0 - smoothstep(3.0, 8.0, b)));
  }
  c.foam = max(c.foam, max(rush * 0.9, ap));
  c.cap = max(c.cap, rush * 0.7 * (1.0 - smoothstep(1.0, 3.0, a)));
  return c;
}
fn cycleAt(p: vec2f, t: f32, coast: f32) -> Cyc {
  var c = Cyc(0.0, 0.0, 0.0, 0.0, 0.0);
  if (length(p - vec2f(-30.0, 0.0)) > 200.0) { return c; }
${CYCLE.map((e) => `  c = cycAdd(c, p, t, coast, ${v4([...e.at, e.t, e.crest])}, ${v4([...e.flood, e.floodR, e.level])}, ${v4([...e.apron, e.apronR, e.hold])});`).join('\n')}
  return c;
}
`;

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rel = (t, t0) => {
  const a = t - t0;
  return a - 24 * Math.floor((a + 10) / 24);
};

export function runoffAt(t, x = 0, z = 0) {
  let k = 1;
  for (const e of CYCLE) {
    const a = rel(t, e.t),
      near = 1 - sm(25, 55, Math.hypot(x - e.at[0], z - e.at[1]));
    k *= 1 - 0.8 * near * sm(-2.0, -1.2, a) * (1 - sm(e.hold + 0.6, e.hold + 1.6, a));
  }
  return k;
}

export function afterDrainAt(t, x, z) {
  let k = 0;
  for (const e of [...CYCLE.map((c) => [c.t + c.hold + 0.8, c.flood[0], c.flood[1]]), [3.0, -20, 38]]) {
    const a = rel(t, e[0]);
    if (a < 0) continue;
    const near = 1 - sm(40, 80, Math.hypot(x - e[1], z - e[2]));
    k = Math.max(k, (near * sm(0, 0.8, a) * 0.85) / (1 + a / 4) ** 2);
  }
  return k;
}

export const nearLanding = (x, z) =>
  Math.max(...CYCLE.map((e) => 1 - sm(e.landR, e.landR + 18, Math.hypot(x - e.land[0], z - e.land[1]))));
