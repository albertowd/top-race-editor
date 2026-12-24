// The track's floor made by the engine (TRACK_FORMAT's track/models; the track's merge_floor.py, in the editor's layers): the hand-made floors of its models
// laid on the place (drape_track's rule: a paved top ROAD over the ground, the grass on it, an old kerb moved by what the ground moved under it), merged with
// the roads described (roads.json: each made from its description, its rumbles over all), the ground the place's, over a window round all of it; each region's
// mesh written back into the model its region came from, in its material, one normal at each point across the seams. The hand-made ground (the near ground, its
// old strips) gives way to the place's.

import { ClipType } from "clipper2-js";
import type { SurfaceRoughness } from "../domain/types";
import { type Bumps, bumpAt } from "../editing/bumps";
import { bumped } from "./bumpsfile";
import { type Kn5Model, meshNode } from "./floorwrite";
import { type Kn5, type Kn5Mesh, type Mat4, VERT } from "./kn5tree";
import { above } from "./layer";
import { type Filler, type MergeOptions, type Mesh, merge, type Pt, polysOf, type Region, toPaths } from "./merge";
import { meshes, triangles } from "./mesh";
import { byCodePoint } from "./order";
import { KERB_MATERIALS, kerbGeometry, pictureAspects, type Roads } from "./paint";
import { type PlaceHost, placeOf } from "./placehost";
import { inside, edgeDistance as toEdge } from "./polygon";
import { asBuilt, fine, mesh, priority, type RoadDesc, type RoadMesh } from "./roads";
import { crop, roadsTop } from "./roadshost";
import { roughnessOf } from "./roughness";
import { levelWithRumbles } from "./rumblelevel";
import { Surface } from "./surface";
import type { Box } from "./tiles";
import type { Triangle } from "./triangle";

/** names a floor's meshes start with (merge_floor's FLOOR); the far ground's; those the merge leaves out */
const FLOOR = ["1ROAD", "1KERB", "1GRASS", "GRASS", "KERB"];
const FAR = ["GRASS_1", "FAR_GROUND"];
const DROP = ["1GRASS_EDGE_RAMP", "GRASS_FOLDS", "SKIRT_", "KERB_BED_SKIRT_", "1ROAD_KERB_E_"];
const SIDE = /^KERB_.*_SIDE$/;
/** the track's ground, and the old strips in it (build_paths' GROUND, FILLER) */
export const GROUND = "1GRASS_0";
const FILLER = "1GRASS_PATHS";
/** metres a road lies over the ground (drape_track's ROAD) */
export const ROAD = 0.02;
/** a face is a top when its normal rises at least this much of its length (merge_floor's UP) */
const UP = 0.3;
/** metres round the floors the window reaches */
const NEAR = 6;
/** metres between the ground's own points */
const SPACING = 2;

export type FloorKind = "road" | "drop" | "ground" | "far" | "kerb" | "paved" | "grass";

/** What a mesh is in the merge (merge_floor's kind): null, not a floor. */
export function floorKind(name: string, described: Set<string>): FloorKind | null {
	const u = name.toUpperCase();
	if (!FLOOR.some((p) => u.startsWith(p))) return null;
	if (FAR.some((p) => u.startsWith(p))) return "far";
	if (described.has(name)) return "road";
	if (DROP.some((p) => name.startsWith(p)) || SIDE.test(name)) return "drop";
	if (name === GROUND || new RegExp(String.raw`^${GROUND}_\d+$`).test(name) || name === FILLER) return "ground";
	if (name.startsWith("1ROAD_KERB_") && !name.startsWith("1ROAD_KERB_BED_")) return "kerb";
	if (["1ROAD", "1KERB", "KERB"].some((p) => u.startsWith(p))) return "paved";
	return "grass";
}

/** The paved and the grass among themselves: a kerb's bed first, the paving, then by name (merge_floor's order_key). */
function orderKey(name: string): [number, string] {
	if (name.includes("KERB_BED") || name.includes("KERB_FILL")) return [0, name];
	if (name.startsWith("1KERB")) return [1, name];
	return [2, name];
}

/** A mesh's tops: its triangles facing up (nine numbers each), their corners' mapping (six each). */
function tops(n: Kn5Mesh, m: Mat4): { T: Float64Array; UV: Float64Array } {
	const all = triangles(n, m);
	const T: number[] = [];
	const UV: number[] = [];
	for (let f = 0; f < n.faces.length / 3; f++) {
		const c = [n.faces[f * 3] as number, n.faces[f * 3 + 1] as number, n.faces[f * 3 + 2] as number];
		if (c[0] === c[1] || c[1] === c[2] || c[0] === c[2]) continue;
		const t = all.subarray(f * 9, f * 9 + 9);
		const ux = (t[3] as number) - (t[0] as number);
		const uy = (t[4] as number) - (t[1] as number);
		const uz = (t[5] as number) - (t[2] as number);
		const vx = (t[6] as number) - (t[0] as number);
		const vy = (t[7] as number) - (t[1] as number);
		const vz = (t[8] as number) - (t[2] as number);
		const nx = uy * vz - uz * vy;
		const ny = uz * vx - ux * vz;
		const nz = ux * vy - uy * vx;
		if (ny < UP * Math.hypot(nx, ny, nz)) continue;
		T.push(...t);
		for (const v of c) UV.push(n.verts[v * 11 + 6] as number, n.verts[v * 11 + 7] as number);
	}
	return { T: Float64Array.from(T), UV: Float64Array.from(UV) };
}

/** A floor's tops laid on the place (drape_track's rule): paved ROAD over the ground, grass on it, an old kerb (and anything else) moved by what the ground
 * moved under it from the hand-made ground. */
function laid(
	T: Float64Array,
	kind: FloorKind,
	ground: (x: number, z: number) => number,
	before: Surface | null,
	carried: ((x: number, z: number) => number | null) | null = null,
) {
	const out = Float64Array.from(T);
	for (let i = 0; i < out.length; i += 3) {
		const x = out[i] as number;
		const z = out[i + 2] as number;
		const g = ground(x, z);
		// (ROAD over the ground along its normal: layer.ts)
		if (kind === "paved") out[i + 1] = above(ground, x, z, ROAD);
		else if (kind === "grass") out[i + 1] = g;
		else {
			// (an old kerb, driven on: by what the road beside it moved, carried out to it (drape_track's); else by what the ground moved under it)
			const c = carried?.(x, z) ?? null;
			const b = before?.y(x, z) ?? Number.NaN;
			out[i + 1] = (out[i + 1] as number) + (c ?? (Number.isNaN(b) ? 0 : g - b));
		}
	}
	return out;
}

/** metres from the roads their change is carried out to (drape_track's CARRY) */
const CARRY = 12;

/** What the roads moved, carried out from them (drape_track's: the kerbs move as the roads round them moved): at a point, the change at the nearest point of
 * the roads' hand-made meshes (their points, from where the mesh had them to where the road as built lies there), within CARRY; null farther. */
