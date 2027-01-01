export const GROUPS = [
  [
    ['surgeDecal', 'surgeFront', 'surgeSplat', 'surgeMist', 'surgeStrandFront', 'surgeStrandDraw'],
    ({ E, device, o, off, DEV, OPTICS, staged, zero }) => !o.speedSurge && !off.has('speedSurge'),
  ],
  [
    ['surfSim', 'surfSplat', 'surfComp', 'surfCollar'],
    ({ E, device, o, off, DEV, OPTICS, staged, zero }) =>
      !!E.services?.surf && !E.services.surf.farShore?.list?.length && !staged('mods.surf', 'boil'),
  ],
  [
    ['wxStreak', 'wxCopy'],
    ({ E, device, o, off, DEV, OPTICS, staged, zero }) => zero('mods.weather', 'rain') && !(o.weatherLook?.rain > 0),
  ],
  [
    ['volProbe', 'volBeamMarch', 'volBeamBlur'],
    ({ E, device, o, off, DEV, OPTICS, staged, zero }) => zero('look', 'beamIntensity') && !off.has('speedIdle'),
  ],
  [
    ['skyFVOL', 'skyFMARCH', 'skyBolt'],
    ({ E, device, o, off, DEV, OPTICS, staged, zero }) => Array.isArray(OPTICS.lightning) && !OPTICS.lightning.length,
  ],
  [
    ['parcelFieldFast'],
    ({ E, device, o, off, DEV, OPTICS, staged, zero }) =>
      !o.speedOcean && !off.has('speed-ocean') && !off.has('speed-ocean-fieldcull'),
  ],
  [
    ['rows', 'pack', 'down'],
    ({ E, device, o, off, DEV, OPTICS, staged, zero }) =>
      !o.speedOcean &&
      !off.has('speed-ocean') &&
      !off.has('speed-ocean-fft') &&
      device.limits.maxStorageTexturesPerShaderStage >= 8,
  ],
  [['surgeState'], ({ E, o, off }) => !off.has('liquid') && !off.has('reachliquid') && !off.has('pierliquid')],
  [
    ['sfGlow'],
    ({ E, device, o, off, DEV, OPTICS, staged, zero }) =>
      zero('station', 'glow') && o.speedStation !== false && !off.has('speedGlowSkip'),
  ],
  [
    ['exposure'],
    ({ E, device, o, off, DEV, OPTICS, staged, zero }) =>
      (DEV.post?.manualExposure ?? 1) > 0 && !staged('post', 'manualExposure'),
  ],
];
