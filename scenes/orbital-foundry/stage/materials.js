//
//
//
//
//
//
//
//
//
//

//
const MEAN = {
  'paint-white': [0.64, 0.61, 0.55],
  'paint-grey': [0.22, 0.22, 0.23],
  'paint-safety': [0.53, 0.27, 0.06],
  'paint-black': [0.04, 0.04, 0.04],
  'mli-cloth': [0.67, 0.64, 0.56],
  'mli-gold': [0.89, 0.53, 0.16],
  'mli-silver': [0.77, 0.77, 0.79],
  anodised: [0.45, 0.47, 0.51],
  'anodised-gold': [0.85, 0.58, 0.24],
  brushed: [0.83, 0.84, 0.84],
  steel: [0.24, 0.25, 0.27],
  'furnace-alloy': [0.6, 0.55, 0.49],
  slag: [0.03, 0.02, 0.02],
  carbon: [0.06, 0.06, 0.06],
  radiator: [0.74, 0.73, 0.71],
  solar: [0.04, 0.04, 0.07],
};
export const FINISHES = Object.keys(MEAN);
export const ROLES = ['window', 'lamp', 'glass', 'melt', 'weld'];
//
//
//
export const ZONES = ['auto', 'plain', 'armour', 'insulated', 'service', 'thermal', 'refit', 'cargo', 'engine', 'bare'];
const ZONE_ALIAS = { armor: 2, insulation: 3, refurbished: 6, hot: 8 };
//
function zoneFinish(zone, f) {
  if (zone == null) return f;
  const L = FINISHES.indexOf(f),
    k = String(zone).toLowerCase(),
    z = typeof zone === 'number' ? zone & 15 : (ZONE_ALIAS[k] ?? ZONES.indexOf(k));
  if (L >= 12 || (L >= 4 && L <= 6)) return f;
  const bare = L >= 7;
  return FINISHES[z === 3 ? 4 : z === 4 ? (bare ? 1 : 10) : z === 5 ? 14 : z === 8 ? 11 : z === 9 && !bare ? 7 : L];
}

const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const vec = (c) => (typeof c === 'number' ? [c, c, c] : [+c[0], +c[1], +c[2]]);

//
function rgb(c) {
  if (typeof c === 'string') {
    let h = c.replace('#', '');
    if (h.length === 3) h = [...h].map((x) => x + x).join('');
    const n = parseInt(h, 16);
    if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`material: bad colour ${c}`);
    return [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
  }
  return vec(c);
}

//
function paintFor(c) {
  const mx = Math.max(...c),
    mn = Math.min(...c);
  if (c[0] >= c[1] && c[1] >= c[2] && c[0] > 0.25 && c[0] > 2.5 * c[2] && c[1] > 0.25 * c[0]) return 'paint-safety';
  if (mx < 0.09) return 'paint-black';
  if (mx < 0.36 && mx - mn < 0.5 * mx) return 'paint-grey';
  return 'paint-white';
}
const tintFor = (finish, c) => c.map((v, i) => r3(clamp(v / MEAN[finish][i], 0.02, 6)));

function M(finish, o = {}) {
  const { color, ...rest } = o;
  return Object.freeze({
    finish,
    finishId: FINISHES.indexOf(finish),
    tint: color ? tintFor(finish, color) : [1, 1, 1],
    role: null,
    emit: [0, 0, 0],
    age: 0.3,
    contact: 0.1,
    ...rest,
  });
}

export const MATERIALS = Object.freeze({
  hull: M('paint-white', { color: [0.46, 0.46, 0.44], age: 0.35, zone: 'plain' }), //
  hullDark: M('paint-grey', { color: [0.1, 0.105, 0.11], age: 0.35, zone: 'plain' }), //
  paintWhite: M('paint-white', { color: [0.66, 0.65, 0.62], age: 0.2 }),
  paintGrey: M('paint-grey', { color: [0.22, 0.225, 0.23] }),
  paintOrange: M('paint-safety', { color: [0.56, 0.12, 0.015], contact: 0.3 }), //
  paintYellow: M('paint-safety', { color: [0.6, 0.4, 0.015], contact: 0.3 }),
  steel: M('steel', { color: [0.3, 0.31, 0.33], age: 0.4, contact: 0.3 }), //
  aluminium: M('brushed', { color: [0.78, 0.79, 0.8], age: 0.2, contact: 0.15 }), //
  titanium: M('anodised', { color: [0.5, 0.48, 0.46], contact: 0.2 }), //
  alloy: M('furnace-alloy', { color: [0.46, 0.41, 0.37], age: 0.6 }), //
  blanket: M('mli-cloth', { color: [0.66, 0.64, 0.59], contact: 0.05 }), //
  goldFoil: M('mli-gold', { age: 0.2, contact: 0 }),
  silverFoil: M('mli-silver', { age: 0.2, contact: 0 }),
  radiator: M('radiator', { age: 0.2, contact: 0 }),
  solar: M('solar', { age: 0.2, contact: 0 }),
  carbon: M('carbon', { age: 0.2 }), //
  dark: M('paint-black', { age: 0.3 }), //
  glass: M('paint-black', { role: 'glass', age: 0, contact: 0 }),
  window: M('paint-black', { role: 'window', emit: [1.0, 0.7, 0.42], age: 0, contact: 0 }),
  lamp: M('paint-white', { role: 'lamp', emit: [6, 5.5, 4.8], age: 0, contact: 0 }),
});

