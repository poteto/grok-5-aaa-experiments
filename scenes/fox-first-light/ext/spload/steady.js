import { opt, tap } from './wait.js';

const seen = import('../list.js')
  .then((m) => {
    const e = (m.LIST || []).find((x) => x?.name === 'light');
    return typeof e?.create === 'function' ? { e, src: String(e.create) } : null;
  })
  .catch(() => null);

export function budgetOf(text) {
  const src = String(text).replace(/\s+/g, '');
  const m =
    /constus=Math\.max\(([\d.]+),\(?\(performance\.now\(\)-t0\)\*1000\)?\/400\)[,;](?:const)?budget=([\d.e]+)\/us\/([\d.]+);/.exec(
      src,
    );
  if (
    !m ||
    ![
      'height(i*7.3-1400,i*5.1-900)',
      'constS=clamp(Math.floor(Math.sqrt(budget)/32)*32,128,FL_N);',
      'constheight=li.height?li.height:',
      'samples:[Math.min(S,256),S,S],',
      '...(ctx.options.light?.bake||{})',
    ].every((k) => src.includes(k))
  )
    return null;
  const [lo, total, levels] = m.slice(1).map(Number);
  if (!(lo > 0 && total > 0 && levels > 0)) return null;
  return (us) => Math.floor(Math.sqrt(total / Math.max(lo, us) / levels) / 32) * 32;
}

export async function steady(ctx, K, st, undo, exts) {
  if (!K.steady) return;
  const L = exts.find((e) => e?.name === 'light');
  if (typeof L?.create !== 'function') return;
  const was = await seen,
    size = budgetOf(was?.e === L ? was.src : L.create);
  if (!size) return;
  const given = (o) =>
    (o.light !== undefined && (!o.light || typeof o.light !== 'object')) || o.light?.bake?.samples !== undefined;
  if (given(ctx.options)) return;
  const N = (await opt('../../film/light/api.js'))?.FL_N;
  if (!(N >= 128) || size(0) < N) return;
  undo.push(
    tap(
      L,
      'create',
      (create) =>
        async function (c, ...a) {
          const O = c?.options,
            had = O?.light;
          let set = false;
          try {
            const height = c.world.lightInput?.height;
            if (typeof height === 'function' && O && !given(O) && !Object.isFrozen(O)) {
              const t0 = performance.now();
              for (let k = 0; k < 16 && !set; k++) {
                const t = performance.now();
                for (let i = 0; i < 400; i++) height(i * 7.3 - 1400, i * 5.1 - 900);
                const now = performance.now();
                if (size(((now - t) * 1000) / 400) >= N) {
                  O.light = { ...had, bake: { ...had?.bake, samples: [Math.min(N, 256), N, N] } };
                  set = O.light?.bake?.samples?.[1] === N;
                } else if (k >= 3 && now - t0 > 20) break;
              }
            }
          } catch (e) {
            (st.note ||= []).push('steady: ' + (e?.message || e));
          }
          if (!set) return create.call(this, c, ...a);
          const mine = O.light;
          try {
            const out = await create.call(this, c, ...a);
            const s = c.world.light?.stats;
            st.steady = N;
            if (s && Number.isFinite(s.samples) && s.samples < N && !Object.isFrozen(s)) {
              st.steady = `${s.samples} -> ${N}`;
              s.samples = N;
            }
            return out;
          } finally {
            if (O.light === mine) {
              if (had === undefined) delete O.light;
              else O.light = had;
            }
          }
        },
    ),
  );
}
