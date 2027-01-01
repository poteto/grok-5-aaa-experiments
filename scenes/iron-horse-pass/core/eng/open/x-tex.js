//
//
//
//
import { crag } from '../../../parts/terrain/open-tex-crag.js';
import { ground } from '../../../parts/terrain/open-tex-ground.js';
import { clumps } from '../../../parts/cover/open-tex-clumps.js';
import { skin } from '../../../parts/terrain/open-tex-skin.js';
import { bars } from '../../../parts/water/open-tex-bars.js';

export const WGSL = '';

const LIB = `
var<private> otO: vec3f; var<private> otX: vec3f; var<private> otY: vec3f;
fn otClip(p: vec3f, c: vec3f) -> vec4f { otO = owMove(p); return frame.viewProj * vec4f(c + otO, 1.0); }
fn otSet(o: vec3f) { otO = o; otX = dpdx(o); otY = dpdy(o); }
`;
const MAP = { p: '(p + otO)', dx: '(dx + otX)', dy: '(dy + otY)' };
const IMAP = { 'I.p': '(I.p + otO)', 'I.dx': '(I.dx + otX)', 'I.dy': '(I.dy + otY)' };
const move = (s, M = MAP) => s.replace(/(?<![\w.])(I\.)?(p|dx|dy)\b(?!\s*=[^=])/g, (m) => M[m] || m);

function span(s, i) {
  let j = s.indexOf('{', i),
    d = 0;
  const a = j;
  for (; j < s.length; j++) {
    if (s[j] === '{') d++;
    else if (s[j] === '}' && --d === 0) break;
  }
  return [a, j + 1];
}
const inFn = (s, name, f) => {
  const re = new RegExp(`fn ${name}(?:_jn\\d+)?\\(`, 'g');
  let out = '',
    at = 0,
    m;
  while ((m = re.exec(s))) {
    const [, e] = span(s, m.index);
    out += s.slice(at, m.index) + f(s.slice(m.index, e));
    at = re.lastIndex = e;
  }
  return out + s.slice(at);
};
//
const wrap = (s, name) =>
  inFn(s, name, (f) => {
    const b = f.indexOf('{');
    let h = f.slice(0, b),
      pre = '';
    for (const n of ['p', 'dx', 'dy'])
      if (new RegExp(`[(, ]${n}: vec3f`).test(h)) {
        h = h.replace(new RegExp(`([(, ])${n}: vec3f`), `$1ot_${n}: vec3f`);
        pre += ` let ${n} = ot_${n} + ${MAP[n].split('+ ')[1].slice(0, -1)};`;
      }
    return h + '{' + pre + f.slice(b + 1);
  });
const wrapI = (s, name, extra = '') =>
  inFn(s, name, (f) => {
    const b = f.indexOf('{'),
      t = /I: (\w+)/.exec(f.slice(0, b));
    if (!t) return f;
    return (
      f.slice(0, b).replace(/I: (\w+)/, 'ot_I: $1') +
      `{ var I = ot_I; I.p += otO; I.dx += otX; I.dy += otY; ${extra}` +
      f.slice(b + 1)
    );
  });
//
const stmts = (s, heads, M) =>
  heads.reduce((o, h) => {
    let at = 0,
      r = '';
    for (let i; (i = o.indexOf(h, at)) >= 0;) {
      const e = o.indexOf(';', i) + 1;
      r += o.slice(at, i) + move(o.slice(i, e), M);
      at = e;
    }
    return r + o.slice(at);
  }, s);

