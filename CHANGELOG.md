# Changelog

## Unreleased

- The grid's and pit boxes' paint, their numbers and the start lines are in Grid, timing & lines, laid out, picked and moved there; Paint holds the rest of the paint marks, no longer crowded with them.
- What you pick has its nodes and handles drawn over everything: a building standing on a fence or a paved area no longer hides them.
- The night view lights a track again when one of the editor's models can't be read with that track's textures, as Tarumã couldn't read the Velopark's buildings: the track went dark, its poles' lights lost with them.
- TV cameras for each layout, in a category of their own: drag them, set their zoom, or press Place to have them put round the lap where each sees its stretch whole, those you keep staying where they are. Assetto Corsa's replays use them, rFactor 2 as its trackside cameras, and BeamNG.drive in its races, switching to each as a car passes, as its own tracks' cinematic cameras do.
- BeamNG: the level has the track's north as its north, so BeamNG's compass and map are right; the starts' maps are north up too.
- BeamNG: the ground grass grows on is a BeamNG terrain, with BeamNG's own grass on it.
- The Velopark's trees made again, fuller, with leaves and bark from photos of real ones; none of their leaf cards laid flat (a blade across the sky from a kart's seat): each clump crossed by an upright one, a card facing down only under the crown. Tarumã's pines the same.
- Tarumã's race direction tower, lounge, white shed and kiosk: glass windows you see into plastered rooms, ceiling lamps lit at night; the tower's upper top lights opened out.
- Tarumã's pit roofs: light trapezoidal fibre cement sheets, their ribs a row of teeth along their edges, a deep beam under them, on dark grey posts.
- Tarumã's water tower on a red and white lattice, its tank pale green; its pit wall grey; a blue drum to place.
- Tarumã's ambulance to place: a small white van of a Fiat Doblò's lines, its body one smooth skin lit round, its nose, roof and back's corners rounded, its bumpers black round its corners, its wheels in their arches, its cab seen through its glass, lettered on its sides, back and hood; a plainer one in its place from 45 m, in Assetto Corsa and BeamNG.
- Tarumã's lounge: grey plaster under an old grey roof, its rooms seen through its windows, its doors; the bar in its front at its east end, its counter out through a hatch, lit at night, the office behind it; its veranda along the middle of its front, out to an eave that runs straight across the yard where the house is turned; a lean-to on its back.
- Tarumã's podium of five places, numbered, and its backdrop, black with Techspeed's logo over it, to place.
- A paved area's picture is no longer smeared along its edges: a point the floor puts a hair off the area's triangles is mapped where it is, not as its nearest corner.
- Terrain: the land round the track out to where it is seen (its `far`): its heights from files of their own, coarser farther out, the place's ground blended into them at its edge, the Earth's curve taken off; laid as the far ground past the map, its points farther apart farther out, on pictures painted from its photos as the generated ground is, its woods a cover of their own. BeamNG sees the level as far as it reaches.
- Tarumã's wire fence seen from both sides.
- Pictures… in the Build dialog shows the pictures the last build drew for each game: keep the ones you like (in the track's `source/pictures`) and every build uses them instead of drawing new ones, until you drop them. A track's logo and icon (`source/track/ui/logo.png`, `icon.png`): AC and Content Manager show the logo for every layout, rFactor 2 puts it on its loading screens and the icon on the location's picture.
- rFactor 2 is built only where its ModMgr is found (`Bin64/ModMgr.exe` in rFactor 2's folder, or where `RF2_FOLDER` says): elsewhere the Build dialog greys it out and says why, and a build from the command line asking for it doesn't start.
- BeamNG: the trees sway in the wind (their wind in their points' colours); a forest item with no trunk to hit (shrubs) driven through; the forest's materials named after the level, not the Velopark.
- Assetto Corsa: a mesh the karts drive on or hit is cut into pieces of at most 65535 faces, and an empty one is left a plain node. With more, Custom Shaders Patch 0.2's physics missed some of its faces, and AC crashed loading an AI line over one.

## 0.2.2

- The generated ground is no longer black in Assetto Corsa and in the pictures on some tracks: its material keeps the photo's light.

## 0.2.1

- The layouts' pictures have the track's real north up: AC's outlines and previews, BeamNG's previews, rFactor 2's maps and loading screens.
- BeamNG: the cones of a track have its own name.
- BeamNG: any track can be built, not only the Velopark.

## 0.2.0

- Tyre walls: choose how many tyres high they are.
- Tyre walls: a white, black, yellow or blue protector over one side or both, the whole wall or so many tyres high.
- Loose tyres, one or a stack, knocked about.
- Grandstands and low walls laid along a curve, as fences are; a race direction tower, pit roofs, a lounge, sheds, a water tower, pines and more to place.
- Banking: a road leans to one side by so many degrees, along it.
- A wide paint mark (a start line) no longer blends with a thin line that ends near it.
- Paint marks in concrete (the repair strips along a road) and in black (a number on a white square).
- Grandstands stand level on the ground at their front, so they can be cut into a bank.
- AC: a new track keeps the AI lines made from its racing lines, and gets its pictures.
- A track's folder keeps accented letters as plain ones (Tarumã: taruma).
- The lamps of a scaled light pole are at its scaled height.
- Grid slots and pit boxes: their numbers painted in front of them, if you want them.
- Hotlap building: its track side as it is at the track, with lamps lit at night.
- Light poles: the map shows the track at night, with what the lamps light up.
- AC: rumbles drive as rumbles, not as asphalt, whatever they were made as.
- AC: a floor rumble's dips are a mesh of their own, so a track can keep its puddles there and off the rumbles' tops (`PUDDLES_MESHES = ?_DIPS` in its `ext_config.ini`).
- AC: a track says how high the sun is when its lights start to come on and when they are all on (`night` in `lights.json`).
- Terrain: the change you are making to the ground as a map over the roads, its heights on contour lines.
- Two tracks can be built at the same time.
- A track already open in the editor is not opened twice: its window comes to the front.
- What the editor keeps while it works is in the track's `build` folder, not in the user's folders.

## 0.1.1

- No small steps where two roads meet.
- Bends keep the dip on their inside where another road joins them.

## 0.1.0

- First version of the editor.
- Draw roads as curves over the satellite picture.
- Add rumbles, lines and paint along the roads.
- Place each layout's grid, pits, timing gates and racing lines.
- Place cones, boards, light poles, tyre walls, trees and buildings.
- Shape the terrain.
- Add bumps to the roads by hand.
- Paint wear and rubber marks where the cars drive.
- Build the track for Assetto Corsa, BeamNG.drive and rFactor 2.
- Install the built track in each game.
- Build a track from the command line.
- Layout pictures rendered from the built track.
- rFactor 2: working start lights on the gantries.
- rFactor 2: gantry boards with the track's and the layout's names.
- rFactor 2: a spot for each layout's safety car to wait.