function carriedChange(old: Float64Array[], built: Surface): (x: number, z: number) => number | null {
	const C = 4;
	const cells = new Map<string, number[]>();
	const pts: number[] = [];
	for (const T of old)
		for (let i = 0; i < T.length; i += 3) {
			const [x, y, z] = [T[i] as number, T[i + 1] as number, T[i + 2] as number];
			const now = built.y(x, z);
			if (Number.isNaN(now)) continue;
			const k = `${Math.floor(x / C)},${Math.floor(z / C)}`;
			const l = cells.get(k) ?? [];
			l.push(pts.length);
			cells.set(k, l);
			pts.push(x, z, now - y);
		}
	const reach = Math.ceil(CARRY / C);
	return (x, z) => {
		const cell: [number, number] = [Math.floor(x / C), Math.floor(z / C)];
		let near: [number, number | null] = [CARRY, null];
		for (let r = 0; r <= reach; r++) {
			// (rings of cells out to the nearest found: a point found closer than the next ring's nearest is it)
			near = nearerChange(cells, pts, x, z, cell, r, near);
			if (near[1] !== null && near[0] <= r * C) break;
		}
		return near[1];
	};
}

/** The nearest to (x, z) of the points (x, z, change: three numbers each) filed in the cells r rings out from cell (cx, cz), nearer than the nearest found
 * before: how far, its change; else the nearest before. */
function nearerChange(
	cells: Map<string, number[]>,
	pts: number[],
	x: number,
	z: number,
	[cx, cz]: [number, number],
	r: number,
	found: [number, number | null],
): [number, number | null] {
	let [best, d] = found;
	for (let i = cx - r; i <= cx + r; i++)
		for (let j = cz - r; j <= cz + r; j++) {
			if (Math.max(Math.abs(i - cx), Math.abs(j - cz)) !== r) continue;
			for (const k of cells.get(`${i},${j}`) ?? []) {
				const e = Math.hypot((pts[k] as number) - x, (pts[k + 1] as number) - z);
				if (e < best) {
					best = e;
					d = pts[k + 2] as number;
				}
			}
		}
	return [best, d];
}

/** Triangles within margin of a box (merge_floor's crop). */
function cropTris(T: Float64Array, UV: Float64Array, w: Box, margin = 2) {
	const t: number[] = [];
	const u: number[] = [];
	for (let f = 0; f < T.length / 9; f++) {
		const xs = [T[f * 9] as number, T[f * 9 + 3] as number, T[f * 9 + 6] as number];
		const zs = [T[f * 9 + 2] as number, T[f * 9 + 5] as number, T[f * 9 + 8] as number];
		if (Math.max(...xs) < w.x0 - margin || Math.min(...xs) > w.x1 + margin) continue;
		if (Math.max(...zs) < w.z0 - margin || Math.min(...zs) > w.z1 + margin) continue;
		t.push(...T.subarray(f * 9, f * 9 + 9));
		u.push(...UV.subarray(f * 6, f * 6 + 6));
	}
	return { tris: Float64Array.from(t), uvs: Float64Array.from(u) };
}

/** metres from a road's edge an old kerb's top lies, for it to go (build_kerbs' OLD_NEAR) */
const OLD_NEAR = 2;

/** The old kerbs along the roads that have rumbles described (build_kerbs' old_kerbs): their names (each the base after 1ROAD_KERB_), from their tops within
 * OLD_NEAR of such a road's edge (the median of every seventh point). */
export function oldKerbs(models: Kn5[], roads: RoadDesc[]): Set<string> {
	const segs = kerbedEdges(roads);
	const out = new Set<string>();
	if (!segs.length) return out;
	// (filed by cells: a point's distance looked for within the cells round it, OLD_NEAR or more is far)
	const cells = edgeCells(segs);
	const near = (x: number, z: number) => edgeDistance(segs, cells, x, z);
	for (const k of models)
		for (const [n, m] of meshes(k)) {
			const nm = n.name;
			if (!nm.startsWith("1ROAD_KERB_") || nm.startsWith("1ROAD_KERB_E_") || nm.startsWith("1ROAD_KERB_BED_")) continue;
			if (!n.faces.length) continue;
			if (medianDistance(triangles(n, m), near) < OLD_NEAR) out.add(nm.slice("1ROAD_KERB_".length));
		}
	return out;
}

/** metres a side of the cells the roads' edges are filed in, for an old kerb's distance from them */
const EDGE_CELL = 4;

/** The edges of the roads that have rumbles described (none laid along another): each one's outline, its left side out and its right back, as segments (x0,
 * z0, x1, z1: four numbers each). */
function kerbedEdges(roads: RoadDesc[]): number[] {
	const segs: number[] = [];
	for (const r of roads as (RoadDesc & { kerbs?: unknown[]; along?: unknown })[]) {
		if (!r.kerbs?.length || r.along) continue;
		const f = fine(r);
		const ring: [number, number][] = [];
		for (let i = 0; i < f.mx.length; i++)
			ring.push([(f.mx[i] as number) + (f.lx[i] as number) * (f.wl[i] as number), (f.mz[i] as number) + (f.lz[i] as number) * (f.wl[i] as number)]);
		for (let i = f.mx.length - 1; i >= 0; i--)
			ring.push([(f.mx[i] as number) - (f.lx[i] as number) * (f.wr[i] as number), (f.mz[i] as number) - (f.lz[i] as number) * (f.wr[i] as number)]);
		for (let i = 0; i < ring.length; i++) {
			const a = ring[i] as [number, number];
			const b = ring[(i + 1) % ring.length] as [number, number];
			segs.push(a[0], a[1], b[0], b[1]);
		}
	}
	return segs;
}

/** Segments filed by the cells their boxes cover: each cell's segments (where they start in segs). */
function edgeCells(segs: number[]): Map<string, number[]> {
	const C = EDGE_CELL;
	const cells = new Map<string, number[]>();
	for (let s = 0; s < segs.length; s += 4) {
		const [x0, z0, x1, z1] = [segs[s] as number, segs[s + 1] as number, segs[s + 2] as number, segs[s + 3] as number];
		for (let gx = Math.floor(Math.min(x0, x1) / C); gx <= Math.floor(Math.max(x0, x1) / C); gx++)
			for (let gz = Math.floor(Math.min(z0, z1) / C); gz <= Math.floor(Math.max(z0, z1) / C); gz++) {
				const k = `${gx},${gz}`;
				const l = cells.get(k);
				if (l) l.push(s);
				else cells.set(k, [s]);
			}
	}
	return cells;
}

/** How far a point is from the nearest of the segments filed in its cell and those round it (Infinity where none is). */
function edgeDistance(segs: number[], cells: Map<string, number[]>, x: number, z: number): number {
	let best = Infinity;
	const gx = Math.floor(x / EDGE_CELL);
	const gz = Math.floor(z / EDGE_CELL);
	for (let i = gx - 1; i <= gx + 1; i++)
		for (let j = gz - 1; j <= gz + 1; j++)
			for (const s of cells.get(`${i},${j}`) ?? []) {
				const [x0, z0, x1, z1] = [segs[s] as number, segs[s + 1] as number, segs[s + 2] as number, segs[s + 3] as number];
				const dx = x1 - x0;
				const dz = z1 - z0;
				const l2 = dx * dx + dz * dz;
				const t = l2 ? Math.min(1, Math.max(0, ((x - x0) * dx + (z - z0) * dz) / l2)) : 0;
				best = Math.min(best, Math.hypot(x - x0 - t * dx, z - z0 - t * dz));
			}
	return best;
}

