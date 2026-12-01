// What stands round the kart track at Tarumã, as its satellite picture and two onboard videos show it: the race direction's tower, the concrete grandstand, the
// pit's two long roofs and its low wall with its banners, the lounge and its veranda, the sheds, the white kiosk, the water tower, the fence of concrete posts
// bent at their tops, a utility pole, a drum and the pines. Each at its own origin, its foot on the ground, its front along +z, metres; its own materials, their
// pictures made here, inside its file. A panel (the grandstand, the walls, the fence) lies along x, to be bent along a curve.
//
//   npm run model:taruma   (then npm run pictures -- race_tower grandstand_steps ...)
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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

/** A sheet roof sloping in z, t thick: its under heights at z0 and z1. */
function slope(m: Model, material: string, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, t = 0.08) {
	const p = part(m, material);
	const L = Math.hypot(z1 - z0, y1 - y0);
	const uv = WHOLE.map(([a, b]): V2 => [(a * (x1 - x0)) / 2, (b * L) / 2]);
	const at = (x: number, front: boolean, over: boolean): V3 => [x, (front ? y1 : y0) + (over ? t : 0), front ? z1 : z0];
	const quad = (...c: [number, boolean, boolean][]) =>
		face(
			p,
			c.map((q) => at(...q)),
			uv,
		);
	quad([x0, true, true], [x1, true, true], [x1, false, true], [x0, false, true]);
	quad([x0, false, false], [x1, false, false], [x1, true, false], [x0, true, false]);
	quad([x0, true, false], [x1, true, false], [x1, true, true], [x0, true, true]);
	quad([x1, false, false], [x0, false, false], [x0, false, true], [x1, false, true]);
	quad([x1, true, false], [x1, false, false], [x1, false, true], [x1, true, true]);
	quad([x0, false, false], [x0, true, false], [x0, true, true], [x0, false, true]);
}

