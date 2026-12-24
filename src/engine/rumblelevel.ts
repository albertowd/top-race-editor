// Roads level with the rumbles beside them (a road's rumble_level): a concrete path along a kerb laid as high as the kerb's back, not down at its own road's
// height with a step up to the rumble. Each of its points is raised by how far the nearest rumble of another road stands over the path there (the highest of
// that rumble near the point of it nearest, over the path's own height nearest that), wholly within the path's width of it, easing to nothing over LEVEL_EASE
// past that: where the rumble ends, the path comes down to its own height again. Never lowered. Its own rumbles, if it has any, go up with it, and the
// other rumbles' feet over it (their back faces' foot, along its edge: the merge takes a rumble's height where the two meet) to its height there. The ground
// round it then eases from its edge to its own height, as round any road.
import type { Region } from "./merge";
import type { RoadDesc } from "./roads";
import { Surface } from "./surface";

/** metres past a path's width from a rumble over which it eases back down to its own height */
export const LEVEL_EASE = 2;
/** metres round a rumble's point nearest a path its top is looked for in (its back edge is its top: the highest there) */
const TOP_NEAR = 0.3;
/** metres: a rumble's point over a path this near one of its own as high as the path is its foot (its back face's, at its top's edge) */
const FOOT = 0.05;
/** metres: a rumble's point this little lower than the path counts as as high */
const LEVEL_TOL = 0.005;
/** metres a cell of the points' index is */
const CELL = 1;
/** metres a road is wide where its nodes do not say */
const WIDTH = 3;

/** Whether a road is to be laid level with the rumbles beside it. */
export const levelsWithRumbles = (r: unknown): boolean => !!(r as { rumble_level?: unknown } | undefined)?.rumble_level;

/** The road a rumble's region is of, by its name (1ROAD_KERB_E_<road>_<its number>[suffix]): its number's prefix. */
const KERB = "1ROAD_KERB_E_";

/** Points (x, y, z) filed by cell, for the nearest. */
class Points {
	readonly P: number[] = [];
	private readonly cells = new Map<string, number[]>();
	add(x: number, y: number, z: number) {
		const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
		const l = this.cells.get(key);
		const i = this.P.length;
		if (l) l.push(i);
		else this.cells.set(key, [i]);
		this.P.push(x, y, z);
	}
	get size() {
		return this.P.length / 3;
	}
	/** The nearest point within reach of (x, z): where it is in P, and how far; -1 for none. */
	nearest(x: number, z: number, reach: number): { i: number; d: number } {
		let best = -1;
		let bd = reach;
		const n = Math.ceil(reach / CELL);
		const gx = Math.floor(x / CELL);
		const gz = Math.floor(z / CELL);
		for (let a = -n; a <= n; a++)
			for (let b = -n; b <= n; b++)
				for (const i of this.cells.get(`${gx + a},${gz + b}`) ?? []) {
					const d = Math.hypot((this.P[i] as number) - x, (this.P[i + 2] as number) - z);
					if (d < bd) {
						bd = d;
						best = i;
					}
				}
		return { i: best, d: bd };
	}
	/** The highest of the points within reach of (x, z). */
	highest(x: number, z: number, reach: number): number {
		let y = Number.NEGATIVE_INFINITY;
		const n = Math.ceil(reach / CELL);
		const gx = Math.floor(x / CELL);
		const gz = Math.floor(z / CELL);
		for (let a = -n; a <= n; a++)
			for (let b = -n; b <= n; b++)
				for (const i of this.cells.get(`${gx + a},${gz + b}`) ?? [])
					if (Math.hypot((this.P[i] as number) - x, (this.P[i + 2] as number) - z) <= reach) y = Math.max(y, this.P[i + 1] as number);
		return y;
	}
}

/** A road's width: its widest node's, left and right; WIDTH where it has none. */
function widthOf(r: RoadDesc): number {
	const w = Math.max(0, ...(r.curve ?? []).map((n) => (n.left ?? 0) + (n.right ?? 0)));
	return w > 0 ? w : (r.width ?? WIDTH);
}

/** smoothstep: 1 at 0, 0 at 1 and past it */
const easeOut = (t: number) => (t <= 0 ? 1 : t >= 1 ? 0 : 1 - t * t * (3 - 2 * t));

/** How much a road's region is raised at (x, z): by the nearest other road's rumble (rumbles), over the road's own height there (own), within its width of it,
 * eased to nothing over LEVEL_EASE past that. */