//
const MORE = {
  paintRed: M('paint-white', { color: [0.3, 0.025, 0.018], contact: 0.2 }),
  paintOchre: M('paint-safety', { color: [0.42, 0.21, 0.03], age: 0.4, contact: 0.5 }),
  isogrid: M('anodised', { color: [0.56, 0.57, 0.58], age: 0.2, contact: 0.15 }),
};
//
const KS = {
  kOrtho: ['anodised', [0.56, 0.57, 0.58]],
  kTank: ['paint-white', [0.52, 0.515, 0.5]],
  kRadHot: ['carbon', [0.11, 0.11, 0.118]],
  kPipe: ['brushed', [0.64, 0.65, 0.67]],
  kCopper: ['furnace-alloy', [0.8, 0.5, 0.33]],
  kStringer: ['paint-grey', [0.3, 0.305, 0.31]],
  kPlain: ['paint-white', [0.52, 0.515, 0.5]],
  kSteel: ['steel', [0.34, 0.345, 0.355]],
  kHeavy: ['paint-grey', [0.2, 0.21, 0.22]],
  kHot: ['furnace-alloy', [0.36, 0.32, 0.29]],
  kPrimer: ['paint-grey', [0.3, 0.31, 0.17]],
  kGun: ['anodised', [0.24, 0.245, 0.255]],
  kShieldM: ['anodised', [0.32, 0.31, 0.3]],
};
for (const k in KS) MORE[k] = M(KS[k][0], { color: KS[k][1], age: 0.2 });

export const MATERIAL_ALIASES = Object.freeze({
  //
  kWhite: 'paintWhite',
  kGrey: 'paintGrey',
  kDark: 'dark',
  kAlloy: 'aluminium',
  kIso: 'isogrid',
  kFoil: 'goldFoil',
  kSilver: 'silverFoil',
  kCloth: 'blanket',
  kRad: 'radiator',
  kSolar: 'solar',
  kCarbon: 'carbon',
  kNozzle: 'alloy',
  kHandle: 'paintOchre',
  kRed: 'paintRed',
  kLamp: 'lamp',
  paint: 'paintGrey',
  white: 'paintWhite',
  grey: 'paintGrey',
  gray: 'paintGrey',
  paintGray: 'paintGrey',
  orange: 'paintOrange',
  yellow: 'paintYellow',
  red: 'paintRed',
  ochre: 'paintOchre',
  black: 'dark',
  paintBlack: 'dark',
  aluminum: 'aluminium',
  alu: 'aluminium',
  metal: 'aluminium',
  cloth: 'blanket',
  mli: 'blanket',
  foil: 'goldFoil',
  gold: 'goldFoil',
  silver: 'silverFoil',
  nozzle: 'alloy',
  composite: 'carbon',
  rubber: 'dark',
  hullLight: 'hull',
  light: 'lamp',
  glazing: 'glass',
});
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function find(name) {
  if (name == null) return MATERIALS.paintGrey;
  if (typeof name === 'number') return FINISHES[name] ? M(FINISHES[name]) : null;
  if (typeof name !== 'string') return null;
  const k = own(MATERIAL_ALIASES, name) ? MATERIAL_ALIASES[name] : name;
  if (own(MATERIALS, k)) return MATERIALS[k];
  if (own(MORE, k)) return MORE[k];
  if (own(MEAN, k)) return M(k);
  if (ROLES.includes(k)) return M('furnace-alloy', { role: k, age: 0, contact: 0 });
  const w = /^k[A-Z]/.test(name) && name.match(/k|[A-Z][a-z]*/g); //
  for (let n = w ? w.length : 0; n >= 2; n--) {
    const s = w.slice(0, n).join('');
    if (s !== name) {
      const f = find(s);
      if (f) return f;
    }
  }
  return null;
}
/*                                          */
export const hasMaterial = (name) => name != null && !!find(name);
function lookup(name) {
  const m = find(name);
  if (!m) throw new Error(`material: unknown name "${name}". Known: ${Object.keys(MATERIALS).join(', ')}`);
  return m;
}

