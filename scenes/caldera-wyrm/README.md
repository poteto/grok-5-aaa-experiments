# Caldera Wyrm

A dragon circles a volcanic caldera, lands and takes off, rendered by a custom WebGPU engine that starts in `scene.js`.

## Rendering

- **Baked lava light.** At load, horizon tracing over the heightfield gathers lava glow and bounced light into surface maps and an air volume. Stored phases animate the volume's glow per frame. [`light/bake.js`](light/bake.js), [`light/cache.js`](light/cache.js)
- **Sky and shadows.** The sky is ray marched at load with Rayleigh and Mie scattering. Terrain shadows use baked height maps, and the dragon casts a live shadow map. [`light/sky.js`](light/sky.js), [`light/sun.js`](light/sun.js)
- **Flowing lava.** Coordinates solved from flow directions at load let the shader scroll crust textures downstream. Thresholding the crust pattern exposes glowing melt. [`materials/lava.js`](materials/lava.js), [`materials/flowmap.js`](materials/flowmap.js)
- **Volumetric plume.** Procedural puffs fill a 3D grid that is ray marched at half resolution with temporal accumulation. Light shafts emerge from gaps found in a sun-facing density map. [`fx/wisp/`](fx/wisp/)
- **Scales and membranes.** Scales baked into an atlas at load get GGX specular highlights. Wing membranes transmit light based on thickness and absorption by veins. [`creature/hide-bake.js`](creature/hide-bake.js), [`creature/memb-shade.js`](creature/memb-shade.js)

## Simulation

- **Dragon motion.** Skeletal poses are computed at load from a flight path, procedural wingbeats and keyed landing poses, using damped springs and two-bone inverse kinematics. [`creature/anim.js`](creature/anim.js)
- **Wing membranes.** Billow and flutter are computed up front from wing stroke speed, flight speed and estimated aerodynamic loads. Stored offsets keep open wings clear of the legs and tail. [`creature/body-follow.js`](creature/body-follow.js), [`creature/wing-clear.js`](creature/wing-clear.js)
- **Debris and footprints.** At load, rigid body solvers record the motion of stones and volcanic bombs, and a granular heightfield records footprints and downwash erosion. [`physics/sim/debris.js`](physics/sim/debris.js), [`physics/sim/ground.js`](physics/sim/ground.js)
- **Dust.** A GPU fluid solver simulates dust from wingbeats and footfalls at load. Playback blends stored keyframes along their velocity. [`fx/particles/dustsim.js`](fx/particles/dustsim.js), [`fx/dustvol.js`](fx/dustvol.js)

## Performance

- **Shading cache.** Compute passes reshade a rotating subset of terrain and rock tiles per frame, and other pixels reuse reprojected results. [`perf/shadecache.js`](perf/shadecache.js)
- **Level of detail.** A screen-space error limit guides a terrain quadtree and selection from the landing crag's prebuilt triangle clusters. [`lod/land/index.js`](lod/land/index.js), [`lod/rock/pick.js`](lod/rock/pick.js)
- **Generated virtual textures.** Compute shaders fill a shared pool with detail pages for hide, wings and rock on demand, preparing the next shot before cuts. [`fine/`](fine/)
- **Adaptive quality.** Stored per-shot costs and measured frame time set geometry, texture and volume detail, and resolution when needed. [`geo/control.js`](geo/control.js)
- **Early pipeline compilation.** A stored plan compiles pipelines while the scene loads and merges many shaders into shared pipelines. [`engine/ahead.js`](engine/ahead.js)