/** The median of how far every seventh point of a mesh's triangles (nine numbers each) is, by the distance given. */
function medianDistance(T: Float64Array, far: (x: number, z: number) => number): number {
	const d: number[] = [];
	for (let i = 0; i < T.length / 3; i += 7) d.push(far(T[i * 3] as number, T[i * 3 + 2] as number));
	d.sort((a, b) => a - b);
	// (numpy's median: the middle two's mean where there is an even number)
	const h = d.length / 2;
	return d.length % 2 ? (d[Math.floor(h)] as number) : ((d[h - 1] as number) + (d[h] as number)) / 2;
}

/** Whether a mesh is one of an old kerb's parts (build_kerbs' parts_of; base: its name after 1ROAD_KERB_). */
export function partsOf(base: string, name: string): boolean {
	const nm = name.startsWith("SKIRT_") ? name.slice("SKIRT_".length) : name;
	const bed = `KERB_BED_SKIRT_${base}_`;
	return (
		nm === `1ROAD_KERB_${base}` ||
		nm === `KERB_${base}_SIDE` ||
		nm === `1GRASS_KERB_BED_${base}` ||
		nm === `1GRASS_KERB_FILL_${base}` ||
		(nm.startsWith(bed) && ["GRASS", "ASPHALT"].includes(nm.slice(bed.length))) ||
		nm === `1ROAD_KERB_BED_${base}` ||
		nm.startsWith(`1ROAD_KERB_BED_${base}_`)
	);
}

/** Where each region's mesh goes: its model, the node it takes after (its flags), its material's name. */
export interface Owner {
	model: string;
	template: Kn5Mesh | null;
	material: string;
	/** the meshes it takes the place of in its model, by name */
	replaces: string[];
	/** grass grows on it (the ground, where no hand-made ground says) */
	grass?: boolean;
}

/** What is paved on the far ground: an area's outline, its picture's metres and its material, by its name. */
export interface FarPaving {
	name: string;
	points: [number, number][];
	metres: number;
	material: string;
}

/** The far ground's: how far out, its triangulator; its heights, its pictures and how its points spread, where given. */
export interface FarOptions {
	area: [[number, number], [number, number]];
	triangle: Triangle;
	/** its heights (by default the place's ground) */
	height?: (x: number, z: number) => number;
	/** its pictures, finest first, each over its area in its material: a face in the finest that has all of it, a mesh each (FAR_GROUND, FAR_GROUND_2 and
	 * on). None: one mesh, mapped over the area, in the hand-made far ground's material or the ground's */
	pictures?: { area: [[number, number], [number, number]]; material: string }[];
	/** its points FAR_STEP apart near, as far apart as grow times how far out they are past that (none: FAR_STEP all over) */
	grow?: number;
	/** the paved areas: what of them is past the window is cut out of the far ground, in their own material */
	paved?: FarPaving[];
}

export interface FloorOptions {
	project: string;
	/** the floors' models (by default the track's hand-made: source/models), by file */
	models: Record<string, Kn5>;
	roads: RoadDesc[];
	terrain?: string;
	/** the model the rumbles go into (by default the one holding old kerbs, else the first) */
	rumbles?: string;
	/** given, the regions handed to it and nothing merged nor written */
	regionsOnly?: (regions: Region[], window: Box) => Promise<void> | void;
	/** only so much of the map merged (by default round every road and floor): a look at one place */
	window?: Box;
	/** the far ground made again round the merged floor, out to area (the land round the track's pictures: x and z, metres), by the triangulator given */
	far?: FarOptions;
	/** the floors the editor makes besides the roads (its paved areas), by their meshes' names: merged as paving. Every other floor of the models (old paving,
	 * grass, kerbs) is out: the floor is the roads, the rumbles, these and the ground. Not given: the old floors laid and merged as they were */
	own?: string[];
	/** the ground's material and its picture's mapping, where no hand-made ground gives them */
	ground?: { material: string; uv: (x: number, z: number) => [number, number] };
	/** the roads' bumps made by hand: every point of the floor as merged moved by them where it is */
	bumps?: Bumps;
	/** the roads' surface made imperfect all over (roughness.ts): with the bumps, every point moved by it */
	surface?: SurfaceRoughness;
	log?: (line: string) => void;
}

export interface FloorMade {
	window: Box;
	/** each model's merged meshes, by name (merged_floors.json) */
	merged: Record<string, string[]>;
	regions: number;
	faces: number;
	meshes: Record<string, Mesh>;
	owners: Record<string, Owner>;
	/** the far ground, where made */
	far?: Mesh;
}

/** A hand-made floor's meshes of one name in one model, as the merge takes them: its kind, its model's file, its first node, each part with where it stands. */
type FoundFloor = { kind: FloorKind; file: string; node: Kn5Mesh; parts: [Kn5Mesh, Mat4][] };

/** A hand-made floor laid on the place: its name, its model's file, its node, its tops (nine numbers each) and their mapping (six each). */
type LaidFloor = { name: string; file: string; node: Kn5Mesh; T: Float64Array; UV: Float64Array };

/** The hand-made floors laid on the place, by kind. */
type LaidFloors = Record<"kerb" | "paved" | "grass", LaidFloor[]>;

/** A road described, as built. */
type BuiltRoad = { name: string; m: RoadMesh };

/** What the floor is made with: the models, their files, the names of the roads described, the place's ground, the log. */
interface FloorRun {
	models: Record<string, Kn5>;
	files: string[];
	described: Set<string>;
	ground: (x: number, z: number) => number;
	log: (line: string) => void;
}

/** The regions gathered for the merge, where each one's mesh goes, the window they are cropped to, the roads described by name. */
interface Gathering {
	regions: Region[];
	owners: Record<string, Owner>;
	window: Box;
	roads: Record<string, RoadDesc>;
	/** the hand-made floors are the editor's own (its paved areas) only */
	own?: boolean;
}

/** The names of the roads described and of the meshes they say they are made in. */
function describedNames(roads: Record<string, RoadDesc>, list: RoadDesc[]): Set<string> {
	return new Set<string>([
		...Object.keys(roads),
		...list.flatMap((r) => {
			const m = (r as unknown as { mesh?: unknown }).mesh;
			return typeof m === "string" ? [m] : [];
		}),
	]);
}

/** What a mesh is in the merge, an old kerb's part dropped (gone: the old kerbs' names); null, not a floor. */
function mergeKind(name: string, described: Set<string>, gone: Set<string>): FloorKind | null {
	const kind = floorKind(name, described);
	if (!kind) return null;
	return kind !== "road" && kind !== "drop" && [...gone].some((b) => partsOf(b, name)) ? "drop" : kind;
}

/** The models' floors, by kind, model and name, and the hand-made ground's tops (what the hand-made floors were laid on). */
function findFloors(run: FloorRun, gone: Set<string>): { found: Map<string, FoundFloor>; groundTops: Float64Array[] } {
	const groundTops: Float64Array[] = [];
	const found = new Map<string, FoundFloor>();
	for (const f of run.files) {
		for (const [n, m] of meshes(run.models[f] as Kn5)) {
			if (!n.faces.length) continue;
			const kind = mergeKind(n.name, run.described, gone);
			if (!kind) continue;
			if (kind === "ground") groundTops.push(tops(n, m).T);
			const key = `${kind}|${f}|${n.name}`;
			const g = found.get(key) ?? { kind, file: f, node: n, parts: [] };
			g.parts.push([n, m]);
			found.set(key, g);
		}
	}
	return { found, groundTops };
}

