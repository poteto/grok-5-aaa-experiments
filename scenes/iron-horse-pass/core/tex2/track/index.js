//
import { tex2 } from '../index.js';
import { ready as camsReady } from '../cams.js';
import { baker, sceneData } from './bake.js';
import { streamer, HEAD } from './stream.js';
import { RAIL_C } from '../../../parts/works/dims.js';
import { SUN_DIR } from '../../../layout.js';
import { NPAGE } from './layout.js';

const PIN_FOOT = 0.016; //
let cur = null;

/*                                                                */
function filmViews(T, S) {
  const cuts = [0, ...(T.cuts?.() || []).filter((c) => c > 0)],
    shots = [];
  cuts.forEach((c, i) => {
    const len = (cuts[i + 1] ?? c + 4) - c,
      at = (u) => T.viewAt(c + 1 / 60 + u * len);
    const mid = at(0.5);
    if (!mid) return;
    const first = at(0),
      foot = Math.min(S.footprint(mid), S.footprint(first));
    if (foot < PIN_FOOT) shots.push({ foot, t: c, views: [first, ...[0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 0.98].map(at)] });
  });
  shots.sort((a, b) => a.foot - b.foot);
  return { views: shots.map((s) => s.views), shots: shots.map((s) => s.t) };
}

export function attachWear(ctx, WT, B, tab, maps) {
  let bk = null,
    tbuf = null;
  try {
    const T = tex2(ctx),
      dev = ctx.device;
    bk = baker(dev, sceneData(B.ties, B.ch), maps.view);
    const S = streamer({ site: WT.W.site, ties: B.ties, sun: SUN_DIR, RC: RAIL_C, s0: WT.s0, s1: WT.s1 });
    const base = tab.byteLength;
    tbuf = dev.createBuffer({
      label: 't2k.table',
      size: base + S.tab.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    dev.queue.writeBuffer(tbuf, 0, tab);
    dev.queue.writeBuffer(tbuf, base, S.tab, 0, HEAD * 4);
    const flush = () => S.flush(dev, tbuf, base + HEAD * 16);
    let live = false,
      dead = false,
      filled = false,
      shots = [],
      ahead0 = 0,
      head = '';
    const header = (on, tint = 0, bias = 0) => {
      const key = on + ',' + tint + ',' + bias;
      if (key === head) return;
      head = key;
      S.tab.set([on, tint, bias, 0]);
      dev.queue.writeBuffer(tbuf, base, S.tab, 0, 4);
    };
    const stop = () => {
      dead = true;
      header(0);
    };
    const fill = () => {
      if (filled || !live || dead) return;
      try {
        if (!T.viewAt?.(0)) return;
        filled = true;
        const F = filmViews(T, S),
          jobs = S.fillAhead(F.views, 180);
        shots = F.shots;
        ahead0 = jobs.length;
        bk.run(jobs);
        flush();
      } catch (e) {
        filled = true;
        console.warn('t2k:', e?.message || e);
      }
    };
    const ready = Promise.all([bk.ready, maps.ready, camsReady])
      .then(() => {
        if (dead || !bk.ok) return;
        bk.run(S.fixed());
        flush();
        live = true;
      })
      .catch((e) => {
        console.warn('t2k:', e?.message || e);
        stop();
      });
    ctx.track?.(ready);
    cur = {
      tbuf,
      base: tab.length / 4,
      layout: [{ binding: 14, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } }],
      entries: [{ binding: 14, resource: bk.view }],
      prepare(e, fr, settle) {
        const on = T.on('track'),
          view = fr.views?.[0];
        if (dead || !live || !(on > 0) || !view) {
          header(0);
          return;
        }
        fill();
        const bias = T.bias();
        const jobs = S.update(view, {
          bias,
          settle,
          dt: Math.min(0.1, fr.histDt || 1 / 60),
          ahead: T.ahead?.(fr),
          budget: T.knob('track', 'budget', 6),
        });
        if (jobs.length) bk.run(jobs);
        flush();
        header(on, T.tint(), bias);
      },
      stop,
      stats() {
        return {
          poolMB: +((bk.bytes + tbuf.size - base) / 1048576).toFixed(1),
          pages: NPAGE,
          used: S.res.size,
          perLevel: S.perLevel(),
          generated: S.st.generated,
          total: S.st.total,
          wanted: S.st.wanted,
          pinned: S.st.pinned,
          gbias: S.st.gbias,
          shots,
          ahead0,
          compileMs: Math.round(bk.ms),
          err: bk.err,
        };
      },
      dispose() {
        dead = true;
        bk.dispose();
        cur = null;
      },
    };
    return cur;
  } catch (e) {
    console.warn('t2k off:', e?.message || e);
    try {
      bk?.dispose();
      tbuf?.destroy();
    } catch {}
    return (cur = null);
  }
}

export function create(a) {
  if (!cur) return null;
  const { prepare, stop, stats, dispose } = cur;
  return { layout: [], entries: [], prepare, stop, stats, dispose };
}
