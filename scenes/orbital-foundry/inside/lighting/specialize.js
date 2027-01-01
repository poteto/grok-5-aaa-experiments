import * as __gpu from '../join-fast/gpu/gpu.js';

import { fold } from './wgslfold.js';
import { layoutOf, still, knownFrom, guard, holds } from './wgslbake.js';
import { settleWatch } from '../lib/gpuwatch.js';
const OPT = { bake: 1, pass: 1, track: 1, once: 1, more: 1 };
export function shotKernelsOn(config) {
  const pc = { ...(config?.perfConfig || {}), ...(globalThis.__cfg?.perfConfig || {}) };
  return pc.shotKernels !== false && pc.lean !== false ? pc : null;
}
const lit = (v) => {
  v = Math.fround(v);
  let s = String(+v.toPrecision(9));
  if (!/[.e]/.test(s)) s += '.0';
  return v < 0 ? `(${s}f)` : s + 'f';
};
const u32 = (f) => new Uint32Array(f.buffer, f.byteOffset, f.length);

class Miss extends Error {}
const rep = (c, a, b) => {
  if (!c.includes(a)) throw new Miss(a);
  return c.replace(a, () => b);
};
const repAll = (c, a, b) => {
  if (!c.includes(a)) throw new Miss(a);
  return c.split(a).join(b);
};
function close(c, open) {
  let i = open + 1,
    d = 1;
  while (d && i < c.length) {
    const ch = c[i++];
    if (ch === '{') d++;
    else if (ch === '}') d--;
  }
  if (d) throw new Miss('}');
  return i;
}
function fnAt(c, name) {
  const m = new RegExp('\\bfn\\s+' + name + '\\s*\\(').exec(c);
  if (!m) throw new Miss(name);
  const open = c.indexOf('{', m.index),
    end = close(c, open);
  return { start: m.index, open, end, head: c.slice(m.index, open), body: c.slice(open + 1, end - 1) };
}
const inFn = (c, name, f) => {
  const r = fnAt(c, name);
  return c.slice(0, r.open + 1) + f(r.body) + c.slice(r.end - 1);
};

function loop(c, head, f) {
  const i = c.indexOf(head);
  if (i < 0) throw new Miss(head);
  const o = i + head.length - 1,
    e = close(c, o);
  return c.slice(0, i) + f(c.slice(o + 1, e - 1)) + c.slice(e);
}

const attempt = (c, f) => {
  try {
    return f(c);
  } catch (e) {
    return c;
  }
};
const need = (c, ...xs) => {
  for (const x of xs) if (!c.includes(x)) throw new Miss(x);
};

const squash = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');
const exactly = (c, ...xs) => {
  if (squash(c) !== squash(xs.join(''))) throw new Miss(xs[0]);
};
const calls = (c, name, n) => {
  if ((c.match(new RegExp('(?<![\\w.])' + name + '\\s*\\(', 'g')) || []).length !== n + 1) throw new Miss(name);
};

const CONE = 1,
  MELT = 2,
  SEG = 4,
  WELD = 8,
  ARC = 16,
  LEAD = 32,
  MANY = 64;
const YSEG = 128,
  YHELD = 256,
  YFREE = 512,
  YSHAPE = 1024,
  YCONE = 2048,
  YOMNI = 4096,
  YOWN = 8192,
  YOTHER = 16384,
  YHEAT = 32768,
  YCOOL = 65536;
function offsets(code) {
  const F = layoutOf(code, 'LtF'),
    U = layoutOf(code, 'LtU');
  if (!F || !U) return null;
  const at = (L, k) => L.map.get(k)?.i;
  const O = {
    F,
    U,
    cam: at(F, 'cam'),
    lights: at(F, 'lights.0.a'),
    tier: at(F, 'tier.0'),
    k6: at(F, 'k6.0'),
    rig: at(F, 'rig.0'),
    yd: at(F, 'yd.0'),
    grp: at(U, 'grpC.0'),
  };
  if ([O.cam, O.lights, O.tier, O.k6, O.rig, O.grp].some((v) => v === undefined)) return null;
  O.max = (O.k6 - O.lights) / 16;
  if (
    !(O.max > 0) ||
    at(F, 'lights.0.d') !== O.lights + 12 ||
    at(F, 'rig.13') !== O.rig + 52 ||
    at(F, 'k6.3') !== O.k6 + 12 ||
    at(U, 'grpC.5') !== O.grp + 20
  )
    return null;
  return O;
}

function sameLayout(O, code) {
  const same = (A, B) =>
    !!B &&
    A.n === B.n &&
    A.map.size === B.map.size &&
    [...A.map].every(([k, e]) => {
      const f = B.map.get(k);
      return f && f.i === e.i && f.t === e.t;
    });
  return !!code && same(O.F, layoutOf(code, 'LtF')) && same(O.U, layoutOf(code, 'LtU'));
}
/*                                                                                                      */
export function kindsOf(O, F, n) {
  let k = n > 32 ? MANY : 0;
  for (let i = 0; i < n; i++) {
    const o = O.lights + i * 16,
      w = F[o + 15],
      z = F[o + 14];
    if (!(w < -1.5)) k |= CONE;
    if (w < -2.5 && w > -3.5) k |= MELT;
    if (w < -1.5 ? z !== 0 : !(Math.hypot(F[o + 4] - F[o], F[o + 5] - F[o + 1], F[o + 6] - F[o + 2]) <= 1e-3)) k |= SEG;
    if (w < -3.5) {
      k |= WELD;
      if (z === 0 && F[o + 12] > 0) k |= ARC;
    }
    if (F[O.tier + i * 4 + 1] !== 0) k |= LEAD;
  }
  if (O.yd !== undefined && F[O.yd + 3] > 0.5) {
    const i0 = Math.trunc(F[O.yd]),
      ny = Math.min(Math.trunc(F[O.yd + 2]), 16);
    for (let i = 0; i < ny; i++) {
      const o = O.lights + (i0 + i) * 16,
        t = O.tier + (i0 + i) * 4,
        w = F[o + 15];
      if (F[o] !== F[o + 4] || F[o + 1] !== F[o + 5] || F[o + 2] !== F[o + 6]) k |= YSEG;
      k |= w < -9.5 ? YHELD : YFREE;
      if (w < -1.5 && F[o + 12] > 0) k |= YSHAPE;
      k |= w > -1.5 ? YCONE : YOMNI;
      k |= F[t + 2] > 0.5 ? YOWN : YOTHER;
      k |= F[t + 1] < 0.5 ? YHEAT : YCOOL;
    }
  }
  return k;
}
const perPixel = (O, U, F) => Math.max(0, Math.min(Math.trunc(F[O.cam + 3]), Math.trunc(U[O.grp + 23]), O.max));

