import { TISSUE_W, TISSUE_H } from '../../creature/tissue.js';
import { WD_CHEAP, WD_HI } from '../../creature/wing-detail.js';

let active = null;

function spawn(rel, msg) {
  let w;
  try {
    w = new Worker(new URL(rel, import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
  const rec = { w, done: false };
  rec.p = new Promise((ok) => {
    rec.end = (v) => {
      if (rec.done) return;
      rec.done = true;
      w.onmessage = w.onerror = null;
      try {
        w.terminate();
      } catch {}
      ok(v);
    };
    w.onmessage = (e) => rec.end(e.data && !e.data.err ? e.data : null);
    w.onerror = (e) => {
      e.preventDefault?.();
      rec.end(null);
    };
  });
  w.postMessage(msg);
  return rec;
}

export function endCreature() {
  if (!active) return;
  const a = active;
  active = null;
  for (const r of a.jobs) r?.end(null);
}

export function start(options) {
  endCreature();
  if (options?.noCreatureWorkers || typeof Worker === 'undefined' || typeof document === 'undefined') return;
  const t0 = performance.now();
  const opts = { noBodyLod: !!options?.noBodyLod };
  const j0 = spawn('./w0.js', opts);
  const j1 = spawn('./w1.js', { useGatherBin: true });
  const j2 = spawn('./w2.js', 1);
  if (!j0 || !j1 || !j2) {
    j0?.end(null);
    j1?.end(null);
    j2?.end(null);
    return;
  }
  active = { t0, jobs: [j0, j1, j2], opts };
}

export async function takeCreature() {
  const a = active;
  if (!a) return null;
  active = null;
  const tWait = performance.now();
  let timer;
  const lim = new Promise((ok) => {
    timer = setTimeout(() => ok(null), 20000);
  });
  const res = await Promise.race([Promise.all(a.jobs.map((j) => j.p)), lim]);
  clearTimeout(timer);
  for (const j of a.jobs) j.end(null);
  const waitMs = Math.round(performance.now() - tWait);
  if (!res || !res[0] || !res[1] || !res[2]) return null;
  const [r0, r1, r2] = res;
  const KS = r0.KS;
  KS.tex = [KS.tex[0], KS.tex[1], ...r2.detLayers2, ...r1.fTex];
  const detMips = [r0.detMips01[0], r0.detMips01[1], ...r2.detMips2, ...r1.fMips];
  const tisLayers = [
    r1.left[0],
    r2.right[0],
    r1.left[1],
    r2.right[1],
    r1.left[2],
    r2.right[2],
    r1.j0.lo[0],
    r2.j1.lo[0],
    r1.j0.lo[1],
    r2.j1.lo[1],
    r1.j2.lo[0],
    r2.j3.lo[0],
    r1.j2.lo[1],
    r2.j3.lo[1],
  ];
  const tisMips = [
    r1.leftMips[0],
    r2.rightMips[0],
    r1.leftMips[1],
    r2.rightMips[1],
    r1.leftMips[2],
    r2.rightMips[2],
    r1.j0LoMips[0],
    r2.j1LoMips[0],
    r1.j0LoMips[1],
    r2.j1LoMips[1],
    r1.j2LoMips[0],
    r2.j3LoMips[0],
    r1.j2LoMips[1],
    r2.j3LoMips[1],
  ];
  if (!WD_CHEAP && r1.j4) {
    tisLayers.push(r1.j4.lo[0]);
    tisMips.push(r1.j4LoMip);
  }
  const tis = {
    w: TISSUE_W,
    h: TISSUE_H,
    layers: tisLayers,
    detail: { w: WD_HI.w, h: WD_HI.h, layers: [r1.j0.hi, r2.j1.hi] },
    detailMs: 0,
  };
  const wdetMips = [r1.j0HiMip, r2.j1HiMip];
  const x = (globalThis.__x ||= {});
  x.creature = {
    used: true,
    waitMs,
    sinceStartMs: Math.round(performance.now() - a.t0),
    w0: r0.timing,
    w1: r1.timing,
    w2: r2.timing,
  };
  return {
    body: r0.body,
    spars: r0.spars,
    tailR: r0.tailR,
    KS,
    tis,
    hornState: r0.hornState,
    memPre: { flanks: r0.flanks, stat: r1.memStat },
    gatherCache: r1.gatherCache,
    render: { M: r0.M, lodCpu: r0.lodCpu, dragonPack: r0.dragonPack, detMips, tisMips, wdetMips },
  };
}