/** Arrays of numbers one after another, in one. */
function joined(parts: Float64Array[]): Float64Array {
	const all = new Float64Array(parts.reduce((a, t) => a + t.length, 0));
	let at = 0;
	for (const t of parts) {
		all.set(t, at);
		at += t.length;
	}
	return all;
}

/** The roads as built, as triangles (nine numbers each). */
function builtTriangles(built: BuiltRoad[]): Float64Array {
	return joined(
		built.map(({ m }) => {
			const T = new Float64Array(m.F.length * 3);
			for (let k = 0; k < m.F.length; k++) T.set(m.P.subarray((m.F[k] as number) * 3, (m.F[k] as number) * 3 + 3), k * 3);
			return T;
		}),
	);
}

/** The hand-made floors laid on the place (by lay), by kind; those out, to be emptied in their models (the roads described, the dropped, the ground, and an old
 * floor the editor does not make: own, the floors it makes, where given); how many old floors are out. */
function layFloors(
	found: Map<string, FoundFloor>,
	own: Set<string> | null,
	lay: (T: Float64Array, kind: FloorKind) => Float64Array,
): { groups: LaidFloors; dropped: { file: string; name: string }[]; old: number } {
	const groups: LaidFloors = { kerb: [], paved: [], grass: [] };
	const dropped: { file: string; name: string }[] = [];
	let old = 0;
	for (const g of found.values()) {
		// (an old floor the editor does not make: out, emptied as the rest it replaces)
		const leftover = own !== null && g.kind !== "far" && !own.has(g.node.name);
		if (leftover && (g.kind === "kerb" || g.kind === "paved" || g.kind === "grass")) old++;
		if (g.kind === "road" || g.kind === "drop" || g.kind === "ground" || g.kind === "far" || leftover) {
			if (g.kind !== "far") dropped.push({ file: g.file, name: g.node.name });
			continue;
		}
		const kind = g.kind;
		const ts = g.parts.map(([n, m]) => tops(n, m));
		const T = joined(ts.map((t) => lay(t.T, kind)));
		const UV = joined(ts.map((t) => t.UV));
		if (T.length) groups[kind].push({ name: g.node.name, file: g.file, node: g.node, T, UV });
	}
	return { groups, dropped, old };
}

/** The window round every road and floor, NEAR out, in whole metres. */
function windowRound(built: BuiltRoad[], groups: LaidFloors): Box {
	const w = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
	const take = (P: ArrayLike<number>) => {
		for (let i = 0; i < P.length; i += 3) {
			w.x0 = Math.min(w.x0, P[i] as number);
			w.x1 = Math.max(w.x1, P[i] as number);
			w.z0 = Math.min(w.z0, P[i + 2] as number);
			w.z1 = Math.max(w.z1, P[i + 2] as number);
		}
	};
	for (const { m } of built) take(m.P);
	for (const k of Object.values(groups)) for (const g of k) take(g.T);
	return {
		x0: Math.floor(w.x0 - NEAR),
		z0: Math.floor(w.z0 - NEAR),
		x1: Math.ceil(w.x1 + NEAR),
		z1: Math.ceil(w.z1 + NEAR),
	};
}

/** The rumbles of the roads described (none laid along another) as regions, over all: in the model the rumbles go into. */
function addRumbles(
	cx: Gathering,
	built: BuiltRoad[],
	kerbModel: string,
	top: (x: number, z: number) => number,
	aspects: Record<string, number>,
	ground: (x: number, z: number) => number,
) {
	for (const { name } of built) {
		const r = cx.roads[name] as RoadDesc & { along?: unknown; kerbs?: unknown[] };
		if (r.along) continue;
		const num = name.replace(/^1(ROAD|KERB)_/, "");
		((r.kerbs ?? []) as Parameters<typeof kerbGeometry>[1][]).forEach((k, i) => {
			for (const g of kerbGeometry(r as never, k, cx.roads as Roads, top, (m) => aspects[m], ground)) {
				const c = crop({ P: g.P, U: g.U, F: g.F }, cx.window);
				if (!c) continue;
				const rn = `1ROAD_KERB_E_${num}_${i}${g.suffix}`;
				cx.regions.push({ name: rn, ...c });
				cx.owners[rn] = { model: kerbModel, template: null, material: g.material, replaces: [] };
			}
		});
	}
}

/** The roads described as regions: each in the model holding its mesh (by its name, or the mesh it says), in its material. */
function addRoads(cx: Gathering, built: BuiltRoad[], roadModel: (name: string) => string) {
	for (const { name, m } of built) {
		const c = crop(m, cx.window);
		if (!c) continue;
		cx.regions.push({ name, ...c });
		const r = cx.roads[name] as RoadDesc & { material?: string; mesh?: string };
		const model = roadModel(r.mesh ?? name);
		cx.owners[name] = { model, template: null, material: r.material ?? "Tarmac Dark", replaces: [] };
	}
}

/** The hand-made floors laid as regions, the old kerbs, the paved, the grass, each by orderKey: each in its own model after its own node (a name already taken:
 * its model's after it). */
function addFloors(cx: Gathering, groups: LaidFloors, models: Record<string, Kn5>) {
	const names = new Set(cx.regions.map((r) => r.name));
	for (const kind of ["kerb", "paved", "grass"] as const) {
		const sorted = [...groups[kind]].sort((a, b) => {
			const [ka, na] = orderKey(a.name);
			const [kb, nb] = orderKey(b.name);
			return ka - kb || byCodePoint(na, nb);
		});
		for (const g of sorted) {
			const c = cropTris(g.T, g.UV, cx.window);
			if (!c.tris.length) {
				// (all of it past the window: on the far ground, where there is one; not left flat where it was drawn)
				if (cx.own) g.node.faces = new Uint16Array(0);
				continue;
			}
			const rn = names.has(g.name) ? `${g.name}@${g.file}` : g.name;
			names.add(rn);
			cx.regions.push({ name: rn, ...c });
			const k = models[g.file] as Kn5;
			cx.owners[rn] = {
				model: g.file,
				template: g.node,
				material: k.materials[g.node.material]?.name ?? "",
				replaces: [g.name],
			};
		}
	}
}

/** The ground as a region, under all: in the model holding the hand-made ground, after it (else in the first model, in the ground given); its model and node. */
function addGround(cx: Gathering, run: FloorRun, given: FloorOptions["ground"]): { model: string; node: Kn5Mesh | null } {
	const { models, files, ground } = run;
	const groundModel = files.find((f) => meshes(models[f] as Kn5).some(([n]) => n.name === GROUND)) ?? (files[0] as string);
	const groundAt = meshes(models[groundModel] as Kn5).find(([n]) => n.name === GROUND);
	const groundNode = groundAt?.[0] ?? null;
	// (mapped as the ground it takes the place of was: a picture over the whole place (the satellite's) stays one picture; none, or not mapped flat: a picture
	// every 50 m)
	const uv = (groundAt && flatMapping(groundAt[0], groundAt[1])) ?? given?.uv ?? ((x: number, z: number): [number, number] => [x / 50, z / 50]);
	cx.regions.push({ name: GROUND, ground: { height: ground, uv, spacing: SPACING } });
	cx.owners[GROUND] = {
		model: groundModel,
		template: groundNode,
		material: groundNode ? ((models[groundModel] as Kn5).materials[groundNode.material]?.name ?? "") : (given?.material ?? "Grass"),
		replaces: [GROUND],
		// (grass on the ground made here: the hand-made one said so itself)
		...(groundNode ? {} : { grass: true }),
	};
	return { model: groundModel, node: groundNode };
}

