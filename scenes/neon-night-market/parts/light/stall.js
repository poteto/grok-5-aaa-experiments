import * as TF from './traced.js';
import { H, install as hook, structSize, grow, tail } from './hooks.js';
import { lum, unit, sub, add, mul, had, nrm, mix, len, clamp, kelvin, saturate, source, merge } from './rig.js';

export const STALL = {
  on: 1,
  look: {},
  gain: 1,
  near: 1,
  nearC: [1, 1, 1],
  far: 1,
  farC: [1, 1, 1],
  r0: 1.5,
  r1: 4,
  at: [0, 0.3, 0],
  warm: [1, 1, 1],
  cool: [1, 1, 1],
  contrast: 1,
  pivot: 0.6,
  lift: 0,
  liftC: [1, 1, 1],
  low: 1,
  high: 1,
  live: 1,
  env: 1,
  envFollow: 0.7,
  emit: 1,
  emitC: [1, 1, 1],
  emitKnee: 0,
  pools: [],
  add: [],
  spill: null,
  bound: null,
  calm: 0,
  calmAt: 0.55,
  glint: 0,
  fire: {
    gain: 1,
    r: 0.3,
    reach: 5,
    cap: 6,
    leak: 0,
    bounce: 0.12,
    bounceR: 1,
    bounceMax: 4,
    up: 0,
    back: 0,
    fall: 2,
    c: null,
    sat: 1,
    wrap: 0,
    idle: 0,
    dir: 0.45,
    low: 1,
  },
};

const NP = 12,
  NA = 8,
  HD = 22,
  BD = HD + NP * 3 + NA * 4,
  N = BD + 2;
const S0 = (globalThis.__lightStall ||= { seen: 0, missed: [], cfg: null, data: null, st: null });
export const STATE = S0;

const HELP = /* wgsl */ `
fn lrOn() -> bool { return u.lr[0].x > 0.5; }
var<private> lrF: f32;
fn lrBound(w: vec3f) -> f32 { let A = u.lr[${BD}]; if (A.w <= 0.0) { return 1.0; } let B = u.lr[${BD + 1}];
  return mix(B.w, 1.0, 1.0 - smoothstep(A.w, 1.0, length((w - A.xyz) * B.xyz))); }
//
fn lrZone(w: vec3f) -> vec3f {
  let C = u.lr[1]; let fr = smoothstep(C.w, u.lr[0].y, length((w - C.xyz) * vec3f(1.0, 0.7, 1.0)));
  var g = mix(u.lr[2].rgb, u.lr[3].rgb, fr);
  g *= mix(u.lr[2].w, 1.0, smoothstep(0.35, 0.95, w.y)) * mix(1.0, u.lr[3].w, smoothstep(1.7, 2.5, w.y));
  let n = i32(u.lr[0].z);
  for (var k = 0; k < ${NP}; k++) { if (k >= n) { break; }
    let A = u.lr[${HD} + k * 3]; let B = u.lr[${HD + 1} + k * 3]; let E = u.lr[${HD + 2} + k * 3];
    let q = length((w - A.xyz) * E.xyz) / A.w;
    if (q < 1.0) { let k = 1.0 - smoothstep(B.w, 1.0, q); g *= mix(vec3f(1.0), B.rgb, k); lrF *= mix(1.0, E.w, k); } }
  lrF *= lrBound(w);
  return g;
}
fn lrBake(c: vec3f, z: vec3f, ao: f32, n: vec3f) -> vec3f {
  let l = lum(c); var o = c;
  if (l > 1e-5) {
    let hue = clamp((c.r - c.b) / l * 2.5, -1.0, 1.0);
    o *= mix(mix(vec3f(1.0), u.lr[5].rgb, max(-hue, 0.0)), u.lr[4].rgb, max(hue, 0.0));
    if (u.lr[4].w != 1.0) { o *= clamp(pow(l / u.lr[5].w, u.lr[4].w - 1.0), 0.25, 4.0); }
  }
  o += u.lr[6].rgb * ao * ao * (0.65 + 0.35 * n.y);
  return o * z;
}
//
fn lrSpill(w: vec3f, n: vec3f, ao: f32) -> f32 {
  let A = u.lr[14]; let B = u.lr[16]; let C = u.lr[17]; let D = u.lr[18];
  let dv = A.xyz - w; let d2 = dot(dv, dv); let d = sqrt(max(d2, 1e-4)); let l = dv / d;
  if (d > B.x) { return 0.0; }
  let E = u.lr[20];
  var k = pow(1.0 / (1.0 + d2 / (A.w * A.w)), E.y);
  k *= 1.0 - smoothstep(B.x * 0.6, B.x, d);
  k *= mix(1.0, sat(dot(n, l) * 0.8 + 0.25), B.y);
  k *= mix(1.0, E.z, sat(n.y));
  k *= mix(B.z, 1.0, smoothstep(0.3, 0.85, w.y)) * mix(1.0, B.w, smoothstep(1.8, 2.4, w.y));
  k *= smoothstep(C.x, C.x + 0.5, length(dv.xz));
  if (D.w > 0.0) { k *= max(0.0, 1.0 + D.w * dot(-l, D.xyz)); }
  k *= mix(1.0, ao, C.z) * lrF;
  if (C.y > 0.0 && k > 0.01 && d < 4.0 && u.k3.z < 0.5) { k *= mix(1.0, occVis(w, l, d, 0.3), C.y); }
  return k;
}
`;