//
function carry(s, T) {
  const st = new RegExp(`(struct ${T} \\{[^}]*?),?\\s*\\}`),
    fs = new RegExp(`@fragment fn fs\\(i: ${T}[^{]*\\{`);
  const m = st.exec(s);
  if (!m || !fs.test(s)) return null;
  let loc = 14;
  while (loc > 0 && m[1].includes(`@location(${loc})`)) loc--;
  if (!loc) return null;
  const call = /owClip\(((?:v\.)?p)((?: \+ v\.lx\.xyz)?)\)/;
  let o = s,
    ok = false;
  if (T === 'JnV') {
    o = o
      .replace(/owClip\(([\w.]+)\)/g, 'otClip($1, $1)')
      .replace(/owClipB\(([^;]*?), w\)/g, 'otClip(w, $1)')
      .replace(/\n\} return o; \}/, '\n} o.oto = otO; return o; }');
    ok = o.includes('o.oto = otO');
  } else if (T === 'DV' || T === 'WV' || T === 'RRO') {
    o = o.replace(
      new RegExp(`return ${T}\\((?:owClipB\\(([^;]*?), w\\)|owClip\\((a\\.xyz)\\)),([^;]*)\\);`),
      (_, c, a, r) => {
        ok = true;
        return `return ${T}(otClip(${a || 'w'}, ${a || c}),${r}, otO);`;
      },
    );
  } else {
    o = o.replace(
      new RegExp(`return ${T}\\(owClip\\(((?:v\\.)?p)((?: \\+ v\\.lx\\.xyz)?)\\),([^;]*)\\);`),
      (_, p, x, r) => {
        ok = true;
        return `return ${T}(otClip(${p}, ${p}${x}),${r}, otO);`;
      },
    );
    if (!ok)
      o = o.replace(new RegExp(`o\\.pos = ${call.source};`), (_, p, x) => {
        ok = true;
        return `o.pos = otClip(${p}, ${p}${x}); o.oto = otO;`;
      });
  }
  if (!ok) return null;
  return o.replace(st, `$1, @location(${loc}) oto: vec3f }`).replace(fs, '$& otSet(i.oto);');
}

function land(s) {
  for (const n of ['lRock', 'lTop', 'lPlane', 'cfHum']) s = wrap(s, n);
  s = inFn(s, 'lFloor', (f) => stmts(f, ['let pp =', 'let pa =', 'let pb =']));
  s = inFn(s, 'bkSurface', (f) =>
    stmts(f, ['let nz = (bkT(p.xz', 'let Cr = bkT(p.xz', 'let da =', 'let db =', 'let q = vec2f(dot(p']),
  );
  s = inFn(s, 'fsFar', (f) => stmts(f, ['let uv = vec2f(dot(p, T)', 'let ua =', 'let ub =']));
  s = inFn(s, 'fsShade', (f) => stmts(f, ['let uv =', 'let ua =', 'let ub =']));
  s = inFn(s, 'grTap', (f) => stmts(f, ['let uv =', 'let a =', 'let b ='], IMAP));
  s = inFn(s, 'dgSurface', (f) =>
    stmts(f, [
      'let uv = vec2f(dot(p, T)',
      'let ua =',
      'let ub =',
      'let fq =',
      'let fa =',
      'let fb =',
      'let wq =',
      'let wa =',
      'let wb =',
    ])
      .replace(
        'dgD(vec2f(rd, p.z) / DG_FLOW, dx.xz / DG_FLOW, dy.xz / DG_FLOW, 2)',
        'dgD((vec2f(rd, p.z) + otO.xz) / DG_FLOW, (dx + otX).xz / DG_FLOW, (dy + otY).xz / DG_FLOW, 2)',
      )
      .replace(
        'Bc = rgCrag(F, rp, rdx * 0.7, rdy * 0.7,',
        'Bc = rgCrag(F, rp + rgPos(otO), rgPos(dx + otX) * 0.7, rgPos(dy + otY) * 0.7,',
      ),
  );
  return inFn(s, 'fs', (f) =>
    stmts(f, ['let streak =', 'let q = vec2f(dot(p, uT)', 'let qa =', 'let qb =', 'let cn1 =', 'let cn2 =']),
  );
}

function flint(s) {
  s = wrap(s, 'lkBlock');
  s = wrap(s, 'lkFine');
  if (/fn flintMat\(I: FlintIn\) -> FlintOut \{ return flintPass\(I\); \}/.test(s)) return s;
  if (s.includes('var chGrain')) return s;
  s = skin(s);
  //
  const uv = 'if (all(abs(I.uv - (I.p - otO).xz) < vec2f(0.05))) { I.uv += otO.xz; I.ux += otX.xz; I.uy += otY.xz; }';
  if (s.includes('fn tlMat(')) return wrapI(wrapI(s, 'flintMat'), 'tlMat', uv);
  return wrapI(s, 'flintMat', s.includes('var drLitter') || s.includes('var tlRubble') ? uv : '');
}