/** A round post (its sides, its top), n sides, from one point to another, its radius at its foot and its top. */
function round(m: Model, material: string, from: V3, to: V3, r0: number, r1 = r0, n = 8, cap = true) {
	const p = part(m, material);
	const axis = unit(sub(to, from));
	const side = unit(cross(axis, Math.abs(axis[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0]));
	const up = cross(axis, side);
	const at = (c: V3, r: number, i: number): V3 => {
		const a = (2 * Math.PI * i) / n;
		return [0, 1, 2].map((k) => (c[k] as number) + r * (Math.cos(a) * (side[k] as number) + Math.sin(a) * (up[k] as number))) as V3;
	};
	const L = Math.hypot(...sub(to, from));
	for (let i = 0; i < n; i++)
		face(
			p,
			[at(from, r0, i), at(from, r0, i + 1), at(to, r1, i + 1), at(to, r1, i)],
			[
				[i / n, L],
				[(i + 1) / n, L],
				[(i + 1) / n, 0],
				[i / n, 0],
			],
		);
	if (!cap) return;
	const turn = Array.from({ length: n }, (_, i) => (2 * Math.PI * i) / n);
	face(
		p,
		turn.map((_, i) => at(to, r1, i)),
		turn.map((a): V2 => [0.5 + Math.cos(a) / 2, 0.5 + Math.sin(a) / 2]),
	);
}

// ---- the pictures --------------------------------------------------------------------------------------------------

type RGB = [number, number, number];
type RGBA = [number, number, number, number];
interface Pic {
	w: number;
	h: number;
	px: Uint8Array;
	mask?: boolean;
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
/** A plain colour with its grain (amount of it). */
const plain = (c: RGB, k: number, amount = 0.06) =>
	picture(256, 256, (u, v) => {
		const s = 1 + amount * grain(u, v, k) + 0.03 * noise(u, v, 2, k + 7);
		return [c[0] * s, c[1] * s, c[2] * s];
	});
/** Corrugated sheets: so many waves across the picture. */
const corrugated = (c: RGB, k: number, waves: number, dirt: number) =>
	picture(256, 256, (u, v) => {
		const s = 1 + 0.16 * Math.sin(u * waves * 2 * Math.PI) + dirt * grain(u, v, k) + 0.08 * noise(u, v, 3, k + 4);
		return [c[0] * s, c[1] * s, c[2] * s];
	});

/** Block letters, each the filled shapes of a 4 by 6 cell: rectangles (x0 y0 x1 y1), or slanted ones by their four corners. */
const STEM = [0, 0, 1.3, 6];
const FAR_STEM = [2.7, 0, 4, 6];
const TOP = [0, 0, 4, 1.2];
const FOOT = [0, 4.8, 4, 6];
const ARCH = [
	[0, 0.6, 1.3, 6],
	[2.7, 0.6, 4, 6],
	[0.5, 0, 3.5, 1.2],
	[0, 3, 4, 4.1],
];
const LETTERS: Record<string, number[][]> = {
	T: [TOP, [1.35, 0, 2.65, 6]],
	E: [STEM, TOP, [0, 2.4, 3.6, 3.6], FOOT],
	C: [STEM, TOP, FOOT, [2.7, 0, 4, 2], [2.7, 4, 4, 6]],
	H: [STEM, FAR_STEM, [0, 2.4, 4, 3.6]],
	S: [TOP, [0, 0, 1.3, 3.6], [0, 2.4, 4, 3.6], [2.7, 2.4, 4, 6], FOOT],
	P: [STEM, TOP, [0, 2.6, 4, 3.8], [2.7, 0, 4, 3.8]],
	D: [STEM, [0, 0, 3.4, 1.2], [0, 4.8, 3.4, 6], [2.7, 0.6, 4, 5.4]],
	A: ARCH,
	Ã: [...ARCH, [0.5, -1.5, 2.2, -0.8], [1.9, -1.1, 3.5, -0.4]],
	R: [STEM, TOP, [0, 2.6, 4, 3.7], [2.7, 0, 4, 3.7], [1.5, 3.6, 2.9, 3.6, 4.1, 6, 2.6, 6]],
	U: [STEM, FAR_STEM, FOOT],
	M: [
		[0, 0, 1.2, 6],
		[2.8, 0, 4, 6],
		[0, 0, 1.3, 0, 2.5, 3.6, 1.5, 3.6],
		[2.7, 0, 4, 0, 2.5, 3.6, 1.5, 3.6],
	],
};
function inQuad(q: number[], x: number, y: number): boolean {
	let sign = 0;
	for (let i = 0; i < 8; i += 2) {
		const [ax, ay, bx, by] = [q[i], q[i + 1], q[(i + 2) % 8], q[(i + 3) % 8]] as [number, number, number, number];
		const s = Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
		if (s && sign && s !== sign) return false;
		sign ||= s;
	}
	return true;
}
const inShape = (s: number[], x: number, y: number) => {
	const [x0, y0, x1, y1] = s as [number, number, number, number];
	return s.length === 4 ? x >= x0 && y >= y0 && x <= x1 && y <= y1 : inQuad(s, x, y);
};
/** Whether (x, y) is on a word's letters: its top left at (0, 0), each cell cw by ch, the gap between them. */
function onWord(word: string, x: number, y: number, cw: number, ch: number, gap: number): boolean {
	const i = Math.floor(x / (cw + gap));
	const letter = LETTERS[word[i] ?? ""];
	if (!letter || i < 0) return false;
	const lx = ((x - i * (cw + gap)) / cw) * 4;
	const ly = (y / ch) * 6;
	return letter.some((s) => inShape(s, lx, ly));
}

/** Wire mesh: n lines across and down the picture, nothing between them. */
const wires = (n: number, c: RGB, thick: number) => {
	const on = (t: number) => Math.abs(((t * n) % 1) - 0.5) > 0.5 - thick;
	return picture(256, 256, (u, v): RGBA => [...c, on(u) || on(v) ? 255 : 0], true);
};

/** A spray of pine needles on its twigs, on nothing. */
function needles(): Pic {
	const S = 256;
	const px = new Uint8Array(S * S * 4);
	for (let i = 0; i < S * S; i++) px.set([52, 74, 40, 0], i * 4);
	const dot = (x: number, y: number, c: RGB) => {
		const [a, b] = [Math.round(x), Math.round(y)];
		if (a >= 0 && b >= 0 && a < S && b < S) px.set([...c, 255], (b * S + a) * 4);
	};
	for (let t = 0; t < 340; t++) {
		const a = hash(t, 1, 5) * 2 * Math.PI;
		const r = Math.sqrt(hash(t, 2, 5)) * 98;
		const [cx, cy] = [S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r];
		const l = 0.7 + 0.5 * hash(t, 3, 5);
		const c: RGB = [50 * l, 76 * l, 40 * l];
		for (let k = 0; k < 16; k++) {
			const b = hash(t, k, 9) * 2 * Math.PI;
			const len = 10 + 16 * hash(t, k, 10);
			for (let s = 0; s < len; s += 0.5) for (const o of [0, 0.7]) dot(cx + Math.cos(b) * s + o, cy + Math.sin(b) * s * 0.8 + o * 0.5, c);
		}
	}
	return { w: S, h: S, px, mask: true };
}

const PICS: Record<string, Pic> = {
	TarumaWallBlue: plain([124, 142, 156], 1, 0.07),
	TarumaWallWhite: plain([226, 224, 216], 11, 0.05),
	TarumaWallDark: plain([74, 82, 90], 21, 0.07),
	TarumaConcrete: plain([158, 152, 140], 31, 0.12),
	TarumaSlab: plain([186, 182, 172], 35, 0.1),
	TarumaBrick: picture(256, 256, (u, v) => {
		const row = Math.floor(v * 16);
		const f = (v * 16) % 1;
		const g = (u * 8 + (row % 2) / 2) % 1;
		const s = 1 + 0.1 * grain(u, v, 41);
		return f < 0.1 || g < 0.05 ? [150 * s, 138 * s, 124 * s] : [142 * s, 92 * s, 68 * s];
	}),
	// (the grandstand's planks: grey brown, a joint every 0.2 m of its 2 m)
	TarumaPlank: picture(256, 256, (u, v) => {
		const f = (v * 10) % 1;
		const s = (f < 0.12 ? 0.62 : 1) * (1 + 0.14 * grain(u, v, 51) + 0.1 * noise(u, v, 5, 53));
		return [152 * s, 138 * s, 112 * s];
	}),
	TarumaRoof: corrugated([112, 108, 102], 61, 12, 0.16),
	TarumaRoofLight: corrugated([196, 192, 182], 63, 12, 0.08),
	TarumaDoor: corrugated([128, 136, 142], 65, 18, 0.06),
	TarumaPost: plain([88, 100, 110], 71, 0.06),
	TarumaSteel: plain([132, 136, 138], 73, 0.08),
	TarumaWood: plain([104, 88, 72], 75, 0.16),
	TarumaTiles: picture(256, 256, (u, v) => {
		const s = (0.72 + 0.36 * Math.abs(Math.sin(u * 8 * Math.PI))) * ((v * 8) % 1 < 0.1 ? 0.7 : 1) * (1 + 0.14 * grain(u, v, 85));
		return [158 * s, 104 * s, 72 * s];
	}),
	TarumaGreen: plain([74, 140, 112], 77, 0.1),
	TarumaRed: plain([186, 60, 46], 79, 0.08),
	TarumaBark: plain([92, 72, 58], 81, 0.25),
	TarumaGround: plain([120, 110, 96], 83, 0.14),
	// (a window: four panes, the sky in them)
	TarumaWindow: picture(128, 128, (u, v) => {
		const bar = [0, 0.5, 1].some((b) => Math.abs(u - b) < 0.035 || Math.abs(v - b) < 0.045);
		if (bar) return [176, 182, 186];
		const s = 1 + 0.25 * (1 - v) + 0.1 * noise(u, v, 4, 91);
		return [62 * s, 74 * s, 84 * s];
	}),
	TarumaWire: wires(10, [132, 134, 132], 0.035),
	TarumaNeedles: needles(),
	// (a banner, 6 m by 1.2 m: navy, its orange corners, its words)
	TarumaBanner: picture(1024, 205, (_u, _v, x, y) => {
		const s = 1 + 0.03 * grain(x / 1024, y / 205, 95);
		const orange: RGB = [226 * s, 84 * s, 40 * s];
		if (onWord("TECHSPEED", x - 190, y - 26, 62, 92, 12) || onWord("TARUMÃ", x - 400, y - 150, 30, 38, 6)) return [236 * s, 236 * s, 238 * s];
		if (x < 120 - y * 0.35 && x > 14 && y > 18 + x * 0.6) return orange;
		if (x > 700 + (205 - y) * 2.6 && y > 130) return orange;
		return [30 * s, 38 * s, 56 * s];
	}),
};

// ---- the models ----------------------------------------------------------------------------------------------------

/** metres a building's walls go into the ground, for the slopes they stand on */
const BELOW = -0.6;
const MADE: Record<string, Model> = {};
const model = (id: string, fill: (m: Model) => void) => {
	const m: Model = new Map();
	fill(m);
	MADE[id] = m;
};

/** A window (its whole picture) or a door on a wall facing +z, -z, +x or -x: its middle along the wall, its sill, its width and height, the wall's plane. */
function pane(m: Model, way: "Z" | "z" | "X" | "x", mid: number, y: number, w: number, h: number, plane: number, material = "TarumaWindow", tile = 0) {
	const o = 0.03;
	const p = part(m, material);
	if (way === "Z") rect(p, [mid - w / 2, y, plane + o], [w, 0, 0], [0, h, 0], tile);
	if (way === "z") rect(p, [mid + w / 2, y, plane - o], [-w, 0, 0], [0, h, 0], tile);
	if (way === "X") rect(p, [plane + o, y, mid + w / 2], [0, 0, -w], [0, h, 0], tile);
	if (way === "x") rect(p, [plane - o, y, mid - w / 2], [0, 0, w], [0, h, 0], tile);
}

/** metres a wall's top goes into the roof over it, so none shows between them */
const INTO = 0.03;
/** A sloping roof's under height at z: y0 at z0, y1 at z1. */
const underOf = (z0: number, z1: number, y0: number, y1: number) => (z: number) => y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);

/** Walls round a rectangle, from y up into the roof over them (its under height at z); open: the sides left out (as box's). */
function wallsUnder(m: Model, material: string, x0: number, x1: number, z0: number, z1: number, y: number, under: (z: number) => number, tile = 2, open = "") {
	const p = part(m, material);
	const [f, b] = [under(z1) + INTO, under(z0) + INTO];
	if (!open.includes("Z")) rect(p, [x0, y, z1], [x1 - x0, 0, 0], [0, f - y, 0], tile);
	if (!open.includes("z")) rect(p, [x1, y, z0], [x0 - x1, 0, 0], [0, b - y, 0], tile);
	const side = (x: number, out: boolean) => {
		const q: V3[] = [
			[x, y, z1],
			[x, y, z0],
			[x, b, z0],
			[x, f, z1],
		];
		const uv = q.map(([, h, z]): V2 => [z / tile, -h / tile]);
		face(p, out ? q : q.toReversed(), out ? uv : uv.toReversed());
	};
	if (!open.includes("X")) side(x1, true);
	if (!open.includes("x")) side(x0, false);
}

/** A gabled house's walls from y up into its roof, and its roof: half as long and deep, its eaves (the roof's edges, over out of the walls) and its ridge. */
function gable(m: Model, wall: string, x: number, z: number, y: number, eave: number, ridge: number, over: number) {
	const front = underOf(0, z + over, ridge, eave);
	const back = underOf(-z - over, 0, eave, ridge);
	wallsUnder(m, wall, -x, x, 0, z, y, front, 3, "z");
	wallsUnder(m, wall, -x, x, -z, 0, y, back, 3, "Z");
	slope(m, "TarumaRoofLight", -x - over, x + over, 0, z + over, ridge, eave);
	slope(m, "TarumaRoofLight", -x - over, x + over, -z - over, 0, eave, ridge);
}

// the race direction's tower: two storeys of blue grey plaster, its upper windows on three sides, a roof slab over it
model("race_tower", (m) => {
	const [x, z] = [2.4, 2.1];
	wallsUnder(m, "TarumaWallBlue", -x, x, -z, z, BELOW, underOf(-z - 0.45, z + 0.55, 5.8, 6.2), 3);
	slope(m, "TarumaSlab", -x - 0.45, x + 0.45, -z - 0.45, z + 0.55, 5.8, 6.2, 0.18);
	for (const s of [-1, 1]) pane(m, "Z", s * 1.12, 4.05, 2.1, 1.35, z);
	for (const s of [-1, 1]) {
		pane(m, "X", s * 0.95, 4.05, 1.75, 1.35, x);
		pane(m, "x", s * 0.95, 4.05, 1.75, 1.35, -x);
	}
	pane(m, "Z", -0.9, 1.5, 1.5, 0.85, z);
	pane(m, "x", 0.2, 1.5, 1.3, 0.85, -x);
	pane(m, "X", -0.9, 0, 0.9, 2.1, x, "TarumaDoor", 2);
	// (a band between the storeys)
	box(m, "TarumaWallDark", [-x - 0.04, 2.95, -z - 0.04], [x + 0.04, 3.1, z + 0.04], 2);
});

// the grandstand: seven concrete steps with planked risers: a panel 6 m long (longer than it is deep, so it is turned along its
// curve), its lowest row to the front
const ROWS = 7;
const TREAD = 0.8;
const RISE = 0.37;
model("grandstand_steps", (m) => {
	const L = 6;
	const D = ROWS * TREAD;
	const concrete = part(m, "TarumaConcrete");
	const plank = part(m, "TarumaPlank");
	for (let i = 0; i < ROWS; i++) {
		const front = D / 2 - i * TREAD;
		const y = i ? i * RISE : BELOW;
		const top = (i + 1) * RISE;
		rect(plank, [-L / 2, y, front], [L, 0, 0], [0, top - y, 0], 2);
		rect(concrete, [-L / 2, top, front], [L, 0, 0], [0, 0, -TREAD], 2);
		box(m, "TarumaConcrete", [-L / 2, top - 0.06, front - 0.02], [L / 2, top + 0.02, front + 0.06], 2, "xX");
		// (its ends: each step's side)
		rect(concrete, [L / 2, BELOW, front], [0, 0, -TREAD], [0, top - BELOW, 0], 2);
		rect(concrete, [-L / 2, BELOW, front - TREAD], [0, 0, TREAD], [0, top - BELOW, 0], 2);
	}
	rect(plank, [L / 2, BELOW, -D / 2], [-L, 0, 0], [0, ROWS * RISE - BELOW, 0], 2);
});

/** An end of it, 8 m long: its rows ending one by one, the lowest farthest out, as where it runs into a bank; to: the way it ends (-1: at -x, 1: at +x). */
function standEnd(m: Model, to: 1 | -1) {
	const L = 8;
	const D = ROWS * TREAD;
	const concrete = part(m, "TarumaConcrete");
	const plank = part(m, "TarumaPlank");
	const reach = (i: number) => L / 2 - (i * L) / ROWS;
	for (let i = 0; i < ROWS; i++) {
		const front = D / 2 - i * TREAD;
		const y = i ? i * RISE : BELOW;
		const top = (i + 1) * RISE;
		const [x0, x1] = to < 0 ? [-reach(i), L / 2] : [-L / 2, reach(i)];
		rect(plank, [x0, y, front], [x1 - x0, 0, 0], [0, top - y, 0], 2);
		rect(concrete, [x0, top, front], [x1 - x0, 0, 0], [0, 0, -TREAD], 2);
		box(m, "TarumaConcrete", [x0, top - 0.06, front - 0.02], [x1, top + 0.02, front + 0.06], 2, to < 0 ? "X" : "x");
		// (its end, and its back where the row over it has ended)
		if (to < 0) rect(concrete, [x0, BELOW, front - TREAD], [0, 0, TREAD], [0, top - BELOW, 0], 2);
		else rect(concrete, [x1, BELOW, front], [0, 0, -TREAD], [0, top - BELOW, 0], 2);
		const [b0, b1] = to < 0 ? [x0, i + 1 < ROWS ? -reach(i + 1) : x1] : [i + 1 < ROWS ? reach(i + 1) : x0, x1];
		rect(plank, [b1, BELOW, front - TREAD], [b0 - b1, 0, 0], [0, top - BELOW, 0], 2);
	}
}
model("grandstand_start", (m) => standEnd(m, -1));
model("grandstand_end", (m) => standEnd(m, 1));

/** A long roof of sheets on two rows of posts, low to its front: L by D. */
function canopy(m: Model, L: number, D: number, low: number, high: number) {
	const bays = Math.round(L / 3.8);
	const under = (z: number) => high + ((low - high) * (z + D / 2)) / D;
	slope(m, "TarumaRoof", -L / 2, L / 2, -D / 2, D / 2, high, low);
	for (let i = 0; i <= bays; i++) {
		const x = -L / 2 + 0.25 + ((L - 0.5) * i) / bays;
		for (const z of [-D / 2 + 0.9, D / 2 - 0.9]) box(m, "TarumaPost", [x - 0.12, BELOW, z - 0.12], [x + 0.12, under(z) + INTO, z + 0.12], 1, "yY");
		// (a beam under the sheets, from back to front, dropping with them)
		const [b, f] = [-D / 2 + 0.3, D / 2 - 0.3];
		for (const s of [1, -1]) {
			const X = x + s * 0.07;
			const q: V3[] = [
				[X, under(f) - 0.3, f],
				[X, under(b) - 0.3, b],
				[X, under(b), b],
				[X, under(f), f],
			];
			face(part(m, "TarumaPost"), s > 0 ? q : q.toReversed(), WHOLE);
		}
	}
	for (const z of [-D / 2 + 0.9, D / 2 - 0.9]) box(m, "TarumaPost", [-L / 2 + 0.1, under(z) - 0.3, z - 0.06], [L / 2 - 0.1, under(z) - 0.05, z + 0.06], 1);
}

// the pit's roof along the pit lane: open all round
model("pit_canopy", (m) => canopy(m, 45.6, 7.3, 2.9, 3.6));

// the pit's other roof: a low wall along its back, metal doors shut at one end of it
model("pit_boxes", (m) => {
	const [L, D] = [46.3, 7.1];
	canopy(m, L, D, 2.9, 3.6);
	box(m, "TarumaWallDark", [-L / 2 + 0.2, BELOW, -D / 2 + 0.4], [L / 2 - 0.2, 1.1, -D / 2 + 0.6], 2, "y");
	wallsUnder(m, "TarumaWallDark", L / 2 - 11.6, L / 2 - 0.2, -D / 2 + 0.6, 1.6, BELOW, underOf(-D / 2, D / 2, 3.6, 2.9));
	for (let i = 0; i < 3; i++) pane(m, "Z", L / 2 - 2.1 - i * 3.8, 0, 3.4, 2.5, 1.6, "TarumaDoor", 2);
});

// the lounge: a long gabled house, dark grey, its windows; the veranda out of its front (to the track), open, where people watch
model("kart_lounge", (m) => {
	const [x, z, eave] = [17.5, 4.85, 2.85];
	gable(m, "TarumaWallDark", x, z, BELOW, eave, 4.1, 0.5);
	for (const at of [-15, -11.5]) pane(m, "Z", at, 1.1, 1.8, 1.1, z);
	for (const at of [-14, -8, -2, 4, 10]) pane(m, "z", at, 1.1, 1.8, 1.1, -z);
	pane(m, "X", 0, 1.1, 1.8, 1.1, x);
	pane(m, "x", 0, 1.1, 1.8, 1.1, -x);
	// (the veranda: its floor, its posts up into its low roof, which leans on the house's wall under its eaves)
	const [a, b, f] = [-5.7, 8.3, 10.6];
	const under = underOf(z, f + 0.4, 2.76, 2.42);
	slope(m, "TarumaRoofLight", a - 0.4, b + 0.4, z, f + 0.4, under(z), under(f + 0.4));
	box(m, "TarumaConcrete", [a, BELOW, z], [b, 0.15, f], 2, "y");
	for (let i = 0; i <= 5; i++) {
		const X = a + 0.1 + ((b - a - 0.2) * i) / 5;
		box(m, "TarumaPost", [X - 0.07, 0.1, f - 0.2], [X + 0.07, under(f - 0.2) + INTO, f - 0.06], 1, "yY");
	}
	for (let i = 0; i < 4; i++) {
		// (a table and its benches)
		const X = a + 1.8 + i * 3.4;
		box(m, "TarumaWood", [X - 0.8, 0.82, 7.6], [X + 0.8, 0.88, 8.4], 1);
		box(m, "TarumaWood", [X - 0.06, 0.15, 7.9], [X + 0.06, 0.82, 8.1], 1, "yY");
		for (const Z of [7, 8.75]) {
			box(m, "TarumaWood", [X - 0.8, 0.5, Z], [X + 0.8, 0.56, Z + 0.3], 1);
			for (const s of [-0.55, 0.55]) box(m, "TarumaWood", [X + s - 0.04, 0.15, Z + 0.1], [X + s + 0.04, 0.5, Z + 0.2], 1, "yY");
		}
	}
});

// a white gabled shed over a brick foot, windows along it
model("shed_gable", (m) => {
	const [x, z, eave] = [8.65, 4.85, 3.35];
	box(m, "TarumaBrick", [-x, BELOW, -z], [x, 1, z], 1, "yY");
	gable(m, "TarumaWallWhite", x, z, 1, eave, 4.5, 0.35);
	for (const at of [-6, -2, 2, 6]) {
		pane(m, "Z", at, 1.5, 1.6, 1.1, z);
		pane(m, "z", at, 1.5, 1.6, 1.1, -z);
	}
	pane(m, "X", 0, 0, 3.2, 2.8, x, "TarumaDoor", 2);
});

// an old shed open to its front: a low roof of sheets, its back and ends walled
model("shed_open", (m) => {
	const [x, z] = [6.95, 3.5];
	const under = underOf(-z - 0.2, z + 0.5, 2.6, 3.1);
	slope(m, "TarumaRoof", -x - 0.2, x + 0.2, -z - 0.2, z + 0.5, 2.6, 3.1);
	wallsUnder(m, "TarumaWallDark", -x, x, -z, -z + 0.15, BELOW, under);
	for (const s of [x - 0.15, -x]) wallsUnder(m, "TarumaWallDark", s, s + 0.15, -z + 0.15, z - 0.2, BELOW, under, 2, "z");
	for (let i = 0; i <= 4; i++) {
		const X = -x + 0.15 + ((2 * x - 0.3) * i) / 4;
		box(m, "TarumaPost", [X - 0.08, BELOW, z - 0.25], [X + 0.08, under(z - 0.25) + INTO, z - 0.1], 1, "yY");
	}
	rect(part(m, "TarumaGround"), [-x, 0.04, z], [2 * x, 0, 0], [0, 0, -2 * z], 2);
});

// the white kiosk by the fence
model("kiosk", (m) => {
	const [x, z] = [1.2, 1];
	box(m, "TarumaWallWhite", [-x, BELOW, -z], [x, 2.5, z], 2, "yY");
	box(m, "TarumaSlab", [-x - 0.15, 2.5, -z - 0.15], [x + 0.15, 2.62, z + 0.15], 2);
	pane(m, "Z", -0.45, 0, 0.8, 2, z, "TarumaDoor", 2);
	pane(m, "Z", 0.65, 1.5, 0.5, 0.5, z);
	pane(m, "x", 0, 1.1, 0.55, 0.9, -x, "TarumaRed", 1);
});

// the gazebo behind the grandstand: a tiled roof of four slopes on wooden posts, a rail round it
model("gazebo", (m) => {
	const [w, eave, top, over] = [1.9, 2.3, 3.5, 0.6];
	const e = w + over;
	const tiles = part(m, "TarumaTiles");
	const wood = part(m, "TarumaWood");
	for (let k = 0; k < 4; k++) {
		const [c, s] = [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)];
		const at = (x: number, y: number, z: number): V3 => [x * c + z * s, y, -x * s + z * c];
		const uv: V2[] = [
			[0, 2.5],
			[e * 2, 2.5],
			[e, 0],
		];
		face(tiles, [at(-e, eave, e), at(e, eave, e), at(0, top, 0)], uv);
		face(wood, [at(e, eave - 0.02, e), at(-e, eave - 0.02, e), at(0, top - 0.02, 0)], uv);
		box(m, "TarumaWood", [c * w - s * w - 0.08, BELOW, s * w + c * w - 0.08], [c * w - s * w + 0.08, eave + 0.26, s * w + c * w + 0.08], 1, "yY");
		// (a rail along three sides, its front left open)
		if (k) {
			const r = at(0, 0, w);
			const [hx, hz] = [k % 2 ? 0.04 : w, k % 2 ? w : 0.04];
			box(m, "TarumaWood", [r[0] - hx, 0.8, r[2] - hz], [r[0] + hx, 0.9, r[2] + hz], 1);
		}
	}
	box(m, "TarumaSlab", [-w - 0.2, BELOW, -w - 0.2], [w + 0.2, 0.08, w + 0.2], 2, "y");
});

