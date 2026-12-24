// The buildings of a kart club cut into a hillside, first made for Farroupilha from its satellite picture, a drone's video and two onboard videos: the
// pit terrace (a concrete slab on red posts, walked on, a parapet round it, low brick walls under it) and the passage under its end, the club's office (two storeys, white, blue windows,
// red bands), the paddock's small tower (brick under, white over, its big window to the track), the small white blocks (blue foot, red band), the red judges'
// cabin on the bank, the paddock's open shelter, the chain link fence on blue posts, the wall along the street, the rock of the cut the paddock is dug into, laid over the ground,
// and the wooden light poles, street lamps on them. And what a town has round it: its houses, flats, works and street lamps, a soccer pitch and a stadium's stands.
// Each at its own origin, its foot on the ground, its front along +z, metres; its own materials, their pictures made here, inside its file. A panel (the
// terrace, the fence, the rock) lies along x, to be bent along a curve.
//
//   npm run model:club   (then npm run pictures -- pit_terrace club_office ...)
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

/** A flat polygon, its corners anticlockwise as seen from outside it, its UVs given; its normal given where it is not its own (the rock's). */
function face(p: Part, pts: V3[], uv: V2[], normal?: V3[]) {
	const b = p.P.length / 3;
	const [a, c, d] = pts as [V3, V3, V3];
	const n = unit(cross(sub(c, a), sub(d, a)));
	const t = unit(sub(c, a));
	pts.forEach((q, i) => {
		p.P.push(...q);
		p.N.push(...(normal?.[i] ?? n));
		p.T.push(...t, 1);
		p.U.push(...(uv[i] as V2));
	});
	for (let i = 1; i + 1 < pts.length; i++) p.I.push(b, b + i, b + i + 1);
}

/** The whole picture over a rectangle, its corners anticlockwise from its lower left. */
const WHOLE: V2[] = [
	[0, 1],
	[1, 1],
	[1, 0],
	[0, 0],
];

/** A rectangle from its lower left corner, seen from outside: right along r, up along u; tile metres a picture (0: the whole picture over it). */
function rect(p: Part, o: V3, r: V3, u: V3, tile = 1) {
	const w = tile ? Math.hypot(...r) / tile : 1;
	const h = tile ? Math.hypot(...u) / tile : 1;
	const at = (a: number, b: number): V3 => [o[0] + r[0] * a + u[0] * b, o[1] + r[1] * a + u[1] * b, o[2] + r[2] * a + u[2] * b];
	face(
		p,
		[at(0, 0), at(1, 0), at(1, 1), at(0, 1)],
		WHOLE.map(([a, b]): V2 => [a * w, b * h]),
	);
}

/** A box from lo to hi; tile metres a picture; open: the sides left out (of "xXyYzZ", a small letter its low side). */
function box(m: Model, material: string, lo: V3, hi: V3, tile = 1, open = "") {
	const p = part(m, material);
	const [x0, y0, z0] = lo;
	const [x1, y1, z1] = hi;
	const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
	if (!open.includes("Z")) rect(p, [x0, y0, z1], [w, 0, 0], [0, h, 0], tile);
	if (!open.includes("z")) rect(p, [x1, y0, z0], [-w, 0, 0], [0, h, 0], tile);
	if (!open.includes("X")) rect(p, [x1, y0, z1], [0, 0, -d], [0, h, 0], tile);
	if (!open.includes("x")) rect(p, [x0, y0, z0], [0, 0, d], [0, h, 0], tile);
	if (!open.includes("Y")) rect(p, [x0, y1, z1], [w, 0, 0], [0, 0, -d], tile);
	if (!open.includes("y")) rect(p, [x0, y0, z0], [w, 0, 0], [0, 0, d], tile);
}

