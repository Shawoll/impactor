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
- The ground is a flat plane around the target that the shader bends onto the globe. `onSphere` in `scene.js` repeats that mapping for JavaScript; keep the two equal. In shaders use `fineSin` for such small angles: the built-in `sin` is off by up to half a metre on the ground, differently in each browser.
- Three imagery and height patches of 32, 320 and 3200 km lie over the global map (`uC0..2`, `uH0..2`, opacity in `uPatch`). `heightData` passes every 32 km patch, bundled or live, through `mend` in `relief.js`. After changing a limit there, compare all listed places before and after: Sugarloaf, the Palisades and the hills of Bratislava must not change. `settle` cannot tell a hill of towers from a real hill with towers on it, so for live places `lower` runs it only where `flat` finds no small hills on the land without towers (San Francisco and Hong Kong stay as they are), and only before an impact, because their buildings arrive after the ground.
- Water on the map below `uTide` is drawn as sea at height 0, other water at the height of the land. `heightData` sets it (`tide`), and switches it off where nothing lies at sea level, or a river near that height breaks into patches. Where there is sea, `calm` first lays all water joined to it flat at 0; it needs the water map as cells (`wet`), read from the file for listed places and back from the graphics card (`wetCells` in `live.js`) for live ones.

## Time

Everything after the impact is a **pure function of time**, so the visitor can drag the timeline both ways. Never accumulate state from frame to frame there.

- `u` (0..1) is the position on the timeline, `at(u)` turns it into seconds, `world.setTime(t, u)` puts the world in that state.
- `world.setAge(land, s)` does the same for the years after. `land` comes from `world.ground(cr)`, `s` from `chronicle().state(seconds)` in `land.js`; `null` shows the land before the impact.
- Randomness comes from the seed: `scar(seed, angle)` in `land.js`. The seed travels in the link, so the same link must always give the same scar. No `Math.random()` for anything that belongs to a scenario.

- `world.obs` is someone standing on the ground: in the ground view (`enterStreet`) or on the crater rim (`enterRim`, `obs.rim`), where `setAge` lets them sink with the wearing rim.

- Walls: `buildingFrag` draws whole storeys and bays, and within some 300 m real depth: windows set into the wall with a room behind (`near`). `adorn` in `city.js` repeats the same storey and bay sums to hang solid balconies in front of the windows, so change both together. The fraction of `kind` carries the spacing of the windows and whether there are balconies.
- Ruins: `damage` in `shaders.js` decides what the shock does to a building, for two shapes. The nearest few hundred or thousand (`WRECKS` per tier) are drawn by `ruinVert` from the shape in `ruins.js`; all others sink into a mound in `building`. `dress` numbers the ruins, `pickRuins` chooses a range of numbers (`uRuins`), and a hit building is drawn by exactly one of the two. From the air the numbers run outwards from ground zero, for someone on the ground they follow the list, largest in view first. `wallPaint` and `bays` are shared, so a broken wall keeps its colour and its windows.
- Bridges and landmarks: `dress` also returns `works`, one ordinary mesh (not instances) built by `Builder` in `structures.js` and drawn by `structVert`/`structFrag`. `position` is measured from an anchor `iPos`; everything with one anchor falls together. `iMisc.w` is a `FACE`, and the two lists of kinds, there and in the shader, must match. The map cuts bridges into pieces: `chains` joins them, `groups` finds carriageways side by side, and the longest sets the height for all. `landmarks.js` adds the hand-made ones; `spared` takes out the plain buildings they replace and must be applied to every list someone could stand on. `bare` leaves landmarks out when a city is only being extended. Bundled bridges reach farther out than bundled buildings, so new bridges go through `unknown`, or they are built twice. `FACE.stone` is solid rock (the pyramids): a blast takes its edges off but does not flatten it. The height map is smooth and holds big buildings as humps (`settle` removes only those under tall blocks in flat, listed cities), so compare it with the real summit or plateau before placing a landmark on it.
- Slow graphics and distant views draw only the bigger buildings. Walls and roofs are in two lists, so `cuts` says how much of each belongs to every one of the `SHARES`; anything that reorders or merges the lists has to keep it right (`joined`).
- Streets: the map gives the course and rank of a street. `paint` in `city-worker.js` draws them for the whole city; `paintNear` adds a detailed picture (`uSd`: roadway, paving, paint) for the few hundred metres around someone on the ground. `pickCars` hands the nearest cars to detailed meshes (`cars.js`); `carVert` skips those.
- Trams: the map data has no tram tracks, so a landmark brings them (`trams` in `landmarks.js`, one line for each way). `structures` turns them into entries of `works.decks` marked `tram`, already with the bridge under them; whoever reads `decks` for cars must leave those out. `Trams` in `traffic.js` moves them piece by piece, `tramVert` draws them on the same road as cars (`roadAt`), `tracks` hands the track bed to both street pictures, and `layRails` in `scene.js` lays the rails on it. Cars don't park on tracks, and streets along them (`road.rails`) have wider lanes.
- Side of the road: the map draws the two halves of a big street as two lines, each in the direction people drive. `twins` in `traffic.js` finds such pairs (`road.twin`); their cars all go forwards, and the pairs give away the side people keep to (`roads.hand`). Where there are too few, or both sides of a border are in view, `leftAt` in `people.js` decides by country. Single one-way streets are not known: their cars go both ways.
- Cars on bridges: `structures` also returns `works.decks`, the line, height and lanes of every road deck. They are measured like `iPos`, so whatever moves or joins a city has to treat them too (`shifted`, `both`). `Traffic` keeps the first `over` places in its list for these cars, joins each deck to the streets at its ends (`wayOver`), and hides the cars of small streets the map has twice, as street and as bridge (`under`). `roadAt` in `shaders.js` puts a car on the deck and lets it fall with it; it shares `shocked` with the buildings, so a bridge and its cars always go together.
- The ground shader uses 15 of the 16 textures WebGL guarantees. One more fits; after that, pack channels.
- Trees: `treeBody` in `shaders.js` decides where each one stands and what happened to it, for two sets of shapes. Someone on the ground gets the nearest few hundred in detail (`trees.js`, `world.nearTrees`, `NEAR` per tier); all others, and every shadow, use the simple crown (`treeGeometry`). A tree is drawn by exactly one of the two, split by `uNear`.

