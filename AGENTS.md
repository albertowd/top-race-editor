# Top Race Editor: guide for AI agents

A dense map of everything the editor does, where it keeps it, and the rules that trip people up. Read it before
helping someone use the editor, editing a track's files by hand, or changing the editor's code. The user guide is
[README.md](README.md); how it is built, tested and released is [DEVELOPMENT.md](DEVELOPMENT.md); the track's data
format is [TRACK_FORMAT.md](TRACK_FORMAT.md).

## What it is

- A Windows desktop app (Electron, React, TypeScript) for race tracks of any kind: draw the track from above over
  its satellite picture, place everything round it, and build it for **Assetto Corsa** (AC), **BeamNG.drive** and
  **rFactor 2** (rF2) from the same data.
- The editor's engine _is_ the track's build: what the editor shows is what the games get. There is no other build
  pipeline.
- One track is open at a time; each track is a folder (a "project"). The editor belongs to no track: the first time
  it opens the new-track wizard. Real tracks made with it: the Techspeed Velopark (`../techspeed-velopark`) and
  Tarumã (`../techspeed-taruma`).
- Version history: [CHANGELOG.md](CHANGELOG.md). Releases are GitHub releases of `albertowd/top-race-editor`
  (installer `.exe` and a `.zip` of the app).

## A track's folder

Coordinates: metres, y up, x west, z north, origin the point picked when the track was made. Headings are radians
from +z toward +x. Curves everywhere (roads, lines, walls, marks) are Bezier nodes `{p: [x, z], in, out}` with
handles relative to the node.

