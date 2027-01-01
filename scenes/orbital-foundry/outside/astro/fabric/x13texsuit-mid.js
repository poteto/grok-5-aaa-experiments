import { T } from './x13texsuit-fine.js';
const MID = Math.max(0, +(globalThis.__cfg?.midStrength ?? 1) * 1.8 || 0);
const OUT = 1024,
  L = OUT * OUT * 4,
  LAYER = [0, 1, 2, 3, 4, 5, 7];

const K = {
  tone: 1.3,
  fill: 1.6,
  sun: 2.1,
  far: 1.3,
  norm: 1.1,
  cast: 0.5,
  lim: 1.7,
  calm: 0.2,
  hold: [0.06, 0.02, 0.02],
  farHold: -0.02,
};
const f3 = (v) => (+v).toFixed(3);

const HAND = T?.tex4KeepWgsl('texsuit') ? ` * ${T.tex4KeepAt('texsuit', 'f')}` : '';

const BACK = HAND ? ` - mix(0.08, 0.32, ml) * (1.0 - ${T.tex4KeepAt('texsuit', 'f')})` : '';
const ST = (globalThis.__x13texsuitMid ||= { cpu: 0, slow: 0, ok: null });
const JOBS = [[0, 6], [1, 4], [2], [3, 5]];
function job(list) {
  let w = null,
    built;
  const ask = (msg, tr = []) =>
    new Promise((ok, no) => {
      w.onmessage = (e) => (e.data ? ok(e.data) : no(new Error('worker failed')));
      w.onerror = (e) => {
        e.preventDefault?.();
        no(new Error('worker failed'));
      };
      w.postMessage(msg, tr);
    });
  try {
    w = new Worker(new URL('./x13texsuit-work.js', import.meta.url), { type: 'module' });
    built = ask({ list, mid: MID });
  } catch {
    built = Promise.reject(new Error('no worker'));
  }
  built = built.then(
    (d) => {
      ST.cpu += d.ms;
      ST.slow = Math.max(ST.slow, d.ms);
      return true;
    },
    () => {
      w?.terminate();
      w = null;
      return false;
    },
  );
  return {
    built,
    async merge(b) {
      const cut = () => list.map((c) => b.slice(LAYER[c] * L, (LAYER[c] + 1) * L));
      let r = null;
      if (await built)
        try {
          const old = cut();
          const d = await ask(
            { old, tone: K.tone },
            old.map((p) => p.buffer),
          );
          r = d.r;
          ST.merge = Math.max(ST.merge || 0, d.ms);
        } catch {
          r = null;
        }
      w?.terminate();
      if (!r) {
        const G = await import('./x13texsuit-garment.js');
        r = cut().map((o, i) => G.merge(list[i], G.build(list[i], MID), o, K.tone));
      }
      return r;
    },
  };
}
let jobs = null;
const start = () => (jobs ||= JOBS.map(job));

