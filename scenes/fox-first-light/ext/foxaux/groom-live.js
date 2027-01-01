let G = null,
  K = null,
  buf = null,
  dev = null,
  last = '',
  ready = false;
const KN = ['k', 'locks', 'fine', 'white', 'ev', 'evW', 'tint', 'dusk'];
const log = { hit: [], miss: [] };
const f = (v) => (Number.isFinite(v) ? v : 0).toFixed(4);

export const live = {
  prepare(P, spec, I) {
    G = spec?.fx?.foxaux?.groom || null;
    log.hit = [];
    log.miss = [];
    buf = null;
    dev = null;
    K = null;
    ready = !!(G?.knobs && G.base > 0 && P?.pts?.byteLength >= 16 * (G.rows + 1));
    if (G?.knobs && !ready) log.miss.push('data');
    if (ready) {
      K = { ...G.knobs };
      last = KN.map((k) => +K[k]).join();
    }
  },
  code(src, label) {
    if (!G || (label !== 'heroStrand' && label !== 'heroBody') || src.includes('fn gxShare(')) return src;
    const anchor = 'fn zoneAt(p: vec3f, nr: vec3f) {';
    if (!src.includes(anchor)) {
      log.miss.push(label + ':zoneAt');
      return src;
    }
    let c = src;
    const may = (a, b, tag) => {
      if (c.includes(a)) {
        c = c.replace(a, () => b);
        log.hit.push(label + ':' + tag);
        return true;
      }
      log.miss.push(label + ':' + tag);
      return false;
    };
    const strand = label === 'heroStrand';
    const R = 'let lq = heads[u.counts.w * 3u + s];';
    const per = strand && G.perStrand && c.includes(R) && c.includes('let anr = ');
    const ramp = `smoothstep(${f(G.ramp[0])}, ${f(G.ramp[1])}, dot(p.xy, vec2f(${f(G.dir[0])}, ${f(G.dir[1])}))) * smoothstep(0.2, 0.26, p.y)`;
    const head = per
      ? `var<private> gxS: vec4f = vec4f(0.0);\nfn gxShare(p: vec3f) -> f32 { return gxS.x; }\n`
      : `fn gxShare(p: vec3f) -> f32 { return ${ramp}; }\n`;
    c = c.replace(anchor, () => head + anchor);
    if (per) {
      const i = c.indexOf('let anr = '),
        e = c.indexOf(';', i) + 1;
      c =
        c.slice(0, e) +
        ' if (!whisk && arrayLength(&heads) > u.counts.w * 3u + s) { gxS = unpack4x8unorm(heads[u.counts.w * 3u + s].w); } ' +
        c.slice(e);
    }
    may('g *= 1.0 - 0.6 * sk;', `g *= 1.0 - 0.6 * sk * mix(1.0, ${f(G.sock)}, gxShare(p));`, 'sock');
    may(
      'g *= 1.0 + 0.4 * rf; s *= 1.0 - 0.45 * rf;',
      `{ let gxr = rf * mix(1.0, ${f(G.ruff)}, gxShare(p)); g *= 1.0 + 0.4 * gxr; s *= 1.0 - 0.45 * gxr; }`,
      'ruff',
    );
    if (c.includes('fn cfEdge(') && c.includes('let d = cfDist(r) + cfP(11).z * (1.0 - face);')) {
      if (per) {
        may(
          'let d = cfDist(r) + cfP(11).z * (1.0 - face);',
          'let gxe = gxS.x; let d = mix(cfDist(r) + cfP(11).z * (1.0 - face), (gxS.y - 0.5) * 0.08, gxe);',
          'dist',
        );
        may(
          'let amt = saturate(E3.y * cfK) *',
          `let amt = mix(1.0, ${f(G.edge)}, gxe) * saturate(E3.y * cfK) *`,
          'amt',
        );
        may(
          'cfM = vec4f(mix(tg * tg * rel, C, stay), amt);',
          'cfM = vec4f(mix(tg * tg * rel, C, mix(stay, max(stay, 0.6), gxe)), amt);',
          'stay',
        );
      } else may('let amt = saturate(E3.y * cfK) *', 'let amt = (1.0 - gxShare(r)) * saturate(E3.y * cfK) *', 'amt');
    }
    if (c.includes('fn cfFace('))
      may(
        'return vec2f(F.x * ring + F.y * tear + F.z * (1.0 + 1.2 * bk) * lip + F.w * (1.0 + 1.3 * bk) * nose,',
        `return vec2f(F.x * ring * ${f(G.ring)} + F.w * 0.6 * (1.0 + 1.3 * bk) * nose,`,
        'face',
      );
    if (strand && ready && !lateHook) c = gainCode(c);
    if (strand && c.includes('var<private> fuB'))
      may(
        'let amt = saturate(f5.x * min(k, 1.0)) * band * keep',
        `let amt = mix(1.0, ${f(G.blend)}, gxShare(anr)) * saturate(f5.x * min(k, 1.0)) * band * keep`,
        'blend',
      );
    return c;
  },
  attach(I) {
    if (ready) {
      buf = I.bufs?.heroPts;
      dev = I.ctx?.renderer?.device;
      (I.world.tunables ||= {}).headfur = K;
    }
    const inf = I?.spec?.fx?.foxaux?.info;
    if (inf?.groom) inf.groom.live = log.hit.length + ' hit' + (log.miss.length ? ', miss ' + log.miss.join(' ') : '');
    if (I?.world) I.world.foxGroom = log;
  },
  uniforms() {
    if (!buf || !dev || !K) return;
    const v = KN.map((k) => +K[k] || 0),
      key = v.join();
    if (key !== last) {
      last = key;
      dev.queue.writeBuffer(buf, 16 * G.base, new Float32Array(v));
    }
  },
  needs: (k) => (k === 'uniforms' ? ready : true),
};

