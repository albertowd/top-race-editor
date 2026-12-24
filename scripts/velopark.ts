// Velopark's own additions to its buildings, from its onboard videos (2024 to 2026) and its site's photographs:
// velopark_pit_gables, the pit building's two gables closed as the real ones are: over each open bay a dark panel from the columns' tops up to the
// roof, lettered (a track's own words on them are its own VpGable... pictures, in its source/textures/models: plain dark panels with their orange
// stripes here), and between them, over the workshop, an off-white wall up to the roof. Made to the editor's pit_building: laid at the same place and
// heading, its origin the building's, 6 cm outside the thin signs under the roof's edges, which it covers.
//
//
// And what stands round it, from the same videos (2024's and 2025's onboards): velopark_tent, the white tent north of the pit building, a low roof of
// four slopes on posts; velopark_store, the low store of bare grey blocks north of it, red louvred doors along its west side under a dark slab that
// stands far out, its north end an open bay; velopark_banner, a cloth banner 8 m long on a frame of tubes (plain: a track's words its own picture of
// VpBanner); velopark_marshal_gazebo, the cream gazebo at the 1500's start, a vented cap on its roof, braced; velopark_marshal_hex, the white six
// sided one at the 1000's; velopark_flags, five flags for the flagpoles (flagpoles: laid at its place and heading); tyre_tractor, a tractor's tyre
// lying on the grass.
//
//   npm run model:velopark   (then npm run pictures -- velopark_pit_gables velopark_tent ...)
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { closeMeshes } from "../src/engine/closed";
import { pngRgba } from "../src/engine/pictures";

const MODELS = join(dirname(fileURLToPath(import.meta.url)), "..", "models");
type V2 = [number, number];
type V3 = [number, number, number];
type Part = { name: string; material: string; P: number[]; N: number[]; U: number[]; T: number[]; I: number[] };
type Model = Map<string, Part>;

const part = (m: Model, material: string): Part => {
	let p = m.get(material);
	if (!p) {
		p = { name: material, material, P: [], N: [], U: [], T: [], I: [] };
		m.set(material, p);
	}
	return p;
};

// ---- faces ---------------------------------------------------------------------------------------------------------

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};

