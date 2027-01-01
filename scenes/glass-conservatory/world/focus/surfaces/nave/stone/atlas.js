export const N = 1024;

export const FONT_MAP = { x0: -1.04, x1: 1.04, y0: -0.3, y1: 3.32, z0: -0.7, z1: 0.8 };
export const FONT_RECT = { front: [8, 8, 584, 1008], bowl: [608, 8, 408, 200], side: [608, 224, 408, 792] };

export const RELIEF = 0.024;

export const BOWL_MAP = { a: 1.7, y0: 0.58, y1: 1.0, zc: 0.45 };

export const WALLS = [
  { id: 'wingW', axis: 'z', at: -5.5, u0: -28.0, u1: -9.25, y0: -0.1, y1: 5.4, rect: [4, 4, 1016, 400] },
  { id: 'mainW', axis: 'z', at: -5.5, u0: -9.25, u1: 9.25, y0: -0.1, y1: 8.3, rect: [4, 412, 1016, 340] },
  { id: 'end', axis: 'x', at: -27.875, u0: -5.6, u1: 0.6, y0: -0.1, y1: 5.4, rect: [4, 760, 400, 260] },
  { id: 'part', axis: 'x', at: -9.0, u0: -5.6, u1: 5.6, y0: -0.1, y1: 4.6, rect: [412, 760, 608, 260] },
];

export const DOOR_MAP = { x0: -5.5, x1: 0.5, y0: -0.1, y1: 4.4, rect: [8, 8, 1008, 756] };
