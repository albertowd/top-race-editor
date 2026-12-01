// A grid's contour lines, as straight pieces across its cells (marching squares): what a change to the ground is shown with, at the grid's own cell.

import type { Raster } from "./types";

export interface Box {
	xmin: number;
	zmin: number;
	xmax: number;
	zmax: number;
}

/** metres between contour lines, to choose among */
const STEPS: readonly number[] = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10];
/** as many lines as this from nothing to the most, at most, where the step is chosen by itself */
const MOST_LINES = 10;

/** The metres between lines that show a change of so many metres at most in up to MOST_LINES lines. */
export function contourStep(most: number): number {
	return STEPS.find((s) => most / s <= MOST_LINES) ?? (STEPS.at(-1) as number);
}

/** The least and the most of a grid's values (0 at the most, 0 at the least). */
export function rangeOf(v: ArrayLike<number>): { lo: number; hi: number } {
	let lo = 0;
	let hi = 0;
	for (let i = 0; i < v.length; i++) {
		lo = Math.min(lo, v[i]);
		hi = Math.max(hi, v[i]);
	}
	return { lo, hi };
}

/** Where a level crosses a cell's side, as a share of the way from its one end's value to its other's. */
const share = (a: number, b: number, level: number) => (level - a) / (b - a);

/** The sides (0 bottom, 1 right, 2 top, 3 left) a line joins in a cell, two by two, by which of its corners are over the line (bits: 1 at x0 z0, 2 at x1 z0, 4 at
 * x1 z1, 8 at x0 z1). */
const JOINS: readonly (readonly number[])[] = [
	[],
	[3, 0],
	[0, 1],
	[3, 1],
	[1, 2],
	[3, 0, 1, 2],
	[0, 2],
	[3, 2],
	[2, 3],
	[2, 0],
	[0, 1, 2, 3],
	[2, 1],
	[1, 3],
	[1, 0],
	[0, 3],
	[],
];

/** A level's pieces across one cell (its corners' values q, from x z, side metres a side) put to the rest of the level k's. */
function cellLines(out: Map<number, number[]>, k: number, level: number, q: readonly number[], x: number, z: number, side: number) {
	const code = q.reduce((bits, h, n) => bits | (h >= level ? 1 << n : 0), 0);
	const joins = JOINS[code];
	if (!joins.length) return;
	const at = (s: number): [number, number] => {
		if (s === 0) return [x + share(q[0], q[1], level) * side, z];
		if (s === 1) return [x + side, z + share(q[1], q[2], level) * side];
		if (s === 2) return [x + share(q[3], q[2], level) * side, z + side];
		return [x, z + share(q[0], q[3], level) * side];
	};
	const list = out.get(k) ?? [];
	for (const s of joins) list.push(...at(s));
	out.set(k, list);
}

/** The contour lines of a grid every step metres (not that of 0: where nothing is changed), in a box, its cells taken stride at a time: by level (how many steps
 * up; down: less than 0), pieces x z x z. */
export function contours(G: Raster, step: number, box: Box, stride = 1): Map<number, number[]> {
	const out = new Map<number, number[]>();
	const { nx, nz, v, x0, z0, cell } = G;
	const w = Math.max(1, Math.floor(stride));
	const from = (at: number, o: number) => Math.max(0, Math.floor((at - o) / cell / w) * w);
	const iEnd = Math.min(nx - 1, Math.ceil((box.xmax - x0) / cell) + w);
	const jEnd = Math.min(nz - 1, Math.ceil((box.zmax - z0) / cell) + w);
	for (let j = from(box.zmin, z0); j + w <= jEnd; j += w)
		for (let i = from(box.xmin, x0); i + w <= iEnd; i += w) {
			const q = [v[j * nx + i], v[j * nx + i + w], v[(j + w) * nx + i + w], v[(j + w) * nx + i]];
			const last = Math.floor(Math.max(...q) / step);
			for (let k = Math.ceil(Math.min(...q) / step); k <= last; k++) if (k !== 0) cellLines(out, k, k * step, q, x0 + i * cell, z0 + j * cell, w * cell);
		}
	return out;
}