// the water tower: a green tank on a frame of steel
model("water_tower", (m) => {
	const [w, h] = [1.3, 6.4];
	for (const sx of [-1, 1]) for (const sz of [-1, 1]) round(m, "TarumaSteel", [sx * w, BELOW, sz * w], [sx * w * 0.85, h, sz * w * 0.85], 0.09, 0.08, 6);
	for (const y of [2.1, 4.2, 6.3]) {
		const k = w * (1 - (0.15 * y) / h);
		for (const s of [-k, k]) {
			round(m, "TarumaSteel", [-k, y, s], [k, y, s], 0.05, 0.05, 5, false);
			round(m, "TarumaSteel", [s, y, -k], [s, y, k], 0.05, 0.05, 5, false);
		}
	}
	for (const s of [-1, 1]) {
		round(m, "TarumaSteel", [-w, 0.2, s * w], [w * 0.95, 2.1, s * w * 0.95], 0.035, 0.035, 4, false);
		round(m, "TarumaSteel", [s * w * 0.95, 2.1, -w * 0.95], [s * w * 0.9, 4.2, w * 0.9], 0.035, 0.035, 4, false);
	}
	box(m, "TarumaSteel", [-1.4, h, -1.4], [1.4, h + 0.12, 1.4], 1);
	round(m, "TarumaGreen", [0, h + 0.12, 0], [0, h + 2.2, 0], 1.25, 1.2, 14, false);
	round(m, "TarumaGreen", [0, h + 2.2, 0], [0, h + 2.6, 0], 1.2, 0.35, 14);
});

