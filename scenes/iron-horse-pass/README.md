# Iron Horse Pass

A steam train crosses a stone viaduct and a timber trestle in an autumn alpine valley. The custom WebGPU engine starts in `scene.js`.

## Rendering

- **Baked global illumination.** Multi-bounce light is traced offline into world-space volumes and a sparse brick cache for bridges and rock. A composite pass relights pixels for each shot's cloud openings. [`core/gi/world.js`](core/gi/world.js), [`core/gi/look.js`](core/gi/look.js)
- **Live light near the train.** Each frame, compute passes trace soft cones through box proxies of the vehicles, shading the track and filling probes that light the train. [`core/gi/train-trace.js`](core/gi/train-trace.js)
- **Canopy light.** A precomputed volume of the forest holds sun transmittance, sky visibility and sunlight scattered between crowns. [`core/gi/canopy.js`](core/gi/canopy.js)
- **Haze, mist and cloud.** A half-resolution pass integrates height-dependent haze and placed mist bodies, and ray marches cloud banks through 3D noise. [`core/x/air/model.js`](core/x/air/model.js), [`core/lit/fogpass.js`](core/lit/fogpass.js)
- **World displacement.** Scenery vertices pass through a displacement field that widens the valley, while shading and baked light keep their original coordinates. [`core/eng/open-warp.js`](core/eng/open-warp.js)

## Simulation

- **Train physics.** A WebAssembly core integrates traction, wheel slip and coupling in a worker at load. The rig samples that run during playback. [`parts/physics/service.js`](parts/physics/service.js), [`lib/motion/rig/rig.js`](lib/motion/rig/rig.js)
- **Exhaust plume.** At load, exhaust parcels move under buoyancy, wind and vortex elements, then authored curves reshape their paths. Each frame fills a volume from those paths and ray marches it. [`parts/plume/flow.js`](parts/plume/flow.js), [`parts/plume/draw.wgsl.js`](parts/plume/draw.wgsl.js)
- **Cylinder steam.** Parcels on precomputed paths carry flipbooks baked from small fluid simulations. [`parts/fx/billow-breath.js`](parts/fx/billow-breath.js)
- **River and waterfalls.** A GPU shallow-water solver with HLL fluxes computes steady river flow once at load. Both waterfall tiers replay particle tracks from an offline simulation, splatted on the GPU. [`parts/water/gpuflow.js`](parts/water/gpuflow.js), [`parts/water/falls/`](parts/water/falls/)
- **Foliage motion.** Gust and slipstream responses are computed at load into shared tables that shaders sample per plant. [`lib/motion/foliage/`](lib/motion/foliage/)

## Performance

- **Reprojected view cache.** Static scenery is drawn at sparse anchor viewpoints and reprojected between them. The next anchor builds in slices across frames. [`core/eng/swift-cache.js`](core/eng/swift-cache.js)
- **Live rock subdivision.** Compute kernels subdivide and displace rock clusters near the camera to hold a target error in pixels. [`core/lod/rock.js`](core/lod/rock.js), [`core/lod/gen.js`](core/lod/gen.js)
- **Streamed procedural textures.** Fine detail for visible rock, terrain, timber and track is generated on the GPU into fixed page pools. [`core/tex/index.js`](core/tex/index.js), [`core/tex2/index.js`](core/tex2/index.js)
- **Shader preparation.** Recorded pipelines compile early in loading, and shaders swap to versions trimmed offline. [`core/eng/swift-pipes.js`](core/eng/swift-pipes.js), [`core/eng/brisk-pipes-shave.js`](core/eng/brisk-pipes-shave.js)
- **Stored generation results.** The grown forest is loaded from disk, and terrain workers reuse stored intermediate results. [`core/eng/brisk-forest-grown.js`](core/eng/brisk-forest-grown.js), [`core/eng/brisk-land.js`](core/eng/brisk-land.js)
