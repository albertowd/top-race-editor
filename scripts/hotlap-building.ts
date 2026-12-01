// The hotlap building's track side (its north, +o here) made as the onboard video shows it: its east half open on its columns, a gallery along its
// west half with its garages set back, a low wall along the whole of it with a mesh fence on it up to the eave, slim posts, a dark beam along the eave with
// floodlights under it, a gutter and its pipes; its east end walled up under a ribbed gable and a canopy, its gallery's west end its way out, a white barred
// gate; its roof of light sheets on rafters and purlins, its solar panels in six blocks (as the satellite photo shows them), a joint between each two. Its lamps are lit at
// night: its `lights`, written into the catalogue. Its garages' south fronts (the pit's) are kept as they were, framed. Made from the model as it was first
// kept (BASE, from git), so it can be run again.
//
//   npm run model:hotlap-building [-- --track ../techspeed-velopark]   (then npm run pictures -- --track ../techspeed-velopark hotlap_building)
//
// With --track, its materials' own pictures (HOTLAP_*.png) are written into the track's source/textures too.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pngRgba } from "../src/engine/pictures";

const EDITOR = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = "models/hotlap_building.glb";
const BASE = "34d213e";

type V2 = [number, number];
type V3 = [number, number, number];
/** A mesh being made: points, normals, UVs, tangents, faces. */
type Geo = { P: number[]; N: number[]; U: number[]; T: number[]; I: number[] };
type Json = Record<string, unknown>;
type Node = { name: string; mesh?: number; children?: number[]; extras?: Json };
type Accessor = { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string };
type Primitive = { attributes: Record<string, number>; indices: number; material: number };
type Doc = {
	nodes: Node[];
	meshes: { name: string; primitives: Primitive[] }[];
	materials: { name: string; extras?: Json; pbrMetallicRoughness?: Json }[];
	images: { name: string; uri: string }[];
	textures: { source: number }[];
	accessors: Accessor[];
	bufferViews: { byteOffset?: number; byteLength: number }[];
	extras: { kn5: Json };
};

const geo = (): Geo => ({ P: [], N: [], U: [], T: [], I: [] });
const at = <T>(list: ArrayLike<T>, i: number): T => list[i] as T;

// ---- the model as it was -----------------------------------------------------------------------------------------

const base = execFileSync("git", ["show", `${BASE}:${FILE}`], { cwd: EDITOR, maxBuffer: 1 << 26 });
const jsonLength = base.readUInt32LE(12);
const doc = JSON.parse(base.subarray(20, 20 + jsonLength).toString("utf-8")) as Doc;
const bin = base.subarray(20 + jsonLength + 8);

function read(i: number): number[] {
	const a = at(doc.accessors, i);
	const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type] as number;
	const from = (at(doc.bufferViews, a.bufferView).byteOffset ?? 0) + (a.byteOffset ?? 0);
	return Array.from({ length: a.count * n }, (_, k) => (a.componentType === 5126 ? bin.readFloatLE(from + k * 4) : bin.readUInt32LE(from + k * 4)));
}

type Part = { name: string; material: string; track: Json; g: Geo };
const parts = new Map<string, Part>();
for (const n of doc.nodes) {
	if (n.mesh === undefined) continue;
	const p = at(at(doc.meshes, n.mesh).primitives, 0);
	const a = p.attributes;
	parts.set(n.name, {
		name: n.name,
		material: at(doc.materials, p.material).name,
		track: n.extras?.track as Json,
		g: {
			P: read(a.POSITION as number),
			N: read(a.NORMAL as number),
			U: read(a.TEXCOORD_0 as number),
			T: read(a.TANGENT as number),
			I: read(p.indices),
		},
	});
}
const part = (name: string): Part => {
	const p = parts.get(name);
	if (!p) throw new Error(`the model as it was has no ${name}`);
	return p;
};

// ---- the building's frame: s along it (its east end -51, its west end 51), o out of it to the north (its north columns at 0, its south ones at -11.4), y up

const D: V2 = [0.9744557164971691, 0.22457973324854827];
const M: V2 = [-D[1], D[0]];
const O0 = 7.263715255742666;
const pt = (s: number, o: number, y: number): V3 => [s * D[0] + (o + O0) * M[0], y, s * D[1] + (o + O0) * M[1]];
const way = (s: number, o: number, y: number): V3 => [s * D[0] + o * M[0], y, s * D[1] + o * M[1]];
const so = (x: number, z: number): V2 => [x * D[0] + z * D[1], x * M[0] + z * M[1] - O0];

