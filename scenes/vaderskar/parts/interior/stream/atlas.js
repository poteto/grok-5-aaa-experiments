export const CFG = { T0: 0.00025, AX: 1, PAGE: 128, BORDER: 8, LEVELS: 5, CELL: 32, COLS: 96 };

export function packAtlas(groups, cfg = CFG) {
  const { T0, AX, PAGE, LEVELS, CELL } = cfg;
  const TOP = PAGE << (LEVELS - 1);
  const cellsPerTop = TOP / CELL;
  const W = cfg.COLS * cellsPerTop;
  const gut = 1;
  let y = 0;
  const all = [],
    regions = [];
  for (const g of groups) {
    const y0 = y;
    const list = g.charts
      .map((c) => ({ c, cw: Math.ceil(c.w / (T0 * AX) / CELL) + 2 * gut, ch: Math.ceil(c.h / T0 / CELL) + 2 * gut }))
      .sort((a, b) => b.ch - a.ch || b.cw - a.cw);
    const shelves = [];
    for (const it of list) {
      let placed = false;
      for (const s of shelves) {
        for (const col of s.cols)
          if (it.cw <= col.w && col.y + it.ch <= s.h) {
            it.x = col.x;
            it.y = s.y + col.y;
            col.y += it.ch;
            placed = true;
            break;
          }
        if (placed) break;
        if (s.x + it.cw <= W && it.ch <= s.h) {
          it.x = s.x;
          it.y = s.y;
          s.cols.push({ x: s.x, w: it.cw, y: it.ch });
          s.x += it.cw;
          placed = true;
          break;
        }
      }
      if (!placed) {
        const s = { y, h: it.ch, x: it.cw, cols: [{ x: 0, w: it.cw, y: it.ch }] };
        it.x = 0;
        it.y = y;
        y += it.ch;
        shelves.push(s);
      }
      it.c.cx = it.x;
      it.c.cy = it.y;
      it.c.cw = it.cw;
      it.c.chh = it.ch;
      it.c.px = (it.x + gut) * CELL;
      it.c.py = (it.y + gut) * CELL;
      it.c.gid = all.length;
      it.c.mat = regions.length;
      all.push(it.c);
    }
    y = Math.ceil(y / cellsPerTop) * cellsPerTop;
    regions.push({ y0: y0 / cellsPerTop, y1: y / cellsPerTop });
  }
  const tw = W / cellsPerTop,
    th = y / cellsPerTop,
    lists = Array.from({ length: tw * th }, () => []);
  const mg = (cfg.BORDER + 8) << (LEVELS - 1);
  for (const c of all) {
    const x0 = Math.max(0, Math.floor((c.cx * CELL - mg) / TOP)),
      x1 = Math.min(tw - 1, Math.floor(((c.cx + c.cw) * CELL + mg) / TOP));
    const r = regions[c.mat],
      y0 = Math.max(r.y0, Math.floor((c.cy * CELL - mg) / TOP)),
      y1 = Math.min(r.y1 - 1, Math.floor(((c.cy + c.chh) * CELL + mg) / TOP));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) lists[j * tw + i].push(c.gid);
  }
  const n = lists.reduce((s, l) => s + l.length, 0),
    index = new Uint32Array(lists.length + 1 + n);
  let o = lists.length + 1;
  lists.forEach((l, i) => {
    index[i] = o;
    index.set(l, o);
    o += l.length;
  });
  index[lists.length] = o;
  const levels = [];
  let off = 0;
  for (let l = 0; l < LEVELS; l++) {
    const w = (W * CELL) / (PAGE << l),
      h = (y * CELL) / (PAGE << l);
    levels.push({ w, h, off });
    off += w * h;
  }
  const rowMat = new Int32Array(y / cellsPerTop);
  regions.forEach((r, m) => {
    for (let j = r.y0; j < r.y1; j++) rowMat[j] = m;
  });
  return { charts: all, index, tw, th, levels, entries: off, rowMat, width: W * CELL, height: y * CELL };
}
