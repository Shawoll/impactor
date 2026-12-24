# js/AGENTS.md

Architecture of the app, for coding agents. Commands, project rules and how to read the big files cheaply are in `../AGENTS.md`.

## Who does what

- `main.js` owns the interface, `state` (what is about to fall) and `sim` (what fell). `loop()` runs every frame. `drop()` is the whole sequence: `voyage.arrive()` → `simulate()` → `world.prepare(sim)` → `world.fall()` → playback.
- `insets()` in `main.js` tells the camera how much of the screen the panels cover, and puts the height of the button block in `--dock`. On phones the panels stand on `--dock`; the buttons wrap to a different number of rows by language and mode, so never use a fixed distance there.
- `physics.js` is pure and in SI units: `simulate(input)` returns the crater, zones, energies and functions of distance under `at`. Nothing in it knows about drawing.
- `scene.js` (`World`) draws everything on the ground and owns the cameras. It takes `sim` and never works out damage itself.
- `voyage.js` (`Voyage`) runs what leaves the normal timeline: arrival, orbits, rescue, the land and the Earth in the years after. It reaches the app only through the object `main.js` passes to its constructor, so something new it needs from `main.js` has to be added there.
- `space.js` (`Space`) draws the scenes in space. While `world.space.on` is set, `World.render` hands the frame to it.

## Units and coordinates

- World units are kilometres, y is up, ground zero is the origin. Physics is in metres and seconds: convert once, in `prepare` and `applyFx`. `space.js` has its own scale, thousands of kilometres.
- The ground is a flat plane around the target that the shader bends onto the globe. `onSphere` in `scene.js` repeats that mapping for JavaScript; keep the two equal.
- Three imagery and height patches of 32, 320 and 3200 km lie over the global map (`uC0..2`, `uH0..2`, opacity in `uPatch`).

## Time

Everything after the impact is a **pure function of time**, so the visitor can drag the timeline both ways. Never accumulate state from frame to frame there.

- `u` (0..1) is the position on the timeline, `at(u)` turns it into seconds, `world.setTime(t, u)` puts the world in that state.
- `world.setAge(land, s)` does the same for the years after. `land` comes from `world.ground(cr)`, `s` from `chronicle().state(seconds)` in `land.js`; `null` shows the land before the impact.
- Randomness comes from the seed: `scar(seed, angle)` in `land.js`. The seed travels in the link, so the same link must always give the same scar. No `Math.random()` for anything that belongs to a scenario.

- `world.obs` is someone standing on the ground: in the ground view (`enterStreet`) or on the crater rim (`enterRim`, `obs.rim`), where `setAge` lets them sink with the wearing rim.

- Walls: `buildingFrag` draws whole storeys and bays, and within some 300 m real depth: windows set into the wall with a room behind (`near`). `adorn` in `city.js` repeats the same storey and bay sums to hang solid balconies in front of the windows, so change both together. The fraction of `kind` carries the spacing of the windows and whether there are balconies.
- Trees: `treeBody` in `shaders.js` decides where each one stands and what happened to it, for two sets of shapes. Someone on the ground gets the nearest few hundred in detail (`trees.js`, `world.nearTrees`, `NEAR` per tier); all others, and every shadow, use the simple crown (`treeGeometry`). A tree is drawn by exactly one of the two, split by `uNear`.

## Shaders

- `SURFACE` in `shaders.js` holds `surfaceHeight`, the one height field shared by ground, buildings, trees, rubble, cars and shadows. Change the shape of the land there and everything standing on it follows. JavaScript knows only the land before the impact (`heightAt`); `World.survey` reads the shaped land back from the shader. It stalls the graphics chip, so call it once, never per frame.
- Uniforms used by several materials live in `World.U` and every material made with `World.mat()` shares them. A new uniform needs an entry in `U` and a declaration in the GLSL.
- Whatever an impact sets has to be undone in `clearImpact()`; whatever `setAge` sets, in `young()`; and what must not leak between the two halves of a comparison, in `stage()`.
- The ground shader is the most expensive thing on screen. Keep the early exits for pixels far from the crater, and use `craterNear` rather than `craterX` where only "in or near the crater" matters.
- A frame is: shadow map (only if `shadowDirty`) → scene → volumetric cloud at low resolution → atmosphere → glow → final. Set `shadowDirty` when something that casts a shadow changes, and only then: redrawing it every frame is costly.

## Loading and threads

- `World.loadGlobe` and `World.warm` load and compile everything behind the loading screen. Each step reports a name from `PARTS` in `loader.js`; a new step needs an entry there, or the bar never shows it.
- Heavy sums go through `work(task, args)` in `work.js`. A task is an entry in `TASKS`, its arguments and result must survive `postMessage`, and it must also run on the page itself, which is the fallback. So `decode.js`, `city.js` and `shapes.js` must not touch three.js, the DOM or `i18n.js`.
- Listed places come from `assets/loc` (`openPlace`), any other point from live map tiles (`fetchPlace`, `live.js`, `city-worker.js`). Both have to give the same kind of object, so test a change to places or cities with one of each. A few places stay in memory; older ones are disposed of.

## Speed

- `TIERS` in `scene.js` sets the detail for slow, ordinary and fast graphics; phones and Intel graphics start at the lowest. `adapt()` lowers the resolution and then the tier when frames get slow. New detail should scale with the tier.
- To see whether a change made drawing slower, open the old and the new version in one browser and alternate between them every few frames. Separate runs differ more from heat and other programs than from the code.
