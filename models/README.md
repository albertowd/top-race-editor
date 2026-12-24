# Models

Every thing the editor places and the track's build lays (its objects, its trees, its buildings) is a model here:
one glTF binary (`.glb`) each, `<id>.glb`, listed in the one catalogue, [catalogue.json](catalogue.json). The page
reads the catalogue for its model choices; the build lays each object and plants each tree with its model's file and
what the catalogue says of it. Nothing of the catalogue is read from the track's folder.

The models belong to no track: any track may place any of them. What they need besides their files (their materials,
pictures, light series and grounds) is the editor's own library, [library](library): `materials.json`, `textures/`,
`lights.json` and `surfaces.json`. It lies under every track's `source` files of the same names
([src/engine/editorlibrary.ts](../src/engine/editorlibrary.ts)): what a track lacks is the editor's, and the track's
own of the same name wins (its look of it: its brand on the banners, say). A track keeps only its own; what it saves
the same as the editor's is left out of its files.

Every model:

- stands at the origin with its foot on the ground (y 0; trunks and posts go a little into the ground, as built);
- has its front looking along +z, with y up;
- is in metres.

A placed thing's `heading` (radians from +z towards +x) turns the model about y.

## The catalogue

`catalogue.json` is `{ "about": ..., "models": [...] }`, the models in the order the page lists them (each kind's
first is the one a new one of it is). Each model:

