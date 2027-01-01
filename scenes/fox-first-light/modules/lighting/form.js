export const FORM = {
  turn: -15,
  lift: 0.35,
  woodForm: 0.75,
  woodWarm: 0.8,
  woodCool: 1.8,
  woodBias: 0.15,
  woodWrap: 0.7,
  woodSun: 1,
  woodOpen: 0.8,
  woodCap: 1.8,
  woodAmb: 0.95,
  woodBase: 0,
  woodSpec: 0.4,
  woodVar: 0.8,
  woodReach: 0.6,
  woodTurn: -10,
  woodLift: 0.4,
  twigForm: 0.5,
  seat: 1,
  seatDesat: 0.1,
  seatDim: 0.12,
  seatCool: 0.15,
  seatForm: 0.45,
  seatBias: 0.2,
  seatHead: 0.5,
  seatVar: 0.1,
  sunSat: 1.15,
  sunGain: 1.12,
  leakCut: 0.2,
  seatTail: 0.8,
  sockFade: 0.7,
  sockMix: 1,
  sockH: 0,
  paleCool: 0.5,
  sockTop: 0.3,
  castMax: 24,
  seatRise: 0.7,
  castCore: 0.4,
  snowForm: 1.2,
  snowGrain: 0.25,
  snowWarm: 0.5,
  snowBias: 0.2,
  woodKeep: 0.5,
  woodBig: 0.5,
  castSun: 0.6,
  snowCool: 0.6,
  castK: 0.6,
  castLift: 0.8,
  castWide: 0.4,
  castLen: 1.4,
  castTurn: 0.3,
  castRound: 1.3,
  castCool: 0.9,
  pawK: 0.6,
  pawWide: 3,
  castCap: 0.45,
  twigSun: 1.1,
};

const KEYS = Object.keys(FORM).slice(2);

export function create({ renderer: r, world: W, options }) {
  const P = { ...FORM, ...(options.form || {}) },
    D = (r.fm = new Float32Array(60));
  let on = true;
  (W.tunables ||= {}).form = P;
  r.formHook = () => {
    if (!on) {
      D.fill(0);
      return;
    }
    const L = r.sun.dir,
      a = Math.atan2(L[2], L[0]) + (P.turn * Math.PI) / 180,
      n = Math.hypot(1, P.lift);
    D.set([Math.cos(a) / n, P.lift / n, Math.sin(a) / n, 1]);
    KEYS.forEach((k, i) => (D[4 + i] = P[k]));
  };
  W.probeFeatures = Object.assign(W.probeFeatures || {}, {
    lightForm: (v) => {
      on = !!v;
    },
  });
  return { name: 'lightform', order: -900 };
}
