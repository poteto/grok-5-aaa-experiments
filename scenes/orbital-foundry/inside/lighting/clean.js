//
//
//
export const CLEAN = {
  clean: 0, //
  calm: 0.35, //
  form: 0.8, //
  tone: 0.6, //
  weldR: 0, //
  lobeVis: 1.5,
  lobeMin: 0.08,
  lobeC: 1, //
  dirK: 0.25, //
  surround: 0, //
  glint: 0, //
  spread: 1, //
  aoN: 6,
  csN: 6,
  occ: 0,
  occR: 3, //
  lampK: 1, //
  iso: 0,
  widen: 0,
  sunSpec: 0, //
  heroSun: 1,
  heroInd: 1,
  restInd: 1,
  restSun: 1, //
  diffuseK: 1,
  restCool: 0,
  surfK: 1,
  planet: 0,
  planetSat: 1, //
};
//
export function planetTint(m, k, sat, now, keep = 1) {
  if (!(k > 0) || !m || !(m.level > 0)) return [1, 1, 1];
  const Y = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2],
    y0 = now ? Y(now) : 0;
  const c = m.mean.map((v, i) => {
    const have = y0 > 0 ? Math.max(0.3, 1 + (now[i] / y0 - 1) * keep) : 1,
      want = Math.max(0.2, 1 + (v / m.level - 1) * sat);
    return Math.min(2, Math.max(0.5, 1 + (want / have - 1) * Math.min(k, 1)));
  });
  const y = Y(c);
  return c.map((v) => v / y);
}
export const NCLEAN = 40;
export const NSLOT = NCLEAN / 4;
export function packClean(F, o, k, f) {
  const c = k.clean > 0 && !f.rig ? 1 : 0,
    d = f.dom || [0, 1, 0],
    h = f.hero || [0, 0, 0];
  F.set(
    [
      c,
      k.calm,
      k.form,
      k.tone,
      0,
      0,
      k.lobeVis,
      k.lobeMin,
      d[0],
      d[1],
      d[2],
      k.dirK,
      k.surround,
      k.spread,
      k.aoN,
      k.csN,
      k.iso,
      k.widen,
      k.sunSpec,
      k.lobeC,
      k.diffuseK,
      0,
      0,
      k.glint,
      k.occ,
      k.occR,
      k.restCool,
      k.surfK,
      k.heroSun,
      k.heroInd,
      k.restInd,
      k.restSun,
      h[0] || 0,
      h[1] || 0,
      h[2] || 0,
      h.length ? 1 : 0,
      ...(k.clean > 0 || f.rig
        ? planetTint(f.sky, k.planet, k.planetSat, f.fieldTone, (c ? k.tone : 1) * (k.indSat ?? 1))
        : [1, 1, 1]),
      1,
    ],
    o,
  );
}

export const CLEAN_COMMON = /* wgsl */ `
fn ltClean() -> bool { return ltF.k6[0].x > 0.5 && !ltRigOn(); }
fn ltK6(i: i32) -> vec4f { return ltF.k6[i]; }
fn ltPlanet() -> vec3f { return select(vec3f(1), ltF.k6[9].rgb, ltF.k6[9].w > 0.5); }
fn ltHero(inst: u32) -> bool { let h = vec3u(ltF.k6[8].xyz); return inst != 0u && any(h == vec3u(inst)); }
`;