function ledge(s) {
  s = s
    .replace(/lgNoise\(p \//g, 'lgNoise((p + otO) /')
    .replace(/, p((?: \* [\d.]+)?), dx\1, dy\1\)/g, ', (p + otO)$1, (dx + otX)$1, (dy + otY)$1)');
  s = s.replace(
    /, p\.xz \* ([\d.]+), (2, )?dx\.xz \* \1, dy\.xz \* \1\)/g,
    ', (p + otO).xz * $1, $2(dx + otX).xz * $1, (dy + otY).xz * $1)',
  );
  //
  return inFn(s, 'clShade', (f) => {
    const a = f.indexOf('let gs ='),
      b = f.indexOf('tv *=');
    if (a < 0 || b < a) return f;
    const g = f.slice(a, b).replace(/(?<![\w.])(uv|gx|gy)\b/g, 'ot_$1');
    return (
      f.slice(0, a) +
      'let ot_uv = uv + vec2f(dot(otO, T), dot(otO, B)); let ot_gx = gx + vec2f(dot(otX, T), dot(otX, B)); let ot_gy = gy + vec2f(dot(otY, T), dot(otY, B));\n  ' +
      g +
      f.slice(b)
    );
  });
}

export const patch = (tail, label, comp) => {
  if (comp) return tail;
  if (label === 'water-surface') return bars(tail);
  if (tail.includes('struct AVo {')) return clumps(tail);
  //
  if (tail.includes('let Lt = O.l;') && tail.includes('fn cvSun('))
    return tail.replace(
      'let Lt = O.l;',
      'var Lt = O.l; if (Lt.w < 0.9) { let otw = 1.0 - smoothstep(10.0, 16.0, distance(O.a.xyz, vec3f(-60.0, -3.0, 34.0))); if (otw > 0.0) { Lt.w = max(Lt.w, 0.9 * otw * cvSun(O.a.xyz + vec3f(0.0, 5.0, 0.0))); } }',
    );
  if (tail.includes('let q = p.xz - vec2f(') && tail.includes('let owq = worldAt('))
    return tail
      .replace('let q = p.xz - vec2f(', 'let q = owq.xz - vec2f(')
      .replace(/(let q = owq\.xz - vec2f\([^)]*\)) \* p\.y/, '$1 * owq.y');
  const kind =
    tail.includes('struct LVO {') && tail.includes('fn lTop(')
      ? 'LVO'
      : tail.includes('struct FVO {') && tail.includes('fn flintMat(')
        ? 'FVO'
        : tail.includes('struct JnV {') && /fn lmGet|let q = i\.w\.xz/.test(tail)
          ? 'JnV'
          : tail.includes('struct LgVO {') && tail.includes('fn lmGet(')
            ? 'LgVO'
            : /struct (DV|WV|RRO) \{/.exec(tail)?.[1] || '';
  if (!kind || (kind === 'FVO' && tail.includes('var chGrain') && !tail.includes('fn lkFine('))) return tail;
  let s = carry(tail, kind);
  if (!s) return tail;
  if (kind === 'LVO') s = ground(land(s));
  if (kind === 'FVO') s = flint(s);
  if (s.includes('fn lmGet')) s = crag(ledge(s));
  s = s
    .replace('let q = i.w.xz; let V =', 'let q = i.w.xz + otO.xz; let V =')
    .replace('let q = i.w.xz / 4.0;', 'let q = (i.w.xz + otO.xz) / 4.0;');
  s = s.replace(
    'let q = vec3f(dot(p, ax), p.y, dot(p, az))',
    'let q = vec3f(dot(p + otO, ax), p.y + otO.y, dot(p + otO, az))',
  );
  return s + LIB;
};