/** A round post (its sides, no ends), n sides, from one point to another, its radius (and at its far end, where it tapers). */
function round(m: Model, material: string, from: V3, to: V3, r: number, n = 8, rTo = r) {
	const p = part(m, material);
	const axis = unit(sub(to, from));
	const side = unit(cross(axis, Math.abs(axis[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0]));
	const up = cross(axis, side);
	const at = (c: V3, i: number): V3 => {
		const a = (2 * Math.PI * i) / n;
		const R = c === to ? rTo : r;
		return [0, 1, 2].map((k) => (c[k] as number) + R * (Math.cos(a) * (side[k] as number) + Math.sin(a) * (up[k] as number))) as V3;
	};
	const L = Math.hypot(...sub(to, from));
	for (let i = 0; i < n; i++)
		face(
			p,
			[at(from, i), at(from, i + 1), at(to, i + 1), at(to, i)],
			[
				[i / n, L],
				[(i + 1) / n, L],
				[(i + 1) / n, 0],
				[i / n, 0],
			],
		);
}

/** A window (its whole picture) or a door on a wall facing +z, -z, +x or -x: its middle along the wall, its sill, its width and height, the wall's plane. */
function pane(m: Model, way: "Z" | "z" | "X" | "x", mid: number, y: number, w: number, h: number, plane: number, material: string, tile = 0) {
	const o = 0.03;
	const p = part(m, material);
	if (way === "Z") rect(p, [mid - w / 2, y, plane + o], [w, 0, 0], [0, h, 0], tile);
	if (way === "z") rect(p, [mid + w / 2, y, plane - o], [-w, 0, 0], [0, h, 0], tile);
	if (way === "X") rect(p, [plane + o, y, mid + w / 2], [0, 0, -w], [0, h, 0], tile);
	if (way === "x") rect(p, [plane - o, y, mid - w / 2], [0, 0, w], [0, h, 0], tile);
}

/** A band round a box's walls (x and z its half sizes), standing out of them by out, from y0 to y1. */
function band(m: Model, material: string, x: number, z: number, y0: number, y1: number, out = 0.05) {
	box(m, material, [-x - out, y0, -z - out], [x + out, y1, z + out], 1, "yY");
}

// ---- the pictures --------------------------------------------------------------------------------------------------

type RGB = [number, number, number];
type RGBA = [number, number, number, number];
interface Pic {
	w: number;
	h: number;
	px: Uint8Array;
	mask?: boolean;
	/** seen through, by its alpha */
	glass?: boolean;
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

function picture(w: number, h: number, at: (u: number, v: number, x: number, y: number) => RGB | RGBA, mask = false): Pic {
	const px = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const c = at((x + 0.5) / w, (y + 0.5) / h, x, y);
			const rgb = c.slice(0, 3).map((q) => Math.max(0, Math.min(255, Math.round(q))));
			px.set([...rgb, c[3] ?? 255], (y * w + x) * 4);
		}
	return { w, h, px, mask };
}
/** A plain colour with its grain (amount of it), and dirt run down it from its top (the picture's v 0) where said. */
const plain = (c: RGB, k: number, amount = 0.06, dirt = 0) =>
	picture(256, 256, (u, v) => {
		const streak = dirt * Math.max(0, noise(u, 0.5, 24, k + 9)) * (1 - v);
		const s = 1 + amount * grain(u, v, k) + 0.03 * noise(u, v, 2, k + 7) - streak;
		return [c[0] * s, c[1] * s, c[2] * s];
	});
/** A window: its frame of a colour round two panes, the sky dim in them. */
const windowPic = (frame: RGB, k: number) =>
	picture(128, 128, (u, v) => {
		if ([0, 0.5, 1].some((b) => Math.abs(u - b) < 0.045) || Math.abs(v) < 0.05 || Math.abs(v - 1) < 0.05) return frame;
		const s = 1 + 0.25 * (1 - v) + 0.1 * noise(u, v, 4, k);
		return [58 * s, 70 * s, 82 * s];
	});
/** Bricks: rows of so many a picture, their mortar. */
const bricks = (c: RGB, rows: number, k: number) =>
	picture(256, 256, (u, v) => {
		const row = Math.floor(v * rows);
		const f = (v * rows) % 1;
		const g = (u * (rows / 2) + (row % 2) / 2) % 1;
		const s = 1 + 0.1 * grain(u, v, k) + 0.06 * (hash(row, Math.floor(u * (rows / 2) + (row % 2) / 2), k) - 0.5);
		return f < 0.1 || g < 0.04 ? [168 * s, 160 * s, 148 * s] : [c[0] * s, c[1] * s, c[2] * s];
	});

/** Corrugated sheets, their waves down the slope (8 a picture), dark streaks where the rain runs and where lichen grew. */
const sheets = (c: RGB, k: number, stain: number) =>
	picture(256, 256, (u, v) => {
		const run = Math.max(0, 0.6 * noise(u, v * 0.15, 32, k) + 0.5 * noise(u, v, 5, k + 1));
		const s = 1 + 0.1 * Math.sin(u * 16 * Math.PI) + 0.07 * grain(u, v, k + 2) - stain * run - ((v * 2) % 1 > 0.97 ? 0.16 : 0);
		return [c[0] * s, c[1] * s, c[2] * s];
	});

/** A street lamp's reflector: squares of pressed metal, bright where the bulb is, dark past its rim. */
function streetLens(tint: RGB): Pic {
	return picture(256, 256, (u, v) => {
		const d = Math.hypot(u - 0.5, v - 0.5) * 2;
		if (d > 0.97) return [36, 37, 38];
		const bevel = ((u * 20) % 1) - 0.5 - (((v * 20) % 1) - 0.5);
		const s = 104 + 22 * bevel + 60 * Math.exp(-((d / 0.5) ** 2)) + 110 * Math.exp(-((d / 0.17) ** 2));
		return [s * tint[0], s * tint[1], s * tint[2]];
	});
}
/** Its bowl's glass: ribs pressed round it, thicker at their edges, clear between. */
function streetGlass(c: RGB): Pic {
	const p = picture(256, 256, (u, v) => {
		const rib = Math.abs(((u * 14) % 1) - 0.5) * 2;
		const ring = Math.abs(((v * 8) % 1) - 0.5) * 2;
		const edge = Math.max(rib ** 4, 0.8 * ring ** 6);
		const s = 0.78 + 0.3 * edge;
		return [c[0] * s, c[1] * s, c[2] * s, 58 + 92 * edge];
	});
	p.glass = true;
	return p;
}

/** The stalls' numbers, 1 to 32, black on the posts' red: eight a row, four rows, each number in the middle of its square; their digits of five dots by seven. */
const DIGITS = [
	"01110100011001110101110011000101110",
	"00100011000010000100001000010001110",
	"01110100010000100010001000100011111",
	"11110000010000101110000010000111110",
	"00010001100101010010111110001000010",
	"11111100001111000001000011000101110",
	"00110010001000011110100011000101110",
	"11111000010001000100010000100001000",
	"01110100011000101110100011000101110",
	"01110100011000101111000010001001100",
];
const stallNumbers = picture(512, 256, (u, v) => {
	const [col, row] = [Math.floor(u * 8), Math.floor(v * 4)];
	const digits = String(row * 8 + col + 1);
	// (a digit 5 dots wide, a dot between two; the number 7 dots tall, in the middle 60% of its square's height)
	const dots = digits.length * 6 - 1;
	const dot = 0.6 / 7;
	const [x, y] = [(u * 8 - col - 0.5) / dot + dots / 2, (v * 4 - row - 0.2) / dot];
	const s = 1 + 0.06 * grain(u, v, 273);
	const red: RGB = [184 * s, 50 * s, 40 * s];
	if (x < 0 || x >= dots || y < 0 || y >= 7 || Math.floor(x) % 6 === 5) return red;
	const glyph = DIGITS[Number(digits[Math.floor(x / 6)])] as string;
	return glyph[Math.floor(y) * 5 + (Math.floor(x) % 6)] === "1" ? [22, 20, 20] : red;
});

const PICS: Record<string, Pic> = {
	// (the terrace's concrete, grey, run with grime down its fascia; its posts painted a strong red; the brick of its low walls, their grey coping)
	ClubConcrete: plain([170, 170, 164], 201, 0.1, 0.12),
	ClubSlabUnder: plain([150, 148, 140], 203, 0.08),
	ClubPostRed: plain([184, 50, 40], 205, 0.06, 0.05),
	ClubBrick: bricks([150, 74, 52], 16, 207),
	ClubCoping: plain([128, 128, 124], 209, 0.08),
	// (the buildings: white plaster, a little dirty; their bands red; their feet blue; the office's lower walls grey blocks)
	ClubWhite: plain([226, 224, 216], 211, 0.05, 0.06),
	ClubRed: plain([176, 46, 38], 213, 0.06),
	ClubBlue: plain([38, 88, 166], 215, 0.06),
	ClubBlocks: bricks([168, 166, 158], 10, 217),
	ClubRoof: plain([132, 132, 128], 219, 0.12),
	ClubWindowBlue: windowPic([40, 92, 170], 221),
	ClubWindowWhite: windowPic([210, 210, 206], 223),
	ClubDoor: plain([44, 46, 50], 225, 0.05),
	ClubDoorBlue: picture(128, 256, (u, v) => {
		const s = 1 + 0.05 * grain(u, v, 227);
		const panel = Math.abs(u - 0.5) < 0.38 && ((v > 0.08 && v < 0.45) || (v > 0.55 && v < 0.92));
		return panel ? [34 * s, 80 * s, 156 * s] : [44 * s, 98 * s, 180 * s];
	}),
	ClubAwning: plain([28, 40, 72], 229, 0.05),
	// (a white plate, a sign's, its words not drawn; a lamp's diffuser, lit at night)
	ClubPlate: plain([238, 238, 234], 231, 0.02),
	ClubLamp: plain([246, 242, 230], 233, 0.01),
	ClubLampOrange: plain([240, 206, 150], 235, 0.01),
	// (a street lamp: its head's pale metal; the reflector in it, its bulb's light in its middle, as the poles' floodlights have; the bowl of ribbed clear glass
	// under it)
	ClubLampHead: plain([176, 180, 182], 251, 0.05),
	ClubStreetLens: streetLens([1, 1, 1]),
	ClubStreetLensOrange: streetLens([1, 0.86, 0.66]),
	ClubStreetGlass: streetGlass([214, 224, 230]),
	ClubStreetGlassOrange: streetGlass([236, 214, 178]),
	// (the shelter's posts dark steel; its sheets light grey)
	ClubSteel: plain([58, 62, 66], 239, 0.06),
	ClubSheet: picture(256, 256, (u, v) => {
		const s = 1 + 0.12 * Math.sin(u * 16 * Math.PI) + 0.1 * grain(u, v, 241);
		return [186 * s, 184 * s, 176 * s];
	}),
	// (the fence: its posts painted blue; its mesh's diamonds, galvanised, nothing between its wires)
	ClubPostBlue: plain([40, 104, 200], 243, 0.05),
	ClubMesh: picture(
		256,
		256,
		(u, v): RGBA => {
			const n = 8;
			const a = ((u + v) * n) % 1;
			const b = ((u - v + 1) * n) % 1;
			const on = Math.min(a, 1 - a) < 0.05 || Math.min(b, 1 - b) < 0.05;
			return [150, 154, 156, on ? 255 : 0];
		},
		true,
	),
	// (the light poles' wood: a weathered grey brown trunk, its grain and cracks down its length, the picture a metre of it; the ring painted over their white feet)
	ClubPole: picture(256, 256, (u, v) => {
		const long = noise(u, v * 0.02, 64, 255) * 0.5 + noise(u, v * 0.06, 24, 257) * 0.5;
		const crack = Math.abs(noise(u, 0.5 + 0.02 * Math.sin(v * 2 * Math.PI), 20, 259)) < 0.05 ? 0.62 : 1;
		const s = (1 + 0.2 * long + 0.06 * grain(u, v, 261)) * crack;
		return [134 * s, 122 * s, 102 * s];
	}),
	ClubOrange: plain([206, 78, 36], 263, 0.06),
	// (the terrace in steps: its fascia painted white, run with rain, its stalls' partitions a dull red; its awnings, blue and white; the parasols' turquoise)
	ClubFascia: plain([222, 219, 208], 265, 0.05, 0.1),
	ClubPartition: plain([122, 58, 46], 267, 0.1, 0.06),
	// (the stalls as the real ones are: their counters' slabs of dark concrete, the stalls' numbers on their posts, the name along the front of the terrace:
	// the fascia's colour and no more, a track's own words on it its own picture of this name)
	ClubCounterCap: plain([112, 116, 118], 269, 0.1, 0.08),
	ClubStallNumbers: stallNumbers,
	ClubFasciaName: plain([128, 131, 130], 271, 0.05, 0.1),
	// (Farroupilha's as it is painted now: its fascia and the wall along its track side a light grey; its roof's top old concrete, dark with weather)
	ClubFasciaGrey: plain([128, 131, 130], 321, 0.05, 0.1),
	ClubRoofTop: picture(256, 256, (u, v) => {
		const s = 1 + 0.16 * noise(u, v, 3, 323) + 0.1 * noise(u, v, 11, 325) + 0.1 * grain(u, v, 327);
		return [66 * s, 66 * s, 62 * s];
	}),
	// (the podium's blue, its steps' numbers, 1 to 5 in a row, orange on it; a water tank's blue plastic)
	ClubPodiumBlue: plain([34, 92, 196], 329, 0.06),
	ClubPodiumNumbers: picture(320, 64, (u, v) => {
		const n = Math.min(4, Math.floor(u * 5));
		const [x, y] = [(u * 5 - n - 0.5) / 0.1 + 2.5, (v - 0.15) / 0.1];
		const s = 1 + 0.06 * grain(u, v, 331);
		const blue: RGB = [34 * s, 92 * s, 196 * s];
		if (x < 0 || x >= 5 || y < 0 || y >= 7) return blue;
		return (DIGITS[n + 1] as string)[Math.floor(y) * 5 + Math.floor(x)] === "1" ? [226, 96, 44] : blue;
	}),
	ClubTank: picture(64, 64, (u, v) => {
		const s = 0.92 + 0.08 * Math.sin(v * 12 * Math.PI) + 0.04 * grain(u, v, 333);
		return [36 * s, 104 * s, 186 * s];
	}),
	ClubAwningBlue: plain([34, 86, 176], 269, 0.06),
	ClubAwningWhite: plain([228, 228, 222], 271, 0.04),
	ClubTurquoise: plain([112, 178, 222], 273, 0.05),
	// (the tower's plaster, once white, gone grey with rain; curtains drawn in a window; a lattice of grey blocks, its holes square; a wall of rough stone)
	ClubWhiteOld: plain([204, 203, 196], 281, 0.1, 0.14),
	ClubWindowLit: picture(128, 128, (u, v) => {
		const s = 1 + 0.14 * Math.sin(u * 22 * Math.PI) + 0.06 * noise(u, v, 8, 283);
		return Math.abs(u - 0.5) < 0.03 || Math.min(u, 1 - u, v, 1 - v) < 0.045 ? [150, 138, 122] : [128 * s, 104 * s, 78 * s];
	}),
	ClubLattice: picture(
		256,
		256,
		(u, v): RGBA => {
			const [a, b] = [(u * 6) % 1, (v * 6) % 1];
			const s = 1 + 0.14 * grain(u, v, 285);
			return [158 * s, 156 * s, 148 * s, a < 0.34 || b < 0.34 ? 255 : 0];
		},
		true,
	),
	ClubFlagBlue: picture(64, 256, (u, v) => {
		const s = 1 + 0.06 * noise(u, v, 8, 295);
		return Math.hypot((u - 0.5) * 1.3, (v - 0.32) * 4) < 0.42 ? [236 * s, 240 * s, 242 * s] : [86 * s, 176 * s, 222 * s];
	}),
	ClubPostWood: plain([84, 72, 58], 297, 0.2),
	// (a row of dark panes in thin white frames)
	ClubWindowRow: picture(256, 128, (u, v) => {
		const bar = [0, 1 / 4, 1 / 2, 3 / 4, 1].some((b) => Math.abs(u - b) < 0.012) || Math.abs(v) < 0.04 || Math.abs(v - 1) < 0.04 || Math.abs(v - 0.7) < 0.015;
		const s = 1 + 0.3 * (1 - v) + 0.12 * noise(u, v, 4, 275);
		return bar ? [196, 196, 190] : [34 * s, 40 * s, 48 * s];
	}),
	// (the town: its houses' painted plaster; their roofs' fibre cement sheets, gone dark in streaks, clay tiles, or white sheets; a goal's net; a pitch's lines)
	TownWallCream: plain([206, 194, 166], 301, 0.07, 0.12),
	TownWallOchre: plain([188, 148, 98], 303, 0.07, 0.12),
	TownWallSalmon: plain([190, 138, 114], 305, 0.07, 0.12),
	TownWallBlue: plain([152, 170, 180], 307, 0.07, 0.12),
	TownRoofGrey: sheets([134, 131, 125], 309, 0.3),
	TownRoofDark: sheets([104, 101, 98], 311, 0.26),
	TownRoofWhite: sheets([198, 198, 194], 313, 0.1),
	TownRoofTile: picture(256, 256, (u, v) => {
		const row = Math.floor(v * 6);
		const f = (v * 6) % 1;
		const s =
			(0.84 + 0.16 * Math.sin(u * 16 * Math.PI)) *
			(f > 0.88 ? 0.66 : 0.92 + 0.1 * f) *
			(1 + 0.16 * (hash(row, Math.floor(u * 8), 315) - 0.5) + 0.1 * grain(u, v, 317));
		return [158 * s, 84 * s, 62 * s];
	}),
	TownNet: picture(
		128,
		128,
		(u, v): RGBA => {
			const on = Math.min((u * 8) % 1, 1 - ((u * 8) % 1)) < 0.07 || Math.min((v * 8) % 1, 1 - ((v * 8) % 1)) < 0.07;
			return [214, 214, 208, on ? 255 : 0];
		},
		true,
	),
	TownLine: plain([206, 208, 200], 319, 0.16),
	ClubCabinRed: plain([190, 74, 66], 277, 0.06, 0.05),
	ClubCabinPanel: plain([166, 92, 66], 279, 0.08, 0.06),
	// (the cut's rock: layers of grey brown sandstone, cracked, red earth washed down between them, green where something grows)
	ClubRock: picture(512, 512, (u, v) => {
		const layer = Math.sin((v * 9 + 0.35 * noise(u, v, 4, 245)) * 2 * Math.PI);
		const crack = Math.abs(noise(u, v, 12, 247)) < 0.04 ? 0.55 : 1;
		const earth = 0.45 * Math.max(0, noise(u, v, 6, 249) + 0.2 * layer);
		const green = Math.max(0, noise(u, v, 5, 251) - 0.6) * 1.6;
		const s = (0.85 + 0.15 * layer + 0.18 * grain(u, v, 253)) * crack;
		const rock: RGB = [128 * s, 119 * s, 106 * s];
		const red: RGB = [150 * s, 82 * s, 52 * s];
		const leaf: RGB = [70 * s, 96 * s, 46 * s];
		const e = Math.min(earth, 1);
		const g = Math.min(green, 1);
		return [0, 1, 2].map((k) => ((rock[k] as number) * (1 - e) + (red[k] as number) * e) * (1 - g) + (leaf[k] as number) * g) as RGB;
	}),
};

// ---- the models ----------------------------------------------------------------------------------------------------

/** metres a building's walls go into the ground, for the slopes they stand on */
const BELOW = -0.6;
const MADE: Record<string, Model> = {};
/** Models' solid parts (the catalogue's solids, printed as they are made), where a box round all of one would close its ways through, or stand out from its walls
 * as far as its awning, its lamps or its roof do. */
const SOLIDS = new Map<Model, [V3, V3][]>();
const model = (id: string, fill: (m: Model) => void) => {
	const m: Model = new Map();
	fill(m);
	MADE[id] = m;
};

// the pit terrace: two bays of it, each 5 m long, 7.2 m deep (a panel longer than it is deep, so the build lays it along its curve). A concrete slab on two
// rows of square red posts, a deep beam down its front and its back, walked on (a parapet along both its edges); under it, a low brick wall along its back
// and one across at each post, a stall each bay; a lamp under each bay's middle. Its front (+z) to the paddock; laid along a curve, level across on the
// ground at its front.
const TERRACE = { bay: 5, bays: 2, z: 3.6, post: 3, clear: 2.75, under: 3.2, top: 3.45, beam: 2.55, parapet: 0.9 };
model("pit_terrace", (m) => {
	const { bay, bays, z, post, clear, under, top, beam, parapet } = TERRACE;
	const [x0, x1] = [(-bay * bays) / 2, (bay * bays) / 2];
	// (the beam down each edge, the slab over it, the parapet on it)
	for (const s of [-1, 1]) {
		const [zi, zo] = s > 0 ? [post - 0.15, z] : [-z, -post + 0.15];
		box(m, "ClubConcrete", [x0, beam, zi], [x1, top, zo], 2, "xX");
		box(m, "ClubConcrete", [x0, top, s > 0 ? z - 0.15 : -z], [x1, top + parapet, s > 0 ? z : -z + 0.15], 2, "xX");
	}
	// (the slab's underside and its top; the low wall along its back and its coping)
	rect(part(m, "ClubSlabUnder"), [x0, under, -post + 0.15], [x1 - x0, 0, 0], [0, 0, 2 * post - 0.3], 2);
	rect(part(m, "ClubConcrete"), [x0, top, z - 0.15], [x1 - x0, 0, 0], [0, 0, -2 * z + 0.3], 3);
	box(m, "ClubBrick", [x0, BELOW, -post - 0.1], [x1, 1, -post + 0.1], 2, "xXY");
	box(m, "ClubCoping", [x0, 1, -post - 0.13], [x1, 1.06, -post + 0.13], 1, "xX");
	for (let b = 0; b < bays; b++) {
		const a = x0 + b * bay;
		// (a post in each row at the bay's start: panels end to end share theirs, the next panel's at this one's end)
		for (const s of [-1, 1]) box(m, "ClubPostRed", [a, BELOW, s * post - 0.15], [a + 0.3, clear, s * post + 0.15], 1, "yY");
		// (the beam across at the posts; the low wall across, from the back two thirds of the way, its coping; the bay's lamp)
		box(m, "ClubConcrete", [a, clear, -post + 0.15], [a + 0.3, under, post - 0.15], 2, "zZY");
		box(m, "ClubBrick", [a + 0.05, BELOW, -post + 0.1], [a + 0.25, 1, 1], 2, "zY");
		box(m, "ClubCoping", [a + 0.02, 1, -post + 0.1], [a + 0.28, 1.06, 1.03], 1, "z");
		box(m, "ClubLamp", [a + bay / 2 - 0.6, under - 0.06, -0.15], [a + bay / 2 + 0.6, under, 0.15], 0, "Y");
	}
});

// the passage under the terrace's end, the karts' way between the paddock and the track: 6.6 m of the terrace's slab (its beams, its parapets) on a red
// post at each corner and a beam across at each end, open under it both ways (along z), 2.55 m clear under its edge beams; a lamp in its middle. Its front
// (+z) to the paddock, as the terrace's: placed at the terrace's end, square to it.
const PASSAGE = 6.6;
model("pit_passage", (m) => {
	const { z, post, clear, under, top, beam, parapet } = TERRACE;
	const [x0, x1] = [-PASSAGE / 2, PASSAGE / 2];
	for (const s of [-1, 1]) {
		const [zi, zo] = s > 0 ? [post - 0.15, z] : [-z, -post + 0.15];
		box(m, "ClubConcrete", [x0, beam, zi], [x1, top, zo], 2, "xX");
		box(m, "ClubConcrete", [x0, top, s > 0 ? z - 0.15 : -z], [x1, top + parapet, s > 0 ? z : -z + 0.15], 2, "xX");
	}
	rect(part(m, "ClubSlabUnder"), [x0, under, -post + 0.15], [PASSAGE, 0, 0], [0, 0, 2 * post - 0.3], 2);
	rect(part(m, "ClubConcrete"), [x0, top, z - 0.15], [PASSAGE, 0, 0], [0, 0, -2 * z + 0.3], 3);
	for (const a of [x0, x1 - 0.3]) {
		for (const s of [-1, 1]) box(m, "ClubPostRed", [a, BELOW, s * post - 0.15], [a + 0.3, clear, s * post + 0.15], 1, "yY");
		box(m, "ClubConcrete", [a, clear, -post + 0.15], [a + 0.3, under, post - 0.15], 2, "zZY");
	}
	box(m, "ClubLamp", [-0.6, under - 0.06, -0.15], [0.6, under, 0.15], 0, "Y");
});

/** A plain flat roofed building, x and z its half sizes, its walls up to y1, a roof slab over it overhanging by over, a parapet round it (its height). */
function flatBuilding(m: Model, wall: string, x: number, z: number, y1: number, over: number, parapet: number, edge: string) {
	box(m, wall, [-x, BELOW, -z], [x, y1, z], 3, "yY");
	box(m, edge, [-x - over, y1, -z - over], [x + over, y1 + 0.2 + parapet, z + over], 1, "Y");
	rect(part(m, "ClubRoof"), [-x - over + 0.12, y1 + 0.2, z + over - 0.12], [2 * (x + over - 0.12), 0, 0], [0, 0, -2 * (z + over - 0.12)], 3);
}

// the club's office at the south end of the pit terrace: two storeys, 13 by 8 m, white over a foot of grey blocks, a red band between its storeys and round
// its roof, its windows framed blue. Its front (+z) to the paddock: the office's door under a dark awning, its plate beside it, a window each side; upstairs
// a row of windows round it.
model("club_office", (m) => {
	const [x, z, h] = [6.5, 4, 5.9];
	SOLIDS.set(m, [
		[
			[-x, BELOW, -z],
			[x, h + 0.45, z],
		],
	]);
	box(m, "ClubBlocks", [-x, BELOW, -z], [x, 1.2, z], 2, "yY");
	box(m, "ClubWhite", [-x, 1.2, -z], [x, h, z], 3, "yY");
	band(m, "ClubBlue", x, z, BELOW, 0.25, 0.02);
	band(m, "ClubRed", x, z, 2.85, 3.1, 0.08);
	box(m, "ClubRed", [-x - 0.2, h, -z - 0.2], [x + 0.2, h + 0.45, z + 0.2], 1);
	rect(part(m, "ClubRoof"), [-x, h + 0.46, z], [2 * x, 0, 0], [0, 0, -2 * z], 3);
	pane(m, "Z", -3.2, 0, 1.2, 2.2, z, "ClubDoor");
	box(m, "ClubAwning", [-4.2, 2.3, z], [-2.2, 2.4, z + 1.1], 1);
	pane(m, "Z", -1.4, 1.4, 1.3, 0.5, z, "ClubPlate");
	for (const at of [-5.4, 0.6, 3.2, 5.4]) pane(m, "Z", at, 1.1, 1.4, 1.2, z, at === 0.6 || at === 3.2 ? "ClubWindowLit" : "ClubWindowBlue");
	for (const at of [-5, -2.5, 0, 2.5, 5]) {
		pane(m, "Z", at, 3.6, 1.4, 1.3, z, "ClubWindowBlue");
		pane(m, "z", at, 3.6, 1.4, 1.3, -z, "ClubWindowBlue");
	}
	for (const s of [-1, 1]) {
		pane(m, s > 0 ? "X" : "x", 1.5, 3.6, 1.4, 1.3, s * x, "ClubWindowBlue");
		pane(m, s > 0 ? "X" : "x", -1.5, 3.6, 1.4, 1.3, s * x, "ClubWindowBlue");
		pane(m, s > 0 ? "X" : "x", 0, 1.1, 1.2, 1.2, s * x, "ClubWindowBlue");
	}
	// (its lamps: on the wall over the door, at its other end, and one on each end's wall)
	for (const at of [-3.2, 4.3]) box(m, "ClubLamp", [at - 0.2, 2.55, z], [at + 0.2, 2.75, z + 0.15], 0);
	for (const s of [-1, 1]) box(m, "ClubLamp", [s > 0 ? x : -x - 0.15, 3.25, -0.2], [s > 0 ? x + 0.15 : -x, 3.45, 0.2], 0);
});

// the paddock's small tower: two storeys, 6 by 5.4 m, white plaster gone grey, a thin ledge between them and a flat slab over them standing out all round;
// its upper room's two windows to its front (+z) and the track, curtains drawn, four small ones low under the ledge; its door on its left side (+x); a lamp
// at the front's top corner and one over the door.
model("club_tower", (m) => {
	const [x, z] = [3, 2.7];
	SOLIDS.set(m, [
		[
			[-x, BELOW, -z],
			[x, 5.68, z],
		],
	]);
	box(m, "ClubWhiteOld", [-x, BELOW, -z], [x, 5.5, z], 3, "yY");
	band(m, "ClubWhiteOld", x, z, 2.7, 2.82, 0.14);
	rect(part(m, "ClubRoof"), [-x - 0.14, 2.82, z + 0.14], [2 * x + 0.28, 0, 0], [0, 0, -2 * z - 0.28], 3);
	box(m, "ClubCoping", [-x - 0.22, 5.5, -z - 0.3], [x + 0.22, 5.68, z + 0.3], 1);
	for (const at of [-1.35, 1.35]) pane(m, "Z", at, 3.6, 1.1, 1.15, z, "ClubWindowLit");
	for (const at of [-2.1, -1, 0.1, 1.2]) pane(m, "Z", at, 1.85, 0.5, 0.45, z, "ClubWindowRow");
	for (const s of [-1, 1]) pane(m, s > 0 ? "X" : "x", 0, 3.6, 1.4, 1.1, s * x, "ClubWindowRow");
	pane(m, "z", 0, 3.6, 1.2, 1.1, -z, "ClubWindowRow");
	pane(m, "X", 0.9, 0, 1, 2.2, x, "ClubDoor");
	pane(m, "X", -1.2, 1, 1.2, 1.1, x, "ClubWindowLit");
	box(m, "ClubLamp", [x - 0.4, 5.1, z], [x, 5.35, z + 0.2], 0);
	box(m, "ClubLamp", [x, 2.45, 0.7], [x + 0.18, 2.63, 1.1], 0);
});

/** A small white block: x and z its half sizes, h high; a blue foot, a red band round its top; its doors (blue) and windows along its front, by their middles. */
function block(m: Model, x: number, z: number, h: number, doors: number[], windows: number[]) {
	flatBuilding(m, "ClubWhite", x, z, h, 0.1, 0.25, "ClubRed");
	SOLIDS.set(m, [
		[
			[-x, BELOW, -z],
			[x, h + 0.45, z],
		],
	]);
	band(m, "ClubBlue", x, z, BELOW, 0.6, 0.02);
	for (const at of doors) pane(m, "Z", at, 0, 1, 2.1, z, "ClubDoorBlue");
	for (const at of windows) pane(m, "Z", at, 1, 1.2, 1, z, "ClubWindowBlue");
	for (const s of [-1, 1]) pane(m, s > 0 ? "X" : "x", 0, 1, 1.2, 1, s * x, "ClubWindowBlue");
	for (const at of doors) box(m, "ClubLamp", [at - 0.2, 2.35, z], [at + 0.2, 2.55, z + 0.15], 0);
}
// (one by the paddock's tents, 5.4 by 7.6 m; one by the terrace's north end, 12 by 8 m)
model("club_block", (m) => block(m, 2.7, 3.8, 3, [-1.2], [1]));
model("club_hall", (m) => block(m, 6, 4, 3.4, [-4.2, 1.5], [-2.4, -0.6, 3.4, 5]));

// the judges' cabin on the bank over the track: a red box, 3.9 by 2.8 m, 3.1 m high, dark windows along its front (+z) and round its sides over a duller
// panel, a red roof slab standing well out all round; its blue door on its left side (+x).
model("judges_cabin", (m) => {
	const [x, z, h] = [1.95, 1.4, 3.1];
	SOLIDS.set(m, [
		[
			[-x, -1.2, -z],
			[x, h + 0.28, z],
		],
	]);
	box(m, "ClubCabinRed", [-x, -1.2, -z], [x, h, z], 2, "yY");
	box(m, "ClubCabinRed", [-x - 0.7, h, -z - 0.35], [x + 0.7, h + 0.28, z + 0.5], 1);
	pane(m, "Z", 0, 0.95, 3.4, 0.6, z, "ClubCabinPanel", 1);
	pane(m, "Z", 0, 1.6, 3.4, 1.15, z, "ClubWindowRow");
	pane(m, "x", 0, 1.6, 2.2, 1.15, -x, "ClubWindowRow");
	pane(m, "X", 0.75, 1.6, 0.9, 1.15, x, "ClubWindowRow");
	pane(m, "X", -0.5, 0, 0.9, 2.2, x, "ClubDoorBlue");
});

// a step up a bank, 1.1 m wide: laid along a curve up it, a flight; its tread red brick.
model("bank_step", (m) => {
	box(m, "ClubPartition", [-0.18, -0.4, -0.55], [0.18, 0.1, 0.55], 1, "y");
});

// the pit terrace in steps, for a lane that falls: level runs of it, each on its own ground at its middle, the next one lower, so its roof goes down by a step.
// A slab on two rows of round red posts, a white fascia down its back (to the track) and round its ends, a concrete parapet along its front; under it the stalls,
// a partition across at each post from the back two thirds of the way; its ends may be open (the karts' ways under it). Its front (+z) to the lane. Its solid
// parts are its posts and partitions, so karts drive into its stalls and under its ends (printed as it is made: the catalogue's solids).

/** real: as the videos have Farroupilha's stalls (2018 to 2026): square posts, the stalls' numbers on their front ones from first on, a low brick wall under
 * a thick slab of concrete between stalls (a counter, a bench) in place of the partition, two round lamps a stall; name: a sheet over the whole of its front
 * fascia and parapet, for the terrace's name (its material ClubFasciaName). */
function terraceRun(m: Model, bays: number, bay: number, openLow: number, openHigh: number, real?: { first: number; name?: boolean }) {
	const { z, post, clear, under, top, beam } = TERRACE;
	const L = openLow + bays * bay + openHigh;
	const [x0, x1] = [-L / 2, L / 2];
	const DOWN = -1.6;
	const [fascia, roof] = real ? ["ClubFasciaGrey", "ClubRoofTop"] : ["ClubFascia", "ClubConcrete"];
	// (the front: its beam, its parapet; the back's fascia, a little over the slab; the ends')
	box(m, fascia, [x0, beam, post - 0.15], [x1, top, z], 2);
	box(m, fascia, [x0, top, z - 0.15], [x1, top + 0.8, z], 2, "y");
	box(m, fascia, [x0, beam, -z], [x1, top + 0.22, -z + 0.2], 2);
	for (const [a, b] of [
		[x0, x0 + 0.2],
		[x1 - 0.2, x1],
	] as V2[])
		box(m, fascia, [a, beam, -z + 0.2], [b, top + 0.22, z - 0.15], 2, "zZ");
	rect(part(m, "ClubSlabUnder"), [x0, under, -z + 0.2], [L, 0, 0], [0, 0, z + post - 0.35], 2);
	rect(part(m, roof), [x0, top, z - 0.15], [L, 0, 0], [0, 0, -2 * z + 0.35], 3);
	const solid = (lo: V3, hi: V3) => SOLIDS.set(m, [...(SOLIDS.get(m) ?? []), [lo, hi]]);
	const postAt = (a: number, partition: boolean, sides = [-1, 1]) => {
		for (const s of sides) {
			const [lo, hi]: [V3, V3] = [
				[a - 0.12, DOWN, s * post - 0.12],
				[a + 0.12, under, s * post + 0.12],
			];
			if (real) box(m, "ClubPostRed", lo, hi, 1, "yY");
			else round(m, "ClubPostRed", [a, DOWN, s * post], [a, under, s * post], 0.12, 12);
			solid(lo, hi);
		}
		box(m, "ClubConcrete", [a - 0.12, clear, -post + 0.12], [a + 0.12, under, post - 0.12], 2, "zZY");
		if (!partition) return;
		if (real) {
			box(m, "ClubBrick", [a - 0.11, DOWN, -post + 0.12], [a + 0.11, 0.9, 0.9], 1, "zY");
			box(m, "ClubCounterCap", [a - 0.19, 0.9, -post + 0.12], [a + 0.19, 1.02, 1], 1, "z");
			solid([a - 0.19, DOWN, -post + 0.12], [a + 0.19, 1.02, 1]);
			return;
		}
		box(m, "ClubPartition", [a - 0.06, DOWN, -post + 0.12], [a + 0.06, 1.35, 0.9], 2, "z");
		solid([a - 0.06, DOWN, -post + 0.12], [a + 0.06, 1.35, 0.9]);
	};
	for (let b = 0; b <= bays; b++) {
		const a = x0 + openLow + b * bay;
		postAt(Math.min(Math.max(a, x0 + 0.14), x1 - 0.14), true);
		if (b < bays && !real) box(m, "ClubLamp", [a + bay / 2 - 0.6, under - 0.06, -0.15], [a + bay / 2 + 0.6, under, 0.15], 0, "Y");
		if (b >= bays || !real) continue;
		for (const lz of [-1.3, 1.3]) {
			round(m, "ClubLamp", [a + bay / 2, under - 0.07, lz], [a + bay / 2, under, lz], 0.16, 10);
			rect(part(m, "ClubLamp"), [a + bay / 2 - 0.16, under - 0.07, lz - 0.16], [0.32, 0, 0], [0, 0, 0.32], 0);
		}
		// (the stall's number on the front post at its low end, to the lane, 1.85 m up: its square of the numbers' picture)
		const n = real.first + b - 1;
		const [u0, v0] = [(n % 8) / 8, Math.floor(n / 8) / 4];
		const px = Math.min(Math.max(a, x0 + 0.14), x1 - 0.14);
		face(
			part(m, "ClubStallNumbers"),
			[
				[px - 0.12, 1.73, post + 0.125],
				[px + 0.12, 1.73, post + 0.125],
				[px + 0.12, 1.97, post + 0.125],
				[px - 0.12, 1.97, post + 0.125],
			],
			[
				[u0, v0 + 0.25],
				[u0 + 0.125, v0 + 0.25],
				[u0 + 0.125, v0],
				[u0, v0],
			],
		);
	}
	if (real?.name) rect(part(m, "ClubFasciaName"), [x0 + 0.02, beam + 0.01, z + 0.015], [L - 0.04, 0, 0], [0, top + 0.8 - beam - 0.02, 0], 0);
	// (its low end's way: from its first stall to posts at its very end, none between: the karts' lane is all of it)
	if (openLow) postAt(x0 + 0.14, false);
	if (openHigh) postAt(x1 - 0.14, false);
	// (a long way under it: a post at its back on its stalls' side of the way, its front left open for the karts turning out)
	if (openHigh > 9) postAt(x1 - openHigh + 2.2, false, [-1]);
}
model("pit_terrace_south", (m) => terraceRun(m, 5, 4.48, 6.8, 0));
model("pit_terrace_middle", (m) => terraceRun(m, 7, 36 / 7, 0, 0));
model("pit_terrace_north", (m) => terraceRun(m, 5, 5.52, 0, 10));
// the same three runs with the stalls as Farroupilha's are, numbered 1 to 17 from the south run's first; the terrace's name along the middle one's front
model("pit_stalls_south", (m) => terraceRun(m, 5, 4.48, 6.8, 0, { first: 1 }));
model("pit_stalls_middle", (m) => terraceRun(m, 7, 36 / 7, 0, 0, { first: 6, name: true }));
model("pit_stalls_north", (m) => terraceRun(m, 5, 5.52, 0, 10, { first: 13 }));

// Farroupilha's wall along the track side of its pit terrace: light grey as the fascia over it, 1.2 m high under a thick cap that people lean on. A panel 3 m long.
model("pit_wall_grey", (m) => {
	const L = 3;
	box(m, "ClubFasciaGrey", [-L / 2, BELOW, -0.1], [L / 2, 1.08, 0.1], 2, "xXyY");
	box(m, "ClubFasciaGrey", [-L / 2, 1.08, -0.17], [L / 2, 1.2, 0.17], 1, "xX");
});

// Farroupilha's footbridge from the pit terrace's roof to the bank behind the paddock: a steel walk 1.3 m wide, painted blue, a rail each side, level for 14 m
// at the roof's height, then a flight of steps up to the bank's top; on pairs of posts. Along x, the roof at its low end (-x); its heights from the ground at
// its middle (the paddock's floor): the roof 3.03 m over it, the bank 4.66 m.
const BRIDGE = { L: 16.7, level: 14, deck: 3.03, bank: 4.66, w: 0.65, rail: 1.05 };
model("club_footbridge", (m) => {
	const { L, level, deck, bank, w, rail } = BRIDGE;
	const [x0, x1, xs] = [-L / 2, L / 2, -L / 2 + level];
	SOLIDS.set(m, [
		[
			[x0, deck - 0.2, -w],
			[xs, deck + rail, w],
		],
		[
			[xs, deck - 0.2, -w],
			[x1, bank + rail, w],
		],
	]);
	// (the walk: a grey plate on a blue beam each side; under it, from below)
	box(m, "ClubCoping", [x0, deck - 0.04, -w + 0.05], [xs, deck, w - 0.05], 1, "y");
	rect(part(m, "ClubSteel"), [x0, deck - 0.05, -w + 0.05], [xs - x0, 0, 0], [0, 0, 2 * w - 0.1], 1);
	for (const s of [-1, 1]) box(m, "ClubPostBlue", [x0, deck - 0.22, s * w - 0.05], [xs, deck, s * w + 0.05], 1);
	// (the flight: nine steps up to the bank, a string each side)
	const steps = 9;
	const [run, rise] = [(x1 - xs) / steps, (bank - deck) / steps];
	for (let i = 0; i < steps; i++)
		box(m, "ClubCoping", [xs + i * run, deck + i * rise, -w + 0.05], [xs + (i + 1) * run, deck + (i + 1) * rise, w - 0.05], 1, "X");
	for (const s of [-1, 1]) {
		const p = part(m, "ClubPostBlue");
		for (const t of [-1, 1])
			face(
				p,
				t * s > 0
					? [
							[xs, deck - 0.22, s * w + t * 0.05],
							[x1, bank - 0.22, s * w + t * 0.05],
							[x1, bank, s * w + t * 0.05],
							[xs, deck, s * w + t * 0.05],
						]
					: [
							[x1, bank - 0.22, s * w + t * 0.05],
							[xs, deck - 0.22, s * w + t * 0.05],
							[xs, deck, s * w + t * 0.05],
							[x1, bank, s * w + t * 0.05],
						],
				WHOLE,
			);
	}
	// (the rails: a post every 1.75 m, a top rail and one half way; along the walk, then up the flight)
	for (const s of [-1, 1]) {
		const n = Math.round(level / 1.75);
		for (let i = 0; i <= n; i++) {
			const x = x0 + (level * i) / n;
			round(m, "ClubPostBlue", [x, deck, s * w], [x, deck + rail, s * w], 0.025, 6);
		}
		round(m, "ClubPostBlue", [x1, bank, s * w], [x1, bank + rail, s * w], 0.025, 6);
		for (const y of [rail, rail / 2]) {
			round(m, "ClubPostBlue", [x0, deck + y, s * w], [xs, deck + y, s * w], 0.022, 6);
			round(m, "ClubPostBlue", [xs, deck + y, s * w], [x1, bank + y, s * w], 0.022, 6);
		}
	}
	// (its posts: a pair every 4.5 m or so, a tie across under the walk)
	for (const x of [x0 + 0.6, x0 + 5, x0 + 9.5, xs - 0.3]) {
		for (const s of [-1, 1]) round(m, "ClubPostBlue", [x, -1, s * (w - 0.05)], [x, deck - 0.22, s * (w - 0.05)], 0.05, 8);
		round(m, "ClubPostBlue", [x, deck - 0.3, -w + 0.05], [x, deck - 0.3, w - 0.05], 0.03, 6);
	}
});

// the club's podium, against a wall (its back, -z): five steps of painted blue concrete, the winner's in the middle 0.75 m high, the second's and third's beside
// it 0.5 m, the fourth's and fifth's at its ends 0.25 m; each one's number on its front, orange. 3.5 m wide, 1 m deep.
model("club_podium", (m) => {
	const steps: [number, number, number][] = [
		[-1.75, -1.05, 4],
		[-1.05, -0.35, 2],
		[-0.35, 0.35, 1],
		[0.35, 1.05, 3],
		[1.05, 1.75, 5],
	];
	SOLIDS.set(m, [
		[
			[-1.75, BELOW, -0.5],
			[1.75, 0.75, 0.5],
		],
	]);
	for (const [a, b, n] of steps) {
		const h = n === 1 ? 0.75 : n < 4 ? 0.5 : 0.25;
		box(m, "ClubPodiumBlue", [a, BELOW, -0.5], [b, h, 0.5], 1, "y");
		const u0 = (n - 1) / 5;
		face(
			part(m, "ClubPodiumNumbers"),
			[
				[(a + b) / 2 - 0.11, h - 0.23, 0.505],
				[(a + b) / 2 + 0.11, h - 0.23, 0.505],
				[(a + b) / 2 + 0.11, h - 0.01, 0.505],
				[(a + b) / 2 - 0.11, h - 0.01, 0.505],
			],
			[
				[u0 + 0.045, 0.9],
				[u0 + 0.155, 0.9],
				[u0 + 0.155, 0.1],
				[u0 + 0.045, 0.1],
			],
		);
	}
});

// the club's low building on the street side of the car park: one storey, 11.6 by 5.8 m, white over a red foot, a red slab over it standing out all round;
// its front (+z) to the car park: a window, a blue door, a white board (its words not drawn), a small window; a blue water tank on its roof at its right end
// (+x), and beyond that end a lean-to of grey sheets on steel posts, open, 5.4 m long.
model("club_store", (m) => {
	const [x, z, h] = [5.8, 2.9, 2.75];
	SOLIDS.set(m, [
		[
			[-x, BELOW, -z],
			[x, h + 0.22, z],
		],
	]);
	box(m, "ClubWhite", [-x, BELOW, -z], [x, h, z], 3, "yY");
	band(m, "ClubRed", x, z, BELOW, 0.45, 0.02);
	box(m, "ClubRed", [-x - 0.3, h, -z - 0.3], [x + 0.3, h + 0.22, z + 0.3], 1);
	rect(part(m, "ClubRoof"), [-x - 0.25, h + 0.225, z + 0.25], [2 * x + 0.5, 0, 0], [0, 0, -2 * z - 0.5], 3);
	pane(m, "Z", -4.3, 1, 1.5, 1.1, z, "ClubWindowRow");
	pane(m, "Z", -2.6, 0, 1, 2.1, z, "ClubDoorBlue");
	pane(m, "Z", 0, 1.1, 2.6, 1.1, z, "ClubPlate");
	pane(m, "Z", 3.4, 1.5, 0.9, 0.55, z, "ClubWindowRow");
	for (const s of [-1, 1]) pane(m, s > 0 ? "X" : "x", 0, 1.1, 1.2, 1, s * x, "ClubWindowRow");
	box(m, "ClubLamp", [-2.8, 2.3, z], [-2.4, 2.5, z + 0.15], 0);
	// (the tank, on a slab; the lean-to)
	round(m, "ClubTank", [x - 1.3, h + 0.22, -z + 1.2], [x - 1.3, h + 1.3, -z + 1.2], 0.75, 14, 0.7);
	const lid = part(m, "ClubTank");
	const ring: V3[] = Array.from({ length: 14 }, (_, i): V3 => {
		const a = (2 * Math.PI * i) / 14;
		return [x - 1.3 + 0.7 * Math.cos(a), h + 1.3, -z + 1.2 - 0.7 * Math.sin(a)];
	});
	for (let i = 0; i < 14; i++)
		face(
			lid,
			[[x - 1.3, h + 1.42, -z + 1.2], ring[i] as V3, ring[(i + 1) % 14] as V3],
			[
				[0.5, 0],
				[0, 1],
				[1, 1],
			],
		);
	const [a, b] = [x + 0.3, x + 5.7];
	for (const at of [a + 0.15, b - 0.15])
		for (const sz of [-1, 1]) round(m, "ClubSteel", [at, BELOW, sz * (z - 0.2)], [at, sz > 0 ? 2.35 : 2.75, sz * (z - 0.2)], 0.05, 6);
	rect(part(m, "ClubSheet"), [a, 2.3, z + 0.3], [b - a, 0, 0], [0, 0.5, -2 * z - 0.6], 2);
	rect(part(m, "ClubSheet"), [b, 2.28, z + 0.3], [a - b, 0, 0], [0, 0.5, -2 * z - 0.6], 2);
});

/** An awning L long: a sheet from a wall (its z 0) out 1.7 m and down, its front edge turned down, on two thin arms; seen from under it too. */
function awning(m: Model, L: number, cloth: string) {
	const p = part(m, cloth);
	const [hi, lo, out] = [2.95, 2.3, 1.7];
	rect(p, [-L / 2, lo, out], [L, 0, 0], [0, hi - lo, -out], 1);
	rect(p, [L / 2, lo, out], [-L, 0, 0], [0, hi - lo, -out], 1);
	box(m, cloth, [-L / 2, lo - 0.2, out - 0.01], [L / 2, lo, out + 0.01], 1);
	for (const s of [-1, 1]) round(m, "ClubSteel", [s * (L / 2 - 0.1), lo - 0.1, 0.02], [s * (L / 2 - 0.1), lo, out], 0.02, 6);
}
model("awning_blue", (m) => awning(m, 9.5, "ClubAwningBlue"));
model("awning_white", (m) => awning(m, 4.5, "ClubAwningWhite"));

// a square parasol, 2.3 m across, light blue and white by turns, on a steel pole, 2.5 m high.
model("parasol", (m) => {
	round(m, "ClubSteel", [0, BELOW, 0], [0, 2.45, 0], 0.025, 6);
	const c: V3[] = [
		[-1.15, 2.05, 1.15],
		[1.15, 2.05, 1.15],
		[1.15, 2.05, -1.15],
		[-1.15, 2.05, -1.15],
	];
	const peak: V3 = [0, 2.5, 0];
	const uv: V2[] = [
		[0, 1],
		[1, 1],
		[0.5, 0],
	];
	c.forEach((a, i) => {
		const b = c[(i + 1) % 4] as V3;
		const p = part(m, i % 2 ? "ClubAwningWhite" : "ClubTurquoise");
		face(p, [a, b, peak], uv);
		face(p, [b, a, peak], uv);
	});
});

// the paddock's house, by the karts' tents, its front (+z) to the track: at its right (-x) two storeys, 12 by 8 m, white, the upper one's dark windows in two
// rows of panes over a red band, a karts' port under half of it; at its left (+x) a low row, 12.4 by 7 m, white over red, its flat
// roof walked on, a blue rail round it.
model("paddock_house", (m) => {
	const [a, b, c] = [-12.2, 0, 12.4];
	const [z, up, h] = [4, 2.9, 5.7];
	// (its ground floor's closed half, its port's back and post, its upper floor, the row)
	SOLIDS.set(m, [
		[
			[a + 6, -1, -z],
			[b, up, z],
		],
		[
			[a, -1, -z],
			[a + 6, up, -z + 0.2],
		],
		[
			[a, -1, z - 0.3],
			[a + 0.3, up, z],
		],
		[
			[a, up, -z],
			[b, h + 0.18, z],
		],
		[
			[b, -1, -z + 0.6],
			[c, 3.1, z - 0.4],
		],
	]);
	// (the house: its ground floor's closed half, the back of its open one, its post; its upper floor)
	box(m, "ClubWhite", [a + 6, -1, -z], [b, up, z], 3, "yY");
	box(m, "ClubWhite", [a, -1, -z], [a + 6, up, -z + 0.2], 3, "yYX");
	box(m, "ClubCabinRed", [a, -1, z - 0.3], [a + 0.3, up, z], 1, "yY");
	box(m, "ClubWhite", [a, up, -z], [b, h, z], 3);
	box(m, "ClubRed", [a - 0.04, up - 0.05, -z - 0.04], [b + 0.04, up + 0.3, z + 0.04], 1);
	box(m, "ClubRoof", [a - 0.4, h, -z - 0.4], [b + 0.4, h + 0.18, z + 0.5], 3);
	for (const at of [a + 3.2, a + 8.8]) pane(m, "Z", at, up + 0.95, 3.6, 1.3, z, "ClubWindowRow");
	pane(m, "x", 0, up + 0.95, 3.2, 1.3, a, "ClubWindowRow");
	pane(m, "Z", a + 8.6, 1, 2.4, 1.3, z, "ClubAwningBlue", 1);
	pane(m, "X", -1, up, 1, 2.1, b, "ClubDoorBlue");
	box(m, "ClubLamp", [a + 2.6, up - 0.11, -0.15], [a + 3.8, up - 0.05, 0.15], 0, "Y");
	// (its lamps along the front, over the port and the row's doors, and one at the upper floor's corner)
	for (const [at, y, w] of [
		[a + 8.6, up - 0.4, z],
		[b + 4.8, 2.4, z - 0.4],
		[b + 10.8, 2.4, z - 0.4],
		[a + 6, h - 0.35, z],
	] as V3[])
		box(m, "ClubLamp", [at - 0.2, y, w], [at + 0.2, y + 0.2, w + 0.16], 0);
	box(m, "ClubRed", [a - 0.44, h + 0.02, -z - 0.44], [b + 0.44, h + 0.16, z + 0.54], 1, "yY");
	// (the row)
	box(m, "ClubWhite", [b, -1, -z + 0.6], [c, 2.95, z - 0.4], 3, "yYx");
	box(m, "ClubRoof", [b, 2.95, -z + 0.5], [c + 0.1, 3.1, z - 0.3], 3, "x");
	box(m, "ClubRed", [b, 2.72, z - 0.4], [c + 0.03, 2.95, z - 0.36], 1);
	for (const at of [b + 2, b + 7.6]) {
		pane(m, "Z", at, 1, 2, 1.1, z - 0.4, "ClubWindowRow");
	}
	pane(m, "Z", b + 4.8, 0, 1, 2.1, z - 0.4, "ClubDoorBlue");
	pane(m, "Z", b + 10.8, 0, 1, 2.1, z - 0.4, "ClubDoorBlue");
	const rail = (p0: V3, p1: V3) => {
		for (const y of [3.6, 4.05]) round(m, "ClubPostBlue", [p0[0], y, p0[2]], [p1[0], y, p1[2]], 0.025, 6);
		const n = Math.round(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) / 2);
		for (let i = 0; i <= n; i++) {
			const at = (k: 0 | 2) => p0[k] + ((p1[k] - p0[k]) * i) / n;
			round(m, "ClubPostBlue", [at(0), 3.1, at(2)], [at(0), 4.07, at(2)], 0.025, 6);
		}
	};
	rail([b + 0.2, 0, z - 0.5], [c - 0.1, 0, z - 0.5]);
	rail([c - 0.1, 0, z - 0.5], [c - 0.1, 0, -z + 0.7]);
});