const copy = (m) => ({ ...m, tint: vec(m.tint), emit: vec(m.emit) });
const isObj = (x) => x != null && typeof x === 'object';

const isDone = (s) =>
  isObj(s) &&
  s.base == null &&
  typeof s.finish === 'string' &&
  own(MEAN, s.finish) &&
  s.finishId === FINISHES.indexOf(s.finish) &&
  s.tint != null;
const defined = (o) => {
  const r = {};
  for (const k in o) if (o[k] !== undefined) r[k] = o[k];
  return r;
};
//
const LABEL = new WeakMap();
const labelOf = (s) =>
  typeof s === 'string'
    ? s
    : !isObj(s)
      ? null
      : (LABEL.get(s) ?? (s.base != null ? labelOf(s.base) : typeof s.finish === 'string' ? s.finish : null));

//
function over(a, o) {
  o = defined(o);
  if (isDone(o)) return { ...a, ...o };
  const s = { ...a, ...o };
  if (o.finish != null && o.finish !== a.finish) {
    const f = lookup(o.finish);
    s.finish = f.finish;
    s.finishId = f.finishId;
    s.tint = vec(f.tint);
    if (!(typeof o.finish === 'number' || own(MEAN, o.finish)))
      Object.assign(s, copy(f), o, { finish: f.finish, finishId: f.finishId, tint: vec(f.tint) });
  }
  if (o.tint != null) {
    const t = vec(o.tint);
    s.tint = (o.finish != null && o.finish !== a.finish ? lookup(o.finish).tint : a.tint).map((v, i) => r3(v * t[i]));
  }
  if (o.scale != null && o.layoutScale == null) s.layoutScale = o.scale;
  if (o.color != null && o.finish == null && !a.role && a.finish.startsWith('paint-')) {
    s.finish = paintFor(rgb(o.color));
    s.finishId = FINISHES.indexOf(s.finish);
  }
  delete s.scale;
  delete s.base;
  return s;
}

/* 
                                                                                                 
                                             
                                                                                                                               
                                                                                                         
                                  
                                                                                 
                                                                                           
                                                                                                          
 */
export function material(spec, opts) {
  const label = labelOf(spec),
    m = resolve(spec, opts);
  if (label) LABEL.set(m, label);
  return m;
}
function resolve(spec, opts) {
  if (isObj(opts)) {
    if (isObj(spec) || isDone(opts)) spec = over(resolve(spec), opts);
    else spec = { ...defined(opts), base: spec ?? opts.base };
  }
  if (!isObj(spec)) return copy(lookup(spec));
  if (isObj(spec.base)) {
    const { base, ...o } = spec;
    spec = over(resolve(base), o);
  }
  const { base, color, tint, finish, emit, glow, scale, layoutScale, ...rest } = spec;
  const c = color == null ? null : rgb(color);
  const done = isDone(spec); //
  let m = copy(lookup(base ?? finish ?? spec.finishId ?? null));
  if (finish != null && base != null) {
    const f = typeof finish === 'number' ? FINISHES[finish] : finish;
    if (own(MEAN, f)) {
      if (f !== m.finish) {
        m.finish = f;
        m.tint = [1, 1, 1];
      }
    } else m = copy(lookup(f));
  }
  for (const k in rest) if (rest[k] !== undefined) m[k] = rest[k];
  const role = typeof m.role === 'number' ? ROLES[m.role - 1] : m.role;
  const lit = role === 'lamp' || role === 'window' || role === 'melt' || role === 'weld';
  if (done) m.tint = vec(tint);
  if (c && !lit) {
    if (finish == null && m.finish.startsWith('paint-') && !role) m.finish = paintFor(c);
    if (role === 'glass') m.tint = c.map((v) => r3(clamp(v / 0.014, 0, 20)));
    else {
      m.finish = zoneFinish(m.zone, m.finish);
      m.tint = tintFor(m.finish, c);
    }
  } else if (!role) {
    const z = zoneFinish(m.zone, m.finish);
    if (z !== m.finish) {
      m.finish = z;
      m.tint = [1, 1, 1];
    }
  }
  m.finishId = FINISHES.indexOf(m.finish);
  if (tint != null && !done) {
    const t = vec(tint);
    m.tint = m.tint.map((v, i) => r3(v * t[i]));
  }
  if (emit != null) m.emit = vec(emit);
  if (glow != null || (c && lit && (emit == null || done))) {
    const e = m.emit,
      top = Math.max(...e),
      hue = c || (top > 0 ? e : [1, 0.93, 0.83]),
      k = glow ?? (top > 0 ? top : role === 'window' ? 1.0 : 6);
    const hm = Math.max(...hue, 1e-6);
    m.emit = hue.map((v) => r3((v / hm) * k));
  }
  const s = layoutScale ?? scale;
  if (s > 0) m.layoutScale = +s;
  m.age = clamp(+(m.age ?? 0.3), 0, 1);
  m.contact = clamp(+(m.contact ?? 0.1), 0, 1);
  return m;
}

