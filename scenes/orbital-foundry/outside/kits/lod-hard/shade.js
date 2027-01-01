//
//
//
const KEY = 'fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {';
const f = (v) => (+v).toFixed(5);

//
//
const MARK = -731.5;
const b8 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
/*                                                                                                     */
export const satinRough = (r, k = 1) => {
  if (!(k > 0)) return r;
  const e = Math.max(0, k - 1),
    to = Math.max(r, Math.min(0.62 + 0.14 * e, 0.37 + 0.16 * e + 0.4 * r));
  return r + (to - r) * Math.min(1, k);
};
const done = new WeakSet();
//
export const gearOwned = (p) =>
  !!p?.user && (p.user[0] >>> 0) >>> 24 === 47 && !!p.extra && Math.abs(p.extra[3] - 417) < 0.5;

/*                                                                            */
function isMetal(p) {
  if (!p?.user || p.shipSkin || !p.extra || p.extra.length < 4 || gearOwned(p)) return false;
  const u = p.user[0] >>> 0,
    g = u >>> 24;
  if (g === 61) {
    const k = u & 15;
    return (k === 3 || k === 9) && !p.extra[2];
  }
  if (g === 47) {
    const k = u & 63;
    return (k === 3 || k === 10 || k === 12) && ((u >>> 6) & 63) / 63 > 0.25 && !p.extra[2];
  }
  if (g === 23) {
    const k = u & 15,
      mode = (u >>> 22) & 3; //
    return (
      ((u >>> 4) & 63) / 63 > 0.25 &&
      p.extra[2] === 1 &&
      (k === 0 || k === 4 || k === 6 || k === 9 || (k === 14 && mode === 0) || (k === 15 && mode === 3))
    );
  }
  return false;
}
/*                                                                                                     */
export const SHIP_OWNS = true; //
export function shipOwnsSatin(C, from) {
  if (SHIP_OWNS) return true;
  const n = /(?:^|\/)ship\/drop-(\d+)/.exec(String(from || ''));
  if (n && +n[1] >= 9) return true;
  const named = (o) => !!o && typeof o === 'object' && Object.keys(o).some((k) => /satin|duller/i.test(k));
  const M = C.mods?.ship;
  if (named(M && { ...M }) || named(M?.default) || named(C.built?.ship)) return true;
  //
  for (const it of C.items)
    for (const m of [].concat(it.model || [])) {
      if (!m?.parts) continue;
      let any = false;
      for (const p of m.parts) {
        if (!p?.user || !p.extra || (p.user[0] >>> 0) >>> 24 !== 23) continue;
        any = true;
        if (p.extra[2] !== 1 && p.extra[2] !== MARK) return true;
      }
      if (any && (named(m.meta) || named(m))) return true;
    }
  try {
    const w = String(globalThis.__forgeSurf?.wgsl || ''),
      a = w.indexOf('fn ssh_eval(');
    if (a >= 0) {
      const b = w.indexOf('\n}\n', a);
      if (/extra\.(z|b|\w*[zb]\w*)\b|extra\[2\]/.test(w.slice(a, b < 0 ? undefined : b))) return true;
    }
  } catch {}
  return false;
}
/*                                                                                           */
export function satin(model, k = 1, ship = true) {
  if (!model?.parts || !(k > 0)) return 0;
  let n = 0;
  for (const p of model.parts) {
    if (!p || done.has(p) || !isMetal(p) || (!ship && (p.user[0] >>> 0) >>> 24 === 23)) continue;
    const c = p.user[1] >>> 0,
      r = (c >>> 24) / 255;
    p.user = [p.user[0], ((c & 0xffffff) | (b8(satinRough(r, k)) << 24)) >>> 0];
    p.extra = [p.extra[0], p.extra[1], MARK, p.extra[3]];
    if (p.fxSurface && typeof p.fxSurface === 'object' && typeof p.fxSurface.rough === 'number')
      p.fxSurface = { ...p.fxSurface, rough: satinRough(p.fxSurface.rough, k) };
    done.add(p);
    n++;
  }
  return n;
}

//
//
//
export const MAP_E = [60, 68],
  MID = 0.78;
