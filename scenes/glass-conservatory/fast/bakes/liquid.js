export const LIQ_KEYS = [
  'autoCal',
  'trust',
  'rawAer',
  'aerGamma',
  'aerTop',
  'aerPool',
  'aerPoolLo',
  'bubbles',
  'aerGain',
  'sprayGain',
  'mistGain',
  'smooth',
  'mound',
  'iso',
  'edge',
  'band',
  'poolSize',
  'poolCenter',
  'hitY',
  'meanN',
  'tauT',
  'steep',
  'psurf',
  'frothN',
  'bubN',
  'frothTracks',
  'bubbleTracks',
  'halfVel',
  'volEvery',
  'keep',
];
export const liqKey = (O, m, bytes, G, poolY, vd) =>
  JSON.stringify([
    LIQ_KEYS.map((k) => O[k] ?? null),
    bytes || 0,
    m.sourceFrames || m.frames,
    m.fps,
    m.t0 || 0,
    G.origin,
    G.dx,
    G.dims,
    poolY,
    vd.map((v) => +v.toFixed(5)),
  ]);

export function solveLiquid(S) {
  const M = S.meta,
    n = S.splats.length / 7,
    data = new Float32Array(n * 12),
    [r, e, w] = M.splat;
  for (let i = 0; i < n; i++) {
    const a = i * 7,
      o = i * 12;
    data.set(
      [
        S.splats[a],
        S.splats[a + 1],
        S.splats[a + 2],
        r,
        S.splats[a + 3],
        S.splats[a + 4],
        S.splats[a + 5],
        e,
        S.splats[a + 6],
        w,
        1,
        0,
      ],
      o,
    );
  }
  return {
    cal: M.cal,
    trust: M.trust,
    ratio: M.ratio,
    key: M.key,
    stats: { ...M.stats, mean: S.mean, mean2: S.mean2, raw: null },
    fall: { ...M.fall, flow: S.flow },
    msp: { data, count: n, M: M.stats.M },
    tracks: { froth: { count: 0 }, bub: { data: S.tracks, count: S.tracks.length / 32, life: M.life } },
    axis: { data: Float32Array.from(M.axis.data), N: M.axis.N, top: M.axis.top },
    splash: { data: S.splash, count: S.splash.length / 4 },
  };
}
