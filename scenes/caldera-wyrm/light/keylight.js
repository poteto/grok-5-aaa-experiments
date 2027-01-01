const BASE = {
  gain: 0.36,
  off: 66,
  minOff: 48,
  el: 30,
  warm: 0.7,
  wrap: 0.04,
  gam: 1.45,
  relief: 1.4,
  neg: 0.35,
  face: 0.4,
  fall: 0.35,
  rim: 0.5,
  rimOff: 130,
  rimEl: 30,
  glow: 0.28,
  cap: 0.22,
  wing: 0.04,
  fold: 0.1,
  rich: 1.2,
  spec: 0.7,
  knee: 0.14,
  hold: 0.16,
  lift: 0,
  reach: 12,
  body: 0.6,
};
const AIR = { reach: 8, body: 0.2, face: 0.6 };
const SHOTS = {
  'first-light': null,
  crossing: { ...AIR, gain: 0.42, glow: 0.32, rim: 0.6 },
  pass: { ...AIR, gain: 0.4, off: 58, minOff: 42, glow: 0.3, lift: 0.18, gam: 1.25, rim: 0.55 },
  approach: { ...AIR, gain: 0.4, glow: 0.3 },
  touchdown: { gain: 0.34, glow: 0.25, reach: 10, body: 0.45 },
  holding: { gain: 0.34, off: 70, el: 34 },
  face: { gain: 0.35, off: 62, minOff: 45, el: 32, face: 0.5, fall: 0.45, cap: 0.2, glow: 0.25, relief: 1.3 },
  launch: { gain: 0.38, glow: 0.3, reach: 10, body: 0.4 },
  climb: { ...AIR, gain: 0.4, glow: 0.28 },
  departure: { ...AIR, gain: 0.42, glow: 0.28, rim: 0.6 },
};
export const KEYLIGHT = { BASE, SHOTS };
export const KL_FIELDS = ['kl0', 'kl1', 'kl2', 'kl3', 'kl4', 'kl5', 'kl6', 'kl7'];

