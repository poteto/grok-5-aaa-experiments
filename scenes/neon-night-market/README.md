# Neon Night Market

A cluttered night-market food stall with jars, hanging pans, steamers, fresh vegetables and steam. Its WebGPU engine starts in `scene.js`.

## Rendering

- **Baked global illumination.** Offline path-traced lamplight is stored per vertex and in light maps on the stall, and in 3D grids around the wok. [`parts/gi/bake/index.js`](parts/gi/bake/index.js), [`parts/gi/kitchen/shade.js`](parts/gi/kitchen/shade.js)
- **Live firelight.** During the flare, stored flame emission is gathered each frame into emitters that feed two nested probe grids with precomputed visibility and bounce. The grids light the wok and steam and rescale stored background firelight. [`parts/gi/fire/`](parts/gi/fire/)
- **Reflections.** Eight precomputed probes get GGX prefiltering and parallax correction, alongside analytic lamp highlights. Wok reflections trace an analytic bowl and ladle and a food height field. [`parts/gi/refl/wgsl.js`](parts/gi/refl/wgsl.js)
- **Per-frame tracing.** A reduced-resolution pass over the prerendered background adds wet reflections, mirrored flame, one firelight bounce and volumetric in-scattering. Wet reflections march through frame depth, then a voxel distance field. [`parts/gi/live/wgsl.js`](parts/gi/live/wgsl.js)
- **Steam lighting.** A coarse grid gathers shadowed lamp light using a two-lobe phase function and a multiple-scattering approximation. [`parts/gi/kitchen/steam.js`](parts/gi/kitchen/steam.js)

## Simulation

- **Precomputed volumes.** Steam and flame replay an offline grid simulation stored as sparse bricks. Consecutive frames are advected along stored velocity, then blended. [`parts/kitchen/fire/soft/gpu.js`](parts/kitchen/fire/soft/gpu.js)
- **Advected detail.** During ray marching, noise generated at load and carried by the flow in two overlapping phases warps and erodes the steam. [`parts/kitchen/fire/soft/noise.js`](parts/kitchen/fire/soft/noise.js), [`parts/kitchen/fire/soft/gpu.js`](parts/kitchen/fire/soft/gpu.js)
- **Flow-mapped flame.** Near the flare's peak, a compute pass traces gas backward through rising flow, vortex rings and eddies. An added flame layer shaped by the stored volume samples detail through that map. [`parts/fxfire/flame.js`](parts/fxfire/flame.js)

## Performance

- **Prerendered backgrounds.** Each shot reprojects stored color, firelight and depth images of the stall behind the live wok, food and volumes. Full stall geometry loads on the first free-camera move. [`parts/speed/plates/`](parts/speed/plates/), [`snap/plates/`](snap/plates/)
- **Early pipeline compilation.** Recorded pipelines compile asynchronously during load for reuse by matching requests. [`core/speed-host-pipes.js`](core/speed-host-pipes.js)
- **Sliced steam marching.** Steam is marched once per tile into depth slices of accumulated light and transmittance, which each pixel reads at its own depth. [`parts/kitchen/fire/soft/fast.js`](parts/kitchen/fire/soft/fast.js)
- **Food level of detail.** Strands and pieces choose detail by projected error and occlusion under a triangle cap. The vertex shader builds noodle tubes that flatten into strips with distance. [`parts/lodfood/`](parts/lodfood/), [`parts/dense/wok/`](parts/dense/wok/)
- **Frame budget.** A controller adjusts a precomputed quality plan using measured GPU time, scaling geometry, lighting and, on slower machines, resolution. [`parts/dense/control.js`](parts/dense/control.js), [`parts/dense/budget/`](parts/dense/budget/)
