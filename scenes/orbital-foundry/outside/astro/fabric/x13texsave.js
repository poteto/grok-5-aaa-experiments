import { tex4On } from '../../x13/tex4/x13tex4.js';
const G = globalThis;
const ST = (G.__x13texsave ||= { on: false, done: [] });
const HELP = `fn x13texsave_h(c: vec2f, s: f32) -> f32 { var q = fract(vec3f(c.x, c.y, c.x) * 0.1031 + s); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn x13texsave_n(p: vec2f) -> f32 { let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(x13texsave_h(i, 0.0), x13texsave_h(i + vec2f(1, 0), 0.0), u.x), mix(x13texsave_h(i + vec2f(0, 1), 0.0), x13texsave_h(i + vec2f(1, 1), 0.0), u.x), u.y); }
fn x13texsave_nm(p: vec2f, C: f32, l: f32, s: u32) -> f32 {
  let c = fab_cell(C, l); let q = p / vec2f(c.x, l); let i = floor(q); let f = q - i; let u = f * f * (3.0 - 2.0 * f);
  var x0 = i.x; var x1 = i.x + 1.0;
  if (c.y > 0.0) { x0 = i.x - c.y * floor(i.x / c.y); x1 = select(x0 + 1.0, 0.0, x0 + 1.0 >= c.y); }
  let k = fract(f32(s % 997u) * 0.137);
  return mix(mix(x13texsave_h(vec2f(x0, i.y), k), x13texsave_h(vec2f(x1, i.y), k), u.x), mix(x13texsave_h(vec2f(x0, i.y + 1.0), k), x13texsave_h(vec2f(x1, i.y + 1.0), k), u.x), u.y);
}
`;
const RIP = '1.0 - 0.035 * x13fabric_rip(uv, f) * (1.0 - loop_);';
const CUTS = {
  work: (s) => {
    const a = s.indexOf('if (role <= 3u) {'),
      b = s.indexOf('} else if (role == 5u || role == 6u) {');
    if (
      a < 0 ||
      b < a ||
      !s.includes('cl0 = lid + 1u; amt = 1.0;') ||
      (s.match(/\bwork\b/g) || []).length !== (s.match(/\bwork [+*]?= /g) || []).length + 1
    )
      return s;
    return s.slice(0, a) + s.slice(a, b).replace(/\bwork [+*]?= [^;]*;/g, '') + s.slice(b);
  },
  tone: (s) =>
    s.replace(/fab_nm\(cp, C, vec2f\((0\.25|0\.05), \1\), (seed \+ 81[01]u)\)\.x/g, 'x13texsave_nm(cp, C, $1, $2)'),
  grime: (s) =>
    s.replace(
      /let n1 = fab_fbm\(wp \* 11\.0 \+ 3\.0\);(\s*)let n2 = mix\(0\.5, fab_n\(wp \* 90\.0\), fab_vis\(0\.01, f\)\);/,
      'let x13texsave_p = wp * 11.0 + 3.0; let n1 = 0.5 + (0.55 * fab_n(x13texsave_p) + 0.3 * fab_n(mat2x2f(1.6, 1.2, -1.2, 1.6) * x13texsave_p + 5.3) - 0.425) * 1.03;$1let n2 = mix(0.5, x13texsave_n(wp * 90.0), fab_vis(0.01, f));',
    ),
  smudge: (s) =>
    /bmark = select\(t\.w /.test(s) && (s.match(/bmark = /g) || []).length === 2
      ? s.replace(
          /let sv = fab_vis\(0\.03, f\);\s*var sm = select\(wear \* 0\.12, 0\.0, bmark >= 0\.0\);[\s\S]*?\(1\.0 - 0\.5 \* S\.cav\)\);/,
          '',
        )
      : s,
  march: (s) =>
    s.replace(
      /for \(var k = 1; k <= 6; k\+\+\) \{(\s*)let dist = 0\.0016 \* f32\(k\) \* \(0\.7 \+ 0\.25 \* f32\(k\)\) \* mr;/,
      'for (var k = 1; k <= 4; k++) {$1let x13texsave_k = 1.0 + 5.0 * f32(k - 1) / 3.0; let dist = 0.0016 * x13texsave_k * (0.7 + 0.25 * x13texsave_k) * mr;',
    ),
  sleeve: (s) =>
    s.replace(
      /for \(var k = 0; k < 8; k\+\+\) \{([^}]*?)r = r \* 1\.32 \+ 0\.0008;/,
      'for (var k = 0; k < 5; k++) {$1r = r * 1.9263;',
    ),
  rip: (s) =>
    s.includes('c *= ' + RIP) && s.includes('c /= ' + RIP)
      ? s.replace('c *= ' + RIP, '').replace('c /= ' + RIP, '')
      : s,
};
/*                                                                  */
export function x13texsaveApply(src) {
  const at = src.indexOf('fn fab_eval(');
  if (at < 0 || src.includes('fn x13texsave_h(')) return src;
  const end = src.indexOf('\n}\n', at);
  if (end < 0) return src;
  let b = src.slice(at, end);
  if (!b.includes('var bmark = -1.0;') || !b.includes('TX_fabric_coarse')) return src;
  const done = [];
  for (const k in CUTS) {
    const r = CUTS[k](b);
    if (r !== b) {
      done.push(k);
      b = r;
    }
  }
  ST.done = done;
  return done.length ? src.slice(0, at) + HELP + b + src.slice(end) : src;
}
function wrap(FS) {
  if (FS.__x13texsave) return;
  const d = Object.getOwnPropertyDescriptor(FS, 'wgsl');
  if (!d || !d.configurable) return;
  FS.__x13texsave = true;
  let cur = d.value,
    last,
    out;
  Object.defineProperty(FS, 'wgsl', {
    configurable: true,
    enumerable: true,
    get: () => {
      const w = d.get ? d.get.call(FS) : cur;
      if (typeof w !== 'string') return w;
      if (w !== last) {
        last = w;
        try {
          out = x13texsaveApply(w);
        } catch {
          out = w;
        }
      }
      return out;
    },
    set: (v) => {
      if (v === out) v = last;
      if (d.set) d.set.call(FS, v);
      else cur = v;
    },
  });
}
/*                                                                                                    */
export function x13texsaveInstall() {
  const FS = G.__forgeSurf;
  if (!tex4On || G.__cfg?.texsave === false || !FS?.hook || FS.__x13texsaveF) return;
  FS.__x13texsaveF = true;
  ST.on = true;
  const f0 = FS.film;
  FS.film = (l) => {
    const r = f0?.call(FS, l);
    wrap(FS);
    return r;
  };
  if (f0?.vessel) FS.film.vessel = true;
}
