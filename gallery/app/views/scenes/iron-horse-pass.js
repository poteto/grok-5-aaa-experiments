const RAMP = ['#e8452c', '#f59a23', '#e8d53a', '#5cc46a', '#2f9fd8', '#5b5bd6'];
let E = null,
  W = null,
  LIB = null;

const isEng = (e) => e && e.T && e.T.depth && e.T.hdr && e.U && e.skip && typeof e.skip.add === 'function';

async function findEngine(ctx) {
  const g = ctx.win.__tex2;
  if (g && isEng(g.eng)) return g.eng;
  let P;
  try {
    P = (await ctx.module('core/engine.js')).Engine.prototype;
  } catch {
    return null;
  }
  let got = null;
  const undo = [];
  for (const k of Object.getOwnPropertyNames(P)) {
    const d = Object.getOwnPropertyDescriptor(P, k);
    if (k === 'constructor' || typeof d.value !== 'function') continue;
    const f = d.value;
    P[k] = function () {
      got = got || this;
      return f.apply(this, arguments);
    };
    undo.push(() => {
      P[k] = f;
    });
  }
  try {
    await ctx.host.redraw(1);
  } finally {
    undo.forEach((u) => u());
  }
  return isEng(got) ? got : null;
}

let held = null;
function hold(skip = [], cache = false) {
  if (held) return;
  held = { skip: [], cache: null };
  const S = E.swift;
  if (!cache && S && S.O && 'on' in S.O) {
    held.cache = S.O.on;
    S.O.on = 0;
  }
  for (const k of skip)
    if (!E.skip.has(k)) {
      E.skip.add(k);
      held.skip.push(k);
    }
}
function drop() {
  if (!held) return;
  for (const k of held.skip) E.skip.delete(k);
  if (held.cache !== null && E.swift && E.swift.O) E.swift.O.on = held.cache;
  held = null;
}
function reset() {
  if (!E) return;
  if (E.swift && typeof E.swift.reset === 'function') E.swift.reset();
  E.reset = true;
}

function library() {
  if (LIB) return LIB;
  LIB = { fns: new Map(), decl: new Map() };
  const src = E.ctx && E.ctx.commonWGSL;
  if (typeof src !== 'string') return LIB;
  const m = W.parse(src);
  let rest = '',
    at = 0;
  for (const f of m.fns.values()) {
    LIB.fns.set(f.name, m.code.slice(f.start, f.end));
    rest += m.code.slice(at, f.start) + '\n';
    at = f.end;
  }
  rest += m.code.slice(at);
  rest = rest.replace(/\bstruct\s+(\w+)\s*\{[^}]*\}\s*;?/g, (s, n) => {
    LIB.decl.set(n, s);
    return '';
  });
  for (const s of rest.split(';')) {
    const r = /(?:^|[\s>])(?:const|var|override|alias)\s*(?:<[^>]*>)?\s*(\w+)/.exec(s);
    if (r && !/@/.test(s)) LIB.decl.set(r[1], s.trim() + ';');
  }
  return LIB;
}
function declared(m) {
  const s = new Set([...m.fns.keys(), ...m.structs.keys(), ...m.alias.keys(), ...m.globals.map((g) => g.name)]);
  for (const r of m.code.matchAll(/\b(?:const|var|override)\s*(?:<[^>]*>)?\s*(\w+)/g)) s.add(r[1]);
  return s;
}
function borrow(code, need) {
  const L = library(),
    have = declared(W.parse(code));
  let add = '';
  const walk = (txt) => {
    for (const id of txt.match(/(?<![.\w])[A-Za-z_]\w*/g) || []) {
      if (have.has(id)) continue;
      const t = L.fns.get(id) || L.decl.get(id);
      if (!t) continue;
      have.add(id);
      add += '\n' + t + '\n';
      walk(t);
    }
  };
  walk(need);
  return { code: code + add + '\n' + need, has: (n) => have.has(n) };
}
const known = (m, n) => m.fns.has(n) || library().fns.has(n);

function edit(code, name, fn) {
  const m = W.parse(code),
    f = m.fns.get(name);
  if (!f) return null;
  const b = fn(W.bodyOf(m, f), f);
  return b == null ? null : m.code.slice(0, f.body[0] + 1) + '\n' + b + '\n' + m.code.slice(f.body[1]);
}