| File                                           | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Written by       |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `tools/reference/track.json`                   | the one file of what the editor edits: settings, `roads` (curves, widths, joints, branches, run-offs, lines, rumbles, material, build order), `objects` (every placed object; each layout's grid, pits, hotlap start, timing gates, safety car start, racing lines, TV cameras; paint marks; rubber; paved areas; `wear`, `ai.width`, `surface` roughness, `ground.picture`, `place`), `layouts` (each layout's model list), `trees`, `drawings`, `beamng.spawns`. An older track may still name `roads.json` / `objects.json` there by path | editor           |
| `tools/reference/terrain/`                     | `terrain.json` (heights' sources, filters, edits) and raster edits (`.npz`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | editor           |
| `source/bumps.json`                            | hand-made bumps on the road surface                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | editor           |
| `source/materials.json`                        | material library (textures, alpha, glow, surface, per-game `targets`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | by hand / tools  |
| `source/lights.json`                           | light series, free-standing lights, screens (start boards, timing TVs, fuel prices)                                                                                                                                                                                                                                                                                                                                                                                                                                                          | by hand          |
| `source/surfaces.json`                         | what each ground kind is to drive on, per game                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | by hand          |
| `source/models/*.glb`, `source/textures/*.png` | hand-made models, textures                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | by hand          |
| `source/map/`                                  | the satellite picture and heights                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | new-track wizard |
| `source/pictures/<game>/`                      | pictures a build drew that the track keeps (Build dialog, **Pictures…**): laid over what every build draws                                                                                                                                                                                                                                                                                                                                                                                                                                   | editor           |
| `source/track/ui/logo.png`, `icon.png`         | the track's logo (AC, Content Manager, rF2 loading screens) and icon (rF2 venue icon)                                                                                                                                                                                                                                                                                                                                                                                                                                                        | by hand          |
| `track/`                                       | made by the build (`track/models` not committed)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | build            |
| `build/`                                       | each game's output, `build/dist/*` archives, `build/cache`, `build/build.lock`                                                                                                                                                                                                                                                                                                                                                                                                                                                               | build            |

Saving keeps the previous file in the track's backups. Every JSON file has a `version`.

## The window

- **Toolbar**: Select, Add Node, New Road, Measure, Place; Undo/Redo; Layers (what the map shows); Build for the
  games; New Track (globe); Help (`?`); Save. The track's name (top left) opens another track.
- **Categories** (sidebar, keys `1`–`9`, `0`, `-`, `=`): Overview, Roads, Rumbles, Paint, Grid timing & lines,
  TV cameras (no key), Light poles, Tyre walls, Cones & boards, Scenery, Buildings, Static objects, Terrain. Only the
  category's own things can be picked; the rest is shown, dimmed or hidden. `\` hides the sidebar. What is picked
  has its nodes and handles drawn over everything (a building over a fence or a paved area hides none of them).
- **Map**: wheel zooms, drag empty map / right or middle drag / `Space`+drag pans. The status bar shows the
  cursor's position and distance along a road.
- **Inspector** (right): what is picked, its form, and the category's tools.

## Features by category

### Roads (also paved areas)

- Drag nodes (white squares; snap to other roads' ends and edges, `Ctrl` to not), handles (blue dots; `Alt` for a
  sharp corner), widths (`L`/`R` diamonds; `Shift` for both sides).
- `A` + click or double-click adds a node (past an end extends the road); `N`, clicks, `Enter` makes a new road;
  `J` joins an end to the nearest other road's end; `S` smooths a node or the whole road; `Delete` / `Shift+Delete`.
- Road form: length, material, texture direction, joints, branches (`Joins` / `Leaves`), run-offs (along a road or
  a side, from–to, ease), build **Order** (a road built earlier lies over later ones; later ones are cut away where
  they run under it), its mesh. Node form: position, handles, widths, end edge angle (or Square), joint.
- Draft roads with few nodes; a link road runs _into_ the road it meets and the join plus build order cut it.
- **Bumps** (`U`): hand-made bumps in millimetres on a 10 cm grid: drag or type a mesh point, or Raise / Lower /
  Smooth brushes; red up, blue down; **Clear All Bumps**. Applied to the merged floor in every game, so paint,
  rumbles, objects and racing lines follow.
- **Surface roughness** (in Roads' inspector): None, Light, Medium, Heavy or its own millimetres of long waves
  (8–20 m), bumps (1.5–4 m), ripple, and bends lower on their inside; **New Pattern** reseeds it. Optional per-place
  roughness map. Eases out 1 m past the roads; where roads meet, one road's roughness blends into the other's.
- **Banking** (road form): points along the road `[s, degrees]` (the road's `banks`; + lower on its left), eased between; its high edge stays at the
  ground's height, the ground beside its low edge eases down over 6 m; a road without any goes with a banked one beside it.
- **Level with the rumbles beside it** (road form, the road's `rumble_level`): a path behind another road's kerb (concrete) raised by
  how far those rumbles' backs stand over it, all its width, easing back over 2 m past their ends; never lowered; its own rumbles go
  up with it; the ground eases down from its edge as from any road's (src/engine/rumblelevel.ts, in the build's and the map's merge).
- **Check Surface** (`C`): builds the ground in view as the build will and rings seam problems in red. Road meshes
  are checked for wrong faces (down-facing, edge-on, no area), shown red when the road is picked.
- **Paved areas**: polygons with their own material (car parks, lanes); **Parking bays** paints a row of bays along
  the longest edge.

### Rumbles and paint

- Per road: rumbles (kind, width, colour; ramp, concrete, round, floor) and lines along it (side, from/to, colour,
  width, dashes). Drag along the road; drag the orange end triangle to move an end.
- **Paint Marks**: free paint as curves (lines across or beside a road, strips, pit lane lines). **Place** and drag
  start to end; nodes snap to other marks' ends; a solid mark's **Pointed ends** (`taper_start`, `taper_end`, metres)
  narrow its start or end to a point, an end joined to another mark staying square. The grid's, pit boxes' and start
  lines' marks (named `MARK_GRID_`, `MARK_PIT_<n>`, `MARK_PIT_NO_<n>`, `MARK_START_`) are not here but in Grid, timing &
  lines.
- Paint of one kind whose ends meet is painted as one line with mitred corners, closed into rings; overlaps are
  painted once; ends within 10 cm merge.
- **Wear**: New, Almost new, Used, Very used for all the paint.
- **Rubber**: rubber marks are curves with width and darkness; the build lays most in braking zones, apexes and
  exits. **Lay Rubber Along the Racing Lines** copies a layout's fast and pit lines in as rubber. Rubber belongs to
  the track, not a layout; overlaps never get darker than the darkest mark.

### Grid, timing & lines (per layout)

- Pick the layout at the top. Layouts can be added (copied from one), renamed and removed; their model lists are
  kept with them. **with the same** applies an edit to every layout with the same set; **Copy from another layout**.
- Grid slots, pit boxes, hotlap start, timing gates (two posts), **Safety car start** (rF2 only, optional).
- **Lay Out Along a Line**: count, rows of 1–3 (staggered, first on left/right), spacing or spread, facing, lean; the
  grid and pit boxes, or their paint (**Grid Paint**, **Pit Box Paint**: every layout's, a box's shape, size, line and
  colour). **Paint Round** paints round a layout's grid slots or pit boxes; **Number each** (off by default) paints
  their numbers in front, **Only Number** adds them to boxes there already (a mark with `number` and `size`).
- **Grid & start paint**: those marks, picked and moved as paint marks are; **Paint a Start Line Across a Road**;
  **Start lines**: chequered or solid along the start gate, every layout.
- **Racing lines**: the fast line (closed) and the pit lane (forks off and merges into the fast line at two
  diamonds, `leaves`/`joins` in metres along the fast line). **Line from roads**: click the lap's roads in order,
  and a fast line is fitted within the road less half the cars' width.
- **Place** (`place`: `latitude`, `longitude` in degrees, `utc_offset` in hours; the inspector with nothing picked;
  [src/engine/earthplace.ts](src/engine/earthplace.ts)). Each unset: location.json's `origin_latlon`, the offset
  `round(longitude / 15)`.
  - BeamNG: its TimeOfDay's `latitude`/`longitude` (celestial.lua's sun, moon and stars; unset there: Switzerland).
    BeamNG drops a level's `utcOffset` and guesses the zone (with Australia's summer time south of 30°), so board.lua
    sets it from board.json's `sky.utcOffset`. BeamNG lights a level's lights all at once at sunset; where lights.json
    has `night.lights`, the lights have no `nightLight` and board.lua fades them in by the sun's height, as AC's config
    does (board.json's `sky.night`).
  - AC: the layouts' `geotags`, signed degrees (Content Manager hands CSP the sky's place and time zone from them). The
    sun is turned to the track's north by each layout's `data/lighting.ini` (`SUN_HEADING_ANGLE=180`: CSP takes north
    as -z where it is 0), written where `source/track` gives none.
- **Cars' width** (`ai.width`, 1.4 m default): AI lines keep half of it plus 0.3 m off road edges, may use a
  rumble's low ramp, never concrete or a rumble's back.
- **TV cameras** (their own category; `cameras`: `x`, `z`, `height` over the ground, `from` metres along the fast line, optional `fov`
  [narrow, wide] and `locked`): each films the fast line from its `from` to the next one's. **Round the lap** puts them round
  the lap from the layout's last AC build (rays cast through its models: each where it sees its stretch whole, near
  and from in front, few cuts), keeping the `locked` ones; a minute or so a layout. Drag a camera, or its diamond on
  the fast line to move where its stretch starts.
- A track builds only when every layout is whole: fast line, pit line, grid, pits, timing gates, hotlap start.

### Objects (Light poles, Tyre walls, Cones & boards, Scenery, Buildings, Static objects)

- **Place** (`O`), choose a model by its picture, click to drop; it faces like the last one or along the nearest
  road. Drag to move, drag the white handle to turn; `Shift` moves or turns all of that kind in the layout.
- The mouse resting on a model's or a kind's thumb shows it big (`src/components/Thumb.tsx`), on the window's theme's grey.
- Form: position, heading, scale, model, collision (none, box, wall along it, knocked about), layouts it is in.
  **Find one in the list** searches by name.
- Tyre walls: `tyres` (how many high, 1 to 10; none: 3), `protector` (`{side: left|right|both, colour: white|black|yellow|blue, tyres}`;
  sides as seen going along the curve; its `tyres`: so many high only, along the wall's foot; none: all, over the top).
- A tyre wall of several colours or heights is one curve: a node's `model` (a tyre stack's) and `tyres` are what its stacks are from that node on,
  till the next node that says (none: as before it; the wall's own from its first node; an open wall's last node says nothing). The build lays it
  as one object, each model's parts meshes of their own ([src/engine/laying.ts](src/engine/laying.ts): `wallRuns`, `layObject`'s `others`); a
  protector over heights that differ is as high as the lowest only. The form's **From here** rows, with a node picked.
- Loose tyres: model `tyre`, `collision: dynamic`; `tyres`: how many on one another, each its own physics object.
- Curved objects (tyre walls, fences, a building whose catalogue `fits` has `bend`, as `grandstand_steps`; a bent model is longer (x) than deep (z), its
  front the right-hand side going along): nodes and handles like a road; **Copies** with spacing,
  rows, and **Fit** (upright copies along it, or bent along it).
- **Marker boards**: their **Text** is drawn on the card (`|` for a second line); empty uses the name
  (`BOARD_PIT` says PIT).
- **Light poles**: while they are worked on the map is at night, the ground lit as the lamps in the layout light it (View, Night, in Light poles:
  off). Lit at night or not; reset to their series' strength, reach and colour.
- Cones and boards are a layout's own and knockable; everything else is for every layout. The start gantry is in
  Grid timing & lines.
- Models come from the editor's catalogue ([models/catalogue.json](models/catalogue.json)), for any track, named for
  what they are; trees live in `track.json`'s `trees`. Their materials, pictures, light series and grounds are the
  editor's library ([models/library](models/library)), read under the track's `source/materials.json`, `textures/`,
  `lights.json` and `surfaces.json`: the track's of the same name wins, and a track keeps only its own. A picture in
  the track's `source/textures/models/` replaces an editor's model's own picture of that name (a brand on a banner).
- The games draw a face from its front only; the editor's renders and pictures draw both sides, and hide a hole. A
  model has no face whose back can be seen from outside it ([src/engine/closed.ts](src/engine/closed.ts), run by the
  model scripts as they write, and by `npm run model:close` on a model with no script). To look for holes in a built
  track, render it with a shot's `backs` ([src/engine/trackrender.ts](src/engine/trackrender.ts)): every face seen from
  behind is magenta.

### Terrain

- **Shown**: original heights, filtered ground, ground with edits, the edits, or what the filters removed; relief,
  height colours, contours, points.
- **Change map** (on unless unticked): the picked brushed edit over the roads at its own cell, up orange, down blue, contour
  lines with their heights (step by itself, or 1 cm to 1 m); with layer Edits and no brushed edit picked, the lines of all
  the edits.
- **Filters**: rules to tell ground from tree and roof tops, plus areas that are or are not ground.
- **Edits** in order: Flat, Raise, Smooth areas, and the **Brush** (raise, lower, smooth, flatten; `Alt`-click picks
  the height). **Save terrain** (`Ctrl+S` in Terrain).
- **Ground picture**: _The photo_ or _Generated from it_ (rebuilt from the photo's covers, so none of its pixels
  ship; use it when the photo's licence forbids passing it on). Grass and bare earth only (the roads and paved areas are
  the paving; what the photo shows paved elsewhere is earth): dry dirt, and wet mud in the terrain's hollows (the
  mask's alpha; BeamNG's `mud` layer from it). Up close: scans of real grass, dirt and mud (CC0, the editor's library,
  `npm run model:ground-details`) in both games; in AC named `.dds` so the build gives them mips.
