import { placement, poolTerms } from './host.js';

export const SAVINGS = { ripwin: { what: 'compute the ripple field only where it is read' } };

const HEAD = '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {';
const MOVED =
  '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id0: vec3u) {\n  let id = id0 + vec3u(u32(P.t.z), u32(P.t.w), 0u);';

const READS = ['let rp = rip(p.xz);', 'let cq = rip(ex.xz + SUN.xz * 0.08);', 'let b = clamp(rip(xz).w, 0.0, 1.2);'];
const LIMITS = [
  'if (e <= 0.0) { return 0.0; }',
  'if (shape < 1.5) { e = F.pm1.z - length(d); }',
  'if (T.y > 0.02 && over < 1.0) {',
  'let over = F.pm0.w;',
  'if (pmask > 0.0) { tW = t; }',
  'let bx = boxHit(ro, rd, CHLO, CHHI);',
  'let e = 0.04;',
];
const count = (s, k) => s.split(k).length - 1;

export function options(S, O) {
  if (S.on('ripwin')) {
    S.ripwin = { seen: false };
    S.edit('ripwin', 'ripple', (code) =>
      count(code, HEAD) === 1 && !/P\.t\.[zw]/.test(code) ? code.replace(HEAD, MOVED) : null,
    );
    S.edit('ripwin', 'march', (code) => {
      const calls = (code.match(/[^A-Za-z0-9_.]rip\(/g) || []).length;
      if (
        calls !== READS.length + 1 ||
        count(code, 'ripT') !== 2 ||
        ![...READS, ...LIMITS].every((k) => code.includes(k))
      )
        return null;
      if (count(code, 'shadePool(') !== 4 || count(code, 'churnAt(') !== 8) return null;
      S.ripwin.seen = true;
      return code;
    });
  }
}

export function init(S, K) {
  if (S.on('ripwin')) {
    if (!S.ripwin?.seen) S.fail('ripwin', 'shading not inspected');
    else
      try {
        ripWindow(S, K);
      } catch (e) {
        S.fail('ripwin', e);
      }
  }
}

function ripWindow(S, K) {
  const { api, g, device, O, stats, RN, porg, psize, hland, U2 } = K;
  const opts = S.ctx.opts || {};
  const reach = Math.max(0.45, +S.ctx.reach || 0);
  const cell = psize / RN,
    c = stats.center;
  const windowFor = (u) => {
    if (!u || u[0] < 0.5) return null;
    const shape = u[1];
    let lo = [c[0] - reach, c[1] - reach],
      hi = [c[0] + reach, c[1] + reach];
    const add = (x, z, rx, rz) => {
      lo = [Math.min(lo[0], x - rx), Math.min(lo[1], z - rz)];
      hi = [Math.max(hi[0], x + rx), Math.max(hi[1], z + rz)];
    };
    if (shape < 2.5) {
      if (shape < 0.5 || u[3] < 1) return null;
      const r = shape < 1.5 ? u[6] : Math.hypot(u[6], u[7]);
      if (!(r < psize)) return null;
      add(u[4], u[5], r, r);
    }
    const rc = 0.5 * O.churnW * 1.3 * 1.2 + 0.05;
    for (let a = 0; a < 2; a++) {
      const l = Math.max(c[a] - 0.86, hland[a] - rc),
        h = Math.min(c[a] + 0.86, hland[a] + rc);
      if (h > l) {
        lo[a] = Math.min(lo[a], l);
        hi[a] = Math.max(hi[a], h);
      }
    }
    const W = [0, 0, 0, 0];
    for (let a = 0; a < 2; a++) {
      const i0 = Math.max(0, Math.floor((lo[a] - porg[a]) / cell) - 3),
        i1 = Math.min(RN, Math.ceil((hi[a] - porg[a]) / cell) + 3);
      W[a] = Math.min(i0, RN - 1);
      W[a + 2] = Math.max(1, i1 - W[a]);
    }
    return W[2] * W[3] > 0.7 * RN * RN ? null : W;
  };
  let pm = null;
  try {
    pm = poolTerms(opts.pool, placement(opts.transform), api.churn, 0.5 * O.churnW).u;
  } catch (e) {
    pm = null;
  }
  let win = windowFor(pm && Float32Array.from(pm));
  if (!win) {
    S.fail('ripwin', 'the whole pool may be read');
    return;
  }
  const dispatch = g.dispatch,
    render = api.render;
  const off = new Float32Array(2);
  let pipe = null,
    group = null,
    done = null;
  const run = (e, W) => {
    off[0] = W ? W[0] : 0;
    off[1] = W ? W[1] : 0;
    device.queue.writeBuffer(U2, 8, off);
    g.label = 'ripple';
    if (W) dispatch.call(g, e, pipe, group, W[2] / 8, W[3] / 8);
    else dispatch.call(g, e, pipe, group, RN / 8, RN / 8);
    done = W;
  };
  g.dispatch = function (e, p, bg, x, y, z) {
    if (g.label === 'ripple' && x === RN / 8 && y === RN / 8) {
      pipe = p;
      group = bg;
      run(e, win);
      return;
    }
    return dispatch.call(g, e, p, bg, x, y, z);
  };
  api.render = function (e, a) {
    const u = a.host && a.host.u ? a.host.u.subarray(8, 24) : null;
    const need = windowFor(u);
    win = need;
    if (
      done &&
      (!need ||
        need[0] < done[0] ||
        need[1] < done[1] ||
        need[0] + need[2] > done[0] + done[2] ||
        need[1] + need[3] > done[1] + done[3])
    )
      run(e, null);
    return render.call(api, e, a);
  };
  S.state.ripwin.share = +((win[2] * win[3]) / (RN * RN)).toFixed(3);
  S.ok('ripwin');
}
