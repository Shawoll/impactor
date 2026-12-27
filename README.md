# Impactor

Drop an asteroid on Earth and watch what it does. Pick a listed place, search for a town or click anywhere on the globe. Pick a real asteroid or build your own, then scrub through the aftermath from the first flash to the last broken window.

- **Real asteroids and comets:** sixteen to choose from, such as Apophis, Bennu and Halley's Comet, each with its size, speed, make-up, shape and story. Or set size, speed, angle, material and shape yourself.
- **Watch from the ground:** stand at any distance up to 800 km and live through the flash, the shaking, the wait and the blast, with sound.
- **Compare:** two impacts side by side, at the same scale and the same moment.
- **Try to stop it:** choose how much warning you get and send probes, a nuclear blast or a gravity tractor, or move people away. It may miss, come down somewhere else, or still hit.
- **See its path:** the real orbit of each known object round the Sun, with dates.
- **Days and years after:** how the land changes, from bare rubble to a lake, a bay or a dry hollow, forest and worn-down rims fifty thousand years on. Every drop leaves a different scar, and one button shows the land as it was. Watch it from above or from the crater rim. For large impacts there is also the whole Earth: the tsunami crossing the ocean, dust, cold and recovery.
- **It really happened:** Chelyabinsk, Tunguska, Meteor Crater and Chicxulub, told step by step.
- **Share:** copy a link, save a picture or record a video.
- **English and Slovak:** follows the browser's language, with a switch at the top. `?lang=sk` or `?lang=en` forces one.

Plain HTML, CSS and JavaScript. No build step, no server code, no keys.

## What loads from elsewhere

The listed places work entirely from this folder. Other places, and the view from the ground outside the bundled area, load live from three free public services:

| Service | Used for |
| --- | --- |
| tiles.maps.eox.at | Satellite imagery and water |
| s3.amazonaws.com/elevation-tiles-prod | Elevation |
| tiles.openfreemap.org | Buildings, bridges, streets and parks |

Those services see which area a visitor looks at. If one is down or slow, the impact still runs on the coarser world map. They come with no guarantees, so check their terms before sending them heavy traffic.

## Run it

Browsers block modules and data files opened straight from disk, so use any static server:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000. It needs WebGL 2.

## Publish on GitHub Pages

Push this folder to a repository, then choose **Settings > Pages > Deploy from a branch > master, / (root)**. All paths are relative, so it works under `/repository-name/`.

The one exception is the picture that chats and social networks show for a link (`assets/preview.jpg`): they need its full address. It is set to `https://shawoll.github.io/impactor/` in the `og:image` line of `index.html`; change it there if the app is published somewhere else.

## Files

