export const CHAINS = { maxMove: 4, maxStep: 0.04, settle: 2, bloom: true, tone: true };

const BLOOM_KEYS = ['bloomThreshold', 'bloomRadius', 'spread', 'glare'];

function cameraMove(v) {
  const A = v.viewProjNJ,
    B = v.prevViewProjNJ,
    c = v.camPos,
    f = v.camFwd,
    r = v.camRight,
    u = v.camUp;
  const D = Math.min(2000, Math.max(20, v.lens?.[0] || 100));
  let worst = 0;
  for (const [x, y, z] of [
    [0, 0, D],
    [0.6, 0.6, D],
    [-0.6, -0.6, D],
    [0.6, -0.6, D],
    [-0.6, 0.6, D],
  ]) {
    const sx = x * r[3] * u[3],
      sy = y * r[3];
    const p = [0, 1, 2].map((k) => c[k] + (f[k] + r[k] * sx + u[k] * sy) * z);
    const pr = (m) => {
      const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      return [
        (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w,
        (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w,
        w,
      ];
    };
    const a = pr(A),
      b = pr(B);
    if (!(b[2] > 0)) return Infinity;
    worst = Math.max(worst, Math.hypot((a[0] - b[0]) * u[3], a[1] - b[1]) * 540);
  }
  return worst;
}

export function alternateChains(post) {
  const E = post.engine;
  if (!E || typeof post.runTAA !== 'function' || typeof post.runBloom !== 'function') return null;
  const opt = E.options?.speedChains;
  const cfg = { ...CHAINS, ...(opt && typeof opt === 'object' ? opt : {}) };
  const api = (post.speedChains = { cfg, on: opt !== false, n: 0, hold: 0, skipped: 0 });
  const taa = post.runTAA,
    bloom = post.runBloom,
    evo = post.evo,
    tone = evo?.run;
  let fresh = true,
    expo = 0,
    seen = { bloom: null, tone: null },
    frame = null,
    done = {};
  const live = () => api.on && !E.off?.has('speedChains');
  const disturb = () => {
    api.hold = cfg.settle;
  };
  post.runTAA = function (enc, c, v, d, fr, ...rest) {
    const reset = post.resetHistory || !fr.historyValid;
    const out = taa.call(this, enc, c, v, d, fr, ...rest);
    frame = enc;
    done = {};
    if (reset) {
      api.n = 0;
      api.hold = cfg.settle;
      seen = { bloom: null, tone: null };
    } else api.n++;
    const V = fr.frame.views,
      x = post.settings.manualExposure || 0;
    if (V.flashPos?.[3] > 0 || V.flashDir?.[3] > 0 || E.tlState?.flash > 0) disturb();
    if (!(fr.dt > 0) || fr.dt > cfg.maxStep || !(x > 0) || Math.abs(x - expo) > 0.02 * x) disturb();
    expo = x;
    api.move = reset ? 0 : cameraMove(V);
    if (api.move > cfg.maxMove) disturb();
    fresh = api.hold > 0 || !live();
    if (api.hold > 0) api.hold--;
    return out;
  };
  const keep = (k, enc, phase, sig) => {
    const s = seen[k];
    const same = s && s.length === sig.length && s.every((v, i) => v === sig[i]);
    const once = enc === frame && !done[k];
    done[k] = true;
    if (!fresh && cfg[k] && once && same && (api.n & 1) !== phase) {
      api.skipped++;
      return true;
    }
    seen[k] = sig;
    return false;
  };
  post.runBloom = function (enc, src, ...rest) {
    const s = post.settings,
      b = post.bloom?.[0];
    if (b && keep('bloom', enc, 0, [b, E.off?.has('lens'), ...BLOOM_KEYS.map((k) => s[k])])) return b.view;
    return bloom.call(this, enc, src, ...rest);
  };
  if (typeof tone === 'function')
    evo.run = function (enc, src, ...rest) {
      const P = E.evo?.P;
      if (P && evo.on) {
        const sig = [];
        for (const k in P) sig.push(P[k]);
        if (keep('tone', enc, 1, sig)) return;
      } else seen.tone = null;
      return tone.call(this, enc, src, ...rest);
    };
  return api;
}