// the paddock's open shelter: a flat roof of light grey sheets on six dark steel posts, 11 by 7 m, 3.2 m high, open all round.
model("paddock_shelter", (m) => {
	const [x, z, h] = [5.5, 3.5, 3.2];
	for (const sx of [-1, 0, 1])
		for (const sz of [-1, 1]) round(m, "ClubSteel", [sx * (x - 0.3), BELOW, sz * (z - 0.3)], [sx * (x - 0.3), h, sz * (z - 0.3)], 0.06);
	for (const sz of [-1, 1]) box(m, "ClubSteel", [-x, h - 0.25, sz * (z - 0.3) - 0.05], [x, h, sz * (z - 0.3) + 0.05], 1);
	box(m, "ClubSheet", [-x, h, -z], [x, h + 0.06, z], 2, "y");
	rect(part(m, "ClubSheet"), [-x, h, -z], [2 * x, 0, 0], [0, 0, 2 * z], 2);
});

// the chain link fence round the paddock: a panel 2.5 m long, 2 m high, a blue round post at its start (panels end to end share theirs), its top rail.
model("fence_chain", (m) => {
	const L = 2.5;
	round(m, "ClubPostBlue", [-L / 2, BELOW, 0], [-L / 2, 2.05, 0], 0.03, 6);
	round(m, "ClubPostBlue", [-L / 2, 1.98, 0], [L / 2, 1.98, 0], 0.02, 6);
	// (the mesh both ways round, the games drawing a face from its front only)
	rect(part(m, "ClubMesh"), [-L / 2, 0.03, 0], [L, 0, 0], [0, 1.95, 0], 1);
	rect(part(m, "ClubMesh"), [L / 2, 0.03, 0], [-L, 0, 0], [0, 1.95, 0], 1);
});

