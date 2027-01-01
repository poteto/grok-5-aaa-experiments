import { createStream, viewOf } from './core.js';
import { FAMS, L, state } from './hook.js';

export function pointsOf(r, pick, cell = 0.5, keep) {
  const seen = new Map();
  for (const o of r.objects) {
    const g = o.geometry;
    if (!g?.position || !pick(o)) continue;
    const P = g.position,
      I = g.index,
      M = o.instData,
      n = M ? Math.min(o.instCount || 1, 400) : 1;
    const cnt = I ? I.length : P.length / 3,
      step = Math.max(1, Math.floor((cnt * n) / 60000));
    for (let k = 0; k < n; k++)
      for (let i = 0; i < cnt; i += step) {
        const v = I ? I[i] : i;
        if (keep && !keep(g, v, o)) continue;
        let x = P[v * 3],
          y = P[v * 3 + 1],
          z = P[v * 3 + 2];
        if (M) {
          const b = k * 16;
          const X = M[b] * x + M[b + 1] * y + M[b + 2] * z + M[b + 3],
            Y = M[b + 4] * x + M[b + 5] * y + M[b + 6] * z + M[b + 7],
            Z = M[b + 8] * x + M[b + 9] * y + M[b + 10] * z + M[b + 11];
          x = X;
          y = Y;
          z = Z;
        }
        const key =
          (Math.floor(x / cell) + 512) * 1048576 + (Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512;
        if (!seen.has(key))
          seen.set(key, [
            (Math.floor(x / cell) + 0.5) * cell,
            (Math.floor(y / cell) + 0.5) * cell,
            (Math.floor(z / cell) + 0.5) * cell,
            cell * 0.87,
          ]);
      }
  }
  return Float32Array.from([...seen.values()].flat());
}

const COST = {
  0: [
    [-1, -0.03],
    [-0.5, -0.03],
    [0, 0],
    [0.5, 0],
    [0.75, 0.01],
    [1, 0.01],
  ],
  1: [
    [-1, -0.52],
    [-0.5, -0.42],
    [0, 0],
    [0.5, 0.09],
    [0.75, 0.53],
    [1, 0.84],
  ],
  2: [
    [-1, -0.46],
    [-0.5, -0.21],
    [0, 0],
    [0.5, 0.04],
    [0.75, 0.45],
    [1, 0.67],
  ],
  3: [
    [-1, -0.66],
    [-0.5, -0.14],
    [0, 0],
    [0.5, 0],
    [0.75, 0.24],
    [1, 0.45],
  ],
  4: [
    [-1, -0.64],
    [-0.5, -0.12],
    [0, 0],
    [0.5, 0.32],
    [0.75, 1.09],
    [1, 1.39],
  ],
  default: [
    [-1, -0.46],
    [-0.5, -0.18],
    [0, 0],
    [0.5, 0.09],
    [0.75, 0.46],
    [1, 0.67],
  ],
};

const RELIEF = [1, 1, 1, 1, 0.35];

const LEAD = {
  floorStone: 2,
  floorClump: 2,
  floorMoss: 1.5,
  leafVeins: 1.5,
  floorGrit: 0.5,
  masonryPave: 0.5,
  masonryMortar: -1,
};

const STILL = /^(floorStone|masonryWall)/;

const note = (engine, m) => {
  (engine.loadLog ||= []).push('fine: ' + m);
};

export function begin(engine, r) {
  try {
    const D = engine.device.__fine;
    if (!D?.wear || !D.table || !FAMS.length || engine.fineJob) return;
    engine.fineJob = createStream(engine.device, L, {
      texture: D.wear,
      layer0: D.layer0,
      layers: D.layers,
      table: D.table,
      hidden: true,
    }).catch((e) => {
      note(engine, 'off, ' + (e?.message || e));
      return null;
    });
  } catch (e) {
    note(engine, 'off, ' + (e?.message || e));
  }
}

export async function install(engine, r) {
  try {
    await start(engine, r);
  } catch (e) {
    note(engine, 'off, ' + (e?.message || e));
    try {
      const S = await engine.fineJob;
      if (S) {
        S.set('strength', 0);
        S.dispose();
      }
    } catch {}
    engine.fine = r.fine = null;
  }
}

async function start(engine, r) {
  begin(engine, r);
  const S = await engine.fineJob;
  if (!S) return;
  const t0 = performance.now();
  const ctx = {
    engine,
    r,
    device: engine.device,
    S,
    pointsOf: (pick, cell, keep) => pointsOf(r, pick, cell, keep),
    sun: r.env.sunDir,
  };
  for (const F of FAMS) {
    try {
      for (const c of S.charts)
        if (c.fam === F.name && c.users) {
          const U = [].concat(c.users);
          c.pts = ctx.pointsOf(
            (o) => U.includes(o.material?.name) || (c.userRe && new RegExp(c.userRe).test(o.name || '')),
            0.75,
          );
        }
      await F.setup?.(ctx);
    } catch (e) {
      note(engine, `${F.name} off, ${e?.message || e}`);
      S.stats.errors.push(F.name + ': ' + (e?.stack || e));
      for (const c of S.charts) if (c.fam === F.name) c.on = 0;
    }
  }
  for (const [n, k] of Object.entries(LEAD)) {
    const c = S.chart(n);
    if (c) c.lead = k;
  }
  S.hook = state;
  S.mb = Math.round((engine.device.__fine.layers * 1024 * 1024 * 4 * 1.333) / 1e6);
  const q = new URLSearchParams(location.search);
  S.strength = 1;
  if (q.get('finek')) S.strength = +q.get('finek');
  if (q.get('finedbg')) S.debug = 1;
  if (q.get('finebias')) S.bias = +q.get('finebias');
  S.quality = {
    name: 'textures',
    kind: 'texture',
    cost: COST,
    weight: 1,
    min: -1,
    max: 1,
    apply: (v) => S.apply(v),
    pages: () => S.stats.live,
    pause: (on) => S.pause(on),
    plan: (v) => S.plan(v),
  };
  let budget = null;
  S.attach = (b, extra) => {
    budget = b;
    return b.add({ ...S.quality, ...extra });
  };
  const follow = () => {
    S.pause(budget.generating === false);
    S.spare = budget.spareMs ? Math.max(0.25, Math.min(1, budget.spareMs() / 0.7)) : 1;
    const a = budget.ahead?.(2)?.perConsumer?.[S.quality.name];
    S.plan(typeof a === 'number' ? a : typeof a?.q === 'number' ? a.q : null);
  };
  if (q.get('fineq') != null) S.apply(+q.get('fineq'));
  S.bakeQ = q.get('finebake') != null ? +q.get('finebake') : (engine.fineBakeQ ?? null);
  S.write();
  let bakeH = 0,
    next = null,
    cur = null,
    resting = 0,
    wall = performance.now(),
    first = true,
    span = 0;
  const hook = (cam, t) => {
    cur = cam;
  };
  r.frameHooks.push(hook);
  try {
    span = (await import('../camera.js')).DURATION || 0;
  } catch {}
  const onPath = (cam, t) => {
    if (!r.spdPath || cam.shot == null || cam.free) return false;
    const a = r.spdPath(t);
    return (
      Math.hypot(a.position[0] - cam.position[0], a.position[1] - cam.position[1], a.position[2] - cam.position[2]) <
        0.05 && Math.abs(a.fovY / cam.fovY - 1) < 0.02
    );
  };
  const wf = r._writeFrame;
  const step = (cam, t) => {
    const T = r.temporal,
      now = performance.now(),
      dt = Math.min(0.1, Math.max(T.dt || 0, (now - wall) / 1000));
    wall = now;
    const loading = !engine.loadMs;
    const baking = loading && !!r.spdStill && r.opts?.jitter === false;
    if (!baking && S.baking) S.bake(false);
    if (!baking && S.held != null) {
      S.apply(S.held);
      S.held = null;
    }
    if (!baking && S.fixH) {
      S.fixH = 0;
      S.write();
    }
    if (loading && !baking && !first) return;
    first = false;
    if (budget) follow();
    S.coarse = loading;
    if (baking) S.bake(true);
    if (baking && S.bakeQ != null) {
      if (S.held == null) {
        S.held = S.q;
        S.apply(S.bakeQ);
      }
    }
    const on = !loading && onPath(cam, t);
    S.awayFrom(!loading && !!r.spdPath && !on);
    if (S.q > 0.5) S.reliefFor(!baking && on ? (RELIEF[cam.shot] ?? 1) : 1);
    if (baking) {
      bakeH = S.bakeFor || Math.max(bakeH, r.h);
      if (S.fixH !== bakeH) {
        S.fixH = bakeH;
        S.write();
      }
      if (S.bakeFor ? !S.bakeView : r.h < bakeH) return;
    }
    const V = baking && S.bakeFor ? viewOf(cam, (r.w * bakeH) / r.h, bakeH) : viewOf(cam, r.w, r.h);
    const full =
      baking ||
      loading ||
      S.always ||
      T.capture ||
      (T.reset && (S.settleOnReset ?? (T.reason !== 'cut' || !S.stats.total)));
    let ahead = null;
    const K = r.spdStill,
      kept = (id) => id < 4 && !!K?.on && !S.noRest && K.shots.some((s) => s.on && s.id === id);
    const here = !loading && span && onPath(cam, t);
    const rest = here && kept(cam.shot) && (T.reset || K.live) ? cam.shot + 1 : 0;
    if (rest !== resting) {
      if (!rest) S.wake = true;
      resting = rest;
      for (const c of S.charts) c.rest = !!rest && STILL.test(c.name);
      S.dirty0 = true;
      S.viewSig = null;
    }
    if (!full && !S.noAhead && here) {
      const D = span,
        at = (x) => r.spdPath(x % D);
      if (next && next.shot === cam.shot && next.h === r.h && t <= next.t && t > next.t - 3.7) ahead = next.v;
      else
        for (let k = 1; k <= 14; k++) {
          const a = at(t + k * 0.25);
          if (a.shot !== cam.shot) {
            let lo = t + (k - 1) * 0.25,
              hi = t + k * 0.25;
            for (let j = 0; j < 5; j++) {
              const m = (lo + hi) / 2;
              if (at(m).shot === cam.shot) lo = m;
              else hi = m;
            }
            const a2 = at(hi + 0.02);
            ahead = viewOf(a2, r.w, r.h);
            if (kept(a2.shot)) ahead.rest = STILL;
            next = { shot: cam.shot, t: hi, h: r.h, v: ahead };
            break;
          }
        }
    }
    const sig =
      V.e[0] +
      ',' +
      V.e[1] +
      ',' +
      V.e[2] +
      ',' +
      V.f[0] +
      ',' +
      V.f[1] +
      ',' +
      V.tx +
      ',' +
      V.ty +
      ',' +
      r.h +
      ',' +
      S.bias +
      ',' +
      S.q +
      (full ? 'f' : '');
    if (
      !full &&
      (sig === S.viewSig || sig + 'f' === S.viewSig) &&
      !S.stats.pending &&
      !S.busy &&
      !S.dirty &&
      (!ahead || S.aheadDone)
    )
      return;
    if (full && sig === S.viewSig && !S.dirty) return;
    if (S.hold && !full) {
      if (S.dirty) S.write();
      return;
    }
    S.burst = !full && ((!!T.reset && T.reason === 'cut') || !!S.wake);
    S.wake = false;
    S.update(V, dt, full, ahead);
    S.viewSig = sig;
    S.aheadDone = !!ahead && !S.stats.pending && !S.aheadWait;
  };
  r._writeFrame = function (cam, t) {
    const out = wf.call(this, cam, t);
    if (this !== r || !cam || cam !== cur || S.gone) return out;
    cur = null;
    try {
      step(cam, t);
    } catch (e) {
      note(engine, 'stopped, ' + (e?.message || e));
      S.stats.errors.push(String(e?.stack || e));
      try {
        S.set('strength', 0);
      } catch {}
      S.gone = true;
    }
    return out;
  };
  r.features.push({
    name: 'fine',
    dispose: () => {
      const i = r.frameHooks.indexOf(hook);
      if (i >= 0) r.frameHooks.splice(i, 1);
      S.dispose();
    },
  });
  engine.fine = r.fine = S;
  note(
    engine,
    `${FAMS.filter((F) => F.gens?.length)
      .map((F) => F.name)
      .join(
        ',',
      )} ${S.mb} MB, ${Math.round(performance.now() - t0)} ms${S.stats.errors.length ? ' errors ' + S.stats.errors.length : ''}`,
  );
}
