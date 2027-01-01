const LUM = [0.2126, 0.7152, 0.0722];
const balance = (c) => {
  const l = c[0] * LUM[0] + c[1] * LUM[1] + c[2] * LUM[2];
  return c.map((v) => (v / l) * 1);
};

export function builtinLook(engine, shared) {
  const out = [];
  const S = shared.water?.settings || engine.waterDebug?.settings,
    G = engine.waterDebug?.grade,
    post = engine.post?.settings;
  const num = (v) => Number.isFinite(v),
    arr = (v, n) => Array.isArray(v) && v.length >= n;
  const knob = (owner, name, about, [min, max], obj, key, f, { mid = 1, after } = {}) => {
    if (!obj || obj[key] === undefined) return;
    const base = structuredClone(obj[key]);
    const put = (v) => {
      obj[key] = v;
      after?.(v);
    };
    out.push({
      owner,
      name,
      about,
      min,
      max,
      default: mid,
      log: mid === 1,
      set: (k) => put(f(base, k)),
      reset: () => put(structuredClone(base)),
    });
  };
  const scale = (b, k) => b * k;
  const idx =
    (i, g = scale) =>
    (b, k) =>
      b.map((v, j) => (j === i ? g(v, k) : v));
  if (post) {
    if (num(post.exposure))
      knob('lighting', 'exposure', 'exposure, in stops', [-0.4, 0.4], post, 'exposure', (b, k) => b * 2 ** k, {
        mid: 0,
      });
    if (num(post.saturation))
      knob('lighting', 'saturation', 'saturation of the grade (multiplier)', [0.75, 1.3], post, 'saturation', scale);
    if (arr(post.whiteBalance, 3))
      knob(
        'lighting',
        'warmth',
        'white balance of the whole frame, red over blue; higher is warmer',
        [0.82, 1.22],
        post,
        'whiteBalance',
        (b, k) => {
          const w = Math.sqrt(k),
            m = balance([w, 1, 1 / w]);
          return [b[0] * m[0], b[1] * m[1], b[2] * m[2]];
        },
      );
    if (num(post.bloom)) knob('lighting', 'bloom', 'bloom strength (multiplier)', [0.3, 3], post, 'bloom', scale);
    if (num(post.vignette))
      knob('lighting', 'vignette', 'added vignette', [-0.25, 0.25], post, 'vignette', (b, k) => Math.max(0, b + k), {
        mid: 0,
      });
  }
  if (!S) return out;
  if (arr(S.clear, 4))
    knob(
      'lighting',
      'haze',
      'optical path through the water in front of surfaces (multiplier at 12 m)',
      [0.65, 1.5],
      S,
      'clear',
      (b, k) => {
        const e = Math.exp(-12 / b[1]);
        const c = (1 - (1 - b[0] * e) * k) / e;
        return [Math.min(1.2, c), ...b.slice(1)];
      },
    );
  if (num(S.veilGain))
    knob(
      'lighting',
      'veil',
      'brightness of light scattered by the water (multiplier)',
      [0.7, 1.45],
      S,
      'veilGain',
      scale,
    );
  if (arr(S.veilTrim, 3))
    knob(
      'lighting',
      'waterHue',
      'green over blue of open water; higher is greener',
      [0.65, 1.55],
      S,
      'veilTrim',
      (b, k) => {
        const h = Math.sqrt(k);
        return [b[0].slice(), b[1].map((v) => v * h), b[2].map((v) => v / h)];
      },
    );
  if (arr(S.nearColor, 3)) {
    knob(
      'lighting',
      'nearColor',
      'share of neutral colour kept near the lens (multiplier)',
      [0.4, 1.15],
      S,
      'nearColor',
      idx(0, (v, k) => Math.min(1, v * k)),
    );
    const first = out[out.length - 1],
      base = S.nearColor.slice();
    let a = 1,
      r = 1;
    const put = () => {
      S.nearColor =
        a === 1 && r === 1
          ? base.slice()
          : [Math.min(1, base[0] * a), base[1], Math.max(base[1] + 0.5, base[2] * r), ...base.slice(3)];
    };
    first.set = (k) => {
      a = k;
      put();
    };
    first.reset = () => first.set(1);
    out.push({
      owner: 'lighting',
      name: 'nearReach',
      about: 'distance over which that colour survives (multiplier)',
      min: 0.5,
      max: 1.8,
      default: 1,
      log: true,
      set: (k) => {
        r = k;
        put();
      },
      reset: () => {
        r = 1;
        put();
      },
    });
  }
  if (arr(S.nearTint, 4))
    knob('lighting', 'nearTint', 'warmth of light near the lens, red over blue', [0.8, 1.25], S, 'nearTint', (b, k) => {
      const w = Math.sqrt(k);
      return [b[0] * w, b[1], b[2] / w, ...b.slice(3)];
    });
  if (num(S.sunGain)) knob('lighting', 'sun', 'direct sun strength (multiplier)', [0.6, 1.6], S, 'sunGain', scale);
  if (num(S.ambientScale))
    knob('lighting', 'ambient', 'ambient light strength (multiplier)', [0.5, 2], S, 'ambientScale', scale);
  if (num(S.shaftGain))
    knob('lighting', 'shafts', 'strength of light shafts (multiplier)', [0.25, 2.2], S, 'shaftGain', scale);
  if (num(S.causticContrast))
    knob('lighting', 'caustics', 'contrast of the caustic net (multiplier)', [0.35, 1.8], S, 'causticContrast', scale);
  if (num(S.occlusion?.strength))
    knob('lighting', 'occlusion', 'contact shading in crevices (multiplier)', [0.4, 1.8], S, 'occlusion', (b, k) => ({
      ...b,
      strength: b.strength * k,
    }));
  if (num(S.redFloor))
    knob(
      'lighting',
      'redFloor',
      'red floor as a share of green (added)',
      [-0.3, 0.2],
      S,
      'redFloor',
      (b, k) => Math.max(0, b + k),
      { mid: 0 },
    );
  if (arr(S.tone, 4) && G?.setTone)
    knob(
      'lighting',
      'contrast',
      'added to the tone contrast exponents',
      [-0.3, 0.35],
      S,
      'tone',
      (b, k) => [b[0] + k, b[1] + k, ...b.slice(2)],
      { mid: 0, after: (t) => G.setTone(t.slice()) },
    );
  return out;
}
