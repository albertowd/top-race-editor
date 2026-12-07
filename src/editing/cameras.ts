// A layout's TV cameras (TRACK_FORMAT's "TV cameras"): each stands off the track at (x, z), `height` metres over the ground, and films the stretch of the
// layout's fast line from `from` metres along it to where the next camera's stretch starts; round the lap, the last one's runs on to the first one's. The
// games' replays cut between them as a car goes round (AC's cameras.ini, rFactor 2's CAM file, BeamNG's trigger boxes).

import type { LayoutObjects, RacingLine, TvCamera, Vec2 } from "../domain/types";
import { along, pointAlong } from "./lines";
import { wallPath } from "./walls";

/** metres over the ground a new camera stands */
export const CAMERA_HEIGHT = 4;
/** a pick's part of a camera: where its stretch starts, on the fast line (-1: the camera itself) */
export const STRETCH = 0;

export const camerasOf = (lay: LayoutObjects | undefined): readonly TvCamera[] => lay?.cameras ?? [];

/** A layout's fast line, where it has one to film (a closed curve of three nodes at least). */
export function filmedLine(lay: LayoutObjects | undefined): RacingLine | null {
	const fast = lay?.lines?.fast;
	return fast?.closed && fast.curve.length >= 3 ? fast : null;
}

/** How long a line is, metres. */
export const lengthOf = (line: RacingLine): number => wallPath(line, 0.25).length;

const mod = (v: number, L: number) => (L > 0 ? ((v % L) + L) % L : v);

/** A camera's stretch: the camera (its place in the list), from and to metres along the fast line (to past from: past the lap's end where it runs on round). */
export interface Stretch {
	i: number;
	from: number;
	to: number;
}

/** The cameras' stretches in their order round the lap (L metres long): each from its start to the next one's. */
export function stretches(cams: readonly TvCamera[], L: number): Stretch[] {
	const order = cams.map((c, i) => ({ i, from: mod(c.from, L) })).sort((a, b) => a.from - b.from || a.i - b.i);
	return order.map((o, k) => {
		const next = order[(k + 1) % order.length] as { from: number };
		const to = next.from < o.from || order.length === 1 ? next.from + L : next.from;
		return { i: o.i, from: o.from, to };
	});
}

/** Where a camera's stretch starts: the fast line's point, or null where the layout has no fast line. */
export function stretchStart(lay: LayoutObjects | undefined, cam: TvCamera): Vec2 | null {
	const line = filmedLine(lay);
	return line ? pointAlong(line, cam.from).p : null;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/** A name not taken by the layout's cameras: Camera and the first number free. */
export function cameraName(cams: readonly TvCamera[]): string {
	const have = new Set(cams.map((c) => c.name));
	let n = cams.length + 1;
	while (have.has(`Camera ${n}`)) n++;
	return `Camera ${n}`;
}

/** A new camera at (x, z), its stretch starting at the fast line's point nearest it (none: the line's start). */
export function newCamera(lay: LayoutObjects | undefined, x: number, z: number): TvCamera {
	const line = filmedLine(lay);
	const from = line ? r1(along(line, x, z).s) : 0;
	return { name: cameraName(camerasOf(lay)), x, z, height: CAMERA_HEIGHT, from };
}

/** A camera's stretch to start at the fast line's point nearest (x, z). */
export function moveStretch(lay: LayoutObjects | undefined, cam: TvCamera, x: number, z: number) {
	const line = filmedLine(lay);
	if (line) cam.from = r1(along(line, x, z).s);
}