if (MID > 0 && typeof document !== 'undefined' && typeof Worker !== 'undefined') start();
/*                                                                                                       */
export function x13texsuitSew(spec) {
  if (!(MID > 0) || !spec?.src || spec.width !== OUT || spec.layers !== 8) return spec;
  const { src, ...rest } = spec;
  ST.ok = false;
  let J = start();
  const leanMake = async () => {
    const res = await fetch(String(src));
    if (!res.ok) throw new Error('sew map ' + res.status);
    let b = new Uint8Array(await res.arrayBuffer());
    if (b[0] === 0x1f && b[1] === 0x8b)
      b = new Uint8Array(
        await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
      );
    try {
      if (b.length !== 8 * L) throw new Error('unexpected size');
      const t1 = performance.now();
      const r = await Promise.all(J.map((j) => j.merge(b)));
      JOBS.forEach((list, i) => list.forEach((c, k) => b.set(r[i][k], LAYER[c] * L)));
      globalThis.__mf?.(...r.flat().filter((x) => x.buffer !== b.buffer));
      ST.wait = Math.round(performance.now() - t1);
      ST.ok = true;
      jobs = null;
    } catch (e) {
      console.warn('[texsuit] garment charts skipped:', e?.message || e);
    }
    return b;
  };
  const data = leanMake();
  (globalThis.__leanTex ||= []).push([
    'x13fabric',
    'sew',
    () =>
      ST.ok
        ? () => {
            J = start();
            return leanMake();
          }
        : null,
  ]);
  data.catch(() => {});
  return { ...rest, data };
}
export function x13texsuitSewCode(code) {
  if (!(MID > 0) || !code) return code;
  const h = K.hold.map((v) => f3(v * MID));
  const ed = (a, b) => {
    if (!code.includes(a)) console.warn('[texsuit] anchor missing: ' + a);
    code = code.replace(a, () => b);
  };
  ed(
    'var<private> x13fabric_o: vec4f;',
    'var<private> x13fabric_o: vec4f;\nvar<private> x13texsuit_m: vec4f; var<private> x13texsuit_h: f32;' +
      (HAND && T.tex4KeepWgsl('texsuit')),
  );
  ed(
    'let m = tx_layer(TX_x13fabric_sew, q, lay, i.duvx * sc, i.duvy * sc);',
    `let m = tx_layer(TX_x13fabric_sew, q, lay, i.duvx * sc, i.duvy * sc);
  if (lay != 6u) {
    let far = smoothstep(0.0011, 0.0024, f);
    //                                                                      
    //                                                            
    let cap = select(0.0, 1.0 - smoothstep(0.36, 0.4, q.y), lay == 0u);
    let keep = mix(1.0, ${f3(K.far)}, far) * mix(1.0 - mix(0.55, 0.15, cap) * smoothstep(0.35, 1.1, fold), 1.0 - 0.8 * smoothstep(0.3, 1.0, fold), m.w)${HAND};
    let mg = (m.xy - 128.0 / 255.0) * (2.4 * keep);
    let mt = (m.z - 128.0 / 255.0) * (${f3(2 * K.tone)} * keep);
    let ml = select(0.5, smoothstep(-0.1, 0.3, L.z), L.w > 0.0);
    let mf = normalize(select(vec2f(0.3, -0.6), x13fabric_fill.xy, x13fabric_fill.w > 0.0) + vec2f(0.013, 0.021));
    let md = -dot(mg, mix(mf, normalize(L.xy + vec2f(0.01, 0.02)), ml));
    let ms = mt + md * mix(${f3(K.fill)}, ${f3(K.sun)}, ml) + select(select(${h[2]}, ${h[1]}, lay < 4u), ${h[0]}, lay < 2u || lay == 7u) + ${f3(K.farHold * MID)} * far${BACK};
    x13texsuit_m = vec4f(mg * ${f3(K.norm)}, x13fabric_lim(ms, ${f3(K.lim)}), saturate(-ms * ${f3(K.cast)} * (1.0 - 0.5 * cap)));
    x13texsuit_h = m.w * ${f3(K.calm)}${HAND};
    x13fabric_o = vec4f(1.0, 0.0, 0.0, 0.0);
    return vec2f(0);
  }`,
  );
  return code;
}
export const x13texsuitSewFold = (code) => (MID > 0 ? 'select(K.cav + 0.35 * length(K.g), 0.0, x13l == 6u)' : code);
export function x13texsuitSewRead(code) {
  if (!(MID > 0)) return code;
  const a = 'S.stiff = max(S.stiff, x13fabric_o.w); }';
  return code.replace(a, a + ' K.g *= 1.0 - x13texsuit_h; K.cav *= 1.0 - x13texsuit_h; selfS *= 1.0 - x13texsuit_h;');
}
export function x13texsuitSewPost(code) {
  if (!(MID > 0)) return code;
  return (
    code +
    ' o.s.albedo *= exp2(x13texsuit_m.z); o.s.n = normalize(o.s.n - i.tangent * x13texsuit_m.x - i.btan * x13texsuit_m.y); o.selfShadow = max(o.selfShadow, x13texsuit_m.w);'
  );
}