const isComp = (r) =>
  !r.compute &&
  r.fs &&
  !r.zfmt &&
  r.targets.length === 1 &&
  r.desc.layout !== 'auto' &&
  /\bfn\s+rayAt\s*\(/.test(r.fs) &&
  /\btDepth\b/.test(r.fs) &&
  !/Fog/.test(r.fsEntry || '');

const GEO = `
fn vmD(q: vec2i) -> f32 { return textureLoad(tDepth, clamp(q, vec2i(0), vec2i(frame.res.xy) - 1), 0); }
fn vmP(q: vec2i, d: f32) -> vec3f { return worldAt((vec2f(q) + 0.5) * frame.res.zw, d) - frame.camPos.xyz; }
fn vmSide(q: vec2i, s: vec2i, d: f32, c: vec3f) -> vec3f {
  let a = vmD(q + s); let b = vmD(q - s);
  let ea = select(1e30, abs(2.0 * a - vmD(q + 2 * s) - d), a > 0.0);
  let eb = select(1e30, abs(2.0 * b - vmD(q - 2 * s) - d), b > 0.0);
  if (ea > 1e29 && eb > 1e29) { return vec3f(0.0); }
  if (ea <= eb) { return vmP(q + s, a) - c; }
  return c - vmP(q - s, b);
}
fn vmN(q: vec2i, d: f32, c: vec3f, v: vec3f) -> vec3f {
  var n = cross(vmSide(q, vec2i(1, 0), d, c), vmSide(q, vec2i(0, -1), d, c));
  let l = length(n);
  if (!(l > 1e-12)) { return v; }
  n /= l;
  return select(n, -n, dot(n, v) < 0.0);
}
fn vmWide(q: vec2i, c: vec3f, v: vec3f, n0: vec3f, t: f32) -> vec3f {
  let k = max(2, i32(frame.res.y * 0.012));
  let lim = t * 0.08;
  var ax = vec3f(0.0); var ay = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let s = vec2i(select(0, k * (1 - 2 * (i & 1)), i < 2), select(0, k * (1 - 2 * (i & 1)), i >= 2));
    let d = vmD(q + s);
    if (d <= 0.0) { continue; }
    var e = vmP(q + s, d) - c;
    if (length(e) > lim) { continue; }
    e *= f32(1 - 2 * (i & 1));
    if (i < 2) { ax += e; } else { ay -= e; }
  }
  var n = cross(ax, ay);
  let l = length(n);
  if (!(l > 1e-12)) { return n0; }
  n /= l;
  return select(n, -n, dot(n, v) < 0.0);
}
fn vmOcc(q: vec2i, c: vec3f, n: vec3f, t: f32) -> f32 {
  let r = frame.res.y * 0.05;
  let fy = length(vec3f(frame.viewProjNJ[0].y, frame.viewProjNJ[1].y, frame.viewProjNJ[2].y));
  let wr = r / frame.res.y * 2.0 / fy * t;
  let a0 = ign(vec2f(q)) * 6.2832;
  var o = 0.0;
  for (var i = 0; i < 10; i++) {
    let u = (f32(i) + 0.5) / 10.0;
    let a = a0 + f32(i) * 2.39996;
    let s = q + vec2i(vec2f(cos(a), sin(a)) * (r * u * u + 1.5));
    let d = vmD(s);
    if (d > 0.0) {
      let e = vmP(s, d) - c;
      let l = length(e);
      o += max(dot(n, e / max(l, 1e-6)) - 0.15, 0.0) * (1.0 - smoothstep(wr * 0.5, wr * 1.5, l));
    }
  }
  return clamp(1.0 - o / 10.0 * 2.0, 0.0, 1.0);
}
`;

const GAIN = { lighting: '1.0', bounce: '1.0' };
const BOUNCE = `var H = G; H.onTrain = 0.0;
  giGeo(p, giN, giRay, t, 1.0, 1.0, 0.0);
  _ = giApply(c0, H);
  let b = max(mix(vec3f(lum(vmB)), vmB, 0.8), vec3f(0.0)) * mix(0.35, 1.0, vmOcc(q, c, n, t));
  let s = max(lum(frame.sunE.rgb), 0.05);
  let y = max(lum(b) / s, 1e-5);
  let o = 1.5 * pow(y, 0.75);
  return b * (o / (1.0 + 1.3 * o)) / y;`;
function lightCode(code, kind) {
  const m = W.parse(code);
  const has = (n) => m.fns.has(n);
  if (!has('worldAt') || !has('rayAt') || !has('ign') || !has('lum')) return null;
  const warp = has('owBack') && /var<private>\s*owOff/.test(m.code);
  const geo = has('bd_geo') && m.structs.has('BG');
  const bg = geo ? new Set(m.structs.get('BG').map((x) => x.name)) : new Set();
  const traced = geo && has('giApply') && /var<private>\s*giN\b/.test(m.code);
  let src = m.code,
    body;
  const sun = known(m, 'groundSun')
    ? 'groundSun(p, n)'
    : known(m, 'sunVis')
      ? 'sunVis(p, n)'
      : has('sunVisVolume')
        ? 'sunVisVolume(p + n * (0.3 + t * 0.004))'
        : null;
  if (!sun) return null;
  let pre = '';
  if (traced) {
    const f = m.fns.get('giApply'),
      b = W.bodyOf(m, f);
    const at = /let\s+E0\s*=[^;]*;/.exec(b);
    if (
      !at ||
      !/let\s+I1\s*=/.test(b) ||
      !/let\s+D0\s*=/.test(b) ||
      !/let\s+key\s*=/.test(b) ||
      !/let\s+sc\s*=/.test(b) ||
      !/var\s+bnc\s*=/.test(b)
    )
      return null;
    if (
      kind === 'bounce' &&
      !(
        bg.has('onTrain') &&
        has('giGeo') &&
        m.fns.get('giGeo').params.length === 7 &&
        /var<private>\s*giRay\b/.test(m.code)
      )
    )
      return null;
    const i = at.index + at[0].length;
    src = edit(
      src,
      'giApply',
      (x) => x.slice(0, i) + ` vmI = I1; vmB = bnc; vmS = frame.sunE.rgb * key * sc; return c0;`,
    );
    pre = 'var<private> vmI: vec3f; var<private> vmB: vec3f; var<private> vmS: vec3f;';
    body =
      kind === 'bounce'
        ? BOUNCE
        : `giN = normalize(mix(n, w, 0.5));
  _ = giApply(c0, G);
  let ao = vmOcc(q, c, n, t);
  let nl = max(dot(n, frame.sunDir.xyz), 0.0);
  var vis = 0.0;
  if (nl > 0.0) { vis = ${sun}; }
  let e = vmS * (nl * vis) + vmI * mix(0.3, 1.0, ao); let y = lum(e) / max(lum(frame.sunE.rgb), 0.05); return e * 0.9 / (1.0 + y * 0.5);`;
  } else {
    if (kind === 'bounce' || !known(m, 'field') || !known(m, 'fieldE')) return null;
    const occ = known(m, 'trainOcc') ? 'trainOcc(p, n)' : '1.0';
    const tb = known(m, 'trainBounce') ? 'trainBounce(p, n)' : 'vec3f(0.0)';
    const cloud = bg.has('s') ? '(1.0 - G.s)' : '1.0';
    const gain = (has('bk_sun') ? 'bk_sun()' : '1.0') + (bg.has('boost') ? ' * exp2(clamp(G.boost, -2.0, 1.5))' : '');
    const onT = bg.has('onTrain') ? 'G.onTrain' : '0.0';
    body = `let F = field(p + w * (0.8 + t * 0.004) + vec3f(0.0, 0.6, 0.0));
  let nn = normalize(mix(n, w, 0.35));
  let ao = mix(0.3, 1.0, vmOcc(q, c, n, t)) * mix(${occ}, 1.0, ${onT});
  let A = fieldE(F, nn) * ao + ${tb} * ${onT};
  let nl = max(dot(n, frame.sunDir.xyz), 0.0);
  var vis = 0.0;
  if (nl > 0.0) { vis = ${sun}; }
  return frame.sunE.rgb * (nl * vis * ${cloud} * ${gain}) + A;`;
  }
  const need = `${pre}
${GEO}
fn vmLight(fc: vec2f) -> vec4f {
  let q = vec2i(fc);
  let d = vmD(q);
  if (d <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let uv = fc * frame.res.zw;
  let ray = rayAt(uv, d);
  let t = ray.w;
  let c = vmP(q, d);
  let v = -ray.xyz;
  ${warp ? 'let oq = frame.camPos.xyz + ray.xyz * t; owOff = owBack(oq) - oq;' : ''}
  let p = frame.camPos.xyz + ray.xyz * t${warp ? ' + owOff' : ''};
  let n = vmN(q, d, c, v);
  let w = vmWide(q, c, v, n, t);
  let c0 = max(textureLoad(tScene, q, 0).rgb, vec3f(0.0));
  ${geo ? 'let G = bd_geo(uv, ray);' : ''}
  let k = ${GAIN[kind]} / max(lum(frame.sunE.rgb), 0.05);
  return vec4f(clamp(vmAt(q, c, p, n, w, t, c0${geo ? ', G' : ''}) * k, vec3f(0.004), vec3f(40.0)), 1.0);
}
fn vmAt(q: vec2i, c: vec3f, p: vec3f, n: vec3f, w: vec3f, t: f32, c0: vec3f${geo ? ', G: BG' : ''}) -> vec3f {
  ${body}
}`;
  return borrow(src, need).code;
}

function compSwap(kind) {
  return (code, r, stage) => {
    if (stage !== 'fragment' || !isComp(r)) return null;
    const m = W.parse(code),
      f = W.entry(m, 'fragment', r.fsEntry);
    if (!f || f.params.length !== 1 || f.params[0].builtin !== 'position' || !f.ret || f.ret.loc !== '0') return null;
    const out = lightCode(code, kind);
    return out && edit(out, f.name, () => `return vmLight(${f.params[0].name}.xy);`);
  };
}
function compOk(ctx, kind) {
  if (!E) return false;
  const r = ctx.pipes().find(isComp);
  return !!r && !!compSwap(kind)(r.fs, r, 'fragment');
}

const QUIET = ['plume', 'fx', 'lens', 'bloom'];
const BARE = [...QUIET, 'xopaque', 'fog', 'dynshadow', 'taa'];

function lightMode(id) {
  let late = false;
  return {
    id,
    available: (ctx) => compOk(ctx, id),
    enter() {
      hold(QUIET, true);
    },
    reset() {
      if (E) E.reset = true;
    },
    leave: drop,
    swap: compSwap(id),
    before() {
      late = false;
    },
    afterPass(p) {
      if (p.label === 'composite' && p.colors.length === 1) late = true;
      else if (p.label === 'resolve' || p.label === 'taa') late = false;
    },
    skip(d) {
      return late && d.pass.label !== 'resolve' && d.pass.label !== 'velfix';
    },
    show() {
      return {
        inputs: [{ texture: E.outTex || E.T.hdr }],
        body: `let back = mix(vec3f(0.105, 0.11, 0.12), vec3f(0.06, 0.062, 0.068), uv.y);
  let k = smoothstep(0.0, 0.004, max(c0.r, max(c0.g, c0.b)));
  o = mix(back, enc(film(max(c0.rgb, vec3f(0.0)))), k);`,
      };
    },
  };
}

const NV = 4;
const DENS = `
fn vdH(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn vdR(v: u32) -> vec4f { let h = vdH(v); return vec4f(vec4u(h, h >> 8u, h >> 16u, h >> 24u) & vec4u(255u)) / 127.5 - 1.0; }
fn vdDet(a: vec4f) -> f32 {
  let x = dpdxFine(a); let y = dpdyFine(a);
  let d = x.xz * y.yw - x.yw * y.xz;
  return dot(d, d);
}
struct vdO { @location(0) c: vec4f, @location(1) v: vec2f };
`;
const isSolid = (r) =>
  !r.compute &&
  r.fs &&
  r.tri &&
  r.zwrite &&
  /greater/.test(r.zcmp) &&
  !r.blend &&
  r.targets.length === 2 &&
  r.targets[0] &&
  r.targets[0].format === 'rgba16float' &&
  r.targets[1] &&
  r.targets[1].format === 'rg16float' &&
  r.desc.layout &&
  r.desc.layout !== 'auto';
const densCache = new Map();
function ins(m, f, tag) {
  const decl = [],
    args = [],
    have = {};
  f.params.forEach((p, i) => {
    decl.push(`${p.attrs} ${tag}${i}: ${p.type}`.trim());
    args.push(tag + i);
    for (const l of W.flat(m, p, tag + i)) if (l.builtin) have[l.builtin] = l.path;
  });
  return { decl, args, have };
}
const plain = (m, f, as) =>
  `fn ${as}(${f.params.map((p) => `${p.name}: ${p.type}`).join(', ')})${f.ret ? ' -> ' + f.ret.type : ' '}${m.code.slice(f.body[0], f.body[1] + 1)}`;

function densCode(r) {
  if (!isSolid(r)) return null;
  const fc = r.desc.fragment.constants;
  const key = r.vsEntry + '|' + r.fsEntry + '|' + r.vs + (r.vs === r.fs ? '' : '|' + r.fs);
  if (densCache.has(key)) return densCache.get(key);
  let out = null;
  try {
    const m = W.parse(r.vs),
      f = W.entry(m, 'vertex', r.vsEntry);
    const outs = f && f.ret ? W.flat(m, f.ret, 'vr') : [];
    const pos = outs.find((o) => o.builtin === 'position');
    if (pos && (!fc || !Object.keys(fc).length)) {
      const V = ins(m, f, 'va');
      let vi = V.have.vertex_index,
        ii = V.have.instance_index;
      if (!vi) {
        V.decl.push('@builtin(vertex_index) vvi: u32');
        vi = 'vvi';
      }
      if (!ii) {
        V.decl.push('@builtin(instance_index) vii: u32');
        ii = 'vii';
      }
      const same = r.vs === r.fs;
      const g = same ? W.entry(m, 'fragment', r.fsEntry) : null;
      const used = new Set(outs.filter((o) => o.loc !== undefined).map((o) => parseInt(o.loc)));
      const free = [];
      for (let i = 0; i < 16; i++) if (!used.has(i)) free.push(i);
      const tr = g && g.ret ? W.traits(m, g) : null;
      const keep = !!(
        tr &&
        tr.discard &&
        !tr.writes &&
        !tr.fragDepth &&
        used.size &&
        [...used].every((i) => i >= 0 && i < 16) &&
        outs.every((o) => o.path.startsWith('vr.') && o.path.split('.').length === 2)
      );
      const gone = new Set();
      if (keep && !free.length) {
        const o =
          outs.filter((o) => o.loc !== undefined && !o.interp).pop() || outs.filter((o) => o.loc !== undefined).pop();
        gone.add(o);
        free.push(parseInt(o.loc));
      }
      const n = keep ? Math.min(NV, free.length) : NV;
      const F = keep ? ins(m, g, 'fa') : { decl: [], args: [] };
      const fields = [],
        sets = [],
        dets = [];
      if (keep)
        outs.forEach((o, i) => {
          if (!gone.has(o)) {
            fields.push(`${o.attrs} k${i}: ${o.type}`);
            sets.push(`vo.k${i} = ${o.path};`);
          }
        });
      else {
        fields.push('@builtin(position) k0: vec4f');
        sets.push(`vo.k0 = ${pos.path};`);
      }
      for (let i = 0; i < n; i++) {
        fields.push(`@location(${keep ? free[i] : i}) q${i}: vec4f`);
        sets.push(`vo.q${i} = vdR(vk + ${i}u);`);
        dets.push(`vdDet(vi_.q${i})`);
      }
      let src = m.code;
      const cut = [[f, plain(m, f, 'vdVs')]];
      if (g) cut.push([g, keep ? plain(m, g, 'vdFs') : '']);
      cut.sort((a, b) => b[0].start - a[0].start);
      for (const [x, t] of cut) src = src.slice(0, x.start) + t + src.slice(x.end);
      let call = '';
      if (keep) {
        const byLoc = new Map(outs.map((o, i) => [o.builtin || 'l' + o.loc, gone.has(o) ? null : 'vi_.k' + i]));
        const args = [];
        g.params.forEach((p, i) => {
          const st = m.structs.get(W.typeOf(m, p.type));
          if (st) {
            call += `var fa${i}: ${p.type};\n`;
            for (const l of st) {
              const s = byLoc.get(l.builtin || 'l' + l.loc);
              if (s) call += `fa${i}.${l.name} = ${s};\n`;
            }
          } else {
            const s = byLoc.get(p.builtin || 'l' + p.loc);
            if (s) call += `let fa${i} = ${s};\n`;
            else if (s === null) call += `var fa${i}: ${p.type};\n`;
            else {
              F.decl.push(`${p.attrs} fa${i}: ${p.type}`);
            }
          }
          args.push('fa' + i);
        });
        call += `_ = vdFs(${args.join(', ')});`;
      } else F.decl = [];
      const K = [0, 0.3, 0.35, 0.37, 0.375][n];
      out = `${src}
${DENS}
struct vdV { ${fields.join(', ')} };
@vertex fn ${f.name}(${V.decl.join(', ')}) -> vdV {
  let vr = vdVs(${V.args.join(', ')});
  let vk = vdH(${vi} * 7u + vdH(${ii} + 11u));
  var vo: vdV;
  ${sets.join('\n')}
  return vo;
}
@fragment fn ${r.fsEntry}(${['vi_: vdV', ...(keep ? F.decl.slice(g.params.length) : [])].join(', ')}) -> vdO {
  let d = sqrt((${dets.join(' + ')}) / ${2 * n}.0);
  ${call}
  let area = ${K} / max(d, 1e-9);
  return vdO(vec4f(clamp(log2(max(area, 0.01)), -6.0, 20.0), 0.0, 0.0, 1.0), vec2f(0.0));
}`;
    }
  } catch (e) {
    out = null;
  }
  densCache.set(key, out);
  return out;
}

const DSHOW = `
fn dZ(q: vec2i) -> f32 { return 0.25 / max(L1(q).x, 1e-9); }
fn dP(q: vec2i, z: f32) -> vec3f {
  let s = vec2f(textureDimensions(t1));
  let n = (vec2f(q) + 0.5) / s * 2.0 - 1.0;
  return vec3f(n.x * u[1].x * z, -n.y * u[1].y * z, -z);
}
fn dSide(q: vec2i, d: vec2i, z: f32) -> vec3f {
  let a = dZ(q + d); let b = dZ(q - d);
  let ea = abs(2.0 * a - dZ(q + 2 * d) - z); let eb = abs(2.0 * b - dZ(q - 2 * d) - z);
  if (ea <= eb) { return dP(q + d, a) - dP(q, z); }
  return dP(q, z) - dP(q - d, b);
}
fn dShade(q: vec2i, z: f32) -> f32 {
  let c = dP(q, z);
  var n = cross(dSide(q, vec2i(1, 0), z), dSide(q, vec2i(0, -1), z));
  let l = length(n);
  n = select(vec3f(0.0, 0.0, 1.0), n / max(l, 1e-20), l > 0.0);
  if (dot(n, c) > 0.0) { n = -n; }
  let h = f32(textureDimensions(t1).y);
  let r = h * 0.05;
  let wr = r / h * 2.0 * u[1].y * z;
  let j = fract(52.9829189 * fract(dot(vec2f(q), vec2f(0.06711056, 0.00583715))));
  var o = 0.0;
  for (var i = 0; i < 10; i++) {
    let t = (f32(i) + j) / 10.0;
    let a = j * 6.2832 + f32(i) * 2.39996;
    let s = q + vec2i(vec2f(cos(a), sin(a)) * (r * t * t + 1.5));
    let e = dP(s, dZ(s)) - c;
    let d = length(e);
    o += max(dot(n, e / max(d, 1e-9)) - 0.1, 0.0) * (1.0 - smoothstep(wr * 0.5, wr * 1.5, d));
  }
  let ao = clamp(1.0 - o / 10.0 * 3.0, 0.0, 1.0);
  let k = clamp(dot(n, normalize(vec3f(-0.55, 0.65, 0.5))) * 0.85 + 0.15, 0.0, 1.0);
  return (0.22 + 0.2 * max(n.z, 0.0)) * ao * ao + 0.85 * k * mix(0.5, 1.0, ao);
}`;

let grab = null;
function keepCopy(ctx, enc, src, i) {
  const g = ctx.gpu();
  grab = grab || [];
  let t = grab[i];
  if (!t || t.width !== src.width || t.height !== src.height || t.format !== src.format) {
    if (t) g.N.GPUTexture.destroy.call(t);
    t = grab[i] = g.N.GPUDevice.createTexture.call(g.dev, {
      size: [src.width, src.height],
      format: src.format,
      usage: 0x06,
    });
  }
  g.N.GPUCommandEncoder.copyTextureToTexture.call(enc, { texture: src }, { texture: t }, [src.width, src.height]);
}
function freeCopy(ctx) {
  if (grab) for (const t of grab) if (t) ctx.gpu().N.GPUTexture.destroy.call(t);
  grab = null;
}
const lens = () => {
  const ty = Math.tan(((E.lastCam && E.lastCam.fov) || 0.8) / 2);
  return [ty * (E.iw / E.ih), ty];
};

function densMode() {
  return {
    id: 'density',
    label: 'Triangle density',
    about: 'How tightly triangles are packed on screen',
    legend: { stops: RAMP, from: 'Dense', to: 'Sparse' },
    wait: 'Preparing the triangle view',
    available: (ctx) => !!E && E.T.depth.usage & 1 && E.T.hdr.usage & 1 && ctx.pipes().some(isSolid),
    enter() {
      hold(BARE);
    },
    leave(ctx) {
      drop();
      freeCopy(ctx);
    },
    swap(code, r) {
      return densCode(r);
    },
    afterPass(p, enc, ctx) {
      if (p.label === 'opaque' && p.colorTex[0] && p.depthTex) {
        keepCopy(ctx, enc, p.colorTex[0], 0);
        keepCopy(ctx, enc, p.depthTex, 1);
      }
    },
    show() {
      if (!grab) return null;
      return {
        inputs: [{ texture: grab[0] }, { texture: grab[1] }],
        pre: DSHOW,
        params: lens(),
        body: `o = mix(vec3f(0.105, 0.11, 0.12), vec3f(0.06, 0.062, 0.068), uv.y);
  if (c1.x > 0.0) {
    let z = dZ(px);
    var acc = c0.r * c0.a; var ws = c0.a + 1e-4;
    let r = f32(textureDimensions(t0).y) * 0.014;
    for (var i = 0; i < 16; i++) {
      let a = f32(i) * 2.39996;
      let q = px + vec2i(vec2f(cos(a), sin(a)) * r * sqrt((f32(i) + 0.5) / 16.0));
      let s = L0(q);
      let w = s.a * exp(-abs(dZ(q) / z - 1.0) * 20.0);
      acc += s.r * w; ws += w;
    }
    let v = mix(c0.r, acc / ws, 0.8);
    let col = ramp((v - 1.0) / 9.0);
    o = enc(film(col * col * dShade(px, z) * 1.5));
  }`,
      };
    },
  };
}

const unseen = (d) => d.pass.label === 'opaque' && !!d.pass.rec;
const shape = (id) => ({
  id,
  base: id,
  overlay() {},
  skip: unseen,
  available: () => !!E,
  ...(id === 'wireframe' ? { wait: 'Preparing the wireframe' } : {}),
});

export default {
  async init(ctx) {
    W = ctx.wgsl;
    E = await findEngine(ctx);
  },
  reset,
  geometry: {
    reverseZ: true,
    pass(p) {
      if (p.label === 'opaque') return true;
      if (E && p.depthTex === E.T.depth) return !p.readOnly;
      return false;
    },
    enter() {
      if (E) hold(BARE);
    },
    leave: drop,
  },
  modes: [
    ...['wireframe', 'clay', 'normals', 'depth', 'overdraw'].map(shape),
    lightMode('lighting'),
    lightMode('bounce'),
    densMode(),
  ],
};
