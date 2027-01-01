export const HOST = { hostStep: 1, hostLaunch: 1, hostClear: 0.6 };
export const H = {
  on: false,
  info: {},
  world: null,
  hold: [],
  made: [],
  miss: [],
  api: null,
  sil: null,
  impact: 0,
  live: false,
  buf: null,
};

const NS = 9;
export const HOST_ROWS = 1 + 2 * NS;

const FN = /* wgsl */ `
// share of the host's thrown snow kept at p: less where it stands between the eye and the fox in the dive
fn pwgKeep(p: vec3f, t0: f32, soft: f32) -> f32 {
  let K = ex_pwgroom_store(0);
  if (K.x <= 0.0 || t0 < K.y || t0 > K.z) { return 1.0; }
  let q = p - frame.camPos.xyz; let ql = max(length(q), 1e-3); let rd = q / ql;
  var m = 0.0;
  for (var i = 0; i < ${NS}; i++) {
    let s0 = ex_pwgroom_store(1 + i * 2); let s1 = ex_pwgroom_store(2 + i * 2);
    let A = s0.xyz - frame.camPos.xyz; let ab = s1.xyz - s0.xyz;
    let bb = dot(rd, ab); let c = dot(ab, ab); let dd = dot(rd, A); let e = dot(ab, A);
    let s = saturate((bb * dd - e) / max(c - bb * bb, 1e-6)); let C = A + ab * s; let tc = dot(C, rd);
    let r = mix(s0.w, s1.w, s);
    m = max(m, (1.0 - smoothstep(r * 0.6, r * 1.15 + soft, length(C - rd * tc))) * (1.0 - smoothstep(tc, tc + 0.1 + soft, ql)));
  }
  // snow right at the surface stays, so the fox still sits in it
  return 1.0 - K.x * m * smoothstep(K.w, K.w + 0.06, p.y);
}
// each grain lets go at its own depth inside the outline, so those left keep their crispness
fn pwgThin(keep: f32, u: f32) -> f32 { return saturate((keep - u * 0.8) * 5.0); }
`;

const GRAIN = 'o.c0 = vec4f(col, a); o.c1 = vec4f(0.0, 0.0, 0.0, -1.0);';
const PUFF = 'o.k = vec4f(lv, hashUf(gi * 13u + j), c.lf);';
const CLUMP = 'if (r < 1e-4) { return; }';
const PLUME = 'let wp = toW(p) + sh;';

function splice(code, label, head, need, edits) {
  const i = code.indexOf(head);
  if (i < 0 || !code.includes('fn ex_pwgroom_store(')) {
    H.miss.push(label);
    return code;
  }
  const body = code.slice(i);
  if (need.some((n) => !body.includes(n)) || edits.some(([a]) => !body.includes(a))) {
    H.miss.push(label);
    return code;
  }
  let b = body;
  for (const [a, c] of edits) b = b.replace(a, () => c);
  H.made.push(label);
  return code.slice(0, i) + FN + b;
}

export function hostEarly(on, api) {
  Object.assign(H, {
    on,
    info: {},
    world: null,
    hold: [],
    made: [],
    miss: [],
    api,
    sil: null,
    impact: 0,
    live: false,
    buf: new Float32Array(HOST_ROWS * 4),
  });
  try {
    api?.store?.(0, H.buf);
  } catch {}
}
export function hostShader(code, label) {
  if (!H.on || typeof code !== 'string' || code.includes('fn pwgKeep(')) return code;
  if (label === 'snowair.spray')
    return splice(
      code,
      label,
      'fn grain(vi: u32, ii: u32) -> QV {',
      ['let p = ', 'e.p.w', 'h3', 'c.r'],
      [
        [
          GRAIN,
          'o.c0 = vec4f(col, a * pwgThin(pwgKeep(p, e.p.w, 0.0), fract(h3.x * 7.31 + h3.y * 3.17))); o.c1 = vec4f(0.0, 0.0, 0.0, -1.0);',
        ],
        [PUFF, PUFF + ' o.c0.a *= pwgKeep(c.p, em[gi].p.w, c.r * 0.5);'],
      ],
    );
  if (label === 'snowair.evalC')
    return splice(
      code,
      label,
      '@compute @workgroup_size(64) fn evalC(',
      ['let coat', 'C.p.w', 'A.y', 'C.f.w'],
      [
        [
          CLUMP,
          'if (!coat && t < A.y) { r *= pwgThin(pwgKeep(p, C.p.w, 0.0), fract(C.f.w * 7.31 + 0.13)); }\n  ' + CLUMP,
        ],
      ],
    );
  if (label === 'plume.draw' || label === 'plume.z')
    return splice(
      code,
      label,
      '@vertex fn vs(',
      ['var alpha', 't.src', 'landed'],
      [
        [
          PLUME,
          PLUME +
            ' if (t.src == 0u && landed < 0.5) { alpha *= pwgThin(pwgKeep(wp, ex_pwgroom_store(0).y, 0.0), h2.z); }',
        ],
      ],
    );
  return code;
}
export function hostBind(world, sil, impact, ground) {
  H.world = world;
  H.sil = sil;
  H.impact = impact;
  H.ground = ground;
  H.info = { made: H.made.slice(), miss: H.miss.slice() };
  if (H.miss.length) console.warn('[pwgroom] host splices missing', H.miss.join(' '));
}
export function hostSet(live, P, t) {
  if (!H.on || !H.world) return;
  const rs = H.world.rspeed?.params;
  if (rs && !H.hold.length)
    for (const [k, mine] of [
      ['step', 'hostStep'],
      ['launch', 'hostLaunch'],
    ])
      if (typeof rs[k] === 'number') H.hold.push({ o: rs, k, mine, base: rs[k], set: rs[k] });
  for (const h of H.hold) {
    if (h.o[h.k] !== h.set) h.base = h.o[h.k];
    h.o[h.k] = h.set = live ? h.base * Math.max(0, +P[h.mine] || 0) : h.base;
  }
  if (t !== undefined) H.t = t;
  const ti = (H.t ?? -1) - H.impact,
    g = Math.min(1, Math.max(0, +P.hostClear || 0));
  const on = live && g > 0 && H.sil && H.made.length && ti > -0.1 && ti < 1.0 && H.sil(H.t, H.buf, 4);
  if (on) {
    const ease = Math.min(1, Math.max(0, (0.95 - ti) / 0.25));
    H.buf.set([g * ease, H.impact - 0.15, H.impact + 0.7, H.ground], 0);
    H.api.store(0, H.buf);
    H.live = true;
  } else if (H.live) {
    H.buf[0] = 0;
    H.api.store(0, H.buf.subarray(0, 4));
    H.live = false;
  }
}