function splice(code, label) {
  if (!code.includes('fn occVis(') || !code.includes('var<uniform> u: U;') || code.includes('fn lrZone(')) return code;
  if (!code.includes('@fragment fn fs(')) return code;
  const size = structSize(code, 'U');
  if (!size) {
    S0.missed.push(label + ': layout');
    return code;
  }
  const need = [
    '@fragment fn fs(',
    'irr = max(mix(vec3f(lum(irr)), irr, u.k9.x), vec3f(0));',
    'let nd0 = max(dot(n0, dl), 0.25);',
  ];
  for (const a of need)
    if (!code.includes(a)) {
      S0.missed.push(label + ': ' + a);
      return code;
    }
  let c = grow(code, 'U', 'lr', N);
  if (!c) return code;
  const miss = [];
  const rep = (a, b) => {
    if (c.includes(a)) {
      c = c.replace(a, () => b);
      return true;
    }
    miss.push(a.slice(0, 40));
    return false;
  };
  const isProps = c.includes('fn propsFinish(');
  rep('@fragment fn fs(', HELP + TF.HEAD + TF.code(HD) + '@fragment fn fs(');
  const hasAcc = c.includes('var acc: Acc; acc.d = vec3f(0); acc.s = vec3f(0);');
  if (!hasAcc) {
    S0.missed.push(label + ': acc');
    return code;
  }
  rep(
    'var acc: Acc; acc.d = vec3f(0); acc.s = vec3f(0);',
    'var acc: Acc; acc.d = vec3f(0); acc.s = vec3f(0);\n  var lrZ = vec3f(1.0); lrF = 1.0; let lrA = lrOn(); if (lrA) { lrZ = lrZone(i.w);\n    if (u.lr[13].w > 0.0) { let ca0 = s.alb; let cx = max(ca0.r, max(ca0.g, ca0.b)); let cn = min(ca0.r, min(ca0.g, ca0.b));\n      let cs = (cx - cn) / max(cx, 1e-4); let ck = u.lr[13].w * smoothstep(u.lr[6].w, min(u.lr[6].w + 0.35, 1.0), cs);\n      s.alb = mix(ca0, vec3f(lum(ca0)), ck); } }',
  );
  rep(
    'irr = max(mix(vec3f(lum(irr)), irr, u.k9.x), vec3f(0));',
    'irr = max(mix(vec3f(lum(irr)), irr, u.k9.x), vec3f(0));\n  let lrI0 = lum(irr);\n  if (lrA) { irr = lrBake(irr, lrZ, ao * fao, n0); }',
  );
  rep(
    'var vis = i.vis[k];',
    'var vis = i.vis[k];' +
      TF.EVAL(isProps) +
      ' if (tfAct) { vis = max(tfV, 0.004); }\n    if (lrA && k == 3 && !tfAct) { vis = mix(vis, max(vis, ao * ao), u.lr[7].x); }',
  );
  rep(
    /if \(k == 3 && u\.k10\.y > 0\.0 && near\) \{[\s\S]*?acc\.d \+= s\.alb \/ PI \* fb \* ao \* cav \* fao;\s*\}/.exec(
      c,
    )?.[0] || '@@',
    `if (k == 3 && tfAct) {
    } else if (k == 3 && lrA) {
      let fd = L.p.xyz + vec3f(0.0, 0.4, 0.0) - i.w; let f2 = dot(fd, fd); let F8 = u.lr[8];
      let fb = L.I.rgb / (f2 + F8.x * F8.x) * F8.z * (1.0 - F8.w + F8.w * dot(n, fd * inverseSqrt(max(f2, 1e-4)))) * (1.0 - smoothstep(F8.y * 0.5, F8.y, sqrt(f2)));
      acc.d += s.alb / PI * fb * ao * cav * fao * lrF;
    } else ` +
      (/if \(k == 3 && u\.k10\.y > 0\.0 && near\) \{[\s\S]*?acc\.d \+= s\.alb \/ PI \* fb \* ao \* cav \* fao;\s*\}/.exec(
        c,
      )?.[0] || ''),
  );
  rep(
    'if (k == 3) { E = E / (1.0 + lum(E) / u.k1.w); }',
    `if (tfAct) { l = tfL; ls = tfL; d = tfD; E = tfE; vis = tfV * fao;
      let cw = tfCos(dot(n, l), tfW); acc.d += s.alb / PI * E * vis * max(cw - max(dot(n, l), 0.0), 0.0) * cav; }
    else if (k == 3) { E = E / (1.0 + lum(E) / u.k1.w); if (lrA) { E *= mix(u.lr[7].z, 1.0, smoothstep(0.3, 0.9, i.w.y)) * lrF * mix(1.0, u.lr[12].w, smoothstep(1.8, 2.4, i.w.y));
      if (u.lr[7].y > 0.0) { acc.d += s.alb / PI * E * vis * ao * cav * u.lr[7].y * sat(0.6 - 0.4 * dot(n, l)); } } }
    else if (lrA) { E *= u.lr[9].rgb; }`,
  );
  if (isProps)
    rep(
      'if (g_props) { col = propsFinish(col, s, n, v); }',
      'if (g_props) { col = propsFinish(col, s, n, v); } col = tfEase(col, i.w, s.metal);',
    );
  rep(
    'if (L.ax.w > 0.0 || L.p.w > 0.04) {',
    'if (tfAct) { acc.s += t1.s * tfU(2).z; } else if (L.ax.w > 0.0 || L.p.w > 0.04) {',
  );
  rep(
    'acc.s += t2.s * mix(1.0, 0.6, sat(L.ax.w));',
    'acc.s += t2.s * mix(1.0, 0.6, sat(L.ax.w)) * select(1.0, tfU(8)[min(k, 2)], tfOn());',
  );
  rep(
    'let wid = min(0.25, L.p.w / d * 0.5);',
    'let wid = select(min(0.25, L.p.w / d * 0.5), min(0.4, L.p.w / d * tfU(8).w), tfOn() && k < 2);',
  );
  rep(
    '// environment',
    `if (lrA) { let na = i32(u.lr[0].w);
    for (var k = 0; k < ${NA}; k++) { if (k >= na) { break; }
      let I = u.lr[${HD + NP * 3 + 1} + k * 4]; if (I.r + I.g <= 0.0) { continue; }
      let A = u.lr[${HD + NP * 3} + k * 4]; let D = u.lr[${HD + NP * 3 + 2} + k * 4]; let X = u.lr[${HD + NP * 3 + 3} + k * 4];
      let dv = A.xyz - i.w; let d2 = max(dot(dv, dv), 1e-4); let dl2 = sqrt(d2); let l = dv / dl2;
      var kk = 1.0 / (d2 + A.w * A.w);
      if (D.w > -1.5) { kk *= smoothstep(D.w, max(X.x, D.w + 1e-3), -dot(l, D.xyz)); }
      if (X.y > 0.0) { let q = d2 / (X.y * X.y); kk /= 1.0 + q * q; }
      //
      let oc = mix(1.0, ao * ao * (0.35 + 0.65 * sat(lrI0 / 0.5)), I.w);
      var E = I.rgb * kk * oc * fao * mix(1.0, cav, 0.6);
      if (lum(E) < 0.003) { continue; }
      if (X.w > 0.0 && near && u.k3.z < 0.5) { E *= mix(1.0, occVis(i.w, l, dl2, max(A.w, 0.1)), X.w); }
      var t6: Acc; t6.d = vec3f(0); t6.s = vec3f(0);
      shade1(&t6, s, n, v, l, E, a, ca, Tn, nv, min(0.25, A.w / dl2 * 0.5));
      acc.d += t6.d; acc.s += t6.s * X.z;
}
}
  // environment`,
  );
  rep(
    'let eb = envB(s.f0, s.rough, nv);',
    'if (lrA) { let ez = mix(vec3f(1.0), lrZ, u.lr[9].w) * u.lr[10].rgb; env *= ez; if (u.k4.w < 0.5 || i.w.y >= 0.06) { envC *= ez; } else { envC *= u.lr[10].rgb; } }\n  let eb = envB(s.f0, s.rough, nv);',
  );
  rep(
    'var col = (acc.d + min(acc.s, vec3f(40.0))) * u.k0.x + s.emit * u.k0.w;',
    `if (lrA) {
    if (u.lr[15].w > 0.0) { let k = lrSpill(i.w, n, ao) * mix(1.0, 0.15 + 0.85 * i.vis[3], u.lr[20].x);
      if (k > 0.002) { let fc2 = u.lr[15].rgb * k * fao; let M = u.lr[19]; let Q = u.lr[21];
        let own = s.alb + s.f0 * s.metal * M.z;
        var lit = acc.d * fc2 * M.y + own / PI * fc2 * M.x * cav * (1.0 + s.trans * Q.x);
        lit = lit / (1.0 + lum(lit) / M.w);
        if (u.lr[20].w > 0.0) { lit /= 1.0 + lum(acc.d) / u.lr[20].w; }
        acc.d += lit;
        if (u.lr[17].w > 0.0) {
          let l = normalize(u.lr[14].xyz - i.w); let h = normalize(l + v); let aa = clamp(a + 0.12, 0.1, 1.0);
          let sp = ggx(sat(dot(n, h)), aa) * sat(dot(n, l) + 0.2) * (s.f0 + vec3f(s.coat * 0.04));
          acc.s += min(sp * fc2 * u.lr[17].w * 0.25, vec3f(6.0)) * cav;
}
}
}
    if (u.lr[13].x > 0.0) {
      let sl = lum(acc.s); acc.s *= 1.0 + u.lr[13].x * smoothstep(u.lr[13].y, u.lr[13].y * 4.0, sl);
    }
    s.emit *= u.lr[11].rgb * mix(vec3f(1.0), lrZ / max(lum(lrZ), 1e-3), u.lr[10].w);
    if (u.lr[13].z > 0.0) {
      let el = lum(s.emit);
      if (el > u.lr[13].z) {
        let ex = el - u.lr[13].z; s.emit *= (u.lr[13].z + u.lr[13].z * log(1.0 + ex / u.lr[13].z)) / el;
      }
    }
    acc.d *= u.lr[12].rgb; acc.s *= u.lr[12].rgb;
}
  var col = (acc.d + min(acc.s, vec3f(40.0))) * u.k0.x + s.emit * u.k0.w;
`,
  );
  const PW = '* zones(g_in.wp).fire * u.k0.x;';
  if (c.includes(PW))
    c = c.replace(PW, () => '* zones(g_in.wp).fire * u.k0.x * select(1.0, lrF * (1.0 - u.lr[21].y), lrOn());');
  if (!tail(size, N, (v, t) => (S0.fill ? S0.fill(v, t) : (t.fill(0), null)), 'stall')) {
    S0.missed.push(label + ': size ' + size);
    return code;
  }
  S0.seen++;
  S0.missed.push(...miss);
  S0.size = size;
  return c;
}

