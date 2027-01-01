export const DM = {
  stone: 64,
  concrete: 65,
  brick: 66,
  rubble: 67,
  render: 68,
  metal: 69,
  void: 70,
  clay: 71,
  mortar: 72,
};
export const enc = (m) => Math.min(1, Math.max(0, (m + 1) / 4));