/** A panel of the pit's low wall, L long. */
function wallPanel(m: Model, L: number) {
	box(m, "TarumaWallBlue", [-L / 2, BELOW, -0.1], [L / 2, 1.5, 0.1], 2, "yY");
	box(m, "TarumaSlab", [-L / 2, 1.5, -0.14], [L / 2, 1.58, 0.14], 2);
}
model("wall_low", (m) => wallPanel(m, 3));
// (one with a banner on its front)
model("wall_banner", (m) => {
	wallPanel(m, 6);
	rect(part(m, "TarumaBanner"), [-2.96, 0.27, 0.12], [5.92, 0, 0], [0, 1.2, 0], 0);
});

// the fence: a concrete post bent at its top, wire mesh, three wires over it: a panel 2.7 m long
model("fence_bent", (m) => {
	const L = 2.7;
	// (a post at each end: panels end to end share theirs)
	for (const at of [-L / 2, L / 2]) {
		const [x0, x1] = [at - 0.06, at + 0.06];
		box(m, "TarumaConcrete", [x0, BELOW, -0.06], [x1, 2.2, 0.06], 1, "yY");
		// (its top, leaning out to the front: its profile y, z round it)
		const top: V2[] = [
			[2.2, 0.06],
			[2.65, 0.42],
			[2.72, 0.34],
			[2.2, -0.06],
		];
		const p = part(m, "TarumaConcrete");
		for (const i of [0, 1, 2]) {
			const [[ya, za], [yb, zb]] = [top[i], top[i + 1]] as [V2, V2];
			face(
				p,
				[
					[x0, ya, za],
					[x1, ya, za],
					[x1, yb, zb],
					[x0, yb, zb],
				],
				WHOLE,
			);
		}
		const side = (x: number) => top.map(([y, z]): V3 => [x, y, z]);
		face(p, side(x1).toReversed(), WHOLE);
		face(p, side(x0), WHOLE);
	}
	rect(part(m, "TarumaWire"), [-L / 2, 0.02, 0], [L, 0, 0], [0, 2.1, 0], 0.9);
	for (const [y, z] of [
		[2.36, 0.15],
		[2.5, 0.26],
		[2.64, 0.36],
	] as V2[])
		box(m, "TarumaSteel", [-L / 2, y, z], [L / 2, y + 0.012, z + 0.012], 1, "xX");
});

