//
//
//
import { TUNING } from './tuning.js';

const STREAM = {
  at: 20,
  end: 75,
  below: 0.5,
  deep: 24,
  out: 0.9,
  hue: [1, 0.38, 0.09],
  stop: 10,
  steep: 0.7,
  knee: 6,
  wrap: 1.5,
  back: 0.04,
};
const LINE = {
  at: 24,
  end: 70,
  below: 0.2,
  deep: 12,
  out: 0.3,
  hue: [1, 0.36, 0.08],
  stop: 6,
  steep: 0.7,
  knee: 5,
  soft: 8,
  wrap: 1.5,
  back: 0.04,
};
const light = (position, end, shape, k, more) => ({ position, end, near: { ...shape, ...more, level: k } });
const lights = (k) => ({
  stream0: light([-702.6, -10.7, 3.4], [-680.4, -14.5, 5.2], STREAM, 7 * k),
  stream1: light([-678.3, -14.8, 5.4], [-656.1, -18.6, 7.2], STREAM, 5.6 * k),
  line0: light([-575, -41, 49.2], [-536, -41.3, 50.4], LINE, 8 * k),
  line1: light([-532, -41.4, 50.5], [-488, -41.7, 51.8], LINE, 5.2 * k, { at: 18, end: 53 }),
  line2: light([-474, -41.8, 52.3], [-430, -42.2, 53.6], LINE, 1.76 * k, { at: 16.8, end: 49 }),
  line3: false,
});

export const YARD_RECORD = {
  castHotOff: ['dawn', 'graze'],
  castHotSkip: ['feed', 'pass', 'mill', 'bar1', 'bar2', 'bar3', 'bar4'],
  lightOverrides: {
    //
    dawn: {
      ...lights(1),
      line2: light([-480, -41.8, 52.1], [-430, -42.2, 53.6], LINE, 3.6, { at: 19, end: 56 }),
      line3: light([-432, -42.1, 53.6], [-368, -42.6, 55.5], LINE, 2.0, { at: 17, end: 50 }),
    },
    graze: lights(0.8),
  },
};

/*                                                                                                             */
export async function installWithMelt(install, asm, spec, plan, kit, config = {}) {
  const plain = () => install(asm, spec, plan, kit);
  const C = { ...TUNING, ...config.fxConfig, ...globalThis.__cfg?.fxConfig },
    R = spec.record || {},
    info = kit.YARD;
  if (config.fx !== 'next' || C.yardMelt === false || C.gbuffer === false || (C.off || []).includes('melt'))
    return plain();
  if (
    !spec.model ||
    typeof kit.installYard !== 'function' ||
    !info?.castRuns?.length ||
    !info.castFrame ||
    R.liveMelt === false
  )
    return plain();
  const I = { ...info, ...R },
    lit = config.lighting === 'next';
  if (I.castHot === false || I.castHotSkip || (R.liveMelt && !Array.isArray(R.liveMelt))) return plain();
  const other = [].concat(I.castHotOff || []),
    quiet = I.quietIn || (plan.events || []).filter((e) => e.kind === 'melt').map((e) => e.shot);
  const want = R.liveMelt || (C.yardMelt && C.yardMelt.shots) || YARD_RECORD.castHotOff,
    skip = YARD_RECORD.castHotSkip;
  const mine = (plan.shots || [])
    .filter((s) => !other.includes(s.id) && !quiet.includes(s.id) && (s.fx?.yardMelt ?? want.includes(s.id)) === true)
    .map((s) => s.id);
  if (!mine.length || skip.some((r) => !I.castRuns.some((q) => q.id === r))) return plain();
  //
  let lightOverrides = I.lightOverrides;
  if (lit) {
    lightOverrides = { ...lightOverrides };
    for (const s of mine)
      lightOverrides[s] = {
        ...(YARD_RECORD.lightOverrides[s] || YARD_RECORD.lightOverrides.graze),
        ...lightOverrides[s],
      };
  }
  const out = await install(
    asm,
    { ...spec, record: { ...R, castHotOff: [...other, ...mine], castHotSkip: skip, lightOverrides, liveMelt: mine } },
    plan,
    kit,
  );
  if (!out.yard?.kit || !other.length) return out;
  //
  const id = out.yard.id,
    ch = {
      ...(out.instances.find((i) => i.id === id + '.castHot') || {
        model: spec.model,
        group: id,
        position: [0, 0, 0],
        quat: [0, 0, 0, 1],
        scale: 1,
        ...(I.lodBias ? { lodBias: I.lodBias } : {}),
        ...(I.lods ? { lods: I.lods } : {}),
      }),
    };
  const keep = (ch.shots || []).filter((s) => !other.includes(s));
  out.instances = out.instances
    .filter((i) => i.id !== id + '.castHot')
    .map((i) => (i.id === id ? { ...i, params: { castHot: false } } : i));
  if (keep.length) out.instances.push({ ...ch, id: id + '.castHot', params: { castHot: 'only' }, shots: keep });
  out.instances.push({
    ...ch,
    id: id + '.castRest',
    params: { castHot: 'only', castHotSkip: I.castRuns.map((r) => r.id).filter((r) => !skip.includes(r)) },
    shots: mine,
  });
  return out;
}