// a wire fence on dark wooden posts, as round a field: a panel 2.5 m long, 1.5 m high, a post at its start, five wires.
model("fence_wood", (m) => {
	const L = 2.5;
	round(m, "ClubPostWood", [-L / 2, BELOW, 0], [-L / 2, 1.5, 0], 0.06, 6, 0.05);
	for (const y of [0.3, 0.6, 0.9, 1.15, 1.4]) round(m, "ClubSteel", [-L / 2, y, 0], [L / 2, y, 0], 0.006, 3);
});

// a screen of grey lattice blocks, 1.6 m high: a panel 2 m long, its holes seen through, both ways round.
model("wall_lattice", (m) => {
	const L = 2;
	for (const s of [-1, 1]) rect(part(m, "ClubLattice"), [(-s * L) / 2, BELOW, s * 0.05], [s * L, 0, 0], [0, 1.55 - BELOW, 0], 1.5);
	box(m, "ClubCoping", [-L / 2, 1.55, -0.07], [L / 2, 1.62, 0.07], 1, "xX");
});

// the low wall along a pit building's lane, painted white: a panel 3 m long, 1.6 m high.
model("wall_low_white", (m) => {
	const L = 3;
	box(m, "ClubFascia", [-L / 2, BELOW, -0.1], [L / 2, 1.52, 0.1], 2, "xXyY");
	box(m, "ClubFascia", [-L / 2, 1.52, -0.14], [L / 2, 1.58, 0.14], 1, "xX");
});

