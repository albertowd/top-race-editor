# What the editor still reads from the track's folder

The editor and its build read these files from the track's project folder (`techspeed-velopark` for the Velopark).
Paths are relative to that folder. Every model and script the build uses is the editor's own
([models/](models/README.md)): the one object catalogue and its models (`models/catalogue.json`, each model's `.glb`)
and the games' scripts (`models/scripts/ac/screens/`, `models/scripts/beamng/`). The build is the editor's engine
alone; the track's Python build is no longer run.

## The track's own data (expected to live there)

- `tools/reference/track.json`: the track file, with all of its data in it (the roads, the objects, the trees, the
  layouts, the road drawings).
- `source/map/`: the track's one map, as tiles at every level, with its `map.json`.
- The terrain: `tools/reference/terrain/terrain.json` and the sources it names:
  - the height measurements: `tools/reference/elevation/google_*.json`, `tools/reference/surroundings/google_heights_*.json`;
  - the pictures: `tools/reference/surroundings/surroundings.jpg`, `source/textures/GoogleMap.jpg`;
  - the building outlines: `tools/reference/elevation/osm_property_*.json`, `tools/reference/surroundings/osm_*.json`;
  - the place: `tools/reference/elevation/location.json` (where the track file's `place` doesn't say);
  - the far land (its `far`, where it has one): the heights and photos it names; the pictures painted from them are kept
    in `source/textures/`.

  The terrain worked out from them is kept in the track's `build/editor/cache`.
- The track's own materials, grounds and pictures (`source/materials.json`, `source/surfaces.json`,
  `source/textures/`), read over the editor's library ([models/library](models/library)): the track keeps only what is its
  own, and its `source/textures/models/` puts its pictures on the editor's models.

## Game files the builds copy or read

- Assetto Corsa:
  - `source/track/`: the track's UI, the Custom Shaders Patch config (`extension/ext_config.ini`), each layout's folder;
  - `track/ac/`: the layouts' AI lines;
  - `source/lights.json`: the track's lights, and its screens with their data (prices, times), over the editor's.
- BeamNG.drive: the same models, library and lights; its Lua is the editor's, written under the level's own names.
- rFactor 2: the same models, library and lights.
- Every game: the pictures the track keeps (`source/pictures/<game>/`, laid over what the build draws), and the track's
  logo and icon (`source/track/ui/logo.png`, `icon.png`).
- A layout's TV cameras are the track file's; a layout with none there still gets AC's `cameras.ini` from
  `source/track/` if it gives one.

## Written there

- `track/models/`: the models the build makes.
- `build/`: each game's track, the archives, the caches, the build's lock.

## Being replaced

- The build's ground is still mapped with `source/textures/GoogleMap.jpg` (the `Background` material) until it is
  made from the map in `source/map/`.
