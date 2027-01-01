export function lightCode() {
  return null;
}

export async function withLight({ engine, device }, prep, code) {
  if (!code) return prep;
  try {
    const comp = await device.createComputePipelineAsync({
      label: 'fish.xtrlight2',
      layout: device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, prep.cbgl] }),
      compute: {
        module: device.createShaderModule({ label: 'fish.xtrlight2', code: engine.sharedWGSL() + '\n' + code }),
        entryPoint: 'cs',
      },
    });
    return { ...prep, comp, own: true };
  } catch (e) {
    console.warn('fish light pass kept:', e && e.message);
    return prep;
  }
}
