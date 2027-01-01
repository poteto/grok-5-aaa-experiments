# Storm Lighthouse

Storm waves break against a stone lighthouse on a basalt sea stack. Its custom WebGPU engine starts in `scene.js` and combines modules for sky, land, sea, water effects and fog.

## Rendering

- **Baked global illumination.** Deferred shading reads precomputed indirect light from sparse voxel bricks and soft key-light shadows from a precomputed depth map. [`src/gil/shade.wgsl.js`](src/gil/shade.wgsl.js)
- **Light in breaking waves.** A precomputed, time-varying light volume per impact shades spray and mist. Live rays march through it to light and shadow nearby surfaces. [`src/gil/air/slot.js`](src/gil/air/slot.js), [`src/gil/shade.wgsl.js`](src/gil/shade.wgsl.js)
- **Coastal reflections.** Rays traced over a height field at load store horizons per azimuth, which water shaders use for reflections. [`src/gil/sea/`](src/gil/sea/)
- **Volumetric fog and weather.** Fog accumulates in a temporally reprojected froxel grid. A separate ray march adds spindrift, low cloud and distant showers. [`src/modules/volume/froxel.wgsl.js`](src/modules/volume/froxel.wgsl.js), [`src/station/weather/fast.js`](src/station/weather/fast.js)
- **Post-processing.** Temporal upscaling rebuilds the reduced-resolution frame before motion blur, bloom and AgX tone mapping in a 3D LUT. [`src/modules/look/upscaler.js`](src/modules/look/upscaler.js), [`src/engine/post.js`](src/engine/post.js)

## Simulation

- **Ocean waves.** A compute pass sums trochoidal swell and authored breakers into a camera-centered clipmap. A GPU FFT of a JONSWAP spectrum adds shorter waves each frame. [`src/modules/parcel/field.js`](src/modules/parcel/field.js), [`src/modules/speed-ocean/fft.js`](src/modules/speed-ocean/fft.js)
- **Precomputed wave impacts.** Each shot replays an offline fluid simulation, blended into the live sea. Its particles fill a voxel grid for isosurface ray marching, and keyframed tracks expand into clusters of spray. [`src/modules/liquid/`](src/modules/liquid/)
- **Foam tracers.** Live GPU particles from breaking crests drift and stretch in a flow field and splat into a top-down foam map. [`src/modules/lensfx/tracers.js`](src/modules/lensfx/tracers.js)
- **Shore flooding.** A shallow-water solver runs in a worker at load. Playback reuses its cached flow, foam, wetness and runoff off ledges. [`src/station/surge/solve.js`](src/station/surge/solve.js), [`src/station/surge/shaders.js`](src/station/surge/shaders.js)

## Performance

- **Specialized, cached shading.** Fixed uniforms fold into shader constants, with a dedicated variant for rock. A screen-space cache reprojects earlier results and refreshes tiles in rotation. [`src/modules/speed-station/`](src/modules/speed-station/)
- **Level of detail.** Compute shaders cull rock clusters and pick subdivision by screen-space error for indirect draws. Built structures select precomputed mesh levels on the CPU. [`src/crownlod/shaders.js`](src/crownlod/shaders.js), [`src/lodcore/select.js`](src/lodcore/select.js)
- **Procedural virtual texturing.** Compute shaders request pages from the G-buffer and generate their rock, turf and masonry detail into a shared atlas. [`src/streamtex/`](src/streamtex/)
- **Culling and staggered updates.** The wave field skips off-screen open sea. In steady playback, fog, distant waves and shore water update less often. [`src/modules/speed-ocean/fieldcull.js`](src/modules/speed-ocean/fieldcull.js), [`src/modules/speed-trim/`](src/modules/speed-trim/)
- **Overlapped loading.** Recorded pipelines compile early while workers generate textures and decode assets. [`src/engine/speed-load-ahead.js`](src/engine/speed-load-ahead.js), [`src/engine/speed-load-cache.js`](src/engine/speed-load-cache.js)
