// The land round the track's own ground, out to where it is seen from the track (its hills, the town's on the skyline): the terrain's far part (its `far`).
//
//   heights    the files of its heights (as the terrain's heights: rows of x, z, lat, lon, elevation, ...), each on a grid of its own (its grid_m, its area,
//              some of its points left out where a finer one has them); a point's height the finest grid's that has the four points round it, linear between
//              them. Within the place's grid the place's own ground (filtered, edited), blended into the far heights over BLEND metres in from its edge.
//              The Earth's curve taken off, as seen (light bending over it leaves some on): far hills sink as they do.
//   pictures   its pictures, finest first: each north up and west on the left (its first pixel at x max, z max) over its area; a face of the far ground on
//              the finest that has all of it.
//   area_x_z   how far out it reaches.
//
// The far ground (trackfloor's farGround) is laid on it from the merged floor's edge out to its area, its points farther apart the farther out they are.
import type { Height, PlaceSource, TerrainDoc } from "./place";

export type Area = [[number, number], [number, number]];

export interface FarDoc {
	heights: string[];
	pictures: { file: string; area_x_z: Area }[];
	area_x_z: Area;
}

/** metres in from the place's grid's edge its ground blends into the far heights over */
export const BLEND = 200;
/** the Earth's radius, metres */
export const EARTH_RADIUS = 6371000;
/** the share of the Earth's curve light bending over it hides (the surveyors' 0.13) */
export const REFRACTION = 0.13;

/** How far down the Earth's curve takes a point, as seen from the track's middle: d2 the square of how far off it is. */
export const curveDrop = (d2: number): number => (d2 / (2 * EARTH_RADIUS)) * (1 - REFRACTION);

/** A grid of heights: n points a side each way from x0, z0, step metres apart; NaN where it has none. */
export interface HeightGrid {
	x0: number;
	z0: number;
	step: number;
	nx: number;
	nz: number;
	h: Float64Array;
}

/** A heights file's points as a grid (its heights less offset). */
export function heightGrid(doc: { grid_m: number; area_x_z: Area; rows: number[][] }, offset: number): HeightGrid {
	const step = doc.grid_m;
	const [[xa, xb], [za, zb]] = doc.area_x_z;
	const nx = Math.round((xb - xa) / step) + 1;
	const nz = Math.round((zb - za) / step) + 1;
	const h = new Float64Array(nx * nz).fill(Number.NaN);
	for (const r of doc.rows) {
		const i = Math.round(((r[0] as number) - xa) / step);
		const j = Math.round(((r[1] as number) - za) / step);
		if (i >= 0 && i < nx && j >= 0 && j < nz) h[j * nx + i] = (r[4] as number) - offset;
	}
	return { x0: xa, z0: za, step, nx, nz, h };
}

/** A grid's height at (x, z), linear between the four points round it; NaN where it has not all four. */
export function onGrid(g: HeightGrid, x: number, z: number): number {
	const fx = (x - g.x0) / g.step;
	const fz = (z - g.z0) / g.step;
	const i = Math.min(Math.floor(fx), g.nx - 2);
	const j = Math.min(Math.floor(fz), g.nz - 2);
	if (i < 0 || j < 0 || fx > g.nx - 1 || fz > g.nz - 1) return Number.NaN;
	const a = fx - i;
	const b = fz - j;
	const k = j * g.nx + i;
	const h = g.h;
	return (
		(h[k] as number) * (1 - a) * (1 - b) + (h[k + 1] as number) * a * (1 - b) + (h[k + g.nx] as number) * (1 - a) * b + (h[k + g.nx + 1] as number) * a * b
	);
}

const smoothstep = (t: number) => {
	const u = Math.min(Math.max(t, 0), 1);
	return u * u * (3 - 2 * u);
};

/** The far land's height at (x, z): the finest grid's that has it (the coarsest's nearest edge past them all), the place's ground (near) within its grid,
 * blended over BLEND metres in from that grid's edge; the Earth's curve taken off. */
export function farHeight(grids: HeightGrid[], nearArea: Area, near: Height): Height {
	const fine = [...grids].sort((a, b) => a.step - b.step);
	const [[xa, xb], [za, zb]] = nearArea;
	const far = (x: number, z: number): number => {
		for (const g of fine) {
			const y = onGrid(g, x, z);
			if (!Number.isNaN(y)) return y;
		}
		const g = fine[fine.length - 1];
		if (!g) return Number.NaN;
		// (past every grid: the coarsest's at its edge nearest)
		const cx = Math.min(Math.max(x, g.x0), g.x0 + (g.nx - 1) * g.step);
		const cz = Math.min(Math.max(z, g.z0), g.z0 + (g.nz - 1) * g.step);
		return onGrid(g, cx, cz);
	};
	return (x, z) => {
		const w = smoothstep(Math.min(x - xa, xb - x, z - za, zb - z) / BLEND);
		const f = w < 1 ? far(x, z) : Number.NaN;
		const y = Number.isNaN(f) ? near(x, z) : w > 0 ? f + w * (near(x, z) - f) : f;
		return y - curveDrop(x * x + z * z);
	};
}

/** The far land of a terrain, where it has one: its heights (over the place's ground given) and its pictures. */
export async function farLand(doc: TerrainDoc, src: PlaceSource, near: Height): Promise<{ height: Height; far: FarDoc } | null> {
	const far = doc.far;
	if (!far) return null;
	const grids: HeightGrid[] = [];
	for (const pattern of far.heights)
		for (const f of await src.glob(pattern)) grids.push(heightGrid(JSON.parse(new TextDecoder().decode(await src.read(f))), doc.heights.offset_m));
	if (!grids.length) throw new Error(`the terrain's far heights (${far.heights.join(", ")}): no file`);
	return { height: farHeight(grids, doc.grid.area_x_z, near), far };
}