/** The ground along the north columns, by s (the track's terrain as it lies there). */
const GROUND: V2[] = [
	[-51.2, 0.17],
	[-42, 0.09],
	[-34, 0.02],
	[-26, -0.03],
	[-18, -0.07],
	[-10, -0.08],
	[-2, -0.07],
	[6, -0.05],
	[14, -0.03],
	[22, -0.01],
	[30, 0],
	[51.2, 0],
];
/** The top of the six tyres' wrap before it, by s (as the track lays TYRES_HOTLAP_EAST and _WEST). */
const TYRES_TOP: V2[] = [
	[-51.2, 1.41],
	[-44.4, 1.365],
	[-38.2, 1.31],
	[-32, 1.254],
	[-25.8, 1.212],
	[-19.6, 1.187],
	[-13.4, 1.176],
	[-7.2, 1.164],
	[-4.1, 1.161],
	[2.1, 1.172],
	[8.3, 1.187],
	[14.5, 1.202],
	[20.7, 1.215],
	[26.9, 1.223],
	[33.1, 1.227],
	[51.2, 1.226],
];
function along(list: V2[], x: number): number {
	for (let i = 1; i < list.length; i++) {
		const [x0, y0] = at(list, i - 1);
		const [x1, y1] = at(list, i);
		if (x <= x1 || i === list.length - 1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
	}
	return 0;
}
const ground = (s: number) => along(GROUND, s);

/** The roof stands a little askew of the building's frame: how much farther out (o) it is at s than half way along it. */
const roof = part("HOTLAP_BUILDING_ROOF").g;
const ROOF_END = 51.7;
/** A side of the roof by its own o: the points of its faces that look down, or up, at its east end (moved by its skew). */
function roofSide(down: boolean, east: boolean): V2[] {
	const list: V2[] = [];
	for (let i = 0; i < roof.P.length; i += 3) {
		const ny = at(roof.N, i + 1);
		if (down ? ny > -0.5 : ny < 0.5) continue;
		const [s, o] = so(at(roof.P, i), at(roof.P, i + 2));
		if (s < 0 !== east) continue;
		const y = at(roof.P, i + 1);
		if (!list.some((u) => Math.abs(u[0] - o) < 0.05)) list.push([o, y]);
	}
	return list.sort((a, b) => a[0] - b[0]);
}
const SKEW = (at(at(roofSide(true, false), 0), 0) - at(at(roofSide(true, true), 0), 0)) / 2;
const skew = (s: number) => (SKEW * s) / ROOF_END;
const middled = (list: V2[]) => list.map(([o, y]): V2 => [o + SKEW, y]);
const under = middled(roofSide(true, true));
const over = middled(roofSide(false, true));
const soffit = (o: number, s = 0) => along(under, o - skew(s));
/** The roof's north edge and its south one (o at half way along it). */
const [SOUTH_EDGE, NORTH_EDGE] = [at(at(over, 0), 0), at(at(over, over.length - 1), 0)];

// ---- faces ---------------------------------------------------------------------------------------------------------

/** A flat face of four corners (s, o, y), turned to face n, its UVs given. */
function quad(g: Geo, q: V3[], n: V3, uv: V2[]) {
	const b = g.P.length / 3;
	const W = q.map((c) => pt(...c));
	const N = way(n[0], n[1], n[2]);
	const [a, c, e] = W as [V3, V3, V3];
	const u: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
	const v: V3 = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
	const f: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
	const len = Math.hypot(...u) || 1;
	W.forEach((w, i) => {
		g.P.push(...w);
		g.N.push(...N);
		g.U.push(...at(uv, i));
		g.T.push(u[0] / len, u[1] / len, u[2] / len, 1);
	});
	const out = f[0] * N[0] + f[1] * N[1] + f[2] * N[2] >= 0;
	g.I.push(...(out ? [b, b + 1, b + 2, b, b + 2, b + 3] : [b, b + 2, b + 1, b, b + 3, b + 2]));
}

/** A box from (s0, o0) to (s1, o1), its bottom and its top at each end along it (bottoms [y at s0, y at s1]); tile metres a picture. */
function box(g: Geo, s0: number, s1: number, o0: number, o1: number, y0: V2, y1: V2, tile = 1) {
	const L = (s1 - s0) / tile;
	const W = (o1 - o0) / tile;
	const face = (q: V3[], n: V3, w: number, h: number) =>
		quad(g, q, n, [
			[0, h],
			[w, h],
			[w, 0],
			[0, 0],
		]);
	const h = (y1[0] - y0[0]) / tile;
	const side = (o: number): V3[] => [
		[s0, o, y0[0]],
		[s1, o, y0[1]],
		[s1, o, y1[1]],
		[s0, o, y1[0]],
	];
	face(side(o1), [0, 1, 0], L, h);
	face(side(o0), [0, -1, 0], L, h);
	for (const [s, i, n] of [
		[s0, 0, -1],
		[s1, 1, 1],
	] as [number, 0 | 1, number][])
		face(
			[
				[s, o0, y0[i]],
				[s, o1, y0[i]],
				[s, o1, y1[i]],
				[s, o0, y1[i]],
			],
			[n, 0, 0],
			W,
			h,
		);
	for (const [y, n] of [
		[y0, -1],
		[y1, 1],
	] as [V2, number][])
		face(
			[
				[s0, o0, y[0]],
				[s1, o0, y[1]],
				[s1, o1, y[1]],
				[s0, o1, y[0]],
			],
			[0, 0, n],
			L,
			W,
		);
}
/** An upright box, level at its top. */
const post = (g: Geo, s: number, o: number, w: number, d: number, y0: number, y1: number, tile = 1) =>
	box(g, s - w / 2, s + w / 2, o - d / 2, o + d / 2, [y0, y0], [y1, y1], tile);

const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const middle = (pts: V3[]): V3 => pts.reduce((m, q) => plus(m, q, 1 / pts.length), [0, 0, 0] as V3);

/** A flat face of its corners in order (s, o, y), facing away from `from`; its picture `tile` metres. */
function face(g: Geo, pts: V3[], from: V3, tile = 1) {
	const c = middle(pts);
	const [a, b, d] = pts as [V3, V3, V3];
	let n = unit(cross(minus(b, a), minus(d, a)));
	if (dot(n, minus(c, from)) < 0) n = [-n[0], -n[1], -n[2]];
	const u = unit(minus(b, a));
	const v = cross(n, u);
	const uv = pts.map((q): V2 => [dot(minus(q, a), u) / tile, dot(minus(q, a), v) / tile]);
	for (let i = 1; i + 2 < pts.length + 1; i += 2) {
		const four = [a, at(pts, i), at(pts, i + 1), at(pts, Math.min(i + 2, pts.length - 1))];
		const its = [at(uv, 0), at(uv, i), at(uv, i + 1), at(uv, Math.min(i + 2, pts.length - 1))];
		quad(g, four, n, its);
		// (three left of them: the fourth point the third again, its face without area)
		if (i + 2 > pts.length - 1) g.I.splice(g.I.length - 3, 3);
	}
}
/** A solid from one section to another (the same corners, in order), its ends closed or not. */
function solid(g: Geo, A: V3[], B: V3[], { tile = 1, ends = true }: { tile?: number; ends?: boolean } = {}) {
	const c = middle([...A, ...B]);
	A.forEach((a, i) => {
		const k = (i + 1) % A.length;
		face(g, [a, at(B, i), at(B, k), at(A, k)], c, tile);
	});
	if (ends) for (const q of [A, B]) face(g, q, c, tile);
}
/** A pipe of so many sides from a to b. */
function pipe(g: Geo, a: V3, b: V3, r: number, sides = 6, ends = false) {
	const w = unit(minus(b, a));
	const u = unit(cross(w, Math.abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
	const v = cross(w, u);
	const round = (c: V3) =>
		Array.from({ length: sides }, (_, i) => {
			const t = ((i + 0.5) * 2 * Math.PI) / sides;
			return plus(plus(c, u, r * Math.cos(t)), v, r * Math.sin(t));
		});
	solid(g, round(a), round(b), { ends });
}
/** A box about c, its three half sides along u, v and w (unit). */
function slab(g: Geo, c: V3, [u, v, w]: [V3, V3, V3], [hu, hv, hw]: V3, tile = 1) {
	const side = (k: number): V3[] =>
		(
			[
				[-1, -1],
				[1, -1],
				[1, 1],
				[-1, 1],
			] as V2[]
		).map(([a, b]) => plus(plus(plus(c, u, a * hu), v, b * hv), w, k * hw));
	solid(g, side(-1), side(1), { tile });
}
/** A beam from a to b, so wide (level, across it) and so high, its top along a and b. */
function girder(g: Geo, a: V3, b: V3, wide: number, high: number, tile = 1) {
	const w = unit(minus(b, a));
	const u = unit(cross(w, [0, 0, 1]));
	const section = (c: V3): V3[] => [
		plus(c, u, -wide / 2),
		plus(c, u, wide / 2),
		[c[0] + (u[0] * wide) / 2, c[1] + (u[1] * wide) / 2, c[2] - high],
		[c[0] - (u[0] * wide) / 2, c[1] - (u[1] * wide) / 2, c[2] - high],
	];
	solid(g, section(a), section(b), { tile });
}

const VISUAL: Json = { role: "visual" };
const WALL: Json = { role: "wall", shadows: false, visible: false };
const add = (name: string, material: string, g: Geo, track: Json = VISUAL) => parts.set(name, { name, material, track, g });

/** A part's triangles kept where `keep` says (its corners in s, o, y). */
function keepFaces(g: Geo, keep: (c: V3[]) => boolean): Geo {
	const out = geo();
	for (let t = 0; t < g.I.length; t += 3) {
		const tri = [0, 1, 2].map((k) => at(g.I, t + k));
		if (!keep(tri.map((v) => [...so(at(g.P, v * 3), at(g.P, v * 3 + 2)), at(g.P, v * 3 + 1)]))) continue;
		for (const v of tri) {
			out.I.push(out.P.length / 3);
			out.P.push(...g.P.slice(v * 3, v * 3 + 3));
			out.N.push(...g.N.slice(v * 3, v * 3 + 3));
			out.U.push(...g.U.slice(v * 2, v * 2 + 2));
			out.T.push(...g.T.slice(v * 4, v * 4 + 4));
		}
	}
	return out;
}

/** The garages end at the gallery: what stands north of it drawn in to it, its picture cut, not squeezed. */
function drawIn(g: Geo) {
	for (let t = 0; t < g.I.length; t += 3) {
		const tri = [0, 1, 2].map((k) => at(g.I, t + k));
		const old = tri.map((v) => ({ o: so(at(g.P, v * 3), at(g.P, v * 3 + 2))[1], u: g.U.slice(v * 2, v * 2 + 2) }));
		const lo = old.reduce((a, b) => (b.o < a.o ? b : a));
		const hi = old.reduce((a, b) => (b.o > a.o ? b : a));
		tri.forEach((v, k) => {
			const was = at(old, k);
			if (was.o <= GALLERY) return;
			// (a face along o: u its way along it, so cut by as much; one across it only moves)
			if (hi.o - lo.o > 1) {
				const same = old.find((x) => x.o < GALLERY && Math.abs(at(x.u, 1) - at(was.u, 1)) < 1e-3) ?? lo;
				const f = (GALLERY - same.o) / (was.o - same.o);
				g.U[v * 2] = at(same.u, 0) + (at(was.u, 0) - at(same.u, 0)) * f;
			}
			const [s] = so(at(g.P, v * 3), at(g.P, v * 3 + 2));
			const p = pt(s, GALLERY, at(g.P, v * 3 + 1));
			g.P.splice(v * 3, 3, ...p);
		});
	}
}

// ---- what goes -----------------------------------------------------------------------------------------------------

/** the gallery's back wall (the garages' north one) */
const GALLERY = -3.2;
const BAY = 5.69;
/** the slim posts' line, under the eave */
const EAVE = 0.75;

for (const name of ["OPEN_AREA_EAST", "OPEN_AREA_EAST_WALL", "OPEN_AREA_FENCE", "OPEN_AREA_FENCE_RAIL", "HOTLAP_BUILDING_ROOFS"]) parts.delete(name);
for (const name of ["P1", "P2", "P3"]) parts.delete(`HOTLAP_BUILDING_${name}`);

// the walls: the north one, the open half's low one and the east end's out; the garages' drawn in to the gallery
const walls = part("HOTLAP_BUILDING_WALLS");
walls.g = keepFaces(walls.g, (c) => !(c.every((v) => v[1] > -0.5) || c.every((v) => v[0] < -1)));
drawIn(walls.g);
const dark = part("HOTLAP_BUILDING_DARK");
dark.g = keepFaces(dark.g, () => true);
drawIn(dark.g);
for (const p of parts.values())
	if (/^HOTLAP_BUILDING_(D\d+|P4|P5)$/.test(p.name)) {
		// (its faces' corners its own: each cut once)
		p.g = keepFaces(p.g, () => true);
		drawIn(p.g);
	}

// ---- the gallery ---------------------------------------------------------------------------------------------------

const back = geo();
const sheeted = geo();
const shutters = geo();
const doors = geo();
const frames = geo();
const windows = geo();
const boxes = geo();
const floor = geo();
/** what stands on the gallery's wall: its middle along it, its foot and its top over the ground, how far off the wall it stands */
const onWall = (g: Geo, s: number, wide: number, y0: number, y1: number, deep: number, tile = 1) =>
	box(g, s - wide / 2, s + wide / 2, GALLERY, GALLERY + 0.02 + deep, [ground(s) + y0, ground(s) + y0], [ground(s) + y1, ground(s) + y1], tile);
/** a frame round an opening */
function framed(s: number, wide: number, y0: number, y1: number) {
	for (const k of [-1, 1]) onWall(frames, s + (k * (wide + 0.07)) / 2, 0.07, y0, y1 + 0.07, 0.07);
	onWall(frames, s, wide, y1, y1 + 0.07, 0.07);
	if (y0 > 0.1) onWall(frames, s, wide + 0.24, y0 - 0.05, y0, 0.12);
}
for (let i = 0; i < 9; i++) {
	const s0 = i * BAY;
	const s1 = s0 + BAY;
	// (its wall of blocks to a man's chest, sheet over them)
	box(back, s0, s1, GALLERY - 0.1, GALLERY + 0.02, [ground(s0) - 0.6, ground(s1) - 0.6], [ground(s0) + 1.4, ground(s1) + 1.4], 4);
	box(sheeted, s0, s1, GALLERY - 0.1, GALLERY + 0.012, [ground(s0) + 1.4, ground(s1) + 1.4], [soffit(GALLERY, s0), soffit(GALLERY, s1)], 2);
	// (a door to each garage; a shutter beside it, or a window)
	onWall(doors, s0 + 1.2, 0.95, 0, 2.1, 0.03);
	framed(s0 + 1.2, 0.95, 0, 2.1);
	onWall(frames, s0 + 1.55, 0.04, 1, 1.14, 0.08);
	if (i === 4) {
		// (a bay glazed to the floor, its panes between white bars)
		for (const k of [-1, 0, 1]) {
			const c = s0 + 3.55 + k * 1.05;
			const g = ground(c);
			quad(
				windows,
				[
					[c - 0.5, GALLERY + 0.04, g + 0.1],
					[c + 0.5, GALLERY + 0.04, g + 0.1],
					[c + 0.5, GALLERY + 0.04, g + 2.5],
					[c - 0.5, GALLERY + 0.04, g + 2.5],
				],
				[0, 1, 0],
				[
					[0.05, 0.92],
					[0.44, 0.92],
					[0.44, 0.08],
					[0.05, 0.08],
				],
			);
			onWall(doors, c + 0.525, 0.06, 0, 2.55, 0.05);
		}
		onWall(doors, s0 + 2, 0.06, 0, 2.55, 0.05);
		onWall(doors, s0 + 3.55, 3.2, 2.5, 2.6, 0.05);
		onWall(doors, s0 + 3.55, 3.2, 0, 0.1, 0.05);
	} else if (i % 4 === 2) {
		// (double doors)
		for (const k of [-0.56, 0.56]) onWall(doors, s0 + 3.6 + k, 1.1, 0.02, 2.6, 0.04);
		framed(s0 + 3.6, 2.26, 0, 2.6);
		for (const k of [-0.09, 0.09]) onWall(frames, s0 + 3.6 + k, 0.04, 1, 1.2, 0.08);
	} else if (i % 2 === 0) {
		onWall(shutters, s0 + 3.7, 2.2, 0, 2.4, 0.03);
		framed(s0 + 3.7, 2.2, 0, 2.4);
		onWall(frames, s0 + 3.7, 2.34, 2.47, 2.75, 0.24);
	} else {
		const [y0, y1] = [1.05, 2.15];
		const g = ground(s0 + 3.7);
		for (const k of [-0.75, 0.75])
			quad(
				windows,
				[
					[s0 + 3.7 + k - 0.75, GALLERY + 0.04, g + y0],
					[s0 + 3.7 + k + 0.75, GALLERY + 0.04, g + y0],
					[s0 + 3.7 + k + 0.75, GALLERY + 0.04, g + y1],
					[s0 + 3.7 + k - 0.75, GALLERY + 0.04, g + y1],
				],
				[0, 1, 0],
				[
					[0.03, 0.95],
					[0.465, 0.95],
					[0.465, 0.05],
					[0.03, 0.05],
				],
			);
		framed(s0 + 3.7, 3, y0, y1);
	}
	// (its air conditioners, cabinets, and the conduit along it)
	if (i % 3 === 1) {
		onWall(boxes, s0 + 3.2, 0.95, 2.6, 3.25, 0.34);
		onWall(frames, s0 + 3.05, 0.48, 2.68, 3.17, 0.35);
	}
	if (i % 3 === 2) onWall(boxes, s0 + 2.05, 0.5, 1.1, 1.85, 0.2);
	box(frames, s0, s1, GALLERY, GALLERY + 0.07, [ground(s0) + 3.42, ground(s1) + 3.42], [ground(s0) + 3.47, ground(s1) + 3.47]);
	quad(
		floor,
		[
			[s0, GALLERY, ground(s0) + 0.03],
			[s1, GALLERY, ground(s1) + 0.03],
			[s1, EAVE + 0.1, ground(s1) + 0.03],
			[s0, EAVE + 0.1, ground(s0) + 0.03],
		],
		[0, 0, 1],
		[
			[0, 0],
			[BAY / 4, 0],
			[BAY / 4, 1],
			[0, 1],
		],
	);
}
add("HOTLAP_BUILDING_GALLERY", "BuildingWall", back);
add("HOTLAP_BUILDING_GALLERY_SHEETS", "BuildingRoof", sheeted);
add("HOTLAP_BUILDING_GALLERY_SHUTTERS", "BuildingDoor", shutters);
add("HOTLAP_BUILDING_GALLERY_DOORS", "OutWhite", doors);
add("HOTLAP_BUILDING_GALLERY_FRAMES", "OutFrame", frames);
add("HOTLAP_BUILDING_GALLERY_WINDOWS", "OutOpenings", windows);
add("HOTLAP_BUILDING_GALLERY_BOXES", "OutWhite", boxes);
add("HOTLAP_BUILDING_GALLERY_FLOOR", "OutConcrete", floor);
const backHull = geo();
box(backHull, 0, 51.2, GALLERY - 0.1, GALLERY + 0.02, [ground(0) - 0.6, ground(51.2) - 0.6], [5, 5]);
add("HOTLAP_BUILDING_P1", "BuildingWall", backHull, WALL);

// ---- its columns, posts, low wall, fence, beam and lamps -------------------------------------------------------------

const columns = geo();
const columnHull = geo();
const feet = geo();
const braces = geo();
/** the columns' lines: s of each, from the east end to the west one */
const LINES = Array.from({ length: 19 }, (_, k) => (k === 0 ? -51.1 : (k - 9) * BAY - 0.1));
// (the round ones as they were along the south only)
const round = part("HOTLAP_BUILDING_PILLARS");
round.g = keepFaces(round.g, (c) => c.every((v) => v[1] < -5));
round.material = "OutPillar";
for (const [k, s] of LINES.entries()) {
	const o = k === 0 ? -0.14 : 0;
	post(columns, s, o, 0.3, 0.3, ground(s) - 0.4, soffit(o, s) + 0.05);
	// (the corner one stands behind the end's panel: bare)
	if (k > 0) post(columns, s, o, 0.4, 0.4, soffit(o, s) - 0.64, soffit(o, s) - 0.6);
	if (k > 0) post(feet, s, o, 0.5, 0.5, ground(s) - 0.4, ground(s) + 0.22);
	if (k > 9) post(columnHull, s, o, 0.3, 0.3, ground(s) - 0.4, 5);
	// (braced to the beam)
	const top = soffit(0, s) - 0.5;
	for (const way of [-1, 1]) {
		if (k === 0 || (k === LINES.length - 1 && way > 0)) continue;
		girder(braces, [s + way * 0.14, o, top - 0.55], [s + way * 0.72, o, top + 0.04], 0.1, 0.1);
	}
}
// (the east end's south corner, whose wall stood there)
post(columns, -51.1, -11.37, 0.3, 0.3, -0.5, soffit(-11.37, -51.1) + 0.05);
post(columnHull, -51.1, -11.37, 0.3, 0.3, -0.5, 5);

const slim = geo();
const POSTS = Array.from({ length: 18 }, (_, i) => -48.35 + i * BAY);
for (const s of POSTS) {
	post(slim, s, EAVE, 0.12, 0.12, ground(s) - 0.4, soffit(EAVE, s) + 0.03);
	post(feet, s, EAVE, 0.2, 0.16, ground(s) - 0.4, ground(s) + 0.08);
	post(slim, s, EAVE, 0.18, 0.15, ground(s) + 0.08, ground(s) + 0.1);
	// (on a bracket of their own to the beam before them)
	girder(braces, [s, EAVE - 0.05, soffit(EAVE, s) - 0.62], [s, EAVE + 0.2, soffit(EAVE, s) - 0.42], 0.08, 0.06);
}
add("HOTLAP_BUILDING_COLUMNS", "OutPillar", columns);
add("HOTLAP_BUILDING_H20", "BuildingWall", columnHull, WALL);
add("HOTLAP_BUILDING_POSTS", "OutPillar", slim);
add("HOTLAP_BUILDING_BRACES", "OutPillar", braces);
add("HOTLAP_BUILDING_FEET", "OutConcrete", feet);

// (the low wall along its whole track side, round its east end, its capped top as high as the wrapped tyres before it)
const CAP = 0.03;
const lowTop = (v: number) => along(TYRES_TOP, v);
/** its line: on the posts', the tyres right before it */
const LOW_O = 0.68;
const low = geo();
const caps = geo();
const lowHull = geo();
for (let k = 0; k < 18; k++) {
	const a = k === 0 ? -51.2 : BAY * (k - 9);
	const b = k === 17 ? 51.05 : BAY * (k - 8);
	const foot: V2 = [ground(a) - 0.4, ground(b) - 0.4];
	const top: V2 = [lowTop(a) - CAP, lowTop(b) - CAP];
	box(low, a, b, LOW_O - 0.08, LOW_O + 0.08, foot, top, 4);
	box(caps, a, b, LOW_O - 0.1, LOW_O + 0.1, top, [lowTop(a), lowTop(b)], 4);
	// (hit as high as the mesh fence on it)
	box(lowHull, a, b, LOW_O - 0.08, LOW_O + 0.08, foot, [4.35, 4.35], 4);
}
{
	const g = ground(-51.2);
	const t = lowTop(-51.2);
	for (const [w, y0, y1, p] of [
		[0.1, g - 0.4, t - CAP, low],
		[0.12, t - CAP, t, caps],
		[0.1, g - 0.4, t, lowHull],
	] as [number, number, number, Geo][]) {
		// (round its corner to the end's wall)
		box(p, -51.1 - w, -51.1 + w, 0.1, LOW_O + 0.08, [y0, y0], [y1, y1], 4);
	}
}
add("HOTLAP_BUILDING_LOW_WALL", "BuildingWall", low);
add("HOTLAP_BUILDING_LOW_WALL_TOP", "OutConcrete", caps);
add("HOTLAP_BUILDING_P2", "BuildingWall", lowHull, WALL);

// (the mesh fence on it, up to the eave's beam: its rails, its posts half way between two slim ones)
const mesh = geo();
const fence = geo();
{
	const [from, to] = [-51, 50.95];
	const top = soffit(NORTH_EDGE - 0.16) - 0.44;
	const between = POSTS.flatMap((p) => [p, p + BAY / 2]).filter((v) => v > from + 0.5 && v < to - 0.5);
	const at = [from, ...between, to].sort((a, b) => a - b);
	for (let k = 1; k < at.length; k++) {
		const [a, b] = [at[k - 1] as number, at[k] as number];
		const foot = lowTop;
		const q: V3[] = [
			[a, LOW_O, foot(a)],
			[b, LOW_O, foot(b)],
			[b, LOW_O, top],
			[a, LOW_O, top],
		];
		const uv: V2[] = [
			[a, top - foot(a)],
			[b, top - foot(b)],
			[b, 0],
			[a, 0],
		];
		for (const way of [-1, 1]) quad(mesh, q, [0, way, 0], uv);
		for (const f of [0.02, 0.5, 0.985]) {
			const y = (v: number) => foot(v) + (top - foot(v)) * f;
			pipe(fence, [a, LOW_O, y(a)], [b, LOW_O, y(b)], f === 0.5 ? 0.016 : 0.024);
		}
		// (where no slim post stands)
		if (!POSTS.some((p) => Math.abs(p - a) < 0.2)) pipe(fence, [a, LOW_O, foot(a) - 0.05], [a, LOW_O, top], 0.03, 8);
	}
}
add("HOTLAP_BUILDING_FENCE", "OutWire", mesh);
add("HOTLAP_BUILDING_FENCE_RAILS", "OutSteel", fence);

// (a box on every other post of the gallery's)
const postBoxes = geo();
for (const s of POSTS.filter((_, i) => i > 8 && i % 2 === 1)) post(postBoxes, s, EAVE + 0.1, 0.15, 0.1, ground(s) + 1.62, ground(s) + 1.86);
// (the mast at its eave)
const mast = geo();
pipe(mast, [22.6, 1.02, 4.2], [22.6, 1.02, 8.4], 0.032, 6, true);
for (const y of [4.35, 4.75]) box(mast, 22.56, 22.64, 0.8, 1.02, [y, y], [y + 0.04, y + 0.04]);
add("HOTLAP_BUILDING_POST_BOXES", "OutWhite", postBoxes);
add("HOTLAP_BUILDING_MAST", "OutSteel", mast);

// ---- under its roof: a rafter on each line of columns, purlins over them, the beams ----------------------------------------------------------------

const beam = geo();
/** the eave's beam, under the roof's edge and askew with it */
const EAVE_BEAM = NORTH_EDGE - 0.16;
const BEAM_FOOT = 0.4;
const eaveBeam = (s: number) => EAVE_BEAM + skew(s);
const [WEST, EAST] = [51.4, -51.3];
for (const [o, h] of [
	[0, 0.5],
	[-11.37, 0.34],
] as V2[])
	for (let k = 0; k < 18; k++) {
		const [a, b] = [at(LINES, k), at(LINES, k + 1)];
		girder(beam, [a, o, soffit(o, a) + 0.02], [b, o, soffit(o, b) + 0.02], 0.14, h + 0.02, 2);
	}
girder(beam, [EAST, eaveBeam(EAST), soffit(EAVE_BEAM)], [WEST, eaveBeam(WEST), soffit(EAVE_BEAM)], 0.14, BEAM_FOOT, 2);
const ribs = geo();
const RAFTER: number[] = [];
for (let o = SOUTH_EDGE + 0.25; o < EAVE_BEAM; o += (EAVE_BEAM - SOUTH_EDGE - 0.25) / 8 - 1e-9) RAFTER.push(o);
for (const s of LINES)
	for (let k = 1; k < RAFTER.length; k++) {
		const [a, b] = [at(RAFTER, k - 1) + skew(s), at(RAFTER, k) + skew(s)];
		girder(ribs, [s, a, soffit(a, s) - 0.1], [s, b, soffit(b, s) - 0.1], 0.14, 0.24, 2);
	}
for (let k = 0; k < 9; k++) {
	const o = -10.6 + k * 1.28;
	girder(ribs, [EAST, o + skew(EAST), soffit(o)], [WEST, o + skew(WEST), soffit(o)], 0.07, 0.12, 2);
}
add("HOTLAP_BUILDING_BEAM", "OutFrame", beam);
add("HOTLAP_BUILDING_RAFTERS", "OutFrame", ribs);

// ---- the gutters along its eaves, and their pipes down the posts -----------------------------------------------------------------------------------

const gutter = geo();
const GUTTER: V2[] = [
	[-0.08, 0.05],
	[-0.075, -0.06],
	[-0.03, -0.11],
	[0.03, -0.11],
	[0.075, -0.06],
	[0.08, 0.05],
];
const eaveY = at(at(under, under.length - 1), 1);
/** the canopy's end, over the east wall */
const CANOPY = -53.1;
for (const [edge, way] of [
	[NORTH_EDGE, 1],
	[SOUTH_EDGE, -1],
] as V2[]) {
	const section = (s: number): V3[] => GUTTER.map(([o, y]) => [s, edge + way * 0.06 + o + skew(s), eaveY + y]);
	solid(gutter, section(CANOPY - 0.04), section(51.85), { tile: 2 });
}
for (const s of POSTS.filter((_, i) => i % 3 === 1)) {
	const p = s + 0.13;
	const down: V3[] = [
		[p, NORTH_EDGE + 0.05 + skew(s), eaveY - 0.08],
		[p, NORTH_EDGE + 0.03 + skew(s), eaveY - 0.2],
		[p, EAVE + 0.02, eaveY - 0.62],
		[p, EAVE + 0.02, ground(s) + 0.12],
	];
	for (let k = 1; k < down.length; k++) pipe(gutter, at(down, k - 1), at(down, k), 0.045, 8, k === 3);
}
add("HOTLAP_BUILDING_GUTTERS", "HotlapGutter", gutter);

// ---- its lamps: floodlights under the eave, small spots by the posts, tubes under the roof, bulkheads on the garages' south ------------------------

type Lamp = { series: string; at: V3; facing?: V3 };
const lights: Lamp[] = [];
const lit = (series: string, s: number, o: number, y: number, facing?: V3) => {
	const r3 = (v: V3) => v.map((x) => Math.round(x * 1000) / 1000) as V3;
	lights.push({ series, at: r3(pt(s, o, y)), ...(facing ? { facing: r3(way(...unit(facing))) } : {}) });
};
const body = geo();
const rims = geo();
const lenses = geo();
const tubes = geo();
const ALONG: V3 = [1, 0, 0];
const TILT = (38 * Math.PI) / 180;
/** A floodlight under the eave's beam: its bracket, its body with its fins, its rim and its lens, tilted down out of the building. */
function flood(s: number) {
	const foot = soffit(EAVE_BEAM) - BEAM_FOOT;
	const c: V3 = [s, eaveBeam(s) + 0.08, foot - 0.2];
	const f: V3 = [0, Math.cos(TILT), -Math.sin(TILT)];
	const v: V3 = [0, Math.sin(TILT), Math.cos(TILT)];
	const axes: [V3, V3, V3] = [ALONG, v, f];
	slab(body, c, axes, [0.25, 0.15, 0.03]);
	for (let k = -2; k <= 2; k++) slab(body, plus(plus(c, f, -0.06), ALONG, k * 0.1), axes, [0.006, 0.13, 0.03]);
	slab(body, plus(c, f, -0.06), axes, [0.1, 0.06, 0.045]);
	const front = plus(c, f, 0.04);
	for (const k of [-1, 1]) {
		slab(rims, plus(front, v, k * 0.143), axes, [0.262, 0.016, 0.022]);
		slab(rims, plus(front, ALONG, k * 0.246), axes, [0.016, 0.127, 0.022]);
		slab(rims, [s + k * 0.285, c[1], (c[2] + foot) / 2], [ALONG, [0, 1, 0], [0, 0, 1]], [0.012, 0.022, (foot - c[2]) / 2 + 0.02]);
	}
	slab(rims, [s, c[1] - 0.02, foot - 0.008], [ALONG, [0, 1, 0], [0, 0, 1]], [0.3, 0.06, 0.008]);
	const lens = plus(c, f, 0.044);
	const corner = (a: number, b: number) => plus(plus(lens, ALONG, a * 0.232), v, b * 0.129);
	quad(lenses, [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], f, [
		[0, 1],
		[1, 1],
		[1, 0],
		[0, 0],
	]);
}
for (let k = 0; k < 18; k++) {
	const a = at(LINES, k);
	const bay = at(LINES, k + 1) - a;
	// (clear of the slim post, half way along the bay: two to a bay, one light of both)
	for (const q of [0.22, 0.78]) flood(a + bay * q);
	const s = a + bay / 2;
	lit("Eave floods", s, NORTH_EDGE + 0.25, soffit(EAVE_BEAM) - BEAM_FOOT - 0.35, [0, 0.62, -0.78]);
}
// (the small spots, by every other post)
for (const s of POSTS.filter((_, i) => i % 2 === 0)) {
	const c: V3 = [s + 0.34, eaveBeam(s) + 0.06, soffit(EAVE_BEAM) - BEAM_FOOT - 0.12];
	const f = unit([0.25, 0.8, -0.55]);
	pipe(body, plus(c, f, -0.07), plus(c, f, 0.07), 0.055, 8, true);
	pipe(rims, plus(c, f, 0.06), plus(c, f, 0.085), 0.062, 8, true);
	pipe(rims, [c[0], c[1], c[2] + 0.04], [c[0], c[1], soffit(EAVE_BEAM) - BEAM_FOOT + 0.01], 0.014);
}
/** A pair of tubes in their tray, hung under the roof. */
function batten(s: number, o: number, drop: number) {
	const y = soffit(o, s) - drop;
	box(body, s - 0.62, s + 0.62, o - 0.09, o + 0.09, [y, y], [y + 0.05, y + 0.05]);
	for (const k of [-1, 1]) {
		pipe(tubes, [s - 0.6, o + k * 0.045, y - 0.02], [s + 0.6, o + k * 0.045, y - 0.02], 0.017, 6, true);
		pipe(rims, [s + k * 0.5, o, y + 0.05], [s + k * 0.5, o, soffit(o, s)], 0.008, 4);
		for (const e of [-1, 1]) post(body, s + e * 0.61, o + k * 0.045, 0.03, 0.05, y - 0.045, y + 0.01);
	}
	lit("Building lamps", s, o, y - 0.2);
}
for (let k = 0; k < 18; k++) {
	const s = (at(LINES, k) + at(LINES, k + 1)) / 2;
	if (k >= 9) batten(s, -1.3, 0.75);
	else if (k % 2 === 0) for (const o of [-2.6, -8.6]) batten(s, o, 0.9);
}
// (the bulkheads, over the garages' fronts)
for (let k = 9; k < 18; k++) {
	const s = at(LINES, k) + 0.24;
	const y = 2.75;
	slab(rims, [s + 0.2, -11.56, y], [ALONG, [0, 0, 1], [0, 1, 0]], [0.15, 0.09, 0.02]);
	slab(tubes, [s + 0.2, -11.6, y], [ALONG, [0, 0, 1], [0, 1, 0]], [0.12, 0.06, 0.035]);
	lit("Building lamps", s + 0.2, -11.85, y);
}
add("HOTLAP_BUILDING_LAMPS", "OutSteel", body);
add("HOTLAP_BUILDING_LAMP_RIMS", "OutFrame", rims);
add("HOTLAP_BUILDING_LAMP_LENSES", "HotlapFlood", lenses);
add("HOTLAP_BUILDING_LAMP_TUBES", "OutLamp", tubes);

// ---- its east end: walled up to the gable, grey, pale over it, a conduit up it, the red column at its corner; a canopy over it -----------------------

const endWall = geo();
const endTop = geo();
{
	const [south, north] = [-11.5, -0.05];
	const g = ground(-51.2);
	const PAINT = 3.7;
	// (its foot down to the ground's fall to the south)
	const at2 = (o: number) => g - 0.5 + (0.1 * (o - south)) / (north - south);
	const cols = 4;
	for (let k = 0; k < cols; k++) {
		const [a, b] = [south + ((north - south) * k) / cols, south + ((north - south) * (k + 1)) / cols];
		box(endWall, -51.24, -50.98, a, b, [Math.min(at2(a), at2(b)), Math.min(at2(a), at2(b))], [PAINT, PAINT], 4);
		box(endTop, -51.24, -50.98, a, b, [PAINT, PAINT], [5.02, 5.02], 2);
	}
}
add("HOTLAP_BUILDING_END_WALL", "OutGreyWall", endWall);
add("HOTLAP_BUILDING_END_TOP", "OutWhite", endTop);
const edge = geo();
box(edge, -51.3, -50.5, -0.05, 0.12, [-0.3, -0.3], [5, 5]);
add("HOTLAP_BUILDING_END_EDGE", "OutPillar", edge);
const conduit = geo();
box(conduit, -51.29, -51.24, -2.06, -1.98, [0.2, 0.2], [4.5, 4.5]);
box(conduit, -51.31, -51.24, -2.2, -1.84, [4.5, 4.5], [4.62, 4.62]);
box(conduit, -51.3, -51.24, -11.5, -0.05, [3.66, 3.66], [3.74, 3.74]);
add("HOTLAP_BUILDING_END_CONDUIT", "OutFrame", conduit);
const endHull = geo();
box(endHull, -51.28, -50.96, -11.52, 0.12, [-0.6, -0.6], [5, 5]);
add("HOTLAP_BUILDING_P3", "BuildingWall", endHull, WALL);

const canopy = geo();
for (let i = 1; i < over.length; i++) {
	const d = skew(-ROOF_END);
	const ring = ([o, y]: V2): V3[] => [
		[-51.6, o + d, y - 0.005],
		[CANOPY, o + d, y - 0.005],
		[CANOPY, o + d, y - 0.13],
		[-51.6, o + d, y - 0.13],
	];
	solid(canopy, ring(at(over, i - 1)), ring(at(over, i)), { tile: 2, ends: i === 1 || i === over.length - 1 });
}
add("HOTLAP_BUILDING_CANOPY", "OutRoof", canopy);
const brackets = geo();
for (const o of [-10.6, -8.6, -5.68, -2.8, -0.8]) {
	const y = soffit(o) - 0.02;
	girder(brackets, [-51.2, o, y], [CANOPY + 0.12, o, y], 0.07, 0.1);
	girder(brackets, [-51.24, o, y - 0.75], [CANOPY + 0.35, o, y - 0.08], 0.05, 0.05);
}
add("HOTLAP_BUILDING_CANOPY_BRACKETS", "OutFrame", brackets);

// ---- its west end: the gallery's way out, a white gate of bars in two leaves -------------------------------------------------------------------------------

const gate = geo();
const gateHull = geo();
{
	const s = 50.95;
	const [from, to] = [GALLERY + 0.05, LOW_O - 0.13];
	const mid = (from + to) / 2;
	const g = ground(s);
	for (const o of [from, to]) post(gate, s, o, 0.1, 0.1, g - 0.4, g + 2.5);
	// (two leaves: each its frame, its bars, its hinges; a bolt where they meet)
	for (const [a, b] of [
		[from + 0.08, mid - 0.015],
		[mid + 0.015, to - 0.08],
	] as V2[]) {
		for (const y of [0.12, 1.2, 2.33]) box(gate, s - 0.03, s + 0.03, a, b, [g + y, g + y], [g + y + 0.06, g + y + 0.06]);
		for (const o of [a + 0.03, b - 0.03]) post(gate, s, o, 0.06, 0.06, g + 0.12, g + 2.39);
		const n = Math.round((b - a) / 0.15);
		for (let i = 1; i < n; i++) post(gate, s, a + ((b - a) * i) / n, 0.025, 0.025, g + 0.15, g + 2.35);
		const hinge = a < mid - 1 ? a - 0.02 : b + 0.02;
		for (const y of [0.4, 2.05]) post(gate, s, hinge, 0.05, 0.08, g + y, g + y + 0.1);
	}
	post(gate, s, mid, 0.1, 0.16, g + 1.04, g + 1.14);
	box(gateHull, s - 0.06, s + 0.06, from, to, [g - 0.5, g - 0.5], [g + 2.5, g + 2.5]);
}
add("HOTLAP_BUILDING_GATE", "OutWhite", gate);
add("HOTLAP_BUILDING_P7", "BuildingWall", gateHull, WALL);

// (the garages' south fronts framed: their jambs, their lintels, a shutter's box)
const fronts = geo();
for (let i = 0; i < 9; i++) {
	const s0 = i * BAY;
	for (const q of [s0 + 0.4, s0 + 5.3]) post(fronts, q, -11.5, 0.1, 0.12, ground(q) - 0.6, 3.2);
	box(fronts, s0 + 0.36, s0 + 5.34, -11.58, -11.44, [3.1, 3.1], [3.24, 3.24], 2);
}
add("HOTLAP_BUILDING_FRONTS", "OutFrame", fronts);

// (the east gable of ribbed sheet, its ribs upright)
const gables = part("HOTLAP_BUILDING_GABLES");
const ribbed = keepFaces(gables.g, (c) => c.every((v) => v[0] < 0));
for (let v = 0; v < ribbed.P.length / 3; v++) {
	const [, o] = so(at(ribbed.P, v * 3), at(ribbed.P, v * 3 + 2));
	ribbed.U.splice(v * 2, 2, o / 2, at(ribbed.P, v * 3 + 1) / 2);
}
gables.g = keepFaces(gables.g, (c) => c.every((v) => v[0] > 0));
add("HOTLAP_BUILDING_GABLE_EAST", "OutRoof", ribbed);

// ---- its roof: light sheets over, dark under; its solar panels in six blocks ---------------------------------------

const roofPart = part("HOTLAP_BUILDING_ROOF");
const up = (g: Geo, want: boolean): Geo => {
	const out = geo();
	for (let t = 0; t < g.I.length; t += 3) {
		const tri = [0, 1, 2].map((k) => at(g.I, t + k));
		const ny = tri.reduce((a, v) => a + at(g.N, v * 3 + 1), 0);
		if (ny >= -0.1 !== want) continue;
		for (const v of tri) {
			out.I.push(out.P.length / 3);
			out.P.push(...g.P.slice(v * 3, v * 3 + 3));
			out.N.push(...g.N.slice(v * 3, v * 3 + 3));
			out.U.push(...g.U.slice(v * 2, v * 2 + 2));
			out.T.push(...g.T.slice(v * 4, v * 4 + 4));
		}
	}
	return out;
};
add("HOTLAP_BUILDING_SOFFIT", "OutRoofDark", up(roofPart.g, false));
add("HOTLAP_BUILDING_ROOF", "OutRoof", up(roofPart.g, true));

const solarWas = part("HOTLAP_BUILDING_SOLAR").g;
const rows: V2[] = [];
for (let v = 0; v < solarWas.P.length / 3; v++) {
	const [, o] = so(at(solarWas.P, v * 3), at(solarWas.P, v * 3 + 2));
	if (!rows.some((r) => Math.abs(r[0] - o) < 0.02)) rows.push([o, at(solarWas.P, v * 3 + 1)]);
}
rows.sort((a, b) => b[0] - a[0]);
const solar = geo();
const GAP = 0.8;
const [first, last] = [-50.1, 49.8];
const block = (last - first - GAP * 5) / 6;
for (let k = 0; k < 6; k++) {
	const s0 = first + k * (block + GAP);
	for (let r = 1; r < rows.length; r++) {
		const [oa, ya] = at(rows, r - 1);
		const [ob, yb] = at(rows, r);
		const l = Math.hypot(oa - ob, ya - yb);
		quad(
			solar,
			[
				[s0, oa, ya],
				[s0 + block, oa, ya],
				[s0 + block, ob, yb],
				[s0, ob, yb],
			],
			[0, (yb - ya) / l, (oa - ob) / l],
			[
				[0, r / 4],
				[block / 4, r / 4],
				[block / 4, (r - 1) / 4],
				[0, (r - 1) / 4],
			],
		);
	}
}
add("HOTLAP_BUILDING_SOLAR", "OutSolar", solar);

// (each block's frame: its edges down to the roof; and the roof's joints, between two blocks, over it from eave to eave)
const edges = geo();
for (let k = 0; k < 6; k++) {
	const s0 = first + k * (block + GAP);
	const s1 = s0 + block;
	for (let r = 1; r < rows.length; r++) {
		const [oa, ya] = at(rows, r - 1);
		const [ob, yb] = at(rows, r);
		for (const [s, n] of [
			[s0, 1],
			[s1, -1],
		] as V2[])
			face(
				edges,
				[
					[s, oa, ya + 0.02],
					[s, ob, yb + 0.02],
					[s, ob, yb - 0.14],
					[s, oa, ya - 0.14],
				],
				[s + n, oa, ya],
			);
	}
	for (const [[o, y], n] of [
		[at(rows, 0), -1],
		[at(rows, rows.length - 1), 1],
	] as [V2, number][])
		face(
			edges,
			[
				[s0, o, y + 0.02],
				[s1, o, y + 0.02],
				[s1, o, y - 0.14],
				[s0, o, y - 0.14],
			],
			[s0, o + n, y],
		);
}
for (let k = 1; k < 6; k++) {
	const s = first + k * (block + GAP) - GAP / 2;
	for (let i = 1; i < over.length; i++) {
		const [[oa, ya], [ob, yb]] = [at(over, i - 1), at(over, i)];
		const d = skew(s);
		const ring = (o: number, y: number): V3[] => [
			[s - 0.09, o + d, y - 0.02],
			[s - 0.06, o + d, y + 0.05],
			[s + 0.06, o + d, y + 0.05],
			[s + 0.09, o + d, y - 0.02],
		];
		solid(edges, ring(oa, ya), ring(ob, yb), { ends: i === 1 || i === over.length - 1 });
	}
}
add("HOTLAP_BUILDING_ROOF_JOINTS", "OutFrame", edges);

// ---- written -------------------------------------------------------------------------------------------------------

/** The materials the model gains, the track's library's: each one's picture. */
const PICTURES: Record<string, string> = {
	OutConcrete: "OUT_concrete",
	HotlapFlood: "HOTLAP_flood",
	HotlapGutter: "HOTLAP_gutter",
	OutPillar: "BuildingPillar",
	OutFrame: "OUT_frame",
	OutLamp: "OUT_lamp",
	OutOpenings: "OUT_openings",
	OutRoof: "BuildingRoof",
	OutWhite: "OUT_white",
};
const listed = doc.extras.kn5.textures as [string, number, string][];
for (const [name, picture] of Object.entries(PICTURES)) {
	let image = doc.images.findIndex((i) => i.name === `${picture}.dds`);
	if (image < 0) {
		image = doc.images.push({ name: `${picture}.dds`, uri: `../textures/${picture}.png` }) - 1;
		listed.push([`${picture}.dds`, 1, `../textures/${picture}.png`]);
	}
	doc.textures.push({ source: image });
	doc.materials.push({
		name,
		extras: { track: { material: name } },
		pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1, baseColorTexture: { index: doc.textures.length - 1 } },
	});
}
// ---- its own materials' pictures, for the track
const SIDE = 256;
function hash(i: number, j: number, k: number): number {
	let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
	h = Math.imul(h ^ (h >>> 13), 1103515245);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}
/** Tiling value noise, -1..1: across and down so many cells. */
function noise(x: number, y: number, across: number, down: number, k: number): number {
	const [u, v] = [(x / SIDE) * across, (y / SIDE) * down];
	const [i, j] = [Math.floor(u), Math.floor(v)];
	const ease = (f: number) => f * f * (3 - 2 * f);
	const [su, sv] = [ease(u - i), ease(v - j)];
	const h = (a: number, b: number) => hash(a % across, b % down, k);
	return ((h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv) * 2 - 1;
}
const worn = (x: number, y: number, k: number) => 0.5 * noise(x, y, 48, 12, k) + 0.3 * noise(x, y, 12, 4, k + 1) + 0.2 * noise(x, y, 100, 100, k + 2);
const DRAWN: Record<string, (x: number, y: number) => V3> = {
	HOTLAP_gutter: (x, y) => {
		const s = 1 + 0.06 * worn(x, y, 15);
		return [66 * s, 78 * s, 100 * s];
	},
	// (a floodlight's glass: its reflector's cells, a light in each, its gasket round them)
	HOTLAP_flood: (x, y) => {
		const [u, v] = [(x + 0.5) / SIDE, (y + 0.5) / SIDE];
		if (Math.min(u, 1 - u) < 0.035 || Math.min(v, 1 - v) < 0.06) return [58, 59, 61];
		const [a, b] = [((u - 0.035) / 0.93) * 8, ((v - 0.06) / 0.88) * 4];
		const [da, db] = [(a % 1) - 0.5, (b % 1) - 0.5];
		if (Math.abs(da) > 0.46 || Math.abs(db) > 0.46) return [120, 122, 124];
		const r = Math.hypot(da, db);
		if (r < 0.13) return [250, 238, 196];
		if (r < 0.19) return [205, 196, 165];
		const s = 172 + 46 * (0.5 - db) + 18 * da;
		return [s, s, s + 3];
	},
};
const trackAt = process.argv.indexOf("--track");
if (trackAt >= 0)
	for (const [name, colour] of Object.entries(DRAWN)) {
		const rgba = new Uint8Array(SIDE * SIDE * 4);
		for (let y = 0; y < SIDE; y++)
			for (let x = 0; x < SIDE; x++) rgba.set([...colour(x, y).map((v) => Math.max(0, Math.min(255, Math.round(v)))), 255], (y * SIDE + x) * 4);
		writeFileSync(join(resolve(process.argv[trackAt + 1] as string), "source", "textures", `${name}.png`), Buffer.from(await pngRgba(rgba, SIDE, SIDE)));
	}

const used = [...parts.values()].filter((p) => p.g.I.length);
const keptMaterials = doc.materials.filter((m) => used.some((p) => p.material === m.name));

const chunks: Buffer[] = [];
let size = 0;
const views: Json[] = [];
const accessors: Json[] = [];
function write(values: number[], type: string, n: number, faces = false): number {
	const b = Buffer.alloc(values.length * 4);
	values.forEach((v, i) => {
		if (faces) b.writeUInt32LE(v, i * 4);
		else b.writeFloatLE(v, i * 4);
	});
	views.push({ buffer: 0, byteOffset: size, byteLength: b.length, target: faces ? 34963 : 34962 });
	const a: Json = { bufferView: views.length - 1, componentType: faces ? 5125 : 5126, count: values.length / n, type };
	if (type === "VEC3") {
		const kept = Array.from({ length: values.length }, (_, i) => b.readFloatLE(i * 4));
		a.min = [0, 1, 2].map((c) => kept.reduce((m, v, i) => (i % 3 === c ? Math.min(m, v) : m), Infinity));
		a.max = [0, 1, 2].map((c) => kept.reduce((m, v, i) => (i % 3 === c ? Math.max(m, v) : m), -Infinity));
	}
	accessors.push(a);
	chunks.push(b);
	size += b.length;
	return accessors.length - 1;
}

const root = doc.nodes[0] as Node;
const nodes: Node[] = [{ ...root, children: used.map((_, i) => i + 1) }];
const kept = (root.extras as { kn5: { file: Json } }).kn5;
kept.file.textures = listed;
const meshes = used.map((p, i) => {
	const { P, N, U, T, I } = p.g;
	nodes.push({ name: p.name, extras: { kn5: { active: 1, visible: 1, transparent: 0, layer: 0 }, track: p.track }, mesh: i });
	return {
		name: p.name,
		primitives: [
			{
				attributes: { POSITION: write(P, "VEC3", 3), NORMAL: write(N, "VEC3", 3), TEXCOORD_0: write(U, "VEC2", 2), TANGENT: write(T, "VEC4", 4) },
				indices: write(I, "SCALAR", 1, true),
				material: keptMaterials.findIndex((m) => m.name === p.material),
			},
		],
	};
});
const out = { ...doc, nodes, meshes, materials: keptMaterials, accessors, bufferViews: views, buffers: [{ byteLength: size }] };
const text = Buffer.from(JSON.stringify(out));
const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(20);
head.writeUInt32LE(0x46546c67, 0);
head.writeUInt32LE(2, 4);
head.writeUInt32LE(28 + json.length + size, 8);
head.writeUInt32LE(json.length, 12);
head.writeUInt32LE(0x4e4f534a, 16);
const binHead = Buffer.alloc(8);
binHead.writeUInt32LE(size, 0);
binHead.writeUInt32LE(0x004e4942, 4);
writeFileSync(join(EDITOR, FILE), Buffer.concat([head, json, binHead, ...chunks]));

const seen = used.filter((p) => p.track.visible !== false);
const span = [0, 1, 2].map((c) => {
	const v = used.flatMap((p) => p.g.P.filter((_, i) => i % 3 === c));
	return (v.reduce((a, b) => Math.max(a, b), -Infinity) - v.reduce((a, b) => Math.min(a, b), Infinity)).toFixed(3);
});
// (the catalogue's: its lamps, its size, its faces)
const CATALOGUE = join(EDITOR, "models/catalogue.json");
const was = readFileSync(CATALOGUE, "utf-8");
const faces = seen.reduce((n, p) => n + p.g.I.length / 3, 0);
const from = was.indexOf('"id": "hotlap_building"');
const until = was.indexOf("\n\t\t}", from);
const lines = lights.map((l) => {
	const list = (v: V3) => `[${v.join(", ")}]`;
	return `\t\t\t\t{\n\t\t\t\t\t"series": "${l.series}",\n\t\t\t\t\t"at": ${list(l.at)}${l.facing ? `,\n\t\t\t\t\t"facing": ${list(l.facing)}` : ""}\n\t\t\t\t}`;
});
const now = was
	.slice(from, until)
	.replace(/"lights": \[(?:\]|[\s\S]*?\n\t\t\t\])/, `"lights": [\n${lines.join(",\n")}\n\t\t\t]`)
	.replace(/"size": \[[^\]]*\]/, `"size": [${span.map(Number).join(", ")}]`)
	.replace(/"triangles": \d+/, `"triangles": ${faces}`);
writeFileSync(CATALOGUE, was.slice(0, from) + now + was.slice(until));
console.log(
	`${FILE}: ${used.length} meshes, ${faces} faces seen, ${lights.length} lights, ${used.reduce((n, p) => n + p.g.I.length / 3, 0)} in all, ${span.join(" x ")} m`,
);
