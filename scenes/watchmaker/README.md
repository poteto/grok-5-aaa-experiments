# The Watchmaker

A running mechanical watch movement on a workbench in late sun, drawn by a custom WebGL 2 engine. It starts in `scene.js`, and most of its modules are in `fast/modules/`.

## Rendering

- **Baked indirect light.** Outside the close-ups, indirect light comes from precomputed irradiance stored per shot in camera-projected charts and 3D probe grids. [`fast/modules/pt/index.js`](fast/modules/pt/index.js), [`workshop-light/light.bin`](workshop-light/light.bin)
- **Live reflections.** In those shots, glossy reflections are traced every frame through a height field of the bench. Rays that miss read precomputed radiance probes. [`fast/modules/pt/atlas.js`](fast/modules/pt/atlas.js)
- **Light inside the movement.** Close-ups trace reflections through layered height maps of the movement. A separate turning map adds the balance wheel to reflections and lets it shade the parts below. [`fast/modules/pt/macro/glsl.js`](fast/modules/pt/macro/glsl.js)
- **Soft sun shadows.** Outside the close-ups, a blocker search over two shadow maps sets the filter width, so penumbras grow with distance from the occluder. [`fast/modules/pt/glsl.js`](fast/modules/pt/glsl.js)
- **Depth of field and motion blur.** Close-ups blur near and far layers separately and draw bright highlights as bokeh sprites. Motion blur follows the arc of the swinging balance wheel. [`fast/modules/effects/lens/optic-glsl.js`](fast/modules/effects/lens/optic-glsl.js), [`fast/modules/engine/passes/motionblur/shaders.js`](fast/modules/engine/passes/motionblur/shaders.js)

## Simulation

- **Escapement dynamics.** At load, the balance is integrated as a damped oscillator that receives an impulse on each swing. Playback samples the recorded run. [`fast/modules/physics/mechanism.js`](fast/modules/physics/mechanism.js)
- **Gear train.** The fork follows the balance, and the escape wheel advances along precomputed tables. Other wheels follow by gear ratio, each with a small spring-damped lag. [`fast/modules/content/movement/asset/esc/escapementCore.js`](fast/modules/content/movement/asset/esc/escapementCore.js)
- **Hairspring and slow motion.** The hairspring mesh is reshaped on the CPU from the balance angle. One close-up plays the mechanism at a fifth of real speed. [`fast/modules/content/movement/asset/coil.js`](fast/modules/content/movement/asset/coil.js), [`fast/modules/studio/clock.js`](fast/modules/studio/clock.js)

## Performance

- **Streamed textures.** Wood and felt detail is generated on the GPU into a pool of texture pages chosen for the current view, and pages for later shots are prepared in advance. [`finetex/index.js`](finetex/index.js)
- **Clustered geometry detail.** Workers rebuild parts of the workshop at finer detail. Each cluster picks a level by screen-space error, and the meshes are kept compressed in memory. [`finegeo/core/runtime.js`](finegeo/core/runtime.js), [`finegeo/core/codec.js`](finegeo/core/codec.js)
- **Frame budget.** A controller compares measured frame times with a target and shares the available time among geometry, textures and lighting. [`finegeo/control.js`](finegeo/control.js)
- **Early shader compilation.** Programs from a recorded list start compiling during load, some of them in a worker with its own context. [`fast/modules/perf/compile/index.js`](fast/modules/perf/compile/index.js), [`vforge/load/prime-work.js`](vforge/load/prime-work.js)
- **Loading in workers.** Workers generate the workshop and bench geometry and decode packed data alongside the main thread. [`fast/modules/forge/set/index.js`](fast/modules/forge/set/index.js), [`fast/modules/fast/early.js`](fast/modules/fast/early.js)
