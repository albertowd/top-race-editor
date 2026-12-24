# Developing the Top Race editor

How the editor is made, run from its source, tested and packaged. How to use it is in the [README](README.md).

A track editor, as a desktop app (Electron). It shows a track's roads as curves over its satellite picture, with their
lines, rumbles and run-offs, and the meshes the track's build makes from them. Edits are saved back to the track's
files.

It belongs to no track: the first time it opens the new-track wizard (or the track named), and the track opened last
after that.

## Layout

```
src/                  the page: TypeScript, React
  domain/             the roads' types and constants
  geometry/           curves sampled, run-offs, lines and rumbles, road shapes (pure, tested)
  editing/            joints, curve edits, snapping, handles, what the mouse is on (pure, tested)
  store/              the editor's state (zustand, immer: edits never change roads in place, undo keeps states)
  canvas/             the map: view, satellite tiles, renderer, mouse
  components/         toolbar, sidebar, inspector, road list, forms, dialogs, the pointer's readout
  api/                the engine's API, typed, and the page's channel to the engine window
  engine/             the engine: the track's files, its geometry, the terrain, the wizard, the builds (TypeScript)
  engine-window/      the desktop app's engine window: the engine answering the editor's windows
  wizard/             the new-track wizard: a page of its own (wizard.html)
  test/               fixtures (a made-up terrain and roads), and the parity tests against the editor this was made from
models/               the models the editor places and the build lays (.glb), their one catalogue, the games'
                      scripts (models/scripts), the editor's library under every track's (models/library)
public/models/        their pictures: icons, and seen from above for the map (npm run pictures)
scripts/              the models' pictures drawn (model-pictures.mjs), models made in code (warehouse.ts, garage-row.ts,
                      tyre-walls.ts, scenery.ts, trees.ts, club.ts, velopark.ts, guapore.ts and its tree's and tree bed's; the
                      pictures they letter models with in pictures/), a model's file closed where it can be seen from behind (closed.ts),
                      a track's TV cameras read in from its cameras.ini (cameras-from-ini.ts), the far land's heights and
                      pictures fetched (far-land.mjs), the coverage report made Sonar's
desktop/              the desktop app (Electron): its window, and the engine window started with it
```

The engine is the track's build: the meshes, merged surfaces and fitted curves the editor shows are the ones it makes
for the games, so the editor always shows what the build makes.

## Setup

Needs Node 26+ (the LTS) and, for Sonar, Docker.

```sh
npm install
```

## Running

```sh
npm run desktop  # the page built, and the desktop app (npm start does the same)
```

The desktop app ([desktop/main.mjs](desktop/main.mjs), Electron) serves the built page itself and shows it in its
own window. The engine runs in a window of its own that is never shown (the engine window,
[src/engine-window/main.ts](src/engine-window/main.ts)), with the computer open to it from Node
([desktop/engine-preload.cjs](desktop/engine-preload.cjs)): each of the editor's windows calls it on a port of its
own. It opens the track opened last, or the one named: `npm run desktop -- --project ../another-track` (a path with
spaces in quotes). With no track yet, it opens the new-track wizard.

Another track is opened from the editor: the track's name in the toolbar is a menu of the tracks found (those next to
this one's project, and those opened before) and takes any track's folder. The engine window keeps it open from then
on, and the page loads again on it. Several copies of the app can run at once, each on its own track: a track is open
in one at a time ([desktop/opened.cjs](desktop/opened.cjs)), so no two save over each other. Asked for a track
another copy has open, the app brings that copy's window to the front and ends; the track menu shows it as open in
another window. With no track named, it opens the last one that no copy has open. The lock is the system's: it goes
with the app, even killed. [desktop/launch.mjs](desktop/launch.mjs) starts it without `ELECTRON_RUN_AS_NODE` (VS
Code's terminals set it, and Electron would then run as plain Node).

All an app makes of its own is in the build folder of the track it is started on, `<track>/build/editor`
([desktop/instances.cjs](desktop/instances.cjs)): `cli` for a build from the command line, `window` for an editor
(`window-2` for a second one on the track), each with its Chromium data and, run from the source, the page built for
it alone (`page`), so no other run, nor `npm run build`, empties the page it still loads its workers from; and
`cache`, the engine's. All but the cache are taken out as the app ends. With no track open (the new-track wizard)
they are in the editor's own `build/editor`, or, installed, in a temporary folder. Pages are built one at a time,
each waiting its turn for a few seconds. `dist/` (`npm run build`) is the packaged app's only. Any of these folders
can be deleted while nothing runs.

Nothing is kept in the user's folders. The wizard's keys (`keys.json`) and the tracks opened before (`recent.json`)
are in the editor's own `build/editor`, or beside the file `TOP_RACE_KEYS` names. The installed app alone keeps these
two small files in `%APPDATA%/top-race-editor` (`~/.config/top-race-editor` elsewhere): its own folder is emptied by
an update.

`TOP_RACE_DEBUG_PORT` opens Chromium's debugging port, to drive the app from outside.

A script driving the editor's window that way says so in its page, so the person at the computer knows not to touch
it, and the window stays open until the script is done ([desktop/control.cjs](desktop/control.cjs)):

```js
window.postMessage({ type: "top-race-control", by: "the wizard's script", seconds: 120 }, "*"); // held, for 120 s
window.postMessage({ type: "top-race-control", by: null }, "*"); // let go
```

While it holds, the page is covered by a note naming the script, takes no click or key, and closing the window only
says why it stays open. The script says so again before its time runs out (60 s if it names none, an hour at most): one
that ends without letting go holds the window no longer than that.

## Packaging and releases

```sh
npm run package  # the app for Windows x64 in release/: an installer (NSIS) and a zip
```

[electron-builder.yml](electron-builder.yml) puts the built page (the engine in it) and the editor's own models, with their
library (`models/library`), in the app's resources folder, beside the Electron files. The page's packages are bundled by Vite, so the app ships no
`node_modules`. Packing a build for Assetto Corsa uses 7-Zip where it is installed, else a zip. The installer isn't
code-signed, so Windows SmartScreen warns on first run.

Every release follows these rules; don't tag until all three hold:

1. **The changelog is consolidated.** The top section of [CHANGELOG.md](CHANGELOG.md) is `## <version>`, the version
   being released (rename an `## Unreleased` section to it), and `version` in `package.json` is the same. Only
   finished work goes in: what is half done or doesn't work yet stays out until it does. One line per change, written
   for the editor's users, each said once (a fix to something new in the same release is not a line of its own). Each
   line short and plain, within the linter's 160 columns: what the user can now do or what no longer goes wrong, not
   how it works (no file names, internal names or causes unless the user needs them to use it).
2. **Every picture is up to date.** The README's screenshots in `docs/images` are taken from the editor's window by
   hand: take again the ones whose part of the window changed, and look at each one. After a model changes, draw the
   catalogue's pictures again (`npm run pictures`, see [models/README.md](models/README.md)).
3. **Every document is revised.** Read [README.md](README.md), this file, [AGENTS.md](AGENTS.md),
   [missing-files.md](missing-files.md) and [models/README.md](models/README.md) through against the release and
   fix what is stale: features, dialogs, options, file names, commands and known problems.

A release is made by pushing a tag ([.github/workflows/release.yml](.github/workflows/release.yml)):

```sh
git tag v0.2.0 && git push origin v0.2.0      # v0.2.0-beta.1 makes a pre-release
```

The workflow then:

1. runs the checks (types, Biome, the tests) on Windows;
2. packages the app with the tag's version;
3. makes a GitHub release of that tag, with the installer, the zip and notes generated from the changes since the
   last release.

Only a tag builds: a push to `main`, another branch or a pull request isn't built (run `npm run check` before a
commit).