// a feather flag, light blue, a white badge on it: 3.4 m high on its bent rod, its cloth 0.75 m wide, seen from both sides.
model("feather_flag", (m) => {
	round(m, "ClubSteel", [0, BELOW, 0], [0, 2.6, 0], 0.02, 6);
	round(m, "ClubSteel", [0, 2.6, 0], [0.35, 3.4, 0], 0.018, 6);
	const p = part(m, "ClubFlagBlue");
	const c: V3[] = [
		[0.03, 0.75, 0],
		[0.75, 0.95, 0],
		[0.78, 3, 0],
		[0.36, 3.38, 0],
		[0.03, 2.6, 0],
	];
	const uv = c.map(([a, b]): V2 => [a / 0.78, 1 - (b - 0.75) / 2.65]);
	face(p, c, uv);
	face(p, [...c].reverse(), [...uv].reverse());
});

// the club's wall along the street: white plaster over a foot of grey blocks on its front, a grey coping, 1.6 m over the ground at its front and 8 m
// down from there, so it holds up whichever side is higher (its front, +z, that side: laid along a curve with the higher ground to its right, level
// across on the ground there). A panel 3 m long.
model("club_wall", (m) => {
	const L = 3;
	// (its ends closed: a wall's last panel shows one, and the games draw nothing of a face from behind)
	box(m, "ClubWhite", [-L / 2, -8, -0.12], [L / 2, 1.55, 0.12], 2, "yY");
	box(m, "ClubCoping", [-L / 2, 1.55, -0.16], [L / 2, 1.62, 0.16], 1);
	box(m, "ClubBlocks", [-L / 2 + 0.02, -8, 0.12], [L / 2 - 0.02, 0.35, 0.15], 2, "y");
});

