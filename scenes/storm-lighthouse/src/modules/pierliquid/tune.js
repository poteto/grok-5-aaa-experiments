export const TUNE = {
  box: [-64, -11.68, 39.36, 74.72],
  assets: ['pierliquid-burst.bin', 'pierliquid-seam-surf.bin', 'pierliquid-surface-main.bin', 'pierliquid-wet.bin'],
  mute: true,
};

{
  const t = (TUNE['burst'] ||= {});
  Object.assign((t.look ||= {}), {
    eMist: 2,
    eCut: 0.08,
    eGap: 1,
    eWarp: 0.8,
    eWide: 2.2,
    eSize: 1.8,
    eSoft: 2.2,
    eLong: 1.25,
    eLow: 0.5,
  });
}
