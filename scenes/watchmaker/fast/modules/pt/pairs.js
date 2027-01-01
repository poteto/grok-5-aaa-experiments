const PLAIN = 'vec3 envSpecular(vec3 r,float rough){return envFar(r,rough);}';
const FULL =
  /float gEvHit=0\.0;\nuniform highp sampler2D uEvRad;\nvec3 envSpecular\(vec3 r,float rough\)\{\nvec3 far=envFar\(r,rough\);\n[^}]*\n\}/;

export function shared(full, plain) {
  const m = FULL.exec(full);
  if (!m || full.includes('vfk')) return null;
  if (full.slice(0, m.index) + PLAIN + full.slice(m.index + m[0].length) !== plain) return null;
  if ((full.match(/\bgEvHit\b/g) || []).length !== (m[0].match(/\bgEvHit\b/g) || []).length) return null;
  return (
    full.slice(0, m.index) +
    'flat in int vfk;\n' +
    m[0].replace('vec3 far=envFar(r,rough);\n', 'vec3 far=envFar(r,rough);\nif(vfk==1)return far;\n') +
    full.slice(m.index + m[0].length)
  );
}
export function tag(vs, i) {
  const m = /void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/.exec(vs);
  if (!m) return null;
  return vs.slice(0, m.index) + 'flat out int vfk;\n' + m[0] + ` vfk = ${i};` + vs.slice(m.index + m[0].length);
}

export function pairs(list, want = () => true, metal = false) {
  const out = metal ? wraps(list) : [],
    plains = list.filter((e) => e.fs.includes(PLAIN));
  for (const a of list) {
    if (!a.fs.includes('uniform highp sampler2D uEvRad;') || !want(a.fs)) continue;
    for (const b of plains) {
      if (b.vs !== a.vs || b.fs.length > a.fs.length || a.fs.length - b.fs.length > 1200 || out.some((p) => p.b === b))
        continue;
      const fs = shared(a.fs, b.fs);
      if (fs && tag(a.vs, 0)) {
        out.push({ a, b, fs });
        break;
      }
    }
  }
  return out;
}
function wraps(list) {
  const out = [],
    M = list.filter((e) => e.fs.length > 30000 && e.fs.includes('vec3 materialLighting' + SIG_L) && tag(e.vs, 0));
  const used = (e) => out.some((p) => p.a === e || p.b === e);
  for (const a of M)
    for (const b of M) {
      if (
        a === b ||
        a.vs !== b.vs ||
        b.fs.length <= a.fs.length ||
        b.fs.length - a.fs.length > 4000 ||
        used(a) ||
        used(b)
      )
        continue;
      const fs = wrapped(a.fs, b.fs);
      if (fs) out.push({ a, b, fs, metal: true });
    }
  return out;
}

export function entries(list, hash, want, metal) {
  return pairs(list, want, metal).map(({ a, b, fs, metal: m }) => {
    const A = a.fs.split('\n'),
      F = fs.split('\n');
    let p = 0;
    while (p < A.length && A[p] === F[p]) p++;
    let q = 0;
    while (q < A.length - p && A[A.length - 1 - q] === F[F.length - 1 - q]) q++;
    const E = [];
    if (p) E.push(p);
    if (A.length - p - q) E.push(-(A.length - p - q));
    E.push(...F.slice(p, F.length - q));
    if (q) E.push(q);
    return {
      m: [
        [a.k, 0],
        [b.k, 1],
      ],
      E,
      h: hash(fs),
      ...(m ? { pt: 1 } : {}),
    };
  });
}

const SIG_S = '(in SurfaceInput si,inout Surface s){',
  SIG_L = '(in SurfaceInput si,inout Surface s,out vec3 diffuseOut){';
const end = (s, i) => {
  let d = 0;
  for (; i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}' && !--d) return i;
  }
  return -1;
};
const fnAt = (s, head) => {
  const a = s.indexOf(head);
  if (a < 0 || s.indexOf(head, a + 1) >= 0) return null;
  const o = a + head.length - 1,
    e = end(s, o);
  return e < 0 ? null : { a, e: e + 1, body: s.slice(o + 1, e) };
};
export const MARK = 'if(vfk==0)return ';
export function wrapped(plain, more) {
  if (more.includes('vfk') || plain.includes('vfk')) return null;
  const S = fnAt(plain, 'void materialSurface' + SIG_S),
    L = fnAt(plain, 'vec3 materialLighting' + SIG_L);
  const WS = fnAt(more, 'void materialSurface' + SIG_S),
    WL = fnAt(more, 'vec3 materialLighting' + SIG_L);
  if (!S || !L || !WS || !WL) return null;
  const cs = /\n(\w+)\(si,s\);\n$/.exec(WS.body),
    cl = /^\n(diffuseOut=vec3\(0\.0\);\n)?vec3 (\w+)=(\w+)\(si,s,diffuseOut\);\n/.exec(WL.body);
  if (!cs || !cl) return null;
  const HS = fnAt(more, 'void ' + cs[1] + SIG_S),
    HL = fnAt(more, 'vec3 ' + cl[3] + SIG_L);
  if (!HS || !HL || HS.body !== S.body || HL.body !== L.body) return null;
  const pre = WS.body.slice(0, cs.index + 1),
    post = WL.body.slice(cl[0].length);
  if (/\breturn\b/.test(pre) || (pre + post).includes(cs[1] + '(') || (pre + post).includes(cl[3] + '(')) return null;
  const rest = (s, cut) => {
    let o = '',
      i = 0;
    for (const c of cut.sort((x, y) => x.a - y.a)) {
      o += s.slice(i, c.a);
      i = c.e;
    }
    return (o + s.slice(i)).split('\n');
  };
  const A = rest(plain, [S, L]),
    B = rest(more, [HS, HL, WS, WL]);
  let k = 0,
    depth = 0,
    open = 0;
  const extra = [];
  for (const l of B) {
    if (k < A.length && l === A[k] && !open) {
      k++;
      for (const c of l) {
        if (c === '{') depth++;
        else if (c === '}') depth--;
      }
    } else {
      if (depth !== 0) return null;
      extra.push(l);
      for (const c of l) {
        if (c === '{') open++;
        else if (c === '}') open--;
      }
    }
  }
  if (k !== A.length || open || extra.some((l) => /^\s*#/.test(l))) return null;
  const smp = extra.find((l) => /^uniform sampler2D \w+;$/.test(l));
  if (!smp) return null;
  const ws = 'void materialSurface' + SIG_S + '\nif(vfk==1){' + pre + '}\n' + cs[1] + '(si,s);\n}';
  const wl =
    'vec3 materialLighting' +
    SIG_L +
    '\n' +
    (cl[1] || '') +
    'vec3 ' +
    cl[2] +
    '=' +
    cl[3] +
    '(si,s,diffuseOut);\n' +
    MARK +
    cl[2] +
    ';\n' +
    post +
    '}';
  if (!(WS.e < WL.a)) return null;
  return (more.slice(0, WS.a) + ws + more.slice(WS.e, WL.a) + wl + more.slice(WL.e)).replace(
    smp,
    smp + '\nflat in int vfk;',
  );
}