function liftOf(rumbles: Points, own: Points, width: number): (x: number, z: number) => number {
	const reach = width + LEVEL_EASE;
	const tops = new Map<number, number>();
	return (x, z) => {
		const k = rumbles.nearest(x, z, reach);
		if (k.i < 0) return 0;
		let up = tops.get(k.i);
		if (up === undefined) {
			const kx = rumbles.P[k.i] as number;
			const kz = rumbles.P[k.i + 2] as number;
			const top = rumbles.highest(kx, kz, TOP_NEAR);
			const o = own.nearest(kx, kz, reach + 1);
			up = o.i < 0 ? 0 : Math.max(0, top - (own.P[o.i + 1] as number));
			tops.set(k.i, up);
		}
		return up * easeOut((k.d - width) / LEVEL_EASE);
	};
}

/** A region's triangles with each corner raised by lift at it: new numbers (a region's may be a cache's). */
function raised(tris: Float64Array, lift: (x: number, z: number) => number): Float64Array {
	const out = Float64Array.from(tris);
	const at = new Map<string, number>();
	for (let i = 0; i < out.length; i += 3) {
		const x = out[i] as number;
		const z = out[i + 2] as number;
		const key = `${x},${z}`;
		let up = at.get(key);
		if (up === undefined) {
			up = lift(x, z);
			at.set(key, up);
		}
		out[i + 1] = (out[i + 1] as number) + up;
	}
	return out;
}

/** A rumble's triangles with its feet raised to the path's height there (at: -Infinity where a corner is none): new numbers; null where none is. */
function footsRaised(tris: Float64Array, at: (x: number, z: number, y: number) => number): Float64Array | null {
	let out: Float64Array | null = null;
	for (let i = 0; i < tris.length; i += 3) {
		const y = at(tris[i] as number, tris[i + 2] as number, tris[i + 1] as number);
		if (y > (tris[i + 1] as number)) {
			out ??= Float64Array.from(tris);
			out[i + 1] = y;
		}
	}
	return out;
}

/** The regions with the roads that say so (rumble_level) laid level with the rumbles of the other roads beside them, and their own rumbles raised with them:
 * those regions in their places, new; the rest as they were. Roads: by name, as described. */
export function levelWithRumbles(regions: Region[], roads: Record<string, unknown>): Region[] {
	const level = Object.entries(roads).filter(([, r]) => levelsWithRumbles(r));
	if (!level.length) return regions;
	const out = [...regions];
	for (const [name, r] of level) {
		const at = out.findIndex((g) => g.name === name);
		const road = out[at];
		if (!road?.tris) continue;
		const ownKerbs = `${KERB}${name.replace(/^1(ROAD|KERB)_/, "")}_`;
		const own = new Points();
		for (let i = 0; i < road.tris.length; i += 3) own.add(road.tris[i] as number, road.tris[i + 1] as number, road.tris[i + 2] as number);
		// (the other roads' rumbles near it: their points)
		const width = widthOf(r as RoadDesc);
		const reach = width + LEVEL_EASE + TOP_NEAR;
		let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
		for (let i = 0; i < own.P.length; i += 3) {
			x0 = Math.min(x0, own.P[i] as number);
			x1 = Math.max(x1, own.P[i] as number);
			z0 = Math.min(z0, own.P[i + 2] as number);
			z1 = Math.max(z1, own.P[i + 2] as number);
		}
		const rumbles = new Points();
		for (const g of out) {
			if (!g.tris || !g.name.startsWith(KERB) || g.name.startsWith(ownKerbs)) continue;
			for (let i = 0; i < g.tris.length; i += 3) {
				const x = g.tris[i] as number;
				const z = g.tris[i + 2] as number;
				if (x >= x0 - reach && x <= x1 + reach && z >= z0 - reach && z <= z1 + reach) rumbles.add(x, g.tris[i + 1] as number, z);
			}
		}
		if (!rumbles.size) continue;
		const lift = liftOf(rumbles, own, width);
		out[at] = { ...road, tris: raised(road.tris, lift) };
		// (its own rumbles: up with it)
		out.forEach((g, i) => {
			if (g.tris && g.name.startsWith(ownKerbs)) out[i] = { ...g, tris: raised(g.tris, lift) };
		});
		// (the other rumbles' feet over it, along its edge: as high as it there; the merge takes a rumble's height where the two meet. A foot: a point of a
		// rumble over the path, lower than it, within FOOT of one of the rumble's as high as it, its top)
		const top = new Surface((out[at] as Region).tris as Float64Array);
		const foot = (x: number, z: number, y: number) => {
			const t = top.y(x, z);
			return !Number.isNaN(t) && t > y && rumbles.highest(x, z, FOOT) >= t - LEVEL_TOL ? t : Number.NEGATIVE_INFINITY;
		};
		out.forEach((g, i) => {
			if (!g.tris || !g.name.startsWith(KERB) || g.name.startsWith(ownKerbs)) return;
			const up = footsRaised(g.tris, foot);
			if (up) out[i] = { ...g, tris: up };
		});
	}
	return out;
}