## Shaders

- `SURFACE` in `shaders.js` holds `surfaceHeight`, the one height field shared by ground, buildings, trees, rubble, cars and shadows. Change the shape of the land there and everything standing on it follows. JavaScript knows only the land before the impact (`heightAt`); `World.survey` reads the shaped land back from the shader. It stalls the graphics chip, so call it once, never per frame.
- Uniforms used by several materials live in `World.U` and every material made with `World.mat()` shares them. A new uniform needs an entry in `U` and a declaration in the GLSL.
- Whatever an impact sets has to be undone in `clearImpact()`; whatever `setAge` sets, in `young()`; and what must not leak between the two halves of a comparison, in `stage()`.
- The ground shader is the most expensive thing on screen. Keep the early exits for pixels far from the crater, and use `craterNear` rather than `craterX` where only "in or near the crater" matters.
- The shadow map is bent (`BEND`): fine around someone on the ground, evenly spread otherwise. Anything drawn into it needs `bent()`. `sunShadow(p, n, k)` steps off the surface by `k` texels, so it stays right at every resolution.
- A frame is: shadow map (only if `shadowDirty`) → scene → volumetric cloud at low resolution → atmosphere → glow → final. Set `shadowDirty` when something that casts a shadow changes, and only then: redrawing it every frame is costly.

## Loading and threads

- `World.loadGlobe` and `World.warm` load and compile everything behind the loading screen. Each step reports a name from `PARTS` in `loader.js`; a new step needs an entry there, or the bar never shows it.
- Heavy sums go through `work(task, args)` in `work.js`. A task is an entry in `TASKS`, its arguments and result must survive `postMessage`, and it must also run on the page itself, which is the fallback. So `decode.js`, `relief.js`, `city.js`, `structures.js`, `landmarks.js` and `shapes.js` must not touch three.js, the DOM or `i18n.js`.
- Listed places come from `assets/loc` (`openPlace`), any other point from live map tiles (`fetchPlace`, `live.js`, `city-worker.js`). Both have to give the same kind of object, so test a change to places or cities with one of each. A few places stay in memory; older ones are disposed of.
- A target within `NEARBY` km of a loaded or listed place does not load a place of its own. `movePlace` makes one that shares the maps of its `home`: `d.shift` is the target as seen from the home's centre, `uShift` the same in shaders. Textures and `d.pack` are measured from the home, everything else in `d` (`list`, `bridges`, `st`) from the target. So a lookup in a map needs the shift added, and new data has to be fetched around the home's `lat`/`lon`. `widen` then fetches the part of the city that is missing. `flyTo` slides across (`glideTo`) up to `CLOSE` km and climbs only beyond that. Test a change to places with a moved target too.

## Speed

- `TIERS` in `scene.js` sets the detail for slow, ordinary and fast graphics; phones and Intel graphics start at the lowest. `adapt()` lowers the resolution and then the tier when frames get slow. New detail should scale with the tier.
- To see whether a change made drawing slower, open the old and the new version in one browser and alternate between them every few frames. Separate runs differ more from heat and other programs than from the code.
