import { leanMem as __leanMem } from './leanmem.js'; /*leanmem*/
//
//
//
//
//
// The per-shot merged geometry that lighting reads once at load (scene._geos in lib/world.js) is dropped too;
//
//
//
//

const KNOWN = /^\(s,\s*t\)\s*=>\s*lifts\[s\]\.at\(t\)$/;
//
const MB_PER_FRAME = 263 / 181;

const zero = () => 0;
const scaled = (A, g) => (t) => A * g(t);
const both = (F) => (s, t) => F[s](t);
const table = (V, hz) => (t) => {
  const x = t * hz,
    n = V.length - 1;
  if (!(x > 0)) return V[0];
  if (x >= n) return V[n];
  const i = Math.round(x);
  if (i / hz === t) return V[i];
  const a = Math.floor(x),
    u = x - a;
  return V[a] + (V[a + 1] - V[a]) * u;
};

function standIn(lift, s, A, t0, nf, hz, glide) {
  const V = new Float64Array(nf);
  for (let f = 0; f < nf; f++) V[f] = lift(s, f / hz);
  const fits = (g) => {
    for (let f = 0; f < nf; f++)
      if (g(f / hz) !== V[f] || g((f + 0.37) / hz) !== lift(s, (f + 0.37) / hz)) return false;
    return true;
  };
  if (fits(zero)) return { f: zero, exact: true };
  if (glide && Number.isFinite(t0) && A > 0) {
    const g = scaled(A, glide(t0, t0 + 1.3, 1.3 * 0.5, 1.3 * 0.6));
    if (fits(g)) return { f: g, exact: true };
  }
  return { f: table(V, hz), exact: false };
}

/*                                                                                                               */
function dropGeometry(scene) {
  const G = scene?._geos;
  if (!G || typeof scene.geometry !== 'function') return 0;
  const seen = new Set();
  let n = 0;
  for (const k of Object.keys(G)) {
    const g = G[k];
    if (!/^\d+\|false\|/.test(k) || !ArrayBuffer.isView(g?.positions)) continue;
    for (const v of Object.values(g))
      if (ArrayBuffer.isView(v) && !seen.has(v.buffer)) {
        seen.add(v.buffer);
        n += v.buffer.byteLength;
      }
    delete G[k];
  }
  return Math.round(n / 1048576);
}

const BAKED = /^\(t,\s*oP,\s*oN\)\s*=>\s*\{\s*const x = clamp\(t \* hz/;
function rebind(b) {
  let D = null;
  const get = () => (D ||= b.mesh.bind(b.rec, b.srec));
  return { pose: (t, P, N) => get().pose(t, P, N), fn: (t, out, rest) => get().deform.fn(t, out, rest) };
}

/*                                                                */
function dropIdleBags(soft) {
  const O = globalThis.__outside || {};
  let n = 0;
  for (const id of Object.keys(soft)) {
    const bags = soft[id]?.solution?.bags,
      movers = soft[id]?.movers;
    if (!bags || !Array.isArray(movers)) continue;
    const C = Object.keys(O.shots || {})
      .map((k) => O[k])
      .find((c) => c?.built?.soft === soft[id]);
    if (!Array.isArray(C?.items)) continue;
    for (const b of Object.values(bags)) {
      const D = b?.bound,
        it = C.items.find((i) => i?.id === 'soft.' + b?.id);
      if (
        !D ||
        typeof D.pose !== 'function' ||
        typeof D.deform?.fn !== 'function' ||
        typeof b.mesh?.bind !== 'function' ||
        !BAKED.test(String(D.pose))
      )
        continue;
      if (!it?.o || it.o.deform || it.charAdopted || C.items.some((i) => i?.o?.deform === D.deform)) continue;
      const L = rebind(b);
      D.pose = L.pose;
      D.deform.fn = L.fn;
      n += (Math.round(((b.rec.frames - 1) / b.rec.hz) * 30) + 1) * D.count * 24;
    }
  }
  return Math.round(n / 1048576) || 0;
}

/*                                              */
/*mb:core*/ import { release as __mbRelease } from './membase.js';
export function freeMem(config, engine) {
  __mbRelease();
  const S = (globalThis.__freeMem = { active: false, mb: 0, estimated: true, freed: [], why: '' });
  const pc = { ...(config?.perfConfig || {}), ...(globalThis.__cfg?.perfConfig || {}) };
  if (pc.freeMem === false || pc.freeMem === 'off') {
    S.why = 'switched off';
    return Promise.resolve(S);
  }
  const run = async () => {
    const g = dropGeometry(engine?.scene);
    if (g > 0) {
      S.mb += g;
      S.active = true;
      S.freed.push({ what: 'cached merged geometry of each shot', mb: g, exact: true });
    }
    const soft = globalThis.__soft || {};
    let glide = null;
    for (const id of Object.keys(soft)) {
      const o = soft[id],
        T = o?.touch;
      if (!T || typeof T.lift !== 'function') continue;
      const nf = o.rec?.nf,
        hz = o.rec?.hz;
      if (!KNOWN.test(String(T.lift).trim()) || !Array.isArray(T.lifts) || !(nf > 1) || !(hz > 0)) {
        S.why = 'unfamiliar contact pass';
        continue;
      }
      glide ||= await import('../outside/soft/lockplan.js').then(
        (m) => (typeof m.glide === 'function' ? m.glide : null),
        () => null,
      );
      const F = T.lifts.map((A, s) => standIn(T.lift, s, A, o.plan?.T?.free?.[s], nf, hz, glide));
      if (!F.every((q) => q.exact)) {
        S.why = 'unfamiliar lift curve';
        continue;
      }
      T.lift = both(F.map((q) => q.f));
      const mb = Math.round(nf * MB_PER_FRAME);
      S.mb += mb;
      S.active = true;
      S.why = '';
      S.freed.push({ what: `contact pass tables of ${id}`, mb, exact: F.every((q) => q.exact) });
    }
    const k = dropIdleBags(soft);
    if (k > 0) {
      S.mb += k;
      S.active = true;
      S.why = '';
      S.freed.push({ what: 'baked frames of bags drawn as rigid models', mb: k, exact: true });
    }
    if (!S.active && !S.why) S.why = 'nothing to release';
    return S;
  };
  return (S.done = run()
    .catch((e) => {
      S.why = String(e?.message || e);
      return S;
    })
    .then((r) => {
      __leanMem();
      return r;
    }));
}