| Field         | What                                                                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | its name: what a track's objects and trees say they are                                                                                                                                             |
| `file`        | its `.glb`, here: `<id>.glb`                                                                                                                                                                        |
| `kind`        | what the page places it as: `cones`, `boards`, `poles`, `tyres`, `trees`, `fences`, `sheds` (buildings), `statics` (the rest standing as it is), `gantries`, `karts`                                |
| `label`       | its name on the page                                                                                                                                                                                |
| `description` | what it is, at more length (where said)                                                                                                                                                             |
| `materials`   | where its materials are, so how it is read (below)                                                                                                                                                  |
| `size`        | metres across (x), high (y), deep (z)                                                                                                                                                               |
| `top`         | metres across its picture from above, the origin in its middle (written by `npm run pictures`)                                                                                                      |
| `triangles`   | its faces, its hull's not counted                                                                                                                                                                   |
| `fits`        | how it may be placed: `place` (one where clicked), `bend` (panels along a curve)                                                                                                                    |
| `collision`   | the collisions it may have, its default first: `none`, `static`, `dynamic` (knocked about), `wall`, `model` (its own meshes')                                                                       |
| `hull`        | its part the games' collisions are of, unseen (`hull`)                                                                                                                                              |
| `solids`      | its solid parts, each a box `[[low x, y, z], [high x, y, z]]` in its own frame: what a `static` one collides as, where a box round all of it would close its ways through (a pit building's stalls) |
| `lights`      | its lamps: each `{ series, at, facing }` in its own frame (right, up, forward), the series the track's `source/lights.json` names; no `facing`, all round                                           |
| `draw`        | the metres it is drawn from and to, near and far (`null`: as far as the game draws); none, always                                                                                                   |
| `lods`        | each part's own `draw` (a far stand-in, say)                                                                                                                                                        |
| `stack`       | a stack (tyres), as many high as its object's `tyres` says: how many the model is (`count`), metres from one to the next (`pitch`)                                                                  |
| `shows`       | a flat picture on the road (paint): the material whose picture it is, a track's own picture of that name (`source/textures/models`) what the map and the games show, worn as the road's lines are   |
| `source`      | where it was made from                                                                                                                                                                              |
| `wrong_faces` | faces wound against their normals (`against`) or without area (`thin`), where they were counted                                                                                                     |

`materials` is one of:

- `own`: its materials are its own, their textures inside its file (made in Blender, or in code: the
  warehouse by `npm run model:warehouse`, [scripts/warehouse.ts](../scripts/warehouse.ts)). Its meshes are its parts,
  their names lower-cased. A track's library entry of a material's name is laid over it in Assetto Corsa.
- `library`: its materials are named only; the material library (the editor's, the track's over it) gives each, by its
  name. Each mesh is a part as its node is named, its points as they are kept (position, normal, UV, the tangent's
  first three); its hull is the mesh named `hull`. The trees, the cone, the board, the light pole, the tyre stack and
  the small sheds are so.
- `track`: as the track's own models keep them: its nodes carry the kn5 data (`extras.kn5`) and what each mesh is
  (`extras.track`), read with the material library and its textures for AC's names and flags. The halls (`hall_*`)
  are so; the map draws each one's outline round its picture. The garage row's track side is made by
  `npm run model:garage-row`, [scripts/garage-row.ts](../scripts/garage-row.ts), which writes its `lights` in the
  catalogue and its pictures into the editor's library.

`tyre_protector.glb` is in no catalogue: it holds the tyre walls' protector's materials, a part of each colour (made by
`npm run model:tyre-walls`, [scripts/tyre-walls.ts](../scripts/tyre-walls.ts)); the sheet itself is made along each wall
as it is laid ([src/engine/laying.ts](../src/engine/laying.ts)).

The scenery (the race tower, the grandstand, the pit roofs, the lounge, the sheds, the walls, the bent fence, the water
tower, the utility poles and Tarumã's power lines, the drums, the pines, the ambulance, the podium and its backdrop: `own`) is made by
`npm run model:scenery`, [scripts/scenery.ts](../scripts/scenery.ts); the pictures it letters them with (the podium's
numbers, the ambulance's) are in [scripts/pictures](../scripts/pictures). Its banners and backdrop are plain: a track
gives them its own look with `SiteBanner` and `SiteBackdrop` in its library.

A kart club's buildings on a hillside (the pit terrace and the passage under its end, the club's office and tower, the
white blocks and hall, the judges' cabin, the paddock's shelter, the chain link fence, the wall along the street, the
rock of a cut, the wooden light poles: `own`) are made by `npm run model:club`, [scripts/club.ts](../scripts/club.ts), first for Farroupilha.
Its pit terrace's runs come a second time as the videos have Farroupilha's (`pit_stalls_south`, `_middle`, `_north`: numbered square posts, brick
counters, and on the middle one a sheet for the terrace's name, its words a track's own picture of `ClubFasciaName`). The gables that close the
arched pit building's ends (`velopark_pit_gables`, laid at the pit building's own place) are made by `npm run model:velopark`,
[scripts/velopark.ts](../scripts/velopark.ts): their four panels' words are a track's own pictures too. The same script makes what stands round that
pit building in the videos: a tent, a block store, a cloth banner (its words a track's own picture of `VpBanner`), two marshals' gazebos, the
flagpoles' flags and a tractor's tyre. The club has, besides, a grey pit wall, a footbridge, a podium and a low building (`pit_wall_grey`,
`club_footbridge`, `club_podium`, `club_store`), and the site two mesh fences and a post to end one, two gates, two stores, a brick booth, drains and
a water box (`fence_mesh`, `fence_mesh_bent`, `fence_post_bent`, `gate_mesh`, `gate_tube`, `shed_block_dark`, `shed_doors_row`, `booth_brick`,
`drain_grate`, `drain_cover`, `drain_grate_square`, `water_box`); and paint on a road, a track's own pictures of `SitePaintWide` and `SitePaintSquare`
what it shows (`road_paint_wide`, `road_paint_square`).
So is what a town has round it: plain houses of a few dozen triangles each, with lit windows but no lights of their own, to place by
the hundred; flats, a works' hall, street lamps; a soccer pitch's lines and goal, and a stadium's stands.
The rock is laid over the ground's own cut, each of its points on the ground under it: the terrain's edit makes the cut,
the rock dresses it.

Guaporé's pit building and what stands round its track (`own`) are made by `npm run model:guapore`, [scripts/guapore.ts](../scripts/guapore.ts): the pit
hall, laid a bay at a time (`pit_hall_*`), its race control (`race_control_guapore`) and its boxes' numbers (`pit_box_numbers`), a stone retaining wall
and a low blue one (`stone_wall`, `apron_wall`), and a shelter, a house, a shed, two fences and a board (`guapore_*`). Its big tree and the grass bed the
tree stands on (`guapore_bed_tree`, `guapore_tree_bed`) have scripts of their own: `npx jiti scripts/guapore-tree.ts` and
[scripts/guapore-tree-bed.ts](../scripts/guapore-tree-bed.ts), which says what it reads of the track. The bed is of the track's own
ground, so after a full `npm run pictures` draw it again with `--track <Guaporé's folder> guapore_tree_bed`.

The trees (`euca_*`, `euca_young_*`, `understory_*`, `broad*_*`) are made by `npm run model:trees`,
[scripts/trees.ts](../scripts/trees.ts), with their leaves' and bark's pictures in the editor's library, from Poly Haven's
scans (CC0) fetched once into `build/polyhaven`.

The generated ground's details up close (`GroundGrass`, `GroundDirt`, `GroundMud` and their `_nm`, `_r`, `_ao`, `_h`
for BeamNG's terrain, in the library's textures) are made by `npm run model:ground-details`,
[scripts/ground-details.ts](../scripts/ground-details.ts), from scans of real ground (CC0), fetched once into
`build/ambientcg` and `build/polyhaven` ([scripts/scans.ts](../scripts/scans.ts)): ambientCG's
[Grass004](https://ambientcg.com/view?id=Grass004), Poly Haven's
[Red Dirt Mud 01](https://polyhaven.com/a/red_dirt_mud_01) (Rob Tuytel) and
[Muddy Tracks](https://polyhaven.com/a/muddy_tracks) (Amal Kumar). The rumbles' grain (`KerbGrain`) is made by the same
script from Poly Haven's [Concrete Floor Painted](https://polyhaven.com/a/concrete_floor_painted) (Rob Tuytel).

The games draw a face from its front only: seen from behind it is not there, and what is behind it shows through (the
editor's own pictures draw both sides, and hide it). So a model has no face whose back can be seen from outside it: a
wall's ends are closed, a roof's sheet has an underside, a parapet an inner face, a beam its ends.
[src/engine/closed.ts](../src/engine/closed.ts) sees to it: it caps a thing's small flat openings and gives a back to
each face still seen from behind (a straight line from just behind it leaves the model's box over the ground with
nothing in its way), turns outwards a thin thing that is inside out, or the faces of it that are, and leaves the rest as made: what is closed, what
stands in the ground, what nobody can get behind. The scenery's, the club's and Velopark's scripts run it on each model
as they write it (not on the rock, which lies on the ground). A model with no script (one cut out of a track's own
model) is closed in its file, once: `npm run model:close -- <id> ...` (`--dry`: told, not written). The tyre stacks,
the trees, the kart and Guaporé's models, closed by hand in their script, are left out. Parts cut out of a picture or
seen through (leaves, wire, glass) stay one-sided.

A model bent along a curve is longer (x) than it is deep (z), so the build turns it along the curve; its front is on the right going along.
Its `footing` `front` has it level across, on the ground at its front (a grandstand cut into a bank); none: each of its points on the ground under it.

A fence model is one panel: a post at each end and the mesh between them, along x. Panels set end to end make a
fence. Alpha-tested materials (leaves, fence mesh) use glTF's `MASK` mode, cut off at half.

The start gantry (`gantry`) is written by the build as a model of its own for each one placed: working
(`KS_START_LIGHT_<n>`, `GANTRY_FLAG`) in the layouts whose start and finish line (their first timing gate) it is
the nearest gantry to, within 30 m, and still (`NO_START_LIGHT_<n>`, `STATIC_FLAG`, its board in the library's
still material where it has one) in the others. Each layout lists its own of each: `track_<name>` or
`track_<name>_still`.

## Pictures

Each model has four pictures in [public/models](../public/models), drawn from its `.glb` by
[scripts/model-pictures.mjs](../scripts/model-pictures.mjs) (`npm run pictures`):

- `<id>.png`: its icon, 128 pixels square, seen from its front-left and above;
- `<id>.light.png` and `<id>.dark.png`: the same, 512 pixels square, on light grey and on dark grey, for a light and a
  dark window: shown while the mouse rests on the icon;
- `<id>.top.png`: seen from straight above, its front at the picture's top, `top` metres across (12 pixels a metre,
  48 to 1024 pixels), as the map draws it.

They are drawn as the build reads the model (its parts but its hull, those it draws only far left out), the icon
and the one from above on nothing, that one flat shaded, the others lit as in a studio, each material shining as its
name says it is (`FINISHES` in the script: glass, metal, paint, rubber, concrete...): each material coloured by its own texture, else by the material library's colour picture (sampled at the
model's UVs), else a plain colour of its name. The library is the editor's; `npm run pictures -- --track <folder>`
lays a track's over it (its own look). `npm run pictures -- <id> ...` draws only those. Each run writes the models'
`top` into the catalogue.

`kind-<kind>.webp` is each kind's icon, for the kinds the editor places (a grid slot: a kart on its white box...); the
static objects' is the chair's own, `chair.png`. While the mouse rests on one, a model of the kind shows big
(`KIND_SHOWN` in [src/domain/models.ts](../src/domain/models.ts)), or the icon itself where the kind has no model.

## Adding a model

1. Make its `.glb` as every model is (at the origin, its front along +z, metres) and put it here as `<id>.glb`:
   with its textures inside (`own`), or its materials named as the library names them (`library`, a mesh named
   `hull` for its collisions; a material it needs that the editor's library lacks goes in [library](library), with its
   pictures in `library/textures`).
2. Add its entry to `catalogue.json` where the page should list it: at least `id`, `file`, `kind`, `label`,
   `materials`, `size`, `fits`, `collision` and `lights` (`[]`).
3. Run `npm run pictures -- <id>`: it draws its pictures and writes its `top`.

## Scripts

[scripts/](scripts) holds what the games run:

- `ac/screens/<shows>.lua`: each screen's Custom Shaders Patch script, for a screen of the track's `source/lights.json`
  that shows it. The screen's data (prices, times) stays in the track's `lights.json`.
- `beamng/board.lua` and `beamng/modScript.lua`: the BeamNG level's start gantry board. The build writes them into
  the level as `lua/ge/extensions/<level in camelCase>/board.lua` and `scripts/<level>/modScript.lua`, filling in
  `{{track}}` (the track's name), `{{level}}` (the level's folder) and `{{extension}}` (`<level in camelCase>_board`).

## Where they came from

Most models were first made for a real track (the Techspeed Velopark's and Tarumã's buildings and trees) and are kept
here for any track: named for what they are, their branded pictures left out. The editor's own (`own`) were made with
Blender, the script that made them not kept (the eucalyptus, young eucalyptus, understory and broad leaf trees since
made again by `scripts/trees.ts`): the eucalyptus, young eucalyptus, broad leaf tree, palm and bamboo, the fences, the white shed
and the judges' tower were built by the track's own code on flat ground; the gantry cut out of its models; the kart
from the kart project (the rental kart's third level of detail, as the track parks it). Their textures are kept at
1024 pixels at most, as JPEG unless their alpha is used. The library's models (`library`) are the Velopark's
templates (`tools/reference/templates`, once NumPy archives), each part a mesh of its name with the same points and
faces; the halls (`track`) are as the track's old build wrote them. What stood round the track
(`track`: the white sheds, the farm's house, barn, low building, tent and bins, the blue shed, the two houses, the
restaurant, the sports court's fence, the south fence's sliding gate, the globe lamp) is velopark_outside.glb's meshes
moved to their own origins: each building's floor's middle (its foot), turned back from its heading; the tent's poles,
the blue shed's posts and wall and the court's posts and mesh made longer into the ground, for the slopes they stand
on.

Each of the editor's own models was checked for faces that would be wrong in a game: wound against their normals, or
without area (`wrong_faces`). Cut-out cards (the trees' leaves) were not checked for their winding: their normals
point out from their clump's middle on purpose, so a clump is lit as one. The kart, from the kart project, has 99
faces against their normals and 2274 without area.
