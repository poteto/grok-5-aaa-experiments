const G = globalThis;
let K = null,
  S = null;
if (typeof window !== 'undefined' && !G.__cfg?.stream?.off && !G.__cfg?.tex?.off) {
  K = await import('../../../lib/texkit.js').catch(() => null);
  S = await import('../../../lib/texkit_stream.js').catch(() => null);
}
export const tex4Kit = K;
/*                                                                      */
export const tex4On =
  !!K?.streamSurface &&
  (S?.streamReg?.version ?? S?.VERSION ?? G.__stream?.version ?? 0) >= 4 &&
  G.__cfg?.look4 !== false;
const SHOTS = ['wide', 'lock', 'work', 'close', 'work-2'];
const C = (G.__x13tex4 ||= {});
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, +v || 0));
const F = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
};

const KEEP = { texsuit: 1.0, texcover: 1.0, texcargo: 1.0, texhard: 1.0 };
const BAND = {
  texsuit: { near: 0.0004, far: 0.0009, low: 0.5, reach: 0.7 },
  texcover: { near: 0.0004, far: 0.0009, low: 0.5, reach: 0.7 },
  texcargo: { near: 0.0004, far: 0.0009, low: 0.5, reach: 0.7 },
  texhard: { near: 0.0004, far: 0.0009, low: 0.5, reach: 0.7 },
};
const FOLLOW = '';
const off = (v) => v === false || v === 0 || v === 'off' || v === 'false';
const geoOff = off(G.__cfg?.denseGeo) || off(G.__cfg?.lod) || off(G.__cfg?.dense);
/*                                                            */
export function tex4Keep(part) {
  const t = G.__cfg?.texKeep?.[part];
  if (t != null) return cl(typeof t === 'object' ? t.keep : t);
  return geoOff ? 1 : cl(KEEP[part] ?? 1);
}
const active = Object.keys(KEEP).filter((p) => tex4Keep(p) < 1);
const follow = tex4On && active.length > 0;
/*                                                            */
export const tex4Q = !tex4On ? '0.0' : follow ? 'saturate(tx_qRelief())' : 'saturate(tx_q())';
function geoName() {
  if (G.__cfg?.texFollow || FOLLOW) return G.__cfg?.texFollow || FOLLOW;
  const have = Object.keys(G.__budget?.stats?.().perConsumer || {});
  const soft = active.some((p) => p === 'texsuit' || p === 'texcargo');
  const order = soft ? ['lod.soft', 'lod.rigid', 'dense.geo'] : ['lod.rigid', 'lod.soft', 'dense.geo'];
  const hit =
    order.find((n) => have.includes(n)) ||
    (soft && G.__lodSoft?.owns
      ? 'lod.soft'
      : G.__lod?.rigid
        ? 'lod.rigid'
        : G.__lodSoft?.owns
          ? 'lod.soft'
          : G.__dq?.on
            ? 'dense.geo'
            : '');
  return hit || STANDIN;
}

const STANDIN = {
  name: 'exterior.keep',
  kind: 'geometry',
  cost: [
    [0, 0],
    [1, 0.01],
  ],
  weight: 1.5,
  min: 0,
  max: 1,
  idle: 1,
};
const sum = (s) => Object.values(C).reduce((a, c) => a + (+(c[s] ?? c['*'] ?? 0) || 0), 0);
const curve = (m) => [
  [0, 0],
  [0.5, +(m / 2).toFixed(3)],
  [1, +m.toFixed(3)],
];
const base = S?.streamReg?.reliefKnob;
function declare() {
  if (follow) {
    const opts = K.streamConfig({});
    Object.defineProperty(opts, 'qKnob', { configurable: true, enumerable: true, get: geoName, set() {} });
    if (!Object.keys(C).length) return;
    const b0 = [
        [0, 0],
        [0.5, 0.3],
        [1, 0.4],
      ],
      cost = {};
    for (const s of SHOTS)
      cost[s] = (Array.isArray(base?.cost) ? base.cost : base?.cost?.[s] || base?.cost?.default || b0).map(([q, m]) => [
        q,
        +(m + q * sum(s)).toFixed(3),
      ]);
    cost['*'] = cost.close;
    S.streamReg.reliefKnob = { weight: 1, ...base, cost };
    return;
  }
  const cost = {};
  for (const s of SHOTS) cost[s] = curve(sum(s));
  cost['*'] = cost.close;
  K.streamConfig({ qKnob: { name: 'exterior.tex', kind: 'shading', cost, weight: 1, min: 0, max: 1 } });
}
if (follow) declare();

function ownRelief() {
  const wait = G.__texkitReg?.wait;
  if (!follow || !wait || G.__x13tex4w) return;
  G.__x13tex4w = 1;
  wait.then(() => {
    const B = G.__budget?.hosts?.out || G.__budget,
      L = S.streamReg.live,
      core = L?.core;
    if (
      !B?.add ||
      !core?.quality ||
      L.cfg?.budget === false ||
      L.list?.some((x) => ('relief' in x ? x.relief : x.spec?.relief))
    )
      return;
    if (B.stats?.().perConsumer?.['stream.relief']) return;
    const cost = {};
    for (const s of SHOTS) cost[s] = curve(sum(s));
    cost['*'] = cost.default = cost.close;
    let h;
    try {
      h = B.add({
        name: 'stream.relief',
        kind: 'shading',
        cost,
        weight: 1,
        min: 0,
        max: 1,
        apply(q) {
          core.quality({ relief: cl(q) });
        },
      });
    } catch {
      return;
    }
    const d0 = L.dispose;
    L.dispose = function () {
      try {
        h?.remove?.();
        core.quality({ relief: null });
      } catch {}
      G.__x13tex4w = 0;
      return d0.call(this);
    };
  });
}
ownRelief();
/*                                                                                       */
export function tex4Cost(part, ms) {
  if (!tex4On) return;
  C[part] = ms;
  declare();
  ownRelief();
}
/*                                                                                                              */
export function tex4KeepWgsl(part) {
  const k = tex4Keep(part);
  if (k >= 1) return '';
  const t = G.__cfg?.texKeep?.[part];
  const b = {
    near: 0.0004,
    far: 0.0009,
    low: 0.5,
    reach: 0.7,
    ...BAND[part],
    ...(t && typeof t === 'object' ? t : {}),
  };
  const near = Math.max(1e-6, +b.near),
    far = Math.max(near * 1.05, +b.far);
  const q = tex4On ? 'saturate(tx_q())' : '1.0';
  return `
fn x13${part}_keep(f: f32) -> f32 {
  let q = ${q};
  let s = mix(${F(cl(b.reach, 0.05, 4))}, 1.0, q);
  let w = (1.0 - smoothstep(${F(near)} * s, ${F(far)} * s, f)) * mix(${F(cl(b.low))}, 1.0, q);
  return 1.0 - ${F(1 - k)} * w;
}
`;
}
/*                                                                                  */
export const tex4KeepAt = (part, f) => (tex4Keep(part) >= 1 ? '1.0' : `x13${part}_keep(${f})`);