const MAPS = (globalThis[Symbol.for('lodhard.maps')] ||= { on: false });
//
const slot = (k, z, y, x) => {
  const r = {};
  const put = (n, vr, b) => {
    r[n] = [...b, vr];
  };
  if (z) put('cush+z', 0, [-0.35, -0.25, 0.35, 0.25, ...z]);
  put('cush+y', 2, [-0.35, -0.21, 0.35, -0.09, ...y]);
  put('cloth+y', 10, [-0.35, -0.09, 0.35, 0.16, y[0], y[1] + Math.ceil(0.12 * k) + 8]);
  put('cush+x', 1, [-0.21, -0.25, -0.09, 0.25, ...x]);
  put('cloth+x', 9, [-0.09, -0.25, 0.16, 0.25, x[0] + Math.ceil(0.12 * k) + 8, x[1]]);
  return { k, r };
};
export const SLOTS = [slot(760, [4, 4], [4, 394], [546, 4]), slot(440, null, [4, 700], [330, 700])];
const PAINT = [
  [
    'let seed = f32(pa & 255u) * 0.731;',
    'let seed = f32(pa & 255u) * 0.731;\n  let lhd_d = i.edge > 56.0 && i.edge < 72.0 && kind == 10u; let lhd_k = i.edge > 83.0 && i.edge < 93.0;\n  var lhd_sh = 0.0; var lhd_oc = 1.0; var lhd_p = 1.0; LHD_FADE',
    1,
  ],
  ['sl = cb.xy * mk_fin[4].d.w * 0.3;', 'sl = cb.xy * mk_fin[4].d.w * 0.3 * mix(LHD_BASE, 1.0, lhd_p);'],
  [
    'sl += vec2f(cos(uv.x / wp * 3.14159), cos(uv.y / wp * 3.14159)) * 0.1 * kw;',
    'let lhd_w = kw * mix(0.4, 1.0, lhd_p); sl += vec2f(cos(uv.x / wp * 3.14159), cos(uv.y / wp * 3.14159)) * 0.1 * lhd_w;',
  ],
  [
    'c *= 1.0 + sin(uv.x / wp * 3.14159) * sin(uv.y / wp * 3.14159) * 0.04 * kw;',
    'c *= 1.0 + sin(uv.x / wp * 3.14159) * sin(uv.y / wp * 3.14159) * 0.04 * lhd_w;',
  ],
  //
  [
    'let st = max(mk_line(d - 0.045, 0.0014, f), mk_line(d - 0.053, 0.0014, f))',
    'let lhd_h = d + (1.0 - lhd_p) * select(LHD_HEM, LHD_HEMS, side); let st = max(mk_line(lhd_h - 0.045, 0.0014, f), mk_line(lhd_h - 0.053, 0.0014, f))',
  ],
  ['abs(d - 0.049)', 'abs(lhd_h - 0.049)'],
  ['(1.0 + select(1.2 * sq, 0.0, cover));', '(1.0 + select(1.2 * sq, 0.0, cover)) * lhd_p;'],
  [
    'cav *= 1.0 - 0.3 * (1.0 - mk_ss(0.0, 0.035, d));',
    'cav *= 1.0 - 0.3 * (1.0 - mk_ss(0.0, 0.035, d));\n    if (lhd_d) { LHD_MAP }',
    1,
  ],
  [
    'sl.y -= sign(uv.y) * mk_ss(0.7, 1.0, ed) * 0.5;',
    'sl.y -= sign(uv.y) * mk_ss(0.7, 1.0, ed) * 0.5 * select(1.0, 0.0, lhd_k);',
  ],
  ['c *= 1.0 - 0.25 * mk_ss(0.82, 1.0, ed);', 'c *= 1.0 - 0.25 * mk_ss(0.82, 1.0, ed) * select(1.0, 0.0, lhd_k);'],
  [
    's.albedo = clamp(c, vec3f(0.0), vec3f(0.95));',
    'if (lhd_k) { let m = saturate((i.edge - 84.0) / 8.0); c *= 1.0 - 0.35 * m; lhd_sh = m * 0.5; }\n  s.albedo = clamp(c, vec3f(0.0), vec3f(0.95));',
    1,
  ],
  ['o.occl = cav * i.ao; o.selfShadow = 0.0;', 'o.occl = cav * i.ao * lhd_oc; o.selfShadow = lhd_sh;', 1],
];
function mapCode(o) {
  const g = (v) => (+v).toFixed(6);
  const pick = (S) =>
    Object.values(S.r)
      .map(
        ([u0, v0, u1, v1, x, y, vr]) =>
          `if (vr == ${vr}u) { lo = vec2f(${g((x - u0 * S.k) / 1024)}, ${g((y - v0 * S.k) / 1024)}); lc = vec4f(${g(u0)}, ${g(v0)}, ${g(u1)}, ${g(v1)}); }`,
      )
      .join('\n        ') + `\n        ls = ${g(S.k / 1024)};`;
  return `
      //                                         
      var lo = vec2f(0.0); var lc = vec4f(0.0); var ls = 0.0;
      if (i.edge < 64.0) { ${pick(SLOTS[0])} } else { ${pick(SLOTS[1])} }
      let lm = tx_sample(TX_lodhard_form, clamp(uv, lc.xy, lc.zw) * ls + lo, gx * ls, gy * ls);
      let lk = 1.0 - lhd_p;
      sl += (lm.xy * 2.0 - 1.0) * ${f(o.slope ?? 1.6)} * lk;
      //                                                                                                         
      //                                          
      let lup = mix(1.0, ${f(1 / MID)}, lk);
      c *= lup * mix(1.0, ${f(o.tone ?? 1)}, lk) * mix(1.0, lm.w, ${f(o.cav ?? 0.25)} * lk);
      lhd_sh = (1.0 - lm.z) * lk;
      lhd_oc = mix(1.0, lm.w, lk) / lup;`;
}
export function fadePaint(src, o = MAPS.o || {}) {
  const a = src.indexOf('fn osf_eval(');
  if (a < 0 || src.includes('lhd_sh')) return src;
  const end = src.indexOf('\n}\n', a);
  if (end < 0) return src;
  let body = src.slice(a, end);
  //
  const fade = MAPS.on
    ? `if (lhd_d) { lhd_p = smoothstep(${f(o.fade0 ?? 0.006)}, ${f(o.fade1 ?? 0.012)}, f * (OF.res.y / 1080.0)); }`
    : '';
  for (const [from, to, must] of PAINT) {
    if (body.split(from).length !== 2) {
      if (must) return src;
      continue;
    }
    body = body.replace(from, () =>
      to
        .replace('LHD_MAP', MAPS.on ? mapCode(o) : '')
        .replace('LHD_FADE', fade)
        .replace('LHD_BASE', f(o.base ?? 0.4))
        .replace('LHD_HEMS', f(o.hemSide ?? 0.018))
        .replace('LHD_HEM', f(o.hem ?? 0.018)),
    );
  }
  return src.slice(0, a) + body + src.slice(end);
}
/*                                       */
export const canMap = () => !!globalThis.__forgeSurf?.osoft && !!globalThis.__forgeSurf?.hook;
export function installPaint(o = {}) {
  const FS = globalThis.__forgeSurf;
  if (!FS?.hook) return false;
  if (o.map) {
    MAPS.on = true;
    MAPS.o = o;
  }
  if (FS.lodhardPaint) return true;
  const desc = Object.getOwnPropertyDescriptor(FS, 'wgsl');
  if (!desc || desc.configurable === false) return false;
  FS.lodhardPaint = true;
  let cur = desc.get ? null : desc.value,
    last,
    done,
    was;
  const read = () => (desc.get ? desc.get.call(FS) : cur);
  Object.defineProperty(FS, 'wgsl', {
    configurable: true,
    enumerable: true,
    get: () => {
      const w = read();
      if (typeof w !== 'string') return w;
      if (w !== last || was !== MAPS.on) {
        last = w;
        was = MAPS.on;
        done = fadePaint(w);
      }
      return done;
    },
    set: (v) => {
      if (v === done) v = last;
      if (desc.set) desc.set.call(FS, v);
      else cur = v;
    },
  });
  return true;
}