/** The merged floor's points moved by the bumps made by hand and the surface's roughness, where there are any. */
function bumpFloor(result: Record<string, Mesh>, o: FloorOptions, log: (line: string) => void) {
	const rough = roughnessOf(o.roads, o.surface);
	if (!o.bumps && !rough) return;
	const hand = o.bumps;
	const n = bumped(result, (x, z) => (hand ? bumpAt(hand, x, z) : 0) + (rough ? rough(x, z) : 0));
	if (n) log(`the bumps${rough ? " and the surface's roughness" : ""}: ${n} points of the floor moved`);
}

/** The far ground made again round the merged floor, in place of the hand-made one (emptied): in its model, under its first mesh's name; with none, in the
 * ground's model (at: its model, node and material). Over pictures of its own: a mesh on each (FAR_GROUND, FAR_GROUND_2 and on), cast no shadow. */
function writeFarGround(
	run: FloorRun,
	far: FarOptions,
	result: Record<string, Mesh>,
	window: Box,
	at: { model: string; node: Kn5Mesh | null; material: string },
): Mesh {
	const { models, files, described } = run;
	const fars = files.flatMap((f) => meshes(models[f] as Kn5).flatMap(([n]) => (floorKind(n.name, described) === "far" ? [[f, n] as const] : [])));
	const paved = far.paved ?? [];
	const whole = farGround(
		result,
		window,
		far.area,
		far.height ?? run.ground,
		far.triangle,
		far.grow,
		paved.map((a) => a.points),
	);
	const g = { P: whole.P, UV: whole.UV, F: whole.F.filter((_, i) => (whole.on[Math.floor(i / 3)] as number) < 0) };
	layFarPaving(run, whole, paved);
	const [file, template] = fars[0] ?? [at.model, at.node];
	for (const [, n] of fars) n.faces = new Uint16Array(0);
	const k = models[file] as Kn5;
	const pictures = far.pictures ?? [];
	if (pictures.length) {
		const parts = byPicture(g, pictures);
		parts.forEach((m, i) => {
			if (!m.F.length) return;
			const node = meshNode(k, i ? `FAR_GROUND_${i + 1}` : "FAR_GROUND", m, (pictures[i] as { material: string }).material, null, models);
			node.cast_shadows = 0;
			k.root.children.push(node);
		});
		run.log(
			`the far ground: ${g.P.length / 3} points, ${g.F.length / 3} faces, out to the land round it; ${parts.map((m) => m.F.length / 3).join(" + ")} faces on its pictures`,
		);
		return whole;
	}
	const name = template?.name ?? "GRASS_1";
	const material = template ? (k.materials[template.material]?.name ?? "") : at.material;
	k.root.children.push(meshNode(k, name, g, material, template ?? null, models));
	run.log(`the far ground: ${g.P.length / 3} points, ${g.F.length / 3} faces, out to the land round it`);
	return whole;
}

/** The paved areas' faces of the far ground, each area's a mesh in the floor's model by its name (the rest of it is on the floor as merged, where it has any
 * there). */
function layFarPaving(run: FloorRun, g: { P: Float64Array; F: Int32Array; on: Int32Array }, paved: FarPaving[]) {
	const faces: number[][] = paved.map(() => []);
	g.on.forEach((a, f) => {
		if (a >= 0) (faces[a] as number[]).push(g.F[f * 3] as number, g.F[f * 3 + 1] as number, g.F[f * 3 + 2] as number);
	});
	const k = run.models[run.files[0] as string] as Kn5;
	paved.forEach((a, i) => {
		if (!faces[i]?.length) return;
		const m = facesOf(g.P, faces[i], (x, z) => [x / a.metres, z / a.metres]);
		k.root.children.push(meshNode(k, `1ROAD_${a.name}`, m, a.material, null, run.models));
	});
	const n = faces.filter((f) => f.length).length;
	if (n) run.log(`${n} paved areas on the far ground`);
}

/** Some of a mesh's faces (its points' indices, three each) as a mesh of their own, its points mapped by uv. */
function facesOf(from: Float64Array, faces: number[], uv: (x: number, z: number) => [number, number]): Mesh {
	const own = new Map<number, number>();
	const F = Int32Array.from(faces, (v) => {
		let n = own.get(v);
		if (n === undefined) {
			n = own.size;
			own.set(v, n);
		}
		return n;
	});
	const P = new Float64Array(own.size * 3);
	const UV = new Float64Array(own.size * 2);
	for (const [v, n] of own) {
		const x = from[v * 3] as number;
		const z = from[v * 3 + 2] as number;
		P.set([x, from[v * 3 + 1] as number, z], n * 3);
		UV.set(uv(x, z), n * 2);
	}
	return { P, UV, F };
}

/** A far ground's faces on its pictures (finest first): each face in the finest whose area has all its corners (the last where none has), a mesh each, its
 * points mapped over that picture (its first pixel at x max, z max). */
export function byPicture(g: { P: Float64Array; F: Int32Array }, pictures: { area: [[number, number], [number, number]] }[]): Mesh[] {
	const has = ([[xa, xb], [za, zb]]: [[number, number], [number, number]], v: number) => {
		const x = g.P[v * 3] as number;
		const z = g.P[v * 3 + 2] as number;
		return x >= xa - 1e-6 && x <= xb + 1e-6 && z >= za - 1e-6 && z <= zb + 1e-6;
	};
	const faces: number[][] = pictures.map(() => []);
	for (let f = 0; f < g.F.length; f += 3) {
		const c = [g.F[f] as number, g.F[f + 1] as number, g.F[f + 2] as number];
		const i = pictures.findIndex((p) => c.every((v) => has(p.area, v)));
		(faces[i < 0 ? pictures.length - 1 : i] as number[]).push(...c);
	}
	return pictures.map((p, i) => {
		const [[xa, xb], [za, zb]] = p.area;
		return facesOf(g.P, faces[i] as number[], (x, z) => [(xb - x) / (xb - xa), (zb - z) / (zb - za)]);
	});
}

/** Each model's merged meshes, by name (a region's name before its @), in order. */
function mergedNames(owners: Record<string, Owner>, result: Record<string, Mesh>): Record<string, string[]> {
	const merged: Record<string, string[]> = {};
	for (const [rn, own] of Object.entries(owners)) {
		if (!result[rn]) continue;
		const list = merged[own.model] ?? [];
		list.push(rn.split("@")[0] as string);
		merged[own.model] = list;
	}
	for (const v of Object.values(merged)) v.sort(byCodePoint);
	return merged;
}

