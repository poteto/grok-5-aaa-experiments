export const spdPaveOn = (tune) => +(tune?.spd_pave ?? 1) !== 0;

const EDGE = /* wgsl */ `
var<private> spdXa: vec3f; var<private> spdXc: vec3f; var<private> spdYa: vec3f; var<private> spdYc: vec3f;
var<private> spdR0: vec3f;
fn spdBite(t: f32, a: vec3f, c: vec3f) -> f32 {
  let q = min(abs(t - a.x) * a.z, 1.0);
  return max(a.y * pow(1.0 - q * q, 0.7), c.y * max(1.0 - abs(t - c.x) * c.z, 0.0));
}
struct SpdSide { a: vec3f, c: vec3f, r: vec2f };

fn spdChip(t: f32, side: f32, len: f32) -> SpdSide {
  let o = srfNaveFloorF0; var bite = 0.0; var fresh = 0.0;
  var S: SpdSide; S.a = vec3f(0.0, 0.0, 1.0); S.c = S.a; var near = 1e9; var wc = 1e9;
  let cs = 0.14; let c0 = floor(t / cs - 0.5);
  for (var i = 0; i <= 1; i++) {
    let c = c0 + f32(i); let r = hash33(vec3f(c, side * 7.0 + o.id * 1.31, o.id * 0.173));
    if (r.x > o.dmg * 1.15) { continue; }
    let at = (c + 0.25 + 0.5 * r.y) * cs; let sz = min(-log(max(1.0 - r.z * 0.97, 0.02)), 3.0);
    let dep = 0.004 + 0.01 * sz; let wid = min(dep * (1.6 + 1.8 * fract(r.x * 13.7)), 0.1);
    let q = abs(t - at) / wid;
    if (abs(t - at) - wid < near) { near = abs(t - at) - wid; S.a = vec3f(at, dep, 1.0 / wid); }
    if (q < 1.0) {
      let b = dep * pow(1.0 - q * q, 0.7);
      if (b > bite) {
        bite = b; fresh = fract(r.y * 7.31); near = -1.0 - b; S.a = vec3f(at, dep, 1.0 / wid);
      }
    }
  }
  if (o.bite.z > 0.0 && abs(o.bite.x - side) < 0.5) {
    let at = o.bite.y * len; let q = (t - at) / o.bite.w;
    if (abs(q) < 1.0) {
      let jag = (vnoise(vec2f(t * 45.0, o.id)) - 0.5) * 0.35 + (vnoise(vec2f(t * 130.0, o.id)) - 0.5) * 0.15;
      let b = o.bite.z * max(pow(1.0 - abs(q), 0.6 + 0.5 * step(0.0, q)) + jag * (1.0 - abs(q)), 0.0);
      if (b > bite) {
        bite = b; fresh = 1.0; S.c = vec3f(at, b / max(1.0 - abs(q), 0.02), 1.0 / o.bite.w); wc = -1.0;
      }
    }
    else if (abs(t - at) - o.bite.w < 0.05) { S.c = vec3f(at, o.bite.z, 1.0 / o.bite.w); wc = abs(t - at) - o.bite.w; }
  }
  if (min(t, len - t) < 0.15) { let i = select(0, 1, t > len * 0.5);
    let r = hash33(vec3f(f32(i) + 31.0, side * 3.0 + o.id * 0.71, 9.0));
    let at = select(0.0, len, i == 1); let dep = (0.015 + 0.05 * r.y * r.y) * step(r.x, o.dmg * 1.6);
    let wid = max(dep * (1.2 + r.z), 1e-4); let q = abs(t - at) / wid;
    if (q < 1.0) { let b = dep * (1.0 - q); if (b > bite) { bite = b; fresh = r.z; S.c = vec3f(at, dep, 1.0 / wid); } }
    else if (dep > 0.0 && abs(t - at) - wid < wc) { S.c = vec3f(at, dep, 1.0 / wid); }
  }
  S.r = vec2f(bite, fresh); return S;
}

fn spdEdgeNear(l: vec2f) -> f32 {
  let o = srfNaveFloorF0; let e = select(l, o.sz - l, l > o.sz * 0.5);
  let raw = min(e.x, e.y); if (raw > 0.16) { return raw; }
  let ex = e.x - spdR0.x - spdBite(l.y, spdXa, spdXc); let ey = e.y - spdR0.y - spdBite(l.x, spdYa, spdYc);
  let rr = o.arris * 1.5; let q = max(vec2f(rr) - vec2f(ex, ey), vec2f(0.0));
  return select(min(ex, ey), rr - length(q), q.x > 0.0 && q.y > 0.0) + spdR0.z;
}

fn spdEdgeSet(l: vec2f) -> vec3f {
  let o = srfNaveFloorF0;
  let far = l > o.sz * 0.5; let e = select(l, o.sz - l, far);
  let raw = min(e.x, e.y);
  let cx = select(o.cut.x, o.cut.y, far.x); let cy = select(o.cut.z, o.cut.w, far.y);
  var ex = e.x - o.gap * (1.0 - 0.7 * cx); var ey = e.y - o.gap * (1.0 - 0.7 * cy); var fr = 0.0;
  spdR0 = vec3f(e.x - ex, e.y - ey, 0.0);
  let z3 = vec3f(0.0, 0.0, 1.0); spdXa = z3; spdXc = z3; spdYa = z3; spdYc = z3;
  if (raw > 0.16) { return vec3f(raw, 0.0, raw); }
  let wob = (tnoise(l * 3.0 + o.off * 5.0) - 0.5) * 0.006 * (1.0 - max(cx, cy)); spdR0.z = wob;
  if (e.x < 0.14) {
    let S = spdChip(l.y, select(0.0, 1.0, far.x), o.sz.y); let k = vec3f(1.0, 1.0 - cx, 1.0); spdXa = S.a * k;
    spdXc = S.c * k;
    let c = S.r * vec2f(1.0 - cx, 1.0); ex -= c.x; if (c.x > 0.002) { fr = c.y; } }
  if (e.y < 0.14) {
    let S = spdChip(l.x, select(2.0, 3.0, far.y), o.sz.x); let k = vec3f(1.0, 1.0 - cy, 1.0); spdYa = S.a * k;
    spdYc = S.c * k;
    let c = S.r * vec2f(1.0 - cy, 1.0); ey -= c.x; if (c.x > 0.002 && ey < ex) { fr = c.y; } }
  let rr = o.arris * 1.5; let q = max(vec2f(rr) - vec2f(ex, ey), vec2f(0.0));
  let d = select(min(ex, ey), rr - length(q), q.x > 0.0 && q.y > 0.0);
  return vec3f(d + wob, fr, raw);
}
`;

