const blank = (s) => s.replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
const close = (s, o) => {
  let i = o + 1,
    d = 1;
  while (d && i < s.length) {
    const c = s.charCodeAt(i++);
    if (c === 123) d++;
    else if (c === 125) d--;
  }
  return d ? -1 : i;
};
const no = (w) => {
  throw new Error(w);
};

export function fnAt(s, head) {
  const B = blank(s),
    a = B.indexOf(head);
  if (a < 0 || B.indexOf(head, a + 1) >= 0) no('no ' + head);
  const o = B.indexOf('{', a),
    e = close(B, o);
  if (e < 0) no('end of ' + head);
  return { a, o, e, body: s.slice(o + 1, e - 1) };
}
export const cutOut = (s, list) => {
  let o = '',
    p = 0;
  for (const c of list.slice().sort((x, y) => x.a - y.a)) {
    o += s.slice(p, c.a);
    p = c.e;
  }
  return o + s.slice(p);
};

export const OWN = 'var<private> pcrS: vec3f;';

export function parts(code) {
  const at = code.indexOf(OWN);
  if (at < 0) no('no chunk code');
  const base = code.slice(0, at),
    own = code.slice(at);
  const sh = fnAt(base, 'fn shade(i: VOut) -> GOut {').body;
  const dm = /let pcrR = [^\n]*\n\s*var dwx = [^;]*; var dwy = [^;]*; var dpx = dwx\.xz; var dpy = dwy\.xz;/.exec(sh);
  if (!dm) no('footprint');
  const cm = /pcrS = sunL; pcrM = (amb[^;]*); /.exec(sh);
  if (!cm || !sh.includes('pcrO = outer;')) no('sum');
  const cv = fnAt(own, '@vertex fn cv('),
    cs = fnAt(own, '@vertex fn cvS('),
    bv = fnAt(own, '@vertex fn pcrBakeV('),
    bf = fnAt(own, '@fragment fn pcrBakeF('),
    cf = fnAt(own, '@fragment fn clodFs(');
  if (cf.body.trim() !== 'return pcr_fs(i);') no('entry');
  const g = fnAt(own, 'fn pcr_ground('),
    f = fnAt(own, 'fn pcr_fs(i: CO) -> GOut {');
  const gm =
    /^([\s\S]*?)var gi: VOut; gi\.pos = pos; gi\.gp = wp\.xz; gi\.wp = wp;\s*let G = shade\(gi\);([\s\S]*)$/.exec(
      g.body,
    );
  if (!gm) no('ground');
  const fm = /^([\s\S]*?)pcrFoot = ([^;]*);\s*let G = pcr_ground\(i\.pos, ([^;]*)\);([\s\S]*)$/.exec(f.body);
  if (!fm) no('chunk shading');
  const bm =
    /^([\s\S]*?)var o: PcrG;\s*if \(slot >= i32\(LIST\[PCR_COUNT\]\)\) \{ return o; \}([\s\S]*?)o = pcr_ground\((vec4f\(.*\)), wp\);\s*pcrW\[at\] = o\.s; pcrW\[at \+ 1u\] = o\.a; pcrW\[at \+ 2u\] = o\.n;\s*return o;\s*$/.exec(
      bf.body,
    );
  if (!bm) no('bake');
  if (/\breturn\b/.test(blank(fm[1])) || /\bi\.pos\b/.test(blank(fm[1] + fm[4]))) no('chunk shading shape');
  return {
    base,
    own,
    cv,
    cs,
    bv,
    bf,
    cf,
    g,
    f,
    der: dm[0],
    amb: cm[1],
    pre: gm[1].trim(),
    split: gm[2],
    head: fm[1],
    foot: fm[2],
    at: fm[3],
    tail: fm[4],
    bslot: bm[1],
    bbody: bm[2],
    bpos: bm[3],
  };
}

export const BAKE = 65536;