/** The floor merged, each model given its meshes (the models changed in place). */
export async function buildFloor(host: PlaceHost, filler: Filler, o: FloorOptions, more: Omit<MergeOptions, "cache" | "log"> = {}): Promise<FloorMade> {
	const log = o.log ?? (() => {});
	const roads = Object.fromEntries(o.roads.map((r) => [r.name, r])) as Record<string, RoadDesc>;
	const described = describedNames(roads, o.roads);
	const place = await placeOf(host, o.project, o.terrain);
	const ground = place.ground.y.bind(place.ground);
	// (the hand-made ground: what the hand-made floors were laid on, to move what stands on it by the change)
	const files = Object.keys(o.models);
	const run: FloorRun = { models: o.models, files, described, ground, log };
	// (the old kerbs along the roads with rumbles described, in any of the models: out, every part of them)
	const gone = o.roads.some((r) => (r as { kerbs?: unknown[] }).kerbs?.length) ? oldKerbs(Object.values(o.models), o.roads) : new Set<string>();
	const { found, groundTops } = findFloors(run, gone);
	const beforeT = joined(groundTops);
	const before = beforeT.length ? new Surface(beforeT) : null;
	// (the roads described, each made from its description on its own heights or the place's)
	const built: BuiltRoad[] = priority(roads as Roads).map((name) => {
		const rr = asBuilt(roads[name] as RoadDesc, roads as Roads);
		return { name, m: (rr.heights ? mesh(rr) : mesh(rr, ground)) as RoadMesh };
	});
	// (what the roads moved from their hand-made meshes to as built: carried out to the old kerbs beside them)
	const oldRoads = [...found.values()].filter((g) => g.kind === "road").flatMap((g) => g.parts.map(([n, m]) => triangles(n, m)));
	const builtT = builtTriangles(built);
	const carried = oldRoads.length && builtT.length ? carriedChange(oldRoads, new Surface(builtT)) : null;
	// (the hand-made floors laid on the place, by kind)
	const own = o.own ? new Set(o.own) : null;
	const { groups, dropped, old } = layFloors(found, own, (T, kind) => laid(T, kind, ground, before, carried));
	if (old) log(`${old} old floors out (not the editor's)`);
	// (the window: round every road and floor)
	const window: Box = o.window ?? windowRound(built, groups);
	// (the regions, in merge_floor's order: the rumbles over all, the roads described, the old kerbs, the paved, the grass, the ground)
	const cx: Gathering = { regions: [], owners: {}, window, roads, own: !!o.own };
	const { regions, owners } = cx;
	const firstModel = files[0] as string;
	const roadModel = (name: string) => files.find((f) => meshes(o.models[f] as Kn5).some(([n]) => n.name === name)) ?? firstModel;
	const kerbModel = o.rumbles ?? files.find((f) => meshes(o.models[f] as Kn5).some(([n]) => n.name.startsWith("1ROAD_KERB_"))) ?? firstModel;
	const top = roadsTop(built);
	// (the rumbles' pictures as long as they are: their proportions)
	const aspects = await pictureAspects(host.files, o.project, KERB_MATERIALS);
	addRumbles(cx, built, kerbModel, top, aspects, ground);
	addRoads(cx, built, roadModel);
	// (the roads that say so level with the rumbles beside them, laid as they are)
	regions.splice(0, regions.length, ...levelWithRumbles(regions, roads));
	addFloors(cx, groups, o.models);
	const groundAt = addGround(cx, run, o.ground);
	log(
		`${regions.length} regions: ${built.length} roads described, ${groups.kerb.length} old kerbs, ` +
			`${groups.paved.length} paved, ${groups.grass.length} grass; the window ${window.x1 - window.x0} by ${window.z1 - window.z0} m`,
	);
	// (only the regions, where asked: to look at them before a merge)
	if (o.regionsOnly) {
		await o.regionsOnly(regions, window);
		return { window, merged: {}, regions: regions.length, faces: 0, meshes: {}, owners };
	}
	const result = await merge(regions, window, filler, {
		...more,
		log: (s, ms) => log(`  ${s} ${(ms / 1000).toFixed(1)} s`),
	});
	// (the bumps made by hand: every point moved by them where it is, the same in each mesh, before anything is laid on it)
	bumpFloor(result, o, log);
	// (written: the meshes it takes the place of emptied, each region's mesh in its model, one normal at each point)
	writeFloor(o.models, result, owners, dropped);
	// (the far ground made again round it, in place of the hand-made one: in its model, under its first mesh's name)
	const farMesh = o.far ? writeFarGround(run, o.far, result, window, { ...groundAt, material: owners[GROUND]?.material ?? "" }) : undefined;
	return {
		window,
		merged: mergedNames(owners, result),
		regions: regions.length,
		faces: Object.values(result).reduce((a, m) => a + m.F.length / 3, 0),
		meshes: result,
		owners,
		far: farMesh,
	};
}

/** Where a point is, to a tenth of a millimetre over x and z: the same for the points two regions share. */
const pointKey = (x: number, z: number) => `${Math.round(x / 1e-4)},${Math.round(z / 1e-4)}`;

/** Each point's normal, by where it is (pointKey): the sum of the faces' round it, every mesh's, each face's up and as long as twice its area. */
function pointNormals(result: Record<string, Mesh>): Map<string, [number, number, number]> {
	const normals = new Map<string, [number, number, number]>();
	for (const m of Object.values(result))
		for (let f = 0; f < m.F.length; f += 3) {
			const [a, b, c] = [m.F[f] as number, m.F[f + 1] as number, m.F[f + 2] as number];
			const P = m.P;
			const ux = (P[b * 3] as number) - (P[a * 3] as number);
			const uy = (P[b * 3 + 1] as number) - (P[a * 3 + 1] as number);
			const uz = (P[b * 3 + 2] as number) - (P[a * 3 + 2] as number);
			const vx = (P[c * 3] as number) - (P[a * 3] as number);
			const vy = (P[c * 3 + 1] as number) - (P[a * 3 + 1] as number);
			const vz = (P[c * 3 + 2] as number) - (P[a * 3 + 2] as number);
			let n: [number, number, number] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
			if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
			for (const v of [a, b, c]) {
				const k = pointKey(P[v * 3] as number, P[v * 3 + 2] as number);
				const s = normals.get(k) ?? [0, 0, 0];
				normals.set(k, [s[0] + n[0], s[1] + n[1], s[2] + n[2]]);
			}
		}
	return normals;
}

/** The merged meshes into their models: those they replace (and those dropped) emptied, each region's mesh a node after its template, one normal at each point
 * (every face round it, across the seams). */
function writeFloor(models: Record<string, Kn5>, result: Record<string, Mesh>, owners: Record<string, Owner>, dropped: { file: string; name: string }[]) {
	// (one normal at each point, by where it is: a point two regions share is one)
	const normals = pointNormals(result);
	const normalAt = (x: number, z: number): [number, number, number] => {
		const s = normals.get(pointKey(x, z));
		if (!s) return [0, 1, 0];
		const l = Math.hypot(...s) || 1;
		return [s[0] / l, s[1] / l, s[2] / l];
	};
	const empty = (k: Kn5, name: string) => {
		for (const [n] of meshes(k)) if (n.name === name) n.faces = new Uint16Array(0);
	};
	for (const { file, name } of dropped) empty(models[file] as Kn5, name);
	for (const own of Object.values(owners)) for (const name of own.replaces) empty(models[own.model] as Kn5, name);
	for (const [rn, own] of Object.entries(owners)) {
		const m = result[rn];
		if (!m) continue;
		const k = models[own.model] as Kn5;
		const node = meshNode(k as Kn5Model, rn.split("@")[0] as string, m, own.material, own.template, models, normalAt);
		if (own.grass) node.grass = true;
		k.root.children.push(node);
	}
}

