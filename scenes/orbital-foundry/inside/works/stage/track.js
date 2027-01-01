import { L } from './layout.js';
const imp = async (p) => {
  try {
    return await import(new URL(p, import.meta.url).href);
  } catch {
    return null;
  }
};
const v3 = (p) => (p && p.length >= 3 && [p[0], p[1], p[2]].every(Number.isFinite) ? [p[0], p[1], p[2]] : null);
const posOf = (x) => v3(x?.pos || x?.position || x?.at || x);
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
let SRC;
async function source() {
  if (SRC) return SRC;
  const [K, M, C] = await Promise.all([
    imp('../crew/skel.js'),
    imp('../crew/motion/index.js'),
    imp('../crew/index.js'),
  ]);
  let motion = M?.perform ? M : null;
  if (!motion || [].concat(globalThis.__cfg?.crew?.skip || []).includes('motion'))
    motion = (await imp('../crew/fb-motion.js')) || (await imp('../crew/fallback.js')) || motion;
  return (SRC = { K, M: motion, C });
}

export async function track(shot, dur, part, ahead = false) {
  const { K, M, C } = await source();
  const energy = globalThis.__cfg?.crew?.energy ?? 1;
  const cands = [],
    live = ahead ? null : globalThis.__crew?.[shot];
  if (typeof live?.at === 'function') cands.push((t) => live.at(t));
  for (const own of [part?.track, part?.crew?.at, part?.at]) if (typeof own === 'function') cands.push((t) => own(t));
  if (typeof part?.perform === 'function') cands.push((t) => part.perform(shot, t, { energy }));
  if (M?.perform) cands.push((t) => M.perform(shot, t, { energy }));
  const body = (x) => {
    if (!x) return null;
    let S = x.joint ? x : x.solved?.joint ? x.solved : null;
    if (!S && K?.solve && x.pos)
      try {
        S = K.solve(x);
      } catch {}
    const J = S?.joint,
      j = (n) => v3(J?.[n]?.pos);
    const pos = j('pelvis') || posOf(x);
    if (!pos) return null;
    const head = j('head') || add(pos, [0, 0.6, 0]),
      chest = j('chest') || mix(pos, head, 0.5);
    const fl = j('footL'),
      fr = j('footR'),
      feet = fl && fr ? mix(fl, fr, 0.5) : add(pos, add(pos, head, -1), 1.3);
    const d = add(head, pos, -1),
      l = Math.hypot(...d) || 1,
      up = d.map((v) => v / l);
    const m = S?.skin?.chest,
      face = m ? [m[8], m[9], m[10]] : [0, 0, 1];
    const hm = S?.skin?.head,
      look = hm ? [hm[8], hm[9], hm[10]] : face,
      hc = j('head') ? add(add(head, up, 0.08), look, 0.03) : head;
    const limbs = [];
    if (J) {
      const seg = (p, q, r, tag) => {
        const A = j(p),
          B = j(q);
        if (A && B) limbs.push([A, B, r, tag]);
      };
      seg('pelvis', 'chest', 0.17, 'torso');
      seg('chest', 'neck', 0.15, 'torso');
      limbs.push([hc, hc, 0.16, 'head']);
      for (const k of ['L', 'R']) {
        seg('arm' + k, 'fore' + k, 0.07, 'arm' + k);
        seg('fore' + k, 'hand' + k, 0.06, 'fore' + k);
        seg('thigh' + k, 'shin' + k, 0.1, 'leg');
        seg('shin' + k, 'foot' + k, 0.08, 'leg');
      }
    }
    return {
      pos,
      head: add(head, up, 0.1),
      chest,
      feet,
      mid: mix(head, feet, 0.45),
      up,
      face,
      look,
      hc,
      limbs,
      hands: [j('handL') || chest, j('handR') || chest],
      legs: [fl || feet, fr || feet],
    };
  };
  const at0 = (raw, t) => {
    const f = raw(t) || {},
      g = f.perf || f.f || f;
    const s = g.sat || f.sat || g.bag || f.bag || f.deployer?.sat;
    return {
      t,
      a: body(f.a || g.a),
      b: body(f.b || g.b),
      sat: posOf(s),
      satQ: s?.quat?.length === 4 ? Array.from(s.quat) : null,
      dep: g.deployer || f.deployer || null,
      contacts: g.contacts || [],
    };
  };
  for (const raw of cands)
    try {
      const at = (t) => at0(raw, t);
      const n = Math.max(10, Math.round(dur * 6)),
        samples = [];
      for (let i = 0; i <= n; i++) samples.push(at((dur * i) / n));
      if (!samples.some((s) => s.a || s.b)) continue;
      const pick = (s, k) =>
        k === 'sat' ? s.sat : k.includes('.') ? s[k.split('.')[0]]?.[k.split('.')[1]] : s[k]?.chest;
      /*                                                 */
      const path = (k, t, w = 0.8) => {
        let acc = [0, 0, 0],
          ws = 0;
        for (const s of samples) {
          const p = pick(s, k);
          if (!p) continue;
          const q = Math.exp(-(((s.t - t) / w) ** 2));
          acc = add(acc, p, q);
          ws += q;
        }
        if (ws < 1e-6) {
          let best = null;
          for (const s of samples) {
            const p = pick(s, k);
            if (p && (!best || Math.abs(s.t - t) < Math.abs(best.t - t))) best = { t: s.t, p };
          }
          return best?.p || null;
        }
        return acc.map((v) => v / ws);
      };
      const mean = (k, t0 = 0, t1 = dur) => {
        let acc = [0, 0, 0],
          c = 0;
        for (const s of samples)
          if (s.t >= t0 - 1e-6 && s.t <= t1 + 1e-6) {
            const p = pick(s, k);
            if (p) {
              acc = add(acc, p);
              c++;
            }
          }
        return c ? acc.map((v) => v / c) : path(k, (t0 + t1) / 2);
      };
      const box = (keys = ['a', 'b', 'sat']) => {
        const lo = [1e9, 1e9, 1e9],
          hi = [-1e9, -1e9, -1e9];
        for (const s of samples)
          for (const k of keys)
            for (const p of k === 'sat' ? [s.sat] : s[k] ? [s[k].head, s[k].feet, s[k].pos, ...s[k].hands] : [])
              if (p)
                for (let i = 0; i < 3; i++) {
                  lo[i] = Math.min(lo[i], p[i]);
                  hi[i] = Math.max(hi[i], p[i]);
                }
        return lo[0] < hi[0] ? { min: lo, max: hi } : null;
      };
      const events = (part?.events || C?.EVENTS || M?.EVENTS || []).filter((e) => !e.shot || e.shot === shot);
      let plan = null;
      try {
        plan = M?.plan?.(energy) || null;
      } catch {}
      const fixtures = { ...(M?.FIXTURES || {}) },
        push = M?.PUSH || M?.push || plan?.push || plan?.PUSH || fixtures.push || null;
      return { at, samples, path, mean, box, events, dur, L, plan, fixtures, push };
    } catch (e) {
      console.warn('track:', e?.message || e);
    }
  return null;
}