// a utility pole: its crossarms, its transformer
model("utility_pole", (m) => {
	round(m, "TarumaConcrete", [0, BELOW, 0], [0, 9.6, 0], 0.17, 0.11, 8);
	box(m, "TarumaWood", [-1.1, 9, -0.06], [1.1, 9.12, 0.06], 1);
	for (const x of [-0.95, -0.3, 0.3, 0.95]) round(m, "TarumaSlab", [x, 9.12, 0], [x, 9.36, 0], 0.05, 0.03, 6);
	box(m, "TarumaWood", [-0.6, 8.2, -0.05], [0.6, 8.3, 0.05], 1);
	round(m, "TarumaSteel", [0.02, 6.7, 0.42], [0.02, 7.7, 0.42], 0.27, 0.27, 10);
});

// a plastic drum, red with a white band, as the marshals have by the start line
model("drum", (m) => {
	round(m, "TarumaRed", [0, 0, 0], [0, 0.32, 0], 0.28, 0.29, 14, false);
	round(m, "TarumaWallWhite", [0, 0.32, 0], [0, 0.58, 0], 0.29, 0.29, 14, false);
	round(m, "TarumaRed", [0, 0.58, 0], [0, 0.88, 0], 0.29, 0.28, 14);
});

/** A pine: a bare trunk, its crown of needle sprays, high up; from: where its crown begins (of its height). */
function pine(m: Model, high: number, wide: number, from: number, sprays: number, seed: number) {
	const r = (i: number, k: number) => hash(i, k, seed);
	const lean: V2 = [(r(0, 1) - 0.5) * 0.8, (r(0, 2) - 0.5) * 0.8];
	round(m, "TarumaBark", [0, BELOW, 0], [lean[0], high * 0.94, lean[1]], 0.2 + high * 0.006, 0.06, 7);
	const p = part(m, "TarumaNeedles");
	for (let i = 0; i < sprays; i++) {
		const f = from + (1 - from) * Math.sqrt(r(i, 3));
		const bulge = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, (f - from) / (1 - from) + 0.12));
		const out = wide * bulge * Math.sqrt(r(i, 4));
		const a = r(i, 5) * 2 * Math.PI;
		const c: V3 = [lean[0] * f + Math.cos(a) * out, high * f, lean[1] * f + Math.sin(a) * out];
		if (out > 0.8 && i % 3 === 0) round(m, "TarumaBark", [lean[0] * f, c[1] - out * 0.35, lean[1] * f], c, 0.07, 0.03, 4, false);
		const s = 1.5 + 1.1 * r(i, 6);
		const turn = r(i, 7) * Math.PI;
		for (const t of [0, Math.PI / 2]) {
			const [dx, dz] = [Math.cos(turn + t) * s, Math.sin(turn + t) * s];
			rect(p, [c[0] - dx / 2, c[1] - s * 0.42, c[2] - dz / 2], [dx, 0, dz], [0, s * 0.84, 0], 0);
		}
		rect(p, [c[0] - s / 2, c[1], c[2] + s / 2], [s, 0.25, 0], [0, 0.2, -s], 0);
	}
}
model("pine_0", (m) => pine(m, 15.5, 3.4, 0.55, 46, 3));
model("pine_1", (m) => pine(m, 18, 3, 0.6, 42, 7));
model("pine_2", (m) => pine(m, 12.5, 3.2, 0.42, 44, 13));

// ---- the glb -------------------------------------------------------------------------------------------------------

const COLUMNS: Record<string, number> = { VEC4: 4, VEC3: 3, VEC2: 2, SCALAR: 1 };

async function write(id: string, m: Model) {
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
	console.log(JSON.stringify({ id, size, triangles, bytes: 28 + js.length + bin.length }));
}
for (const [id, m] of Object.entries(MADE)) await write(id, m);