// the rock of the cut the paddock is dug into: a skin laid over the ground's own cut, 4 m long, from its foot (+z, on the paddock) 3.6 m back into the
// hill, each of its points on the ground under it and a little out of it, lumpy; its rock seen from the paddock (its normals out of the cut), its texture
// stretched up the face. The cut itself is the ground's (the terrain's edit): this only dresses it.
const ROCK = { L: 4, front: 0.3, back: -3.3, along: 16, across: 18 };
model("rock_face", (m) => {
	const { L, front, back, along, across } = ROCK;
	const p = part(m, "ClubRock");
	/** across the skin: 0 at its foot, 1 at its back; how far out of the ground (a little at its edges, its rows between well clear of it, so the two never
	 * fight for the same place); how far it leans out of the cut there */
	const out = (t: number, i: number, j: number) =>
		0.03 + Math.min(t * across, (1 - t) * across, 1) * (0.1 + 0.3 * hash(i % along, j, 301) * Math.sin(Math.PI * t) ** 0.6);
	const lean = (t: number) => Math.sin(Math.PI * Math.min(Math.max((t - 0.05) / 0.8, 0), 1));
	const at = (i: number, j: number): V3 => {
		const t = j / across;
		return [-L / 2 + (L * i) / along, out(t, i, j), front + (back - front) * t];
	};
	const normal = (j: number): V3 => {
		const k = lean(j / across) * 0.85;
		return unit([0, 1 - k, k * 1.6]);
	};
	const uv = (i: number, j: number): V2 => [(L * i) / along / 3, ((front - (front + ((back - front) * j) / across)) * 2.2) / 3];
	for (let i = 0; i < along; i++)
		for (let j = 0; j < across; j++) {
			const c: [number, number][] = [
				[i, j],
				[i + 1, j],
				[i + 1, j + 1],
				[i, j + 1],
			];
			face(
				p,
				c.map(([a, b]) => at(a, b)),
				c.map(([a, b]) => uv(a, b)),
				c.map(([, b]) => normal(b)),
			);
		}
});

// the light poles: a round wooden pole, 9.5 m high, grey with weather, its street lamps on thin arms from a bracket under its top. Three of them: the
// infield's, two arms in a V (along x), its foot painted white under an orange ring; the same with a dark lap board strapped low on it (its face, +z); the one
// along the woods, a single short arm (+z), its foot in red and white bands.
const POLE = { h: 10.6, r: 0.16, rTop: 0.1, bracket: 9.25, arm: 1.15 };
/** the poles round the track: a lower one */
const EDGE = 8.6;
/** the pole's radius at a height */
const poleR = (y: number) => POLE.r + ((POLE.rTop - POLE.r) * Math.max(y, 0)) / POLE.h;
/** A band painted round the pole. */
const ring = (m: Model, material: string, y0: number, y1: number) => round(m, material, [0, y0, 0], [0, y1, 0], poleR(y0) + 0.006, 10, poleR(y1) + 0.006);
/** A street lamp's head, from its neck to its nose: metres along it, half its width, its metal's height over its rim, its glass bowl's depth under it. */
const HEAD: [number, number, number, number][] = [
	[-0.04, 0.035, 0.035, 0.03],
	[0.08, 0.1, 0.085, 0.045],
	[0.15, 0.135, 0.105, 0.05],
	[0.22, 0.152, 0.112, 0.12],
	[0.36, 0.16, 0.11, 0.165],
	[0.5, 0.145, 0.092, 0.15],
	[0.6, 0.105, 0.066, 0.09],
	[0.655, 0.04, 0.03, 0.012],
];
/** A street lamp on its arm: from the pole at y, out along a way (level, unit) by out and up by up; its head of pale metal, under it a reflector, its bulb
 * and a bowl of clear ribbed glass, all three lit at night. */
