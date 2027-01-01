import { simulate } from './sim.js';
import { createRenderer, LOOK } from './render.js';

const st = { on: true, live: true, O: {}, R: null, made: [] };

const GATE = /* wgsl */ `
fn rspeedHost(t: f32) -> f32 {
  let A = ex_rspeed_data(0); let B = ex_rspeed_data(1);
  if (B.w <= 0.0) { return 1.0; }
  if (t > B.x && t < B.y) { return mix(1.0, ex_rspeed_data(2).x, B.w); }
  let inside = (t > A.x && t < A.y) || (t > A.z && t < A.w);
  return select(1.0, mix(1.0, B.z, B.w), inside);
}
`;
function gate(code, label) {
  if (!/^snowair\./.test(label) || code.includes('fn rspeedHost(')) return code;
  const A = 'fn emAmt(e: Em) -> f32 { return f32(u32(e.m.z) & 255u) / 255.0; }',
    B = 'fn emPow(e: Em) -> f32 { return f32((u32(e.m.z) >> 8u) & 4095u) / 100.0; }';
  if (!code.includes(A) || !code.includes(B)) return code;
  let c = code
    .replace(A, GATE + 'fn emAmt(e: Em) -> f32 { return f32(u32(e.m.z) & 255u) / 255.0 * rspeedHost(e.p.w); }')
    .replace(B, 'fn emPow(e: Em) -> f32 { return f32((u32(e.m.z) >> 8u) & 4095u) / 100.0 * rspeedHost(e.p.w); }');
  c = c.replace(
    /(fn grain\(vi: u32, ii: u32\) -> QV \{\n[^\n]*\n[^\n]*\n\s*let e = em\[gi\];)/,
    '$1 if (rspeedHost(e.p.w) <= 0.0) { return o; }',
  );
  c = c.replace('let C = cl[id.x];', 'let C = cl[id.x];\n  if (t >= C.p.w && rspeedHost(C.p.w) <= 0.0) { return; }');
  st.made.push(label);
  return c;
}

function readEnv(W, film) {
  const F = W.fox,
    H = F.hero,
    T = W.terrain;
  const ev = (t) => (H?.state ? H.state(t) : F.evaluate(t)) || {};
  const hc = new Map();
  const ground = (x, z, t) => {
    const ix = Math.round(x * 40),
      iz = Math.round(z * 40),
      ti = Math.round(t),
      key = ((ix + 4096) * 8192 + iz + 4096) * 64 + (ti & 63);
    let g = hc.get(key);
    if (g === undefined) {
      g = T.height(ix / 40, iz / 40);
      try {
        if (W.snow?.offset) g += +W.snow.offset(ix / 40, iz / 40, ti) || 0;
      } catch {}
      hc.set(key, g);
    }
    return g;
  };
  let wind = [0.19, 0.14];
  try {
    const w = W.physics.wind(0);
    const l = Math.hypot(w[0], w[1]);
    if (l > 1e-3) wind = [(w[0] / l) * 0.4 * (w[2] ?? 0.6), (w[1] / l) * 0.4 * (w[2] ?? 0.6)];
  } catch {}
  const fx = W.fxEvents || {};
  const src = (fx.contacts?.length ? fx.contacts : F.contactEvents || []).filter(
    (c) => (c.kind || 'paw') === 'paw' && isFinite(c.t0 + c.t1 + c.x + c.z),
  );
  const fs_ = src
      .map((c) => c.force)
      .filter((f) => f > 0)
      .sort((a, b) => a - b),
    fm = fs_[fs_.length >> 1] || 0;
  const contacts = src.map((c) => ({
    ...c,
    k: fm && c.force > 0 ? Math.min(1.25, Math.max(0.8, Math.sqrt(c.force / fm))) : 1,
  }));
  let toe = null;
  const bones = H?.bones || [];
  if (H?.joints && bones.includes('FL_toe')) {
    const ix = {};
    for (const l of ['FL', 'FR', 'HL', 'HR']) ix[l] = bones.indexOf(l + '_toe');
    toe = (leg, t) => {
      const j = H.joints(t),
        i = (ix[leg] ?? 0) * 3;
      return [j[i], j[i + 1], j[i + 2]];
    };
  }
  const mo = F.beats?.moments || {};
  let win = {};
  try {
    win = W.physics?.windows || {};
  } catch {}
  const L = film?.leap || {};
  const launch = L.launch ?? win.launch ?? mo.liftOff,
    impact = L.impact ?? F.impact?.t;
  let leap = null;
  if (isFinite(launch) && isFinite(impact)) {
    const a = ev(launch - 0.2).com,
      b = ev(impact).com;
    leap = {
      launch,
      impact,
      push: L.push ?? win.push ?? launch - 0.17,
      dir: L.dir || [b[0] - a[0], 0, b[2] - a[2]],
      coil: L.coil || a,
    };
  }
  const shot = (film?.shots || []).find((s) => s.id === 'stalk');
  const stop = L.stop ?? mo.stop ?? win.stop ?? 7;
  const stalk = shot ? [shot.t0, Math.min(shot.t1, stop + 0.2)] : [Math.max(0, stop - 4), stop];
  let shake =
    fx.shakes?.[0] ||
    L.shake ||
    (win.shake ? [win.shake.t0, win.shake.t1] : null) ||
    (isFinite(mo.shakeStart) ? [mo.shakeStart, mo.shakeEnd] : null);
  const env = { ground, wind, contacts, toe, state: ev, leap, stalk, shake, coat: [], pose: null };
  const R = F.rest,
    C = W.fxCoat || W.fxCoatLoad?.();
  if (shake && R?.skinIndex && C?.patches && F.boneMatrices) {
    const D = R.data,
      names = F.bones || [];
    let eye = [0, 0, 0],
      ne = 0,
      nose = [0, 0, 0],
      nn = 0;
    for (let v = 0; v < R.vertexCount; v++) {
      const g = Math.round(D[v * 20 + 15]);
      if (g === 8) {
        for (let c = 0; c < 3; c++) eye[c] += D[v * 20 + c];
        ne++;
      }
      if (g === 7) {
        for (let c = 0; c < 3; c++) nose[c] += D[v * 20 + c];
        nn++;
      }
    }
    let ahead = null;
    if (ne && nn) {
      eye = eye.map((x) => x / ne);
      nose = nose.map((x) => x / nn);
      const fx_ = [nose[0] - eye[0], nose[2] - eye[2]],
        l = Math.hypot(...fx_) || 1;
      ahead = (v) => ((D[v * 20] - eye[0]) * fx_[0] + (D[v * 20 + 2] - eye[2]) * fx_[1]) / l;
    }
    const vs = [];
    C.patches.forEach((v, i) => {
      const lost = C.at(i, shake[0]) - C.at(i, shake[1] + 0.1);
      if (lost < 0.04) return;
      const b = String(names[R.skinIndex[v * 4]] || ''),
        g = Math.round(D[v * 20 + 15]);
      if (g >= 6 || /toe|meta|jaw|eye|lid/i.test(b)) return;
      if (ahead && ahead(v) > -0.015) return;
      vs.push(v);
      env.coat.push({
        load: lost * (/radius|humerus/i.test(b) ? 0.4 : 1),
        fur: Math.min(0.06, Math.max(0.005, D[v * 20 + 3])),
      });
    });
    env.pose = (t) => {
      const M = F.boneMatrices(t);
      return (j, X, N, o) => {
        const q = vs[j] * 20,
          m = R.skinIndex[vs[j] * 4] * 16;
        for (let c = 0; c < 3; c++) {
          X[o + c] = M[m + c] * D[q] + M[m + 4 + c] * D[q + 1] + M[m + 8 + c] * D[q + 2] + M[m + 12 + c];
          N[o + c] = M[m + c] * D[q + 4] + M[m + 4 + c] * D[q + 5] + M[m + 8 + c] * D[q + 6];
        }
      };
    };
  }
  const face = (t) => {
    const e = ev(t);
    if (!e.head) return null;
    const hf = H?.headFrame?.(t);
    const a = hf?.eye || e.head,
      b = e.nose || a;
    return [
      [a[0], a[1], a[2]],
      [b[0], b[1], b[2]],
    ];
  };
  const bi = ['tail6', 'pelvis', 'chest', 'head'].map((n) => bones.indexOf(n));
  const body = (t) => {
    const e = ev(t);
    let P4;
    if (H?.joints && bi.every((i) => i >= 0)) {
      const j = H.joints(t);
      P4 = bi.map((i) => [j[i * 3], j[i * 3 + 1], j[i * 3 + 2]]);
    } else if (e.com && e.head) {
      const d = [0, 1, 2].map((c) => e.head[c] - e.com[c]),
        at = (f) => [0, 1, 2].map((c) => e.com[c] + d[c] * f);
      P4 = [at(-1.3), at(-0.5), at(0.2), at(1)];
    } else return null;
    return [...P4, ground(P4[1][0], P4[1][2], t)];
  };
  return { env, face, body };
}

export const ext = {
  name: 'rspeed',
  order: 60,
  knobs: { k: 1, shake: 1, shakeHost: 1 },
  data: 3,
  early(ctx, api) {
    const o = ctx.options?.rspeed;
    Object.assign(st, {
      on: o !== false,
      live: true,
      O: o && typeof o === 'object' ? o : {},
      R: null,
      made: [],
      win: null,
    });
    Object.assign(api.params, LOOK, st.O.look || {});
    api.data(0, [0, 0, 0, 0]);
    api.data(1, [0, 0, 1, 0]);
    api.data(2, [1, 0, 0, 0]);
  },
  shader(code, label) {
    return st.on ? gate(code, label) : code;
  },
  create(ctx, api) {
    if (!st.on) return null;
    try {
      const W = ctx.world,
        r = ctx.renderer;
      if (!W.fox || !W.terrain) return null;
      const t0 = performance.now();
      const { env, face, body } = readEnv(W, ctx.film || W.film);
      const sim = simulate(env, st.O.sim || {});
      if (globalThis.__pwkick?.host)
        try {
          globalThis.__pwkick.host(sim, env);
        } catch (err) {
          console.error('[pwkick] rspeed', err?.stack || err);
        }
      if (!sim.n) {
        console.warn('[rspeed] nothing to throw');
        return null;
      }
      st.R = createRenderer(r, sim, api.params, face, body);
      const L = env.leap,
        S = env.shake;
      st.win = [
        env.stalk[0] - 0.4,
        env.stalk[1] + 0.2,
        L ? L.push - 0.05 : 0,
        L ? Math.min(L.launch + 0.2, L.impact - 0.2) : 0,
        S ? S[0] - 0.1 : 0,
        S ? S[1] + 0.1 : 0,
      ];
      W.rspeed = {
        info: {
          ...sim.info,
          coat: env.coat.length,
          ms: Math.round(performance.now() - t0),
          gated: st.made,
          win: st.win,
        },
        state: st.R.state,
        params: api.params,
        measure: st.R.measure,
      };
      console.log('[rspeed]', JSON.stringify(W.rspeed.info));
      this.update(null, api);
      return st.R;
    } catch (e) {
      console.error('[rspeed]', e?.stack || e);
      return null;
    }
  },
  off(on, api) {
    st.live = on;
    this.update(null, api);
  },
  update(f, api) {
    if (!st.R) return;
    const k = +api.params.k || 0;
    st.R.state.on = st.live;
    const w = st.win;
    api.data(0, w.slice(0, 4));
    api.data(1, [w[4], w[5], st.O.host ?? 0, st.live && k > 0 ? 1 : 0]);
    api.data(2, [Math.min(1, Math.max(0, +(api.params.shakeHost ?? 1))), 0, 0, 0]);
  },
};
