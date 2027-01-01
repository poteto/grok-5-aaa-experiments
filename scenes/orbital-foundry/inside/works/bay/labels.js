export const ATLAS = 2048;
export const ATLAS_PX = 3072;

const L = [];
const def = (key, w, h, fn) => L.push({ key, w, h, fn });
const F = (px, wt = 600) => `${wt} ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
const MONO = (px, wt = 600) => `${wt} ${px}px Menlo, "Courier New", monospace`;
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function barcode(c, x, y, w, h, col = '#111') {
  c.fillStyle = col;
  let p = x;
  while (p < x + w) {
    const b = 1 + Math.floor(rnd() * 4);
    c.fillRect(p, y, b, h);
    p += b + 1 + Math.floor(rnd() * 3);
  }
}
function qr(c, x, y, s) {
  const n = 12,
    q = s / n;
  c.fillStyle = '#111';
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) if (i === 0 || j === n - 1 || rnd() > 0.5) c.fillRect(x + i * q, y + j * q, q, q);
}
function txt(c, s, x, y, px, col = '#151515', al = 'left', wt = 600, max) {
  c.fillStyle = col;
  c.font = F(px, wt);
  c.textAlign = al;
  c.textBaseline = 'middle';
  c.fillText(s, x, y, max);
}
const SMALL = [
  'P/N 683-14207-3  S/N 1042',
  'RATED 28 VDC  6.5 A MAX',
  'TORQUE 2.8 N-M  CLASS II',
  'INSP 04/26  LOT 7719-B',
  'MASS 11.4 KG  CG MARKED',
  'VERIFY SEAL BEFORE MATE',
  'ESD SENSITIVE  GROUND FIRST',
  'DO NOT EXCEED 350 KPA',
  'CAGE 3F882  REV C',
  'STOW TEMP 4 TO 30 C',
];
const STEPS = [
  '1  ATTACH TETHER TO RING',
  '2  OPEN ACCESS COVER',
  '3  MATE QD TO FILL PORT',
  '4  SET VLV 2 TO OPEN',
  '5  VERIFY FLOW ON DISPLAY',
  '6  CLOSE VLV 2, VENT LINE',
  '7  DEMATE AND CAP PORT',
  '8  CLOSE COVER, LATCH x2',
];

function lines(c, x, y, w, n, gap, col = '#444', src = SMALL) {
  for (let i = 0; i < n; i++) {
    const len = w * (0.5 + rnd() * 0.5),
      t = src[i % src.length];
    c.font = MONO(gap * 0.72, 700);
    const m = c.measureText(t).width;
    c.save();
    c.translate(x, y + i * gap + gap * 0.2);
    c.scale(Math.min(1.25, Math.max(0.8, len / m)), 1);
    c.fillStyle = col;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(t, 0, 0, w);
    c.restore();
  }
}
const fine = (c, s, x, y, px, col, al = 'left') => {
  c.fillStyle = col;
  c.font = MONO(px, 500);
  c.textAlign = al;
  c.textBaseline = 'middle';
  c.fillText(s, x, y);
};
function stripes(c, x, y, w, h, a = '#e0a010', b = '#151515') {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = a;
  c.fillRect(x, y, w, h);
  c.fillStyle = b;
  for (let i = -h; i < w + h; i += h * 1.2) {
    c.beginPath();
    c.moveTo(x + i, y + h);
    c.lineTo(x + i + h * 0.6, y + h);
    c.lineTo(x + i + h * 1.6, y);
    c.lineTo(x + i + h, y);
    c.fill();
  }
  c.restore();
}
const INV = [
  ['C-104', 'EVA TOOLS'],
  ['C-117', 'SPARES / VALVES'],
  ['C-203', 'FOOD  14D'],
  ['C-208', 'WATER SYS'],
  ['C-311', 'CREW PROV'],
  ['C-316', 'MED KIT'],
  ['C-402', 'CABLES'],
  ['C-409', 'FILTERS'],
  ['C-512', 'SAMPLE RTN'],
  ['C-520', 'SOFT GOODS'],
  ['C-601', 'AVIONICS'],
  ['C-615', 'FASTENERS'],
];
INV.forEach(([id, s], i) =>
  def('inv' + i, 256, 160, (c, w, h) => {
    c.fillStyle = '#e9e7e0';
    c.fillRect(0, 0, w, h);
    c.fillStyle = ['#2a4f8f', '#555', '#b5651d', '#2f6f4f'][i % 4];
    c.fillRect(0, 0, w, 34);
    txt(c, 'CARGO TRANSFER', 10, 18, 18, '#fff', 'left', 700);
    txt(c, id, 10, 62, 36, '#111', 'left', 700);
    txt(c, s, 10, 96, 20, '#222', 'left', 600, 170);
    barcode(c, 10, 116, 150, 32);
    qr(c, 190, 50, 54);
    txt(c, (8 + i * 1.7).toFixed(1) + ' KG', 246, 132, 16, '#222', 'right');
    fine(c, 'CTB-' + (4100 + i * 73), w - 8, 18, 9, '#ffffffcc', 'right');
    fine(c, '0 ' + (71420 + i * 311) + ' ' + (30211 + i * 97), 85, 153, 7, '#333', 'center');
    fine(c, 'S/N ' + (1020 + i * 7), 217, 112, 8, '#333', 'center');
    c.fillStyle = '#bbb';
    c.fillRect(10, 108, 170, 0.8);
    c.strokeStyle = '#999';
    c.lineWidth = 3;
    c.strokeRect(1, 1, w - 2, h - 2);
  }),
);
for (let i = 0; i < 8; i++)
  def('loc' + i, 256, 64, (c, w, h) => {
    c.fillStyle = '#1c1d1f';
    c.fillRect(0, 0, w, h);
    txt(c, ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4'][i], 14, h / 2 + 2, 40, '#eee', 'left', 700);
    txt(
      c,
      ['STOWAGE', 'STOWAGE', 'EQUIPMENT', 'TOOLS', 'PAYLOAD', 'PAYLOAD', 'SPARES', 'RETURN'][i],
      w - 12,
      h / 2 + 2,
      20,
      '#bbb',
      'right',
      600,
    );
  });
const plac = (key, a, b, bg = '#e6e4dc', fg = '#151515', bar) =>
  def(key, 384, 128, (c, w, h) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    if (bar) {
      c.fillStyle = bar;
      c.fillRect(0, 0, 18, h);
    }
    txt(c, a, bar ? 34 : 18, 46, 40, fg, 'left', 700, w - 50);
    txt(c, b, bar ? 34 : 18, 94, 22, fg, 'left', 500, w - 50);
    fine(
      c,
      'DCL ' + (1000 + ((key.length * 7919 + a.charCodeAt(0) * 31) % 9000)) + '-0' + (1 + (key.length % 9)),
      w - 8,
      h - 9,
      8,
      fg + '99',
      'right',
    );
  });
plac('airlock', 'AIRLOCK', 'CREW CABIN ACCESS', '#e6e4dc', '#151515', '#1d1d1d');
plac('lift', 'DEPLOYER', 'CARRIAGE TRAVEL  ·  STAND CLEAR', '#e0a010', '#151515');
plac('umb', 'UMBILICAL', 'O2 / COMM / PWR  ·  PORT', '#e6e4dc', '#151515', '#2a4f8f');
plac('o2', 'OXYGEN', 'HIGH PRESSURE  30 MPa', '#e6e4dc', '#151515', '#2f7f4f');
plac('n2', 'NITROGEN', 'HIGH PRESSURE  30 MPa', '#e6e4dc', '#151515', '#333');
plac('pwr', 'POWER DIST', '120 VDC  ·  BUS A', '#e6e4dc', '#151515', '#b02a20');
plac('door', 'PAYLOAD DOOR', 'DRIVE  ·  KEEP CLEAR', '#e6e4dc', '#151515', '#e0a010');
plac('tools', 'EVA TOOLS', 'STOW AND TETHER', '#e6e4dc', '#151515', '#1d1d1d');
plac('caution', 'CAUTION', 'PINCH POINT', '#e0a010', '#151515');
plac('vent', 'VENT / REPRESS', 'MANUAL OVERRIDE', '#e6e4dc', '#151515', '#2a4f8f');
plac('comm', 'COMM PANEL', 'UHF  ·  DECK LOOP', '#1c1d1f', '#e8e8e8');
plac('therm', 'THERMAL LOOP', 'COOLANT SUPPLY / RETURN', '#e6e4dc', '#151515', '#2a6f9f');
plac('nostep', 'NO STEP', 'KEEP OFF', '#e6e4dc', '#b02a20', '#b02a20');
plac('emerg', 'EMERGENCY', 'RELEASE', '#b02a20', '#fff');
plac('deck', 'PAYLOAD BAY', 'VENTED VOLUME', '#e6e4dc', '#151515');
plac('berth2', 'BERTH 2', 'PAYLOAD STOWAGE', '#e6e4dc', '#151515', '#b5651d');
plac('berth3', 'BERTH 3', 'PAYLOAD STOWAGE', '#e6e4dc', '#151515', '#b5651d');
plac('berth4', 'BERTH 4', 'PAYLOAD STOWAGE', '#e6e4dc', '#151515', '#b5651d');
plac('berth', 'SERVICE BERTH 1', 'PAYLOAD SERVICING  ·  80 KG MAX', '#e6e4dc', '#151515', '#b5651d');
plac('push', 'PUSH-OFF', 'BOOT CONTACT AREA', '#1c1d1f', '#e8e8e8');
plac('fuel', 'REFUEL', 'SERVICE LINE  ·  CAPPED', '#e6e4dc', '#151515', '#2f7f4f');
plac('feet', 'FOOT RESTRAINT', 'LOCK HEELS BEFORE WORK', '#e6e4dc', '#151515', '#e0a010');
plac('ch4', 'CH4 FEED', 'HEADER TANK  ·  CRYOGENIC', '#e6e4dc', '#151515', '#b02a20');
plac('lox', 'LOX FEED', 'HEADER TANK  ·  CRYOGENIC', '#e6e4dc', '#151515', '#2a6f9f');
for (let i = 0; i < 2; i++)
  def('big' + i, 256, 128, (c) => {
    c.scale(0.5, 0.5);
    const w = 512,
      h = 256;
    c.fillStyle = i % 2 ? '#d8d8d4' : '#1c1d1f';
    c.fillRect(0, 0, w, h);
    txt(c, ['01', '02', '03', '04'][i], w / 2, h / 2 + 8, 220, i % 2 ? '#1c1d1f' : '#e8e8e8', 'center', 700);
  });
def('data', 256, 160, (c, w, h) => {
  c.fillStyle = '#b9bcbf';
  c.fillRect(0, 0, w, h);
  txt(c, 'ASSY  0417-220-03', 12, 24, 18, '#111', 'left', 700);
  lines(c, 12, 48, 160, 7, 14, '#333');
  qr(c, 190, 90, 54);
});
def('data2', 256, 160, (c, w, h) => {
  c.fillStyle = '#e8e6df';
  c.fillRect(0, 0, w, h);
  txt(c, 'PROCEDURE', 12, 22, 20, '#111', 'left', 700);
  c.fillRect(12, 38, w - 24, 3);
  lines(c, 12, 52, 220, 8, 13, '#444', STEPS);
});
def('warn', 128, 128, (c, w, h) => {
  c.fillStyle = '#e6e4dc';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#e0a010';
  c.strokeStyle = '#111';
  c.lineWidth = 8;
  c.beginPath();
  c.moveTo(64, 14);
  c.lineTo(116, 108);
  c.lineTo(12, 108);
  c.closePath();
  c.fill();
  c.stroke();
  txt(c, '!', 64, 76, 60, '#111', 'center', 800);
});
def('arrow', 256, 64, (c, w, h) => {
  c.fillStyle = '#e6e4dc';
  c.fillRect(0, 0, w, h);
  txt(c, 'FWD', 20, 34, 34, '#111', 'left', 700);
  c.fillStyle = '#111';
  c.fillRect(120, 26, 80, 12);
  c.beginPath();
  c.moveTo(236, 32);
  c.lineTo(196, 10);
  c.lineTo(196, 54);
  c.fill();
});
def('lock', 256, 64, (c, w, h) => {
  c.fillStyle = '#e6e4dc';
  c.fillRect(0, 0, w, h);
  txt(c, 'LOCK', 14, 34, 28, '#2f6f4f', 'left', 700);
  txt(c, 'OPEN', w - 14, 34, 28, '#b02a20', 'right', 700);
});
def('tag', 256, 64, (c, w, h) => {
  c.fillStyle = '#b02a20';
  c.fillRect(0, 0, w, h);
  txt(c, 'REMOVE BEFORE FLIGHT', w / 2, 34, 20, '#fff', 'center', 700, w - 16);
});
def('haz', 256, 64, (c, w, h) => stripes(c, 0, 0, w, h));
def('gauge', 128, 128, (c, w, h) => {
  c.fillStyle = '#e8e8e4';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = '#111';
  c.lineWidth = 3;
  for (let i = 0; i <= 10; i++) {
    const a = 2.4 + i * 0.46;
    c.beginPath();
    c.moveTo(64 + 44 * Math.cos(a), 64 + 44 * Math.sin(a));
    c.lineTo(64 + 56 * Math.cos(a), 64 + 56 * Math.sin(a));
    c.stroke();
  }
  c.lineWidth = 1;
  for (let i = 0; i < 50; i++) {
    if (i % 5 === 0) continue;
    const a = 2.4 + i * 0.092;
    c.beginPath();
    c.moveTo(64 + 50 * Math.cos(a), 64 + 50 * Math.sin(a));
    c.lineTo(64 + 56 * Math.cos(a), 64 + 56 * Math.sin(a));
    c.stroke();
  }
  for (let i = 0; i <= 10; i += 2) {
    const a = 2.4 + i * 0.46;
    txt(c, String(i * 3), 64 + 30 * Math.cos(a), 64 + 30 * Math.sin(a), 8, '#111', 'center');
  }
  txt(c, 'MPa', 64, 92, 9, '#111', 'center');
  c.fillStyle = '#111';
  c.beginPath();
  c.arc(64, 64, 5, 0, 7);
  c.fill();
  c.strokeStyle = '#2f7f4f';
  c.lineWidth = 7;
  c.beginPath();
  c.arc(64, 64, 40, 3.6, 5.2);
  c.stroke();
  c.strokeStyle = '#b02a20';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(64, 64);
  c.lineTo(84, 26);
  c.stroke();
});
def('sw', 384, 192, (c, w, h) => {
  c.fillStyle = '#2a2c2f';
  c.fillRect(0, 0, w, h);
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 6; i++) {
      txt(c, ['PWR', 'BUS', 'HTR', 'VLV', 'FAN', 'LTS'][i] + (j + 1), 36 + i * 62, 22 + j * 62, 14, '#ddd', 'center');
      c.fillStyle = '#888';
      c.fillRect(14 + i * 62, 34 + j * 62, 44, 2);
      fine(c, 'ON', 60 + i * 62, 42 + j * 62, 6, '#aaa', 'center');
      fine(c, 'OFF', 60 + i * 62, 60 + j * 62, 6, '#aaa', 'center');
    }
});

def('scr0', 512, 320, (c, w, h) => {
  c.fillStyle = '#05080c';
  c.fillRect(0, 0, w, h);
  txt(c, 'PAYLOAD BAY', 20, 28, 24, '#dfe8f0', 'left', 600);
  txt(c, 'VENTED', w - 20, 28, 22, '#f0b040', 'right', 700);
  c.fillStyle = '#234';
  c.fillRect(20, 50, w - 40, 2);
  [
    ['DECK PRESS', '0.00 kPa'],
    ['AIRLOCK', '101.2 kPa'],
    ['DOOR', 'OPEN'],
    ['DEPLOYER', 'READY'],
    ['UMB A', 'FLOW'],
    ['UMB B', 'FLOW'],
  ].forEach(([a, b], i) => {
    txt(c, a, 20, 80 + i * 38, 18, '#8aa', 'left', 500);
    c.font = MONO(20);
    c.fillStyle = i === 2 ? '#f0b040' : '#7fe0a0';
    c.textAlign = 'right';
    c.fillText(b, 300, 80 + i * 38);
  });
  c.strokeStyle = '#4af';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(410, 170, 80, 0, 7);
  c.stroke();
  c.strokeStyle = '#f0b040';
  c.lineWidth = 8;
  c.beginPath();
  c.arc(410, 170, 80, -2.1, -1.05);
  c.stroke();
  c.fillStyle = '#7fe0a0';
  c.fillRect(395, 110, 14, 14);
  c.fillRect(440, 190, 14, 14);
});
def('scr1', 512, 320, (c, w, h) => {
  c.fillStyle = '#05080c';
  c.fillRect(0, 0, w, h);
  txt(c, 'DEPLOYER', 20, 28, 24, '#dfe8f0', 'left', 600);
  for (let i = 0; i < 4; i++) {
    c.fillStyle = '#123';
    c.fillRect(30 + i * 50, 70, 30, 200);
    c.fillStyle = '#4af';
    const v = 60 + rnd() * 120;
    c.fillRect(30 + i * 50, 270 - v, 30, v);
  }
  c.strokeStyle = '#7fe0a0';
  c.lineWidth = 3;
  c.beginPath();
  for (let i = 0; i <= 20; i++) c.lineTo(250 + i * 12, 180 - 50 * Math.sin(i * 0.3) - rnd() * 20);
  c.stroke();
  c.fillStyle = '#234';
  for (let i = 0; i < 3; i++) c.fillRect(250, 250 + i * 18, 200 - i * 40, 8);
});
def('scr2', 512, 320, (c) => {
  c.scale(0.8, 0.8);
  const w = 640,
    h = 400;
  c.fillStyle = '#04070b';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#12324a';
  c.fillRect(0, 0, w, 56);
  txt(c, 'PAYLOAD SERVICE', 20, 30, 30, '#eaf4ff', 'left', 700);
  txt(c, 'BERTH 1', w - 20, 30, 24, '#8fd0ff', 'right', 600);
  [
    ['INSPECT', 'DONE'],
    ['REFUEL', 'DONE'],
    ['AVIONICS', 'PASS'],
    ['COVER', 'CLOSED'],
    ['RELEASE', 'READY'],
  ].forEach(([a, b], i) => {
    const y = 96 + i * 46;
    c.fillStyle = i === 4 ? '#f0b040' : '#4fd890';
    c.fillRect(22, y - 13, 26, 26);
    txt(c, a, 64, y, 26, '#d8e4ee', 'left', 600);
    c.font = MONO(24, 700);
    c.fillStyle = i === 4 ? '#f0b040' : '#4fd890';
    c.textAlign = 'right';
    c.fillText(b, 380, y);
  });
  c.strokeStyle = '#4ab0ff';
  c.lineWidth = 4;
  c.strokeRect(470, 130, 90, 110);
  c.fillStyle = '#1d4f8a';
  c.fillRect(420, 150, 40, 70);
  c.fillRect(570, 150, 40, 70);
  c.beginPath();
  c.arc(515, 120, 30, Math.PI, 0);
  c.stroke();
  c.fillStyle = '#123';
  c.fillRect(420, 270, 190, 18);
  c.fillStyle = '#4fd890';
  c.fillRect(420, 270, 180, 18);
  txt(c, 'PROP 96%', 515, 310, 22, '#d8e4ee', 'center');
  c.fillStyle = '#f0b040';
  c.fillRect(0, h - 50, w, 50);
  txt(c, 'CLEARED FOR DEPLOY', w / 2, h - 24, 28, '#111', 'center', 800);
});
def('check', 228, 320, (c) => {
  c.scale(0.7125, 0.714);
  const w = 320,
    h = 448;
  c.fillStyle = '#ecebe4';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#1c1d1f';
  c.fillRect(0, 0, w, 64);
  txt(c, 'SERVICE CHECKLIST', w / 2, 34, 26, '#fff', 'center', 700);
  [
    'TETHER ON',
    'OPEN COVER',
    'CONNECT LINE',
    'REFUEL',
    'LEAK CHECK',
    'CAP LINE',
    'CLOSE COVER',
    'TORQUE x8',
    'RELEASE',
  ].forEach((s, i) => {
    const y = 96 + i * 39;
    c.strokeStyle = '#222';
    c.lineWidth = 3;
    c.strokeRect(18, y - 12, 24, 24);
    if (i < 8) {
      c.strokeStyle = '#1a7a3a';
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(22, y);
      c.lineTo(29, y + 8);
      c.lineTo(42, y - 10);
      c.stroke();
    }
    txt(c, s, 58, y + 1, 22, '#151515', 'left', 600);
  });
});
def('svc', 384, 128, (c, w, h) => {
  c.fillStyle = '#e6e4dc';
  c.fillRect(0, 0, w, h);
  stripes(c, 0, 0, w, 22);
  txt(c, 'SERVICE PANEL', w / 2, 62, 40, '#151515', 'center', 800);
  txt(c, 'PROP FILL / DATA', w / 2, 104, 24, '#b02a20', 'center', 700);
});
plac('reel', 'SERVICE LINE', 'PROP / PWR  ·  STOW ON REEL', '#e6e4dc', '#151515', '#2f7f4f');
for (let i = 0; i < 6; i++)
  def('hr' + i, 128, 48, (c, w, h) => {
    c.fillStyle = '#d9d6cc';
    c.fillRect(0, 0, w, h);
    txt(c, String(3412 + i * 37), w / 2, h / 2 + 2, 34, '#111', 'center', 700);
  });
def('doorBig', 768, 160, (c, w, h) => {
  c.fillStyle = '#d8d6cf';
  c.fillRect(0, 0, w, h);
  stripes(c, 0, 0, w, 26);
  txt(c, 'PAYLOAD DOOR', w / 2, 78, 72, '#151515', 'center', 800);
  txt(c, 'KEEP CLEAR OF TRAVEL', w / 2, 134, 32, '#b02a20', 'center', 700);
});

let x = 0,
  y = 0,
  row = 0;
const PAD = 8;
export const RECTS = {};
for (const l of [...L].sort((a, b) => b.h - a.h)) {
  if (x + l.w + PAD * 2 > ATLAS) {
    x = 0;
    y += row;
    row = 0;
  }
  l.x = x + PAD;
  l.y = y + PAD;
  x += l.w + PAD * 2;
  row = Math.max(row, l.h + PAD * 2);
  RECTS[l.key] = {
    u0: (l.x + 1) / ATLAS,
    v0: (l.y + 1) / ATLAS,
    u1: (l.x + l.w - 1) / ATLAS,
    v1: (l.y + l.h - 1) / ATLAS,
    aspect: l.w / l.h,
  };
}
export function drawAtlas() {
  const cv = new OffscreenCanvas(ATLAS_PX, ATLAS_PX),
    c = cv.getContext('2d');
  c.scale(ATLAS_PX / ATLAS, ATLAS_PX / ATLAS);
  c.fillStyle = '#888';
  c.fillRect(0, 0, ATLAS, ATLAS);
  seed = 7;
  for (const l of L) {
    c.save();
    c.translate(l.x, l.y);
    c.beginPath();
    c.rect(0, 0, l.w, l.h);
    c.clip();
    l.fn(c, l.w, l.h);
    c.restore();
  }
  return cv;
}
