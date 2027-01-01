# Orbital Foundry

Astronauts work outside and in the cargo bay of a Starship above Earth. `scene.js` starts two WebGPU engines that share one GPU device, one for the exterior and one for the bay in `inside/`, and switches between them at cuts.

## Rendering

- **Baked global illumination.** Indirect light is path traced offline per shot. Static surfaces read a hashed grid of cells, and moving objects sample probe volumes. [`outside/gi/`](outside/gi/), [`inside/lighting/gi/`](inside/lighting/gi/)
- **Live occlusion and bounce.** Each frame, compute passes trace fixed directions against capsule proxies of the crew to remove blocked light and add reflected light. In the bay these proxies also shadow the work lights. [`outside/gi/crew/trace.js`](outside/gi/crew/trace.js), [`inside/lighting/gi/in-a/wgsl.js`](inside/lighting/gi/in-a/wgsl.js)
- **Metal reflections.** The hull reflects a blurred Earth map plus soft live reflections of the crew. Bay metal reflects depth-corrected probes. [`outside/skin/mirror/shader.js`](outside/skin/mirror/shader.js), [`inside/lighting/gi/in-refl/wgsl.js`](inside/lighting/gi/in-refl/wgsl.js)
- **Earth and atmosphere.** A compute shader intersects rays with the globe and layers stored cloud maps, fractal noise and procedural storms over the ocean. Haze uses a scattering table computed per shot at load. [`outside/look/earth/far.js`](outside/look/earth/far.js), [`outside/look/shader.js`](outside/look/shader.js)

## Simulation

- **Procedural body animation.** At load, limbs follow authored body paths and reach hand contacts through two-bone inverse kinematics. Damped springs add lag to the pelvis and free legs. [`outside/astro/motion.js`](outside/astro/motion.js), [`outside/astro/rig.js`](outside/astro/rig.js)
- **Glove contact.** Finger and palm poses are fitted offline against distance fields of nearby surfaces, with leftover penetration pushed out per vertex. Playback applies the stored corrections. [`outside/hands/refit.js`](outside/hands/refit.js), [`outside/hands/baked.js`](outside/hands/baked.js)
- **Tethers.** Tether curves trail their endpoints and bend clear of body capsules and the hull. The solved paths are stored and replayed. [`outside/soft/loose.js`](outside/soft/loose.js), [`outside/soft/tether.js`](outside/soft/tether.js)
- **Deformable cargo bag.** A 3D lattice solved at load dents the stowage bag under the hands and bulges it to preserve volume in its recess. [`outside/soft/stow.js`](outside/soft/stow.js)

## Performance

- **Level of detail.** Detailed geometry picks its level by projected screen-space error against a pixel threshold. [`lib/lod_core.js`](lib/lod_core.js), [`inside/lib/lod_in.js`](inside/lib/lod_in.js)
- **Virtual texturing.** Compute shaders generate texture pages on demand in a shared pool. Missing pages fall back to coarser ones. [`lib/texkit_pool.js`](lib/texkit_pool.js), [`lib/texkit_res.js`](lib/texkit_res.js)
- **Precomputed visibility.** Along the authored camera path, meshes skip triangles recorded in advance as unseen. [`lib/lockgeo_cull.js`](lib/lockgeo_cull.js)
- **Adaptive quality.** A controller plans detail per shot from measured costs and adjusts it to observed frame times. [`lib/budget-core.js`](lib/budget-core.js)
- **Stored loading work.** Recorded pipelines compile early. In the bay, the GPU expands stored basis shapes into frames of mesh deformation. [`lib/ahead.js`](lib/ahead.js), [`inside/join-fast/motion/expand.js`](inside/join-fast/motion/expand.js)