function streetLamp(m: Model, y: number, way: V2, out: number, up: number, orange = false) {
	const kind = orange ? "Orange" : "";
	const along = (d: number, h: number): V3 => [way[0] * d, h, way[1] * d];
	round(m, "ClubSteel", along(0.08, y), along(out, y + up), 0.022, 6);
	// (the head rises a little to its nose: a point of it, from its place along, across and over its rim)
	const [c, s] = [Math.cos(0.2), Math.sin(0.2)];
	const at = (d: number, w: number, h: number): V3 => {
		const o = along(out + d * c - h * s, y + up + d * s + h * c);
		return [o[0] + w * way[1], o[1], o[2] - w * way[0]];
	};
	const turned = (w: number, h: number): V3 => unit([w * way[1] - h * s * way[0], h * c, -w * way[0] - h * s * way[1]]);
	// a half of the head, from one side round to the other: the metal's (over: 1) or the bowl's (-1), between two of its places
	const half = (material: string, over: 1 | -1, from: number, to: number, n: number) => {
		const p = part(m, material);
		const size = (i: number) => HEAD[i] as [number, number, number, number];
		const on = (i: number, k: number) => {
			const [d, w, metal, bowl] = size(i);
			const a = (Math.PI * k) / n;
			const h = over > 0 ? metal : bowl;
			return { q: at(d, w * Math.cos(a), over * h * Math.sin(a)), n: turned(Math.cos(a) / Math.max(w, 0.02), (over * Math.sin(a)) / Math.max(h, 0.02)) };
		};
		for (let i = from; i < to; i++)
			for (let k = 0; k < n; k++) {
				const four = [on(i, k), on(i + 1, k), on(i + 1, k + 1), on(i, k + 1)];
				const uv: V2[] = [
					[i / 7, k / n],
					[(i + 1) / 7, k / n],
					[(i + 1) / 7, (k + 1) / n],
					[i / 7, (k + 1) / n],
				];
				const [a, b, e] = [four[0]?.q, four[1]?.q, four[2]?.q] as [V3, V3, V3];
				const flat = cross(sub(b, a), sub(e, a));
				const out = four[0]?.n as V3;
				if (flat[0] * out[0] + flat[1] * out[1] + flat[2] * out[2] < 0) {
					four.reverse();
					uv.reverse();
				}
				face(
					p,
					four.map((f) => f.q),
					uv,
					four.map((f) => f.n),
				);
			}
	};
	half("ClubLampHead", 1, 0, 7, 6);
	half("ClubLampHead", -1, 0, 2, 4);
	half(`ClubStreetGlass${kind}`, -1, 2, 7, 6);
	// (the reflector, a little up in the metal; seen from under it)
	const eight = Array.from({ length: 12 }, (_, i) => (-i * Math.PI) / 6);
	face(
		part(m, `ClubStreetLens${kind}`),
		eight.map((a) => at(0.385 + 0.235 * Math.cos(a), 0.14 * Math.sin(a), 0.004)),
		eight.map((a): V2 => [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)]),
	);
	const bulb = `ClubLamp${kind}`;
	const sizes: [number, number][] = [
		[0.27, 0.012],
		[0.31, 0.04],
		[0.42, 0.048],
		[0.5, 0.012],
	];
	sizes.slice(1).forEach(([d, r], i) => {
		const [d0, r0] = sizes[i] as [number, number];
		round(m, bulb, at(d0, 0, -0.055), at(d, 0, -0.055), r0, 8, r);
	});
}
const woodPole = (m: Model, h = POLE.h, bracket = POLE.bracket) => {
	const { r, rTop } = POLE;
	round(m, "ClubPole", [0, BELOW, 0], [0, h, 0], r, 10, rTop);
	const top = part(m, "ClubPole");
	const rim = (i: number): V3 => [rTop * Math.cos((i * Math.PI) / 5), h, -rTop * Math.sin((i * Math.PI) / 5)];
	const ten = Array.from({ length: 10 }, (_, i) => i);
	face(
		top,
		ten.map(rim),
		ten.map((i): V2 => [0.5 + 0.1 * Math.cos((i * Math.PI) / 5), 0.5 + 0.1 * Math.sin((i * Math.PI) / 5)]),
	);
	// (the bracket the arms start from, its insulators over it)
	round(m, "ClubSteel", [0, bracket - 0.12, 0], [0, bracket + 0.12, 0], poleR(bracket) + 0.015, 10);
};
const infieldPole = (m: Model) => {
	woodPole(m);
	ring(m, "ClubWhite", BELOW, 1.15);
	ring(m, "ClubOrange", 1.15, 1.35);
	for (const s of [-1, 1]) streetLamp(m, POLE.bracket, [s, 0], POLE.arm, POLE.arm);
	box(m, "ClubSteel", [-0.1, POLE.bracket - 0.35, 0.1], [0.1, POLE.bracket - 0.1, 0.24], 1);
};
model("wood_light_pole", infieldPole);
model("wood_light_pole_board", (m) => {
	infieldPole(m);
	box(m, "ClubSteel", [-0.3, 1.5, 0.12], [0.3, 3.7, 0.42], 1);
	rect(part(m, "ClubDoor"), [-0.25, 1.56, 0.43], [0.5, 0, 0], [0, 2.08, 0], 1);
});
const edgePole = (m: Model) => {
	woodPole(m, EDGE, EDGE - 1.6);
	ring(m, "ClubWhite", BELOW, 1.1);
};
model("wood_light_pole_edge", (m) => {
	edgePole(m);
	streetLamp(m, EDGE - 0.5, [0, 1], 0.45, 0.2);
});
model("wood_light_pole_banded", (m) => {
	woodPole(m, EDGE, EDGE - 1.6);
	for (let i = 0; i < 9; i++) ring(m, i % 2 ? "ClubWhite" : "ClubRed", 0.1 + i * 0.2, 0.1 + (i + 1) * 0.2);
	streetLamp(m, EDGE - 0.5, [0, 1], 0.45, 0.2);
});
// (an orange sodium lamp on its long arm, a white one lower)
model("wood_light_pole_orange", (m) => {
	edgePole(m);
	streetLamp(m, EDGE - 0.6, [0, 1], 1.3, 0.75, true);
	streetLamp(m, EDGE - 1.9, [0, 1], 0.4, 0.15);
});
// a tent's bulbs, hung under its roof on two wires; and a floodlight at the head of a steel post, 3.6 m, its face along +z, a little down
model("tent_lamps", (m) => {
	for (const x of [-2, 2]) {
		round(m, "ClubSteel", [x, 3.45, -4.4], [x, 3.45, 4.4], 0.008, 4);
		for (const z of [-2, 2]) {
			round(m, "ClubSteel", [x, 3.2, z], [x, 3.45, z], 0.025, 6);
			round(m, "ClubLamp", [x, 3.2, z], [x, 3.1, z], 0.05, 8, 0.075);
			round(m, "ClubLamp", [x, 3.1, z], [x, 3.0, z], 0.075, 8, 0.02);
		}
	}
});
model("flood_post", (m) => {
	round(m, "ClubPostBlue", [0, BELOW, 0], [0, 3.6, 0], 0.04, 8);
	box(m, "ClubSteel", [-0.2, 3.35, 0.05], [0.2, 3.65, 0.13], 1);
	rect(part(m, "ClubStreetLens"), [-0.17, 3.38, 0.135], [0.34, 0, 0], [0, 0.24, 0], 0);
});

// ---- the town and its fields ---------------------------------------------------------------------------------------
// What stands round a club in a town: plain, few triangles each, for there are hundreds of them; their feet deep, for the hills they stand on.

const DEEP = -2.2;
/** A gable roof over a box's walls (half sizes x, z; its eaves y; its ridge along z, rise over them), over standing out of them, and the walls' two gables. */
function gable(m: Model, roof: string, wall: string, x: number, z: number, y: number, rise: number, over = 0.45) {
	const low = y - (over * rise) / x;
	const up = y + rise - low;
	const L = 2 * (z + over);
	rect(part(m, roof), [-x - over, low, -z - over], [0, 0, L], [x + over, up, 0], 2);
	rect(part(m, roof), [x + over, low, z + over], [0, 0, -L], [-x - over, up, 0], 2);
	const uv: V2[] = [
		[0, 1],
		[(2 * x) / 3, 1],
		[x / 3, 1 - rise / 3],
	];
	face(
		part(m, wall),
		[
			[-x, y, z],
			[x, y, z],
			[0, y + rise, z],
		],
		uv,
	);
	face(
		part(m, wall),
		[
			[x, y, -z],
			[-x, y, -z],
			[0, y + rise, -z],
		],
		uv,
	);
}
interface House {
	w: number;
	d: number;
	storeys?: number;
	wall: string;
	roof: string;
	rise?: number;
	/** a garage door at its front, in place of a window */
	garage?: boolean;
	/** a water tank, blue, over its back room */
	tank?: boolean;
	/** its windows lit at night, by their number round it */
	lit: number[];
}
/** A town's house, its front along +z, its ridge front to back, a low room at its back under a sloping sheet. */
function townHouse(m: Model, { w, d, storeys = 1, wall, roof, rise = 1.5, garage = false, tank = false, lit }: House) {
	const [x, z, h] = [w / 2, d / 2, 2.95 * storeys];
	box(m, wall, [-x, DEEP, -z], [x, h, z], 3, "yY");
	gable(m, roof, wall, x, z, h, rise);
	let n = 0;
	const win = (way: "Z" | "z" | "X" | "x", mid: number, y: number, plane: number, wide = 1.3) =>
		pane(m, way, mid, y + 0.95, wide, 1.15, plane, lit.includes(n++) ? "ClubWindowLit" : "ClubWindowWhite");
	for (let s = 0; s < storeys; s++) {
		const y = s * 2.95;
		if (s === 0 && garage) pane(m, "Z", -x + 1.9, 0, 2.6, 2.3, z, "ClubSheet", 2);
		else win("Z", -x + 1.7, y, z);
		win("Z", x - 1.7, y, z);
		if (s === 0) pane(m, "Z", 0.35, 0, 0.9, 2.1, z, "ClubDoor");
		for (const at of [-z + 2.2, z - 2.4]) {
			win("X", at, y, x);
			win("x", at, y, -x);
		}
		if (s > 0) win("z", 0, y, -z);
	}
	const back = -z - 3.8;
	box(m, wall, [-x + 0.4, DEEP, back], [x - 1.4, 2.3, -z], 3, "yYZ");
	// (its sheet rises to the house: its two side walls go up to it, or the one's inside is seen over the other)
	for (const side of [-x + 0.4, x - 1.4]) {
		const top = 2.25 + (0.6 * 4.1) / 4.1;
		const slant: V3[] = [
			[side, 2.3, back],
			[side, 2.3, -z],
			[side, top, -z],
		];
		const uv = slant.map(([, y, zz]): V2 => [(zz - back) / 3, (top - y) / 3]);
		const outwards = side < 0;
		face(part(m, wall), outwards ? slant : slant.toReversed(), outwards ? uv : uv.toReversed());
	}
	rect(part(m, "TownRoofDark"), [x - 1.1, 2.25, back - 0.3], [-w + 1.2, 0, 0], [0, 0.6, 4.1], 2);
	win("z", -0.6, -0.1, back, 1);
	if (tank) {
		const c: V3 = [x - 2.6, 2.5, -z - 1.8];
		round(m, "ClubBlue", c, [c[0], 3.45, c[2]], 0.62, 8, 0.7);
		rect(part(m, "ClubBlue"), [c[0] - 0.55, 3.45, c[2] + 0.55], [1.1, 0, 0], [0, 0, -1.1], 1);
	}
}
model("town_house_cream", (m) => townHouse(m, { w: 8.4, d: 10.6, wall: "TownWallCream", roof: "TownRoofGrey", tank: true, lit: [1, 4] }));
model("town_house_ochre", (m) => townHouse(m, { w: 9, d: 11.4, wall: "TownWallOchre", roof: "TownRoofDark", rise: 1.7, garage: true, lit: [0] }));
model("town_house_tiled", (m) => townHouse(m, { w: 8.8, d: 11, wall: "TownWallSalmon", roof: "TownRoofTile", rise: 1.9, lit: [0, 3] }));
model("town_house_white", (m) => townHouse(m, { w: 9, d: 11.4, wall: "ClubWhiteOld", roof: "TownRoofWhite", rise: 0.9, garage: true, tank: true, lit: [2] }));
model("town_house_two", (m) => townHouse(m, { w: 8.6, d: 10.8, storeys: 2, wall: "TownWallBlue", roof: "TownRoofGrey", lit: [1, 6, 8] }));

