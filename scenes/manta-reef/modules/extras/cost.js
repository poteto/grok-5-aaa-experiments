export const COST = {
  fineShafts: {
    '1-turn': [
      [0, 0],
      [0.5, 0.35],
      [1, 0.41],
    ],
    '2-descend': [
      [0, 0],
      [0.5, 0.35],
      [1, 0.43],
    ],
    '3-turn': [
      [0, 0],
      [0.5, 0.34],
      [1, 0.41],
    ],
    '4-turn': [
      [0, 0],
      [0.5, 0.32],
      [1, 0.42],
    ],
    default: [
      [0, 0],
      [0.5, 0.34],
      [1, 0.42],
    ],
  },
  causticNet: {
    '1-turn': [
      [0, 0],
      [0.5, 1.25],
      [1, 1.25],
    ],
    '2-descend': [
      [0, 0],
      [0.5, 1.25],
      [1, 1.25],
    ],
    '3-turn': [
      [0, 0],
      [0.5, 1.27],
      [1, 1.27],
    ],
    '4-turn': [
      [0, 0],
      [0.5, 1.24],
      [1, 1.24],
    ],
    default: [
      [0, 0],
      [0.5, 1.25],
      [1, 1.25],
    ],
  },
};

export const ROOM = { '1-turn': 1.6, '2-descend': 0.7, '3-turn': 0, '4-turn': 1.8, free: 1.1 };

export const LATE = { causticNet: { shots: ['1-turn', '4-turn'] } };

export const MORE_GI = { '1-turn': 1.4, '4-turn': 1.7 };
