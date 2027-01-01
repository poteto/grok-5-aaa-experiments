export const ON = ['late-prep', 'indexed-quads'];

export const EXTRA_ARGS = 16;

const state = { installed: ON.slice(), active: {}, off: {}, use: {}, frames: {} };
const want = (k) => ON.includes(k);
const use = (k) => state.use[k] === true;
const ok = (k) => {
  state.active[k] = true;
  state.use[k] = true;
  state.frames[k] = 0;
};
const fail = (k, e) => {
  state.active[k] = false;
  state.use[k] = false;
  state.off[k] = String(e?.message || e)
    .split('\n')[0]
    .slice(0, 160);
};
const report = () => {
  const on = Object.keys(state.active).filter((k) => state.active[k] && state.use[k]);
  const off = Object.entries(state.off).map(([k, w]) => `${k} (${w})`);
  console.info(`[dspeed-trees] active: ${on.join(', ') || 'none'}${off.length ? '; off: ' + off.join(', ') : ''}`);
};

export function switches(options, names = ON) {
  const on = {};
  for (const k of names) on[k] = true;
  let all = true;
  const hit = (k) => names.filter((n) => n === k || k === 'trees' || k === 'core' || k === 'all');
  const apply = (v) => {
    if (v === undefined || v === null || v === '') return;
    if (v === false || v === 0 || v === '0' || v === 'off' || v === 'false') {
      all = false;
      return;
    }
    if (v === true || v === '1' || v === 'on') {
      all = true;
      return;
    }
    if (typeof v === 'string') {
      for (const t of v.split(',')) {
        const m = /^([-+]?)([\w.-]+)$/.exec(t.trim());
        if (m) for (const n of hit(m[2])) on[n] = m[1] !== '-';
      }
      return;
    }
    if (typeof v === 'object') for (const k in v) for (const n of hit(k)) on[n] = !!v[k];
  };
  try {
    if (globalThis.location?.search) apply(new URLSearchParams(location.search).get('dspeed'));
  } catch {}
  apply(options?.dspeed);
  if (!all) for (const k in on) on[k] = false;
  return on;
}

export const dsArgs = (nW) => (nW > 0 && want('indexed-quads') ? EXTRA_ARGS : 0);

export function dsInstall(R) {
  const { ctx, g, SHD, draws, views, A0, nW } = R;
  const t0 = performance.now();
  const live = { active: [], off: state.off, frames: state.frames, kb: 0 };
  const sync = () => {
    live.active.length = 0;
    live.active.push(...Object.keys(state.active).filter((k) => state.active[k] && state.use[k]));
  };
  state.summary = live;
  globalThis.__dspeedTrees = state;
  const V = views.main,
    by = (n) => draws.find((d) => d.label === n),
    far = by('far');
  if (!V || !far || typeof far.beforeView !== 'function') {
    for (const k of ON) fail(k, 'no trees');
    report();
    return live;
  }
  const outdoor = (v, F) =>
    v.kind === 'main' && v.key === 'main' && !!F && !F.interior && !F.bake && !v.bake && !v.fixed;
  let ib = null;
  if (want('indexed-quads')) {
    try {
      const X0 = 24 + nW * 8;
      if (!(nW > 0) || A0.length < X0 + EXTRA_ARGS) throw new Error('no room in the draw arguments');
      const I = new Uint32Array(SHD.BCHUNK * 6);
      for (let q = 0; q < SHD.BCHUNK; q++)
        [0, 1, 2, 0, 2, 5].forEach((k, j) => {
          I[q * 6 + j] = q * 6 + k;
        });
      ib = g.keep(g.buf(I.byteLength, GPUBufferUsage.INDEX, I));
      for (const [n, at] of [
        ['card', X0],
        ['sprig', X0 + 8],
      ]) {
        const d = by(n);
        if (!d) throw new Error('no ' + n + ' draw');
        const o = d.draw;
        d.draw = function (rp, v, F) {
          if (!use('indexed-quads') || !outdoor(v, F)) return o.call(this, rp, v, F);
          rp.setIndexBuffer(ib, 'uint32');
          rp.drawIndexedIndirect(V.bA, at * 4);
          if (n === 'card') state.frames['indexed-quads']++;
        };
      }
      live.kb = 1;
      ok('indexed-quads');
    } catch (e) {
      fail('indexed-quads', e);
    }
  }
  const prep0 = far.beforeView;
  let pend = null,
    armed = false,
    hook = null;
  if (want('late-prep')) {
    try {
      hook = ctx.addPass({
        stage: 'afterCull',
        label: 'far-prep',
        order: -1000,
        run(enc) {
          armed = true;
          if (!pend) return;
          const p = pend;
          pend = null;
          state.frames['late-prep']++;
          prep0.call(far, enc, p.v, p.F);
        },
      });
      const rm = far.remove;
      if (rm)
        far.remove = () => {
          hook.enabled = false;
          pend = null;
          return rm();
        };
      ok('late-prep');
    } catch (e) {
      fail('late-prep', e);
    }
  }
  far.beforeView = (enc, v, F) => {
    if (v.kind === 'main' && v.key === 'main') {
      const out = outdoor(v, F);
      if (pend) {
        pend = null;
        fail('late-prep', 'the afterCull pass did not run');
        sync();
        report();
      }
      if (
        out &&
        armed &&
        use('late-prep') &&
        hook.enabled !== false &&
        !hook.interiorHidden &&
        v.frame === F &&
        F.main &&
        F.reflectionViewProj
      ) {
        pend = { v, F };
        return;
      }
    }
    return prep0.call(far, enc, v, F);
  };
  state.set = (k, on) => {
    for (const n of k === '*' ? Object.keys(state.use) : [k]) if (state.active[n]) state.use[n] = !!on;
    sync();
  };
  const sw = switches(ctx.options);
  for (const k in sw)
    if (!sw[k] && state.active[k]) {
      state.use[k] = false;
      live.switchedOff = [...(live.switchedOff || []), k];
    }
  state.ms = +(performance.now() - t0).toFixed(1);
  sync();
  report();
  return live;
}
