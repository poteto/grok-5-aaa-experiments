# Fox at First Light

A red fox stalks and pounces through deep snow in a birch wood at dawn. The custom WebGPU engine is assembled from modules and extensions, starting in `scene.js`.

## Rendering

- **Precomputed light.** Direct sun in the wood comes from a stored field aligned with the sun. Sky and bounced light come from two nested grids of baked probes and samples on individual trunks. [`film/light/sunfield.js`](film/light/sunfield.js), [`film/light/giwgsl.js`](film/light/giwgsl.js)
- **Distant indirect light.** At load, compute passes gather sky light and three bounces over a height field of the valley, mountains and canopy. [`film/fargi/trace.js`](film/fargi/trace.js)
- **Live traced light.** Rays against the snow and a capsule proxy of the fox compute contact shading under the body and bounce onto probes that follow it. [`film/light/trace/`](film/light/trace/)
- **Strand fur.** Compute kernels pose and shade the strands, which are drawn as camera-facing strips into a multisampled target. [`modules/creature/sim.js`](modules/creature/sim.js), [`modules/creature/draw.js`](modules/creature/draw.js)
- **Volumetric mist.** A temporally filtered, frustum-aligned volume lit through the sun field and shadow maps adds light shafts. [`film/light/air.js`](film/light/air.js)

## Simulation

- **Recorded animation.** The fox plays back a stored skeletal take, with corrective shapes applied before GPU skinning. [`modules/creature/keyed/track.js`](modules/creature/keyed/track.js), [`modules/creature/keyed/rig.js`](modules/creature/keyed/rig.js)
- **Snow deformation.** Paw prints and the broken snow at the dive come mainly from precomputed height, compaction and looseness. The GPU interpolates keyframed tiles during playback. [`modules/snow/field.js`](modules/snow/field.js), [`ext/sharedsnow/`](ext/sharedsnow/)
- **Thrown snow.** Clumps and grains follow ballistic paths with drag, set up at load. Fine powder is splatted into a voxel grid for lighting. [`modules/snowair/`](modules/snowair/), [`ext/rspeed/sim.js`](ext/rspeed/sim.js)
- **Breath vapor.** Procedural parcels drift and spread from the nose, fill a small density grid and are ray marched. [`ext/rfx/shape.js`](ext/rfx/shape.js), [`ext/rfx/wgsl.js`](ext/rfx/wgsl.js)
- **Shrub contact.** A shrub the fox brushes bends on damped oscillators and sheds snow. Its motion is simulated at load and played back. [`film/events/shrub.js`](film/events/shrub.js)

## Performance

- **Per-shot image caches.** Static scenery and unchanged snow are rendered at load for each cached shot and reprojected during playback. [`ext/spstill/`](ext/spstill/), [`ext/spcrust/`](ext/spcrust/)
- **Clustered level of detail.** Dense trunks, logs, rock and mountains use cluster hierarchies selected by screen-space error. [`film/lod/`](film/lod/)
- **Paged procedural textures.** The GPU generates fine bark and snow pages on demand and prepares the next shot before the cut. [`film/rfx/pool.js`](film/rfx/pool.js), [`film/rfx/host.js`](film/rfx/host.js)
- **Shared fur lighting.** One strand per group is fully shaded. Its neighbors reuse that light, scaled by ratios measured at load. [`ext/spshare/`](ext/spshare/)
- **Shader specialization.** Constant uniforms are folded into the snow and fur shaders, and unused code is removed. [`ext/spfold/fold.js`](ext/spfold/fold.js), [`ext/spkernel/fold.js`](ext/spkernel/fold.js)
