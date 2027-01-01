export const SZ = 2048;
export const AT = {},
  CELLS = [];
const cell = (name, x, y, w, h) => {
  const p = 2;
  AT[name] = [(x + p) / SZ, (y + p) / SZ, (x + w - p) / SZ, (y + h - p) / SZ];
  CELLS.push({ name, x, y, w, h });
};
for (let i = 0; i < 6; i++) cell('dial' + i, (i % 6) * 340, 0, 340, 340);
for (let i = 0; i < 16; i++) cell('tag' + i, (i % 8) * 256, 340 + Math.floor(i / 8) * 128, 256, 128);
for (let i = 0; i < 24; i++) cell('lab' + i, (i % 12) * 170, 596 + Math.floor(i / 12) * 72, 170, 72);
cell('ledger0', 0, 740, 512, 680);
cell('ledger1', 512, 740, 512, 680);
cell('tech0', 1024, 740, 512, 680);
cell('tech1', 1536, 740, 512, 680);
cell('rule', 0, 1420, 1536, 160);
cell('scale', 1536, 1420, 512, 160);
['note0', 'draw0', 'cat0', 'cat1'].forEach((n, i) => cell(n, i * 256, 1580, 256, 340));
for (let i = 0; i < 8; i++)
  cell(i < 4 ? 'env' + i : 'cov' + (i - 4), 1024 + (i % 4) * 256, 1580 + Math.floor(i / 4) * 170, 256, 170);
for (let i = 0; i < 12; i++) cell('num' + i, i * 96, 1920, 96, 96);
for (let i = 0; i < 4; i++) cell('plate' + i, 1152 + (i % 2) * 448, 1920 + Math.floor(i / 2) * 64, 448, 64);
for (let i = 4; i < 8; i++) AT['env' + i] = AT['env' + (i - 4)];
for (let i = 1; i < 4; i++) AT['note' + i] = AT.note0;
