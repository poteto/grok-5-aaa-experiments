//
//
//
//
const KEY = 'fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {';
const f = (v) => (+v).toFixed(4);
export const MARK = 0x80; //
export const ST = (globalThis.__lodBagShade ||= { on: false });

export const can = (p) => !!p?.user && (p.user[0] >>> 0) >>> 24 === 61 && (p.user[0] & 15) === 11;
export function mark(p) {
  if (!can(p)) return false;
  p.user = [(p.user[0] | MARK) >>> 0, p.user[1]];
  return true;
}

//
function code(c) {
  return `${KEY}
  var lbg_i = i; var lbg_x = x;
  let lbg_on = (x.user.x >> 24u) == 61u && (x.user.x & 143u) == 139u;
  var lbg_k = 0.0; var lbg_s = 0.0; var lbg_sq = 0.0;
  if (lbg_on) {
    lbg_x.user.x = x.user.x & 0xFFFFFF7Fu;
    if (i.ao < 0.86) {
      //                                                                                                      
      //                                                                                                          
      let lbg_r = OF.res.y / 1080.0;
      let la = length(i.dpx) * lbg_r; let lb = length(i.dpy) * lbg_r;
      let fp = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 2e-4, 5.0);
      lbg_k = 1.0 - smoothstep(${f(c.fade0)}, ${f(c.fade1)}, fp);
      lbg_sq = clamp(x.kelvin / 400.0, 0.0, 1.0);
      lbg_s = (clamp((i.ao - 0.1) / 0.7, 0.0, 1.0) * 1.5 - 0.5) * lbg_k * mix(${f(c.rest)}, 1.0, smoothstep(0.0, 0.8, lbg_sq));
      lbg_i.ao = 1.0;
      lbg_x.extra.z = x.extra.z * mix(1.0, ${f(c.paint)}, lbg_k);
      lbg_x.kelvin = x.kelvin * mix(1.0, ${f(c.squeeze)}, lbg_k);
    }
  }
  var o = lbg_next(lbg_i, V, lbg_x);
  if (lbg_k > 0.0) {
    let dk = saturate(lbg_s);
    o.selfShadow = max(o.selfShadow, ${f(c.shadow)} * saturate((lbg_s - 0.1) / 0.5));
    o.occl = saturate(o.occl * (1.0 - ${f(c.occl)} * dk));
    o.s.cavity = saturate(o.s.cavity * (1.0 - 0.5 * dk));
    o.s.albedo = min(o.s.albedo * (${f(c.lift)} * (1.0 - ${f(c.tint)} * lbg_s)), vec3f(0.97));
    ${
      c.grips
        ? `if ((lbg_x.user.x & 112u) == 0u) {
      //                                           
      let h0 = 1.0 - smoothstep(0.05, 0.3, length((i.uv - vec2f(${c.grips[0].map(f).join(', ')})) * vec2f(0.85, 0.9)));
      let h1 = 1.0 - smoothstep(0.05, 0.3, length((i.uv - vec2f(${c.grips[1].map(f).join(', ')})) * vec2f(0.85, 0.9)));
      o.occl *= 1.0 - 0.28 * lbg_k * saturate(lbg_sq * 1.4) * max(h0, h1);
    }`
        : ''
    }
    ${c.clay ? 'o.s.albedo = vec3f(0.5); o.s.n = i.ng; o.s.rough = 0.8; o.s.sheen = 0.0;' : ''}
  }
  return o;
}
`;
}

export function install(o = {}) {
  if (ST.on) return true;
  const FS = globalThis.__forgeSurf;
  if (!FS?.hook) return false;
  const c = {
    fade0: 0.004,
    fade1: 0.009,
    rest: 0.55,
    paint: 0.15,
    squeeze: 0.0,
    shadow: 0.3,
    occl: 0.45,
    tint: 0.36,
    lift: 0.93,
    ...o,
  };
  const h = FS.hook,
    body = code(c);
  FS.hook = (src) => {
    const s = h.call(FS, src);
    if (!s.includes(KEY) || s.includes('lbg_next')) return s;
    ST.hooked = true;
    return s.replace(KEY, () => `${body}fn lbg_next(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {`);
  };
  ST.on = true;
  return true;
}