export function installShade(o = {}) {
  const FS = globalThis.__forgeSurf;
  if (!FS?.hook || FS.lodhard) return false;
  const k = o.satin ?? 1,
    floor = satinRough(0.3, k) - 0.06,
    e = Math.min(1.5, Math.max(0, k - 1)),
    metal = o.metal ?? Math.max(0.85, 1 - 0.05 * Math.min(k, 1) - 0.05 * e),
    tone = o.tone ?? 1 - 0.1 * Math.min(k, 1),
    dim = o.tone != null ? 0 : 0.2 * Math.min(e, 1.25);
  const code = `
fn lhd_next(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {`;
  const body = `${KEY}
  var o = lhd_base(i, V, x);
  if (x.extra.z < ${f(MARK + 0.25)} && x.extra.z > ${f(MARK - 0.25)}) {
    //                                                                                                                           
    let w = smoothstep(0.15, 0.5, o.s.metal);
    let lhd_l = max(o.s.albedo.r, max(o.s.albedo.g, o.s.albedo.b));
    o.s.albedo *= mix(1.0, ${f(tone)}, w * smoothstep(0.15, 0.5, lhd_l));${
      dim > 0
        ? `
    //                                                                    
    o.s.albedo *= 1.0 - ${f(dim)} * w * smoothstep(0.1, 0.4, lhd_l);`
        : ''
    }
    o.s.rough = mix(o.s.rough, max(o.s.rough, ${f(floor)}), w);
    //                                                                                
    if ((x.user.x >> 24u) != 23u) { o.s.aniso *= ${f(o.aniso ?? Math.max(0, 0.5 - 0.5 * e))}; }
    o.s.metal = min(o.s.metal, ${f(metal)});
    o.s.coat *= 0.5; o.s.coatRough = max(o.s.coatRough, 0.4);
  }
  return o;
}
fn lhd_base(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  let lhd_g = x.user.x >> 24u;
  if (lhd_g == 97u) {
    var c: MkOut; var s = mk_default_surf(i.ng); s.albedo = vec3f(0.3); s.rough = 0.75; s.metal = 0.0; s.sheen = 0.0;
    c.s = s; c.emit = vec3f(0.0); c.occl = i.ao; c.selfShadow = 0.0; return c;
  }
  // lhd_next is called from this one place only: each call site inlines the whole material shader again
  let lhd_m = lhd_g == 47u && i.edge > 70.0 && i.edge < 90.0;
  var j = i; var y = x;
  if (lhd_m) {
    //                                                      
    j.edge = 0.02;
    //                                                                          
    if ((x.user.x & 63u) == 10u) { y.user.x = (x.user.x & 0xFC03FFC0u) | 3u; }
  }
  var o = lhd_next(j, V, y);
  if (lhd_m) {
    let cv = saturate((i.edge - 80.0) * 0.5);
    o.s.albedo *= 1.0 - ${f(o.mill ?? 0.4)} * cv; o.s.rough = min(1.0, o.s.rough + 0.1 * cv); o.occl *= 1.0 - 0.3 * cv;
    return o;
  }
  if (lhd_g == 61u && i.edge > 8.0 && i.edge < 32.0) {
    //                                                             
    let sh = clamp((i.edge - 20.0) / 8.0, -1.0, 1.0);
    o.selfShadow = max(o.selfShadow, max(sh, 0.0) * ${f(o.shade ?? 0.45)});
    o.s.albedo *= (1.0 + ${f(o.lift ?? 0.04)}) * (1.0 - ${f(o.cloth ?? 0.45)} * sh);
    o.occl = saturate(o.occl * (1.0 - 0.5 * max(sh, 0.0)));
    o.s.n = normalize(mix(o.s.n, i.ng, 0.6));
  } else if (lhd_g == 61u && i.edge < 50.0) {
    let sh = saturate(i.edge); let kind = x.user.x & 15u;
    o.selfShadow = max(o.selfShadow, sh * ${f(o.shadow ?? 0.6)});
    o.s.albedo *= (1.0 + ${f(o.lift ?? 0.04)}) * (1.0 - ${f(o.dark ?? 0.3)} * sh);
    if (kind == 10u) { o.s.n = normalize(mix(o.s.n, i.ng, 0.45)); }
  }
  return o;
}${code}`;
  const h = FS.hook;
  FS.hook = (src) => {
    const r = h.call(FS, src);
    return r.includes(KEY) && !r.includes('lhd_next') ? r.replace(KEY, () => body) : r;
  };
  FS.lodhard = true;
  return true;
}
export const clay = (p) => ({
  ...p,
  user: [(97 << 24) >>> 0, 0],
  extra: [0, 0, 0, 0],
  fxSurface: false,
  emit: [0, 0, 0],
  tint: [1, 1, 1],
});