/** metres between the far ground's points (far_terrain's STEP) */
const FAR_STEP = 20;

/** metres from a window's edge a point is on it */
const ON_EDGE = 1e-6;

/** How far along a window's perimeter a point on its edge is, the way the ring round it goes: along z0, up x1, back along z1, down x0. */
function alongEdge({ x0, z0, x1, z1 }: Box, x: number, z: number): number {
	if (Math.abs(z - z0) < ON_EDGE) return x - x0;
	if (Math.abs(x - x1) < ON_EDGE) return x1 - x0 + (z - z0);
	if (Math.abs(z - z1) < ON_EDGE) return x1 - x0 + (z1 - z0) + (x1 - x);
	return 2 * (x1 - x0) + (z1 - z0) + (z1 - z);
}

/** The meshes' points on a window's edge (one at each place), round it the way the ring goes: by how far along its perimeter. */
function edgePoints(meshes: Record<string, Mesh>, window: Box): [number, number, number][] {
	const { x0, z0, x1, z1 } = window;
	const eps = ON_EDGE;
	const edge = new Map<string, [number, number, number]>();
	for (const m of Object.values(meshes))
		for (let i = 0; i < m.P.length; i += 3) {
			const [x, y, z] = [m.P[i] as number, m.P[i + 1] as number, m.P[i + 2] as number];
			if (Math.abs(x - x0) < eps || Math.abs(x - x1) < eps || Math.abs(z - z0) < eps || Math.abs(z - z1) < eps)
				edge.set(`${x.toFixed(6)},${z.toFixed(6)}`, [x, y, z]);
		}
	return [...edge.values()].sort((a, b) => alongEdge(window, a[0], a[2]) - alongEdge(window, b[0], b[2]));
}

/** The spacing of the far ground's points out past a window (e metres out): FAR_STEP, or grow times e where that is more. */
const farSpacing = (e: number, grow = 0) => Math.max(FAR_STEP, e * grow);

/** Points along a box's edge the way the ring goes (along z0, up x1, back along z1, down x0) from its corner, about step apart (each side cut evenly);
 * keep: whether a point is kept. */
function boxRing({ x0, z0, x1, z1 }: Box, step: (side: number) => number, keep: (x: number, z: number) => boolean = () => true): [number, number][] {
	const out: [number, number][] = [];
	const corners: [number, number][] = [
		[x0, z0],
		[x1, z0],
		[x1, z1],
		[x0, z1],
	];
	corners.forEach((p, side) => {
		const q = corners[(side + 1) % 4] as [number, number];
		const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
		const n = Math.max(1, Math.round(L / step(side)));
		for (let k = 0; k < n; k++) {
			const x = p[0] + ((q[0] - p[0]) * k) / n;
			const z = p[1] + ((q[1] - p[1]) * k) / n;
			if (keep(x, z)) out.push([x, z]);
		}
	});
	return out;
}

/** The points round an area's edge (x and z, metres), the way the ring goes: each side's as far apart as farSpacing has it that far out from the window. */
function areaRing(area: [[number, number], [number, number]], window: Box, grow?: number): [number, number][] {
	const [[xa, xb], [za, zb]] = area;
	const out = [window.z0 - za, xb - window.x1, zb - window.z1, window.x0 - xa];
	return boxRing({ x0: xa, z0: za, x1: xb, z1: zb }, (side) => farSpacing(out[side] as number, grow));
}

/** The points inside an area (x and z, metres) round a window: on boxes round it, each as far out from the last as farSpacing has it there, its points as
 * far apart; none within half that of the area's edge. FAR_STEP apart all over (no grow): a grid from the area's corner, but for those within half a step of
 * the window. */
function farGrid(area: [[number, number], [number, number]], window: Box, grow?: number): [number, number][] {
	const [[xa, xb], [za, zb]] = area;
	const { x0, z0, x1, z1 } = window;
	const grid: [number, number][] = [];
	if (!grow) {
		const m = FAR_STEP / 2;
		for (let z = za + FAR_STEP; z < zb - FAR_STEP / 2; z += FAR_STEP)
			for (let x = xa + FAR_STEP; x < xb - FAR_STEP / 2; x += FAR_STEP) if (x < x0 - m || x > x1 + m || z < z0 - m || z > z1 + m) grid.push([x, z]);
		return grid;
	}
	for (let e = farSpacing(0, grow); ; ) {
		const step = farSpacing(e, grow);
		const m = step / 2;
		const box = { x0: x0 - e, z0: z0 - e, x1: x1 + e, z1: z1 + e };
		if (box.x0 <= xa + m && box.x1 >= xb - m && box.z0 <= za + m && box.z1 >= zb - m) break;
		grid.push(
			...boxRing(
				box,
				() => step,
				(x, z) => x > xa + m && x < xb - m && z > za + m && z < zb - m,
			),
		);
		e += step;
	}
	return grid;
}

/** The far ground (far_terrain.py's build, on the place): from the merged floor's outer edge out to area (the land round the track's pictures: x and z,
 * metres), its points FAR_STEP apart (or, with grow, farther apart farther out: farGrid), at the heights given; along that edge the merged floor's own points at their own heights, so the two meet with no gap. Its
 * faces up, mapped onto the picture of the land round it as far_ground.py maps it ((x max - x, z max - z) over the area's size). paved: outlines cut into it,
 * so each face is in one or out of all of them: which (on: a number a face, the first it is in, -1 in none). */
export function farGround(
	meshes: Record<string, Mesh>,
	window: Box,
	area: [[number, number], [number, number]],
	height: (x: number, z: number) => number,
	tri: Triangle,
	grow?: number,
	paved: [number, number][][] = [],
): { P: Float64Array; UV: Float64Array; F: Int32Array; on: Int32Array } {
	const [[xa, xb], [za, zb]] = area;
	const { x0, z0, x1, z1 } = window;
	// (the merged floor's points on the window's edge, round it the way the ring goes: by how far along its perimeter)
	const inner = edgePoints(meshes, window);
	const outer = areaRing(area, window, grow);
	const grid = farGrid(area, window, grow);
	const ni = inner.length;
	const no = outer.length;
	const cuts = farOutlines(paved, inner, window, ni + no);
	const points = [...inner.map((p) => [p[0], p[2]]), ...outer, ...cuts.points, ...grid.filter(([x, z]) => !cuts.near(x, z))].flat();
	const segments: number[] = [];
	for (let i = 0; i < ni; i++) segments.push(i, (i + 1) % ni);
	for (let i = 0; i < no; i++) segments.push(ni + i, ni + ((i + 1) % no));
	segments.push(...cuts.segments);
	const out = tri.triangulate("pQ", { points, segments, holes: [(x0 + x1) / 2, (z0 + z1) / 2] });
	const n = out.points.length / 2;
	const P = new Float64Array(n * 3);
	const UV = new Float64Array(n * 2);
	for (let i = 0; i < n; i++) {
		const x = out.points[i * 2] as number;
		const z = out.points[i * 2 + 1] as number;
		P[i * 3] = x;
		P[i * 3 + 1] = i < ni ? (inner[i] as [number, number, number])[1] : height(x, z);
		P[i * 3 + 2] = z;
		UV[i * 2] = (xb - x) / (xb - xa);
		UV[i * 2 + 1] = (zb - z) / (zb - za);
	}
	const F = Int32Array.from(out.triangles);
	// (each face up)
	for (let f = 0; f < F.length; f += 3) {
		const [a, b, c] = [F[f] as number, F[f + 1] as number, F[f + 2] as number];
		const ny =
			((P[b * 3 + 2] as number) - (P[a * 3 + 2] as number)) * ((P[c * 3] as number) - (P[a * 3] as number)) -
			((P[b * 3] as number) - (P[a * 3] as number)) * ((P[c * 3 + 2] as number) - (P[a * 3 + 2] as number));
		if (ny < 0) [F[f + 1], F[f + 2]] = [c, b];
	}
	const on = new Int32Array(F.length / 3).fill(-1);
	if (paved.length)
		for (let f = 0; f < on.length; f++) {
			const [a, b, c] = [F[f * 3] as number, F[f * 3 + 1] as number, F[f * 3 + 2] as number];
			const mid = (k: number) => ((P[a * 3 + k] as number) + (P[b * 3 + k] as number) + (P[c * 3 + k] as number)) / 3;
			on[f] = cuts.at(mid(0), mid(2));
		}
	return { P, UV, F, on };
}

