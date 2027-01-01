# Väderskär

A tour of a Swedish fishing island, from open water past its lighthouse and meadow into a painted chapel, drawn by a custom WebGPU engine that starts in `scene.js`. The layout follows the real island; see [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) for the map data.

## Rendering

- **Path-traced bounce light.** At load, the GPU voxelizes the scene and path traces bounced light into directional probes and surface caches on ground and walls. [`engine/light/pt-bake.js`](engine/light/pt-bake.js)
- **Light through foliage.** At load, sunlight, sky light and scattering are solved through one density volume of all crowns and shrubs. [`engine/light/canopy.js`](engine/light/canopy.js)
- **Per-shot shadow maps.** Maps are fitted to each shot's whole camera path and held still, so static casters are drawn once. Moving casters have a separate map. [`engine/light/shadows.js`](engine/light/shadows.js)
- **Chapel lighting.** Sky light and bounced light come from precomputed light maps, and direct sunlight uses a shadow map. Each frame, reflections on the floor and furniture tops are traced against a precomputed proxy of the room. [`parts/interior/core/render.js`](parts/interior/core/render.js), [`parts/interior/reflect/`](parts/interior/reflect/)
- **Multi-frame temporal resolve.** Several raw past frames are kept, and each pixel gathers reprojected samples from them. [`engine/post/resolve/`](engine/post/resolve/)

## Simulation

- **FFT ocean.** Wave systems with distinct headings and wavelengths are evolved live by GPU FFT and blended in drifting patches. [`parts/water-spectral/sea.js`](parts/water-spectral/sea.js)
- **Near-shore water.** Hundreds of wave packets are summed live into ripples. Refracted rays march into the seabed, lit through a precomputed transport table. [`parts/water-spectral/ext/shore/`](parts/water-spectral/ext/shore/)
- **Moored boats.** Sampled water and an added swell drive damped oscillators for heave, roll and pitch. The motion is integrated at load and played back. [`parts/buildings/boats/motion.js`](parts/buildings/boats/motion.js)
- **Wind in grass.** Gusts and the damped sway they cause are solved at load into a looping field that travels downwind. [`parts/grass-geometry/blades/wind.js`](parts/grass-geometry/blades/wind.js)

## Performance

- **Precomputed grass visibility.** In two shots, grass blades are rendered to an ID target from points along the camera path. Blades never seen are dropped. [`parts/grass-geometry/blades/visible.js`](parts/grass-geometry/blades/visible.js)
- **Baked distant trees.** At load, crowns are lit and rendered from many directions into an atlas that distant trees draw from. [`parts/trees/forest/`](parts/trees/forest/)
- **Streamed interior textures.** Compute shaders generate wood and paint detail into a fixed pool of pages chosen for the current view. [`parts/interior/stream/`](parts/interior/stream/)
- **Frame budget.** A controller follows a stored cost plan per shot and adjusts detail and resolution to measured frame times. [`engine/budget/index.js`](engine/budget/index.js)
- **Recorded loading.** Recorded pipelines, worker jobs and asset loads start before the engine requests them. [`engine/load/`](engine/load/)