export function install() {
  hook();
  H.splices.stall = splice;
}

const colour = (q, dflt = [1, 1, 1]) => {
  let c =
    typeof q === 'number'
      ? kelvin(q)
      : Array.isArray(q)
        ? unit(q)
        : q && q.K
          ? kelvin(q.K)
          : q && q.c
            ? unit(q.c)
            : dflt;
  if (q && q.sat !== undefined && !Array.isArray(q)) c = saturate(c, q.sat);
  return c;
};
const near3 = (a, b) => a && b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.05;

function findLamp(R, key) {
  if (typeof key === 'string')
    return R.all.find((l) => l.id === key) || (R.gone || []).find((l) => l.id === key) || null;
  if (Array.isArray(key)) {
    let b = null,
      bd = 1.5;
    for (const l of [...R.all, ...(R.gone || [])]) {
      const d = len(sub(l.src.pos0 || l.pos, key));
      if (d < bd) {
        bd = d;
        b = l;
      }
    }
    return b;
  }
  return null;
}

export function joinStall(S, st) {
  const T = S.stall2;
  if (!T || !T.look) return () => {};
  const user0 = (st.u0 ||= { ...(T.user || {}) });
  let traced = null;
  let Hd = (T.data && T.data.H) || T.scene || null,
    orig = st.s0 || null,
    C = null,
    data = null,
    R0 = null,
    dyn = [],
    per = 0;
  const keep = (h) => {
    if (!h || h === (orig && orig.h)) return;
    orig = st.s0 = {
      h,
      live: (h.live || []).map((l) => ({ ...l, I: l.I.slice() })),
      extra: (h.extra || []).map((l) => ({ ...l, I: l.I.slice() })),
    };
    Hd = h;
  };
  keep(Hd);
  const build = (R) => {
    C = merge(STALL, R.C.stall || {});
    const U = new Float32Array(N * 4),
      put = (i, v, w = 0) => U.set([v[0], v[1], v[2], w], i * 4);
    const B = R.F.burner,
      g = C.gain;
    const CT = (T.scene && T.scene.catcher) || (Hd && Hd.catcher) || (T.src && T.src.H && T.src.H.catcher) || {};
    const named = (a) =>
      a === 'catcher'
        ? CT.c || [-2.25, 1.3, -4.7]
        : a === 'guard'
          ? CT.guard || [-1.0, 1.25, -4.68]
          : a === 'fire'
            ? R.F.centroid
            : null;
    const where = (q) => {
      let p = q.at && Array.isArray(q.at) ? q.at : q.pos && Array.isArray(q.pos) ? q.pos : named(q.at) || named(q.pos);
      if (q.lamp !== undefined) {
        const l = findLamp(R, q.lamp);
        if (!l) return null;
        p = l.src.pos0 || l.pos;
      }
      return p ? add(p, q.off || [0, 0, 0]) : null;
    };
    const pools = (C.pools || [])
      .map((q) => ({ q, p: where(q) }))
      .filter((x) => x.p)
      .slice(0, NP);
    const adds = (C.add || [])
      .map((q, i) => {
        const p = where({ lamp: q.lamp, pos: q.pos, off: q.off });
        if (!p) return null;
        const o = { ...q, pos: p, id: 'add' + i, r: q.r ?? 0.3, off: undefined };
        if (named(q.at)) o.at = named(q.at);
        if (named(q.aim)) o.aim = named(q.aim);
        if (q.fire && !q.K && !q.c) o.c = R.fcol;
        const l = source(o, i, R.F);
        return l ? { l, q } : null;
      })
      .filter(Boolean)
      .slice(0, NA);
    dyn = [];
    traced = C.traced ? { ...TF.TRACED, ...C.traced } : null;
    U.set([1, Math.max(C.r1, C.r0 + 0.01), pools.length, adds.length], 0);
    put(1, add(B, C.at), C.r0);
    put(2, mul(colour(C.nearC), C.near), C.low);
    put(3, mul(colour(C.farC), C.far), C.high);
    put(4, C.warm, C.contrast);
    put(5, C.cool, C.pivot);
    put(6, mul(colour(C.liftC), C.lift), C.calmAt ?? 0.55);
    const F = C.fire;
    U.set([F.leak, F.wrap, F.low, 0], 28);
    U.set([F.bounceR, F.bounceMax, F.bounce, F.dir], 32);
    put(9, [C.live, C.live, C.live], C.envFollow);
    put(10, [C.env, C.env, C.env], C.emitFollow ?? 0.8);
    put(11, mul(colour(C.emitC), C.emit));
    put(12, [g, g, g], F.high ?? 1);
    U.set([C.glint || 0, C.glintAt ?? 0.15, C.emitKnee || 0, C.calm || 0], 52);
    const P = C.spill;
    if (P && (P.gain ?? 1) > 0) {
      const at = add(where({ at: P.at || 'fire' }) || R.F.centroid, [0, P.up ?? 0.3, 0]);
      const at2 = P.off ? add(at, P.off) : at;
      let col = P.c ? colour(P.c) : F.c ? colour(F.c) : R.fcol;
      if (P.sat !== undefined) col = saturate(col, P.sat);
      put(14, at2, P.r ?? 2.5);
      U.set([P.max ?? 7, P.dir ?? 0.6, P.low ?? 0.4, P.high ?? 0.8], 64);
      U.set([P.near ?? 0.2, P.shadow ?? 0.5, P.occ ?? 0.7, P.spec ?? 0.5], 68);
      put(18, P.lean ? nrm(P.lean) : [0, 0, 0], P.lean ? (P.leanK ?? 0.5) : 0);
      U.set([P.add ?? 4, P.mul ?? 1.5, P.metal ?? 0.5, P.cap ?? 3], 76);
      U.set([P.vis ?? 0, P.fall ?? 2, P.top ?? 1, P.ceil ?? 0], 80);
      U.set([P.trans ?? 1, 0, 0, 0], 84);
      dyn.push({ o: 60, c: mul(col, P.gain ?? 1), w: 1, curve: P.curve });
    }
    const Bd = C.bound;
    if (Bd) {
      const rr = Bd.r || [1.5, 1, 1.5];
      put(BD, Bd.at || R.F.centroid, Math.max(0.01, 1 - (Bd.soft ?? 0.5)));
      put(
        BD + 1,
        rr.map((x) => 1 / x),
        Bd.floor ?? 0,
      );
      U[85] = 1 - (Bd.props ?? 1);
    }
    pools.forEach(({ q, p }, i) => {
      const o = HD + i * 3;
      put(o, p, q.r ?? 1.5);
      put(o + 1, mul(colour(q), q.gain ?? 1), 1 - clamp(q.soft ?? 0.8, 0.01, 1));
      const s = q.s || [1, q.sy ?? 1, 1];
      put(
        o + 2,
        s.map((x) => 1 / x),
        q.fire ?? 1,
      );
    });
    adds.forEach(({ l, q }, i) => {
      const o = HD + NP * 3 + i * 4;
      put(o, l.pos, l.r);
      put(o + 1, l.I, q.occ ?? 1);
      if (q.fire) dyn.push({ o: (o + 1) * 4, c: l.I, w: q.occ ?? 1, curve: q.curve });
      put(o + 2, l.dir || [0, -1, 0], l.co === undefined ? -2 : l.co);
      U.set([l.ci ?? -1, l.reach || 0, q.spec ?? 1, q.shadow ? 0.85 : 0], (o + 3) * 4);
    });
    return U;
  };
  const relight = (list, was, R) =>
    (list || []).forEach((l, i) => {
      const o = was[i];
      if (!o) return;
      for (const k of ['I', 'dir', 'cone', 'inner', 'reach', 'r']) {
        if (o[k] === undefined) delete l[k];
        else l[k] = o[k];
      }
      if (!R) return;
      const m = R.all.find((q) => near3(q.src.pos0 || q.pos, o.pos));
      if (!m) {
        if ((R.gone || []).some((q) => near3(q.pos, o.pos))) l.I = [0, 0, 0];
        return;
      }
      const k = m.src.set ?? 1;
      l.I = mul(m.I0 || m.I, k);
      if (m.src.moved && m.dir) {
        l.dir = m.dir;
        if (m.cone) {
          l.cone = m.cone;
          l.inner = m.inner;
        }
      }
    });
  S0.fill = (v, t) => {
    if (!data || !st.on) {
      t.fill(0);
      return null;
    }
    if (v[38] === 1 && v[20] === v[21]) {
      t.fill(0);
      if (!orig || !orig.live.length) return null;
      const o = v.slice(),
        k = T.look.live ?? 1;
      orig.live.slice(0, 3).forEach((l, i) => {
        const a = 72 + i * 20;
        if (o[a + 7] > 0.5 && near3([o[a], o[a + 1], o[a + 2]], l.pos)) o.set(mul(l.I, k), a + 4);
      });
      return o;
    }
    t.set(data);
    if (traced) {
      const fv = T.fireVol;
      TF.fill(t, HD * 4, traced, [v[136], v[137], v[138]], v[133], fv ? fv.layer : -1, fv && fv.tint);
      return null;
    }
    if (dyn.length) {
      const k0 = v[139] > 0.5 && per > 0 ? (0.2126 * v[136] + 0.7152 * v[137] + 0.0722 * v[138]) / per : 0;
      for (const q of dyn) {
        const k = k0 > 0.003 ? (q.curve ? k0 ** q.curve : k0) : 0;
        t[q.o] = q.c[0] * k;
        t[q.o + 1] = q.c[1] * k;
        t[q.o + 2] = q.c[2] * k;
        t[q.o + 3] = q.w;
      }
    }
    return null;
  };
  const setLevel = (R, t) => {
    const lv = R.level(t),
      h = C.fire.hold || (C.spill && C.spill.hold) || 0;
    if (!h) return lv;
    let m = lv;
    for (let k = 1; k <= 6; k++) m = Math.max(m, R.level(Math.max(0, t - k * 0.05)) * h * Math.exp(-k * 0.25));
    return m;
  };
  const drive = (R) => Math.max(C.fire.gain, 0.05) * (R.C.fire.setE || R.C.fire.peak * R.ref || 1);
  st.setFire = (t) => {
    const R = st.rig;
    if (!C || !st.on) return null;
    const F = C.fire,
      lv = setLevel(R, t),
      e = drive(R) * lv * R.flick(t, R.C.fire.flicker * 0.8) + F.idle * R.flick(t, 0.2);
    const col = F.c ? colour(F.c) : F.sat !== 1 ? saturate(R.fcol, F.sat) : R.fcol;
    const c = mix(R.F.centroid, R.F.centre(t), 0.5),
      u = Math.min(1, lv * 1.5);
    const pos = [
      c[0] - R.back[0] * F.back * u,
      Math.max(c[1], R.F.burner[1] + 0.25) + F.up * u,
      c[2] - R.back[2] * F.back * u,
    ];
    if (traced)
      return [
        {
          id: 'fire',
          kind: 'fire',
          fire: true,
          pos,
          r: F.r,
          I: mul(col, Math.max((e / drive(R)) * traced.ref, 1e-4)),
          reach: F.reach,
        },
      ];
    return [
      { id: 'fire', kind: 'fire', fire: true, pos, r: F.r, I: mul(col, Math.max(e, 1e-4) / F.fall), reach: F.reach },
    ];
  };
  const apply = () => {
    const R = st.rig,
      c = R && R.C.stall;
    keep(T.scene || Hd);
    const on = !!(st.on && R && !st.noRoom && c && c !== 0 && c.on !== 0 && R.from === 'stall2');
    if (on) {
      if (R0 !== R) {
        data = build(R);
        R0 = R;
        const k = C.fire.fall,
          L = C.look || {},
          ft = L.fireTint ?? 1;
        per = (drive(R) / k) * (L.fireShared ?? 1) * (Array.isArray(ft) ? lum(ft) : ft);
      }
    } else {
      C = null;
      data = null;
      R0 = null;
    }
    const L = on
      ? {
          followGain: 0,
          fireReach: C.fire.reach,
          fireCap: C.fire.cap,
          fireShared: 1,
          fireBounce: C.fire.bounce,
          ...(C.look || {}),
        }
      : {};
    T.user = { ...L, ...user0 };
    if (T.scene) {
      for (const k in T.look)
        if (!(k in (T.R.LOOK || {})) && !(k in (T.scene.look || {})) && !(k in user0)) delete T.look[k];
      Object.assign(
        T.look,
        T.R.LOOK || {},
        T.scene.look || {},
        S.opts && S.opts.quality === 'live' ? T.R.LIVE || {} : {},
        L,
        user0,
      );
      const h = st.hctx && st.hctx.host;
      if (h && h.look && T.fog0) {
        h.look.fog = T.fog0.fog * T.look.hostFog;
        h.look.fogGain = T.fog0.fogGain * Math.sqrt(T.look.hostFog);
      }
      const K = S.kitchen;
      if (
        K &&
        K.O &&
        T.ap0 !== undefined &&
        !(K.user && K.user.aperture !== undefined) &&
        !(on && R.C.grade && R.C.grade.aperture !== undefined)
      ) {
        K.O.aperture = T.ap0 * T.look.lens;
        if ('ap1' in T) T.ap1 = K.O.aperture;
      }
    }
    if (orig) {
      relight(orig.h.live, orig.live, on ? R : null);
      relight(orig.h.extra, orig.extra, on ? R : null);
    }
    st.stallOn = on;
    st.stallDirty = true;
  };
  st.rebake = async () => {
    if (T.setScene && T.R.loadScene) {
      st.stallData ||= await T.R.loadScene(user0.scene || 'scene');
      await T.setScene(st.stallData);
      apply();
    }
  };
  T.__resetLightOrig = (H) => {
    orig = null;
    keep(H || T.scene);
  };
  T.__reapplyLight = () => {
    orig = null;
    apply();
  };
  return apply;
}
