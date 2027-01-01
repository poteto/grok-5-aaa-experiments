//
//
export const HOST = { position: [0, 0, 0], quat: [0, 0, 0, 1] };

/*                                                                                                          */
export function emptyPlan(plan) {
  const { yard, hero, decisions, ...rest } = plan;
  const s = plan.shots.find((q) => q.id === 'seat') || plan.shots[0];
  return {
    ...rest,
    title: 'Orbital Foundry',
    version: 'host-2',
    groups: [],
    masses: [],
    lights: [],
    sparks: [],
    links: [],
    events: [],
    mainMasses: [],
    instances: [],
    frame: {
      meaning: 'Stage frame. +X bow, +Y up, +Z camera side.',
      quat: [0, 0, 0, 1],
      bow: [1, 0, 0],
      dorsal: [0, 1, 0],
    },
    shots: [
      {
        id: '_stage',
        name: 'stage',
        duration: 1,
        start: 0,
        seedIndex: 0,
        phase: 'day',
        exposure: 1,
        tracks: {},
        effects: {},
        animation: { off: true },
        camera: {
          ease: 'linear',
          fovY: 40,
          keys: [{ u: 0, position: [0, 20, 200], target: [0, 0, 0], up: [0, 1, 0], fovY: 40 }],
        },
        sun: { dir: [0.6, 0.5, 0.6], strength: 1 },
        sky: s.sky,
      },
    ],
    duration: 1,
    cuts: [],
    buildFirst: [],
    thumbTime: 0.5,
  };
}

export const emptyAssembly = () => ({
  instances: [],
  models: {},
  lights: [],
  effects: [],
  sites: [],
  planEffects: false,
  keepOut: false,
  relief: false,
  ownPlanModels: true,
});