The editor shows the roads, objects and drawings as soon as they are in. The track's models seen from above are read
after, while the editor is used (the first time after the models change, that takes a while): a note at the top says
so, as for other work that goes on (the surface checked, the meshes listed). Work the window must wait for (the track
opening, saving, a road brought in, the terrain saved) shows a loading screen after a moment.

## Checks

```sh
npm run check         # types, Biome, the tests
npm run lint:fix      # Biome's fixes (format, imports)
npm run test:coverage # the tests with coverage (coverage/web)
```

When a real track is there to test against, more tests run: the Techspeed Velopark, in the folder
`TOP_RACE_VELOPARK_DIR` names, else `../techspeed-velopark` beside the editor ([src/test/velopark.ts](src/test/velopark.ts)).
The parity tests run the old editor (kept in `src/test/legacy/`) on its real roads and check that this one samples,
draws, snaps and hits exactly the same; the engine's tests that read its files (its AI lines) run too. Elsewhere they
are skipped. The tests that build the whole track run only when asked (`TOP_RACE_VELOPARK=1`).

## Sonar

SonarQube runs in Docker ([docker-compose.yml](docker-compose.yml), settings in
[sonar-project.properties](sonar-project.properties)):

```sh
npm run sonar:up      # SonarQube at http://localhost:9000 (the first login: admin / admin)
npm run sonar         # tests with coverage, then a scan; needs SONAR_TOKEN
npm run sonar:down    # stopped (its data kept)
```

For the token, use My Account → Security → Generate a token (a Global Analysis Token), then
`export SONAR_TOKEN=...` before `npm run sonar`.

## The engine's API

The page asks the engine window each call by its path (as a GET, or a POST with a body), on the track it has open
([src/engine/api.ts](src/engine/api.ts)):

| Request                      | Body                 | Answer                                               |
| ---------------------------- | -------------------- | ---------------------------------------------------- |
| `GET /api/track`             |                      | name, folder, satellite span and size, materials     |
| `GET /api/tracks`            |                      | the track open, and the others found                 |
| `POST /api/open`             | `{folder}`           | that track kept open from now on                     |
| `GET /api/build`             |                      | whether it can build, for which games, its last      |
| `POST /api/build`            | `{games?, ...}`      | a build for the games, begun                         |
| `GET /api/build/job`         | `?id=`               | the build: its step, log, archive                    |
| `POST /api/build/cancel`     | `{id}`               | the build, stopped                                   |
| `GET /api/pictures`          |                      | the pictures the builds drew and the track keeps     |
| `GET /api/picture`           | `?game=&path=&kept=` | one of them to show (a TGA or DDS made a PNG)        |
| `POST /api/pictures/keep`    | `{pictures}`         | those built kept in `source/pictures/<game>/`        |
| `POST /api/pictures/drop`    | `{pictures}`         | those kept dropped (drawn again by the next build)   |
| `GET /api/roads`             |                      | the roads (as the page has them) and the track       |
| `GET /api/context`           |                      | the track's models seen from above                   |
| `GET /api/drawings`          |                      | strokes drawn over the map                           |
| `GET /api/tile`              | `?l=&x=&y=`          | a satellite tile (JPEG)                              |
| `POST /api/save`             | `{roads, deleted}`   | `{ok, changed, roads}`                               |
| `POST /api/mesh`             | `{road, roads}`      | a road's mesh as the build makes it                  |
| `POST /api/surface`          | `{roads, window}`    | the merged surface there, and its seam problems      |
| `POST /api/fit`              | `{road}`             | a curve fitted to a road's points                    |
| `GET /api/objects`           |                      | the objects placed, `{objects, converted}`           |
| `POST /api/objects`          | `{objects}`          | `{ok, objects}`: checked, written                    |
| `GET /api/objects/catalogue` |                      | the models the page places, with their pictures      |
| `GET /api/trees`             |                      | the trees planted                                    |
| `POST /api/trees`            | `{trees}`            | `{ok, trees}`: checked, written                      |
| `GET /api/bumps`             |                      | the roads' bumps made by hand                        |
| `POST /api/bumps`            | `{bumps}`            | `{ok, bumps}`: checked, written                      |
| `GET /api/layouts`           |                      | each layout's models, in the order a game loads them |
| `POST /api/layouts`          | `{layouts}`          | `{ok, layouts}`: checked, written                    |
| `GET /api/lines/first`       | `?layout=`           | a layout's first racing lines, from its AI files     |
| `GET /api/terrain`           |                      | the terrain as saved: `{exists, doc, why, image}`    |
| `GET /api/terrain/image`     |                      | the picture of the ground round the track (JPEG)     |
| `GET /api/terrain/raster`    | `?file=`             | a raster edit's values (float32, base64)             |
| `POST /api/terrain/layers`   | `{doc?, want?}`      | its grids (16 bit, base64) and heights, worked out   |
| `POST /api/terrain`          | `{doc}`              | `{ok, ...}`: checked, written, its pictures made     |
| `GET /api/wizard`            |                      | the providers, which keys are set, where tracks go   |
| `GET /api/wizard/search`     | `?q=`                | places found by name (OpenStreetMap)                 |
| `GET /api/wizard/tile`       | `?p=&z=&x=&y=`       | a picture provider's tile for its map (JPEG)         |
| `GET /api/wizard/job`        | `?id=`               | a track being made: its step, progress and log       |
| `POST /api/wizard/keys`      | `{name, value}`      | a key kept on this computer (blank: forgotten)       |
| `POST /api/wizard/estimate`  | `{plan}`             | what making it asks of the providers                 |
| `POST /api/wizard/start`     | `{plan}`             | the job, made in the background                      |
| `POST /api/wizard/cancel`    | `{id}`               | the job, stopping                                    |