/*                                                                   */
export function materialColor(spec) {
  const m = material(spec);
  if (m.role === 'glass' || m.role === 'window') return [0.012, 0.014, 0.018];
  if (m.role === 'lamp') return [0.6, 0.6, 0.6];
  return (MEAN[m.finish] || MEAN['paint-grey']).map((v, i) => r3(Math.min(1, v * m.tint[i])));
}

//
const BASIC = new Set([
  'finish',
  'finishId',
  'tint',
  'role',
  'emit',
  'age',
  'contact',
  'flags',
  'name',
  'keep',
  'areal',
]);
//
const FIXED = new Set(['id', 'group', 'start', 'count', 'v0', 'end', 'extent', 'bounds', 'mass']);
const HOOK = Symbol.for('stage.materials.hook');

function extras(m) {
  let x = null;
  for (const k in m) if (!BASIC.has(k) && !FIXED.has(k) && m[k] !== undefined) (x ||= {})[k] = m[k];
  return x;
}
const rootOf = (B, k) => {
  let P = null;
  for (let q = B; q; q = Object.getPrototypeOf(q)) if (own(q, k)) P = q;
  return P;
};

//
function hook(B) {
  const P = rootOf(B, '_part');
  if (!P) throw new Error('useMaterial: expected a models/core.js Builder');
  if (P[HOOK]) return;
  const part = P._part;
  P._part = function (...a) {
    const n = this.parts.length,
      p = part.apply(this, a),
      x = this.def?.stageMat;
    if (x && p && this.parts.length > n) for (const k in x) p[k] = x[k];
    return p;
  };
  P[HOOK] = true;
}

/* 
                                                                                 
                                                                                                                            
                                                            
                                                                                                            
                                                    
 */
export function useMaterial(B, spec, opts, fn) {
  if (typeof opts === 'function') {
    fn = opts;
    opts = undefined;
  }
  if (typeof fn === 'function') {
    const d = B.def;
    useMaterial(B, spec, opts);
    fn(B);
    B.def = d;
    return B;
  }
  const m = material(spec, isObj(opts) ? opts : undefined);
  const name = (typeof opts === 'string' ? opts : m.name) ?? LABEL.get(m) ?? m.finish;
  if (typeof B.fx === 'function' && B.ready) return B.mat(m, { name }); //
  hook(B);
  B.def = {
    id: m.finishId,
    age: m.age,
    contact: m.contact,
    tint: m.tint,
    emit: m.emit,
    role: m.role ?? null,
    flags: m.flags ?? 8,
    name,
    keep: !!m.keep,
    areal: m.areal,
    stageMat: extras(m),
  };
  return B;
}

/* 
                                                                                                  
                                                                                 
 */
export function defineSinkMaterials(MATS, more = {}) {
  for (const k in MATERIAL_ALIASES) if (/^k[A-Z]/.test(k) && !MATS[k]) MATS[k] = { nat: { flags: 8, ...material(k) } };
  for (const k in more) MATS[k] = { nat: { flags: 8, ...material(more[k]) } };
  return MATS;
}

/*                                                                                                */
export async function setupMaterials(ctx) {
  try {
    defineSinkMaterials((await import('../adopted/fresh/geo-kit.js')).MATS);
  } catch (e) {
    /*                      */
  }
}

//
export const MATERIAL_SHOT = Object.freeze({ dress: false });