export const CLEAN_TRACE = /* wgsl */ `
struct LtField { en: vec3f, er: vec3f, on: f32, orr: f32, rn: vec3f }
//                                                                       
fn ltField(p: vec3f, n: vec3f, r: vec3f) -> LtField {
  var F: LtField; F.en = ltEnvIrr(n) * ltU.g0.x; F.er = ltEnvIrr(r) * ltU.g0.x; F.on = 1.0; F.orr = 1.0;
  for (var j = 1; j >= 0; j--) {
    let L = ltU.pr[j]; if (L.dim.x == 0u) { continue; }
    let e = smoothstep(0.0, min(3.0, 0.2 * f32(L.dim.x)), ltEdge(L, p)); if (e <= 0.0) { continue; }
    if (j == 1) { let L0 = ltU.pr[0]; if (L0.dim.x != 0u && ltEdge(L0, p) > 2.0) { continue; } }
    let g = clamp((p - L.mn.xyz) / L.mn.w - 0.5, vec3f(0), vec3f(L.dim.xyz) - 1.001); let b = vec3u(g); let f = fract(g);
    var A: array<vec3f, 6>; var O: array<f32, 6>; var Q: array<vec2f, 6>; var W: array<f32, 6>;
    for (var k = 0u; k < 8u; k++) {
      let o = vec3u(k & 1u, (k >> 1u) & 1u, (k >> 2u) & 1u); let t = select(1.0 - f, f, o == vec3u(1u)); let c = b + o; let wt = t.x * t.y * t.z;
      let ci = L.dim.w + (c.z * L.dim.y + c.y) * L.dim.x + c.x;
      let c0 = ltCells[ci * 3u]; let c1 = ltCells[ci * 3u + 1u]; let c2 = ltCells[ci * 3u + 2u];
      if (c0.x == 0u && c0.y == 0u && c0.z == 0u) { continue; }
      let o0 = unpack4x8unorm(c2.w); let o1 = unpack4x8unorm(c1.w); let sc = unpack2x16float(c1.z);
      var op = array<f32, 6>(o0.x, o0.y, o0.z, o0.w, o1.y, o1.z);
      for (var i = 0u; i < 6u; i++) {
        let v = ltWord(c0, c1, i); if (v == 0u) { continue; }
        let r4 = unpack4x8unorm(c2[i >> 1u]); let rr = select(r4.xy, r4.zw, (i & 1u) == 1u);
        A[i] += ltUnpack(v) * wt; O[i] += op[i] * wt; Q[i] += rr * rr * sc * wt; W[i] += wt;
      }
    }
    var en = vec4f(0); var er = vec4f(0); var on = 0.0; var orr = 0.0; var rn = vec3f(0);
    for (var a = 0u; a < 3u; a++) {
      var i = a * 2u + select(0u, 1u, n[a] < 0.0); var w = n[a] * n[a];
      if (W[i] > 0.01) { let q = Q[i] / W[i]; let rs = ltU.grpC[0].rgb * q.x + ltU.grpC[1].rgb * q.y; en += vec4f(A[i] / W[i], 1) * w; rn += rs * w; on += O[i] / W[i] * w; }
      i = a * 2u + select(0u, 1u, r[a] < 0.0); w = r[a] * r[a];
      if (W[i] > 0.01) { let q = Q[i] / W[i]; er += vec4f(A[i] / W[i] + ltU.grpC[0].rgb * q.x + ltU.grpC[1].rgb * q.y, 1) * w; orr += O[i] / W[i] * w; }
    }
    if (en.w > 0.05) { F.en = mix(F.en, en.rgb / en.w, e); F.on = mix(F.on, on / en.w, e); F.rn = mix(F.rn, rn / en.w, e); }
    if (er.w > 0.05) { F.er = mix(F.er, er.rgb / er.w, e); F.orr = mix(F.orr, orr / er.w, e); }
  }
  return F;
}
`;

