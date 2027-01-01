export const FOLD_OUT = [-0.15, -0.8, -0.55];

export const CRUISE = {
  follow: 0.7,
  trim: -0.02,
  neck: -0.06,
  sCurve: 0.18,
  head: 0.04,
  ankle: [0.17, -0.06, 1],
  reach: 4.35,
  pole: [0.7, -0.75, -0.2],
  foot: [0.0, -0.06, 1],
  toes: [-0.03, -0.1, 1],
};

export const STOW_STAGED = {
  via: [-0.2, 0.7, 0.5],
  elbow: [-1, 0.8, 0.9],
  even: true,
  carry: { lead: [-0.9, 0.45, 0.45], top: [-0.17, -0.9, 0.05], at: 0.5, fan: [0, 1], flex: -0.06, seq: 0.06 },
  far: { lead: [-0.85, 0.5, -0.15], top: [-0.1, -0.85, 0.4], at: 0.45, fan: [0, 1], flex: -0.06, seq: 0.0 },
};