- **Far land** (the terrain's `far`, by hand in its description): heights and photos of the land round the track out
  to where it is seen, laid as the far ground past the map, its pictures painted from the photos (none of their pixels
  ship). See DEVELOPMENT.md's terrain.

## Building for the games

**Build for the games** saves, makes the track's models, then each ticked game's track. Only what changed is made
again; **Make every step again** forces all. It runs in the background, shows stages, time left and a log, and can
be cancelled.

- **Assetto Corsa**: every layout as `.kn5` models and `models_<layout>.ini`, AI files from the racing lines, pit
  boxes, TV cameras for replays (`<layout>/data/cameras.ini`), Custom Shaders Patch config (lights, night materials, scripted screens, grass), previews and outlines.
  Options: install in AC (`AC_TRACKS` or found in Steam), pack `build/dist/<track>_ac.7z`.
- **BeamNG.drive**: one level with every layout's races and time trials, spawns (`beamng.spawns`), coarse collision,
  lights, TV cameras (bookmarks, switched to by trigger boxes along each one's stretch, in the races' prefabs); `build/dist/<track>_beamng.zip`. Option: install in mods (`BEAMNG_MODS`).
- **rFactor 2**: a location for ModDev with each layout's SCN, GDB, AIW, timing beams, moveable cones and boards,
  start lights, screens as still pictures, icons, maps and loading screens, trackside cameras (`<layout>.cam`). Option: copy to
  `ModDev/Locations` (`RF2_FOLDER`). Not packed as MAS/rFCMP yet. Built only where rFactor 2's ModMgr is found
  (`Bin64/ModMgr.exe` in `RF2_FOLDER` or in rFactor 2 in Steam's libraries); elsewhere the dialog greys it out and
  the engine and command line refuse it, so a track's CI can't build rF2 on a machine without rFactor 2.
- Layout pictures are rendered from the built track (from its start gantry, else from above). **Pictures…** in the
  Build dialog keeps the ones liked in `source/pictures/<game>/`: every build lays them over what it draws until they
  are dropped.
- Close the game before installing; the build refuses while it runs.

Command line, no window (0 built, 1 failed, 2 bad arguments):

```sh
npm run build-track -- --project <folder> [--games ac,beamng,rf2] [--install] [--install-beamng] [--install-rf2] [--no-pack] [--all]
"Top Race Editor.exe" --build --project <folder> --games ac,beamng,rf2   # the released app; run it from bash, PowerShell does not wait
```

Different tracks build at the same time (all a build makes is in its own track's `build/`); a second build of the same track is
refused.

A track's own CI downloads the editor's release zip (its workflow's `EDITOR_VERSION`) and runs that.

## Making a new track

**New Track** wizard: place (search or click; becomes the origin), area in metres, picture source (Esri free,
Mapbox, Google) and sharpness, heights source (AWS Terrain Tiles free, Mapbox, Google) and spacing, optional
OpenStreetMap buildings, name and folder. It estimates requests first. API keys are only for the map pictures and
heights, kept on this computer (the editor's `build/editor/keys.json`; installed, `%APPDATA%/top-race-editor`; or `TOP_RACE_KEYS`), never in a track. The new
track has terrain and no roads.

## Lights, screens and materials (hand-edited data)

- `materials.json`: `glow`, `glow_strength`, `night_only` make a material glow (AC writes a night
  `MATERIAL_ADJUSTMENT`; the glow covers the material's whole texture, so put only what should light on its own
  material). `targets.ac.night` sets AC values by night and by day. `covers_grass` keeps grass off.
- `lights.json` `night`: `{"lights": [18, 12], "materials": [12, 2]}`: the sun's height in degrees the lamps and lamp glasses start
  to come on at and are all on at, and the same for the materials' night response (AC; left out: all at once at 2).
- AC's `[RAIN_FX]` in `source/track/extension/ext_config.ini`: rumbles' materials kept out of `PUDDLES_MATERIALS` (CSP puts a
  listed rumble's puddles on its top); `PUDDLES_MESHES = ?_DIPS` for floor rumbles' dips, which the AC build makes a mesh of
  their own (`<rumble>_DIPS`).
- `lights.json` screens' `shows`: `start_board`, `session_times`, `hotlap_times`, `prices` (with `data`). AC draws
  them with scripts in [models/scripts](models/scripts); rF2 gets still pictures; BeamNG its own board.

## Keys

`1`–`9` `0` `-` `=` categories · `\` sidebar · `A` add node · `N` new road · `J` join · `S` smooth · `O` place ·
`M` measure · `U` bumps · `C` check surface · `Delete` / `Shift+Delete` · `Esc` select · `Ctrl+Z` / `Ctrl+Y` /
`Ctrl+S` · `?` all keys.

## Troubleshooting

- "… is running: close it before installing": close the game (Content Manager can stay open).
- "rFactor 2's ModMgr is not found": rFactor 2 isn't installed where the editor looks; set `RF2_FOLDER` to its folder.
- Build stops with a layout not whole: the message names what is missing; add it in Grid timing & lines.
- Looks right in the editor, wrong in a game: build with **Make every step again**.
- AC: a pit lane must run the same way as the lap. A pit lane that rejoins behind where it leaves gets no
  `pit_lane.ai`, so AC's AI won't pit there.
- Two copies of the app on the same track overwrite each other's saves.

## Working on the editor's code

- Layout: `src/domain` (types), `src/geometry` and `src/editing` (pure, tested), `src/store` (zustand + immer),
  `src/canvas` (map), `src/components` (UI), `src/engine` (track files, geometry, terrain, builds; `engine/rf2`,
  `engine/beamng`), `src/engine-window`, `src/wizard`, `desktop/` (Electron), `models/` (catalogue, library, scripts).
- The page talks to the engine window over a small HTTP-like API ([src/engine/api.ts](src/engine/api.ts), table in
  DEVELOPMENT.md).
- Checks: `npm run check` (types, Biome at 160 columns, Vitest). On Windows run Vitest from an upper-case `D:\`
  path or every suite fails. Tests that need the Velopark (`TOP_RACE_VELOPARK_DIR`, else `../techspeed-velopark`) or
  rF2's ModDev skip when those are absent.
- Only a tag builds: a push to `main`, another branch or a pull request isn't built.
- UI text and docs speak of race tracks in general, not one kind of vehicle.

## Releases

A release follows the release rules in [DEVELOPMENT.md](DEVELOPMENT.md#packaging-and-releases) and is made by pushing
a `v<version>` tag; the workflow checks, packages and publishes. Before tagging, all three must hold:

1. **The changelog is consolidated:** one section for the version being released, headed with that version, holding
   only finished work. Each line short and plain for the editor's users, within 160 columns, not technical.
2. **Every picture is up to date:** rendered (or taken) again from the release and looked at.
3. **Every document is revised** against the release, and anything stale fixed.

Don't create or push a tag unless the user asks.
