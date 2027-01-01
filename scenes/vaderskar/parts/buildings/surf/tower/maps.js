export const H0 = 7.2;
export const K = H0 / 284;
export const Y = (py) => (642 - py) * K;
export const R = (px) => px * K;
const DEG = Math.PI / 180,
  TAU = Math.PI * 2;
export const OCT = Math.cos(22.5 * DEG),
  TAN = Math.tan(22.5 * DEG);

export const D = {
  baseR: R(59.5),
  baseTop: Y(609.5),
  cylR: R(39),
  galBot: Y(518.5),
  deck: Y(508.5),
  galR: R(63.5),
  railH: R(44),
  upA: R(35),
  upTop: Y(437),
  lanBot: Y(436),
  lanTop: Y(424),
  lanA0: R(35.3),
  lanA1: R(40),
  eaveA: R(46),
  eaveY: Y(421),
  apexY: Y(379.5),
  tip: H0,
};

export const F = {
  ladderA: -72 * DEG,
  galRot: 17 * DEG,
  upRot: 1.5 * DEG,
  crustA: -50 * DEG,
  sunAz: 32 * DEG,
  doorFace: 2,
  hoopY: Y(566),
  hoopOff: 0.17,
  seamY: Y(566) - 0.42,
  stays: [-4, 56, 116, 176, 236, 331].map((d) => d * DEG),
  ladBr: [Y(526), Y(558), Y(591)],
  bolts: 12,
  vents: [1, 5],
  roofRailY: Y(407.5),
  roofRailR: R(40.5),
};

export const TC = {
  WALL: 1,
  TOP: 2,
  PED: 3,
  HOUSE: 4,
  FASCIA: 5,
  DECK: 6,
  ROOF: 7,
  GLASS: 8,
  FIT: 9,
  RFIT: 10,
  UNDER: 11,
  METAL: 13,
  DOOR: 14,
};

export const ROOF = (() => {
  const Re = D.eaveA / OCT,
    neckR = R(3.6),
    yN = D.apexY - (D.apexY - D.eaveY) * (neckR / Re);
  const r = (t) => Re + (neckR - Re) * t - 0.045 * Math.sin(Math.PI * Math.pow(t, 0.8)) + 0.02 * Math.pow(1 - t, 6);
  const y = (t) => D.eaveY + (yN - D.eaveY) * t;
  return { Re, neckR, yN, r, y, len: Math.hypot((Re - neckR) * OCT, yN - D.eaveY) };
})();

export const ATLAS = { w: 4096, h: 2048 };
const faceW = 2 * D.upA * TAN,
  houseH = D.upTop - D.deck;
const galW = 2 * D.galR * Math.sin(22.5 * DEG);
export const FASCIA = { y0: D.galBot - 0.03, y1: D.deck + 0.04, w: galW };
export const MAPS = {
  wall: { x: 0, y: 0, w: 4096, h: 448, mw: TAU * D.baseR, mh: 1.0364, hr: 0.012, wrap: true },
  ped: { x: 0, y: 448, w: 2048, h: 768, mw: TAU * D.cylR, mh: D.galBot - D.baseTop, hr: 0.006, wrap: true },
  house: { x: 2048, y: 448, w: 2048, h: 640, mw: 8 * faceW, mh: houseH, hr: 0.006, cells: 8 },
  fascia: { x: 2048, y: 1088, w: 2048, h: 128, mw: 8 * galW, mh: FASCIA.y1 - FASCIA.y0, hr: 0.006, cells: 8 },
  roof: { x: 0, y: 1216, w: 2560, h: 512, mw: 8 * 2 * D.eaveA * TAN * 1.03, mh: ROOF.len, hr: 0.012, cells: 8 },
  glass: { x: 2560, y: 1216, w: 1536, h: 128, mw: 8 * 0.84, mh: 0.33, hr: 0.002, cells: 8 },
  deck: { x: 2560, y: 1344, w: 1536, h: 192, mw: TAU * 1.2, mh: 0.8, hr: 0.005, wrap: true, r0: 0.85 },
  top: { x: 2560, y: 1536, w: 1536, h: 192, mw: TAU * 1.25, mh: 0.62, hr: 0.01, wrap: true, r0: 0.93 },
  flag: { x: 0, y: 1728, w: 512, h: 320, mw: 2.4, mh: 1.5, hr: 0.01 },
  pen: { x: 512, y: 1728, w: 1536, h: 128, mw: 4.8, mh: 0.4, hr: 0.01 },
};