//
//
//
const CLOSE_BASE = {
  respMelt: 0.45,
  spill: 0.3,
  meltFall: 1.8,
  liveMetal: 0.24,
  aoN: 4,
  csN: 4,
  meltK: 1.6,
  wrap: 0.15,
  bypass: 0.12,
  cap: 12,
  weldR: 11,
  weldFall: 0,
  weldK: 2.0,
  respWeld: 0.25,
};
const SOFT = { tone: 0.9, calm: 0.15, dirK: 0.1, form: 0.5, lampK: 1, shape: 0.2 };
export const CLOSES = {
  //
  plain: {
    ...SOFT,
    lit: {
      shape: 0,
      calm: 0.5,
      tone: 0.5,
      dirK: 0.15,
      form: 0.6,
      lampK: 1.5,
      sharp: 6,
      ind: 0.95,
      contrast: 1.05,
      occ: 0.7,
      ex: 1.03,
    },
  },
  //
  sun: {
    ...SOFT,
    lit: {
      shape: 0,
      calm: 0.5,
      tone: 0.5,
      dirK: 0.2,
      form: 0.8,
      lampK: 1.8,
      sharp: 6,
      ind: 1.0,
      contrast: 1.12,
      occ: 0.9,
      occR: 3.5,
      ao: 2.0,
      surround: 0.2,
      glint: 1.0,
      sunSpec: 0.5,
      specSky: 1.7,
      specBounce: 1.0,
      warm: 0.08,
      rake: 0.45,
      cool: 0.15,
      ex: 1.05,
    },
    gradeLit: { contrast: 1.24, saturation: 1.15, split: 0.9, toe: 0.2 },
  },
  //
  orbit: {
    ...SOFT,
    lit: {
      shape: 0,
      calm: 0.5,
      tone: 0.65,
      dirK: 0.2,
      form: 0.8,
      sunGain: 1.5,
      planet: 0.85,
      weldK: 5,
      weldR: 13,
      iso: 0.3,
      lampK: 1.3,
      sharp: 6,
      ind: 0.7,
      contrast: 1.3,
      occ: 1.0,
      occR: 3.5,
      ao: 1.8,
      surround: 0.08,
      glint: 0.6,
      sunSpec: 0,
      specSky: 1.4,
      specBounce: 1.0,
      warm: 0.04,
      rake: 0.4,
      cool: 0,
      ex: 1.0,
    },
    gradeLit: { contrast: 1.24, saturation: 1.2, split: 0.2, toe: 0.25, bright: 0.6 },
    owns: ['ind', 'warm', 'rake', 'ao'],
  },
  //
  stage: {
    ...SOFT,
    lit: {
      shape: 0,
      calm: 0.6,
      tone: 0.45,
      dirK: 0.25,
      form: 0.9,
      iso: 0.4,
      sunGain: 1.12,
      lampK: 2.2,
      sharp: 6,
      ind: 0.8,
      contrast: 1.25,
      occ: 1.25,
      occR: 4.5,
      ao: 2.0,
      surround: 0.35,
      glint: 2.2,
      sunSpec: 1.1,
      specSky: 1.9,
      lobeVis: 1.6,
      specBounce: 1.3,
      diffuseK: 0.85,
      warm: 0.04,
      rake: 0.3,
      cool: 0.2,
      heroSun: 1.1,
      heroInd: 1.2,
      restInd: 0.85,
      restSun: 0.85,
      restCool: 0.05,
      ex: 1.0,
    },
    gradeLit: { contrast: 1.28, saturation: 1.12, split: 0.8, toe: 0.15 },
    owns: ['ind', 'warm', 'rake'],
  },
};

//
//
export function closeShot(s, ctx, fwd, meter, field) {
  const c = s.info.camera,
    sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    len = (a) => Math.hypot(a[0], a[1], a[2]),
    nm = (a) => {
      const l = len(a) || 1;
      return a.map((v) => v / l);
    };
  const up = nm(c.up || [0, 1, 0]),
    x = Math.min(1, Math.max(0, ((meter.open || 0) - 0.15) / 0.3));
  //
  const dom = field && field.aniso > 0.05 ? nm(field.dir) : nm([0, 1, 2].map((i) => up[i] * 0.75 + s.dir[i] * 0.6));
  const scene = ctx.scene,
    R = s.area.radius,
    cands = [];
  for (const [ix, I] of (scene.instances || []).entries()) {
    if (!I.moving || I.anchored || I.still || !I.bounds || !scene.poseAt || !scene.visibleAt) continue;
    const r = len(sub(I.bounds.max, I.bounds.min)) / 2;
    if (r < R * 0.15 || r > R * 1.2) continue;
    try {
      if (!scene.visibleAt(I.id, s.t)) continue;
      const m = scene.poseAt(I.id, s.t),
        d = len(sub([m[12], m[13], m[14]], s.focus.center));
      if (d < Math.max(R, 30) * 0.6) cands.push({ i: (I.index ?? ix) + 1, d });
    } catch (e) {
      /* skip */
    }
  }
  return {
    tone: field?.tone,
    dom,
    lit: x * x * (3 - 2 * x),
    hero: cands
      .sort((a, b) => a.d - b.d)
      .slice(0, 3)
      .map((q) => q.i),
  };
}

