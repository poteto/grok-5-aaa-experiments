const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function columnShape(W, C) {
  const base = W.vent.slice(),
    w0 = W.wind || [0.8, 0.6],
    wl = Math.hypot(w0[0], w0[1]) || 1,
    wind = [w0[0] / wl, w0[1] / wl];
  const R0 = C.r0 * Math.min(1.15, Math.max(0.85, (W.ventRadius ? 20 + W.ventRadius : C.r0) / C.r0)),
    A = C.spread,
    H0 = R0 / A;
  const hb = C.hb,
    Rb = C.rb,
    pm = C.turn,
    lean = C.lean,
    sc = C.sc,
    A2 = C.spread2,
    END = C.end;
  const rc = R0 + A * sc,
    uc = Math.log(rc / R0) / A,
    sE = hb + Rb * pm;
  const s1 = C.neckH,
    r1 = R0 + A * s1,
    rb0 = R0 * (1 - C.neck),
    A0 = (r1 - rb0) / s1,
    u1 = Math.log(r1 / rb0) / A0;
  const r = (s) => (s < s1 ? rb0 + A0 * Math.max(s, -40) : s < sc ? R0 + A * s : rc + A2 * (s - sc));
  const uct = u1 + (uc - Math.log(r1 / R0) / A);
  const u = (s) =>
    s < s1 ? Math.log(r(s) / rb0) / A0 : s < sc ? u1 + Math.log(r(s) / r1) / A : uct + Math.log(r(s) / rc) / A2;
  const soff = (uu) =>
    uu < u1
      ? (rb0 / A0) * (Math.exp(uu * A0) - 1)
      : uu < uct
        ? s1 + (r1 / A) * (Math.exp((uu - u1) * A) - 1)
        : sc + (rc / A2) * (Math.exp((uu - uct) * A2) - 1);
  const spine = (s) => {
    let x = 0,
      y = s,
      ph = 0;
    if (s > hb) {
      ph = Math.min(pm, (s - hb) / Rb);
      x = Rb - Rb * Math.cos(ph) + Math.max(0, s - sE) * Math.sin(ph);
      y = hb + Rb * Math.sin(ph) + Math.max(0, s - sE) * Math.cos(ph);
    }
    return [x + lean * y + C.drift * y * y, y, ph];
  };
  const flat = (s) => ss(C.flat0, C.flat1, s);
  const W3 = (x, y, b = 0) => [base[0] + wind[0] * x - wind[1] * b, base[1] + y, base[2] + wind[1] * x + wind[0] * b];
  const axis = (h) => {
    const s = h < hb ? h : hb + Rb * Math.asin(Math.min(Math.sin(pm), (h - hb) / Rb));
    const p = spine(s);
    return [...W3(p[0], p[1]), r(s)];
  };
  const spheres = [];
  for (let s = -10; s < END + 200;) {
    const p = spine(s),
      R = r(s),
      k = flat(s),
      rad = R * (C.reach + C.wide * 1.15 * k) + 0.1 * R;
    spheres.push([...W3(p[0], p[1]), Math.sqrt(rad * rad + (R * 0.6) ** 2)]);
    s += R * (s > sE ? 1.2 : 0.9);
  }
  const min = [1e9, 1e9, 1e9],
    max = [-1e9, -1e9, -1e9];
  for (const s of spheres)
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], s[i] - s[3]);
      max[i] = Math.max(max[i], s[i] + s[3]);
    }
  min[1] = base[1] - 40;
  const top = spine(C.flat1);
  return {
    s1,
    r1,
    rb0,
    A0,
    u1,
    uct,
    base,
    wind,
    R0,
    A,
    H0,
    hb,
    Rb,
    pm,
    lean,
    sc,
    A2,
    rc,
    uc,
    sE,
    END,
    r,
    u,
    soff,
    spine,
    axis,
    spheres,
    min,
    max,
    U: u(END),
    TOP: top[1] + r(C.flat1) * (1 - C.squash),
  };
}

export const ODMAX = 24;
export const MIP3 = `@in tex3 fx_a; @out tex3 fx_o: rgba8unorm;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = textureDimensions(fx_o); if any(id >= D) { return; } let p = vec3i(id) * 2; var s = vec4f(0);
  for (var k = 0; k < 8; k++) { s += textureLoad(fx_a, p + vec3i(k & 1, (k >> 1) & 1, k >> 2), 0); }
  textureStore(fx_o, id, s / 8.0); }`;
