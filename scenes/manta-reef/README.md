# Manta Reef

Three manta rays swim through a coral canyon among schools of fish. The custom WebGPU engine starts in `scene.js` and loads each part as a module.

## Rendering

- **Water optics.** Four wavelength bands of absorption and scattering drive in-scattering, which fills a view-aligned volume each frame for compositing. [`modules/water/optics.js`](modules/water/optics.js), [`modules/water/medium.js`](modules/water/medium.js)
- **FFT waves and caustics.** GPU FFTs animate wave spectra for the surface seen from below. A second spectrum displaces a grid of light that is splatted into caustic textures. [`modules/water/waves.js`](modules/water/waves.js), [`modules/water/caustics.js`](modules/water/caustics.js)
- **Light shafts.** A compute pass marches view rays through a light field shaped by wave curvature and occluded by the shadow map. [`modules/water/beams.js`](modules/water/beams.js)
- **Baked global illumination.** Offline path-traced indirect light is stored as directional irradiance in sparse bricks, shared by reef, fish and mantas. [`modules/gi/cache.js`](modules/gi/cache.js), [`modules/gi/api.js`](modules/gi/api.js)
- **Dynamic light adjustment.** Each frame, proxy shapes for mantas and swaying growth adjust that light in a local 3D grid. [`modules/gi/live.js`](modules/gi/live.js)

## Simulation

- **Manta swimming.** Precomputed tracks supply path and banking. Wing strokes and spring-damped tails are computed at load, and a vertex shader deforms the mesh. [`modules/manta/sim-bend.js`](modules/manta/sim-bend.js), [`modules/manta/deform.wgsl.js`](modules/manta/deform.wgsl.js)
- **Canyon surge.** A precomputed 3D flow field surges back and forth. At load, workers simulate chains of damped springs that bend sea fans and soft coral with it. [`modules/f8-surge/stored.js`](modules/f8-surge/stored.js), [`modules/f8-surge/respond.js`](modules/f8-surge/respond.js)
- **Fish schools.** Tracks baked at load follow planned courses clear of the reef, drift with the surge and let some fish give way to mantas. [`modules/fish/reef-schools.js`](modules/fish/reef-schools.js), [`modules/fish/reef-life.js`](modules/fish/reef-life.js)
- **Suspended particles.** A compute shader drifts particles in volumes that follow the camera, carries them with the surge and swirls them in the lead manta's wake. [`modules/particles/wgsl.js`](modules/particles/wgsl.js)

## Performance

- **Clustered geometry LOD.** Workers build cluster hierarchies for dense coral at load. Clusters are selected by screen-space error, morphed between levels and streamed into a GPU pool. [`modules/reef/clod/`](modules/reef/clod/), [`modules/reef/lod/draw.js`](modules/reef/lod/draw.js)
- **Visibility culling.** Precomputed visibility sets trim coral along the film path. Off it, GPU culling against a depth pyramid drives indirect draws. [`modules/fast/seen.js`](modules/fast/seen.js), [`modules/geolod/cull/`](modules/geolod/cull/)
- **Streamed coral textures.** As the camera nears, fine relief is generated on the GPU in blocks, held in a small cache and faded in. [`modules/reef/finetex/stream.js`](modules/reef/finetex/stream.js)
- **Cached shadows.** Static casters are drawn into padded shadow cascades, reused while the view stays within them. [`engine/shadowcache.js`](engine/shadowcache.js)
- **Frame budget control.** A controller uses a per-shot cost plan and measured frame times to scale texture detail, lighting and geometry error. [`modules/geolod/core/index.js`](modules/geolod/core/index.js), [`modules/geolod/budget/budget.js`](modules/geolod/budget/budget.js)