export function merged(code, half, atw) {
  try {
    const P = parts(code);
    if (/\bpcrB\b/.test(blank(P.head + P.tail + P.foot + P.at)) || !/o\.pcrB = pcrL\[t0 \+ 2u\];/.test(P.cv.body))
      no('bake use');
    let rest = cutOut(P.own, [P.cs, P.bv, P.bf, P.cf, P.f]);
    rest = rest.replace(
      /@vertex fn cv\(\s*@builtin\(vertex_index\)\s*(\w+):\s*u32,\s*@builtin\(instance_index\)\s*(\w+):\s*u32\s*\)\s*->\s*CO/,
      'fn pcr_cv1($1: u32, $2: u32) -> CO',
    );
    if (!rest.includes('fn pcr_cv1(')) no('vertex entry');
    rest = rest
      .replace(/@group\(3\) @binding\(1\)[^\n]*\n/, '')
      .replace('var<storage, read> pcrL: array<vec4f>;', 'var<storage, read> pcrH: array<vec2u>;')
      .replace(/pcrL\[(t0(?: \+ \d+u)?)\]/g, 'pcr_l($1)')
      .replace(/o\.pcrB = pcr_l\(t0 \+ 2u\);/, '');
    if (/\bpcr[LW]\b/.test(blank(rest))) no('bindings');
    return (
      P.base +
      rest +
      `
fn pcr_l(i: u32) -> vec4f { let k = i / 3u; let s = k / 4u; let t = pcrH[((s / ${atw}u) * 2u + ((k >> 1u) & 1u)) * ${atw * 2}u + (s % ${atw}u) * 2u + (k & 1u) + (i % 3u) * ${half}u]; return vec4f(unpack2x16float(t.x), unpack2x16float(t.y)); }
fn pcr_pre(i: CO) -> vec3f {${P.head}pcrFoot = ${P.foot}; return ${P.at}; }
fn pcr_post(i: CO, G: PcrG) -> GOut {${P.head}${P.tail}}
@vertex fn cv(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> CO {
  if (ii < ${BAKE}u) { return pcr_cv1(vi, ii); }
  var o: CO; o.pos = vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.5, 1.0); o.lp = vec3f(0.0, 0.0, 1.0); return o;
}
@fragment fn clodFs(i: CO) -> GOut {
  let bk = i.lp.z > 0.5; var pcrAt: vec3f; var gpos = i.pos; var z: GOut;
  if (bk) {
    let pos = i.pos;${P.bslot}
    if (slot >= i32(LIST[PCR_COUNT])) { return z; }
    ${P.bbody.replace(/let at = [^;]*;/, '')}
    pcrAt = wp; gpos = ${P.bpos};
  } else { pcrAt = pcr_pre(i); }
  let G = pcr_ground(gpos, pcrAt);
  if (bk) { z.color = G.s; z.normal = G.a; return z; }
  return pcr_post(i, G);
}
`
    );
  } catch {
    return null;
  }
}

export function hideOnly(src, mark) {
  const V =
    /@vertex\s+fn\s+cv\(\s*@builtin\(vertex_index\)\s*(\w+):\s*u32,\s*@builtin\(instance_index\)\s*(\w+):\s*u32\s*\)\s*->\s*CO/;
  const S =
    /@vertex\s+fn\s+cvS\(\s*@builtin\(vertex_index\)\s*(\w+):\s*u32,\s*@builtin\(instance_index\)\s*(\w+):\s*u32\s*\)\s*->\s*@builtin\(position\)\s*vec4f/;
  if (
    !V.test(src) ||
    !S.test(src) ||
    !src.includes('var<storage, read> CL:') ||
    !src.includes('var<storage, read> LIST:') ||
    /\bpcr_/.test(src)
  )
    return null;
  return (
    src.replace(V, 'fn pcr_cv0($1: u32, $2: u32) -> CO').replace(S, 'fn pcr_cvS0($1: u32, $2: u32) -> vec4f') +
    `
fn pcr_mine(ii: u32) -> bool { return abs(CL[LIST[ii] * 5u + 4u].w - ${mark}.0) <= 0.1; }
@vertex fn cv(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> CO {
  if (pcr_mine(ii)) { var o: CO; o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  return pcr_cv0(vi, ii);
}
@vertex fn cvS(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  if (pcr_mine(ii)) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  return pcr_cvS0(vi, ii);
}
`
  );
}