const TAP = /* wgsl */ `
fn spdTap(p: vec2f, l: i32, dx: vec2f, dy: vec2f) -> vec4f {
  let a = dot(dx, dx); let b = dot(dy, dy); let k = sqrt(max(max(a, b) / (max(min(a, b), 1e-14) * 9.0), 1.0));
  return textureSampleGrad(srfTex, anisoSamp, p, l, select(dx * k, dx, a > b), select(dy * k, dy, b >= a));
}
`;

const fnText = (s, n) => {
  const i = s.indexOf(`fn ${n}(`);
  if (i < 0) return '';
  const j = s.indexOf('\n}', i);
  return j < 0 ? '' : s.slice(i, j + 2);
};
const sum = (t) => {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h >>> 0;
};

const EDGE_SUM = 2302637556;

function replacesWater(s) {
  const f = fnText(s, 'srfNaveFloorWater').replace(/\/\/.*$/gm, '');
  if (!f.includes('let k = srfNaveFloorWet();') || !f.includes('if (k <= 0.0 || live <= 0.0) { return w; }'))
    return false;
  const rest = f
    .slice(f.indexOf('{') + 1)
    .replace('if (k <= 0.0 || live <= 0.0) { return w; }', '')
    .replace(/if \(clay > 0\.5\) \{[^{}]*\}/, '')
    .replace(/return mix\(w, (vec4f\([^;]*), w\.w\), k\);/g, '$1')
    .replace(/srfNaveFloorW = (vec4f\([^;]*), w\.x\);/g, '$1');
  if (/(?<![.\w])w\b/.test(rest) || /\breturn\b/.test(rest) || /\bk\s*=/.test(rest.replace('let k =', '')))
    return false;
  const uses = s.match(/\bsrfNaveFloorW\b(?!\s*[:=])(\.\w+)?/g) || [];
  return uses.every((u) => /\.[xyz]+$/.test(u));
}

