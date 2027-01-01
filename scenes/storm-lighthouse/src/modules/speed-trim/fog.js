import { leanShader, leanReady, leanTwins, findMod, steadiness, knob, duty } from './hub.js';

const KEY = 'speedFogRate';
const A = 'if (hasH && (((id.x / 8u) + (id.y / 8u) + id.z + u32(vu.jitter.w)) & 1u) != 0u)';
const B = '1.0 - (1.0 - vu.range.z) * (1.0 - vu.range.z)';

export function quarter(c) {
  if (!c.includes(A) || !c.includes(B)) return null;
  return c
    .replace(
      A,
      `let tr_w = u32(vu.jitter.w); let tr_k = (tr_w >> 12u) + 2u; let tr_n = (1u << tr_k) - 1u;
  if (hasH && (((id.x / 8u) + 2u * (id.y / 8u) + id.z * select(1u, 3u, tr_k > 2u) + (tr_w & 4095u)) & tr_n) != 0u)`,
    )
    .replace(B, '1.0 - pow(1.0 - vu.range.z, f32(tr_n + 1u))');
}
export function early(E, S) {
  S.use = false;
  S.used = 0;
  S.frames = 0;
  leanShader(E, S, { key: KEY, labels: /^volInject$/, edit: quarter, use: () => S.use });
}
export function ready(E, S) {
  const m = findMod(E, 'volume');
  if (!m?.drawVolume || !m.writeUniforms || !(m.u instanceof Float32Array) || !m.pInject) {
    S.note = 'fog not recognised';
    return;
  }
  const st = steadiness(E, { maxMove: 3, settle: 6 });
  const draw = m.drawVolume;
  let light = null;
  m.drawVolume = function (enc, fr, engine, ...a) {
    S.use = false;
    if (fr && fr === E.currentFrame && this.bgComp) {
      const V = fr.frame.views,
        L = this.look || {};
      const sig = [this.w, this.h, E.evo?.version, this.fx?.enabled, E.off.has('shafts')];
      for (const k in L) sig.push(L[k]);
      const now = [
        V.keyColor[0],
        V.keyColor[1],
        V.keyColor[2],
        V.keyColor[3],
        V.fog[0] * 100,
        V.fog[1] * 10,
        V.keyDir[0],
        V.keyDir[1],
        V.keyDir[2],
        fr.cam?.shaftGain ?? 1,
      ];
      const jump = !light || now.some((v, i) => Math.abs(v - light[i]) > 0.03 * Math.max(0.2, Math.abs(light[i])));
      light = now;
      if (jump || V.beamOrigin[3] > 0) sig.push(fr.index);
      const l = S.level ?? 2;
      S.use = st.step(fr, sig) && duty(st.n, l / 2);
      S.deep = Math.max(0, Math.round(l) - 2);
      S.frames++;
      if (S.use) S.used++;
    }
    try {
      return draw.call(this, enc, fr, engine, ...a);
    } finally {
      S.use = false;
    }
  };
  const write = m.writeUniforms;
  m.writeUniforms = function (...a) {
    const r = write.apply(this, a);
    if (S.use && S.deep > 0 && this.u[11] < 4096) {
      this.u[11] += 4096 * S.deep;
      this.device.queue.writeBuffer(this.ubuf, 44, this.u, 11, 1);
    }
    return r;
  };
  leanReady(S, 'a quarter of the fog tiles per steady frame');
  if (S.on) {
    leanTwins(S);
    knob(E, S, {
      name: 'trimFog',
      saving: KEY,
      weight: 0.6,
      steps: [
        'half the tiles',
        'a quarter on half the frames',
        'a quarter of the tiles',
        'an eighth of the tiles',
        'a sixteenth of the tiles',
      ],
    });
  }
}