| Path | What it does |
| --- | --- |
| `js/physics.js` | Impact model: entry, airburst, crater, blast, heat, quake, waves, casualties |
| `js/objects.js` | The real asteroids and comets: figures, descriptions and colours |
| `js/loader.js` | The loading screen and its milestones |
| `js/decode.js`, `js/work.js` | Unpack elevation, pictures, buildings and noise in a few background threads |
| `js/assets.js`, `js/geo.js` | Load pictures, elevation and noise for the graphics card; distances and directions on the globe |
| `js/relief.js` | Repairs to the height maps: false needles along river banks, pits in rivers, sloping bays and lagoons, and tall buildings that were measured as hills (the last only in the listed cities and in others on flat ground) |
| `js/shapes.js` | Sculpt each rock from its published proportions |
| `js/scene.js` | Rendering, cameras, the timed impact sequence, the ground view and the split screen |
| `js/live.js` | Turns live map tiles into patches the renderer can use |
| `js/city-worker.js`, `js/mvt.js` | Fetch and unpack OpenStreetMap buildings and streets, and draw the street map, off the main thread |
| `js/city.js` | Setbacks, roofs, courtyards, and gabled houses, by regional building style; balconies and cornices near someone on the ground (footprints are real, façades invented) |
| `js/cars.js` | The shapes of trams, and of cars near someone on the ground (invented) |
| `js/traffic.js` | Cars on the real streets and bridges, moving and parked (decorative: their number, lanes and speed are invented). Which side they drive on is real: read from the map, or taken from the country where the map doesn't tell. Also the trams of Bratislava: their tracks and stops across the Old Bridge are real, the timetable, speed and look are invented |
| `js/wires.js` | The overhead wires above the tram tracks and their poles (invented), placed clear of cars, trams and lanes |
| `js/structures.js` | Bridges and landmarks as one mesh: decks, piers, suspension bridges (courses are real; heights, piers and towers are guessed) |
| `js/landmarks.js` | Landmarks with a shape of their own. New York: the Empire State, Chrysler and Flatiron buildings, One World Trade Center, the Statue of Liberty, the Brooklyn Bridge, One Vanderbilt and the slim towers by Central Park. Tokyo: Tokyo Tower, the Skytree, the Rainbow Bridge. Rio de Janeiro: Christ the Redeemer (on the summit as the height map has it, some 170 m from the real spot), the Sugarloaf cable car, the cathedral, the Maracanã. Cairo: the Cairo Tower, the Mosque of Muhammad Ali, the pyramids of Giza and the Sphinx. London (loaded live, like any place outside the list): the Houses of Parliament with Big Ben, Tower Bridge, the London Eye, St Paul’s, the Shard. Bratislava: the castle, the UFO bridge, the Apollo and Old bridges, St Martin’s, Michael’s Gate, the Blue Church, Slovak Radio, the Kamzík tower (plans and heights from OpenStreetMap; windows, colours and details simplified) |
| `js/ruins.js` | What is left of a building close by: broken walls, a heap of rubble, slabs and beams (which buildings fall follows the pressure, how they break is invented) |
| `js/trees.js` | The trees near someone on the ground: trunk, branches and leaves (invented shapes) |
| `js/land.js` | The land after an impact: the one-off shape of each scar, and what changes over fifty thousand years |
| `js/people.js` | Population around any point, town search, countries that drive on the left |
| `js/sound.js`, `js/media.js` | Synthesised sound; pictures and video |
| `js/stories.js` | The four historic impacts |
| `js/voyage.js` | The trips into space: arrival, orbits, rescue, and the years after |
| `js/space.js`, `js/space-shaders.js` | Drawing for those: the map of orbits, Earth and Moon, the damaged globe |
| `js/orbits.js` | Orbits of the asteroids and planets |
| `js/deflect.js` | Whether a push is enough to make it miss |
| `js/aftermath.js` | Dust, cold and what happens when, up to ten million years |
| `js/tsunami-worker.js` | Tsunami arrival times from the real ocean depths, off the main thread |
| `js/i18n.js`, `js/sk.js` | Numbers and dates in both languages, and the Slovak text |
| `js/shaders.js` | GLSL for the ground: terrain, buildings, atmosphere, volumetric cloud |
| `js/main.js` | Interface and wording |
| `js/locations.js` | List of places |
| `assets/` | Baked imagery, elevation, buildings, streets and population |
| `vendor/three.min.js` | The parts of three.js r187 that are used, bundled |
| `tools/build_assets.py`, `tools/build_bridges.mjs` | Rebuild `assets/` from public sources |
| `AGENTS.md`, `js/AGENTS.md` | Notes for coding agents: commands, rules, architecture. Each `CLAUDE.md` only points to them |

## Add a landmark

Add an entry to `SITES` in `js/landmarks.js`: where it is, which plain buildings it replaces (`clear`), and a function that puts it together from boxes, rings, roofs and beams in metres. The outlines and heights of `building:part` in OpenStreetMap are a good start.

## Add a place

1. Add its coordinates to `LOCATIONS` in `tools/build_assets.py` (and to `CITIES` if it should get buildings).
2. Run the tool's `imagery`, `water`, `buildings` and `population` stages. Usage is at the top of the file.
3. Add a matching entry to `js/locations.js`.

