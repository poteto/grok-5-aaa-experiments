let G = null;
const log = { hit: [], miss: [] };
const f = (v) => (Number.isFinite(v) ? v : 0).toFixed(4);

export const live = {
  prepare(P, spec, I) {
    G = spec?.fx?.foxaux?.groom || null;
    log.hit = [];
    log.miss = [];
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
    if (per && G.dusk > 0) {
      const lit = /fn lit\((\w+): vec3f, (\w+): vec3f\) -> Lit \{/.exec(c);
      if (lit && /struct Lit \{ c: vec3f/.test(c) && c.includes('var<private> gSnow')) {
        c = c.replace(
          lit[0],
          () => `fn lit(d: vec3f, a: vec3f) -> Lit {
  var o = gxLit0(d, a);
  if (gxS.z > 0.0 && u.light.w < 0.5) {
    let lw = vec3f(0.2126, 0.7152, 0.0722); let ld = max(dot(d, lw), 0.0); let la = max(dot(a, lw), 0.0);
    let sun = ld / max(ld + la, 1e-6);
    let k = gxS.z * (1.0 - saturate(gSnow));
    let l = dot(o.c, lw);
    o.c = mix(o.c, l * vec3f(1.2, 0.96, 0.8), 0.4 * k) * exp2(-${f(G.dusk)} * k * mix(0.75, 1.3, sun));
  }
  return o;
}
fn gxLit0(${lit[1]}: vec3f, ${lit[2]}: vec3f) -> Lit {`,
        );
        log.hit.push(label + ':dusk');
      } else log.miss.push(label + ':dusk');
    }
    if (strand && c.includes('var<private> fuB'))
      may(
        'let amt = saturate(f5.x * min(k, 1.0)) * band * keep',
        `let amt = mix(1.0, ${f(G.blend)}, gxShare(anr)) * saturate(f5.x * min(k, 1.0)) * band * keep`,
        'blend',
      );
    return c;
  },
  attach(I) {
    const inf = I?.spec?.fx?.foxaux?.info;
    if (inf?.groom) inf.groom.live = log.hit.length + ' hit' + (log.miss.length ? ', miss ' + log.miss.join(' ') : '');
    if (I?.world) I.world.foxGroom = log;
  },
};