export function spdPave(src) {
  let s = src;
  const W = /let W4 = srfNaveFloorWater\(wp, ((?:srfClayAFloor|fwFloor)\([^)]*\)), fclay, fpx\);/;
  const m = W.exec(s);
  if (
    m &&
    (s.match(/\bW4\b/g) || []).length === (s.match(/\bW4\.[xyz]\b/g) || []).length + 1 &&
    replacesWater(s) &&
    (!m[1].startsWith('srfClayAFloor') || s.includes('if (clay > 0.5 && k > 0.0 && live > 0.0) {'))
  ) {
    s = s.replace(
      W,
      () =>
        `var spdW = vec4f(0.0); if (srfNaveFloorWet() < 1.0 || fclay > 0.5 || fpx <= 0.0) { spdW = ${m[1]}; } let W4 = srfNaveFloorWater(wp, spdW, fclay, fpx);`,
    );
  }
  const RIM = 'if (rim) { h += srfNaveFloorRim(srfNaveFloorEdge(l).x, srfNaveFloorCrack(l)); }';
  const L = [
    [
      'let span = 0.012; let st = span / 4.0;',
      'let span = 0.012; let st = span / 4.0;\n        if (rimmed) { _ = spdEdgeSet(l + ray * 0.004); }',
    ],
    ['let E = srfNaveFloorEdge(l);', 'let E = spdEdgeSet(l);'],
    [
      'let hx = srfNaveFloorRim(srfNaveFloorEdge(lx).x, srfNaveFloorCrack(lx)); let hy = srfNaveFloorRim(srfNaveFloorEdge(ly).x, srfNaveFloorCrack(ly));',
      'let hx = srfNaveFloorRim(spdEdgeNear(lx), srfNaveFloorCrack(lx)); let hy = srfNaveFloorRim(spdEdgeNear(ly), srfNaveFloorCrack(ly));',
    ],
  ];
  let add = '';
  const Hf = fnText(s, 'srfNaveFloorH');
  if (
    L.every(([a]) => s.includes(a)) &&
    Hf.includes(RIM) &&
    sum(fnText(s, 'srfNaveFloorChip') + fnText(s, 'srfNaveFloorEdge')) === EDGE_SUM &&
    s.includes('let v = toL * si.v.xz; let ray = ') &&
    s.includes('let rimmed = ')
  ) {
    s = L.reduce((t, [a, b]) => t.replace(a, () => b), s);
    const from = s.indexOf('if (rimmed) { _ = spdEdgeSet(l + ray * 0.004); }'),
      to = s.indexOf('} else if (p.y >=', from);
    if (to > from) {
      s = s.slice(0, from) + s.slice(from, to).replace(/\bsrfNaveFloorH\(/g, 'spdH(') + s.slice(to);
      add +=
        EDGE +
        Hf.replace('fn srfNaveFloorH(', 'fn spdH(').replace(
          RIM,
          'if (rim) { h += srfNaveFloorRim(spdEdgeNear(l), srfNaveFloorCrack(l)); }',
        ) +
        '\n';
    } else
      s = s
        .replace(L[1][1], () => L[1][0])
        .replace(L[2][1], () => L[2][0])
        .replace(L[0][1], () => L[0][0]);
  }
  const i = s.indexOf('if (gVary.x < -3.5 && si.n.y > 0.3 && dot(nfF.T, nfF.T) > 0.5) {'),
    j = s.indexOf('} else if (p.y >=', i);
  if (
    i > 0 &&
    j > i &&
    s.includes(
      'fn srfNaveFloorTap(p: vec2f, l: i32, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(srfTex, anisoSamp, p, l, dx, dy); }',
    )
  ) {
    s = s.slice(0, i) + s.slice(i, j).replace(/\bsrfNaveFloorTap\(/g, 'spdTap(') + s.slice(j);
    add += TAP;
  }
  return s + add;
}

export function spdPaveHook(engine, tune) {
  const r = engine?.renderer;
  if (!spdPaveOn(tune) || !r?._srcOf || r.spdPave) return;
  const of = r._srcOf,
    memo = (r.spdPave = new Map());
  r._srcOf = function (m) {
    const w = m?.wgsl;
    if (!w || w.length < 32000) return of.call(this, m);
    let o = memo.get(w);
    if (o === undefined) {
      o = w;
      if (w.includes('fn srfNaveFloorEdge(') || w.includes('= srfNaveFloorWater('))
        try {
          o = spdPave(w);
        } catch (e) {
          o = w;
        }
      memo.set(w, o);
    }
    return of.call(this, o === w ? m : { ...m, wgsl: o });
  };
}