function gainCode(src) {
  if (src.includes('fn gxGain(')) return src;
  let c = src;
  const call = /let l = shadeFur\(/.exec(c),
    col = /var col = l\.c(?: \* (\w+))?;/.exec(c);
  if (
    !call ||
    !col ||
    !c.includes('var<private> gSnow') ||
    !c.includes('let anr = ') ||
    !c.includes('fn zoneAt(p: vec3f, nr: vec3f) {')
  ) {
    log.miss.push('heroStrand:gain');
    return src;
  }
  const other = col[1];
  const fns = `var<private> gxOn: bool = false;
var<private> gxK: vec4f = vec4f(0.0);
var<private> gxK2: vec4f = vec4f(0.0);
var<private> gxA: vec4f = vec4f(0.0);
var<private> gxB: vec4f = vec4f(0.0);
var<private> gxC: vec4f = vec4f(0.0);
var<private> gxD: f32 = 0.0;
var<private> gxM: vec2f = vec2f(0.0);
fn gxLoad(s: u32) {
  if (s >= ${G.nc}u || u.light.w > 0.5) { return; }
  let r = pts[${G.base + 2}u + (s >> 2u)][s & 3u];
  if (r == 0u) { return; }
  let e = pts[${G.rows - 1}u + r];
  gxK = bitcast<vec4f>(pts[${G.base}u]); gxK2 = bitcast<vec4f>(pts[${G.base + 1}u]);
  gxA = (unpack4x8unorm(e.x) - 0.5) * 5.0; gxB = (unpack4x8unorm(e.y) - 0.5) * 5.0; gxC = unpack4x8unorm(e.z); gxM = unpack4x8unorm(e.w).xy;
  gxOn = gxK.x > 0.0;
}
fn gxGain(t: f32) -> f32 {
  if (!gxOn || gSnow > 0.0) { gxD = 0.0; return 1.0; }
  let x = clamp(t, 0.0, 1.0) * 4.0; let i = min(u32(x), 3u); let w = x - f32(i);
  let a1 = select(gxA[min(i + 1u, 3u)], (gxC.x - 0.5) * 5.0, i == 3u); let b1 = select(gxB[min(i + 1u, 3u)], (gxC.y - 0.5) * 5.0, i == 3u);
  let wh = gxC.z;
  gxD = clamp((mix(gxA[i], a1, w) * gxK.y + mix(gxB[i], b1, w) * gxK.z) * mix(1.0, gxK.w, wh) * gxK.x, -2.5, 2.5);
  return max(exp2(gxD + mix(gxK2.x, gxK2.y, wh) - gxK2.w * gxC.w - (2.0 * gxM.x - 0.5) * min(gxK.x, 1.0)), 0.05);
}
`;
  const anchor = 'fn zoneAt(p: vec3f, nr: vec3f) {';
  c = c.replace(anchor, () => fns + anchor);
  {
    const i = c.indexOf('let anr = '),
      e = c.indexOf(';', i) + 1;
    c = c.slice(0, e) + ' if (!whisk) { gxLoad(s); } ' + c.slice(e);
  }
  const at = c.search(/let l = shadeFur\(/);
  c =
    c.slice(0, at) +
    `let gxG: f32 = max(gxGain(t)${other ? ` * ${other}` : ''}, 0.05);
    ` +
    c.slice(at);
  c = c.replace(col[0], () => 'var col = l.c * gxG;');
  log.hit.push('heroStrand:gain');
  const lit = /fn lit\((\w+): vec3f, (\w+): vec3f\) -> Lit \{/.exec(c);
  if (lit && /struct Lit \{ c: vec3f/.test(c)) {
    c = c.replace(
      lit[0],
      () => `fn lit(d: vec3f, a: vec3f) -> Lit {
  var o = gxLit0(d, a);
  if (gxOn && gSnow <= 0.0) {
    let l = dot(o.c, vec3f(0.2126, 0.7152, 0.0722));
    let sc = 1.0 - gxK2.z * clamp(gxD, -0.8, 1.4) * (1.0 - gxC.z);
    o.c = max(mix(vec3f(l), mix(o.c, l * vec3f(1.2, 0.96, 0.8), 0.4 * gxC.w), sc), vec3f(0.0));
    o.c = mix(o.c, l * vec3f(1.25, 0.95, 0.78), gxM.y * min(gxK.x, 1.0));
  }
  return o;
}
fn gxLit0(${lit[1]}: vec3f, ${lit[2]}: vec3f) -> Lit {`,
    );
    log.hit.push('heroStrand:tint');
  }
  return c;
}
const H = (globalThis.__foxHooks ||= []);
const lateHook = {
  name: 'foxauxGroomGain',
  order: 1000,
  code(c, label) {
    const fx = globalThis.__foxInst?.current?.spec?.fx?.foxaux;
    return ready && fx?.groom === G && !fx.off?.includes('groom') && label === 'heroStrand' && typeof c === 'string'
      ? gainCode(c)
      : c;
  },
};
for (let i = H.length - 1; i >= 0; i--) if (H[i]?.name === lateHook.name) H.splice(i, 1);
H.push(lateHook);