const DEF = {
  ind: 1.15,
  contrast: 0.8,
  rake: 0.25,
  specSky: 1.5,
  warm: 0,
  cool: 0.1,
  sunGain: 1,
  ex: 1,
  shape: 0.4,
  ao: 1.6,
  sharp: 4,
  specBounce: 1.2,
};
export function closeLook(S, look) {
  const o = look.close || {};
  if (S.memo?.o === o) return S.memo.v;
  const P = CLOSES[o.style || 'sun'] || {},
    v = { ...CLOSE_BASE, ...P, clean: 1 };
  delete v.lit;
  delete v.gradeLit;
  if (S.lit < 0.5) delete v.owns;
  for (const [k, t] of Object.entries(P.lit || {})) {
    const b = v[k] ?? look[k] ?? CLEAN[k] ?? DEF[k] ?? t;
    v[k] = b + (t - b) * S.lit;
  }
  if (P.gradeLit && S.lit > 0) {
    v.grade = { ...v.grade };
    for (const [k, t] of Object.entries(P.gradeLit)) {
      const b = v.grade[k] ?? look.grade?.[k] ?? t;
      v.grade[k] = b + (t - b) * S.lit;
    }
  }
  Object.assign(v, o);
  S.memo = { o, v };
  return v;
}

//
export function fieldAxis(words) {
  const un = (v) => [v & 511, (v >> 9) & 511, (v >> 18) & 511].map((q) => q * 2 ** ((v >>> 27) - 24));
  const A = [0, 0, 0, 0, 0, 0],
    T = [0, 0, 0];
  let n = 0;
  for (let o = 0; o < words.length; o += 12) {
    if (!words[o] && !words[o + 1]) continue;
    n++;
    for (let i = 0; i < 6; i++)
      if (words[o + i]) {
        const c = un(words[o + i]);
        T[0] += c[0];
        T[1] += c[1];
        T[2] += c[2];
        A[i] += 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      }
  }
  const d = [A[0] - A[1], A[2] - A[3], A[4] - A[5]],
    l = Math.hypot(...d),
    m = A.reduce((a, b) => a + b, 0) / 6;
  return m > 0 ? { tone: T, dir: d.map((v) => v / (l || 1)), mean: m / n, aniso: l / (2 * m) } : null;
}

//
export const MELT_NEAR = { soft: 2, pool: 1, reach: 40, poolReach: 14, poolStop: 1.6 };
//
export function nearMelt(l, T = MELT_NEAR, width = 0) {
  if (!l.fx || l.kind !== 'melt' || !T) return l;
  const r0 = Math.max(l.r0, 0.5),
    line = !!l.end,
    r = line && width > 0 ? Math.max(0.5, Math.min(r0, Math.max(width, r0 * 0.4))) : r0;
  return {
    ...l,
    radius: Math.max(r, Math.min(l.radius, r * (line ? T.soft : T.pool))),
    range: Math.min(l.range, r * (line ? T.reach : T.poolReach)),
    stop: line ? l.stop : Math.min(l.stop, r * T.poolStop),
    spillR: l.spillR || r * (line ? 3 : 2),
  };
}