const D2R = Math.PI / 180;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const dirOf = (az, el) => [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const azOf = (x, z) => Math.atan2(z, x);

export function makeKeylight(E, SUN, SUNC) {
  const sunAz = azOf(SUN[0], SUN[2]),
    sl = lum(SUNC);
  const path = (t) => {
    try {
      return (E.film?.rendered?.path || E.film?.path)?.(t) || null;
    } catch {
      return null;
    }
  };
  const where = (t, P) => {
    try {
      return E.creature?.subject?.(t)?.position || P?.position || E.creature?.bounds?.center;
    } catch {
      return P?.position;
    }
  };
  const off = (set) => {
    for (const k of KL_FIELDS) set(k, 0, 0, 0, 0);
  };
  return (f, set) => {
    const S = f.shotInfo;
    if (f.override || !S || !S.name || SHOTS[S.name] === null) return off(set);
    const o = { ...BASE, ...(SHOTS[S.name] || AIR) };
    if (o.gain <= 0 && o.rim <= 0 && o.glow <= 0 && o.neg <= 0) return off(set);
    const P = path(f.t),
      pos = where(f.t, P),
      eye = f.cam.eye;
    if (!pos) return off(set);
    let st = null;
    try {
      st = E.creature?.state?.(f.t) || null;
    } catch {
      st = null;
    }
    const fwd = P?.forward || st?.forward || [1, 0, 0];
    const head = Array.isArray(st?.head)
      ? st.head
      : st?.head?.position || [pos[0] + fwd[0] * 8, pos[1] + 2, pos[2] + fwd[2] * 8];
    const tm = Number.isFinite(S.start) && Number.isFinite(S.end) ? 0.5 * (S.start + S.end) : f.t;
    const Pm = path(tm) || P,
      pm = where(tm, Pm) || pos;
    let em = eye;
    try {
      const c = (S.camera || E.film?.camera)?.(tm);
      if (c?.position) em = c.position;
    } catch {}
    const cm = azOf(em[0] - pm[0], em[2] - pm[2]),
      fm = Pm?.forward || fwd;
    const dm = wrapA(azOf(fm[0], fm[2]) - cm),
      sm = wrapA(sunAz - cm);
    const side = Math.abs(dm) < 0.15 || Math.abs(dm) > 3.0 ? (sm < 0 ? -1 : 1) : Math.sign(dm);
    const ca = azOf(eye[0] - pos[0], eye[2] - pos[2]);
    const rel = Math.max(0, wrapA(azOf(fwd[0], fwd[2]) - ca) * side) / D2R;
    const kOff = Math.min(o.off, Math.max(o.minOff, rel));
    const dist = Math.hypot(eye[0] - pos[0], eye[2] - pos[2]) || 1;
    const pitch = Math.atan2(eye[1] - pos[1], dist) / D2R;
    const el = Math.min(50, Math.max(8, o.el + 0.8 * Math.min(pitch, 10)));
    const K = dirOf(ca + side * kOff * D2R, el * D2R),
      R = dirOf(ca - side * o.rimOff * D2R, o.rimEl * D2R);
    const front = Math.max(0, Math.cos(sm)),
      ease = 1 - 0.6 * front * front;
    const col = SUNC.map((c) => (sl + (c - sl) * o.warm) * o.gain * ease);
    set('kl0', K[0], K[1], K[2], o.wrap);
    set('kl1', col[0], col[1], col[2], o.neg * ease);
    set('kl2', R[0], R[1], R[2], o.rim);
    set('kl3', o.glow, o.wing, o.face, 1);
    set('kl4', head[0], head[1], head[2], o.rich);
    set('kl5', o.cap, o.spec, o.fall, o.fold);
    set('kl6', o.gam, o.relief, o.knee, o.hold);
    set('kl7', o.lift, o.reach, o.body, 0);
  };
}

export const KL_WGSL = /* wgsl */ `
fn l_klight(c: vec3f, s: SurfacePoint, m: Material, hide: vec3f, amb: vec3f, g0: vec3f, wing: bool, open: f32, sv: f32, lowo: f32) -> vec3f {
  if (l_u.kl3.w <= 0.0 || m.rim > 1.5) { return c; }
  let n = m.n; let v = s.v; let L = l_u.kl0.xyz; let K = l_u.kl1.rgb; let wr = l_u.kl0.w + 0.2 * m.wrap;
  let occ = m.occ;

  let own = m.spec <= 0.0 && m.rough >= 0.999;
  let lift = select(1.0, 1.4 * (1.0 + smoothstep(0.1, -0.9, g0.y)), own);
  let a0 = hide / lift; let la = max(luma(a0), 1e-4); let kn = l_u.kl6.z;
  let a1 = a0 * ((min(la, kn) + max(la - kn, 0.0) * 0.45) / la);
  let alb = max(mix(vec3f(luma(a1)), a1, l_u.kl4.w), vec3f(0));
  let nk = normalize(n + g0 * 0.35 + vec3f(0, 1e-4, 0));
  let nl = dot(n, L); let ng = dot(g0, L);
  let dif = pow(sat((ng + (nl - ng) * l_u.kl6.y + wr) / (1.0 + wr)), l_u.kl6.x) * smoothstep(-0.3, 0.2, ng);
  let hd = distance(s.p, l_u.kl4.xyz);
  let near_ = mix(1.0, l_u.kl7.z, smoothstep(0.35 * l_u.kl7.y, l_u.kl7.y, hd));
  let pool = near_ * (1.0 + l_u.kl3.z * (1.0 - smoothstep(2.0, 9.0, hd))) * (1.0 - l_u.kl5.z * smoothstep(6.0, 20.0, hd));
  let vis = mix(0.5, 1.0, sat(sv)) * mix(1.0, lowo, 0.6);
  let ao = mix(0.15, 1.0, occ);

  let away = smoothstep(0.35, -0.6, dot(nk, L));
  var o = max(c - hide * amb * (l_u.kl1.w * away * select(1.0, 0.5, wing)), vec3f(0));
  let kw = select(0.5, mix(l_u.kl5.w, l_u.kl3.y, open), wing);
  let tint = select(vec3f(1), mix(vec3f(1.06, 0.98, 0.92), vec3f(1.15, 0.93, 0.8), open), wing);
  let add = alb * tint * K * (dif * kw * ao * vis * pool);

  let tot = luma(o + add); let hk = l_u.kl6.w;
  o += add * select(1.0 / (1.0 + max(tot - hk, 0.0) * 4.0), 1.0, wing);
  if (!wing) {
    let sp = min(l_ggx(n, v, L, 0.5), 2.0) * 0.035 * PI * 1.6;
    o += K * 0.5 * (l_u.kl5.y * sp / (1.0 + sp * 12.0)) * ao * vis * near_ * smoothstep(0.0, 0.3, ng);
  }
  let RC = mix(SUNC, vec3f(luma(SUNC)), 0.25) * l_u.kl2.w;
  let edge = pow(1.0 - sat(dot(nk, v)), 2.5);
  let rk = sat(dot(nk, l_u.kl2.xyz) * 1.2) * (0.12 + 1.8 * edge) * mix(0.4, 1.0, occ) * mix(0.6, 1.0, sat(sv));
  o += RC * rk * (alb * 0.8 + vec3f(0.012)) * select(0.7 * mix(near_, 1.0, 0.4), 0.2, wing);
  if (wing && open > 0.0) {
    let cap = max(l_u.kl5.x, 0.02);
    let back = 0.55 + 0.45 * sat(0.5 - 0.5 * dot(nk, L));
    let have = sat(sv) * sat(-dot(n, SUN) * 0.8 + 0.12);
    let G = mix(SUNC, vec3f(luma(SUNC)), 0.3) * l_u.kl3.x * back * (1.0 - 0.75 * sat(have * 2.0));
    let room = 1.0 - smoothstep(0.12 * cap, 0.5 * cap, luma(o));

    let tr = m.trans * clamp(pow(max(luma(m.trans), 1e-4) / 0.08, 0.8), 0.15, 1.4);
    o += l_soft(tr * G * l_u.x0.y, 6.0) * open * mix(0.6, 1.0, occ) * room;
    if (l_u.kl7.x > 0.0) {
      let up2 = 0.6 + 0.4 * sat(0.5 + 0.5 * dot(nk, L));
      let W2 = mix(SUNC, vec3f(luma(SUNC)), 0.35) * l_u.kl7.x * up2;
      o += (a0 * vec3f(1.2, 0.95, 0.8) * 0.4 * smoothstep(0.005, 0.05, luma(m.trans)) + m.trans * 0.9) * W2 * (1.0 - smoothstep(0.2 * cap, 0.8 * cap, luma(o))) * open;
    }
    let lw = max(luma(o), 1e-5); let x = max(lw - cap, 0.0);
    o *= mix(1.0, (min(lw, cap) + x / (1.0 + x / cap)) / lw, open);
  }
  return o;
}
`;