/** A flat polygon, its corners anticlockwise as seen from outside it, its UVs given. */
function face(p: Part, pts: V3[], uv: V2[]) {
	const b = p.P.length / 3;
	const [a, c, d] = pts as [V3, V3, V3];
	const n = unit(cross(sub(c, a), sub(d, a)));
	const t = unit(sub(c, a));
	pts.forEach((q, i) => {
		p.P.push(...q);
		p.N.push(...n);
		p.T.push(...t, 1);
		p.U.push(...(uv[i] as V2));
	});
	for (let i = 1; i + 1 < pts.length; i++) p.I.push(b, b + i, b + i + 1);
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
/** A flat face, its corners anticlockwise as seen from outside, its first edge its foot: its picture tile metres a side, upright from that edge. */
function flat(p: Part, pts: V3[], tile = 1) {
	const [a, b, c] = pts as [V3, V3, V3];
	const t = unit(sub(b, a));
	const up = cross(unit(cross(sub(b, a), sub(c, a))), t);
	face(
		p,
		pts,
		pts.map((q): V2 => [dot(sub(q, a), t) / tile, -dot(sub(q, a), up) / tile]),
	);
}
/** A four cornered face from its lower left corner, anticlockwise as seen from outside: the whole picture over it. */
const whole = (p: Part, a: V3, b: V3, c: V3, d: V3) =>
	face(
		p,
		[a, b, c, d],
		[
			[0, 1],
			[1, 1],
			[1, 0],
			[0, 0],
		],
	);
/** A box by its low and high corners: its six faces (its foot's left out where said: it stands in the ground). */
function box(m: Model, material: string, lo: V3, hi: V3, tile = 1, foot = true) {
	const p = part(m, material);
	const [x0, y0, z0] = lo;
	const [x1, y1, z1] = hi;
	flat(
		p,
		[
			[x0, y0, z1],
			[x1, y0, z1],
			[x1, y1, z1],
			[x0, y1, z1],
		],
		tile,
	);
	flat(
		p,
		[
			[x1, y0, z0],
			[x0, y0, z0],
			[x0, y1, z0],
			[x1, y1, z0],
		],
		tile,
	);
	flat(
		p,
		[
			[x1, y0, z1],
			[x1, y0, z0],
			[x1, y1, z0],
			[x1, y1, z1],
		],
		tile,
	);
	flat(
		p,
		[
			[x0, y0, z0],
			[x0, y0, z1],
			[x0, y1, z1],
			[x0, y1, z0],
		],
		tile,
	);
	flat(
		p,
		[
			[x0, y1, z1],
			[x1, y1, z1],
			[x1, y1, z0],
			[x0, y1, z0],
		],
		tile,
	);
	if (foot)
		flat(
			p,
			[
				[x0, y0, z0],
				[x1, y0, z0],
				[x1, y0, z1],
				[x0, y0, z1],
			],
			tile,
		);
}
/** A square bar from a to b, t thick: its four sides. */
function bar(m: Model, material: string, a: V3, b: V3, t: number) {
	const p = part(m, material);
	const d = unit(sub(b, a));
	const u = unit(cross(d, Math.abs(d[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0]));
	const v = cross(d, u);
	const h = t / 2;
	const at = (o: V3, i: number, j: number) => add(add(o, u, i * h), v, j * h);
	flat(p, [at(a, 1, -1), at(a, 1, 1), at(b, 1, 1), at(b, 1, -1)]);
	flat(p, [at(a, -1, 1), at(a, -1, -1), at(b, -1, -1), at(b, -1, 1)]);
	flat(p, [at(a, 1, 1), at(a, -1, 1), at(b, -1, 1), at(b, 1, 1)]);
	flat(p, [at(a, -1, -1), at(a, 1, -1), at(b, 1, -1), at(b, -1, -1)]);
}
/** A sheet seen from both sides: its face of one material, its back of another. */
function sheet(m: Model, front: string, back: string, pts: V3[], tile = 1) {
	flat(part(m, front), pts, tile);
	flat(part(m, back), [...pts].reverse(), tile);
}
/** A ring about an upright axis at c: its outer side and its top (and its inner side where it has a hole), n sided. */
function ring(m: Model, material: string, c: V3, outer: number, inner: number, high: number, n: number, tile = 1) {
	const p = part(m, material);
	const at = (r: number, i: number, y: number): V3 => [c[0] + r * Math.cos((i / n) * 2 * Math.PI), c[1] + y, c[2] - r * Math.sin((i / n) * 2 * Math.PI)];
	for (let i = 0; i < n; i++) {
		flat(p, [at(outer, i, 0), at(outer, i + 1, 0), at(outer, i + 1, high), at(outer, i, high)], tile);
		flat(
			p,
			inner > 0
				? [at(outer, i, high), at(outer, i + 1, high), at(inner, i + 1, high), at(inner, i, high)]
				: [at(outer, i, high), at(outer, i + 1, high), at(0, 0, high)],
			tile,
		);
		if (inner > 0) flat(p, [at(inner, i + 1, 0), at(inner, i, 0), at(inner, i, high), at(inner, i + 1, high)], tile);
	}
}
// ---- the pictures --------------------------------------------------------------------------------------------------

type RGB = [number, number, number];
interface Pic {
	w: number;
	h: number;
	px: Uint8Array;
	/** seen through as its alpha says (glass) */
	blend?: boolean;
}

function hash(i: number, j: number, k: number): number {
	let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
	h = Math.imul(h ^ (h >>> 13), 1103515245);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}
/** Tiling value noise, -1..1, u and v 0..1. */
function noise(u: number, v: number, cells: number, k: number): number {
	const [x, y] = [u * cells, v * cells];
	const [i, j] = [Math.floor(x), Math.floor(y)];
	const s = (f: number) => f * f * (3 - 2 * f);
	const [su, sv] = [s(x - i), s(y - j)];
	const w = (a: number) => ((a % cells) + cells) % cells;
	const h = (a: number, b: number) => hash(w(a), w(b), k);
	return ((h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv) * 2 - 1;
}
const grain = (u: number, v: number, k: number) => 0.5 * noise(u, v, 64, k) + 0.3 * noise(u, v, 16, k + 1) + 0.2 * noise(u, v, 4, k + 2);

function picture(w: number, h: number, at: (u: number, v: number) => RGB): Pic {
	const px = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const c = at((x + 0.5) / w, (y + 0.5) / h);
			px.set([...c.map((q) => Math.max(0, Math.min(255, Math.round(q)))), 255], (y * w + x) * 4);
		}
	return { w, h, px };
}
/** A plain colour with its grain (amount of it), and dirt run down it from its top (the picture's v 0) where said, and blotches where said. */
const plain = (c: RGB, k: number, amount = 0.06, dirt = 0, blotch = 0) =>
	picture(256, 256, (u, v) => {
		const streak = dirt * Math.max(0, noise(u, 0.5, 24, k + 9)) * (1 - v);
		const spots = blotch * Math.max(0, noise(u, v, 6, k + 11) + 0.4 * noise(u, v, 20, k + 12));
		const s = 1 + amount * grain(u, v, k) + 0.03 * noise(u, v, 2, k + 7) - streak - spots;
		return [c[0] * s, c[1] * s, c[2] * s];
	});
/** Trapezoidal steel sheets, their ribs along the picture's v (4 a metre: the picture a metre), a little rust and grime. */

const DARK: RGB = [35, 35, 40];
/** Concrete blocks 0.4 by 0.2 m laid in bond, their joints darker (the picture 1.6 m a side). */
const blocks = (c: RGB, k: number) =>
	picture(256, 256, (u, v) => {
		const row = Math.floor(v * 8);
		const along = u * 4 + (row % 2) * 0.5;
		const joint = along % 1 < 0.04 || (v * 8) % 1 < 0.08 ? 0.76 : 1;
		const s = joint * (1 + 0.08 * (hash(Math.floor(along) % 4, row, k) - 0.5)) * (1 + 0.06 * grain(u, v, k));
		return [c[0] * s, c[1] * s, c[2] * s];
	});
/** A louvred door or shutter: slats across it, each shaded under the one above, a frame round it. */
const louvre = (c: RGB) =>
	picture(128, 256, (u, v) => {
		const frame = u < 0.05 || u > 0.95 || v < 0.025 || v > 0.975;
		const s = frame ? 0.8 : 0.7 + 0.42 * ((v * 24) % 1);
		return [c[0] * s, c[1] * s, c[2] * s];
	});
const PICS: Record<string, Pic> = {
	// (the panels over the bays, by the gable and the side they are on: dark, their words a track's own pictures of these names)
	VpGableSouthEast: plain(DARK, 601, 0.03),
	VpGableSouthWest: plain(DARK, 603, 0.03),
	VpGableNorthWest: plain(DARK, 605, 0.03),
	VpGableNorthEast: plain(DARK, 607, 0.03),
	// (their backs, seen from under the roof; the wall between them, off-white, a little run with grime)
	VpGableBack: plain([30, 30, 34], 609, 0.04),
	VpGableWall: plain([222, 222, 216], 611, 0.03, 0.06),
	// (the tent: its cloth from over it and from under it, its white tubes, its floor of concrete)
	VpTentCloth: plain([160, 164, 170], 621, 0.03, 0.04),
	VpTentUnder: plain([122, 126, 132], 623, 0.03),
	VpTube: plain([150, 152, 154], 625, 0.03),
	VpFloor: plain([112, 110, 104], 627, 0.08, 0, 0.1),
	// (the store: bare blocks, its pillars and its slab's edge of concrete, its doors and its boxes red, its slab dark, its window shut)
	VpBlock: blocks([74, 79, 82], 631),
	VpPillar: plain([98, 100, 98], 633, 0.07, 0.08),
	VpLouvre: louvre([150, 60, 66]),
	VpRedBox: plain([158, 38, 34], 635, 0.03),
	VpSlab: plain([44, 45, 48], 637, 0.05, 0.05),
	VpShutter: louvre([60, 62, 64]),
	VpDark: plain([20, 20, 22], 639, 0.03),
	// (rubber; the banner's cloth, plain and dark, and its back; galvanised tube; the gazebos' cloth, cream and white; a flag's)
	VpRubber: plain([24, 24, 26], 641, 0.12),
	VpBanner: plain(DARK, 643, 0.03),
	VpBannerBack: plain([30, 30, 34], 645, 0.04),
	VpSteel: plain([104, 107, 110], 647, 0.05),
	VpCream: plain([142, 138, 120], 649, 0.03, 0.04),
	VpCreamUnder: plain([108, 105, 92], 651, 0.03),
	VpWhite: plain([160, 162, 166], 653, 0.03, 0.04),
	VpWhiteUnder: plain([120, 122, 126], 655, 0.03),
	VpFlag: picture(64, 64, (u) => {
		const s = 1 + 0.07 * Math.sin(u * 6 * Math.PI);
		return [205 * s, 205 * s, 207 * s];
	}),
};

// ---- the models ----------------------------------------------------------------------------------------------------

const MADE: Record<string, Model> = {};
/** Models' solid parts and night lights, as the catalogue has them: none here (panels under a roof), printed as the other scripts print theirs. */
const SOLIDS = new Map<Model, [V3, V3][]>();
const LIGHTS: Record<string, { series: string; at: V3; facing?: V3 }[]> = {};
const model = (id: string, fill: (m: Model) => void) => {
	const m: Model = new Map();
	fill(m);
	MADE[id] = m;
};

// The pit building's roof along its south edge, from its model (pit_building.glb): its underside's height by x (x to the west, as the building
// lies), an arc 6 m high over x = -1.5; its north edge the same turned half round. The edge runs askew (the building a parallelogram), and so do the
// thin signs 0.5 m in from it: the line the gables are drawn along, 6 cm outside them.
const ARC_X = [-17.6, -14.9, -13.6, -12.2, -10.9, -9.6, -8.2, -6.9, -5.5, -4.2, -2.8, -1.5, -0.2, 1.2, 2.5, 3.9, 5.2, 6.6, 7.9, 9.2, 10.6, 11.9, 13.3, 14.6];
const ARC_Y = [4.49, 4.95, 5.15, 5.33, 5.49, 5.62, 5.74, 5.83, 5.9, 5.96, 5.99, 6, 5.99, 5.96, 5.9, 5.83, 5.74, 5.62, 5.49, 5.33, 5.15, 4.95, 4.73, 4.49];
const arc = (x: number): number => {
	const i = Math.max(
		1,
		Math.min(
			ARC_X.length - 1,
			ARC_X.findIndex((a) => a >= x),
		),
	);
	const [x0, x1] = [ARC_X[i - 1] as number, ARC_X[i] as number];
	const f = Math.max(0, Math.min(1, (x - x0) / (x1 - x0)));
	return (ARC_Y[i - 1] as number) * (1 - f) + (ARC_Y[i] as number) * f;
};
const line = (x: number) => -13.76 - 0.0946 * (x + 16.67) - 0.06;
const GABLE = {
	/** the panels' foot (the real ones' at the columns' tops); the wall's, the workshop's walls' top, and those walls' plane */
	foot: 3.75,
	wall: 4.23,
	plane: -13.52,
	/** the workshop's walls' ends, the wall's; the panels on from them to 0.4 to 0.6 m short of the roof's eaves */
	east: -5.9,
	west: 8.39,
	long: -17,
	short: 14.2,
	thick: 0.06,
};

model("velopark_pit_gables", (m) => {
	for (const turn of [1, -1]) {
		const at = (x: number, y: number, z: number): V3 => [turn * x, y, turn * z];
		/** A sheet along the line from x0 up to x1 (x0 < x1), from its foot to the roof: its face (the whole picture over its box, its left as seen from
		 * outside at u 0) and its back. */
		const sheet = (material: string, x0: number, x1: number, foot: number) => {
			const xs = [x1, ...ARC_X.filter((x) => x > x0 + 0.05 && x < x1 - 0.05).reverse(), x0];
			const high = Math.max(...xs.map(arc)) - foot;
			const uv = (x: number, y: number): V2 => [(x1 - x) / (x1 - x0), (foot + high - y) / high];
			for (let i = 0; i + 1 < xs.length; i++) {
				const [l, r] = [xs[i] as number, xs[i + 1] as number];
				face(
					part(m, material),
					[at(l, foot, line(l)), at(r, foot, line(r)), at(r, arc(r), line(r)), at(l, arc(l), line(l))],
					[uv(l, foot), uv(r, foot), uv(r, arc(r)), uv(l, arc(l))],
				);
				const k = GABLE.thick;
				face(
					part(m, "VpGableBack"),
					[at(r, foot, line(r) + k), at(l, foot, line(l) + k), at(l, arc(l), line(l) + k), at(r, arc(r), line(r) + k)],
					[
						[r, -foot],
						[l, -foot],
						[l, -arc(l)],
						[r, -arc(r)],
					],
				);
			}
			// (its foot's edge, seen from under it)
			face(
				part(m, "VpGableBack"),
				[at(x1, foot, line(x1)), at(x1, foot, line(x1) + GABLE.thick), at(x0, foot, line(x0) + GABLE.thick), at(x0, foot, line(x0))],
				[
					[0, 0],
					[0, GABLE.thick],
					[x1 - x0, GABLE.thick],
					[x1 - x0, 0],
				],
			);
		};
		sheet(turn > 0 ? "VpGableSouthEast" : "VpGableNorthWest", GABLE.long, GABLE.east, GABLE.foot);
		sheet(turn > 0 ? "VpGableSouthWest" : "VpGableNorthEast", GABLE.west, GABLE.short, GABLE.foot);
		sheet("VpGableWall", GABLE.east, GABLE.west, GABLE.wall);
		// (the wall's soffit, back to the workshop's wall)
		const [e, w, y, p] = [GABLE.east, GABLE.west, GABLE.wall, GABLE.plane];
		face(
			part(m, "VpGableWall"),
			[at(w, y, line(w)), at(w, y, p), at(e, y, p), at(e, y, line(e))],
			[
				[0, 0],
				[0, 1],
				[1, 1],
				[1, 0],
			],
		);
	}
});

// ---- the tent north of the pit building: a low roof of four slopes on white posts, over a floor of concrete (the 2025 onboard, 92 to 94 s) -----------

// (10.7 by 9.8 m: the satellite picture's, between the two pit lanes; it was 13 by 11, the old tent's, over both lanes' edges)
const TENT = { x: 5.35, z: 4.9, eave: 2.5, top: 4.4, ridge: 1.0, drop: 0.3 };
model("velopark_tent", (m) => {
	const { x, z, eave, top, ridge, drop } = TENT;
	// (its floor, its edges down into the ground that falls away round it)
	box(m, "VpFloor", [-x - 0.15, -0.9, -z + 0.25], [x + 0.15, 0.04, z - 0.25], 2, false);
	const posts: V2[] = [];
	for (const px of [-x + 0.1, -x / 3, x / 3, x - 0.1]) for (const pz of [-z + 0.1, z - 0.1]) posts.push([px, pz]);
	for (const px of [-x + 0.1, x - 0.1]) posts.push([px, 0]);
	for (const [px, pz] of posts) box(m, "VpTube", [px - 0.05, -0.9, pz - 0.05], [px + 0.05, eave, pz + 0.05], 1, false);
	SOLIDS.set(
		m,
		posts.map(([px, pz]): [V3, V3] => [
			[px - 0.1, -0.6, pz - 0.1],
			[px + 0.1, eave, pz + 0.1],
		]),
	);
	const c: V3[] = [
		[-x, eave, z],
		[x, eave, z],
		[x, eave, -z],
		[-x, eave, -z],
	];
	const [r0, r1]: [V3, V3] = [
		[-ridge, top, 0],
		[ridge, top, 0],
	];
	const [c0, c1, c2, c3] = c as [V3, V3, V3, V3];
	for (const slope of [
		[c0, c1, r1, r0],
		[c1, c2, r1],
		[c2, c3, r0, r1],
		[c3, c0, r0],
	])
		sheet(m, "VpTentCloth", "VpTentUnder", slope, 2);
	// (the cloth hanging round its eaves, and the tube it hangs from)
	c.forEach((a, i) => {
		const b = c[(i + 1) % 4] as V3;
		sheet(m, "VpTentCloth", "VpTentUnder", [add(a, [0, -drop, 0]), add(b, [0, -drop, 0]), b, a], 2);
	});
});

// ---- the store north of the tent: bare grey blocks between concrete pillars, red louvred doors and red boxes along its west side (+x), a shut
// window at its south end, a dark slab over it standing far out to the west; its north end an open bay, tyres stacked in it (the 2025 onboard, 92.6 s).
// Its east side is on no video: blocks and pillars.

const STORE = { x: 5, south: -14, shut: 8, north: 14, wall: 3, slab: 0.22, out: 1.3 };
model("velopark_store", (m) => {
	const { x, south, shut, north, wall, slab, out } = STORE;
	box(m, "VpBlock", [-x, -0.5, south], [x, wall, shut], 1.6, false);
	const bays = 5;
	const step = (shut - south) / bays;
	for (let i = 0; i <= bays; i++)
		for (const side of [-1, 1])
			box(m, "VpPillar", [side * x - 0.19, -0.5, south + i * step - 0.17], [side * x + 0.19, wall, south + i * step + 0.17], 1, false);
	/** A pane on the west face, from z0 up to z1. */
	const pane = (material: string, z0: number, z1: number, y0: number, y1: number, proud = 0.03) =>
		whole(part(m, material), [x + proud, y0, z1], [x + proud, y0, z0], [x + proud, y1, z0], [x + proud, y1, z1]);
	const mid = (i: number) => south + (i + 0.5) * step;
	pane("VpShutter", mid(0) - 0.7, mid(0) + 0.7, 1.15, 2.2);
	pane("VpLouvre", mid(1) - 0.6, mid(1) + 0.6, 0, 2.15);
	box(m, "VpRedBox", [x, 1.1, mid(2) - 0.3], [x + 0.16, 1.85, mid(2) + 0.3]);
	pane("VpLouvre", mid(3) - 0.6, mid(3) + 0.6, 0, 2.15);
	box(m, "VpRedBox", [x, 1.1, mid(4) - 0.3], [x + 0.16, 1.85, mid(4) + 0.3]);
	// (its slab, far out over the west side)
	box(m, "VpSlab", [-x - 0.5, wall, south - 0.5], [x + out, wall + slab, shut + 0.2], 2);
	// (the open bay: its back wall, its corner pillars, its lower slab, its floor, the tyres stacked in it)
	const low = wall - 0.3;
	box(m, "VpBlock", [-x, -0.5, shut], [-x + 0.2, low, north], 1.6, false);
	box(m, "VpBlock", [-x, -0.5, north - 0.2], [x, low, north], 1.6, false);
	box(m, "VpPillar", [x - 0.19, -0.5, north - 0.36], [x + 0.19, low, north], 1, false);
	box(m, "VpSlab", [-x - 0.5, low, shut + 0.2], [x + out - 0.3, low + slab, north + 0.5], 2);
	box(m, "VpFloor", [-x, -0.5, shut], [x, 0.03, north], 2, false);
	for (const tz of [shut + 1, shut + 1.75, shut + 2.5, shut + 3.25, shut + 4, shut + 4.75])
		for (const tx of [-x + 0.6, -x + 1.3, -x + 2, -x + 2.7])
			ring(m, "VpRubber", [tx, 0.03, tz], 0.32, 0, 1.3 + 0.4 * hash(Math.round(tx * 10), Math.round(tz * 10), 7), 8, 0.4);
	SOLIDS.set(m, [
		[
			[-x, -0.6, south],
			[x, wall, shut],
		],
		[
			[-x, -0.6, shut],
			[-x + 3.1, 1.6, north],
		],
		[
			[x - 0.19, -0.6, north - 0.36],
			[x + 0.19, low, north],
		],
	]);
});

// ---- a cloth banner on a frame of tubes, 8 m long: its cloth plain and dark (a track's words its own picture of VpBanner, the whole of it), read from
// its front (+z); two legs at each end and in its middle, leant fore and aft (the 2025 onboard, 93.2 s: by the tent) -------------------------------------

const BANNER = { half: 4, foot: 0.45, top: 1.45, lean: 0.55 };
model("velopark_banner", (m) => {
	const { half, foot, top, lean } = BANNER;
	whole(part(m, "VpBanner"), [-half, foot, 0.03], [half, foot, 0.03], [half, top, 0.03], [-half, top, 0.03]);
	whole(part(m, "VpBannerBack"), [half, foot, -0.03], [-half, foot, -0.03], [-half, top, -0.03], [half, top, -0.03]);
	for (const bx of [-half, 0, half]) for (const bz of [-lean, lean]) bar(m, "VpSteel", [bx, -0.3, bz], [bx, top + 0.05, 0], 0.04);
	for (const y of [foot - 0.02, top + 0.02]) bar(m, "VpSteel", [-half, y, 0], [half, y, 0], 0.04);
	SOLIDS.set(m, [
		[
			[-half, -0.6, -0.1],
			[half, top, 0.1],
		],
	]);
});

// ---- the marshals' gazebos at the starts: the 1500's cream, 3 m square, a vented cap over its roof, its thin legs braced to their neighbours' feet on
// three sides (the 2025 onboard, 0 s); the 1000's white and six sided (2024's, 60.75 s). Open to their fronts (+z), to the track. -----------------------

model("velopark_marshal_gazebo", (m) => {
	const [half, eave, neck, cap, drop] = [1.5, 2.25, 2.7, 2.82, 0.22];
	const legs: V2[] = [
		[-half, half],
		[half, half],
		[half, -half],
		[-half, -half],
	];
	for (const [lx, lz] of legs) bar(m, "VpSteel", [lx, -0.3, lz], [lx, eave, lz], 0.05);
	// (the braces: each side's but the front's, from one leg's top to the next one's foot)
	for (let i = 1; i < 4; i++) {
		const [a, b] = [legs[i] as V2, legs[(i + 1) % 4] as V2];
		bar(m, "VpSteel", [a[0], eave - 0.1, a[1]], [b[0], 0, b[1]], 0.035);
	}
	const sq = (h: number, y: number): V3[] => [
		[-h, y, h],
		[h, y, h],
		[h, y, -h],
		[-h, y, -h],
	];
	const [low, mid, up] = [sq(half + 0.08, eave), sq(0.45, neck), sq(0.7, cap)];
	const peak: V3 = [0, cap + 0.34, 0];
	for (let i = 0; i < 4; i++) {
		const j = (i + 1) % 4;
		sheet(m, "VpCream", "VpCreamUnder", [low[i] as V3, low[j] as V3, mid[j] as V3, mid[i] as V3], 2);
		sheet(m, "VpCream", "VpCreamUnder", [add(low[i] as V3, [0, -drop, 0]), add(low[j] as V3, [0, -drop, 0]), low[j] as V3, low[i] as V3], 2);
		sheet(m, "VpCream", "VpCreamUnder", [up[i] as V3, up[j] as V3, peak], 2);
		bar(m, "VpSteel", mid[i] as V3, add(mid[i] as V3, [0, cap - neck, 0]), 0.03);
	}
	SOLIDS.set(
		m,
		legs.map(([lx, lz]): [V3, V3] => [
			[lx - 0.08, -0.6, lz - 0.08],
			[lx + 0.08, eave, lz + 0.08],
		]),
	);
});

model("velopark_marshal_hex", (m) => {
	const [r, eave, top, drop] = [2, 2.3, 3.05, 0.2];
	const at = (i: number, rad: number, y: number): V3 => [rad * Math.cos((i / 6) * 2 * Math.PI), y, -rad * Math.sin((i / 6) * 2 * Math.PI)];
	const posts: V3[] = [];
	for (let i = 0; i < 6; i++) {
		const j = i + 1;
		const post = at(i, r - 0.08, 0);
		posts.push(post);
		bar(m, "VpTube", [post[0], -0.3, post[2]], [post[0], eave, post[2]], 0.07);
		sheet(m, "VpWhite", "VpWhiteUnder", [at(i, r + 0.1, eave), at(j, r + 0.1, eave), [0, top, 0]], 2);
		sheet(m, "VpWhite", "VpWhiteUnder", [at(i, r + 0.1, eave - drop), at(j, r + 0.1, eave - drop), at(j, r + 0.1, eave), at(i, r + 0.1, eave)], 2);
	}
	SOLIDS.set(
		m,
		posts.map((q): [V3, V3] => [
			[q[0] - 0.1, -0.6, q[2] - 0.1],
			[q[0] + 0.1, eave, q[2] + 0.1],
		]),
	);
});

// ---- five flags for the row of flagpoles (flagpoles: its poles 2 m apart along z, 10.15 m high), laid at its place and heading: each hanging out to
// the west (+x) from its pole's top, white (a track's own flag its own picture of VpFlag) ------------------------------------------------------------------

model("velopark_flags", (m) => {
	const [top, high] = [10.05, 0.95];
	// (a flag's line out from its pole: metres out, metres it has dropped, metres aside)
	const line: V3[] = [
		[0.04, 0, 0],
		[0.5, 0.05, 0.07],
		[1, 0.2, -0.05],
		[1.45, 0.42, 0.06],
	];
	const reach = (line[line.length - 1] as V3)[0];
	for (let k = 0; k < 5; k++) {
		const pz = (k - 2) * 2;
		for (let i = 0; i + 1 < line.length; i++) {
			const [a, b] = [line[i] as V3, line[i + 1] as V3];
			const turn = k % 2 ? -1 : 1;
			const [al, bl]: [V3, V3] = [
				[a[0], top - high - a[1], pz + turn * a[2]],
				[b[0], top - high - b[1], pz + turn * b[2]],
			];
			const [ah, bh] = [add(al, [0, high, 0]), add(bl, [0, high, 0])];
			const [u0, u1] = [a[0] / reach, b[0] / reach];
			// (seen from the south, -z, the pole on its right; and from the north)
			face(
				part(m, "VpFlag"),
				[bl, al, ah, bh],
				[
					[1 - u1, 1],
					[1 - u0, 1],
					[1 - u0, 0],
					[1 - u1, 0],
				],
			);
			face(
				part(m, "VpFlag"),
				[al, bl, bh, ah],
				[
					[u0, 1],
					[u1, 1],
					[u1, 0],
					[u0, 0],
				],
			);
		}
	}
});

// ---- a tractor's tyre lying on the grass, 1.6 m across (the one by the 1500's gazebo) ---------------------------------------------------------------

model("tyre_tractor", (m) => {
	ring(m, "VpRubber", [0, -0.03, 0], 0.8, 0.42, 0.52, 14, 0.5);
	SOLIDS.set(m, [
		[
			[-0.75, -0.6, -0.75],
			[0.75, 0.5, 0.75],
		],
	]);
});

// ---- the glb -------------------------------------------------------------------------------------------------------

const COLUMNS: Record<string, number> = { VEC4: 4, VEC3: 3, VEC2: 2, SCALAR: 1 };

async function write(id: string, m: Model) {
	// (closed for the games, which draw a face from its front only: what can be seen from behind gets a cap or a back, src/engine/closed.ts)
	closeMeshes([...m.values()].filter((p) => !PICS[p.material]?.blend));
	const chunks: Buffer[] = [];
	let offset = 0;
	const bufferViews: unknown[] = [];
	const accessors: unknown[] = [];
	const view = (bytes: Uint8Array, target?: number) => {
		const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const pad = (4 - (b.length % 4)) % 4;
		chunks.push(b, Buffer.alloc(pad));
		bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: b.length, ...(target ? { target } : {}) });
		offset += b.length + pad;
		return bufferViews.length - 1;
	};
	const accessor = (arr: Float32Array | Uint16Array, type: string, bounds = false) => {
		const floats = arr instanceof Float32Array;
		const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
		const most = (pick: (a: number, b: number) => number, from: number) => [0, 1, 2].map((k) => arr.reduce((v, x, i) => (i % 3 === k ? pick(v, x) : v), from));
		accessors.push({
			bufferView: view(bytes, floats ? 34962 : 34963),
			componentType: floats ? 5126 : 5123,
			count: arr.length / (COLUMNS[type] as number),
			type,
			...(bounds ? { min: most(Math.min, Infinity), max: most(Math.max, -Infinity) } : {}),
		});
		return accessors.length - 1;
	};
	const images: unknown[] = [];
	const materials: unknown[] = [];
	const meshes: unknown[] = [];
	const nodes: unknown[] = [];
	let triangles = 0;
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	for (const p of m.values()) {
		const pic = PICS[p.material];
		if (!pic) throw new Error(`${id}: no picture ${p.material}`);
		if (p.P.length / 3 > 65535) throw new Error(`${id} ${p.name}: too many points`);
		images.push({ bufferView: view(await pngRgba(pic.px, pic.w, pic.h)), mimeType: "image/png", name: p.material });
		materials.push({
			name: p.material,
			pbrMetallicRoughness: { baseColorTexture: { index: images.length - 1 }, metallicFactor: 0, roughnessFactor: pic.blend ? 0.1 : 0.85 },
			...(pic.blend ? { alphaMode: "BLEND" } : {}),
		});
		const attributes = {
			POSITION: accessor(new Float32Array(p.P), "VEC3", true),
			NORMAL: accessor(new Float32Array(p.N), "VEC3"),
			TEXCOORD_0: accessor(new Float32Array(p.U), "VEC2"),
			TANGENT: accessor(new Float32Array(p.T), "VEC4"),
		};
		const indices = accessor(new Uint16Array(p.I), "SCALAR");
		meshes.push({ name: p.name, primitives: [{ attributes, indices, material: materials.length - 1, mode: 4 }] });
		nodes.push({ name: `${id}_${p.name}`.toUpperCase(), mesh: meshes.length - 1 });
		triangles += p.I.length / 3;
		p.P.forEach((v, i) => {
			lo[i % 3] = Math.min(lo[i % 3] as number, v);
			hi[i % 3] = Math.max(hi[i % 3] as number, v);
		});
	}
	const bin = Buffer.concat(chunks);
	const doc = {
		asset: { version: "2.0", generator: "top-race-editor" },
		scene: 0,
		scenes: [{ nodes: nodes.map((_, i) => i) }],
		nodes,
		meshes,
		materials,
		accessors,
		bufferViews,
		images,
		textures: images.map((_, i) => ({ sampler: 0, source: i })),
		samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
		buffers: [{ byteLength: bin.length }],
	};
	let js = Buffer.from(JSON.stringify(doc));
	js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
	const head = Buffer.alloc(12);
	head.writeUInt32LE(0x46546c67, 0);
	head.writeUInt32LE(2, 4);
	head.writeUInt32LE(28 + js.length + bin.length, 8);
	const ch = (len: number, type: number) => {
		const b = Buffer.alloc(8);
		b.writeUInt32LE(len, 0);
		b.writeUInt32LE(type, 4);
		return b;
	};
	writeFileSync(join(MODELS, `${id}.glb`), Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]));
	const size = [0, 1, 2].map((k) => Math.round(((hi[k] as number) - (k === 1 ? 0 : (lo[k] as number))) * 1000) / 1000);
	const solids = SOLIDS.get(m)?.map((s) => s.map((c) => c.map((v) => Math.round(v * 1000) / 1000)));
	console.log(JSON.stringify({ id, ...(solids ? { solids } : {}), size, triangles, bytes: 28 + js.length + bin.length, lights: LIGHTS[id] ?? [] }));
}
for (const [id, m] of Object.entries(MADE)) await write(id, m);