/** metres: a paved outline's point this near one of the merged floor's on the window's edge is that one */
const SAME_POINT = 0.005;
/** metres: none of the far ground's own points is this near a paved outline (a sliver between them) */
const CLEAR_OF_PAVING = 2;

/** The paved outlines as the far ground's triangulation takes them: what of each is past the window, its points (numbered from first on; where it meets the
 * window's edge the merged floor's own, inner) and its edges (none along the window's, which is there already); which outline a place is in (the first, -1 in
 * none); whether a place is near one's edge. */
function farOutlines(paved: [number, number][][], inner: [number, number, number][], window: Box, first: number) {
	const U = 1000;
	const { x0, z0, x1, z1 } = window;
	const grid = (ring: [number, number][]) => toPaths([{ outer: ring.map(([x, z]) => [Math.round(x * U), Math.round(z * U)] as Pt), holes: [] }]);
	const inside0 = grid([
		[x0, z0],
		[x1, z0],
		[x1, z1],
		[x0, z1],
	]);
	const points: [number, number][] = [];
	const segments: number[] = [];
	const number = new Map<string, number>();
	const rings: { i: number; ring: [number, number][]; box: Box }[] = [];
	const onEdge = (x: number, z: number) =>
		[Math.abs(x - x0), Math.abs(x - x1), Math.abs(z - z0), Math.abs(z - z1)].map((d) => d < SAME_POINT && x > x0 - 1 && x < x1 + 1 && z > z0 - 1 && z < z1 + 1);
	const numbered = (x: number, z: number): number => {
		const key = `${x},${z}`;
		let n = number.get(key);
		if (n === undefined) {
			n = onEdge(x, z).some(Boolean) ? inner.findIndex((p) => Math.hypot(p[0] - x, p[2] - z) < SAME_POINT) : -1;
			if (n < 0) {
				n = first + points.length;
				points.push([x, z]);
			}
			number.set(key, n);
		}
		return n;
	};
	paved.forEach((outline, i) => {
		if (outline.length < 3) return;
		for (const piece of polysOf(ClipType.Difference, grid(outline), inside0)) {
			const ring = piece.outer.map(([x, z]) => [x / U, z / U] as [number, number]);
			const xs = ring.map((p) => p[0]);
			const zs = ring.map((p) => p[1]);
			rings.push({ i, ring, box: { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) } });
			ring.forEach(([x, z], j) => {
				const [u, w] = ring[(j + 1) % ring.length] as [number, number];
				const there = onEdge(u, w);
				if (onEdge(x, z).some((e, side) => e && there[side])) return;
				const [a, b] = [numbered(x, z), numbered(u, w)];
				if (a !== b) segments.push(a, b);
			});
		}
	});
	const round = (x: number, z: number, m: number) => rings.filter(({ box }) => x > box.x0 - m && x < box.x1 + m && z > box.z0 - m && z < box.z1 + m);
	return {
		points,
		segments,
		at: (x: number, z: number) => round(x, z, 0).find(({ ring }) => inside(ring, x, z))?.i ?? -1,
		near: (x: number, z: number) => round(x, z, CLEAR_OF_PAVING).some(({ ring }) => toEdge(ring, x, z) < CLEAR_OF_PAVING),
	};
}

/** A mesh's mapping where it is flat over the ground (u and v each a plane over x and z, as a picture laid over the whole place is: the satellite's), as a
 * function of (x, z); null where it is not (each point within a thousandth of the planes fitted) or the mesh has too few points. */
export function flatMapping(n: Kn5Mesh, m: Mat4): ((x: number, z: number) => [number, number]) | null {
	const V = n.verts;
	const nv = V.length / VERT;
	if (nv < 3) return null;
	const X = new Float64Array(nv);
	const Z = new Float64Array(nv);
	for (let v = 0; v < nv; v++) {
		const x = V[v * VERT] as number;
		const y = V[v * VERT + 1] as number;
		const z = V[v * VERT + 2] as number;
		X[v] = x * (m[0] as number) + y * (m[4] as number) + z * (m[8] as number) + (m[12] as number);
		Z[v] = x * (m[2] as number) + y * (m[6] as number) + z * (m[10] as number) + (m[14] as number);
	}
	// (least squares, about the points' middle: a x + b z + c)
	let mx = 0;
	let mz = 0;
	for (let v = 0; v < nv; v++) {
		mx += X[v] as number;
		mz += Z[v] as number;
	}
	mx /= nv;
	mz /= nv;
	let sxx = 0;
	let sxz = 0;
	let szz = 0;
	for (let v = 0; v < nv; v++) {
		const dx = (X[v] as number) - mx;
		const dz = (Z[v] as number) - mz;
		sxx += dx * dx;
		sxz += dx * dz;
		szz += dz * dz;
	}
	const det = sxx * szz - sxz * sxz;
	if (Number.isNaN(det) || Math.abs(det) <= 1e-9) return null;
	const plane = (col: number): [number, number, number] | null => {
		let mu = 0;
		for (let v = 0; v < nv; v++) mu += V[v * VERT + col] as number;
		mu /= nv;
		let sxu = 0;
		let szu = 0;
		for (let v = 0; v < nv; v++) {
			const du = (V[v * VERT + col] as number) - mu;
			sxu += ((X[v] as number) - mx) * du;
			szu += ((Z[v] as number) - mz) * du;
		}
		const a = (sxu * szz - szu * sxz) / det;
		const b = (szu * sxx - sxu * sxz) / det;
		const c = mu - a * mx - b * mz;
		for (let v = 0; v < nv; v++) if (Math.abs(a * (X[v] as number) + b * (Z[v] as number) + c - (V[v * VERT + col] as number)) > 1e-3) return null;
		return [a, b, c];
	};
	const pu = plane(6);
	const pv = plane(7);
	if (!pu || !pv) return null;
	return (x, z) => [pu[0] * x + pu[1] * z + pu[2], pv[0] * x + pv[1] * z + pv[2]];
}