const set = (b, e, v) => {
  let out = '',
    at = 0,
    n = 0;
  for (let i = b.indexOf(e); i >= 0; i = b.indexOf(e, i + e.length)) {
    const pre = b.slice(0, i).trimEnd(),
      post = b.slice(i + e.length).trimStart();
    const l =
      pre.endsWith('&&') ||
      pre.endsWith('||') ||
      /[(,]$/.test(pre) ||
      /(^|[^=!<>])=$/.test(pre) ||
      /\breturn$/.test(pre);
    const r = post.startsWith('&&') || post.startsWith('||') || /^[);,]/.test(post);
    if (!l || !r || /[\w.]$/.test(b.slice(0, i))) throw new Miss(e);
    out += b.slice(at, i) + (v ? 'true' : 'false');
    at = i + e.length;
    n++;
  }
  if (!n) throw new Miss(e);
  return out + b.slice(at);
};

function ownLight(body) {
  const x = body.replace(/\/\/[^\n]*/g, '');
  if (/ltF\s*\.\s*(lights|tier)\s*\[(?!i\])/.test(x) || /ltF\s*\.\s*(lights|tier)\b(?!\s*\[)/.test(x))
    throw new Miss('lights');
  if (/(?<![\w.])(let|var)\s+i\b|(?<![\w.])i\s*(\+\+|--|[-+*/]?=[^=])/.test(x)) throw new Miss('i');
}
const LOOP = 'for (var i = 0; i < nl; i++) {';
const NL = 'let nl = min(i32(ltF.cam.w), i32(ltK5().w));';
function liveKinds(c, k) {
  need(
    c,
    'fn ltIsMelt(L: LtLight) -> bool { return L.d.w < -2.5 && L.d.w > -3.5; }',
    'fn ltK5() -> vec4f { return ltU.grpC[5]; }',
  );
  calls(c, 'ltLive', 1);
  c = inFn(c, 'ltLive', (b) => {
    if (/(?<![\w.])L(\.[\w]+)?\s*[-+*/]?=[^=]|ltF\s*\.\s*lights/.test(b)) throw new Miss('L');
    if (!(k & CONE)) b = rep(b, 'if (L.d.w < -1.5 && L.d.z == 0.0)', k & SEG ? 'if (L.d.z == 0.0)' : 'if (true)');
    if (!(k & WELD)) b = set(b, 'L.d.w < -3.5', false);
    if (!(k & ARC)) b = set(b, 'L.d.z == 0.0 && L.d.x > 0.0', false);
    else if (!(k & SEG)) b = set(b, 'L.d.z == 0.0', true);
    if (!(k & MELT)) b = set(b, 'ltIsMelt(L)', false);
    return b;
  });
  const spotCull = (x) => {
    calls(c, 'ltSample', 1);
    const S = squash(fnAt(c, 'ltSample').body),
      V = squash(fnAt(c, 'ltLive').body);
    need(
      S,
      squash(
        'let a = L.a.xyz - x; let r2 = L.b.w * L.b.w; let seg = L.b.xyz - L.a.xyz; let sl = length(seg); var o: LtLs; o.E = vec3f(0); o.l = vec3f(0, 1, 0); o.dist = 0.0; var q = a; var k = 0.0; if (sl > 1e-3) {',
      ),
      squash(
        '} else { let d2 = dot(a, a); if (d2 > L.a.w * L.a.w) { return o; } o.dist = sqrt(d2); k = 1.0 / (d2 + r2); } o.l = q / max(o.dist, 1e-4);',
      ),
    );
    const tail = S.slice(S.indexOf('o.l=q/max(o.dist,1e-4);') + 23);
    if (/o\.(l|dist)\b[^=;]*[-+*/]?=[^=]|(^|[;}])o=|return(?!o;$)/.test(tail) || !S.startsWith('leta=L.a.xyz-x;'))
      throw new Miss('ltSample');
    const vh = squash(
      'var o: LtLs; if (L.d.w < -1.5 && L.d.z == 0.0) { let a = L.a.xyz - x; let d2 = dot(a, a); o.dist = sqrt(d2); o.l = a / max(o.dist, 1e-4); var x4 = d2 / (L.a.w * L.a.w); x4 *= x4; let w = clamp(1.0 - x4, 0.0, 1.0); o.E = L.c.rgb * (w * w / (d2 + L.b.w * L.b.w)); } else { o = ltSample(L, x, n); if (o.dist == 0.0) { return o; } }',
    );
    if (!V.startsWith(vh) || /o\.(l|dist)\b[^=;]*[-+*/]?=[^=]|(^|[;}])o=/.test(V.slice(vh.length)))
      throw new Miss('ltLive');
    return loop(x, LOOP, (body) => {
      const head = squash(
        'let La = ltF.lights[i].a; let Kd = ltF.lights[i].d; let kw = Kd.w; let melt = false; if (kw < -1.5) { let dv = La.xyz - p; let Rg = select(La.w, max(La.w, Kd.y), melt && k3.x > 0.0); let D2 = dot(dv, dv); if (D2 >= Rg * Rg) { continue; } if (!melt && true && dot(n, dv) <= 0.0) { continue; } }',
      );
      const b = body.replace(/\/\/[^\n]*/g, ''),
        at = b.indexOf('let Lt = ltF.lights[i];'),
        skip = b.indexOf('let s = ltLive(Lt, p, n); let c = dot(n, s.l);');
      if (at < 0 || skip < at || squash(b.slice(0, at)) !== head || /\bbreak\b/.test(b)) throw new Miss('cull');
      if (
        !squash(b.slice(skip)).startsWith(
          squash(
            'let s = ltLive(Lt, p, n); let c = dot(n, s.l); let lw = ltLum(s.E) * c; if (c <= 0.0 || lw <= 4e-3) { continue; }',
          ),
        )
      )
        throw new Miss('skip');
      const mid = squash(b.slice(at, skip)),
        m = /^letLt=ltF\.lights\[i\];letmt=[^;{}]*;(if\(melt&&k3\.x>0\.0\)\{)?/.exec(mid);
      if (!m || (m[1] ? close(mid, m[0].length - 1) !== mid.length : m[0].length !== mid.length)) throw new Miss('mid');
      const rest = b.slice(at);
      culled = true;
      return `var ltSkM = 0u; for (var i = 0; i < min(nl, 32); i++) { let La = ltF.lights[i].a; let dv = La.xyz - p; let D2 = dot(dv, dv); let R2 = La.w * La.w;
    if (D2 <= R2 && dot(n, dv) > 0.0 && (D2 < R2 || !(ltF.lights[i].d.w < -1.5))) { ltSkM |= 1u << u32(i); } }
  while (ltSkM != 0u) { let i = i32(firstTrailingBit(ltSkM)); ltSkM &= ltSkM - 1u;
    let melt = false; ${/(?<![\w.])(La|Kd|kw)\b/.test(rest) ? 'let La = ltF.lights[i].a; let Kd = ltF.lights[i].d; let kw = Kd.w; ' : ''}${rest}}`;
    });
  };
  let culled = false;
  const out = inFn(c, 'shade_', (b) => {
    need(b, NL, LOOP);
    if (b.indexOf(LOOP) !== b.lastIndexOf(LOOP) || b.indexOf(NL) > b.indexOf(LOOP)) throw new Miss('loop');
    b = loop(b, LOOP, (x) => {
      ownLight(x);
      need(x, 'let La = ltF.lights[i].a; let Kd = ltF.lights[i].d; let kw = Kd.w;');
      if (!(k & CONE)) x = rep(x, 'if (kw < -1.5) {', 'if (true) {');
      if (!(k & MELT)) x = rep(x, 'let melt = kw < -2.5 && kw > -3.5;', 'let melt = false;');
      if (!(k & SEG)) {
        x = rep(x, ' + Kd.z;', ';');
        x = set(x, 'Kd.z == 0.0', true);
      }
      if (!(k & LEAD)) x = rep(x, 'let mt = ltF.tier[i].xy;', 'let mt = vec2f(ltF.tier[i].x, 0.0);');
      return LOOP + x + '}';
    });
    if (k & CONE && !(k & (MELT | SEG | MANY))) return attempt(b, spotCull);
    if (!(k & (CONE | MELT | SEG | MANY))) {
      b = attempt(b, (x) => {
        loop(x, LOOP, (body) => {
          const head = squash(
            'let La = ltF.lights[i].a; let Kd = ltF.lights[i].d; let kw = Kd.w; let melt = false; if (true) { let dv = La.xyz - p; let Rg = select(La.w, max(La.w, Kd.y), melt && k3.x > 0.0); let D2 = dot(dv, dv); if (D2 >= Rg * Rg) { continue; } if (!melt && true && dot(n, dv) <= 0.0) { continue; } }',
          );
          if (!squash(body).startsWith(head) || /\bbreak\b/.test(body)) throw new Miss('cull');
          return body;
        });
        return rep(
          x,
          LOOP,
          `var ltSkM = 0u; for (var i = 0; i < min(nl, 32); i++) { let La = ltF.lights[i].a; let dv = La.xyz - p; if (dot(dv, dv) < La.w * La.w && dot(n, dv) > 0.0) { ltSkM |= 1u << u32(i); } }
  while (ltSkM != 0u) { let i = i32(firstTrailingBit(ltSkM)); ltSkM &= ltSkM - 1u;`,
        );
      });
    }
    return b;
  });
  return culled ? inFn(out, 'ltSample', (b) => set(b, 'sl > 1e-3', false)) : out;
}
function yardKinds(c, k) {
  if (!(k & (YHELD | YFREE))) return c;
  need(
    c,
    'fn ydOn() -> bool { return ltF.yd[0].w > 0.5; }',
    'let i0 = i32(ltF.yd[0].x); let ny = min(i32(ltF.yd[0].z), 16);',
    'let La = ltF.lights[i0 + i].a; let L = ltF.lights[i0 + i];',
    'let T = ltF.tier[i0 + i];',
    'let seg = L.b.xyz - L.a.xyz; let sl2 = dot(seg, seg);',
    'ydFall(L, Q, p, n)',
  );
  calls(c, 'ydFall', 1);
  calls(c, 'ydShade', 1);
  const only = (b, e, yes, no) => (!(k & yes) ? set(b, e, false) : !(k & no) ? set(b, e, true) : b);
  c = inFn(c, 'ydFall', (b) => {
    if (/ltF\s*\.\s*(lights|tier)/.test(b)) throw new Miss('ydFall');
    if (!(k & YSEG)) b = set(b, 'sl2 > 1e-4', false);
    b = only(b, 'L.d.w < -9.5', YHELD, YFREE);
    if (!(k & YSHAPE)) b = set(b, 'L.d.w < -1.5 && L.d.x > 0.0', false);
    return only(b, 'L.d.w > -1.5', YCONE, YOMNI);
  });
  return inFn(c, 'ydShade', (b) => {
    if ((b.match(/ltF\s*\.\s*(lights|tier)\b/g) || []).length !== 3 || (b.match(/for\s*\(/g) || []).length !== 1)
      throw new Miss('ydShade');
    if (!(k & YSEG)) b = rep(b, 'let sl = length(L.b.xyz - La.xyz);', 'let sl = 0.0;');
    b = only(b, 'L.d.w < -9.5', YHELD, YFREE);
    b = only(b, 'T.z > 0.5', YOWN, YOTHER);
    return only(b, 'T.y < 0.5', YHEAT, YCOOL);
  });
}

function upsample(c) {
  return inFn(c, 'shade_', (b) => {
    b = rep(b, 'var best = 1e9; var bf = vec3f(0); var bv = vec3f(1); var br = vec4f(0);', '');
    b = loop(b, 'for (var j = 0; j < 4; j++) {', (body) => {
      exactly(
        body,
        'let o = vec2i(j & 1, j >> 1); let cc = clamp(vec2i(hb) + o, vec2i(0), lim);',
        'let s1 = textureLoad(t1, cc, 0); if (s1.w >= 59500.0) { continue; }',
        'let s2 = textureLoad(t2, cc, 0); let s0 = textureLoad(t0, cc, 0);',
        'let dd = abs(s1.w - d) * tol; if (dd < best) { best = dd; bf = s1.rgb; bv = s2.xyz; br = s0; }',
        'let b2 = select(1.0 - hf, hf, o == vec2i(1)); let nlw = ltUnOctN(s2.w); let nd = max(dot(nlw, n), 0.0);',
        'let w = (b2.x * b2.y + 0.02) * (exp(-dd * dd) + 1e-3) * (0.1 + nd * nd);',
        'nLow += nlw * w; Ei += s1.rgb * w; V += s2.xyz * w; Rc += s0 * w; ws += w;',
      );
      let s = '';
      for (let j = 0; j < 4; j++) {
        const x = j & 1,
          y = j >> 1;
        s += `{ let cc = clamp(vec2i(hb) + vec2i(${x}, ${y}), vec2i(0), lim); let s1 = textureLoad(t1, cc, 0); if (!(s1.w >= 59500.0)) {
    let s2 = textureLoad(t2, cc, 0); let s0 = textureLoad(t0, cc, 0); let dd = abs(s1.w - d) * tol;
    let nlw = ltUnOctN(s2.w); let nd = max(dot(nlw, n), 0.0);
    let w = (${x ? 'hf.x' : '(1.0 - hf.x)'} * ${y ? 'hf.y' : '(1.0 - hf.y)'} + 0.02) * (exp(-dd * dd) + 1e-3) * (0.1 + nd * nd);
    nLow += nlw * w; Ei += s1.rgb * w; V += s2.xyz * w; Rc += s0 * w; ws += w; } }\n  `;
      }
      return s;
    });
    if (/\b(best|bf|bv|br)\b/.test(b.replace('} else if (best < 1e8) { Ei = bf; V = bv; Rc = br; } else {', '')))
      throw new Miss('best');
    b = rep(
      b,
      '} else if (best < 1e8) { Ei = bf; V = bv; Rc = br; } else {',
      `} else { var best = 1e9; for (var j = 0; j < 4; j++) { let cc = clamp(vec2i(hb) + vec2i(j & 1, j >> 1), vec2i(0), lim); let s1 = textureLoad(t1, cc, 0); if (s1.w >= 59500.0) { continue; } let dd = abs(s1.w - d) * tol; if (dd < best) { best = dd; Ei = s1.rgb; V = textureLoad(t2, cc, 0).xyz; Rc = textureLoad(t0, cc, 0); } } if (!(best < 1e8)) {`,
    );
    const i = b.indexOf('if (!(best < 1e8)) {'),
      e = close(b, i + 20);
    return b.slice(0, e) + ' }' + b.slice(e);
  });
}

const PROJ =
  'fn ltProj(p: vec3f) -> vec3f { let z = dot(p, ltF.fwd.xyz); let q = vec2f(dot(p, ltF.right.xyz) / ltF.right.w, dot(p, ltF.up.xyz) / ltF.up.w) / max(z, 1e-4) + ltF.jit.xy; return vec3f((q.x * 0.5 + 0.5) * ltF.res.x, (0.5 - q.y * 0.5) * ltF.res.y, z); }';
const SPLIT = `
fn ltSkView(p: vec3f) -> vec3f { return vec3f(dot(p, ltF.right.xyz) * (0.5 * ltF.res.x / ltF.right.w), dot(p, ltF.up.xyz) * (-0.5 * ltF.res.y / ltF.up.w), dot(p, ltF.fwd.xyz)); }
fn ltSkMid() -> vec2f { return vec2f((ltF.jit.x * 0.5 + 0.5) * ltF.res.x, (0.5 - ltF.jit.y * 0.5) * ltF.res.y); }
`;
const withSplit = (c) => {
  need(c, PROJ);
  return c.includes('fn ltSkView(') ? c : c + SPLIT;
};
function occlusion(c, N, head = 'for (var i = 0; i < aoN; i++) {') {
  c = withSplit(c);
  return inFn(c, 'shade_', (b) =>
    loop(b, head, (body) => {
      exactly(
        body,
        'let fi = (f32(i) + 0.5) / f32(aoN); let an = f32(i) * 2.39996 + jit * 6.2832; let rr = sqrt(fi) * 0.9;',
        'let dir = B * vec3f(cos(an) * rr, sin(an) * rr, sqrt(1.0 - rr * rr));',
        'let uq = fract(f32(i) * 0.37 + jit * 1.7); let len = aoR * (0.03 + 0.97 * uq * uq * sqrt(uq));',
        'let q = ltProj(p + n * fw * 1.5 + dir * len);',
        'let dz = q.z - dAt(q.xy); if (dz > fw * 0.5) { occ += 1.0 - smoothstep(aoR * 0.6, aoR * 1.5, dz); }',
      );
      let s = `let ltSkJ = vec2f(cos(jit * 6.2832), sin(jit * 6.2832)); let ltSkO = ltSkView(p + n * fw * 1.5); let ltSkC = ltSkMid();
  let ltSkX = ltSkView(B[0] * ltSkJ.x + B[1] * ltSkJ.y); let ltSkY = ltSkView(B[1] * ltSkJ.x - B[0] * ltSkJ.y); let ltSkZ = ltSkView(B[2]);\n  `;
      for (let i = 0; i < N; i++) {
        const rr = Math.sqrt((i + 0.5) / N) * 0.9,
          an = i * 2.39996;
        s += `{ let dir = ltSkX * ${lit(Math.cos(an) * rr)} + ltSkY * ${lit(Math.sin(an) * rr)} + ltSkZ * ${lit(Math.sqrt(1 - rr * rr))};
    let uq = fract(${lit(i * 0.37)} + jit * 1.7); let len = aoR * (0.03 + 0.97 * uq * uq * sqrt(uq));
    let w = ltSkO + dir * len; let dz = w.z - dAt(w.xy / max(w.z, 1e-4) + ltSkC); if (dz > fw * 0.5) { occ += 1.0 - smoothstep(aoR * 0.6, aoR * 1.5, dz); } }\n  `;
      }
      return s;
    }),
  );
}
const CONTACT = 'fn contact(p: vec3f, n: vec3f, L: vec3f, fw: f32, cl: f32, jit: f32, N: i32) -> f32 {';
function contactBody(N) {
  let s = `let ltSkO = ltSkView(p + n * fw); let ltSkL = ltSkView(L); let ltSkC = ltSkMid(); let st = cl / ${N}.0;\n`;
  for (let i = 0; i < N; i++)
    s += `  { let tt = st * (${i}.0 + jit) + fw; let w = ltSkO + ltSkL * tt; let q = w.xy / max(w.z, 1e-4) + ltSkC;
    if (w.z <= 0.0 || any(q < vec2f(0)) || any(q >= ltF.res.xy)) { return 1.0; }
    let dz = w.z - dAt(q); if (dz > fw * 0.8 && dz < cl * 0.35) { return smoothstep(0.3, 1.0, tt / cl); } }\n`;
  return s + '  return 1.0;\n';
}
function contacts(c, N) {
  c = withSplit(c);
  need(c, CONTACT);
  exactly(
    fnAt(c, 'contact').body,
    'for (var i = 0; i < min(N, 12); i++) { let tt = cl * (f32(i) + jit) / f32(N) + fw; let q = ltProj(p + n * fw + L * tt);',
    'if (q.z <= 0.0 || any(q.xy < vec2f(0)) || any(q.xy >= ltF.res.xy)) { break; }',
    'let dz = q.z - dAt(q.xy); if (dz > fw * 0.8 && dz < cl * 0.35) { return smoothstep(0.3, 1.0, tt / cl); } }',
    'return 1.0;',
  );
  const SUN = 'contact(p, n, L, fw, fw * 24.0, jit, select(4, i32(ltK6(3).w), clean))';
  const n = Math.min(N, 12),
    head = (m) => CONTACT.replace('fn contact', `fn ltSkContact${m}`);
  c = rep(c, SUN, `ltSkContact${n}(p, n, L, fw, fw * 24.0, jit, ${n})`);
  const rest = [...c.matchAll(/(?<![\w.])contact\(([^;]*?), jit, ([^)]*)\)/g)],
    total = (c.match(/(?<![\w.])contact\s*\(/g) || []).length - 1;
  if (!Number.isInteger(n) || n < 0) throw new Miss('N');
  if (rest.length === total && rest.every((m) => m[2] === '4'))
    c = c.replace(/(?<![\w.])(?<!fn )contact\(/g, 'ltSkContact4(');
  for (const m of new Set([n, 4])) c += `\n${head(m)}\n  ${contactBody(m)}}\n`;
  return c;
}

function around(c) {
  const m = /for \(var i = 0; i < (\d+); i\+\+\) \{/.exec(fnAt(c, 'tlAround').body);
  if (!m) throw new Miss('around');
  const N = +m[1];
  if (!(N > 0 && N <= 12)) throw new Miss('N');
  return inFn(c, 'tlAround', (b) =>
    loop(b, m[0], (body) => {
      const t = body
          .replace(/\/\/[^\n]*/g, '')
          .replace(/\s+/g, ' ')
          .trim(),
        num = '(-?[\\d.]+)';
      const re = new RegExp(
        `^let a = f32\\(i\\) \\* ${num}; let r = r0 \\* \\(${num} \\+ ${num} \\* f32\\(i & 1\\)\\) \\+ ${num}; let q = clamp\\(px \\+ vec2i\\(round\\(vec2f\\(cos\\(a\\), sin\\(a\\)\\) \\* r\\)\\), vec2i\\(0\\), mx\\); ` +
          `if \\((abs\\(g_depth\\(q\\) - g\\.depth\\) > [^;{}]*)\\) \\{ continue; \\} let B = textureLoad\\(gt_albedo, q, 0\\); if \\(([^;{}]*)\\) \\{ continue; \\} ` +
          `let n = normalize\\(textureLoad\\(gt_normal, q, 0\\)\\.xyz \\+ (vec3f\\([^)]*\\))\\); let c = dot\\(n, g\\.n\\); if \\(([^;{}]*)\\) \\{ continue; \\} ` +
          `((?:let \\w+ = [^;{}]*; )*)((?:\\w+ \\+= [^;{}]*; ?)+)$`,
      );
      const x = re.exec(t);
      if (!x) throw new Miss('around');
      const [step, r1, r2, r3] = x.slice(1, 5).map(Number),
        [c1, c2, eps, c3, lets, adds] = x.slice(5);
      if (
        ![step, r1, r2, r3].every(Number.isFinite) ||
        /(?<![\w.])(i|a|q|continue|break|return)\b/.test([c1.replace('g_depth(q)', ''), c2, c3, lets, adds].join(' '))
      )
        throw new Miss('around');
      const acc = [...adds.matchAll(/(\w+) \+= ([^;]*);/g)]
        .map((a) => `${a[1]} += select(${a[1] === 'N' ? 'vec3f(0)' : '0.0'}, ${a[2]}, ltSkOk);`)
        .join(' ');
      if (
        !/var N = g\.n;/.test(b) ||
        [...adds.matchAll(/(\w+) \+=/g)].some((a) => a[1] !== 'N' && !new RegExp(`var ${a[1]} = [\\w.]+;`).test(b))
      )
        throw new Miss('acc');
      let pre = '',
        post = '';
      for (let i = 0; i < N; i++) {
        const a = i * step;
        pre +=
          `let ltSkR${i} = r0 * ${lit(r1 + r2 * (i & 1))} + ${lit(r3)}; let ltSkQ${i} = clamp(px + vec2i(round(vec2f(${lit(Math.cos(a))}, ${lit(Math.sin(a))}) * ltSkR${i})), vec2i(0), mx); ` +
          `let ltSkD${i} = g_depth(ltSkQ${i}); let ltSkB${i} = textureLoad(gt_albedo, ltSkQ${i}, 0); let ltSkN${i} = textureLoad(gt_normal, ltSkQ${i}, 0).xyz;\n`;
        post += `{ let r = ltSkR${i}; let B = ltSkB${i}; let n = normalize(ltSkN${i} + ${eps}); let c = dot(n, g.n); let ltSkOk = !(${c1.replace('g_depth(q)', `ltSkD${i}`)}) && !(${c2}) && !(${c3}); ${lets}${acc} }\n`;
      }
      return pre + post;
    }),
  );
}

function traceCuts(c) {
  return inFn(c, 'trace_', (b) => {
    const A = 'if (w0 > cut && !(rb > 0 && rm > 0.05)) {',
      H = 'let held = rb > 0 && rm > 0.05; if (ydOn()) { V = ydVis(V, o, p, n, disk, jit, cut, w0, held); }',
      Z = 'if (rsOn() && !held) { V.x = 1.0;';
    need(b, A, H, Z);
    const i = b.indexOf(A),
      e = close(b, i + A.length - 1),
      z = b.indexOf(Z),
      mid = b.slice(e, z).replace(/\/\/[^\n]*/g, '');
    if (z < e || /\bV\b(?!\.x = )/.test(b.slice(i, e)) || /\b(held|rb|rm)\s*[-+*/]?=[^=]/.test(mid.replace(H, '')))
      throw new Miss('V');
    if (/\bV\b(?!\.[yz] = )/.test(mid.replace(H, '').replace('V = vec3f(1);', ''))) throw new Miss('V');
    const yv = fnAt(c, 'ydVis').body;
    if (
      /\bV0\b/.test(yv.replace('var V = V0;', '')) ||
      /\bV\b(?!\.[xz] = )/.test(
        yv
          .replace('var V = V0;', '')
          .replace(/return V;/g, '')
          .replace(
            'else if (!rsOn()) { let a = select(0.0, other, other > cut); V.x = mix(V.x, (V.x * a + v * m.x) / (a + m.x), on); }',
            '',
          ),
      )
    )
      throw new Miss('V');
    return rep(b, A, 'if (w0 > cut && !(rb > 0 && rm > 0.05) && !rsOn()) {');
  });
}

function allowF(k, c) {
  const f = k.split('.')[0];
  if (
    f === 'cam' ||
    f === 'right' ||
    f === 'up' ||
    f === 'fwd' ||
    f === 'res' ||
    f === 'jit' ||
    f === 'lights' ||
    f === 'tier'
  )
    return false;
  return !(k === 'yd.0' && c === 0);
}
function allowU(k, c) {
  if (k === 'job' || k === 'gridD' || (k === 'sunC' && c < 3) || (k === 'grpC.5' && c === 3)) return false;
  const m = /^grpC\.(\d+)$/.exec(k);
  return !(m && +m[1] < 2);
}
function tableFor(L, samples, allow, skip) {
  const A = new Uint8Array(L.n),
    K = [];
  for (const [k, e] of L.map)
    for (let c = 0; c < 4; c++) {
      K[e.i + c] = e.t;
      A[e.i + c] = allow(k, c) && !skip?.[e.i + c] ? 1 : 0;
    }
  return still(samples.map(u32), A, K);
}

const MOVING =
  /^(cam|camera|camPos|camDelta|eye|right|up|fwd|forward|view|viewProj|vp|res|hres|qres|size|dims|screen|jit|jitter|time|frame|misc)$/i;
/*                                                                     */
export function otherUniforms(code) {
  const out = [],
    C = code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
  for (const m of C.matchAll(/((?:@\w+\s*\([^)]*\)\s*)+)var\s*<\s*uniform\s*>\s*(\w+)\s*:\s*([^;]+);/g)) {
    const g = /@group\s*\(\s*(\d+)u?\s*\)/.exec(m[1]),
      b = /@binding\s*\(\s*(\d+)u?\s*\)/.exec(m[1]);
    if (!g || !b) continue;
    const at = +g[1] + '.' + +b[1],
      name = m[2],
      ty = m[3].replace(/\s/g, '');
    if (at === '0.0' || at === '0.1' || name === 'ltU' || name === 'ltF') continue;
    let L = null;
    if (/^\w+$/.test(ty) && !/^vec4/.test(ty)) L = layoutOf(code, ty);
    else {
      const W = layoutOf(code + `\nstruct LtSkWrap { w: ${ty} }`, 'LtSkWrap');
      if (W) L = { n: W.n, map: new Map([...W.map].map(([k, e]) => [k.slice(2), e])) };
    }
    if (L && L.map.size) out.push({ name, at, L });
  }
  return out;
}
/* 
                                                                                                        
                                                                                             
                                                                                                           
 */
export function specialize(
  code,
  entry,
  O,
  samples,
  wide = 0,
  { lean = true, stale = null, plain = false, more = [] } = {},
) {
  const TF = tableFor(
    O.F,
    samples.map((s) => s.F),
    allowF,
    stale,
  );
  const TU = tableFor(
    O.U,
    samples.map((s) => s.U),
    allowU,
  );
  const uF = new Set(),
    uU = new Set(),
    ks = [knownFrom(O.F, TF, uF, 'ltF'), knownFrom(O.U, TU, uU, 'ltU')];
  const X = [];
  for (const { name, at, L } of more) {
    const S = samples.map((s) => s.X?.get(at));
    if (S.some((v) => !v || v.length < L.n)) continue;
    const T = tableFor(
      L,
      S.map((v) => new Float32Array(v.buffer, v.byteOffset, L.n)),
      (k) => !MOVING.test(k.split('.')[0]),
    );
    const used = new Set();
    X.push({ name, at, L, T, used });
    ks.push(knownFrom(L, T, used, name));
  }
  const known = (p, c) => {
    for (const k of ks) {
      const r = k(p, c);
      if (r) return r;
    }
    return null;
  };
  const pin = (i) => {
    if (!TF.on[i]) return null;
    uF.add(i);
    return TF.f[i];
  };
  const pinX = (name, k, c) => {
    const x = X.find((x) => x.name === name),
      e = x?.L.map.get(k);
    if (!e || !x.T.on[e.i + c]) return null;
    x.used.add(e.i + c);
    return x.T.f[e.i + c];
  };
  let kinds = -1,
    src = code;
  if (plain) {
    /*           */
  } else if (entry === 'shade_') {
    let k = wide;
    for (const s of samples) k |= kindsOf(O, s.F, perPixel(O, s.U, s.F));
    const a = attempt(src, (x) => liveKinds(x, k)),
      b = attempt(a, (x) => yardKinds(x, k));
    if (b !== src) {
      src = b;
      kinds = k;
    }
    if (lean) {
      src = attempt(src, upsample);
      src = attempt(src, around);
      const c0 = TF.on[O.k6] ? TF.f[O.k6] : null,
        r0 = TF.on[O.rig + 55] ? TF.f[O.rig + 55] : null;
      const clean = c0 === null || (c0 > 0.5 && r0 === null) ? null : c0 > 0.5 && !(r0 > 0.5);
      if (
        clean !== null &&
        [
          'let aoN = select(4, clamp(i32(ltK6(3).z), 1, 12), clean);',
          'let clean = ltClean();',
          'fn ltClean() -> bool { return ltF.k6[0].x > 0.5 && !ltRigOn(); }',
          'fn ltRigOn() -> bool { return ltF.rig[13].w > 0.5; }',
          'fn ltK6(i: i32) -> vec4f { return ltF.k6[i]; }',
        ].every((x) => src.includes(x))
      ) {
        const ao = clean ? (TF.on[O.k6 + 14] ? Math.min(12, Math.max(1, Math.trunc(TF.f[O.k6 + 14]))) : null) : 4;
        const cs = clean ? (TF.on[O.k6 + 15] ? Math.trunc(TF.f[O.k6 + 15]) : null) : 4;
        const GATED = 'for (var i = 0; i < select(aoN, 0, shadow_on()); i++) {';
        let head;
        if (src.includes(GATED) && src.includes('fn shadow_on() -> bool { return shadow_u.k0.x > 0.0; }')) {
          const on = pinX('shadow_u', 'k0', 0);
          if (on !== null && !(on > 0)) head = GATED;
        }
        let used = false;
        if (ao) {
          const x = attempt(src, (y) => occlusion(y, ao, head));
          if (x !== src) {
            src = x;
            used = true;
            if (clean) pin(O.k6 + 14);
          }
        }
        if (cs !== null) {
          const x = attempt(src, (y) => contacts(y, Math.max(0, cs)));
          if (x !== src) {
            src = x;
            used = true;
            if (clean) pin(O.k6 + 15);
          }
        }
        if (used) {
          pin(O.k6);
          if (c0 > 0.5) pin(O.rig + 55);
        }
      }
    }
  } else if (entry === 'trace_') src = attempt(src, traceCuts);
  const R = fold(src, entry, known, OPT);
  if (!R) return null;
  return {
    code: R.code,
    gU: guard(TU, uU),
    gF: guard(TF, uF),
    gX: X.filter((x) => x.used.size).map((x) => ({ at: x.at, name: x.name, g: guard(x.T, x.used) })),
    kinds,
    cut: src !== code,
  };
}
/* 
                                                                                                               
                                                                        
                                                                                                                      
 */
export async function buildShotKernels(core, shots, pc = {}) {
  const __all = shots;
  if (shots.length > 1 && !globalThis.__pipesOpt?.noone)
    shots = [
      {
        key: shots[0].key,
        frames: function* () {
          for (const s of __all) yield* s.frames();
        },
      },
    ];
  const t0 = performance.now(),
    src = core.sources,
    O = offsets(src.shade);
  if (!O) return null;
  const made = new Map(),
    stats = { kernels: 0, failed: 0, hits: 0, misses: 0, ms: 0, sampleMs: 0, folded: [] },
    most = pc.shotKernelsMax ?? 16;
  const compile = (code, entry, like) => {
    let p = made.get(code);
    if (!p) {
      if (stats.kernels >= most) return null;
      stats.kernels++;
      made.set(
        code,
        (p = core.build(code, entry, like).catch((e) => {
          stats.failed++;
          console.warn('lighting: shot kernel skipped. ' + String(e.message || e).slice(0, 300));
          return null;
        })),
      );
    }
    return p;
  };
  const want = [['shade', 'shade_', 'S']];
  if (pc.shotTrace !== false && sameLayout(O, src.trace)) want.push(['trace', 'trace_', 'T']);
  const lean = pc.shotUnroll !== false;
  const kinds = new Map();
  const about = (code, which) => {
    let k = kinds.get(code);
    if (k) return k;
    k = { ok: !!code && (code === src[which] || sameLayout(O, code)), more: [] };
    if (k.ok && which === 'shade' && pc.shotOthers !== false)
      try {
        k.more = otherUniforms(code);
      } catch {
        k.more = [];
      }
    kinds.set(code, k);
    return k;
  };
  const sourceOf = (p, which, entry) =>
    core.sourceOf && p !== undefined ? (p ? core.sourceOf(p, entry) : null) : src[which];
  const sets = new Map();
  for (const sh of shots)
    sets.set(
      sh.key,
      (() => {
        const samples = [];
        let wide = 0,
          stale = null,
          drawn = true;
        const t1 = performance.now();
        const __k = sh.__id && __gpu.kernGet(sh.__id, src);
        if (__k)
          try {
            // the first probed frame still runs, for wrappers that set something up on it
            const f0 = sh.frames().next().value,
              s0 = core.probe(f0.run),
              out = {};
            let fit = true;
            for (const [which, entry, at] of want) {
              if (which === 'trace' && pc.shotTrace !== 'all' && !(s0.F[O.rig + 55] > 0.5)) continue;
              const base = s0[at],
                code = sourceOf(base, which, entry),
                key = code && __gpu.srcKey(code),
                mine = __k.filter((v) => v.which === which);
              const v = mine.find((v) => v.base === key);
              if (
                !v ||
                mine.length !== 1 ||
                !holds(v.gF, u32(s0.F)) ||
                !holds(v.gU, u32(s0.U)) ||
                v.gX.some((x) => !s0.X.get(x.at) || !holds(x.g, s0.X.get(x.at)))
              ) {
                fit = false;
                break;
              }
              v.basePipe = base;
              (out[which] ||= []).push(v);
            }
            if (fit && Object.values(out).flat().length === __k.length) {
              for (const w in out)
                for (const v of out[w]) {
                  v.base = v.basePipe;
                  v.p = compile(v.code, v.entry, v.base);
                }
              for (const w in out) out[w] = out[w].filter((v) => v.p);
              __gpu.kernCount(true);
              return out;
            }
          } catch {}
        if (__gpu.kernOn()) __gpu.kernCount(false);
        try {
          for (const f of sh.frames()) {
            const s = core.probe(f.run);
            samples.push(s);
            if (!s.drawn) drawn = false;
            if (f.stale) {
              const g = u32(core.probe(f.run, 0, 0.123456).F),
                h = u32(s.F);
              stale ||= new Uint8Array(g.length);
              for (let i = 0; i < g.length; i++) if (g[i] !== h[i]) stale[i] = 1;
            }
            if (f.wide) {
              const w = core.probe(f.run, 1.5);
              wide |= kindsOf(O, w.F, perPixel(O, w.U, w.F)) & ~MANY;
            }
          }
        } catch (e) {
          console.warn('lighting: shot kernels skipped. ' + e.message);
          return {};
        }
        stats.sampleMs += performance.now() - t1;
        if (!samples.length) return {};
        const out = {};
        for (const [which, entry, at] of want) {
          if (which === 'trace' && pc.shotTrace !== 'all' && !(samples[0].F[O.rig + 55] > 0.5)) continue;
          const list = (out[which] = []);
          const by = new Map();
          for (const s of samples) {
            const p = s[at];
            if (!by.has(p)) by.set(p, []);
            by.get(p).push(s);
          }
          for (const [base, part] of by) {
            const code = sourceOf(base, which, entry),
              k = about(code, which);
            if (!k.ok) continue;
            const extra = which === 'shade' && drawn ? k.more : [];
            const make = (o) => {
              try {
                return specialize(code, entry, O, part, wide, { more: extra, ...o });
              } catch (e) {
                console.warn('lighting: ' + e.message);
                return null;
              }
            };
            const v = make({ lean, stale }) || make({ stale, plain: true });
            if (v && (v.p = compile(v.code, entry, base))) {
              v.base = base;
              if (v.cut || v.gX.length)
                v.p = v.p.then(async (p) => {
                  if (p) return p;
                  for (const o of [
                    v.cut ? { stale, plain: true } : null,
                    v.gX.length ? { stale, plain: true, more: [] } : null,
                  ]) {
                    const w = o && make(o),
                      q = w && (await compile(w.code, entry, base));
                    if (q) {
                      Object.assign(v, { gU: w.gU, gF: w.gF, gX: w.gX, kinds: w.kinds });
                      return q;
                    }
                  }
                  return null;
                });
              list.push(v);
            }
          }
        }
        return out;
      })(),
    );
  for (const s of sets.values())
    for (const w in s) {
      for (const v of s[w]) {
        v.pipe = await v.p;
        v.code = v.p = null;
      }
      s[w] = s[w].filter((v) => v.pipe);
      for (const v of s[w]) for (const x of v.gX) if (!stats.folded.includes(x.name)) stats.folded.push(x.name);
    }
  made.clear();
  kinds.clear();
  stats.ms = Math.round(performance.now() - t0);
  stats.sampleMs = Math.round(stats.sampleMs);
  const fits = (G, X) => {
    for (const x of G) {
      const b = X?.get(x.at);
      if (!b || !b.r.ok || !holds(x.g, b.u)) return false;
    }
    return true;
  };
  return {
    stats,
    pick(key, U, F, which, X, runs) {
      const L = sets.get(shots !== __all && __all.some((s) => s.key === key) ? shots[0].key : key)?.[which];
      if (!L || !L.length) return null;
      const u = u32(U),
        f = u32(F);
      for (const v of L) {
        if (runs !== undefined && v.base !== undefined && v.base !== runs) continue;
        if (!holds(v.gF, f) || !holds(v.gU, u) || !fits(v.gX, X)) continue;
        if (v.kinds >= 0 && kindsOf(O, F, perPixel(O, U, F)) & ~v.kinds) continue;
        stats.hits++;
        return v.pipe;
      }
      stats.misses++;
      return null;
    },
  };
}
/* 
                                                                                                     
                                                                                                              
                                                                                                                  
                                                                               
 */
export function attachShotKernels(host, ctx, shots, { isolate }) {
  const pc = shotKernelsOn(ctx.config),
    core = host.core;
  if (!pc || !core?.probe || !core.sources || globalThis.__recordPipes || globalThis.__lightBake) {
    settleWatch();
    return;
  }
  host.specialize = async (E) => {
    host.specialize = null;
    if (!E?.run) {
      settleWatch();
      return;
    }
    let job = null,
      undo = null;
    try {
      undo = isolate();
      const most = pc.shotSamples ?? Math.max(12, Math.min(48, Math.floor(400 / shots.length)));
      job = buildShotKernels(
        core,
        shots
          .filter((s) => s.shot?.id !== 'wide')
          .map((s) => ({
            key: s.area,
            __id: s.i + ':' + s.shot?.id,
            frames: function* () {
              const len = s.info.t1 - s.info.t0,
                n = Math.max(8, Math.min(most, Math.ceil(len * 10)));
              for (let k = 0; k <= n; k++) {
                const t = s.info.t0 + Math.max(0, Math.min(len - 1e-3, (len * k) / n)),
                  c = E.camAt(t),
                  odd = k % 2 === 1;
                const plain = (f) => {
                  const fi = ((k * 7) % 61) + 1;
                  f.frameIndex = f.frame = fi;
                  f.reset = false;
                  f.still = odd;
                  f.tPrev = odd ? t : t - 1 / 60;
                  f.authored = true;
                  f.camera.jitter = [((k * 0.618) % 1) - 0.5, ((k * 0.382) % 1) - 0.5];
                  f.camera.camDelta = odd ? [0, 0, 0] : [0.01, 0.02, -0.01];
                };
                yield { run: () => E.run(t, c, plain), wide: k % 2 === 0, stale: k % 6 === 0 || k === n };
                if (k % 8 === 4) {
                  const e = Math.max(0.5, s.area.radius * 0.05),
                    at = [c.position[0] + e, c.position[1] - e * 0.7, c.position[2] + e * 1.3],
                    first = k % 16 === 4;
                  const moved = { ...c, position: at, fovY: c.fovY * 1.04 };
                  yield {
                    run: () =>
                      E.run(t, moved, (f) => {
                        plain(f);
                        f.authored = false;
                        f.reset = first;
                        f.still = !first;
                        f.tPrev = first ? t : t - 1 / 60;
                        f.frameIndex = f.frame = k + 101;
                        const irr = f.sun.irradiance.map((v, j) => v * (0.97 - j * 0.01));
                        f.sun = { ...f.sun, irradiance: irr };
                        f.sunColor = irr;
                        f.exposure *= 1.03;
                      }),
                  };
                }
              }
            },
          })),
        pc,
      );
    } catch (e) {
      console.warn('lighting: shot kernels off. ' + e.message);
    }
    try {
      undo?.();
    } catch (e) {
      console.warn('lighting: ' + e.message);
    }
    core.forgetProbe();
    settleWatch();
    try {
      core.shotKernels = await job;
      if (core.shotKernels && host.stats) host.stats.shotKernels = core.shotKernels.stats;
    } catch (e) {
      console.warn('lighting: shot kernels off. ' + e.message);
    }
  };
}
