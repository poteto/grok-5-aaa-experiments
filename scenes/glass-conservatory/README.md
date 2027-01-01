# Glass Conservatory

A sunlit Victorian glasshouse of tropical plants, mist, a fountain and butterflies. Its custom WebGPU engine starts in `scene.js` and generates much of the geometry procedurally.

## Rendering

- **Precomputed indirect light.** Path-traced bounce light lives in a sparse, multi-resolution brick volume, plus one value per small canopy leaf. [`world/lighting/traced.js`](world/lighting/traced.js), [`engine/light/traced-wgsl.js`](engine/light/traced-wgsl.js)
- **Soft sun shadows.** A static shadow map built at load skips foliage inside chosen openings and widens its filter with occluder distance. Live maps add moving foliage. [`engine/shadows/wgsl.js`](engine/shadows/wgsl.js), [`engine/shadows/gaps.js`](engine/shadows/gaps.js)
- **Live occlusion.** In close shots, cones traced through mipmapped depth slabs of moving bodies shade nearby surfaces. [`engine/up/movers/live.js`](engine/up/movers/live.js)
- **Volumetric shafts and mist.** A half-resolution pass ray marches precomputed sun shafts, haze and drifting mist, with depth-aware upsampling. [`world/heir/air/wgsl.js`](world/heir/air/wgsl.js)
- **Streamed detail textures.** Compute shaders generate pages of stone, brick, bark and leaf detail on demand into a shared pool. [`world/fine/core.js`](world/fine/core.js)

## Simulation

- **Fountain playback.** A precomputed liquid simulation loops as particle tracks, droplets and volumes. Particles are splatted and smoothed into a screen-space surface. [`world/focus/water/nave/pour/kit/src/player.js`](world/focus/water/nave/pour/kit/src/player.js), [`world/focus/water/nave/pour/kit/src/surface.js`](world/focus/water/nave/pour/kit/src/surface.js)
- **Air moving through plants.** At load, precomputed airflow drives damped springs per foliage type, and plant meshes are split into limbs that vertex shaders bend. [`world/draft/field.js`](world/draft/field.js), [`world/draft/limbs.js`](world/draft/limbs.js)
- **Falling fig.** Simulated at load and played back, a fruit with compliant contact falls from a twig through fern fronds built as jointed chains with beam stiffness. [`world/focus/motion/event/sim.js`](world/focus/motion/event/sim.js), [`world/focus/motion/event/tree.js`](world/focus/motion/event/tree.js)
- **Butterfly on a flower.** Also computed at load, thrust per wingbeat is fitted to a path, and the butterfly's weight and downwash bend the plant's spring-jointed stems. [`world/focus/creature/kit/perf/c-flight.js`](world/focus/creature/kit/perf/c-flight.js), [`world/focus/creature/kit/perf/c-plant.js`](world/focus/creature/kit/perf/c-plant.js)

## Performance

- **GPU-driven clusters.** Compute passes cull clusters, choose detail by projected error and fill indirect draws. Small clusters hidden in recent frames are retested less often. [`engine/perf/gpuscene.js`](engine/perf/gpuscene.js)
- **Instanced canopy leaves.** About 700,000 leaves expand from compact records in the vertex shader, thin out with distance and are shaded from a visibility buffer. [`world/sprays/wgsl.js`](world/sprays/wgsl.js)
- **Cached shading.** Static scenery is shaded at load from a few viewpoints per shot, then reprojected with moving shadows reapplied. [`engine/spd/save/still/cache.js`](engine/spd/save/still/cache.js)
- **Frame budget.** A controller times frames and adjusts texture detail, render resolution and lighting quality. [`world/dense/control.js`](world/dense/control.js), [`world/dense/levers.js`](world/dense/levers.js)
- **Parallel loading.** Workers generate geometry, clusters load from a cache, and on matching GPUs recorded pipelines compile early. [`world/index.js`](world/index.js), [`fast/boot/early.js`](fast/boot/early.js)