After a drop the link also ends in `/s` and a number, such as `/s1234`, which brings back the same scar.

Links carry the whole scenario, for example `#tokyo/340/20/45/stone` (place, metres, km/s, degrees, material). Add an object or shape, as in `#tokyo/490/13/45/rubble/bennu` or `#tokyo/340/20/45/stone/long`. Add `/night` for a night impact, and use `at:48.858,2.294` as the place for any other point.

## Add an asteroid

Add an entry to `OBJECTS` in `js/objects.js`, in order of size, and update "See all 16" in `index.html`. `shape` names an entry in `js/shapes.js`; `like` is the nearest of the four shapes people can choose themselves. The limits are 10 m to 20 km and 11 to 72 km/s.

Sizes, densities, spins and odds come from NASA JPL's Small-Body Database and Sentry, read in December 2026. Fine surface detail is invented. Shape changes only the look: damage is worked out for a sphere of the same volume.

## Change or add text

Write sentences in English inside `t('…')`, with values as `{blanks}`, and add the Slovak to `js/sk.js` under the same sentence. A sentence without a translation shows in English. With `?debug&lang=sk`, `app.missing` in the console lists the ones met so far.

## How far to trust it

The physics follows Collins, Melosh and Marcus (2005), *Earth Impact Effects Program*, Meteoritics & Planetary Science 40, 817-840. Checks against known events:

| Event | Model | Observed |
| --- | --- | --- |
| Meteor Crater, 50 m iron | 1.3 km crater | 1.2 km |
| Chicxulub, 12 km | 149 km crater | about 150 to 180 km |
| Tunguska, 60 m | bursts at 9.5 km | about 5 to 10 km |
| Chelyabinsk, 19 m | bursts at 34 km | about 30 km |

Departures from the paper: heat from airbursts uses the ground-impact formula along the slant path; blast from very high bursts uses the surface curve along the slant path, because the published fit gives almost nothing at Chelyabinsk's height; tsunami heights are a crude 1/distance estimate, and how far they run inland is a rule of thumb (about 1 km for a 10 m wave); casualty rates per zone are this project's own rough choice. Fire and dust clouds are drawn for effect, sized from the energy.

The parts in space are simpler still:

- **Stopping it:** a push along the orbit shifts the asteroid by about three times push x time (Ahrens and Harris 1992). A probe is 8 tonnes at 10 km/s, scaled from DART's measured result. The nuclear figure is an order of magnitude only. The new path on the map is exaggerated.
- **The what-if orbit:** the object's own orbit, turned, and reshaped if need be, so that it meets Earth. "See its path" shows the real one.
- **Years after:** interpolated between Dai and Timmermann (2025), for a Bennu-sized impact, and Senel and others (2023), for Chicxulub. Very uncertain.
- **Tsunami times:** shortest path at the speed of long waves over a half-degree grid of real depths. Heights far away are not modelled.

## Credits

- Sentinel-2 cloudless, https://s2maps.eu, by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016 and 2017), CC BY 4.0. Resampled and colour matched.
- Blue Marble and Black Marble: NASA Earth Observatory, NASA GIBS.
- Clouds: Solar System Scope, CC BY 4.0.
- Elevation: Mapzen Terrain Tiles on AWS (SRTM, GMTED2010, ETOPO1 and others).
- Buildings, bridges, streets, parks and water: © OpenStreetMap contributors, ODbL. Water keyed from EOX's Terrain Light rendering; live buildings from OpenFreeMap, schema by OpenMapTiles. Missing heights, roof shapes and setbacks are guessed, and so are the heights, piers and most towers of bridges.
- Towns: GeoNames, CC BY 4.0.
- Population: Kontur Population 2023, CC BY 4.0.
- Orbits: NASA JPL Small-Body Database. Chelyabinsk's is from Popova and others (2013).
- Moon map: NASA Scientific Visualization Studio, Lunar Reconnaissance Orbiter.
- three.js (MIT). Typefaces Anybody and Archivo (SIL OFL).
