import { COSTS } from './plan.js';

export const HOOKS = {
  '/forge/lens/index.js': [
    [
      "F.setVec4('uFx', 10, (c && c.focusDistance) || 100, R, A.c[0], A.c[1]);",
      "F.setVec4('uFx', 10, (c && c.focusDistance) || 100, R, A.c[0], A.c[1]); F.fgSoft = R; F.fgFocus = (c && c.focusDistance) || 100;",
    ],
  ],
};

const MACRO = ['s4', 's6', 's7'],
  IDS = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9'];
const per = (wide, macro, free) => ({
  default: free || wide,
  ...Object.fromEntries(IDS.map((s) => [s, MACRO.includes(s) ? macro : wide])),
});

export async function levers(ctrl, api) {
  const r = ctrl.renderer,
    out = [],
    undo = [];
  const cost = (k, d) => (COSTS && COSTS[k]) || d;
  const add = (c) => {
    out.push({ kind: 'shading', weight: 1, min: -1, max: 1, ...c });
    return c;
  };
  try {
    const { FRAME_OFFSETS } = await api.imp('engine/frame.js');
    const F = r.frame,
      at = FRAME_OFFSETS.uFx + 41;
    if (F && F.fgSoft !== undefined) {
      let k = 1,
        off = 1;
      const put = () => {
        if (F.fgSoft !== undefined) {
          F.data[at] = F.fgSoft * k;
          F.data[at - 1] = F.fgFocus * off;
        }
      };
      const up = F.upload;
      const mine = function () {
        if (k !== 1) put();
        return up.call(this);
      };
      F.upload = mine;
      undo.push(() => {
        k = 1;
        off = 1;
        put();
        if (F.upload === mine) delete F.upload;
      });
      add({
        name: 'shade.metal',
        weight: 1.5,
        max: 0,
        rate: 0.3,
        cost: cost(
          'shade.metal',
          per(
            [
              [-1, -0.1],
              [0, 0],
              [1, 0.05],
            ],
            [
              [-1, -1.0],
              [-0.5, -0.5],
              [0, 0],
              [1, 0.3],
            ],
            [
              [-1, -0.3],
              [0, 0],
              [1, 0.1],
            ],
          ),
        ),
        apply(q) {
          k = q < 0 ? Math.pow(60, -q) : 1;
          off = 1 + 0.06 * Math.max(0, -q - 0.5);
          put();
        },
      });
    }
  } catch (e) {}
  if (r._fineConfig && r.settings.fineLayer === undefined) {
    const low = { evRemap: true, scale: 2 };
    add({
      name: 'shade.fine',
      weight: 1,
      max: 0,
      onCut: true,
      cost: cost(
        'shade.fine',
        per(
          [
            [-1, -0.05],
            [0, 0],
          ],
          [
            [-1, -0.3],
            [-0.7, -0.3],
            [-0.65, -0.12],
            [-0.3, -0.12],
            [-0.25, 0],
            [0, 0],
          ],
        ),
      ),
      apply(q) {
        if (q < -0.65) r.settings.fineLayer = false;
        else if (q < -0.25) r.settings.fineLayer = low;
        else delete r.settings.fineLayer;
      },
    });
    undo.push(() => {
      delete r.settings.fineLayer;
    });
  }
  const base = r.settings.renderScale || 1;
  let now = 1,
    low = 1;
  const size = (s) => {
    if (s === now) return;
    now = s;
    low = Math.min(low, s);
    r.setSettings({ renderScale: base * s });
  };
  add({
    name: 'resolution',
    kind: 'resolution',
    max: 0,
    onCut: true,
    steps: [-0.34, -0.67, -1],
    scale: (q) => (q > -0.1 ? 1 : q > -0.5 ? 0.88 : q > -0.8 ? 0.76 : 0.64),
    apply(q) {
      size(q > -0.1 ? 1 : q > -0.5 ? 0.9 : q > -0.8 ? 0.8 : 0.67);
    },
  });
  undo.push(() => size(1));
  return {
    list: out,
    get scale() {
      return now;
    },
    get lowest() {
      const l = low;
      low = now;
      return l;
    },
    dispose() {
      for (const f of undo.reverse())
        try {
          f();
        } catch (e) {
          /* gone */
        }
    },
  };
}