// a block of flats, three storeys, 15 by 16 m, four windows a side on each, here and there one lit, under a low roof.
model("town_flats", (m) => {
	const [x, z, h] = [7.5, 8, 8.9];
	box(m, "TownWallCream", [-x, DEEP, -z], [x, h, z], 3, "yY");
	band(m, "ClubWhiteOld", x, z, 2.85, 3.05);
	band(m, "ClubWhiteOld", x, z, 5.8, 6);
	gable(m, "TownRoofGrey", "TownWallCream", x, z, h, 1.9, 0.5);
	let n = 0;
	for (let s = 0; s < 3; s++)
		for (const at of [-5.4, -1.9, 1.9, 5.4])
			for (const [way, plane] of [
				["Z", z],
				["z", -z],
				["X", x],
				["x", -x],
			] as ["Z" | "z" | "X" | "x", number][])
				pane(m, way, at, s * 2.95 + 0.95, 1.5, 1.2, plane, hash(n++, 3, 7) < 0.3 ? "ClubWindowLit" : "ClubWindowWhite");
	pane(m, "Z", 0, 0, 1.4, 2.2, z, "ClubDoor");
});
// a works' hall, 20 by 36 m: pale sheets over a plastered foot, a wide door and a lit one beside it at its front, a low roof of grey sheets.
model("town_works", (m) => {
	const [x, z, h] = [10, 18, 6.2];
	box(m, "ClubWhiteOld", [-x, DEEP, -z], [x, 1.2, z], 3, "yY");
	box(m, "ClubSheet", [-x, 1.2, -z], [x, h, z], 2, "yY");
	gable(m, "TownRoofGrey", "ClubSheet", x, z, h, 1.5, 0.3);
	pane(m, "Z", -3, 0, 4.4, 4.2, z, "ClubSteel", 2);
	pane(m, "Z", 5.4, 0, 1.1, 2.2, z, "ClubDoor");
	box(m, "ClubLamp", [5.2, 2.6, z], [5.6, 2.8, z + 0.2], 0, "z");
	for (const at of [-13, -6.5, 0, 6.5, 13])
		for (const [way, plane] of [
			["X", x],
			["x", -x],
		] as ["X" | "x", number][])
			pane(m, way, at, 3.9, 3.6, 1.1, plane, "ClubWindowRow");
});

// a street's lamp: a tapered concrete pole, 8.4 m, its arm out over the street (+z), its lamp orange (its light with it) or white, a far one, its glow alone.
const townLamp = (m: Model, lamp: string) => {
	round(m, "ClubCoping", [0, DEEP, 0], [0, 8.4, 0], 0.15, 6, 0.09);
	round(m, "ClubSteel", [0, 8.1, 0], [0, 8.7, 1.5], 0.03, 4);
	box(m, "ClubLampHead", [-0.14, 8.68, 1.35], [0.14, 8.8, 2], 1, "y");
	box(m, lamp, [-0.12, 8.54, 1.42], [0.12, 8.68, 1.95], 0, "Y");
};
model("town_lamp", (m) => townLamp(m, "ClubLampOrange"));
model("town_lamp_white", (m) => townLamp(m, "ClubLamp"));

// a soccer goal, 7.32 by 2.44 m, round white posts, its net behind (-z) on two stays, the pitch before it (+z).
model("soccer_goal", (m) => {
	const [x, h, top, deep] = [3.66, 2.44, 0.9, 2];
	round(m, "ClubPlate", [-x - 0.06, h, 0], [x + 0.06, h, 0], 0.06, 8);
	round(m, "ClubSteel", [-x, 0.04, -deep], [x, 0.04, -deep], 0.025, 4);
	const net = part(m, "TownNet");
	for (const s of [-1, 1]) {
		round(m, "ClubPlate", [s * x, BELOW, 0], [s * x, h + 0.06, 0], 0.06, 8);
		round(m, "ClubSteel", [s * x, h, 0], [s * x, h, -top], 0.025, 4);
		round(m, "ClubSteel", [s * x, h, -top], [s * x, 0, -deep], 0.025, 4);
		face(
			net,
			[
				[s * x, 0, 0],
				[s * x, 0, -deep],
				[s * x, h, -top],
				[s * x, h, 0],
			],
			[
				[0, h],
				[deep, h],
				[top, 0],
				[0, 0],
			],
		);
	}
	rect(net, [-x, h, 0], [2 * x, 0, 0], [0, 0, -top], 1);
	rect(net, [-x, 0, -deep], [2 * x, 0, 0], [0, h, deep - top], 1);
});

// a soccer pitch's lines, painted white, 12 cm wide, on level grass: 68 by 100 m, its length along z; its areas, its middle line and circle, its spots.
model("soccer_pitch", (m) => {
	const p = part(m, "TownLine");
	const [x, z, y, w] = [34, 50, 0.05, 0.12];
	const flat = (x0: number, z0: number, x1: number, z1: number) => rect(p, [x0, y, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], 1);
	const frame = (x0: number, z0: number, x1: number, z1: number) => {
		flat(x0, z0, x1, z0 + w);
		flat(x0, z1 - w, x1, z1);
		flat(x0, z0 + w, x0 + w, z1 - w);
		flat(x1 - w, z0 + w, x1, z1 - w);
	};
	frame(-x, -z, x, z);
	flat(-x + w, -w / 2, x - w, w / 2);
	for (const [half, deep] of [
		[20.16, 16.5],
		[9.16, 5.5],
	] as V2[]) {
		frame(-half, -z, half, -z + deep);
		frame(-half, z - deep, half, z);
	}
	for (const at of [-z + 11, 0, z - 11]) flat(-0.15, at - 0.15, 0.15, at + 0.15);
	const ring = (c: number, from: number, to: number) => {
		const n = Math.max(6, Math.round((to - from) / (Math.PI / 16)));
		for (let i = 0; i < n; i++) {
			const at = (k: number, r: number): V3 => {
				const a = from + ((to - from) * k) / n;
				return [r * Math.sin(a), y, c + r * Math.cos(a)];
			};
			face(p, [at(i, 9.15), at(i + 1, 9.15), at(i + 1, 9.15 - w), at(i, 9.15 - w)], WHOLE);
		}
	};
	ring(0, 0, 2 * Math.PI);
	const a = Math.acos(5.5 / 9.15);
	ring(-z + 11, -a, a);
	ring(z - 11, Math.PI - a, Math.PI + a);
});

// a stadium's stand, 10 m of it: ten steps of concrete, 12 m deep, 5.6 m high, its front (+z) to the pitch; and one under a roof, a wall at its back.
const standSteps = (m: Model) => {
	const [x, n, deep, rise] = [5, 10, 1.1, 0.48];
	const front = 6;
	box(m, "ClubWhiteOld", [-x, DEEP, front - 0.15], [x, 1.5, front], 2, "y");
	for (let i = 0; i < n; i++) {
		const [z1, y] = [front - 0.15 - i * deep, 0.8 + i * rise];
		box(m, "ClubConcrete", [-x, i ? y - rise : 0, z1 - deep], [x, y, z1], 3, i ? "yz" : "yzZ");
	}
	const back = front - 0.15 - n * deep;
	for (const [a, way] of [
		[-x, -1],
		[x, 1],
	] as V2[]) {
		const q: V3[] = [
			[a, DEEP, front - 0.15],
			[a, DEEP, back],
			[a, 0.95 + (n - 1) * rise, back],
			[a, 0.95, front - 0.15],
		];
		const uv = q.map((c): V2 => [c[2] / 3, -c[1] / 3]);
		face(part(m, "ClubWhiteOld"), way > 0 ? q : [...q].reverse(), way > 0 ? uv : [...uv].reverse());
	}
	return back;
};
model("stadium_stand", (m) => {
	const back = standSteps(m);
	rect(part(m, "ClubWhiteOld"), [5, DEEP, back], [-10, 0, 0], [0, 6.4 - DEEP, 0], 3);
	rect(part(m, "ClubWhiteOld"), [-5, 5.1, back], [10, 0, 0], [0, 1.3, 0], 3);
});
model("stadium_stand_roofed", (m) => {
	const back = standSteps(m);
	box(m, "ClubWhiteOld", [-5, DEEP, back - 0.2], [5, 9, back], 3, "y");
	const [z0, z1, y0, y1] = [back - 0.8, 3.4, 9, 10.2];
	rect(part(m, "TownRoofWhite"), [-5, y1, z1], [10, 0, 0], [0, y0 - y1, z0 - z1], 2);
	rect(part(m, "ClubSheet"), [5, y1 - 0.12, z1], [-10, 0, 0], [0, y0 - y1, z0 - z1], 2);
	box(m, "ClubWhiteOld", [-5, y1 - 0.5, z1], [5, y1 + 0.05, z1 + 0.08], 2);
	for (const x of [-4.9, 0]) {
		round(m, "ClubSteel", [x, 2.6, 0.6], [x, 9.9, 0.6], 0.09, 6);
		round(m, "ClubSteel", [x, 9.75, z1], [x, 8.8, back], 0.07, 4);
	}
});

// ---- the glb -------------------------------------------------------------------------------------------------------

const COLUMNS: Record<string, number> = { VEC4: 4, VEC3: 3, VEC2: 2, SCALAR: 1 };

async function write(id: string, m: Model) {
	// (closed for the games, which draw a face from its front only: what can be seen from behind gets a cap or a back, src/engine/closed.ts; the rock lies on the ground, nothing under it to see)
	if (id !== "rock_face") closeMeshes([...m.values()].filter((p) => !PICS[p.material]?.mask && !PICS[p.material]?.glass));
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
			...(pic.mask ? { alphaMode: "MASK", doubleSided: true } : {}),
			...(pic.glass ? { alphaMode: "BLEND" } : {}),
			pbrMetallicRoughness: { baseColorTexture: { index: images.length - 1 }, metallicFactor: 0, roughnessFactor: 0.85 },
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
	console.log(JSON.stringify({ id, ...(solids ? { solids } : {}), size, triangles, bytes: 28 + js.length + bin.length }));
}
for (const [id, m] of Object.entries(MADE)) await write(id, m);
