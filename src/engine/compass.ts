// Which way is which, once, for every game, picture and asset the editor makes from a track. A track's own axes are AC's, as its tracks have always been
// made: x runs west, y up, z north (right-handed; half a turn about up from a compass's). Whatever is made from the track turns them here and nowhere else,
// so nothing made from it has to be mirrored or turned on its own:
//
//   enu          a point or a way as east, north, up: a compass's axes (right-handed, z up). BeamNG's world is in these (its +y the track's north), and so is
//                every picture from above: north up, east on the right.
//   NorthUp      such a picture's frame: its first row the northmost, its first column the westmost; a place's pixel, a pixel's place.
//   bearing      a heading (the track's: radians from +z towards +x, so from north towards west) as a compass's bearing (from north towards east), and back.
//   true north   the track's grid north (+z) turned to the Earth's, by its location.json's theta (northOf, toTrueNorth): for pictures of the real place
//                (the layouts' outlines, previews and rFactor 2's pictures); within a degree of the grid's here.
//
// The games' own files keep the games' own axes: AC's (the track's: its map.png is drawn x across and z down, so south up, as AC reads it) and rFactor 2's.
import type { HostFiles } from "./placehost";

export type V3 = [number, number, number];

/** A point or a way in the track's axes (x west, y up, z north) as east, north, up. */
export const enu = (x: number, y: number, z: number): V3 => [-x, z, y];

/** East, north, up back in the track's axes. */
export const fromEnu = (east: number, north: number, up: number): V3 => [-east, up, north];

/** The track's x and z, flat, as east and north. */
export const enuFlat = (x: number, z: number): [number, number] => [-x, z];

/** A track's heading (radians from +z towards +x: from north towards west) as a compass's bearing (radians from north towards east). */
export const bearingOf = (heading: number): number => -heading;

/** A compass's bearing as a track's heading. */
export const headingOf = (bearing: number): number => -bearing;

/** A picture from above, north up: the place its first pixel's corner is at (its north-west corner: east, north), metres a pixel, its size. */
export interface NorthUp {
	west: number;
	north: number;
	mpp: number;
	cols: number;
	rows: number;
}

/** The north-up picture covering east, north from lo to hi, mpp metres a pixel (its size whole pixels, the area's middle its middle). */
export function northUpFrame(lo: [number, number], hi: [number, number], mpp: number): NorthUp {
	const cols = Math.max(1, Math.ceil((hi[0] - lo[0]) / mpp));
	const rows = Math.max(1, Math.ceil((hi[1] - lo[1]) / mpp));
	const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2] as const;
	return { west: mid[0] - (cols * mpp) / 2, north: mid[1] + (rows * mpp) / 2, mpp, cols, rows };
}

/** Where a place (east, north) falls in a north-up picture: its column and row, fractional (a pixel's middle at .5). */
export const pixelOf = (f: NorthUp, east: number, north: number): [number, number] => [(east - f.west) / f.mpp, (f.north - north) / f.mpp];

/** The place (east, north) at a column and row of a north-up picture (its pixel's middle: col + 0.5, row + 0.5). */
export const placeOf = (f: NorthUp, col: number, row: number): [number, number] => [f.west + col * f.mpp, f.north - row * f.mpp];

/** The way to a track's true north, its x and z: +z, turned as its location.json says (its theta: east, north = R(theta) (-x, z)); no location: +z. */
export async function northOf(files: HostFiles, project: string): Promise<[number, number]> {
	const p = `${project}/tools/reference/elevation/location.json`;
	if (!(await files.exists(p))) return [0, 1];
	const { theta } = JSON.parse(new TextDecoder().decode(await files.read(p)).replace(/^﻿/, "")) as { theta?: number };
	return theta ? [-Math.sin(theta), Math.cos(theta)] : [0, 1];
}

/** A place (east, north: enu's) turned to true north (north: northOf's, the track's x and z): east and north as the Earth has them. */
export const toTrueNorth = (p: readonly number[], north: [number, number]): [number, number] => {
	const [e, n] = [p[0] as number, p[1] as number];
	// (true north the way enuFlat(north) points, true east a quarter turn clockwise of it)
	return [e * north[1] + n * north[0], -e * north[0] + n * north[1]];
};
