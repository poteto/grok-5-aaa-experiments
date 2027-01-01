let B = null;
const log = { hit: [], miss: [] };
const f = (v) => (Number.isFinite(v) ? v : 1).toFixed(3);
export const live = {
  prepare(P, spec, I) {
    B = spec?.fx?.foxaux?.brush || null;
    log.hit = [];
    log.miss = [];
  },
  code(src, label) {
    if (!B || (label !== 'heroStrand' && label !== 'heroBody') || src.includes('/*brush*/')) return src;
    let c = src;
    const may = (a, b, tag) => {
      if (c.includes(a)) {
        c = c.replace(a, () => b);
        log.hit.push(label + ':' + tag);
      } else log.miss.push(label + ':' + tag);
    };
    if (B.hostFade < 1)
      may(
        'gSock = vec3f(onLeg * (1.0 - smoothstep(0.19, 0.27, y)), onLeg * smoothstep(0.10, 0.19, y) * frame.fm[9].x, pale);',
        `gSock = vec3f(onLeg * (1.0 - smoothstep(0.19, 0.27, y)) * ${f(B.hostFade)}, onLeg * smoothstep(0.10, 0.19, y) * frame.fm[9].x * ${f(B.hostFade)}, pale);`,
        'fade',
      );
    if (label === 'heroStrand' && c.includes('var<private> fuB')) {
      if (B.hostEven < 1)
        may(
          'f4.w * min(k, 1.5) * trunk * same',
          `mix(1.0, ${f(B.hostEven)}, tail) * f4.w * min(k, 1.5) * trunk * same`,
          'even',
        );
      if (B.hostTip < 1)
        may('fuF.z = saturate(tt) * (1.0 - pale);', `fuF.z = ${f(B.hostTip)} * saturate(tt) * (1.0 - pale);`, 'tip');
      if (B.hostUncomb < 1)
        may(
          'let uc = f1.w * min(k, 1.5) * trunk * lod * (1.0 - 0.4 * tail);',
          `let uc = f1.w * min(k, 1.5) * trunk * lod * (1.0 - 0.4 * tail) * mix(1.0, ${f(B.hostUncomb)}, tail);`,
          'uncomb',
        );
      if (B.hostFeather !== 1)
        may(
          'let fe = f3.w * min(k, 1.5) * tail;',
          `let fe = ${f(B.hostFeather)} * f3.w * min(k, 1.5) * tail;`,
          'feather',
        );
    }
    if (label === 'heroStrand' && B.tipFill > 0 && c.includes('var<private> gTail'))
      may(
        'return o * t / dot(t, LW) * u.m2.y * mix(1.0, u.m2.z, pw);',
        `return o * t / dot(t, LW) * u.m2.y * mix(1.0, u.m2.z, pw) * (1.0 + ${f(2 ** B.tipFill - 1)} * pw * gTail);`,
        'tipFill',
      );
    return c === src ? src : c + '\n/*brush*/\n';
  },
  attach(I) {
    if (!B) return;
    const K = I?.world?.tunables?.foreleg;
    if (K && !('foreleg.sock' in (I.spec?.fx?.foxaux?.fur?.tune || {}))) {
      if ('sock' in K) K.sock = B.hostSock;
      if ('flat' in K) K.flat = B.hostFlat;
    }
    const inf = I?.spec?.fx?.foxaux?.info?.brush;
    if (inf) inf.live = log.hit.length + ' hit' + (log.miss.length ? ', miss ' + log.miss.join(' ') : '');
  },
};