The types are in [src/api/types.ts](src/api/types.ts). A call that fails says why, and the page shows it.

## The objects

Besides the roads, the editor places the track's objects: each layout's grid, pit boxes, hotlap start, timing
gates, cones and boards, and the light poles and tyre walls of every layout. They are kept in the track's
`tools/reference/objects.json` (the track file's `objects`), which the track's build reads to place them. The format
is in [src/engine/objectsfile.ts](src/engine/objectsfile.ts). A tyre wall is a curve of Bezier pieces,
edited as a road's middle is (nodes, handles, corners): the build lays a stack every `spacing` metres along it,
`rows` deep (each row further to its right). Read from the models, each wall's curve is fitted to its stacks. Marks
are paint on the roads for every layout (a start, a heading, a length, width, colour, solid or dotted), laid by the
build on the road surface.

A track without objects has none placed and no layouts. Edits to a layout's grid, pits... go to every other layout
with the same set too, unless "with the same" is off in the Objects panel.

## The categories

The sidebar splits the work into categories (keys 1 to 9, then 0, - and =): the Overview (everything at once), Roads (shapes, joints,
run-offs), Rumbles, Paint (the lines along the roads and the paint marks), Grid, timing & lines (grid, pits, hotlap, gates,
racing lines, and the grid's, pit boxes' and start lines' paint), TV cameras (no key: the sidebar lists it after Grid,
timing & lines), Light poles, Tyre walls, Cones & boards, Scenery, Buildings, Static objects, and Terrain. In a category
only its own things can be picked on the map, the toolbar offers only its tools, and the inspector on the right holds
its flow; the rest of the map is shown, dimmed or hidden. They are in [src/domain/categories.ts](src/domain/categories.ts).

The grid's and start's paint is a kind of its own (`racepaint`) over the same list as the paint marks (the track file's
`marks`), told apart by their names (`isRacePaint` in [editing/objects.ts](src/editing/objects.ts): `MARK_GRID_`,
`MARK_START_`, `MARK_PIT_<n>`, `MARK_PIT_NO_<n>`); a pick's `i` is the mark's place in that list either way. What is
picked has its nodes, handles and corners drawn again over everything of its pass (`drawPickedOnTop`), so a building
standing on a fence or a paved area hides none of them.

Each kind has a picture: in the kinds' table, in the list of what is placed, and in the drop-downs that choose a
kind or a model. Each is a [Thumb](src/components/Thumb.tsx): the mouse resting on it shows the model big, 512 pixels on
the theme's grey (`<id>.light.png`, `<id>.dark.png`), with its name.

Things are shown by what they are and their number (Road 3, Grid slot 2). Their names are the game's and matter only
to the export: each form keeps them under Export name.

## Laying out along a line

In Grid, timing & lines, "Lay Out Along a Line" puts down a layout's grid slots or pit boxes at once. You set:

- how many, in one line or in rows of 2 or 3 (staggered or not, the first on the left or the right);
- how far apart, or spread to fit the line;
- which way they face (back to the line's start, as a grid behind its pole, or along it);
- a lean, for boxes set at a slant.

Draw the line on the map: click where the first one stands, then the way the rest go. A preview follows the mouse
until you place them. Placing replaces the layout's set, and those of the layouts with the same set.

Their paint is laid out in the same panel (Grid Paint, Pit Box Paint). Each kind
has its own line and settings, and a shape (a box, open at the back, or a front line), its size, line width and
colour. Each box is one mark, its corners mitred. "Paint Round" paints round the layout's own slots or boxes as they
stand. Paint is every layout's: laying it out again replaces what was laid out before (marks named `MARK_GRID_` and
`MARK_PIT_`). "Paint a Start Line Across a Road" paints a line from one edge of the road clicked to the other.

A paint mark is a curve of Bezier pieces, as a tyre wall's (`curve`, two nodes at least, `closed` for a ring); an
older file's marks (`p`, `heading`, `length`) are read as straight ones and saved as curves. `taper_start` and
`taper_end` (metres) narrow a solid line's own ends to a point: the line short of them widened as any other, each end a
triangle of its own (`taperedChain`; an end joined to another mark, or at a seam, stays square). A ring's `fill` paints
its inside too (a ring that runs round an island and back, along a cut, leaves the island out: GEOS makes it valid). The build paints the
roads' edge lines and the marks together. Lines of one paint (colour, style, width, dashes) whose ends meet are
painted as one line, its corners mitred, closed into a ring where they come round to the first
([src/editing/marks.ts](src/editing/marks.ts) `paintChains`; an edge line's points: `edgeLine` in
[src/engine/paint.ts](src/engine/paint.ts)). It widens every line, makes the paint of one colour that
overlaps one shape, and cuts a colour away under a later mark of another colour (GEOS,
[src/engine/geos.ts](src/engine/geos.ts) `geosPaint`). It then cuts each shape in 25 cm cells, so each piece lies on
the road under it. The map draws the marks the same way.

The roads' bumps (Bumps, `U`, in Roads) are metres the surface is raised or lowered by, made by hand: a grid of
their own, 10 cm apart, kept in tiles of 128 points, only those painted
([src/editing/bumps.ts](src/editing/bumps.ts); the track's `source/bumps.json`, `/api/bumps`). A point of a road's
mesh is picked and dragged or typed (it eases to nothing within its reach); the brushes raise, lower or smooth them.
After the floor is merged, the build moves every one of its points by the bumps where it is
([src/engine/bumpsfile.ts](src/engine/bumpsfile.ts) `bumped`, in `buildFloor`). A point gets the same bump in every
mesh it is in, so no seam opens, and the paint, the objects and the racing lines are laid on the bumped floor after.

How worn the track looks is in the objects (`wear: {paint, rubber}`, each `new`, `almost_new`, `used` or `very_used`;
`rubber` only the darkness new rubber marks start at), with the cars' width the AI lines are made for (`ai: {width}`).
The rubber itself is the track's rubber marks (`rubber: [{name, curve, closed, width, wear}]`, each `almost_new`,
`used` or `very_used`). The build makes the pictures ([src/engine/wear.ts](src/engine/wear.ts)): the paint's two
materials (`PaintWhite`, `PaintYellow`, every painting's). The paint is laid by the world's metres (its mesh's UV is the
ground's x and z over `PAINT_METRES`, 4: one picture 4 m square), so a line or mark of any size has the same grain. Its
picture is 4096 pixels (a millimetre a pixel, as the asphalt's scan; at one metre its pits and worn patches came back
every metre, in rows across a wide strip), its grain the roads' own asphalt picture's (`paintGrain`: 4 m of it, its light
evened out, made to tile and ranked 0 to 1; the build logs "the paint's grain"), shading the paint and setting where its
wear lets the road through; its noises (patches, dirt) are so many a metre. DXT5 with mips in AC. The rubber is made by
[src/engine/rubber.ts](src/engine/rubber.ts). Each rubber mark is a band draped along its curve in the paint's model
(`track_lines`), so every layout has it. Its picture is baked once for its whole length (1.5 cm across, 5 cm along a
texel) into pages of up to 4096 x 4096 (`Rubber_1`, `Rubber_2`..., DXT5 with mips in AC). Where the rubber goes comes
from a car driven along the curve: a speed profile from its curvature (turning, braking and driving limits) gives the
braking zones, apexes and corner exits, where the most is laid. The texture is thousands of slides' tyre marks
(braking, through bends, out of them: as many as the tyres work there, most old and light, a few fresh and dark, the
inside tyre's lighter in a bend), faint passes all along, a blotchy dust film, stones and marbles. Where marks
overlap, each point of the road gets a weight for every mark over it, the mark laying the most rubber there taking it
(the first, where they are equal). The weights add up to one, and each mark draws `1 - (1 - a)^w`, so whatever order
the game blends them in, the road shows their blend, never darker than the darkest. A mark drawn nowhere has no
picture. The AI lines ([src/engine/aiclear.ts](src/engine/aiclear.ts)) keep half the cars' width and 0.3 m off the
road's edges. They may use a rumble's low ramps but not its concrete or its back ramp
([src/engine/paint.ts](src/engine/paint.ts) `kerbsToDrive`).

A road's start and end edges turn with their Bezier handle. The node form shows how far an end's edge is off
square; type an angle, or Square to make it follow the road again.

## The scenery

The Scenery category (key 9) places models as they are, for every layout: trees (eucalyptus, young eucalyptus, broad
leaf, palm, bamboo, pines) and fence panels (concrete or steel posts). Buildings (key 0) places the buildings (sheds,
halls, the judges' tower, a garage row, a warehouse, a farm's, houses), and Static objects (key -) the
rest that stands as it is (a marshal's shelter, a chair, a timing table, banners, flagpoles, bins, a gate, a lamp)
and parked cars; a model the catalogue has not is a static object. The start gantry is Grid & timing's. Each kind's
drop-down chooses the model that Place adds, and a placed one's form can change its model. The map draws each one
seen from above, at scale, turned its way. A new fence panel faces the nearest road, so it runs along it.

They are kept in the objects file's `objects`, with every other object: `{name, model, curve, heading, collision,
layouts}`, where `model` is an id from [models/catalogue.json](models/catalogue.json) (a fence's `curve` its panels'
line, the others' one point). The trees are the track file's `trees`. The models and how they are made are in
[models/README.md](models/README.md). The track's build lays them all into the track's models: the trees into
`track_trees`, the rest into `track_objects` (each with its collision), which every layout loads. Only the knockable
cones and boards are a layout's own: each game's build places them from `track/models/places.json`.

## The terrain

The Terrain category (key =) edits the ground the track lies on: the track's `tools/reference/terrain` folder, which
the ground is made from, as the first step of its build. Its `terrain.json` says where the heights come from, the
filters that tell the ground from the tops of trees and roofs among them, and the edits to the ground. The engine
works them out as the track's build does ([src/engine/terrain.ts](src/engine/terrain.ts)), so the page shows what the
build makes, and keeps its previews in its own cache, never the build's.

- **Shown:** a layer over the satellite: the original heights, the filtered (the ground the filters keep, filled
  in), the ground (with the edits), the edits' change (red up, blue down) or what the filters took out. It is lit
  (relief, made taller to read), coloured by height, with contours if asked. The wider picture of the ground round
  the track goes under it. The heights can be shown as points, coloured by why the filters took each out. Under
  the mouse, the inspector gives each layer's height.
- **Filters:** their rules' numbers, and areas drawn on the map that are the ground (or not) whatever the rules
  find. Each change is worked out again a moment after (about 2 s).
- **Edits,** in order, each made over the ground the ones before it left: Flat (at a height, or at its point's
  height and some metres over it, sloped if asked), Raise (by some metres) and Smooth rings, each easing out over
  some metres; and the Brush (raise, lower, smooth, flatten to a height; Alt-click takes the height there). The
  brush paints a raster edit (an `.npz` in the folder) and shows each stroke at once. The engine works the ground
  out again when the stroke ends.
- **Drawing:** click a ring's points; its first point, a double-click or Enter ends it, Esc drops it. Picked, a
  ring is dragged whole or by its points; Shift on a side adds a point, Alt on one takes it out.
- **Saving:** Ctrl+S while the terrain is worked on writes `terrain.json` and the rasters painted. The one before
  goes to the backups. The terrain's pictures and points are made again, and the track's next build starts from
  them.
- **Ground picture:** the objects' `ground.picture` (`photo`, the default, or `generated`) chooses what the games
  show on the ground; `ground.covers`, a picture's path from the track's root, has the generator read that in the
  photo's place (the photo with its shadows and trees painted out, say). Generated, the build ([src/engine/groundpicture.ts](src/engine/groundpicture.ts)) shrinks the
  photo to 4096 px, sorts each pixel into grass, earth or paving (shadows and blue-green canopies are unknown and take
  the nearest known cover), keeps the cover most of each 7 x 7 has (twice), and takes each cover's mean colour in 32 px
  blocks, leaving out dark pixels. It paints each cover in its block colour, blended between blocks, with value noise
  at 0.3, 1.2 and 5 m, and soft borders. Paving is the track's roads and paved areas, so the ground's paving cover is
  painted as earth (in the earth's tones round it). The earth is split into dry dirt and wet mud (`wetness`): the terrain's
  heights on a 256 grid over the picture, each point's hollow how much lower it is than the mean within 15 m (and half
  that within 50 m), in standard deviations, plus value noise at 10 and 3 m for patches; the wettest 35 % is mud, its
  edge eased. The mud is painted darker and browner (`MUD_TONE`). With no terrain the mud is the patches only. The
  result goes to `source/textures/GroundGenerated.jpg` (PNG where there is no JPEG encoder) with a
  `BackgroundGenerated` material copied from the photo's. `GroundGenerated.json` records the photo's SHA-256, the
  terrain's key and the generator's version, so it is made again only when one changes. The editor always draws the
  photo. In AC the material is `ksMultilayer`: the picture times the detail its mask (`GroundGeneratedMask.png`, DXT5:
  red grass, green dry earth, blue paving (none now), alpha mud, from the covers' blended shares) picks, times 2
  (`magicMult`). The material names the mask and details `X.dds` for the track's (or the library's) `X.png`, so the
  build makes them DDS with their mips (a 1.5 m detail drawn from a PNG without mips is noise, and DLAA blurs it away).
  The details tile at their own metres: ksMultilayer lays them by the world's x and z, not the UV (its pixel shader:
  `v7.xz * multR`), so `multR/G/B/A` are how many a metre (`multA` is a float2, written as the prop's second value too);
  the editor's 3D view draws them the same way. `GroundGrass`, `GroundDirt` and `GroundMud.png` are in the editor's
  library, made by `npm run model:ground-details` ([scripts/ground-details.ts](scripts/ground-details.ts)) from CC0
  scans (ambientCG's Grass004, 1.4 m; Poly Haven's red_dirt_mud_01, 1.5 m, and muddy_tracks, 2.25 m): each scan's
  lightness in bands (its grit, stones, clods and hand-wide hollows, each evened to its own spread, so the coarser
  grain lasts in the smaller mipmaps a few metres off) and a little of its tint, grey round 128 (the blue's detail the
  dirt's). Up close the ground has the scan's grain and far off it is the picture's colour. BeamNG's terrain ([src/engine/beamng/terrain.ts](src/engine/beamng/terrain.ts)) takes each point's
  layer from the same mask (its `mud` layer, `MUD`, where the alpha is strongest), the same scans as its layers'
  details (with their `_nm`, OpenGL's as BeamNG's own, `_r`, `_ao` and `_h`, copied into `art/terrains`, each
  `*DetailTexSize` its metres), and a base roughness lower where the mask has mud (150 of 255; 230 dry).
- **Far land:** the terrain's `far` (written by hand in its description, for now; its files made by
  [scripts/far-land.mjs](scripts/far-land.mjs), below) is the land round the track out to
  where it is seen from it, past the editor's map: its hills on the skyline. `heights` lists files of heights as the
  terrain's own are (rows of x, z, lat, lon, elevation), each on a grid of its own, coarser farther out, its points
  left out where a finer file has them; `pictures` lists photos of it, finest first, each with its `area_x_z` (north
  up, west on the left); `area_x_z` is how far it reaches. The build ([src/engine/farland.ts](src/engine/farland.ts))
  takes a point's height from the finest grid with the four points round it. Within the terrain's grid the place's own
  ground is blended in over its last 200 m, so the two meet. The Earth's curve is taken off as seen (0.87 of it, for
  the light's bending): 6.8 m at 10 km. The far ground ([src/engine/trackfloor.ts](src/engine/trackfloor.ts)'s
  `farGround`) goes from the merged floor's edge, on its own points, out to the area. Its points are on rings round
  the map, 20 m apart and then 3 % of how far out they are: 48 000 points out to 16 km. Each face goes on the finest
  picture that holds it: a mesh each (`FAR_GROUND`, `FAR_GROUND_2`), seen only, casting no shadow. Its pictures are
  painted from the photos as the generated ground is, woods a cover of their own (the near ground's trees are
  objects): `source/textures/FarGround.jpg` and `FarGround_2.jpg`, with `FarGround*.json` saying what they were made
  from, and `ksPerPixel` materials copied from the photo's. Things are laid on the far ground within 2 km only.
  What of a paved area is past the window is cut out of it (`FarPaving`, `farOutlines`), on its heights, in the area's own
  material and mesh. In
  BeamNG it is a shape seen, not the terrain, and the level is seen as far as it reaches (`visibleDistance`).
  Its heights and pictures, free of keys (AWS Terrain Tiles, Esri World Imagery), placed through the track's
  `location.json` (turned by its `theta`), run with Electron for its picture decoder and JPEG:

  ```sh
  npx electron scripts/far-land.mjs heights <track> 4020 30 tools/reference/surroundings/far_heights_30m.json --skip 1440 --level <heights.json>
  npx electron scripts/far-land.mjs heights <track> 16500 100 tools/reference/surroundings/far_heights_100m.json --skip 4000 --level <heights.json>
  npx electron scripts/far-land.mjs picture <track> 4096 2 tools/reference/surroundings/far_middle.jpg [--release R]
  npx electron scripts/far-land.mjs picture <track> 16384 8 tools/reference/surroundings/far_outer.jpg [--release R]
  ```

  `--skip` leaves out the points a finer file has; `--level` moves the heights to the track's own survey (a heights
  file of its, over the points both have: the two surveys' zeros differ by a metre or two); `--release` takes Esri's
  imagery as it was (a World Imagery Wayback release), where today's shows the land as it seldom is (a flood).

## The rumbles' grain (AC)

A rumble's picture is stretched along its length, so up close it was coarser than the road beside it. In AC the
rumbles' materials (`KerbRamp`, `KerbConcrete`, `KerbFloor`, `KerbRound`, in each track's `source/materials.json`; `KerbPavers`, in the library) are
`ksMultilayer_fresnel_nm`: its picture and normal map by the UV as before (`detailNMMult` 1), times a grain by the
world's metres (`KerbGrain`, from Poly Haven's painted concrete floor: its lightness only, softer than the ground's,
`scripts/ground-details.ts`; `KerbMask` gives it all to the first detail; `multR` and the `multA` float2 in the kn5's
rest bytes 0.5: one picture two metres). Its reflection (`fresnel*`, `tarmacSpecularMultiplier`) is left at none, as the
rumbles' `ksPerPixel` was. BeamNG's rumbles keep their picture as it was.

The pavers behind a ramp (`ramp_pavers`) are painted by `npm run model:kerb-pavers`,
[scripts/kerb-pavers.ts](scripts/kerb-pavers.ts): 2.4 m of them, their colour and normal map, in the editor's library; with them
`KerbRibs`, the ribbed concrete there may be between the ramp and them (its `ribs`, in metres): the floor rumble's
barred blocks, unpainted.

## Rain on the rumbles (AC)

Custom Shaders Patch puts puddles on the materials and meshes its `[RAIN_FX]` lists, wherever they are level enough;
its map of the heights is too coarse to tell a rumble's top from its bottom, so a rumble listed whole has its puddles on
top. In a track's `extension/ext_config.ini` the rumbles' materials are left out of `PUDDLES_MATERIALS`, and
`PUDDLES_MESHES = ?_DIPS` takes their place: the AC build cuts each floor rumble's dips into a mesh of their own, named
after it with `_DIPS` ([src/engine/kerbdips.ts](src/engine/kerbdips.ts)). The other rumbles have no part that holds
water: it stands on the road at their foot.

## Faces checked as they are made

Each road mesh the engine makes (as the track's build makes it, for the wireframe) is checked for faces that would be
wrong in the game: facing down or on edge, or without area (no normal: the game's normals go wrong round them). The
road's form says what was found, all right or not, and the map shows those faces in red while the road is selected.
The meshes are made whatever the View menu shows. The surface check reports them too, with its seam problems. The
models of [models/](models/) were checked the same way when they were made (the catalogue's `wrong_faces`).

## Which way is north

A track's own axes are AC's: x runs west, y up, z north. Everything made from the track that has a north of its own (a
picture from above, a map, a terrain, BeamNG's level) turns them with [compass.ts](src/engine/compass.ts) and nowhere
else: `enu` gives east, north, up (BeamNG's axes, so its compass and map are the track's), `NorthUp` lays a
picture from above north up and west on the left (its first row the northmost), `bearingOf` reads a track's heading
(from north towards west) as a compass's bearing, and `northOf` and `toTrueNorth` turn the grid's north to the Earth's
for pictures of the real place. So nothing made from the track mirrors or turns anything by itself. The games' own files
keep the games' axes: AC's are the track's (its `map.png` is drawn x across and z down, south up, as AC reads it), and
rFactor 2's are `TRACK_TO_RF2`'s.

## How the engine does its work

- **Its code is handed what it uses**: it does not reach for files, the network or workers itself but is given them
  (a track's folder, a way to fetch, a pool), so the same code runs in the engine window and in Node (the command line,
  the tests, CI).
- **Parts at the same time** ([pool.ts](src/engine/pool.ts)): work that splits into parts that don't depend on each
  other (the floor's merge: faces filled, outlines) runs on a pool of workers, web workers in the engine window and
  worker threads in Node. The pool is not a fixed size: at most one worker per processor, less one for the windows,
  and a part is handed out only when the memory free (less 512 MB kept back) would cover what it needs, estimated from
  its size. Each worker has its own Triangle.
- **Objects as placements, not meshes**: what stands on the map many times over (tyre stacks, trees, poles, cones)
  is one model each and a list of where it stands in the track's data. The copies are made only by the build, into
  its output, never kept as sources. One-off shapes (buildings) stay models.
- **The editor's library under every track's** ([editorlibrary.ts](src/engine/editorlibrary.ts)): the materials,
  pictures, light series and grounds the editor's models use are the editor's (`models/library`), read under a track's
  `source/materials.json`, `source/textures`, `source/lights.json` and `source/surfaces.json` (the track's of the same
  name wins), so any track places any model without copies. Saving leaves out of a track's files what is the editor's.
- **The same libraries as C**: Shewchuk's Triangle (`triangle-wasm`) and GEOS (`geos-wasm`) are built for WebAssembly;
  a grid index, union-find and plain typed arrays do the rest.

## Building for the games

The box in the toolbar builds the track for the games ticked in its dialog: Assetto Corsa, BeamNG.drive and rFactor 2. The
engine makes the track's models again from what is saved, then the AC track from them (only what changed is made
again), and the BeamNG level from the AC track (one map of every layout, each its activities, packed as
`build/dist/<track>_beamng.zip`). Each layout's pictures are renders of the AC build's models (each layout's
`models_<layout>.ini`), drawn with WebGL 2 in the engine window ([trackrender.ts](src/engine/trackrender.ts) places
the cameras, [render.ts](src/engine-window/render.ts) draws: each material's colour picture and AC light values, the
ground's detail layers, cut and blended materials, a sun with shadows, a sky and haze; DDS textures read by
[ddsread.ts](src/engine/ddsread.ts)). Near the camera it grows the grass as CSP's grass does
([rendergrass.ts](src/engine/rendergrass.ts)): on the `GRASS_MESHES` of the track's `extension/ext_config.ini`, off
its `OCCLUDING_MATERIALS` and off ground that is not green, each clump tinted the ground's colour. A layout's picture
is the gantry its lap runs under (a gantry model is one with a `_still` twin; its lap within 20 m of its middle), seen
from the track before it at a driver's height, all its width in view; a layout whose lap runs under none is seen
whole, from above at 45 degrees across its length. The AC track gets it as `ui/<layout>/preview.png` (355 by 200)
with `outline.png` drawn from its AI line ([layoutmap.ts](src/engine/layoutmap.ts),
[mappreview.ts](src/engine-window/mappreview.ts)), before it is installed or packed; the BeamNG level as its spawns',
races' and time trials' pictures (800 by 450; where nothing can render, no GPU, a map of the start instead). The
level's spawns are the layouts in the track file's `beamng.spawns` (every layout where it has none). What vehicles hit
in the level is not the floor as it is drawn but the same surface made coarse, on its own points (none more than 2 mm
off on the roads and kerbs, 1 cm on the rest of the ground; the edges where materials meet kept), cut in shapes of at
most 16 384 triangles that are not drawn ([collision.ts](src/engine/beamng/collision.ts)), as BeamNG's own tracks are:
given the floor's millions of triangles in one shape, BeamNG took a minute working its collision out as the level
loaded. Assetto Corsa's is packed as the project's `release.ps1` does (`build/dist/<track>_ac.7z` with 7-Zip, else a
`.zip`). It can install the AC track in the game too (`AC_TRACKS` names its tracks folder, else it is looked for in
Steam's libraries), put the BeamNG level in BeamNG's mods (`BEAMNG_MODS`, else BeamNG's own user folder), copy the
rFactor 2 location into rFactor 2's `ModDev/Locations` (`RF2_FOLDER`, else Steam's libraries), or make every step
again. A track is built only with every layout whole (its racing lines, grid, pits, timing and hotlap start). rFactor
2 is built only where its ModMgr is found (`Bin64/ModMgr.exe` in `RF2_FOLDER`, else in rFactor 2 in Steam's libraries:
`Builder.modMgr`); elsewhere the dialog greys it out with why, and the engine and the command line refuse it.

Each layout's TV cameras (the track file's `cameras`, [editing/cameras.ts](src/editing/cameras.ts)) film its fast line,
each from its `from` (metres along it) to the next one's. AC gets them as `<layout>/data/cameras.ini`
([accameras.ts](src/engine/accameras.ts): IN_POINT and OUT_POINT fractions of the AI line's lap, a stretch over its start
two sections, the zoom keeping the car about 9 m across); rFactor 2 as `<layout>.cam`, a TrackingCam each with
activation points every 20 m along its stretch ([rf2/cameras.ts](src/engine/rf2/cameras.ts)); BeamNG as a
CameraBookmark each and BeamNGTrigger boxes every 12 m along its stretch that switch to it, in each layout's race
prefab ([beamng/cameras.ts](src/engine/beamng/cameras.ts), from the AC build's cameras.ini). **Place** in the editor
([cameraplace.ts](src/engine/cameraplace.ts)) reads the layout's last AC build: its models' triangles in a BVH
([bvh.ts](src/engine/bvh.ts)) to cast rays at, and its AI line. Places are tried off the roads round the lap, beside
the grid's front, on the grandstands' top steps and where the cameras kept (`locked`) stand; each is scored on every
2 m of the lap it sees whole (a car's body, its sides, a driver's head), by distance, from in front or behind and from
how high; the lap is then cut between them as a Viterbi path (a cut costing as much as 4 samples), runs under 24 m
given to a neighbour, each named after the corners it shows. A track whose cameras were written by hand as `cameras.ini`
files in its `source/track` reads them in once with `npm run cameras:from-ini -- <track folder>` (those named Race control
and Grandstand kept where they are; `--keep` names others, `--dry` writes nothing).

The rFactor 2 location ([src/engine/rf2](src/engine/rf2), `build/rf2/Locations/<venue>`) is made from the track's
models, never another game's build: each model's meshes as GMTs in rFactor's axes (x, y, -z), their textures as DDS,
the shared ones in `Assets/GMT` and `Assets/Maps`. Each layout has its own folder with its SCN, GDB, AIW (from its
racing lines, grid, pits and timing gates), WET and timing beams (`xfinish`, `xsector1`, `xsector2`, `xpitin`,
`xpitout`); the track's lamps are lit at night, as in AC. Its cones and boards are a GMT each, about its own place (its pivot), each layout's SCN placing its own
as moveable instances ([objects.ts](src/engine/rf2/objects.ts)). Its pictures are drawn in the engine window
([rf2pictures.ts](src/engine-window/rf2pictures.ts), the files named and written by
[pictures.ts](src/engine/rf2/pictures.ts)), as ModDev's samples have them: `<layout>icon.tga` (102 x 87),
`<layout>Thmb.tga` (190 x 128), `<layout>SMicon.dds`, `swheel_trackmap.dds`, `<layout>_loading.jpg` (1920 x 1080, a
render from its start under its data and map; without it the game loads on black), and the venue's
`<venue>Icon.dds` (its roads drawn once, over a render of the whole track), named by every GDB's `VenueIcon`.
Where there is no canvas, no pictures are drawn. A working start gantry's lamps (its `KS_START_LIGHT_<n>` meshes) are a GMT of their own, its
instance the `StartLight` the game lights the start with, as LochDrummond's ([startlights.ts](src/engine/rf2/startlights.ts)): each lamp its own
material of two frames (`startlamp00.dds` off, `startlamp01.dds` on) that the start steps through, each lamp lit in turn, then all out; the
GDB's `NumStartingLights` the lamps and one. The gantry's flag lamp (`GANTRY_FLAG`, which AC's script shows once the race starts) is left out: it
stands where the start lamps are and, with no script to hide it, would cover them. A layout under no working gantry keeps the game's own lights. Not made yet:
packing (a MAS, an rFCMP).

What is known of rFactor 2's files: the GMT's layout, worked out from ModDev's samples, is at the top of
[gmt.ts](src/engine/rf2/gmt.ts). The timing beams are a must (a track without them does not load). Packing can be
scripted with ModMgr's command line (`Support/CLI.txt`: `-m<file.mas> files` makes a MAS, `-z1-9` zlib, `-x` takes one
apart, `-i` installs a mod); the game then wants an rFCMP. Two whole tracks to learn from, every file loose and written
by Studio 397's own tools: `ModDev/Locations/Joesville` and `ModDev/Locations/LochDrummond`; the tools' help is
`Support/Tools/ModMaker.chm`.

A track can keep any picture a build draws ([keptpictures.ts](src/engine/keptpictures.ts)): the build dialog's
**Pictures…** shows each game's (AC's `ui/`, BeamNG's level preview, quick race and mission pictures, rFactor 2's icons,
thumbnails, wheel maps and loading screens; TGAs and DDSs shown as PNGs), and keeps the ones picked in the track's
`source/pictures/<game>/`, each at its path in that game's build (AC: the track's folder; BeamNG: `build/beamng`;
rFactor 2: the location's folder). Every build lays the kept ones over what it drew (rFactor 2's through its own
writer, so ModDev gets them too) until they are dropped. BeamNG's level preview is the AC build's `preview.png` of its
layout, so a kept AC preview is BeamNG's too. A track's brand is `source/track/ui/logo.png` (wide) and `icon.png`
(square): AC gets the logo as the track's `ui/logo.png` (source/track's, copied) and each layout's `ui/<layout>/logo.png`
where the layout has none of its own (Content Manager's and the loading screens'), rFactor 2's loading screens show it
where the samples have their logo (the track's name under it), and the venue's icon has the icon in its corner.

While it builds, the dialog shows how far it is: one bar for all of it, each stage weighed by what it took the last
time (kept in `build/cache/editor_build.json`), and the time it may still take; every stage; what it is doing now,
its last line and how long ago it said it; and 7-Zip's percentage while it packs. The build goes on in the engine
with the dialog closed (a note at the top says so), can be stopped, and does not begin while another build holds the
build's lock (`build/build.lock`, which the editor takes round all it does).

The marker boards' faces are drawn by the build (in every game): each board's text (its form's Text, else what its name says:
`BOARD_PIT_2` says PIT) on a card of its own, as large as fits it (a `|` breaks a line), the cards on one sheet
(`BoardCards.png`), each board's back a blank card.

### From the command line (CI)

A saved track is built with no window shown, its log printed as it goes, the exit code its end's (0 built, 1 failed
or stopped, 2 wrong arguments):

```sh
npm run build-track -- --project <folder> [--games ac,beamng,rf2] [--install] [--install-beamng] [--install-rf2] [--no-pack] [--all]
```

It is the desktop app's engine (`desktop/main.mjs --build`, `desktop/buildcli.mjs`), so it builds just as the dialog
does: by default for AC, packed. `--install` and the others are the dialog's ticks; `--all` makes every step again.
Different tracks build at the same time, each with all its own in its own track's `build/`; a second build of the same track is refused before it touches anything.
On Linux it needs a display: `xvfb-run npm run build-track -- ...` (and `--no-sandbox` where it runs as root).

A track's own CI needs no checkout of the editor: the release's zip (`top-race-editor-<version>-win-x64.zip`, on a
Windows runner) is the app, the same build in it. Unzipped, its program takes the same arguments after `--build`; its
log is its output, its exit code the build's. Run it from bash (on GitHub's Windows runners, `shell: bash`): bash
waits for it. PowerShell does not wait for a windowed program (Electron's is one), not even with its output sent to a
file, so there it would go on at once with the build still running and no exit code; it waits only when the output is
piped (`| Out-Host`) or with `Start-Process -Wait -NoNewWindow -PassThru`.

```sh
"top-race-editor/Top Race Editor.exe" --build --project . --games ac,beamng,rf2
```

AC's track is packed with 7-Zip (on GitHub's Windows runners already).

## A new track

The wizard (the globe in the toolbar, or `/wizard.html`) makes a new track's folder. You pick:

- **its place:** find it by name (OpenStreetMap), or click the map; the click is the track's origin (0, 0), x running
  west and z north from it;
- **the area round it:** metres across and deep;
- **where its picture comes from:** Esri World Imagery (no key), Mapbox or Google; and how many metres a pixel;
- **where its heights come from:** AWS Terrain Tiles (no key), Mapbox Terrain or Google Elevation; and how far
  apart;
- **whether to take OpenStreetMap's buildings** (their roofs are not the ground);
- **its name, its folder** (next to the track open, or in the user's documents with none open, unless a whole path) and how wide the editor's map picture
  is.

Keys are kept on this computer (the editor's own `build/editor/keys.json`; installed, `%APPDATA%/top-race-editor`; or
`TOP_RACE_KEYS`), never in a project, and the page never gets them back. Before making it, the wizard says how many
tiles and requests it will take. Making it fetches the picture and the heights, then the engine makes its terrain
(`terrain.json` and its layers) in the new folder. It ends with **Open It**, and the command that opens
it later: `npm run desktop -- --project <folder>` (or open its folder from the track menu).

A track the wizard made names the tools of the project the editor had open (its `track.json`'s `tools`; none open: none). Its terrain
opens in the Terrain category; its roads start empty.
