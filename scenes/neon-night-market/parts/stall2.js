const optOf = (S) => S?.opts?.stall2;
const off = (S) => {
  const o = optOf(S);
  return (
    o === 0 ||
    o === false ||
    o === '0' ||
    !S?.opts ||
    S.opts.clay ||
    S.opts.preview ||
    (S.opts.skip || []).includes('set') ||
    typeof GPUBufferUsage === 'undefined'
  );
};

export const kitchenStation = (S) => (off(S) ? 'full' : { mode: 'burner', deck: 0.904, shell: 1 });

export async function world(S) {
  if (off(S)) return;
  const user = typeof optOf(S) === 'object' ? { ...optOf(S) } : {};
  const fastBoot =
    !user.scene && /^(live|low|fast|realtime)$/i.test(String(S.opts.quality || 'live')) && S.opts.platesFast !== 0;
  let R, data;
  try {
    R = await import('./stall2/render.js');
    if (fastBoot) {
      const { fetchJsonCached } = await import('../snap/fast-plates.js');
      const H = await fetchJsonCached(new URL('../snap/stall2-meta.json', import.meta.url).href);
      data = { H, U: new Uint32Array(14), F: new Float32Array(14), I: new Uint32Array(3), nv: 0, ni: 0 };
    } else {
      data = await R.loadScene(user.scene || 'scene');
    }
  } catch (e) {
    console.error('stall2: could not load', e);
    return;
  }
  const st = (S.stall2 = { R, data, user, look: {}, clear: true, fastBoot });
  const RL = await import('./stall2/relight.js');
  let file = {};
  try {
    file = (await import('./stall2/lightset.js')).LIGHT || {};
  } catch (e) {
    console.warn('stall2: lightset.js', e.message);
  }
  st.lightCfg = (H) =>
    [file, S.stall2Light, (st.user && st.user.light) || user.light, st.over].reduce(
      (a, b) => RL.join(a, b),
      H.light || {},
    );
  st.lamps = (data.H.bakeLights || []).filter((l) => l.live !== 3);
  const K = S.kitchen;
  if (K && K.O && !K.station && !user.keepStation) {
    K.O.noStation = 1;
    if (K.user) K.user = { ...K.user, noStation: 1 };
  }
  S.mesh.ni = 0;
  S.mesh.nv = 0;
  S.mesh.m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  S.mesh.s('plain', [0, 0, 0]);
  const a = S.mesh.vert(0, -40, 0, 0, 1, 0),
    b = S.mesh.vert(0.1, -40, 0, 0, 1, 0),
    c = S.mesh.vert(0, -40, -0.1, 0, 1, 0);
  S.mesh.tri(a, b, c);
  S.holos = [];
  S.drips = [];
  st.onScene = (H) => {
    S.roofs = (H.roofs || []).slice();
    S.emitters = S.emitters
      .filter((e) => e.keep || (e.at && !e.stall2))
      .concat((H.steam || []).map((e) => ({ kind: 'steam', ...e, stall2: 1 })));
    const cfg = st.lightCfg(H),
      C = cfg.publish === false ? null : RL.resolve(H, cfg),
      rig = cfg.rig || H.rig;
    S.practicals = {
      from: 'stall2',
      own: true,
      lights: C ? C.practicals : (H.practicals || []).map((l) => ({ ...l })),
      ambient: cfg.ambient || H.ambient,
      ...(rig ? { rig } : {}),
    };
  };
  st.onScene(data.H);
  if (user.props)
    S.stall2Props =
      typeof user.props === 'string' ? { url: new URL(`./stall2/${user.props}.bin`, import.meta.url) } : user.props;
  if (user.hostSkip !== 0)
    S.hostSkip = { pass: 'stall2', shadow: 1, refl: 1, gbuffer: 1, light: 1, before: ['light-room'] };
}

export function ext(ctx) {
  const st = ctx.S.stall2;
  if (!st) return null;
  return {
    passes: [
      async (host) => {
        try {
          return await st.R.makePass(host, st);
        } catch (e) {
          console.error('stall2: ' + (e.stack || e));
          return null;
        }
      },
    ],
  };
}
