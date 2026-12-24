# AGENTS.md

Guidance for coding agents working in this repository.

Impactor: drop an asteroid anywhere on Earth and watch what happens, from the first flash to fifty thousand years later. Plain HTML, CSS and JavaScript modules, WebGL 2 through three.js, English and Slovak. No build step, no package.json, no server code, no keys. It must keep working as static files under a sub-path (GitHub Pages), so all paths are relative.

`README.md` has the features, the file table, how to add a place or an asteroid, and the scientific sources. `js/AGENTS.md` has the architecture: **read it before changing anything in `js/`**.

Each `CLAUDE.md` only imports the `AGENTS.md` beside it, for Claude Code. Edit the `AGENTS.md` files.

## Commands

```sh
python3 -m http.server 8000                                   # run; needs a server, file:// does not work
for f in js/*.js; do node --check "$f" || echo "BAD $f"; done  # syntax, after every edit
```

There is no linter and no test suite. Two things can be checked without a browser:

```sh
# Physics. Expect a crater of about 1304 m, not an airburst (Meteor Crater). More reference events: README, "How far to trust it"
node -e "import('./js/physics.js').then(({simulate}) => { const s = simulate({ diameter: 50, density: 7800, speed: 12.8, angle: 45, material: 'iron', waterDepth: 0 }); console.log(Math.round(s.crater.diameter), s.airburst) })"

# English sentences without a Slovak translation. Expect no output. Sees only literal t('…') calls: sentences kept in tables
# (objects, stories, loader, size comparisons) show up in `app.missing` on a page opened with ?debug&lang=sk
node -e "const fs = require('fs'); import('./js/sk.js').then(({SK}) => { for (const f of fs.readdirSync('js')) for (const m of fs.readFileSync('js/' + f, 'utf8').matchAll(/\bt\('((?:[^'\\\\]|\\\\.)*)'/g)) if (!(m[1] in SK)) console.log(f, m[1]) })"
```

Modules that import `i18n.js` (`land`, `aftermath`, `people`, `voyage`, `scene`) need `globalThis.location = { search: '?lang=en' }` set before the import in Node.

Shaders compile only in a browser, so any change to `shaders.js`, `space-shaders.js` or `live.js` needs a look at the page with `?debug`, which turns on shader error messages.

## Driving the app in a browser

- `?debug` exposes `window.app`: `world`, `state`, `sim`, `u`, `busy`, `voyage`, `choose(loc)`, `anywhere(lat, lon)`, `change({ diameter, speed, angle, material, shape })`, `drop()`, `seek(0..1)`, `missing`.
- `?quick` shortens the trip through space before a drop. `?lang=en` or `?lang=sk` forces a language.
- `#place/metres/km-s/degrees/material[/object or shape][/night][/s1234]` restores a scenario; `s1234` is the seed of the scar. Example: `/?debug&quick&lang=en#bratislava/340/20/45/stone/s11`
- `document.body.dataset.mode` says where the app is: `loading`, `globe`, `aim`, `arrive`, `fall`, `impact`, `street`, `compare`, `path`, `mission`, `launch`, `flyby`, `after`. Wait for a mode and `!app.busy`, never for a fixed time.
- Use a server that sends `Cache-Control: no-store`. The plain one lets browsers keep old modules and hides fresh edits.
- Emulate `prefers-reduced-motion: no-preference` when testing the fall; with reduced motion it is cut short.
- Let at least one impact play to its end. Skipping along the timeline once hid a freeze there.
- Check WebKit as well as Chromium, a 390 px wide screen, and Slovak, whose texts are longer.

## Rules of this project

- **The owner commits and pushes.** Leave finished work in the folder and list what changed, new and deleted files included.
- **Every visible sentence goes through `t('…')`** and gets its Slovak in `js/sk.js` in the same change. The English sentence is the key. Slovak must read correctly whatever value lands in a `{blank}`, so avoid endings that depend on a name or number.
- **Say what is invented.** Physics follows published papers; the look of craters, clouds, rocks and traffic is made up. New approximations get a line in "How it works" (`index.html`) and in the README.
- **Interface text is short and plain**, in the tone of what is there.
- **Visual language:** black space, off-white text, one olive-yellow accent (`--olivine`), Anybody for figures and headings, Archivo for text, a faceted stone as the handle on every ruler.
- **`vendor/three.min.js` holds only the 50 exports the app uses.** A `T.Something` that is not in its export list is `undefined`. The recipe for the bundle is not in the repo, so prefer what is there.
- **Phones count.** Nothing may download the 20 MB of listed places on a small screen, and layouts must fit from 350 px.

## Reading cheaply

`scene.js`, `shaders.js`, `main.js`, `sk.js` and `voyage.js` hold about half of the code and have very long lines. Do not read them whole. Find the place first, then read a range:

```sh
grep -nE '^(export )?(async )?(function|class)|^  (async |get |static )?[a-zA-Z]+\(.*\) \{' js/scene.js | cut -c1-110   # outline
grep -nE '^(export )?const' js/shaders.js | cut -c1-80                                                                    # list of shaders
```

Pipe searches through `cut -c1-200`. Never open `vendor/`, `assets/` or `sk.js` in full.
